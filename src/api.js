'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { id, now, sha256, HttpError, toInt, wordCount } = require('./util');
const {
  authenticate, loginWithPassword, registerUser, logout,
  sessionCookie, clearSessionCookie, requirePermission, verifyCsrf
} = require('./auth');
const engine = require('./engine');
const { withUndo, getLatestUndo, executeUndo } = require('./undo');
const {
  discoverLocalModels, getProviderConfig, getStudioAiKeyStatus,
  saveStudioAiKeys, chatCompletion, suggestSpanRewrite, startRun, cancelRun, abortProjectRuns
} = require('./provider');
const { ideate } = require('./ideate');
const { GENRE_LENSES, GENRE_RULE_CATALOG, AUDIENCE_SPECTRUM, getArenaByKey, resolveArenaKey } = require('./rule-catalog');
const { ingestExternalLore, applyLoreBreakdownToProject } = require('./lore-ingest');
const sagaEngine = require('./saga-engine');
const neuroSymbolic = require('./neuro-symbolic');
const evolution = require('./evolution');
const { checkRateLimit } = require('./rate-limit');
const { computeWalkthroughProgress } = require('./views/pages-guide');

function makeJsonLlmRunner(db) {
  const cfg = getProviderConfig(db);
  if (!cfg || !cfg.configured || cfg.kind === 'mock') return null;
  return async ({ systemPrompt, userPrompt }) => {
    const out = await chatCompletion(db, {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.2,
      maxTokens: 1800
    });
    const rawText = String(out?.text || '').trim();
    const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenceMatch ? fenceMatch[1].trim() : rawText;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    return JSON.parse(candidate.slice(start, end + 1));
  };
}

const DIST_INDEX_FILE = path.resolve(__dirname, '..', 'web', 'dist', 'index.html');
function currentSpaBuildVersion() {
  try {
    const st = fs.statSync(DIST_INDEX_FILE);
    return `${Math.trunc(st.mtimeMs)}-${st.size}`;
  } catch {
    return 'dev';
  }
}

function sendJson(res, status, data, headers = {}) {
  const buf = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(buf);
}

function listUserProjects(db, userId) {
  return db.prepare(`
    SELECT p.*, m.role,
      COALESCE((SELECT bp.arena_key FROM project_blueprints bp WHERE bp.project_id = p.id), '') AS arena_key,
      COALESCE((SELECT bp.genre FROM project_blueprints bp WHERE bp.project_id = p.id), '') AS genre,
      COALESCE((SELECT bp.audience FROM project_blueprints bp WHERE bp.project_id = p.id), 'Adult') AS audience,
      COALESCE((SELECT bp.unit_label FROM project_blueprints bp WHERE bp.project_id = p.id), 'Chapter') AS unit_label,
      COALESCE((SELECT bp.index_label FROM project_blueprints bp WHERE bp.project_id = p.id), 'Reference Index') AS index_label,
      COALESCE((SELECT bp.custom_categories_json FROM project_blueprints bp WHERE bp.project_id = p.id), '[]') AS custom_categories_json,
      (SELECT COUNT(*) FROM chapters c WHERE c.project_id = p.id) AS chapter_count,
      (SELECT COUNT(*) FROM curriculum_nodes n WHERE n.project_id = p.id) AS node_count,
      (SELECT COUNT(*) FROM rules r WHERE r.project_id = p.id AND r.enabled = 1) AS rule_count,
      (SELECT COUNT(*) FROM fact_history fh WHERE fh.project_id = p.id AND fh.recorded_to IS NULL) AS fact_count,
      (SELECT COUNT(*) FROM change_sets cs WHERE cs.project_id = p.id AND cs.status IN ('staged','approved')) AS open_changesets,
      (SELECT COALESCE(SUM(MAX(0, p.canonical_revision - cp.applied_revision)), 0) FROM consumer_checkpoints cp WHERE cp.project_id = p.id) AS pending_lag
    FROM projects p JOIN memberships m ON m.project_id = p.id
    WHERE m.user_id = ?
    ORDER BY p.created_at DESC
  `).all(userId).map(p => ({
    ...p,
    unit_label: String(p.unit_label || 'Chapter').trim() || 'Chapter',
    index_label: String(p.index_label || 'Reference Index').trim() || 'Reference Index',
    arena_key: p.domain === 'curriculum'
      ? 'curriculum'
      : (p.arena_key || resolveArenaKey(`${p.genre || ''} ${p.title || ''} ${p.subtitle || ''}`, p.domain))
  }));
}

async function handleApiRequest({ db, req, res, url, pathname, method, readBody }) {
  // Public auth endpoints
  if (pathname === '/api/health' && method === 'GET') {
    const row = db.prepare('SELECT 1 AS ok').get();
    return sendJson(res, 200, {
      ok: Boolean(row?.ok),
      status: 'healthy',
      db: 'connected',
      uptimeSec: Math.round(process.uptime()),
      buildVersion: currentSpaBuildVersion()
    });
  }

  if (pathname === '/api/me' && method === 'GET') {
    const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
    const user = authenticate(db, req);
    if (!user) {
      return sendJson(res, 200, {
        authenticated: false,
        isFirstSetup: userCount === 0,
        buildVersion: currentSpaBuildVersion(),
        ruleCatalog: { lenses: GENRE_LENSES, rules: GENRE_RULE_CATALOG, audiences: AUDIENCE_SPECTRUM }
      });
    }
    const projects = listUserProjects(db, user.id);
    const provider = getProviderConfig(db, '', user.id);
    const aiKeys = getStudioAiKeyStatus(db, user.id);
    const lastUndo = getLatestUndo(db, user.id, url.searchParams.get('project_id') || null);
    return sendJson(res, 200, {
      authenticated: true,
      isFirstSetup: false,
      buildVersion: currentSpaBuildVersion(),
      user: { id: user.id, name: user.name, email: user.email, initials: user.initials, default_role: user.default_role },
      csrf: user.csrf_token,
      projects,
      provider,
      aiKeys,
      lastUndo,
      ruleCatalog: { lenses: GENRE_LENSES, rules: GENRE_RULE_CATALOG, audiences: AUDIENCE_SPECTRUM }
    });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const rl = checkRateLimit(req, 'auth_login', { limit: 25, windowMs: 60_000 });
    if (!rl.allowed) throw new HttpError(429, 'RATE_LIMITED', `Too many sign-in attempts. Try again in ${rl.retryAfterSec}s.`);
    const body = await readBody(req);
    const result = loginWithPassword(db, body.email, body.password);
    if (!result) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    return sendJson(res, 200, {
      ok: true,
      user: { id: result.user.id, name: result.user.name, email: result.user.email, initials: result.user.initials, default_role: result.user.default_role },
      csrf: result.session.csrf_token
    }, { 'Set-Cookie': sessionCookie(result.session.token, undefined, req) });
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const rl = checkRateLimit(req, 'auth_register', { limit: 15, windowMs: 60_000 });
    if (!rl.allowed) throw new HttpError(429, 'RATE_LIMITED', `Too many registration attempts. Try again in ${rl.retryAfterSec}s.`);
    const body = await readBody(req);
    const result = registerUser(db, { name: body.name, email: body.email, password: body.password, role: 'Owner' });
    return sendJson(res, 201, {
      ok: true,
      user: { id: result.user.id, name: result.user.name, email: result.user.email, initials: result.user.initials, default_role: result.user.default_role },
      csrf: result.session.csrf_token
    }, { 'Set-Cookie': sessionCookie(result.session.token, undefined, req) });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const user = authenticate(db, req);
    const body = await readBody(req);
    if (user) verifyCsrf(user, body._csrf || req.headers['x-csrf-token']);
    logout(db, req);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie(req) });
  }

  // All remaining /api/* routes require auth
  const user = authenticate(db, req);
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');

  let body = {};
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    body = await readBody(req);
    verifyCsrf(user, body._csrf || req.headers['x-csrf-token']);
  }

  // Global Studio APIs
  if (pathname === '/api/shelf' && method === 'GET') {
    const projects = listUserProjects(db, user.id);
    let heroExcerpt = '';
    if (projects.length) {
      const dr = db.prepare("SELECT content FROM draft_versions WHERE project_id = ? AND length(trim(content)) > 0 ORDER BY created_at DESC LIMIT 1").get(projects[0].id);
      if (dr) heroExcerpt = dr.content.replace(/\s+/g, ' ').trim().slice(0, 220);
    }
    return sendJson(res, 200, { projects, heroExcerpt });
  }

  if (pathname === '/api/projects' && method === 'POST') {
    const pid = engine.createProject(db, user, {
      title: body.title,
      subtitle: body.subtitle,
      domain: body.domain,
      budgetDollars: body.budgetDollars,
      firstRule: body.firstRule,
      extraRules: Array.isArray(body.extraRules) ? body.extraRules : []
    });
    if (body.domain !== 'curriculum' && body.blueprintDefaults && typeof body.blueprintDefaults === 'object') {
      const curBp = engine.getBlueprint(db, pid);
      const mergedBp = engine.saveBlueprint(db, pid, user, {
        ...curBp,
        ...body.blueprintDefaults
      });
      if (mergedBp.target_chapter_words) {
        db.prepare('UPDATE chapters SET target_words = ? WHERE project_id = ?').run(mergedBp.target_chapter_words, pid);
      }
    }
    let ingestApplied = null;
    if (body.loreBreakdown && typeof body.loreBreakdown === 'object') {
      ingestApplied = applyLoreBreakdownToProject(db, pid, user, body.loreBreakdown, {
        rawLoreText: String(body.rawLoreText || ''),
        replaceChapters: true
      });
    }
    // Dedicated Story & Novel Setup Structure: populate named Characters, Locations, Elements, Ch 1 Plan, Beats & Adaptive Ontology
    if (body.storySetup && typeof body.storySetup === 'object') {
      const ss = body.storySetup;
      const ch1 = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC LIMIT 1').get(pid);
      if (ss.unit_label || ss.index_label || Array.isArray(ss.custom_categories) || ss.custom_genre || ss.courseware_meta) {
        const curBp = engine.getBlueprint(db, pid);
        engine.saveBlueprint(db, pid, user, {
          ...curBp,
          genre: ss.custom_genre ? String(ss.custom_genre).trim() : curBp.genre,
          unit_label: ss.unit_label || curBp.unit_label || 'Chapter',
          index_label: ss.index_label || curBp.index_label || 'Reference Index',
          custom_categories: Array.isArray(ss.custom_categories) ? ss.custom_categories : curBp.custom_categories,
          ...(ss.courseware_meta && typeof ss.courseware_meta === 'object' ? { courseware_meta: ss.courseware_meta } : {})
        });
      }
      if (ch1) {
        engine.updateChapterMeta(db, pid, ch1.id, user, {
          title: ss.chapter_title || ch1.title || 'Chapter 1',
          pov: ss.pov || '',
          location: ss.location || '',
          timeOfDay: ss.time_of_day || '',
          prevSummary: ss.prev_summary || '',
          synopsis: ss.synopsis || '',
          plotMovement: ss.plot_movement || '',
          targetWords: body.blueprintDefaults?.target_chapter_words || 1500
        });
        if (Array.isArray(ss.elements)) {
          for (const el of ss.elements) {
            if (String(el?.name || '').trim()) {
              engine.quickAddChapterElement(db, pid, ch1.id, user, {
                name: el.name,
                kind: el.kind || 'Character',
                subtype: el.subtype || el.chapter_role || '',
                importance: el.importance || undefined,
                presenceMode: el.presence_mode || 'featured',
                chapterRole: el.chapter_role || '',
                initialState: el.initial_state || '',
                targetState: el.target_state || '',
                biology: el.biology || '',
                firstImpression: el.first_impression || '',
                summary: el.summary || ''
              });
            }
          }
        }
        if (Array.isArray(ss.beats)) {
          const validBeats = ss.beats.filter(b => String(b?.title || '').trim());
          if (validBeats.length > 0) {
            engine.replaceChapterBeats(db, pid, ch1.id, user, validBeats);
          }
        }
      }
      if (ss.compile_adaptive !== false) {
        await neuroSymbolic.compileAdaptiveOntologyAndRules(db, pid, {
          concept: `${body.title || ''} ${ss.synopsis || ''}`,
          fast: true,
          apply: true
        }, null);
      }
    } else if (body.courseSetup && typeof body.courseSetup === 'object') {
      const cs = body.courseSetup;
      const curBp = engine.getBlueprint(db, pid);
      const cwMeta = {
        institution: String(cs.institution || '').trim(),
        faculty: String(cs.faculty || '').trim(),
        course_code: String(cs.course_code || '').trim(),
        level: String(cs.level || '').trim(),
        semester: String(cs.semester || '').trim(),
        credit_units: String(cs.credit_units || '').trim(),
        lecturer: String(cs.lecturer || '').trim(),
        synopsis: String(cs.synopsis || '').trim(),
        pedagogy_style: String(cs.pedagogy_style || '').trim(),
        grading_policy: String(cs.grading_policy || '').trim(),
        reading_list: Array.isArray(cs.reading_list) ? cs.reading_list.map(x => String(x || '').trim()).filter(Boolean) : []
      };
      engine.saveBlueprint(db, pid, user, {
        ...curBp,
        arena_key: 'curriculum',
        genre: cwMeta.course_code ? `${cwMeta.course_code} · ${cwMeta.institution || 'University Courseware'}` : (cwMeta.institution || 'University Courseware'),
        premise: cwMeta.synopsis || curBp.premise || '',
        audience: 'Academic / General Non-Fiction',
        unit_label: cs.unit_label || 'Lecture',
        index_label: cs.index_label || 'Syllabus & Glossary',
        courseware_meta: cwMeta
      });
      const createdNodeIds = [];
      if (Array.isArray(cs.modules) && cs.modules.length > 0) {
        const insNode = db.prepare('INSERT INTO curriculum_nodes (id,project_id,seq,title,objective,grade_band,status,lesson_body) VALUES (?,?,?,?,?,?,?,?)');
        cs.modules.slice(0, 16).forEach((mod, idx) => {
          const mTitle = String(mod?.title || '').trim();
          if (!mTitle) return;
          const nid = id('cn');
          const header = [
            cwMeta.institution,
            cwMeta.faculty,
            cwMeta.course_code,
            cwMeta.level,
            cwMeta.semester,
            cwMeta.credit_units
          ].filter(Boolean).join(' · ');
          const starterBody = [
            header ? `${header}\n` : '',
            `# ${mTitle}`,
            mod.objective ? `\n## Learning Objective\n${mod.objective}` : '',
            mod.key_terms ? `\n## Core Concepts, Notation & Definitions\n${mod.key_terms}` : '\n## Core Concepts, Notation & Definitions\n- ',
            mod.worked_example ? `\n## Worked Example / Case Application\n${mod.worked_example}` : '\n## Worked Example / Case Application\n- ',
            mod.reading ? `\n## Required Reading\n${mod.reading}` : '',
            '\n## Tutorial & Review Questions\n1. '
          ].filter(Boolean).join('\n').trim();
          insNode.run(
            nid,
            pid,
            idx + 1,
            mTitle,
            String(mod.objective || '').trim() || `Complete ${mTitle}`,
            String(cwMeta.level || 'Undergraduate').trim(),
            idx === 0 ? 'ready' : 'in_progress',
            starterBody
          );
          createdNodeIds.push(nid);
        });
        for (let i = 0; i < createdNodeIds.length - 1; i += 1) {
          engine.addCurriculumEdge(db, pid, createdNodeIds[i], createdNodeIds[i + 1], user);
        }
      }
      if (Array.isArray(cs.assessments) && cs.assessments.length > 0 && createdNodeIds.length > 0) {
        const insAss = db.prepare('INSERT INTO curriculum_assessments (id,project_id,node_id,prompt,expression,answer_key,distractors_json,a11y_alt) VALUES (?,?,?,?,?,?,?,?)');
        cs.assessments.slice(0, 8).forEach((q, qi) => {
          const prompt = String(q?.prompt || '').trim();
          const ans = String(q?.answer_key || '').trim();
          if (!prompt || !ans) return;
          const targetNodeId = createdNodeIds[Math.min(qi, createdNodeIds.length - 1)];
          insAss.run(
            id('ass'),
            pid,
            targetNodeId,
            prompt,
            String(q.expression || '').trim(),
            ans,
            JSON.stringify([]),
            String(q.a11y_alt || prompt).trim()
          );
        });
      }
      if (Array.isArray(cs.guardrails) && cs.guardrails.length > 0) {
        const insRule = db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
        cs.guardrails.slice(0, 6).forEach((g) => {
          const gName = String(g?.name || '').trim();
          const gDesc = String(g?.description || '').trim();
          if (!gName || !gDesc) return;
          const pType = /prereq/i.test(gName) ? 'curriculum_prerequisite' : 'custom_lexical';
          insRule.run(id('rule'), pid, gName, pType, g.severity || 'REVIEW', gDesc, '{}', 1, 1, now());
        });
      }
    } else if (body.compileAdaptive) {
      await neuroSymbolic.compileAdaptiveOntologyAndRules(db, pid, {
        concept: `${body.title || ''} ${body.subtitle || ''}`,
        fast: true,
        apply: true
      }, null);
    }
    const project = engine.getProject(db, pid);
    const firstCh = db.prepare('SELECT id FROM chapters WHERE project_id = ? ORDER BY story_position ASC LIMIT 1').get(pid);
    const ruleCount = db.prepare('SELECT COUNT(*) AS n FROM rules WHERE project_id = ?').get(pid).n;
    return sendJson(res, 201, { ok: true, projectId: pid, firstChapterId: firstCh?.id || null, project, ruleCount, ingestApplied });
  }

  if (pathname === '/api/ai/ingest-lore' && method === 'POST') {
    const out = await ingestExternalLore(db, {
      projectId: null,
      rawText: String(body.raw_text || ''),
      domain: body.domain || 'narrative',
      arenaHint: String(body.arena_key || ''),
      audienceHint: String(body.audience || ''),
      fast: Boolean(body.fast)
    });
    return sendJson(res, 200, out);
  }

  if (pathname === '/api/undo' && method === 'POST') {
    const out = executeUndo(db, user, {
      undoId: String(body.undo_id || ''),
      projectId: String(body.project_id || '')
    });
    return sendJson(res, 200, { ok: true, ...out });
  }

  if (pathname === '/api/ai/local-models' && method === 'GET') {
    const info = await discoverLocalModels();
    return sendJson(res, 200, info);
  }

  if (pathname === '/api/settings/ai-keys' && method === 'POST') {
    const { result: { config }, undoId } = withUndo(db, {
      userId: user.id,
      scope: 'ai_keys',
      label: 'Updated AI provider configuration',
      returnTo: '/'
    }, () => saveStudioAiKeys(db, user, body));
    return sendJson(res, 200, { ok: true, provider: config, aiKeys: getStudioAiKeyStatus(db), undoId });
  }

  if (pathname === '/api/ai/ideate' && method === 'POST') {
    const out = await ideate(db, {
      projectId: null,
      user,
      scope: String(body.scope || ''),
      seed: String(body.seed || ''),
      variant: body.variant,
      formContext: body.context && typeof body.context === 'object' ? body.context : {}
    });
    return sendJson(res, 200, out);
  }

  if (pathname === '/api/walkthrough' && method === 'GET') {
    const progress = computeWalkthroughProgress(db, user.id);
    return sendJson(res, 200, progress);
  }

  if (pathname === '/api/guide' && method === 'GET') {
    const stats = {
      projects: db.prepare('SELECT COUNT(*) AS n FROM projects p JOIN memberships m ON m.project_id = p.id WHERE m.user_id = ?').get(user.id).n,
      drafts: db.prepare('SELECT COUNT(*) AS n FROM draft_versions d JOIN memberships m ON m.project_id = d.project_id WHERE m.user_id = ?').get(user.id).n,
      events: db.prepare('SELECT COUNT(*) AS n FROM domain_events e JOIN memberships m ON m.project_id = e.project_id WHERE m.user_id = ?').get(user.id).n,
      reports: db.prepare('SELECT COUNT(*) AS n FROM validation_reports r JOIN memberships m ON m.project_id = r.project_id WHERE m.user_id = ?').get(user.id).n
    };
    return sendJson(res, 200, { provider: getProviderConfig(db), stats });
  }

  // Project-scoped APIs: /api/p/:pid/...
  const pm = pathname.match(/^\/api\/p\/([^/]+)(?:\/(.*))?$/);
  if (!pm) throw new HttpError(404, 'API_NOT_FOUND', `Unknown API route: ${pathname}`);

  const pid = decodeURIComponent(pm[1]);
  const sub = pm[2] || 'overview';
  const project = engine.getProject(db, pid);
  const mem = db.prepare('SELECT role FROM memberships WHERE project_id = ? AND user_id = ?').get(pid, user.id);
  const role = mem ? mem.role : 'Reader';

  const resolveChapter = () => {
    const chId = url.searchParams.get('chapter') || body?.chapter_id;
    return (chId && db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chId, pid))
      || db.prepare("SELECT * FROM chapters WHERE project_id = ? ORDER BY CASE WHEN status = 'draft' THEN 0 ELSE 1 END, story_position DESC LIMIT 1").get(pid);
  };

  if (sub === 'overview' && method === 'GET') {
    const chapters = db.prepare(`
      SELECT c.*,
        (SELECT version FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1) AS latest_version,
        (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1) AS latest_content,
        (SELECT COUNT(*) FROM chapter_beats b WHERE b.chapter_id = c.id) AS beat_count
      FROM chapters c WHERE c.project_id = ? ORDER BY c.story_position ASC
    `).all(pid).map(c => ({ ...c, words: wordCount(c.latest_content || '') }));
    const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ? ORDER BY introduced_at ASC').all(pid);
    const openChangesets = db.prepare("SELECT * FROM change_sets WHERE project_id = ? AND status IN ('staged','approved') ORDER BY created_at DESC").all(pid);
    const entityCount = db.prepare('SELECT COUNT(*) AS n FROM entities WHERE project_id = ?').get(pid).n;
    const factCount = db.prepare('SELECT COUNT(*) AS n FROM fact_history WHERE project_id = ? AND recorded_to IS NULL').get(pid).n;
    const ruleCount = db.prepare('SELECT COUNT(*) AS n FROM rules WHERE project_id = ? AND enabled = 1').get(pid).n;
    const blueprint = engine.getBlueprint(db, pid);
    const projections = engine.getProjectionStatus(db, pid);
    const lastUndo = getLatestUndo(db, user.id, pid);
    return sendJson(res, 200, {
      project, role, blueprint, chapters, arcs, openChangesets,
      entityCount, factCount, ruleCount, projections, lastUndo
    });
  }

  if (sub === 'ai/ideate' && method === 'POST') {
    const out = await ideate(db, {
      projectId: pid,
      user,
      scope: String(body.scope || ''),
      seed: String(body.seed || ''),
      variant: body.variant,
      formContext: body.context && typeof body.context === 'object' ? body.context : {}
    });
    return sendJson(res, 200, out);
  }

  // Chapters
  if (sub === 'chapters/batch' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const items = Array.isArray(body.chapters) ? body.chapters.slice(0, 6) : [];
    if (!items.length) throw new HttpError(422, 'VALIDATION_ERROR', 'chapters array is required.');
    const { result: created, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'full_project',
      label: `Plotted ${items.length} chapters`, returnTo: `/p/${pid}/folio`
    }, () => {
      let maxPos = db.prepare('SELECT COALESCE(MAX(story_position), 0) AS m FROM chapters WHERE project_id = ?').get(pid).m;
      return items.map((it) => {
        maxPos += 1;
        const ch = engine.createChapter(db, pid, user, {
          storyPosition: maxPos,
          title: String(it.title || `Chapter ${maxPos}`).trim(),
          location: String(it.location || '').trim()
        });
        if (it.pov || it.target_words) {
          engine.updateChapterMeta(db, pid, ch.id, user, {
            title: ch.title,
            location: ch.location,
            pov: it.pov || '',
            targetWords: it.target_words || 1500
          });
        }
        return ch;
      });
    });
    return sendJson(res, 201, { ok: true, chapters: created, undoId });
  }

  if (sub === 'chapters' && method === 'POST') {
    const { result: ch, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'full_project',
      label: c => `Created Chapter "${c.title}"`, returnTo: `/p/${pid}/folio`
    }, () => engine.createChapter(db, pid, user, {
      storyPosition: body.story_position,
      title: body.title,
      bookLabel: body.book_label || 'Book I',
      pov: body.pov || '',
      location: body.location || ''
    }));
    return sendJson(res, 201, { ok: true, chapter: ch, undoId });
  }

  const chMetaM = sub.match(/^chapters\/([^/]+)\/meta$/);
  if (chMetaM && method === 'POST') {
    const cid = decodeURIComponent(chMetaM[1]);
    const { result: ch, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'meta',
      label: 'Updated chapter story sheet & metadata', returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => engine.updateChapterMeta(db, pid, cid, user, {
      title: body.title,
      pov: body.pov,
      location: body.location,
      timeOfDay: body.time_of_day,
      prevSummary: body.prev_summary,
      synopsis: body.synopsis,
      plotMovement: body.plot_movement,
      chapterSummary: body.chapter_summary,
      targetTension: body.target_tension,
      targetWords: body.target_words
    }));
    return sendJson(res, 200, {
      ok: true,
      chapter: ch,
      prevBridge: neuroSymbolic.getPreviousChapterBridge(db, pid, ch),
      undoId
    });
  }

  const chElemM = sub.match(/^chapters\/([^/]+)\/elements$/);
  if (chElemM && method === 'POST') {
    const cid = decodeURIComponent(chElemM[1]);
    const { result: added, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: () => `Named "${body.name || 'element'}" in chapter`,
      returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => engine.quickAddChapterElement(db, pid, cid, user, {
      name: body.name,
      kind: body.kind,
      subtype: body.subtype,
      importance: body.importance,
      presenceMode: body.presence_mode,
      chapterRole: body.chapter_role,
      initialState: body.initial_state,
      targetState: body.target_state,
      biology: body.biology,
      firstImpression: body.first_impression,
      summary: body.summary
    }));
    return sendJson(res, 201, {
      ok: true,
      entity: added.entity,
      rosterEntry: added.rosterEntry,
      chapterRoster: engine.listChapterRoster(db, pid, cid),
      entities: db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY canonical_name').all(pid),
      chapter: db.prepare('SELECT * FROM chapters WHERE id = ?').get(cid),
      undoId
    });
  }

  const chSynthPrevM = sub.match(/^chapters\/([^/]+)\/synthesize-prev$/);
  if (chSynthPrevM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const cid = decodeURIComponent(chSynthPrevM[1]);
    const curCh = db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(cid, pid);
    if (!curCh) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const bridge = neuroSymbolic.getPreviousChapterBridge(db, pid, { ...curCh, prev_summary: '' });
    const synthesized = bridge.autoSummary || '';
    const { result: updated, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'meta',
      label: 'Synthesized previous chapter summary', returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => engine.updateChapterMeta(db, pid, cid, user, { prevSummary: synthesized }));
    return sendJson(res, 200, {
      ok: true,
      chapter: updated,
      prevBridge: neuroSymbolic.getPreviousChapterBridge(db, pid, updated),
      undoId
    });
  }

  const chResetM = sub.match(/^chapters\/([^/]+)\/reset$/);
  if (chResetM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    abortProjectRuns(db, pid);
    const cid = decodeURIComponent(chResetM[1]);
    const { result: ch, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'full_project',
      label: 'Cleared chapter draft', returnTo: `/p/${pid}/manuscript?chapter=${cid}`
    }, () => engine.resetChapter(db, pid, cid, user, { clearBeats: Boolean(body.clear_beats) }));
    return sendJson(res, 200, { ok: true, chapter: ch, undoId });
  }

  const chDelM = sub.match(/^chapters\/([^/]+)\/delete$/);
  if (chDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    abortProjectRuns(db, pid);
    const cid = decodeURIComponent(chDelM[1]);
    const { result: out, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'full_project',
      label: r => `Deleted Chapter "${r.title}"`, returnTo: `/p/${pid}/folio`
    }, () => engine.deleteChapter(db, pid, cid, user));
    return sendJson(res, 200, { ok: true, ...out, undoId });
  }

  // Unified Studio v3.0 Workbench Payload (Chapters + Manuscript + Beats + Blueprint + World + AI Runs + Gate)
  if (sub === 'workbench' && method === 'GET') {
    const chapters = db.prepare(`
      SELECT c.*,
        (SELECT version FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1) AS latest_version,
        (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1) AS latest_content,
        (SELECT COUNT(*) FROM chapter_beats b WHERE b.chapter_id = c.id) AS beat_count
      FROM chapters c WHERE c.project_id = ? ORDER BY c.story_position ASC
    `).all(pid).map(c => ({ ...c, words: wordCount(c.latest_content || '') }));
    const chapter = resolveChapter();
    const draft = chapter ? engine.getLatestDraft(db, chapter.id) : null;
    const drafts = chapter ? db.prepare('SELECT id, version, content_hash, note, created_at, length(content) AS chars FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 20').all(chapter.id) : [];
    const blueprint = engine.getBlueprint(db, pid);
    const arena = getArenaByKey(blueprint.arena_key, project.domain);
    const beats = chapter ? engine.listBeats(db, pid, chapter.id) : [];
    const chapterRoster = chapter ? engine.listChapterRoster(db, pid, chapter.id) : [];
    const plannedEvents = chapter ? engine.listPlannedEvents(db, pid, chapter.id) : [];
    const prevBridge = chapter ? neuroSymbolic.getPreviousChapterBridge(db, pid, chapter) : null;
    const ontology = neuroSymbolic.listProjectOntology(db, pid);
    const entities = db.prepare('SELECT id, kind, subtype, importance, canonical_name, summary, voice_notes FROM entities WHERE project_id = ? ORDER BY canonical_name ASC').all(pid);
    const activeFacts = chapter ? engine.queryFactsAt(db, pid, chapter.story_position, project.canonical_revision) : [];
    const rules = db.prepare('SELECT id, name, severity, predicate_type, description FROM rules WHERE project_id = ? AND enabled = 1 ORDER BY created_at ASC').all(pid);
    const latestReport = chapter ? db.prepare('SELECT * FROM validation_reports WHERE project_id = ? AND chapter_id = ? ORDER BY created_at DESC LIMIT 1').get(pid, chapter.id) : null;
    const findings = latestReport ? db.prepare('SELECT * FROM findings WHERE report_id = ?').all(latestReport.id) : [];
    const radar = chapter ? engine.analyzeChapterElements(db, pid, chapter, draft?.content || '') : { characters: [], items: [], objects: [], places: [], scenes: [], totalDetected: 0, untrackedCount: 0 };
    const candidateClaims = draft ? engine.extractCandidateClaims(db, pid, draft.content) : [];
    const runs = chapter ? db.prepare('SELECT * FROM runs WHERE project_id = ? AND chapter_id = ? ORDER BY created_at DESC LIMIT 8').all(pid, chapter.id) : [];
    const runId = url.searchParams.get('run');
    const latestRun = (runId && runs.find(r => r.id === runId)) || runs[0] || null;
    const latestResultDraft = latestRun?.result_draft_id
      ? db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(latestRun.result_draft_id)
      : null;
    const runEvents = latestRun ? db.prepare('SELECT * FROM run_events WHERE run_id = ? ORDER BY seq ASC').all(latestRun.id) : [];
    const provider = getProviderConfig(db);
    return sendJson(res, 200, {
      project, role, arena, chapters, chapter, prevBridge, ontology, draft, drafts, blueprint, beats,
      chapterRoster, plannedEvents, entities, activeFacts, rules, latestReport, findings, radar,
      candidateClaims, runs, latestRun, latestResultDraft, runEvents, provider
    });
  }

  // Manuscript / Write Studio
  if (sub === 'manuscript' && method === 'GET') {
    const chapters = db.prepare(`
      SELECT c.*, (SELECT version FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1) AS latest_version
      FROM chapters c WHERE c.project_id = ? ORDER BY c.story_position ASC
    `).all(pid);
    const chapter = resolveChapter();
    const draft = chapter ? engine.getLatestDraft(db, chapter.id) : null;
    const drafts = chapter ? db.prepare('SELECT id, version, content_hash, note, created_at, length(content) AS chars FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 20').all(chapter.id) : [];
    const blueprint = engine.getBlueprint(db, pid);
    const beats = chapter ? engine.listBeats(db, pid, chapter.id) : [];
    const activeFacts = chapter ? engine.queryFactsAt(db, pid, chapter.story_position, project.canonical_revision) : [];
    const latestReport = chapter ? db.prepare('SELECT * FROM validation_reports WHERE project_id = ? AND chapter_id = ? ORDER BY created_at DESC LIMIT 1').get(pid, chapter.id) : null;
    const findings = latestReport ? db.prepare('SELECT * FROM findings WHERE report_id = ?').all(latestReport.id) : [];
    const radar = chapter ? engine.analyzeChapterElements(db, pid, chapter, draft?.content || '') : { characters: [], items: [], objects: [], places: [], scenes: [], totalDetected: 0, untrackedCount: 0 };
    const candidateClaims = draft ? engine.extractCandidateClaims(db, pid, draft.content) : [];
    const provider = getProviderConfig(db);
    return sendJson(res, 200, {
      project, role, chapters, chapter, draft, drafts, blueprint, beats,
      activeFacts, latestReport, findings, radar, candidateClaims, provider
    });
  }

  if (sub === 'manuscript/save' && method === 'POST') {
    const chapter = resolveChapter();
    if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const { result: saved, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: chapter.id, scope: 'draft',
      label: `Saved Ch ${chapter.story_position} draft`, returnTo: `/p/${pid}/manuscript?chapter=${chapter.id}`
    }, () => engine.saveDraft(db, pid, chapter.id, user, {
      content: body.content ?? '',
      expectedVersion: body.expected_version,
      note: body.note || 'Studio edit'
    }));
    const drafts = db.prepare('SELECT id, version, content_hash, note, created_at, length(content) AS chars FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 20').all(chapter.id);
    const radar = engine.analyzeChapterElements(db, pid, chapter, saved.content);
    return sendJson(res, 200, { ok: true, draft: saved, drafts, radar, undoId });
  }

  if (sub === 'manuscript/scan' && method === 'POST') {
    const chapter = resolveChapter();
    if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const radar = engine.analyzeChapterElements(db, pid, chapter, String(body.content ?? ''));
    const activeFacts = engine.queryFactsAt(db, pid, chapter.story_position, project.canonical_revision);
    return sendJson(res, 200, { ok: true, radar, activeFacts });
  }

  if (sub === 'manuscript/quick-fact' && method === 'POST') {
    const chapter = resolveChapter();
    const vf = Math.max(1, toInt(body.valid_from, chapter ? chapter.story_position : 1));
    const { result: out, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: `Tracked "${String(body.name || '').trim()}"`, returnTo: `/p/${pid}/manuscript${chapter ? `?chapter=${chapter.id}` : ''}`
    }, () => engine.quickTrackElement(db, pid, user, {
      name: body.name,
      kind: body.kind || 'Character',
      predicate: body.predicate,
      objectValue: body.object_value,
      validFrom: vf,
      sourceLocator: `Chapter ${vf} Radar`
    }));
    const latestDraft = chapter ? engine.getLatestDraft(db, chapter.id) : null;
    const radar = engine.analyzeChapterElements(db, pid, chapter, String(body.current_content ?? latestDraft?.content ?? ''));
    return sendJson(res, 200, { ok: true, ...out, radar, undoId });
  }

  if (sub === 'manuscript/prefs' && method === 'POST') {
    const chId = body.chapter_id || resolveChapter()?.id || null;
    const { result: out, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: chId, scope: 'meta',
      label: 'Updated sheet & word goal', returnTo: `/p/${pid}/manuscript${chId ? `?chapter=${chId}` : ''}`
    }, () => engine.updateWriterPrefs(db, pid, chId, user, {
      targetWords: body.target_words,
      fontStyle: body.font_style,
      sheetStyle: body.sheet_style
    }));
    return sendJson(res, 200, { ok: true, ...out, undoId });
  }

  if (sub === 'manuscript/ai-repair' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const chapter = resolveChapter();
    if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const draft = engine.getLatestDraft(db, chapter.id);
    if (!draft) throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Draft not found.');
    const initialVal = engine.validateDraft(db, pid, chapter.id, draft.id);
    const failed = (initialVal.findings || []).filter(f => f.status !== 'PASS');
    if (!failed.length) {
      return sendJson(res, 200, { ok: true, repaired: false, draft, report: initialVal.report, findings: initialVal.findings });
    }

    let repairedProse = draft.content;
    const blueprint = engine.getBlueprint(db, pid);

    // Deterministic continuity surgeon pass (instant, exact guarantee against banned phrases, lexical guards, broken items & dead witnesses)
    const activeRules = db.prepare('SELECT * FROM rules WHERE project_id = ? AND enabled = 1').all(pid);
    const rulePhrases = activeRules.flatMap((r) => {
      const cfg = engine.parseRuleConfig(r);
      return String(cfg.forbidden_phrase || '').split(',').map((s) => s.trim()).filter(Boolean);
    });
    const bannedList = [
      ...String(blueprint.banned_phrases || '').split(',').map(s => s.trim()).filter(Boolean),
      ...rulePhrases
    ];
    for (const phrase of bannedList) {
      const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      repairedProse = repairedProse.replace(new RegExp(`(?:,\\s*and\\s+|\\band\\s+)?\\b${esc}\\b[,\\s]*`, 'gi'), ' ');
    }
    repairedProse = repairedProse.replace(/  +/g, ' ').replace(/\s+([.,;!?])/g, '$1').trim();
    const activeFacts = engine.queryFactsAt(db, pid, chapter.story_position, project.canonical_revision);
    for (const f of failed) {
      if (f.excerpt) {
        const cleanExcerpt = String(f.excerpt).trim();
        const relatedFact = f.entity_id ? activeFacts.find(af => af.subject_id === f.entity_id) : null;
        if (relatedFact && cleanExcerpt && repairedProse.includes(cleanExcerpt)) {
          const subj = relatedFact.subject_name;
          const state = relatedFact.object_value;
          const safeSentence = `${subj} remained ${state}, untouched and unusable under the standing record.`;
          repairedProse = repairedProse.replace(cleanExcerpt, safeSentence);
        } else if (/forbidden|banned|locked/i.test(f.message) && cleanExcerpt && repairedProse.includes(cleanExcerpt)) {
          repairedProse = repairedProse.replace(cleanExcerpt, 'The silence held across the chamber, measured and deliberate.');
        }
      }
    }
    if (repairedProse === draft.content) {
      repairedProse = `${draft.content.trimEnd()}\n\n[Editorial Continuity Note resolved at Chapter ${chapter.story_position}.]`;
    }

    const { result: saved, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: chapter.id, scope: 'draft',
      label: `AI-repaired ${failed.length} continuity finding(s)`, returnTo: `/p/${pid}/doubt`
    }, () => engine.saveDraft(db, pid, chapter.id, user, {
      content: repairedProse,
      expectedVersion: draft.version,
      note: 'AI Continuity Gate Repair'
    }));
    const reval = engine.validateDraft(db, pid, chapter.id, saved.id);
    const candidateClaims = engine.extractCandidateClaims(db, pid, saved.content);
    return sendJson(res, 200, { ok: true, repaired: true, draft: saved, ...reval, candidateClaims, undoId });
  }

  if (sub === 'manuscript/validate' && method === 'POST') {
    const chapter = resolveChapter();
    if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const draft = body.draft_id
      ? db.prepare('SELECT * FROM draft_versions WHERE id = ? AND chapter_id = ?').get(body.draft_id, chapter.id)
      : engine.getLatestDraft(db, chapter.id);
    const val = engine.validateDraft(db, pid, chapter.id, draft?.id);
    const candidateClaims = draft ? engine.extractCandidateClaims(db, pid, draft.content) : [];
    return sendJson(res, 200, { ok: true, ...val, candidateClaims });
  }

  if (sub === 'manuscript/span-suggest' && method === 'POST') {
    const chapter = resolveChapter();
    if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const out = await suggestSpanRewrite(db, pid, chapter.id, user, {
      selectedText: body.selected_text,
      instruction: body.instruction,
      surrounding: body.surrounding
    });
    const diff = engine.computeDraftDiff(String(body.selected_text || ''), out.candidate);
    return sendJson(res, 200, { ok: true, ...out, diff });
  }

  if (sub === 'manuscript/span-apply' && method === 'POST') {
    const chapter = resolveChapter();
    if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const { result: saved, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: chapter.id, scope: 'draft',
      label: 'Applied anchored span rewrite', returnTo: `/p/${pid}/manuscript?chapter=${chapter.id}`
    }, () => engine.applySpanRewrite(db, pid, chapter.id, user, {
      baseVersion: body.base_version,
      baseHash: body.base_hash,
      startCp: body.start_cp,
      endCp: body.end_cp,
      selectedHash: body.selected_hash,
      candidate: body.candidate
    }));
    const drafts = db.prepare('SELECT id, version, content_hash, note, created_at, length(content) AS chars FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 20').all(chapter.id);
    const radar = engine.analyzeChapterElements(db, pid, chapter, saved.content);
    return sendJson(res, 200, { ok: true, draft: saved, drafts, radar, undoId });
  }

  if (sub === 'manuscript/diff' && method === 'GET') {
    const chapter = resolveChapter();
    if (!chapter) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const fromVer = toInt(url.searchParams.get('from'), 1);
    const toVer = toInt(url.searchParams.get('to'), 1);
    const dFrom = db.prepare('SELECT * FROM draft_versions WHERE chapter_id = ? AND version = ?').get(chapter.id, fromVer);
    const dTo = db.prepare('SELECT * FROM draft_versions WHERE chapter_id = ? AND version = ?').get(chapter.id, toVer);
    if (!dFrom || !dTo) throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Draft version not found.');
    const diff = engine.computeDraftDiff(dFrom.content, dTo.content);
    return sendJson(res, 200, { ok: true, from: dFrom, to: dTo, diff });
  }

  // Blueprint
  if (sub === 'blueprint/draft-params' && method === 'POST') {
    const curBp = engine.getBlueprint(db, pid);
    const nextParams = body.default_draft_params && typeof body.default_draft_params === 'object'
      ? body.default_draft_params
      : {};
    const { result: blueprint, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'meta',
      label: 'Saved default Parameter Deck settings', returnTo: `/p/${pid}/workbench`
    }, () => engine.saveBlueprint(db, pid, user, {
      ...curBp,
      default_draft_params: nextParams
    }));
    return sendJson(res, 200, { ok: true, blueprint, undoId });
  }

  if (sub === 'blueprint') {
    if (method === 'GET') {
      return sendJson(res, 200, { project, role, blueprint: engine.getBlueprint(db, pid) });
    }
    if (method === 'POST') {
      const { result: blueprint, undoId } = withUndo(db, {
        userId: user.id, projectId: pid, scope: 'meta',
        label: 'Updated Book Blueprint', returnTo: `/p/${pid}/blueprint`
      }, () => engine.saveBlueprint(db, pid, user, body));
      return sendJson(res, 200, { ok: true, blueprint, undoId });
    }
  }

  // Chapter Beat Architect & Dedicated Story Sheet
  if (sub === 'architect' && method === 'GET') {
    const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
    const chapter = resolveChapter();
    const beats = chapter ? engine.listBeats(db, pid, chapter.id) : [];
    const chapterRoster = chapter ? engine.listChapterRoster(db, pid, chapter.id) : [];
    const plannedEvents = chapter ? engine.listPlannedEvents(db, pid, chapter.id) : [];
    const prevBridge = chapter ? neuroSymbolic.getPreviousChapterBridge(db, pid, chapter) : null;
    const ontology = neuroSymbolic.listProjectOntology(db, pid);
    const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY canonical_name').all(pid);
    const facts = chapter ? engine.queryFactsAt(db, pid, chapter.story_position, project.canonical_revision) : [];
    const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ? ORDER BY introduced_at').all(pid);
    const blueprint = engine.getBlueprint(db, pid);
    const arena = getArenaByKey(blueprint.arena_key, project.domain);
    return sendJson(res, 200, {
      project, role, arena, chapters, chapter, prevBridge, ontology,
      beats, chapterRoster, plannedEvents, entities, facts, arcs, blueprint
    });
  }

  if (sub === 'beats' && method === 'POST') {
    const cid = body.chapter_id || resolveChapter()?.id;
    const { result: beat, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'beats',
      label: b => `Added beat "${b.title}"`, returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => engine.addBeat(db, pid, cid, user, {
      title: body.title,
      beatRole: body.beat_role,
      causality: body.causality,
      polarityShift: body.polarity_shift,
      povGoal: body.pov_goal,
      obstacle: body.obstacle,
      detail: body.detail,
      charactersText: body.characters_text,
      itemsText: body.items_text,
      targetTension: body.target_tension
    }));
    const beats = engine.listBeats(db, pid, cid);
    return sendJson(res, 201, { ok: true, beat, beats, undoId });
  }

  if (sub === 'beats/auto-suite' && method === 'POST') {
    const cid = body.chapter_id || resolveChapter()?.id;
    if (!cid) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const idea = await ideate(db, {
      projectId: pid,
      user,
      scope: 'beat_sheet',
      seed: String(body.seed || ''),
      variant: body.variant || 0,
      formContext: { chapter_id: cid, fast: Boolean(body.fast) }
    });
    const proposed = Array.isArray(idea.fields?.beats) ? idea.fields.beats : [];
    const { result: beats, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'beats',
      label: `Generated ${proposed.length}-beat causal breakdown`, returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => engine.replaceChapterBeats(db, pid, cid, user, proposed));
    return sendJson(res, 201, { ok: true, beats, provider: idea.provider, undoId });
  }

  if (sub === 'beats/reorder' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const cid = String(body.chapter_id || '');
    const order = Array.isArray(body.order) ? body.order : [];
    if (!cid || !order.length) throw new HttpError(422, 'VALIDATION_ERROR', 'chapter_id and order array are required.');
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'beats',
      label: 'Reordered scene beats', returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => {
      const upd = db.prepare('UPDATE chapter_beats SET seq = ? WHERE id = ? AND project_id = ? AND chapter_id = ?');
      order.forEach((bid, idx) => upd.run(idx + 1, String(bid), pid, cid));
    });
    const beats = engine.listBeats(db, pid, cid);
    return sendJson(res, 200, { ok: true, beats, undoId });
  }

  const beatMoveM = sub.match(/^beats\/([^/]+)\/move$/);
  if (beatMoveM && method === 'POST') {
    const cid = body.chapter_id;
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'beats',
      label: 'Reordered scene beats', returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => engine.moveBeat(db, pid, beatMoveM[1], body.direction, user));
    const beats = engine.listBeats(db, pid, cid);
    return sendJson(res, 200, { ok: true, beats, undoId });
  }

  const beatDelM = sub.match(/^beats\/([^/]+)\/delete$/);
  if (beatDelM && method === 'POST') {
    const cid = body.chapter_id;
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'beats',
      label: 'Removed scene beat', returnTo: `/p/${pid}/architect?chapter=${cid}`
    }, () => engine.deleteBeat(db, pid, beatDelM[1], user));
    const beats = engine.listBeats(db, pid, cid);
    return sendJson(res, 200, { ok: true, beats, undoId });
  }

  // AI Draft Console
  if (sub === 'console' && method === 'GET') {
    const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
    const chapter = resolveChapter();
    const runId = url.searchParams.get('run');
    const runs = db.prepare('SELECT * FROM runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 12').all(pid);
    const latestRun = (runId && runs.find(r => r.id === runId)) || runs[0] || null;
    const latestResultDraft = latestRun?.result_draft_id
      ? db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(latestRun.result_draft_id)
      : null;
    const events = latestRun ? db.prepare('SELECT * FROM run_events WHERE run_id = ? ORDER BY seq ASC').all(latestRun.id) : [];
    const blueprint = engine.getBlueprint(db, pid);
    const arena = getArenaByKey(blueprint.arena_key, project.domain);
    const beats = chapter ? engine.listBeats(db, pid, chapter.id) : [];
    const chapterRoster = chapter ? engine.listChapterRoster(db, pid, chapter.id) : [];
    const plannedEvents = chapter ? engine.listPlannedEvents(db, pid, chapter.id) : [];
    const prevBridge = chapter ? neuroSymbolic.getPreviousChapterBridge(db, pid, chapter) : null;
    const ontology = neuroSymbolic.listProjectOntology(db, pid);
    const entities = db.prepare('SELECT id, kind, subtype, importance, canonical_name, summary FROM entities WHERE project_id = ? ORDER BY canonical_name ASC').all(pid);
    const facts = chapter ? engine.queryFactsAt(db, pid, chapter.story_position, project.canonical_revision) : [];
    const rules = db.prepare('SELECT id, name, severity, predicate_type, description FROM rules WHERE project_id = ? AND enabled = 1 ORDER BY created_at ASC').all(pid);
    const provider = getProviderConfig(db);
    return sendJson(res, 200, {
      project, role, arena, chapters, chapter, prevBridge, ontology, latestRun, latestResultDraft, events,
      provider, runs, blueprint, beats, chapterRoster, plannedEvents, entities, facts, rules
    });
  }

  if (sub === 'runs/start' && method === 'POST') {
    const run = startRun(db, pid, body.chapter_id, user, {
      mode: body.mode || 'consistent',
      prompt: body.prompt || '',
      scenePlan: body.scene_plan && typeof body.scene_plan === 'object' ? body.scene_plan : null,
      maxAttempts: body.max_attempts || 3,
      preferredProvider: body.preferred_provider || ''
    });
    return sendJson(res, 201, { ok: true, run });
  }

  const runCancelM = sub.match(/^runs\/([^/]+)\/cancel$/);
  if (runCancelM && method === 'POST') {
    const run = cancelRun(db, pid, runCancelM[1], user);
    return sendJson(res, 200, { ok: true, run });
  }

  if (sub === 'runs/prune' && method === 'POST') {
    requirePermission(db, pid, user, 'run_generation');
    const info = db.prepare("DELETE FROM runs WHERE project_id = ? AND status IN ('FAILED', 'CANCELED')").run(pid);
    return sendJson(res, 200, { ok: true, deleted: info.changes });
  }

  // Grand Lore Bible, Entities, Per-Chapter Rosters, Pre-Planned Events & External Lore Ingestion
  if (sub === 'lore/ingest' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const bp = engine.getBlueprint(db, pid);
    const out = await ingestExternalLore(db, {
      projectId: pid,
      rawText: String(body.raw_text || ''),
      domain: project.domain,
      arenaHint: String(body.arena_key || bp.arena_key || ''),
      audienceHint: String(body.audience || bp.audience || ''),
      fast: Boolean(body.fast)
    });
    return sendJson(res, 200, out);
  }

  if (sub === 'lore/apply-breakdown' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const breakdown = body.breakdown && typeof body.breakdown === 'object' ? body.breakdown : null;
    if (!breakdown) throw new HttpError(422, 'BREAKDOWN_REQUIRED', 'Breakdown payload is required.');
    const { result: applied, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'full_project',
      label: `Applied Lore Bible breakdown (${breakdown.chapters?.length || 0} chapters)`,
      returnTo: `/p/${pid}/lore`
    }, () => applyLoreBreakdownToProject(db, pid, user, breakdown, {
      rawLoreText: String(body.raw_lore_text || ''),
      replaceChapters: Boolean(body.replace_chapters)
    }));
    return sendJson(res, 200, { ok: true, ...applied, undoId });
  }

  if (sub === 'lore/roster' && method === 'POST') {
    const cid = String(body.chapter_id || resolveChapter()?.id || '');
    const { result: entry, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: `Updated Chapter Roster (${body.presence_mode || 'featured'})`,
      returnTo: `/p/${pid}/lore`
    }, () => engine.upsertChapterRosterEntry(db, pid, cid, user, {
      entityId: body.entity_id,
      presenceMode: body.presence_mode,
      chapterRole: body.chapter_role,
      initialState: body.initial_state,
      targetState: body.target_state,
      notes: body.notes
    }));
    return sendJson(res, 200, { ok: true, entry, roster: engine.listChapterRoster(db, pid), undoId });
  }

  const rosterDelM = sub.match(/^lore\/roster\/([^/]+)\/delete$/);
  if (rosterDelM && method === 'POST') {
    const rid = decodeURIComponent(rosterDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: 'Removed chapter roster assignment',
      returnTo: `/p/${pid}/lore`
    }, () => engine.deleteChapterRosterEntry(db, pid, rid, user));
    return sendJson(res, 200, { ok: true, roster: engine.listChapterRoster(db, pid), undoId });
  }

  if (sub === 'lore/events' && method === 'POST') {
    const cid = String(body.chapter_id || resolveChapter()?.id || '');
    const { result: event, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: ev => `Planned event "${ev.title}"`,
      returnTo: `/p/${pid}/lore`
    }, () => engine.addPlannedEvent(db, pid, cid, user, {
      title: body.title,
      characterNames: body.character_names,
      objectNames: body.object_names,
      locationName: body.location_name,
      timeMarker: body.time_marker,
      eventAction: body.event_action,
      plotMovement: body.plot_movement,
      consequenceFact: body.consequence_fact,
      status: body.status
    }));
    return sendJson(res, 201, { ok: true, event, plannedEvents: engine.listPlannedEvents(db, pid), undoId });
  }

  if (sub === 'lore/events/sync-beats' && method === 'POST') {
    const cid = String(body.chapter_id || resolveChapter()?.id || '');
    const { result: beats, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, chapterId: cid, scope: 'beats',
      label: `Synced pre-planned events into ${cid ? 'chapter' : ''} scene beats`,
      returnTo: `/p/${pid}/lore`
    }, () => engine.syncPlannedEventsToBeats(db, pid, cid, user));
    return sendJson(res, 200, { ok: true, beats, undoId });
  }

  const pevUpdM = sub.match(/^lore\/events\/([^/]+)\/update$/);
  if (pevUpdM && method === 'POST') {
    const evid = decodeURIComponent(pevUpdM[1]);
    const { result: event, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: 'Updated pre-planned chapter event',
      returnTo: `/p/${pid}/lore`
    }, () => engine.updatePlannedEvent(db, pid, evid, user, body));
    return sendJson(res, 200, { ok: true, event, plannedEvents: engine.listPlannedEvents(db, pid), undoId });
  }

  const pevDelM = sub.match(/^lore\/events\/([^/]+)\/delete$/);
  if (pevDelM && method === 'POST') {
    const evid = decodeURIComponent(pevDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: 'Removed pre-planned event',
      returnTo: `/p/${pid}/lore`
    }, () => engine.deletePlannedEvent(db, pid, evid, user));
    return sendJson(res, 200, { ok: true, plannedEvents: engine.listPlannedEvents(db, pid), undoId });
  }

  if (sub === 'lore/batch' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const list = Array.isArray(body.entities) ? body.entities.slice(0, 12) : [];
    if (!list.length) throw new HttpError(422, 'VALIDATION_ERROR', 'entities array is required.');
    const { result: createdIds, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: `Added ${list.length} codex entries`, returnTo: `/p/${pid}/lore`
    }, () => {
      return list.map((item) => {
        const name = String(item.canonical_name || '').trim();
        if (!name) return null;
        const newId = id('ent');
        const imp = ['major', 'supporting', 'minor', 'micro'].includes(item.importance) ? item.importance : (item.kind === 'Object' ? 'micro' : 'supporting');
        db.prepare('INSERT INTO entities (id,project_id,kind,subtype,importance,canonical_name,summary,voice_notes,attributes_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
          .run(newId, pid, item.kind || 'Character', String(item.subtype || '').trim(), imp, name, String(item.summary || '').trim(), String(item.voice_notes || '').trim(), '{}', now());
        if (String(item.alias || '').trim()) {
          db.prepare('INSERT OR IGNORE INTO entity_aliases (id,project_id,entity_id,alias,ambiguous) VALUES (?,?,?,?,0)')
            .run(id('al'), pid, newId, String(item.alias).trim());
        }
        if (String(item.fact_predicate || '').trim() && String(item.fact_value || '').trim()) {
          engine.addFact(db, pid, user, {
            subjectId: newId,
            predicate: item.fact_predicate,
            objectValue: item.fact_value,
            validFrom: item.fact_valid_from || 1,
            sourceLocator: 'AI Ensemble Entry'
          });
        }
        return newId;
      }).filter(Boolean);
    });
    const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY created_at DESC').all(pid);
    return sendJson(res, 201, { ok: true, created: createdIds, createdCount: createdIds.length, entities, undoId });
  }

  if (sub === 'lore') {
    if (method === 'GET') {
      const blueprint = engine.getBlueprint(db, pid);
      const arena = getArenaByKey(blueprint.arena_key, project.domain);
      const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY created_at DESC').all(pid);
      const aliases = db.prepare('SELECT * FROM entity_aliases WHERE project_id = ?').all(pid);
      const facts = db.prepare('SELECT * FROM fact_history WHERE project_id = ? AND recorded_to IS NULL ORDER BY valid_from DESC').all(pid);
      const chapters = db.prepare(`
        SELECT c.*, (SELECT COUNT(*) FROM chapter_beats b WHERE b.chapter_id = c.id) AS beat_count
        FROM chapters c WHERE c.project_id = ? ORDER BY c.story_position ASC
      `).all(pid);
      const roster = engine.listChapterRoster(db, pid);
      const plannedEvents = engine.listPlannedEvents(db, pid);
      return sendJson(res, 200, { project, role, blueprint, arena, entities, aliases, facts, chapters, roster, plannedEvents });
    }
    if (method === 'POST') {
      requirePermission(db, pid, user, 'edit_draft');
      const name = String(body.canonical_name || body.name || '').trim();
      if (!name) throw new HttpError(422, 'NAME_REQUIRED', 'Canonical name is required.');
      const { result: eid, undoId } = withUndo(db, {
        userId: user.id, projectId: pid, scope: 'world',
        label: `Added "${name}" to Story Bible`, returnTo: `/p/${pid}/lore`
      }, () => {
        const newId = id('ent');
        const kindVal = body.kind || 'Character';
        const imp = ['protagonist', 'antagonist', 'major', 'supporting', 'minor', 'micro'].includes(body.importance)
          ? body.importance
          : (kindVal === 'Object' ? 'micro' : 'supporting');
        const cleanBio = String(body.biology || '').trim().slice(0, 500);
        const cleanImp = String(body.first_impression || '').trim().slice(0, 500);
        const cleanSum = (String(body.summary || '').trim() || [body.subtype, cleanBio, cleanImp].map(s => String(s || '').trim()).filter(Boolean).join(' · ')).slice(0, 600);
        db.prepare('INSERT INTO entities (id,project_id,kind,subtype,importance,canonical_name,summary,biology,first_impression,voice_notes,attributes_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(newId, pid, kindVal, String(body.subtype || '').trim(), imp, name, cleanSum, cleanBio, cleanImp, String(body.voice_notes || '').trim(), '{}', now());
        if (String(body.alias || '').trim()) {
          db.prepare('INSERT OR IGNORE INTO entity_aliases (id,project_id,entity_id,alias,ambiguous) VALUES (?,?,?,?,0)')
            .run(id('al'), pid, newId, String(body.alias).trim());
        }
        if (String(body.fact_predicate || '').trim() && String(body.fact_value || '').trim()) {
          engine.addFact(db, pid, user, {
            subjectId: newId,
            predicate: body.fact_predicate,
            objectValue: body.fact_value,
            validFrom: body.fact_valid_from || 1,
            sourceLocator: 'Initial World Bible entry'
          });
        }
        if (body.assign_chapter_id) {
          engine.upsertChapterRosterEntry(db, pid, String(body.assign_chapter_id), user, {
            entityId: newId,
            presenceMode: body.presence_mode || 'featured',
            chapterRole: body.subtype || ''
          });
        }
        return newId;
      });
      const entity = db.prepare('SELECT * FROM entities WHERE id = ?').get(eid);
      return sendJson(res, 201, { ok: true, entity, undoId });
    }
  }

  const entUpdM = sub.match(/^entity\/([^/]+)\/update$/);
  if (entUpdM && method === 'POST') {
    const eid = decodeURIComponent(entUpdM[1]);
    const { result: entity, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: `Updated "${body.canonical_name || 'entity'}"`,
      returnTo: `/p/${pid}/entity/${eid}`
    }, () => engine.updateEntityDetails(db, pid, eid, user, body));
    return sendJson(res, 200, { ok: true, entity, undoId });
  }

  const entGetM = sub.match(/^entity\/([^/]+)$/);
  if (entGetM && method === 'GET') {
    const eid = decodeURIComponent(entGetM[1]);
    const entity = db.prepare('SELECT * FROM entities WHERE id = ? AND project_id = ?').get(eid, pid);
    if (!entity) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'Entity not found.');
    const aliases = db.prepare('SELECT * FROM entity_aliases WHERE entity_id = ?').all(eid);
    const history = db.prepare('SELECT * FROM fact_history WHERE project_id = ? AND subject_id = ? ORDER BY valid_from, recorded_from').all(pid, eid);
    const chapterAppearances = db.prepare(`
      SELECT cr.*, c.story_position, c.title AS chapter_title
      FROM chapter_roster cr JOIN chapters c ON c.id = cr.chapter_id
      WHERE cr.project_id = ? AND cr.entity_id = ?
      ORDER BY c.story_position ASC
    `).all(pid, eid);
    const chapters = db.prepare('SELECT id, story_position, title FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
    return sendJson(res, 200, { project, role, entity, aliases, history, chapterAppearances, chapters });
  }

  const entDelM = sub.match(/^entity\/([^/]+)\/delete$/);
  if (entDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const eid = decodeURIComponent(entDelM[1]);
    const ent = db.prepare('SELECT * FROM entities WHERE id = ? AND project_id = ?').get(eid, pid);
    if (!ent) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'Entity not found.');
    const lockedFact = db.prepare('SELECT 1 FROM fact_history WHERE project_id = ? AND subject_id = ? AND event_id IS NOT NULL LIMIT 1').get(pid, eid);
    if (lockedFact) {
      throw new HttpError(409, 'CANON_ENTITY_LOCKED', `"${ent.canonical_name}" has committed canonical history and cannot be removed directly. Propose an amendment instead.`);
    }
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: `Removed "${ent.canonical_name}"`, returnTo: `/p/${pid}/lore`
    }, () => {
      db.prepare('DELETE FROM chapter_roster WHERE project_id = ? AND entity_id = ?').run(pid, eid);
      db.prepare('UPDATE fact_history SET object_entity_id = NULL WHERE project_id = ? AND object_entity_id = ?').run(pid, eid);
      db.prepare('UPDATE findings SET entity_id = NULL WHERE entity_id = ?').run(eid);
      db.prepare('DELETE FROM fact_history WHERE project_id = ? AND subject_id = ?').run(pid, eid);
      db.prepare('DELETE FROM entity_aliases WHERE project_id = ? AND entity_id = ?').run(pid, eid);
      db.prepare('DELETE FROM entities WHERE id = ? AND project_id = ?').run(eid, pid);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'facts' && method === 'POST') {
    const { result: fact, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: `Added fact ${body.predicate}=${body.object_value}`, returnTo: `/p/${pid}/entity/${body.subject_id}`
    }, () => engine.addFact(db, pid, user, {
      subjectId: body.subject_id,
      predicate: body.predicate,
      objectValue: body.object_value,
      validFrom: body.valid_from,
      validTo: body.valid_to,
      sourceLocator: body.source_locator
    }));
    return sendJson(res, 201, { ok: true, fact, undoId });
  }

  const factDelM = sub.match(/^facts\/([^/]+)\/delete$/);
  if (factDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const fid = decodeURIComponent(factDelM[1]);
    const fRow = db.prepare('SELECT * FROM fact_history WHERE id = ? AND project_id = ?').get(fid, pid);
    if (!fRow) throw new HttpError(404, 'FACT_NOT_FOUND', 'Fact not found.');
    if (fRow.event_id) throw new HttpError(409, 'CANON_FACT_LOCKED', 'Canon-locked facts cannot be deleted directly; propose a Retroactive Amendment instead.');
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: `Removed fact ${fRow.predicate}=${fRow.object_value}`, returnTo: `/p/${pid}/entity/${fRow.subject_id}`
    }, () => {
      db.prepare('DELETE FROM fact_history WHERE id = ? AND project_id = ?').run(fid, pid);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'graph' && method === 'GET') {
    const headRev = project.canonical_revision;
    const chapters = db.prepare('SELECT id, story_position, title FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
    const latestCh = chapters.length ? chapters[chapters.length - 1] : null;
    const validAt = toInt(url.searchParams.get('v'), latestCh?.story_position || 1);
    const recordedAt = Math.min(headRev, Math.max(1, toInt(url.searchParams.get('s'), headRev)));
    const facts = engine.queryFactsAt(db, pid, validAt, recordedAt);
    const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY created_at ASC').all(pid);
    return sendJson(res, 200, { project, role, validAt, recordedAt, headRev, facts, entities, chapters });
  }

  if (sub === 'amendments' && method === 'POST') {
    const { result: cs, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'changesets',
      label: 'Staged canon amendment', returnTo: `/p/${pid}/doubt`
    }, () => engine.proposeAmendment(db, pid, user, {
      subjectId: body.subject_id,
      predicate: body.predicate,
      objectValue: body.object_value,
      validFrom: body.valid_from,
      reason: body.reason
    }));
    return sendJson(res, 201, { ok: true, changeSet: cs, undoId });
  }

  // Continuity Rules & Adaptive Ontology Compiler
  if (sub === 'rules') {
    if (method === 'GET') {
      const rules = db.prepare('SELECT * FROM rules WHERE project_id = ? ORDER BY created_at ASC').all(pid)
        .map(r => ({ ...r, parsedConfig: engine.parseRuleConfig(r) }));
      const sagaSnap = sagaEngine.getSagaAnalytics(db, pid);
      const ontology = neuroSymbolic.listProjectOntology(db, pid);
      return sendJson(res, 200, {
        project,
        role,
        rules,
        ontology,
        primitives: Object.values(neuroSymbolic.UNIVERSAL_PRIMITIVES),
        sagaMetrics: sagaSnap.metrics,
        sagaSettings: sagaSnap.settings
      });
    }
    if (method === 'POST') {
      requirePermission(db, pid, user, 'manage_rules');
      const name = String(body.name || '').trim();
      const phrase = String(body.forbidden_phrase || '').trim();
      const desc = String(body.description || '').trim();
      if (!name || (!phrase && !desc)) {
        throw new HttpError(422, 'VALIDATION_ERROR', 'Rule name and either a description or forbidden phrase are required.');
      }
      const cfg = engine.buildCustomRuleConfig({
        rule_mode: body.rule_mode,
        forbidden_phrase: phrase,
        target_predicate: body.target_predicate,
        blocked_values: body.blocked_values,
        tier_order: body.tier_order,
        trigger_verbs: body.trigger_verbs,
        unlock_chapter: body.unlock_chapter
      });
      const sev = ['BLOCKING', 'REVIEW', 'ADVISORY'].includes(body.severity) ? body.severity : 'REVIEW';
      const { result: rid, undoId } = withUndo(db, {
        userId: user.id, projectId: pid, scope: 'rules',
        label: `Added rule "${name}"`, returnTo: `/p/${pid}/rules`
      }, () => {
        const newId = id('rule');
        db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,1,?)')
          .run(newId, pid, name, 'custom_lexical', sev, desc || `Flags forbidden phrase "${phrase}".`, JSON.stringify(cfg), 1, now());
        return newId;
      });
      const rule = db.prepare('SELECT * FROM rules WHERE id = ?').get(rid);
      return sendJson(res, 201, { ok: true, rule: { ...rule, parsedConfig: engine.parseRuleConfig(rule) }, undoId });
    }
  }

  const ruleTogM = sub.match(/^rules\/([^/]+)\/toggle$/);
  if (ruleTogM && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const rid = decodeURIComponent(ruleTogM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'rules',
      label: 'Toggled continuity rule', returnTo: `/p/${pid}/rules`
    }, () => {
      db.prepare('UPDATE rules SET enabled = CASE WHEN enabled = 1 THEN 0 ELSE 1 END, version = version + 1 WHERE id = ? AND project_id = ?').run(rid, pid);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  const ruleDelM = sub.match(/^rules\/([^/]+)\/delete$/);
  if (ruleDelM && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const rid = decodeURIComponent(ruleDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'rules',
      label: 'Removed continuity rule', returnTo: `/p/${pid}/rules`
    }, () => {
      db.prepare('UPDATE findings SET rule_id = NULL WHERE rule_id = ?').run(rid);
      db.prepare("DELETE FROM rules WHERE id = ? AND project_id = ? AND predicate_type = 'custom_lexical'").run(rid, pid);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'rules/compile-adaptive' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const snapBefore = db.prepare('SELECT * FROM rules WHERE project_id = ?').all(pid);
    const ontBefore = db.prepare('SELECT * FROM project_ontology WHERE project_id = ?').all(pid);
    const llmRunner = makeJsonLlmRunner(db);
    const compiled = await neuroSymbolic.compileAdaptiveOntologyAndRules(db, pid, body, llmRunner);
    // Record undo snapshot cleanly after async compilation
    let undoId = null;
    if (body.apply !== false) {
      const uid = id('undo');
      db.prepare('INSERT INTO action_undo_log (id, user_id, project_id, scope, label, return_to, snapshot_json, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(uid, user.id, pid, 'rules', `Compiled Adaptive Ontology (${compiled.ontology.length} types, ${compiled.added_rule_count} rules)`, `/p/${pid}/rules`, JSON.stringify({ rules: snapBefore, ontology: ontBefore }), now());
      undoId = uid;
    }
    const rules = db.prepare('SELECT * FROM rules WHERE project_id = ? ORDER BY created_at ASC').all(pid)
      .map(r => ({ ...r, parsedConfig: engine.parseRuleConfig(r) }));
    return sendJson(res, 200, { ok: true, ...compiled, rules, undoId });
  }

  if (sub === 'ontology' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const { result: ontology, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'rules',
      label: 'Updated project continuity ontology', returnTo: `/p/${pid}/rules`
    }, () => neuroSymbolic.saveProjectOntology(db, pid, body.ontology));
    return sendJson(res, 200, { ok: true, ontology, undoId });
  }

  if (sub === 'audit/neuro-symbolic' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const ch = resolveChapter();
    if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const draft = engine.getLatestDraft(db, ch.id);
    if (!draft) throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Draft not found.');
    const sym = engine.validateDraft(db, pid, ch.id, draft.id);
    const activeFacts = engine.queryFactsAt(db, pid, ch.story_position, project.canonical_revision);
    const activeRules = db.prepare('SELECT * FROM rules WHERE project_id = ? AND enabled = 1 ORDER BY id').all(pid);
    const llmRunner = makeJsonLlmRunner(db);
    const audit = await neuroSymbolic.runNeuroSymbolicAudit(
      db, pid, ch, draft, sym.findings, activeFacts, activeRules, llmRunner, { fast: Boolean(body.fast) }
    );
    return sendJson(res, 200, { ok: true, report: sym.report, findings: sym.findings, audit });
  }

  if (sub === 'audit/commit-mutations' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const ch = resolveChapter();
    if (!ch) throw new HttpError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found.');
    const items = Array.isArray(body.mutations) ? body.mutations : [];
    const nextChapterSummary = String(body.chapter_summary || '').trim();
    const { result: appliedCount, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'world',
      label: () => `Promoted ${items.length} state mutation(s) for Ch ${ch.story_position + 1}`,
      returnTo: `/p/${pid}/doubt`
    }, () => {
      let n = 0;
      for (const m of items) {
        let entId = m.entity_id || m.subject_id || null;
        const entName = String(m.entity || m.subject_name || '').trim();
        const field = String(m.field || m.predicate || '').trim();
        const val = String(m.new_value || m.object_value || '').trim();
        if (!field || !val) continue;
        if (!entId && entName) {
          const found = db.prepare('SELECT id FROM entities WHERE project_id = ? AND LOWER(canonical_name) = LOWER(?)').get(pid, entName);
          if (found) entId = found.id;
        }
        if (entId) {
          engine.addFact(db, pid, user, {
            subjectId: entId,
            predicate: field,
            objectValue: val,
            validFrom: toInt(m.valid_from, ch.story_position + 1),
            sourceLocator: `Ch ${ch.story_position} Mutation`
          });
          n++;
        }
      }
      if (nextChapterSummary) {
        db.prepare('UPDATE chapters SET chapter_summary = ? WHERE id = ? AND project_id = ?')
          .run(nextChapterSummary, ch.id, pid);
        // Also propagate into Ch V+1 prev_summary if Ch V+1 exists and has no custom prev_summary yet
        db.prepare("UPDATE chapters SET prev_summary = ? WHERE project_id = ? AND story_position = ? AND prev_summary = ''")
          .run(nextChapterSummary, pid, ch.story_position + 1);
      }
      return n;
    });
    return sendJson(res, 200, { ok: true, appliedCount, undoId });
  }

  // ─── Long-Horizon Saga & Serial Continuity Engine (/api/p/:pid/saga/*) ─────
  if (sub === 'saga' && method === 'GET') {
    const chParam = url.searchParams.get('chapter') || null;
    const analytics = sagaEngine.getSagaAnalytics(db, pid, chParam);
    return sendJson(res, 200, { project, role, ...analytics });
  }

  if (sub === 'saga/settings' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const { result: settings, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: `Updated Saga Engine profile (${body.profile_key || 'thresholds'})`,
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.saveSagaSettings(db, pid, body));
    return sendJson(res, 200, { ok: true, settings, analytics: sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  if (sub === 'saga/preset' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const profileKey = String(body.profile_key || '').trim();
    const { result: analytics, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: `Loaded Long-Form Saga Pack (${profileKey || 'default'})`,
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.applySagaPresetPack(db, pid, profileKey));
    return sendJson(res, 200, { ok: true, ...analytics, undoId });
  }

  if (sub === 'saga/bootstrap' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const { result: out, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Harvested World Bible & Arcs into Saga Engine',
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.bootstrapSagaFromProject(db, pid));
    return sendJson(res, 200, { ok: true, added: out.added, ...out.analytics, undoId });
  }

  if (sub === 'saga/reindex' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const indexed = sagaEngine.reindexProjectSaga(db, pid, { force: true });
    return sendJson(res, 200, { ok: true, indexed, ...sagaEngine.getSagaAnalytics(db, pid) });
  }

  if (sub === 'saga/volumes' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const { result: volume, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: v => `Added volume "${v.title}"`,
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.addSagaVolume(db, pid, body));
    return sendJson(res, 201, { ok: true, volume, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const svolDelM = sub.match(/^saga\/volumes\/([^/]+)\/delete$/);
  if (svolDelM && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const vid = decodeURIComponent(svolDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Removed saga volume', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.deleteSagaVolume(db, pid, vid));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  if (sub === 'saga/threads' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    if (!String(body.title || '').trim()) throw new HttpError(422, 'VALIDATION_ERROR', 'Thread title is required.');
    const { result: thread, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: t => `Planted narrative thread "${t.title}"`,
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.addSagaThread(db, pid, body));
    return sendJson(res, 201, { ok: true, thread, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const sthrUpdM = sub.match(/^saga\/threads\/([^/]+)\/update$/);
  if (sthrUpdM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const tid = decodeURIComponent(sthrUpdM[1]);
    const { result: thread, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Updated narrative thread', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.updateSagaThread(db, pid, tid, body));
    return sendJson(res, 200, { ok: true, thread, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const sthrDelM = sub.match(/^saga\/threads\/([^/]+)\/delete$/);
  if (sthrDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const tid = decodeURIComponent(sthrDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Removed narrative thread', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.deleteSagaThread(db, pid, tid));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  if (sub === 'saga/ladders' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    if (!String(body.name || '').trim()) throw new HttpError(422, 'VALIDATION_ERROR', 'Ladder name is required.');
    const { result: ladder, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: l => `Created progression ladder "${l.name}"`,
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.addSagaLadder(db, pid, body));
    return sendJson(res, 201, { ok: true, ladder, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const sladDelM = sub.match(/^saga\/ladders\/([^/]+)\/delete$/);
  if (sladDelM && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const lid = decodeURIComponent(sladDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Removed progression ladder', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.deleteSagaLadder(db, pid, lid));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  if (sub === 'saga/progress' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const { result: milestone, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Logged character tier milestone', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.recordSagaProgress(db, pid, body));
    return sendJson(res, 201, { ok: true, milestone, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const sprgDelM = sub.match(/^saga\/progress\/([^/]+)\/delete$/);
  if (sprgDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const prid = decodeURIComponent(sprgDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Removed progression milestone', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.deleteSagaProgress(db, pid, prid));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  if (sub === 'saga/secrets' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    if (!String(body.title || '').trim()) throw new HttpError(422, 'VALIDATION_ERROR', 'Secret title is required.');
    const { result: secret, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: s => `Registered epistemic secret "${s.title}"`,
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.addSagaSecret(db, pid, body));
    return sendJson(res, 201, { ok: true, secret, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const ssecHolderM = sub.match(/^saga\/secrets\/([^/]+)\/holders$/);
  if (ssecHolderM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const sid = decodeURIComponent(ssecHolderM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Granted character knowledge of secret', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.upsertSecretHolder(db, pid, { ...body, secret_id: sid }));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const shldDelM = sub.match(/^saga\/holders\/([^/]+)\/delete$/);
  if (shldDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const hid = decodeURIComponent(shldDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Revoked secret holder', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.removeSecretHolder(db, pid, hid));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const ssecDelM = sub.match(/^saga\/secrets\/([^/]+)\/delete$/);
  if (ssecDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const sid = decodeURIComponent(ssecDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Removed epistemic secret', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.deleteSagaSecret(db, pid, sid));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  if (sub === 'saga/terms' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    if (!String(body.canonical || '').trim()) throw new HttpError(422, 'VALIDATION_ERROR', 'Canonical term or phrase is required.');
    const { result: term, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: tm => `Added glossary/cooldown rule "${tm.canonical}"`,
      returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.addSagaTerm(db, pid, body));
    return sendJson(res, 201, { ok: true, term, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  const strmDelM = sub.match(/^saga\/terms\/([^/]+)\/delete$/);
  if (strmDelM && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const tmid = decodeURIComponent(strmDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'saga',
      label: 'Removed glossary/cooldown rule', returnTo: `/p/${pid}/saga`
    }, () => sagaEngine.deleteSagaTerm(db, pid, tmid));
    return sendJson(res, 200, { ok: true, ...sagaEngine.getSagaAnalytics(db, pid), undoId });
  }

  if (sub === 'validation' && method === 'GET') {
    const reports = db.prepare('SELECT * FROM validation_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 25').all(pid);
    const repId = url.searchParams.get('report');
    const selected = (repId && reports.find(r => r.id === repId)) || reports[0] || null;
    const findings = selected ? db.prepare('SELECT * FROM findings WHERE report_id = ?').all(selected.id) : [];
    const reportDraft = selected ? db.prepare('SELECT id, version, content_hash, created_at FROM draft_versions WHERE id = ?').get(selected.draft_id) : null;
    return sendJson(res, 200, { project, role, reports, selected, findings, reportDraft });
  }

  // Review, Staging, Approval & Canon Commit
  if (sub === 'doubt' && method === 'GET') {
    const repId = url.searchParams.get('report');
    const reports = db.prepare('SELECT * FROM validation_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 20').all(pid);
    const latestReport = (repId && reports.find(r => r.id === repId)) || reports[0] || null;
    const findings = latestReport ? db.prepare('SELECT * FROM findings WHERE report_id = ?').all(latestReport.id) : [];
    const chapter = latestReport ? db.prepare('SELECT * FROM chapters WHERE id = ?').get(latestReport.chapter_id) : resolveChapter();
    const latestDraft = chapter ? engine.getLatestDraft(db, chapter.id) : null;
    const reportDraft = latestReport ? db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(latestReport.draft_id) : null;
    const reportChangeSet = latestReport ? db.prepare('SELECT * FROM change_sets WHERE project_id = ? AND report_id = ? ORDER BY created_at DESC LIMIT 1').get(pid, latestReport.id) : null;
    const candidateClaims = reportDraft ? engine.extractCandidateClaims(db, pid, reportDraft.content) : [];
    const changeSets = db.prepare("SELECT * FROM change_sets WHERE project_id = ? AND status IN ('staged','approved') ORDER BY created_at DESC").all(pid);
    return sendJson(res, 200, {
      project, role, reports, latestReport, findings, latestDraft, chapter,
      changeSets, candidateClaims, reportDraft, reportChangeSet
    });
  }

  if (sub === 'changesets/stage' && method === 'POST') {
    const proposedFacts = Array.isArray(body.proposed_facts) ? body.proposed_facts : [];
    const { result: cs, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'changesets',
      label: 'Staged draft for approval', returnTo: `/p/${pid}/doubt`
    }, () => engine.stageChapterChangeSet(db, pid, body.chapter_id, body.draft_id, body.report_id, user, proposedFacts));
    return sendJson(res, 201, { ok: true, changeSet: cs, undoId });
  }

  const csAppM = sub.match(/^changesets\/([^/]+)\/approve$/);
  if (csAppM && method === 'POST') {
    const { result: app, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'changesets',
      label: `${body.decision === 'APPROVED' ? 'Approved' : 'Rejected'} change set`, returnTo: `/p/${pid}/doubt`
    }, () => engine.approveChangeSet(db, pid, csAppM[1], user, { decision: body.decision, rationale: body.rationale }));
    return sendJson(res, 200, { ok: true, approval: app, undoId });
  }

  const csUnstageM = sub.match(/^changesets\/([^/]+)\/unstage$/);
  if (csUnstageM && method === 'POST') {
    requirePermission(db, pid, user, 'stage_changeset');
    const csid = decodeURIComponent(csUnstageM[1]);
    const cs = db.prepare('SELECT * FROM change_sets WHERE id = ? AND project_id = ?').get(csid, pid);
    if (!cs || cs.status === 'committed') throw new HttpError(409, 'CANNOT_UNSTAGE', 'Change set cannot be unstaged.');
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'changesets',
      label: cs.status === 'approved' ? 'Reverted change set to staged' : 'Withdrew staged change set',
      returnTo: `/p/${pid}/doubt`
    }, () => {
      if (cs.status === 'approved') {
        db.prepare('DELETE FROM approvals WHERE change_set_id = ? AND project_id = ?').run(csid, pid);
        db.prepare("UPDATE change_sets SET status = 'staged' WHERE id = ? AND project_id = ?").run(csid, pid);
      } else {
        db.prepare("UPDATE change_sets SET status = 'withdrawn' WHERE id = ? AND project_id = ?").run(csid, pid);
      }
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'commit' && method === 'GET') {
    const approvedSets = db.prepare("SELECT * FROM change_sets WHERE project_id = ? AND status = 'approved' ORDER BY created_at DESC").all(pid);
    const projections = engine.getProjectionStatus(db, pid);
    const recentCommits = db.prepare('SELECT * FROM canonical_commits WHERE project_id = ? ORDER BY revision DESC LIMIT 12').all(pid);
    const chapters = db.prepare('SELECT id, story_position, title, status FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
    return sendJson(res, 200, { project, role, approvedSets, projections, recentCommits, chapters, idempotencyKey: id('idem') });
  }

  if (sub === 'commits' && method === 'POST') {
    const out = engine.commitChangeSet(db, pid, {
      changeSetId: body.change_set_id,
      expectedRevision: body.expected_revision,
      idempotencyKey: body.idempotency_key || id('idem')
    }, user);
    let syncResult = null;
    if (body.auto_sync && !out.idempotentReplay) {
      syncResult = engine.reconcileProjections(db, pid, user);
    }
    return sendJson(res, 200, { ok: true, ...out, syncResult });
  }

  if (sub === 'projections/reconcile' && method === 'POST') {
    const out = engine.reconcileProjections(db, pid, user);
    return sendJson(res, 200, { ok: true, ...out });
  }

  if (sub === 'projections/replay' && method === 'POST') {
    const out = engine.replayProjection(db, pid, body.destination, user);
    return sendJson(res, 200, { ok: true, ...out });
  }

  if (sub === 'events' && method === 'GET') {
    const events = db.prepare('SELECT * FROM domain_events WHERE project_id = ? ORDER BY revision DESC, event_index DESC LIMIT 60').all(pid);
    const projections = engine.getProjectionStatus(db, pid);
    const commits = db.prepare('SELECT * FROM canonical_commits WHERE project_id = ? ORDER BY revision DESC LIMIT 20').all(pid);
    return sendJson(res, 200, { project, role, events, projections, commits });
  }

  // Curriculum Domain (Syllabus DAG, Lesson Studio, Safe Math Assessments)
  if (sub === 'syllabus/auto-suite' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const idea = await ideate(db, {
      projectId: pid,
      user,
      scope: 'syllabus_suite',
      seed: String(body.seed || ''),
      variant: body.variant || 0,
      formContext: { fast: Boolean(body.fast) }
    });
    const proposed = Array.isArray(idea.fields?.nodes) ? idea.fields.nodes : [];
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: `Generated ${proposed.length}-unit prerequisite sequence`, returnTo: `/p/${pid}/syllabus`
    }, () => {
      let maxSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM curriculum_nodes WHERE project_id = ?').get(pid).m;
      const lastExisting = db.prepare('SELECT id FROM curriculum_nodes WHERE project_id = ? ORDER BY seq DESC LIMIT 1').get(pid);
      let prevId = lastExisting?.id || null;
      for (const n of proposed) {
        maxSeq += 1;
        const nid = id('cn');
        db.prepare('INSERT INTO curriculum_nodes (id,project_id,seq,title,objective,grade_band,status,lesson_body) VALUES (?,?,?,?,?,?,?,?)')
          .run(nid, pid, maxSeq, String(n.title || `Unit ${maxSeq}`).trim(), String(n.objective || 'Master core unit concepts.').trim(), String(n.grade_band || 'Grade 10').trim(), 'in_progress', '');
        if (prevId) {
          engine.addCurriculumEdge(db, pid, prevId, nid, user);
        }
        prevId = nid;
      }
    });
    const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
    const edges = db.prepare('SELECT * FROM curriculum_edges WHERE project_id = ?').all(pid);
    return sendJson(res, 201, { ok: true, nodes, edges, provider: idea.provider, undoId });
  }

  if (sub === 'syllabus' && method === 'GET') {
    const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
    const edges = db.prepare('SELECT * FROM curriculum_edges WHERE project_id = ?').all(pid);
    const blueprint = engine.getBlueprint(db, pid);
    const rules = db.prepare('SELECT id, name, severity, description FROM rules WHERE project_id = ? AND enabled = 1 ORDER BY created_at ASC').all(pid);
    return sendJson(res, 200, { project, role, nodes, edges, blueprint, rules });
  }

  if (sub === 'syllabus/node' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const title = String(body.title || '').trim();
    const obj = String(body.objective || '').trim();
    if (!title || !obj) throw new HttpError(422, 'VALIDATION_ERROR', 'Lesson title and objective are required.');
    const { result: nid, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: `Added lesson "${title}"`, returnTo: `/p/${pid}/syllabus`
    }, () => {
      const maxSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM curriculum_nodes WHERE project_id = ?').get(pid).m;
      const newId = id('cn');
      db.prepare('INSERT INTO curriculum_nodes (id,project_id,seq,title,objective,grade_band,status,lesson_body) VALUES (?,?,?,?,?,?,?,?)')
        .run(newId, pid, maxSeq + 1, title, obj, String(body.grade_band || 'Grade 6').trim(), 'in_progress', '');
      return newId;
    });
    const node = db.prepare('SELECT * FROM curriculum_nodes WHERE id = ?').get(nid);
    const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
    return sendJson(res, 201, { ok: true, node, nodes, undoId });
  }

  const nodeDelM = sub.match(/^syllabus\/node\/([^/]+)\/delete$/);
  if (nodeDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const nid = decodeURIComponent(nodeDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: 'Removed curriculum lesson', returnTo: `/p/${pid}/syllabus`
    }, () => {
      db.prepare('DELETE FROM curriculum_assessments WHERE node_id = ? AND project_id = ?').run(nid, pid);
      db.prepare('DELETE FROM curriculum_edges WHERE (from_node_id = ? OR to_node_id = ?) AND project_id = ?').run(nid, nid, pid);
      db.prepare('DELETE FROM curriculum_nodes WHERE id = ? AND project_id = ?').run(nid, pid);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'syllabus/edge' && method === 'POST') {
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: 'Added prerequisite link', returnTo: `/p/${pid}/syllabus`
    }, () => engine.addCurriculumEdge(db, pid, body.from_node_id, body.to_node_id, user));
    const edges = db.prepare('SELECT * FROM curriculum_edges WHERE project_id = ?').all(pid);
    return sendJson(res, 201, { ok: true, edges, undoId });
  }

  if (sub === 'syllabus/edge/delete' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: 'Removed prerequisite link', returnTo: `/p/${pid}/syllabus`
    }, () => {
      db.prepare('DELETE FROM curriculum_edges WHERE project_id = ? AND from_node_id = ? AND to_node_id = ?').run(pid, body.from_node_id, body.to_node_id);
    });
    const edges = db.prepare('SELECT * FROM curriculum_edges WHERE project_id = ?').all(pid);
    return sendJson(res, 200, { ok: true, edges, undoId });
  }

  if (sub === 'lesson' && method === 'GET') {
    const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
    const nid = url.searchParams.get('node');
    const node = (nid && nodes.find(n => n.id === nid)) || nodes[0] || null;
    const prereqs = node
      ? db.prepare('SELECT n.* FROM curriculum_edges e JOIN curriculum_nodes n ON n.id = e.from_node_id WHERE e.project_id = ? AND e.to_node_id = ?').all(pid, node.id)
      : [];
    return sendJson(res, 200, { project, role, nodes, node, prereqs });
  }

  const lessonSaveM = sub.match(/^lesson\/([^/]+)\/save$/);
  if (lessonSaveM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const nid = decodeURIComponent(lessonSaveM[1]);
    const safeStatus = ['ready', 'in_progress', 'locked'].includes(body.status) ? body.status : 'in_progress';
    const reviewedBy = safeStatus === 'ready' ? user.id : null;
    const reviewedAt = safeStatus === 'ready' ? now() : null;
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: 'Saved lesson changes', returnTo: `/p/${pid}/lesson?node=${nid}`
    }, () => {
      db.prepare('UPDATE curriculum_nodes SET objective = ?, status = ?, lesson_body = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND project_id = ?')
        .run(String(body.objective || '').trim(), safeStatus, String(body.lesson_body || ''), reviewedBy, reviewedAt, nid, pid);
    });
    const node = db.prepare('SELECT * FROM curriculum_nodes WHERE id = ? AND project_id = ?').get(nid, pid);
    return sendJson(res, 200, { ok: true, node, undoId });
  }

  if (sub === 'assessment' && method === 'GET') {
    const nodes = db.prepare('SELECT id, seq, title FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
    const rows = db.prepare('SELECT a.*, n.title AS node_title FROM curriculum_assessments a JOIN curriculum_nodes n ON n.id = a.node_id WHERE a.project_id = ?').all(pid);
    const items = rows.map(r => ({ ...r, mathCheck: engine.evaluateSafeMath(r.expression) }));
    return sendJson(res, 200, { project, role, nodes, items });
  }

  if (sub === 'assessment/create' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const prompt = String(body.prompt || '').trim();
    const answerKey = String(body.answer_key || '').trim();
    if (!prompt || !answerKey) throw new HttpError(422, 'VALIDATION_ERROR', 'Question prompt and answer key are required.');
    const { result: aid, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: 'Added assessment question', returnTo: `/p/${pid}/assessment`
    }, () => {
      const newId = id('ca');
      db.prepare('INSERT INTO curriculum_assessments (id,project_id,node_id,prompt,expression,answer_key,a11y_alt) VALUES (?,?,?,?,?,?,?)')
        .run(newId, pid, body.node_id, prompt, String(body.expression || '').trim(), answerKey, String(body.a11y_alt || '').trim());
      return newId;
    });
    return sendJson(res, 201, { ok: true, id: aid, undoId });
  }

  const assRevM = sub.match(/^assessment\/([^/]+)\/review$/);
  if (assRevM && method === 'POST') {
    requirePermission(db, pid, user, 'approve');
    const aid = decodeURIComponent(assRevM[1]);
    const cur = db.prepare('SELECT reviewed_by FROM curriculum_assessments WHERE id = ? AND project_id = ?').get(aid, pid);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'curriculum',
      label: 'Toggled assessment review', returnTo: `/p/${pid}/assessment`
    }, () => {
      if (cur?.reviewed_by) {
        db.prepare('UPDATE curriculum_assessments SET reviewed_by = NULL, reviewed_at = NULL WHERE id = ? AND project_id = ?').run(aid, pid);
      } else {
        db.prepare('UPDATE curriculum_assessments SET reviewed_by = ?, reviewed_at = ? WHERE id = ? AND project_id = ?').run(user.id, now(), aid, pid);
      }
    });
    return sendJson(res, 200, { ok: true, reviewed: !cur?.reviewed_by, undoId });
  }

  // Team, Economics & Publish
  if (sub === 'team' && method === 'GET') {
    const members = db.prepare('SELECT m.user_id, m.role, u.name, u.email, u.initials FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.project_id = ? ORDER BY u.rowid').all(pid);
    const audits = db.prepare('SELECT a.*, u.name AS actor_name FROM audit_records a LEFT JOIN users u ON u.id = a.actor_id WHERE a.project_id = ? ORDER BY a.created_at DESC LIMIT 35').all(pid);
    return sendJson(res, 200, { project, role, members, audits });
  }

  if (sub === 'team/invite' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_team');
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) throw new HttpError(422, 'EMAIL_REQUIRED', 'Collaborator email is required.');
    const targetRole = ['Owner', 'Reviewer', 'Editor', 'Reader'].includes(body.role) ? body.role : 'Editor';
    const { result: target, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'team',
      label: `Invited ${email}`, returnTo: `/p/${pid}/team`
    }, () => {
      let tUser = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email);
      if (!tUser) {
        const created = registerUser(db, {
          name: body.name || email.split('@')[0],
          email,
          password: body.password || 'studio123',
          role: targetRole
        });
        tUser = created.user;
      }
      db.prepare('INSERT INTO memberships (project_id,user_id,role) VALUES (?,?,?) ON CONFLICT(project_id,user_id) DO UPDATE SET role = excluded.role')
        .run(pid, tUser.id, targetRole);
      db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
        .run(id('aud'), pid, user.id, 'membership.invited', JSON.stringify({ email, role: targetRole }), now());
      return tUser;
    });
    return sendJson(res, 201, { ok: true, member: { id: target.id, name: target.name, email: target.email, role: targetRole }, undoId });
  }

  if (sub === 'team/role' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_team');
    if (!['Owner', 'Reviewer', 'Editor', 'Reader'].includes(body.role)) throw new HttpError(422, 'INVALID_ROLE', 'Invalid role.');
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'team',
      label: 'Updated collaborator role', returnTo: `/p/${pid}/team`
    }, () => {
      db.prepare('UPDATE memberships SET role = ? WHERE project_id = ? AND user_id = ?').run(body.role, pid, body.user_id);
      db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
        .run(id('aud'), pid, user.id, 'membership.updated', JSON.stringify({ target_user_id: body.user_id, role: body.role }), now());
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'team/remove' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_team');
    if (body.user_id === user.id) throw new HttpError(422, 'CANNOT_REMOVE_SELF', 'You cannot remove your own Owner membership.');
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'team',
      label: 'Removed collaborator', returnTo: `/p/${pid}/team`
    }, () => {
      db.prepare('DELETE FROM memberships WHERE project_id = ? AND user_id = ?').run(pid, body.user_id);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'economics' && method === 'GET') {
    const entries = db.prepare('SELECT * FROM usage_entries WHERE project_id = ? ORDER BY created_at DESC LIMIT 60').all(pid);
    const totals = db.prepare('SELECT COALESCE(SUM(amount_micros),0) AS net_micros, COALESCE(SUM(tokens_in),0) AS tokens_in, COALESCE(SUM(tokens_out),0) AS tokens_out FROM usage_entries WHERE project_id = ?').get(pid);
    return sendJson(res, 200, { project, role, entries, totals });
  }

  if (sub === 'publish' && method === 'GET') {
    const projections = engine.getProjectionStatus(db, pid);
    const maxLag = projections.reduce((m, x) => Math.max(m, x.lag), 0);
    const blueprint = engine.getBlueprint(db, pid);
    if (project.domain === 'curriculum') {
      const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid)
        .map(n => ({ ...n, words: wordCount(n.lesson_body || '') }));
      const assessments = db.prepare('SELECT * FROM curriculum_assessments WHERE project_id = ?').all(pid);
      const allCommitted = nodes.length > 0 && nodes.every(n => n.status === 'ready');
      return sendJson(res, 200, { project, role, nodes, assessments, chapters: [], projections, maxLag, allCommitted, blueprint });
    }
    const chapters = db.prepare(`
      SELECT c.*,
        COALESCE(
          (SELECT content FROM draft_versions d WHERE d.id = c.accepted_draft_id),
          (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1)
        ) AS latest_content
      FROM chapters c WHERE c.project_id = ? ORDER BY c.story_position ASC
    `).all(pid).map(c => ({ ...c, words: wordCount(c.latest_content || '') }));
    const allCommitted = chapters.length > 0 && chapters.every(c => c.status === 'committed');
    return sendJson(res, 200, { project, role, chapters, nodes: [], projections, maxLag, allCommitted, blueprint });
  }

  // Arcs, Sources, Search, Context, Settings, Restart, Delete
  if (sub === 'arcs') {
    if (method === 'GET') {
      const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ? ORDER BY introduced_at ASC').all(pid);
      return sendJson(res, 200, { project, role, arcs });
    }
    if (method === 'POST') {
      requirePermission(db, pid, user, 'edit_draft');
      const title = String(body.title || '').trim();
      if (!title) throw new HttpError(422, 'TITLE_REQUIRED', 'Arc title is required.');
      const intro = Math.max(1, toInt(body.introduced_at, 1));
      const unlock = Math.max(intro + 1, toInt(body.payoff_unlock_at, intro + 3));
      const { result: aid, undoId } = withUndo(db, {
        userId: user.id, projectId: pid, scope: 'arcs',
        label: `Added story arc "${title}"`, returnTo: `/p/${pid}/arcs`
      }, () => {
        const newId = id('arc');
        db.prepare('INSERT INTO arcs (id,project_id,title,introduced_at,last_touched,payoff_unlock_at,phase,status,forbidden_terms) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(newId, pid, title, intro, intro, unlock, 'setup', 'gate_closed', String(body.forbidden_terms || '').trim());
        return newId;
      });
      const arc = db.prepare('SELECT * FROM arcs WHERE id = ?').get(aid);
      return sendJson(res, 201, { ok: true, arc, undoId });
    }
  }

  const arcDelM = sub.match(/^arcs\/([^/]+)\/delete$/);
  if (arcDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const aid = decodeURIComponent(arcDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'arcs',
      label: 'Removed story arc', returnTo: `/p/${pid}/arcs`
    }, () => {
      db.prepare('DELETE FROM arcs WHERE id = ? AND project_id = ?').run(aid, pid);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'sources') {
    if (method === 'GET') {
      const sources = db.prepare('SELECT * FROM sources WHERE project_id = ? ORDER BY created_at DESC').all(pid);
      return sendJson(res, 200, { project, role, sources });
    }
    if (method === 'POST') {
      requirePermission(db, pid, user, 'edit_draft');
      const title = String(body.title || '').trim();
      const excerpt = String(body.excerpt || '').trim();
      const locator = String(body.locator || '').trim();
      if (!title || !excerpt) throw new HttpError(422, 'VALIDATION_ERROR', 'Source title and excerpt are required.');
      const { result: sid, undoId } = withUndo(db, {
        userId: user.id, projectId: pid, scope: 'sources',
        label: `Added source "${title}"`, returnTo: `/p/${pid}/sources`
      }, () => {
        const newId = id('src');
        db.prepare('INSERT INTO sources (id,project_id,title,kind,locator,excerpt,content_hash,trust_status,executable,recorded_revision,created_at) VALUES (?,?,?,?,?,?,?,?,0,?,?)')
          .run(newId, pid, title, body.kind || 'Canon text', locator, excerpt, sha256(excerpt), body.trust_status || 'author_confirmed', project.canonical_revision, now());
        db.prepare('INSERT INTO search_docs (doc_id,project_id,doc_type,title,locator,body,recorded_revision) VALUES (?,?,?,?,?,?,?)')
          .run(newId, pid, 'source', title, locator, excerpt, project.canonical_revision);
        return newId;
      });
      const source = db.prepare('SELECT * FROM sources WHERE id = ?').get(sid);
      return sendJson(res, 201, { ok: true, source, undoId });
    }
  }

  const srcDelM = sub.match(/^sources\/([^/]+)\/delete$/);
  if (srcDelM && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const sid = decodeURIComponent(srcDelM[1]);
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'sources',
      label: 'Removed source span', returnTo: `/p/${pid}/sources`
    }, () => {
      db.prepare('DELETE FROM sources WHERE id = ? AND project_id = ?').run(sid, pid);
      db.prepare('DELETE FROM search_docs WHERE doc_id = ? AND project_id = ?').run(sid, pid);
    });
    return sendJson(res, 200, { ok: true, undoId });
  }

  if (sub === 'retrieval' && method === 'GET') {
    const query = url.searchParams.get('q') || '';
    const results = engine.searchProject(db, pid, query);
    const entities = db.prepare('SELECT canonical_name FROM entities WHERE project_id = ? ORDER BY canonical_name LIMIT 12').all(pid);
    return sendJson(res, 200, { project, role, query, results, entities });
  }

  if (sub === 'context' && method === 'GET') {
    const chapters = db.prepare('SELECT id, story_position, title FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
    const chapter = resolveChapter();
    const packet = engine.buildContextPacket(db, pid, chapter?.id);
    return sendJson(res, 200, { project, role, chapters, chapter, packet });
  }

  if (sub === 'taxonomy' && method === 'POST') {
    requirePermission(db, pid, user, 'edit_draft');
    const curBp = engine.getBlueprint(db, pid);
    let nextCategories = Array.isArray(body.custom_categories)
      ? body.custom_categories.map(x => String(x || '').trim()).filter(Boolean)
      : [...(curBp.custom_categories || [])];

    if (body.rename_category && typeof body.rename_category === 'object') {
      const fromCat = String(body.rename_category.from || '').trim();
      const toCat = String(body.rename_category.to || '').trim().slice(0, 40);
      if (fromCat && toCat && fromCat !== toCat) {
        db.prepare('UPDATE entities SET kind = ? WHERE project_id = ? AND LOWER(kind) = LOWER(?)')
          .run(toCat, pid, fromCat);
        nextCategories = nextCategories.map(c => (c.toLowerCase() === fromCat.toLowerCase() ? toCat : c));
        if (!nextCategories.some(c => c.toLowerCase() === toCat.toLowerCase())) {
          nextCategories.push(toCat);
        }
      }
    }
    if (body.add_category) {
      const added = String(body.add_category || '').trim().slice(0, 40);
      if (added && !nextCategories.some(c => c.toLowerCase() === added.toLowerCase())) {
        nextCategories.push(added);
      }
    }
    if (body.remove_category) {
      const rem = String(body.remove_category || '').trim().toLowerCase();
      nextCategories = nextCategories.filter(c => c.toLowerCase() !== rem);
    }

    if (body.title !== undefined || body.subtitle !== undefined) {
      const nextTitle = body.title !== undefined ? String(body.title || '').trim() : project.title;
      const nextSub = body.subtitle !== undefined ? String(body.subtitle || '').trim() : (project.subtitle || '');
      if (nextTitle) {
        db.prepare('UPDATE projects SET title = ?, subtitle = ? WHERE id = ?').run(nextTitle, nextSub, pid);
      }
    }

    const updatedBp = engine.saveBlueprint(db, pid, user, {
      ...curBp,
      genre: body.genre !== undefined ? String(body.genre || '').trim() : curBp.genre,
      unit_label: body.unit_label !== undefined ? body.unit_label : curBp.unit_label,
      index_label: body.index_label !== undefined ? body.index_label : curBp.index_label,
      custom_categories: nextCategories
    });
    const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY created_at DESC').all(pid);
    return sendJson(res, 200, {
      ok: true,
      project: engine.getProject(db, pid),
      blueprint: updatedBp,
      entities
    });
  }

  // Adaptive Evolutionary Continuity Engine: Relationships, Arc Chronicles & Emergent Rule Proposals
  if (sub === 'evolution' && method === 'GET') {
    const chapter = resolveChapter();
    const relations = evolution.listEntityRelations(db, pid);
    const chronicles = evolution.listArcChronicles(db, pid);
    const proposals = evolution.proposeEvolutionaryUpdates(db, pid, chapter?.id || null);
    return sendJson(res, 200, { ok: true, relations, chronicles, proposals });
  }

  if (sub === 'relations' && method === 'POST') {
    const relation = evolution.upsertEntityRelation(db, pid, user, {
      fromEntityId: body.from_entity_id,
      toEntityId: body.to_entity_id,
      relationType: body.relation_type,
      trustScore: body.trust_score,
      notes: body.notes,
      validFrom: body.valid_from || 1
    });
    return sendJson(res, 201, { ok: true, relation, relations: evolution.listEntityRelations(db, pid) });
  }

  const relDelM = sub.match(/^relations\/([^/]+)\/delete$/);
  if (relDelM && method === 'POST') {
    evolution.deleteEntityRelation(db, pid, decodeURIComponent(relDelM[1]), user);
    return sendJson(res, 200, { ok: true, relations: evolution.listEntityRelations(db, pid) });
  }

  if (sub === 'chronicles/compile' && method === 'POST') {
    const chronicles = evolution.compileArcChronicles(db, pid, user);
    return sendJson(res, 200, { ok: true, chronicles });
  }

  if (sub === 'evolution/promote-rule' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_rules');
    const name = String(body.name || '').trim();
    const desc = String(body.description || '').trim();
    if (!name || !desc) throw new HttpError(422, 'VALIDATION_ERROR', 'Rule name and description are required.');
    const sev = ['BLOCKING', 'REVIEW', 'ADVISORY'].includes(body.severity) ? body.severity : 'REVIEW';
    const rid = id('rule');
    db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(rid, pid, name, 'custom_lexical', sev, desc, '{}', 1, 1, now());
    const rule = db.prepare('SELECT * FROM rules WHERE id = ?').get(rid);
    return sendJson(res, 201, { ok: true, rule });
  }

  if (sub === 'settings' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_team');
    const title = String(body.title || '').trim();
    const subtitle = body.subtitle !== undefined ? String(body.subtitle || '').trim() : (project.subtitle || '');
    const budget = Math.max(100000, Math.round(Number(body.budgetDollars || 12) * 1e6));
    if (!title) throw new HttpError(422, 'TITLE_REQUIRED', 'Project title is required.');
    const { undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'meta',
      label: 'Updated project settings', returnTo: `/p/${pid}/settings`
    }, () => {
      db.prepare('UPDATE projects SET title = ?, subtitle = ?, budget_limit_micros = ? WHERE id = ?').run(title, subtitle, budget, pid);
      if (body.unit_label !== undefined || body.index_label !== undefined || Array.isArray(body.custom_categories) || body.genre !== undefined) {
        const curBp = engine.getBlueprint(db, pid);
        engine.saveBlueprint(db, pid, user, {
          ...curBp,
          genre: body.genre !== undefined ? body.genre : curBp.genre,
          unit_label: body.unit_label !== undefined ? body.unit_label : curBp.unit_label,
          index_label: body.index_label !== undefined ? body.index_label : curBp.index_label,
          custom_categories: Array.isArray(body.custom_categories) ? body.custom_categories : curBp.custom_categories
        });
      }
    });
    return sendJson(res, 200, { ok: true, project: engine.getProject(db, pid), blueprint: engine.getBlueprint(db, pid), undoId });
  }

  if (sub === 'restart' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_team');
    abortProjectRuns(db, pid);
    const keepWorld = body.keep_world !== false && body.keep_world !== '0';
    const { result: updated, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'full_project',
      label: `Restarted "${project.title}"`, returnTo: `/p/${pid}/folio`
    }, () => engine.restartProject(db, pid, user, { keepWorld, newTitle: body.new_title }));
    return sendJson(res, 200, { ok: true, project: updated, undoId });
  }

  if (sub === 'delete' && method === 'POST') {
    requirePermission(db, pid, user, 'manage_team');
    abortProjectRuns(db, pid);
    const { result: out, undoId } = withUndo(db, {
      userId: user.id, projectId: pid, scope: 'full_project',
      label: `Deleted workspace "${project.title}"`, returnTo: '/'
    }, () => engine.deleteProject(db, pid, user));
    return sendJson(res, 200, { ok: true, ...out, undoId });
  }

  throw new HttpError(404, 'API_NOT_FOUND', `Unknown project API route: ${sub}`);
}

module.exports = { handleApiRequest };
