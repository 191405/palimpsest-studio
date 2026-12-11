import React, { useEffect, useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Plus, ArrowRight, RotateCcw, Trash2, X, BookMarked, HelpCircle, Search, Edit3, Check, Layers, BookOpen
} from 'lucide-react';
import { api } from '../api';
import { useStudio } from '../context/StudioContext';
import StudioShell from '../components/StudioShell';
import { StatusDot } from '../components/DesignSystem';
import { SpringSegBar } from '../components/MotionPrimitives';
import { LiquidHorizonNav, LiquidChamberStage } from '../components/BotanicalMotion';
import { PalimpsestHeroVesselCanvas, PalimpsestMiniVessel } from '../components/PalimpsestVesselArt';
import { normalizeUnitSingular } from '../components/StoryNovelSetupBuilder';
import AnimatedSuggestionInput from '../components/AnimatedSuggestionInput';
import { CausticSpecimenCard, StrataReveal, MENISCUS_SPRING } from '../components/PalimpsestMotionEngine';

const SHELF_SEARCH_SUGGESTIONS = [
  'Filter by title, subtitle, or genre…',
  'Try searching "Light Novel" or "Web Novel"…',
  'Try searching "UI", "OAU", or course code (e.g. CSC 201)…',
  'Try searching "Mystery", "Biography", or "Essays"…'
];

function computeProjectVesselFill(pr) {
  if (!pr) return 0.55;
  const sections = Number(pr.chapter_count || pr.node_count || 1);
  const rules = Number(pr.rule_count || 1);
  const rev = Number(pr.canonical_revision || 1);
  const raw = 0.36 + Math.min(0.32, sections * 0.055) + Math.min(0.14, rules * 0.025) + Math.min(0.10, rev * 0.015);
  return Math.max(0.38, Math.min(0.92, raw));
}

export default function ShelfPage() {
  const { user, refreshMe, notify, undoEpoch, isDark } = useStudio();
  const [projects, setProjects] = useState([]);
  const [heroExcerpt, setHeroExcerpt] = useState('');
  const [loading, setLoading] = useState(true);
  const [chamber, setChamber] = useState('active'); // 'active' | 'all'
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [query, setQuery] = useState('');
  const [domainFilter, setDomainFilter] = useState('all');

  const [renamingId, setRenamingId] = useState('');
  const [renameForm, setRenameForm] = useState({ title: '', subtitle: '', unit_label: 'Chapter', index_label: 'Reference Index' });

  const [manageProj, setManageProj] = useState(null);
  const [restartTitle, setRestartTitle] = useState('');
  const [keepWorld, setKeepWorld] = useState(true);
  const [confirmDel, setConfirmDel] = useState(false);
  const navigate = useNavigate();

  const load = async () => {
    try {
      const shelfRes = await api.get('/api/shelf');
      setProjects(shelfRes.projects || []);
      setHeroExcerpt(shelfRes.heroExcerpt || '');
    } catch (err) {
      notify(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [undoEpoch]);

  const primary = projects[selectedIdx] || projects[0] || null;

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((pr) => {
      if (domainFilter === 'story' && pr.domain === 'curriculum') return false;
      if (domainFilter === 'curriculum' && pr.domain !== 'curriculum') return false;
      if (!q) return true;
      return (
        String(pr.title || '').toLowerCase().includes(q) ||
        String(pr.subtitle || '').toLowerCase().includes(q) ||
        String(pr.genre || '').toLowerCase().includes(q)
      );
    });
  }, [projects, query, domainFilter]);

  const projectEntryHref = (pr) => (pr.domain === 'curriculum' ? `/p/${pr.id}/syllabus` : `/p/${pr.id}/manuscript`);

  const startInlineRename = (pr) => {
    setRenamingId(pr.id);
    setRenameForm({
      title: pr.title || '',
      subtitle: pr.subtitle || '',
      unit_label: normalizeUnitSingular(pr.unit_label || 'Chapter'),
      index_label: pr.index_label || 'Reference Index'
    });
  };

  const saveInlineRename = async (e) => {
    e.preventDefault();
    if (!renamingId || !renameForm.title.trim()) return;
    try {
      await api.post(`/api/p/${renamingId}/taxonomy`, {
        ...renameForm,
        unit_label: normalizeUnitSingular(renameForm.unit_label)
      });
      setRenamingId('');
      await refreshMe();
      await load();
      notify('Updated project naming & labels.');
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const handleRestart = async (e) => {
    e.preventDefault();
    if (!manageProj) return;
    try {
      const res = await api.post(`/api/p/${manageProj.id}/restart`, { new_title: restartTitle, keep_world: keepWorld });
      notify(`Reset "${res.project.title}".`);
      setManageProj(null);
      await refreshMe();
      await load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const handleDelete = async (e) => {
    e.preventDefault();
    if (!manageProj || !confirmDel) return;
    try {
      const res = await api.post(`/api/p/${manageProj.id}/delete`, { confirm_delete: '1' });
      notify(`Deleted "${res.title}".`);
      setManageProj(null);
      setConfirmDel(false);
      await refreshMe();
      await load();
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const shelfChambers = [
    {
      id: 'active',
      num: '01',
      label: 'Manuscript Vessels',
      summary: primary ? primary.title : 'Active library',
      done: Boolean(primary)
    },
    {
      id: 'all',
      num: '02',
      label: `Index Table (${projects.length})`,
      summary: 'Search & manage',
      done: projects.length > 0
    }
  ];

  const primaryUnit = normalizeUnitSingular(primary?.unit_label || 'Chapter');
  const primaryIndex = primary?.index_label || 'Reference Index';

  return (
    <StudioShell breadcrumb="My Projects">
      <div className="page-head">
        <div>
          <div className="eyebrow">Writing Studio · {user?.name || 'Author'}</div>
          <h1>Manuscript Archive</h1>
          <p>Novels, serials, biographies, essays, and courses — each preserved in its own living continuity vessel.</p>
        </div>
        <div className="actions">
          <Link to="/guide" className="btn btn-sm btn-subtle"><HelpCircle size={13} /> Studio Guide</Link>
          <Link to="/setup" className="btn btn-sm btn-primary"><Plus size={13} /> New Project</Link>
        </div>
      </div>

      {loading ? (
        <div className="card">Loading projects…</div>
      ) : projects.length === 0 ? (
        <section className="pavilion-hero-spread">
          <div className="pavilion-hero-art">
            <PalimpsestHeroVesselCanvas isDark={isDark} compact />
          </div>
          <div className="pavilion-hero-body">
            <div>
              <div className="eyebrow">01 · First Manuscript</div>
              <h2 style={{ margin: '6px 0 10px', fontFamily: 'var(--display)', fontWeight: 400, fontSize: 25, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Begin Your First Book
              </h2>
              <p className="mini" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.75, maxWidth: 520 }}>
                Configure your point of view, custom unit labels, character roster (roles, biology, and initial impressions), opening beats, and standing continuity rules inside a serene writing studio.
              </p>
            </div>
            <div className="actions" style={{ gap: 10 }}>
              <Link to="/setup" className="btn btn-primary">
                <Plus size={13} />
                <span>Create First Project</span>
              </Link>
              <Link to="/walkthrough" className="btn btn-secondary">
                <BookMarked size={13} />
                <span>Quick Walkthrough</span>
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <div className="stack" style={{ gap: 18 }}>
          {projects.length > 1 && (
            <LiquidHorizonNav
              id="shelf-view-tabs"
              steps={shelfChambers}
              activeId={chamber}
              onSelect={setChamber}
            />
          )}

          <LiquidChamberStage stageKey={chamber}>
            {chamber === 'active' ? (
              <div className="stack" style={{ gap: 20 }}>
                {/* Featured Active Manuscript Vessel Spread */}
                {primary && (
                  <StrataReveal hairline>
                  <CausticSpecimenCard as="section" className="pavilion-hero-spread">
                    <div
                      className="pavilion-hero-art"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '24px 20px',
                        gap: 10
                      }}
                    >
                      <PalimpsestMiniVessel
                        size={146}
                        fillLevel={computeProjectVesselFill(primary)}
                        variant={primary.domain === 'curriculum' ? 'manuscript' : 'book'}
                        active
                      />
                      <div style={{ textAlign: 'center' }}>
                        <div className="eyebrow" style={{ margin: 0 }}>
                          {primary.genre || (primary.domain === 'curriculum' ? 'Course' : 'Manuscript')}
                        </div>
                        <div className="mini" style={{ fontFamily: 'var(--mono)', fontSize: 10.5, marginTop: 2 }}>
                          {primary.domain === 'curriculum'
                            ? `${primary.node_count || 0} lessons`
                            : `${primary.chapter_count || 1} ${primaryUnit.toLowerCase()}(s)`}
                          {' · '}
                          {primary.rule_count || 0} rule(s) · rev v{primary.canonical_revision || 1}
                        </div>
                      </div>
                    </div>

                    <div className="pavilion-hero-body">
                      {renamingId === primary.id ? (
                        <form onSubmit={saveInlineRename} className="stack" style={{ gap: 10 }}>
                          <div className="eyebrow" style={{ margin: 0 }}>Customize Book Title &amp; Terminology</div>
                          <div className="grid-2">
                            <div className="field">
                              <label>Book Title *</label>
                              <input
                                autoFocus
                                required
                                value={renameForm.title}
                                onChange={(e) => setRenameForm({ ...renameForm, title: e.target.value })}
                              />
                            </div>
                            <div className="field">
                              <label>Subtitle</label>
                              <input
                                value={renameForm.subtitle}
                                onChange={(e) => setRenameForm({ ...renameForm, subtitle: e.target.value })}
                                placeholder="Optional subtitle or volume"
                              />
                            </div>
                          </div>
                          {primary.domain !== 'curriculum' && (
                            <div className="grid-2">
                              <div className="field">
                                <label>Unit Noun (singular)</label>
                                <input
                                  value={renameForm.unit_label}
                                  onChange={(e) => setRenameForm({ ...renameForm, unit_label: e.target.value })}
                                  placeholder="Chapter, Essay, Part, Case…"
                                />
                              </div>
                              <div className="field">
                                <label>Reference Index Name</label>
                                <input
                                  value={renameForm.index_label}
                                  onChange={(e) => setRenameForm({ ...renameForm, index_label: e.target.value })}
                                  placeholder="Reference Index, Cast & Codex…"
                                />
                              </div>
                            </div>
                          )}
                          <div className="actions">
                            <button type="submit" className="btn btn-sm btn-primary"><Check size={13} /> Save Naming</button>
                            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRenamingId('')}>Cancel</button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div>
                            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                              <StatusDot tone="ok" label={primary.domain === 'curriculum' ? 'Active Course' : `Active Book · ${primaryUnit}s & ${primaryIndex}`} />
                              <div className="actions" style={{ gap: 4 }}>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-ghost"
                                  onClick={() => startInlineRename(primary)}
                                  title="Rename title, unit noun, or index label"
                                >
                                  <Edit3 size={12} /> Rename
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-ghost"
                                  onClick={() => {
                                    setManageProj(primary);
                                    setRestartTitle(primary.title);
                                    setConfirmDel(false);
                                  }}
                                >
                                  Manage
                                </button>
                              </div>
                            </div>

                            <h2 style={{ margin: '8px 0 4px', fontFamily: 'var(--serif)', fontWeight: 500, fontSize: 27 }}>
                              {primary.title}
                            </h2>
                            {primary.subtitle && (
                              <div className="mini" style={{ fontSize: 13, marginBottom: 8 }}>{primary.subtitle}</div>
                            )}

                            {selectedIdx === 0 && heroExcerpt ? (
                              <p
                                className="mini"
                                style={{
                                  margin: '10px 0 0',
                                  padding: '10px 13px',
                                  borderRadius: 'var(--radius-md)',
                                  background: 'var(--well)',
                                  borderLeft: '2.5px solid var(--c-signal)',
                                  fontFamily: 'var(--serif)',
                                  fontStyle: 'italic',
                                  fontSize: 13.5,
                                  lineHeight: 1.65,
                                  color: 'var(--ink-soft)'
                                }}
                              >
                                “{heroExcerpt}…”
                              </p>
                            ) : (
                              <p className="mini" style={{ margin: '10px 0 0', lineHeight: 1.65 }}>
                                Ready at the manuscript desk — manage characters, roles, biology, and {primaryUnit.toLowerCase()} beats inside {primaryIndex}.
                              </p>
                            )}
                          </div>

                          <div className="actions" style={{ gap: 8, flexWrap: 'wrap' }}>
                            <Link to={projectEntryHref(primary)} className="btn btn-primary">
                              <span>Continue Writing</span>
                              <ArrowRight size={13} />
                            </Link>
                            {primary.domain !== 'curriculum' && (
                              <>
                                <Link to={`/p/${primary.id}/lore`} className="btn btn-secondary">
                                  <BookOpen size={13} />
                                  <span>{primaryIndex}</span>
                                </Link>
                                <Link to={`/p/${primary.id}/architect`} className="btn btn-subtle">
                                  <Layers size={13} />
                                  <span>{primaryUnit} Outline</span>
                                </Link>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </CausticSpecimenCard>
                  </StrataReveal>
                )}

                {/* Vessel Collection Grid across All User Books */}
                <div className="card stack" style={{ gap: 14 }}>
                  <div className="row">
                    <span className="eyebrow" style={{ margin: 0 }}>
                      Your Manuscript Vessels ({projects.length})
                    </span>
                    <span className="mini">Click a vessel to inspect · Double-click to open</span>
                  </div>

                  <div className="vessel-specimen-grid cols-shelf">
                    {projects.map((pr, idx) => {
                      const active = idx === selectedIdx;
                      const uLbl = normalizeUnitSingular(pr.unit_label || 'Chapter');
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          className={`vessel-specimen-tile ${active ? 'is-active' : ''}`}
                          onClick={() => setSelectedIdx(idx)}
                          onDoubleClick={() => navigate(projectEntryHref(pr))}
                        >
                          <div className="vessel-specimen-inner">
                            <span className="vessel-specimen-code">
                              {String(idx + 1).padStart(2, '0')} · {(pr.genre || pr.domain || 'BOOK').slice(0, 16)}
                            </span>
                            <div className="vessel-cup-stage">
                              <span className="vessel-cup-glow" />
                              <PalimpsestMiniVessel
                                size={66}
                                fillLevel={computeProjectVesselFill(pr)}
                                variant={pr.domain === 'curriculum' ? 'manuscript' : idx % 2 === 0 ? 'book' : 'reference'}
                                active={active}
                              />
                            </div>
                            <span className="vessel-specimen-title">{pr.title}</span>
                            <span className="vessel-specimen-sub">
                              {pr.domain === 'curriculum'
                                ? `${pr.node_count || 0} lessons`
                                : `${pr.chapter_count || 1} ${uLbl.toLowerCase()}(s)`}
                            </span>
                          </div>
                          {active && (
                            <motion.span
                              layoutId="shelf-vessel-meniscus"
                              transition={MENISCUS_SPRING}
                              className="vessel-active-meniscus"
                            />
                          )}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      className="vessel-specimen-tile"
                      onClick={() => navigate('/setup')}
                      style={{
                        border: '1px dashed var(--line-strong)',
                        borderRadius: 'var(--radius-lg)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: 144
                      }}
                    >
                      <div className="vessel-specimen-inner" style={{ gap: 6 }}>
                        <Plus size={18} style={{ color: 'var(--c-signal)' }} />
                        <span className="vessel-specimen-code">New Vessel</span>
                        <span className="vessel-specimen-sub">Start book or course</span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Table & Search View */
              <div className="card stack" style={{ gap: 14 }}>
                <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <AnimatedSuggestionInput
                    leftIcon={<Search size={14} />}
                    wrapperStyle={{ flex: '1 1 240px' }}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    suggestions={SHELF_SEARCH_SUGGESTIONS}
                    intervalMs={2800}
                  />
                  <SpringSegBar
                    id="shelf-domain-filter"
                    size="sm"
                    value={domainFilter}
                    onChange={setDomainFilter}
                    options={[
                      ['all', `All (${projects.length})`],
                      ['story', 'Books'],
                      ['curriculum', 'Courses']
                    ]}
                  />
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Project</th>
                        <th>Type / Genre</th>
                        <th>Sections</th>
                        <th>Rules</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProjects.map((pr) => {
                        const uLbl = normalizeUnitSingular(pr.unit_label || 'Chapter');
                        return (
                          <tr key={pr.id}>
                            <td>
                              <Link to={projectEntryHref(pr)} style={{ fontWeight: 600, fontFamily: 'var(--serif)', fontSize: 15 }}>
                                {pr.title}
                              </Link>
                              {pr.subtitle && <div className="mini">{pr.subtitle}</div>}
                            </td>
                            <td className="mini">{pr.genre || pr.domain}</td>
                            <td className="mini">
                              {pr.domain === 'curriculum' ? `${pr.node_count || 0} lessons` : `${pr.chapter_count || 1} ${uLbl.toLowerCase()}(s)`}
                            </td>
                            <td className="mini">{pr.rule_count || 0}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="actions" style={{ justifyContent: 'flex-end', gap: 6 }}>
                                <Link to={projectEntryHref(pr)} className="btn btn-xs btn-primary">Open</Link>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-ghost"
                                  onClick={() => {
                                    setManageProj(pr);
                                    setRestartTitle(pr.title);
                                    setConfirmDel(false);
                                  }}
                                >
                                  Manage
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </LiquidChamberStage>
        </div>
      )}

      {/* Manage / Reset / Delete Modal */}
      {manageProj && (
        <div className="modal-backdrop" onClick={() => setManageProj(null)}>
          <div className="modal-panel stack" style={{ gap: 16 }} onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <div>
                <div className="eyebrow" style={{ margin: 0 }}>Manage Manuscript</div>
                <h3 style={{ margin: '2px 0 0', fontFamily: 'var(--serif)', fontSize: 20 }}>{manageProj.title}</h3>
              </div>
              <button type="button" className="btn-tool" onClick={() => setManageProj(null)}><X size={15} /></button>
            </div>

            <form onSubmit={handleRestart} className="card stack" style={{ gap: 10, background: 'var(--well)' }}>
              <div className="eyebrow" style={{ margin: 0 }}>Reset Drafts to Section 1</div>
              <div className="field">
                <label>Title after reset</label>
                <input className="input" value={restartTitle} onChange={(e) => setRestartTitle(e.target.value)} />
              </div>
              <div className="field">
                <label>Preserve Reference Index &amp; Standing Rules?</label>
                <select className="input" value={keepWorld ? '1' : '0'} onChange={(e) => setKeepWorld(e.target.value === '1')}>
                  <option value="1">Keep Reference Index, Characters &amp; Rules (Recommended)</option>
                  <option value="0">Wipe Everything to Blank Slate</option>
                </select>
              </div>
              <div>
                <button type="submit" className="btn btn-sm btn-secondary"><RotateCcw size={13} /> Reset Manuscript</button>
              </div>
            </form>

            <form onSubmit={handleDelete} className="card stack" style={{ gap: 10 }}>
              <div className="eyebrow" style={{ margin: 0 }}>Delete Project</div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={confirmDel} onChange={(e) => setConfirmDel(e.target.checked)} />
                <span>Permanently delete <strong>{manageProj.title}</strong></span>
              </label>
              <div>
                <button type="submit" className="btn btn-sm btn-danger" disabled={!confirmDel}>
                  <Trash2 size={13} /> Delete Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </StudioShell>
  );
}
