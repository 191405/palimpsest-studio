'use strict';
const { id, now, HttpError } = require('./util');
const { requirePermission } = require('./auth');

/**
 * PALIMPSEST Adaptive Evolutionary Continuity Engine
 * 1. Directed Character & Faction Relationship / Grudge Graph
 * 2. Roster-Scoped Fact Pruning (prevents context saturation at Ch 200-500)
 * 3. Tiered Hierarchical Memory (10-Chapter Arc Rollups + 50-Chapter Volume Chronicles)
 * 4. Post-Chapter Evolutionary Mechanic & Rule Proposer
 */

function listEntityRelations(db, projectId) {
  return db.prepare(`
    SELECT r.*,
      e1.canonical_name AS from_name, e1.kind AS from_kind,
      e2.canonical_name AS to_name, e2.kind AS to_kind
    FROM entity_relations r
    JOIN entities e1 ON e1.id = r.from_entity_id
    JOIN entities e2 ON e2.id = r.to_entity_id
    WHERE r.project_id = ?
    ORDER BY r.valid_from DESC, r.created_at DESC
  `).all(projectId);
}

function upsertEntityRelation(db, projectId, user, {
  fromEntityId,
  toEntityId,
  relationType = 'ally',
  trustScore = 0,
  notes = '',
  validFrom = 1
} = {}) {
  requirePermission(db, projectId, user, 'edit_draft');
  if (!fromEntityId || !toEntityId) {
    throw new HttpError(422, 'ENTITIES_REQUIRED', 'Both source and target entities are required.');
  }
  if (fromEntityId === toEntityId) {
    throw new HttpError(422, 'SELF_RELATION', 'An entity cannot have a relationship with itself.');
  }
  const e1 = db.prepare('SELECT id FROM entities WHERE id = ? AND project_id = ?').get(fromEntityId, projectId);
  const e2 = db.prepare('SELECT id FROM entities WHERE id = ? AND project_id = ?').get(toEntityId, projectId);
  if (!e1 || !e2) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'One or both entities were not found.');

  const cleanRel = String(relationType || 'ally').trim().slice(0, 48) || 'ally';
  const score = Math.max(-10, Math.min(10, Math.round(Number(trustScore) || 0)));
  const cleanNotes = String(notes || '').trim().slice(0, 320);
  const vFrom = Math.max(1, Math.round(Number(validFrom) || 1));

  const existing = db.prepare(
    'SELECT id FROM entity_relations WHERE project_id = ? AND from_entity_id = ? AND to_entity_id = ?'
  ).get(projectId, fromEntityId, toEntityId);

  if (existing) {
    db.prepare(`
      UPDATE entity_relations
      SET relation_type = ?, trust_score = ?, notes = ?, valid_from = ?
      WHERE id = ?
    `).run(cleanRel, score, cleanNotes, vFrom, existing.id);
    return listEntityRelations(db, projectId).find((r) => r.id === existing.id);
  }

  const rid = id('rel');
  db.prepare(`
    INSERT INTO entity_relations (id, project_id, from_entity_id, to_entity_id, relation_type, trust_score, notes, valid_from, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(rid, projectId, fromEntityId, toEntityId, cleanRel, score, cleanNotes, vFrom, now());
  return listEntityRelations(db, projectId).find((r) => r.id === rid);
}

function deleteEntityRelation(db, projectId, relId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  db.prepare('DELETE FROM entity_relations WHERE id = ? AND project_id = ?').run(relId, projectId);
  return { ok: true };
}

/**
 * Roster-Scoped Fact Pruning:
 * At Chapter 300-500, projects may hold 600+ facts. To prevent context saturation,
 * prioritize facts belonging to entities on the chapter roster, beats, or chapter brief,
 * plus critical irreversible states (dead, destroyed, exiled, sealed), capped cleanly.
 */
function pruneFactsForRoster(facts = [], chapterRoster = [], beats = [], chapter = null, maxFacts = 42) {
  if (!Array.isArray(facts) || facts.length <= maxFacts) return facts || [];

  const activeIds = new Set((chapterRoster || []).map((r) => r.entity_id).filter(Boolean));
  const mentionHaystack = [
    chapter?.title || '',
    chapter?.pov || '',
    chapter?.location || '',
    chapter?.synopsis || '',
    chapter?.prev_summary || '',
    ...(beats || []).map((b) => `${b.title || ''} ${b.characters_text || ''} ${b.items_text || ''} ${b.detail || ''}`)
  ].join(' ').toLowerCase();

  const criticalVals = new Set(['dead', 'destroyed', 'shattered', 'sealed', 'exiled', 'missing', 'severed', 'burned']);
  const primary = [];
  const critical = [];
  const background = [];

  for (const f of facts) {
    const subName = String(f.subject_name || '').toLowerCase();
    const isRostered = activeIds.has(f.subject_id) || (subName && mentionHaystack.includes(subName));
    if (isRostered) {
      primary.push(f);
    } else if (criticalVals.has(String(f.object_value || '').toLowerCase())) {
      critical.push(f);
    } else {
      background.push(f);
    }
  }

  return [...primary, ...critical, ...background].slice(0, maxFacts);
}

function listArcChronicles(db, projectId) {
  return db.prepare(`
    SELECT * FROM arc_chronicles
    WHERE project_id = ?
    ORDER BY CASE tier WHEN 'volume' THEN 0 ELSE 1 END, start_chapter ASC
  `).all(projectId);
}

/**
 * Compiles 10-Chapter Arc Chronicles & 50-Chapter Volume Chronicles deterministically
 * from chapter summaries, synopses, and plot movements so Chapter 480 remembers Chapter 12.
 */
function compileArcChronicles(db, projectId, user) {
  requirePermission(db, projectId, user, 'edit_draft');
  const chapters = db.prepare(`
    SELECT id, story_position, title, pov, location, synopsis, chapter_summary, plot_movement
    FROM chapters
    WHERE project_id = ?
    ORDER BY story_position ASC
  `).all(projectId);

  if (!chapters.length) return [];

  const upsert = db.prepare(`
    INSERT INTO arc_chronicles (id, project_id, tier, start_chapter, end_chapter, title, summary, key_shifts_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_id, tier, start_chapter, end_chapter) DO UPDATE SET
      title = excluded.title,
      summary = excluded.summary,
      key_shifts_json = excluded.key_shifts_json,
      updated_at = excluded.updated_at
  `);

  const buildWindow = (tier, size) => {
    const maxPos = chapters[chapters.length - 1].story_position;
    for (let start = 1; start <= maxPos; start += size) {
      const end = Math.min(maxPos, start + size - 1);
      const slice = chapters.filter((c) => c.story_position >= start && c.story_position <= end);
      if (!slice.length) continue;
      // Only create a volume chronicle once there are at least 11 chapters
      if (tier === 'volume' && chapters.length < 11) continue;

      const shifts = [];
      const parts = [];
      for (const ch of slice) {
        const core = (ch.chapter_summary || ch.synopsis || '').trim();
        const move = (ch.plot_movement || '').trim();
        if (move) shifts.push(`Ch ${ch.story_position}: ${move}`);
        if (core) {
          parts.push(`Ch ${ch.story_position} (${ch.title}): ${core.slice(0, 140)}`);
        } else {
          parts.push(`Ch ${ch.story_position}: ${ch.title}`);
        }
      }
      const label = tier === 'volume'
        ? `Volume Chronicle · Ch ${start}–${end}`
        : `Arc Chronicle · Ch ${start}–${end}`;
      const summary = parts.slice(0, tier === 'volume' ? 12 : 10).join(' | ').slice(0, 1200);
      upsert.run(
        id('chr'),
        projectId,
        tier,
        start,
        end,
        label,
        summary,
        JSON.stringify(shifts.slice(0, 12)),
        now()
      );
    }
  };

  buildWindow('arc', 10);
  buildWindow('volume', 50);
  return listArcChronicles(db, projectId);
}

/**
 * Post-Chapter Evolutionary Mechanic & Rule Proposer:
 * Scans a chapter draft for emergent cultivation/LN/WN/fiction mechanics
 * (lifespan costs, cooldowns, time dilation, vows/oaths, forbidden techniques,
 * meridian/bloodline limits, spatial-ring transfers) and proposes 1-click standing rules.
 */
function proposeEvolutionaryUpdates(db, projectId, chapterId) {
  const ch = chapterId
    ? db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chapterId, projectId)
    : db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position DESC LIMIT 1').get(projectId);
  if (!ch) return { chapter: null, proposedRules: [], proposedMutations: [] };

  const draft = db.prepare('SELECT content FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 1').get(ch.id);
  const prose = String(draft?.content || '').trim();
  if (!prose) return { chapter: ch, proposedRules: [], proposedMutations: [] };

  const existingRules = db.prepare('SELECT name, description FROM rules WHERE project_id = ?').all(projectId);
  const existingBlob = existingRules.map((r) => `${r.name} ${r.description}`.toLowerCase()).join(' ');
  const sentences = prose.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 18);

  const patterns = [
    {
      key: 'cost_law',
      re: /\b(costs?|drains?|consumes?|burns?|sacrifices?|halves?)\b.*\b(lifespan|vitality|qi|mana|blood|soul|meridian|memory|years?)\b/i,
      name: `Emergent Cost Law (Ch ${ch.story_position})`,
      severity: 'REVIEW',
      category: 'Technique / Power Cost'
    },
    {
      key: 'cooldown',
      re: /\b(cooldown|cannot be used again|once every|seals? (?:his|her|their) (?:qi|mana|power) for|recharges? after)\b/i,
      name: `Cooldown / Usage Limit (Ch ${ch.story_position})`,
      severity: 'REVIEW',
      category: 'Cooldown Constraint'
    },
    {
      key: 'time_dilation',
      re: /\b(\d+\s*(?:days?|hours?|years?)\s*(?:inside|within).*\d+\s*(?:days?|hours?|years?)\s*(?:outside|in the mortal)|time flows?\s+\d+\s*times)\b/i,
      name: `Realm Time-Dilation Law (Ch ${ch.story_position})`,
      severity: 'BLOCKING',
      category: 'Chronology & Realm Law'
    },
    {
      key: 'vow_contract',
      re: /\b(heavenly oath|soul contract|blood vow|swore (?:an oath|upon)|binding vow|dao heart oath)\b/i,
      name: `Binding Oath / Contract (Ch ${ch.story_position})`,
      severity: 'BLOCKING',
      category: 'Oath & Karma Ledger'
    },
    {
      key: 'forbidden_rule',
      re: /\b(strictly forbidden|never permitted|taboo|penalty of death|sect law forbids|no disciple may)\b/i,
      name: `Institutional / Sect Law (Ch ${ch.story_position})`,
      severity: 'REVIEW',
      category: 'Faction / Sect Law'
    }
  ];

  const proposedRules = [];
  const seenKeys = new Set();
  for (const sent of sentences) {
    for (const pat of patterns) {
      if (seenKeys.has(pat.key)) continue;
      if (pat.re.test(sent)) {
        const snippet = sent.slice(0, 220);
        if (!existingBlob.includes(snippet.toLowerCase().slice(0, 40))) {
          seenKeys.add(pat.key);
          proposedRules.push({
            id: `prop_${pat.key}_${ch.story_position}`,
            category: pat.category,
            name: pat.name,
            severity: pat.severity,
            description: snippet,
            source_chapter: ch.story_position
          });
        }
      }
    }
  }

  return {
    chapter: { id: ch.id, story_position: ch.story_position, title: ch.title },
    proposedRules
  };
}

module.exports = {
  listEntityRelations,
  upsertEntityRelation,
  deleteEntityRelation,
  pruneFactsForRoster,
  listArcChronicles,
  compileArcChronicles,
  proposeEvolutionaryUpdates
};
