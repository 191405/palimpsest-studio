'use strict';
const { html, raw } = require('../html');
const { fmtInt } = require('../util');
const { renderPage, kv, table, csrfInput } = require('./layout');

function computeWalkthroughProgress(db, userId) {
  const projects = db.prepare(`
    SELECT p.* FROM projects p JOIN memberships m ON m.project_id = p.id
    WHERE m.user_id = ? ORDER BY p.created_at ASC
  `).all(userId);
  const active = projects[0] || null;
  const pid = active ? active.id : null;

  const hasProject = projects.length > 0;
  const draftWritten = pid ? db.prepare("SELECT COUNT(*) AS n FROM draft_versions WHERE project_id = ? AND length(trim(content)) > 0").get(pid).n > 0 : false;
  const hasEntityFact = pid ? (db.prepare('SELECT COUNT(*) AS n FROM fact_history WHERE project_id = ?').get(pid).n > 0) : false;
  const hasReport = pid ? (db.prepare('SELECT COUNT(*) AS n FROM validation_reports WHERE project_id = ?').get(pid).n > 0) : false;
  const hasCommit = pid ? (active.canonical_revision > 1) : false;
  const pendingOutbox = pid ? db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE project_id = ? AND status = 'pending'").get(pid).n : 0;
  const syncedCommit = hasCommit && pendingOutbox === 0;

  const pLink = sub => (pid ? `/p/${pid}/${sub}` : '/setup');

  const steps = [
    {
      roman: 'I',
      id: 'create-project',
      title: 'Create your first workspace',
      done: hasProject,
      summary: 'Initialize a clean Narrative or Curriculum project with its own isolated database history and continuity rules.',
      detail: 'Creating a project writes Canonical Revision 1 to the append-only event ledger and sets up independent search and timeline views.',
      ctaLabel: hasProject ? 'Open Overview →' : 'Create Project →',
      ctaHref: hasProject ? pLink('folio') : '/setup'
    },
    {
      roman: 'II',
      id: 'register-fact',
      title: 'Register a character or item & add a timeline fact',
      done: hasEntityFact,
      summary: 'Open World, create an entity (such as a character or key item), then add a fact like status = destroyed or liveness = dead starting at a chapter.',
      detail: 'Once a fact is registered in the bitemporal store, both the continuity engine and cloud AI assistant enforce it automatically.',
      ctaLabel: 'Open World Bible →',
      ctaHref: pLink('lore')
    },
    {
      roman: 'III',
      id: 'write-or-draft',
      title: 'Write a chapter or generate an AI draft',
      done: draftWritten,
      summary: 'Open Write to draft manually, or open AI Draft to generate a chapter from your Blueprint, Beat Sheet, and active world rules.',
      detail: 'Every save or AI run produces a versioned, SHA-256-hashed draft without touching official canon.',
      ctaLabel: 'Open Write Studio →',
      ctaHref: pLink('manuscript'),
      secondaryLabel: 'Or use AI Draft',
      secondaryHref: pLink('console')
    },
    {
      roman: 'IV',
      id: 'validate-draft',
      title: 'Run a real continuity check',
      done: hasReport,
      summary: 'Click "Check Continuity" in Write to run all enabled rules against your actual prose.',
      detail: 'You receive an immutable Validation Report bound to your exact draft hash. Try writing a contradiction against your fact from Step II to see a BLOCKING FAIL.',
      ctaLabel: 'View Validation Reports →',
      ctaHref: pLink('validation')
    },
    {
      roman: 'V',
      id: 'approve-commit',
      title: 'Approve in Review and lock into Canon',
      done: hasCommit,
      summary: 'Stage a passing draft in Review, approve it as Owner or Reviewer, and lock it into permanent Canon.',
      detail: 'Canon commits use optimistic revision checks and idempotency keys in a single atomic SQLite transaction.',
      ctaLabel: 'Open Review →',
      ctaHref: pLink('doubt'),
      secondaryLabel: 'Open Canon Lock',
      secondaryHref: pLink('commit')
    },
    {
      roman: 'VI',
      id: 'sync-search',
      title: 'Sync Search & Timeline, then export',
      done: syncedCommit,
      summary: 'Click "Sync Search & Timeline" on the Canon page to flush the outbox into SQLite FTS5, then verify your prose appears in Search.',
      detail: 'Once synced, your committed text is live in full-text search and ready for TXT, Markdown, or JSON export.',
      ctaLabel: 'Open Search (FTS5) →',
      ctaHref: pLink('retrieval'),
      secondaryLabel: 'Open Exports',
      secondaryHref: pLink('publish')
    }
  ];

  const completed = steps.filter(s => s.done).length;
  const nextStep = steps.find(s => !s.done) || steps[steps.length - 1];
  return { steps, completed, total: steps.length, nextStep };
}

function walkthroughPage(ctx, progress) {
  const pct = Math.round((progress.completed / progress.total) * 100);
  const body = html`
    <section class="primer-banner">
      <div>
        <div class="eyebrow">LIVE PROGRESS · TRACKED AUTOMATICALLY</div>
        <h2>${progress.completed === progress.total ? 'Workspace fully verified end-to-end.' : `Next step: ${progress.nextStep.roman}. ${progress.nextStep.title}`}</h2>
        <p style="margin:0;color:var(--muted);font-size:13.5px">Every milestone below checks your live SQLite database and marks itself complete as you build your real workspace.</p>
        <div class="primer-meter">
          <div class="primer-meter-bar"><div class="primer-meter-fill" style="width:${pct}%"></div></div>
          <span>${progress.completed} / ${progress.total} complete (${pct}%)</span>
        </div>
      </div>
      <div class="actions" style="flex-direction:column;align-items:stretch">
        <a href="${progress.nextStep.ctaHref}" class="button-link primary-link">${progress.nextStep.ctaLabel}</a>
        <form method="post" action="/tips/reset" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small" style="width:100%">Reset all section pointers</button></form>
      </div>
    </section>

    <div class="plate-grid">
      ${progress.steps.map(st => {
    const isNext = !st.done && progress.nextStep.id === st.id;
    return html`<article class="plate ${st.done ? 'done' : isNext ? 'next' : ''}">
          <div class="plate-num">
            ${st.roman}
            <small>${st.done ? 'DONE' : isNext ? 'NEXT' : 'TODO'}</small>
          </div>
          <div>
            <div class="row" style="justify-content:flex-start;gap:10px;margin-bottom:6px">
              <h3 style="margin:0">${st.title}</h3>
              ${st.done ? html`<span class="stamp canon">Verified</span>` : isNext ? html`<span class="stamp doubt">Up next</span>` : html`<span class="stamp">Pending</span>`}
            </div>
            <p>${st.summary}</p>
            <p class="muted" style="font-size:13px">${st.detail}</p>
          </div>
          <div class="actions" style="flex-direction:column;align-items:stretch;min-width:190px">
            <a href="${st.ctaHref}" class="button-link ${isNext ? 'primary-link' : ''}">${st.ctaLabel}</a>
            ${st.secondaryHref ? html`<a href="${st.secondaryHref}" class="button-link">${st.secondaryLabel}</a>` : ''}
          </div>
        </article>`;
  })}
    </div>`;

  return renderPage({
    ...ctx,
    title: 'Walkthrough',
    group: 'Help & Guide',
    routeId: 'walkthrough',
    heading: 'Interactive Walkthrough',
    intro: 'Six live milestones to take your workspace from a blank slate to verified, searchable canon.',
    actions: html`<a href="/guide" class="button-link">System Guide →</a>`,
    body
  });
}

function guidePage(ctx, { provider, stats }) {
  const bitemporalSvg = raw(`<svg class="chart" viewBox="0 0 740 230" role="img" aria-label="Bitemporal axes diagram showing Valid Story Time V versus Recorded Canonical Revision S">
    <rect width="740" height="230" fill="var(--vellum)" stroke="var(--line)"/>
    <line x1="80" y1="185" x2="690" y2="185" stroke="var(--ink-deep)" stroke-width="1.5"/>
    <line x1="80" y1="185" x2="80" y2="25" stroke="var(--ink-deep)" stroke-width="1.5"/>
    <text x="515" y="210" style="fill:var(--ink-deep)">VALID STORY TIME (V · CHAPTERS) →</text>
    <text x="14" y="42" style="fill:var(--ink-deep)">RECORDED</text>
    <text x="14" y="57" style="fill:var(--ink-deep)">REV (S) ↑</text>
    <rect x="120" y="120" width="220" height="46" fill="var(--stamp-sage-bg)" stroke="var(--stamp-sage)"/>
    <text x="134" y="140" style="fill:var(--stamp-sage)">ENTITY STATE A (e.g. INTACT)</text>
    <text x="134" y="156">Valid: Ch 1 .. 5 · Recorded: Rev 1+</text>
    <rect x="340" y="60" width="290" height="46" fill="var(--stamp-walnut-bg)" stroke="var(--stamp-walnut)"/>
    <text x="354" y="80" style="fill:var(--stamp-walnut)">ENTITY STATE B (e.g. SUPERSEDED / DESTROYED)</text>
    <text x="354" y="96">Valid: Ch 5 .. ∞ · Recorded: Rev 4+</text>
    <line x1="340" y1="60" x2="340" y2="185" stroke="var(--stamp-walnut)" stroke-dasharray="4 4"/>
    <text x="326" y="202">Ch 5</text>
  </svg>`);

  const invariants = [
    ['I1 · Project Isolation', 'Every query verifies project membership and role on the server before reading or writing.'],
    ['I2 · No Implicit Canon', 'Draft saves, span rewrites, and AI generations never alter canonical history on their own.'],
    ['I3 · Artifact Binding', 'Validation reports, change sets, and approvals bind to exact SHA-256 content hashes and revisions.'],
    ['I4 · Idempotent Commits', 'Canonical commits require an Idempotency-Key so retries never create duplicate revisions.'],
    ['I5 · Optimistic Concurrency', 'Stale drafts return HTTP 412 and stale commits return HTTP 409—nothing is silently overwritten.'],
    ['I6 · Atomic Authority', 'Commit header, domain events, fact reducer updates, audit record, and outbox write in one transaction.'],
    ['I7 · Honest Uncertainty', 'Any BLOCKING FAIL prevents approval until the prose is revised and re-validated.'],
    ['I8 · Recoverable Projections', 'Search (FTS5) and timeline views track independent checkpoints and can be shadow-replayed anytime.'],
    ['I9 · Bounded AI Runs', 'Generation runs enforce spending caps and a hard 3-attempt circuit breaker.'],
    ['I10 · Immutable History', 'Accepted events are never deleted; amendments supersede via recorded intervals.'],
    ['I11 · Snapshot-Correct Reads', 'Queries filter by recorded_from <= S < recorded_to so future revisions never leak into past reads.'],
    ['I12 · Untrusted Data', 'All sources and prose are auto-escaped and marked executable: false so quoted text cannot hijack prompts.']
  ];

  const body = html`<div class="codex-layout">
    <nav class="codex-toc" aria-label="Guide sections">
      <div class="eyebrow" style="margin-bottom:8px">CONTENTS</div>
      <a href="#overview">1. Architecture overview</a>
      <a href="#lifecycle">2. The 6-stage lifecycle</a>
      <a href="#bitemporal">3. Bitemporal memory</a>
      <a href="#validation">4. Continuity rules</a>
      <a href="#invariants">5. The 12 invariants</a>
      <a href="#rbac">6. Team roles &amp; RBAC</a>
      <a href="#ai-setup">7. Cloud AI failover</a>
    </nav>

    <div>
      <section class="codex-section" id="overview">
        <div class="eyebrow">01 · ARCHITECTURE</div>
        <h2>How PALIMPSEST works</h2>
        <p>PALIMPSEST combines <strong>bounded AI drafting</strong> with a <strong>deterministic continuity ledger</strong> stored in local SQLite. Every chapter draft, world fact, rule check, approval, and canonical revision is persisted on disk with full auditability.</p>
        <div class="kpi-grid" style="margin-top:18px;margin-bottom:0">
          <div class="kpi-card"><div class="kpi-label">Workspaces</div><div class="kpi-value">${fmtInt(stats.projects)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Draft versions</div><div class="kpi-value">${fmtInt(stats.drafts)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Canon events</div><div class="kpi-value">${fmtInt(stats.events)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Checks run</div><div class="kpi-value">${fmtInt(stats.reports)}</div></div>
        </div>
      </section>

      <section class="codex-section" id="lifecycle">
        <div class="eyebrow">02 · WORKFLOW</div>
        <h2>The 6-stage provenance lifecycle</h2>
        <div class="lifecycle-strip">
          <div class="lifecycle-node"><span class="num">01</span><strong>Write</strong><span>Versioned draft with SHA-256 hash.</span></div>
          <div class="lifecycle-node"><span class="num">02</span><strong>Context</strong><span>Facts, rules &amp; FTS5 spans compiled.</span></div>
          <div class="lifecycle-node"><span class="num">03</span><strong>Check</strong><span>Deterministic rules emit report.</span></div>
          <div class="lifecycle-node"><span class="num">04</span><strong>Stage</strong><span>Bind draft hash + report + rev.</span></div>
          <div class="lifecycle-node"><span class="num">05</span><strong>Approve</strong><span>Owner or Reviewer signs off.</span></div>
          <div class="lifecycle-node"><span class="num">06</span><strong>Canon</strong><span>Atomic lock + FTS5 search sync.</span></div>
        </div>
      </section>

      <section class="codex-section" id="bitemporal">
        <div class="eyebrow">03 · TIMELINE</div>
        <h2>Bitemporal memory: Valid Time (V) vs. Snapshot (S)</h2>
        <p><strong>Valid Time (V)</strong> tracks when a fact holds inside the story (by chapter number). <strong>Recorded Snapshot (S)</strong> tracks which canonical revision accepted it. You can query any chapter at any past revision without losing history.</p>
        ${bitemporalSvg}
      </section>

      <section class="codex-section" id="validation">
        <div class="eyebrow">04 · DETERMINISTIC RULES</div>
        <h2>What the rule engine checks</h2>
        <ul>
          <li><strong>Item ownership &amp; intact state (BLOCKING):</strong> Flags active use of items marked <code>destroyed</code> at chapter <code>V</code>.</li>
          <li><strong>Character liveness (BLOCKING):</strong> Flags speaking or acting by characters marked <code>dead</code> at chapter <code>V</code>.</li>
          <li><strong>Alias disambiguation (REVIEW):</strong> Flags bare shared aliases when multiple entities share the same nickname.</li>
          <li><strong>Arc payoff gates (REVIEW):</strong> Flags premature resolution phrases before an arc's unlock chapter.</li>
          <li><strong>Custom lexical rules:</strong> Safe phrase checks authored in Rules—zero arbitrary code execution.</li>
        </ul>
      </section>

      <section class="codex-section" id="invariants">
        <div class="eyebrow">05 · GUARANTEES</div>
        <h2>The 12 system invariants</h2>
        <div class="invariant-grid">
          ${invariants.map(([title, desc]) => html`<div class="invariant-card"><strong>${title}</strong><p>${desc}</p></div>`)}
        </div>
      </section>

      <section class="codex-section" id="rbac">
        <div class="eyebrow">06 · PERMISSIONS</div>
        <h2>Server-enforced roles</h2>
        ${table(
    ['Capability', 'Owner', 'Reviewer', 'Editor', 'Reader'],
    [
      ['Read chapters, timeline, reports, exports', 'Yes', 'Yes', 'Yes', 'Yes'],
      ['Edit drafts, AI span rewrites, add chapters/lore', 'Yes', 'No', 'Yes', 'No'],
      ['Run AI drafts & stage change sets', 'Yes', 'Yes', 'Yes', 'No'],
      ['Approve change sets & lock canon', 'Yes', 'Yes', 'No (403)', 'No (403)'],
      ['Manage rules & sync projections', 'Yes', 'Yes', 'No (403)', 'No (403)'],
      ['Invite team members & change settings', 'Yes', 'No (403)', 'No (403)', 'No (403)']
    ]
  )}
      </section>

      <section class="codex-section" id="ai-setup">
        <div class="eyebrow">07 · AI MODELS &amp; FAILOVER</div>
        <h2>Cloud Llama, Google Gemini 3.8 &amp; Local Llama setup</h2>
        ${kv('Active provider', provider.label)}
        ${kv('Failover pool', provider.configured ? `${provider.providers.length} active endpoint(s)` : 'Not configured (offline fallback)')}
        <p class="muted" style="margin-top:10px">Enable Local Llama directly in the UI drawer or configure cloud keys on the server. When multiple providers are active, PALIMPSEST automatically fails over across endpoints on rate limits:</p>
        <pre class="code" style="margin-top:12px"># Cloud + Local Llama hybrid pool (automatic failover)
$env:GROQ_API_KEY = "gsk_..."          # Meta Llama via GroqCloud (llama-3.3-70b-versatile)
$env:GEMINI_API_KEY = "AIza..."        # Google AI Studio (gemini-3.8-flash)
$env:CEREBRAS_API_KEY = "csk-..."      # Meta Llama via Cerebras (llama3.1-8b)
$env:OPENROUTER_API_KEY = "sk-or-..."  # OpenRouter (meta-llama/llama-3.3-70b-instruct:free)
$env:LOCAL_LLAMA_MODEL = "llama3.2"    # Optional Local Llama at http://127.0.0.1:11434
node server.js</pre>
      </section>
    </div>
  </div>`;

  return renderPage({
    ...ctx,
    title: 'System Guide',
    group: 'Help & Guide',
    routeId: 'guide',
    heading: 'System Guide',
    intro: 'How PALIMPSEST enforces continuity, bitemporal history, permissions, and guardrailed AI drafting.',
    actions: html`<a href="/walkthrough" class="button-link primary-link">Open Walkthrough →</a>`,
    body
  });
}

module.exports = { computeWalkthroughProgress, walkthroughPage, guidePage };
