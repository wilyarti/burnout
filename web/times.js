import { recordLevelUnlock, markGameCompleted, getGameCompletion } from './bayes_engine.js?v=20261231.508';
// BURNOUT: TIMES BLITZ — Bayesian Adaptive Times-Table Speed Arcade.
// Strict CSP compliant (zero innerHTML, zero inline style attributes in HTML).
// Syncs Beta + BKT + latency weights with Go server (/api/times/state, /api/times/attempt).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

const LOCAL_KEY = 'burnout_times_blitz_v1';
const LANES = 5;
const FIELD_W = 540;
const FIELD_H = 320;
const DANGER_Y = 284;
const CPU_Y = 310;

const PRIOR_ALPHA = 1.2;
const PRIOR_BETA = 1.8;
const BKT_PRIOR = 0.35;
const BKT_SLIP = 0.06;
const BKT_GUESS = 0.04;
const BKT_TRANSIT = 0.14;
const DECAY_HALF_SEC = 14 * 86400;

const LANE_COLORS = ['#FF33B8', '#18E6FF', '#5EFF5A', '#FFE44D', '#B05CFF'];

function makeGrid(aMin, aMax, bMin, bMax) {
  const out = [];
  for (let a = aMin; a <= aMax; a++) {
    for (let b = bMin; b <= bMax; b++) out.push([a, b]);
  }
  return out;
}

const EXT_CORE = [
  ...makeGrid(13, 16, 2, 12),
  [13, 13], [14, 14], [15, 15], [16, 16],
];

const STAGES = [
  { stage: 1, name: '1–2×',   sub: 'Warmup',       pairs: makeGrid(1, 2, 1, 12) },
  { stage: 2, name: '1–5×',   sub: 'Core',         pairs: makeGrid(1, 5, 1, 12) },
  { stage: 3, name: '5–8×',   sub: 'Gauntlet',     pairs: makeGrid(5, 8, 1, 12) },
  { stage: 4, name: '9–12×',  sub: 'High Tables',  pairs: makeGrid(9, 12, 1, 12) },
  { stage: 5, name: '1–12×',  sub: 'Full 144',     pairs: makeGrid(1, 12, 1, 12) },
  { stage: 6, name: '13–16×', sub: 'Ext Core',     pairs: EXT_CORE },
  { stage: 7, name: '13–20×', sub: 'Overclock',    pairs: makeGrid(13, 20, 2, 20) },
];

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};
const fkey = (a, b) => `${a}x${b}`;

// ---------- Pentatonic Synth Audio Engine ----------
function createAudio() {
  let ctx = null, master = null, noiseBuf = null, enabled = true;
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.20;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.35), ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let x = 0x54321;
      for (let i = 0; i < d.length; i++) {
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        d[i] = ((x >>> 0) / 4294967296) * 2 - 1;
      }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(type, f0, f1, dur, vol, delay = 0) {
    const c = ensure(); if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(30, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, freq, vol) {
    const c = ensure(); if (!c || !noiseBuf) return;
    const t = c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf;
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, freq / 5), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.02);
  }

  return {
    set(v) { enabled = !!v; if (enabled) ensure(); },
    get on() { return enabled; },
    tap(d) { tone('triangle', 420 + (d % 10) * 38, 520 + (d % 10) * 42, 0.045, 0.22); },
    kill(combo, snap) {
      const n = SCALE[Math.min(SCALE.length - 1, Math.max(0, combo - 1))];
      tone('triangle', n, n * (snap ? 1.5 : 1.15), 0.14, 0.36);
      if (snap) tone('sine', n * 1.5, n * 2, 0.16, 0.24, 0.04);
      noise(0.11, 2800, 0.22);
    },
    bossHit() {
      tone('sawtooth', 330, 660, 0.14, 0.32);
      noise(0.12, 1800, 0.3);
    },
    bossKill() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone('triangle', f, f * 1.02, 0.26, 0.34, i * 0.055));
      tone('sine', 160, 42, 0.35, 0.55);
      noise(0.28, 2200, 0.45);
    },
    hyper() {
      [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => tone('sawtooth', f, f * 1.08, 0.18, 0.22, i * 0.04));
    },
    emp() {
      tone('sawtooth', 980, 90, 0.34, 0.42);
      noise(0.30, 3200, 0.42);
    },
    miss() {
      tone('sawtooth', 180, 110, 0.14, 0.30);
    },
    breach() {
      tone('sawtooth', 220, 75, 0.36, 0.45);
      noise(0.28, 900, 0.45);
    },
    unlock() {
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => tone('sine', f, f, 0.28, 0.32, i * 0.07));
    },
  };
}

// ---------- Client-Side Mirror of Server Bayesian Math + Thompson Sampling ----------
function defaultLocalState() {
  return {
    version: 1,
    unlocked_stage: 1,
    best_score: 0,
    best_combo: 0,
    total_attempts: 0,
    total_correct: 0,
    facts: {},
    updated_at: 0,
  };
}

function loadLocalBayes() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
    if (raw && typeof raw === 'object' && raw.facts) return raw;
  } catch {}
  return defaultLocalState();
}

function saveLocalBayes(st) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(st)); } catch {}
}

// Empirical difficulty-weighted prior so Thompson Sampling skips trivial facts (x1, x2, x5, x10, 11x1..9)
// and immediately drills genuinely hard ones (7x8, 6x8, 8x9, 7x9, 12x7..12, extended).
function factPrior(a, b) {
  let lo = a, hi = b;
  if (lo > hi) { const t = lo; lo = hi; hi = t; }
  if (lo === 1 || lo === 10 || hi === 10) return { alpha: 6.5, beta: 0.7, p_know: 0.90 };
  if ((lo === 2 && hi <= 12) || (hi === 11 && lo <= 9) || (lo === 11 && hi <= 9)) return { alpha: 5.2, beta: 0.9, p_know: 0.85 };
  if ((lo === 5 && hi <= 12) || (hi === 5 && lo <= 12) || (a === b && lo <= 5)) return { alpha: 4.2, beta: 1.1, p_know: 0.79 };
  if (hi <= 5) return { alpha: 3.6, beta: 1.2, p_know: 0.75 };
  if ((lo >= 6 && lo <= 9 && hi >= 6 && hi <= 9) || (hi === 12 && lo >= 6)) return { alpha: 0.9, beta: 2.3, p_know: 0.28 };
  if (hi >= 13) return { alpha: 0.9, beta: 2.2, p_know: 0.29 };
  return { alpha: 1.6, beta: 1.6, p_know: 0.50 };
}

function ensureFact(st, a, b) {
  const k = fkey(a, b);
  let f = st.facts[k];
  if (!f) {
    const pr = factPrior(a, b);
    f = { a, b, alpha: pr.alpha, beta: pr.beta, p_know: pr.p_know, rt_ema_ms: 0, fast_ms: 0, attempts: 0, correct: 0, streak: 0, last_ts: 0 };
    st.facts[k] = f;
  }
  return f;
}

function effectiveMastery(f, nowSec, a = 0, b = 0) {
  if (!f || !f.attempts) {
    const pr = f ? { alpha: f.alpha, beta: f.beta } : (a && b ? factPrior(a, b) : { alpha: PRIOR_ALPHA, beta: PRIOR_BETA });
    return pr.alpha / (pr.alpha + pr.beta);
  }
  const betaMean = f.alpha / (f.alpha + f.beta);
  let raw = 0.55 * betaMean + 0.45 * (f.p_know || BKT_PRIOR);
  const slowCap = (f.a > 12 || f.b > 12) ? 4600 : 3200;
  if (f.rt_ema_ms > slowCap) {
    const excess = Math.min(1, (f.rt_ema_ms - slowCap) / 4500);
    raw *= (1 - 0.35 * excess);
  }
  if (f.last_ts > 0 && nowSec > f.last_ts) {
    const age = nowSec - f.last_ts;
    const ret = Math.exp(-Math.LN2 * age / DECAY_HALF_SEC);
    raw = 0.45 + (raw - 0.45) * ret;
  }
  return Math.max(0.02, Math.min(0.99, raw));
}

function applyLocalAttempt(st, a, b, correct, rtMs, emp) {
  if (emp) return;
  const now = Math.floor(Date.now() / 1000);
  const f = ensureFact(st, a, b);
  f.attempts++;
  st.total_attempts = (st.total_attempts || 0) + 1;

  const snapMs = (a > 12 || b > 12) ? 2600 : 1600;
  const normMs = (a > 12 || b > 12) ? 4800 : 3400;
  let dA = 0, dB = 0;

  if (correct) {
    f.correct++;
    f.streak++;
    st.total_correct = (st.total_correct || 0) + 1;
    if (!f.fast_ms || rtMs < f.fast_ms) f.fast_ms = Math.round(rtMs);
    f.rt_ema_ms = f.rt_ema_ms ? (0.70 * f.rt_ema_ms + 0.30 * rtMs) : rtMs;
    if (rtMs <= snapMs) dA = 1.35;
    else if (rtMs <= normMs) dA = 1.00;
    else { dA = 0.35; dB = 0.35; }
    const pL = f.p_know || BKT_PRIOR;
    const num = pL * (1 - BKT_SLIP);
    const den = num + (1 - pL) * BKT_GUESS;
    const post = den > 0 ? num / den : pL;
    f.p_know = post + (1 - post) * (rtMs > normMs ? BKT_TRANSIT * 0.45 : BKT_TRANSIT);
  } else {
    f.streak = 0;
    f.rt_ema_ms = f.rt_ema_ms ? (0.75 * f.rt_ema_ms + 0.25 * rtMs) : rtMs;
    dB = 1.55;
    const pL = f.p_know || BKT_PRIOR;
    const num = pL * BKT_SLIP;
    const den = num + (1 - pL) * (1 - BKT_GUESS);
    const post = den > 0 ? num / den : pL;
    f.p_know = post + (1 - post) * (BKT_TRANSIT * 0.25);
  }

  f.alpha += dA;
  f.beta += dB;
  const s = f.alpha + f.beta;
  if (s > 24) { f.alpha *= 24 / s; f.beta *= 24 / s; }
  f.p_know = Math.max(0.03, Math.min(0.99, f.p_know));
  f.last_ts = now;

  // Commutative twin propagation
  if (a !== b) {
    const tw = ensureFact(st, b, a);
    tw.alpha += dA * 0.35;
    tw.beta += dB * 0.35;
    const ts = tw.alpha + tw.beta;
    if (ts > 24) { tw.alpha *= 24 / ts; tw.beta *= 24 / ts; }
  }
  st.updated_at = now;
  saveLocalBayes(st);
}

// Fast Gamma / Beta sampler for Thompson Sampling
function randNormal() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}
function sampleGamma(shape) {
  if (shape < 1) return sampleGamma(shape + 1) * Math.pow(Math.random(), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (let i = 0; i < 20; i++) {
    let x, v;
    do { x = randNormal(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
  return d;
}
function sampleBeta(a, b) {
  const x = sampleGamma(Math.max(0.2, a));
  const y = sampleGamma(Math.max(0.2, b));
  return x / (x + y);
}

function summarizeStageLocal(st, stageIdx) {
  const sp = STAGES[stageIdx - 1] || STAGES[0];
  const now = Math.floor(Date.now() / 1000);
  let seen = 0, mastered = 0, sum = 0;
  for (const [a, b] of sp.pairs) {
    const f = st.facts[fkey(a, b)];
    const m = effectiveMastery(f, now, a, b);
    sum += m;
    if (f && f.attempts > 0) {
      seen++;
      if (m >= 0.78) mastered++;
    }
  }
  const pct = Math.round((sum / sp.pairs.length) * 100);
  const cleared = pct >= 76 && seen * 100 >= sp.pairs.length * 60;
  return { stage: sp.stage, name: sp.name, sub: sp.sub, fact_count: sp.pairs.length, seen_count: seen, mastered, mastery_pct: pct, cleared };
}

function getWeakSpotsLocal(st, stageIdx, limit = 8) {
  const sp = STAGES[stageIdx - 1] || STAGES[4];
  const now = Math.floor(Date.now() / 1000);
  const list = sp.pairs.map(([a, b]) => {
    const f = st.facts[fkey(a, b)];
    const m = effectiveMastery(f, now, a, b);
    const rt = f ? Math.round(f.rt_ema_ms || 0) : 0;
    const att = f ? (f.attempts || 0) : 0;
    let weak = 1 - m;
    if (att > 0 && m < 0.75) weak += 0.25;
    if (rt > 3400) weak += 0.15;
    return { a, b, answer: a * b, mastery_pct: Math.round(m * 100), rt_ema_ms: rt, attempts: att, weakness: weak };
  });
  list.sort((x, y) => y.weakness - x.weakness || x.mastery_pct - y.mastery_pct);
  return list.slice(0, limit);
}

// ---------- Main App Controller ----------
const audio = createAudio();
let bayes = loadLocalBayes();
let serverAuthed = false;
let pendingQueue = [];
let syncTimer = null;

let activeStage = 1;
let freeSelect = true;
let gameMode = 'blitz'; // 'blitz' | 'rush' | 'sniper'
let lockClosest = false;
let heatmapTab = 12;    // 12 | 20

// Live arcade run state
let running = false;
let paused = false;
let pauseStartedAt = 0;
let rafId = 0;

function setPaused(nextPaused) {
  const np = !!nextPaused;
  if (np === paused) return;
  if (np) {
    paused = true;
    pauseStartedAt = performance.now();
  } else {
    paused = false;
    const now = performance.now();
    if (pauseStartedAt > 0) {
      const pausedDur = Math.max(0, now - pauseStartedAt);
      runStartMs += pausedDur;
      for (const pk of packets) pk.spawnMs += pausedDur;
      pauseStartedAt = 0;
    }
    lastFrameTs = now;
  }
  const pb = $('tb-pause-btn');
  if (pb) pb.textContent = paused ? '▶' : '⏸';
}

const timesClearedReported = new Set();
let timesVictoryShown = false;

function checkTimesCompletion(silent = false) {
  let clearedCount = 0;
  for (const sp of STAGES) {
    const sum = summarizeStageLocal(bayes, sp.stage);
    if (sum.cleared) {
      clearedCount++;
      if (!timesClearedReported.has(sp.stage)) {
        timesClearedReported.add(sp.stage);
        recordLevelUnlock('times', sp.stage, {
          stage: sp.stage,
          label: `S${sp.stage} ${sp.name}`,
          score: Math.max(score, bayes.best_score || 0),
        });
      }
    }
  }
  const existing = getGameCompletion('times');
  if (clearedCount >= STAGES.length && !existing) {
    const rec = markGameCompleted('times', {
      score: Math.max(score, bayes.best_score || 0),
      stage: STAGES.length,
      level: STAGES.length,
      meta: {
        total_attempts: bayes.total_attempts || 0,
        best_combo: Math.max(maxCombo, bayes.best_combo || 0),
      },
      silent,
    });
    if (!silent && !timesVictoryShown) {
      timesVictoryShown = true;
      audio.unlock();
      flashBanner = {
        text: '🏆 TIMES BLITZ MASTERED! (7/7)',
        sub: rec?.code ? `BADGE UNLOCKED · ${rec.code}` : 'ALL 7 STAGES CLEARED!',
        color: '#FFE44D',
        ttl: 3600,
      };
    }
  }
  updateTimesBadgeUI(clearedCount);
}

function updateTimesBadgeUI(clearedCount) {
  const comp = getGameCompletion('times');
  const badge = $('tb-ov-badge');
  if (badge) {
    if (comp) {
      badge.textContent = `🏆 MASTERED 7/7 · ${comp.code}`;
    } else if (typeof clearedCount === 'number') {
      badge.textContent = `🏆 ${clearedCount}/${STAGES.length} STAGES CLEARED`;
    }
  }
}
let lastFrameTs = 0;
let hitStopMs = 0;
let shakeMs = 0;

let shields = 3;
let score = 0;
let combo = 0;
let maxCombo = 0;
let comboTimer = 0;
let hyperPct = 0;
let hyperMs = 0;
let empCount = 1;
let kills = 0;
let snaps = 0;
let misses = 0;
let bossesCleared = 0;
let rtTotalMs = 0;
let rtCount = 0;
let runStartMs = 0;
let rushLeftMs = 60000;
let spawnTimerMs = 0;
let nextBossAt = 10;
let reliefMs = 0;
let snapStreak = 0;
let lastWave = 1;
// Closed-loop Schmitt-Trigger Hysteresis Flow Controller
let flowEma = 0.42;          // smoothed player flow score in [0, 1]
let flowTier = 1;            // 1=WARM, 2=FLOW, 3=HEAT, 4=OVERCLOCK
let upVotes = 0;             // consecutive above-upper-band samples
let downVotes = 0;           // consecutive below-lower-band samples
let lastTierChangeMs = 0;    // dwell-time cooldown timestamp
let paceVy = 10.0;           // rate-limited continuous fall speed (px/s)
let paceSpawnMs = 3800;      // rate-limited continuous spawn interval (ms)
let flowStatus = '';         // '' | 'easing' | 'push'

let inputBuf = '';
let packets = [];       // falling equation packets
let remediation = [];   // [{a, b, delay}]
let recentKeys = [];    // anti-repeat cooldown
let particles = [];
let rings = [];
let beams = [];
let floaters = [];
let flashBanner = null; // {text, sub, color, ttl}

// ---------- Server Sync ----------
function setSyncPill(text, cls = '') {
  const el = $('tb-sync-pill');
  if (!el) return;
  el.textContent = text;
  el.className = 'tb-sync-pill' + (cls ? ' ' + cls : '');
}

async function pullServerState() {
  try {
    const res = await fetch(`/api/times/state?stage=${activeStage}`, { credentials: 'include' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;
    serverAuthed = !!data.authenticated;
    if (serverAuthed && data.state) {
      // Merge server facts with any local-only progress
      bayes = data.state;
      if (!bayes.facts) bayes.facts = {};
      saveLocalBayes(bayes);
      checkTimesCompletion(false);
      setSyncPill('☁ Server Synced', 'is-synced');
    } else {
      setSyncPill('💾 Local (Sign in to sync)');
    }
    updateBestPill();
    renderStageGrid();
    renderWeakStrip();
  } catch {
    setSyncPill('💾 Offline Local');
  }
}

async function flushAttemptsToServer(bossClear = false) {
  if (!serverAuthed || (!pendingQueue.length && !bossClear)) return;
  const batch = pendingQueue.splice(0, 48);
  try {
    const res = await fetch('/api/times/attempt', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stage: activeStage,
        score,
        best_combo: maxCombo,
        boss_clear: bossClear,
        attempts: batch,
      }),
    });
    if (!res.ok) throw new Error('http');
    const data = await res.json();
    if (data.ok && data.state) {
      bayes = data.state;
      saveLocalBayes(bayes);
      setSyncPill('☁ Server Synced', 'is-synced');
      if (data.newly_unlocked) {
        audio.unlock();
        flashBanner = {
          text: `🔓 STAGE ${data.unlocked_stage} UNLOCKED!`,
          sub: STAGES[data.unlocked_stage - 1]?.name || '',
          color: '#5EFF5A',
          ttl: 2400,
        };
      }
      renderStageGrid();
      renderWeakStrip();
    }
  } catch {
    // Put failed items back so nothing is lost
    pendingQueue.unshift(...batch);
    setSyncPill('☁ Sync Retrying…', 'is-err');
  }
}

function recordAttempt(a, b, correct, rtMs, emp = false, bossClear = false) {
  applyLocalAttempt(bayes, a, b, correct, rtMs, emp);
  if (score > (bayes.best_score || 0)) bayes.best_score = score;
  if (maxCombo > (bayes.best_combo || 0)) bayes.best_combo = maxCombo;
  saveLocalBayes(bayes);
  checkTimesCompletion(false);

  if (serverAuthed) {
    pendingQueue.push({ a, b, correct, rt_ms: Math.round(rtMs), emp });
    clearTimeout(syncTimer);
    if (bossClear || pendingQueue.length >= 4) {
      flushAttemptsToServer(bossClear);
    } else {
      syncTimer = setTimeout(() => flushAttemptsToServer(false), 1100);
    }
  }
  renderWeakStrip();
}

// ---------- Progressive Wave & Device-Aware Pacing ----------
function isMobileTouch() {
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;
}

const FLOW_BANDS = [
  // tier 1..4: higher starting density (more problems/min) with steady fall speed & slow climbs
  { tier: 1, label: 'W1 · WARM',      cls: '',        up: 0.72, down: 0.00, upNeed: 5, downNeed: 99, maxPkt: 3, maxPktMob: 2, minVy: 12.2, maxVy: 14.8, minSpawn: 1950, maxSpawn: 2350, maxB: 12 },
  { tier: 2, label: 'W2 · FLOW',      cls: '',        up: 0.82, down: 0.44, upNeed: 5, downNeed: 2,  maxPkt: 3, maxPktMob: 2, minVy: 14.8, maxVy: 18.2, minSpawn: 1700, maxSpawn: 2100, maxB: 12 },
  { tier: 3, label: 'W3 · HEAT',      cls: 'is-heat', up: 0.90, down: 0.52, upNeed: 6, downNeed: 2,  maxPkt: 4, maxPktMob: 3, minVy: 18.2, maxVy: 22.8, minSpawn: 1450, maxSpawn: 1850, maxB: 20 },
  { tier: 4, label: 'W4 · OVERCLOCK', cls: 'is-over', up: 1.01, down: 0.60, upNeed: 99, downNeed: 2, maxPkt: 5, maxPktMob: 3, minVy: 22.8, maxVy: 29.5, minSpawn: 1200, maxSpawn: 1600, maxB: 20 },
];

// Asymmetric EMA + Schmitt-Trigger dead-band controller updated on every hit / miss / breach
function updateFlowController(correct, rtMs, isExtended) {
  const snapMs = isExtended ? 2500 : 1550;
  const slowMs = isExtended ? 7500 : 5800;
  const rtScore = Math.max(0.05, Math.min(1.0, 1.0 - (rtMs - snapMs) / Math.max(1000, slowMs - snapMs)));
  const evidence = correct ? (0.45 + 0.55 * rtScore) : Math.max(0.0, 0.12 * rtScore);

  // Asymmetric smoothing: climb cautiously (0.20), ease off faster when rusty/struggling (0.34)
  const alpha = evidence >= flowEma ? 0.11 : 0.34;
  flowEma = Math.max(0.04, Math.min(0.99, (1 - alpha) * flowEma + alpha * evidence));

  const band = FLOW_BANDS[flowTier - 1];
  const nowMs = performance.now();
  const dwellOk = (nowMs - lastTierChangeMs) >= 6500;

  if (flowEma >= band.up) {
    upVotes++;
    downVotes = 0;
  } else if (flowEma <= band.down) {
    downVotes++;
    upVotes = 0;
  } else {
    // Inside dead-band: decay opposite votes smoothly (zero chatter)
    upVotes = Math.max(0, upVotes - 1);
    downVotes = Math.max(0, downVotes - 1);
  }

  flowStatus = '';
  if (dwellOk && flowTier < 4 && upVotes >= band.upNeed) {
    flowTier++;
    upVotes = 0;
    downVotes = 0;
    lastTierChangeMs = nowMs;
    lastWave = flowTier;
    flowStatus = 'push';
    flashBanner = {
      text: FLOW_BANDS[flowTier - 1].label,
      sub: `FLOW ${Math.round(flowEma * 100)}% · RAMPING UP`,
      color: '#18E6FF',
      ttl: 1200,
    };
  } else if (dwellOk && flowTier > 1 && downVotes >= band.downNeed) {
    flowTier--;
    upVotes = 0;
    downVotes = 0;
    lastTierChangeMs = nowMs;
    lastWave = flowTier;
    flowStatus = 'easing';
    flashBanner = {
      text: `⬇ ${FLOW_BANDS[flowTier - 1].label}`,
      sub: `FLOW ${Math.round(flowEma * 100)}% · EASING PACE`,
      color: '#5EFF5A',
      ttl: 1200,
    };
  } else if (!correct && flowTier > 1) {
    flowStatus = 'easing';
  }
}

function getWaveProfile() {
  const mobile = isMobileTouch();
  const band = FLOW_BANDS[flowTier - 1];

  if (gameMode === 'sniper') {
    const t = Math.max(0, Math.min(1, flowEma));
    const vy = (mobile ? 8.8 : 10.5) + t * (mobile ? 4.0 : 5.5);
    const sp = (mobile ? 3800 : 3400) - t * 900;
    return {
      wave: 1,
      label: `🎯 SNIPER ${Math.round(flowEma * 100)}%`,
      cls: '',
      maxOnScreen: (kills < 5 || flowEma < 0.55) ? 1 : 2,
      baseVy: vy,
      spawnMs: sp,
      maxB: 20,
    };
  }

  // Smooth continuous target inside the active hysteresis tier
  const t = Math.max(0, Math.min(1, (flowEma - Math.max(0.2, band.down)) / Math.max(0.25, Math.min(0.95, band.up) - Math.max(0.2, band.down))));
  let targetVy = band.minVy + t * (band.maxVy - band.minVy);
  let targetSpawn = band.maxSpawn - t * (band.maxSpawn - band.minSpawn);

  if (mobile) {
    targetVy *= 0.85;
    targetSpawn += 400;
  }
  if (activeStage >= 6) {
    targetVy *= 0.88;
    targetSpawn += 300;
  }

  // Keep W1 strictly 1-at-a-time for the first 5 kills or until flowEma clears 0.52
  let maxOnScreen = mobile ? band.maxPktMob : band.maxPkt;
  // Keep full W1 density from the start

  const pct = Math.round(flowEma * 100);
  const tag = flowStatus === 'easing' ? `⬇ ${band.label} ${pct}%` : `${band.label} ${pct}%`;

  return {
    wave: band.tier,
    label: tag,
    cls: band.cls,
    maxOnScreen,
    baseVy: paceVy || targetVy,
    spawnMs: paceSpawnMs || targetSpawn,
    targetVy,
    targetSpawn,
    maxB: activeStage >= 6 ? 20 : band.maxB,
  };
}

// ---------- Bayesian Packet Selection (Thompson Sampling + Progressive Bands + Remediation) ----------
function pickNextFact() {
  // 1. Check remediation queue first (recently missed facts come back in 2-3 spawns)
  for (let i = 0; i < remediation.length; i++) {
    remediation[i].delay--;
    if (remediation[i].delay <= 0) {
      const item = remediation.splice(i, 1)[0];
      return { a: item.a, b: item.b, kind: 'retry' };
    }
  }

  const sp = STAGES[activeStage - 1] || STAGES[0];
  const onScreen = new Set(packets.map((p) => fkey(p.a, p.b)));
  const recentSet = new Set(recentKeys.slice(-3));
  const now = Math.floor(Date.now() / 1000);

  // Thompson Sampling: draw a mastery sample for every candidate fact, pick lowest (weakest!)
  let best = null;
  let bestScore = Infinity;

  const prof = getWaveProfile();
  for (const [a, b] of sp.pairs) {
    const k = fkey(a, b);
    if (onScreen.has(k)) continue;
    const f = bayes.facts[k];
    // Progressive micro-band inside stage: warm up on smaller multipliers first unless it's a known weak spot
    if (b > prof.maxB && !(f && f.attempts > 0 && effectiveMastery(f, now) < 0.72)) continue;
    const pr = factPrior(a, b);
    const alpha = f ? f.alpha : pr.alpha;
    const beta = f ? f.beta : pr.beta;
    let draw = sampleBeta(alpha, beta);

    // Slow-recall penalty: slow facts get pulled down so they keep getting drilled
    const slowCap = (a > 12 || b > 12) ? 4600 : 3200;
    if (f && f.rt_ema_ms > slowCap) {
      draw -= Math.min(0.28, (f.rt_ema_ms - slowCap) / 9000);
    }
    // Slight recency penalty so we don't repeat back-to-back
    if (recentSet.has(k) || recentSet.has(fkey(b, a))) draw += 0.45;
    // Sniper mode focuses even harder on weak/seen facts
    if (gameMode === 'sniper' && f && f.attempts > 0 && effectiveMastery(f, now) < 0.78) {
      draw -= 0.18;
    }

    if (draw < bestScore) {
      bestScore = draw;
      best = [a, b];
    }
  }

  if (!best) best = sp.pairs[Math.floor(Math.random() * sp.pairs.length)];
  const [a, b] = best;
  const f = bayes.facts[fkey(a, b)];
  const m = effectiveMastery(f, now);
  const isWeak = (f && f.attempts > 0 && m < 0.68) || (f && f.rt_ema_ms > 3400);
  recentKeys.push(fkey(a, b));
  if (recentKeys.length > 8) recentKeys.shift();

  return { a, b, kind: isWeak ? 'weak' : (Math.random() < 0.12 ? 'speed' : 'normal') };
}

function spawnPacket() {
  const prof = getWaveProfile();
  if (packets.length >= prof.maxOnScreen) return;
  // Don't spawn regular packets on top of an active Boss
  if (packets.some((p) => p.boss)) return;

  // Trigger a 3-hit Weak-Spot BOSS every 10 kills in Blitz!
  if (gameMode === 'blitz' && kills >= nextBossAt) {
    nextBossAt += 10;
    const weaks = getWeakSpotsLocal(bayes, activeStage, 5);
    const chain = [];
    for (let i = 0; i < 3; i++) {
      const w = weaks[i % weaks.length] || { a: 7, b: 8 };
      chain.push({ a: w.a, b: w.b, answer: w.a * w.b });
    }
    packets.push({
      id: Math.random(),
      boss: true,
      chain,
      chainIdx: 0,
      a: chain[0].a,
      b: chain[0].b,
      answer: chain[0].answer,
      lane: 2,
      x: FIELD_W / 2,
      y: -36,
      vy: 14 + Math.min(10, bossesCleared * 2),
      spawnMs: performance.now(),
      kind: 'boss',
    });
    flashBanner = { text: '👑 WEAK-SPOT BOSS!', sub: '3-HIT CHAIN TO SHATTER', color: '#FFE44D', ttl: 1500 };
    return;
  }

  const pick = pickNextFact();
  const usedLanes = new Set(packets.filter((p) => p.y < 110).map((p) => p.lane));
  const freeLanes = [];
  for (let l = 0; l < LANES; l++) if (!usedLanes.has(l)) freeLanes.push(l);
  const lane = freeLanes.length ? freeLanes[Math.floor(Math.random() * freeLanes.length)] : Math.floor(Math.random() * LANES);
  const laneW = FIELD_W / LANES;

  const baseVy = prof.baseVy;
  const speedMult = pick.kind === 'speed' ? 1.22 : (pick.kind === 'retry' ? 0.90 : 1.0);

  packets.push({
    id: Math.random(),
    boss: false,
    a: pick.a,
    b: pick.b,
    answer: pick.a * pick.b,
    lane,
    x: lane * laneW + laneW / 2,
    y: -26,
    vy: baseVy * speedMult,
    spawnMs: performance.now(),
    kind: pick.kind,
  });
}

// ---------- Combat, Auto-Fire, Particles & Overdrive ----------
function burstParticles(x, y, color, count = 18) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const spd = 65 + Math.random() * 170;
    particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: 2 + Math.random() * 3.5, color, ttl: 420 + Math.random() * 240, maxTtl: 660 });
  }
  rings.push({ x, y, r: 8, maxR: 56, color, ttl: 340, maxTtl: 340 });
}

function addFloater(x, y, text, color) {
  floaters.push({ x, y, text, color, ttl: 950, maxTtl: 950 });
}

function setAnsTag(text, cls = '') {
  const el = $('tb-weak-tag');
  if (!el) return;
  el.textContent = text;
  el.className = 'tb-weak-tag' + (cls ? ' ' + cls : '');
}

function destroyPacket(idx, viaLightning = false) {
  const p = packets[idx];
  if (!p) return;
  const nowMs = performance.now();
  const rtMs = Math.max(150, nowMs - p.spawnMs);

  // Laser beam from bottom cannon
  beams.push({ x0: FIELD_W / 2, y0: CPU_Y, x1: p.x, y1: p.y, color: viaLightning ? '#18E6FF' : (p.boss ? '#FFE44D' : '#FF33B8'), ttl: 190, maxTtl: 190 });

  if (p.boss) {
    recordAttempt(p.a, p.b, true, rtMs, false, false);
    p.chainIdx++;
    if (p.chainIdx < p.chain.length) {
      // Advance boss to next weak-spot link!
      const nxt = p.chain[p.chainIdx];
      p.a = nxt.a;
      p.b = nxt.b;
      p.answer = nxt.answer;
      p.spawnMs = nowMs;
      p.y = Math.max(36, p.y - 26);
      audio.bossHit();
      burstParticles(p.x, p.y, '#FFE44D', 14);
      addFloater(p.x, p.y - 16, `HIT ${p.chainIdx}/3!`, '#FFE44D');
      return;
    }
    // Boss shattered!
    packets.splice(idx, 1);
    bossesCleared++;
    kills++;
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    comboTimer = 4200;
    const pts = 1200 * Math.min(12, Math.max(1, combo)) * (hyperMs > 0 ? 2 : 1);
    score += pts;
    if (gameMode === 'blitz' && shields < 3) shields++;
    hitStopMs = 45;
    shakeMs = 220;
    audio.bossKill();
    burstParticles(p.x, p.y, '#FFE44D', 38);
    addFloater(p.x, p.y, `👑 BOSS +${pts}`, '#FFE44D');
    recordAttempt(p.a, p.b, true, rtMs, false, true);
    updateHud();
    return;
  }

  // Standard / Weak / Retry / Speed packet destroyed
  packets.splice(idx, 1);
  kills++;
  combo++;
  if (combo > maxCombo) maxCombo = combo;
  comboTimer = 4200;
  rtTotalMs += rtMs;
  rtCount++;

  const snapLimit = (p.a > 12 || p.b > 12) ? 2600 : 1600;
  const isSnap = rtMs <= snapLimit;
  if (isSnap) { snaps++; snapStreak++; } else { snapStreak = Math.max(0, snapStreak - 1); }
  updateFlowController(true, rtMs, p.a > 12 || p.b > 12);
  // Zero dead air: if you cleared the board, bring the next packet in briskly
  if (packets.length === 0) spawnTimerMs = Math.min(spawnTimerMs, 340);

  const mult = Math.min(12, Math.max(1, combo));
  const weakBonus = (p.kind === 'weak' || p.kind === 'retry') ? 2 : 1;
  const hyperMult = hyperMs > 0 ? 2 : 1;
  const pts = Math.round((isSnap ? 140 : 100) * mult * weakBonus * hyperMult);
  score += pts;

  if (kills % 15 === 0 && empCount < 3) empCount++;

  // Charge Hyperclock Overdrive
  if (hyperMs <= 0) {
    hyperPct = Math.min(100, hyperPct + (isSnap ? 14 : 9) + (p.kind === 'speed' ? 10 : 0));
    if (hyperPct >= 100) {
      hyperMs = 7000;
      audio.hyper();
      flashBanner = { text: '⚡ HYPERCLOCK OVERDRIVE!', sub: 'BULLET-TIME · 2× SCORE · CHAIN LIGHTNING', color: '#18E6FF', ttl: 1800 };
    }
  }

  audio.kill(combo, isSnap);
  const col = p.kind === 'weak' ? '#FF3B6B' : (p.kind === 'retry' ? '#FFE44D' : LANE_COLORS[p.lane]);
  burstParticles(p.x, p.y, col, isSnap ? 24 : 15);
  const speedTag = isSnap ? `⚡ SNAP ${(rtMs / 1000).toFixed(1)}s` : `${(rtMs / 1000).toFixed(1)}s`;
  addFloater(p.x, p.y, `+${pts} ${speedTag}`, isSnap ? '#5EFF5A' : '#18E6FF');
  setAnsTag(isSnap ? '⚡ SNAP!' : '✓ CLEAN', 'is-snap');

  if (!viaLightning) {
    recordAttempt(p.a, p.b, true, rtMs, false, false);
    // Hyperclock Chain Lightning zaps a bonus packet!
    if (hyperMs > 0 && packets.length > 0 && !packets[0].boss) {
      let lowestIdx = 0;
      for (let i = 1; i < packets.length; i++) {
        if (!packets[i].boss && packets[i].y > packets[lowestIdx].y) lowestIdx = i;
      }
      if (!packets[lowestIdx].boss) {
        const target = packets[lowestIdx];
        beams.push({ x0: p.x, y0: p.y, x1: target.x, y1: target.y, color: '#18E6FF', ttl: 240, maxTtl: 240 });
        destroyPacket(lowestIdx, true);
      }
    }
  }
  updateHud();
}

function getLowestPacketIdx() {
  let best = -1, maxY = -999;
  for (let i = 0; i < packets.length; i++) {
    if (packets[i].y > maxY) { maxY = packets[i].y; best = i; }
  }
  return best;
}

function checkAutoFire(manualSubmit = false) {
  if (!running || paused || !inputBuf) return;
  const val = parseInt(inputBuf, 10);
  if (Number.isNaN(val)) return;

  if (lockClosest) {
    const idx = getLowestPacketIdx();
    if (idx >= 0 && packets[idx].answer === val) {
      inputBuf = '';
      renderInputBar();
      destroyPacket(idx, false);
      return;
    }
  } else {
    // Match lowest packet with that answer
    let matchIdx = -1, bestY = -999;
    for (let i = 0; i < packets.length; i++) {
      if (packets[i].answer === val && packets[i].y > bestY) {
        bestY = packets[i].y;
        matchIdx = i;
      }
    }
    if (matchIdx >= 0) {
      inputBuf = '';
      renderInputBar();
      destroyPacket(matchIdx, false);
      return;
    }
  }

  // Manual FIRE or typed too many digits (>3) without matching -> miss feedback
  const maxLen = activeStage >= 6 ? 3 : 3;
  if (manualSubmit || inputBuf.length >= maxLen) {
    const targetIdx = getLowestPacketIdx();
    if (manualSubmit && targetIdx >= 0) {
      const p = packets[targetIdx];
      misses++;
      combo = 0;
      comboTimer = 0;
      audio.miss();
      setAnsTag('✗ MISS', 'is-miss');
      addFloater(p.x, p.y - 12, '✗', '#FF3B6B');
      const mRt = Math.max(400, performance.now() - p.spawnMs);
      updateFlowController(false, mRt, p.a > 12 || p.b > 12);
      recordAttempt(p.a, p.b, false, mRt, false, false);
      remediation.push({ a: p.a, b: p.b, delay: 2 });
    } else if (inputBuf.length >= maxLen) {
      audio.miss();
      setAnsTag('CLR', 'is-miss');
    }
    inputBuf = '';
    renderInputBar();
    updateHud();
  }
}

function triggerEMP() {
  if (!running || paused || empCount <= 0 || packets.length === 0) return;
  empCount--;
  audio.emp();
  shakeMs = 200;
  const idx = getLowestPacketIdx();
  if (idx >= 0) {
    const p = packets[idx];
    burstParticles(p.x, p.y, '#18E6FF', 28);
    addFloater(p.x, p.y, `EMP! ${p.a}×${p.b}=${p.answer}`, '#18E6FF');
    if (!p.boss) packets.splice(idx, 1);
    else p.y = Math.max(20, p.y - 90);
  }
  // Push back all other packets
  for (const p of packets) p.y = Math.max(12, p.y - 85);
  rings.push({ x: FIELD_W / 2, y: CPU_Y, r: 14, maxR: 320, color: '#18E6FF', ttl: 420, maxTtl: 420 });
  updateHud();
}

function handleBreach(idx) {
  const p = packets[idx];
  packets.splice(idx, 1);
  misses++;
  combo = 0;
  comboTimer = 0;
  snapStreak = 0;
  reliefMs = 4500;
  spawnTimerMs = Math.max(spawnTimerMs, 2000);
  for (const op of packets) op.y = Math.max(10, op.y - 45);
  shakeMs = 260;
  audio.breach();
  burstParticles(p.x, DANGER_Y, '#FF3B6B', 22);

  // Instant remediation flash so the brain locks in the real answer!
  flashBanner = {
    text: `${p.a} × ${p.b} = ${p.answer}`,
    sub: 'LOCK IT IN — COMING BACK SOON!',
    color: '#FF3B6B',
    ttl: 1700,
  };
  const bRt = Math.max(3500, performance.now() - p.spawnMs);
  updateFlowController(false, bRt, p.a > 12 || p.b > 12);
  recordAttempt(p.a, p.b, false, bRt, false, false);
  remediation.push({ a: p.a, b: p.b, delay: 2 });

  if (gameMode === 'blitz') {
    shields--;
    if (shields <= 0) {
      endRun('SHIELDS BREACHED');
      return;
    }
  }
  updateHud();
}

// ---------- Game Lifecycle ----------
function startRun() {
  running = true;
  paused = false;
  shields = 3;
  score = 0;
  combo = 0;
  maxCombo = 0;
  comboTimer = 0;
  hyperPct = 0;
  hyperMs = 0;
  empCount = 1;
  kills = 0;
  snaps = 0;
  misses = 0;
  bossesCleared = 0;
  rtTotalMs = 0;
  rtCount = 0;
  runStartMs = performance.now();
  rushLeftMs = 60000;
  spawnTimerMs = 950;
  nextBossAt = 10;
  reliefMs = 0;
  snapStreak = 0;
  lastWave = 1;
  flowEma = 0.48;
  flowTier = 1;
  upVotes = 0;
  downVotes = 0;
  lastTierChangeMs = performance.now();
  paceVy = isMobileTouch() ? 10.6 : 12.2;
  paceSpawnMs = isMobileTouch() ? 2600 : 2200;
  flowStatus = '';
  inputBuf = '';
  packets = [];
  remediation = [];
  particles = [];
  rings = [];
  beams = [];
  floaters = [];
  flashBanner = null;

  $('tb-overlay').hidden = true;
  renderInputBar();
  updateHud();
  spawnPacket();
  lastFrameTs = performance.now();
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(loop);
}

function endRun(reason) {
  running = false;
  paused = false;
  cancelAnimationFrame(rafId);
  flushAttemptsToServer(false);

  const avgMs = rtCount > 0 ? Math.round(rtTotalMs / rtCount) : 0;
  const total = kills + misses;
  const acc = total > 0 ? Math.round((kills / total) * 100) : 0;
  let rank = 'C';
  if (acc >= 95 && avgMs > 0 && avgMs <= 1600 && kills >= 15) rank = 'S+';
  else if (acc >= 90 && kills >= 12) rank = 'S';
  else if (acc >= 80 && kills >= 8) rank = 'A';
  else if (acc >= 65) rank = 'B';

  if (serverAuthed && score > 0) {
    const boardKey = gameMode === 'rush' ? 'rush' : 'blitz';
    fetch('/api/scores', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_id: 'times_blitz',
        board_key: boardKey,
        score,
        meta: { stage: activeStage, max_combo: maxCombo, kills, snaps, bosses: bossesCleared, acc, avg_ms: avgMs, rank },
      }),
    }).catch(() => {});
  }

  $('tb-ov-badge').textContent = reason;
  $('tb-ov-title').textContent = `RUN COMPLETE · RANK ${rank}`;
  const stSum = summarizeStageLocal(bayes, activeStage);
  $('tb-ov-desc').textContent = `${stSum.name} mastery is now ${stSum.mastery_pct}% (${stSum.mastered}/${stSum.fact_count} facts mastered). Server Bayesian weights updated!`;

  $('tb-ov-stats').hidden = false;
  $('tb-st-score').textContent = score.toLocaleString();
  $('tb-st-rank').textContent = rank;
  $('tb-st-combo').textContent = `${maxCombo}×`;
  $('tb-st-fast').textContent = avgMs ? `${(avgMs / 1000).toFixed(2)}s` : '—';
  $('tb-st-acc').textContent = `${acc}%`;
  $('tb-st-extra').textContent = `${bossesCleared} / ${snaps}`;

  $('tb-play-btn').textContent = '▶ PLAY AGAIN';
  $('tb-overlay').hidden = false;
  updateBestPill();
  renderStageGrid();
}

// ---------- 60 FPS Loop & Synthwave Canvas Renderer ----------
function loop(ts) {
  if (!running) return;
  const rawDt = Math.min(50, Math.max(0, ts - lastFrameTs));
  lastFrameTs = ts;

  if (!paused) {
    if (hitStopMs > 0) {
      hitStopMs -= rawDt;
    } else {
      update(rawDt);
    }
  }
  draw(ts);
  rafId = requestAnimationFrame(loop);
}

function update(dt) {
  if (shakeMs > 0) shakeMs = Math.max(0, shakeMs - dt);
  if (flashBanner) {
    flashBanner.ttl -= dt;
    if (flashBanner.ttl <= 0) flashBanner = null;
  }

  if (gameMode === 'rush') {
    rushLeftMs -= dt;
    if (rushLeftMs <= 0) {
      rushLeftMs = 0;
      endRun('⏱ 60s RUSH COMPLETE');
      return;
    }
  }

  if (combo > 0) {
    comboTimer -= dt;
    if (comboTimer <= 0) { combo = 0; comboTimer = 0; }
  }

  if (hyperMs > 0) {
    hyperMs = Math.max(0, hyperMs - dt);
    hyperPct = Math.round((hyperMs / 7000) * 100);
  }

  if (reliefMs > 0) reliefMs = Math.max(0, reliefMs - dt);
  const timeScale = hyperMs > 0 ? 0.45 : (reliefMs > 0 ? 0.60 : 1.0);
  spawnTimerMs -= dt;
  const waveProf = getWaveProfile();
  if (waveProf.targetVy != null) {
    // Asymmetric slew-rate limiter: ramp up gently, ease down faster
    const slewUp = 0.55 * (dt / 1000);
    const slewDn = 3.20 * (dt / 1000);
    if (waveProf.targetVy > paceVy) paceVy = Math.min(waveProf.targetVy, paceVy + slewUp);
    else paceVy = Math.max(waveProf.targetVy, paceVy - slewDn);

    const spUp = 120 * (dt / 1000);
    const spDn = 620 * (dt / 1000);
    if (waveProf.targetSpawn < paceSpawnMs) paceSpawnMs = Math.max(waveProf.targetSpawn, paceSpawnMs - spUp);
    else paceSpawnMs = Math.min(waveProf.targetSpawn, paceSpawnMs + spDn);
  }
  const spawnInterval = waveProf.spawnMs;
  if (spawnTimerMs <= 0) {
    spawnPacket();
    spawnTimerMs = spawnInterval;
  }

  for (let i = packets.length - 1; i >= 0; i--) {
    const p = packets[i];
    p.y += (p.vy * timeScale * dt) / 1000;
    if (p.y >= DANGER_Y) {
      handleBreach(i);
      if (!running) return;
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += (pt.vx * dt) / 1000;
    pt.y += (pt.vy * dt) / 1000;
    pt.vx *= 0.96; pt.vy *= 0.96;
    pt.ttl -= dt;
    if (pt.ttl <= 0) particles.splice(i, 1);
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.ttl -= dt;
    r.r = r.maxR * (1 - r.ttl / r.maxTtl);
    if (r.ttl <= 0) rings.splice(i, 1);
  }
  for (let i = beams.length - 1; i >= 0; i--) {
    beams[i].ttl -= dt;
    if (beams[i].ttl <= 0) beams.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    floaters[i].y -= (34 * dt) / 1000;
    floaters[i].ttl -= dt;
    if (floaters[i].ttl <= 0) floaters.splice(i, 1);
  }

  updateHud();
}

function draw(ts) {
  const cv = $('tb-canvas');
  const ctx = cv.getContext('2d');
  ctx.save();

  if (shakeMs > 0) {
    const mag = (shakeMs / 260) * 5;
    ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
  }

  // Synthwave grid background
  const bg = ctx.createLinearGradient(0, 0, 0, FIELD_H);
  bg.addColorStop(0, hyperMs > 0 ? '#0A1E3D' : '#100C2A');
  bg.addColorStop(1, '#070616');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);

  // Subtle vertical lane dividers + scrolling horizontal scanlines
  const laneW = FIELD_W / LANES;
  ctx.strokeStyle = hyperMs > 0 ? 'rgba(24, 230, 255, 0.16)' : 'rgba(140, 165, 255, 0.10)';
  ctx.lineWidth = 1;
  for (let l = 1; l < LANES; l++) {
    ctx.beginPath();
    ctx.moveTo(l * laneW, 0);
    ctx.lineTo(l * laneW, DANGER_Y);
    ctx.stroke();
  }
  const scrollY = ((ts * (hyperMs > 0 ? 0.02 : 0.04)) % 36);
  for (let y = scrollY; y < DANGER_Y; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(FIELD_W, y);
    ctx.stroke();
  }

  // Danger line
  ctx.strokeStyle = 'rgba(255, 59, 107, 0.65)';
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, DANGER_Y);
  ctx.lineTo(FIELD_W, DANGER_Y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bottom CPU / Laser Turret base
  ctx.fillStyle = 'rgba(20, 17, 50, 0.95)';
  ctx.fillRect(0, DANGER_Y, FIELD_W, FIELD_H - DANGER_Y);
  ctx.fillStyle = hyperMs > 0 ? '#18E6FF' : '#FF33B8';
  ctx.beginPath();
  ctx.arc(FIELD_W / 2, CPU_Y, 13, Math.PI, 0);
  ctx.fill();

  // Laser beams
  for (const b of beams) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, b.ttl / b.maxTtl);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 4;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y0);
    ctx.lineTo(b.x1, b.y1);
    ctx.stroke();
    ctx.restore();
  }

  // Shockwave rings
  for (const r of rings) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, r.ttl / r.maxTtl);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Falling equation packets
  const lowestIdx = getLowestPacketIdx();
  for (let i = 0; i < packets.length; i++) {
    const p = packets[i];
    const isLocked = lockClosest && i === lowestIdx;
    const w = p.boss ? 168 : 94;
    const hh = p.boss ? 54 : 44;
    const x = p.x - w / 2;
    const y = p.y - hh / 2;

    let accent = LANE_COLORS[p.lane];
    let badge = '';
    if (p.boss) { accent = '#FFE44D'; badge = `👑 BOSS ${p.chainIdx + 1}/3`; }
    else if (p.kind === 'weak') { accent = '#FF3B6B'; badge = 'WEAK 2×'; }
    else if (p.kind === 'retry') { accent = '#FFE44D'; badge = '🔁 RETRY 2×'; }
    else if (p.kind === 'speed') { accent = '#18E6FF'; badge = '⚡ CHARGE'; }

    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = p.boss || p.kind === 'weak' ? 18 : 10;
    ctx.fillStyle = p.boss ? 'rgba(42, 24, 12, 0.94)' : 'rgba(18, 15, 48, 0.94)';
    ctx.strokeStyle = isLocked ? '#FFFFFF' : accent;
    ctx.lineWidth = isLocked || p.boss ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hh, 10);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (badge) {
      ctx.fillStyle = accent;
      ctx.font = '900 9.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(badge, p.x, y + 12);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = p.boss ? '900 22px ui-monospace, Menlo, monospace' : '900 18px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${p.a} × ${p.b}`, p.x, p.y + (badge ? 6 : 1));
  }

  // Particles
  for (const pt of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.ttl / pt.maxTtl);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Floating combat text
  for (const fl of floaters) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, fl.ttl / fl.maxTtl);
    ctx.fillStyle = fl.color;
    ctx.font = '900 13px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(fl.text, fl.x, fl.y);
    ctx.restore();
  }

  // Center remediation / boss / unlock banner
  if (flashBanner) {
    ctx.save();
    ctx.fillStyle = 'rgba(7, 6, 22, 0.86)';
    ctx.strokeStyle = flashBanner.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(FIELD_W / 2 - 170, 96, 340, 68, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = flashBanner.color;
    ctx.font = '900 22px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(flashBanner.text, FIELD_W / 2, 122);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '800 11px Nunito, system-ui, sans-serif';
    ctx.fillText(flashBanner.sub || '', FIELD_W / 2, 146);
    ctx.restore();
  }

  if (paused) {
    ctx.fillStyle = 'rgba(7, 6, 22, 0.72)';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 26px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', FIELD_W / 2, FIELD_H / 2);
  }

  ctx.restore();
}

// ---------- HUD, Stage Selector & Heatmap UI ----------
function updateBestPill() {
  $('tb-best-pill').textContent = `🏆 ${(bayes.best_score || 0).toLocaleString()}`;
}

function renderInputBar() {
  $('tb-ans-val').textContent = inputBuf || '_';
}

function updateHud() {
  if (gameMode === 'rush') {
    $('tb-life-lbl').textContent = 'TIME LEFT';
    $('tb-life-val').textContent = `${Math.ceil(rushLeftMs / 1000)}s`;
  } else if (gameMode === 'sniper') {
    $('tb-life-lbl').textContent = 'MODE';
    $('tb-life-val').textContent = '🎯 SNIPER';
  } else {
    $('tb-life-lbl').textContent = 'SHIELDS';
    $('tb-life-val').textContent = '🛡️'.repeat(Math.max(0, shields)) || '💥';
  }

  const mult = Math.min(12, Math.max(1, combo));
  $('tb-combo-val').textContent = `${mult}×`;
  const elapsedMin = Math.max(0.08, (performance.now() - runStartMs) / 60000);
  $('tb-ppm-val').textContent = `${running ? Math.round(kills / elapsedMin) : 0} FPM`;
  $('tb-combo-fill').style.width = `${Math.max(0, Math.min(100, (comboTimer / 4200) * 100))}%`;

  const sp = STAGES[activeStage - 1];
  const sum = summarizeStageLocal(bayes, activeStage);
  $('tb-tier-lbl').textContent = `S${sp.stage} · ${sp.name} · ${sum.mastery_pct}%`;
  $('tb-stage-btn').textContent = `S${sp.stage} · ${sp.name}`;
  $('tb-score-val').textContent = score.toLocaleString();

  $('tb-hyper-fill').style.width = `${hyperPct}%`;
  $('tb-hyper-lbl').textContent = hyperMs > 0
    ? `⚡ OVERDRIVE ACTIVE · ${(hyperMs / 1000).toFixed(1)}s`
    : `⚡ HYPERCLOCK · ${hyperPct}%`;
  $('tb-emp-cnt').textContent = String(empCount);
  const wp = $('tb-wave-pill');
  if (wp) {
    const prof = getWaveProfile();
    wp.textContent = reliefMs > 0 ? '🛡 RECOVERY' : prof.label;
    wp.className = 'tb-wave-pill' + (prof.cls ? ' ' + prof.cls : '');
  }
}

function renderStageGrid() {
  const grid = $('tb-stage-grid');
  grid.replaceChildren();
  const unlocked = Math.max(1, bayes.unlocked_stage || 1);

  for (const sp of STAGES) {
    const sum = summarizeStageLocal(bayes, sp.stage);
    const locked = !freeSelect && sp.stage > unlocked;
    const btn = h('button', 'tb-stage-chip' + (sp.stage === activeStage ? ' is-on' : '') + (sum.cleared ? ' is-cleared' : ''));
    btn.type = 'button';
    btn.disabled = locked;
    const top = h('b', '', `${locked ? '🔒 ' : (sum.cleared ? '✅ ' : '')}S${sp.stage} ${sp.name}`);
    const sm = h('small', '', `${sp.sub} · ${sum.mastery_pct}%`);
    const bar = h('div', 'tb-stage-bar');
    const fill = h('div', 'tb-stage-bar-fill');
    fill.style.width = `${sum.mastery_pct}%`;
    bar.append(fill);
    btn.append(top, sm, bar);
    btn.addEventListener('click', () => {
      activeStage = sp.stage;
      renderStageGrid();
      renderWeakStrip();
      updateHud();
    });
    grid.append(btn);
  }
}

function renderWeakStrip() {
  const box = $('tb-weak-chips');
  if (!box) return;
  box.replaceChildren();
  const weaks = getWeakSpotsLocal(bayes, activeStage, 5).filter((w) => w.attempts > 0);
  if (!weaks.length) {
    box.append(h('span', 'tb-wchip is-ok', 'Calibrating — play a round!'));
    return;
  }
  for (const w of weaks) {
    const rt = w.rt_ema_ms ? ` ${(w.rt_ema_ms / 1000).toFixed(1)}s` : '';
    const chip = h('span', 'tb-wchip' + (w.mastery_pct >= 78 ? ' is-ok' : ''), `${w.a}×${w.b} (${w.mastery_pct}%${rt})`);
    box.append(chip);
  }
}

function renderHeatmap() {
  const wrap = $('tb-heat-wrap');
  wrap.replaceChildren();
  const now = Math.floor(Date.now() / 1000);
  const rows = heatmapTab === 12 ? [1,2,3,4,5,6,7,8,9,10,11,12] : [13,14,15,16,17,18,19,20];
  const cols = heatmapTab === 12 ? [1,2,3,4,5,6,7,8,9,10,11,12] : [2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20];

  const tbl = h('table', 'tb-heat-table');
  const thead = h('thead');
  const hr = h('tr');
  hr.append(h('th', '', '×'));
  for (const c of cols) hr.append(h('th', '', String(c)));
  thead.append(hr);
  tbl.append(thead);

  const tbody = h('tbody');
  for (const r of rows) {
    const tr = h('tr');
    tr.append(h('th', '', String(r)));
    for (const c of cols) {
      const f = bayes.facts[fkey(r, c)];
      const m = effectiveMastery(f, now, r, c);
      const pct = Math.round(m * 100);
      let cls = 'is-unseen';
      if (f && f.attempts > 0) {
        if (pct < 50) cls = 'is-weak';
        else if (pct < 72) cls = 'is-mid';
        else if (pct < 85) cls = 'is-good';
        else cls = 'is-master';
      }
      const td = h('td', `tb-heat-cell ${cls}`, f && f.attempts > 0 ? `${pct}` : '·');
      const inspect = () => {
        const rt = f && f.rt_ema_ms ? `${(f.rt_ema_ms / 1000).toFixed(2)}s avg` : 'unseen';
        const att = f ? `${f.correct}/${f.attempts} hits` : '0 attempts';
        $('tb-cell-inspect').textContent = `${r} × ${c} = ${r * c} · ${pct}% mastery · ${rt} · ${att}`;
      };
      td.addEventListener('mouseenter', inspect);
      td.addEventListener('click', inspect);
      tr.append(td);
    }
    tbody.append(tr);
  }
  tbl.append(tbody);
  wrap.append(tbl);
}

function openHeatmap() {
  if (running) setPaused(true);
  heatmapTab = activeStage >= 6 ? 20 : 12;
  $('tb-tab-12').className = 'bb-pill' + (heatmapTab === 12 ? ' bb-pill-accent' : '');
  $('tb-tab-20').className = 'bb-pill' + (heatmapTab === 20 ? ' bb-pill-accent' : '');
  renderHeatmap();
  $('tb-modal').hidden = false;
}

function closeHeatmap() {
  $('tb-modal').hidden = true;
  if (running) setPaused(false);
}

// ---------- Wire Controls & Keyboard ----------
function setMode(m) {
  gameMode = m;
  $('tb-pick-blitz').classList.toggle('is-on', m === 'blitz');
  $('tb-pick-rush').classList.toggle('is-on', m === 'rush');
  $('tb-pick-sniper').classList.toggle('is-on', m === 'sniper');
  $('tb-play-btn').textContent = m === 'sniper' ? '🎯 LAUNCH SNIPER' : (m === 'rush' ? '⏱ LAUNCH 60s RUSH' : '▶ LAUNCH BLITZ');
}

function pushDigit(d) {
  if (!running || paused) return;
  if (inputBuf.length >= 3) inputBuf = '';
  inputBuf += String(d);
  audio.tap(Number(d));
  renderInputBar();
  checkAutoFire(false);
}

$('tb-pick-blitz').addEventListener('click', () => setMode('blitz'));
$('tb-pick-rush').addEventListener('click', () => setMode('rush'));
$('tb-pick-sniper').addEventListener('click', () => setMode('sniper'));
$('tb-play-btn').addEventListener('click', startRun);
$('tb-ov-heat-btn').addEventListener('click', openHeatmap);
$('tb-heatmap-btn').addEventListener('click', openHeatmap);
$('tb-modal-close').addEventListener('click', closeHeatmap);
$('tb-tab-12').addEventListener('click', () => {
  heatmapTab = 12;
  $('tb-tab-12').className = 'bb-pill bb-pill-accent';
  $('tb-tab-20').className = 'bb-pill';
  renderHeatmap();
});
$('tb-tab-20').addEventListener('click', () => {
  heatmapTab = 20;
  $('tb-tab-20').className = 'bb-pill bb-pill-accent';
  $('tb-tab-12').className = 'bb-pill';
  renderHeatmap();
});
$('tb-drill-weak-btn').addEventListener('click', () => {
  closeHeatmap();
  setMode('sniper');
  startRun();
});
$('tb-reset-bayes-btn').addEventListener('click', async () => {
  if (!confirm('Reset all Bayesian times-table weights?')) return;
  bayes = defaultLocalState();
  saveLocalBayes(bayes);
  if (serverAuthed) {
    try { await fetch('/api/times/reset', { method: 'POST', credentials: 'include' }); } catch {}
  }
  renderHeatmap();
  renderStageGrid();
  renderWeakStrip();
  updateHud();
});

$('tb-free-chk').addEventListener('change', (e) => {
  freeSelect = !!e.target.checked;
  renderStageGrid();
});
$('tb-stage-btn').addEventListener('click', () => {
  if (running) setPaused(true);
  $('tb-ov-stats').hidden = true;
  $('tb-ov-badge').textContent = 'SELECT STAGE';
  $('tb-ov-title').textContent = '✖ TIMES BLITZ';
  $('tb-overlay').hidden = false;
  renderStageGrid();
});
$('tb-sound-btn').addEventListener('click', () => {
  audio.set(!audio.on);
  $('tb-sound-btn').textContent = audio.on ? '🔊' : '🔇';
  $('tb-sound-btn').setAttribute('aria-pressed', String(audio.on));
});
$('tb-emp-btn').addEventListener('click', triggerEMP);
$('tb-clr-btn').addEventListener('click', () => { inputBuf = ''; renderInputBar(); });
$('tb-target-btn').addEventListener('click', () => {
  lockClosest = !lockClosest;
  $('tb-target-btn').textContent = lockClosest ? '🎯 Lock' : '🎯 Any';
});
$('tb-pause-btn').addEventListener('click', () => {
  if (!running) return;
  setPaused(!paused);
});
$('tb-restart-btn').addEventListener('click', startRun);

// Keypad clicks
$('tb-pad-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const d = btn.getAttribute('data-digit');
  const act = btn.getAttribute('data-act');
  if (d != null) pushDigit(d);
  else if (act === 'back') { inputBuf = inputBuf.slice(0, -1); renderInputBar(); }
  else if (act === 'fire') checkAutoFire(true);
});

// Desktop keyboard support
window.addEventListener('keydown', (e) => {
  if (!$('tb-modal').hidden) {
    if (e.key === 'Escape' || e.key === 'h' || e.key === 'H') closeHeatmap();
    return;
  }
  if (e.key === 'h' || e.key === 'H') { openHeatmap(); return; }
  if (!running) {
    if (e.key === 'Enter') startRun();
    return;
  }
  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    pushDigit(e.key);
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    inputBuf = inputBuf.slice(0, -1);
    renderInputBar();
  } else if (e.key === 'c' || e.key === 'C' || e.key === 'Escape') {
    inputBuf = '';
    renderInputBar();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    checkAutoFire(true);
  } else if (e.key === ' ') {
    e.preventDefault();
    triggerEMP();
  } else if (e.key === 'p' || e.key === 'P') {
    if (running) setPaused(!paused);
  }
});

// Init
renderStageGrid();
renderWeakStrip();
checkTimesCompletion(true);
updateBestPill();
updateHud();
draw(0);
pullServerState();
