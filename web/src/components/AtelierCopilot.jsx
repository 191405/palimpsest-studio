import React, { useState, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Command, X, CheckCircle, Lightning, Cpu, ArrowRight,
  PenNib, BookOpenText, Scales, GitBranch, Scroll, Exam, Wrench, Compass
} from '@phosphor-icons/react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import { IOS_SHEET_SPRING, IOS_SPRING } from './MotionPrimitives';
import { StatusDot } from './DesignSystem';
import AnimatedSuggestionInput from './AnimatedSuggestionInput';

const COPILOT_SUGGESTIONS = [
  'e.g. Light Novel academy entrance exam with rival banter…',
  'e.g. Web Novel episode cliffhanger & hidden skill unlock…',
  'e.g. OAU / UI 200-Level CSC 201 lecture notes with worked examples…',
  'e.g. Detective noir interrogation over a forged manifest…',
  'e.g. Non-fiction case study linking primary sources…'
];

export default function AtelierCopilot({ activeProjectId = '' }) {
  const {
    copilotOpen, setCopilotOpen, projects, provider,
    notify, refreshMe, bumpUndoEpoch
  } = useStudio();
  const location = useLocation();
  const navigate = useNavigate();

  const [seed, setSeed] = useState('');
  const [fast, setFast] = useState(() => provider?.kind === 'local');
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [variant, setVariant] = useState(0);
  const [result, setResult] = useState(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  const pid = activeProject?.id || '';
  const isCurr = activeProject?.domain === 'curriculum';
  const pathname = location.pathname;

  // Context-aware generative actions tailored to whichever area the author is currently viewing
  const contextActions = useMemo(() => {
    if (!pid) {
      return [
        { id: 'new_narrative', label: 'Start a New Story', desc: 'Open project setup to configure your story and rules', icon: PenNib },
        { id: 'new_curriculum', label: 'Start a New Course', desc: 'Open project setup for lessons and quizzes', icon: Exam }
      ];
    }
    if (isCurr) {
      return [
        { id: 'syllabus_suite', label: 'Create 3-Lesson Course Plan', desc: 'Adds 3 sequential lessons and links prerequisites', icon: GitBranch },
        { id: 'lesson_node', label: 'Suggest Next Lesson', desc: 'Drafts a lesson title and learning goal', icon: BookOpenText },
        { id: 'assessment', label: 'Create Math Quiz Question', desc: 'Generates a checked math question and screen-reader description', icon: Exam }
      ];
    }
    return [
      { id: 'ai_draft', label: 'Open Draft Engine', desc: 'Open the full Draft Engine to compose a chapter pass', icon: PenNib },
      { id: 'beat_sheet', label: 'Create 4-scene chapter outline', desc: 'Plan what happens step by step in this chapter', icon: GitBranch },
      { id: 'entity_pack', label: 'Create 3 characters & places', desc: 'Generates linked characters, items, and locations', icon: BookOpenText },
      { id: 'chapter_slate', label: 'Plan next 3 chapters', desc: 'Suggests the next 3 chapter titles, locations, and word goals', icon: Scroll },
      { id: 'rule', label: 'Add a story rule', desc: 'Creates a rule so dead characters or broken items are caught', icon: Scales },
      { id: 'source', label: 'Write a lore note or letter', desc: 'Creates an in-world document or note for reference', icon: Scroll },
      { id: 'arc', label: 'Add a subplot / mystery', desc: 'Tracks a mystery or twist and which chapter it unlocks in', icon: Compass },
      { id: 'gate_repair', label: 'Fix story check issues', desc: 'Automatically fixes rule violations in the latest chapter draft', icon: Wrench }
    ];
  }, [pid, isCurr]);

  const runAction = async (scopeId, customSeed = seed) => {
    if (!pid) {
      setCopilotOpen(false);
      navigate('/setup');
      return;
    }

    if (scopeId === 'ai_draft') {
      setCopilotOpen(false);
      const qs = new URLSearchParams(location.search);
      const chQ = qs.get('chapter') ? `?chapter=${qs.get('chapter')}` : '';
      navigate(`/p/${pid}/console${chQ}`);
      return;
    }

    if (scopeId === 'gate_repair') {
      setBusy(true);
      try {
        const res = await api.post(`/api/p/${pid}/manuscript/ai-repair`, {});
        await refreshMe(pid);
        bumpUndoEpoch();
        notify(
          res.repaired
            ? `Repaired chapter draft → Verdict: ${res.report.overall_status}.`
            : `Draft already passes all gates (${res.report.overall_status}).`,
          { undoId: res.undoId }
        );
        setResult({
          scope: 'gate_repair',
          applied: true,
          summary: res.report.summary,
          status: res.report.overall_status
        });
      } catch (err) {
        notify(err.message, { type: 'error' });
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const qs = new URLSearchParams(location.search);
      const res = await api.post(`/api/p/${pid}/ai/ideate`, {
        scope: scopeId,
        seed: customSeed,
        variant,
        context: {
          fast,
          page: pathname,
          chapter_id: qs.get('chapter') || undefined,
          node_id: qs.get('node') || undefined
        }
      });
      setVariant((v) => v + 1);
      setResult({
        scope: scopeId,
        provider: res.provider,
        fields: res.fields,
        applied: false
      });
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const applyGenerated = async () => {
    if (!result || !pid || result.applied) return;
    setApplying(true);
    try {
      const { scope, fields } = result;
      let undoId = null;

      if (scope === 'entity_pack' && Array.isArray(fields.entities)) {
        const r = await api.post(`/api/p/${pid}/lore/batch`, { entities: fields.entities });
        undoId = r.undoId;
        notify(`Added ${r.createdCount} entries to ${activeProject?.index_label || 'Reference Index'}.`);
      } else if (scope === 'chapter_slate' && Array.isArray(fields.chapters)) {
        const r = await api.post(`/api/p/${pid}/chapters/batch`, { chapters: fields.chapters });
        undoId = r.undoId;
        notify(`Appended ${r.chapters.length} chapters to volume.`, { undoId });
      } else if (scope === 'beat_sheet') {
        const qs = new URLSearchParams(location.search);
        const ov = await api.get(`/api/p/${pid}/overview`);
        const chId = qs.get('chapter') || ov.chapters?.[ov.chapters.length - 1]?.id;
        if (chId) {
          const r = await api.post(`/api/p/${pid}/beats/auto-suite`, { chapter_id: chId, seed, fast: true });
          undoId = r.undoId;
          notify(`Applied ${r.beats.length}-beat causal sequence.`, { undoId });
        }
      } else if (scope === 'rule') {
        const r = await api.post(`/api/p/${pid}/rules`, fields);
        undoId = r.undoId;
        notify(`Registered continuity law "${r.rule.name}".`, { undoId });
      } else if (scope === 'source') {
        const r = await api.post(`/api/p/${pid}/sources`, fields);
        undoId = r.undoId;
        notify(`Indexed dossier "${r.source.title}" into FTS5.`, { undoId });
      } else if (scope === 'arc') {
        const r = await api.post(`/api/p/${pid}/arcs`, fields);
        undoId = r.undoId;
        notify(`Registered story arc "${r.arc.title}".`, { undoId });
      } else if (scope === 'syllabus_suite') {
        const r = await api.post(`/api/p/${pid}/syllabus/auto-suite`, { seed, fast: true });
        undoId = r.undoId;
        notify(`Built prerequisite sequence (${r.nodes.length} units).`, { undoId });
      } else if (scope === 'lesson_node') {
        const r = await api.post(`/api/p/${pid}/syllabus/node`, fields);
        undoId = r.undoId;
        notify(`Added syllabus unit "${r.node.title}".`, { undoId });
      } else if (scope === 'assessment') {
        const assData = await api.get(`/api/p/${pid}/assessment`);
        const nid = assData.nodes?.[0]?.id;
        if (!nid) throw new Error('Create at least one syllabus unit before adding an assessment.');
        const r = await api.post(`/api/p/${pid}/assessment/create`, { node_id: nid, ...fields });
        undoId = r.undoId;
        notify('Added Safe-Math verified assessment.', { undoId });
      }

      await refreshMe(pid);
      bumpUndoEpoch();
      setResult((cur) => (cur ? { ...cur, applied: true } : null));
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setApplying(false);
    }
  };

  return (
    <AnimatePresence>
      {copilotOpen && (
        <motion.div
          className="copilot-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => { if (e.target === e.currentTarget) setCopilotOpen(false); }}
        >
          <motion.aside
            className="copilot-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Writing Assistant"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={IOS_SHEET_SPRING}
          >
            <div className="copilot-head">
              <div className="row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <Command size={18} weight="bold" style={{ color: 'var(--rail-gold)' }} />
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rail-gold)' }}>
                      Writing Assistant
                    </div>
                    <div style={{ fontFamily: 'var(--serif)', fontSize: 18, fontWeight: 600 }}>
                      {activeProject ? activeProject.title : 'Studio Actions'}
                    </div>
                  </div>
                </div>
                <button type="button" className="btn btn-xs btn-ghost" style={{ color: 'var(--rail-ink)' }} onClick={() => setCopilotOpen(false)}>
                  <X size={15} />
                </button>
              </div>

              <div className="row" style={{ marginTop: 10 }}>
                <span style={{ fontSize: 11.5, color: 'var(--rail-muted)' }}>
                  Execution mode
                </span>
                <div className="spring-seg-bar" style={{ background: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.14)' }}>
                  <button
                    type="button"
                    className={`spring-seg-btn ${fast ? 'active' : ''}`}
                    style={{ color: fast ? 'var(--ink)' : 'var(--rail-muted)', padding: '2px 8px', fontSize: 11 }}
                    onClick={() => setFast(true)}
                  >
                    {fast && <motion.span layoutId="copilot-speed" className="spring-seg-thumb" transition={IOS_SPRING} />}
                    <Lightning size={10} weight="duotone" /> Preset
                  </button>
                  <button
                    type="button"
                    className={`spring-seg-btn ${!fast ? 'active' : ''}`}
                    style={{ color: !fast ? 'var(--ink)' : 'var(--rail-muted)', padding: '2px 8px', fontSize: 11 }}
                    onClick={() => setFast(false)}
                  >
                    {!fast && <motion.span layoutId="copilot-speed" className="spring-seg-thumb" transition={IOS_SPRING} />}
                    <Cpu size={10} weight="duotone" /> Model
                  </button>
                </div>
              </div>
            </div>

            <div className="copilot-body">
              <div className="stack" style={{ gap: 6 }}>
                <label style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-soft)' }}>
                  Creative seed or structural constraint (optional)
                </label>
                <div className="ai-composer-bar">
                  <AnimatedSuggestionInput
                    className="ai-composer-input"
                    value={seed}
                    onChange={(e) => setSeed(e.target.value)}
                    suggestions={COPILOT_SUGGESTIONS}
                    intervalMs={2900}
                    acceptOnTab
                    inputStyle={{ width: '100%' }}
                  />
                </div>
              </div>

              {/* Generated Artifact Preview & 1-Click Apply */}
              <AnimatePresence mode="popLayout">
                {result && (
                  <motion.div
                    key={`${result.scope}-${variant}`}
                    initial={{ opacity: 0, y: 10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={IOS_SPRING}
                    className="ai-composer-card"
                  >
                    <div className="row">
                      <StatusDot tone="active" label={`Suggestion · ${result.scope.replace(/_/g, ' ')}`} />
                      {result.provider && <span className="mini">{result.provider}</span>}
                    </div>

                    {result.scope === 'gate_repair' && (
                      <div className="mini" style={{ color: 'var(--ink)' }}>
                        <strong>Verdict: {result.status}</strong> — {result.summary}
                      </div>
                    )}

                    {result.scope === 'entity_pack' && (result.fields?.entities || []).map((e, i) => (
                      <div key={i} style={{ padding: '7px 9px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <div className="row">
                          <strong style={{ fontSize: 12.5 }}>{e.canonical_name}</strong>
                          <span className="pill">{e.kind} · {e.fact_predicate}={e.fact_value}</span>
                        </div>
                        <div className="mini" style={{ marginTop: 2 }}>{e.summary}</div>
                      </div>
                    ))}

                    {result.scope === 'chapter_slate' && (result.fields?.chapters || []).map((c, i) => (
                      <div key={i} style={{ padding: '7px 9px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <strong style={{ fontSize: 12.5 }}>Ch {c.story_position}: {c.title}</strong>
                        <div className="mini">{c.location} · POV: {c.pov} · {c.target_words}w</div>
                      </div>
                    ))}

                    {result.scope === 'beat_sheet' && (result.fields?.beats || []).map((b, i) => (
                      <div key={i} style={{ padding: '6px 9px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <div className="row">
                          <span className="causal-tag">{b.causality}</span>
                          <span className="mini">Tension {b.target_tension}/10</span>
                        </div>
                        <strong style={{ fontSize: 12, display: 'block', marginTop: 2 }}>{b.title}</strong>
                        <div className="mini">{b.detail}</div>
                      </div>
                    ))}

                    {result.scope === 'rule' && (
                      <div style={{ padding: '8px 10px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <div className="row">
                          <strong>{result.fields?.name}</strong>
                          <span className="pill pill-walnut">{result.fields?.severity} · {result.fields?.rule_mode}</span>
                        </div>
                        <div className="mini" style={{ marginTop: 3 }}>{result.fields?.description}</div>
                      </div>
                    )}

                    {result.scope === 'source' && (
                      <div style={{ padding: '8px 10px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <strong>{result.fields?.title}</strong>
                        <div className="mini">{result.fields?.kind} · {result.fields?.locator}</div>
                        <div className="mini" style={{ marginTop: 4, fontFamily: 'var(--serif)', color: 'var(--ink)' }}>“{result.fields?.excerpt}”</div>
                      </div>
                    )}

                    {result.scope === 'arc' && (
                      <div style={{ padding: '8px 10px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <strong>{result.fields?.title}</strong>
                        <div className="mini">Ch {result.fields?.introduced_at} → Unlocks Ch {result.fields?.payoff_unlock_at}</div>
                        <div className="mini">Bans early: {result.fields?.forbidden_terms}</div>
                      </div>
                    )}

                    {(result.scope === 'syllabus_suite' || result.scope === 'lesson_node') && (
                      (result.fields?.nodes || [result.fields]).map((n, i) => (
                        <div key={i} style={{ padding: '7px 9px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                          <strong style={{ fontSize: 12.5 }}>{n?.title}</strong>
                          <div className="mini">{n?.grade_band} · {n?.objective}</div>
                        </div>
                      ))
                    )}

                    {result.scope === 'assessment' && (
                      <div style={{ padding: '8px 10px', borderRadius: 4, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                        <strong style={{ fontSize: 12.5 }}>{result.fields?.prompt}</strong>
                        <div className="mini" style={{ fontFamily: 'var(--mono)', marginTop: 3 }}>
                          {result.fields?.expression} = {result.fields?.answer_key}
                        </div>
                        <div className="mini">Alt: {result.fields?.a11y_alt}</div>
                      </div>
                    )}

                    {result.scope !== 'gate_repair' && (
                      <div className="actions" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                        <button type="button" className="btn btn-xs" onClick={() => runAction(result.scope)} disabled={busy}>
                          Another Variation
                        </button>
                        {result.applied ? (
                          <span className="pill pill-sage"><CheckCircle size={12} weight="fill" /> Applied to Workspace</span>
                        ) : (
                          <button type="button" className="btn btn-sm btn-primary" onClick={applyGenerated} disabled={applying}>
                            {applying ? 'Applying…' : 'Apply to Workspace'} <ArrowRight size={12} />
                          </button>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Context-Aware Generative Actions List */}
              <div className="stack" style={{ gap: 7 }}>
                <div className="eyebrow" style={{ margin: 0 }}>Suggested actions</div>
                {contextActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <motion.button
                      whileHover={{ x: 2 }}
                      whileTap={{ scale: 0.985 }}
                      key={act.id}
                      type="button"
                      disabled={busy}
                      onClick={() => runAction(act.id)}
                      className="card card-tight"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        textAlign: 'left',
                        cursor: 'pointer',
                        background: 'var(--surface-elevated)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <Icon size={18} weight="duotone" style={{ color: 'var(--walnut)', marginTop: 2, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 12.75, color: 'var(--ink)' }}>{act.label}</div>
                          <div className="mini">{act.desc}</div>
                        </div>
                      </div>
                      <ArrowRight size={13} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
