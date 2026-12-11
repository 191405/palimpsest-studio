import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Feather, Save, Layers, Compass, Flame, Eye, ArrowRight, ArrowLeft } from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { GenerativeComposer } from '../components/MotionPrimitives';
import { StepSurfBar, DisclosureSection } from '../components/DesignSystem';

const BP_ARCHETYPES = [
  ['Literary / Contemporary', 'literary family secret & razor subtext'],
  ['Detective Mystery', 'detective noir, physical clues & fair-play alibi'],
  ['Epic / Dark Fantasy', 'epic fantasy court intrigue, relics & binding oaths'],
  ['Romance / Romantasy', 'slow-burn romance, rival leads & emotional stakes'],
  ['Hard Sci-Fi / Orbit', 'hard sci-fi orbital telemetry & life-support'],
  ["Children's / Middle Grade", 'middle grade treehouse adventure & pocket treasures'],
  ['Non-Fiction / Memoir', 'narrative non-fiction case studies & primary sources'],
  ['Cultivation / LitRPG', 'xianxia cultivation or litrpg progression']
];

const CADENCE_OPTIONS = [
  ['measured_literary', 'Measured Literary (restrained, resonant)'],
  ['clipped_kinetic', 'Clipped Kinetic (taut, high-momentum)'],
  ['lush_baroque', 'Lush & Atmospheric (textured, immersive)'],
  ['clinical_forensic', 'Clinical & Forensic (precise, observational)'],
  ['mythic_chant', 'Mythic & Austere (grand cadence, martial/epic)']
];

const DIALOGUE_OPTIONS = [
  ['razor_subtext', 'Razor Subtext (what is unsaid carries the scene)'],
  ['courtly_diplomatic', 'Courtly & Diplomatic (layered etiquette & veiled threats)'],
  ['banter_charged', 'Charged Banter (wry friction & emotional chemistry)'],
  ['direct_tactical', 'Direct & Tactical (high-pressure operational clarity)']
];

export default function BlueprintPage() {
  const { pid } = useParams();
  const { notify, undoEpoch, ruleCatalog, refreshMe } = useStudio();
  const [bp, setBp] = useState(null);
  const [activeSec, setActiveSec] = useState('voice'); // 'voice' | 'stakes' | 'pacing' | 'preview' | 'all'
  const [sheetPrefsOpen, setSheetPrefsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [variant, setVariant] = useState(0);

  useEffect(() => {
    api.get(`/api/p/${pid}/blueprint`).then((res) => setBp(res.blueprint)).catch((err) => notify(err.message, { type: 'error' }));
  }, [pid, notify, undoEpoch]);

  if (!bp) return <StudioShell docMode breadcrumb="Story Setup"><div className="card">Loading Story Setup…</div></StudioShell>;

  const sum = Math.max(1, (Number(bp.mix_action) || 0) + (Number(bp.mix_dialogue) || 0) + (Number(bp.mix_description) || 0) + (Number(bp.mix_interiority) || 0));

  const pillarsConfigured = [
    bp.genre, bp.premise, bp.conflict_engine, bp.world_cost_rule,
    bp.thematic_question, bp.sensory_palette, bp.protected_motifs, bp.banned_phrases
  ].filter((x) => String(x || '').trim().length > 0).length;
  const readinessPct = Math.round((pillarsConfigured / 8) * 100);

  const save = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post(`/api/p/${pid}/blueprint`, bp);
      setBp(res.blueprint);
      refreshMe(pid);
      notify('Saved Story Setup, Genre Arena & style preferences.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const suggest = async (seedText = '', fast = true) => {
    setSuggesting(true);
    const prev = { ...bp };
    try {
      const res = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: 'blueprint',
        seed: seedText,
        variant,
        context: { fast }
      });
      setVariant((v) => v + 1);
      if (res.fields) setBp((cur) => ({ ...cur, ...res.fields }));
      notify(`Filled Story Setup (${res.provider})`, { onUndo: () => setBp(prev) });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSuggesting(false);
    }
  };

  const surfSteps = [
    { id: 'voice', num: '01', label: 'Genre & Voice', summary: `${bp.genre || 'Unset'} · ${bp.pov || 'Close Third'}`, done: Boolean(bp.genre) },
    { id: 'stakes', num: '02', label: 'Plot & Stakes', summary: bp.premise ? 'Premise & stakes set' : 'Premise & conflict', done: Boolean(bp.premise || bp.conflict_engine) },
    { id: 'pacing', num: '03', label: 'Pacing & Motifs', summary: `${Math.round((bp.mix_dialogue / sum) * 100)}% dialogue`, done: Boolean(bp.sensory_palette || bp.protected_motifs) },
    { id: 'preview', num: '04', label: 'Compiled Brief', summary: `${readinessPct}% complete`, done: pillarsConfigured >= 6 }
  ];

  const showVoice = activeSec === 'all' || activeSec === 'voice';
  const showStakes = activeSec === 'all' || activeSec === 'stakes';
  const showPacing = activeSec === 'all' || activeSec === 'pacing';
  const showPreview = activeSec === 'all' || activeSec === 'preview';

  return (
    <StudioShell docMode breadcrumb="Story Setup" arenaOverride={bp.arena_key || ''}>
      <div className="page-head">
        <div>
          <div className="eyebrow">Story guide · {readinessPct}% complete</div>
          <h1>Story Setup &amp; Style</h1>
          <p>Step through your genre, stakes, and pacing so AI drafts keep the same voice across every chapter.</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={() => suggest('', true)} disabled={suggesting}>
            <Feather size={13} /> {suggesting ? 'Populating…' : variant > 0 ? 'Regenerate' : 'Auto-Populate'}
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            <Save size={13} /> {saving ? 'Saving…' : 'Save Setup'}
          </button>
        </div>
      </div>

      {/* Compact-by-default Setup Bar */}
      <div style={{ marginBottom: 14 }}>
        <GenerativeComposer
          eyebrow="Brief Specification"
          title={`${pillarsConfigured}/8 fields filled`}
          placeholder="Specify genre, central conflict, or stylistic direction to populate all sections…"
          presets={BP_ARCHETYPES}
          busy={suggesting}
          actionLabel={variant > 0 ? 'Regenerate Setup' : 'Populate Setup'}
          onGenerate={(s, fast) => suggest(s, fast)}
        />
      </div>

      {/* Step-by-Step Section Surf Bar */}
      <StepSurfBar
        id="blueprint-surf"
        steps={surfSteps}
        activeId={activeSec}
        onSelect={setActiveSec}
      />

      <form onSubmit={save} className="stack">
        {/* SECTION 1: Genre, POV & Voice */}
        {showVoice && (
          <section className="card stack">
            <div className="row">
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>01 · Genre, POV &amp; Voice</div>
                <div className="mini">Controls sentence flow, narrator closeness, and how dialogue sounds.</div>
              </div>
              <Compass size={16} style={{ color: 'var(--ink-muted)' }} />
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Genre Arena (Controls Theme, Motion &amp; Terminology)</label>
                <select
                  className="input"
                  value={bp.arena_key || 'literary'}
                  onChange={(e) => {
                    const picked = (ruleCatalog?.lenses || []).find((l) => l.key === e.target.value);
                    setBp({
                      ...bp,
                      arena_key: e.target.value,
                      genre: bp.genre || picked?.label || ''
                    });
                  }}
                >
                  {(ruleCatalog?.lenses || []).filter((l) => l.key !== 'curriculum').map((l) => (
                    <option key={l.key} value={l.key}>{l.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Specific Genre &amp; Subgenre Label</label>
                <input className="input" value={bp.genre || ''} onChange={(e) => setBp({ ...bp, genre: e.target.value })} placeholder="e.g. Cozy Murder Mystery, Space Opera, Picture Book" />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Target Audience</label>
                <select className="input" value={bp.audience || 'Adult'} onChange={(e) => setBp({ ...bp, audience: e.target.value })}>
                  {(ruleCatalog?.audiences || [
                    { key: 'Early Readers & Children (Ages 4–8)' },
                    { key: 'Middle Grade (Ages 8–12)' },
                    { key: 'Young Adult (Ages 13–18)' },
                    { key: 'New Adult (Ages 18–25)' },
                    { key: 'Adult' },
                    { key: 'All Ages / Family' },
                    { key: 'Academic / General Non-Fiction' }
                  ]).map((aud) => (
                    <option key={aud.key} value={aud.key}>{aud.key}</option>
                  ))}
                </select>
              </div>
              <div className="field"><label>Chapter Word Goal</label><input className="input" type="number" min={100} max={10000} value={bp.target_chapter_words || 1200} onChange={(e) => setBp({ ...bp, target_chapter_words: Number(e.target.value) || 1200 })} /></div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Point of View (preset or custom)</label>
                <input
                  className="input"
                  list="bp-pov-presets"
                  value={bp.pov || 'Close Third'}
                  onChange={(e) => setBp({ ...bp, pov: e.target.value })}
                  placeholder="e.g. Close Third, Multi-POV, First Person…"
                />
                <datalist id="bp-pov-presets">
                  <option value="Close Third" />
                  <option value="Multi-POV" />
                  <option value="First Person" />
                  <option value="First Person Retrospective" />
                  <option value="Omniscient" />
                  <option value="Second Person" />
                  <option value="Epistolary / Documentary" />
                  <option value="Analytical / Authorial" />
                </datalist>
              </div>
              <div className="field">
                <label>Verb Tense</label>
                <select className="input" value={bp.tense || 'Past'} onChange={(e) => setBp({ ...bp, tense: e.target.value })}>
                  <option value="Past">Past</option>
                  <option value="Present">Present</option>
                  <option value="Dual Timeline">Dual Timeline</option>
                </select>
              </div>
              <div className="field">
                <label>Sentence Rhythm</label>
                <select className="input" value={bp.cadence || 'measured_literary'} onChange={(e) => setBp({ ...bp, cadence: e.target.value })}>
                  {CADENCE_OPTIONS.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Dialogue Style</label>
                <select className="input" value={bp.dialogue_mode || 'razor_subtext'} onChange={(e) => setBp({ ...bp, dialogue_mode: e.target.value })}>
                  {DIALOGUE_OPTIONS.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                </select>
              </div>
            </div>

            <div className="field"><label>Overall Tone &amp; Atmosphere</label><input className="input" value={bp.tone || ''} onChange={(e) => setBp({ ...bp, tone: e.target.value })} placeholder="e.g. Taut, observant, understated suspense grounded in physical detail" /></div>

            <DisclosureSection
              variant="subtle"
              title="Editor Font & Page Appearance"
              summary={`${bp.font_style || 'literary'} · ${bp.sheet_style || 'vellum'}`}
              open={sheetPrefsOpen}
              onToggle={setSheetPrefsOpen}
            >
              <div className="grid-2">
                <div className="field">
                  <label>Manuscript Font</label>
                  <select className="input" value={bp.font_style || 'literary'} onChange={(e) => setBp({ ...bp, font_style: e.target.value })}>
                    <option value="literary">Literary Serif</option>
                    <option value="garamond">Classical Garamond</option>
                    <option value="humanist">Clean Sans</option>
                    <option value="typewriter">Typewriter Mono</option>
                  </select>
                </div>
                <div className="field">
                  <label>Page Surface</label>
                  <select className="input" value={bp.sheet_style || 'vellum'} onChange={(e) => setBp({ ...bp, sheet_style: e.target.value })}>
                    <option value="vellum">Warm Paper</option>
                    <option value="ruled">Lined Page</option>
                    <option value="linen">Textured</option>
                    <option value="minimal">Clean White</option>
                  </select>
                </div>
              </div>
            </DisclosureSection>

            {activeSec !== 'all' && (
              <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                <span className="mini">Step 1 of 4</span>
                <button type="button" className="btn btn-primary" onClick={() => setActiveSec('stakes')}>
                  Next: Plot &amp; Stakes <ArrowRight size={13} />
                </button>
              </div>
            )}
          </section>
        )}

        {/* SECTION 2: Plot & Stakes */}
        {showStakes && (
          <section className="card stack">
            <div className="row">
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>02 · Plot &amp; Stakes</div>
                <div className="mini">Helps AI keep every chapter anchored to your main conflict and story costs.</div>
              </div>
              <Flame size={16} style={{ color: 'var(--ink-muted)' }} />
            </div>

            <div className="field">
              <label>Core Premise &amp; Hook</label>
              <textarea className="input" rows={2} value={bp.premise || ''} onChange={(e) => setBp({ ...bp, premise: e.target.value })} placeholder="2-sentence summary of your story's central hook…" />
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Main Conflict (Who or what collides?)</label>
                <textarea className="input" rows={2} value={bp.conflict_engine || ''} onChange={(e) => setBp({ ...bp, conflict_engine: e.target.value })} placeholder="e.g. Outer-sect outcast vs. elder council guarding sealed techniques" />
              </div>
              <div className="field">
                <label>World Cost / Limits (What price does power or action exact?)</label>
                <textarea className="input" rows={2} value={bp.world_cost_rule || ''} onChange={(e) => setBp({ ...bp, world_cost_rule: e.target.value })} placeholder="e.g. Every unsealed memory erases one hour of personal recollection" />
              </div>
              <div className="field">
                <label>Core Theme or Question</label>
                <input className="input" value={bp.thematic_question || ''} onChange={(e) => setBp({ ...bp, thematic_question: e.target.value })} placeholder="e.g. Who bears responsibility for what a city chooses to forget?" />
              </div>
              <div className="field">
                <label>Long-Term Endgame / Climax Direction</label>
                <input className="input" value={bp.ending_horizon || ''} onChange={(e) => setBp({ ...bp, ending_horizon: e.target.value })} placeholder="e.g. Unsealing the foundational vault before the winter convocation" />
              </div>
            </div>

            {activeSec !== 'all' && (
              <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                <button type="button" className="btn btn-subtle" onClick={() => setActiveSec('voice')}>
                  <ArrowLeft size={13} /> Genre &amp; Voice
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setActiveSec('pacing')}>
                  Next: Pacing &amp; Motifs <ArrowRight size={13} />
                </button>
              </div>
            )}
          </section>
        )}

        {/* SECTION 3: Pacing & Themes */}
        {showPacing && (
          <section className="card stack">
            <div className="row">
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>03 · Pacing &amp; Motifs</div>
                <div className="mini">Balances action vs. dialogue and lists recurring motifs and clichés to avoid.</div>
              </div>
              <Layers size={16} style={{ color: 'var(--ink-muted)' }} />
            </div>

            <div className="card card-tight" style={{ background: 'var(--well)' }}>
              <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
                <span className="eyebrow" style={{ margin: 0 }}>Chapter Pacing Mix (100%)</span>
                <div className="actions">
                  <span className="mini">Action {Math.round((bp.mix_action / sum) * 100)}% · Dialogue {Math.round((bp.mix_dialogue / sum) * 100)}% · Description {Math.round((bp.mix_description / sum) * 100)}% · Thought {Math.round((bp.mix_interiority / sum) * 100)}%</span>
                  {sum !== 100 && (
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      onClick={() => {
                        const a = Math.round((bp.mix_action / sum) * 100);
                        const d = Math.round((bp.mix_dialogue / sum) * 100);
                        const desc = Math.round((bp.mix_description / sum) * 100);
                        const intr = Math.max(5, 100 - a - d - desc);
                        setBp({ ...bp, mix_action: a, mix_dialogue: d, mix_description: desc, mix_interiority: intr });
                      }}
                    >
                      Normalize to 100%
                    </button>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', height: 8, borderRadius: 3, overflow: 'hidden', marginBottom: 12, gap: 2 }}>
                <div style={{ flexGrow: (bp.mix_action / sum) * 100, background: 'var(--c-ink)' }} />
                <div style={{ flexGrow: (bp.mix_dialogue / sum) * 100, background: 'var(--c-signal)' }} />
                <div style={{ flexGrow: (bp.mix_description / sum) * 100, background: 'var(--c-ink-2)' }} />
                <div style={{ flexGrow: (bp.mix_interiority / sum) * 100, background: 'var(--c-ink-3)' }} />
              </div>
              <div className="grid-2">
                {[['mix_action', 'Action & Movement'], ['mix_dialogue', 'Dialogue & Subtext'], ['mix_description', 'World Description'], ['mix_interiority', 'Inner Thought']].map(([k, lbl]) => (
                  <div key={k} className="field">
                    <label>{lbl}: <strong>{Math.round(((Number(bp[k]) || 0) / sum) * 100)}%</strong></label>
                    <input type="range" min={5} max={70} value={bp[k]} onChange={(e) => setBp({ ...bp, [k]: Number(e.target.value) })} />
                  </div>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Sensory Details &amp; Atmosphere</label>
              <input className="input" value={bp.sensory_palette || ''} onChange={(e) => setBp({ ...bp, sensory_palette: e.target.value })} placeholder="e.g. cedar smoke, cold iron, rain against stone, dry parchment" />
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Recurring Motifs (comma-separated)</label>
                <input className="input" value={bp.protected_motifs || ''} onChange={(e) => setBp({ ...bp, protected_motifs: e.target.value })} placeholder="e.g. tide bells, wax seals, cracked jade" />
              </div>
              <div className="field">
                <label>Phrases &amp; Clichés to Avoid (checked automatically)</label>
                <input className="input" value={bp.banned_phrases || ''} onChange={(e) => setBp({ ...bp, banned_phrases: e.target.value })} placeholder="e.g. let out a breath they didn't know, blood ran cold" />
              </div>
            </div>

            {activeSec !== 'all' && (
              <div className="row" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                <button type="button" className="btn btn-subtle" onClick={() => setActiveSec('stakes')}>
                  <ArrowLeft size={13} /> Plot &amp; Stakes
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setActiveSec('preview')}>
                  Next: AI Preview &amp; Save <ArrowRight size={13} />
                </button>
              </div>
            )}
          </section>
        )}

        {/* SECTION 4: Save & Preview */}
        {showPreview && (
          <section className="card stack">
            <div className="row">
              <div>
                <div className="eyebrow" style={{ margin: 0 }}><Eye size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} /> 04 · What AI Receives</div>
                <div className="mini">Exact style summary sent with every chapter generation and passage rewrite.</div>
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving…' : 'Save Story Setup'}</button>
            </div>
            <pre className="code-block">{[
              `STYLE: ${bp.genre || 'General'} | ${bp.pov || 'Close Third'} (${bp.tense || 'Past'}) | Cadence=${bp.cadence || 'measured_literary'} | Dialogue=${bp.dialogue_mode || 'razor_subtext'}`,
              bp.conflict_engine ? `MAIN CONFLICT: ${bp.conflict_engine}` : null,
              bp.world_cost_rule ? `WORLD COST: ${bp.world_cost_rule}` : null,
              bp.sensory_palette ? `SENSORY DETAILS: ${bp.sensory_palette}` : null,
              bp.protected_motifs ? `MOTIFS: ${bp.protected_motifs}` : null,
              bp.banned_phrases ? `AVOID PHRASES: ${bp.banned_phrases}` : null
            ].filter(Boolean).join('\n')}</pre>
            {activeSec !== 'all' && (
              <div className="row" style={{ paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                <button type="button" className="btn btn-subtle" onClick={() => setActiveSec('pacing')}>
                  <ArrowLeft size={13} /> Pacing &amp; Motifs
                </button>
                <span className="mini">{pillarsConfigured} of 8 setup fields configured</span>
              </div>
            )}
          </section>
        )}
      </form>
    </StudioShell>
  );
}
