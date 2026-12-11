'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { now, sha256, normalizeText, hashPassword } = require('./util');

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
PRAGMA cache_size = -16000;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  initials TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  default_role TEXT NOT NULL CHECK (default_role IN ('Owner','Editor','Reviewer','Reader')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_section_tips (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  section_key TEXT NOT NULL,
  dismissed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, section_key)
);

CREATE TABLE IF NOT EXISTS studio_ai_keys (
  provider_id TEXT PRIMARY KEY CHECK (provider_id IN ('local_llama','remote_llama','groq','cerebras','gemini','openrouter','openai')),
  api_key TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS action_undo_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT,
  scope TEXT NOT NULL,
  label TEXT NOT NULL,
  return_to TEXT NOT NULL DEFAULT '/',
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL CHECK (domain IN ('narrative','curriculum')),
  canonical_revision INTEGER NOT NULL DEFAULT 1,
  budget_limit_micros INTEGER NOT NULL DEFAULT 12000000,
  approval_policy TEXT NOT NULL DEFAULT 'owner_or_reviewer',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('Owner','Editor','Reviewer','Reader')),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  story_position INTEGER NOT NULL,
  title TEXT NOT NULL,
  book_label TEXT NOT NULL DEFAULT 'Book I',
  pov TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  time_of_day TEXT NOT NULL DEFAULT '',
  prev_summary TEXT NOT NULL DEFAULT '',
  synopsis TEXT NOT NULL DEFAULT '',
  plot_movement TEXT NOT NULL DEFAULT '',
  chapter_summary TEXT NOT NULL DEFAULT '',
  target_tension INTEGER NOT NULL DEFAULT 5,
  target_words INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  accepted_draft_id TEXT,
  UNIQUE (project_id, story_position)
);

CREATE TABLE IF NOT EXISTS project_blueprints (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  arena_key TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT '',
  premise TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT 'Adult',
  pov TEXT NOT NULL DEFAULT 'Close Third',
  tense TEXT NOT NULL DEFAULT 'Past',
  tone TEXT NOT NULL DEFAULT 'Restrained, vivid, character-driven',
  cadence TEXT NOT NULL DEFAULT 'measured_literary',
  dialogue_mode TEXT NOT NULL DEFAULT 'razor_subtext',
  conflict_engine TEXT NOT NULL DEFAULT '',
  world_cost_rule TEXT NOT NULL DEFAULT '',
  thematic_question TEXT NOT NULL DEFAULT '',
  sensory_palette TEXT NOT NULL DEFAULT '',
  ending_horizon TEXT NOT NULL DEFAULT '',
  target_chapter_words INTEGER NOT NULL DEFAULT 1200,
  font_style TEXT NOT NULL DEFAULT 'literary',
  sheet_style TEXT NOT NULL DEFAULT 'vellum',
  mix_action INTEGER NOT NULL DEFAULT 25,
  mix_dialogue INTEGER NOT NULL DEFAULT 35,
  mix_description INTEGER NOT NULL DEFAULT 25,
  mix_interiority INTEGER NOT NULL DEFAULT 15,
  banned_phrases TEXT NOT NULL DEFAULT '',
  protected_motifs TEXT NOT NULL DEFAULT '',
  raw_lore_text TEXT NOT NULL DEFAULT '',
  unit_label TEXT NOT NULL DEFAULT 'Chapter',
  index_label TEXT NOT NULL DEFAULT 'Reference Index',
  custom_categories_json TEXT NOT NULL DEFAULT '[]',
  courseware_meta_json TEXT NOT NULL DEFAULT '{}',
  default_draft_params_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapter_beats (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  beat_role TEXT NOT NULL DEFAULT 'complication',
  causality TEXT NOT NULL DEFAULT 'THEREFORE',
  polarity_shift TEXT NOT NULL DEFAULT '',
  pov_goal TEXT NOT NULL DEFAULT '',
  obstacle TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  characters_text TEXT NOT NULL DEFAULT '',
  items_text TEXT NOT NULL DEFAULT '',
  target_tension INTEGER NOT NULL DEFAULT 5,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS draft_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  base_revision INTEGER NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (chapter_id, version)
);

CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  subtype TEXT NOT NULL DEFAULT '',
  importance TEXT NOT NULL DEFAULT 'supporting',
  canonical_name TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  biology TEXT NOT NULL DEFAULT '',
  first_impression TEXT NOT NULL DEFAULT '',
  voice_notes TEXT NOT NULL DEFAULT '',
  attributes_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapter_roster (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  presence_mode TEXT NOT NULL DEFAULT 'featured' CHECK (presence_mode IN ('pov','featured','mentioned','forbidden')),
  chapter_role TEXT NOT NULL DEFAULT '',
  initial_state TEXT NOT NULL DEFAULT '',
  target_state TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE (chapter_id, entity_id)
);

CREATE TABLE IF NOT EXISTS chapter_planned_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  character_names TEXT NOT NULL DEFAULT '',
  object_names TEXT NOT NULL DEFAULT '',
  location_name TEXT NOT NULL DEFAULT '',
  time_marker TEXT NOT NULL DEFAULT '',
  event_action TEXT NOT NULL DEFAULT '',
  plot_movement TEXT NOT NULL DEFAULT '',
  consequence_fact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','woven','deferred')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_aliases (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  ambiguous INTEGER NOT NULL DEFAULT 0,
  UNIQUE (project_id, entity_id, alias)
);

CREATE TABLE IF NOT EXISTS fact_history (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  predicate TEXT NOT NULL,
  object_value TEXT NOT NULL,
  object_entity_id TEXT REFERENCES entities(id),
  valid_from INTEGER NOT NULL,
  valid_to INTEGER,
  recorded_from INTEGER NOT NULL,
  recorded_to INTEGER,
  source_locator TEXT NOT NULL DEFAULT '',
  event_id TEXT
);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  locator TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  trust_status TEXT NOT NULL CHECK (trust_status IN ('author_confirmed','canonical','unreliable','external_review')),
  executable INTEGER NOT NULL DEFAULT 0,
  recorded_revision INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rules (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  predicate_type TEXT NOT NULL CHECK (predicate_type IN ('item_ownership','character_liveness','alias_disambiguation','arc_payoff_gate','curriculum_prerequisite','custom_lexical')),
  severity TEXT NOT NULL CHECK (severity IN ('BLOCKING','REVIEW','ADVISORY')),
  description TEXT NOT NULL,
  config_json TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS arcs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  introduced_at INTEGER NOT NULL,
  last_touched INTEGER NOT NULL,
  payoff_unlock_at INTEGER NOT NULL,
  phase TEXT NOT NULL,
  status TEXT NOT NULL,
  forbidden_terms TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS validation_reports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  draft_id TEXT NOT NULL REFERENCES draft_versions(id) ON DELETE CASCADE,
  draft_hash TEXT NOT NULL,
  snapshot_revision INTEGER NOT NULL,
  rule_set_hash TEXT NOT NULL,
  overall_status TEXT NOT NULL CHECK (overall_status IN ('PASS','FAIL','UNKNOWN','ERROR')),
  summary TEXT NOT NULL,
  coverage_gaps_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES validation_reports(id) ON DELETE CASCADE,
  rule_id TEXT REFERENCES rules(id),
  rule_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PASS','FAIL','UNKNOWN','ERROR','NOT_APPLICABLE')),
  severity TEXT NOT NULL CHECK (severity IN ('BLOCKING','REVIEW','ADVISORY')),
  entity_id TEXT,
  message TEXT NOT NULL,
  evidence_locator TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS change_sets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id TEXT REFERENCES chapters(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('chapter_accept','amendment')),
  draft_id TEXT REFERENCES draft_versions(id),
  draft_hash TEXT,
  report_id TEXT REFERENCES validation_reports(id),
  base_revision INTEGER NOT NULL,
  proposal_json TEXT NOT NULL DEFAULT '{}',
  change_set_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('staged','approved','committed','invalidated','withdrawn')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  change_set_id TEXT NOT NULL REFERENCES change_sets(id) ON DELETE CASCADE,
  change_set_hash TEXT NOT NULL,
  report_id TEXT REFERENCES validation_reports(id),
  base_revision INTEGER NOT NULL,
  approver_id TEXT NOT NULL REFERENCES users(id),
  approver_role TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED','REJECTED')),
  rationale TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS canonical_commits (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  change_set_id TEXT REFERENCES change_sets(id),
  change_set_hash TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  summary TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  UNIQUE (project_id, revision),
  UNIQUE (project_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS domain_events (
  event_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  event_index INTEGER NOT NULL,
  type TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  payload_json TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  UNIQUE (project_id, revision, event_index),
  FOREIGN KEY (project_id, revision) REFERENCES canonical_commits(project_id, revision)
);

CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  event_id TEXT NOT NULL REFERENCES domain_events(event_id),
  destination TEXT NOT NULL CHECK (destination IN ('graph_view','search_index','document_view')),
  status TEXT NOT NULL CHECK (status IN ('pending','delivered','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  delivered_at TEXT,
  UNIQUE (event_id, destination)
);

CREATE TABLE IF NOT EXISTS consumer_checkpoints (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  destination TEXT NOT NULL CHECK (destination IN ('graph_view','search_index','document_view')),
  applied_revision INTEGER NOT NULL DEFAULT 0,
  generation INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, destination)
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  base_draft_id TEXT REFERENCES draft_versions(id),
  result_draft_id TEXT REFERENCES draft_versions(id),
  report_id TEXT REFERENCES validation_reports(id),
  snapshot_revision INTEGER NOT NULL,
  provider TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'consistent',
  prompt TEXT NOT NULL DEFAULT '',
  scene_plan_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL,
  stage TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  reserved_micros INTEGER NOT NULL DEFAULT 0,
  actual_micros INTEGER NOT NULL DEFAULT 0,
  cancel_requested INTEGER NOT NULL DEFAULT 0,
  actor_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS run_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE (run_id, seq)
);

CREATE TABLE IF NOT EXISTS usage_entries (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES runs(id) ON DELETE SET NULL,
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('reservation','settlement','release')),
  provider TEXT NOT NULL,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  amount_micros INTEGER NOT NULL,
  external_reference TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (run_id, entry_kind, external_reference)
);

CREATE TABLE IF NOT EXISTS audit_records (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  actor_id TEXT,
  action TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS curriculum_nodes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  grade_band TEXT NOT NULL DEFAULT 'Grade 3',
  status TEXT NOT NULL CHECK (status IN ('ready','in_progress','locked')),
  lesson_body TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS curriculum_edges (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  from_node_id TEXT NOT NULL REFERENCES curriculum_nodes(id) ON DELETE CASCADE,
  to_node_id TEXT NOT NULL REFERENCES curriculum_nodes(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, from_node_id, to_node_id)
);

CREATE TABLE IF NOT EXISTS curriculum_assessments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL REFERENCES curriculum_nodes(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  expression TEXT NOT NULL DEFAULT '',
  answer_key TEXT NOT NULL,
  distractors_json TEXT NOT NULL DEFAULT '[]',
  a11y_alt TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT
);

CREATE VIRTUAL TABLE IF NOT EXISTS search_docs USING fts5(
  doc_id UNINDEXED,
  project_id UNINDEXED,
  doc_type UNINDEXED,
  title,
  locator UNINDEXED,
  body,
  recorded_revision UNINDEXED
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_undo_user_time ON action_undo_log(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_beats_chapter_seq ON chapter_beats(project_id, chapter_id, seq);
CREATE INDEX IF NOT EXISTS idx_entities_proj ON entities(project_id, kind);
CREATE INDEX IF NOT EXISTS idx_facts_proj_subj ON fact_history(project_id, subject_id, predicate, valid_from);
CREATE INDEX IF NOT EXISTS idx_reports_proj_time ON validation_reports(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_draft ON validation_reports(draft_id);
CREATE INDEX IF NOT EXISTS idx_findings_report ON findings(report_id);
CREATE INDEX IF NOT EXISTS idx_changesets_proj_status ON change_sets(project_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_runs_proj_time ON runs(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_proj_time ON usage_entries(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_proj_time ON audit_records(project_id, created_at DESC);
`;

const SAGA_SCHEMA = `
CREATE TABLE IF NOT EXISTS saga_settings (
  project_id TEXT PRIMARY KEY,
  profile_key TEXT NOT NULL DEFAULT 'epic_novel',
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_volumes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  start_ch INTEGER NOT NULL DEFAULT 1,
  end_ch INTEGER NOT NULL DEFAULT 1,
  climax_ch INTEGER NOT NULL DEFAULT 0,
  goal TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_threads (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'foreshadow',
  title TEXT NOT NULL,
  setup_terms TEXT NOT NULL DEFAULT '',
  payoff_terms TEXT NOT NULL DEFAULT '',
  owner_name TEXT NOT NULL DEFAULT '',
  planted_at INTEGER NOT NULL DEFAULT 1,
  earliest_payoff INTEGER NOT NULL DEFAULT 0,
  due_by INTEGER NOT NULL DEFAULT 0,
  max_silence INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  resolved_at INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_ladders (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  tiers_json TEXT NOT NULL DEFAULT '[]',
  min_gap INTEGER NOT NULL DEFAULT 5,
  max_jump INTEGER NOT NULL DEFAULT 1,
  allow_regression INTEGER NOT NULL DEFAULT 0,
  detect_in_prose INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_progress (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  ladder_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  tier_index INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_secrets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  reveal_terms TEXT NOT NULL DEFAULT '',
  public_at INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_secret_holders (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  secret_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  learned_at INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_terms (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'name',
  canonical TEXT NOT NULL,
  variants TEXT NOT NULL DEFAULT '',
  first_allowed INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 0,
  window_ch INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saga_chapter_index (
  project_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  story_position INTEGER NOT NULL,
  draft_hash TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  sentence_count INTEGER NOT NULL DEFAULT 0,
  avg_sentence_len REAL NOT NULL DEFAULT 0,
  dialogue_ratio REAL NOT NULL DEFAULT 0,
  entity_ids_json TEXT NOT NULL DEFAULT '[]',
  thread_hits_json TEXT NOT NULL DEFAULT '{}',
  term_hits_json TEXT NOT NULL DEFAULT '{}',
  opening_sig TEXT NOT NULL DEFAULT '',
  tension INTEGER NOT NULL DEFAULT 5,
  indexed_at TEXT NOT NULL,
  PRIMARY KEY (project_id, chapter_id)
);
CREATE INDEX IF NOT EXISTS idx_saga_threads_proj ON saga_threads(project_id, status);
CREATE INDEX IF NOT EXISTS idx_saga_progress_ent ON saga_progress(project_id, entity_id, ladder_id, chapter);
CREATE INDEX IF NOT EXISTS idx_saga_holders ON saga_secret_holders(project_id, secret_id);
CREATE INDEX IF NOT EXISTS idx_saga_terms_proj ON saga_terms(project_id, category);
CREATE INDEX IF NOT EXISTS idx_saga_index_pos ON saga_chapter_index(project_id, story_position);
CREATE TABLE IF NOT EXISTS project_ontology (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  category_hint TEXT NOT NULL DEFAULT 'Item',
  tracked_fields_json TEXT NOT NULL DEFAULT '[]',
  valid_states_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_proj_ontology ON project_ontology(project_id);
CREATE TABLE IF NOT EXISTS entity_relations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  from_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  to_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL DEFAULT 'ally',
  trust_score INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  valid_from INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ent_rel_proj ON entity_relations(project_id, from_entity_id);
CREATE TABLE IF NOT EXISTS arc_chronicles (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('arc','volume')),
  start_chapter INTEGER NOT NULL,
  end_chapter INTEGER NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  key_shifts_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, tier, start_chapter, end_chapter)
);
CREATE TABLE IF NOT EXISTS user_ai_keys (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL,
  api_key_enc TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, provider_id)
);
`;

function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  // Safe migration for existing databases
  try { db.exec("ALTER TABLE runs ADD COLUMN prompt TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE runs ADD COLUMN scene_plan_json TEXT NOT NULL DEFAULT '{}'"); } catch { }
  try { db.exec("ALTER TABLE chapters ADD COLUMN time_of_day TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE chapters ADD COLUMN target_tension INTEGER NOT NULL DEFAULT 5"); } catch { }
  try { db.exec("ALTER TABLE chapters ADD COLUMN target_words INTEGER NOT NULL DEFAULT 0"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN font_style TEXT NOT NULL DEFAULT 'literary'"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN sheet_style TEXT NOT NULL DEFAULT 'vellum'"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN cadence TEXT NOT NULL DEFAULT 'measured_literary'"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN dialogue_mode TEXT NOT NULL DEFAULT 'razor_subtext'"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN conflict_engine TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN world_cost_rule TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN thematic_question TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN sensory_palette TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN ending_horizon TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE project_blueprints ADD COLUMN default_draft_params_json TEXT NOT NULL DEFAULT '{}'"); } catch { }
  try { db.exec("ALTER TABLE chapter_beats ADD COLUMN beat_role TEXT NOT NULL DEFAULT 'complication'"); } catch { }
  try { db.exec("ALTER TABLE chapter_beats ADD COLUMN causality TEXT NOT NULL DEFAULT 'THEREFORE'"); } catch { }
  try { db.exec("ALTER TABLE chapter_beats ADD COLUMN polarity_shift TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE chapter_beats ADD COLUMN pov_goal TEXT NOT NULL DEFAULT ''"); } catch { }
  try { db.exec("ALTER TABLE chapter_beats ADD COLUMN obstacle TEXT NOT NULL DEFAULT ''"); } catch { }
  try {
    const tbl = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'studio_ai_keys'").get();
    if (tbl && tbl.sql && (!tbl.sql.includes('local_llama') || !tbl.sql.includes('remote_llama'))) {
      db.exec(`
        ALTER TABLE studio_ai_keys RENAME TO studio_ai_keys_old;
        CREATE TABLE studio_ai_keys (
          provider_id TEXT PRIMARY KEY CHECK (provider_id IN ('local_llama','remote_llama','groq','cerebras','gemini','openrouter','openai')),
          api_key TEXT NOT NULL DEFAULT '',
          model TEXT NOT NULL DEFAULT '',
          enabled INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );
        INSERT INTO studio_ai_keys (provider_id, api_key, model, enabled, updated_at)
          SELECT provider_id, api_key, model, 1, updated_at FROM studio_ai_keys_old;
        DROP TABLE studio_ai_keys_old;
      `);
    }
    db.exec("UPDATE studio_ai_keys SET model = 'gemini-3.8-flash' WHERE provider_id = 'gemini' AND model = 'gemini-2.5-flash'");
  } catch { }

  // Grand Lore Bible & Multi-Genre Arena idempotent schema migrations for live SQLite databases
  const safeAlters = [
    "ALTER TABLE chapters ADD COLUMN prev_summary TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE chapters ADD COLUMN synopsis TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE chapters ADD COLUMN plot_movement TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE chapters ADD COLUMN chapter_summary TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE project_blueprints ADD COLUMN arena_key TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE project_blueprints ADD COLUMN raw_lore_text TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE project_blueprints ADD COLUMN unit_label TEXT NOT NULL DEFAULT 'Chapter'",
    "ALTER TABLE project_blueprints ADD COLUMN index_label TEXT NOT NULL DEFAULT 'Reference Index'",
    "ALTER TABLE project_blueprints ADD COLUMN custom_categories_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE project_blueprints ADD COLUMN courseware_meta_json TEXT NOT NULL DEFAULT '{}'",
    "ALTER TABLE entities ADD COLUMN subtype TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE entities ADD COLUMN importance TEXT NOT NULL DEFAULT 'supporting'",
    "ALTER TABLE entities ADD COLUMN biology TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE entities ADD COLUMN first_impression TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE entities ADD COLUMN voice_notes TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE entities ADD COLUMN attributes_json TEXT NOT NULL DEFAULT '{}'"
  ];
  for (const sql of safeAlters) {
    try { db.exec(sql); } catch { }
  }
  try {
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_chapter_roster_ch ON chapter_roster(project_id, chapter_id);
      CREATE INDEX IF NOT EXISTS idx_planned_events_ch ON chapter_planned_events(project_id, chapter_id, seq);
    `);
  } catch { }

  // Saga Engine (long-horizon continuity ledgers). No FKs on purpose: ledgers are keyed by
  // story position so they survive chapter rewrites/renumbering, and are wiped explicitly.
  db.exec(SAGA_SCHEMA);

  return db;
}

function transaction(db, fn) {
  const depth = db._txDepth || 0;
  if (depth > 0) {
    const sp = `sp_${depth}`;
    db._txDepth = depth + 1;
    db.exec(`SAVEPOINT ${sp}`);
    try {
      const result = fn();
      db.exec(`RELEASE SAVEPOINT ${sp}`);
      return result;
    } catch (err) {
      try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); db.exec(`RELEASE SAVEPOINT ${sp}`); } catch { }
      throw err;
    } finally {
      db._txDepth = depth;
    }
  }
  db._txDepth = 1;
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { }
    throw err;
  } finally {
    db._txDepth = 0;
  }
}

/** Optional fixture seeder — used ONLY by automated tests or explicit `--seed-demo`. */
function seedTestFixtures(db) {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM projects').get();
  if (existing.n > 0) return;

  const PROSE_101 = normalizeText('Rain crossed the salt flats. Mara kept one hand on the Heavenly Sword.');
  const PROSE_102 = normalizeText('The blade broke at its center, and the light went out of it.');
  const PROSE_103 = normalizeText('At her belt, the empty scabbard struck the stone.\n\n"We cannot go north," said Elder Lin of Fire.');

  transaction(db, () => {
    const t = now();
    const users = [
      ['usr_owner', 'owner@test.local', 'Owner User', 'OU', 'Owner', 'testpass123'],
      ['usr_reviewer', 'reviewer@test.local', 'Reviewer User', 'RU', 'Reviewer', 'testpass123'],
      ['usr_editor', 'editor@test.local', 'Editor User', 'EU', 'Editor', 'testpass123'],
      ['usr_reader', 'reader@test.local', 'Reader User', 'RD', 'Reader', 'testpass123']
    ];
    const insUser = db.prepare('INSERT INTO users (id,email,name,initials,password_hash,default_role,created_at) VALUES (?,?,?,?,?,?,?)');
    for (const [uid, email, name, init, role, pw] of users) {
      insUser.run(uid, email, name, init, hashPassword(pw), role, t);
    }

    const p1 = 'proj_test_novel';
    const p2 = 'proj_test_curriculum';
    db.prepare('INSERT INTO projects (id,title,subtitle,domain,canonical_revision,budget_limit_micros,approval_policy,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(p1, 'Test Novel', 'Test Series', 'narrative', 10, 12000000, 'owner_or_reviewer', t);
    db.prepare('INSERT INTO projects (id,title,subtitle,domain,canonical_revision,budget_limit_micros,approval_policy,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(p2, 'Test Curriculum', 'Grade 3 Math', 'curriculum', 1, 8000000, 'owner_or_reviewer', t);

    const insMem = db.prepare('INSERT INTO memberships (project_id,user_id,role) VALUES (?,?,?)');
    for (const pid of [p1, p2]) for (const [uid, , , , role] of users) insMem.run(pid, uid, role);

    const insCh = db.prepare('INSERT INTO chapters (id,project_id,story_position,title,book_label,pov,location,status,accepted_draft_id) VALUES (?,?,?,?,?,?,?,?,?)');
    const insDraft = db.prepare('INSERT INTO draft_versions (id,project_id,chapter_id,version,content,content_hash,base_revision,author_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
    insCh.run('ch_101', p1, 101, 'The crossing', 'Book I', 'Mara', 'Ferry', 'committed', 'dr_101_1');
    insCh.run('ch_102', p1, 102, 'Ash beneath the gate', 'Book I', 'Mara', 'Gate', 'committed', 'dr_102_1');
    insCh.run('ch_103', p1, 103, 'The weight of absence', 'Book I', 'Mara', 'Bridge', 'draft', null);
    insDraft.run('dr_101_1', p1, 'ch_101', 1, PROSE_101, sha256(PROSE_101), 9, 'usr_owner', 'Canon', t);
    insDraft.run('dr_102_1', p1, 'ch_102', 1, PROSE_102, sha256(PROSE_102), 10, 'usr_owner', 'Canon', t);
    insDraft.run('dr_103_1', p1, 'ch_103', 1, PROSE_103, sha256(PROSE_103), 10, 'usr_owner', 'Draft', t);

    const insEnt = db.prepare('INSERT INTO entities (id,project_id,kind,canonical_name,summary,created_at) VALUES (?,?,?,?,?,?)');
    insEnt.run('ent_0012', p1, 'Character', 'Mara Venn', 'Protagonist', t);
    insEnt.run('item_0007', p1, 'Item', 'Heavenly Sword', 'Relic sword', t);
    insEnt.run('ent_0041', p1, 'Character', 'Elder Lin of Fire', 'Fire elder', t);
    insEnt.run('ent_0088', p1, 'Character', 'Elder Lin of Water', 'Water elder', t);

    const insAlias = db.prepare('INSERT INTO entity_aliases (id,project_id,entity_id,alias,ambiguous) VALUES (?,?,?,?,?)');
    insAlias.run('al_1', p1, 'ent_0041', 'Elder Lin', 1);
    insAlias.run('al_2', p1, 'ent_0088', 'Elder Lin', 1);

    db.prepare('INSERT INTO canonical_commits (id,project_id,revision,idempotency_key,request_hash,change_set_id,change_set_hash,actor_id,summary,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run('cmt_10', p1, 10, 'seed-10', sha256('seed-10'), null, sha256('seed-cs-10'), 'usr_owner', 'Baseline rev 10', t);
    db.prepare('INSERT INTO domain_events (event_id,project_id,revision,event_index,type,actor_id,payload_json,recorded_at) VALUES (?,?,?,?,?,?,?,?)')
      .run('evt_10_0', p1, 10, 0, 'ChapterAccepted', 'usr_owner', JSON.stringify({ chapter_id: 'ch_102' }), t);

    const insFact = db.prepare('INSERT INTO fact_history (id,project_id,subject_id,predicate,object_value,object_entity_id,valid_from,valid_to,recorded_from,recorded_to,source_locator,event_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    insFact.run('fact_1', p1, 'item_0007', 'status', 'intact', null, 1, 102, 1, null, 'Ch 1', 'evt_10_0');
    insFact.run('fact_2', p1, 'item_0007', 'status', 'destroyed', null, 102, null, 10, null, 'Ch 102', 'evt_10_0');

    const insRule = db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
    insRule.run('rule_ownership', p1, 'Item ownership & intact state', 'item_ownership', 'BLOCKING', 'Destroyed items cannot be used.', JSON.stringify({ action_verbs: ['draw', 'drew', 'wield', 'wielded'] }), 1, 1, t);
    insRule.run('rule_alias', p1, 'Ambiguous alias disambiguation', 'alias_disambiguation', 'REVIEW', 'Disambiguate shared aliases.', '{}', 1, 1, t);

    for (const dest of ['graph_view', 'search_index', 'document_view']) {
      db.prepare('INSERT INTO consumer_checkpoints (project_id,destination,applied_revision,generation,updated_at) VALUES (?,?,?,?,?)').run(p1, dest, 10, 1, t);
      db.prepare('INSERT INTO consumer_checkpoints (project_id,destination,applied_revision,generation,updated_at) VALUES (?,?,?,?,?)').run(p2, dest, 1, 1, t);
    }

    db.prepare('INSERT INTO canonical_commits (id,project_id,revision,idempotency_key,request_hash,change_set_id,change_set_hash,actor_id,summary,recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run('cmt_c1', p2, 1, 'seed-c1', sha256('seed-c1'), null, sha256('seed-c1'), 'usr_owner', 'Init curriculum', t);
    db.prepare('INSERT INTO domain_events (event_id,project_id,revision,event_index,type,actor_id,payload_json,recorded_at) VALUES (?,?,?,?,?,?,?,?)')
      .run('evt_c1', p2, 1, 0, 'ProjectCreated', 'usr_owner', '{}', t);
    db.prepare('INSERT INTO curriculum_nodes (id,project_id,seq,title,objective,grade_band,status,lesson_body) VALUES (?,?,?,?,?,?,?,?)').run('cn_01', p2, 1, 'Equal parts', 'Partition equal parts', 'Grade 3', 'ready', 'Lesson 1');
    db.prepare('INSERT INTO curriculum_nodes (id,project_id,seq,title,objective,grade_band,status,lesson_body) VALUES (?,?,?,?,?,?,?,?)').run('cn_02', p2, 2, 'Naming fractions', 'Read unit fractions', 'Grade 3', 'in_progress', 'Lesson 2');
    db.prepare('INSERT INTO curriculum_nodes (id,project_id,seq,title,objective,grade_band,status,lesson_body) VALUES (?,?,?,?,?,?,?,?)').run('cn_03', p2, 3, 'Adding fractions', 'Add like fractions', 'Grade 3', 'locked', 'Lesson 3');
    db.prepare('INSERT INTO curriculum_edges (project_id,from_node_id,to_node_id) VALUES (?,?,?)').run(p2, 'cn_01', 'cn_02');
    db.prepare('INSERT INTO curriculum_edges (project_id,from_node_id,to_node_id) VALUES (?,?,?)').run(p2, 'cn_02', 'cn_03');
  });
}

module.exports = { openDb, transaction, seedTestFixtures };
