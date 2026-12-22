// Unified Dingbat Account Controller — Sign In / Register / Cloud Sync / Re-Authed Reset via ch-authd BFF.
// Strict CSP compliant (zero innerHTML, zero inline scripts).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import {
  authLogin,
  authLogout,
  authMe,
  authRegister,
  pullCloudSaves,
  pushAllLocalSaves,
  resetCloudAndLocalSaves,
} from './cloud_auth.js?v=20261222.232';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(window.location.search);

function safeNextUrl() {
  const raw = params.get('next') || '';
  if (!raw) return '';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('://')) return '';
  return raw;
}

let mode = params.get('tab') === 'register' ? 'register' : 'login';

function setStatus(msg, isError = false) {
  const el = $('ac-status');
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'ac-status';
    return;
  }
  el.textContent = msg;
  el.className = `ac-status ${isError ? 'is-err' : 'is-ok'}`;
  el.hidden = false;
}

function setMode(nextMode) {
  mode = nextMode === 'register' ? 'register' : 'login';
  $('ac-tab-login')?.classList.toggle('is-active', mode === 'login');
  $('ac-tab-register')?.classList.toggle('is-active', mode === 'register');
  $('ac-confirm-wrap').hidden = mode !== 'register';
  $('ac-submit-btn').textContent = mode === 'register' ? 'Create Account' : 'Sign In';
  $('ac-password').setAttribute('autocomplete', mode === 'register' ? 'new-password' : 'current-password');
  setStatus('');
}

function syncBackLink() {
  const next = safeNextUrl();
  const back = $('ac-back-link');
  if (back) {
    back.href = next || 'bits_crush.html';
    back.textContent = next ? '← Back' : '← Bits Crush';
  }
}

function showSignedIn(user) {
  $('ac-auth-panel').hidden = true;
  $('ac-user-panel').hidden = false;
  $('ac-title').textContent = 'Account';
  $('ac-user-name').textContent = user.username;
  $('ac-user-meta').textContent = `ID #${user.id}${user.isAdmin ? ' · ADMIN' : ''} · ch-authd`;
}

function showSignedOut() {
  $('ac-auth-panel').hidden = false;
  $('ac-user-panel').hidden = true;
  $('ac-title').textContent = 'Sign In';
  setMode(mode);
}

async function handleSubmit(ev) {
  ev.preventDefault();
  const username = ($('ac-username')?.value || '').trim();
  const password = $('ac-password')?.value || '';
  const confirm = $('ac-confirm')?.value || '';
  if (!username || !password) {
    setStatus('Enter both username and password.', true);
    return;
  }
  if (mode === 'register' && password !== confirm) {
    setStatus('Passwords do not match.', true);
    return;
  }
  const btn = $('ac-submit-btn');
  btn.disabled = true;
  setStatus(mode === 'register' ? 'Creating account…' : 'Signing in…', false);
  try {
    const user = mode === 'register'
      ? await authRegister(username, password)
      : await authLogin(username, password);
    if (user && user.username) {
      try { localStorage.setItem('burnout_bits_crush_last_player', user.username); } catch {}
      const next = safeNextUrl();
      if (next) {
        window.location.href = next;
        return;
      }
      showSignedIn(user);
      setStatus(mode === 'register' ? 'Account created and local saves synced.' : 'Signed in and cloud saves pulled.', false);
    } else {
      setStatus('Account created. Sign in with your new credentials.', false);
      setMode('login');
    }
  } catch (err) {
    setStatus(err?.message || 'Authentication failed.', true);
  } finally {
    btn.disabled = false;
  }
}

async function handleResetSubmit(ev) {
  ev.preventDefault();
  const pwInput = $('ac-reset-password');
  const password = pwInput ? pwInput.value : '';
  const scope = $('ac-reset-scope')?.value || 'all';
  const includeStats = Boolean($('ac-reset-stats')?.checked);
  if (!password) {
    setStatus('Re-enter your password to confirm resetting progress.', true);
    return;
  }
  const btn = $('ac-reset-btn');
  if (btn) btn.disabled = true;
  setStatus('Verifying password & resetting progress…', false);
  try {
    const res = await resetCloudAndLocalSaves(password, { scope, includeStats });
    if (pwInput) pwInput.value = '';
    const details = $('ac-reset-details');
    if (details) details.open = false;
    setStatus(
      `Reset complete: cleared ${res.localKeysCleared} local key${res.localKeysCleared === 1 ? '' : 's'} and ${res.serverDeleted} cloud record${res.serverDeleted === 1 ? '' : 's'}.`,
      false,
    );
  } catch (err) {
    setStatus(err?.message || 'Reset failed.', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function init() {
  syncBackLink();
  $('ac-tab-login')?.addEventListener('click', () => setMode('login'));
  $('ac-tab-register')?.addEventListener('click', () => setMode('register'));
  $('ac-form')?.addEventListener('submit', handleSubmit);
  $('ac-reset-form')?.addEventListener('submit', handleResetSubmit);

  $('ac-pull-btn')?.addEventListener('click', async () => {
    setStatus('Checking manifest & pulling changed saves…', false);
    try {
      const n = await pullCloudSaves();
      setStatus(n > 0 ? `Pulled ${n} updated save record${n === 1 ? '' : 's'} from MySQL.` : 'Already up to date with MySQL.', false);
    } catch {
      setStatus('Could not pull cloud saves.', true);
    }
  });

  $('ac-push-btn')?.addEventListener('click', async () => {
    setStatus('Pushing local saves…', false);
    try {
      const ok = await pushAllLocalSaves();
      setStatus(ok ? 'Local saves pushed to MySQL.' : 'Failed to push saves.', !ok);
    } catch {
      setStatus('Could not push local saves.', true);
    }
  });

  $('ac-logout-btn')?.addEventListener('click', async () => {
    await authLogout();
    showSignedOut();
    setStatus('Signed out.', false);
  });

  setMode(mode);
  const user = await authMe();
  if (user) {
    showSignedIn(user);
  } else {
    showSignedOut();
  }
}

init();
