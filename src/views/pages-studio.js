'use strict';
const { html, raw } = require('../html');
const { fmtInt, wordCount } = require('../util');
const { renderPage, tag, panel, kv, csrfInput, aiSparkBar } = require('./layout');

function blueprintPage(ctx, { blueprint }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const bp = blueprint;
  const sum = (bp.mix_action + bp.mix_dialogue + bp.mix_description + bp.mix_interiority) || 1;
  const pct = v => ((v / sum) * 100).toFixed(1);

  const povs = ['Close Third', 'First Person', 'Omniscient', 'Multiple POV'];
  const tenses = ['Past', 'Present'];
  const audiences = ['Adult', 'Young Adult', 'Middle Grade', 'Academic / General'];
  const fontStyles = [
    ['literary', 'Literary Serif (Newsreader / Georgia)'],
    ['garamond', 'Classical Book (Palatino / Book Antiqua)'],
    ['humanist', 'Editorial Sans (Clean Modern)'],
    ['typewriter', 'Archival Draft (Monospace)']
  ];
  const sheetStyles = [
    ['vellum', 'Warm Vellum Rag'],
    ['ruled', 'Ruled Manuscript Folio'],
    ['linen', 'Antiqued Archival Parchment'],
    ['minimal', 'Pure Minimal Broadsheet']
  ];

  const body = html`<div class="split">
    <section class="panel">
      <div class="section-head">
        <div><div class="eyebrow">BOOK BLUEPRINT &amp; STYLE CONTRACT</div><h2 style="margin:0">Control every narrative parameter</h2></div>
        ${tag(`${bp.target_chapter_words} words / ch`, 'good')}
      </div>
      <form method="post" action="/p/${pid}/blueprint">
        ${csrfInput(ctx.csrf)}
        ${aiSparkBar({ scope: 'blueprint', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, placeholder: 'Optional genre, tone, or literary influence…', buttonLabel: 'Suggest blueprint', disabled: !canEdit })}
        ${canEdit ? html`<div class="spark-preset-chips" style="margin-top:8px">
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="xianxia immortal cultivation & Dao tribulation">Xianxia</button>
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="xuanhuan eastern fantasy, bloodlines & sect warfare">Xuanhuan / Cultivation</button>
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="litrpg system dungeon & class progression">LitRPG / System</button>
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="epic high fantasy & hard magic costs">Epic Fantasy</button>
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="slow-burn romantasy & court politics">Romantasy</button>
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="grounded hard science fiction & space opera">Hard Sci-Fi</button>
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="taut atmospheric detective noir">Mystery / Noir</button>
          <button type="button" class="chip" data-spark-scope="blueprint" data-spark-preset="claustrophobic supernatural horror & gothic dread">Horror / Gothic</button>
        </div>` : ''}
        <div class="form-grid" style="margin-top:16px">
          <div class="field"><label for="bp-genre">Genre</label><input id="bp-genre" name="genre" value="${bp.genre}" placeholder="e.g. Literary Fantasy, Mystery, Sci-Fi" ${canEdit ? '' : raw('readonly')}></div>
          <div class="field"><label for="bp-aud">Audience</label><select id="bp-aud" name="audience" ${canEdit ? '' : raw('disabled')}>${audiences.map(a => html`<option value="${a}" ${bp.audience === a ? raw('selected') : ''}>${a}</option>`)}</select></div>
          <div class="field"><label for="bp-pov">Point of View (POV)</label><select id="bp-pov" name="pov" ${canEdit ? '' : raw('disabled')}>${povs.map(p => html`<option value="${p}" ${bp.pov === p ? raw('selected') : ''}>${p}</option>`)}</select></div>
          <div class="field"><label for="bp-tense">Tense</label><select id="bp-tense" name="tense" ${canEdit ? '' : raw('disabled')}>${tenses.map(t => html`<option value="${t}" ${bp.tense === t ? raw('selected') : ''}>${t}</option>`)}</select></div>
        </div>

        <div class="form-grid" style="margin-top:14px">
          <div class="field"><label for="bp-tone">Prose Tone &amp; Voice</label><input id="bp-tone" name="tone" value="${bp.tone}" placeholder="e.g. Spare, atmospheric, tense" ${canEdit ? '' : raw('readonly')}></div>
          <div class="field">
            <label for="bp-words">Default Words per Chapter (100–10,000)</label>
            <input id="bp-words" name="target_chapter_words" type="number" min="100" max="10000" step="50" value="${bp.target_chapter_words}" ${canEdit ? '' : raw('readonly')}>
          </div>
          <div class="field">
            <label for="bp-font">Default Manuscript Font Style</label>
            <select id="bp-font" name="font_style" ${canEdit ? '' : raw('disabled')}>${fontStyles.map(([val, lbl]) => html`<option value="${val}" ${(bp.font_style || 'literary') === val ? raw('selected') : ''}>${lbl}</option>`)}</select>
          </div>
          <div class="field">
            <label for="bp-sheet">Default Manuscript Sheet Style</label>
            <select id="bp-sheet" name="sheet_style" ${canEdit ? '' : raw('disabled')}>${sheetStyles.map(([val, lbl]) => html`<option value="${val}" ${(bp.sheet_style || 'vellum') === val ? raw('selected') : ''}>${lbl}</option>`)}</select>
          </div>
        </div>

        <div class="field" style="margin-top:14px">
          <label for="bp-premise">Core Book Premise</label>
          <textarea id="bp-premise" name="premise" rows="3" placeholder="Summarize the central conflict, stakes, and world premise…" ${canEdit ? '' : raw('readonly')}>${bp.premise}</textarea>
        </div>

        <div class="rule"></div>
        <div class="eyebrow">PACING &amp; TEXTURE MIX</div>
        <div class="mix-bar" aria-label="Pacing mix distribution">
          <div class="mix-seg action" style="flex-grow:${pct(bp.mix_action)}"></div>
          <div class="mix-seg dialogue" style="flex-grow:${pct(bp.mix_dialogue)}"></div>
          <div class="mix-seg description" style="flex-grow:${pct(bp.mix_description)}"></div>
          <div class="mix-seg interiority" style="flex-grow:${pct(bp.mix_interiority)}"></div>
        </div>
        <div class="mix-legend">
          <span><i class="mix-dot" style="background:#6d4728"></i>Action <strong id="mix-val-action">${bp.mix_action}%</strong></span>
          <span><i class="mix-dot" style="background:#284a2d"></i>Dialogue <strong id="mix-val-dialogue">${bp.mix_dialogue}%</strong></span>
          <span><i class="mix-dot" style="background:#9a6b24"></i>Description <strong id="mix-val-description">${bp.mix_description}%</strong></span>
          <span><i class="mix-dot" style="background:#4a3f37"></i>Interiority <strong id="mix-val-interiority">${bp.mix_interiority}%</strong></span>
        </div>

        <div class="form-grid">
          <div class="field"><label for="mix-action">Action</label><input id="mix-action" name="mix_action" type="range" min="0" max="100" value="${bp.mix_action}" data-mix="action" ${canEdit ? '' : raw('disabled')}></div>
          <div class="field"><label for="mix-dialogue">Dialogue</label><input id="mix-dialogue" name="mix_dialogue" type="range" min="0" max="100" value="${bp.mix_dialogue}" data-mix="dialogue" ${canEdit ? '' : raw('disabled')}></div>
          <div class="field"><label for="mix-description">Description</label><input id="mix-description" name="mix_description" type="range" min="0" max="100" value="${bp.mix_description}" data-mix="description" ${canEdit ? '' : raw('disabled')}></div>
          <div class="field"><label for="mix-interiority">Interiority</label><input id="mix-interiority" name="mix_interiority" type="range" min="0" max="100" value="${bp.mix_interiority}" data-mix="interiority" ${canEdit ? '' : raw('disabled')}></div>
        </div>

        <div class="rule"></div>
        <div class="form-grid">
          <div class="field"><label for="bp-motifs">Protected Motifs (preserve verbatim)</label><input id="bp-motifs" name="protected_motifs" value="${bp.protected_motifs}" placeholder="e.g. the bell, salt flats" ${canEdit ? '' : raw('readonly')}></div>
          <div class="field"><label for="bp-banned">Banned Phrases (checked deterministically)</label><input id="bp-banned" name="banned_phrases" value="${bp.banned_phrases}" placeholder="comma-separated clichés to block" ${canEdit ? '' : raw('readonly')}></div>
        </div>

        <div class="actions" style="margin-top:22px">
          <button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Save Blueprint</button>
          <a href="/p/${pid}/architect" class="button-link">Plan Chapter Beats →</a>
        </div>
      </form>
    </section>

    <aside class="stack">
      ${panel('COMPILED VOICE CONTRACT', html`
        <p class="muted">Every chapter generation and AI span rewrite compiles these exact constraints into the system contract:</p>
        ${kv('POV & Tense', `${bp.pov} · ${bp.tense}`)}
        ${kv('Audience', bp.audience)}
        ${kv('Target length', `~${bp.target_chapter_words} words`)}
        ${kv('Banned checks', bp.banned_phrases ? `${bp.banned_phrases.split(',').filter(s => s.trim()).length} active` : 'None')}
        <div class="callout" style="margin-top:14px">Any phrase listed under <strong>Banned Phrases</strong> is verified deterministically during Continuity Checks—independent of the AI.</div>
      `)}
    </aside>
  </div>`;

  return renderPage({
    ...ctx, title: 'Blueprint', group: 'Studio', routeId: 'blueprint', showJourney: true,
    heading: 'Book Blueprint & Voice', intro: 'Define genre, POV, tense, pacing mix, length, and banned phrases enforced across every chapter.',
    body
  });
}

function tensionCurveSvg(chapters, activeChapterId) {
  if (!chapters.length) return '';
  const w = 720, h = 150, padX = 36, padY = 24;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  const pts = chapters.map((c, idx) => {
    const x = chapters.length === 1 ? w / 2 : padX + (idx / (chapters.length - 1)) * innerW;
    const t = Math.min(10, Math.max(1, Number(c.target_tension) || 5));
    const y = padY + innerH - ((t - 1) / 9) * innerH;
    return { x, y, ch: c, t };
  });
  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const dots = pts.map(p => {
    const active = p.ch.id === activeChapterId;
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${active ? 6 : 4}" fill="${active ? 'var(--stamp-walnut)' : 'var(--stamp-sage)'}"/>
      <text x="${p.x.toFixed(1)}" y="${(h - 6)}" text-anchor="middle">Ch ${p.ch.story_position}</text>`;
  }).join('');

  return raw(`<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Chapter target tension curve">
    <rect width="${w}" height="${h}" fill="var(--vellum)" stroke="var(--line)" rx="6"/>
    <line x1="${padX}" y1="${padY}" x2="${w - padX}" y2="${padY}" stroke="var(--line)" stroke-dasharray="3 3"/>
    <line x1="${padX}" y1="${padY + innerH / 2}" x2="${w - padX}" y2="${padY + innerH / 2}" stroke="var(--line)" stroke-dasharray="3 3"/>
    <line x1="${padX}" y1="${padY + innerH}" x2="${w - padX}" y2="${padY + innerH}" stroke="var(--line)"/>
    ${pts.length > 1 ? `<path d="${pathD}" fill="none" stroke="var(--stamp-walnut)" stroke-width="2"/>` : ''}
    ${dots}
    <text x="10" y="${padY + 4}">10</text>
    <text x="14" y="${padY + innerH + 4}">1</text>
  </svg>`);
}

function architectPage(ctx, { chapters, chapter, beats, entities, facts, arcs, blueprint }) {
  const pid = ctx.project.id;
  const canEdit = ['Owner', 'Editor'].includes(ctx.role);
  const canRun = ['Owner', 'Editor', 'Reviewer'].includes(ctx.role);

  if (!chapter) {
    return renderPage({
      ...ctx, title: 'Chapter Plan', group: 'Studio', routeId: 'architect', showJourney: true,
      heading: 'Chapter Beat Architect', intro: 'Create a chapter first to structure its scene metadata and beats.',
      body: html`<div class="empty-card"><h2>No chapters yet</h2><p>Add your first chapter in Overview, then return here to design its beats.</p><a href="/p/${pid}/folio" class="button-link primary-link">Go to Overview →</a></div>`
    });
  }

  const body = html`
    <div class="toolbar" style="margin-bottom:18px">
      <div class="actions">
        ${chapters.map(c => html`<a href="/p/${pid}/architect?chapter=${c.id}" class="button-link ${c.id === chapter.id ? 'primary-link' : ''}" style="min-height:34px;padding:6px 12px">Ch ${c.story_position}: ${c.title}</a>`)}
      </div>
      <div class="actions">
        <button type="button" class="button-link" style="min-height:34px;padding:6px 12px" data-open-drawer="drawer-chapter-manage" ${canEdit ? '' : raw('disabled')}>Reset / Delete Chapter</button>
        <a href="/p/${pid}/folio" class="mini">+ Add Chapter</a>
      </div>
    </div>

    <div class="split">
      <div class="stack">
        <section class="panel">
          <div class="section-head"><div><div class="eyebrow">SCENE METADATA · CHAPTER ${chapter.story_position}</div><h2 style="margin:0">${chapter.title}</h2></div>${tag(`Tension ${chapter.target_tension || 5}/10`, 'neutral')}</div>
          <form method="post" action="/p/${pid}/chapters/meta">
            ${csrfInput(ctx.csrf)}
            <input type="hidden" name="chapter_id" value="${chapter.id}">
            <div class="form-grid">
              <div class="field"><label for="cm-title">Chapter title</label><input id="cm-title" name="title" value="${chapter.title}" required ${canEdit ? '' : raw('readonly')}></div>
              <div class="field"><label for="cm-pov">POV override (optional)</label><input id="cm-pov" name="pov" value="${chapter.pov}" placeholder="${blueprint.pov}" ${canEdit ? '' : raw('readonly')}></div>
              <div class="field"><label for="cm-loc">Location / setting</label><input id="cm-loc" name="location" value="${chapter.location}" placeholder="e.g. North Harbor" ${canEdit ? '' : raw('readonly')}></div>
              <div class="field"><label for="cm-tod">Time of day</label><input id="cm-tod" name="time_of_day" value="${chapter.time_of_day || ''}" placeholder="e.g. Dusk, storm rising" ${canEdit ? '' : raw('readonly')}></div>
              <div class="field"><label for="cm-words">Chapter word goal (blank = Blueprint ${blueprint.target_chapter_words}w)</label><input id="cm-words" name="target_words" type="number" min="50" max="15000" step="50" value="${chapter.target_words > 0 ? chapter.target_words : ''}" placeholder="${blueprint.target_chapter_words}" ${canEdit ? '' : raw('readonly')}></div>
              <div class="field"><label for="cm-ten">Target tension (1–10)</label><input id="cm-ten" name="target_tension" type="range" min="1" max="10" value="${chapter.target_tension || 5}" ${canEdit ? '' : raw('disabled')}></div>
            </div>
            <div class="actions" style="margin-top:14px">
              <button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>Save Scene Metadata</button>
            </div>
          </form>
        </section>

        <section class="panel">
          <div class="section-head"><h2 style="margin:0">Ordered Scene Beats (${beats.length})</h2><span class="mini">Injected in exact order during AI generation</span></div>
          ${beats.length ? html`<div class="beat-list">${beats.map((b, i) => html`
            <div class="beat-card">
              <div class="beat-num">${b.seq}</div>
              <div>
                <strong style="font-size:15px">${b.title}</strong>
                ${b.detail ? html`<p style="margin:4px 0 0;font-size:13px;color:var(--muted)">${b.detail}</p>` : ''}
                <div class="beat-meta">
                  <span class="tension-pill">Tension ${b.target_tension}/10</span>
                  ${b.characters_text ? html`<span class="stamp canon">${b.characters_text}</span>` : ''}
                  ${b.items_text ? html`<span class="stamp">${b.items_text}</span>` : ''}
                </div>
              </div>
              <div class="actions" style="flex-direction:column;gap:4px">
                <form method="post" action="/p/${pid}/beats/${b.id}/move" style="margin:0">
                  ${csrfInput(ctx.csrf)}<input type="hidden" name="chapter_id" value="${chapter.id}"><input type="hidden" name="direction" value="up">
                  <button type="submit" class="small" ${i === 0 || !canEdit ? raw('disabled') : ''}>↑</button>
                </form>
                <form method="post" action="/p/${pid}/beats/${b.id}/move" style="margin:0">
                  ${csrfInput(ctx.csrf)}<input type="hidden" name="chapter_id" value="${chapter.id}"><input type="hidden" name="direction" value="down">
                  <button type="submit" class="small" ${i === beats.length - 1 || !canEdit ? raw('disabled') : ''}>↓</button>
                </form>
                <form method="post" action="/p/${pid}/beats/${b.id}/delete" style="margin:0">
                  ${csrfInput(ctx.csrf)}<input type="hidden" name="chapter_id" value="${chapter.id}">
                  <button type="submit" class="small danger" ${canEdit ? '' : raw('disabled')}>×</button>
                </form>
              </div>
            </div>`)}</div>` : html`<p class="muted">No beats added yet. Add your first scene beat below so AI Draft follows your exact plot structure.</p>`}

          <div class="rule"></div>
          <div class="eyebrow">ADD SCENE BEAT</div>
          <form method="post" action="/p/${pid}/beats/create">
            ${csrfInput(ctx.csrf)}
            <input type="hidden" name="chapter_id" value="${chapter.id}">
            ${aiSparkBar({ scope: 'beat', url: `/p/${pid}/ai/ideate`, csrf: ctx.csrf, chapterId: chapter.id, placeholder: 'Optional beat turn (e.g. clue uncovered, alliance tested)…', buttonLabel: 'Suggest next beat', disabled: !canEdit })}
            ${canEdit ? html`<div class="spark-preset-chips" style="margin-top:8px">
              <button type="button" class="chip" data-spark-scope="beat" data-spark-preset="cultivation realm breakthrough & heavenly tribulation">Realm Breakthrough</button>
              <button type="button" class="chip" data-spark-scope="beat" data-spark-preset="litrpg dungeon boss phase shift & skill unlock">Dungeon / Boss Raid</button>
              <button type="button" class="chip" data-spark-scope="beat" data-spark-preset="slow-burn romantic tension & guarded confession">Slow-Burn Tension</button>
              <button type="button" class="chip" data-spark-scope="beat" data-spark-preset="physical clue & alibi contradiction revealed">Clue &amp; Alibi</button>
              <button type="button" class="chip" data-spark-scope="beat" data-spark-preset="creeping supernatural dread & containment failure">Creeping Dread</button>
              <button type="button" class="chip" data-spark-scope="beat" data-spark-preset="fragile alliance tested under pressure">Alliance Tested</button>
              <button type="button" class="chip" data-spark-scope="beat" data-spark-preset="unexpected reversal & chapter cliffhanger">Cliffhanger Turn</button>
            </div>` : ''}
            <div class="form-grid" style="margin-top:14px">
              <div class="field"><label for="bt-title">Beat title</label><input id="bt-title" name="title" required placeholder="e.g. The witness arrives at the gate"></div>
              <div class="field"><label for="bt-ten">Beat tension (1–10)</label><input id="bt-ten" name="target_tension" type="number" min="1" max="10" value="${chapter.target_tension || 5}"></div>
              <div class="field"><label for="bt-chars">Characters present</label><input id="bt-chars" name="characters_text" placeholder="${entities.filter(e => e.kind === 'Character').slice(0, 3).map(e => e.canonical_name).join(', ') || 'e.g. Mara, Elder Lin'}"></div>
              <div class="field"><label for="bt-items">Items / places involved</label><input id="bt-items" name="items_text" placeholder="${entities.filter(e => e.kind !== 'Character').slice(0, 3).map(e => e.canonical_name).join(', ') || 'e.g. Lantern, Salt bridge'}"></div>
            </div>
            <div class="field" style="margin-top:10px"><label for="bt-detail">Beat instructions &amp; emotional turn</label><textarea id="bt-detail" name="detail" rows="2" placeholder="What happens, what changes, and what stays unsaid…"></textarea></div>
            <div class="actions" style="margin-top:12px"><button type="submit" class="primary" ${canEdit ? '' : raw('disabled')}>+ Add Beat</button></div>
          </form>
        </section>

        <section class="panel">
          <div class="eyebrow">BOOK TENSION CURVE</div>
          ${tensionCurveSvg(chapters, chapter.id)}
        </section>
      </div>

      <aside class="stack">
        ${panel('READY TO GENERATE', html`
          ${kv('Blueprint POV / Tense', `${blueprint.pov} · ${blueprint.tense}`)}
          ${kv('Target length', `~${chapter.target_words > 0 ? chapter.target_words : blueprint.target_chapter_words} words`)}
          ${kv('Planned beats', String(beats.length))}
          ${kv('Active facts (Ch ' + chapter.story_position + ')', String(facts.length))}
          ${kv('Gated arcs', String(arcs.filter(a => chapter.story_position < a.payoff_unlock_at).length))}
          <form method="post" action="/p/${pid}/runs/start" style="margin-top:16px">
            ${csrfInput(ctx.csrf)}
            <input type="hidden" name="chapter_id" value="${chapter.id}">
            <input type="hidden" name="max_attempts" value="3">
            <button type="submit" class="primary" style="width:100%" ${canRun ? '' : raw('disabled')}>Generate Chapter from Beats →</button>
          </form>
          <a href="/p/${pid}/manuscript?chapter=${chapter.id}" class="button-link" style="width:100%;margin-top:8px">Open Write Studio</a>
        `)}
        ${panel('CANON LOCKS AT CH ' + chapter.story_position, facts.length
          ? facts.map(f => kv(`${f.subject_name} · ${f.predicate}`, tag(f.object_value, ['destroyed', 'dead'].includes(f.object_value.toLowerCase()) ? 'warn' : 'good')))
          : html`<p class="mini">No canon facts active at chapter ${chapter.story_position}. <a href="/p/${pid}/lore" style="text-decoration:underline">Add in World →</a></p>`)}
      </aside>
    </div>

    <div class="slide-drawer" id="drawer-chapter-manage" hidden role="dialog" aria-modal="true" aria-label="Manage or reset chapter">
      <section class="drawer-panel">
        <div class="modal-head">
          <h2>Manage Chapter ${chapter.story_position}</h2>
          <button type="button" data-close-drawer aria-label="Close">×</button>
        </div>
        <p class="muted" style="font-size:13px">${chapter.title} · ${beats.length} beat(s)</p>
        <div class="panel" style="margin-top:14px">
          <div class="eyebrow">CLEAR CHAPTER DRAFT</div>
          <p style="font-size:13px;color:var(--ink-soft)">Restart this chapter from a fresh blank draft so you can regenerate from new beats.</p>
          <form method="post" action="/p/${pid}/chapters/${chapter.id}/reset">
            ${csrfInput(ctx.csrf)}
            <input type="hidden" name="return_to" value="/p/${pid}/architect?chapter=${chapter.id}">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--ink-deep);margin:10px 0">
              <input type="checkbox" name="clear_beats" value="1">
              <span>Also clear all planned scene beats for Chapter ${chapter.story_position}</span>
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
    ...ctx, title: 'Chapter Plan', group: 'Studio', routeId: 'architect', showJourney: true,
    heading: 'Chapter Beat Architect', intro: 'Design scene metadata, ordered plot beats, and tension targets before generating prose.',
    body
  });
}

function bookEditionHtml({ project, blueprint, chapters }) {
  const totalWords = chapters.reduce((s, c) => s + wordCount(c.prose || ''), 0);
  const fontMap = {
    literary: "Georgia, 'Times New Roman', serif",
    garamond: "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
    humanist: "'Inter', 'Segoe UI', system-ui, sans-serif",
    typewriter: "'JetBrains Mono', 'Courier New', monospace"
  };
  const sheetBgMap = {
    vellum: '#fffefb',
    ruled: '#fffdf8',
    linen: '#f8f2e4',
    minimal: '#ffffff'
  };
  const chosenFont = fontMap[blueprint?.font_style] || fontMap.literary;
  const chosenPaper = sheetBgMap[blueprint?.sheet_style] || sheetBgMap.vellum;
  return '<!doctype html>\n' + html`<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${project.title} — Typeset Edition</title>
  <style>
    body { margin: 0; background: #f4f1ea; color: #181d18; font: 17px/1.85 ${raw(chosenFont)}; }
    .toolbar { position: sticky; top: 0; background: #fcfaf5; border-bottom: 1px solid #ded9cb; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; font: 13px 'Segoe UI', sans-serif; }
    .btn { padding: 8px 14px; border-radius: 6px; border: 1px solid #181d18; background: #181d18; color: #fcfaf5; text-decoration: none; cursor: pointer; font-size: 13px; }
    .btn.ghost { background: transparent; color: #181d18; border-color: #ded9cb; }
    .book-page { max-width: 720px; margin: 40px auto; background: ${raw(chosenPaper)}; padding: 72px 76px; border: 1px solid #ded9cb; box-shadow: 0 10px 30px rgba(0,0,0,0.06); }
    .title-page { text-align: center; padding: 60px 0 80px; border-bottom: 1px solid #ded9cb; margin-bottom: 48px; }
    .title-page h1 { font-size: 46px; line-height: 1.1; margin: 12px 0; font-weight: 400; }
    .kicker { font: 11px monospace; letter-spacing: 2px; text-transform: uppercase; color: #6d7368; }
    .toc { margin-bottom: 56px; padding-bottom: 32px; border-bottom: 1px solid #ded9cb; }
    .toc h2 { font-size: 20px; font-weight: 400; }
    .toc a { display: flex; justify-content: space-between; padding: 6px 0; color: inherit; text-decoration: none; border-bottom: 1px dotted #ded9cb; font-size: 15px; }
    .chapter { margin-bottom: 64px; page-break-before: always; }
    .chapter-head { text-align: center; margin-bottom: 32px; }
    .chapter-head h2 { font-size: 30px; font-weight: 400; margin: 8px 0 0; }
    .prose { white-space: pre-wrap; }
    @media print {
      body { background: #fff; }
      .toolbar { display: none; }
      .book-page { margin: 0; border: 0; box-shadow: none; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span><strong>${project.title}</strong> · Canon Rev ${fmtInt(project.canonical_revision)} · ${fmtInt(totalWords)} words</span>
    <div style="display:flex;gap:8px">
      <a href="/p/${project.id}/publish" class="btn ghost">← Back to Exports</a>
      <button type="button" class="btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>
  <main class="book-page">
    <header class="title-page">
      <div class="kicker">${blueprint.genre || project.domain.toUpperCase()}</div>
      <h1>${project.title}</h1>
      ${project.subtitle ? html`<p style="color:#5d6359">${project.subtitle}</p>` : ''}
      <p style="margin-top:36px;font:12px monospace;color:#6d7368">CANONICAL SNAPSHOT REV ${fmtInt(project.canonical_revision)} · ${blueprint.pov} · ${blueprint.tense} Tense</p>
    </header>
    <nav class="toc">
      <h2>Contents</h2>
      ${chapters.map(c => html`<a href="#ch-${c.story_position}"><span>Chapter ${c.story_position}: ${c.title}</span><span>${c.status === 'committed' ? 'Canon' : 'Draft'}</span></a>`)}
    </nav>
    ${chapters.map(c => html`<article class="chapter" id="ch-${c.story_position}">
      <header class="chapter-head">
        <div class="kicker">CHAPTER ${c.story_position}${c.location ? ` · ${c.location.toUpperCase()}` : ''}</div>
        <h2>${c.title}</h2>
      </header>
      <div class="prose">${c.prose || '(Empty chapter)'}</div>
    </article>`)}
  </main>
</body>
</html>`;
}

module.exports = { blueprintPage, architectPage, bookEditionHtml };
