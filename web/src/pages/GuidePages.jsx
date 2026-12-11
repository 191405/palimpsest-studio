import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Cpu } from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { DisclosureSection, StatusDot } from '../components/DesignSystem';

const INVARIANTS = [
  ['I1 · Project Isolation', 'Every query verifies project membership and role on the server before reading or writing.'],
  ['I2 · No Implicit Canon', 'Draft saves, span rewrites, and AI generations never alter canonical history on their own.'],
  ['I3 · Artifact Binding', 'Validation reports, change sets, and approvals bind to exact SHA-256 content hashes and revisions.'],
  ['I4 · Idempotent Commits', 'Canonical commits require an Idempotency-Key so retries never create duplicate revisions.'],
  ['I5 · Optimistic Concurrency', 'Stale drafts return HTTP 412 and stale commits return HTTP 409 — nothing is silently overwritten.'],
  ['I6 · Atomic Authority', 'Commit header, domain events, fact reducer updates, audit record, and outbox write in one SQLite transaction.'],
  ['I7 · Honest Uncertainty', 'Any BLOCKING FAIL prevents approval until the prose is revised and re-validated.'],
  ['I8 · Recoverable Projections', 'Search (FTS5) and timeline views track independent checkpoints and can be shadow-replayed anytime.'],
  ['I9 · Bounded AI Runs', 'Generation runs enforce micro-dollar spending caps and a hard 3-attempt self-repair circuit breaker.'],
  ['I10 · Immutable History', 'Accepted events are never deleted; retroactive amendments supersede via recorded intervals.'],
  ['I11 · Snapshot-Correct Reads', 'Queries filter by recorded_from <= S < recorded_to so future revisions never leak into past reads.'],
  ['I12 · Untrusted Data', 'All sources and prose are marked executable: false so quoted text cannot hijack prompts.']
];

export function WalkthroughPage() {
  const { notify, undoEpoch } = useStudio();
  const [progress, setProgress] = useState(null);

  useEffect(() => {
    api.get('/api/walkthrough').then(setProgress).catch((err) => notify(err.message, { type: 'error' }));
  }, [notify, undoEpoch]);

  if (!progress) return <StudioShell docMode breadcrumb="Quick Guide"><div className="card">Loading Quick Guide…</div></StudioShell>;

  const pct = Math.round((progress.completed / Math.max(1, progress.total)) * 100);

  return (
    <StudioShell docMode breadcrumb="Quick Guide">
      <div className="page-head">
        <div>
          <div className="eyebrow">Getting Started Checklist</div>
          <h1>Quick Guide</h1>
          <p>Step-by-step milestones evaluated live as you set up a project, write chapters, and lock official canon.</p>
        </div>
        <Link to="/guide" className="btn btn-secondary">How It Works →</Link>
      </div>

      <section className="card row" style={{ marginBottom: 18, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 340px' }}>
          <div className="eyebrow">Progress · {pct}% Complete</div>
          <h2 style={{ margin: '4px 0 8px', fontFamily: 'var(--serif)', fontSize: 23 }}>
            {progress.completed === progress.total ? 'All 6 milestones completed!' : `Up next: ${progress.nextStep.roman}. ${progress.nextStep.title}`}
          </h2>
          <div style={{ width: '100%', maxWidth: 420, height: 8, borderRadius: 99, background: 'var(--well)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--sage)', transition: 'width 320ms var(--ios-sheet)' }} />
          </div>
        </div>
        <Link to={progress.nextStep.ctaHref} className="btn btn-primary">
          {progress.nextStep.ctaLabel} <ArrowRight size={13} />
        </Link>
      </section>

      {/* Only the active 'Up Next' step opens by default; click any milestone to expand */}
      <div className="stack" style={{ gap: 10 }}>
        {(progress.steps || []).map((st) => {
          const isNext = !st.done && progress.nextStep?.id === st.id;
          return (
            <DisclosureSection
              key={st.id}
              step={st.roman}
              title={st.title}
              summary={st.summary}
              defaultOpen={isNext}
              actions={
                <StatusDot
                  tone={st.done ? 'ok' : isNext ? 'active' : 'neutral'}
                  label={st.done ? 'Done' : isNext ? 'Up next' : 'Pending'}
                />
              }
            >
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink)' }}>{st.summary}</p>
              <div className="mini">{st.detail}</div>
              <div className="actions" style={{ marginTop: 4 }}>
                <Link to={st.ctaHref} className={`btn btn-sm ${isNext ? 'btn-primary' : 'btn-secondary'}`}>{st.ctaLabel}</Link>
                {st.secondaryHref && <Link to={st.secondaryHref} className="btn btn-sm btn-subtle">{st.secondaryLabel}</Link>}
              </div>
            </DisclosureSection>
          );
        })}
      </div>
    </StudioShell>
  );
}

export function SystemGuidePage() {
  const { notify, setAiModalOpen } = useStudio();
  const [data, setData] = useState(null);
  const [openChapter, setOpenChapter] = useState('flow'); // 'flow' | 'timeline' | 'invariants' | 'ai'

  useEffect(() => {
    api.get('/api/guide').then(setData).catch((err) => notify(err.message, { type: 'error' }));
  }, [notify]);

  return (
    <StudioShell docMode breadcrumb="How It Works">
      <div className="page-head">
        <div>
          <div className="eyebrow">Under the hood</div>
          <h1>How Palimpsest Works</h1>
          <p>Surf section by section through the 6-step writing flow, chapter-by-chapter timeline memory, and system guarantees.</p>
        </div>
        <Link to="/walkthrough" className="btn btn-primary">Quick Guide <ArrowRight size={14} /></Link>
      </div>

      <div className="stack" style={{ gap: 12 }}>
        <DisclosureSection
          step="01"
          title="The 6-Step Writing & Publishing Flow"
          summary="Write → Context → Check → Stage → Approve → Lock Canon"
          open={openChapter === 'flow'}
          onToggle={(next) => setOpenChapter(next ? 'flow' : '')}
          footer={
            <>
              <span className="mini">Section 1 of 4</span>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpenChapter('timeline')}>
                Next: Timeline Memory <ArrowRight size={12} />
              </button>
            </>
          }
        >
          <div className="lifecycle-strip">
            {[
              ['01', 'Write', 'Versioned draft with SHA-256 hash & live character detection.'],
              ['02', 'Context', 'Facts, story rules & search excerpts compiled within token budget.'],
              ['03', 'Check', 'Rule engine checks status, rank caps, twists & clichés.'],
              ['04', 'Stage', 'Binds draft version, check report & new world claims.'],
              ['05', 'Approve', 'Owner or Reviewer signs off once strict checks pass.'],
              ['06', 'Canon', 'Atomic SQLite commit + search & timeline sync.']
            ].map(([num, title, desc]) => (
              <div key={num} className="lifecycle-node">
                <span className="num">{num}</span>
                <strong>{title}</strong>
                <span className="mini">{desc}</span>
              </div>
            ))}
          </div>
        </DisclosureSection>

        <DisclosureSection
          step="02"
          title="Timeline Memory: Story Chapter (V) × Saved Version (S)"
          summary="How Palimpsest prevents future plot twists from leaking into earlier chapters"
          open={openChapter === 'timeline'}
          onToggle={(next) => setOpenChapter(next ? 'timeline' : '')}
          footer={
            <>
              <button type="button" className="btn btn-sm btn-subtle" onClick={() => setOpenChapter('flow')}>← Previous</button>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpenChapter('invariants')}>
                Next: 12 System Guarantees <ArrowRight size={12} />
              </button>
            </>
          }
        >
          <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
            Unlike flat wikis or chat logs that overwrite old facts, Palimpsest tracks every character and item across two independent axes: <strong>Story Chapter (V)</strong> and <strong>Saved Canon Version (S)</strong>.
          </p>
          <svg viewBox="0 0 740 215" style={{ width: '100%', height: 'auto', borderRadius: 10, background: 'var(--well)', border: '1px solid var(--line)' }} role="img" aria-label="Bitemporal V versus S diagram">
            <line x1="80" y1="175" x2="695" y2="175" stroke="var(--ink)" strokeWidth="1.5" />
            <line x1="80" y1="175" x2="80" y2="24" stroke="var(--ink)" strokeWidth="1.5" />
            <text x="485" y="198" fill="var(--ink-soft)" fontSize="11" fontFamily="var(--mono)">STORY CHAPTER (V) →</text>
            <text x="14" y="42" fill="var(--ink-soft)" fontSize="11" fontFamily="var(--mono)">CANON</text>
            <text x="14" y="57" fill="var(--ink-soft)" fontSize="11" fontFamily="var(--mono)">VER (S) ↑</text>
            <rect x="118" y="114" width="222" height="44" rx="8" fill="var(--sage-soft)" stroke="var(--sage)" />
            <text x="132" y="133" fill="var(--sage)" fontSize="11" fontWeight="700" fontFamily="var(--mono)">STATE A · status = intact</text>
            <text x="132" y="149" fill="var(--ink-soft)" fontSize="11">Valid: Ch 1..4 · Version 1+</text>
            <rect x="340" y="52" width="305" height="44" rx="8" fill="var(--walnut-soft)" stroke="var(--walnut)" />
            <text x="354" y="71" fill="var(--walnut)" fontSize="11" fontWeight="700" fontFamily="var(--mono)">STATE B · status = shattered</text>
            <text x="354" y="87" fill="var(--ink-soft)" fontSize="11">Valid: Ch 5..∞ · Version 4+</text>
            <line x1="340" y1="52" x2="340" y2="175" stroke="var(--walnut)" strokeDasharray="4 4" />
            <text x="326" y="194" fill="var(--walnut)" fontSize="11" fontFamily="var(--mono)">Ch 5</text>
          </svg>
        </DisclosureSection>

        <DisclosureSection
          step="03"
          title="The 12 System Guarantees"
          summary="Concurrency safety, prompt isolation, bounded retries & recoverable search"
          open={openChapter === 'invariants'}
          onToggle={(next) => setOpenChapter(next ? 'invariants' : '')}
          footer={
            <>
              <button type="button" className="btn btn-sm btn-subtle" onClick={() => setOpenChapter('timeline')}>← Previous</button>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpenChapter('ai')}>
                Next: Local &amp; Cloud AI <ArrowRight size={12} />
              </button>
            </>
          }
        >
          <div className="invariant-grid">
            {INVARIANTS.map(([title, desc]) => (
              <div key={title} className="invariant-card">
                <strong>{title}</strong>
                <p>{desc}</p>
              </div>
            ))}
          </div>
        </DisclosureSection>

        <DisclosureSection
          step="04"
          title="Local Ollama, Cloud Failover & Database Stats"
          summary={`Active engine: ${data?.provider?.label || 'Offline Presets'}`}
          open={openChapter === 'ai'}
          onToggle={(next) => setOpenChapter(next ? 'ai' : '')}
        >
          {data?.stats && (
            <div className="kpi-grid" style={{ marginBottom: 4 }}>
              <div className="kpi-card"><div className="kpi-label">Projects</div><div className="kpi-value">{data.stats.projects}</div><div className="kpi-sub">Isolated workspaces</div></div>
              <div className="kpi-card"><div className="kpi-label">Saved Drafts</div><div className="kpi-value">{data.stats.drafts}</div><div className="kpi-sub">Versioned snapshots</div></div>
              <div className="kpi-card"><div className="kpi-label">Canon Events</div><div className="kpi-value">{data.stats.events}</div><div className="kpi-sub">Append-only SQLite</div></div>
              <div className="kpi-card"><div className="kpi-label">Story Checks</div><div className="kpi-value">{data.stats.reports}</div><div className="kpi-sub">Rule reports</div></div>
            </div>
          )}
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <p className="mini" style={{ margin: 0, maxWidth: 580 }}>
              Active Engine: <strong>{data?.provider?.label || 'Offline Fallback'}</strong>. Automatically fails over across Local Ollama and Cloud API keys while enforcing every story rule.
            </p>
            <button type="button" className="btn btn-secondary" onClick={() => setAiModalOpen(true)}>
              <Cpu size={14} /> Configure AI Model
            </button>
          </div>
        </DisclosureSection>
      </div>
    </StudioShell>
  );
}
