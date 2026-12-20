// BURNOUT: Unified Pre-Paint Theme Loader (nuklear | synthwave | pastel | simple | dracula).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Runs before first paint (classic script, strict CSP) so every page opens in the saved theme with zero flash.
(function () {
  function norm(v) {
    if (v === 'nuklear' || v === 'focus' || v === 'dark') return 'nuklear';
    if (v === 'synthwave' || v === 'neon') return 'synthwave';
    if (v === 'pastel' || v === 'soft') return 'pastel';
    if (v === 'simple' || v === 'clean' || v === 'crisp') return 'simple';
    if (v === 'dracula' || v === 'darcula') return 'dracula';
    return '';
  }
  try {
    var d = document.documentElement;
    var t = norm(localStorage.getItem('burnout_theme_v1'));
    if (!t) {
      var rf = JSON.parse(localStorage.getItem('burnout_rf_ui_prefs_v1') || 'null');
      if (rf && rf.theme) t = norm(rf.theme);
    }
    if (!t) {
      var bc = JSON.parse(localStorage.getItem('burnout_bubble_crush_v1') || 'null');
      if (bc && bc.theme) t = norm(bc.theme);
    }
    var s = JSON.parse(localStorage.getItem('burnout.v1') || 'null');
    if (!t && s && s.theme) t = norm(s.theme);

    if (d.dataset.app === 'campaign') {
      var cmap = { pastel: 'soft', nuklear: 'focus', synthwave: 'neon', simple: 'soft', dracula: 'focus' };
      var chosen = t || norm(d.dataset.theme) || 'pastel';
      d.dataset.burnoutTheme = chosen;
      d.dataset.theme = cmap[chosen];
      if (chosen === 'synthwave') delete d.dataset.calm;
      else d.dataset.calm = '1';
      if (s && s.details) d.dataset.details = '1';
    } else if (t) {
      d.dataset.theme = t;
      d.dataset.burnoutTheme = t;
    } else {
      d.dataset.burnoutTheme = norm(d.dataset.theme) || 'pastel';
    }
  } catch (e) { /* storage blocked: keep HTML default */ }
})();
