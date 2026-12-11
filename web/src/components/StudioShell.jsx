import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Books, PlusCircle, PenNib, FolderSimple, ShieldCheck, GearSix,
  MagnifyingGlass, SignOut, SunDim, MoonStars,
  SidebarSimple, Command, Cpu, List, BookBookmark, GraduationCap,
  BookOpenText, Export, Question
} from '@phosphor-icons/react';
import { api } from '../api';
import { useStudio, runViewTransition } from '../context/StudioContext';
import AiModelsModal from './AiModelsModal';
import CommandPalette from './CommandPalette';
import AtelierCopilot from './AtelierCopilot';
import { IosStage, IOS_SPRING } from './MotionPrimitives';
import { DivisionTabs, ToolButton, BrandLockup } from './DesignSystem';
import { PalimpsestAmbientStrata } from './PalimpsestMotionEngine';

function SidebarLink({ to, end = false, icon: Icon, label, badge, forceActive = false }) {
  const location = useLocation();
  const isActive = forceActive || (end ? location.pathname === to : location.pathname.startsWith(to));
  return (
    <Link to={to} className={`nav-item ${isActive ? 'active' : ''}`} style={{ position: 'relative', overflow: 'hidden' }}>
      {isActive && (
        <motion.span
          layoutId="sidebar-active-highlight"
          transition={IOS_SPRING}
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 'var(--radius-md)',
            background: 'var(--rail-active)',
            boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--c-signal) 24%, transparent)',
            zIndex: 0
          }}
        />
      )}
      <span className="nav-item-main" style={{ position: 'relative', zIndex: 1 }}>
        <Icon size={16} weight={isActive ? 'fill' : 'regular'} />
        <span className="nav-label">{label}</span>
      </span>
      {badge !== undefined && badge !== null && badge !== 0 && (
        <span className="nav-badge" style={{ position: 'relative', zIndex: 1 }}>{badge}</span>
      )}
    </Link>
  );
}

export default function StudioShell({ children, focusMode = false, wideStage = false, docMode = false, breadcrumb = '', arenaOverride = '' }) {
  const {
    user, projects, ruleCatalog, provider, sidebarCollapsed, toggleSidebar,
    isDark, toggleTheme, setAiModalOpen, setCmdOpen, copilotOpen, setCopilotOpen,
    toasts, dismissToast, refreshMe, notify
  } = useStudio();
  const { pid } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  const activeProject = projects.find((p) => p.id === pid) || null;
  const isCurriculum = activeProject?.domain === 'curriculum';
  const activeArenaKey = arenaOverride || (isCurriculum ? 'curriculum' : (activeProject?.arena_key || ''));
  const activeArena = useMemo(
    () => (ruleCatalog?.lenses || []).find((l) => l.key === activeArenaKey) || null,
    [ruleCatalog?.lenses, activeArenaKey]
  );

  const navGo = (path) => {
    runViewTransition(() => navigate(path));
  };

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout', {});
      await refreshMe();
      navGo('/login');
    } catch (err) {
      notify(err.message, { type: 'error' });
    }
  };

  const divisions = useMemo(() => {
    if (!activeProject || !pid) return [];
    const base = `/p/${pid}`;
    if (isCurriculum) {
      return [
        {
          id: 'plan',
          label: 'Course Plan',
          to: `${base}/syllabus`,
          icon: GraduationCap,
          badge: activeProject.node_count || '',
          match: /\/(syllabus|folio)(\/|$)/,
          tabs: [
            { label: 'Syllabus', to: `${base}/syllabus`, match: /\/syllabus(\/|$)/, badge: activeProject.node_count || '' },
            { label: 'Overview', to: `${base}/folio`, match: /\/folio(\/|$)/ }
          ]
        },
        {
          id: 'lessons',
          label: 'Lessons & Quizzes',
          to: `${base}/lesson`,
          icon: BookOpenText,
          match: /\/(lesson|assessment)(\/|$)/,
          tabs: [
            { label: 'Lesson Editor', to: `${base}/lesson`, match: /\/lesson(\/|$)/ },
            { label: 'Quizzes & Math', to: `${base}/assessment`, match: /\/assessment(\/|$)/ }
          ]
        },
        {
          id: 'export',
          label: 'Export & Admin',
          to: `${base}/publish`,
          icon: Export,
          match: /\/(publish|ops|events|team|economics|settings)(\/|$)/,
          tabs: [
            { label: 'Export Course', to: `${base}/publish`, match: /\/(publish|ops)(\/|$)/ },
            { label: 'History', to: `${base}/events`, match: /\/events(\/|$)/ },
            { label: 'Team', to: `${base}/team`, match: /\/team(\/|$)/ },
            { label: 'AI Usage', to: `${base}/economics`, match: /\/economics(\/|$)/ },
            { label: 'Settings', to: `${base}/settings`, match: /\/settings(\/|$)/ }
          ]
        }
      ];
    }

    const unitLabel = activeProject.unit_label || 'Chapter';
    const indexLabel = activeProject.index_label || 'Reference Index';

    return [
      {
        id: 'write',
        label: 'Write',
        to: `${base}/manuscript`,
        icon: PenNib,
        match: /\/(manuscript|workbench|console|architect|folio)(\/|$)|^\/p\/[^/]+\/?$/,
        tabs: [
          { label: 'Editor', to: `${base}/manuscript`, match: /\/(manuscript|workbench)(\/|$)|^\/p\/[^/]+\/?$/ },
          { label: `${unitLabel} Plan`, to: `${base}/architect`, match: /\/architect(\/|$)/ },
          { label: 'Draft Assistant', to: `${base}/console`, match: /\/console(\/|$)/ },
          { label: `${unitLabel}s`, to: `${base}/folio`, match: /\/folio(\/|$)/, badge: activeProject.chapter_count || 1 }
        ]
      },
      {
        id: 'structure',
        label: 'Structure & Index',
        to: `${base}/blueprint`,
        icon: FolderSimple,
        badge: activeProject.fact_count || 0,
        match: /\/(blueprint|codex|lore|entity|rules|saga|graph|retrieval|arcs|sources)(\/|$)/,
        tabs: [
          { label: 'Book Setup', to: `${base}/blueprint`, match: /\/(blueprint|codex)(\/|$)/ },
          { label: indexLabel, to: `${base}/lore`, match: /\/(lore|entity)(\/|$)/, badge: activeProject.fact_count || 0 },
          { label: 'Continuity Rules', to: `${base}/rules`, match: /\/rules(\/|$)/, badge: activeProject.rule_count || '' },
          { label: 'Long-Form Tracker', to: `${base}/saga`, match: /\/saga(\/|$)/ },
          { label: 'Timeline', to: `${base}/graph`, match: /\/graph(\/|$)/ },
          { label: 'Threads & Search', to: `${base}/retrieval`, match: /\/(retrieval|arcs)(\/|$)/ },
          { label: 'Sources & Notes', to: `${base}/sources`, match: /\/sources(\/|$)/ }
        ]
      },
      {
        id: 'review',
        label: 'Review & Export',
        to: `${base}/doubt`,
        icon: ShieldCheck,
        badge: activeProject.open_changesets || 0,
        match: /\/(doubt|gate|commit|publish|ops|validation|context)(\/|$)/,
        tabs: [
          { label: 'Continuity Check', to: `${base}/doubt`, match: /\/(doubt|gate)(\/|$)/, badge: activeProject.open_changesets || 0 },
          { label: 'Lock Revision', to: `${base}/commit`, match: /\/commit(\/|$)/, badge: `v${activeProject.canonical_revision}` },
          { label: 'Export Book', to: `${base}/publish`, match: /\/(publish|ops)(\/|$)/ },
          { label: 'Past Checks', to: `${base}/validation`, match: /\/validation(\/|$)/ },
          { label: 'Context Spec', to: `${base}/context`, match: /\/context(\/|$)/ }
        ]
      },
      {
        id: 'project',
        label: 'Settings',
        to: `${base}/settings`,
        icon: GearSix,
        match: /\/(settings|team|events|economics)(\/|$)/,
        tabs: [
          { label: 'Book Settings', to: `${base}/settings`, match: /\/settings(\/|$)/ },
          { label: 'Collaborators', to: `${base}/team`, match: /\/team(\/|$)/ },
          { label: 'History', to: `${base}/events`, match: /\/events(\/|$)/ },
          { label: 'Usage', to: `${base}/economics`, match: /\/economics(\/|$)/ }
        ]
      }
    ];
  }, [activeProject, isCurriculum, pid]);

  const activeDivision = useMemo(
    () => divisions.find((d) => d.match.test(location.pathname)) || null,
    [divisions, location.pathname]
  );

  return (
    <div
      className={`studio-shell ${sidebarCollapsed ? 'collapsed' : ''} ${focusMode ? 'focus-mode' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
      data-arena={activeArenaKey || undefined}
    >
      <PalimpsestAmbientStrata subtle />
      <div className="mobile-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />

      <aside className="studio-sidebar" aria-label="Workspace navigation">
        <div className="brand-row">
          <Link to="/" className="brand-link">
            <BrandLockup subtitle="Writing Studio" size={26} />
          </Link>
          <button type="button" className="btn btn-xs btn-ghost" style={{ color: 'var(--rail-muted)' }} onClick={toggleSidebar} title="Toggle sidebar">
            <SidebarSimple size={14} />
          </button>
        </div>

        {projects.length > 0 && (
          <div className="sidebar-project-switcher">
            <select
              aria-label="Select project"
              value={pid || ''}
              onChange={(e) => {
                const nextId = e.target.value;
                if (!nextId) return;
                const targetProj = projects.find((x) => x.id === nextId);
                navGo(targetProj?.domain === 'curriculum' ? `/p/${nextId}/syllabus` : `/p/${nextId}/manuscript`);
              }}
            >
              <option value="" disabled>Select project…</option>
              {projects.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="sidebar-nav">
          <div className="nav-section-label">Library</div>
          <SidebarLink to="/" end icon={Books} label="My Projects" />
          <SidebarLink to="/setup" icon={PlusCircle} label="New Project" />

          {activeProject && divisions.length > 0 && (
            <>
              <div className="nav-section-label">{isCurriculum ? 'Course Divisions' : 'Divisions'}</div>
              {divisions.map((div) => {
                const isDivActive = activeDivision?.id === div.id;
                return (
                  <React.Fragment key={div.id}>
                    <SidebarLink
                      to={div.to}
                      icon={div.icon}
                      label={div.label}
                      badge={div.badge}
                      forceActive={isDivActive}
                    />
                    {isDivActive && !sidebarCollapsed && div.tabs?.length > 1 && (
                      <div className="sidebar-subnav">
                        {div.tabs.map((sub) => {
                          const isSubActive = sub.match
                            ? sub.match.test(location.pathname)
                            : location.pathname === sub.to;
                          return (
                            <Link
                              key={sub.to}
                              to={sub.to}
                              className={`sidebar-sublink ${isSubActive ? 'active' : ''}`}
                            >
                              <span>{sub.label}</span>
                              {sub.badge !== undefined && sub.badge !== null && sub.badge !== '' && sub.badge !== 0 && (
                                <span className="nav-badge">{sub.badge}</span>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </>
          )}

          <div className="nav-section-label">Help</div>
          <SidebarLink to="/walkthrough" icon={BookBookmark} label="Quick Guide" />
          <SidebarLink to="/guide" icon={Question} label="How It Works" />
        </nav>

        {user && (
          <div className="sidebar-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <span className="avatar-badge">{user.initials}</span>
              <div className="sidebar-user-meta" style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.name}</div>
                <div style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--rail-muted)' }}>{activeProject?.role || user.default_role}</div>
              </div>
            </div>
            <button type="button" className="btn btn-xs btn-ghost" style={{ color: 'var(--rail-muted)' }} onClick={handleLogout} title="Sign out">
              <SignOut size={14} />
            </button>
          </div>
        )}
      </aside>

      <div className="studio-main">
        {!focusMode && (
          <>
            <header className="studio-topbar">
              <div className="topbar-left">
                <button type="button" className="btn btn-sm mobile-menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
                  <List size={15} />
                </button>
                <div className="breadcrumb">
                  <Link to="/" style={{ fontWeight: 500 }}>Home</Link>
                  {activeProject && (
                    <>
                      <span>/</span>
                      <Link to={isCurriculum ? `/p/${pid}/syllabus` : `/p/${pid}/manuscript`}>{activeProject.title}</Link>
                    </>
                  )}
                  {activeDivision && (
                    <>
                      <span>/</span>
                      <Link to={activeDivision.to}>{activeDivision.label}</Link>
                    </>
                  )}
                  {breadcrumb && (
                    <>
                      <span>/</span>
                      <strong>{breadcrumb}</strong>
                    </>
                  )}
                </div>
              </div>

              <div className="topbar-right">
                <div className="topbar-instrument-strip" role="toolbar" aria-label="Studio tools">
                  <button
                    type="button"
                    className="topbar-instrument-btn"
                    onClick={() => setCopilotOpen(true)}
                    title="Studio Assistant"
                  >
                    <Command size={13} weight="bold" />
                    <span>Assistant</span>
                  </button>

                  <button
                    type="button"
                    className="topbar-instrument-btn"
                    onClick={() => setAiModalOpen(true)}
                    title="Configure Model Runtime"
                  >
                    <span className={`status-dot ${provider?.configured ? 'ok' : 'neutral'}`} aria-hidden="true" />
                    <Cpu size={13} />
                    <span>{provider?.configured ? (provider.model || provider.label) : 'Model'}</span>
                  </button>

                  <button
                    type="button"
                    className="topbar-instrument-btn"
                    onClick={() => setCmdOpen(true)}
                    title="Search pages and projects"
                  >
                    <MagnifyingGlass size={13} />
                    <span>Search</span>
                  </button>
                </div>

                <ToolButton
                  icon={isDark ? SunDim : MoonStars}
                  label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
                  onClick={toggleTheme}
                />
              </div>
            </header>

            {activeProject && activeDivision && (
              <DivisionTabs
                tabs={activeDivision.tabs}
                activePathname={location.pathname}
                layoutId={`division-tabs-${activeDivision.id}`}
                rightMeta={
                  <div className="actions" style={{ gap: 8 }}>
                    {activeArena && (
                      <Link to={isCurriculum ? `/p/${pid}/syllabus` : `/p/${pid}/blueprint`} className="arena-badge" title={activeArena.tagline || 'Genre Arena'}>
                        <span className="arena-badge-dot" aria-hidden="true" />
                        <span>{activeArena.label}</span>
                        {activeProject.audience && activeProject.audience !== 'Adult' && (
                          <span style={{ opacity: 0.72 }}>· {activeProject.audience.split('(')[0].trim()}</span>
                        )}
                      </Link>
                    )}
                    <span className="mini" style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>
                      v{activeProject.canonical_revision}
                    </span>
                  </div>
                }
              />
            )}
          </>
        )}

        <main className={`studio-content ${wideStage ? 'wide' : docMode ? 'page-doc' : ''}`}>
          <IosStage stageKey={location.pathname}>
            {children}
          </IosStage>
        </main>
      </div>

      {/* Floating Command Pill in Focus Mode */}
      {focusMode && !copilotOpen && (
        <motion.button
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          type="button"
          className="copilot-fab"
          onClick={() => setCopilotOpen(true)}
        >
          <Command size={14} weight="bold" style={{ color: 'var(--rail-gold)' }} />
          <span>Actions</span>
        </motion.button>
      )}

      <AiModelsModal />
      <CommandPalette activeProjectId={pid || ''} />
      <AtelierCopilot activeProjectId={pid || ''} />

      <div className="toast-stack" role="status" aria-live="polite">
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => (
            <motion.div
              layout
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={IOS_SPRING}
              className={`toast-item ${t.type === 'error' ? 'error' : ''}`}
            >
              <span>{t.text}</span>
              <div className="actions" style={{ gap: 6, flexShrink: 0 }}>
                <button type="button" className="btn btn-xs btn-ghost" style={{ color: '#f2f3f5' }} onClick={() => dismissToast(t.id)}>×</button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
