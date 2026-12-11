import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, BookOpen, Plus, PenTool, Feather, Scale, Globe, GitBranch,
  ShieldCheck, Layers, Sliders, FileCode2, History, Users, Coins,
  GraduationCap, Calculator, HelpCircle, BookMarked, FileText, Share2, Bookmark
} from 'lucide-react';
import { useStudio, runViewTransition } from '../context/StudioContext';
import AnimatedSuggestionInput from './AnimatedSuggestionInput';

const SEARCH_SUGGESTIONS = [
  'Search pages, chapters, or projects…',
  'Try "Reference Index" to manage characters & biology…',
  'Try "New Project" for Light Novels, Web Novels, or University Courseware…',
  'Try "Continuity Rules" to inspect active guardrails…',
  'Try "Timeline" or "Long-Form Tracker"…',
  'Try "Export Book" or "AI Model Settings"…'
];

export default function CommandPalette({ activeProjectId }) {
  const { cmdOpen, setCmdOpen, projects, setAiModalOpen, toggleTheme } = useStudio();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  const activeProj = projects.find((p) => p.id === activeProjectId) || null;
  const isCurr = activeProj?.domain === 'curriculum';

  const items = useMemo(() => {
    const base = [
      { label: 'My Projects', path: '/', icon: BookOpen, group: 'Library' },
      { label: 'New Project', path: '/setup', icon: Plus, group: 'Library' },
      { label: 'AI Model Settings', action: () => setAiModalOpen(true), icon: Sliders, group: 'Preferences' },
      { label: 'Toggle Light / Dark Mode', action: toggleTheme, icon: Sliders, group: 'Preferences' }
    ];
    if (activeProjectId) {
      const p = `/p/${activeProjectId}`;
      if (isCurr) {
        base.unshift(
          { label: 'Syllabus', path: `${p}/syllabus`, icon: GraduationCap, group: 'Course Plan' },
          { label: 'Overview', path: `${p}/folio`, icon: BookOpen, group: 'Course Plan' },
          { label: 'Lesson Editor', path: `${p}/lesson`, icon: PenTool, group: 'Lessons & Quizzes' },
          { label: 'Quizzes & Math', path: `${p}/assessment`, icon: Calculator, group: 'Lessons & Quizzes' },
          { label: 'Export Course', path: `${p}/publish`, icon: Share2, group: 'Export & Admin' }
        );
      } else {
        const unitLabel = activeProj?.unit_label || 'Chapter';
        const indexLabel = activeProj?.index_label || 'Reference Index';
        base.unshift(
          { label: 'Editor', path: `${p}/manuscript`, icon: PenTool, group: 'Write' },
          { label: `${unitLabel} Plan`, path: `${p}/architect`, icon: Layers, group: 'Write' },
          { label: 'Draft Assistant', path: `${p}/console`, icon: Feather, group: 'Write' },
          { label: `${unitLabel}s`, path: `${p}/folio`, icon: BookOpen, group: 'Write' },
          { label: 'Book Setup', path: `${p}/blueprint`, icon: Bookmark, group: 'Structure & Index' },
          { label: indexLabel, path: `${p}/lore`, icon: Globe, group: 'Structure & Index' },
          { label: 'Continuity Rules', path: `${p}/rules`, icon: Scale, group: 'Structure & Index' },
          { label: 'Long-Form Tracker', path: `${p}/saga`, icon: Layers, group: 'Structure & Index' },
          { label: 'Timeline', path: `${p}/graph`, icon: GitBranch, group: 'Structure & Index' },
          { label: 'Threads & Search', path: `${p}/retrieval`, icon: Search, group: 'Structure & Index' },
          { label: 'Sources & Notes', path: `${p}/sources`, icon: FileText, group: 'Structure & Index' },
          { label: 'Continuity Check', path: `${p}/doubt`, icon: ShieldCheck, group: 'Review & Export' },
          { label: 'Lock Revision', path: `${p}/commit`, icon: BookOpen, group: 'Review & Export' },
          { label: 'Export Book', path: `${p}/publish`, icon: Share2, group: 'Review & Export' },
          { label: 'Past Checks', path: `${p}/validation`, icon: ShieldCheck, group: 'Review & Export' },
          { label: 'Model Context', path: `${p}/context`, icon: FileCode2, group: 'Review & Export' },
          { label: 'Settings', path: `${p}/settings`, icon: Sliders, group: 'Settings' },
          { label: 'Team', path: `${p}/team`, icon: Users, group: 'Settings' },
          { label: 'History', path: `${p}/events`, icon: History, group: 'Settings' },
          { label: 'Model Usage', path: `${p}/economics`, icon: Coins, group: 'Settings' }
        );
      }
    }
    base.push(
      { label: 'Quick Guide', path: '/walkthrough', icon: BookMarked, group: 'Help' },
      { label: 'How It Works', path: '/guide', icon: HelpCircle, group: 'Help' }
    );
    projects.forEach((pr) => {
      base.push({
        label: `Open → ${pr.title}`,
        path: pr.domain === 'curriculum' ? `/p/${pr.id}/syllabus` : `/p/${pr.id}/manuscript`,
        icon: BookOpen,
        group: 'Projects'
      });
    });
    const q = query.trim().toLowerCase();
    return q ? base.filter((it) => it.label.toLowerCase().includes(q) || it.group.toLowerCase().includes(q)) : base;
  }, [activeProjectId, isCurr, projects, query, setAiModalOpen, toggleTheme]);

  if (!cmdOpen) return null;

  const choose = (it) => {
    setCmdOpen(false);
    setQuery('');
    if (it.action) it.action();
    else if (it.path) runViewTransition(() => navigate(it.path));
  };

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setCmdOpen(false); }}>
      <div className="modal-panel" style={{ padding: 0, maxWidth: 580, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--line-strong)', background: 'var(--surface-elevated)' }}>
          <Search size={15} style={{ color: 'var(--ink-muted)' }} />
          <AnimatedSuggestionInput
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && items[0]) choose(items[0]); }}
            suggestions={SEARCH_SUGGESTIONS}
            intervalMs={2600}
            className=""
            inputStyle={{ border: 0, background: 'transparent', outline: 'none', width: '100%', fontSize: 13.5, color: 'var(--ink)', padding: '2px 0' }}
            wrapperStyle={{ flex: 1 }}
          />
        </div>
        <div style={{ maxHeight: 400, overflowY: 'auto', padding: 6 }}>
          {items.length === 0 ? (
            <div className="mini" style={{ padding: 16, textAlign: 'center' }}>No matching results.</div>
          ) : items.map((it, idx) => {
            const Icon = it.icon;
            return (
              <button
                key={`${it.group}-${it.label}-${idx}`}
                type="button"
                onClick={() => choose(it)}
                className="btn btn-ghost"
                style={{ width: '100%', justifyContent: 'space-between', padding: '7.5px 11px' }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Icon size={14} /> {it.label}
                </span>
                <span className="mini">{it.group}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
