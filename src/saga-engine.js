'use strict';
const { id, now, toInt, wordCount } = require('./util');
const { transaction } = require('./db');

/**
 * Adaptive Long-Form Continuity Profiles for Light Novels, Chinese Cultivation / Web Serials,
 * LitRPG Progression, Epic Multi-POV Fantasy/Sci-Fi, Mystery/Thrillers, and Long English Novels.
 */
const SAGA_PROFILES = {
  xianxia_serial: {
    key: 'xianxia_serial',
    label: 'Chinese Cultivation / Web Serial (200–2,500+ Ch)',
    shortLabel: 'Cultivation / Web Serial',
    scaleTag: '200–2,500+ chapters',
    summary: 'Built for massive xianxia, wuxia, and web-novel serials: enforces realm breakthrough cooldowns, prevents multi-realm jumps, guards dao/sect/pill terminology against translation drift, rate-limits repetitive web-novel idioms, and flags forgotten grudges or treasures across hundreds of chapters.',
    defaults: {
      dormancy_window: 25,
      default_thread_silence: 30,
      min_breakthrough_gap: 12,
      max_tier_jump: 1,
      opening_echo_window: 4,
      strict_thread_deadlines: true,
      strict_epistemic_gate: true,
      strict_term_canon: true,
      strict_progression_gate: true
    }
  },
  light_novel: {
    key: 'light_novel',
    label: 'Light Novel / Multi-Volume Serial (Vols of 8–15 Ch)',
    shortLabel: 'Light Novel Series',
    scaleTag: '8–15 chapters / volume',
    summary: 'Engineered for multi-volume Light Novels: tracks volume-by-volume climax hooks, cast spotlight rotation so key heroines/rivals never vanish, honorific & skill-name consistency, and catchphrase cooldown windows.',
    defaults: {
      dormancy_window: 6,
      default_thread_silence: 8,
      min_breakthrough_gap: 5,
      max_tier_jump: 1,
      opening_echo_window: 3,
      strict_thread_deadlines: true,
      strict_epistemic_gate: true,
      strict_term_canon: true,
      strict_progression_gate: true
    }
  },
  litrpg_progression: {
    key: 'litrpg_progression',
    label: 'LitRPG / System Progression Serial (100–800+ Ch)',
    shortLabel: 'LitRPG / System',
    scaleTag: '100–800+ chapters',
    summary: 'Strict monotonic tier/class/stat progression ladders, system notification terminology canon, skill unlock chapter locks, and relic/consumable promise tracking.',
    defaults: {
      dormancy_window: 14,
      default_thread_silence: 16,
      min_breakthrough_gap: 7,
      max_tier_jump: 1,
      opening_echo_window: 4,
      strict_thread_deadlines: true,
      strict_epistemic_gate: true,
      strict_term_canon: true,
      strict_progression_gate: true
    }
  },
  epic_novel: {
    key: 'epic_novel',
    label: 'Epic Fantasy / Space Opera / Multi-POV Saga (40–250 Ch)',
    shortLabel: 'Epic Multi-POV Saga',
    scaleTag: '40–250 chapters',
    summary: 'Balances sweeping multi-POV storylines: enforces Dramatic Irony / Epistemic Firewalls across POV switches, tracks Chekhov setups across multi-book arcs, monitors faction/rank authority, and prevents POV cast dormancy.',
    defaults: {
      dormancy_window: 8,
      default_thread_silence: 10,
      min_breakthrough_gap: 6,
      max_tier_jump: 1,
      opening_echo_window: 4,
      strict_thread_deadlines: true,
      strict_epistemic_gate: true,
      strict_term_canon: true,
      strict_progression_gate: true
    }
  },
  mystery_thriller: {
    key: 'mystery_thriller',
    label: 'Mystery, Detective & Espionage Novel (20–60 Ch)',
    shortLabel: 'Mystery / Espionage',
    scaleTag: '20–60 chapters',
    summary: 'Tightly guards clue knowledge (suspects and POVs cannot reference evidence before discovering it), enforces red-herring & Chekhov clue deadlines before the parlour reckoning, and prevents premature culprit reveals.',
    defaults: {
      dormancy_window: 5,
      default_thread_silence: 6,
      min_breakthrough_gap: 3,
      max_tier_jump: 1,
      opening_echo_window: 3,
      strict_thread_deadlines: true,
      strict_epistemic_gate: true,
      strict_term_canon: true,
      strict_progression_gate: true
    }
  },
  literary_longform: {
    key: 'literary_longform',
    label: 'Long-Form English, Literary & Historical Novel (15–80 Ch)',
    shortLabel: 'Long-Form Literary Novel',
    scaleTag: '15–80 chapters',
    summary: 'Designed for literary, historical, contemporary, and family sagas: guards thematic motifs, tracks subtle Chekhov promises and psychological shifts, enforces period/register diction, and eliminates repetitive sentence-opening habits.',
    defaults: {
      dormancy_window: 6,
      default_thread_silence: 8,
      min_breakthrough_gap: 4,
      max_tier_jump: 1,
      opening_echo_window: 4,
      strict_thread_deadlines: true,
      strict_epistemic_gate: true,
      strict_term_canon: true,
      strict_progression_gate: false
    }
  }
};

function escapeRegExp(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitCsv(raw) {
  return String(raw || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function inferDefaultProfileKey(arenaKey = '', domain = 'narrative') {
  const k = String(arenaKey || '').toLowerCase();
  if (k === 'cultivation') return 'xianxia_serial';
  if (k === 'litrpg') return 'litrpg_progression';
  if (k === 'ya' || k === 'romantasy' || k === 'comedy') return 'light_novel';
  if (k === 'mystery' || k === 'thriller' || k === 'horror') return 'mystery_thriller';
  if (k === 'fantasy' || k === 'scifi') return 'epic_novel';
  if (domain === 'curriculum') return 'literary_longform';
  return 'literary_longform';
}

function getSagaSettings(db, projectId) {
  const row = db.prepare('SELECT * FROM saga_settings WHERE project_id = ?').get(projectId);
  const bp = db.prepare('SELECT arena_key FROM project_blueprints WHERE project_id = ?').get(projectId);
  const proj = db.prepare('SELECT domain FROM projects WHERE id = ?').get(projectId);
  const fallbackKey = inferDefaultProfileKey(bp?.arena_key || '', proj?.domain || 'narrative');
  const profileKey = (row && SAGA_PROFILES[row.profile_key]) ? row.profile_key : fallbackKey;
  const profile = SAGA_PROFILES[profileKey] || SAGA_PROFILES.epic_novel;
  let custom = {};
  if (row?.config_json) {
    try { custom = JSON.parse(row.config_json) || {}; } catch {}
  }
  const merged = { ...profile.defaults, ...custom };
  return {
    project_id: projectId,
    profile_key: profileKey,
    profile,
    dormancy_window: Math.max(2, toInt(merged.dormancy_window, profile.defaults.dormancy_window)),
    default_thread_silence: Math.max(2, toInt(merged.default_thread_silence, profile.defaults.default_thread_silence)),
    min_breakthrough_gap: Math.max(1, toInt(merged.min_breakthrough_gap, profile.defaults.min_breakthrough_gap)),
    max_tier_jump: Math.max(1, toInt(merged.max_tier_jump, profile.defaults.max_tier_jump)),
    opening_echo_window: Math.max(2, toInt(merged.opening_echo_window, profile.defaults.opening_echo_window)),
    strict_thread_deadlines: Boolean(merged.strict_thread_deadlines),
    strict_epistemic_gate: Boolean(merged.strict_epistemic_gate),
    strict_term_canon: Boolean(merged.strict_term_canon),
    strict_progression_gate: Boolean(merged.strict_progression_gate),
    updated_at: row?.updated_at || null
  };
}

function saveSagaSettings(db, projectId, input = {}) {
  const current = getSagaSettings(db, projectId);
  const nextProfileKey = SAGA_PROFILES[input.profile_key] ? input.profile_key : current.profile_key;
  const baseDefaults = SAGA_PROFILES[nextProfileKey].defaults;
  const useProfileDefaults = Boolean(input.reset_to_profile);
  const cfg = {
    dormancy_window: Math.max(2, Math.min(200, toInt(useProfileDefaults ? baseDefaults.dormancy_window : input.dormancy_window, current.dormancy_window))),
    default_thread_silence: Math.max(2, Math.min(300, toInt(useProfileDefaults ? baseDefaults.default_thread_silence : input.default_thread_silence, current.default_thread_silence))),
    min_breakthrough_gap: Math.max(1, Math.min(200, toInt(useProfileDefaults ? baseDefaults.min_breakthrough_gap : input.min_breakthrough_gap, current.min_breakthrough_gap))),
    max_tier_jump: Math.max(1, Math.min(10, toInt(useProfileDefaults ? baseDefaults.max_tier_jump : input.max_tier_jump, current.max_tier_jump))),
    opening_echo_window: Math.max(2, Math.min(20, toInt(useProfileDefaults ? baseDefaults.opening_echo_window : input.opening_echo_window, current.opening_echo_window))),
    strict_thread_deadlines: useProfileDefaults
      ? baseDefaults.strict_thread_deadlines
      : (input.strict_thread_deadlines !== undefined ? Boolean(input.strict_thread_deadlines) : current.strict_thread_deadlines),
    strict_epistemic_gate: useProfileDefaults
      ? baseDefaults.strict_epistemic_gate
      : (input.strict_epistemic_gate !== undefined ? Boolean(input.strict_epistemic_gate) : current.strict_epistemic_gate),
    strict_term_canon: useProfileDefaults
      ? baseDefaults.strict_term_canon
      : (input.strict_term_canon !== undefined ? Boolean(input.strict_term_canon) : current.strict_term_canon),
    strict_progression_gate: useProfileDefaults
      ? baseDefaults.strict_progression_gate
      : (input.strict_progression_gate !== undefined ? Boolean(input.strict_progression_gate) : current.strict_progression_gate)
  };
  const t = now();
  db.prepare(`
    INSERT INTO saga_settings (project_id, profile_key, config_json, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(project_id) DO UPDATE SET
      profile_key = excluded.profile_key,
      config_json = excluded.config_json,
      updated_at = excluded.updated_at
  `).run(projectId, nextProfileKey, JSON.stringify(cfg), t);
  return getSagaSettings(db, projectId);
}

// ─── Volumes ────────────────────────────────────────────────────────────────
function listSagaVolumes(db, projectId) {
  return db.prepare('SELECT * FROM saga_volumes WHERE project_id = ? ORDER BY seq ASC, start_ch ASC').all(projectId);
}

function addSagaVolume(db, projectId, input = {}) {
  const title = String(input.title || '').trim() || 'Volume I';
  const existing = listSagaVolumes(db, projectId);
  const seq = Math.max(1, toInt(input.seq, existing.length + 1));
  const startCh = Math.max(1, toInt(input.start_ch, existing.length ? (existing[existing.length - 1].end_ch + 1) : 1));
  const endCh = Math.max(startCh, toInt(input.end_ch, startCh + 11));
  const climaxCh = Math.max(0, toInt(input.climax_ch, Math.max(startCh, endCh - 1)));
  const goal = String(input.goal || '').trim().slice(0, 500);
  const vid = id('svol');
  db.prepare('INSERT INTO saga_volumes (id,project_id,seq,title,start_ch,end_ch,climax_ch,goal,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(vid, projectId, seq, title, startCh, endCh, climaxCh, goal, now());
  return db.prepare('SELECT * FROM saga_volumes WHERE id = ?').get(vid);
}

function deleteSagaVolume(db, projectId, volumeId) {
  db.prepare('DELETE FROM saga_volumes WHERE id = ? AND project_id = ?').run(volumeId, projectId);
}

// ─── Chekhov & Foreshadowing Threads ────────────────────────────────────────
const VALID_THREAD_KINDS = new Set(['foreshadow', 'promise', 'mystery', 'grudge', 'relic', 'subplot', 'character_arc']);
const VALID_THREAD_STATUS = new Set(['open', 'resolved', 'dropped']);

function listSagaThreads(db, projectId) {
  return db.prepare('SELECT * FROM saga_threads WHERE project_id = ? ORDER BY status ASC, planted_at ASC, created_at ASC').all(projectId);
}

function addSagaThread(db, projectId, input = {}) {
  const settings = getSagaSettings(db, projectId);
  const title = String(input.title || '').trim();
  if (!title) throw new Error('Thread title is required.');
  const kind = VALID_THREAD_KINDS.has(input.kind) ? input.kind : 'foreshadow';
  const plantedAt = Math.max(1, toInt(input.planted_at, 1));
  const earliestPayoff = Math.max(0, toInt(input.earliest_payoff, 0));
  const dueBy = Math.max(0, toInt(input.due_by, 0));
  const maxSilence = Math.max(0, toInt(input.max_silence, settings.default_thread_silence));
  const status = VALID_THREAD_STATUS.has(input.status) ? input.status : 'open';
  const resolvedAt = status === 'resolved' ? Math.max(plantedAt, toInt(input.resolved_at, plantedAt)) : 0;
  const tid = id('sthr');
  db.prepare(`
    INSERT INTO saga_threads
      (id,project_id,kind,title,setup_terms,payoff_terms,owner_name,planted_at,earliest_payoff,due_by,max_silence,status,resolved_at,notes,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    tid,
    projectId,
    kind,
    title.slice(0, 160),
    String(input.setup_terms || '').trim().slice(0, 300),
    String(input.payoff_terms || '').trim().slice(0, 300),
    String(input.owner_name || '').trim().slice(0, 120),
    plantedAt,
    earliestPayoff,
    dueBy,
    maxSilence,
    status,
    resolvedAt,
    String(input.notes || '').trim().slice(0, 500),
    now()
  );
  return db.prepare('SELECT * FROM saga_threads WHERE id = ?').get(tid);
}

function updateSagaThread(db, projectId, threadId, patch = {}) {
  const cur = db.prepare('SELECT * FROM saga_threads WHERE id = ? AND project_id = ?').get(threadId, projectId);
  if (!cur) return null;
  const status = VALID_THREAD_STATUS.has(patch.status) ? patch.status : cur.status;
  const resolvedAt = status === 'resolved'
    ? Math.max(1, toInt(patch.resolved_at, cur.resolved_at || cur.planted_at))
    : 0;
  db.prepare(`
    UPDATE saga_threads SET
      kind = ?, title = ?, setup_terms = ?, payoff_terms = ?, owner_name = ?,
      planted_at = ?, earliest_payoff = ?, due_by = ?, max_silence = ?,
      status = ?, resolved_at = ?, notes = ?
    WHERE id = ? AND project_id = ?
  `).run(
    VALID_THREAD_KINDS.has(patch.kind) ? patch.kind : cur.kind,
    String(patch.title ?? cur.title).trim().slice(0, 160) || cur.title,
    String(patch.setup_terms ?? cur.setup_terms).trim().slice(0, 300),
    String(patch.payoff_terms ?? cur.payoff_terms).trim().slice(0, 300),
    String(patch.owner_name ?? cur.owner_name).trim().slice(0, 120),
    Math.max(1, toInt(patch.planted_at, cur.planted_at)),
    Math.max(0, toInt(patch.earliest_payoff, cur.earliest_payoff)),
    Math.max(0, toInt(patch.due_by, cur.due_by)),
    Math.max(0, toInt(patch.max_silence, cur.max_silence)),
    status,
    resolvedAt,
    String(patch.notes ?? cur.notes).trim().slice(0, 500),
    threadId,
    projectId
  );
  return db.prepare('SELECT * FROM saga_threads WHERE id = ?').get(threadId);
}

function deleteSagaThread(db, projectId, threadId) {
  db.prepare('DELETE FROM saga_threads WHERE id = ? AND project_id = ?').run(threadId, projectId);
}

// ─── Progression Ladders & Milestones ───────────────────────────────────────
function parseTiersInput(raw) {
  if (Array.isArray(raw)) return raw.map(s => String(s || '').trim()).filter(Boolean);
  return String(raw || '')
    .split(/[,>\n→]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function listSagaLadders(db, projectId) {
  const ladders = db.prepare('SELECT * FROM saga_ladders WHERE project_id = ? ORDER BY created_at ASC').all(projectId);
  const progress = db.prepare(`
    SELECT p.*, e.canonical_name AS entity_name, e.kind AS entity_kind
    FROM saga_progress p
    LEFT JOIN entities e ON e.id = p.entity_id
    WHERE p.project_id = ?
    ORDER BY p.chapter ASC, p.created_at ASC
  `).all(projectId);
  return ladders.map(l => {
    let tiers = [];
    try { tiers = JSON.parse(l.tiers_json || '[]'); } catch {}
    const milestones = progress
      .filter(p => p.ladder_id === l.id)
      .map(p => ({ ...p, tier_label: tiers[p.tier_index] || `Tier ${p.tier_index}` }));
    return { ...l, tiers, milestones };
  });
}

function addSagaLadder(db, projectId, input = {}) {
  const settings = getSagaSettings(db, projectId);
  const name = String(input.name || '').trim();
  if (!name) throw new Error('Ladder name is required.');
  const tiers = parseTiersInput(input.tiers ?? input.tiers_text);
  if (tiers.length < 2) throw new Error('At least 2 ordered tiers/ranks are required.');
  const lid = id('slad');
  db.prepare(`
    INSERT INTO saga_ladders (id,project_id,name,tiers_json,min_gap,max_jump,allow_regression,detect_in_prose,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    lid,
    projectId,
    name.slice(0, 120),
    JSON.stringify(tiers),
    Math.max(0, toInt(input.min_gap, settings.min_breakthrough_gap)),
    Math.max(1, toInt(input.max_jump, settings.max_tier_jump)),
    input.allow_regression ? 1 : 0,
    input.detect_in_prose === false ? 0 : 1,
    now()
  );
  return listSagaLadders(db, projectId).find(l => l.id === lid);
}

function deleteSagaLadder(db, projectId, ladderId) {
  transaction(db, () => {
    db.prepare('DELETE FROM saga_progress WHERE project_id = ? AND ladder_id = ?').run(projectId, ladderId);
    db.prepare('DELETE FROM saga_ladders WHERE id = ? AND project_id = ?').run(ladderId, projectId);
  });
}

function recordSagaProgress(db, projectId, input = {}) {
  const ladder = db.prepare('SELECT * FROM saga_ladders WHERE id = ? AND project_id = ?').get(input.ladder_id, projectId);
  if (!ladder) throw new Error('Progression ladder not found.');
  let tiers = [];
  try { tiers = JSON.parse(ladder.tiers_json || '[]'); } catch {}
  const entityId = String(input.entity_id || '').trim();
  if (!entityId) throw new Error('Character / entity is required.');
  const chapterNum = Math.max(1, toInt(input.chapter, 1));
  let tierIdx = toInt(input.tier_index, -1);
  if (tierIdx < 0 && input.tier_label) {
    tierIdx = tiers.findIndex(t => t.toLowerCase() === String(input.tier_label).trim().toLowerCase());
  }
  tierIdx = Math.max(0, Math.min(tiers.length - 1, tierIdx < 0 ? 0 : tierIdx));

  // Replace if exact same (ladder_id, entity_id, chapter) exists
  const existing = db.prepare('SELECT id FROM saga_progress WHERE project_id = ? AND ladder_id = ? AND entity_id = ? AND chapter = ?')
    .get(projectId, ladder.id, entityId, chapterNum);
  if (existing) {
    db.prepare('UPDATE saga_progress SET tier_index = ?, note = ? WHERE id = ?')
      .run(tierIdx, String(input.note || '').trim().slice(0, 240), existing.id);
    return db.prepare('SELECT * FROM saga_progress WHERE id = ?').get(existing.id);
  }
  const pid = id('sprg');
  db.prepare('INSERT INTO saga_progress (id,project_id,ladder_id,entity_id,chapter,tier_index,note,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(pid, projectId, ladder.id, entityId, chapterNum, tierIdx, String(input.note || '').trim().slice(0, 240), now());
  return db.prepare('SELECT * FROM saga_progress WHERE id = ?').get(pid);
}

function deleteSagaProgress(db, projectId, progressId) {
  db.prepare('DELETE FROM saga_progress WHERE id = ? AND project_id = ?').run(progressId, projectId);
}

// ─── Epistemic Secrets & Holders (Dramatic Irony Firewall) ──────────────────
function listSagaSecrets(db, projectId) {
  const secrets = db.prepare('SELECT * FROM saga_secrets WHERE project_id = ? ORDER BY created_at ASC').all(projectId);
  const holders = db.prepare(`
    SELECT h.*, e.canonical_name AS entity_name, e.kind AS entity_kind
    FROM saga_secret_holders h
    LEFT JOIN entities e ON e.id = h.entity_id
    WHERE h.project_id = ?
    ORDER BY h.learned_at ASC
  `).all(projectId);
  return secrets.map(s => ({
    ...s,
    holders: holders.filter(h => h.secret_id === s.id)
  }));
}

function addSagaSecret(db, projectId, input = {}) {
  const title = String(input.title || '').trim();
  if (!title) throw new Error('Secret title is required.');
  const sid = id('ssec');
  const t = now();
  transaction(db, () => {
    db.prepare('INSERT INTO saga_secrets (id,project_id,title,reveal_terms,public_at,notes,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(
        sid,
        projectId,
        title.slice(0, 160),
        String(input.reveal_terms || '').trim().slice(0, 300),
        Math.max(0, toInt(input.public_at, 0)),
        String(input.notes || '').trim().slice(0, 400),
        t
      );
    if (Array.isArray(input.holders)) {
      for (const h of input.holders) {
        if (h?.entity_id) {
          upsertSecretHolder(db, projectId, { secret_id: sid, entity_id: h.entity_id, learned_at: h.learned_at || 1 });
        }
      }
    }
  });
  return listSagaSecrets(db, projectId).find(s => s.id === sid);
}

function upsertSecretHolder(db, projectId, input = {}) {
  const secretId = String(input.secret_id || '').trim();
  const entityId = String(input.entity_id || '').trim();
  if (!secretId || !entityId) throw new Error('Secret and character are required.');
  const learnedAt = Math.max(1, toInt(input.learned_at, 1));
  const existing = db.prepare('SELECT id FROM saga_secret_holders WHERE project_id = ? AND secret_id = ? AND entity_id = ?')
    .get(projectId, secretId, entityId);
  if (existing) {
    db.prepare('UPDATE saga_secret_holders SET learned_at = ? WHERE id = ?').run(learnedAt, existing.id);
    return existing.id;
  }
  const hid = id('shld');
  db.prepare('INSERT INTO saga_secret_holders (id,project_id,secret_id,entity_id,learned_at,created_at) VALUES (?,?,?,?,?,?)')
    .run(hid, projectId, secretId, entityId, learnedAt, now());
  return hid;
}

function removeSecretHolder(db, projectId, holderId) {
  db.prepare('DELETE FROM saga_secret_holders WHERE id = ? AND project_id = ?').run(holderId, projectId);
}

function deleteSagaSecret(db, projectId, secretId) {
  transaction(db, () => {
    db.prepare('DELETE FROM saga_secret_holders WHERE project_id = ? AND secret_id = ?').run(projectId, secretId);
    db.prepare('DELETE FROM saga_secrets WHERE id = ? AND project_id = ?').run(secretId, projectId);
  });
}

// ─── Terminology Canon, Translation Gloss & Phrase Cooldowns ────────────────
const VALID_TERM_CATS = new Set(['name', 'realm_skill', 'place_sect', 'item_relic', 'honorific', 'phrase_cap']);

function listSagaTerms(db, projectId) {
  return db.prepare('SELECT * FROM saga_terms WHERE project_id = ? ORDER BY category ASC, canonical ASC').all(projectId);
}

function addSagaTerm(db, projectId, input = {}) {
  const canonical = String(input.canonical || '').trim();
  if (!canonical) throw new Error('Canonical term or phrase is required.');
  const category = VALID_TERM_CATS.has(input.category) ? input.category : 'name';
  const tid = id('strm');
  db.prepare(`
    INSERT INTO saga_terms (id,project_id,category,canonical,variants,first_allowed,max_uses,window_ch,notes,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `).run(
    tid,
    projectId,
    category,
    canonical.slice(0, 140),
    String(input.variants || '').trim().slice(0, 300),
    Math.max(0, toInt(input.first_allowed, 0)),
    Math.max(0, toInt(input.max_uses, category === 'phrase_cap' ? 1 : 0)),
    Math.max(0, toInt(input.window_ch ?? input.window, category === 'phrase_cap' ? 5 : 0)),
    String(input.notes || '').trim().slice(0, 300),
    now()
  );
  return db.prepare('SELECT * FROM saga_terms WHERE id = ?').get(tid);
}

function deleteSagaTerm(db, projectId, termId) {
  db.prepare('DELETE FROM saga_terms WHERE id = ? AND project_id = ?').run(termId, projectId);
}

// ─── Incremental Manuscript Telemetry Indexer ───────────────────────────────
function computeOpeningSignature(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return '';
  const startsWithQuote = /^["'“‘«]/.test(trimmed);
  const words = trimmed
    .replace(/^["'“‘«]+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3);
  if (!words.length) return '';
  return `${startsWithQuote ? 'dlg' : 'nar'}:${words.join('_')}`;
}

function countOccurrences(text, phrase) {
  const p = String(phrase || '').trim();
  if (!p || !text) return 0;
  const re = new RegExp(`\\b${escapeRegExp(p)}\\b`, 'gi');
  const m = text.match(re);
  return m ? m.length : 0;
}

function indexChapterForSaga(db, projectId, chapter, content = '', contentHash = '') {
  if (!chapter) return null;
  const text = String(content || '');
  const wc = wordCount(text);
  const sents = splitSentences(text);
  const sc = sents.length;
  const avgSent = sc > 0 ? Math.round((wc / sc) * 10) / 10 : 0;

  // Compute dialogue ratio (characters inside quotation marks / total non-space length)
  const quoteMatches = text.match(/"[^"\n]{1,600}"|“[^”\n]{1,600}”/g) || [];
  const quotedChars = quoteMatches.reduce((acc, q) => acc + q.length, 0);
  const dlgRatio = text.length > 0 ? Math.min(1, Math.round((quotedChars / text.length) * 100) / 100) : 0;

  const entities = db.prepare('SELECT id, canonical_name FROM entities WHERE project_id = ?').all(projectId);
  const aliases = db.prepare('SELECT entity_id, alias FROM entity_aliases WHERE project_id = ? AND ambiguous = 0').all(projectId);
  const presentIds = [];
  if (wc > 0) {
    for (const ent of entities) {
      const names = [ent.canonical_name, ...aliases.filter(a => a.entity_id === ent.id).map(a => a.alias)].filter(Boolean);
      if (names.some(n => new RegExp(`\\b${escapeRegExp(n)}\\b`, 'i').test(text))) {
        presentIds.push(ent.id);
      }
    }
  }

  const threads = listSagaThreads(db, projectId);
  const threadHits = {};
  if (wc > 0) {
    for (const th of threads) {
      const setupList = splitCsv(th.setup_terms);
      const payoffList = splitCsv(th.payoff_terms);
      const hasPayoff = payoffList.some(t => countOccurrences(text, t) > 0);
      const hasSetup = setupList.some(t => countOccurrences(text, t) > 0);
      if (hasPayoff) threadHits[th.id] = 'payoff';
      else if (hasSetup) threadHits[th.id] = 'setup';
    }
  }

  const terms = listSagaTerms(db, projectId);
  const termHits = {};
  if (wc > 0) {
    for (const tm of terms) {
      const cHits = countOccurrences(text, tm.canonical);
      const vHits = splitCsv(tm.variants).reduce((s, v) => s + countOccurrences(text, v), 0);
      if (cHits > 0 || vHits > 0) {
        termHits[tm.id] = { canonical: cHits, variants: vHits };
      }
    }
  }

  const sig = computeOpeningSignature(text);
  const t = now();
  db.prepare(`
    INSERT INTO saga_chapter_index
      (project_id,chapter_id,story_position,draft_hash,word_count,sentence_count,avg_sentence_len,dialogue_ratio,entity_ids_json,thread_hits_json,term_hits_json,opening_sig,tension,indexed_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(project_id, chapter_id) DO UPDATE SET
      story_position = excluded.story_position,
      draft_hash = excluded.draft_hash,
      word_count = excluded.word_count,
      sentence_count = excluded.sentence_count,
      avg_sentence_len = excluded.avg_sentence_len,
      dialogue_ratio = excluded.dialogue_ratio,
      entity_ids_json = excluded.entity_ids_json,
      thread_hits_json = excluded.thread_hits_json,
      term_hits_json = excluded.term_hits_json,
      opening_sig = excluded.opening_sig,
      tension = excluded.tension,
      indexed_at = excluded.indexed_at
  `).run(
    projectId,
    chapter.id,
    chapter.story_position,
    contentHash || '',
    wc,
    sc,
    avgSent,
    dlgRatio,
    JSON.stringify(presentIds),
    JSON.stringify(threadHits),
    JSON.stringify(termHits),
    sig,
    chapter.target_tension || 5,
    t
  );
}

function reindexProjectSaga(db, projectId, { force = false } = {}) {
  const chapters = db.prepare(`
    SELECT c.*,
      COALESCE(
        (SELECT content FROM draft_versions d WHERE d.id = c.accepted_draft_id),
        (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1)
      ) AS active_content,
      COALESCE(
        (SELECT content_hash FROM draft_versions d WHERE d.id = c.accepted_draft_id),
        (SELECT content_hash FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1)
      ) AS active_hash
    FROM chapters c
    WHERE c.project_id = ?
    ORDER BY c.story_position ASC
  `).all(projectId);

  const existingRows = db.prepare('SELECT chapter_id, draft_hash, story_position FROM saga_chapter_index WHERE project_id = ?').all(projectId);
  const existingMap = new Map(existingRows.map(r => [r.chapter_id, r]));
  const validChapterIds = new Set(chapters.map(c => c.id));

  transaction(db, () => {
    for (const r of existingRows) {
      if (!validChapterIds.has(r.chapter_id)) {
        db.prepare('DELETE FROM saga_chapter_index WHERE project_id = ? AND chapter_id = ?').run(projectId, r.chapter_id);
      }
    }
    for (const ch of chapters) {
      const prev = existingMap.get(ch.id);
      const nextHash = ch.active_hash || '';
      if (force || !prev || prev.draft_hash !== nextHash || prev.story_position !== ch.story_position) {
        indexChapterForSaga(db, projectId, ch, ch.active_content || '', nextHash);
      }
    }
  });
  return chapters.length;
}

function hasAnySagaLedgers(db, projectId) {
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM saga_threads WHERE project_id = ?) +
      (SELECT COUNT(*) FROM saga_ladders WHERE project_id = ?) +
      (SELECT COUNT(*) FROM saga_secrets WHERE project_id = ?) +
      (SELECT COUNT(*) FROM saga_terms WHERE project_id = ?) +
      (SELECT COUNT(*) FROM saga_volumes WHERE project_id = ?) AS total
  `).get(projectId, projectId, projectId, projectId, projectId);
  return (counts?.total || 0) > 0;
}

// ─── Deterministic 5-Gate Long-Horizon Validation Engine ────────────────────
function resolveEntityTierAt(milestones, entityId, V) {
  const prior = milestones.filter(m => m.entity_id === entityId && m.chapter <= V);
  if (!prior.length) return null;
  return prior[prior.length - 1];
}

function evaluateSagaForDraft(db, projectId, chapter, draft) {
  if (!chapter || !draft) return [];
  // Always keep chapter index warm for this chapter
  indexChapterForSaga(db, projectId, chapter, draft.content || '', draft.content_hash || '');

  if (!hasAnySagaLedgers(db, projectId)) {
    return [];
  }

  // Ensure prior chapters are indexed for sliding-window & dormancy queries
  reindexProjectSaga(db, projectId, { force: false });

  const settings = getSagaSettings(db, projectId);
  const V = chapter.story_position;
  const text = String(draft.content || '');
  const sentences = splitSentences(text);
  const entities = db.prepare('SELECT * FROM entities WHERE project_id = ?').all(projectId);
  const aliases = db.prepare('SELECT * FROM entity_aliases WHERE project_id = ? AND ambiguous = 0').all(projectId);
  const indexRows = db.prepare('SELECT * FROM saga_chapter_index WHERE project_id = ? ORDER BY story_position ASC').all(projectId);

  const entityNamesMap = new Map();
  for (const e of entities) {
    entityNamesMap.set(e.id, [
      e.canonical_name,
      ...aliases.filter(a => a.entity_id === e.id).map(a => a.alias)
    ].filter(Boolean));
  }

  const findings = [];

  // ── GATE 1: Progression Ladders, Breakthrough Velocity & Realm-Skip Guard ──
  const ladders = listSagaLadders(db, projectId);
  if (ladders.length > 0) {
    let progViolations = 0;
    for (const lad of ladders) {
      const tiers = lad.tiers || [];
      if (tiers.length < 2) continue;

      // 1a. Validate milestone ledger velocity & regression up to Ch V
      const byEntity = new Map();
      for (const m of lad.milestones) {
        if (m.chapter <= V) {
          if (!byEntity.has(m.entity_id)) byEntity.set(m.entity_id, []);
          byEntity.get(m.entity_id).push(m);
        }
      }
      for (const [entId, list] of byEntity.entries()) {
        for (let i = 1; i < list.length; i++) {
          const prev = list[i - 1];
          const cur = list[i];
          if (cur.chapter !== V) continue; // Report ledger milestone violations at the chapter they occur
          const jump = cur.tier_index - prev.tier_index;
          const gap = cur.chapter - prev.chapter;
          if (jump < 0 && !lad.allow_regression) {
            progViolations++;
            findings.push({
              rule_id: null,
              rule_name: `Saga Progression: ${lad.name}`,
              status: 'FAIL',
              severity: settings.strict_progression_gate ? 'BLOCKING' : 'REVIEW',
              entity_id: entId,
              message: `${cur.entity_name || entId} regressed from "${tiers[prev.tier_index]}" (Ch ${prev.chapter}) to "${tiers[cur.tier_index]}" at Ch ${V}, while regression is locked on "${lad.name}".`,
              evidence_locator: `Ladder ${lad.name}`,
              excerpt: cur.note || `${tiers[prev.tier_index]} -> ${tiers[cur.tier_index]}`
            });
          } else if (jump > lad.max_jump) {
            progViolations++;
            findings.push({
              rule_id: null,
              rule_name: `Saga Progression: ${lad.name}`,
              status: 'FAIL',
              severity: settings.strict_progression_gate ? 'BLOCKING' : 'REVIEW',
              entity_id: entId,
              message: `Power-Creep Jump: ${cur.entity_name || entId} leaped ${jump} tiers ("${tiers[prev.tier_index]}" → "${tiers[cur.tier_index]}") at Ch ${V}; max allowed jump is ${lad.max_jump}.`,
              evidence_locator: `Ladder ${lad.name}`,
              excerpt: cur.note || `${tiers[prev.tier_index]} -> ${tiers[cur.tier_index]}`
            });
          } else if (jump > 0 && lad.min_gap > 0 && gap < lad.min_gap) {
            progViolations++;
            findings.push({
              rule_id: null,
              rule_name: `Saga Progression: ${lad.name}`,
              status: 'FAIL',
              severity: 'REVIEW',
              entity_id: entId,
              message: `Breakthrough Cooldown Breach: ${cur.entity_name || entId} advanced to "${tiers[cur.tier_index]}" only ${gap} chapter(s) after Ch ${prev.chapter} (minimum pacing gap is ${lad.min_gap} chapters).`,
              evidence_locator: `Ladder ${lad.name}`,
              excerpt: cur.note || `Ch ${prev.chapter} -> Ch ${V}`
            });
          }
        }
      }

      // 1b. Prose-level realm/tier ceiling detection for tracked entities
      if (lad.detect_in_prose && sentences.length > 0) {
        const claimVerbs = 'broke through to|advanced to|reached|attained|unleashed|channeled|manifested|invoked|entered|stepped into|wielded';
        for (const [entId] of byEntity.entries()) {
          const active = resolveEntityTierAt(lad.milestones, entId, V);
          if (!active) continue;
          const names = entityNamesMap.get(entId) || [];
          if (!names.length) continue;
          const entPattern = names.map(escapeRegExp).join('|');

          for (let tIdx = active.tier_index + 1; tIdx < tiers.length; tIdx++) {
            const tierName = tiers[tIdx];
            if (!tierName || tierName.length < 3) continue;
            // Require direct attribution between this character and the higher tier so mentions of higher-tier elders don't collide
            const attrRe = new RegExp(
              `\\b(?:${entPattern})\\b[^.!?,"“”]{0,45}\\b(?:${claimVerbs}|his|her|their)\\b[^.!?,"“”]{0,35}\\b${escapeRegExp(tierName)}\\b|\\b(?:${entPattern})'s\\s+${escapeRegExp(tierName)}\\b`,
              'i'
            );
            const hitSent = sentences.find(s => attrRe.test(s));
            if (hitSent) {
              progViolations++;
              findings.push({
                rule_id: null,
                rule_name: `Saga Progression: ${lad.name}`,
                status: 'FAIL',
                severity: settings.strict_progression_gate ? 'BLOCKING' : 'REVIEW',
                entity_id: entId,
                message: `${active.entity_name || entId} is canonically at "${tiers[active.tier_index]}" as of Ch ${V}, but the prose attributes higher tier "${tierName}" without a valid milestone.`,
                evidence_locator: `Ladder ${lad.name} (Ch ${active.chapter})`,
                excerpt: hitSent
              });
              break;
            }
          }
        }
      }
    }
    if (progViolations === 0) {
      findings.push({
        rule_id: null,
        rule_name: 'Saga Progression & Power-Ceiling Guard',
        status: 'PASS',
        severity: 'ADVISORY',
        entity_id: null,
        message: `Verified ${ladders.length} progression ladder(s) at Chapter ${V} — zero power-creep skips or cooldown breaches.`,
        evidence_locator: 'Saga Engine',
        excerpt: ''
      });
    }
  }

  // ── GATE 2: Epistemic Knowledge Firewall (Dramatic Irony & POV Leaks) ──────
  const secrets = listSagaSecrets(db, projectId);
  if (secrets.length > 0 && sentences.length > 0) {
    let secretViolations = 0;
    const speechVerbRe = /\b(said|asked|whispered|replied|told|shouted|muttered|murmured|revealed|confessed|warned|sneered|snapped|explained|called|added|answered)\b/i;

    // Resolve chapter POV entity if chapter.pov matches a registered character
    const povText = String(chapter.pov || '').trim().toLowerCase();
    const povEntity = povText
      ? entities.find(e => (entityNamesMap.get(e.id) || []).some(n => n.toLowerCase() === povText || povText.includes(n.toLowerCase())))
      : null;

    for (const sec of secrets) {
      if (sec.public_at > 0 && V >= sec.public_at) continue; // Already public knowledge at Ch V
      const terms = splitCsv(sec.reveal_terms);
      if (!terms.length) continue;
      const termRe = new RegExp(`\\b(${terms.map(escapeRegExp).join('|')})\\b`, 'i');
      const holderSet = new Set(sec.holders.filter(h => h.learned_at <= V).map(h => h.entity_id));

      for (const sent of sentences) {
        if (!termRe.test(sent)) continue;
        const hasQuote = /["“][^"”]+["”]/.test(sent);

        if (hasQuote) {
          // Strip quoted speech to inspect who is speaking in the attribution clause
          const outsideQuotes = sent.replace(/["“][^"”]*["”]/g, ' ');
          const mentionedHolders = entities.filter(e => holderSet.has(e.id) && (entityNamesMap.get(e.id) || []).some(n => new RegExp(`\\b${escapeRegExp(n)}\\b`, 'i').test(outsideQuotes)));
          const mentionedNonHolders = entities.filter(e => e.kind === 'Character' && !holderSet.has(e.id) && (entityNamesMap.get(e.id) || []).some(n => new RegExp(`\\b${escapeRegExp(n)}\\b`, 'i').test(outsideQuotes)));

          if (mentionedNonHolders.length > 0 && mentionedHolders.length === 0 && speechVerbRe.test(outsideQuotes)) {
            const leaker = mentionedNonHolders[0];
            secretViolations++;
            findings.push({
              rule_id: null,
              rule_name: `Epistemic Firewall: ${sec.title}`,
              status: 'FAIL',
              severity: settings.strict_epistemic_gate ? 'BLOCKING' : 'REVIEW',
              entity_id: leaker.id,
              message: `Dramatic Irony Breach: "${leaker.canonical_name}" speaks about secret "${sec.title}" in Ch ${V}, but has not learned it as of Ch ${V}.`,
              evidence_locator: `Secret ${sec.title}`,
              excerpt: sent
            });
            break;
          }
        } else if (povEntity && !holderSet.has(povEntity.id)) {
          // Unquoted narration in a restricted POV where no secret-holder is acting in the sentence
          const holderInSent = entities.some(e => holderSet.has(e.id) && (entityNamesMap.get(e.id) || []).some(n => new RegExp(`\\b${escapeRegExp(n)}\\b`, 'i').test(sent)));
          if (!holderInSent) {
            secretViolations++;
            findings.push({
              rule_id: null,
              rule_name: `Epistemic Firewall: ${sec.title}`,
              status: 'FAIL',
              severity: 'REVIEW',
              entity_id: povEntity.id,
              message: `POV Knowledge Leak: Chapter ${V} is narrated from ${povEntity.canonical_name}'s POV, who does not yet know "${sec.title}".`,
              evidence_locator: `Secret ${sec.title} · POV ${povEntity.canonical_name}`,
              excerpt: sent
            });
            break;
          }
        }
      }
    }

    if (secretViolations === 0) {
      findings.push({
        rule_id: null,
        rule_name: 'Epistemic Knowledge & Dramatic Irony Firewall',
        status: 'PASS',
        severity: 'ADVISORY',
        entity_id: null,
        message: `Checked ${secrets.length} tracked secret(s) against character & POV knowledge at Chapter ${V} — zero leaks.`,
        evidence_locator: 'Saga Engine',
        excerpt: ''
      });
    }
  }

  // ── GATE 3: Chekhov's Gun, Premature Payoff & Promise Debt Ledger ──────────
  const threads = listSagaThreads(db, projectId);
  const silentWarnings = [];
  if (threads.length > 0) {
    let threadFailures = 0;
    for (const th of threads) {
      if (th.status !== 'open') continue;
      const payoffTerms = splitCsv(th.payoff_terms);
      const setupTerms = splitCsv(th.setup_terms);
      const matchedPayoff = text ? payoffTerms.find(t => countOccurrences(text, t) > 0) : null;
      const matchedSetup = text ? setupTerms.find(t => countOccurrences(text, t) > 0) : null;

      // 3a. Premature payoff lock
      if (matchedPayoff && th.earliest_payoff > 0 && V < th.earliest_payoff) {
        threadFailures++;
        const excerptSent = sentences.find(s => new RegExp(`\\b${escapeRegExp(matchedPayoff)}\\b`, 'i').test(s)) || matchedPayoff;
        findings.push({
          rule_id: null,
          rule_name: `Chekhov Thread: ${th.title}`,
          status: 'FAIL',
          severity: 'REVIEW',
          entity_id: null,
          message: `Premature Payoff: "${th.title}" triggers payoff term "${matchedPayoff}" at Ch ${V}, before earliest payoff window Ch ${th.earliest_payoff}.`,
          evidence_locator: `Thread planted Ch ${th.planted_at}`,
          excerpt: excerptSent
        });
      }

      // 3b. Overdue promise deadline
      if (th.due_by > 0 && V > th.due_by && !matchedPayoff && text.trim().length > 0) {
        if (settings.strict_thread_deadlines) {
          threadFailures++;
          findings.push({
            rule_id: null,
            rule_name: `Chekhov Thread: ${th.title}`,
            status: 'FAIL',
            severity: 'REVIEW',
            entity_id: null,
            message: `Overdue Plot Promise: "${th.title}" (planted Ch ${th.planted_at}) was due for payoff by Ch ${th.due_by}, but remains unresolved at Ch ${V}.`,
            evidence_locator: `Due by Ch ${th.due_by}`,
            excerpt: ''
          });
        } else {
          silentWarnings.push(`"${th.title}" overdue since Ch ${th.due_by}`);
        }
      }

      // 3c. Long-serial thread silence / decay detector
      const maxSil = th.max_silence > 0 ? th.max_silence : settings.default_thread_silence;
      if (V > th.planted_at && maxSil > 0 && !matchedPayoff && !matchedSetup) {
        let lastTouch = th.planted_at;
        for (const r of indexRows) {
          if (r.story_position >= V || r.story_position < th.planted_at) continue;
          try {
            const hits = JSON.parse(r.thread_hits_json || '{}');
            if (hits[th.id]) lastTouch = Math.max(lastTouch, r.story_position);
          } catch {}
        }
        const silence = V - lastTouch;
        if (silence > maxSil) {
          silentWarnings.push(`"${th.title}" silent for ${silence} ch (max ${maxSil})`);
        }
      }
    }

    if (threadFailures === 0) {
      findings.push({
        rule_id: null,
        rule_name: 'Chekhov Foreshadowing & Promise Ledger',
        status: 'PASS',
        severity: 'ADVISORY',
        entity_id: null,
        message: `Audited ${threads.filter(t => t.status === 'open').length} open narrative thread(s) at Ch ${V}${silentWarnings.length ? ` · Remind soon: ${silentWarnings.slice(0, 2).join('; ')}` : ' — all payoff windows healthy.'}`,
        evidence_locator: 'Saga Engine',
        excerpt: ''
      });
    }
  }

  // ── GATE 4: Terminology Canon, Translation Gloss & Phrase Cooldowns ────────
  const terms = listSagaTerms(db, projectId);
  if (terms.length > 0 && text.trim().length > 0) {
    let termViolations = 0;
    for (const tm of terms) {
      // 4a. Non-canonical variant / translation drift
      for (const variant of splitCsv(tm.variants)) {
        if (countOccurrences(text, variant) > 0) {
          termViolations++;
          const hitSent = sentences.find(s => new RegExp(`\\b${escapeRegExp(variant)}\\b`, 'i').test(s)) || variant;
          findings.push({
            rule_id: null,
            rule_name: `Terminology Canon: ${tm.canonical}`,
            status: 'FAIL',
            severity: settings.strict_term_canon ? 'REVIEW' : 'ADVISORY',
            entity_id: null,
            message: `Terminology Drift: Found non-canonical variant "${variant}" — use canonical "${tm.canonical}" instead.`,
            evidence_locator: `Glossary (${tm.category})`,
            excerpt: hitSent
          });
        }
      }

      const curHits = countOccurrences(text, tm.canonical);
      // 4b. First-allowed chapter lock
      if (curHits > 0 && tm.first_allowed > 0 && V < tm.first_allowed) {
        termViolations++;
        const hitSent = sentences.find(s => new RegExp(`\\b${escapeRegExp(tm.canonical)}\\b`, 'i').test(s)) || tm.canonical;
        findings.push({
          rule_id: null,
          rule_name: `Terminology Canon: ${tm.canonical}`,
          status: 'FAIL',
          severity: 'REVIEW',
          entity_id: null,
          message: `Anachronistic / Locked Term: "${tm.canonical}" cannot appear before Chapter ${tm.first_allowed} (current: Ch ${V}).`,
          evidence_locator: `Glossary lock Ch ${tm.first_allowed}`,
          excerpt: hitSent
        });
      }

      // 4c. Sliding-window phrase / epithet repetition cap
      const enforceCap = tm.category === 'phrase_cap' || tm.max_uses > 0;
      if (enforceCap && curHits > 0) {
        const win = Math.max(1, tm.window_ch || 1);
        let priorHits = 0;
        if (win > 1) {
          const minPos = V - win + 1;
          for (const r of indexRows) {
            if (r.story_position >= minPos && r.story_position < V) {
              try {
                const th = JSON.parse(r.term_hits_json || '{}');
                priorHits += th[tm.id]?.canonical || 0;
              } catch {}
            }
          }
        }
        const totalWindowHits = priorHits + curHits;
        if (totalWindowHits > tm.max_uses) {
          termViolations++;
          const hitSent = sentences.find(s => new RegExp(`\\b${escapeRegExp(tm.canonical)}\\b`, 'i').test(s)) || tm.canonical;
          findings.push({
            rule_id: null,
            rule_name: `Phrase Cooldown: "${tm.canonical}"`,
            status: 'FAIL',
            severity: 'REVIEW',
            entity_id: null,
            message: `Repetition Fatigue: "${tm.canonical}" appears ${curHits}x in Ch ${V} (${totalWindowHits}x across ${win}-chapter window; cap is ${tm.max_uses}).`,
            evidence_locator: `${win}-chapter sliding window`,
            excerpt: hitSent
          });
        }
      }
    }

    if (termViolations === 0) {
      findings.push({
        rule_id: null,
        rule_name: 'Terminology Canon & Phrase Cooldowns',
        status: 'PASS',
        severity: 'ADVISORY',
        entity_id: null,
        message: `Verified ${terms.length} canonical glossary & phrase-cooldown rule(s) across sliding chapter window.`,
        evidence_locator: 'Saga Engine',
        excerpt: ''
      });
    }
  }

  // ── GATE 5: Multi-Volume Pacing, Opening Echo & Cast Dormancy Radar ────────
  const volumes = listSagaVolumes(db, projectId);
  const activeVol = volumes.find(v => V >= v.start_ch && V <= v.end_ch);
  const curIdxRow = indexRows.find(r => r.chapter_id === chapter.id);
  const notes = [];

  if (activeVol) {
    notes.push(`${activeVol.title} (Ch ${V}/${activeVol.end_ch}${activeVol.climax_ch ? `, climax Ch ${activeVol.climax_ch}` : ''})`);
  }

  // Opening hook echo across recent chapters
  if (curIdxRow?.opening_sig && settings.opening_echo_window > 1) {
    const recentEcho = indexRows.find(r =>
      r.story_position < V &&
      r.story_position >= V - settings.opening_echo_window &&
      r.opening_sig === curIdxRow.opening_sig
    );
    if (recentEcho) {
      notes.push(`Opening hook echoes Ch ${recentEcho.story_position} (${curIdxRow.opening_sig.replace(':', ' ')})`);
    }
  }

  // Dormant core cast check
  const coreChars = entities.filter(e => e.kind === 'Character' && ['protagonist', 'major', 'antagonist'].includes(String(e.importance || '').toLowerCase()));
  const dormantNames = [];
  for (const chEnt of coreChars) {
    let lastSeen = 0;
    for (const r of indexRows) {
      if (r.story_position > V) continue;
      try {
        const ids = JSON.parse(r.entity_ids_json || '[]');
        if (ids.includes(chEnt.id)) lastSeen = Math.max(lastSeen, r.story_position);
      } catch {}
    }
    if (lastSeen > 0 && (V - lastSeen) > settings.dormancy_window) {
      dormantNames.push(`${chEnt.canonical_name} (${V - lastSeen} ch unseen)`);
    }
  }
  if (dormantNames.length > 0) {
    notes.push(`Dormant cast: ${dormantNames.slice(0, 3).join(', ')}`);
  }

  if (notes.length > 0) {
    findings.push({
      rule_id: null,
      rule_name: 'Saga Horizon & Pacing Radar',
      status: 'PASS',
      severity: 'ADVISORY',
      entity_id: null,
      message: notes.join(' · '),
      evidence_locator: settings.profile.shortLabel,
      excerpt: ''
    });
  }

  return findings;
}

// ─── O(1) Long-Horizon Context Capsule for AI Drafting ──────────────────────
function compileSagaContextCapsule(db, projectId, V = 1, chapter = null) {
  if (!hasAnySagaLedgers(db, projectId)) {
    return { active: false, promptLines: [], summary: null };
  }
  reindexProjectSaga(db, projectId, { force: false });

  const settings = getSagaSettings(db, projectId);
  const volumes = listSagaVolumes(db, projectId);
  const threads = listSagaThreads(db, projectId);
  const ladders = listSagaLadders(db, projectId);
  const secrets = listSagaSecrets(db, projectId);
  const terms = listSagaTerms(db, projectId);
  const entities = db.prepare('SELECT id, canonical_name, kind, importance FROM entities WHERE project_id = ?').all(projectId);
  const indexRows = db.prepare('SELECT * FROM saga_chapter_index WHERE project_id = ? ORDER BY story_position ASC').all(projectId);

  const lines = [`LONG-HORIZON SAGA ENGINE (${settings.profile.shortLabel} · Ch ${V}):`];

  const activeVol = volumes.find(v => V >= v.start_ch && V <= v.end_ch);
  if (activeVol) {
    const phase = activeVol.climax_ch && V === activeVol.climax_ch
      ? 'CLIMAX CHAPTER'
      : activeVol.climax_ch && V > activeVol.climax_ch
        ? 'Falling Action / Denouement'
        : 'Rising Arc';
    lines.push(`- ACTIVE VOLUME: "${activeVol.title}" (Ch ${activeVol.start_ch}–${activeVol.end_ch}, current Ch ${V} · ${phase})${activeVol.goal ? ` — Goal: ${activeVol.goal}` : ''}`);
  }

  // Active character ladder ceilings at V
  const tierSummaries = [];
  for (const lad of ladders) {
    const byEnt = new Map();
    for (const m of lad.milestones) {
      if (m.chapter <= V) byEnt.set(m.entity_id, m);
    }
    for (const [, m] of byEnt.entries()) {
      const gap = V - m.chapter;
      const cooldownLocked = lad.min_gap > 0 && gap < lad.min_gap && gap > 0;
      tierSummaries.push(`${m.entity_name || m.entity_id}: ${m.tier_label} (${lad.name}${cooldownLocked ? `, cooldown locked until Ch ${m.chapter + lad.min_gap}` : ''})`);
    }
  }
  if (tierSummaries.length) {
    lines.push(`- PROGRESSION CEILINGS AT CH ${V} (do NOT skip tiers): ${tierSummaries.join(' | ')}`);
  }

  // Epistemic Knowledge Matrix at V
  const activeSecrets = secrets.filter(s => s.public_at === 0 || V < s.public_at);
  for (const sec of activeSecrets.slice(0, 6)) {
    const holders = sec.holders.filter(h => h.learned_at <= V).map(h => h.entity_name || h.entity_id);
    lines.push(`- SECRET FIREWALL "${sec.title}" (terms: ${sec.reveal_terms || 'implicit'}): ONLY known at Ch ${V} by [${holders.length ? holders.join(', ') : 'NO CHARACTERS YET'}]. Non-holders & ignorant POVs MUST NOT speak or think it.`);
  }

  // Chekhov Threads: due/silent vs locked
  const dueOrSilent = [];
  const lockedPayoffs = [];
  for (const th of threads.filter(t => t.status === 'open')) {
    if (th.earliest_payoff > 0 && V < th.earliest_payoff) {
      lockedPayoffs.push(`"${th.title}" (payoff locked until Ch ${th.earliest_payoff}; avoid resolving: ${th.payoff_terms || 'payoff'})`);
      continue;
    }
    let lastTouch = th.planted_at;
    for (const r of indexRows) {
      if (r.story_position < V && r.story_position >= th.planted_at) {
        try {
          const h = JSON.parse(r.thread_hits_json || '{}');
          if (h[th.id]) lastTouch = Math.max(lastTouch, r.story_position);
        } catch {}
      }
    }
    const silence = V - lastTouch;
    const maxSil = th.max_silence || settings.default_thread_silence;
    if ((th.due_by > 0 && V >= th.due_by - 1) || silence >= Math.max(2, Math.floor(maxSil * 0.75))) {
      dueOrSilent.push(`"${th.title}" (${th.due_by && V >= th.due_by ? `DUE BY CH ${th.due_by}` : `${silence} ch silent`}${th.setup_terms ? `, echo: ${th.setup_terms}` : ''})`);
    }
  }
  if (dueOrSilent.length) {
    lines.push(`- FOREGROUND / ECHO OPEN THREADS: ${dueOrSilent.slice(0, 5).join(' | ')}`);
  }
  if (lockedPayoffs.length) {
    lines.push(`- LOCKED PAYOFF WINDOWS: ${lockedPayoffs.slice(0, 5).join(' | ')}`);
  }

  // Terminology Canon & Cooldown-Exhausted Phrases
  const canonPairs = terms.filter(t => t.category !== 'phrase_cap' && (t.first_allowed === 0 || V >= t.first_allowed));
  if (canonPairs.length) {
    lines.push(`- CANONICAL TERMINOLOGY: ${canonPairs.slice(0, 10).map(t => `"${t.canonical}"${t.variants ? ` (NEVER "${t.variants}")` : ''}`).join('; ')}`);
  }
  const lockedTerms = terms.filter(t => t.first_allowed > 0 && V < t.first_allowed);
  const exhaustedCaps = terms.filter(t => {
    if (t.category !== 'phrase_cap' && t.max_uses <= 0) return false;
    if (t.max_uses === 0) return true;
    const win = Math.max(1, t.window_ch || 1);
    let recent = 0;
    for (const r of indexRows) {
      if (r.story_position >= V - win + 1 && r.story_position < V) {
        try { recent += JSON.parse(r.term_hits_json || '{}')[t.id]?.canonical || 0; } catch {}
      }
    }
    return recent >= t.max_uses;
  });
  const avoidList = [
    ...lockedTerms.map(t => `"${t.canonical}" (locked until Ch ${t.first_allowed})`),
    ...exhaustedCaps.map(t => `"${t.canonical}" (cooldown full)`)
  ];
  if (avoidList.length) {
    lines.push(`- COOLDOWN / LOCKED PHRASES (DO NOT USE IN CH ${V}): ${avoidList.join(', ')}`);
  }

  // Dormant core characters reminder
  const dormant = [];
  for (const ent of entities.filter(e => e.kind === 'Character' && ['protagonist', 'major', 'antagonist'].includes(String(e.importance || '').toLowerCase()))) {
    let lastSeen = 0;
    for (const r of indexRows) {
      if (r.story_position < V) {
        try { if (JSON.parse(r.entity_ids_json || '[]').includes(ent.id)) lastSeen = Math.max(lastSeen, r.story_position); } catch {}
      }
    }
    if (lastSeen > 0 && V - lastSeen > settings.dormancy_window) {
      dormant.push(`${ent.canonical_name} (unseen since Ch ${lastSeen})`);
    }
  }
  if (dormant.length && chapter) {
    lines.push(`- DORMANT MAJOR CAST REMINDER: ${dormant.slice(0, 4).join(', ')}`);
  }

  return {
    active: true,
    profileKey: settings.profile_key,
    profileLabel: settings.profile.shortLabel,
    promptLines: lines,
    summary: {
      volumes: volumes.length,
      openThreads: threads.filter(t => t.status === 'open').length,
      ladders: ladders.length,
      activeSecrets: activeSecrets.length,
      terms: terms.length
    }
  };
}

// ─── Full Analytics & Health Dashboard Builder ──────────────────────────────
function getSagaAnalytics(db, projectId, currentChapterId = null) {
  reindexProjectSaga(db, projectId, { force: false });

  const settings = getSagaSettings(db, projectId);
  const chapters = db.prepare('SELECT id, story_position, title, book_label, pov, location, target_tension, status FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(projectId);
  const currentCh = (currentChapterId && chapters.find(c => c.id === currentChapterId)) || chapters[chapters.length - 1] || null;
  const maxPos = chapters.length ? chapters[chapters.length - 1].story_position : 1;
  const focusPos = currentCh ? currentCh.story_position : maxPos;

  const volumes = listSagaVolumes(db, projectId);
  const rawThreads = listSagaThreads(db, projectId);
  const ladders = listSagaLadders(db, projectId);
  const secrets = listSagaSecrets(db, projectId);
  const rawTerms = listSagaTerms(db, projectId);
  const entities = db.prepare('SELECT id, canonical_name, kind, subtype, importance FROM entities WHERE project_id = ? ORDER BY canonical_name ASC').all(projectId);
  const indexRows = db.prepare('SELECT * FROM saga_chapter_index WHERE project_id = ? ORDER BY story_position ASC').all(projectId);
  const indexByCh = new Map(indexRows.map(r => [r.chapter_id, r]));

  // Enrich threads with live touch history & debt state
  const threads = rawThreads.map(th => {
    const touches = [];
    for (const r of indexRows) {
      try {
        const h = JSON.parse(r.thread_hits_json || '{}');
        if (h[th.id]) touches.push({ story_position: r.story_position, type: h[th.id] });
      } catch {}
    }
    const lastTouch = touches.length ? touches[touches.length - 1].story_position : th.planted_at;
    const silenceGap = Math.max(0, maxPos - lastTouch);
    const maxSil = th.max_silence || settings.default_thread_silence;
    let debtState = 'healthy';
    if (th.status === 'resolved') debtState = 'resolved';
    else if (th.status === 'dropped') debtState = 'dropped';
    else if (th.due_by > 0 && maxPos > th.due_by) debtState = 'overdue';
    else if (maxPos > th.planted_at && silenceGap > maxSil) debtState = 'decaying';
    else if (th.earliest_payoff > 0 && focusPos < th.earliest_payoff) debtState = 'locked_payoff';
    return { ...th, touches, last_touched_ch: lastTouch, silence_gap: silenceGap, effective_max_silence: maxSil, debt_state: debtState };
  });

  // Enrich terms with corpus canonical/variant counts & window status
  const terms = rawTerms.map(tm => {
    let canonicalTotal = 0;
    let variantTotal = 0;
    let windowHits = 0;
    const win = Math.max(1, tm.window_ch || 1);
    for (const r of indexRows) {
      try {
        const hit = JSON.parse(r.term_hits_json || '{}')[tm.id];
        if (hit) {
          canonicalTotal += hit.canonical || 0;
          variantTotal += hit.variants || 0;
          if (r.story_position >= maxPos - win + 1 && r.story_position <= maxPos) {
            windowHits += hit.canonical || 0;
          }
        }
      } catch {}
    }
    return { ...tm, canonical_total: canonicalTotal, variant_total: variantTotal, window_hits: windowHits };
  });

  // Cast presence & dormancy matrix across chapters
  const castPresence = entities
    .filter(e => e.kind === 'Character' || e.kind === 'Item' || e.kind === 'Object')
    .map(ent => {
      const seenChapters = [];
      for (const r of indexRows) {
        try {
          if (JSON.parse(r.entity_ids_json || '[]').includes(ent.id)) {
            seenChapters.push(r.story_position);
          }
        } catch {}
      }
      const lastSeen = seenChapters.length ? seenChapters[seenChapters.length - 1] : 0;
      const dormancy = lastSeen > 0 ? Math.max(0, maxPos - lastSeen) : maxPos;
      const isCore = ['protagonist', 'major', 'antagonist'].includes(String(ent.importance || '').toLowerCase());
      const isDormant = isCore && seenChapters.length > 0 && dormancy > settings.dormancy_window;
      return {
        ...ent,
        appearances: seenChapters.length,
        seen_chapters: seenChapters,
        last_seen_ch: lastSeen,
        dormancy_gap: dormancy,
        is_dormant: isDormant
      };
    });

  // Pacing curve across chapters
  const pacingCurve = chapters.map(ch => {
    const idx = indexByCh.get(ch.id);
    const vol = volumes.find(v => ch.story_position >= v.start_ch && ch.story_position <= v.end_ch);
    return {
      chapter_id: ch.id,
      story_position: ch.story_position,
      title: ch.title,
      pov: ch.pov,
      status: ch.status,
      volume_title: vol ? vol.title : '',
      is_climax: Boolean(vol && vol.climax_ch === ch.story_position),
      word_count: idx?.word_count || 0,
      avg_sentence_len: idx?.avg_sentence_len || 0,
      dialogue_ratio: idx?.dialogue_ratio || 0,
      tension: ch.target_tension || idx?.tension || 5,
      opening_sig: idx?.opening_sig || ''
    };
  });

  // Compute Continuity Health Score (0-100)
  const overdueCount = threads.filter(t => t.debt_state === 'overdue').length;
  const decayingCount = threads.filter(t => t.debt_state === 'decaying').length;
  const driftCount = terms.filter(t => t.variant_total > 0).length;
  const dormantCoreCount = castPresence.filter(c => c.is_dormant).length;
  const healthScore = Math.max(
    18,
    100 - (overdueCount * 14) - (decayingCount * 6) - (driftCount * 10) - (dormantCoreCount * 5)
  );

  const capsule = compileSagaContextCapsule(db, projectId, focusPos, currentCh);

  return {
    settings,
    profiles: Object.values(SAGA_PROFILES),
    chapters,
    currentChapter: currentCh,
    volumes,
    threads,
    ladders,
    secrets,
    terms,
    entities,
    castPresence,
    pacingCurve,
    capsule,
    metrics: {
      healthScore,
      totalWords: pacingCurve.reduce((s, c) => s + c.word_count, 0),
      chapterCount: chapters.length,
      openThreads: threads.filter(t => t.status === 'open').length,
      overdueThreads: overdueCount,
      decayingThreads: decayingCount,
      activeSecrets: secrets.filter(s => s.public_at === 0 || focusPos < s.public_at).length,
      driftTerms: driftCount,
      dormantCoreCast: dormantCoreCount
    }
  };
}

// ─── Preset Packs & Smart Auto-Bootstrap from Existing Bible ────────────────
const PRESET_PACKS = {
  xianxia_serial: {
    volumes: [
      { seq: 1, title: 'Vol I · Mortal Dust & Outer Sect', start_ch: 1, end_ch: 40, climax_ch: 38, goal: 'Awaken spiritual root, survive outer-sect trials, and uncover the damaged ancestral relic.' },
      { seq: 2, title: 'Vol II · Crimson Secret Realm', start_ch: 41, end_ch: 100, climax_ch: 96, goal: 'Forge Foundation Establishment inside the 100-year secret realm and settle the blood-feud.' }
    ],
    ladder: {
      name: 'Immortal Cultivation Realms',
      tiers: ['Mortal', 'Qi Condensation', 'Foundation Establishment', 'Core Formation', 'Nascent Soul', 'Soul Transformation', 'Void Refining', 'Dao Integration', 'Tribulation Transcendence'],
      min_gap: 12,
      max_jump: 1,
      allow_regression: 0
    },
    terms: [
      { category: 'realm_skill', canonical: 'Qi Condensation', variants: 'Chi Condensation, Ki Condensation, Energy Gathering', notes: 'Standardize cultivation realm romanization' },
      { category: 'item_relic', canonical: 'Spirit Stone', variants: 'Mana Stone, Magic Crystal', notes: 'Canonical sect currency' },
      { category: 'phrase_cap', canonical: 'courting death', max_uses: 1, window_ch: 8, notes: 'Prevent repetitive xianxia taunt fatigue' },
      { category: 'phrase_cap', canonical: 'gasp of cold air', max_uses: 1, window_ch: 10, notes: 'Limit crowd-reaction cliché' }
    ],
    threads: [
      { kind: 'relic', title: 'Fractured Jade Slip Origin', setup_terms: 'jade slip, hairline crack', payoff_terms: 'immortal emperor inheritance', planted_at: 1, earliest_payoff: 25, due_by: 95, max_silence: 20, notes: 'Must hum or reveal a rune at least once every 20 chapters.' },
      { kind: 'grudge', title: 'Outer Elder Blood Oath', setup_terms: 'crimson token, blood debt', payoff_terms: 'sect tribunal reckoning', planted_at: 2, earliest_payoff: 15, due_by: 40, max_silence: 15, notes: 'Pay off at Vol I climax.' }
    ]
  },
  light_novel: {
    volumes: [
      { seq: 1, title: 'Volume 1 · Unranked Transfer & Hidden Seal', start_ch: 1, end_ch: 12, climax_ch: 11, goal: 'Introduce core cast, establish hidden limiter, and win the Volume 1 rooftop duel.' },
      { seq: 2, title: 'Volume 2 · Inter-Academy Festival', start_ch: 13, end_ch: 24, climax_ch: 23, goal: 'Expose the student council conspiracy and deepen rival heroine alliance.' }
    ],
    ladder: {
      name: 'Academy / Guild Authority Ranks',
      tiers: ['Unranked', 'F-Rank', 'E-Rank', 'D-Rank', 'C-Rank', 'B-Rank', 'A-Rank', 'S-Rank', 'Crown Seat'],
      min_gap: 5,
      max_jump: 1,
      allow_regression: 0
    },
    terms: [
      { category: 'honorific', canonical: 'Lady Silvervane', variants: 'Princess Silvervane, Miss Silvervane', notes: 'Consistent noble form of address' },
      { category: 'phrase_cap', canonical: 'let out a sigh', max_uses: 2, window_ch: 2, notes: 'Prevent light-novel protagonist sigh spam' },
      { category: 'phrase_cap', canonical: 'as expected of', max_uses: 1, window_ch: 4, notes: 'Cap bystander praise cliché' }
    ],
    threads: [
      { kind: 'foreshadow', title: 'Sealed Seventh Crest', setup_terms: 'seventh crest, scarred glove', payoff_terms: 'true crest release', planted_at: 1, earliest_payoff: 10, due_by: 12, max_silence: 5, notes: 'Volume 1 climax trump card.' }
    ]
  },
  litrpg_progression: {
    volumes: [
      { seq: 1, title: 'Book 1 · Tutorial Spire', start_ch: 1, end_ch: 35, climax_ch: 33, goal: 'Clear Floor 10 Floor-Boss and secure Tier 1 Class Evolution.' },
      { seq: 2, title: 'Book 2 · Shattered Meridian Zone', start_ch: 36, end_ch: 75, climax_ch: 72, goal: 'Build settlement bastion and unlock Tier 2 Vanguard.' }
    ],
    ladder: {
      name: 'System Tier & Class Ascension',
      tiers: ['Tier 0 Unclassed', 'Tier 1 Initiate', 'Tier 2 Adept', 'Tier 3 Vanguard', 'Tier 4 Sovereign', 'Tier 5 Apex'],
      min_gap: 8,
      max_jump: 1,
      allow_regression: 0
    },
    terms: [
      { category: 'realm_skill', canonical: 'System Directive', variants: 'Status Alert, Blue Screen Prompt', notes: 'Consistent UI prompt terminology' },
      { category: 'phrase_cap', canonical: 'statistically impossible', max_uses: 1, window_ch: 6, notes: 'Avoid repetitive stat commentary' }
    ],
    threads: [
      { kind: 'relic', title: 'Soulbound Cracked Keystone', setup_terms: 'cracked keystone, unidentified shard', payoff_terms: 'keystone dungeon gate', planted_at: 1, earliest_payoff: 18, due_by: 35, max_silence: 12, notes: 'Pay off before leaving Tutorial Spire.' }
    ]
  },
  epic_novel: {
    volumes: [
      { seq: 1, title: 'Book I · The Ash Treaty', start_ch: 1, end_ch: 18, climax_ch: 17, goal: 'Converge three POV lines at the winter citadel as the treaty fractures.' },
      { seq: 2, title: 'Book II · Iron Winter', start_ch: 19, end_ch: 38, climax_ch: 36, goal: 'Cross the glass sea and confront the succession betrayal.' }
    ],
    ladder: {
      name: 'Citadel Command & Oath Seals',
      tiers: ['Novice Ward', 'Sworn Watch', 'First Spear', 'Lord Marshal', 'Regent of the Seal'],
      min_gap: 6,
      max_jump: 1,
      allow_regression: 1
    },
    terms: [
      { category: 'place_sect', canonical: 'High Vaelor', variants: 'Upper Vaelor, Vaelor Keep', notes: 'Canonical capital name' },
      { category: 'phrase_cap', canonical: 'silence stretched', max_uses: 1, window_ch: 4, notes: 'Keep scene tension fresh' }
    ],
    threads: [
      { kind: 'foreshadow', title: 'Forged Signet Wax', setup_terms: 'green wax, cracked signet', payoff_terms: 'chancellor treason exposed', planted_at: 1, earliest_payoff: 12, due_by: 18, max_silence: 7, notes: 'Seed across multiple POVs before Book I climax.' }
    ]
  },
  mystery_thriller: {
    volumes: [
      { seq: 1, title: 'Act I · The Locked Observatory', start_ch: 1, end_ch: 8, climax_ch: 8, goal: 'Establish crime scene, alibis, and the missing brass key.' },
      { seq: 2, title: 'Act II · Second Witness Collapse', start_ch: 9, end_ch: 18, climax_ch: 17, goal: 'Dismantle prime suspect alibi and survive archive ambush.' },
      { seq: 3, title: 'Act III · The Reckoning', start_ch: 19, end_ch: 24, climax_ch: 23, goal: 'Deliver fair-play parlour deduction where every planted clue resolves.' }
    ],
    ladder: {
      name: 'Evidentiary Chain',
      tiers: ['Unverified Tip', 'Circumstantial Clue', 'Forensic Match', 'Corroborated Motive', 'Irrefutable Proof'],
      min_gap: 3,
      max_jump: 1,
      allow_regression: 0
    },
    terms: [
      { category: 'item_relic', canonical: 'Service Revolver', variants: ' Duty Pistol, Sidearm .38', notes: 'Forensic weapon consistency' },
      { category: 'phrase_cap', canonical: 'gut feeling', max_uses: 1, window_ch: 5, notes: 'Ground deductions in concrete clues' }
    ],
    threads: [
      { kind: 'mystery', title: 'Stopped Pocket Watch (11:42 PM)', setup_terms: 'pocket watch, 11:42', payoff_terms: 'rewound chime mechanism', planted_at: 1, earliest_payoff: 16, due_by: 23, max_silence: 6, notes: 'Core fair-play alibi clue.' }
    ]
  },
  literary_longform: {
    volumes: [
      { seq: 1, title: 'Part I · Summer of the Orchard', start_ch: 1, end_ch: 8, climax_ch: 7, goal: 'Establish family fault lines and the unmailed letter.' },
      { seq: 2, title: 'Part II · Years Abroad', start_ch: 9, end_ch: 18, climax_ch: 16, goal: 'Follow estrangement across cities while echoes of the estate surface.' },
      { seq: 3, title: 'Part III · Inventory of Winter', start_ch: 19, end_ch: 26, climax_ch: 24, goal: 'Return for the house sale and open the cedar drawer.' }
    ],
    ladder: {
      name: 'Emotional & Moral Reckoning',
      tiers: ['Polite Evasion', 'Private Doubt', 'Fractured Silence', 'Open Confrontation', 'Clear-Eyed Acceptance'],
      min_gap: 3,
      max_jump: 1,
      allow_regression: 1
    },
    terms: [
      { category: 'phrase_cap', canonical: 'for a long moment', max_uses: 1, window_ch: 3, notes: 'Avoid literary pacing filler' },
      { category: 'phrase_cap', canonical: 'couldn\'t help but', max_uses: 1, window_ch: 3, notes: 'Keep interiority direct and earned' }
    ],
    threads: [
      { kind: 'promise', title: 'Unmailed Lisbon Postcard', setup_terms: 'lisbon postcard, cedar drawer', payoff_terms: 'read the postmark aloud', planted_at: 1, earliest_payoff: 15, due_by: 25, max_silence: 7, notes: 'Recurring motif anchoring Part I to Part III.' }
    ]
  }
};

function applySagaPresetPack(db, projectId, profileKey) {
  const key = SAGA_PROFILES[profileKey] ? profileKey : getSagaSettings(db, projectId).profile_key;
  const pack = PRESET_PACKS[key] || PRESET_PACKS.epic_novel;

  transaction(db, () => {
    saveSagaSettings(db, projectId, { profile_key: key, reset_to_profile: true });

    const existingVols = listSagaVolumes(db, projectId);
    if (existingVols.length === 0 && pack.volumes) {
      for (const v of pack.volumes) addSagaVolume(db, projectId, v);
    }

    const existingLadders = listSagaLadders(db, projectId);
    if (!existingLadders.some(l => l.name.toLowerCase() === pack.ladder.name.toLowerCase())) {
      const created = addSagaLadder(db, projectId, pack.ladder);
      // Bind lead character at Tier 1 if project already has a character
      const lead = db.prepare("SELECT id FROM entities WHERE project_id = ? AND kind = 'Character' ORDER BY CASE WHEN importance = 'protagonist' THEN 0 ELSE 1 END, created_at ASC LIMIT 1").get(projectId);
      if (lead && created) {
        recordSagaProgress(db, projectId, { ladder_id: created.id, entity_id: lead.id, chapter: 1, tier_index: Math.min(1, created.tiers.length - 1), note: 'Initial canon baseline' });
      }
    }

    const existingTerms = listSagaTerms(db, projectId);
    for (const tm of pack.terms || []) {
      if (!existingTerms.some(x => x.canonical.toLowerCase() === tm.canonical.toLowerCase())) {
        addSagaTerm(db, projectId, tm);
      }
    }

    const existingThreads = listSagaThreads(db, projectId);
    for (const th of pack.threads || []) {
      if (!existingThreads.some(x => x.title.toLowerCase() === th.title.toLowerCase())) {
        addSagaThread(db, projectId, th);
      }
    }
  });

  reindexProjectSaga(db, projectId, { force: true });
  return getSagaAnalytics(db, projectId);
}

function bootstrapSagaFromProject(db, projectId) {
  const settings = getSagaSettings(db, projectId);
  const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(projectId);
  const entities = db.prepare('SELECT * FROM entities WHERE project_id = ?').all(projectId);
  const aliases = db.prepare('SELECT * FROM entity_aliases WHERE project_id = ?').all(projectId);
  const facts = db.prepare('SELECT * FROM fact_history WHERE project_id = ? AND recorded_to IS NULL ORDER BY valid_from ASC').all(projectId);
  const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ?').all(projectId);
  const bp = db.prepare('SELECT * FROM project_blueprints WHERE project_id = ?').get(projectId);

  let added = { volumes: 0, threads: 0, ladders: 0, secrets: 0, terms: 0 };

  transaction(db, () => {
    // Ensure settings row is persisted with inferred profile
    saveSagaSettings(db, projectId, { profile_key: settings.profile_key });

    // 1. Group chapters by book_label (or create Volume I) if no volumes exist
    if (listSagaVolumes(db, projectId).length === 0 && chapters.length > 0) {
      const byBook = new Map();
      for (const ch of chapters) {
        const lbl = String(ch.book_label || 'Volume I').trim() || 'Volume I';
        if (!byBook.has(lbl)) byBook.set(lbl, []);
        byBook.get(lbl).push(ch.story_position);
      }
      let seq = 1;
      for (const [lbl, positions] of byBook.entries()) {
        const startCh = Math.min(...positions);
        const endCh = Math.max(startCh + 9, Math.max(...positions));
        addSagaVolume(db, projectId, { seq: seq++, title: lbl, start_ch: startCh, end_ch: endCh, climax_ch: Math.max(startCh, endCh - 1), goal: bp?.conflict_engine || '' });
        added.volumes++;
      }
    }

    // 2. Harvest existing Arcs & Protected Motifs into Chekhov Threads
    const existingThreads = listSagaThreads(db, projectId);
    for (const a of arcs) {
      if (!existingThreads.some(t => t.title.toLowerCase() === a.title.toLowerCase())) {
        addSagaThread(db, projectId, {
          kind: 'subplot',
          title: a.title,
          setup_terms: a.title.split(/\s+/).slice(0, 2).join(' '),
          payoff_terms: a.forbidden_terms || '',
          planted_at: a.introduced_at || 1,
          earliest_payoff: a.payoff_unlock_at || 0,
          due_by: (a.payoff_unlock_at || 5) + 6,
          max_silence: settings.default_thread_silence,
          status: a.status === 'resolved' ? 'resolved' : 'open',
          notes: `Imported from Story Arc (${a.phase || 'setup'})`
        });
        added.threads++;
      }
    }
    if (bp?.protected_motifs) {
      for (const motif of splitCsv(bp.protected_motifs).slice(0, 4)) {
        if (!listSagaThreads(db, projectId).some(t => t.title.toLowerCase().includes(motif.toLowerCase()))) {
          addSagaThread(db, projectId, {
            kind: 'foreshadow',
            title: `Motif Thread: ${motif}`,
            setup_terms: motif,
            payoff_terms: '',
            planted_at: 1,
            max_silence: settings.default_thread_silence,
            notes: 'Harvested from Blueprint Protected Motifs'
          });
          added.threads++;
        }
      }
    }

    // 3. Harvest rank/realm/level facts into a Progression Ladder
    const rankFacts = facts.filter(f => /^(cultivation_realm|level_class|rank|tier|clearance|authority)$/i.test(f.predicate));
    if (rankFacts.length > 0 && listSagaLadders(db, projectId).length === 0) {
      const pack = PRESET_PACKS[settings.profile_key] || PRESET_PACKS.epic_novel;
      const baseTiers = [...pack.ladder.tiers];
      for (const rf of rankFacts) {
        if (!baseTiers.some(t => t.toLowerCase() === rf.object_value.toLowerCase())) {
          baseTiers.push(rf.object_value);
        }
      }
      const created = addSagaLadder(db, projectId, {
        name: pack.ladder.name,
        tiers: baseTiers,
        min_gap: settings.min_breakthrough_gap,
        max_jump: settings.max_tier_jump
      });
      added.ladders++;
      for (const rf of rankFacts) {
        const idx = baseTiers.findIndex(t => t.toLowerCase() === rf.object_value.toLowerCase());
        if (idx >= 0) {
          recordSagaProgress(db, projectId, {
            ladder_id: created.id,
            entity_id: rf.subject_id,
            chapter: rf.valid_from || 1,
            tier_index: idx,
            note: rf.source_locator || 'Harvested from World Bible fact'
          });
        }
      }
    }

    // 4. Harvest Blueprint banned phrases & entity canonical names into Terminology Canon
    const existingTerms = listSagaTerms(db, projectId);
    if (bp?.banned_phrases) {
      for (const phrase of splitCsv(bp.banned_phrases).slice(0, 6)) {
        if (!existingTerms.some(t => t.canonical.toLowerCase() === phrase.toLowerCase())) {
          addSagaTerm(db, projectId, {
            category: 'phrase_cap',
            canonical: phrase,
            max_uses: 0,
            window_ch: 50,
            notes: 'Synced from Blueprint Banned Phrases'
          });
          added.terms++;
        }
      }
    }
    for (const ent of entities.slice(0, 8)) {
      const entAliases = aliases.filter(a => a.entity_id === ent.id && a.ambiguous).map(a => a.alias);
      if (entAliases.length > 0 && !existingTerms.some(t => t.canonical.toLowerCase() === ent.canonical_name.toLowerCase())) {
        addSagaTerm(db, projectId, {
          category: ent.kind === 'Place' ? 'place_sect' : ent.kind === 'Item' ? 'item_relic' : 'name',
          canonical: ent.canonical_name,
          variants: '',
          notes: `Canonical ${ent.kind.toLowerCase()} spelling`
        });
        added.terms++;
      }
    }
  });

  reindexProjectSaga(db, projectId, { force: true });
  return { added, analytics: getSagaAnalytics(db, projectId) };
}

function wipeSagaProjectState(db, projectId, { keepWorld = false } = {}) {
  db.prepare('DELETE FROM saga_chapter_index WHERE project_id = ?').run(projectId);
  if (!keepWorld) {
    db.prepare('DELETE FROM saga_secret_holders WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM saga_secrets WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM saga_progress WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM saga_ladders WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM saga_threads WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM saga_terms WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM saga_volumes WHERE project_id = ?').run(projectId);
    db.prepare('DELETE FROM saga_settings WHERE project_id = ?').run(projectId);
  } else {
    db.prepare("UPDATE saga_threads SET status = 'open', resolved_at = 0 WHERE project_id = ? AND status = 'resolved'").run(projectId);
  }
}

module.exports = {
  SAGA_PROFILES,
  PRESET_PACKS,
  inferDefaultProfileKey,
  getSagaSettings,
  saveSagaSettings,
  listSagaVolumes,
  addSagaVolume,
  deleteSagaVolume,
  listSagaThreads,
  addSagaThread,
  updateSagaThread,
  deleteSagaThread,
  listSagaLadders,
  addSagaLadder,
  deleteSagaLadder,
  recordSagaProgress,
  deleteSagaProgress,
  listSagaSecrets,
  addSagaSecret,
  upsertSecretHolder,
  removeSecretHolder,
  deleteSagaSecret,
  listSagaTerms,
  addSagaTerm,
  deleteSagaTerm,
  indexChapterForSaga,
  reindexProjectSaga,
  hasAnySagaLedgers,
  evaluateSagaForDraft,
  compileSagaContextCapsule,
  getSagaAnalytics,
  applySagaPresetPack,
  bootstrapSagaFromProject,
  wipeSagaProjectState
};
