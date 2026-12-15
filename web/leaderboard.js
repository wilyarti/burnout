// BURNOUT: Opt-in Leaderboard + Deterministic Replay Encoder (Issue #58).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, textContent only, offline-safe, tolerates malformed JSON.

const CACHE_KEY = 'burnout_leaderboard_cache_v1';
const NAME_KEY  = 'burnout_lb_name_v1';
const NAME_RE   = /^[A-Za-z0-9 _-]{3,16}$/;
const CHUNK_LEN = 180;

let memCache = null;

/** Detect automated/test/local traffic (Radio Map RM_TEST pattern). */
export function isTestTraffic() {
  try {
    if (typeof window === 'undefined') return true;
    if (window.RM_TEST) return true;
    if (typeof navigator !== 'undefined') {
      if (navigator.webdriver) return true;
      if (/HeadlessChrome|Playwright|Puppeteer/i.test(navigator.userAgent || '')) return true;
    }
    const host = (window.location && window.location.hostname) || '';
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return true;
    const qs = (window.location && window.location.search) || '';
    if (/[?&]test=1(?:&|$)/.test(qs)) return true;
  } catch {
    return true;
  }
  return false;
}

/** Normalize & validate a public leaderboard name (3-16 chars, [A-Za-z0-9 _-]). */
export function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return NAME_RE.test(trimmed) ? trimmed : '';
}

export function getSavedName() {
  try { return sanitizeName(localStorage.getItem(NAME_KEY) || ''); } catch { return ''; }
}

export function saveName(name) {
  const clean = sanitizeName(name);
  if (!clean) return '';
  try { localStorage.setItem(NAME_KEY, clean); } catch {}
  return clean;
}

/** Fault-tolerant parser: survives null, empty, truncated, or malformed JSON. */
export function parseLeaderboard(raw) {
  const empty = { generated: '', since: '', levels: {}, windows: { '7d': {}, all: {} }, ok: false };
  if (raw == null) return empty;
  let obj = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return empty;
    try { obj = JSON.parse(raw); } catch { return empty; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return empty;

  const cleanList = (arr) => {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const row of arr) {
      if (!row || typeof row !== 'object') continue;
      const name = sanitizeName(String(row.name || ''));
      const cycles = Number(row.cycles);
      const size = Number(row.size);
      if (!name || !Number.isFinite(cycles) || !Number.isFinite(size) || cycles < 0 || size <= 0) continue;
      out.push({ name, cycles: Math.floor(cycles), size: Math.floor(size) });
    }
    return out.slice(0, 20);
  };

  const cleanLevels = (src) => {
    const res = {};
    if (!src || typeof src !== 'object' || Array.isArray(src)) return res;
    for (const [k, v] of Object.entries(src)) {
      if (!v || typeof v !== 'object') continue;
      res[String(k)] = { cycles: cleanList(v.cycles), size: cleanList(v.size) };
    }
    return res;
  };

  const levels = cleanLevels(obj.levels);
  const w7 = cleanLevels(obj.windows && obj.windows['7d']);
  const wall = cleanLevels(obj.windows && obj.windows.all);
  return {
    generated: typeof obj.generated === 'string' ? obj.generated : '',
    since: typeof obj.since === 'string' ? obj.since : '',
    levels: Object.keys(levels).length ? levels : wall,
    windows: { '7d': w7, all: Object.keys(wall).length ? wall : levels },
    ok: true,
  };
}

/** Load cached copy immediately (offline-safe). */
export function loadCachedLeaderboard() {
  if (memCache) return memCache;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = parseLeaderboard(raw);
      if (parsed.ok) { memCache = parsed; return parsed; }
    }
  } catch {}
  return parseLeaderboard(null);
}

/** Fetch leaderboard.json using 10-minute cache bucket, updating cache. */
export async function fetchLeaderboard() {
  const bucket = Math.floor(Date.now() / 600000);
  try {
    const res = await fetch('leaderboard.json?t=' + bucket, { cache: 'no-store' });
    if (!res.ok) return loadCachedLeaderboard();
    const text = await res.text();
    const parsed = parseLeaderboard(text);
    if (parsed.ok) {
      memCache = parsed;
      try { localStorage.setItem(CACHE_KEY, text); } catch {}
      return parsed;
    }
  } catch {}
  return loadCachedLeaderboard();
}

/** Encode a main-game puzzle replay into base64 matching tools/verify_score.c.
 * Layout: 'B', ver=1, kind=0, flags=0, u16 levelId, u16 nwords, u32 words[nwords] (LE). */
export function encodePuzzleReplay(levelId, words) {
  const n = Math.min(32, words ? words.length : 0);
  const bytes = new Uint8Array(8 + n * 4);
  bytes[0] = 0x42; // 'B'
  bytes[1] = 1;    // version 1
  bytes[2] = 0;    // kind 0 = main puzzle
  bytes[3] = 0;
  bytes[4] = levelId & 0xff;
  bytes[5] = (levelId >>> 8) & 0xff;
  bytes[6] = n & 0xff;
  bytes[7] = (n >>> 8) & 0xff;
  for (let i = 0; i < n; i++) {
    const w = (words[i] >>> 0);
    const o = 8 + i * 4;
    bytes[o]     = w & 0xff;
    bytes[o + 1] = (w >>> 8) & 0xff;
    bytes[o + 2] = (w >>> 16) & 0xff;
    bytes[o + 3] = (w >>> 24) & 0xff;
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
}

/** Split replay string into Sentry attribute chunks if > CHUNK_LEN. */
export function buildReplayAttributes(replayB64) {
  if (!replayB64) return {};
  if (replayB64.length <= CHUNK_LEN) return { replay: replayB64 };
  const attrs = {};
  for (let i = 0, p = 0; p < replayB64.length; i++, p += CHUNK_LEN) {
    attrs['replay' + i] = replayB64.slice(p, p + CHUNK_LEN);
  }
  return attrs;
}

/** Opt-in submission via Sentry metric `burnout_score`. Nothing is sent unless called. */
export function submitScore({ level, cycles, size, name, ver, replay }) {
  const cleanName = saveName(name);
  if (!cleanName) return { ok: false, reason: 'Use 3–16 letters, numbers, spaces, _ or -.' };
  const attrs = {
    level: String(level),
    cycles: String(cycles),
    size: String(size),
    name: cleanName,
    ver: String(ver || '20261215.22'),
    ...buildReplayAttributes(replay),
  };
  if (isTestTraffic()) attrs.test = '1';

  const sentry = (typeof window !== 'undefined' && window.Sentry) ? window.Sentry : null;
  if (sentry && sentry.metrics && typeof sentry.metrics.distribution === 'function') {
    try {
      sentry.metrics.distribution('burnout_score', Number(cycles) || 0, { attributes: attrs });
      return { ok: true, configured: true, message: 'Score shared! It will appear after the hourly check.' };
    } catch {
      return { ok: false, configured: true, reason: 'Could not send score right now. Try again later.' };
    }
  }
  return { ok: true, configured: false, message: 'Leaderboard coming soon — name saved locally.' };
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Build a compact 5-bucket histogram with a "you are here" highlight. */
function buildHistogram(title, values, mine) {
  const wrap = el('div', 'lb-hist');
  wrap.appendChild(el('div', 'lb-hist-title', title + ' (you: ' + mine + ')'));
  const all = values.length ? values.concat([mine]) : [mine];
  const lo = Math.min(...all), hi = Math.max(...all);
  const buckets = 5;
  const counts = new Array(buckets).fill(0);
  const span = Math.max(1, hi - lo + 1);
  const bIdx = (v) => Math.min(buckets - 1, Math.floor(((v - lo) * buckets) / span));
  for (const v of values) counts[bIdx(v)]++;
  const myB = bIdx(mine);
  counts[myB] = Math.max(counts[myB], 1);
  const maxC = Math.max(1, ...counts);

  const bars = el('div', 'lb-hist-bars');
  for (let i = 0; i < buckets; i++) {
    const col = el('div', 'lb-hist-col' + (i === myB ? ' mine' : ''));
    const bar = el('div', 'lb-hist-bar');
    const pct = Math.max(12, Math.round((counts[i] / maxC) * 100));
    bar.dataset.pct = String(pct);
    bar.setAttribute('aria-label', (i === myB ? 'You are here: ' : '') + counts[i] + ' scores');
    // Use discrete height classes (CSP-safe: zero inline style)
    const hStep = Math.max(1, Math.min(10, Math.round(pct / 10)));
    bar.classList.add('lb-h-' + hStep);
    const lbl = el('span', 'lb-hist-lbl', i === myB ? '▲' : String(Math.round(lo + (i * span) / buckets)));
    col.appendChild(bar);
    col.appendChild(lbl);
    bars.appendChild(col);
  }
  wrap.appendChild(bars);
  return wrap;
}

/** Render level-complete leaderboard block: histograms, top 5, opt-in Share button. */
export function buildLevelLeaderboardNode({ level, cycles, size, words, ver }) {
  const box = el('div', 'lb-card');
  const data = loadCachedLeaderboard();
  const lvlData = data.levels[String(level)] || { cycles: [], size: [] };
  const hasRows = lvlData.cycles.length > 0 || lvlData.size.length > 0;

  const hists = el('div', 'lb-hists');
  hists.appendChild(buildHistogram('Cycles', lvlData.cycles.map((r) => r.cycles), cycles));
  hists.appendChild(buildHistogram('Size', lvlData.size.map((r) => r.size), size));
  box.appendChild(hists);

  const topWrap = el('div', 'lb-top');
  if (hasRows) {
    topWrap.appendChild(el('div', 'lb-sub', 'Top 5 (fewest cycles)'));
    const ul = el('ol', 'lb-list');
    for (const row of lvlData.cycles.slice(0, 5)) {
      const li = el('li', 'lb-row');
      li.appendChild(el('span', 'lb-name', row.name));
      li.appendChild(el('span', 'lb-val', row.cycles + 'c · ' + row.size + 'i'));
      ul.appendChild(li);
    }
    topWrap.appendChild(ul);
  } else {
    topWrap.appendChild(el('p', 'lb-empty', 'Leaderboard coming soon — be the first to share a verified score.'));
  }
  box.appendChild(topWrap);

  // Opt-in share flow: nothing is sent unless the player taps Share.
  const shareBtn = el('button', 'btn ghost lb-share-btn', 'Share your score');
  const form = el('div', 'lb-form');
  form.hidden = true;
  const note = el('p', 'lb-note', 'This name will be public (3–16 chars, no account needed).');
  const row = el('div', 'lb-input-row');
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'lb-input';
  inp.maxLength = 16;
  inp.placeholder = 'Your name';
  inp.value = getSavedName();
  const sendBtn = el('button', 'btn lb-send-btn', 'Send');
  const status = el('p', 'lb-status', '');
  row.appendChild(inp);
  row.appendChild(sendBtn);
  form.appendChild(note);
  form.appendChild(row);
  form.appendChild(status);

  shareBtn.addEventListener('click', () => {
    form.hidden = !form.hidden;
    if (!form.hidden) inp.focus();
  });

  sendBtn.addEventListener('click', () => {
    const replay = encodePuzzleReplay(level, words);
    const res = submitScore({ level, cycles, size, name: inp.value, ver, replay });
    status.textContent = res.ok ? res.message : res.reason;
    status.className = 'lb-status ' + (res.ok ? 'ok' : 'bad');
    if (res.ok) sendBtn.disabled = true;
  });

  box.appendChild(shareBtn);
  box.appendChild(form);

  // Refresh in background and update Top 5 if new data arrives
  fetchLeaderboard().then((fresh) => {
    const fl = fresh.levels[String(level)];
    if (!fl || (!fl.cycles.length && !fl.size.length)) return;
    while (topWrap.firstChild) topWrap.removeChild(topWrap.firstChild);
    topWrap.appendChild(el('div', 'lb-sub', 'Top 5 (fewest cycles)'));
    const ul = el('ol', 'lb-list');
    for (const r of fl.cycles.slice(0, 5)) {
      const li = el('li', 'lb-row');
      li.appendChild(el('span', 'lb-name', r.name));
      li.appendChild(el('span', 'lb-val', r.cycles + 'c · ' + r.size + 'i'));
      ul.appendChild(li);
    }
    topWrap.appendChild(ul);
  });

  return box;
}

/** Render full leaderboard sheet reachable from the menu. */
export function buildFullLeaderboardNodes(getPuzzleTitle) {
  const wrap = el('div', 'lb-full');
  const bar = el('div', 'lb-tabs');
  const bAll = el('button', 'btn lb-tab on', 'All time');
  const b7d  = el('button', 'btn ghost lb-tab', '7 days');
  bar.appendChild(bAll);
  bar.appendChild(b7d);
  wrap.appendChild(bar);

  const meta = el('p', 'lb-note', 'Scores are verified by re-running each RV32I replay in the C core.');
  wrap.appendChild(meta);

  const grid = el('div', 'lb-grid');
  wrap.appendChild(grid);

  let activeWin = 'all';
  const render = (data) => {
    while (grid.firstChild) grid.removeChild(grid.firstChild);
    const lvls = (data.windows && data.windows[activeWin]) || data.levels || {};
    const keys = Object.keys(lvls).sort((a, b) => Number(a) - Number(b));
    if (!keys.length) {
      grid.appendChild(el('p', 'lb-empty', 'Leaderboard coming soon. Solve any puzzle and tap "Share your score" to opt in.'));
      return;
    }
    for (const k of keys) {
      const entry = lvls[k];
      if (!entry.cycles.length && !entry.size.length) continue;
      const card = el('div', 'lb-lvl-card');
      const title = typeof getPuzzleTitle === 'function' ? getPuzzleTitle(Number(k)) : ('Level ' + k);
      card.appendChild(el('h4', 'lb-lvl-title', title));
      const cols = el('div', 'lb-lvl-cols');

      const makeCol = (label, list) => {
        const c = el('div', 'lb-lvl-col');
        c.appendChild(el('div', 'lb-sub', label));
        const ol = el('ol', 'lb-list');
        for (const r of list.slice(0, 5)) {
          const li = el('li', 'lb-row');
          li.appendChild(el('span', 'lb-name', r.name));
          li.appendChild(el('span', 'lb-val', r.cycles + 'c / ' + r.size + 'i'));
          ol.appendChild(li);
        }
        c.appendChild(ol);
        return c;
      };
      cols.appendChild(makeCol('Fewest cycles', entry.cycles));
      cols.appendChild(makeCol('Smallest size', entry.size));
      card.appendChild(cols);
      grid.appendChild(card);
    }
  };

  bAll.addEventListener('click', () => { activeWin = 'all'; bAll.classList.remove('ghost'); b7d.classList.add('ghost'); render(loadCachedLeaderboard()); });
  b7d.addEventListener('click', () => { activeWin = '7d'; b7d.classList.remove('ghost'); bAll.classList.add('ghost'); render(loadCachedLeaderboard()); });

  render(loadCachedLeaderboard());
  fetchLeaderboard().then(render);
  return [wrap];
}
