'use strict';
const { id, now, HttpError } = require('./util');
const { transaction } = require('./db');
const { requirePermission } = require('./auth');

const MAX_UNDO_PER_USER = 25;

const SCOPE_REQUIRED_PERM = {
  draft: 'edit_draft',
  world: 'edit_draft',
  beats: 'edit_draft',
  meta: 'edit_draft',
  rules: 'manage_rules',
  arcs: 'edit_draft',
  sources: 'edit_draft',
  changesets: 'stage_changeset',
  curriculum: 'edit_draft',
  team: 'manage_team'
};

function pruneUndoLog(db, userId) {
  db.prepare(`
    DELETE FROM action_undo_log
    WHERE user_id = ? AND id NOT IN (
      SELECT id FROM action_undo_log WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?
    )
  `).run(userId, userId, MAX_UNDO_PER_USER);
}

function captureScopeSnapshot(db, scope, { userId, projectId, chapterId } = {}) {
  if (scope === 'user_tips') {
    return {
      tips: db.prepare('SELECT * FROM user_section_tips WHERE user_id = ?').all(userId)
    };
  }
  if (scope === 'ai_keys') {
    return {
      keys: db.prepare('SELECT * FROM studio_ai_keys').all()
    };
  }
  if (!projectId) return {};

  if (scope === 'draft') {
    const latest = chapterId
      ? db.prepare('SELECT * FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 1').get(chapterId)
      : null;
    const changeSets = chapterId
      ? db.prepare("SELECT * FROM change_sets WHERE project_id = ? AND chapter_id = ? AND kind = 'chapter_accept'").all(projectId, chapterId)
      : [];
    return { chapterId, prevMaxVersion: latest ? latest.version : 0, changeSets };
  }

  if (scope === 'world') {
    return {
      entities: db.prepare('SELECT * FROM entities WHERE project_id = ?').all(projectId),
      aliases: db.prepare('SELECT * FROM entity_aliases WHERE project_id = ?').all(projectId),
      facts: db.prepare('SELECT * FROM fact_history WHERE project_id = ?').all(projectId),
      roster: db.prepare('SELECT * FROM chapter_roster WHERE project_id = ?').all(projectId),
      plannedEvents: db.prepare('SELECT * FROM chapter_planned_events WHERE project_id = ?').all(projectId)
    };
  }

  if (scope === 'beats') {
    return {
      chapterId,
      beats: db.prepare('SELECT * FROM chapter_beats WHERE project_id = ? AND chapter_id = ? ORDER BY seq ASC').all(projectId, chapterId),
      roster: chapterId ? db.prepare('SELECT * FROM chapter_roster WHERE project_id = ? AND chapter_id = ?').all(projectId, chapterId) : [],
      plannedEvents: chapterId ? db.prepare('SELECT * FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ? ORDER BY seq ASC').all(projectId, chapterId) : []
    };
  }

  if (scope === 'meta') {
    return {
      project: db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId),
      blueprint: db.prepare('SELECT * FROM project_blueprints WHERE project_id = ?').get(projectId) || null,
      chapter: chapterId ? db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId) : null
    };
  }

  if (scope === 'rules') {
    return {
      rules: db.prepare('SELECT * FROM rules WHERE project_id = ?').all(projectId),
      ontology: db.prepare('SELECT * FROM project_ontology WHERE project_id = ?').all(projectId)
    };
  }

  if (scope === 'arcs') {
    return { arcs: db.prepare('SELECT * FROM arcs WHERE project_id = ?').all(projectId) };
  }

  if (scope === 'saga') {
    return {
      sagaSettings: db.prepare('SELECT * FROM saga_settings WHERE project_id = ?').all(projectId),
      sagaVolumes: db.prepare('SELECT * FROM saga_volumes WHERE project_id = ?').all(projectId),
      sagaThreads: db.prepare('SELECT * FROM saga_threads WHERE project_id = ?').all(projectId),
      sagaLadders: db.prepare('SELECT * FROM saga_ladders WHERE project_id = ?').all(projectId),
      sagaProgress: db.prepare('SELECT * FROM saga_progress WHERE project_id = ?').all(projectId),
      sagaSecrets: db.prepare('SELECT * FROM saga_secrets WHERE project_id = ?').all(projectId),
      sagaSecretHolders: db.prepare('SELECT * FROM saga_secret_holders WHERE project_id = ?').all(projectId),
      sagaTerms: db.prepare('SELECT * FROM saga_terms WHERE project_id = ?').all(projectId)
    };
  }

  if (scope === 'sources') {
    return {
      sources: db.prepare('SELECT * FROM sources WHERE project_id = ?').all(projectId),
      searchDocs: db.prepare("SELECT doc_id, project_id, doc_type, title, locator, body, recorded_revision FROM search_docs WHERE project_id = ? AND doc_type = 'source'").all(projectId)
    };
  }

  if (scope === 'changesets') {
    return {
      changeSets: db.prepare('SELECT * FROM change_sets WHERE project_id = ?').all(projectId),
      approvals: db.prepare('SELECT * FROM approvals WHERE project_id = ?').all(projectId)
    };
  }

  if (scope === 'curriculum') {
    return {
      nodes: db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ?').all(projectId),
      edges: db.prepare('SELECT * FROM curriculum_edges WHERE project_id = ?').all(projectId),
      assessments: db.prepare('SELECT * FROM curriculum_assessments WHERE project_id = ?').all(projectId)
    };
  }

  if (scope === 'team') {
    return {
      memberships: db.prepare('SELECT * FROM memberships WHERE project_id = ?').all(projectId)
    };
  }

  if (scope === 'full_project') {
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    if (!project) return { empty: true };
    return {
      project,
      memberships: db.prepare('SELECT * FROM memberships WHERE project_id = ?').all(projectId),
      blueprint: db.prepare('SELECT * FROM project_blueprints WHERE project_id = ?').get(projectId) || null,
      chapters: db.prepare('SELECT * FROM chapters WHERE project_id = ?').all(projectId),
      beats: db.prepare('SELECT * FROM chapter_beats WHERE project_id = ?').all(projectId),
      roster: db.prepare('SELECT * FROM chapter_roster WHERE project_id = ?').all(projectId),
      plannedEvents: db.prepare('SELECT * FROM chapter_planned_events WHERE project_id = ?').all(projectId),
      drafts: db.prepare('SELECT * FROM draft_versions WHERE project_id = ?').all(projectId),
      entities: db.prepare('SELECT * FROM entities WHERE project_id = ?').all(projectId),
      aliases: db.prepare('SELECT * FROM entity_aliases WHERE project_id = ?').all(projectId),
      facts: db.prepare('SELECT * FROM fact_history WHERE project_id = ?').all(projectId),
      sources: db.prepare('SELECT * FROM sources WHERE project_id = ?').all(projectId),
      rules: db.prepare('SELECT * FROM rules WHERE project_id = ?').all(projectId),
      arcs: db.prepare('SELECT * FROM arcs WHERE project_id = ?').all(projectId),
      sagaSettings: db.prepare('SELECT * FROM saga_settings WHERE project_id = ?').all(projectId),
      sagaVolumes: db.prepare('SELECT * FROM saga_volumes WHERE project_id = ?').all(projectId),
      sagaThreads: db.prepare('SELECT * FROM saga_threads WHERE project_id = ?').all(projectId),
      sagaLadders: db.prepare('SELECT * FROM saga_ladders WHERE project_id = ?').all(projectId),
      sagaProgress: db.prepare('SELECT * FROM saga_progress WHERE project_id = ?').all(projectId),
      sagaSecrets: db.prepare('SELECT * FROM saga_secrets WHERE project_id = ?').all(projectId),
      sagaSecretHolders: db.prepare('SELECT * FROM saga_secret_holders WHERE project_id = ?').all(projectId),
      sagaTerms: db.prepare('SELECT * FROM saga_terms WHERE project_id = ?').all(projectId),
      reports: db.prepare('SELECT * FROM validation_reports WHERE project_id = ?').all(projectId),
      findings: db.prepare('SELECT f.* FROM findings f JOIN validation_reports r ON r.id = f.report_id WHERE r.project_id = ?').all(projectId),
      changeSets: db.prepare('SELECT * FROM change_sets WHERE project_id = ?').all(projectId),
      approvals: db.prepare('SELECT * FROM approvals WHERE project_id = ?').all(projectId),
      commits: db.prepare('SELECT * FROM canonical_commits WHERE project_id = ? ORDER BY revision ASC').all(projectId),
      domainEvents: db.prepare('SELECT * FROM domain_events WHERE project_id = ? ORDER BY revision ASC, event_index ASC').all(projectId),
      outbox: db.prepare('SELECT * FROM outbox WHERE project_id = ?').all(projectId),
      checkpoints: db.prepare('SELECT * FROM consumer_checkpoints WHERE project_id = ?').all(projectId),
      curriculumNodes: db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ?').all(projectId),
      curriculumEdges: db.prepare('SELECT * FROM curriculum_edges WHERE project_id = ?').all(projectId),
      curriculumAssessments: db.prepare('SELECT * FROM curriculum_assessments WHERE project_id = ?').all(projectId),
      usageEntries: db.prepare('SELECT * FROM usage_entries WHERE project_id = ?').all(projectId),
      auditRecords: db.prepare('SELECT * FROM audit_records WHERE project_id = ?').all(projectId),
      searchDocs: db.prepare('SELECT doc_id, project_id, doc_type, title, locator, body, recorded_revision FROM search_docs WHERE project_id = ?').all(projectId)
    };
  }

  return {};
}

function persistSnapshot(db, { userId, projectId = null, scope, label, returnTo = '/' }, snapshot) {
  const uid = id('undo');
  db.prepare('INSERT INTO action_undo_log (id, user_id, project_id, scope, label, return_to, snapshot_json, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(uid, userId, projectId || null, scope, String(label || 'Recent change'), String(returnTo || '/'), JSON.stringify(snapshot), now());
  pruneUndoLog(db, userId);
  return uid;
}

function recordUndo(db, { userId, projectId = null, chapterId = null, scope, label, returnTo = '/' }) {
  if (!userId || !scope) return null;
  const snapshot = captureScopeSnapshot(db, scope, { userId, projectId, chapterId });
  return persistSnapshot(db, { userId, projectId, scope, label, returnTo }, snapshot);
}

/**
 * Captures the undo snapshot in memory before `fn()`, runs `fn()`, and ONLY writes
 * the undo log row if `fn()` succeeds (and `shouldRecord(result)` is not false).
 */
function withUndo(db, { userId, projectId = null, chapterId = null, scope, label, returnTo = '/', shouldRecord = null }, fn) {
  const snapshot = (userId && scope) ? captureScopeSnapshot(db, scope, { userId, projectId, chapterId }) : null;
  const result = fn();
  if (!snapshot || (typeof shouldRecord === 'function' && !shouldRecord(result))) {
    return { result, undoId: null };
  }
  const resolvedLabel = typeof label === 'function' ? label(result) : label;
  const resolvedReturn = typeof returnTo === 'function' ? returnTo(result) : returnTo;
  const undoId = persistSnapshot(db, { userId, projectId, scope, label: resolvedLabel, returnTo: resolvedReturn }, snapshot);
  return { result, undoId };
}

function getLatestUndo(db, userId, projectId = null) {
  if (!userId) return null;
  if (projectId) {
    const scoped = db.prepare('SELECT id, project_id, scope, label, return_to, created_at FROM action_undo_log WHERE user_id = ? AND (project_id = ? OR project_id IS NULL) ORDER BY created_at DESC, rowid DESC LIMIT 1').get(userId, projectId);
    if (scoped) return scoped;
  }
  return db.prepare('SELECT id, project_id, scope, label, return_to, created_at FROM action_undo_log WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(userId) || null;
}

function insertRows(db, tableName, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return;
  const cols = Object.keys(rows[0]);
  const placeholders = cols.map(() => '?').join(',');
  const stmt = db.prepare(`INSERT OR REPLACE INTO ${tableName} (${cols.join(',')}) VALUES (${placeholders})`);
  for (const r of rows) {
    stmt.run(...cols.map(c => r[c]));
  }
}

function executeUndo(db, user, { undoId = '', projectId = '' } = {}) {
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in first.');
  const entry = undoId
    ? db.prepare('SELECT * FROM action_undo_log WHERE id = ? AND user_id = ?').get(undoId, user.id)
    : (projectId
        ? db.prepare('SELECT * FROM action_undo_log WHERE user_id = ? AND (project_id = ? OR project_id IS NULL) ORDER BY created_at DESC, rowid DESC LIMIT 1').get(user.id, projectId)
        : db.prepare('SELECT * FROM action_undo_log WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(user.id));

  if (!entry) throw new HttpError(404, 'NOTHING_TO_UNDO', 'No recent action to undo.');
  const snap = JSON.parse(entry.snapshot_json || '{}');
  const pid = entry.project_id;
  const scope = entry.scope;

  if (scope === 'ai_keys') {
    const ownerRow = db.prepare("SELECT 1 FROM memberships WHERE user_id = ? AND role = 'Owner' LIMIT 1").get(user.id);
    if (user.default_role !== 'Owner' && !ownerRow) {
      throw new HttpError(403, 'FORBIDDEN', 'Only workspace Owners can modify AI provider keys.');
    }
  } else if (pid) {
    const existingProject = db.prepare('SELECT id FROM projects WHERE id = ?').get(pid);
    if (existingProject) {
      const perm = SCOPE_REQUIRED_PERM[scope] || 'edit_draft';
      if (scope === 'meta' && snap.project && (snap.project.title !== existingProject.title)) {
        requirePermission(db, pid, user, 'read');
      } else if (scope === 'full_project') {
        requirePermission(db, pid, user, 'edit_draft');
      } else {
        requirePermission(db, pid, user, perm);
      }
    }
  }

  transaction(db, () => {
    if (scope === 'user_tips') {
      db.prepare('DELETE FROM user_section_tips WHERE user_id = ?').run(user.id);
      insertRows(db, 'user_section_tips', snap.tips);
    } else if (scope === 'ai_keys') {
      db.prepare('DELETE FROM studio_ai_keys').run();
      insertRows(db, 'studio_ai_keys', snap.keys);
    } else if (scope === 'draft' && pid && snap.chapterId) {
      const capVer = Math.max(1, snap.prevMaxVersion || 1);
      const newerIds = db.prepare(`
        SELECT id FROM draft_versions
        WHERE project_id = ? AND chapter_id = ? AND version > ?
          AND id NOT IN (SELECT COALESCE(accepted_draft_id, '') FROM chapters WHERE id = ?)
          AND id NOT IN (SELECT COALESCE(draft_id, '') FROM change_sets WHERE project_id = ? AND status = 'committed')
      `).all(pid, snap.chapterId, capVer, snap.chapterId, pid).map(r => r.id);
      for (const did of newerIds) {
        db.prepare('UPDATE runs SET base_draft_id = NULL WHERE base_draft_id = ?').run(did);
        db.prepare('UPDATE runs SET result_draft_id = NULL, report_id = NULL WHERE result_draft_id = ?').run(did);
        db.prepare("DELETE FROM approvals WHERE project_id = ? AND (change_set_id IN (SELECT id FROM change_sets WHERE draft_id = ? AND status != 'committed') OR report_id IN (SELECT id FROM validation_reports WHERE draft_id = ?))").run(pid, did, did);
        db.prepare("DELETE FROM change_sets WHERE project_id = ? AND draft_id = ? AND status != 'committed'").run(pid, did);
        db.prepare('DELETE FROM findings WHERE report_id IN (SELECT id FROM validation_reports WHERE draft_id = ?)').run(did);
        db.prepare('DELETE FROM validation_reports WHERE draft_id = ?').run(did);
        db.prepare('DELETE FROM draft_versions WHERE id = ?').run(did);
      }
      if (Array.isArray(snap.changeSets)) {
        const upd = db.prepare('UPDATE change_sets SET status = ? WHERE id = ? AND project_id = ? AND status != ?');
        for (const cs of snap.changeSets) upd.run(cs.status, cs.id, pid, 'committed');
      }
    } else if (scope === 'world' && pid) {
      db.prepare('DELETE FROM chapter_roster WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM chapter_planned_events WHERE project_id = ?').run(pid);
      db.prepare('UPDATE fact_history SET object_entity_id = NULL WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM fact_history WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM entity_aliases WHERE project_id = ?').run(pid);
      db.prepare('UPDATE findings SET entity_id = NULL WHERE report_id IN (SELECT id FROM validation_reports WHERE project_id = ?)').run(pid);
      db.prepare('DELETE FROM entities WHERE project_id = ?').run(pid);
      insertRows(db, 'entities', snap.entities);
      insertRows(db, 'entity_aliases', snap.aliases);
      insertRows(db, 'fact_history', snap.facts);
      if (snap.roster) insertRows(db, 'chapter_roster', snap.roster);
      if (snap.plannedEvents) insertRows(db, 'chapter_planned_events', snap.plannedEvents);
    } else if (scope === 'beats' && pid && snap.chapterId) {
      db.prepare('DELETE FROM chapter_beats WHERE project_id = ? AND chapter_id = ?').run(pid, snap.chapterId);
      insertRows(db, 'chapter_beats', snap.beats);
      if (Array.isArray(snap.roster)) {
        db.prepare('DELETE FROM chapter_roster WHERE project_id = ? AND chapter_id = ?').run(pid, snap.chapterId);
        insertRows(db, 'chapter_roster', snap.roster);
      }
      if (Array.isArray(snap.plannedEvents)) {
        db.prepare('DELETE FROM chapter_planned_events WHERE project_id = ? AND chapter_id = ?').run(pid, snap.chapterId);
        insertRows(db, 'chapter_planned_events', snap.plannedEvents);
      }
    } else if (scope === 'meta' && pid) {
      if (snap.project) {
        db.prepare('UPDATE projects SET title = ?, subtitle = ?, budget_limit_micros = ? WHERE id = ?')
          .run(snap.project.title, snap.project.subtitle, snap.project.budget_limit_micros, pid);
      }
      db.prepare('DELETE FROM project_blueprints WHERE project_id = ?').run(pid);
      if (snap.blueprint) insertRows(db, 'project_blueprints', [snap.blueprint]);
      if (snap.chapter) {
        db.prepare('UPDATE chapters SET title = ?, pov = ?, location = ?, time_of_day = ?, prev_summary = ?, synopsis = ?, plot_movement = ?, chapter_summary = ?, target_tension = ?, target_words = ? WHERE id = ? AND project_id = ?')
          .run(snap.chapter.title, snap.chapter.pov, snap.chapter.location, snap.chapter.time_of_day || '', snap.chapter.prev_summary || '', snap.chapter.synopsis || '', snap.chapter.plot_movement || '', snap.chapter.chapter_summary || '', snap.chapter.target_tension || 5, snap.chapter.target_words || 0, snap.chapter.id, pid);
      }
    } else if (scope === 'rules' && pid) {
      db.prepare('UPDATE findings SET rule_id = NULL WHERE report_id IN (SELECT id FROM validation_reports WHERE project_id = ?)').run(pid);
      db.prepare('DELETE FROM rules WHERE project_id = ?').run(pid);
      insertRows(db, 'rules', snap.rules);
      if (Array.isArray(snap.ontology)) {
        db.prepare('DELETE FROM project_ontology WHERE project_id = ?').run(pid);
        insertRows(db, 'project_ontology', snap.ontology);
      }
    } else if (scope === 'arcs' && pid) {
      db.prepare('DELETE FROM arcs WHERE project_id = ?').run(pid);
      insertRows(db, 'arcs', snap.arcs);
    } else if (scope === 'saga' && pid) {
      db.prepare('DELETE FROM saga_secret_holders WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_secrets WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_progress WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_ladders WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_threads WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_terms WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_volumes WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_settings WHERE project_id = ?').run(pid);
      insertRows(db, 'saga_settings', snap.sagaSettings);
      insertRows(db, 'saga_volumes', snap.sagaVolumes);
      insertRows(db, 'saga_threads', snap.sagaThreads);
      insertRows(db, 'saga_ladders', snap.sagaLadders);
      insertRows(db, 'saga_progress', snap.sagaProgress);
      insertRows(db, 'saga_secrets', snap.sagaSecrets);
      insertRows(db, 'saga_secret_holders', snap.sagaSecretHolders);
      insertRows(db, 'saga_terms', snap.sagaTerms);
    } else if (scope === 'sources' && pid) {
      db.prepare('DELETE FROM sources WHERE project_id = ?').run(pid);
      db.prepare("DELETE FROM search_docs WHERE project_id = ? AND doc_type = 'source'").run(pid);
      insertRows(db, 'sources', snap.sources);
      insertRows(db, 'search_docs', snap.searchDocs);
    } else if (scope === 'changesets' && pid) {
      db.prepare("DELETE FROM approvals WHERE project_id = ? AND change_set_id IN (SELECT id FROM change_sets WHERE project_id = ? AND status != 'committed')").run(pid, pid);
      db.prepare("DELETE FROM change_sets WHERE project_id = ? AND status != 'committed'").run(pid);
      const nonCommitted = (snap.changeSets || []).filter(c => c.status !== 'committed');
      insertRows(db, 'change_sets', nonCommitted);
      const validIds = new Set(nonCommitted.map(c => c.id));
      insertRows(db, 'approvals', (snap.approvals || []).filter(a => validIds.has(a.change_set_id)));
    } else if (scope === 'curriculum' && pid) {
      db.prepare('DELETE FROM curriculum_assessments WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM curriculum_edges WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM curriculum_nodes WHERE project_id = ?').run(pid);
      insertRows(db, 'curriculum_nodes', snap.nodes);
      insertRows(db, 'curriculum_edges', snap.edges);
      insertRows(db, 'curriculum_assessments', snap.assessments);
    } else if (scope === 'team' && pid) {
      db.prepare('DELETE FROM memberships WHERE project_id = ?').run(pid);
      insertRows(db, 'memberships', snap.memberships);
    } else if (scope === 'full_project' && pid && snap.project) {
      db.prepare('DELETE FROM search_docs WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM outbox WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM run_events WHERE run_id IN (SELECT id FROM runs WHERE project_id = ?)').run(pid);
      db.prepare('DELETE FROM usage_entries WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM runs WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM approvals WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM domain_events WHERE project_id = ?').run(pid);
      db.prepare('UPDATE canonical_commits SET change_set_id = NULL WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM canonical_commits WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM change_sets WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM findings WHERE report_id IN (SELECT id FROM validation_reports WHERE project_id = ?)').run(pid);
      db.prepare('DELETE FROM validation_reports WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM chapter_roster WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM chapter_planned_events WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM chapter_beats WHERE project_id = ?').run(pid);
      db.prepare('UPDATE chapters SET accepted_draft_id = NULL WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM draft_versions WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM chapters WHERE project_id = ?').run(pid);
      db.prepare('UPDATE fact_history SET object_entity_id = NULL WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM fact_history WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM entity_aliases WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM entities WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM sources WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM rules WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM arcs WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_chapter_index WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_secret_holders WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_secrets WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_progress WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_ladders WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_threads WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_terms WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_volumes WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM saga_settings WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM consumer_checkpoints WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM project_blueprints WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM curriculum_assessments WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM curriculum_edges WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM curriculum_nodes WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM audit_records WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM memberships WHERE project_id = ?').run(pid);
      db.prepare('DELETE FROM projects WHERE id = ?').run(pid);

      insertRows(db, 'projects', [snap.project]);
      insertRows(db, 'memberships', snap.memberships);
      if (snap.blueprint) insertRows(db, 'project_blueprints', [snap.blueprint]);
      const chaptersWithoutAccepted = (snap.chapters || []).map(c => ({ ...c, accepted_draft_id: null }));
      insertRows(db, 'chapters', chaptersWithoutAccepted);
      insertRows(db, 'draft_versions', snap.drafts);
      for (const c of snap.chapters || []) {
        if (c.accepted_draft_id) {
          db.prepare('UPDATE chapters SET accepted_draft_id = ? WHERE id = ?').run(c.accepted_draft_id, c.id);
        }
      }
      insertRows(db, 'chapter_beats', snap.beats);
      insertRows(db, 'entities', snap.entities);
      insertRows(db, 'entity_aliases', snap.aliases);
      insertRows(db, 'fact_history', snap.facts);
      if (snap.roster) insertRows(db, 'chapter_roster', snap.roster);
      if (snap.plannedEvents) insertRows(db, 'chapter_planned_events', snap.plannedEvents);
      insertRows(db, 'sources', snap.sources);
      insertRows(db, 'rules', snap.rules);
      insertRows(db, 'arcs', snap.arcs);
      if (snap.sagaSettings) insertRows(db, 'saga_settings', snap.sagaSettings);
      if (snap.sagaVolumes) insertRows(db, 'saga_volumes', snap.sagaVolumes);
      if (snap.sagaThreads) insertRows(db, 'saga_threads', snap.sagaThreads);
      if (snap.sagaLadders) insertRows(db, 'saga_ladders', snap.sagaLadders);
      if (snap.sagaProgress) insertRows(db, 'saga_progress', snap.sagaProgress);
      if (snap.sagaSecrets) insertRows(db, 'saga_secrets', snap.sagaSecrets);
      if (snap.sagaSecretHolders) insertRows(db, 'saga_secret_holders', snap.sagaSecretHolders);
      if (snap.sagaTerms) insertRows(db, 'saga_terms', snap.sagaTerms);
      insertRows(db, 'validation_reports', snap.reports);
      insertRows(db, 'findings', snap.findings);
      insertRows(db, 'change_sets', snap.changeSets);
      insertRows(db, 'approvals', snap.approvals);
      insertRows(db, 'canonical_commits', snap.commits);
      insertRows(db, 'domain_events', snap.domainEvents);
      insertRows(db, 'outbox', snap.outbox);
      insertRows(db, 'consumer_checkpoints', snap.checkpoints);
      insertRows(db, 'curriculum_nodes', snap.curriculumNodes);
      insertRows(db, 'curriculum_edges', snap.curriculumEdges);
      insertRows(db, 'curriculum_assessments', snap.curriculumAssessments);
      insertRows(db, 'usage_entries', (snap.usageEntries || []).map(u => ({ ...u, run_id: null })));
      insertRows(db, 'audit_records', snap.auditRecords);
      insertRows(db, 'search_docs', snap.searchDocs);
    }

    db.prepare('DELETE FROM action_undo_log WHERE id = ?').run(entry.id);
  });

  return { undone: entry.label, returnTo: entry.return_to || '/' };
}

module.exports = { recordUndo, withUndo, getLatestUndo, executeUndo };
