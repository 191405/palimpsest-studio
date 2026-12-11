import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { api, setCsrfToken } from '../api';

const StudioContext = createContext(null);

export function runViewTransition(fn) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && typeof document !== 'undefined' && typeof document.startViewTransition === 'function') {
    document.startViewTransition(() => { fn(); });
  } else {
    fn();
  }
}

export function StudioProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [auth, setAuth] = useState({
    authenticated: false,
    isFirstSetup: false,
    user: null,
    projects: [],
    provider: null,
    aiKeys: null,
    lastUndo: null,
    ruleCatalog: { lenses: [], rules: [] }
  });
  const [themePref, setThemePref] = useState(() => localStorage.getItem('palimpsest_theme') || 'auto');
  const [isDark, setIsDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const [toasts, setToasts] = useState([]);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('palimpsest_sidebar') === 'collapsed');
  const [undoEpoch, setUndoEpoch] = useState(0);
  const toastIdRef = useRef(1);
  const buildVersionRef = useRef(null);

  const applyTheme = useCallback((pref) => {
    const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.themePref = pref;
    localStorage.setItem('palimpsest_theme', pref);
    setThemePref(pref);
    setIsDark(dark);
  }, []);

  useEffect(() => {
    applyTheme(themePref);
  }, [applyTheme, themePref]);

  const toggleTheme = useCallback(() => {
    runViewTransition(() => {
      applyTheme(isDark ? 'light' : 'dark');
    });
  }, [applyTheme, isDark]);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('palimpsest_sidebar', next ? 'collapsed' : 'open');
      return next;
    });
  }, []);

  const dismissToast = useCallback((tid) => {
    setToasts((prev) => prev.filter((t) => t.id !== tid));
  }, []);

  const notify = useCallback((text, { type = 'ok', undoId = null, onUndo = null, duration = 6500 } = {}) => {
    const tid = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id: tid, text, type, undoId, onUndo }]);
    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== tid));
      }, duration);
    }
    return tid;
  }, []);

  const refreshMe = useCallback(async (projectId = null) => {
    try {
      const q = projectId ? `?project_id=${encodeURIComponent(projectId)}` : '';
      const data = await api.get(`/api/me${q}`);
      if (data.buildVersion) {
        if (buildVersionRef.current && buildVersionRef.current !== data.buildVersion) {
          window.location.reload();
          return data;
        }
        buildVersionRef.current = data.buildVersion;
      }
      if (data.csrf) setCsrfToken(data.csrf);
      setAuth({
        authenticated: Boolean(data.authenticated),
        isFirstSetup: Boolean(data.isFirstSetup),
        user: data.user || null,
        projects: data.projects || [],
        provider: data.provider || null,
        aiKeys: data.aiKeys || null,
        lastUndo: data.lastUndo || null,
        ruleCatalog: data.ruleCatalog || { lenses: [], rules: [] }
      });
      return data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
    const onFocus = () => { refreshMe(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshMe]);

  const bumpUndoEpoch = useCallback(() => {
    setUndoEpoch((n) => n + 1);
  }, []);

  const performUndo = useCallback(async ({ undoId = '', projectId = '', onDone = null } = {}) => {
    try {
      const res = await api.post('/api/undo', { undo_id: undoId, project_id: projectId });
      notify(`Undid: ${res.undone}`, { type: 'ok' });
      await refreshMe(projectId || null);
      bumpUndoEpoch();
      if (typeof onDone === 'function') onDone(res);
      return res;
    } catch (err) {
      notify(err.message || 'Nothing to undo.', { type: 'error' });
      return null;
    }
  }, [notify, refreshMe, bumpUndoEpoch]);

  // Tactile iOS Liquid Porcelain pointerdown ripple on sculpted buttons
  useEffect(() => {
    const onPointerDown = (e) => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const btn = e.target.closest?.('.btn:not(.btn-ghost):not(:disabled)');
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const wave = document.createElement('span');
      wave.className = 'liquid-ripple';
      wave.style.left = `${e.clientX - rect.left}px`;
      wave.style.top = `${e.clientY - rect.top}px`;
      btn.appendChild(wave);
      setTimeout(() => wave.remove(), 540);
    };
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Global keyboard shortcuts: Ctrl+K (Command Palette), Ctrl+\ (Sidebar), Ctrl+Z (Global Undo when outside inputs)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setCopilotOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (!['input', 'textarea', 'select'].includes(tag) && !document.activeElement?.isContentEditable) {
          if (auth.lastUndo?.id) {
            e.preventDefault();
            performUndo({ undoId: auth.lastUndo.id, projectId: auth.lastUndo.project_id || '' });
          }
        }
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setAiModalOpen(false);
        setCopilotOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [auth.lastUndo, performUndo, toggleSidebar]);

  const value = {
    loading,
    ...auth,
    refreshMe,
    themePref,
    isDark,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebar,
    toasts,
    notify,
    dismissToast,
    performUndo,
    undoEpoch,
    bumpUndoEpoch,
    aiModalOpen,
    setAiModalOpen,
    cmdOpen,
    setCmdOpen,
    copilotOpen,
    setCopilotOpen
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio() {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used within StudioProvider');
  return ctx;
}
