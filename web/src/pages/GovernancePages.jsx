import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  Plus, CheckCircle2, AlertTriangle, Download, RefreshCw, Search,
  Trash2, Save, RotateCcw, Undo2, Lock, Feather
} from 'lucide-react';
import { Wrench, PenNib } from '@phosphor-icons/react';
import { api, fmtTime, formatRuleTitle, formatFindingMessage, formatReportSummary } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { GenerativeComposer } from '../components/MotionPrimitives';
import { StatusDot, DisclosureSection } from '../components/DesignSystem';

export function FolioPage() {
  const { pid } = useParams();
  const { notify, refreshMe, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [newCh, setNewCh] = useState({ story_position: 2, title: '', location: '' });
  const [planningSlate, setPlanningSlate] = useState(false);
  const [suggestingCh, setSuggestingCh] = useState(false);
  const [slateVariant, setSlateVariant] = useState(0);

  const load = async () => {
    try {
      const res = await api.get(`/api/p/${pid}/overview`);
      setData(res);
      const nextPos = res.chapters?.length ? Math.max(...res.chapters.map((c) => c.story_position)) + 1 : 1;
      setNewCh((prev) => ({ ...prev, story_position: nextPos }));
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Overview"><div className="card">Loading Overview…</div></StudioShell>;

  const isCurr = data.project.domain === 'curriculum';
  const totalWords = (data.chapters || []).reduce((s, c) => s + (c.words || 0), 0);

  return (
    <StudioShell breadcrumb="Overview">
      <div className="page-head">
        <div>
          <div className="eyebrow">{isCurr ? 'Course overview' : 'Chapter management'} · Role: {data.role}</div>
          <h1>{data.project.title}</h1>
          <p>{data.project.subtitle || 'Manage chapters, organize your outline, and track word counts across your project.'}</p>
        </div>
        <div className="actions">
          {isCurr ? (
            <Link to={`/p/${pid}/syllabus`} className="btn btn-primary">Course Plan →</Link>
          ) : (
            <Link to={`/p/${pid}/manuscript`} className="btn btn-primary"><PenNib size={13} /> Open Editor</Link>
          )}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">{isCurr ? 'Project Type' : 'Total Words'}</div>
          <div className="kpi-value">{isCurr ? 'Course' : totalWords.toLocaleString()}</div>
          <div className="kpi-sub">{isCurr ? 'Lessons & quizzes' : `${data.chapters.length} chapter(s)`}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Saved Version</div>
          <div className="kpi-value">v{data.project.canonical_revision}</div>
          <div className="kpi-sub"><Link to={`/p/${pid}/events`} style={{ textDecoration: 'underline' }}>Change History →</Link></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Characters &amp; Rules</div>
          <div className="kpi-value">{data.entityCount}</div>
          <div className="kpi-sub">{data.factCount} facts · {data.ruleCount} active rules</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Ready to Approve</div>
          <div className="kpi-value">{data.openChangesets.length}</div>
          <div className="kpi-sub"><Link to={`/p/${pid}/doubt`} style={{ textDecoration: 'underline' }}>Story Check →</Link></div>
        </div>
      </div>

      {isCurr ? (
        <div className="card row" style={{ flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ margin: '0 0 4px', fontFamily: 'var(--serif)' }}>Curriculum Authoring Suite</h3>
            <p className="mini" style={{ margin: 0 }}>Manage cycle-checked prerequisite lesson graphs, author lessons with AI outlines, and verify safe arithmetic assessments.</p>
          </div>
          <div className="actions">
            <Link to={`/p/${pid}/syllabus`} className="btn btn-primary">Syllabus Map</Link>
            <Link to={`/p/${pid}/lesson`} className="btn">Lesson Studio</Link>
            <Link to={`/p/${pid}/assessment`} className="btn">Assessments</Link>
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          <GenerativeComposer
            eyebrow="AI Chapter Planner"
            title="Plan next 3 chapters"
            subtitle="Suggests the next 3 chapter titles, locations, and word goals based on your story so far."
            placeholder="e.g. trial at the outer sect escalates into a secret realm expedition…"
            actionLabel="Add 3 Chapters"
            busy={planningSlate}
            presets={[
              ['Investigation → Confrontation → Reveal', 'mystery investigation leading to confrontation & reveal'],
              ['Journey → Trial → Breakthrough', 'dangerous crossing, hard trial & costly breakthrough'],
              ['Bargain → Betrayal → Siege', 'tense alliance, betrayal & defensive stand']
            ]}
            onGenerate={async (seedText, fast) => {
              setPlanningSlate(true);
              try {
                const ideated = await api.post(`/api/p/${pid}/ai/ideate`, {
                  scope: 'chapter_slate',
                  seed: seedText,
                  variant: slateVariant,
                  context: { fast }
                });
                setSlateVariant((v) => v + 1);
                const list = ideated.fields?.chapters || [];
                if (!list.length) throw new Error('No chapter slate returned.');
                const saved = await api.post(`/api/p/${pid}/chapters/batch`, { chapters: list });
                refreshMe(pid);
                notify(`Planned and added ${saved.chapters?.length || list.length} sequential chapters.`, {
                  undoId: saved.undoId,
                  onUndo: load
                });
                load();
              } catch (err) {
                notify(err.message, { type: 'error' });
              } finally {
                setPlanningSlate(false);
              }
            }}
          />

          <div className="split-grid">
          <div className="card stack" style={{ gap: 10 }}>
            <div className="row">
              <div className="eyebrow" style={{ margin: 0 }}>CHAPTER FOLIOS ({data.chapters.length})</div>
              <Link to={`/p/${pid}/context`} className="mini" style={{ textDecoration: 'underline' }}>Inspect AI Context Packet →</Link>
            </div>
            {(data.chapters || []).map((ch) => (
              <div key={ch.id} className="row" style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--well)', boxShadow: 'var(--neu-inset-sm)' }}>
                <div>
                  <Link to={`/p/${pid}/manuscript?chapter=${ch.id}`} style={{ fontWeight: 700, fontSize: 15, fontFamily: 'var(--serif)' }}>
                    Ch {ch.story_position} · {ch.title}
                  </Link>
                  <div className="mini">Draft v{ch.latest_version || 1} · {ch.words.toLocaleString()} words · {ch.beat_count || 0} beats{ch.location ? ` · ${ch.location}` : ''}</div>
                </div>
                <div className="actions">
                  <StatusDot tone={ch.status === 'committed' ? 'ok' : 'neutral'} label={ch.status === 'committed' ? 'Locked' : 'Draft'} />
                  <Link to={`/p/${pid}/architect?chapter=${ch.id}`} className="btn btn-xs btn-subtle">Outline</Link>
                  <Link to={`/p/${pid}/manuscript?chapter=${ch.id}`} className="btn btn-xs btn-primary">Write →</Link>
                  {['Owner', 'Editor'].includes(data.role) && (
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      title="Clear draft to blank"
                      onClick={async () => {
                        try {
                          const res = await api.post(`/api/p/${pid}/chapters/${ch.id}/reset`, { clear_beats: false });
                          notify(`Cleared Chapter ${ch.story_position} draft.`, { undoId: res.undoId, onUndo: load });
                          load();
                        } catch (err) { notify(err.message, { type: 'error' }); }
                      }}
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                  {['Owner', 'Editor'].includes(data.role) && data.chapters.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      title="Delete chapter"
                      onClick={async () => {
                        try {
                          const res = await api.post(`/api/p/${pid}/chapters/${ch.id}/delete`, {});
                          refreshMe(pid);
                          notify(`Deleted "${res.title}".`, { undoId: res.undoId, onUndo: load });
                          load();
                        } catch (err) { notify(err.message, { type: 'error' }); }
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <aside className="stack">
            <DisclosureSection
              icon={Plus}
              title="Add New Chapter"
              summary={`Next: Chapter ${newCh.story_position}`}
              defaultOpen={false}
              actions={
                <button
                  type="button"
                  className="btn btn-xs btn-subtle"
                  disabled={suggestingCh}
                  onClick={async () => {
                    setSuggestingCh(true);
                    try {
                      const res = await api.post(`/api/p/${pid}/ai/ideate`, { scope: 'chapter', variant: slateVariant, context: { fast: true } });
                      setSlateVariant((v) => v + 1);
                      if (res.fields) {
                        setNewCh((prev) => ({
                          ...prev,
                          title: res.fields.title || prev.title,
                          location: res.fields.location || prev.location
                        }));
                      }
                    } catch (err) {
                      notify(err.message, { type: 'error' });
                    } finally {
                      setSuggestingCh(false);
                    }
                  }}
                >
                  <Feather size={11} /> {suggestingCh ? 'Drafting…' : 'Suggest'}
                </button>
              }
            >
              <form
                className="stack"
                style={{ gap: 10 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await api.post(`/api/p/${pid}/chapters`, newCh);
                    setNewCh({ story_position: newCh.story_position + 1, title: '', location: '' });
                    notify(`Created Chapter ${res.chapter.story_position}.`, { undoId: res.undoId, onUndo: load });
                    refreshMe(pid);
                    load();
                  } catch (err) { notify(err.message, { type: 'error' }); }
                }}
              >
                <div className="field"><label>Chapter #</label><input className="input" type="number" min={1} value={newCh.story_position} onChange={(e) => setNewCh({ ...newCh, story_position: Number(e.target.value) || 1 })} /></div>
                <div className="field"><label>Chapter title</label><input className="input" required value={newCh.title} onChange={(e) => setNewCh({ ...newCh, title: e.target.value })} placeholder="e.g. The Harbor Crossing" /></div>
                <div className="field"><label>Location (optional)</label><input className="input" value={newCh.location} onChange={(e) => setNewCh({ ...newCh, location: e.target.value })} placeholder="e.g. North Pier" /></div>
                <button type="submit" className="btn btn-primary"><Plus size={14} /> Add Chapter</button>
              </form>
            </DisclosureSection>
          </aside>
          </div>
        </div>
      )}
    </StudioShell>
  );
}

export function ReviewPage() {
  const { pid } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify, refreshMe, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [selectedClaims, setSelectedClaims] = useState({});
  const [rationale, setRationale] = useState('');
  const [repairing, setRepairing] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState(null);
  const [auditSummaryDraft, setAuditSummaryDraft] = useState('');
  const [committingMut, setCommittingMut] = useState(false);

  const load = async () => {
    try {
      const rep = searchParams.get('report');
      const res = await api.get(`/api/p/${pid}/doubt${rep ? `?report=${encodeURIComponent(rep)}` : ''}`);
      setData(res);
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(); }, [pid, searchParams.get('report'), undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Review"><div className="card">Loading Review Queue…</div></StudioShell>;

  const rep = data.latestReport;
  const findings = data.findings || [];
  const passCount = findings.filter((f) => f.status === 'PASS').length;
  const passPct = findings.length ? Math.round((passCount / findings.length) * 100) : 100;
  const hasBlockingFail = findings.some((f) => f.status !== 'PASS' && f.severity === 'BLOCKING');

  const stageDraft = async () => {
    if (!rep || !data.chapter) return;
    const proposed = (data.candidateClaims || []).filter((_, i) => selectedClaims[i]);
    try {
      const res = await api.post(`/api/p/${pid}/changesets/stage`, {
        chapter_id: data.chapter.id,
        draft_id: rep.draft_id,
        report_id: rep.id,
        proposed_facts: proposed
      });
      refreshMe(pid);
      notify(`Staged change set ${res.changeSet.id}.`, { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const decide = async (csid, decision) => {
    try {
      const res = await api.post(`/api/p/${pid}/changesets/${csid}/approve`, { decision, rationale });
      refreshMe(pid);
      notify(`Recorded ${decision}.`, { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const unstage = async (csid) => {
    try {
      const res = await api.post(`/api/p/${pid}/changesets/${csid}/unstage`, {});
      refreshMe(pid);
      notify('Withdrew / reverted change set.', { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const csState = data.reportChangeSet?.status || null;
  const stepIndex = !rep ? 0 : csState === 'approved' ? 3 : csState === 'staged' ? 2 : 1;

  return (
    <StudioShell breadcrumb="Story Check">
      <div className="page-head">
        <div>
          <h1>Story Check &amp; Review</h1>
          <p>Review continuity check results, promote new story facts, and approve chapters before locking into canon.</p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            disabled={auditing || !data.chapter}
            onClick={async () => {
              setAuditing(true);
              try {
                const res = await api.post(`/api/p/${pid}/audit/neuro-symbolic`, {
                  chapter_id: data.chapter?.id
                });
                setAuditResult(res.audit);
                setAuditSummaryDraft(res.audit?.chapter_summary || '');
                const autoSel = {};
                (res.audit?.state_mutations || []).forEach((_, idx) => { autoSel[idx] = true; });
                setSelectedClaims(autoSel);
                notify(`Continuity Audit complete · Verdict: ${res.audit?.verdict || 'ALLOW'}`);
                load();
              } catch (err) {
                notify(err.message, { type: 'error' });
              } finally {
                setAuditing(false);
              }
            }}
          >
            <RefreshCw size={13} /> {auditing ? 'Auditing…' : 'Run Continuity & Mutation Audit'}
          </button>
          {(data.reports || []).length > 1 && (
            <select
              className="input"
              style={{ width: 'auto' }}
              value={rep?.id || ''}
              onChange={(e) => setSearchParams({ report: e.target.value })}
            >
              {(data.reports || []).map((r) => (
                <option key={r.id} value={r.id}>v{r.snapshot_revision} · {r.overall_status}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* 4-Step Publishing Flow */}
      <div className="gate-stepper">
        {[
          ['1', 'Checked', stepIndex >= 1],
          ['2', 'Staged for Review', stepIndex >= 2],
          ['3', 'Approved', stepIndex >= 3],
          ['4', 'Locked in Canon', data.chapter?.status === 'committed']
        ].map(([num, lbl, done], i) => (
          <div key={num} className={`gate-step ${done ? 'done' : i === stepIndex ? 'current' : ''}`}>
            <span className="pill">{num}</span>
            <div>
              <strong style={{ fontSize: 13 }}>{lbl}</strong>
              <div className="mini">{done ? 'Done' : 'Waiting'}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="split-grid">
        <div className="stack">
          {auditResult && (
            <div className="card stack" style={{ gap: 12 }}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Evidence-Verified Continuity &amp; T+1 Mutation Audit</div>
                  <strong>Chapter {auditResult.chapter_time} Verdict: {auditResult.verdict}</strong>
                </div>
                <span className={`pill ${auditResult.verdict === 'ALLOW' ? 'pill-sage' : 'pill-walnut'}`}>
                  {auditResult.audit_mode === 'hybrid_neuro_symbolic' ? 'Hybrid Symbolic + Model' : 'Symbolic Kernel'}
                </span>
              </div>

              {(auditResult.violations || []).length > 0 && (
                <div className="stack" style={{ gap: 6 }}>
                  {auditResult.violations.map((v, idx) => (
                    <div key={idx} className="event-plan-card" style={{ background: 'var(--well)' }}>
                      <div className="row">
                        <strong>{v.rule_name || v.rule_id}</strong>
                        <span className={`pill ${v.status === 'INTENTIONAL_VARIANCE' ? 'pill-sage' : v.status === 'HARD_BLOCK' ? 'pill-bronze' : ''}`}>
                          {v.status}
                        </span>
                      </div>
                      <div className="mini" style={{ marginTop: 3 }}>{v.reason}</div>
                      {v.observed_quote && (
                        <div className="mini" style={{ marginTop: 4, fontStyle: 'italic', color: 'var(--ink-soft)' }}>
                          Verbatim quote: “{v.observed_quote}”
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="field">
                <label>Synthesized Chapter {auditResult.chapter_time} Summary (carries into Chapter {auditResult.chapter_time + 1})</label>
                <textarea
                  rows={3}
                  value={auditSummaryDraft}
                  onChange={(e) => setAuditSummaryDraft(e.target.value)}
                  placeholder="Summary of what happened in this chapter for the next chapter's Story Sheet…"
                />
              </div>

              {(auditResult.state_mutations || []).length > 0 && (
                <div className="stack" style={{ gap: 6 }}>
                  <div className="eyebrow" style={{ margin: 0 }}>Extracted State Mutations for Chapter {auditResult.chapter_time + 1}</div>
                  {auditResult.state_mutations.map((m, idx) => (
                    <label key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.75, padding: '6px 8px', borderRadius: 6, background: 'var(--well)' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(selectedClaims[idx])}
                        onChange={(e) => setSelectedClaims({ ...selectedClaims, [idx]: e.target.checked })}
                        style={{ marginTop: 3 }}
                      />
                      <div>
                        <strong>{m.entity}.{m.field}</strong>: {m.old_value ? `${m.old_value} → ` : ''}<strong>{m.new_value}</strong>
                        {m.evidence_quote && <div className="mini" style={{ fontStyle: 'italic' }}>“{m.evidence_quote}”</div>}
                      </div>
                    </label>
                  ))}
                </div>
              )}

              <div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={committingMut}
                  onClick={async () => {
                    setCommittingMut(true);
                    try {
                      const chosen = (auditResult.state_mutations || []).filter((_, i) => selectedClaims[i]);
                      const res = await api.post(`/api/p/${pid}/audit/commit-mutations`, {
                        chapter_id: data.chapter?.id,
                        mutations: chosen,
                        chapter_summary: auditSummaryDraft
                      });
                      refreshMe(pid);
                      notify(`Saved Chapter ${auditResult.chapter_time} summary & promoted ${res.appliedCount} state mutation(s) for Ch ${auditResult.chapter_time + 1}.`, {
                        undoId: res.undoId,
                        onUndo: load
                      });
                    } catch (err) {
                      notify(err.message, { type: 'error' });
                    } finally {
                      setCommittingMut(false);
                    }
                  }}
                >
                  <Save size={13} /> {committingMut ? 'Saving…' : `Save Summary & Promote Mutations for Ch ${auditResult.chapter_time + 1}`}
                </button>
              </div>
            </div>
          )}

          {!rep ? (
            <div className="card"><p className="mini">No story checks run yet. Click "Check Story" in Write first.</p></div>
          ) : (
            <div className="card stack">
              <div className={`verdict-hero ${rep.overall_status !== 'PASS' ? 'flagged' : ''}`}>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <div className="eyebrow" style={{ margin: 0 }}>Story Check Summary</div>
                    <strong style={{ fontFamily: 'var(--serif)', fontSize: 18, display: 'block', marginTop: 2 }}>{formatReportSummary(rep, findings)}</strong>
                  </div>
                  <div className="actions">
                    <span className="pill">{passCount}/{findings.length || 0} passed ({passPct}%)</span>
                    <span className={`pill ${rep.overall_status === 'PASS' ? 'pill-sage' : 'pill-bronze'}`}>{rep.overall_status === 'PASS' ? 'All clear' : 'Needs review'}</span>
                  </div>
                </div>
                {findings.length > 0 && (
                  <div className="gate-meter-bar" aria-label="Rule breakdown">
                    {findings.map((f) => (
                      <div key={f.id} className={`gate-meter-seg ${f.status !== 'PASS' ? 'fail' : ''}`} title={`${formatRuleTitle(f.rule_name)}: ${f.status}`} />
                    ))}
                  </div>
                )}
                {data.reportDraft && (
                  <div className="mini">
                    Checked draft version {data.reportDraft.version}
                  </div>
                )}
              </div>

              {/* Issues always surface first; Passed checks collapse cleanly so there's no wall of green */}
              {findings.some((f) => f.status !== 'PASS') && (
                <div>
                  {findings.filter((f) => f.status !== 'PASS').map((f) => (
                    <div key={f.id} className="wb-check-row">
                      <AlertTriangle size={16} style={{ color: 'var(--bronze)', marginTop: 2, flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <div className="row">
                          <strong>{formatRuleTitle(f.rule_name)}</strong>
                          <StatusDot tone="warn" label="Needs attention" />
                        </div>
                        <div className="mini" style={{ marginTop: 3 }}>{formatFindingMessage(f)}</div>
                        {f.excerpt && <div className="mini" style={{ marginTop: 3, fontStyle: 'italic' }}>“{f.excerpt}”</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {passCount > 0 && (
                <DisclosureSection
                  variant="subtle"
                  title={`Passed Rules (${passCount})`}
                  summary="Click to inspect individual rule verifications"
                  defaultOpen={false}
                >
                  <div>
                    {findings.filter((f) => f.status === 'PASS').map((f) => (
                      <div key={f.id} className="wb-check-row">
                        <CheckCircle2 size={15} style={{ color: 'var(--sage)', marginTop: 2, flexShrink: 0 }} />
                        <div style={{ flex: 1 }}>
                          <div className="row">
                            <strong>{formatRuleTitle(f.rule_name)}</strong>
                            <StatusDot tone="ok" label="Passed" />
                          </div>
                          <div className="mini" style={{ marginTop: 2 }}>{formatFindingMessage(f)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </DisclosureSection>
              )}

              {(data.candidateClaims || []).length > 0 && (
                <div className="card card-tight" style={{ background: 'var(--well)' }}>
                  <div className="eyebrow">EXTRACTED WORLD CLAIMS TO PROMOTE ON COMMIT</div>
                  {data.candidateClaims.map((c, idx) => (
                    <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 13 }}>
                      <input type="checkbox" checked={Boolean(selectedClaims[idx])} onChange={(e) => setSelectedClaims({ ...selectedClaims, [idx]: e.target.checked })} />
                      <strong>{c.subject_name}.{c.predicate} = {c.object_value}</strong>
                    </label>
                  ))}
                </div>
              )}

              <div className="actions">
                <button type="button" className="btn btn-primary" onClick={stageDraft} disabled={Boolean(csState)}>
                  {csState ? `Already ${csState}` : 'Stage Draft for Approval'}
                </button>
                {rep.overall_status !== 'PASS' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={repairing}
                    onClick={async () => {
                      setRepairing(true);
                      try {
                        const res = await api.post(`/api/p/${pid}/manuscript/ai-repair`, { chapter_id: rep.chapter_id });
                        refreshMe(pid);
                        if (res.report?.id) setSearchParams({ report: res.report.id });
                        notify('Fixed story check issues and re-verified draft.', {
                          undoId: res.undoId,
                          onUndo: load
                        });
                        load();
                      } catch (err) {
                        notify(err.message, { type: 'error' });
                      } finally {
                        setRepairing(false);
                      }
                    }}
                  >
                    <Wrench size={14} />
                    {repairing ? 'Fixing Issues…' : 'Fix Issues with AI'}
                  </button>
                )}
                <Link to={`/p/${pid}/manuscript?chapter=${rep.chapter_id}`} className="btn">Revise in Write Studio</Link>
              </div>
              {hasBlockingFail && (
                <div className="mini" style={{ color: 'var(--bronze)' }}>
                  Strict rule failures must be fixed before this chapter can be approved for canon.
                </div>
              )}
            </div>
          )}
        </div>

        <aside className="card stack" style={{ gap: 12 }}>
          <div className="eyebrow" style={{ margin: 0 }}>APPROVAL QUEUE ({(data.changeSets || []).length})</div>
          {(data.changeSets || []).length === 0 ? (
            <p className="mini">No staged or approved change sets waiting.</p>
          ) : (data.changeSets || []).map((cs) => (
            <div key={cs.id} className="card card-tight stack" style={{ gap: 8, background: 'var(--well)' }}>
              <div className="row">
                <strong>{cs.kind === 'amendment' ? 'Canon Amendment' : 'Chapter ChangeSet'}</strong>
                <span className={`pill ${cs.status === 'approved' ? 'pill-sage' : 'pill-walnut'}`}>{cs.status}</span>
              </div>
              <div className="mini" style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{cs.id} · Base Rev {cs.base_revision}</div>
              <div className="mini">{fmtTime(cs.created_at)}</div>
              {cs.status === 'staged' ? (
                <>
                  <input className="input" placeholder="Approval rationale (optional)" value={rationale} onChange={(e) => setRationale(e.target.value)} />
                  <div className="actions">
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => decide(cs.id, 'APPROVED')}><CheckCircle2 size={13} /> Approve</button>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => decide(cs.id, 'REJECTED')}><AlertTriangle size={13} /> Reject</button>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => unstage(cs.id)}><Undo2 size={12} /> Withdraw</button>
                  </div>
                </>
              ) : (
                <div className="actions">
                  <Link to={`/p/${pid}/commit`} className="btn btn-sm btn-primary"><Lock size={13} /> Lock into Canon →</Link>
                  <button type="button" className="btn btn-xs btn-ghost" onClick={() => unstage(cs.id)}>Revert to Staged</button>
                </div>
              )}
            </div>
          ))}
        </aside>
      </div>
    </StudioShell>
  );
}

export function CanonExportPage() {
  const { pid } = useParams();
  const { notify, refreshMe, undoEpoch } = useStudio();
  const [data, setData] = useState(null);

  const load = async () => {
    try { setData(await api.get(`/api/p/${pid}/commit`)); } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Canon & Lock"><div className="card">Loading Canon…</div></StudioShell>;

  const commitSet = async (cs, autoSync = true) => {
    try {
      const res = await api.post(`/api/p/${pid}/commits`, {
        change_set_id: cs.id,
        expected_revision: data.project.canonical_revision,
        idempotency_key: data.idempotencyKey,
        auto_sync: autoSync
      });
      notify(
        autoSync
          ? `Locked Canonical Revision ${res.commit.revision} & synced FTS5 projections.`
          : `Committed Revision ${res.commit.revision} (outbox queued).`
      );
      await refreshMe(pid);
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const reconcile = async () => {
    try {
      const res = await api.post(`/api/p/${pid}/projections/reconcile`, {});
      notify(`Synced ${res.delivered} outbox event(s) to Revision ${res.head_revision}.`);
      await refreshMe(pid);
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  return (
    <StudioShell breadcrumb="Lock Canon">
      <div className="page-head">
        <div>
          <h1>Lock Official Canon</h1>
          <p>Save approved chapters into your official story history and update search (Version {data.project.canonical_revision + 1}).</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={reconcile}><RefreshCw size={14} /> Update Search &amp; Timeline</button>
        </div>
      </div>

      <div className="kpi-grid">
        {(data.projections || []).map((pr) => (
          <div key={pr.destination} className="kpi-card">
            <div className="kpi-label">{pr.destination.replace('_', ' ')}</div>
            <div className="kpi-value">Rev {pr.applied_revision}</div>
            <div className="kpi-sub">{pr.lag === 0 ? 'Caught up with Canon' : `${pr.lag} rev(s) behind head`}</div>
          </div>
        ))}
      </div>

      <div className="split-grid">
        <div className="stack">
          <div className="card stack">
            <div className="eyebrow" style={{ margin: 0 }}>APPROVED &amp; READY TO COMMIT ({data.approvedSets.length})</div>
            {data.approvedSets.length === 0 ? (
              <p className="mini">No approved change sets pending commit. Approve a staged draft in Review first.</p>
            ) : data.approvedSets.map((cs) => (
              <div key={cs.id} className="row" style={{ padding: 14, borderRadius: 13, background: 'var(--well)', flexWrap: 'wrap' }}>
                <div>
                  <strong>{cs.id}</strong>
                  <div className="mini">Base Rev {cs.base_revision} → Target Rev {data.project.canonical_revision + 1} · {cs.kind}</div>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn-primary" onClick={() => commitSet(cs, true)}>
                    <Lock size={13} /> Lock Rev {data.project.canonical_revision + 1} &amp; Sync
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => commitSet(cs, false)} title="Commit without flushing outbox">
                    Commit Only
                  </button>
                </div>
              </div>
            ))}
          </div>

          <DisclosureSection
            title="Canon Commit History"
            summary={`${(data.recentCommits || []).length} locked version(s)`}
            defaultOpen={(data.approvedSets || []).length === 0}
          >
            <table className="data-table">
              <thead><tr><th>Rev</th><th>Summary</th><th>Timestamp</th></tr></thead>
              <tbody>
                {(data.recentCommits || []).map((c) => (
                  <tr key={c.id}><td><strong>Rev {c.revision}</strong></td><td>{c.summary}</td><td className="mini">{fmtTime(c.recorded_at)}</td></tr>
                ))}
              </tbody>
            </table>
          </DisclosureSection>
        </div>

        <aside className="card stack" style={{ gap: 10 }}>
          <div className="eyebrow" style={{ margin: 0 }}>CANONICAL AUTHORITY GUARANTEES</div>
          <div style={{ padding: '10px 12px', borderRadius: 11, background: 'var(--well)' }}>
            <strong style={{ fontSize: 12.5 }}>Idempotent &amp; Atomic (I4 · I6)</strong>
            <div className="mini" style={{ marginTop: 3 }}>
              Key <code>{data.idempotencyKey?.slice(0, 14)}…</code> binds Revision {data.project.canonical_revision + 1}, domain events, fact reducer updates, and FTS5 outbox in one transaction.
            </div>
          </div>
          <div style={{ padding: '10px 12px', borderRadius: 11, background: 'var(--well)' }}>
            <strong style={{ fontSize: 12.5 }}>Chapter Status Summary</strong>
            <div className="mini" style={{ marginTop: 3 }}>
              {(data.chapters || []).filter((c) => c.status === 'committed').length} / {(data.chapters || []).length} chapter(s) canon-locked.
            </div>
          </div>
          <Link to={`/p/${pid}/publish`} className="btn btn-primary"><Download size={14} /> Open Release &amp; Exports →</Link>
          <Link to={`/p/${pid}/events`} className="btn">Inspect Event Ledger &amp; Replay →</Link>
        </aside>
      </div>
    </StudioShell>
  );
}

export function SearchArcsPage() {
  const { pid } = useParams();
  const { notify, undoEpoch } = useStudio();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [arcs, setArcs] = useState([]);
  const [newArc, setNewArc] = useState({ title: '', introduced_at: 1, payoff_unlock_at: 5, forbidden_terms: '' });
  const [suggestingArc, setSuggestingArc] = useState(false);
  const [arcVariant, setArcVariant] = useState(0);

  const load = async (query = q) => {
    try {
      const [sRes, aRes] = await Promise.all([
        api.get(`/api/p/${pid}/retrieval?q=${encodeURIComponent(query)}`),
        api.get(`/api/p/${pid}/arcs`)
      ]);
      setResults(sRes.results || []);
      setArcs(aRes.arcs || []);
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(''); }, [pid, undoEpoch]);

  return (
    <StudioShell breadcrumb="Subplots & Search">
      <div className="page-head">
        <div>
          <h1>Subplots &amp; Search</h1>
          <p>Search across chapters and notes, and schedule long-running mysteries so twists aren't spoiled too early.</p>
        </div>
      </div>

      <div className="split-grid">
        <div className="card stack">
          <div className="eyebrow" style={{ margin: 0 }}>FTS5 FULL-TEXT SEARCH</div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); load(q); }}>
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search committed prose & sources…" />
            <button type="submit" className="btn btn-primary"><Search size={14} /> Search</button>
          </form>
          {results.length === 0 ? (
            <p className="mini">No indexed results yet. Commit chapters or add sources to populate FTS5.</p>
          ) : results.map((r, i) => (
            <div key={`${r.doc_id}-${i}`} style={{ padding: 11, borderRadius: 11, background: 'var(--well)' }}>
              <div className="row">
                <strong>{r.title}</strong>
                <span className="pill">{r.doc_type} · Rev {r.recorded_revision}</span>
              </div>
              <div className="mini" style={{ marginTop: 4 }}>{r.snippet}</div>
            </div>
          ))}
        </div>

        <aside className="card stack">
          <div className="eyebrow" style={{ margin: 0 }}>Subplot &amp; Twist Locks</div>
          <GenerativeComposer
            compact
            eyebrow="AI Subplot Helper"
            title="Plan a multi-chapter mystery or twist"
            placeholder="e.g. secret identity revealed in Chapter 6, traitor at North Pier…"
            actionLabel="Draft Subplot"
            busy={suggestingArc}
            presets={[
              ['Slow-Burn Mystery', 'buried conspiracy clue & premature reveal guard'],
              ['Hidden Lineage', 'sealed bloodline or true identity payoff'],
              ['Double Agent Turn', 'ally mole reveal gated until Act II']
            ]}
            onGenerate={async (seedText, fast) => {
              setSuggestingArc(true);
              const prev = { ...newArc };
              try {
                const res = await api.post(`/api/p/${pid}/ai/ideate`, {
                  scope: 'arc',
                  seed: seedText,
                  variant: arcVariant,
                  context: { fast }
                });
                setArcVariant((v) => v + 1);
                if (res.fields) {
                  setNewArc({
                    title: res.fields.title || newArc.title,
                    introduced_at: Number(res.fields.introduced_at) || 1,
                    payoff_unlock_at: Number(res.fields.payoff_unlock_at) || 5,
                    forbidden_terms: res.fields.forbidden_terms || ''
                  });
                  notify('Drafted payoff-gated story arc specification.', { onUndo: () => setNewArc(prev) });
                }
              } catch (err) {
                notify(err.message, { type: 'error' });
              } finally {
                setSuggestingArc(false);
              }
            }}
          />
          {arcs.map((a) => (
            <div key={a.id} className="row" style={{ padding: 10, borderRadius: 10, background: 'var(--well)' }}>
              <div>
                <strong>{a.title}</strong>
                <div className="mini">Ch {a.introduced_at} → Unlocks Ch {a.payoff_unlock_at}{a.forbidden_terms ? ` · Avoid: ${a.forbidden_terms}` : ''}</div>
              </div>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={async () => {
                  const res = await api.post(`/api/p/${pid}/arcs/${a.id}/delete`, {});
                  notify('Removed story arc.', { undoId: res.undoId, onUndo: () => load() });
                  load();
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <DisclosureSection
            variant="flat"
            icon={Plus}
            title="Add Subplot or Twist Lock"
            summary="Schedule when a secret or mystery unlocks"
            defaultOpen={arcs.length === 0}
          >
            <form
              className="stack"
              style={{ gap: 8 }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await api.post(`/api/p/${pid}/arcs`, newArc);
                  setNewArc({ title: '', introduced_at: 1, payoff_unlock_at: 5, forbidden_terms: '' });
                  notify(`Added arc "${res.arc.title}"`, { undoId: res.undoId, onUndo: () => load() });
                  load();
                } catch (err) { notify(err.message, { type: 'error' }); }
              }}
            >
              <input className="input" required placeholder="Subplot or mystery title" value={newArc.title} onChange={(e) => setNewArc({ ...newArc, title: e.target.value })} />
              <div className="grid-2">
                <input className="input" type="number" min={1} value={newArc.introduced_at} onChange={(e) => setNewArc({ ...newArc, introduced_at: Number(e.target.value) || 1 })} placeholder="Starts Ch" />
                <input className="input" type="number" min={2} value={newArc.payoff_unlock_at} onChange={(e) => setNewArc({ ...newArc, payoff_unlock_at: Number(e.target.value) || 5 })} placeholder="Unlocks Ch" />
              </div>
              <input className="input" placeholder="Avoid early words (comma-separated)" value={newArc.forbidden_terms} onChange={(e) => setNewArc({ ...newArc, forbidden_terms: e.target.value })} />
              <button type="submit" className="btn btn-primary btn-sm"><Plus size={13} /> Add Subplot</button>
            </form>
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}

export function SettingsPage() {
  const { pid } = useParams();
  const navigate = useNavigate();
  const { notify, refreshMe, setAiModalOpen, undoEpoch } = useStudio();
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [genre, setGenre] = useState('');
  const [unitLabel, setUnitLabel] = useState('Chapter');
  const [indexLabel, setIndexLabel] = useState('Reference Index');
  const [categoriesText, setCategoriesText] = useState('');
  const [domain, setDomain] = useState('narrative');
  const [budgetDollars, setBudgetDollars] = useState(12);
  const [keepWorld, setKeepWorld] = useState(true);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    api.get(`/api/p/${pid}/overview`).then((res) => {
      setTitle(res.project.title || '');
      setSubtitle(res.project.subtitle || '');
      setDomain(res.project.domain || 'narrative');
      setBudgetDollars((res.project.budget_limit_micros || 12000000) / 1e6);
      const bp = res.blueprint || {};
      setGenre(bp.genre || '');
      setUnitLabel(bp.unit_label || 'Chapter');
      setIndexLabel(bp.index_label || 'Reference Index');
      let cats = [];
      try {
        cats = Array.isArray(bp.custom_categories) ? bp.custom_categories : JSON.parse(bp.custom_categories_json || '[]');
      } catch { cats = []; }
      setCategoriesText(Array.isArray(cats) ? cats.join(', ') : '');
    }).catch(() => { });
  }, [pid, undoEpoch]);

  return (
    <StudioShell docMode breadcrumb="Settings">
      <div className="page-head">
        <div>
          <h1>Project Settings</h1>
          <p>Rename your project, customize section and index labels for any book format, or manage project lifecycle.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setAiModalOpen(true)}>Configure AI Model…</button>
      </div>

      <div className="split-grid">
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const custom_categories = categoriesText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              await api.post(`/api/p/${pid}/settings`, {
                title,
                subtitle,
                genre,
                unit_label: unitLabel.trim() || 'Chapter',
                index_label: indexLabel.trim() || 'Reference Index',
                custom_categories,
                budgetDollars
              });
              await refreshMe(pid);
              notify('Saved project settings and naming.');
            } catch (err) { notify(err.message, { type: 'error' }); }
          }}
        >
          <div className="grid-2">
            <div className="field">
              <label>Project Title</label>
              <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label>Subtitle / Volume Note</label>
              <input className="input" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} placeholder="Optional subtitle" />
            </div>
          </div>

          <div className="grid-3">
            <div className="field">
              <label>Genre / Subject</label>
              <input className="input" value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="e.g. Literary Novel, History, Essays" />
            </div>
            <div className="field">
              <label>Section Unit Label</label>
              <input className="input" value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="Chapter, Essay, Part, Case…" />
            </div>
            <div className="field">
              <label>Reference Index Name</label>
              <input className="input" value={indexLabel} onChange={(e) => setIndexLabel(e.target.value)} placeholder="Reference Index, Cast & Notes…" />
            </div>
          </div>

          <div className="field">
            <label>Custom Entry Categories (comma-separated)</label>
            <input
              className="input"
              value={categoriesText}
              onChange={(e) => setCategoriesText(e.target.value)}
              placeholder="e.g. Character, Location, Concept, Source, Case Study, Object"
            />
            <div className="mini" style={{ marginTop: 4 }}>
              Define any categories that fit your book. You can also create or rename categories anytime inside {indexLabel || 'Reference Index'}.
            </div>
          </div>

          <div className="field" style={{ maxWidth: 220 }}>
            <label>AI Budget Ceiling (USD)</label>
            <input className="input" type="number" min={1} step={0.5} value={budgetDollars} onChange={(e) => setBudgetDollars(Number(e.target.value) || 12)} />
          </div>
          <div><button type="submit" className="btn btn-primary"><Save size={14} /> Save Settings</button></div>
        </form>

        <aside className="stack">
          <DisclosureSection
            title="Reset or Delete Project"
            summary={`Start fresh at ${unitLabel || 'Chapter'} 1 or delete this project`}
            defaultOpen={false}
          >
            <select className="input" value={keepWorld ? '1' : '0'} onChange={(e) => setKeepWorld(e.target.value === '1')}>
              <option value="1">Keep Structure, {indexLabel || 'Reference Index'} &amp; Rules (Recommended)</option>
              <option value="0">Wipe Everything to Blank Slate</option>
            </select>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={async () => {
                await api.post(`/api/p/${pid}/restart`, { keep_world: keepWorld });
                await refreshMe(pid);
                notify(`Reset project to ${unitLabel || 'Chapter'} 1.`);
                navigate(domain === 'curriculum' ? `/p/${pid}/syllabus` : `/p/${pid}/manuscript`);
              }}
            >
              <RotateCcw size={14} /> Reset Project
            </button>
            <hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={confirmDel} onChange={(e) => setConfirmDel(e.target.checked)} />
              Confirm deletion of <strong>{title}</strong>
            </label>
            <button
              type="button"
              className="btn btn-danger"
              disabled={!confirmDel}
              onClick={async () => {
                const res = await api.post(`/api/p/${pid}/delete`, { confirm_delete: '1' });
                await refreshMe();
                notify(`Deleted "${res.title}".`);
                navigate('/');
              }}
            >
              <Trash2 size={14} /> Delete Project
            </button>
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}
