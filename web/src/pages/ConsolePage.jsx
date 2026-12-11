import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  Feather, Square, Trash2, ArrowRight, CheckCircle2,
  Layers, ShieldCheck, Eye, FileCode2
} from 'lucide-react';
import { api, countWords, money } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { GenerativeComposer, SpringSegBar, SpringCollapse } from '../components/MotionPrimitives';
import { StatusDot, DisclosureSection } from '../components/DesignSystem';

const SCENE_ARCHETYPES = [
  ['Archival Discovery', 'forensic discrepancy in sealed records & quiet surveillance'],
  ['Subtext Standoff', 'polite negotiation hiding a high-stakes trap & leverage test'],
  ['Threshold Breach', 'crossing into restricted ground under world-law cost'],
  ['Tactical Crucible', 'resource-bounded combat, cooldowns & irreversible manoeuvre'],
  ['Breakthrough & Toll', 'meridian/power ascent under tribulation or memory toll'],
  ['Slow-Burn Turn', 'guarded vulnerability & unspoken oath under political peril']
];

const ARC_SHAPES = [
  'Calm → Forensic Discovery → Fracture',
  'Pressure → Tactical Bargain → Reversal',
  'Dread → Threshold Crossing → Crucible',
  'Mystery → Contradictory Clue → Cliffhanger',
  'Restraint → Emotional Crack → Vow'
];

const OPENING_HOOKS = [
  'Tactile object & sensory action in media res',
  'Charged mid-exchange line of dialogue',
  'Atmospheric omen & environmental anomaly',
  'Close observation of a physical contradiction'
];

const CLOSING_CADENCES = [
  'Quiet, undeniable physical revelation',
  'Hard threshold cliffhanger — door unsealed',
  'Unspoken realization that shifts allegiance',
  'Irreversible canonical cost paid on-page'
];

const WORD_PRESETS = [150, 300, 600, 1200, 2000, 3500, 5000];

const DEFAULT_DRAFT_PARAMS = {
  words_per_pass: 900,
  word_tolerance: 'balanced_15',
  draft_scope: 'full_chapter',
  target_beat_id: '',
  apply_behavior: 'replace_draft',
  temperature: 0.55,
  pov_distance: 2,
  dialogue_pct: 35,
  paragraph_rhythm: 'balanced',
  subtext_level: 'razor_subtext',
  figurative_density: 'measured',
  hook_intensity: 7,
  context_depth: 'standard_8k'
};

export default function ConsolePage() {
  const { pid } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify, setAiModalOpen, undoEpoch } = useStudio();

  const [data, setData] = useState(null);
  const [chapterId, setChapterId] = useState(searchParams.get('chapter') || '');
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [preferredProvider, setPreferredProvider] = useState('');
  const [prompt, setPrompt] = useState('');
  const [starting, setStarting] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [buildingBeats, setBuildingBeats] = useState(false);
  const [showContract, setShowContract] = useState(false);
  const [openSec, setOpenSec] = useState('chapter'); // 'chapter' | 'direction' | 'voice'
  const [deepTurnsOpen, setDeepTurnsOpen] = useState(false);
  const [loomVariant, setLoomVariant] = useState(0);
  const [draftParams, setDraftParams] = useState(DEFAULT_DRAFT_PARAMS);
  const hydratedRef = useRef('');

  // Structured 6-Dimension Scene Loom state
  const [scenePlan, setScenePlan] = useState({
    arc_shape: ARC_SHAPES[0],
    opening_hook: OPENING_HOOKS[0],
    pov_objective: '',
    opposition: '',
    value_shift: 'Equilibrium (+) → Suspicion (−)',
    subtext_engine: '',
    closing_cadence: CLOSING_CADENCES[0],
    sensory_focus: '',
    anchored_entities: [],
    selected_beat_ids: []
  });

  // Live SSE streaming state
  const [streamProse, setStreamProse] = useState('');
  const [events, setEvents] = useState([]);
  const [runStatus, setRunStatus] = useState('IDLE');
  const sseRef = useRef(null);

  const load = async (rid = searchParams.get('run') || '', cid = chapterId) => {
    try {
      const qs = new URLSearchParams();
      if (rid) qs.set('run', rid);
      if (cid) qs.set('chapter', cid);
      const res = await api.get(`/api/p/${pid}/console${qs.toString() ? `?${qs}` : ''}`);
      setData(res);
      if (res.chapter?.id) setChapterId(res.chapter.id);
      let savedPlan = null;
      if (rid && res.latestRun?.scene_plan_json) {
        try {
          const parsed = JSON.parse(res.latestRun.scene_plan_json);
          if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) savedPlan = parsed;
        } catch { }
      }
      if (rid && res.latestRun?.prompt !== undefined) {
        setPrompt(res.latestRun.prompt || '');
      }
      if (hydratedRef.current !== pid && res.blueprint) {
        hydratedRef.current = pid;
        let savedDefaults = {};
        try { savedDefaults = JSON.parse(res.blueprint.default_draft_params_json || '{}') || {}; } catch { }
        setDraftParams({
          ...DEFAULT_DRAFT_PARAMS,
          words_per_pass: res.chapter?.target_words || res.blueprint.target_chapter_words || 900,
          context_depth: res.provider?.kind === 'local' ? 'minimal_2k' : 'standard_8k',
          ...savedDefaults,
          ...(savedPlan?.draft_params || {})
        });
      }
      setScenePlan((prev) => ({
        ...prev,
        ...(savedPlan || {}),
        sensory_focus: savedPlan?.sensory_focus || prev.sensory_focus || res.blueprint?.sensory_palette || res.blueprint?.protected_motifs || '',
        selected_beat_ids: Array.isArray(savedPlan?.selected_beat_ids) && savedPlan.selected_beat_ids.length
          ? savedPlan.selected_beat_ids
          : (res.beats || []).map((b) => b.id)
      }));
      setEvents((res.events || []).filter((e) => !(e.type === 'prose.delta' && /^Streaming from /i.test(e.message))));
      setRunStatus(res.latestRun?.status || 'IDLE');
      setStreamProse(res.latestResultDraft?.content || '');
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => {
    load(searchParams.get('run') || '', searchParams.get('chapter') || '');
  }, [pid, searchParams.get('run'), undoEpoch]);

  const activeRun = data?.latestRun;
  const isActive = activeRun && !['STAGED', 'NEEDS_REVIEW', 'CANCELED', 'FAILED'].includes(runStatus);

  // Live EventSource SSE subscription for active runs
  useEffect(() => {
    if (!activeRun || !isActive) return;
    if (sseRef.current) sseRef.current.close();

    const es = new EventSource(`/p/${pid}/runs/${activeRun.id}/events`);
    sseRef.current = es;

    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'prose.stream') {
          setStreamProse(msg.payload?.text || '');
          return;
        }
        setEvents((prev) => (prev.some((x) => x.seq === msg.seq && msg.seq > 0) ? prev : [...prev, msg]));
        if (msg.type === 'prose.delta' && msg.payload?.text) {
          setStreamProse(msg.payload.text);
        }
        if (['run.staged', 'run.needs_review', 'run.canceled', 'run.failed'].includes(msg.type)) {
          es.close();
          load(activeRun.id, chapterId);
        }
      } catch { }
    };

    return () => { es.close(); };
  }, [activeRun?.id, isActive, pid]);

  const handleChapterSwitch = (nextCid) => {
    setChapterId(nextCid);
    setSearchParams(nextCid ? { chapter: nextCid } : {});
    load('', nextCid);
  };

  const synthesizeLoom = async (seedText = '', fast = true) => {
    setSynthesizing(true);
    const prevPlan = { ...scenePlan };
    const prevPrompt = prompt;
    try {
      const res = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: 'scene_loom',
        seed: seedText,
        variant: loomVariant,
        context: { chapter_id: chapterId, fast }
      });
      setLoomVariant((v) => v + 1);
      const f = res.fields || {};
      setScenePlan((cur) => ({
        ...cur,
        arc_shape: f.arc_shape || cur.arc_shape,
        opening_hook: f.opening_hook || cur.opening_hook,
        pov_objective: f.pov_objective || cur.pov_objective,
        opposition: f.opposition || cur.opposition,
        value_shift: f.value_shift || cur.value_shift,
        subtext_engine: f.subtext_engine || cur.subtext_engine,
        closing_cadence: f.closing_cadence || cur.closing_cadence,
        sensory_focus: f.sensory_focus || cur.sensory_focus,
        anchored_entities: Array.isArray(f.anchored_entities) && f.anchored_entities.length ? f.anchored_entities : cur.anchored_entities
      }));
      if (f.prompt) setPrompt(f.prompt);
      notify('Synthesized 6-Dimension Scene Loom from Blueprint & World Bible.', {
        onUndo: () => { setScenePlan(prevPlan); setPrompt(prevPrompt); }
      });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSynthesizing(false);
    }
  };

  const autoBuildBeatsInline = async () => {
    if (!chapterId) return;
    setBuildingBeats(true);
    try {
      const res = await api.post(`/api/p/${pid}/beats/auto-suite`, {
        chapter_id: chapterId,
        variant: loomVariant,
        fast: true
      });
      const newBeats = res.beats || [];
      setData((prev) => (prev ? { ...prev, beats: newBeats } : prev));
      setScenePlan((cur) => ({ ...cur, selected_beat_ids: newBeats.map((b) => b.id) }));
      notify(`Built ${newBeats.length}-beat causal breakdown for this chapter.`, {
        undoId: res.undoId,
        onUndo: () => load('', chapterId)
      });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBuildingBeats(false);
    }
  };

  const toggleBeatId = (bid) => {
    setScenePlan((cur) => {
      const exists = cur.selected_beat_ids.includes(bid);
      return {
        ...cur,
        selected_beat_ids: exists ? cur.selected_beat_ids.filter((x) => x !== bid) : [...cur.selected_beat_ids, bid]
      };
    });
  };

  const toggleEntityAnchor = (name) => {
    setScenePlan((cur) => {
      const exists = cur.anchored_entities.includes(name);
      return {
        ...cur,
        anchored_entities: exists ? cur.anchored_entities.filter((x) => x !== name) : [...cur.anchored_entities, name]
      };
    });
  };

  const saveParamDefaults = async () => {
    try {
      const res = await api.post(`/api/p/${pid}/blueprint/draft-params`, { default_draft_params: draftParams });
      notify('Saved Parameter Deck defaults for this workspace.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const handleStart = async (e) => {
    e.preventDefault();
    if (!chapterId) return;
    setStarting(true);
    try {
      const effectiveApply = draftParams.draft_scope === 'continue_cursor' ? 'append_to_sheet' : draftParams.apply_behavior;
      const res = await api.post(`/api/p/${pid}/runs/start`, {
        chapter_id: chapterId,
        max_attempts: maxAttempts,
        preferred_provider: preferredProvider,
        prompt,
        scene_plan: {
          ...scenePlan,
          draft_params: { ...draftParams, apply_behavior: effectiveApply }
        }
      });
      setStreamProse('');
      setRunStatus('ACCEPTED');
      setSearchParams({ run: res.run.id, chapter: chapterId });
      notify(`Started Scene Loom AI run ${res.run.id.slice(0, 10)}.`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setStarting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeRun) return;
    try {
      await api.post(`/api/p/${pid}/runs/${activeRun.id}/cancel`, {});
      notify('Cancellation requested.');
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const handlePrune = async () => {
    try {
      const res = await api.post(`/api/p/${pid}/runs/prune`, {});
      notify(`Cleared ${res.deleted} failed/canceled run(s).`);
      load('', chapterId);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const bp = data?.blueprint || {};
  const beats = data?.beats || [];
  const entities = data?.entities || [];
  const facts = data?.facts || [];
  const rules = data?.rules || [];

  const hazardByEntityId = useMemo(() => {
    const map = {};
    facts.forEach((f) => {
      if (['destroyed', 'dead', 'missing', 'sealed', 'crippled'].includes(String(f.object_value || '').toLowerCase())) {
        map[f.subject_id] = `${f.predicate}=${f.object_value}`;
      }
    });
    return map;
  }, [facts]);

  if (!data) return <StudioShell breadcrumb="AI Draft"><div className="card">Loading Scene Director &amp; Blueprint Loom…</div></StudioShell>;

  const stages = ['Context', 'Outline', 'Draft', 'Story Check', 'Ready'];
  const stageIdx = { IDLE: -1, ACCEPTED: 0, PREFLIGHT: 0, PLANNING: 1, DRAFTING: 2, VALIDATING: 3, STAGED: 4, NEEDS_REVIEW: 4, FAILED: 2, CANCELED: 2 }[runStatus] ?? -1;

  const selectedBeats = beats.filter((b) => scenePlan.selected_beat_ids.includes(b.id));
  const motifsList = String(bp.protected_motifs || '').split(',').map((s) => s.trim()).filter(Boolean);
  const mixSum = Math.max(1, (Number(bp.mix_action) || 0) + (Number(bp.mix_dialogue) || 0) + (Number(bp.mix_description) || 0) + (Number(bp.mix_interiority) || 0));

  return (
    <StudioShell breadcrumb="AI Writer">
      <div className="page-head">
        <div>
          <div className="eyebrow">AI chapter generator</div>
          <h1>AI Writer</h1>
          <p>Generate chapter prose against your story setup, scene outline, character facts, and story rules.</p>
        </div>
        <Link to={`/p/${pid}/context?chapter=${chapterId}`} className="btn btn-sm btn-secondary">
          <FileCode2 size={13} /> What AI Sees →
        </Link>
      </div>

      {/* Linear Draughtsman Stage Track (Replaces boxy 5-card grid) */}
      <div className="stage-track" aria-label="Pass execution stages">
        {stages.map((label, i) => {
          const done = i < stageIdx || (runStatus === 'STAGED' && i <= 4);
          const cur = i === stageIdx;
          return (
            <div key={label} className={`stage-node ${cur ? 'active' : done ? 'done' : ''}`}>
              <span className="idx">0{i + 1}</span>
              <span>{label}</span>
              {done && <CheckCircle2 size={12} style={{ marginLeft: 'auto', color: 'var(--sage)' }} />}
            </div>
          );
        })}
      </div>

      <div className="split-grid">
        <div className="stack">
          <form onSubmit={handleStart} className="stack" style={{ gap: 12 }}>
            {/* SECTION 01: Chapter, Length & Mode (Open by Default) */}
            <DisclosureSection
              step="01"
              title="Chapter, Length & Writing Mode"
              summary={`Ch ${(data.chapters || []).find((c) => c.id === chapterId)?.story_position || 1} · ${draftParams.words_per_pass.toLocaleString()} words · ${draftParams.draft_scope.replace(/_/g, ' ')}`}
              open={openSec === 'chapter'}
              onToggle={(next) => setOpenSec(next ? 'chapter' : '')}
              actions={
                <button type="button" className="btn btn-xs btn-subtle" onClick={saveParamDefaults}>
                  Save defaults
                </button>
              }
              footer={
                <>
                  <div className="actions">
                    <button type="submit" className="btn btn-primary" disabled={starting || isActive || !chapterId}>
                      <Feather size={13} /> {isActive ? 'AI Writing…' : `Generate ${draftParams.words_per_pass.toLocaleString()}w Draft`}
                    </button>
                    {isActive && (
                      <button type="button" className="btn btn-danger" onClick={handleCancel}><Square size={12} /> Stop</button>
                    )}
                  </div>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpenSec('direction')}>
                    Next: Outline &amp; Direction <ArrowRight size={12} />
                  </button>
                </>
              }
            >
              <div className="grid-2">
                <div className="field">
                  <label>Target chapter</label>
                  <select className="input" value={chapterId} onChange={(e) => handleChapterSwitch(e.target.value)}>
                    {(data.chapters || []).map((c) => <option key={c.id} value={c.id}>Ch {c.story_position}: {c.title}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Drafting scope</label>
                  <select
                    className="input"
                    value={draftParams.draft_scope}
                    onChange={(e) => {
                      const nextScope = e.target.value;
                      setDraftParams((cur) => ({
                        ...cur,
                        draft_scope: nextScope,
                        apply_behavior: nextScope === 'continue_cursor' ? 'append_to_sheet' : cur.apply_behavior,
                        target_beat_id: nextScope === 'single_beat' ? (cur.target_beat_id || beats[0]?.id || '') : cur.target_beat_id
                      }));
                    }}
                  >
                    <option value="full_chapter">Whole Chapter</option>
                    <option value="continue_cursor">Continue from End (+words)</option>
                    <option value="single_beat">Single Scene Beat</option>
                    <option value="dialogue_pass">Dialogue Focus</option>
                    <option value="sensory_polish">Atmosphere &amp; Sensory Polish</option>
                  </select>
                </div>
              </div>

              <div className="grid-2" style={{ alignItems: 'end' }}>
                <div className="field">
                  <label>Words per AI pass ({draftParams.words_per_pass.toLocaleString()}w)</label>
                  <div className="actions" style={{ gap: 4 }}>
                    {WORD_PRESETS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className={`word-chip ${Number(draftParams.words_per_pass) === w ? 'active' : ''}`}
                        style={{ padding: '4px 8px' }}
                        onClick={() => setDraftParams((cur) => ({ ...cur, words_per_pass: w }))}
                      >
                        {w >= 1000 ? `${(w / 1000).toFixed(w % 1000 === 0 ? 0 : 1)}k` : `${w}w`}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid-2" style={{ gap: 8 }}>
                  <div className="field">
                    <label>Exact words</label>
                    <input className="input" type="number" min={50} max={10000} step={50} value={draftParams.words_per_pass} onChange={(e) => setDraftParams((cur) => ({ ...cur, words_per_pass: Math.max(50, Math.min(10000, Number(e.target.value) || 300)) }))} style={{ padding: '6px 9px', fontFamily: 'var(--mono)' }} />
                  </div>
                  <div className="field">
                    <label>Sheet behavior</label>
                    <SpringSegBar
                      id="console-apply-mode"
                      fullWidth
                      size="sm"
                      value={(draftParams.draft_scope === 'continue_cursor' || draftParams.apply_behavior === 'append_to_sheet') ? 'append_to_sheet' : 'replace_draft'}
                      onChange={(val) => {
                        if (draftParams.draft_scope === 'continue_cursor' && val === 'replace_draft') return;
                        setDraftParams((cur) => ({ ...cur, apply_behavior: val }));
                      }}
                      options={[
                        ['append_to_sheet', 'Add to End'],
                        ['replace_draft', 'New Draft']
                      ]}
                    />
                  </div>
                </div>
              </div>
            </DisclosureSection>

            {/* SECTION 02: Outline & Scene Direction (Collapsed by Default) */}
            <DisclosureSection
              step="02"
              title="Outline & Scene Direction"
              summary={`${selectedBeats.length}/${beats.length} scenes active · ${scenePlan.arc_shape}`}
              open={openSec === 'direction'}
              onToggle={(next) => setOpenSec(next ? 'direction' : '')}
              footer={
                <>
                  <button type="button" className="btn btn-sm btn-subtle" onClick={() => setOpenSec('chapter')}>
                    ← Chapter &amp; Length
                  </button>
                  <div className="actions">
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpenSec('voice')}>
                      Next: Voice &amp; Model <ArrowRight size={12} />
                    </button>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={starting || isActive || !chapterId}>
                      Generate {draftParams.words_per_pass.toLocaleString()}w Draft
                    </button>
                  </div>
                </>
              }
            >
              {/* Scene Outline */}
              <div>
                <div className="row" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
                  <div className="actions">
                    <Layers size={13} />
                    <strong>Chapter Scenes ({selectedBeats.length}/{beats.length} active)</strong>
                  </div>
                  <div className="actions">
                    <button type="button" className="btn btn-xs btn-secondary" onClick={autoBuildBeatsInline} disabled={buildingBeats}>
                      <Feather size={11} /> {buildingBeats ? 'Creating…' : beats.length === 0 ? 'Suggest 4 Scenes' : 'Refresh'}
                    </button>
                    <Link to={`/p/${pid}/architect?chapter=${chapterId}`} className="mini" style={{ textDecoration: 'underline' }}>Edit Outline →</Link>
                  </div>
                </div>

                {beats.length === 0 ? (
                  <div className="mini" style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--well)' }}>
                    No scenes planned yet. Click <strong>Suggest 4 Scenes</strong> to build a step-by-step sequence, or write freeform notes below.
                  </div>
                ) : (
                  <div className="causal-rail">
                    {beats.map((b, idx) => {
                      const active = scenePlan.selected_beat_ids.includes(b.id);
                      const cMode = b.causality || (idx === 0 ? 'OPENING' : 'THEREFORE');
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => toggleBeatId(b.id)}
                          className={`causal-beat-chip ${active ? 'selected' : 'muted'}`}
                          title="Click to include or exclude scene"
                        >
                          <div className="row" style={{ marginBottom: 4 }}>
                            <span className={`causal-tag ${cMode === 'BUT' ? 'but' : cMode === 'THEREFORE' ? 'therefore' : ''}`}>{cMode}</span>
                            <span className="mini">{b.target_tension}/10</span>
                          </div>
                          <div style={{ fontWeight: 700, fontSize: 12.5 }}>{b.seq}. {b.title}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <GenerativeComposer
                compact
                eyebrow="AI Scene Direction Helper"
                title="Suggest scene goals, subtext & conflicts"
                placeholder="Describe the confrontation, discovery, or emotional turn for this chapter…"
                actionLabel={loomVariant > 0 ? 'Another Idea' : 'Fill Direction'}
                busy={synthesizing}
                presets={SCENE_ARCHETYPES}
                onGenerate={(seedText, fast) => synthesizeLoom(seedText, fast)}
              />

              <div className="field">
                <label>Scene Notes &amp; Direction (optional)</label>
                <textarea className="input" rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe mood, characters, or specific moments to include…" />
              </div>

              {(entities.length > 0 || motifsList.length > 0) && (
                <div>
                  <div className="mini" style={{ fontWeight: 600, marginBottom: 5 }}>
                    Must-include Characters, Items &amp; Motifs:
                  </div>
                  <div className="actions" style={{ gap: 5 }}>
                    {entities.map((ent) => {
                      const active = scenePlan.anchored_entities.includes(ent.canonical_name);
                      const hazard = hazardByEntityId[ent.id];
                      return (
                        <button
                          key={ent.id}
                          type="button"
                          onClick={() => toggleEntityAnchor(ent.canonical_name)}
                          className={`btn btn-xs ${active ? 'btn-primary' : 'btn-subtle'}`}
                          title={hazard ? `Continuity warning: ${hazard}` : `${ent.kind}: ${ent.summary || ent.canonical_name}`}
                        >
                          {ent.canonical_name}
                          {hazard && <span style={{ fontSize: 10 }}>({hazard})</span>}
                        </button>
                      );
                    })}
                    {motifsList.map((m) => {
                      const active = scenePlan.anchored_entities.includes(m);
                      return (
                        <button key={m} type="button" onClick={() => toggleEntityAnchor(m)} className={`btn btn-xs ${active ? 'btn-primary' : 'btn-subtle'}`}>
                          {m}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Nested Progressive Sub-Section for 6-Dimension Dramatic Controls */}
              <DisclosureSection
                variant="subtle"
                title="Detailed Dramatic Controls (Arc, Hook, POV Goal, Subtext)"
                summary={`${scenePlan.arc_shape} · ${scenePlan.opening_hook}`}
                open={deepTurnsOpen}
                onToggle={setDeepTurnsOpen}
              >
                <div className="grid-2">
                  <div className="field">
                    <label>Dramatic Arc Shape</label>
                    <select className="input" value={scenePlan.arc_shape} onChange={(e) => setScenePlan({ ...scenePlan, arc_shape: e.target.value })}>
                      {ARC_SHAPES.map((a) => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>Emotional / Value Shift</label>
                    <input className="input" value={scenePlan.value_shift} onChange={(e) => setScenePlan({ ...scenePlan, value_shift: e.target.value })} placeholder="e.g. Safety (+) → Suspicion (−)" />
                  </div>
                  <div className="field">
                    <label>Opening Hook</label>
                    <select className="input" value={scenePlan.opening_hook} onChange={(e) => setScenePlan({ ...scenePlan, opening_hook: e.target.value })}>
                      {OPENING_HOOKS.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>Closing Cadence</label>
                    <select className="input" value={scenePlan.closing_cadence} onChange={(e) => setScenePlan({ ...scenePlan, closing_cadence: e.target.value })}>
                      {CLOSING_CADENCES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>POV Goal</label>
                    <input className="input" value={scenePlan.pov_objective} onChange={(e) => setScenePlan({ ...scenePlan, pov_objective: e.target.value })} placeholder="What must the POV achieve?" />
                  </div>
                  <div className="field">
                    <label>Opposition / Obstacle</label>
                    <input className="input" value={scenePlan.opposition} onChange={(e) => setScenePlan({ ...scenePlan, opposition: e.target.value })} placeholder="What resists them?" />
                  </div>
                  <div className="field">
                    <label>Subtext</label>
                    <input className="input" value={scenePlan.subtext_engine} onChange={(e) => setScenePlan({ ...scenePlan, subtext_engine: e.target.value })} placeholder="What stays unspoken?" />
                  </div>
                  <div className="field">
                    <label>Sensory Focus</label>
                    <input className="input" value={scenePlan.sensory_focus} onChange={(e) => setScenePlan({ ...scenePlan, sensory_focus: e.target.value })} placeholder="e.g. rain on slate, flickering lamp" />
                  </div>
                </div>
              </DisclosureSection>
            </DisclosureSection>

            {/* SECTION 03: Voice Dials, Retries & Model (Collapsed by Default) */}
            <DisclosureSection
              step="03"
              title="Voice Dials, Auto-Check & AI Model"
              summary={`Temp ${Number(draftParams.temperature).toFixed(2)} · ${draftParams.dialogue_pct}% dialogue · Up to ${maxAttempts} retries · ${data.provider?.model || 'Offline'}`}
              open={openSec === 'voice'}
              onToggle={(next) => setOpenSec(next ? 'voice' : '')}
              footer={
                <>
                  <button type="button" className="btn btn-sm btn-subtle" onClick={() => setOpenSec('direction')}>
                    ← Outline &amp; Direction
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={starting || isActive || !chapterId}>
                    <Feather size={13} /> {isActive ? 'AI Writing…' : `Generate ${draftParams.words_per_pass.toLocaleString()}w Draft`}
                  </button>
                </>
              }
            >
              <div className="grid-3">
                <div className="field">
                  <label>AI Model</label>
                  {data.provider?.providers?.length > 0 ? (
                    <select className="input" value={preferredProvider} onChange={(e) => setPreferredProvider(e.target.value)}>
                      <option value="">Auto Pool ({data.provider.providers[0].label})</option>
                      {data.provider.providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  ) : (
                    <button type="button" className="btn btn-secondary" onClick={() => setAiModalOpen(true)}>Configure AI Model</button>
                  )}
                </div>
                <div className="field">
                  <label>Auto-check &amp; fix</label>
                  <select className="input" value={maxAttempts} onChange={(e) => setMaxAttempts(Number(e.target.value))}>
                    <option value={3}>Up to 3 retries (auto-fix)</option>
                    <option value={2}>Up to 2 attempts</option>
                    <option value={1}>Single attempt</option>
                  </select>
                </div>
                <div className="field">
                  <label>Word tolerance</label>
                  <select className="input" value={draftParams.word_tolerance} onChange={(e) => setDraftParams((cur) => ({ ...cur, word_tolerance: e.target.value }))}>
                    <option value="strict_5">±5% Strict</option>
                    <option value="balanced_15">±15% Balanced</option>
                    <option value="expansive">Flexible</option>
                  </select>
                </div>
              </div>

              <div className="grid-2">
                <div className="dial-row">
                  <div className="dial-label-bar"><span>Creativity (Temperature)</span><span className="dial-val">{Number(draftParams.temperature).toFixed(2)}</span></div>
                  <input type="range" min={0.15} max={0.95} step={0.05} value={draftParams.temperature} onChange={(e) => setDraftParams((cur) => ({ ...cur, temperature: Number(e.target.value) }))} />
                </div>
                <div className="dial-row">
                  <div className="dial-label-bar"><span>Dialogue Ratio</span><span className="dial-val">{draftParams.dialogue_pct}%</span></div>
                  <input type="range" min={0} max={85} step={5} value={draftParams.dialogue_pct} onChange={(e) => setDraftParams((cur) => ({ ...cur, dialogue_pct: Number(e.target.value) }))} />
                </div>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Paragraph Rhythm</label>
                  <select className="input" value={draftParams.paragraph_rhythm} onChange={(e) => setDraftParams((cur) => ({ ...cur, paragraph_rhythm: e.target.value }))}>
                    <option value="snappy">Fast &amp; Snappy</option>
                    <option value="balanced">Balanced</option>
                    <option value="immersive">Rich &amp; Descriptive</option>
                  </select>
                </div>
                <div className="field">
                  <label>Story Memory Depth</label>
                  <select className="input" value={draftParams.context_depth} onChange={(e) => setDraftParams((cur) => ({ ...cur, context_depth: e.target.value }))}>
                    <option value="minimal_2k">Fast (2k context)</option>
                    <option value="standard_8k">Standard (8k context)</option>
                    <option value="deep_16k">Full Story (16k context)</option>
                  </select>
                </div>
              </div>

              <div>
                <button type="button" className="btn btn-xs btn-ghost" style={{ paddingLeft: 0 }} onClick={() => setShowContract((v) => !v)}>
                  <Eye size={12} /> {showContract ? 'Hide Compiled AI Instructions ▴' : 'Preview Compiled AI Instructions ▾'}
                </button>
                <SpringCollapse open={showContract}>
                  <pre className="code-block" style={{ marginTop: 8 }}>{[
                    `SETUP: ${bp.genre || 'General'} | ${bp.pov} (${bp.tense}) | Cadence=${bp.cadence || 'measured_literary'}`,
                    bp.conflict_engine ? `CONFLICT: ${bp.conflict_engine}` : null,
                    `SCENE ARC: ${scenePlan.arc_shape} (${scenePlan.value_shift})`,
                    `OPENING: ${scenePlan.opening_hook}  →  CLOSING: ${scenePlan.closing_cadence}`,
                    scenePlan.pov_objective ? `POV GOAL: ${scenePlan.pov_objective}  |  OPPOSITION: ${scenePlan.opposition || '—'}` : null,
                    scenePlan.subtext_engine ? `SUBTEXT: ${scenePlan.subtext_engine}` : null,
                    scenePlan.anchored_entities.length ? `MUST-FEATURE: ${scenePlan.anchored_entities.join(', ')}` : null,
                    `SCENES (${selectedBeats.length}): ${selectedBeats.map((b) => `[${b.causality}] ${b.title}`).join(' -> ') || 'None'}`
                  ].filter(Boolean).join('\n')}</pre>
                </SpringCollapse>
              </div>
            </DisclosureSection>
          </form>

          {/* Live Streaming Prose Canvas */}
          {(isActive || streamProse) && (
            <div className="card">
              <div className="row" style={{ marginBottom: 12 }}>
                <StatusDot
                  tone={isActive ? 'active' : runStatus === 'STAGED' ? 'ok' : 'warn'}
                  label={isActive ? 'Writing Live…' : `Draft Ready · ${runStatus}`}
                />
                <span className="mini">{countWords(streamProse).toLocaleString()} words</span>
              </div>
              <div style={{ fontFamily: 'var(--serif)', fontSize: 16.5, lineHeight: 1.88, whiteSpace: 'pre-wrap', padding: '16px 20px', borderRadius: 13, background: 'var(--well)', maxHeight: 480, overflowY: 'auto' }}>
                {streamProse || 'Compiling 4-Pillar Blueprint, Causal Beats, Scene Loom, and bitemporal facts…'}
              </div>
              {!isActive && activeRun && (
                <div className="actions" style={{ marginTop: 14 }}>
                  <Link to={`/p/${pid}/manuscript?chapter=${activeRun.chapter_id}`} className="btn btn-primary">
                    Edit in Write Studio <ArrowRight size={14} />
                  </Link>
                  {activeRun.report_id && (
                    <Link to={`/p/${pid}/doubt?report=${activeRun.report_id}`} className="btn"><ShieldCheck size={14} /> Review &amp; Approve →</Link>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Progress Log */}
          {events.length > 0 && (
            <DisclosureSection
              title="Run Activity Log"
              summary={`${events.length} step${events.length === 1 ? '' : 's'} recorded`}
              defaultOpen={false}
            >
              <div className="stack" style={{ gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                {events.map((ev, i) => (
                  <div key={`${ev.seq}-${i}`} style={{ fontSize: 12.5, padding: '6px 10px', borderRadius: 8, background: 'var(--well)' }}>
                    <strong style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--walnut)', marginRight: 8 }}>{ev.type}</strong>
                    <span>{ev.message}</span>
                  </div>
                ))}
              </div>
            </DisclosureSection>
          )}
        </div>

        <aside className="stack" style={{ gap: 12 }}>
          <div className="card">
            <div className="row" style={{ marginBottom: 12 }}>
              <div className="eyebrow" style={{ margin: 0 }}>Recent Runs</div>
              {(data.runs || []).some((r) => ['FAILED', 'CANCELED'].includes(r.status)) && (
                <button type="button" className="btn btn-xs btn-subtle" onClick={handlePrune}><Trash2 size={12} /> Clear failed</button>
              )}
            </div>
            {(data.runs || []).length === 0 ? (
              <p className="mini" style={{ margin: 0 }}>No runs recorded yet.</p>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {(data.runs || []).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`btn btn-sm ${activeRun?.id === r.id ? 'btn-secondary' : 'btn-subtle'}`}
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() => setSearchParams({ run: r.id, chapter: r.chapter_id })}
                  >
                    <span>#{r.id.replace(/^run_/, '').slice(0, 6)} · {r.attempts}/{r.max_attempts}</span>
                    <StatusDot
                      mono
                      tone={r.status === 'STAGED' ? 'ok' : r.status === 'FAILED' ? 'warn' : 'neutral'}
                      label={`${r.status} · ${money(r.actual_micros)}`}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <DisclosureSection
            icon={ShieldCheck}
            title="Active Story Rules"
            summary={`${rules.length} consistency rule${rules.length === 1 ? '' : 's'} checked automatically`}
            defaultOpen={false}
          >
            <div className="stack" style={{ gap: 7 }}>
              {rules.slice(0, 5).map((r) => (
                <div key={r.id} style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--well)' }}>
                  <div className="row">
                    <strong style={{ fontSize: 12 }}>{r.name}</strong>
                    <StatusDot tone={r.severity === 'BLOCKING' ? 'warn' : 'neutral'} label={r.severity === 'BLOCKING' ? 'Strict' : 'Advisory'} />
                  </div>
                  <div className="mini" style={{ marginTop: 2 }}>{r.description}</div>
                </div>
              ))}
              <Link to={`/p/${pid}/rules`} className="mini" style={{ textDecoration: 'underline' }}>Manage Story Rules →</Link>
            </div>
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}
