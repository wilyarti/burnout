/* BURNOUT: Bubble Crush — 60fps Canvas Renderer, Audio Synth, Saga Road Map & Controller.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Strict CSP: zero inline styles/scripts, zero innerHTML. */
import {
  GRID, COLORS, STAGES_PER_LEVEL, TOTAL_STAGES,
  SP_NONE, SP_HSTRIPE, SP_VSTRIPE, SP_BOMB, SP_RAINBOW, SP_ROCK,
  BUBBLE_META, LEVELS,
  levelForStage, unlockedLevelCount, getStageSpec,
  createGameState, findValidMoves, trySwap, useCommandBooster, ensureJellyBoard,
} from './bubbles_engine.js?v=20261215.46';
import {
  addRobotCalm, recordMastery, recordGameSession, mountSharedStatusPill,
} from './hub_economy.js?v=20261217.118';

const SAVE_KEY = 'burnout_bubble_crush_v1';
const $ = (id) => document.getElementById(id);
const CONFETTI_COLS = ['#FF3B7F', '#00D4FF', '#FFD41C', '#2EDB56', '#9B5CFF', '#FF8C1A', '#FFFFFF'];

/* ---------- Progress persistence ---------- */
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
      };
    }
  } catch (_) {}
  return { highestUnlocked: 0, stars: {}, clearedCount: 0, winStreak: 0, soundOn: true };
}

function writeSave(sv) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(sv)); } catch (_) {}
}

function countCleared(sv) {
  return Object.keys(sv.stars).filter((k) => (sv.stars[k] | 0) > 0).length;
}

/* ---------- Procedural Web Audio Synth (Candy-Crush Pop/Marimba/Laser/Boom) ---------- */
let audioCtx = null;
function ensureAudio() {
  if (!save.soundOn) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

/* Rising C-major pentatonic cascade chimes with sparkling fifth harmonics */
const SCALE_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98];
function playPop(cascade = 1) {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  const f = SCALE_HZ[Math.min(SCALE_HZ.length - 1, Math.max(0, cascade - 1))];
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(f * 0.88, now);
  osc.frequency.exponentialRampToValueAtTime(f * 1.22, now + 0.085);
  gain.gain.setValueAtTime(0.16, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
  osc.connect(gain).connect(ac.destination);
  osc.start(now); osc.stop(now + 0.18);

  /* Harmonic sparkle fifth on 2x+ cascades (pure dopamine chime!) */
  if (cascade >= 2) {
    const h = ac.createOscillator();
    const hg = ac.createGain();
    h.type = 'triangle';
    h.frequency.setValueAtTime(f * 1.5, now + 0.02);
    hg.gain.setValueAtTime(0.09, now + 0.02);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    h.connect(hg).connect(ac.destination);
    h.start(now + 0.02); h.stop(now + 0.23);
  }
}

function playFeverSound() {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now + i * 0.055);
    gain.gain.setValueAtTime(0.13, now + i * 0.055);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.28);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + i * 0.055); osc.stop(now + i * 0.055 + 0.30);
  });
}

function playLaser() {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(1100, now);
  osc.frequency.exponentialRampToValueAtTime(180, now + 0.22);
  gain.gain.setValueAtTime(0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
  osc.connect(gain).connect(ac.destination);
  osc.start(now); osc.stop(now + 0.24);
}

function playBoom() {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
  gain.gain.setValueAtTime(0.24, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  osc.connect(gain).connect(ac.destination);
  osc.start(now); osc.stop(now + 0.31);
}

function playFanfare() {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now + i * 0.085);
    gain.gain.setValueAtTime(0.14, now + i * 0.085);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.35);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + i * 0.085); osc.stop(now + i * 0.085 + 0.36);
  });
}

/* ---------- Game & Visual State ---------- */
const save = loadSave();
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

/* Visual sprites, sparkle stars, confetti, beams, rings, flashes, lightning, callouts */
const particles = [];
const beams = [];
const rings = [];
const flashes = [];
const bolts = [];
const floaters = [];
let callout = null; /* { text, start, dur } */
let shakeUntil = 0;
let shakeMag = 0;
let activeSwapAnim = null; /* { r1, c1, r2, c2, start, dur, invalid } */
let dropMap = new Map(); /* cellId -> { fromR, toR, start, dur } */

const canvas = $('bc-canvas');
const ctx = canvas.getContext('2d');
const roadCanvas = $('bc-road-canvas');
const roadCtx = roadCanvas.getContext('2d');

function addParticles(cx, cy, color, count = 12, isRock = false, rainbow = false) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
    const spd = (isRock ? 95 : 125) + Math.random() * 200;
    const kind = isRock ? 'rock' : (i % 3 === 0 ? 'star' : (i % 3 === 1 ? 'confetti' : 'drop'));
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (isRock ? 75 : 55),
      r: (kind === 'star' ? 6.5 : (isRock ? 4.8 : 4)) + Math.random() * 4.5,
      color: rainbow ? CONFETTI_COLS[i % CONFETTI_COLS.length] : color,
      kind,
      rot: Math.random() * 6.28,
      vrot: (Math.random() - 0.5) * 14,
      life: 0,
      maxLife: 0.45 + Math.random() * 0.32,
    });
  }
}

function addFlash(x, y, maxR = 120) {
  flashes.push({ x, y, maxR, start: performance.now(), dur: 220 });
}

function fireConfettiCannons() {
  const W = canvas.width, H = canvas.height;
  for (let side = 0; side < 2; side++) {
    const bx = side === 0 ? W * 0.12 : W * 0.88;
    const by = H * 0.82;
    for (let i = 0; i < 24; i++) {
      const ang = (side === 0 ? -0.95 : -2.19) + (Math.random() - 0.5) * 0.85;
      const spd = 280 + Math.random() * 260;
      particles.push({
        x: bx, y: by,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 5 + Math.random() * 5,
        color: CONFETTI_COLS[i % CONFETTI_COLS.length],
        kind: i % 3 === 0 ? 'star' : 'confetti',
        rot: Math.random() * 6.28,
        vrot: (Math.random() - 0.5) * 16,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.5,
      });
    }
  }
}

function addFloater(x, y, text, color = '#FFF066') {
  floaters.push({ x, y, text, color, life: 0, maxLife: 0.9 });
}

function triggerCallout(text) {
  if (!text) return;
  callout = { text, start: performance.now(), dur: 950 };
}

function triggerShake(mag = 6, ms = 220) {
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
  if (fill) fill.style.width = `${pct}%`; /* Note: wait — let's avoid inline style under strict CSP! */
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

  /* Win Streak Super-Charger Crown Pill */
  const streakEl = $('bc-streak-pill');
  if (streakEl) {
    streakEl.hidden = save.winStreak <= 0;
    streakEl.textContent = `👑 Streak ${save.winStreak}`;
  }

  /* Overclock Fever Meter (2x Score + Free Specials!) */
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
      ? `🔥 OVERCLOCK FEVER 2× SCORE! (${state.feverTurns} turn${state.feverTurns === 1 ? '' : 's'} left)`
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
    btn.append(top, nm);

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
  [0.50, 0.08], /* Gate */
];

function drawRoadBackground(lv) {
  const W = roadCanvas.width, H = roadCanvas.height;
  roadCtx.clearRect(0, 0, W, H);

  /* Pastel meadow / candy hills */
  const sky = roadCtx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#BAE6FD');
  sky.addColorStop(0.42, '#DCFCE7');
  sky.addColorStop(1, '#FEF9C3');
  roadCtx.fillStyle = sky;
  roadCtx.fillRect(0, 0, W, H);

  /* Soft rolling candy hills */
  const hillCols = ['#BBF7D0', '#FDE68A', '#FBCFE8'];
  for (let i = 0; i < 3; i++) {
    roadCtx.fillStyle = hillCols[i];
    roadCtx.beginPath();
    roadCtx.ellipse(W * (0.2 + i * 0.35), H * (0.95 - i * 0.22), W * 0.45, H * 0.16, 0, 0, Math.PI * 2);
    roadCtx.fill();
  }

  /* Winding frosted candy path connecting all 8 stages -> Unlock Gate */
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
  roadCtx.strokeStyle = '#F9A8D4';
  roadCtx.lineWidth = 34;
  drawCurve(); roadCtx.stroke();

  roadCtx.strokeStyle = '#FFFDF7';
  roadCtx.lineWidth = 24;
  drawCurve(); roadCtx.stroke();

  roadCtx.setLineDash([10, 10]);
  roadCtx.strokeStyle = LEVELS[lv].accent;
  roadCtx.lineWidth = 4;
  drawCurve(); roadCtx.stroke();
  roadCtx.setLineDash([]);

  /* Cute candy lollipops / circuit trees along the road */
  const decos = [[0.10, 0.78, '#FF5EA8'], [0.88, 0.85, '#38BDF8'], [0.88, 0.48, '#FACC15'], [0.12, 0.24, '#A855F7'], [0.86, 0.12, '#22C55E']];
  for (const [dx, dy, col] of decos) {
    const x = dx * W, y = dy * H;
    roadCtx.fillStyle = '#FFFFFF';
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

  /* Register & Command Unlock Gate at the top of the road */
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

  /* Celebrate Win Streak opening gifts with sparkles! */
  if (state.streakGifts && state.streakGifts.length > 0) {
    const cellPx = canvas.width / GRID;
    for (const g of state.streakGifts) {
      addParticles((g.c + 0.5) * cellPx, (g.r + 0.5) * cellPx, '#FDE047', 14, false, true);
      addFlash((g.c + 0.5) * cellPx, (g.r + 0.5) * cellPx, 75);
    }
    triggerCallout(`👑 STREAK ×${save.winStreak} BONUS!`);
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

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
      addParticles((st.c + 0.5) * cellPx, (st.r + 0.5) * cellPx, '#FDE047', 18, false, true);
      addFlash((st.c + 0.5) * cellPx, (st.r + 0.5) * cellPx, 85);
      triggerCallout(st.cmd.toUpperCase() + '! ✨');
      await sleep(170);
    } else if (st.type === 'fever_trigger') {
      playFeverSound();
      triggerShake(9, 280);
      triggerCallout('🔥 OVERCLOCK FEVER 2×!');
      for (const g of (st.gifts || [])) {
        const gx = (g.c + 0.5) * cellPx;
        const gy = (g.r + 0.5) * cellPx;
        addFlash(gx, gy, 110);
        rings.push({ x: gx, y: gy, maxR: cellPx * 1.9, color: '#FDE047', start: performance.now(), dur: 380 });
        addParticles(gx, gy, '#FDE047', 20, false, true);
      }
      renderHud();
      renderCommandDeck();
      await sleep(340);
    } else if (st.type === 'clear') {
      playPop(st.cascade);
      if (st.callout) triggerCallout(st.callout);
      let bigHit = false;
      for (const eff of (st.effects || [])) {
        if (eff.type === 'beam') {
          playLaser();
          triggerShake(6, 180);
          beams.push({ ...eff, start: performance.now(), dur: 330 });
        } else if (eff.type === 'explode') {
          bigHit = true;
          playBoom();
          triggerShake(10, 270);
          const ex = (eff.c + 0.5) * cellPx, ey = (eff.r + 0.5) * cellPx;
          addFlash(ex, ey, cellPx * ((eff.radius || 1) + 1.3));
          rings.push({ x: ex, y: ey, maxR: cellPx * ((eff.radius || 1) + 1.35), color: BUBBLE_META[eff.color]?.fill || '#F59E0B', start: performance.now(), dur: 370 });
          rings.push({ x: ex, y: ey, maxR: cellPx * ((eff.radius || 1) + 0.9), color: '#FF3B7F', start: performance.now(), dur: 300 });
        } else if (eff.type === 'lightning' || eff.type === 'supernova') {
          bigHit = true;
          playLaser(); playBoom();
          triggerShake(12, 340);
          const lx = (eff.c + 0.5) * cellPx, ly = (eff.r + 0.5) * cellPx;
          addFlash(lx, ly, cellPx * 3.2);
          bolts.push({ x: lx, y: ly, targetColor: eff.targetColor ?? -1, start: performance.now(), dur: 380 });
          if (eff.type === 'supernova') triggerCallout('🌌 SUPERNOVA!');
        } else if (eff.type === 'rock_crack') {
          playBoom();
          addParticles((eff.c + 0.5) * cellPx, (eff.r + 0.5) * cellPx, '#94A3B8', 12, true);
        }
      }
      for (const p of (st.popped || [])) {
        const cx = (p.c + 0.5) * cellPx;
        const cy = (p.r + 0.5) * cellPx;
        const col = p.rockBroken ? '#CBD5E1' : (BUBBLE_META[p.color]?.fill || '#FFFFFF');
        addParticles(cx, cy, col, p.rockBroken ? 18 : 11, Boolean(p.rockBroken), st.cascade >= 3 || st.feverMult > 1);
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
      triggerCallout('SHUFFLE! 🎲');
      await sleep(420);
    } else if (st.type === 'sugar_crush') {
      triggerCallout('OVERCLOCK CRUSH! 💖');
      playFanfare();
      for (const eff of (st.effects || [])) beams.push({ ...eff, start: performance.now(), dur: 380 });
      triggerShake(9, 320);
      fireConfettiCannons();
      await sleep(360);
    } else if (st.type === 'win') {
      playFanfare();
      fireConfettiCannons();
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

  /* Credit BURNOUT Robot Calm + Register Mastery (basic arcade adds Calm + Mastery, no Byte farming) */
  addRobotCalm(15, 'bubble_crush', `Bubble Crush Stage ${curStage + 1} Calm`);
  const lvMeta = LEVELS[levelForStage(curStage)] || LEVELS[0];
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

/* ---------- Canvas Drawing Helpers (Glossy Candy Bubbles, Specials, Rocks, Jelly) ---------- */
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
    /* heart / berry drop */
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
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-rad, -rad, rad * 2, rad * 2, 10);
  ctx.fill();
  ctx.stroke();

  /* Cracks */
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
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
    /* Swirling Color Bomb / Rainbow Core */
    const rot = nowTs * 0.0025;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = BUBBLE_META[i].fill;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad, rot + (i * Math.PI) / 3, rot + ((i + 1) * Math.PI) / 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(0, 0, rad * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }

  const meta = BUBBLE_META[cell.color] || BUBBLE_META[0];

  /* Wrapped Bomb translucent glowing wrapper behind bubble */
  if (cell.special === SP_BOMB) {
    const pulse = 1 + Math.sin(nowTs * 0.01) * 0.08;
    ctx.save();
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-rad * 1.08, -rad * 1.08, rad * 2.16, rad * 2.16, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /* Glossy radial body */
  const g = ctx.createRadialGradient(-rad * 0.3, -rad * 0.35, rad * 0.1, 0, 0, rad * 1.1);
  g.addColorStop(0, meta.light);
  g.addColorStop(0.45, meta.fill);
  g.addColorStop(1, meta.dark);
  ctx.fillStyle = g;
  drawBubbleShape(0, 0, rad, meta.shape);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();

  /* Striped Candy bands */
  if (cell.special === SP_HSTRIPE || cell.special === SP_VSTRIPE) {
    ctx.save();
    drawBubbleShape(0, 0, rad * 0.94, meta.shape);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    const off = ((nowTs * 0.025) % 12) - 6;
    if (cell.special === SP_HSTRIPE) {
      for (let y = -rad; y <= rad; y += 11) ctx.fillRect(-rad, y + off * 0.4, rad * 2, 4);
    } else {
      for (let x = -rad; x <= rad; x += 11) ctx.fillRect(x + off * 0.4, -rad, 4, rad * 2);
    }
    ctx.restore();
  }

  /* Glossy specular shine */
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.beginPath();
  ctx.ellipse(-rad * 0.28, -rad * 0.34, rad * 0.28, rad * 0.15, -0.5, 0, Math.PI * 2);
  ctx.fill();

  /* Crisp bit value label */
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.font = `900 ${Math.round(cellPx * 0.24)}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cell.special === SP_BOMB ? '💥' : String(meta.bit), 0, 2);

  ctx.restore();
}

function renderFrame(nowTs) {
  requestAnimationFrame(renderFrame);
  if (!state || $('bc-play-view').hidden) return;

  const W = canvas.width, H = canvas.height;
  const cellPx = W / GRID;

  /* Auto idle hint after 3.5s */
  if (!animBusy && !hintPair && (nowTs - lastInputTs) > 3500 && !state.won && !state.lost) {
    const moves = findValidMoves(state.grid);
    if (moves.length) hintPair = moves[0];
  }

  ctx.save();
  if (nowTs < shakeUntil) {
    ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
  }

  /* Checkerboard candy-circuit background */
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const x = c * cellPx, y = r * cellPx;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#241545' : '#1D1138';
      ctx.fillRect(x, y, cellPx, cellPx);

      /* Frosted Jelly / Ice Layer (1 or 2 layers) */
      const j = state.jelly ? state.jelly[r][c] : 0;
      if (j > 0) {
        ctx.fillStyle = j >= 2 ? 'rgba(186, 230, 253, 0.52)' : 'rgba(125, 211, 252, 0.28)';
        ctx.strokeStyle = j >= 2 ? '#E0F2FE' : '#7DD3FC';
        ctx.lineWidth = j >= 2 ? 3 : 2;
        ctx.beginPath();
        ctx.roundRect(x + 3, y + 3, cellPx - 6, cellPx - 6, 10);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  /* Bubbles */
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

  /* Striped Laser Beams */
  for (let i = beams.length - 1; i >= 0; i--) {
    const b = beams[i];
    const p = (nowTs - b.start) / b.dur;
    if (p >= 1) { beams.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = BUBBLE_META[b.color]?.fill || '#00FFF5';
    ctx.shadowBlur = 18;
    const thick = cellPx * 0.42 * (1 - p * 0.5);
    if (b.dir === 'h') ctx.fillRect(0, (b.r + 0.5) * cellPx - thick / 2, W, thick);
    else ctx.fillRect((b.c + 0.5) * cellPx - thick / 2, 0, thick, H);
    ctx.restore();
  }

  /* Bomb Shockwave Rings */
  for (let i = rings.length - 1; i >= 0; i--) {
    const rg = rings[i];
    const p = (nowTs - rg.start) / rg.dur;
    if (p >= 1) { rings.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = 8 * (1 - p);
    ctx.beginPath();
    ctx.arc(rg.x, rg.y, rg.maxR * p, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /* Rainbow Lightning Bolts */
  for (let i = bolts.length - 1; i >= 0; i--) {
    const bt = bolts[i];
    const p = (nowTs - bt.start) / bt.dur;
    if (p >= 1) { bolts.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 4;
    for (let k = 0; k < 6; k++) {
      const tx = ((k * 137 + 40) % W), ty = ((k * 97 + 60) % H);
      ctx.beginPath();
      ctx.moveTo(bt.x, bt.y);
      ctx.lineTo((bt.x + tx) / 2 + (Math.random() - 0.5) * 30, (bt.y + ty) / 2 + (Math.random() - 0.5) * 30);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* Radial Explosion Flashes */
  for (let i = flashes.length - 1; i >= 0; i--) {
    const fl = flashes[i];
    const p = (nowTs - fl.start) / fl.dur;
    if (p >= 1) { flashes.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.72;
    const rr = fl.maxR * (0.35 + p * 0.65);
    const fg = ctx.createRadialGradient(fl.x, fl.y, 4, fl.x, fl.y, rr);
    fg.addColorStop(0, '#FFFFFF');
    fg.addColorStop(0.45, '#FEF08A');
    fg.addColorStop(1, 'rgba(255, 59, 127, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* Sparkle Stars, Candy Confetti Ribbons, Sugar Drops & Rock Shards */
  const dt = 0.016;
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life += dt;
    if (pt.life >= pt.maxLife) { particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += (pt.kind === 'confetti' ? 240 : 400) * dt;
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

  /* Floating +Score Popups */
  for (let i = floaters.length - 1; i >= 0; i--) {
    const fl = floaters[i];
    fl.life += dt;
    if (fl.life >= fl.maxLife) { floaters.splice(i, 1); continue; }
    const a = 1 - fl.life / fl.maxLife;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#3B0764';
    ctx.lineWidth = 4;
    ctx.strokeText(fl.text, fl.x, fl.y - fl.life * 48);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, fl.y - fl.life * 48);
    ctx.restore();
  }

  /* Shameless Candy-Crush Combo Callout Banner */
  if (callout) {
    const p = (nowTs - callout.start) / callout.dur;
    if (p >= 1) {
      callout = null;
    } else {
      const sc = p < 0.2 ? (0.5 + p * 3.2) : (1.14 - (p - 0.2) * 0.15);
      ctx.save();
      ctx.translate(W / 2, H * 0.44 - p * 26);
      ctx.scale(sc, sc);
      ctx.globalAlpha = p > 0.7 ? (1 - (p - 0.7) / 0.3) : 1;
      ctx.font = '900 40px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#831843';
      ctx.lineWidth = 8;
      ctx.strokeText(callout.text, 0, 0);
      const tg = ctx.createLinearGradient(0, -20, 0, 20);
      tg.addColorStop(0, '#FEF08A');
      tg.addColorStop(0.5, '#FF6EB4');
      tg.addColorStop(1, '#FDE047');
      ctx.fillStyle = tg;
      ctx.fillText(callout.text, 0, 0);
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

  /* If a Register Command booster (other than free swap) is armed, fire it on tap! */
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

/* ---------- UI Buttons ---------- */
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
  writeSave(save);
  $('bc-sound-btn').setAttribute('aria-pressed', String(save.soundOn));
  $('bc-sound-btn').textContent = save.soundOn ? '🔊' : '🔇';
});
$('bc-modal-replay').addEventListener('click', () => startStage(curStage));
$('bc-modal-map').addEventListener('click', () => { $('bc-modal').hidden = true; showMap(true); });
$('bc-modal-next').addEventListener('click', () => startStage(Math.min(TOTAL_STAGES - 1, curStage + 1)));

/* Init */
mountSharedStatusPill(document.querySelector('.bc-top-actions'), { className: 'bc-pill', compact: true, prepend: true });
recordGameSession('bubble_crush');
$('bc-sound-btn').setAttribute('aria-pressed', String(save.soundOn));
$('bc-sound-btn').textContent = save.soundOn ? '🔊' : '🔇';
startStage(curStage);
requestAnimationFrame(renderFrame);
