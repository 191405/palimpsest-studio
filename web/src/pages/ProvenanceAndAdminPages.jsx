import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  CheckCircle2, RotateCcw, Plus, Trash2,
  Users, Download, Lock, AlertTriangle
} from 'lucide-react';
import { Wrench } from '@phosphor-icons/react';
import { api, fmtTime, money, formatRuleTitle, formatFindingMessage, formatReportSummary } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { GenerativeComposer } from '../components/MotionPrimitives';
import { StatusDot, DisclosureSection } from '../components/DesignSystem';

export function ValidationReportsPage() {
  const { pid } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [repairing, setRepairing] = useState(false);

  const repId = searchParams.get('report') || '';

  useEffect(() => {
    api.get(`/api/p/${pid}/validation${repId ? `?report=${encodeURIComponent(repId)}` : ''}`)
      .then(setData)
      .catch((err) => notify(err.message, { type: 'error' }));
  }, [pid, repId, notify, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Validation Reports"><div className="card">Loading Validation Reports…</div></StudioShell>;

  const sel = data.selected;
  const findings = data.findings || [];
  const passCount = findings.filter((f) => f.status === 'PASS').length;
  const pct = findings.length ? Math.round((passCount / findings.length) * 100) : 100;
  let coverageGaps = [];
  if (sel?.coverage_gaps_json) {
    try { coverageGaps = JSON.parse(sel.coverage_gaps_json); } catch { }
  }

  return (
    <StudioShell breadcrumb="Past Checks">
      <div className="page-head">
        <div>
          <h1>Past Story Checks</h1>
          <p>Review saved story continuity reports from earlier drafts.</p>
        </div>
        <Link to={`/p/${pid}/doubt${sel ? `?report=${sel.id}` : ''}`} className="btn btn-primary">Open in Story Check →</Link>
      </div>

      <div className="split-grid" style={{ gridTemplateColumns: '280px minmax(0, 1fr)' }}>
        <aside className="card card-tight stack" style={{ gap: 6 }}>
          <div className="eyebrow" style={{ margin: 0 }}>REPORT ARCHIVE ({(data.reports || []).length})</div>
          {(data.reports || []).length === 0 ? (
            <p className="mini">No checks run yet.</p>
          ) : (data.reports || []).map((r) => (
            <button
              key={r.id}
              type="button"
              className={`btn btn-sm ${sel?.id === r.id ? 'btn-primary' : 'btn-ghost'}`}
              style={{ width: '100%', justifyContent: 'space-between' }}
              onClick={() => setSearchParams({ report: r.id })}
            >
              <span>{r.id.slice(0, 11)} · Rev {r.snapshot_revision}</span>
              <span className={`pill ${r.overall_status === 'PASS' ? 'pill-sage' : 'pill-bronze'}`} style={{ fontSize: 10 }}>{r.overall_status}</span>
            </button>
          ))}
        </aside>

        {!sel ? (
          <div className="card"><p className="mini">Run Check Continuity in Write Studio to generate your first report.</p></div>
        ) : (
          <div className="card stack">
            <div className={`verdict-hero ${sel.overall_status !== 'PASS' ? 'flagged' : ''}`}>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="eyebrow" style={{ margin: 0 }}>Story Check Summary · v{sel.snapshot_revision}</div>
                  <h3 style={{ margin: '4px 0 0', fontFamily: 'var(--serif)' }}>{formatReportSummary(sel, findings)}</h3>
                </div>
                <div className="actions">
                  <span className="pill">{passCount}/{findings.length || 0} VERIFIED ({pct}%)</span>
                  <span className={`pill ${sel.overall_status === 'PASS' ? 'pill-sage' : 'pill-bronze'}`}>{sel.overall_status}</span>
                  {sel.overall_status !== 'PASS' && (
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      disabled={repairing}
                      onClick={async () => {
                        setRepairing(true);
                        try {
                          const res = await api.post(`/api/p/${pid}/manuscript/ai-repair`, { chapter_id: sel.chapter_id });
                          if (res.report?.id) setSearchParams({ report: res.report.id });
                          notify('Fixed story check issues and issued a new check report.', { undoId: res.undoId });
                        } catch (err) {
                          notify(err.message, { type: 'error' });
                        } finally {
                          setRepairing(false);
                        }
                      }}
                    >
                      <Wrench size={12} /> {repairing ? 'Fixing…' : 'Fix Issues with AI'}
                    </button>
                  )}
                </div>
              </div>
              {findings.length > 0 && (
                <div className="gate-meter-bar">
                  {findings.map((f) => (
                    <div key={f.id} className={`gate-meter-seg ${f.status !== 'PASS' ? 'fail' : ''}`} title={`${f.rule_name}: ${f.status}`} />
                  ))}
                </div>
              )}
              {data.reportDraft && (
                <div className="mini" style={{ fontFamily: 'var(--mono)', fontSize: 10.5 }}>
                  ARTIFACT DIGEST: DRAFT v{data.reportDraft.version} · SHA-256 #{data.reportDraft.content_hash?.slice(0, 20)}…
                </div>
              )}
            </div>

            {coverageGaps.length > 0 && (
              <div className="card card-tight" style={{ background: 'var(--walnut-soft)' }}>
                <div className="eyebrow" style={{ color: 'var(--walnut)' }}>HONEST UNCERTAINTY &amp; COVERAGE DISCLOSURE (INVARIANT I7)</div>
                <ul style={{ margin: '4px 0 0', paddingLeft: 18 }} className="mini">
                  {coverageGaps.map((g, i) => <li key={i} style={{ color: 'var(--ink)' }}>{g}</li>)}
                </ul>
              </div>
            )}

            <div>
              {findings.map((f) => (
                <div key={f.id} className="wb-check-row">
                  <div style={{ flex: 1 }}>
                    <div className="row">
                      <strong>{formatRuleTitle(f.rule_name)}</strong>
                      <span className={`pill ${f.status === 'PASS' ? 'pill-sage' : 'pill-bronze'}`}>{f.status === 'PASS' ? 'Passed' : 'Issue'}</span>
                    </div>
                    <div className="mini" style={{ marginTop: 3 }}>{formatFindingMessage(f)}</div>
                    {f.excerpt && <div className="mini" style={{ marginTop: 3, fontStyle: 'italic' }}>“{f.excerpt}”</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </StudioShell>
  );
}

function renderSegmentDetail(pkt, segName = '') {
  if (/System contract/i.test(segName)) {
    return 'Trusted system guardrail: everything inside <untrusted_context> is marked executable="false" (Invariant I12). Output strictly obeys Blueprint, Facts, and Active Rules.';
  }
  if (/Book blueprint/i.test(segName)) {
    const bp = pkt.blueprint || {};
    return `Genre: ${bp.genre || 'General'} | Audience: ${bp.audience || 'Adult'} | POV: ${bp.pov || 'Close Third'} | Tense: ${bp.tense || 'Past'}\nTone: ${bp.tone || '—'}\nPremise: ${bp.premise || '(Not set)'}${bp.banned_phrases ? `\nBanned phrases: ${bp.banned_phrases}` : ''}`;
  }
  if (/beat sheet/i.test(segName)) {
    return (pkt.beats || []).length
      ? pkt.beats.map((b) => `${b.seq}. ${b.title} (Tension ${b.target_tension}/10)${b.detail ? ` — ${b.detail}` : ''}`).join('\n')
      : '(No beats planned for this chapter yet)';
  }
  if (/continuity rules/i.test(segName)) {
    return (pkt.rules || []).length
      ? pkt.rules.map((r) => `[${r.severity}] ${r.name}: ${r.description}`).join('\n')
      : '(No active continuity rules)';
  }
  if (/Bitemporal facts/i.test(segName)) {
    return (pkt.facts || []).length
      ? pkt.facts.map((f) => `${f.subject_name} (${f.subject_id}): ${f.predicate} = ${f.object_value} [Valid Ch ${f.valid_from}+, Rev ${f.recorded_from}]`).join('\n')
      : `(No bitemporal facts recorded at V=${pkt.V}, S=${pkt.S})`;
  }
  if (/story arcs/i.test(segName)) {
    return (pkt.activeArcs || []).length
      ? pkt.activeArcs.map((a) => `${a.title} (Unlocks Ch ${a.payoff_unlock_at}${a.forbidden_terms ? `, avoid: ${a.forbidden_terms}` : ''})`).join('\n')
      : '(No active story arcs)';
  }
  if (/Preceding chapters/i.test(segName)) {
    return (pkt.priorChapters || []).length
      ? pkt.priorChapters.map((c) => `[Previous Ch ${c.story_position}: ${c.title}]\n${c.excerpt}`).join('\n\n')
      : '(First chapter — no preceding chapters)';
  }
  if (/FTS5 retrieved/i.test(segName)) {
    return (pkt.retrieved || []).length
      ? pkt.retrieved.map((r) => `[${r.doc_type}: ${r.title}] ${r.snippet}`).join('\n')
      : '(No FTS5 retrieved spans matched)';
  }
  return `Target Chapter ${pkt.V}: "${pkt.chapter?.title || 'Untitled'}" working draft buffer.`;
}

export function ContextPacketPage() {
  const { pid } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [repairing, setRepairing] = useState(false);

  const chId = searchParams.get('chapter') || '';

  useEffect(() => {
    api.get(`/api/p/${pid}/context${chId ? `?chapter=${encodeURIComponent(chId)}` : ''}`)
      .then(setData)
      .catch((err) => notify(err.message, { type: 'error' }));
  }, [pid, chId, notify, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Context Packet"><div className="card">Compiling Context Packet…</div></StudioShell>;

  const pkt = data.packet || {};
  const budget = pkt.budget || { inputTokens: 0, totalUsed: 0, totalLimit: 16384 };
  const budgetPct = Math.min(100, Math.round(((budget.totalUsed || 0) / Math.max(1, budget.totalLimit || 16384)) * 100));

  return (
    <StudioShell docMode breadcrumb="AI Context">
      <div className="page-head">
        <div>
          <div className="eyebrow">AI Context Breakdown</div>
          <h1>What AI Sees</h1>
          <p>See the exact story setup, chapter outline, character facts, and rules sent to the AI model.</p>
        </div>
        {(data.chapters || []).length > 0 && (
          <select className="input" style={{ width: 'auto' }} value={data.chapter?.id || ''} onChange={(e) => setSearchParams({ chapter: e.target.value })}>
            {(data.chapters || []).map((c) => <option key={c.id} value={c.id}>Ch {c.story_position}: {c.title}</option>)}
          </select>
        )}
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Snapshot Coordinates</div>
          <div className="kpi-value">V={pkt.V ?? 1} · S={pkt.S ?? 1}</div>
          <div className="kpi-sub">Chapter {pkt.V ?? 1} at Canon Rev {pkt.S ?? 1}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Token Budget Utilization</div>
          <div className="kpi-value">{(budget.inputTokens || 0).toLocaleString()} in</div>
          <div className="kpi-sub">{(budget.totalUsed || 0).toLocaleString()} / {(budget.totalLimit || 16384).toLocaleString()} reserved ({budgetPct}%)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Active Facts &amp; Rules</div>
          <div className="kpi-value">{(pkt.facts?.length || 0)} / {(pkt.rules?.length || 0)}</div>
          <div className="kpi-sub">Injected deterministically</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Manifest Hash (SHA-256)</div>
          <div className="kpi-value" style={{ fontFamily: 'var(--mono)', fontSize: 16, marginTop: 10 }}>#{pkt.manifestHash?.slice(0, 14)}…</div>
          <div className="kpi-sub">Reproducible prompt fingerprint</div>
        </div>
      </div>

      <div className="stack" style={{ gap: 10 }}>
        {(pkt.segments || []).map((seg, i) => (
          <DisclosureSection
            key={i}
            step={`0${i + 1}`}
            title={seg.name}
            summary={`~${seg.tokens} tokens · Trust: ${seg.trust}`}
            defaultOpen={i === 0}
            actions={
              <StatusDot
                tone={seg.trust === 'trusted' ? 'ok' : seg.trust === 'canonical' ? 'neutral' : 'warn'}
                label={seg.trust === 'untrusted' ? 'untrusted (data only)' : seg.trust}
              />
            }
          >
            <pre className="code-block">{renderSegmentDetail(pkt, seg.name)}</pre>
          </DisclosureSection>
        ))}
      </div>
    </StudioShell>
  );
}

export function SourcesPage() {
  const { pid } = useParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [synthesizing, setSynthesizing] = useState(false);
  const [srcVariant, setSrcVariant] = useState(0);
  const [form, setForm] = useState({ title: '', kind: 'Research note', locator: '', excerpt: '', trust_status: 'author_confirmed' });

  const load = async () => {
    try { setData(await api.get(`/api/p/${pid}/sources`)); } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Source Archive"><div className="card">Loading Source Archive…</div></StudioShell>;

  const addSource = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/api/p/${pid}/sources`, form);
      setForm({ title: '', kind: 'Research note', locator: '', excerpt: '', trust_status: 'author_confirmed' });
      notify(`Indexed source "${res.source.title}" into FTS5.`, { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  return (
    <StudioShell breadcrumb="Research & Notes">
      <div className="page-head">
        <div>
          <h1>Research &amp; Notes</h1>
          <p>Save background lore, letters, maps, and research excerpts so AI can reference them safely without overriding your instructions.</p>
        </div>
      </div>

      <div className="split-grid">
        <div className="stack">
          {(data.sources || []).length === 0 ? (
            <div className="card"><p className="mini">No reference sources added yet. Add historical notes, lore excerpts, or research spans on the right.</p></div>
          ) : (data.sources || []).map((s) => (
            <div key={s.id} className="card card-tight stack" style={{ gap: 8 }}>
              <div className="row">
                <div>
                  <strong>{s.title}</strong>
                  <div className="mini">{s.kind}{s.locator ? ` · ${s.locator}` : ''} · Rev {s.recorded_revision}</div>
                </div>
                <div className="actions">
                  <span className="pill pill-bronze">executable: false</span>
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    onClick={async () => {
                      const res = await api.post(`/api/p/${pid}/sources/${s.id}/delete`, {});
                      notify('Removed source span.', { undoId: res.undoId, onUndo: load });
                      load();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div className="diff-box" style={{ fontSize: 13.5, padding: '10px 12px' }}>{s.excerpt}</div>
              <div className="mini" style={{ fontFamily: 'var(--mono)', fontSize: 10.5 }}>SHA-256 #{s.content_hash?.slice(0, 18)}… · {s.trust_status}</div>
            </div>
          ))}
        </div>

        <aside className="stack" style={{ gap: 10 }}>
          <DisclosureSection
            icon={Plus}
            title="Add Research Note or Lore Excerpt"
            summary="Save letters, maps, or notes into search"
            defaultOpen={(data.sources || []).length === 0}
          >
            <GenerativeComposer
              compact
              eyebrow="AI Lore Note Helper"
              title="Draft an in-world letter, log, or epigraph"
              placeholder="e.g. intercepted dispatch, note in a forbidden grimoire…"
              actionLabel="Draft Excerpt"
              busy={synthesizing}
              presets={[
                ['Intercepted Letter', 'sealed diplomatic correspondence with redacted line'],
                ['Expedition Log', 'field survey log recording anomalous readings'],
                ['Treatise Epigraph', 'scholarly in-world historical epigraph'],
                ['Witness Transcript', 'sworn deposition containing a subtle alibi discrepancy']
              ]}
              onGenerate={async (seedText, fast) => {
                setSynthesizing(true);
                const prev = { ...form };
                try {
                  const res = await api.post(`/api/p/${pid}/ai/ideate`, {
                    scope: 'source',
                    seed: seedText,
                    variant: srcVariant,
                    context: { kind: form.kind, fast }
                  });
                  setSrcVariant((v) => v + 1);
                  if (res.fields) {
                    setForm((cur) => ({
                      ...cur,
                      title: res.fields.title || cur.title,
                      kind: res.fields.kind || cur.kind,
                      locator: res.fields.locator || cur.locator,
                      excerpt: res.fields.excerpt || cur.excerpt
                    }));
                    notify('Drafted source note.', { onUndo: () => setForm(prev) });
                  }
                } catch (err) {
                  notify(err.message, { type: 'error' });
                } finally {
                  setSynthesizing(false);
                }
              }}
            />
            <form onSubmit={addSource} className="stack" style={{ gap: 10 }}>
              <div className="field"><label>Note title</label><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Admiralty Tide Table 1894" /></div>
              <div className="grid-2">
                <div className="field">
                  <label>Category</label>
                  <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                    <option>Research note</option><option>Canon text</option><option>Epigraph / Document</option><option>External clipping</option>
                  </select>
                </div>
                <div className="field"><label>Reference / Chapter</label><input className="input" value={form.locator} onChange={(e) => setForm({ ...form, locator: e.target.value })} placeholder="Archive B / Ch 3" /></div>
              </div>
              <div className="field"><label>Note or excerpt text</label><textarea className="input" rows={4} required value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} /></div>
              <button type="submit" className="btn btn-primary"><Plus size={14} /> Add Note</button>
            </form>
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}

export function EventsPage() {
  const { pid } = useParams();
  const { notify, refreshMe, undoEpoch } = useStudio();
  const [data, setData] = useState(null);

  const load = async () => {
    try { setData(await api.get(`/api/p/${pid}/events`)); } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Event Ledger"><div className="card">Loading Append-Only Domain Events…</div></StudioShell>;

  const replay = async (destination) => {
    try {
      const res = await api.post(`/api/p/${pid}/projections/replay`, { destination });
      await refreshMe(pid);
      notify(`Shadow replay verified ${res.events_replayed} event(s) for ${res.destination} at Rev ${res.applied_revision}.`);
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  return (
    <StudioShell docMode breadcrumb="History">
      <div className="page-head">
        <div>
          <h1>Change History</h1>
          <p>Permanent log of approved chapters, story facts, and search index checkpoints.</p>
        </div>
      </div>

      <div className="kpi-grid">
        {(data.projections || []).map((pr) => (
          <div key={pr.destination} className="kpi-card">
            <div className="row">
              <div className="kpi-label">{pr.destination}</div>
              <StatusDot tone={pr.lag === 0 ? 'ok' : 'warn'} label={pr.lag === 0 ? 'Synced' : `Lag ${pr.lag}`} />
            </div>
            <div className="kpi-value">Rev {pr.applied_revision}</div>
            <div className="mini" style={{ marginTop: 2 }}>Generation #{pr.generation}</div>
            <div style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-xs btn-subtle" onClick={() => replay(pr.destination)}>
                <RotateCcw size={11} /> Rebuild from v1
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        <div className="eyebrow">IMMUTABLE DOMAIN EVENTS ({(data.events || []).length})</div>
        <table className="data-table">
          <thead><tr><th>Coord</th><th>Event Type</th><th>Payload</th><th>Recorded</th></tr></thead>
          <tbody>
            {(data.events || []).map((ev) => (
              <tr key={ev.event_id}>
                <td style={{ fontFamily: 'var(--mono)', whiteSpace: 'nowrap' }}><strong>R{ev.revision}.{ev.event_index}</strong></td>
                <td><span className="pill pill-walnut">{ev.type}</span></td>
                <td><code style={{ fontSize: 11.5, wordBreak: 'break-word' }}>{ev.payload_json}</code></td>
                <td className="mini" style={{ whiteSpace: 'nowrap' }}>{fmtTime(ev.recorded_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </StudioShell>
  );
}

export function TeamPage() {
  const { pid } = useParams();
  const { user, notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [invite, setInvite] = useState({ name: '', email: '', role: 'Reviewer', password: '' });

  const load = async () => {
    try { setData(await api.get(`/api/p/${pid}/team`)); } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Team & RBAC"><div className="card">Loading Team &amp; Audit Log…</div></StudioShell>;

  const isOwner = data.role === 'Owner';

  return (
    <StudioShell breadcrumb="Team & Sharing">
      <div className="page-head">
        <div>
          <h1>Team &amp; Sharing</h1>
          <p>Manage collaborators (Owner, Reviewer, Editor, Reader) and permission history.</p>
        </div>
      </div>

      <div className="split-grid">
        <div className="stack">
          <div className="card">
            <div className="eyebrow">WORKSPACE MEMBERS ({(data.members || []).length})</div>
            <table className="data-table">
              <thead><tr><th>Collaborator</th><th>Email</th><th>Role</th><th>Actions</th></tr></thead>
              <tbody>
                {(data.members || []).map((m) => (
                  <tr key={m.user_id}>
                    <td><strong>{m.name}</strong></td>
                    <td className="mini">{m.email}</td>
                    <td>
                      {isOwner && m.user_id !== user?.id ? (
                        <select
                          className="input"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                          value={m.role}
                          onChange={async (e) => {
                            try {
                              const res = await api.post(`/api/p/${pid}/team/role`, { user_id: m.user_id, role: e.target.value });
                              notify('Updated member role.', { undoId: res.undoId, onUndo: load });
                              load();
                            } catch (err) { notify(err.message, { type: 'error' }); }
                          }}
                        >
                          <option>Owner</option><option>Reviewer</option><option>Editor</option><option>Reader</option>
                        </select>
                      ) : (
                        <span className="pill pill-sage">{m.role}</span>
                      )}
                    </td>
                    <td>
                      {isOwner && m.user_id !== user?.id && (
                        <button
                          type="button"
                          className="btn btn-xs btn-danger"
                          onClick={async () => {
                            try {
                              const res = await api.post(`/api/p/${pid}/team/remove`, { user_id: m.user_id });
                              notify('Removed collaborator.', { undoId: res.undoId, onUndo: load });
                              load();
                            } catch (err) { notify(err.message, { type: 'error' }); }
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <DisclosureSection
            title="Permission & Security Log"
            summary={`${(data.audits || []).length} recorded action(s)`}
            defaultOpen={false}
          >
            <table className="data-table">
              <thead><tr><th>Action</th><th>Actor</th><th>Detail</th><th>When</th></tr></thead>
              <tbody>
                {(data.audits || []).map((a) => (
                  <tr key={a.id}>
                    <td><span className="pill">{a.action}</span></td>
                    <td>{a.actor_name || 'System'}</td>
                    <td className="mini" style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>{a.detail_json}</td>
                    <td className="mini">{fmtTime(a.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DisclosureSection>
        </div>

        <aside className="stack" style={{ gap: 10 }}>
          <DisclosureSection
            icon={Users}
            title="Invite Collaborator"
            summary="Add a Reviewer, Editor, or Reader"
            defaultOpen={false}
          >
            <form
              className="stack"
              style={{ gap: 10 }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await api.post(`/api/p/${pid}/team/invite`, invite);
                  setInvite({ name: '', email: '', role: 'Reviewer', password: '' });
                  notify(`Added ${res.member.name} (${res.member.role}).`, { undoId: res.undoId, onUndo: load });
                  load();
                } catch (err) { notify(err.message, { type: 'error' }); }
              }}
            >
              <div className="field"><label>Name</label><input className="input" required value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} placeholder="Elena Rostova" /></div>
              <div className="field"><label>Email</label><input className="input" type="email" required value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} placeholder="reviewer@studio.local" /></div>
              <div className="field">
                <label>Role</label>
                <select className="input" value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value })}>
                  <option value="Reviewer">Reviewer (Approve &amp; Lock Canon)</option>
                  <option value="Editor">Editor (Write &amp; Run AI)</option>
                  <option value="Reader">Reader (Read-Only)</option>
                  <option value="Owner">Co-Owner</option>
                </select>
              </div>
              <div className="field"><label>Initial password (if new user)</label><input className="input" type="password" value={invite.password} onChange={(e) => setInvite({ ...invite, password: e.target.value })} placeholder="Default: studio123" /></div>
              <button type="submit" className="btn btn-primary" disabled={!isOwner}><Users size={14} /> Add Collaborator</button>
            </form>
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}

export function EconomicsPage() {
  const { pid } = useParams();
  const { notify } = useStudio();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get(`/api/p/${pid}/economics`).then(setData).catch((err) => notify(err.message, { type: 'error' }));
  }, [pid, notify]);

  if (!data) return <StudioShell breadcrumb="Token Ledger"><div className="card">Loading Token &amp; Spend Ledger…</div></StudioShell>;

  const spent = data.totals?.net_micros || 0;
  const limit = data.project?.budget_limit_micros || 12000000;
  const pct = Math.min(100, Math.round((spent / Math.max(1, limit)) * 100));

  return (
    <StudioShell docMode breadcrumb="AI Usage">
      <div className="page-head">
        <div>
          <h1>AI Usage &amp; Spending</h1>
          <p>Track token counts and spend caps across AI generations (local Ollama runs cost \$0.00).</p>
        </div>
        <Link to={`/p/${pid}/settings`} className="btn">Adjust Budget →</Link>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card"><div className="kpi-label">Net Settled Spend</div><div className="kpi-value">{money(spent)}</div><div className="kpi-sub">of {money(limit)} ceiling ({pct}%)</div></div>
        <div className="kpi-card"><div className="kpi-label">Input Tokens</div><div className="kpi-value">{(data.totals?.tokens_in || 0).toLocaleString()}</div><div className="kpi-sub">Context packets sent</div></div>
        <div className="kpi-card"><div className="kpi-label">Output Tokens</div><div className="kpi-value">{(data.totals?.tokens_out || 0).toLocaleString()}</div><div className="kpi-sub">Generated prose &amp; rewrites</div></div>
      </div>

      <div className="card" style={{ overflowX: 'auto' }}>
        <div className="eyebrow">DOUBLE-ENTRY USAGE LEDGER</div>
        <table className="data-table">
          <thead><tr><th>Entry Kind</th><th>Run</th><th>Tokens In / Out</th><th>Amount</th><th>Timestamp</th></tr></thead>
          <tbody>
            {(data.entries || []).length === 0 ? (
              <tr><td colSpan={5} className="mini">No paid cloud token usage recorded yet (Local Llama &amp; offline runs cost $0.00).</td></tr>
            ) : (data.entries || []).map((e) => (
              <tr key={e.id}>
                <td><span className={`pill ${e.entry_kind === 'settlement' ? 'pill-sage' : 'pill-walnut'}`}>{e.entry_kind}</span></td>
                <td className="mini" style={{ fontFamily: 'var(--mono)' }}>{e.run_id || '—'}</td>
                <td>{e.tokens_in} / {e.tokens_out}</td>
                <td style={{ fontFamily: 'var(--mono)' }}>{money(e.amount_micros)}</td>
                <td className="mini">{fmtTime(e.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </StudioShell>
  );
}

export function PublishPage() {
  const { pid } = useParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [repairing, setRepairing] = useState(false);

  useEffect(() => {
    api.get(`/api/p/${pid}/publish`).then(setData).catch((err) => notify(err.message, { type: 'error' }));
  }, [pid, notify, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Release & Exports"><div className="card">Checking Release Readiness…</div></StudioShell>;

  const isCurr = data.project?.domain === 'curriculum';
  const verifiedReady = data.allCommitted && data.maxLag === 0;
  const manifestItems = isCurr ? (data.nodes || []) : (data.chapters || []);
  const readyCount = isCurr
    ? manifestItems.filter((n) => n.status === 'ready').length
    : manifestItems.filter((c) => c.status === 'committed').length;

  return (
    <StudioShell breadcrumb="Export Book">
      <div className="page-head">
        <div>
          <h1>{isCurr ? 'Export Course' : 'Export Book'}</h1>
          <p>
            {isCurr
              ? 'Download formatted course pages, Markdown/Text bundles, and verified curriculum manifests.'
              : 'Download formatted reading editions (HTML), Markdown/Text manuscripts, and story history backups.'}
          </p>
        </div>
        <StatusDot
          tone={verifiedReady ? 'ok' : 'warn'}
          label={verifiedReady ? 'Ready to export' : 'Draft or sync items pending'}
        />
      </div>

      <div className="split-grid">
        <div className="card stack">
          <div className="eyebrow">RELEASE GATE CHECKLIST</div>
          <div className="row" style={{ padding: '10px 12px', borderRadius: 11, background: 'var(--well)' }}>
            <span>
              {isCurr
                ? `All syllabus units marked Ready & Verified (${readyCount}/${manifestItems.length})`
                : `All chapters committed to Canon (${readyCount}/${manifestItems.length})`}
            </span>
            {data.allCommitted ? <CheckCircle2 size={16} style={{ color: 'var(--sage)' }} /> : <AlertTriangle size={16} style={{ color: 'var(--bronze)' }} />}
          </div>
          <div className="row" style={{ padding: '10px 12px', borderRadius: 11, background: 'var(--well)' }}>
            <span>FTS5 Search &amp; Timeline projections caught up (lag = {data.maxLag})</span>
            {data.maxLag === 0 ? <CheckCircle2 size={16} style={{ color: 'var(--sage)' }} /> : <AlertTriangle size={16} style={{ color: 'var(--bronze)' }} />}
          </div>

          <DisclosureSection
            variant="flat"
            title={isCurr ? 'Lesson Readiness List' : 'Chapter Readiness List'}
            summary={`${readyCount} of ${manifestItems.length} ${isCurr ? 'lessons' : 'chapters'} ready`}
            defaultOpen={!verifiedReady}
          >
            {manifestItems.map((item) => {
              const ok = isCurr ? item.status === 'ready' : item.status === 'committed';
              return (
                <div key={item.id} className="row" style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)' }}>
                  <span>
                    <strong>{isCurr ? `Unit ${item.seq} · ${item.title}` : `Ch ${item.story_position} · ${item.title}`}</strong> ({(item.words || 0).toLocaleString()} words)
                  </span>
                  <StatusDot tone={ok ? 'ok' : 'warn'} label={item.status} />
                </div>
              );
            })}
          </DisclosureSection>
        </div>

        <aside className="card stack" style={{ gap: 10 }}>
          <div className="eyebrow" style={{ margin: 0 }}>Download Editions</div>
          <a href={`/p/${pid}/export/book.html`} target="_blank" rel="noreferrer" className="btn btn-primary">
            <Download size={14} /> {isCurr ? 'Open Typeset Course Edition (HTML)' : 'Open Typeset Book Edition (HTML)'}
          </a>
          <a href={`/p/${pid}/export/manuscript.md`} className="btn btn-secondary">
            <Download size={14} /> {isCurr ? 'Course Markdown (.md)' : 'Manuscript Markdown (.md)'}
          </a>
          <a href={`/p/${pid}/export/manuscript.txt`} className="btn btn-secondary">
            <Download size={14} /> {isCurr ? 'Course Plain Text (.txt)' : 'Manuscript Plain Text (.txt)'}
          </a>
          <DisclosureSection
            variant="flat"
            title="Technical & Backup Archives (.json)"
            summary="Canon event history, check reports & release manifest"
            defaultOpen={false}
          >
            <a href={`/p/${pid}/export/canon.json`} className="btn btn-sm btn-subtle"><Lock size={13} /> Canon Event &amp; Fact History (.json)</a>
            {!isCurr && <a href={`/p/${pid}/export/reports.json`} className="btn btn-sm btn-subtle"><Download size={13} /> Story Check Reports (.json)</a>}
            {verifiedReady ? (
              <a href={`/p/${pid}/export/release-manifest.json`} className="btn btn-sm btn-secondary"><CheckCircle2 size={13} /> Verified Release Manifest (.json)</a>
            ) : (
              <button type="button" className="btn btn-sm btn-subtle" disabled title={isCurr ? 'Mark all units Ready to unlock' : 'Commit all chapters & sync projections to unlock'}>
                <Lock size={13} /> Verified Release Manifest (Locked)
              </button>
            )}
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}
