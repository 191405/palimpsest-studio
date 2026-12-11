'use strict';
const {
  id, now, sha256, hashOf, normalizeText, HttpError,
  estimateTokens, toInt, fromCodePoint
} = require('./util');
const { transaction } = require('./db');
const { requirePermission } = require('./auth');
const { resolveArenaKey } = require('./rule-catalog');
const sagaEngine = require('./saga-engine');
const neuroSymbolic = require('./neuro-symbolic');
const evolution = require('./evolution');

function getProject(db, projectId) {
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
  if (!p) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  return p;
}

function getLatestDraft(db, chapterId) {
  return db.prepare('SELECT * FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 1').get(chapterId);
}

const CUSTOM_RULE_MODES = {
  world_invariant: { label: 'World Law Contract', short: 'World Law' },
  state_gate: { label: 'State × Action Gate', short: 'State Gate' },
  progression_cap: { label: 'Progression / Tier Cap', short: 'Tier Cap' },
  chapter_lock: { label: 'Chapter Reveal Gate', short: 'Ch. Lock' },
  lexical_guard: { label: 'Lexical & Register Guard', short: 'Lexical' }
};

const CULTIVATION_TIERS = [
  ['mortal', 'unawakened', 'crippled', 'sealed'],
  ['qi condensation', 'qi refining', 'body tempering'],
  ['foundation establishment', 'foundation building'],
  ['core formation', 'golden core', 'dan formation'],
  ['nascent soul'],
  ['soul transformation', 'deity transformation', 'spirit severing'],
  ['void refining', 'void amalgamation', 'body integration'],
  ['dao seeking', 'mahayana', 'great vehicle'],
  ['tribulation transcendence', 'immortal ascension', 'true immortal', 'golden immortal']
];

const LITRPG_RANKS = ['f', 'e', 'd', 'c', 'b', 'a', 's', 'ss', 'sss'];

function sanitizePredicateName(raw, fallback = 'status') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

function buildCustomRuleConfig(raw = {}) {
  const phrase = String(raw.forbidden_phrase ?? raw.phrase ?? '').trim().slice(0, 200);
  const rawMode = String(raw.rule_mode ?? raw.mode ?? '').trim();
  const inferredMode = CUSTOM_RULE_MODES[rawMode]
    ? rawMode
    : (phrase ? 'lexical_guard' : 'world_invariant');
  const defaultPred = inferredMode === 'progression_cap' ? 'level_class' : 'status';
  const targetPredicate = sanitizePredicateName(raw.target_predicate ?? raw.predicate, defaultPred);
  const blockedValues = String(raw.blocked_values ?? raw.blocked ?? '').trim().slice(0, 160);
  const tierOrder = String(raw.tier_order ?? raw.tiers ?? '').trim().slice(0, 200);
  const triggerVerbs = String(raw.trigger_verbs ?? raw.verbs ?? '').trim().slice(0, 160);
  const unlockNum = toInt(raw.unlock_chapter ?? raw.unlock, 0);
  const unlockChapter = unlockNum >= 2 ? Math.min(500, unlockNum) : (inferredMode === 'chapter_lock' ? 5 : null);

  const cfg = { rule_mode: inferredMode, forbidden_phrase: phrase };
  if (inferredMode === 'state_gate') {
    cfg.target_predicate = targetPredicate;
    cfg.blocked_values = blockedValues || 'compromised, locked, broken, missing, sealed';
    cfg.trigger_verbs = triggerVerbs || 'use, unlock, quote, wield, enter, activate';
  } else if (inferredMode === 'progression_cap') {
    cfg.target_predicate = targetPredicate;
    if (tierOrder) cfg.tier_order = tierOrder;
    cfg.trigger_verbs = triggerVerbs || 'cast, activate, command, unlock, equip, unleash';
  } else if (inferredMode === 'chapter_lock') {
    cfg.unlock_chapter = unlockChapter || 5;
  }
  return cfg;
}

function parseRuleConfig(rule) {
  let parsed = {};
  try { parsed = JSON.parse(rule?.config_json || '{}') || {}; } catch {}
  if (rule?.predicate_type !== 'custom_lexical') {
    return {
      isCore: true,
      mode: rule?.predicate_type || 'core',
      modeLabel: 'Core Engine Gate',
      ...parsed
    };
  }
  const normalized = buildCustomRuleConfig(parsed);
  return {
    isCore: false,
    mode: normalized.rule_mode,
    modeLabel: CUSTOM_RULE_MODES[normalized.rule_mode]?.label || 'World Law Contract',
    modeShort: CUSTOM_RULE_MODES[normalized.rule_mode]?.short || 'World Law',
    ...normalized
  };
}

function formatRuleContractLine(rule, currentV = 1) {
  const cfg = parseRuleConfig(rule);
  if (cfg.isCore) {
    return `- [${rule.severity} · Core Gate] ${rule.name}: ${rule.description}`;
  }
  const parts = [`- [${rule.severity} · ${cfg.modeLabel}] ${rule.name}: ${rule.description}`];
  if (cfg.mode === 'state_gate') {
    parts.push(`(Gate: if entity ${cfg.target_predicate} in [${cfg.blocked_values}], forbid [${cfg.trigger_verbs}])`);
  } else if (cfg.mode === 'progression_cap') {
    parts.push(`(Hierarchy: enforce ${cfg.target_predicate} cap on [${cfg.trigger_verbs}])`);
  } else if (cfg.mode === 'chapter_lock') {
    const locked = currentV < (cfg.unlock_chapter || 5);
    parts.push(locked
      ? `(LOCKED at Ch ${currentV}; unlocks at Ch ${cfg.unlock_chapter}${cfg.forbidden_phrase ? ` — avoid: ${cfg.forbidden_phrase}` : ''})`
      : `(Unlocked at Ch ${currentV} >= Ch ${cfg.unlock_chapter})`);
  }
  if (cfg.forbidden_phrase && cfg.mode !== 'chapter_lock') {
    parts.push(`(Forbidden terms: ${cfg.forbidden_phrase})`);
  }
  return parts.join(' ');
}

function createProject(db, user, { title, subtitle, domain, budgetDollars, firstRule, extraRules = [] }) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) throw new HttpError(422, 'VALIDATION_ERROR', 'Project title is required.');
  const cleanDomain = domain === 'curriculum' ? 'curriculum' : 'narrative';
  const budgetMicros = Math.max(100000, Math.round(Number(budgetDollars || 12) * 1e6));
  const pid = id('proj');
  const t = now();

  const ruleLines = String(firstRule || '')
    .split(/\r?\n/)
    .map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  const primaryRuleText = ruleLines[0] || (cleanDomain === 'curriculum'
    ? 'Every lesson assessment must reference concepts introduced in ready prerequisite lessons.'
    : 'Using, drawing, or wielding an item requires status == intact at the chapter story time.');

  const normalizedExtras = [];
  for (let i = 1; i < ruleLines.length; i++) {
    const line = ruleLines[i];
    normalizedExtras.push({
      name: `Continuity rule #${i + 1}`,
      severity: 'REVIEW',
      description: line,
      config: buildCustomRuleConfig({ rule_mode: 'world_invariant', forbidden_phrase: '' })
    });
  }
  if (Array.isArray(extraRules)) {
    extraRules.forEach((r, idx) => {
      if (!r) return;
      const desc = String(r.description || '').trim();
      const name = String(r.name || '').trim() || (desc ? desc.slice(0, 48) : '');
      const phrase = String(r.forbidden_phrase ?? r.phrase ?? '').trim();
      if (!name && !desc && !phrase) return;
      const sev = ['BLOCKING', 'REVIEW', 'ADVISORY'].includes(r.severity) ? r.severity : 'REVIEW';
      const config = buildCustomRuleConfig(r);
      normalizedExtras.push({
        name: name || `Custom rule #${idx + 2}`,
        severity: sev,
        description: desc || (phrase ? `Flags forbidden phrase "${phrase}".` : name),
        config
      });
    });
  }

  transaction(db, () => {
    db.prepare('INSERT INTO projects (id,title,subtitle,domain,canonical_revision,budget_limit_micros,approval_policy,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(pid, cleanTitle, String(subtitle || (cleanDomain === 'curriculum' ? 'CURRICULUM WORKSPACE' : 'NARRATIVE WORKSPACE')).trim(), cleanDomain, 1, budgetMicros, 'owner_or_reviewer', t);
    db.prepare('INSERT INTO memberships (project_id,user_id,role) VALUES (?,?,?)').run(pid, user.id, 'Owner');
    const cmtId = id('cmt');
    db.prepare('INSERT INTO canonical_commits (id,project_id,revision,idempotency_key,request_hash,change_set_id,change_set_hash,actor_id,summary,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(cmtId, pid, 1, `create-${pid}`, sha256(pid), null, sha256(pid), user.id, `Project "${cleanTitle}" initialized.`, t);
    db.prepare('INSERT INTO domain_events (event_id,project_id,revision,event_index,type,actor_id,payload_json,recorded_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id('evt'), pid, 1, 0, 'ProjectCreated', user.id, JSON.stringify({ title: cleanTitle, domain: cleanDomain }), t);
    for (const dest of ['graph_view', 'search_index', 'document_view']) {
      db.prepare('INSERT INTO consumer_checkpoints (project_id,destination,applied_revision,generation,updated_at) VALUES (?,?,?,?,?)')
        .run(pid, dest, 1, 1, t);
    }
    const insRule = db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
    if (cleanDomain === 'narrative') {
      const chId = id('ch');
      db.prepare('INSERT INTO chapters (id,project_id,story_position,title,book_label,pov,location,status) VALUES (?,?,?,?,?,?,?,?)')
        .run(chId, pid, 1, 'Chapter 1', 'Book I', '', '', 'draft');
      const initial = normalizeText('');
      db.prepare('INSERT INTO draft_versions (id,project_id,chapter_id,version,content,content_hash,base_revision,author_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id('dr'), pid, chId, 1, initial, sha256(initial), 1, user.id, 'Initial blank draft', t);
      insRule.run(id('rule'), pid, 'Item ownership & intact state', 'item_ownership', 'BLOCKING', primaryRuleText, JSON.stringify({ action_verbs: ['draw', 'drew', 'wield', 'wielded', 'swung', 'raised', 'unsheathed'] }), 1, 1, t);
      insRule.run(id('rule'), pid, 'Character liveness', 'character_liveness', 'BLOCKING', 'Characters marked dead cannot speak or act in later chapters.', JSON.stringify({ action_verbs: ['said', 'spoke', 'walked', 'stood', 'ran', 'replied'] }), 1, 1, t);
      insRule.run(id('rule'), pid, 'Ambiguous alias disambiguation', 'alias_disambiguation', 'REVIEW', 'Shared character or item aliases must be disambiguated.', '{}', 1, 1, t);
      insRule.run(id('rule'), pid, 'Arc payoff gate', 'arc_payoff_gate', 'REVIEW', 'Gated story arcs cannot be resolved before their unlock chapter.', '{}', 1, 1, t);
    } else {
      insRule.run(id('rule'), pid, 'Prerequisite mastery gate', 'curriculum_prerequisite', 'BLOCKING', primaryRuleText, '{}', 1, 1, t);
    }
    for (const er of normalizedExtras) {
      insRule.run(id('rule'), pid, er.name, 'custom_lexical', er.severity, er.description, JSON.stringify(er.config), 1, 1, t);
    }
    db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id('aud'), pid, user.id, 'project.created', JSON.stringify({ title: cleanTitle, domain: cleanDomain, rules_added: normalizedExtras.length }), t);
  });
  return pid;
}

function createChapter(db, projectId, user, { storyPosition, title, bookLabel = 'Book I', pov = '', location = '' }) {
  requirePermission(db, projectId, user, 'edit_draft');
  const project = getProject(db, projectId);
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) throw new HttpError(422, 'TITLE_REQUIRED', 'Chapter title is required.');
  const maxRow = db.prepare('SELECT COALESCE(MAX(story_position), 0) AS m FROM chapters WHERE project_id = ?').get(projectId);
  const pos = toInt(storyPosition, maxRow.m + 1);
  if (pos < 1) throw new HttpError(422, 'INVALID_POSITION', 'Chapter number must be 1 or greater.');
  const dup = db.prepare('SELECT id FROM chapters WHERE project_id = ? AND story_position = ?').get(projectId, pos);
  if (dup) throw new HttpError(409, 'DUPLICATE_POSITION', `Chapter position ${pos} already exists.`);

  const chId = id('ch');
  const t = now();
  transaction(db, () => {
    db.prepare('INSERT INTO chapters (id,project_id,story_position,title,book_label,pov,location,status) VALUES (?,?,?,?,?,?,?,?)')
      .run(chId, projectId, pos, cleanTitle, String(bookLabel || 'Book I').trim(), String(pov || '').trim(), String(location || '').trim(), 'draft');
    db.prepare('INSERT INTO draft_versions (id,project_id,chapter_id,version,content,content_hash,base_revision,author_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id('dr'), projectId, chId, 1, '', sha256(''), project.canonical_revision, user.id, 'Created chapter', t);
  });
  return db.prepare('SELECT * FROM chapters WHERE id = ?').get(chId);
}

function addFact(db, projectId, user, { subjectId, predicate, objectValue, validFrom = 1, validTo = null, sourceLocator = 'Author entry' }) {
  requirePermission(db, projectId, user, 'edit_draft');
  const project = getProject(db, projectId);
  const ent = db.prepare('SELECT * FROM entities WHERE id = ? AND project_id = ?').get(subjectId, projectId);
  if (!ent) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'Entity not found.');
  const cleanPred = String(predicate || '').trim();
  const cleanVal = String(objectValue || '').trim();
  if (!cleanPred || !cleanVal) throw new HttpError(422, 'VALIDATION_ERROR', 'Predicate and value are required.');
  const vf = Math.max(1, toInt(validFrom, 1));
  const vt = validTo === '' || validTo === null || validTo === undefined ? null : toInt(validTo, null);
  const fid = id('fact');
  db.prepare('INSERT INTO fact_history (id,project_id,subject_id,predicate,object_value,object_entity_id,valid_from,valid_to,recorded_from,recorded_to,source_locator,event_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(fid, projectId, subjectId, cleanPred, cleanVal, null, vf, vt, project.canonical_revision, null, String(sourceLocator || 'Author entry').trim(), null);
  return db.prepare('SELECT * FROM fact_history WHERE id = ?').get(fid);
}

const VALID_FONT_STYLES = new Set(['literary', 'garamond', 'humanist', 'typewriter']);
const VALID_SHEET_STYLES = new Set(['vellum', 'ruled', 'linen', 'minimal']);

const DEFAULT_BLUEPRINT = {
  arena_key: '',
  genre: '',
  premise: '',
  audience: 'Adult',
  pov: 'Close Third',
  tense: 'Past',
  tone: 'Restrained, vivid, character-driven',
  cadence: 'measured_literary',
  dialogue_mode: 'razor_subtext',
  conflict_engine: '',
  world_cost_rule: '',
  thematic_question: '',
  sensory_palette: '',
  ending_horizon: '',
  target_chapter_words: 1200,
  font_style: 'literary',
  sheet_style: 'vellum',
  mix_action: 25,
  mix_dialogue: 35,
  mix_description: 25,
  mix_interiority: 15,
  banned_phrases: '',
  protected_motifs: '',
  raw_lore_text: '',
  unit_label: 'Chapter',
  index_label: 'Reference Index',
  custom_categories_json: '[]',
  default_draft_params_json: '{}'
};

function normalizeUnitLabel(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 'Chapter';
  const stripped = trimmed.replace(/\s+(?:#?\d+|[IVXLCDM]+)$/i, '').trim();
  return (stripped || trimmed).slice(0, 36);
}

function getBlueprint(db, projectId) {
  const row = db.prepare('SELECT * FROM project_blueprints WHERE project_id = ?').get(projectId);
  const merged = row ? { ...DEFAULT_BLUEPRINT, ...row } : { project_id: projectId, ...DEFAULT_BLUEPRINT, updated_at: null };
  if (!merged.arena_key) {
    merged.arena_key = resolveArenaKey(`${merged.genre || ''} ${merged.premise || ''}`, 'narrative');
  }
  merged.unit_label = normalizeUnitLabel(merged.unit_label);
  merged.index_label = String(merged.index_label || 'Reference Index').trim() || 'Reference Index';
  try {
    const parsed = JSON.parse(merged.custom_categories_json || '[]');
    merged.custom_categories = Array.isArray(parsed)
      ? parsed.map(x => String(x || '').trim()).filter(Boolean)
      : [];
  } catch {
    merged.custom_categories = [];
  }
  try {
    const cw = JSON.parse(merged.courseware_meta_json || '{}');
    merged.courseware_meta = cw && typeof cw === 'object' ? cw : {};
  } catch {
    merged.courseware_meta = {};
  }
  return merged;
}

function saveBlueprint(db, projectId, user, input = {}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const project = getProject(db, projectId);
  const current = getBlueprint(db, projectId);
  const clamp = (v, min, max, def) => {
    const n = toInt(v, def);
    return Math.min(max, Math.max(min, n));
  };
  const rawFont = String(input.font_style ?? current.font_style ?? 'literary').trim();
  const rawSheet = String(input.sheet_style ?? current.sheet_style ?? 'vellum').trim();
  const genreStr = String(input.genre ?? current.genre ?? '').trim();
  const premiseStr = String(input.premise ?? current.premise ?? '').trim();
  const explicitArena = input.arena_key !== undefined
    ? String(input.arena_key || '').trim()
    : (input.genre !== undefined && input.genre !== current.genre ? '' : String(current.arena_key || '').trim());
  const resolvedArena = resolveArenaKey(`${genreStr} ${premiseStr} ${project.title || ''}`, project.domain, explicitArena);

  const data = {
    arena_key: resolvedArena,
    genre: genreStr,
    premise: premiseStr,
    audience: String(input.audience ?? current.audience ?? 'Adult').trim() || 'Adult',
    pov: String(input.pov ?? current.pov ?? 'Close Third').trim() || 'Close Third',
    tense: String(input.tense ?? current.tense ?? 'Past').trim() || 'Past',
    tone: String(input.tone ?? current.tone ?? 'Restrained, vivid, character-driven').trim() || 'Restrained, vivid, character-driven',
    cadence: String(input.cadence ?? current.cadence ?? 'measured_literary').trim() || 'measured_literary',
    dialogue_mode: String(input.dialogue_mode ?? current.dialogue_mode ?? 'razor_subtext').trim() || 'razor_subtext',
    conflict_engine: String(input.conflict_engine ?? current.conflict_engine ?? '').trim(),
    world_cost_rule: String(input.world_cost_rule ?? current.world_cost_rule ?? '').trim(),
    thematic_question: String(input.thematic_question ?? current.thematic_question ?? '').trim(),
    sensory_palette: String(input.sensory_palette ?? current.sensory_palette ?? '').trim(),
    ending_horizon: String(input.ending_horizon ?? current.ending_horizon ?? '').trim(),
    target_chapter_words: clamp(input.target_chapter_words, 100, 10000, current.target_chapter_words || 1200),
    font_style: VALID_FONT_STYLES.has(rawFont) ? rawFont : 'literary',
    sheet_style: VALID_SHEET_STYLES.has(rawSheet) ? rawSheet : 'vellum',
    mix_action: clamp(input.mix_action, 0, 100, current.mix_action ?? 25),
    mix_dialogue: clamp(input.mix_dialogue, 0, 100, current.mix_dialogue ?? 35),
    mix_description: clamp(input.mix_description, 0, 100, current.mix_description ?? 25),
    mix_interiority: clamp(input.mix_interiority, 0, 100, current.mix_interiority ?? 15),
    banned_phrases: String(input.banned_phrases ?? current.banned_phrases ?? '').trim(),
    protected_motifs: String(input.protected_motifs ?? current.protected_motifs ?? '').trim(),
    raw_lore_text: String(input.raw_lore_text ?? current.raw_lore_text ?? '').trim(),
    unit_label: normalizeUnitLabel(input.unit_label ?? current.unit_label ?? 'Chapter'),
    index_label: (String(input.index_label ?? current.index_label ?? 'Reference Index').trim() || 'Reference Index').slice(0, 48),
    custom_categories_json: Array.isArray(input.custom_categories)
      ? JSON.stringify(Array.from(new Set(input.custom_categories.map(x => String(x || '').trim().slice(0, 40)).filter(Boolean))))
      : String(input.custom_categories_json ?? current.custom_categories_json ?? '[]'),
    courseware_meta_json: typeof input.courseware_meta === 'object' && input.courseware_meta !== null
      ? JSON.stringify(input.courseware_meta)
      : String(input.courseware_meta_json ?? current.courseware_meta_json ?? '{}'),
    default_draft_params_json: typeof input.default_draft_params === 'object' && input.default_draft_params !== null
      ? JSON.stringify(input.default_draft_params)
      : String(input.default_draft_params_json ?? current.default_draft_params_json ?? '{}')
  };
  const t = now();
  transaction(db, () => {
    db.prepare(`
      INSERT INTO project_blueprints (
        project_id, arena_key, genre, premise, audience, pov, tense, tone,
        cadence, dialogue_mode, conflict_engine, world_cost_rule,
        thematic_question, sensory_palette, ending_horizon,
        target_chapter_words, font_style, sheet_style,
        mix_action, mix_dialogue, mix_description, mix_interiority,
        banned_phrases, protected_motifs, raw_lore_text,
        unit_label, index_label, custom_categories_json, courseware_meta_json,
        default_draft_params_json, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(project_id) DO UPDATE SET
        arena_key = excluded.arena_key,
        genre = excluded.genre,
        premise = excluded.premise,
        audience = excluded.audience,
        pov = excluded.pov,
        tense = excluded.tense,
        tone = excluded.tone,
        cadence = excluded.cadence,
        dialogue_mode = excluded.dialogue_mode,
        conflict_engine = excluded.conflict_engine,
        world_cost_rule = excluded.world_cost_rule,
        thematic_question = excluded.thematic_question,
        sensory_palette = excluded.sensory_palette,
        ending_horizon = excluded.ending_horizon,
        target_chapter_words = excluded.target_chapter_words,
        font_style = excluded.font_style,
        sheet_style = excluded.sheet_style,
        mix_action = excluded.mix_action,
        mix_dialogue = excluded.mix_dialogue,
        mix_description = excluded.mix_description,
        mix_interiority = excluded.mix_interiority,
        banned_phrases = excluded.banned_phrases,
        protected_motifs = excluded.protected_motifs,
        raw_lore_text = excluded.raw_lore_text,
        unit_label = excluded.unit_label,
        index_label = excluded.index_label,
        custom_categories_json = excluded.custom_categories_json,
        courseware_meta_json = excluded.courseware_meta_json,
        default_draft_params_json = excluded.default_draft_params_json,
        updated_at = excluded.updated_at
    `).run(
      projectId, data.arena_key, data.genre, data.premise, data.audience, data.pov, data.tense, data.tone,
      data.cadence, data.dialogue_mode, data.conflict_engine, data.world_cost_rule,
      data.thematic_question, data.sensory_palette, data.ending_horizon,
      data.target_chapter_words, data.font_style, data.sheet_style,
      data.mix_action, data.mix_dialogue, data.mix_description, data.mix_interiority,
      data.banned_phrases, data.protected_motifs, data.raw_lore_text,
      data.unit_label, data.index_label, data.custom_categories_json, data.courseware_meta_json,
      data.default_draft_params_json, t
    );
    db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id('aud'), projectId, user.id, 'blueprint.updated', JSON.stringify({ arena_key: data.arena_key, pov: data.pov, tense: data.tense, target_chapter_words: data.target_chapter_words, font_style: data.font_style, sheet_style: data.sheet_style }), t);
  });
  return getBlueprint(db, projectId);
}

function updateChapterMeta(db, projectId, chapterId, user, { title, pov, location, timeOfDay, prevSummary, synopsis, plotMovement, chapterSummary, targetTension, targetWords }) {
  requirePermission(db, projectId, user, 'edit_draft');
  const ch = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  const cleanTitle = String(title ?? ch.title).trim();
  if (!cleanTitle) throw new HttpError(422, 'TITLE_REQUIRED', 'Chapter title is required.');
  const tension = Math.min(10, Math.max(1, toInt(targetTension, ch.target_tension || 5)));
  const words = targetWords === undefined ? (ch.target_words || 0) : (toInt(targetWords, 0) > 0 ? Math.min(15000, Math.max(50, toInt(targetWords, 0))) : 0);
  db.prepare('UPDATE chapters SET title = ?, pov = ?, location = ?, time_of_day = ?, prev_summary = ?, synopsis = ?, plot_movement = ?, chapter_summary = ?, target_tension = ?, target_words = ? WHERE id = ? AND project_id = ?')
    .run(
      cleanTitle,
      String(pov ?? ch.pov).trim(),
      String(location ?? ch.location).trim(),
      String(timeOfDay ?? ch.time_of_day ?? '').trim(),
      String(prevSummary ?? ch.prev_summary ?? '').trim(),
      String(synopsis ?? ch.synopsis ?? '').trim(),
      String(plotMovement ?? ch.plot_movement ?? '').trim(),
      String(chapterSummary ?? ch.chapter_summary ?? '').trim(),
      tension,
      words,
      chapterId,
      projectId
    );
  return db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId);
}

function updateWriterPrefs(db, projectId, chapterId, user, { targetWords, fontStyle, sheetStyle }) {
  requirePermission(db, projectId, user, 'edit_draft');
  if (chapterId && targetWords !== undefined) {
    const ch = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
    if (ch) {
      const w = toInt(targetWords, 0);
      const cleanW = w > 0 ? Math.min(15000, Math.max(50, w)) : 0;
      db.prepare('UPDATE chapters SET target_words = ? WHERE id = ? AND project_id = ?').run(cleanW, chapterId, projectId);
    }
  }
  if (fontStyle !== undefined || sheetStyle !== undefined) {
    saveBlueprint(db, projectId, user, {
      ...(fontStyle !== undefined ? { font_style: fontStyle } : {}),
      ...(sheetStyle !== undefined ? { sheet_style: sheetStyle } : {})
    });
  }
  return {
    blueprint: getBlueprint(db, projectId),
    chapter: chapterId ? db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId) : null
  };
}

function listBeats(db, projectId, chapterId) {
  return db.prepare('SELECT * FROM chapter_beats WHERE project_id = ? AND chapter_id = ? ORDER BY seq ASC, created_at ASC').all(projectId, chapterId);
}

function addBeat(db, projectId, chapterId, user, {
  title,
  beatRole = 'complication',
  causality = 'THEREFORE',
  polarityShift = '',
  povGoal = '',
  obstacle = '',
  detail = '',
  charactersText = '',
  itemsText = '',
  targetTension = 5
}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const ch = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) throw new HttpError(422, 'BEAT_TITLE_REQUIRED', 'Beat title is required.');
  const maxSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM chapter_beats WHERE project_id = ? AND chapter_id = ?').get(projectId, chapterId).m;
  const bid = id('beat');
  const tension = Math.min(10, Math.max(1, toInt(targetTension, 5)));
  const safeRole = ['hook', 'complication', 'discovery', 'confrontation', 'reversal', 'climax', 'resonance'].includes(beatRole) ? beatRole : 'complication';
  const safeCausality = ['OPENING', 'THEREFORE', 'BUT', 'MEANWHILE'].includes(causality) ? causality : (maxSeq === 0 ? 'OPENING' : 'THEREFORE');
  db.prepare(`
    INSERT INTO chapter_beats (
      id, project_id, chapter_id, seq, title,
      beat_role, causality, polarity_shift, pov_goal, obstacle,
      detail, characters_text, items_text, target_tension, created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    bid, projectId, chapterId, maxSeq + 1, cleanTitle,
    safeRole, safeCausality, String(polarityShift || '').trim(), String(povGoal || '').trim(), String(obstacle || '').trim(),
    String(detail || '').trim(), String(charactersText || '').trim(), String(itemsText || '').trim(), tension, now()
  );
  return db.prepare('SELECT * FROM chapter_beats WHERE id = ?').get(bid);
}

function replaceChapterBeats(db, projectId, chapterId, user, beatItems = []) {
  requirePermission(db, projectId, user, 'edit_draft');
  const ch = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  transaction(db, () => {
    db.prepare('DELETE FROM chapter_beats WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
    beatItems.forEach((b, idx) => {
      if (!String(b.title || '').trim()) return;
      addBeat(db, projectId, chapterId, user, {
        title: b.title,
        beatRole: b.beat_role || (idx === 0 ? 'hook' : idx === beatItems.length - 1 ? 'climax' : 'complication'),
        causality: b.causality || (idx === 0 ? 'OPENING' : idx % 2 === 1 ? 'THEREFORE' : 'BUT'),
        polarityShift: b.polarity_shift || '',
        povGoal: b.pov_goal || '',
        obstacle: b.obstacle || '',
        detail: b.detail || '',
        charactersText: b.characters_text || '',
        itemsText: b.items_text || '',
        targetTension: b.target_tension || (4 + idx * 2)
      });
    });
  });
  return listBeats(db, projectId, chapterId);
}

function deleteBeat(db, projectId, beatId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  const beat = db.prepare('SELECT * FROM chapter_beats WHERE id = ? AND project_id = ?').get(beatId, projectId);
  if (!beat) throw new HttpError(404, 'BEAT_NOT_FOUND', 'Beat not found.');
  transaction(db, () => {
    db.prepare('DELETE FROM chapter_beats WHERE id = ? AND project_id = ?').run(beatId, projectId);
    const remaining = db.prepare('SELECT id FROM chapter_beats WHERE project_id = ? AND chapter_id = ? ORDER BY seq ASC, created_at ASC').all(projectId, beat.chapter_id);
    const upd = db.prepare('UPDATE chapter_beats SET seq = ? WHERE id = ?');
    remaining.forEach((r, idx) => upd.run(idx + 1, r.id));
  });
}

function moveBeat(db, projectId, beatId, direction, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  const beat = db.prepare('SELECT * FROM chapter_beats WHERE id = ? AND project_id = ?').get(beatId, projectId);
  if (!beat) throw new HttpError(404, 'BEAT_NOT_FOUND', 'Beat not found.');
  const beats = listBeats(db, projectId, beat.chapter_id);
  const idx = beats.findIndex(b => b.id === beatId);
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= beats.length) return;
  const other = beats[swapIdx];
  transaction(db, () => {
    db.prepare('UPDATE chapter_beats SET seq = ? WHERE id = ?').run(other.seq, beat.id);
    db.prepare('UPDATE chapter_beats SET seq = ? WHERE id = ?').run(beat.seq, other.id);
  });
}

function saveDraft(db, projectId, chapterId, user, { content, expectedVersion, note = 'Manual edit' }) {
  requirePermission(db, projectId, user, 'edit_draft');
  const project = getProject(db, projectId);
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');

  const normalized = normalizeText(content);
  const contentHash = sha256(normalized);

  return transaction(db, () => {
    const latest = getLatestDraft(db, chapterId);
    const currentVer = latest ? latest.version : 0;
    if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== currentVer) {
      throw new HttpError(412, 'DRAFT_CONFLICT', `Draft version conflict: expected v${expectedVersion}, current is v${currentVer}. Reload and merge before saving.`);
    }
    if (latest && latest.content === normalized) return latest;

    const draftId = id('dr');
    const nextVer = currentVer + 1;
    const t = now();
    db.prepare('INSERT INTO draft_versions (id,project_id,chapter_id,version,content,content_hash,base_revision,author_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(draftId, projectId, chapterId, nextVer, normalized, contentHash, project.canonical_revision, user.id, note, t);

    // Editing invalidates any staged/approved change sets bound to an older draft of this chapter
    db.prepare("UPDATE change_sets SET status = 'invalidated' WHERE project_id = ? AND chapter_id = ? AND kind = 'chapter_accept' AND status IN ('staged','approved')")
      .run(projectId, chapterId);

    sagaEngine.indexChapterForSaga(db, projectId, chapter, normalized, contentHash);

    return db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(draftId);
  });
}

function applySpanRewrite(db, projectId, chapterId, user, { baseVersion, baseHash, startCp, endCp, selectedHash, candidate }) {
  requirePermission(db, projectId, user, 'edit_draft');
  const cleanCandidate = normalizeText(candidate);
  if (!cleanCandidate.trim()) throw new HttpError(422, 'EMPTY_CANDIDATE', 'Candidate revision cannot be empty.');

  const latest = getLatestDraft(db, chapterId);
  if (!latest) throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Draft not found.');
  if (Number(baseVersion) !== latest.version || (baseHash && baseHash !== latest.content_hash)) {
    throw new HttpError(412, 'STALE_ANCHOR', 'The draft changed since you selected this passage. Select the passage again.');
  }

  const start = toInt(startCp, -1);
  const end = toInt(endCp, -1);
  const points = Array.from(latest.content);
  if (start < 0 || end > points.length || start >= end) {
    throw new HttpError(422, 'INVALID_RANGE', 'Selected code-point range is out of bounds.');
  }
  const selectedText = points.slice(start, end).join('');
  if (selectedHash && sha256(selectedText) !== selectedHash) {
    throw new HttpError(412, 'STALE_ANCHOR', 'Selected passage hash does not match the current draft.');
  }

  const uStart = fromCodePoint(latest.content, start);
  const uEnd = fromCodePoint(latest.content, end);
  const revised = latest.content.slice(0, uStart) + cleanCandidate + latest.content.slice(uEnd);
  return saveDraft(db, projectId, chapterId, user, {
    content: revised,
    expectedVersion: latest.version,
    note: `Anchored span rewrite (${start}..${end})`
  });
}

function queryFactsAt(db, projectId, validAt, recordedAt) {
  return db.prepare(`
    SELECT f.*, e.canonical_name AS subject_name, e.kind AS subject_kind,
           oe.canonical_name AS object_entity_name
    FROM fact_history f
    JOIN entities e ON e.id = f.subject_id
    LEFT JOIN entities oe ON oe.id = f.object_entity_id
    WHERE f.project_id = ?
      AND f.valid_from <= ?
      AND (f.valid_to IS NULL OR ? < f.valid_to)
      AND f.recorded_from <= ?
      AND (f.recorded_to IS NULL OR ? < f.recorded_to)
    ORDER BY f.subject_id, f.predicate, f.valid_from
  `).all(projectId, validAt, validAt, recordedAt, recordedAt);
}

function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validateDraft(db, projectId, chapterId, draftId) {
  const project = getProject(db, projectId);
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  const draft = draftId
    ? db.prepare('SELECT * FROM draft_versions WHERE id = ? AND chapter_id = ?').get(draftId, chapterId)
    : getLatestDraft(db, chapterId);
  if (!draft) throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Draft not found.');

  const S = project.canonical_revision;
  const V = chapter.story_position;
  const rules = db.prepare('SELECT * FROM rules WHERE project_id = ? AND enabled = 1 ORDER BY id').all(projectId);
  const blueprint = getBlueprint(db, projectId);
  const sagaActive = sagaEngine.hasAnySagaLedgers(db, projectId);
  const ruleSetHash = hashOf({
    rules: rules.map(r => ({ id: r.id, v: r.version, type: r.predicate_type, cfg: r.config_json, sev: r.severity })),
    banned_phrases: blueprint.banned_phrases,
    ...(sagaActive ? {
      saga_threads: sagaEngine.listSagaThreads(db, projectId).map(t => ({ id: t.id, st: t.status, ep: t.earliest_payoff, db: t.due_by, pt: t.payoff_terms })),
      saga_ladders: sagaEngine.listSagaLadders(db, projectId).map(l => ({ id: l.id, t: l.tiers_json, m: l.milestones.length })),
      saga_secrets: sagaEngine.listSagaSecrets(db, projectId).map(s => ({ id: s.id, pub: s.public_at, rt: s.reveal_terms, h: s.holders.length })),
      saga_terms: sagaEngine.listSagaTerms(db, projectId).map(t => ({ id: t.id, c: t.canonical, v: t.variants, fa: t.first_allowed, mu: t.max_uses, w: t.window_ch }))
    } : {})
  });
  const facts = queryFactsAt(db, projectId, V, S);
  const entities = db.prepare('SELECT * FROM entities WHERE project_id = ?').all(projectId);
  const aliases = db.prepare('SELECT * FROM entity_aliases WHERE project_id = ?').all(projectId);
  const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ?').all(projectId);
  const sentences = splitSentences(draft.content);

  const findings = [];

  for (const rule of rules) {
    let cfg = {};
    try { cfg = JSON.parse(rule.config_json || '{}'); } catch {}

    if (rule.predicate_type === 'item_ownership') {
      const verbs = Array.isArray(cfg.action_verbs) && cfg.action_verbs.length
        ? cfg.action_verbs
        : ['draw', 'drew', 'wield', 'wielded', 'swung', 'raised', 'unsheathed'];
      const verbRe = new RegExp(`\\b(${verbs.map(escapeRegExp).join('|')})\\b`, 'i');
      const destroyedItems = facts.filter(f => f.predicate === 'status' && f.object_value.toLowerCase() === 'destroyed');

      let failed = false;
      for (const f of destroyedItems) {
        const names = [f.subject_name, ...aliases.filter(a => a.entity_id === f.subject_id && !a.ambiguous).map(a => a.alias)];
        const nameRe = new RegExp(`\\b(${names.map(escapeRegExp).join('|')})\\b`, 'i');
        for (let si = 0; si < sentences.length; si++) {
          const sent = sentences[si];
          if (nameRe.test(sent) && verbRe.test(sent)) {
            const framing = neuroSymbolic.detectIntentionalFraming(sent, si > 0 ? sentences[si - 1] : '');
            if (framing.framed) {
              findings.push({
                rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: 'REVIEW',
                entity_id: f.subject_id,
                message: `[INTENTIONAL_VARIANCE · ${framing.label}] ${f.subject_name} is "${f.object_value}" at Ch ${V}, permitted via explicit framing anchor "${framing.match}".`,
                evidence_locator: f.source_locator || `Revision ${f.recorded_from}`,
                excerpt: sent
              });
            } else {
              failed = true;
              findings.push({
                rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
                entity_id: f.subject_id,
                message: `${f.subject_name} (${f.subject_id}) is "${f.object_value}" as of chapter ${V} (valid from ch ${f.valid_from}, rev ${f.recorded_from}), but the draft depicts it being used.`,
                evidence_locator: f.source_locator || `Revision ${f.recorded_from}`,
                excerpt: sent
              });
            }
          }
        }
      }
      if (!failed) {
        findings.push({
          rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
          entity_id: null,
          message: `No broken or missing items used (${destroyedItems.length} tracked).`,
          evidence_locator: `Snapshot rev ${S}`, excerpt: ''
        });
      }
    } else if (rule.predicate_type === 'character_liveness') {
      const verbs = Array.isArray(cfg.action_verbs) && cfg.action_verbs.length
        ? cfg.action_verbs : ['said', 'spoke', 'walked', 'stood', 'ran', 'replied'];
      const verbRe = new RegExp(`\\b(${verbs.map(escapeRegExp).join('|')})\\b`, 'i');
      const deadChars = facts.filter(f => f.predicate === 'liveness' && f.object_value.toLowerCase() === 'dead');

      let failed = false;
      for (const f of deadChars) {
        const names = [f.subject_name, ...aliases.filter(a => a.entity_id === f.subject_id && !a.ambiguous).map(a => a.alias)];
        const nameRe = new RegExp(`\\b(${names.map(escapeRegExp).join('|')})\\b`, 'i');
        for (let si = 0; si < sentences.length; si++) {
          const sent = sentences[si];
          if (nameRe.test(sent) && verbRe.test(sent)) {
            const framing = neuroSymbolic.detectIntentionalFraming(sent, si > 0 ? sentences[si - 1] : '');
            if (framing.framed) {
              findings.push({
                rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: 'REVIEW',
                entity_id: f.subject_id,
                message: `[INTENTIONAL_VARIANCE · ${framing.label}] ${f.subject_name} is marked dead from Ch ${f.valid_from}, permitted via explicit framing anchor "${framing.match}".`,
                evidence_locator: f.source_locator || `Revision ${f.recorded_from}`,
                excerpt: sent
              });
            } else {
              failed = true;
              findings.push({
                rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
                entity_id: f.subject_id,
                message: `${f.subject_name} (${f.subject_id}) is marked dead from chapter ${f.valid_from}, but appears to act or speak.`,
                evidence_locator: f.source_locator || `Revision ${f.recorded_from}`,
                excerpt: sent
              });
            }
          }
        }
      }
      if (!failed) {
        findings.push({
          rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
          entity_id: null,
          message: `No deceased characters spoke or acted (${deadChars.length} tracked).`,
          evidence_locator: `Snapshot rev ${S}`, excerpt: ''
        });
      }
    } else if (rule.predicate_type === 'alias_disambiguation') {
      const ambigSet = [...new Set(aliases.filter(a => a.ambiguous).map(a => a.alias))];
      let unknown = false;
      for (const amb of ambigSet) {
        const sharing = aliases.filter(a => a.alias === amb).map(a => entities.find(e => e.id === a.entity_id)).filter(Boolean);
        const fullNames = sharing.map(e => e.canonical_name);
        const ambRe = new RegExp(`\\b${escapeRegExp(amb)}\\b`, 'gi');
        for (const sent of sentences) {
          // Strip full disambiguated names before checking whether the bare alias remains
          let stripped = sent;
          for (const fn of fullNames) stripped = stripped.replace(new RegExp(escapeRegExp(fn), 'gi'), '');
          if (ambRe.test(stripped)) {
            unknown = true;
            findings.push({
              rule_id: rule.id, rule_name: rule.name, status: 'UNKNOWN', severity: rule.severity,
              entity_id: null,
              message: `Ambiguous alias "${amb}" matches multiple entities (${sharing.map(e => `${e.canonical_name} [${e.id}]`).join(', ')}). Disambiguate before canon.`,
              evidence_locator: 'Entity alias registry', excerpt: sent
            });
          }
        }
      }
      if (!unknown) {
        findings.push({
          rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
          entity_id: null,
          message: `No confusing shared nicknames found (${ambigSet.length} tracked).`,
          evidence_locator: 'Entity alias registry', excerpt: ''
        });
      }
    } else if (rule.predicate_type === 'arc_payoff_gate') {
      const gated = arcs.filter(a => V < a.payoff_unlock_at && a.forbidden_terms.trim());
      let failed = false;
      for (const arc of gated) {
        const terms = arc.forbidden_terms.split(',').map(s => s.trim()).filter(Boolean);
        for (const term of terms) {
          const idx = draft.content.toLowerCase().indexOf(term.toLowerCase());
          if (idx !== -1) {
            failed = true;
            findings.push({
              rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
              entity_id: arc.id,
              message: `Arc "${arc.title}" is payoff-gated until chapter ${arc.payoff_unlock_at}, but draft contains premature payoff phrase "${term}".`,
              evidence_locator: `Arc ${arc.id}`, excerpt: draft.content.slice(Math.max(0, idx - 30), idx + term.length + 40)
            });
          }
        }
      }
      if (!failed) {
        findings.push({
          rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
          entity_id: null,
          message: `Subplots stayed on schedule for Chapter ${V} (${gated.length} tracked).`,
          evidence_locator: 'Arc registry', excerpt: ''
        });
      }
    } else if (rule.predicate_type === 'custom_lexical') {
      const mCfg = parseRuleConfig(rule);
      const rawPhrase = String(mCfg.forbidden_phrase || '').trim();
      const phrases = rawPhrase ? rawPhrase.split(',').map(s => s.trim()).filter(Boolean) : [];
      const findPhraseInDraft = (phraseList) => {
        for (const p of phraseList) {
          const isSingleWord = /^[A-Za-z0-9_-]+$/.test(p);
          const re = isSingleWord ? new RegExp(`\\b${escapeRegExp(p)}\\b`, 'i') : new RegExp(escapeRegExp(p), 'i');
          const matchedSent = sentences.find(s => re.test(s));
          if (matchedSent) return { phrase: p, excerpt: matchedSent };
          if (draft.content.toLowerCase().includes(p.toLowerCase())) return { phrase: p, excerpt: p };
        }
        return null;
      };

      if (mCfg.mode === 'chapter_lock') {
        const unlockAt = mCfg.unlock_chapter || 5;
        if (V < unlockAt && phrases.length) {
          const hit = findPhraseInDraft(phrases);
          if (hit) {
            findings.push({
              rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
              entity_id: null,
              message: `Chapter Lock Gate: "${hit.phrase}" is locked until Chapter ${unlockAt} (current Chapter ${V}).`,
              evidence_locator: `Rule ${rule.id} (Ch < ${unlockAt})`, excerpt: hit.excerpt
            });
          } else {
            findings.push({
              rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
              entity_id: null,
              message: `Future twist stays hidden before Chapter ${unlockAt} (${phrases.length} reveal term(s) absent).`,
              evidence_locator: `Rule ${rule.id}`, excerpt: ''
            });
          }
        } else {
          findings.push({
            rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
            entity_id: null,
            message: V >= unlockAt
              ? `Chapter ${V} >= Ch ${unlockAt}; reveal gate is now unlocked.`
              : `Chapter Lock Gate active until Ch ${unlockAt} (enforced in AI contract).`,
            evidence_locator: `Rule ${rule.id}`, excerpt: ''
          });
        }
      } else if (mCfg.mode === 'state_gate') {
        const blockedList = String(mCfg.blocked_values || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
        const verbList = String(mCfg.trigger_verbs || '').split(',').map(s => s.trim()).filter(Boolean);
        const verbRe = verbList.length ? new RegExp(`\\b(${verbList.map(escapeRegExp).join('|')})\\b`, 'i') : null;
        const gatedFacts = facts.filter(f =>
          f.predicate === mCfg.target_predicate
          && blockedList.some(bv => f.object_value.toLowerCase() === bv || f.object_value.toLowerCase().includes(bv))
        );
        let failed = false;
        if (verbRe) {
          for (const f of gatedFacts) {
            const names = [f.subject_name, ...aliases.filter(a => a.entity_id === f.subject_id && !a.ambiguous).map(a => a.alias)];
            const nameRe = new RegExp(`\\b(${names.map(escapeRegExp).join('|')})\\b`, 'i');
            for (const sent of sentences) {
              const vm = sent.match(verbRe);
              if (nameRe.test(sent) && vm) {
                failed = true;
                findings.push({
                  rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
                  entity_id: f.subject_id,
                  message: `State Gate violation: ${f.subject_name} has ${f.predicate} = "${f.object_value}" at Ch ${V} (from Ch ${f.valid_from}), blocking "${vm[1]}".`,
                  evidence_locator: f.source_locator || `Revision ${f.recorded_from}`, excerpt: sent
                });
              }
            }
          }
        }
        const lexHit = phrases.length ? findPhraseInDraft(phrases) : null;
        if (lexHit) {
          failed = true;
          findings.push({
            rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
            entity_id: null,
            message: `Forbidden phrase "${lexHit.phrase}" matched under State Gate "${rule.name}".`,
            evidence_locator: `Rule ${rule.id}`, excerpt: lexHit.excerpt
          });
        }
        if (!failed) {
          findings.push({
            rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
            entity_id: null,
            message: `All character and item status restrictions respected (${gatedFacts.length} tracked).`,
            evidence_locator: `Rule ${rule.id}`, excerpt: ''
          });
        }
      } else if (mCfg.mode === 'progression_cap') {
        const verbList = String(mCfg.trigger_verbs || '').split(',').map(s => s.trim()).filter(Boolean);
        const verbRe = verbList.length ? new RegExp(`\\b(${verbList.map(escapeRegExp).join('|')})\\b`, 'i') : null;
        const breakthroughRe = /\b(broke through|ascended|advanced|leveled up|attained|promoted to)\b/i;
        const customLadder = String(mCfg.tier_order || '').split(',').map(s => s.trim()).filter(Boolean);
        const progFacts = facts.filter(f => f.predicate === mCfg.target_predicate);
        let failed = false;

        const resolveCustomTier = (txt) => {
          if (customLadder.length < 2) return null;
          const low = String(txt || '').toLowerCase();
          for (let idx = customLadder.length - 1; idx >= 0; idx--) {
            const label = customLadder[idx];
            if (low.includes(label.toLowerCase())) return { kind: 'custom', val: idx, label };
          }
          return null;
        };
        const resolveCultTier = (txt) => {
          const low = String(txt || '').toLowerCase();
          for (let idx = CULTIVATION_TIERS.length - 1; idx >= 0; idx--) {
            const matchName = CULTIVATION_TIERS[idx].find(alias => low.includes(alias));
            if (matchName) return { kind: 'cult', val: idx, label: matchName };
          }
          return null;
        };
        const resolveLevelRank = (txt) => {
          const lv = String(txt || '').match(/\b(?:Level|Circle|Clearance|Tier)\s+(\d+)\b/i);
          if (lv) return { kind: 'num', val: Number(lv[1]), label: lv[0] };
          const rk = String(txt || '').match(/\b(?:Rank|Tier)\s+([FEDCBA]|SS|SSS)\b/i);
          if (rk) return { kind: 'rank', val: LITRPG_RANKS.indexOf(rk[1].toLowerCase()), label: rk[0] };
          return null;
        };
        const resolveAnyTier = (txt) => resolveCustomTier(txt) || resolveCultTier(txt) || resolveLevelRank(txt);

        for (const f of progFacts) {
          const names = [f.subject_name, ...aliases.filter(a => a.entity_id === f.subject_id && !a.ambiguous).map(a => a.alias)];
          const nameRe = new RegExp(`\\b(${names.map(escapeRegExp).join('|')})\\b`, 'i');
          const curTier = resolveAnyTier(f.object_value);
          if (!curTier) continue;

          for (const sent of sentences) {
            if (!nameRe.test(sent) || breakthroughRe.test(sent)) continue;
            if (verbRe && !verbRe.test(sent)) continue;
            const mentioned = curTier.kind === 'custom'
              ? resolveCustomTier(sent)
              : curTier.kind === 'cult'
                ? resolveCultTier(sent)
                : resolveLevelRank(sent);
            if (mentioned && mentioned.kind === curTier.kind && mentioned.val > curTier.val) {
              failed = true;
              findings.push({
                rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
                entity_id: f.subject_id,
                message: `Progression Cap violation: ${f.subject_name} is canonical "${f.object_value}" (Ch ${V}), below invoked "${mentioned.label}".`,
                evidence_locator: f.source_locator || `Revision ${f.recorded_from}`, excerpt: sent
              });
            }
          }
        }
        const lexHit = phrases.length ? findPhraseInDraft(phrases) : null;
        if (lexHit) {
          failed = true;
          findings.push({
            rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
            entity_id: null,
            message: `Progression shortcut phrase "${lexHit.phrase}" matched in draft v${draft.version}.`,
            evidence_locator: `Rule ${rule.id}`, excerpt: lexHit.excerpt
          });
        }
        if (!failed) {
          findings.push({
            rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
            entity_id: null,
            message: `All power levels and ranks stayed within allowed limits (${progFacts.length} tracked).`,
            evidence_locator: `Rule ${rule.id}`, excerpt: ''
          });
        }
      } else {
        const hit = phrases.length ? findPhraseInDraft(phrases) : null;
        if (hit) {
          findings.push({
            rule_id: rule.id, rule_name: rule.name, status: 'FAIL', severity: rule.severity,
            entity_id: null,
            message: `Forbidden phrase "${hit.phrase}" matched in draft v${draft.version}.`,
            evidence_locator: `Rule ${rule.id}`, excerpt: hit.excerpt
          });
        } else {
          findings.push({
            rule_id: rule.id, rule_name: rule.name, status: 'PASS', severity: rule.severity,
            entity_id: null,
            message: phrases.length ? `Phrase(s) "${phrases.join(', ')}" not present.` : `World rule enforced in AI contract: ${rule.description}`,
            evidence_locator: `Rule ${rule.id}`, excerpt: ''
          });
        }
      }
    }
  }

  // Deterministic blueprint banned-phrases guardrail
  if (blueprint.banned_phrases && blueprint.banned_phrases.trim()) {
    const phrases = blueprint.banned_phrases.split(',').map(s => s.trim()).filter(Boolean);
    const lowerContent = draft.content.toLowerCase();
    const matched = phrases.filter(p => lowerContent.includes(p.toLowerCase()));
    if (matched.length > 0) {
      for (const p of matched) {
        findings.push({
          rule_id: null, rule_name: 'Blueprint banned phrases', status: 'FAIL', severity: 'REVIEW',
          entity_id: null,
          message: `Draft contains blueprint-banned phrase "${p}".`,
          evidence_locator: 'Book Blueprint', excerpt: p
        });
      }
    } else if (phrases.length > 0) {
      findings.push({
        rule_id: null, rule_name: 'Blueprint banned phrases', status: 'PASS', severity: 'REVIEW',
        entity_id: null,
        message: `No banned clichés (${phrases.length}) appeared in this draft.`,
        evidence_locator: 'Book Blueprint', excerpt: ''
      });
    }
  }

  // Deterministic Grand Lore Bible Chapter Roster & Forbidden-Entity Enforcement
  const chapterRoster = listChapterRoster(db, projectId, chapterId);
  const plannedEvents = listPlannedEvents(db, projectId, chapterId);
  if (chapterRoster.length > 0 && draft.content.trim().length > 0) {
    const forbiddenEntries = chapterRoster.filter(r => r.presence_mode === 'forbidden');
    let rosterViolation = false;
    for (const fe of forbiddenEntries) {
      const names = [fe.canonical_name, ...aliases.filter(a => a.entity_id === fe.entity_id && !a.ambiguous).map(a => a.alias)].filter(Boolean);
      const nameRe = new RegExp(`\\b(${names.map(escapeRegExp).join('|')})\\b`, 'i');
      const matchedSent = sentences.find(s => nameRe.test(s));
      if (matchedSent) {
        rosterViolation = true;
        findings.push({
          rule_id: null,
          rule_name: 'Grand Lore Chapter Roster Gate',
          status: 'FAIL',
          severity: 'REVIEW',
          entity_id: fe.entity_id,
          message: `"${fe.canonical_name}" (${fe.kind}) is marked FORBIDDEN in Chapter ${V}'s Lore Roster, but appears on-page.`,
          evidence_locator: `Chapter ${V} Roster`,
          excerpt: matchedSent
        });
      }
    }
    const mustAppear = chapterRoster.filter(r => r.presence_mode === 'pov' || r.presence_mode === 'featured');
    const presentCount = mustAppear.filter(r => {
      const names = [r.canonical_name, ...aliases.filter(a => a.entity_id === r.entity_id).map(a => a.alias)].filter(Boolean);
      return names.some(n => new RegExp(`\\b${escapeRegExp(n)}\\b`, 'i').test(draft.content));
    }).length;
    if (!rosterViolation) {
      findings.push({
        rule_id: null,
        rule_name: 'Grand Lore Chapter Roster Gate',
        status: 'PASS',
        severity: 'ADVISORY',
        entity_id: null,
        message: `Roster verified: ${presentCount}/${mustAppear.length} featured/POV entries on-page, 0/${forbiddenEntries.length} forbidden entries leaked${plannedEvents.length ? `, ${plannedEvents.length} pre-planned event(s) tracked` : ''}.`,
        evidence_locator: `Chapter ${V} Roster`,
        excerpt: ''
      });
    }
  }

  // Deterministic Long-Horizon Saga Continuity Gates (Progression, Epistemic Secrets, Chekhov Threads, Glossary & Sliding Cooldowns)
  const sagaFindings = sagaEngine.evaluateSagaForDraft(db, projectId, chapter, draft);
  if (sagaFindings.length > 0) {
    findings.push(...sagaFindings);
  }

  // Deterministic blueprint & causal beat / Scene Loom execution telemetry (non-blocking ADVISORY audit)
  const chapterBeats = listBeats(db, projectId, chapterId);
  const linkedRun = db.prepare('SELECT scene_plan_json FROM runs WHERE project_id = ? AND result_draft_id = ? ORDER BY created_at DESC LIMIT 1').get(projectId, draft.id)
    || db.prepare('SELECT scene_plan_json FROM runs WHERE project_id = ? AND chapter_id = ? ORDER BY created_at DESC LIMIT 1').get(projectId, chapterId);
  let loomAnchors = [];
  if (linkedRun?.scene_plan_json) {
    try {
      const sp = JSON.parse(linkedRun.scene_plan_json);
      if (Array.isArray(sp.anchored_entities)) loomAnchors = sp.anchored_entities.map(s => String(s || '').trim()).filter(Boolean);
    } catch {}
  }
  if (draft.content.trim().length > 0 && (chapterBeats.length > 0 || loomAnchors.length > 0 || blueprint.protected_motifs?.trim())) {
    const lowerDraft = draft.content.toLowerCase();
    const motifs = String(blueprint.protected_motifs || '').split(',').map(s => s.trim()).filter(Boolean);
    const motifHits = motifs.filter(m => lowerDraft.includes(m.toLowerCase()));
    const beatAnchors = [...new Set([
      ...loomAnchors,
      ...chapterBeats.flatMap(b => `${b.characters_text || ''},${b.items_text || ''}`.split(',').map(s => s.trim()).filter(Boolean))
    ])];
    const anchorHits = beatAnchors.filter(a => lowerDraft.includes(a.toLowerCase()));
    const parts = [];
    if (chapterBeats.length > 0) parts.push(`${chapterBeats.length} causal beat(s) mapped`);
    if (beatAnchors.length > 0) parts.push(`${anchorHits.length}/${beatAnchors.length} Scene Loom / Beat anchors on-page`);
    if (motifs.length > 0) parts.push(`${motifHits.length}/${motifs.length} protected motif(s) woven`);
    findings.push({
      rule_id: null,
      rule_name: 'Blueprint & Scene Loom telemetry',
      status: 'PASS',
      severity: 'ADVISORY',
      entity_id: null,
      message: parts.join(' · ') || 'Blueprint voice contract verified.',
      evidence_locator: 'Scene Loom Compiler',
      excerpt: ''
    });
  }

  let overall = 'PASS';
  if (findings.some(f => f.status === 'ERROR')) overall = 'ERROR';
  else if (findings.some(f => f.status === 'FAIL')) overall = 'FAIL';
  else if (findings.some(f => f.status === 'UNKNOWN')) overall = 'UNKNOWN';

  const summary = overall === 'PASS'
    ? `All ${findings.length} story checks passed for draft v${draft.version}.`
    : `${findings.filter(f => f.status === 'FAIL').length} issue(s) and ${findings.filter(f => f.status === 'UNKNOWN').length} ambiguous item(s) across ${findings.length} check(s) for draft v${draft.version}.`;

  const coverageGaps = [
    'Unmodeled world facts not yet registered in fact_history',
    'Implicit metaphor, sarcasm, or unstated causal implications',
    'External real-world factual accuracy (requires human review)'
  ];

  const reportId = id('rep');
  const t = now();
  transaction(db, () => {
    db.prepare('INSERT INTO validation_reports (id,project_id,chapter_id,draft_id,draft_hash,snapshot_revision,rule_set_hash,overall_status,summary,coverage_gaps_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(reportId, projectId, chapterId, draft.id, draft.content_hash, S, ruleSetHash, overall, summary, JSON.stringify(coverageGaps), t);
    const insF = db.prepare('INSERT INTO findings (id,report_id,rule_id,rule_name,status,severity,entity_id,message,evidence_locator,excerpt) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const f of findings) {
      insF.run(id('fnd'), reportId, f.rule_id, f.rule_name, f.status, f.severity, f.entity_id, f.message, f.evidence_locator, f.excerpt);
    }
  });

  return {
    report: db.prepare('SELECT * FROM validation_reports WHERE id = ?').get(reportId),
    findings: db.prepare('SELECT * FROM findings WHERE report_id = ?').all(reportId)
  };
}

function stageChapterChangeSet(db, projectId, chapterId, draftId, reportId, user, proposedFacts = []) {
  requirePermission(db, projectId, user, 'stage_changeset');
  const project = getProject(db, projectId);
  const draft = db.prepare('SELECT * FROM draft_versions WHERE id = ? AND chapter_id = ? AND project_id = ?').get(draftId, chapterId, projectId);
  if (!draft) throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Draft not found.');
  const report = db.prepare('SELECT * FROM validation_reports WHERE id = ? AND project_id = ?').get(reportId, projectId);
  if (!report) throw new HttpError(404, 'REPORT_NOT_FOUND', 'Validation report not found.');

  // I3 Artifact binding
  if (report.draft_id !== draft.id || report.draft_hash !== draft.content_hash) {
    throw new HttpError(412, 'ARTIFACT_MISMATCH', 'Validation report does not match this draft version. Run validation on the current draft first.');
  }
  if (report.snapshot_revision !== project.canonical_revision) {
    throw new HttpError(409, 'STALE_REPORT', `Validation report was run against revision ${report.snapshot_revision}, but project head is ${project.canonical_revision}. Revalidate first.`);
  }

  const validFacts = [];
  if (Array.isArray(proposedFacts)) {
    const findEnt = db.prepare('SELECT id, canonical_name FROM entities WHERE id = ? AND project_id = ?');
    for (const pf of proposedFacts) {
      if (!pf || !pf.subject_id || !pf.predicate || !pf.object_value) continue;
      const ent = findEnt.get(String(pf.subject_id), projectId);
      if (!ent) continue;
      validFacts.push({
        subject_id: ent.id,
        subject_name: ent.canonical_name,
        predicate: String(pf.predicate).trim(),
        object_value: String(pf.object_value).trim()
      });
    }
  }

  const proposal = { chapter_id: chapterId, draft_id: draft.id, draft_version: draft.version, draft_hash: draft.content_hash, proposed_facts: validFacts };
  const csHash = hashOf({ kind: 'chapter_accept', base_revision: project.canonical_revision, report_id: report.id, proposal });
  const csId = id('cs');
  const t = now();

  transaction(db, () => {
    db.prepare("UPDATE change_sets SET status = 'invalidated' WHERE project_id = ? AND chapter_id = ? AND kind = 'chapter_accept' AND status IN ('staged','approved')")
      .run(projectId, chapterId);
    db.prepare('INSERT INTO change_sets (id,project_id,chapter_id,kind,draft_id,draft_hash,report_id,base_revision,proposal_json,change_set_hash,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(csId, projectId, chapterId, 'chapter_accept', draft.id, draft.content_hash, report.id, project.canonical_revision, JSON.stringify(proposal), csHash, 'staged', user.id, t);
  });
  return db.prepare('SELECT * FROM change_sets WHERE id = ?').get(csId);
}

function proposeAmendment(db, projectId, user, { subjectId, predicate, objectValue, validFrom, reason, sourceLocator }) {
  requirePermission(db, projectId, user, 'stage_changeset');
  const project = getProject(db, projectId);
  const ent = db.prepare('SELECT * FROM entities WHERE id = ? AND project_id = ?').get(subjectId, projectId);
  if (!ent) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'Entity not found.');
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) throw new HttpError(422, 'REASON_REQUIRED', 'An amendment proposal requires a written reason.');
  const cleanPred = String(predicate || 'status').trim();
  const cleanVal = String(objectValue || '').trim();
  if (!cleanVal) throw new HttpError(422, 'VALUE_REQUIRED', 'New fact value is required.');
  const vFrom = toInt(validFrom, 1);

  const proposal = { subject_id: subjectId, subject_name: ent.canonical_name, predicate: cleanPred, object_value: cleanVal, valid_from: vFrom, reason: cleanReason, source_locator: String(sourceLocator || 'Editorial amendment').trim() };
  const csHash = hashOf({ kind: 'amendment', base_revision: project.canonical_revision, proposal });
  const csId = id('cs');
  const t = now();

  db.prepare('INSERT INTO change_sets (id,project_id,chapter_id,kind,draft_id,draft_hash,report_id,base_revision,proposal_json,change_set_hash,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(csId, projectId, null, 'amendment', null, null, null, project.canonical_revision, JSON.stringify(proposal), csHash, 'staged', user.id, t);
  db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
    .run(id('aud'), projectId, user.id, 'amendment.proposed', JSON.stringify({ change_set_id: csId, ...proposal }), t);
  return db.prepare('SELECT * FROM change_sets WHERE id = ?').get(csId);
}

function approveChangeSet(db, projectId, changeSetId, user, { decision = 'APPROVED', rationale = '' }) {
  const role = requirePermission(db, projectId, user, 'approve');
  const project = getProject(db, projectId);
  const cs = db.prepare('SELECT * FROM change_sets WHERE id = ? AND project_id = ?').get(changeSetId, projectId);
  if (!cs) throw new HttpError(404, 'CHANGESET_NOT_FOUND', 'Change set not found.');
  if (cs.status !== 'staged' && cs.status !== 'approved') {
    throw new HttpError(409, 'INVALID_STATE', `Change set is "${cs.status}" and cannot be approved.`);
  }
  if (cs.base_revision !== project.canonical_revision) {
    throw new HttpError(409, 'STALE_REVISION', `Change set targets revision ${cs.base_revision}, but project head is ${project.canonical_revision}.`);
  }

  if (decision === 'APPROVED' && cs.kind === 'chapter_accept') {
    const report = db.prepare('SELECT * FROM validation_reports WHERE id = ?').get(cs.report_id);
    const findings = db.prepare('SELECT * FROM findings WHERE report_id = ?').all(cs.report_id);
    // I7: Blocking FAIL or ERROR cannot be approved.
    const blocking = findings.filter(f => (f.status === 'FAIL' || f.status === 'ERROR') && f.severity === 'BLOCKING');
    if (!report || blocking.length > 0) {
      throw new HttpError(422, 'BLOCKING_FINDINGS', `Cannot approve: ${blocking.length} blocking failure(s) remain in report ${cs.report_id}. Revise the draft and revalidate.`);
    }
  }

  const appId = id('apr');
  const t = now();
  transaction(db, () => {
    db.prepare('INSERT INTO approvals (id,project_id,change_set_id,change_set_hash,report_id,base_revision,approver_id,approver_role,decision,rationale,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(appId, projectId, cs.id, cs.change_set_hash, cs.report_id, cs.base_revision, user.id, role, decision, String(rationale || '').trim(), t);
    db.prepare('UPDATE change_sets SET status = ? WHERE id = ?')
      .run(decision === 'APPROVED' ? 'approved' : 'withdrawn', cs.id);
    db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id('aud'), projectId, user.id, `changeset.${decision.toLowerCase()}`, JSON.stringify({ change_set_id: cs.id, role, rationale }), t);
  });
  return db.prepare('SELECT * FROM approvals WHERE id = ?').get(appId);
}

function commitChangeSet(db, projectId, { changeSetId, expectedRevision, idempotencyKey }, user) {
  requirePermission(db, projectId, user, 'commit');
  const key = String(idempotencyKey || '').trim();
  if (!key) throw new HttpError(422, 'IDEMPOTENCY_KEY_REQUIRED', 'An Idempotency-Key is required for canonical commits.');
  const expRev = toInt(expectedRevision, -1);

  return transaction(db, () => {
    const project = getProject(db, projectId);
    const cs = db.prepare('SELECT * FROM change_sets WHERE id = ? AND project_id = ?').get(changeSetId, projectId);
    const reqHash = hashOf({ projectId, changeSetId, expectedRevision: expRev, changeSetHash: cs ? cs.change_set_hash : null });

    // Section 11.1: Check idempotency key BEFORE rejecting stale expected_revision!
    const existing = db.prepare('SELECT * FROM canonical_commits WHERE project_id = ? AND idempotency_key = ?').get(projectId, key);
    if (existing) {
      if (existing.request_hash === reqHash) {
        return { commit: existing, idempotentReplay: true };
      }
      throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used with a different commit payload.');
    }

    if (!cs) throw new HttpError(404, 'CHANGESET_NOT_FOUND', 'Change set not found.');
    if (project.canonical_revision !== expRev) {
      throw new HttpError(409, 'STALE_REVISION', `Expected canonical revision ${expRev}, but project head is ${project.canonical_revision}.`);
    }
    if (cs.status !== 'approved') {
      throw new HttpError(409, 'NOT_APPROVED', `Change set must be approved before committing (current status: ${cs.status}).`);
    }

    const approval = db.prepare("SELECT * FROM approvals WHERE change_set_id = ? AND decision = 'APPROVED' AND change_set_hash = ? AND base_revision = ? ORDER BY created_at DESC LIMIT 1")
      .get(cs.id, cs.change_set_hash, expRev);
    if (!approval) {
      throw new HttpError(412, 'APPROVAL_MISMATCH', 'No valid approval matches the current change set hash and revision.');
    }

    const newRev = expRev + 1;
    const t = now();
    const commitId = id('cmt');
    const eventsToWrite = [];
    let summary = '';

    if (cs.kind === 'chapter_accept') {
      const draft = db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(cs.draft_id);
      const report = db.prepare('SELECT * FROM validation_reports WHERE id = ?').get(cs.report_id);
      if (!draft || draft.content_hash !== cs.draft_hash || !report || report.draft_hash !== draft.content_hash) {
        throw new HttpError(412, 'ARTIFACT_MISMATCH', 'Artifact hashes no longer match.');
      }
      const ch = db.prepare('SELECT * FROM chapters WHERE id = ?').get(cs.chapter_id);
      const prop = JSON.parse(cs.proposal_json || '{}');
      summary = `Accepted chapter ${ch.story_position} ("${ch.title}") draft v${draft.version}.`;
      eventsToWrite.push({
        type: 'ChapterAccepted',
        payload: {
          chapter_id: ch.id, story_position: ch.story_position, title: ch.title,
          draft_id: draft.id, draft_version: draft.version, content_hash: draft.content_hash,
          report_id: report.id, approval_id: approval.id
        }
      });
      db.prepare("UPDATE chapters SET status = 'committed', accepted_draft_id = ? WHERE id = ?").run(draft.id, ch.id);

      // Promote any selected extracted claims atomically in the same canonical revision
      for (const f of prop.proposed_facts || []) {
        if (!f?.subject_id || !f?.predicate || !f?.object_value) continue;
        db.prepare(`
          UPDATE fact_history SET recorded_to = ?
          WHERE project_id = ? AND subject_id = ? AND predicate = ? AND recorded_to IS NULL AND valid_from >= ?
        `).run(newRev, projectId, f.subject_id, f.predicate, ch.story_position);
        const assertEvtId = id('evt');
        db.prepare('INSERT INTO fact_history (id,project_id,subject_id,predicate,object_value,object_entity_id,valid_from,valid_to,recorded_from,recorded_to,source_locator,event_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(id('fact'), projectId, f.subject_id, f.predicate, f.object_value, null, ch.story_position, null, newRev, null, `Chapter ${ch.story_position}`, assertEvtId);
        eventsToWrite.push({
          event_id: assertEvtId,
          type: 'FactAsserted',
          payload: {
            subject_id: f.subject_id,
            subject_name: f.subject_name,
            predicate: f.predicate,
            object_value: f.object_value,
            valid_from: ch.story_position,
            chapter_id: ch.id,
            approval_id: approval.id
          }
        });
      }
    } else if (cs.kind === 'amendment') {
      const prop = JSON.parse(cs.proposal_json);
      summary = `Amended ${prop.subject_name}.${prop.predicate} = "${prop.object_value}" from chapter ${prop.valid_from}.`;
      // Close recorded_to on overlapping active facts (derived table only; domain_events stay immutable!)
      const prior = db.prepare(`
        SELECT id FROM fact_history
        WHERE project_id = ? AND subject_id = ? AND predicate = ? AND recorded_to IS NULL AND valid_from >= ?
      `).all(projectId, prop.subject_id, prop.predicate, prop.valid_from);
      if (prior.length > 0) {
        db.prepare(`
          UPDATE fact_history SET recorded_to = ?
          WHERE project_id = ? AND subject_id = ? AND predicate = ? AND recorded_to IS NULL AND valid_from >= ?
        `).run(newRev, projectId, prop.subject_id, prop.predicate, prop.valid_from);
        eventsToWrite.push({
          type: 'FactSuperseded',
          payload: { superseded_fact_ids: prior.map(r => r.id), reason: prop.reason, approval_id: approval.id }
        });
      }
      const assertEvtId = id('evt');
      eventsToWrite.push({
        event_id: assertEvtId,
        type: 'FactAsserted',
        payload: { ...prop, approval_id: approval.id }
      });
      db.prepare('INSERT INTO fact_history (id,project_id,subject_id,predicate,object_value,object_entity_id,valid_from,valid_to,recorded_from,recorded_to,source_locator,event_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id('fact'), projectId, prop.subject_id, prop.predicate, prop.object_value, null, prop.valid_from, null, newRev, null, prop.source_locator, assertEvtId);
    }

    db.prepare('INSERT INTO canonical_commits (id,project_id,revision,idempotency_key,request_hash,change_set_id,change_set_hash,actor_id,summary,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(commitId, projectId, newRev, key, reqHash, cs.id, cs.change_set_hash, user.id, summary, t);

    const insEvt = db.prepare('INSERT INTO domain_events (event_id,project_id,revision,event_index,type,actor_id,payload_json,recorded_at) VALUES (?,?,?,?,?,?,?,?)');
    const insOutbox = db.prepare('INSERT INTO outbox (id,project_id,revision,event_id,destination,status,attempts,created_at) VALUES (?,?,?,?,?,?,?,?)');

    eventsToWrite.forEach((ev, idx) => {
      const evId = ev.event_id || id('evt');
      insEvt.run(evId, projectId, newRev, idx, ev.type, user.id, JSON.stringify(ev.payload), t);
      for (const dest of ['graph_view', 'search_index', 'document_view']) {
        insOutbox.run(id('obx'), projectId, newRev, evId, dest, 'pending', 0, t);
      }
    });

    db.prepare("UPDATE change_sets SET status = 'committed' WHERE id = ?").run(cs.id);
    db.prepare('UPDATE projects SET canonical_revision = ? WHERE id = ?').run(newRev, projectId);
    db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id('aud'), projectId, user.id, 'canon.committed', JSON.stringify({ commit_id: commitId, revision: newRev, change_set_id: cs.id }), t);

    return { commit: db.prepare('SELECT * FROM canonical_commits WHERE id = ?').get(commitId), idempotentReplay: false };
  });
}

function getProjectionStatus(db, projectId) {
  const project = getProject(db, projectId);
  const cps = db.prepare('SELECT * FROM consumer_checkpoints WHERE project_id = ? ORDER BY destination').all(projectId);
  const pendingCounts = db.prepare("SELECT destination, COUNT(*) AS n FROM outbox WHERE project_id = ? AND status = 'pending' GROUP BY destination").all(projectId);
  const map = Object.fromEntries(pendingCounts.map(r => [r.destination, r.n]));
  return cps.map(cp => ({
    ...cp,
    head_revision: project.canonical_revision,
    lag: Math.max(0, project.canonical_revision - cp.applied_revision),
    pending_outbox: map[cp.destination] || 0
  }));
}

function reconcileProjections(db, projectId, user) {
  requirePermission(db, projectId, user, 'replay_projection');
  const project = getProject(db, projectId);
  const t = now();

  return transaction(db, () => {
    const pending = db.prepare("SELECT o.*, e.type, e.payload_json FROM outbox o JOIN domain_events e ON e.event_id = o.event_id WHERE o.project_id = ? AND o.status = 'pending' ORDER BY o.revision ASC, e.event_index ASC").all(projectId);
    for (const row of pending) {
      if (row.destination === 'search_index' && row.type === 'ChapterAccepted') {
        const payload = JSON.parse(row.payload_json);
        const draft = db.prepare('SELECT content FROM draft_versions WHERE id = ?').get(payload.draft_id);
        if (draft) {
          db.prepare('DELETE FROM search_docs WHERE project_id = ? AND doc_id = ?').run(projectId, payload.chapter_id);
          db.prepare('INSERT INTO search_docs (doc_id,project_id,doc_type,title,locator,body,recorded_revision) VALUES (?,?,?,?,?,?,?)')
            .run(payload.chapter_id, projectId, 'chapter', `Chapter ${payload.story_position} · ${payload.title}`, `Chapter ${payload.story_position}`, draft.content, row.revision);
        }
      }
      db.prepare("UPDATE outbox SET status = 'delivered', attempts = attempts + 1, delivered_at = ? WHERE id = ?").run(t, row.id);
    }
    for (const dest of ['graph_view', 'search_index', 'document_view']) {
      db.prepare('UPDATE consumer_checkpoints SET applied_revision = ?, updated_at = ? WHERE project_id = ? AND destination = ?')
        .run(project.canonical_revision, t, projectId, dest);
    }
    db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id('aud'), projectId, user.id, 'projections.reconciled', JSON.stringify({ delivered: pending.length, head_revision: project.canonical_revision }), t);
    return { delivered: pending.length, head_revision: project.canonical_revision };
  });
}

function replayProjection(db, projectId, destination, user) {
  requirePermission(db, projectId, user, 'replay_projection');
  if (!['graph_view', 'search_index', 'document_view'].includes(destination)) {
    throw new HttpError(422, 'INVALID_DESTINATION', 'Unknown projection destination.');
  }
  const project = getProject(db, projectId);
  const t = now();
  return transaction(db, () => {
    const eventsCount = db.prepare('SELECT COUNT(*) AS n FROM domain_events WHERE project_id = ?').get(projectId).n;
    if (destination === 'search_index') {
      db.prepare('DELETE FROM search_docs WHERE project_id = ?').run(projectId);
      const ins = db.prepare('INSERT INTO search_docs (doc_id,project_id,doc_type,title,locator,body,recorded_revision) VALUES (?,?,?,?,?,?,?)');
      for (const s of db.prepare('SELECT * FROM sources WHERE project_id = ?').all(projectId)) {
        ins.run(s.id, projectId, 'source', s.title, s.locator, s.excerpt, s.recorded_revision);
      }
      for (const ch of db.prepare("SELECT * FROM chapters WHERE project_id = ? AND accepted_draft_id IS NOT NULL").all(projectId)) {
        const dr = db.prepare('SELECT content FROM draft_versions WHERE id = ?').get(ch.accepted_draft_id);
        if (dr) ins.run(ch.id, projectId, 'chapter', `Chapter ${ch.story_position} · ${ch.title}`, `Chapter ${ch.story_position}`, dr.content, project.canonical_revision);
      }
    }
    db.prepare('UPDATE consumer_checkpoints SET applied_revision = ?, generation = generation + 1, updated_at = ? WHERE project_id = ? AND destination = ?')
      .run(project.canonical_revision, t, projectId, destination);
    db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id('aud'), projectId, user.id, 'projection.replayed', JSON.stringify({ destination, events_replayed: eventsCount }), t);
    return { destination, events_replayed: eventsCount, applied_revision: project.canonical_revision };
  });
}

function searchProject(db, projectId, queryText) {
  const project = getProject(db, projectId);
  const clean = String(queryText || '').trim();
  if (!clean) {
    return db.prepare('SELECT doc_id, doc_type, title, locator, body AS snippet, recorded_revision FROM search_docs WHERE project_id = ? AND CAST(recorded_revision AS INTEGER) <= ? LIMIT 20')
      .all(projectId, project.canonical_revision);
  }
  // Safe FTS5 phrase/token query: strip special operators to prevent FTS syntax errors
  const tokens = clean.match(/[A-Za-z0-9_]+/g);
  if (!tokens || !tokens.length) return [];
  const ftsQuery = tokens.map(t => `"${t}"`).join(' OR ');
  return db.prepare(`
    SELECT doc_id, doc_type, title, locator,
           snippet(search_docs, 5, '[', ']', '…', 24) AS snippet,
           recorded_revision,
           bm25(search_docs) AS rank
    FROM search_docs
    WHERE search_docs MATCH ? AND project_id = ? AND CAST(recorded_revision AS INTEGER) <= ?
    ORDER BY rank ASC
    LIMIT 20
  `).all(ftsQuery, projectId, project.canonical_revision);
}

function buildContextPacket(db, projectId, chapterId, queryText = '') {
  const project = getProject(db, projectId);
  const chapter = chapterId
    ? db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId)
    : db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position DESC LIMIT 1').get(projectId);
  const V = chapter ? chapter.story_position : 1;
  const S = project.canonical_revision;
  const blueprint = getBlueprint(db, projectId);
  const beats = chapter ? listBeats(db, projectId, chapter.id) : [];
  const chapterRoster = chapter ? listChapterRoster(db, projectId, chapter.id) : [];
  const plannedEvents = chapter ? listPlannedEvents(db, projectId, chapter.id) : [];
  const facts = queryFactsAt(db, projectId, V, S);
  const scopedFacts = evolution.pruneFactsForRoster(facts, chapterRoster, beats, chapter, 42);
  const allRelations = evolution.listEntityRelations(db, projectId);
  const rosterIdSet = new Set(chapterRoster.map(r => r.entity_id));
  const activeRelations = rosterIdSet.size > 0
    ? allRelations.filter(rel => rosterIdSet.has(rel.from_entity_id) || rosterIdSet.has(rel.to_entity_id)).slice(0, 18)
    : allRelations.slice(0, 12);
  const chronicles = evolution.listArcChronicles(db, projectId);
  const rules = db.prepare('SELECT id, name, predicate_type, severity, description, config_json FROM rules WHERE project_id = ? AND enabled = 1').all(projectId);
  const entities = db.prepare('SELECT id, canonical_name, kind, subtype, importance, summary, voice_notes FROM entities WHERE project_id = ?').all(projectId);
  const activeArcs = db.prepare('SELECT id, title, payoff_unlock_at, phase, forbidden_terms FROM arcs WHERE project_id = ? AND introduced_at <= ?').all(projectId, V);
  const sagaCapsule = sagaEngine.compileSagaContextCapsule(db, projectId, V, chapter);
  const prevBridge = neuroSymbolic.getPreviousChapterBridge(db, projectId, chapter);
  const continuityLaw = neuroSymbolic.compileUniversalContinuityLaw({ V, S, domain: project.domain, prevBridge });
  const ontology = neuroSymbolic.listProjectOntology(db, projectId);

  // Rolling story memory: pull the immediately preceding 1-2 chapters (bounded tail)
  const priorRows = db.prepare(`
    SELECT c.id, c.story_position, c.title,
      COALESCE(
        (SELECT content FROM draft_versions d WHERE d.id = c.accepted_draft_id),
        (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1)
      ) AS content
    FROM chapters c
    WHERE c.project_id = ? AND c.story_position < ?
    ORDER BY c.story_position DESC
    LIMIT 2
  `).all(projectId, V);
  const priorChapters = priorRows
    .filter(r => r.content && r.content.trim())
    .reverse()
    .map(r => ({
      id: r.id,
      story_position: r.story_position,
      title: r.title,
      excerpt: r.content.trim().slice(-900)
    }));

  // Dynamic FTS5 query derived from scene direction, beats, chapter title, and entity names
  const effectiveQuery = String(queryText || '').trim()
    || [chapter?.title || '', ...beats.map(b => b.title), ...entities.slice(0, 6).map(e => e.canonical_name)].join(' ').trim();
  const retrieved = effectiveQuery ? searchProject(db, projectId, effectiveQuery).slice(0, 5) : [];
  const draft = chapter ? getLatestDraft(db, chapter.id) : null;

  const segments = [
    { name: 'Universal Continuity Law & Precedence Hierarchy', trust: 'trusted', tokens: estimateTokens(continuityLaw.join('\n')) + 80 },
    ...(prevBridge.hasPrevious && prevBridge.summary
      ? [{ name: `Previous Chapter ${prevBridge.prevPosition} Summary & Carry-Over`, trust: 'canonical', tokens: estimateTokens(prevBridge.summary) + 30 }]
      : []),
    { name: 'Book blueprint & voice', trust: 'trusted', tokens: estimateTokens(JSON.stringify(blueprint)) + 40 },
    { name: `Grand Lore chapter roster (${chapterRoster.length}) & planned events (${plannedEvents.length})`, trust: 'trusted', tokens: estimateTokens(JSON.stringify({ chapterRoster, plannedEvents })) + 40 },
    { name: `Chapter beat sheet (${beats.length})`, trust: 'trusted', tokens: estimateTokens(JSON.stringify(beats)) + 30 },
    { name: `Active continuity rules (${rules.length})`, trust: 'trusted', tokens: estimateTokens(JSON.stringify(rules)) + 60 },
    { name: `Bitemporal facts at (V=${V}, S=${S}) (${scopedFacts.length}/${facts.length} scoped)`, trust: 'canonical', tokens: estimateTokens(JSON.stringify(scopedFacts)) + 60 },
    ...(activeRelations.length
      ? [{ name: `Active relationship & grudge graph (${activeRelations.length})`, trust: 'canonical', tokens: estimateTokens(JSON.stringify(activeRelations)) + 20 }]
      : []),
    ...(chronicles.length
      ? [{ name: `Long-horizon arc & volume chronicles (${chronicles.length})`, trust: 'canonical', tokens: estimateTokens(JSON.stringify(chronicles)) + 20 }]
      : []),
    { name: `Active story arcs (${activeArcs.length})`, trust: 'canonical', tokens: estimateTokens(JSON.stringify(activeArcs)) + 30 },
    ...(sagaCapsule.active
      ? [{ name: `Saga Long-Horizon Memory (${sagaCapsule.profileLabel})`, trust: 'canonical', tokens: estimateTokens(sagaCapsule.promptLines.join('\n')) + 20 }]
      : []),
    { name: `Preceding chapters (${priorChapters.length})`, trust: 'untrusted', tokens: estimateTokens(JSON.stringify(priorChapters)) },
    { name: 'Working chapter draft', trust: 'untrusted', tokens: estimateTokens(draft ? draft.content : '') },
    { name: `FTS5 retrieved spans (${retrieved.length})`, trust: 'untrusted', tokens: estimateTokens(JSON.stringify(retrieved)) }
  ];
  const inputTokens = segments.reduce((s, x) => s + x.tokens, 0);
  const outputReserve = 4096;
  const safetyMargin = 1024;
  const totalLimit = 16384;
  const manifestHash = hashOf({
    projectId, chapterId: chapter?.id, V, S, blueprint, beats, chapterRoster, plannedEvents, rules, facts, activeArcs,
    ...(prevBridge.summary ? { prevSummary: prevBridge.summary } : {}),
    ...(sagaCapsule.active ? { sagaLines: sagaCapsule.promptLines } : {}),
    prior_ids: priorChapters.map(c => c.id),
    retrieved_ids: retrieved.map(r => r.doc_id)
  });

  return {
    manifestHash, project, chapter, V, S, blueprint, beats, chapterRoster, plannedEvents, facts, scopedFacts, activeRelations, chronicles, rules, entities, ontology, prevBridge, continuityLaw, activeArcs, sagaCapsule, priorChapters, retrieved, segments,
    budget: { inputTokens, outputReserve, safetyMargin, totalUsed: inputTokens + outputReserve + safetyMargin, totalLimit }
  };
}

/** Neuro-symbolic generalized state mutation & candidate claim extractor. */
function extractCandidateClaims(db, projectId, prose) {
  const project = db.prepare('SELECT canonical_revision FROM projects WHERE id = ?').get(projectId);
  const latestCh = db.prepare('SELECT story_position FROM chapters WHERE project_id = ? ORDER BY story_position DESC LIMIT 1').get(projectId);
  return neuroSymbolic.extractGeneralizedStateMutations(
    db,
    projectId,
    prose,
    latestCh?.story_position || 1,
    project?.canonical_revision || 1
  );
}

const STOP_PROPER = new Set([
  'The', 'This', 'That', 'These', 'Those', 'There', 'Their', 'Then', 'They', 'When', 'Where', 'While', 'What',
  'Outside', 'Inside', 'Above', 'Below', 'Beneath', 'Beyond', 'Before', 'After', 'Across', 'Through', 'Around',
  'Chapter', 'Book', 'Part', 'Scene', 'Act', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'January', 'February', 'March', 'April', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'He', 'She', 'His', 'Her', 'Him', 'You', 'Your', 'We', 'Our', 'It', 'Its', 'But', 'And', 'For', 'Nor', 'Yet', 'Read', 'With', 'From', 'Into', 'Upon', 'Every', 'Never', 'Nothing', 'Something'
]);

const ITEM_NOUNS = [
  'satchel', 'map', 'quill', 'ink', 'parchment', 'letter', 'ledger', 'journal', 'diary', 'book', 'scroll', 'tome',
  'sextant', 'compass', 'lantern', 'key', 'lock', 'locket', 'ring', 'amulet', 'pendant', 'coin', 'watch', 'chronometer',
  'sword', 'blade', 'saber', 'dagger', 'pistol', 'revolver', 'rifle', 'shield', 'scabbard', 'spear', 'bow', 'vial', 'flask', 'chalice',
  'seal', 'envelope', 'manuscript', 'photograph', 'portrait', 'telescope', 'violin', 'cane', 'cloak', 'crown', 'relic',
  'talisman', 'pill', 'elixir', 'jade', 'cauldron', 'token', 'manual', 'slip', 'bead', 'orb', 'incense', 'array',
  'grimoire', 'staff', 'wand', 'crystal', 'potion', 'armor', 'gauntlet', 'shard', 'datapad', 'beacon', 'scanner', 'dossier', 'badge'
];

const OBJECT_NOUNS = [
  'desk', 'window', 'windows', 'panes', 'chair', 'table', 'door', 'gate', 'mirror', 'clock', 'lamp', 'candle',
  'hearth', 'fireplace', 'mantel', 'shelf', 'shelves', 'cabinet', 'chest', 'trunk', 'drawer', 'bed', 'cradle',
  'stairs', 'staircase', 'railing', 'balcony', 'altar', 'bell', 'anchor', 'mast', 'carriage', 'glass', 'goblet',
  'stele', 'brazier', 'censer', 'formation', 'pillar', 'throne', 'statue', 'console', 'airlock', 'reactor', 'portal', 'monolith', 'terminal'
];

const PLACE_NOUNS = [
  'vault', 'study', 'harbour', 'harbor', 'pier', 'dock', 'wharf', 'bridge', 'crossing', 'observatory', 'library',
  'archive', 'cellar', 'attic', 'hall', 'corridor', 'chamber', 'courtyard', 'garden', 'chapel', 'cathedral', 'temple',
  'tower', 'keep', 'citadel', 'market', 'square', 'alley', 'tavern', 'inn', 'station', 'manor', 'estate', 'house',
  'palace', 'forest', 'woods', 'cliff', 'shore', 'coast', 'island', 'river', 'valley', 'ridge', 'gatehouse', 'laboratory',
  'sect', 'pavilion', 'peak', 'grotto', 'cavern', 'pagoda', 'sanctuary', 'realm', 'abyss', 'mountain', 'shrine',
  'dungeon', 'labyrinth', 'guildhall', 'deck', 'outpost', 'precinct', 'ward', 'crypt', 'ballroom', 'coliseum'
];

function titleCasePhrase(s) {
  return String(s || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map(w => w ? w.charAt(0).toUpperCase() + w.slice(1) : '')
    .join(' ');
}

/**
 * Automatically identifies Characters, Items, Objects, Places, and Scenes in chapter prose,
 * cross-referencing existing World Bible entities and active timeline facts.
 */
function analyzeChapterElements(db, projectId, chapter, proseText = '') {
  const project = getProject(db, projectId);
  const V = chapter ? chapter.story_position : 1;
  const S = project.canonical_revision;
  const text = String(proseText || '');
  const entities = db.prepare('SELECT * FROM entities WHERE project_id = ?').all(projectId);
  const aliases = db.prepare('SELECT * FROM entity_aliases WHERE project_id = ?').all(projectId);
  const activeFacts = queryFactsAt(db, projectId, V, S);
  const beats = chapter ? listBeats(db, projectId, chapter.id) : [];

  const byLowerName = new Map();
  for (const e of entities) {
    byLowerName.set(e.canonical_name.toLowerCase(), e);
  }
  for (const a of aliases) {
    const ent = entities.find(e => e.id === a.entity_id);
    if (ent && !byLowerName.has(a.alias.toLowerCase())) byLowerName.set(a.alias.toLowerCase(), ent);
  }

  const buckets = {
    characters: new Map(),
    items: new Map(),
    objects: new Map(),
    places: new Map()
  };

  const addCandidate = (bucketKey, rawName, kind, defaultPred, defaultVal) => {
    const clean = String(rawName || '').replace(/^[\s"'“”‘’([\-]+|[\s"'“”‘’.,!?;:)\]\-]+$/g, '').replace(/'s$/i, '').trim();
    if (!clean || clean.length < 2 || clean.length > 44) return;
    const key = clean.toLowerCase();
    const existingEnt = byLowerName.get(key) || null;
    const resolvedName = existingEnt ? existingEnt.canonical_name : clean;
    const resolvedKey = resolvedName.toLowerCase();
    const targetBucket = existingEnt
      ? (existingEnt.kind === 'Character' ? 'characters' : existingEnt.kind === 'Place' ? 'places' : existingEnt.kind === 'Object' ? 'objects' : 'items')
      : bucketKey;
    const map = buckets[targetBucket] || buckets[bucketKey];
    if (map.has(resolvedKey)) return;
    const entFacts = existingEnt ? activeFacts.filter(f => f.subject_id === existingEnt.id) : [];
    map.set(resolvedKey, {
      name: resolvedName,
      kind: existingEnt ? existingEnt.kind : kind,
      tracked: Boolean(existingEnt),
      entityId: existingEnt ? existingEnt.id : null,
      facts: entFacts.map(f => ({ predicate: f.predicate, value: f.object_value })),
      factSummary: entFacts.map(f => `${f.predicate}: ${f.object_value}`).join(' · '),
      suggestedPredicate: defaultPred,
      suggestedValue: defaultVal
    });
  };

  // 1. Check all existing World Bible entities & aliases for presence in chapter text
  const lowerText = text.toLowerCase();
  for (const e of entities) {
    const names = [e.canonical_name, ...aliases.filter(a => a.entity_id === e.id).map(a => a.alias)];
    if (names.some(n => n && new RegExp(`\\b${escapeRegExp(n)}\\b`, 'i').test(text))) {
      const bKey = e.kind === 'Character' ? 'characters' : e.kind === 'Place' ? 'places' : e.kind === 'Object' ? 'objects' : 'items';
      const defPred = e.kind === 'Character' ? 'liveness' : e.kind === 'Place' ? 'status' : 'status';
      const defVal = e.kind === 'Character' ? 'alive' : 'intact';
      addCandidate(bKey, e.canonical_name, e.kind, defPred, defVal);
    }
  }

  if (chapter?.location) {
    addCandidate('places', chapter.location, 'Place', 'status', 'active');
  }

  if (text.trim()) {
    // 2. Multi-word Proper Names & Titled Names (e.g. Elias Thorne, Clara Vane, Silas Jax, Captain Mara, Harbour vault)
    const placeTailSet = new Set(PLACE_NOUNS);
    const propRe = /\b((?:Captain|Lord|Lady|Elder|Doctor|Dr\.|Master|Sister|Brother|General|Inspector|Professor|Aunt|Uncle)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?|[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/g;
    let m;
    while ((m = propRe.exec(text)) !== null) {
      const phrase = m[1].trim();
      const parts = phrase.split(/\s+/);
      if (STOP_PROPER.has(parts[0])) continue;
      const lastLower = parts[parts.length - 1].toLowerCase();
      if (placeTailSet.has(lastLower)) {
        addCandidate('places', phrase, 'Place', 'status', 'active');
      } else {
        addCandidate('characters', phrase, 'Character', 'liveness', 'alive');
      }
    }

    // Capitalized Place + lowercase place noun (e.g., "Harbour vault", "North bridge", "Salt flats")
    const namedPlaceRe = new RegExp(`\\b([A-Z][a-z]{2,}\\s+(?:${PLACE_NOUNS.join('|')}))\\b`, 'g');
    while ((m = namedPlaceRe.exec(text)) !== null) {
      const phrase = m[1].trim();
      const first = phrase.split(/\s+/)[0];
      if (!STOP_PROPER.has(first)) {
        addCandidate('places', titleCasePhrase(phrase), 'Place', 'status', 'active');
      }
    }

    // Dialogue speaker single proper names (e.g. "Read this," Elias said / whispered Clara)
    const spkRe1 = /\b([A-Z][a-z]{2,})\s+(?:said|asked|replied|whispered|murmured|called|shouted|answered|turned|reached|pulled|stepped|stood|watched)\b/g;
    while ((m = spkRe1.exec(text)) !== null) {
      const nm = m[1];
      if (STOP_PROPER.has(nm)) continue;
      const fullMatch = [...buckets.characters.values()].find(c => c.name.split(/\s+/)[0].toLowerCase() === nm.toLowerCase());
      if (!fullMatch) addCandidate('characters', nm, 'Character', 'liveness', 'alive');
    }

    // 3. Portable Narrative Items (with optional descriptive adjective, e.g., "velvet satchel", "saltwater ink", "quill", "map")
    const adjStop = new Set(['the', 'a', 'an', 'his', 'her', 'their', 'my', 'our', 'its', 'this', 'that', 'these', 'those', 'into', 'onto', 'from', 'with', 'upon', 'across', 'toward', 'towards', 'beneath', 'under', 'over', 'inside', 'outside', 'old', 'new', 'first', 'second', 'last', 'other', 'another', 'every', 'each', 'some', 'any']);
    const itemRe = new RegExp(`\\b(?:([a-zA-Z]{3,14})\\s+)?(${ITEM_NOUNS.join('|')})\\b`, 'gi');
    while ((m = itemRe.exec(text)) !== null) {
      const mod = (m[1] || '').trim();
      const noun = m[2].trim();
      const useMod = mod && !adjStop.has(mod.toLowerCase()) && !/ed$|ly$|ing$/i.test(mod) || /^(cracked|broken|frayed|velvet|brass|silver|gold|iron|saltwater|sealed|hidden|ancient|wooden|leather)$/i.test(mod);
      const label = titleCasePhrase(useMod && !adjStop.has(mod.toLowerCase()) ? `${mod} ${noun}` : noun);
      const isDamaged = /^(cracked|broken|shattered|burned|torn)$/i.test(mod);
      addCandidate('items', label, 'Item', 'status', isDamaged ? 'damaged' : 'intact');
    }

    // 4. Environmental Scene Objects (e.g., "mahogany desk", "study windows", "chair", "panes")
    const objRe = new RegExp(`\\b(?:([a-zA-Z]{3,14})\\s+)?(${OBJECT_NOUNS.join('|')})\\b`, 'gi');
    while ((m = objRe.exec(text)) !== null) {
      const mod = (m[1] || '').trim();
      const noun = m[2].trim();
      const keepMod = mod && !adjStop.has(mod.toLowerCase()) && /^(mahogany|oak|stone|iron|glass|brass|study|harbour|harbor|wooden|marble|velvet|carved|locked|open|shuttered)$/i.test(mod);
      const label = titleCasePhrase(keepMod ? `${mod} ${noun}` : noun);
      addCandidate('objects', label, 'Object', 'location', chapter ? `Chapter ${V}` : 'scene');
    }

    // 5. Scene Places / Settings (e.g., "study", "vault", "observatory")
    const placeRe = new RegExp(`\\b(?:in|inside|into|at|toward|towards|beneath|across|beyond|within|around|left|entered|reached)\\s+(?:the\\s+|his\\s+|her\\s+|their\\s+)?(?:([a-zA-Z]{3,14})\\s+)?(${PLACE_NOUNS.join('|')})\\b`, 'gi');
    while ((m = placeRe.exec(text)) !== null) {
      const mod = (m[1] || '').trim();
      const noun = m[2].trim();
      if ([...buckets.places.keys()].some(k => k.endsWith(noun.toLowerCase()))) continue;
      const keepMod = mod && !adjStop.has(mod.toLowerCase()) && !/^(buried|locked|dark|dim|quiet|silent|empty)$/i.test(mod);
      const label = titleCasePhrase(keepMod ? `${mod} ${noun}` : noun);
      addCandidate('places', label, 'Place', 'status', 'active');
    }
    // Also catch standalone place nouns in compound phrases like "study windows" -> "Study"
    for (const pn of ['study', 'vault', 'observatory', 'harbour', 'harbor', 'library', 'archive', 'cellar', 'manor', 'chapel']) {
      if (lowerText.includes(pn) && ![...buckets.places.keys()].some(k => k.includes(pn))) {
        addCandidate('places', titleCasePhrase(pn), 'Place', 'status', 'active');
      }
    }
  }

  // 6. Automatic Scene Segmentation
  const scenes = [];
  const rawBlocks = text.trim()
    ? text.split(/\n\s*(?:\*\s*\*\s*\*|---+|_{3,}|#{1,3}\s+.*)\s*\n/g).map(s => s.trim()).filter(Boolean)
    : [];

  if (rawBlocks.length > 0) {
    const charList = [...buckets.characters.values()];
    const placeList = [...buckets.places.values()];
    rawBlocks.forEach((blk, idx) => {
      const words = blk.split(/\s+/).filter(Boolean).length;
      const firstLine = blk.split(/\n+/)[0].trim();
      const presentChars = charList.filter(c => {
        const firstTok = c.name.split(/\s+/)[0];
        return new RegExp(`\\b${escapeRegExp(firstTok)}\\b`, 'i').test(blk);
      }).map(c => c.name);
      const settingMatch = placeList.find(p => new RegExp(`\\b${escapeRegExp(p.name.split(/\s+/).pop())}\\b`, 'i').test(blk));
      scenes.push({
        seq: idx + 1,
        title: rawBlocks.length === 1
          ? (chapter?.title || `Scene 1`)
          : `Scene ${idx + 1}${settingMatch ? ` · ${settingMatch.name}` : ''}`,
        setting: settingMatch ? settingMatch.name : (chapter?.location || 'Unspecified setting'),
        characters: presentChars.slice(0, 4),
        words,
        opening: firstLine.slice(0, 92) + (firstLine.length > 92 ? '…' : '')
      });
    });
  } else if (beats.length > 0) {
    beats.forEach(b => {
      scenes.push({
        seq: b.seq,
        title: b.title,
        setting: chapter?.location || 'Planned beat',
        characters: b.characters_text ? b.characters_text.split(',').map(s => s.trim()).filter(Boolean) : [],
        words: 0,
        opening: b.detail || 'Planned scene beat'
      });
    });
  }

  const characters = [...buckets.characters.values()];
  const items = [...buckets.items.values()];
  const objects = [...buckets.objects.values()];
  const places = [...buckets.places.values()];
  const totalDetected = characters.length + items.length + objects.length + places.length;
  const untrackedCount = [...characters, ...items, ...objects, ...places].filter(x => !x.tracked).length;

  return {
    characters,
    items,
    objects,
    places,
    scenes,
    totalDetected,
    untrackedCount
  };
}

function quickTrackElement(db, projectId, user, { name, kind = 'Character', predicate = '', objectValue = '', validFrom = 1, summary = '', sourceLocator = 'Write Studio Radar' }) {
  requirePermission(db, projectId, user, 'edit_draft');
  const project = getProject(db, projectId);
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new HttpError(422, 'NAME_REQUIRED', 'Entity name is required.');
  const allowedKinds = new Set(['Character', 'Item', 'Object', 'Place', 'Faction']);
  const cleanKind = allowedKinds.has(kind) ? kind : 'Item';
  const vf = Math.max(1, toInt(validFrom, 1));

  return transaction(db, () => {
    let entity = db.prepare('SELECT * FROM entities WHERE project_id = ? AND lower(canonical_name) = lower(?)').get(projectId, cleanName);
    let createdEntity = false;
    if (!entity) {
      const eid = id('ent');
      db.prepare('INSERT INTO entities (id,project_id,kind,canonical_name,summary,created_at) VALUES (?,?,?,?,?,?)')
        .run(eid, projectId, cleanKind, cleanName, String(summary || `Tracked from Chapter ${vf}`).trim(), now());
      const parts = cleanName.split(/\s+/);
      if (cleanKind === 'Character' && parts.length >= 2 && parts[0].length >= 3) {
        const existingAlias = db.prepare('SELECT entity_id FROM entity_aliases WHERE project_id = ? AND lower(alias) = lower(?)').all(projectId, parts[0]);
        if (existingAlias.length === 0) {
          db.prepare('INSERT OR IGNORE INTO entity_aliases (id,project_id,entity_id,alias,ambiguous) VALUES (?,?,?,?,0)')
            .run(id('al'), projectId, eid, parts[0]);
        }
      }
      entity = db.prepare('SELECT * FROM entities WHERE id = ?').get(eid);
      createdEntity = true;
    }

    const defaultPred = cleanKind === 'Character' ? 'liveness' : cleanKind === 'Object' ? 'location' : 'status';
    const defaultVal = cleanKind === 'Character' ? 'alive' : cleanKind === 'Object' ? `Chapter ${vf}` : cleanKind === 'Place' ? 'active' : 'intact';
    const cleanPred = String(predicate || defaultPred).trim();
    const cleanVal = String(objectValue || defaultVal).trim();

    let fact = db.prepare(`
      SELECT * FROM fact_history
      WHERE project_id = ? AND subject_id = ? AND predicate = ? AND recorded_to IS NULL
        AND valid_from <= ? AND (valid_to IS NULL OR ? < valid_to)
      ORDER BY valid_from DESC LIMIT 1
    `).get(projectId, entity.id, cleanPred, vf, vf);

    if (!fact || fact.object_value.toLowerCase() !== cleanVal.toLowerCase()) {
      if (fact) {
        db.prepare('UPDATE fact_history SET recorded_to = ? WHERE id = ?').run(project.canonical_revision, fact.id);
      }
      const fid = id('fact');
      db.prepare('INSERT INTO fact_history (id,project_id,subject_id,predicate,object_value,object_entity_id,valid_from,valid_to,recorded_from,recorded_to,source_locator,event_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(fid, projectId, entity.id, cleanPred, cleanVal, null, vf, null, project.canonical_revision, null, String(sourceLocator || `Chapter ${vf}`).trim(), null);
      fact = db.prepare('SELECT * FROM fact_history WHERE id = ?').get(fid);
    }

    const activeFacts = queryFactsAt(db, projectId, vf, project.canonical_revision);
    return { entity, fact, createdEntity, activeFacts };
  });
}

/** Word-level (or line-level for huge texts) LCS diff returning merged {type, text} segments. */
function computeDraftDiff(oldText, newText) {
  const s1 = String(oldText ?? '');
  const s2 = String(newText ?? '');
  if (s1 === s2) return s1 ? [{ type: 'same', text: s1 }] : [];
  let a = s1.match(/\S+|\s+/g) || [];
  let b = s2.match(/\S+|\s+/g) || [];
  if (a.length > 800 || b.length > 800) {
    a = s1.split(/(\n)/);
    b = s2.split(/(\n)/);
  }
  const m = a.length;
  const n = b.length;
  if (m > 900 || n > 900) {
    return [
      ...(s1 ? [{ type: 'del', text: s1 }] : []),
      ...(s2 ? [{ type: 'add', text: s2 }] : [])
    ];
  }
  const stride = n + 1;
  const dp = new Int32Array((m + 1) * stride);
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i * stride + j] = 1 + dp[(i + 1) * stride + (j + 1)];
      } else {
        const down = dp[(i + 1) * stride + j];
        const right = dp[i * stride + (j + 1)];
        dp[i * stride + j] = down >= right ? down : right;
      }
    }
  }
  const raw = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'same', text: a[i++] });
      j++;
    } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
      raw.push({ type: 'del', text: a[i++] });
    } else {
      raw.push({ type: 'add', text: b[j++] });
    }
  }
  while (i < m) raw.push({ type: 'del', text: a[i++] });
  while (j < n) raw.push({ type: 'add', text: b[j++] });

  const merged = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) prev.text += seg.text;
    else merged.push({ ...seg });
  }
  return merged;
}

/** Curriculum DAG cycle detection (DFS) before adding a prerequisite edge. */
function addCurriculumEdge(db, projectId, fromId, toId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  if (fromId === toId) throw new HttpError(422, 'CYCLE_DETECTED', 'A lesson cannot be a prerequisite of itself.');
  const edges = db.prepare('SELECT from_node_id, to_node_id FROM curriculum_edges WHERE project_id = ?').all(projectId);
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.from_node_id)) adj.set(e.from_node_id, []);
    adj.get(e.from_node_id).push(e.to_node_id);
  }
  // Check if fromId is already reachable from toId (which would form a cycle)
  const visited = new Set();
  const stack = [toId];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === fromId) throw new HttpError(422, 'CYCLE_DETECTED', 'Adding this prerequisite would create a cycle in the curriculum DAG.');
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of adj.get(cur) || []) stack.push(next);
  }
  db.prepare('INSERT OR IGNORE INTO curriculum_edges (project_id,from_node_id,to_node_id) VALUES (?,?,?)').run(projectId, fromId, toId);
}

/** Safe restricted arithmetic parser (+ - * / parentheses, numbers only). Never uses eval(). */
function evaluateSafeMath(expr) {
  const s = String(expr || '').trim();
  if (!s || s.length > 80) return { ok: false, error: 'Expression empty or too long.' };
  const tokens = s.match(/\d+(?:\.\d+)?|[+\-*/()]|\s+/g);
  if (!tokens || tokens.join('') !== s) return { ok: false, error: 'Unsupported character in math expression.' };
  const toks = tokens.filter(t => !/^\s+$/.test(t));
  let pos = 0;

  function parseExpr() {
    let left = parseTerm();
    while (toks[pos] === '+' || toks[pos] === '-') {
      const op = toks[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }
  function parseTerm() {
    let left = parseFactor();
    while (toks[pos] === '*' || toks[pos] === '/') {
      const op = toks[pos++];
      const right = parseFactor();
      if (op === '/' && right === 0) throw new Error('Division by zero');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }
  function parseFactor() {
    if (toks[pos] === '-') { pos++; return -parseFactor(); }
    if (toks[pos] === '(') {
      pos++;
      const v = parseExpr();
      if (toks[pos++] !== ')') throw new Error('Missing closing parenthesis');
      return v;
    }
    const t = toks[pos++];
    if (!t || !/^\d/.test(t)) throw new Error('Expected number');
    return Number(t);
  }

  try {
    const val = parseExpr();
    if (pos !== toks.length) return { ok: false, error: 'Unexpected trailing token.' };
    if (!Number.isFinite(val)) return { ok: false, error: 'Result is not finite.' };
    return { ok: true, value: Number(val.toFixed(6)) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function wipeProjectExecutionState(db, projectId) {
  db.prepare('DELETE FROM search_docs WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM outbox WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM run_events WHERE run_id IN (SELECT id FROM runs WHERE project_id = ?)').run(projectId);
  db.prepare('DELETE FROM usage_entries WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM runs WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM approvals WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM domain_events WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM canonical_commits WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM change_sets WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM findings WHERE report_id IN (SELECT id FROM validation_reports WHERE project_id = ?)').run(projectId);
  db.prepare('DELETE FROM validation_reports WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM chapter_roster WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM chapter_planned_events WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM chapter_beats WHERE project_id = ?').run(projectId);
  db.prepare('UPDATE chapters SET accepted_draft_id = NULL WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM draft_versions WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM chapters WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM curriculum_assessments WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM curriculum_edges WHERE project_id = ?').run(projectId);
  db.prepare('DELETE FROM curriculum_nodes WHERE project_id = ?').run(projectId);
}

function restartProject(db, projectId, user, { keepWorld = true, newTitle = '' } = {}) {
  requirePermission(db, projectId, user, 'manage_team');
  const project = getProject(db, projectId);
  const cleanNewTitle = String(newTitle || '').trim();
  const nextTitle = cleanNewTitle || project.title;
  const t = now();

  transaction(db, () => {
    wipeProjectExecutionState(db, projectId);
    sagaEngine.wipeSagaProjectState(db, projectId, { keepWorld: Boolean(keepWorld) });

    if (!keepWorld) {
      db.prepare('UPDATE fact_history SET object_entity_id = NULL WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM fact_history WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM entity_aliases WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM entities WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM sources WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM arcs WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM rules WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM project_ontology WHERE project_id = ?').run(projectId);
      db.prepare('DELETE FROM project_blueprints WHERE project_id = ?').run(projectId);
    } else {
      db.prepare('DELETE FROM fact_history WHERE project_id = ? AND recorded_to IS NOT NULL').run(projectId);
      db.prepare('UPDATE fact_history SET recorded_from = 1, recorded_to = NULL, event_id = NULL WHERE project_id = ?').run(projectId);
      db.prepare('UPDATE sources SET recorded_revision = 1 WHERE project_id = ?').run(projectId);
      const insSearch = db.prepare('INSERT INTO search_docs (doc_id,project_id,doc_type,title,locator,body,recorded_revision) VALUES (?,?,?,?,?,?,?)');
      for (const s of db.prepare('SELECT * FROM sources WHERE project_id = ?').all(projectId)) {
        insSearch.run(s.id, projectId, 'source', s.title, s.locator, s.excerpt, 1);
      }
      db.prepare("UPDATE arcs SET status = 'gate_closed', last_touched = introduced_at WHERE project_id = ?").run(projectId);
    }

    db.prepare('UPDATE projects SET title = ?, canonical_revision = 1 WHERE id = ?').run(nextTitle, projectId);
    const cmtId = id('cmt');
    db.prepare('INSERT INTO canonical_commits (id,project_id,revision,idempotency_key,request_hash,change_set_id,change_set_hash,actor_id,summary,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(cmtId, projectId, 1, `restart-${id('k')}`, sha256(projectId), null, sha256(projectId), user.id, `Restarted "${nextTitle}" at Revision 1.`, t);
    db.prepare('INSERT INTO domain_events (event_id,project_id,revision,event_index,type,actor_id,payload_json,recorded_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id('evt'), projectId, 1, 0, 'ProjectRestarted', user.id, JSON.stringify({ title: nextTitle, keep_world: Boolean(keepWorld) }), t);

    db.prepare('DELETE FROM consumer_checkpoints WHERE project_id = ?').run(projectId);
    const insCp = db.prepare('INSERT INTO consumer_checkpoints (project_id,destination,applied_revision,generation,updated_at) VALUES (?,?,?,?,?)');
    for (const dest of ['graph_view', 'search_index', 'document_view']) {
      insCp.run(projectId, dest, 1, 1, t);
    }

    if (project.domain === 'narrative') {
      const chId = id('ch');
      db.prepare('INSERT INTO chapters (id,project_id,story_position,title,book_label,pov,location,status) VALUES (?,?,?,?,?,?,?,?)')
        .run(chId, projectId, 1, 'Chapter 1', 'Book I', '', '', 'draft');
      const initial = normalizeText('');
      db.prepare('INSERT INTO draft_versions (id,project_id,chapter_id,version,content,content_hash,base_revision,author_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id('dr'), projectId, chId, 1, initial, sha256(initial), 1, user.id, 'Restarted blank draft', t);

      const ruleCount = db.prepare('SELECT COUNT(*) AS n FROM rules WHERE project_id = ?').get(projectId).n;
      if (!keepWorld || ruleCount === 0) {
        const insRule = db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
        insRule.run(id('rule'), projectId, 'Item ownership & intact state', 'item_ownership', 'BLOCKING', 'Using, drawing, or wielding an item requires status == intact at the chapter story time.', JSON.stringify({ action_verbs: ['draw', 'drew', 'wield', 'wielded', 'swung', 'raised', 'unsheathed'] }), 1, 1, t);
        insRule.run(id('rule'), projectId, 'Character liveness', 'character_liveness', 'BLOCKING', 'Characters marked dead cannot speak or act in later chapters.', JSON.stringify({ action_verbs: ['said', 'spoke', 'walked', 'stood', 'ran', 'replied'] }), 1, 1, t);
        insRule.run(id('rule'), projectId, 'Ambiguous alias disambiguation', 'alias_disambiguation', 'REVIEW', 'Shared character or item aliases must be disambiguated.', '{}', 1, 1, t);
        insRule.run(id('rule'), projectId, 'Arc payoff gate', 'arc_payoff_gate', 'REVIEW', 'Gated story arcs cannot be resolved before their unlock chapter.', '{}', 1, 1, t);
      }
    }

    db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
      .run(id('aud'), projectId, user.id, 'project.restarted', JSON.stringify({ keep_world: Boolean(keepWorld) }), t);
  });

  return getProject(db, projectId);
}

function deleteProject(db, projectId, user) {
  requirePermission(db, projectId, user, 'manage_team');
  const project = getProject(db, projectId);

  transaction(db, () => {
    wipeProjectExecutionState(db, projectId);
    sagaEngine.wipeSagaProjectState(db, projectId, { keepWorld: false });
    db.prepare('UPDATE fact_history SET object_entity_id = NULL WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM fact_history WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM entity_aliases WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM entities WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM sources WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM arcs WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM rules WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM project_ontology WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM consumer_checkpoints WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM project_blueprints WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM audit_records WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM memberships WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
  });

  return { id: projectId, title: project.title };
}

function resetChapter(db, projectId, chapterId, user, { clearBeats = false } = {}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const project = getProject(db, projectId);
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  const t = now();

  transaction(db, () => {
    if (clearBeats) {
      db.prepare('DELETE FROM chapter_beats WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
    }
    db.prepare('DELETE FROM run_events WHERE run_id IN (SELECT id FROM runs WHERE project_id = ? AND chapter_id = ?)').run(projectId, chapterId);
    db.prepare('DELETE FROM runs WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
    db.prepare("UPDATE change_sets SET status = 'invalidated' WHERE project_id = ? AND chapter_id = ? AND status IN ('staged','approved')").run(projectId, chapterId);

    const blank = normalizeText('');
    if (!chapter.accepted_draft_id) {
      db.prepare('UPDATE canonical_commits SET change_set_id = NULL WHERE project_id = ? AND change_set_id IN (SELECT id FROM change_sets WHERE project_id = ? AND chapter_id = ?)').run(projectId, projectId, chapterId);
      db.prepare('DELETE FROM approvals WHERE project_id = ? AND (change_set_id IN (SELECT id FROM change_sets WHERE project_id = ? AND chapter_id = ?) OR report_id IN (SELECT id FROM validation_reports WHERE project_id = ? AND chapter_id = ?))').run(projectId, projectId, chapterId, projectId, chapterId);
      db.prepare('DELETE FROM change_sets WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
      db.prepare('DELETE FROM findings WHERE report_id IN (SELECT id FROM validation_reports WHERE project_id = ? AND chapter_id = ?)').run(projectId, chapterId);
      db.prepare('DELETE FROM validation_reports WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
      db.prepare('DELETE FROM draft_versions WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
      db.prepare('INSERT INTO draft_versions (id,project_id,chapter_id,version,content,content_hash,base_revision,author_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id('dr'), projectId, chapterId, 1, blank, sha256(blank), project.canonical_revision, user.id, 'Chapter restarted to blank draft', t);
    } else {
      const latest = getLatestDraft(db, chapterId);
      const nextVer = latest ? latest.version + 1 : 1;
      db.prepare("UPDATE chapters SET status = 'draft' WHERE id = ? AND project_id = ?").run(chapterId, projectId);
      db.prepare('INSERT INTO draft_versions (id,project_id,chapter_id,version,content,content_hash,base_revision,author_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id('dr'), projectId, chapterId, nextVer, blank, sha256(blank), project.canonical_revision, user.id, 'Chapter restarted to blank draft', t);
    }
  });

  return db.prepare('SELECT * FROM chapters WHERE id = ?').get(chapterId);
}

function deleteChapter(db, projectId, chapterId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  getProject(db, projectId);
  const chapter = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  const count = db.prepare('SELECT COUNT(*) AS n FROM chapters WHERE project_id = ?').get(projectId).n;
  if (count <= 1) {
    throw new HttpError(422, 'LAST_CHAPTER', 'Cannot delete the only chapter in a workspace. Use Restart Story instead.');
  }

  transaction(db, () => {
    db.prepare('DELETE FROM search_docs WHERE project_id = ? AND doc_id = ?').run(projectId, chapterId);
    db.prepare(`
      DELETE FROM run_events WHERE run_id IN (
        SELECT id FROM runs WHERE project_id = ? AND (
          chapter_id = ?
          OR base_draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?)
          OR result_draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?)
          OR report_id IN (SELECT id FROM validation_reports WHERE chapter_id = ?)
        )
      )
    `).run(projectId, chapterId, chapterId, chapterId, chapterId);
    db.prepare(`
      DELETE FROM runs WHERE project_id = ? AND (
        chapter_id = ?
        OR base_draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?)
        OR result_draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?)
        OR report_id IN (SELECT id FROM validation_reports WHERE chapter_id = ?)
      )
    `).run(projectId, chapterId, chapterId, chapterId, chapterId);
    db.prepare('UPDATE canonical_commits SET change_set_id = NULL WHERE project_id = ? AND change_set_id IN (SELECT id FROM change_sets WHERE project_id = ? AND (chapter_id = ? OR draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?) OR report_id IN (SELECT id FROM validation_reports WHERE chapter_id = ?)))')
      .run(projectId, projectId, chapterId, chapterId, chapterId);
    db.prepare('DELETE FROM approvals WHERE project_id = ? AND (change_set_id IN (SELECT id FROM change_sets WHERE project_id = ? AND (chapter_id = ? OR draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?) OR report_id IN (SELECT id FROM validation_reports WHERE chapter_id = ?))) OR report_id IN (SELECT id FROM validation_reports WHERE project_id = ? AND (chapter_id = ? OR draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?))))')
      .run(projectId, projectId, chapterId, chapterId, chapterId, projectId, chapterId, chapterId);
    db.prepare('DELETE FROM change_sets WHERE project_id = ? AND (chapter_id = ? OR draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?) OR report_id IN (SELECT id FROM validation_reports WHERE chapter_id = ?))')
      .run(projectId, chapterId, chapterId, chapterId);
    db.prepare('DELETE FROM findings WHERE report_id IN (SELECT id FROM validation_reports WHERE project_id = ? AND (chapter_id = ? OR draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?)))')
      .run(projectId, chapterId, chapterId);
    db.prepare('DELETE FROM validation_reports WHERE project_id = ? AND (chapter_id = ? OR draft_id IN (SELECT id FROM draft_versions WHERE chapter_id = ?))')
      .run(projectId, chapterId, chapterId);
    db.prepare('DELETE FROM chapter_roster WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
    db.prepare('DELETE FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
    db.prepare('DELETE FROM chapter_beats WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
    db.prepare('UPDATE chapters SET accepted_draft_id = NULL WHERE id = ? AND project_id = ?').run(chapterId, projectId);
    db.prepare('DELETE FROM draft_versions WHERE project_id = ? AND chapter_id = ?').run(projectId, chapterId);
    db.prepare('DELETE FROM chapters WHERE id = ? AND project_id = ?').run(chapterId, projectId);
  });

  return { deletedId: chapterId, title: chapter.title };
}

function listChapterRoster(db, projectId, chapterId = null) {
  if (chapterId) {
    return db.prepare(`
      SELECT cr.*, e.canonical_name, e.kind, e.subtype, e.importance, e.summary, e.biology, e.first_impression, e.voice_notes
      FROM chapter_roster cr
      JOIN entities e ON e.id = cr.entity_id
      WHERE cr.project_id = ? AND cr.chapter_id = ?
      ORDER BY CASE cr.presence_mode WHEN 'pov' THEN 0 WHEN 'featured' THEN 1 WHEN 'mentioned' THEN 2 ELSE 3 END, e.canonical_name ASC
    `).all(projectId, chapterId);
  }
  return db.prepare(`
    SELECT cr.*, e.canonical_name, e.kind, e.subtype, e.importance, e.summary, e.biology, e.first_impression, c.story_position, c.title AS chapter_title
    FROM chapter_roster cr
    JOIN entities e ON e.id = cr.entity_id
    JOIN chapters c ON c.id = cr.chapter_id
    WHERE cr.project_id = ?
    ORDER BY c.story_position ASC, CASE cr.presence_mode WHEN 'pov' THEN 0 WHEN 'featured' THEN 1 WHEN 'mentioned' THEN 2 ELSE 3 END
  `).all(projectId);
}

function upsertChapterRosterEntry(db, projectId, chapterId, user, {
  entityId,
  presenceMode = 'featured',
  chapterRole = '',
  initialState = '',
  targetState = '',
  notes = ''
}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const ch = db.prepare('SELECT id FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  const ent = db.prepare('SELECT id FROM entities WHERE id = ? AND project_id = ?').get(entityId, projectId);
  if (!ent) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'Entity not found.');
  const allowedModes = new Set(['pov', 'featured', 'mentioned', 'forbidden']);
  const cleanMode = allowedModes.has(presenceMode) ? presenceMode : 'featured';
  const existing = db.prepare('SELECT id FROM chapter_roster WHERE chapter_id = ? AND entity_id = ?').get(chapterId, entityId);
  const rid = existing ? existing.id : id('ros');
  db.prepare(`
    INSERT INTO chapter_roster (id, project_id, chapter_id, entity_id, presence_mode, chapter_role, initial_state, target_state, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(chapter_id, entity_id) DO UPDATE SET
      presence_mode = excluded.presence_mode,
      chapter_role = excluded.chapter_role,
      initial_state = excluded.initial_state,
      target_state = excluded.target_state,
      notes = excluded.notes
  `).run(
    rid,
    projectId,
    chapterId,
    entityId,
    cleanMode,
    String(chapterRole || '').trim().slice(0, 120),
    String(initialState || '').trim().slice(0, 100),
    String(targetState || '').trim().slice(0, 100),
    String(notes || '').trim().slice(0, 260)
  );
  return listChapterRoster(db, projectId, chapterId).find(r => r.entity_id === entityId);
}

function deleteChapterRosterEntry(db, projectId, rosterId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  db.prepare('DELETE FROM chapter_roster WHERE id = ? AND project_id = ?').run(rosterId, projectId);
}

function listPlannedEvents(db, projectId, chapterId = null) {
  if (chapterId) {
    return db.prepare(`
      SELECT * FROM chapter_planned_events
      WHERE project_id = ? AND chapter_id = ?
      ORDER BY seq ASC, created_at ASC
    `).all(projectId, chapterId);
  }
  return db.prepare(`
    SELECT pe.*, c.story_position, c.title AS chapter_title
    FROM chapter_planned_events pe
    JOIN chapters c ON c.id = pe.chapter_id
    WHERE pe.project_id = ?
    ORDER BY c.story_position ASC, pe.seq ASC
  `).all(projectId);
}

function addPlannedEvent(db, projectId, chapterId, user, {
  title,
  characterNames = '',
  objectNames = '',
  locationName = '',
  timeMarker = '',
  eventAction = '',
  plotMovement = '',
  consequenceFact = '',
  status = 'planned'
}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const ch = db.prepare('SELECT id FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
  const cleanTitle = String(title || eventAction || '').trim().slice(0, 140);
  if (!cleanTitle) throw new HttpError(422, 'EVENT_TITLE_REQUIRED', 'Event title or action is required.');
  const maxSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ?').get(projectId, chapterId).m;
  const eid = id('pev');
  const safeStatus = ['planned', 'woven', 'deferred'].includes(status) ? status : 'planned';
  db.prepare(`
    INSERT INTO chapter_planned_events (
      id, project_id, chapter_id, seq, title,
      character_names, object_names, location_name, time_marker,
      event_action, plot_movement, consequence_fact, status, created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    eid,
    projectId,
    chapterId,
    maxSeq + 1,
    cleanTitle,
    String(characterNames || '').trim().slice(0, 200),
    String(objectNames || '').trim().slice(0, 200),
    String(locationName || '').trim().slice(0, 140),
    String(timeMarker || '').trim().slice(0, 100),
    String(eventAction || cleanTitle).trim().slice(0, 360),
    String(plotMovement || '').trim().slice(0, 200),
    String(consequenceFact || '').trim().slice(0, 200),
    safeStatus,
    now()
  );
  return db.prepare('SELECT * FROM chapter_planned_events WHERE id = ?').get(eid);
}

function updatePlannedEvent(db, projectId, eventId, user, patch = {}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const cur = db.prepare('SELECT * FROM chapter_planned_events WHERE id = ? AND project_id = ?').get(eventId, projectId);
  if (!cur) throw new HttpError(404, 'EVENT_NOT_FOUND', 'Planned event not found.');
  const nextStatus = patch.status && ['planned', 'woven', 'deferred'].includes(patch.status) ? patch.status : cur.status;
  db.prepare(`
    UPDATE chapter_planned_events SET
      title = ?, character_names = ?, object_names = ?, location_name = ?,
      time_marker = ?, event_action = ?, plot_movement = ?, consequence_fact = ?, status = ?
    WHERE id = ? AND project_id = ?
  `).run(
    String(patch.title ?? cur.title).trim().slice(0, 140) || cur.title,
    String(patch.character_names ?? patch.characterNames ?? cur.character_names).trim().slice(0, 200),
    String(patch.object_names ?? patch.objectNames ?? cur.object_names).trim().slice(0, 200),
    String(patch.location_name ?? patch.locationName ?? cur.location_name).trim().slice(0, 140),
    String(patch.time_marker ?? patch.timeMarker ?? cur.time_marker).trim().slice(0, 100),
    String(patch.event_action ?? patch.eventAction ?? cur.event_action).trim().slice(0, 360),
    String(patch.plot_movement ?? patch.plotMovement ?? cur.plot_movement).trim().slice(0, 200),
    String(patch.consequence_fact ?? patch.consequenceFact ?? cur.consequence_fact).trim().slice(0, 200),
    nextStatus,
    eventId,
    projectId
  );
  return db.prepare('SELECT * FROM chapter_planned_events WHERE id = ?').get(eventId);
}

function deletePlannedEvent(db, projectId, eventId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  const cur = db.prepare('SELECT * FROM chapter_planned_events WHERE id = ? AND project_id = ?').get(eventId, projectId);
  if (!cur) return;
  transaction(db, () => {
    db.prepare('DELETE FROM chapter_planned_events WHERE id = ? AND project_id = ?').run(eventId, projectId);
    const rem = db.prepare('SELECT id FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ? ORDER BY seq ASC').all(projectId, cur.chapter_id);
    const upd = db.prepare('UPDATE chapter_planned_events SET seq = ? WHERE id = ?');
    rem.forEach((r, idx) => upd.run(idx + 1, r.id));
  });
}

function syncPlannedEventsToBeats(db, projectId, chapterId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  const events = listPlannedEvents(db, projectId, chapterId).filter(e => e.status !== 'deferred');
  if (!events.length) return listBeats(db, projectId, chapterId);
  const causalityCycle = ['OPENING', 'THEREFORE', 'BUT', 'THEREFORE', 'BUT', 'THEREFORE'];
  const roleCycle = ['hook', 'discovery', 'confrontation', 'climax', 'reversal', 'resonance'];
  const beatsInput = events.map((ev, idx) => ({
    title: ev.title,
    beat_role: roleCycle[idx % roleCycle.length],
    causality: idx === 0 ? 'OPENING' : causalityCycle[idx % causalityCycle.length],
    polarity_shift: ev.plot_movement || 'Setup → Shift',
    pov_goal: ev.event_action || ev.title,
    obstacle: ev.consequence_fact || '',
    target_tension: Math.min(10, 4 + Math.round((idx / Math.max(1, events.length - 1)) * 5)),
    characters_text: ev.character_names,
    items_text: [ev.object_names, ev.location_name].filter(Boolean).join(' · '),
    detail: [
      ev.time_marker ? `[Time: ${ev.time_marker}]` : '',
      ev.location_name ? `[Place: ${ev.location_name}]` : '',
      ev.event_action,
      ev.plot_movement ? `Plot movement: ${ev.plot_movement}` : ''
    ].filter(Boolean).join(' ')
  }));
  return replaceChapterBeats(db, projectId, chapterId, user, beatsInput);
}

function updateEntityDetails(db, projectId, entityId, user, patch = {}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const cur = db.prepare('SELECT * FROM entities WHERE id = ? AND project_id = ?').get(entityId, projectId);
  if (!cur) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'Entity not found.');
  const allowedImp = new Set(['protagonist', 'antagonist', 'major', 'supporting', 'minor', 'micro']);
  const nextName = String(patch.canonical_name ?? patch.canonicalName ?? cur.canonical_name).trim();
  if (!nextName) throw new HttpError(422, 'NAME_REQUIRED', 'Entity name is required.');
  const rawPatchKind = patch.kind !== undefined ? String(patch.kind || '').trim().slice(0, 48) : '';
  const nextKind = rawPatchKind || cur.kind;
  const nextImp = allowedImp.has(patch.importance) ? patch.importance : (cur.importance || 'supporting');
  const nextAttrs = typeof patch.attributes === 'object' && patch.attributes !== null
    ? JSON.stringify(patch.attributes)
    : String(patch.attributes_json ?? cur.attributes_json ?? '{}');
  const nextBiology = String(patch.biology ?? cur.biology ?? '').trim().slice(0, 500);
  const nextImpression = String(patch.first_impression ?? patch.firstImpression ?? cur.first_impression ?? '').trim().slice(0, 500);
  const explicitSummary = patch.summary !== undefined ? String(patch.summary || '').trim() : (cur.summary || '');
  const composedSummary = explicitSummary || [patch.subtype ?? cur.subtype, nextBiology, nextImpression].map(s => String(s || '').trim()).filter(Boolean).join(' · ');
  db.prepare(`
    UPDATE entities SET
      canonical_name = ?, kind = ?, subtype = ?, importance = ?,
      summary = ?, biology = ?, first_impression = ?, voice_notes = ?, attributes_json = ?
    WHERE id = ? AND project_id = ?
  `).run(
    nextName,
    nextKind,
    String(patch.subtype ?? cur.subtype ?? '').trim().slice(0, 80),
    nextImp,
    composedSummary.slice(0, 600),
    nextBiology,
    nextImpression,
    String(patch.voice_notes ?? patch.voiceNotes ?? cur.voice_notes ?? '').trim().slice(0, 400),
    nextAttrs,
    entityId,
    projectId
  );
  return db.prepare('SELECT * FROM entities WHERE id = ?').get(entityId);
}

function quickAddChapterElement(db, projectId, chapterId, user, {
  name,
  kind = 'Character',
  subtype = '',
  importance = 'supporting',
  presenceMode = 'featured',
  chapterRole = '',
  initialState = '',
  targetState = '',
  biology = '',
  firstImpression = '',
  summary = ''
} = {}) {
  requirePermission(db, projectId, user, 'edit_draft');
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new HttpError(422, 'NAME_REQUIRED', 'Element name is required.');
  const ch = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId);
  if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');

  const rawKind = String(kind || 'Element').trim().slice(0, 48);
  const resolvedKind = rawKind || 'Element';
  const resolvedSubtype = String(subtype || chapterRole || '').trim().slice(0, 80);
  const resolvedImp = ['protagonist', 'antagonist', 'major', 'supporting', 'minor', 'micro'].includes(importance)
    ? importance
    : (presenceMode === 'pov' ? 'major' : resolvedKind === 'Object' ? 'micro' : 'supporting');
  const cleanBiology = String(biology || '').trim().slice(0, 500);
  const cleanImpression = String(firstImpression || '').trim().slice(0, 500);
  const cleanSummary = (String(summary || '').trim() || [chapterRole, cleanBiology, cleanImpression].filter(Boolean).join(' · ')).slice(0, 600);

  return transaction(db, () => {
    let entity = db.prepare('SELECT * FROM entities WHERE project_id = ? AND LOWER(canonical_name) = LOWER(?)').get(projectId, cleanName);
    if (!entity) {
      const eid = id('ent');
      db.prepare('INSERT INTO entities (id,project_id,kind,subtype,importance,canonical_name,summary,biology,first_impression,voice_notes,attributes_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(eid, projectId, resolvedKind, resolvedSubtype, resolvedImp, cleanName, cleanSummary, cleanBiology, cleanImpression, '', '{}', now());
      entity = db.prepare('SELECT * FROM entities WHERE id = ?').get(eid);
    } else if (cleanBiology || cleanImpression || cleanSummary) {
      db.prepare(`
        UPDATE entities SET
          biology = CASE WHEN ? != '' THEN ? ELSE biology END,
          first_impression = CASE WHEN ? != '' THEN ? ELSE first_impression END,
          summary = CASE WHEN summary = '' AND ? != '' THEN ? ELSE summary END,
          subtype = CASE WHEN subtype = '' AND ? != '' THEN ? ELSE subtype END
        WHERE id = ?
      `).run(cleanBiology, cleanBiology, cleanImpression, cleanImpression, cleanSummary, cleanSummary, resolvedSubtype, resolvedSubtype, entity.id);
      entity = db.prepare('SELECT * FROM entities WHERE id = ?').get(entity.id);
    }
    if (presenceMode === 'future') {
      if (String(initialState || '').trim()) {
        addFact(db, projectId, user, {
          subjectId: entity.id,
          predicate: 'status',
          objectValue: String(initialState).trim(),
          validFrom: ch.story_position || 1,
          sourceLocator: 'Reference Index setup'
        });
      }
      return { entity, rosterEntry: null };
    }
    const rosterEntry = upsertChapterRosterEntry(db, projectId, chapterId, user, {
      entityId: entity.id,
      presenceMode: ['pov', 'featured', 'mentioned', 'forbidden'].includes(presenceMode) ? presenceMode : 'featured',
      chapterRole: chapterRole || resolvedSubtype,
      initialState,
      targetState,
      notes: cleanSummary
    });
    if (presenceMode === 'pov' && !ch.pov) {
      db.prepare('UPDATE chapters SET pov = ? WHERE id = ?').run(entity.canonical_name, chapterId);
    }
    if (/^(Place|Location|Setting|Site|Venue|Region|Area)$/i.test(resolvedKind) && !ch.location && presenceMode !== 'forbidden') {
      db.prepare('UPDATE chapters SET location = ? WHERE id = ?').run(entity.canonical_name, chapterId);
    }
    return { entity, rosterEntry };
  });
}

module.exports = {
  CUSTOM_RULE_MODES, buildCustomRuleConfig, parseRuleConfig, formatRuleContractLine,
  getProject, getLatestDraft, createProject, createChapter, updateChapterMeta, updateWriterPrefs, addFact,
  restartProject, deleteProject, resetChapter, deleteChapter,
  getBlueprint, saveBlueprint, listBeats, addBeat, replaceChapterBeats, deleteBeat, moveBeat,
  listChapterRoster, upsertChapterRosterEntry, deleteChapterRosterEntry, quickAddChapterElement,
  listPlannedEvents, addPlannedEvent, updatePlannedEvent, deletePlannedEvent, syncPlannedEventsToBeats,
  updateEntityDetails,
  saveDraft, applySpanRewrite, computeDraftDiff,
  queryFactsAt, validateDraft, stageChapterChangeSet, proposeAmendment,
  approveChangeSet, commitChangeSet, getProjectionStatus, reconcileProjections,
  replayProjection, searchProject, buildContextPacket, extractCandidateClaims,
  analyzeChapterElements, quickTrackElement, addCurriculumEdge,
  evaluateSafeMath
};
