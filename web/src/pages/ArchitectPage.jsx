import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import {
  GripVertical, Plus, Trash2, Feather, Save, Users, MapPin, Package,
  RefreshCw, PenTool, BookOpen, CheckCircle2
} from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { GenerativeComposer } from '../components/MotionPrimitives';
import { StepSurfBar, DisclosureSection, StatusDot, SectionHeader } from '../components/DesignSystem';
import { LiquidChamberStage, ChamberFlowFooter } from '../components/BotanicalMotion';

const BEAT_ROLES = [
  ['hook', 'Opening Scene / Hook'],
  ['discovery', 'Discovery / Clue / World Turn'],
  ['complication', 'Rising Complication'],
  ['confrontation', 'Dialogue / Confrontation'],
  ['reversal', 'Reversal / Surprise Turn'],
  ['climax', 'Chapter Climax'],
  ['resonance', 'Aftermath / Cliffhanger']
];

const CAUSALITY_MODES = [
  ['OPENING', 'Opening · Scene Start'],
  ['THEREFORE', 'Therefore · Direct Consequence'],
  ['BUT', 'But · New Complication / Friction'],
  ['MEANWHILE', 'Meanwhile · Parallel Thread']
];

const PRESENCE_OPTIONS = [
  ['pov', 'POV Lead'],
  ['featured', 'On-Page'],
  ['mentioned', 'Mentioned'],
  ['forbidden', 'Excluded']
];

export default function ArchitectPage() {
  const { pid } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify, undoEpoch } = useStudio();

  const [data, setData] = useState(null);
  const [stage, setStage] = useState('brief');
  const [beats, setBeats] = useState([]);
  const [dragIdx, setDragIdx] = useState(null);
  const [savingMeta, setSavingMeta] = useState(false);
  const [synthesizingPrev, setSynthesizingPrev] = useState(false);
  const [addingElem, setAddingElem] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [autoBuilding, setAutoBuilding] = useState(false);
  const [suiteVariant, setSuiteVariant] = useState(0);

  const [meta, setMeta] = useState({
    title: '',
    pov: '',
    location: '',
    time_of_day: '',
    prev_summary: '',
    synopsis: '',
    plot_movement: '',
    target_tension: 5,
    target_words: 1500
  });

  const [elemForm, setElemForm] = useState({
    name: '',
    kind: 'Character',
    subtype: '',
    presence_mode: 'featured',
    chapter_role: '',
    biology: '',
    first_impression: '',
    initial_state: '',
    target_state: '',
    summary: ''
  });

  const [newBeat, setNewBeat] = useState({
    title: '',
    beat_role: 'hook',
    causality: 'OPENING',
    polarity_shift: '',
    pov_goal: '',
    obstacle: '',
    target_tension: 6,
    characters_text: '',
    items_text: '',
    detail: ''
  });

  const load = async (cid = searchParams.get('chapter') || '') => {
    try {
      const q = cid ? `?chapter=${encodeURIComponent(cid)}` : '';
      const res = await api.get(`/api/p/${pid}/architect${q}`);
      setData(res);
      const loadedBeats = res.beats || [];
      setBeats(loadedBeats);
      setNewBeat((prev) => ({
        ...prev,
        causality: loadedBeats.length === 0 ? 'OPENING' : (loadedBeats.length % 2 === 1 ? 'THEREFORE' : 'BUT'),
        beat_role: loadedBeats.length === 0 ? 'hook' : 'complication'
      }));
      if (res.chapter) {
        const effectivePrev = res.chapter.prev_summary || res.prevBridge?.summary || '';
        setMeta({
          title: res.chapter.title || '',
          pov: res.chapter.pov || '',
          location: res.chapter.location || '',
          time_of_day: res.chapter.time_of_day || '',
          prev_summary: effectivePrev,
          synopsis: res.chapter.synopsis || '',
          plot_movement: res.chapter.plot_movement || '',
          target_tension: res.chapter.target_tension || 5,
          target_words: res.chapter.target_words || res.blueprint?.target_chapter_words || 1500
        });
      }
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => { load(); }, [pid, searchParams.get('chapter'), undoEpoch]);

  const chapter = data?.chapter;
  const prevBridge = data?.prevBridge;
  const roster = data?.chapterRoster || [];
  const allEntities = data?.entities || [];
  const unitLabel = data?.blueprint?.unit_label || 'Chapter';
  const indexLabel = data?.blueprint?.index_label || 'Reference Index';

  // Build available element categories: project custom_categories + existing entities + ontology + defaults
  const elementKindOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    const add = (val) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };
    const bpCats = Array.isArray(data?.blueprint?.custom_categories) ? data.blueprint.custom_categories : [];
    bpCats.forEach(add);
    (allEntities || []).forEach((e) => add(e.kind));
    (data?.ontology || []).forEach((o) => add(o.entity_type));
    ['Character', 'Place', 'Item', 'Object', 'Faction', 'Concept', 'Source', 'Theme'].forEach(add);
    return list;
  }, [data?.blueprint?.custom_categories, data?.ontology, allEntities]);

  const unrosteredEntities = useMemo(() => {
    const rosteredIds = new Set(roster.map((r) => r.entity_id));
    return allEntities.filter((e) => !rosteredIds.has(e.id));
  }, [allEntities, roster]);

  const saveStoryBrief = async (e) => {
    if (e) e.preventDefault();
    if (!chapter) return;
    setSavingMeta(true);
    try {
      const res = await api.post(`/api/p/${pid}/chapters/${chapter.id}/meta`, meta);
      setData((prev) => ({ ...prev, chapter: res.chapter, prevBridge: res.prevBridge || prev.prevBridge }));
      notify('Saved chapter summary & story plan.', { undoId: res.undoId, onUndo: () => load(chapter.id) });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSavingMeta(false);
    }
  };

  const refreshPrevSummary = async () => {
    if (!chapter) return;
    setSynthesizingPrev(true);
    try {
      const res = await api.post(`/api/p/${pid}/chapters/${chapter.id}/synthesize-prev`, {});
      const refreshed = res.chapter?.prev_summary || res.prevBridge?.summary || '';
      setMeta((m) => ({ ...m, prev_summary: refreshed }));
      setData((prev) => ({ ...prev, chapter: res.chapter, prevBridge: res.prevBridge }));
      notify(refreshed ? `Pulled detailed recap from Chapter ${prevBridge?.prevPosition || chapter.story_position - 1}.` : 'Previous chapter has no prose or beats yet.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSynthesizingPrev(false);
    }
  };

  const handleAddChapterElement = async (e) => {
    e.preventDefault();
    if (!chapter || !elemForm.name.trim()) return;
    setAddingElem(true);
    try {
      const res = await api.post(`/api/p/${pid}/chapters/${chapter.id}/elements`, elemForm);
      setData((prev) => ({
        ...prev,
        chapterRoster: res.chapterRoster,
        entities: res.entities,
        chapter: res.chapter || prev.chapter
      }));
      if (res.chapter) {
        setMeta((m) => ({
          ...m,
          pov: res.chapter.pov || m.pov,
          location: res.chapter.location || m.location
        }));
      }
      setElemForm((f) => ({
        ...f,
        name: '',
        chapter_role: '',
        biology: '',
        first_impression: '',
        initial_state: '',
        target_state: '',
        summary: ''
      }));
      notify(`Named "${res.entity.canonical_name}" (${res.entity.kind}) for Chapter ${chapter.story_position}.`, {
        undoId: res.undoId,
        onUndo: () => load(chapter.id)
      });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setAddingElem(false);
    }
  };

  const quickAttachExistingEntity = async (entity, presenceMode = 'featured') => {
    if (!chapter) return;
    try {
      const res = await api.post(`/api/p/${pid}/lore/roster`, {
        chapter_id: chapter.id,
        entity_id: entity.id,
        presence_mode: presenceMode
      });
      setData((prev) => ({
        ...prev,
        chapterRoster: (res.roster || []).filter((r) => r.chapter_id === chapter.id)
      }));
      notify(`Added "${entity.canonical_name}" to Chapter ${chapter.story_position}.`, { undoId: res.undoId, onUndo: () => load(chapter.id) });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const removeRosterElement = async (rid) => {
    if (!chapter) return;
    try {
      const res = await api.post(`/api/p/${pid}/lore/roster/${rid}/delete`, {});
      setData((prev) => ({
        ...prev,
        chapterRoster: (res.roster || []).filter((r) => r.chapter_id === chapter.id)
      }));
      notify('Removed element from this chapter sheet.', { undoId: res.undoId, onUndo: () => load(chapter.id) });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const addBeat = async (e) => {
    e.preventDefault();
    if (!chapter || !newBeat.title.trim()) return;
    try {
      const res = await api.post(`/api/p/${pid}/beats`, { chapter_id: chapter.id, ...newBeat });
      const nextBeats = res.beats || [];
      setBeats(nextBeats);
      setNewBeat({
        title: '',
        beat_role: 'complication',
        causality: nextBeats.length % 2 === 1 ? 'THEREFORE' : 'BUT',
        polarity_shift: '',
        pov_goal: '',
        obstacle: '',
        target_tension: Math.min(10, 5 + nextBeats.length),
        characters_text: '',
        items_text: '',
        detail: ''
      });
      notify(`Added Beat ${res.beat.seq}: "${res.beat.title}"`, { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const autoBuildSuite = async (seedText = '', fast = true) => {
    if (!chapter) return;
    setAutoBuilding(true);
    try {
      const effectiveSeed = seedText || meta.synopsis || meta.plot_movement || '';
      const res = await api.post(`/api/p/${pid}/beats/auto-suite`, {
        chapter_id: chapter.id,
        seed: effectiveSeed,
        variant: suiteVariant,
        fast
      });
      setSuiteVariant((v) => v + 1);
      setBeats(res.beats || []);
      notify(`Built ${res.beats?.length || 4}-beat chapter sequence.`, {
        undoId: res.undoId,
        onUndo: () => load(chapter.id)
      });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setAutoBuilding(false);
    }
  };

  const deleteBeat = async (bid) => {
    if (!chapter) return;
    try {
      const res = await api.post(`/api/p/${pid}/beats/${bid}/delete`, { chapter_id: chapter.id });
      setBeats(res.beats || []);
      notify('Removed beat.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const onDropBeat = async (targetIdx) => {
    if (dragIdx === null || dragIdx === targetIdx || !chapter) return;
    const reordered = [...beats];
    const [moved] = reordered.splice(dragIdx, 1);
    reordered.splice(targetIdx, 0, moved);
    const updated = reordered.map((b, idx) => ({ ...b, seq: idx + 1 }));
    setBeats(updated);
    setDragIdx(null);
    try {
      const res = await api.post(`/api/p/${pid}/beats/reorder`, {
        chapter_id: chapter.id,
        order: updated.map((b) => b.id)
      });
      setBeats(res.beats || updated);
      notify('Reordered chapter beats.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
      load(chapter.id);
    }
  };

  const suggestBeat = async () => {
    if (!chapter) return;
    setSuggesting(true);
    try {
      const res = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: 'beat',
        seed: meta.synopsis || '',
        variant: Math.floor(Math.random() * 6),
        context: { chapter_id: chapter.id, fast: true }
      });
      if (res.fields) setNewBeat((prev) => ({ ...prev, ...res.fields }));
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSuggesting(false);
    }
  };

  const appendEntityToken = (field, name) => {
    setNewBeat((prev) => {
      const cur = String(prev[field] || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (cur.includes(name)) return prev;
      return { ...prev, [field]: [...cur, name].join(', ') };
    });
  };

  if (!data) {
    return (
      <StudioShell breadcrumb="Chapter Sheet">
        <div className="card">Loading Story &amp; Chapter Sheet…</div>
      </StudioShell>
    );
  }

  const isCharKind = (k) => /^(character|person|protagonist|antagonist|cast|figure|suspect|witness)/i.test(String(k || ''));
  const isPlaceKind = (k) => /^(place|location|setting|site|venue|region|area)/i.test(String(k || ''));

  const rosteredChars = roster.filter((r) => isCharKind(r.kind) && r.presence_mode !== 'forbidden');
  const rosteredPlaces = roster.filter((r) => isPlaceKind(r.kind) && r.presence_mode !== 'forbidden');
  const rosteredItems = roster.filter((r) => !isCharKind(r.kind) && !isPlaceKind(r.kind) && r.presence_mode !== 'forbidden');

  const charPills = rosteredChars.length > 0 ? rosteredChars : allEntities.filter((e) => isCharKind(e.kind));
  const itemAndPlacePills = (rosteredPlaces.length + rosteredItems.length) > 0
    ? [...rosteredPlaces, ...rosteredItems]
    : allEntities.filter((e) => !isCharKind(e.kind));

  const surfSteps = [
    {
      id: 'brief',
      num: '01',
      label: prevBridge?.hasPrevious ? 'Previous Recap & Plan' : 'Opening Context & Plan',
      summary: meta.synopsis ? `${unitLabel} plan set` : (prevBridge?.hasPrevious ? `Follows ${unitLabel} ${prevBridge.prevPosition}` : 'Set what happens'),
      done: Boolean(meta.synopsis.trim() || meta.prev_summary.trim()),
      requirementHint: `Add a ${unitLabel.toLowerCase()} summary or opening context to continue`
    },
    {
      id: 'elements',
      num: '02',
      label: `${indexLabel} for ${unitLabel} ${chapter?.story_position || 1}`,
      summary: `${roster.length} named`,
      done: roster.length > 0,
      requirementHint: `Name at least one entry for this ${unitLabel.toLowerCase()} to unlock Beats`
    },
    {
      id: 'beats',
      num: '03',
      label: `${unitLabel} Beats & Flow`,
      summary: `${beats.length} beat${beats.length === 1 ? '' : 's'} planned`,
      done: beats.length > 0
    }
  ];

  const showBrief = stage === 'all' || stage === 'brief';
  const showElements = stage === 'all' || stage === 'elements';
  const showBeats = stage === 'all' || stage === 'beats';

  const svgW = 580;
  const svgH = 122;
  const pts = beats.map((b, i) => {
    const x = beats.length === 1 ? svgW / 2 : 42 + (i * (svgW - 84)) / Math.max(1, beats.length - 1);
    const y = svgH - 22 - ((Number(b.target_tension || 5) - 1) / 9) * (svgH - 44);
    return { x, y, b };
  });
  const pathD = pts.length > 1 ? `M ${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ')}` : '';

  return (
    <StudioShell breadcrumb={`${unitLabel} Plan`}>
      <div className="page-head">
        <div>
          <div className="eyebrow">{unitLabel} Architecture · {unitLabel} {chapter?.story_position || 1}</div>
          <h1>{unitLabel} Plan &amp; Beats</h1>
          <p>
            Review what carried over from the previous {unitLabel.toLowerCase()}, assign entries from {indexLabel}, and map the sequence of beats.
          </p>
        </div>
        <div className="actions">
          <select
            className="input"
            style={{ width: 'auto' }}
            value={chapter?.id || ''}
            onChange={(e) => setSearchParams({ chapter: e.target.value })}
          >
            {(data.chapters || []).map((c) => (
              <option key={c.id} value={c.id}>{unitLabel} {c.story_position}: {c.title}</option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate(`/p/${pid}/manuscript?chapter=${chapter?.id || ''}`)}
          >
            <PenTool size={13} /> Open in Editor →
          </button>
        </div>
      </div>

      <StepSurfBar
        id="story-sheet-surf"
        steps={surfSteps}
        activeId={stage}
        onSelect={setStage}
        gated
      />

      <LiquidChamberStage stageKey={stage}>
      {/* ── STEP 01: PREVIOUS CHAPTER RECAP + WHAT HAPPENS IN THIS CHAPTER ── */}
      {showBrief && (
        <form onSubmit={saveStoryBrief} className="stack" style={{ marginBottom: 18 }}>
          <div className="card stack" style={{ gap: 14 }}>
            {prevBridge?.hasPrevious ? (
              <div className="event-plan-card" style={{ background: 'var(--well)' }}>
                <div className="row" style={{ flexWrap: 'wrap', marginBottom: 8 }}>
                  <div>
                    <div className="eyebrow" style={{ margin: 0 }}>
                      Previous Chapter Continuity · Chapter {prevBridge.prevPosition}: “{prevBridge.prevTitle}”
                    </div>
                    <div className="mini">
                      Detailed summary of what happened in Chapter {prevBridge.prevPosition} — carried directly into Chapter {chapter?.story_position}'s context contract.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary"
                    disabled={synthesizingPrev}
                    onClick={refreshPrevSummary}
                  >
                    <RefreshCw size={11} /> {synthesizingPrev ? 'Pulling…' : `Pull from Ch ${prevBridge.prevPosition}`}
                  </button>
                </div>

                <div className="field">
                  <textarea
                    rows={3}
                    value={meta.prev_summary}
                    onChange={(e) => setMeta({ ...meta, prev_summary: e.target.value })}
                    placeholder={`Write or pull a detailed summary of what happened in Chapter ${prevBridge.prevPosition} (ending location, unresolved tension, state changes)…`}
                  />
                </div>

                {(prevBridge.carryOverStates || []).length > 0 && (
                  <div className="actions" style={{ gap: 6, marginTop: 8 }}>
                    <span className="mini" style={{ fontWeight: 600 }}>Carry-over states:</span>
                    {prevBridge.carryOverStates.map((st, idx) => (
                      <span key={idx} className="pill pill-sage">{st.entity}.{st.field} = {st.value}</span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <DisclosureSection
                variant="subtle"
                icon={BookOpen}
                title="Opening Situation / Prologue Context (Chapter 1)"
                summary={meta.prev_summary ? meta.prev_summary.slice(0, 90) : 'Optional starting situation before Chapter 1 begins'}
                defaultOpen={Boolean(meta.prev_summary)}
              >
                <div className="field">
                  <label>Starting Situation Entering Chapter 1 (optional)</label>
                  <textarea
                    rows={2}
                    value={meta.prev_summary}
                    onChange={(e) => setMeta({ ...meta, prev_summary: e.target.value })}
                    placeholder="Where the world and protagonist stand right as Chapter 1 opens…"
                  />
                </div>
              </DisclosureSection>
            )}

            <SectionHeader
              eyebrow={`Chapter ${chapter?.story_position || 1} Plan`}
              title="What Happens in This Chapter"
              description="Describe the core events, setting, point-of-view lead, and dramatic turn of this chapter."
            />

            <div className="grid-4">
              <div className="field" style={{ gridColumn: 'span 2' }}>
                <label>Chapter Title</label>
                <input
                  value={meta.title}
                  onChange={(e) => setMeta({ ...meta, title: e.target.value })}
                  placeholder="e.g. The Harbor Crossing"
                />
              </div>
              <div className="field">
                <label>POV Character</label>
                <input
                  value={meta.pov}
                  onChange={(e) => setMeta({ ...meta, pov: e.target.value })}
                  placeholder="e.g. Elena Vance"
                />
              </div>
              <div className="field">
                <label>Target Word Count</label>
                <input
                  type="number"
                  min={100}
                  max={15000}
                  value={meta.target_words}
                  onChange={(e) => setMeta({ ...meta, target_words: Number(e.target.value) || 1500 })}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Primary Location / Setting</label>
                <input
                  value={meta.location}
                  onChange={(e) => setMeta({ ...meta, location: e.target.value })}
                  placeholder="e.g. North Pier Customs House, Room 4B"
                />
              </div>
              <div className="field">
                <label>Time / Chronology Marker</label>
                <input
                  value={meta.time_of_day}
                  onChange={(e) => setMeta({ ...meta, time_of_day: e.target.value })}
                  placeholder="e.g. Dawn after the storm · Day 3, 05:40"
                />
              </div>
            </div>

            <div className="field">
              <label>Detailed Chapter Description (What Will Happen in Chapter {chapter?.story_position || 1})</label>
              <textarea
                rows={4}
                value={meta.synopsis}
                onChange={(e) => setMeta({ ...meta, synopsis: e.target.value })}
                placeholder="Write a clear summary of what happens in this chapter, how it follows from the previous chapter, what obstacles arise, and where the chapter ends…"
              />
            </div>

            <div className="field">
              <label>Key State Change / Plot Movement by End of Chapter (optional)</label>
              <input
                value={meta.plot_movement}
                onChange={(e) => setMeta({ ...meta, plot_movement: e.target.value })}
                placeholder="e.g. Elena decodes the manifest, loses the brass key, and realizes Ward 3 is compromised"
              />
            </div>

            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-primary" disabled={savingMeta}>
                <Save size={13} /> {savingMeta ? 'Saving…' : 'Save Chapter Summary & Plan'}
              </button>
              {stage === 'brief' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!surfSteps[0].done}
                  title={!surfSteps[0].done ? surfSteps[0].requirementHint : undefined}
                  onClick={() => setStage('elements')}
                >
                  Next: {indexLabel} →
                </button>
              )}
            </div>
          </div>
        </form>
      )}

      {/* ── STEP 02: NAMED CHAPTER ELEMENTS (CHARACTERS, LOCATIONS & EVERY ELEMENT) ── */}
      {showElements && (
        <div className="stack" style={{ marginBottom: 18 }}>
          <div className="card stack" style={{ gap: 14 }}>
            <SectionHeader
              eyebrow={`${unitLabel} ${chapter?.story_position || 1} Entries`}
              title={`Entries Appearing in ${unitLabel} ${chapter?.story_position || 1}`}
              description={`Add any entry using your own categories — new entries are automatically registered in ${indexLabel}.`}
              actions={
                stage === 'elements' && (
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary"
                    disabled={!surfSteps[1].done}
                    title={!surfSteps[1].done ? surfSteps[1].requirementHint : undefined}
                    onClick={() => setStage('beats')}
                  >
                    Next: Plan {unitLabel} Beats →
                  </button>
                )
              }
            />

            <form onSubmit={handleAddChapterElement} className="event-plan-card stack" style={{ gap: 10, background: 'var(--well)' }}>
              <div className="grid-4">
                <div className="field">
                  <label>Category (any label)</label>
                  <input
                    className="input"
                    list="architect-category-list"
                    value={elemForm.kind}
                    onChange={(e) => setElemForm({ ...elemForm, kind: e.target.value })}
                    placeholder="e.g. Character, Concept, Source…"
                  />
                  <datalist id="architect-category-list">
                    {elementKindOptions.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>
                <div className="field" style={{ gridColumn: 'span 2' }}>
                  <label>Exact Name</label>
                  <input
                    required
                    value={elemForm.name}
                    onChange={(e) => setElemForm({ ...elemForm, name: e.target.value })}
                    placeholder={
                      elemForm.kind === 'Character' ? 'e.g. Inspector Mara Solis'
                        : elemForm.kind === 'Place' ? 'e.g. Old Clocktower Belfry'
                          : elemForm.kind === 'Object' ? 'e.g. Chipped Porcelain Teacup'
                            : 'e.g. Sealed Harbor Ledger'
                    }
                  />
                </div>
                <div className="field">
                  <label>Presence in Chapter</label>
                  <select
                    value={elemForm.presence_mode}
                    onChange={(e) => setElemForm({ ...elemForm, presence_mode: e.target.value })}
                  >
                    {PRESENCE_OPTIONS.map(([val, lbl]) => (
                      <option key={val} value={val}>{lbl}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid-3">
                <div className="field">
                  <label>Role / Function in Chapter</label>
                  <input
                    value={elemForm.chapter_role}
                    onChange={(e) => setElemForm({ ...elemForm, chapter_role: e.target.value })}
                    placeholder="e.g. Reluctant witness / Murder weapon / Meeting room"
                  />
                </div>
                <div className="field">
                  <label>Starting State (Start of Ch {chapter?.story_position || 1})</label>
                  <input
                    value={elemForm.initial_state}
                    onChange={(e) => setElemForm({ ...elemForm, initial_state: e.target.value })}
                    placeholder="e.g. Locked in drawer / Unaware of ambush"
                  />
                </div>
                <div className="field">
                  <label>Ending State (End of Ch {chapter?.story_position || 1})</label>
                  <input
                    value={elemForm.target_state}
                    onChange={(e) => setElemForm({ ...elemForm, target_state: e.target.value })}
                    placeholder="e.g. Opened & read / Wounded"
                  />
                </div>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Biology, Physiology &amp; Physical Traits</label>
                  <input
                    className="input"
                    value={elemForm.biology}
                    onChange={(e) => setElemForm({ ...elemForm, biology: e.target.value })}
                    placeholder="Age, lineage/constitution, physique, or physical makeup…"
                  />
                </div>
                <div className="field">
                  <label>Initial Description &amp; First Impression</label>
                  <input
                    className="input"
                    value={elemForm.first_impression}
                    onChange={(e) => setElemForm({ ...elemForm, first_impression: e.target.value })}
                    placeholder="Opening visual appearance, demeanor, and immediate impression…"
                  />
                </div>
              </div>

              <div className="row" style={{ flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ flex: '1 1 280px' }}
                  value={elemForm.summary}
                  onChange={(e) => setElemForm({ ...elemForm, summary: e.target.value })}
                  placeholder="Optional extra voice or continuity note…"
                />
                <button type="submit" className="btn btn-sm btn-primary" disabled={addingElem}>
                  <Plus size={13} /> {addingElem ? 'Adding…' : `Add to ${unitLabel}`}
                </button>
              </div>
            </form>

            {/* Grouped Chapter Elements Display */}
            {roster.length === 0 ? (
              <div className="mini">
                No elements assigned to Chapter {chapter?.story_position || 1} yet. Name your characters, setting, and props above, or pick from existing Story Bible entries below.
              </div>
            ) : (
              <div className="grid-3">
                {[
                  { title: 'Characters & People', icon: Users, items: roster.filter((r) => isCharKind(r.kind)) },
                  { title: 'Locations & Settings', icon: MapPin, items: roster.filter((r) => isPlaceKind(r.kind)) },
                  { title: 'Items, Concepts & Elements', icon: Package, items: roster.filter((r) => !isCharKind(r.kind) && !isPlaceKind(r.kind)) }
                ].map(({ title, icon: GroupIcon, items }) => (
                  <div key={title} className="card card-tight stack" style={{ gap: 8, background: 'var(--surface-elevated)' }}>
                    <div className="row">
                      <span className="eyebrow" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <GroupIcon size={13} /> {title} ({items.length})
                      </span>
                    </div>
                    {items.length === 0 ? (
                      <span className="mini">None named yet</span>
                    ) : (
                      items.map((r) => (
                        <div key={r.id} className={`roster-mode-pill mode-${r.presence_mode}`} style={{ justifyContent: 'space-between', width: '100%' }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className="roster-mode-tag">{r.presence_mode.toUpperCase()}</span>
                              <strong>{r.canonical_name}</strong>
                              {r.subtype && <span className="mini">({r.subtype})</span>}
                            </div>
                            {(r.chapter_role || r.initial_state || r.target_state) && (
                              <div className="mini" style={{ marginTop: 2 }}>
                                {r.chapter_role}
                                {r.initial_state ? ` · ${r.initial_state}${r.target_state ? ` → ${r.target_state}` : ''}` : ''}
                              </div>
                            )}
                            {r.biology && (
                              <div className="mini" style={{ marginTop: 2, opacity: 0.85 }}>
                                <strong>Biology:</strong> {r.biology}
                              </div>
                            )}
                            {r.first_impression && (
                              <div className="mini" style={{ marginTop: 2, opacity: 0.85 }}>
                                <strong>Impression:</strong> {r.first_impression}
                              </div>
                            )}
                          </div>
                          <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeRosterElement(r.id)} title="Remove from chapter">
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </div>
            )}

            {unrosteredEntities.length > 0 && (
              <DisclosureSection
                variant="subtle"
                title={`Quick-Attach Existing Story Bible Elements (${unrosteredEntities.length})`}
                summary="Click any existing character, location, or item from earlier chapters to include or exclude here"
                defaultOpen={false}
              >
                <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {unrosteredEntities.map((ent) => (
                    <button
                      key={ent.id}
                      type="button"
                      className="btn btn-xs btn-secondary"
                      onClick={() => quickAttachExistingEntity(ent, 'featured')}
                    >
                      + {ent.canonical_name} <span className="mini">({ent.kind})</span>
                    </button>
                  ))}
                </div>
              </DisclosureSection>
            )}
          </div>
        </div>
      )}

      {/* ── STEP 03: CHAPTER BEATS & SCENE-BY-SCENE DESCRIPTION ── */}
      {showBeats && (
        <div className="stack">
          <div style={{ marginBottom: 4 }}>
            <GenerativeComposer
              eyebrow="4-Beat Sequence Builder"
              title={`Ch ${chapter?.story_position || 1}: ${meta.title || chapter?.title || ''}`}
              placeholder="Optional direction for auto-outlining 4 causal beats from your Chapter Plan & Named Elements…"
              presets={[
                ['Discovery & Complication', 'opening discovery leads directly into a costly complication'],
                ['Dialogue Confrontation', 'high-subtext negotiation where hidden leverage surfaces'],
                ['Investigation & Clue', 'methodical examination uncovers an unexpected contradiction'],
                ['Escalation & Cliffhanger', 'rising pressure culminates in an irreversible chapter-ending turn']
              ]}
              busy={autoBuilding}
              actionLabel="Build 4 Beats"
              onGenerate={(s, fast) => autoBuildSuite(s, fast)}
            />
          </div>

          {beats.length > 0 && (
            <div className="card card-tight">
              <div className="row" style={{ marginBottom: 6, flexWrap: 'wrap' }}>
                <div className="eyebrow" style={{ margin: 0 }}>Tension Progression ({beats.length} beats)</div>
                <span className="mini">Opening → Therefore (Consequence) · But (Complication)</span>
              </div>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: 122, display: 'block' }}>
                {[2, 5, 8].map((lvl) => {
                  const gy = svgH - 22 - ((lvl - 1) / 9) * (svgH - 44);
                  return (
                    <g key={lvl}>
                      <line x1="28" y1={gy} x2={svgW - 20} y2={gy} stroke="var(--line)" strokeDasharray="2 3" />
                      <text x="18" y={gy + 3} fontSize="8.5" fill="var(--ink-muted)" fontFamily="var(--mono)">{lvl}</text>
                    </g>
                  );
                })}
                <line x1="28" y1={svgH - 22} x2={svgW - 20} y2={svgH - 22} stroke="var(--line-strong)" strokeWidth="1" />
                {pathD && <path d={pathD} fill="none" stroke="var(--walnut)" strokeWidth="1.8" />}
                {pts.map((p, idx) => (
                  <g key={p.b.id}>
                    <rect x={p.x - 4.5} y={p.y - 4.5} width="9" height="9" rx="1.5" fill={p.b.causality === 'BUT' ? 'var(--bronze)' : 'var(--forest)'} stroke="var(--surface)" strokeWidth="1.5" />
                    <text x={p.x} y={p.y - 9} textAnchor="middle" fontSize="9" fill="var(--ink-soft)" fontFamily="var(--mono)">
                      {p.b.causality || 'BEAT'} · {p.b.target_tension}
                    </text>
                    <text x={p.x} y={svgH - 6} textAnchor="middle" fontSize="9.5" fill="var(--ink-muted)" fontFamily="var(--mono)">
                      0{idx + 1} · {(p.b.beat_role || 'beat').toUpperCase()}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}

          <div className="split-grid">
            <div className="card stack" style={{ gap: 10 }}>
              <div className="row">
                <div className="eyebrow" style={{ margin: 0 }}>Ordered Chapter Beats ({beats.length}) · Drag to Reorder</div>
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => navigate(`/p/${pid}/manuscript?chapter=${chapter?.id || ''}`)}
                >
                  <CheckCircle2 size={12} /> Ready to Draft →
                </button>
              </div>

              {beats.length === 0 ? (
                <p className="mini" style={{ margin: 0 }}>
                  No beats added yet. Add each beat and describe what happens on the right, or use <strong>4-Beat Sequence Builder</strong> above.
                </p>
              ) : beats.map((b, idx) => {
                const cMode = b.causality || (idx === 0 ? 'OPENING' : 'THEREFORE');
                return (
                  <div
                    key={b.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => onDropBeat(idx)}
                    className="card card-tight"
                    style={{
                      background: 'var(--well)',
                      cursor: 'grab',
                      opacity: dragIdx === idx ? 0.55 : 1,
                      borderColor: dragIdx === idx ? 'var(--walnut)' : 'var(--line)'
                    }}
                  >
                    <div className="row" style={{ flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <GripVertical size={15} style={{ color: 'var(--ink-muted)' }} />
                        <span className={`causal-tag ${cMode === 'BUT' ? 'but' : cMode === 'THEREFORE' ? 'therefore' : ''}`}>{cMode}</span>
                        <span className="pill" style={{ fontSize: 10, textTransform: 'uppercase' }}>{b.beat_role || 'beat'}</span>
                        <strong>{b.seq}. {b.title}</strong>
                      </div>
                      <div className="actions">
                        <span className="pill">Tension {b.target_tension}/10</span>
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => deleteBeat(b.id)}><Trash2 size={13} /></button>
                      </div>
                    </div>
                    {b.detail && (
                      <p style={{ margin: '8px 0 0 23px', fontSize: 13, lineHeight: 1.5, color: 'var(--ink)' }}>
                        {b.detail}
                      </p>
                    )}
                    {(b.pov_goal || b.obstacle) && (
                      <div className="grid-2" style={{ marginTop: 6, marginLeft: 23, gap: 8 }}>
                        {b.pov_goal && <div className="mini"><strong>Goal:</strong> {b.pov_goal}</div>}
                        {b.obstacle && <div className="mini"><strong>Complication:</strong> {b.obstacle}</div>}
                      </div>
                    )}
                    {(b.characters_text || b.items_text) && (
                      <div className="actions" style={{ margin: '7px 0 0 23px', gap: 6 }}>
                        {b.characters_text && <StatusDot tone="ok" label={`Characters: ${b.characters_text}`} />}
                        {b.items_text && <span className="pill">Places &amp; Elements: {b.items_text}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <aside className="stack" style={{ gap: 11 }}>
              <div className="card stack" style={{ gap: 10 }}>
                <div className="row">
                  <strong style={{ fontSize: 14 }}>Add Chapter Beat #{beats.length + 1}</strong>
                  <button type="button" className="btn btn-xs btn-subtle" onClick={suggestBeat} disabled={suggesting}>
                    <Feather size={11} /> {suggesting ? 'Drafting…' : 'Auto-Fill Beat'}
                  </button>
                </div>

                <form onSubmit={addBeat} className="stack" style={{ gap: 10 }}>
                  <div className="field">
                    <label>Beat Headline</label>
                    <input
                      required
                      value={newBeat.title}
                      onChange={(e) => setNewBeat({ ...newBeat, title: e.target.value })}
                      placeholder="e.g. Elena unlocks the customs ledger at North Pier"
                    />
                  </div>

                  <div className="field">
                    <label>What Happens in This Beat (Detailed Scene Description)</label>
                    <textarea
                      rows={4}
                      value={newBeat.detail}
                      onChange={(e) => setNewBeat({ ...newBeat, detail: e.target.value })}
                      placeholder="Describe the action, dialogue turn, sensory atmosphere, and what changes by the end of this beat…"
                    />
                  </div>

                  <div className="grid-2">
                    <div className="field">
                      <label>Causal Link</label>
                      <select value={newBeat.causality} onChange={(e) => setNewBeat({ ...newBeat, causality: e.target.value })}>
                        {CAUSALITY_MODES.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>Beat Role</label>
                      <select value={newBeat.beat_role} onChange={(e) => setNewBeat({ ...newBeat, beat_role: e.target.value })}>
                        {BEAT_ROLES.map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label>Characters in Beat</label>
                    <input
                      value={newBeat.characters_text}
                      onChange={(e) => setNewBeat({ ...newBeat, characters_text: e.target.value })}
                      placeholder="Click named characters below or type comma-separated names…"
                    />
                    {charPills.length > 0 && (
                      <div className="actions" style={{ gap: 4, marginTop: 4 }}>
                        {charPills.slice(0, 8).map((c) => (
                          <button
                            key={c.entity_id || c.id}
                            type="button"
                            className="btn btn-xs btn-subtle"
                            onClick={() => appendEntityToken('characters_text', c.canonical_name)}
                          >
                            + {c.canonical_name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label>Locations, Items &amp; Props Used</label>
                    <input
                      value={newBeat.items_text}
                      onChange={(e) => setNewBeat({ ...newBeat, items_text: e.target.value })}
                      placeholder="Click named places/props below or type comma-separated names…"
                    />
                    {itemAndPlacePills.length > 0 && (
                      <div className="actions" style={{ gap: 4, marginTop: 4 }}>
                        {itemAndPlacePills.slice(0, 8).map((it) => (
                          <button
                            key={it.entity_id || it.id}
                            type="button"
                            className="btn btn-xs btn-subtle"
                            onClick={() => appendEntityToken('items_text', it.canonical_name)}
                          >
                            + {it.canonical_name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <DisclosureSection
                    variant="subtle"
                    title="Goal, Obstacle & Tension"
                    summary={`Tension ${newBeat.target_tension}/10${newBeat.pov_goal ? ` · Goal: ${newBeat.pov_goal}` : ''}`}
                    defaultOpen={false}
                  >
                    <div className="grid-2">
                      <div className="field">
                        <label>POV Goal</label>
                        <input value={newBeat.pov_goal} onChange={(e) => setNewBeat({ ...newBeat, pov_goal: e.target.value })} placeholder="Immediate objective" />
                      </div>
                      <div className="field">
                        <label>Obstacle / Friction</label>
                        <input value={newBeat.obstacle} onChange={(e) => setNewBeat({ ...newBeat, obstacle: e.target.value })} placeholder="What resists them" />
                      </div>
                    </div>
                    <div className="field">
                      <label>Scene Tension: <strong>{newBeat.target_tension}/10</strong></label>
                      <input type="range" min={1} max={10} value={newBeat.target_tension} onChange={(e) => setNewBeat({ ...newBeat, target_tension: Number(e.target.value) })} />
                    </div>
                  </DisclosureSection>

                  <button type="submit" className="btn btn-primary">
                    <Plus size={14} /> Add Beat to Chapter {chapter?.story_position || 1}
                  </button>
                </form>
              </div>
            </aside>
          </div>
        </div>
      )}
      </LiquidChamberStage>

      <ChamberFlowFooter
        steps={surfSteps}
        activeId={stage}
        onSelect={setStage}
        gated
        finalActions={
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => navigate(`/p/${pid}/manuscript?chapter=${chapter?.id || ''}`)}
          >
            <PenTool size={13} /> Open Manuscript Desk →
          </button>
        }
      />
    </StudioShell>
  );
}
