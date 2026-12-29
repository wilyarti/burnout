// Lightweight header Account badge + unified server-backed Bytes HUD + cloud save sync lifecycle.
// Bytes are backed 1:1 by the server account balance (GET /api/economy -> economy.coins) when signed in,
// falling back to local Shared Bytes when offline/signed out.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { authMe, initSyncLifecycle, claimActiveSession } from './cloud_auth.js?v=20261229.337';
import { getSharedBytes, syncAuthoritativeBytes } from './hub_economy.js?v=20261225.298';

let serverBytes = null;

function renderBytesBadges() {
  const els = document.querySelectorAll('[data-bytes-badge]');
  if (!els.length) return;
  const bytes = typeof serverBytes === 'number' ? serverBytes : getSharedBytes();
  els.forEach((el) => {
    el.textContent = `⚡ ${bytes.toLocaleString()} B`;
    el.title = typeof serverBytes === 'number'
      ? `Account Bytes: ${bytes.toLocaleString()} B (spend in Refresh Vault or Wi-Fi Exchange)`
      : `Local Bytes: ${bytes.toLocaleString()} B (sign in to sync across devices & Wi-Fi Exchange)`;
  });
}

function applyServerBytes(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return;
  serverBytes = Math.max(0, Math.floor(val));
  syncAuthoritativeBytes(serverBytes);
  renderBytesBadges();
  window.dispatchEvent(new CustomEvent('burnout:bytes-synced', { detail: { bytes: serverBytes } }));
}

async function fetchLiveBytes() {
  try {
    const resp = await fetch('/api/economy', { credentials: 'include' });
    if (!resp.ok) return;
    const data = await resp.json().catch(() => null);
    if (data && data.economy && typeof data.economy.coins === 'number') {
      applyServerBytes(data.economy.coins);
    }
  } catch {}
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
    if (serverBytes !== null) fetchLiveBytes();
  });

  const onBalanceEvent = (ev) => {
    const detail = ev && ev.detail ? ev.detail : {};
    const nextVal = typeof detail.bytes === 'number' ? detail.bytes : detail.coins;
    if (typeof nextVal === 'number') {
      applyServerBytes(nextVal);
    } else {
      fetchLiveBytes();
    }
  };
  window.addEventListener('burnout:coins-update', onBalanceEvent);
  window.addEventListener('burnout:bytes-update', onBalanceEvent);

  const showSupersededBar = (active) => {
    let bar = document.getElementById('burnout-session-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'burnout-session-bar';
      bar.className = 'rf-session-bar';
      bar.setAttribute('role', 'status');
      const msg = document.createElement('span');
      msg.className = 'rf-session-msg';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rf-btn rf-primary rf-btn-xs';
      btn.textContent = 'Resume Here & Pull Latest';
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Syncing…';
        const res = await claimActiveSession({ pullAfter: true });
        if (res && res.ok && bar) bar.remove();
        else { btn.disabled = false; btn.textContent = 'Resume Here & Pull Latest'; }
      });
      bar.append(msg, btn);
      document.body.prepend(bar);
    }
    const msgEl = bar.querySelector('.rf-session-msg');
    const who = (active && active.device_label) ? active.device_label : 'another device';
    if (msgEl) msgEl.textContent = `⏸ Sync paused — active session on ${who}.`;
  };
  window.addEventListener('burnout:session-superseded', (ev) => {
    showSupersededBar(ev && ev.detail ? ev.detail.active : null);
  });
  window.addEventListener('burnout:session-claimed', () => {
    const bar = document.getElementById('burnout-session-bar');
    if (bar) bar.remove();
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
    fetchLiveBytes();
    // Claim active play lease for this device and immediately pull latest cloud state
    claimActiveSession({ pullAfter: true });
  }).catch(() => {});
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAccountLinks);
} else {
  initAccountLinks();
}
