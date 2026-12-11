import React, { useEffect, useState, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Plus, Search, Feather, Trash2, ArrowLeft, ArrowRight, Save,
  Users, Package, MapPin, CalendarClock, FileText, RefreshCw, CheckCircle2, Pencil, Check, X
} from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { ATTRIBUTE_PRESETS } from '../components/RuleStudio';
import { GenerativeComposer, SpringSegBar } from '../components/MotionPrimitives';
import { StepSurfBar, StatusDot, DisclosureSection } from '../components/DesignSystem';
import LoreIngestWorkbench from '../components/LoreIngestWorkbench';
import AnimatedSuggestionInput from '../components/AnimatedSuggestionInput';
import AdaptiveEvolutionPanel from '../components/AdaptiveEvolutionPanel';

const INDEX_SEARCH_SUGGESTIONS = [
  'Search names, roles, biology, or locations…',
  'Try searching a character name, skill, or faction…',
  'Try searching a theorem, case study, or course term…',
  'Try searching an artifact, clue, or setting…'
];

const PRESENCE_MODES = [
  ['pov', 'POV Lead'],
  ['featured', 'Featured'],
  ['mentioned', 'Mentioned / Used'],
  ['forbidden', 'Forbidden (Block)']
];

const PRESENCE_NEXT = {
  pov: 'featured',
  featured: 'mentioned',
  mentioned: 'forbidden',
  forbidden: 'featured'
};

export function LorePage() {
  const { pid } = useParams();
  const navigate = useNavigate();
  const { notify, refreshMe, undoEpoch } = useStudio();

  const [data, setData] = useState(null);
  const [activeSec, setActiveSec] = useState('registry'); // 'registry' | 'matrix' | 'events' | 'import' | 'all'
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('All');
  const [importanceFilter, setImportanceFilter] = useState('all');
  const [selectedChapterId, setSelectedChapterId] = useState('');

  const [form, setForm] = useState({
    canonical_name: '',
    kind: 'Character',
    subtype: '',
    importance: 'major',
    biology: '',
    first_impression: '',
    summary: '',
    voice_notes: '',
    alias: '',
    fact_predicate: 'liveness',
    fact_value: 'alive',
    fact_valid_from: 1,
    assign_chapter_id: '',
    presence_mode: 'featured'
  });

  const [eventForm, setEventForm] = useState({
    title: '',
    character_names: '',
    object_names: '',
    location_name: '',
    time_marker: '',
    event_action: '',
    plot_movement: '',
    consequence_fact: ''
  });

  const [chMetaForm, setChMetaForm] = useState({
    title: '',
    pov: '',
    location: '',
    time_of_day: '',
    synopsis: '',
    plot_movement: ''
  });

  const [suggesting, setSuggesting] = useState(false);
  const [batching, setBatching] = useState(false);
  const [syncingBeats, setSyncingBeats] = useState(false);
  const [packVariant, setPackVariant] = useState(0);
  const [editingIndexName, setEditingIndexName] = useState(false);
  const [indexNameDraft, setIndexNameDraft] = useState('');
  const [newCategoryDraft, setNewCategoryDraft] = useState('');
  const [renamingCategory, setRenamingCategory] = useState(null);
  const [renameCatDraft, setRenameCatDraft] = useState('');

  const load = async () => {
    try {
      const res = await api.get(`/api/p/${pid}/lore`);
      setData(res);
      if (res.chapters?.length > 0) {
        setSelectedChapterId((cur) => {
          const valid = res.chapters.find((c) => c.id === cur);
          return valid ? cur : res.chapters[0].id;
        });
      }
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  const activeChapter = useMemo(
    () => (data?.chapters || []).find((c) => c.id === selectedChapterId) || data?.chapters?.[0] || null,
    [data?.chapters, selectedChapterId]
  );

  useEffect(() => {
    if (activeChapter) {
      setChMetaForm({
        title: activeChapter.title || '',
        pov: activeChapter.pov || '',
        location: activeChapter.location || '',
        time_of_day: activeChapter.time_of_day || '',
        synopsis: activeChapter.synopsis || '',
        plot_movement: activeChapter.plot_movement || ''
      });
    }
  }, [activeChapter?.id]);

  const arena = data?.arena || {
    key: 'literary',
    label: 'Writing Project',
    tagline: 'Track every person, place, object, concept, or source across sections.',
    vocab: {}
  };
  const indexLabel = data?.blueprint?.index_label || 'Reference Index';
  const unitLabel = data?.blueprint?.unit_label || 'Chapter';

  const availableCategories = useMemo(() => {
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
    (data?.entities || []).forEach((e) => add(e.kind));
    if (list.length === 0) ['Character', 'Place', 'Item', 'Object', 'Faction'].forEach(add);
    return list;
  }, [data?.blueprint?.custom_categories, data?.entities]);

  const saveIndexLabel = async () => {
    const trimmed = indexNameDraft.trim();
    if (!trimmed) { setEditingIndexName(false); return; }
    try {
      await api.post(`/api/p/${pid}/taxonomy`, { index_label: trimmed });
      setEditingIndexName(false);
      await refreshMe(pid);
      load();
      notify(`Renamed index to "${trimmed}".`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const addCustomCategory = async () => {
    const clean = newCategoryDraft.trim();
    if (!clean) return;
    try {
      await api.post(`/api/p/${pid}/taxonomy`, { add_category: clean });
      setNewCategoryDraft('');
      setForm((prev) => ({ ...prev, kind: clean }));
      await refreshMe(pid);
      load();
      notify(`Added category "${clean}".`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const commitCategoryRename = async (fromCat) => {
    const toCat = renameCatDraft.trim();
    if (!toCat || toCat === fromCat) { setRenamingCategory(null); return; }
    try {
      await api.post(`/api/p/${pid}/taxonomy`, { rename_category: { from: fromCat, to: toCat } });
      if (kindFilter === fromCat) setKindFilter(toCat);
      setRenamingCategory(null);
      await refreshMe(pid);
      load();
      notify(`Renamed category "${fromCat}" to "${toCat}".`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.entities || []).filter((e) => {
      const mKind = kindFilter === 'All' || e.kind === kindFilter;
      const mImp = importanceFilter === 'all' || (e.importance || 'supporting') === importanceFilter;
      const mQ = !q
        || e.canonical_name.toLowerCase().includes(q)
        || (e.summary || '').toLowerCase().includes(q)
        || (e.subtype || '').toLowerCase().includes(q);
      return mKind && mImp && mQ;
    });
  }, [data, query, kindFilter, importanceFilter]);

  const chapterRoster = useMemo(
    () => (data?.roster || []).filter((r) => r.chapter_id === activeChapter?.id),
    [data?.roster, activeChapter?.id]
  );

  const chapterEvents = useMemo(
    () => (data?.plannedEvents || []).filter((ev) => ev.chapter_id === activeChapter?.id),
    [data?.plannedEvents, activeChapter?.id]
  );

  const unassignedEntities = useMemo(() => {
    const assignedSet = new Set(chapterRoster.map((r) => r.entity_id));
    return (data?.entities || []).filter((e) => !assignedSet.has(e.id));
  }, [data?.entities, chapterRoster]);

  const addEntity = async (e) => {
    e.preventDefault();
    if (!form.canonical_name.trim()) return;
    try {
      const res = await api.post(`/api/p/${pid}/lore`, form);
      setForm((prev) => ({
        ...prev,
        canonical_name: '',
        subtype: '',
        biology: '',
        first_impression: '',
        summary: '',
        voice_notes: '',
        alias: '',
        fact_predicate: prev.kind === 'Character' ? 'liveness' : 'status',
        fact_value: prev.kind === 'Character' ? 'alive' : prev.kind === 'Place' ? 'active' : 'intact'
      }));
      refreshMe(pid);
      notify(`Added "${res.entity.canonical_name}" to ${indexLabel}.`);
      load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const suggestEntity = async (seedText = '', kindOverride = '', fast = true) => {
    setSuggesting(true);
    try {
      const targetKind = kindOverride || form.kind;
      const res = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: 'entity',
        seed: seedText,
        variant: Math.floor(Math.random() * 12),
        context: { kind: targetKind, fast }
      });
      if (res.fields) {
        setForm((prev) => ({
          ...prev,
          ...res.fields,
          importance: res.fields.importance || (res.fields.kind === 'Object' ? 'micro' : 'supporting')
        }));
      }
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSuggesting(false);
    }
  };

  const generateEnsemble = async (seedText = '', fast = true) => {
    setBatching(true);
    try {
      const ideated = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: 'entity_pack',
        seed: seedText,
        variant: packVariant,
        context: { fast }
      });
      setPackVariant((v) => v + 1);
      const items = ideated.fields?.entities || [];
      if (!items.length) throw new Error('No ensemble entries returned.');
      const saved = await api.post(`/api/p/${pid}/lore/batch`, { entities: items });
      refreshMe(pid);
      notify(`Added ${saved.created?.length || items.length} arena-matched entries to your Story Bible.`, {
        undoId: saved.undoId,
        onUndo: load
      });
      load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBatching(false);
    }
  };

  const deleteEntity = async (eid) => {
    try {
      const res = await api.post(`/api/p/${pid}/entity/${eid}/delete`, {});
      refreshMe(pid);
      notify('Removed entry from Story Bible.', { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const upsertRoster = async (entityId, presenceMode = 'featured', chapterRole = '') => {
    if (!activeChapter) return;
    try {
      const res = await api.post(`/api/p/${pid}/lore/roster`, {
        chapter_id: activeChapter.id,
        entity_id: entityId,
        presence_mode: presenceMode,
        chapter_role: chapterRole
      });
      setData((prev) => ({ ...prev, roster: res.roster }));
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const removeRoster = async (rosterId) => {
    try {
      const res = await api.post(`/api/p/${pid}/lore/roster/${rosterId}/delete`, {});
      setData((prev) => ({ ...prev, roster: res.roster }));
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const saveChapterPlanMeta = async (e) => {
    if (e) e.preventDefault();
    if (!activeChapter) return;
    try {
      await api.post(`/api/p/${pid}/chapters/${activeChapter.id}/meta`, chMetaForm);
      notify(`Saved Chapter ${activeChapter.story_position} setting, time & plot movement.`);
      load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const addPlannedEvent = async (e) => {
    e.preventDefault();
    if (!activeChapter || (!eventForm.title.trim() && !eventForm.event_action.trim())) return;
    try {
      const res = await api.post(`/api/p/${pid}/lore/events`, {
        chapter_id: activeChapter.id,
        ...eventForm,
        title: eventForm.title.trim() || eventForm.event_action.trim().slice(0, 72)
      });
      setData((prev) => ({ ...prev, plannedEvents: res.plannedEvents }));
      setEventForm({
        title: '',
        character_names: '',
        object_names: '',
        location_name: activeChapter.location || '',
        time_marker: activeChapter.time_of_day || '',
        event_action: '',
        plot_movement: '',
        consequence_fact: ''
      });
      notify(`Pre-planned "${res.event.title}" for Chapter ${activeChapter.story_position}.`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const toggleEventStatus = async (ev) => {
    const order = ['planned', 'woven', 'deferred'];
    const next = order[(order.indexOf(ev.status) + 1) % order.length];
    try {
      const res = await api.post(`/api/p/${pid}/lore/events/${ev.id}/update`, { status: next });
      setData((prev) => ({ ...prev, plannedEvents: res.plannedEvents }));
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const deletePlannedEvent = async (evId) => {
    try {
      const res = await api.post(`/api/p/${pid}/lore/events/${evId}/delete`, {});
      setData((prev) => ({ ...prev, plannedEvents: res.plannedEvents }));
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const syncEventsToBeats = async () => {
    if (!activeChapter) return;
    setSyncingBeats(true);
    try {
      const res = await api.post(`/api/p/${pid}/lore/events/sync-beats`, { chapter_id: activeChapter.id });
      notify(`Synced ${res.beats.length} pre-planned events into Chapter ${activeChapter.story_position}'s causal Scene Beats!`, {
        undoId: res.undoId,
        onUndo: load
      });
      load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSyncingBeats(false);
    }
  };

  if (!data) return <StudioShell breadcrumb="Reference Index"><div className="card">Loading Reference Index…</div></StudioShell>;

  const microCount = (data.entities || []).filter((e) => e.kind === 'Object' || e.importance === 'micro').length;
  const surfSteps = [
    { id: 'registry', num: '01', label: 'All Entries', summary: `${data.entities?.length || 0} entries`, done: (data.entities?.length || 0) > 0 },
    { id: 'matrix', num: '02', label: `${unitLabel} Assignments`, summary: `${data.roster?.length || 0} bindings`, done: (data.roster?.length || 0) > 0 },
    { id: 'events', num: '03', label: 'Planned Events', summary: `${data.plannedEvents?.length || 0} planned`, done: (data.plannedEvents?.length || 0) > 0 },
    { id: 'import', num: '04', label: 'Import Notes / Outline', summary: 'Extract entries from text', done: Boolean(data.blueprint?.raw_lore_text) }
  ];

  const showRegistry = activeSec === 'all' || activeSec === 'registry';
  const showMatrix = activeSec === 'all' || activeSec === 'matrix';
  const showEvents = activeSec === 'all' || activeSec === 'events';
  const showImport = activeSec === 'all' || activeSec === 'import';

  return (
    <StudioShell breadcrumb={indexLabel}>
      <div className="page-head">
        <div>
          <div className="eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>{data.blueprint?.genre || arena.label}</span>
            <span>·</span>
            <span>{data.blueprint?.audience || 'General'}</span>
          </div>
          {editingIndexName ? (
            <div className="actions" style={{ gap: 6, marginTop: 4 }}>
              <input
                className="input"
                autoFocus
                value={indexNameDraft}
                onChange={(e) => setIndexNameDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') saveIndexLabel(); if (e.key === 'Escape') setEditingIndexName(false); }}
                style={{ fontSize: 22, fontFamily: 'var(--serif)', maxWidth: 320 }}
              />
              <button type="button" className="btn btn-sm btn-primary" onClick={saveIndexLabel}><Check size={13} /> Save</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingIndexName(false)}><X size={13} /></button>
            </div>
          ) : (
            <h1 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>{indexLabel}</span>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                title="Rename this index"
                onClick={() => { setIndexNameDraft(indexLabel); setEditingIndexName(true); }}
              >
                <Pencil size={13} />
              </button>
            </h1>
          )}
          <p>Organize every person, place, object, concept, or source — add or rename categories anytime to match your book.</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={() => setActiveSec(activeSec === 'import' ? 'registry' : 'import')}>
            <FileText size={13} /> {activeSec === 'import' ? 'Back to Entries' : 'Import Notes / Outline'}
          </button>
          {activeChapter && (
            <button type="button" className="btn btn-primary" onClick={() => navigate(`/p/${pid}/manuscript?chapter=${activeChapter.id}`)}>
              Write {unitLabel} {activeChapter.story_position} <ArrowRight size={13} />
            </button>
          )}
        </div>
      </div>

      <StepSurfBar
        id="grand-lore-surf"
        steps={surfSteps}
        activeId={activeSec}
        onSelect={setActiveSec}
      />

      {/* ====================================================================
         04 · IMPORT EXTERNAL LORE / SYNOPSIS / PLOT PROSE
         ==================================================================== */}
      {showImport && (
        <div style={{ marginBottom: 16 }}>
          <LoreIngestWorkbench
            mode="project"
            projectId={pid}
            domain={data.project?.domain || 'narrative'}
            initialRawText={data.blueprint?.raw_lore_text || ''}
            onApplied={() => {
              refreshMe(pid);
              load();
              setActiveSec('matrix');
            }}
          />
        </div>
      )}

      {/* ====================================================================
         01 · MASTER REGISTRY (CHARACTERS, ITEMS, TINY OBJECTS, PLACES, FACTIONS)
         ==================================================================== */}
      {showRegistry && (
        <div style={{ marginBottom: 16 }}>
          <GenerativeComposer
            eyebrow={`${data.blueprint?.genre || arena.label} · ${indexLabel}`}
            title={`Generate ${indexLabel} Entries`}
            subtitle={`Creates connected entries tailored to "${data.project.title}" (${data.blueprint?.audience || 'General'}).`}
            placeholder={`Describe entries to generate for "${data.project.title}"…`}
            actionLabel="Generate 3 Entries"
            busy={batching}
            presets={[
              ['Lead + Setting + Detail', 'central subject, key detail & primary setting'],
              ['Counterpart & Turning Point', 'key foil, contested item & pivotal scene'],
              ['Supporting Details Pack', 'supporting figure, recurring motif & background context']
            ]}
            onGenerate={(seedText, fast) => generateEnsemble(seedText, fast)}
          />

          <div className="split-grid" style={{ marginTop: 14 }}>
            <div className="stack">
              <div className="card card-tight stack" style={{ gap: 8 }}>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <AnimatedSuggestionInput
                    leftIcon={<Search size={14} />}
                    wrapperStyle={{ flex: '1 1 220px' }}
                    suggestions={INDEX_SEARCH_SUGGESTIONS}
                    intervalMs={2800}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <SpringSegBar
                    id="lore-importance-filter"
                    size="sm"
                    value={importanceFilter}
                    onChange={setImportanceFilter}
                    options={[
                      ['all', 'All Scales'],
                      ['major', 'Major'],
                      ['supporting', 'Supporting'],
                      ['micro', 'Tiny / Micro']
                    ]}
                  />
                </div>
                <div className="actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-xs ${kindFilter === 'All' ? 'btn-primary' : 'btn-subtle'}`}
                    onClick={() => setKindFilter('All')}
                  >
                    All ({data.entities?.length || 0})
                  </button>
                  {availableCategories.map((cat) => (
                    renamingCategory === cat ? (
                      <span key={cat} className="actions" style={{ gap: 4 }}>
                        <input
                          className="input"
                          autoFocus
                          value={renameCatDraft}
                          onChange={(e) => setRenameCatDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') commitCategoryRename(cat); if (e.key === 'Escape') setRenamingCategory(null); }}
                          style={{ height: 26, fontSize: 12, width: 120 }}
                        />
                        <button type="button" className="btn btn-xs btn-primary" onClick={() => commitCategoryRename(cat)}><Check size={11} /></button>
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => setRenamingCategory(null)}><X size={11} /></button>
                      </span>
                    ) : (
                      <span key={cat} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        <button
                          type="button"
                          className={`btn btn-xs ${kindFilter === cat ? 'btn-primary' : 'btn-subtle'}`}
                          onClick={() => setKindFilter(cat)}
                        >
                          {cat}
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs btn-ghost"
                          style={{ padding: '2px 4px' }}
                          title={`Rename category "${cat}"`}
                          onClick={() => { setRenamingCategory(cat); setRenameCatDraft(cat); }}
                        >
                          <Pencil size={10} />
                        </button>
                      </span>
                    )
                  ))}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
                    <input
                      className="input"
                      style={{ height: 26, fontSize: 12, width: 135 }}
                      value={newCategoryDraft}
                      onChange={(e) => setNewCategoryDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomCategory(); } }}
                      placeholder="+ New category"
                    />
                    {newCategoryDraft.trim() && (
                      <button type="button" className="btn btn-xs btn-secondary" onClick={addCustomCategory}>Add</button>
                    )}
                  </span>
                </div>
              </div>

              <div className="grid-2">
                {filtered.length === 0 ? (
                  <div className="card" style={{ gridColumn: '1 / -1' }}>
                    <p className="mini" style={{ margin: 0 }}>
                      No entries match this filter yet. Add characters, items, tiny objects, or places on the right — or click <strong>Import External Lore</strong> above to extract them from a synopsis!
                    </p>
                  </div>
                ) : filtered.map((ent) => {
                  const entFacts = (data.facts || []).filter((f) => f.subject_id === ent.id);
                  const entChapters = (data.roster || []).filter((r) => r.entity_id === ent.id);
                  return (
                    <div key={ent.id} className="card card-tight stack" style={{ gap: 7 }}>
                      <div className="row">
                        <div style={{ minWidth: 0 }}>
                          <Link to={`/p/${pid}/entity/${ent.id}`} style={{ fontWeight: 700, fontSize: 15, fontFamily: 'var(--serif)' }}>
                            {ent.canonical_name}
                          </Link>
                          {ent.subtype && <div className="mini" style={{ fontSize: 11 }}>{ent.subtype}</div>}
                        </div>
                        <div className="actions" style={{ gap: 4 }}>
                          <span className="pill">{ent.kind === 'Object' ? 'Tiny Object' : ent.kind}</span>
                          {ent.importance === 'micro' && <span className="pill pill-walnut">Micro</span>}
                          <button type="button" className="btn btn-xs btn-ghost" onClick={() => deleteEntity(ent.id)} title="Remove"><Trash2 size={12} /></button>
                        </div>
                      </div>
                      {ent.biology && (
                        <div className="mini" style={{ color: 'var(--ink-soft)' }}>
                          <strong>Biology / Traits:</strong> {ent.biology}
                        </div>
                      )}
                      {ent.first_impression && (
                        <div className="mini" style={{ color: 'var(--ink-soft)' }}>
                          <strong>Impression:</strong> {ent.first_impression}
                        </div>
                      )}
                      {!ent.biology && !ent.first_impression && ent.summary && (
                        <p className="mini" style={{ margin: 0, color: 'var(--ink-soft)' }}>{ent.summary}</p>
                      )}
                      <div className="actions" style={{ gap: 5, flexWrap: 'wrap' }}>
                        {entFacts.slice(0, 3).map((f) => (
                          <span key={f.id} className={`pill ${['destroyed', 'dead', 'missing', 'burned', 'tampered'].includes(String(f.object_value).toLowerCase()) ? 'pill-danger' : 'pill-sage'}`}>
                            {f.predicate}: {f.object_value} (Ch {f.valid_from})
                          </span>
                        ))}
                        {entChapters.slice(0, 4).map((rc) => (
                          <span key={rc.id} className="pill" title={`Chapter ${rc.story_position}: ${rc.presence_mode}`}>
                            Ch {rc.story_position} · {rc.presence_mode}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <aside className="stack" style={{ gap: 12 }}>
              <DisclosureSection
                icon={Plus}
                title={`Add Entry to ${indexLabel}`}
                summary="Use any category or create your own"
                defaultOpen
                actions={
                  <button type="button" className="btn btn-xs btn-subtle" onClick={() => suggestEntity()} disabled={suggesting}>
                    <Feather size={11} /> {suggesting ? 'Drafting…' : 'Suggest'}
                  </button>
                }
              >
                <datalist id="lore-attr-list">
                  {ATTRIBUTE_PRESETS.map((a) => <option key={a} value={a} />)}
                </datalist>
                <datalist id="lore-category-list">
                  {availableCategories.map((c) => <option key={c} value={c} />)}
                </datalist>
                <form onSubmit={addEntity} className="stack" style={{ gap: 9 }}>
                  <div className="field">
                    <label>Name</label>
                    <input
                      className="input"
                      required
                      value={form.canonical_name}
                      onChange={(e) => setForm({ ...form, canonical_name: e.target.value })}
                      placeholder="e.g. Elena Vance, Treaty of 1848, Brass Compass…"
                    />
                  </div>
                  <div className="grid-2" style={{ gap: 8 }}>
                    <div className="field">
                      <label>Category (any label)</label>
                      <input
                        className="input"
                        list="lore-category-list"
                        required
                        value={form.kind}
                        onChange={(e) => {
                          const nextK = e.target.value;
                          setForm({
                            ...form,
                            kind: nextK,
                            importance: nextK === 'Object' ? 'micro' : 'supporting',
                            fact_predicate: nextK === 'Character' ? 'liveness' : 'status',
                            fact_value: nextK === 'Character' ? 'alive' : nextK === 'Place' ? 'active' : 'intact'
                          });
                        }}
                        placeholder="Character, Concept, Source…"
                      />
                    </div>
                    <div className="field">
                      <label>Scale / Detail Level</label>
                      <select className="input" value={form.importance} onChange={(e) => setForm({ ...form, importance: e.target.value })}>
                        <option value="major">Major Anchor</option>
                        <option value="supporting">Supporting</option>
                        <option value="minor">Minor / Background</option>
                        <option value="micro">Micro-Detail / Tiny Prop</option>
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label>Role in Story / {unitLabel}</label>
                    <input
                      className="input"
                      value={form.subtype}
                      onChange={(e) => setForm({ ...form, subtype: e.target.value })}
                      placeholder="e.g. POV Protagonist, Rival Disciple, Witness, Setting…"
                    />
                  </div>
                  <div className="field">
                    <label>Biology, Lineage &amp; Physical Traits</label>
                    <textarea
                      className="input"
                      rows={2}
                      value={form.biology}
                      onChange={(e) => setForm({ ...form, biology: e.target.value })}
                      placeholder="Age, physiology, bloodline/constitution, build, scars, or material properties…"
                    />
                  </div>
                  <div className="field">
                    <label>Initial Description &amp; First Impression</label>
                    <textarea
                      className="input"
                      rows={2}
                      value={form.first_impression}
                      onChange={(e) => setForm({ ...form, first_impression: e.target.value })}
                      placeholder="Opening visual appearance, demeanor, attire, voice, and immediate impression…"
                    />
                  </div>

                  <DisclosureSection
                    variant="subtle"
                    title="Alias, Starting State & Chapter Binding"
                    summary={`${form.fact_predicate}=${form.fact_value}${form.assign_chapter_id ? ' · Bound to chapter' : ''}`}
                    defaultOpen={false}
                  >
                    <div className="field">
                      <label>Nickname / Short Alias</label>
                      <input className="input" value={form.alias} onChange={(e) => setForm({ ...form, alias: e.target.value })} placeholder="Optional nickname or title" />
                    </div>
                    <div className="grid-2" style={{ gap: 6 }}>
                      <div className="field"><label>Attribute</label><input className="input" list="lore-attr-list" value={form.fact_predicate} onChange={(e) => setForm({ ...form, fact_predicate: e.target.value })} /></div>
                      <div className="field"><label>Starting Value</label><input className="input" value={form.fact_value} onChange={(e) => setForm({ ...form, fact_value: e.target.value })} /></div>
                    </div>
                    <div className="grid-2" style={{ gap: 6 }}>
                      <div className="field">
                        <label>Assign to Chapter</label>
                        <select className="input" value={form.assign_chapter_id} onChange={(e) => setForm({ ...form, assign_chapter_id: e.target.value })}>
                          <option value="">All / Unassigned</option>
                          {(data.chapters || []).map((c) => (
                            <option key={c.id} value={c.id}>Ch {c.story_position}: {c.title}</option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label>Chapter Presence</label>
                        <select className="input" value={form.presence_mode} onChange={(e) => setForm({ ...form, presence_mode: e.target.value })}>
                          {PRESENCE_MODES.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
                        </select>
                      </div>
                    </div>
                  </DisclosureSection>

                  <button type="submit" className="btn btn-primary"><Plus size={14} /> Add to {indexLabel}</button>
                </form>
              </DisclosureSection>
            </aside>
          </div>
        </div>
      )}

      {/* ====================================================================
         02 · PER-CHAPTER CAST, TINY OBJECTS & LOCATIONS MATRIX
         ==================================================================== */}
      {showMatrix && (
        <section className="card stack" style={{ gap: 14, marginBottom: 16 }}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <div>
              <div className="eyebrow" style={{ margin: 0 }}>02 · Per-Chapter Cast, Objects &amp; Locations Control</div>
              <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 20 }}>
                Control Every Name, Tiny Object &amp; Sub-Area Per Chapter
              </h2>
            </div>
            <StatusDot tone="ok" label="Enforced in AI Writer & Story Check" />
          </div>

          {/* Chapter Selector Bar */}
          <div className="actions" style={{ gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
            {(data.chapters || []).map((ch) => {
              const count = (data.roster || []).filter((r) => r.chapter_id === ch.id).length;
              return (
                <button
                  key={ch.id}
                  type="button"
                  className={`btn btn-sm ${activeChapter?.id === ch.id ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSelectedChapterId(ch.id)}
                >
                  Ch {ch.story_position}: {ch.title} {count > 0 ? `(${count})` : ''}
                </button>
              );
            })}
          </div>

          {activeChapter && (
            <>
              {/* Chapter Setting, Time & Plot Movement Header */}
              <form onSubmit={saveChapterPlanMeta} className="card card-tight stack" style={{ gap: 10, background: 'var(--well)' }}>
                <div className="grid-4">
                  <div className="field">
                    <label>Chapter Title</label>
                    <input className="input" value={chMetaForm.title} onChange={(e) => setChMetaForm({ ...chMetaForm, title: e.target.value })} />
                  </div>
                  <div className="field">
                    <label>POV Character</label>
                    <input className="input" value={chMetaForm.pov} onChange={(e) => setChMetaForm({ ...chMetaForm, pov: e.target.value })} placeholder="Canonical POV name" />
                  </div>
                  <div className="field">
                    <label>Primary Location / Area</label>
                    <input className="input" value={chMetaForm.location} onChange={(e) => setChMetaForm({ ...chMetaForm, location: e.target.value })} placeholder="Specific room or setting" />
                  </div>
                  <div className="field">
                    <label>Time / Chronology Marker</label>
                    <input className="input" value={chMetaForm.time_of_day} onChange={(e) => setChMetaForm({ ...chMetaForm, time_of_day: e.target.value })} placeholder="e.g. Day 2 · 21:15 · Dusk" />
                  </div>
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label>Chapter Synopsis</label>
                    <input className="input" value={chMetaForm.synopsis} onChange={(e) => setChMetaForm({ ...chMetaForm, synopsis: e.target.value })} placeholder="Brief summary of what happens in this chapter…" />
                  </div>
                  <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
                    <div className="field" style={{ flex: 1 }}>
                      <label>Chapter Plot Movement (Start → End Shift)</label>
                      <input className="input" value={chMetaForm.plot_movement} onChange={(e) => setChMetaForm({ ...chMetaForm, plot_movement: e.target.value })} placeholder="e.g. Suspicion → Concrete Discovery" />
                    </div>
                    <button type="submit" className="btn btn-sm btn-secondary"><Save size={12} /> Save Chapter Plan</button>
                  </div>
                </div>
              </form>

              {/* Controlled Roster Buckets */}
              <div className="lore-matrix-grid">
                {[
                  { key: 'Character', icon: Users, title: `${vocab.character || 'Characters'} in Ch ${activeChapter.story_position}` },
                  { key: 'ItemObject', icon: Package, title: `${vocab.item || 'Items'} & ${vocab.object || 'Tiny Objects'} in Ch ${activeChapter.story_position}` },
                  { key: 'Place', icon: MapPin, title: `${vocab.place || 'Locations & Sub-Areas'} in Ch ${activeChapter.story_position}` },
                  { key: 'Forbidden', icon: Trash2, title: `Forbidden from Appearing in Ch ${activeChapter.story_position}` }
                ].map((bucket) => {
                  const rows = bucket.key === 'Forbidden'
                    ? chapterRoster.filter((r) => r.presence_mode === 'forbidden')
                    : bucket.key === 'ItemObject'
                      ? chapterRoster.filter((r) => (r.kind === 'Item' || r.kind === 'Object') && r.presence_mode !== 'forbidden')
                      : chapterRoster.filter((r) => r.kind === bucket.key && r.presence_mode !== 'forbidden');
                  const Icon = bucket.icon;
                  return (
                    <div key={bucket.key} className="card card-tight stack" style={{ gap: 8 }}>
                      <div className="row">
                        <strong style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Icon size={13} /> {bucket.title}
                        </strong>
                        <span className="pill">{rows.length}</span>
                      </div>
                      {rows.length === 0 ? (
                        <span className="mini">None assigned yet — click any Bible entry below to bind it.</span>
                      ) : (
                        <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {rows.map((r) => (
                            <div key={r.id} className={`roster-mode-pill mode-${r.presence_mode}`}>
                              <button
                                type="button"
                                style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, color: 'inherit' }}
                                onClick={() => upsertRoster(r.entity_id, PRESENCE_NEXT[r.presence_mode] || 'featured', r.chapter_role)}
                                title="Click to cycle POV / Featured / Mentioned / Forbidden"
                              >
                                <span className="roster-mode-tag">{r.presence_mode.toUpperCase()}</span>
                                <span>{r.canonical_name}</span>
                              </button>
                              <button
                                type="button"
                                style={{ border: 0, background: 'transparent', cursor: 'pointer', opacity: 0.65, padding: '0 2px', color: 'inherit' }}
                                onClick={() => removeRoster(r.id)}
                                title="Unassign from chapter"
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quick 1-Click Assign Pool from Master Registry */}
              <div className="card card-tight" style={{ background: 'var(--well)' }}>
                <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
                  <span className="mini" style={{ fontWeight: 600 }}>
                    Assign Story Bible entries to Chapter {activeChapter.story_position} ({unassignedEntities.length} unassigned):
                  </span>
                </div>
                {unassignedEntities.length === 0 ? (
                  <span className="mini">Every Story Bible entry is already assigned to Chapter {activeChapter.story_position}.</span>
                ) : (
                  <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {unassignedEntities.map((ent) => (
                      <button
                        key={ent.id}
                        type="button"
                        className="cmd-preset-chip"
                        onClick={() => upsertRoster(ent.id, ent.kind === 'Object' ? 'mentioned' : 'featured')}
                        title={`Add ${ent.canonical_name} (${ent.kind}) to Chapter ${activeChapter.story_position}`}
                      >
                        + {ent.canonical_name} <span style={{ opacity: 0.6 }}>({ent.kind === 'Object' ? 'Tiny Prop' : ent.kind})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* ====================================================================
         03 · PRE-PLANNED NEXT EVENTS & PLOT MOVEMENT PLANNER
         ==================================================================== */}
      {showEvents && (
        <section className="card stack" style={{ gap: 14 }}>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <div>
              <div className="eyebrow" style={{ margin: 0 }}>03 · Pre-Planned Chapter Events &amp; Next Plot Movements</div>
              <h2 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 20 }}>
                Plan Next Events Across Character × Object × Place × Time × Plot Movement
              </h2>
            </div>
            <div className="actions">
              {activeChapter && chapterEvents.length > 0 && (
                <button type="button" className="btn btn-sm btn-secondary" onClick={syncEventsToBeats} disabled={syncingBeats}>
                  <RefreshCw size={12} /> {syncingBeats ? 'Syncing…' : `Sync ${chapterEvents.length} Event(s) → Scene Beats`}
                </button>
              )}
            </div>
          </div>

          {/* Chapter Picker */}
          <div className="actions" style={{ gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
            {(data.chapters || []).map((ch) => {
              const evCount = (data.plannedEvents || []).filter((e) => e.chapter_id === ch.id).length;
              return (
                <button
                  key={ch.id}
                  type="button"
                  className={`btn btn-sm ${activeChapter?.id === ch.id ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSelectedChapterId(ch.id)}
                >
                  Ch {ch.story_position}: {ch.title} {evCount > 0 ? `(${evCount} events)` : ''}
                </button>
              );
            })}
          </div>

          {activeChapter && (
            <div className="split-grid">
              <div className="stack" style={{ gap: 10 }}>
                {chapterEvents.length === 0 ? (
                  <div className="card card-tight" style={{ background: 'var(--well)' }}>
                    <p className="mini" style={{ margin: 0 }}>
                      No pre-planned events for Chapter {activeChapter.story_position} yet. Pre-plan exact interactions on the right so AI Writer and your Scene Outline execute every character, tiny object, place, time, and plot turn accurately.
                    </p>
                  </div>
                ) : chapterEvents.map((ev) => (
                  <div key={ev.id} className="event-plan-card stack" style={{ gap: 6 }}>
                    <div className="row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="pill" style={{ fontFamily: 'var(--mono)' }}>#{ev.seq}</span>
                        <strong style={{ fontSize: 14 }}>{ev.title}</strong>
                        {ev.time_marker && <span className="pill">{ev.time_marker}</span>}
                        {ev.location_name && <span className="pill pill-sage">{ev.location_name}</span>}
                      </div>
                      <div className="actions" style={{ gap: 5 }}>
                        <button type="button" className="btn btn-xs btn-subtle" onClick={() => toggleEventStatus(ev)}>
                          {ev.status === 'woven' ? <><CheckCircle2 size={11} /> Woven</> : ev.status === 'deferred' ? 'Deferred' : 'Planned'}
                        </button>
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => deletePlannedEvent(ev.id)}><Trash2 size={12} /></button>
                      </div>
                    </div>
                    <p className="mini" style={{ margin: 0, color: 'var(--ink)' }}>{ev.event_action}</p>
                    <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {ev.character_names && <span className="mini"><strong>Cast:</strong> {ev.character_names}</span>}
                      {ev.object_names && <span className="mini">· <strong>Objects:</strong> {ev.object_names}</span>}
                      {ev.plot_movement && <span className="mini">· <strong>Plot Movement:</strong> {ev.plot_movement}</span>}
                      {ev.consequence_fact && <span className="mini">· <strong>Result:</strong> {ev.consequence_fact}</span>}
                    </div>
                  </div>
                ))}
              </div>

              <aside>
                <form onSubmit={addPlannedEvent} className="card card-tight stack" style={{ gap: 9, background: 'var(--well)' }}>
                  <div className="eyebrow" style={{ margin: 0 }}>Pre-Plan Event for Chapter {activeChapter.story_position}</div>
                  <div className="field">
                    <label>Event Headline</label>
                    <input className="input" required value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} placeholder="e.g. Nora finds Ticket #47 under radiator" />
                  </div>
                  <div className="grid-2" style={{ gap: 6 }}>
                    <div className="field">
                      <label>Characters Involved</label>
                      <input className="input" value={eventForm.character_names} onChange={(e) => setEventForm({ ...eventForm, character_names: e.target.value })} placeholder="e.g. Nora Halstead, Celine" />
                    </div>
                    <div className="field">
                      <label>Items &amp; Tiny Objects</label>
                      <input className="input" value={eventForm.object_names} onChange={(e) => setEventForm({ ...eventForm, object_names: e.target.value })} placeholder="e.g. Ticket #47, Brass Key" />
                    </div>
                  </div>
                  <div className="grid-2" style={{ gap: 6 }}>
                    <div className="field">
                      <label>Exact Location / Area</label>
                      <input className="input" value={eventForm.location_name} onChange={(e) => setEventForm({ ...eventForm, location_name: e.target.value })} placeholder={activeChapter.location || 'e.g. Conservatory Parlor'} />
                    </div>
                    <div className="field">
                      <label>Time Marker</label>
                      <input className="input" value={eventForm.time_marker} onChange={(e) => setEventForm({ ...eventForm, time_marker: e.target.value })} placeholder={activeChapter.time_of_day || 'e.g. 21:10 · Rain'} />
                    </div>
                  </div>
                  <div className="field">
                    <label>What Happens (Event Action)</label>
                    <textarea className="input" rows={2} value={eventForm.event_action} onChange={(e) => setEventForm({ ...eventForm, event_action: e.target.value })} placeholder="Exact interaction between characters, objects, and setting…" />
                  </div>
                  <div className="grid-2" style={{ gap: 6 }}>
                    <div className="field">
                      <label>Plot Movement</label>
                      <input className="input" value={eventForm.plot_movement} onChange={(e) => setEventForm({ ...eventForm, plot_movement: e.target.value })} placeholder="e.g. Alibi cracks → Ch 3 lead" />
                    </div>
                    <div className="field">
                      <label>Resulting State Change</label>
                      <input className="input" value={eventForm.consequence_fact} onChange={(e) => setEventForm({ ...eventForm, consequence_fact: e.target.value })} placeholder="e.g. Ticket #47 held by Nora" />
                    </div>
                  </div>
                  <button type="submit" className="btn btn-primary"><CalendarClock size={13} /> Add Pre-Planned Event</button>
                </form>
              </aside>
            </div>
          )}
        </section>
      )}

      <AdaptiveEvolutionPanel pid={pid} entities={data.entities || []} activeChapterId={activeChapter?.id || ''} />
    </StudioShell>
  );
}

export function EntityDetailPage() {
  const { pid, eid } = useParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [editMeta, setEditMeta] = useState({
    canonical_name: '',
    kind: 'Character',
    subtype: '',
    importance: 'supporting',
    biology: '',
    first_impression: '',
    summary: '',
    voice_notes: ''
  });
  const [fact, setFact] = useState({ predicate: 'status', object_value: '', valid_from: 1 });
  const [amend, setAmend] = useState({ predicate: 'status', object_value: '', valid_from: 1, reason: '' });
  const [suggestingFact, setSuggestingFact] = useState(false);
  const [factVariant, setFactVariant] = useState(0);

  const load = async () => {
    try {
      const res = await api.get(`/api/p/${pid}/entity/${eid}`);
      setData(res);
      setEditMeta({
        canonical_name: res.entity.canonical_name || '',
        kind: res.entity.kind || 'Character',
        subtype: res.entity.subtype || '',
        importance: res.entity.importance || 'supporting',
        biology: res.entity.biology || '',
        first_impression: res.entity.first_impression || '',
        summary: res.entity.summary || '',
        voice_notes: res.entity.voice_notes || ''
      });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => { load(); }, [pid, eid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Entity"><div className="card">Loading entry…</div></StudioShell>;

  const saveEntityMeta = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/api/p/${pid}/entity/${eid}/update`, editMeta);
      notify(`Updated "${res.entity.canonical_name}".`, { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  return (
    <StudioShell breadcrumb={data.entity.canonical_name}>
      <div className="page-head">
        <div>
          <Link to={`/p/${pid}/lore`} className="mini" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 6 }}>
            <ArrowLeft size={12} /> Back to Reference Index
          </Link>
          <h1>
            {data.entity.canonical_name}{' '}
            <span className="pill">{data.entity.kind}</span>
            {data.entity.subtype && <span className="pill pill-sage" style={{ marginLeft: 6 }}>{data.entity.subtype}</span>}
          </h1>
          <p>{data.entity.summary || 'Tracked Reference Index entry with section assignments and state history.'}</p>
        </div>
      </div>

      <div className="split-grid">
        <div className="stack" style={{ gap: 14 }}>
          <form onSubmit={saveEntityMeta} className="card stack" style={{ gap: 10 }}>
            <div className="eyebrow" style={{ margin: 0 }}>Entry Name, Category &amp; Notes</div>
            <div className="grid-3">
              <div className="field">
                <label>Name</label>
                <input className="input" required value={editMeta.canonical_name} onChange={(e) => setEditMeta({ ...editMeta, canonical_name: e.target.value })} />
              </div>
              <div className="field">
                <label>Category &amp; Scale</label>
                <div className="grid-2" style={{ gap: 6 }}>
                  <input
                    className="input"
                    list="entity-detail-kind-list"
                    required
                    value={editMeta.kind}
                    onChange={(e) => setEditMeta({ ...editMeta, kind: e.target.value })}
                    placeholder="Category"
                  />
                  <datalist id="entity-detail-kind-list">
                    <option value="Character" />
                    <option value="Place" />
                    <option value="Item" />
                    <option value="Object" />
                    <option value="Faction" />
                    <option value="Concept" />
                    <option value="Source" />
                    <option value="Theme" />
                  </datalist>
                  <select className="input" value={editMeta.importance} onChange={(e) => setEditMeta({ ...editMeta, importance: e.target.value })}>
                    <option value="major">Major</option>
                    <option value="supporting">Supporting</option>
                    <option value="minor">Minor</option>
                    <option value="micro">Micro</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label>Role / Sub-Type</label>
                <input className="input" value={editMeta.subtype} onChange={(e) => setEditMeta({ ...editMeta, subtype: e.target.value })} placeholder="e.g. Lead Detective, Pocket Clue" />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Biology, Physiology &amp; Physical Traits</label>
                <textarea className="input" rows={2} value={editMeta.biology} onChange={(e) => setEditMeta({ ...editMeta, biology: e.target.value })} placeholder="Age, lineage/constitution, physique, distinguishing marks, or material properties…" />
              </div>
              <div className="field">
                <label>Initial Description &amp; First Impression</label>
                <textarea className="input" rows={2} value={editMeta.first_impression} onChange={(e) => setEditMeta({ ...editMeta, first_impression: e.target.value })} placeholder="Opening appearance, attire, demeanor, and immediate impression on first encounter…" />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Extended Summary &amp; Notes</label>
                <textarea className="input" rows={2} value={editMeta.summary} onChange={(e) => setEditMeta({ ...editMeta, summary: e.target.value })} />
              </div>
              <div className="field">
                <label>Voice / Usage Rules for AI</label>
                <textarea className="input" rows={2} value={editMeta.voice_notes} onChange={(e) => setEditMeta({ ...editMeta, voice_notes: e.target.value })} placeholder="Speech cadence, mannerisms, or exact physical constraints…" />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-sm btn-primary"><Save size={12} /> Save Details</button>
            </div>
          </form>

          {/* Per-Chapter Appearances */}
          <div className="card stack" style={{ gap: 8 }}>
            <div className="eyebrow" style={{ margin: 0 }}>Chapter-by-Chapter Presence</div>
            {(data.chapterAppearances || []).length === 0 ? (
              <span className="mini">Not yet assigned to specific sections. Assign sections in the Reference Index.</span>
            ) : (
              <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
                {data.chapterAppearances.map((ca) => (
                  <span key={ca.id} className={`roster-mode-pill mode-${ca.presence_mode}`}>
                    <span className="roster-mode-tag">{ca.presence_mode.toUpperCase()}</span>
                    <span>Ch {ca.story_position}: {ca.chapter_title}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="eyebrow">Story Timeline History</div>
            <table className="data-table">
              <thead><tr><th>Trait</th><th>Value</th><th>Starts at Chapter</th><th>Version</th><th>Action</th></tr></thead>
              <tbody>
                {(data.history || []).map((f) => (
                  <tr key={f.id}>
                    <td><strong>{f.predicate}</strong></td>
                    <td><span className={`pill ${['destroyed', 'dead', 'missing', 'burned'].includes(String(f.object_value).toLowerCase()) ? 'pill-danger' : 'pill-sage'}`}>{f.object_value}</span></td>
                    <td>Ch {f.valid_from}{f.valid_to ? ` → ${f.valid_to}` : '+'}</td>
                    <td>Rev {f.recorded_from}{f.recorded_to ? ` → ${f.recorded_to}` : ' (Active)'}</td>
                    <td>
                      {!f.event_id ? (
                        <button
                          type="button"
                          className="btn btn-xs btn-danger"
                          onClick={async () => {
                            try {
                              const res = await api.post(`/api/p/${pid}/facts/${f.id}/delete`, {});
                              notify('Removed fact.', { undoId: res.undoId, onUndo: load });
                              load();
                            } catch (err) { notify(err.message, { type: 'error' }); }
                          }}
                        >
                          Remove
                        </button>
                      ) : <span className="mini">Canon-locked</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="stack">
          <GenerativeComposer
            compact
            eyebrow="AI State Transition Helper"
            title={`Draft State Change for ${data.entity.canonical_name}`}
            placeholder="e.g. damaged in Ch 3, handed to Julian, alibi cleared…"
            actionLabel="Draft State Change"
            busy={suggestingFact}
            presets={[
              ['Dramatic Turn', 'irreversible mid-book status shift'],
              ['Custody / Location Move', 'transferred to another character or room'],
              ['Damage / Toll', 'compromised, cracked, or sealed after use']
            ]}
            onGenerate={async (seedText, fast) => {
              setSuggestingFact(true);
              const prevFact = { ...fact };
              const prevAmend = { ...amend };
              try {
                const res = await api.post(`/api/p/${pid}/ai/ideate`, {
                  scope: 'entity_fact',
                  seed: seedText,
                  variant: factVariant,
                  context: { entity_id: eid, fast }
                });
                setFactVariant((v) => v + 1);
                const f = res.fields || {};
                if (f.predicate || f.object_value) {
                  setFact({
                    predicate: f.predicate || fact.predicate,
                    object_value: f.object_value || fact.object_value,
                    valid_from: Number(f.valid_from) || fact.valid_from
                  });
                  setAmend({
                    predicate: f.predicate || amend.predicate,
                    object_value: f.object_value || amend.object_value,
                    valid_from: Number(f.valid_from) || amend.valid_from,
                    reason: f.reason || amend.reason
                  });
                  notify('Populated Timeline Fact & Retroactive Amendment forms.', {
                    onUndo: () => { setFact(prevFact); setAmend(prevAmend); }
                  });
                }
              } catch (err) {
                notify(err.message, { type: 'error' });
              } finally {
                setSuggestingFact(false);
              }
            }}
          />

          <DisclosureSection
            icon={Plus}
            title="Add Timeline Fact"
            summary="Record a new trait or chapter status change"
            defaultOpen={(data.history || []).length === 0}
          >
            <form
              className="stack"
              style={{ gap: 10 }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await api.post(`/api/p/${pid}/facts`, { subject_id: eid, ...fact });
                  setFact({ predicate: 'status', object_value: '', valid_from: 1 });
                  notify('Added timeline fact.', { undoId: res.undoId, onUndo: load });
                  load();
                } catch (err) { notify(err.message, { type: 'error' }); }
              }}
            >
              <div className="field"><label>Attribute</label><input className="input" value={fact.predicate} onChange={(e) => setFact({ ...fact, predicate: e.target.value })} /></div>
              <div className="field"><label>Value</label><input className="input" required value={fact.object_value} onChange={(e) => setFact({ ...fact, object_value: e.target.value })} placeholder="e.g. intact, missing, cleared, Commander" /></div>
              <div className="field"><label>Starts at Chapter #</label><input className="input" type="number" min={1} value={fact.valid_from} onChange={(e) => setFact({ ...fact, valid_from: Number(e.target.value) || 1 })} /></div>
              <button type="submit" className="btn btn-primary">+ Add Fact</button>
            </form>
          </DisclosureSection>

          <DisclosureSection
            title="Propose Retroactive Canon Change"
            summary="Safely update earlier locked canon versions"
            defaultOpen={false}
          >
            <form
              className="stack"
              style={{ gap: 10 }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await api.post(`/api/p/${pid}/amendments`, { subject_id: eid, ...amend });
                  setAmend({ predicate: 'status', object_value: '', valid_from: 1, reason: '' });
                  notify(`Proposed canon change ${res.changeSet.id}.`, { undoId: res.undoId });
                } catch (err) { notify(err.message, { type: 'error' }); }
              }}
            >
              <div className="field"><label>Attribute</label><input className="input" value={amend.predicate} onChange={(e) => setAmend({ ...amend, predicate: e.target.value })} /></div>
              <div className="field"><label>New Value</label><input className="input" required value={amend.object_value} onChange={(e) => setAmend({ ...amend, object_value: e.target.value })} /></div>
              <div className="field"><label>Valid from Chapter #</label><input className="input" type="number" min={1} value={amend.valid_from} onChange={(e) => setAmend({ ...amend, valid_from: Number(e.target.value) || 1 })} /></div>
              <div className="field"><label>Reason</label><input className="input" required value={amend.reason} onChange={(e) => setAmend({ ...amend, reason: e.target.value })} placeholder="Why update earlier canon?" /></div>
              <button type="submit" className="btn btn-secondary">Propose Change</button>
            </form>
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}

export function TimelineScrubberPage() {
  const { pid } = useParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [v, setV] = useState(1);
  const [s, setS] = useState(1);

  const fetchAt = async (validAt, recordedAt) => {
    try {
      const qs = validAt ? `?v=${validAt}&s=${recordedAt}` : '';
      const res = await api.get(`/api/p/${pid}/graph${qs}`);
      setData(res);
      setV(res.validAt);
      setS(res.recordedAt);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => { fetchAt(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Timeline Scrubber"><div className="card">Loading Bitemporal Timeline…</div></StudioShell>;

  const maxV = Math.max(1, ...(data.chapters || []).map((c) => c.story_position), v);
  const maxS = Math.max(1, data.headRev || 1);

  return (
    <StudioShell breadcrumb="Timeline">
      <div className="page-head">
        <div>
          <div className="eyebrow">Story History</div>
          <h1>Story Timeline</h1>
          <p>Scrub through chapters and saved versions to see who was alive, where items were, and what changed.</p>
        </div>
        <span className="pill">Chapter {v} · Version {s}</span>
      </div>

      <div className="card grid-2" style={{ marginBottom: 18 }}>
        <div className="field">
          <label>Story Chapter: <strong>Chapter {v}</strong></label>
          <input type="range" min={1} max={maxV} value={v} onChange={(e) => { const nv = Number(e.target.value); setV(nv); fetchAt(nv, s); }} />
          <div className="mini">Slide across Chapters 1 → {maxV}</div>
        </div>
        <div className="field">
          <label>Saved Version: <strong>v{s}</strong></label>
          <input type="range" min={1} max={maxS} value={s} onChange={(e) => { const ns = Number(e.target.value); setS(ns); fetchAt(v, ns); }} />
          <div className="mini">Slide across Saved Versions 1 → {maxS}</div>
        </div>
      </div>

      <div className="grid-3">
        {(data.entities || []).map((ent) => {
          const entFacts = (data.facts || []).filter((f) => f.subject_id === ent.id);
          return (
            <div key={ent.id} className="card card-tight stack" style={{ gap: 8 }}>
              <div className="row">
                <Link to={`/p/${pid}/entity/${ent.id}`} style={{ fontWeight: 700, fontFamily: 'var(--serif)', fontSize: 16 }}>{ent.canonical_name}</Link>
                <span className="pill">{ent.kind === 'Object' ? 'Tiny Object' : ent.kind}</span>
              </div>
              {entFacts.length === 0 ? (
                <span className="mini">No recorded state at (V={v}, S={s})</span>
              ) : entFacts.map((f) => (
                <div key={f.id} className="row" style={{ padding: '6px 9px', borderRadius: 9, background: 'var(--well)' }}>
                  <span className="mini"><strong>{f.predicate}</strong></span>
                  <span className={`pill ${['destroyed', 'dead', 'missing'].includes(String(f.object_value).toLowerCase()) ? 'pill-danger' : 'pill-sage'}`}>
                    {f.object_value}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </StudioShell>
  );
}
