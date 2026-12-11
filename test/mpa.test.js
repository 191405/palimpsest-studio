'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../server');
const engine = require('../src/engine');
const { startRun, suggestSpanRewrite } = require('../src/provider');

test('Clean production boot: zero dummy data, account registration, section pointers, and project creation', async t => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: false });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM projects').get().n, 0);

  // /login renders first-time Owner setup when 0 users exist
  const loginPage = await fetch(`${base}/login`);
  assert.equal(loginPage.status, 200);
  const loginHtml = await loginPage.text();
  assert.match(loginHtml, /Create your Owner account/);

  // Register a real Owner account
  const regRes = await fetch(`${base}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'name=Ada+Lovelace&email=ada%40example.com&password=secret123',
    redirect: 'manual'
  });
  assert.equal(regRes.status, 303);
  const cookie = regRes.headers.get('set-cookie').split(';')[0];

  // Bookshelf shows empty state + first-time section pointer
  const shelfRes = await fetch(`${base}/`, { headers: { Cookie: cookie } });
  assert.equal(shelfRes.status, 200);
  const shelfHtml = await shelfRes.text();
  assert.match(shelfHtml, /First-time pointer/);
  assert.match(shelfHtml, /Create your first workspace/);

  // Extract CSRF token and dismiss the shelf pointer via JSON API
  const csrf = shelfHtml.match(/name="_csrf" value="([^"]+)"/)[1];
  const disRes = await fetch(`${base}/tips/dismiss`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', Cookie: cookie },
    body: `_csrf=${encodeURIComponent(csrf)}&section_key=shelf&return_to=%2F`
  });
  assert.equal(disRes.status, 200);
  const disJson = await disRes.json();
  assert.equal(disJson.ok, true);

  const shelfAfter = await (await fetch(`${base}/`, { headers: { Cookie: cookie } })).text();
  assert.doesNotMatch(shelfAfter, /First-time pointer/);

  // Create a real project via /setup (with multi-line rules + structured extra rule rows)
  const createRes = await fetch(`${base}/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
    body: `_csrf=${encodeURIComponent(csrf)}&title=The+Glass+Meridian&domain=narrative&budgetDollars=10&firstRule=${encodeURIComponent('Destroyed relics cannot be wielded.\nNo cultivator may cast techniques above their realm.')}&extra_rule_name=${encodeURIComponent('No modern slang')}&extra_rule_severity=BLOCKING&extra_rule_phrase=smartphone&extra_rule_desc=${encodeURIComponent('Keep archaic coastal register.')}`,
    redirect: 'manual'
  });
  assert.equal(createRes.status, 303);
  const projLoc = createRes.headers.get('location').split('?')[0];
  assert.match(projLoc, /^\/p\/proj_/);
  const createdPid = projLoc.split('/')[2];
  const seededRules = db.prepare('SELECT name, severity, predicate_type FROM rules WHERE project_id = ?').all(createdPid);
  assert.equal(seededRules.length, 6, 'Expected 4 core rules + 1 extra newline rule + 1 structured setup rule');
  assert.ok(seededRules.some(r => r.name === 'No modern slang' && r.severity === 'BLOCKING'));

  // Overview page renders with its own first-time pointer
  const folioHtml = await (await fetch(`${base}${projLoc}`, { headers: { Cookie: cookie } })).text();
  assert.match(folioHtml, /The Glass Meridian/);
  assert.match(folioHtml, /First-time pointer/);
});

test('PALIMPSEST MPA core invariants & HTTP flows (fixture-backed)', async t => {
  const { server, db } = createApp({ dbPath: ':memory:', seedFixtures: true });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => { server.close(); db.close(); });

  const owner = db.prepare("SELECT * FROM users WHERE id = 'usr_owner'").get();
  const editor = db.prepare("SELECT * FROM users WHERE id = 'usr_editor'").get();
  const reader = db.prepare("SELECT * FROM users WHERE id = 'usr_reader'").get();
  const pid = 'proj_test_novel';

  await t.test('1. Bitemporal queries distinguish story-valid time (V) and snapshot (S)', () => {
    const ch101 = engine.queryFactsAt(db, pid, 101, 10).find(f => f.subject_id === 'item_0007' && f.predicate === 'status');
    const ch103 = engine.queryFactsAt(db, pid, 103, 10).find(f => f.subject_id === 'item_0007' && f.predicate === 'status');
    assert.equal(ch101.object_value, 'intact');
    assert.equal(ch103.object_value, 'destroyed');
  });

  await t.test('2. Exact code-point span rewrite preserves emoji & rejects stale anchors (412)', () => {
    const original = '🌒 Opening\nSame line.\nSame line.\nClosing 🧭';
    const d = engine.saveDraft(db, pid, 'ch_103', owner, { content: original, expectedVersion: 1 });
    const needle = 'Same line.';
    const secondIdx = original.lastIndexOf(needle);
    const startCp = Array.from(original.slice(0, secondIdx)).length;
    const endCp = startCp + Array.from(needle).length;

    const updated = engine.applySpanRewrite(db, pid, 'ch_103', owner, {
      baseVersion: d.version, baseHash: d.content_hash, startCp, endCp, candidate: 'Revised second 🌿.'
    });
    assert.equal(updated.content, '🌒 Opening\nSame line.\nRevised second 🌿.\nClosing 🧭');

    assert.throws(() => engine.applySpanRewrite(db, pid, 'ch_103', owner, {
      baseVersion: d.version, baseHash: d.content_hash, startCp, endCp, candidate: 'Should fail'
    }), err => err.status === 412);
  });

  await t.test('3. Rule engine catches destroyed-item use (FAIL) and ambiguous alias (UNKNOWN), blocks approval (I7)', () => {
    const latest = engine.getLatestDraft(db, 'ch_103');
    const bad = engine.saveDraft(db, pid, 'ch_103', owner, {
      content: 'Mara drew the Heavenly Sword beneath the bridge. Elder Lin watched in silence.',
      expectedVersion: latest.version
    });
    const { report, findings } = engine.validateDraft(db, pid, 'ch_103', bad.id);
    assert.equal(report.overall_status, 'FAIL');
    assert.ok(findings.some(f => f.rule_id === 'rule_ownership' && f.status === 'FAIL'));
    assert.ok(findings.some(f => f.rule_id === 'rule_alias' && f.status === 'UNKNOWN'));

    const cs = engine.stageChapterChangeSet(db, pid, 'ch_103', bad.id, report.id, owner);
    assert.throws(() => engine.approveChangeSet(db, pid, cs.id, owner, { decision: 'APPROVED' }), err => err.status === 422 && err.code === 'BLOCKING_FINDINGS');
  });

  await t.test('4. Clean draft -> PASS -> RBAC blocks Editor -> Owner approves -> idempotent commit -> outbox & projection reconcile', () => {
    const latest = engine.getLatestDraft(db, 'ch_103');
    const clean = engine.saveDraft(db, pid, 'ch_103', editor, {
      content: 'Mara touched her empty scabbard. Elder Lin of Fire waited beside the bridge.',
      expectedVersion: latest.version
    });
    const { report } = engine.validateDraft(db, pid, 'ch_103', clean.id);
    assert.equal(report.overall_status, 'PASS');

    const cs = engine.stageChapterChangeSet(db, pid, 'ch_103', clean.id, report.id, editor);

    assert.throws(() => engine.approveChangeSet(db, pid, cs.id, editor, { decision: 'APPROVED' }), err => err.status === 403);
    assert.throws(() => engine.approveChangeSet(db, pid, cs.id, reader, { decision: 'APPROVED' }), err => err.status === 403);

    engine.approveChangeSet(db, pid, cs.id, owner, { decision: 'APPROVED', rationale: 'Verified canon-safe' });

    const r1 = engine.commitChangeSet(db, pid, { changeSetId: cs.id, expectedRevision: 10, idempotencyKey: 'idem-test-1' }, owner);
    assert.equal(r1.commit.revision, 11);
    assert.equal(r1.idempotentReplay, false);

    const r2 = engine.commitChangeSet(db, pid, { changeSetId: cs.id, expectedRevision: 10, idempotencyKey: 'idem-test-1' }, owner);
    assert.equal(r2.commit.id, r1.commit.id);
    assert.equal(r2.idempotentReplay, true);

    const before = engine.getProjectionStatus(db, pid);
    assert.ok(before.every(p => p.lag === 1));

    const rec = engine.reconcileProjections(db, pid, owner);
    assert.equal(rec.delivered, 3);
    assert.ok(engine.getProjectionStatus(db, pid).every(p => p.lag === 0));

    const hits = engine.searchProject(db, pid, 'empty scabbard');
    assert.ok(hits.some(h => h.doc_id === 'ch_103'));
  });

  await t.test('5. Curriculum DAG rejects cycles & safe math evaluator checks keys without eval', () => {
    assert.throws(() => engine.addCurriculumEdge(db, 'proj_test_curriculum', 'cn_03', 'cn_01', owner), err => err.code === 'CYCLE_DETECTED');
    assert.deepEqual(engine.evaluateSafeMath('1/4 + 2/4'), { ok: true, value: 0.75 });
    assert.equal(engine.evaluateSafeMath('process.exit(1)').ok, false);
  });

  await t.test('6. Durable generation run executes asynchronously and persists run_events', async () => {
    const run = startRun(db, pid, 'ch_103', owner, { mode: 'contradiction', maxAttempts: 2, delayMs: 10 });
    for (let i = 0; i < 40; i++) {
      const cur = db.prepare('SELECT status, attempts FROM runs WHERE id = ?').get(run.id);
      if (cur.status === 'NEEDS_REVIEW') {
        assert.equal(cur.attempts, 2);
        const evs = db.prepare('SELECT * FROM run_events WHERE run_id = ?').all(run.id);
        assert.ok(evs.length >= 5);
        return;
      }
      await new Promise(r => setTimeout(r, 25));
    }
    assert.fail('Run did not reach NEEDS_REVIEW in time');
  });

  await t.test('7. HTTP MPA: login sets HttpOnly cookie and all key routes return 200', async () => {
    const loginRes = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=owner%40test.local&password=testpass123',
      redirect: 'manual'
    });
    assert.equal(loginRes.status, 303);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const routes = [
      '/', '/walkthrough', '/guide', '/setup', '/static/atelier.css',
      `/p/${pid}/blueprint`, `/p/${pid}/architect`,
      `/p/${pid}/folio`, `/p/${pid}/manuscript`, `/p/${pid}/arcs`, `/p/${pid}/lore`,
      `/p/${pid}/entity/item_0007`, `/p/${pid}/graph?v=101`, `/p/${pid}/sources`,
      `/p/${pid}/retrieval?q=scabbard`, `/p/${pid}/context`, `/p/${pid}/console`,
      `/p/${pid}/rules`, `/p/${pid}/validation`, `/p/${pid}/doubt`, `/p/${pid}/commit`,
      `/p/${pid}/events`, `/p/${pid}/team`, `/p/${pid}/economics`, `/p/${pid}/publish`,
      `/p/${pid}/settings`,
      '/p/proj_test_curriculum/syllabus', '/p/proj_test_curriculum/lesson', '/p/proj_test_curriculum/assessment',
      `/p/${pid}/export/manuscript.txt`, `/p/${pid}/export/canon.json`, `/p/${pid}/export/book.html`
    ];
    for (const route of routes) {
      const res = await fetch(`${base}${route}`, { headers: { Cookie: cookie } });
      assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
    }
  });

  await t.test('8. Blueprint, banned phrases, chapter beat-sheets, context compiler, diff & claim-to-canon promotion', () => {
    // Blueprint save & banned phrase validation
    const bp = engine.saveBlueprint(db, pid, owner, {
      genre: 'Dark Fantasy',
      premise: 'A city of bells remembers every broken vow.',
      pov: 'First Person',
      tense: 'Present',
      tone: 'Taut',
      target_chapter_words: 450,
      mix_action: 40,
      mix_dialogue: 30,
      mix_description: 20,
      mix_interiority: 10,
      banned_phrases: 'suddenly, tapestry of',
      protected_motifs: 'the salt bridge'
    });
    assert.equal(bp.pov, 'First Person');
    assert.equal(bp.target_chapter_words, 450);

    const latestBefore = engine.getLatestDraft(db, 'ch_103');
    const bannedDraft = engine.saveDraft(db, pid, 'ch_103', owner, {
      content: 'Mara walks onto the bridge. Suddenly, the river turns dark.',
      expectedVersion: latestBefore.version
    });
    const bannedVal = engine.validateDraft(db, pid, 'ch_103', bannedDraft.id);
    assert.equal(bannedVal.report.overall_status, 'FAIL');
    assert.ok(bannedVal.findings.some(f => f.rule_name === 'Blueprint banned phrases' && f.status === 'FAIL'));

    // Beat-sheet CRUD + ordering + context packet
    const b1 = engine.addBeat(db, pid, 'ch_103', owner, { title: 'Opening silence', detail: 'Bell hangs still', targetTension: 4 });
    const b2 = engine.addBeat(db, pid, 'ch_103', owner, { title: 'Gate confrontation', detail: 'Elder Lin of Fire refuses', targetTension: 8 });
    engine.moveBeat(db, pid, b2.id, 'up', owner);
    const ordered = engine.listBeats(db, pid, 'ch_103');
    assert.equal(ordered[0].id, b2.id);
    assert.equal(ordered[1].id, b1.id);

    const packet = engine.buildContextPacket(db, pid, 'ch_103');
    assert.equal(packet.blueprint.pov, 'First Person');
    assert.equal(packet.beats.length, 2);
    assert.equal(packet.beats[0].title, 'Gate confrontation');

    engine.deleteBeat(db, pid, b1.id, owner);
    const afterDel = engine.listBeats(db, pid, 'ch_103');
    assert.equal(afterDel.length, 1);
    assert.equal(afterDel[0].seq, 1);

    // Word-level diff accuracy
    const diff = engine.computeDraftDiff('Mara stood by the stone.', 'Mara waited by the dark stone.');
    assert.ok(diff.some(d => d.type === 'del' && d.text.includes('stood')));
    assert.ok(diff.some(d => d.type === 'add' && d.text.includes('waited')));
    assert.ok(diff.some(d => d.type === 'add' && d.text.includes('dark')));

    // Claim-to-Canon atomic promotion (ChapterAccepted + FactAsserted in same revision)
    const ch104 = engine.createChapter(db, pid, owner, { storyPosition: 104, title: 'The northern gate' });
    const dr104 = engine.saveDraft(db, pid, ch104.id, owner, {
      content: 'Elder Lin of Water perished at the gate before dawn.',
      expectedVersion: 1
    });
    const extracted = engine.extractCandidateClaims(db, pid, dr104.content);
    assert.ok(extracted.some(c => c.subject_id === 'ent_0088' && c.predicate === 'liveness' && c.object_value === 'dead'));

    const val104 = engine.validateDraft(db, pid, ch104.id, dr104.id);
    assert.equal(val104.report.overall_status, 'PASS');

    const cs104 = engine.stageChapterChangeSet(db, pid, ch104.id, dr104.id, val104.report.id, owner, extracted);
    engine.approveChangeSet(db, pid, cs104.id, owner, { decision: 'APPROVED', rationale: 'Promote Elder Lin death to canon' });
    const headRev = engine.getProject(db, pid).canonical_revision;
    const cmt104 = engine.commitChangeSet(db, pid, { changeSetId: cs104.id, expectedRevision: headRev, idempotencyKey: 'idem-claim-104' }, owner);
    assert.equal(cmt104.commit.revision, headRev + 1);

    const facts104 = engine.queryFactsAt(db, pid, 104, cmt104.commit.revision);
    assert.ok(facts104.some(f => f.subject_id === 'ent_0088' && f.predicate === 'liveness' && f.object_value === 'dead'));
    const evts = db.prepare('SELECT type FROM domain_events WHERE project_id = ? AND revision = ? ORDER BY event_index ASC').all(pid, cmt104.commit.revision);
    assert.deepEqual(evts.map(e => e.type), ['ChapterAccepted', 'FactAsserted']);
  });

  await t.test('9. Cloud AI multi-provider 429 failover, span rewrite Blueprint compilation & clean sidebar markup', async () => {
    const rateLimitedLlm = http.createServer((req, res) => {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'rate_limit_exceeded' }));
    });
    const backupLlm = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: 'Mara waited silently.' } }],
        usage: { prompt_tokens: 40, completion_tokens: 5 }
      }));
    });
    await new Promise(r => rateLimitedLlm.listen(0, '127.0.0.1', r));
    await new Promise(r => backupLlm.listen(0, '127.0.0.1', r));
    const port429 = rateLimitedLlm.address().port;
    const portOk = backupLlm.address().port;

    const savedEnv = {};
    const keys = ['PALIMPSEST_LLM_API_KEY', 'PALIMPSEST_LLM_URL', 'GROQ_API_KEY', 'GROQ_API_URL', 'CEREBRAS_API_KEY', 'GEMINI_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY'];
    for (const k of keys) savedEnv[k] = process.env[k];

    try {
      for (const k of keys) delete process.env[k];
      process.env.PALIMPSEST_LLM_API_KEY = 'primary-rate-limited';
      process.env.PALIMPSEST_LLM_URL = `http://127.0.0.1:${port429}/v1/chat/completions`;
      process.env.GROQ_API_KEY = 'backup-groq-key';
      process.env.GROQ_API_URL = `http://127.0.0.1:${portOk}/openai/v1/chat/completions`;

      const suggestion = await suggestSpanRewrite(db, pid, 'ch_103', owner, {
        selectedText: 'Mara stood.',
        instruction: 'Tighten'
      });
      assert.equal(suggestion.candidate, 'Mara waited silently.');
      assert.match(suggestion.provider, /^groq:/);
    } finally {
      for (const k of keys) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
      await new Promise(r => rateLimitedLlm.close(r));
      await new Promise(r => backupLlm.close(r));
    }

    const loginRes = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=owner%40test.local&password=testpass123',
      redirect: 'manual'
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];
    const valRes = await fetch(`${base}/p/${pid}/validation`, { headers: { Cookie: cookie } });
    assert.equal(valRes.status, 200);
    const valHtml = await valRes.text();
    const primaryNavMatch = valHtml.match(/<div class="nav-group" style="margin-top:8px">([\s\S]*?)<\/div>/);
    assert.ok(primaryNavMatch, 'Primary navigation group missing');
    assert.match(primaryNavMatch[1], new RegExp(`/p/${pid}/doubt`));
    assert.match(valHtml, /class="small sidebar-btn"/);
    assert.doesNotMatch(valHtml, /color:#d7ddcb/);
  });

  await t.test('10. Console filters legacy streaming spam, renders collapsible Run Trace, and prunes FAILED/CANCELED runs', async () => {
    const loginRes = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=owner%40test.local&password=testpass123',
      redirect: 'manual'
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const stagedRunId = 'run_11223344aabbccdd';
    const failedRunId = 'run_ffeeddccbbaa9988';
    const nowIso = new Date().toISOString();
    const insRun = db.prepare(
      'INSERT INTO runs (id,project_id,chapter_id,base_draft_id,snapshot_revision,provider,mode,prompt,status,stage,attempts,max_attempts,reserved_micros,actual_micros,cancel_requested,actor_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    );
    insRun.run(stagedRunId, pid, 'ch_103', null, 11, 'groq:llama-3.3-70b-versatile', 'consistent', '', 'STAGED', 'STAGED', 1, 3, 0, 0, 0, owner.id, nowIso, nowIso);
    insRun.run(failedRunId, pid, 'ch_103', null, 11, 'groq:llama-3.3-70b-versatile', 'consistent', '', 'FAILED', 'FAILED', 1, 3, 0, 0, 0, owner.id, nowIso, nowIso);

    const insEvt = db.prepare('INSERT INTO run_events (run_id,seq,type,message,payload_json,created_at) VALUES (?,?,?,?,?,?)');
    insEvt.run(stagedRunId, 1, 'run.accepted', 'Run accepted.', '{}', nowIso);
    insEvt.run(stagedRunId, 2, 'prose.delta', 'Streaming from groq:llama-3.3-70b-versatile (10 words so far): "legacy"', '{}', nowIso);
    insEvt.run(stagedRunId, 3, 'run.staged', 'Validation passed on attempt 1.', '{}', nowIso);

    const consoleRes = await fetch(`${base}/p/${pid}/console?run=${stagedRunId}`, { headers: { Cookie: cookie } });
    assert.equal(consoleRes.status, 200);
    const consoleHtml = await consoleRes.text();
    assert.doesNotMatch(consoleHtml, /Streaming from groq/);
    assert.match(consoleHtml, /Run Trace/);
    assert.match(consoleHtml, /id="run-milestone-count">2</);
    assert.match(consoleHtml, /Clear failed/);
    assert.match(consoleHtml, /Ch 103 · #112233/);

    const csrf = consoleHtml.match(/name="_csrf" value="([^"]+)"/)[1];
    const pruneRes = await fetch(`${base}/p/${pid}/runs/prune`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
      body: `_csrf=${encodeURIComponent(csrf)}`,
      redirect: 'manual'
    });
    assert.equal(pruneRes.status, 303);

    const remainingFailed = db.prepare("SELECT COUNT(*) AS n FROM runs WHERE project_id = ? AND status IN ('FAILED','CANCELED')").get(pid).n;
    const keptStaged = db.prepare('SELECT id FROM runs WHERE id = ?').get(stagedRunId);
    assert.equal(remainingFailed, 0);
    assert.ok(keptStaged);
  });

  await t.test('11. Collapsible sidebar, chapter reset/delete, story restart (keepWorld & full wipe), and project deletion', async () => {
    const loginRes = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=owner%40test.local&password=testpass123',
      redirect: 'manual'
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const archRes = await fetch(`${base}/p/${pid}/architect?flash=Hello&ftype=ok`, { headers: { Cookie: cookie } });
    assert.equal(archRes.status, 200);
    const archHtml = await archRes.text();
    assert.match(archHtml, /data-toggle-sidebar/);
    assert.match(archHtml, /palimpsest_sidebar_collapsed/);
    assert.match(archHtml, /drawer-story-reset/);
    assert.match(archHtml, /drawer-chapter-manage/);
    assert.match(archHtml, /data-dismiss-flash/);
    const returnInput = archHtml.match(/name="return_to" value="([^"]+)"/);
    assert.ok(returnInput, 'Expected return_to hidden input');
    assert.doesNotMatch(returnInput[1], /flash=Hello/);

    const cssRes = await fetch(`${base}/static/atelier.css`);
    assert.equal(cssRes.headers.get('cache-control'), 'no-store, max-age=0');

    const csrf = archHtml.match(/name="_csrf" value="([^"]+)"/)[1];
    const ch104 = db.prepare('SELECT id FROM chapters WHERE project_id = ? AND story_position = 104').get(pid);
    assert.ok(ch104, 'Committed chapter 104 should exist from subtest 8');

    // Reset a committed chapter back to blank draft while keeping canonical history
    const resetChRes = await fetch(`${base}/p/${pid}/chapters/${ch104.id}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
      body: `_csrf=${encodeURIComponent(csrf)}&clear_beats=0`,
      redirect: 'manual'
    });
    assert.equal(resetChRes.status, 303);
    const ch104AfterReset = db.prepare('SELECT status FROM chapters WHERE id = ?').get(ch104.id);
    const ch104Latest = engine.getLatestDraft(db, ch104.id);
    assert.equal(ch104AfterReset.status, 'draft');
    assert.equal(ch104Latest.content, '');

    // Delete committed/reset chapter cleanly without FK violations
    const delChRes = await fetch(`${base}/p/${pid}/chapters/${ch104.id}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
      body: `_csrf=${encodeURIComponent(csrf)}`,
      redirect: 'manual'
    });
    assert.equal(delChRes.status, 303);
    assert.equal(db.prepare('SELECT id FROM chapters WHERE id = ?').get(ch104.id), undefined);

    // Restart story keeping Blueprint, World Bible & Rules
    const restartKeepRes = await fetch(`${base}/p/${pid}/restart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
      body: `_csrf=${encodeURIComponent(csrf)}&keep_world=1`,
      redirect: 'manual'
    });
    assert.equal(restartKeepRes.status, 303);
    assert.equal(engine.getProject(db, pid).canonical_revision, 1);
    assert.ok(db.prepare('SELECT COUNT(*) AS n FROM entities WHERE project_id = ?').get(pid).n >= 4);
    assert.equal(engine.getBlueprint(db, pid).pov, 'First Person');
    const keptChapters = db.prepare('SELECT * FROM chapters WHERE project_id = ?').all(pid);
    assert.equal(keptChapters.length, 1);
    assert.equal(keptChapters[0].title, 'Chapter 1');

    // Restart story with full blank wipe (keep_world=0) & optional new book title
    const restartWipeRes = await fetch(`${base}/p/${pid}/restart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
      body: `_csrf=${encodeURIComponent(csrf)}&keep_world=0&new_title=${encodeURIComponent('A Fresh Horizon')}`,
      redirect: 'manual'
    });
    assert.equal(restartWipeRes.status, 303);
    assert.equal(engine.getProject(db, pid).title, 'A Fresh Horizon');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM entities WHERE project_id = ?').get(pid).n, 0);
    assert.equal(engine.getBlueprint(db, pid).pov, 'Close Third');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM rules WHERE project_id = ?').get(pid).n, 4);

    // Delete entire workspace permanently without FK or FTS5 errors
    const delProjRes = await fetch(`${base}/p/${pid}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
      body: `_csrf=${encodeURIComponent(csrf)}&confirm_delete=1`,
      redirect: 'manual'
    });
    assert.equal(delProjRes.status, 303);
    assert.equal(delProjRes.headers.get('location').split('?')[0], '/');
    assert.equal(db.prepare('SELECT id FROM projects WHERE id = ?').get(pid), undefined);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM search_docs WHERE project_id = ?').get(pid).n, 0);
  });

  await t.test('12. iOS fluid motion hooks: shared-element seg-thumb, directional route metadata, and speculation rules prefetch', async () => {
    const loginRes = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=owner%40test.local&password=testpass123',
      redirect: 'manual'
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const newPid = engine.createProject(db, owner, { title: 'Motion Test Book', domain: 'narrative' });
    const bpRes = await fetch(`${base}/p/${newPid}/blueprint`, { headers: { Cookie: cookie } });
    assert.equal(bpRes.status, 200);
    const bpHtml = await bpRes.text();
    assert.match(bpHtml, /<html lang="en" data-route-id="blueprint">/);
    assert.match(bpHtml, /type="speculationrules"/);
    const cssMatch = bpHtml.match(/\/static\/atelier\.css\?v=([0-9a-f]{8})/);
    assert.ok(cssMatch, 'Expected versioned atelier.css link');
    assert.match(bpHtml, /\/static\/mpa\.js\?v=[0-9a-f]{8}/);
    assert.equal((bpHtml.match(/class="seg-thumb"/g) || []).length, 2);

    // Versioned asset uses immutable Cache-Control & supports 304 ETag
    const verCssRes = await fetch(`${base}${cssMatch[0]}`);
    assert.equal(verCssRes.status, 200);
    assert.equal(verCssRes.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    const etag = verCssRes.headers.get('etag');
    assert.ok(etag);
    const notModRes = await fetch(`${base}${cssMatch[0]}`, { headers: { 'If-None-Match': etag } });
    assert.equal(notModRes.status, 304);

    // Redesigned /login screen renders clean folio-stack, auth-tabs, password toggle, brand mark & dismissible flash
    const signRes = await fetch(`${base}/login?flash=Signed+out.&ftype=ok`);
    assert.equal(signRes.status, 200);
    const signHtml = await signRes.text();
    assert.match(signHtml, /class="mark"/);
    assert.match(signHtml, /auth-tabs/);
    assert.match(signHtml, /data-folio-stack/);
    assert.match(signHtml, /data-depth="0"/);
    assert.match(signHtml, /data-auth-switch="register"/);
    assert.match(signHtml, /data-toggle-password/);
    assert.match(signHtml, /data-dismiss-flash/);
  });

  await t.test('13. On-the-go AI ideation (/ai/ideate & /p/:pid/ai/ideate) + server-stored Cloud AI keys', async () => {
    const loginRes = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=owner%40test.local&password=testpass123',
      redirect: 'manual'
    });
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const setupRes = await fetch(`${base}/setup`, { headers: { Cookie: cookie } });
    assert.equal(setupRes.status, 200);
    const setupHtml = await setupRes.text();
    assert.match(setupHtml, /data-ai-ideate/);
    assert.match(setupHtml, /data-spark-preset/);
    assert.match(setupHtml, /drawer-cloud-ai/);
    const csrf = setupHtml.match(/name="_csrf" value="([^"]+)"/)[1];

    // 1. Offline built-in ideation works out of the box with zero cloud keys
    const ideaOfflineRes = await fetch(`${base}/ai/ideate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ scope: 'setup', seed: 'harbor mystery', variant: 0, context: { domain: 'narrative' } })
    });
    assert.equal(ideaOfflineRes.status, 200);
    const ideaOffline = await ideaOfflineRes.json();
    assert.equal(ideaOffline.ok, true);
    assert.equal(ideaOffline.live, false);
    assert.equal(ideaOffline.fields.domain, 'narrative');
    assert.ok(ideaOffline.fields.title.includes('Harbor Mystery'));
    assert.ok(ideaOffline.fields.firstRule.length > 10);

    // 1b. Xianxia / Xuanhuan / Cultivation spark returns tailored domain-locked setup + cultivation rules
    const cultRes = await fetch(`${base}/ai/ideate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ scope: 'setup', seed: 'xianxia immortal cultivation', variant: 0, context: { domain: 'narrative' } })
    });
    assert.equal(cultRes.status, 200);
    const cultIdea = await cultRes.json();
    assert.equal(cultIdea.fields.domain, 'narrative');
    assert.ok(Array.isArray(cultIdea.fields.extraRules) && cultIdea.fields.extraRules.length >= 1);
    assert.match(cultIdea.fields.firstRule, /spirit|artifact|pill|talisman/i);

    const litrpgRes = await fetch(`${base}/ai/ideate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ scope: 'setup', seed: 'litrpg system dungeon tower', variant: 0, context: { domain: 'narrative', rule_count: 4, open_rules: [{ mode: 'progression_cap' }, { mode: 'state_gate' }, { mode: 'chapter_lock' }, { mode: 'lexical_guard' }] } })
    });
    assert.equal(litrpgRes.status, 200);
    const litrpgIdea = await litrpgRes.json();
    assert.equal(litrpgIdea.fields.domain, 'narrative');
    assert.equal(litrpgIdea.fields.extraRules.length, 4, 'Expected exact 4 rules matching 4 open continuity rule tabs');
    assert.equal(litrpgIdea.fields.extraRules[0].rule_mode, 'progression_cap');
    assert.equal(litrpgIdea.fields.extraRules[1].rule_mode, 'state_gate');
    assert.equal(litrpgIdea.fields.extraRules[2].rule_mode, 'chapter_lock');
    assert.equal(litrpgIdea.fields.extraRules[3].rule_mode, 'lexical_guard');

    const zeroRulesRes = await fetch(`${base}/ai/ideate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({ scope: 'setup', seed: 'noir mystery', variant: 0, context: { domain: 'narrative', rule_count: 0 } })
    });
    assert.equal((await zeroRulesRes.json()).fields.extraRules.length, 0);

    // 1c. Structured rule modes (state_gate, progression_cap, chapter_lock) execute deterministically in validateDraft
    const ruleTestPid = engine.createProject(db, owner, {
      title: 'Structured Continuity Gate Test',
      domain: 'narrative',
      extraRules: [
        { name: 'Realm Cap Gate', rule_mode: 'progression_cap', severity: 'BLOCKING', target_predicate: 'cultivation_realm', trigger_verbs: 'cast, unleash', description: 'Cannot cast above canonical realm.' },
        { name: 'Sealed Meridian Gate', rule_mode: 'state_gate', severity: 'BLOCKING', target_predicate: 'status', blocked_values: 'sealed, crippled', trigger_verbs: 'channel, fly', description: 'Sealed disciples cannot channel.' },
        { name: 'Final Twist Lock', rule_mode: 'chapter_lock', severity: 'REVIEW', unlock_chapter: 5, forbidden_phrase: 'emperor secret', description: 'Locked until Ch 5.' }
      ]
    });
    const ruleTestCh = db.prepare('SELECT id FROM chapters WHERE project_id = ? LIMIT 1').get(ruleTestPid);
    const { entity: disciple } = engine.quickTrackElement(db, ruleTestPid, owner, {
      name: 'Lin Wuyue', kind: 'Character', predicate: 'cultivation_realm', objectValue: 'Qi Condensation', validFrom: 1
    });
    engine.addFact(db, ruleTestPid, owner, { subjectId: disciple.id, predicate: 'status', objectValue: 'sealed', validFrom: 1 });
    const violatingDraft = engine.saveDraft(db, ruleTestPid, ruleTestCh.id, owner, {
      content: 'Lin Wuyue tried to channel spiritual energy and cast a Nascent Soul sword formation while whispering the emperor secret.',
      expectedVersion: 1
    });
    const gateVal = engine.validateDraft(db, ruleTestPid, ruleTestCh.id, violatingDraft.id);
    assert.equal(gateVal.report.overall_status, 'FAIL');
    assert.ok(gateVal.findings.some(f => f.rule_name === 'Realm Cap Gate' && f.status === 'FAIL'), 'progression_cap must catch Qi Condensation invoking Nascent Soul');
    assert.ok(gateVal.findings.some(f => f.rule_name === 'Sealed Meridian Gate' && f.status === 'FAIL'), 'state_gate must catch status=sealed performing channel');
    assert.ok(gateVal.findings.some(f => f.rule_name === 'Final Twist Lock' && f.status === 'FAIL'), 'chapter_lock must catch locked phrase at Ch 1 < Ch 5');

    // 1d. Dynamic multi-genre custom attributes & custom tier_order (Sci-Fi clearance + Mystery AI Rule Guide)
    const scifiPid = engine.createProject(db, owner, {
      title: 'Orbital Clearance Test',
      domain: 'narrative',
      extraRules: [
        {
          name: 'Bridge Command Clearance',
          rule_mode: 'progression_cap',
          severity: 'BLOCKING',
          target_predicate: 'clearance',
          tier_order: 'Cadet, Ensign, Lieutenant, Captain',
          trigger_verbs: 'override, scuttle',
          description: 'Lower officers cannot execute Captain-tier overrides.'
        }
      ]
    });
    const scifiCh = db.prepare('SELECT id FROM chapters WHERE project_id = ? LIMIT 1').get(scifiPid);
    engine.quickTrackElement(db, scifiPid, owner, {
      name: 'Mara Sol', kind: 'Character', predicate: 'clearance', objectValue: 'Ensign', validFrom: 1
    });
    const scifiDraft = engine.saveDraft(db, scifiPid, scifiCh.id, owner, {
      content: 'Mara Sol stepped to the helm to override the Captain reactor lock.',
      expectedVersion: 1
    });
    const scifiVal = engine.validateDraft(db, scifiPid, scifiCh.id, scifiDraft.id);
    assert.equal(scifiVal.report.overall_status, 'FAIL');
    assert.ok(scifiVal.findings.some(f => f.rule_name === 'Bridge Command Clearance' && f.status === 'FAIL'));

    const guidedRuleRes = await fetch(`${base}/ai/ideate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
      body: JSON.stringify({
        scope: 'rule',
        seed: 'Do not reveal the true culprit before chapter 8',
        variant: 0,
        context: { domain: 'narrative', genre_hint: 'Mystery & Noir', draft_rule: { severity: 'BLOCKING' } }
      })
    });
    const guidedRule = await guidedRuleRes.json();
    assert.equal(guidedRule.fields.rule_mode, 'chapter_lock');
    assert.equal(guidedRule.fields.unlock_chapter, 8);
    assert.equal(guidedRule.fields.severity, 'BLOCKING');
    assert.match(setupHtml, /MULTI-GENRE CONTINUITY BLUEPRINT LIBRARY/);

    // 2. Owner saves a Cloud AI key via /settings/ai-keys; raw secret is never rendered in HTML
    const mockCloud = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              title: 'Mara discovers the hidden salt seal',
              target_tension: 8,
              characters_text: 'Mara Venn',
              items_text: 'Heavenly Sword',
              detail: 'Mara uncovers an older inscription beneath the bridge.'
            })
          }
        }],
        usage: { prompt_tokens: 80, completion_tokens: 32 }
      }));
    });
    await new Promise(r => mockCloud.listen(0, '127.0.0.1', r));
    const cloudPort = mockCloud.address().port;
    const prevGroqUrl = process.env.GROQ_API_URL;
    process.env.GROQ_API_URL = `http://127.0.0.1:${cloudPort}/openai/v1/chat/completions`;

    try {
      const saveKeyRes = await fetch(`${base}/settings/ai-keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
        body: `_csrf=${encodeURIComponent(csrf)}&key_groq=gsk_supersecretkey999&return_to=%2Fsetup`,
        redirect: 'manual'
      });
      assert.equal(saveKeyRes.status, 303);

      const setupAfterHtml = await (await fetch(`${base}/setup`, { headers: { Cookie: cookie } })).text();
      assert.doesNotMatch(setupAfterHtml, /gsk_supersecretkey999/);
      assert.match(setupAfterHtml, /gsk_••••999/);

      // 3. Project-scoped live Cloud AI ideation (/p/:pid/ai/ideate) populates structured beat fields
      const ideaProjId = engine.createProject(db, owner, { title: 'Ideation Book', domain: 'narrative' });
      const ch = db.prepare('SELECT id FROM chapters WHERE project_id = ? LIMIT 1').get(ideaProjId);
      const liveBeatRes = await fetch(`${base}/p/${ideaProjId}/ai/ideate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
        body: JSON.stringify({ scope: 'beat', seed: 'bridge discovery', variant: 0, context: { chapter_id: ch.id } })
      });
      assert.equal(liveBeatRes.status, 200);
      const liveBeat = await liveBeatRes.json();
      assert.equal(liveBeat.ok, true);
      assert.equal(liveBeat.live, true);
      assert.equal(liveBeat.fields.title, 'Mara discovers the hidden salt seal');
      assert.equal(liveBeat.fields.target_tension, 8);

      // 4. Local Llama toggle + /ai/local-models discovery + Gemini 3.8 model upgrade & triadic CSS check
      const mockLocalLlama = http.createServer((req, res) => {
        if (req.url === '/api/tags') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ models: [{ name: 'llama3.2:latest' }, { name: 'qwen3.5:4b' }] }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          message: { content: JSON.stringify({ title: 'The Harbour Ledger', story_position: 2, location: 'Old Pier' }) },
          prompt_eval_count: 42,
          eval_count: 19
        }));
      });
      await new Promise(r => mockLocalLlama.listen(0, '127.0.0.1', r));
      const localPort = mockLocalLlama.address().port;

      try {
        // Legacy gemini-2.5-flash automatically resolves to gemini-3.8-flash
        db.prepare("INSERT OR REPLACE INTO studio_ai_keys (provider_id, api_key, model, enabled, updated_at) VALUES ('gemini', 'AIzaTestKey12345', 'gemini-2.5-flash', 1, '2026-01-01T00:00:00Z')").run();
        const consoleHtml = await (await fetch(`${base}/p/${ideaProjId}/console`, { headers: { Cookie: cookie } })).text();
        assert.match(consoleHtml, /gemini-3\.8-flash/);
        assert.doesNotMatch(consoleHtml, /gemini-2\.5-flash/);

        // Enable Local Llama via /settings/ai-keys and verify live local routing
        const enableLocalRes = await fetch(`${base}/settings/ai-keys`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
          body: `_csrf=${encodeURIComponent(csrf)}&local_llama_form=1&enable_local_llama=1&model_local_llama=llama3.2%3Alatest&url_local_llama=${encodeURIComponent(`http://127.0.0.1:${localPort}`)}&clear_groq=1&clear_gemini=1`,
          redirect: 'manual'
        });
        assert.equal(enableLocalRes.status, 303);

        const localChRes = await fetch(`${base}/p/${ideaProjId}/ai/ideate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
          body: JSON.stringify({ scope: 'chapter', seed: 'pier watch', variant: 0 })
        });
        assert.equal(localChRes.status, 200);
        const localCh = await localChRes.json();
        assert.equal(localCh.live, true);
        assert.equal(localCh.provider, 'Local Llama · llama3.2:latest');
        assert.equal(localCh.fields.title, 'The Harbour Ledger');

        const discRes = await fetch(`${base}/ai/local-models`, { headers: { Cookie: cookie } });
        assert.equal(discRes.status, 200);

        const cssText = await (await fetch(`${base}/static/atelier.css`)).text();
        assert.match(cssText, /--stamp-walnut:\s*#6d4728/);
        assert.match(cssText, /html\[data-theme="dark"\]/);
        assert.doesNotMatch(cssText, /#1e4368|#7db4ec|#b23b26|#faeae6/i);

        // 5. Online / Server Llama (remote_llama) + Intelligent Dark Mode toggle + Upgraded Review/Canon UI
        const remoteSave = await fetch(`${base}/settings/ai-keys`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
          body: `_csrf=${encodeURIComponent(csrf)}&local_llama_form=1&url_remote_llama=${encodeURIComponent(`http://127.0.0.1:${cloudPort}/v1/chat/completions`)}&key_remote_llama=rmt_secret_42&model_remote_llama=meta-llama%2FLlama-3.3-70B-Instruct-Turbo`,
          redirect: 'manual'
        });
        assert.equal(remoteSave.status, 303);
        const doubtHtml = await (await fetch(`${base}/p/${ideaProjId}/doubt`, { headers: { Cookie: cookie } })).text();
        assert.match(doubtHtml, /data-theme-toggle/);
        assert.match(doubtHtml, /Server Llama/);
        assert.match(doubtHtml, /APPROVAL QUEUE/);

        // 6. Write Studio Chapter Radar auto-discovery + quick-fact tracking + typography/sheet/word-goal prefs
        const scanProse = `The storm battered the study windows as Elias Thorne unwrapped the velvet satchel on the mahogany desk. Clara Vane pulled out the map pointing toward the Harbour vault and reached for the quill.`;
        const scanRes = await fetch(`${base}/p/${ideaProjId}/manuscript/scan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
          body: JSON.stringify({ chapter_id: ch.id, content: scanProse })
        });
        assert.equal(scanRes.status, 200);
        const scanJson = await scanRes.json();
        assert.ok(scanJson.radar.characters.some(c => c.name === 'Elias Thorne'));
        assert.ok(scanJson.radar.characters.some(c => c.name === 'Clara Vane'));
        assert.ok(scanJson.radar.items.some(i => /satchel|map|quill/i.test(i.name)));
        assert.ok(scanJson.radar.objects.some(o => /desk|window/i.test(o.name)));
        assert.ok(scanJson.radar.places.some(p => /vault|study/i.test(p.name)));
        assert.equal(scanJson.radar.scenes.length, 1);

        const qfRes = await fetch(`${base}/p/${ideaProjId}/manuscript/quick-fact`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
          body: JSON.stringify({ chapter_id: ch.id, valid_from: 1, name: 'Elias Thorne', kind: 'Character', predicate: 'liveness', object_value: 'alive', current_content: scanProse })
        });
        assert.equal(qfRes.status, 200);
        const qfJson = await qfRes.json();
        assert.ok(qfJson.activeFacts.some(f => f.subject_name === 'Elias Thorne' && f.object_value === 'alive'));

        const prefsRes = await fetch(`${base}/p/${ideaProjId}/manuscript/prefs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
          body: JSON.stringify({ chapter_id: ch.id, target_words: 1850, font_style: 'garamond', sheet_style: 'ruled' })
        });
        assert.equal(prefsRes.status, 200);
        const prefsJson = await prefsRes.json();
        assert.equal(prefsJson.chapter.target_words, 1850);
        assert.equal(prefsJson.blueprint.font_style, 'garamond');
        assert.equal(prefsJson.blueprint.sheet_style, 'ruled');
        assert.ok(prefsJson.undoId, 'Expected undoId from prefs update');

        // 7. Universal Undo (/undo) reverses prefs, quick-fact tracking, and even full workspace deletion!
        const undoPrefsRes = await fetch(`${base}/undo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
          body: JSON.stringify({ undo_id: prefsJson.undoId })
        });
        assert.equal(undoPrefsRes.status, 200);
        assert.equal(engine.getBlueprint(db, ideaProjId).font_style, 'literary');

        // Delete workspace and immediately undo deletion — restoring project, chapters, and world entities!
        const delIdeaProj = await fetch(`${base}/p/${ideaProjId}/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
          body: `_csrf=${encodeURIComponent(csrf)}&confirm_delete=1`,
          redirect: 'manual'
        });
        assert.equal(delIdeaProj.status, 303);
        const delLoc = delIdeaProj.headers.get('location');
        const delUndoMatch = delLoc.match(/undo=([^&]+)/);
        assert.ok(delUndoMatch, 'Expected undo token on workspace deletion redirect');
        assert.equal(db.prepare('SELECT id FROM projects WHERE id = ?').get(ideaProjId), undefined);

        const undoDelRes = await fetch(`${base}/undo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
          body: `_csrf=${encodeURIComponent(csrf)}&undo_id=${delUndoMatch[1]}`,
          redirect: 'manual'
        });
        assert.equal(undoDelRes.status, 303);
        assert.equal(engine.getProject(db, ideaProjId).title, 'Ideation Book');
        assert.ok(db.prepare('SELECT * FROM entities WHERE project_id = ? AND canonical_name = ?').get(ideaProjId, 'Elias Thorne'));

        // 8. Regression checks: failed RBAC does NOT record phantom undo; open-redirect //evil.com is blocked; Object ideation works
        const readerLogin = await fetch(`${base}/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'email=reader%40test.local&password=testpass123',
          redirect: 'manual'
        });
        const readerCookie = readerLogin.headers.get('set-cookie').split(';')[0];
        const readerShelf = await (await fetch(`${base}/`, { headers: { Cookie: readerCookie } })).text();
        const readerCsrf = readerShelf.match(/name="_csrf" value="([^"]+)"/)[1];
        const undoBefore = db.prepare('SELECT COUNT(*) AS n FROM action_undo_log WHERE user_id = ?').get('usr_reader').n;
        const forbiddenRestart = await fetch(`${base}/p/proj_test_curriculum/restart`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', Cookie: readerCookie },
          body: `_csrf=${encodeURIComponent(readerCsrf)}&keep_world=1`
        });
        assert.equal(forbiddenRestart.status, 403);
        const undoAfter = db.prepare('SELECT COUNT(*) AS n FROM action_undo_log WHERE user_id = ?').get('usr_reader').n;
        assert.equal(undoAfter, undoBefore, 'Failed 403 mutation must never write a phantom undo entry');

        const openRedirRes = await fetch(`${base}/tips/reset`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: cookie },
          body: `_csrf=${encodeURIComponent(csrf)}&return_to=${encodeURIComponent('//evil.example.com')}`,
          redirect: 'manual'
        });
        assert.equal(openRedirRes.status, 303);
        assert.ok(!openRedirRes.headers.get('location').startsWith('//'), 'Must reject protocol-relative open redirects');

        const objIdeaRes = await fetch(`${base}/ai/ideate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf },
          body: JSON.stringify({ scope: 'entity', seed: 'brass clock', variant: 0, context: { kind: 'Object' } })
        });
        assert.equal(objIdeaRes.status, 200);
        const objIdea = await objIdeaRes.json();
        assert.equal(objIdea.fields.kind, 'Object');

        // 9. Activity-based streaming watchdog never aborts active token streams & strips <think> blocks
        const { createActivitySignal, stripThinkBlocks } = require('../src/provider');
        assert.equal(stripThinkBlocks('<think>internal planning</think>\n\nThe lantern flickered.'), 'The lantern flickered.');
        const wd = createActivitySignal({ initialMs: 60, idleMs: 60 });
        await new Promise(r => setTimeout(r, 35));
        wd.touch();
        await new Promise(r => setTimeout(r, 35));
        wd.touch();
        await new Promise(r => setTimeout(r, 35));
        assert.equal(wd.signal.aborted, false, 'Active token stream touching watchdog must exceed initialMs without aborting');
        wd.clear();
      } finally {
        await new Promise(r => mockLocalLlama.close(r));
      }
    } finally {
      if (prevGroqUrl === undefined) delete process.env.GROQ_API_URL;
      else process.env.GROQ_API_URL = prevGroqUrl;
      await new Promise(r => mockCloud.close(r));
    }
  });
});
