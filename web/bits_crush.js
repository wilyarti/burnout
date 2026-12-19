// BURNOUT: BITS CRUSH — Binary Arcade × Candy Crush × Slot-Machine Loot Fusion.
// Strict CSP compliant (zero innerHTML, zero inline styles, zero TTS/speechSynthesis).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import {
  addRobotCalm, earnSharedBytes, recordBitBash, recordGameSession,
} from './hub_economy.js?v=20261217.120';

const SAVE_KEY = 'burnout_bits_crush_v1';
const LANES = 5;
const FIELD_W = 560;
let FIELD_H = 330;
let DANGER_Y = 286;

// Fixed rainbow place-value colors (bit 0 = 1 -> Blue ... bit 7 = 128 -> Red)
const BIT_COLORS = [
  '#3D5AFE', // bit 0 (1)   Blue
  '#0094FF', // bit 1 (2)   Sky
  '#00FFE6', // bit 2 (4)   Aqua
  '#00FF59', // bit 3 (8)   Green
  '#4AFF00', // bit 4 (16)  Lime
  '#E6FF00', // bit 5 (32)  Yellow
  '#FF9C00', // bit 6 (64)  Orange
  '#FF2929', // bit 7 (128) Red
];
const KEY_HINTS = ['8', '7', '6', '5', '4', '3', '2', '1']; // bit 0..7 -> key '8'..'1'
const CANDY_CALLOUTS = ['SWEET!', 'TASTY!', 'DELICIOUS!', 'DIVINE!', 'SUGAR CRUSH!', 'UNSTOPPABLE!', 'GODLIKE!'];

// Slow, long-level progression curve (with higher-level Gatekeeper right before Level Up)
const LEVEL_DEFS = [
  { lv: 1, name: '3-BIT',     bits: 3, maxVal: 7,   clears: 22, speed: 20, spawnMs: 1450, hexChance: 0.18, bossBits: 5, bossMin: 16,  bossMax: 31,  bossHex: true  },
  { lv: 2, name: '4-BIT HEX', bits: 4, maxVal: 15,  clears: 26, speed: 23, spawnMs: 1420, hexChance: 0.30, bossBits: 6, bossMin: 33,  bossMax: 63,  bossHex: true  },
  { lv: 3, name: '5-BIT',     bits: 5, maxVal: 23,  clears: 30, speed: 27, spawnMs: 1480, hexChance: 0.36, bossBits: 7, bossMin: 65,  bossMax: 127, bossHex: true  },
  { lv: 4, name: '5-BIT+',    bits: 5, maxVal: 31,  clears: 35, speed: 31, spawnMs: 1500, hexChance: 0.40, bossBits: 7, bossMin: 70,  bossMax: 127, bossHex: true  },
  { lv: 5, name: '6-BIT',     bits: 6, maxVal: 63,  clears: 40, speed: 34, spawnMs: 1520, hexChance: 0.45, bossBits: 8, bossMin: 130, bossMax: 255, bossHex: true  },
  { lv: 6, name: '6-BIT HEX', bits: 6, maxVal: 63,  clears: 45, speed: 37, spawnMs: 1500, hexChance: 0.50, bossBits: 8, bossMin: 140, bossMax: 255, bossHex: true  },
  { lv: 7, name: '7-BIT',     bits: 7, maxVal: 127, clears: 50, speed: 40, spawnMs: 1460, hexChance: 0.50, bossBits: 8, bossMin: 165, bossMax: 255, bossHex: true  },
  { lv: 8, name: '8-BIT',     bits: 8, maxVal: 255, clears: 56, speed: 43, spawnMs: 1420, hexChance: 0.55, bossBits: 8, bossMin: 175, bossMax: 255, bossHex: true  },
];

function getLevelDef(lv) {
  if (lv <= LEVEL_DEFS.length) return LEVEL_DEFS[lv - 1];
  const extra = lv - LEVEL_DEFS.length;
  return {
    lv,
    name: `8-BIT+${extra}`,
    bits: 8,
    maxVal: 255,
    clears: 56 + extra * 8,
    speed: Math.min(62, 43 + extra * 2.5),
    spawnMs: Math.max(1250, 1820 - extra * 75),
    hexChance: 0.55,
    bossBits: 8,
    bossMin: 180,
    bossMax: 255,
    bossHex: true,
  };
}

// 8 Permanent Unlocks / Passives (earned from crackable Loot Crates!)
const PASSIVE_DEFS = [
  { id: 'shield_plus', icon: '🛡️', name: 'Sugar Shield',   desc: 'Start every run with +1 max Shield (4 total).' },
  { id: 'combo_ext',   icon: '⏱️', name: 'Turbo Combo',    desc: '+35% longer combo decay window for huge chains.' },
  { id: 'fever_fast',  icon: '🔥', name: 'Fever Reactor',  desc: '+28% faster Sugar Fever meter charge.' },
  { id: 'gold_magnet', icon: '🪙', name: 'Golden Magnet',  desc: '2× chance for Golden Coin Packets to drop.' },
  { id: 'slot_luck',   icon: '🍀', name: 'Lucky 7s',       desc: '+20% higher jackpot & triple-match odds in Slots.' },
  { id: 'fast_bonus',  icon: '⚡', name: 'Plasma Clock',   desc: '+25% extra points & coins on Instant/Lightning kills.' },
  { id: 'frost_cap',   icon: '❄️', name: 'Frost Reserve',  desc: 'Start every run with +1 bonus Freeze power-up.' },
  { id: 'prism_fx',    icon: '🌈', name: 'Prism Confetti', desc: 'Extra rainbow particle fireworks & +10% base score.' },
];

const SLOT_SYMS = ['💎', '🎁', '⚡', '❄️', '🍒', '🔥'];

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/* ---------- Persistent Save ---------- */
function loadSave() {
  const def = {
    bestScore: 0,
    bestLevel: 1,
    coins: 60,
    spins: 1,
    crates: 1,
    soundOn: true,
    musicOn: true,
    hexMode: 'dec', // 'dec' | 'hex' (never mixed)
    targetMode: 'any', // 'any' | 'seq'
    passives: [],
    totalCratesOpened: 0,
  };
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const merged = { ...def, ...raw, passives: Array.isArray(raw.passives) ? raw.passives : [] };
      if (merged.hexMode !== 'dec' && merged.hexMode !== 'hex') {
        merged.hexMode = (raw.hexMode === 'all' || raw.fmtHex) ? 'hex' : 'dec';
      }
      if (merged.targetMode !== 'any' && merged.targetMode !== 'seq') {
        merged.targetMode = 'any';
      }
      return merged;
    }
  } catch {}
  return def;
}

const save = loadSave();
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {}
}
const hasPassive = (id) => save.passives.includes(id);

/* ---------- Procedural Web Audio Synthesizer (Zero TTS / Zero External Files) ---------- */
let audioCtx = null;
let masterGain = null;
let musicGain = null;
let noiseBuf = null;
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98, 1760.0];
const BIT_NOTES  = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];

function ensureAudio() {
  if (!save.soundOn) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.42;
    masterGain.connect(audioCtx.destination);
    musicGain = audioCtx.createGain();
    musicGain.gain.value = 0.38;
    musicGain.connect(masterGain);
    // Reusable 0.5s white noise buffer for hats/snares
    const len = Math.floor(audioCtx.sampleRate * 0.5);
    noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function tone(freq, dur, type = 'sine', vol = 0.22, delay = 0, slideTo = 0) {
  const ac = ensureAudio();
  if (!ac || !masterGain) return;
  const now = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, freq), now);
  if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(vol, now + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

function sfxBitFlip(bit, isOn) {
  const f = BIT_NOTES[bit & 7];
  tone(isOn ? f * 1.5 : f * 0.9, 0.075, isOn ? 'triangle' : 'sine', isOn ? 0.24 : 0.14, 0, isOn ? f * 2.0 : f * 0.65);
}

function sfxMatch(combo, timingTier) {
  const idx = Math.min(PENTATONIC.length - 1, Math.max(0, combo - 1));
  const f = PENTATONIC[idx];
  tone(f, 0.16, 'triangle', 0.28, 0, f * 1.04);
  tone(f * 1.5, 0.18, 'sine', 0.16, 0.035);
  if (timingTier >= 2) {
    tone(f * 2.0, 0.16, 'sine', 0.18, 0.065);
  }
}

function sfxMultiKill() {
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    tone(f, 0.22, 'triangle', 0.22, i * 0.045);
  });
}

function sfxCoin() {
  tone(1318.5, 0.09, 'sine', 0.18, 0);
  tone(1760.0, 0.14, 'sine', 0.20, 0.055);
}

function sfxFeverStart() {
  tone(110, 0.45, 'sawtooth', 0.22, 0, 55);
  [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, i) => {
    tone(f, 0.24, 'triangle', 0.2, 0.04 + i * 0.05);
  });
}

function sfxGatekeeperSpawn() {
  tone(220, 0.28, 'sawtooth', 0.24, 0, 146.8);
  tone(293.66, 0.28, 'sawtooth', 0.22, 0.18, 196.0);
  tone(110, 0.42, 'triangle', 0.28, 0.32, 82.4);
}

function sfxLevelUp() {
  [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
    tone(f, 0.28, 'triangle', 0.24, i * 0.06);
  });
}

function sfxTypeKey(val) {
  const idx = Math.abs(val || 0) % 8;
  const f = 330 + idx * 55;
  tone(f, 0.065, 'triangle', 0.16, 0, f * 1.01);
  tone(f * 2, 0.04, 'sine', 0.07, 0);
}

function sfxWrong() {
  tone(175, 0.18, 'sawtooth', 0.24, 0, 118);
  tone(132, 0.22, 'square', 0.16, 0.04, 88);
}

function sfxDamage() {
  tone(190, 0.26, 'sawtooth', 0.28, 0, 62);
  tone(135, 0.28, 'square', 0.16, 0.05, 50);
}

function sfxPowerUp(kind) {
  if (kind === 'emp') {
    tone(420, 0.32, 'sawtooth', 0.24, 0, 75);
    tone(880, 0.22, 'sine', 0.18, 0.04, 1760);
  } else if (kind === 'freeze') {
    [1567.98, 1318.5, 1046.5, 1760].forEach((f, i) => tone(f, 0.22, 'sine', 0.16, i * 0.05));
  } else if (kind === 'zap') {
    tone(1400, 0.16, 'sawtooth', 0.2, 0, 320);
    tone(1046.5, 0.16, 'triangle', 0.22, 0.06, 1567.98);
  } else {
    sfxFeverStart();
  }
}

function sfxSlotTick() { tone(740, 0.032, 'square', 0.12); }
function sfxSlotStop(idx) { tone(440 + idx * 140, 0.11, 'triangle', 0.24, 0, 520 + idx * 160); }
function sfxJackpot() {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
  notes.forEach((f, i) => tone(f, 0.26, 'triangle', 0.24, i * 0.055));
  for (let i = 0; i < 6; i++) tone(1600 + (i % 2) * 320, 0.08, 'sine', 0.15, 0.35 + i * 0.07);
}
function sfxCrateTap(n) { tone(320 + n * 130, 0.09, 'triangle', 0.24, 0, 420 + n * 150); }
function sfxCrateOpen() {
  sfxJackpot();
}

/* ---------- Additive Adaptive Arcade Soundtrack (Speeds Up With Levels) ---------- */
// 4-bar C-major / A-minor progression (harmonizes with BIT_NOTES & PENTATONIC SFX):
// Bar 0: Am (A-C-E), Bar 1: F (F-A-C), Bar 2: C (C-E-G), Bar 3: G (G-B-D)
const MUSIC_BASS = [110.00, 87.31, 130.81, 98.00]; // A2, F2, C3, G2
const MUSIC_CHORDS = [
  [220.00, 261.63, 329.63, 440.00], // Am
  [174.61, 220.00, 261.63, 349.23], // F
  [261.63, 329.63, 392.00, 523.25], // C
  [196.00, 246.94, 293.66, 392.00], // G
];
const LEAD_NOTES = [
  523.25, 0, 659.25, 0, 783.99, 0, 659.25, 587.33, 523.25, 0, 440.00, 0, 523.25, 0, 659.25, 0,
  523.25, 0, 659.25, 0, 698.46, 0, 659.25, 523.25, 440.00, 0, 523.25, 0, 698.46, 0, 659.25, 0,
  783.99, 0, 659.25, 0, 523.25, 0, 659.25, 783.99, 1046.5, 0, 783.99, 0, 659.25, 0, 523.25, 0,
  783.99, 0, 880.00, 0, 783.99, 0, 659.25, 587.33, 587.33, 0, 659.25, 0, 783.99, 0, 0, 0,
];
const BOSS_LEAD = [
  440.00, 440.00, 0, 523.25, 493.88, 0, 440.00, 0, 392.00, 0, 440.00, 523.25, 659.25, 0, 587.33, 0,
];

let musicStep = 0;
let nextNoteAt = 0;
let musicTimer = null;

function currentMusicBpm() {
  let bpm = Math.min(168, 114 + (state.level - 1) * 7);
  if (state.feverMs > 0) bpm += 12;
  if (state.gatekeeperActive) bpm += 8;
  if (state.freezeMs > 0) bpm *= 0.68;
  return bpm;
}

function playAdditiveNote(ac, freq, at, dur, vol, harmonics) {
  if (!musicGain || freq <= 0) return;
  for (const [mult, amp, type] of harmonics) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq * mult, at);
    const peak = vol * amp;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(musicGain);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }
}

function playKick(ac, at, vol) {
  if (!musicGain) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(142, at);
  osc.frequency.exponentialRampToValueAtTime(42, at + 0.11);
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
  osc.connect(g);
  g.connect(musicGain);
  osc.start(at);
  osc.stop(at + 0.15);
}

function playNoiseHit(ac, at, dur, vol, hpFreq) {
  if (!musicGain || !noiseBuf) return;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  const filt = ac.createBiquadFilter();
  filt.type = 'highpass';
  filt.frequency.setValueAtTime(hpFreq, at);
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filt);
  filt.connect(g);
  g.connect(musicGain);
  src.start(at);
  src.stop(at + dur + 0.01);
}

function scheduleMusicStep(ac, step, at, stepDur) {
  const bar = Math.floor(step / 16) % 4;
  const s16 = step % 16;
  const lv = state.level;
  const fever = state.feverMs > 0;
  const boss = state.gatekeeperActive;

  // LAYER 1 (Lv 1+): Kick + Additive Sub/Pulse Bass
  if (s16 % 4 === 0 || (boss && s16 === 14)) {
    playKick(ac, at, fever ? 0.56 : 0.46);
  }
  if (s16 % 2 === 0) {
    const baseF = MUSIC_BASS[bar];
    const oct = (s16 % 4 === 2) ? 2.0 : 1.0;
    playAdditiveNote(ac, baseF * oct, at, stepDur * 1.65, 0.24, [
      [1, 1.0, 'triangle'],
      [2, 0.28, 'sine'],
    ]);
  }

  // LAYER 2 (Lv 2+ or Combo >= 3 or Fever/Boss): Hi-Hats + Snare
  if (lv >= 2 || state.combo >= 3 || fever || boss) {
    if (s16 === 4 || s16 === 12) {
      playNoiseHit(ac, at, 0.095, 0.22, 1400);
      playAdditiveNote(ac, 185, at, 0.06, 0.14, [[1, 1.0, 'triangle']]);
    }
    if (s16 % 2 === 1) {
      playNoiseHit(ac, at, s16 % 4 === 3 ? 0.055 : 0.03, 0.11, 6800);
    }
  }

  // LAYER 3 (Lv 3+ or Combo >= 6 or Fever/Boss): Sparkly Additive 16th-Note Arpeggio
  if (lv >= 3 || state.combo >= 6 || fever || boss) {
    const chord = MUSIC_CHORDS[bar];
    const arpIdx = [0, 1, 2, 3, 2, 1, 0, 2][s16 % 8];
    const arpFreq = chord[arpIdx] * (fever ? 2 : 1);
    playAdditiveNote(ac, arpFreq, at, stepDur * 0.9, 0.12, [
      [1, 1.0, 'sine'],
      [2, 0.45, 'sine'],
      [3, 0.2, 'sine'],
    ]);
  }

  // LAYER 4 (Lv 4+ or Fever/Boss): Catchy Additive Lead Melody
  if (lv >= 4 || fever || boss) {
    const f = boss ? BOSS_LEAD[s16] : LEAD_NOTES[step % 64];
    if (f > 0) {
      playAdditiveNote(ac, f, at, stepDur * 1.75, boss ? 0.15 : 0.13, [
        [1, 1.0, 'triangle'],
        [2, 0.35, 'sine'],
        [4, 0.12, 'sine'],
      ]);
    }
  }

  // LAYER 5 (Lv 6+ or Sugar Fever): High-Octave Shimmer Bell Counter-Arp
  if (lv >= 6 || fever) {
    if (s16 === 0 || s16 === 6 || s16 === 10 || s16 === 14) {
      const chord = MUSIC_CHORDS[bar];
      const shimmerF = chord[(s16 >> 1) % 4] * 4;
      playAdditiveNote(ac, shimmerF, at, stepDur * 1.4, 0.075, [
        [1, 1.0, 'sine'],
        [2, 0.3, 'sine'],
      ]);
    }
  }
}

function tickMusicScheduler() {
  if (state.phase !== 'playing' || !save.soundOn || !save.musicOn || document.hidden) return;
  const ac = ensureAudio();
  if (!ac || ac.state !== 'running') return;
  if (nextNoteAt < ac.currentTime) nextNoteAt = ac.currentTime + 0.03;
  const lookAhead = ac.currentTime + 0.12;
  while (nextNoteAt < lookAhead) {
    const stepDur = 60 / currentMusicBpm() / 4; // 16th note
    scheduleMusicStep(ac, musicStep, nextNoteAt, stepDur);
    nextNoteAt += stepDur;
    musicStep = (musicStep + 1) % 64;
  }
}

function startMusicLoop() {
  if (musicTimer) return;
  musicStep = 0;
  nextNoteAt = 0;
  musicTimer = setInterval(tickMusicScheduler, 35);
}

function stopMusicLoop() {
  if (musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}

/* ---------- Game State ---------- */
const state = {
  phase: 'title', // 'title' | 'playing' | 'paused' | 'over'
  reg: 0,
  typedBuf: '',
  score: 0,
  runCoins: 0,
  level: 1,
  levelClears: 0,
  gatekeeperActive: false,
  gatekeepersBeaten: 0,
  shields: 3,
  maxShields: 3,
  combo: 0,
  maxCombo: 0,
  comboMs: 0,
  comboMaxMs: 4200,
  fever: 0,          // 0..100
  feverMs: 0,        // >0 when Sugar Fever active
  freezeMs: 0,       // >0 when Frozen
  lastKillAt: 0,
  fastestMs: 999999,
  totalClears: 0,
  spawnTimerMs: 600,
  nextId: 1,
  packets: [],       // { id, lane, y, val, hex, speed, bornAt, isGolden, isBoss, bossBits, scale }
  lasers: [],        // { x1, y1, x2, y2, color, life, maxLife }
  particles: [],     // { x, y, vx, vy, r, color, life, maxLife, star }
  rings: [],         // { x, y, r, maxR, color, life, maxLife }
  floaters: [],      // { x, y, text, sub, color, life, maxLife }
  shakeMs: 0,
  shakeMag: 0,
  pwr: { emp: 2, freeze: 1, zap: 1, fever: 1 },
  crateTaps: 0,
  spinning: false,
};

function enabledBitCount() {
  const def = getLevelDef(state.level);
  let needed = def.bits;
  if (state.gatekeeperActive) {
    const boss = state.packets.find((p) => p.isBoss);
    needed = Math.max(needed, boss ? boss.bossBits : def.bossBits);
  }
  // Always Nibble (4-bit) minimum; switch to Byte (8-bit) when > 4 bits are active
  return needed > 4 ? 8 : 4;
}

function startNewRun() {
  state.phase = 'playing';
  state.reg = 0;
  state.typedBuf = '';
  state.score = 0;
  state.runCoins = 0;
  state.level = 1;
  state.levelClears = 0;
  state.gatekeeperActive = false;
  state.gatekeepersBeaten = 0;
  state.maxShields = hasPassive('shield_plus') ? 4 : 3;
  state.shields = state.maxShields;
  state.combo = 0;
  state.maxCombo = 0;
  state.comboMs = 0;
  state.comboMaxMs = hasPassive('combo_ext') ? 5600 : 4200;
  state.fever = 0;
  state.feverMs = 0;
  state.freezeMs = 0;
  state.lastKillAt = performance.now();
  state.fastestMs = 999999;
  state.totalClears = 0;
  state.spawnTimerMs = 450;
  state.packets = [];
  state.lasers = [];
  state.particles = [];
  state.rings = [];
  state.floaters = [];
  state.pwr = {
    emp: 2,
    freeze: hasPassive('frost_cap') ? 2 : 1,
    zap: 1,
    fever: 1,
  };
  $('bcx-overlay').hidden = true;
  $('bcx-ov-secondary').hidden = true;
  $('bcx-settings-modal').hidden = true;
  $('bcx-boss-alert').hidden = true;
  spawnPacket();
  spawnPacket();
  startMusicLoop();
  renderAllUi();
}

/* ---------- Spawning & Gatekeeper Logic ---------- */
function laneX(lane) {
  const pad = 56;
  const span = FIELD_W - pad * 2;
  return pad + (span * lane) / (LANES - 1);
}

function pickFreeLane() {
  const occ = new Set();
  for (const p of state.packets) {
    if (p.y < 88) occ.add(p.lane);
  }
  const free = [];
  for (let i = 0; i < LANES; i++) if (!occ.has(i)) free.push(i);
  const pool = free.length ? free : [0, 1, 2, 3, 4];
  return pool[Math.floor(Math.random() * pool.length)];
}

function spawnPacket() {
  if (state.gatekeeperActive) return;
  const def = getLevelDef(state.level);
  const maxOnScreen = state.level <= 2 ? 5 : 6;
  if (state.packets.length >= maxOnScreen) return;

  const lane = pickFreeLane();
  // On early levels, bias heavily toward easy 1-bit & 2-bit numbers so players can chain fast!
  const easyLv1 = [1, 2, 4, 3, 5, 6, 1, 2, 4, 7];
  const easyLv2 = [1, 2, 4, 8, 3, 5, 6, 9, 10, 12, 7, 15];
  let val;
  if (state.level === 1) {
    val = easyLv1[Math.floor(Math.random() * easyLv1.length)];
  } else if (state.level === 2 && Math.random() < 0.72) {
    val = easyLv2[Math.floor(Math.random() * easyLv2.length)];
  } else {
    val = 1 + Math.floor(Math.random() * def.maxVal);
  }
  // 28% chance to echo an existing packet's value for juicy multi-kill double crushes!
  if (state.packets.length > 0 && Math.random() < 0.28) {
    val = state.packets[Math.floor(Math.random() * state.packets.length)].val;
  }
  if (val === state.reg && val > 1) val = (val ^ 1) || 1;

  const goldOdds = (state.feverMs > 0 ? 0.34 : 0.12) * (hasPassive('gold_magnet') ? 1.9 : 1.0);
  const isGolden = Math.random() < goldOdds;
  const isHex = save.hexMode === 'hex';

  state.packets.push({
    id: state.nextId++,
    lane,
    y: -26,
    val,
    hex: isHex,
    speed: def.speed * (0.9 + Math.random() * 0.24),
    bornAt: performance.now(),
    isGolden,
    isBoss: false,
    bossBits: def.bits,
    scale: 1,
  });
}

function spawnGatekeeperBoss() {
  const def = getLevelDef(state.level);
  state.gatekeeperActive = true;
  // Push back / clear normal packets with sparkles so the spotlight is 100% on the Boss!
  for (const p of state.packets) {
    burstParticles(laneX(p.lane), p.y, '#FFD43B', 10);
  }
  state.packets = [];
  state.reg = 0;

  // Pick a challenging higher-tier value with at least 3 set bits when possible
  let val = def.bossMin + Math.floor(Math.random() * Math.max(1, def.bossMax - def.bossMin + 1));
  for (let tries = 0; tries < 10; tries++) {
    const c = def.bossMin + Math.floor(Math.random() * Math.max(1, def.bossMax - def.bossMin + 1));
    const pop = c.toString(2).split('1').length - 1;
    if (pop >= 3) { val = c; break; }
  }

  state.packets.push({
    id: state.nextId++,
    lane: 2,
    y: -28,
    val,
    hex: save.hexMode === 'hex',
    speed: Math.max(18, def.speed * 0.62), // slower descent, higher bit-width tension
    bornAt: performance.now(),
    isGolden: false,
    isBoss: true,
    bossBits: def.bossBits,
    scale: 1.25,
  });

  $('bcx-boss-title').textContent = `👑 LV ${state.level + 1} GATEKEEPER (${def.bossBits}-BIT)!`;
  $('bcx-boss-sub').textContent = `Higher-tier challenge before Level ${state.level + 1} — crush it for a Loot Crate + Free Spin!`;
  $('bcx-boss-alert').hidden = false;
  state.shakeMs = 280;
  state.shakeMag = 6;
  sfxGatekeeperSpawn();
  renderKeys();
}

/* ---------- Effects ---------- */
function burstParticles(x, y, color, count = 18, rainbow = false) {
  const total = hasPassive('prism_fx') ? Math.round(count * 1.4) : count;
  for (let i = 0; i < total; i++) {
    const ang = (Math.PI * 2 * i) / total + (Math.random() - 0.5) * 0.5;
    const spd = 70 + Math.random() * 210;
    const col = (rainbow || hasPassive('prism_fx'))
      ? BIT_COLORS[Math.floor(Math.random() * BIT_COLORS.length)]
      : color;
    state.particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 30,
      r: 3 + Math.random() * 4.5,
      color: col,
      life: 0,
      maxLife: 420 + Math.random() * 340,
      star: Math.random() < 0.45,
    });
  }
}

function addRing(x, y, color, maxR = 68) {
  state.rings.push({ x, y, r: 8, maxR, color, life: 0, maxLife: 360 });
}

function addFloater(x, y, text, sub = '', color = '#FFE782') {
  state.floaters.push({ x, y, text, sub, color, life: 0, maxLife: 950 });
}

function topSetBitColor(val) {
  for (let b = 7; b >= 0; b--) {
    if ((val >> b) & 1) return BIT_COLORS[b];
  }
  return '#FF3DB4';
}

/* ---------- Matching, Timing Bonuses, Combos & Level Ups ---------- */
function getActiveTarget() {
  if (state.packets.length === 0) return null;
  let lowest = state.packets[0];
  for (const p of state.packets) {
    if (p.y > lowest.y) lowest = p;
  }
  return lowest;
}

function getMatchingPackets() {
  if (save.targetMode === 'seq') {
    const active = getActiveTarget();
    return (active && active.val === state.reg) ? [active] : [];
  }
  return state.packets.filter((p) => p.val === state.reg);
}

function checkMatches(forceTarget = null) {
  if (state.phase !== 'playing') return;
  const hits = forceTarget ? [forceTarget] : getMatchingPackets();
  if (hits.length === 0) return;

  const now = performance.now();
  const multi = hits.length;
  let clearedBoss = false;

  for (const p of hits) {
    const px = laneX(p.lane);
    const py = p.y;
    const col = p.isBoss ? '#FFD43B' : (p.isGolden ? '#FFE44D' : topSetBitColor(p.val));

    // Laser beam from bottom register core to packet
    state.lasers.push({ x1: FIELD_W / 2, y1: FIELD_H - 8, x2: px, y2: py, color: col, life: 0, maxLife: 240 });
    burstParticles(px, py, col, p.isBoss ? 48 : 24, p.isBoss || multi > 1);
    addRing(px, py, col, p.isBoss ? 120 : 72);

    // Timing bonus
    const elapsed = Math.max(150, Math.min(now - p.bornAt, now - state.lastKillAt));
    if (elapsed < state.fastestMs) state.fastestMs = elapsed;
    let timingMult = 1.0;
    let timingLbl = '';
    let timingTier = 0;
    if (elapsed < 1100) {
      timingMult = hasPassive('fast_bonus') ? 3.5 : 3.0;
      timingLbl = '⚡ INSTANT ×3!';
      timingTier = 2;
    } else if (elapsed < 2000) {
      timingMult = hasPassive('fast_bonus') ? 2.3 : 2.0;
      timingLbl = '🔥 LIGHTNING ×2!';
      timingTier = 2;
    } else if (elapsed < 3200) {
      timingMult = 1.5;
      timingLbl = '✨ QUICK ×1.5';
      timingTier = 1;
    }

    state.combo++;
    if (state.combo > state.maxCombo) state.maxCombo = state.combo;
    state.comboMs = state.comboMaxMs;
    state.totalClears++;

    const comboMult = Math.min(20, 1 + Math.floor(state.combo / 2));
    const feverMult = state.feverMs > 0 ? 2 : 1;
    const prismMult = hasPassive('prism_fx') ? 1.1 : 1.0;
    const bossMult = p.isBoss ? 5 : 1;
    const basePts = (60 + state.level * 25) * bossMult;
    const pts = Math.round(basePts * comboMult * timingMult * feverMult * prismMult * (multi > 1 ? multi : 1));
    state.score += pts;

    // Coins
    let coins = (p.isGolden ? 18 : 4) * feverMult + (timingTier >= 2 ? 4 : 0) + (p.isBoss ? 50 : 0);
    if (multi > 1) coins += 12 * multi;
    save.coins += coins;
    state.runCoins += coins;
    if (p.isGolden) sfxCoin();

    // Fever charge
    if (state.feverMs <= 0) {
      const fGain = (9 + timingTier * 4 + (multi > 1 ? 10 : 0)) * (hasPassive('fever_fast') ? 1.28 : 1.0);
      state.fever = Math.min(100, state.fever + fGain);
      if (state.fever >= 100) triggerSugarFever();
    }

    // Milestone: every 10-combo chain grants a Free Slot Spin!
    if (state.combo > 0 && state.combo % 10 === 0) {
      save.spins++;
      addFloater(FIELD_W / 2, 74, `🎰 ${state.combo}× CHAIN! +1 FREE SPIN!`, '', '#FF79D1');
      sfxCoin();
    }

    const callout = p.isBoss
      ? '👑 GATEKEEPER CRUSHED!'
      : (multi > 1
        ? `💥 ${multi}× MULTI-CRUSH!`
        : (state.combo >= 4 ? CANDY_CALLOUTS[Math.min(CANDY_CALLOUTS.length - 1, Math.floor(state.combo / 3))] : `+${pts}`));

    addFloater(px, py - 10, callout, timingLbl || `+${pts} · +${coins}🪙`, col);

    // Feed shared Burnout mastery & Robot Calm
    recordBitBash({ gameId: 'bits_crush', inputMode: 'keys', targetVal: p.val, ok: true });
    addRobotCalm(p.isBoss ? 8 : 2, 'bits_crush', p.isBoss ? 'Gatekeeper crushed' : 'Bit crush');

    if (p.isBoss) {
      clearedBoss = true;
    } else {
      state.levelClears++;
    }
    sfxMatch(state.combo, timingTier);
  }

  if (multi > 1) {
    sfxMultiKill();
    state.shakeMs = 220;
    state.shakeMag = 5;
  }

  const hitIds = new Set(hits.map((p) => p.id));
  state.packets = state.packets.filter((p) => !hitIds.has(p.id));
  state.reg = 0;
  state.typedBuf = '';
  state.lastKillAt = now;

  if (clearedBoss) {
    onLevelUp();
  } else {
    const def = getLevelDef(state.level);
    // Candy-Crush twist: 1 clear before Level Up -> spawn higher-level Gatekeeper!
    if (!state.gatekeeperActive && state.levelClears >= def.clears - 1) {
      spawnGatekeeperBoss();
    }
  }

  if (state.score > save.bestScore) save.bestScore = state.score;
  persistSave();
  renderAllUi();
}

function triggerSugarFever() {
  state.fever = 100;
  state.feverMs = 8500;
  state.shakeMs = 300;
  state.shakeMag = 6;
  sfxFeverStart();
  addFloater(FIELD_W / 2, 130, '🔥 SUGAR FEVER! 2× SCORE & SLOW-MO!', 'GOLDEN COINS RAINING!', '#FFD43B');
  burstParticles(FIELD_W / 2, 140, '#FFD43B', 42, true);
}

function onLevelUp() {
  state.gatekeeperActive = false;
  state.gatekeepersBeaten++;
  $('bcx-boss-alert').hidden = true;
  state.level++;
  state.levelClears = 0;
  if (state.level > save.bestLevel) save.bestLevel = state.level;

  // Juicy level-up rewards: Guaranteed Loot Crate + Free Slot Spin + Shared Bytes!
  save.crates++;
  save.spins++;
  earnSharedBytes(25 + state.level * 10, 'bits_crush', `Level ${state.level} Gatekeeper`);
  if (state.shields < state.maxShields) state.shields++;

  sfxLevelUp();
  state.shakeMs = 350;
  state.shakeMag = 7;
  burstParticles(FIELD_W / 2, FIELD_H / 2, '#FFD43B', 60, true);
  addFloater(FIELD_W / 2, 110, `🎉 LEVEL ${state.level} UNLOCKED!`, '+1 🎁 CRATE · +1 🎰 SPIN · +1 🛡️', '#2DFF7A');
  persistSave();
  renderKeys();
}

function onPacketBreach(p) {
  state.shields--;
  state.combo = 0;
  state.comboMs = 0;
  state.shakeMs = 340;
  state.shakeMag = 9;
  sfxDamage();
  burstParticles(laneX(p.lane), DANGER_Y, '#FF3B5C', 28);

  if (p.isBoss) {
    // Classic Candy Crush "SO CLOSE!" setback: knock back 3 clears before retrying Gatekeeper!
    state.gatekeeperActive = false;
    $('bcx-boss-alert').hidden = true;
    state.levelClears = Math.max(0, state.levelClears - 3);
    addFloater(FIELD_W / 2, 150, '💔 GATEKEEPER ESCAPED!', '-3 PROGRESS · LOCK IN!', '#FF3B5C');
    renderKeys();
  } else {
    addFloater(laneX(p.lane), DANGER_Y - 22, '💥 SHIELD HIT!', '', '#FF3B5C');
  }

  if (state.shields <= 0) {
    endRun();
  }
}

function endRun() {
  state.phase = 'over';
  stopMusicLoop();
  state.gatekeeperActive = false;
  $('bcx-boss-alert').hidden = true;
  if (state.score > save.bestScore) save.bestScore = state.score;
  persistSave();
  recordGameSession('bits_crush', { score: state.score, level: state.level, maxCombo: state.maxCombo });

  $('bcx-ov-badge').textContent = 'RUN COMPLETE';
  $('bcx-ov-title').textContent = state.gatekeepersBeaten > 0 ? '🏆 SUGAR RUSH!' : '💥 CPU BREACHED!';
  $('bcx-ov-desc').textContent = 'Spend your coins & tokens on the 🎰 Slot Machine or crack open 🎁 Loot Crates for permanent upgrades!';
  $('bcx-ov-stats').hidden = false;
  $('bcx-ov-secondary').hidden = false;
  $('bcx-st-score').textContent = state.score.toLocaleString();
  $('bcx-st-lv').textContent = String(state.level);
  $('bcx-st-combo').textContent = `${state.maxCombo}×`;
  $('bcx-st-fast').textContent = state.fastestMs < 999999 ? `${(state.fastestMs / 1000).toFixed(2)}s` : '—';
  $('bcx-st-boss').textContent = String(state.gatekeepersBeaten);
  $('bcx-st-coins').textContent = String(state.runCoins);
  $('bcx-play-btn').textContent = '▶ PLAY AGAIN';
  $('bcx-overlay').hidden = false;
  renderAllUi();
}

/* ---------- Power-Ups ---------- */
function usePowerUp(kind) {
  if (state.phase !== 'playing') return;
  if ((state.pwr[kind] || 0) <= 0) return;

  if (kind === 'emp') {
    state.pwr.emp--;
    sfxPowerUp('emp');
    state.shakeMs = 280;
    state.shakeMag = 7;
    addRing(FIELD_W / 2, DANGER_Y, '#FFD43B', 260);
    // Destroy lowest non-boss packet (or push boss way back!)
    let lowest = null;
    for (const p of state.packets) {
      if (!lowest || p.y > lowest.y) lowest = p;
    }
    for (const p of state.packets) p.y = Math.max(-10, p.y - 95);
    if (lowest && !lowest.isBoss) {
      checkMatches(lowest);
    } else if (lowest && lowest.isBoss) {
      addFloater(laneX(lowest.lane), lowest.y, '⚡ EMP PUSHBACK!', 'BOSS KNOCKED BACK!', '#FFD43B');
    }
  } else if (kind === 'freeze') {
    state.pwr.freeze--;
    state.freezeMs = 6000;
    sfxPowerUp('freeze');
    addFloater(FIELD_W / 2, 140, '❄️ TIME FREEZE (6s)!', 'CHAIN EASY KILLS!', '#18E6FF');
  } else if (kind === 'zap') {
    if (state.packets.length === 0) return;
    state.pwr.zap--;
    sfxPowerUp('zap');
    let lowest = state.packets[0];
    for (const p of state.packets) if (p.y > lowest.y) lowest = p;
    state.reg = lowest.val;
    checkMatches(lowest);
  } else if (kind === 'fever') {
    state.pwr.fever--;
    triggerSugarFever();
  }
  renderAllUi();
}

/* ---------- Bit Key & Direct Keyboard Encoder Input ---------- */
function flipBit(bit) {
  if (state.phase !== 'playing') return;
  if (bit >= enabledBitCount()) return;
  state.typedBuf = '';
  state.reg ^= (1 << bit);
  const isOn = ((state.reg >> bit) & 1) === 1;
  sfxBitFlip(bit, isOn);
  renderKeys();
  renderRegBar();
  checkMatches();
}

function parseTypedBuf(buf) {
  if (!buf) return 0;
  const w = enabledBitCount();
  const padded = buf.slice(0, w).padEnd(w, '0');
  const n = parseInt(padded, 2);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n & ((1 << w) - 1);
}

function handleTypedChar(ch) {
  if (state.phase !== 'playing') return;
  if (ch !== '0' && ch !== '1') return;
  ensureAudio();
  const maxBits = enabledBitCount();
  if (state.typedBuf.length >= maxBits) return;
  state.typedBuf += ch;
  state.reg = parseTypedBuf(state.typedBuf);
  sfxTypeKey(state.reg);
  renderKeys();
  renderRegBar();
}

function handleBackspace() {
  if (state.phase !== 'playing') return;
  if (state.typedBuf.length > 0) {
    state.typedBuf = state.typedBuf.slice(0, -1);
    state.reg = parseTypedBuf(state.typedBuf);
    tone(260, 0.05, 'sine', 0.12, 0, 190);
    renderKeys();
    renderRegBar();
  } else if (state.reg !== 0) {
    clearReg();
  }
}

function handleTabNibble() {
  if (state.phase !== 'playing') return;
  const w = enabledBitCount();
  ensureAudio();
  if (w === 8) {
    if (state.typedBuf.length < 4) {
      // Pad & lock high nibble, jump to low nibble
      state.typedBuf = state.typedBuf.padEnd(4, '0');
      state.reg = parseTypedBuf(state.typedBuf);
      tone(520, 0.055, 'triangle', 0.14, 0, 660);
    } else if (state.typedBuf.length === 4) {
      // Already at nibble boundary (e.g. typed 4 bits + Tab): crisp confirmation tick
      tone(580, 0.045, 'triangle', 0.12, 0, 700);
    } else if (state.typedBuf.length < 8) {
      // Pad low nibble to finish the byte
      state.typedBuf = state.typedBuf.padEnd(8, '0');
      state.reg = parseTypedBuf(state.typedBuf);
      tone(660, 0.055, 'triangle', 0.14, 0, 780);
    }
  } else if (state.typedBuf.length > 0 && state.typedBuf.length < 4) {
    state.typedBuf = state.typedBuf.padEnd(4, '0');
    state.reg = parseTypedBuf(state.typedBuf);
    tone(520, 0.055, 'triangle', 0.14, 0, 660);
  }
  renderKeys();
  renderRegBar();
}

function handleEscDeleteNibble() {
  if (state.phase !== 'playing') return;
  ensureAudio();
  if (state.typedBuf.length > 4) {
    // Delete the low nibble, keeping the high nibble intact
    state.typedBuf = state.typedBuf.slice(0, 4);
    state.reg = parseTypedBuf(state.typedBuf);
    tone(280, 0.07, 'sine', 0.16, 0, 180);
    renderKeys();
    renderRegBar();
  } else if (state.typedBuf.length > 0) {
    // Delete the first/only nibble
    state.typedBuf = '';
    state.reg = 0;
    tone(220, 0.07, 'sine', 0.16, 0, 140);
    renderKeys();
    renderRegBar();
  } else if (state.reg !== 0) {
    // Mouse/touch piano keys: delete low nibble first in byte mode, else clear all
    if (enabledBitCount() === 8 && (state.reg & 0x0F) !== 0 && (state.reg & 0xF0) !== 0) {
      state.reg &= 0xF0;
      tone(280, 0.07, 'sine', 0.16, 0, 180);
      renderKeys();
      renderRegBar();
    } else {
      clearReg();
    }
  }
}

function submitEncoder() {
  if (state.phase !== 'playing') return;
  if (state.typedBuf.length === 0 && state.reg === 0) return;
  ensureAudio();
  const hits = getMatchingPackets();
  if (hits.length > 0) {
    checkMatches();
    return;
  }
  // Wrong answer: if it's wrong, it's wrong!
  const wrongVal = state.reg;
  const wrongTxt = state.typedBuf || String(wrongVal);
  sfxWrong();
  state.combo = 0;
  state.comboMs = 0;
  state.shakeMs = 170;
  state.shakeMag = 4.5;
  addFloater(FIELD_W / 2, DANGER_Y - 26, `✖ MISS! (${wrongTxt})`, 'COMBO RESET', '#FF3B5C');
  recordBitBash({ gameId: 'bits_crush', inputMode: 'keys', targetVal: wrongVal, ok: false });

  const regbar = $('bcx-regbar');
  regbar.classList.remove('is-wrong');
  void regbar.offsetWidth;
  regbar.classList.add('is-wrong');

  state.typedBuf = '';
  state.reg = 0;
  renderAllUi();
}

function clearReg() {
  if (state.phase !== 'playing') return;
  state.reg = 0;
  state.typedBuf = '';
  tone(220, 0.06, 'sine', 0.14, 0, 140);
  renderKeys();
  renderRegBar();
}

/* ---------- 3-Reel Slot Machine ---------- */
let wasPlayingBeforeModal = false;
function pauseForModal() {
  if (state.phase === 'playing') {
    wasPlayingBeforeModal = true;
    state.phase = 'paused';
  }
}
function resumeFromModal() {
  if (wasPlayingBeforeModal && state.phase === 'paused') {
    state.phase = 'playing';
  }
  wasPlayingBeforeModal = false;
}

function openSlotModal() {
  pauseForModal();
  $('bcx-slot-modal').hidden = false;
  renderSlotUi();
}

function closeSlotModal() {
  if (state.spinning) return;
  $('bcx-slot-modal').hidden = true;
  resumeFromModal();
  renderAllUi();
}

function renderSlotUi() {
  $('bcx-slot-spins-lbl').textContent = `🎟 ${save.spins} Free Spin${save.spins === 1 ? '' : 's'}`;
  $('bcx-slot-coins-lbl').textContent = `🪙 ${save.coins} Coins`;
  $('bcx-spin-free-btn').disabled = state.spinning || save.spins <= 0;
  $('bcx-spin-coin-btn').disabled = state.spinning || save.coins < 60;
}

function spinSlots(useCoins) {
  if (state.spinning) return;
  if (useCoins) {
    if (save.coins < 60) return;
    save.coins -= 60;
  } else {
    if (save.spins <= 0) return;
    save.spins--;
  }
  persistSave();
  state.spinning = true;
  renderSlotUi();
  $('bcx-slot-result').textContent = 'Spinning... 🎰';

  const reels = [$('bcx-reel-0'), $('bcx-reel-1'), $('bcx-reel-2')];
  reels.forEach((r) => { r.classList.remove('is-win'); r.classList.add('is-spinning'); });

  // Roll outcome (Lucky 7s passive boosts triple/double odds!)
  const luck = hasPassive('slot_luck') ? 0.2 : 0;
  const roll = Math.random();
  let finalSyms;
  if (roll < 0.24 + luck) {
    // Triple Jackpot!
    const sym = SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)];
    finalSyms = [sym, sym, sym];
  } else if (roll < 0.72 + luck * 0.5) {
    // Pair win!
    const sym = SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)];
    let other = SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)];
    if (other === sym) other = SLOT_SYMS[(SLOT_SYMS.indexOf(sym) + 1) % SLOT_SYMS.length];
    finalSyms = [sym, sym, other];
  } else {
    // 3 distinct (still pays small consolation coins so it always feels fun!)
    finalSyms = ['🍒', '⚡', '❄️'];
  }

  let ticks = 0;
  const iv = setInterval(() => {
    ticks++;
    sfxSlotTick();
    for (let i = 0; i < 3; i++) {
      if (ticks < 8 + i * 6) {
        reels[i].textContent = SLOT_SYMS[Math.floor(Math.random() * SLOT_SYMS.length)];
      } else if (ticks === 8 + i * 6) {
        reels[i].textContent = finalSyms[i];
        reels[i].classList.remove('is-spinning');
        sfxSlotStop(i);
      }
    }
    if (ticks >= 22) {
      clearInterval(iv);
      state.spinning = false;
      resolveSlotOutcome(finalSyms, reels);
    }
  }, 65);
}

function resolveSlotOutcome(syms, reels) {
  const [a, b, c] = syms;
  let msg = '';
  if (a === b && b === c) {
    reels.forEach((r) => r.classList.add('is-win'));
    sfxJackpot();
    if (a === '💎') {
      save.crates += 2;
      save.coins += 500;
      msg = '💎💎💎 MYTHIC JACKPOT! +2 Loot Crates & +500 Coins!';
    } else if (a === '🎁') {
      save.crates += 2;
      msg = '🎁🎁🎁 CRATE BONANZA! +2 Loot Crates!';
    } else if (a === '⚡') {
      state.pwr.emp += 3; state.pwr.zap += 2;
      msg = '⚡⚡⚡ POWER SURGE! +3 EMP & +2 Auto-Zap!';
    } else if (a === '❄️') {
      state.pwr.freeze += 3; state.pwr.fever += 2;
      msg = '❄️❄️❄️ CRYO FEVER! +3 Freeze & +2 Sugar Fever!';
    } else if (a === '🔥') {
      state.pwr.fever += 3; save.coins += 200;
      msg = '🔥🔥🔥 INFERNO! +3 Sugar Fever & +200 Coins!';
    } else {
      save.coins += 250;
      if (state.shields < state.maxShields) state.shields++;
      msg = '🍒🍒🍒 CHERRY JACKPOT! +250 Coins & +1 Shield!';
    }
  } else if (a === b || b === c || a === c) {
    const pair = a === b ? a : (b === c ? b : a);
    reels.forEach((r, i) => { if (syms[i] === pair) r.classList.add('is-win'); });
    sfxCoin();
    if (pair === '🎁' || pair === '💎') {
      save.crates += 1;
      msg = `${pair}${pair} BONUS WIN! +1 Loot Crate!`;
    } else if (pair === '⚡') {
      state.pwr.emp += 1; state.pwr.zap += 1;
      msg = '⚡⚡ MINI-WIN! +1 EMP & +1 Auto-Zap!';
    } else if (pair === '❄️') {
      state.pwr.freeze += 1;
      msg = '❄️❄️ MINI-WIN! +1 Time Freeze!';
    } else if (pair === '🔥') {
      state.pwr.fever += 1;
      msg = '🔥🔥 MINI-WIN! +1 Sugar Fever!';
    } else {
      save.coins += 90;
      msg = '🍒🍒 SWEET PAIR! +90 Coins!';
    }
  } else {
    save.coins += 25;
    tone(523.25, 0.12, 'sine', 0.16);
    msg = 'Lucky Spark! +25 Consolation Coins!';
  }
  $('bcx-slot-result').textContent = msg;
  persistSave();
  renderSlotUi();
  renderAllUi();
}

/* ---------- Crackable Loot Crates & Permanent Unlocks ---------- */
function openLootModal() {
  pauseForModal();
  state.crateTaps = 0;
  $('bcx-loot-reveal').hidden = true;
  $('bcx-loot-modal').hidden = false;
  renderLootUi();
}

function closeLootModal() {
  $('bcx-loot-modal').hidden = true;
  resumeFromModal();
  renderAllUi();
}

function renderLootUi() {
  $('bcx-crate-stock').textContent = `Crates: ${save.crates}`;
  const cBtn = $('bcx-crate-btn');
  cBtn.disabled = save.crates <= 0;
  $('bcx-crate-icon').textContent = save.crates > 0 ? (state.crateTaps === 0 ? '🎁' : (state.crateTaps === 1 ? '📦' : '✨')) : '🔒';
  $('bcx-crate-tap').textContent = save.crates > 0
    ? `TAP ${3 - state.crateTaps}× TO CRACK OPEN!`
    : 'WIN CRATES FROM GATEKEEPERS & SLOTS';
  $('bcx-buy-crate-btn').disabled = save.coins < 120;

  const grid = $('bcx-unlocks-grid');
  grid.replaceChildren();
  for (const p of PASSIVE_DEFS) {
    const owned = hasPassive(p.id);
    const card = h('div', 'bcx-unlock-card' + (owned ? ' is-owned' : ''));
    const top = h('div', 'bcx-unlock-top');
    top.append(h('span', null, `${p.icon} ${p.name}`), h('span', null, owned ? '✓ ACTIVE' : '🔒'));
    card.append(top, h('div', 'bcx-unlock-desc', p.desc));
    grid.append(card);
  }
}

function tapLootCrate() {
  if (save.crates <= 0) return;
  const cBtn = $('bcx-crate-btn');
  cBtn.classList.remove('is-shake');
  void cBtn.offsetWidth;
  cBtn.classList.add('is-shake');
  state.crateTaps++;

  if (state.crateTaps < 3) {
    sfxCrateTap(state.crateTaps);
    renderLootUi();
    return;
  }

  // Crack open!
  state.crateTaps = 0;
  save.crates--;
  save.totalCratesOpened++;
  sfxCrateOpen();

  const locked = PASSIVE_DEFS.filter((p) => !hasPassive(p.id));
  let rewardMsg = '';
  if (locked.length > 0 && Math.random() < 0.72) {
    const pick = locked[Math.floor(Math.random() * locked.length)];
    save.passives.push(pick.id);
    if (pick.id === 'shield_plus') { state.maxShields = 4; state.shields = Math.min(4, state.shields + 1); }
    if (pick.id === 'combo_ext') state.comboMaxMs = 5600;
    rewardMsg = `🌟 NEW PERMANENT UNLOCK: ${pick.icon} ${pick.name} — ${pick.desc}`;
  } else {
    state.pwr.emp += 2;
    state.pwr.freeze += 1;
    state.pwr.zap += 1;
    state.pwr.fever += 1;
    save.coins += 140;
    save.spins += 1;
    rewardMsg = '🎉 EPIC POWER PACK! +2 EMP, +1 Freeze, +1 Zap, +1 Fever, +1 Spin & +140 Coins!';
  }

  const rev = $('bcx-loot-reveal');
  rev.textContent = rewardMsg;
  rev.hidden = false;
  persistSave();
  renderLootUi();
  renderAllUi();
}

function buyLootCrate() {
  if (save.coins < 120) return;
  save.coins -= 120;
  save.crates++;
  sfxCoin();
  persistSave();
  renderLootUi();
  renderAllUi();
}

/* ---------- UI Rendering ---------- */
function renderKeys() {
  const grid = $('bcx-keys-grid');
  if (grid.children.length !== 8) {
    grid.replaceChildren();
    for (let b = 7; b >= 0; b--) {
      const btn = h('button', 'bcx-key');
      btn.type = 'button';
      btn.dataset.bit = String(b);
      btn.setAttribute('aria-label', String(1 << b));
      const led = h('span', 'bcx-key-led');
      const body = h('span', 'bcx-key-body');
      const wt = h('span', 'bcx-key-wt', String(1 << b));
      btn.append(led, body, wt);
      btn.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        e.preventDefault();
        flipBit(b);
      });
      grid.append(btn);
    }
  }
  const en = enabledBitCount();
  grid.classList.toggle('is-byte-mode', en === 8);
  const cursorBit = (state.phase === 'playing' && state.typedBuf.length > 0)
    ? (en - state.typedBuf.length)
    : -1;
  for (const btn of grid.children) {
    const b = Number(btn.dataset.bit);
    const locked = b >= en;
    const isOn = ((state.reg >> b) & 1) === 1;
    btn.classList.toggle('is-locked', locked);
    btn.classList.toggle('is-on', isOn && !locked);
    btn.classList.toggle('is-cursor', !locked && b === cursorBit);
    btn.setAttribute('aria-pressed', String(isOn && !locked));
    btn.disabled = locked;
  }
}

function renderRegBar() {
  const w = enabledBitCount();
  const modeTag = w === 8 ? 'BYTE' : 'NIBBLE';
  const typing = state.typedBuf.length > 0;
  $('bcx-regbar').classList.toggle('is-armed', typing);
  const padded = typing ? state.typedBuf.padEnd(w, '_') : '';
  $('bcx-reg-val').textContent = typing
    ? (w === 8 ? `${padded.slice(0, 4)} ${padded.slice(4)}` : padded)
    : String(state.reg);
  $('bcx-reg-caret').hidden = true;
  $('bcx-reg-enter').hidden = !typing;
  $('bcx-reg-hex').textContent = typing
    ? `= ${state.reg} (0x${state.reg.toString(16).toUpperCase().padStart(2, '0')})`
    : `${modeTag} · 0x${state.reg.toString(16).toUpperCase().padStart(2, '0')}`;
  const parts = [];
  for (let b = 7; b >= 0; b--) if ((state.reg >> b) & 1) parts.push(String(1 << b));
  $('bcx-reg-sum').textContent = parts.length
    ? parts.join(' + ')
    : (typing ? (w === 8 && state.typedBuf.length <= 4 ? 'Tab → low nibble · Enter to fire' : 'Press Enter to fire!') : (w === 8 ? 'nibble · Tab · nibble · Enter' : 'Type 4-bit nibble (0/1) + Enter'));
}

function renderAllUi() {
  const def = getLevelDef(state.level);
  $('bcx-coins-pill').textContent = `🪙 ${save.coins}`;
  $('bcx-best-pill').textContent = `🏆 ${save.bestScore.toLocaleString()}`;
  $('bcx-spins-cnt').textContent = String(save.spins);
  $('bcx-crates-cnt').textContent = String(save.crates);
  $('bcx-slot-btn').classList.toggle('has-alert', save.spins > 0);
  $('bcx-loot-btn').classList.toggle('has-alert', save.crates > 0);
  const fmtBtn = $('bcx-fmt-btn');
  fmtBtn.textContent = save.hexMode === 'hex' ? 'HEX (0x)' : 'DEC (0–9)';
  fmtBtn.classList.toggle('is-off', false);
  const modeBtn = $('bcx-mode-btn');
  modeBtn.textContent = save.targetMode === 'seq' ? 'SEQUENTIAL' : 'RANDOM';
  const mOn = save.soundOn && save.musicOn;
  $('bcx-music-btn').textContent = mOn ? '🎵 ON' : '🔕 OFF';
  $('bcx-music-btn').classList.toggle('is-off', !mOn);
  $('bcx-music-btn').setAttribute('aria-pressed', String(mOn));
  $('bcx-sound-btn').textContent = save.soundOn ? '🔊 ON' : '🔇 OFF';
  $('bcx-sound-btn').classList.toggle('is-off', !save.soundOn);
  $('bcx-sound-btn').setAttribute('aria-pressed', String(save.soundOn));

  $('bcx-life-val').textContent = '🛡️'.repeat(Math.max(0, state.shields)) + '🖤'.repeat(Math.max(0, state.maxShields - state.shields));
  $('bcx-lv-lbl').textContent = `LV ${state.level} · ${def.name}`;
  $('bcx-lv-prog-txt').textContent = state.gatekeeperActive
    ? '👑 BOSS!'
    : `${state.levelClears} / ${def.clears}`;
  const lvPct = state.gatekeeperActive ? 98 : Math.min(96, Math.round((state.levelClears * 100) / def.clears));
  $('bcx-lv-fill').style.width = `${lvPct}%`;

  const comboMult = Math.min(20, 1 + Math.floor(state.combo / 2));
  $('bcx-combo-val').textContent = `${comboMult}×`;
  $('bcx-streak-txt').textContent = state.combo > 0 ? `${state.combo}🔥` : '';
  $('bcx-combo-fill').style.width = `${Math.max(0, Math.min(100, (state.comboMs / state.comboMaxMs) * 100))}%`;
  $('bcx-score-val').textContent = state.score.toLocaleString();

  const fevPct = state.feverMs > 0 ? Math.round((state.feverMs / 8500) * 100) : Math.round(state.fever);
  $('bcx-fever-fill').style.width = `${Math.max(0, Math.min(100, fevPct))}%`;
  $('bcx-fever-wrap').classList.toggle('is-active', state.feverMs > 0);
  $('bcx-app').classList.toggle('is-fever', state.feverMs > 0);
  $('bcx-fever-lbl').textContent = state.feverMs > 0
    ? `🔥 SUGAR FEVER ACTIVE · 2× SCORE! (${(state.feverMs / 1000).toFixed(1)}s)`
    : `🔥 FEVER ${Math.round(state.fever)}%`;

  $('bcx-cnt-emp').textContent = String(state.pwr.emp);
  $('bcx-cnt-freeze').textContent = String(state.pwr.freeze);
  $('bcx-cnt-zap').textContent = String(state.pwr.zap);
  $('bcx-cnt-fever').textContent = String(state.pwr.fever);
  $('bcx-pwr-emp').disabled = state.phase !== 'playing' || state.pwr.emp <= 0;
  $('bcx-pwr-freeze').disabled = state.phase !== 'playing' || state.pwr.freeze <= 0;
  $('bcx-pwr-zap').disabled = state.phase !== 'playing' || state.pwr.zap <= 0 || state.packets.length === 0;
  $('bcx-pwr-fever').disabled = state.phase !== 'playing' || state.pwr.fever <= 0;

  const pStrip = $('bcx-passives-strip');
  pStrip.replaceChildren();
  if (save.passives.length === 0) {
    pStrip.textContent = 'None unlocked yet — open 🎁 Loot Crates!';
  } else {
    for (const id of save.passives) {
      const pd = PASSIVE_DEFS.find((x) => x.id === id);
      if (pd) pStrip.append(h('span', 'bcx-passive-chip', `${pd.icon} ${pd.name}`));
    }
  }
  renderKeys();
  renderRegBar();
}

/* ---------- Canvas Renderer ---------- */
const canvas = $('bcx-canvas');
const ctx = canvas.getContext('2d');

function drawRoundedRect(x, y, w, hh, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + hh, r);
  ctx.arcTo(x + w, y + hh, x, y + hh, r);
  ctx.arcTo(x, y + hh, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStar(x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function renderCanvas(now) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width > 40 && rect.height > 40) {
    const nextH = Math.max(280, Math.min(760, Math.round(FIELD_W * (rect.height / rect.width))));
    if (Math.abs(nextH - FIELD_H) >= 4) {
      FIELD_H = nextH;
      DANGER_Y = FIELD_H - 42;
    }
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== FIELD_W * dpr || canvas.height !== FIELD_H * dpr) {
    canvas.width = FIELD_W * dpr;
    canvas.height = FIELD_H * dpr;
  }
  ctx.save();
  ctx.scale(dpr, dpr);

  if (state.shakeMs > 0) {
    const sx = (Math.random() - 0.5) * state.shakeMag * 2;
    const sy = (Math.random() - 0.5) * state.shakeMag * 2;
    ctx.translate(sx, sy);
  }

  // Glossy candy-synth background
  const bg = ctx.createLinearGradient(0, 0, 0, FIELD_H);
  if (state.feverMs > 0) {
    bg.addColorStop(0, '#3d0c5c');
    bg.addColorStop(0.5, '#260842');
    bg.addColorStop(1, '#18052c');
  } else if (state.freezeMs > 0) {
    bg.addColorStop(0, '#0a2540');
    bg.addColorStop(1, '#091229');
  } else {
    bg.addColorStop(0, '#1e0b3a');
    bg.addColorStop(1, '#0d051f');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);

  // 5 glowing lane rails
  for (let i = 0; i < LANES; i++) {
    const lx = laneX(i);
    ctx.strokeStyle = state.feverMs > 0
      ? 'rgba(255, 212, 59, 0.22)'
      : 'rgba(255, 121, 209, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, DANGER_Y);
    ctx.stroke();
  }

  // Danger laser line
  const dangerGlow = ctx.createLinearGradient(0, DANGER_Y - 12, 0, DANGER_Y + 12);
  dangerGlow.addColorStop(0, 'rgba(255, 59, 92, 0)');
  dangerGlow.addColorStop(0.5, 'rgba(255, 59, 92, 0.5)');
  dangerGlow.addColorStop(1, 'rgba(255, 59, 92, 0)');
  ctx.fillStyle = dangerGlow;
  ctx.fillRect(0, DANGER_Y - 12, FIELD_W, 24);
  ctx.strokeStyle = '#FF3B5C';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(0, DANGER_Y);
  ctx.lineTo(FIELD_W, DANGER_Y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bottom CPU emitter core
  ctx.fillStyle = '#FF3DB4';
  ctx.beginPath();
  ctx.arc(FIELD_W / 2, FIELD_H - 4, 16, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#FFE782';
  ctx.beginPath();
  ctx.arc(FIELD_W / 2, FIELD_H - 4, 8, Math.PI, 0);
  ctx.fill();

  // Falling candy-neon packets
  const seqActiveId = (save.targetMode === 'seq' && state.packets.length > 0)
    ? getActiveTarget()?.id
    : null;
  for (const p of state.packets) {
    const isSeqActive = seqActiveId !== null && p.id === seqActiveId;
    const isSeqWaiting = seqActiveId !== null && p.id !== seqActiveId;
    const px = laneX(p.lane);
    const py = p.y;
    const pulse = 1 + Math.sin(now * (isSeqActive ? 0.014 : 0.008) + p.id) * (isSeqActive ? 0.065 : 0.04);
    const w = (p.isBoss ? 124 : 76) * pulse;
    const hh = (p.isBoss ? 52 : 40) * pulse;
    const col = isSeqActive
      ? '#00FFE6'
      : (p.isBoss ? '#FFD43B' : (p.isGolden ? '#FFE44D' : topSetBitColor(p.val)));

    // Outer glow (extra-bright pulsing lock-on aura for active target in Sequential mode)
    ctx.save();
    if (isSeqWaiting) ctx.globalAlpha = 0.56;
    if (isSeqActive) {
      ctx.save();
      ctx.shadowColor = '#FFD43B';
      ctx.shadowBlur = 32;
      drawRoundedRect(px - w / 2 - 5, py - hh / 2 - 5, w + 10, hh + 10, p.isBoss ? 20 : 17);
      ctx.strokeStyle = '#FFD43B';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#FFD43B';
      ctx.beginPath();
      ctx.moveTo(px, py - hh / 2 - 8);
      ctx.lineTo(px - 7, py - hh / 2 - 17);
      ctx.lineTo(px + 7, py - hh / 2 - 17);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.shadowColor = col;
    ctx.shadowBlur = isSeqActive ? 28 : (p.isBoss ? 24 : 14);
    drawRoundedRect(px - w / 2, py - hh / 2, w, hh, p.isBoss ? 16 : 13);
    const fillG = ctx.createLinearGradient(px, py - hh / 2, px, py + hh / 2);
    if (p.isBoss) {
      fillG.addColorStop(0, '#ff2e93');
      fillG.addColorStop(1, '#7a0c52');
    } else if (p.isGolden) {
      fillG.addColorStop(0, '#ffe866');
      fillG.addColorStop(1, '#d48200');
    } else {
      fillG.addColorStop(0, '#3b1566');
      fillG.addColorStop(1, '#1a0933');
    }
    ctx.fillStyle = fillG;
    ctx.fill();
    ctx.lineWidth = p.isBoss ? 3 : 2.5;
    ctx.strokeStyle = col;
    ctx.stroke();
    ctx.restore();

    // Glossy candy top highlight
    drawRoundedRect(px - w / 2 + 6, py - hh / 2 + 4, w - 12, hh * 0.32, 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fill();

    // Value label
    const txt = p.hex
      ? '0x' + p.val.toString(16).toUpperCase().padStart(2, '0')
      : String(p.val);
    ctx.font = `900 ${p.isBoss ? 22 : 18}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = p.isGolden ? '#291200' : '#FFFFFF';
    ctx.fillText(p.isBoss ? `👑 ${txt}` : (p.isGolden ? `🪙 ${txt}` : txt), px, py + 1);

    // Freeze ice outline
    if (state.freezeMs > 0) {
      drawRoundedRect(px - w / 2 - 2, py - hh / 2 - 2, w + 4, hh + 4, 15);
      ctx.strokeStyle = 'rgba(24, 230, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Plasma laser beams
  for (const l of state.lasers) {
    const a = 1 - l.life / l.maxLife;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = l.color;
    ctx.lineWidth = 7 * a;
    ctx.shadowColor = l.color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5 * a;
    ctx.stroke();
    ctx.restore();
  }

  // Shockwave rings
  for (const r of state.rings) {
    const t = r.life / r.maxLife;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3.5 * (1 - t);
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r + (r.maxR - r.r) * t, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Confetti / star particles
  for (const pt of state.particles) {
    const a = Math.max(0, 1 - pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    if (pt.star) drawStar(pt.x, pt.y, pt.r * 1.2, pt.color);
    else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Floating Candy-Crush callouts
  for (const f of state.floaters) {
    const t = f.life / f.maxLife;
    const a = t < 0.7 ? 1 : (1 - (t - 0.7) / 0.3);
    ctx.save();
    ctx.globalAlpha = Math.max(0, a);
    ctx.font = '900 17px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(15, 5, 32, 0.9)';
    ctx.strokeText(f.text, f.x, f.y - t * 34);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - t * 34);
    if (f.sub) {
      ctx.font = '800 11px ui-monospace, monospace';
      ctx.strokeText(f.sub, f.x, f.y - t * 34 + 17);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(f.sub, f.x, f.y - t * 34 + 17);
    }
    ctx.restore();
  }

  ctx.restore();
}

/* ---------- Main Game Loop ---------- */
let lastTs = performance.now();
function loop(now) {
  const dt = Math.min(50, Math.max(0, now - lastTs));
  lastTs = now;

  if (state.phase === 'playing') {
    if (state.shakeMs > 0) state.shakeMs = Math.max(0, state.shakeMs - dt);
    if (state.freezeMs > 0) state.freezeMs = Math.max(0, state.freezeMs - dt);
    if (state.feverMs > 0) {
      state.feverMs = Math.max(0, state.feverMs - dt);
      if (state.feverMs === 0) {
        state.fever = 0;
        renderAllUi();
      }
    }

    if (state.combo > 0) {
      state.comboMs -= dt;
      if (state.comboMs <= 0) {
        state.combo = 0;
        state.comboMs = 0;
      }
    }

    // Spawn packets
    const def = getLevelDef(state.level);
    if (!state.gatekeeperActive && state.freezeMs <= 0) {
      state.spawnTimerMs -= dt;
      if (state.spawnTimerMs <= 0) {
        spawnPacket();
        state.spawnTimerMs = def.spawnMs * (state.feverMs > 0 ? 0.85 : 1.0);
      }
    }

    // Move falling packets
    const speedScale = state.freezeMs > 0 ? 0 : (state.feverMs > 0 ? 0.55 : 1.0);
    const breached = [];
    for (const p of state.packets) {
      p.y += (p.speed * (FIELD_H / 330) * speedScale * dt) / 1000;
      if (p.y >= DANGER_Y) breached.push(p);
    }
    if (breached.length > 0) {
      const bIds = new Set(breached.map((p) => p.id));
      state.packets = state.packets.filter((p) => !bIds.has(p.id));
      for (const p of breached) onPacketBreach(p);
    }

    // Update HUD bars smoothly
    $('bcx-combo-fill').style.width = `${Math.max(0, Math.min(100, (state.comboMs / state.comboMaxMs) * 100))}%`;
    if (state.feverMs > 0) {
      $('bcx-fever-fill').style.width = `${Math.round((state.feverMs / 8500) * 100)}%`;
      $('bcx-fever-lbl').textContent = `🔥 SUGAR FEVER ACTIVE · 2× SCORE! (${(state.feverMs / 1000).toFixed(1)}s)`;
    }
  }

  // Update visual FX even during pause/title
  for (const l of state.lasers) l.life += dt;
  state.lasers = state.lasers.filter((l) => l.life < l.maxLife);
  for (const r of state.rings) r.life += dt;
  state.rings = state.rings.filter((r) => r.life < r.maxLife);
  for (const pt of state.particles) {
    pt.life += dt;
    pt.x += (pt.vx * dt) / 1000;
    pt.y += (pt.vy * dt) / 1000;
    pt.vy += (280 * dt) / 1000;
  }
  state.particles = state.particles.filter((pt) => pt.life < pt.maxLife);
  for (const f of state.floaters) f.life += dt;
  state.floaters = state.floaters.filter((f) => f.life < f.maxLife);

  renderCanvas(now);
  requestAnimationFrame(loop);
}

/* ---------- Event Wiring ---------- */
function openSettingsModal() {
  pauseForModal();
  $('bcx-pause-btn').textContent = state.phase === 'paused' ? '▶ RESUME' : '✕ CLOSE';
  $('bcx-settings-modal').hidden = false;
  renderAllUi();
}
function closeSettingsModal() {
  $('bcx-settings-modal').hidden = true;
  resumeFromModal();
  renderAllUi();
}

$('bcx-settings-btn').addEventListener('click', openSettingsModal);
$('bcx-settings-close').addEventListener('click', closeSettingsModal);
$('bcx-play-btn').addEventListener('click', () => { ensureAudio(); startNewRun(); });
$('bcx-restart-btn').addEventListener('click', () => {
  $('bcx-settings-modal').hidden = true;
  wasPlayingBeforeModal = false;
  ensureAudio();
  startNewRun();
});
$('bcx-pause-btn').addEventListener('click', () => {
  if (!$('bcx-settings-modal').hidden) {
    closeSettingsModal();
    return;
  }
  if (state.phase === 'playing') {
    openSettingsModal();
  } else if (state.phase === 'paused') {
    closeSettingsModal();
  }
});

function toggleHexMode() {
  save.hexMode = save.hexMode === 'hex' ? 'dec' : 'hex';
  const isHex = save.hexMode === 'hex';
  for (const p of state.packets) p.hex = isHex;
  persistSave();
  renderAllUi();
}
function toggleTargetMode() {
  save.targetMode = save.targetMode === 'seq' ? 'any' : 'seq';
  persistSave();
  renderAllUi();
}
$('bcx-fmt-btn').addEventListener('click', toggleHexMode);
$('bcx-mode-btn').addEventListener('click', toggleTargetMode);
$('bcx-music-btn').addEventListener('click', () => {
  save.musicOn = !save.musicOn;
  if (save.musicOn && state.phase === 'playing') { ensureAudio(); startMusicLoop(); }
  persistSave();
  renderAllUi();
});
$('bcx-sound-btn').addEventListener('click', () => {
  save.soundOn = !save.soundOn;
  if (save.soundOn && save.musicOn && state.phase === 'playing') { ensureAudio(); startMusicLoop(); }
  persistSave();
  renderAllUi();
});

$('bcx-pwr-emp').addEventListener('click', () => usePowerUp('emp'));
$('bcx-pwr-freeze').addEventListener('click', () => usePowerUp('freeze'));
$('bcx-pwr-zap').addEventListener('click', () => usePowerUp('zap'));
$('bcx-pwr-fever').addEventListener('click', () => usePowerUp('fever'));
$('bcx-clr-btn').addEventListener('click', clearReg);

$('bcx-slot-btn').addEventListener('click', openSlotModal);
$('bcx-ov-slot-btn').addEventListener('click', openSlotModal);
$('bcx-slot-close').addEventListener('click', closeSlotModal);
$('bcx-spin-free-btn').addEventListener('click', () => spinSlots(false));
$('bcx-spin-coin-btn').addEventListener('click', () => spinSlots(true));

$('bcx-loot-btn').addEventListener('click', openLootModal);
$('bcx-ov-loot-btn').addEventListener('click', openLootModal);
$('bcx-loot-close').addEventListener('click', closeLootModal);
$('bcx-crate-btn').addEventListener('click', tapLootCrate);
$('bcx-buy-crate-btn').addEventListener('click', buyLootCrate);

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('bcx-settings-modal').hidden) {
    if (e.key === 'Escape') closeSettingsModal();
    return;
  }
  if (!$('bcx-slot-modal').hidden) {
    if (e.key === 'Escape') closeSlotModal();
    return;
  }
  if (!$('bcx-loot-modal').hidden) {
    if (e.key === 'Escape') closeLootModal();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (state.phase === 'title' || state.phase === 'over') {
      ensureAudio();
      startNewRun();
    } else if (state.phase === 'playing') {
      submitEncoder();
    }
    return;
  }
  if (state.phase === 'playing') {
    if (e.key === '0' || e.key === '1') {
      e.preventDefault();
      handleTypedChar(e.key);
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      handleBackspace();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      handleEscDeleteNibble();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      handleTabNibble();
      return;
    }
  }
  if (e.key === 'h' || e.key === 'H') {
    e.preventDefault();
    toggleHexMode();
  } else if (e.key === 't' || e.key === 'T') {
    e.preventDefault();
    toggleTargetMode();
  } else if (e.key === 'q' || e.key === 'Q' || e.key === ' ') {
    e.preventDefault();
    usePowerUp('emp');
  } else if (e.key === 'w' || e.key === 'W') {
    e.preventDefault();
    usePowerUp('freeze');
  } else if (e.key === 'e' || e.key === 'E') {
    e.preventDefault();
    usePowerUp('zap');
  } else if (e.key === 'r' || e.key === 'R') {
    e.preventDefault();
    usePowerUp('fever');
  } else if (e.key === 'c' || e.key === 'C') {
    e.preventDefault();
    clearReg();
  } else if (e.key === 'm' || e.key === 'M') {
    $('bcx-music-btn').click();
  } else if (e.key === 'p' || e.key === 'P') {
    $('bcx-pause-btn').click();
  }
});

renderAllUi();
requestAnimationFrame(loop);
