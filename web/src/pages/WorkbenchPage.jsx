import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  Save, ShieldCheck, Maximize2, Minimize2, Feather, PenLine, History, Plus,
  FileText, CheckCircle2, AlertTriangle, Crosshair,
  Sliders, Square, Trash2, ArrowRight, Bookmark, Copy,
  PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen
} from 'lucide-react';
import { PenNib, Wrench, GitBranch } from '@phosphor-icons/react';
import { api, countWords, fmtTime, money, formatRuleTitle, formatFindingMessage, formatReportSummary } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { SpringSegBar, SpringCollapse } from '../components/MotionPrimitives';
import { SplitActionButton, ToolButton, StatusDot, DisclosureSection } from '../components/DesignSystem';

const WORD_PRESETS = [150, 300, 600, 1200, 2000, 3500, 5000];

const CHAPTER_TEMPLATES = {
  opening: ['Opening Scene', `The air inside the room carried the faint scent of rain and old cedar.\n\n[Character Name] stood beside the window, turning the [Tiny Object / Letter] over once before setting it down. Outside, the street was already emptying.\n\n"You weren't meant to find that alone," a voice said from the doorway.`],
  confrontation: ['Tense Dialogue', `"Set it on the table," [Character A] said quietly.\n\n[Character B] didn't move toward the lamp. "Not until you tell me what really happened at [Location]."\n\nSilence stretched between them, measured only by the steady tick of the clock.`],
  discovery: ['Clue / Object Discovery', `Tucked behind the lining, wrapped carefully in cloth, lay the [Tiny Object / Key Item].\n\n[Character Name] held it up to the light. A tiny mark along the edge changed everything they thought they knew.`],
  mystery: ['Mystery Questioning', `[Investigator Name] set the folder beside the desk lamp and slid [Exhibit / Tiny Clue] across the table toward [Suspect Name].\n\n"Your alibi places you at the station at nine," [Investigator Name] said. "Yet this ticket was stamped at eight-forty."`],
  fantasy: ['Fantasy Oath & Relic', `Wind off the high pass rattled the iron shutters of [Keep / Hall].\n\n[Character Name] rested one hand upon the [Relic / Charter], feeling the weight of an oath older than the border stones.`],
  scifi: ['Sci-Fi Bridge', `Amber telemetry pulsed across the console as [Compartment / Airlock] registered a sudden pressure shift.\n\n[Commander Name] checked the six-minute light-delay clock before locking in the burn.`],
  childrens: ["Children's Adventure", `Sunlight slanted through the rafters of [Treehouse / Attic] onto the open map.\n\n[Young Hero] reached into their pocket for the [Pocket Treasure] and grinned at [Best Friend]. "Look at the third mark — it moves when we whistle!"`],
  cultivation: ['Cultivation Trial', `Mist curled around the stone steps of [Peak / Courtyard] as [Cultivator Name] steadied their breath, testing the faint resonance inside the [Spirit Treasure].`]
};

const ARC_SHAPES = [
  'Calm → Forensic Discovery → Fracture',
  'Pressure → Tactical Bargain → Reversal',
  'Dread → Threshold Crossing → Crucible',
  'Mystery → Contradictory Clue → Cliffhanger',
  'Restraint → Emotional Crack → Vow'
];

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

export default function WorkbenchPage() {
  const { pid } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const chapterParam = searchParams.get('chapter') || '';
  const runParam = searchParams.get('run') || '';
  const { notify, refreshMe, setAiModalOpen, undoEpoch } = useStudio();

  const [data, setData] = useState(null);
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [saveState, setSaveState] = useState('saved');

  const [focusMode, setFocusMode] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(() => Boolean(runParam));
  const [canvasMode, setCanvasMode] = useState(() => (runParam ? 'split_stream' : 'write')); // 'write' | 'split_beats' | 'split_stream' | 'diff'
  const [inspectorTab, setInspectorTab] = useState('params'); // 'params' | 'facts' | 'rewrite' | 'check'
  const [radarOpen, setRadarOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [moreAiOptionsOpen, setMoreAiOptionsOpen] = useState(false);

  const [draftParams, setDraftParams] = useState(DEFAULT_DRAFT_PARAMS);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [preferredProvider, setPreferredProvider] = useState('');
  const [sceneBriefOpen, setSceneBriefOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [scenePlan, setScenePlan] = useState({
    arc_shape: ARC_SHAPES[0],
    pov_objective: '',
    opposition: '',
    value_shift: 'Equilibrium (+) → Suspicion (−)',
    subtext_engine: '',
    sensory_focus: '',
    anchored_entities: [],
    selected_beat_ids: []
  });

  const [startingRun, setStartingRun] = useState(false);
  const [synthesizingLoom, setSynthesizingLoom] = useState(false);
  const [buildingBeats, setBuildingBeats] = useState(false);
  const [loomVariant, setLoomVariant] = useState(0);
  const [streamProse, setStreamProse] = useState('');
  const [runEvents, setRunEvents] = useState([]);
  const [runStatus, setRunStatus] = useState('IDLE');
  const [traceOpen, setTraceOpen] = useState(false);

  const [addingChapter, setAddingChapter] = useState(false);
  const [newChTitle, setNewChTitle] = useState('');
  const [addingBeat, setAddingBeat] = useState(false);
  const [quickBeatTitle, setQuickBeatTitle] = useState('');
  const [quickBeatCausality, setQuickBeatCausality] = useState('THEREFORE');
  const [quickBeatDetail, setQuickBeatDetail] = useState('');

  const [selection, setSelection] = useState({ startCp: 0, endCp: 0, text: '' });
  const [rewritePrompt, setRewritePrompt] = useState('');
  const [rewriteResult, setRewriteResult] = useState(null);
  const [rewriting, setRewriting] = useState(false);
  const [repairingGate, setRepairingGate] = useState(false);
  const [qfName, setQfName] = useState('');
  const [qfKind, setQfKind] = useState('Character');
  const [qfPred, setQfPred] = useState('status');
  const [qfVal, setQfVal] = useState('intact');
  const [editingChTitle, setEditingChTitle] = useState(false);
  const [chTitleDraft, setChTitleDraft] = useState('');

  const [diffFromVer, setDiffFromVer] = useState(1);
  const [diffToVer, setDiffToVer] = useState(1);
  const [diffData, setDiffData] = useState(null);

  const editorRef = useRef(null);
  const autosaveTimer = useRef(null);
  const scanTimer = useRef(null);
  const sseRef = useRef(null);
  const latestVersionRef = useRef(0);
  const savingLockRef = useRef(false);
  const paramsHydratedForProjRef = useRef('');

  const loadWorkbench = useCallback(async (cid = chapterParam, rid = runParam, { preserveEditorIfDirty = false } = {}) => {
    try {
      const qs = new URLSearchParams();
      if (cid) qs.set('chapter', cid);
      if (rid) qs.set('run', rid);
      const res = await api.get(`/api/p/${pid}/workbench${qs.toString() ? `?${qs}` : ''}`);
      setData(res);

      const serverVersion = res.draft?.version ?? 0;
      const serverContent = res.draft?.content || '';

      if (!preserveEditorIfDirty) {
        latestVersionRef.current = serverVersion;
        setContent(serverContent);
        setSavedContent(serverContent);
        setSaveState('saved');
        setRewriteResult(null);
        setSelection({ startCp: 0, endCp: 0, text: '' });
      }

      if (paramsHydratedForProjRef.current !== pid && res.blueprint) {
        paramsHydratedForProjRef.current = pid;
        let savedDefaults = {};
        try { savedDefaults = JSON.parse(res.blueprint.default_draft_params_json || '{}') || {}; } catch { }
        const localFastContext = res.provider?.kind === 'local' ? 'minimal_2k' : 'standard_8k';
        setDraftParams({
          ...DEFAULT_DRAFT_PARAMS,
          words_per_pass: res.chapter?.target_words || res.blueprint.target_chapter_words || 900,
          context_depth: localFastContext,
          ...savedDefaults
        });
      }

      setScenePlan((prev) => ({
        ...prev,
        sensory_focus: prev.sensory_focus || res.blueprint?.sensory_palette || res.blueprint?.protected_motifs || '',
        selected_beat_ids: (res.beats || []).map((b) => b.id)
      }));

      setRunStatus(res.latestRun?.status || 'IDLE');
      setStreamProse(res.latestResultDraft?.content || '');
      setRunEvents((res.runEvents || []).filter((e) => !(e.type === 'prose.delta' && /^Streaming from /i.test(e.message))));

      if (res.drafts?.length >= 2) {
        setDiffToVer(res.drafts[0].version);
        setDiffFromVer(res.drafts[1].version);
      } else if (res.drafts?.length === 1) {
        setDiffToVer(res.drafts[0].version);
        setDiffFromVer(res.drafts[0].version);
      }
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  }, [pid, chapterParam, runParam, notify]);

  useEffect(() => {
    loadWorkbench(chapterParam, runParam);
  }, [loadWorkbench, chapterParam, runParam, undoEpoch]);

  const canEdit = data && ['Owner', 'Editor'].includes(data.role);
  const chapter = data?.chapter;
  const draft = data?.draft;
  const blueprint = data?.blueprint || {};
  const beats = data?.beats || [];
  const entities = data?.entities || [];
  const activeRun = data?.latestRun;
  const isRunStreaming = activeRun && !['STAGED', 'NEEDS_REVIEW', 'CANCELED', 'FAILED'].includes(runStatus);

  const words = countWords(content);
  const goalWords = (chapter?.target_words > 0 ? chapter.target_words : blueprint.target_chapter_words) || 1200;
  const pct = Math.min(100, Math.round((words / Math.max(1, goalWords)) * 100));
  const readMins = Math.max(1, Math.round(words / 230));

  const saveDraftNow = useCallback(async (note = 'Manual save', overrideContent = null) => {
    const textToSave = overrideContent !== null ? overrideContent : content;
    if (!chapter || !canEdit || (overrideContent === null && textToSave === savedContent) || savingLockRef.current) return;
    savingLockRef.current = true;
    setSaveState('saving');
    try {
      const res = await api.post(`/api/p/${pid}/manuscript/save`, {
        chapter_id: chapter.id,
        content: textToSave,
        expected_version: latestVersionRef.current,
        note
      });
      latestVersionRef.current = res.draft.version;
      setContent(res.draft.content);
      setSavedContent(res.draft.content);
      setSaveState('saved');
      setData((prev) => (prev ? { ...prev, draft: res.draft, drafts: res.drafts, radar: res.radar } : prev));
      refreshMe(pid);
    } catch (err) {
      setSaveState('dirty');
      notify(err.message, { type: 'error' });
    } finally {
      savingLockRef.current = false;
    }
  }, [chapter, canEdit, content, savedContent, pid, notify, refreshMe]);

  useEffect(() => {
    if (!chapter || content === savedContent) return;
    setSaveState('dirty');
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    if (canEdit) {
      autosaveTimer.current = setTimeout(() => { saveDraftNow('Auto-save'); }, 2400);
    }
    if (scanTimer.current) clearTimeout(scanTimer.current);
    scanTimer.current = setTimeout(async () => {
      try {
        const res = await api.post(`/api/p/${pid}/manuscript/scan`, { chapter_id: chapter.id, content });
        setData((prev) => (prev ? { ...prev, radar: res.radar, activeFacts: res.activeFacts } : prev));
      } catch { }
    }, 1100);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
      if (scanTimer.current) clearTimeout(scanTimer.current);
    };
  }, [content, savedContent, chapter, canEdit, pid, saveDraftNow]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveDraftNow('Ctrl+S save');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saveDraftNow]);

  useEffect(() => {
    if (!activeRun || !isRunStreaming) return;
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
        setRunEvents((prev) => (prev.some((x) => x.seq === msg.seq && msg.seq > 0) ? prev : [...prev, msg]));
        if (msg.type === 'prose.delta' && msg.payload?.text) {
          setStreamProse(msg.payload.text);
        }
        if (['run.staged', 'run.needs_review', 'run.canceled', 'run.failed'].includes(msg.type)) {
          es.close();
          loadWorkbench(chapter?.id || chapterParam, activeRun.id, { preserveEditorIfDirty: content !== savedContent });
          refreshMe(pid);
        }
      } catch { }
    };

    return () => { es.close(); };
  }, [activeRun?.id, isRunStreaming, pid, chapter?.id, chapterParam, content, savedContent, loadWorkbench, refreshMe]);

  useEffect(() => {
    if (canvasMode !== 'diff' || !chapter || !diffFromVer || !diffToVer) return;
    let cancelled = false;
    api.get(`/api/p/${pid}/manuscript/diff?chapter=${chapter.id}&from=${diffFromVer}&to=${diffToVer}`)
      .then((res) => { if (!cancelled) setDiffData(res); })
      .catch(() => { });
    return () => { cancelled = true; };
  }, [canvasMode, chapter?.id, diffFromVer, diffToVer, pid]);

  const handleSelectText = () => {
    const el = editorRef.current;
    if (!el) return;
    const s = el.selectionStart;
    const e = el.selectionEnd;
    if (e > s) {
      const startCp = Array.from(content.slice(0, s)).length;
      const endCp = startCp + Array.from(content.slice(s, e)).length;
      setSelection({ startCp, endCp, text: content.slice(s, e) });
    }
  };

  const jumpToExcerpt = (excerptText) => {
    if (canvasMode === 'diff') setCanvasMode('write');
    setTimeout(() => {
      const el = editorRef.current;
      if (!el || !excerptText) return;
      const needle = String(excerptText).trim().slice(0, 64);
      const idx = content.toLowerCase().indexOf(needle.toLowerCase());
      if (idx >= 0) {
        el.focus();
        el.setSelectionRange(idx, Math.min(content.length, idx + excerptText.length));
        handleSelectText();
      }
    }, 40);
  };

  const updatePrefs = async (patch) => {
    if (!chapter || !canEdit) return;
    try {
      const res = await api.post(`/api/p/${pid}/manuscript/prefs`, { chapter_id: chapter.id, ...patch });
      setData((prev) => (prev ? { ...prev, blueprint: res.blueprint, chapter: res.chapter || prev.chapter } : prev));
    } catch { }
  };

  const saveParamDefaults = async () => {
    try {
      const res = await api.post(`/api/p/${pid}/blueprint/draft-params`, { default_draft_params: draftParams });
      setData((prev) => (prev ? { ...prev, blueprint: res.blueprint } : prev));
      notify('Recorded Parameter Deck defaults for this volume.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const handleStartStream = async (e, overrideParams = null) => {
    if (e) e.preventDefault();
    if (!chapter) return;
    if (content !== savedContent) await saveDraftNow('Pre-pass save');

    const effectiveParams = overrideParams ? { ...draftParams, ...overrideParams } : draftParams;
    if (overrideParams) setDraftParams(effectiveParams);

    setStartingRun(true);
    try {
      const effectiveApply = effectiveParams.draft_scope === 'continue_cursor' ? 'append_to_sheet' : effectiveParams.apply_behavior;
      const res = await api.post(`/api/p/${pid}/runs/start`, {
        chapter_id: chapter.id,
        max_attempts: maxAttempts,
        preferred_provider: preferredProvider,
        prompt,
        scene_plan: {
          ...scenePlan,
          draft_params: { ...effectiveParams, apply_behavior: effectiveApply }
        }
      });
      setStreamProse('');
      setRunEvents([]);
      setRunStatus('ACCEPTED');
      setCanvasMode('split_stream');
      setSearchParams({ chapter: chapter.id, run: res.run.id });
      notify(`Writing ${effectiveParams.words_per_pass} words with AI…`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setStartingRun(false);
    }
  };

  const handleCancelRun = async () => {
    if (!activeRun) return;
    try {
      await api.post(`/api/p/${pid}/runs/${activeRun.id}/cancel`, {});
      notify('Halted pass.');
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const synthesizeLoomBrief = async () => {
    if (!chapter) return;
    setSynthesizingLoom(true);
    try {
      const res = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: 'scene_loom',
        seed: '',
        variant: loomVariant,
        context: { chapter_id: chapter.id, fast: true }
      });
      setLoomVariant((v) => v + 1);
      const f = res.fields || {};
      setScenePlan((cur) => ({
        ...cur,
        arc_shape: f.arc_shape || cur.arc_shape,
        pov_objective: f.pov_objective || cur.pov_objective,
        opposition: f.opposition || cur.opposition,
        value_shift: f.value_shift || cur.value_shift,
        subtext_engine: f.subtext_engine || cur.subtext_engine,
        sensory_focus: f.sensory_focus || cur.sensory_focus,
        anchored_entities: Array.isArray(f.anchored_entities) && f.anchored_entities.length ? f.anchored_entities : cur.anchored_entities
      }));
      if (f.prompt) setPrompt(f.prompt);
      setSceneBriefOpen(true);
      notify('Compiled scene notes from Voice Charter & Codex.');
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSynthesizingLoom(false);
    }
  };

  const autoBuildBeats = async () => {
    if (!chapter) return;
    setBuildingBeats(true);
    try {
      const res = await api.post(`/api/p/${pid}/beats/auto-suite`, {
        chapter_id: chapter.id,
        variant: loomVariant,
        fast: true
      });
      setLoomVariant((v) => v + 1);
      const nextBeats = res.beats || [];
      setData((prev) => (prev ? { ...prev, beats: nextBeats } : prev));
      setScenePlan((cur) => ({ ...cur, selected_beat_ids: nextBeats.map((b) => b.id) }));
      notify(`Plotted ${nextBeats.length}-beat causal outline.`, { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBuildingBeats(false);
    }
  };

  const addQuickBeat = async (e) => {
    e.preventDefault();
    if (!chapter || !quickBeatTitle.trim()) return;
    try {
      const res = await api.post(`/api/p/${pid}/beats`, {
        chapter_id: chapter.id,
        title: quickBeatTitle.trim(),
        causality: beats.length === 0 ? 'OPENING' : quickBeatCausality,
        beat_role: beats.length === 0 ? 'hook' : 'complication',
        target_tension: Math.min(10, 5 + beats.length),
        detail: quickBeatDetail.trim()
      });
      const nextBeats = res.beats || [];
      setData((prev) => (prev ? { ...prev, beats: nextBeats } : prev));
      setScenePlan((cur) => ({ ...cur, selected_beat_ids: nextBeats.map((b) => b.id) }));
      setQuickBeatTitle('');
      setQuickBeatDetail('');
      setAddingBeat(false);
      notify(`Added beat "${res.beat.title}".`, { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const deleteBeat = async (bid) => {
    if (!chapter) return;
    try {
      const res = await api.post(`/api/p/${pid}/beats/${bid}/delete`, { chapter_id: chapter.id });
      setData((prev) => (prev ? { ...prev, beats: res.beats || [] } : prev));
      notify('Removed beat.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const runValidate = async () => {
    if (!chapter) return;
    if (content !== savedContent) await saveDraftNow('Pre-check save');
    try {
      const res = await api.post(`/api/p/${pid}/manuscript/validate`, { chapter_id: chapter.id });
      setData((prev) => (prev ? { ...prev, latestReport: res.report, findings: res.findings, candidateClaims: res.candidateClaims } : prev));
      setRightOpen(true);
      setInspectorTab('check');
      notify(`Gate Verdict: ${res.report.overall_status}`, { type: res.report.overall_status === 'PASS' ? 'ok' : 'error' });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const quickTrack = async (item) => {
    if (!chapter || !canEdit) return;
    try {
      const res = await api.post(`/api/p/${pid}/manuscript/quick-fact`, {
        chapter_id: chapter.id,
        valid_from: chapter.story_position,
        name: item.name,
        kind: item.kind || 'Character',
        predicate: item.suggestedPredicate || 'status',
        object_value: item.suggestedValue || 'intact',
        current_content: content
      });
      setData((prev) => (prev ? { ...prev, activeFacts: res.activeFacts, radar: res.radar } : prev));
      refreshMe(pid);
      notify(`Added "${item.name}" to ${data?.blueprint?.index_label || 'Reference Index'}.`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const untrackEntity = async (entityId, name) => {
    if (!chapter || !canEdit || !entityId) return;
    try {
      const res = await api.post(`/api/p/${pid}/entity/${entityId}/delete`, {});
      const scan = await api.post(`/api/p/${pid}/manuscript/scan`, { chapter_id: chapter.id, content });
      setData((prev) => (prev ? { ...prev, radar: scan.radar, activeFacts: scan.activeFacts } : prev));
      refreshMe(pid);
      notify(`Removed "${name}" from ${data?.blueprint?.index_label || 'Reference Index'}.`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const removeQuickFact = async (factId) => {
    if (!chapter || !canEdit) return;
    try {
      const res = await api.post(`/api/p/${pid}/facts/${factId}/delete`, {});
      const scan = await api.post(`/api/p/${pid}/manuscript/scan`, { chapter_id: chapter.id, content });
      setData((prev) => (prev ? { ...prev, radar: scan.radar, activeFacts: scan.activeFacts } : prev));
      refreshMe(pid);
      notify('Removed fact entry.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const suggestRewrite = async (instructionOverride = null) => {
    if (!selection.text || !chapter) return;
    setRewriting(true);
    try {
      const res = await api.post(`/api/p/${pid}/manuscript/span-suggest`, {
        chapter_id: chapter.id,
        selected_text: selection.text,
        instruction: instructionOverride ?? rewritePrompt,
        surrounding: content.slice(0, 1200)
      });
      setRewriteResult(res);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setRewriting(false);
    }
  };

  const applyRewrite = async () => {
    if (!rewriteResult?.candidate || !chapter || !draft) return;
    if (content !== savedContent) await saveDraftNow('Pre-rewrite save');
    try {
      const res = await api.post(`/api/p/${pid}/manuscript/span-apply`, {
        chapter_id: chapter.id,
        base_version: latestVersionRef.current,
        base_hash: data.draft.content_hash,
        start_cp: selection.startCp,
        end_cp: selection.endCp,
        candidate: rewriteResult.candidate
      });
      latestVersionRef.current = res.draft.version;
      setContent(res.draft.content);
      setSavedContent(res.draft.content);
      setSaveState('saved');
      setRewriteResult(null);
      setSelection({ startCp: 0, endCp: 0, text: '' });
      setData((prev) => (prev ? { ...prev, draft: res.draft, drafts: res.drafts, radar: res.radar } : prev));
      notify('Committed anchored span revision.', { undoId: res.undoId });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const hazardByEntityId = useMemo(() => {
    const map = {};
    (data?.activeFacts || []).forEach((f) => {
      if (['destroyed', 'dead', 'missing', 'sealed', 'crippled'].includes(String(f.object_value || '').toLowerCase())) {
        map[f.subject_id] = `${f.predicate}=${f.object_value}`;
      }
    });
    return map;
  }, [data?.activeFacts]);

  if (!data) {
    return (
      <StudioShell wideStage breadcrumb="Manuscript Desk">
        <div className="card">Opening Manuscript Desk…</div>
      </StudioShell>
    );
  }

  const radar = data.radar || { characters: [], items: [], objects: [], places: [], scenes: [], totalDetected: 0, untrackedCount: 0 };
  const unitLabel = blueprint.unit_label || 'Chapter';
  const indexLabel = blueprint.index_label || 'Reference Index';
  const customCategories = Array.isArray(blueprint.custom_categories) && blueprint.custom_categories.length > 0
    ? blueprint.custom_categories
    : ['Character', 'Place', 'Item', 'Object', 'Faction', 'Concept', 'Source'];

  const saveInlineChapterTitle = async () => {
    const trimmed = chTitleDraft.trim();
    if (!chapter || !trimmed || trimmed === chapter.title) {
      setEditingChTitle(false);
      return;
    }
    try {
      await api.post(`/api/p/${pid}/chapters/${chapter.id}/meta`, { title: trimmed });
      setEditingChTitle(false);
      loadWorkbench(chapter.id, runParam, { preserveEditorIfDirty: true });
      notify(`Renamed ${unitLabel.toLowerCase()} to "${trimmed}".`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const renderManuscriptPaper = (compact = false) => (
    <section className="manuscript-paper" data-font={blueprint.font_style || 'literary'} data-sheet={blueprint.sheet_style || 'minimal'}>
      <div style={{ padding: compact ? '14px 24px 11px 24px' : '18px 46px 13px 46px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--line)', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: '0.09em', textTransform: 'uppercase', color: 'var(--ink-muted)' }}>
            {unitLabel} {String(chapter?.story_position || 1).padStart(2, '0')} · DRAFT v{draft?.version || 1}{chapter?.location ? ` · ${chapter.location}` : ''}
          </div>
          {editingChTitle && canEdit ? (
            <div className="actions" style={{ gap: 6, marginTop: 4 }}>
              <input
                className="input"
                autoFocus
                value={chTitleDraft}
                onChange={(e) => setChTitleDraft(e.target.value)}
                onBlur={saveInlineChapterTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveInlineChapterTitle();
                  if (e.key === 'Escape') setEditingChTitle(false);
                }}
                style={{ fontSize: compact ? 18 : 21, fontFamily: 'var(--serif)', minWidth: 260 }}
              />
            </div>
          ) : (
            <h2
              style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: compact ? 20 : 24, cursor: canEdit ? 'pointer' : 'default' }}
              title={canEdit ? `Click to rename ${unitLabel.toLowerCase()}` : undefined}
              onClick={() => {
                if (!canEdit || !chapter) return;
                setChTitleDraft(chapter.title || '');
                setEditingChTitle(true);
              }}
            >
              {chapter?.title || `Untitled ${unitLabel}`}
            </h2>
          )}
        </div>
        <div className="actions">
          {canEdit && (
            <SplitActionButton
              variant="primary"
              size="xs"
              icon={PenNib}
              disabled={startingRun || isRunStreaming}
              onClick={() => handleStartStream()}
              title="Compose or continue this chapter"
              label={
                isRunStreaming
                  ? 'Composing…'
                  : words === 0
                    ? `Compose Pass (${draftParams.words_per_pass}w)`
                    : `Continue Pass (${draftParams.words_per_pass}w)`
              }
              menuItems={[
                {
                  label: 'Write whole chapter',
                  hint: `${draftParams.words_per_pass}w`,
                  icon: FileText,
                  onClick: () => handleStartStream(null, { draft_scope: 'full_chapter', apply_behavior: 'replace_draft' })
                },
                {
                  label: 'Continue from end',
                  hint: 'Append',
                  icon: ArrowRight,
                  onClick: () => handleStartStream(null, { draft_scope: 'continue_cursor', apply_behavior: 'append_to_sheet' })
                },
                {
                  label: 'Dialogue focus pass',
                  hint: 'Scene',
                  icon: PenLine,
                  onClick: () => handleStartStream(null, { draft_scope: 'dialogue_pass' })
                },
                {
                  label: 'Open full AI Writer →',
                  hint: 'Studio',
                  icon: GitBranch,
                  onClick: () => navigate(`/p/${pid}/console?chapter=${chapter?.id || ''}`)
                }
              ]}
            />
          )}
          {selection.text && (
            <button
              type="button"
              className="btn btn-xs btn-secondary"
              onClick={() => { setRightOpen(true); setInspectorTab('rewrite'); }}
            >
              <PenLine size={11} /> Rewrite selection ({countWords(selection.text)}w)
            </button>
          )}
        </div>
      </div>
      <textarea
        ref={editorRef}
        className="manuscript-textarea"
        style={compact ? { padding: '22px 26px 36px 26px', minHeight: 540 } : undefined}
        value={content}
        readOnly={!canEdit}
        onChange={(e) => setContent(e.target.value)}
        onSelect={handleSelectText}
        placeholder="Start writing here, or click 'Write with AI' above to draft this chapter."
      />
    </section>
  );

  const layoutClass = focusMode
    ? 'writer-layout focus'
    : `writer-layout ${!leftOpen ? 'left-hidden' : ''} ${!rightOpen ? 'right-hidden' : ''}`;

  return (
    <StudioShell focusMode={focusMode} wideStage breadcrumb={chapter ? `${unitLabel} ${chapter.story_position}: ${chapter.title}` : 'Write'}>
      <div className="wb-workspace-frame">
      {/* Docked 40px Figma Top Toolbar */}
      <div className="wb-topbar">
        <div className="actions" style={{ gap: 8 }}>
          {!focusMode && (
            <ToolButton
              icon={leftOpen ? PanelLeftClose : PanelLeftOpen}
              label={leftOpen ? 'Hide chapters & outline' : 'Show chapters & outline'}
              active={leftOpen}
              onClick={() => setLeftOpen((v) => !v)}
            />
          )}

          <SpringSegBar
            id="wb-canvas-modes"
            size="sm"
            value={canvasMode}
            onChange={setCanvasMode}
            options={[
              ['write', 'Write'],
              ['split_beats', 'Outline'],
              ['split_stream', isRunStreaming ? 'AI Writing…' : 'AI Stream'],
              ['diff', 'History']
            ]}
          />

          <span className="mini" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span><strong>{words.toLocaleString()}</strong> / {goalWords.toLocaleString()}w ({pct}% · {readMins} min)</span>
            <StatusDot
              tone={saveState === 'saved' ? 'ok' : saveState === 'saving' ? 'active' : 'warn'}
              label={saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Unsaved'}
            />
          </span>
        </div>

        <div className="actions" style={{ gap: 6 }}>
          <div style={{ position: 'relative' }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setTemplatesOpen((v) => !v); setAppearanceOpen(false); }}>
              <FileText size={13} /> Templates ▾
            </button>
            {templatesOpen && (
              <div className="card card-tight" style={{ position: 'absolute', right: 0, top: '112%', zIndex: 45, width: 210, padding: 6 }}>
                {Object.entries(CHAPTER_TEMPLATES).map(([k, [label, tpl]]) => (
                  <button
                    key={k}
                    type="button"
                    className="btn btn-xs btn-ghost"
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => {
                      const prev = content;
                      setContent(content.trim() ? `${content.trimEnd()}\n\n***\n\n${tpl}` : tpl);
                      setTemplatesOpen(false);
                      notify(`Inserted ${label} starter.`, { onUndo: () => setContent(prev) });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ position: 'relative' }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setAppearanceOpen((v) => !v); setTemplatesOpen(false); }}>
              <Sliders size={13} /> Appearance ▾
            </button>
            {appearanceOpen && (
              <div className="card card-tight stack" style={{ position: 'absolute', right: 0, top: '112%', zIndex: 45, width: 240, padding: 12, gap: 10 }}>
                <div className="field">
                  <label>Font</label>
                  <select className="input" style={{ padding: '5px 8px', fontSize: 12 }} value={blueprint.font_style || 'literary'} onChange={(e) => updatePrefs({ font_style: e.target.value })}>
                    <option value="literary">Book Serif</option>
                    <option value="garamond">Garamond</option>
                    <option value="humanist">Clean Sans</option>
                    <option value="typewriter">Typewriter</option>
                  </select>
                </div>
                <div className="field">
                  <label>Page style</label>
                  <select className="input" style={{ padding: '5px 8px', fontSize: 12 }} value={blueprint.sheet_style || 'minimal'} onChange={(e) => updatePrefs({ sheet_style: e.target.value })}>
                    <option value="minimal">Clean White</option>
                    <option value="vellum">Warm Paper</option>
                    <option value="ruled">Lined</option>
                    <option value="linen">Textured</option>
                  </select>
                </div>
                <div className="field">
                  <label>Chapter word goal</label>
                  <input
                    className="input"
                    type="number"
                    min={100}
                    max={15000}
                    step={100}
                    style={{ padding: '5px 8px', fontSize: 12 }}
                    defaultValue={goalWords}
                    onBlur={(e) => updatePrefs({ target_words: Number(e.target.value) || 1200 })}
                  />
                </div>
              </div>
            )}
          </div>

          <ToolButton
            icon={focusMode ? Minimize2 : Maximize2}
            label={focusMode ? 'Exit focus mode' : 'Focus mode'}
            active={focusMode}
            onClick={() => setFocusMode((v) => !v)}
          />
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={async () => {
              await runValidate();
              setRightOpen(true);
              setInspectorTab('check');
            }}
          >
            <ShieldCheck size={13} /> Check Story
          </button>
          <button type="button" className={`btn btn-sm ${saveState === 'saved' ? 'btn-subtle' : 'btn-primary'}`} onClick={() => saveDraftNow('Manual save')} disabled={!canEdit || saveState === 'saved'}>
            <Save size={13} /> {saveState === 'saved' ? 'Saved' : 'Save'}
          </button>
          {!focusMode && (
            <button
              type="button"
              className={`btn btn-sm ${rightOpen ? 'btn-secondary' : 'btn-subtle'}`}
              onClick={() => setRightOpen((v) => !v)}
              title="Toggle Inspector panel"
            >
              {rightOpen ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
              <span>{rightOpen ? 'Hide Inspector' : 'Inspector'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Docked Story Chapter Brief Strip */}
      {!focusMode && chapter && data?.project?.domain !== 'curriculum' && (
        <div className="wb-brief-bar">
          <div style={{ minWidth: 0, flex: '1 1 380px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span className="eyebrow" style={{ margin: 0, color: 'var(--c-signal)' }}>
                {unitLabel} {chapter.story_position} Plan
              </span>
              {chapter.location && <span className="pill">{chapter.location}</span>}
              {chapter.pov && <span className="pill">POV: {chapter.pov}</span>}
              <span className="pill">{(data.chapterRoster || []).length} named element(s)</span>
              <span className="pill">{beats.length} beat(s)</span>
            </div>
            {data.prevBridge?.hasPrevious && data.prevBridge.summary && (
              <div className="mini" style={{ marginTop: 3, color: 'var(--ink-soft)' }}>
                <strong>Prev (Ch {data.prevBridge.prevPosition}):</strong> {data.prevBridge.summary.slice(0, 180)}{data.prevBridge.summary.length > 180 ? '…' : ''}
              </div>
            )}
            {chapter.synopsis && (
              <div className="mini" style={{ marginTop: 2, color: 'var(--ink)' }}>
                <strong>This Chapter:</strong> {chapter.synopsis.slice(0, 180)}{chapter.synopsis.length > 180 ? '…' : ''}
              </div>
            )}
          </div>
          <div className="actions" style={{ gap: 6 }}>
            <Link to={`/p/${pid}/architect?chapter=${chapter.id}`} className="btn btn-xs btn-secondary">
              {unitLabel} Plan &amp; Beats →
            </Link>
            <Link to={`/p/${pid}/saga`} className="btn btn-xs btn-subtle">
              Continuity Engine
            </Link>
          </div>
        </div>
      )}

      {/* Docked 1-Line Discovery Notice (only appears when untracked names exist in prose) */}
      {!focusMode && radar.untrackedCount > 0 && (
        <div className="row" style={{ padding: '6px 16px', background: 'var(--surface)', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
          <span className="mini" style={{ color: 'var(--ink-soft)' }}>
            Spotted <strong>{radar.untrackedCount}</strong> new character or place name(s) in this chapter.
          </span>
          <div className="actions">
            {canEdit && (
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={async () => {
                  const untracked = [...(radar.characters || []), ...(radar.items || []), ...(radar.objects || []), ...(radar.places || [])].filter((x) => !x.tracked);
                  for (const it of untracked) await quickTrack(it);
                }}
              >
                Add all to {indexLabel} ({radar.untrackedCount})
              </button>
            )}
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => setRadarOpen((v) => !v)}>
              {radarOpen ? 'Hide' : 'View'}
            </button>
          </div>

          <SpringCollapse open={radarOpen}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 8, width: '100%', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
              {[['characters', 'Characters'], ['items', 'Items'], ['objects', 'Objects'], ['places', 'Places']].map(([key, label]) => (
                <div key={key} style={{ padding: 9, borderRadius: 'var(--radius-sm)', background: 'var(--well)' }}>
                  <div className="row" style={{ marginBottom: 5 }}>
                    <span className="eyebrow" style={{ margin: 0 }}>{label}</span>
                    <span className="mini">{(radar[key] || []).length}</span>
                  </div>
                  <div className="actions" style={{ gap: 4 }}>
                    {(radar[key] || []).length === 0 ? (
                      <span className="mini">—</span>
                    ) : (radar[key] || []).map((it) => (
                      <span key={it.name} className={`pill ${it.tracked ? 'pill-sage' : ''}`}>
                        {it.tracked ? <Link to={`/p/${pid}/entity/${it.entityId}`} style={{ textDecoration: 'underline' }}>{it.name}</Link> : <span>{it.name}</span>}
                        {it.tracked && canEdit && it.entityId && (
                          <button type="button" className="btn btn-xs btn-ghost" style={{ padding: '0 3px' }} onClick={() => untrackEntity(it.entityId, it.name)}>×</button>
                        )}
                        {!it.tracked && canEdit && (
                          <button type="button" className="btn btn-xs" style={{ padding: '0 5px', marginLeft: 3 }} onClick={() => quickTrack(it)}>+ Track</button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </SpringCollapse>
        </div>
      )}

      {/* 3-Column Author's Desk */}
      <div className={layoutClass}>
        {/* Left Chapter & Scene Outline */}
        {!focusMode && leftOpen && (
          <aside className="wb-rail">
            <div className="stack" style={{ gap: 5 }}>
              <div className="row">
                <div className="eyebrow" style={{ margin: 0 }}>Chapters</div>
                <Link to={`/p/${pid}/folio`} className="mini" style={{ textDecoration: 'underline' }}>Manage</Link>
              </div>
              {(data.chapters || []).map((c) => {
                const chTarget = c.target_words || blueprint.target_chapter_words || 1200;
                const isChActive = chapter?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`wb-chapter-item ${isChActive ? 'active' : ''}`}
                    onClick={() => setSearchParams({ chapter: c.id })}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.story_position}. {c.title}</span>
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 10, opacity: 0.76, flexShrink: 0 }}>{c.words || 0}/{chTarget}w</span>
                  </button>
                );
              })}

              {canEdit && (
                addingChapter ? (
                  <form
                    className="stack"
                    style={{ gap: 5, paddingTop: 6, borderTop: '1px solid var(--line)' }}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newChTitle.trim()) return;
                      try {
                        const nextPos = (data.chapters || []).reduce((m, x) => Math.max(m, x.story_position), 0) + 1;
                        const res = await api.post(`/api/p/${pid}/chapters`, { story_position: nextPos, title: newChTitle.trim() });
                        setNewChTitle('');
                        setAddingChapter(false);
                        await refreshMe(pid);
                        setSearchParams({ chapter: res.chapter.id });
                        notify(`Added Chapter ${res.chapter.story_position}.`, { undoId: res.undoId });
                      } catch (err) { notify(err.message, { type: 'error' }); }
                    }}
                  >
                    <input className="input" autoFocus placeholder="Chapter title…" value={newChTitle} onChange={(e) => setNewChTitle(e.target.value)} style={{ padding: '6px 8px', fontSize: 12 }} />
                    <div className="actions">
                      <button type="submit" className="btn btn-xs btn-primary">Add</button>
                      <button type="button" className="btn btn-xs btn-ghost" onClick={() => setAddingChapter(false)}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => setAddingChapter(true)}>
                    <Plus size={11} /> New chapter
                  </button>
                )
              )}
            </div>

            <DisclosureSection
              variant="flat"
              title="Chapter Sheet & Beats"
              summary={beats.length === 0 ? 'Recap, elements & beats' : `${beats.length} beat${beats.length === 1 ? '' : 's'} planned`}
              badge={beats.length || null}
              defaultOpen={false}
            >
              <div className="actions" style={{ gap: 5 }}>
                <Link to={`/p/${pid}/architect?chapter=${chapter?.id || ''}`} className="btn btn-xs btn-secondary" style={{ flex: 1 }}>
                  Open Chapter Sheet →
                </Link>
                {canEdit && (
                  <button type="button" className="btn btn-xs btn-subtle" onClick={() => setAddingBeat((v) => !v)} title="Quick-add beat">
                    <Plus size={12} />
                  </button>
                )}
              </div>

              {addingBeat && (
                <form onSubmit={addQuickBeat} className="param-group" style={{ gap: 5 }}>
                  <input className="input" autoFocus placeholder="What happens next…" value={quickBeatTitle} onChange={(e) => setQuickBeatTitle(e.target.value)} style={{ padding: '5px 8px', fontSize: 12 }} />
                  <select className="input" value={quickBeatCausality} onChange={(e) => setQuickBeatCausality(e.target.value)} style={{ padding: '5px 7px', fontSize: 11.5 }}>
                    <option value="OPENING">Start of chapter</option>
                    <option value="THEREFORE">Next consequence</option>
                    <option value="BUT">Twist / obstacle</option>
                    <option value="MEANWHILE">Meanwhile</option>
                  </select>
                  <input className="input" placeholder="Short note…" value={quickBeatDetail} onChange={(e) => setQuickBeatDetail(e.target.value)} style={{ padding: '5px 8px', fontSize: 12 }} />
                  <div className="actions">
                    <button type="submit" className="btn btn-xs btn-primary">Add</button>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => setAddingBeat(false)}>Cancel</button>
                  </div>
                </form>
              )}

              {beats.length === 0 ? (
                <span className="mini">No scenes planned yet. Click "Suggest 4 scenes" to outline this chapter.</span>
              ) : (
                <div className="stack" style={{ gap: 5 }}>
                  {beats.map((b, idx) => {
                    const cMode = b.causality || (idx === 0 ? 'OPENING' : 'THEREFORE');
                    const labelMap = { OPENING: 'Start', THEREFORE: 'Next', BUT: 'Twist', MEANWHILE: 'Meanwhile' };
                    const targeted = draftParams.draft_scope === 'single_beat' && draftParams.target_beat_id === b.id;
                    return (
                      <div key={b.id} style={{ padding: '8px 9px', borderRadius: 'var(--radius-sm)', background: targeted ? 'color-mix(in srgb, var(--sage-soft) 45%, var(--surface))' : 'var(--well)', border: targeted ? '1px solid var(--forest-mid)' : '1px solid var(--line)' }}>
                        <div className="row">
                          <span className="mini" style={{ fontWeight: 600, color: cMode === 'BUT' ? 'var(--bronze)' : 'var(--ink-muted)' }}>{labelMap[cMode] || 'Scene'}</span>
                          <span className="mini" style={{ fontSize: 11 }}>Tension {b.target_tension}/10</span>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: 12.25, marginTop: 2 }}>{b.seq}. {b.title}</div>
                        <div className="row" style={{ marginTop: 6 }}>
                          <button
                            type="button"
                            className={`btn btn-xs ${targeted ? 'btn-primary' : 'btn-secondary'}`}
                            style={{ padding: '2px 7px', fontSize: 10.5 }}
                            onClick={() => {
                              setDraftParams((cur) => ({
                                ...cur,
                                draft_scope: targeted ? 'full_chapter' : 'single_beat',
                                target_beat_id: targeted ? '' : b.id,
                                apply_behavior: targeted ? cur.apply_behavior : 'append_to_sheet',
                                words_per_pass: targeted ? cur.words_per_pass : 350
                              }));
                              setRightOpen(true);
                              setInspectorTab('params');
                            }}
                          >
                            {targeted ? 'Selected ✓' : 'Write scene'}
                          </button>
                          {canEdit && (
                            <button type="button" className="btn btn-xs btn-ghost" style={{ padding: '1px 5px' }} onClick={() => deleteBeat(b.id)}>×</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <Link to={`/p/${pid}/console?chapter=${chapter?.id || ''}`} className="btn btn-sm btn-secondary" style={{ marginTop: 4 }}>
                <PenNib size={13} /> Open Full AI Writer →
              </Link>
            </DisclosureSection>
          </aside>
        )}

        {/* Center Artboard Stage */}
        <div className="wb-artboard-canvas">
          {canvasMode === 'write' && renderManuscriptPaper(false)}

          {canvasMode === 'split_beats' && (
            <div className="wb-split-grid">
              <div className="card stack" style={{ gap: 12 }}>
                <div className="row">
                  <div>
                    <div className="eyebrow" style={{ margin: 0 }}>Scene Outline &amp; Style</div>
                    <h3 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)' }}>Chapter Scenes</h3>
                  </div>
                  <button type="button" className="btn btn-xs btn-secondary" onClick={autoBuildBeats} disabled={buildingBeats}>
                    <Feather size={11} /> {beats.length === 0 ? 'Suggest 4 Scenes' : 'Refresh'}
                  </button>
                </div>
                <div className="param-group">
                  <div className="param-group-head">
                    <span className="param-group-title"><Bookmark size={11} /> Story Setup</span>
                    <Link to={`/p/${pid}/blueprint`} className="mini" style={{ textDecoration: 'underline' }}>Edit Setup</Link>
                  </div>
                  <div className="mini" style={{ color: 'var(--ink)' }}>
                    <strong>{blueprint.genre || 'Fiction'}</strong> · {blueprint.pov || 'Close Third'} ({blueprint.tense || 'Past'})
                  </div>
                  {blueprint.conflict_engine && <div className="mini"><strong>Conflict:</strong> {blueprint.conflict_engine}</div>}
                </div>
                {beats.map((b, idx) => {
                  const cMode = b.causality || (idx === 0 ? 'OPENING' : 'THEREFORE');
                  return (
                    <div key={b.id} className="param-group" style={{ background: 'var(--surface)' }}>
                      <div className="row">
                        <span className={`causal-tag ${cMode === 'BUT' ? 'but' : cMode === 'THEREFORE' ? 'therefore' : ''}`}>{cMode}</span>
                        <span className="pill">{b.target_tension}/10</span>
                      </div>
                      <strong style={{ fontSize: 13 }}>{b.seq}. {b.title}</strong>
                      {b.polarity_shift && <div className="mini" style={{ color: 'var(--walnut)' }}>{b.polarity_shift}</div>}
                      {b.pov_goal && <div className="mini"><strong>Goal:</strong> {b.pov_goal}</div>}
                      {b.detail && <div className="mini">{b.detail}</div>}
                    </div>
                  );
                })}
              </div>
              {renderManuscriptPaper(true)}
            </div>
          )}

          {canvasMode === 'split_stream' && (
            <div className="wb-split-grid">
              <div className="card stack" style={{ gap: 12 }}>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <div className="actions">
                    <StatusDot
                      tone={isRunStreaming ? 'active' : runStatus === 'STAGED' ? 'ok' : 'warn'}
                      label={isRunStreaming ? 'AI Writing…' : `AI Draft · ${runStatus}`}
                    />
                    <span className="mini" style={{ fontFamily: 'var(--mono)' }}>
                      <strong>{countWords(streamProse).toLocaleString()}</strong> / {draftParams.words_per_pass.toLocaleString()}w
                    </span>
                  </div>
                  {isRunStreaming ? (
                    <button type="button" className="btn btn-xs btn-danger" onClick={handleCancelRun}><Square size={10} /> Stop</button>
                  ) : (
                    <button type="button" className="btn btn-xs btn-primary" onClick={handleStartStream} disabled={startingRun}>
                      <PenNib size={11} /> Write ({draftParams.words_per_pass}w)
                    </button>
                  )}
                </div>

                <div style={{ fontFamily: 'var(--serif)', fontSize: 16, lineHeight: 1.85, whiteSpace: 'pre-wrap', padding: '18px 20px', borderRadius: 'var(--radius-md)', background: 'var(--well)', border: '1px solid var(--line-strong)', minHeight: 380, maxHeight: 540, overflowY: 'auto' }}>
                  {streamProse || (isRunStreaming
                    ? 'Preparing your story setup, outline, character facts, and story rules…'
                    : 'Set your target word count and writing mode on the right, then click Write.')}
                </div>

                {streamProse && !isRunStreaming && canEdit && (
                  <div className="actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <div className="actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={async () => {
                          const trimmedStream = streamProse.trim();
                          if (content.includes(trimmedStream.slice(0, 80))) {
                            await loadWorkbench(chapter.id, activeRun?.id || '');
                            notify('Synced AI draft onto the page.');
                          } else {
                            const combined = content.trim() ? `${content.trimEnd()}\n\n${trimmedStream}` : trimmedStream;
                            await saveDraftNow('Appended AI draft', combined);
                            notify('Added AI draft to the end of your page.');
                          }
                        }}
                      >
                        Add to Page
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={async () => {
                          await saveDraftNow('Replaced page with AI draft', streamProse.trim());
                          notify('Replaced page with AI draft.');
                        }}
                      >
                        Replace Page
                      </button>
                      <button type="button" className="btn btn-xs btn-ghost" onClick={() => { navigator.clipboard?.writeText(streamProse); notify('Copied.'); }}>
                        <Copy size={11} /> Copy
                      </button>
                    </div>
                    {activeRun?.report_id && (
                      <Link to={`/p/${pid}/doubt?report=${activeRun.report_id}`} className="btn btn-sm btn-secondary">
                        Story Check <ArrowRight size={12} />
                      </Link>
                    )}
                  </div>
                )}

                <div style={{ paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                  <div className="row">
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => setTraceOpen((v) => !v)}>
                      {traceOpen ? 'Hide Log ▴' : `Activity Log (${runEvents.length}) & Past Runs (${data.runs?.length || 0}) ▾`}
                    </button>
                    {(data.runs || []).some((r) => ['FAILED', 'CANCELED'].includes(r.status)) && (
                      <button type="button" className="btn btn-xs btn-ghost" onClick={async () => { await api.post(`/api/p/${pid}/runs/prune`, {}); loadWorkbench(chapter?.id || '', ''); }}>
                        <Trash2 size={11} /> Clear Stopped
                      </button>
                    )}
                  </div>
                  {traceOpen && (
                    <div className="stack" style={{ gap: 5, marginTop: 8, maxHeight: 200, overflowY: 'auto' }}>
                      {(data.runs || []).slice(0, 4).map((r) => (
                        <button key={r.id} type="button" className={`btn btn-xs ${activeRun?.id === r.id ? 'btn-secondary' : 'btn-subtle'}`} style={{ justifyContent: 'space-between' }} onClick={() => setSearchParams({ chapter: r.chapter_id, run: r.id })}>
                          <span>Run #{r.id.replace(/^run_/, '').slice(0, 6)} ({r.attempts}/{r.max_attempts})</span>
                          <span>{r.status} · {money(r.actual_micros)}</span>
                        </button>
                      ))}
                      {runEvents.map((ev, i) => (
                        <div key={`${ev.seq}-${i}`} className="mini" style={{ padding: '4px 8px', borderRadius: 3, background: 'var(--well)' }}>
                          <strong style={{ fontFamily: 'var(--mono)', color: 'var(--walnut)', marginRight: 6 }}>{ev.type}</strong>
                          {ev.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {renderManuscriptPaper(true)}
            </div>
          )}

          {canvasMode === 'diff' && (
            <div className="card stack">
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>DRAFT COLLATION</div>
                  <h3 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)' }}>Compare &amp; Restore Leaf Versions</h3>
                </div>
                <div className="actions">
                  <select className="input" style={{ width: 'auto', padding: '5px 9px', fontSize: 12 }} value={diffFromVer} onChange={(e) => setDiffFromVer(Number(e.target.value))}>
                    {(data.drafts || []).map((d) => <option key={d.version} value={d.version}>v{d.version} · {d.note || 'edit'} ({fmtTime(d.created_at)})</option>)}
                  </select>
                  <span className="mini">→</span>
                  <select className="input" style={{ width: 'auto', padding: '5px 9px', fontSize: 12 }} value={diffToVer} onChange={(e) => setDiffToVer(Number(e.target.value))}>
                    {(data.drafts || []).map((d) => <option key={d.version} value={d.version}>v{d.version} · {d.note || 'edit'}</option>)}
                  </select>
                  {diffData?.from && canEdit && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => {
                        setContent(diffData.from.content);
                        setCanvasMode('write');
                        notify(`Loaded v${diffData.from.version} onto editor (click Save to keep).`);
                      }}
                    >
                      <History size={12} /> Restore v{diffData.from.version}
                    </button>
                  )}
                </div>
              </div>
              <div className="diff-box" style={{ minHeight: 340 }}>
                {!diffData ? (
                  <span className="mini">Select two draft versions above to collate word-level changes.</span>
                ) : (diffData.diff || []).map((seg, idx) => (
                  <span key={idx} className={seg.type === 'add' ? 'diff-add' : seg.type === 'del' ? 'diff-del' : ''}>{seg.text}</span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Docked Property Inspector */}
        {!focusMode && rightOpen && (
          <aside className="wb-rail is-right">
            <SpringSegBar
              id="wb-inspector-tabs"
              fullWidth
              size="sm"
              value={inspectorTab}
              onChange={setInspectorTab}
              options={[
                ['params', 'Compose'],
                ['facts', `Bible (${(data.chapterRoster?.length || 0) + (data.activeFacts?.length || 0)})`],
                ['rewrite', 'Rewrite'],
                ['check', data.latestReport ? (data.latestReport.overall_status === 'PASS' ? 'Checks ✓' : 'Checks !') : 'Checks']
              ]}
            />

            {/* TAB 1: AI WRITER */}
            {inspectorTab === 'params' && (
              <form onSubmit={handleStartStream} className="stack" style={{ gap: 11 }}>
                <div className="field">
                  <div className="row">
                    <label>Target length</label>
                    <span className="mini" style={{ fontWeight: 600 }}>{draftParams.words_per_pass.toLocaleString()} words</span>
                  </div>
                  <div className="word-chip-grid" style={{ marginBottom: 4 }}>
                    {WORD_PRESETS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className={`word-chip ${Number(draftParams.words_per_pass) === w ? 'active' : ''}`}
                        onClick={() => setDraftParams((cur) => ({ ...cur, words_per_pass: w }))}
                      >
                        {w >= 1000 ? `${(w / 1000).toFixed(w % 1000 === 0 ? 0 : 1)}k` : `${w}w`}
                      </button>
                    ))}
                    <button type="button" className="word-chip" onClick={() => setDraftParams((cur) => ({ ...cur, words_per_pass: goalWords }))}>Goal</button>
                  </div>
                  <div className="grid-2" style={{ gap: 6 }}>
                    <input
                      className="input"
                      type="number"
                      min={50}
                      max={10000}
                      step={50}
                      value={draftParams.words_per_pass}
                      onChange={(e) => setDraftParams((cur) => ({ ...cur, words_per_pass: Math.max(50, Math.min(10000, Number(e.target.value) || 300)) }))}
                      style={{ padding: '6px 8px', fontSize: 12 }}
                      aria-label="Exact word count"
                    />
                    <select className="input" style={{ padding: '6px 7px', fontSize: 12 }} value={draftParams.word_tolerance} onChange={(e) => setDraftParams((cur) => ({ ...cur, word_tolerance: e.target.value }))}>
                      <option value="strict_5">±5% Exact</option>
                      <option value="balanced_15">±15% Balanced</option>
                      <option value="expansive">Flexible</option>
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label>Writing mode</label>
                  <select
                    className="input"
                    style={{ padding: '6px 8px', fontSize: 12.5, marginBottom: 6 }}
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
                    <option value="full_chapter">Whole chapter</option>
                    <option value="continue_cursor">Continue from end (+words)</option>
                    <option value="single_beat">Single scene</option>
                    <option value="dialogue_pass">Dialogue focus</option>
                    <option value="sensory_polish">Descriptive polish</option>
                  </select>

                  {draftParams.draft_scope === 'single_beat' && (
                    <select className="input" style={{ padding: '6px 8px', fontSize: 12, marginBottom: 6 }} value={draftParams.target_beat_id} onChange={(e) => setDraftParams((cur) => ({ ...cur, target_beat_id: e.target.value }))}>
                      {beats.length === 0 ? <option value="">Create scenes on the left first</option> : beats.map((b) => <option key={b.id} value={b.id}>{b.seq}. {b.title}</option>)}
                    </select>
                  )}

                  <SpringSegBar
                    id="wb-apply-behavior"
                    fullWidth
                    size="sm"
                    value={(draftParams.draft_scope === 'continue_cursor' || draftParams.apply_behavior === 'append_to_sheet') ? 'append_to_sheet' : 'replace_draft'}
                    onChange={(val) => {
                      if (draftParams.draft_scope === 'continue_cursor' && val === 'replace_draft') return;
                      setDraftParams((cur) => ({ ...cur, apply_behavior: val }));
                    }}
                    options={[
                      ['append_to_sheet', 'Add to end'],
                      ['replace_draft', 'Replace page', draftParams.draft_scope === 'continue_cursor']
                    ]}
                  />
                </div>

                <DisclosureSection
                  variant="flat"
                  title="Scene notes & direction"
                  summary={prompt ? `"${prompt.slice(0, 32)}${prompt.length > 32 ? '…' : ''}"` : 'Optional prompt or mood'}
                  open={sceneBriefOpen}
                  onToggle={setSceneBriefOpen}
                >
                  <div className="row">
                    <span className="mini">Guide what happens next</span>
                    <button type="button" className="btn btn-xs btn-subtle" onClick={synthesizeLoomBrief} disabled={synthesizingLoom}>
                      <Feather size={11} /> Suggest idea
                    </button>
                  </div>
                  <textarea className="input" rows={3} style={{ fontSize: 12.5, padding: '8px 10px' }} placeholder="Describe mood, characters, or key moment…" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
                </DisclosureSection>

                <DisclosureSection
                  variant="flat"
                  title="Style, pacing & model"
                  summary={`Temp ${Number(draftParams.temperature).toFixed(2)} · ${draftParams.dialogue_pct}% dialogue`}
                  open={moreAiOptionsOpen}
                  onToggle={setMoreAiOptionsOpen}
                >
                  <div className="stack" style={{ gap: 8 }}>
                    <div className="dial-row">
                      <div className="dial-label-bar"><span>Creativity</span><span className="dial-val">{Number(draftParams.temperature).toFixed(2)}</span></div>
                      <input type="range" min={0.15} max={0.95} step={0.05} value={draftParams.temperature} onChange={(e) => setDraftParams((cur) => ({ ...cur, temperature: Number(e.target.value) }))} />
                    </div>
                    <div className="dial-row">
                      <div className="dial-label-bar"><span>POV Closeness</span><span className="dial-val">{draftParams.pov_distance}/5</span></div>
                      <input type="range" min={1} max={5} step={1} value={draftParams.pov_distance} onChange={(e) => setDraftParams((cur) => ({ ...cur, pov_distance: Number(e.target.value) }))} />
                    </div>
                    <div className="dial-row">
                      <div className="dial-label-bar"><span>Dialogue %</span><span className="dial-val">{draftParams.dialogue_pct}%</span></div>
                      <input type="range" min={0} max={85} step={5} value={draftParams.dialogue_pct} onChange={(e) => setDraftParams((cur) => ({ ...cur, dialogue_pct: Number(e.target.value) }))} />
                    </div>
                    <div className="dial-row">
                      <div className="dial-label-bar"><span>Cliffhanger Intensity</span><span className="dial-val">{draftParams.hook_intensity}/10</span></div>
                      <input type="range" min={1} max={10} step={1} value={draftParams.hook_intensity} onChange={(e) => setDraftParams((cur) => ({ ...cur, hook_intensity: Number(e.target.value) }))} />
                    </div>
                    <div className="grid-2" style={{ gap: 6 }}>
                      <select className="input" style={{ padding: '5px 7px', fontSize: 12 }} value={draftParams.paragraph_rhythm} onChange={(e) => setDraftParams((cur) => ({ ...cur, paragraph_rhythm: e.target.value }))}>
                        <option value="snappy">Pacing: Fast</option>
                        <option value="balanced">Pacing: Balanced</option>
                        <option value="immersive">Pacing: Descriptive</option>
                      </select>
                      <select className="input" style={{ padding: '5px 7px', fontSize: 12 }} value={draftParams.subtext_level} onChange={(e) => setDraftParams((cur) => ({ ...cur, subtext_level: e.target.value }))}>
                        <option value="razor_subtext">Subtext: Subtle</option>
                        <option value="balanced">Subtext: Natural</option>
                        <option value="explicit">Subtext: Direct</option>
                      </select>
                      <select className="input" style={{ padding: '5px 7px', fontSize: 12 }} value={draftParams.context_depth} onChange={(e) => setDraftParams((cur) => ({ ...cur, context_depth: e.target.value }))}>
                        <option value="minimal_2k">Memory: Fast</option>
                        <option value="standard_8k">Memory: Standard</option>
                        <option value="deep_16k">Memory: Full Story</option>
                      </select>
                      <select className="input" style={{ padding: '5px 7px', fontSize: 12 }} value={maxAttempts} onChange={(e) => setMaxAttempts(Number(e.target.value))}>
                        <option value={3}>Up to 3 retries</option>
                        <option value={2}>Up to 2 retries</option>
                        <option value={1}>Single attempt</option>
                      </select>
                    </div>
                    {data.provider?.providers?.length > 0 ? (
                      <select className="input" style={{ padding: '5px 7px', fontSize: 12 }} value={preferredProvider} onChange={(e) => setPreferredProvider(e.target.value)}>
                        <option value="">Default: {data.provider.model || 'Primary'}</option>
                        {data.provider.providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                      </select>
                    ) : (
                      <button type="button" className="btn btn-xs" onClick={() => setAiModalOpen(true)}>Configure AI Model</button>
                    )}
                    <button type="button" className="btn btn-xs btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={saveParamDefaults}>Save as project defaults</button>
                  </div>
                </DisclosureSection>

                <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={startingRun || isRunStreaming || !chapter}>
                  <PenNib size={14} weight="bold" /> {isRunStreaming ? 'AI Writing…' : `Write ${draftParams.words_per_pass.toLocaleString()} words with AI`}
                </button>
              </form>
            )}

            {/* TAB 2: REFERENCE INDEX ROSTER, PLANNED EVENTS & ACTIVE STATES */}
            {inspectorTab === 'facts' && (
              <div className="stack" style={{ gap: 10 }}>
                <div className="row">
                  <div className="eyebrow" style={{ margin: 0 }}>{unitLabel} {chapter?.story_position} {indexLabel}</div>
                  <Link to={`/p/${pid}/lore`} className="mini" style={{ fontWeight: 600 }}>Open {indexLabel} →</Link>
                </div>

                {/* Controlled Chapter Roster */}
                {(data.chapterRoster || []).length > 0 && (
                  <div className="card card-tight stack" style={{ gap: 6, background: 'var(--well)' }}>
                    <span className="mini" style={{ fontWeight: 600 }}>Controlled Cast, Tiny Objects &amp; Places</span>
                    <div className="actions" style={{ gap: 5, flexWrap: 'wrap' }}>
                      {data.chapterRoster.map((r) => (
                        <Link
                          key={r.id}
                          to={`/p/${pid}/entity/${r.entity_id}`}
                          className={`roster-mode-pill mode-${r.presence_mode}`}
                          style={{ textDecoration: 'none', fontSize: 11 }}
                        >
                          <span className="roster-mode-tag">{r.presence_mode.toUpperCase()}</span>
                          <span>{r.canonical_name}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {/* Pre-Planned Next Events */}
                {(data.plannedEvents || []).length > 0 && (
                  <div className="stack" style={{ gap: 6 }}>
                    <span className="mini" style={{ fontWeight: 600 }}>Pre-Planned Chapter Events ({data.plannedEvents.length})</span>
                    {data.plannedEvents.map((ev) => (
                      <div key={ev.id} className="event-plan-card" style={{ padding: '7px 9px' }}>
                        <div style={{ fontSize: 12, fontWeight: 600 }}>{ev.seq}. {ev.title}</div>
                        <div className="mini" style={{ fontSize: 11 }}>{ev.event_action}</div>
                        {(ev.object_names || ev.location_name || ev.plot_movement) && (
                          <div className="mini" style={{ fontSize: 10.5, marginTop: 2, opacity: 0.8 }}>
                            {[ev.object_names, ev.location_name, ev.plot_movement].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="eyebrow" style={{ margin: 0 }}>Active States ({unitLabel} {chapter?.story_position})</div>
                {(data.activeFacts || []).length === 0 ? (
                  <p className="mini">No entries tracked for this {unitLabel.toLowerCase()} yet.</p>
                ) : (data.activeFacts || []).map((f) => (
                  <div key={f.id} className="row" style={{ padding: '6px 9px', borderRadius: 'var(--radius-sm)', background: 'var(--well)', border: '1px solid var(--line)' }}>
                    <div style={{ minWidth: 0 }}>
                      <Link to={`/p/${pid}/entity/${f.subject_id}`} style={{ fontWeight: 600, fontSize: 12.5 }}>{f.subject_name}</Link>
                      <div className="mini">{f.predicate}</div>
                    </div>
                    <div className="actions" style={{ gap: 4 }}>
                      <span className={`pill ${['destroyed', 'dead', 'missing', 'sealed'].includes(String(f.object_value).toLowerCase()) ? 'pill-bronze' : 'pill-sage'}`}>
                        {f.object_value}
                      </span>
                      {!f.event_id && canEdit && (
                        <button type="button" className="btn btn-xs btn-ghost" style={{ padding: '1px 5px' }} onClick={() => removeQuickFact(f.id)}>×</button>
                      )}
                    </div>
                  </div>
                ))}

                {canEdit && (
                  <DisclosureSection
                    variant="flat"
                    title={`Add to ${indexLabel}`}
                    summary="Track any entry with custom category"
                    defaultOpen={false}
                  >
                    <datalist id="wb-quick-cat-list">
                      {customCategories.map((c) => <option key={c} value={c} />)}
                    </datalist>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!qfName.trim()) return;
                        await quickTrack({ name: qfName, kind: qfKind, suggestedPredicate: qfPred, suggestedValue: qfVal });
                        setQfName('');
                      }}
                      className="stack"
                      style={{ gap: 7 }}
                    >
                      <input className="input" placeholder="Entry name…" value={qfName} onChange={(e) => setQfName(e.target.value)} />
                      <div className="grid-2" style={{ gap: 6 }}>
                        <input
                          className="input"
                          list="wb-quick-cat-list"
                          value={qfKind}
                          onChange={(e) => setQfKind(e.target.value)}
                          placeholder="Category"
                        />
                        <input className="input" value={qfPred} onChange={(e) => setQfPred(e.target.value)} placeholder="Trait (e.g. status)" />
                      </div>
                      <div className="row">
                        <input className="input" value={qfVal} onChange={(e) => setQfVal(e.target.value)} placeholder="State (e.g. alive)" />
                        <button type="submit" className="btn btn-sm btn-primary"><Plus size={12} /></button>
                      </div>
                    </form>
                  </DisclosureSection>
                )}
              </div>
            )}

            {/* TAB 3: REWRITE */}
            {inspectorTab === 'rewrite' && (
              <div className="stack" style={{ gap: 10 }}>
                <div className="eyebrow" style={{ margin: 0 }}>Rewrite highlighted text</div>
                {selection.text ? (
                  <>
                    <div style={{ padding: 10, borderRadius: 'var(--radius-sm)', background: 'var(--well)', border: '1px solid var(--line)', fontSize: 12.5, fontFamily: 'var(--serif)' }}>
                      “{selection.text.slice(0, 180)}{selection.text.length > 180 ? '…' : ''}”
                    </div>
                    <div className="actions" style={{ gap: 4 }}>
                      {['Make tighter', 'More vivid', 'Better dialogue', 'Fix continuity'].map((p) => (
                        <button key={p} type="button" className="btn btn-xs" onClick={() => { setRewritePrompt(p); suggestRewrite(p); }} disabled={rewriting}>
                          {p}
                        </button>
                      ))}
                    </div>
                    <input className="input" value={rewritePrompt} onChange={(e) => setRewritePrompt(e.target.value)} placeholder="How should this passage change?" />
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => suggestRewrite()} disabled={rewriting}>
                      <PenLine size={12} /> {rewriting ? 'Rewriting…' : 'Rewrite Passage'}
                    </button>
                    {rewriteResult && (
                      <div className="stack" style={{ gap: 8 }}>
                        <div className="diff-box" style={{ fontSize: 13 }}>
                          {(rewriteResult.diff || []).map((seg, idx) => (
                            <span key={idx} className={seg.type === 'add' ? 'diff-add' : seg.type === 'del' ? 'diff-del' : ''}>{seg.text}</span>
                          ))}
                        </div>
                        <button type="button" className="btn btn-sm btn-primary" onClick={applyRewrite}>Apply Rewrite</button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="mini">Highlight any sentence or paragraph on the page to rewrite it cleanly with AI.</p>
                )}
              </div>
            )}

            {/* TAB 4: STORY CHECKS */}
            {inspectorTab === 'check' && (
              <div className="stack" style={{ gap: 10 }}>
                <div className="row">
                  <div className="eyebrow" style={{ margin: 0 }}>Story Checks</div>
                  {data.latestReport && (
                    <span className={`pill ${data.latestReport.overall_status === 'PASS' ? 'pill-sage' : 'pill-bronze'}`}>
                      {data.latestReport.overall_status === 'PASS' ? 'All clear' : 'Needs attention'}
                    </span>
                  )}
                </div>
                {!data.latestReport ? (
                  <p className="mini">Click "Check Story" in the top bar to scan for plot holes or broken rules.</p>
                ) : (
                  <>
                    <p className="mini" style={{ margin: 0, color: 'var(--ink-soft)' }}>
                      {formatReportSummary(data.latestReport, data.findings)}
                    </p>
                    {data.latestReport.overall_status !== 'PASS' && canEdit && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={repairingGate}
                        onClick={async () => {
                          if (!chapter) return;
                          setRepairingGate(true);
                          try {
                            const res = await api.post(`/api/p/${pid}/manuscript/ai-repair`, { chapter_id: chapter.id });
                            if (res.draft) {
                              setContent(res.draft.content || '');
                              setSavedContent(res.draft.content || '');
                              latestVersionRef.current = res.draft.version;
                            }
                            setData((prev) => prev ? {
                              ...prev,
                              latestReport: res.report || prev.latestReport,
                              findings: res.findings || prev.findings,
                              candidateClaims: res.candidateClaims || prev.candidateClaims
                            } : prev);
                            notify('Fixed story check issues and re-verified draft.', {
                              undoId: res.undoId,
                              onUndo: () => loadWorkbench(chapter.id)
                            });
                          } catch (err) {
                            notify(err.message, { type: 'error' });
                          } finally {
                            setRepairingGate(false);
                          }
                        }}
                      >
                        <Wrench size={13} />
                        {repairingGate ? 'Fixing Issues…' : 'Fix issues with AI'}
                      </button>
                    )}
                    <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                      {(data.findings || []).map((f) => (
                        <div key={f.id} className="wb-check-row">
                          {f.status === 'PASS'
                            ? <CheckCircle2 size={15} style={{ color: 'var(--sage)', marginTop: 2, flexShrink: 0 }} />
                            : <AlertTriangle size={15} style={{ color: 'var(--bronze)', marginTop: 2, flexShrink: 0 }} />}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: 12.5 }}>{formatRuleTitle(f.rule_name)}</div>
                            <div className="mini" style={{ marginTop: 2 }}>{formatFindingMessage(f)}</div>
                            {f.excerpt && (
                              <button type="button" className="btn btn-xs btn-ghost" style={{ marginTop: 4, padding: '2px 6px', fontStyle: 'italic', textAlign: 'left' }} onClick={() => jumpToExcerpt(f.excerpt)}>
                                <Crosshair size={10} /> “{f.excerpt.slice(0, 80)}”
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    <Link to={`/p/${pid}/doubt?report=${data.latestReport.id}`} className="btn btn-sm">
                      Review &amp; Publish Chapter →
                    </Link>
                  </>
                )}
              </div>
            )}
          </aside>
        )}
      </div>
      </div>
    </StudioShell>
  );
}
