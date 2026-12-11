'use strict';
const { html, raw } = require('../html');
const { fmtInt, fmtTime, money } = require('../util');
const { parseRuleConfig } = require('../engine');
const { detectGenreKey, getGenreLens } = require('../rule-catalog');
const { renderPage, tag, panel, kv, table, csrfInput, aiSparkBar, renderRuleCatalogShelf, renderRuleAttributeDatalist } = require('./layout');

const EVENT_LABELS = {
  'run.accepted': 'Accepted',
  'stage.changed': 'Stage',
  'prose.delta': 'Draft Saved',
  'claims.extracted': 'World Claims',
  'validation.finding': 'Rule Finding',
  'run.staged': 'Ready for Review',
  'run.needs_review': 'Needs Review',
  'run.canceled': 'Canceled',
  'run.failed': 'Failed'
};

function consolePage(ctx, { chapters, chapter, latestRun, latestResultDraft, events, provider, runs, blueprint, beats = [] }) {
  const pid = ctx.project.id;
  const canRun = ['Owner', 'Editor', 'Reviewer'].includes(ctx.role);
  const active = latestRun && !['STAGED', 'NEEDS_REVIEW', 'CANCELED', 'FAILED'].includes(latestRun.status);
  const chById = Object.fromEntries(chapters.map(c => [c.id, c]));
  const milestones = events.filter(ev => !(ev.type === 'prose.delta' && /^Streaming from /i.test(ev.message)));
  const hasPrunable = canRun && runs.some(r => ['FAILED', 'CANCELED'].includes(r.status));
  const failEvent = latestRun?.status === 'FAILED' ? [...milestones].reverse().find(ev => ev.type === 'run.failed') : null;

  const stage = latestRun ? latestRun.status : 'IDLE';
  const stageIdx = { IDLE: -1, ACCEPTED: 0, PREFLIGHT: 0, PLANNING: 1, DRAFTING: 2, VALIDATING: 3, STAGED: 4, NEEDS_REVIEW: 4, FAILED: 2, CANCELED: 2 }[stage] ?? -1;
  const pipeline = [
    ['01', 'Context'],
    ['02', 'Beats'],
    ['03', 'Draft'],
    ['04', 'Check'],
    ['05', stage === 'NEEDS_REVIEW' ? 'Needs Review' : stage === 'FAILED' ? 'Failed' : 'Ready']
  ].map(([num, label], i) => {
    let cls = '';
    if (stage === 'FAILED' && i === 2) cls = 'warn';
    else if (stage === 'NEEDS_REVIEW' && i === 4) cls = 'warn';
    else if (i < stageIdx || (stage === 'STAGED' && i <= 4)) cls = 'done';
    else if (i === stageIdx) cls = 'active';
    return html`<div class="pipeline-step ${cls}"><div class="step-kicker">${num}</div><strong>${label}</strong></div>`;
  });

  const body = html`
    <div class="pipeline-steps" aria-label="Generation pipeline stages">${pipeline}</div>
    <div class="split">
      <section class="panel" id="run-sse-stream" data-active="${active ? 'true' : 'false'}" data-stream-url="${latestRun ? `/p/${pid}/runs/${latestRun.id}/events` : ''}">
        <div class="section-head">
          <div>
            <div class="eyebrow">AI DRAFT · ${provider.name.toUpperCase()}</div>
            <div class="actions" style="margin-top:4px">
              ${blueprint ? html`<span class="stamp canon">${blueprint.pov} · ${blueprint.tense} · ~${chapter?.target_words > 0 ? chapter.target_words : blueprint.target_chapter_words}w</span>` : ''}
              <span class="stamp">${beats.length} beat(s) loaded</span>
            </div>
          </div>
          ${latestRun ? tag(latestRun.status, latestRun.status === 'STAGED' ? 'good' : latestRun.status === 'NEEDS_REVIEW' || latestRun.status === 'FAILED' ? 'warn' : 'neutral') : tag('Ready', 'neutral')}
        </div>

        ${failEvent ? html`<div class="diagnostic-banner" role="alert">
          <div>
            <div class="eyebrow" style="margin:0 0 4px;color:var(--stamp-bronze)">LAST RUN DIAGNOSTIC · ${latestRun.provider.toUpperCase()}</div>
            <p style="margin:0;font-size:13px">${failEvent.message}</p>
          </div>
          ${ctx.role === 'Owner' ? html`<button type="button" class="small" data-open-drawer="drawer-cloud-ai">Switch / Configure AI…</button>` : ''}
        </div>` : ''}

        <form method="post" action="/p/${pid}/runs/start" style="margin-bottom:20px">
          ${csrfInput(ctx.csrf)}
          <div class="form-grid">
            <div class="field"><label for="run-ch">Target chapter</label><select id="run-ch" name="chapter_id">${chapters.map(c => html`<option value="${c.id}" ${chapter && c.id === chapter.id ? raw('selected') : ''}>Ch ${c.story_position}: ${c.title}</option>`)}</select></div>
            <div class="field"><label for="run-cap">Self-correction limit</label><select id="run-cap" name="max_attempts"><option value="3">Up to 3 attempts</option><option value="2">Up to 2 attempts</option><option value="1">Single attempt</option></select></div>
          </div>
          ${provider.providers.length > 0 ? html`<div class="field" style="margin-top:12px">
            <label for="run-provider">AI engine for this run</label>
            <select id="run-provider" name="preferred_provider">
              <option value="" data-model="${provider.model}">Auto Failover Pool (${provider.providers[0].label})</option>
              ${provider.providers.map(p => html`<option value="${p.id}" data-model="${p.model}">${p.label}</option>`)}
            </select>
          </div>` : ''}
          <div class="field" style="margin-top:12px">
            <label for="run-prompt">Additional scene direction (combined with Blueprint &amp; Beats)</label>
            ${aiSparkBar({ scope: 'direction', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, placeholder: 'Optional mood, sensory cue, or tension focus…', buttonLabel: 'Suggest direction', disabled: !canRun })}
            ${canRun ? html`<div class="spark-preset-chips" style="margin-top:8px">
              <button type="button" class="chip" data-spark-scope="direction" data-spark-preset="visceral qi circulation, meridian pressure & cultivation breakthrough">Qi &amp; Breakthrough</button>
              <button type="button" class="chip" data-spark-scope="direction" data-spark-preset="tactical litrpg combat, cooldown tracking & crisp system tension">System &amp; Combat</button>
              <button type="button" class="chip" data-spark-scope="direction" data-spark-preset="charged slow-burn chemistry & unspoken longing">Slow-Burn Chemistry</button>
              <button type="button" class="chip" data-spark-scope="direction" data-spark-preset="forensic noir suspense & razor-sharp subtext">Forensic Suspense</button>
              <button type="button" class="chip" data-spark-scope="direction" data-spark-preset="claustrophobic horror, sensory dread & uncanny silence">Creeping Horror</button>
              <button type="button" class="chip" data-spark-scope="direction" data-spark-preset="tactile sensory atmosphere & orbital/world weight">Sensory Atmosphere</button>
            </div>` : ''}
            <textarea id="run-prompt" name="prompt" rows="3" style="margin-top:10px" placeholder="${beats.length ? `Follows your ${beats.length} ordered beat(s) for Ch ${chapter?.story_position}. Add extra mood or dialogue focus here…` : 'Describe what should happen in this chapter, or add beats in Chapter Plan.'}"></textarea>
          </div>
          ${!provider.configured ? html`<div class="callout" style="margin-top:12px">
            <div class="row">
              <span><strong>No live AI engine selected yet.</strong> Enable your Local Llama runtime or connect a free Meta Llama (Groq / Cerebras / OpenRouter) or Google Gemini 3.8 key.</span>
              ${ctx.role === 'Owner' ? html`<button type="button" class="small" data-open-drawer="drawer-cloud-ai">Configure AI &amp; Llama…</button>` : ''}
            </div>
          </div>` : ''}
          <div class="actions" style="margin-top:14px">
            <button type="submit" id="run-submit-btn" class="primary" ${canRun && chapters.length && !active ? '' : raw('disabled')}>${active ? 'Drafting in progress…' : `Generate Draft${provider.configured ? ` (${provider.model})` : ''}`}</button>
            ${active ? html`<button type="submit" formaction="/p/${pid}/runs/${latestRun.id}/cancel" class="danger">Cancel Run</button>` : ''}
            ${chapter ? html`<a href="/p/${pid}/architect?chapter=${chapter.id}" class="button-link">Edit Beats</a>` : ''}
            ${ctx.role === 'Owner' ? html`<button type="button" class="button-link" data-open-drawer="drawer-cloud-ai">AI Models…</button>` : ''}
          </div>
        </form>

        ${latestRun ? html`
          <div class="stat-row">
            <div><label>Attempts</label><strong>${latestRun.attempts} / ${latestRun.max_attempts}</strong></div>
            <div><label>Snapshot</label><strong>Rev ${fmtInt(latestRun.snapshot_revision)}</strong></div>
            <div><label>Settled cost</label><strong>${money(latestRun.actual_micros)}</strong></div>
          </div>

          <div class="panel" style="margin:16px 0;background:#fffefb" id="live-preview-wrap" ${active || latestResultDraft ? '' : raw('hidden')}>
            <div class="section-head" style="margin-bottom:10px">
              <div class="eyebrow" style="margin:0">${active ? 'LIVE STREAMING DRAFT' : `GENERATED DRAFT v${latestResultDraft?.version || ''}`}</div>
              <span class="mini" id="live-prose-words">${latestResultDraft ? `${latestResultDraft.content.trim().split(/\s+/).length} words` : 'Waiting for tokens…'}</span>
            </div>
            <div id="live-prose-preview" style="font:15.5px/1.75 Georgia,serif;white-space:pre-wrap;color:var(--ink-deep)">${latestResultDraft ? latestResultDraft.content : 'Compiling story context and drafting prose…'}</div>
            ${latestResultDraft ? html`<div class="actions" style="margin-top:16px">
              <a href="/p/${pid}/manuscript?chapter=${latestRun.chapter_id}" class="button-link primary-link">Edit in Write Studio →</a>
              ${latestRun.report_id ? html`<a href="/p/${pid}/doubt?report=${latestRun.report_id}" class="button-link">Review &amp; Approve →</a>` : ''}
            </div>` : ''}
          </div>

          <details class="workflow-summary" style="margin:18px 0 0" ${active || latestRun.status === 'FAILED' ? raw('open') : ''}>
            <summary>
              <span><strong>Run Trace</strong> · <span id="run-milestone-count">${milestones.length}</span> milestone(s)</span>
              <small>${active ? 'Streaming live…' : 'Click to inspect lifecycle steps'}</small>
            </summary>
            <div class="vertical-marks run-trace-scroll" id="run-event-log">
              ${milestones.map(ev => html`<div class="audit-item"><div class="num">${EVENT_LABELS[ev.type] || ev.type}</div><p>${ev.message}</p></div>`)}
            </div>
          </details>
        ` : html`<p class="muted">No runs recorded yet. Start a run above to compile your Blueprint, Beats, and World Facts into a validated chapter draft.</p>`}
      </section>

      <aside class="stack">
        ${panel('PROVIDER STATUS', html`
          ${kv('Active provider', provider.label)}
          ${kv('Failover pool', provider.configured ? `${provider.providers.length} active endpoint(s)` : 'Offline fallback renderer')}
          <p class="mini" style="margin-top:12px">Combine Local Llama (<code>127.0.0.1:11434</code>) with Cloud Llama (Groq, Cerebras, OpenRouter) and Google Gemini 3.8 Flash for instant switching and automatic failover.</p>
          ${ctx.role === 'Owner' ? html`<button type="button" class="small" style="margin-top:10px" data-open-drawer="drawer-cloud-ai">Configure AI &amp; Local Llama…</button>` : ''}`)}
        <section class="panel">
          <div class="section-head" style="margin-bottom:12px">
            <div class="section-label" style="margin:0;border:0;padding:0">RECENT RUNS</div>
            ${hasPrunable ? html`<form method="post" action="/p/${pid}/runs/prune" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small">Clear failed</button></form>` : ''}
          </div>
          ${table(['Run', 'Status', 'Attempts', 'Cost'], runs.map(r => {
            const rCh = chById[r.chapter_id];
            const shortCode = String(r.id).replace(/^run_/, '').slice(0, 6);
            const runLabel = rCh ? `Ch ${rCh.story_position} · #${shortCode}` : `#${shortCode}`;
            return [
              html`<a href="/p/${pid}/console?run=${r.id}" title="${r.id} · ${fmtTime(r.created_at)}">${runLabel}</a>`,
              tag(r.status, r.status === 'STAGED' ? 'good' : r.status === 'NEEDS_REVIEW' || r.status === 'FAILED' ? 'warn' : 'neutral'),
              `${r.attempts}/${r.max_attempts}`,
              money(r.actual_micros)
            ];
          }))}
        </section>
      </aside>
    </div>`;

  return renderPage({
    ...ctx, title: 'AI Draft', group: 'Studio', routeId: 'console', showJourney: true,
    heading: 'Draft with guardrails.', intro: 'Every AI draft is checked against your story rules automatically—and retries up to 3 times if it breaks canon.',
    body
  });
}

function rulesPage(ctx, { rules }) {
  const pid = ctx.project.id;
  const canManage = ['Owner', 'Reviewer'].includes(ctx.role);
  const enabledCount = rules.filter(r => r.enabled).length;
  const blockingCount = rules.filter(r => r.enabled && r.severity === 'BLOCKING').length;
  const customCount = rules.filter(r => r.predicate_type === 'custom_lexical').length;
  const body = html`
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Enabled Rules</div><div class="kpi-value">${fmtInt(enabledCount)}</div><div class="kpi-sub">of ${fmtInt(rules.length)} total</div></div>
      <div class="kpi-card"><div class="kpi-label">Blocking Gates</div><div class="kpi-value">${fmtInt(blockingCount)}</div><div class="kpi-sub">Hard approval guardrails</div></div>
      <div class="kpi-card"><div class="kpi-label">Structured Custom</div><div class="kpi-value">${fmtInt(customCount)}</div><div class="kpi-sub">Author &amp; AI engineered</div></div>
    </div>
    <div class="rule-fluidity-bar" style="margin-bottom:18px" aria-label="Continuity execution pipeline">
      <div class="fluidity-node"><strong>01 · Timeline State</strong><span>Queries facts at (V, S)</span></div>
      <span class="fluidity-arrow" aria-hidden="true">→</span>
      <div class="fluidity-node"><strong>02 · AI Context Packet</strong><span>Injected into LLM system prompt</span></div>
      <span class="fluidity-arrow" aria-hidden="true">→</span>
      <div class="fluidity-node"><strong>03 · Deterministic Validator</strong><span>Sentence &amp; fact gate check</span></div>
      <span class="fluidity-arrow" aria-hidden="true">→</span>
      <div class="fluidity-node"><strong>04 · Self-Correction Loop</strong><span>Feeds violations into retry</span></div>
    </div>
    <div class="panel">
      ${table(['Rule & Parameters', 'Mechanism', 'Severity', 'Status', 'Actions'], rules.map(r => {
        const mCfg = parseRuleConfig(r);
        const paramNotes = [];
        if (!mCfg.isCore) {
          if (mCfg.mode === 'state_gate') paramNotes.push(`${mCfg.target_predicate} ∈ [${mCfg.blocked_values}] → blocks [${mCfg.trigger_verbs}]`);
          else if (mCfg.mode === 'progression_cap') paramNotes.push(`Hierarchy cap on ${mCfg.target_predicate} (${mCfg.trigger_verbs})`);
          else if (mCfg.mode === 'chapter_lock') paramNotes.push(`Locked until Ch ${mCfg.unlock_chapter}`);
          if (mCfg.forbidden_phrase) paramNotes.push(`Bans: "${mCfg.forbidden_phrase}"`);
        }
        return [
          html`<strong>${r.name}</strong><div class="mini">${r.description}</div>${paramNotes.length ? html`<div class="mini" style="margin-top:3px;color:var(--stamp-cobalt)">${paramNotes.join(' · ')}</div>` : ''}`,
          mCfg.isCore ? html`<code>${r.predicate_type}</code>` : html`<span class="stamp">${mCfg.modeLabel}</span>`,
          tag(r.severity, r.severity === 'BLOCKING' ? 'warn' : 'neutral'),
          tag(r.enabled ? 'Enabled' : 'Disabled', r.enabled ? 'good' : 'neutral'),
          html`<div class="actions">
            <form method="post" action="/p/${pid}/rules/${r.id}/toggle" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small" ${canManage ? '' : raw('disabled')}>${r.enabled ? 'Disable' : 'Enable'}</button></form>
            ${r.predicate_type === 'custom_lexical' ? html`<form method="post" action="/p/${pid}/rules/${r.id}/delete" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small danger" ${canManage ? '' : raw('disabled')}>Remove</button></form>` : ''}
          </div>`
        ];
      }))}
    </div>
    <section class="panel" style="margin-top:22px">
      ${renderRuleAttributeDatalist()}
      <div class="rule-studio-header" style="margin-bottom:12px">
        <div>
          <div class="section-label" style="margin:0;border:0;padding:0">CONTINUITY RULE BUILDER</div>
          <div class="mini">Author your own rule manually, load any of 54 genre blueprints, or auto-populate parameters from plain English.</div>
        </div>
        <button type="button" class="small" data-toggle-catalog="rules-page" ${canManage ? '' : raw('disabled')}>Browse 54 Genre Blueprints ▾</button>
      </div>
      ${renderRuleCatalogShelf({ target: 'rules-page', defaultGenre: detectGenreKey(`${ctx.project.title} ${ctx.project.subtitle || ''}`, ctx.project.domain === 'curriculum') })}
      <form method="post" action="/p/${pid}/rules/create" data-structured-rule-form id="rules-page-create-form">
        ${csrfInput(ctx.csrf)}
        ${aiSparkBar({ scope: 'rule', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, placeholder: 'Describe a custom rule in plain English (e.g. "Tampered evidence cannot be cited" or "Lock culprit reveal until Ch 7")…', buttonLabel: '✦ AI Guide Rule', disabled: !canManage })}
        ${(() => {
          const lens = getGenreLens(`${ctx.project.title} ${ctx.project.subtitle || ''}`, ctx.project.domain === 'curriculum');
          const ph = lens.placeholders;
          return html`
          <div class="rule-mode-seg" role="group" aria-label="Rule engineering mechanism" style="margin-top:14px">
            ${[
              ['world_invariant', 'World Law'],
              ['state_gate', 'State × Action Gate'],
              ['progression_cap', 'Tier / Rank Cap'],
              ['chapter_lock', 'Chapter Lock'],
              ['lexical_guard', 'Lexical Guard']
            ].map(([val, lbl], idx) => html`<button type="button" class="rule-mode-pill ${idx === 0 ? 'active' : ''}" data-mode-pill="${val}">${lbl}</button>`)}
            <select id="r-mode" name="rule_mode" data-rule-mode-select class="sr-only-select" aria-label="Engineering mechanism">
              <option value="world_invariant">World Law Contract</option>
              <option value="state_gate">Entity State × Action Gate</option>
              <option value="progression_cap">Progression / Tier Cap</option>
              <option value="chapter_lock">Chapter Reveal Gate</option>
              <option value="lexical_guard">Lexical &amp; Anachronism Guard</option>
            </select>
          </div>
          <div class="rule-card-grid" style="margin-top:12px">
            <div class="field col-8"><label for="r-name">Rule name</label><input id="r-name" name="name" required placeholder="${ph.name}"></div>
            <div class="field col-4"><label for="r-sev">Enforcement severity</label><select id="r-sev" name="severity"><option value="BLOCKING">BLOCKING · Hard Gate</option><option value="REVIEW" selected>REVIEW · Editorial Flag</option><option value="ADVISORY">ADVISORY · Guidance</option></select></div>

            <div class="field col-4" data-mode-field="state_gate,progression_cap" hidden>
              <label for="r-pred">Tracked attribute <span class="mini">(or type custom)</span></label>
              <input id="r-pred" name="target_predicate" list="rule-attribute-presets" value="${ph.predicate}" placeholder="e.g. status, alibi, clearance">
            </div>
            <div class="field col-4" data-mode-field="state_gate" hidden>
              <label for="r-blocked">Restricted states</label>
              <input id="r-blocked" name="blocked_values" placeholder="e.g. ${ph.blocked}">
            </div>
            <div class="field col-4" data-mode-field="progression_cap" hidden>
              <label for="r-tiers">Tier order (low → high, optional)</label>
              <input id="r-tiers" name="tier_order" placeholder="e.g. ${ph.tiers}">
            </div>
            <div class="field col-4" data-mode-field="state_gate,progression_cap" hidden>
              <label for="r-verbs">Blocked action verbs</label>
              <input id="r-verbs" name="trigger_verbs" placeholder="e.g. ${ph.verbs}">
            </div>

            <div class="field col-3" data-mode-field="chapter_lock" hidden>
              <label for="r-unlock">Unlock at Ch #</label>
              <input id="r-unlock" name="unlock_chapter" type="number" min="2" max="500" value="5">
            </div>
            <div class="field col-9" data-phrase-wrap>
              <label for="r-phrase" data-phrase-label>Optional forbidden phrases (comma-separated)</label>
              <input id="r-phrase" name="forbidden_phrase" placeholder="e.g. ${ph.phrase}">
            </div>

            <div class="field col-12" data-desc-wrap>
              <label for="r-desc">World law / continuity invariant</label>
              <input id="r-desc" name="description" required placeholder="${ph.desc}">
            </div>
          </div>`;
        })()}
        <div class="rule-logic-pillbar" data-rule-readout style="margin-top:12px"></div>
        <div class="actions" style="margin-top:16px"><button type="submit" class="primary" ${canManage ? '' : raw('disabled')}>Register Continuity Rule</button></div>
      </form>
    </section>`;
  return renderPage({
    ...ctx, title: 'Rules', group: 'Engine & Admin', routeId: 'rules',
    heading: 'The laws of this world.', intro: 'Reviewed, parameterized predicates executed deterministically against bitemporal facts and manuscript prose.',
    body
  });
}

const CHECK_SVG = raw('<svg viewBox="0 0 14 14" width="12" height="12" fill="none" aria-hidden="true"><path d="M2.5 7.4L5.6 10.4L11.5 3.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');
const GATE_STEPS = ['Checked', 'Staged', 'Approved', 'Canon'];

function findingTone(f) {
  if (f.status === 'PASS') return 'pass';
  if (f.status === 'NOT_APPLICABLE') return 'na';
  if ((f.status === 'FAIL' || f.status === 'ERROR') && f.severity === 'BLOCKING') return 'blocking';
  return 'review';
}

function tallyFindings(findings) {
  const t = { total: findings.length, pass: 0, blocking: 0, review: 0, na: 0 };
  for (const f of findings) {
    const tone = findingTone(f);
    if (tone === 'pass') t.pass++;
    else if (tone === 'na') t.na++;
    else if (tone === 'blocking') t.blocking++;
    else t.review++;
  }
  t.applicable = t.total - t.na;
  t.pct = t.applicable > 0 ? Math.round((t.pass / t.applicable) * 100) : 100;
  return t;
}

function verdictRing(status, t) {
  const tone = t.blocking || status === 'FAIL' ? 'fail' : status === 'PASS' ? 'pass' : 'review';
  return html`<div class="verdict-ring ${tone}" style="--pct:${t.pct}" role="img" aria-label="${status}: ${t.pass} of ${t.applicable} applicable checks passed">
    <div class="verdict-core"><strong>${status}</strong><span>${t.pass}/${t.applicable}</span></div>
  </div>`;
}

function tallyChips(t) {
  return html`<div class="tally-chips">
    <span class="tally pass">${CHECK_SVG}${t.pass} passed</span>
    <span class="tally ${t.blocking ? 'blocking' : 'muted'}">${t.blocking} blocking</span>
    <span class="tally ${t.review ? 'review' : 'muted'}">${t.review} to review</span>
    ${t.na ? html`<span class="tally muted">${t.na} n/a</span>` : ''}
  </div>`;
}

function gateStepper(reached, blocked = false) {
  return html`<ol class="gate-stepper" aria-label="Approval progress">${GATE_STEPS.map((label, i) => {
    const st = i < reached ? 'done' : i === reached ? (blocked ? 'blocked' : 'current') : 'todo';
    return html`<li class="gate-step ${st}" ${st === 'current' || st === 'blocked' ? raw('aria-current="step"') : ''}><span class="gate-dot">${st === 'done' ? CHECK_SVG : String(i + 1)}</span><span class="gate-label">${label}</span></li>`;
  })}</ol>`;
}

function findingCard(f, fixHref = '') {
  const tone = findingTone(f);
  return html`<article class="finding-card ${tone}">
    <header class="finding-head">
      <span class="finding-sev">${f.severity}</span>
      <strong>${f.rule_name}</strong>
      <span class="finding-status">${f.status}</span>
    </header>
    <p class="finding-msg">${f.message}</p>
    ${f.excerpt ? html`<blockquote class="finding-excerpt">${f.excerpt}</blockquote>` : ''}
    <footer class="finding-foot">
      <span>Evidence · ${f.evidence_locator || '—'}</span>
      ${fixHref && (tone === 'blocking' || tone === 'review') ? html`<a href="${fixHref}" class="finding-fix">Fix in Write →</a>` : ''}
    </footer>
  </article>`;
}

function passedList(findings) {
  const cleared = findings.filter(f => f.status === 'PASS' || f.status === 'NOT_APPLICABLE');
  if (!cleared.length) return '';
  return html`<details class="passed-list">
    <summary><span>${CHECK_SVG} ${cleared.length} check(s) cleared</span><small>Show details</small></summary>
    <ul>${cleared.map(f => html`<li><span class="passed-dot ${f.status === 'PASS' ? '' : 'na'}"></span><strong>${f.rule_name}</strong><span class="mini">${f.status === 'PASS' ? f.message : 'Not applicable to this draft'}</span></li>`)}</ul>
  </details>`;
}

function changeSetTitle(cs) {
  const prop = JSON.parse(cs.proposal_json || '{}');
  return cs.kind === 'amendment'
    ? `Amendment · ${prop.subject_name}.${prop.predicate} → ${prop.object_value}`
    : `Chapter draft v${prop.draft_version}`;
}

function queueCard(cs, ctx, pid, canApprove, currentReportId) {
  const canStage = ['Owner', 'Editor', 'Reviewer'].includes(ctx.role);
  return html`<article class="queue-card ${cs.status} ${currentReportId && cs.report_id === currentReportId ? 'is-current' : ''}">
    <header><strong>${changeSetTitle(cs)}</strong>${tag(cs.status, cs.status === 'approved' ? 'good' : 'cobalt')}</header>
    <div class="queue-meta"><span>Base rev ${fmtInt(cs.base_revision)}</span><span>#${cs.change_set_hash.slice(7, 15)}</span><span>${fmtTime(cs.created_at)}</span></div>
    ${cs.status === 'staged' ? html`<div class="queue-approve">
        <form method="post" action="/p/${pid}/changesets/${cs.id}/approve" class="queue-approve">
          ${csrfInput(ctx.csrf)}
          <input name="rationale" placeholder="Approval note (optional)" aria-label="Approval note" ${canApprove ? '' : raw('disabled')}>
          <div class="actions">
            <button type="submit" name="decision" value="APPROVED" class="primary small" ${canApprove ? '' : raw('disabled')}>Approve</button>
            <button type="submit" name="decision" value="REJECTED" class="danger small" ${canApprove ? '' : raw('disabled')}>Reject</button>
          </div>
          ${canApprove ? '' : html`<span class="mini">Only Owners or Reviewers can approve.</span>`}
        </form>
        <form method="post" action="/p/${pid}/changesets/${cs.id}/unstage" style="margin:0">
          ${csrfInput(ctx.csrf)}
          <button type="submit" class="small" style="width:100%" ${canStage ? '' : raw('disabled')}>↶ Withdraw from Staging</button>
        </form>
      </div>` : html`<div class="actions">
        <a href="/p/${pid}/commit" class="button-link primary-link">Lock into Canon →</a>
        <form method="post" action="/p/${pid}/changesets/${cs.id}/unstage" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small" ${canApprove ? '' : raw('disabled')}>↶ Revert to Staged</button></form>
      </div>`}
  </article>`;
}

function validationPage(ctx, { reports, selected, findings }) {
  const pid = ctx.project.id;
  const page = body => renderPage({
    ...ctx, title: 'Reports', group: 'Engine & Admin', routeId: 'validation', showJourney: true,
    heading: 'Validation Reports', intro: 'Immutable, hash-bound continuity verdicts for one exact draft, snapshot, and rule set.',
    body
  });
  if (!selected) {
    return page(html`<section class="empty-card"><div class="empty-icon">✓</div><h2>No validation reports yet</h2><p>Run a Continuity Check from Write or generate a draft in AI Draft to produce your first immutable report.</p><div class="actions"><a href="/p/${pid}/manuscript" class="button-link primary-link">Open Write Studio →</a></div></section>`);
  }
  const gaps = JSON.parse(selected.coverage_gaps_json || '[]');
  const tally = tallyFindings(findings);
  const order = { blocking: 0, review: 1, pass: 2, na: 3 };
  const issues = [...findings].filter(f => ['blocking', 'review'].includes(findingTone(f))).sort((a, b) => order[findingTone(a)] - order[findingTone(b)]);
  const fixHref = `/p/${pid}/manuscript?chapter=${selected.chapter_id}`;

  return page(html`
    <section class="review-hero">
      <div class="review-hero-main">
        ${verdictRing(selected.overall_status, tally)}
        <div class="review-hero-copy">
          <div class="eyebrow">IMMUTABLE REPORT · SNAPSHOT REV ${fmtInt(selected.snapshot_revision)}</div>
          <h2>${selected.id}</h2>
          <p>${selected.summary}</p>
          ${tallyChips(tally)}
        </div>
      </div>
      <div class="review-hero-side">
        <a href="/p/${pid}/doubt?report=${selected.id}" class="button-link primary-link">Open in Review →</a>
        <span class="mini">${fmtTime(selected.created_at)}</span>
      </div>
    </section>
    <div class="split">
      <section class="stack">
        <div class="panel">
          <div class="section-head"><h3 style="margin:0">${issues.length ? 'Findings that need attention' : 'No open findings'}</h3>${tag(`${issues.length} open`, issues.length ? 'warn' : 'good')}</div>
          ${issues.length ? html`<div class="finding-list">${issues.map(f => findingCard(f, fixHref))}</div>` : html`<p class="muted" style="margin:0">Every enabled rule passed or did not apply to this draft.</p>`}
          ${passedList(findings)}
        </div>
        ${gaps.length ? html`<div class="panel"><div class="section-label">EXPLICIT COVERAGE GAPS</div><ul class="gap-list">${gaps.map(g => html`<li>${g}</li>`)}</ul></div>` : ''}
      </section>
      <aside class="stack">
        ${panel('PROVENANCE', html`
          ${kv('Draft hash', html`<code>${selected.draft_hash.slice(0, 23)}…</code>`)}
          ${kv('Rule set', html`<code>${selected.rule_set_hash.slice(0, 23)}…</code>`)}
          ${kv('Canonical snapshot', `Rev ${fmtInt(selected.snapshot_revision)}`)}`)}
        ${panel('REPORT HISTORY', html`<ol class="history-list">${reports.map(r => html`<li class="${r.id === selected.id ? 'active' : ''}"><a href="/p/${pid}/validation?report=${r.id}">
          <span class="history-dot ${r.overall_status === 'PASS' ? 'pass' : ''}"></span>
          <span class="history-main"><strong>${r.overall_status}</strong><span class="mini">${r.id.slice(0, 16)} · Rev ${fmtInt(r.snapshot_revision)}</span></span>
          <span class="mini">${fmtTime(r.created_at)}</span>
        </a></li>`)}</ol>`)}
      </aside>
    </div>`);
}

function doubtPage(ctx, { latestReport, findings, latestDraft, chapter, changeSets, candidateClaims = [], reportDraft = null, reportChangeSet = null }) {
  const pid = ctx.project.id;
  const canStage = ['Owner', 'Editor', 'Reviewer'].includes(ctx.role);
  const canApprove = ['Owner', 'Reviewer'].includes(ctx.role);
  const page = body => renderPage({
    ...ctx, title: 'Review', group: 'Studio', routeId: 'doubt', showJourney: true,
    heading: 'Review & approve.', intro: 'Read the verdict, resolve what blocks it, then move the draft through staging and approval into canon.',
    body
  });

  const queue = html`<section class="panel">
    <div class="section-head" style="margin-bottom:12px"><div class="section-label" style="margin:0;border:0;padding:0">APPROVAL QUEUE</div>${tag(`${changeSets.length} open`, changeSets.length ? 'cobalt' : 'neutral')}</div>
    ${changeSets.length ? html`<div class="queue-list">${changeSets.map(cs => queueCard(cs, ctx, pid, canApprove, latestReport?.id))}</div>` : html`<p class="muted" style="margin:0;font-size:13px">Nothing waiting. Stage a passing draft to open the approval gate.</p>`}
  </section>`;

  if (!latestReport) {
    return page(html`<div class="split">
      <section class="empty-card"><div class="empty-icon">✓</div><h2>Nothing to review yet</h2><p>Run a Continuity Check in Write, or generate a draft in AI Draft. Its verdict will appear here with every finding, ready to stage.</p>
        <div class="actions"><a href="/p/${pid}/manuscript${chapter ? `?chapter=${chapter.id}` : ''}" class="button-link primary-link">Open Write Studio →</a><a href="/p/${pid}/console" class="button-link">AI Draft</a></div>
      </section>
      <aside class="stack">${queue}</aside>
    </div>`);
  }

  const tally = tallyFindings(findings);
  const hasBlocking = tally.blocking > 0;
  const blocking = findings.filter(f => findingTone(f) === 'blocking');
  const review = findings.filter(f => findingTone(f) === 'review');
  const fixHref = chapter ? `/p/${pid}/manuscript?chapter=${chapter.id}` : '';
  const stale = Boolean(latestDraft && latestDraft.id !== latestReport.draft_id);
  const csStatus = reportChangeSet?.status || '';
  const reached = csStatus === 'committed' ? 4 : csStatus === 'approved' ? 3 : csStatus === 'staged' ? 2 : 1;
  const excerpt = reportDraft ? reportDraft.content.trim() : '';

  let gate;
  if (csStatus === 'committed') {
    gate = html`<div class="gate-note ok"><span><strong>Locked into canon.</strong> This draft is part of permanent history.</span><a href="/p/${pid}/commit" class="button-link">View ledger →</a></div>`;
  } else if (csStatus === 'approved') {
    gate = html`<div class="gate-note ok"><span><strong>Approved.</strong> One step left — lock it into canon.</span><a href="/p/${pid}/commit" class="button-link primary-link">Lock into Canon →</a></div>`;
  } else if (csStatus === 'staged') {
    gate = html`<div class="gate-note info"><span><strong>Staged for approval.</strong> An Owner or Reviewer can approve it from the queue.</span></div>`;
  } else if (hasBlocking) {
    gate = html`<div class="gate-note hold"><span><strong>${tally.blocking} blocking finding(s).</strong> Revise the draft and re-check before staging.</span>${fixHref ? html`<a href="${fixHref}" class="button-link primary-link">Fix in Write →</a>` : ''}</div>`;
  } else if (stale && chapter) {
    gate = html`<div class="gate-note hold"><span><strong>The draft changed after this check.</strong> Re-check v${latestDraft.version} to stage the latest text.</span>
      <form method="post" action="/p/${pid}/validate" style="margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="chapter_id" value="${chapter.id}"><input type="hidden" name="draft_id" value="${latestDraft.id}"><button type="submit" class="primary small">Re-check v${latestDraft.version}</button></form></div>`;
  } else {
    gate = html`<form method="post" action="/p/${pid}/changesets/stage">
      ${csrfInput(ctx.csrf)}
      <input type="hidden" name="chapter_id" value="${latestReport.chapter_id}">
      <input type="hidden" name="draft_id" value="${latestReport.draft_id}">
      <input type="hidden" name="report_id" value="${latestReport.id}">
      ${candidateClaims.length ? html`<fieldset class="claim-set">
        <legend>World-state updates detected</legend>
        <p class="mini" style="margin:0 0 4px">Checked items update the World Bible atomically when this chapter locks into canon.</p>
        ${candidateClaims.map(c => html`<label class="claim-option">
          <input type="checkbox" name="promote_claim" value="${c.subject_id}|${c.predicate}|${c.object_value}" checked>
          <span class="claim-body"><strong>${c.subject_name}</strong><span class="claim-change"><code>${c.predicate}</code> → <code>${c.object_value}</code></span><span class="mini">“${c.excerpt.slice(0, 96)}”</span></span>
        </label>`)}
      </fieldset>` : ''}
      <div class="actions">
        <button type="submit" class="primary" ${canStage ? '' : raw('disabled')}>Stage for Approval</button>
        <span class="mini">Binds draft hash, this report, and canon Rev ${fmtInt(ctx.project.canonical_revision)}.</span>
      </div>
    </form>`;
  }

  return page(html`
    <section class="review-hero">
      <div class="review-hero-main">
        ${verdictRing(latestReport.overall_status, tally)}
        <div class="review-hero-copy">
          <div class="eyebrow">${chapter ? `CHAPTER ${chapter.story_position}` : 'CHAPTER'} · DRAFT v${reportDraft?.version ?? '—'} · SNAPSHOT REV ${fmtInt(latestReport.snapshot_revision)}</div>
          <h2>${chapter ? chapter.title : 'Removed chapter'}</h2>
          <p>${latestReport.summary}</p>
          ${tallyChips(tally)}
        </div>
      </div>
      <div class="review-hero-side">${gateStepper(reached, reached === 1 && (hasBlocking || stale))}</div>
    </section>

    <div class="split">
      <section class="stack">
        ${blocking.length ? html`<div class="panel">
          <div class="section-head"><h3 style="margin:0">Resolve before staging</h3>${tag(`${blocking.length} blocking`, 'warn')}</div>
          <div class="finding-list">${blocking.map(f => findingCard(f, fixHref))}</div>
        </div>` : ''}
        ${review.length ? html`<div class="panel">
          <div class="section-head"><h3 style="margin:0">Needs your judgement</h3>${tag(`${review.length} to review`, 'cobalt')}</div>
          <div class="finding-list">${review.map(f => findingCard(f, fixHref))}</div>
        </div>` : ''}
        <div class="panel stage-panel">
          <div class="section-head"><h3 style="margin:0">Approval gate</h3><span class="mini">Report ${latestReport.id.slice(0, 16)}</span></div>
          ${gate}
          ${passedList(findings)}
          ${excerpt ? html`<details class="passed-list draft-peek">
            <summary><span>Draft text that was checked</span><small>${excerpt.split(/\s+/).length} words</small></summary>
            <p class="draft-peek-body">${excerpt.length > 900 ? `${excerpt.slice(0, 900)}…` : excerpt}</p>
          </details>` : ''}
        </div>
      </section>

      <aside class="stack">
        ${queue}
        ${panel('PROVENANCE', html`
          ${kv('Draft hash', html`<code>${latestReport.draft_hash.slice(0, 23)}…</code>`)}
          ${kv('Rule set', html`<code>${latestReport.rule_set_hash.slice(0, 23)}…</code>`)}
          ${kv('Checked', fmtTime(latestReport.created_at))}
          <div class="actions" style="margin-top:12px"><a href="/p/${pid}/validation?report=${latestReport.id}" class="button-link">Full report →</a></div>`)}
      </aside>
    </div>`);
}

function commitPage(ctx, { approvedSets, projections, recentCommits, idempotencyKey, chapters = [] }) {
  const pid = ctx.project.id;
  const canCommit = ['Owner', 'Reviewer'].includes(ctx.role);
  const totalLag = projections.reduce((s, p) => s + p.lag, 0);
  const chById = Object.fromEntries(chapters.map(c => [c.id, c]));

  const body = html`<div class="split">
    <section class="stack">
      <section class="panel">
        <div class="section-head">
          <div><div class="eyebrow">CANONICAL HEAD</div><h2 style="margin:0">Revision ${fmtInt(ctx.project.canonical_revision)}</h2></div>
          ${tag(`${approvedSets.length} ready to lock`, approvedSets.length ? 'good' : 'neutral')}
        </div>
        ${approvedSets.length ? approvedSets.map(cs => {
          const ch = chById[cs.chapter_id];
          return html`<article class="lock-card">
            ${gateStepper(3)}
            <div>
              <strong style="font-size:15px">${changeSetTitle(cs)}</strong>
              <div class="queue-meta" style="margin-top:4px">${ch ? html`<span>Ch ${ch.story_position} · ${ch.title}</span>` : ''}<span>Expected head Rev ${fmtInt(cs.base_revision)}</span><span>#${cs.change_set_hash.slice(7, 19)}</span></div>
            </div>
            <form method="post" action="/p/${pid}/commits" class="actions">
              ${csrfInput(ctx.csrf)}
              <input type="hidden" name="change_set_id" value="${cs.id}">
              <input type="hidden" name="expected_revision" value="${cs.base_revision}">
              <input type="hidden" name="idempotency_key" value="${idempotencyKey}">
              <button type="submit" name="auto_sync" value="1" class="primary" ${canCommit ? '' : raw('disabled')}>Lock Canon &amp; Sync Search (Rev ${fmtInt(cs.base_revision + 1)})</button>
              <button type="submit" name="auto_sync" value="0" class="small" ${canCommit ? '' : raw('disabled')}>Lock only</button>
            </form>
          </article>`;
        }) : html`<div class="gate-note info" style="margin-top:6px"><span>No approved change sets waiting. Stage and approve a draft in Review first.</span><a href="/p/${pid}/doubt" class="button-link">Open Review →</a></div>`}
      </section>

      <section class="panel">
        <div class="section-label">LEDGER HISTORY</div>
        ${recentCommits.length ? html`<ol class="ledger-list">${recentCommits.map(c => html`<li>
          <span class="ledger-rev">${fmtInt(c.revision)}</span>
          <div><strong>${c.summary}</strong><span class="mini">${fmtTime(c.recorded_at)} · <code>${c.id.slice(0, 14)}</code> · key <code>${c.idempotency_key.slice(0, 12)}</code></span></div>
        </li>`)}</ol>` : html`<p class="muted" style="margin:0">No canonical commits yet.</p>`}
      </section>
    </section>

    <aside class="stack">
      ${panel('SEARCH & TIMELINE SYNC', html`
        <ul class="sync-list">${projections.map(p => html`<li>
          <span class="sync-dot ${p.lag === 0 ? '' : 'lag'}"></span>
          <div><strong>${p.destination}</strong><span class="mini">Applied Rev ${fmtInt(p.applied_revision)} · ${p.pending_outbox} pending</span></div>
          ${tag(p.lag === 0 ? 'Current' : `${p.lag} behind`, p.lag === 0 ? 'good' : 'warn')}
        </li>`)}</ul>
        <form method="post" action="/p/${pid}/projections/reconcile" style="margin:0">
          ${csrfInput(ctx.csrf)}
          <button type="submit" class="${totalLag > 0 ? 'primary' : ''}" style="width:100%" ${canCommit ? '' : raw('disabled')}>Sync Search &amp; Timeline</button>
        </form>`)}
      ${panel('EXPORT YOUR BOOK', html`<div class="export-tiles">
        <a href="/p/${pid}/export/book.html" class="export-tile primary"><span class="export-glyph">PDF</span><strong>Typeset book</strong><span class="mini">Print-ready edition</span></a>
        <a href="/p/${pid}/export/manuscript.md" class="export-tile"><span class="export-glyph">MD</span><strong>Markdown</strong><span class="mini">Editable manuscript</span></a>
        <a href="/p/${pid}/export/manuscript.txt" class="export-tile"><span class="export-glyph">TXT</span><strong>Plain text</strong><span class="mini">Universal format</span></a>
        <a href="/p/${pid}/export/canon.json" class="export-tile"><span class="export-glyph">JSON</span><strong>Canon data</strong><span class="mini">Facts &amp; ledger</span></a>
      </div>`)}
    </aside>
  </div>`;

  return renderPage({
    ...ctx, title: 'Canon & Export', group: 'Studio', routeId: 'commit', showJourney: true,
    heading: 'Canon & Export', intro: 'Lock approved chapters into permanent history, keep search in sync, and export your typeset book.',
    body
  });
}

function eventsPage(ctx, { events, projections }) {
  const pid = ctx.project.id;
  const canReplay = ['Owner', 'Reviewer'].includes(ctx.role);
  const body = html`
    <div class="panel">
      <div class="section-head"><h2>Append-only domain events</h2>
        <form method="post" action="/p/${pid}/projections/replay" class="inline-form">
          ${csrfInput(ctx.csrf)}
          <select name="destination" style="padding:6px 10px;font-size:12px"><option value="search_index">search_index (FTS5)</option><option value="graph_view">graph_view</option><option value="document_view">document_view</option></select>
          <button type="submit" class="small" ${canReplay ? '' : raw('disabled')}>Shadow replay view</button>
        </form>
      </div>
      ${table(['(Rev, Idx)', 'Event ID', 'Type', 'Payload', 'Recorded'],
        events.map(e => [`(${e.revision}, ${e.event_index})`, html`<code>${e.event_id}</code>`, tag(e.type, 'good'), html`<code style="font-size:10px">${e.payload_json}</code>`, fmtTime(e.recorded_at)]))}
    </div>
    <section class="panel" style="margin-top:22px">
      <div class="section-label">PROJECTION GENERATIONS</div>
      ${table(['Consumer', 'Generation', 'Applied rev', 'Updated'], projections.map(p => [p.destination, `gen ${p.generation}`, fmtInt(p.applied_revision), fmtTime(p.updated_at)]))}
    </section>`;
  return renderPage({
    ...ctx, title: 'Event History', group: 'Engine & Admin', routeId: 'events', showJourney: true,
    heading: 'Nothing lost. Nothing erased.', intro: 'Accepted events are never deleted. Projections can be replayed from the ledger at any time.',
    body
  });
}

function syllabusPage(ctx, { nodes, edges }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const byId = Object.fromEntries(nodes.map(n => [n.id, n]));
  const body = html`
    <div class="panel">
      <div class="section-head"><h2 style="margin:0">Lessons &amp; Prerequisites</h2><a href="/p/${pid}/lesson" class="button-link primary-link">Lesson Studio →</a></div>
      ${table(['Seq', 'Lesson', 'Grade', 'Status', 'Prerequisites', 'Actions'],
        nodes.map(n => {
          const prereqEdges = edges.filter(e => e.to_node_id === n.id);
          const prereqs = prereqEdges.length
            ? html`<div class="actions" style="gap:6px">${prereqEdges.map(e => html`<span class="stamp">${byId[e.from_node_id]?.title || e.from_node_id}${canEdit ? html` <form method="post" action="/p/${pid}/syllabus/edge/delete" style="display:inline;margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="from_node_id" value="${e.from_node_id}"><input type="hidden" name="to_node_id" value="${e.to_node_id}"><button type="submit" class="fact-remove-btn" title="Remove prerequisite">×</button></form>` : ''}</span>`)}</div>`
            : 'None';
          return [
            n.seq,
            html`<strong>${n.title}</strong><div class="mini">${n.objective}</div>`,
            n.grade_band,
            tag(n.status, n.status === 'ready' ? 'good' : n.status === 'locked' ? 'warn' : 'neutral'),
            prereqs,
            html`<div class="actions">
              <a href="/p/${pid}/lesson?node=${n.id}" class="button-link" style="padding:4px 10px;min-height:28px;font-size:11.5px">Edit →</a>
              ${canEdit ? html`<form method="post" action="/p/${pid}/syllabus/node/${n.id}/delete" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small danger">Remove</button></form>` : ''}
            </div>`
          ];
        }))}
    </div>
    <div class="grid2" style="margin-top:22px">
      ${panel('ADD LESSON', html`<form method="post" action="/p/${pid}/syllabus/node">
        ${csrfInput(ctx.csrf)}
        ${aiSparkBar({ scope: 'lesson_node', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, placeholder: 'Optional concept or unit topic…', buttonLabel: 'Suggest lesson', compact: true, disabled: !canEdit })}
        <div class="field" style="margin-top:12px"><label for="cn-title">Lesson title</label><input id="cn-title" name="title" required placeholder="e.g. Equal Parts"></div>
        <div class="field" style="margin-top:10px"><label for="cn-obj">Learning objective</label><input id="cn-obj" name="objective" required placeholder="What should learners master?"></div>
        <div class="field" style="margin-top:10px"><label for="cn-grade">Grade band</label><input id="cn-grade" name="grade_band" value="Grade 3"></div>
        <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>+ Add Lesson</button></div>
      </form>`)}
      ${panel('ADD PREREQUISITE LINK (CYCLE-CHECKED)', nodes.length >= 2 ? html`<form method="post" action="/p/${pid}/syllabus/edge">
        ${csrfInput(ctx.csrf)}
        <div class="field"><label for="from-n">Prerequisite lesson</label><select id="from-n" name="from_node_id">${nodes.map(n => html`<option value="${n.id}">${n.seq}. ${n.title}</option>`)}</select></div>
        <div class="field" style="margin-top:10px"><label for="to-n">Dependent lesson</label><select id="to-n" name="to_node_id">${nodes.map(n => html`<option value="${n.id}">${n.seq}. ${n.title}</option>`)}</select></div>
        <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Add Prerequisite</button></div>
      </form>` : html`<p class="muted">Add at least two lessons to define prerequisite dependencies.</p>`)}
    </div>`;
  return renderPage({
    ...ctx, title: 'Syllabus Map', group: 'Studio', routeId: 'syllabus',
    heading: 'Syllabus Map', intro: 'Order lessons into a cycle-free prerequisite graph.',
    body
  });
}

function lessonPage(ctx, { nodes, node, prereqs }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const body = node ? html`<div class="split">
    <section class="panel">
      <div class="eyebrow">LESSON ${node.seq} · ${node.grade_band}</div>
      <h2>${node.title}</h2>
      <form method="post" action="/p/${pid}/lesson/${node.id}/save">
        ${csrfInput(ctx.csrf)}
        ${aiSparkBar({ scope: 'lesson_body', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, nodeId: node.id, placeholder: 'Optional real-world example or focus…', buttonLabel: 'Draft outline', disabled: !canEdit })}
        <div class="field" style="margin-top:14px"><label for="l-obj">Learning objective</label><input id="l-obj" name="objective" value="${node.objective}" ${canEdit ? '' : raw('readonly')}></div>
        <div class="field" style="margin-top:14px"><label for="l-status">Readiness status</label><select id="l-status" name="status" ${canEdit ? '' : raw('disabled')}>${['ready', 'in_progress', 'locked'].map(s => html`<option value="${s}" ${node.status === s ? raw('selected') : ''}>${s}</option>`)}</select></div>
        <div class="field" style="margin-top:14px"><label for="l-body">Lesson text</label><textarea id="l-body" name="lesson_body" rows="8" ${canEdit ? '' : raw('readonly')}>${node.lesson_body}</textarea></div>
        <div class="actions" style="margin-top:16px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Save lesson</button></div>
      </form>
    </section>
    <aside class="stack">
      ${panel('PREREQUISITES', prereqs.length ? prereqs.map(p => kv(p.title, tag(p.status, p.status === 'ready' ? 'good' : 'warn'))) : html`<p class="muted">No prerequisites.</p>`)}
      ${panel('ALL LESSONS', nodes.map(n => html`<div class="kv"><a href="/p/${pid}/lesson?node=${n.id}">${n.seq}. ${n.title}</a>${tag(n.status, n.status === 'ready' ? 'good' : 'neutral')}</div>`))}
    </aside>
  </div>` : html`<div class="panel"><p class="muted">No curriculum lessons yet. Add your first lesson in <a href="/p/${pid}/syllabus" style="text-decoration:underline">Syllabus Map</a>.</p></div>`;
  return renderPage({
    ...ctx, title: 'Lesson Studio', group: 'Studio', routeId: 'lesson',
    heading: 'Clarity is a discipline.', intro: 'Compose lessons with explicit objectives and prerequisite readiness in view.',
    body
  });
}

function assessmentPage(ctx, { items, nodes = [] }) {
  const pid = ctx.project.id;
  const canReview = ['Owner', 'Reviewer'].includes(ctx.role);
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const body = html`<div class="stack">
    <div class="panel">
      ${table(['Question', 'Safe math check', 'Answer key', 'A11y alternative', 'Review'], items.map(it => [
        html`<strong>${it.prompt}</strong><div class="mini">Lesson: ${it.node_title}</div>`,
        it.mathCheck.ok ? tag(`Computed = ${it.mathCheck.value}`, Math.abs(it.mathCheck.value - Number(it.answer_key)) < 1e-4 ? 'good' : 'warn') : tag(`UNKNOWN: ${it.mathCheck.error}`, 'warn'),
        html`<code>${it.expression}</code> → <strong>${it.answer_key}</strong>`,
        it.a11y_alt || tag('Missing alt description', 'warn'),
        html`<form method="post" action="/p/${pid}/assessment/${it.id}/review" style="margin:0">${csrfInput(ctx.csrf)}<button type="submit" class="small ${it.reviewed_by ? '' : 'primary'}" ${canReview ? '' : raw('disabled')}>${it.reviewed_by ? '↶ Undo review' : 'Mark reviewed'}</button></form>`
      ]))}
    </div>
    ${nodes.length ? panel('ADD MATH-CHECKED ASSESSMENT', html`<form method="post" action="/p/${pid}/assessment/create">
      ${csrfInput(ctx.csrf)}
      <div class="form-grid">
        <div class="field"><label for="as-node">Target lesson</label><select id="as-node" name="node_id">${nodes.map(n => html`<option value="${n.id}">${n.seq}. ${n.title}</option>`)}</select></div>
        <div class="field"><label for="as-prompt">Question prompt</label><input id="as-prompt" name="prompt" required placeholder="e.g. Combine 1/4 and 2/4 of a bar"></div>
        <div class="field"><label for="as-expr">Arithmetic expression (checked without eval)</label><input id="as-expr" name="expression" required placeholder="e.g. 1/4 + 2/4"></div>
        <div class="field"><label for="as-key">Expected numeric answer</label><input id="as-key" name="answer_key" required placeholder="e.g. 0.75"></div>
      </div>
      <div class="field" style="margin-top:10px"><label for="as-alt">Accessibility alt description</label><input id="as-alt" name="a11y_alt" placeholder="Describe any visual fraction bar or diagram"></div>
      <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>+ Add Assessment</button></div>
    </form>`) : ''}
  </div>`;
  return renderPage({
    ...ctx, title: 'Assessments', group: 'Studio', routeId: 'assessment',
    heading: 'Evidence of understanding.', intro: 'Restricted arithmetic parser recomputes supported answer keys safely; accessibility descriptions are explicit.',
    body
  });
}

function teamPage(ctx, { members, audits }) {
  const pid = ctx.project.id;
  const isOwner = ctx.role === 'Owner';
  const body = html`<div class="split">
    <section class="stack">
      <div class="panel">
        <div class="section-label">WORKSPACE MEMBERS</div>
        ${table(['Person', 'Email', 'Role', 'Actions'], members.map(m => [
          m.name, m.email, tag(m.role, m.role === 'Owner' || m.role === 'Reviewer' ? 'good' : 'neutral'),
          html`<div class="actions">
            <form method="post" action="/p/${pid}/team/role" class="inline-form">${csrfInput(ctx.csrf)}<input type="hidden" name="user_id" value="${m.user_id}"><select name="role" style="padding:4px 8px;font-size:12px" ${isOwner ? '' : raw('disabled')}>${['Owner', 'Reviewer', 'Editor', 'Reader'].map(r => html`<option value="${r}" ${m.role === r ? raw('selected') : ''}>${r}</option>`)}</select><button type="submit" class="small" ${isOwner ? '' : raw('disabled')}>Save</button></form>
            ${isOwner && m.user_id !== ctx.user.id ? html`<form method="post" action="/p/${pid}/team/remove" style="margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="user_id" value="${m.user_id}"><button type="submit" class="small danger">Remove</button></form>` : ''}
          </div>`
        ]))}
      </div>
      ${panel('ADD COLLABORATOR', html`<form method="post" action="/p/${pid}/team/invite">
        ${csrfInput(ctx.csrf)}
        <div class="form-grid">
          <div class="field"><label for="inv-name">Full name</label><input id="inv-name" name="name" required placeholder="Collaborator name"></div>
          <div class="field"><label for="inv-email">Email</label><input id="inv-email" name="email" type="email" required placeholder="teammate@domain.com"></div>
          <div class="field"><label for="inv-pw">Initial password (if new user)</label><input id="inv-pw" name="password" type="password" minlength="6" placeholder="Min 6 characters"></div>
          <div class="field"><label for="inv-role">Role</label><select id="inv-role" name="role"><option value="Reviewer">Reviewer (can approve &amp; lock canon)</option><option value="Editor">Editor (can draft &amp; edit only)</option><option value="Reader">Reader (read-only)</option><option value="Owner">Owner (full access)</option></select></div>
        </div>
        <div class="actions" style="margin-top:14px"><button type="submit" class="primary" ${isOwner ? '' : raw('disabled')}>+ Add to Workspace</button></div>
      </form>`)}
    </section>
    ${panel('AUDIT LOG', table(['Action', 'Actor', 'When'], audits.map(a => [html`<code>${a.action}</code>`, a.actor_name || a.actor_id, fmtTime(a.created_at)])))}
  </div>`;
  return renderPage({
    ...ctx, title: 'Team & Roles', group: 'Engine & Admin', routeId: 'team',
    heading: 'Team & Permissions', intro: 'Add collaborators and enforce approval boundaries on the server.',
    body
  });
}

function economicsPage(ctx, { entries, totals }) {
  const body = html`
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Budget Ceiling</div><div class="kpi-value">${money(ctx.project.budget_limit_micros)}</div><div class="kpi-sub"><a href="/p/${ctx.project.id}/settings" style="text-decoration:underline">Adjust in Settings →</a></div></div>
      <div class="kpi-card"><div class="kpi-label">Net Ledger Spend</div><div class="kpi-value">${money(totals.net_micros)}</div><div class="kpi-sub">Free-tier &amp; local runs = $0.00</div></div>
      <div class="kpi-card"><div class="kpi-label">Input Tokens</div><div class="kpi-value">${fmtInt(totals.tokens_in)}</div><div class="kpi-sub">Context &amp; Blueprint prompts</div></div>
      <div class="kpi-card"><div class="kpi-label">Output Tokens</div><div class="kpi-value">${fmtInt(totals.tokens_out)}</div><div class="kpi-sub">Generated prose &amp; rewrites</div></div>
    </div>
    <div class="panel">
      ${table(['Kind', 'Provider', 'Run', 'Tokens in/out', 'Amount', 'Recorded'],
        entries.map(e => [tag(e.entry_kind, e.entry_kind === 'settlement' ? 'good' : 'neutral'), e.provider, e.run_id || '—', `${fmtInt(e.tokens_in)} / ${fmtInt(e.tokens_out)}`, money(e.amount_micros), fmtTime(e.created_at)]))}
    </div>`;
  return renderPage({
    ...ctx, title: 'Usage', group: 'Engine & Admin', routeId: 'economics',
    heading: 'Every token accounted for.', intro: 'Token and spend ledger separating reservations, settlements, and releases.',
    body
  });
}

function publishPage(ctx, { chapters, maxLag, allCommitted, blueprint = {} }) {
  const pid = ctx.project.id;
  const verifiedReady = allCommitted && maxLag === 0;
  const body = html`<div class="split">
    <section class="panel">
      <div class="eyebrow">SERVER-GENERATED EXPORTS · ${(blueprint.font_style || 'literary').toUpperCase()} / ${(blueprint.sheet_style || 'vellum').toUpperCase()}</div>
      <h2>Download from canonical &amp; draft state.</h2>
      <div class="export-tiles" style="margin-top:16px">
        <a href="/p/${pid}/export/book.html" class="export-tile primary"><span class="export-glyph">PDF</span><strong>Typeset Book Edition</strong><span class="mini">Uses ${blueprint.font_style || 'literary'} on ${blueprint.sheet_style || 'vellum'}</span></a>
        <a href="/p/${pid}/export/manuscript.md" class="export-tile"><span class="export-glyph">MD</span><strong>Markdown (.md)</strong><span class="mini">Clean chapter headings</span></a>
        <a href="/p/${pid}/export/manuscript.txt" class="export-tile"><span class="export-glyph">TXT</span><strong>Plain Text (.txt)</strong><span class="mini">Archival manuscript</span></a>
        <a href="/p/${pid}/export/canon.json" class="export-tile"><span class="export-glyph">JSON</span><strong>Canon &amp; Facts (.json)</strong><span class="mini">Ledger + reports (<a href="/p/${pid}/export/reports.json" style="text-decoration:underline">reports</a>)</span></a>
      </div>
      <div class="rule"></div>
      <div class="eyebrow">POLICY-GATED VERIFIED EDITION</div>
      <p>${verifiedReady ? 'All chapters are committed and projections are reconciled. Ready for verified manifest export.' : 'Verified publication is held until all chapters are committed to canon and projection lag is 0.'}</p>
      <a href="/p/${pid}/export/release-manifest.json" class="button-link ${verifiedReady ? 'primary-link' : ''}" ${verifiedReady ? '' : raw('aria-disabled="true" style="opacity:.45;pointer-events:none"')}>Download verified release manifest</a>
    </section>
    ${panel('CHAPTER READINESS', table(['Ch', 'Title', 'Words', 'Status'], chapters.map(c => {
      const w = (c.latest_content || '').trim() ? (c.latest_content || '').trim().split(/\s+/).length : 0;
      const goal = c.target_words > 0 ? c.target_words : (blueprint.target_chapter_words || 1200);
      return [c.story_position, html`<a href="/p/${pid}/manuscript?chapter=${c.id}">${c.title}</a>`, `${fmtInt(w)} / ${fmtInt(goal)}w`, tag(c.status, c.status === 'committed' ? 'good' : 'neutral')];
    })))}
  </div>`;
  return renderPage({
    ...ctx, title: 'Exports', group: 'Engine & Admin', routeId: 'publish', showJourney: true,
    heading: 'A work ready to leave.', intro: 'Draft exports are explicitly labeled; verified manifests enforce commit and sync gates.',
    body
  });
}

function settingsPage(ctx, { provider }) {
  const pid = ctx.project.id;
  const isOwner = ctx.role === 'Owner';
  const bp = ctx.pulse?.blueprint || {};
  const body = html`<div class="split">
    <div class="stack">
      <section class="panel">
        <div class="section-label">PROJECT SETTINGS</div>
        <form method="post" action="/p/${pid}/settings">
          ${csrfInput(ctx.csrf)}
          <div class="field"><label for="s-title">Project title</label><input id="s-title" name="title" value="${ctx.project.title}" ${isOwner ? '' : raw('readonly')}></div>
          <div class="field" style="margin-top:14px"><label for="s-budget">Budget ceiling (USD)</label><input id="s-budget" name="budgetDollars" type="number" step="0.50" value="${(ctx.project.budget_limit_micros / 1e6).toFixed(2)}" ${isOwner ? '' : raw('readonly')}></div>
          <div class="actions" style="margin-top:18px"><button type="submit" class="primary" ${isOwner ? '' : raw('disabled')}>Save settings</button></div>
        </form>
      </section>
      <section class="panel">
        <div class="section-label" style="color:var(--stamp-bronze)">WORKSPACE RESET &amp; ARCHIVE</div>
        <p style="font-size:13.5px;color:var(--ink-soft)">Restart this workspace back to Chapter 1 &amp; Revision 1, or remove the project. Accidental resets or deletions can be restored immediately from the session Undo bar.</p>
        <form method="post" action="/p/${pid}/restart" style="margin-top:14px">
          ${csrfInput(ctx.csrf)}
          <div class="field">
            <label for="settings-restart-title">New book title (optional)</label>
            <input id="settings-restart-title" name="new_title" placeholder="Leave blank to keep &quot;${ctx.project.title}&quot;" ${isOwner ? '' : raw('disabled')}>
          </div>
          <div class="field" style="margin-top:10px">
            <label for="settings-restart-scope">Restart scope</label>
            <select id="settings-restart-scope" name="keep_world" ${isOwner ? '' : raw('disabled')}>
              <option value="1">Keep Blueprint, World Bible &amp; Rules (Recommended)</option>
              <option value="0">Wipe Everything to Blank Slate</option>
            </select>
          </div>
          <div class="actions" style="margin-top:12px">
            <button type="submit" class="primary" ${isOwner ? '' : raw('disabled')}>Restart Story from Chapter 1</button>
          </div>
        </form>
        <div class="rule"></div>
        <form method="post" action="/p/${pid}/delete">
          ${csrfInput(ctx.csrf)}
          <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:var(--ink-deep)">
            <input type="checkbox" name="confirm_delete" value="1" required ${isOwner ? '' : raw('disabled')}>
            <span>Confirm removal of <strong>${ctx.project.title}</strong> from your active bookshelf</span>
          </label>
          <div class="actions" style="margin-top:12px">
            <button type="submit" class="danger" ${isOwner ? '' : raw('disabled')}>Delete Workspace</button>
          </div>
        </form>
      </section>
    </div>
    <aside class="stack">
      ${panel('WORKSPACE PULSE & TYPOGRAPHY', html`
        ${kv('Canonical head', `Revision ${fmtInt(ctx.project.canonical_revision)}`)}
        ${kv('World Bible', `${fmtInt(ctx.pulse?.entityCount || 0)} entities · ${fmtInt(ctx.pulse?.factCount || 0)} active facts`)}
        ${kv('Active guardrails', `${fmtInt(ctx.pulse?.ruleCount || 0)} enabled rules`)}
        ${ctx.project.domain === 'narrative' ? html`
          ${kv('Default chapter goal', `${fmtInt(bp.target_chapter_words || 1200)} words`)}
          ${kv('Manuscript style', `${bp.font_style || 'literary'} · ${bp.sheet_style || 'vellum'}`)}
          <div class="actions" style="margin-top:14px">
            <a href="/p/${pid}/blueprint" class="button-link">Edit Blueprint &amp; Sheet Defaults →</a>
          </div>
        ` : ''}
        ${ctx.lastUndo ? html`<div class="rule" style="margin:14px 0"></div>
          <form method="post" action="/undo" style="margin:0">
            ${csrfInput(ctx.csrf)}
            <input type="hidden" name="undo_id" value="${ctx.lastUndo.id}">
            <input type="hidden" name="return_to" value="/p/${pid}/settings">
            <button type="submit" class="small" style="width:100%">↶ Undo: ${ctx.lastUndo.label}</button>
          </form>` : ''}
      `)}
      ${panel('SERVER SECURITY & AI ENGINE', html`
        ${kv('Session storage', 'SQLite + HttpOnly SameSite=Lax cookie')}
        ${kv('CSRF protection', 'Per-session token verified on every POST')}
        ${kv('AI provider', provider.label)}
        ${kv('Credentials in browser', 'Never — server SQLite / env only')}
        <div class="actions" style="margin-top:16px">
          ${isOwner ? html`<button type="button" class="small primary" data-open-drawer="drawer-cloud-ai">Manage AI &amp; Local Llama…</button>` : ''}
          <form method="post" action="/tips/reset" style="margin:0">${csrfInput(ctx.csrf)}<input type="hidden" name="return_to" value="/p/${pid}/settings"><button type="submit" class="small">Restore section pointers</button></form>
        </div>
      `)}
    </aside>
  </div>`;
  return renderPage({
    ...ctx, title: 'Settings', group: 'Engine & Admin', routeId: 'settings',
    heading: 'Workspace Settings', intro: 'Project policy, spending caps, and server-side integration status.',
    body
  });
}

module.exports = { consolePage, rulesPage, validationPage, doubtPage, commitPage, eventsPage, syllabusPage, lessonPage, assessmentPage, teamPage, economicsPage, publishPage, settingsPage };
