import React, { useEffect, useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { BookMarked, Plus, Trash2, Power, Compass, Cpu } from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { RuleEditorCard, RuleBlueprintShelf, detectLens } from '../components/RuleStudio';
import { GenerativeComposer, SpringCollapse } from '../components/MotionPrimitives';
import { StatusDot } from '../components/DesignSystem';
import { LiquidHorizonNav, LiquidChamberStage, ChamberFlowFooter } from '../components/BotanicalMotion';

const EMPTY_RULE = {
  name: '',
  rule_mode: 'world_invariant',
  severity: 'REVIEW',
  target_predicate: 'status',
  blocked_values: '',
  tier_order: '',
  trigger_verbs: '',
  unlock_chapter: 5,
  forbidden_phrase: '',
  description: ''
};

export default function RulesPage() {
  const { pid } = useParams();
  const { ruleCatalog, notify, refreshMe, undoEpoch } = useStudio();
  const [data, setData] = useState(null);
  const [chamber, setChamber] = useState('laws'); // 'laws' | 'ontology' | 'studio'
  const [draftRule, setDraftRule] = useState(EMPTY_RULE);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [compileConcept, setCompileConcept] = useState('');

  const load = async () => {
    try {
      const res = await api.get(`/api/p/${pid}/rules`);
      setData(res);
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  useEffect(() => { load(); }, [pid, undoEpoch]);

  const lens = useMemo(
    () => detectLens(ruleCatalog.lenses, `${data?.project?.title || ''} ${data?.project?.subtitle || ''}`, data?.project?.domain || 'narrative'),
    [ruleCatalog.lenses, data]
  );

  const canManage = data && ['Owner', 'Reviewer'].includes(data.role);

  const registerRule = async (e) => {
    e.preventDefault();
    if (!draftRule.name.trim()) return;
    setSaving(true);
    try {
      const res = await api.post(`/api/p/${pid}/rules`, draftRule);
      setDraftRule(EMPTY_RULE);
      setChamber('laws');
      notify(`Registered rule "${res.rule.name}".`, { undoId: res.undoId, onUndo: () => load() });
      await load();
      refreshMe(pid);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleRule = async (rid) => {
    try {
      const res = await api.post(`/api/p/${pid}/rules/${rid}/toggle`, {});
      notify('Rule status updated.', { undoId: res.undoId, onUndo: () => load() });
      await load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const deleteRule = async (rid) => {
    try {
      const res = await api.post(`/api/p/${pid}/rules/${rid}/delete`, {});
      notify('Removed continuity rule.', { undoId: res.undoId, onUndo: () => load() });
      await load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  if (!data) return <StudioShell breadcrumb="Story Rules"><div className="card">Loading Continuity Laws…</div></StudioShell>;

  const rules = data.rules || [];
  const enabledCount = rules.filter((r) => r.enabled).length;
  const blockingCount = rules.filter((r) => r.enabled && r.severity === 'BLOCKING').length;
  const ontology = data.ontology || [];

  const steps = [
    { id: 'laws', num: '01', label: 'Active Canon Laws', summary: `${enabledCount} active · ${blockingCount} strict`, done: enabledCount > 0 },
    { id: 'ontology', num: '02', label: 'Ontology Compiler', summary: ontology.length ? `${ontology.length} entity types` : '5 Primitive Laws', done: ontology.length > 0 },
    { id: 'studio', num: '03', label: 'New Rule Studio', summary: `${ruleCatalog.rules.length} templates · ${lens.label}`, done: Boolean(draftRule.name.trim()) }
  ];

  return (
    <StudioShell docMode breadcrumb="Story Rules">
      <div className="page-head">
        <div>
          <div className="eyebrow">Continuity Governance</div>
          <h1>Story Rules</h1>
          <p>Falsifiable standing laws that guard character states, epistemic boundaries, power tiers, and style.</p>
        </div>
        <div className="actions">
          <Link to={`/p/${pid}/saga`} className="btn btn-sm btn-secondary">
            <Compass size={13} /> Saga Horizon ({data.sagaSettings?.profile?.shortLabel || 'Long-Form'})
          </Link>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setChamber('studio')}>
            <Plus size={13} /> Compose Rule
          </button>
        </div>
      </div>

      <LiquidHorizonNav
        id="rules-chambers"
        steps={steps}
        activeId={chamber}
        onSelect={setChamber}
      />

      <LiquidChamberStage stageKey={chamber}>
        {/* CHAMBER 01 · ACTIVE CANON LAWS */}
        {chamber === 'laws' && (
          <div className="stack" style={{ gap: 14 }}>
            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rule &amp; Invariant</th>
                    <th>Mechanism</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r) => {
                    const cfg = r.parsedConfig || {};
                    return (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.name}</strong>
                          <div className="mini" style={{ marginTop: 2 }}>{r.description}</div>
                          {!cfg.isCore && (
                            <div className="mini" style={{ marginTop: 4, color: 'var(--c-signal)' }}>
                              {cfg.primitive && <span className="pill pill-sage" style={{ marginRight: 6 }}>{cfg.primitive}</span>}
                              {cfg.mode === 'state_gate' && `IF ${cfg.target_predicate} ∈ [${cfg.blocked_values}] → blocks [${cfg.trigger_verbs}]`}
                              {cfg.mode === 'progression_cap' && `Tier cap on ${cfg.target_predicate}${cfg.tier_order ? ` (${cfg.tier_order})` : ''}`}
                              {cfg.mode === 'chapter_lock' && `Locked until Ch ${cfg.unlock_chapter}`}
                              {cfg.mutate_clause && ` · ${cfg.mutate_clause}`}
                              {cfg.forbidden_phrase && ` · Bans: "${cfg.forbidden_phrase}"`}
                            </div>
                          )}
                        </td>
                        <td><span className="pill">{cfg.isCore ? r.predicate_type : (cfg.modeLabel || 'Custom')}</span></td>
                        <td><StatusDot tone={r.severity === 'BLOCKING' ? 'warn' : 'neutral'} label={r.severity === 'BLOCKING' ? 'Strict' : 'Advisory'} /></td>
                        <td><StatusDot tone={r.enabled ? 'ok' : 'neutral'} label={r.enabled ? 'Enabled' : 'Disabled'} /></td>
                        <td>
                          <div className="actions" style={{ gap: 5 }}>
                            <button type="button" className="btn btn-xs" disabled={!canManage} onClick={() => toggleRule(r.id)}>
                              <Power size={11} /> {r.enabled ? 'Disable' : 'Enable'}
                            </button>
                            {r.predicate_type === 'custom_lexical' && (
                              <button type="button" className="btn btn-xs btn-danger" disabled={!canManage} onClick={() => deleteRule(r.id)}>
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ChamberFlowFooter
              steps={steps}
              activeId={chamber}
              onSelect={setChamber}
              statusText={`${enabledCount} of ${rules.length} standing rules active`}
            />
          </div>
        )}

        {/* CHAMBER 02 · ADAPTIVE ONTOLOGY COMPILER */}
        {chamber === 'ontology' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div>
              <div className="eyebrow" style={{ margin: 0 }}>Chamber 02 · Neuro-Symbolic Compiler</div>
              <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                Adaptive Continuity Ontology &amp; 5 Universal Primitives
              </h2>
              <div className="mini" style={{ marginTop: 3 }}>
                Compiles 3–6 domain-native Entity Types and falsifiable <code>WHEN → REQUIRE → MUTATE</code> Standing Rules across <code>STATE_PRECONDITION</code>, <code>EPISTEMIC_BOUNDARY</code>, <code>CONSERVATION_BUDGET</code>, <code>TEMPORAL_CAUSAL</code>, and <code>STYLE_CONTRACT</code>.
              </div>
            </div>

            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: '1 1 280px' }}
                value={compileConcept}
                onChange={(e) => setCompileConcept(e.target.value)}
                placeholder="Optional world lore, magic/tech cost, or syllabus notes to guide compilation…"
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canManage || compiling}
                onClick={async () => {
                  setCompiling(true);
                  try {
                    const res = await api.post(`/api/p/${pid}/rules/compile-adaptive`, {
                      concept: compileConcept,
                      apply: true
                    });
                    notify(`Compiled ${res.ontology?.length || 0} ontology types and ${res.added_rule_count || 0} standing rules.`, {
                      undoId: res.undoId,
                      onUndo: load
                    });
                    await load();
                    refreshMe(pid);
                  } catch (err) {
                    notify(err.message, { type: 'error' });
                  } finally {
                    setCompiling(false);
                  }
                }}
              >
                <Cpu size={13} /> {compiling ? 'Compiling…' : 'Compile Ontology & Laws'}
              </button>
            </div>

            {ontology.length > 0 ? (
              <div className="grid-2">
                {ontology.map((ont) => (
                  <div key={ont.id} className="event-plan-card" style={{ background: 'var(--c-canvas)' }}>
                    <div className="row">
                      <strong>{ont.entity_type}</strong>
                      <span className="pill pill-sage">{ont.category_hint}</span>
                    </div>
                    <div className="mini" style={{ marginTop: 5 }}>
                      Tracked fields: <code>{(ont.tracked_fields || []).join(', ')}</code>
                    </div>
                    <div className="mini" style={{ marginTop: 2 }}>
                      Valid states: {(ont.valid_states || []).join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="event-plan-card" style={{ background: 'var(--c-canvas)' }}>
                <span className="mini">No custom ontology compiled yet. Click “Compile Ontology &amp; Laws” above to generate domain-tailored entity tracking and standing invariants.</span>
              </div>
            )}

            <ChamberFlowFooter
              steps={steps}
              activeId={chamber}
              onSelect={setChamber}
              statusText={`${ontology.length} tracked entity class(es)`}
            />
          </section>
        )}

        {/* CHAMBER 03 · NEW RULE STUDIO & TEMPLATES */}
        {chamber === 'studio' && (
          <section className="card stack" style={{ gap: 15 }}>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>Chamber 03 · Custom Invariant Builder</div>
                <h2 style={{ margin: '3px 0 0', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 21 }}>
                  Compose a New Standing Rule
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setCatalogOpen((v) => !v)}
              >
                <BookMarked size={13} />
                <span>{catalogOpen ? 'Hide Templates ▴' : `Browse Templates (${ruleCatalog.rules.length}) ▾`}</span>
              </button>
            </div>

            <SpringCollapse open={catalogOpen}>
              <RuleBlueprintShelf
                open={catalogOpen}
                onClose={() => setCatalogOpen(false)}
                defaultGenre={lens.key}
                onPick={(bp) => {
                  setDraftRule({ ...EMPTY_RULE, ...bp });
                  setCatalogOpen(false);
                  notify(`Loaded template "${bp.name}"`);
                }}
              />
            </SpringCollapse>

            <GenerativeComposer
              compact
              eyebrow="Plain-Language Rule Synthesis"
              placeholder="Describe an invariant (e.g. 'Broken relics cannot be wielded', 'Lock traitor twist until Chapter 6')…"
              presets={[
                ['Status Precondition', 'broken or missing items cannot be wielded or unlocked'],
                ['Tier / Realm Cap', 'novice initiates cannot cast high-circle techniques'],
                ['Twist Chapter Lock', 'keep mastermind reveal locked until chapter 6'],
                ['Style Guard', 'forbid modern slang and melodramatic cliches']
              ]}
              actionLabel="Synthesize"
              onGenerate={async (s, fast) => {
                try {
                  const res = await api.post(`/api/p/${pid}/ai/ideate`, {
                    scope: 'rule',
                    seed: s,
                    variant: Math.floor(Math.random() * 10),
                    context: { fast, domain: data.project.domain, genre_hint: lens.label }
                  });
                  if (res.fields) {
                    setDraftRule((cur) => ({ ...cur, ...res.fields }));
                    notify(`Synthesized "${res.fields.name || 'standing rule'}".`);
                  }
                } catch (err) {
                  notify(err.message, { type: 'error' });
                }
              }}
            />

            <form onSubmit={registerRule} className="stack">
              <RuleEditorCard
                index={rules.length}
                rule={draftRule}
                lens={lens}
                onChange={setDraftRule}
                ideateUrl={`/api/p/${pid}/ai/ideate`}
                domain={data.project.domain}
              />
              <ChamberFlowFooter
                steps={steps}
                activeId={chamber}
                onSelect={setChamber}
                finalActions={
                  <button type="submit" className="btn btn-primary" disabled={!canManage || saving}>
                    <Plus size={13} /> {saving ? 'Registering…' : 'Register Standing Rule'}
                  </button>
                }
              />
            </form>
          </section>
        )}
      </LiquidChamberStage>
    </StudioShell>
  );
}
