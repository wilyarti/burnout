// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Runs before first paint (classic script, so there is no flash of the wrong theme). The truth lives in C
// (g_machine.theme, g_machine.details); this only mirrors the saved choice onto <html> data attributes.
try {
  const s = JSON.parse(localStorage.getItem('burnout.v1') || 'null'), d = document.documentElement;
  if (s && (s.theme === 'focus' || s.theme === 'neon')) d.dataset.theme = s.theme;
  if (d.dataset.theme === 'neon') delete d.dataset.calm;
  if (s && s.details) d.dataset.details = '1';
} catch (e) { /* storage blocked: Soft */ }
