// BURNOUT: Persistent browser storage (IndexedDB + localStorage + StorageManager) & JSON Backup/Restore.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

const DB_NAME = 'burnout_persist_v1';
const STORE_NAME = 'kv';
const BACKUP_KEYS = [
  'burnout.v1',
  'burnout_refresh_v2',
  'burnout_memtree_v3',
  'burnout_profile_v1',
  'burnout_hub_v1',
  'burnout_reg_mastery_v1',
  'burnout_bit_puzzle_v1',
  'burnout_bayes_v1',
  'burnout_completions_v1',
  'burnout_skill_unlocks_v1',
  'burnout_adv_lab_v1',
  'burnout_c_bridge_v1',
  'burnout_bit_factory_bpn_v1',
];

let dbPromise = null;
let persistedFlag = false;

function openDb() {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGet(key) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(key, val) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbDelete(key) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export const ALL_PROGRESS_KEYS = [
  'burnout.v1',
  'burnout_refresh_v2',
  'burnout_memtree_v3',
  'burnout_memtree_v2',
  'burnout_rf_scripts_v1',
  'burnout_hub_v1',
  'burnout_reg_mastery_v1',
  'burnout_learned_puzzles_v1',
  'burnout_chapters_done_v1',
  'burnout.lib.v1',
  'burnout_stress_relief_v1',
  'burnout_bits_blitz_v1',
  'burnout_bits_crush_v1',
  'burnout_chains_v1',
  'burnout_bubble_crush_v1',
  'burnout_bit_puzzle_v1',
  'burnout_bridge_v1',
  'burnout_skills_seen_v1',
  'burnout.coach.pknow.v1',
  'burnout.coach.log.v1',
  'burnout_telemetry_v1',
  'burnout_leaderboard_cache_v1',
  'burnout_bayes_v1',
  'burnout_completions_v1',
  'burnout_skill_unlocks_v1',
  'burnout_adv_lab_v1',
  'burnout_c_bridge_v1',
  'burnout_bit_factory_bpn_v1',
];

export async function removeKeys(keys) {
  for (const key of keys) {
    try { localStorage.removeItem(key); } catch {}
    try { await idbDelete(key); } catch {}
  }
}

export async function resetAllBurnoutProgress() {
  await removeKeys(ALL_PROGRESS_KEYS);
}

export async function initPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === 'function') {
      persistedFlag = await navigator.storage.persisted();
      if (!persistedFlag && typeof navigator.storage.persist === 'function') {
        persistedFlag = await navigator.storage.persist();
      }
    }
  } catch {
    persistedFlag = false;
  }
  /* Hydrate localStorage from IndexedDB if localStorage was cleared by browser */
  for (const key of BACKUP_KEYS) {
    try {
      const ls = localStorage.getItem(key);
      if (!ls) {
        const idbVal = await idbGet(key);
        if (typeof idbVal === 'string' && idbVal.length > 0) {
          localStorage.setItem(key, idbVal);
        }
      } else {
        await idbSet(key, ls);
      }
    } catch {}
  }
  return persistedFlag;
}

export function isStoragePersisted() {
  return persistedFlag;
}

export function saveKey(key, obj) {
  try {
    const raw = JSON.stringify(obj);
    localStorage.setItem(key, raw);
    idbSet(key, raw);
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('burnout:save', { detail: { key, value: obj } }));
    }
  } catch {}
}

export function loadKey(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function sanitizeUsername(name) {
  return String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 20);
}

export function getProfile() {
  const p = loadKey('burnout_profile_v1');
  return {
    username: sanitizeUsername(p && p.username ? p.username : ''),
  };
}

export function setProfile(username) {
  const clean = sanitizeUsername(username);
  saveKey('burnout_profile_v1', { username: clean });
  return clean;
}

export function buildBackupPayload() {
  const data = {};
  for (const key of BACKUP_KEYS) {
    const v = loadKey(key);
    if (v !== null) data[key] = v;
  }
  return {
    app: 'burnout',
    version: 2,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export function downloadBackupJson() {
  const payload = buildBackupPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const a = document.createElement('a');
  a.href = url;
  a.download = `burnout-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function restoreBackupJsonText(text) {
  const parsed = JSON.parse(text);
  if (!parsed || parsed.app !== 'burnout' || typeof parsed.data !== 'object' || !parsed.data) {
    throw new Error('Invalid BURNOUT backup JSON file.');
  }
  let restored = 0;
  for (const key of BACKUP_KEYS) {
    if (Object.prototype.hasOwnProperty.call(parsed.data, key) && parsed.data[key] && typeof parsed.data[key] === 'object') {
      const raw = JSON.stringify(parsed.data[key]);
      localStorage.setItem(key, raw);
      await idbSet(key, raw);
      restored++;
    }
  }
  if (restored === 0) throw new Error('Backup contained no recognized settings or saves.');
  return restored;
}
