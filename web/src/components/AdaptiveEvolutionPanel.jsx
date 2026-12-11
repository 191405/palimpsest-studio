import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, RefreshCw, ShieldCheck, GitBranch } from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import { DisclosureSection } from './DesignSystem';

export default function AdaptiveEvolutionPanel({ pid, entities = [], activeChapterId = '' }) {
  const { notify } = useStudio();
  const [evo, setEvo] = useState({ relations: [], chronicles: [], proposals: { proposedRules: [] } });
  const [compiling, setCompiling] = useState(false);
  const [relForm, setRelForm] = useState({
    from_entity_id: '',
    to_entity_id: '',
    relation_type: 'rival',
    trust_score: 0,
    notes: ''
  });

  const loadEvolution = useCallback(async () => {
    try {
      const q = activeChapterId ? `?chapter=${encodeURIComponent(activeChapterId)}` : '';
      const res = await api.get(`/api/p/${pid}/evolution${q}`);
      setEvo(res);
    } catch { }
  }, [pid, activeChapterId]);

  useEffect(() => {
    loadEvolution();
  }, [loadEvolution]);

  const addRelation = async (e) => {
    e.preventDefault();
    if (!relForm.from_entity_id || !relForm.to_entity_id) return;
    try {
      const res = await api.post(`/api/p/${pid}/relations`, relForm);
      setEvo((prev) => ({ ...prev, relations: res.relations }));
      setRelForm((prev) => ({ ...prev, notes: '' }));
      notify('Recorded relationship in Continuity Graph.');
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const removeRelation = async (rid) => {
    try {
      const res = await api.post(`/api/p/${pid}/relations/${rid}/delete`, {});
      setEvo((prev) => ({ ...prev, relations: res.relations }));
      notify('Removed relationship.');
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const compileChronicles = async () => {
    setCompiling(true);
    try {
      const res = await api.post(`/api/p/${pid}/chronicles/compile`, {});
      setEvo((prev) => ({ ...prev, chronicles: res.chronicles }));
      notify(`Compiled ${res.chronicles.length} long-horizon chronicle(s).`);
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setCompiling(false);
    }
  };

  const promoteRule = async (prop) => {
    try {
      await api.post(`/api/p/${pid}/evolution/promote-rule`, prop);
      notify(`Promoted "${prop.name}" to active standing rules.`);
      loadEvolution();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const proposedRules = evo.proposals?.proposedRules || [];

  return (
    <div style={{ marginTop: 16 }}>
      <DisclosureSection
        icon={GitBranch}
        title="Adaptive Continuity · Relationships, Arc Chronicles & Emergent Rules"
        summary={`${evo.relations.length} relationship(s) · ${evo.chronicles.length} chronicle(s) · ${proposedRules.length} emergent rule proposal(s)`}
        defaultOpen={false}
      >
        <div className="split-grid" style={{ gap: 14 }}>
          {/* Directed Relationship & Grudge Graph */}
          <div className="stack" style={{ gap: 10 }}>
            <div className="eyebrow" style={{ margin: 0 }}>Relationship &amp; Grudge Graph</div>
            {evo.relations.length === 0 ? (
              <div className="mini">No relationships recorded yet. Link characters or factions to preserve loyalties, grudges, and trust scores across hundreds of chapters.</div>
            ) : (
              <div className="stack" style={{ gap: 6 }}>
                {evo.relations.map((r) => (
                  <div key={r.id} className="row" style={{ padding: '7px 10px', borderRadius: 'var(--radius-md)', background: 'var(--well)', border: '1px solid var(--line)' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                        {r.from_name} → {r.to_name}{' '}
                        <span className="pill" style={{ marginLeft: 4 }}>{r.relation_type}</span>{' '}
                        <span className={`pill ${r.trust_score >= 0 ? 'pill-sage' : 'pill-bronze'}`}>
                          Trust {r.trust_score >= 0 ? '+' : ''}{r.trust_score}
                        </span>
                      </div>
                      {r.notes && <div className="mini" style={{ marginTop: 2 }}>{r.notes}</div>}
                    </div>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => removeRelation(r.id)} title="Remove">
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {entities.length >= 2 && (
              <form onSubmit={addRelation} className="card card-tight stack" style={{ gap: 8, background: 'var(--c-canvas)' }}>
                <div className="grid-2" style={{ gap: 6 }}>
                  <select className="input" required value={relForm.from_entity_id} onChange={(e) => setRelForm({ ...relForm, from_entity_id: e.target.value })}>
                    <option value="">From entry…</option>
                    {entities.map((e) => <option key={e.id} value={e.id}>{e.canonical_name}</option>)}
                  </select>
                  <select className="input" required value={relForm.to_entity_id} onChange={(e) => setRelForm({ ...relForm, to_entity_id: e.target.value })}>
                    <option value="">To entry…</option>
                    {entities.map((e) => <option key={e.id} value={e.id}>{e.canonical_name}</option>)}
                  </select>
                </div>
                <div className="grid-2" style={{ gap: 6 }}>
                  <input className="input" value={relForm.relation_type} onChange={(e) => setRelForm({ ...relForm, relation_type: e.target.value })} placeholder="Relationship (ally, rival, master, debt…)" />
                  <input className="input" type="number" min={-10} max={10} value={relForm.trust_score} onChange={(e) => setRelForm({ ...relForm, trust_score: Number(e.target.value) || 0 })} placeholder="Trust (-10 to +10)" />
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <input className="input" style={{ flex: 1 }} value={relForm.notes} onChange={(e) => setRelForm({ ...relForm, notes: e.target.value })} placeholder="Context or unresolved grudge/vow…" />
                  <button type="submit" className="btn btn-xs btn-primary"><Plus size={12} /> Link</button>
                </div>
              </form>
            )}
          </div>

          {/* 10-Chapter Arc Chronicles & Emergent Rule Proposals */}
          <div className="stack" style={{ gap: 12 }}>
            <div className="stack" style={{ gap: 8 }}>
              <div className="row">
                <span className="eyebrow" style={{ margin: 0 }}>Long-Horizon Arc &amp; Volume Chronicles</span>
                <button type="button" className="btn btn-xs btn-secondary" disabled={compiling} onClick={compileChronicles}>
                  <RefreshCw size={11} /> {compiling ? 'Compiling…' : 'Compile Chronicles'}
                </button>
              </div>
              {evo.chronicles.length === 0 ? (
                <div className="mini">Click Compile Chronicles to roll up chapters into 10-chapter Arc Chronicles &amp; 50-chapter Volume Chronicles for 500-chapter recall.</div>
              ) : (
                evo.chronicles.map((c) => (
                  <div key={c.id} className="event-plan-card" style={{ background: 'var(--c-canvas)', padding: '8px 10px' }}>
                    <strong style={{ fontSize: 12 }}>{c.title}</strong>
                    <div className="mini" style={{ marginTop: 3 }}>{c.summary}</div>
                  </div>
                ))
              )}
            </div>

            {proposedRules.length > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                <span className="eyebrow" style={{ margin: 0 }}>Emergent Mechanics Detected in Latest Draft</span>
                {proposedRules.map((p) => (
                  <div key={p.id} className="event-plan-card stack" style={{ gap: 6, background: 'var(--c-canvas)', padding: '9px 11px' }}>
                    <div className="row">
                      <strong style={{ fontSize: 12 }}>{p.name}</strong>
                      <button type="button" className="btn btn-xs btn-primary" onClick={() => promoteRule(p)}>
                        <ShieldCheck size={11} /> Promote to Rule
                      </button>
                    </div>
                    <div className="mini">{p.description}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DisclosureSection>
    </div>
  );
}
