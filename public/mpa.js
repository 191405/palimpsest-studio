'use strict';
(() => {
  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // iOS Spatial Directional Navigation + Prefetch Support
  const ROUTE_ORDER = [
    'shelf', 'setup', 'blueprint', 'lore', 'architect', 'folio',
    'manuscript', 'console', 'context', 'retrieval', 'validation',
    'doubt', 'commit', 'events', 'publish', 'rules', 'sources',
    'arcs', 'graph', 'syllabus', 'lesson', 'assessment',
    'team', 'economics', 'settings', 'walkthrough', 'guide'
  ];
  const routeFromHref = (href) => {
    try {
      const u = new URL(href, location.origin);
      if (u.origin !== location.origin) return '';
      if (u.pathname === '/') return 'shelf';
      if (u.pathname === '/setup') return 'setup';
      if (u.pathname === '/walkthrough') return 'walkthrough';
      if (u.pathname === '/guide') return 'guide';
      const m = u.pathname.match(/^\/p\/[^/]+\/([^/]+)/);
      if (!m) return '';
      if (m[1] === 'export') return 'publish';
      if (m[1] === 'entity') return 'lore';
      return m[1];
    } catch {
      return '';
    }
  };
  const computeDir = (fromId, toId) => {
    const fi = ROUTE_ORDER.indexOf(fromId);
    const ti = ROUTE_ORDER.indexOf(toId);
    if (fi >= 0 && ti >= 0 && fi !== ti) return ti > fi ? 'forward' : 'back';
    return 'depth';
  };
  const currentRoute = document.documentElement.dataset.routeId || routeFromHref(location.href);
  try {
    const lastActive = sessionStorage.getItem('palimpsest_active_route') || '';
    if (lastActive && currentRoute && lastActive !== currentRoute) {
      document.documentElement.dataset.navDir = computeDir(lastActive, currentRoute);
    }
    if (currentRoute) sessionStorage.setItem('palimpsest_active_route', currentRoute);
  } catch { }
  document.addEventListener('click', (e) => {
    const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    const rawHref = link.getAttribute('href') || '';
    if (rawHref.startsWith('#')) return;
    const toRoute = routeFromHref(link.href);
    if (!toRoute) return;
    const dir = computeDir(currentRoute, toRoute);
    document.documentElement.dataset.navDir = dir;
    try {
      sessionStorage.setItem('palimpsest_nav_dir', dir);
      sessionStorage.setItem('palimpsest_active_route', currentRoute);
    } catch { }
  });
  window.addEventListener('pageswap', (e) => {
    const destUrl = e.activation?.entry?.url;
    if (!destUrl) return;
    const toRoute = routeFromHref(destUrl);
    if (!toRoute) return;
    const dir = computeDir(currentRoute, toRoute);
    document.documentElement.dataset.navDir = dir;
    try {
      sessionStorage.setItem('palimpsest_nav_dir', dir);
    } catch { }
  });

  // Intelligent Dark Mode (Auto system-aware / Dark / Light with instant persistence)
  const themeBtns = [...document.querySelectorAll('[data-theme-toggle]')];
  const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const THEME_ORDER = ['auto', 'dark', 'light'];
  const THEME_META = {
    auto: { icon: '◐', label: 'Auto' },
    dark: { icon: '☾', label: 'Dark' },
    light: { icon: '☀', label: 'Light' }
  };
  const applyTheme = (pref, persist = false) => {
    const clean = THEME_ORDER.includes(pref) ? pref : 'auto';
    const isDark = clean === 'dark' || (clean === 'auto' && Boolean(darkMq?.matches));
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    document.documentElement.dataset.themePref = clean;
    if (persist) {
      try { localStorage.setItem('palimpsest_theme', clean); } catch {}
    }
    const meta = THEME_META[clean];
    themeBtns.forEach(btn => {
      const ic = btn.querySelector('[data-theme-icon]');
      const lb = btn.querySelector('[data-theme-label]');
      if (ic) ic.textContent = meta.icon;
      if (lb) lb.textContent = meta.label;
      btn.setAttribute('aria-label', `Theme: ${meta.label} (${isDark ? 'dark' : 'light'} active). Click to switch.`);
    });
  };
  const initialPref = (() => {
    try { return localStorage.getItem('palimpsest_theme') || 'auto'; } catch { return 'auto'; }
  })();
  applyTheme(initialPref, false);
  if (darkMq) {
    darkMq.addEventListener('change', () => {
      if ((document.documentElement.dataset.themePref || 'auto') === 'auto') applyTheme('auto', false);
    });
  }
  themeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const cur = document.documentElement.dataset.themePref || 'auto';
      const next = THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length];
      applyTheme(next, true);
    });
  });

  // Scroll-condensed frosted glass topbar
  const updateScroll = () => document.documentElement.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', updateScroll, { passive: true });
  updateScroll();

  // Tactile POST form submit indicator
  document.addEventListener('submit', (e) => {
    if (e.defaultPrevented) return;
    const form = e.target;
    if (!form || form.method?.toLowerCase() !== 'post' || form.getAttribute('action') === '/tips/dismiss') return;
    if (e.submitter) e.submitter.classList.add('is-submitting');
  });

  // Clean flash query params from address bar so refresh never resurrects a dismissed banner
  if (window.history && window.history.replaceState && location.search) {
    const params = new URLSearchParams(location.search);
    if (params.has('flash') || params.has('ftype') || params.has('undo')) {
      params.delete('flash');
      params.delete('ftype');
      params.delete('undo');
      const qs = params.toString();
      history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
    }
  }

  let activeToast = null;
  let activeToastTimer = null;
  const showUndoToast = (message, onUndo) => {
    if (activeToast) { activeToast.remove(); activeToast = null; }
    if (activeToastTimer) { clearTimeout(activeToastTimer); activeToastTimer = null; }
    const toast = document.createElement('div');
    toast.className = 'undo-toast';
    toast.setAttribute('role', 'status');
    const txt = document.createElement('span');
    txt.textContent = message;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '↶ Undo';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Undoing…';
      try { await onUndo(); } finally {
        if (toast.parentNode) toast.remove();
        if (activeToast === toast) activeToast = null;
      }
    });
    toast.append(txt, btn);
    document.body.appendChild(toast);
    activeToast = toast;
    activeToastTimer = setTimeout(() => {
      if (toast.parentNode) toast.remove();
      if (activeToast === toast) activeToast = null;
    }, 6500);
  };

  const triggerServerUndo = async (undoId, csrfToken, onAfter = null) => {
    const res = await fetch('/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ undo_id: undoId || '' })
    });
    if (res.ok) {
      if (typeof onAfter === 'function') await onAfter();
      else location.reload();
    }
  };

  const dismissFlash = (el) => {
    if (!el || el.classList.contains('dismissing')) return;
    el.classList.add('dismissing');
    setTimeout(() => el.remove(), 280);
  };
  document.querySelectorAll('[data-dismiss-flash]').forEach(btn => {
    btn.addEventListener('click', () => dismissFlash(btn.closest('.flash')));
  });
  document.querySelectorAll('.flash:not(.error)').forEach(el => {
    const hasUndo = Boolean(el.querySelector('form[action="/undo"]'));
    setTimeout(() => dismissFlash(el), hasUndo ? 8000 : 4500);
  });

  // Project switcher navigation
  const switcher = document.querySelector('[data-project-switch]');
  if (switcher) switcher.addEventListener('change', () => { location.href = switcher.value; });

  // Hoist drawers inside #main-content to <body> so iOS sheet background scale never traps fixed panels
  document.querySelectorAll('#main-content .slide-drawer').forEach(d => document.body.appendChild(d));

  // Unified collapsible desktop sidebar + responsive off-canvas drawer
  const sidebar = document.getElementById('primary-navigation');
  const main = document.querySelector('.main');
  const backdrop = document.querySelector('.nav-backdrop');
  const toggleBtns = [...document.querySelectorAll('[data-toggle-sidebar]')];
  const drawerMq = window.matchMedia('(max-width: 900px)');

  const isCollapsedDesktop = () =>
    document.documentElement.classList.contains('sidebar-collapsed');

  function syncSidebarState() {
    if (!sidebar) return;
    if (drawerMq.matches) {
      const open = sidebar.classList.contains('open');
      sidebar.inert = !open;
      if (main) main.inert = open;
      if (backdrop) backdrop.hidden = !open;
      document.body.classList.toggle('drawer-open', open);
      toggleBtns.forEach(btn => btn.setAttribute('aria-expanded', String(open)));
    } else {
      sidebar.classList.remove('open');
      if (main) main.inert = false;
      if (backdrop) backdrop.hidden = true;
      document.body.classList.remove('drawer-open');
      const collapsed = isCollapsedDesktop();
      sidebar.inert = collapsed;
      toggleBtns.forEach(btn => btn.setAttribute('aria-expanded', String(!collapsed)));
    }
  }

  function setDrawer(open) {
    if (!sidebar || !drawerMq.matches) return;
    sidebar.style.transition = '';
    sidebar.style.transform = '';
    sidebar.classList.toggle('open', Boolean(open));
    syncSidebarState();
  }

  function toggleSidebar() {
    if (!sidebar) return;
    if (drawerMq.matches) {
      setDrawer(!sidebar.classList.contains('open'));
    } else {
      const next = !isCollapsedDesktop();
      document.documentElement.classList.toggle('sidebar-collapsed', next);
      try {
        localStorage.setItem('palimpsest_sidebar_collapsed', next ? '1' : '0');
      } catch { }
      syncSidebarState();
    }
  }

  toggleBtns.forEach(btn => btn.addEventListener('click', toggleSidebar));
  document.querySelectorAll('[data-close-menu]').forEach(el => el.addEventListener('click', () => setDrawer(false)));
  drawerMq.addEventListener('change', () => {
    if (!drawerMq.matches && sidebar) {
      sidebar.classList.remove('open');
      sidebar.style.transform = '';
      sidebar.style.transition = '';
    }
    syncSidebarState();
  });
  syncSidebarState();
  requestAnimationFrame(() => document.documentElement.classList.add('sidebar-ready'));

  // Command palette & iOS sheet depth state
  const palette = document.getElementById('palette-dialog');
  const palInput = document.getElementById('palette-input');
  const palLinks = [...document.querySelectorAll('#palette-list a')];

  function syncSheetDepth() {
    const hasOpenDrawer = [...document.querySelectorAll('.slide-drawer')].some(
      d => !d.hidden && !d.classList.contains('is-closing')
    );
    const hasOpenPalette = Boolean(palette && !palette.hidden && !palette.classList.contains('is-closing'));
    document.body.classList.toggle('sheet-active', hasOpenDrawer || hasOpenPalette);
  }

  function openDrawer(drawer) {
    if (!drawer) return;
    document.querySelectorAll('.slide-drawer').forEach(d => {
      if (d !== drawer) {
        if (d._closeTimer) { clearTimeout(d._closeTimer); d._closeTimer = null; }
        d.classList.remove('is-closing');
        d.hidden = true;
      }
    });
    if (drawer._closeTimer) { clearTimeout(drawer._closeTimer); drawer._closeTimer = null; }
    drawer.classList.remove('is-closing');
    const panelEl = drawer.querySelector('.drawer-panel');
    if (panelEl) {
      panelEl.style.transform = '';
      panelEl.style.transition = '';
    }
    drawer.hidden = false;
    syncSheetDepth();
    drawer.querySelector('input,select,textarea,button')?.focus();
  }

  function closeDrawer(drawer) {
    if (!drawer || drawer.hidden || drawer.classList.contains('is-closing')) return;
    const panelEl = drawer.querySelector('.drawer-panel');
    if (prefersReducedMotion) {
      drawer.hidden = true;
      drawer.classList.remove('is-closing');
      if (panelEl) { panelEl.style.transform = ''; panelEl.style.transition = ''; }
      syncSheetDepth();
      return;
    }
    drawer.classList.add('is-closing');
    syncSheetDepth();
    drawer._closeTimer = setTimeout(() => {
      drawer._closeTimer = null;
      drawer.hidden = true;
      drawer.classList.remove('is-closing');
      if (panelEl) {
        panelEl.style.transform = '';
        panelEl.style.transition = '';
      }
      syncSheetDepth();
    }, 240);
  }

  function togglePalette(show) {
    if (!palette) return;
    if (show) {
      if (palette._closeTimer) { clearTimeout(palette._closeTimer); palette._closeTimer = null; }
      palette.classList.remove('is-closing');
      palette.hidden = false;
      syncSheetDepth();
      if (palInput) { palInput.value = ''; filterPal(''); palInput.focus(); }
    } else if (!palette.hidden && !palette.classList.contains('is-closing')) {
      if (prefersReducedMotion) {
        palette.hidden = true;
        syncSheetDepth();
        return;
      }
      palette.classList.add('is-closing');
      syncSheetDepth();
      palette._closeTimer = setTimeout(() => {
        palette._closeTimer = null;
        palette.hidden = true;
        palette.classList.remove('is-closing');
        syncSheetDepth();
      }, 210);
    }
  }

  function filterPal(q) {
    const s = q.toLowerCase().trim();
    palLinks.forEach(a => { a.hidden = s && !a.textContent.toLowerCase().includes(s); });
  }
  document.querySelectorAll('[data-open-palette]').forEach(b => b.addEventListener('click', () => togglePalette(true)));
  document.querySelectorAll('[data-close-palette]').forEach(b => b.addEventListener('click', () => togglePalette(false)));
  if (palette) palette.addEventListener('click', e => { if (e.target === palette) togglePalette(false); });
  if (palInput) palInput.addEventListener('input', () => filterPal(palInput.value));
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); togglePalette(palette?.hidden); }
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); toggleSidebar(); }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (!['input', 'textarea', 'select'].includes(tag) && !document.activeElement?.isContentEditable) {
        const topUndo = document.getElementById('topbar-undo-form');
        if (topUndo) { e.preventDefault(); topUndo.requestSubmit(); }
      }
    }
    if (e.key === 'Escape') {
      togglePalette(false);
      setDrawer(false);
      document.querySelectorAll('.slide-drawer').forEach(closeDrawer);
      document.querySelectorAll('details.template-menu[open]').forEach(d => { d.open = false; });
    }
  });
  document.addEventListener('click', e => {
    document.querySelectorAll('details.template-menu[open]').forEach(menu => {
      if (!menu.contains(e.target)) menu.open = false;
    });
  });

  // Password show/hide toggle on auth screens
  document.querySelectorAll('[data-toggle-password]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = btn.parentElement?.querySelector('input');
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  // Auth studio: 3D layered manuscript folio stack + zero-reload Sign in <-> Create account morph
  const folioStack = document.querySelector('[data-folio-stack]');
  const authForm = document.getElementById('auth-form');
  if (folioStack) {
    const sheets = Array.from(folioStack.querySelectorAll('.folio-sheet'));
    let frontIdx = 0;

    const cycleSheets = () => {
      frontIdx = (frontIdx + 1) % sheets.length;
      sheets.forEach((sheet, i) => {
        const depth = (i - frontIdx + sheets.length) % sheets.length;
        sheet.dataset.depth = String(depth);
      });
    };

    folioStack.addEventListener('click', cycleSheets);
    folioStack.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        cycleSheets();
      }
    });

    const cover = folioStack.closest('.login-cover');
    if (cover && !prefersReducedMotion) {
      let coverRect = null;
      let rafPending = false;
      let px = 0;
      let py = 0;

      window.addEventListener('resize', () => { coverRect = null; }, { passive: true });
      cover.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        if (!coverRect) coverRect = cover.getBoundingClientRect();
        if (!coverRect.width || !coverRect.height) return;
        px = ((e.clientX - coverRect.left) / coverRect.width - 0.5) * 2;
        py = ((e.clientY - coverRect.top) / coverRect.height - 0.5) * 2;
        if (!rafPending) {
          rafPending = true;
          window.requestAnimationFrame(() => {
            rafPending = false;
            folioStack.style.setProperty('--px', px.toFixed(3));
            folioStack.style.setProperty('--py', py.toFixed(3));
          });
        }
      }, { passive: true });

      cover.addEventListener('pointerleave', () => {
        folioStack.style.setProperty('--px', '0');
        folioStack.style.setProperty('--py', '0');
      }, { passive: true });
    }

    if (authForm) {
      authForm.addEventListener('focusin', () => {
        folioStack.dataset.attentive = 'true';
      });
      authForm.addEventListener('focusout', () => {
        window.setTimeout(() => {
          if (!authForm.contains(document.activeElement)) {
            delete folioStack.dataset.attentive;
          }
        }, 0);
      });
      authForm.addEventListener('submit', () => {
        folioStack.dataset.closing = 'true';
      });
    }
  }

  const authSwitchLinks = Array.from(document.querySelectorAll('[data-auth-switch]'));
  if (authSwitchLinks.length && authForm) {
    const authNameWrap = document.getElementById('auth-name-wrap');
    const authNameInp = document.getElementById('name');
    const authEmailWrap = document.getElementById('email')?.closest('.field');
    const authEmailInp = document.getElementById('email');
    const authPwLabel = document.getElementById('auth-pw-label');
    const authPwInp = document.getElementById('password');
    const authHeading = document.getElementById('auth-heading');
    const authSub = document.getElementById('auth-sub');
    const authSubmitBtn = document.getElementById('auth-submit-btn');

    const applyAuthMode = (mode) => {
      const isReg = mode === 'register';
      document.documentElement.dataset.routeId = mode;
      document.title = (isReg ? 'Create account' : 'Sign in') + ' \u2014 PALIMPSEST';
      authForm.setAttribute('action', isReg ? '/register' : '/login');

      const activeTab = authSwitchLinks.find((a) => a.dataset.authSwitch === mode);
      const existingThumb = document.querySelector('.auth-tabs .seg-thumb');
      authSwitchLinks.forEach((a) => a.classList.toggle('active', a === activeTab));
      if (activeTab && existingThumb && existingThumb.parentElement !== activeTab) {
        activeTab.prepend(existingThumb);
      }

      if (authHeading) authHeading.textContent = isReg ? 'Create an account' : 'Sign in';
      if (authSub) authSub.textContent = isReg ? 'Create an account to start your bookshelf.' : 'Enter your email and password to continue.';
      if (authSubmitBtn) authSubmitBtn.textContent = isReg ? 'Create Account' : 'Sign in';

      if (authNameWrap) authNameWrap.hidden = !isReg;
      if (authNameInp) authNameInp.required = isReg;
      if (authEmailWrap) authEmailWrap.style.marginTop = isReg ? '12px' : '0';

      if (authPwLabel) authPwLabel.textContent = isReg ? 'Password (min 6 characters)' : 'Password';
      if (authPwInp) {
        authPwInp.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
        authPwInp.setAttribute('placeholder', isReg ? 'Create a password' : 'Enter password');
        if (isReg) authPwInp.setAttribute('minlength', '6');
        else authPwInp.removeAttribute('minlength');
      }

      if (window.location.pathname !== (isReg ? '/register' : '/login')) {
        history.replaceState(null, '', isReg ? '/register' : '/login');
      }
      (isReg ? authNameInp : authEmailInp)?.focus({ preventScroll: true });
    };

    authSwitchLinks.forEach((link) => {
      link.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        const targetMode = link.dataset.authSwitch;
        if (!targetMode) return;
        e.preventDefault();
        if (link.classList.contains('active')) return;
        if (!prefersReducedMotion && typeof document.startViewTransition === 'function') {
          document.startViewTransition(() => applyAuthMode(targetMode));
        } else {
          applyAuthMode(targetMode);
        }
      });
    });
  }

  // Manuscript live word count + exact Unicode code-point selection anchor for span rewrite
  const editor = document.getElementById('manuscript-editor');
  const wcEl = document.getElementById('word-count');
  const selStatus = document.getElementById('selection-state');
  const startIn = document.getElementById('span-start-cp');
  const endIn = document.getElementById('span-end-cp');
  const selPreview = document.getElementById('span-selected-preview');
  const candIn = document.getElementById('span-candidate');
  const spanBtn = document.getElementById('span-submit-btn');
  const aiBtn = document.getElementById('span-ai-btn');
  const aiInst = document.getElementById('span-instruction');
  const aiStatus = document.getElementById('span-ai-status');

  if (editor) {
    const manuscriptSheet = document.getElementById('manuscript-sheet');
    const prefsForm = document.getElementById('writer-prefs-form');
    const goalInp = document.getElementById('chapter-word-goal');
    const fontSel = document.getElementById('writer-font-select');
    const sheetSel = document.getElementById('writer-sheet-select');
    const goalReadout = document.getElementById('word-goal-readout');
    const goalFill = document.getElementById('word-goal-fill');
    const radarEl = document.getElementById('chapter-radar');

    const CHAPTER_TEMPLATES = {
      opening: `The air inside the room carried the faint scent of rain and old cedar.\n\n[Character Name] stood beside the window, turning the sealed envelope over once before breaking the wax. Outside, the street was already emptying.\n\n"You weren't meant to open that alone," a voice said from the doorway.`,
      confrontation: `"Set it on the desk," [Character A] said, without looking up from the ledger.\n\n[Character B] didn't move toward the lamp. "Not until you tell me what happened at the crossing."\n\nSilence stretched between them, measured only by the steady tick of the wall clock.`,
      discovery: `Beneath the loose floorboards of the study, wrapped in oiled linen, lay the [Item Name].\n\n[Character Name] lifted it into the light. Along the brass rim ran an inscription that contradicted every record in the archive.`,
      triptych: `I.\n\n[Opening scene: establish location, sensory detail, and immediate objective.]\n\n***\n\nII.\n\n[Middle turn: introduce complication, clue, or conflicting testimony.]\n\n***\n\nIII.\n\n[Closing beat: alter the stakes before the next chapter begins.]`,
      epigraph: `> "What the harbour keeps in salt, the ledger keeps in ink."\n> — Archive Fragment IV\n\nMorning came late to the stone quay. [Character Name] checked the iron lock twice before stepping inside.`,
      flashback: `[Present setting]: [Character Name] rested a hand against the cold banister, listening.\n\n***\n\nYears earlier, in this same hall, the lamps had been lit until dawn. [Past revelation scene.]\n\n***\n\nNow only dust remained along the sill, though the promise made that night still held.`,
      cultivation: `Inside the quiet grotto beneath [Sect Peak], spiritual Qi gathered in a slow, freezing tide.\n\n[Cultivator Name] steadied their breathing and drew the remaining essence of the [Spirit Pill / Jade Slip] down through the fractured meridian. Above the mountain pavilion, the first violet clouds of a heavenly tribulation began to turn.\n\n"If the bottleneck does not yield before dawn," [Master / Rival] murmured from outside the formation array, "the Dao heart will shatter."`,
      litrpg: `The dungeon door sealed behind the party with a low grind of granite.\n\n[System Notice: Floor 4 — Iron Sanctum. Retreat disabled until the Warden falls.]\n\n[Character Name] checked their remaining mana reserve and gripped the [Weapon / Relic]. "Cooldowns reset in twelve seconds. Hold the left pillar."`,
      scifi: `Amber telemetry pulsed across the bridge glass as the outer airlock registered a 0.4-bar drop.\n\n[Commander Name] leaned over the navigation console, eyes fixed on the light-delayed beacon bearing. "If that signal originated three AU out, it was sent before the colony went dark."`,
      mystery: `[Detective Name] set the stained dossier beside the brass desk lamp and turned the second page toward [Suspect Name].\n\n"Your alibi puts you at the harbour station at nine," [Detective Name] said quietly. "Yet the ledger clock stopped at eight-forty."`
    };

    let wcTimer = null;
    let prefsTimer = null;
    let scanTimer = null;

    const getGoalWords = () => Math.max(50, Number(goalInp?.value) || 1200);
    const countWords = (str) => {
      const t = str.trim();
      return t ? t.split(/\s+/u).length : 0;
    };

    const updateWc = () => {
      const words = countWords(editor.value);
      const goal = getGoalWords();
      const pct = Math.min(100, Math.round((words / goal) * 100));
      if (wcEl) wcEl.textContent = `${words} of ${goal} target words`;
      if (goalReadout) goalReadout.textContent = `${words.toLocaleString()} / ${goal.toLocaleString()} words (${pct}%)`;
      if (goalFill) goalFill.style.width = `${pct}%`;
    };

    const savePrefsAsync = () => {
      if (!prefsForm?.dataset?.prefsUrl) return;
      if (prefsTimer) clearTimeout(prefsTimer);
      prefsTimer = setTimeout(() => {
        const payload = {
          chapter_id: prefsForm.dataset.chapterId,
          target_words: goalInp ? Number(goalInp.value) || 1200 : undefined,
          font_style: fontSel ? fontSel.value : undefined,
          sheet_style: sheetSel ? sheetSel.value : undefined
        };
        fetch(prefsForm.dataset.prefsUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': prefsForm.dataset.csrf },
          body: JSON.stringify(payload)
        }).then(r => r.json()).then(data => {
          if (data?.undoId) {
            showUndoToast('Updated sheet & word goal', () => triggerServerUndo(data.undoId, prefsForm.dataset.csrf));
          }
        }).catch(() => {});
      }, 320);
    };

    if (fontSel && manuscriptSheet) {
      fontSel.addEventListener('change', () => {
        manuscriptSheet.dataset.fontStyle = fontSel.value;
        savePrefsAsync();
      });
    }
    if (sheetSel && manuscriptSheet) {
      sheetSel.addEventListener('change', () => {
        manuscriptSheet.dataset.sheetStyle = sheetSel.value;
        savePrefsAsync();
      });
    }
    if (goalInp) {
      goalInp.addEventListener('input', () => {
        updateWc();
        savePrefsAsync();
      });
    }

    document.querySelectorAll('[data-insert-template]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (editor.readOnly) return;
        const tpl = CHAPTER_TEMPLATES[btn.dataset.insertTemplate];
        if (!tpl) return;
        const prevValue = editor.value;
        const cur = editor.value.trim();
        editor.value = cur ? `${editor.value.replace(/\s+$/, '')}\n\n***\n\n${tpl}` : tpl;
        const menu = btn.closest('details.template-menu');
        if (menu) menu.open = false;
        editor.focus();
        updateWc();
        scheduleScan();
        showUndoToast('Inserted chapter template', () => {
          editor.value = prevValue;
          updateWc();
          scheduleScan();
        });
      });
    });

    // Live Chapter Radar rendering & one-click fact/entity tracking
    const renderRadarDom = (radar, activeFacts = null) => {
      if (!radarEl || !radar) return;
      const pidMatch = location.pathname.match(/^\/p\/([^/]+)/);
      const pidEnc = pidMatch ? pidMatch[1] : '';
      const totalEl = document.getElementById('radar-total-count');
      const sceneCountEl = document.getElementById('radar-scene-count');
      const untrackedEl = document.getElementById('radar-untracked-badge');
      const trackAllBtn = document.getElementById('radar-track-all-btn');

      if (totalEl) totalEl.textContent = String(radar.totalDetected || 0);
      if (sceneCountEl) sceneCountEl.textContent = String((radar.scenes || []).length);
      if (untrackedEl) {
        untrackedEl.textContent = radar.untrackedCount > 0 ? `${radar.untrackedCount} new to track` : 'All synced with World';
      }
      if (trackAllBtn) {
        trackAllBtn.hidden = !(radar.untrackedCount > 0);
        trackAllBtn.textContent = `+ Track all new (${radar.untrackedCount})`;
        trackAllBtn._untracked = [...(radar.characters || []), ...(radar.items || []), ...(radar.objects || []), ...(radar.places || [])].filter(x => !x.tracked);
      }

      ['characters', 'items', 'objects', 'places'].forEach(key => {
        const list = radar[key] || [];
        const countNode = radarEl.querySelector(`[data-radar-count="${key}"]`);
        const wrap = radarEl.querySelector(`[data-radar-list="${key}"]`);
        if (countNode) countNode.textContent = String(list.length);
        if (!wrap) return;
        wrap.textContent = '';
        if (!list.length) {
          const empty = document.createElement('span');
          empty.className = 'mini';
          empty.textContent = 'None in scene yet';
          wrap.appendChild(empty);
          return;
        }
        list.forEach(it => {
          const pill = document.createElement('span');
          pill.className = 'radar-pill ' + (it.tracked ? 'is-tracked' : 'is-new');
          const nm = document.createElement('span');
          nm.className = 'radar-pill-name';
          nm.textContent = it.name;
          pill.appendChild(nm);
          if (it.tracked) {
            const link = document.createElement('a');
            link.className = 'radar-pill-meta';
            link.href = `/p/${pidEnc}/entity/${it.entityId}`;
            link.textContent = `✓ ${it.factSummary ? it.factSummary.slice(0, 18) : 'In World'}`;
            pill.appendChild(link);
            if (!editor.readOnly) {
              const unBtn = document.createElement('button');
              unBtn.type = 'button';
              unBtn.className = 'radar-untrack-btn';
              unBtn.dataset.untrackEntity = it.entityId;
              unBtn.title = `Untrack ${it.name}`;
              unBtn.textContent = '×';
              pill.appendChild(unBtn);
            }
          } else if (!editor.readOnly) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'radar-track-btn';
            btn.dataset.quickTrack = '1';
            btn.dataset.name = it.name;
            btn.dataset.kind = it.kind;
            btn.dataset.pred = it.suggestedPredicate;
            btn.dataset.val = it.suggestedValue;
            btn.textContent = '+ Track';
            pill.appendChild(btn);
          }
          wrap.appendChild(pill);
        });
      });

      const scCount = radarEl.querySelector('[data-radar-count="scenes"]');
      const scWrap = radarEl.querySelector('[data-radar-list="scenes"]');
      if (scCount) scCount.textContent = String((radar.scenes || []).length);
      if (scWrap) {
        scWrap.textContent = '';
        if (!(radar.scenes || []).length) {
          const empty = document.createElement('span');
          empty.className = 'mini';
          empty.textContent = 'Start writing or use *** to segment multiple scenes automatically.';
          scWrap.appendChild(empty);
        } else {
          radar.scenes.forEach(sc => {
            const card = document.createElement('div');
            card.className = 'radar-scene-card';
            const r1 = document.createElement('div');
            r1.className = 'row';
            const st = document.createElement('strong');
            st.textContent = sc.title;
            const nu = document.createElement('span');
            nu.className = 'num';
            nu.textContent = `${sc.words}w · ${sc.setting}`;
            r1.append(st, nu);
            const r2 = document.createElement('div');
            r2.className = 'mini';
            r2.textContent = sc.characters?.length ? `Present: ${sc.characters.join(', ')}` : sc.opening;
            card.append(r1, r2);
            scWrap.appendChild(card);
          });
        }
      }

      if (Array.isArray(activeFacts)) {
        const factsList = document.getElementById('inspector-facts-list');
        const factsCountNum = document.getElementById('facts-count-num');
        if (factsCountNum) factsCountNum.textContent = String(activeFacts.length);
        if (factsList) {
          factsList.textContent = '';
          if (!activeFacts.length) {
            const emptyHint = document.createElement('p');
            emptyHint.className = 'mini';
            emptyHint.textContent = `No facts locked for Chapter ${radarEl.dataset.chapterPos || 1} yet. Click + Track in the Chapter Radar above or add one directly below:`;
            factsList.appendChild(emptyHint);
          }
          activeFacts.forEach(f => {
            const row = document.createElement('div');
            row.className = 'kv';
            const left = document.createElement('span');
            const a = document.createElement('a');
            a.href = `/p/${pidEnc}/entity/${f.subject_id}`;
            a.textContent = f.subject_name;
            left.append(a, ` · ${f.predicate}`);
            const right = document.createElement('span');
            right.className = 'actions';
            right.style.gap = '6px';
            const tg = document.createElement('span');
            const isWarn = ['destroyed', 'dead'].includes(String(f.object_value || '').toLowerCase());
            tg.className = `tag ${isWarn ? 'warn' : 'good'}`;
            tg.textContent = f.object_value;
            right.appendChild(tg);
            if (!editor.readOnly && !f.event_id) {
              const rm = document.createElement('button');
              rm.type = 'button';
              rm.className = 'fact-remove-btn';
              rm.dataset.removeFact = f.id;
              rm.title = 'Remove fact';
              rm.textContent = '×';
              right.appendChild(rm);
            }
            row.append(left, right);
            factsList.appendChild(row);
          });
        }
      }
    };

    const runRadarScan = async () => {
      if (!radarEl?.dataset?.scanUrl) return;
      try {
        const res = await fetch(radarEl.dataset.scanUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': radarEl.dataset.csrf },
          body: JSON.stringify({ chapter_id: radarEl.dataset.chapterId, content: editor.value })
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.radar) renderRadarDom(data.radar, data.activeFacts);
      } catch {}
    };

    const scheduleScan = () => {
      if (!radarEl) return;
      if (scanTimer) clearTimeout(scanTimer);
      scanTimer = setTimeout(runRadarScan, 650);
    };

    if (radarEl) {
      const rescanBtn = document.getElementById('radar-rescan-btn');
      const trackAllBtn = document.getElementById('radar-track-all-btn');
      if (rescanBtn) rescanBtn.addEventListener('click', runRadarScan);

      radarEl.addEventListener('click', async (e) => {
        const unBtn = e.target?.closest?.('[data-untrack-entity]');
        if (unBtn && !unBtn.disabled) {
          unBtn.disabled = true;
          const pidMatch = location.pathname.match(/^\/p\/([^/]+)/);
          if (!pidMatch) return;
          try {
            const res = await fetch(`/p/${pidMatch[1]}/entity/${encodeURIComponent(unBtn.dataset.untrackEntity)}/delete`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': radarEl.dataset.csrf },
              body: JSON.stringify({ current_content: editor.value })
            });
            const data = await res.json();
            if (res.ok && data.ok) {
              renderRadarDom(data.radar, data.activeFacts);
              if (data.undoId) showUndoToast('Removed from World Bible', () => triggerServerUndo(data.undoId, radarEl.dataset.csrf, runRadarScan));
            }
          } finally { unBtn.disabled = false; }
          return;
        }
        const btn = e.target?.closest?.('[data-quick-track]');
        if (!btn || btn.disabled) return;
        const trackedName = btn.dataset.name;
        btn.disabled = true;
        btn.textContent = 'Saving…';
        try {
          const res = await fetch(radarEl.dataset.trackUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': radarEl.dataset.csrf },
            body: JSON.stringify({
              chapter_id: radarEl.dataset.chapterId,
              valid_from: Number(radarEl.dataset.chapterPos) || 1,
              name: btn.dataset.name,
              kind: btn.dataset.kind,
              predicate: btn.dataset.pred,
              object_value: btn.dataset.val,
              current_content: editor.value
            })
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            renderRadarDom(data.radar, data.activeFacts);
            if (data.undoId) showUndoToast(`Tracked "${trackedName}"`, () => triggerServerUndo(data.undoId, radarEl.dataset.csrf, runRadarScan));
          }
        } catch {
          btn.disabled = false;
          btn.textContent = '+ Track';
        }
      });

      if (trackAllBtn) {
        trackAllBtn.addEventListener('click', async () => {
          const pills = [...radarEl.querySelectorAll('[data-quick-track]')];
          if (!pills.length) return;
          trackAllBtn.disabled = true;
          trackAllBtn.textContent = 'Tracking…';
          const elements = pills.map(b => ({
            name: b.dataset.name,
            kind: b.dataset.kind,
            predicate: b.dataset.pred,
            objectValue: b.dataset.val
          }));
          try {
            const res = await fetch(radarEl.dataset.trackUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': radarEl.dataset.csrf },
              body: JSON.stringify({
                chapter_id: radarEl.dataset.chapterId,
                valid_from: Number(radarEl.dataset.chapterPos) || 1,
                elements,
                current_content: editor.value
              })
            });
            const data = await res.json();
            if (res.ok && data.ok) {
              renderRadarDom(data.radar, data.activeFacts);
              if (data.undoId) showUndoToast(`Tracked ${elements.length} element(s)`, () => triggerServerUndo(data.undoId, radarEl.dataset.csrf, runRadarScan));
            }
          } finally {
            trackAllBtn.disabled = false;
          }
        });
      }
    }

    const quickFactForm = document.getElementById('inspector-quick-fact-form');
    if (quickFactForm && radarEl) {
      const kindSel = document.getElementById('qf-kind');
      const predSel = document.getElementById('qf-pred');
      const valInp = document.getElementById('qf-val');
      if (kindSel && predSel && valInp) {
        kindSel.addEventListener('change', () => {
          if (kindSel.value === 'Character') { predSel.value = 'liveness'; if (!valInp.value) valInp.placeholder = 'e.g. alive, dead'; }
          else if (kindSel.value === 'Item') { predSel.value = 'status'; if (!valInp.value) valInp.placeholder = 'e.g. intact, destroyed'; }
          else if (kindSel.value === 'Object' || kindSel.value === 'Place') { predSel.value = 'location'; }
        });
      }
      quickFactForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(quickFactForm);
        const submitBtn = quickFactForm.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        try {
          const res = await fetch(quickFactForm.action, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': radarEl.dataset.csrf },
            body: JSON.stringify({
              chapter_id: fd.get('chapter_id'),
              valid_from: Number(fd.get('valid_from')) || 1,
              name: fd.get('name'),
              kind: fd.get('kind'),
              predicate: fd.get('predicate'),
              object_value: fd.get('object_value'),
              current_content: editor.value
            })
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            renderRadarDom(data.radar, data.activeFacts);
            const nameIn = document.getElementById('qf-name');
            if (nameIn) nameIn.value = '';
            if (valInp) valInp.value = '';
            if (data.undoId) showUndoToast('Saved fact to World Bible', () => triggerServerUndo(data.undoId, radarEl.dataset.csrf, runRadarScan));
          }
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }

    const factsListWrap = document.getElementById('inspector-facts-list');
    if (factsListWrap && radarEl) {
      factsListWrap.addEventListener('click', async (e) => {
        const rmBtn = e.target?.closest?.('[data-remove-fact]');
        if (!rmBtn || rmBtn.disabled) return;
        const pidMatch = location.pathname.match(/^\/p\/([^/]+)/);
        if (!pidMatch) return;
        rmBtn.disabled = true;
        try {
          const res = await fetch(`/p/${pidMatch[1]}/facts/${encodeURIComponent(rmBtn.dataset.removeFact)}/delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': radarEl.dataset.csrf },
            body: JSON.stringify({ current_content: editor.value })
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            renderRadarDom(data.radar, data.activeFacts);
            if (data.undoId) showUndoToast('Removed timeline fact', () => triggerServerUndo(data.undoId, radarEl.dataset.csrf, runRadarScan));
          }
        } finally { rmBtn.disabled = false; }
      });
    }

    const scheduleWc = () => {
      if (wcTimer) clearTimeout(wcTimer);
      wcTimer = setTimeout(updateWc, 80);
    };
    let hadRange = false;
    const captureSel = () => {
      if (!startIn || !endIn) return;
      if (editor.selectionStart === editor.selectionEnd) {
        if (!hadRange) return;
        hadRange = false;
        startIn.value = ''; endIn.value = '';
        if (selStatus) selStatus.textContent = 'Highlight any sentence to rewrite just that passage (manually or with AI).';
        if (spanBtn) spanBtn.disabled = true;
        if (aiBtn) aiBtn.disabled = true;
        return;
      }
      hadRange = true;
      const startCp = Array.from(editor.value.slice(0, editor.selectionStart)).length;
      const endCp = Array.from(editor.value.slice(0, editor.selectionEnd)).length;
      const selected = editor.value.slice(editor.selectionStart, editor.selectionEnd);
      const selWords = selected.trim() ? selected.trim().split(/\s+/u).length : 0;
      startIn.value = String(startCp);
      endIn.value = String(endCp);
      if (selPreview) selPreview.textContent = selected;
      if (candIn && !candIn.dataset.touched) candIn.value = selected;
      if (selStatus) selStatus.textContent = `Selected ${selWords} word${selWords === 1 ? '' : 's'} — ready to rewrite.`;
      if (!editor.readOnly) {
        if (spanBtn) spanBtn.disabled = false;
        if (aiBtn) aiBtn.disabled = false;
      }
    };
    const saveForm = editor.closest('form');
    const saveSubmitBtn = saveForm?.querySelector('button[type="submit"]');
    const initialEditorVal = editor.value;
    let isEditorDirty = false;
    const syncDirtyState = () => {
      if (editor.readOnly) return;
      isEditorDirty = editor.value !== initialEditorVal;
      editor.dataset.dirty = isEditorDirty ? 'true' : 'false';
      if (saveSubmitBtn) {
        if (!saveSubmitBtn.dataset.baseLabel) saveSubmitBtn.dataset.baseLabel = saveSubmitBtn.textContent;
        saveSubmitBtn.textContent = isEditorDirty ? `${saveSubmitBtn.dataset.baseLabel} •` : saveSubmitBtn.dataset.baseLabel;
      }
    };
    if (saveForm && !editor.readOnly) {
      saveForm.addEventListener('submit', () => { isEditorDirty = false; });
      window.addEventListener('beforeunload', (e) => {
        if (isEditorDirty) { e.preventDefault(); e.returnValue = ''; }
      });
      editor.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          isEditorDirty = false;
          saveForm.requestSubmit();
        }
      });
    }

    editor.addEventListener('input', () => { syncDirtyState(); scheduleWc(); captureSel(); scheduleScan(); });
    ['select', 'keyup', 'pointerup'].forEach(ev => editor.addEventListener(ev, captureSel));
    if (candIn) candIn.addEventListener('input', () => { candIn.dataset.touched = '1'; });
    if (aiBtn) {
      aiBtn.addEventListener('click', async () => {
        const selectedText = selPreview ? selPreview.textContent : '';
        if (!selectedText || selectedText === 'None selected' || editor.readOnly) return;
        aiBtn.disabled = true;
        if (aiStatus) aiStatus.textContent = 'Drafting revision…';
        try {
          const res = await fetch(aiBtn.dataset.aiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': aiBtn.dataset.csrf },
            body: JSON.stringify({
              chapter_id: aiBtn.dataset.chapterId,
              selected_text: selectedText,
              instruction: aiInst ? aiInst.value : '',
              surrounding: editor.value.slice(0, 600)
            })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message || 'AI suggestion failed');
          if (candIn) { candIn.value = data.candidate; candIn.dataset.touched = '1'; }
          if (aiStatus) aiStatus.textContent = `Proposed by ${data.provider} (${data.tokensIn} in / ${data.tokensOut} out tokens). Review before applying.`;
        } catch (err) {
          if (aiStatus) aiStatus.textContent = err.message;
        } finally {
          aiBtn.disabled = false;
        }
      });
    }
  }

  // Live SSE streaming on AI Draft Console when a run is active
  const streamEl = document.getElementById('run-sse-stream');
  if (streamEl && streamEl.dataset.streamUrl && streamEl.dataset.active === 'true') {
    const logList = document.getElementById('run-event-log');
    const countEl = document.getElementById('run-milestone-count');
    const previewWrap = document.getElementById('live-preview-wrap');
    const previewEl = document.getElementById('live-prose-preview');
    const wordsEl = document.getElementById('live-prose-words');
    const EVENT_LABELS = {
      'run.accepted': 'Accepted',
      'stage.changed': 'Stage',
      'prose.delta': 'Draft Saved',
      'claims.extracted': 'World Claims',
      'validation.finding': 'Rule Finding',
      'run.staged': 'Ready for Review',
      'run.needs_review': 'Needs Review',
      'run.canceled': 'Canceled',
      'run.failed': 'Failed'
    };
    const es = new EventSource(streamEl.dataset.streamUrl);
    es.onmessage = ev => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'prose.stream') {
          if (previewWrap) previewWrap.hidden = false;
          if (previewEl && data.payload?.text) previewEl.textContent = data.payload.text;
          if (wordsEl && data.payload?.words !== undefined) wordsEl.textContent = `${data.payload.words} words (streaming…)`;
          return;
        }
        if (data.type === 'prose.delta' && /^Streaming from /i.test(data.message || '')) return;
        if (logList) {
          const item = document.createElement('div');
          item.className = 'audit-item';
          const num = document.createElement('div');
          num.className = 'num';
          num.textContent = EVENT_LABELS[data.type] || data.type;
          const p = document.createElement('p');
          p.textContent = data.message;
          item.append(num, p);
          logList.appendChild(item);
          if (countEl) countEl.textContent = String(logList.children.length);
          logList.scrollTop = logList.scrollHeight;
        }
        if (['run.staged', 'run.needs_review', 'run.canceled', 'run.failed'].includes(data.type)) {
          finished = true;
          es.close();
          setTimeout(() => location.reload(), 450);
        }
      } catch { }
    };
    let finished = false;
    let errRetries = 0;
    es.onerror = () => {
      if (finished) {
        es.close();
        return;
      }
      errRetries += 1;
      if (errRetries > 6) {
        es.close();
        setTimeout(() => location.reload(), 1200);
      }
    };
    window.addEventListener('pagehide', () => { finished = true; es.close(); }, { once: true });
  }

  // Smooth AJAX dismissal for First-Time Section Pointers (zero reload)
  document.querySelectorAll('form[action="/tips/dismiss"]').forEach(form => {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const card = form.closest('.section-pointer');
      const body = new URLSearchParams(new FormData(form));
      try {
        const res = await fetch('/tips/dismiss', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body
        });
        if (res.ok && card) {
          const data = await res.json().catch(() => ({}));
          card.classList.add('dismissing');
          setTimeout(() => card.remove(), 280);
          const csrfInp = form.querySelector('input[name="_csrf"]');
          if (data.undoId && csrfInp) {
            showUndoToast('Section pointer hidden', () => triggerServerUndo(data.undoId, csrfInp.value));
          }
          return;
        }
      } catch { }
      form.submit();
    });
  });

  // Tabbed Write Studio Inspector (View-Transition FLIP pill glide)
  const tabBtns = [...document.querySelectorAll('[data-tab-target]')];
  const tabPanes = [...document.querySelectorAll('[data-tab-pane]')];
  if (tabBtns.length) {
    tabBtns.forEach(btn => btn.addEventListener('click', () => {
      const target = btn.dataset.tabTarget;
      const applyTab = () => {
        tabBtns.forEach(b => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
          b.style.viewTransitionName = active ? 'inspector-tab-pill' : '';
        });
        tabPanes.forEach(p => { p.hidden = p.dataset.tabPane !== target; });
      };
      if (document.startViewTransition && !prefersReducedMotion) {
        const curActive = tabBtns.find(b => b.classList.contains('active'));
        if (curActive) curActive.style.viewTransitionName = 'inspector-tab-pill';
        const vt = document.startViewTransition(applyTab);
        vt.finished.finally(() => tabBtns.forEach(b => { b.style.viewTransitionName = ''; }));
      } else {
        applyTab();
      }
    }));
  }

  // World Bible Entity Filter Chips (View-Transition card FLIP)
  const filterChips = [...document.querySelectorAll('[data-filter-kind]')];
  const entityCards = [...document.querySelectorAll('[data-entity-kind]')];
  if (filterChips.length) {
    filterChips.forEach(chip => chip.addEventListener('click', () => {
      const kind = chip.dataset.filterKind;
      const applyFilter = () => {
        filterChips.forEach(c => c.classList.toggle('active', c === chip));
        entityCards.forEach(card => {
          card.hidden = kind !== 'ALL' && card.dataset.entityKind !== kind;
        });
      };
      if (document.startViewTransition && !prefersReducedMotion) {
        entityCards.forEach((card, idx) => { card.style.viewTransitionName = `entity-card-${idx}`; });
        const vt = document.startViewTransition(applyFilter);
        vt.finished.finally(() => entityCards.forEach(card => { card.style.viewTransitionName = ''; }));
      } else {
        applyFilter();
      }
    }));
  }

  // Slide-Over Drawers & iOS Touch Swipe-to-Dismiss
  let localModelsLoaded = false;
  const loadLocalLlamaModels = async () => {
    if (localModelsLoaded) return;
    const slot = document.querySelector('[data-local-models-slot]');
    if (!slot) return;
    localModelsLoaded = true;
    try {
      const res = await fetch('/ai/local-models', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      slot.textContent = '';
      if (!data.reachable) {
        const msg = document.createElement('span');
        msg.className = 'mini';
        msg.textContent = 'Local runtime not running on 127.0.0.1:11434 (start it anytime to use local models).';
        slot.appendChild(msg);
        return;
      }
      if (!Array.isArray(data.models) || data.models.length === 0) {
        const msg = document.createElement('span');
        msg.className = 'mini';
        msg.textContent = 'Connected to 127.0.0.1:11434 · Type a local model tag above (e.g. llama3.2).';
        slot.appendChild(msg);
        return;
      }
      const lbl = document.createElement('span');
      lbl.className = 'mini';
      lbl.textContent = 'Installed locally (click to select):';
      slot.appendChild(lbl);
      const modelInp = document.getElementById('ai-model-local_llama');
      const enableChk = document.getElementById('ai-enable-local_llama');
      data.models.slice(0, 8).forEach(name => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip' + (modelInp && modelInp.value === name ? ' active' : '');
        btn.textContent = name;
        btn.addEventListener('click', () => {
          if (modelInp) {
            modelInp.value = name;
            modelInp.classList.remove('ai-populated');
            void modelInp.offsetWidth;
            modelInp.classList.add('ai-populated');
          }
          if (enableChk) enableChk.checked = true;
          slot.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === btn));
        });
        slot.appendChild(btn);
      });
    } catch {
      localModelsLoaded = false;
    }
  };

  const runProviderSelect = document.getElementById('run-provider');
  const runSubmitBtn = document.getElementById('run-submit-btn');
  if (runProviderSelect && runSubmitBtn && !runSubmitBtn.disabled) {
    runProviderSelect.addEventListener('change', () => {
      const opt = runProviderSelect.selectedOptions?.[0];
      const model = opt?.dataset?.model || '';
      if (model) runSubmitBtn.textContent = `Generate Draft (${model})`;
    });
  }
  const runChapterSelect = document.getElementById('run-ch');
  if (runChapterSelect && streamEl && streamEl.dataset.active !== 'true') {
    runChapterSelect.addEventListener('change', () => {
      if (runChapterSelect.value) {
        location.href = `${location.pathname}?chapter=${encodeURIComponent(runChapterSelect.value)}`;
      }
    });
  }

  document.querySelectorAll('[data-open-drawer]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.openDrawer;
      openDrawer(document.getElementById(targetId));
      if (targetId === 'drawer-cloud-ai') loadLocalLlamaModels();
    });
  });
  document.querySelectorAll('[data-close-drawer]').forEach(btn => {
    btn.addEventListener('click', () => closeDrawer(btn.closest('.slide-drawer')));
  });
  document.querySelectorAll('.slide-drawer').forEach(drawer => {
    drawer.addEventListener('click', e => { if (e.target === drawer) closeDrawer(drawer); });
    const panelEl = drawer.querySelector('.drawer-panel');
    if (!panelEl || prefersReducedMotion) return;
    let sx = 0, sy = 0, st = 0, mode = '', lastDist = 0;
    panelEl.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.target?.closest?.('input[type="range"],select,textarea')) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      st = performance.now();
      mode = '';
      lastDist = 0;
    }, { passive: true });
    panelEl.addEventListener('touchmove', (e) => {
      if (!st || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (!mode) {
        if (Math.hypot(dx, dy) < 8) return;
        const isBottomSheet = window.matchMedia('(max-width: 640px)').matches;
        if (isBottomSheet && dy > 0 && Math.abs(dy) > Math.abs(dx) && panelEl.scrollTop <= 0) {
          mode = 'bottom';
        } else if (!isBottomSheet && drawerMq.matches && dx > 0 && Math.abs(dx) > Math.abs(dy)) {
          mode = 'right';
        } else {
          mode = 'none';
        }
      }
      if (mode === 'bottom') {
        lastDist = Math.max(0, dy);
        panelEl.style.transition = 'none';
        panelEl.style.transform = `translateY(${lastDist}px)`;
      } else if (mode === 'right') {
        lastDist = Math.max(0, dx);
        panelEl.style.transition = 'none';
        panelEl.style.transform = `translateX(${lastDist}px)`;
      }
    }, { passive: true });
    panelEl.addEventListener('touchend', () => {
      if (!st) return;
      const elapsed = Math.max(1, performance.now() - st);
      const velocity = lastDist / elapsed;
      st = 0;
      if (mode === 'bottom' || mode === 'right') {
        if (lastDist > 72 || (lastDist > 24 && velocity > 0.45)) {
          panelEl.style.transition = '';
          closeDrawer(drawer);
        } else {
          panelEl.style.transition = 'transform 340ms var(--ios-spring)';
          panelEl.style.transform = 'translate(0, 0)';
          setTimeout(() => {
            if (!drawer.hidden && !drawer.classList.contains('is-closing')) {
              panelEl.style.transition = '';
              panelEl.style.transform = '';
            }
          }, 350);
        }
      }
      mode = '';
      lastDist = 0;
    }, { passive: true });
  });

  // Touch swipe-left to close mobile/tablet sidebar drawer
  if (sidebar && !prefersReducedMotion) {
    let sx = 0, sy = 0, st = 0, dragging = false, lastDrag = 0;
    sidebar.addEventListener('touchstart', (e) => {
      if (!drawerMq.matches || !sidebar.classList.contains('open') || e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      st = performance.now();
      dragging = false;
      lastDrag = 0;
    }, { passive: true });
    sidebar.addEventListener('touchmove', (e) => {
      if (!st || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (!dragging && Math.hypot(dx, dy) > 8) {
        if (dx < 0 && Math.abs(dx) > Math.abs(dy)) dragging = true;
        else { st = 0; return; }
      }
      if (dragging) {
        lastDrag = Math.max(0, -dx);
        sidebar.style.transition = 'none';
        sidebar.style.transform = `translateX(${-lastDrag}px)`;
      }
    }, { passive: true });
    sidebar.addEventListener('touchend', () => {
      if (!st) return;
      const vel = lastDrag / Math.max(1, performance.now() - st);
      st = 0;
      if (dragging && (lastDrag > 72 || (lastDrag > 24 && vel > 0.45))) {
        setDrawer(false);
      } else if (dragging) {
        sidebar.style.transition = 'transform 320ms var(--ios-spring)';
        sidebar.style.transform = '';
        setTimeout(() => { sidebar.style.transition = ''; }, 330);
      }
      dragging = false;
      lastDrag = 0;
    }, { passive: true });
  }

  // Smooth <details> accordion animation for Workflow, Radar & Engine nav
  if (!prefersReducedMotion) {
    document.querySelectorAll('details.workflow-summary, details.nav-details, details.chapter-radar, details.passed-list').forEach(det => {
      const summary = det.querySelector(':scope > summary');
      if (!summary || typeof det.animate !== 'function') return;
      summary.addEventListener('click', (e) => {
        e.preventDefault();
        if (det._anim) { det._anim.cancel(); det._anim = null; }
        det.style.overflow = 'hidden';
        const isClosing = det.open;
        if (isClosing) {
          const startH = `${det.offsetHeight}px`;
          const endH = `${summary.offsetHeight + parseFloat(getComputedStyle(det).paddingTop) + parseFloat(getComputedStyle(det).paddingBottom)}px`;
          det._anim = det.animate({ height: [startH, endH] }, { duration: 250, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
          det._anim.onfinish = () => { det.open = false; det.style.height = ''; det.style.overflow = ''; det._anim = null; };
          det._anim.oncancel = () => { det.style.height = ''; det.style.overflow = ''; det._anim = null; };
        } else {
          const startH = `${det.offsetHeight}px`;
          det.open = true;
          const endH = `${det.scrollHeight}px`;
          det._anim = det.animate({ height: [startH, endH] }, { duration: 280, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
          det._anim.onfinish = () => { det.style.height = ''; det.style.overflow = ''; det._anim = null; };
          det._anim.oncancel = () => { det.style.height = ''; det.style.overflow = ''; det._anim = null; };
        }
      });
    });
  }

  // Live Pacing Mix Bar in Book Blueprint Studio
  const mixInputs = [...document.querySelectorAll('[data-mix]')];
  if (mixInputs.length) {
    const updateMix = () => {
      const vals = {};
      let sum = 0;
      mixInputs.forEach(inp => {
        const key = inp.dataset.mix;
        const v = Math.max(0, Number(inp.value) || 0);
        vals[key] = v;
        sum += v;
        const lbl = document.getElementById(`mix-val-${key}`);
        if (lbl) lbl.textContent = `${v}%`;
      });
      const denom = sum > 0 ? sum : 1;
      Object.entries(vals).forEach(([key, v]) => {
        const seg = document.querySelector(`.mix-seg.${key}`);
        if (seg) seg.style.flexGrow = String((v / denom) * 100);
      });
    };
    mixInputs.forEach(inp => inp.addEventListener('input', updateMix));
    updateMix();
  }

  // Structured Continuity Rule Studio (/setup & /p/:pid/rules) — Dynamic Multi-Genre, Manual + AI Guide
  const RULE_MODE_SHORT = {
    world_invariant: 'World Law',
    state_gate: 'State Gate',
    progression_cap: 'Tier Cap',
    chapter_lock: 'Ch. Lock',
    lexical_guard: 'Lexical'
  };

  const DEFAULT_LENS = {
    key: 'literary',
    label: 'Universal & Literary',
    placeholders: {
      name: 'e.g. Unbroken Chain of Possession',
      predicate: 'status',
      blocked: 'missing, locked, damaged, sealed',
      tiers: 'Novice, Journeyman, Master, Senior',
      verbs: 'unlock, read, present, wield, enter',
      phrase: 'little did they know, suddenly',
      desc: 'Any sealed letter, key, or heirloom marked missing or locked cannot be used until recovered on-page.'
    }
  };

  let genreLenses = [DEFAULT_LENS];
  const lensesEl = document.getElementById('palimpsest-genre-lenses');
  if (lensesEl) {
    try {
      const parsed = JSON.parse(lensesEl.textContent || '[]');
      if (Array.isArray(parsed) && parsed.length) genreLenses = parsed;
    } catch {}
  }

  const inferClientGenreKey = (hintText = '', domainVal = 'narrative') => {
    if (domainVal === 'curriculum') return 'curriculum';
    const s = String(hintText || '').toLowerCase();
    if (!s) return 'literary';
    if (/\b(mystery|noir|detective|forensic|conspiracy|alibi|murder|suspect|crime)\b/.test(s)) return 'mystery';
    if (/\b(sci-fi|scifi|space|cyberpunk|orbital|starship|colony|ai\s*core|post-collapse)\b/.test(s)) return 'scifi';
    if (/\b(romantasy|romance|slow\s*burn|fated|courtship|ballroom|rival\s*courts)\b/.test(s)) return 'romantasy';
    if (/\b(litrpg|system|gamelit|dungeon|level|raid|guild|isekai|portal|summoned)\b/.test(s)) return 'litrpg';
    if (/\b(horror|gothic|supernatural|haunt|curse|anomaly|asylum|infection|dread)\b/.test(s)) return 'horror';
    if (/\b(historical|jazz-age|regency|victorian|court\s*intrigue|succession|treaty)\b/.test(s)) return 'historical';
    if (/\b(xianxia|xuanhuan|cultivation|wuxia|jianghu|neigong|qi|dao|sect|immortal|meridian)\b/.test(s)) return 'cultivation';
    if (/\b(fantasy|magic|kingdom|dragon|eldritch|grimoire|pantheon|mythic)\b/.test(s)) return 'fantasy';
    if (/\b(course|curriculum|math|stem|physics|algebra|biology|lesson|computer\s*science)\b/.test(s)) return 'curriculum';
    return 'literary';
  };

  const getLensByKey = (key) => genreLenses.find(g => g.key === key) || DEFAULT_LENS;
  let activeGenreLens = DEFAULT_LENS;

  const renderLogicPillbar = (targetEl, { mode, severity, predicate, blocked, tiers, verbs, unlock, phrase }, lens = activeGenreLens) => {
    if (!targetEl) return;
    targetEl.textContent = '';
    const ph = lens?.placeholders || DEFAULT_LENS.placeholders;
    const mkChip = (tagText, valText, tone = '') => {
      const chip = document.createElement('span');
      chip.className = 'logic-chip' + (tone ? ` ${tone}` : '');
      const k = document.createElement('strong');
      k.textContent = tagText;
      const v = document.createElement('span');
      v.textContent = valText;
      chip.append(k, v);
      return chip;
    };
    const mkArrow = () => {
      const ar = document.createElement('span');
      ar.className = 'logic-arrow';
      ar.textContent = '→';
      return ar;
    };

    const sevAction = severity === 'BLOCKING'
      ? 'Block Approval + 3× Auto-Repair'
      : severity === 'ADVISORY'
        ? 'Guide AI + Log Advisory'
        : 'Flag Review + Feed AI Retry';
    const sevTone = severity === 'BLOCKING' ? 'blocking' : severity === 'ADVISORY' ? 'advisory' : 'review';

    if (mode === 'state_gate') {
      targetEl.append(
        mkChip('IF', `Entity.${predicate || ph.predicate} ∈ [${blocked || ph.blocked}]`),
        mkArrow(),
        mkChip('WHEN', `prose uses [${verbs || ph.verbs}]`),
        mkArrow(),
        mkChip('THEN', sevAction, sevTone)
      );
    } else if (mode === 'progression_cap') {
      targetEl.append(
        mkChip('IF', `Entity.${predicate || ph.predicate} < invoked tier${tiers ? ` (${tiers})` : ''}`),
        mkArrow(),
        mkChip('WHEN', `prose uses [${verbs || ph.verbs}]`),
        mkArrow(),
        mkChip('THEN', sevAction, sevTone)
      );
    } else if (mode === 'chapter_lock') {
      targetEl.append(
        mkChip('IF', `Chapter V < Ch ${unlock || 5}`),
        mkArrow(),
        mkChip('WHEN', `draft mentions [${phrase || 'locked reveal terms'}]`),
        mkArrow(),
        mkChip('THEN', sevAction, sevTone)
      );
    } else if (mode === 'lexical_guard') {
      targetEl.append(
        mkChip('SCAN', `Every sentence for [${phrase || ph.phrase}]`),
        mkArrow(),
        mkChip('AI', 'Injected as banned register'),
        mkArrow(),
        mkChip('THEN', sevAction, sevTone)
      );
    } else {
      targetEl.append(
        mkChip('CONTRACT', `Injected as [${severity || 'REVIEW'}] world law in AI Draft & Rewrite`),
        ...(phrase ? [mkArrow(), mkChip('BANS', phrase)] : []),
        mkArrow(),
        mkChip('THEN', sevAction, sevTone)
      );
    }
  };

  const applyLensPlaceholdersToContainer = (container, lens = activeGenreLens) => {
    if (!container || !lens?.placeholders) return;
    const ph = lens.placeholders;
    const setPh = (sel, text) => {
      const el = container.querySelector(sel);
      if (el) el.placeholder = text;
    };
    setPh('[name="extra_rule_name"], [name="name"]', ph.name);
    setPh('[name="extra_rule_predicate"], [name="target_predicate"]', `e.g. ${ph.predicate}, status, location`);
    setPh('[name="extra_rule_blocked"], [name="blocked_values"]', `e.g. ${ph.blocked}`);
    setPh('[name="extra_rule_tiers"], [name="tier_order"]', `e.g. ${ph.tiers}`);
    setPh('[name="extra_rule_verbs"], [name="trigger_verbs"]', `e.g. ${ph.verbs}`);
    setPh('[name="extra_rule_phrase"], [name="forbidden_phrase"]', `e.g. ${ph.phrase}`);
    setPh('[name="extra_rule_desc"], [name="description"]', ph.desc);
  };

  const wireStructuredRuleContainer = (container, onUpdate = null) => {
    if (!container) return;
    const modeSel = container.querySelector('[data-rule-mode-select]');
    const modePills = [...container.querySelectorAll('[data-mode-pill]')];
    const sevSel = container.querySelector('[name="extra_rule_severity"], [name="severity"]');
    const predInp = container.querySelector('[name="extra_rule_predicate"], [name="target_predicate"]');
    const blockedInp = container.querySelector('[name="extra_rule_blocked"], [name="blocked_values"]');
    const tiersInp = container.querySelector('[name="extra_rule_tiers"], [name="tier_order"]');
    const verbsInp = container.querySelector('[name="extra_rule_verbs"], [name="trigger_verbs"]');
    const unlockInp = container.querySelector('[name="extra_rule_unlock"], [name="unlock_chapter"]');
    const phraseInp = container.querySelector('[name="extra_rule_phrase"], [name="forbidden_phrase"]');
    const phraseWrap = container.querySelector('[data-phrase-wrap]');
    const descWrap = container.querySelector('[data-desc-wrap]');
    const phraseLbl = container.querySelector('[data-phrase-label]');
    const readout = container.querySelector('[data-rule-readout]');

    const refresh = () => {
      const mode = modeSel ? modeSel.value : 'world_invariant';
      modePills.forEach(p => p.classList.toggle('active', p.dataset.modePill === mode));

      container.querySelectorAll('[data-mode-field]').forEach(wrap => {
        const modes = (wrap.dataset.modeField || '').split(',').map(s => s.trim());
        wrap.hidden = !modes.includes(mode);
      });

      // Dynamic 12-column grid balance so zero fields are ever orphaned
      if (phraseWrap && descWrap) {
        phraseWrap.className = 'field';
        descWrap.className = 'field';
        if (mode === 'chapter_lock') {
          phraseWrap.classList.add('col-9');
          descWrap.classList.add('col-12');
        } else if (mode === 'lexical_guard') {
          phraseWrap.classList.add('col-6');
          descWrap.classList.add('col-6');
        } else {
          // world_invariant, state_gate, progression_cap: pair Law (8) + Optional Phrases (4) = 12 cols
          descWrap.classList.add('col-8');
          phraseWrap.classList.add('col-4');
        }
      }

      if (phraseLbl) {
        phraseLbl.textContent = mode === 'chapter_lock'
          ? 'Premature reveal / spoiler phrases locked before unlock chapter'
          : mode === 'lexical_guard'
            ? 'Forbidden words / anachronisms (comma-separated)'
            : 'Optional banned phrases';
      }

      renderLogicPillbar(readout, {
        mode,
        severity: sevSel?.value || 'REVIEW',
        predicate: predInp?.value?.trim() || '',
        blocked: blockedInp?.value?.trim() || '',
        tiers: tiersInp?.value?.trim() || '',
        verbs: verbsInp?.value?.trim() || '',
        unlock: unlockInp?.value || '5',
        phrase: phraseInp?.value?.trim() || ''
      }, activeGenreLens);

      if (typeof onUpdate === 'function') onUpdate();
    };

    modePills.forEach(pill => {
      pill.addEventListener('click', () => {
        if (!modeSel) return;
        modeSel.value = pill.dataset.modePill;
        modeSel.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });

    [modeSel, sevSel, predInp, blockedInp, tiersInp, verbsInp, unlockInp, phraseInp].forEach(el => {
      if (!el) return;
      el.addEventListener('input', refresh);
      el.addEventListener('change', refresh);
    });
    applyLensPlaceholdersToContainer(container, activeGenreLens);
    refresh();
    container._refreshRuleMode = refresh;
  };

  document.querySelectorAll('[data-structured-rule-form]').forEach(f => wireStructuredRuleContainer(f));

  // Tabbed Continuity Rule Studio on New Work (/setup)
  const setupArchitect = document.getElementById('setup-rule-architect');
  const setupRulesWrap = document.getElementById('setup-extra-rules');
  const setupTabbar = document.getElementById('setup-rule-tabbar');
  const setupTablist = document.getElementById('setup-rule-tablist');
  const toggleAllTabsBtn = document.getElementById('toggle-all-rule-tabs-btn');
  const setupRuleCountInp = document.getElementById('setup-rule-count');
  const setupRuleCountPills = [...document.querySelectorAll('[data-rule-count-pick]')];
  const aiFillRulesBtn = document.getElementById('ai-fill-rules-btn');
  const aiRuleCountPrompt = document.getElementById('ai-rule-count-prompt');
  const aiRuleCountDismiss = document.getElementById('ai-rule-count-dismiss');
  const addSetupRuleBtn = document.getElementById('add-setup-rule-btn');
  const setupDomainSel = document.getElementById('domain');
  const setupCoreBadge = document.getElementById('setup-core-rules-badge');
  const setupLensBadge = document.getElementById('setup-active-lens-badge');

  let activeRuleTabIdx = 0;
  let viewAllRuleTabs = false;
  let pendingAiRuleAction = null;

  const updateActiveSetupLens = (explicitGenreKey = '') => {
    const form = document.getElementById('setup-form');
    if (!form) return;
    const domVal = setupDomainSel?.value || 'narrative';
    const seedText = form.querySelector('.ai-seed-input')?.value || '';
    const titleText = form.querySelector('[name="title"]')?.value || '';
    const subText = form.querySelector('[name="subtitle"]')?.value || '';
    const key = explicitGenreKey || inferClientGenreKey(`${seedText} ${titleText} ${subText}`, domVal);
    activeGenreLens = getLensByKey(key);
    if (setupLensBadge) setupLensBadge.textContent = `Lens: ${activeGenreLens.label}`;
    if (setupRulesWrap) {
      setupRulesWrap.querySelectorAll('.setup-rule-card').forEach(card => {
        applyLensPlaceholdersToContainer(card, activeGenreLens);
        card._refreshRuleMode?.();
      });
    }
  };

  const snapshotRuleCard = (card) => ({
    name: card.querySelector('[name="extra_rule_name"]')?.value || '',
    rule_mode: card.querySelector('[name="extra_rule_mode"]')?.value || 'world_invariant',
    severity: card.querySelector('[name="extra_rule_severity"]')?.value || 'REVIEW',
    forbidden_phrase: card.querySelector('[name="extra_rule_phrase"]')?.value || '',
    target_predicate: card.querySelector('[name="extra_rule_predicate"]')?.value || '',
    blocked_values: card.querySelector('[name="extra_rule_blocked"]')?.value || '',
    tier_order: card.querySelector('[name="extra_rule_tiers"]')?.value || '',
    trigger_verbs: card.querySelector('[name="extra_rule_verbs"]')?.value || '',
    unlock_chapter: card.querySelector('[name="extra_rule_unlock"]')?.value || '5',
    description: card.querySelector('[name="extra_rule_desc"]')?.value || ''
  });

  const populateRuleCard = (card, data = {}) => {
    if (!card) return;
    const setVal = (sel, v) => {
      const el = card.querySelector(sel);
      if (el && v !== undefined && v !== null) {
        el.value = String(v);
        el.classList.remove('ai-populated');
        void el.offsetWidth;
        el.classList.add('ai-populated');
      }
    };
    setVal('[name="extra_rule_name"], [name="name"]', data.name ?? '');
    setVal('[name="extra_rule_mode"], [name="rule_mode"]', data.rule_mode || (data.forbidden_phrase ? 'lexical_guard' : 'world_invariant'));
    setVal('[name="extra_rule_severity"], [name="severity"]', data.severity || 'REVIEW');
    setVal('[name="extra_rule_predicate"], [name="target_predicate"]', data.target_predicate || activeGenreLens.placeholders.predicate || 'status');
    setVal('[name="extra_rule_blocked"], [name="blocked_values"]', data.blocked_values ?? '');
    setVal('[name="extra_rule_tiers"], [name="tier_order"]', data.tier_order ?? '');
    setVal('[name="extra_rule_verbs"], [name="trigger_verbs"]', data.trigger_verbs ?? '');
    setVal('[name="extra_rule_unlock"], [name="unlock_chapter"]', data.unlock_chapter || 5);
    setVal('[name="extra_rule_phrase"], [name="forbidden_phrase"]', data.forbidden_phrase ?? '');
    setVal('[name="extra_rule_desc"], [name="description"]', data.description ?? '');
    card._refreshRuleMode?.();
  };

  const syncSetupRuleUI = () => {
    const cards = setupRulesWrap ? [...setupRulesWrap.querySelectorAll('.setup-rule-card')] : [];
    const n = cards.length;
    if (activeRuleTabIdx >= n) activeRuleTabIdx = Math.max(0, n - 1);

    if (setupRuleCountInp && document.activeElement !== setupRuleCountInp) {
      setupRuleCountInp.value = String(n);
    }
    setupRuleCountPills.forEach(p => {
      p.classList.toggle('active', Number(p.dataset.ruleCountPick) === n);
    });

    if (setupCoreBadge) {
      const isCurr = setupDomainSel?.value === 'curriculum';
      const coreCount = isCurr ? 1 : 4;
      setupCoreBadge.textContent = `${coreCount} core + ${n} custom · ${coreCount + n} active`;
    }

    if (setupTabbar) setupTabbar.hidden = n === 0;
    if (toggleAllTabsBtn) {
      toggleAllTabsBtn.hidden = n <= 1;
      toggleAllTabsBtn.textContent = viewAllRuleTabs ? 'Single tab' : `All (${n})`;
    }

    if (setupTablist) {
      setupTablist.textContent = '';
      cards.forEach((card, idx) => {
        const snap = snapshotRuleCard(card);
        const isActive = !viewAllRuleTabs && idx === activeRuleTabIdx;
        const tab = document.createElement('div');
        tab.className = 'setup-rule-tab' + (isActive ? ' active' : '');
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(isActive));

        const mainBtn = document.createElement('button');
        mainBtn.type = 'button';
        mainBtn.className = 'setup-rule-tab-btn';
        const dot = document.createElement('span');
        dot.className = 'rule-sev-dot ' + String(snap.severity || 'REVIEW').toLowerCase();
        const label = document.createElement('span');
        const shortName = snap.name.trim()
          ? snap.name.trim().slice(0, 20) + (snap.name.trim().length > 20 ? '…' : '')
          : `Rule ${idx + 1} · ${RULE_MODE_SHORT[snap.rule_mode] || 'Custom'}`;
        label.textContent = snap.name.trim() ? `${idx + 1}. ${shortName}` : shortName;
        mainBtn.append(dot, label);
        mainBtn.addEventListener('click', () => {
          viewAllRuleTabs = false;
          activeRuleTabIdx = idx;
          syncSetupRuleUI();
        });

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'setup-rule-tab-close';
        closeBtn.setAttribute('aria-label', `Remove rule tab ${idx + 1}`);
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          removeSetupRuleCard(card, idx);
        });

        tab.append(mainBtn, closeBtn);
        setupTablist.appendChild(tab);
      });

      if (n < 8) {
        const addTabQuick = document.createElement('button');
        addTabQuick.type = 'button';
        addTabQuick.className = 'setup-rule-tab-add';
        addTabQuick.title = 'Add another manual continuity rule tab';
        addTabQuick.textContent = '+ New';
        addTabQuick.addEventListener('click', () => {
          if (setupArchitect) setupArchitect.dataset.countConfirmed = 'true';
          const defaultModes = ['state_gate', 'chapter_lock', 'lexical_guard', 'progression_cap', 'world_invariant'];
          createSetupRuleRow({ rule_mode: defaultModes[n % defaultModes.length] });
          activeRuleTabIdx = n;
          syncSetupRuleUI();
        });
        setupTablist.appendChild(addTabQuick);
      }
    }

    cards.forEach((card, idx) => {
      const badgeEl = card.querySelector('[data-rule-card-title]');
      if (badgeEl) badgeEl.textContent = `RULE #${idx + 1}`;
      card.hidden = !viewAllRuleTabs && idx !== activeRuleTabIdx;
    });
  };

  const removeSetupRuleCard = (card, removedIdx = 0) => {
    if (!setupRulesWrap || !card) return;
    const snap = snapshotRuleCard(card);
    card.remove();
    if (setupArchitect) setupArchitect.dataset.countConfirmed = 'true';
    if (activeRuleTabIdx >= removedIdx && activeRuleTabIdx > 0) activeRuleTabIdx -= 1;
    syncSetupRuleUI();
    showUndoToast(`Closed Rule #${removedIdx + 1}`, () => {
      createSetupRuleRow(snap);
      const total = setupRulesWrap.querySelectorAll('.setup-rule-card').length;
      activeRuleTabIdx = Math.max(0, total - 1);
      syncSetupRuleUI();
    });
  };

  const runPerCardAiGuide = async (card, guideInput, guideBtn) => {
    if (!setupArchitect || !card || guideBtn.disabled) return;
    const form = document.getElementById('setup-form');
    const url = setupArchitect.dataset.ideateUrl || '/ai/ideate';
    const csrf = setupArchitect.dataset.csrf || '';
    const beforeSnap = snapshotRuleCard(card);
    const seed = guideInput.value.trim();
    const variant = Number(card.dataset.aiVariant || 0);
    card.dataset.aiVariant = String(variant + 1);

    const origLabel = guideBtn.textContent;
    guideBtn.disabled = true;
    guideBtn.textContent = 'Guiding…';

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({
          scope: 'rule',
          seed,
          variant,
          context: {
            domain: setupDomainSel?.value || 'narrative',
            rule_mode: seed ? '' : beforeSnap.rule_mode,
            current_title: form?.querySelector('[name="title"]')?.value?.trim() || '',
            current_subtitle: form?.querySelector('[name="subtitle"]')?.value?.trim() || '',
            genre_hint: `${form?.querySelector('.ai-seed-input')?.value || ''} ${activeGenreLens.label}`.trim(),
            draft_rule: beforeSnap
          }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not guide rule.');
      populateRuleCard(card, data.fields || {});
      syncSetupRuleUI();
      showUndoToast(`AI guided "${(data.fields?.name || 'continuity rule').slice(0, 28)}"`, () => {
        populateRuleCard(card, beforeSnap);
        syncSetupRuleUI();
      });
    } catch {
      // Keep manual edits untouched on network hiccup
    } finally {
      guideBtn.disabled = false;
      guideBtn.textContent = origLabel;
    }
  };

  const createSetupRuleRow = (initial = {}) => {
    if (!setupRulesWrap) return null;
    const ph = activeGenreLens.placeholders || DEFAULT_LENS.placeholders;
    const initialMode = initial.rule_mode || (initial.forbidden_phrase ? 'lexical_guard' : 'world_invariant');

    const row = document.createElement('div');
    row.className = 'setup-rule-card';

    // 1. Card Top Bar: Rule # + 5-Mode Visual Pill Switcher + Close
    const topBar = document.createElement('div');
    topBar.className = 'rule-card-topbar';

    const badge = document.createElement('span');
    badge.className = 'rule-card-index';
    badge.dataset.ruleCardTitle = '1';
    badge.textContent = 'RULE #1';

    const modeSeg = document.createElement('div');
    modeSeg.className = 'rule-mode-seg';
    modeSeg.setAttribute('role', 'group');
    modeSeg.setAttribute('aria-label', 'Rule mechanism');

    const modeSel = document.createElement('select');
    modeSel.name = 'extra_rule_mode';
    modeSel.dataset.ruleModeSelect = '1';
    modeSel.className = 'sr-only-select';
    [
      ['world_invariant', 'World Law'],
      ['state_gate', 'State Gate'],
      ['progression_cap', 'Tier / Rank Cap'],
      ['chapter_lock', 'Chapter Lock'],
      ['lexical_guard', 'Lexical Guard']
    ].forEach(([val, lbl]) => {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'rule-mode-pill' + (initialMode === val ? ' active' : '');
      pBtn.dataset.modePill = val;
      pBtn.textContent = lbl;
      modeSeg.appendChild(pBtn);

      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      if (initialMode === val) opt.selected = true;
      modeSel.appendChild(opt);
    });
    modeSeg.appendChild(modeSel);

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'rule-card-close';
    rmBtn.title = 'Close rule tab';
    rmBtn.textContent = 'Remove ×';
    rmBtn.addEventListener('click', () => {
      const cards = [...setupRulesWrap.querySelectorAll('.setup-rule-card')];
      removeSetupRuleCard(row, Math.max(0, cards.indexOf(row)));
    });

    topBar.append(badge, modeSeg, rmBtn);

    // 2. Inline AI Co-Architect Guide Bar inside every Rule Tab
    const guideBar = document.createElement('div');
    guideBar.className = 'rule-ai-guide-bar';
    const guideInput = document.createElement('input');
    guideInput.type = 'text';
    guideInput.className = 'rule-ai-guide-input';
    guideInput.placeholder = 'Optional AI Guide: describe a custom rule in plain English (or leave blank to refine your manual draft)…';
    guideInput.setAttribute('aria-label', 'Ask AI to design or refine this continuity rule');
    const guideBtn = document.createElement('button');
    guideBtn.type = 'button';
    guideBtn.className = 'small rule-ai-guide-btn';
    guideBtn.textContent = '✦ AI Guide';
    guideBtn.addEventListener('click', () => runPerCardAiGuide(row, guideInput, guideBtn));
    guideInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runPerCardAiGuide(row, guideInput, guideBtn);
      }
    });
    guideBar.append(guideInput, guideBtn);

    // 3. Balanced 12-Column Inspector Grid
    const grid = document.createElement('div');
    grid.className = 'rule-card-grid';

    const mkField = (labelText, inputEl, colClass = 'col-6', modeAttr = '') => {
      const f = document.createElement('div');
      f.className = `field ${colClass}`;
      if (modeAttr) f.dataset.modeField = modeAttr;
      const l = document.createElement('label');
      l.textContent = labelText;
      f.append(l, inputEl);
      return { wrap: f, label: l };
    };

    const nameInp = document.createElement('input');
    nameInp.name = 'extra_rule_name';
    nameInp.placeholder = ph.name;
    nameInp.value = initial.name || '';
    nameInp.addEventListener('input', syncSetupRuleUI);
    const fName = mkField('Rule name', nameInp, 'col-8');

    const sevSel = document.createElement('select');
    sevSel.name = 'extra_rule_severity';
    [
      ['BLOCKING', 'BLOCKING · Hard Gate'],
      ['REVIEW', 'REVIEW · Editorial Flag'],
      ['ADVISORY', 'ADVISORY · Guidance']
    ].forEach(([val, text]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = text;
      if ((initial.severity || 'REVIEW') === val) opt.selected = true;
      sevSel.appendChild(opt);
    });
    const fSev = mkField('Enforcement severity', sevSel, 'col-4');

    const predInp = document.createElement('input');
    predInp.name = 'extra_rule_predicate';
    predInp.setAttribute('list', 'rule-attribute-presets');
    predInp.placeholder = `e.g. ${ph.predicate}, status, location`;
    predInp.value = initial.target_predicate || ph.predicate || 'status';
    const fPred = mkField('Tracked attribute (preset or custom)', predInp, 'col-4', 'state_gate,progression_cap');

    const blockedInp = document.createElement('input');
    blockedInp.name = 'extra_rule_blocked';
    blockedInp.placeholder = `e.g. ${ph.blocked}`;
    blockedInp.value = initial.blocked_values || '';
    const fBlocked = mkField('Restricted states', blockedInp, 'col-4', 'state_gate');

    const tiersInp = document.createElement('input');
    tiersInp.name = 'extra_rule_tiers';
    tiersInp.placeholder = `e.g. ${ph.tiers}`;
    tiersInp.value = initial.tier_order || '';
    const fTiers = mkField('Tier order (low → high, optional)', tiersInp, 'col-4', 'progression_cap');

    const verbsInp = document.createElement('input');
    verbsInp.name = 'extra_rule_verbs';
    verbsInp.placeholder = `e.g. ${ph.verbs}`;
    verbsInp.value = initial.trigger_verbs || '';
    const fVerbs = mkField('Blocked action verbs', verbsInp, 'col-4', 'state_gate,progression_cap');

    const unlockInp = document.createElement('input');
    unlockInp.name = 'extra_rule_unlock';
    unlockInp.type = 'number';
    unlockInp.min = '2';
    unlockInp.max = '500';
    unlockInp.value = String(initial.unlock_chapter || 5);
    const fUnlock = mkField('Unlock at Ch #', unlockInp, 'col-3', 'chapter_lock');

    const descInp = document.createElement('input');
    descInp.name = 'extra_rule_desc';
    descInp.placeholder = ph.desc;
    descInp.value = initial.description || '';
    const fDesc = mkField('World law / continuity invariant', descInp, 'col-8');
    fDesc.wrap.dataset.descWrap = '1';

    const phraseInp = document.createElement('input');
    phraseInp.name = 'extra_rule_phrase';
    phraseInp.placeholder = `e.g. ${ph.phrase}`;
    phraseInp.value = initial.forbidden_phrase || '';
    const fPhrase = mkField('Optional banned phrases', phraseInp, 'col-4');
    fPhrase.wrap.dataset.phraseWrap = '1';
    fPhrase.label.dataset.phraseLabel = '1';

    const readout = document.createElement('div');
    readout.className = 'rule-logic-pillbar';
    readout.dataset.ruleReadout = '1';

    grid.append(
      fName.wrap, fSev.wrap,
      fPred.wrap, fBlocked.wrap, fTiers.wrap, fVerbs.wrap,
      fUnlock.wrap, fDesc.wrap, fPhrase.wrap
    );
    row.append(topBar, guideBar, grid, readout);
    setupRulesWrap.appendChild(row);
    wireStructuredRuleContainer(row, syncSetupRuleUI);
    return row;
  };

  const setSetupRuleTabCount = (rawTarget, { markConfirmed = true, undoable = false } = {}) => {
    if (!setupRulesWrap) return;
    const target = Math.max(0, Math.min(8, Number.isFinite(Number(rawTarget)) ? Math.round(Number(rawTarget)) : 0));
    if (markConfirmed && setupArchitect) setupArchitect.dataset.countConfirmed = 'true';
    const cards = [...setupRulesWrap.querySelectorAll('.setup-rule-card')];
    const defaultModes = ['state_gate', 'chapter_lock', 'lexical_guard', 'progression_cap', 'world_invariant'];

    if (target > cards.length) {
      const firstNew = cards.length;
      for (let i = cards.length; i < target; i++) {
        createSetupRuleRow({ rule_mode: defaultModes[i % defaultModes.length] });
      }
      activeRuleTabIdx = firstNew;
      syncSetupRuleUI();
    } else if (target < cards.length) {
      const removed = cards.slice(target).map(snapshotRuleCard);
      cards.slice(target).forEach(c => c.remove());
      syncSetupRuleUI();
      if (undoable && removed.length) {
        showUndoToast(`Adjusted continuity rules to ${target}`, () => {
          removed.forEach(s => createSetupRuleRow(s));
          syncSetupRuleUI();
        });
      }
    } else {
      syncSetupRuleUI();
    }
  };

  // Wire Multi-Genre Rule Blueprint Catalog Shelves (/setup & /p/:pid/rules)
  document.querySelectorAll('[data-toggle-catalog]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetKey = btn.dataset.toggleCatalog;
      const shelf = document.querySelector(`[data-rule-catalog][data-catalog-target="${CSS.escape(targetKey)}"]`);
      if (!shelf) return;
      shelf.hidden = !shelf.hidden;
      btn.textContent = shelf.hidden ? 'Browse 54 Genre Blueprints ▾' : 'Hide Genre Blueprints ▴';
      if (!shelf.hidden) {
        shelf.querySelector('[data-catalog-search]')?.focus({ preventScroll: true });
      }
    });
  });

  document.querySelectorAll('[data-rule-catalog]').forEach(shelf => {
    const genreBtns = [...shelf.querySelectorAll('[data-catalog-genre]')];
    const searchInp = shelf.querySelector('[data-catalog-search]');
    const cards = [...shelf.querySelectorAll('.rule-blueprint-card')];
    const closeBtn = shelf.querySelector('[data-close-catalog]');

    const filterShelf = () => {
      const g = shelf.dataset.activeGenre || 'all';
      const q = (searchInp?.value || '').trim().toLowerCase();
      genreBtns.forEach(b => b.classList.toggle('active', b.dataset.catalogGenre === g));
      cards.forEach(card => {
        const matchGenre = g === 'all' || card.dataset.blueprintGenre === g;
        const matchQuery = !q || card.textContent.toLowerCase().includes(q);
        card.hidden = !(matchGenre && matchQuery);
      });
    };

    genreBtns.forEach(b => {
      b.addEventListener('click', () => {
        shelf.dataset.activeGenre = b.dataset.catalogGenre;
        if (shelf.dataset.catalogTarget === 'setup' && b.dataset.catalogGenre !== 'all') {
          updateActiveSetupLens(b.dataset.catalogGenre);
        }
        filterShelf();
      });
    });

    if (searchInp) {
      searchInp.addEventListener('input', () => {
        if (searchInp.value.trim() && shelf.dataset.activeGenre !== 'all') {
          shelf.dataset.activeGenre = 'all';
        }
        filterShelf();
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        shelf.hidden = true;
        const toggleBtn = document.querySelector(`[data-toggle-catalog="${CSS.escape(shelf.dataset.catalogTarget)}"]`);
        if (toggleBtn) toggleBtn.textContent = 'Browse 54 Genre Blueprints ▾';
      });
    }

    cards.forEach(bpCard => {
      const applyBtn = bpCard.querySelector('[data-apply-blueprint]');
      if (!applyBtn) return;
      applyBtn.addEventListener('click', () => {
        let bp = null;
        try { bp = JSON.parse(bpCard.dataset.blueprintJson || '{}'); } catch {}
        if (!bp) return;

        if (shelf.dataset.catalogTarget === 'setup' && setupRulesWrap) {
          if (setupArchitect) setupArchitect.dataset.countConfirmed = 'true';
          if (bp.genre) updateActiveSetupLens(bp.genre);
          const openCards = [...setupRulesWrap.querySelectorAll('.setup-rule-card')];
          const activeCard = openCards[activeRuleTabIdx];
          const activeSnap = activeCard ? snapshotRuleCard(activeCard) : null;
          if (activeCard && !activeSnap.name.trim() && !activeSnap.description.trim()) {
            populateRuleCard(activeCard, bp);
            syncSetupRuleUI();
            showUndoToast(`Applied "${bp.name}" to Rule #${activeRuleTabIdx + 1}`, () => {
              populateRuleCard(activeCard, activeSnap);
              syncSetupRuleUI();
            });
          } else if (openCards.length < 8) {
            const added = createSetupRuleRow(bp);
            viewAllRuleTabs = false;
            activeRuleTabIdx = openCards.length;
            syncSetupRuleUI();
            showUndoToast(`Added "${bp.name}" as Rule #${openCards.length + 1}`, () => {
              added?.remove();
              syncSetupRuleUI();
            });
          }
        } else {
          const rulesForm = document.getElementById('rules-page-create-form');
          if (rulesForm) {
            const prev = {};
            ['name', 'rule_mode', 'severity', 'target_predicate', 'blocked_values', 'tier_order', 'trigger_verbs', 'unlock_chapter', 'forbidden_phrase', 'description'].forEach(k => {
              const el = rulesForm.querySelector(`[name="${k}"]`);
              if (el) prev[k] = el.value;
            });
            populateRuleCard(rulesForm, bp);
            rulesForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            showUndoToast(`Loaded blueprint "${bp.name}"`, () => populateRuleCard(rulesForm, prev));
          }
        }
      });
    });

    shelf._setCatalogGenre = (gKey) => {
      shelf.dataset.activeGenre = gKey;
      filterShelf();
    };
  });

  if (addSetupRuleBtn && setupRulesWrap) {
    addSetupRuleBtn.addEventListener('click', () => {
      const cur = setupRulesWrap.querySelectorAll('.setup-rule-card').length;
      if (cur >= 8) return;
      viewAllRuleTabs = false;
      setSetupRuleTabCount(cur + 1, { markConfirmed: true });
      const cards = setupRulesWrap.querySelectorAll('.setup-rule-card');
      cards[cards.length - 1]?.querySelector('[name="extra_rule_name"]')?.focus();
    });
  }

  setupRuleCountPills.forEach(pill => {
    pill.addEventListener('click', () => {
      setSetupRuleTabCount(Number(pill.dataset.ruleCountPick || 0), { markConfirmed: true, undoable: true });
    });
  });

  if (setupRuleCountInp) {
    setupRuleCountInp.addEventListener('change', () => {
      setSetupRuleTabCount(Number(setupRuleCountInp.value || 0), { markConfirmed: true, undoable: true });
    });
  }

  if (toggleAllTabsBtn) {
    toggleAllTabsBtn.addEventListener('click', () => {
      viewAllRuleTabs = !viewAllRuleTabs;
      syncSetupRuleUI();
    });
  }

  const setupFormEl = document.getElementById('setup-form');
  if (setupFormEl) {
    ['.ai-seed-input', '[name="title"]', '[name="subtitle"]'].forEach(sel => {
      const el = setupFormEl.querySelector(sel);
      if (el) el.addEventListener('input', () => updateActiveSetupLens());
    });
  }

  if (setupDomainSel) {
    setupDomainSel.addEventListener('change', () => {
      updateActiveSetupLens();
      const setupCatalog = document.querySelector('[data-rule-catalog][data-catalog-target="setup"]');
      setupCatalog?._setCatalogGenre?.(activeGenreLens.key);
      syncSetupRuleUI();
    });
  }
  updateActiveSetupLens();
  syncSetupRuleUI();

  // On-the-go AI Idea Spark across Workspace Setup, Blueprint, World, Chapters, Beats, Arcs, Rules & Lessons
  const ideateBars = [...document.querySelectorAll('[data-ai-ideate]')];
  const runIdeateBar = async (bar, opts = {}) => {
    if (!bar || bar.classList.contains('is-loading')) return;
    const { rulesOnly = false, skipCountPrompt = false } = opts;
    const form = bar.closest('form');
    const seedInp = bar.querySelector('.ai-seed-input');
    const btn = bar.querySelector('[data-ai-trigger]');
    const statusEl = bar.querySelector('[data-ai-status]');
    if (!form || !btn || btn.disabled) return;

    const isSetupForm = Boolean(setupArchitect && setupRulesWrap && form.contains(setupRulesWrap));
    if (isSetupForm) {
      updateActiveSetupLens();
      const setupCatalog = document.querySelector('[data-rule-catalog][data-catalog-target="setup"]');
      setupCatalog?._setCatalogGenre?.(activeGenreLens.key);
    }

    if (isSetupForm && !skipCountPrompt) {
      const openCount = setupRulesWrap.querySelectorAll('.setup-rule-card').length;
      const confirmed = setupArchitect.dataset.countConfirmed === 'true';
      if ((openCount === 0 && !confirmed) || (rulesOnly && openCount === 0)) {
        pendingAiRuleAction = { bar, rulesOnly };
        if (aiRuleCountPrompt) {
          const zeroBtn = aiRuleCountPrompt.querySelector('[data-ai-confirm-count="0"]');
          if (zeroBtn) zeroBtn.hidden = Boolean(rulesOnly);
          aiRuleCountPrompt.hidden = false;
          aiRuleCountPrompt.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          aiRuleCountPrompt.querySelector('[data-ai-confirm-count="2"]')?.focus({ preventScroll: true });
        }
        return;
      }
    }

    if (aiRuleCountPrompt) aiRuleCountPrompt.hidden = true;
    const variant = Number(bar.dataset.variant || 0);
    bar.dataset.variant = String(variant + 1);

    const context = {};
    if (bar.dataset.chapterId) context.chapter_id = bar.dataset.chapterId;
    if (bar.dataset.nodeId) context.node_id = bar.dataset.nodeId;
    const domSel = form.querySelector('[name="domain"]');
    if (domSel) context.domain = domSel.value;
    const kindSel = form.querySelector('[name="kind"]');
    if (kindSel) context.kind = kindSel.value;
    const ruleModeSel = form.querySelector('[name="rule_mode"]');
    if (ruleModeSel && ruleModeSel.value && !(seedInp && seedInp.value.trim())) {
      context.rule_mode = ruleModeSel.value;
    }
    if (bar.dataset.scope === 'rule') {
      context.draft_rule = {
        name: form.querySelector('[name="name"]')?.value?.trim() || '',
        rule_mode: form.querySelector('[name="rule_mode"]')?.value || '',
        severity: form.querySelector('[name="severity"]')?.value || '',
        description: form.querySelector('[name="description"]')?.value?.trim() || ''
      };
    }
    const chSel = form.querySelector('[name="chapter_id"]');
    if (chSel && chSel.value) context.chapter_id = chSel.value;

    if (isSetupForm) {
      const openCards = [...setupRulesWrap.querySelectorAll('.setup-rule-card')];
      context.rule_count = openCards.length;
      context.open_rules = openCards.map(c => ({
        mode: c.querySelector('[name="extra_rule_mode"]')?.value || '',
        severity: c.querySelector('[name="extra_rule_severity"]')?.value || ''
      }));
      context.current_title = form.querySelector('[name="title"]')?.value?.trim() || '';
      context.current_subtitle = form.querySelector('[name="subtitle"]')?.value?.trim() || '';
    }

    const prevText = btn.textContent;
    const prevFillText = aiFillRulesBtn ? aiFillRulesBtn.textContent : '';
    bar.classList.add('is-loading');
    btn.disabled = true;
    btn.textContent = 'Generating…';
    if (rulesOnly && aiFillRulesBtn) {
      aiFillRulesBtn.disabled = true;
      aiFillRulesBtn.textContent = 'Architecting…';
    }

    try {
      const res = await fetch(bar.dataset.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': bar.dataset.csrf
        },
        body: JSON.stringify({
          scope: bar.dataset.scope,
          seed: seedInp ? seedInp.value.trim() : '',
          variant,
          context
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not generate suggestion.');

      const fields = data.fields || {};
      const priorValues = [];
      let priorExtraRulesHtml = null;

      Object.entries(fields).forEach(([name, val]) => {
        if (val === undefined || val === null || name === 'extraRules') return;
        if (rulesOnly && (name === 'title' || name === 'subtitle' || name === 'domain')) {
          const curEl = form.querySelector(`[name="${CSS.escape(name)}"]`);
          if (curEl && curEl.value.trim()) return;
        }
        const el = form.querySelector(`[name="${CSS.escape(name)}"]`);
        if (!el || el.disabled || el.readOnly) return;
        priorValues.push([el, el.value]);
        el.value = String(val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.classList.remove('ai-populated');
        void el.offsetWidth;
        el.classList.add('ai-populated');
      });

      if (isSetupForm) updateActiveSetupLens();

      if (Array.isArray(fields.extraRules) && isSetupForm) {
        priorExtraRulesHtml = [...setupRulesWrap.querySelectorAll('.setup-rule-card')].map(snapshotRuleCard);
        setupRulesWrap.textContent = '';
        fields.extraRules.forEach(er => createSetupRuleRow(er));
        activeRuleTabIdx = 0;
        syncSetupRuleUI();
      }

      btn.textContent = 'Try another';
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = '';
        const span = document.createElement('span');
        const ruleSuffix = isSetupForm && Array.isArray(fields.extraRules)
          ? ` (${fields.extraRules.length} custom rule${fields.extraRules.length === 1 ? '' : 's'})`
          : '';
        span.textContent = data.live
          ? `Suggested via ${data.provider}${ruleSuffix}`
          : `Suggested locally${ruleSuffix} · Review & edit freely`;
        statusEl.appendChild(span);

        const rightActions = document.createElement('span');
        rightActions.className = 'actions';
        rightActions.style.gap = '10px';

        if (priorValues.length || priorExtraRulesHtml !== null) {
          const undoBtn = document.createElement('button');
          undoBtn.type = 'button';
          undoBtn.className = 'ai-status-link';
          undoBtn.textContent = '↶ Undo';
          undoBtn.addEventListener('click', () => {
            priorValues.forEach(([el, oldVal]) => {
              el.value = oldVal;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            });
            if (priorExtraRulesHtml !== null && setupRulesWrap) {
              setupRulesWrap.textContent = '';
              priorExtraRulesHtml.forEach(er => createSetupRuleRow(er));
              syncSetupRuleUI();
            }
            updateActiveSetupLens();
            btn.textContent = btn.dataset.defaultLabel || 'Generate idea';
            statusEl.hidden = true;
          });
          rightActions.appendChild(undoBtn);
        }

        const cloudDrawer = document.getElementById('drawer-cloud-ai');
        if (!data.live && cloudDrawer) {
          const connectBtn = document.createElement('button');
          connectBtn.type = 'button';
          connectBtn.className = 'ai-status-link';
          connectBtn.textContent = 'Connect live AI →';
          connectBtn.addEventListener('click', () => openDrawer(cloudDrawer));
          rightActions.appendChild(connectBtn);
        }
        if (rightActions.childNodes.length) statusEl.appendChild(rightActions);
      }
    } catch (err) {
      btn.textContent = prevText;
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = err.message;
      }
    } finally {
      bar.classList.remove('is-loading');
      btn.disabled = false;
      if (aiFillRulesBtn) {
        aiFillRulesBtn.disabled = false;
        aiFillRulesBtn.textContent = prevFillText || '✦ AI Auto-Architect Tabs';
      }
    }
  };

  if (aiRuleCountPrompt) {
    aiRuleCountPrompt.querySelectorAll('[data-ai-confirm-count]').forEach(choiceBtn => {
      choiceBtn.addEventListener('click', () => {
        const chosenCount = Number(choiceBtn.dataset.aiConfirmCount || 0);
        setSetupRuleTabCount(chosenCount, { markConfirmed: true });
        aiRuleCountPrompt.hidden = true;
        const action = pendingAiRuleAction || {
          bar: document.querySelector('#setup-form [data-ai-ideate]'),
          rulesOnly: false
        };
        pendingAiRuleAction = null;
        if (action.bar) {
          runIdeateBar(action.bar, { rulesOnly: action.rulesOnly, skipCountPrompt: true });
        }
      });
    });
  }

  if (aiRuleCountDismiss && aiRuleCountPrompt) {
    aiRuleCountDismiss.addEventListener('click', () => {
      aiRuleCountPrompt.hidden = true;
      pendingAiRuleAction = null;
    });
  }

  if (aiFillRulesBtn) {
    aiFillRulesBtn.addEventListener('click', () => {
      const setupBar = document.querySelector('#setup-form [data-ai-ideate]');
      if (setupBar) runIdeateBar(setupBar, { rulesOnly: true });
    });
  }

  ideateBars.forEach((bar) => {
    const seedInp = bar.querySelector('.ai-seed-input');
    const btn = bar.querySelector('[data-ai-trigger]');
    if (btn) btn.addEventListener('click', () => runIdeateBar(bar));
    if (seedInp) {
      seedInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runIdeateBar(bar);
        }
      });
    }
  });

  const triggerSparkChip = (chip) => {
    if (!chip) return;
    const scope = chip.dataset.sparkScope || '';
    const bar = (scope && document.querySelector(`[data-ai-ideate][data-scope="${CSS.escape(scope)}"]`))
      || chip.closest('form')?.querySelector('[data-ai-ideate]')
      || document.querySelector('#setup-form [data-ai-ideate]')
      || document.querySelector('[data-ai-ideate]');
    if (!bar || bar.classList.contains('is-loading')) return;
    const form = bar.closest('form');
    const domSel = form?.querySelector('[name="domain"]');
    const kindSel = form?.querySelector('[name="kind"]');
    const seedInp = bar.querySelector('.ai-seed-input');
    if (domSel && chip.dataset.sparkDomain) {
      domSel.value = chip.dataset.sparkDomain;
      domSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (kindSel && chip.dataset.sparkKind) kindSel.value = chip.dataset.sparkKind;
    if (seedInp) seedInp.value = chip.dataset.sparkPreset || '';
    const container = chip.closest('.panel') || chip.parentElement;
    container?.querySelectorAll('[data-spark-preset]').forEach(c => c.classList.toggle('active', c === chip));
    runIdeateBar(bar);
  };

  document.querySelectorAll('[data-spark-preset]').forEach((chip) => {
    chip.addEventListener('click', () => triggerSparkChip(chip));
  });

  document.querySelectorAll('[data-spark-surprise]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const group = btn.dataset.sparkSurprise;
      const pool = [...document.querySelectorAll(group ? `[data-spark-group="${CSS.escape(group)}"] [data-spark-preset]` : '[data-spark-preset]')];
      if (!pool.length) return;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      triggerSparkChip(chosen);
    });
  });

  // Liquid Neumorphism micro-physics & deliberate animations
  const liquidTargets = document.querySelectorAll(
    '#main-content .kpi-card, #main-content .entity-card, #main-content .beat-card, #main-content .plate, #main-content .pipeline-step, #main-content .book, #main-content .invariant-card'
  );
  liquidTargets.forEach((el, idx) => {
    el.classList.add('liquid-surface');
    el.style.setProperty('--stagger', String(Math.min(idx, 8)));
  });

  if (!prefersReducedMotion) {
    // Cursor-tracked specular highlight (--mx / --my) & 3D .book cover tilt (fine pointer only, cached rects)
    const hasFineHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (hasFineHover) {
      let lastBook = null;
      let cachedSurf = null;
      let cachedSurfRect = null;
      let cachedBook = null;
      let cachedBookRect = null;
      let rafPending = false;
      let lastX = 0;
      let lastY = 0;
      let lastTarget = null;

      const invalidateRects = () => { cachedSurf = null; cachedBook = null; };
      window.addEventListener('scroll', invalidateRects, { passive: true });
      window.addEventListener('resize', invalidateRects, { passive: true });

      const resetBookTilt = () => {
        if (!lastBook) return;
        lastBook.style.removeProperty('--rx');
        lastBook.style.removeProperty('--ry');
        lastBook = null;
      };

      const applyPointerPhysics = () => {
        rafPending = false;
        const surf = lastTarget && lastTarget.closest ? lastTarget.closest('.liquid-surface') : null;
        if (surf) {
          if (surf !== cachedSurf) {
            cachedSurf = surf;
            cachedSurfRect = surf.getBoundingClientRect();
          }
          if (cachedSurfRect) {
            surf.style.setProperty('--mx', `${(lastX - cachedSurfRect.left).toFixed(1)}px`);
            surf.style.setProperty('--my', `${(lastY - cachedSurfRect.top).toFixed(1)}px`);
          }
        }

        const book = lastTarget && lastTarget.closest ? lastTarget.closest('.book') : null;
        if (lastBook && lastBook !== book) resetBookTilt();
        if (book) {
          if (book !== cachedBook) {
            cachedBook = book;
            cachedBookRect = book.getBoundingClientRect();
          }
          if (cachedBookRect && cachedBookRect.width > 0 && cachedBookRect.height > 0) {
            const dx = (lastX - cachedBookRect.left) / cachedBookRect.width - 0.5;
            const dy = (lastY - cachedBookRect.top) / cachedBookRect.height - 0.5;
            book.style.setProperty('--rx', `${(-dy * 8).toFixed(2)}deg`);
            book.style.setProperty('--ry', `${(dx * 10).toFixed(2)}deg`);
            lastBook = book;
          }
        }
      };

      document.addEventListener('pointerover', invalidateRects, { passive: true });
      document.addEventListener('pointermove', (e) => {
        lastX = e.clientX;
        lastY = e.clientY;
        lastTarget = e.target;
        if (!rafPending) {
          rafPending = true;
          requestAnimationFrame(applyPointerPhysics);
        }
      }, { passive: true });

      document.addEventListener('pointerleave', resetBookTilt, { passive: true });
      window.addEventListener('blur', resetBookTilt);
    }

    // Tactile liquid click ripple on sculpted buttons & chips
    document.addEventListener('pointerdown', (e) => {
      const btn = e.target && e.target.closest
        ? e.target.closest('button:not(:disabled):not(.nav-backdrop):not(.text):not(.inspector-tab), .button-link, .chip')
        : null;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const ripple = document.createElement('span');
      ripple.className = 'liquid-ripple';
      const size = Math.max(rect.width, rect.height);
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left}px`;
      ripple.style.top = `${e.clientY - rect.top}px`;
      btn.appendChild(ripple);
      const cleanup = () => ripple.remove();
      ripple.addEventListener('animationend', cleanup, { once: true });
      setTimeout(cleanup, 600);
    }, { passive: true });

    // SVG tension/metrics curve draw-in animation
    document.querySelectorAll('.chart path[stroke]:not([stroke-dasharray])').forEach((path) => {
      try {
        const len = path.getTotalLength();
        if (!Number.isFinite(len) || len <= 0) return;
        path.style.strokeDasharray = String(len);
        path.style.strokeDashoffset = String(len);
        path.getBoundingClientRect();
        path.style.transition = 'stroke-dashoffset 780ms cubic-bezier(0.22, 1, 0.36, 1)';
        path.style.strokeDashoffset = '0';
      } catch { }
    });

    // Smooth pure-integer KPI numeral count-up
    document.querySelectorAll('.kpi-value').forEach((el) => {
      const raw = el.textContent.trim();
      if (!/^\d{1,6}$/.test(raw)) return;
      const target = Number(raw);
      if (!target) return;
      const duration = 520;
      const start = performance.now();
      const step = (now) => {
        const t = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = String(Math.round(target * eased));
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          el.textContent = raw;
        }
      };
      requestAnimationFrame(step);
    });
  }
})();
