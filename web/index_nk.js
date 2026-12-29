// BURNOUT: EMP repair (index.html) — Nuklear Chrome Bridge (Unified 3-Theme Sync, SVG Icons, Chapter Tree).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles (strict CSP). Keeps index.html visually aligned with all BURNOUT pages.

import {
  GLOBAL_THEME_KEY, THEME_META, normalizeTheme, nextThemeOf,
} from './theme_switcher.js?v=20261221.202';

const CAMPAIGN_IDX = { pastel: 0, simple: 0, nuklear: 1, dracula: 1, synthwave: 2 };
let lastMirroredTheme = '';
let applyingTheme = false;

function mirrorGlobalStorage(norm) {
  if (!norm || norm === lastMirroredTheme) return;
  lastMirroredTheme = norm;
  try { localStorage.setItem(GLOBAL_THEME_KEY, norm); } catch (_) {}
  try {
    const raw = JSON.parse(localStorage.getItem('burnout_rf_ui_prefs_v1') || '{}');
    if (raw && typeof raw === 'object') {
      raw.theme = norm;
      localStorage.setItem('burnout_rf_ui_prefs_v1', JSON.stringify(raw));
    }
  } catch (_) {}
  try {
    const bc = JSON.parse(localStorage.getItem('burnout_bubble_crush_v1') || 'null');
    if (bc && typeof bc === 'object') {
      bc.theme = norm;
      localStorage.setItem('burnout_bubble_crush_v1', JSON.stringify(bc));
    }
  } catch (_) {}
}

function resolveCurrentTheme() {
  const de = document.documentElement;
  const camp = de.dataset.theme || '';
  const bt = normalizeTheme(de.dataset.burnoutTheme, '');
  if (bt && THEME_META[bt] && (!camp || THEME_META[bt].campaignId === camp)) {
    return bt;
  }
  const stored = normalizeTheme((() => { try { return localStorage.getItem(GLOBAL_THEME_KEY); } catch (_) { return ''; } })(), '');
  if (stored && THEME_META[stored] && (!camp || THEME_META[stored].campaignId === camp)) {
    return stored;
  }
  return normalizeTheme(camp, 'pastel');
}

function syncThemeChrome(persist = false, explicitNorm = '') {
  const de = document.documentElement;
  const norm = explicitNorm ? normalizeTheme(explicitNorm, 'pastel') : resolveCurrentTheme();
  const meta = THEME_META[norm];
  const next = THEME_META[nextThemeOf(norm)];
  if (de.dataset.burnoutTheme !== norm) de.dataset.burnoutTheme = norm;

  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.textContent = meta.label;
    btn.title = `Theme: ${meta.shortLabel} — click to switch to ${next.shortLabel} (cycles Nuklear · Synthwave · Pastel · Simple · Dracula)`;
    btn.setAttribute('aria-pressed', norm === 'synthwave' ? 'true' : 'false');
  }
  const metaTag = document.querySelector('meta[name="theme-color"]');
  if (metaTag && meta.metaColor) metaTag.setAttribute('content', meta.metaColor);
  if (persist) mirrorGlobalStorage(norm);
}

function applyCampaignTheme(targetNorm, persist = true) {
  const de = document.documentElement;
  const norm = normalizeTheme(targetNorm, 'pastel');
  const targetCamp = THEME_META[norm].campaignId;
  const idx = CAMPAIGN_IDX[norm] ?? 0;
  applyingTheme = true;
  try {
    de.dataset.burnoutTheme = norm;
    if (de.dataset.theme !== targetCamp) {
      const settingsBtn = document.getElementById('settings');
      const closeBtn = document.getElementById('sheet-close');
      if (settingsBtn && closeBtn) {
        settingsBtn.click();
        const btns = document.querySelectorAll('#sheet-body .themebtn');
        if (btns[idx]) btns[idx].click();
        closeBtn.click();
      } else {
        de.dataset.theme = targetCamp;
      }
    }
    de.dataset.burnoutTheme = norm;
    syncThemeChrome(persist, norm);
  } finally {
    applyingTheme = false;
  }
}

function cycleCampaignTheme() {
  const cur = resolveCurrentTheme();
  applyCampaignTheme(nextThemeOf(cur), true);
}

function syncChapterTreeFromBoard() {
  const board = document.getElementById('board');
  if (!board) return;
  const parts = board.querySelectorAll('.part');
  parts.forEach((li, i) => {
    const ch = i + 1;
    const fixed = li.classList.contains('fixed');
    const node = document.getElementById('ch-' + ch);
    if (node) node.classList.toggle('is-done', fixed);
    const link = document.querySelector('.ch-link[data-after-ch="' + ch + '"]');
    if (link) link.classList.toggle('is-lit', fixed);
  });
}

function initNuklearBridge() {
  // 1. Capture crisp SVG templates before app.js mutates textContent on #sound-btn / #ch-bits
  const soundBtn = document.getElementById('sound-btn');
  const soundSvgs = soundBtn
    ? Array.from(soundBtn.querySelectorAll('svg')).map((n) => n.cloneNode(true))
    : [];
  const restoreSoundSvgs = () => {
    if (!soundBtn || soundSvgs.length === 0) return;
    const isOn = soundBtn.getAttribute('aria-pressed') === 'true';
    soundBtn.dataset.muted = isOn ? '0' : '1';
    if (!soundBtn.querySelector('svg')) {
      soundBtn.replaceChildren(...soundSvgs.map((n) => n.cloneNode(true)));
    }
  };
  if (soundBtn) {
    new MutationObserver(restoreSoundSvgs).observe(soundBtn, {
      childList: true,
      attributes: true,
      attributeFilter: ['aria-pressed'],
    });
    restoreSoundSvgs();
  }

  const bitsTab = document.getElementById('ch-bits');
  const bitsSvg = bitsTab ? bitsTab.querySelector('svg')?.cloneNode(true) : null;
  const restoreBitsTab = () => {
    if (!bitsTab || !bitsSvg) return;
    if (!bitsTab.querySelector('svg')) {
      const lbl = document.createElement('span');
      lbl.className = 'ch-lbl';
      lbl.textContent = 'Bits';
      bitsTab.replaceChildren(bitsSvg.cloneNode(true), lbl);
    }
  };
  if (bitsTab) {
    new MutationObserver(restoreBitsTab).observe(bitsTab, { childList: true });
    restoreBitsTab();
  }

  // 2. Keep top single-branch chapter progression tree (.is-done / .ch-link.is-lit) synced with #board
  const board = document.getElementById('board');
  if (board) {
    new MutationObserver(syncChapterTreeFromBoard).observe(board, { childList: true, subtree: true });
    syncChapterTreeFromBoard();
  }

  // 3. Keep 3-theme cycle button (Nuklear -> Synthwave -> Pastel) & meta theme-color synced with <html data-theme>
  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) themeBtn.addEventListener('click', cycleCampaignTheme);
  new MutationObserver(() => {
    if (!applyingTheme) syncThemeChrome(true);
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  syncThemeChrome(false);

  // Sync cross-tab theme updates from other BURNOUT pages
  window.addEventListener('storage', (e) => {
    if (e.key === GLOBAL_THEME_KEY && e.newValue) {
      const target = normalizeTheme(e.newValue, '');
      const cur = resolveCurrentTheme();
      if (target && target !== cur) applyCampaignTheme(target, false);
    }
  });

  // 4. Relabel Settings theme cards cleanly when Settings sheet opens
  const sheetBody = document.getElementById('sheet-body');
  if (sheetBody) {
    new MutationObserver(() => {
      const btns = sheetBody.querySelectorAll('.themebtn');
      if (btns.length === 3) {
        const labels = [
          ['🌸 Pastel', 'Nuklear pastel (default)'],
          ['⬛ Nuklear', 'Sokol Nuklear dark slate'],
          ['⚡ Synthwave', 'Neon Dracula / Bits Blitz glow'],
        ];
        btns.forEach((b, idx) => {
          const bold = b.querySelector('b');
          const sm = b.querySelector('small');
          if (bold && bold.textContent !== labels[idx][0]) bold.textContent = labels[idx][0];
          if (sm && sm.textContent !== labels[idx][1]) sm.textContent = labels[idx][1];
        });
      }
    }).observe(sheetBody, { childList: true });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initNuklearBridge, { once: true });
} else {
  initNuklearBridge();
}
