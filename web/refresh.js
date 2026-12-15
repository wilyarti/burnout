// BURNOUT: Refresh — DRAM refresh control-loop mining game (Issues #30, #33, #36).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { loadCore } from './core.js?v=20261215.9';
import { drawRobot } from './world.js?v=20261215.9';

const STORAGE_KEY = 'burnout_refresh_v1';
const OPS = [
  'li', 'addi', 'add', 'sub', 'lw', 'sw', 'beq', 'bne', 'blt', 'bge', 'jal', 'j',
  'andi', 'slli', 'srli', 'or', 'xor', 'jalr',
];
const DIRS = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
const MMIO_SLOTS = { 0: 'MOVE', 4: 'MINE', 8: 'SENSE', 12: 'TICKS', 16: 'POSX', 20: 'ROWMASK' };
const REGS = [
  { id: 0, name: 'x0' }, { id: 5, name: 't0' }, { id: 6, name: 't1' },
  { id: 7, name: 't2' }, { id: 28, name: 't3' }, { id: 3, name: 'gp' },
  { id: 10, name: 'a0' }, { id: 1, name: 'ra' },
];
const REG_NAME = Object.fromEntries(REGS.map((r) => [r.id, r.name]));

const TIERS = [
  { name: '1 · MINE only',          goal: 'Press MINE to light the 1×1 bit. Watch it fade, then unlock MOVE!', hint: 'Just sw x0, MINE(gp). Re-run to bank ⚡ power for Tier 2.' },
  { name: '2 · MOVE + li dirs',     goal: 'Light all 4 bits on a 4×1 strip. Notice how repetitive straight-line code feels!', hint: 'li t0, EAST then repeat sw x0, MINE(gp) and sw t0, MOVE(gp).' },
  { name: '3 · Forever loop (j)',   goal: 'Keep all 4 bits alive with one j -8 jump — no counter needed yet!', hint: 'li t0, EAST · MINE · MOVE t0 · j -8.' },
  { name: '4 · Grid 4×4',           goal: 'Light 2 rows (8 bits) on the 4×4 grid — feel why you want a counter!', hint: 'Mine row 0 with EAST, step SOUTH (li t1, SOUTH; sw t1, MOVE), then mine row 1.' },
  { name: '5 · Counted loop',       goal: 'Sustain all 16 bits on the 4×4 torus using addi + bne!', hint: 'Inner loop: li t2, 4; MINE; MOVE t0; addi t2,-1; bne -12; then MOVE t1; j -24.' },
  { name: '6 · SENSE + if',         goal: '2 bits are already lit! Read SENSE(gp) to skip them and save power.', hint: 'lw t1, SENSE(gp); bne t1, x0, 8 skips sw x0, MINE(gp).' },
  { name: '7 · ROWMASK + bitwise',  goal: 'Read the whole row as an 8-bit mask with ROWMASK(gp), andi 1, and srli 1!', hint: 'lw t1, ROWMASK(gp), then loop: andi t3,t1,1; bne t3,x0,8; MINE; srli t1,t1,1; MOVE.' },
  { name: '8 · 8×8 Torus refresh',  goal: 'Run a full 8×8 nested torus refresh controller (64 leaking DRAM bits)!', hint: 'Same nested loop with li t2, 8 — wraps mod 8 automatically!' },
  { name: '9 · TICKS + bge',        goal: 'Re-mine only bits with < 20 ticks left using lw TICKS(gp) and bge!', hint: 'li t3, 20; lw t1, TICKS(gp); bge t1, t3, 8 skips healthy bits.' },
  { name: '10 · Functions (jal/ret)', goal: 'Call do_row with jal ra, 12 and return with ret (jalr x0, 0(ra))!', hint: 'Main calls jal ra, 12, moves SOUTH, j -8. do_row loops 4× and ends with ret.' },
];

const PRESETS = [
  { label: 'sw MINE',     op: 5,  rd: 0, rs1: 3, rs2: 0, imm: 4 },
  { label: 'sw MOVE t0',  op: 5,  rd: 0, rs1: 3, rs2: 5, imm: 0 },
  { label: 'sw MOVE t1',  op: 5,  rd: 0, rs1: 3, rs2: 6, imm: 0 },
  { label: 'li EAST',     op: 0,  rd: 5, rs1: 0, rs2: 0, imm: 1 },
  { label: 'li SOUTH',    op: 0,  rd: 6, rs1: 0, rs2: 0, imm: 2 },
  { label: 'j -8',        op: 11, rd: 0, rs1: 0, rs2: 0, imm: -8 },
  { label: 't2 -= 1',     op: 1,  rd: 7, rs1: 7, rs2: 0, imm: -1 },
  { label: 'bne -12',     op: 7,  rd: 0, rs1: 7, rs2: 0, imm: -12 },
  { label: 'lw SENSE',    op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 8 },
  { label: 'lw ROWMASK',  op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 20 },
  { label: 'andi t3,t1,1',op: 12, rd: 28,rs1: 6, rs2: 0, imm: 1 },
  { label: 'srli t1,t1,1',op: 14, rd: 6, rs1: 6, rs2: 0, imm: 1 },
  { label: 'lw TICKS',    op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 12 },
  { label: 'bge t1,t3,8', op: 9,  rd: 0, rs1: 6, rs2: 28,imm: 8 },
  { label: 'jal ra, 12',  op: 10, rd: 1, rs1: 0, rs2: 0, imm: 12 },
  { label: 'ret (jalr)',  op: 17, rd: 0, rs1: 1, rs2: 0, imm: 0 },
];

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

let core = null;
let ex = null;
let mode = 'watch';
let running = false;
let fast = false;
let rafId = 0;
let lastStepAt = 0;
let showDetails = false;
let hintOpen = false;
let fsTried = false;
let wrapAnim = null;

let editIdx = -1;
let draft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };

function saveProgress() {
  try {
    const words = [];
    for (let i = 0; i < 8; i++) words.push(ex.rf_save_word(i) >>> 0);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
  } catch {}
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || arr.length < 8) return;
    for (let i = 0; i < 8; i++) ex.rf_load_stage(i, arr[i] >>> 0);
    ex.rf_load_commit();
  } catch {}
}

function tryFullscreenOnce() {
  if (fsTried) return;
  fsTried = true;
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen().catch(() => {});
}

function toggleFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement) {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
  } else if (el.requestFullscreen) {
    el.requestFullscreen().catch(() => {});
  }
}

function stopRun() {
  running = false;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  $('rf-run').textContent = '▶ Run';
}

function startRun() {
  if (ex.rf_prog_len() === 0) {
    showBanner('Tap "+ Op" to add instructions, or tap Watch / Copy.', false);
    return;
  }
  if (ex.rf_status() !== 0) ex.rf_reset();
  running = true;
  lastStepAt = 0;
  $('rf-run').textContent = '⏸ Pause';
  rafId = requestAnimationFrame(runLoop);
}

function runLoop(ts) {
  if (!running) { rafId = 0; return; }
  const spd = 1 + ex.rf_upg_level(0) * 0.45;
  const lv = ex.rf_level();
  const baseMs = (lv >= 7 ? (mode === 'watch' ? 95 : 65) : (mode === 'watch' ? 380 : 210)) / spd;
  const interval = fast ? Math.max(14, Math.floor(baseMs / 4)) : baseMs;
  if (!lastStepAt || ts - lastStepAt >= interval) {
    lastStepAt = ts;
    const ticksPerFrame = (fast && lv >= 7) ? 2 : 1;
    let st = 0;
    for (let k = 0; k < ticksPerFrame; k++) {
      st = ex.rf_step();
      const wdir = ex.rf_last_wrap();
      if (wdir) wrapAnim = { dir: wdir, startTs: ts };
      if (st !== 0) break;
    }
    renderAll(ts);
    if (st !== 0) {
      stopRun();
      saveProgress();
      handleStopStatus(st);
      return;
    }
  } else if (wrapAnim) {
    renderCanvas(ts);
  }
  rafId = requestAnimationFrame(runLoop);
}

function handleStopStatus(st) {
  const lv = ex.rf_level();
  const nextCost = ex.rf_next_cost();
  const canUnlock = nextCost > 0 && ex.rf_bank_power() >= nextCost;
  if (st === 1) {
    if (mode === 'watch') {
      showBanner('Watch done! Tap "Copy" to build with guided slots, or "Do" to write it yourself.', true);
      return;
    }
    const len = ex.rf_prog_len(), par = ex.rf_par();
    const stars = len <= par ? '★★★' : len <= par + 2 ? '★★☆' : '★☆☆';
    const extra = canUnlock ? ` Tap ⚡${ex.rf_bank_power()} above to unlock the next tier!` : '';
    showBanner(`${stars} Tier ${lv + 1} cleared! (${len}/${par} par).${extra}`, true);
    renderLevels();
  } else if (st === 3) {
    showBanner('Power reached 0 — paused (no fail!). Mining still banks ⚡ power; try tightening the loop.', false);
  } else if (st === 2) {
    showBanner('Program reached the end. Tap Run again to bank more ⚡ power, or add a loop!', false);
  }
}

function showBanner(msg, isWin) {
  const b = $('rf-banner');
  b.textContent = msg;
  b.className = 'rf-banner' + (isWin ? ' is-win' : '');
  b.hidden = !msg;
}

function enterTier(idx) {
  stopRun();
  hintOpen = false;
  wrapAnim = null;
  mode = 'watch';
  syncModePills();
  ex.rf_load_sol(idx);
  showBanner('Watching ' + TIERS[idx].name + ' — tap Copy or Do anytime.', false);
  renderAll();
  startRun();
}

function renderLevels() {
  const wrap = $('rf-levels');
  wrap.replaceChildren();
  const cur = ex.rf_level();
  const maxU = ex.rf_unlocked_tier();
  const cleared = ex.rf_cleared_mask();
  for (let i = 0; i <= maxU; i++) {
    const done = ((cleared >> i) & 1) !== 0;
    const btn = h('button', 'rf-lvl-btn' + (i === cur ? ' is-on' : '') + (done ? ' is-done' : ''), String(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-label', TIERS[i].name);
    btn.addEventListener('click', () => {
      tryFullscreenOnce();
      enterTier(i);
    });
    wrap.append(btn);
  }
  if (maxU + 1 < TIERS.length) {
    const lock = h('button', 'rf-lvl-btn is-lock', '🔒' + (maxU + 2));
    lock.type = 'button';
    lock.setAttribute('aria-label', 'Unlock next tier');
    lock.addEventListener('click', () => { tryFullscreenOnce(); openTree(); });
    wrap.append(lock);
  }
  $('rf-upg-btn').textContent = '⚡' + ex.rf_bank_power();
}

function syncModePills() {
  for (const btn of $('rf-modes').querySelectorAll('button')) {
    btn.classList.toggle('is-on', btn.dataset.mode === mode);
  }
}

/* RING vis_core.c / Bits glowing keycap palette (left-to-right columns 0..7) */
const KEY_RGB = [
  [157, 0, 255],   // ultraviolet
  [17, 227, 255],  // cyan
  [45, 255, 70],   // neon green
  [193, 243, 6],   // acid lime
  [255, 151, 0],   // amber orange
  [255, 51, 34],   // hot coral-red
  [255, 0, 108],   // hot pink
  [255, 0, 204],   // magenta
];
function keyColor(x, w) {
  if (w <= 1) return KEY_RGB[5];
  if (w <= 4) return KEY_RGB[[1, 3, 5, 6][x & 3]];
  return KEY_RGB[x & 7];
}
function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}
function rgbStr(c, a = 1) {
  return a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;
}

/* Draw tick-driven glowing keycaps (Bits/RING optical recipe) using C-computed alpha, radius, and pulse */
function renderCanvas(nowTs = performance.now()) {
  const canvas = $('rf-canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(280, Math.round(rect.width));
  const ch = Math.max(200, Math.round(rect.height));
  if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
  }
  const ctx = canvas.getContext('2d');
  const neon = !!ex.rf_neon_get();
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#05060B';
  ctx.fillRect(0, 0, cw, ch);

  const w = ex.rf_w(), hh = ex.rf_h();
  const gap = w >= 8 ? 4 : 8;
  const pad = 10;
  const cellW = Math.min(72, Math.max(28, Math.floor((cw - pad * 2 - gap * (w - 1)) / w)));
  const cellH = Math.min(72, Math.max(24, Math.floor((ch - pad * 2 - gap * (hh - 1)) / hh)));
  const side = Math.min(cellW, cellH);
  const rad = Math.min(11, Math.max(6, Math.floor(side * 0.22)));
  const gridW = side * w + gap * (w - 1);
  const gridH = side * hh + gap * (hh - 1);
  const startX = Math.floor((cw - gridW) / 2);
  const startY = Math.floor((ch - gridH) / 2);

  /* Pass 1: Outer neon bloom halo from C-computed charge radius & alpha */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const alpha255 = ex.rf_cell_alpha(idx);
      if (!alpha255) continue;
      const rad255 = ex.rf_cell_rad(idx);
      const pulse = ex.rf_cell_pulse(idx);
      const base = keyColor(x, w);
      const col = pulse > 0 ? mixRgb(base, [255, 190, 40], 0.45) : base;
      const cx = startX + x * (side + gap) + side / 2;
      const cy = startY + y * (side + gap) + side / 2;
      const r = side * (0.58 + (rad255 / 255) * (neon ? 1.15 : 0.92));
      const a = (alpha255 / 255) * (neon ? 0.52 : 0.42) + (pulse / 255) * 0.14;
      const grad = ctx.createRadialGradient(cx, cy, side * 0.12, cx, cy, r);
      grad.addColorStop(0, rgbStr(col, Math.min(0.75, a)));
      grad.addColorStop(0.55, rgbStr(col, Math.min(0.45, a * 0.55)));
      grad.addColorStop(1, rgbStr(col, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  /* Pass 2: Rounded glowing keycaps (display only — drone MINE lights them, never toggles) */
  const decay = Math.max(1, ex.rf_decay());
  const DARK_KEY = [13, 16, 27];
  const DARK_BG = [5, 6, 11];
  const WHITE = [255, 255, 255];
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const ttl = ex.rf_cell_ttl(idx);
      const alpha255 = ex.rf_cell_alpha(idx);
      const pulse = ex.rf_cell_pulse(idx);
      const frac = Math.min(1, ttl / decay);
      const cx = startX + x * (side + gap);
      const cy = startY + y * (side + gap);

      if (ttl > 0) {
        const base = keyColor(x, w);
        const col = pulse > 0 ? mixRgb(base, [255, 200, 60], 0.35 + (pulse / 255) * 0.25) : base;
        const lum = Math.max(0.28, alpha255 / 255);
        const coreCol = mixRgb(DARK_KEY, mixRgb(col, WHITE, 0.42), lum);
        const midCol = mixRgb(DARK_KEY, col, lum);
        const edgeCol = mixRgb(DARK_KEY, mixRgb(col, DARK_BG, 0.15), lum);
        const borderCol = mixRgb([34, 41, 64], mixRgb(col, WHITE, 0.55), lum);

        const g = ctx.createRadialGradient(
          cx + side * 0.5, cy + side * 0.46, side * 0.05,
          cx + side * 0.5, cy + side * 0.5, side * 0.72
        );
        g.addColorStop(0, rgbStr(coreCol));
        g.addColorStop(0.62, rgbStr(midCol));
        g.addColorStop(1, rgbStr(edgeCol));

        ctx.save();
        ctx.shadowColor = rgbStr(col, Math.min(0.9, 0.35 + lum * 0.55));
        ctx.shadowBlur = Math.round(side * (0.28 + lum * 0.22));
        ctx.fillStyle = g;
        ctx.strokeStyle = rgbStr(borderCol);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(cx, cy, side, side, rad);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        /* Subtle inner white keycap rim glow */
        ctx.strokeStyle = rgbStr(WHITE, 0.28 * lum);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cx + 1.5, cy + 1.5, side - 3, side - 3, Math.max(3, rad - 1));
        ctx.stroke();

        /* Charge bar tucked cleanly at bottom of keycap */
        const bw = Math.max(2, Math.round((side - 8) * frac));
        ctx.fillStyle = 'rgba(5,6,11,0.42)';
        ctx.fillRect(cx + 4, cy + side - 5, side - 8, 2.5);
        ctx.fillStyle = rgbStr(WHITE, 0.85);
        ctx.fillRect(cx + 4, cy + side - 5, bw, 2.5);

        /* Crisp dark numeral with soft white halo, matching Bits .bsw.on .bv */
        ctx.save();
        ctx.fillStyle = '#05060B';
        ctx.shadowColor = 'rgba(255,255,255,0.85)';
        ctx.shadowBlur = 5;
        ctx.font = `900 ${Math.max(12, Math.floor(side * 0.44))}px ui-monospace, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText('1', cx + side / 2, cy + Math.floor(side * 0.62));
        ctx.restore();
      } else {
        /* Unlit dark keycap matching Bits .bsw */
        ctx.fillStyle = '#0D101B';
        ctx.strokeStyle = '#222940';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(cx, cy, side, side, rad);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#3A435C';
        ctx.font = `900 ${Math.max(12, Math.floor(side * 0.44))}px ui-monospace, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.fillText('0', cx + side / 2, cy + Math.floor(side * 0.62));
      }
    }
  }

  /* Pass 3: Drone sprite + torus wrap slide */
  const dx = ex.rf_drone_x(), dy = ex.rf_drone_y();
  let droneCx = startX + dx * (side + gap) + side / 2;
  let droneCy = startY + dy * (side + gap) + side / 2;
  if (wrapAnim) {
    const t = (nowTs - wrapAnim.startTs) / 140;
    if (t >= 1) {
      wrapAnim = null;
    } else {
      const off = (1 - t) * side * 0.75;
      if (wrapAnim.dir === 2) droneCx -= off;
      else if (wrapAnim.dir === 4) droneCx += off;
      else if (wrapAnim.dir === 3) droneCy -= off;
      else if (wrapAnim.dir === 1) droneCy += off;
    }
  }
  const mood = ex.rf_status() === 1 ? 'happy' : ex.rf_status() === 3 ? 'sad' : 'idle';
  const scale = Math.min(0.55, Math.max(0.3, side / 85));
  drawRobot(ctx, droneCx, droneCy - 2, scale, mood, ex.rf_ticks() * 0.25, neon ? 'neon' : 'soft');
  ctx.restore();
}

function renderHud() {
  const lv = ex.rf_level();
  const alive = ex.rf_alive(), gCells = ex.rf_goal_cells();
  $('rf-power').textContent = String(ex.rf_power());
  const net = ex.rf_net_last();
  const netEl = $('rf-net');
  netEl.textContent = ex.rf_ticks() ? (net >= 0 ? `+${net}/t` : `${net}/t`) : '';
  netEl.className = 'mono ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : '');
  $('rf-alive').textContent = `${alive}/${gCells}`;
  const gt = ex.rf_goal_ticks();
  $('rf-tick').textContent = gt ? `${ex.rf_sustain()}/${gt}` : String(ex.rf_ticks());
  $('rf-par').textContent = `${ex.rf_prog_len()}/${ex.rf_line_cap()}`;

  const pcIdx = ex.rf_pc() >> 2;
  const n = ex.rf_prog_len();
  $('rf-caption').textContent = (n > 0 && pcIdx < n)
    ? core.s('rf_fmt_caption', pcIdx)
    : TIERS[lv].name + ' — ' + TIERS[lv].goal;

  if (showDetails) {
    $('rf-regs').textContent = [5, 6, 7, 28, 10, 1]
      .map((r) => `${REG_NAME[r]}=${ex.rf_reg(r)}`)
      .join('  ');
  }
}

function renderProgram() {
  const list = $('rf-prog');
  list.replaceChildren();
  const n = ex.rf_prog_len();
  const pcIdx = ex.rf_pc() >> 2;
  const lv = ex.rf_level();

  if (n === 0 && mode !== 'copy') {
    list.append(h('li', 'rf-empty', 'Tap "+ Op" to add an unlocked instruction, or tap Watch / Copy.'));
    return;
  }

  for (let i = 0; i < n; i++) {
    const li = h('li', 'rf-row' + (i === pcIdx ? ' is-pc' : ''));
    const pc = h('span', 'rf-pc-num mono', String(i * 4).padStart(2, '0'));
    const asm = h('span', 'rf-asm mono', core.s('rf_fmt_instr', i, showDetails ? 1 : 0));
    li.append(pc, asm);
    if (showDetails) {
      const hex = '0x' + (ex.rf_word(i) >>> 0).toString(16).padStart(8, '0');
      li.append(h('span', 'rf-hex mono', hex));
    }
    li.addEventListener('click', () => {
      tryFullscreenOnce();
      stopRun();
      if (mode === 'watch') { mode = 'do'; syncModePills(); }
      openSheet(i);
    });
    list.append(li);
  }

  if (mode === 'copy') {
    const solN = ex.rf_sol_count(lv);
    for (let i = n; i < solN; i++) {
      const li = h('li', 'rf-row is-ghost');
      li.append(
        h('span', 'rf-pc-num mono', '+'),
        h('span', 'rf-asm mono', core.s('rf_fmt_sol', lv, i))
      );
      li.addEventListener('click', () => {
        tryFullscreenOnce();
        stopRun();
        copySolStep(lv, i);
      });
      list.append(li);
    }
  }
}

function copySolStep(lv, idx) {
  const n = ex.rf_prog_len();
  const saved = [];
  for (let i = 0; i < n; i++) {
    saved.push([ex.rf_instr_op(i), ex.rf_instr_rd(i), ex.rf_instr_rs1(i), ex.rf_instr_rs2(i), ex.rf_instr_imm(i)]);
  }
  ex.rf_load_sol(lv);
  const target = [ex.rf_instr_op(idx), ex.rf_instr_rd(idx), ex.rf_instr_rs1(idx), ex.rf_instr_rs2(idx), ex.rf_instr_imm(idx)];
  ex.rf_clear();
  for (const ins of saved) ex.rf_insert(ex.rf_prog_len(), ...ins);
  ex.rf_insert(ex.rf_prog_len(), ...target);
  ex.rf_reset();
  renderAll();
}

function renderAll(nowTs) {
  renderLevels();
  renderHud();
  renderCanvas(nowTs);
  renderProgram();
}

/* --- Unlock Tree & Side Upgrades Sheet --- */
function openTree() {
  stopRun();
  renderTree();
  $('rf-tree').hidden = false;
}
function closeTree() { $('rf-tree').hidden = true; }

function renderTree() {
  const bank = ex.rf_bank_power();
  const maxU = ex.rf_unlocked_tier();
  $('rf-tree-title').textContent = `Unlock Tree · ⚡${bank} banked`;

  const nextBox = $('rf-tree-next');
  nextBox.replaceChildren();
  if (maxU + 1 < TIERS.length) {
    const cost = ex.rf_next_cost();
    nextBox.append(h('strong', null, 'Next: ' + TIERS[maxU + 1].name));
    nextBox.append(h('div', null, TIERS[maxU + 1].goal));
    const btn = h('button', 'rf-btn rf-primary', `Unlock for ⚡${cost}`);
    btn.type = 'button';
    btn.disabled = bank < cost;
    btn.addEventListener('click', () => {
      if (ex.rf_unlock_next()) {
        saveProgress();
        closeTree();
        enterTier(ex.rf_unlocked_tier());
      }
    });
    nextBox.append(btn);
  } else {
    nextBox.append(h('strong', null, 'All 10 RV32I tiers unlocked!'));
  }

  const upgs = $('rf-tree-upgs');
  upgs.replaceChildren();
  const names = ['Tick Speed', 'Fade Time', 'Line Cap'];
  for (let k = 0; k < 3; k++) {
    const lv = ex.rf_upg_level(k), cost = ex.rf_upg_cost(k);
    const card = h('div', 'rf-upg-card');
    card.append(h('strong', null, names[k]), h('span', 'mono', `Lv ${lv}/3`));
    const btn = h('button', 'rf-btn rf-pill', cost ? `⚡${cost}` : 'Max');
    btn.type = 'button';
    btn.disabled = !cost || bank < cost;
    btn.addEventListener('click', () => {
      if (ex.rf_buy_upg(k)) {
        saveProgress();
        renderTree();
        renderAll();
      }
    });
    card.append(btn);
    upgs.append(card);
  }

  const neon = !!ex.rf_neon_get();
  $('rf-neon-btn').textContent = neon ? 'Bloom: Neon (vis_core)' : 'Bloom: Soft pastel';
}

/* --- Tap-only instruction editor (unlock-gated) --- */
function opFields(op) {
  if (op === 0) return ['rd', 'imm'];
  if (op === 1 || op === 12 || op === 13 || op === 14) return ['rd', 'rs1', 'imm'];
  if (op === 2 || op === 3 || op === 15 || op === 16) return ['rd', 'rs1', 'rs2'];
  if (op === 4 || op === 17) return ['rd', 'rs1', 'imm'];
  if (op === 5) return ['rs2', 'rs1', 'imm'];
  if (op >= 6 && op <= 9) return ['rs1', 'rs2', 'imm'];
  if (op === 10) return ['rd', 'imm'];
  return ['imm'];
}

function cycleReg(cur, delta) {
  const idx = Math.max(0, REGS.findIndex((r) => r.id === cur));
  return REGS[(idx + delta + REGS.length) % REGS.length].id;
}

function slotLabel(off, isStore) {
  if (off === 12 && isStore) return 'TURN';
  return MMIO_SLOTS[off] || String(off);
}

function fmtDraft() {
  const rn = (r) => REG_NAME[r] || ('x' + r);
  const d = draft;
  if (d.op === 0) {
    const val = ((d.rd === 5 || d.rd === 6) && d.imm >= 0 && d.imm <= 3) ? DIRS[d.imm] : String(d.imm);
    return `li ${rn(d.rd)}, ${val}  # addi ${rn(d.rd)}, x0, ${d.imm}`;
  }
  if (d.op === 4) return `lw ${rn(d.rd)}, ${d.rs1 === 3 ? slotLabel(d.imm, false) : d.imm}(${rn(d.rs1)})`;
  if (d.op === 5) return `sw ${rn(d.rs2)}, ${d.rs1 === 3 ? slotLabel(d.imm, true) : d.imm}(${rn(d.rs1)})`;
  if (d.op === 11) return `j ${d.imm}  # jal x0, ${d.imm}`;
  if (d.op === 17 && d.rd === 0 && d.rs1 === 1 && d.imm === 0) return 'ret  # jalr x0, 0(ra)';
  if (d.op === 17) return `jalr ${rn(d.rd)}, ${d.imm}(${rn(d.rs1)})`;
  if (d.op === 10) return `jal ${rn(d.rd)}, ${d.imm}`;
  if (d.op >= 6 && d.op <= 9) return `${OPS[d.op]} ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
  if (d.op === 2 || d.op === 3 || d.op === 15 || d.op === 16) return `${OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
  return `${OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, ${d.imm}`;
}

function renderSheet() {
  $('rf-sheet-title').textContent = editIdx < 0 ? 'Add instruction' : `Edit line ${editIdx * 4}`;
  $('rf-sheet-save').textContent = editIdx < 0 ? 'Insert' : 'Save';
  $('rf-sheet-del').hidden = editIdx < 0;

  const pWrap = $('rf-presets');
  pWrap.replaceChildren();
  for (const p of PRESETS) {
    if (!ex.rf_op_unlocked(p.op, p.rs1, p.imm)) continue;
    const b = h('button', 'rf-chip is-preset mono', p.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      draft = { op: p.op, rd: p.rd, rs1: p.rs1, rs2: p.rs2, imm: p.imm };
      renderSheet();
    });
    pWrap.append(b);
  }

  const oWrap = $('rf-ops');
  oWrap.replaceChildren();
  OPS.forEach((name, idx) => {
    const testImm = idx === 5 ? 4 : (idx === 4 ? 8 : 0);
    const testRs1 = (idx === 4 || idx === 5) ? 3 : 0;
    if (!ex.rf_op_unlocked(idx, testRs1, testImm)) return;
    const b = h('button', 'rf-chip mono' + (draft.op === idx ? ' is-on' : ''), name);
    b.type = 'button';
    b.addEventListener('click', () => {
      draft.op = idx;
      if (idx === 4 || idx === 5) draft.rs1 = 3;
      if (idx === 5 && !ex.rf_op_unlocked(5, 3, draft.imm)) draft.imm = 4;
      renderSheet();
    });
    oWrap.append(b);
  });

  const fWrap = $('rf-fields');
  fWrap.replaceChildren();
  for (const key of opFields(draft.op)) {
    const row = h('div', 'rf-field');
    const lbl = key === 'imm' ? ((draft.op >= 6 && draft.op <= 11) ? 'offset' : (draft.op === 4 || draft.op === 5 ? 'slot' : 'val')) : key;
    row.append(h('span', 'rf-field-label mono', lbl));
    const st = h('div', 'rf-stepper');
    if (key === 'imm') {
      const step = (draft.op >= 4 && draft.op <= 11) ? 4 : 1;
      for (const delta of [-step * 4, -step, step, step * 4]) {
        const b = h('button', 'rf-btn rf-pill mono', delta > 0 ? `+${delta}` : String(delta));
        b.type = 'button';
        b.addEventListener('click', () => {
          draft.imm = Math.max(-256, Math.min(256, draft.imm + delta));
          renderSheet();
        });
        st.append(b);
      }
      let displayVal = String(draft.imm);
      if ((draft.op === 4 || draft.op === 5) && draft.rs1 === 3) displayVal = slotLabel(draft.imm, draft.op === 5);
      else if (draft.op === 0 && (draft.rd === 5 || draft.rd === 6) && draft.imm >= 0 && draft.imm <= 3) displayVal = DIRS[draft.imm];
      st.insertBefore(h('strong', 'mono', displayVal), st.children[2]);
    } else {
      const prev = h('button', 'rf-btn rf-pill', '◀');
      prev.type = 'button';
      prev.addEventListener('click', () => { draft[key] = cycleReg(draft[key], -1); renderSheet(); });
      const val = h('strong', 'mono', REG_NAME[draft[key]] || ('x' + draft[key]));
      const next = h('button', 'rf-btn rf-pill', '▶');
      next.type = 'button';
      next.addEventListener('click', () => { draft[key] = cycleReg(draft[key], 1); renderSheet(); });
      st.append(prev, val, next);
    }
    row.append(st);
    fWrap.append(row);
  }
  const ok = !!ex.rf_op_unlocked(draft.op, draft.rs1, draft.imm);
  $('rf-preview').textContent = ok ? fmtDraft() : fmtDraft() + ' (locked)';
  $('rf-sheet-save').disabled = !ok;
}

function openSheet(idx) {
  editIdx = idx;
  if (idx >= 0) {
    draft = {
      op: ex.rf_instr_op(idx),
      rd: ex.rf_instr_rd(idx),
      rs1: ex.rf_instr_rs1(idx),
      rs2: ex.rf_instr_rs2(idx),
      imm: ex.rf_instr_imm(idx),
    };
  } else {
    draft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };
  }
  renderSheet();
  $('rf-sheet').hidden = false;
}

function closeSheet() { $('rf-sheet').hidden = true; }

async function boot() {
  core = await loadCore('./refresh.wasm?v=20261215.9');
  ex = core.ex;
  ex.rf_init_fresh();
  loadProgress();

  $('rf-fs-btn').addEventListener('click', toggleFullscreen);
  $('rf-upg-btn').addEventListener('click', () => { tryFullscreenOnce(); openTree(); });
  $('rf-tree-close').addEventListener('click', closeTree);
  $('rf-tree').addEventListener('click', (e) => { if (e.target === $('rf-tree')) closeTree(); });
  $('rf-neon-btn').addEventListener('click', () => {
    ex.rf_neon_set(ex.rf_neon_get() ? 0 : 1);
    saveProgress();
    renderTree();
    renderCanvas();
  });

  $('rf-details-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    showDetails = !showDetails;
    $('rf-details-btn').setAttribute('aria-pressed', String(showDetails));
    $('rf-details').hidden = !showDetails;
    renderAll();
  });

  for (const btn of $('rf-modes').querySelectorAll('button')) {
    btn.addEventListener('click', () => {
      tryFullscreenOnce();
      stopRun();
      mode = btn.dataset.mode;
      syncModePills();
      if (mode === 'watch') {
        ex.rf_load_sol(ex.rf_level());
        showBanner('Watching reference solution — tap Pause anytime, or switch to Copy / Do.', false);
        renderAll();
        startRun();
      } else if (mode === 'copy') {
        ex.rf_clear();
        showBanner('Copy mode: tap each dashed line below to insert it, then tap Run.', false);
        renderAll();
      } else {
        ex.rf_clear();
        showBanner('Do mode: build your loop with "+ Op" (only unlocked ops shown), then tap Run!', false);
        renderAll();
      }
    });
  }

  $('rf-hint-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    hintOpen = !hintOpen;
    showBanner(hintOpen ? 'Hint: ' + TIERS[ex.rf_level()].hint : '', false);
  });

  $('rf-add-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    if (mode === 'watch') { mode = 'do'; syncModePills(); }
    if (ex.rf_prog_len() >= ex.rf_line_cap()) {
      showBanner('Line cap reached (' + ex.rf_line_cap() + '). Upgrade Line Cap in ⚡ or use a loop!', false);
      return;
    }
    openSheet(-1);
  });

  $('rf-run').addEventListener('click', () => {
    tryFullscreenOnce();
    if (running) stopRun(); else startRun();
  });

  $('rf-step').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    if (ex.rf_prog_len() === 0) { showBanner('Add an instruction (+ Op) first.', false); return; }
    if (ex.rf_status() !== 0) ex.rf_reset();
    const st = ex.rf_step();
    const wdir = ex.rf_last_wrap();
    if (wdir) wrapAnim = { dir: wdir, startTs: performance.now() };
    saveProgress();
    renderAll();
    if (st !== 0) handleStopStatus(st);
  });

  $('rf-fast').addEventListener('click', () => {
    tryFullscreenOnce();
    fast = !fast;
    $('rf-fast').setAttribute('aria-pressed', String(fast));
  });

  $('rf-reset').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    ex.rf_reset();
    showBanner('', false);
    renderAll();
  });

  $('rf-clear').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    if (mode === 'watch') { mode = 'do'; syncModePills(); }
    ex.rf_clear();
    showBanner('', false);
    renderAll();
  });

  $('rf-sheet-close').addEventListener('click', closeSheet);
  $('rf-sheet').addEventListener('click', (e) => { if (e.target === $('rf-sheet')) closeSheet(); });
  $('rf-sheet-del').addEventListener('click', () => {
    if (editIdx >= 0) { ex.rf_delete(editIdx); ex.rf_reset(); }
    closeSheet();
    renderAll();
  });
  $('rf-sheet-save').addEventListener('click', () => {
    const { op, rd, rs1, rs2, imm } = draft;
    const ok = editIdx < 0
      ? ex.rf_insert(ex.rf_prog_len(), op, rd, rs1, rs2, imm)
      : ex.rf_set(editIdx, op, rd, rs1, rs2, imm);
    if (!ok) { showBanner('Locked op or line cap reached!', false); return; }
    ex.rf_reset();
    closeSheet();
    renderAll();
  });

  window.addEventListener('resize', () => renderCanvas());
  enterTier(ex.rf_unlocked_tier());
}

boot().catch((err) => {
  showBanner('Failed to load Refresh core: ' + err.message, false);
});
