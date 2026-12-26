// BURNOUT: BITS BLITZ — High-Speed Arcade Renderer, Zero-Latency Input & Pentatonic Synth Audio.
// Strict CSP compliant (zero innerHTML, zero inline script/style attributes in HTML).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import {
  LANES, NBITS, FIELD_H, DANGER_Y, MISSILE_MS,
  GAME_MODES, INPUT_MODES, COL_STAGES, RISC_OPS,
  MBO_AND, MBO_OR, MBO_XOR, MBO_SLLI, MBO_SRLI,
  createBlitzState, tickBlitz, toggleBit, clearReg, applyRiscOp,
  toggleColMaskBit, applyColOp, triggerEmpPulse, drainEvents,
  getEnabledBitMask, getTargetPacketIndex, getTierForPops, getPpm,
  comboMultiplier, speedRank, hex2, formatVal, sumFormula,
} from './bits_engine.js?v=20261216.51';

import {
  addRobotCalm, earnSharedBytes, recordBitBash, recordGameSession, mountSharedStatusPill, reportCloudGameResult,
} from './hub_economy.js?v=20261226.302';
import {
  getCrossGameDifficulty, recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.302';

const SAVE_KEY = 'burnout_bits_blitz_v1';

// Vibrant lane & bit-key neon palette (bits 7..0)
const KEY_COLORS = ['#FF33B8', '#FF4F7B', '#FF8C24', '#FFE44D', '#B6FF2E', '#2DFF7A', '#18E6FF', '#B05CFF'];
const LANE_COLORS = ['#FF33B8', '#18E6FF', '#5EFF5A', '#FFE44D', '#B05CFF'];
const KEY_HINTS = ['8', '7', '6', '5', '4', '3', '2', '1']; // index = bit 0..7 -> key '8'..'1'
const COL_OP_META = [
  { bit: MBO_AND,  mn: 'and',  sub: 'clear',   color: '#FF8C24' },
  { bit: MBO_OR,   mn: 'or',   sub: 'set',     color: '#B6FF2E' },
  { bit: MBO_XOR,  mn: 'xor',  sub: 'flip',    color: '#FF33B8' },
  { bit: MBO_SLLI, mn: 'slli', sub: 'x7 << 1', color: '#18E6FF' },
  { bit: MBO_SRLI, mn: 'srli', sub: 'x7 >> 1', color: '#2DFF7A' },
];

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function addStressRelief(pts, label = '') {
  addRobotCalm(pts, 'bits_blitz', label);
}

function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    return {
      mode: Object.values(GAME_MODES).includes(raw.mode) ? raw.mode : GAME_MODES.BLITZ,
      inputMode: Object.values(INPUT_MODES).includes(raw.inputMode) ? raw.inputMode : INPUT_MODES.KEYS,
      isHex: !!raw.isHex,
      closestOnly: !!raw.closestOnly,
      colStage: Math.max(0, Math.min(4, raw.colStage | 0)),
      sound: raw.sound !== false,
      best: {
        blitz: (raw.best && raw.best.blitz) | 0,
        rush:  (raw.best && raw.best.rush) | 0,
        zen:   (raw.best && raw.best.zen) | 0,
      },
      bestCombo: raw.bestCombo | 0,
      fastestMs: raw.fastestMs | 0,
    };
  } catch {
    return {
      mode: GAME_MODES.BLITZ,
      inputMode: INPUT_MODES.KEYS,
      isHex: false,
      closestOnly: false,
      colStage: 0,
      sound: true,
      best: { blitz: 0, rush: 0, zen: 0 },
      bestCombo: 0,
      fastestMs: 0,
    };
  }
}

function persistSave(s) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch {}
}

// ---------- Pentatonic Arcade Synth Audio Engine ----------
function createSynthAudio() {
  let ctx = null, master = null, noiseBuf = null, enabled = true;
  // C-major pentatonic scale spanning 2 octaves (bits 0..7 map left-to-right melodically!)
  const BIT_NOTES = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51];
  const COMBO_SCALE = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66, 1318.51, 1567.98, 1760.00];

  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.22;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let x = 0x1234567;
      for (let i = 0; i < data.length; i++) {
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        data[i] = ((x >>> 0) / 4294967296) * 2 - 1;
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

  function noise(dur, freq, vol, delay = 0) {
    const c = ensure(); if (!c || !noiseBuf) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noiseBuf;
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.2), t + dur);
    flt.Q.value = 1.1;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  return {
    set(v) { enabled = !!v; if (enabled) ensure(); },
    get on() { return enabled; },
    flip(bit, on) {
      const f = BIT_NOTES[7 - (bit & 7)];
      if (on) {
        tone('triangle', f, f * 1.06, 0.075, 0.42);
        tone('sine', f * 2, f * 2.02, 0.045, 0.14);
      } else {
        tone('sine', f * 0.75, f * 0.65, 0.06, 0.25);
      }
    },
    reject() {
      tone('sawtooth', 165, 110, 0.09, 0.28);
    },
    fire(isChain) {
      if (isChain) {
        tone('sawtooth', 1600, 520, 0.12, 0.28);
        tone('triangle', 2200, 980, 0.09, 0.2, 0.02);
      } else {
        tone('sawtooth', 1180, 260, 0.14, 0.3);
        tone('sine', 660, 1320, 0.1, 0.2);
      }
    },
    pop(combo, speedGrade, wasBoss) {
      const idx = Math.min(COMBO_SCALE.length - 1, Math.max(0, (combo | 0) - 1));
      const root = COMBO_SCALE[idx];
      tone('triangle', root, root * 1.02, 0.19, 0.45);
      if (combo >= 2 || speedGrade === 'INSTANT') {
        tone('sine', root * 1.5, root * 1.52, 0.22, 0.28, 0.035);
      }
      if (combo >= 5 || speedGrade === 'INSTANT') {
        tone('sine', root * 2, root * 2.04, 0.26, 0.22, 0.07);
      }
      tone('sine', 160, 48, 0.18, 0.55);
      noise(0.14, 2800, 0.28);
      if (wasBoss) {
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        chord.forEach((f, k) => tone('triangle', f, f * 1.02, 0.34, 0.35, k * 0.055));
      }
    },
    hyperStart() {
      const notes = [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, k) => tone('sawtooth', f, f * 1.04, 0.28, 0.24, k * 0.04));
      tone('sine', 180, 42, 0.42, 0.65);
      noise(0.32, 3600, 0.35);
    },
    emp() {
      tone('sawtooth', 980, 75, 0.36, 0.45);
      tone('sine', 320, 55, 0.4, 0.6);
      noise(0.35, 2200, 0.5);
    },
    shieldHit() {
      tone('sawtooth', 260, 82, 0.34, 0.52);
      tone('square', 190, 68, 0.38, 0.34, 0.04);
      noise(0.3, 1400, 0.48);
    },
    boardClear() {
      [659.25, 783.99, 1046.5, 1318.51].forEach((f, k) => tone('sine', f, f * 1.02, 0.22, 0.28, k * 0.045));
    },
    gameOver() {
      tone('sawtooth', 340, 140, 0.42, 0.4);
      tone('square', 247, 72, 0.62, 0.32, 0.16);
      noise(0.42, 900, 0.35, 0.08);
    },
  };
}

// ---------- Main Standalone App ----------
const save = loadSave();
const audio = createSynthAudio();
audio.set(save.sound);

let state = null;
let overlayKind = 'intro'; // 'intro' | 'paused' | 'over' | 'none'
let rafId = 0, lastTs = 0, newBestFlag = false;

// VFX pools (view only)
const particles = [];
const rings = [];
const flashes = [];
const floaters = [];
const arcs = [];
const stars = Array.from({ length: 48 }, (_, i) => ({
  x: ((i * 73 + 17) % 1000) / 1000,
  y: ((i * 139 + 41) % 1000) / 1000,
  z: 0.35 + ((i * 29) % 100) / 100,
}));
let shakeAmt = 0;
let hitTint = 0;
let hyperFlash = 0;
let lastComboShown = 0;

// DOM Refs
const elBestPill = $('bb-best-pill');
const elModeBtn = $('bb-mode-btn');
const elFmtBtn = $('bb-fmt-btn');
const elSoundBtn = $('bb-sound-btn');
const elHudLife = $('bb-hud-life');
const elLifeLbl = $('bb-life-lbl');
const elLifeVal = $('bb-life-val');
const elHudCombo = $('bb-hud-combo');
const elComboVal = $('bb-combo-val');
const elPpmVal = $('bb-ppm-val');
const elComboFill = $('bb-combo-fill');
const elTierLbl = $('bb-tier-lbl');
const elScoreVal = $('bb-score-val');
const elHyperWrap = $('bb-hyper-wrap');
const elHyperFill = $('bb-hyper-fill');
const elHyperLbl = $('bb-hyper-lbl');
const elStage = $('bb-stage');
const canvas = $('bb-canvas');
const ctx = canvas.getContext('2d');
const elOverlay = $('bb-overlay');
const elOvBadge = $('bb-ov-badge');
const elOvTitle = $('bb-ov-title');
const elOvDesc = $('bb-ov-desc');
const elOvStats = $('bb-ov-stats');
const elPlayBtn = $('bb-play-btn');
const elRegVal = $('bb-reg-val');
const elRegHex = $('bb-reg-hex');
const elRegSum = $('bb-reg-sum');
const elEmpBtn = $('bb-emp-btn');
const elEmpCnt = $('bb-emp-cnt');
const elClrBtn = $('bb-clr-btn');
const elKeysDeck = $('bb-keys-deck');
const elKeysGrid = $('bb-keys-grid');
const elRiscDeck = $('bb-risc-deck');
const elRiscGrid = $('bb-risc-grid');
const elColDeck = $('bb-col-deck');
const elColStages = $('bb-col-stages');
const elColRule = $('bb-col-rule');
const elColMatrix = $('bb-col-matrix');
const elColOps = $('bb-col-ops');
const elTargetBtn = $('bb-target-btn');
const elPauseBtn = $('bb-pause-btn');
const elRestartBtn = $('bb-restart-btn');

const modePickBtns = {
  [GAME_MODES.BLITZ]: $('bb-pick-blitz'),
  [GAME_MODES.RUSH]:  $('bb-pick-rush'),
  [GAME_MODES.ZEN]:   $('bb-pick-zen'),
};
const inputSegBtns = {
  [INPUT_MODES.KEYS]: $('bb-in-keys'),
  [INPUT_MODES.RISC]: $('bb-in-risc'),
  [INPUT_MODES.COL]:  $('bb-in-col'),
};

// ---------- Build Input Controls Once ----------
const keyEls = [];
for (let b = 7; b >= 0; b--) {
  const btn = h('button', 'bb-key' + (b >= 4 ? ' hi-nib' : ' lo-nib'));
  btn.type = 'button';
  btn.dataset.bit = String(b);
  btn.style.setProperty('--kc', KEY_COLORS[7 - b]);
  const wEl = h('span', 'bb-key-w', String(1 << b));
  const vEl = h('span', 'bb-key-v', '0');
  const kEl = h('span', 'bb-key-k', '[' + KEY_HINTS[b] + ']');
  btn.append(wEl, vEl, kEl);
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!state || overlayKind !== 'none') return;
    toggleBit(state, b);
    processEvents();
    syncHud();
  });
  btn._wEl = wEl;
  btn._vEl = vEl;
  keyEls[b] = btn;
  elKeysGrid.append(btn);
}

for (const op of RISC_OPS) {
  const btn = h('button', 'bb-op-btn');
  btn.type = 'button';
  btn.style.setProperty('--kc', op.color);
  btn.append(h('b', null, op.mn), h('small', null, op.sub));
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!state || overlayKind !== 'none') return;
    applyRiscOp(state, op.id);
    processEvents();
    syncHud();
  });
  elRiscGrid.append(btn);
}

// Column-ops controls
const colStageBtns = [];
for (const st of COL_STAGES) {
  const btn = h('button', 'bb-col-st', st.name);
  btn.type = 'button';
  btn.addEventListener('click', () => {
    save.colStage = st.id;
    persistSave(save);
    if (state && save.inputMode === INPUT_MODES.COL && overlayKind === 'none') startRun();
    else syncInputDeck();
  });
  colStageBtns.push(btn);
  elColStages.append(btn);
}

const colSeedCells = [], colMaskCells = [], colResCells = [];
const colSeedRow = h('div', 'bb-col-row');
const colSeedLab = h('span', 'bb-col-rlab', 'x6 0');
colSeedRow.append(colSeedLab);
const colMaskRow = h('div', 'bb-col-row');
const colMaskLab = h('span', 'bb-col-rlab', 'x7 0');
colMaskRow.append(colMaskLab);
const colResRow = h('div', 'bb-col-row');
const colResLab = h('span', 'bb-col-rlab', 'x5 0');
colResRow.append(colResLab);

for (let b = 7; b >= 0; b--) {
  const sc = h('span', 'bb-col-cell', '0');
  colSeedCells[b] = sc;
  colSeedRow.append(sc);

  const mb = h('button', 'bb-col-cell is-mask', '0');
  mb.type = 'button';
  mb.style.setProperty('--kc', KEY_COLORS[7 - b]);
  mb.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!state || overlayKind !== 'none') return;
    toggleColMaskBit(state, b);
    processEvents();
    syncHud();
  });
  colMaskCells[b] = mb;
  colMaskRow.append(mb);

  const rc = h('span', 'bb-col-cell', '0');
  colResCells[b] = rc;
  colResRow.append(rc);
}
elColMatrix.append(colSeedRow, colMaskRow, colResRow);

const colOpBtns = {};
for (const op of COL_OP_META) {
  const btn = h('button', 'bb-op-btn');
  btn.type = 'button';
  btn.style.setProperty('--kc', op.color);
  btn.append(h('b', null, op.mn), h('small', null, op.sub));
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!state || overlayKind !== 'none') return;
    applyColOp(state, op.bit);
    processEvents();
    syncHud();
  });
  colOpBtns[op.bit] = btn;
  elColOps.append(btn);
}

// ---------- Canvas Resize ----------
let cw = 540, ch = 300, dpr = 1;
function resizeCanvas() {
  const rect = elStage.getBoundingClientRect();
  if (!rect.width) return;
  cw = Math.round(rect.width);
  const stageH = Math.round(rect.height || 0);
  const availH = stageH >= 240 ? Math.min(640, stageH) : Math.max(240, Math.min(600, Math.round(window.innerHeight * 0.50)));
  ch = Math.max(210, Math.round(rect.height || availH));
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
}
window.addEventListener('resize', resizeCanvas);

// ---------- Coordinate Helper ----------
function lanePos(lane, yUnit) {
  const laneW = cw / LANES;
  const cx = laneW * (lane + 0.5);
  const topPad = 24;
  const botPad = 32;
  const span = Math.max(60, ch - topPad - botPad);
  const cy = topPad + (Math.max(-60, Math.min(FIELD_H, yUnit)) / FIELD_H) * span;
  return { cx, cy, laneW };
}

// ---------- VFX Spawners ----------
function spawnExplosion(x, y, color, big = false) {
  if (reducedMotion()) return;
  flashes.push({ x, y, life: 0, max: big ? 0.34 : 0.22, r: big ? 84 : 46, color });
  rings.push({ x, y, life: 0, max: big ? 0.52 : 0.38, r0: 8, r1: big ? 96 : 58, color });
  if (big) {
    rings.push({ x, y, life: -0.06, max: 0.48, r0: 12, r1: 120, color: '#FFE44D' });
  }
  const count = big ? 34 : 18;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    const spd = (big ? 110 : 75) + Math.random() * (big ? 190 : 120);
    const kind = i % 3 === 0 ? 'star' : i % 3 === 1 ? 'ribbon' : 'spark';
    const c = i % 4 === 0 ? '#FFFFFF' : i % 5 === 0 ? '#FFE44D' : color;
    particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (big ? 45 : 22),
      life: 0,
      max: (big ? 0.65 : 0.45) + Math.random() * 0.25,
      size: (big ? 5 : 3.5) + Math.random() * 3,
      rot: Math.random() * 6.28,
      vrot: (Math.random() - 0.5) * 12,
      color: c,
      kind,
    });
  }
  while (particles.length > 260) particles.shift();
}

function fireConfettiCannons() {
  if (reducedMotion()) return;
  const palette = ['#FF33B8', '#18E6FF', '#FFE44D', '#5EFF5A', '#B05CFF', '#FFFFFF'];
  for (const side of [0, 1]) {
    const sx = side === 0 ? 18 : cw - 18;
    const sy = ch - 18;
    for (let i = 0; i < 24; i++) {
      const ang = (side === 0 ? -Math.PI * 0.36 : -Math.PI * 0.64) + (Math.random() - 0.5) * 0.55;
      const spd = 210 + Math.random() * 190;
      particles.push({
        x: sx, y: sy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        max: 0.9 + Math.random() * 0.45,
        size: 4 + Math.random() * 3,
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 16,
        color: palette[i % palette.length],
        kind: i % 2 === 0 ? 'ribbon' : 'star',
      });
    }
  }
}

function addFloater(x, y, text, color, scale = 1) {
  floaters.push({ x, y, text, color, scale, life: 0, max: 0.95 });
  if (floaters.length > 18) floaters.shift();
}

// ---------- Game Lifecycle ----------
function modeLabel(m) {
  if (m === GAME_MODES.RUSH) return '⏱ 60s Rush';
  if (m === GAME_MODES.ZEN) return '☁ Zen';
  return '⚡ Blitz';
}

function startRun() {
  state = createBlitzState({
    mode: save.mode,
    inputMode: save.inputMode,
    isHex: save.isHex,
    closestOnly: save.closestOnly,
    colStage: save.colStage,
  });
  overlayKind = 'none';
  newBestFlag = false;
  particles.length = 0;
  rings.length = 0;
  flashes.length = 0;
  floaters.length = 0;
  arcs.length = 0;
  shakeAmt = 0;
  hitTint = 0;
  hyperFlash = 0;
  lastComboShown = 0;
  lastTs = 0;
  recordGameSession('bits_blitz');
  renderOverlay();
  syncInputDeck();
  syncHud();
  ensureLoop();
}

function renderOverlay() {
  elOverlay.hidden = overlayKind === 'none';
  for (const [m, btn] of Object.entries(modePickBtns)) {
    btn.classList.toggle('is-on', save.mode === m);
  }
  if (overlayKind === 'none') return;

  if (overlayKind === 'intro') {
    elOvBadge.textContent = 'SPEED BINARY ARCADE';
    elOvTitle.textContent = '⚡ BITS BLITZ';
    elOvDesc.textContent = 'Flip neon bit keys to blast falling bytes before they breach the CPU. Chain rapid kills for 12× multipliers, Boss Bytes, & Bullet-Time Overdrive!';
    elOvStats.hidden = true;
    elPlayBtn.textContent = '▶ LAUNCH ' + (save.mode === GAME_MODES.RUSH ? '60s RUSH' : save.mode === GAME_MODES.ZEN ? 'ZEN FLOW' : 'BLITZ');
  } else if (overlayKind === 'paused') {
    elOvBadge.textContent = 'PAUSED';
    elOvTitle.textContent = '⏸ SYSTEM HELD';
    elOvDesc.textContent = 'Take a breath — your combo and Hyperclock charge are frozen right where you left them.';
    elOvStats.hidden = true;
    elPlayBtn.textContent = '▶ RESUME';
  } else if (overlayKind === 'over' && state) {
    const ppm = getPpm(state);
    const rank = speedRank(state.score, state.maxCombo, ppm);
    elOvBadge.textContent = newBestFlag ? '🏆 NEW PERSONAL BEST!' : (state.overReason || 'RUN COMPLETE');
    elOvTitle.textContent = state.mode === GAME_MODES.RUSH ? '⏱ TIME UP!' : '💥 CORE BREACHED';
    elOvDesc.textContent = `${state.pops} bytes crushed · ${state.hyperCount} Hyperclock${state.hyperCount === 1 ? '' : 's'} · ${state.chainKills} chain-lightning kill${state.chainKills === 1 ? '' : 's'}`;
    elOvStats.hidden = false;
    $('bb-st-score').textContent = state.score.toLocaleString();
    $('bb-st-rank').textContent = rank;
    $('bb-st-combo').textContent = `${state.maxCombo} (${comboMultiplier(state.maxCombo)}×)`;
    $('bb-st-fast').textContent = state.fastestKillMs ? (state.fastestKillMs / 1000).toFixed(2) + 's' : '—';
    $('bb-st-ppm').textContent = ppm + ' PPM';
    $('bb-st-extra').textContent = `${state.perfectKills} / ${state.bossesCrushed}`;
    elPlayBtn.textContent = '⚡ PLAY AGAIN';
  }
}

function syncInputDeck() {
  elKeysDeck.hidden = save.inputMode !== INPUT_MODES.KEYS;
  elRiscDeck.hidden = save.inputMode !== INPUT_MODES.RISC;
  elColDeck.hidden = save.inputMode !== INPUT_MODES.COL;
  for (const [m, btn] of Object.entries(inputSegBtns)) {
    btn.classList.toggle('is-on', save.inputMode === m);
  }
  elModeBtn.textContent = modeLabel(save.mode);
  elFmtBtn.textContent = save.isHex ? 'HEX' : 'DEC';
  elSoundBtn.textContent = audio.on ? '🔊' : '🔇';
  elSoundBtn.setAttribute('aria-pressed', audio.on ? 'true' : 'false');
  elTargetBtn.textContent = save.closestOnly ? '🎯 Closest' : '🎯 Any';
  elBestPill.textContent = '🏆 ' + (save.best[save.mode] || 0).toLocaleString();

  // Key labels for Dec vs Hex
  for (let b = 0; b < NBITS; b++) {
    keyEls[b]._wEl.textContent = String(save.isHex ? (1 << (b & 3)) : (1 << b));
  }
  // Col stages
  const stMeta = COL_STAGES[save.colStage] || COL_STAGES[0];
  colStageBtns.forEach((btn, idx) => btn.classList.toggle('is-on', idx === save.colStage));
  elColRule.textContent = stMeta.rule;
}

function syncHud() {
  if (!state) {
    elLifeLbl.textContent = save.mode === GAME_MODES.RUSH ? 'CLOCK' : save.mode === GAME_MODES.ZEN ? 'FLOW' : 'SHIELDS';
    elLifeVal.textContent = save.mode === GAME_MODES.RUSH ? '60.0s' : save.mode === GAME_MODES.ZEN ? '∞ ZEN' : '🛡️🛡️🛡️';
    elScoreVal.textContent = '0';
    elComboVal.textContent = '1×';
    elPpmVal.textContent = '0 PPM';
    elComboFill.style.width = '0%';
    elHyperFill.style.width = '0%';
    elHyperLbl.textContent = '⚡ HYPERCLOCK · 0%';
    elHyperWrap.classList.remove('is-hyper');
    elStage.classList.remove('is-hyper', 'is-danger');
    elEmpCnt.textContent = '1';
    elEmpBtn.disabled = true;
    return;
  }

  // Shields / Clock
  let danger = false;
  if (state.mode === GAME_MODES.RUSH) {
    elLifeLbl.textContent = 'CLOCK';
    elLifeVal.textContent = (state.timeLeftMs / 1000).toFixed(1) + 's';
    danger = state.timeLeftMs > 0 && state.timeLeftMs <= 10000;
  } else if (state.mode === GAME_MODES.ZEN) {
    elLifeLbl.textContent = 'ZEN FLOW';
    elLifeVal.textContent = '∞ CHILL';
  } else {
    elLifeLbl.textContent = 'SHIELDS';
    let s = '';
    for (let i = 0; i < state.maxShields; i++) s += i < state.shields ? '🛡️' : '✖';
    elLifeVal.textContent = s;
    danger = state.shields <= 1;
  }
  elHudLife.classList.toggle('is-danger', danger);

  // Combo + Decay + PPM
  const mult = comboMultiplier(state.combo) * (state.hyperLeftMs > 0 ? 2 : 1);
  elComboVal.textContent = state.combo > 1 ? `${mult}× · ${state.combo}` : `${mult}×`;
  elHudCombo.classList.toggle('is-hot', state.combo >= 4 || state.hyperLeftMs > 0);
  if (state.combo > lastComboShown) {
    elComboVal.classList.remove('bump');
    void elComboVal.offsetWidth;
    elComboVal.classList.add('bump');
    setTimeout(() => elComboVal.classList.remove('bump'), 150);
  }
  lastComboShown = state.combo;
  const comboPct = state.combo > 0 ? Math.max(0, Math.min(100, Math.round((state.comboLeftMs / Math.max(1, state.comboMaxMs)) * 100))) : 0;
  elComboFill.style.width = comboPct + '%';
  elPpmVal.textContent = getPpm(state) + ' PPM';

  // Score & Tier
  const tier = getTierForPops(state.pops);
  elTierLbl.textContent = `LV ${tier.index + 1} · ${tier.name.toUpperCase()}`;
  elScoreVal.textContent = state.score.toLocaleString();
  elBestPill.textContent = '🏆 ' + Math.max(save.best[state.mode] || 0, state.score).toLocaleString();

  // Hyperclock meter
  const isHyper = state.hyperLeftMs > 0;
  elHyperWrap.classList.toggle('is-hyper', isHyper);
  elStage.classList.toggle('is-hyper', isHyper);
  elHyperFill.style.width = Math.max(0, Math.min(100, state.hyper)) + '%';
  elHyperLbl.textContent = isHyper
    ? `🔥 HYPERCLOCK 2× BULLET-TIME · ${(state.hyperLeftMs / 1000).toFixed(1)}s`
    : `⚡ HYPERCLOCK · ${Math.round(state.hyper)}%`;

  // Stage danger glow
  let lowestY = 0;
  for (const p of state.packets) if (p.state === 'falling' && p.y > lowestY) lowestY = p.y;
  elStage.classList.toggle('is-danger', !isHyper && state.mode !== GAME_MODES.ZEN && lowestY >= DANGER_Y);

  // Register x5 bar
  elRegVal.textContent = formatVal(state.reg, state.isHex);
  elRegHex.textContent = hex2(state.reg);
  if (state.inputMode !== INPUT_MODES.KEYS && state.codeLog.length) {
    elRegSum.textContent = state.codeLog.slice(-2).join(' ; ');
  } else if (state.reg > 0) {
    elRegSum.textContent = sumFormula(state.reg, state.isHex);
  } else {
    elRegSum.textContent = state.inputMode === INPUT_MODES.KEYS ? 'Flip neon bits to lock on!' : 'Build matching byte in x5!';
  }

  // EMP button
  elEmpCnt.textContent = String(state.empCharges);
  elEmpBtn.disabled = overlayKind !== 'none' || state.empCharges <= 0 || getTargetPacketIndex(state) < 0;

  // Bit keys state
  if (state.inputMode === INPUT_MODES.KEYS) {
    const mask = getEnabledBitMask(state);
    for (let b = 0; b < NBITS; b++) {
      const on = !!((state.reg >> b) & 1);
      const ok = !!((mask >> b) & 1);
      const el = keyEls[b];
      el.classList.toggle('is-on', on);
      el.classList.toggle('is-off', !ok);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      el._vEl.textContent = on ? '1' : '0';
    }
  } else if (state.inputMode === INPUT_MODES.COL) {
    const stMeta = COL_STAGES[state.colStage] || COL_STAGES[0];
    colSeedLab.textContent = 'x6 ' + formatVal(state.seedReg, state.isHex);
    colMaskLab.textContent = 'x7 ' + formatVal(state.maskReg, state.isHex);
    colResLab.textContent = 'x5 ' + formatVal(state.reg, state.isHex);
    const shiftLock = state.colStage === 4;
    for (let b = 0; b < NBITS; b++) {
      const sb = (state.seedReg >> b) & 1;
      const mb = (state.maskReg >> b) & 1;
      const rb = (state.reg >> b) & 1;
      colSeedCells[b].textContent = sb ? '1' : '0';
      colSeedCells[b].classList.toggle('is-on', !!sb);
      colMaskCells[b].textContent = mb ? '1' : '0';
      colMaskCells[b].classList.toggle('is-on', !!mb);
      colMaskCells[b].disabled = shiftLock;
      colResCells[b].textContent = rb ? '1' : '0';
      colResCells[b].classList.toggle('is-on', !!rb);
    }
    for (const op of COL_OP_META) {
      colOpBtns[op.bit].disabled = !(stMeta.ops & op.bit);
    }
  }
}

// ---------- Event Processor ----------
function processEvents() {
  if (!state) return;
  const evs = drainEvents(state);
  for (const ev of evs) {
    if (ev.type === 'flip') {
      audio.flip(ev.bit, ev.on);
      recordBitBash({ kind: 'flip', gameId: 'bits_blitz', inputMode: state.inputMode, bit: ev.bit });
    } else if (ev.type === 'reject') {
      audio.reject();
      const el = keyEls[ev.bit];
      if (el) {
        el.classList.remove('is-shake');
        void el.offsetWidth;
        el.classList.add('is-shake');
        setTimeout(() => el.classList.remove('is-shake'), 300);
      }
    } else if (ev.type === 'op') {
      audio.flip(ev.opId & 7, true);
      const opName = String(ev.asm || '').trim().split(/\s+/)[0] || 'xori';
      recordBitBash({ kind: 'op', gameId: 'bits_blitz', inputMode: state.inputMode, opName, imm: ev.reg });
    } else if (ev.type === 'clear') {
      audio.flip(0, false);
    } else if (ev.type === 'fire') {
      audio.fire(ev.isChain);
    } else if (ev.type === 'chain_arc') {
      const p0 = lanePos(ev.fromLane, state.packets[ev.fromLane].y || 300);
      const p1 = lanePos(ev.toLane, state.packets[ev.toLane].y || 300);
      arcs.push({ x0: p0.cx, y0: p0.cy, x1: p1.cx, y1: p1.cy, life: 0, max: 0.32 });
      addFloater((p0.cx + p1.cx) / 2, (p0.cy + p1.cy) / 2 - 14, '⚡ CHAIN ZAP!', '#18E6FF', 1.15);
    } else if (ev.type === 'pop') {
      const pos = lanePos(ev.lane, ev.y);
      const c = ev.wasBoss ? '#FFE44D' : LANE_COLORS[ev.lane % LANE_COLORS.length];
      audio.pop(ev.combo, ev.speedGrade, ev.wasBoss);
      spawnExplosion(pos.cx, pos.cy, c, ev.wasBoss || ev.isClutch || ev.speedGrade === 'INSTANT');
      shakeAmt = Math.max(shakeAmt, ev.wasBoss ? 11 : ev.isClutch ? 8 : ev.speedGrade === 'INSTANT' ? 5 : 3);
      addStressRelief(ev.wasBoss ? 10 : 3, ev.wasBoss ? 'Bits Boss Calm' : '');
      recordBitBash({
        kind: 'pop',
        gameId: 'bits_blitz',
        inputMode: state.inputMode,
        bitsUsed: state.bits || 4,
        wasBoss: !!ev.wasBoss,
        isPerfect: !!ev.isPerfect,
        hexMode: !!state.isHex,
        value: ev.value || state.reg,
      });
      // Basic bit-bashing (keys mode) adds Robot Calm + Binary Mastery only.
      // RV32I / Col bitwise op modes also earn Shared Bytes!
      let earnedBytes = 0;
      if (state.inputMode !== INPUT_MODES.KEYS) {
        const bAmt = ev.wasBoss ? 12 : 4;
        const r = earnSharedBytes(bAmt, 'bits_blitz', {
          clear: true,
          label: `Bits Blitz (${state.inputMode.toUpperCase()}) +${bAmt} B`,
        });
        earnedBytes = r.awarded;
      }

      // Speed & bonus callout
      let tag = `+${ev.gained}`;
      let col = '#FFF';
      let sc = 1.0;
      if (ev.wasBoss) { tag = `👑 BOSS +${ev.gained}!`; col = '#FFE44D'; sc = 1.3; fireConfettiCannons(); }
      else if (ev.isClutch) { tag = `💀 CLUTCH! +${ev.gained}`; col = '#FF4F7B'; sc = 1.22; }
      else if (ev.speedGrade === 'INSTANT') { tag = `⚡ INSTANT! +${ev.gained}`; col = '#18E6FF'; sc = 1.16; }
      else if (ev.speedGrade === 'BLAZING') { tag = `🔥 BLAZING +${ev.gained}`; col = '#FFE44D'; sc = 1.08; }
      else if (ev.isPerfect) { tag = `🎯 CLEAN +${ev.gained}`; col = '#5EFF5A'; sc = 1.05; }
      if (earnedBytes > 0) tag += ` · +${earnedBytes}B`;
      addFloater(pos.cx, pos.cy - 10, tag, col, sc);

      if (state.score > (save.best[state.mode] || 0)) {
        save.best[state.mode] = state.score;
        if (!newBestFlag && state.pops >= 4) {
          newBestFlag = true;
          addFloater(cw / 2, 54, '🏆 NEW BEST!', '#FFE44D', 1.28);
        }
        persistSave(save);
      reportCloudGameResult({ gameId: 'bits_blitz', boardKey: state.mode || 'arcade', score: state.score, level: state.level || 1, bestCombo: state.maxCombo || 0 });
      }
    } else if (ev.type === 'hyper_start') {
      audio.hyperStart();
      hyperFlash = 1.0;
      shakeAmt = Math.max(shakeAmt, 10);
      fireConfettiCannons();
      addFloater(cw / 2, ch * 0.42, ev.shieldHealed ? '🔥 HYPERCLOCK 2× · +1 SHIELD!' : '🔥 HYPERCLOCK 2× BULLET-TIME!', '#18E6FF', 1.35);
    } else if (ev.type === 'emp_pulse') {
      audio.emp();
      shakeAmt = Math.max(shakeAmt, 12);
      rings.push({ x: cw / 2, y: ch - 24, life: 0, max: 0.55, r0: 14, r1: Math.max(cw, ch), color: '#18E6FF' });
      addFloater(cw / 2, ch * 0.52, '⚡ EMP SHOCKWAVE!', '#18E6FF', 1.25);
    } else if (ev.type === 'board_clear') {
      audio.boardClear();
      addStressRelief(6, 'Bits Board Clear Calm');
      if (state.inputMode !== INPUT_MODES.KEYS) {
        earnSharedBytes(10, 'bits_blitz', { label: 'Bits Blitz Board Clear +10 B' });
      }
      addFloater(cw / 2, ch * 0.34, `✨ BOARD CLEAR! +${ev.bonus}`, '#5EFF5A', 1.22);
    } else if (ev.type === 'tier_up') {
      addFloater(cw / 2, ch * 0.25, `🚀 LV ${ev.tier + 1} · ${ev.name.toUpperCase()}!`, '#FF33B8', 1.2);
      recordLevelUnlock('bits_blitz', ev.tier + 1, `Bits Blitz Tier ${ev.tier + 1} (${ev.name})`);
      if (ev.tier + 1 >= 8 || state.pops >= 80) {
        markGameCompleted('bits_blitz', {
          score: state.score,
          level: ev.tier + 1,
          stage: 1,
          meta: { mode: state.mode, inputMode: state.inputMode, pops: state.pops },
        });
      }
    } else if (ev.type === 'wave_announce') {
      addFloater(cw / 2, ch * 0.22, ev.label, '#FFE44D', 1.15);
    } else if (ev.type === 'shield_hit') {
      audio.shieldHit();
      hitTint = 1.0;
      shakeAmt = Math.max(shakeAmt, 14);
      rings.push({ x: cw / 2, y: ch - 18, life: 0, max: 0.5, r0: 10, r1: cw * 0.9, color: '#FF3B6B' });
      const msg = ev.timePenaltyMs ? '⚠ -3.5s · EMP PUSHBACK!' : `🛡 SHIELD CRACKED! (${ev.shieldsLeft} LEFT)`;
      addFloater(cw / 2, ch * 0.62, msg, '#FF4F7B', 1.22);
    } else if (ev.type === 'game_over') {
      audio.gameOver();
      hitTint = 1.0;
      shakeAmt = 15;
      if (state.score > (save.best[state.mode] || 0)) {
        save.best[state.mode] = state.score;
        newBestFlag = true;
      }
      if (state.maxCombo > save.bestCombo) save.bestCombo = state.maxCombo;
      if (state.fastestKillMs > 0 && (save.fastestMs === 0 || state.fastestKillMs < save.fastestMs)) {
        save.fastestMs = state.fastestKillMs;
      }
      persistSave(save);
      if (newBestFlag) fireConfettiCannons();
      overlayKind = 'over';
      renderOverlay();
    }
  }
}

// ---------- 60fps Arcade Canvas Renderer ----------
function drawRoundRect(c, x, y, w, hh, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + hh, r);
  c.arcTo(x + w, y + hh, x, y + hh, r);
  c.arcTo(x, y + hh, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawStar4(c, x, y, r, rot) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.32;
    const a = (i * Math.PI) / 4;
    if (i === 0) c.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  c.closePath();
  c.fill();
  c.restore();
}

function drawArena(now, dtSec) {
  const c = ctx;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Screen shake offset
  let sx = 0, sy = 0;
  if (shakeAmt > 0.2 && !reducedMotion()) {
    sx = (Math.random() - 0.5) * shakeAmt * 2;
    sy = (Math.random() - 0.5) * shakeAmt * 2;
    shakeAmt *= Math.pow(0.015, dtSec);
  } else {
    shakeAmt = 0;
  }

  c.save();
  c.translate(sx, sy);

  const isHyper = state && state.hyperLeftMs > 0;
  const combo = state ? state.combo : 0;
  const tierIdx = state ? state.tier : 0;

  // Deep synthwave sky gradient
  const bg = c.createLinearGradient(0, 0, 0, ch);
  if (isHyper) {
    bg.addColorStop(0, '#12083B');
    bg.addColorStop(0.6, '#1E0E4F');
    bg.addColorStop(1, '#0D264A');
  } else {
    bg.addColorStop(0, '#07061A');
    bg.addColorStop(0.65, '#110D32');
    bg.addColorStop(1, '#1A1142');
  }
  c.fillStyle = bg;
  c.fillRect(-16, -16, cw + 32, ch + 32);

  // Dynamic warp starfield (speeds up with Tier & Combo, rainbow trails in Hyperclock!)
  const starSpeed = reducedMotion() ? 0 : (0.12 + tierIdx * 0.05 + Math.min(12, combo) * 0.03) * (isHyper ? 2.1 : 1);
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    if (overlayKind === 'none') {
      s.y = (s.y + dtSec * starSpeed * s.z) % 1;
    }
    const px = s.x * cw;
    const py = s.y * (ch - 26);
    const streak = isHyper ? 10 * s.z : Math.min(7, (tierIdx + combo * 0.4) * s.z);
    c.strokeStyle = isHyper ? LANE_COLORS[i % LANE_COLORS.length] : 'rgba(180, 215, 255, 0.55)';
    c.lineWidth = s.z > 0.8 ? 2 : 1.2;
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(px, py + Math.max(1.5, streak));
    c.stroke();
  }

  // Subtle synthwave perspective grid + lane dividers
  const laneW = cw / LANES;
  c.strokeStyle = isHyper ? 'rgba(24, 230, 255, 0.2)' : 'rgba(120, 145, 255, 0.13)';
  c.lineWidth = 1;
  c.setLineDash([4, 7]);
  for (let i = 1; i < LANES; i++) {
    c.beginPath();
    c.moveTo(i * laneW, 0);
    c.lineTo(i * laneW, ch - 26);
    c.stroke();
  }
  c.setLineDash([]);

  // Danger Zone line (78% depth)
  const dangerPos = lanePos(0, DANGER_Y);
  c.strokeStyle = 'rgba(255, 59, 107, 0.25)';
  c.lineWidth = 1;
  c.setLineDash([6, 6]);
  c.beginPath();
  c.moveTo(0, dangerPos.cy);
  c.lineTo(cw, dangerPos.cy);
  c.stroke();
  c.setLineDash([]);

  // CPU Shield Barrier along the bottom
  const shieldY = ch - 24;
  const shieldGrad = c.createLinearGradient(0, shieldY, cw, shieldY);
  if (isHyper) {
    shieldGrad.addColorStop(0, '#18E6FF');
    shieldGrad.addColorStop(0.5, '#FF33B8');
    shieldGrad.addColorStop(1, '#FFE44D');
  } else if (state && state.mode === GAME_MODES.BLITZ && state.shields <= 1) {
    shieldGrad.addColorStop(0, '#FF3B6B');
    shieldGrad.addColorStop(0.5, '#FF8C24');
    shieldGrad.addColorStop(1, '#FF3B6B');
  } else {
    shieldGrad.addColorStop(0, '#18E6FF');
    shieldGrad.addColorStop(0.5, '#7B4DFF');
    shieldGrad.addColorStop(1, '#18E6FF');
  }
  c.fillStyle = 'rgba(10, 14, 38, 0.92)';
  c.fillRect(0, shieldY, cw, 24);
  c.fillStyle = shieldGrad;
  c.fillRect(0, shieldY, cw, 3.5);

  // Cute glowing CPU Turret Core in center of bottom bar
  c.save();
  c.fillStyle = isHyper ? '#FFE44D' : '#18E6FF';
  c.shadowColor = isHyper ? '#FF33B8' : '#18E6FF';
  c.shadowBlur = 12;
  drawRoundRect(c, cw / 2 - 26, shieldY + 5, 52, 14, 6);
  c.fill();
  c.shadowBlur = 0;
  c.fillStyle = '#08071A';
  c.font = '900 10px ui-monospace, Menlo, monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('CPU x5', cw / 2, shieldY + 12.5);
  c.restore();

  // Draw Packets & Lasers
  if (state) {
    const lowestIdx = getTargetPacketIndex(state);
    for (let i = 0; i < LANES; i++) {
      const p = state.packets[i];
      if (p.state === 'dead') continue;
      const { cx, cy } = lanePos(i, p.y);
      const laneCol = p.boss ? '#FFE44D' : LANE_COLORS[i % LANE_COLORS.length];

      // Entry warning chevron when just above visible arena
      if (p.y < -12 && p.state === 'falling') {
        c.fillStyle = laneCol;
        c.beginPath();
        c.moveTo(cx - 7, 4);
        c.lineTo(cx + 7, 4);
        c.lineTo(cx, 13);
        c.closePath();
        c.fill();
        continue;
      }

      // Targeting reticle on lowest threat
      if (i === lowestIdx && p.state === 'falling') {
        const pulse = reducedMotion() ? 0 : Math.sin(now / 130) * 2.5;
        const rw = (p.boss ? 34 : 26) + pulse;
        const rh = (p.boss ? 27 : 22) + pulse;
        const k = 8;
        c.save();
        c.strokeStyle = state.closestOnly ? '#FFE44D' : 'rgba(24, 230, 255, 0.72)';
        c.lineWidth = state.closestOnly ? 2.6 : 1.8;
        c.beginPath();
        c.moveTo(cx - rw, cy - rh + k); c.lineTo(cx - rw, cy - rh); c.lineTo(cx - rw + k, cy - rh);
        c.moveTo(cx + rw - k, cy - rh); c.lineTo(cx + rw, cy - rh); c.lineTo(cx + rw, cy - rh + k);
        c.moveTo(cx - rw, cy + rh - k); c.lineTo(cx - rw, cy + rh); c.lineTo(cx - rw + k, cy + rh);
        c.moveTo(cx + rw - k, cy + rh); c.lineTo(cx + rw, cy + rh); c.lineTo(cx + rw, cy + rh - k);
        c.stroke();
        c.restore();
      }

      // Invader-Bot Packet body
      drawInvaderPacket(c, p, cx, cy, laneCol, now);

      // Locked Laser Beam from CPU turret to packet
      if (p.state === 'locked') {
        const prog = 1 - Math.max(0, p.lockLeftMs) / MISSILE_MS;
        const x0 = cw / 2, y0 = shieldY;
        const bx = x0 + (cx - x0) * Math.min(1, prog * 1.25);
        const by = y0 + (cy - y0) * Math.min(1, prog * 1.25);
        c.save();
        c.strokeStyle = '#FFFFFF';
        c.shadowColor = laneCol;
        c.shadowBlur = 18;
        c.lineWidth = 4.5;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(bx, by);
        c.stroke();
        c.strokeStyle = laneCol;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(bx, by);
        c.stroke();
        c.fillStyle = '#FFE44D';
        drawStar4(c, bx, by, 10, now / 80);
        c.restore();
      }
    }
  }

  // Chain-Lightning Arcs
  for (let i = arcs.length - 1; i >= 0; i--) {
    const a = arcs[i];
    a.life += dtSec;
    if (a.life >= a.max) { arcs.splice(i, 1); continue; }
    const alpha = 1 - a.life / a.max;
    c.save();
    c.globalAlpha = alpha;
    c.strokeStyle = '#18E6FF';
    c.shadowColor = '#18E6FF';
    c.shadowBlur = 16;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(a.x0, a.y0);
    const segs = 5;
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      const mx = a.x0 + (a.x1 - a.x0) * t + (Math.random() - 0.5) * 18;
      const my = a.y0 + (a.y1 - a.y0) * t + (Math.random() - 0.5) * 18;
      c.lineTo(mx, my);
    }
    c.lineTo(a.x1, a.y1);
    c.stroke();
    c.restore();
  }

  // Radial Explosion Flashes
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    f.life += dtSec;
    if (f.life >= f.max) { flashes.splice(i, 1); continue; }
    const u = f.life / f.max;
    const rad = f.r * (0.4 + u * 0.9);
    const g = c.createRadialGradient(f.x, f.y, 1, f.x, f.y, rad);
    g.addColorStop(0, 'rgba(255,255,255,' + (0.85 * (1 - u)) + ')');
    g.addColorStop(0.5, f.color + Math.round((1 - u) * 180).toString(16).padStart(2, '0'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(f.x, f.y, rad, 0, Math.PI * 2);
    c.fill();
  }

  // Shockwave Rings
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.life += dtSec;
    if (r.life < 0) continue;
    if (r.life >= r.max) { rings.splice(i, 1); continue; }
    const u = r.life / r.max;
    const rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - u, 2));
    c.globalAlpha = 1 - u;
    c.strokeStyle = r.color;
    c.lineWidth = 3.5 * (1 - u) + 1;
    c.beginPath();
    c.arc(r.x, r.y, rad, 0, Math.PI * 2);
    c.stroke();
  }

  // Mixed Sparkle Stars, Confetti Ribbons & Sparks
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dtSec;
    if (p.life >= p.max) { particles.splice(i, 1); continue; }
    p.vy += 260 * dtSec;
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;
    p.rot += p.vrot * dtSec;
    const alpha = 1 - p.life / p.max;
    c.globalAlpha = alpha;
    c.fillStyle = p.color;
    if (p.kind === 'star') {
      drawStar4(c, p.x, p.y, p.size * (0.6 + alpha * 0.6), p.rot);
    } else if (p.kind === 'ribbon') {
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillRect(-p.size, -p.size * 0.35, p.size * 2, p.size * 0.7);
      c.restore();
    } else {
      c.beginPath();
      c.arc(p.x, p.y, Math.max(1.2, p.size * 0.55 * alpha), 0, Math.PI * 2);
      c.fill();
    }
  }
  c.restore();

  // Floating Speed & Bonus Callouts
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.life += dtSec;
    if (f.life >= f.max) { floaters.splice(i, 1); continue; }
    const u = f.life / f.max;
    const y = f.y - u * 44;
    const popScale = u < 0.14 ? (0.6 + (u / 0.14) * 0.55) : 1.0;
    c.save();
    c.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1;
    c.font = `900 ${Math.round(14 * f.scale * popScale)}px Nunito, ui-rounded, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 4;
    c.strokeStyle = 'rgba(7, 6, 22, 0.9)';
    c.strokeText(f.text, Math.max(66, Math.min(cw - 66, f.x)), y);
    c.fillStyle = f.color;
    c.fillText(f.text, Math.max(66, Math.min(cw - 66, f.x)), y);
    c.restore();
  }

  // Full-screen Hit / Hyperclock Flash Overlays
  if (hitTint > 0.01) {
    c.fillStyle = `rgba(255, 59, 107, ${0.34 * hitTint})`;
    c.fillRect(0, 0, cw, ch);
    hitTint = Math.max(0, hitTint - dtSec * 2.4);
  }
  if (hyperFlash > 0.01) {
    c.fillStyle = `rgba(24, 230, 255, ${0.26 * hyperFlash})`;
    c.fillRect(0, 0, cw, ch);
    hyperFlash = Math.max(0, hyperFlash - dtSec * 2.2);
  }

  c.restore();
}

function drawInvaderPacket(c, p, cx, cy, color, now) {
  const bob = reducedMotion() ? 0 : Math.sin(now / 155 + p.lane * 1.5) * 2.2;
  const locked = p.state === 'locked';
  const isDanger = p.y >= DANGER_Y && state && state.mode !== GAME_MODES.ZEN;
  const bw = p.boss ? 54 : 44;
  const bh = p.boss ? 40 : 34;
  const x = cx - bw / 2;
  const y = cy - bh / 2 + bob;

  c.save();

  // Boss rotating golden aura or danger red pulse
  if (p.boss) {
    c.strokeStyle = 'rgba(255, 228, 77, 0.65)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy + bob, 32 + Math.sin(now / 120) * 2, 0, Math.PI * 2);
    c.stroke();
  } else if (isDanger) {
    c.strokeStyle = `rgba(255, 59, 107, ${0.45 + 0.45 * Math.sin(now / 70)})`;
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(cx, cy + bob, 26, 0, Math.PI * 2);
    c.stroke();
  }

  // Waving claws & legs
  c.strokeStyle = locked ? '#FFFFFF' : color;
  c.lineWidth = 2.2;
  c.lineCap = 'round';
  const clawOff = reducedMotion() ? 0 : Math.sin(now / 110 + p.lane) * 2.5;
  c.beginPath();
  c.moveTo(x, y + bh * 0.55); c.lineTo(x - 6, y + bh * 0.65 + clawOff);
  c.moveTo(x + bw, y + bh * 0.55); c.lineTo(x + bw + 6, y + bh * 0.65 - clawOff);
  c.moveTo(cx - 9, y + bh); c.lineTo(cx - 12, y + bh + 6);
  c.moveTo(cx + 9, y + bh); c.lineTo(cx + 12, y + bh + 6);
  c.stroke();

  // Antennae / Boss Crown
  if (p.boss) {
    c.fillStyle = '#FFE44D';
    c.beginPath();
    c.moveTo(cx - 13, y + 1);
    c.lineTo(cx - 10, y - 9);
    c.lineTo(cx - 4, y - 3);
    c.lineTo(cx, y - 11);
    c.lineTo(cx + 4, y - 3);
    c.lineTo(cx + 10, y - 9);
    c.lineTo(cx + 13, y + 1);
    c.closePath();
    c.fill();
  } else {
    c.beginPath();
    c.moveTo(cx - 9, y + 1); c.lineTo(cx - 13, y - 6);
    c.moveTo(cx + 9, y + 1); c.lineTo(cx + 13, y - 6);
    c.stroke();
  }

  // Chassis
  c.shadowColor = locked ? '#FFFFFF' : color;
  c.shadowBlur = locked ? 20 : (p.boss ? 16 : 10);
  c.fillStyle = locked ? '#FFFFFF' : (isDanger ? '#48102A' : '#161136');
  c.strokeStyle = locked ? '#FFFFFF' : (isDanger ? '#FF3B6B' : color);
  c.lineWidth = p.boss ? 2.6 : 2;
  drawRoundRect(c, x, y, bw, bh, 10);
  c.fill();
  c.stroke();
  c.shadowBlur = 0;

  // Inner LCD visor
  c.fillStyle = locked ? '#111827' : '#09071C';
  drawRoundRect(c, x + 4, y + 4, bw - 8, bh - 8, 6);
  c.fill();

  // Bold Byte Number
  const txt = formatVal(p.value, state ? state.isHex : save.isHex);
  c.fillStyle = locked ? '#FFE44D' : (p.boss ? '#FFE44D' : '#FFFFFF');
  c.font = `900 ${p.boss ? 19 : (txt.length >= 3 ? 15 : 17)}px ui-monospace, Menlo, monospace`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(txt, cx, y + bh / 2 + 1);

  // Subtle wave badge (POW2 / LINK / 5x)
  if (p.boss || p.waveTag === 'POW2' || p.waveTag === 'LINK') {
    c.font = '900 8.5px ui-monospace, Menlo, monospace';
    c.fillStyle = p.boss ? '#FFE44D' : (p.waveTag === 'POW2' ? '#18E6FF' : '#FF8CE0');
    c.fillText(p.boss ? '5× BOSS' : p.waveTag, cx, y + bh + 12);
  }

  c.restore();
}

// ---------- Animation Loop ----------
function frame(ts) {
  rafId = 0;
  const dtMs = lastTs ? Math.min(100, ts - lastTs) : 16;
  lastTs = ts;

  const keepAlive = overlayKind === 'none' || particles.length > 0 || rings.length > 0 || floaters.length > 0 || shakeAmt > 0.2;
  if (keepAlive) {
    rafId = requestAnimationFrame(frame);
  } else {
    lastTs = 0;
  }

  if (state && overlayKind === 'none') {
    const crossDiff = getCrossGameDifficulty('bits_blitz');
    tickBlitz(state, dtMs * Math.min(1.65, crossDiff.speedMult));
    processEvents();
    syncHud();
  }
  drawArena(ts, dtMs / 1000);
}

function ensureLoop() {
  if (!rafId) rafId = requestAnimationFrame(frame);
}

// ---------- UI & Keyboard Bindings ----------
for (const [m, btn] of Object.entries(modePickBtns)) {
  btn.addEventListener('click', () => {
    save.mode = m;
    persistSave(save);
    syncInputDeck();
    renderOverlay();
  });
}

for (const [m, btn] of Object.entries(inputSegBtns)) {
  btn.addEventListener('click', () => {
    save.inputMode = m;
    persistSave(save);
    syncInputDeck();
    if (state && overlayKind === 'none') startRun();
  });
}

elPlayBtn.addEventListener('click', () => {
  if (overlayKind === 'paused' && state && !state.over) {
    state.paused = false;
    overlayKind = 'none';
    renderOverlay();
    syncHud();
    ensureLoop();
  } else {
    startRun();
  }
});

elModeBtn.addEventListener('click', () => {
  const order = [GAME_MODES.BLITZ, GAME_MODES.RUSH, GAME_MODES.ZEN];
  save.mode = order[(order.indexOf(save.mode) + 1) % order.length];
  persistSave(save);
  syncInputDeck();
  if (overlayKind === 'none') startRun();
  else renderOverlay();
});

elFmtBtn.addEventListener('click', () => {
  save.isHex = !save.isHex;
  persistSave(save);
  if (state) state.isHex = save.isHex;
  syncInputDeck();
  syncHud();
});

elSoundBtn.addEventListener('click', () => {
  const next = !audio.on;
  audio.set(next);
  save.sound = next;
  persistSave(save);
  syncInputDeck();
});

elTargetBtn.addEventListener('click', () => {
  save.closestOnly = !save.closestOnly;
  persistSave(save);
  if (state) state.closestOnly = save.closestOnly;
  syncInputDeck();
});

elEmpBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!state || overlayKind !== 'none') return;
  if (triggerEmpPulse(state)) {
    processEvents();
    syncHud();
  }
});

elClrBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!state || overlayKind !== 'none') return;
  clearReg(state);
  processEvents();
  syncHud();
});

elPauseBtn.addEventListener('click', () => {
  if (!state || state.over) return;
  if (overlayKind === 'none') {
    state.paused = true;
    overlayKind = 'paused';
    renderOverlay();
  } else if (overlayKind === 'paused') {
    state.paused = false;
    overlayKind = 'none';
    renderOverlay();
    ensureLoop();
  }
});

elRestartBtn.addEventListener('click', () => startRun());

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state && !state.over && overlayKind === 'none') {
    state.paused = true;
    overlayKind = 'paused';
    renderOverlay();
  }
});

// Zero-Latency Desktop Keyboard Controls!
const HOME_ROW_BITS = { a: 7, s: 6, d: 5, f: 4, j: 3, k: 2, l: 1, ';': 0 };
document.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();

  if (overlayKind !== 'none') {
    if (k === 'enter' || k === ' ') {
      e.preventDefault();
      elPlayBtn.click();
    }
    return;
  }

  if (k === 'p') {
    e.preventDefault();
    elPauseBtn.click();
    return;
  }
  if (k === 'tab') {
    e.preventDefault();
    elFmtBtn.click();
    return;
  }
  if (k === ' ') {
    e.preventDefault();
    if (state && triggerEmpPulse(state)) { processEvents(); syncHud(); }
    return;
  }
  if (k === 'c' || k === 'backspace' || k === 'escape') {
    e.preventDefault();
    if (state) { clearReg(state); processEvents(); syncHud(); }
    return;
  }

  if (state && state.inputMode === INPUT_MODES.KEYS) {
    if (k >= '1' && k <= '8') {
      e.preventDefault();
      toggleBit(state, 8 - Number(k));
      processEvents();
      syncHud();
    } else if (k in HOME_ROW_BITS) {
      e.preventDefault();
      toggleBit(state, HOME_ROW_BITS[k]);
      processEvents();
      syncHud();
    }
  }
});

// Boot
mountSharedStatusPill(document.querySelector('.bb-top-actions'), { className: 'bb-pill', compact: true, prepend: true });
mountBayesStatusPill(document.querySelector('.bb-top-actions'), 'bits_blitz', { className: 'bb-pill' });
resizeCanvas();
syncInputDeck();
syncHud();
renderOverlay();
drawArena(performance.now(), 0);
