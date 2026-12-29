// Unified Cloud Auth (ch-authd BFF) + Manifest-Diff Save Sync + Re-Authed Reset + Stats API client.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { ALL_PROGRESS_KEYS, loadKey, removeKeys, setProfile } from './storage.js?v=20261229.344';

const MANIFEST_STORAGE_KEY = 'burnout_sync_manifest_v1';
const LAST_USER_ID_KEY = 'burnout_last_cloud_uid_v1';
const PULL_THROTTLE_MS = 60_000;
const PUSH_COOLDOWN_MS = 5_000;

export const RESET_SCOPES = {
  all: ALL_PROGRESS_KEYS,
  burnout: [
    'burnout.v1',
    'burnout_hub_v1',
    'burnout_reg_mastery_v1',
    'burnout_learned_puzzles_v1',
    'burnout_chapters_done_v1',
    'burnout.lib.v1',
    'burnout_skills_seen_v1',
    'burnout.coach.pknow.v1',
    'burnout.coach.log.v1',
    'burnout_c_bridge_v1',
  ],
  refresh: [
    'burnout_refresh_v2',
    'burnout_memtree_v3',
    'burnout_memtree_v2',
    'burnout_rf_scripts_v1',
    'burnout_adv_lab_v1',
  ],
  bits_crush: [
    'burnout_bits_crush_v1',
    'burnout_bits_blitz_v1',
    'burnout_chains_v1',
    'burnout_bubble_crush_v1',
    'burnout_bit_puzzle_v1',
    'burnout_bridge_v1',
    'burnout_stress_relief_v1',
  ],
};

let cachedUser = null;
let lifecycleInstalled = false;
let pullInFlight = false;
let initialPullDone = false;
let pushInFlight = false;
let syncChannel = null;
let sessionSuperseded = null;
const DEVICE_ID_KEY = 'burnout_device_id_v1';

export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (id && /^[a-zA-Z0-9_-]{8,64}$/.test(id)) return id;
    const rand = (typeof crypto !== 'undefined' && crypto.getRandomValues)
      ? Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
      : (Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
    id = 'dev_' + rand;
    localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return 'dev_ephemeral';
  }
}

export function getDeviceLabel() {
  try {
    const ua = navigator.userAgent || '';
    const browser = /Firefox/i.test(ua) ? 'Firefox'
      : (/Edg/i.test(ua) ? 'Edge'
      : (/Chrome|CriOS/i.test(ua) ? 'Chrome'
      : (/Safari/i.test(ua) ? 'Safari' : 'Browser')));
    const os = /Android/i.test(ua) ? 'Android'
      : (/iPhone|iPad|iPod/i.test(ua) ? 'iOS'
      : (/Linux/i.test(ua) ? 'Linux'
      : (/Mac OS/i.test(ua) ? 'macOS'
      : (/Windows/i.test(ua) ? 'Windows' : ''))));
    return os ? `${browser} ${os}` : browser;
  } catch {
    return 'Browser';
  }
}

export function getSessionSuperseded() {
  return sessionSuperseded;
}

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function localFingerprint(raw) {
  return `${raw.length}:${fnv1a32(raw)}`;
}

function readManifest() {
  try {
    const raw = localStorage.getItem(MANIFEST_STORAGE_KEY);
    if (raw) {
      const m = JSON.parse(raw);
      if (m && typeof m === 'object' && m.keys && typeof m.keys === 'object') {
        return m;
      }
    }
  } catch {}
  return { userId: 0, etag: '', lastPullAt: 0, lastPushAt: 0, keys: {} };
}

function writeManifest(m) {
  try {
    localStorage.setItem(MANIFEST_STORAGE_KEY, JSON.stringify(m));
  } catch {}
}

function clearManifest() {
  try {
    localStorage.removeItem(MANIFEST_STORAGE_KEY);
  } catch {}
}

function wipeLocalProgressForSwitch() {
  for (const key of ALL_PROGRESS_KEYS) {
    try { localStorage.removeItem(key); } catch {}
  }
  removeKeys(ALL_PROGRESS_KEYS).catch(() => {});
}

function ensureManifestForUser(userId) {
  const m = readManifest();
  let prevUid = m.userId || 0;
  try {
    const storedUid = Number(localStorage.getItem(LAST_USER_ID_KEY) || 0);
    if (storedUid > 0) prevUid = storedUid;
  } catch {}
  if (prevUid > 0 && prevUid !== userId) {
    // Switching accounts on the same browser: clear previous user's local saves
    // before pulling the new user's cloud saves so progress never bleeds across accounts.
    wipeLocalProgressForSwitch();
  }
  try { localStorage.setItem(LAST_USER_ID_KEY, String(userId)); } catch {}
  if (m.userId !== userId) {
    const fresh = { userId, etag: '', lastPullAt: 0, lastPushAt: 0, keys: {} };
    writeManifest(fresh);
    return fresh;
  }
  return m;
}

function broadcastSync(msg) {
  try {
    if (!syncChannel && typeof BroadcastChannel !== 'undefined') {
      syncChannel = new BroadcastChannel('burnout_sync');
    }
    if (syncChannel) syncChannel.postMessage(msg);
  } catch {}
}

async function apiFetch(path, opts = {}) {
  const { headers: optHeaders, ...restOpts } = opts || {};
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': getDeviceId(),
      'X-Device-Label': getDeviceLabel(),
      ...(optHeaders || {}),
    },
    ...restOpts,
  });
  if (res.status === 304) {
    return { ok: true, status: 304, body: null, etag: res.headers.get('ETag') || '' };
  }
  let body = null;
  try { body = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, body, etag: res.headers.get('ETag') || '' };
}

export function getCloudUser() {
  return cachedUser;
}

export async function authMe() {
  const { ok, body } = await apiFetch('/api/auth/me', { method: 'GET' });
  if (ok && body && body.authenticated && body.user) {
    cachedUser = body.user;
    ensureManifestForUser(cachedUser.id);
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
    ensureManifestForUser(cachedUser.id);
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
    ensureManifestForUser(cachedUser.id);
    setProfile(body.user.username);
    await pullCloudSaves();
  }
  return cachedUser;
}

export async function authLogout() {
  await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
  cachedUser = null;
  clearManifest();
  try { localStorage.removeItem(LAST_USER_ID_KEY); } catch {}
  await removeKeys(ALL_PROGRESS_KEYS);
  broadcastSync({ type: 'reset', keys: ALL_PROGRESS_KEYS });
}

// Compute only keys whose localStorage value changed since last confirmed sync.
function collectDirtySaves(manifest) {
  const dirty = [];
  const fingerprints = {};
  for (const key of ALL_PROGRESS_KEYS) {
    let raw = null;
    try { raw = localStorage.getItem(key); } catch {}
    if (!raw) continue;
    const fp = localFingerprint(raw);
    const prev = manifest.keys[key];
    if (prev && prev.fp === fp) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed !== null && parsed !== undefined) {
        dirty.push({ key, payload: parsed });
        fingerprints[key] = fp;
      }
    } catch {}
  }
  return { dirty, fingerprints };
}

// Push ONLY keys that actually changed since last sync. Zero API calls if nothing changed.
export async function syncPushDiff({ force = false, keepalive = false } = {}) {
  if (!cachedUser || pushInFlight || sessionSuperseded) return { pushed: 0, skipped: true, superseded: Boolean(sessionSuperseded) };
  if (!initialPullDone && !force) return { pushed: 0, skipped: true };
  const manifest = ensureManifestForUser(cachedUser.id);
  const now = Date.now();
  if (!force && !keepalive && now - (manifest.lastPushAt || 0) < PUSH_COOLDOWN_MS) {
    return { pushed: 0, skipped: true };
  }
  const { dirty, fingerprints } = collectDirtySaves(manifest);
  if (dirty.length === 0) {
    return { pushed: 0, skipped: false };
  }

  pushInFlight = true;
  try {
    const { ok, status, body } = await apiFetch('/api/sync/push', {
      method: 'POST',
      keepalive: Boolean(keepalive),
      body: JSON.stringify({ saves: dirty }),
    });
    if (status === 409 && body && body.code === 'SESSION_SUPERSEDED') {
      sessionSuperseded = body.active_session || { device_label: 'Another device', last_seen_at: Date.now() };
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('burnout:session-superseded', { detail: { active: sessionSuperseded } }));
      }
      return { pushed: 0, ok: false, superseded: true, active: sessionSuperseded };
    }
    if (!ok) return { pushed: 0, ok: false };

    const revs = (body && body.revs) || {};
    for (const item of dirty) {
      manifest.keys[item.key] = {
        ...(manifest.keys[item.key] || {}),
        fp: fingerprints[item.key],
        rev: revs[item.key] || (manifest.keys[item.key]?.rev || 1),
      };
    }
    manifest.etag = ''; // Server state advanced; refresh ETag on next pull
    manifest.lastPushAt = Date.now();
    writeManifest(manifest);
    broadcastSync({ type: 'pushed', userId: cachedUser.id, keys: dirty.map((d) => d.key) });
    return { pushed: dirty.length, ok: true };
  } catch {
    return { pushed: 0, ok: false };
  } finally {
    pushInFlight = false;
  }
}

// Lightweight manifest check (ETag / 304) that only pulls keys changed on the server.
export async function syncPullDiff({ force = false } = {}) {
  if (!cachedUser || pullInFlight) return { pulled: 0, skipped: true };
  const manifest = ensureManifestForUser(cachedUser.id);
  const now = Date.now();
  if (!force && now - (manifest.lastPullAt || 0) < PULL_THROTTLE_MS) {
    return { pulled: 0, skipped: true };
  }

  pullInFlight = true;
  try {
    const headers = {};
    if (!force && manifest.etag) {
      headers['If-None-Match'] = manifest.etag;
    }
    const res = await apiFetch('/api/sync/manifest', { method: 'GET', headers });
    if (res.status === 304) {
      manifest.lastPullAt = Date.now();
      writeManifest(manifest);
      return { pulled: 0, notModified: true };
    }
    if (!res.ok || !res.body || !Array.isArray(res.body.manifest)) {
      return { pulled: 0, ok: false };
    }

    const keysToPull = [];
    const serverMetaByKey = {};
    for (const entry of res.body.manifest) {
      if (!entry || !entry.key) continue;
      serverMetaByKey[entry.key] = entry;
      const prev = manifest.keys[entry.key];
      let localRaw = null;
      try { localRaw = localStorage.getItem(entry.key); } catch {}
      const localFp = localRaw ? localFingerprint(localRaw) : '';

      const serverAdvanced = !prev || (entry.rev || 0) > (prev.rev || 0);
      // Only skip pull if server has NOT advanced beyond our last synced rev and local has uncommitted edits
      if (!serverAdvanced && prev && localFp && prev.fp && localFp !== prev.fp && !force) {
        continue;
      }
      const sameServer = prev && prev.rev === entry.rev && prev.hash === entry.hash && Boolean(localRaw);
      if (!sameServer) {
        keysToPull.push(entry.key);
      }
    }

    let applied = 0;
    const appliedKeys = [];
    let needsMergePush = false;
    if (keysToPull.length > 0) {
      const q = encodeURIComponent(keysToPull.join(','));
      const pullRes = await apiFetch(`/api/sync/pull?keys=${q}`, { method: 'GET' });
      if (pullRes.ok && pullRes.body && Array.isArray(pullRes.body.saves)) {
        for (const item of pullRes.body.saves) {
          if (!item || !item.key || item.payload == null) continue;
          try {
            let localObj = null;
            try {
              const lr = localStorage.getItem(item.key);
              if (lr) localObj = JSON.parse(lr);
            } catch {}
            const merged = mergeCloudPayload(item.key, localObj, item.payload);
            const raw = JSON.stringify(merged);
            const remoteRaw = JSON.stringify(item.payload);
            localStorage.setItem(item.key, raw);
            const meta = serverMetaByKey[item.key] || {};
            manifest.keys[item.key] = {
              fp: localFingerprint(remoteRaw),
              rev: item.rev || meta.rev || 1,
              hash: meta.hash || '',
            };
            if (raw !== remoteRaw) needsMergePush = true;
            applied++;
            appliedKeys.push(item.key);
          } catch {}
        }
      }
    }

    manifest.etag = res.etag || res.body.etag || '';
    manifest.lastPullAt = Date.now();
    writeManifest(manifest);
    if (applied > 0) {
      broadcastSync({ type: 'pulled', userId: cachedUser.id, count: applied, keys: appliedKeys });
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('burnout:cloud-pulled', { detail: { keys: appliedKeys } }));
      }
      if (needsMergePush) {
        queueCloudSave();
      }
    }
    return { pulled: applied, ok: true };
  } catch {
    return { pulled: 0, ok: false };
  } finally {
    pullInFlight = false;
    initialPullDone = true;
  }
}

// Explicit full pull (used on login and Account page "Pull Saves" button).
export async function pullCloudSaves() {
  if (!cachedUser) return 0;
  const res = await syncPullDiff({ force: true });
  return res.pulled || 0;
}

// Explicit full push (used on register and Account page "Push Saves" button).
export async function pushAllLocalSaves() {
  if (!cachedUser) return false;
  const manifest = ensureManifestForUser(cachedUser.id);
  const saves = [];
  const fingerprints = {};
  for (const key of ALL_PROGRESS_KEYS) {
    const val = loadKey(key);
    if (val !== null) {
      const raw = JSON.stringify(val);
      saves.push({ key, payload: val });
      fingerprints[key] = localFingerprint(raw);
    }
  }
  if (saves.length === 0) return true;
  const { ok, body } = await apiFetch('/api/sync/push', {
    method: 'POST',
    body: JSON.stringify({ saves }),
  });
  if (ok) {
    const revs = (body && body.revs) || {};
    for (const s of saves) {
      manifest.keys[s.key] = {
        ...(manifest.keys[s.key] || {}),
        fp: fingerprints[s.key],
        rev: revs[s.key] || 1,
      };
    }
    manifest.etag = '';
    manifest.lastPushAt = Date.now();
    writeManifest(manifest);
  }
  return ok;
}

// Protected reset: requires password re-auth via ch-authd on DELETE /api/sync before wiping local cache.
export async function resetCloudAndLocalSaves(password, { scope = 'all', keys = null, includeStats = false } = {}) {
  const isAll = !keys && scope === 'all';
  const targetKeys = Array.isArray(keys) && keys.length > 0
    ? keys
    : (RESET_SCOPES[scope] || ALL_PROGRESS_KEYS);

  let serverDeleted = 0;
  if (cachedUser) {
    if (!password) {
      throw new Error('Enter your password to confirm resetting cloud progress.');
    }
    const { ok, status, body } = await apiFetch('/api/sync', {
      method: 'DELETE',
      body: JSON.stringify({
        password,
        all: isAll,
        keys: isAll ? [] : targetKeys,
        include_stats: Boolean(includeStats),
      }),
    });
    if (!ok) {
      throw new Error((body && (body.error || body.message)) || `Reset failed (${status})`);
    }
    serverDeleted = (body && body.deleted) || 0;
  }

  // Only wipe localStorage + IndexedDB + manifest AFTER server confirms 200 OK
  await removeKeys(targetKeys);
  const manifest = readManifest();
  for (const k of targetKeys) {
    delete manifest.keys[k];
  }
  manifest.etag = '';
  manifest.lastPullAt = 0;
  writeManifest(manifest);
  broadcastSync({ type: 'reset', keys: targetKeys });
  return { ok: true, serverDeleted, localKeysCleared: targetKeys.length };
}

// Install lifecycle hooks once per page: zero polling, diff-only push on background/pagehide, throttled manifest pull on focus.
export function initSyncLifecycle() {
  if (lifecycleInstalled || typeof window === 'undefined') return;
  lifecycleInstalled = true;

  document.addEventListener('visibilitychange', () => {
    if (!cachedUser) return;
    if (document.visibilityState === 'hidden') {
      syncPushDiff({ keepalive: true });
    } else if (document.visibilityState === 'visible') {
      syncPullDiff();
    }
  });

  window.addEventListener('pagehide', () => {
    if (!cachedUser) return;
    syncPushDiff({ keepalive: true });
  });

  window.addEventListener('focus', () => {
    if (!cachedUser) return;
    syncPullDiff();
  });

  window.addEventListener('pageshow', (ev) => {
    if (!cachedUser) return;
    if (ev.persisted) syncPullDiff();
  });

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      syncChannel = new BroadcastChannel('burnout_sync');
      syncChannel.addEventListener('message', (ev) => {
        if (!ev || !ev.data) return;
        if (ev.data.type === 'reset') {
          const m = readManifest();
          for (const k of (ev.data.keys || [])) delete m.keys[k];
          m.etag = '';
          writeManifest(m);
        }
      });
    } catch {}
  }
}

function popcnt32(x) {
  let v = x >>> 0, c = 0;
  while (v) { v &= (v - 1); c++; }
  return c;
}

// Monotonic merge so an older open browser tab never clobbers newer repaired stages.
function mergeCloudPayload(key, localObj, remoteObj) {
  if (!localObj || typeof localObj !== 'object' || !remoteObj || typeof remoteObj !== 'object') {
    return remoteObj;
  }
  if (key === 'burnout_memtree_v3') {
    const lv = localObj.schemaVersion | 0;
    const rv = remoteObj.schemaVersion | 0;
    if (lv >= 4 && rv < 4) return localObj;
    if (rv >= 4 && lv < 4) return remoteObj;
    const lRep = (localObj.repairedMask >>> 0) || 0;
    const rRep = (remoteObj.repairedMask >>> 0) || 0;
    const repairedMask = (lRep | rRep) >>> 0;
    const poweredMask = ((localObj.poweredMask >>> 0) | (remoteObj.poweredMask >>> 0) | repairedMask | 1) >>> 0;
    const lessonDoneMask = ((localObj.lessonDoneMask >>> 0) | (remoteObj.lessonDoneMask >>> 0) | 1) >>> 0;
    const quizPassedMask = ((localObj.quizPassedMask >>> 0) | (remoteObj.quizPassedMask >>> 0) | 1) >>> 0;
    const lUpg = Array.isArray(localObj.upgrades) ? localObj.upgrades : [];
    const rUpg = Array.isArray(remoteObj.upgrades) ? remoteObj.upgrades : [];
    const upgLen = Math.max(lUpg.length, rUpg.length);
    const upgrades = [];
    for (let i = 0; i < upgLen; i++) upgrades.push(Math.max(lUpg[i] | 0, rUpg[i] | 0));
    const lQ = Array.isArray(localObj.quizSteps) ? localObj.quizSteps : [];
    const rQ = Array.isArray(remoteObj.quizSteps) ? remoteObj.quizSteps : [];
    const qLen = Math.max(lQ.length, rQ.length);
    const quizSteps = [];
    for (let i = 0; i < qLen; i++) quizSteps.push(Math.max(lQ[i] | 0, rQ[i] | 0));
    const preferLocal = popcnt32(lRep) > popcnt32(rRep);
    return {
      ...remoteObj,
      schemaVersion: Math.max(lv, rv),
      repairedMask,
      poweredMask,
      lessonDoneMask,
      quizPassedMask,
      recoveredBytes: Math.max(localObj.recoveredBytes >>> 0, remoteObj.recoveredBytes >>> 0),
      selectedRegion: preferLocal ? (localObj.selectedRegion >>> 0) : (remoteObj.selectedRegion >>> 0),
      upgrades,
      quizSteps,
    };
  }
  if (key === 'burnout_refresh_v2') {
    const isStarterProg = (o) => {
      if (!o || typeof o !== 'object') return true;
      const blocks = Array.isArray(o.blocks) ? o.blocks : [];
      if (blocks.some((b) => b && b.kind === 'macro')) return false;
      const prog = Array.isArray(o.prog) ? o.prog : [];
      if (prog.length === 0) return true;
      // Default 3-line starter: li t0, EAST / sw x0, REPAIR(gp) / sw t0, MOVE(gp)
      if (prog.length <= 3) {
        const isDefault = prog.every((ins) => Array.isArray(ins) && (ins[0] === 0 || ins[0] === 5));
        if (isDefault) return true;
      }
      return false;
    };
    const lStarter = isStarterProg(localObj);
    const rStarter = isStarterProg(remoteObj);
    const lTs = typeof localObj.savedAt === 'number' ? localObj.savedAt : 0;
    const rTs = typeof remoteObj.savedAt === 'number' ? remoteObj.savedAt : 0;
    const lLen = Array.isArray(localObj.prog) ? localObj.prog.length : 0;
    const rLen = Array.isArray(remoteObj.prog) ? remoteObj.prog.length : 0;

    // Never let a stale 3-line starter program overwrite a real custom program
    let keepLocalCode = false;
    if (!lStarter && rStarter) {
      keepLocalCode = true;
    } else if (lStarter && !rStarter) {
      keepLocalCode = false;
    } else if (lTs && rTs) {
      keepLocalCode = lTs > rTs;
    } else if (lLen !== rLen) {
      keepLocalCode = lLen > rLen;
    }

    const preferLocalWords = (lTs && rTs) ? (lTs > rTs) : keepLocalCode;
    return {
      ...remoteObj,
      words: preferLocalWords && Array.isArray(localObj.words) ? localObj.words : remoteObj.words,
      prog: keepLocalCode ? localObj.prog : remoteObj.prog,
      blocks: keepLocalCode ? localObj.blocks : remoteObj.blocks,
      paused: keepLocalCode ? localObj.paused : remoteObj.paused,
      savedAt: Math.max(lTs, rTs, Date.now()),
    };
  }
  if (key === 'burnout_learned_puzzles_v1' && Array.isArray(localObj) && Array.isArray(remoteObj)) {
    return Array.from(new Set([...remoteObj, ...localObj]));
  }
  if (key === 'burnout.v1') {
    const lStars = Array.isArray(localObj.stars) ? localObj.stars : [];
    const rStars = Array.isArray(remoteObj.stars) ? remoteObj.stars : [];
    const starLen = Math.max(lStars.length, rStars.length);
    const stars = [];
    let lSolved = 0, rSolved = 0;
    for (let i = 0; i < starLen; i++) {
      const lv = (lStars[i] | 0) & 15;
      const rv = (rStars[i] | 0) & 15;
      if (lv & 1) lSolved++;
      if (rv & 1) rSolved++;
      stars.push(lv | rv);
    }
    const lMast = Array.isArray(localObj.mastery) ? localObj.mastery : [];
    const rMast = Array.isArray(remoteObj.mastery) ? remoteObj.mastery : [];
    const mastLen = Math.max(lMast.length, rMast.length);
    const mastery = [];
    for (let i = 0; i < mastLen; i++) {
      const lm = typeof lMast[i] === 'number' ? lMast[i] : 0;
      const rm = typeof rMast[i] === 'number' ? rMast[i] : 0;
      mastery.push(Math.max(lm, rm));
    }
    const lTs = typeof localObj.savedAt === 'number' ? localObj.savedAt : 0;
    const rTs = typeof remoteObj.savedAt === 'number' ? remoteObj.savedAt : 0;
    const preferLocal = (lTs && rTs) ? (lTs >= rTs) : (lSolved >= rSolved);
    const lGc = (localObj.gateCircuits && typeof localObj.gateCircuits === 'object') ? localObj.gateCircuits : {};
    const rGc = (remoteObj.gateCircuits && typeof remoteObj.gateCircuits === 'object') ? remoteObj.gateCircuits : {};
    const gateCircuits = preferLocal ? { ...rGc, ...lGc } : { ...lGc, ...rGc };
    for (const k of Object.keys(rGc)) {
      if (!gateCircuits[k] || !Array.isArray(gateCircuits[k].gates) || gateCircuits[k].gates.length === 0) {
        if (rGc[k] && Array.isArray(rGc[k].gates) && rGc[k].gates.length > 0) gateCircuits[k] = rGc[k];
      }
    }
    for (const k of Object.keys(lGc)) {
      if (!gateCircuits[k] || !Array.isArray(gateCircuits[k].gates) || gateCircuits[k].gates.length === 0) {
        if (lGc[k] && Array.isArray(lGc[k].gates) && lGc[k].gates.length > 0) gateCircuits[k] = lGc[k];
      }
    }
    const lBits = (localObj.bits && typeof localObj.bits === 'object') ? localObj.bits : {};
    const rBits = (remoteObj.bits && typeof remoteObj.bits === 'object') ? remoteObj.bits : {};
    const lBub = (localObj.bubbles && typeof localObj.bubbles === 'object') ? localObj.bubbles : {};
    const rBub = (remoteObj.bubbles && typeof remoteObj.bubbles === 'object') ? remoteObj.bubbles : {};
    const lGrid = (localObj.grid && typeof localObj.grid === 'object') ? localObj.grid : {};
    const rGrid = (remoteObj.grid && typeof remoteObj.grid === 'object') ? remoteObj.grid : {};
    const lGStars = Array.isArray(lGrid.stars) ? lGrid.stars : [];
    const rGStars = Array.isArray(rGrid.stars) ? rGrid.stars : [];
    const gStarsLen = Math.max(lGStars.length, rGStars.length);
    const gStars = [];
    for (let i = 0; i < gStarsLen; i++) gStars.push(Math.max(lGStars[i] | 0, rGStars[i] | 0));
    const base = preferLocal ? localObj : remoteObj;
    const other = preferLocal ? remoteObj : localObj;
    return {
      ...other,
      ...base,
      stars,
      mastery,
      gateCircuits,
      pickedCh1: Boolean(localObj.pickedCh1 || remoteObj.pickedCh1),
      progs: { ...(other.progs || {}), ...(base.progs || {}) },
      bits: {
        ...rBits,
        ...lBits,
        best: [0, 1].map((m) => Math.max(
          Array.isArray(lBits.best) ? (lBits.best[m] | 0) : 0,
          Array.isArray(rBits.best) ? (rBits.best[m] | 0) : 0,
        )),
        calmPops: Math.max(lBits.calmPops | 0, rBits.calmPops | 0),
        unlocked: Boolean(lBits.unlocked || rBits.unlocked),
        timedOpen: Boolean(lBits.timedOpen || rBits.timedOpen),
      },
      bubbles: {
        ...rBub,
        ...lBub,
        level: Math.max(lBub.level | 0, rBub.level | 0),
        clears: Math.max(lBub.clears | 0, rBub.clears | 0),
        lv: [0, 1, 2, 3, 4, 5].map((i) => Math.max(
          Array.isArray(lBub.lv) ? (lBub.lv[i] | 0) : 0,
          Array.isArray(rBub.lv) ? (rBub.lv[i] | 0) : 0,
        )),
        timedOpen: Boolean(lBub.timedOpen || rBub.timedOpen),
      },
      grid: {
        ...rGrid,
        ...lGrid,
        level: Math.max(lGrid.level | 0, rGrid.level | 0),
        clears: Math.max(lGrid.clears | 0, rGrid.clears | 0),
        stars: gStars,
      },
      savedAt: Math.max(lTs, rTs, Date.now()),
    };
  }
  if (key === 'burnout.lib.v1') {
    const lEntries = Array.isArray(localObj.entries) ? localObj.entries : [];
    const rEntries = Array.isArray(remoteObj.entries) ? remoteObj.entries : [];
    const byName = new Map();
    for (const e of lEntries) {
      if (e && e.name) byName.set(String(e.name), e);
    }
    for (const e of rEntries) {
      if (e && e.name) byName.set(String(e.name), e);
    }
    const lTests = (localObj.tests && typeof localObj.tests === 'object') ? localObj.tests : {};
    const rTests = (remoteObj.tests && typeof remoteObj.tests === 'object') ? remoteObj.tests : {};
    return {
      ...remoteObj,
      version: Math.max(localObj.version || 1, remoteObj.version || 1),
      entries: Array.from(byName.values()),
      tests: { ...lTests, ...rTests },
    };
  }
  return remoteObj;
}

let queuedPushTimer = 0;
export function queueCloudSave() {
  if (!cachedUser || !initialPullDone || typeof setTimeout === 'undefined') return;
  if (queuedPushTimer) clearTimeout(queuedPushTimer);
  queuedPushTimer = setTimeout(() => {
    queuedPushTimer = 0;
    syncPushDiff({ force: true });
  }, 2500);
}

export function saveAndSync(key, obj) {
  try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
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

// --- Active Play Session Lease & MySQL Code History Snapshots ---

export async function claimActiveSession({ pullAfter = true } = {}) {
  if (!cachedUser) return { ok: false };
  const { ok, body } = await apiFetch('/api/session/claim', {
    method: 'POST',
    body: JSON.stringify({ device_id: getDeviceId(), device_label: getDeviceLabel() }),
  });
  if (ok) {
    sessionSuperseded = null;
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('burnout:session-claimed', { detail: { active: body && body.active_session } }));
    }
    if (pullAfter) {
      await syncPullDiff({ force: true });
    }
  }
  return { ok, active: body && body.active_session };
}

export async function listCodeHistory(gameId = 'refresh') {
  if (!cachedUser) return null;
  const q = encodeURIComponent(gameId || 'refresh');
  const { ok, body } = await apiFetch(`/api/code/history?game=${q}`, { method: 'GET' });
  return ok && body && Array.isArray(body.snapshots) ? body.snapshots : null;
}

export async function saveCodeSnapshot(snap) {
  if (!cachedUser || !snap) return null;
  const { ok, body } = await apiFetch('/api/code/history', {
    method: 'POST',
    body: JSON.stringify({
      game_id: snap.game_id || 'refresh',
      label: snap.label || '',
      line_count: snap.line_count | 0,
      preview: snap.preview || '',
      prog: snap.prog || [],
      blocks: snap.blocks || [],
      device_label: getDeviceLabel(),
      pinned: Boolean(snap.pinned),
    }),
  });
  return ok && body && body.snapshot ? body.snapshot : null;
}

export async function updateCodeSnapshot(id, patch) {
  if (!cachedUser || !id) return false;
  const { ok } = await apiFetch(`/api/code/history/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: JSON.stringify(patch || {}),
  });
  return ok;
}

export async function deleteCodeSnapshot(id) {
  if (!cachedUser || !id) return false;
  const { ok } = await apiFetch(`/api/code/history/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  return ok;
}
