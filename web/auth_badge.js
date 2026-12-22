// Lightweight header Account badge + automatic manifest-diff cloud save sync lifecycle.
// Load on any game page containing <a data-account-link href="account.html">Account</a>.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { authMe, initSyncLifecycle, syncPullDiff } from './cloud_auth.js?v=20261222.232';

function initAccountLinks() {
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  const links = document.querySelectorAll('[data-account-link]');
  links.forEach((el) => {
    if (el.tagName === 'A') el.href = `account.html?next=${next}`;
  });

  initSyncLifecycle();

  authMe().then((user) => {
    if (!user || !user.username) return;
    try { localStorage.setItem('burnout_bits_crush_last_player', user.username); } catch {}
    links.forEach((el) => {
      const label = el.querySelector('[data-account-label]');
      if (label) label.textContent = user.username;
      else el.textContent = `👤 ${user.username}`;
      el.title = `Signed in as ${user.username} — open Account`;
    });
    // Throttled manifest check (304 Not Modified if unchanged)
    syncPullDiff();
  }).catch(() => {});
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAccountLinks);
} else {
  initAccountLinks();
}
