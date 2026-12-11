import React, { useEffect, useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Compass, Cpu, GitBranch, TrendingUp, EyeOff, BookOpenCheck,
  Plus, Trash2, CheckCircle2, RotateCcw, RefreshCw, Layers, ShieldAlert
} from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { StepSurfBar, DisclosureSection, StatusDot, SectionHeader, EmptyState } from '../components/DesignSystem';
import { LiquidChamberStage, ChamberFlowFooter } from '../components/BotanicalMotion';

const THREAD_KINDS = [
  { value: 'foreshadow', label: 'Foreshadowing / Chekhov Seed' },
  { value: 'promise', label: 'Narrative Promise / Hook' },
  { value: 'mystery', label: 'Clue / Mystery Thread' },
  { value: 'grudge', label: 'Blood Debt / Rivalry / Oath' },
  { value: 'relic', label: 'Relic / Item Chekhov Gun' },
  { value: 'subplot', label: 'Multi-Volume Subplot' },
  { value: 'character_arc', label: 'Character Wound / Reckoning' }
];

const TERM_CATEGORIES = [
  { value: 'phrase_cap', label: 'Phrase / Cliché Cooldown Cap' },
  { value: 'realm_skill', label: 'Realm / Skill / System Term' },
  { value: 'name', label: 'Character / Clan Romanization' },
  { value: 'place_sect', label: 'Place / Sect / Faction Name' },
  { value: 'item_relic', label: 'Artifact / Evidence Term' },
  { value: 'honorific', label: 'Honorific / Title Form' }
];

export default function SagaEnginePage() {
  const { pid } = useParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [stage, setStage] = useState('radar');
  const [busy, setBusy] = useState(false);

  // Settings local draft
  const [cfgForm, setCfgForm] = useState(null);

  // Forms
  const [volForm, setVolForm] = useState({ title: '', start_ch: 1, end_ch: 12, climax_ch: 11, goal: '' });
  const [threadForm, setThreadForm] = useState({
    kind: 'foreshadow', title: '', setup_terms: '', payoff_terms: '',
    planted_at: 1, earliest_payoff: 0, due_by: 0, max_silence: 10, notes: ''
  });
  const [ladderForm, setLadderForm] = useState({
    name: '', tiers_text: '', min_gap: 6, max_jump: 1, allow_regression: false, detect_in_prose: true
  });
  const [progForm, setProgForm] = useState({ ladder_id: '', entity_id: '', chapter: 1, tier_index: 0, note: '' });
  const [secretForm, setSecretForm] = useState({ title: '', reveal_terms: '', public_at: 0, notes: '' });
  const [holderForm, setHolderForm] = useState({ secret_id: '', entity_id: '', learned_at: 1 });
  const [termForm, setTermForm] = useState({
    category: 'phrase_cap', canonical: '', variants: '', first_allowed: 0, max_uses: 1, window_ch: 5, notes: ''
  });

  const applyResponse = (res) => {
    setData((prev) => ({ ...(prev || {}), ...res }));
    if (res.settings) {
      setCfgForm({
        profile_key: res.settings.profile_key,
        dormancy_window: res.settings.dormancy_window,
        default_thread_silence: res.settings.default_thread_silence,
        min_breakthrough_gap: res.settings.min_breakthrough_gap,
        max_tier_jump: res.settings.max_tier_jump,
        opening_echo_window: res.settings.opening_echo_window,
        strict_thread_deadlines: res.settings.strict_thread_deadlines,
        strict_epistemic_gate: res.settings.strict_epistemic_gate,
        strict_term_canon: res.settings.strict_term_canon,
        strict_progression_gate: res.settings.strict_progression_gate
      });
    }
  };

  const load = async () => {
    try {
      const res = await api.get(`/api/p/${pid}/saga`);
      applyResponse(res);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  const characters = useMemo(
    () => (data?.entities || []).filter((e) => e.kind === 'Character'),
    [data]
  );

  useEffect(() => {
    if (!data) return;
    if (!progForm.ladder_id && data.ladders?.[0]) {
      setProgForm((f) => ({ ...f, ladder_id: data.ladders[0].id }));
    }
    if (!progForm.entity_id && characters[0]) {
      setProgForm((f) => ({ ...f, entity_id: characters[0].id }));
    }
    if (!holderForm.secret_id && data.secrets?.[0]) {
      setHolderForm((f) => ({ ...f, secret_id: data.secrets[0].id }));
    }
    if (!holderForm.entity_id && characters[0]) {
      setHolderForm((f) => ({ ...f, entity_id: characters[0].id }));
    }
  }, [data, characters]);

  if (!data || !cfgForm) {
    return (
      <StudioShell breadcrumb="Saga Engine">
        <div className="card">Loading Long-Horizon Saga Engine…</div>
      </StudioShell>
    );
  }

  const canManageRules = ['Owner', 'Reviewer'].includes(data.role);
  const canEdit = ['Owner', 'Editor', 'Reviewer'].includes(data.role);
  const m = data.metrics || {};

  const surfSteps = [
    { id: 'radar', num: '01', label: 'Scale & Horizon Radar', summary: `${data.settings.profile.shortLabel} · ${m.healthScore}% health` },
    { id: 'threads', num: '02', label: 'Foreshadow & Promises', summary: `${m.openThreads || 0} open${m.overdueThreads ? ` · ${m.overdueThreads} overdue` : ''}` },
    { id: 'ladders', num: '03', label: 'Progression Ladders', summary: `${data.ladders?.length || 0} rank/realm systems` },
    { id: 'secrets', num: '04', label: 'Epistemic Firewall', summary: `${m.activeSecrets || 0} active secrets` },
    { id: 'terms', num: '05', label: 'Glossary & Cooldowns', summary: `${data.terms?.length || 0} canon terms/caps` }
  ];

  const show = (id) => stage === 'all' || stage === id;

  const saveSettings = async (override = null) => {
    setBusy(true);
    try {
      const payload = override || cfgForm;
      const res = await api.post(`/api/p/${pid}/saga/settings`, payload);
      applyResponse({ ...res.analytics, settings: res.settings });
      notify('Saved Saga horizon profile & adaptive thresholds.', { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const loadPresetPack = async (profileKey) => {
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/preset`, { profile_key: profileKey || cfgForm.profile_key });
      applyResponse(res);
      notify(`Loaded "${res.settings.profile.shortLabel}" starter ledgers.`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const harvestFromBible = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/bootstrap`, {});
      applyResponse(res);
      const total = Object.values(res.added || {}).reduce((a, b) => a + b, 0);
      notify(
        total > 0
          ? `Harvested ${total} ledger entries from your Story Bible & Chapters.`
          : 'Re-indexed manuscript chapters against Saga ledgers.',
        { undoId: res.undoId, onUndo: load }
      );
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addVolume = async (e) => {
    e.preventDefault();
    if (!volForm.title.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/volumes`, volForm);
      applyResponse(res);
      setVolForm({
        title: '',
        start_ch: Number(volForm.end_ch || 12) + 1,
        end_ch: Number(volForm.end_ch || 12) + 12,
        climax_ch: Number(volForm.end_ch || 12) + 11,
        goal: ''
      });
      notify(`Added volume "${res.volume.title}".`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addThread = async (e) => {
    e.preventDefault();
    if (!threadForm.title.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/threads`, threadForm);
      applyResponse(res);
      setThreadForm({
        kind: 'foreshadow', title: '', setup_terms: '', payoff_terms: '',
        planted_at: data.currentChapter?.story_position || 1,
        earliest_payoff: 0, due_by: 0, max_silence: data.settings.default_thread_silence, notes: ''
      });
      notify(`Planted thread "${res.thread.title}".`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const toggleThreadResolved = async (th) => {
    try {
      const nextStatus = th.status === 'resolved' ? 'open' : 'resolved';
      const res = await api.post(`/api/p/${pid}/saga/threads/${th.id}/update`, {
        status: nextStatus,
        resolved_at: data.currentChapter?.story_position || th.planted_at
      });
      applyResponse(res);
      notify(nextStatus === 'resolved' ? `Marked "${th.title}" resolved.` : `Reopened "${th.title}".`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const addLadder = async (e) => {
    e.preventDefault();
    if (!ladderForm.name.trim() || !ladderForm.tiers_text.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/ladders`, ladderForm);
      applyResponse(res);
      setLadderForm({ name: '', tiers_text: '', min_gap: data.settings.min_breakthrough_gap, max_jump: 1, allow_regression: false, detect_in_prose: true });
      setProgForm((f) => ({ ...f, ladder_id: res.ladder.id }));
      notify(`Created ladder "${res.ladder.name}".`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addProgress = async (e) => {
    e.preventDefault();
    if (!progForm.ladder_id || !progForm.entity_id) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/progress`, progForm);
      applyResponse(res);
      notify('Recorded character progression milestone.', { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addSecret = async (e) => {
    e.preventDefault();
    if (!secretForm.title.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/secrets`, secretForm);
      applyResponse(res);
      setSecretForm({ title: '', reveal_terms: '', public_at: 0, notes: '' });
      setHolderForm((f) => ({ ...f, secret_id: res.secret.id }));
      notify(`Registered secret "${res.secret.title}".`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addHolder = async (e) => {
    e.preventDefault();
    if (!holderForm.secret_id || !holderForm.entity_id) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/secrets/${holderForm.secret_id}/holders`, holderForm);
      applyResponse(res);
      notify('Updated character knowledge state.', { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addTerm = async (e) => {
    e.preventDefault();
    if (!termForm.canonical.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/p/${pid}/saga/terms`, termForm);
      applyResponse(res);
      setTermForm((f) => ({ ...f, canonical: '', variants: '', notes: '' }));
      notify(`Saved rule for "${res.term.canonical}".`, { undoId: res.undoId, onUndo: load });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const selectedLadder = (data.ladders || []).find((l) => l.id === progForm.ladder_id) || data.ladders?.[0] || null;
  const maxWords = Math.max(400, ...(data.pacingCurve || []).map((c) => c.word_count || 0));

  return (
    <StudioShell docMode breadcrumb="Saga Engine">
      <div className="page-head">
        <div>
          <div className="eyebrow">Long-Horizon Continuity Architecture</div>
          <h1>Saga &amp; Serial Engine</h1>
          <p>
            Adaptive multi-volume rules for Light Novels, Cultivation Web Serials, LitRPG, and Long-Form Books —
            controlling power creep, Chekhov promises, dramatic irony, terminology drift, and phrase fatigue.
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-sm btn-secondary" disabled={busy || !canEdit} onClick={harvestFromBible}>
            <RefreshCw size={13} /> Harvest from Bible
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy || !canManageRules} onClick={() => loadPresetPack(cfgForm.profile_key)}>
            <Layers size={13} /> Load {data.settings.profile.shortLabel} Pack
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Continuity Health</div>
          <div className="kpi-value">{m.healthScore}%</div>
          <div className="kpi-sub">{m.chapterCount} ch · {(m.totalWords || 0).toLocaleString()} words indexed</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Chekhov Threads</div>
          <div className="kpi-value">{m.openThreads || 0}</div>
          <div className="kpi-sub">{m.overdueThreads ? `${m.overdueThreads} overdue · ` : ''}{m.decayingThreads || 0} silent</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Epistemic Secrets</div>
          <div className="kpi-value">{m.activeSecrets || 0}</div>
          <div className="kpi-sub">POV &amp; dialogue leak firewall</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Glossary &amp; Caps</div>
          <div className="kpi-value">{data.terms?.length || 0}</div>
          <div className="kpi-sub">{m.driftTerms ? `${m.driftTerms} variant drift alerts` : 'Canonical terms & cooldowns'}</div>
        </div>
      </div>

      <StepSurfBar
        id="saga-engine"
        steps={surfSteps}
        activeId={stage}
        onSelect={setStage}
      />

      <LiquidChamberStage stageKey={stage}>
      {/* ── STAGE 01: SCALE PROFILE, VOLUMES & HORIZON RADAR ── */}
      {show('radar') && (
        <div className="stack" style={{ marginTop: 14 }}>
          <div className="card">
            <SectionHeader
              eyebrow="Adaptive Scale Architecture"
              title="Book Scale Profile & Horizon Thresholds"
              description="Tunes dormancy windows, breakthrough pacing gaps, and thread decay alarms to your book's true length."
              actions={
                <Link to={`/p/${pid}/rules`} className="btn btn-xs btn-secondary">
                  Atomic Chapter Rules →
                </Link>
              }
            />

            <div className="saga-profile-grid" style={{ marginTop: 12 }}>
              {(data.profiles || []).map((prof) => {
                const active = cfgForm.profile_key === prof.key;
                return (
                  <button
                    key={prof.key}
                    type="button"
                    className={`saga-profile-card ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      const next = {
                        profile_key: prof.key,
                        ...prof.defaults
                      };
                      setCfgForm(next);
                      if (canManageRules) saveSettings({ profile_key: prof.key, reset_to_profile: true });
                    }}
                  >
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                      <strong>{prof.shortLabel}</strong>
                      <span className="pill">{prof.scaleTag}</span>
                    </div>
                    <div className="mini" style={{ marginTop: 6, textAlign: 'left', lineHeight: 1.45 }}>
                      {prof.summary}
                    </div>
                  </button>
                );
              })}
            </div>

            <DisclosureSection
              variant="subtle"
              icon={Compass}
              title="Fine-Tune Horizon Dials & Gate Strictness"
              summary={`Cast dormancy: ${cfgForm.dormancy_window} ch · Thread silence: ${cfgForm.default_thread_silence} ch · Min tier gap: ${cfgForm.min_breakthrough_gap} ch`}
            >
              <div className="grid-4">
                <div className="field">
                  <label>Cast Dormancy Window (Ch)</label>
                  <input
                    type="number"
                    min={2}
                    max={200}
                    value={cfgForm.dormancy_window}
                    onChange={(e) => setCfgForm({ ...cfgForm, dormancy_window: Number(e.target.value) })}
                  />
                </div>
                <div className="field">
                  <label>Max Thread Silence (Ch)</label>
                  <input
                    type="number"
                    min={2}
                    max={300}
                    value={cfgForm.default_thread_silence}
                    onChange={(e) => setCfgForm({ ...cfgForm, default_thread_silence: Number(e.target.value) })}
                  />
                </div>
                <div className="field">
                  <label>Min Breakthrough Gap (Ch)</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={cfgForm.min_breakthrough_gap}
                    onChange={(e) => setCfgForm({ ...cfgForm, min_breakthrough_gap: Number(e.target.value) })}
                  />
                </div>
                <div className="field">
                  <label>Opening Echo Window (Ch)</label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={cfgForm.opening_echo_window}
                    onChange={(e) => setCfgForm({ ...cfgForm, opening_echo_window: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="row" style={{ flexWrap: 'wrap', gap: 14, marginTop: 12 }}>
                <label className="mini" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={cfgForm.strict_progression_gate}
                    onChange={(e) => setCfgForm({ ...cfgForm, strict_progression_gate: e.target.checked })}
                  />
                  Strict Progression Gate (Block canon on realm/rank skip)
                </label>
                <label className="mini" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={cfgForm.strict_epistemic_gate}
                    onChange={(e) => setCfgForm({ ...cfgForm, strict_epistemic_gate: e.target.checked })}
                  />
                  Strict Epistemic Firewall (Block canon on secret leak)
                </label>
                <label className="mini" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={cfgForm.strict_thread_deadlines}
                    onChange={(e) => setCfgForm({ ...cfgForm, strict_thread_deadlines: e.target.checked })}
                  />
                  Enforce Due-By Thread Deadlines in Story Check
                </label>
                <button type="button" className="btn btn-sm btn-primary" disabled={!canManageRules || busy} onClick={() => saveSettings()}>
                  Save Thresholds
                </button>
              </div>
            </DisclosureSection>
          </div>

          {/* Volume Architecture & Pacing Curve */}
          <div className="grid-2">
            <div className="card">
              <SectionHeader
                eyebrow="Multi-Volume / Book Arc Map"
                title={`Volumes & Climax Cadence (${data.volumes?.length || 0})`}
                description="Maps Light Novel volumes, Cultivation realms/maps, or Three-Act movements."
              />
              {(data.volumes || []).length > 0 ? (
                <div className="stack" style={{ gap: 8, marginTop: 10 }}>
                  {data.volumes.map((v) => (
                    <div key={v.id} className="event-plan-card">
                      <div className="row">
                        <strong>{v.title}</strong>
                        <div className="actions" style={{ gap: 6 }}>
                          <span className="pill">Ch {v.start_ch}–{v.end_ch}</span>
                          {v.climax_ch > 0 && <span className="pill pill-walnut">Climax Ch {v.climax_ch}</span>}
                          {canManageRules && (
                            <button
                              type="button"
                              className="btn btn-xs btn-ghost"
                              onClick={async () => {
                                const res = await api.post(`/api/p/${pid}/saga/volumes/${v.id}/delete`, {});
                                applyResponse(res);
                                notify('Removed volume.', { undoId: res.undoId, onUndo: load });
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      {v.goal && <div className="mini" style={{ marginTop: 4 }}>{v.goal}</div>}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mini" style={{ marginTop: 10 }}>
                  No volumes mapped yet — click <strong>Load {data.settings.profile.shortLabel} Pack</strong> above or add one below.
                </div>
              )}

              <DisclosureSection variant="subtle" icon={Layers} title="Add Volume / Book Arc" summary="Define chapter span & climax chapter">
                <form onSubmit={addVolume} className="stack" style={{ gap: 10 }}>
                  <div className="grid-4">
                    <div className="field" style={{ gridColumn: 'span 2' }}>
                      <label>Volume / Arc Title</label>
                      <input
                        value={volForm.title}
                        onChange={(e) => setVolForm({ ...volForm, title: e.target.value })}
                        placeholder="e.g. Volume 1 · Outer Sect Trial"
                      />
                    </div>
                    <div className="field">
                      <label>Start Ch</label>
                      <input type="number" min={1} value={volForm.start_ch} onChange={(e) => setVolForm({ ...volForm, start_ch: Number(e.target.value) })} />
                    </div>
                    <div className="field">
                      <label>End Ch</label>
                      <input type="number" min={1} value={volForm.end_ch} onChange={(e) => setVolForm({ ...volForm, end_ch: Number(e.target.value) })} />
                    </div>
                  </div>
                  <div className="grid-3">
                    <div className="field">
                      <label>Climax Ch</label>
                      <input type="number" min={0} value={volForm.climax_ch} onChange={(e) => setVolForm({ ...volForm, climax_ch: Number(e.target.value) })} />
                    </div>
                    <div className="field" style={{ gridColumn: 'span 2' }}>
                      <label>Volume Payoff Goal</label>
                      <input value={volForm.goal} onChange={(e) => setVolForm({ ...volForm, goal: e.target.value })} placeholder="Core dramatic promise fulfilled by end of volume" />
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={!canManageRules || busy}>
                      <Plus size={13} /> Add Volume
                    </button>
                  </div>
                </form>
              </DisclosureSection>
            </div>

            <div className="card">
              <SectionHeader
                eyebrow="Manuscript Telemetry"
                title="Pacing Wave & Cast Dormancy Radar"
                description="Live word rhythm, dialogue balance, and core cast visibility across chapters."
              />
              <div className="saga-pacing-bars" style={{ marginTop: 12 }}>
                {(data.pacingCurve || []).slice(-18).map((c) => {
                  const pct = Math.max(8, Math.round(((c.word_count || 0) / maxWords) * 100));
                  return (
                    <div key={c.chapter_id} className={`saga-bar-col ${c.is_climax ? 'is-climax' : ''}`} title={`Ch ${c.story_position}: ${c.title} · ${c.word_count}w · Tension ${c.tension}/10 · Dialogue ${Math.round((c.dialogue_ratio || 0) * 100)}%`}>
                      <div className="saga-bar-track">
                        <div className="saga-bar-fill" style={{ height: `${pct}%` }} />
                      </div>
                      <span className="saga-bar-lbl">C{c.story_position}</span>
                    </div>
                  );
                })}
              </div>

              <div className="stack" style={{ gap: 6, marginTop: 14 }}>
                <div className="eyebrow">Cast &amp; Relic Presence ({data.castPresence?.length || 0})</div>
                {(data.castPresence || []).slice(0, 8).map((cp) => (
                  <div key={cp.id} className="row" style={{ padding: '6px 8px', background: 'var(--well)', borderRadius: 6 }}>
                    <div>
                      <strong style={{ fontSize: 13 }}>{cp.canonical_name}</strong>
                      <span className="mini" style={{ marginLeft: 6 }}>{cp.kind} · {cp.importance}</span>
                    </div>
                    <div className="actions" style={{ gap: 6 }}>
                      <span className="mini">{cp.appearances} ch{cp.last_seen_ch ? ` (last Ch ${cp.last_seen_ch})` : ''}</span>
                      {cp.is_dormant ? (
                        <StatusDot tone="warn" label={`Dormant ${cp.dormancy_gap} ch`} />
                      ) : (
                        <StatusDot tone="ok" label="Active" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {data.capsule?.active && (
            <DisclosureSection
              icon={Cpu}
              title="Compiled Long-Horizon Context Capsule"
              summary={`Automatically compiled into chapter context (${data.capsule.promptLines.length} contract lines)`}
            >
              <pre className="saga-capsule-pre">{data.capsule.promptLines.join('\n')}</pre>
            </DisclosureSection>
          )}
        </div>
      )}

      {/* ── STAGE 02: CHEKHOV'S GUN, FORESHADOWING & PROMISE LEDGER ── */}
      {show('threads') && (
        <div className="stack" style={{ marginTop: 14 }}>
          <div className="card">
            <SectionHeader
              eyebrow="Foreshadowing, Mysteries & Blood Debts"
              title="Chekhov's Gun & Long-Serial Thread Ledger"
              description="Prevents premature anti-climaxes, forgotten side-plots, and unfulfilled chapter promises."
            />

            {(data.threads || []).length === 0 ? (
              <EmptyState
                icon={GitBranch}
                title="No narrative threads planted yet"
                description="Track foreshadowed relics, alibi clues, sworn grudges, or multi-volume promises so nothing vanishes over 100+ chapters."
              />
            ) : (
              <div style={{ overflowX: 'auto', marginTop: 12 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Thread &amp; Detection Cues</th>
                      <th>Window</th>
                      <th>Silence / Touches</th>
                      <th>Health</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.threads.map((th) => (
                      <tr key={th.id}>
                        <td>
                          <strong>{th.title}</strong> <span className="pill">{th.kind}</span>
                          {th.setup_terms && <div className="mini" style={{ marginTop: 2 }}>Echo cues: <code>{th.setup_terms}</code></div>}
                          {th.payoff_terms && <div className="mini" style={{ marginTop: 2 }}>Payoff cues: <code>{th.payoff_terms}</code></div>}
                          {th.notes && <div className="mini" style={{ marginTop: 2 }}>{th.notes}</div>}
                        </td>
                        <td className="mini">
                          Planted Ch {th.planted_at}
                          {th.earliest_payoff > 0 && <div>Lock until Ch {th.earliest_payoff}</div>}
                          {th.due_by > 0 && <div>Due by Ch {th.due_by}</div>}
                        </td>
                        <td className="mini">
                          {th.touches?.length ? `Touched in ${th.touches.map((t) => `Ch ${t.story_position}`).join(', ')}` : 'Not echoed in prose yet'}
                          {th.status === 'open' && <div>Silence: {th.silence_gap} / {th.effective_max_silence} ch</div>}
                        </td>
                        <td>
                          <StatusDot
                            tone={th.debt_state === 'overdue' || th.debt_state === 'decaying' ? 'warn' : th.debt_state === 'resolved' ? 'ok' : 'neutral'}
                            label={
                              th.debt_state === 'overdue' ? 'Overdue Debt'
                                : th.debt_state === 'decaying' ? 'Silent / Decaying'
                                  : th.debt_state === 'locked_payoff' ? `Locked < Ch ${th.earliest_payoff}`
                                    : th.debt_state === 'resolved' ? `Resolved Ch ${th.resolved_at || ''}`
                                      : 'Healthy'
                            }
                          />
                        </td>
                        <td>
                          <div className="actions" style={{ gap: 6 }}>
                            <button type="button" className="btn btn-xs" disabled={!canEdit} onClick={() => toggleThreadResolved(th)}>
                              {th.status === 'resolved' ? <RotateCcw size={12} /> : <CheckCircle2 size={12} />}
                              {th.status === 'resolved' ? 'Reopen' : 'Resolve'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-danger"
                              disabled={!canEdit}
                              onClick={async () => {
                                const res = await api.post(`/api/p/${pid}/saga/threads/${th.id}/delete`, {});
                                applyResponse(res);
                                notify('Removed thread.', { undoId: res.undoId, onUndo: load });
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <DisclosureSection defaultOpen={(data.threads || []).length === 0} icon={Plus} title="Plant a Chekhov Thread, Mystery Clue or Grudge" summary="Set setup cues, earliest payoff lock, due-by deadline & silence alarm">
              <form onSubmit={addThread} className="stack" style={{ gap: 12 }}>
                <div className="grid-3">
                  <div className="field">
                    <label>Thread Type</label>
                    <select value={threadForm.kind} onChange={(e) => setThreadForm({ ...threadForm, kind: e.target.value })}>
                      {THREAD_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                    </select>
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Thread Title</label>
                    <input value={threadForm.title} onChange={(e) => setThreadForm({ ...threadForm, title: e.target.value })} placeholder="e.g. Cracked Ancestral Jade Slip / Missing 11:42 Alibi" />
                  </div>
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label>Setup / Echo Cues (comma-separated)</label>
                    <input value={threadForm.setup_terms} onChange={(e) => setThreadForm({ ...threadForm, setup_terms: e.target.value })} placeholder="jade slip, hairline fracture" />
                  </div>
                  <div className="field">
                    <label>Payoff / Resolution Phrases (locked before Earliest Payoff)</label>
                    <input value={threadForm.payoff_terms} onChange={(e) => setThreadForm({ ...threadForm, payoff_terms: e.target.value })} placeholder="emperor soul awakened, true killer confessed" />
                  </div>
                </div>
                <div className="grid-4">
                  <div className="field">
                    <label>Planted Ch</label>
                    <input type="number" min={1} value={threadForm.planted_at} onChange={(e) => setThreadForm({ ...threadForm, planted_at: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label>Earliest Payoff Ch (0 = any)</label>
                    <input type="number" min={0} value={threadForm.earliest_payoff} onChange={(e) => setThreadForm({ ...threadForm, earliest_payoff: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label>Due By Ch (0 = open)</label>
                    <input type="number" min={0} value={threadForm.due_by} onChange={(e) => setThreadForm({ ...threadForm, due_by: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label>Max Silence Gap (Ch)</label>
                    <input type="number" min={1} value={threadForm.max_silence} onChange={(e) => setThreadForm({ ...threadForm, max_silence: Number(e.target.value) })} />
                  </div>
                </div>
                <div className="field">
                  <label>Notes for Author &amp; AI</label>
                  <input value={threadForm.notes} onChange={(e) => setThreadForm({ ...threadForm, notes: e.target.value })} placeholder="How this seed should subtly recur before the payoff" />
                </div>
                <div>
                  <button type="submit" className="btn btn-primary" disabled={!canEdit || busy}>
                    <Plus size={14} /> Plant Narrative Thread
                  </button>
                </div>
              </form>
            </DisclosureSection>
          </div>
        </div>
      )}

      {/* ── STAGE 03: PROGRESSION LADDERS & POWER-CREEP GUARD ── */}
      {show('ladders') && (
        <div className="stack" style={{ marginTop: 14 }}>
          <div className="card">
            <SectionHeader
              eyebrow="Power Creep, Breakthrough Velocity & Authority"
              title="Progression Ladders & Character Milestones"
              description="Enforces ordered realms, guild ranks, security clearances, or evidentiary chains — blocking skipped tiers and rushed breakthroughs."
            />

            {(data.ladders || []).length === 0 ? (
              <EmptyState
                icon={TrendingUp}
                title="No progression ladders configured"
                description="Define Cultivation Realms, LitRPG Tiers, Military Clearances, or Detective Proof stages to stop characters from leaping ranks without earned milestones."
              />
            ) : (
              <div className="stack" style={{ gap: 14, marginTop: 12 }}>
                {data.ladders.map((lad) => (
                  <div key={lad.id} className="event-plan-card">
                    <div className="row" style={{ flexWrap: 'wrap' }}>
                      <div>
                        <strong>{lad.name}</strong>
                        <span className="mini" style={{ marginLeft: 8 }}>
                          Min gap: {lad.min_gap} ch · Max jump: {lad.max_jump} tier(s) · {lad.allow_regression ? 'Regression allowed' : 'No regression'}
                        </span>
                      </div>
                      {canManageRules && (
                        <button
                          type="button"
                          className="btn btn-xs btn-danger"
                          onClick={async () => {
                            const res = await api.post(`/api/p/${pid}/saga/ladders/${lad.id}/delete`, {});
                            applyResponse(res);
                            notify('Deleted progression ladder.', { undoId: res.undoId, onUndo: load });
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>

                    <div className="saga-tier-chain" style={{ marginTop: 10 }}>
                      {(lad.tiers || []).map((tName, idx) => (
                        <span key={`${lad.id}-${idx}`} className="saga-tier-step">
                          <span className="saga-tier-num">{idx + 1}</span> {tName}
                        </span>
                      ))}
                    </div>

                    {(lad.milestones || []).length > 0 && (
                      <div className="stack" style={{ gap: 6, marginTop: 12 }}>
                        <div className="eyebrow">Recorded Character Milestones</div>
                        {lad.milestones.map((ms) => (
                          <div key={ms.id} className="row" style={{ padding: '5px 8px', background: 'var(--surface)', borderRadius: 6, border: '1px solid var(--line)' }}>
                            <div className="mini">
                              <strong style={{ color: 'var(--ink)' }}>{ms.entity_name || ms.entity_id}</strong> → <span className="pill">{ms.tier_label}</span> at <strong>Chapter {ms.chapter}</strong>
                              {ms.note ? ` · ${ms.note}` : ''}
                            </div>
                            {canEdit && (
                              <button
                                type="button"
                                className="btn btn-xs btn-ghost"
                                onClick={async () => {
                                  const res = await api.post(`/api/p/${pid}/saga/progress/${ms.id}/delete`, {});
                                  applyResponse(res);
                                  notify('Removed milestone.', { undoId: res.undoId, onUndo: load });
                                }}
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="grid-2" style={{ marginTop: 14 }}>
              <DisclosureSection defaultOpen={(data.ladders || []).length === 0} icon={Plus} title="Create Progression Ladder" summary="Define ordered realms, ranks, or stages">
                <form onSubmit={addLadder} className="stack" style={{ gap: 10 }}>
                  <div className="field">
                    <label>Ladder Name</label>
                    <input value={ladderForm.name} onChange={(e) => setLadderForm({ ...ladderForm, name: e.target.value })} placeholder="e.g. Immortal Cultivation Realms / Guild Ranks" />
                  </div>
                  <div className="field">
                    <label>Ordered Tiers (lowest to highest, separated by commas or →)</label>
                    <textarea
                      rows={3}
                      value={ladderForm.tiers_text}
                      onChange={(e) => setLadderForm({ ...ladderForm, tiers_text: e.target.value })}
                      placeholder="Mortal, Qi Condensation, Foundation Establishment, Core Formation, Nascent Soul"
                    />
                  </div>
                  <div className="grid-2">
                    <div className="field">
                      <label>Min Chapters Between Breakthroughs</label>
                      <input type="number" min={0} value={ladderForm.min_gap} onChange={(e) => setLadderForm({ ...ladderForm, min_gap: Number(e.target.value) })} />
                    </div>
                    <div className="field">
                      <label>Max Tiers Per Breakthrough</label>
                      <input type="number" min={1} value={ladderForm.max_jump} onChange={(e) => setLadderForm({ ...ladderForm, max_jump: Number(e.target.value) })} />
                    </div>
                  </div>
                  <label className="mini" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <input type="checkbox" checked={ladderForm.allow_regression} onChange={(e) => setLadderForm({ ...ladderForm, allow_regression: e.target.checked })} />
                    Allow rank demotion / realm crippling
                  </label>
                  <div>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={!canManageRules || busy}>
                      <Plus size={13} /> Save Ladder
                    </button>
                  </div>
                </form>
              </DisclosureSection>

              <DisclosureSection defaultOpen={(data.ladders || []).length > 0} icon={TrendingUp} title="Log Character Breakthrough / Rank" summary="Pin a character's canonical tier at Chapter N">
                {characters.length === 0 || !selectedLadder ? (
                  <div className="mini">
                    Add at least one entry in <Link to={`/p/${pid}/lore`}>Reference Index</Link> and one Ladder on the left first.
                  </div>
                ) : (
                  <form onSubmit={addProgress} className="stack" style={{ gap: 10 }}>
                    <div className="field">
                      <label>Ladder</label>
                      <select value={progForm.ladder_id} onChange={(e) => setProgForm({ ...progForm, ladder_id: e.target.value, tier_index: 0 })}>
                        {data.ladders.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>
                    </div>
                    <div className="grid-2">
                      <div className="field">
                        <label>Character</label>
                        <select value={progForm.entity_id} onChange={(e) => setProgForm({ ...progForm, entity_id: e.target.value })}>
                          {characters.map((c) => <option key={c.id} value={c.id}>{c.canonical_name}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <label>Chapter Reached</label>
                        <input type="number" min={1} value={progForm.chapter} onChange={(e) => setProgForm({ ...progForm, chapter: Number(e.target.value) })} />
                      </div>
                    </div>
                    <div className="field">
                      <label>Attained Tier / Realm</label>
                      <select value={progForm.tier_index} onChange={(e) => setProgForm({ ...progForm, tier_index: Number(e.target.value) })}>
                        {(selectedLadder.tiers || []).map((t, idx) => <option key={idx} value={idx}>{idx + 1}. {t}</option>)}
                      </select>
                    </div>
                    <div className="field">
                      <label>Catalyst / Cause Note</label>
                      <input value={progForm.note} onChange={(e) => setProgForm({ ...progForm, note: e.target.value })} placeholder="e.g. Refined Scarlet Lotus Pill after Sect Trial" />
                    </div>
                    <div>
                      <button type="submit" className="btn btn-sm btn-primary" disabled={!canEdit || busy}>
                        <Plus size={13} /> Log Milestone
                      </button>
                    </div>
                  </form>
                )}
              </DisclosureSection>
            </div>
          </div>
        </div>
      )}

      {/* ── STAGE 04: EPISTEMIC FIREWALL (DRAMATIC IRONY & SECRET MATRIX) ── */}
      {show('secrets') && (
        <div className="stack" style={{ marginTop: 14 }}>
          <div className="card">
            <SectionHeader
              eyebrow="Dramatic Irony & Multi-POV Continuity"
              title="Epistemic Knowledge Firewall (Who Knows What When)"
              description="Blocks characters and restricted POV narrators from speaking or thinking about secrets before the chapter they actually learn them."
            />

            {(data.secrets || []).length === 0 ? (
              <EmptyState
                icon={EyeOff}
                title="No epistemic secrets registered yet"
                description="Protect hidden identities, betrayals, murder clues, or reincarnator knowledge so ignorant characters never accidentally reference them."
              />
            ) : (
              <div className="stack" style={{ gap: 12, marginTop: 12 }}>
                {data.secrets.map((sec) => (
                  <div key={sec.id} className="event-plan-card">
                    <div className="row">
                      <div>
                        <strong>{sec.title}</strong>
                        <span className="pill" style={{ marginLeft: 8 }}>
                          {sec.public_at > 0 ? `Public at Ch ${sec.public_at}` : 'Classified / Private'}
                        </span>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-xs btn-danger"
                          onClick={async () => {
                            const res = await api.post(`/api/p/${pid}/saga/secrets/${sec.id}/delete`, {});
                            applyResponse(res);
                            notify('Deleted secret.', { undoId: res.undoId, onUndo: load });
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                    {sec.reveal_terms && <div className="mini" style={{ marginTop: 4 }}>Guarded terms: <code>{sec.reveal_terms}</code></div>}
                    {sec.notes && <div className="mini" style={{ marginTop: 2 }}>{sec.notes}</div>}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {(sec.holders || []).length === 0 ? (
                        <span className="mini"><ShieldAlert size={12} style={{ verticalAlign: 'middle' }} /> Reader-only dramatic irony (0 characters know this yet)</span>
                      ) : (
                        sec.holders.map((h) => (
                          <span key={h.id} className="pill pill-sage" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {h.entity_name || h.entity_id} (from Ch {h.learned_at})
                            {canEdit && (
                              <button
                                type="button"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'inherit' }}
                                onClick={async () => {
                                  const res = await api.post(`/api/p/${pid}/saga/holders/${h.id}/delete`, {});
                                  applyResponse(res);
                                }}
                                title="Revoke knowledge"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid-2" style={{ marginTop: 14 }}>
              <DisclosureSection defaultOpen={(data.secrets || []).length === 0} icon={Plus} title="Register a Secret / Hidden Fact" summary="Define guarded reveal phrases & optional public reveal chapter">
                <form onSubmit={addSecret} className="stack" style={{ gap: 10 }}>
                  <div className="field">
                    <label>Secret Title</label>
                    <input value={secretForm.title} onChange={(e) => setSecretForm({ ...secretForm, title: e.target.value })} placeholder="e.g. Shen Wei Forged the Imperial Decree" />
                  </div>
                  <div className="field">
                    <label>Guarded Reveal Phrases (comma-separated)</label>
                    <input value={secretForm.reveal_terms} onChange={(e) => setSecretForm({ ...secretForm, reveal_terms: e.target.value })} placeholder="forged decree, arsenic teacup, seventh prince bloodline" />
                  </div>
                  <div className="field">
                    <label>Becomes Public Knowledge at Chapter (0 = stays secret)</label>
                    <input type="number" min={0} value={secretForm.public_at} onChange={(e) => setSecretForm({ ...secretForm, public_at: Number(e.target.value) })} />
                  </div>
                  <div>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={!canEdit || busy}>
                      <Plus size={13} /> Add Secret Firewall
                    </button>
                  </div>
                </form>
              </DisclosureSection>

              <DisclosureSection defaultOpen={(data.secrets || []).length > 0} icon={EyeOff} title="Grant Character Knowledge" summary="Record the exact chapter a character learns a secret">
                {characters.length === 0 || (data.secrets || []).length === 0 ? (
                  <div className="mini">Create a Secret on the left and ensure entries exist in the Reference Index.</div>
                ) : (
                  <form onSubmit={addHolder} className="stack" style={{ gap: 10 }}>
                    <div className="field">
                      <label>Secret</label>
                      <select value={holderForm.secret_id} onChange={(e) => setHolderForm({ ...holderForm, secret_id: e.target.value })}>
                        {data.secrets.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                      </select>
                    </div>
                    <div className="grid-2">
                      <div className="field">
                        <label>Character</label>
                        <select value={holderForm.entity_id} onChange={(e) => setHolderForm({ ...holderForm, entity_id: e.target.value })}>
                          {characters.map((c) => <option key={c.id} value={c.id}>{c.canonical_name}</option>)}
                        </select>
                      </div>
                      <div className="field">
                        <label>Learned at Chapter</label>
                        <input type="number" min={1} value={holderForm.learned_at} onChange={(e) => setHolderForm({ ...holderForm, learned_at: Number(e.target.value) })} />
                      </div>
                    </div>
                    <div>
                      <button type="submit" className="btn btn-sm btn-primary" disabled={!canEdit || busy}>
                        <Plus size={13} /> Grant Knowledge
                      </button>
                    </div>
                  </form>
                )}
              </DisclosureSection>
            </div>
          </div>
        </div>
      )}

      {/* ── STAGE 05: TERMINOLOGY CANON & SLIDING-WINDOW COOLDOWNS ── */}
      {show('terms') && (
        <div className="stack" style={{ marginTop: 14 }}>
          <div className="card">
            <SectionHeader
              eyebrow="Translation Consistency & Repetition Rate-Limiting"
              title="Canonical Glossary & Sliding-Window Phrase Cooldowns"
              description="Locks canonical romanizations/spellings across hundreds of chapters and caps overused idioms across N-chapter windows."
            />

            {(data.terms || []).length === 0 ? (
              <EmptyState
                icon={BookOpenCheck}
                title="No glossary locks or phrase cooldowns yet"
                description="Prevent 'Qi Condensation' drifting into 'Chi Condensation', or cap repetitive idioms like 'courting death' and 'let out a sigh' across sliding chapter windows."
              />
            ) : (
              <div style={{ overflowX: 'auto', marginTop: 12 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Canonical Term / Phrase</th>
                      <th>Category</th>
                      <th>Rule Contract</th>
                      <th>Manuscript Usage</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.terms.map((tm) => (
                      <tr key={tm.id}>
                        <td>
                          <strong>{tm.canonical}</strong>
                          {tm.notes && <div className="mini" style={{ marginTop: 2 }}>{tm.notes}</div>}
                        </td>
                        <td><span className="pill">{tm.category}</span></td>
                        <td className="mini">
                          {tm.variants && <div>Forbids drift: <code>{tm.variants}</code></div>}
                          {tm.first_allowed > 0 && <div>Locked before Ch {tm.first_allowed}</div>}
                          {(tm.category === 'phrase_cap' || tm.max_uses > 0) && (
                            <div>Max <strong>{tm.max_uses}</strong> use(s) per <strong>{Math.max(1, tm.window_ch || 1)}</strong> ch window</div>
                          )}
                        </td>
                        <td className="mini">
                          {tm.canonical_total}x total · {tm.window_hits}x in window
                          {tm.variant_total > 0 && (
                            <div><StatusDot tone="warn" label={`${tm.variant_total} drift hit(s)`} /></div>
                          )}
                        </td>
                        <td>
                          {canManageRules && (
                            <button
                              type="button"
                              className="btn btn-xs btn-danger"
                              onClick={async () => {
                                const res = await api.post(`/api/p/${pid}/saga/terms/${tm.id}/delete`, {});
                                applyResponse(res);
                                notify('Removed glossary rule.', { undoId: res.undoId, onUndo: load });
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <DisclosureSection defaultOpen={(data.terms || []).length === 0} icon={Plus} title="Add Canonical Glossary Term or Phrase Cooldown" summary="Block translation/spelling variants or cap idiom frequency across chapters">
              <form onSubmit={addTerm} className="stack" style={{ gap: 10 }}>
                <div className="grid-3">
                  <div className="field">
                    <label>Rule Category</label>
                    <select
                      value={termForm.category}
                      onChange={(e) => {
                        const cat = e.target.value;
                        setTermForm({
                          ...termForm,
                          category: cat,
                          max_uses: cat === 'phrase_cap' ? 1 : 0,
                          window_ch: cat === 'phrase_cap' ? 5 : 0
                        });
                      }}
                    >
                      {TERM_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </select>
                  </div>
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>{termForm.category === 'phrase_cap' ? 'Phrase / Idiom to Rate-Limit' : 'Canonical Term / Romanization'}</label>
                    <input value={termForm.canonical} onChange={(e) => setTermForm({ ...termForm, canonical: e.target.value })} placeholder={termForm.category === 'phrase_cap' ? 'courting death' : 'Qi Condensation'} />
                  </div>
                </div>
                <div className="grid-4">
                  <div className="field" style={{ gridColumn: 'span 2' }}>
                    <label>Forbidden Drift Variants (comma-separated, optional)</label>
                    <input value={termForm.variants} onChange={(e) => setTermForm({ ...termForm, variants: e.target.value })} placeholder="Chi Condensation, Ki Gathering" />
                  </div>
                  <div className="field">
                    <label>First Allowed Ch (0 = any)</label>
                    <input type="number" min={0} value={termForm.first_allowed} onChange={(e) => setTermForm({ ...termForm, first_allowed: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label>Max Uses / Window</label>
                    <div className="row" style={{ gap: 6 }}>
                      <input type="number" min={0} value={termForm.max_uses} onChange={(e) => setTermForm({ ...termForm, max_uses: Number(e.target.value) })} title="Max uses (0 = unlimited unless Phrase Cap)" />
                      <input type="number" min={0} value={termForm.window_ch} onChange={(e) => setTermForm({ ...termForm, window_ch: Number(e.target.value) })} title="Sliding window in chapters" />
                    </div>
                  </div>
                </div>
                <div className="field">
                  <label>Usage Note</label>
                  <input value={termForm.notes} onChange={(e) => setTermForm({ ...termForm, notes: e.target.value })} placeholder="Why this term or cooldown matters for voice consistency" />
                </div>
                <div>
                  <button type="submit" className="btn btn-sm btn-primary" disabled={!canManageRules || busy}>
                    <Plus size={13} /> Save Glossary / Cooldown Rule
                  </button>
                </div>
              </form>
            </DisclosureSection>
          </div>
        </div>
      )}
      </LiquidChamberStage>

      <ChamberFlowFooter
        steps={surfSteps}
        activeId={stage}
        onSelect={setStage}
        statusText={`Saga health ${m.healthScore}% · ${m.chapterCount || 0} chapters indexed`}
      />
    </StudioShell>
  );
}
