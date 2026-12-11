'use strict';
const { html, raw } = require('../html');
const { wordCount, fmtInt, assetVersion } = require('../util');
const { renderPage, tag, panel, kv, table, csrfInput, aiSparkBar, renderRuleCatalogShelf, renderRuleAttributeDatalist, MARK } = require('./layout');

function authPage({ mode = 'login', flash, isFirstSetup = false }) {
  const isReg = mode === 'register' || isFirstSetup;
  const ver = assetVersion();

  return '<!doctype html>\n' + html`<html lang="en" data-route-id="${isReg ? 'register' : 'login'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${isFirstSetup ? 'Initialize Studio' : isReg ? 'Create account' : 'Sign in'} — PALIMPSEST</title>
  <link rel="stylesheet" href="/static/styles.css?v=${ver}">
  <link rel="stylesheet" href="/static/atelier.css?v=${ver}">
  <script type="speculationrules">{"prefetch":[{"where":{"or":[{"href_matches":"/login"},{"href_matches":"/register"}]},"eagerness":"moderate"}]}</script>
  <script>try{var r=document.documentElement;var th=localStorage.getItem('palimpsest_theme')||'auto';var dark=th==='dark'||(th==='auto'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);r.dataset.theme=dark?'dark':'light';r.dataset.themePref=th;}catch(e){}</script>
</head>
<body class="auth-body">
  <div class="login-shell">
    <section class="login-cover">
      <div class="login-brand">
        ${MARK}
        <div>
          <div class="brand-name">PALIMPSEST</div>
          <div class="brand-sub">CONTINUITY STUDIO</div>
        </div>
      </div>

      <div class="login-hero">
        <h1 class="editorial-reveal">
          <span class="reveal-line"><span>Write long worlds</span></span>
          <span class="reveal-line"><span>that never forget.</span></span>
        </h1>
        <p>Draft chapters, track every character and timeline detail, and keep your story consistent from page one to print.</p>

        <div class="folio-stack" data-folio-stack tabindex="0" role="button" aria-label="Cycle manuscript preview pages">
          <article class="folio-sheet" data-sheet="0" data-depth="0">
            <div class="sheet-kicker">CHAPTER XII</div>
            <h3 class="sheet-title">The Northern Crossing</h3>
            <p class="sheet-prose"><span class="sheet-dropcap">A</span>t moonrise Vespera unlatched the observatory door and set the cracked brass sextant beside the harbour ledger, listening as the third bell answered across the water.</p>
            <div class="sheet-foot">
              <span class="sheet-verified"><svg viewBox="0 0 14 14" fill="none" aria-hidden="true"><path class="check-stroke" d="M2.5 7.4L5.6 10.4L11.5 3.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg> Continuity verified</span>
              <span>Ch. 12 · Draft v3</span>
            </div>
          </article>

          <article class="folio-sheet" data-sheet="1" data-depth="1">
            <div class="sheet-kicker">WORLD BIBLE</div>
            <h3 class="sheet-title">The Brass Sextant</h3>
            <p class="sheet-prose">Casing fractured during the storm at the Crossing in Chapter 4. Any later scene depicting the instrument intact is caught automatically before approval.</p>
            <div class="sheet-foot">
              <span class="sheet-verified">Tracked from Chapter 4</span>
              <span>Item · Active rule</span>
            </div>
          </article>

          <article class="folio-sheet" data-sheet="2" data-depth="2">
            <div class="sheet-kicker">CANON EDITION</div>
            <h3 class="sheet-title">Book I · Ready for Print</h3>
            <p class="sheet-prose">Twelve chapters reviewed, approved, and locked into permanent canon—ready to export anytime as a clean typeset book, Markdown, or archive.</p>
            <div class="sheet-foot">
              <span class="sheet-verified">Revision 14</span>
              <span>Typeset &amp; synced</span>
            </div>
          </article>
        </div>
      </div>
    </section>

    <main class="login-form-pane">
      <div class="login-card">
        ${!isFirstSetup ? html`<nav class="inspector-tabs auth-tabs" aria-label="Authentication mode">
          <a href="/login" class="inspector-tab ${!isReg ? 'active' : ''}" data-auth-switch="login">${!isReg ? raw('<span class="seg-thumb" aria-hidden="true"></span>') : ''}Sign in</a>
          <a href="/register" class="inspector-tab ${isReg ? 'active' : ''}" data-auth-switch="register">${isReg ? raw('<span class="seg-thumb" aria-hidden="true"></span>') : ''}Create account</a>
        </nav>` : ''}

        <h2 id="auth-heading" style="margin:0 0 6px">${isFirstSetup ? 'Create your Owner account' : isReg ? 'Create an account' : 'Sign in'}</h2>
        <p class="muted" id="auth-sub" style="margin:0 0 18px;font-size:13.5px">${isFirstSetup ? 'Set up your administrator account to initialize the studio.' : isReg ? 'Create an account to start your bookshelf.' : 'Enter your email and password to continue.'}</p>

        ${flash ? html`<div class="flash ${flash.type === 'error' ? 'error' : ''}" role="status"><span>${flash.text}</span><button type="button" class="flash-close" data-dismiss-flash aria-label="Dismiss notice">×</button></div>` : ''}

        <form id="auth-form" method="post" action="${isReg ? '/register' : '/login'}">
          <div class="field" id="auth-name-wrap"${isReg ? '' : raw(' hidden')}><label for="name">Full name</label><input id="name" name="name" autocomplete="name" placeholder="Your name"${isReg ? raw(' required autofocus') : ''}></div>
          <div class="field" style="margin-top:${isReg ? '12px' : '0'}"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required${!isReg ? raw(' autofocus') : ''} placeholder="you@domain.com"></div>
          <div class="field" style="margin-top:12px"><label for="password" id="auth-pw-label">${isReg ? 'Password (min 6 characters)' : 'Password'}</label><div class="password-field"><input id="password" name="password" type="password" autocomplete="${isReg ? 'new-password' : 'current-password'}"${isReg ? raw(' minlength="6"') : ''} required placeholder="${isReg ? 'Create a password' : 'Enter password'}"><button type="button" class="password-toggle" data-toggle-password aria-label="Show password">Show</button></div></div>
          <div class="actions" style="margin-top:20px"><button type="submit" class="primary" id="auth-submit-btn" style="width:100%">${isFirstSetup ? 'Create Owner Account & Enter Studio' : isReg ? 'Create Account' : 'Sign in'}</button></div>
        </form>
      </div>
    </main>
  </div>
  <script src="/static/mpa.js?v=${ver}" defer></script>
</body>
</html>`;
}

function shelfPage(ctx, projects, { walkthrough, heroExcerpt = '' } = {}) {
  const primaryProject = projects[0] || null;
  const totalChapters = projects.reduce((s, p) => s + (p.domain === 'curriculum' ? p.node_count : p.chapter_count), 0);
  const totalLag = projects.reduce((s, p) => s + (p.pending_lag || 0), 0);

  const cards = projects.map((pr, i) => {
    const cls = pr.domain === 'curriculum' ? 'slatebook' : (i % 2 === 0 ? 'greenbook' : 'redbook');
    const href = `/p/${pr.id}/${pr.domain === 'curriculum' ? 'syllabus' : 'manuscript'}`;
    return html`<article>
      <a href="${href}" class="book ${cls}">
        <small>${pr.domain === 'curriculum' ? 'CURRICULUM' : 'NARRATIVE'}</small>
        <h2>${pr.title}</h2>
        <small>Canon Rev ${fmtInt(pr.canonical_revision)} <span style="float:right">Open →</span></small>
      </a>
      <div class="project-meta">
        <p>${pr.domain === 'curriculum' ? `${pr.node_count} lessons` : `${pr.chapter_count} chapters`} · ${pr.role}</p>
        <div class="actions">
          <span class="stamp ${pr.pending_lag > 0 ? 'doubt' : 'canon'}">${pr.pending_lag > 0 ? `${pr.pending_lag} to sync` : 'Synced'}</span>
          ${pr.role === 'Owner' ? html`<button type="button" class="small" data-open-drawer="drawer-proj-${pr.id}">Reset / Delete</button>` : ''}
        </div>
      </div>
    </article>`;
  });

  const projectDrawers = projects.filter(pr => pr.role === 'Owner').map(pr => html`
    <div class="slide-drawer" id="drawer-proj-${pr.id}" hidden role="dialog" aria-modal="true" aria-label="Restart or delete ${pr.title}">
      <section class="drawer-panel">
        <div class="modal-head">
          <h2>Manage "${pr.title}"</h2>
          <button type="button" data-close-drawer aria-label="Close">×</button>
        </div>
        <p class="muted" style="font-size:13px">${pr.domain === 'curriculum' ? `${pr.node_count} lessons` : `${pr.chapter_count} chapters`} · Canon Rev ${fmtInt(pr.canonical_revision)}</p>
        <div class="panel" style="margin-top:14px">
          <div class="eyebrow">RESTART STORY FROM CHAPTER 1</div>
          <p style="font-size:13px;color:var(--ink-soft)">Clears chapters, drafts, reports, and commit history back to Revision 1.</p>
          <form method="post" action="/p/${pr.id}/restart">
            ${csrfInput(ctx.csrf)}
            <div class="field">
              <label for="shelf-title-${pr.id}">New book title (optional)</label>
              <input id="shelf-title-${pr.id}" name="new_title" placeholder="Leave blank to keep &quot;${pr.title}&quot;">
            </div>
            <div class="field" style="margin-top:10px">
              <label for="shelf-restart-${pr.id}">What to keep on restart</label>
              <select id="shelf-restart-${pr.id}" name="keep_world">
                <option value="1">Keep Blueprint, World Bible &amp; Rules (Recommended)</option>
                <option value="0">Wipe Everything to Blank Slate</option>
              </select>
            </div>
            <div class="actions" style="margin-top:14px">
              <button type="submit" class="primary">Restart Story from Chapter 1</button>
            </div>
          </form>
        </div>
        <div class="panel" style="margin-top:16px">
          <div class="eyebrow" style="color:var(--stamp-bronze)">DELETE WORKSPACE PERMANENTLY</div>
          <form method="post" action="/p/${pr.id}/delete">
            ${csrfInput(ctx.csrf)}
            <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:var(--ink-deep);margin:10px 0">
              <input type="checkbox" name="confirm_delete" value="1" required>
              <span>Permanently delete <strong>${pr.title}</strong> and all its chapters and history</span>
            </label>
            <div class="actions" style="margin-top:14px">
              <button type="submit" class="danger">Delete Story Permanently</button>
              <button type="button" data-close-drawer>Cancel</button>
            </div>
          </form>
        </div>
      </section>
    </div>`);

  const kpis = html`<div class="kpi-grid">
    <div class="kpi-card"><div class="kpi-label">Active Workspaces</div><div class="kpi-value">${fmtInt(projects.length)}</div><div class="kpi-sub">Private story worlds</div></div>
    <div class="kpi-card"><div class="kpi-label">Chapters &amp; Lessons</div><div class="kpi-value">${fmtInt(totalChapters)}</div><div class="kpi-sub">Across your shelf</div></div>
    <div class="kpi-card"><div class="kpi-label">Onboarding Progress</div><div class="kpi-value">${walkthrough ? `${walkthrough.completed}/${walkthrough.total}` : '—'}</div><div class="kpi-sub"><a href="/walkthrough" style="text-decoration:underline">Open walkthrough</a></div></div>
    <div class="kpi-card"><div class="kpi-label">Search &amp; Timeline</div><div class="kpi-value">${totalLag === 0 ? 'Synced' : `${totalLag} pending`}</div><div class="kpi-sub">${totalLag === 0 ? 'Up to date' : 'Sync pending in Canon'}</div></div>
  </div>`;

  const body = projects.length === 0 ? html`
    ${kpis}
    <section class="empty-card">
      <div class="empty-icon">P</div>
      <h2>Create your first workspace</h2>
      <p>Start a Narrative project for novels and worldbuilding, or a Curriculum project for structured lessons and math-checked assessments.</p>
      <div class="actions" style="margin-top:8px">
        <a href="/setup" class="button-link primary-link">+ Create New Workspace</a>
        <a href="/guide" class="button-link">Read System Guide</a>
      </div>
    </section>` : html`
    ${kpis}
    <section class="hero-resume">
      <div>
        <div class="eyebrow">ACTIVE WORKSPACE</div>
        <h2>${primaryProject.title}</h2>
        <p>${primaryProject.subtitle || 'Continue drafting, check continuity against your timeline facts, or generate chapters with your AI provider.'}</p>
        <div class="actions">
          <a href="/p/${primaryProject.id}/${primaryProject.domain === 'curriculum' ? 'syllabus' : 'manuscript'}" class="button-link">Continue Working →</a>
          ${primaryProject.domain === 'narrative' ? html`<a href="/p/${primaryProject.id}/console" class="button-link ghost-link">AI Draft Console</a>` : ''}
          <a href="/setup" class="button-link ghost-link">+ New Workspace</a>
        </div>
      </div>
      <div class="hero-excerpt">${heroExcerpt ? `“${heroExcerpt}”` : 'Your latest chapter excerpt will appear here as soon as you save your first draft.'}</div>
    </section>
    <div class="section-head"><h2 style="margin:0">Your Workspaces</h2><a href="/setup" class="mini">+ New workspace →</a></div>
    <div class="grid3">${cards}</div>
    ${projectDrawers}`;

  return renderPage({
    ...ctx, title: 'Bookshelf', group: 'Studio', routeId: 'shelf',
    heading: `Welcome, ${ctx.user.name.split(' ')[0]}.`,
    intro: 'Manage your workspaces, continuity rules, timelines, and canonical revisions.',
    actions: html`<a href="/walkthrough" class="button-link">Walkthrough</a><a href="/setup" class="button-link primary-link">+ New Work</a>`,
    body
  });
}

function setupPage(ctx) {
  const provider = ctx.provider;
  const isOwner = ctx.user?.default_role === 'Owner';
  const body = html`<div class="split">
    <section class="panel">
      <div class="eyebrow">NEW WORKSPACE</div>
      <h2>Configure your project</h2>
      <form method="post" action="/setup" id="setup-form">
        ${csrfInput(ctx.csrf)}
        ${aiSparkBar({
          scope: 'setup',
          url: '/ai/ideate',
          csrf: ctx.csrf,
          placeholder: 'Describe a genre, topic, or premise — or leave blank for an instant idea…',
          buttonLabel: 'Generate idea'
        })}
        <div class="form-grid" style="margin-top:16px">
          <div class="field"><label for="title">Title</label><input id="title" name="title" required placeholder="e.g. The Glass Meridian"></div>
          <div class="field"><label for="domain">Workspace type</label><select id="domain" name="domain"><option value="narrative">Narrative (chapters, timeline, continuity rules)</option><option value="curriculum">Curriculum (prerequisite map, lessons, assessments)</option></select></div>
          <div class="field"><label for="subtitle">Subtitle or series (optional)</label><input id="subtitle" name="subtitle" placeholder="e.g. Book I of III"></div>
          <div class="field"><label for="budgetDollars">AI spend cap (USD)</label><input id="budgetDollars" name="budgetDollars" type="number" min="1" step="0.50" value="12.00"></div>
        </div>
        <section class="setup-rule-architect" id="setup-rule-architect" data-count-confirmed="false" data-ideate-url="/ai/ideate" data-csrf="${ctx.csrf}">
          ${renderRuleAttributeDatalist()}
          <div class="rule-studio-header">
            <div>
              <div class="eyebrow" style="margin:0">CONTINUITY RULE STUDIO</div>
              <p class="mini" style="margin:3px 0 0">Design world laws manually, pick from 54 multi-genre blueprints, or auto-populate parameters.</p>
            </div>
            <div class="actions" style="gap:6px">
              <span class="stamp" id="setup-active-lens-badge">Lens: Universal &amp; Literary</span>
              <span class="stamp canon" id="setup-core-rules-badge">4 core gates + 0 added = 4 active</span>
            </div>
          </div>

          <div class="rule-fluidity-bar" aria-label="How continuity rules execute in fluidity">
            <div class="fluidity-node"><span class="fluidity-step">01</span><div><strong>World State</strong><span>Facts at (V, S)</span></div></div>
            <span class="fluidity-arrow" aria-hidden="true">→</span>
            <div class="fluidity-node"><span class="fluidity-step">02</span><div><strong>AI Contract</strong><span>System prompt</span></div></div>
            <span class="fluidity-arrow" aria-hidden="true">→</span>
            <div class="fluidity-node"><span class="fluidity-step">03</span><div><strong>Gate Check</strong><span>PASS / FAIL</span></div></div>
            <span class="fluidity-arrow" aria-hidden="true">→</span>
            <div class="fluidity-node"><span class="fluidity-step">04</span><div><strong>Auto-Repair</strong><span>3× retry loop</span></div></div>
          </div>

          <div class="field" style="margin-top:14px">
            <label for="firstRule">Foundational continuity law <span class="mini">(anchors Core Gate #1 — or paste multiple lines)</span></label>
            <textarea id="firstRule" name="firstRule" rows="2" placeholder="Write your primary world or curriculum continuity law…">Using, drawing, or wielding an item requires status == intact at the chapter story time.</textarea>
          </div>

          <div class="rule-count-bar" id="setup-rule-count-bar">
            <div class="rule-count-prompt">
              <label for="setup-rule-count" class="rule-count-label">Additional continuity rules to set</label>
              <span class="mini">Choose how many custom rule tabs to open, add manually, or browse blueprints:</span>
            </div>
            <div class="rule-count-controls">
              <div class="rule-count-pills" role="group" aria-label="Quick select continuity rule count">
                ${[0, 1, 2, 3, 4, 5, 6].map(n => html`<button type="button" class="rule-count-pill ${n === 0 ? 'active' : ''}" data-rule-count-pick="${n}">${n}</button>`)}
              </div>
              <input id="setup-rule-count" name="rule_count" type="number" min="0" max="8" value="0" aria-label="Additional continuity rules count" class="rule-count-input">
            </div>
          </div>

          <div class="rule-studio-toolbar">
            <div class="actions" style="gap:8px;flex-wrap:wrap">
              <button type="button" class="small" id="add-setup-rule-btn">+ Manual Rule Tab</button>
              <button type="button" class="small" data-toggle-catalog="setup">Browse 54 Genre Blueprints ▾</button>
            </div>
            <button type="button" class="small rule-ai-cta" id="ai-fill-rules-btn" title="Let AI populate open rule tabs for your genre">✦ AI Auto-Architect Tabs</button>
          </div>

          ${renderRuleCatalogShelf({ target: 'setup', defaultGenre: 'literary' })}

          <div class="ai-rule-count-sheet" id="ai-rule-count-prompt" hidden role="region" aria-label="Choose how many continuity rules AI should add">
            <div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:8px">
              <div>
                <strong style="font-size:13.5px;color:var(--ink-deep)">How many custom continuity rules should AI engineer for this world?</strong>
                <div class="mini">Opens clean structured tabs tailored to your genre — every field stays editable afterward:</div>
              </div>
              <button type="button" class="small" id="ai-rule-count-dismiss" style="min-height:24px;padding:2px 9px">Cancel</button>
            </div>
            <div class="actions" style="gap:8px;flex-wrap:wrap">
              <button type="button" class="small" data-ai-confirm-count="1">1 Rule</button>
              <button type="button" class="small primary" data-ai-confirm-count="2">2 Rules (Balanced)</button>
              <button type="button" class="small" data-ai-confirm-count="3">3 Rules (Deep World)</button>
              <button type="button" class="small" data-ai-confirm-count="4">4 Rules (Strict Canon)</button>
              <button type="button" class="small" data-ai-confirm-count="5">5 Rules</button>
              <button type="button" class="small" data-ai-confirm-count="0">0 (Primary Only)</button>
            </div>
          </div>

          <div class="setup-rule-tabs-shell" id="setup-rule-tabs-shell">
            <div class="setup-rule-tabbar" id="setup-rule-tabbar" hidden>
              <div class="setup-rule-tablist" id="setup-rule-tablist" role="tablist" aria-label="Added continuity rule tabs"></div>
              <button type="button" class="small setup-view-all-btn" id="toggle-all-rule-tabs-btn">View all</button>
            </div>
            <div class="setup-rules-stack" id="setup-extra-rules" aria-live="polite"></div>
          </div>
        </section>
        <div class="actions" style="margin-top:22px"><button type="submit" class="primary">Create Workspace</button><a href="/" class="button-link">Cancel</a></div>
      </form>
    </section>
    <aside class="stack">
      <section class="panel">
        <div class="row" style="margin-bottom:8px">
          <div class="eyebrow" style="margin:0">QUICK IDEA SPARKS</div>
          <button type="button" class="small" style="padding:3px 10px;min-height:26px;font-size:11.5px" data-spark-surprise="setup">Sample Concept</button>
        </div>
        <p class="muted" style="font-size:13px;margin-bottom:10px">Pick any archetype below to generate a tailored title, premise, and multi-rule setup on the fly:</p>
        <div class="mini" style="margin-bottom:6px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase">Narrative Worlds</div>
        <div class="spark-preset-chips" data-spark-group="setup">
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="xianxia immortal cultivation, heavenly dao & sect tribulations" data-spark-domain="narrative">Xianxia</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="xuanhuan eastern fantasy, ancient bloodlines & mythic realms" data-spark-domain="narrative">Xuanhuan</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="cultivation progression epic, meridian tempering & realm breakthroughs" data-spark-domain="narrative">Cultivation</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="wuxia jianghu martial arts clans, internal force & sword vendettas" data-spark-domain="narrative">Wuxia</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="litrpg system apocalypse, dungeon tower & class progression" data-spark-domain="narrative">LitRPG / System</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="isekai portal fantasy, summoned archivist & kingdom building" data-spark-domain="narrative">Isekai / Portal</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="epic high fantasy, warring kingdoms & hard magic costs" data-spark-domain="narrative">Epic Fantasy</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="dark fantasy, cursed grimoires & eldritch oaths" data-spark-domain="narrative">Dark Fantasy</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="slow-burn romantasy, rival courts & binding vows" data-spark-domain="narrative">Romantasy</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="deep-space colony generation ship & space opera" data-spark-domain="narrative">Sci-Fi / Space Opera</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="orbital data-vault cyberpunk heist & rogue syndicate" data-spark-domain="narrative">Cyberpunk Heist</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="rain-slicked detective noir & fair-play murder mystery" data-spark-domain="narrative">Mystery / Noir</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="supernatural horror, containment breach & creeping dread" data-spark-domain="narrative">Horror / Thriller</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="jazz-age family secret & historical drama" data-spark-domain="narrative">Historical Drama</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="royal succession court intrigue & ciphered treaties" data-spark-domain="narrative">Court Intrigue</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="overgrown observatory after the post-collapse silence" data-spark-domain="narrative">Post-Collapse</button>
        </div>
        <div class="mini" style="margin:12px 0 6px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase">Curriculum &amp; Mastery</div>
        <div class="spark-preset-chips" data-spark-group="setup">
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="applied physics & calculus" data-spark-domain="curriculum">STEM &amp; Physics</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="algorithms, systems & discrete logic" data-spark-domain="curriculum">Computer Science</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="civilizations, primary sources & historical inquiry" data-spark-domain="curriculum">World History</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="molecular biology & cellular genetics" data-spark-domain="curriculum">Biology &amp; Lab</button>
          <button type="button" class="chip" data-spark-scope="setup" data-spark-preset="narrative craft, scene tension & editorial revision" data-spark-domain="curriculum">Creative Writing</button>
        </div>
        <div class="rule" style="margin:16px 0"></div>
        <p class="mini" style="line-height:1.55;margin:0"><strong>Narrative</strong> workspaces open with Chapter 1, Book Blueprint, World Bible, and continuity rules ready. <strong>Curriculum</strong> workspaces open with a prerequisite lesson map and math-verified assessments.</p>
      </section>
      <section class="panel">
        <div class="eyebrow">AI MODELS &amp; LOCAL LLAMA</div>
        <p class="muted" style="font-size:13px;margin-bottom:12px">${provider?.configured ? `Connected to ${provider.label} for live ideation, chapter drafting, and passage rewrites.` : 'Enable your Local Llama runtime or connect Meta Llama (Groq, Cerebras, OpenRouter) and Google Gemini 3.8 Flash for live AI generation.'}</p>
        ${isOwner ? html`<button type="button" class="small" data-open-drawer="drawer-cloud-ai">${provider?.configured ? 'Manage AI & Llama…' : 'Configure AI & Local Llama…'}</button>` : ''}
      </section>
    </aside>
  </div>`;

  return renderPage({
    ...ctx, title: 'New Work', group: 'Studio', routeId: 'setup',
    heading: 'Create a workspace.', intro: 'Start from your own concept or let AI suggest a title, premise, and continuity rules on the go.',
    body
  });
}

function folioPage(ctx, { chapters, arcs, openChangesets, entityCount, factCount = 0, blueprint = {} }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const totalWords = chapters.reduce((s, c) => s + wordCount(c.latest_content || ''), 0);
  const totalTarget = chapters.reduce((s, c) => s + (c.target_words > 0 ? c.target_words : (blueprint.target_chapter_words || 1200)), 0);
  const nextPos = chapters.length ? Math.max(...chapters.map(c => c.story_position)) + 1 : 1;

  const body = html`
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Words</div><div class="kpi-value">${fmtInt(totalWords)}</div><div class="kpi-sub">of ${fmtInt(totalTarget)}w target (${chapters.length} ch)</div></div>
      <div class="kpi-card"><div class="kpi-label">Canon Revision</div><div class="kpi-value">Rev ${fmtInt(ctx.project.canonical_revision)}</div><div class="kpi-sub"><a href="/p/${pid}/commit" style="text-decoration:underline">Canon &amp; Export →</a></div></div>
      <div class="kpi-card"><div class="kpi-label">World Memory</div><div class="kpi-value">${fmtInt(entityCount)}</div><div class="kpi-sub">${fmtInt(factCount)} active fact(s) · <a href="/p/${pid}/lore" style="text-decoration:underline">World →</a></div></div>
      <div class="kpi-card"><div class="kpi-label">Pending Review</div><div class="kpi-value">${fmtInt(openChangesets.length)}</div><div class="kpi-sub"><a href="/p/${pid}/doubt" style="text-decoration:underline">Open Review →</a></div></div>
    </div>
    <div class="split">
      <section class="panel">
        <div class="section-head"><h2 style="margin:0">Chapters</h2><div class="actions"><a href="/p/${pid}/blueprint" class="mini">Blueprint (${blueprint.font_style || 'literary'} · ${blueprint.sheet_style || 'vellum'}) →</a><a href="/p/${pid}/manuscript" class="mini">Write Studio →</a></div></div>
        ${chapters.length ? html`<div class="chapter-list">${chapters.map(ch => {
          const w = wordCount(ch.latest_content || '');
          const goal = ch.target_words > 0 ? ch.target_words : (blueprint.target_chapter_words || 1200);
          const pct = Math.min(100, Math.round((w / Math.max(1, goal)) * 100));
          return html`<div class="chapter ${ch.status === 'draft' ? 'current' : ''}">
            <span class="num">${ch.story_position}</span>
            <div>
              <h3><a href="/p/${pid}/manuscript?chapter=${ch.id}">${ch.title}</a></h3>
              <span class="mini">Draft v${ch.latest_version || 0} · ${fmtInt(w)} / ${fmtInt(goal)}w (${pct}%)${ch.beat_count ? ` · ${ch.beat_count} beat(s)` : ''}${ch.location ? ` · ${ch.location}` : ''}</span>
            </div>
            <div class="actions">
              <a href="/p/${pid}/architect?chapter=${ch.id}" class="button-link" style="padding:4px 10px;min-height:28px;font-size:11.5px">Beats</a>
              <a href="/p/${pid}/manuscript?chapter=${ch.id}" class="button-link" style="padding:4px 10px;min-height:28px;font-size:11.5px">Write →</a>
              ${tag(ch.status === 'committed' ? 'Canon' : 'Draft', ch.status === 'committed' ? 'good' : 'neutral')}
            </div>
          </div>`;
        })}</div>` : html`<p class="muted">No chapters yet. Add your first chapter on the right.</p>`}
      </section>
      <aside class="stack">
        ${panel('ADD CHAPTER', html`<form method="post" action="/p/${pid}/chapters/create">
          ${csrfInput(ctx.csrf)}
          ${aiSparkBar({ scope: 'chapter', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, placeholder: 'Optional mood or scene turn…', buttonLabel: 'Suggest chapter', compact: true, disabled: !canEdit })}
          <div class="field" style="margin-top:12px"><label for="ch-pos">Chapter number</label><input id="ch-pos" name="story_position" type="number" min="1" value="${nextPos}" required></div>
          <div class="field" style="margin-top:10px"><label for="ch-title">Chapter title</label><input id="ch-title" name="title" required placeholder="e.g. The Harbor Crossing"></div>
          <div class="field" style="margin-top:10px"><label for="ch-loc">Setting / location (optional)</label><input id="ch-loc" name="location" placeholder="e.g. Old Pier"></div>
          <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>+ Add Chapter</button></div>
        </form>`)}
        ${panel('STORY ARCS', arcs.length ? html`${arcs.map(a => html`<div class="thread"><div class="thread-title"><span>${a.title}</span><span class="num">Ch ${a.introduced_at} → ${a.payoff_unlock_at}</span></div><p>${a.phase} · ${a.status}</p></div>`)}<div style="margin-top:10px"><a href="/p/${pid}/arcs" class="mini" style="text-decoration:underline">Manage story arcs →</a></div>` : html`<p class="muted">No story arcs defined yet. <a href="/p/${pid}/arcs" style="text-decoration:underline">Add one →</a></p>`)}
      </aside>
    </div>`;

  return renderPage({
    ...ctx, title: 'Overview', group: 'Studio', routeId: 'folio', showJourney: true,
    heading: ctx.project.title, intro: ctx.project.subtitle || 'Workspace overview, chapter directory, and active review queue.',
    actions: html`${ctx.role === 'Owner' ? html`<button type="button" class="button-link" data-open-drawer="drawer-story-reset">Restart / Delete Story</button>` : ''}<a href="/p/${pid}/manuscript" class="button-link primary-link">Open Write Studio →</a>`,
    body
  });
}

function manuscriptPage(ctx, { chapters, chapter, draft, history, facts, entities = [], blueprint = {}, radar = null, latestReport, beats = [], diffTokens = [] }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const curWords = wordCount(draft.content);
  const targetWords = chapter.target_words > 0 ? chapter.target_words : (blueprint.target_chapter_words || 1200);
  const wordPct = Math.min(100, Math.round((curWords / Math.max(1, targetWords)) * 100));
  const fontStyle = blueprint.font_style || 'literary';
  const sheetStyle = blueprint.sheet_style || 'vellum';
  const rd = radar || { characters: [], items: [], objects: [], places: [], scenes: [], totalDetected: 0, untrackedCount: 0 };

  const renderRadarGroup = (label, key, list) => html`
    <div class="radar-group" data-radar-group="${key}">
      <div class="radar-group-head"><span>${label}</span><strong data-radar-count="${key}">${list.length}</strong></div>
      <div class="radar-pills" data-radar-list="${key}">
        ${list.length ? list.map(it => html`<span class="radar-pill ${it.tracked ? 'is-tracked' : 'is-new'}">
          <span class="radar-pill-name">${it.name}</span>
          ${it.tracked
            ? html`<a href="/p/${pid}/entity/${it.entityId}" class="radar-pill-meta" title="${it.factSummary || 'Tracked in World Bible'}">✓ ${it.factSummary ? it.factSummary.slice(0, 18) : 'In World'}</a>${canEdit ? html`<button type="button" class="radar-untrack-btn" data-untrack-entity="${it.entityId}" title="Remove ${it.name} from World Bible" aria-label="Untrack ${it.name}">×</button>` : ''}`
            : (canEdit ? html`<button type="button" class="radar-track-btn" data-quick-track data-name="${it.name}" data-kind="${it.kind}" data-pred="${it.suggestedPredicate}" data-val="${it.suggestedValue}">+ Track</button>` : html`<span class="radar-pill-meta">Detected</span>`)}
        </span>`) : html`<span class="mini">None in scene yet</span>`}
      </div>
    </div>`;

  const body = html`
    <div class="toolbar writer-toolbar">
      <div class="actions">
        <form method="post" action="/p/${pid}/validate" class="inline-form">
          ${csrfInput(ctx.csrf)}
          <input type="hidden" name="chapter_id" value="${chapter.id}">
          <input type="hidden" name="draft_id" value="${draft.id}">
          <button type="submit" class="primary">Check Continuity (v${draft.version})</button>
        </form>
        <a href="/p/${pid}/console?chapter=${chapter.id}" class="button-link">AI Draft →</a>
        <a href="/p/${pid}/architect?chapter=${chapter.id}" class="button-link">Plan Beats</a>
        <details class="template-menu">
          <summary class="button-link" role="button">Templates ▾</summary>
          <div class="template-popover">
            <div class="eyebrow" style="margin-bottom:6px">CHAPTER &amp; SCENE TEMPLATES</div>
            <button type="button" class="template-option" data-insert-template="opening" ${canEdit ? '' : raw('disabled')}>
              <strong>I. Opening Hook &amp; Atmosphere</strong>
              <span>Sensory grounding, character tension, and inciting disturbance</span>
            </button>
            <button type="button" class="template-option" data-insert-template="confrontation" ${canEdit ? '' : raw('disabled')}>
              <strong>II. Two-Character Confrontation</strong>
              <span>Subtext-rich dialogue, shifting leverage, and sharp turn</span>
            </button>
            <button type="button" class="template-option" data-insert-template="discovery" ${canEdit ? '' : raw('disabled')}>
              <strong>III. Clue &amp; Relic Discovery</strong>
              <span>Physical inspection, world-fact implication, and raised stakes</span>
            </button>
            <button type="button" class="template-option" data-insert-template="triptych" ${canEdit ? '' : raw('disabled')}>
              <strong>IV. Three-Scene Folio (I · II · III)</strong>
              <span>Structured multi-scene chapter with clean ornamental breaks</span>
            </button>
            <button type="button" class="template-option" data-insert-template="epigraph" ${canEdit ? '' : raw('disabled')}>
              <strong>V. Archival Epigraph + Scene</strong>
              <span>In-world chronicle excerpt followed by present-timeline opening</span>
            </button>
            <button type="button" class="template-option" data-insert-template="flashback" ${canEdit ? '' : raw('disabled')}>
              <strong>VI. Dual-Timeline Memory Frame</strong>
              <span>Present anchor, memory transition, past truth, and return</span>
            </button>
            <button type="button" class="template-option" data-insert-template="cultivation" ${canEdit ? '' : raw('disabled')}>
              <strong>VII. Cultivation Breakthrough &amp; Tribulation</strong>
              <span>Qi circulation, meridian bottleneck, heavenly omen, and realm ascent</span>
            </button>
            <button type="button" class="template-option" data-insert-template="litrpg" ${canEdit ? '' : raw('disabled')}>
              <strong>VIII. LitRPG Dungeon &amp; System Alert</strong>
              <span>Floor hazard, tactical skill exchange, and level/loot progression</span>
            </button>
            <button type="button" class="template-option" data-insert-template="scifi" ${canEdit ? '' : raw('disabled')}>
              <strong>IX. Sci-Fi Bridge Crisis &amp; Telemetry</strong>
              <span>Orbital anomaly, life-support constraint, and command decision</span>
            </button>
            <button type="button" class="template-option" data-insert-template="mystery" ${canEdit ? '' : raw('disabled')}>
              <strong>X. Mystery Clue &amp; Alibi Interrogation</strong>
              <span>Physical evidence check, subtle slip, and shifted suspicion</span>
            </button>
          </div>
        </details>
        <button type="button" class="button-link" data-open-drawer="drawer-chapter-manage" ${canEdit ? '' : raw('disabled')}>Reset / Delete Ch</button>
      </div>

      <form method="post" action="/p/${pid}/manuscript/prefs" class="desk-controls" id="writer-prefs-form" data-prefs-url="/p/${pid}/manuscript/prefs" data-csrf="${ctx.csrf}" data-chapter-id="${chapter.id}">
        ${csrfInput(ctx.csrf)}
        <input type="hidden" name="chapter_id" value="${chapter.id}">
        <label class="desk-pill" title="Target word count for this chapter">
          <span>Goal</span>
          <input type="number" id="chapter-word-goal" name="target_words" min="50" max="15000" step="50" value="${targetWords}" aria-label="Target words for chapter" ${canEdit ? '' : raw('readonly')}>
          <span>w</span>
        </label>
        <label class="desk-pill" title="Manuscript typeface">
          <span>Font</span>
          <select id="writer-font-select" name="font_style" aria-label="Font style">
            <option value="literary" ${fontStyle === 'literary' ? raw('selected') : ''}>Literary Serif</option>
            <option value="garamond" ${fontStyle === 'garamond' ? raw('selected') : ''}>Classical Book</option>
            <option value="humanist" ${fontStyle === 'humanist' ? raw('selected') : ''}>Editorial Sans</option>
            <option value="typewriter" ${fontStyle === 'typewriter' ? raw('selected') : ''}>Archival Mono</option>
          </select>
        </label>
        <label class="desk-pill" title="Paper sheet style">
          <span>Sheet</span>
          <select id="writer-sheet-select" name="sheet_style" aria-label="Sheet style">
            <option value="vellum" ${sheetStyle === 'vellum' ? raw('selected') : ''}>Warm Vellum</option>
            <option value="ruled" ${sheetStyle === 'ruled' ? raw('selected') : ''}>Ruled Folio</option>
            <option value="linen" ${sheetStyle === 'linen' ? raw('selected') : ''}>Archival Linen</option>
            <option value="minimal" ${sheetStyle === 'minimal' ? raw('selected') : ''}>Minimal Sheet</option>
          </select>
        </label>
      </form>
    </div>

    <details class="chapter-radar" id="chapter-radar" data-scan-url="/p/${pid}/manuscript/scan" data-track-url="/p/${pid}/manuscript/quick-fact" data-chapter-id="${chapter.id}" data-chapter-pos="${chapter.story_position}" data-csrf="${ctx.csrf}" open>
      <summary>
        <div class="radar-summary-left">
          <span class="radar-badge">CHAPTER RADAR</span>
          <span id="radar-summary-text">Auto-detected <strong id="radar-total-count">${rd.totalDetected}</strong> story element(s) &amp; <strong id="radar-scene-count">${rd.scenes.length}</strong> scene(s) in Ch ${chapter.story_position}</span>
        </div>
        <div class="radar-summary-right">
          <span class="mini" id="radar-untracked-badge">${rd.untrackedCount > 0 ? `${rd.untrackedCount} new to track` : 'All synced with World'}</span>
          <span class="radar-chevron" aria-hidden="true">▾</span>
        </div>
      </summary>
      <div class="radar-body">
        <div class="radar-actions-bar">
          <span class="mini">How facts are added: click <strong>+ Track</strong> on any auto-detected element below, or add custom facts in <strong>Inspector → Facts</strong>.</span>
          <div class="actions">
            ${canEdit ? html`<button type="button" class="small" id="radar-track-all-btn" ${rd.untrackedCount > 0 ? '' : raw('hidden')}>+ Track all new (${rd.untrackedCount})</button>` : ''}
            <button type="button" class="small" id="radar-rescan-btn">Re-scan chapter</button>
          </div>
        </div>
        <div class="radar-grid">
          ${renderRadarGroup('Characters', 'characters', rd.characters)}
          ${renderRadarGroup('Key Items', 'items', rd.items)}
          ${renderRadarGroup('Scene Objects', 'objects', rd.objects)}
          ${renderRadarGroup('Places', 'places', rd.places)}
        </div>
        <div class="radar-scenes" id="radar-scenes-wrap">
          <div class="radar-group-head"><span>Identified Scenes</span><strong data-radar-count="scenes">${rd.scenes.length}</strong></div>
          <div class="radar-scene-list" data-radar-list="scenes">
            ${rd.scenes.length ? rd.scenes.map(sc => html`<div class="radar-scene-card">
              <div class="row"><strong>${sc.title}</strong><span class="num">${sc.words}w · ${sc.setting}</span></div>
              <div class="mini">${sc.characters.length ? `Present: ${sc.characters.join(', ')}` : sc.opening}</div>
            </div>`) : html`<span class="mini">Start writing or use <code>***</code> to segment multiple scenes automatically.</span>`}
          </div>
        </div>
      </div>
    </details>

    <p class="selection-status" id="selection-state" role="status">Highlight any sentence to rewrite just that passage (manually or with AI).</p>
    <div class="editor-grid writer-grid">
      <details class="chapter-rail" open>
        <summary>Chapters</summary>
        <div class="eyebrow">${chapter.book_label}</div>
        ${chapters.map(c => html`<a href="/p/${pid}/manuscript?chapter=${c.id}" class="rail-item ${c.id === chapter.id ? 'active' : ''}" style="display:block"><span class="num">Ch ${c.story_position}</span><div style="margin-top:4px">${c.title}</div></a>`)}
        <div style="margin-top:12px"><a href="/p/${pid}/folio" class="mini">+ Add Chapter</a></div>
      </details>

      <article class="manuscript" id="manuscript-sheet" data-font-style="${fontStyle}" data-sheet-style="${sheetStyle}">
        <div class="manuscript-ribbon">
          <span>DRAFT v${draft.version} · BASE REV ${fmtInt(draft.base_revision)}</span>
          <div class="word-goal-pill" title="Chapter word progress">
            <span id="word-goal-readout">${fmtInt(curWords)} / ${fmtInt(targetWords)} words (${wordPct}%)</span>
            <div class="word-goal-track"><div class="word-goal-fill" id="word-goal-fill" style="width:${wordPct}%"></div></div>
          </div>
          <span>${latestReport ? html`<span class="stamp ${latestReport.overall_status === 'PASS' ? 'canon' : 'doubt'}">Check: ${latestReport.overall_status}</span>` : html`<span class="stamp">Unchecked</span>`}</span>
        </div>
        <div class="chapter-kicker">CHAPTER ${chapter.story_position} · ${chapter.status.toUpperCase()}</div>
        <h2>${chapter.title}</h2>
        <div class="checker" style="max-width:70px;margin:18px auto"></div>
        <form method="post" action="/p/${pid}/manuscript/save">
          ${csrfInput(ctx.csrf)}
          <input type="hidden" name="chapter_id" value="${chapter.id}">
          <input type="hidden" name="expected_version" value="${draft.version}">
          <label class="sr-only" for="manuscript-editor">Chapter manuscript</label>
          <textarea id="manuscript-editor" name="content" class="prose manuscript-input" rows="18" placeholder="Start writing Chapter ${chapter.story_position} here, pick a Template above, or open AI Draft to generate from your beats…" ${canEdit ? '' : raw('readonly')}>${draft.content}</textarea>
          <div class="row editor-meta">
            <span class="mini" id="word-count">${curWords} of ${targetWords} target words</span>
            <div class="actions">
              <input name="note" placeholder="Version note (optional)" style="padding:5px 9px;font-size:12px" ${canEdit ? '' : raw('disabled')}>
              <button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Save Draft (v${draft.version + 1})</button>
            </div>
          </div>
        </form>
        ${!canEdit ? html`<p class="note" style="margin-top:14px">Your role (${ctx.role}) is read-only for manuscript edits.</p>` : ''}
      </article>

      <details class="inspector" open>
        <summary>Inspector</summary>
        <div class="inspector-content">
          <div class="inspector-tabs" role="tablist" aria-label="Inspector sections">
            <button type="button" class="inspector-tab active" role="tab" aria-selected="true" data-tab-target="rewrite">AI Rewrite</button>
            <button type="button" class="inspector-tab" role="tab" aria-selected="false" data-tab-target="beats">Beats (${beats.length})</button>
            <button type="button" class="inspector-tab" id="facts-tab-btn" role="tab" aria-selected="false" data-tab-target="facts">Facts (<span id="facts-count-num">${facts.length}</span>)</button>
            <button type="button" class="inspector-tab" role="tab" aria-selected="false" data-tab-target="diff">Diff</button>
          </div>

          <div data-tab-pane="rewrite">
            <div class="eyebrow">EXACT-SPAN REWRITE</div>
            <form method="post" action="/p/${pid}/manuscript/rewrite">
              ${csrfInput(ctx.csrf)}
              <input type="hidden" name="chapter_id" value="${chapter.id}">
              <input type="hidden" name="base_version" value="${draft.version}">
              <input type="hidden" name="base_hash" value="${draft.content_hash}">
              <input type="hidden" id="span-start-cp" name="start_cp" value="">
              <input type="hidden" id="span-end-cp" name="end_cp" value="">
              <div class="mini" style="margin-bottom:6px">Selected passage:</div>
              <div id="span-selected-preview" class="code" style="padding:8px;margin-bottom:10px">None selected</div>
              <label for="span-instruction">AI direction (optional)</label>
              <input id="span-instruction" placeholder="e.g. tighten dialogue, raise tension" style="width:100%;margin-bottom:8px;font-size:12px" ${canEdit ? '' : raw('disabled')}>
              <button type="button" id="span-ai-btn" class="small" style="margin-bottom:10px" data-ai-url="/p/${pid}/manuscript/suggest-span" data-chapter-id="${chapter.id}" data-csrf="${ctx.csrf}" disabled>Ask AI to propose revision</button>
              <div id="span-ai-status" class="mini" style="margin-bottom:8px"></div>
              <label for="span-candidate">Replacement text</label>
              <textarea id="span-candidate" name="candidate" rows="3" placeholder="Highlight text in the editor first" ${canEdit ? '' : raw('readonly')}></textarea>
              <button type="submit" id="span-submit-btn" class="small primary" style="margin-top:8px" disabled>Apply exact-span rewrite</button>
            </form>
          </div>

          <div data-tab-pane="beats" hidden>
            <div class="eyebrow">ORDERED BEATS FOR CH ${chapter.story_position}</div>
            ${beats.length ? beats.map(b => html`<div class="thread">
              <div class="thread-title"><strong>${b.seq}. ${b.title}</strong><span class="num">${b.target_tension}/10</span></div>
              ${b.detail ? html`<p>${b.detail}</p>` : ''}
            </div>`) : html`<p class="mini">No beats planned yet. <a href="/p/${pid}/architect?chapter=${chapter.id}" style="text-decoration:underline">Open Chapter Plan →</a></p>`}
          </div>

          <div data-tab-pane="facts" hidden>
            <div class="eyebrow">ACTIVE FACTS AT CH ${chapter.story_position}</div>
            <div id="inspector-facts-list">
              ${facts.length ? facts.map(f => html`<div class="kv">
                <span><a href="/p/${pid}/entity/${f.subject_id}">${f.subject_name}</a> · ${f.predicate}</span>
                <span class="actions" style="gap:6px">
                  ${tag(f.object_value, f.object_value === 'destroyed' || f.object_value === 'dead' ? 'warn' : 'good')}
                  ${canEdit && !f.event_id ? html`<button type="button" class="fact-remove-btn" data-remove-fact="${f.id}" title="Remove fact" aria-label="Remove fact">×</button>` : ''}
                </span>
              </div>`)
              : html`<p class="mini" id="empty-facts-hint">No facts locked for Chapter ${chapter.story_position} yet. Click <strong>+ Track</strong> in the Chapter Radar above or add one directly below:</p>`}
            </div>
            ${canEdit ? html`<form method="post" action="/p/${pid}/manuscript/quick-fact" class="quick-fact-form" id="inspector-quick-fact-form">
              ${csrfInput(ctx.csrf)}
              <input type="hidden" name="chapter_id" value="${chapter.id}">
              <input type="hidden" name="valid_from" value="${chapter.story_position}">
              <div class="eyebrow" style="margin:14px 0 8px">ADD FACT OR ENTITY AT CH ${chapter.story_position}</div>
              <datalist id="world-entity-names">
                ${entities.map(e => html`<option value="${e.canonical_name}"></option>`)}
              </datalist>
              <div class="field"><label for="qf-name">Name (character, item, object, or place)</label><input id="qf-name" name="name" list="world-entity-names" required placeholder="e.g. Elias Thorne, Velvet Satchel"></div>
              <div class="form-grid" style="gap:8px;margin-top:8px">
                <div class="field"><label for="qf-kind">Category</label><select id="qf-kind" name="kind"><option value="Character">Character</option><option value="Item">Item</option><option value="Object">Object</option><option value="Place">Place</option></select></div>
                <div class="field"><label for="qf-pred">Attribute</label><select id="qf-pred" name="predicate"><option value="liveness">liveness</option><option value="cultivation_realm">cultivation_realm</option><option value="level_class">level_class</option><option value="allegiance">allegiance</option><option value="relationship">relationship</option><option value="status">status</option><option value="location">location</option><option value="owner">owner</option><option value="role">role</option></select></div>
              </div>
              <div class="field" style="margin-top:8px"><label for="qf-val">State / Value (from Ch ${chapter.story_position})</label><input id="qf-val" name="object_value" required placeholder="e.g. alive, intact, destroyed, Study"></div>
              <button type="submit" class="small primary" style="width:100%;margin-top:10px">+ Save Fact to World</button>
            </form>` : ''}
          </div>

          <div data-tab-pane="diff" hidden>
            <div class="eyebrow">DRAFT v${draft.version} VS PREVIOUS</div>
            ${diffTokens.length ? html`<div class="diff-box">${diffTokens.map(seg => seg.type === 'add' ? html`<span class="diff-ins">${seg.text}</span>` : seg.type === 'del' ? html`<span class="diff-del">${seg.text}</span>` : seg.text)}</div>`
            : html`<p class="mini">No prior draft version to compare yet.</p>`}
            <div class="eyebrow" style="margin-top:16px">RECENT VERSIONS</div>
            ${history.map(h => html`<div class="kv">
              <span>v${h.version} · ${h.note || 'Edit'}</span>
              <span class="actions" style="gap:6px">
                <span class="num">${h.content_hash.slice(7, 13)}</span>
                ${canEdit && h.version !== draft.version ? html`<form method="post" action="/p/${pid}/manuscript/restore-version" style="margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="chapter_id" value="${chapter.id}"><input type="hidden" name="target_version" value="${h.version}"><button type="submit" class="small" style="padding:2px 7px;min-height:22px;font-size:10.5px">Restore</button></form>` : ''}
              </span>
            </div>`)}
          </div>
        </div>
      </details>
    </div>

    <div class="slide-drawer" id="drawer-chapter-manage" hidden role="dialog" aria-modal="true" aria-label="Manage or reset chapter">
      <section class="drawer-panel">
        <div class="modal-head">
          <h2>Manage Chapter ${chapter.story_position}</h2>
          <button type="button" data-close-drawer aria-label="Close">×</button>
        </div>
        <p class="muted" style="font-size:13px">${chapter.title} · Draft v${draft.version}</p>
        <div class="panel" style="margin-top:14px">
          <div class="eyebrow">CLEAR CHAPTER DRAFT</div>
          <p style="font-size:13px;color:var(--ink-soft)">Restart this chapter from a fresh blank draft so you can rewrite or re-generate it.</p>
          <form method="post" action="/p/${pid}/chapters/${chapter.id}/reset">
            ${csrfInput(ctx.csrf)}
            <input type="hidden" name="return_to" value="/p/${pid}/manuscript?chapter=${chapter.id}">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ink-deep);margin:10px 0">
              <input type="checkbox" name="clear_beats" value="1">
              <span>Also clear planned scene beats for Chapter ${chapter.story_position}</span>
            </label>
            <div class="actions" style="margin-top:12px">
              <button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Clear Chapter Draft</button>
            </div>
          </form>
        </div>
        <div class="panel" style="margin-top:16px">
          <div class="eyebrow" style="color:var(--stamp-bronze)">DELETE CHAPTER</div>
          ${chapters.length <= 1
            ? html`<p class="mini">This is the only chapter in your workspace. To start over from Chapter 1, restart the story instead.</p>`
            : html`<form method="post" action="/p/${pid}/chapters/${chapter.id}/delete">
                ${csrfInput(ctx.csrf)}
                <p style="font-size:13px;color:var(--ink-soft)">Permanently remove Chapter ${chapter.story_position} ("${chapter.title}") and its drafts.</p>
                <div class="actions" style="margin-top:12px">
                  <button type="submit" class="danger" ${canEdit ? '' : raw('disabled')}>Delete Chapter ${chapter.story_position}</button>
                </div>
              </form>`}
        </div>
        ${ctx.role === 'Owner' ? html`<div class="panel" style="margin-top:16px">
          <div class="eyebrow">ENTIRE STORY</div>
          <button type="button" style="width:100%" data-open-drawer="drawer-story-reset">Restart or Delete Entire Story…</button>
        </div>` : ''}
      </section>
    </div>`;

  return renderPage({
    ...ctx, title: 'Write', group: 'Studio', routeId: 'manuscript', showJourney: true,
    heading: chapter.title, intro: `Chapter ${chapter.story_position} · Auto-versioned draft. Nothing becomes canon until you check and approve it.`,
    actions: latestReport ? html`<a href="/p/${pid}/validation?report=${latestReport.id}" class="button-link">Last check: ${latestReport.overall_status} →</a>` : '',
    body
  });
}

function arcsPage(ctx, { arcs }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const body = html`
    <div class="split">
      <section class="panel">
        <div class="section-head"><h2 style="margin:0">Active Story Arcs</h2><a href="/p/${pid}/rules" class="mini">Inspect rules →</a></div>
        ${table(['Arc', 'Introduced', 'Unlock ch', 'Status', 'Forbidden premature phrases', 'Actions'],
          arcs.map(a => [
            html`<strong>${a.title}</strong>`,
            `Ch ${a.introduced_at}`,
            `Ch ${a.payoff_unlock_at}`,
            tag(a.status === 'gate_closed' ? 'Gate closed' : 'Unlocked', a.status === 'gate_closed' ? 'cobalt' : 'good'),
            a.forbidden_terms || '—',
            html`<div class="actions">
              <form method="post" action="/p/${pid}/arcs/${a.id}/toggle" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small" ${canEdit ? '' : raw('disabled')}>${a.status === 'gate_closed' ? 'Unlock' : 'Lock'}</button></form>
              <form method="post" action="/p/${pid}/arcs/${a.id}/delete" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small danger" ${canEdit ? '' : raw('disabled')}>Remove</button></form>
            </div>`
          ]))}
      </section>
      ${panel('ADD STORY ARC', html`<form method="post" action="/p/${pid}/arcs/create">
        ${csrfInput(ctx.csrf)}
        ${aiSparkBar({ scope: 'arc', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, placeholder: 'Optional mystery or subplot…', buttonLabel: 'Suggest arc', compact: true, disabled: !canEdit })}
        <div class="field" style="margin-top:12px"><label for="a-title">Arc title</label><input id="a-title" name="title" required placeholder="e.g. The Missing Heir"></div>
        <div class="form-grid" style="margin-top:10px">
          <div class="field"><label for="a-intro">Introduced at ch</label><input id="a-intro" name="introduced_at" type="number" min="1" value="1"></div>
          <div class="field"><label for="a-unlock">Payoff unlock ch</label><input id="a-unlock" name="payoff_unlock_at" type="number" min="1" value="5"></div>
        </div>
        <div class="field" style="margin-top:10px"><label for="a-terms">Forbidden premature phrases (comma-separated)</label><input id="a-terms" name="forbidden_terms" placeholder="e.g. revealed the heir, crowned the heir"></div>
        <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>+ Add Story Arc</button></div>
      </form>`)}
    </div>`;
  return renderPage({
    ...ctx, title: 'Story Arcs', group: 'Engine & Admin', routeId: 'arcs',
    heading: 'Story Arcs & Payoff Gates', intro: 'Prevent drafts from resolving plot threads before their intended chapter.',
    body
  });
}

function lorePage(ctx, { entities, aliases, facts, currentChapterPos }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const kinds = ['ALL', 'Character', 'Item', 'Object', 'Place', 'Faction'];

  const cards = entities.map(e => {
    const ef = facts.filter(f => f.subject_id === e.id);
    const ea = aliases.filter(a => a.entity_id === e.id).map(a => a.ambiguous ? `${a.alias} (ambiguous)` : a.alias).join(', ');
    return html`<article class="entity-card" data-entity-kind="${e.kind}">
      <div>
        <div class="entity-card-head">
          <span class="stamp">${e.kind}</span>
          <span class="num">${e.id.slice(0, 10)}</span>
        </div>
        <h3><a href="/p/${pid}/entity/${e.id}">${e.canonical_name}</a></h3>
        <p class="muted" style="font-size:12.5px;margin:0 0 8px">${e.summary || 'No description yet.'}</p>
        ${ea ? html`<div class="mini">Aliases: ${ea}</div>` : ''}
      </div>
      <div>
        <div class="entity-fact-pills" style="margin-bottom:10px">
          ${ef.length ? ef.map(f => html`<span class="stamp ${['destroyed', 'dead'].includes(f.object_value.toLowerCase()) ? 'doubt' : 'canon'}">${f.predicate}: ${f.object_value}</span>`)
          : html`<span class="mini">No active facts at Ch ${currentChapterPos}</span>`}
        </div>
        <div class="row" style="gap:8px">
          <a href="/p/${pid}/entity/${e.id}" class="mini" style="text-decoration:underline">Inspect &amp; edit facts →</a>
          ${canEdit ? html`<form method="post" action="/p/${pid}/entity/${e.id}/delete" style="margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="return_to" value="/p/${pid}/lore"><button type="submit" class="small danger" style="padding:2px 8px;min-height:24px;font-size:11px">Remove</button></form>` : ''}
        </div>
      </div>
    </article>`;
  });

  const body = html`
    <div class="filter-chips" role="group" aria-label="Filter world entities by kind">
      ${kinds.map((k, i) => {
        const count = k === 'ALL' ? entities.length : entities.filter(e => e.kind === k).length;
        return html`<button type="button" class="chip ${i === 0 ? 'active' : ''}" data-filter-kind="${k}">${k === 'ALL' ? `All (${count})` : count > 0 ? `${k} (${count})` : k}</button>`;
      })}
    </div>

    ${entities.length ? html`<div class="entity-grid">${cards}</div>` : html`
      <section class="empty-card">
        <div class="empty-icon">W</div>
        <h2>Your World Bible is empty</h2>
        <p>Add characters, key items, or places along with their starting state so AI drafts and continuity rules enforce them automatically.</p>
        <button type="button" class="primary" data-open-drawer="drawer-add-entity" ${canEdit ? '' : raw('disabled')}>+ Quick Add Entity &amp; Fact</button>
      </section>`}

    <div class="slide-drawer" id="drawer-add-entity" hidden role="dialog" aria-modal="true" aria-label="Add world entity">
      <section class="drawer-panel">
        <div class="modal-head">
          <h2>Add Entity &amp; Initial Fact</h2>
          <button type="button" data-close-drawer aria-label="Close">×</button>
        </div>
        <form method="post" action="/p/${pid}/lore/create">
          ${csrfInput(ctx.csrf)}
          ${aiSparkBar({ scope: 'entity', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, placeholder: 'Optional role, relic, or place vibe…', buttonLabel: 'Generate idea', compact: true, disabled: !canEdit })}
          ${canEdit ? html`<div class="spark-preset-chips" style="margin-top:8px">
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="xianxia sect elder & peak master" data-spark-kind="Character">Sect Elder</button>
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="xuanhuan spirit artifact or flying sword" data-spark-kind="Item">Spirit Artifact</button>
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="immortal cultivation sect or sword pavilion" data-spark-kind="Faction">Immortal Sect</button>
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="litrpg dungeon boss or guild commander" data-spark-kind="Character">Guild / Boss</button>
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="cursed arcane grimoire or hard-magic relic" data-spark-kind="Item">Arcane Relic</button>
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="deep-space frigate or orbital station" data-spark-kind="Place">Starship / Station</button>
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="slow-burn rival love interest with hidden motive" data-spark-kind="Character">Rival / Bond</button>
            <button type="button" class="chip" data-spark-scope="entity" data-spark-preset="noir key witness with a cracked alibi" data-spark-kind="Character">Key Witness</button>
          </div>` : ''}
          <div class="field" style="margin-top:12px"><label for="ent-name">Canonical name</label><input id="ent-name" name="canonical_name" required placeholder="e.g. Captain Elena"></div>
          <div class="field" style="margin-top:12px"><label for="ent-kind">Kind</label><select id="ent-kind" name="kind"><option>Character</option><option>Item</option><option>Object</option><option>Place</option><option>Faction</option></select></div>
          <div class="field" style="margin-top:12px"><label for="ent-summary">Description</label><input id="ent-summary" name="summary" placeholder="Role or key trait"></div>
          <div class="field" style="margin-top:12px"><label for="ent-alias">Alias (optional)</label><input id="ent-alias" name="alias" placeholder="e.g. Elena"></div>
          <div class="rule"></div>
          <div class="eyebrow">OPTIONAL INITIAL TIMELINE FACT</div>
          <div class="form-grid">
            <div class="field"><label for="f-pred">Predicate</label><select id="f-pred" name="fact_predicate"><option value="">(None yet)</option><option value="liveness">liveness</option><option value="cultivation_realm">cultivation_realm</option><option value="level_class">level_class</option><option value="allegiance">allegiance</option><option value="relationship">relationship</option><option value="status">status</option><option value="location">location</option><option value="owner">owner</option></select></div>
            <div class="field"><label for="f-val">Value</label><input id="f-val" name="fact_value" placeholder="e.g. alive, intact, destroyed"></div>
          </div>
          <div class="field" style="margin-top:10px"><label for="f-from">Valid from Chapter</label><input id="f-from" name="fact_valid_from" type="number" min="1" value="1"></div>
          <div class="actions" style="margin-top:20px">
            <button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Save Entity</button>
            <button type="button" data-close-drawer>Cancel</button>
          </div>
        </form>
      </section>
    </div>`;

  return renderPage({
    ...ctx, title: 'World Bible', group: 'Studio', routeId: 'lore',
    heading: 'World Bible', intro: `Active facts shown at Chapter ${currentChapterPos}. Click any card to view or amend its full timeline.`,
    actions: html`<button type="button" class="primary" data-open-drawer="drawer-add-entity" ${canEdit ? '' : raw('disabled')}>+ Quick Add Entity &amp; Fact</button><a href="/p/${pid}/graph" class="button-link">Timeline →</a>`,
    body
  });
}

function entityPage(ctx, { entity, aliases, history }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const canAmend = ['Owner', 'Editor', 'Reviewer'].includes(ctx.role);
  const body = html`<div class="split">
    <article class="panel">
      <div class="eyebrow">${entity.kind.toUpperCase()} · ${entity.id}</div>
      <h2>${entity.canonical_name}</h2>
      <p class="muted">${entity.summary || 'No description provided.'}</p>
      ${kv('Aliases', aliases.map(a => a.ambiguous ? `${a.alias} [ambiguous]` : a.alias).join(', ') || 'None')}
      <h3 style="margin-top:24px">Bitemporal Fact History</h3>
      ${table(['Predicate', 'Value', 'Valid Chapters [V]', 'Recorded Rev [S]', 'Source', 'Action'],
        history.map(h => [
          h.predicate,
          tag(h.object_value, h.object_value === 'destroyed' || h.object_value === 'dead' ? 'warn' : 'good'),
          `Ch ${h.valid_from} → ${h.valid_to ?? '∞'}`,
          `Rev ${fmtInt(h.recorded_from)} → ${h.recorded_to ? fmtInt(h.recorded_to) : 'head'}`,
          h.source_locator || '—',
          !h.event_id && canEdit
            ? html`<form method="post" action="/p/${pid}/facts/${h.id}/delete" style="margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="return_to" value="/p/${pid}/entity/${entity.id}"><button type="submit" class="small danger">Remove</button></form>`
            : tag('Canon locked', 'neutral')
        ]))}
    </article>
    <aside class="stack">
      ${panel('ADD TIMELINE FACT', html`<form method="post" action="/p/${pid}/facts/create">
        ${csrfInput(ctx.csrf)}
        <input type="hidden" name="subject_id" value="${entity.id}">
        <div class="field"><label for="f-pred">Predicate</label><select id="f-pred" name="predicate"><option value="status">status (intact / destroyed)</option><option value="liveness">liveness (alive / dead)</option><option value="cultivation_realm">cultivation_realm (Qi / Foundation / Core / Nascent)</option><option value="level_class">level_class (Level / Class / Rank)</option><option value="allegiance">allegiance (Sect / House / Guild / Crew)</option><option value="relationship">relationship (Allies / Rivals / Bonded)</option><option value="owner">owner</option><option value="location">location</option></select></div>
        <div class="field" style="margin-top:10px"><label for="f-val">Value</label><input id="f-val" name="object_value" required placeholder="e.g. intact, destroyed, alive, dead"></div>
        <div class="form-grid" style="margin-top:10px">
          <div class="field"><label for="f-vf">Valid from Ch</label><input id="f-vf" name="valid_from" type="number" min="1" value="1"></div>
          <div class="field"><label for="f-vt">Valid until Ch (blank = ∞)</label><input id="f-vt" name="valid_to" type="number" min="1" placeholder="optional"></div>
        </div>
        <div class="field" style="margin-top:10px"><label for="f-loc">Source note</label><input id="f-loc" name="source_locator" placeholder="e.g. Chapter 2, scene 1"></div>
        <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>+ Add Fact</button></div>
      </form>`)}
      ${panel('PROPOSE RETROACTIVE AMENDMENT', html`<form method="post" action="/p/${pid}/amendments">
        ${csrfInput(ctx.csrf)}
        <input type="hidden" name="subject_id" value="${entity.id}">
        <div class="field"><label for="am-pred">Predicate</label><select id="am-pred" name="predicate"><option value="status">status</option><option value="liveness">liveness</option><option value="owner">owner</option><option value="location">location</option></select></div>
        <div class="field" style="margin-top:10px"><label for="am-val">Superseding value</label><input id="am-val" name="object_value" required placeholder="New canonical value"></div>
        <div class="field" style="margin-top:10px"><label for="am-vf">Effective from chapter (V)</label><input id="am-vf" name="valid_from" type="number" value="1" min="1"></div>
        <div class="field" style="margin-top:10px"><label for="am-reason">Reason for amendment</label><textarea id="am-reason" name="reason" rows="2" required placeholder="Why should prior canon be superseded?"></textarea></div>
        <div class="actions" style="margin-top:14px"><button type="submit" class="danger" ${canAmend ? '' : raw('disabled')}>Stage Amendment</button></div>
      </form>`)}
    </aside>
  </div>`;

  return renderPage({
    ...ctx, title: entity.canonical_name, group: 'Characters & Lore', routeId: 'lore',
    heading: entity.canonical_name, intro: 'Add timeline facts or propose audited canon amendments.',
    actions: html`${canEdit ? html`<form method="post" action="/p/${pid}/entity/${entity.id}/delete" style="margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="return_to" value="/p/${pid}/lore"><button type="submit" class="danger">Remove Entity</button></form>` : ''}<a href="/p/${pid}/lore" class="button-link">← World Bible</a><a href="/p/${pid}/graph" class="button-link">Timeline →</a>`,
    body
  });
}

function graphPage(ctx, { validAt, recordedAt, facts, headRev, entities, chapters = [] }) {
  const pid = ctx.project.id;
  // Build a real dynamic SVG from the project's actual entities & facts at (V, S)
  const visible = entities.slice(0, 6);
  const svgNodes = visible.map((e, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 30 + col * 230;
    const y = 32 + row * 105;
    const eFacts = facts.filter(f => f.subject_id === e.id);
    const bad = eFacts.some(f => ['destroyed', 'dead'].includes(f.object_value.toLowerCase()));
    const summary = eFacts.map(f => `${f.predicate}: ${f.object_value}`).join(' · ') || 'No active facts';
    return `<rect class="${bad ? 'node-danger' : 'node'}" x="${x}" y="${y}" width="204" height="72" rx="6"/>
      <text x="${x + 12}" y="${y + 24}" style="fill:var(--ink-deep);font-weight:600">${e.canonical_name.slice(0, 22).replace(/[<>&]/g, '')}</text>
      <text x="${x + 12}" y="${y + 42}">${e.kind.toUpperCase()} · ${e.id.slice(0, 12)}</text>
      <text x="${x + 12}" y="${y + 58}" style="fill:${bad ? 'var(--stamp-bronze)' : 'var(--stamp-sage)'}">${summary.slice(0, 28).replace(/[<>&]/g, '')}</text>`;
  }).join('');
  const svgHeight = visible.length > 3 ? 250 : 145;
  const dynamicSvg = visible.length ? raw(`<svg class="chart" viewBox="0 0 720 ${svgHeight}" role="img" aria-label="Active entity states at chapter ${validAt}, revision ${recordedAt}">
    <rect width="720" height="${svgHeight}" fill="var(--vellum)" stroke="var(--line)" rx="6"/>
    ${svgNodes}
    <text x="18" y="${svgHeight - 12}">SNAPSHOT: VALID TIME V = CHAPTER ${validAt} · RECORDED REV S = ${recordedAt}</text>
  </svg>`) : '';

  const body = html`<div class="split">
    <section class="panel">
      <div class="section-head"><div><span class="eyebrow">BITEMPORAL QUERY</span><h2 style="margin:0">Chapter ${validAt} · Rev ${fmtInt(recordedAt)}</h2></div>${tag(`${facts.length} active fact(s)`, 'neutral')}</div>
      <form method="get" action="/p/${pid}/graph" class="form-grid" style="margin-bottom:20px">
        <div class="field"><label for="v-in">Story chapter (Valid Time V)</label><input id="v-in" name="v" type="number" min="1" max="500" value="${validAt}"></div>
        <div class="field"><label for="s-in">Canon revision (Snapshot S, head=${headRev})</label><input id="s-in" name="s" type="number" min="1" max="${headRev}" value="${recordedAt}"></div>
        <div class="actions"><button type="submit" class="primary">Query Timeline</button></div>
      </form>
      ${dynamicSvg || html`<div class="empty-card" style="padding:28px"><h3>No entities registered yet</h3><p>Add characters, items, or places in Characters &amp; Lore to visualize their timeline state here.</p><a href="/p/${pid}/lore" class="button-link primary-link">Go to Characters &amp; Lore →</a></div>`}
      <h3 style="margin-top:20px">Facts Active at (V=${validAt}, S=${fmtInt(recordedAt)})</h3>
      ${table(['Entity', 'Predicate', 'Value', 'Valid [V]', 'Recorded [S]', 'Source'],
        facts.map(f => [html`<a href="/p/${pid}/entity/${f.subject_id}">${f.subject_name}</a>`, f.predicate, tag(f.object_value, ['destroyed', 'dead'].includes(f.object_value.toLowerCase()) ? 'warn' : 'good'), `${f.valid_from}..${f.valid_to ?? '∞'}`, `${f.recorded_from}..${f.recorded_to ?? 'head'}`, f.source_locator]))}
    </section>
    <aside class="stack">
      ${panel('CHAPTER JUMP', chapters.length ? html`<div class="filter-chips" style="margin:0">${chapters.map(c => html`<a href="/p/${pid}/graph?v=${c.story_position}&s=${recordedAt}" class="chip button-link ${c.story_position === validAt ? 'active' : ''}">Ch ${c.story_position}</a>`)}</div>` : html`<p class="mini">No chapters yet.</p>`)}
      ${panel('HOW TIMELINE QUERIES WORK', html`<p style="font-size:13.5px"><strong>Valid Time (V)</strong> shows what is true at a given chapter number. <strong>Recorded Revision (S)</strong> shows what the canon ledger knew at an earlier revision.</p><p class="muted" style="margin:0;font-size:13px">Change V to inspect flashbacks or future chapters without altering your canon.</p><div class="actions" style="margin-top:12px"><a href="/p/${pid}/lore" class="button-link">Manage World Bible →</a></div>`)}
    </aside>
  </div>`;

  return renderPage({
    ...ctx, title: 'Timeline', group: 'Studio', routeId: 'graph',
    heading: 'Story Timeline', intro: 'Query active world facts at any chapter number and canonical snapshot.',
    body
  });
}

function sourcesPage(ctx, { sources }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const body = html`
    <div class="panel">${table(['Source / ID', 'Kind', 'Locator', 'Trust', 'Excerpt', 'Action'],
      sources.map(s => [
        html`<strong>${s.title}</strong><br><span class="num">${s.id}</span>`,
        s.kind,
        s.locator,
        tag(s.trust_status, s.trust_status === 'unreliable' ? 'warn' : 'good'),
        s.excerpt,
        html`<form method="post" action="/p/${pid}/sources/${s.id}/delete" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small danger" ${canEdit ? '' : raw('disabled')}>Remove</button></form>`
      ]))}</div>
    <section class="panel" style="margin-top:22px">
      <div class="section-label">REGISTER SOURCE SPAN</div>
      <form method="post" action="/p/${pid}/sources/create">
        ${csrfInput(ctx.csrf)}
        <div class="form-grid">
          <div class="field"><label for="src-title">Title</label><input id="src-title" name="title" required placeholder="e.g. Chapter 1 Lore Note"></div>
          <div class="field"><label for="src-kind">Kind</label><input id="src-kind" name="kind" value="Reference note"></div>
          <div class="field"><label for="src-loc">Locator</label><input id="src-loc" name="locator" required placeholder="e.g. Section 1, ¶2"></div>
          <div class="field"><label for="src-trust">Trust treatment</label><select id="src-trust" name="trust_status"><option value="author_confirmed">Author-confirmed</option><option value="canonical">Canonical</option><option value="unreliable">Unreliable testimony</option><option value="external_review">Needs external review</option></select></div>
        </div>
        <div class="field" style="margin-top:14px"><label for="src-excerpt">Source excerpt</label><textarea id="src-excerpt" name="excerpt" required></textarea></div>
        <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Save &amp; Index in Search</button></div>
      </form>
    </section>`;
  return renderPage({
    ...ctx, title: 'Sources', group: 'Engine & Admin', routeId: 'sources',
    heading: 'Source Archive', intro: 'Reference excerpts hashed, isolated as untrusted data, and indexed in SQLite FTS5.',
    body
  });
}

function retrievalPage(ctx, { query, results, entities = [] }) {
  const pid = ctx.project.id;
  const body = html`<div class="split">
    <section class="panel">
      <form method="get" action="/p/${pid}/retrieval" class="row" style="margin-bottom:14px">
        <div class="grow"><label for="q">Search committed chapters &amp; sources (Rev ≤ ${fmtInt(ctx.project.canonical_revision)})</label><input id="q" name="q" value="${query}" style="width:100%" placeholder="Enter keywords to search…"></div>
        <button type="submit" class="primary" style="align-self:flex-end">Search</button>
        ${query ? html`<a href="/p/${pid}/retrieval" class="button-link" style="align-self:flex-end">Clear</a>` : ''}
      </form>
      ${entities.length ? html`<div class="filter-chips" style="margin-bottom:16px">${entities.map(e => html`<a href="/p/${pid}/retrieval?q=${encodeURIComponent(e.canonical_name)}" class="chip button-link ${query === e.canonical_name ? 'active' : ''}">${e.canonical_name}</a>`)}</div>` : ''}
      ${results.length ? results.map(r => html`<div class="thread">
        <div class="thread-title"><span class="num">${r.doc_type.toUpperCase()} · REV ${r.recorded_revision}</span><span class="mini">${r.locator}</span></div>
        <p style="font:16px/1.55 Georgia,serif;color:var(--ink-deep)">${r.snippet}</p>
        <span class="mini">${r.title}</span>
      </div>`) : html`<p class="muted">No matching documents yet. Lock a chapter into Canon and sync search, or add a source in Sources.</p>`}
    </section>
    <aside class="stack">
      ${panel('SNAPSHOT-BOUNDED SEARCH', html`<p style="font-size:13.5px">Search only returns committed chapters and registered sources visible at or before canonical revision ${fmtInt(ctx.project.canonical_revision)}.</p><div class="actions" style="margin-top:12px"><a href="/p/${pid}/sources" class="button-link">Manage Sources</a><a href="/p/${pid}/context" class="button-link primary-link">AI Context Packet →</a></div>`)}
    </aside>
  </div>`;
  return renderPage({
    ...ctx, title: 'Search', group: 'Engine & Admin', routeId: 'retrieval', showJourney: true,
    heading: 'Search', intro: 'Full-text retrieval scoped to your workspace and canonical revision.',
    body
  });
}

function contextPage(ctx, { packet }) {
  const pid = ctx.project.id;
  const pct = Math.min(100, Math.round((packet.budget.totalUsed / packet.budget.totalLimit) * 100));
  const body = html`<div class="split">
    <section class="panel">
      <div class="section-head"><h2>Packet for ${packet.chapter ? `Ch ${packet.chapter.story_position}: ${packet.chapter.title}` : 'Workspace'}</h2>${tag(`Rev ${fmtInt(packet.S)}`, 'good')}</div>
      ${kv('Manifest hash', html`<code>${packet.manifestHash}</code>`)}
      ${table(['Segment', 'Trust boundary', 'Est. tokens'], packet.segments.map(s => [s.name, tag(s.trust, s.trust === 'untrusted' ? 'warn' : 'good'), fmtInt(s.tokens)]))}
      <div class="workflow-callout" style="margin-top:20px">
        <strong>Token budget</strong>
        <p>${fmtInt(packet.budget.inputTokens)} input + ${fmtInt(packet.budget.outputReserve)} output reserve + ${fmtInt(packet.budget.safetyMargin)} margin = <strong>${fmtInt(packet.budget.totalUsed)} / ${fmtInt(packet.budget.totalLimit)} tokens</strong>.</p>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>
    </section>
    ${panel('TRUST BOUNDARY', html`
      <p>System rules and canonical facts are separated from untrusted prose and source excerpts (marked <code>executable: false</code>).</p>
      <pre class="code">${JSON.stringify({
        trusted_contract: {
          snapshot_revision: packet.S,
          story_position: packet.V,
          target_words: packet.chapter?.target_words > 0 ? packet.chapter.target_words : packet.blueprint.target_chapter_words,
          typography: `${packet.blueprint.font_style || 'literary'} / ${packet.blueprint.sheet_style || 'vellum'}`,
          active_rules: packet.rules.length,
          active_facts: packet.facts.length
        },
        untrusted_sources: packet.retrieved.slice(0, 3).map(r => ({ id: r.doc_id, locator: r.locator, executable: false }))
      }, null, 2)}</pre>
      <div class="actions" style="margin-top:16px"><a href="/p/${pid}/console" class="button-link primary-link">Open AI Draft →</a></div>`)}
  </div>`;
  return renderPage({
    ...ctx, title: 'AI Context Packet', group: 'Engine & Admin', routeId: 'context', showJourney: true,
    heading: 'AI Context Packet', intro: 'Live snapshot of the facts, rules, and retrieved spans compiled for AI drafting.',
    body
  });
}

module.exports = { authPage, shelfPage, setupPage, folioPage, manuscriptPage, arcsPage, lorePage, entityPage, graphPage, sourcesPage, retrievalPage, contextPage };
