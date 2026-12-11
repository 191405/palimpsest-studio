'use strict';
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

test('PALIMPSEST React SPA serving + full Narrative, Provenance & Curriculum /api/* lifecycle', async (t) => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false, spaMode: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  // 1. Root serves built React SPA HTML shell
  const rootRes = await fetch(`${base}/`);
  assert.equal(rootRes.status, 200);
  const rootHtml = await rootRes.text();
  assert.match(rootHtml, /<div id="root"><\/div>/);
  const assetMatch = rootHtml.match(/\/assets\/[^"']+\.js/);
  assert.ok(assetMatch, 'Expected built Vite JS bundle reference in index.html');
  const assetRes = await fetch(`${base}${assetMatch[0]}`);
  assert.equal(assetRes.status, 200);
  assert.match(assetRes.headers.get('content-type'), /javascript/);

  // 2. Register Owner via /api/auth/register & fetch /api/me
  const regRes = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Elena Vance', email: 'elena@studio.local', password: 'password123' })
  });
  assert.equal(regRes.status, 201);
  const cookie = regRes.headers.get('set-cookie').split(';')[0];

  const meRes = await fetch(`${base}/api/me`, { headers: { Cookie: cookie } });
  const me = await meRes.json();
  assert.equal(me.authenticated, true);
  assert.ok(me.csrf);
  assert.ok(me.ruleCatalog.lenses.length >= 10);
  assert.ok(me.ruleCatalog.rules.length >= 50);

  const jsonHeaders = { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': me.csrf };

  // 3. Create Narrative project with structured rules via /api/projects
  const projRes = await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: 'The Orbital Witness',
      subtitle: 'Book I',
      domain: 'narrative',
      budgetDollars: 15,
      firstRule: 'Depressurized hulls require intact EVA seals.',
      extraRules: [
        { name: 'Officer Clearance Cap', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'clearance', tier_order: 'Cadet, Ensign, Captain', trigger_verbs: 'override, scuttle', description: 'Only Captains can scuttle.' }
      ]
    })
  });
  assert.equal(projRes.status, 201);
  const { projectId } = await projRes.json();

  // 4. Write Studio save + live Chapter Radar scan + version word-diff
  const ms1 = await (await fetch(`${base}/api/p/${projectId}/manuscript`, { headers: { Cookie: cookie } })).json();
  assert.ok(ms1.chapter?.id);

  const save1 = await (await fetch(`${base}/api/p/${projectId}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id, content: 'Captain Mara checked the brass chronometer inside the observatory.', expected_version: ms1.draft.version })
  })).json();
  assert.equal(save1.ok, true);
  assert.equal(save1.draft.version, 2);
  assert.ok(save1.radar.characters.some((c) => /Mara/i.test(c.name)));

  const save2 = await (await fetch(`${base}/api/p/${projectId}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id, content: 'Captain Mara checked the cracked brass chronometer inside the observatory.', expected_version: 2 })
  })).json();
  assert.equal(save2.draft.version, 3);

  const diffRes = await (await fetch(`${base}/api/p/${projectId}/manuscript/diff?chapter=${ms1.chapter.id}&from=2&to=3`, { headers: { Cookie: cookie } })).json();
  assert.equal(diffRes.ok, true);
  assert.ok(diffRes.diff.some((seg) => seg.type === 'add' && seg.text.includes('cracked')));

  // 5. Drag-and-drop beat creation + atomic /beats/reorder
  const b1 = await (await fetch(`${base}/api/p/${projectId}/beats`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id, title: 'Opening Telemetry', target_tension: 4 })
  })).json();
  const b2 = await (await fetch(`${base}/api/p/${projectId}/beats`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id, title: 'Airlock Alarm', target_tension: 9 })
  })).json();
  const reord = await (await fetch(`${base}/api/p/${projectId}/beats/reorder`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id, order: [b2.beat.id, b1.beat.id] })
  })).json();
  assert.equal(reord.beats[0].id, b2.beat.id);
  assert.equal(reord.beats[0].seq, 1);

  // 5b. End-to-End 4-Pillar Blueprint + 4-Beat Auto-Suite + 6-Dimension Scene Loom
  const bpSave = await (await fetch(`${base}/api/p/${projectId}/blueprint`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      genre: 'Hard Orbital Mystery',
      cadence: 'clinical_forensic',
      dialogue_mode: 'razor_subtext',
      conflict_engine: 'Bridge command secrecy vs. physical telemetry logs',
      world_cost_rule: 'Every unsealed log purges backup oxygen reserves',
      thematic_question: 'Who owns the truth in deep orbit?',
      sensory_palette: 'amber HUD glare, rime on bulkheads',
      protected_motifs: 'brass chronometer, observatory'
    })
  })).json();
  assert.equal(bpSave.blueprint.cadence, 'clinical_forensic');
  assert.equal(bpSave.blueprint.conflict_engine, 'Bridge command secrecy vs. physical telemetry logs');

  const autoSuite = await (await fetch(`${base}/api/p/${projectId}/beats/auto-suite`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id, fast: true })
  })).json();
  assert.equal(autoSuite.ok, true);
  assert.equal(autoSuite.beats.length, 4);
  assert.equal(autoSuite.beats[0].causality, 'OPENING');
  assert.ok(autoSuite.beats.some((b) => b.causality === 'BUT'));

  const loomIdea = await (await fetch(`${base}/api/p/${projectId}/ai/ideate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ scope: 'scene_loom', context: { chapter_id: ms1.chapter.id, fast: true } })
  })).json();
  assert.ok(loomIdea.fields.arc_shape);
  assert.ok(loomIdea.fields.pov_objective);
  assert.ok(loomIdea.fields.subtext_engine);

  const consoleData = await (await fetch(`${base}/api/p/${projectId}/console?chapter=${ms1.chapter.id}`, { headers: { Cookie: cookie } })).json();
  assert.equal(consoleData.beats.length, 4);
  assert.ok(Array.isArray(consoleData.rules));

  // 5b. Studio v3.0 Unified Workbench + Granular Parameter Deck + Continue/Append AI Pass
  const spaWorkbenchHtml = await (await fetch(`${base}/p/${projectId}/workbench`, { headers: { Cookie: cookie } })).text();
  assert.match(spaWorkbenchHtml, /<div id="root"><\/div>/);

  const paramSaveRes = await (await fetch(`${base}/api/p/${projectId}/blueprint/draft-params`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      default_draft_params: {
        words_per_pass: 350,
        word_tolerance: 'strict_5',
        draft_scope: 'continue_cursor',
        apply_behavior: 'append_to_sheet',
        temperature: 0.35,
        pov_distance: 2,
        dialogue_pct: 30,
        paragraph_rhythm: 'balanced',
        subtext_level: 'razor_subtext',
        figurative_density: 'measured',
        hook_intensity: 8,
        context_depth: 'minimal_2k'
      }
    })
  })).json();
  assert.equal(paramSaveRes.ok, true);
  assert.match(paramSaveRes.blueprint.default_draft_params_json, /"words_per_pass":350/);

  const wbBefore = await (await fetch(`${base}/api/p/${projectId}/workbench?chapter=${ms1.chapter.id}`, { headers: { Cookie: cookie } })).json();
  assert.equal(wbBefore.beats.length, 4);
  assert.ok(wbBefore.draft.content.includes('Captain Mara'));

  const runStartRes = await (await fetch(`${base}/api/p/${projectId}/runs/start`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ms1.chapter.id,
      max_attempts: 2,
      prompt: 'Advance the bridge observation quietly.',
      scene_plan: {
        draft_params: {
          words_per_pass: 250,
          word_tolerance: 'balanced_15',
          draft_scope: 'continue_cursor',
          apply_behavior: 'append_to_sheet',
          temperature: 0.4,
          pov_distance: 2,
          dialogue_pct: 25
        }
      }
    })
  })).json();
  assert.equal(runStartRes.ok, true);

  let wbAfter = null;
  for (let attempt = 0; attempt < 25; attempt++) {
    await new Promise((r) => setTimeout(r, 80));
    wbAfter = await (await fetch(`${base}/api/p/${projectId}/workbench?chapter=${ms1.chapter.id}&run=${runStartRes.run.id}`, { headers: { Cookie: cookie } })).json();
    if (['STAGED', 'NEEDS_REVIEW', 'FAILED', 'CANCELED'].includes(wbAfter.latestRun?.status)) break;
  }
  assert.ok(wbAfter && ['STAGED', 'NEEDS_REVIEW'].includes(wbAfter.latestRun.status));
  // Because draft_scope='continue_cursor' & apply_behavior='append_to_sheet', original Captain Mara text must still be preserved at the start!
  assert.ok(wbAfter.draft.content.includes('Captain Mara'), 'Continue/Append pass must preserve existing manuscript prose');
  assert.ok(wbAfter.draft.content.length > wbBefore.draft.content.length, 'Continue/Append pass must grow the manuscript');

  // Restore clean draft before staging/committing below
  const saveClean = await (await fetch(`${base}/api/p/${projectId}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ms1.chapter.id,
      expected_version: wbAfter.draft.version,
      content: save2.draft.content,
      note: 'Restore clean draft for commit test'
    })
  })).json();
  assert.equal(saveClean.ok, true);

  // 6. Context Packet, Validate, Stage, Approve, Auto-Sync Canon Commit & Shadow Replay
  const ctxRes = await (await fetch(`${base}/api/p/${projectId}/context?chapter=${ms1.chapter.id}`, { headers: { Cookie: cookie } })).json();
  assert.ok(ctxRes.packet.manifestHash);
  assert.equal(ctxRes.packet.V, 1);
  assert.equal(ctxRes.packet.S, 1);
  assert.equal(ctxRes.packet.budget.totalLimit, 16384);
  assert.ok(ctxRes.packet.segments[0].name);

  // Verify deep-link GET /p/:pid/events serves React SPA shell (not legacy MPA)
  const spaEventsHtml = await (await fetch(`${base}/p/${projectId}/events`, { headers: { Cookie: cookie } })).text();
  assert.match(spaEventsHtml, /<div id="root"><\/div>/);

  const valRes = await (await fetch(`${base}/api/p/${projectId}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id })
  })).json();
  assert.equal(valRes.report.overall_status, 'PASS');

  const stageRes = await (await fetch(`${base}/api/p/${projectId}/changesets/stage`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ms1.chapter.id, draft_id: saveClean.draft.id, report_id: valRes.report.id, proposed_facts: [] })
  })).json();
  assert.equal(stageRes.ok, true);

  const appRes = await (await fetch(`${base}/api/p/${projectId}/changesets/${stageRes.changeSet.id}/approve`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ decision: 'APPROVED', rationale: 'Verified orbital continuity.' })
  })).json();
  assert.equal(appRes.ok, true);

  const comRes = await (await fetch(`${base}/api/p/${projectId}/commits`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ change_set_id: stageRes.changeSet.id, expected_revision: 1, idempotency_key: 'idem_test_1', auto_sync: true })
  })).json();
  assert.equal(comRes.ok, true);
  assert.equal(comRes.commit.revision, 2);
  assert.ok(comRes.syncResult);

  const replayRes = await (await fetch(`${base}/api/p/${projectId}/projections/replay`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ destination: 'search_index' })
  })).json();
  assert.equal(replayRes.ok, true);
  assert.equal(replayRes.applied_revision, 2);

  // 7. Walkthrough & System Guide endpoints
  const wtRes = await (await fetch(`${base}/api/walkthrough`, { headers: { Cookie: cookie } })).json();
  assert.equal(wtRes.total, 6);
  assert.ok(wtRes.completed >= 4);

  const guideRes = await (await fetch(`${base}/api/guide`, { headers: { Cookie: cookie } })).json();
  assert.ok(guideRes.stats.projects >= 1);

  // 8. Curriculum Workspace: Syllabus DAG Cycle Detection + Safe Math Assessment
  const currRes = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ title: 'Applied Calculus & Mechanics', domain: 'curriculum', budgetDollars: 10, firstRule: 'Every concept requires prerequisite mastery.' })
  })).json();
  const cpid = currRes.projectId;

  const n1 = await (await fetch(`${base}/api/p/${cpid}/syllabus/node`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ title: 'Limits & Continuity', objective: 'Evaluate one-sided limits.', grade_band: 'Grade 11' })
  })).json();
  const n2 = await (await fetch(`${base}/api/p/${cpid}/syllabus/node`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ title: 'Derivatives', objective: 'Differentiate polynomials.', grade_band: 'Grade 11' })
  })).json();

  const edgeOk = await fetch(`${base}/api/p/${cpid}/syllabus/edge`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ from_node_id: n1.node.id, to_node_id: n2.node.id })
  });
  assert.equal(edgeOk.status, 201);

  const edgeCycle = await fetch(`${base}/api/p/${cpid}/syllabus/edge`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ from_node_id: n2.node.id, to_node_id: n1.node.id })
  });
  assert.ok([409, 422].includes(edgeCycle.status), 'Expected cycle in Syllabus DAG to be rejected');

  const lessonSaveRes = await fetch(`${base}/api/p/${cpid}/lesson/${n1.node.id}/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ objective: 'Evaluate one-sided limits.', status: 'ready', lesson_body: 'Limits measure behavior near a point.' })
  });
  assert.equal(lessonSaveRes.status, 200);
  const lessonSaved = await lessonSaveRes.json();
  assert.equal(lessonSaved.node.status, 'ready');

  await fetch(`${base}/api/p/${cpid}/assessment/create`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ node_id: n1.node.id, prompt: 'Evaluate (15 * 4) / 2', expression: '(15 * 4) / 2', answer_key: '30', a11y_alt: 'Fifteen times four divided by two' })
  });
  const assRes = await (await fetch(`${base}/api/p/${cpid}/assessment`, { headers: { Cookie: cookie } })).json();
  const createdItem = assRes.items.find((x) => x.answer_key === '30');
  assert.ok(createdItem);
  assert.equal(createdItem.mathCheck.ok, true);
  assert.equal(createdItem.mathCheck.value, 30);

  const currPub = await (await fetch(`${base}/api/p/${cpid}/publish`, { headers: { Cookie: cookie } })).json();
  assert.equal(currPub.project.domain, 'curriculum');
  assert.ok(currPub.nodes.length >= 2);
  const currBookHtml = await (await fetch(`${base}/p/${cpid}/export/book.html`, { headers: { Cookie: cookie } })).text();
  assert.match(currBookHtml, /Limits &amp; Continuity|Limits & Continuity/);

  // 9. Intelligent AI Generative Assistants Across All Domains (Batch Ensemble, Chapter Slate, Source, Syllabus Suite, Safe-Math Assessment, Copilot & Continuity Auto-Repair)
  const packIdeate = await (await fetch(`${base}/api/p/${projectId}/ai/ideate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ scope: 'entity_pack', seed: 'forensic archivist & sealed relic', context: { fast: true } })
  })).json();
  assert.equal(packIdeate.ok, true);
  assert.ok(Array.isArray(packIdeate.fields.entities) && packIdeate.fields.entities.length >= 2);

  const batchLoreRes = await (await fetch(`${base}/api/p/${projectId}/lore/batch`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ entities: packIdeate.fields.entities })
  })).json();
  assert.equal(batchLoreRes.ok, true);
  assert.ok(batchLoreRes.created.length >= 2);
  assert.ok(batchLoreRes.undoId);

  const slateIdeate = await (await fetch(`${base}/api/p/${projectId}/ai/ideate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ scope: 'chapter_slate', seed: 'midnight investigation escalates', context: { fast: true } })
  })).json();
  assert.equal(slateIdeate.ok, true);
  assert.ok(Array.isArray(slateIdeate.fields.chapters) && slateIdeate.fields.chapters.length === 3);

  const batchChRes = await (await fetch(`${base}/api/p/${projectId}/chapters/batch`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapters: slateIdeate.fields.chapters })
  })).json();
  assert.equal(batchChRes.ok, true);
  assert.equal(batchChRes.chapters.length, 3);

  const srcIdeate = await (await fetch(`${base}/api/p/${projectId}/ai/ideate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ scope: 'source', seed: 'sealed admiralty dispatch', context: { fast: true } })
  })).json();
  assert.equal(srcIdeate.ok, true);
  assert.ok(srcIdeate.fields.title && srcIdeate.fields.excerpt);

  const copilotIdeate = await (await fetch(`${base}/api/p/${projectId}/ai/ideate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ scope: 'copilot', seed: 'dramatic turning point', context: { page: 'manuscript', fast: true } })
  })).json();
  assert.equal(copilotIdeate.ok, true);
  assert.ok(copilotIdeate.fields.headline && copilotIdeate.fields.action_type && copilotIdeate.fields.payload);

  // AI Auto-Repair on Continuity Gate Violation (broken item / lexical guard)
  const ch2Id = batchChRes.chapters[0].id;
  await fetch(`${base}/api/p/${projectId}/blueprint`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ banned_phrases: 'a shiver ran down his spine' })
  });
  await fetch(`${base}/api/p/${projectId}/rules`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      name: 'No Spine Cliché',
      rule_mode: 'lexical_guard',
      severity: 'BLOCKING',
      forbidden_phrase: 'a shiver ran down his spine',
      description: 'Forbid cliché spine phrase.'
    })
  });
  await fetch(`${base}/api/p/${projectId}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch2Id,
      content: 'Rowan stepped onto the pier, and a shiver ran down his spine as the harbour bell tolled.'
    })
  });
  const failVal = await (await fetch(`${base}/api/p/${projectId}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id })
  })).json();
  assert.notEqual(failVal.report.overall_status, 'PASS');

  const repairRes = await (await fetch(`${base}/api/p/${projectId}/manuscript/ai-repair`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id })
  })).json();
  assert.equal(repairRes.ok, true);
  assert.ok(!repairRes.draft.content.toLowerCase().includes('a shiver ran down his spine'));
  assert.equal(repairRes.report.overall_status, 'PASS');

  // Curriculum Auto-Suite + Safe-Math Assessment AI Synthesizer
  const autoSuiteRes = await (await fetch(`${base}/api/p/${cpid}/syllabus/auto-suite`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ seed: 'Vector Calculus & Conservation Laws', fast: true })
  })).json();
  assert.equal(autoSuiteRes.ok, true);
  assert.equal(autoSuiteRes.nodes.length, 5);
  assert.ok(autoSuiteRes.edges.length >= 3);

  const assIdeate = await (await fetch(`${base}/api/p/${cpid}/ai/ideate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ scope: 'assessment', seed: 'kinematics rate', context: { node_id: autoSuiteRes.nodes[0].id, fast: true } })
  })).json();
  assert.equal(assIdeate.ok, true);
  assert.ok(assIdeate.fields.prompt && assIdeate.fields.expression && assIdeate.fields.answer_key && assIdeate.fields.a11y_alt);
});

test('Design palette & title hygiene invariants hold across React studio', () => {
  const css = fs.readFileSync(path.join(__dirname, '../web/src/styles/studio.css'), 'utf8');
  for (const bannedHex of ['#b23b26', '#faeae6', '#9f2d2d', '#f07b7b', '#1e4368', '#7db4ec']) {
    assert.ok(!css.toLowerCase().includes(bannedHex), `Banned color ${bannedHex} must not appear in studio.css`);
  }
  const setupSrc = fs.readFileSync(path.join(__dirname, '../web/src/pages/SetupPage.jsx'), 'utf8');
  assert.ok(!/beyond the veil/i.test(setupSrc), 'Removed title must never reappear');
});

test('Multi-Genre Arenas, External Lore Ingestion, Per-Chapter Roster Gate & Pre-Planned Events', async (t) => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  const regRes = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Nora Writer', email: 'nora@studio.test', password: 'password123' })
  });
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const regJson = await regRes.json();
  const jsonHeaders = {
    'Content-Type': 'application/json',
    Cookie: cookie,
    'X-CSRF-Token': regJson.csrf
  };

  // 1. Verify Genre Arena diversity & zero false-positive cultivation bleed on Epic Fantasy & Children's
  const fanProj = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: 'Nine Thrones of the Dragon Sword',
      subtitle: 'Book I',
      domain: 'narrative',
      blueprintDefaults: { arena_key: 'fantasy', genre: 'Epic High Fantasy', audience: 'Adult' }
    })
  })).json();
  assert.equal(fanProj.ok, true);

  const fanEntIdeate = await (await fetch(`${base}/api/p/${fanProj.projectId}/ai/ideate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ scope: 'entity', seed: 'elder warden of the dragon throne', context: { kind: 'Character', fast: true } })
  })).json();
  assert.equal(fanEntIdeate.ok, true);
  assert.notEqual(fanEntIdeate.fields.fact_predicate, 'cultivation_realm', 'Epic Fantasy with sword/dragon/elder/nine must NOT trigger cultivation_realm');
  assert.doesNotMatch(fanEntIdeate.fields.canonical_name, /Shen Qinghe|Lin Wuyue/i);

  // 2. Ingest external user-written Children's / Mystery Lore & Synopsis into Hybrid Breakdown
  const externalSynopsis = `Title: Pippa Finch and the Clockwork Treehouse
Genre: Children's & Middle Grade Adventure
Audience: Middle Grade (Ages 8–12)

Characters:
- Pippa Finch (Young Mapmaker): Curious ten-year-old who maps secret doors.
- Toby Morales (Inventor Friend): Carries snack tins and rope pulleys.
- Mayor Grimsby (Town Official): Wants to inspect the oak treehouse next week.

Items:
- Starlight Brass Compass (Pocket Treasure): Points toward lost promises.

Tiny Objects:
- Acorn Brass Whistle (Tiny Pocket Trinket): Carved whistle on a red shoelace.
- Crumb-Dusted Tin of Lemon Drops (Snack Tin): Holds a folded cipher note.

Locations:
- The Clockwork Oak Treehouse (Headquarters): Three-story cedar treehouse.
- Bramblewick Bell-Tower Attic (Secret Room): Rafters above the town square.

Rules:
- Grown-ups must never solve the riddle for the kids.

Chapter 1: Morning in the Rafters
At 09:30 inside The Clockwork Oak Treehouse, Pippa Finch and Toby Morales test the Starlight Brass Compass and blow the Acorn Brass Whistle without Mayor Grimsby present.

Chapter 2: The Bell-Tower Trade
At dusk in Bramblewick Bell-Tower Attic, Pippa Finch opens the Crumb-Dusted Tin of Lemon Drops to read the cipher note with Toby Morales.`;

  const ingestRes = await (await fetch(`${base}/api/ai/ingest-lore`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ raw_text: externalSynopsis, domain: 'narrative', fast: true })
  })).json();
  assert.equal(ingestRes.ok, true);
  assert.equal(ingestRes.breakdown.arena.key, 'childrens');
  assert.match(ingestRes.breakdown.blueprint.audience, /Middle Grade/);
  assert.ok(ingestRes.breakdown.characters.some((c) => c.canonical_name === 'Pippa Finch'));
  assert.ok(ingestRes.breakdown.objects.some((o) => o.canonical_name.includes('Acorn Brass Whistle')));
  assert.equal(ingestRes.breakdown.chapters.length, 2);

  // 3. Create project atomically from Breakdown and verify Grand Lore Bible population
  const bookRes = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: ingestRes.breakdown.title,
      subtitle: ingestRes.breakdown.subtitle,
      domain: 'narrative',
      blueprintDefaults: ingestRes.breakdown.blueprint,
      loreBreakdown: ingestRes.breakdown,
      rawLoreText: externalSynopsis
    })
  })).json();
  assert.equal(bookRes.ok, true);
  const bpid = bookRes.projectId;

  const loreData = await (await fetch(`${base}/api/p/${bpid}/lore`, { headers: { Cookie: cookie } })).json();
  assert.equal(loreData.arena.key, 'childrens');
  assert.equal(loreData.chapters.length, 2);
  assert.ok(loreData.entities.some((e) => e.kind === 'Object' && e.importance === 'micro' && e.canonical_name.includes('Acorn Brass Whistle')));
  assert.ok(loreData.roster.length >= 4);
  assert.ok(loreData.plannedEvents.length >= 2);

  const ch1 = loreData.chapters.find((c) => c.story_position === 1);
  const grimsby = loreData.entities.find((e) => e.canonical_name === 'Mayor Grimsby');
  assert.ok(grimsby, 'Mayor Grimsby should be in entities');

  // Explicitly mark Mayor Grimsby as FORBIDDEN in Chapter 1
  const rosRes = await (await fetch(`${base}/api/p/${bpid}/lore/roster`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch1.id, entity_id: grimsby.id, presence_mode: 'forbidden', chapter_role: 'Must not appear in Ch 1' })
  })).json();
  assert.equal(rosRes.ok, true);

  // Add a pre-planned event & sync to causal beats
  const pevRes = await (await fetch(`${base}/api/p/${bpid}/lore/events`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch1.id,
      title: 'Compass points toward Bell-Tower',
      character_names: 'Pippa Finch, Toby Morales',
      object_names: 'Starlight Brass Compass, Acorn Brass Whistle',
      location_name: 'The Clockwork Oak Treehouse',
      time_marker: '09:30 Morning',
      event_action: 'Pippa whistles and watches the brass needle swing toward the attic tower.',
      plot_movement: 'Curiosity -> Clear Destination'
    })
  })).json();
  assert.equal(pevRes.ok, true);

  const syncRes = await (await fetch(`${base}/api/p/${bpid}/lore/events/sync-beats`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch1.id })
  })).json();
  assert.equal(syncRes.ok, true);
  assert.ok(syncRes.beats.some((b) => b.title.includes('Compass points toward Bell-Tower')));

  // Verify Context Packet includes controlled chapterRoster & plannedEvents
  const ctxRes = await (await fetch(`${base}/api/p/${bpid}/context?chapter=${ch1.id}`, { headers: { Cookie: cookie } })).json();
  assert.ok(ctxRes.packet.chapterRoster.some((r) => r.canonical_name === 'Mayor Grimsby' && r.presence_mode === 'forbidden'));
  assert.ok(ctxRes.packet.plannedEvents.some((ev) => ev.title.includes('Compass points toward Bell-Tower')));

  // 4. Verify Grand Lore Chapter Roster Gate catches Forbidden character leaking into Ch 1 draft
  const saveForbiddenDraft = await (await fetch(`${base}/api/p/${bpid}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch1.id,
      expected_version: 1,
      content: 'Pippa Finch climbed into The Clockwork Oak Treehouse, where Mayor Grimsby was already waiting by the rope ladder.'
    })
  })).json();
  assert.equal(saveForbiddenDraft.ok, true);

  const valFail = await (await fetch(`${base}/api/p/${bpid}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch1.id })
  })).json();
  assert.equal(valFail.report.overall_status, 'FAIL');
  assert.ok(valFail.findings.some((f) => f.rule_name === 'Grand Lore Chapter Roster Gate' && f.status === 'FAIL'));

  // Remove forbidden character from prose -> PASS
  await fetch(`${base}/api/p/${bpid}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch1.id,
      expected_version: saveForbiddenDraft.draft.version,
      content: 'Pippa Finch climbed into The Clockwork Oak Treehouse with Toby Morales and blew the Acorn Brass Whistle.'
    })
  });
  const valPass = await (await fetch(`${base}/api/p/${bpid}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch1.id })
  })).json();
  assert.equal(valPass.report.overall_status, 'PASS');
});

test('Long-Horizon Saga Engine: Progression Ladders, Epistemic Firewall, Chekhov Deadlines, Glossary Drift, Phrase Cooldowns & Undo', async (t) => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false, spaMode: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  const regRes = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Lin Author', email: 'saga@studio.local', password: 'password123' })
  });
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(`${base}/api/me`, { headers: { Cookie: cookie } })).json();
  const jsonHeaders = { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': me.csrf };

  const created = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: 'Chronicles of the Jade Horizon',
      subtitle: 'Nine Volumes of Ash and Qi',
      domain: 'narrative',
      arena_key: 'cultivation',
      audience: 'Young Adult (Ages 13–18)'
    })
  })).json();
  const pid = created.project.id;

  // Add two characters: Lin Chen (ignorant of secret, at Qi Condensation) & Elder Zhao (secret holder)
  const linRes = await (await fetch(`${base}/api/p/${pid}/lore`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ action: 'add_entity', kind: 'Character', importance: 'protagonist', name: 'Lin Chen', summary: 'Outer disciple' })
  })).json();
  const zhaoRes = await (await fetch(`${base}/api/p/${pid}/lore`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ action: 'add_entity', kind: 'Character', importance: 'major', name: 'Elder Zhao', summary: 'Alchemy hall elder' })
  })).json();
  const linId = linRes.entity.id;
  const zhaoId = zhaoRes.entity.id;

  // Load Chinese Cultivation / Web Serial Saga Pack
  const packRes = await (await fetch(`${base}/api/p/${pid}/saga/preset`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ profile_key: 'xianxia_serial' })
  })).json();
  assert.equal(packRes.ok, true);
  assert.equal(packRes.settings.profile_key, 'xianxia_serial');
  assert.ok(packRes.ladders.length >= 1);
  assert.ok(packRes.volumes.length >= 2);
  assert.ok(packRes.terms.length >= 3);

  const ladder = packRes.ladders[0];
  const qiIdx = ladder.tiers.indexOf('Qi Condensation');
  assert.ok(qiIdx >= 1);

  // Ensure Lin Chen is pinned at Qi Condensation at Chapter 1
  await fetch(`${base}/api/p/${pid}/saga/progress`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ ladder_id: ladder.id, entity_id: linId, chapter: 1, tier_index: qiIdx, note: 'Outer sect baseline' })
  });

  // Register Epistemic Secret known ONLY to Elder Zhao at Ch 1
  const secRes = await (await fetch(`${base}/api/p/${pid}/saga/secrets`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: 'Poisoned Sovereign Pill',
      reveal_terms: 'bloodbane lotus',
      public_at: 20,
      holders: [{ entity_id: zhaoId, learned_at: 1 }]
    })
  })).json();
  assert.equal(secRes.ok, true);

  // Plant a Chekhov Thread whose payoff is locked until Ch 10
  const thrRes = await (await fetch(`${base}/api/p/${pid}/saga/threads`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      kind: 'relic',
      title: 'Sealed Vermilion Cauldron',
      setup_terms: 'vermilion cauldron',
      payoff_terms: 'cauldron seal shattered',
      planted_at: 1,
      earliest_payoff: 10,
      due_by: 30
    })
  })).json();
  assert.equal(thrRes.ok, true);

  // Create Chapter 2 and draft prose violating all 5 Saga Gates simultaneously
  const ch2Res = await (await fetch(`${base}/api/p/${pid}/chapters`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ story_position: 2, title: 'Alchemy Hall Trial', pov: 'Lin Chen' })
  })).json();
  const ch2Id = ch2Res.chapter.id;

  const badDraft = [
    'Lin Chen unleashed Core Formation spiritual pressure across the stone hall.',
    '"That cauldron hides bloodbane lotus," Lin Chen whispered to the guards.',
    'With a roar, the cauldron seal shattered before everyone.',
    'His Chi Condensation meridians trembled.',
    '"Courting death! Truly courting death!" the deacon shouted.'
  ].join(' ');

  const savedBad = await (await fetch(`${base}/api/p/${pid}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id, expected_version: 1, content: badDraft })
  })).json();
  assert.equal(savedBad.ok, true);

  const badVal = await (await fetch(`${base}/api/p/${pid}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id })
  })).json();
  assert.equal(badVal.report.overall_status, 'FAIL');
  assert.ok(badVal.findings.some((f) => f.rule_name.startsWith('Saga Progression:') && f.status === 'FAIL'), 'Expected Progression Power-Creep Gate to catch Core Formation');
  assert.ok(badVal.findings.some((f) => f.rule_name.startsWith('Epistemic Firewall:') && f.status === 'FAIL'), 'Expected Epistemic Firewall to catch Lin Chen speaking Elder Zhao secret');
  assert.ok(badVal.findings.some((f) => f.rule_name.startsWith('Chekhov Thread:') && f.status === 'FAIL'), 'Expected Chekhov Gate to catch premature payoff at Ch 2 < Ch 10');
  assert.ok(badVal.findings.some((f) => f.rule_name.startsWith('Terminology Canon:') && f.status === 'FAIL'), 'Expected Glossary Gate to catch Chi Condensation drift');
  assert.ok(badVal.findings.some((f) => f.rule_name.startsWith('Phrase Cooldown:') && f.status === 'FAIL'), 'Expected Phrase Cooldown Gate to catch repeated courting death');

  // Now save a clean, canon-faithful Chapter 2 draft where Elder Zhao speaks his own secret, Qi Condensation is used, and setup is echoed without premature payoff
  const cleanDraft = [
    'Lin Chen steadied his Qi Condensation breath beside the cold vermilion cauldron.',
    '"Say nothing of the bloodbane lotus," Elder Zhao whispered from behind the bronze screen.',
    '"Courting death," the outer deacon muttered once before retreating.'
  ].join(' ');

  await fetch(`${base}/api/p/${pid}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id, expected_version: savedBad.draft.version, content: cleanDraft })
  });

  const cleanVal = await (await fetch(`${base}/api/p/${pid}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id })
  })).json();
  assert.equal(cleanVal.report.overall_status, 'PASS');

  // Verify O(1) Long-Horizon Saga Memory Capsule is compiled into AI Context Packet
  const ctxRes = await (await fetch(`${base}/api/p/${pid}/context?chapter=${ch2Id}`, { headers: { Cookie: cookie } })).json();
  assert.equal(ctxRes.packet.sagaCapsule.active, true);
  assert.ok(ctxRes.packet.sagaCapsule.promptLines.some((l) => l.includes('Poisoned Sovereign Pill')));
  assert.ok(ctxRes.packet.segments.some((s) => s.name.includes('Saga Long-Horizon Memory')));

  // Verify Undo on Saga ledger mutations
  const addTermRes = await (await fetch(`${base}/api/p/${pid}/saga/terms`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ category: 'name', canonical: 'Azure Cloud Sect', variants: 'Blue Cloud Sect' })
  })).json();
  assert.ok(addTermRes.undoId);
  const undoRes = await (await fetch(`${base}/api/undo`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ undo_id: addTermRes.undoId, project_id: pid })
  })).json();
  assert.equal(undoRes.ok, true);
  const afterUndo = await (await fetch(`${base}/api/p/${pid}/saga`, { headers: { Cookie: cookie } })).json();
  assert.ok(!afterUndo.terms.some((tm) => tm.canonical === 'Azure Cloud Sect'));
});

test('Story Chapter Sheet (Previous Summary, Named Elements & Beats) + Hybrid Neuro-Symbolic Ontology Compiler, Framing Variance & T+1 Mutation Auditor', async (t) => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false, spaMode: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  const regRes = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Clara Novelist', email: 'clara@studio.local', password: 'password123' })
  });
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(`${base}/api/me`, { headers: { Cookie: cookie } })).json();
  const jsonHeaders = { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': me.csrf };

  const created = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: 'The Winter Customs Ledger',
      subtitle: 'A Harbor Investigation',
      domain: 'narrative',
      blueprintDefaults: { arena_key: 'mystery', genre: 'Mystery & Detective Noir', audience: 'Adult' }
    })
  })).json();
  const pid = created.project.id;

  // 1. Adaptive Continuity Ontology & Universal Rule Compiler
  const compiledRes = await (await fetch(`${base}/api/p/${pid}/rules/compile-adaptive`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ concept: 'Forensic harbor murder mystery with sealed customs records', fast: true, apply: true })
  })).json();
  assert.equal(compiledRes.ok, true);
  assert.ok(compiledRes.ontology.length >= 3, 'Expected domain-specific Continuity Ontology types');
  assert.ok(compiledRes.added_rule_count >= 4, 'Expected falsifiable Standing Rules across Universal Primitives');

  // 2. Story Chapter Sheet on Chapter 1: Name Characters, Location & Prop directly
  const arch1 = await (await fetch(`${base}/api/p/${pid}/architect`, { headers: { Cookie: cookie } })).json();
  const ch1Id = arch1.chapter.id;

  const el1 = await (await fetch(`${base}/api/p/${pid}/chapters/${ch1Id}/elements`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ name: 'Inspector Mara Solis', kind: 'Character', presence_mode: 'pov', chapter_role: 'Lead investigator' })
  })).json();
  assert.equal(el1.ok, true);
  assert.equal(el1.chapter.pov, 'Inspector Mara Solis');

  await fetch(`${base}/api/p/${pid}/chapters/${ch1Id}/elements`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ name: 'Harbormaster Cole', kind: 'Character', presence_mode: 'featured', initial_state: 'Cornered witness', target_state: 'Slain' })
  });
  const elPlace = await (await fetch(`${base}/api/p/${pid}/chapters/${ch1Id}/elements`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ name: 'North Pier Customs Room', kind: 'Place', presence_mode: 'featured' })
  })).json();
  assert.equal(elPlace.chapter.location, 'North Pier Customs Room');

  await fetch(`${base}/api/p/${pid}/chapters/${ch1Id}/elements`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ name: 'Brass Customs Seal', kind: 'Object', presence_mode: 'featured', initial_state: 'Intact', target_state: 'Shattered' })
  });

  // Save Chapter 1 prose depicting state transitions
  await fetch(`${base}/api/p/${pid}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch1Id,
      expected_version: 1,
      content: 'Inspector Mara Solis entered North Pier Customs Room before dawn. Harbormaster Cole perished beside the iron stove before he could name the ship. During the struggle, the Brass Customs Seal shattered on the stone floor.'
    })
  });

  // 3. Run Neuro-Symbolic Continuity & T+1 Mutation Audit and promote mutations + Chapter 1 summary
  const auditRes = await (await fetch(`${base}/api/p/${pid}/audit/neuro-symbolic`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch1Id, fast: true })
  })).json();
  assert.equal(auditRes.ok, true);
  assert.equal(auditRes.audit.verdict, 'ALLOW');
  assert.ok(auditRes.audit.state_mutations.some((m) => m.entity === 'Harbormaster Cole' && m.field === 'liveness' && m.new_value === 'dead'));
  assert.ok(auditRes.audit.state_mutations.some((m) => m.entity === 'Brass Customs Seal' && m.field === 'status' && m.new_value === 'destroyed'));

  const commitMut = await (await fetch(`${base}/api/p/${pid}/audit/commit-mutations`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch1Id,
      mutations: auditRes.audit.state_mutations,
      chapter_summary: 'At North Pier Customs Room, Inspector Mara Solis found Harbormaster Cole dead beside the stove and the Brass Customs Seal shattered.'
    })
  })).json();
  assert.equal(commitMut.ok, true);
  assert.ok(commitMut.appliedCount >= 2);

  // 4. Create Chapter 2 -> Verify Previous Chapter Summary Bridge + Carry-Over States + Beats + Universal Continuity Law
  const ch2Res = await (await fetch(`${base}/api/p/${pid}/chapters`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ story_position: 2, title: 'The Manifest Vault', pov: 'Inspector Mara Solis' })
  })).json();
  const ch2Id = ch2Res.chapter.id;

  const arch2 = await (await fetch(`${base}/api/p/${pid}/architect?chapter=${ch2Id}`, { headers: { Cookie: cookie } })).json();
  assert.equal(arch2.prevBridge.hasPrevious, true);
  assert.equal(arch2.prevBridge.prevPosition, 1);
  assert.match(arch2.prevBridge.summary, /Harbormaster Cole dead/);
  assert.ok(arch2.prevBridge.carryOverStates.some((s) => s.entity === 'Harbormaster Cole' && s.value === 'dead'));

  // Save Chapter 2 Story Sheet plan & add detailed beat
  await fetch(`${base}/api/p/${pid}/chapters/${ch2Id}/meta`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: 'The Manifest Vault',
      pov: 'Inspector Mara Solis',
      location: 'Archive Vault B',
      prev_summary: arch2.prevBridge.summary,
      synopsis: 'Following Cole\'s death at North Pier, Mara inspects Archive Vault B to trace the missing manifest.',
      plot_movement: 'Mara uncovers the altered cargo date.'
    })
  });
  await fetch(`${base}/api/p/${pid}/beats`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch2Id,
      title: 'Inspecting the ledgers after North Pier',
      causality: 'OPENING',
      beat_role: 'discovery',
      characters_text: 'Inspector Mara Solis',
      items_text: 'Archive Vault B',
      detail: 'Mara cross-checks the wet harbour entries against Cole\'s final shift log.'
    })
  });

  const ctx2 = await (await fetch(`${base}/api/p/${pid}/context?chapter=${ch2Id}`, { headers: { Cookie: cookie } })).json();
  assert.ok(ctx2.packet.continuityLaw.some((l) => l.includes('UNIVERSAL CONTINUITY & CAUSALITY LAW')));
  assert.ok(ctx2.packet.continuityLaw.some((l) => l.includes('PREVIOUS CHAPTER SUMMARY')));

  // 5. Verify INTENTIONAL_VARIANCE allows explicit flashback/memory of dead character, while unframed action is BLOCKED
  const flashbackSave = await (await fetch(`${base}/api/p/${pid}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch2Id,
      expected_version: 1,
      content: 'Inspector Mara Solis remembered how years ago Harbormaster Cole spoke warmly beside the quay.'
    })
  })).json();
  const flashbackVal = await (await fetch(`${base}/api/p/${pid}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id })
  })).json();
  assert.equal(flashbackVal.report.overall_status, 'PASS', 'Explicitly framed memory must classify as INTENTIONAL_VARIANCE rather than false hard block');
  assert.ok(flashbackVal.findings.some((f) => f.message.includes('INTENTIONAL_VARIANCE')));

  await fetch(`${base}/api/p/${pid}/manuscript/save`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      chapter_id: ch2Id,
      expected_version: flashbackSave.draft.version,
      content: 'Harbormaster Cole walked into Archive Vault B and spoke to Inspector Mara Solis.'
    })
  });
  const unframedVal = await (await fetch(`${base}/api/p/${pid}/manuscript/validate`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ chapter_id: ch2Id })
  })).json();
  assert.equal(unframedVal.report.overall_status, 'FAIL', 'Unframed action by dead character at Ch 2 must still be caught strictly');
});

test('Dynamic taxonomy normalization, custom categories, character biology/first_impression & future cast', async (t) => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false, spaMode: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  const regRes = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Taxonomy Author', email: 'tax@studio.local', password: 'password123' })
  });
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(`${base}/api/me`, { headers: { Cookie: cookie } })).json();
  const jsonHeaders = { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': me.csrf };

  // 1. Create project passing "Chapter 1" as unit_label + biology/first_impression + future cast member
  const createRes = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      title: 'The Jade Ledger',
      domain: 'narrative',
      firstRule: 'No character may use a sealed technique before unsealing it.',
      blueprintDefaults: { pov: 'Multi-POV', tense: 'Dual Timeline' },
      storySetup: {
        custom_genre: 'Xianxia Mystery',
        unit_label: 'Chapter 1',
        index_label: 'Cast & Codex',
        custom_categories: ['Character', 'Clan', 'Location', 'Relic'],
        chapter_title: 'Opening Inspection',
        synopsis: 'Wang Yu undergoes the dawn herb inspection.',
        elements: [
          {
            name: 'Wang Yu',
            kind: 'Character',
            presence_mode: 'pov',
            chapter_role: 'POV Protagonist — outer herb keeper',
            biology: '17, mortal bone-frame, fractured fire meridian, lean build',
            first_impression: 'Quiet, observant stillness mistaken for timidity; indigo hem stained with silver-leaf resin'
          },
          {
            name: 'Grand Elder Shen',
            kind: 'Character',
            presence_mode: 'future',
            chapter_role: 'Antagonist — arrives in Volume II',
            biology: '84, Nascent Core physique, silver-flecked eyes',
            first_impression: 'Immaculate white sleeves that never gather dust'
          },
          {
            name: 'Cloud Pine Sect',
            kind: 'Clan',
            presence_mode: 'featured',
            chapter_role: 'Governing mountain sect'
          }
        ],
        beats: [{ title: 'Dawn Inspection', causality: 'OPENING', detail: 'Wang Yu presents the sealed ledger.' }],
        compile_adaptive: false
      }
    })
  })).json();
  assert.equal(createRes.ok, true);
  const pid = createRes.projectId;

  // 2. Verify unit_label normalized "Chapter 1" -> "Chapter", biology/first_impression persisted, and future cast not forced into Ch 1 roster
  const arch = await (await fetch(`${base}/api/p/${pid}/architect`, { headers: { Cookie: cookie } })).json();
  assert.equal(arch.blueprint.unit_label, 'Chapter', 'Trailing number must be stripped from unit_label');
  assert.equal(arch.blueprint.index_label, 'Cast & Codex');
  assert.equal(arch.blueprint.pov, 'Multi-POV');

  const wangYu = arch.chapterRoster.find((r) => r.canonical_name === 'Wang Yu');
  assert.ok(wangYu, 'Wang Yu must be on Chapter 1 roster');
  assert.match(wangYu.biology, /fractured fire meridian/i);
  assert.match(wangYu.first_impression, /indigo hem/i);

  assert.ok(!arch.chapterRoster.some((r) => r.canonical_name === 'Grand Elder Shen'), 'Future cast must not be forced into Ch 1 active roster');
  const elderEnt = arch.entities.find((e) => e.canonical_name === 'Grand Elder Shen');
  assert.ok(elderEnt, 'Future cast must still be persisted in Reference Index entities');
  assert.match(elderEnt.biology, /Nascent Core/i);

  // 3. Verify atomic category rename via /taxonomy
  const taxRes = await (await fetch(`${base}/api/p/${pid}/taxonomy`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({
      unit_label: 'Part II',
      rename_category: { from: 'Clan', to: 'Sect' }
    })
  })).json();
  assert.equal(taxRes.ok, true);
  assert.equal(taxRes.blueprint.unit_label, 'Part', 'Roman numeral must be stripped from unit_label');
  const sectEnt = taxRes.entities.find((e) => e.canonical_name === 'Cloud Pine Sect');
  assert.equal(sectEnt.kind, 'Sect', 'Atomic category rename must update existing entities');
});

test('University Courseware Builder end-to-end: OAU/UI courseware_meta, prerequisite DAG, starter quizzes & academic guardrails', async (t) => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false, spaMode: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  const regRes = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Dr. Adeyemi', email: 'adeyemi@oau.edu.ng', password: 'password123' })
  });
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(`${base}/api/me`, { headers: { Cookie: cookie } })).json();
  const headers = { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': me.csrf };

  const createRes = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: 'EEE 201: Applied Electricity',
      subtitle: 'Obafemi Awolowo University (OAU), Ile-Ife · 200 Level · Harmattan Semester',
      domain: 'curriculum',
      firstRule: 'Enforce strict SI units and passive sign convention.',
      courseSetup: {
        institution: 'Obafemi Awolowo University (OAU), Ile-Ife',
        faculty: 'Faculty of Technology · Electronic & Electrical Engineering',
        course_code: 'EEE 201',
        level: '200 Level',
        semester: 'Harmattan Semester',
        credit_units: '3 Units',
        lecturer: 'Dr. A. O. Adeyemi',
        synopsis: 'Linear circuit theorems and AC phasor analysis.',
        pedagogy_style: 'OAU Engineering Courseware',
        grading_policy: '30% CA + 10% Lab + 60% Exam',
        reading_list: ['Alexander & Sadiku — Fundamentals of Electric Circuits'],
        modules: [
          { title: 'Module 1: KCL & KVL', objective: 'Formulate circuit laws.', key_terms: 'KCL, KVL', worked_example: '2-loop resistive bridge', reading: 'Sadiku Ch. 2' },
          { title: 'Module 2: Thevenin & Norton', objective: 'Reduce linear DC networks.', key_terms: 'V_th, R_th', worked_example: 'Load matching', reading: 'Sadiku Ch. 4' }
        ],
        assessments: [
          { prompt: 'Compute parallel 12-Ohm + series 4-Ohm equivalent resistance.', expression: '(12*12)/(12+12) + 4', answer_key: '10', a11y_alt: 'Series-parallel resistance' }
        ],
        guardrails: [
          { name: 'Prerequisite Boundary Guardrail', severity: 'BLOCKING', description: 'Never invoke theorems before their scheduled module.' }
        ]
      }
    })
  })).json();
  assert.equal(createRes.ok, true);
  const pid = createRes.projectId;

  const syl = await (await fetch(`${base}/api/p/${pid}/syllabus`, { headers: { Cookie: cookie } })).json();
  assert.equal(syl.blueprint.courseware_meta.institution, 'Obafemi Awolowo University (OAU), Ile-Ife');
  assert.equal(syl.blueprint.courseware_meta.course_code, 'EEE 201');
  assert.equal(syl.nodes.length, 2);
  assert.equal(syl.edges.length, 1, 'Sequential prerequisite DAG edge must link Module 1 -> Module 2');
  assert.match(syl.nodes[0].lesson_body, /2-loop resistive bridge/);
  assert.ok(syl.rules.some((r) => r.name === 'Prerequisite Boundary Guardrail'));

  const ass = await (await fetch(`${base}/api/p/${pid}/assessment`, { headers: { Cookie: cookie } })).json();
  assert.equal(ass.items.length, 1);
  assert.equal(ass.items[0].answer_key, '10');
  assert.equal(ass.items[0].mathCheck.ok, true);
  assert.equal(ass.items[0].mathCheck.value, 10);
});

test('Adaptive Evolutionary Engine (relations, chronicles, emergent rule proposer), encrypted BYOK & /api/health', async (t) => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false, spaMode: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  // 1. Verify /api/health works without auth
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.status, 'healthy');
  assert.equal(health.db, 'connected');

  const regRes = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Saga Author', email: 'saga@studio.local', password: 'password123' })
  });
  const cookie = regRes.headers.get('set-cookie').split(';')[0];
  const me = await (await fetch(`${base}/api/me`, { headers: { Cookie: cookie } })).json();
  const headers = { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': me.csrf };

  // 2. Save per-user BYOK key for OpenRouter Gemma-3-27B and verify AES-256-GCM encryption at rest
  const keyRes = await (await fetch(`${base}/api/settings/ai-keys`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      key_openrouter: 'sk-or-test-secret-99999',
      model_openrouter: 'google/gemma-3-27b-it:free'
    })
  })).json();
  assert.equal(keyRes.ok, true);
  const rawDbKey = db.prepare("SELECT api_key_enc, model FROM user_ai_keys WHERE provider_id = 'openrouter'").get();
  assert.ok(rawDbKey.api_key_enc.startsWith('enc:v1:'), 'API key must be AES-256-GCM encrypted at rest');
  assert.equal(rawDbKey.model, 'google/gemma-3-27b-it:free');

  // 3. Create project, add 2 characters, save prose with an emergent cultivation cost law
  const proj = await (await fetch(`${base}/api/projects`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: 'Nine Heavens Chronicle',
      domain: 'narrative',
      firstRule: 'No disciple may skip a major realm without tribulation.',
      storySetup: {
        unit_label: 'Chapter',
        index_label: 'Series Codex',
        chapter_title: 'The Blood-Burning Oath',
        synopsis: 'Wang Yu clashes with Elder Shen over the sealed scripture.',
        elements: [
          { name: 'Wang Yu', kind: 'Character', presence_mode: 'pov', chapter_role: 'Protagonist' },
          { name: 'Elder Shen', kind: 'Character', presence_mode: 'featured', chapter_role: 'Antagonist' }
        ],
        compile_adaptive: false
      }
    })
  })).json();
  const pid = proj.projectId;
  const ch1Id = proj.firstChapterId;

  const lore = await (await fetch(`${base}/api/p/${pid}/lore`, { headers: { Cookie: cookie } })).json();
  const wang = lore.entities.find((e) => e.canonical_name === 'Wang Yu');
  const shen = lore.entities.find((e) => e.canonical_name === 'Elder Shen');

  // 4. Add directed grudge relationship
  const relRes = await (await fetch(`${base}/api/p/${pid}/relations`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      from_entity_id: wang.id,
      to_entity_id: shen.id,
      relation_type: 'blood_rival',
      trust_score: -8,
      notes: 'Elder Shen sabotaged Wang Yu during the outer trial.'
    })
  })).json();
  assert.equal(relRes.ok, true);
  assert.equal(relRes.relations.length, 1);

  // 5. Save chapter prose containing an emergent cost law & binding oath
  await fetch(`${base}/api/p/${pid}/manuscript/save`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      chapter_id: ch1Id,
      expected_version: 1,
      content: 'Using the Crimson Lotus Art burns three years of lifespan and seals his qi for seven days. Wang Yu swore a heavenly oath before the broken stele.'
    })
  });

  // 6. Compile Arc Chronicles & inspect Evolution Proposals
  const chrRes = await (await fetch(`${base}/api/p/${pid}/chronicles/compile`, {
    method: 'POST',
    headers,
    body: JSON.stringify({})
  })).json();
  assert.equal(chrRes.ok, true);
  assert.ok(chrRes.chronicles.length >= 1);

  const evo = await (await fetch(`${base}/api/p/${pid}/evolution?chapter=${ch1Id}`, { headers: { Cookie: cookie } })).json();
  assert.ok(evo.proposals.proposedRules.length >= 2, 'Evolution engine must detect emergent cost law and heavenly oath');

  // 7. Promote detected rule in 1 click & confirm context packet carries relations + chronicles
  const promo = await (await fetch(`${base}/api/p/${pid}/evolution/promote-rule`, {
    method: 'POST',
    headers,
    body: JSON.stringify(evo.proposals.proposedRules[0])
  })).json();
  assert.equal(promo.ok, true);

  const ctx = await (await fetch(`${base}/api/p/${pid}/context?chapter=${ch1Id}`, { headers: { Cookie: cookie } })).json();
  assert.equal(ctx.packet.activeRelations.length, 1);
  assert.ok(ctx.packet.chronicles.length >= 1);
});
