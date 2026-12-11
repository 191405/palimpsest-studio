'use strict';
const { html, raw } = require('../html');
const { fmtInt, assetVersion } = require('../util');
const { getProviderConfig } = require('../provider');
const { GENRE_LENSES, GENRE_RULE_CATALOG } = require('../rule-catalog');

const MARK = raw('<svg class="mark" viewBox="0 0 36 48" aria-hidden="true"><path d="M4 43V5H18C33 5 34 24 18 24H4M10 43V11H19M4 29H28M4 35H22M4 41H16" fill="none" stroke="#d9c397" stroke-width="1.4"/></svg>');
const SIDEBAR_ICON = raw('<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2.5" stroke="currentColor" stroke-width="1.35"/><line x1="6" y1="2.5" x2="6" y2="13.5" stroke="currentColor" stroke-width="1.35"/></svg>');
const SPARK_ICON = raw('<svg class="spark-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.5L9.7 6.3L14.5 8L9.7 9.7L8 14.5L6.3 9.7L1.5 8L6.3 6.3L8 1.5Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>');

/** Contextual first-time user pointers shown once per section until dismissed. */
const SECTION_POINTERS = {
  shelf: {
    title: 'Your Bookshelf',
    body: 'Each workspace keeps its own chapters, world facts, rules, and exports. Click "+ New Work" to start.'
  },
  setup: {
    title: 'Create a Workspace',
    body: 'Choose Narrative or Curriculum, set your spending cap, and initialize Canonical Revision 1.'
  },
  blueprint: {
    title: 'Book Blueprint & Voice',
    body: 'Configure POV, tense, tone, pacing mix, chapter word count, and banned phrases—every setting feeds straight into AI generation.'
  },
  architect: {
    title: 'Chapter Beat Architect',
    body: 'Set scene location, tension, and ordered plot beats for each chapter before clicking Generate.'
  },
  folio: {
    title: 'Workspace Overview',
    body: 'Track chapter word counts, story arcs, and pending reviews from one dashboard.'
  },
  manuscript: {
    title: 'Write Studio',
    body: 'Edit freely, highlight any sentence for an exact-span AI rewrite, compare draft diffs, and run Continuity Checks.'
  },
  console: {
    title: 'AI Draft Console',
    body: 'Generate chapter drafts from your Blueprint and Beat Sheet with automatic rule checking and up to 3 self-correction attempts.'
  },
  doubt: {
    title: 'Review & Approval Gate',
    body: 'Inspect continuity findings, select extracted world-state updates to promote, and approve passing drafts.'
  },
  commit: {
    title: 'Canon & Export Hub',
    body: 'Lock approved drafts into permanent history, sync search automatically, and export your typeset book.'
  },
  graph: {
    title: 'Bitemporal Timeline',
    body: 'Inspect what was true at any story chapter (V) and any historical canonical revision (S).'
  },
  lore: {
    title: 'World Bible',
    body: 'Filter characters, items, and places or quick-add entities with initial timeline facts in one drawer.'
  },
  rules: {
    title: 'Continuity Rulebook',
    body: 'Toggle deterministic predicates or add custom forbidden-phrase rules checked on every draft.'
  },
  validation: {
    title: 'Validation Reports',
    body: 'Review immutable continuity reports bound to exact draft SHA-256 hashes and canonical snapshots.'
  },
  sources: {
    title: 'Source Archive',
    body: 'Store reference notes isolated as untrusted data and indexed in SQLite FTS5.'
  },
  retrieval: {
    title: 'Full-Text Search (FTS5)',
    body: 'Search committed chapters and sources visible at or before the current canonical revision.'
  },
  context: {
    title: 'AI Context Packet',
    body: 'Inspect the exact Blueprint, Beats, Facts, Rules, and FTS5 spans compiled for the AI model.'
  },
  arcs: {
    title: 'Story Arcs & Payoff Gates',
    body: 'Lock plot-thread payoffs until their target chapter so premature reveals are flagged automatically.'
  },
  events: {
    title: 'Append-Only Event Ledger',
    body: 'Inspect immutable canonical events and shadow-replay search or timeline projections.'
  },
  syllabus: {
    title: 'Curriculum Prerequisite Map',
    body: 'Create lessons and link prerequisites with automatic cycle detection.'
  },
  lesson: {
    title: 'Lesson Studio',
    body: 'Author learning objectives and lesson prose with upstream prerequisites visible.'
  },
  assessment: {
    title: 'Assessment Workshop',
    body: 'Check arithmetic answer keys deterministically without eval() and review accessibility descriptions.'
  },
  team: {
    title: 'Team & Permissions',
    body: 'Invite collaborators and assign Owner, Reviewer, Editor, or Reader roles enforced on the server.'
  },
  economics: {
    title: 'Usage Ledger',
    body: 'Track input/output tokens and spend entries across every AI run and span rewrite.'
  },
  publish: {
    title: 'Exports & Book Edition',
    body: 'Open the print-ready typeset book edition or download TXT, Markdown, and JSON snapshots.'
  },
  settings: {
    title: 'Workspace Settings',
    body: 'Update project title, spending cap, or restore all first-time section pointers.'
  }
};

function buildNav(pid, domain = 'narrative') {
  if (!pid) {
    return {
      primary: [
        ['shelf', 'Bookshelf', '/'],
        ['setup', 'New Work', '/setup']
      ],
      engine: [],
      learn: [
        ['walkthrough', 'Walkthrough', '/walkthrough'],
        ['guide', 'System Guide', '/guide']
      ]
    };
  }
  const p = `/p/${encodeURIComponent(pid)}`;
  const primary = domain === 'curriculum'
    ? [
      ['shelf', 'Bookshelf', '/'],
      ['syllabus', 'Syllabus Map', `${p}/syllabus`],
      ['lesson', 'Lesson Studio', `${p}/lesson`],
      ['assessment', 'Assessments', `${p}/assessment`],
      ['publish', 'Export', `${p}/publish`]
    ]
    : [
      ['shelf', 'Bookshelf', '/'],
      ['blueprint', 'Blueprint', `${p}/blueprint`],
      ['lore', 'World', `${p}/lore`],
      ['architect', 'Chapter Plan', `${p}/architect`],
      ['manuscript', 'Write', `${p}/manuscript`],
      ['console', 'AI Draft', `${p}/console`],
      ['doubt', 'Review', `${p}/doubt`],
      ['commit', 'Canon & Export', `${p}/commit`]
    ];

  const engine = domain === 'curriculum'
    ? [
      ['events', 'Event History', `${p}/events`],
      ['team', 'Team & Roles', `${p}/team`],
      ['economics', 'Usage', `${p}/economics`],
      ['settings', 'Settings', `${p}/settings`]
    ]
    : [
      ['folio', 'Overview', `${p}/folio`],
      ['graph', 'Timeline', `${p}/graph`],
      ['rules', 'Rules', `${p}/rules`],
      ['validation', 'Reports', `${p}/validation`],
      ['sources', 'Sources', `${p}/sources`],
      ['retrieval', 'Search', `${p}/retrieval`],
      ['context', 'Context Packet', `${p}/context`],
      ['arcs', 'Story Arcs', `${p}/arcs`],
      ['events', 'Event History', `${p}/events`],
      ['team', 'Team & Roles', `${p}/team`],
      ['economics', 'Usage', `${p}/economics`],
      ['publish', 'Exports', `${p}/publish`],
      ['settings', 'Settings', `${p}/settings`]
    ];

  const learn = [
    ['walkthrough', 'Walkthrough', '/walkthrough'],
    ['guide', 'System Guide', '/guide']
  ];

  return { primary, engine, learn };
}

const tag = (text, tone = 'neutral') => html`<span class="tag ${tone}">${text}</span>`;
const panel = (title, body, cls = '') => html`<section class="panel ${cls}"><div class="section-label">${title}</div>${body}</section>`;
const kv = (k, v) => html`<div class="kv"><span>${k}</span><span>${v}</span></div>`;
const csrfInput = csrf => html`<input type="hidden" name="_csrf" value="${csrf}">`;

function aiSparkBar({
  scope,
  url,
  csrf,
  placeholder = 'Optional theme or direction (or leave blank)…',
  buttonLabel = 'Generate idea',
  chapterId = '',
  nodeId = '',
  compact = false,
  disabled = false
}) {
  return html`<div class="ai-spark-bar ${compact ? 'compact' : ''}" data-ai-ideate data-scope="${scope}" data-url="${url}" data-csrf="${csrf}" ${chapterId ? html`data-chapter-id="${chapterId}"` : ''} ${nodeId ? html`data-node-id="${nodeId}"` : ''}>
    <div class="ai-spark-main">
      <span class="ai-spark-glyph" aria-hidden="true">${SPARK_ICON}</span>
      <input type="text" class="ai-seed-input" placeholder="${placeholder}" aria-label="Optional AI direction" autocomplete="off" ${disabled ? raw('disabled') : ''}>
      <button type="button" class="small ai-spark-btn" data-ai-trigger data-default-label="${buttonLabel}" ${disabled ? raw('disabled') : ''}>${buttonLabel}</button>
    </div>
    <div class="ai-spark-status" data-ai-status hidden></div>
  </div>`;
}

function table(head, rows) {
  return html`<div class="table-wrap"><table><thead><tr>${head.map(h => html`<th scope="col">${h}</th>`)}</tr></thead><tbody>${rows.length
    ? rows.map(r => html`<tr>${r.map(c => html`<td>${c}</td>`)}</tr>`)
    : html`<tr><td colspan="${head.length}" class="muted">No records yet.</td></tr>`
    }</tbody></table></div>`;
}

function journeyNav(pid, routeId) {
  const p = `/p/${encodeURIComponent(pid)}`;
  const steps = [
    ['Blueprint', `${p}/blueprint`, ['blueprint']],
    ['Plan Beats', `${p}/architect`, ['architect', 'folio']],
    ['Write / AI', `${p}/manuscript`, ['manuscript', 'console', 'context', 'retrieval']],
    ['Review', `${p}/doubt`, ['validation', 'doubt']],
    ['Canon & Export', `${p}/commit`, ['commit', 'events', 'publish']]
  ];
  return html`<nav class="journey-nav" aria-label="Writing workflow"><ol>${steps.map(([label, href, routes], i) => {
    const isStep = routes.includes(routeId);
    return html`<li><a href="${href}" ${isStep ? raw('aria-current="step"') : ''}>${isStep ? raw('<span class="seg-thumb" aria-hidden="true"></span>') : ''}<span>${i + 1}</span> ${label}</a></li>`;
  })}</ol></nav>`;
}

function workflowBar(status) {
  if (!status) return '';
  const { chapter, draft, report, project, maxLag, entityCount = 0, factCount = 0, ruleCount = 0 } = status;
  return html`<details class="workflow-summary" id="workflow-summary">
    <summary><span>${chapter ? `Ch ${chapter.story_position}: ` : ''}${draft ? `Draft v${draft.version}` : 'No draft yet'} · ${report ? `Check: ${report.overall_status}` : 'Unchecked'} · ${entityCount} entities (${factCount} facts) · Canon Rev ${fmtInt(project.canonical_revision)}</span><small>${maxLag === 0 ? 'Search synced' : `${maxLag} update(s) waiting to sync`}</small></summary>
    <dl class="workflow-facts" style="margin-top:12px">
      <div><dt>Working draft</dt><dd>${draft ? `v${draft.version}` : '—'}</dd><small>${chapter ? `Ch ${chapter.story_position} · ${chapter.title}` : 'Add a chapter first'}</small></div>
      <div><dt>World memory</dt><dd>${fmtInt(entityCount)} entities</dd><small>${fmtInt(factCount)} active facts · ${fmtInt(ruleCount)} rules</small></div>
      <div><dt>Last check</dt><dd>${report ? report.overall_status : 'Not run'}</dd><small>${report ? `Snapshot rev ${fmtInt(report.snapshot_revision)}` : 'Click Check Continuity'}</small></div>
      <div><dt>Canon &amp; search</dt><dd>Rev ${fmtInt(project.canonical_revision)}</dd><small>${maxLag === 0 ? 'FTS5 & timeline synced' : `${maxLag} behind · sync in Canon`}</small></div>
    </dl>
  </details>`;
}

function sectionPointer(routeId, dismissedTips, csrf, currentPath) {
  const tip = SECTION_POINTERS[routeId];
  if (!tip || !dismissedTips || dismissedTips.has(routeId)) return '';
  return html`<aside class="section-pointer" aria-label="First-time section tip">
    <div>
      <div class="pointer-badge"><span class="pointer-dot"></span>First-time pointer</div>
      <h3>${tip.title}</h3>
      <p>${tip.body}</p>
    </div>
    <form method="post" action="/tips/dismiss" style="margin:0;flex-shrink:0">
      ${csrfInput(csrf)}
      <input type="hidden" name="section_key" value="${routeId}">
      <input type="hidden" name="return_to" value="${currentPath || '/'}">
      <button type="submit" class="small">Got it</button>
    </form>
  </aside>`;
}

function renderPage({
  title, heading, intro, group = 'Studio', routeId = 'shelf',
  user, role, csrf, project, projects = [], flash = null, actions = '', workflow = null,
  body, showJourney = false, dismissedTips = null, currentPath = '/',
  provider: ctxProvider = null, aiKeys = null, lastUndo = null
}) {
  const pid = project ? project.id : (projects[0]?.id || null);
  const domain = project ? project.domain : (projects[0]?.domain || 'narrative');
  const nav = buildNav(pid, domain);
  const engineOpen = nav.engine.some(([id]) => id === routeId);
  const provider = ctxProvider || getProviderConfig();
  const canManageAi = Boolean(user && (role === 'Owner' || (!project && user.default_role === 'Owner')));
  const allPalette = [...nav.primary, ...nav.learn, ...nav.engine];
  const ver = assetVersion();

  return '<!doctype html>\n' + html`<html lang="en" data-route-id="${routeId}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${title} — PALIMPSEST</title>
  <link rel="stylesheet" href="/static/styles.css?v=${ver}">
  <link rel="stylesheet" href="/static/atelier.css?v=${ver}">
  <script type="speculationrules">{"prefetch":[{"where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":"/p/*/export/*"}},{"not":{"href_matches":"/logout"}}]},"eagerness":"moderate"}]}</script>
  <script>try{var r=document.documentElement;if(localStorage.getItem('palimpsest_sidebar_collapsed')==='1')r.classList.add('sidebar-collapsed');var d=sessionStorage.getItem('palimpsest_nav_dir');if(d)r.dataset.navDir=d;var th=localStorage.getItem('palimpsest_theme')||'auto';var dark=th==='dark'||(th==='auto'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);r.dataset.theme=dark?'dark':'light';r.dataset.themePref=th;}catch(e){}</script>
</head>
<body>
  <a href="#main-content" class="sr-only">Skip to content</a>
  <div class="shell" id="app">
    <aside class="sidebar" id="primary-navigation" aria-label="Primary navigation">
      <button type="button" class="drawer-close" data-close-menu aria-label="Close navigation">Close ×</button>
      <div class="sidebar-head">
        <a href="/" class="brand">${MARK}<div><div class="brand-name">PALIMPSEST</div><div class="brand-sub">CONTINUITY STUDIO</div></div></a>
        <button type="button" class="sidebar-btn sidebar-collapse-btn" data-toggle-sidebar aria-label="Collapse sidebar" title="Hide sidebar (Ctrl + \\)">«</button>
      </div>
      ${projects.length ? html`<div style="padding:14px 16px 8px">
        <label for="project-switcher" style="color:#94a18a;font:9px var(--mono);letter-spacing:1.2px;text-transform:uppercase">Active workspace</label>
        <select id="project-switcher" class="project-select" data-project-switch>
          ${projects.map(pr => html`<option value="/p/${pr.id}/${pr.domain === 'curriculum' ? 'syllabus' : 'folio'}" ${project && pr.id === project.id ? raw('selected') : ''}>${pr.title}</option>`)}
        </select>
        ${project && role === 'Owner' ? html`<button type="button" class="small sidebar-btn" style="width:100%;margin-top:8px" data-open-drawer="drawer-story-reset">Restart / Delete Story…</button>` : ''}
      </div>` : ''}
      <nav class="nav-scroll">
        <div class="nav-group" style="margin-top:8px">
          ${nav.primary.map(([id, label, href]) => html`<a class="nav-link ${id === routeId ? 'active' : ''}" href="${href}" ${id === routeId ? raw('aria-current="page"') : ''}>${id === routeId ? raw('<span class="seg-thumb" aria-hidden="true"></span>') : ''}${label}</a>`)}
        </div>
        <div class="nav-group" style="margin-top:16px">
          <div class="nav-heading">Help &amp; Guide</div>
          ${nav.learn.map(([id, label, href]) => html`<a class="nav-link ${id === routeId ? 'active' : ''}" href="${href}" ${id === routeId ? raw('aria-current="page"') : ''}>${id === routeId ? raw('<span class="seg-thumb" aria-hidden="true"></span>') : ''}${label}</a>`)}
        </div>
        ${nav.engine.length ? html`<details class="nav-details" ${engineOpen ? raw('open') : ''}>
          <summary>Engine &amp; Admin</summary>
          <div style="margin-top:4px">
            ${nav.engine.map(([id, label, href]) => html`<a class="nav-link ${id === routeId ? 'active' : ''}" href="${href}" ${id === routeId ? raw('aria-current="page"') : ''}>${id === routeId ? raw('<span class="seg-thumb" aria-hidden="true"></span>') : ''}${label}</a>`)}
          </div>
        </details>` : ''}
      </nav>
      <div class="side-foot">
        ${user ? html`<span><span class="avatar">${user.initials}</span>${user.name}</span>
        <form method="post" action="/logout" style="margin:0">${csrfInput(csrf)}<button type="submit" class="small sidebar-btn">Sign out</button></form>`
      : html`<a href="/login" class="tag">Sign in</a>`}
      </div>
    </aside>
    <button type="button" class="nav-backdrop" data-close-menu aria-label="Close navigation" tabindex="-1" hidden></button>
    <main class="main">
      <header class="topbar">
        <div class="row">
          <button type="button" class="sidebar-toggle" data-toggle-sidebar aria-label="Toggle navigation sidebar" aria-controls="primary-navigation" aria-expanded="true" title="Toggle sidebar (Ctrl + \\)">${SIDEBAR_ICON}</button>
          <div class="crumb">${project ? project.title : 'PALIMPSEST'} <span style="margin:0 8px">/</span> <span style="color:var(--ink-deep);font-weight:500">${title}</span></div>
        </div>
        <div class="top-actions">
          ${lastUndo ? html`<form method="post" action="/undo" class="inline-form" id="topbar-undo-form" data-csrf="${csrf}" style="margin:0">
            ${csrfInput(csrf)}
            <input type="hidden" name="undo_id" value="${lastUndo.id}">
            <input type="hidden" name="project_id" value="${project ? project.id : ''}">
            <input type="hidden" name="return_to" value="${currentPath || '/'}">
            <button type="submit" class="undo-pill" title="Undo: ${lastUndo.label}">↶ Undo</button>
          </form>` : html`<span id="topbar-undo-slot" data-csrf="${csrf}" data-project-id="${project ? project.id : ''}" data-return-to="${currentPath || '/'}" hidden></span>`}
          ${role ? html`<span class="role-pill">${role}</span>` : ''}
          ${provider.configured
      ? (canManageAi
        ? html`<button type="button" class="tag dot cobalt" data-open-drawer="drawer-cloud-ai" title="Configure AI Models &amp; Local Llama">${provider.label}</button>`
        : html`<span class="tag dot cobalt">${provider.label}</span>`)
      : (canManageAi ? html`<button type="button" class="tag cobalt" data-open-drawer="drawer-cloud-ai">+ Connect AI / Llama</button>` : '')}
          <button type="button" class="theme-toggle" data-theme-toggle aria-label="Switch color theme" title="Theme: Auto / Dark / Light">
            <span class="theme-icon" data-theme-icon aria-hidden="true">◐</span><span class="theme-label" data-theme-label>Auto</span>
          </button>
          <button type="button" class="search-btn" data-open-palette>Jump to… <kbd>Ctrl K</kbd></button>
        </div>
      </header>
      <div class="content" id="main-content">
        ${flash ? html`<div class="flash ${flash.type === 'error' ? 'error' : ''}" role="status">
          <span>${flash.text}</span>
          <div class="actions" style="flex-shrink:0">
            ${flash.undoId ? html`<form method="post" action="/undo" style="margin:0">${csrfInput(csrf)}<input type="hidden" name="undo_id" value="${flash.undoId}"><input type="hidden" name="return_to" value="${currentPath || '/'}"><button type="submit" class="small undo-inline-btn">↶ Undo</button></form>` : ''}
            <button type="button" class="flash-close" data-dismiss-flash aria-label="Dismiss notice">×</button>
          </div>
        </div>` : ''}
        ${showJourney && project ? journeyNav(project.id, routeId) : ''}
        <header class="page-head">
          <div>
            <div class="page-number">${group.toUpperCase()}</div>
            <h1 id="page-title" tabindex="-1">${heading}</h1>
            ${intro ? html`<p class="intro">${intro}</p>` : ''}
          </div>
          <div class="actions">${actions}</div>
        </header>
        ${sectionPointer(routeId, dismissedTips, csrf, currentPath)}
        ${workflow ? workflowBar(workflow) : ''}
        ${body}
      </div>
    </main>
  </div>
  <div class="palette-dialog" id="palette-dialog" hidden role="dialog" aria-modal="true" aria-label="Jump to page">
    <section class="modal">
      <div class="modal-head"><h2>Jump to page</h2><button type="button" data-close-palette aria-label="Close">×</button></div>
      <div class="modal-body">
        <input id="palette-input" class="search-field" placeholder="Type Write, Timeline, Review, Guide…" autocomplete="off">
        <div class="palette-results" id="palette-list">
          ${allPalette.map(([, label, href]) => html`<a href="${href}"><span>${label}</span><span class="num">→</span></a>`)}
        </div>
      </div>
    </section>
  </div>
  ${project ? html`<div class="slide-drawer" id="drawer-story-reset" hidden role="dialog" aria-modal="true" aria-label="Restart or delete story">
    <section class="drawer-panel">
      <div class="modal-head">
        <h2>Restart or Delete Story</h2>
        <button type="button" data-close-drawer aria-label="Close">×</button>
      </div>
      <p class="muted" style="font-size:13px">Workspace: <strong>${project.title}</strong> · Canon Rev ${fmtInt(project.canonical_revision)}</p>
      <div class="panel" style="margin-top:14px">
        <div class="eyebrow">RESTART STORY FROM CHAPTER 1</div>
        <p style="font-size:13px;color:var(--ink-soft)">Clears chapters, drafts, validation reports, AI runs, and commit history back to Revision 1 so you can rewrite from scratch.</p>
        <form method="post" action="/p/${project.id}/restart">
          ${csrfInput(csrf)}
          <div class="field">
            <label for="restart-title">New book title (optional)</label>
            <input id="restart-title" name="new_title" placeholder="Leave blank to keep &quot;${project.title}&quot;" ${role === 'Owner' ? '' : raw('disabled')}>
          </div>
          <div class="field" style="margin-top:10px">
            <label for="restart-scope">What to keep on restart</label>
            <select id="restart-scope" name="keep_world" ${role === 'Owner' ? '' : raw('disabled')}>
              <option value="1">Keep Blueprint, World Bible &amp; Rules (Recommended)</option>
              <option value="0">Wipe Everything to Blank Slate</option>
            </select>
          </div>
          <div class="actions" style="margin-top:14px">
            <button type="submit" class="primary" ${role === 'Owner' ? '' : raw('disabled')}>Restart Story from Chapter 1</button>
          </div>
        </form>
      </div>
      <div class="panel" style="margin-top:16px">
        <div class="eyebrow" style="color:var(--stamp-bronze)">DELETE WORKSPACE PERMANENTLY</div>
        <form method="post" action="/p/${project.id}/delete">
          ${csrfInput(csrf)}
          <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:var(--ink-deep);margin:10px 0">
            <input type="checkbox" name="confirm_delete" value="1" required ${role === 'Owner' ? '' : raw('disabled')}>
            <span>Permanently delete <strong>${project.title}</strong> and all chapters, drafts, and history</span>
          </label>
          <div class="actions" style="margin-top:14px">
            <button type="submit" class="danger" ${role === 'Owner' ? '' : raw('disabled')}>Delete Story Permanently</button>
            <button type="button" data-close-drawer>Cancel</button>
          </div>
        </form>
      </div>
      ${role !== 'Owner' ? html`<p class="mini" style="margin-top:12px">Only workspace Owners can restart or delete a story.</p>` : ''}
    </section>
  </div>` : ''}
  ${canManageAi && Array.isArray(aiKeys) ? html`<div class="slide-drawer" id="drawer-cloud-ai" hidden role="dialog" aria-modal="true" aria-label="Configure AI Models and Local Llama">
    <section class="drawer-panel">
      <div class="modal-head">
        <h2>AI Models &amp; Local Llama</h2>
        <button type="button" data-close-drawer aria-label="Close">×</button>
      </div>
      <p class="muted" style="font-size:13px">Enable your local Llama runtime on this machine or connect free Cloud Llama &amp; Gemini keys. Multiple active providers automatically fail over on rate limits.</p>
      <form method="post" action="/settings/ai-keys" style="margin-top:14px">
        ${csrfInput(csrf)}
        <input type="hidden" name="return_to" value="${currentPath || '/'}">
        <input type="hidden" name="local_llama_form" value="1">
        <div class="stack" style="gap:12px">
          ${aiKeys.map(p => p.isLocal ? html`<div class="panel" style="padding:14px 16px">
            <div class="row" style="margin-bottom:8px">
              <strong style="font-size:13.5px">${p.title}</strong>
              ${p.active ? html`<span class="stamp cobalt">${p.envActive ? 'Env active' : 'Enabled'}</span>` : html`<span class="mini">Off</span>`}
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ink-deep);margin:6px 0 10px">
              <input type="checkbox" id="ai-enable-local_llama" name="enable_local_llama" value="1" ${p.active ? raw('checked') : ''}>
              <span>Use local Llama engine at <code>127.0.0.1:11434</code></span>
            </label>
            <div class="field">
              <label for="ai-model-local_llama">Local model tag</label>
              <input id="ai-model-local_llama" name="model_local_llama" value="${p.model}" autocomplete="off" placeholder="e.g. llama3.2">
            </div>
            <div class="local-model-chips" data-local-models-slot style="margin-top:8px">
              <span class="mini">Detecting local models…</span>
            </div>
          </div>` : p.isRemoteLlama ? html`<div class="panel" style="padding:14px 16px">
            <div class="row" style="margin-bottom:8px">
              <strong style="font-size:13.5px">${p.title}</strong>
              ${p.active ? html`<span class="stamp cobalt">${p.envActive ? 'Env active' : `Connected (${p.masked})`}</span>` : html`<span class="mini">Not set</span>`}
            </div>
            <div class="field" style="margin-bottom:10px">
              <label for="ai-url-remote_llama">Server endpoint URL (vLLM, Together, Fireworks, HuggingFace, or remote Ollama)</label>
              <input id="ai-url-remote_llama" name="url_remote_llama" value="${p.url || ''}" autocomplete="off" placeholder="${p.placeholder}">
            </div>
            <div class="form-grid" style="gap:10px">
              <div class="field">
                <label for="ai-key-remote_llama">Bearer API key (optional)</label>
                <input id="ai-key-remote_llama" name="key_remote_llama" type="password" autocomplete="off" placeholder="Optional token">
              </div>
              <div class="field">
                <label for="ai-model-remote_llama">Model</label>
                <input id="ai-model-remote_llama" name="model_remote_llama" value="${p.model}" autocomplete="off">
              </div>
            </div>
            ${p.dbActive ? html`<div class="row" style="margin-top:8px"><span class="mini">Stored on server</span><label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;margin:0;color:var(--stamp-bronze)"><input type="checkbox" name="clear_remote_llama" value="1"> Remove server</label></div>` : ''}
          </div>` : html`<div class="panel" style="padding:14px 16px">
            <div class="row" style="margin-bottom:8px">
              <strong style="font-size:13.5px">${p.title}</strong>
              ${p.active ? html`<span class="stamp canon">${p.envActive ? 'Env active' : `Saved (${p.masked})`}</span>` : html`<span class="mini">Not set</span>`}
            </div>
            <div class="form-grid" style="gap:10px">
              <div class="field">
                <label for="ai-key-${p.id}">API key ${p.dbActive ? '(blank = keep)' : ''}</label>
                <input id="ai-key-${p.id}" name="key_${p.id}" type="password" autocomplete="off" placeholder="${p.placeholder}">
              </div>
              <div class="field">
                <label for="ai-model-${p.id}">Model</label>
                <input id="ai-model-${p.id}" name="model_${p.id}" value="${p.model}" autocomplete="off">
              </div>
            </div>
            ${p.dbActive ? html`<div class="row" style="margin-top:8px"><span class="mini">Stored on server</span><label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;margin:0;color:var(--stamp-bronze)"><input type="checkbox" name="clear_${p.id}" value="1"> Remove key</label></div>` : ''}
          </div>`)}
        </div>
        <div class="actions" style="margin-top:16px">
          <button type="submit" class="primary">Save AI Configuration</button>
          <button type="button" data-close-drawer>Close</button>
        </div>
      </form>
    </section>
  </div>` : ''}
  <script src="/static/mpa.js?v=${ver}" defer></script>
</body>
</html>`;
}

const RULE_MODE_BADGES = {
  world_invariant: 'World Law',
  state_gate: 'State Gate',
  progression_cap: 'Tier / Rank Cap',
  chapter_lock: 'Chapter Lock',
  lexical_guard: 'Lexical Guard'
};

function renderRuleAttributeDatalist() {
  const attrs = [
    ['status', 'Item / evidence / module state (intact, tampered, offline)'],
    ['location', 'Current physical or scene location'],
    ['allegiance', 'Faction, house, guild, or sect standing'],
    ['relationship', 'Interpersonal bond (rivals, estranged, confidants)'],
    ['liveness', 'Character living status (alive, dead, missing)'],
    ['alibi', 'Mystery witness alibi or verified timestamp'],
    ['clearance', 'Sci-Fi / thriller security or officer rank'],
    ['sanity', 'Horror / thriller psychological or infection state'],
    ['level_class', 'LitRPG / progression rank or class tier'],
    ['magic_circle', 'Fantasy arcane circle or mastery order'],
    ['court_rank', 'Historical / political court precedence'],
    ['cultivation_realm', 'Xianxia / Wuxia realm or meridian state'],
    ['mastery_stage', 'Curriculum learner mastery stage'],
    ['owner', 'Current possessor or custodian']
  ];
  return html`<datalist id="rule-attribute-presets">${attrs.map(([val, label]) => html`<option value="${val}">${label}</option>`)}</datalist>
  <script type="application/json" id="palimpsest-genre-lenses">${raw(JSON.stringify(GENRE_LENSES.map(g => ({ key: g.key, label: g.label, placeholders: g.placeholders }))).replace(/</g, '\\u003c'))}</script>`;
}

function renderRuleCatalogShelf({ target = 'setup', defaultGenre = 'literary', openByDefault = false } = {}) {
  return html`<div class="rule-catalog-shelf" data-rule-catalog data-catalog-target="${target}" data-active-genre="${defaultGenre}" ${openByDefault ? '' : raw('hidden')}>
    <div class="rule-catalog-head">
      <div>
        <div class="eyebrow" style="margin:0">MULTI-GENRE CONTINUITY BLUEPRINT LIBRARY</div>
        <div class="mini">Click any blueprint to insert &amp; customize freely, or filter across ${GENRE_LENSES.length} genres (${GENRE_RULE_CATALOG.length} templates).</div>
      </div>
      <div class="rule-catalog-search-wrap">
        <input type="search" class="rule-catalog-search" data-catalog-search placeholder="Filter blueprints (e.g. alibi, airlock, slow-burn)…" aria-label="Search continuity rule blueprints">
        <button type="button" class="small" data-close-catalog style="min-height:28px;padding:4px 10px">Done</button>
      </div>
    </div>
    <div class="rule-catalog-genres" role="tablist" aria-label="Rule blueprint genres">
      <button type="button" class="rule-genre-chip ${defaultGenre === 'all' ? 'active' : ''}" data-catalog-genre="all">All (${GENRE_RULE_CATALOG.length})</button>
      ${GENRE_LENSES.map(g => {
        const cnt = GENRE_RULE_CATALOG.filter(r => r.genre === g.key).length;
        return html`<button type="button" class="rule-genre-chip ${defaultGenre === g.key ? 'active' : ''}" data-catalog-genre="${g.key}">${g.label} <span>${cnt}</span></button>`;
      })}
    </div>
    <div class="rule-catalog-grid" data-catalog-grid>
      ${GENRE_RULE_CATALOG.map(r => html`<article class="rule-blueprint-card" data-blueprint-genre="${r.genre}" data-blueprint-json="${JSON.stringify(r)}" ${defaultGenre !== 'all' && r.genre !== defaultGenre ? raw('hidden') : ''}>
        <div class="rule-bp-top">
          <span class="rule-bp-mode"><span class="rule-sev-dot ${r.severity.toLowerCase()}"></span>${RULE_MODE_BADGES[r.rule_mode] || 'Rule'}</span>
          <span class="rule-bp-sev">${r.severity}</span>
        </div>
        <strong class="rule-bp-title">${r.name}</strong>
        <p class="rule-bp-desc">${r.description}</p>
        <div class="rule-bp-foot">
          <span class="mini">${r.target_predicate ? `Attr: ${r.target_predicate}` : r.unlock_chapter ? `Unlocks Ch ${r.unlock_chapter}` : r.forbidden_phrase ? 'Lexical guard' : 'AI contract'}</span>
          <button type="button" class="small rule-bp-apply" data-apply-blueprint>+ Use rule</button>
        </div>
      </article>`)}
    </div>
  </div>`;
}

module.exports = { renderPage, tag, panel, kv, table, csrfInput, aiSparkBar, renderRuleCatalogShelf, renderRuleAttributeDatalist, MARK, SECTION_POINTERS };
