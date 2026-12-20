// BURNOUT: Unified 5-Theme Switcher (nuklear -> synthwave -> pastel -> simple -> dracula) across all HTML pages.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Strict CSP: zero inline styles, zero innerHTML.

export const GLOBAL_THEME_KEY = 'burnout_theme_v1';
export const THEME_ORDER = Object.freeze(['nuklear', 'synthwave', 'pastel', 'simple', 'dracula']);

export const THEME_META = Object.freeze({
  nuklear: {
    id: 'nuklear',
    label: '⬛ Nuklear',
    shortLabel: 'Nuklear',
    campaignId: 'focus',
    metaColor: '#212529',
  },
  synthwave: {
    id: 'synthwave',
    label: '⚡ Synthwave',
    shortLabel: 'Synthwave',
    campaignId: 'neon',
    metaColor: '#262335',
  },
  pastel: {
    id: 'pastel',
    label: '🌸 Pastel',
    shortLabel: 'Pastel',
    campaignId: 'soft',
    metaColor: '#ebe6de',
  },
  simple: {
    id: 'simple',
    label: '◻ Simple',
    shortLabel: 'Simple',
    campaignId: 'soft',
    metaColor: '#f4f6fa',
  },
  dracula: {
    id: 'dracula',
    label: '🧛 Dracula',
    shortLabel: 'Dracula',
    campaignId: 'focus',
    metaColor: '#282a36',
  },
});

export function normalizeTheme(val, fallback = 'pastel') {
  if (val === 'nuklear' || val === 'focus' || val === 'dark') return 'nuklear';
  if (val === 'synthwave' || val === 'neon') return 'synthwave';
  if (val === 'pastel' || val === 'soft') return 'pastel';
  if (val === 'simple' || val === 'clean' || val === 'crisp') return 'simple';
  if (val === 'dracula' || val === 'darcula') return 'dracula';
  return fallback;
}

export function getSavedTheme(fallback = 'pastel') {
  try {
    const direct = normalizeTheme(localStorage.getItem(GLOBAL_THEME_KEY), '');
    if (direct) return direct;
    const rf = JSON.parse(localStorage.getItem('burnout_rf_ui_prefs_v1') || 'null');
    if (rf && rf.theme) {
      const t = normalizeTheme(rf.theme, '');
      if (t) return t;
    }
    const bc = JSON.parse(localStorage.getItem('burnout_bubble_crush_v1') || 'null');
    if (bc && bc.theme) {
      const t = normalizeTheme(bc.theme, '');
      if (t) return t;
    }
    const camp = JSON.parse(localStorage.getItem('burnout.v1') || 'null');
    if (camp && camp.theme) {
      const t = normalizeTheme(camp.theme, '');
      if (t) return t;
    }
  } catch (_) {}
  return normalizeTheme(document.documentElement.dataset.burnoutTheme || document.documentElement.dataset.theme, fallback);
}

export function getCurrentTheme() {
  return normalizeTheme(document.documentElement.dataset.burnoutTheme || document.documentElement.dataset.theme, 'pastel');
}

export function nextThemeOf(theme) {
  const cur = normalizeTheme(theme, 'pastel');
  const idx = THEME_ORDER.indexOf(cur);
  return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
}

function mirrorAllStorage(theme) {
  try {
    localStorage.setItem(GLOBAL_THEME_KEY, theme);
  } catch (_) {}
  try {
    const rf = JSON.parse(localStorage.getItem('burnout_rf_ui_prefs_v1') || '{}');
    if (rf && typeof rf === 'object') {
      rf.theme = theme;
      localStorage.setItem('burnout_rf_ui_prefs_v1', JSON.stringify(rf));
    }
  } catch (_) {}
  try {
    const bc = JSON.parse(localStorage.getItem('burnout_bubble_crush_v1') || 'null');
    if (bc && typeof bc === 'object') {
      bc.theme = theme;
      localStorage.setItem('burnout_bubble_crush_v1', JSON.stringify(bc));
    }
  } catch (_) {}
  try {
    const camp = JSON.parse(localStorage.getItem('burnout.v1') || 'null');
    if (camp && typeof camp === 'object') {
      camp.theme = THEME_META[theme].campaignId;
      localStorage.setItem('burnout.v1', JSON.stringify(camp));
    }
  } catch (_) {}
}

export function syncThemeButtons(theme = getCurrentTheme()) {
  const meta = THEME_META[normalizeTheme(theme, 'pastel')];
  const next = THEME_META[nextThemeOf(meta.id)];
  document.querySelectorAll('[data-theme-cycle]').forEach((btn) => {
    const prefix = btn.dataset.themePrefix || '';
    btn.textContent = prefix ? `${prefix}${meta.shortLabel}` : meta.label;
    btn.title = `Theme: ${meta.shortLabel} — click to switch to ${next.shortLabel} (cycles Nuklear · Synthwave · Pastel · Simple · Dracula)`;
    btn.setAttribute('aria-label', `Theme ${meta.shortLabel}, switch to ${next.shortLabel}`);
    btn.setAttribute('aria-pressed', meta.id === 'synthwave' ? 'true' : 'false');
  });
}

export function applyUnifiedTheme(theme, { persist = true, silent = false } = {}) {
  const norm = normalizeTheme(theme, 'pastel');
  const meta = THEME_META[norm];
  const de = document.documentElement;
  de.dataset.burnoutTheme = norm;

  if (de.dataset.app === 'campaign') {
    de.dataset.theme = meta.campaignId;
    if (norm === 'synthwave') delete de.dataset.calm;
    else de.dataset.calm = '1';
  } else {
    de.dataset.theme = norm;
  }

  /* Clear legacy skills.html body.neon class if present */
  if (document.body) document.body.classList.remove('neon');

  const metaTag = document.querySelector('meta[name="theme-color"]');
  if (metaTag) metaTag.setAttribute('content', meta.metaColor);

  if (persist) mirrorAllStorage(norm);
  syncThemeButtons(norm);

  if (!silent) {
    window.dispatchEvent(new CustomEvent('burnout:theme-change', { detail: { theme: norm } }));
  }
  return norm;
}

export function cycleUnifiedTheme() {
  return applyUnifiedTheme(nextThemeOf(getCurrentTheme()), { persist: true });
}

export function bindThemeControls() {
  document.querySelectorAll('[data-theme-cycle]').forEach((btn) => {
    if (btn.dataset.themeBound === '1') return;
    btn.dataset.themeBound = '1';
    btn.addEventListener('click', () => {
      cycleUnifiedTheme();
    });
  });
  syncThemeButtons(getCurrentTheme());
}

function autoInit() {
  const initial = getSavedTheme(getCurrentTheme());
  applyUnifiedTheme(initial, { persist: false, silent: true });
  bindThemeControls();
}

window.addEventListener('storage', (e) => {
  if (e.key === GLOBAL_THEME_KEY && e.newValue) {
    if (document.documentElement.dataset.app === 'campaign') return;
    applyUnifiedTheme(e.newValue, { persist: false });
  }
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', autoInit, { once: true });
} else {
  autoInit();
}
