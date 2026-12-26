/* BURNOUT: Bubble Crush — 60fps Canvas Renderer, Milkdrop Visualizer, Winamp Voice/FX Synth,
 * Dockable Desktop Panels, Saga Road Map & Controller.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Strict CSP: zero inline HTML styles/scripts, zero innerHTML. */
import {
  GRID, STAGES_PER_LEVEL, TOTAL_STAGES,
  SP_HSTRIPE, SP_VSTRIPE, SP_BOMB, SP_RAINBOW, SP_ROCK,
  BUBBLE_META, LEVELS,
  levelForStage, unlockedLevelCount,
  createGameState, findValidMoves, trySwap, useCommandBooster, ensureJellyBoard,
} from './bubbles_engine.js?v=20261215.46';
import {
  addRobotCalm, recordMastery, recordGameSession, mountSharedStatusPill, reportCloudGameResult,
} from './hub_economy.js?v=20261225.298';
import {
  getCrossGameDifficulty, recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.300';
import {
  getSavedTheme, normalizeTheme, applyUnifiedTheme,
} from './theme_switcher.js?v=20261221.202';

const SAVE_KEY = 'burnout_bubble_crush_v1';
const LAYOUT_KEY = 'burnout_bc_layout_v1';
const DEFAULT_LAYOUT = { left: ['hud', 'fx'], right: ['deck'] };
const $ = (id) => document.getElementById(id);
const CONFETTI_COLS = ['#FF3B7F', '#00D4FF', '#FFD41C', '#2EDB56', '#9B5CFF', '#FF8C1A', '#FFFFFF'];

const CMD_SHORT = {
  li: 'Paint color',
  mv: 'Free swap',
  add: 'Blast 3×3',
  sub: 'Crack tile',
  xor: 'Flip color',
  and: 'Clear row',
  or: 'Clear col',
  slli: 'Row laser',
  srli: 'Col laser',
  lw: 'Make bomb',
  sw: 'Color bomb',
  beq: 'Zap color',
  jal: 'Supernova',
};

const LLAMA_DROPS = [
  { voice: "Bubble Crush! It really whips the llama's ass!", stamp: "🦙 WHIPS THE LLAMA'S ASS!" },
  { voice: "Winamp mode engaged! It really whips the llama's ass!", stamp: "🦙 WINAMP OVERDRIVE!" },
  { voice: "Maximum overclock! Whipping the llama's ass at sixty frames per second!", stamp: "⚡ 60 FPS LLAMA WHIP!" },
  { voice: "Register overflow! Sweet llama mercy!", stamp: "🦙 REGISTER OVERFLOW!" },
];

/* ---------- Progress & Panel Layout Persistence ---------- */
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return {
        highestUnlocked: Math.max(0, Math.min(TOTAL_STAGES - 1, d.highestUnlocked | 0)),
        stars: (d.stars && typeof d.stars === 'object') ? d.stars : {},
        clearedCount: d.clearedCount | 0,
        winStreak: Math.max(0, d.winStreak | 0),
        soundOn: d.soundOn !== false,
        voiceOn: d.voiceOn !== false,
        milkdropOn: d.milkdropOn !== false,
        theme: getSavedTheme(normalizeTheme(d.theme, 'pastel')),
      };
    }
  } catch (_) {}
  return {
    highestUnlocked: 0,
    stars: {},
    clearedCount: 0,
    winStreak: 0,
    soundOn: true,
    voiceOn: true,
    milkdropOn: true,
    theme: getSavedTheme('pastel'),
  };
}

function writeSave(sv) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(sv)); } catch (_) {}
}

function countCleared(sv) {
  return Object.keys(sv.stars).filter((k) => (sv.stars[k] | 0) > 0).length;
}

function loadLayout() {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const all = new Set(['hud', 'fx', 'deck']);
      const left = Array.isArray(d.left) ? d.left.filter((id) => all.delete(id)) : [];
      const right = Array.isArray(d.right) ? d.right.filter((id) => all.delete(id)) : [];
      for (const rem of all) left.push(rem);
      return { left, right };
    }
  } catch (_) {}
  return { left: [...DEFAULT_LAYOUT.left], right: [...DEFAULT_LAYOUT.right] };
}

function saveLayout(layout) {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch (_) {}
}

/* ---------- Web Audio Master Bus, Real-Time Analyser & Winamp FX Synth ---------- */
let audioCtx = null;
let masterGain = null;
let analyser = null;
let freqData = null;
let waveData = null;

const EQ_BARS = 16;
const eqLevels = new Float32Array(EQ_BARS);
const eqPeaks = new Float32Array(EQ_BARS);
let hypeEnergy = 0;
let hypeFlashUntil = 0;
let edgePulse = 0;
let edgeColor = '#FF3B7F';

function pulseEq(amount = 0.55, focus = -1) {
  hypeEnergy = Math.min(1.35, hypeEnergy + amount * 0.55);
  for (let i = 0; i < EQ_BARS; i++) {
    const dist = focus < 0 ? 0.5 : Math.abs(i - focus) / EQ_BARS;
    const boost = amount * (1 - dist * 0.65) * (0.65 + Math.random() * 0.55);
    eqLevels[i] = Math.min(1, Math.max(eqLevels[i], boost));
    if (eqLevels[i] > eqPeaks[i]) eqPeaks[i] = eqLevels[i];
  }
}

function ensureAudio() {
  if (!save.soundOn) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.92;
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.76;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      waveData = new Uint8Array(analyser.fftSize);
      masterGain.connect(analyser);
      analyser.connect(audioCtx.destination);
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function audioOut() {
  return masterGain || (audioCtx ? audioCtx.destination : null);
}

/* Rising C-major pentatonic cascade chimes with sparkling fifth harmonics */
const SCALE_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98];
function playPop(cascade = 1) {
  pulseEq(Math.min(1, 0.35 + cascade * 0.16), Math.min(EQ_BARS - 1, cascade * 2));
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  const f = SCALE_HZ[Math.min(SCALE_HZ.length - 1, Math.max(0, cascade - 1))];
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(f * 0.88, now);
  osc.frequency.exponentialRampToValueAtTime(f * 1.22, now + 0.085);
  gain.gain.setValueAtTime(0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
  osc.connect(gain).connect(out);
  osc.start(now); osc.stop(now + 0.18);

  if (cascade >= 2) {
    const h = ac.createOscillator();
    const hg = ac.createGain();
    h.type = 'triangle';
    h.frequency.setValueAtTime(f * 1.5, now + 0.02);
    hg.gain.setValueAtTime(0.095, now + 0.02);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    h.connect(hg).connect(out);
    h.start(now + 0.02); h.stop(now + 0.23);
  }
}

function playFeverSound() {
  pulseEq(1.0, 8);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now + i * 0.05);
    gain.gain.setValueAtTime(0.14, now + i * 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.28);
    osc.connect(gain).connect(out);
    osc.start(now + i * 0.05); osc.stop(now + i * 0.05 + 0.30);
  });
}

function playLaser() {
  pulseEq(0.75, 12);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(1100, now);
  osc.frequency.exponentialRampToValueAtTime(180, now + 0.22);
  gain.gain.setValueAtTime(0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
  osc.connect(gain).connect(out);
  osc.start(now); osc.stop(now + 0.24);
}

function playBoom() {
  pulseEq(0.95, 2);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
  gain.gain.setValueAtTime(0.24, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  osc.connect(gain).connect(out);
  osc.start(now); osc.stop(now + 0.31);
}

function playBassDrop() {
  pulseEq(1.0, 1);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(132, now);
  osc.frequency.exponentialRampToValueAtTime(36, now + 0.52);
  gain.gain.setValueAtTime(0.32, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
  osc.connect(gain).connect(out);
  osc.start(now); osc.stop(now + 0.60);
}

function playRecordScratch() {
  pulseEq(0.68, 10);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const filt = ac.createBiquadFilter();
  const gain = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(280, now);
  osc.frequency.exponentialRampToValueAtTime(1450, now + 0.055);
  osc.frequency.exponentialRampToValueAtTime(220, now + 0.13);
  filt.type = 'bandpass';
  filt.frequency.setValueAtTime(1200, now);
  filt.Q.value = 3.2;
  gain.gain.setValueAtTime(0.14, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
  osc.connect(filt).connect(gain).connect(out);
  osc.start(now); osc.stop(now + 0.15);
}

function playLlamaWhip() {
  pulseEq(0.92, 13);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  const len = Math.floor(ac.sampleRate * 0.18);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const env = t < 0.52 ? (t / 0.52) * 0.4 : (t < 0.62 ? 1.0 : Math.pow(1 - (t - 0.62) / 0.38, 2));
    ch[i] = (Math.random() * 2 - 1) * env;
  }
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filt = ac.createBiquadFilter();
  filt.type = 'bandpass';
  filt.frequency.setValueAtTime(750, now);
  filt.frequency.exponentialRampToValueAtTime(4200, now + 0.10);
  filt.Q.value = 2.4;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.30, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  src.connect(filt).connect(gain).connect(out);
  src.start(now);
}

function playAirhorn(hits = 1) {
  pulseEq(1.0, 7);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  const freqs = [440, 444.5, 554.37, 659.25];
  const pattern = hits >= 3 ? [[0, 0.11], [0.13, 0.11], [0.27, 0.42]] : [[0, 0.36]];
  for (const [offset, dur] of pattern) {
    const filt = ac.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1150, now + offset);
    filt.Q.value = 1.4;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.001, now + offset);
    gain.gain.linearRampToValueAtTime(0.14, now + offset + 0.018);
    gain.gain.setValueAtTime(0.12, now + offset + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
    filt.connect(gain).connect(out);
    for (const f of freqs) {
      const osc = ac.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.96, now + offset);
      osc.frequency.exponentialRampToValueAtTime(f, now + offset + 0.03);
      osc.connect(filt);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    }
  }
}

function playFanfare() {
  pulseEq(1.0, 9);
  const ac = ensureAudio(); if (!ac) return;
  const out = audioOut();
  const now = ac.currentTime;
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now + i * 0.085);
    gain.gain.setValueAtTime(0.14, now + i * 0.085);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.35);
    osc.connect(gain).connect(out);
    osc.start(now + i * 0.085); osc.stop(now + i * 0.085 + 0.36);
  });
}

/* ---------- Winamp / Arcade Voice Announcer (Web Speech API + Live Ticker) ---------- */
let cachedVoice = null;
let lastVoiceTs = 0;
let lastVoicePrio = 0;
let llamaDropIdx = 0;

function pickBestVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;
  return voices.find((v) => /en[-_](US|GB|AU)/i.test(v.lang) && /(google|natural|david|mark|alex|daniel|samantha|aria|guy)/i.test(v.name))
    || voices.find((v) => /^en/i.test(v.lang))
    || voices[0];
}

if ('speechSynthesis' in window) {
  cachedVoice = pickBestVoice();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    cachedVoice = pickBestVoice();
  });
}

function setWinampTicker(text, hypeMs = 2400) {
  const el = $('bc-winamp-ticker');
  if (el) el.textContent = `♪ ${text.toUpperCase()} ♪`;
  hypeFlashUntil = Math.max(hypeFlashUntil, performance.now() + hypeMs);
  const fxPanel = document.querySelector('.bc-fx-panel');
  if (fxPanel) fxPanel.classList.add('is-hype');
}

function speakHype(phrase, { pitch = 0.92, rate = 1.10, prio = 1, ticker = '' } = {}) {
  const now = performance.now();
  if (ticker || phrase) setWinampTicker(ticker || phrase, prio >= 3 ? 3400 : 2200);
  if (!save.soundOn || !save.voiceOn) return;
  if (!('speechSynthesis' in window)) return;
  if (prio < lastVoicePrio && (now - lastVoiceTs) < 1600) return;
  if (prio === lastVoicePrio && (now - lastVoiceTs) < 700) return;

  lastVoiceTs = now;
  lastVoicePrio = prio;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(phrase);
    if (!cachedVoice) cachedVoice = pickBestVoice();
    if (cachedVoice) u.voice = cachedVoice;
    u.rate = rate;
    u.pitch = pitch;
    u.volume = 1.0;
    u.onend = () => { lastVoicePrio = 0; };
    u.onerror = () => { lastVoicePrio = 0; };
    window.speechSynthesis.speak(u);
  } catch (_) {}
}

function triggerLlamaEvent(stampText, voiceLine, { heavy = true } = {}) {
  playLlamaWhip();
  playAirhorn(heavy ? 3 : 1);
  if (heavy) playBassDrop();
  pulseEq(1.0, 8);
  edgePulse = 1.0;
  edgeColor = '#FACC15';
  triggerShake(heavy ? 11 : 7, 320);
  fireConfettiCannons();
  llamaBanner = { text: stampText, start: performance.now(), dur: 1900 };
  speakHype(voiceLine, { pitch: 0.84, rate: 1.08, prio: 4, ticker: stampText });
}

/* ---------- Game & Visual State ---------- */
const save = loadSave();
let panelLayout = loadLayout();
let curStage = save.highestUnlocked;
let mapLevel = levelForStage(curStage);
let chillMode = false;
let state = null;
let armedCmd = null;
let armedLiColor = 0;
let selectedCell = null;
let dragStart = null;
let hintPair = null;
let lastInputTs = performance.now();
let animBusy = false;

/* Visual sprites, sparkle stars, confetti, beams, rings, flashes, lightning, callouts, warp stars */
const particles = [];
const beams = [];
const rings = [];
const flashes = [];
const bolts = [];
const floaters = [];
let callout = null; /* { text, start, dur } */
let llamaBanner = null; /* { text, start, dur } */
let shakeUntil = 0;
let shakeMag = 0;
let activeSwapAnim = null;
let dropMap = new Map();

/* Milkdrop 3D Hyperspace Warp Starfield */
const warpStars = Array.from({ length: 42 }, () => ({
  ang: Math.random() * Math.PI * 2,
  dist: 0.08 + Math.random() * 0.92,
  spd: 0.28 + Math.random() * 0.65,
  hue: Math.floor(Math.random() * 360),
}));

const canvas = $('bc-canvas');
const ctx = canvas.getContext('2d');
const eqCanvas = $('bc-eq-canvas');
const eqCtx = eqCanvas ? eqCanvas.getContext('2d') : null;
const roadCanvas = $('bc-road-canvas');
const roadCtx = roadCanvas.getContext('2d');

/* ---------- Desktop Drag-and-Drop Dockable Panels ---------- */
const dockLeft = $('bc-dock-left');
const dockRight = $('bc-dock-right');
const playView = $('bc-play-view');
let draggedPanelId = null;

function panelElById(id) {
  return document.querySelector(`.bc-panel[data-panel="${id}"]`);
}

function syncEmptyDockClasses() {
  if (!dockLeft || !dockRight || !playView) return;
  const leftEmpty = dockLeft.querySelectorAll('.bc-panel').length === 0;
  const rightEmpty = dockRight.querySelectorAll('.bc-panel').length === 0;
  dockLeft.classList.toggle('is-empty', leftEmpty);
  dockRight.classList.toggle('is-empty', rightEmpty);
  playView.classList.toggle('has-empty-left', leftEmpty);
  playView.classList.toggle('has-empty-right', rightEmpty);
}

function readLayoutFromDom() {
  return {
    left: Array.from(dockLeft.querySelectorAll('.bc-panel')).map((el) => el.dataset.panel),
    right: Array.from(dockRight.querySelectorAll('.bc-panel')).map((el) => el.dataset.panel),
  };
}

function applyPanelLayout(layout) {
  if (!dockLeft || !dockRight) return;
  for (const id of layout.left) {
    const el = panelElById(id);
    if (el) dockLeft.appendChild(el);
  }
  for (const id of layout.right) {
    const el = panelElById(id);
    if (el) dockRight.appendChild(el);
  }
  syncEmptyDockClasses();
}

function clearDropIndicators() {
  document.querySelectorAll('.bc-panel.is-drop-before, .bc-panel.is-drop-after').forEach((el) => {
    el.classList.remove('is-drop-before', 'is-drop-after');
  });
  dockLeft?.classList.remove('is-drag-over');
  dockRight?.classList.remove('is-drag-over');
}

function initDockablePanels() {
  applyPanelLayout(panelLayout);

  const panels = document.querySelectorAll('.bc-panel');
  panels.forEach((panel) => {
    panel.addEventListener('dragstart', (e) => {
      if (e.target && e.target.closest('button, input, select, canvas')) {
        e.preventDefault();
        return;
      }
      draggedPanelId = panel.dataset.panel;
      panel.classList.add('is-dragging');
      playView.classList.add('is-dragging-panel');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggedPanelId);
      }
    });

    panel.addEventListener('dragend', () => {
      panel.classList.remove('is-dragging');
      playView.classList.remove('is-dragging-panel');
      clearDropIndicators();
      draggedPanelId = null;
      panelLayout = readLayoutFromDom();
      saveLayout(panelLayout);
      syncEmptyDockClasses();
    });

    panel.addEventListener('dragover', (e) => {
      if (!draggedPanelId || draggedPanelId === panel.dataset.panel) return;
      e.preventDefault();
      clearDropIndicators();
      const rect = panel.getBoundingClientRect();
      const before = e.clientY < rect.top + rect.height / 2;
      panel.classList.add(before ? 'is-drop-before' : 'is-drop-after');
      panel.parentElement?.classList.add('is-drag-over');
    });

    panel.addEventListener('drop', (e) => {
      if (!draggedPanelId || draggedPanelId === panel.dataset.panel) return;
      e.preventDefault();
      e.stopPropagation();
      const dragged = panelElById(draggedPanelId);
      if (!dragged || !panel.parentElement) return;
      const rect = panel.getBoundingClientRect();
      const before = e.clientY < rect.top + rect.height / 2;
      panel.parentElement.insertBefore(dragged, before ? panel : panel.nextSibling);
      clearDropIndicators();
      panelLayout = readLayoutFromDom();
      saveLayout(panelLayout);
      syncEmptyDockClasses();
    });
  });

  [dockLeft, dockRight].forEach((dock) => {
    if (!dock) return;
    dock.addEventListener('dragover', (e) => {
      if (!draggedPanelId) return;
      e.preventDefault();
      dock.classList.add('is-drag-over');
    });
    dock.addEventListener('dragleave', (e) => {
      if (!dock.contains(e.relatedTarget)) dock.classList.remove('is-drag-over');
    });
    dock.addEventListener('drop', (e) => {
      if (!draggedPanelId) return;
      e.preventDefault();
      const dragged = panelElById(draggedPanelId);
      if (dragged) dock.appendChild(dragged);
      clearDropIndicators();
      panelLayout = readLayoutFromDom();
      saveLayout(panelLayout);
      syncEmptyDockClasses();
    });
  });

  /* 1-click swap-side buttons on every panel header */
  document.querySelectorAll('[data-swap-panel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.swapPanel;
      const panel = panelElById(id);
      if (!panel) return;
      const targetDock = panel.parentElement === dockLeft ? dockRight : dockLeft;
      targetDock.appendChild(panel);
      panelLayout = readLayoutFromDom();
      saveLayout(panelLayout);
      syncEmptyDockClasses();
    });
  });

  $('bc-layout-reset')?.addEventListener('click', () => {
    panelLayout = { left: [...DEFAULT_LAYOUT.left], right: [...DEFAULT_LAYOUT.right] };
    applyPanelLayout(panelLayout);
    saveLayout(panelLayout);
  });
}

/* ---------- Particles & Visual Effect Spawners ---------- */
function addParticles(cx, cy, color, count = 12, isRock = false, rainbow = false) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
    const spd = (isRock ? 120 : 160) + Math.random() * 260;
    const kind = isRock ? 'rock' : (i % 3 === 0 ? 'star' : (i % 3 === 1 ? 'confetti' : 'drop'));
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (isRock ? 90 : 75),
      r: (kind === 'star' ? 8.5 : (isRock ? 6.2 : 5.2)) + Math.random() * 5.5,
      color: rainbow ? CONFETTI_COLS[i % CONFETTI_COLS.length] : color,
      kind,
      rot: Math.random() * 6.28,
      vrot: (Math.random() - 0.5) * 14,
      life: 0,
      maxLife: 0.48 + Math.random() * 0.34,
    });
  }
}

function addFlash(x, y, maxR = 160) {
  flashes.push({ x, y, maxR, start: performance.now(), dur: 240 });
}

function fireConfettiCannons() {
  const W = canvas.width, H = canvas.height;
  for (let side = 0; side < 2; side++) {
    const bx = side === 0 ? W * 0.10 : W * 0.90;
    const by = H * 0.86;
    for (let i = 0; i < 30; i++) {
      const ang = (side === 0 ? -0.95 : -2.19) + (Math.random() - 0.5) * 0.85;
      const spd = 380 + Math.random() * 340;
      particles.push({
        x: bx, y: by,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 6 + Math.random() * 6.5,
        color: CONFETTI_COLS[i % CONFETTI_COLS.length],
        kind: i % 3 === 0 ? 'star' : 'confetti',
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 16,
        life: 0,
        maxLife: 0.95 + Math.random() * 0.55,
      });
    }
  }
}

function addFloater(x, y, text, color = '#FFF066') {
  floaters.push({ x, y, text, color, life: 0, maxLife: 0.95 });
}

function triggerCallout(text) {
  if (!text) return;
  callout = { text, start: performance.now(), dur: 1050 };
}

function triggerShake(mag = 7, ms = 220) {
  shakeMag = Math.max(shakeMag, mag);
  shakeUntil = Math.max(shakeUntil, performance.now() + ms);
}

/* ---------- HUD & Command Booster Deck ---------- */
function renderHud() {
  if (!state) return;
  const sp = state.spec;
  $('bc-stage-name').textContent = state.endless ? '∞ Chill Endless' : sp.title;
  $('bc-moves').textContent = state.endless ? '∞' : String(state.movesLeft);
  document.querySelector('.bc-hud-moves')?.classList.toggle('is-low', !state.endless && state.movesLeft <= 5);
  $('bc-score').textContent = state.score.toLocaleString();

  if (state.endless) {
    $('bc-goal-txt').textContent = `Popped ${state.totalPopped} · Max ${state.comboMax}×`;
  } else if (sp.goalKind === 'jelly') {
    $('bc-goal-txt').textContent = `🧊 Clear Frosting: ${state.jellyLeft} left`;
  } else if (sp.goalKind === 'collect') {
    const parts = sp.collect.map((it) => {
      const m = BUBBLE_META[it.color];
      const rem = Math.max(0, it.target - state.collected[it.color]);
      return `${m.name}(${m.bit}): ${rem}`;
    });
    $('bc-goal-txt').textContent = `Collect · ${parts.join(' · ')}`;
  } else {
    $('bc-goal-txt').textContent = `🎯 Score ${sp.targetScore.toLocaleString()}`;
  }

  const pct = Math.min(100, Math.round((state.score / sp.stars[2]) * 100));
  const fill = $('bc-star-fill');
  if (fill) fill.style.width = `${pct}%`;
  const [s1, s2, s3] = sp.stars;
  $('bc-st1').classList.toggle('is-lit', state.score >= s1);
  $('bc-st2').classList.toggle('is-lit', state.score >= s2);
  $('bc-st3').classList.toggle('is-lit', state.score >= s3);

  const unlockedLv = unlockedLevelCount(countCleared(save));
  const topLv = LEVELS[Math.min(LEVELS.length - 1, unlockedLv - 1)];
  $('bc-unlock-pill').textContent = `Lv ${topLv.level} · ${topLv.reg} ${topLv.cmd}`;
  const chargesEl = $('bc-charges');
  if (chargesEl) {
    chargesEl.textContent = `⚡ ${state.boosterCharges}`;
    chargesEl.title = `${state.boosterCharges} charge${state.boosterCharges === 1 ? '' : 's'} left`;
  }

  const streakEl = $('bc-streak-pill');
  if (streakEl) {
    streakEl.hidden = save.winStreak <= 0;
    streakEl.textContent = `👑 Streak ${save.winStreak}`;
  }

  const feverWrap = $('bc-fever-wrap');
  const feverFill = $('bc-fever-fill');
  const feverLbl = $('bc-fever-lbl');
  const boardShell = $('bc-board-shell');
  const isFever = (state.feverTurns || 0) > 0;
  const fPct = isFever ? 100 : Math.min(100, Math.max(0, state.fever || 0));
  if (feverFill) feverFill.style.width = `${fPct}%`;
  if (feverWrap) feverWrap.classList.toggle('is-fever', isFever);
  if (boardShell) boardShell.classList.toggle('is-fever', isFever);
  if (feverLbl) {
    feverLbl.textContent = isFever
      ? `🔥 OVERCLOCK FEVER 2×! (${state.feverTurns} turn${state.feverTurns === 1 ? '' : 's'})`
      : `🔥 OVERCLOCK FEVER · ${fPct}%`;
  }
}

function renderCommandDeck() {
  const bar = $('bc-cmd-bar');
  if (!bar) return;
  bar.replaceChildren();
  const cleared = countCleared(save);
  const unlockedN = unlockedLevelCount(cleared);

  for (const lv of LEVELS) {
    const isUnlocked = lv.level < unlockedN;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bc-cmd-btn' + (armedCmd === lv.cmd ? ' is-armed' : '') + (isUnlocked ? '' : ' is-locked');
    btn.disabled = !isUnlocked || !state || state.boosterCharges <= 0;
    const needStages = lv.level * STAGES_PER_LEVEL - cleared;
    btn.title = isUnlocked
      ? `${lv.reg} · ${lv.cmd}: ${lv.desc}`
      : `Locked — clear ${needStages} more stage${needStages === 1 ? '' : 's'} to unlock ${lv.reg} · ${lv.cmd}`;

    const top = document.createElement('span');
    top.className = 'bc-cmd-top';
    const ico = document.createElement('span');
    ico.className = 'bc-cmd-ico';
    ico.textContent = isUnlocked ? lv.icon : '🔒';
    const reg = document.createElement('span');
    reg.className = 'bc-cmd-reg';
    reg.textContent = lv.reg;
    top.append(ico, reg);
    const nm = document.createElement('span');
    nm.className = 'bc-cmd-name';
    nm.textContent = lv.cmd;
    const sub = document.createElement('span');
    sub.className = 'bc-cmd-sub';
    sub.textContent = CMD_SHORT[lv.cmd] || lv.title;
    btn.append(top, nm, sub);

    btn.addEventListener('click', () => {
      if (!isUnlocked || animBusy || !state || state.boosterCharges <= 0) return;
      if (armedCmd === lv.cmd) {
        disarmBooster();
      } else {
        armedCmd = lv.cmd;
        selectedCell = null;
        if (lv.cmd === 'li') {
          if (armedLiColor >= state.spec.colors) armedLiColor = 0;
          renderLiPicker();
        } else {
          $('bc-li-picker').hidden = true;
          $('bc-booster-msg').textContent = `${lv.icon} ${lv.reg} · ${lv.cmd}: ${lv.desc} — tap a tile!`;
        }
        $('bc-booster-banner').hidden = false;
        renderCommandDeck();
      }
    });
    bar.appendChild(btn);
  }
}

function renderLiPicker() {
  const picker = $('bc-li-picker');
  if (!picker || !state) return;
  picker.replaceChildren();
  const nCols = state.spec.colors;
  if (armedLiColor >= nCols) armedLiColor = 0;
  const meta = BUBBLE_META[armedLiColor];
  $('bc-booster-msg').textContent = `🎯 x0 · li ${meta.bit} (${meta.name}) — tap a bubble to paint:`;
  for (let c = 0; c < nCols; c++) {
    const m = BUBBLE_META[c];
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = `bc-swatch bc-sw-${c}` + (c === armedLiColor ? ' is-active' : '');
    sw.textContent = String(m.bit);
    sw.title = `Load ${m.bit} (${m.name})`;
    sw.setAttribute('aria-label', `Load ${m.bit} ${m.name}`);
    sw.setAttribute('aria-pressed', String(c === armedLiColor));
    sw.addEventListener('click', () => {
      armedLiColor = c;
      renderLiPicker();
    });
    picker.appendChild(sw);
  }
  picker.hidden = false;
}

function disarmBooster() {
  armedCmd = null;
  $('bc-booster-banner').hidden = true;
  $('bc-li-picker').hidden = true;
  renderCommandDeck();
}

/* ---------- Saga Road Map Renderer (Cutesie Winding Candy Road) ---------- */
const ROAD_PTS = [
  [0.22, 0.88], [0.50, 0.82], [0.78, 0.73], [0.66, 0.60],
  [0.32, 0.53], [0.22, 0.39], [0.54, 0.31], [0.76, 0.20],
  [0.50, 0.08],
];

function drawRoadBackground(lv) {
  const W = roadCanvas.width, H = roadCanvas.height;
  const isSynth = save.theme === 'synthwave';
  const isNuklear = save.theme === 'nuklear';
  roadCtx.clearRect(0, 0, W, H);

  const sky = roadCtx.createLinearGradient(0, 0, 0, H);
  if (isSynth) {
    sky.addColorStop(0, '#070614');
    sky.addColorStop(0.45, '#1F1554');
    sky.addColorStop(1, '#2D1048');
  } else if (isNuklear) {
    sky.addColorStop(0, '#1b1f23');
    sky.addColorStop(0.5, '#212529');
    sky.addColorStop(1, '#262b30');
  } else {
    sky.addColorStop(0, '#BAE6FD');
    sky.addColorStop(0.42, '#DCFCE7');
    sky.addColorStop(1, '#FEF9C3');
  }
  roadCtx.fillStyle = sky;
  roadCtx.fillRect(0, 0, W, H);

  if (isSynth) {
    /* Outrun synthwave horizon sun + neon cyan grid */
    const sunG = roadCtx.createLinearGradient(0, H * 0.05, 0, H * 0.34);
    sunG.addColorStop(0, '#FFE44D');
    sunG.addColorStop(0.55, '#FF33B8');
    sunG.addColorStop(1, 'rgba(176, 92, 255, 0.1)');
    roadCtx.fillStyle = sunG;
    roadCtx.beginPath();
    roadCtx.arc(W * 0.5, H * 0.22, W * 0.22, 0, Math.PI * 2);
    roadCtx.fill();

    roadCtx.strokeStyle = 'rgba(24, 230, 255, 0.16)';
    roadCtx.lineWidth = 1.2;
    for (let y = H * 0.34; y < H; y += 26) {
      roadCtx.beginPath();
      roadCtx.moveTo(0, y);
      roadCtx.lineTo(W, y);
      roadCtx.stroke();
    }
    for (let x = -W * 0.4; x <= W * 1.4; x += 64) {
      roadCtx.beginPath();
      roadCtx.moveTo(W * 0.5, H * 0.32);
      roadCtx.lineTo(x, H);
      roadCtx.stroke();
    }
  } else if (isNuklear) {
    /* Clean technical drafting grid */
    roadCtx.strokeStyle = 'rgba(214, 220, 226, 0.07)';
    roadCtx.lineWidth = 1;
    for (let y = 24; y < H; y += 28) {
      roadCtx.beginPath(); roadCtx.moveTo(0, y); roadCtx.lineTo(W, y); roadCtx.stroke();
    }
    for (let x = 24; x < W; x += 28) {
      roadCtx.beginPath(); roadCtx.moveTo(x, 0); roadCtx.lineTo(x, H); roadCtx.stroke();
    }
  } else {
    const hillCols = ['#BBF7D0', '#FDE68A', '#FBCFE8'];
    for (let i = 0; i < 3; i++) {
      roadCtx.fillStyle = hillCols[i];
      roadCtx.beginPath();
      roadCtx.ellipse(W * (0.2 + i * 0.35), H * (0.95 - i * 0.22), W * 0.45, H * 0.16, 0, 0, Math.PI * 2);
      roadCtx.fill();
    }
  }

  const drawCurve = () => {
    roadCtx.beginPath();
    roadCtx.moveTo(ROAD_PTS[0][0] * W, ROAD_PTS[0][1] * H);
    for (let i = 1; i < ROAD_PTS.length; i++) {
      const px = ROAD_PTS[i - 1][0] * W, py = ROAD_PTS[i - 1][1] * H;
      const nx = ROAD_PTS[i][0] * W, ny = ROAD_PTS[i][1] * H;
      roadCtx.quadraticCurveTo(px, (py + ny) / 2, nx, ny);
    }
  };

  roadCtx.lineCap = 'round';
  roadCtx.lineJoin = 'round';
  roadCtx.strokeStyle = isSynth ? '#FF33B8' : (isNuklear ? '#4a88ba' : '#F9A8D4');
  roadCtx.lineWidth = 34;
  drawCurve(); roadCtx.stroke();

  roadCtx.strokeStyle = isSynth ? '#131033' : (isNuklear ? '#2c3136' : '#FFFDF7');
  roadCtx.lineWidth = 24;
  drawCurve(); roadCtx.stroke();

  roadCtx.setLineDash([10, 10]);
  roadCtx.strokeStyle = isSynth ? '#18E6FF' : (isNuklear ? '#909aa4' : LEVELS[lv].accent);
  roadCtx.lineWidth = 4;
  drawCurve(); roadCtx.stroke();
  roadCtx.setLineDash([]);

  const decos = isSynth
    ? [[0.10, 0.78, '#FF33B8'], [0.88, 0.85, '#18E6FF'], [0.88, 0.48, '#FFE44D'], [0.12, 0.24, '#B05CFF'], [0.86, 0.12, '#5EFF5A']]
    : isNuklear
      ? [[0.10, 0.78, '#4a88ba'], [0.88, 0.85, '#58c98a'], [0.88, 0.48, '#e2a94b'], [0.12, 0.24, '#7db8f0'], [0.86, 0.12, '#909aa4']]
      : [[0.10, 0.78, '#FF5EA8'], [0.88, 0.85, '#38BDF8'], [0.88, 0.48, '#FACC15'], [0.12, 0.24, '#A855F7'], [0.86, 0.12, '#22C55E']];
  for (const [dx, dy, col] of decos) {
    const x = dx * W, y = dy * H;
    roadCtx.fillStyle = isSynth ? '#9FA8D6' : (isNuklear ? '#3e454d' : '#FFFFFF');
    roadCtx.fillRect(x - 3, y, 6, 22);
    roadCtx.fillStyle = col;
    roadCtx.beginPath();
    roadCtx.arc(x, y, 14, 0, Math.PI * 2);
    roadCtx.fill();
    roadCtx.fillStyle = 'rgba(255,255,255,0.5)';
    roadCtx.beginPath();
    roadCtx.arc(x - 4, y - 4, 4, 0, Math.PI * 2);
    roadCtx.fill();
  }
}

function renderRoadMap() {
  const lvInfo = LEVELS[mapLevel];
  const nextLv = LEVELS[Math.min(LEVELS.length - 1, mapLevel + 1)];
  const cleared = countCleared(save);
  const inThisLevel = Array.from({ length: STAGES_PER_LEVEL }, (_, i) => mapLevel * STAGES_PER_LEVEL + i)
    .filter((s) => (save.stars[s] | 0) > 0).length;

  $('bc-map-lv-lbl').textContent = `Level ${mapLevel} / 12`;
  $('bc-map-sub').textContent = `${lvInfo.icon} ${lvInfo.reg} · ${lvInfo.cmd} (${lvInfo.title}) — ${lvInfo.desc}`;
  $('bc-map-progress').textContent = mapLevel < 12
    ? `Level ${mapLevel} progress: ${inThisLevel}/8 stages cleared · Next unlock: ${nextLv.icon} ${nextLv.reg} · ${nextLv.cmd} (Total cleared: ${cleared}/${TOTAL_STAGES})`
    : `Final Level 12! ${inThisLevel}/8 stages cleared (Total cleared: ${cleared}/${TOTAL_STAGES})`;

  $('bc-map-prev').disabled = mapLevel <= 0;
  $('bc-map-next').disabled = mapLevel >= LEVELS.length - 1;

  drawRoadBackground(mapLevel);

  const pins = $('bc-road-pins');
  pins.replaceChildren();

  for (let sub = 0; sub < STAGES_PER_LEVEL; sub++) {
    const sIdx = mapLevel * STAGES_PER_LEVEL + sub;
    const st = save.stars[sIdx] | 0;
    const isUnlocked = sIdx <= save.highestUnlocked;
    const isCur = sIdx === curStage;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bc-pin bc-pos-${sub}` + (st > 0 ? ' is-done' : '') + (isCur ? ' is-cur' : '') + (!isUnlocked ? ' is-locked' : '');
    btn.disabled = !isUnlocked;

    const num = document.createElement('span');
    num.textContent = isUnlocked ? String(sIdx + 1) : '🔒';
    const starEl = document.createElement('span');
    starEl.className = 'bc-pin-stars';
    starEl.textContent = st > 0 ? '★'.repeat(st) : (sub === 7 ? '👑' : '···');
    btn.append(num, starEl);

    btn.addEventListener('click', () => {
      if (!isUnlocked) return;
      startStage(sIdx);
      showMap(false);
    });
    pins.appendChild(btn);
  }

  const gate = document.createElement('div');
  gate.className = 'bc-pin-gate bc-pos-gate';
  gate.textContent = mapLevel < 12
    ? `🔓 Gate → Lv ${nextLv.level}: ${nextLv.icon} ${nextLv.reg} · ${nextLv.cmd}`
    : `🏆 Master Gate: ${lvInfo.icon} ${lvInfo.reg} · ${lvInfo.cmd}`;
  pins.appendChild(gate);
}

function showMap(open) {
  $('bc-map-view').hidden = !open;
  $('bc-play-view').hidden = open;
  $('bc-map-toggle').textContent = open ? '🎮 Board' : '🗺 Map';
  if (open) {
    mapLevel = levelForStage(curStage);
    renderRoadMap();
  }
}

/* ---------- Stage Lifecycle & Animation Playback ---------- */
function startStage(stageIdx) {
  curStage = Math.max(0, Math.min(TOTAL_STAGES - 1, stageIdx));
  state = createGameState(curStage, Date.now(), chillMode, chillMode ? 0 : save.winStreak);
  if (!chillMode && state && typeof state.targetScore === 'number') {
    const crossDiff = getCrossGameDifficulty('bubble_crush');
    state.targetScore = Math.round(state.targetScore * crossDiff.targetMult);
  }
  ensureJellyBoard(state);
  selectedCell = null;
  dragStart = null;
  hintPair = null;
  disarmBooster();
  $('bc-modal').hidden = true;
  animBusy = false;
  lastInputTs = performance.now();
  renderHud();
  renderCommandDeck();

  if (state.streakGifts && state.streakGifts.length > 0) {
    const cellPx = canvas.width / GRID;
    for (const g of state.streakGifts) {
      addParticles((g.c + 0.5) * cellPx, (g.r + 0.5) * cellPx, '#FDE047', 16, false, true);
      addFlash((g.c + 0.5) * cellPx, (g.r + 0.5) * cellPx, 105);
    }
    triggerCallout(`👑 STREAK ×${save.winStreak} BONUS!`);
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function collectBoltTargets(targetColor, popped) {
  const cellPx = canvas.width / GRID;
  const pts = [];
  if (popped && popped.length) {
    for (let i = 0; i < popped.length && pts.length < 10; i++) {
      if (targetColor < 0 || popped[i].color === targetColor) {
        pts.push([(popped[i].c + 0.5) * cellPx, (popped[i].r + 0.5) * cellPx]);
      }
    }
  }
  while (pts.length < 6) {
    pts.push([Math.random() * canvas.width, Math.random() * canvas.height]);
  }
  return pts;
}

async function playSteps(steps) {
  animBusy = true;
  const cellPx = canvas.width / GRID;

  for (const st of steps) {
    if (st.type === 'swap' || st.type === 'invalid') {
      activeSwapAnim = { ...st, start: performance.now(), dur: st.type === 'invalid' ? 240 : 145 };
      await sleep(activeSwapAnim.dur);
      activeSwapAnim = null;
    } else if (st.type === 'transform') {
      playPop(3);
      addParticles((st.c + 0.5) * cellPx, (st.r + 0.5) * cellPx, '#FDE047', 20, false, true);
      addFlash((st.c + 0.5) * cellPx, (st.r + 0.5) * cellPx, 115);
      triggerCallout(st.cmd.toUpperCase() + '! ✨');
      speakHype(`${st.cmd}!`, { pitch: 1.04, rate: 1.15, prio: 1, ticker: `COMMAND: ${st.cmd.toUpperCase()}` });
      await sleep(170);
    } else if (st.type === 'fever_trigger') {
      playFeverSound();
      playBassDrop();
      playAirhorn(1);
      edgePulse = 1.0;
      edgeColor = '#FACC15';
      triggerShake(11, 300);
      triggerCallout('🔥 OVERCLOCK FEVER 2×!');
      speakHype('Overclock fever! Double score! Turn it up to eleven!', {
        pitch: 0.90, rate: 1.12, prio: 3, ticker: '🔥 OVERCLOCK FEVER 2× · TURN IT UP TO 11!',
      });
      for (const g of (st.gifts || [])) {
        const gx = (g.c + 0.5) * cellPx;
        const gy = (g.r + 0.5) * cellPx;
        addFlash(gx, gy, 150);
        rings.push({ x: gx, y: gy, maxR: cellPx * 2.1, color: '#FDE047', start: performance.now(), dur: 380 });
        addParticles(gx, gy, '#FDE047', 24, false, true);
      }
      renderHud();
      renderCommandDeck();
      await sleep(340);
    } else if (st.type === 'clear') {
      playPop(st.cascade);
      if (st.callout) triggerCallout(st.callout);
      let bigHit = false;
      let hadSupernova = false;
      for (const eff of (st.effects || [])) {
        if (eff.type === 'beam') {
          playLaser();
          edgePulse = Math.max(edgePulse, 0.55);
          edgeColor = BUBBLE_META[eff.color]?.fill || '#00D4FF';
          triggerShake(7, 190);
          beams.push({ ...eff, start: performance.now(), dur: 340 });
        } else if (eff.type === 'explode') {
          bigHit = true;
          playBoom();
          edgePulse = Math.max(edgePulse, 0.78);
          edgeColor = '#FF3B7F';
          triggerShake(11, 280);
          const ex = (eff.c + 0.5) * cellPx, ey = (eff.r + 0.5) * cellPx;
          addFlash(ex, ey, cellPx * ((eff.radius || 1) + 1.4));
          rings.push({ x: ex, y: ey, maxR: cellPx * ((eff.radius || 1) + 1.45), color: BUBBLE_META[eff.color]?.fill || '#F59E0B', start: performance.now(), dur: 380 });
          rings.push({ x: ex, y: ey, maxR: cellPx * ((eff.radius || 1) + 0.95), color: '#FF3B7F', start: performance.now(), dur: 310 });
        } else if (eff.type === 'lightning' || eff.type === 'supernova') {
          bigHit = true;
          playLaser(); playBoom();
          edgePulse = 1.0;
          edgeColor = '#00FFF5';
          triggerShake(14, 360);
          const lx = (eff.c + 0.5) * cellPx, ly = (eff.r + 0.5) * cellPx;
          addFlash(lx, ly, cellPx * 3.6);
          bolts.push({
            x: lx, y: ly,
            targets: collectBoltTargets(eff.targetColor ?? -1, st.popped),
            start: performance.now(), dur: 410,
          });
          if (eff.type === 'supernova') {
            hadSupernova = true;
            triggerCallout('🌌 SUPERNOVA!');
          }
        } else if (eff.type === 'rock_crack') {
          playBoom();
          addParticles((eff.c + 0.5) * cellPx, (eff.r + 0.5) * cellPx, '#94A3B8', 14, true);
        }
      }

      /* Winamp Combo Voice & Hype FX Escalation */
      if (hadSupernova) {
        triggerLlamaEvent('🌌 SUPERNOVA · LLAMA POWER!', "Supernova! Total annihilation! Bubble Crush whips the llama's ass!", { heavy: true });
      } else if (st.cascade >= 5) {
        triggerLlamaEvent(`🦙 ${st.cascade}× GODLIKE · WHIPS THE LLAMA'S ASS!`, "Unstoppable! Godlike overclock! It really whips the llama's ass!", { heavy: true });
      } else if (st.cascade === 4) {
        triggerLlamaEvent("🦙 4× DIVINE · WHIPS THE LLAMA'S ASS!", "Divine! Bubble Crush really whips the llama's ass!", { heavy: true });
      } else if (st.cascade === 3) {
        playRecordScratch();
        edgePulse = Math.max(edgePulse, 0.72);
        edgeColor = '#A855F7';
        const lines = ['Triple crush! Delicious!', 'Three X combo! Heating up!'];
        speakHype(lines[(st.points | 0) % lines.length], { pitch: 0.96, rate: 1.12, prio: 2, ticker: '🔥 3× TRIPLE CRUSH COMBO!' });
      } else if (st.cascade === 2) {
        edgePulse = Math.max(edgePulse, 0.45);
        edgeColor = '#00D4FF';
        const lines = ['Double crunch!', 'Combo two! Nice!'];
        speakHype(lines[(st.points | 0) % lines.length], { pitch: 1.02, rate: 1.14, prio: 1, ticker: '⚡ 2× DOUBLE CRUNCH!' });
      } else if ((st.popped && st.popped.length >= 5) || bigHit) {
        const lines = ['Sweet!', 'Tasty!', 'Crispy bits!'];
        speakHype(lines[(st.points | 0) % lines.length], { pitch: 1.06, rate: 1.14, prio: 1, ticker: '✨ BIG MATCH!' });
      }

      for (const p of (st.popped || [])) {
        const cx = (p.c + 0.5) * cellPx;
        const cy = (p.r + 0.5) * cellPx;
        const col = p.rockBroken ? '#CBD5E1' : (BUBBLE_META[p.color]?.fill || '#FFFFFF');
        addParticles(cx, cy, col, p.rockBroken ? 20 : 12, Boolean(p.rockBroken), st.cascade >= 3 || st.feverMult > 1);
      }
      if (st.popped && st.popped.length) {
        const mid = st.popped[Math.floor(st.popped.length / 2)];
        const tag = st.feverMult > 1 ? `+${st.points} (2×!)` : `+${st.points}`;
        addFloater((mid.c + 0.5) * cellPx, (mid.r + 0.5) * cellPx, tag, st.feverMult > 1 ? '#FF6EB4' : '#FFF066');
      }
      renderHud();
      renderCommandDeck();
      await sleep(bigHit ? 240 : 195);
    } else if (st.type === 'drop') {
      const now = performance.now();
      dropMap.clear();
      for (const d of (st.drops || [])) {
        dropMap.set(d.id, { fromR: d.fromR, toR: d.toR, start: now, dur: 215 });
      }
      if (st.drops && st.drops.length) await sleep(225);
      dropMap.clear();
    } else if (st.type === 'shuffle') {
      playRecordScratch();
      triggerCallout('SHUFFLE! 🎲');
      speakHype('Remix! Shuffling the board!', { pitch: 1.0, rate: 1.12, prio: 2, ticker: '🎲 DJ REMIX SHUFFLE!' });
      await sleep(420);
    } else if (st.type === 'sugar_crush') {
      triggerCallout('OVERCLOCK CRUSH! 💖');
      playFanfare();
      playAirhorn(1);
      for (const eff of (st.effects || [])) beams.push({ ...eff, start: performance.now(), dur: 380 });
      triggerShake(10, 320);
      fireConfettiCannons();
      await sleep(360);
    } else if (st.type === 'win') {
      playFanfare();
      fireConfettiCannons();
      speakHype('Stage cleared! Llama certified!', { pitch: 0.94, rate: 1.08, prio: 3, ticker: '🏆 STAGE CLEARED · LLAMA CERTIFIED!' });
      handleStageWin(st.stars);
    } else if (st.type === 'lose') {
      handleStageLose();
    }
  }

  animBusy = false;
  lastInputTs = performance.now();
  renderHud();
  renderCommandDeck();
}

function handleStageWin(stars) {
  const prevCleared = countCleared(save);
  const prevUnlockedLv = unlockedLevelCount(prevCleared);

  if ((save.stars[curStage] | 0) < stars) save.stars[curStage] = stars;
  if (curStage + 1 > save.highestUnlocked && curStage + 1 < TOTAL_STAGES) {
    save.highestUnlocked = curStage + 1;
  }
  const newCleared = countCleared(save);
  const newUnlockedLv = unlockedLevelCount(newCleared);
  save.clearedCount = newCleared;
  if (!chillMode) save.winStreak = (save.winStreak || 0) + 1;
  writeSave(save);

  addRobotCalm(15, 'bubble_crush', `Bubble Crush Stage ${curStage + 1} Calm`);
  reportCloudGameResult({ gameId: 'bubble_crush', boardKey: chillMode ? 'chill' : 'stages', score: state.score, level: curStage + 1, bestCombo: state.comboMax || 0, completed: true, meta: { stars } });
  const lvMeta = LEVELS[levelForStage(curStage)] || LEVELS[0];
  recordLevelUnlock('bubble_crush', curStage + 1, `Bubble Crush Stg ${curStage + 1} (${lvMeta.reg}·${lvMeta.cmd})`);
  if (curStage >= TOTAL_STAGES - 1 || newUnlockedLv >= 12 || newCleared >= 24) {
    markGameCompleted('bubble_crush', {
      score: state.score,
      level: newUnlockedLv,
      stage: curStage + 1,
      meta: { cleared: newCleared, stars },
    });
  }
  recordMastery('registers_alu', 10 + stars * 3, {
    gameId: 'bubble_crush',
    subskill: lvMeta ? `${lvMeta.reg}_${lvMeta.cmd}` : 'reg_match',
    clear: true,
    label: `Bubble Crush Lv ${levelForStage(curStage)} (${stars}★)`,
  });
  recordMastery('hardware_io', 4, { gameId: 'bubble_crush', subskill: 'calm_break' });

  $('bc-modal-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('bc-modal-title').textContent = 'STAGE CLEAR!';
  $('bc-modal-msg').textContent = `Score ${state.score.toLocaleString()} · Max cascade ${state.comboMax}× · 👑 Streak ${save.winStreak} · 😌 +15 Calm`;
  $('bc-modal-next').hidden = curStage + 1 >= TOTAL_STAGES;

  const unlockCard = $('bc-unlock-card');
  if (newUnlockedLv > prevUnlockedLv) {
    const unlockedInfo = LEVELS[newUnlockedLv - 1];
    recordMastery('bitwise_ops', 14, {
      gameId: 'bubble_crush',
      subskill: `unlock_${unlockedInfo.cmd}`,
      label: `Unlocked ${unlockedInfo.reg} · ${unlockedInfo.cmd}`,
    });
    $('bc-unlock-name').textContent = `${unlockedInfo.icon} ${unlockedInfo.reg} · ${unlockedInfo.cmd} (${unlockedInfo.title})`;
    $('bc-unlock-desc').textContent = unlockedInfo.desc;
    unlockCard.hidden = false;
  } else {
    unlockCard.hidden = true;
  }
  $('bc-modal').hidden = false;
}

function handleStageLose() {
  if (!chillMode) {
    save.winStreak = 0;
    writeSave(save);
  }
  $('bc-modal-stars').textContent = '☆☆☆';
  $('bc-modal-title').textContent = 'OUT OF MOVES!';
  $('bc-modal-msg').textContent = `Score ${state.score.toLocaleString()} — try again or use a Register Command booster!`;
  $('bc-unlock-card').hidden = true;
  $('bc-modal-next').hidden = true;
  $('bc-modal').hidden = false;
}

/* ---------- Canvas Drawing Helpers (Milkdrop FX + Glossy Candy Bubbles) ---------- */
function updateEqState(nowTs) {
  const isFever = Boolean(state && (state.feverTurns || 0) > 0);
  if (analyser && freqData) {
    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(waveData);
  }
  const decay = isFever ? 0.945 : 0.915;
  hypeEnergy = Math.max(isFever ? 0.55 : 0, hypeEnergy * 0.968);
  edgePulse = Math.max(0, edgePulse * 0.92);

  for (let i = 0; i < EQ_BARS; i++) {
    let realVal = 0;
    if (freqData) {
      const idx = Math.min(freqData.length - 1, Math.floor((i * freqData.length) / (EQ_BARS * 1.45)));
      realVal = freqData[idx] / 255;
    }
    const idleWave = isFever
      ? (0.28 + 0.25 * Math.sin(nowTs * 0.009 + i * 0.65))
      : (0.06 + 0.05 * Math.sin(nowTs * 0.004 + i * 0.55));
    eqLevels[i] = Math.max(realVal, eqLevels[i] * decay, idleWave);
    if (eqLevels[i] > eqPeaks[i]) eqPeaks[i] = eqLevels[i];
    else eqPeaks[i] = Math.max(eqLevels[i], eqPeaks[i] - 0.014);
  }

  const fxPanel = document.querySelector('.bc-fx-panel');
  if (fxPanel && nowTs > hypeFlashUntil && !isFever) {
    fxPanel.classList.remove('is-hype');
  }
}

function drawMiniWinampEq(nowTs) {
  if (!eqCtx || !eqCanvas) return;
  const W = eqCanvas.width, H = eqCanvas.height;
  eqCtx.fillStyle = '#060911';
  eqCtx.fillRect(0, 0, W, H);

  /* Subtle dark LCD grid lines */
  eqCtx.fillStyle = 'rgba(57, 255, 20, 0.06)';
  for (let y = 6; y < H; y += 6) eqCtx.fillRect(0, y, W, 1);

  /* 16 Segmented Winamp LED Bars + Peak Hold Caps */
  const pad = 4;
  const gap = 3;
  const barW = (W - pad * 2 - gap * (EQ_BARS - 1)) / EQ_BARS;
  const segs = 10;
  const segH = (H - 12) / segs;

  for (let i = 0; i < EQ_BARS; i++) {
    const x = pad + i * (barW + gap);
    const activeSegs = Math.round(eqLevels[i] * segs);
    for (let s = 0; s < activeSegs; s++) {
      const y = H - 4 - (s + 1) * segH;
      if (s >= 8) eqCtx.fillStyle = '#FF3B7F';
      else if (s >= 5) eqCtx.fillStyle = '#FACC15';
      else eqCtx.fillStyle = '#39FF14';
      eqCtx.fillRect(x, y, barW, Math.max(2, segH - 1.5));
    }
    const peakY = H - 4 - Math.max(1, eqPeaks[i] * segs) * segH;
    eqCtx.fillStyle = '#E2E8F0';
    eqCtx.fillRect(x, peakY - 1.5, barW, 2);
  }

  /* Live neon oscilloscope trace along upper LCD */
  eqCtx.save();
  eqCtx.strokeStyle = hypeEnergy > 0.45 ? '#FACC15' : '#00FFF5';
  eqCtx.lineWidth = 1.4;
  eqCtx.globalAlpha = 0.82;
  eqCtx.beginPath();
  for (let i = 0; i < 32; i++) {
    const px = (i / 31) * W;
    let amp = 0;
    if (waveData) {
      const sample = (waveData[Math.floor((i * waveData.length) / 32)] - 128) / 128;
      amp = sample * 14;
    }
    const synth = Math.sin(nowTs * 0.018 + i * 0.55) * (2.5 + hypeEnergy * 9);
    const py = 12 + amp + synth * 0.45;
    if (i === 0) eqCtx.moveTo(px, py);
    else eqCtx.lineTo(px, py);
  }
  eqCtx.stroke();
  eqCtx.restore();
}

function drawMilkdropBackdrop(W, H, nowTs, isFever) {
  /* Deep cosmic / synthwave / nuklear base */
  ctx.fillStyle = save.theme === 'synthwave' ? '#090818' : (save.theme === 'nuklear' ? '#1b1f23' : '#150B2B');
  ctx.fillRect(0, 0, W, H);
  if (!save.milkdropOn) return;

  const t = nowTs * 0.001;
  const energy = Math.min(1.2, hypeEnergy + (isFever ? 0.5 : 0.14));

  /* 1. Swirling Milkdrop Plasma Nebula Blobs */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const blobs = [
    { x: W * (0.5 + 0.30 * Math.cos(t * 0.9)), y: H * (0.5 + 0.28 * Math.sin(t * 1.1)), col: 'rgba(255, 59, 127, 0.34)' },
    { x: W * (0.5 + 0.32 * Math.sin(t * 0.75 + 2.1)), y: H * (0.5 + 0.26 * Math.cos(t * 0.95 + 1.0)), col: 'rgba(0, 212, 255, 0.32)' },
    { x: W * (0.5 + 0.26 * Math.cos(t * 1.3 + 4.2)), y: H * (0.5 + 0.30 * Math.sin(t * 0.8 + 3.1)), col: 'rgba(168, 85, 247, 0.34)' },
  ];
  for (const b of blobs) {
    const rad = W * (0.38 + energy * 0.16);
    const gr = ctx.createRadialGradient(b.x, b.y, 12, b.x, b.y, rad);
    gr.addColorStop(0, b.col);
    gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = Math.min(1, 0.45 + energy * 0.55);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(b.x, b.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  /* 2. Hyperspace 3D Starfield Warp Streaks on combos & Fever */
  const warpSpeed = 0.006 + energy * 0.028;
  for (const s of warpStars) {
    s.dist += s.spd * warpSpeed;
    if (s.dist >= 1.12) {
      s.dist = 0.05 + Math.random() * 0.12;
      s.ang = Math.random() * Math.PI * 2;
    }
    const r0 = s.dist * W * 0.52;
    const tail = Math.max(6, (0.04 + energy * 0.14) * r0);
    const x1 = W * 0.5 + Math.cos(s.ang) * r0;
    const y1 = H * 0.5 + Math.sin(s.ang) * r0;
    const x0 = W * 0.5 + Math.cos(s.ang) * Math.max(0, r0 - tail);
    const y0 = H * 0.5 + Math.sin(s.ang) * Math.max(0, r0 - tail);
    ctx.strokeStyle = isFever ? `hsl(${(s.hue + t * 180) % 360}, 95%, 68%)` : 'rgba(186, 230, 253, 0.72)';
    ctx.globalAlpha = Math.min(0.85, s.dist * (0.30 + energy * 0.65));
    ctx.lineWidth = 1.5 + s.dist * (1.8 + energy * 1.5);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  /* 3. Reactive Bottom Spectrum Bars inside the board backdrop */
  const bw = W / EQ_BARS;
  for (let i = 0; i < EQ_BARS; i++) {
    const bh = eqLevels[i] * H * (0.20 + energy * 0.14);
    const hue = (i * 22 + t * (isFever ? 160 : 50)) % 360;
    ctx.fillStyle = `hsla(${hue}, 95%, 62%, ${0.22 + energy * 0.16})`;
    ctx.fillRect(i * bw + 3, H - bh, bw - 6, bh);
  }

  /* 4. Milkdrop Oscilloscope Neon Ribbon */
  ctx.strokeStyle = isFever ? `hsl(${(t * 200) % 360}, 100%, 68%)` : 'rgba(0, 255, 245, 0.55)';
  ctx.lineWidth = 2.5 + energy * 2;
  ctx.globalAlpha = Math.min(0.85, 0.25 + energy * 0.55);
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const x = (i / 48) * W;
    let audioOff = 0;
    if (waveData) {
      const s = (waveData[Math.floor((i * (waveData.length - 1)) / 48)] - 128) / 128;
      audioOff = s * 90;
    }
    const y = H * 0.5 + audioOff + Math.sin(t * 5 + i * 0.35) * (12 + energy * 34);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBubbleShape(x, y, rad, shape) {
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(x, y, rad, 0, Math.PI * 2);
  } else if (shape === 'square') {
    ctx.roundRect(x - rad * 0.88, y - rad * 0.88, rad * 1.76, rad * 1.76, rad * 0.45);
  } else if (shape === 'diamond') {
    ctx.moveTo(x, y - rad * 1.02);
    ctx.quadraticCurveTo(x + rad * 0.9, y - rad * 0.3, x + rad * 0.98, y);
    ctx.quadraticCurveTo(x + rad * 0.9, y + rad * 0.3, x, y + rad * 1.02);
    ctx.quadraticCurveTo(x - rad * 0.9, y + rad * 0.3, x - rad * 0.98, y);
    ctx.quadraticCurveTo(x - rad * 0.9, y - rad * 0.3, x, y - rad * 1.02);
  } else if (shape === 'hex') {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = x + Math.cos(a) * rad * 0.98;
      const py = y + Math.sin(a) * rad * 0.98;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (shape === 'pill') {
    ctx.roundRect(x - rad * 0.78, y - rad * 0.96, rad * 1.56, rad * 1.92, rad * 0.78);
  } else {
    ctx.moveTo(x, y + rad * 0.95);
    ctx.bezierCurveTo(x - rad * 1.15, y + rad * 0.25, x - rad * 1.05, y - rad * 0.95, x, y - rad * 0.4);
    ctx.bezierCurveTo(x + rad * 1.05, y - rad * 0.95, x + rad * 1.15, y + rad * 0.25, x, y + rad * 0.95);
  }
}

function drawRock(cx, cy, cellPx, hp) {
  const rad = cellPx * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = hp >= 2 ? '#334155' : '#475569';
  ctx.strokeStyle = hp >= 2 ? '#94A3B8' : '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-rad, -rad, rad * 2, rad * 2, 14);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-rad * 0.55, -rad * 0.45);
  ctx.lineTo(-rad * 0.1, 0);
  ctx.lineTo(-rad * 0.35, rad * 0.55);
  if (hp === 1) {
    ctx.moveTo(rad * 0.5, -rad * 0.35);
    ctx.lineTo(0, rad * 0.15);
    ctx.lineTo(rad * 0.45, rad * 0.5);
  }
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `900 ${Math.round(cellPx * 0.22)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(hp >= 2 ? 'x0×2' : 'x0', 0, 1);
  ctx.restore();
}

function drawBubble(cx, cy, cellPx, cell, nowTs, isHint = false, isSel = false) {
  if (cell.special === SP_ROCK) {
    drawRock(cx, cy, cellPx, cell.rockHp || 1);
    return;
  }

  let scaleX = 1, scaleY = 1;
  if (isHint) {
    const w = Math.sin(nowTs * 0.012);
    scaleX = 1 + w * 0.09;
    scaleY = 1 - w * 0.09;
  } else if (isSel) {
    scaleX = 1.12; scaleY = 1.12;
  }

  const rad = cellPx * 0.40;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scaleX, scaleY);

  if (cell.special === SP_RAINBOW) {
    const rot = nowTs * 0.003;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = BUBBLE_META[i].fill;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad, rot + (i * Math.PI) / 3, rot + ((i + 1) * Math.PI) / 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(0, 0, rad * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }

  const meta = BUBBLE_META[cell.color] || BUBBLE_META[0];

  if (cell.special === SP_BOMB) {
    const pulse = 1 + Math.sin(nowTs * 0.01) * 0.08;
    ctx.save();
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-rad * 1.08, -rad * 1.08, rad * 2.16, rad * 2.16, 16);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const g = ctx.createRadialGradient(-rad * 0.3, -rad * 0.35, rad * 0.1, 0, 0, rad * 1.1);
  g.addColorStop(0, meta.light);
  g.addColorStop(0.45, meta.fill);
  g.addColorStop(1, meta.dark);
  ctx.fillStyle = g;
  drawBubbleShape(0, 0, rad, meta.shape);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.58)';
  ctx.stroke();

  if (cell.special === SP_HSTRIPE || cell.special === SP_VSTRIPE) {
    ctx.save();
    drawBubbleShape(0, 0, rad * 0.94, meta.shape);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
    const off = ((nowTs * 0.03) % 16) - 8;
    if (cell.special === SP_HSTRIPE) {
      for (let y = -rad; y <= rad; y += 15) ctx.fillRect(-rad, y + off * 0.4, rad * 2, 5.5);
    } else {
      for (let x = -rad; x <= rad; x += 15) ctx.fillRect(x + off * 0.4, -rad, 5.5, rad * 2);
    }
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.beginPath();
  ctx.ellipse(-rad * 0.28, -rad * 0.34, rad * 0.28, rad * 0.15, -0.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.font = `900 ${Math.round(cellPx * 0.25)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cell.special === SP_BOMB ? '💥' : String(meta.bit), 0, 2);

  ctx.restore();
}

function renderFrame(nowTs) {
  requestAnimationFrame(renderFrame);
  updateEqState(nowTs);
  drawMiniWinampEq(nowTs);
  if (!state || $('bc-play-view').hidden) return;

  const W = canvas.width, H = canvas.height;
  const cellPx = W / GRID;
  const isFever = (state.feverTurns || 0) > 0;

  if (!animBusy && !hintPair && (nowTs - lastInputTs) > 3500 && !state.won && !state.lost) {
    const moves = findValidMoves(state.grid);
    if (moves.length) hintPair = moves[0];
  }

  ctx.save();
  if (nowTs < shakeUntil) {
    ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
  }

  /* 1. Milkdrop Animated Visualizer Backdrop */
  drawMilkdropBackdrop(W, H, nowTs, isFever);

  /* 2. Translucent Checkerboard Tiles (lets Milkdrop shimmer through while keeping bubbles crisp!) */
  const isSynth = save.theme === 'synthwave';
  const isNuklear = save.theme === 'nuklear';
  const tileA = isSynth
    ? (save.milkdropOn ? 'rgba(20, 17, 50, 0.66)' : '#141132')
    : isNuklear
      ? (save.milkdropOn ? 'rgba(44, 49, 54, 0.72)' : '#2c3136')
      : (save.milkdropOn ? 'rgba(36, 21, 69, 0.70)' : '#241545');
  const tileB = isSynth
    ? (save.milkdropOn ? 'rgba(11, 9, 30, 0.72)' : '#0B091E')
    : isNuklear
      ? (save.milkdropOn ? 'rgba(33, 37, 41, 0.78)' : '#212529')
      : (save.milkdropOn ? 'rgba(24, 14, 48, 0.76)' : '#1D1138');
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const x = c * cellPx, y = r * cellPx;
      ctx.fillStyle = (r + c) % 2 === 0 ? tileA : tileB;
      ctx.fillRect(x, y, cellPx, cellPx);
      if (isSynth || isNuklear) {
        ctx.strokeStyle = isSynth ? 'rgba(24, 230, 255, 0.08)' : 'rgba(214, 220, 226, 0.06)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cellPx - 1, cellPx - 1);
      }

      const j = state.jelly ? state.jelly[r][c] : 0;
      if (j > 0) {
        ctx.fillStyle = j >= 2 ? 'rgba(186, 230, 253, 0.54)' : 'rgba(125, 211, 252, 0.30)';
        ctx.strokeStyle = j >= 2 ? '#E0F2FE' : '#7DD3FC';
        ctx.lineWidth = j >= 2 ? 4 : 2.5;
        ctx.beginPath();
        ctx.roundRect(x + 4, y + 4, cellPx - 8, cellPx - 8, 14);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  /* 3. Bubbles */
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const cell = state.grid[r][c];
      if (!cell) continue;
      let drawR = r, drawC = c;

      if (activeSwapAnim) {
        const t = Math.min(1, (nowTs - activeSwapAnim.start) / activeSwapAnim.dur);
        const ease = activeSwapAnim.invalid ? Math.sin(t * Math.PI) : t;
        if (cell.id === activeSwapAnim.idA) {
          drawR = activeSwapAnim.r1 + (activeSwapAnim.r2 - activeSwapAnim.r1) * ease;
          drawC = activeSwapAnim.c1 + (activeSwapAnim.c2 - activeSwapAnim.c1) * ease;
        } else if (cell.id === activeSwapAnim.idB) {
          drawR = activeSwapAnim.r2 + (activeSwapAnim.r1 - activeSwapAnim.r2) * ease;
          drawC = activeSwapAnim.c2 + (activeSwapAnim.c1 - activeSwapAnim.c2) * ease;
        }
      } else if (dropMap.has(cell.id)) {
        const d = dropMap.get(cell.id);
        const t = Math.min(1, (nowTs - d.start) / d.dur);
        const bounce = 1 - Math.pow(1 - t, 3);
        drawR = d.fromR + (d.toR - d.fromR) * bounce;
      }

      const isHint = Boolean(hintPair && ((hintPair.r1 === r && hintPair.c1 === c) || (hintPair.r2 === r && hintPair.c2 === c)));
      const isSel = Boolean(selectedCell && selectedCell.r === r && selectedCell.c === c);
      drawBubble((drawC + 0.5) * cellPx, (drawR + 0.5) * cellPx, cellPx, cell, nowTs, isHint, isSel);
    }
  }

  /* 4. Striped Laser Beams */
  for (let i = beams.length - 1; i >= 0; i--) {
    const b = beams[i];
    const p = (nowTs - b.start) / b.dur;
    if (p >= 1) { beams.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = BUBBLE_META[b.color]?.fill || '#00FFF5';
    ctx.shadowBlur = 24;
    const thick = cellPx * 0.44 * (1 - p * 0.5);
    if (b.dir === 'h') ctx.fillRect(0, (b.r + 0.5) * cellPx - thick / 2, W, thick);
    else ctx.fillRect((b.c + 0.5) * cellPx - thick / 2, 0, thick, H);
    ctx.restore();
  }

  /* 5. Bomb Shockwave Rings */
  for (let i = rings.length - 1; i >= 0; i--) {
    const rg = rings[i];
    const p = (nowTs - rg.start) / rg.dur;
    if (p >= 1) { rings.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = 11 * (1 - p);
    ctx.beginPath();
    ctx.arc(rg.x, rg.y, rg.maxR * p, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /* 6. Target-Seeking Rainbow Chain Lightning Bolts */
  for (let i = bolts.length - 1; i >= 0; i--) {
    const bt = bolts[i];
    const p = (nowTs - bt.start) / bt.dur;
    if (p >= 1) { bolts.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.shadowColor = '#00FFF5';
    ctx.shadowBlur = 16;
    for (const [tx, ty] of (bt.targets || [])) {
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 5 * (1 - p * 0.4);
      ctx.beginPath();
      ctx.moveTo(bt.x, bt.y);
      ctx.lineTo((bt.x + tx) / 2 + (Math.random() - 0.5) * 44, (bt.y + ty) / 2 + (Math.random() - 0.5) * 44);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* 7. Radial Explosion Flashes */
  for (let i = flashes.length - 1; i >= 0; i--) {
    const fl = flashes[i];
    const p = (nowTs - fl.start) / fl.dur;
    if (p >= 1) { flashes.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.76;
    const rr = fl.maxR * (0.35 + p * 0.65);
    const fg = ctx.createRadialGradient(fl.x, fl.y, 6, fl.x, fl.y, rr);
    fg.addColorStop(0, '#FFFFFF');
    fg.addColorStop(0.45, '#FEF08A');
    fg.addColorStop(1, 'rgba(255, 59, 127, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* 8. Sparkle Stars, Confetti Ribbons, Sugar Drops & Rock Shards */
  const dt = 0.016;
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life += dt;
    if (pt.life >= pt.maxLife) { particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += (pt.kind === 'confetti' ? 280 : 480) * dt;
    pt.rot += (pt.vrot || 8) * dt;
    const a = 1 - pt.life / pt.maxLife;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rot);
    ctx.fillStyle = pt.color;
    if (pt.kind === 'star') {
      const sr = pt.r * (0.55 + a * 0.6);
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4;
        const rad = (k % 2 === 0) ? sr : sr * 0.34;
        if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fill();
    } else if (pt.kind === 'confetti') {
      ctx.fillRect(-pt.r, -pt.r * 0.45, pt.r * 2, pt.r * 0.9);
    } else if (pt.kind === 'rock') {
      ctx.fillRect(-pt.r, -pt.r, pt.r * 1.8, pt.r * 1.8);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, pt.r * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* 9. Neon Rim Pulse on Big Combos / Fever */
  if (edgePulse > 0.03 || isFever) {
    ctx.save();
    ctx.strokeStyle = isFever ? `hsl(${(nowTs * 0.25) % 360}, 100%, 60%)` : edgeColor;
    ctx.globalAlpha = isFever ? 0.55 : edgePulse * 0.78;
    ctx.lineWidth = isFever ? 12 : 16 * edgePulse;
    ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.restore();
  }

  /* 10. Floating +Score Popups */
  for (let i = floaters.length - 1; i >= 0; i--) {
    const fl = floaters[i];
    fl.life += dt;
    if (fl.life >= fl.maxLife) { floaters.splice(i, 1); continue; }
    const a = 1 - fl.life / fl.maxLife;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#3B0764';
    ctx.lineWidth = 6;
    ctx.strokeText(fl.text, fl.x, fl.y - fl.life * 64);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, fl.y - fl.life * 64);
    ctx.restore();
  }

  /* 11. Shameless Candy-Crush Combo Callout Banner (with RGB chromatic punch!) */
  if (callout) {
    const p = (nowTs - callout.start) / callout.dur;
    if (p >= 1) {
      callout = null;
    } else {
      const sc = p < 0.2 ? (0.5 + p * 3.3) : (1.16 - (p - 0.2) * 0.16);
      const cy = H * 0.43 - p * 34;
      ctx.save();
      ctx.translate(W / 2, cy);
      ctx.scale(sc, sc);
      ctx.globalAlpha = p > 0.72 ? (1 - (p - 0.72) / 0.28) : 1;
      ctx.font = '900 56px system-ui, sans-serif';
      ctx.textAlign = 'center';
      if (save.milkdropOn && p < 0.35) {
        ctx.fillStyle = 'rgba(0, 255, 245, 0.55)';
        ctx.fillText(callout.text, -5, 0);
        ctx.fillStyle = 'rgba(255, 59, 127, 0.55)';
        ctx.fillText(callout.text, 5, 0);
      }
      ctx.strokeStyle = '#831843';
      ctx.lineWidth = 11;
      ctx.strokeText(callout.text, 0, 0);
      const tg = ctx.createLinearGradient(0, -28, 0, 28);
      tg.addColorStop(0, '#FEF08A');
      tg.addColorStop(0.5, '#FF6EB4');
      tg.addColorStop(1, '#FDE047');
      ctx.fillStyle = tg;
      ctx.fillText(callout.text, 0, 0);
      ctx.restore();
    }
  }

  /* 12. Retro Winamp Llama Mega-Combo Ribbon */
  if (llamaBanner) {
    const p = (nowTs - llamaBanner.start) / llamaBanner.dur;
    if (p >= 1) {
      llamaBanner = null;
    } else {
      const enter = Math.min(1, p / 0.14);
      const exit = p > 0.78 ? (1 - (p - 0.78) / 0.22) : 1;
      const wobble = Math.sin(nowTs * 0.025) * 0.035;
      ctx.save();
      ctx.translate(W / 2, H * 0.78 - (1 - enter) * 28);
      ctx.rotate(wobble);
      ctx.scale(0.85 + enter * 0.18, 0.85 + enter * 0.18);
      ctx.globalAlpha = exit;

      /* Neon ribbon pill */
      ctx.font = '900 28px ui-monospace, "JetBrains Mono", monospace';
      const tw = Math.min(W - 44, ctx.measureText(llamaBanner.text).width + 44);
      const pillG = ctx.createLinearGradient(-tw / 2, -24, tw / 2, 24);
      pillG.addColorStop(0, '#4C1D95');
      pillG.addColorStop(0.5, '#BE185D');
      pillG.addColorStop(1, '#7C3AED');
      ctx.fillStyle = pillG;
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-tw / 2, -26, tw, 52, 26);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FEF08A';
      ctx.fillText(llamaBanner.text, 0, 1, W - 76);
      ctx.restore();
    }
  }

  ctx.restore();
}

/* ---------- Pointer Input (Drag-to-Swap + Tap-to-Swap + Booster Cast) ---------- */
function cellFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const c = Math.floor(((e.clientX - rect.left) / rect.width) * GRID);
  const r = Math.floor(((e.clientY - rect.top) / rect.height) * GRID);
  if (r < 0 || r >= GRID || c < 0 || c >= GRID) return null;
  return { r, c };
}

function handleAttemptSwap(r1, c1, r2, c2) {
  if (animBusy || !state) return;
  hintPair = null;
  selectedCell = null;
  lastInputTs = performance.now();
  const isFree = armedCmd === 'swap';
  if (isFree) {
    state.boosterCharges = Math.max(0, state.boosterCharges - 1);
    disarmBooster();
  }
  const res = trySwap(state, r1, c1, r2, c2, { freeSwap: isFree });
  if (res.steps.length) playSteps(res.steps);
}

canvas.addEventListener('pointerdown', (e) => {
  if (animBusy || !state || state.won || state.lost) return;
  ensureAudio();
  const pt = cellFromEvent(e);
  if (!pt) return;
  lastInputTs = performance.now();
  hintPair = null;

  if (armedCmd && armedCmd !== 'swap') {
    const cmd = armedCmd;
    const opts = cmd === 'li' ? { color: armedLiColor } : {};
    const res = useCommandBooster(state, cmd, pt.r, pt.c, opts);
    if (res.valid) {
      disarmBooster();
      if (res.steps.length) playSteps(res.steps);
    }
    return;
  }

  dragStart = { r: pt.r, c: pt.c, x: e.clientX, y: e.clientY };

  if (selectedCell) {
    const dist = Math.abs(selectedCell.r - pt.r) + Math.abs(selectedCell.c - pt.c);
    if (dist === 1) {
      handleAttemptSwap(selectedCell.r, selectedCell.c, pt.r, pt.c);
      dragStart = null;
      return;
    }
  }
  selectedCell = pt;
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragStart || animBusy) return;
  const dx = e.clientX - dragStart.x;
  const dy = e.clientY - dragStart.y;
  if (Math.hypot(dx, dy) < 22) return;
  const dr = Math.abs(dy) > Math.abs(dx) ? Math.sign(dy) : 0;
  const dc = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
  const nr = dragStart.r + dr;
  const nc = dragStart.c + dc;
  const sr = dragStart.r, sc = dragStart.c;
  dragStart = null;
  if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID) {
    handleAttemptSwap(sr, sc, nr, nc);
  }
});

window.addEventListener('pointerup', () => { dragStart = null; });

/* ---------- UI Buttons & Theme ---------- */
function applyTheme() {
  save.theme = applyUnifiedTheme(save.theme, { persist: false, silent: true });
  if ($('bc-map-view') && !$('bc-map-view').hidden) renderRoadMap();
}

window.addEventListener('burnout:theme-change', (e) => {
  save.theme = normalizeTheme(e.detail?.theme, save.theme);
  writeSave(save);
  if ($('bc-map-view') && !$('bc-map-view').hidden) renderRoadMap();
});

function syncAudioFxButtons() {
  $('bc-sound-btn').setAttribute('aria-pressed', String(save.soundOn));
  $('bc-sound-btn').textContent = save.soundOn ? '🔊' : '🔇';
  const fxBtn = $('bc-fx-btn');
  if (fxBtn) fxBtn.setAttribute('aria-pressed', String(save.milkdropOn));
  const voiceBtn = $('bc-voice-btn');
  if (voiceBtn) {
    voiceBtn.setAttribute('aria-pressed', String(save.voiceOn));
    voiceBtn.textContent = save.voiceOn ? '🗣️ Voice' : '🔇 Voice';
  }
}
$('bc-map-toggle').addEventListener('click', () => showMap($('bc-map-view').hidden));
$('bc-open-map-btn').addEventListener('click', () => showMap(true));
$('bc-play-current').addEventListener('click', () => { startStage(curStage); showMap(false); });
$('bc-map-prev').addEventListener('click', () => { if (mapLevel > 0) { mapLevel--; renderRoadMap(); } });
$('bc-map-next').addEventListener('click', () => { if (mapLevel < LEVELS.length - 1) { mapLevel++; renderRoadMap(); } });
$('bc-booster-cancel').addEventListener('click', disarmBooster);
$('bc-restart-btn').addEventListener('click', () => startStage(curStage));
$('bc-hint-btn').addEventListener('click', () => {
  if (!state) return;
  const moves = findValidMoves(state.grid);
  if (moves.length) hintPair = moves[0];
});
$('bc-chill-btn').addEventListener('click', () => {
  chillMode = !chillMode;
  $('bc-chill-btn').setAttribute('aria-pressed', String(chillMode));
  startStage(curStage);
});
$('bc-sound-btn').addEventListener('click', () => {
  save.soundOn = !save.soundOn;
  if (!save.soundOn && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  writeSave(save);
  syncAudioFxButtons();
});
$('bc-fx-btn')?.addEventListener('click', () => {
  save.milkdropOn = !save.milkdropOn;
  writeSave(save);
  syncAudioFxButtons();
});
$('bc-voice-btn')?.addEventListener('click', () => {
  save.voiceOn = !save.voiceOn;
  if (!save.voiceOn && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  writeSave(save);
  syncAudioFxButtons();
});
$('bc-llama-btn')?.addEventListener('click', () => {
  ensureAudio();
  const drop = LLAMA_DROPS[llamaDropIdx % LLAMA_DROPS.length];
  llamaDropIdx++;
  triggerLlamaEvent(drop.stamp, drop.voice, { heavy: true });
  triggerCallout('🦙 WINAMP MODE!');
});
$('bc-modal-replay').addEventListener('click', () => startStage(curStage));
$('bc-modal-map').addEventListener('click', () => { $('bc-modal').hidden = true; showMap(true); });
$('bc-modal-next').addEventListener('click', () => startStage(Math.min(TOTAL_STAGES - 1, curStage + 1)));

/* Init */
initDockablePanels();
applyTheme();
mountSharedStatusPill(document.querySelector('.bc-top-actions'), { className: 'bc-pill', compact: true, prepend: true });
mountBayesStatusPill(document.querySelector('.bc-top-actions'), 'bubble_crush', { className: 'bc-pill' });
recordGameSession('bubble_crush');
syncAudioFxButtons();
startStage(curStage);
requestAnimationFrame(renderFrame);
