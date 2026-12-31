/* BURNOUT: JUSAN BLITZ — Korean-Style 1:4 Abacus (주산) & Flash Anzan Trainer.
 * Strict CSP: zero innerHTML, zero inline styles (uses CSS custom prop via setProperty only for bead travel).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

const $ = (id) => document.getElementById(id);

const BEST_KEY = 'burnout_jusan_best_v1';
const SOUND_KEY = 'burnout_jusan_sound_v1';

const STAGES = [
  { id: 0, code: 'S1', name: 'Beads (1–9)',      sub: 'Direct 1:4 slides',      rods: 3, steps: 4, kind: 'direct',    maxVal: 9,   flashMs: 1150, tier: 'S1 · DIRECT' },
  { id: 1, code: 'S2', name: '5-Friends',        sub: 'Little complements',     rods: 3, steps: 5, kind: 'friend5',   maxVal: 9,   flashMs: 1050, tier: 'S2 · 5-FRIENDS' },
  { id: 2, code: 'S3', name: '10-Friends',       sub: 'Big carry / borrow',     rods: 3, steps: 5, kind: 'friend10',  maxVal: 9,   flashMs: 950,  tier: 'S3 · 10-FRIENDS' },
  { id: 3, code: 'S4', name: 'Combo 5+10',       sub: 'Mixed double-moves',     rods: 4, steps: 6, kind: 'combo',     maxVal: 9,   flashMs: 880,  tier: 'S4 · COMBO' },
  { id: 4, code: 'S5', name: '2-Digit Jusan',    sub: 'Multi-rod 10–99',        rods: 4, steps: 5, kind: 'twodigit',  maxVal: 99,  flashMs: 820,  tier: 'S5 · 2-DIGIT' },
  { id: 5, code: 'S6', name: '3-Digit Anzan',    sub: 'Speed visualization',    rods: 5, steps: 5, kind: 'threedig',  maxVal: 499, flashMs: 740,  tier: 'S6 · 3-DIGIT' },
];

const ROD_LABELS = ['100,000s', '10,000s', '1,000s', '100s', '10s', '1s'];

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
  mode: 'beads', // 'beads' | 'endless' | 'anzan' | 'zen'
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

function playSuccess(hyper = false) {
  playTone(hyper ? 659 : 523, 0.09, 'triangle', 0.12, 0);
  playTone(hyper ? 987 : 784, 0.13, 'triangle', 0.12, 0.06);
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

  if (stage.kind === 'twodigit') {
    const first = randInt(12, 85);
    seq.push(first);
    running = first;
    for (let i = 1; i < stage.steps; i++) {
      const canSub = running > 20 && Math.random() < 0.42;
      const d = canSub ? -randInt(11, Math.min(49, running - 5)) : randInt(11, 59);
      seq.push(d);
      running += d;
    }
    return seq;
  }

  if (stage.kind === 'threedig') {
    const first = randInt(105, 420);
    seq.push(first);
    running = first;
    for (let i = 1; i < stage.steps; i++) {
      const canSub = running > 140 && Math.random() < 0.35;
      const d = canSub ? -randInt(25, Math.min(180, running - 20)) : randInt(35, 290);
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
        for (let d = 1; d <= 9; d++) candidates.push(d);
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
  const sampleEarth = el.frame.querySelector('.ab-earth');
  const sampleBead = el.frame.querySelector('.ab-earth .ab-bead');
  if (!sampleEarth || !sampleBead) return;
  const earthH = sampleEarth.getBoundingClientRect().height;
  const beadH = sampleBead.getBoundingClientRect().height;
  // 4 stacked beads + 3 gaps of 3px + top/bottom clearance inside .ab-earth
  const travel = Math.max(18, Math.floor(earthH - (beadH * 4 + 9) - 22));
  el.frame.style.setProperty('--ab-lift', `${travel}px`);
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
  renderBeads();
  checkBeadMatch();
}

function zeroRod(r) {
  if (!state.running || state.paused || state.mode === 'anzan') return;
  if (state.rods[r] === 0) return;
  state.rods[r] = 0;
  playClack(true);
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
function renderStageGrid() {
  el.stageGrid.replaceChildren();
  STAGES.forEach((st, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tb-stage-btn${idx === state.stageIdx ? ' is-on' : ''}`;
    const b = document.createElement('b');
    b.textContent = `${st.code} · ${st.name}`;
    const sm = document.createElement('small');
    sm.textContent = st.sub;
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

  if (state.mode === 'endless') {
    el.lifeLbl.textContent = 'STREAM';
    el.lifeVal.textContent = '♾ TALLY';
  } else if (state.mode === 'zen') {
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
  const maxTotal = Math.pow(10, state.rodCount) - 1;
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

function nextEndlessStep() {
  const delta = generateEndlessDelta(state.lastConfirmedVal, state.endlessCount);
  state.currentDelta = delta;
  state.targetVal = state.lastConfirmedVal + delta;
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
  state.targetVal = state.seq[0];
  state.stepStartedAt = performance.now();
  showBeadPrompt();
}

function showBeadPrompt() {
  if (state.mode === 'endless') {
    const delta = state.currentDelta;
    el.promptBadge.textContent = `TALLY #${state.endlessCount + 1}`;
    el.promptVal.classList.toggle('is-sub', delta < 0);
    const sign = state.endlessCount === 0 && delta >= 0 ? '' : (delta >= 0 ? '+ ' : '− ');
    el.promptVal.textContent = `${sign}${Math.abs(delta)}`;
    el.statusTag.textContent = state.showingHint ? 'HINT ON' : 'TALLY';
    el.ruleHint.textContent = state.showingHint ? getCurrentHintText() : '';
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
    state.endlessCount += 1;
    state.cleared = state.endlessCount;
    state.lastConfirmedVal = cur;
    state.endlessHistory.push(state.currentDelta);
    if (state.endlessHistory.length > 6) state.endlessHistory.shift();
    if (state.endlessCount % 10 === 0) {
      state.score += 250 * state.combo;
      playClear();
    } else {
      playSuccess(state.hyper >= 100);
    }
    nextEndlessStep();
    updateHUD();
    return;
  }

  state.stepIdx += 1;
  state.showingHint = state.mode === 'zen';

  if (state.stepIdx >= state.seq.length) {
    state.cleared += 1;
    state.score += 200 * state.combo;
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
  const rodsToBuild = state.mode === 'endless' ? 6 : st.rods;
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
  state.attempts = 0;
  state.hits = 0;
  state.totalStepMs = 0;
  state.lastConfirmedVal = 0;
  state.currentDelta = 0;
  state.endlessHistory = [];
  state.endlessCount = 0;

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
  el.ovBadge.textContent = 'KOREAN-STYLE 1:4 ABACUS';
  el.ovTitle.textContent = '🧮 JUSAN BLITZ';
  el.playBtn.textContent = '▶ LAUNCH JUSAN';
  el.overlay.hidden = false;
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
  showBeadPrompt();
});

el.clrBtn.addEventListener('click', () => {
  if (state.mode === 'anzan') {
    state.anzanInput = '';
    el.valBig.textContent = '0';
    return;
  }
  playClack(true);
  setRodsFromValue(state.mode === 'endless' ? state.lastConfirmedVal : 0);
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

window.addEventListener('resize', () => requestAnimationFrame(updateBeadLift));

// ---------------- Init ----------------
el.soundBtn.textContent = state.soundOn ? '🔊' : '🔇';
el.soundBtn.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
renderStageGrid();
buildAbacusFrame(STAGES[0].rods);
updateModeUI();
updateHUD();
