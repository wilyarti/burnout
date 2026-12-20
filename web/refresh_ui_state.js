// BURNOUT: Refresh — Single Flat View-State Object & Pure Layout Derivation (Issue #91).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Shared by web/refresh.js (browser) and tools/burnout_mcp.mjs + tests/test_ui_state.mjs (Node).

export const SCREENS = Object.freeze(['MAP', 'PLAY', 'LEARN', 'UPGRADES', 'BOARD', 'SETTINGS']);
export const SHEETS = Object.freeze(['PEEK', 'HALF', 'FULL']);
export const OVERLAYS = Object.freeze(['NONE', 'HELP', 'MENU', 'QUIZ', 'INSTR', 'TRANSITION']);
export const THEMES = Object.freeze(['pastel', 'nuklear', 'synthwave', 'simple', 'dracula']);

export const SHEET_HEIGHT_PCT = Object.freeze({
  PEEK: 35,
  HALF: 55,
  FULL: 90,
});

export const DEFAULT_UI = Object.freeze({
  screen: 'PLAY',
  sheet: 'PEEK',
  overlay: 'NONE',
  regsOpen: false,
  ghost: false,
  ghostEnabled: true,
  helpStep: 0,
  theme: 'pastel',
});

const ALLOWED_KEYS = new Set(Object.keys(DEFAULT_UI));

export function validateUi(state) {
  if (!state || typeof state !== 'object') {
    throw new TypeError('ui state must be an object');
  }
  for (const key of Object.keys(state)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new RangeError(`Unknown ui state key: ${key}`);
    }
  }
  if (!SCREENS.includes(state.screen)) {
    throw new RangeError(`Invalid ui.screen: ${String(state.screen)}`);
  }
  if (!SHEETS.includes(state.sheet)) {
    throw new RangeError(`Invalid ui.sheet: ${String(state.sheet)}`);
  }
  if (!OVERLAYS.includes(state.overlay)) {
    throw new RangeError(`Invalid ui.overlay: ${String(state.overlay)}`);
  }
  if (!THEMES.includes(state.theme)) {
    throw new RangeError(`Invalid ui.theme: ${String(state.theme)}`);
  }
  if (typeof state.regsOpen !== 'boolean') {
    throw new TypeError(`Invalid ui.regsOpen: ${String(state.regsOpen)}`);
  }
  if (typeof state.ghost !== 'boolean') {
    throw new TypeError(`Invalid ui.ghost: ${String(state.ghost)}`);
  }
  if (typeof state.ghostEnabled !== 'boolean') {
    throw new TypeError(`Invalid ui.ghostEnabled: ${String(state.ghostEnabled)}`);
  }
  if (!Number.isInteger(state.helpStep) || state.helpStep < 0 || state.helpStep > 4) {
    throw new RangeError(`Invalid ui.helpStep: ${String(state.helpStep)}`);
  }
  return state;
}

export function mergeUi(current, patch) {
  if (!patch || typeof patch !== 'object') {
    throw new TypeError('setUi patch must be an object');
  }
  for (const key of Object.keys(patch)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new RangeError(`Unknown ui state key: ${key}`);
    }
  }
  const next = { ...current, ...patch };
  // Switching away from PLAY clears transient ghost mode
  if (patch.screen && patch.screen !== 'PLAY' && patch.ghost === undefined) {
    next.ghost = false;
  }
  return validateUi(next);
}

export function cycleSheetSnap(sheet) {
  const idx = SHEETS.indexOf(sheet);
  if (idx < 0) throw new RangeError(`Invalid sheet snap: ${String(sheet)}`);
  return SHEETS[(idx + 1) % SHEETS.length];
}

export function deriveUi(ui) {
  validateUi(ui);
  const screens = {};
  for (const s of SCREENS) screens[s] = s === ui.screen;

  const nav = {};
  for (const s of SCREENS) nav[s] = s === ui.screen;

  const overlays = {};
  for (const o of OVERLAYS) {
    if (o === 'NONE') continue;
    overlays[o] = ui.overlay === o;
  }

  const visibleScreens = SCREENS.filter((s) => screens[s]);
  const visibleOverlays = OVERLAYS.filter((o) => o !== 'NONE' && overlays[o]);
  const codeSheetVisible = ui.screen === 'PLAY';
  const ghostActive = codeSheetVisible && ui.ghost && ui.ghostEnabled;
  const sheetPct = SHEET_HEIGHT_PCT[ui.sheet];
  // Stage gets remaining viewport below slim HUD (~12% on 740px phone) and above code sheet
  const stageVisiblePct = codeSheetVisible
    ? Math.max(0, 100 - sheetPct - 12)
    : 0;

  return {
    screen: ui.screen,
    sheet: ui.sheet,
    overlay: ui.overlay,
    theme: ui.theme,
    helpStep: ui.helpStep,
    regsOpen: codeSheetVisible && ui.regsOpen,
    ghostActive,
    ghostEnabled: ui.ghostEnabled,
    screens,
    nav,
    overlays,
    visibleScreens,
    visibleOverlays,
    visibleScreenCount: visibleScreens.length,
    visibleOverlayCount: visibleOverlays.length,
    codeSheet: {
      visible: codeSheetVisible,
      snap: ui.sheet,
      heightPct: sheetPct,
      ghost: ghostActive,
      regsOpen: codeSheetVisible && ui.regsOpen,
    },
    stageVisible: codeSheetVisible,
    stageVisiblePct,
  };
}

export function createUiStore(initial = {}, onChange = null) {
  let state = validateUi({ ...DEFAULT_UI, ...initial });
  const listeners = new Set();
  if (typeof onChange === 'function') listeners.add(onChange);

  function publish() {
    const derived = deriveUi(state);
    if (typeof window !== 'undefined') {
      window.__burnoutUi = Object.freeze({ ...state, derived });
    }
    for (const fn of listeners) fn(state, derived);
    return derived;
  }

  function getUi() {
    return { ...state };
  }

  function setUi(patch) {
    state = mergeUi(state, patch);
    return publish();
  }

  function subscribe(fn) {
    if (typeof fn === 'function') listeners.add(fn);
    return () => listeners.delete(fn);
  }

  publish();
  return { getUi, setUi, subscribe, derive: () => deriveUi(state) };
}
