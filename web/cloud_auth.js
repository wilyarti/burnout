// Unified Cloud Auth (ch-authd BFF) + Save Sync + Stats / Sessions / Progress / Telemetry API client.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { ALL_PROGRESS_KEYS, loadKey, saveKey, setProfile } from './storage.js';

const SYNC_DEBOUNCE_MS = 1800;
let cachedUser = null;
let pendingKeys = new Map();
let syncTimer = null;

async function apiFetch(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  let body = null;
  try { body = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, body };
}

export function getCloudUser() {
  return cachedUser;
}

export async function authMe() {
  const { ok, body } = await apiFetch('/api/auth/me', { method: 'GET' });
  if (ok && body && body.authenticated && body.user) {
    cachedUser = body.user;
    if (body.user.username) setProfile(body.user.username);
    return cachedUser;
  }
  cachedUser = null;
  return null;
}

export async function authRegister(username, password) {
  const { ok, status, body } = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  if (!ok) {
    throw new Error((body && (body.error || body.message)) || `Register failed (${status})`);
  }
  if (body && body.user && body.user.id) {
    cachedUser = body.user;
    setProfile(body.user.username);
    await pushAllLocalSaves();
  }
  return cachedUser;
}

export async function authLogin(username, password) {
  const { ok, status, body } = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  if (!ok) {
    throw new Error((body && (body.error || body.message)) || `Login failed (${status})`);
  }
  if (body && body.user && body.user.id) {
    cachedUser = body.user;
    setProfile(body.user.username);
    await pullCloudSaves();
  }
  return cachedUser;
}

export async function authLogout() {
  await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
  cachedUser = null;
  pendingKeys.clear();
}

export async function pullCloudSaves() {
  if (!cachedUser) return 0;
  const { ok, body } = await apiFetch('/api/sync/pull', { method: 'GET' });
  if (!ok || !body || !Array.isArray(body.saves)) return 0;
  let applied = 0;
  for (const item of body.saves) {
    if (!item || !item.key || item.payload == null) continue;
    try {
      localStorage.setItem(item.key, JSON.stringify(item.payload));
      applied++;
    } catch {}
  }
  return applied;
}

export async function pushAllLocalSaves() {
  if (!cachedUser) return false;
  const saves = [];
  for (const key of ALL_PROGRESS_KEYS) {
    const val = loadKey(key);
    if (val !== null) saves.push({ key, payload: val });
  }
  if (saves.length === 0) return true;
  const { ok } = await apiFetch('/api/sync/push', {
    method: 'POST',
    body: JSON.stringify({ saves }),
  });
  return ok;
}

export function queueCloudSave(key, obj) {
  if (!cachedUser || !key || obj == null) return;
  pendingKeys.set(key, obj);
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    syncTimer = null;
    if (!cachedUser || pendingKeys.size === 0) return;
    const saves = [];
    for (const [k, v] of pendingKeys.entries()) {
      saves.push({ key: k, payload: v });
    }
    pendingKeys.clear();
    try {
      await apiFetch('/api/sync/push', {
        method: 'POST',
        body: JSON.stringify({ saves }),
      });
    } catch {}
  }, SYNC_DEBOUNCE_MS);
}

// --- Unified Profile, Stats, Sessions, Progress & Telemetry APIs ---

export async function fetchProfile() {
  const { ok, body } = await apiFetch('/api/profile', { method: 'GET' });
  return ok ? body : null;
}

export async function pushProfile(profile) {
  if (!cachedUser || !profile) return null;
  const { ok, body } = await apiFetch('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
  return ok ? body : null;
}

export async function fetchCloudStats(gameId = '') {
  const q = gameId ? `?game=${encodeURIComponent(gameId)}` : '';
  const { ok, body } = await apiFetch(`/api/stats${q}`, { method: 'GET' });
  return ok && body && Array.isArray(body.stats) ? body.stats : [];
}

export async function postCloudStats(payload) {
  if (!cachedUser || !payload || !payload.game_id) return false;
  const { ok } = await apiFetch('/api/stats', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return ok;
}

export async function recordCloudSession(session) {
  if (!cachedUser || !session || !session.game_id) return null;
  const { ok, body } = await apiFetch('/api/sessions', {
    method: 'POST',
    body: JSON.stringify(session),
  });
  return ok ? body : null;
}

export async function fetchCloudSessions(gameId = '', limit = 25) {
  const q = new URLSearchParams({ limit: String(limit) });
  if (gameId) q.set('game', gameId);
  const { ok, body } = await apiFetch(`/api/sessions?${q}`, { method: 'GET' });
  return ok && body && Array.isArray(body.sessions) ? body.sessions : [];
}

export async function fetchCloudProgress(gameId = '') {
  const q = gameId ? `?game=${encodeURIComponent(gameId)}` : '';
  const { ok, body } = await apiFetch(`/api/progress${q}`, { method: 'GET' });
  return ok && body && Array.isArray(body.progress) ? body.progress : [];
}

export async function upsertCloudProgress(items) {
  if (!cachedUser || !Array.isArray(items) || items.length === 0) return false;
  const { ok } = await apiFetch('/api/progress', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
  return ok;
}

export async function sendCloudTelemetry(events) {
  if (!cachedUser || !Array.isArray(events) || events.length === 0) return false;
  const { ok } = await apiFetch('/api/telemetry', {
    method: 'POST',
    body: JSON.stringify({ events }),
  });
  return ok;
}

export async function fetchGamesSummary() {
  const { ok, body } = await apiFetch('/api/games/summary', { method: 'GET' });
  return ok && body && Array.isArray(body.games) ? body.games : [];
}

export async function submitGameScore(gameId, boardKey, score, meta = null) {
  const { ok, body } = await apiFetch('/api/scores', {
    method: 'POST',
    body: JSON.stringify({ game_id: gameId, board_key: boardKey, score, meta }),
  });
  return ok ? body : null;
}

export async function fetchGameScores(gameId, boardKey, { order = 'desc', limit = 25 } = {}) {
  const q = new URLSearchParams({ order, limit: String(limit) });
  const { ok, body } = await apiFetch(`/api/scores/${encodeURIComponent(gameId)}/${encodeURIComponent(boardKey)}?${q}`, {
    method: 'GET',
  });
  return ok && body && Array.isArray(body.entries) ? body.entries : [];
}

// Auto-hook saveKey() via CustomEvent dispatched from storage.js
if (typeof window !== 'undefined') {
  window.addEventListener('burnout:save', (ev) => {
    if (ev && ev.detail && ev.detail.key) {
      queueCloudSave(ev.detail.key, ev.detail.value);
    }
  });
}

// Helper for pages that want to save + sync in one call
export function saveAndSync(key, obj) {
  saveKey(key, obj);
  queueCloudSave(key, obj);
}
