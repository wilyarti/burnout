// BURNOUT: Refresh — 2D Pan/Zoom Board, Single View-State Controller & Multi-Script Manager (Issue #91).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles/scripts (strict CSP).

import {
  createUiStore,
  cycleSheetSnap,
  THEMES,
} from './refresh_ui_state.js?v=20261221.202';
import {
  GLOBAL_THEME_KEY,
  THEME_META,
  getSavedTheme,
  nextThemeOf,
  applyUnifiedTheme,
} from './theme_switcher.js?v=20261221.202';

const SCRIPTS_KEY = 'burnout_rf_scripts_v1';
const UI_PREFS_KEY = 'burnout_rf_ui_prefs_v1';

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createRefreshWorkspace({
  canvas,
  ex,
  telemetry,
  onProgramChanged,
  onTileSelected,
  onSaveGlobal,
  onScreenChanged,
  onThemeChanged,
  onSheetChanged,
  onCameraChange,
}) {
  const emit = (kind, data) => { if (telemetry) telemetry.emit(kind, data); };

  // ---------------- 1. 2D Pan & Zoom Camera ----------------
  let initialFollowBot = true;
  try {
    const rawPrefs = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || 'null');
    if (rawPrefs && typeof rawPrefs.followBot === 'boolean') initialFollowBot = rawPrefs.followBot;
  } catch {}
  const cam = {
    x: 0,
    y: 0,
    zoom: 1,
    minZoom: 0.45,
    maxZoom: 3.2,
    selectedTile: null,
    followBot: initialFollowBot,
    isDragging: false,
  };
  let boardMetrics = { cw: 320, ch: 320, startX: 0, startY: 0, side: 32, gap: 4, w: 1, h: 1 };

  const zoomPctEl = document.getElementById('rf-zoom-pct');
  const followBtnEl = document.getElementById('rf-cam-follow');
  const updateZoomReadout = () => {
    if (zoomPctEl) zoomPctEl.textContent = Math.round(cam.zoom * 100) + '%';
  };
  const updateFollowBtn = () => {
    if (!followBtnEl) return;
    followBtnEl.setAttribute('aria-pressed', cam.followBot ? 'true' : 'false');
    followBtnEl.title = cam.followBot
      ? 'Following robot when zoomed (tap to unlock pan)'
      : 'Robot camera follow off (tap to follow robot when zoomed)';
  };
  const setFollowBot = (on, persist = true) => {
    cam.followBot = Boolean(on);
    updateFollowBtn();
    if (persist) {
      try {
        const cur = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || '{}') || {};
        cur.followBot = cam.followBot;
        localStorage.setItem(UI_PREFS_KEY, JSON.stringify(cur));
      } catch {}
    }
    emit('camera_follow', { followBot: cam.followBot });
    if (onCameraChange) onCameraChange();
  };

  function setZoom(nextZoom, anchorX, anchorY) {
    const z0 = cam.zoom;
    const z1 = clamp(nextZoom, cam.minZoom, cam.maxZoom);
    if (Math.abs(z1 - z0) < 1e-4) return;
    if (anchorX != null && anchorY != null && canvas) {
      const r = canvas.getBoundingClientRect();
      const cx = r.width / 2;
      const cy = r.height / 2;
      const px = anchorX - r.left - cx;
      const py = anchorY - r.top - cy;
      const ratio = z1 / z0;
      cam.x = px - (px - cam.x) * ratio;
      cam.y = py - (py - cam.y) * ratio;
    }
    cam.zoom = z1;
    updateZoomReadout();
    if (onCameraChange) onCameraChange();
  }

  function resetView() {
    cam.x = 0;
    cam.y = 0;
    cam.zoom = 1;
    updateZoomReadout();
    emit('camera_reset', {});
    if (onCameraChange) onCameraChange();
  }

  function screenToTile(clientX, clientY) {
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    const sx = clientX - r.left;
    const sy = clientY - r.top;
    const cx = r.width / 2;
    const cy = r.height / 2;
    const wx = (sx - cx - cam.x) / cam.zoom + cx;
    const wy = (sy - cy - cam.y) / cam.zoom + cy;
    const { startX, startY, side, gap, w, h: hh } = boardMetrics;
    if (!side || !w || !hh) return null;
    const step = side + gap;
    const gx = Math.floor((wx - startX) / step);
    const gy = Math.floor((wy - startY) / step);
    if (gx < 0 || gy < 0 || gx >= w || gy >= hh) return null;
    const inX = (wx - startX) - gx * step;
    const inY = (wy - startY) - gy * step;
    if (inX > side || inY > side) return null;
    return { x: gx, y: gy };
  }

  if (canvas) {
    const ptrs = new Map();
    let dragStart = null;
    let dragged = false;
    let downTs = 0;
    let lastPinchTs = 0;
    let followPausedThisDrag = false;
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchMid = null;

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      canvas.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) {
        dragStart = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
        dragged = false;
        downTs = Date.now();
        followPausedThisDrag = false;
      } else if (ptrs.size === 2) {
        cam.isDragging = true;
        lastPinchTs = Date.now();
        if (followPausedThisDrag) {
          followPausedThisDrag = false;
          setFollowBot(true, false);
        }
        const [a, b] = Array.from(ptrs.values());
        pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        pinchStartZoom = cam.zoom;
        pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        dragged = true;
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1 && dragStart) {
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 5) dragged = true;
        if (dragged) {
          cam.isDragging = true;
          const now = Date.now();
          if (cam.followBot && dist > 24 && (now - downTs) > 150 && (now - lastPinchTs) > 400) {
            followPausedThisDrag = true;
            setFollowBot(false, false);
          }
          cam.x = dragStart.cx + dx;
          cam.y = dragStart.cy + dy;
          if (onCameraChange) onCameraChange();
        }
      } else if (ptrs.size === 2) {
        cam.isDragging = true;
        lastPinchTs = Date.now();
        const [a, b] = Array.from(ptrs.values());
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (pinchMid) {
          cam.x += mid.x - pinchMid.x;
          cam.y += mid.y - pinchMid.y;
        }
        pinchMid = mid;
        setZoom(pinchStartZoom * (dist / pinchStartDist), mid.x, mid.y);
      }
    });

    const endPtr = (e) => {
      const wasSingle = ptrs.size === 1;
      ptrs.delete(e.pointerId);
      if (wasSingle && !dragged) {
        const tile = screenToTile(e.clientX, e.clientY);
        cam.selectedTile = tile;
        if (tile) {
          emit('tile_select', { x: tile.x, y: tile.y });
          if (onTileSelected) onTileSelected(tile);
        } else if (onTileSelected) {
          onTileSelected(null);
        }
      }
      if (ptrs.size === 1) {
        const [rem] = Array.from(ptrs.values());
        dragStart = { x: rem.x, y: rem.y, cx: cam.x, cy: cam.y };
      } else if (ptrs.size === 0) {
        dragStart = null;
        pinchMid = null;
        cam.isDragging = false;
        followPausedThisDrag = false;
        if (onCameraChange) onCameraChange();
      }
    };
    canvas.addEventListener('pointerup', endPtr);
    canvas.addEventListener('pointercancel', endPtr);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom(cam.zoom * factor, e.clientX, e.clientY);
    }, { passive: false });
  }

  document.getElementById('rf-zoom-fit')?.addEventListener('click', resetView);
  if (followBtnEl) {
    followBtnEl.addEventListener('click', () => setFollowBot(!cam.followBot, true));
  }
  updateZoomReadout();
  updateFollowBtn();

  // ---------------- 2. Single Flat View-State & Nuklear Renderer (Issue #91) ----------------
  let savedPrefs = {};
  try {
    const raw = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      if (THEMES.includes(raw.theme)) savedPrefs.theme = raw.theme;
      if (typeof raw.ghostEnabled === 'boolean') savedPrefs.ghostEnabled = raw.ghostEnabled;
    }
    const globalTheme = getSavedTheme(savedPrefs.theme || 'pastel');
    if (THEMES.includes(globalTheme)) savedPrefs.theme = globalTheme;
  } catch {}

  const screenEls = new Map();
  document.querySelectorAll('[data-screen-panel]').forEach((el) => {
    screenEls.set(el.dataset.screenPanel, el);
  });
  const navBtns = Array.from(document.querySelectorAll('#rf-nav [data-screen]'));
  const overlayEls = new Map();
  document.querySelectorAll('[data-overlay-panel]').forEach((el) => {
    overlayEls.set(el.dataset.overlayPanel, el);
  });
  const instrSubDialogs = ['rf-sheet', 'rf-demo', 'rf-i2c', 'rf-lib-modal', 'rf-tree', 'rf-hw-modal', 'rf-funnel-modal', 'rf-adv-lab']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  let activeInstrDialogId = 'rf-sheet';

  const playSheetEl = document.getElementById('rf-screen-play');
  const snapLblEl = document.getElementById('rf-sheet-snap-lbl');
  const collapseBtn = document.getElementById('rf-sheet-collapse-btn');
  const ghostBtn = document.getElementById('rf-sheet-ghost-btn');
  const regsPanelEl = document.getElementById('rf-win-mastery');
  const regsToggleBtn = document.getElementById('rf-dock-mastery');
  const ghostToggleEl = document.getElementById('rf-ghost-toggle');
  const themeBtns = Array.from(document.querySelectorAll('[data-theme-choice]'));
  const themeCycleBtn = document.getElementById('rf-theme-cycle');
  const appEl = document.getElementById('rf-app');
  let prevScreen = null;
  let prevTheme = null;
  let prevSheet = null;

  function persistUiPrefs(state) {
    try {
      localStorage.setItem(UI_PREFS_KEY, JSON.stringify({
        theme: state.theme,
        ghostEnabled: state.ghostEnabled,
      }));
    } catch {}
  }

  function renderUi(state, derived) {
    // Theme attribute synced across all BURNOUT pages (nuklear | synthwave | pastel)
    applyUnifiedTheme(state.theme, { persist: prevTheme !== null && prevTheme !== state.theme, silent: true });
    if (themeCycleBtn) {
      const meta = THEME_META[state.theme] || THEME_META.pastel;
      const next = THEME_META[nextThemeOf(meta.id)];
      themeCycleBtn.textContent = meta.label;
      themeCycleBtn.title = `Theme: ${meta.shortLabel} — click for ${next.shortLabel} (Nuklear · Synthwave · Pastel)`;
    }
    if (appEl) appEl.dataset.activeScreen = state.screen;

    // Strictly one screen visible
    for (const [scr, el] of screenEls.entries()) {
      const show = !!derived.screens[scr];
      el.hidden = !show;
      el.classList.toggle('is-open', show);
    }

    // Single 6-icon nav highlight derived from ui.screen
    for (const btn of navBtns) {
      const active = btn.dataset.screen === state.screen;
      btn.classList.toggle('on', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // Play code sheet snap height, ghost mode, and foldable regs
    if (playSheetEl) {
      playSheetEl.dataset.snap = state.sheet;
      playSheetEl.classList.toggle('ghost', derived.ghostActive);
    }
    if (snapLblEl) snapLblEl.textContent = state.sheet;
    if (collapseBtn) collapseBtn.textContent = state.sheet === 'PEEK' ? '▴' : '▾';
    if (ghostBtn) {
      ghostBtn.classList.toggle('is-on', derived.ghostActive);
      ghostBtn.setAttribute('aria-pressed', derived.ghostActive ? 'true' : 'false');
    }
    if (regsPanelEl && !regsPanelEl.closest('#rf-pane-regs')) regsPanelEl.hidden = !derived.regsOpen;
    if (regsToggleBtn) {
      regsToggleBtn.classList.toggle('is-on', derived.regsOpen);
      regsToggleBtn.setAttribute('aria-pressed', derived.regsOpen ? 'true' : 'false');
    }

    // Strictly 0 or 1 overlay visible
    for (const [ov, el] of overlayEls.entries()) {
      if (ov === 'INSTR') continue;
      el.hidden = state.overlay !== ov;
    }
    for (const dlg of instrSubDialogs) {
      dlg.hidden = !(state.overlay === 'INSTR' && dlg.id === activeInstrDialogId);
    }

    // Sync Settings toggles
    if (ghostToggleEl) ghostToggleEl.checked = state.ghostEnabled;
    for (const b of themeBtns) {
      const on = b.dataset.themeChoice === state.theme;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    persistUiPrefs(state);

    if (prevTheme !== state.theme) {
      prevTheme = state.theme;
      if (onThemeChanged) onThemeChanged(state.theme);
    }

    if (prevSheet !== state.sheet) {
      prevSheet = state.sheet;
      if (onSheetChanged) onSheetChanged(state.sheet);
    }

    if (prevScreen !== state.screen) {
      const from = prevScreen;
      prevScreen = state.screen;
      if (from !== null) {
        emit('screen_change', { from, to: state.screen });
        if (onScreenChanged) onScreenChanged(state.screen);
      }
    }
  }

  const store = createUiStore(savedPrefs, renderUi);
  const { getUi, setUi } = store;

  // Nav bar clicks (tapping Play again toggles PEEK <-> HALF)
  for (const btn of navBtns) {
    btn.addEventListener('click', () => {
      const cur = getUi();
      if (btn.dataset.screen === 'PLAY' && cur.screen === 'PLAY' && cur.overlay === 'NONE') {
        setUi({ sheet: cur.sheet === 'PEEK' ? 'HALF' : 'PEEK' });
      } else {
        setUi({ screen: btn.dataset.screen, overlay: 'NONE' });
      }
    });
  }
  collapseBtn?.addEventListener('click', () => {
    const cur = getUi();
    setUi({ sheet: cur.sheet === 'PEEK' ? 'HALF' : 'PEEK' });
  });
  ghostBtn?.addEventListener('click', () => {
    const cur = getUi();
    setUi({ ghost: !cur.ghost, ghostEnabled: true });
  });

  // Foldable Regs strip toggle inside Play code sheet
  regsToggleBtn?.addEventListener('click', () => {
    const cur = getUi();
    setUi({ screen: 'PLAY', regsOpen: !cur.regsOpen });
  });

  // Code sheet handle: tap cycles PEEK -> HALF -> FULL, vertical drag snaps
  const handleEl = document.getElementById('rf-sheet-handle');
  if (handleEl) {
    let dragY0 = null;
    let moved = false;
    handleEl.addEventListener('pointerdown', (e) => {
      dragY0 = e.clientY;
      moved = false;
      handleEl.setPointerCapture(e.pointerId);
    });
    handleEl.addEventListener('pointermove', (e) => {
      if (dragY0 == null) return;
      if (Math.abs(e.clientY - dragY0) > 10) moved = true;
    });
    const endHandle = (e) => {
      if (dragY0 == null) return;
      const dy = e.clientY - dragY0;
      dragY0 = null;
      if (!moved) {
        setUi({ sheet: cycleSheetSnap(getUi().sheet), ghost: false });
        return;
      }
      const vh = Math.max(300, window.innerHeight - 56);
      const ratio = 1 - (e.clientY / vh);
      let nextSnap = 'PEEK';
      if (ratio >= 0.70 || dy < -140) nextSnap = 'FULL';
      else if (ratio >= 0.44 || dy < -40) nextSnap = 'HALF';
      setUi({ sheet: nextSnap, ghost: false });
    };
    handleEl.addEventListener('pointerup', endHandle);
    handleEl.addEventListener('pointercancel', endHandle);
  }

  // Explicit ghost toggle (👁) and Pause control opacity; keep sheet see-through while interacting

  // Settings theme & ghost toggles + top-bar 3-theme cycler
  for (const b of themeBtns) {
    b.addEventListener('click', () => {
      setUi({ theme: b.dataset.themeChoice });
      emit('theme_change', { theme: b.dataset.themeChoice });
    });
  }
  themeCycleBtn?.addEventListener('click', () => {
    const next = nextThemeOf(getUi().theme);
    setUi({ theme: next });
    emit('theme_change', { theme: next });
  });
  window.addEventListener('storage', (e) => {
    if (e.key === GLOBAL_THEME_KEY && THEMES.includes(e.newValue) && getUi().theme !== e.newValue) {
      setUi({ theme: e.newValue });
    }
  });
  ghostToggleEl?.addEventListener('change', () => {
    setUi({ ghostEnabled: !!ghostToggleEl.checked });
  });

  // Overlay close buttons & backdrop click
  document.querySelectorAll('[data-overlay-close]').forEach((b) => {
    b.addEventListener('click', () => setUi({ overlay: 'NONE' }));
  });
  for (const el of overlayEls.values()) {
    el.addEventListener('click', (e) => {
      if (e.target === el) setUi({ overlay: 'NONE' });
    });
  }

  // Top HUD menu & Play Help button
  document.getElementById('rf-menu-btn')?.addEventListener('click', () => {
    const cur = getUi();
    setUi({ overlay: cur.overlay === 'MENU' ? 'NONE' : 'MENU' });
  });
  document.getElementById('rf-help-btn')?.addEventListener('click', () => {
    const cur = getUi();
    setUi({ overlay: cur.overlay === 'HELP' ? 'NONE' : 'HELP' });
  });
  document.getElementById('rf-menu-settings')?.addEventListener('click', () => {
    setUi({ screen: 'SETTINGS', overlay: 'NONE' });
  });

  // Open a specific sub-dialog under the INSTR overlay (strictly 1 overlay at a time)
  function openInstrOverlay(dialogId = 'rf-sheet') {
    activeInstrDialogId = dialogId;
    setUi({ overlay: 'INSTR' });
  }
  function closeOverlay() {
    setUi({ overlay: 'NONE' });
  }

  // Backward-compatible panel mapper: all legacy calls route through setUi
  function setPanelOpen(key, open) {
    if (!open) {
      if (key === 'mastery') setUi({ regsOpen: false });
      else if (key === 'ai') setUi({ overlay: 'NONE' });
      return;
    }
    if (key === 'memtree') setUi({ screen: 'MAP', overlay: 'NONE' });
    else if (key === 'unlocks') setUi({ screen: 'UPGRADES', overlay: 'NONE' });
    else if (key === 'code') setUi({ screen: 'PLAY', overlay: 'NONE' });
    else if (key === 'mastery') setUi({ screen: 'PLAY', regsOpen: true, overlay: 'NONE' });
    else if (key === 'tools' || key === 'tooltip') setUi({ screen: 'LEARN', overlay: 'NONE' });
    else if (key === 'ai') setUi({ overlay: 'HELP' });
  }

  // ---------------- 3. Multi-Script Manager (+ New / Save / Switch / Rename / Delete) ----------------
  const tabsEl = document.getElementById('rf-script-tabs');
  const nameInput = document.getElementById('rf-script-name');
  const newBtn = document.getElementById('rf-script-new');
  const saveBtn = document.getElementById('rf-script-save');
  const delBtn = document.getElementById('rf-script-del');
  const statusEl = document.getElementById('rf-script-status');

  function readWasmProg() {
    const prog = [];
    if (!ex || !ex.rf_prog_len) return prog;
    const n = ex.rf_prog_len();
    for (let i = 0; i < n; i++) {
      prog.push([
        ex.rf_instr_op(i),
        ex.rf_instr_rd(i),
        ex.rf_instr_rs1(i),
        ex.rf_instr_rs2(i),
        ex.rf_instr_imm(i),
      ]);
    }
    return prog;
  }

  function writeWasmProg(prog) {
    if (!ex || !ex.rf_clear) return;
    ex.rf_clear();
    if (Array.isArray(prog)) {
      for (const ins of prog) {
        if (Array.isArray(ins) && ins.length === 5) {
          ex.rf_insert(ex.rf_prog_len(), ins[0], ins[1], ins[2], ins[3], ins[4]);
        }
      }
    }
  }

  let scriptStore = { activeId: 's1', scripts: [] };
  let isDirty = false;
  let toastTimer = 0;

  function loadScripts() {
    try {
      const raw = JSON.parse(localStorage.getItem(SCRIPTS_KEY) || 'null');
      if (raw && Array.isArray(raw.scripts) && raw.scripts.length > 0) {
        scriptStore = raw;
      }
    } catch {}
    if (!scriptStore.scripts.length) {
      scriptStore = {
        activeId: 's1',
        scripts: [{ id: 's1', name: 'main.s', prog: readWasmProg(), savedAt: Date.now() }],
      };
      persistScripts();
    } else if (!scriptStore.scripts.some((s) => s.id === scriptStore.activeId)) {
      scriptStore.activeId = scriptStore.scripts[0].id;
    }
  }

  function persistScripts() {
    try { localStorage.setItem(SCRIPTS_KEY, JSON.stringify(scriptStore)); } catch {}
  }

  function activeScript() {
    return scriptStore.scripts.find((s) => s.id === scriptStore.activeId) || scriptStore.scripts[0];
  }

  function flashStatus(msg) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (statusEl) statusEl.textContent = isDirty ? 'Unsaved ●' : 'Saved';
    }, 1800);
  }

  function renderScripts() {
    if (!tabsEl) return;
    tabsEl.replaceChildren();
    const cur = activeScript();
    for (const sc of scriptStore.scripts) {
      const b = h('button', 'rf-stab' + (sc.id === cur.id ? ' is-on' : ''), sc.name + (sc.id === cur.id && isDirty ? ' ●' : ''));
      b.type = 'button';
      b.addEventListener('click', () => switchScript(sc.id));
      tabsEl.append(b);
    }
    if (nameInput && document.activeElement !== nameInput) nameInput.value = cur.name;
    if (delBtn) delBtn.hidden = scriptStore.scripts.length <= 1;
    if (statusEl && !toastTimer) statusEl.textContent = isDirty ? 'Unsaved ●' : 'Saved';
  }

  function saveActiveScript(showToast = true) {
    const cur = activeScript();
    if (!cur) return;
    if (nameInput) {
      const cleaned = nameInput.value.trim().slice(0, 24);
      if (cleaned) cur.name = cleaned;
    }
    cur.prog = readWasmProg();
    cur.savedAt = Date.now();
    isDirty = false;
    persistScripts();
    if (onSaveGlobal) onSaveGlobal();
    renderScripts();
    if (showToast) {
      flashStatus('Saved ✓');
      emit('script_save', { name: cur.name, lines: cur.prog.length });
    }
  }

  function switchScript(id) {
    if (id === scriptStore.activeId) return;
    saveActiveScript(false);
    const next = scriptStore.scripts.find((s) => s.id === id);
    if (!next) return;
    scriptStore.activeId = next.id;
    writeWasmProg(next.prog);
    isDirty = false;
    persistScripts();
    if (onProgramChanged) onProgramChanged();
    renderScripts();
    flashStatus('Loaded ' + next.name);
    emit('script_switch', { name: next.name, lines: (next.prog || []).length });
  }

  function createNewScript() {
    saveActiveScript(false);
    const idx = scriptStore.scripts.length + 1;
    const id = 's' + Date.now().toString(36);
    const name = `script_${idx}.s`;
    scriptStore.scripts.push({ id, name, prog: [], savedAt: Date.now() });
    scriptStore.activeId = id;
    writeWasmProg([]);
    isDirty = true;
    persistScripts();
    if (onProgramChanged) onProgramChanged();
    renderScripts();
    if (nameInput) { nameInput.focus(); nameInput.select(); }
    flashStatus('New script');
    emit('script_new', { name });
  }

  function deleteActiveScript() {
    if (scriptStore.scripts.length <= 1) return;
    const idx = scriptStore.scripts.findIndex((s) => s.id === scriptStore.activeId);
    if (idx < 0) return;
    const deleted = scriptStore.scripts[idx]?.name || '';
    scriptStore.scripts.splice(idx, 1);
    const next = scriptStore.scripts[Math.max(0, idx - 1)];
    scriptStore.activeId = next.id;
    writeWasmProg(next.prog);
    isDirty = false;
    persistScripts();
    if (onProgramChanged) onProgramChanged();
    renderScripts();
    flashStatus('Deleted');
    emit('script_delete', { name: deleted });
  }

  newBtn?.addEventListener('click', createNewScript);
  saveBtn?.addEventListener('click', () => saveActiveScript(true));
  delBtn?.addEventListener('click', deleteActiveScript);
  nameInput?.addEventListener('change', () => saveActiveScript(true));

  loadScripts();
  renderScripts();

  if (telemetry) {
    telemetry.registerStateProvider('workspace', () => ({
      ui: getUi(),
      camera: { zoom: Number(cam.zoom.toFixed(2)), selectedTile: cam.selectedTile },
      activeScript: activeScript()?.name || 'main.s',
      scriptCount: scriptStore.scripts.length,
    }));
  }

  return {
    getCamera: () => cam,
    setFollowBot,
    setBoardMetrics: (m) => { boardMetrics = m; },
    resetView,
    getUi,
    setUi,
    openInstrOverlay,
    closeOverlay,
    setPanelOpen,
    markDirty: () => {
      isDirty = true;
      if (statusEl) statusEl.textContent = 'Unsaved ●';
      renderScripts();
    },
    getScripts: () => scriptStore.scripts,
    saveActiveScript,
    createNewScript,
  };
}
