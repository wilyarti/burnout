#!/usr/bin/env node
// BURNOUT: Exhaustive Refresh UI view-state, flat Nuklear CSS, and copy regression test (Issue #91).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const uiMod = await import(
  'data:text/javascript;base64,' +
  readFileSync(new URL('../web/refresh_ui_state.js', import.meta.url)).toString('base64')
);

const {
  SCREENS,
  SHEETS,
  OVERLAYS,
  THEMES,
  DEFAULT_UI,
  deriveUi,
  mergeUi,
  cycleSheetSnap,
  createUiStore,
} = uiMod;

// 1. Exhaustively test every valid ui state combination (screens x sheets x overlays x flags x themes)
let checked = 0;
for (const screen of SCREENS) {
  for (const sheet of SHEETS) {
    for (const overlay of OVERLAYS) {
      for (const regsOpen of [false, true]) {
        for (const ghost of [false, true]) {
          for (const ghostEnabled of [false, true]) {
            for (const theme of THEMES) {
              const ui = {
                screen,
                sheet,
                overlay,
                regsOpen,
                ghost,
                ghostEnabled,
                helpStep: 0,
                theme,
              };
              const d = deriveUi(ui);
              assert.equal(d.visibleScreenCount, 1, `Expected 1 visible screen for ${JSON.stringify(ui)}`);
              assert.equal(d.visibleScreens[0], screen);
              assert.equal(
                d.visibleOverlayCount,
                overlay === 'NONE' ? 0 : 1,
                `Expected <=1 overlay for ${JSON.stringify(ui)}`
              );
              for (const s of SCREENS) {
                assert.equal(d.nav[s], s === screen, `Nav highlight mismatch for ${s} on ${screen}`);
                assert.equal(d.screens[s], s === screen, `Screen visibility mismatch for ${s} on ${screen}`);
              }
              assert.equal(d.codeSheet.visible, screen === 'PLAY');
              assert.equal(d.codeSheet.ghost, screen === 'PLAY' && ghost && ghostEnabled);
              if (screen === 'PLAY' && sheet === 'PEEK') {
                assert.ok(d.stageVisiblePct >= 40, `Stage must be >=40% at PEEK, got ${d.stageVisiblePct}`);
              }
              checked++;
            }
          }
        }
      }
    }
  }
}

// 2. Sheet snap cycling & store transitions
assert.equal(cycleSheetSnap('PEEK'), 'HALF');
assert.equal(cycleSheetSnap('HALF'), 'FULL');
assert.equal(cycleSheetSnap('FULL'), 'PEEK');

const store = createUiStore();
assert.deepEqual(store.getUi(), DEFAULT_UI);
store.setUi({ screen: 'PLAY', sheet: 'PEEK', ghost: true });
assert.equal(store.derive().ghostActive, true);
// Switching away from PLAY clears transient ghost mode
store.setUi({ screen: 'MAP' });
assert.equal(store.getUi().ghost, false);
assert.equal(store.derive().ghostActive, false);
// Disabling ghostEnabled suppresses ghostActive even when ghost=true
store.setUi({ screen: 'PLAY', ghost: true, ghostEnabled: false });
assert.equal(store.derive().ghostActive, false);

// 3. Reject invalid enum values, types, and unknown keys
const badPatches = [
  { screen: 'INVALID' },
  { sheet: 'MAX' },
  { overlay: 'POPUP' },
  { theme: 'neon' },
  { regsOpen: 'yes' },
  { ghost: 1 },
  { ghostEnabled: null },
  { helpStep: 9 },
  { helpStep: -1 },
  { extraField: true },
];
for (const bad of badPatches) {
  assert.throws(() => mergeUi(DEFAULT_UI, bad), `Expected invalid patch to throw: ${JSON.stringify(bad)}`);
}

// 4. Flat Nuklear CSS checks: zero border-radius and zero box-shadow in Refresh CSS
for (const cssFile of ['../web/nk.css', '../web/refresh.css']) {
  const txt = readFileSync(new URL(cssFile, import.meta.url), 'utf8');
  assert.equal(/border-radius\s*:/i.test(txt), false, `${cssFile} must not contain border-radius`);
  assert.equal(/box-shadow\s*:/i.test(txt), false, `${cssFile} must not contain box-shadow`);
  assert.equal(/linear-gradient|radial-gradient/i.test(txt), false, `${cssFile} must not contain CSS gradients`);
}

// 5. Stale copy & CSP checks across Refresh files (#86 & #91)
for (const file of ['../web/refresh.html', '../web/refresh.js', '../web/refresh_memtree.js', '../web/refresh_workspace.js']) {
  const txt = readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.equal(/B\/region/i.test(txt), false, `${file} contains stale B/region copy`);
  assert.equal(/🛠\s*Tools/i.test(txt), false, `${file} contains stale Tools copy`);
  assert.equal(/\.innerHTML\b/.test(txt), false, `${file} must not use innerHTML (strict CSP)`);
}

const rfHtml = readFileSync(new URL('../web/refresh.html', import.meta.url), 'utf8');
assert.ok(rfHtml.includes('data-theme="pastel"'), 'refresh.html must default to pastel theme');
assert.ok(rfHtml.includes('nk.css'), 'refresh.html must load nk.css');
assert.equal((rfHtml.match(/class="nk-nav-btn/g) || []).length, 6, 'refresh.html must have exactly 6 nav buttons');

console.log(`ui_state ok (${checked} state combinations, flat Nuklear CSS & copy checks passed)`);
