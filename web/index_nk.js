// BURNOUT: EMP repair (index.html) — Nuklear Chrome Bridge (Theme Sync, SVG Icons, Chapter Tree).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles (strict CSP). Keeps index.html visually aligned with refresh.html.

const RF_UI_PREFS_KEY = 'burnout_rf_ui_prefs_v1';
const THEME_COLORS = { soft: '#ebe6de', focus: '#212529', neon: '#05060B' };
const THEME_LABELS = { soft: 'Pastel', focus: 'Dark', neon: 'Neon' };

function syncThemeChrome() {
  const theme = document.documentElement.dataset.theme || 'soft';
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.textContent = THEME_LABELS[theme] || 'Pastel';
    btn.setAttribute('aria-pressed', theme === 'focus' ? 'true' : 'false');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && THEME_COLORS[theme]) meta.setAttribute('content', THEME_COLORS[theme]);
}

function mirrorToRefreshPrefs(targetTheme) {
  try {
    const raw = JSON.parse(localStorage.getItem(RF_UI_PREFS_KEY) || '{}');
    raw.theme = targetTheme === 'focus' ? 'nuklear' : 'pastel';
    localStorage.setItem(RF_UI_PREFS_KEY, JSON.stringify(raw));
  } catch {}
}

function togglePastelDark() {
  const cur = document.documentElement.dataset.theme || 'soft';
  const nextIdx = cur === 'focus' ? 0 : 1; // 0 = Soft (Pastel Nuklear), 1 = Focus (Sokol Dark Nuklear)
  const settingsBtn = document.getElementById('settings');
  const closeBtn = document.getElementById('sheet-close');
  if (settingsBtn && closeBtn) {
    settingsBtn.click();
    const btns = document.querySelectorAll('#sheet-body .themebtn');
    if (btns[nextIdx]) btns[nextIdx].click();
    closeBtn.click();
  } else {
    document.documentElement.dataset.theme = nextIdx === 1 ? 'focus' : 'soft';
  }
  mirrorToRefreshPrefs(nextIdx === 1 ? 'focus' : 'soft');
  syncThemeChrome();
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

  // 3. Keep Pastel/Dark toggle & meta theme-color synced with <html data-theme>
  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) themeBtn.addEventListener('click', togglePastelDark);
  new MutationObserver(syncThemeChrome).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  syncThemeChrome();

  // 4. Relabel Settings theme cards cleanly when Settings sheet opens
  const sheetBody = document.getElementById('sheet-body');
  if (sheetBody) {
    new MutationObserver(() => {
      const btns = sheetBody.querySelectorAll('.themebtn');
      if (btns.length === 3) {
        const labels = [
          ['Pastel', 'Nuklear pastel (default)'],
          ['Dark', 'Sokol Nuklear dark'],
          ['Neon', 'classic glowing neon'],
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
