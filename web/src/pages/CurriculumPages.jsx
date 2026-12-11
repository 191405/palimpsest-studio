import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  Plus, Trash2, GitMerge, Feather, Save, CheckCircle2,
  AlertTriangle, ArrowRight, Eye
} from 'lucide-react';
import { api, countWords } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { GenerativeComposer } from '../components/MotionPrimitives';
import { DisclosureSection } from '../components/DesignSystem';

export function SyllabusPage() {
  const { pid } = useParams();
  const { notify, refreshMe, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [nodeForm, setNodeForm] = useState({ title: '', objective: '', grade_band: 'Grade 8' });
  const [edgeForm, setEdgeForm] = useState({ from_node_id: '', to_node_id: '' });
  const [suggesting, setSuggesting] = useState(false);
  const [buildingSuite, setBuildingSuite] = useState(false);
  const [suiteVariant, setSuiteVariant] = useState(0);

  const load = async () => {
    try {
      const res = await api.get(`/api/p/${pid}/syllabus`);
      setData(res);
      if (res.nodes?.length >= 2 && !edgeForm.from_node_id) {
        setEdgeForm({ from_node_id: res.nodes[0].id, to_node_id: res.nodes[1].id });
      }
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Syllabus DAG"><div className="card">Loading Syllabus Prerequisite DAG…</div></StudioShell>;

  const nodes = data.nodes || [];
  const edges = data.edges || [];
  const nodeById = Object.fromEntries(nodes.map((n) => [n.id, n]));

  const addNode = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/api/p/${pid}/syllabus/node`, nodeForm);
      setNodeForm({ title: '', objective: '', grade_band: nodeForm.grade_band });
      refreshMe(pid);
      notify(`Added lesson "${res.node.title}"`, { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const deleteNode = async (nid) => {
    try {
      const res = await api.post(`/api/p/${pid}/syllabus/node/${nid}/delete`, {});
      refreshMe(pid);
      notify('Removed lesson from syllabus.', { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const addEdge = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/api/p/${pid}/syllabus/edge`, edgeForm);
      notify('Added cycle-checked prerequisite link.', { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const deleteEdge = async (fromId, toId) => {
    try {
      const res = await api.post(`/api/p/${pid}/syllabus/edge/delete`, { from_node_id: fromId, to_node_id: toId });
      notify('Removed prerequisite link.', { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const suggestLesson = async () => {
    setSuggesting(true);
    try {
      const res = await api.post(`/api/p/${pid}/ai/ideate`, { scope: 'lesson_node', seed: data.project.title, variant: Math.floor(Math.random() * 8) });
      if (res.fields) setNodeForm((prev) => ({ ...prev, ...res.fields }));
    } catch (err) { notify(err.message, { type: 'error' }); }
    finally { setSuggesting(false); }
  };

  return (
    <StudioShell breadcrumb="Course Plan">
      <div className="page-head">
        <div>
          {data.blueprint?.courseware_meta?.institution && (
            <div className="eyebrow" style={{ marginBottom: 4 }}>
              {data.blueprint.courseware_meta.institution}
              {data.blueprint.courseware_meta.level ? ` · ${data.blueprint.courseware_meta.level}` : ''}
              {data.blueprint.courseware_meta.semester ? ` · ${data.blueprint.courseware_meta.semester}` : ''}
              {data.blueprint.courseware_meta.credit_units ? ` · ${data.blueprint.courseware_meta.credit_units}` : ''}
            </div>
          )}
          <h1>{data.blueprint?.courseware_meta?.institution ? data.project.title : 'Course Plan'}</h1>
          <p>
            {data.blueprint?.courseware_meta?.faculty
              ? `${data.blueprint.courseware_meta.faculty}${data.blueprint.courseware_meta.grading_policy ? ` — ${data.blueprint.courseware_meta.grading_policy}` : ''}`
              : 'Organize lessons in order and link prerequisites so advanced topics unlock only after foundational units are ready.'}
          </p>
        </div>
        <div className="actions">
          <Link to={`/p/${pid}/assessment`} className="btn btn-secondary">Quizzes &amp; Math</Link>
          <Link to={`/p/${pid}/lesson`} className="btn btn-primary">Write Lessons <ArrowRight size={14} /></Link>
        </div>
      </div>

      {data.blueprint?.courseware_meta?.institution && (
        <div className="card card-tight stack" style={{ gap: 8, marginBottom: 14, background: 'var(--well)' }}>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span className="eyebrow" style={{ margin: 0 }}>University Courseware Specification &amp; AI Guardrails</span>
            {data.blueprint.courseware_meta.lecturer && (
              <span className="pill">Lecturer: {data.blueprint.courseware_meta.lecturer}</span>
            )}
          </div>
          {data.blueprint.courseware_meta.synopsis && (
            <div className="mini" style={{ color: 'var(--ink-soft)' }}>{data.blueprint.courseware_meta.synopsis}</div>
          )}
          {(data.rules || []).length > 0 && (
            <div className="actions" style={{ gap: 6, flexWrap: 'wrap' }}>
              {(data.rules || []).slice(0, 5).map((r) => (
                <span key={r.id} className="pill pill-sage" title={r.description}>{r.name}</span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card"><div className="kpi-label">Lessons</div><div className="kpi-value">{nodes.length}</div><div className="kpi-sub">Ordered learning path</div></div>
        <div className="kpi-card"><div className="kpi-label">Prerequisites</div><div className="kpi-value">{edges.length}</div><div className="kpi-sub">Loop-checked links</div></div>
        <div className="kpi-card"><div className="kpi-label">Ready Lessons</div><div className="kpi-value">{nodes.filter((n) => n.status === 'ready').length}</div><div className="kpi-sub">Completed for students</div></div>
      </div>

      <GenerativeComposer
        eyebrow="AI Course Plan Helper"
        title="Create 3 linked lessons automatically"
        subtitle="Generates three step-by-step lessons with learning goals and prerequisite links."
        placeholder="e.g. limits to derivatives, or SQL joins to query tuning…"
        actionLabel="Create 3 Lessons"
        busy={buildingSuite}
        presets={[
          ['Foundations → Derivation → Synthesis', 'foundational definitions, quantitative derivation & applied synthesis'],
          ['Calculus & Rates of Change', 'limits, derivative rules & constrained optimization'],
          ['Algorithms & Complexity', 'recurrence relations, graph traversal & dynamic programming']
        ]}
        onGenerate={async (seedText, fast) => {
          setBuildingSuite(true);
          try {
            const res = await api.post(`/api/p/${pid}/syllabus/auto-suite`, {
              seed: seedText || data.project.title,
              variant: suiteVariant,
              fast
            });
            setSuiteVariant((v) => v + 1);
            refreshMe(pid);
            notify(`Added ${res.nodes?.length || 3} linked curriculum units with prerequisite edges.`, {
              undoId: res.undoId,
              onUndo: load
            });
            load();
          } catch (err) {
            notify(err.message, { type: 'error' });
          } finally {
            setBuildingSuite(false);
          }
        }}
      />

      <div className="split-grid" style={{ marginTop: 14 }}>
        <div className="stack">
          <div className="dag-flow">
            {nodes.map((n) => {
              const reqs = edges.filter((e) => e.to_node_id === n.id).map((e) => nodeById[e.from_node_id]).filter(Boolean);
              const unlocks = edges.filter((e) => e.from_node_id === n.id).map((e) => nodeById[e.to_node_id]).filter(Boolean);
              return (
                <article key={n.id} className="dag-node">
                  <div className="row">
                    <span className="pill pill-slate">Unit {n.seq} · {n.grade_band}</span>
                    <span className={`pill ${n.status === 'ready' ? 'pill-sage' : 'pill-walnut'}`}>{n.status}</span>
                  </div>
                  <h3 style={{ margin: '2px 0', fontFamily: 'var(--serif)', fontSize: 18 }}>{n.title}</h3>
                  <p className="mini" style={{ margin: 0, color: 'var(--ink-soft)', flex: 1 }}>{n.objective}</p>
                  {reqs.length > 0 && (
                    <div className="actions" style={{ gap: 4 }}>
                      <span className="mini">Requires:</span>
                      {reqs.map((r) => (
                        <span key={r.id} className="pill" style={{ fontSize: 10 }}>
                          U{r.seq} {r.title.slice(0, 16)}
                          <button type="button" className="btn btn-xs btn-ghost" style={{ padding: '0 3px' }} onClick={() => deleteEdge(r.id, n.id)}>×</button>
                        </span>
                      ))}
                    </div>
                  )}
                  {unlocks.length > 0 && (
                    <div className="mini">Unlocks: {unlocks.map((u) => `U${u.seq}`).join(', ')}</div>
                  )}
                  <div className="row" style={{ paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                    <Link to={`/p/${pid}/lesson?node=${n.id}`} className="btn btn-xs btn-primary">Write Lesson →</Link>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => deleteNode(n.id)} title="Delete lesson"><Trash2 size={12} /></button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <aside className="stack" style={{ gap: 12 }}>
          <DisclosureSection
            icon={Plus}
            title="Add Lesson Unit"
            summary="Add a new lesson with learning goal"
            defaultOpen={nodes.length === 0}
            actions={
              <button type="button" className="btn btn-xs btn-subtle" onClick={suggestLesson} disabled={suggesting}>
                <Feather size={11} /> {suggesting ? 'Drafting…' : 'Suggest'}
              </button>
            }
          >
            <form onSubmit={addNode} className="stack" style={{ gap: 10 }}>
              <div className="field"><label>Lesson title</label><input className="input" required value={nodeForm.title} onChange={(e) => setNodeForm({ ...nodeForm, title: e.target.value })} placeholder="e.g. Conservation of Momentum" /></div>
              <div className="field"><label>Grade / Level band</label><input className="input" value={nodeForm.grade_band} onChange={(e) => setNodeForm({ ...nodeForm, grade_band: e.target.value })} /></div>
              <div className="field"><label>Learning objective</label><textarea className="input" rows={2} required value={nodeForm.objective} onChange={(e) => setNodeForm({ ...nodeForm, objective: e.target.value })} placeholder="Learners will derive and apply…" /></div>
              <button type="submit" className="btn btn-primary"><Plus size={14} /> Add Lesson</button>
            </form>
          </DisclosureSection>

          {nodes.length >= 2 && (
            <DisclosureSection
              icon={GitMerge}
              title="Link Prerequisite"
              summary="Require an earlier lesson before unlocking another"
              defaultOpen={false}
            >
              <form onSubmit={addEdge} className="stack" style={{ gap: 10 }}>
                <div className="field">
                  <label>Prerequisite (Learned first)</label>
                  <select className="input" value={edgeForm.from_node_id} onChange={(e) => setEdgeForm({ ...edgeForm, from_node_id: e.target.value })}>
                    {nodes.map((n) => <option key={n.id} value={n.id}>U{n.seq}: {n.title}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Unlocked Lesson</label>
                  <select className="input" value={edgeForm.to_node_id} onChange={(e) => setEdgeForm({ ...edgeForm, to_node_id: e.target.value })}>
                    {nodes.map((n) => <option key={n.id} value={n.id}>U{n.seq}: {n.title}</option>)}
                  </select>
                </div>
                <button type="submit" className="btn btn-secondary"><GitMerge size={14} /> Add Prerequisite Link</button>
              </form>
            </DisclosureSection>
          )}
        </aside>
      </div>
    </StudioShell>
  );
}

export function LessonStudioPage() {
  const { pid } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [objective, setObjective] = useState('');
  const [status, setStatus] = useState('in_progress');
  const [body, setBody] = useState('');
  const [generating, setGenerating] = useState(false);

  const nodeParam = searchParams.get('node') || '';

  const load = async (nid = nodeParam) => {
    try {
      const res = await api.get(`/api/p/${pid}/lesson${nid ? `?node=${encodeURIComponent(nid)}` : ''}`);
      setData(res);
      if (res.node) {
        setObjective(res.node.objective || '');
        setStatus(res.node.status || 'in_progress');
        setBody(res.node.lesson_body || '');
      }
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(nodeParam); }, [pid, nodeParam, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Lesson Studio"><div className="card">Loading Lesson Studio…</div></StudioShell>;

  const node = data.node;
  const unreadyPrereqs = (data.prereqs || []).filter((p) => p.status !== 'ready');

  const save = async (e) => {
    e.preventDefault();
    if (!node) return;
    try {
      const res = await api.post(`/api/p/${pid}/lesson/${node.id}/save`, { objective, status, lesson_body: body });
      notify('Saved lesson to SQLite.', { undoId: res.undoId, onUndo: () => load(node.id) });
      load(node.id);
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const generateOutline = async (seedOverride = '', fast = true) => {
    if (!node) return;
    setGenerating(true);
    const prev = body;
    try {
      const res = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: 'lesson_body',
        seed: seedOverride || `${node.title} — ${objective}`,
        context: { node_id: node.id, title: node.title, objective, fast }
      });
      const text = res.fields?.lesson_body || `## 1. Concept Hook\nIntroduce ${node.title} through a concrete real-world problem.\n\n## 2. Guided Derivation\nObjective: ${objective}\n\n## 3. Mastery Check\nVerify understanding before advancing along the prerequisite DAG.`;
      setBody(text);
      notify('Generated structured lesson prose.', { onUndo: () => setBody(prev) });
    } catch (err) { notify(err.message, { type: 'error' }); }
    finally { setGenerating(false); }
  };

  return (
    <StudioShell breadcrumb={node ? `Lesson ${node.seq}: ${node.title}` : 'Write Lessons'}>
      <div className="page-head">
        <div>
          <h1>Write Lessons</h1>
          <p>Write clear lessons verified against earlier prerequisite units.</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => generateOutline('', true)} disabled={!node || generating}>
            <Feather size={13} /> {generating ? 'Writing…' : 'Draft Lesson Outline'}
          </button>
        </div>
      </div>

      <div className="split-grid" style={{ gridTemplateColumns: '240px minmax(0, 1fr)' }}>
        <aside className="card card-tight stack" style={{ gap: 6 }}>
          <div className="eyebrow" style={{ margin: 0 }}>SYLLABUS UNITS</div>
          {(data.nodes || []).map((n) => (
            <button
              key={n.id}
              type="button"
              className={`btn btn-sm ${node?.id === n.id ? 'btn-primary' : 'btn-ghost'}`}
              style={{ width: '100%', justifyContent: 'space-between' }}
              onClick={() => setSearchParams({ node: n.id })}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>U{n.seq} · {n.title}</span>
              <span style={{ fontSize: 10, opacity: 0.75 }}>{n.status === 'ready' ? '✓' : '•'}</span>
            </button>
          ))}
        </aside>

        {!node ? (
          <div className="card">Add a lesson node in Syllabus DAG first.</div>
        ) : (
          <form onSubmit={save} className="stack">
            {unreadyPrereqs.length > 0 && (
              <div className="card card-tight" style={{ background: 'var(--bronze-soft)', borderColor: 'color-mix(in srgb, var(--bronze) 35%, transparent)' }}>
                <strong style={{ color: 'var(--bronze)', fontSize: 13 }}>Prerequisite Readiness Notice:</strong>{' '}
                <span className="mini" style={{ color: 'var(--ink)' }}>
                  {unreadyPrereqs.length} prerequisite unit(s) ({unreadyPrereqs.map((p) => `U${p.seq} ${p.title}`).join(', ')}) are not yet marked Reviewed.
                </span>
              </div>
            )}

            <GenerativeComposer
              compact
              eyebrow="AI Lesson Writer"
              title={`Write lesson outline for "${node.title}"`}
              placeholder="e.g. include a worked example, common mistakes & quick practice check…"
              actionLabel="Draft Lesson"
              busy={generating}
              presets={[
                ['Worked Derivation', 'step-by-step derivation, worked example & misconception check'],
                ['Intuition First', 'concrete physical intuition before formal notation'],
                ['Mastery Drill', 'concise concept recap & 3 tiered practice problems']
              ]}
              onGenerate={(seedText, fast) => generateOutline(seedText, fast)}
            />

            <div className="card stack">
              <div className="grid-2">
                <div className="field">
                  <label>Learning Objective</label>
                  <input className="input" value={objective} onChange={(e) => setObjective(e.target.value)} />
                </div>
                <div className="field">
                  <label>Readiness Status</label>
                  <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="in_progress">In Progress</option>
                    <option value="ready">Ready &amp; Verified</option>
                    <option value="locked">Locked (Draft Hold)</option>
                  </select>
                </div>
              </div>

              <div className="manuscript-paper" data-font="humanist" data-sheet="vellum">
                <textarea
                  className="manuscript-textarea"
                  style={{ minHeight: 420 }}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write your lesson explanation, worked examples, and guided practice…"
                />
              </div>

              <div className="row">
                <span className="mini">{countWords(body).toLocaleString()} words</span>
                <button type="submit" className="btn btn-primary"><Save size={14} /> Save Lesson</button>
              </div>
            </div>
          </form>
        )}
      </div>
    </StudioShell>
  );
}

export function AssessmentPage() {
  const { pid } = useParams();
  const { notify, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ node_id: '', prompt: '', expression: '(12 * 4) / 2', answer_key: '24', a11y_alt: '' });
  const [synthesizing, setSynthesizing] = useState(false);
  const [assVariant, setAssVariant] = useState(0);

  const load = async () => {
    try {
      const res = await api.get(`/api/p/${pid}/assessment`);
      setData(res);
      if (res.nodes?.length && !form.node_id) {
        setForm((prev) => ({ ...prev, node_id: res.nodes[0].id }));
      }
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  if (!data) return <StudioShell breadcrumb="Assessments"><div className="card">Loading Assessments…</div></StudioShell>;

  const createItem = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post(`/api/p/${pid}/assessment/create`, form);
      setForm({ ...form, prompt: '', expression: '', answer_key: '', a11y_alt: '' });
      notify('Added math-verified assessment item.', { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  const toggleReview = async (aid) => {
    try {
      const res = await api.post(`/api/p/${pid}/assessment/${aid}/review`, {});
      notify(res.reviewed ? 'Marked assessment reviewed.' : 'Reverted to unreviewed.', { undoId: res.undoId, onUndo: load });
      load();
    } catch (err) { notify(err.message, { type: 'error' }); }
  };

  return (
    <StudioShell breadcrumb="Quizzes & Math">
      <div className="page-head">
        <div>
          <h1>Quizzes &amp; Math Check</h1>
          <p>Automatically checks quiz arithmetic and verifies screen-reader alt text.</p>
        </div>
      </div>

      <div className="split-grid">
        <div className="stack">
          {(data.items || []).length === 0 ? (
            <div className="card"><p className="mini">No assessment items yet. Add one on the right.</p></div>
          ) : (data.items || []).map((it) => {
            const matches = it.mathCheck?.ok && String(it.mathCheck.value) === String(it.answer_key).trim();
            const hasExpr = Boolean(it.expression?.trim());
            const hasAlt = Boolean(it.a11y_alt?.trim());
            return (
              <div key={it.id} className="card card-tight stack" style={{ gap: 8 }}>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <span className="pill pill-slate">{it.node_title}</span>
                  <div className="actions">
                    {hasExpr && (
                      <span className={`pill ${matches ? 'pill-sage' : 'pill-bronze'}`}>
                        {matches ? <><CheckCircle2 size={12} /> Math Verified = {it.mathCheck.value}</> : <><AlertTriangle size={12} /> Expected {it.mathCheck?.ok ? it.mathCheck.value : 'Invalid expr'}, Key = {it.answer_key}</>}
                      </span>
                    )}
                    <span className={`pill ${hasAlt ? 'pill-sage' : 'pill-bronze'}`}>
                      {hasAlt ? 'A11y Alt ✓' : 'Missing Alt Text'}
                    </span>
                  </div>
                </div>
                <strong style={{ fontSize: 15, fontFamily: 'var(--serif)' }}>{it.prompt}</strong>
                <div className="mini" style={{ fontFamily: 'var(--mono)' }}>
                  Expression: {it.expression || '—'} · Answer Key: <strong>{it.answer_key}</strong>
                </div>
                {it.a11y_alt && <div className="mini">Screen-reader description: “{it.a11y_alt}”</div>}
                <div className="row" style={{ paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                  <span className="mini">{it.reviewed_by ? 'Reviewer signed off ✓' : 'Awaiting Reviewer sign-off'}</span>
                  <button type="button" className="btn btn-xs" onClick={() => toggleReview(it.id)}>
                    <Eye size={12} /> {it.reviewed_by ? 'Unmark Review' : 'Sign Off Review'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <aside className="stack" style={{ gap: 10 }}>
          <DisclosureSection
            icon={Plus}
            title="Add Quiz Question"
            summary="Create a math-checked question & alt text"
            defaultOpen={(data.items || []).length === 0}
          >
            <GenerativeComposer
              compact
              eyebrow="AI Quiz Helper"
              title="Create a math-checked question & alt text"
              placeholder="e.g. kinetic energy ratio, rate problem, or weighted average…"
              actionLabel="Generate Question"
              busy={synthesizing}
              presets={[
                ['Multi-Step Rate', 'rate and distance multi-step problem'],
                ['Ratio & Scaling', 'proportional scaling & conservation check'],
                ['Resource Allocation', 'bounded budget & unit cost calculation']
              ]}
              onGenerate={async (seedText, fast) => {
                setSynthesizing(true);
                const prev = { ...form };
                try {
                  const res = await api.post(`/api/p/${pid}/ai/ideate`, {
                    scope: 'assessment',
                    seed: seedText,
                    variant: assVariant,
                    context: { node_id: form.node_id, fast }
                  });
                  setAssVariant((v) => v + 1);
                  if (res.fields) {
                    setForm((cur) => ({
                      ...cur,
                      prompt: res.fields.prompt || cur.prompt,
                      expression: res.fields.expression || cur.expression,
                      answer_key: res.fields.answer_key || cur.answer_key,
                      a11y_alt: res.fields.a11y_alt || cur.a11y_alt
                    }));
                    notify('Drafted math-verified question.', { onUndo: () => setForm(prev) });
                  }
                } catch (err) {
                  notify(err.message, { type: 'error' });
                } finally {
                  setSynthesizing(false);
                }
              }}
            />
            <form onSubmit={createItem} className="stack" style={{ gap: 10 }}>
              <div className="field">
                <label>Target Lesson Unit</label>
                <select className="input" value={form.node_id} onChange={(e) => setForm({ ...form, node_id: e.target.value })}>
                  {(data.nodes || []).map((n) => <option key={n.id} value={n.id}>U{n.seq}: {n.title}</option>)}
                </select>
              </div>
              <div className="field"><label>Question prompt</label><textarea className="input" rows={2} required value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} placeholder="e.g. A cart accelerates across 4 segments of 12m…" /></div>
              <div className="grid-2">
                <div className="field"><label>Arithmetic expression</label><input className="input" value={form.expression} onChange={(e) => setForm({ ...form, expression: e.target.value })} placeholder="(12 * 4) / 2" /></div>
                <div className="field"><label>Answer key</label><input className="input" required value={form.answer_key} onChange={(e) => setForm({ ...form, answer_key: e.target.value })} placeholder="24" /></div>
              </div>
              <div className="field"><label>Screen-reader alt text</label><input className="input" value={form.a11y_alt} onChange={(e) => setForm({ ...form, a11y_alt: e.target.value })} placeholder="Accessible description…" /></div>
              <button type="submit" className="btn btn-primary"><Plus size={14} /> Add Question</button>
            </form>
          </DisclosureSection>
        </aside>
      </div>
    </StudioShell>
  );
}
