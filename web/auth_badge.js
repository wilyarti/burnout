// Lightweight header Account badge + live Coins/Bytes HUD badges + cloud save sync lifecycle.
// Load on any game page containing [data-account-link], [data-coins-badge], or [data-bytes-badge].
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { authMe, initSyncLifecycle, syncPullDiff } from './cloud_auth.js?v=20261222.232';
import { getSharedBytes } from './hub_economy.js?v=20261225.293';

let cachedCoins = null;

function renderBytesBadges() {
  const els = document.querySelectorAll('[data-bytes-badge]');
  if (!els.length) return;
  const bytes = getSharedBytes();
  els.forEach((el) => {
    el.textContent = `⚡ ${bytes.toLocaleString()} B`;
    el.title = `Shared Bytes Bank: ${bytes.toLocaleString()} B (spend in Refresh Vault)`;
  });
}

function renderCoinsBadges(coins) {
  const els = document.querySelectorAll('[data-coins-badge]');
  if (!els.length) return;
  if (typeof coins === 'number' && Number.isFinite(coins)) {
    cachedCoins = Math.max(0, Math.floor(coins));
    els.forEach((el) => {
      el.textContent = `🪙 ${cachedCoins.toLocaleString()}`;
      el.title = `Wi-Fi Exchange Coins: ${cachedCoins.toLocaleString()} — open Wi-Fi Exchange`;
    });
  } else {
    els.forEach((el) => {
      el.textContent = '🪙 —';
      el.title = 'Sign in via Account to earn & view Wi-Fi Exchange Coins';
    });
  }
}

async function fetchLiveCoins() {
  if (!document.querySelector('[data-coins-badge]')) return;
  try {
    const resp = await fetch('/api/economy', { credentials: 'include' });
    if (!resp.ok) {
      renderCoinsBadges(null);
      return;
    }
    const data = await resp.json().catch(() => null);
    const coins = data && data.economy && typeof data.economy.coins === 'number'
      ? data.economy.coins
      : null;
    renderCoinsBadges(coins);
  } catch {
    renderCoinsBadges(cachedCoins);
  }
}

function initAccountLinks() {
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  const links = document.querySelectorAll('[data-account-link]');
  links.forEach((el) => {
    if (el.tagName === 'A') el.href = `account.html?next=${next}`;
  });

  renderBytesBadges();
  window.addEventListener('burnout:hub-update', renderBytesBadges);
  window.addEventListener('storage', renderBytesBadges);
  window.addEventListener('focus', () => {
    renderBytesBadges();
    if (cachedCoins !== null) fetchLiveCoins();
  });
  window.addEventListener('burnout:coins-update', (ev) => {
    const detail = ev && ev.detail ? ev.detail : {};
    if (typeof detail.coins === 'number') {
      renderCoinsBadges(detail.coins);
    } else {
      fetchLiveCoins();
    }
  });

  initSyncLifecycle();

  authMe().then((user) => {
    if (!user || !user.username) {
      renderCoinsBadges(null);
      return;
    }
    try { localStorage.setItem('burnout_bits_crush_last_player', user.username); } catch {}
    links.forEach((el) => {
      const label = el.querySelector('[data-account-label]');
      if (label) label.textContent = user.username;
      else el.textContent = `👤 ${user.username}`;
      el.title = `Signed in as ${user.username} — open Account`;
    });
    fetchLiveCoins();
    // Throttled manifest check (304 Not Modified if unchanged)
    syncPullDiff();
  }).catch(() => {});
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAccountLinks);
} else {
  initAccountLinks();
}
