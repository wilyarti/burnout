import { recordLevelUnlock, markGameCompleted, getGameCompletion } from './bayes_engine.js?v=20261231.508';
/* BURNOUT: JUSAN BLITZ — Korean-Style 1:4 Abacus (주산) & Flash Anzan Trainer.
 * Strict CSP: zero innerHTML, zero inline styles (uses CSS custom prop via setProperty only for bead travel).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

const $ = (id) => document.getElementById(id);

const BEST_KEY = 'burnout_jusan_best_v1';
const SOUND_KEY = 'burnout_jusan_sound_v1';
const STAGES_KEY = 'burnout_jusan_stages_v1';
const STAGE_PASS_CLEARS = 3;

function loadClearedStages() {
  try {
    const arr = JSON.parse(localStorage.getItem(STAGES_KEY) || '[]');
    if (Array.isArray(arr)) return new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < STAGES.length));
  } catch (_) {}
  return new Set();
}
function saveClearedStages(set) {
  try { localStorage.setItem(STAGES_KEY, JSON.stringify([...set].sort((a, b) => a - b))); } catch (_) {}
}

const STAGES = [
  { id: 0, code: 'S1', name: 'Beads (1–9)',      sub: 'Direct 1:4 slides',      rods: 3, steps: 4, kind: 'direct',    maxVal: 9,   flashMs: 1150, tier: 'S1 · DIRECT' },
  { id: 1, code: 'S2', name: '5-Friends',        sub: 'Little complements',     rods: 3, steps: 5, kind: 'friend5',   maxVal: 9,   flashMs: 1050, tier: 'S2 · 5-FRIENDS' },
  { id: 2, code: 'S3', name: '10-Friends',       sub: 'Big carry / borrow',     rods: 3, steps: 5, kind: 'friend10',  maxVal: 9,   flashMs: 950,  tier: 'S3 · 10-FRIENDS' },
  { id: 3, code: 'S4', name: 'Combo 5+10',       sub: 'Mixed double-moves',     rods: 4, steps: 6, kind: 'combo',     maxVal: 9,   flashMs: 880,  tier: 'S4 · COMBO' },
  { id: 4, code: 'S5', name: '2-Digit Jusan',    sub: 'Multi-rod 10–99',        rods: 4, steps: 5, kind: 'twodigit',  maxVal: 99,  flashMs: 820,  tier: 'S5 · 2-DIGIT' },
  { id: 5, code: 'S6', name: '3-Digit Anzan',    sub: 'Speed visualization',    rods: 5, steps: 5, kind: 'threedig',  maxVal: 499, flashMs: 740,  tier: 'S6 · 3-DIGIT' },
];

const ROD_LABELS = ['100K', '10K', '1K', '100', '10', '1'];

const el = {
  bestPill: $('ab-best-pill'),
  syncPill: $('ab-sync-pill'),
  guideBtn: $('ab-guide-btn'),
  stageBtn: $('ab-stage-btn'),
  soundBtn: $('ab-sound-btn'),
  lifeLbl: $('ab-life-lbl'),
  lifeVal: $('ab-life-val'),
  comboVal: $('ab-combo-val'),
  ppmVal: $('ab-ppm-val'),
  comboFill: $('ab-combo-fill'),
  tierLbl: $('ab-tier-lbl'),
  scoreVal: $('ab-score-val'),
  hyperFill: $('ab-hyper-fill'),
  hyperLbl: $('ab-hyper-lbl'),
  promptBadge: $('ab-prompt-badge'),
  promptVal: $('ab-prompt-val'),
  ruleHint: $('ab-rule-hint'),
  chainStrip: $('ab-chain-strip'),
  arenaWrap: $('ab-arena-wrap'),
  arena: $('ab-arena'),
  frameWrap: $('ab-frame-wrap'),
  frame: $('ab-frame'),
  overlay: $('ab-overlay'),
  ovBadge: $('ab-ov-badge'),
  ovTitle: $('ab-ov-title'),
  ovDesc: $('ab-ov-desc'),
  ovStats: $('ab-ov-stats'),
  stScore: $('ab-st-score'),
  stRank: $('ab-st-rank'),
  stCombo: $('ab-st-combo'),
  stFast: $('ab-st-fast'),
  stAcc: $('ab-st-acc'),
  stExtra: $('ab-st-extra'),
  stageGrid: $('ab-stage-grid'),
  pickBeads: $('ab-pick-beads'),
  pickEndless: $('ab-pick-endless'),
  pickAnzan: $('ab-pick-anzan'),
  pickZen: $('ab-pick-zen'),
  playBtn: $('ab-play-btn'),
  ovGuideBtn: $('ab-ov-guide-btn'),
  valBig: $('ab-val-big'),
  modePill: $('ab-mode-pill'),
  statusTag: $('ab-status-tag'),
  hintBtn: $('ab-hint-btn'),
  clrBtn: $('ab-clr-btn'),
  finishBtn: $('ab-finish-btn'),
  pauseBtn: $('ab-pause-btn'),
  restartBtn: $('ab-restart-btn'),
  padDeck: $('ab-pad-deck'),
  padGrid: $('ab-pad-grid'),
  modal: $('ab-modal'),
  modalClose: $('ab-modal-close'),
};

const state = {
  stageIdx: 0,
  mode: 'endless', // 'endless' | 'beads' | 'anzan' | 'zen'
  running: false,
  paused: false,
  soundOn: localStorage.getItem(SOUND_KEY) !== '0',
  bestScore: Number(localStorage.getItem(BEST_KEY) || 0),

  // Abacus rods (index 0 = leftmost, last index = units rod)
  rodCount: 3,
  rods: [0, 0, 0],
  rodEls: [],
  cursorRod: 2,

  // Run telemetry
  score: 0,
  lives: 3,
  combo: 1,
  maxCombo: 1,
  comboTimer: 0,
  hyper: 0,
  cleared: 0,
  clearedStages: null,
  stagePassedThisRun: false,
  attempts: 0,
  hits: 0,
  totalStepMs: 0,
  stepStartedAt: 0,

  // Active sequence & Endless Tally stream
  seq: [],        // Array of signed integers (deltas)
  stepIdx: 0,
  targetVal: 0,   // Running total expected after current step (Beads/Endless) or full sum (Anzan)
  lastConfirmedVal: 0,
  currentDelta: 0,
  endlessHistory: [],
  endlessCount: 0,
  showingHint: false,

  // Flash Anzan input
  anzanPhase: 'idle', // 'idle' | 'flash' | 'answer'
  anzanInput: '',
  flashTimer: null,
  comboTick: null,
};

// ---------------- WebAudio wooden bead clack ----------------
let audioCtx = null;
function ensureAudio() {
  if (!state.soundOn) return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function playClack(isHeaven = false) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  const base = isHeaven ? 760 : 590 + Math.random() * 90;
  osc.frequency.setValueAtTime(base, now);
  osc.frequency.exponentialRampToValueAtTime(base * 0.42, now + 0.032);
  gain.gain.setValueAtTime(0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.045);
}

function playTone(freq, dur = 0.09, type = 'sine', vol = 0.11, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.01);
}

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];
let noiseBuf = null;
function playNoise(dur = 0.11, freq = 2400, vol = 0.12) {
  const ctx = ensureAudio();
  if (!ctx) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.35), ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let x = 0x54321;
    for (let i = 0; i < d.length; i++) {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      d[i] = ((x >>> 0) / 4294967296) * 2 - 1;
    }
  }
  const now = ctx.currentTime;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = noiseBuf;
  f.type = 'bandpass';
  f.frequency.setValueAtTime(freq, now);
  f.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.2), now + dur);
  g.gain.setValueAtTime(vol, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + dur);
  s.connect(f); f.connect(g); g.connect(ctx.destination);
  s.start(now); s.stop(now + dur + 0.02);
}

function playSuccess(hyper = false) {
  const note = PENTATONIC[Math.min(PENTATONIC.length - 1, Math.max(0, state.combo - 1))];
  playTone(note, 0.12, 'triangle', 0.14, 0);
  playTone(note * (hyper ? 1.5 : 1.25), 0.15, 'sine', 0.12, 0.045);
  playNoise(0.11, hyper ? 3200 : 2200, 0.13);
}

function playClear() {
  playTone(523, 0.08, 'triangle', 0.11, 0);
  playTone(659, 0.08, 'triangle', 0.11, 0.055);
  playTone(784, 0.09, 'triangle', 0.11, 0.11);
  playTone(1046, 0.18, 'triangle', 0.13, 0.165);
}

function playMiss() {
  playTone(190, 0.18, 'sawtooth', 0.09, 0);
  playTone(145, 0.22, 'sawtooth', 0.08, 0.09);
}

// ---------------- Authentic Korean Jusan Rules & Hints ----------------
function rodValue() {
  let sum = 0;
  for (let i = 0; i < state.rods.length; i++) {
    sum = sum * 10 + state.rods[i];
  }
  return sum;
}

function setRodsFromValue(val) {
  const safe = Math.max(0, Math.floor(val));
  const maxNow = Math.pow(10, state.rodCount) - 1;
  if (safe > maxNow && state.rodCount < 6) {
    const needed = Math.min(6, String(safe).length);
    if (needed > state.rodCount) buildAbacusFrame(needed);
  }
  let rem = safe;
  for (let i = state.rods.length - 1; i >= 0; i--) {
    state.rods[i] = rem % 10;
    rem = Math.floor(rem / 10);
  }
  renderBeads();
}

function getDigitFormula(curDigit, delta) {
  const next = curDigit + delta;
  if (delta === 0) return 'No change';
  const curH = curDigit >= 5 ? 1 : 0;
  const curE = curDigit % 5;

  if (delta > 0) {
    if (next <= 9) {
      const nextH = next >= 5 ? 1 : 0;
      const nextE = next % 5;
      if (nextH === curH && nextE >= curE) return `Direct +${delta}`;
      if (curH === 0 && nextH === 1 && delta === 5) return 'Direct +5 (Heaven down)';
      if (curH === 0 && nextH === 1 && delta > 5) return `Direct +5 & +${delta - 5}`;
      // 5-Friend
      const comp = 5 - delta;
      return `5-Friend: +${delta} = +5 − ${comp}`;
    }
    // Carry into next rod left
    const bigComp = 10 - delta;
    if (delta >= 6 && curH === 1 && (curE - bigComp) < 0) {
      const addE = delta - 5;
      return `Combo: +${delta} = +${addE} − 5 + 10`;
    }
    return `10-Friend: +${delta} = +10 − ${bigComp}`;
  }

  // Subtraction
  const abs = -delta;
  if (next >= 0) {
    const nextH = next >= 5 ? 1 : 0;
    const nextE = next % 5;
    if (nextH === curH && nextE <= curE) return `Direct −${abs}`;
    if (curH === 1 && nextH === 0 && abs === 5) return 'Direct −5 (Heaven up)';
    if (curH === 1 && nextH === 0 && abs > 5) return `Direct −5 & −${abs - 5}`;
    // 5-Friend sub
    const comp = 5 - abs;
    return `5-Friend: −${abs} = −5 + ${comp}`;
  }
  const bigComp = 10 - abs;
  if (abs >= 6 && curH === 0 && (curE + bigComp) >= 10) {
    const subE = abs - 5;
    return `Combo: −${abs} = −10 + 5 − ${subE}`;
  }
  return `10-Friend: −${abs} = −10 + ${bigComp}`;
}

function getCurrentHintText() {
  const delta = state.mode === 'endless' ? state.currentDelta : state.seq[state.stepIdx];
  if (delta === undefined || delta === 0) return '';
  if (Math.abs(delta) < 10) {
    const units = state.rods[state.rods.length - 1];
    return getDigitFormula(units, delta);
  }
  return `Target ${state.targetVal.toLocaleString()} (${delta >= 0 ? '+' : ''}${delta} col-by-col left→right)`;
}

function randInt(lo, hi) {
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

function canDirect(d, delta) {
  const next = d + delta;
  if (next < 0 || next > 9) return false;
  const h0 = d >= 5 ? 1 : 0;
  const e0 = d % 5;
  const h1 = next >= 5 ? 1 : 0;
  const e1 = next % 5;
  if (delta > 0) return e1 >= e0 && h1 >= h0;
  return e1 <= e0 && h1 <= h0;
}

function isFriend5(d, delta) {
  const next = d + delta;
  if (next < 0 || next > 9 || canDirect(d, delta)) return false;
  const abs = Math.abs(delta);
  return abs >= 1 && abs <= 4;
}

function isFriend10(d, delta) {
  const next = d + delta;
  if (next >= 0 && next <= 9) return false;
  if (delta > 0) return d >= 5 ? (d - (10 - delta) >= 5) : true;
  const back = 10 + delta;
  return d < 5 ? (d + back < 5) : true;
}

function isCombo(d, delta) {
  const abs = Math.abs(delta);
  if (abs < 6 || abs > 9) return false;
  if (delta > 0) return d + delta >= 10 && d >= 5 && (d - (10 - delta)) < 5;
  return d + delta < 0 && d < 5 && (d + (10 - abs)) >= 5;
}

function generateSequence(stage) {
  const seq = [];
  let running = 0;

  const maxBoard = Math.pow(10, stage.rods) - 1;

  if (stage.kind === 'twodigit') {
    const first = randInt(12, Math.min(85, maxBoard));
    seq.push(first);
    running = first;
    for (let i = 1; i < stage.steps; i++) {
      const maxAdd = Math.min(59, maxBoard - running);
      const canSub = running > 20 && (maxAdd < 11 || Math.random() < 0.42);
      const d = canSub ? -randInt(11, Math.min(49, running - 5)) : randInt(Math.min(11, maxAdd), Math.max(1, maxAdd));
      seq.push(d);
      running += d;
    }
    return seq;
  }

  if (stage.kind === 'threedig') {
    const first = randInt(105, Math.min(420, maxBoard));
    seq.push(first);
    running = first;
    for (let i = 1; i < stage.steps; i++) {
      const maxAdd = Math.min(290, maxBoard - running);
      const canSub = running > 140 && (maxAdd < 35 || Math.random() < 0.35);
      const d = canSub ? -randInt(25, Math.min(180, running - 20)) : randInt(Math.min(35, maxAdd), Math.max(1, maxAdd));
      seq.push(d);
      running += d;
    }
    return seq;
  }

  // Single-digit Jusan stages (S1..S4)
  for (let i = 0; i < stage.steps; i++) {
    const ones = running % 10;
    let candidates = [];

    if (i === 0) {
      if (stage.kind === 'friend5') candidates = [3, 4];
      else if (stage.kind === 'friend10') candidates = [6, 7, 8, 9];
      else if (stage.kind === 'combo') candidates = [5, 6, 7, 8];
      else candidates = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    } else {
      for (let d = -9; d <= 9; d++) {
        if (d === 0) continue;
        if (running + d < 0) continue;
        if (running + d > Math.pow(10, stage.rods) - 1) continue;
        if (stage.kind === 'direct' && canDirect(ones, d)) candidates.push(d);
        else if (stage.kind === 'friend5' && isFriend5(ones, d)) candidates.push(d);
        else if (stage.kind === 'friend10' && isFriend10(ones, d)) candidates.push(d);
        else if (stage.kind === 'combo' && isCombo(ones, d)) candidates.push(d);
      }
      // Fallback to any valid move if current rod state has no strict match
      if (candidates.length === 0) {
        for (let d = -9; d <= 9; d++) {
          if (d !== 0 && running + d >= 0 && running + d < Math.pow(10, stage.rods)) {
            if (stage.kind === 'direct' && !canDirect(ones, d)) continue;
            candidates.push(d);
          }
        }
      }
      if (candidates.length === 0) {
        for (let d = -9; d <= 9; d++) {
          if (d !== 0 && running + d >= 0 && running + d <= maxBoard) candidates.push(d);
        }
      }
    }

    const pick = candidates[randInt(0, candidates.length - 1)];
    seq.push(pick);
    running += pick;
  }

  return seq;
}

// ---------------- Build 1:4 Jusan Abacus DOM ----------------
function updateBeadLift() {
  const beam = el.frame.querySelector('.ab-beam');
  const sampleRod = el.frame.querySelector('.ab-rod');
  const sampleHeaven = el.frame.querySelector('.ab-heaven');
  const sampleHBead = el.frame.querySelector('.ab-heaven .ab-bead');
  const sampleEarth = el.frame.querySelector('.ab-earth');
  const sampleEBead = el.frame.querySelector('.ab-earth .ab-bead');
  if (!beam || !sampleRod || !sampleHeaven || !sampleHBead || !sampleEarth || !sampleEBead) return;

  // Measure un-transformed layout offsets relative to the frame so active beads never cross the bus rail
  const beamTop = beam.offsetTop;
  const beamBottom = beamTop + beam.offsetHeight;

  const hBeadBottom = sampleRod.offsetTop + sampleHeaven.offsetTop + sampleHBead.offsetTop + sampleHBead.offsetHeight;
  const drop = Math.max(0, Math.floor(beamTop - hBeadBottom - 3));
  el.frame.style.setProperty('--ab-drop', `${drop}px`);

  const eBeadTop = sampleRod.offsetTop + sampleEarth.offsetTop + sampleEBead.offsetTop;
  const lift = Math.max(0, Math.floor(eBeadTop - beamBottom - 4));
  el.frame.style.setProperty('--ab-lift', `${lift}px`);
}

function buildAbacusFrame(rodCount) {
  state.rodCount = rodCount;
  state.rods = new Array(rodCount).fill(0);
  state.rodEls = [];
  state.cursorRod = rodCount - 1;
  el.frame.classList.toggle('is-wide', rodCount >= 6);
  el.frame.replaceChildren();

  const beam = document.createElement('div');
  beam.className = 'ab-beam';
  el.frame.appendChild(beam);

  const labelStart = ROD_LABELS.length - rodCount;
  for (let r = 0; r < rodCount; r++) {
    const rod = document.createElement('div');
    rod.className = 'ab-rod';
    rod.dataset.rod = String(r);

    const line = document.createElement('div');
    line.className = 'ab-rod-line';
    rod.appendChild(line);

    const colLbl = document.createElement('span');
    colLbl.className = 'ab-col-lbl';
    colLbl.textContent = ROD_LABELS[labelStart + r];
    rod.appendChild(colLbl);

    // Heaven section (1 bead worth 5)
    const heaven = document.createElement('div');
    heaven.className = 'ab-heaven';
    const hBead = document.createElement('button');
    hBead.type = 'button';
    hBead.className = 'ab-bead';
    hBead.setAttribute('aria-label', `${ROD_LABELS[labelStart + r]} heaven bead (5)`);
    hBead.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      toggleHeaven(r);
    });
    heaven.appendChild(hBead);
    rod.appendChild(heaven);

    // Reckoning unit dot on the beam for the units rod (and thousands rod)
    if (r === rodCount - 1 || (rodCount >= 4 && r === rodCount - 4)) {
      const dot = document.createElement('div');
      dot.className = 'ab-unit-dot';
      rod.appendChild(dot);
    }

    // Earth section (4 beads worth 1 each)
    const earth = document.createElement('div');
    earth.className = 'ab-earth';
    const eBeads = [];
    for (let b = 0; b < 4; b++) {
      const eBead = document.createElement('button');
      eBead.type = 'button';
      eBead.className = 'ab-bead';
      eBead.setAttribute('aria-label', `${ROD_LABELS[labelStart + r]} earth bead ${b + 1}`);
      eBead.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        toggleEarth(r, b);
      });
      earth.appendChild(eBead);
      eBeads.push(eBead);
    }
    rod.appendChild(earth);

    const colVal = document.createElement('span');
    colVal.className = 'ab-col-val';
    colVal.textContent = '0';
    rod.appendChild(colVal);

    el.frame.appendChild(rod);
    state.rodEls.push({ rod, hBead, eBeads, colVal });
  }

  requestAnimationFrame(updateBeadLift);
  renderBeads();
}

function renderBeads() {
  const showHint = state.showingHint && state.running && state.mode !== 'anzan';
  const targetDigits = [];
  if (showHint) {
    let rem = Math.max(0, state.targetVal);
    for (let i = state.rodCount - 1; i >= 0; i--) {
      targetDigits[i] = rem % 10;
      rem = Math.floor(rem / 10);
    }
  }

  for (let r = 0; r < state.rodCount; r++) {
    const val = state.rods[r];
    const hOn = val >= 5;
    const eCount = val % 5;
    const ref = state.rodEls[r];
    if (!ref) continue;

    ref.rod.classList.toggle('is-cursor', state.mode !== 'anzan' && r === state.cursorRod);
    ref.hBead.classList.toggle('is-active', hOn);
    ref.colVal.textContent = String(val);

    let thOn = false;
    let teCount = 0;
    if (showHint) {
      thOn = targetDigits[r] >= 5;
      teCount = targetDigits[r] % 5;
      ref.hBead.classList.toggle('is-hint', hOn !== thOn);
    } else {
      ref.hBead.classList.remove('is-hint');
    }

    for (let b = 0; b < 4; b++) {
      const bOn = b < eCount;
      ref.eBeads[b].classList.toggle('is-active', bOn);
      if (showHint) {
        const shouldBeOn = b < teCount;
        ref.eBeads[b].classList.toggle('is-hint', bOn !== shouldBeOn);
      } else {
        ref.eBeads[b].classList.remove('is-hint');
      }
    }
  }

  if (state.mode !== 'anzan') {
    el.valBig.textContent = rodValue().toLocaleString();
  }
}

function toggleHeaven(r) {
  if (!state.running || state.paused || state.mode === 'anzan') return;
  state.cursorRod = r;
  const val = state.rods[r];
  state.rods[r] = val >= 5 ? val - 5 : val + 5;
  playClack(true);
  spawnBeadPulse();
  renderBeads();
  checkBeadMatch();
}

function toggleEarth(r, idx) {
  if (!state.running || state.paused || state.mode === 'anzan') return;
  state.cursorRod = r;
  const val = state.rods[r];
  const h = val >= 5 ? 5 : 0;
  const curE = val % 5;
  const nextE = idx < curE ? idx : idx + 1;
  state.rods[r] = h + nextE;
  playClack(false);
  spawnBeadPulse();
  renderBeads();
  checkBeadMatch();
}

function nudgeEarth(r, dir) {
  if (!state.running || state.paused || state.mode === 'anzan') return;
  const val = state.rods[r];
  const h = val >= 5 ? 5 : 0;
  const curE = val % 5;
  const nextE = Math.max(0, Math.min(4, curE + dir));
  if (nextE === curE) return;
  state.rods[r] = h + nextE;
  playClack(false);
  spawnBeadPulse();
  renderBeads();
  checkBeadMatch();
}

function setEarthCount(r, count) {
  if (!state.running || state.paused || state.mode === 'anzan') return;
  const h = state.rods[r] >= 5 ? 5 : 0;
  const nextE = Math.max(0, Math.min(4, count));
  if (state.rods[r] === h + nextE) return;
  state.rods[r] = h + nextE;
  playClack(false);
  spawnBeadPulse();
  renderBeads();
  checkBeadMatch();
}

function zeroRod(r) {
  if (!state.running || state.paused || state.mode === 'anzan') return;
  if (state.rods[r] === 0) return;
  state.rods[r] = 0;
  playClack(true);
  spawnBeadPulse();
  renderBeads();
  checkBeadMatch();
}

function moveCursor(dir) {
  if (!state.running || state.paused || state.mode === 'anzan') return;
  const next = Math.max(0, Math.min(state.rodCount - 1, state.cursorRod + dir));
  if (next !== state.cursorRod) {
    state.cursorRod = next;
    playTone(320 + (state.rodCount - 1 - next) * 45, 0.025, 'sine', 0.04);
    renderBeads();
  }
}

// ---------------- UI Rendering Helpers ----------------
function updateAbacusBadgeUI() {
  if (!state.clearedStages) state.clearedStages = loadClearedStages();
  const comp = getGameCompletion('abacus');
  const cnt = state.clearedStages.size;
  if (el.ovBadge) {
    if (comp) {
      el.ovBadge.textContent = `🏆 JUSAN MASTER 6/6 · ${comp.code}`;
    } else {
      el.ovBadge.textContent = `🏆 ${cnt}/${STAGES.length} STAGES PASSED (Clear ${STAGE_PASS_CLEARS} chains each)`;
    }
  }
}

function checkAbacusStageProgress() {
  if (!state.clearedStages) state.clearedStages = loadClearedStages();
  if (state.mode === 'endless') return;
  if (state.cleared < STAGE_PASS_CLEARS || state.stagePassedThisRun) return;
  state.stagePassedThisRun = true;
  const st = STAGES[state.stageIdx];
  const wasCleared = state.clearedStages.has(st.id);
  state.clearedStages.add(st.id);
  saveClearedStages(state.clearedStages);
  recordLevelUnlock('abacus', st.id + 1, {
    stage: st.id + 1,
    label: `${st.code} ${st.name}`,
    score: state.score,
  });
  if (!wasCleared) {
    spawnArenaFloat(arena.w * 0.5, arena.h * 0.32, `✅ ${st.code} PASSED! (${state.clearedStages.size}/${STAGES.length})`, '#5EFF5A', 20);
  }
  if (state.clearedStages.size >= STAGES.length && !getGameCompletion('abacus')) {
    const rec = markGameCompleted('abacus', {
      score: Math.max(state.score, state.bestScore),
      stage: STAGES.length,
      level: STAGES.length,
      meta: { cleared_stages: STAGES.length, mode: state.mode },
    });
    spawnArenaFloat(arena.w * 0.5, arena.h * 0.22, `🏆 JUSAN GRANDMASTER! ${rec?.code || ''}`, '#FFE44D', 20);
  }
  renderStageGrid();
  updateAbacusBadgeUI();
}

function renderStageGrid() {
  if (!state.clearedStages) state.clearedStages = loadClearedStages();
  el.stageGrid.replaceChildren();
  STAGES.forEach((st, idx) => {
    const isDone = state.clearedStages.has(st.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tb-stage-btn${idx === state.stageIdx ? ' is-on' : ''}${isDone ? ' is-cleared' : ''}`;
    const b = document.createElement('b');
    b.textContent = `${isDone ? '✅ ' : ''}${st.code} · ${st.name}`;
    const sm = document.createElement('small');
    sm.textContent = isDone ? `${st.sub} · Passed` : st.sub;
    btn.appendChild(b);
    btn.appendChild(sm);
    btn.addEventListener('click', () => {
      state.stageIdx = idx;
      renderStageGrid();
      el.stageBtn.textContent = `${st.code} · ${st.name}`;
      el.tierLbl.textContent = st.tier;
      buildAbacusFrame(st.rods);
    });
    el.stageGrid.appendChild(btn);
  });
}

function updateModeUI() {
  el.pickBeads.classList.toggle('is-on', state.mode === 'beads');
  el.pickEndless.classList.toggle('is-on', state.mode === 'endless');
  el.pickAnzan.classList.toggle('is-on', state.mode === 'anzan');
  el.pickZen.classList.toggle('is-on', state.mode === 'zen');
  el.finishBtn.hidden = !(state.mode === 'endless' && state.running);

  if (state.mode === 'anzan') {
    el.modePill.textContent = '⚡ ANZAN';
    el.padDeck.hidden = false;
    el.hintBtn.disabled = true;
    el.clrBtn.textContent = 'CLR';
  } else if (state.mode === 'endless') {
    el.modePill.textContent = '♾ ENDLESS';
    el.padDeck.hidden = true;
    el.hintBtn.disabled = false;
    el.clrBtn.textContent = 'UNDO';
  } else if (state.mode === 'zen') {
    el.modePill.textContent = '☁ FREE';
    el.padDeck.hidden = true;
    el.hintBtn.disabled = false;
    el.clrBtn.textContent = 'CLR';
  } else {
    el.modePill.textContent = '🧮 BEADS';
    el.padDeck.hidden = true;
    el.hintBtn.disabled = false;
    el.clrBtn.textContent = 'CLR';
  }
}

function updateHUD() {
  el.bestPill.textContent = `🏆 ${state.bestScore.toLocaleString()}`;
  el.scoreVal.textContent = state.score.toLocaleString();
  el.comboVal.textContent = `${state.combo}×`;
  el.ppmVal.textContent = state.mode === 'endless' ? `${state.endlessCount} TALLY` : `${state.cleared} CLEAR`;
  el.comboFill.style.transform = `scaleX(${Math.max(0, Math.min(1, state.comboTimer)).toFixed(3)})`;
  el.hyperFill.style.transform = `scaleX(${Math.max(0, Math.min(1, state.hyper / 100)).toFixed(3)})`;
  el.hyperLbl.textContent = state.hyper >= 100 ? '⚡ HYPERCLOCK · 2× ACTIVE' : `⚡ HYPERCLOCK · ${Math.round(state.hyper)}%`;

  if (state.mode === 'zen') {
    el.lifeLbl.textContent = 'MODE';
    el.lifeVal.textContent = '☁ FREE';
  } else {
    el.lifeLbl.textContent = 'SHIELDS';
    el.lifeVal.textContent = '🛡️'.repeat(Math.max(0, state.lives)) || '—';
  }
}

function renderChainStrip() {
  el.chainStrip.replaceChildren();
  if (state.mode === 'anzan' && state.anzanPhase === 'flash') return;
  if (state.mode === 'endless') {
    state.endlessHistory.forEach((n) => {
      const chip = document.createElement('span');
      chip.className = 'ab-chain-chip is-done';
      chip.textContent = `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;
      el.chainStrip.appendChild(chip);
    });
    const curChip = document.createElement('span');
    curChip.className = 'ab-chain-chip is-now';
    const d = state.currentDelta;
    curChip.textContent = `${state.endlessCount === 0 && d >= 0 ? '' : (d >= 0 ? '+' : '−')}${Math.abs(d)}`;
    el.chainStrip.appendChild(curChip);
    return;
  }
  state.seq.forEach((n, idx) => {
    const chip = document.createElement('span');
    chip.className = 'ab-chain-chip';
    if (idx < state.stepIdx) chip.classList.add('is-done');
    else if (idx === state.stepIdx && state.mode !== 'anzan') chip.classList.add('is-now');
    chip.textContent = state.mode === 'anzan' && state.anzanPhase === 'answer'
      ? '?'
      : `${idx > 0 && n >= 0 ? '+' : ''}${n}`;
    el.chainStrip.appendChild(chip);
  });
}

function generateEndlessDelta(running, count) {
  const maxTotal = 999999;
  let lo = 1;
  let hi = 9;
  if (count >= 40) { lo = 12; hi = 249; }
  else if (count >= 20) { lo = 9; hi = 79; }
  else if (count >= 8) { lo = 3; hi = 29; }

  const allowSub = count > 0 && running >= lo + 2;
  const wantSub = allowSub && (running > maxTotal * 0.75 || Math.random() < 0.38);
  if (wantSub) {
    const maxSub = Math.min(hi, running);
    return -randInt(Math.min(lo, maxSub), maxSub);
  }
  const maxAdd = Math.min(hi, maxTotal - running);
  if (maxAdd < 1) {
    return -randInt(1, Math.min(hi, running));
  }
  return randInt(Math.min(lo, maxAdd), maxAdd);
}

function ensureEndlessRods(neededVal) {
  const maxNow = Math.pow(10, state.rodCount) - 1;
  if (neededVal > maxNow && state.rodCount < 6) {
    const curVal = rodValue();
    const nextRods = Math.min(6, state.rodCount + 1);
    buildAbacusFrame(nextRods);
    setRodsFromValue(curVal);
  }
}

function nextEndlessStep() {
  const delta = generateEndlessDelta(state.lastConfirmedVal, state.endlessCount);
  state.currentDelta = delta;
  state.targetVal = state.lastConfirmedVal + delta;
  ensureEndlessRods(state.targetVal);
  state.showingHint = false;
  state.stepStartedAt = performance.now();
  el.promptVal.classList.remove('is-flash');
  el.frame.classList.remove('is-dimmed');
  showBeadPrompt();
}

// ---------------- Game Loop & Mechanics ----------------
function startNewSequence() {
  const st = STAGES[state.stageIdx];
  state.seq = generateSequence(st);
  state.stepIdx = 0;
  state.showingHint = state.mode === 'zen';
  el.ruleHint.textContent = '';
  el.promptVal.classList.remove('is-flash', 'is-sub');
  el.frame.classList.remove('is-dimmed');

  if (state.mode === 'anzan') {
    startFlashAnzan(st);
    return;
  }

  // Zero abacus for a fresh sequence
  setRodsFromValue(0);
  state.lastConfirmedVal = 0;
  state.targetVal = state.seq[0];
  state.stepStartedAt = performance.now();
  showBeadPrompt();
}

function showBeadPrompt() {
  if (state.mode === 'endless') {
    const delta = state.currentDelta;
    el.promptBadge.textContent = `TALLY #${state.endlessCount + 1}`;
    el.promptVal.classList.toggle('is-sub', delta < 0);
    const sign = (state.endlessCount === 0 || state.lastConfirmedVal === 0) && delta >= 0 ? '' : (delta >= 0 ? '+ ' : '− ');
    el.promptVal.textContent = `${sign}${Math.abs(delta)}`;
    el.statusTag.textContent = state.showingHint ? 'HINT ON' : 'TALLY';
    el.ruleHint.textContent = state.showingHint ? getCurrentHintText() : '';
    const isBossWave = arena.bossHp > 0 || (state.endlessCount > 0 && (state.endlessCount + 1) % 10 === 0);
    spawnDroneForDelta(delta, isBossWave);
    renderChainStrip();
    renderBeads();
    return;
  }
  const delta = state.seq[state.stepIdx];
  el.promptBadge.textContent = `STEP ${state.stepIdx + 1}/${state.seq.length}`;
  el.promptVal.classList.toggle('is-sub', delta < 0);
  const sign = state.stepIdx === 0 ? '' : (delta >= 0 ? '+ ' : '− ');
  el.promptVal.textContent = `${sign}${Math.abs(delta)}`;
  el.statusTag.textContent = state.showingHint ? 'HINT ON' : 'SLIDE';
  el.ruleHint.textContent = state.showingHint ? getCurrentHintText() : '';
  spawnDroneForDelta(delta, false);
  renderChainStrip();
  renderBeads();
}

function checkBeadMatch() {
  if (!state.running || state.mode === 'anzan') return;
  const cur = rodValue();
  if (cur !== state.targetVal) return;

  const elapsed = performance.now() - state.stepStartedAt;
  state.totalStepMs += elapsed;
  state.hits += 1;
  state.attempts += 1;

  const hyperMult = state.hyper >= 100 ? 2 : 1;
  const speedBonus = elapsed < 1800 ? 40 : elapsed < 3200 ? 20 : 10;
  const stepPts = (100 + speedBonus) * state.combo * hyperMult;
  state.score += stepPts;
  state.combo = Math.min(12, state.combo + 1);
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  state.comboTimer = 1;
  state.hyper = Math.min(100, state.hyper + (elapsed < 2200 ? 14 : 8));

  if (state.mode === 'endless') {
    const snap = elapsed < 1800;
    state.endlessCount += 1;
    state.cleared = state.endlessCount;
    state.lastConfirmedVal = cur;
    state.endlessHistory.push(state.currentDelta);
    if (state.endlessHistory.length > 4) state.endlessHistory.shift();

    let bossCleared = false;
    let bonusPts = stepPts;
    if (arena.bossHp > 0) {
      arena.bossHp -= 1;
      if (arena.bossHp <= 0) {
        bossCleared = true;
        const bossBonus = 500 * state.combo;
        state.score += bossBonus;
        bonusPts += bossBonus;
        state.lives = Math.min(3, state.lives + 1);
        playClear();
      } else {
        playSuccess(true);
      }
    } else {
      playSuccess(state.hyper >= 100);
    }

    fireLaserAtDrone(bonusPts, snap, bossCleared);
    nextEndlessStep();
    updateHUD();
    return;
  }

  state.stepIdx += 1;
  state.showingHint = state.mode === 'zen';

  if (state.stepIdx >= state.seq.length) {
    state.cleared += 1;
    checkAbacusStageProgress();
    const clearBonus = 200 * state.combo;
    state.score += clearBonus;
    fireLaserAtDrone(stepPts + clearBonus, elapsed < 1800, true);
    playClear();
    el.promptVal.textContent = `✓ ${cur}`;
    el.promptVal.classList.remove('is-sub');
    el.statusTag.textContent = 'CLEARED!';
    el.ruleHint.textContent = '';
    renderChainStrip();
    updateHUD();
    setTimeout(() => {
      if (state.running && !state.paused) startNewSequence();
    }, 520);
    return;
  }

  state.lastConfirmedVal = cur;
  fireLaserAtDrone(stepPts, elapsed < 1800, false);
  playSuccess(state.hyper >= 100);
  state.targetVal += state.seq[state.stepIdx];
  state.stepStartedAt = performance.now();
  showBeadPrompt();
  updateHUD();
}

function startFlashAnzan(stage) {
  state.anzanPhase = 'flash';
  state.anzanInput = '';
  el.valBig.textContent = '—';
  el.frame.classList.add('is-dimmed');
  el.chainStrip.replaceChildren();
  el.promptVal.classList.add('is-flash');
  el.statusTag.textContent = 'WATCH';

  const totalSum = state.seq.reduce((a, b) => a + b, 0);
  state.targetVal = totalSum;

  let i = 0;
  const showNext = () => {
    if (!state.running || state.paused) return;
    if (i >= state.seq.length) {
      state.anzanPhase = 'answer';
      state.stepStartedAt = performance.now();
      el.promptBadge.textContent = 'TOTAL?';
      el.promptVal.classList.remove('is-flash', 'is-sub');
      el.promptVal.textContent = 'Enter sum';
      el.valBig.textContent = '0';
      el.statusTag.textContent = 'ANSWER';
      renderChainStrip();
      return;
    }
    const n = state.seq[i];
    el.promptBadge.textContent = `FLASH ${i + 1}/${state.seq.length}`;
    el.promptVal.classList.toggle('is-sub', n < 0);
    el.promptVal.textContent = `${i > 0 && n >= 0 ? '+' : ''}${n}`;
    playTone(n >= 0 ? 640 : 420, 0.055, 'triangle', 0.08);
    i += 1;
    state.flashTimer = setTimeout(() => {
      el.promptVal.textContent = ' ';
      state.flashTimer = setTimeout(showNext, 140);
    }, stage.flashMs);
  };

  state.flashTimer = setTimeout(showNext, 350);
}

function submitAnzan() {
  if (!state.running || state.mode !== 'anzan' || state.anzanPhase !== 'answer') return;
  const guess = Number(state.anzanInput || '0');
  state.attempts += 1;
  const elapsed = performance.now() - state.stepStartedAt;
  state.totalStepMs += elapsed;

  if (guess === state.targetVal) {
    state.hits += 1;
    state.cleared += 1;
    checkAbacusStageProgress();
    const pts = (250 + (elapsed < 2800 ? 100 : 0)) * state.combo * (state.hyper >= 100 ? 2 : 1);
    state.score += pts;
    state.combo = Math.min(12, state.combo + 1);
    if (state.combo > state.maxCombo) state.maxCombo = state.combo;
    state.comboTimer = 1;
    state.hyper = Math.min(100, state.hyper + 20);
    playClear();
    el.promptVal.textContent = `✓ ${state.targetVal}`;
    el.statusTag.textContent = 'EXACT!';
    el.frame.classList.remove('is-dimmed');
    setRodsFromValue(state.targetVal);
    updateHUD();
    setTimeout(() => {
      if (state.running && !state.paused) startNewSequence();
    }, 850);
    return;
  }

  playMiss();
  state.combo = 1;
  state.comboTimer = 0;
  state.hyper = Math.max(0, state.hyper - 25);
  state.lives -= 1;
  el.promptVal.textContent = `Was ${state.targetVal}`;
  el.statusTag.textContent = 'MISS';
  el.frame.classList.remove('is-dimmed');
  setRodsFromValue(state.targetVal);
  updateHUD();

  if (state.lives <= 0) {
    setTimeout(endRun, 900);
  } else {
    setTimeout(() => {
      if (state.running && !state.paused) startNewSequence();
    }, 1050);
  }
}

function startRun() {
  ensureAudio();
  clearTimeout(state.flashTimer);
  const st = STAGES[state.stageIdx];
  const rodsToBuild = state.mode === 'endless' ? 3 : st.rods;
  buildAbacusFrame(rodsToBuild);
  el.stageBtn.textContent = state.mode === 'endless' ? '♾ Endless' : `${st.code} · ${st.name}`;
  el.tierLbl.textContent = state.mode === 'endless' ? '♾ ENDLESS TALLY' : st.tier;

  state.running = true;
  state.paused = false;
  state.score = 0;
  state.lives = state.mode === 'zen' ? 99 : 3;
  state.combo = 1;
  state.maxCombo = 1;
  state.comboTimer = 0;
  state.hyper = 0;
  state.cleared = 0;
  state.stagePassedThisRun = false;
  state.attempts = 0;
  state.hits = 0;
  state.totalStepMs = 0;
  state.lastConfirmedVal = 0;
  state.currentDelta = 0;
  state.endlessHistory = [];
  state.endlessCount = 0;
  arena.drone = null;
  arena.bossHp = 0;
  arena.lasers = [];
  arena.particles = [];
  arena.rings = [];
  arena.floats = [];
  resizeArena();

  el.overlay.hidden = true;
  updateModeUI();
  updateHUD();
  if (state.mode === 'endless') {
    setRodsFromValue(0);
    nextEndlessStep();
  } else {
    startNewSequence();
  }

  clearInterval(state.comboTick);
  state.comboTick = setInterval(() => {
    if (!state.running || state.paused) return;
    if (state.comboTimer > 0) {
      state.comboTimer = Math.max(0, state.comboTimer - 0.018);
      if (state.comboTimer === 0 && state.combo > 1) state.combo = Math.max(1, state.combo - 1);
    }
    if (state.hyper >= 100) state.hyper = Math.max(0, state.hyper - 0.45);
    el.comboFill.style.transform = `scaleX(${state.comboTimer.toFixed(3)})`;
    el.hyperFill.style.transform = `scaleX(${(state.hyper / 100).toFixed(3)})`;
    el.comboVal.textContent = `${state.combo}×`;
  }, 100);
}

async function submitScoreToLeaderboard() {
  if (state.mode === 'zen' || state.score <= 0) return;
  const boardKey = state.mode === 'anzan' ? 'anzan' : 'blitz';
  try {
    await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        game_id: 'abacus_jusan',
        board_key: boardKey,
        score: Math.round(state.score),
        meta: {
          stage: STAGES[state.stageIdx].code,
          cleared: state.cleared,
          max_combo: state.maxCombo,
        },
      }),
    });
  } catch {
    // Offline or not logged in; local best is still persisted
  }
}

function endRun() {
  state.running = false;
  state.paused = false;
  clearTimeout(state.flashTimer);
  clearInterval(state.comboTick);

  if (state.score > state.bestScore && state.mode !== 'zen') {
    state.bestScore = state.score;
    localStorage.setItem(BEST_KEY, String(state.bestScore));
  }

  const acc = state.attempts > 0 ? Math.round((state.hits / state.attempts) * 100) : 0;
  const avgSec = state.hits > 0 ? `${(state.totalStepMs / state.hits / 1000).toFixed(1)}s` : '—';
  const rank = state.score >= 8000 ? 'S+' : state.score >= 4500 ? 'S' : state.score >= 2200 ? 'A' : state.score >= 900 ? 'B' : 'C';

  el.finishBtn.hidden = true;
  el.ovBadge.textContent = state.mode === 'anzan'
    ? 'FLASH ANZAN COMPLETE'
    : state.mode === 'endless'
      ? `ENDLESS TALLY · FINAL ${state.lastConfirmedVal.toLocaleString()}`
      : 'JUSAN RUN COMPLETE';
  el.ovTitle.textContent = '🧮 RUN FINISHED';
  el.ovDesc.textContent = 'Pick another stage or mode to push your bead speed and mental visualization.';
  el.stScore.textContent = state.score.toLocaleString();
  el.stRank.textContent = rank;
  el.stCombo.textContent = `${state.maxCombo}×`;
  el.stFast.textContent = avgSec;
  el.stAcc.textContent = `${acc}%`;
  el.stExtra.textContent = String(state.cleared);
  el.ovStats.hidden = false;
  el.playBtn.textContent = '▶ PLAY AGAIN';
  el.overlay.hidden = false;

  updateHUD();
  submitScoreToLeaderboard();
}

function openOverlay() {
  state.running = false;
  state.paused = false;
  clearTimeout(state.flashTimer);
  clearInterval(state.comboTick);
  el.ovStats.hidden = true;
  el.ovBadge.textContent = 'NEON 5+4 BUS ENCODER';
  el.ovTitle.textContent = '⚡ NEON ENCODER';
  el.playBtn.textContent = '▶ LAUNCH ENCODER';
  el.overlay.hidden = false;
}


// ---------------- Synthwave Abacus Shooter Arena (60fps Canvas) ----------------
const arenaCtx = el.arena ? el.arena.getContext('2d') : null;
const ARENA_COLORS = ['#18E6FF', '#FF33B8', '#5EFF5A', '#FFE44D', '#B05CFF'];
const arena = {
  w: 760,
  h: 240,
  t: 0,
  lastTs: 0,
  shake: 0,
  flash: 0,
  flashColor: '#18E6FF',
  turretX: 380,
  turretRecoil: 0,
  stars: Array.from({ length: 42 }, () => ({
    x: Math.random(),
    y: Math.random(),
    s: 0.6 + Math.random() * 1.6,
    v: 0.08 + Math.random() * 0.22,
  })),
  drone: null,       // Active falling drone or boss
  bossHp: 0,
  bossMaxHp: 0,
  lasers: [],
  particles: [],
  rings: [],
  floats: [],
};

function resizeArena() {
  if (!el.arena || !el.arenaWrap) return;
  const r = el.arenaWrap.getBoundingClientRect();
  if (r.width < 20 || r.height < 20) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  arena.w = Math.round(r.width);
  arena.h = Math.round(r.height);
  el.arena.width = Math.round(arena.w * dpr);
  el.arena.height = Math.round(arena.h * dpr);
  if (arenaCtx) arenaCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawnArenaParticles(x, y, color, count = 24, speed = 220) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const spd = speed * (0.35 + Math.random() * 0.85);
    arena.particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.42 + Math.random() * 0.32,
      maxLife: 0.74,
      size: 2.2 + Math.random() * 3.4,
      color,
    });
  }
}

function spawnArenaFloat(x, y, text, color = '#FFE44D', size = 18) {
  arena.floats.push({ x, y, text, color, size, life: 0.95, maxLife: 0.95 });
}

function spawnBeadPulse() {
  const tx = arena.turretX;
  const ty = arena.h - 24;
  spawnArenaParticles(tx, ty, state.hyper >= 100 ? '#FFE44D' : '#18E6FF', 6, 95);
  arena.turretRecoil = Math.min(6, arena.turretRecoil + 2.5);
}

function spawnDroneForDelta(delta, isBoss = false) {
  const pad = 74;
  const laneX = isBoss
    ? arena.w * 0.5
    : pad + Math.random() * Math.max(40, arena.w - pad * 2);
  const sign = (state.mode === 'endless' && state.endlessCount === 0 && delta >= 0) || (state.mode !== 'endless' && state.stepIdx === 0 && delta >= 0)
    ? ''
    : (delta >= 0 ? '+' : '−');
  const label = `${sign}${Math.abs(delta)}`;

  // Gentle arcade speed curve: easy at start, thrilling as streak climbs
  const wave = state.mode === 'endless' ? state.endlessCount : state.cleared * 4 + state.stepIdx;
  const baseSpeed = isBoss
    ? Math.min(24, 11 + wave * 0.14)
    : Math.min(46, 15 + wave * 0.55);

  if (isBoss && arena.bossHp <= 0) {
    arena.bossMaxHp = 3;
    arena.bossHp = 3;
  }

  arena.drone = {
    x: laneX,
    y: isBoss ? 62 : 54,
    label,
    delta,
    isBoss,
    speed: baseSpeed,
    color: isBoss ? '#FF33B8' : (delta < 0 ? '#FF5E8A' : ARENA_COLORS[wave % ARENA_COLORS.length]),
    wobble: Math.random() * Math.PI * 2,
    radius: isBoss ? 34 : 24,
  };
}

function fireLaserAtDrone(pts, snap = false, bossCleared = false) {
  const d = arena.drone;
  const tx = d ? d.x : arena.w * 0.5;
  const ty = d ? d.y : arena.h * 0.42;
  const sx = arena.turretX;
  const sy = arena.h - 24;
  const beamColor = state.hyper >= 100 ? '#FFE44D' : (d ? d.color : '#18E6FF');

  arena.lasers.push({ x0: sx, y0: sy, x1: tx, y1: ty, color: beamColor, life: 0.24, maxLife: 0.24, width: bossCleared ? 10 : 6 });
  arena.rings.push({ x: tx, y: ty, r: 8, maxR: bossCleared ? 110 : 64, color: beamColor, life: 0.36, maxLife: 0.36 });
  spawnArenaParticles(tx, ty, beamColor, bossCleared ? 42 : 24, bossCleared ? 300 : 210);
  arena.turretRecoil = bossCleared ? 12 : 8;
  arena.shake = Math.max(arena.shake, bossCleared ? 11 : (snap ? 7 : 4.5));
  arena.flash = bossCleared ? 0.35 : 0.14;
  arena.flashColor = beamColor;

  const tag = bossCleared ? `BOSS CLEAR! +${pts}` : (snap ? `SNAP! +${pts}` : `+${pts}`);
  spawnArenaFloat(tx, Math.max(46, ty - 14), tag, bossCleared ? '#5EFF5A' : '#FFE44D', bossCleared ? 21 : 17);
  if (!d || !d.isBoss || bossCleared) {
    arena.drone = null;
  }
}

function handleDroneBreach() {
  const d = arena.drone;
  if (!d) return;
  const bx = d.x;
  const by = arena.h - 30;
  arena.drone = null;
  arena.bossHp = 0;
  arena.shake = 13;
  arena.flash = 0.42;
  arena.flashColor = '#FF3366';
  arena.rings.push({ x: bx, y: by, r: 10, maxR: 95, color: '#FF3366', life: 0.42, maxLife: 0.42 });
  spawnArenaParticles(bx, by, '#FF3366', 32, 240);
  playMiss();

  if (state.mode === 'zen') {
    spawnArenaFloat(bx, by - 16, 'SHIELD SAFE', '#18E6FF', 16);
    setRodsFromValue(state.targetVal);
    if (state.mode === 'zen') checkBeadMatch();
    return;
  }

  state.lives -= 1;
  state.combo = 1;
  state.comboTimer = 0;
  state.hyper = Math.max(0, state.hyper - 30);
  state.attempts += 1;
  spawnArenaFloat(bx, by - 18, `SHIELD HIT! BOARD ZEROED (was ${state.targetVal})`, '#FF5E8A', 16);

  // Zero out the abacus and recompute fresh sums from 0 so the board is always cleanly computable
  setRodsFromValue(0);
  state.lastConfirmedVal = 0;
  if (state.mode === 'endless') {
    state.endlessHistory = [];
  }
  updateHUD();

  if (state.lives <= 0) {
    setTimeout(endRun, 550);
    return;
  }

  if (state.mode === 'endless') {
    nextEndlessStep();
  } else {
    startNewSequence();
  }
}

function drawArena(ts) {
  requestAnimationFrame(drawArena);
  if (!arenaCtx) return;
  const dt = arena.lastTs ? Math.min(0.05, (ts - arena.lastTs) / 1000) : 0.016;
  arena.lastTs = ts;
  arena.t += dt;

  const w = arena.w;
  const h = arena.h;
  const ctx = arenaCtx;
  const isHyper = state.hyper >= 100;
  const shieldY = h - 26;

  // Update simulation
  if (state.running && !state.paused && state.mode !== 'anzan' && arena.drone) {
    const slowMult = (isHyper ? 0.52 : 1.0) * (state.showingHint ? 0.35 : 1.0);
    arena.drone.wobble += dt * 3.2;
    arena.drone.y += arena.drone.speed * slowMult * dt;
    if (arena.drone.y + arena.drone.radius >= shieldY) {
      handleDroneBreach();
    }
  }

  // Smooth turret tracking toward active drone
  const targetTurretX = arena.drone ? arena.drone.x : w * 0.5;
  arena.turretX += (targetTurretX - arena.turretX) * Math.min(1, dt * 10);
  arena.turretRecoil = Math.max(0, arena.turretRecoil - dt * 36);
  arena.shake = Math.max(0, arena.shake - dt * 32);
  arena.flash = Math.max(0, arena.flash - dt * 1.8);

  ctx.save();
  if (arena.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * arena.shake * 1.6, (Math.random() - 0.5) * arena.shake * 1.6);
  }

  // Background sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, isHyper ? '#1D0936' : '#09071A');
  grad.addColorStop(1, isHyper ? '#3B0F54' : '#160E35');
  ctx.fillStyle = grad;
  ctx.fillRect(-16, -16, w + 32, h + 32);

  // Scrolling starfield
  ctx.fillStyle = 'rgba(220, 240, 255, 0.55)';
  for (const s of arena.stars) {
    s.y += s.v * dt * (isHyper ? 2.4 : 1);
    if (s.y > 1) { s.y = 0; s.x = Math.random(); }
    ctx.fillRect(s.x * w, s.y * h, s.s, s.s);
  }

  // Synthwave perspective floor grid
  ctx.strokeStyle = isHyper ? 'rgba(255, 228, 77, 0.24)' : 'rgba(176, 92, 255, 0.20)';
  ctx.lineWidth = 1;
  const horizon = h * 0.34;
  const scroll = (arena.t * (isHyper ? 52 : 24)) % 28;
  for (let y = horizon; y < h; y += 22) {
    const yy = y + (scroll * ((y - horizon) / Math.max(1, h - horizon)));
    if (yy > h) continue;
    ctx.beginPath();
    ctx.moveTo(0, yy);
    ctx.lineTo(w, yy);
    ctx.stroke();
  }
  const cols = 10;
  for (let i = -cols; i <= cols; i++) {
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + i * 24, horizon);
    ctx.lineTo(w * 0.5 + i * 110, h);
    ctx.stroke();
  }

  // Shield barrier line
  ctx.strokeStyle = isHyper ? 'rgba(255, 228, 77, 0.78)' : 'rgba(24, 230, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, shieldY);
  ctx.lineTo(w - 14, shieldY);
  ctx.stroke();

  // Draw active drone / boss
  if (arena.drone && state.mode !== 'anzan') {
    const d = arena.drone;
    const dx = d.x + Math.sin(d.wobble) * (d.isBoss ? 14 : 6);
    const dy = d.y;
    const r = d.radius;
    const danger = Math.max(0, Math.min(1, (dy - 36) / Math.max(1, shieldY - r - 36)));

    // Faint lock-on laser sight from turret
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = danger > 0.72 ? 'rgba(255, 51, 102, 0.55)' : 'rgba(24, 230, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(arena.turretX, h - 24);
    ctx.lineTo(dx, dy + r);
    ctx.stroke();
    ctx.restore();

    // Outer glow + polygon hull
    ctx.save();
    ctx.translate(dx, dy);
    ctx.shadowColor = d.color;
    ctx.shadowBlur = d.isBoss ? 22 : 14;
    ctx.fillStyle = 'rgba(13, 10, 34, 0.92)';
    ctx.strokeStyle = danger > 0.78 ? '#FF3366' : d.color;
    ctx.lineWidth = d.isBoss ? 3.5 : 2.5;
    const sides = d.isBoss ? 8 : 6;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
      const rx = Math.cos(a) * (d.isBoss ? r * 1.45 : r * 1.32);
      const ry = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Operation text inside drone
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${d.isBoss ? 22 : 19}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.label, 0, 1);

    // Boss HP bar
    if (d.isBoss && arena.bossMaxHp > 0) {
      const bw = 72;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(-bw / 2, -r - 12, bw, 6);
      ctx.fillStyle = '#FF33B8';
      ctx.fillRect(-bw / 2, -r - 12, bw * (arena.bossHp / arena.bossMaxHp), 6);
    }
    ctx.restore();
  }

  // Turret railgun at bottom
  const tx = arena.turretX;
  const ty = h - 18 + arena.turretRecoil * 0.5;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.shadowColor = isHyper ? '#FFE44D' : '#18E6FF';
  ctx.shadowBlur = 12;
  ctx.fillStyle = isHyper ? '#FFE44D' : '#18E6FF';
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(14, 6);
  ctx.lineTo(-14, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Lasers
  for (let i = arena.lasers.length - 1; i >= 0; i--) {
    const l = arena.lasers[i];
    l.life -= dt;
    if (l.life <= 0) { arena.lasers.splice(i, 1); continue; }
    const a = l.life / l.maxLife;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.shadowColor = l.color;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = l.color;
    ctx.lineWidth = l.width * a;
    ctx.beginPath();
    ctx.moveTo(l.x0, l.y0);
    ctx.lineTo(l.x1, l.y1);
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, l.width * a * 0.4);
    ctx.stroke();
    ctx.restore();
  }

  // Shockwave rings
  for (let i = arena.rings.length - 1; i >= 0; i--) {
    const rg = arena.rings[i];
    rg.life -= dt;
    if (rg.life <= 0) { arena.rings.splice(i, 1); continue; }
    const p = 1 - rg.life / rg.maxLife;
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = 3 * (1 - p);
    ctx.beginPath();
    ctx.arc(rg.x, rg.y, rg.r + (rg.maxR - rg.r) * p, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Particles
  for (let i = arena.particles.length - 1; i >= 0; i--) {
    const pt = arena.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { arena.particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.96;
    pt.vy *= 0.96;
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
    ctx.restore();
  }

  // Floating score popups
  for (let i = arena.floats.length - 1; i >= 0; i--) {
    const fl = arena.floats[i];
    fl.life -= dt;
    fl.y -= 28 * dt;
    if (fl.life <= 0) { arena.floats.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = Math.min(1, (fl.life / fl.maxLife) * 1.4);
    ctx.font = `900 ${fl.size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.fillStyle = fl.color;
    ctx.shadowColor = fl.color;
    ctx.shadowBlur = 10;
    ctx.fillText(fl.text, fl.x, fl.y);
    ctx.restore();
  }

  // Screen impact flash
  if (arena.flash > 0.01) {
    ctx.save();
    ctx.globalAlpha = arena.flash;
    ctx.fillStyle = arena.flashColor;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  ctx.restore();
}

// ---------------- Event Bindings ----------------
el.playBtn.addEventListener('click', startRun);
el.stageBtn.addEventListener('click', openOverlay);
el.restartBtn.addEventListener('click', startRun);

el.pickBeads.addEventListener('click', () => { state.mode = 'beads'; updateModeUI(); });
el.pickEndless.addEventListener('click', () => { state.mode = 'endless'; updateModeUI(); });
el.pickAnzan.addEventListener('click', () => { state.mode = 'anzan'; updateModeUI(); });
el.pickZen.addEventListener('click', () => { state.mode = 'zen'; updateModeUI(); });
el.finishBtn.addEventListener('click', () => { if (state.running && state.mode === 'endless') endRun(); });

el.soundBtn.addEventListener('click', () => {
  state.soundOn = !state.soundOn;
  localStorage.setItem(SOUND_KEY, state.soundOn ? '1' : '0');
  el.soundBtn.textContent = state.soundOn ? '🔊' : '🔇';
  el.soundBtn.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
});

el.hintBtn.addEventListener('click', () => {
  if (!state.running || state.mode === 'anzan') return;
  state.showingHint = !state.showingHint;
  el.statusTag.textContent = state.showingHint ? 'HINT SLOW' : (state.mode === 'endless' ? 'TALLY' : 'SLIDE');
  el.ruleHint.textContent = state.showingHint ? getCurrentHintText() : '';
  renderBeads();
});

el.clrBtn.addEventListener('click', () => {
  if (state.mode === 'anzan') {
    state.anzanInput = '';
    el.valBig.textContent = '0';
    return;
  }
  playClack(true);
  if (!state.running) {
    setRodsFromValue(0);
    return;
  }
  const cur = rodValue();
  if (cur !== state.lastConfirmedVal) {
    // 1st Clear: restore exact pre-step board setup so the current sum is immediately computable
    setRodsFromValue(state.lastConfirmedVal);
    el.statusTag.textContent = 'RESTORED';
  } else {
    // 2nd Clear (or already at baseline): zero board to 0 and recompute fresh sums from 0
    setRodsFromValue(0);
    state.lastConfirmedVal = 0;
    if (state.mode === 'endless') {
      state.endlessHistory = [];
      nextEndlessStep();
    } else {
      startNewSequence();
    }
    el.statusTag.textContent = 'ZEROED';
  }
});

el.pauseBtn.addEventListener('click', () => {
  if (!state.running) return;
  state.paused = !state.paused;
  el.pauseBtn.textContent = state.paused ? '▶' : '⏸';
  el.statusTag.textContent = state.paused ? 'PAUSED' : (state.mode === 'anzan' ? 'ANZAN' : 'SLIDE');
});

el.guideBtn.addEventListener('click', () => { el.modal.hidden = false; });
el.ovGuideBtn.addEventListener('click', () => { el.modal.hidden = false; });
el.modalClose.addEventListener('click', () => { el.modal.hidden = true; });
el.modal.addEventListener('click', (e) => {
  if (e.target === el.modal) el.modal.hidden = true;
});

el.padGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn || state.mode !== 'anzan' || state.anzanPhase !== 'answer') return;
  if (btn.dataset.digit !== undefined) {
    if (state.anzanInput.length < 5) state.anzanInput += btn.dataset.digit;
    el.valBig.textContent = state.anzanInput || '0';
  } else if (btn.dataset.act === 'back') {
    state.anzanInput = state.anzanInput.slice(0, -1);
    el.valBig.textContent = state.anzanInput || '0';
  } else if (btn.dataset.act === 'fire') {
    submitAnzan();
  }
});

window.addEventListener('keydown', (e) => {
  if (!el.modal.hidden && e.key === 'Escape') {
    el.modal.hidden = true;
    return;
  }
  if (!state.running) return;
  const k = e.key.toLowerCase();
  if (k === 'p') {
    el.pauseBtn.click();
    return;
  }
  if (k === 'c') {
    el.clrBtn.click();
    return;
  }
  if (k === 'h' && state.mode !== 'anzan') {
    el.hintBtn.click();
    return;
  }
  if (state.mode !== 'anzan' && !state.paused) {
    if (e.key === 'ArrowLeft' || k === 'a') {
      e.preventDefault();
      moveCursor(-1);
      return;
    }
    if (e.key === 'ArrowRight' || k === 'd') {
      e.preventDefault();
      moveCursor(1);
      return;
    }
    if (e.key === 'ArrowUp' || k === 'w') {
      e.preventDefault();
      nudgeEarth(state.cursorRod, 1);
      return;
    }
    if (e.key === 'ArrowDown' || k === 's') {
      e.preventDefault();
      nudgeEarth(state.cursorRod, -1);
      return;
    }
    if (e.key === ' ' || e.key === '5' || k === 'f') {
      e.preventDefault();
      toggleHeaven(state.cursorRod);
      return;
    }
    if (e.key >= '1' && e.key <= '4') {
      e.preventDefault();
      setEarthCount(state.cursorRod, Number(e.key));
      return;
    }
    if (e.key === '0' || k === 'z' || e.key === 'Backspace') {
      e.preventDefault();
      zeroRod(state.cursorRod);
      return;
    }
  }
  if (state.mode === 'anzan' && state.anzanPhase === 'answer') {
    if (/^[0-9]$/.test(e.key) && state.anzanInput.length < 5) {
      state.anzanInput += e.key;
      el.valBig.textContent = state.anzanInput || '0';
    } else if (e.key === 'Backspace') {
      state.anzanInput = state.anzanInput.slice(0, -1);
      el.valBig.textContent = state.anzanInput || '0';
    } else if (e.key === 'Enter') {
      submitAnzan();
    }
  }
});

window.addEventListener('resize', () => requestAnimationFrame(() => { updateBeadLift(); resizeArena(); }));

// ---------------- Init ----------------
el.soundBtn.textContent = state.soundOn ? '🔊' : '🔇';
el.soundBtn.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
renderStageGrid();
updateAbacusBadgeUI();
buildAbacusFrame(state.mode === 'endless' ? 3 : STAGES[0].rods);
updateModeUI();
updateHUD();
resizeArena();
requestAnimationFrame(drawArena);
