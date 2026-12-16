// BURNOUT: Refresh — 2D Pan/Zoom Board, Collapsible Floating Panels & Multi-Script Manager.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles/scripts (strict CSP).

const SCRIPTS_KEY = 'burnout_rf_scripts_v1';
const PANELS_KEY = 'burnout_rf_panels_v1';
const WIN_SIZES_KEY = 'burnout_rf_win_sizes_v1';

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
  onOpenTree,
  onSaveGlobal,
}) {
  const emit = (kind, data) => { if (telemetry) telemetry.emit(kind, data); };
  // ---------------- 1. 2D Pan & Zoom Camera ----------------
  const cam = {
    x: 0,
    y: 0,
    zoom: 1,
    minZoom: 0.45,
    maxZoom: 3.2,
    selectedTile: null, // { x, y } or null
  };
  let boardMetrics = { cw: 320, ch: 320, startX: 0, startY: 0, side: 32, gap: 4, w: 1, h: 1 };

  const zoomPctEl = document.getElementById('rf-zoom-pct');
  const updateZoomReadout = () => {
    if (zoomPctEl) zoomPctEl.textContent = Math.round(cam.zoom * 100) + '%';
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
  }

  function resetView() {
    cam.x = 0;
    cam.y = 0;
    cam.zoom = 1;
    updateZoomReadout();
    emit('camera_reset', {});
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
      } else if (ptrs.size === 2) {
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
        if (Math.hypot(dx, dy) > 5) dragged = true;
        if (dragged) {
          cam.x = dragStart.cx + dx;
          cam.y = dragStart.cy + dy;
        }
      } else if (ptrs.size === 2) {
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
          setPanelOpen('tooltip', true);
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

  document.getElementById('rf-zoom-in')?.addEventListener('click', () => { setZoom(cam.zoom * 1.2); emit('camera_zoom', { zoom: Number(cam.zoom.toFixed(2)) }); });
  document.getElementById('rf-zoom-out')?.addEventListener('click', () => { setZoom(cam.zoom / 1.2); emit('camera_zoom', { zoom: Number(cam.zoom.toFixed(2)) }); });
  document.getElementById('rf-zoom-fit')?.addEventListener('click', resetView);
  updateZoomReadout();

  // ---------------- 2. Collapsible, Expandable & Resizable Floating Panels ----------------
  const isWide = () => window.innerWidth >= 760;
  const PANEL_KEYS = ['memtree', 'unlocks', 'code', 'tools', 'tooltip', 'ai', 'mastery'];
  const panels = {
    code: document.getElementById('rf-win-code'),
    tools: document.getElementById('rf-win-tools'),
    tooltip: document.getElementById('rf-win-tooltip'),
    memtree: document.getElementById('rf-win-memtree'),
    unlocks: document.getElementById('rf-win-unlocks'),
    ai: document.getElementById('rf-win-ai'),
    mastery: document.getElementById('rf-win-mastery'),
  };
  const dockBtns = {
    code: document.getElementById('rf-dock-code'),
    tools: document.getElementById('rf-dock-tools'),
    tooltip: document.getElementById('rf-dock-tooltip'),
    memtree: document.getElementById('rf-dock-memtree'),
    unlocks: document.getElementById('rf-dock-unlocks'),
    ai: document.getElementById('rf-dock-ai'),
    mastery: document.getElementById('rf-dock-mastery'),
    tree: document.getElementById('rf-dock-tree'),
    board: document.getElementById('rf-dock-board'),
  };

  let panelState = { memtree: true, unlocks: false, code: false, tools: false, tooltip: false, ai: false, mastery: false };
  try {
    const saved = JSON.parse(localStorage.getItem(PANELS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      panelState = {
        memtree: typeof saved.memtree === 'boolean' ? saved.memtree : true,
        unlocks: typeof saved.unlocks === 'boolean' ? saved.unlocks : false,
        code: typeof saved.code === 'boolean' ? saved.code : false,
        tools: typeof saved.tools === 'boolean' ? saved.tools : false,
        tooltip: typeof saved.tooltip === 'boolean' ? saved.tooltip : false,
        ai: typeof saved.ai === 'boolean' ? saved.ai : false,
        mastery: typeof saved.mastery === 'boolean' ? saved.mastery : false,
      };
    }
  } catch {}

  let winSizes = {};
  try {
    const rawSz = JSON.parse(localStorage.getItem(WIN_SIZES_KEY) || 'null');
    if (rawSz && typeof rawSz === 'object') winSizes = rawSz;
  } catch {}
  function persistWinSizes() {
    try { localStorage.setItem(WIN_SIZES_KEY, JSON.stringify(winSizes)); } catch {}
  }
  function applySavedSize(key) {
    const win = panels[key];
    const sz = winSizes[key];
    if (!win || !sz || !isWide() || win.classList.contains('is-tall')) return;
    if (sz.w) win.style.width = `${clamp(sz.w, 300, window.innerWidth - 20)}px`;
    if (sz.h) {
      win.style.height = `${clamp(sz.h, 220, window.innerHeight - 96)}px`;
      win.style.maxHeight = `${clamp(sz.h, 220, window.innerHeight - 96)}px`;
    }
  }

  function persistPanels() {
    try { localStorage.setItem(PANELS_KEY, JSON.stringify(panelState)); } catch {}
  }

  function applyPanels() {
    for (const key of PANEL_KEYS) {
      const el = panels[key];
      const open = !!panelState[key];
      if (el) {
        el.hidden = !open;
        el.classList.toggle('is-open', open);
        if (open) requestAnimationFrame(() => clampWindowToViewport(el));
      }
      if (dockBtns[key]) {
        dockBtns[key].classList.toggle('is-on', open);
        dockBtns[key].setAttribute('aria-pressed', open ? 'true' : 'false');
      }
    }
    const anyOpen = PANEL_KEYS.some((k) => panelState[k]);
    if (dockBtns.board) {
      dockBtns.board.classList.toggle('is-on', !anyOpen);
      dockBtns.board.setAttribute('aria-pressed', !anyOpen ? 'true' : 'false');
    }
  }

  const WIN_Z_BASE = 26;
  const WIN_Z_MAX = 80;
  let topZ = 30;

  function bringToFront(win) {
    if (!win || !isWide()) return;
    if (topZ >= WIN_Z_MAX) {
      const ordered = PANEL_KEYS
        .map((k) => panels[k])
        .filter(Boolean)
        .sort((a, b) => (Number(a.style.zIndex || WIN_Z_BASE) - Number(b.style.zIndex || WIN_Z_BASE)));
      topZ = WIN_Z_BASE;
      for (const w of ordered) w.style.zIndex = String(++topZ);
    }
    win.style.zIndex = String(++topZ);
  }

  function setPanelOpen(key, open) {
    if (!(key in panelState)) return;
    const prev = !!panelState[key];
    // On narrow phones, keep at most one floating drawer open at a time so the 2D board stays visible
    if (open && !isWide()) {
      for (const k of Object.keys(panelState)) panelState[k] = false;
    }
    panelState[key] = !!open;
    persistPanels();
    applyPanels();
    if (panelState[key]) bringToFront(panels[key]);
    if (prev !== panelState[key]) {
      emit('panel_toggle', { panel: key, open: panelState[key] });
    }
  }

  function togglePanel(key) {
    setPanelOpen(key, !panelState[key]);
  }

  for (const key of PANEL_KEYS) {
    dockBtns[key]?.addEventListener('click', () => togglePanel(key));
    panels[key]?.querySelectorAll('[data-win-close]').forEach((b) => {
      b.addEventListener('click', () => setPanelOpen(key, false));
    });
    panels[key]?.querySelector('[data-win-max]')?.addEventListener('click', () => {
      const win = panels[key];
      const tall = win.classList.toggle('is-tall');
      if (tall) {
        win.style.width = '';
        win.style.height = '';
        win.style.maxHeight = '';
      } else {
        applySavedSize(key);
      }
      requestAnimationFrame(() => clampWindowToViewport(win));
      emit('panel_expand', { panel: key, tall });
    });
  }

  dockBtns.tree?.addEventListener('click', () => {
    if (onOpenTree) onOpenTree();
  });

  dockBtns.board?.addEventListener('click', () => {
    const anyOpen = PANEL_KEYS.some((k) => panelState[k]);
    if (anyOpen) {
      for (const k of PANEL_KEYS) panelState[k] = false;
    } else {
      panelState.memtree = true;
    }
    persistPanels();
    applyPanels();
  });

  // Desktop draggable floating windows via titlebar with strict viewport clamping
  function clampWindowToViewport(win) {
    if (!win || win.hidden || !isWide()) return;
    let tx = Number(win.dataset.tx || 0);
    let ty = Number(win.dataset.ty || 0);
    const r = win.getBoundingClientRect();
    const minTop = 8;
    const maxTop = Math.max(minTop, window.innerHeight - 96);
    const fitsX = r.width <= window.innerWidth - 16;
    const minLeft = fitsX ? 8 : Math.min(8, -(r.width - 140));
    const maxLeft = fitsX
      ? Math.max(8, window.innerWidth - r.width - 8)
      : Math.max(minLeft, window.innerWidth - 140);
    let dx = 0, dy = 0;
    if (r.top < minTop) dy = minTop - r.top;
    else if (r.top > maxTop) dy = maxTop - r.top;
    if (r.left < minLeft) dx = minLeft - r.left;
    else if (r.left > maxLeft) dx = maxLeft - r.left;
    if (dx !== 0 || dy !== 0) {
      tx = Math.round(tx + dx);
      ty = Math.round(ty + dy);
      win.dataset.tx = String(tx);
      win.dataset.ty = String(ty);
      win.style.transform = `translate(${tx}px, ${ty}px)`;
    }
  }

  function resetWindowPos(win) {
    if (!win) return;
    win.dataset.tx = '0';
    win.dataset.ty = '0';
    win.style.transform = '';
  }

  for (const key of PANEL_KEYS) {
    const win = panels[key];
    const bar = win?.querySelector('.rf-win-bar');
    if (!win || !bar) continue;
    let winDrag = null;
    win.addEventListener('pointerdown', () => {
      bringToFront(win);
    });
    bar.addEventListener('pointerdown', (e) => {
      if (!isWide()) return;
      if (e.target.closest('button, input, summary, details, a')) return;
      bar.setPointerCapture(e.pointerId);
      const tx = Number(win.dataset.tx || 0);
      const ty = Number(win.dataset.ty || 0);
      winDrag = { x: e.clientX, y: e.clientY, tx, ty };
    });
    bar.addEventListener('pointermove', (e) => {
      if (!winDrag) return;
      const nx = winDrag.tx + (e.clientX - winDrag.x);
      const ny = winDrag.ty + (e.clientY - winDrag.y);
      win.dataset.tx = String(nx);
      win.dataset.ty = String(ny);
      win.style.transform = `translate(${nx}px, ${ny}px)`;
      clampWindowToViewport(win);
    });
    const endWin = () => {
      if (winDrag) clampWindowToViewport(win);
      winDrag = null;
    };
    bar.addEventListener('pointerup', endWin);
    bar.addEventListener('pointercancel', endWin);

    // Bottom-right drag-to-resize handle on every floating window
    let resizer = win.querySelector('.rf-win-resizer');
    if (!resizer) {
      resizer = h('div', 'rf-win-resizer');
      resizer.title = 'Drag to resize window (double-click to reset size)';
      win.append(resizer);
    }
    let winResize = null;
    resizer.addEventListener('pointerdown', (e) => {
      if (!isWide()) return;
      e.stopPropagation();
      resizer.setPointerCapture(e.pointerId);
      win.classList.remove('is-tall');
      const r = win.getBoundingClientRect();
      winResize = { x: e.clientX, y: e.clientY, w: r.width, h: r.height };
      bringToFront(win);
    });
    resizer.addEventListener('pointermove', (e) => {
      if (!winResize) return;
      const minW = key === 'memtree' ? 420 : 300;
      const nw = Math.round(clamp(winResize.w + (e.clientX - winResize.x), minW, window.innerWidth - 20));
      const nh = Math.round(clamp(winResize.h + (e.clientY - winResize.y), 220, window.innerHeight - 92));
      win.style.width = `${nw}px`;
      win.style.height = `${nh}px`;
      win.style.maxHeight = `${nh}px`;
      winSizes[key] = { w: nw, h: nh };
      clampWindowToViewport(win);
    });
    const endResize = () => {
      if (winResize) {
        persistWinSizes();
        clampWindowToViewport(win);
      }
      winResize = null;
    };
    resizer.addEventListener('pointerup', endResize);
    resizer.addEventListener('pointercancel', endResize);
    resizer.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      delete winSizes[key];
      persistWinSizes();
      win.style.width = '';
      win.style.height = '';
      win.style.maxHeight = '';
      clampWindowToViewport(win);
    });
    applySavedSize(key);

    dockBtns[key]?.addEventListener('dblclick', () => {
      resetWindowPos(win);
      setPanelOpen(key, true);
    });
  }
  window.addEventListener('resize', () => {
    for (const key of PANEL_KEYS) clampWindowToViewport(panels[key]);
  });

  applyPanels();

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
    // Auto-save current draft into its script slot before switching so no work is lost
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
      openPanels: PANEL_KEYS.filter((k) => panelState[k]),
      camera: { zoom: Number(cam.zoom.toFixed(2)), selectedTile: cam.selectedTile },
      activeScript: activeScript()?.name || 'main.s',
      scriptCount: scriptStore.scripts.length,
    }));
  }

  return {
    getCamera: () => cam,
    setBoardMetrics: (m) => { boardMetrics = m; },
    resetView,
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
