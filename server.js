'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { openDb, seedTestFixtures } = require('./src/db');
const { id, now, sha256, HttpError, toInt } = require('./src/util');
const {
  authenticate, loginWithPassword, registerUser, logout, sessionCookie, clearSessionCookie,
  requirePermission, verifyCsrf
} = require('./src/auth');
const engine = require('./src/engine');
const { recordUndo, withUndo, getLatestUndo, executeUndo } = require('./src/undo');
const { runBus, discoverLocalModels, getProviderConfig, getStudioAiKeyStatus, saveStudioAiKeys, suggestSpanRewrite, startRun, cancelRun, abortProjectRuns } = require('./src/provider');
const { ideate } = require('./src/ideate');
const { handleApiRequest } = require('./src/api');
const pNav = require('./src/views/pages-narrative');
const pComp = require('./src/views/pages-compiler');
const pGuide = require('./src/views/pages-guide');
const pStudio = require('./src/views/pages-studio');

const STYLES_PATH = path.resolve(__dirname, '..', 'PALIMPSEST', 'styles.css');
const ATELIER_CSS_PATH = path.resolve(__dirname, 'public', 'atelier.css');
const MPA_JS_PATH = path.resolve(__dirname, 'public', 'mpa.js');
const WEB_DIST_DIR = path.resolve(__dirname, 'web', 'dist');
const WEB_INDEX_PATH = path.join(WEB_DIST_DIR, 'index.html');

const SPA_MIME = {
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8'
};

const staticCacheMap = new Map();
function readStaticCached(filePath) {
  const st = fs.statSync(filePath);
  const prev = staticCacheMap.get(filePath);
  if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size) return prev;
  const buf = fs.readFileSync(filePath);
  const etag = `"${Math.trunc(st.mtimeMs).toString(36)}-${buf.length.toString(36)}"`;
  const entry = { mtimeMs: st.mtimeMs, size: st.size, buf, etag };
  staticCacheMap.set(filePath, entry);
  return entry;
}

function serveStaticAsset(req, res, url, filePath, contentType) {
  const { buf, etag } = readStaticCached(filePath);
  const versioned = url.searchParams.has('v');
  if (versioned && req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable' });
    return res.end();
  }
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': buf.length,
    ETag: etag,
    'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'no-store, max-age=0'
  });
  return res.end(buf);
}

function readBody(req, maxBytes = 1024 * 512) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > maxBytes) { req.destroy(); reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large.')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const ct = String(req.headers['content-type'] || '');
      if (ct.includes('application/json')) {
        try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new HttpError(400, 'BAD_JSON', 'Invalid JSON body.')); }
      } else {
        const params = new URLSearchParams(raw);
        const out = Object.fromEntries(params.entries());
        out._params = params;
        resolve(out);
      }
    });
    req.on('error', reject);
  });
}

function sendHtml(res, status, htmlText, headers = {}) {
  const buf = Buffer.from(htmlText, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': buf.length,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    ...headers
  });
  res.end(buf);
}

function sendJson(res, status, data, headers = {}) {
  const buf = Buffer.from(JSON.stringify(data, null, 2), 'utf8');
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length, ...headers });
  res.end(buf);
}

function safeLocalPath(rawPath, fallback = '/') {
  const s = String(rawPath || '').trim();
  return (s.startsWith('/') && !s.startsWith('//') && !s.includes('\\')) ? s : fallback;
}

function sendDownload(res, filename, content, contentType = 'text/plain; charset=utf-8') {
  const buf = Buffer.from(content, 'utf8');
  const cleanName = String(filename || 'download.txt').replace(/["\r\n\\]/g, '_');
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${cleanName}"`,
    'Content-Length': buf.length
  });
  res.end(buf);
}

function redirect(res, location, flash = null, headers = {}) {
  let loc = location;
  if (flash) {
    const sep = loc.includes('?') ? '&' : '?';
    loc += `${sep}flash=${encodeURIComponent(flash.text)}&ftype=${encodeURIComponent(flash.type || 'ok')}`;
    if (flash.undoId) loc += `&undo=${encodeURIComponent(flash.undoId)}`;
  }
  res.writeHead(303, { Location: loc, ...headers });
  res.end();
}

function createApp({ dbPath = path.join(__dirname, 'data', 'palimpsest.sqlite'), seedFixtures = false, spaMode = false } = {}) {
  const db = openDb(dbPath);
  if (seedFixtures) seedTestFixtures(db);
  const useSpa = Boolean(spaMode && fs.existsSync(WEB_INDEX_PATH));
  // Clean up any in-flight runs interrupted by a prior server stop
  const orphanedRuns = db.prepare("SELECT id FROM runs WHERE status IN ('ACCEPTED','PREFLIGHT','PLANNING','DRAFTING','VALIDATING')").all();
  if (orphanedRuns.length > 0) {
    const tBoot = now();
    db.prepare("UPDATE runs SET status = 'FAILED', stage = 'FAILED', updated_at = ? WHERE status IN ('ACCEPTED','PREFLIGHT','PLANNING','DRAFTING','VALIDATING')").run(tBoot);
    for (const r of orphanedRuns) {
      const lastSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM run_events WHERE run_id = ?').get(r.id).s;
      db.prepare('INSERT INTO run_events (run_id,seq,type,message,payload_json,created_at) VALUES (?,?,?,?,?,?)')
        .run(r.id, lastSeq + 1, 'run.failed', 'Run interrupted by server restart — start a new run when ready.', '{}', tBoot);
    }
  }

  function loadContext(req, url, projectId = null) {
    const user = authenticate(db, req);
    const flashText = url.searchParams.get('flash');
    const flash = flashText ? { text: flashText, type: url.searchParams.get('ftype') || 'ok', undoId: url.searchParams.get('undo') || '' } : null;
    if (!user) return { user: null, flash };

    const projects = db.prepare(`
      SELECT p.*, m.role,
        (SELECT COUNT(*) FROM chapters c WHERE c.project_id = p.id) AS chapter_count,
        (SELECT COUNT(*) FROM curriculum_nodes n WHERE n.project_id = p.id) AS node_count,
        (SELECT COALESCE(MAX(p.canonical_revision - cp.applied_revision), 0) FROM consumer_checkpoints cp WHERE cp.project_id = p.id) AS pending_lag
      FROM projects p JOIN memberships m ON m.project_id = p.id
      WHERE m.user_id = ?
      ORDER BY p.created_at ASC
    `).all(user.id);

    const dismissedRows = db.prepare('SELECT section_key FROM user_section_tips WHERE user_id = ?').all(user.id);
    const dismissedTips = new Set(dismissedRows.map(r => r.section_key));

    let project = null, role = null, workflow = null, pulse = null;
    if (projectId) {
      project = engine.getProject(db, projectId);
      role = requirePermission(db, projectId, user, 'read');
      const reqChId = url.searchParams.get('chapter');
      const ch = (reqChId && db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(reqChId, projectId))
        || db.prepare("SELECT * FROM chapters WHERE project_id = ? ORDER BY CASE WHEN status = 'draft' THEN 0 ELSE 1 END, story_position DESC LIMIT 1").get(projectId);
      const draft = ch ? engine.getLatestDraft(db, ch.id) : null;
      const report = draft ? db.prepare('SELECT * FROM validation_reports WHERE draft_id = ? ORDER BY created_at DESC LIMIT 1').get(draft.id) : null;
      const projs = engine.getProjectionStatus(db, projectId);
      const maxLag = projs.reduce((m, x) => Math.max(m, x.lag), 0);
      const entityCount = db.prepare('SELECT COUNT(*) AS n FROM entities WHERE project_id = ?').get(projectId).n;
      const factCount = db.prepare('SELECT COUNT(*) AS n FROM fact_history WHERE project_id = ? AND recorded_to IS NULL').get(projectId).n;
      const ruleCount = db.prepare('SELECT COUNT(*) AS n FROM rules WHERE project_id = ? AND enabled = 1').get(projectId).n;
      const bp = engine.getBlueprint(db, projectId);
      pulse = { entityCount, factCount, ruleCount, blueprint: bp };
      workflow = { project, chapter: ch, draft, report, maxLag, entityCount, factCount, ruleCount };
    }

    const cleanParams = new URLSearchParams(url.searchParams);
    cleanParams.delete('flash');
    cleanParams.delete('ftype');
    cleanParams.delete('undo');
    const cleanSearch = cleanParams.toString();
    const currentPath = url.pathname + (cleanSearch ? `?${cleanSearch}` : '');
    const provider = getProviderConfig(db);
    const aiKeys = getStudioAiKeyStatus(db);
    const lastUndo = getLatestUndo(db, user.id, projectId);

    return { user, csrf: user.csrf_token, projects, project, role, workflow, pulse, flash, dismissedTips, currentPath, provider, aiKeys, lastUndo };
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const method = req.method.toUpperCase();

    try {
      // Static assets: RAM-cached + immutable with ?v= hash, ETag 304, or no-store unversioned
      if (method === 'GET' && pathname === '/static/styles.css') {
        return serveStaticAsset(req, res, url, STYLES_PATH, 'text/css; charset=utf-8');
      }
      if (method === 'GET' && pathname === '/static/atelier.css') {
        return serveStaticAsset(req, res, url, ATELIER_CSS_PATH, 'text/css; charset=utf-8');
      }
      if (method === 'GET' && pathname === '/static/mpa.js') {
        return serveStaticAsset(req, res, url, MPA_JS_PATH, 'application/javascript; charset=utf-8');
      }

      // React SPA built assets (/assets/*)
      if (method === 'GET' && pathname.startsWith('/assets/')) {
        const rel = pathname.replace(/^\/+/, '');
        const resolved = path.resolve(WEB_DIST_DIR, rel);
        if (resolved.startsWith(WEB_DIST_DIR) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          const ext = path.extname(resolved).toLowerCase();
          const { buf, etag } = readStaticCached(resolved);
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=31536000, immutable' });
            return res.end();
          }
          res.writeHead(200, {
            'Content-Type': SPA_MIME[ext] || 'application/octet-stream',
            'Content-Length': buf.length,
            ETag: etag,
            'Cache-Control': 'public, max-age=31536000, immutable'
          });
          return res.end(buf);
        }
      }

      // JSON API layer for React Studio (/api/*)
      if (pathname.startsWith('/api/')) {
        return await handleApiRequest({ db, req, res, url, pathname, method, readBody });
      }

      // Serve React SPA shell for browser page routes when enabled
      if (
        useSpa
        && method === 'GET'
        && !pathname.startsWith('/static/')
        && !pathname.includes('/export/')
        && !/^\/p\/[^/]+\/runs\/[^/]+\/events$/.test(pathname)
        && !pathname.startsWith('/ai/')
      ) {
        const { buf } = readStaticCached(WEB_INDEX_PATH);
        return sendHtml(res, 200, buf.toString('utf8'), {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
          Pragma: 'no-cache'
        });
      }

      // Auth routes (Login + First-time Owner Registration)
      if (pathname === '/login' || pathname === '/register') {
        const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
        const isFirstSetup = userCount === 0;
        if (method === 'GET') {
          const flash = url.searchParams.get('flash') ? { text: url.searchParams.get('flash'), type: url.searchParams.get('ftype') || 'ok' } : null;
          return sendHtml(res, 200, pNav.authPage({ mode: pathname === '/register' ? 'register' : 'login', flash, isFirstSetup }));
        }
        if (method === 'POST' && pathname === '/login') {
          const body = await readBody(req);
          const result = loginWithPassword(db, body.email, body.password);
          if (!result) return redirect(res, '/login', { type: 'error', text: 'Invalid email or password.' });
          return redirect(res, '/', { text: `Signed in as ${result.user.name}.` }, { 'Set-Cookie': sessionCookie(result.session.token) });
        }
        if (method === 'POST' && pathname === '/register') {
          const body = await readBody(req);
          const result = registerUser(db, { name: body.name, email: body.email, password: body.password, role: 'Owner' });
          return redirect(res, '/', { text: `Welcome, ${result.user.name}. Your workspace account is ready.` }, { 'Set-Cookie': sessionCookie(result.session.token) });
        }
      }

      if (pathname === '/logout' && method === 'POST') {
        const user = authenticate(db, req);
        const body = await readBody(req);
        if (user) verifyCsrf(user, body._csrf);
        logout(db, req);
        return redirect(res, '/login', { text: 'Signed out.' }, { 'Set-Cookie': clearSessionCookie() });
      }

      // Everything else requires authentication
      const user = authenticate(db, req);
      if (!user) {
        if (pathname.startsWith('/api/')) return sendJson(res, 401, { error: 'UNAUTHENTICATED' });
        return redirect(res, '/login');
      }

      // Parse body and verify CSRF on all POST/PATCH/DELETE mutations
      let body = null;
      if (['POST', 'PATCH', 'DELETE'].includes(method)) {
        body = await readBody(req);
        verifyCsrf(user, body._csrf || req.headers['x-csrf-token']);
      }

      // Root shelf, walkthrough, section pointers, system guide & setup
      if (pathname === '/' && method === 'GET') {
        const ctx = loadContext(req, url);
        const walkthrough = pGuide.computeWalkthroughProgress(db, user.id);
        let heroExcerpt = '';
        if (ctx.projects.length) {
          const dr = db.prepare("SELECT content FROM draft_versions WHERE project_id = ? AND length(trim(content)) > 0 ORDER BY created_at DESC LIMIT 1").get(ctx.projects[0].id);
          if (dr) heroExcerpt = dr.content.replace(/\s+/g, ' ').trim().slice(0, 180);
        }
        return sendHtml(res, 200, pNav.shelfPage(ctx, ctx.projects, { walkthrough, heroExcerpt }));
      }
      if (pathname === '/undo' && method === 'POST') {
        const resUndo = executeUndo(db, user, { undoId: String(body.undo_id || ''), projectId: String(body.project_id || '') });
        if (String(req.headers.accept || '').includes('application/json')) {
          return sendJson(res, 200, { ok: true, ...resUndo });
        }
        const dest = safeLocalPath(body.return_to || resUndo.returnTo || '/');
        return redirect(res, dest, { text: `Undid: ${resUndo.undone}.` });
      }
      if (pathname === '/tips/dismiss' && method === 'POST') {
        const key = String(body.section_key || '').trim();
        const safeBack = safeLocalPath(body.return_to || '/');
        let undoId = null;
        if (key) {
          ({ undoId } = withUndo(db, { userId: user.id, scope: 'user_tips', label: `Dismissed ${key} tip`, returnTo: safeBack }, () => {
            db.prepare('INSERT OR IGNORE INTO user_section_tips (user_id, section_key, dismissed_at) VALUES (?,?,?)').run(user.id, key, now());
          }));
        }
        if (String(req.headers.accept || '').includes('application/json')) {
          return sendJson(res, 200, { ok: true, dismissed: key, undoId });
        }
        return redirect(res, safeBack, { text: 'Section pointer hidden.', undoId });
      }
      if (pathname === '/tips/reset' && method === 'POST') {
        const safeBack = safeLocalPath(body.return_to || '/');
        const { undoId } = withUndo(db, { userId: user.id, scope: 'user_tips', label: 'Restored section pointers', returnTo: safeBack }, () => {
          db.prepare('DELETE FROM user_section_tips WHERE user_id = ?').run(user.id);
        });
        return redirect(res, safeBack, { text: 'All first-time section pointers have been restored.', undoId });
      }
      if (pathname === '/walkthrough' && method === 'GET') {
        const ctx = loadContext(req, url);
        const progress = pGuide.computeWalkthroughProgress(db, user.id);
        return sendHtml(res, 200, pGuide.walkthroughPage(ctx, progress));
      }
      if (pathname === '/guide' && method === 'GET') {
        const ctx = loadContext(req, url);
        const stats = {
          projects: db.prepare('SELECT COUNT(*) AS n FROM projects').get().n,
          drafts: db.prepare('SELECT COUNT(*) AS n FROM draft_versions').get().n,
          events: db.prepare('SELECT COUNT(*) AS n FROM domain_events').get().n,
          reports: db.prepare('SELECT COUNT(*) AS n FROM validation_reports').get().n
        };
        return sendHtml(res, 200, pGuide.guidePage(ctx, { provider: ctx.provider, stats }));
      }
      if (pathname === '/ai/local-models' && method === 'GET') {
        const info = await discoverLocalModels();
        return sendJson(res, 200, info);
      }
      if (pathname === '/settings/ai-keys' && method === 'POST') {
        const safeBack = safeLocalPath(body.return_to || '/');
        const { result: { config }, undoId } = withUndo(db, { userId: user.id, scope: 'ai_keys', label: 'Updated AI provider configuration', returnTo: safeBack }, () =>
          saveStudioAiKeys(db, user, body)
        );
        const msg = config.configured
          ? `AI provider pool active: ${config.label}.`
          : 'Updated AI provider configuration.';
        return redirect(res, safeBack, { text: msg, undoId });
      }
      if (pathname === '/ai/ideate' && method === 'POST') {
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
      if (pathname === '/setup') {
        const ctx = loadContext(req, url);
        if (method === 'GET') return sendHtml(res, 200, pNav.setupPage(ctx));
        if (method === 'POST') {
          let extraRules = Array.isArray(body.extraRules) ? body.extraRules : [];
          if (body._params) {
            const names = body._params.getAll('extra_rule_name');
            const modes = body._params.getAll('extra_rule_mode');
            const sevs = body._params.getAll('extra_rule_severity');
            const phrases = body._params.getAll('extra_rule_phrase');
            const preds = body._params.getAll('extra_rule_predicate');
            const blocked = body._params.getAll('extra_rule_blocked');
            const tiers = body._params.getAll('extra_rule_tiers');
            const verbs = body._params.getAll('extra_rule_verbs');
            const unlocks = body._params.getAll('extra_rule_unlock');
            const descs = body._params.getAll('extra_rule_desc');
            const len = Math.max(names.length, descs.length, phrases.length, modes.length);
            for (let i = 0; i < len; i++) {
              extraRules.push({
                name: names[i] || '',
                rule_mode: modes[i] || '',
                severity: sevs[i] || 'REVIEW',
                forbidden_phrase: phrases[i] || '',
                target_predicate: preds[i] || '',
                blocked_values: blocked[i] || '',
                tier_order: tiers[i] || '',
                trigger_verbs: verbs[i] || '',
                unlock_chapter: unlocks[i] || '',
                description: descs[i] || ''
              });
            }
          }
          const pid = engine.createProject(db, user, { ...body, extraRules });
          const ruleCount = db.prepare('SELECT COUNT(*) AS n FROM rules WHERE project_id = ?').get(pid).n;
          const dest = body.domain === 'curriculum' ? `/p/${pid}/syllabus` : `/p/${pid}/folio`;
          return redirect(res, dest, { text: `Created project "${body.title}" at canonical revision 1 with ${ruleCount} active continuity rule(s).` });
        }
      }

      // Project-scoped routes: /p/:pid/...
      const m = pathname.match(/^\/p\/([^/]+)(?:\/(.*))?$/);
      if (!m) return sendHtml(res, 404, '<h1>404 Not Found</h1><p><a href="/">Return to shelf</a></p>');

      const pid = decodeURIComponent(m[1]);
      const sub = m[2] || 'folio';
      const ctx = loadContext(req, url, pid);

      // Helper to resolve active chapter
      const resolveChapter = () => {
        const chId = url.searchParams.get('chapter') || body?.chapter_id;
        return (chId && db.prepare('SELECT * FROM chapters WHERE id = ? AND project_id = ?').get(chId, pid))
          || db.prepare("SELECT * FROM chapters WHERE project_id = ? ORDER BY CASE WHEN status = 'draft' THEN 0 ELSE 1 END, story_position DESC LIMIT 1").get(pid);
      };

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

      // --- Blueprint & Chapter Beat Architect ---
      if (sub === 'blueprint') {
        if (method === 'GET') {
          const blueprint = engine.getBlueprint(db, pid);
          return sendHtml(res, 200, pStudio.blueprintPage(ctx, { blueprint }));
        }
        if (method === 'POST') {
          const { undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'meta', label: 'Updated Book Blueprint', returnTo: `/p/${pid}/blueprint` }, () =>
            engine.saveBlueprint(db, pid, user, body)
          );
          return redirect(res, `/p/${pid}/blueprint`, { text: 'Saved Book Blueprint & voice settings.', undoId });
        }
      }

      if (sub === 'architect' && method === 'GET') {
        const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        const chapter = resolveChapter();
        const beats = chapter ? engine.listBeats(db, pid, chapter.id) : [];
        const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY canonical_name').all(pid);
        const facts = chapter ? engine.queryFactsAt(db, pid, chapter.story_position, ctx.project.canonical_revision) : [];
        const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ? ORDER BY introduced_at').all(pid);
        const blueprint = engine.getBlueprint(db, pid);
        return sendHtml(res, 200, pStudio.architectPage(ctx, { chapters, chapter, beats, entities, facts, arcs, blueprint }));
      }

      if (sub === 'chapters/meta' && method === 'POST') {
        const { result: ch, undoId } = withUndo(db, { userId: user.id, projectId: pid, chapterId: body.chapter_id, scope: 'meta', label: 'Updated chapter metadata', returnTo: `/p/${pid}/architect?chapter=${body.chapter_id}` }, () =>
          engine.updateChapterMeta(db, pid, body.chapter_id, user, {
            title: body.title,
            pov: body.pov,
            location: body.location,
            timeOfDay: body.time_of_day,
            targetTension: body.target_tension,
            targetWords: body.target_words
          })
        );
        return redirect(res, `/p/${pid}/architect?chapter=${ch.id}`, { text: `Updated scene metadata for Chapter ${ch.story_position}.`, undoId });
      }

      if (sub === 'beats/create' && method === 'POST') {
        const { result: beat, undoId } = withUndo(db, { userId: user.id, projectId: pid, chapterId: body.chapter_id, scope: 'beats', label: b => `Added beat "${b.title}"`, returnTo: `/p/${pid}/architect?chapter=${body.chapter_id}` }, () =>
          engine.addBeat(db, pid, body.chapter_id, user, {
            title: body.title,
            detail: body.detail,
            charactersText: body.characters_text,
            itemsText: body.items_text,
            targetTension: body.target_tension
          })
        );
        return redirect(res, `/p/${pid}/architect?chapter=${beat.chapter_id}`, { text: `Added scene beat #${beat.seq}: "${beat.title}".`, undoId });
      }

      const beatMoveM = sub.match(/^beats\/([^/]+)\/move$/);
      if (beatMoveM && method === 'POST') {
        const { undoId } = withUndo(db, { userId: user.id, projectId: pid, chapterId: body.chapter_id, scope: 'beats', label: 'Reordered scene beats', returnTo: `/p/${pid}/architect?chapter=${body.chapter_id}` }, () =>
          engine.moveBeat(db, pid, beatMoveM[1], body.direction, user)
        );
        return redirect(res, `/p/${pid}/architect?chapter=${body.chapter_id}`, { text: 'Reordered scene beat.', undoId });
      }

      const beatDelM = sub.match(/^beats\/([^/]+)\/delete$/);
      if (beatDelM && method === 'POST') {
        const { undoId } = withUndo(db, { userId: user.id, projectId: pid, chapterId: body.chapter_id, scope: 'beats', label: 'Removed scene beat', returnTo: `/p/${pid}/architect?chapter=${body.chapter_id}` }, () =>
          engine.deleteBeat(db, pid, beatDelM[1], user)
        );
        return redirect(res, `/p/${pid}/architect?chapter=${body.chapter_id}`, { text: 'Removed scene beat.', undoId });
      }

      // --- Narrative & Memory pages ---
      if (sub === 'folio' && method === 'GET') {
        const chapters = db.prepare(`
          SELECT c.*,
            (SELECT version FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1) AS latest_version,
            (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1) AS latest_content,
            (SELECT COUNT(*) FROM chapter_beats b WHERE b.chapter_id = c.id) AS beat_count
          FROM chapters c WHERE c.project_id = ? ORDER BY c.story_position ASC
        `).all(pid);
        const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ? ORDER BY introduced_at').all(pid);
        const openChangesets = db.prepare("SELECT * FROM change_sets WHERE project_id = ? AND status IN ('staged','approved') ORDER BY created_at DESC").all(pid);
        const entityCount = db.prepare('SELECT COUNT(*) AS n FROM entities WHERE project_id = ?').get(pid).n;
        const factCount = db.prepare('SELECT COUNT(*) AS n FROM fact_history WHERE project_id = ? AND recorded_to IS NULL').get(pid).n;
        const blueprint = engine.getBlueprint(db, pid);
        return sendHtml(res, 200, pNav.folioPage(ctx, { chapters, arcs, openChangesets, entityCount, factCount, blueprint }));
      }

      if (sub === 'chapters/create' && method === 'POST') {
        const { result: ch, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'full_project', label: c => `Created Chapter "${c.title}"`, returnTo: `/p/${pid}/folio` }, () =>
          engine.createChapter(db, pid, user, {
            storyPosition: body.story_position,
            title: body.title,
            location: body.location
          })
        );
        return redirect(res, `/p/${pid}/manuscript?chapter=${ch.id}`, { text: `Created Chapter ${ch.story_position}: "${ch.title}".`, undoId });
      }

      if (sub === 'restart' && method === 'POST') {
        requirePermission(db, pid, user, 'manage_team');
        abortProjectRuns(db, pid);
        const keepWorld = body.keep_world !== '0';
        const { result: updated, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'full_project', label: `Restarted "${ctx.project.title}"`, returnTo: `/p/${pid}/folio` }, () =>
          engine.restartProject(db, pid, user, { keepWorld, newTitle: body.new_title })
        );
        const dest = ctx.project.domain === 'curriculum' ? `/p/${pid}/syllabus` : `/p/${pid}/manuscript`;
        return redirect(res, dest, {
          text: keepWorld
            ? `Restarted "${updated.title}" from Chapter 1 (World Bible & Blueprint preserved).`
            : `Reset "${updated.title}" to a completely blank workspace.`,
          undoId
        });
      }

      if (sub === 'delete' && method === 'POST') {
        requirePermission(db, pid, user, 'manage_team');
        abortProjectRuns(db, pid);
        const { result: out, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'full_project', label: `Deleted workspace "${ctx.project.title}"`, returnTo: `/p/${pid}/folio` }, () =>
          engine.deleteProject(db, pid, user)
        );
        return redirect(res, '/', { text: `Deleted workspace "${out.title}".`, undoId });
      }

      const chResetM = sub.match(/^chapters\/([^/]+)\/reset$/);
      if (chResetM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        abortProjectRuns(db, pid);
        const cid = decodeURIComponent(chResetM[1]);
        const { result: ch, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'full_project', label: 'Cleared chapter draft', returnTo: `/p/${pid}/manuscript?chapter=${cid}` }, () =>
          engine.resetChapter(db, pid, cid, user, { clearBeats: body.clear_beats === '1' })
        );
        const safeBack = safeLocalPath(body.return_to, `/p/${pid}/manuscript?chapter=${ch.id}`);
        return redirect(res, safeBack, {
          text: `Cleared Chapter ${ch.story_position} ("${ch.title}") to a fresh blank draft.`,
          undoId
        });
      }

      const chDelM = sub.match(/^chapters\/([^/]+)\/delete$/);
      if (chDelM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        abortProjectRuns(db, pid);
        const cid = decodeURIComponent(chDelM[1]);
        const { result: out, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'full_project', label: 'Deleted chapter', returnTo: `/p/${pid}/folio` }, () =>
          engine.deleteChapter(db, pid, cid, user)
        );
        return redirect(res, `/p/${pid}/folio`, { text: `Deleted chapter "${out.title}".`, undoId });
      }

      if (sub === 'manuscript' && method === 'GET') {
        const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        const chapter = resolveChapter();
        if (!chapter) return redirect(res, `/p/${pid}/syllabus`, { text: 'No narrative chapters in this project.' });
        const draft = engine.getLatestDraft(db, chapter.id);
        const history = db.prepare('SELECT version, note, content_hash, created_at FROM draft_versions WHERE chapter_id = ? ORDER BY version DESC LIMIT 6').all(chapter.id);
        const prevDraft = draft.version > 1
          ? db.prepare('SELECT content FROM draft_versions WHERE chapter_id = ? AND version = ?').get(chapter.id, draft.version - 1)
          : null;
        const diffTokens = prevDraft ? engine.computeDraftDiff(prevDraft.content, draft.content) : [];
        const beats = engine.listBeats(db, pid, chapter.id);
        const facts = engine.queryFactsAt(db, pid, chapter.story_position, ctx.project.canonical_revision);
        const entities = db.prepare('SELECT id, canonical_name, kind FROM entities WHERE project_id = ? ORDER BY canonical_name').all(pid);
        const blueprint = engine.getBlueprint(db, pid);
        const radar = engine.analyzeChapterElements(db, pid, chapter, draft.content);
        const latestReport = db.prepare('SELECT * FROM validation_reports WHERE draft_id = ? ORDER BY created_at DESC LIMIT 1').get(draft.id);
        return sendHtml(res, 200, pNav.manuscriptPage(ctx, { chapters, chapter, draft, history, facts, entities, blueprint, radar, latestReport, beats, diffTokens }));
      }

      if (sub === 'manuscript/prefs' && method === 'POST') {
        const { result: out, undoId } = withUndo(db, { userId: user.id, projectId: pid, chapterId: body.chapter_id, scope: 'meta', label: 'Changed sheet / word goal preferences', returnTo: `/p/${pid}/manuscript?chapter=${body.chapter_id || ''}` }, () =>
          engine.updateWriterPrefs(db, pid, body.chapter_id, user, {
            targetWords: body.target_words,
            fontStyle: body.font_style,
            sheetStyle: body.sheet_style
          })
        );
        if (String(req.headers.accept || '').includes('application/json')) {
          return sendJson(res, 200, { ok: true, blueprint: out.blueprint, chapter: out.chapter, undoId });
        }
        return redirect(res, `/p/${pid}/manuscript?chapter=${body.chapter_id || ''}`, { text: 'Updated sheet & word-count preferences.', undoId });
      }

      if (sub === 'manuscript/scan' && method === 'POST') {
        const ch = resolveChapter();
        const radar = engine.analyzeChapterElements(db, pid, ch, String(body.content ?? ''));
        const activeFacts = ch ? engine.queryFactsAt(db, pid, ch.story_position, ctx.project.canonical_revision) : [];
        return sendJson(res, 200, { ok: true, radar, activeFacts });
      }

      if (sub === 'manuscript/quick-fact' && method === 'POST') {
        const ch = resolveChapter();
        const vf = toInt(body.valid_from, ch ? ch.story_position : 1);
        const items = Array.isArray(body.elements) ? body.elements : [{
          name: body.name,
          kind: body.kind || 'Character',
          predicate: body.predicate || '',
          objectValue: body.object_value || '',
          validFrom: vf,
          sourceLocator: body.source_locator || (ch ? `Chapter ${ch.story_position}` : 'Write Studio')
        }];
        const validItems = items.filter(it => it && String(it.name || '').trim());
        if (!validItems.length) throw new HttpError(422, 'NAME_REQUIRED', 'Entity name is required.');
        const undoLabel = validItems.length > 1 ? `Tracked ${validItems.length} story elements` : `Tracked "${validItems[0].name}"`;
        const { result: lastOut, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'world', label: undoLabel, returnTo: `/p/${pid}/manuscript${ch ? `?chapter=${ch.id}` : ''}` }, () => {
          let out = null;
          for (const it of validItems) {
            out = engine.quickTrackElement(db, pid, user, {
              name: it.name,
              kind: it.kind || 'Item',
              predicate: it.predicate || '',
              objectValue: it.objectValue || it.object_value || '',
              validFrom: it.validFrom || vf,
              sourceLocator: it.sourceLocator || (ch ? `Chapter ${ch.story_position}` : 'Write Studio')
            });
          }
          return out;
        });
        const activeFacts = engine.queryFactsAt(db, pid, vf, ctx.project.canonical_revision);
        if (String(req.headers.accept || '').includes('application/json')) {
          const latestDraft = ch ? engine.getLatestDraft(db, ch.id) : null;
          const radar = engine.analyzeChapterElements(db, pid, ch, String(body.current_content ?? latestDraft?.content ?? ''));
          return sendJson(res, 200, { ok: true, entity: lastOut?.entity || null, fact: lastOut?.fact || null, activeFacts, radar, undoId });
        }
        return redirect(res, `/p/${pid}/manuscript${ch ? `?chapter=${ch.id}` : ''}`, { text: `Tracked in World Bible & active facts for Chapter ${vf}.`, undoId });
      }

      if (sub === 'manuscript/save' && method === 'POST') {
        const beforeDraft = body.chapter_id ? engine.getLatestDraft(db, body.chapter_id) : null;
        const { result: saved, undoId } = withUndo(db, {
          userId: user.id,
          projectId: pid,
          chapterId: body.chapter_id,
          scope: 'draft',
          label: 'Saved draft edit',
          returnTo: `/p/${pid}/manuscript?chapter=${body.chapter_id}`,
          shouldRecord: s => Boolean(!beforeDraft || s.version > beforeDraft.version)
        }, () => engine.saveDraft(db, pid, body.chapter_id, user, {
          content: body.content,
          expectedVersion: toInt(body.expected_version),
          note: body.note || 'Manual edit'
        }));
        return redirect(res, `/p/${pid}/manuscript?chapter=${body.chapter_id}`, { text: `Saved server draft v${saved.version} (${saved.content_hash.slice(0, 16)}). Canon unchanged.`, undoId });
      }

      if (sub === 'manuscript/restore-version' && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const targetVer = toInt(body.target_version, 1);
        const oldDraft = db.prepare('SELECT * FROM draft_versions WHERE project_id = ? AND chapter_id = ? AND version = ?').get(pid, body.chapter_id, targetVer);
        if (!oldDraft) throw new HttpError(404, 'DRAFT_NOT_FOUND', 'Version not found.');
        const latest = engine.getLatestDraft(db, body.chapter_id);
        const { result: restored, undoId } = withUndo(db, {
          userId: user.id,
          projectId: pid,
          chapterId: body.chapter_id,
          scope: 'draft',
          label: `Restored draft v${targetVer}`,
          returnTo: `/p/${pid}/manuscript?chapter=${body.chapter_id}`,
          shouldRecord: s => Boolean(!latest || s.version > latest.version)
        }, () => engine.saveDraft(db, pid, body.chapter_id, user, {
          content: oldDraft.content,
          expectedVersion: latest.version,
          note: `Restored from v${targetVer}`
        }));
        return redirect(res, `/p/${pid}/manuscript?chapter=${body.chapter_id}`, { text: `Restored text from v${targetVer} as new draft v${restored.version}.`, undoId });
      }

      if (sub === 'manuscript/rewrite' && method === 'POST') {
        const beforeDraft = body.chapter_id ? engine.getLatestDraft(db, body.chapter_id) : null;
        const { result: saved, undoId } = withUndo(db, {
          userId: user.id,
          projectId: pid,
          chapterId: body.chapter_id,
          scope: 'draft',
          label: 'Applied exact-span rewrite',
          returnTo: `/p/${pid}/manuscript?chapter=${body.chapter_id}`,
          shouldRecord: s => Boolean(!beforeDraft || s.version > beforeDraft.version)
        }, () => engine.applySpanRewrite(db, pid, body.chapter_id, user, {
          baseVersion: body.base_version,
          baseHash: body.base_hash,
          startCp: body.start_cp,
          endCp: body.end_cp,
          candidate: body.candidate
        }));
        return redirect(res, `/p/${pid}/manuscript?chapter=${body.chapter_id}`, { text: `Applied exact-span rewrite → server draft v${saved.version}. Revalidate before staging.`, undoId });
      }

      if (sub === 'manuscript/suggest-span' && method === 'POST') {
        const result = await suggestSpanRewrite(db, pid, body.chapter_id, user, {
          selectedText: body.selected_text,
          instruction: body.instruction,
          surrounding: body.surrounding
        });
        return sendJson(res, 200, result);
      }

      if (sub === 'validate' && method === 'POST') {
        const { report } = engine.validateDraft(db, pid, body.chapter_id, body.draft_id);
        return redirect(res, `/p/${pid}/validation?report=${report.id}`, {
          type: report.overall_status === 'PASS' ? 'ok' : 'error',
          text: `Validation ${report.overall_status}: ${report.summary}`
        });
      }

      if (sub === 'arcs' && method === 'GET') {
        const arcs = db.prepare('SELECT * FROM arcs WHERE project_id = ? ORDER BY introduced_at').all(pid);
        return sendHtml(res, 200, pNav.arcsPage(ctx, { arcs }));
      }

      if (sub === 'arcs/create' && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const title = String(body.title || '').trim();
        if (!title) throw new HttpError(422, 'TITLE_REQUIRED', 'Arc title is required.');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'arcs', label: `Added story arc "${title}"`, returnTo: `/p/${pid}/arcs` });
        const intro = Math.max(1, toInt(body.introduced_at, 1));
        const unlock = Math.max(intro, toInt(body.payoff_unlock_at, intro + 2));
        db.prepare('INSERT INTO arcs (id,project_id,title,introduced_at,last_touched,payoff_unlock_at,phase,status,forbidden_terms) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(id('arc'), pid, title, intro, intro, unlock, 'Active', 'gate_closed', String(body.forbidden_terms || '').trim());
        return redirect(res, `/p/${pid}/arcs`, { text: `Created story arc "${title}".`, undoId });
      }

      const arcTogM = sub.match(/^arcs\/([^/]+)\/toggle$/);
      if (arcTogM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const aid = decodeURIComponent(arcTogM[1]);
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'arcs', label: 'Toggled story arc gate', returnTo: `/p/${pid}/arcs` });
        db.prepare("UPDATE arcs SET status = CASE WHEN status = 'gate_closed' THEN 'unlocked' ELSE 'gate_closed' END, phase = CASE WHEN status = 'gate_closed' THEN 'Payoff Open' ELSE 'Active' END WHERE id = ? AND project_id = ?").run(aid, pid);
        return redirect(res, `/p/${pid}/arcs`, { text: 'Updated story arc payoff gate.', undoId });
      }

      const arcDelM = sub.match(/^arcs\/([^/]+)\/delete$/);
      if (arcDelM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const aid = decodeURIComponent(arcDelM[1]);
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'arcs', label: 'Removed story arc', returnTo: `/p/${pid}/arcs` });
        db.prepare('DELETE FROM arcs WHERE id = ? AND project_id = ?').run(aid, pid);
        return redirect(res, `/p/${pid}/arcs`, { text: 'Removed story arc.', undoId });
      }

      if (sub === 'lore' && method === 'GET') {
        const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY kind, canonical_name').all(pid);
        const aliases = db.prepare('SELECT * FROM entity_aliases WHERE project_id = ?').all(pid);
        const latestCh = db.prepare('SELECT MAX(story_position) AS m FROM chapters WHERE project_id = ?').get(pid);
        const currentChapterPos = latestCh?.m || 1;
        const facts = engine.queryFactsAt(db, pid, currentChapterPos, ctx.project.canonical_revision);
        return sendHtml(res, 200, pNav.lorePage(ctx, { entities, aliases, facts, currentChapterPos }));
      }

      if (sub === 'facts/create' && method === 'POST') {
        const { undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'world', label: `Added fact ${body.predicate}=${body.object_value}`, returnTo: `/p/${pid}/entity/${body.subject_id}` }, () =>
          engine.addFact(db, pid, user, {
            subjectId: body.subject_id,
            predicate: body.predicate,
            objectValue: body.object_value,
            validFrom: body.valid_from,
            validTo: body.valid_to,
            sourceLocator: body.source_locator
          })
        );
        return redirect(res, `/p/${pid}/entity/${body.subject_id}`, { text: 'Added timeline fact.', undoId });
      }

      const factDelM = sub.match(/^facts\/([^/]+)\/delete$/);
      if (factDelM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const fid = decodeURIComponent(factDelM[1]);
        const fRow = db.prepare('SELECT * FROM fact_history WHERE id = ? AND project_id = ?').get(fid, pid);
        if (!fRow) throw new HttpError(404, 'FACT_NOT_FOUND', 'Fact not found.');
        if (fRow.event_id) throw new HttpError(409, 'CANON_FACT_LOCKED', 'Canon-locked facts cannot be deleted directly; propose a Retroactive Amendment instead.');
        const safeBack = safeLocalPath(body.return_to, `/p/${pid}/entity/${fRow.subject_id}`);
        const { undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'world', label: `Removed fact ${fRow.predicate}=${fRow.object_value}`, returnTo: safeBack }, () => {
          db.prepare('DELETE FROM fact_history WHERE id = ? AND project_id = ?').run(fid, pid);
        });
        if (String(req.headers.accept || '').includes('application/json')) {
          const ch = resolveChapter();
          const vf = ch ? ch.story_position : 1;
          const activeFacts = engine.queryFactsAt(db, pid, vf, ctx.project.canonical_revision);
          const latestDraft = ch ? engine.getLatestDraft(db, ch.id) : null;
          const radar = engine.analyzeChapterElements(db, pid, ch, String(body.current_content ?? latestDraft?.content ?? ''));
          return sendJson(res, 200, { ok: true, activeFacts, radar, undoId });
        }
        return redirect(res, safeBack, { text: 'Removed timeline fact.', undoId });
      }

      if (sub === 'lore/create' && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const name = String(body.canonical_name || '').trim();
        if (!name) throw new HttpError(422, 'NAME_REQUIRED', 'Canonical name is required.');
        const { undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'world', label: `Added "${name}" to World Bible`, returnTo: `/p/${pid}/lore` }, () => {
          const eid = id('ent');
          db.prepare('INSERT INTO entities (id,project_id,kind,canonical_name,summary,created_at) VALUES (?,?,?,?,?,?)')
            .run(eid, pid, body.kind || 'Character', name, String(body.summary || '').trim(), now());
          if (String(body.alias || '').trim()) {
            db.prepare('INSERT OR IGNORE INTO entity_aliases (id,project_id,entity_id,alias,ambiguous) VALUES (?,?,?,?,?)')
              .run(id('al'), pid, eid, String(body.alias).trim(), 0);
          }
          if (String(body.fact_predicate || '').trim() && String(body.fact_value || '').trim()) {
            engine.addFact(db, pid, user, {
              subjectId: eid,
              predicate: body.fact_predicate,
              objectValue: body.fact_value,
              validFrom: body.fact_valid_from || 1,
              sourceLocator: 'Initial World Bible entry'
            });
          }
        });
        return redirect(res, `/p/${pid}/lore`, { text: `Registered entity ${name}.`, undoId });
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
        const safeBack = safeLocalPath(body.return_to, `/p/${pid}/lore`);
        const { undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'world', label: `Removed "${ent.canonical_name}"`, returnTo: safeBack }, () => {
          db.prepare('UPDATE fact_history SET object_entity_id = NULL WHERE project_id = ? AND object_entity_id = ?').run(pid, eid);
          db.prepare('UPDATE findings SET entity_id = NULL WHERE entity_id = ?').run(eid);
          db.prepare('DELETE FROM fact_history WHERE project_id = ? AND subject_id = ?').run(pid, eid);
          db.prepare('DELETE FROM entity_aliases WHERE project_id = ? AND entity_id = ?').run(pid, eid);
          db.prepare('DELETE FROM entities WHERE id = ? AND project_id = ?').run(eid, pid);
        });
        if (String(req.headers.accept || '').includes('application/json')) {
          const ch = resolveChapter();
          const vf = ch ? ch.story_position : 1;
          const activeFacts = engine.queryFactsAt(db, pid, vf, ctx.project.canonical_revision);
          const latestDraft = ch ? engine.getLatestDraft(db, ch.id) : null;
          const radar = engine.analyzeChapterElements(db, pid, ch, String(body.current_content ?? latestDraft?.content ?? ''));
          return sendJson(res, 200, { ok: true, activeFacts, radar, undoId });
        }
        return redirect(res, safeBack, { text: `Removed "${ent.canonical_name}" from World Bible.`, undoId });
      }

      const entMatch = sub.match(/^entity\/([^/]+)$/);
      if (entMatch && method === 'GET') {
        const eid = decodeURIComponent(entMatch[1]);
        const entity = db.prepare('SELECT * FROM entities WHERE id = ? AND project_id = ?').get(eid, pid);
        if (!entity) throw new HttpError(404, 'ENTITY_NOT_FOUND', 'Entity not found.');
        const aliases = db.prepare('SELECT * FROM entity_aliases WHERE entity_id = ?').all(eid);
        const history = db.prepare('SELECT * FROM fact_history WHERE project_id = ? AND subject_id = ? ORDER BY valid_from, recorded_from').all(pid, eid);
        return sendHtml(res, 200, pNav.entityPage(ctx, { entity, aliases, history }));
      }

      if (sub === 'amendments' && method === 'POST') {
        const { result: cs, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'changesets', label: 'Staged canon amendment', returnTo: `/p/${pid}/doubt` }, () =>
          engine.proposeAmendment(db, pid, user, {
            subjectId: body.subject_id,
            predicate: body.predicate,
            objectValue: body.object_value,
            validFrom: body.valid_from,
            reason: body.reason
          })
        );
        return redirect(res, `/p/${pid}/doubt`, { text: `Staged amendment proposal ${cs.id}. Requires Owner/Reviewer approval before commit.`, undoId });
      }

      if (sub === 'graph' && method === 'GET') {
        const headRev = ctx.project.canonical_revision;
        const chapters = db.prepare('SELECT id, story_position, title FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        const latestCh = chapters.length ? chapters[chapters.length - 1] : null;
        const validAt = toInt(url.searchParams.get('v'), latestCh?.story_position || 1);
        const recordedAt = Math.min(headRev, Math.max(1, toInt(url.searchParams.get('s'), headRev)));
        const facts = engine.queryFactsAt(db, pid, validAt, recordedAt);
        const entities = db.prepare('SELECT * FROM entities WHERE project_id = ? ORDER BY created_at ASC').all(pid);
        return sendHtml(res, 200, pNav.graphPage(ctx, { validAt, recordedAt, facts, headRev, entities, chapters }));
      }

      if (sub === 'sources' && method === 'GET') {
        const sources = db.prepare('SELECT * FROM sources WHERE project_id = ? ORDER BY created_at DESC').all(pid);
        return sendHtml(res, 200, pNav.sourcesPage(ctx, { sources }));
      }

      if (sub === 'sources/create' && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const sid = id('src');
        const excerpt = String(body.excerpt || '').trim();
        const title = String(body.title || '').trim();
        const locator = String(body.locator || '').trim();
        if (!title || !excerpt) throw new HttpError(422, 'VALIDATION_ERROR', 'Source title and excerpt are required.');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'sources', label: `Added source "${title}"`, returnTo: `/p/${pid}/sources` });
        db.prepare('INSERT INTO sources (id,project_id,title,kind,locator,excerpt,content_hash,trust_status,executable,recorded_revision,created_at) VALUES (?,?,?,?,?,?,?,?,0,?,?)')
          .run(sid, pid, title, body.kind || 'Canon text', locator, excerpt, sha256(excerpt), body.trust_status || 'author_confirmed', ctx.project.canonical_revision, now());
        db.prepare('INSERT INTO search_docs (doc_id,project_id,doc_type,title,locator,body,recorded_revision) VALUES (?,?,?,?,?,?,?)')
          .run(sid, pid, 'source', title, locator, excerpt, ctx.project.canonical_revision);
        return redirect(res, `/p/${pid}/sources`, { text: `Registered source ${sid} and indexed in FTS5.`, undoId });
      }

      const srcDelM = sub.match(/^sources\/([^/]+)\/delete$/);
      if (srcDelM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const sid = decodeURIComponent(srcDelM[1]);
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'sources', label: 'Removed source span', returnTo: `/p/${pid}/sources` });
        db.prepare('DELETE FROM sources WHERE id = ? AND project_id = ?').run(sid, pid);
        db.prepare('DELETE FROM search_docs WHERE doc_id = ? AND project_id = ?').run(sid, pid);
        return redirect(res, `/p/${pid}/sources`, { text: 'Removed source from archive and search index.', undoId });
      }

      if (sub === 'retrieval' && method === 'GET') {
        const query = url.searchParams.get('q') || '';
        const results = engine.searchProject(db, pid, query);
        const entities = db.prepare('SELECT canonical_name FROM entities WHERE project_id = ? ORDER BY canonical_name LIMIT 8').all(pid);
        return sendHtml(res, 200, pNav.retrievalPage(ctx, { query, results, entities }));
      }

      if (sub === 'context' && method === 'GET') {
        const chapter = resolveChapter();
        const packet = engine.buildContextPacket(db, pid, chapter?.id);
        return sendHtml(res, 200, pNav.contextPage(ctx, { packet }));
      }

      // --- Compiler, Runs, Rules, Doubt, Commit, Events ---
      if (sub === 'console' && method === 'GET') {
        const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        const chapter = resolveChapter();
        const runId = url.searchParams.get('run');
        const runs = db.prepare('SELECT * FROM runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 10').all(pid);
        const latestRun = (runId && runs.find(r => r.id === runId)) || runs[0] || null;
        const latestResultDraft = latestRun?.result_draft_id
          ? db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(latestRun.result_draft_id)
          : null;
        const events = latestRun ? db.prepare('SELECT * FROM run_events WHERE run_id = ? ORDER BY seq ASC').all(latestRun.id) : [];
        const blueprint = engine.getBlueprint(db, pid);
        const beats = chapter ? engine.listBeats(db, pid, chapter.id) : [];
        return sendHtml(res, 200, pComp.consolePage(ctx, { chapters, chapter, latestRun, latestResultDraft, events, provider: ctx.provider, runs, blueprint, beats }));
      }

      if (sub === 'runs/start' && method === 'POST') {
        const run = startRun(db, pid, body.chapter_id, user, {
          mode: body.mode || 'consistent',
          prompt: body.prompt || '',
          maxAttempts: body.max_attempts || 3,
          preferredProvider: body.preferred_provider || ''
        });
        return redirect(res, `/p/${pid}/console?run=${run.id}`, { text: `Started AI draft run ${run.id}.` });
      }

      const runCancelM = sub.match(/^runs\/([^/]+)\/cancel$/);
      if (runCancelM && method === 'POST') {
        cancelRun(db, pid, runCancelM[1], user);
        return redirect(res, `/p/${pid}/console?run=${runCancelM[1]}`, { text: 'Cancellation requested.' });
      }

      if (sub === 'runs/prune' && method === 'POST') {
        requirePermission(db, pid, user, 'run_generation');
        const info = db.prepare("DELETE FROM runs WHERE project_id = ? AND status IN ('FAILED', 'CANCELED')").run(pid);
        return redirect(res, `/p/${pid}/console`, { text: `Cleared ${info.changes} failed/canceled run(s).` });
      }

      const runSseM = sub.match(/^runs\/([^/]+)\/events$/);
      if (runSseM && method === 'GET') {
        const rid = runSseM[1];
        const run = db.prepare('SELECT * FROM runs WHERE id = ? AND project_id = ?').get(rid, pid);
        if (!run) throw new HttpError(404, 'RUN_NOT_FOUND', 'Run not found.');
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive'
        });
        const existing = db.prepare('SELECT * FROM run_events WHERE run_id = ? ORDER BY seq ASC').all(rid);
        for (const ev of existing) {
          res.write(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
        }
        if (['STAGED', 'NEEDS_REVIEW', 'CANCELED', 'FAILED'].includes(run.status)) return res.end();
        const hb = setInterval(() => {
          try { res.write(': keepalive\n\n'); } catch {}
        }, 12000);
        if (typeof hb.unref === 'function') hb.unref();
        const cleanupSse = () => {
          clearInterval(hb);
          runBus.off(`run:${rid}`, onEv);
        };
        const onEv = ev => {
          res.write(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
          if (['run.staged', 'run.needs_review', 'run.canceled', 'run.failed'].includes(ev.type)) {
            cleanupSse();
            res.end();
          }
        };
        runBus.on(`run:${rid}`, onEv);
        req.on('close', cleanupSse);
        return;
      }

      if (sub === 'rules' && method === 'GET') {
        const rules = db.prepare('SELECT * FROM rules WHERE project_id = ? ORDER BY created_at ASC').all(pid);
        return sendHtml(res, 200, pComp.rulesPage(ctx, { rules }));
      }

      if (sub === 'rules/create' && method === 'POST') {
        requirePermission(db, pid, user, 'manage_rules');
        const name = String(body.name || '').trim();
        const phrase = String(body.forbidden_phrase || '').trim();
        const desc = String(body.description || '').trim();
        if (!name || (!phrase && !desc)) throw new HttpError(422, 'VALIDATION_ERROR', 'Rule name and either a description or forbidden phrase are required.');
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
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'rules', label: `Added rule "${name}"`, returnTo: `/p/${pid}/rules` });
        db.prepare('INSERT INTO rules (id,project_id,name,predicate_type,severity,description,config_json,enabled,version,created_at) VALUES (?,?,?,?,?,?,?,?,1,?)')
          .run(id('rule'), pid, name, 'custom_lexical', sev, desc || `Flags forbidden phrase "${phrase}".`, JSON.stringify(cfg), 1, now());
        return redirect(res, `/p/${pid}/rules`, { text: `Registered continuity rule "${name}" (${engine.CUSTOM_RULE_MODES[cfg.rule_mode]?.label || 'Custom'}).`, undoId });
      }

      const ruleTogM = sub.match(/^rules\/([^/]+)\/toggle$/);
      if (ruleTogM && method === 'POST') {
        requirePermission(db, pid, user, 'manage_rules');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'rules', label: 'Toggled continuity rule', returnTo: `/p/${pid}/rules` });
        db.prepare('UPDATE rules SET enabled = CASE WHEN enabled = 1 THEN 0 ELSE 1 END, version = version + 1 WHERE id = ? AND project_id = ?').run(ruleTogM[1], pid);
        return redirect(res, `/p/${pid}/rules`, { text: 'Rule status updated.', undoId });
      }

      const ruleDelM = sub.match(/^rules\/([^/]+)\/delete$/);
      if (ruleDelM && method === 'POST') {
        requirePermission(db, pid, user, 'manage_rules');
        const rid = decodeURIComponent(ruleDelM[1]);
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'rules', label: 'Removed lexical rule', returnTo: `/p/${pid}/rules` });
        db.prepare('UPDATE findings SET rule_id = NULL WHERE rule_id = ?').run(rid);
        db.prepare("DELETE FROM rules WHERE id = ? AND project_id = ? AND predicate_type = 'custom_lexical'").run(rid, pid);
        return redirect(res, `/p/${pid}/rules`, { text: 'Removed custom lexical rule.', undoId });
      }

      if (sub === 'validation' && method === 'GET') {
        const reports = db.prepare('SELECT * FROM validation_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 20').all(pid);
        const repId = url.searchParams.get('report');
        const selected = (repId && reports.find(r => r.id === repId)) || reports[0] || null;
        const findings = selected ? db.prepare('SELECT * FROM findings WHERE report_id = ?').all(selected.id) : [];
        return sendHtml(res, 200, pComp.validationPage(ctx, { reports, selected, findings }));
      }

      if (sub === 'doubt' && method === 'GET') {
        const repId = url.searchParams.get('report');
        const latestReport = (repId && db.prepare('SELECT * FROM validation_reports WHERE id = ? AND project_id = ?').get(repId, pid))
          || db.prepare('SELECT * FROM validation_reports WHERE project_id = ? ORDER BY created_at DESC LIMIT 1').get(pid);
        const findings = latestReport ? db.prepare('SELECT * FROM findings WHERE report_id = ?').all(latestReport.id) : [];
        const chapter = latestReport ? db.prepare('SELECT * FROM chapters WHERE id = ?').get(latestReport.chapter_id) : resolveChapter();
        const latestDraft = chapter ? engine.getLatestDraft(db, chapter.id) : null;
        const reportDraft = latestReport ? db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(latestReport.draft_id) : null;
        const reportChangeSet = latestReport ? db.prepare('SELECT * FROM change_sets WHERE project_id = ? AND report_id = ? ORDER BY created_at DESC LIMIT 1').get(pid, latestReport.id) : null;
        const candidateClaims = reportDraft ? engine.extractCandidateClaims(db, pid, reportDraft.content) : [];
        const changeSets = db.prepare("SELECT * FROM change_sets WHERE project_id = ? AND status IN ('staged','approved') ORDER BY created_at DESC").all(pid);
        return sendHtml(res, 200, pComp.doubtPage(ctx, { latestReport, findings, latestDraft, chapter, changeSets, candidateClaims, reportDraft, reportChangeSet }));
      }

      if (sub === 'changesets/stage' && method === 'POST') {
        const rawClaims = body._params ? body._params.getAll('promote_claim') : (Array.isArray(body.promote_claim) ? body.promote_claim : (body.promote_claim ? [body.promote_claim] : []));
        const proposedFacts = rawClaims.map(entry => {
          const [subject_id, predicate, object_value] = String(entry).split('|');
          return { subject_id, predicate, object_value };
        }).filter(f => f.subject_id && f.predicate && f.object_value);
        const { result: cs, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'changesets', label: 'Staged draft for approval', returnTo: `/p/${pid}/doubt` }, () =>
          engine.stageChapterChangeSet(db, pid, body.chapter_id, body.draft_id, body.report_id, user, proposedFacts)
        );
        return redirect(res, `/p/${pid}/doubt`, { text: `Staged change set ${cs.id}${proposedFacts.length ? ` with ${proposedFacts.length} world fact update(s)` : ''}. Ready for approval.`, undoId });
      }

      const csAppM = sub.match(/^changesets\/([^/]+)\/approve$/);
      if (csAppM && method === 'POST') {
        const { result: app, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'changesets', label: `${body.decision === 'APPROVED' ? 'Approved' : 'Rejected'} change set`, returnTo: `/p/${pid}/doubt` }, () =>
          engine.approveChangeSet(db, pid, csAppM[1], user, { decision: body.decision, rationale: body.rationale })
        );
        return redirect(res, body.decision === 'APPROVED' ? `/p/${pid}/commit` : `/p/${pid}/doubt`, { text: `Recorded ${app.decision} by ${user.name} (${app.approver_role}).`, undoId });
      }

      const csUnstageM = sub.match(/^changesets\/([^/]+)\/unstage$/);
      if (csUnstageM && method === 'POST') {
        requirePermission(db, pid, user, 'stage_changeset');
        const csid = decodeURIComponent(csUnstageM[1]);
        const cs = db.prepare('SELECT * FROM change_sets WHERE id = ? AND project_id = ?').get(csid, pid);
        if (!cs || cs.status === 'committed') throw new HttpError(409, 'CANNOT_UNSTAGE', 'Change set cannot be unstaged.');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'changesets', label: cs.status === 'approved' ? 'Reverted change set to staged' : 'Withdrew staged change set', returnTo: `/p/${pid}/doubt` });
        if (cs.status === 'approved') {
          db.prepare('DELETE FROM approvals WHERE change_set_id = ? AND project_id = ?').run(csid, pid);
          db.prepare("UPDATE change_sets SET status = 'staged' WHERE id = ? AND project_id = ?").run(csid, pid);
          return redirect(res, `/p/${pid}/doubt`, { text: 'Reverted approved change set back to Staged.', undoId });
        }
        db.prepare("UPDATE change_sets SET status = 'withdrawn' WHERE id = ? AND project_id = ?").run(csid, pid);
        return redirect(res, `/p/${pid}/doubt`, { text: 'Withdrew staged change set.', undoId });
      }

      if (sub === 'commit' && method === 'GET') {
        const approvedSets = db.prepare("SELECT * FROM change_sets WHERE project_id = ? AND status = 'approved' ORDER BY created_at DESC").all(pid);
        const projections = engine.getProjectionStatus(db, pid);
        const recentCommits = db.prepare('SELECT * FROM canonical_commits WHERE project_id = ? ORDER BY revision DESC LIMIT 10').all(pid);
        const chapters = db.prepare('SELECT id, story_position, title FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        return sendHtml(res, 200, pComp.commitPage(ctx, { approvedSets, projections, recentCommits, chapters, idempotencyKey: id('idem') }));
      }

      if (sub === 'commits' && method === 'POST') {
        const { commit, idempotentReplay } = engine.commitChangeSet(db, pid, {
          changeSetId: body.change_set_id,
          expectedRevision: body.expected_revision,
          idempotencyKey: body.idempotency_key
        }, user);
        if (body.auto_sync === '1' && !idempotentReplay) {
          engine.reconcileProjections(db, pid, user);
          return redirect(res, `/p/${pid}/commit`, {
            text: `Locked canonical revision ${commit.revision} and synced search & timeline projections.`
          });
        }
        return redirect(res, `/p/${pid}/commit`, {
          text: idempotentReplay
            ? `Idempotent replay: revision ${commit.revision} was already committed.`
            : `Committed canonical revision ${commit.revision}. Outbox enqueued — sync projections to catch up.`
        });
      }

      if (sub === 'projections/reconcile' && method === 'POST') {
        const r = engine.reconcileProjections(db, pid, user);
        return redirect(res, `/p/${pid}/commit`, { text: `Reconciled ${r.delivered} outbox message(s). All views caught up to revision ${r.head_revision}.` });
      }

      if (sub === 'projections/replay' && method === 'POST') {
        const r = engine.replayProjection(db, pid, body.destination, user);
        return redirect(res, `/p/${pid}/events`, { text: `Shadow replay complete for ${r.destination}: ${r.events_replayed} event(s) verified at rev ${r.applied_revision}.` });
      }

      if (sub === 'events' && method === 'GET') {
        const events = db.prepare('SELECT * FROM domain_events WHERE project_id = ? ORDER BY revision DESC, event_index DESC LIMIT 50').all(pid);
        const projections = engine.getProjectionStatus(db, pid);
        return sendHtml(res, 200, pComp.eventsPage(ctx, { events, projections }));
      }

      // --- Curriculum ---
      if (sub === 'syllabus' && method === 'GET') {
        const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
        const edges = db.prepare('SELECT * FROM curriculum_edges WHERE project_id = ?').all(pid);
        return sendHtml(res, 200, pComp.syllabusPage(ctx, { nodes, edges }));
      }

      if (sub === 'syllabus/node' && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const title = String(body.title || '').trim();
        const obj = String(body.objective || '').trim();
        if (!title || !obj) throw new HttpError(422, 'VALIDATION_ERROR', 'Lesson title and objective are required.');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'curriculum', label: `Added lesson "${title}"`, returnTo: `/p/${pid}/syllabus` });
        const maxSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM curriculum_nodes WHERE project_id = ?').get(pid).m;
        db.prepare('INSERT INTO curriculum_nodes (id,project_id,seq,title,objective,grade_band,status,lesson_body) VALUES (?,?,?,?,?,?,?,?)')
          .run(id('cn'), pid, maxSeq + 1, title, obj, String(body.grade_band || 'Grade 3').trim(), 'in_progress', '');
        return redirect(res, `/p/${pid}/syllabus`, { text: `Added lesson "${title}".`, undoId });
      }

      const nodeDelM = sub.match(/^syllabus\/node\/([^/]+)\/delete$/);
      if (nodeDelM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const nid = decodeURIComponent(nodeDelM[1]);
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'curriculum', label: 'Removed curriculum lesson', returnTo: `/p/${pid}/syllabus` });
        db.prepare('DELETE FROM curriculum_assessments WHERE node_id = ? AND project_id = ?').run(nid, pid);
        db.prepare('DELETE FROM curriculum_edges WHERE (from_node_id = ? OR to_node_id = ?) AND project_id = ?').run(nid, nid, pid);
        db.prepare('DELETE FROM curriculum_nodes WHERE id = ? AND project_id = ?').run(nid, pid);
        return redirect(res, `/p/${pid}/syllabus`, { text: 'Removed lesson from syllabus.', undoId });
      }

      if (sub === 'syllabus/edge' && method === 'POST') {
        const { undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'curriculum', label: 'Added prerequisite link', returnTo: `/p/${pid}/syllabus` }, () =>
          engine.addCurriculumEdge(db, pid, body.from_node_id, body.to_node_id, user)
        );
        return redirect(res, `/p/${pid}/syllabus`, { text: 'Added prerequisite edge to curriculum DAG.', undoId });
      }

      if (sub === 'syllabus/edge/delete' && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'curriculum', label: 'Removed prerequisite link', returnTo: `/p/${pid}/syllabus` });
        db.prepare('DELETE FROM curriculum_edges WHERE project_id = ? AND from_node_id = ? AND to_node_id = ?').run(pid, body.from_node_id, body.to_node_id);
        return redirect(res, `/p/${pid}/syllabus`, { text: 'Removed prerequisite link.', undoId });
      }

      if (sub === 'lesson' && method === 'GET') {
        const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
        const nid = url.searchParams.get('node');
        const node = (nid && nodes.find(n => n.id === nid)) || nodes[0] || null;
        const prereqs = node ? db.prepare('SELECT n.* FROM curriculum_edges e JOIN curriculum_nodes n ON n.id = e.from_node_id WHERE e.project_id = ? AND e.to_node_id = ?').all(pid, node.id) : [];
        return sendHtml(res, 200, pComp.lessonPage(ctx, { nodes, node, prereqs }));
      }

      const lessonSaveM = sub.match(/^lesson\/([^/]+)\/save$/);
      if (lessonSaveM && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'curriculum', label: 'Saved lesson changes', returnTo: `/p/${pid}/lesson?node=${lessonSaveM[1]}` });
        db.prepare('UPDATE curriculum_nodes SET objective = ?, status = ?, lesson_body = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ? AND project_id = ?')
          .run(String(body.objective || '').trim(), body.status || 'in_progress', String(body.lesson_body || ''), user.id, now(), lessonSaveM[1], pid);
        return redirect(res, `/p/${pid}/lesson?node=${lessonSaveM[1]}`, { text: 'Lesson saved to database.', undoId });
      }

      if (sub === 'assessment' && method === 'GET') {
        const nodes = db.prepare('SELECT id, seq, title FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
        const rows = db.prepare('SELECT a.*, n.title AS node_title FROM curriculum_assessments a JOIN curriculum_nodes n ON n.id = a.node_id WHERE a.project_id = ?').all(pid);
        const items = rows.map(r => ({ ...r, mathCheck: engine.evaluateSafeMath(r.expression) }));
        return sendHtml(res, 200, pComp.assessmentPage(ctx, { items, nodes }));
      }

      if (sub === 'assessment/create' && method === 'POST') {
        requirePermission(db, pid, user, 'edit_draft');
        const prompt = String(body.prompt || '').trim();
        const answerKey = String(body.answer_key || '').trim();
        if (!prompt || !answerKey) throw new HttpError(422, 'VALIDATION_ERROR', 'Question prompt and answer key are required.');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'curriculum', label: 'Added assessment question', returnTo: `/p/${pid}/assessment` });
        db.prepare('INSERT INTO curriculum_assessments (id,project_id,node_id,prompt,expression,answer_key,a11y_alt) VALUES (?,?,?,?,?,?,?)')
          .run(id('ca'), pid, body.node_id, prompt, String(body.expression || '').trim(), answerKey, String(body.a11y_alt || '').trim());
        return redirect(res, `/p/${pid}/assessment`, { text: 'Added math-checked assessment item.', undoId });
      }

      const assRevM = sub.match(/^assessment\/([^/]+)\/review$/);
      if (assRevM && method === 'POST') {
        requirePermission(db, pid, user, 'approve');
        const aid = decodeURIComponent(assRevM[1]);
        const cur = db.prepare('SELECT reviewed_by FROM curriculum_assessments WHERE id = ? AND project_id = ?').get(aid, pid);
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'curriculum', label: 'Toggled assessment review', returnTo: `/p/${pid}/assessment` });
        if (cur?.reviewed_by) {
          db.prepare('UPDATE curriculum_assessments SET reviewed_by = NULL, reviewed_at = NULL WHERE id = ? AND project_id = ?').run(aid, pid);
          return redirect(res, `/p/${pid}/assessment`, { text: 'Reverted assessment to unreviewed.', undoId });
        }
        db.prepare('UPDATE curriculum_assessments SET reviewed_by = ?, reviewed_at = ? WHERE id = ? AND project_id = ?').run(user.id, now(), aid, pid);
        return redirect(res, `/p/${pid}/assessment`, { text: `Assessment ${aid} marked reviewed by ${user.name}.`, undoId });
      }

      // --- Operations & Exports ---
      if (sub === 'team' && method === 'GET') {
        const members = db.prepare('SELECT m.user_id, m.role, u.name, u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.project_id = ? ORDER BY u.rowid').all(pid);
        const audits = db.prepare('SELECT a.*, u.name AS actor_name FROM audit_records a LEFT JOIN users u ON u.id = a.actor_id WHERE a.project_id = ? ORDER BY a.created_at DESC LIMIT 30').all(pid);
        return sendHtml(res, 200, pComp.teamPage(ctx, { members, audits }));
      }

      if (sub === 'team/invite' && method === 'POST') {
        requirePermission(db, pid, user, 'manage_team');
        const email = String(body.email || '').trim().toLowerCase();
        const role = ['Owner', 'Reviewer', 'Editor', 'Reader'].includes(body.role) ? body.role : 'Editor';
        const { result: target, undoId } = withUndo(db, { userId: user.id, projectId: pid, scope: 'team', label: `Invited ${email}`, returnTo: `/p/${pid}/team` }, () => {
          let tUser = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email);
          if (!tUser) {
            const created = registerUser(db, { name: body.name, email, password: body.password, role });
            tUser = created.user;
          }
          db.prepare('INSERT INTO memberships (project_id,user_id,role) VALUES (?,?,?) ON CONFLICT(project_id,user_id) DO UPDATE SET role = excluded.role')
            .run(pid, tUser.id, role);
          db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
            .run(id('aud'), pid, user.id, 'membership.invited', JSON.stringify({ email, role }), now());
          return tUser;
        });
        return redirect(res, `/p/${pid}/team`, { text: `Added ${target.name} (${role}) to workspace.`, undoId });
      }

      if (sub === 'team/role' && method === 'POST') {
        requirePermission(db, pid, user, 'manage_team');
        if (!['Owner', 'Reviewer', 'Editor', 'Reader'].includes(body.role)) throw new HttpError(422, 'INVALID_ROLE', 'Invalid role.');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'team', label: 'Updated collaborator role', returnTo: `/p/${pid}/team` });
        db.prepare('UPDATE memberships SET role = ? WHERE project_id = ? AND user_id = ?').run(body.role, pid, body.user_id);
        db.prepare('INSERT INTO audit_records (id,project_id,actor_id,action,detail_json,created_at) VALUES (?,?,?,?,?,?)')
          .run(id('aud'), pid, user.id, 'membership.updated', JSON.stringify({ target_user_id: body.user_id, role: body.role }), now());
        return redirect(res, `/p/${pid}/team`, { text: 'Updated project member role.', undoId });
      }

      if (sub === 'team/remove' && method === 'POST') {
        requirePermission(db, pid, user, 'manage_team');
        if (body.user_id === user.id) throw new HttpError(422, 'CANNOT_REMOVE_SELF', 'You cannot remove your own Owner membership.');
        const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'team', label: 'Removed collaborator', returnTo: `/p/${pid}/team` });
        db.prepare('DELETE FROM memberships WHERE project_id = ? AND user_id = ?').run(pid, body.user_id);
        return redirect(res, `/p/${pid}/team`, { text: 'Removed collaborator from workspace.', undoId });
      }

      if (sub === 'economics' && method === 'GET') {
        const entries = db.prepare('SELECT * FROM usage_entries WHERE project_id = ? ORDER BY created_at DESC LIMIT 50').all(pid);
        const totals = db.prepare('SELECT COALESCE(SUM(amount_micros),0) AS net_micros, COALESCE(SUM(tokens_in),0) AS tokens_in, COALESCE(SUM(tokens_out),0) AS tokens_out FROM usage_entries WHERE project_id = ?').get(pid);
        return sendHtml(res, 200, pComp.economicsPage(ctx, { entries, totals }));
      }

      if (sub === 'publish' && method === 'GET') {
        const chapters = db.prepare(`
          SELECT c.*,
            COALESCE(
              (SELECT content FROM draft_versions d WHERE d.id = c.accepted_draft_id),
              (SELECT content FROM draft_versions d WHERE d.chapter_id = c.id ORDER BY version DESC LIMIT 1)
            ) AS latest_content
          FROM chapters c WHERE c.project_id = ? ORDER BY c.story_position ASC
        `).all(pid);
        const maxLag = engine.getProjectionStatus(db, pid).reduce((m, x) => Math.max(m, x.lag), 0);
        const allCommitted = chapters.length > 0 && chapters.every(c => c.status === 'committed');
        const blueprint = engine.getBlueprint(db, pid);
        return sendHtml(res, 200, pComp.publishPage(ctx, { chapters, maxLag, allCommitted, blueprint }));
      }

      if (sub === 'export/book.html' && method === 'GET') {
        const blueprint = engine.getBlueprint(db, pid);
        if (ctx.project.domain === 'curriculum') {
          const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
          const assessments = db.prepare('SELECT * FROM curriculum_assessments WHERE project_id = ?').all(pid);
          const chapters = nodes.map(n => {
            const nodeAss = assessments.filter(a => a.node_id === n.id);
            const assText = nodeAss.length
              ? `\n\n--- Verified Assessments ---\n` + nodeAss.map((a, i) => `${i + 1}. ${a.prompt} [Answer: ${a.answer_key}${a.expression ? ` | Expr: ${a.expression}` : ''}]`).join('\n')
              : '';
            return {
              story_position: n.seq,
              title: `${n.title} (${n.grade_band})`,
              location: n.status.toUpperCase(),
              status: n.status === 'ready' ? 'committed' : 'draft',
              prose: `Objective: ${n.objective}\n\n${n.lesson_body || '(Lesson body in progress)'}${assText}`
            };
          });
          return sendHtml(res, 200, pStudio.bookEditionHtml({ project: ctx.project, blueprint, chapters }));
        }
        const rows = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        const chapters = rows.map(c => {
          const dr = c.accepted_draft_id
            ? db.prepare('SELECT content FROM draft_versions WHERE id = ?').get(c.accepted_draft_id)
            : engine.getLatestDraft(db, c.id);
          return { ...c, prose: dr?.content || '' };
        });
        return sendHtml(res, 200, pStudio.bookEditionHtml({ project: ctx.project, blueprint, chapters }));
      }

      if (sub === 'export/manuscript.txt' && method === 'GET') {
        if (ctx.project.domain === 'curriculum') {
          const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
          const out = nodes.map(n => `=== Unit ${n.seq}: ${n.title} (${n.grade_band} · ${n.status.toUpperCase()}) ===\nObjective: ${n.objective}\n\n${n.lesson_body || ''}\n`).join('\n');
          return sendDownload(res, `${pid}-curriculum.txt`, `${ctx.project.title}\nCanonical revision: ${ctx.project.canonical_revision}\n\n${out}`);
        }
        const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        const out = chapters.map(c => {
          const dr = c.accepted_draft_id
            ? db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(c.accepted_draft_id)
            : engine.getLatestDraft(db, c.id);
          return `=== Chapter ${c.story_position}: ${c.title} (${c.status.toUpperCase()}, draft v${dr?.version || 0}) ===\n\n${dr?.content || ''}\n`;
        }).join('\n');
        return sendDownload(res, `${pid}-manuscript.txt`, `${ctx.project.title}\nCanonical revision: ${ctx.project.canonical_revision}\n\n${out}`);
      }

      if (sub === 'export/manuscript.md' && method === 'GET') {
        if (ctx.project.domain === 'curriculum') {
          const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
          const out = nodes.map(n => `## Unit ${n.seq}: ${n.title}\n\n*${n.grade_band} · Status: ${n.status}*\n\n**Objective:** ${n.objective}\n\n${n.lesson_body || ''}\n`).join('\n---\n\n');
          return sendDownload(res, `${pid}-curriculum.md`, `# ${ctx.project.title}\n\n${out}`, 'text/markdown; charset=utf-8');
        }
        const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        const out = chapters.map(c => {
          const dr = c.accepted_draft_id
            ? db.prepare('SELECT * FROM draft_versions WHERE id = ?').get(c.accepted_draft_id)
            : engine.getLatestDraft(db, c.id);
          return `## Chapter ${c.story_position}: ${c.title}\n\n*Status: ${c.status} · Draft v${dr?.version || 0}*\n\n${dr?.content || ''}\n`;
        }).join('\n---\n\n');
        return sendDownload(res, `${pid}-manuscript.md`, `# ${ctx.project.title}\n\n${out}`, 'text/markdown; charset=utf-8');
      }

      if (sub === 'export/canon.json' && method === 'GET') {
        const facts = db.prepare('SELECT * FROM fact_history WHERE project_id = ?').all(pid);
        const events = db.prepare('SELECT * FROM domain_events WHERE project_id = ? ORDER BY revision, event_index').all(pid);
        return sendDownload(res, `${pid}-canon.json`, JSON.stringify({ project: ctx.project, facts, events }, null, 2), 'application/json; charset=utf-8');
      }

      if (sub === 'export/reports.json' && method === 'GET') {
        const reports = db.prepare('SELECT * FROM validation_reports WHERE project_id = ? ORDER BY created_at DESC').all(pid);
        const findings = db.prepare('SELECT f.* FROM findings f JOIN validation_reports r ON r.id = f.report_id WHERE r.project_id = ?').all(pid);
        return sendDownload(res, `${pid}-reports.json`, JSON.stringify({ project_id: pid, reports, findings }, null, 2), 'application/json; charset=utf-8');
      }

      if (sub === 'export/release-manifest.json' && method === 'GET') {
        const maxLag = engine.getProjectionStatus(db, pid).reduce((m, x) => Math.max(m, x.lag), 0);
        if (ctx.project.domain === 'curriculum') {
          const nodes = db.prepare('SELECT * FROM curriculum_nodes WHERE project_id = ? ORDER BY seq ASC').all(pid);
          if (!nodes.length || !nodes.every(n => n.status === 'ready') || maxLag > 0) {
            throw new HttpError(409, 'RELEASE_BLOCKED', 'Verified curriculum release requires all lesson units marked ready and projection lag == 0.');
          }
          return sendDownload(res, `${pid}-release-manifest.json`, JSON.stringify({ project: ctx.project, verified_at: now(), units: nodes }, null, 2), 'application/json; charset=utf-8');
        }
        const chapters = db.prepare('SELECT * FROM chapters WHERE project_id = ? ORDER BY story_position ASC').all(pid);
        if (!chapters.length || !chapters.every(c => c.status === 'committed') || maxLag > 0) {
          throw new HttpError(409, 'RELEASE_BLOCKED', 'Verified release requires all chapters committed and projection lag == 0.');
        }
        return sendDownload(res, `${pid}-release-manifest.json`, JSON.stringify({ project: ctx.project, verified_at: now(), chapters }, null, 2), 'application/json; charset=utf-8');
      }

      if (sub === 'settings') {
        if (method === 'GET') return sendHtml(res, 200, pComp.settingsPage(ctx, { provider: ctx.provider }));
        if (method === 'POST') {
          requirePermission(db, pid, user, 'manage_team');
          const title = String(body.title || '').trim();
          const budget = Math.max(100000, Math.round(Number(body.budgetDollars || 12) * 1e6));
          if (!title) throw new HttpError(422, 'TITLE_REQUIRED', 'Project title is required.');
          const undoId = recordUndo(db, { userId: user.id, projectId: pid, scope: 'meta', label: 'Updated project settings', returnTo: `/p/${pid}/settings` });
          db.prepare('UPDATE projects SET title = ?, budget_limit_micros = ? WHERE id = ?').run(title, budget, pid);
          return redirect(res, `/p/${pid}/settings`, { text: 'Project settings updated.', undoId });
        }
      }

      return sendHtml(res, 404, '<h1>404 Route not found</h1><p><a href="/">Back to shelf</a></p>');
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      const msg = err instanceof HttpError ? err.message : 'Internal server error.';
      if (!(err instanceof HttpError)) console.error(err);
      const accept = String(req.headers.accept || '');
      if (accept.includes('application/json') || pathname.startsWith('/api/')) {
        return sendJson(res, status, { error: err.code || 'INTERNAL_ERROR', message: msg });
      }
      // On form POST errors, redirect back with error flash if Referer is same-origin
      if (method === 'POST' && req.headers.referer) {
        try {
          const ref = new URL(req.headers.referer);
          if (ref.host === req.headers.host) {
            return redirect(res, ref.pathname + ref.search, { type: 'error', text: `${status} (${err.code || 'ERROR'}): ${msg}` });
          }
        } catch {}
      }
      return sendHtml(res, status, `<!doctype html><html><head><meta charset="utf-8"><title>${status} Error</title><link rel="stylesheet" href="/static/styles.css"></head><body style="padding:40px"><h1>${status} — ${err.code || 'Error'}</h1><p>${msg}</p><p><a href="/" class="button-link">Return to shelf</a></p></body></html>`);
    }
  });

  return { server, db };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const dbPath = path.join(__dirname, 'data', 'palimpsest.sqlite');
  if (process.argv.includes('--reset-only')) {
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    const db = openDb(dbPath);
    if (process.argv.includes('--seed-demo')) seedTestFixtures(db);
    db.close();
    console.log('Initialized clean database at', dbPath);
    process.exit(0);
  }
  const { server, db } = createApp({
    dbPath,
    seedFixtures: process.argv.includes('--seed-demo'),
    spaMode: !process.argv.includes('--legacy-mpa')
  });
  server.listen(port, host, () => {
    console.log(`PALIMPSEST MPA listening on http://${host}:${port}`);
    console.log(`Clean production-test mode: open http://${host}:${port} to create your Owner account.`);
  });
  process.on('SIGINT', () => { server.close(() => { db.close(); process.exit(0); }); });
}

module.exports = { createApp };
