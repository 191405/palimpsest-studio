'use strict';
const { id, now } = require('./util');
const { transaction } = require('./db');
const { resolveArenaKey } = require('./rule-catalog');

const UNIVERSAL_PRIMITIVES = {
  STATE_PRECONDITION: {
    key: 'STATE_PRECONDITION',
    label: 'State Precondition',
    short: 'State Gate',
    desc: 'Action requires target entity field to match expected state at Time T unless the transition is depicted in-chapter.'
  },
  EPISTEMIC_BOUNDARY: {
    key: 'EPISTEMIC_BOUNDARY',
    label: 'Epistemic Boundary',
    short: 'Epistemic',
    desc: 'Agent, narrator, or learner cannot act upon or cite a fact, secret, or prerequisite before known_at <= T.'
  },
  CONSERVATION_BUDGET: {
    key: 'CONSERVATION_BUDGET',
    label: 'Conservation & Cost',
    short: 'Conservation',
    desc: 'Bounded resources (time, distance, funds, supplies, stamina, or cognitive load) require explicit cost.'
  },
  TEMPORAL_CAUSAL: {
    key: 'TEMPORAL_CAUSAL',
    label: 'Temporal & Causal Order',
    short: 'Temporal',
    desc: 'Enforces chronological sequence, prerequisite order, unlock windows, aging, and cooldowns.'
  },
  STYLE_CONTRACT: {
    key: 'STYLE_CONTRACT',
    label: 'Style & Register Contract',
    short: 'Style Lock',
    desc: 'Enforces POV lock, tense lock, canonical terminology, and prohibited phrasing.'
  }
};

function escapeRegExp(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
}

/**
 * 1. UNIVERSAL CONTINUITY & CAUSALITY LAW (Active at Time T = V, Snapshot = S)
 */
function compileUniversalContinuityLaw({ V = 1, S = 1, domain = 'narrative', prevBridge = null } = {}) {
  const unitLabel = domain === 'curriculum' ? `Module ${V}` : `Chapter ${V}`;
  const lines = [
    `UNIVERSAL CONTINUITY & CAUSALITY LAW (ACTIVE AT TIME T = ${unitLabel}, SNAPSHOT REV = ${S}):`,
    'You are bound by the Project State Snapshot and Active Rules provided for Time T.',
    '1. STATE PRECONDITION: No entity, concept, character, or object may perform, undergo, or be referenced in an action that contradicts its recorded State at Time T unless the current chapter explicitly depicts the transition event that changes that State.',
    '2. EPISTEMIC BOUNDARY: No agent (character, narrator, or learner) may act upon, cite, or assume any fact, secret, skill, or prerequisite concept that has not entered their Knowledge Graph at or before Time T.',
    '3. CONSERVATION & COST: Bounded resources (time, distance, energy, currency, capacity, or cognitive load) cannot be spent, crossed, or bypassed without an explicit cost or an authorized override rule.',
    '4. PRECEDENCE HIERARCHY: When constraints conflict, obey strictly in this order: (a) Explicit Project Rules & Overrides active at Time T > (b) Locked Canon Snapshot & Chapter Element Roster at Time T > (c) Domain / Real-World Logic > (d) Default Model Assumptions.',
    '5. INTENTIONAL SUBVERSION: If a scene deliberately departs from an established state (flashback, memory, lie/deception in dialogue, unreliable narrator, dream/vision, or hypothetical example), include an explicit textual framing anchor justifying the exception. Never invent unlogged retcons.'
  ];

  if (prevBridge && prevBridge.hasPrevious && prevBridge.summary) {
    lines.push(
      `PREVIOUS CHAPTER SUMMARY (Chapter ${prevBridge.prevPosition}: "${prevBridge.prevTitle}" -> carries directly into ${unitLabel}):`,
      prevBridge.summary
    );
    if (Array.isArray(prevBridge.carryOverStates) && prevBridge.carryOverStates.length > 0) {
      lines.push(
        `CARRY-OVER STATE ENTERING ${unitLabel.toUpperCase()}: `
        + prevBridge.carryOverStates.slice(0, 8).map(c => `${c.entity}.${c.field} = ${c.value}`).join(' | ')
      );
    }
  }

  return lines;
}

/**
 * Deterministic Intentional Device / Framing Anchor Detector.
 * Distinguishes flashbacks, dreams, explicit lies, and hypotheticals from unframed plot holes.
 */
const FRAMING_PATTERNS = [
  {
    type: 'flashback_memory',
    label: 'flashback / memory',
    re: /\b(remembered|recalled|years\s+ago|months\s+earlier|weeks\s+earlier|decades\s+ago|in\s+(?:his|her|their|my)\s+memory|back\s+when|flashback|had\s+once\s+(?:said|told|wielded|held)|used\s+to\s+(?:say|walk|carry)|before\s+(?:he|she|they)\s+died)\b/i
  },
  {
    type: 'dream_vision',
    label: 'dream / vision / illusion',
    re: /\b(dreamed|dreamt|nightmare|in\s+the\s+dream|hallucinated|illusion|phantom|vision\s+of|mirage)\b/i
  },
  {
    type: 'deception_bluff',
    label: 'deliberate lie / bluff',
    re: /\b(lied|lying|bluffed|fabricated|forged|pretended|feigned|false\s+alibi|claimed\s+falsely)\b/i
  },
  {
    type: 'hypothetical_example',
    label: 'hypothetical / counterfactual',
    re: /\b(suppose\s+that|hypothetically|for\s+contradiction|counter-example|thought\s+experiment|imagine\s+if|as\s+if\s+(?:he|she|it)\s+were\s+still)\b/i
  }
];

function detectIntentionalFraming(sentence = '', prevSentence = '') {
  const windowText = `${prevSentence || ''} ${sentence || ''}`.trim();
  if (!windowText) return { framed: false, type: null, label: '', match: '' };
  for (const fp of FRAMING_PATTERNS) {
    const m = windowText.match(fp.re);
    if (m) {
      return { framed: true, type: fp.type, label: fp.label, match: m[0] };
    }
  }
  return { framed: false, type: null, label: '', match: '' };
}

/**
 * 2. PROJECT ONTOLOGY & ADAPTIVE RULE COMPILER
 */
function listProjectOntology(db, projectId) {
  const rows = db.prepare('SELECT * FROM project_ontology WHERE project_id = ? ORDER BY created_at ASC, id ASC').all(projectId);
  return rows.map(r => {
    let tracked_fields = [];
    let valid_states = [];
    try { tracked_fields = JSON.parse(r.tracked_fields_json || '[]'); } catch {}
    try { valid_states = JSON.parse(r.valid_states_json || '[]'); } catch {}
    return {
      id: r.id,
      project_id: r.project_id,
      entity_type: r.entity_type,
      category_hint: r.category_hint || 'Element',
      tracked_fields,
      valid_states,
      created_at: r.created_at
    };
  });
}

function saveProjectOntology(db, projectId, ontologyList = []) {
  const clean = (Array.isArray(ontologyList) ? ontologyList : [])
    .map(item => ({
      entity_type: String(item?.entity_type || '').trim().slice(0, 60),
      category_hint: String(item?.category_hint || inferBaseEntityKind(item?.entity_type)).trim(),
      tracked_fields: (Array.isArray(item?.tracked_fields) ? item.tracked_fields : String(item?.tracked_fields || '').split(','))
        .map(s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, ''))
        .filter(Boolean)
        .slice(0, 8),
      valid_states: (Array.isArray(item?.valid_states) ? item.valid_states : String(item?.valid_states || '').split(','))
        .map(s => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 12)
    }))
    .filter(item => item.entity_type);

  const t = now();
  transaction(db, () => {
    db.prepare('DELETE FROM project_ontology WHERE project_id = ?').run(projectId);
    const ins = db.prepare('INSERT INTO project_ontology (id,project_id,entity_type,category_hint,tracked_fields_json,valid_states_json,created_at) VALUES (?,?,?,?,?,?,?)');
    for (const o of clean.slice(0, 8)) {
      ins.run(id('ont'), projectId, o.entity_type, o.category_hint, JSON.stringify(o.tracked_fields), JSON.stringify(o.valid_states), t);
    }
  });
  return listProjectOntology(db, projectId);
}

function inferBaseEntityKind(entityType = '') {
  const s = String(entityType || '').toLowerCase();
  if (/(character|person|suspect|witness|narrator|speaker|crew|figure|hero|protagonist|patient|student)/.test(s)) return 'Character';
  if (/(place|location|room|scene|city|habitat|region|venue|archive|sector|site)/.test(s)) return 'Place';
  if (/(faction|institution|organization|house|agency|guild|company|court|clan)/.test(s)) return 'Faction';
  if (/(tiny|prop|clue|letter|note|sample|token|keepsake|exhibit|document)/.test(s)) return 'Object';
  return 'Item';
}

const DOMAIN_ONTOLOGY_PACKS = {
  curriculum: {
    project_domain: 'Structured Course & Textbook',
    ontology: [
      { entity_type: 'Concept', category_hint: 'Item', tracked_fields: ['mastery_stage', 'introduced_at'], valid_states: ['unintroduced', 'defined', 'practiced', 'mastered'] },
      { entity_type: 'Theorem / Formula', category_hint: 'Object', tracked_fields: ['proof_status', 'prerequisite'], valid_states: ['unproven', 'derived', 'verified'] },
      { entity_type: 'Terminology', category_hint: 'Object', tracked_fields: ['definition_lock'], valid_states: ['locked', 'defined'] },
      { entity_type: 'Case Study', category_hint: 'Place', tracked_fields: ['status', 'domain_scope'], valid_states: ['introduced', 'analyzed', 'completed'] }
    ],
    rules: [
      { id: 'R01', primitive: 'EPISTEMIC_BOUNDARY', label: 'Prerequisite Concept Gate', trigger: 'WHEN a lesson or problem applies an advanced concept or notation', require: 'REQUIRE prerequisite concept mastery_stage IN [defined, practiced, mastered] at Time T', mutate: 'ON_EVENT set concept mastery_stage = practiced', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'mastery_stage', blocked_values: 'unintroduced, locked', trigger_verbs: 'apply, compute, assume, invoke' },
      { id: 'R02', primitive: 'CONSERVATION_BUDGET', label: 'Cognitive Load Cap', trigger: 'WHEN introducing new technical definitions in a single module', require: 'REQUIRE at most 3 new formal terms introduced before worked example verification', mutate: null, scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'world_invariant' },
      { id: 'R03', primitive: 'TEMPORAL_CAUSAL', label: 'Derivation Before Shortcut', trigger: 'WHEN citing a closed-form shortcut formula', require: 'REQUIRE underlying derivation introduced at or before Time T', mutate: 'ON_EVENT set proof_status = verified', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'chapter_lock', unlock_chapter: 3 },
      { id: 'R04', primitive: 'STYLE_CONTRACT', label: 'Notation & Symbol Lock', trigger: 'WHEN mathematical or domain variables appear across modules', require: 'REQUIRE consistent canonical symbol definitions without unannounced overloading', mutate: null, scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'lexical_guard', forbidden_phrase: 'obviously, trivially, it is easy to see' },
      { id: 'R05', primitive: 'STATE_PRECONDITION', label: 'Verified Answer Key Precondition', trigger: 'WHEN an assessment item references a numeric solution', require: 'REQUIRE deterministic expression evaluation == answer_key', mutate: null, scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'world_invariant' }
    ]
  },
  mystery: {
    project_domain: 'Mystery, Detective & Investigative Fiction',
    ontology: [
      { entity_type: 'Suspect / Witness', category_hint: 'Character', tracked_fields: ['liveness', 'alibi', 'location', 'known_secrets'], valid_states: ['unverified', 'corroborated', 'broken', 'arrested', 'dead'] },
      { entity_type: 'Physical Clue', category_hint: 'Object', tracked_fields: ['status', 'custody', 'location'], valid_states: ['hidden', 'discovered', 'logged', 'tampered', 'destroyed'] },
      { entity_type: 'Crime Scene / Area', category_hint: 'Place', tracked_fields: ['access_state', 'condition'], valid_states: ['sealed', 'searched', 'compromised', 'open'] },
      { entity_type: 'Testimony / Record', category_hint: 'Item', tracked_fields: ['reliability', 'holder'], valid_states: ['sealed', 'quoted', 'disproven', 'verified'] }
    ],
    rules: [
      { id: 'R01', primitive: 'EPISTEMIC_BOUNDARY', label: 'Clue Discovery Firewall', trigger: 'WHEN an investigator or suspect cites a physical clue or hidden motive', require: 'REQUIRE clue custody != hidden AND speaker known_at <= Time T', mutate: 'ON_EVENT add speaker to clue holders for T+1', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'status', blocked_values: 'hidden, sealed, unfound', trigger_verbs: 'cite, present, confront, accuse, quote' },
      { id: 'R02', primitive: 'STATE_PRECONDITION', label: 'Tampered or Destroyed Evidence Gate', trigger: 'WHEN physical evidence is tested or presented in deduction', require: 'REQUIRE evidence status IN [discovered, logged, intact]', mutate: 'ON_EVENT update custody or status if altered', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'status', blocked_values: 'destroyed, missing, burned', trigger_verbs: 'examine, present, unlock, test' },
      { id: 'R03', primitive: 'CONSERVATION_BUDGET', label: 'Alibi Time & Distance Window', trigger: 'WHEN a character moves between two locations during the timeline window', require: 'REQUIRE elapsed clock time >= realistic transit duration between locations', mutate: 'ON_EVENT update character location for T+1', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'world_invariant' },
      { id: 'R04', primitive: 'TEMPORAL_CAUSAL', label: 'Fair-Play Culprit Lock', trigger: 'WHEN naming the culprit or final parlour solution', require: 'REQUIRE Time T >= reveal unlock chapter AND >= 3 clues discovered prior', mutate: 'ON_EVENT set case status = solved', scope: 'CHAPTER_RANGE', severity: 'HARD_BLOCK', rule_mode: 'chapter_lock', unlock_chapter: 8 },
      { id: 'R05', primitive: 'STYLE_CONTRACT', label: 'Grounded Observation Register', trigger: 'WHEN narrating deductions from the POV investigator', require: 'REQUIRE observable sensory details rather than omniscient mind-reading', mutate: null, scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'lexical_guard', forbidden_phrase: 'little did anyone know, blood ran cold' }
    ]
  },
  nonfiction: {
    project_domain: 'Non-Fiction, Biography, History & Journalism',
    ontology: [
      { entity_type: 'Historical / Real Figure', category_hint: 'Character', tracked_fields: ['role', 'location', 'date_active'], valid_states: ['active', 'appointed', 'resigned', 'deceased'] },
      { entity_type: 'Primary Source / Document', category_hint: 'Item', tracked_fields: ['verification', 'date', 'archive'], valid_states: ['verified', 'contested', 'unreleased', 'archived'] },
      { entity_type: 'Institution / Organization', category_hint: 'Faction', tracked_fields: ['jurisdiction', 'status'], valid_states: ['founded', 'operating', 'dissolved', 'reformed'] },
      { entity_type: 'Key Event / Site', category_hint: 'Place', tracked_fields: ['chronology', 'outcome'], valid_states: ['scheduled', 'underway', 'concluded'] }
    ],
    rules: [
      { id: 'R01', primitive: 'EPISTEMIC_BOUNDARY', label: 'Source Attribution & Date Boundary', trigger: 'WHEN quoting a letter, memo, or witness account', require: 'REQUIRE document date <= narrative Time T AND verification != fabricated', mutate: null, scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'status', blocked_values: 'unwritten, retracted, sealed', trigger_verbs: 'quote, cite, publish, read' },
      { id: 'R02', primitive: 'TEMPORAL_CAUSAL', label: 'Chronological Sequence Integrity', trigger: 'WHEN referencing consequences of an institutional decision or treaty', require: 'REQUIRE event date <= Time T unless explicitly framed as forward retrospect', mutate: 'ON_EVENT update institution status', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'world_invariant' },
      { id: 'R03', primitive: 'STATE_PRECONDITION', label: 'Office & Role Tenure Accuracy', trigger: 'WHEN a figure exercises official authority or signs an order', require: 'REQUIRE figure role == active officeholder at Time T', mutate: 'ON_EVENT update figure role on appointment/resignation', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'status', blocked_values: 'resigned, deceased, private_citizen', trigger_verbs: 'decree, sign, command, preside' },
      { id: 'R04', primitive: 'CONSERVATION_BUDGET', label: 'Quantitative Figure Consistency', trigger: 'WHEN citing budgets, casualties, distances, or dates across chapters', require: 'REQUIRE exact numeric agreement with canonical ledger snapshot', mutate: null, scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'world_invariant' },
      { id: 'R05', primitive: 'STYLE_CONTRACT', label: 'Documentary Register & Speculation Guard', trigger: 'WHEN describing unrecorded private thoughts of historical subjects', require: 'REQUIRE evidentiary hedging ("letters suggest") rather than invented interiority', mutate: null, scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'lexical_guard', forbidden_phrase: 'undoubtedly he secretly felt, destiny demanded' }
    ]
  },
  scifi: {
    project_domain: 'Science Fiction, Space Opera & Systems Fiction',
    ontology: [
      { entity_type: 'Crew / Operative', category_hint: 'Character', tracked_fields: ['liveness', 'clearance', 'location', 'condition'], valid_states: ['nominal', 'injured', 'cryosleep', 'isolated', 'dead'] },
      { entity_type: 'Vessel / Habitat Subsystem', category_hint: 'Place', tracked_fields: ['status', 'pressure', 'power_load'], valid_states: ['online', 'degraded', 'depressurized', 'offline', 'destroyed'] },
      { entity_type: 'Hardware / Key Module', category_hint: 'Item', tracked_fields: ['status', 'owner', 'charge'], valid_states: ['charged', 'depleted', 'damaged', 'locked'] },
      { entity_type: 'Signal / Intelligence Log', category_hint: 'Object', tracked_fields: ['encryption', 'known_by'], valid_states: ['encrypted', 'decrypted', 'corrupted'] }
    ],
    rules: [
      { id: 'R01', primitive: 'STATE_PRECONDITION', label: 'Subsystem Operational Precondition', trigger: 'WHEN crew operates drives, airlocks, or comms arrays', require: 'REQUIRE subsystem status IN [online, degraded] at Time T', mutate: 'ON_EVENT set subsystem status = offline if overloaded', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'status', blocked_values: 'offline, destroyed, depressurized', trigger_verbs: 'engage, fire, pressurize, transmit, dock' },
      { id: 'R02', primitive: 'CONSERVATION_BUDGET', label: 'Delta-V, Life Support & Light-Delay Law', trigger: 'WHEN vessels maneuver or transmit across interplanetary distances', require: 'REQUIRE reaction mass / oxygen reserve >= burn cost AND comms latency >= light-time', mutate: 'ON_EVENT decrement reserve state for T+1', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'world_invariant' },
      { id: 'R03', primitive: 'EPISTEMIC_BOUNDARY', label: 'Clearance & Decryption Firewall', trigger: 'WHEN a character accesses command logs or classified telemetry', require: 'REQUIRE character clearance >= required tier OR log encryption == decrypted at Time T', mutate: 'ON_EVENT add character to known_by', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'progression_cap', target_predicate: 'clearance', tier_order: 'Civilian, Crewman, Officer, Commander, Director', trigger_verbs: 'override, decrypt, authorize, scuttle' },
      { id: 'R04', primitive: 'TEMPORAL_CAUSAL', label: 'Cryosleep & Transit Elapsed Time', trigger: 'WHEN crew wakes from transit or arrives at an orbital node', require: 'REQUIRE shipboard and external calendar timestamps advance monotonically', mutate: 'ON_EVENT update location', scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'world_invariant' },
      { id: 'R05', primitive: 'STYLE_CONTRACT', label: 'Hard-Spec Technical Terminology', trigger: 'WHEN describing ship physics or diagnostics', require: 'REQUIRE consistent unit scale and canonical vessel/module nomenclature', mutate: null, scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'lexical_guard', forbidden_phrase: 'magic button, defied physics' }
    ]
  },
  serial: {
    project_domain: 'Long-Form Serial, Progression, Fantasy & Light Novel',
    ontology: [
      { entity_type: 'Character', category_hint: 'Character', tracked_fields: ['liveness', 'active_tier', 'location', 'allegiance'], valid_states: ['intact', 'injured', 'sealed', 'breakthrough', 'dead'] },
      { entity_type: 'Artifact / Signature Item', category_hint: 'Item', tracked_fields: ['status', 'owner', 'seal_state'], valid_states: ['intact', 'dormant', 'bound', 'cracked', 'destroyed'] },
      { entity_type: 'Everyday Prop / Token', category_hint: 'Object', tracked_fields: ['status', 'holder'], valid_states: ['carried', 'hidden', 'handed_over', 'spent'] },
      { entity_type: 'Location / Domain', category_hint: 'Place', tracked_fields: ['access_state', 'controller'], valid_states: ['open', 'warded', 'contested', 'collapsed'] },
      { entity_type: 'Faction / House', category_hint: 'Faction', tracked_fields: ['stance', 'standing'], valid_states: ['neutral', 'allied', 'hostile', 'fractured'] }
    ],
    rules: [
      { id: 'R01', primitive: 'STATE_PRECONDITION', label: 'Intact Artifact & Active Agent Precondition', trigger: 'WHEN a character wields an artifact or performs an on-page action', require: 'REQUIRE character liveness == alive AND artifact status NOT IN [destroyed, missing]', mutate: 'ON_EVENT update artifact status or owner if transferred/broken', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'status', blocked_values: 'destroyed, shattered, missing, sealed', trigger_verbs: 'wield, draw, activate, unseal, invoke' },
      { id: 'R02', primitive: 'TEMPORAL_CAUSAL', label: 'Tier Progression & Cooldown Law', trigger: 'WHEN a character advances in rank/tier or invokes higher-order abilities', require: 'REQUIRE tier_jump <= 1 AND chapters_since_last_advance >= cooldown_gap', mutate: 'ON_EVENT advance active_tier by +1 at Time T', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'progression_cap', target_predicate: 'active_tier', trigger_verbs: 'cast, unleash, command, ascend' },
      { id: 'R03', primitive: 'EPISTEMIC_BOUNDARY', label: 'Dramatic Irony & Secret Boundary', trigger: 'WHEN a character or restricted POV references a hidden plot truth or conspiracy', require: 'REQUIRE character learned_at <= Time T', mutate: 'ON_EVENT grant secret knowledge if revealed on-page', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'world_invariant' },
      { id: 'R04', primitive: 'CONSERVATION_BUDGET', label: 'Power Toll & Resource Exhaustion', trigger: 'WHEN expending finite consumables, stamina, or high-cost abilities', require: 'REQUIRE available reserve > 0 AND depict physical/narrative toll afterward', mutate: 'ON_EVENT set character condition = exhausted or item = spent', scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'world_invariant' },
      { id: 'R05', primitive: 'STYLE_CONTRACT', label: 'Canonical Glossary & Repetition Cap', trigger: 'WHEN recurring titles, places, or signature phrases appear', require: 'REQUIRE canonical spelling AND sliding-window phrase count <= max_uses', mutate: null, scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'lexical_guard', forbidden_phrase: 'breath they didn\'t know they were holding' }
    ]
  },
  general_fiction: {
    project_domain: 'Literary, Contemporary, Historical & Multi-Genre Fiction',
    ontology: [
      { entity_type: 'Character', category_hint: 'Character', tracked_fields: ['liveness', 'location', 'relationship_state', 'emotional_stance'], valid_states: ['present', 'estranged', 'reconciled', 'injured', 'deceased'] },
      { entity_type: 'Key Object / Keepsake', category_hint: 'Object', tracked_fields: ['status', 'holder', 'location'], valid_states: ['intact', 'unmailed', 'opened', 'hidden', 'lost', 'destroyed'] },
      { entity_type: 'Setting / Interior Space', category_hint: 'Place', tracked_fields: ['time_of_day', 'condition'], valid_states: ['occupied', 'locked', 'abandoned', 'altered'] },
      { entity_type: 'Relationship / Promise', category_hint: 'Item', tracked_fields: ['status', 'known_by'], valid_states: ['unspoken', 'sworn', 'strained', 'kept', 'broken'] }
    ],
    rules: [
      { id: 'R01', primitive: 'STATE_PRECONDITION', label: 'Object & Character State Continuity', trigger: 'WHEN a character handles a keepsake, letter, or physical prop, or enters a room', require: 'REQUIRE object/room status matches Snapshot at Time T unless transition occurs on-page', mutate: 'ON_EVENT update holder, location, or status for T+1', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'state_gate', target_predicate: 'status', blocked_values: 'destroyed, burned, lost, locked', trigger_verbs: 'open, read, hand, wear, pocket, enter' },
      { id: 'R02', primitive: 'EPISTEMIC_BOUNDARY', label: 'POV & Private Knowledge Boundary', trigger: 'WHEN Close POV narration or dialogue references another character\'s private secret', require: 'REQUIRE POV/speaker learned_at <= Time T', mutate: 'ON_EVENT record disclosure if spoken aloud in scene', scope: 'GLOBAL', severity: 'HARD_BLOCK', rule_mode: 'world_invariant' },
      { id: 'R03', primitive: 'CONSERVATION_BUDGET', label: 'Chronology, Season & Geography Realism', trigger: 'WHEN scenes progress across hours, seasons, streets, or cities', require: 'REQUIRE consistent weather, travel time, ages, and calendar progression', mutate: 'ON_EVENT advance chapter time/location state', scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'world_invariant' },
      { id: 'R04', primitive: 'TEMPORAL_CAUSAL', label: 'Earned Turning Point & Reveal Window', trigger: 'WHEN resolving a central family secret, estrangement, or dramatic promise', require: 'REQUIRE prior setup beats established before payoff chapter', mutate: 'ON_EVENT set relationship_state = resolved', scope: 'CHAPTER_RANGE', severity: 'SOFT_FLAG', rule_mode: 'chapter_lock', unlock_chapter: 5 },
      { id: 'R05', primitive: 'STYLE_CONTRACT', label: 'POV Lock, Tense Lock & Cliché Guard', trigger: 'WHEN rendering interiority and dialogue subtext', require: 'REQUIRE strict adherence to Blueprint POV/Tense without head-hopping or stock clichés', mutate: null, scope: 'GLOBAL', severity: 'SOFT_FLAG', rule_mode: 'lexical_guard', forbidden_phrase: 'for a long moment, let out a breath he didn\'t know he was holding' }
    ]
  }
};

function selectPackKey(domain, arenaKey, conceptText = '') {
  if (domain === 'curriculum' || arenaKey === 'curriculum') return 'curriculum';
  if (arenaKey === 'nonfiction' || /\b(biography|memoir|history|journalism|non-fiction|nonfiction|case study|business)\b/i.test(conceptText)) return 'nonfiction';
  if (arenaKey === 'mystery' || arenaKey === 'thriller' || /\b(murder|alibi|detective|forensic|espionage|trial|witness)\b/i.test(conceptText)) return 'mystery';
  if (arenaKey === 'scifi' || /\b(starship|orbital|airlock|cyberpunk|colony|telemetry|reactor)\b/i.test(conceptText)) return 'scifi';
  if (['cultivation', 'litrpg', 'fantasy', 'ya'].includes(arenaKey)) return 'serial';
  return 'general_fiction';
}

function normalizeCompiledPayload(raw, fallbackPack) {
  const ontology = Array.isArray(raw?.ontology) && raw.ontology.length >= 2
    ? raw.ontology.slice(0, 6).map(o => ({
        entity_type: String(o.entity_type || 'Entity').trim(),
        category_hint: inferBaseEntityKind(o.entity_type),
        tracked_fields: (Array.isArray(o.tracked_fields) ? o.tracked_fields : ['status', 'location']).map(f => String(f).trim()).filter(Boolean),
        valid_states: (Array.isArray(o.valid_states) ? o.valid_states : ['active', 'inactive']).map(s => String(s).trim()).filter(Boolean)
      }))
    : fallbackPack.ontology;

  const rules = Array.isArray(raw?.rules) && raw.rules.length >= 3
    ? raw.rules.slice(0, 8).map((r, idx) => {
        const prim = UNIVERSAL_PRIMITIVES[r.primitive] ? r.primitive : 'STATE_PRECONDITION';
        const sev = r.severity === 'HARD_BLOCK' ? 'HARD_BLOCK' : 'SOFT_FLAG';
        const inferredMode = r.rule_mode
          || (prim === 'STYLE_CONTRACT' ? 'lexical_guard'
            : prim === 'STATE_PRECONDITION' ? 'state_gate'
              : prim === 'TEMPORAL_CAUSAL' && r.unlock_chapter ? 'chapter_lock'
                : 'world_invariant');
        return {
          id: String(r.id || `R0${idx + 1}`),
          primitive: prim,
          label: String(r.label || r.name || `Rule ${idx + 1}`).trim(),
          trigger: String(r.trigger || 'WHEN referenced in chapter prose').trim(),
          require: String(r.require || 'REQUIRE consistency with active snapshot at Time T').trim(),
          mutate: r.mutate ? String(r.mutate).trim() : null,
          scope: ['GLOBAL', 'ARC_SPECIFIC', 'CHAPTER_RANGE'].includes(r.scope) ? r.scope : 'GLOBAL',
          severity: sev,
          rule_mode: inferredMode,
          target_predicate: r.target_predicate || 'status',
          blocked_values: r.blocked_values || '',
          trigger_verbs: r.trigger_verbs || '',
          unlock_chapter: Number(r.unlock_chapter) || 0,
          forbidden_phrase: r.forbidden_phrase || ''
        };
      })
    : fallbackPack.rules;

  return {
    project_domain: String(raw?.project_domain || fallbackPack.project_domain).trim(),
    ontology,
    rules
  };
}

async function compileAdaptiveOntologyAndRules(db, projectId, input = {}, llmRunner = null) {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
  const bp = db.prepare('SELECT * FROM project_blueprints WHERE project_id = ?').get(projectId) || {};
  const arenaKey = bp.arena_key || resolveArenaKey(`${project?.title || ''} ${bp.genre || ''} ${input.concept || ''}`, project?.domain === 'curriculum');
  const format = String(input.format || (project?.domain === 'curriculum' ? 'COURSE' : 'BOOK')).toUpperCase();
  const genreAudience = `${bp.genre || input.genre || 'General'} · Audience: ${bp.audience || input.audience || 'Adult'}`;
  const voiceConstraints = `POV: ${bp.pov || 'Close Third'} · Tense: ${bp.tense || 'Past'} · Tone: ${bp.tone || 'Clear, grounded'}`;
  const conceptText = String(input.concept || bp.premise || bp.raw_lore_text || `${project?.title || ''} — ${project?.subtitle || ''}`).trim();

  const packKey = selectPackKey(project?.domain || 'narrative', arenaKey, `${bp.genre || ''} ${conceptText}`);
  const fallbackPack = DOMAIN_ONTOLOGY_PACKS[packKey] || DOMAIN_ONTOLOGY_PACKS.general_fiction;

  let compiled = null;
  let source = 'deterministic_compiler';

  if (typeof llmRunner === 'function' && !input.fast) {
    const systemPrompt = [
      'SYSTEM ROLE: You are the Palimpsest Adaptive Rule Compiler. Read the project concept, format, and lore, then compile a minimal, domain-specific Continuity Ontology and Executable Rule Set capable of scaling across 100+ chapters or modules.',
      'TASK:',
      '1. Identify 3 to 6 core Entity Types this specific project must track over length.',
      '2. For each Entity Type, define trackable State Fields and Valid States.',
      '3. Generate 5 to 8 executable Standing Rules mapped strictly to: STATE_PRECONDITION, EPISTEMIC_BOUNDARY, CONSERVATION_BUDGET, TEMPORAL_CAUSAL, STYLE_CONTRACT.',
      'Every rule must be falsifiable against a single chapter. Output STRICT JSON ONLY matching: { "project_domain": "...", "ontology": [{ "entity_type": "...", "tracked_fields": ["..."], "valid_states": ["..."] }], "rules": [{ "id": "R01", "primitive": "...", "label": "...", "trigger": "WHEN ...", "require": "REQUIRE ...", "mutate": "ON_EVENT ... or null", "scope": "GLOBAL | ARC_SPECIFIC | CHAPTER_RANGE", "severity": "HARD_BLOCK | SOFT_FLAG" }] }.'
    ].join('\n');
    const userPrompt = `FORMAT: ${format}\nGENRE & AUDIENCE: ${genreAudience}\nPOV / VOICE: ${voiceConstraints}\nCONCEPT / LORE / SYLLABUS:\n${conceptText.slice(0, 4000)}`;
    try {
      const parsed = await llmRunner({ systemPrompt, userPrompt });
      if (parsed && typeof parsed === 'object') {
        compiled = normalizeCompiledPayload(parsed, fallbackPack);
        source = 'model_compiler';
      }
    } catch {}
  }

  if (!compiled) {
    compiled = normalizeCompiledPayload(null, fallbackPack);
  }

  // Persist ontology immediately if apply !== false
  if (input.apply !== false) {
    const savedOntology = saveProjectOntology(db, projectId, compiled.ontology);
    const existingRules = db.prepare('SELECT name FROM rules WHERE project_id = ?').all(projectId);
    const existingNames = new Set(existingRules.map(r => r.name.toLowerCase()));
    const insRule = db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,1,1,?)');
    const t = now();
    const addedRules = [];

    transaction(db, () => {
      for (const r of compiled.rules) {
        if (existingNames.has(r.label.toLowerCase())) continue;
        const dbSeverity = r.severity === 'HARD_BLOCK' ? 'BLOCKING' : 'REVIEW';
        const description = `${r.trigger} → ${r.require}${r.mutate ? ` (${r.mutate})` : ''}`;
        const cfg = {
          rule_mode: r.rule_mode || 'world_invariant',
          primitive: r.primitive,
          trigger_clause: r.trigger,
          require_clause: r.require,
          mutate_clause: r.mutate || '',
          scope: r.scope || 'GLOBAL',
          target_predicate: r.target_predicate || 'status',
          blocked_values: r.blocked_values || '',
          trigger_verbs: r.trigger_verbs || '',
          unlock_chapter: r.unlock_chapter || null,
          forbidden_phrase: r.forbidden_phrase || ''
        };
        const rid = id('rule');
        insRule.run(rid, projectId, r.label, 'custom_lexical', dbSeverity, description, JSON.stringify(cfg), t);
        existingNames.add(r.label.toLowerCase());
        addedRules.push(rid);
      }
    });

    return {
      source,
      project_domain: compiled.project_domain,
      ontology: savedOntology,
      compiled_rules: compiled.rules,
      added_rule_count: addedRules.length
    };
  }

  return {
    source,
    project_domain: compiled.project_domain,
    ontology: compiled.ontology,
    compiled_rules: compiled.rules,
    added_rule_count: 0
  };
}

/**
 * 3. GENERALIZED DOMAIN-DIVERSE STATE MUTATION EXTRACTOR (For Time T -> T + 1)
 * Replaces narrow genre-specific regexes with multi-domain transition extraction
 * across Characters, Items, Tiny Objects, Places, Secrets, Ontology states, and Ladders.
 */
const ITEM_STATE_TRANSITIONS = [
  { re: /\b(broke|broken|shattered|destroyed|burned|burned\s+to\s+ash|incinerated|melted|snapped\s+in\s+two|crushed|smashed)\b/i, field: 'status', value: 'destroyed' },
  { re: /\b(cracked|damaged|chipped|frayed|scorched|dented|corrupted)\b/i, field: 'status', value: 'damaged' },
  { re: /\b(repaired|restored|mended|reforged|reassembled)\b/i, field: 'status', value: 'repaired' },
  { re: /\b(unlocked|unsealed|opened|decrypted|decoded)\b/i, field: 'status', value: 'unlocked' },
  { re: /\b(locked|sealed|encrypted|hid|buried|stashed)\b/i, field: 'status', value: 'sealed' },
  { re: /\b(spent|depleted|drained|exhausted|consumed|emptied)\b/i, field: 'status', value: 'depleted' },
  { re: /\b(lost|dropped|forfeited|confiscated|stolen)\b/i, field: 'status', value: 'missing' }
];

const CHAR_STATE_TRANSITIONS = [
  { re: /\b(died|killed|slain|perished|fell\s+dead|blew\s+his\s+last\s+breath|drew\s+her\s+last\s+breath|breathed\s+(?:his|her|their)\s+last|pronounced\s+dead)\b/i, field: 'liveness', value: 'dead' },
  { re: /\b(wounded|injured|bleeding|poisoned|concussed|hospitalized)\b/i, field: 'condition', value: 'wounded' },
  { re: /\b(arrested|captured|imprisoned|detained|taken\s+custody)\b/i, field: 'status', value: 'captured' },
  { re: /\b(escaped|freed|released|exonerated|cleared)\b/i, field: 'status', value: 'free' }
];

function extractGeneralizedStateMutations(db, projectId, prose = '', V = 1, S = 1) {
  const text = String(prose || '');
  if (!text.trim()) return [];

  const entities = db.prepare('SELECT id, canonical_name, kind, subtype FROM entities WHERE project_id = ?').all(projectId);
  const aliases = db.prepare('SELECT entity_id, alias FROM entity_aliases WHERE project_id = ? AND ambiguous = 0').all(projectId);
  const currentFacts = db.prepare(`
    SELECT subject_id, predicate, object_value
    FROM fact_history
    WHERE project_id = ? AND valid_from <= ? AND (valid_to IS NULL OR ? < valid_to)
      AND recorded_from <= ? AND (recorded_to IS NULL OR ? < recorded_to)
  `).all(projectId, V, V, S, S);
  const ontology = listProjectOntology(db, projectId);
  let ladders = [];
  try {
    ladders = db.prepare('SELECT name, tiers_json FROM saga_ladders WHERE project_id = ?').all(projectId)
      .map(l => ({ name: l.name, tiers: JSON.parse(l.tiers_json || '[]') }));
  } catch {}

  const places = entities.filter(e => e.kind === 'Place');
  const factions = entities.filter(e => e.kind === 'Faction');
  const sentences = splitSentences(text);

  const factLookup = (entId, pred) => {
    const f = currentFacts.find(x => x.subject_id === entId && x.predicate === pred);
    return f ? f.object_value : null;
  };

  const seenKeys = new Set();
  const mutations = [];

  const pushMutation = ({ ent, field, newValue, quote }) => {
    if (!ent || !field || !newValue || !quote) return;
    const oldVal = factLookup(ent.id, field);
    if (oldVal && String(oldVal).toLowerCase() === String(newValue).toLowerCase()) return;
    const dedupeKey = `${ent.id}::${field}::${String(newValue).toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    mutations.push({
      // New Neuro-Symbolic Auditor schema
      entity_id: ent.id,
      entity: ent.canonical_name,
      field,
      old_value: oldVal,
      new_value: newValue,
      evidence_quote: quote,
      // Legacy backward-compatible claim schema (for stageChapterChangeSet & tests)
      subject_id: ent.id,
      subject_name: ent.canonical_name,
      predicate: field,
      object_value: newValue,
      excerpt: quote
    });
  };

  // Collect custom valid states from project ontology & progression ladders
  const dynamicStates = [];
  for (const ont of ontology) {
    const primaryField = ont.tracked_fields[0] || 'status';
    for (const st of ont.valid_states) {
      if (st.length >= 4) dynamicStates.push({ state: st, field: primaryField, categoryHint: ont.category_hint });
    }
  }
  for (const lad of ladders) {
    for (const tier of lad.tiers || []) {
      if (tier.length >= 4) dynamicStates.push({ state: tier, field: 'active_tier', categoryHint: 'Character' });
    }
  }
  // Built-in progression patterns for standalone projects without ladders yet
  const genericRankRe = /\b(?:broke\s+through|ascended|advanced|promoted|leveled\s+up|reached|attained)\s+(?:into|to)\s+(?:the\s+)?(Qi\s+Condensation|Foundation\s+Establishment|Core\s+Formation|Golden\s+Core|Nascent\s+Soul|Soul\s+Transformation|Void\s+Refining|Tribulation\s+Transcendence|Level\s+\d+|Tier\s+[A-Z0-9]+|[A-S]-Rank)\b/i;

  for (const ent of entities) {
    const names = [ent.canonical_name, ...aliases.filter(a => a.entity_id === ent.id).map(a => a.alias)].filter(Boolean);
    if (!names.length) continue;
    const nameRe = new RegExp(`\\b(${names.map(escapeRegExp).join('|')})\\b`, 'i');

    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i];
      if (!nameRe.test(s)) continue;
      // Ignore flashbacks / dreams / hypotheticals when extracting new T+1 state mutations!
      if (detectIntentionalFraming(s, i > 0 ? sentences[i - 1] : '').framed) continue;

      if (ent.kind === 'Item' || ent.kind === 'Object') {
        for (const tr of ITEM_STATE_TRANSITIONS) {
          if (tr.re.test(s)) pushMutation({ ent, field: tr.field, newValue: tr.value, quote: s });
        }
        // Check custody / holder transfer to a Character in the same sentence
        if (/\b(took|pocketed|claimed|received|accepted|seized|inherited)\b/i.test(s)) {
          const holder = entities.find(c => c.kind === 'Character' && new RegExp(`\\b${escapeRegExp(c.canonical_name)}\\b`, 'i').test(s));
          if (holder) pushMutation({ ent, field: 'holder', newValue: holder.canonical_name, quote: s });
        }
      } else if (ent.kind === 'Character') {
        for (const tr of CHAR_STATE_TRANSITIONS) {
          if (tr.re.test(s)) pushMutation({ ent, field: tr.field, newValue: tr.value, quote: s });
        }
        // Spatial location transition to any registered Place
        if (/\b(arrived\s+at|entered|stepped\s+into|fled\s+to|traveled\s+to|reached|docked\s+at|returned\s+to)\b/i.test(s)) {
          const dest = places.find(pl => new RegExp(`\\b${escapeRegExp(pl.canonical_name)}\\b`, 'i').test(s));
          if (dest) pushMutation({ ent, field: 'location', newValue: dest.canonical_name, quote: s });
        }
        // Faction / Institutional allegiance shift
        const facMatch = factions.find(fc => new RegExp(`\\b(?:joined|swore\s+fealty\s+to|pledged\s+to|defected\s+to|enlisted\s+in)\\s+(?:the\\s+)?${escapeRegExp(fc.canonical_name)}\\b`, 'i').test(s));
        if (facMatch) {
          pushMutation({ ent, field: 'allegiance', newValue: facMatch.canonical_name, quote: s });
        } else {
          const oathM = s.match(/\b(?:swore\s+fealty\s+to|joined|pledged\s+to|defected\s+to)\s+(?:the\s+)?([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+){0,3})/);
          if (oathM) pushMutation({ ent, field: 'allegiance', newValue: oathM[1].trim(), quote: s });
        }
        // Rank / Realm / Level transition
        const gm = s.match(genericRankRe);
        if (gm) {
          const val = gm[1].trim();
          const pred = /Condensation|Foundation|Core|Nascent|Soul|Void|Tribulation/i.test(val) ? 'cultivation_realm' : 'level_class';
          pushMutation({ ent, field: pred, newValue: val, quote: s });
        }
      }

      // Dynamic ontology / ladder state matches accompanied by transition verbs
      if (/\b(became|turned|proved|confirmed|mastered|derived|attained|reached|entered|marked\s+as)\b/i.test(s)) {
        for (const ds of dynamicStates) {
          if (ds.categoryHint === ent.kind && new RegExp(`\\b${escapeRegExp(ds.state)}\\b`, 'i').test(s)) {
            pushMutation({ ent, field: ds.field, newValue: ds.state, quote: s });
          }
        }
      }
    }
  }

  return mutations;
}

/**
 * 4. PREVIOUS CHAPTER DETAILED SUMMARY & BRIDGE BUILDER
 * Synthesizes or retrieves what happened in Chapter V-1 so Story Writers & the Draft Engine
 * build Chapter V directly on top of Chapter V-1's events and ending states.
 */
function synthesizeChapterSummaryFromContent(db, projectId, chapter, content = '') {
  if (!chapter) return '';
  const text = String(content || '').trim();
  const beats = db.prepare('SELECT seq, title, detail FROM chapter_beats WHERE project_id = ? AND chapter_id = ? ORDER BY seq ASC').all(projectId, chapter.id);
  const events = db.prepare('SELECT seq, title, event_action, consequence_fact FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ? ORDER BY seq ASC').all(projectId, chapter.id);

  if (text.length > 0) {
    const sents = splitSentences(text);
    const opening = sents.slice(0, 2).join(' ');
    const closing = sents.length > 3 ? sents.slice(-2).join(' ') : '';
    const mutations = extractGeneralizedStateMutations(db, projectId, text, chapter.story_position, 999999);
    const parts = [];
    if (chapter.location || chapter.pov) {
      parts.push(`[Setting: ${[chapter.location, chapter.time_of_day].filter(Boolean).join(' · ') || 'Unspecified'}${chapter.pov ? ` | POV: ${chapter.pov}` : ''}]`);
    }
    if (chapter.synopsis) parts.push(chapter.synopsis);
    parts.push(opening);
    if (closing && closing !== opening) parts.push(`By chapter's end: ${closing}`);
    if (mutations.length > 0) {
      parts.push(`Key state outcomes: ${mutations.slice(0, 5).map(m => `${m.entity} (${m.field} → ${m.new_value})`).join('; ')}.`);
    }
    return parts.filter(Boolean).join(' ').slice(0, 1400);
  }

  if (chapter.synopsis || beats.length > 0 || events.length > 0) {
    const parts = [];
    if (chapter.synopsis) parts.push(chapter.synopsis);
    if (events.length > 0) {
      parts.push(events.map(e => `${e.seq}. ${e.title}${e.event_action ? `: ${e.event_action}` : ''}${e.consequence_fact ? ` (${e.consequence_fact})` : ''}`).join(' '));
    } else if (beats.length > 0) {
      parts.push(beats.map(b => `${b.seq}. ${b.title}${b.detail ? ` — ${b.detail}` : ''}`).join(' '));
    }
    return parts.filter(Boolean).join(' ').slice(0, 1200);
  }

  return '';
}

function getPreviousChapterBridge(db, projectId, chapter) {
  if (!chapter || chapter.story_position <= 1) {
    return {
      hasPrevious: false,
      prevChapterId: null,
      prevPosition: 0,
      prevTitle: '',
      summary: String(chapter?.prev_summary || '').trim(),
      autoSummary: '',
      carryOverStates: []
    };
  }

  const prevCh = db.prepare(`
    SELECT c.*,
      COALESCE(
        (SELECT content FROM draft_versions d WHERE d.id = c.accepted_draft_id),
        (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1)
      ) AS active_content
    FROM chapters c
    WHERE c.project_id = ? AND c.story_position < ?
    ORDER BY c.story_position DESC
    LIMIT 1
  `).get(projectId, chapter.story_position);

  if (!prevCh) {
    return {
      hasPrevious: false,
      prevChapterId: null,
      prevPosition: 0,
      prevTitle: '',
      summary: String(chapter?.prev_summary || '').trim(),
      autoSummary: '',
      carryOverStates: []
    };
  }

  const autoSummary = String(prevCh.chapter_summary || '').trim()
    || synthesizeChapterSummaryFromContent(db, projectId, prevCh, prevCh.active_content || '');
  const effectiveSummary = String(chapter.prev_summary || '').trim() || autoSummary;

  // Gather carry-over states from prevCh roster target_state + facts recorded at prevCh.story_position
  const carryOverStates = [];
  const prevRoster = db.prepare(`
    SELECT r.target_state, r.initial_state, e.canonical_name
    FROM chapter_roster r
    JOIN entities e ON e.id = r.entity_id
    WHERE r.project_id = ? AND r.chapter_id = ?
  `).all(projectId, prevCh.id);
  for (const pr of prevRoster) {
    if (pr.target_state) {
      carryOverStates.push({ entity: pr.canonical_name, field: 'state', value: pr.target_state });
    }
  }
  const recentFacts = db.prepare(`
    SELECT f.predicate, f.object_value, e.canonical_name
    FROM fact_history f
    JOIN entities e ON e.id = f.subject_id
    WHERE f.project_id = ? AND f.valid_from IN (?, ?) AND f.recorded_to IS NULL
  `).all(projectId, prevCh.story_position, chapter.story_position);
  for (const rf of recentFacts) {
    carryOverStates.push({ entity: rf.canonical_name, field: rf.predicate, value: rf.object_value });
  }

  return {
    hasPrevious: true,
    prevChapterId: prevCh.id,
    prevPosition: prevCh.story_position,
    prevTitle: prevCh.title,
    prevLocation: prevCh.location || '',
    prevPov: prevCh.pov || '',
    summary: effectiveSummary,
    autoSummary,
    carryOverStates
  };
}

/**
 * 5. DETERMINISTIC + EVIDENCE-VERIFIED CONTINUITY AUDITOR
 * Enforces the Verbatim Substring Evidence Gate (`draftText.includes(quote)`)
 * so unquoted hallucinations can NEVER enter the audit report.
 */
async function runNeuroSymbolicAudit(db, projectId, chapter, draft, symbolicFindings = [], activeFacts = [], activeRules = [], llmRunner = null, { fast = false } = {}) {
  const V = chapter?.story_position || 1;
  const draftText = String(draft?.content || '');
  const violations = [];

  // 1. Convert symbolic findings into structured Auditor violations (already verbatim-evidenced)
  for (const f of symbolicFindings) {
    if (f.status === 'PASS' && !String(f.message || '').includes('INTENTIONAL_VARIANCE')) continue;
    const isVariance = String(f.message || '').includes('INTENTIONAL_VARIANCE');
    violations.push({
      rule_id: f.rule_id || 'CORE_GATE',
      rule_name: f.rule_name,
      entity: f.entity_id || 'Chapter',
      status: isVariance ? 'INTENTIONAL_VARIANCE' : (f.severity === 'BLOCKING' ? 'HARD_BLOCK' : 'SOFT_FLAG'),
      expected_state: f.evidence_locator || 'Active Snapshot',
      observed_quote: f.excerpt || '',
      reason: f.message
    });
  }

  // 2. Deterministic generalized state mutation extraction
  const deterministicMutations = extractGeneralizedStateMutations(db, projectId, draftText, V, 999999);
  const mergedMutations = [...deterministicMutations];

  // 3. Optional Layer-2 Semantic Continuity Auditor (strictly gated by verbatim substring verification!)
  let auditMode = 'symbolic_deterministic';
  if (typeof llmRunner === 'function' && !fast && draftText.trim().length >= 40) {
    const filteredSnapshot = activeFacts.slice(0, 50).map(f => ({
      entity: f.subject_name,
      kind: f.subject_kind,
      field: f.predicate,
      value: f.object_value,
      valid_from: f.valid_from
    }));
    const formattedRules = activeRules.slice(0, 20).map(r => ({
      id: r.id,
      name: r.name,
      severity: r.severity === 'BLOCKING' ? 'HARD_BLOCK' : 'SOFT_FLAG',
      description: r.description
    }));

    const systemPrompt = [
      'SYSTEM ROLE: You are Palimpsest\'s Deterministic Continuity Auditor. You do NOT critique prose quality or suggest creative rewrites. You ONLY verify strict compliance with <STATE_SNAPSHOT> and <ACTIVE_RULES>, and extract permanent <STATE_MUTATIONS> caused by the draft.',
      'AUDIT PROTOCOL:',
      '1. EVIDENCE GATE: You MUST cite an exact, verbatim substring from <CHAPTER_DRAFT> proving each violation or mutation. If you cannot copy an exact verbatim quote from the draft, DO NOT report it.',
      '2. INTENTIONAL DEVICE GATE: If an apparent contradiction is explicitly framed as a flashback, memory, lie/deception, unreliable narrator, dream, or hypothetical example, set status to "INTENTIONAL_VARIANCE".',
      'OUTPUT STRICT JSON ONLY: { "chapter_time": number, "verdict": "ALLOW | REVIEW | BLOCK", "chapter_summary": "2-4 sentence factual recap of what happened in this chapter", "violations": [{ "rule_id": "...", "entity": "...", "status": "HARD_BLOCK | SOFT_FLAG | INTENTIONAL_VARIANCE", "expected_state": "...", "observed_quote": "exact verbatim quote", "reason": "..." }], "state_mutations": [{ "entity": "...", "field": "...", "old_value": null, "new_value": "...", "evidence_quote": "exact verbatim quote" }] }'
    ].join('\n');

    const userPrompt = [
      `CONTEXT AT CHAPTER TIME T = ${V}:`,
      `<STATE_SNAPSHOT>\n${JSON.stringify(filteredSnapshot)}\n</STATE_SNAPSHOT>`,
      `<ACTIVE_RULES>\n${JSON.stringify(formattedRules)}\n</ACTIVE_RULES>`,
      `<CHAPTER_DRAFT>\n${draftText.slice(0, 10000)}\n</CHAPTER_DRAFT>`
    ].join('\n\n');

    try {
      const llmOut = await llmRunner({ systemPrompt, userPrompt });
      if (llmOut && typeof llmOut === 'object') {
        auditMode = 'hybrid_neuro_symbolic';
        // HARD PROGRAMMATIC VERBATIM EVIDENCE GATE: reject any LLM violation whose quote is not verbatim in draftText!
        if (Array.isArray(llmOut.violations)) {
          for (const v of llmOut.violations) {
            const quote = String(v?.observed_quote || '').trim();
            if (!quote || quote.length < 4 || !draftText.includes(quote)) continue;
            const dup = violations.some(existing => existing.observed_quote === quote);
            if (!dup) {
              violations.push({
                rule_id: String(v.rule_id || 'SEMANTIC_GATE'),
                rule_name: String(v.rule_id || 'Continuity Audit'),
                entity: String(v.entity || 'Chapter'),
                status: ['HARD_BLOCK', 'SOFT_FLAG', 'INTENTIONAL_VARIANCE'].includes(v.status) ? v.status : 'SOFT_FLAG',
                expected_state: String(v.expected_state || ''),
                observed_quote: quote,
                reason: String(v.reason || '')
              });
            }
          }
        }
        // HARD PROGRAMMATIC VERBATIM EVIDENCE GATE on extracted mutations too!
        if (Array.isArray(llmOut.state_mutations)) {
          const entities = db.prepare('SELECT id, canonical_name FROM entities WHERE project_id = ?').all(projectId);
          for (const m of llmOut.state_mutations) {
            const quote = String(m?.evidence_quote || '').trim();
            const entName = String(m?.entity || '').trim();
            const field = String(m?.field || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
            const newVal = String(m?.new_value || '').trim();
            if (!quote || !draftText.includes(quote) || !entName || !field || !newVal) continue;
            const matchedEnt = entities.find(e => e.canonical_name.toLowerCase() === entName.toLowerCase());
            const exists = mergedMutations.some(x => x.entity.toLowerCase() === entName.toLowerCase() && x.field === field);
            if (!exists) {
              mergedMutations.push({
                entity_id: matchedEnt ? matchedEnt.id : null,
                entity: matchedEnt ? matchedEnt.canonical_name : entName,
                field,
                old_value: m.old_value ? String(m.old_value) : null,
                new_value: newVal,
                evidence_quote: quote,
                subject_id: matchedEnt ? matchedEnt.id : null,
                subject_name: matchedEnt ? matchedEnt.canonical_name : entName,
                predicate: field,
                object_value: newVal,
                excerpt: quote
              });
            }
          }
        }
      }
    } catch {}
  }

  let verdict = 'ALLOW';
  if (violations.some(v => v.status === 'HARD_BLOCK')) verdict = 'BLOCK';
  else if (violations.some(v => v.status === 'SOFT_FLAG' || v.status === 'INTENTIONAL_VARIANCE')) verdict = 'REVIEW';

  const chapterSummary = synthesizeChapterSummaryFromContent(db, projectId, chapter, draftText);

  return {
    audit_mode: auditMode,
    chapter_time: V,
    verdict,
    chapter_summary: chapterSummary,
    violations,
    state_mutations: mergedMutations
  };
}

module.exports = {
  UNIVERSAL_PRIMITIVES,
  compileUniversalContinuityLaw,
  detectIntentionalFraming,
  listProjectOntology,
  saveProjectOntology,
  inferBaseEntityKind,
  compileAdaptiveOntologyAndRules,
  extractGeneralizedStateMutations,
  synthesizeChapterSummaryFromContent,
  getPreviousChapterBridge,
  runNeuroSymbolicAudit
};
