/* BURNOUT: Register Crush — Thin ES6 Canvas Renderer & Controller driven by core.wasm (Issues #88 & #89).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Strict CSP: zero inline styles/scripts, zero innerHTML. Idle-stopping canvas loop (#41). */
import { loadCore } from './core.js?v=20261215.44';
import {
  COLS, ROWS, CELLS, STAGES_PER_LEVEL, TOTAL_STAGES,
  BIT_COLOURS, OP_ADD, OP_XOR, OP_OR, OP_AND, OP_SUB, OP_SLLI, OP_SRLI, OP_SWAP,
  PWR_NONE, PWR_SHIFT, PWR_RAINBOW, PWR_MASK,
  GOAL_LINES, GOAL_JUNK, GOAL_TARGET_REG, GOAL_BUILD_VAL, GOAL_SCORE,
  DIFF_EASY, DIFF_NORMAL, DIFF_HARD, COMBO_CALLOUTS, OP_META, LEVELS,
  stripeBands, dailySeed, stageSeed, levelForStage,
} from './bubbles_engine.js?v=20261215.44';

const SAVE_KEY = 'burnout_register_crush_v2';
const $ = (id) => document.getElementById(id);
const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CMD_LIST = [
  { op: OP_SLLI, name: 'slli', cap: 'shift ×2',   kind: 'shift' },
  { op: OP_SRLI, name: 'srli', cap: 'shift ÷2',   kind: 'shift' },
  { op: OP_XOR,  name: 'xor',  cap: 'cancel bits', kind: 'bin' },
  { op: OP_AND,  name: 'and',  cap: 'shared bits', kind: 'bin' },
  { op: OP_OR,   name: 'or',   cap: 'join bits',   kind: 'bin' },
  { op: OP_ADD,  name: 'add',  cap: 'add two',     kind: 'bin' },
  { op: OP_SUB,  name: 'sub',  cap: 'subtract',    kind: 'bin' },
];

/* ---------- Persistence ---------- */
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return {
        highestUnlocked: Math.max(0, Math.min(TOTAL_STAGES - 1, d.highestUnlocked | 0)),
        stars: (d.stars && typeof d.stars === 'object') ? d.stars : {},
        seenOps: (d.seenOps && typeof d.seenOps === 'object') ? d.seenOps : {},
        soundOn: d.soundOn !== false,
        detailsOn: Boolean(d.detailsOn),
        difficulty: [0, 1, 2].includes(d.difficulty) ? d.difficulty : DIFF_NORMAL,
      };
    }
  } catch (_) {}
  return { highestUnlocked: 0, stars: {}, seenOps: {}, soundOn: true, detailsOn: false, difficulty: DIFF_NORMAL };
}
function writeSave(sv) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(sv)); } catch (_) {}
}
function countCleared(sv) {
  return Object.keys(sv.stars).filter((k) => (sv.stars[k] | 0) > 0).length;
}
function addStressRelief(pts) {
  try {
    const cur = Number(localStorage.getItem('burnout_stress_relief_v1') || '0');
    localStorage.setItem('burnout_stress_relief_v1', String(Math.min(100, (isFinite(cur) ? cur : 0) + pts)));
  } catch (_) {}
}

/* ---------- Procedural Web Audio Synth ---------- */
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
const SCALE_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
function playPop(depth = 1) {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator(), gain = ac.createGain();
  const f = SCALE_HZ[Math.min(SCALE_HZ.length - 1, Math.max(0, depth - 1))];
  osc.type = 'sine';
  osc.frequency.setValueAtTime(f * 0.9, now);
  osc.frequency.exponentialRampToValueAtTime(f * 1.16, now + 0.08);
  gain.gain.setValueAtTime(0.14, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
  osc.connect(gain).connect(ac.destination);
  osc.start(now); osc.stop(now + 0.16);
}
function playShiftSound() {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator(), gain = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(840, now + 0.14);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  osc.connect(gain).connect(ac.destination);
  osc.start(now); osc.stop(now + 0.17);
}
function playFanfare() {
  const ac = ensureAudio(); if (!ac) return;
  const now = ac.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now + i * 0.08);
    gain.gain.setValueAtTime(0.12, now + i * 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.3);
    osc.connect(gain).connect(ac.destination);
    osc.start(now + i * 0.08); osc.stop(now + i * 0.08 + 0.31);
  });
}

/* ---------- Core & UI State ---------- */
const save = loadSave();
let C = null; /* { ex, s } from core.wasm */
let curStage = save.highestUnlocked;
let curSeed = stageSeed(curStage);
let mapLevel = levelForStage(curStage);
let dailyMode = false;
let chillMode = false;

/* Default interaction = direct swap. Bottom command panel arms a single-bubble shift or 2-bubble op. */
let selectedCell = -1;
let dragStart = null;
let armedOp = 0;       /* 0 = direct swap mode, else OP_SLLI / OP_SRLI / OP_XOR / OP_AND / OP_OR / OP_ADD / OP_SUB */
let armedSrc = -1;     /* first tapped bubble for 2-bubble bitwise/ALU ops */
let hintMove = 0;      /* packed (kind<<16)|(op<<12)|(a<<6)|b */
let overBannerDismissed = false;
let prevRegs = new Uint32Array(CELLS);

/* Lightweight FX (stops RAF completely when idle #41) */
const particles = [];
const floaters = [];
const morphs = new Map();
let callout = null;
let shakeUntil = 0;
let shakeMag = 0;
let rafId = 0;

const canvas = $('bc-canvas');
const ctx = canvas.getContext('2d');
const roadCanvas = $('bc-road-canvas');
const roadCtx = roadCanvas.getContext('2d');

/* ---------- Striped Multi-Bit Bubble Renderer (#88) ---------- */
function drawBitShape(c2d, bit, x, y, r) {
  c2d.save();
  c2d.translate(x, y);
  c2d.fillStyle = 'rgba(42, 30, 52, 0.55)';
  c2d.beginPath();
  if (bit === 0) {
    c2d.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  } else if (bit === 1) {
    c2d.moveTo(0, -r); c2d.lineTo(r, 0); c2d.lineTo(0, r); c2d.lineTo(-r, 0); c2d.closePath();
  } else if (bit === 2) {
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? r : r * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      if (i === 0) c2d.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else c2d.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c2d.closePath();
  } else if (bit === 3) {
    c2d.moveTo(0, r * 0.85);
    c2d.bezierCurveTo(-r * 1.1, r * 0.1, -r * 0.9, -r * 0.95, 0, -r * 0.35);
    c2d.bezierCurveTo(r * 0.9, -r * 0.95, r * 1.1, r * 0.1, 0, r * 0.85);
  } else if (bit === 4) {
    c2d.moveTo(0, -r * 0.9); c2d.lineTo(r * 0.9, r * 0.8); c2d.lineTo(-r * 0.9, r * 0.8); c2d.closePath();
  } else if (bit === 5) {
    const t = r * 0.35;
    c2d.rect(-t, -r * 0.85, t * 2, r * 1.7);
    c2d.rect(-r * 0.85, -t, r * 1.7, t * 2);
  } else if (bit === 6) {
    c2d.arc(0, 0, r * 0.8, 0.4, Math.PI * 1.75);
    c2d.arc(r * 0.25, -r * 0.1, r * 0.55, Math.PI * 1.65, 0.55, true);
  } else {
    c2d.rect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
  }
  c2d.fill();
  c2d.restore();
}

export function drawStripedBubble(c2d, cx, cy, rad, val, opts = {}) {
  const u = (val >>> 0) & 0xFF;
  const bands = stripeBands(u);
  const morph = opts.morph || null;
  const nowTs = opts.nowTs || 0;

  c2d.save();
  c2d.fillStyle = 'rgba(54, 44, 61, 0.15)';
  c2d.beginPath();
  c2d.arc(cx, cy + rad * 0.1, rad * 0.98, 0, Math.PI * 2);
  c2d.fill();

  c2d.save();
  c2d.beginPath();
  c2d.arc(cx, cy, rad, 0, Math.PI * 2);
  c2d.clip();

  if (u === 255) {
    const step = (Math.PI * 2) / BIT_COLOURS.length;
    for (let i = 0; i < BIT_COLOURS.length; i++) {
      c2d.fillStyle = BIT_COLOURS[i];
      c2d.beginPath();
      c2d.moveTo(cx, cy);
      c2d.arc(cx, cy, rad * 1.2, i * step, (i + 1) * step);
      c2d.closePath();
      c2d.fill();
    }
  } else if (bands.length === 0) {
    c2d.fillStyle = '#E5DFD5';
    c2d.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  } else if (bands.length === 1 && !morph) {
    c2d.fillStyle = BIT_COLOURS[bands[0]];
    c2d.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  } else {
    const t = morph ? Math.min(1, (nowTs - morph.start) / morph.dur) : 1;
    const oldBands = morph ? stripeBands(morph.oldVal) : bands;
    const union = Array.from(new Set([...oldBands, ...bands])).sort((a, b) => a - b);
    let totalW = 0;
    const weights = union.map((b) => {
      const inOld = oldBands.includes(b) ? (1 / Math.max(1, oldBands.length)) : 0;
      const inNew = bands.includes(b) ? (1 / Math.max(1, bands.length)) : 0;
      const w = inOld + (inNew - inOld) * t;
      totalW += w;
      return { b, w };
    });
    let x = cx - rad;
    const fullW = rad * 2;
    for (const item of weights) {
      if (item.w <= 0.001) continue;
      const bw = (item.w / Math.max(0.001, totalW)) * fullW;
      c2d.fillStyle = BIT_COLOURS[item.b];
      c2d.fillRect(x, cy - rad, bw + 0.6, rad * 2);
      x += bw;
    }
  }

  const gloss = c2d.createLinearGradient(cx, cy - rad, cx, cy + rad * 0.4);
  gloss.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
  gloss.addColorStop(0.55, 'rgba(255, 255, 255, 0.12)');
  gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  c2d.fillStyle = gloss;
  c2d.fillRect(cx - rad, cy - rad, rad * 2, rad * 1.4);
  c2d.restore();

  /* Border highlight for selected, op-target, hint, or near-miss */
  c2d.strokeStyle = opts.selected ? '#2563EB'
    : opts.target ? '#16A34A'
    : opts.hint ? '#2E9B63'
    : opts.nearMiss ? '#D99B16'
    : 'rgba(255,255,255,0.92)';
  c2d.lineWidth = (opts.selected || opts.target || opts.hint) ? 3.5 : opts.nearMiss ? 2.6 : 2;
  c2d.beginPath();
  c2d.arc(cx, cy, rad, 0, Math.PI * 2);
  c2d.stroke();

  if (!opts.mini && u > 0) {
    const showBits = u === 255 ? [2] : bands.slice(0, 4);
    const sp = Math.min(rad * 0.44, (rad * 1.2) / Math.max(1, showBits.length));
    const startX = cx - ((showBits.length - 1) * sp) / 2;
    const sy = cy - rad * 0.42;
    for (let i = 0; i < showBits.length; i++) {
      drawBitShape(c2d, showBits[i], startX + i * sp, sy, Math.max(3.2, rad * 0.16));
    }
  }

  if (u > 0) {
    const txt = String(u);
    const fs = opts.mini
      ? (txt.length > 2 ? 9.5 : 11.5)
      : (txt.length > 2 ? rad * 0.56 : rad * 0.72);
    c2d.font = `900 ${Math.round(fs)}px "Nunito", system-ui, sans-serif`;
    c2d.textAlign = 'center';
    c2d.textBaseline = 'middle';
    c2d.lineWidth = opts.mini ? 2.5 : 3.5;
    c2d.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    const ty = opts.mini ? cy + 0.5 : cy + rad * 0.18;
    c2d.strokeText(txt, cx, ty);
    c2d.fillStyle = '#2B2036';
    c2d.fillText(txt, cx, ty);
  }

  if (opts.pwr === PWR_SHIFT) {
    c2d.strokeStyle = '#0284C7';
    c2d.lineWidth = 3;
    c2d.setLineDash([5, 3]);
    c2d.beginPath(); c2d.arc(cx, cy, rad + 3, 0, Math.PI * 2); c2d.stroke();
    c2d.setLineDash([]);
    drawBadge(c2d, cx + rad * 0.65, cy - rad * 0.65, '«', '#0284C7');
  } else if (opts.pwr === PWR_MASK) {
    c2d.strokeStyle = '#7C3AED';
    c2d.lineWidth = 3;
    c2d.beginPath(); c2d.arc(cx, cy, rad + 3, 0, Math.PI * 2); c2d.stroke();
    drawBadge(c2d, cx + rad * 0.65, cy - rad * 0.65, '&', '#7C3AED');
  } else if (opts.pwr === PWR_RAINBOW || u === 255) {
    drawBadge(c2d, cx + rad * 0.65, cy - rad * 0.65, '★', '#D99B16');
  }

  if (opts.stuck) {
    drawBadge(c2d, cx - rad * 0.65, cy + rad * 0.65, '1', '#B45309');
  }

  /* Preview value pill when an adjacent target is ready for a 2-bubble op */
  if (opts.previewVal != null) {
    drawPreviewTag(c2d, cx, cy + rad * 0.85, `→${opts.previewVal}`);
  }

  c2d.restore();
}

function drawBadge(c2d, x, y, ch, bg) {
  c2d.save();
  c2d.fillStyle = bg;
  c2d.beginPath(); c2d.arc(x, y, 9.5, 0, Math.PI * 2); c2d.fill();
  c2d.strokeStyle = '#FFFFFF'; c2d.lineWidth = 1.8; c2d.stroke();
  c2d.fillStyle = '#FFFFFF';
  c2d.font = '900 11px ui-monospace, monospace';
  c2d.textAlign = 'center'; c2d.textBaseline = 'middle';
  c2d.fillText(ch, x, y + 0.5);
  c2d.restore();
}

function drawPreviewTag(c2d, x, y, txt) {
  c2d.save();
  c2d.font = '900 11px ui-monospace, monospace';
  const tw = c2d.measureText(txt).width + 10;
  c2d.fillStyle = '#166534';
  c2d.beginPath();
  c2d.roundRect(x - tw / 2, y - 8, tw, 16, 8);
  c2d.fill();
  c2d.fillStyle = '#FFFFFF';
  c2d.textAlign = 'center'; c2d.textBaseline = 'middle';
  c2d.fillText(txt, x, y + 0.5);
  c2d.restore();
}

function makeChipCanvas(val, size = 30) {
  const cv = document.createElement('canvas');
  cv.width = size * 2;
  cv.height = size * 2;
  cv.className = 'bc-chip-canvas';
  const c2 = cv.getContext('2d');
  drawStripedBubble(c2, size, size, size - 4, val, { mini: true });
  return cv;
}

/* ---------- Idle-Stopping Render Loop (#41) ---------- */
function hasActiveFx(nowTs) {
  if (particles.length > 0 || floaters.length > 0) return true;
  if (callout && nowTs < callout.start + callout.dur) return true;
  if (nowTs < shakeUntil) return true;
  for (const m of morphs.values()) {
    if (nowTs < m.start + m.dur) return true;
  }
  return false;
}

function scheduleDraw() {
  if (rafId) return;
  rafId = requestAnimationFrame(renderFrame);
}

function addParticles(cx, cy, color, count = 10) {
  if (reducedMotion()) return;
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const spd = 70 + Math.random() * 140;
    particles.push({ x: cx, y: cy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 35, r: 3.5 + Math.random() * 3.5, color, life: 0, maxLife: 0.42 });
  }
  scheduleDraw();
}

function addFloater(x, y, text, color = '#4A2B8C') {
  if (reducedMotion()) return;
  floaters.push({ x, y, text, color, life: 0, maxLife: 0.85 });
  scheduleDraw();
}

function triggerCallout(text) {
  if (!text || reducedMotion()) return;
  callout = { text, start: performance.now(), dur: 820 };
  scheduleDraw();
}

function triggerShake(mag = 4, ms = 180) {
  if (reducedMotion()) return;
  shakeMag = mag;
  shakeUntil = performance.now() + ms;
  scheduleDraw();
}

function cellCenter(idx) {
  const pad = 10;
  const cw = (canvas.width - pad * 2) / COLS;
  const ch = (canvas.height - pad * 2) / ROWS;
  const r = Math.floor(idx / COLS), c = idx % COLS;
  return { x: pad + (c + 0.5) * cw, y: pad + (r + 0.5) * ch, cw, ch };
}

function areAdjacent(a, b) {
  const ra = Math.floor(a / COLS), ca = a % COLS;
  const rb = Math.floor(b / COLS), cb = b % COLS;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

function renderFrame(nowTs) {
  rafId = 0;
  if (!C) return;
  const ex = C.ex;
  const W = canvas.width, H = canvas.height;
  const pad = 10;
  const cw = (W - pad * 2) / COLS;
  const ch = (H - pad * 2) / ROWS;
  const rad = Math.min(cw, ch) * 0.40;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (nowTs < shakeUntil) {
    ctx.translate((Math.random() - 0.5) * shakeMag * 2, (Math.random() - 0.5) * shakeMag * 2);
  }

  const junkMask = ex.bub_junk_mask() >>> 0;
  const stuckMask = ex.bub_stuck_mask() >>> 0;
  const nearMask = ex.bub_near_miss() >>> 0;
  const hintKind = (hintMove >> 16) & 3;
  const hintA = (hintMove >> 6) & 63;
  const hintB = hintMove & 63;

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      const x = pad + c * cw, y = pad + r * ch;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#FAF5EB' : '#F2EADD';
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, cw - 4, ch - 4, 12);
      ctx.fill();

      if (save.detailsOn) {
        ctx.fillStyle = '#8B7B99';
        ctx.font = '800 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`x${idx}`, x + 6, y + 5);
      }
    }
  }

  for (let idx = 0; idx < CELLS; idx++) {
    const { x: cx, y: cy } = cellCenter(idx);
    if (idx === 0) {
      ctx.fillStyle = '#D5CFC7';
      ctx.beginPath(); ctx.arc(cx, cy, rad * 0.88, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#9E958A'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#57504A';
      ctx.font = '900 13px ui-monospace, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('x0', cx, cy - 6);
      ctx.font = '800 10px ui-monospace, monospace';
      ctx.fillText('GND', cx, cy + 8);
      continue;
    }
    if ((junkMask >>> idx) & 1) {
      ctx.fillStyle = '#C7C1D4';
      ctx.beginPath(); ctx.roundRect(cx - rad * 0.9, cy - rad * 0.9, rad * 1.8, rad * 1.8, 12); ctx.fill();
      ctx.strokeStyle = '#7D7491'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#4B435E';
      ctx.font = '900 12px ui-monospace, monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('JUNK', cx, cy);
      continue;
    }

    const val = ex.bub_reg(idx) >>> 0;
    const pwr = ex.bub_pwr(idx);
    const stuck = Boolean((stuckMask >>> idx) & 1);
    const nearMiss = Boolean((nearMask >>> idx) & 1);
    const isSel = selectedCell === idx || armedSrc === idx;
    const isTarget = armedOp !== 0 && armedSrc > 0 && areAdjacent(armedSrc, idx);
    let previewVal = null;
    if (isTarget) {
      const pv = ex.bub_preview_op(armedOp, armedSrc, idx) >>> 0;
      if (pv !== 0xFFFFFFFF) previewVal = pv;
    }
    const isHint = hintMove !== 0 && hintKind !== 2 && (hintA === idx || hintB === idx);
    let morph = morphs.get(idx) || null;
    if (morph && nowTs >= morph.start + morph.dur) { morphs.delete(idx); morph = null; }

    drawStripedBubble(ctx, cx, cy, rad, val, {
      pwr, stuck, nearMiss, selected: isSel, target: isTarget, hint: isHint, previewVal, morph, nowTs,
    });
  }

  const dt = 0.016;
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life += dt;
    if (pt.life >= pt.maxLife) { particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 300 * dt;
    const a = 1 - pt.life / pt.maxLife;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * a, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  for (let i = floaters.length - 1; i >= 0; i--) {
    const fl = floaters[i];
    fl.life += dt;
    if (fl.life >= fl.maxLife) { floaters.splice(i, 1); continue; }
    ctx.save(); ctx.globalAlpha = 1 - fl.life / fl.maxLife;
    ctx.font = '900 18px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4;
    ctx.strokeText(fl.text, fl.x, fl.y - fl.life * 34);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, fl.y - fl.life * 34);
    ctx.restore();
  }

  if (callout) {
    const p = (nowTs - callout.start) / callout.dur;
    if (p >= 1) callout = null;
    else {
      const sc = p < 0.2 ? (0.6 + p * 2.5) : (1.1 - (p - 0.2) * 0.12);
      ctx.save();
      ctx.translate(W / 2, H * 0.46 - p * 20);
      ctx.scale(sc, sc);
      ctx.globalAlpha = p > 0.7 ? (1 - (p - 0.7) / 0.3) : 1;
      ctx.font = '900 36px "Nunito", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 7;
      ctx.strokeText(callout.text, 0, 0);
      ctx.fillStyle = '#5B3B8C';
      ctx.fillText(callout.text, 0, 0);
      ctx.restore();
    }
  }

  ctx.restore();
  if (hasActiveFx(nowTs)) rafId = requestAnimationFrame(renderFrame);
}

/* ---------- HUD, Visible Next-3 lw Deck, Bottom Command Panel & RV32I Strip ---------- */
function popcount32(x) {
  let n = 0;
  for (let i = 0; i < 32; i++) if ((x >>> i) & 1) n++;
  return n;
}

function renderHud() {
  if (!C) return;
  const ex = C.ex;
  const moves = ex.bub_moves();
  const budget = ex.bub_budget();
  const par = ex.bub_par();
  const score = ex.bub_score();
  const gk = ex.bub_goal_kind();
  const gn = ex.bub_goal_n();
  const gc = ex.bub_goal_count();
  const gv = ex.bub_goal_value();
  const bc = ex.bub_build_count();
  const lv = levelForStage(curStage);
  const stInLv = (curStage % STAGES_PER_LEVEL) + 1;

  $('bc-unlock-pill').textContent = dailyMode ? `📅 Daily ${curSeed}` : `Lv ${lv} · Stage ${stInLv}/8`;
  $('bc-stage-name').textContent = chillMode ? '∞ Endless Chill' : (dailyMode ? `Daily Seed ${curSeed}` : `Lv ${lv} · Stage ${stInLv}/8`);
  $('bc-moves').textContent = chillMode ? `${moves}` : `${moves}/${budget}`;
  $('bc-par-lbl').textContent = chillMode ? 'No limit' : `Par ${par}`;
  $('bc-score').textContent = `${score.toLocaleString()} pts`;

  const over = ex.bub_over_budget() === 1 && !chillMode && !ex.bub_won();
  document.querySelector('.bc-hud-moves')?.classList.toggle('is-warn', over || (!chillMode && budget > 0 && moves >= budget - 1));
  $('bc-over-banner').hidden = !over || overBannerDismissed;

  let progPct = 0;
  if (chillMode) {
    $('bc-goal-txt').textContent = `Endless · ${gc} lines popped`;
    progPct = Math.min(100, gc * 10);
  } else if (gk === GOAL_JUNK) {
    const rem = popcount32(ex.bub_junk_mask() >>> 0) + popcount32(ex.bub_stuck_mask() >>> 0);
    $('bc-goal-txt').textContent = `Clean JUNK & stuck bits: ${rem} left`;
    progPct = Math.round(((Math.max(1, gn) - rem) / Math.max(1, gn)) * 100);
  } else if (gk === GOAL_BUILD_VAL) {
    $('bc-goal-txt').textContent = `Build ${gn}× value ${gv} (${bc}/${gn})`;
    progPct = Math.min(100, Math.round((bc / Math.max(1, gn)) * 100));
  } else if (gk === GOAL_SCORE) {
    $('bc-goal-txt').textContent = `Score ${gn.toLocaleString()} (${score.toLocaleString()})`;
    progPct = Math.min(100, Math.round((score / Math.max(1, gn)) * 100));
  } else if (gk === GOAL_TARGET_REG) {
    $('bc-goal-txt').textContent = `Make x${ex.bub_goal_reg()} = ${gv}`;
    progPct = ex.bub_reg(ex.bub_goal_reg()) === gv ? 100 : 25;
  } else {
    $('bc-goal-txt').textContent = `Pop ${gn} lines (${gc}/${gn})`;
    progPct = Math.min(100, Math.round((gc / Math.max(1, gn)) * 100));
  }
  const fill = $('bc-star-fill');
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, progPct))}%`;
  const estStars = ex.bub_stars_for(moves || 1, par || 1);
  $('bc-st1').classList.toggle('is-lit', progPct >= 33 || ex.bub_won());
  $('bc-st2').classList.toggle('is-lit', (progPct >= 66 && estStars >= 2) || (ex.bub_won() && ex.bub_stars() >= 2));
  $('bc-st3').classList.toggle('is-lit', (progPct >= 100 && estStars >= 3) || (ex.bub_won() && ex.bub_stars() >= 3));

  /* Visible Next-3 lw Deck */
  const deckEl = $('bc-deck-slots');
  deckEl.replaceChildren();
  for (let i = 0; i < 3; i++) {
    const v = ex.bub_card(i) >>> 0;
    const chip = document.createElement('span');
    chip.className = 'bc-deck-chip' + (i === 0 ? ' is-top' : '');
    chip.title = `Next lw #${i + 1}: value ${v}`;
    chip.appendChild(makeChipCanvas(v, i === 0 ? 32 : 28));
    deckEl.appendChild(chip);
  }

  renderCommandPanel();
  renderProgramStrip();
}

function renderCommandPanel() {
  if (!C) return;
  const ex = C.ex;
  const pal = ex.bub_palette() >>> 0;
  const charges = ex.bub_op_charges();
  const won = ex.bub_won() === 1;

  const chEl = $('bc-op-charges');
  chEl.textContent = charges > 0 ? `⚡ ${charges} left` : '⚡ 0 left (2× cascade +1)';
  chEl.classList.toggle('is-empty', charges <= 0);

  /* Step prompt bar (Bubble Rows style) */
  const stepBar = $('bc-step-bar');
  if (armedOp && charges > 0 && !won) {
    const meta = CMD_LIST.find((c) => c.op === armedOp);
    if (meta && meta.kind === 'shift') {
      $('bc-step-msg').textContent = `${meta.name} (${meta.cap}): Tap any single bubble to shift`;
      $('bc-step-undo').hidden = true;
    } else if (meta) {
      if (armedSrc < 0) {
        $('bc-step-msg').textContent = `${meta.name}: 1. Tap Bubble A (source)`;
        $('bc-step-undo').hidden = true;
      } else {
        const sv = ex.bub_reg(armedSrc) >>> 0;
        const lbl = save.detailsOn ? `x${armedSrc} (${sv})` : `${sv}`;
        $('bc-step-msg').textContent = `${meta.name}: 1. Source ${lbl} → 2. Tap adjacent Target B`;
        $('bc-step-undo').hidden = false;
      }
    }
    stepBar.hidden = false;
  } else {
    stepBar.hidden = true;
  }

  /* Command buttons at bottom */
  const bar = $('bc-cmd-bar');
  bar.replaceChildren();
  for (const item of CMD_LIST) {
    const unlocked = Boolean((pal >>> item.op) & 1);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bc-cmd-btn' + (armedOp === item.op ? ' is-armed' : '');
    btn.disabled = !unlocked || charges <= 0 || won;
    btn.title = unlocked
      ? `${item.name}: ${item.cap} (uses 1 charge)`
      : `Unlocks in a later stage`;
    const opLbl = document.createElement('span');
    opLbl.className = 'bc-cmd-op';
    opLbl.textContent = unlocked ? item.name : `🔒 ${item.name}`;
    const capLbl = document.createElement('span');
    capLbl.className = 'bc-cmd-cap';
    capLbl.textContent = item.cap;
    btn.append(opLbl, capLbl);
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      if (armedOp === item.op) {
        disarmCommand();
      } else {
        armedOp = item.op;
        armedSrc = -1;
        selectedCell = -1;
        renderCommandPanel();
        scheduleDraw();
      }
    });
    bar.appendChild(btn);
  }
}

function disarmCommand() {
  armedOp = 0;
  armedSrc = -1;
  selectedCell = -1;
  renderCommandPanel();
  scheduleDraw();
}

function renderProgramStrip() {
  if (!C) return;
  const ex = C.ex;
  const n = ex.bub_strip_len();
  $('bc-strip-count').textContent = `(${n} op${n === 1 ? '' : 's'})`;
  const ok = ex.bub_replay_ok() === 1;
  $('bc-replay-pill').textContent = ok ? '✓ Replay verified' : '…';

  const list = $('bc-strip-list');
  list.replaceChildren();
  const start = Math.max(0, n - 40);
  for (let i = start; i < n; i++) {
    const li = document.createElement('li');
    const txt = document.createElement('span');
    txt.textContent = C.s('bub_prog_text', i, save.detailsOn ? 1 : 0);
    li.appendChild(txt);
    if (save.detailsOn) {
      const hex = document.createElement('span');
      hex.className = 'bc-strip-hex';
      hex.textContent = '0x' + (ex.bub_prog_word(i) >>> 0).toString(16).padStart(8, '0').toUpperCase();
      li.appendChild(hex);
    }
    list.appendChild(li);
  }
  list.scrollTop = list.scrollHeight;
}

/* ---------- Executing Core Actions & Processing Events ---------- */
function snapshotRegs() {
  for (let i = 0; i < CELLS; i++) prevRegs[i] = C.ex.bub_reg(i) >>> 0;
}

function execCoreAction(fn, opUsed, focusCell) {
  if (!C) return;
  const ex = C.ex;
  ensureAudio();
  snapshotRegs();
  const prevScore = ex.bub_score();
  const ok = fn();
  if (!ok) {
    triggerShake(4, 150);
    return;
  }
  hintMove = 0;
  $('bc-hint-banner').hidden = true;

  const nowTs = performance.now();
  for (let i = 1; i < CELLS; i++) {
    const nv = ex.bub_reg(i) >>> 0;
    const ov = prevRegs[i];
    if (nv !== ov) {
      morphs.set(i, { oldVal: ov, newVal: nv, start: nowTs, dur: 150, xorDissolve: opUsed === OP_XOR });
      if (opUsed === OP_XOR) {
        const cancelled = stripeBands(ov & ~nv);
        const { x, y } = cellCenter(i);
        for (const b of cancelled) addParticles(x, y, BIT_COLOURS[b], 8);
      }
    }
  }

  let maxDepth = 0;
  let evType;
  while ((evType = ex.bub_event()) !== 0) {
    const a = ex.bub_ev_a() >>> 0;
    const b = ex.bub_ev_b() >>> 0;
    if (evType === 2 || evType === 9) {
      const depth = evType === 9 ? Math.max(2, b) : 1;
      if (depth > maxDepth) maxDepth = depth;
      playPop(depth);
      for (let i = 1; i < CELLS; i++) {
        if ((a >>> i) & 1) {
          const { x, y } = cellCenter(i);
          const bs = stripeBands(prevRegs[i]);
          const col = bs.length ? BIT_COLOURS[bs[0]] : '#9A7BE8';
          addParticles(x, y, col, 8);
        }
      }
    } else if (evType === 1 && (opUsed === OP_SLLI || opUsed === OP_SRLI)) {
      playShiftSound();
    } else if (evType === 11) {
      const { x, y } = cellCenter(a);
      addFloater(x, y, b === PWR_RAINBOW ? 'li 255!' : b === PWR_MASK ? 'andi 3×3!' : 'slli row!', '#5B3B8C');
    } else if (evType === 14) {
      const { x, y } = cellCenter(a);
      addFloater(x, y, 'Bit cleared!', '#166534');
    }
  }

  const gained = ex.bub_score() - prevScore;
  if (gained > 0 && focusCell >= 0 && focusCell < CELLS) {
    const { x, y } = cellCenter(focusCell);
    addFloater(x, y, `+${gained}`, '#5B3B8C');
  }
  if (maxDepth >= 2) {
    triggerCallout(COMBO_CALLOUTS[Math.min(COMBO_CALLOUTS.length - 1, maxDepth)] || 'BIT-CRUSH!');
    triggerShake(Math.min(8, maxDepth * 2), 200);
  }

  renderHud();
  scheduleDraw();

  if (ex.bub_won() === 1) onStageWon();
}

function onStageWon() {
  const ex = C.ex;
  const stars = ex.bub_stars();
  const moves = ex.bub_moves();
  const par = ex.bub_par();
  playFanfare();
  addStressRelief(12);

  let unlockedChapter = null;
  if (!dailyMode && !chillMode) {
    const prevLv = levelForStage(save.highestUnlocked);
    const prevStars = save.stars[curStage] | 0;
    if (stars > prevStars) save.stars[curStage] = stars;
    if (curStage + 1 > save.highestUnlocked && curStage + 1 < TOTAL_STAGES) {
      save.highestUnlocked = curStage + 1;
    }
    const nextLv = levelForStage(save.highestUnlocked);
    if (nextLv > prevLv) unlockedChapter = LEVELS[nextLv];
    writeSave(save);
  }

  $('bc-modal-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('bc-modal-title').textContent = dailyMode ? 'DAILY BOARD CLEAR!' : 'STAGE CLEAR!';
  $('bc-modal-msg').textContent = `${moves} move${moves === 1 ? '' : 's'} (Par ${par}) · ${ex.bub_score().toLocaleString()} pts · ${ex.bub_strip_len()} RV32I ops verified ✓`;

  const uCard = $('bc-unlock-card');
  if (unlockedChapter) {
    $('bc-unlock-name').textContent = `Level ${unlockedChapter.level} · ${unlockedChapter.title}`;
    $('bc-unlock-desc').textContent = unlockedChapter.desc;
    uCard.hidden = false;
  } else {
    uCard.hidden = true;
  }
  $('bc-modal-next').hidden = dailyMode || curStage + 1 >= TOTAL_STAGES;
  $('bc-modal').hidden = false;
}

/* ---------- Watch -> Copy -> Do New Toy Intro (#89, #74) ---------- */
function maybeShowNewToy(stage) {
  const toyBanner = $('bc-toy-banner');
  const pal = C.ex.bub_palette() >>> 0;
  for (const op of [OP_XOR, OP_AND, OP_OR, OP_ADD, OP_SUB, OP_SLLI, OP_SRLI]) {
    const meta = OP_META[op];
    if (!meta || !((pal >>> op) & 1)) continue;
    if (stage >= meta.introStage && !save.seenOps[op]) {
      $('bc-toy-title').textContent = `New RV32I Op: ${meta.name} (${meta.short})`;
      $('bc-toy-desc').textContent = op === OP_SLLI
        ? 'Tap slli in the command bar below, then tap any single bubble to double it (×2)!'
        : op === OP_SRLI
          ? 'Tap srli in the command bar below, then tap any single bubble to halve it (÷2)!'
          : meta.demo;
      $('bc-toy-lesson').href = meta.lesson;
      toyBanner.dataset.op = String(op);
      toyBanner.hidden = false;
      return;
    }
  }
  toyBanner.hidden = true;
}

/* ---------- Stage Lifecycle ---------- */
function startStage(stageIdx, opts = {}) {
  if (!C) return;
  dailyMode = Boolean(opts.daily);
  curStage = Math.max(0, Math.min(TOTAL_STAGES - 1, stageIdx | 0));
  curSeed = opts.seed !== undefined ? (opts.seed >>> 0) : (dailyMode ? dailySeed() : stageSeed(curStage));
  mapLevel = levelForStage(curStage);

  C.ex.bub_set_difficulty(save.difficulty);
  C.ex.bub_set_endless(chillMode ? 1 : 0);
  C.ex.bub_start_match3(curStage, curSeed);
  snapshotRegs();
  armedOp = 0;
  armedSrc = -1;
  selectedCell = -1;
  hintMove = 0;
  overBannerDismissed = false;
  $('bc-hint-banner').hidden = true;
  $('bc-over-banner').hidden = true;
  $('bc-modal').hidden = true;
  $('bc-daily-btn').setAttribute('aria-pressed', String(dailyMode));
  $('bc-chill-btn').setAttribute('aria-pressed', String(chillMode));

  maybeShowNewToy(curStage);
  renderHud();
  scheduleDraw();
}

/* ---------- Saga Road Map Renderer ---------- */
const ROAD_PTS = [
  [0.22, 0.88], [0.50, 0.82], [0.78, 0.73], [0.66, 0.60],
  [0.32, 0.53], [0.22, 0.39], [0.54, 0.31], [0.76, 0.20],
  [0.50, 0.08],
];

function renderRoadMap() {
  const W = roadCanvas.width, H = roadCanvas.height;
  roadCtx.clearRect(0, 0, W, H);
  const sky = roadCtx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#DCF2FA'); sky.addColorStop(0.45, '#E4F8E9'); sky.addColorStop(1, '#FBF3D5');
  roadCtx.fillStyle = sky; roadCtx.fillRect(0, 0, W, H);

  const hillCols = ['#CBEFD6', '#F6E5B2', '#EADBF8'];
  for (let i = 0; i < 3; i++) {
    roadCtx.fillStyle = hillCols[i];
    roadCtx.beginPath();
    roadCtx.ellipse(W * (0.2 + i * 0.35), H * (0.95 - i * 0.22), W * 0.45, H * 0.16, 0, 0, Math.PI * 2);
    roadCtx.fill();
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
  roadCtx.strokeStyle = '#FFFFFF'; roadCtx.lineWidth = 32; drawCurve(); roadCtx.stroke();
  roadCtx.strokeStyle = '#D8C7F7'; roadCtx.lineWidth = 22; drawCurve(); roadCtx.stroke();
  roadCtx.strokeStyle = '#FFFFFF'; roadCtx.lineWidth = 4; roadCtx.setLineDash([10, 12]); drawCurve(); roadCtx.stroke();
  roadCtx.setLineDash([]);

  const lv = LEVELS[mapLevel];
  $('bc-map-lv-lbl').textContent = `Level ${mapLevel} / 12`;
  $('bc-map-progress').textContent = `${lv.title} — ${lv.desc} (${countCleared(save)}/${TOTAL_STAGES} stages cleared)`;

  const pins = $('bc-road-pins');
  pins.replaceChildren();
  const baseStage = mapLevel * STAGES_PER_LEVEL;
  for (let i = 0; i < STAGES_PER_LEVEL; i++) {
    const st = baseStage + i;
    const stStars = save.stars[st] | 0;
    const unlocked = st <= save.highestUnlocked;
    const isCur = st === save.highestUnlocked;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bc-pin bc-pos-${i}` + (stStars > 0 ? ' is-done' : '') + (isCur ? ' is-cur' : '') + (!unlocked ? ' is-locked' : '');
    btn.disabled = !unlocked;
    const num = document.createElement('span');
    num.textContent = unlocked ? String(st + 1) : '🔒';
    const sr = document.createElement('span');
    sr.className = 'bc-pin-stars';
    sr.textContent = stStars > 0 ? '★'.repeat(stStars) : (unlocked ? '•••' : '');
    btn.append(num, sr);
    btn.addEventListener('click', () => {
      startStage(st);
      showMap(false);
    });
    pins.appendChild(btn);
  }

  const gate = document.createElement('div');
  gate.className = 'bc-pin-gate bc-pos-gate';
  const nextLv = LEVELS[Math.min(LEVELS.length - 1, mapLevel + 1)];
  gate.textContent = mapLevel < 12 ? `Gate → Lv ${nextLv.level}: ${nextLv.title}` : '🏆 Register Master Gate';
  pins.appendChild(gate);
}

function showMap(open) {
  $('bc-map-view').hidden = !open;
  $('bc-play-view').hidden = open;
  if (open) renderRoadMap();
  else scheduleDraw();
}

/* ---------- Pointer Input (Direct Swap by default; Armed Bottom Command targets board) ---------- */
function cellFromPointer(e) {
  const rect = canvas.getBoundingClientRect();
  const pad = 10 / canvas.width;
  const nx = (e.clientX - rect.left) / rect.width;
  const ny = (e.clientY - rect.top) / rect.height;
  const c = Math.floor(((nx - pad) / (1 - pad * 2)) * COLS);
  const r = Math.floor(((ny - pad) / (1 - pad * 2)) * ROWS);
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return -1;
  return r * COLS + c;
}

canvas.addEventListener('pointerdown', (e) => {
  if (!C || C.ex.bub_won()) return;
  const idx = cellFromPointer(e);
  if (idx <= 0 || ((C.ex.bub_junk_mask() >>> idx) & 1)) return;
  dragStart = { idx, x: e.clientX, y: e.clientY, dragged: false };
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragStart || dragStart.dragged || armedOp !== 0) return;
  const dx = e.clientX - dragStart.x;
  const dy = e.clientY - dragStart.y;
  if (Math.hypot(dx, dy) < 20) return;
  dragStart.dragged = true;
  const r = Math.floor(dragStart.idx / COLS), c = dragStart.idx % COLS;
  const nr = r + (Math.abs(dy) > Math.abs(dx) ? Math.sign(dy) : 0);
  const nc = c + (Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0);
  if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
    const dst = nr * COLS + nc;
    if (dst > 0 && !((C.ex.bub_junk_mask() >>> dst) & 1)) {
      selectedCell = -1;
      execCoreAction(() => C.ex.bub_swap(dragStart.idx, dst), OP_SWAP, dst);
    }
  }
});

canvas.addEventListener('pointerup', () => {
  if (!dragStart) return;
  const wasDrag = dragStart.dragged;
  const idx = dragStart.idx;
  dragStart = null;
  if (wasDrag || !C || C.ex.bub_won()) return;

  /* Mode 1: Bottom command is armed (single-bubble shift OR 2-bubble bitwise/ALU op) */
  if (armedOp !== 0) {
    if (armedOp === OP_SLLI || armedOp === OP_SRLI) {
      const op = armedOp;
      const isSrli = op === OP_SRLI ? 1 : 0;
      disarmCommand();
      execCoreAction(() => C.ex.bub_cell_shift(idx, isSrli), op, idx);
      return;
    }
    /* Two-bubble bitwise/ALU op: step 1 = source A, step 2 = adjacent target B */
    if (armedSrc < 0) {
      armedSrc = idx;
      renderCommandPanel();
      scheduleDraw();
      return;
    }
    if (armedSrc === idx) {
      armedSrc = -1;
      renderCommandPanel();
      scheduleDraw();
      return;
    }
    if (areAdjacent(armedSrc, idx)) {
      const op = armedOp;
      const src = armedSrc;
      disarmCommand();
      execCoreAction(() => C.ex.bub_op_drag(op, src, idx), op, idx);
      return;
    }
    /* Tapped a non-adjacent bubble -> switch source A to it */
    armedSrc = idx;
    renderCommandPanel();
    scheduleDraw();
    return;
  }

  /* Mode 2: Default direct Swap on tapping two adjacent bubbles */
  if (selectedCell > 0 && areAdjacent(selectedCell, idx)) {
    const a = selectedCell;
    selectedCell = -1;
    execCoreAction(() => C.ex.bub_swap(a, idx), OP_SWAP, idx);
  } else {
    selectedCell = (selectedCell === idx) ? -1 : idx;
    scheduleDraw();
  }
});

/* ---------- UI Controls ---------- */
function syncDifficultyButtons() {
  for (let d = 0; d < 3; d++) {
    const b = $(`bc-diff-${d}`);
    if (b) b.setAttribute('aria-pressed', String(save.difficulty === d));
  }
}

for (let d = 0; d < 3; d++) {
  const b = $(`bc-diff-${d}`);
  if (b) b.addEventListener('click', () => {
    save.difficulty = d;
    writeSave(save);
    syncDifficultyButtons();
    if (C) { C.ex.bub_set_difficulty(d); renderHud(); }
  });
}

$('bc-step-undo').addEventListener('click', () => {
  armedSrc = -1;
  renderCommandPanel();
  scheduleDraw();
});
$('bc-step-cancel').addEventListener('click', disarmCommand);

$('bc-map-toggle').addEventListener('click', () => showMap($('bc-map-view').hidden));
$('bc-open-map-btn').addEventListener('click', () => showMap(true));
$('bc-play-current').addEventListener('click', () => { startStage(curStage); showMap(false); });
$('bc-map-prev').addEventListener('click', () => { if (mapLevel > 0) { mapLevel--; renderRoadMap(); } });
$('bc-map-next').addEventListener('click', () => { if (mapLevel < LEVELS.length - 1) { mapLevel++; renderRoadMap(); } });

$('bc-daily-btn').addEventListener('click', () => {
  showMap(false);
  startStage(dailySeed() % 16, { daily: true, seed: dailySeed() });
});
$('bc-chill-btn').addEventListener('click', () => {
  chillMode = !chillMode;
  startStage(curStage, { daily: dailyMode, seed: curSeed });
});
$('bc-details-btn').addEventListener('click', () => {
  save.detailsOn = !save.detailsOn;
  writeSave(save);
  $('bc-details-btn').setAttribute('aria-pressed', String(save.detailsOn));
  renderCommandPanel();
  renderProgramStrip();
  scheduleDraw();
});
$('bc-sound-btn').addEventListener('click', () => {
  save.soundOn = !save.soundOn;
  writeSave(save);
  $('bc-sound-btn').setAttribute('aria-pressed', String(save.soundOn));
  $('bc-sound-btn').textContent = save.soundOn ? '🔊' : '🔇';
});

function dismissToyPopup() {
  const banner = $('bc-toy-banner');
  const op = Number(banner.dataset.op);
  if (op) { save.seenOps[op] = 1; writeSave(save); }
  banner.hidden = true;
}
$('bc-toy-ok').addEventListener('click', dismissToyPopup);
$('bc-toy-close').addEventListener('click', dismissToyPopup);
$('bc-toy-banner').addEventListener('click', (e) => {
  if (e.target === $('bc-toy-banner')) dismissToyPopup();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('bc-toy-banner').hidden) { dismissToyPopup(); return; }
  if (!$('bc-hint-banner').hidden) { hintMove = 0; $('bc-hint-banner').hidden = true; scheduleDraw(); return; }
  if (!$('bc-over-banner').hidden) { overBannerDismissed = true; $('bc-over-banner').hidden = true; }
});

$('bc-over-retry').addEventListener('click', () => startStage(curStage, { daily: dailyMode, seed: curSeed }));
$('bc-over-close').addEventListener('click', () => { overBannerDismissed = true; $('bc-over-banner').hidden = true; });
$('bc-restart-btn').addEventListener('click', () => startStage(curStage, { daily: dailyMode, seed: curSeed }));
$('bc-hint-close').addEventListener('click', () => { hintMove = 0; $('bc-hint-banner').hidden = true; scheduleDraw(); });

$('bc-hint-btn').addEventListener('click', () => {
  if (!C || C.ex.bub_won()) return;
  hintMove = C.ex.bub_crush_hint() >>> 0;
  if (!hintMove) return;
  const kind = (hintMove >> 16) & 3;
  const op = (hintMove >> 12) & 15;
  const a = (hintMove >> 6) & 63;
  const b = hintMove & 63;
  if (kind === 0) {
    $('bc-hint-msg').textContent = `💡 Hint: Swap the highlighted bubbles (x${a} ↔ x${b})!`;
  } else if (kind === 1) {
    const nm = OP_META[op]?.name || 'op';
    $('bc-hint-msg').textContent = `💡 Hint: Click ${nm} below, tap x${a} then x${b}!`;
  } else {
    $('bc-hint-msg').textContent = `💡 Hint: Click ${op === OP_SRLI ? 'srli' : 'slli'} below and tap a bubble in row ${a}!`;
  }
  $('bc-hint-banner').hidden = false;
  renderHud();
  scheduleDraw();
});

$('bc-modal-replay').addEventListener('click', () => startStage(curStage, { daily: dailyMode, seed: curSeed }));
$('bc-modal-map').addEventListener('click', () => { $('bc-modal').hidden = true; showMap(true); });
$('bc-modal-next').addEventListener('click', () => startStage(Math.min(TOTAL_STAGES - 1, curStage + 1)));

/* ---------- Boot ---------- */
async function init() {
  $('bc-sound-btn').setAttribute('aria-pressed', String(save.soundOn));
  $('bc-sound-btn').textContent = save.soundOn ? '🔊' : '🔇';
  $('bc-details-btn').setAttribute('aria-pressed', String(save.detailsOn));
  syncDifficultyButtons();
  C = await loadCore('./core.wasm?v=20261215.44');
  startStage(curStage);
}

init().catch((err) => {
  const el = $('bc-goal-txt');
  if (el) el.textContent = `Load error: ${err.message}`;
});
