// BURNOUT: Refresh — Persistent DRAM refresh mining game (Issues #30, #33, #36, #45).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { loadCore } from './core.js?v=20261215.17';
import { drawRobot } from './world.js?v=20261215.17';
import { createLockin, LATCH_DETAIL } from './lockin.js?v=20261215.17';

const STORAGE_KEY = 'burnout_refresh_v2';
const OPS = [
  'li', 'addi', 'add', 'sub', 'lw', 'sw', 'beq', 'bne', 'blt', 'bge', 'jal', 'j',
  'andi', 'slli', 'srli', 'or', 'xor', 'jalr',
];
const DIRS = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
const MMIO_SLOTS = {
  0: 'MOVE', 4: 'MINE', 8: 'SENSE', 12: 'TICKS',
  16: 'POSX', 20: 'ROWMASK', 24: 'ORE', 28: 'VAL', 32: 'GPIO',
};
const REGS = [
  { id: 0, name: 'x0' }, { id: 5, name: 't0' }, { id: 6, name: 't1' },
  { id: 7, name: 't2' }, { id: 28, name: 't3' }, { id: 3, name: 'gp' },
  { id: 10, name: 'a0' }, { id: 1, name: 'ra' },
];
const REG_NAME = Object.fromEntries(REGS.map((r) => [r.id, r.name]));

const FIELD_NAMES = ['1×1', '2×1', '4×1', '4×4', '8×8'];

/* 7 Ore types: colour-blind-safe hues + non-numeric glyphs (never 0/1) */
const ORES = [
  { name: 'Plain',    glyph: '',  rgb: [17, 227, 255],  rate: '+1/t', desc: 'Mine once, fades steadily.' },
  { name: 'Tough',    glyph: '◆', rgb: [255, 151, 0],   rate: '+2/t', desc: 'Needs 2 MINEs in a row to light.' },
  { name: 'Unstable', glyph: '⚡', rgb: [255, 0, 108],   rate: '+3/t', desc: 'Fades 3× faster — check TICKS.' },
  { name: 'Linked',   glyph: '∞', rgb: [45, 255, 70],   rate: '+3/t', desc: 'Pays only when left & right neighbours are lit.' },
  { name: 'Parity',   glyph: '⇄', rgb: [168, 85, 247],  rate: '+2/t', desc: 'MINE toggles on/off — test SENSE first.' },
  { name: 'Rich',     glyph: '★', rgb: [250, 204, 21],  rate: '+2/t', desc: 'Instant popcount(VAL) bonus on light.' },
  { name: 'Dud',      glyph: '✕', rgb: [239, 68, 68],   rate: '-4⚡', desc: 'Costs -4 power if mined — skip with SENSE/ORE.' },
];

const TIER_UNLOCKS = [
  { name: 'MINE',             desc: 'Light the cell under the drone.' },
  { name: 'MOVE + li dirs',   desc: 'Load NORTH/EAST/SOUTH/WEST and step across cells.' },
  { name: 'j (loop)',         desc: 'Jump backwards so your drone runs forever.' },
  { name: '2D steering',      desc: 'Combine EAST and SOUTH moves for multi-row sweeps.' },
  { name: 'addi + bne',       desc: 'Counted loops for rows and Tough ore double-strikes.' },
  { name: 'SENSE + ORE + beq',desc: 'Inspect lit state or ore type and skip Duds or Parity.' },
  { name: 'ROWMASK + bitwise',desc: 'Read row bitmask (ROWMASK), VAL, andi, srli, xor.' },
  { name: 'Nested loops',     desc: 'Full 8×8 torus sweeps with inner + outer counters.' },
  { name: 'TICKS + blt/bge',  desc: 'Check remaining ticks to prioritize Unstable ore.' },
  { name: 'jal / ret',        desc: 'Reusable subroutines with jal ra and ret (jalr).' },
];

/* Isolated 1-2 cell single-instruction demos — NEVER shows quest/field solutions */
const OP_DEMOS = [
  { title: 'sw x0, MINE(gp)', note: 'Stores to MINE(gp) to charge the single cell under the drone.', code: 'sw x0, MINE(gp)', frames: [{ d: 0, lit: [0], msg: 'Before: cell is dark' }, { d: 0, lit: [1], msg: 'After MINE: cell glows!' }] },
  { title: 'li t0, EAST + sw MOVE', note: 'Loads a direction into t0, then writes t0 to MOVE(gp) to step 1 square.', code: 'li t0, EAST\nsw t0, MOVE(gp)', frames: [{ d: 0, lit: [0, 0], msg: 't0 = EAST (1)' }, { d: 1, lit: [0, 0], msg: 'MOVE steps drone right (wraps at edge)' }] },
  { title: 'j -4 (jump back)', note: 'Jumps PC backwards by N bytes (each line = 4 bytes) to repeat.', code: 'sw x0, MINE(gp)\nj -4', frames: [{ d: 0, lit: [1], msg: 'Line 00 runs: MINE' }, { d: 0, lit: [1], msg: 'Line 04 jumps PC back to 00!' }] },
  { title: 'Two directions', note: 'Hold EAST in t0 and SOUTH in t1 to steer in 2D.', code: 'li t0, EAST\nli t1, SOUTH', frames: [{ d: 0, lit: [0, 0], msg: 't0 = EAST, t1 = SOUTH' }, { d: 1, lit: [0, 0], msg: 'Write t0 or t1 to MOVE(gp)' }] },
  { title: 'addi + bne (counter)', note: 'Subtract 1 from a counter each pass and branch back until it hits 0.', code: 'addi t2, t2, -1\nbne t2, x0, -4', frames: [{ d: 0, lit: [1], msg: 't2 = 2 -> addi makes t2 = 1 (not 0 -> branch!)' }, { d: 0, lit: [1], msg: 't2 = 1 -> addi makes t2 = 0 (fall through)' }] },
  { title: 'lw SENSE / ORE + beq', note: 'Read SENSE(gp) (1=lit, 0=dark, -1=Dud) or ORE(gp) (0..6), then branch.', code: 'lw t1, SENSE(gp)\nbne t1, x0, 8', frames: [{ d: 0, lit: [1], msg: 'Cell is lit -> SENSE returns 1' }, { d: 0, lit: [1], msg: 'bne skips the next line (+8 bytes)!' }] },
  { title: 'ROWMASK + andi / srli', note: 'ROWMASK(gp) returns the whole row as bits; andi 1 tests bit 0, srli 1 shifts right.', code: 'lw t1, ROWMASK(gp)\nandi t3, t1, 1', frames: [{ d: 0, lit: [1, 0], msg: 'Row bits = 0b01 -> t1 = 1' }, { d: 0, lit: [1, 0], msg: 'andi t3, t1, 1 extracts bit 0 (= 1)' }] },
  { title: 'Outer + inner counters', note: 'Use t2 for columns and move SOUTH when t2 reaches 0.', code: 'li t2, 4\naddi t2, t2, -1', frames: [{ d: 0, lit: [1, 1], msg: 'Inner loop counts columns in t2' }, { d: 1, lit: [1, 1], msg: 'When t2 == 0, step SOUTH and reset t2' }] },
  { title: 'lw TICKS + blt/bge', note: 'TICKS(gp) returns remaining charge ticks; branch with blt or bge.', code: 'lw t1, TICKS(gp)\nbge t1, t3, 8', frames: [{ d: 0, lit: [1], msg: 'TICKS = 25, threshold t3 = 15' }, { d: 0, lit: [1], msg: '25 >= 15 -> bge skips re-mining!' }] },
  { title: 'jal ra + ret', note: 'jal saves the next PC in ra and jumps to a helper; ret jumps back to ra.', code: 'jal ra, 8\nret  # jalr x0, 0(ra)', frames: [{ d: 0, lit: [1], msg: 'jal jumps to subroutine, saves return PC in ra' }, { d: 0, lit: [1], msg: 'ret returns right after the jal!' }] },
];

/* 10 Persistent-field Quests with 3-step progressive hints (never full program!) */
const QUESTS = [
  {
    name: '1 · First Spark', reward: 15,
    goal: 'Light 1 cell on your field.',
    hints: [
      'Your drone starts on cell 0 — tell it to mine.',
      'Use sw with the MINE(gp) slot.',
      'Example line: sw x0, MINE(gp)',
    ],
  },
  {
    name: '2 · Steady Loop', reward: 30,
    goal: 'Sustain +2.0/t power rate for 20 ticks.',
    hints: [
      'Unlock Field 2×1, MOVE+li, and j in the Shop so your drone patrols continuously.',
      'Loop MINE and MOVE EAST using a backward j jump.',
      'Example jump line: j -8',
    ],
  },
  {
    name: '3 · Four-Bit Strip', reward: 50,
    goal: 'Keep 4 cells alive for 30 ticks.',
    hints: [
      'Expand to a 4×1 field and let your EAST loop wrap around the torus.',
      'Because MOVE wraps mod width, one EAST loop covers all 4 cells.',
      'Example steer line: sw t0, MOVE(gp)',
    ],
  },
  {
    name: '4 · Tough Ore', reward: 60,
    goal: 'Unlock & light a ◆ Tough ore cell (2 MINEs in a row).',
    hints: [
      'Buy ◆ Tough Ore in the Shop; Tough cells need two MINE strikes before leaving.',
      'Use two MINEs or a small counter with addi + bne on Tough cells.',
      'Example counter line: addi t2, t2, -1',
    ],
  },
  {
    name: '5 · Power Surge', reward: 90,
    goal: 'Reach +10.0/t rolling power rate.',
    hints: [
      'Expand to 4×4 or unlock higher-yield ores (Tough +2/t, Unstable +3/t) and Tick Speed.',
      'Sweep rows with a counted loop (addi + bne) and step SOUTH between rows.',
      'Example branch line: bne t2, x0, -12',
    ],
  },
  {
    name: '6 · Unstable Timing', reward: 100,
    goal: 'Keep an ⚡ Unstable ore cell lit for 25 ticks.',
    hints: [
      'Buy ⚡ Unstable Ore; it pays +3/t but fades 3× faster than Plain ore.',
      'Tighten your loop or read TICKS(gp) + blt/bge to refresh low-charge cells first.',
      'Example sensor line: lw t1, TICKS(gp)',
    ],
  },
  {
    name: '7 · Linked Vein', reward: 120,
    goal: 'Harvest ∞ Linked ore (both neighbours lit) 20 times.',
    hints: [
      'Buy ∞ Linked Ore; it pays +3/t only when both left and right cells in its row are glowing.',
      'Keep whole rows lit together, or check neighbours with ROWMASK(gp) + andi.',
      'Example mask line: lw t1, ROWMASK(gp)',
    ],
  },
  {
    name: '8 · Clean Sweep', reward: 140,
    goal: 'Run 40 ticks on a field with ✕ Duds without hitting one.',
    hints: [
      'Buy ✕ Dud Veins; mining a Dud costs -4 power and breaks the streak.',
      'Read SENSE(gp) (-1 on Dud) or ORE(gp) (6 on Dud) and branch past MINE.',
      'Example check line: lw t1, ORE(gp)',
    ],
  },
  {
    name: '9 · 16-Bit Bank', reward: 200,
    goal: 'Keep 16 cells alive for 80 ticks.',
    hints: [
      'On a 4×4 (or 8×8) field, sweep every row cleanly and upgrade Fade Time if cells dim.',
      'Use an inner column counter (t2) + SOUTH step + outer jump.',
      'Example row step: sw t1, MOVE(gp)',
    ],
  },
  {
    name: '10 · Full Array', reward: 400,
    goal: 'Reach +30.0/t rolling power rate.',
    hints: [
      'Expand to 8×8, mix high-yield ores, skip Duds/Parity smartly, and boost Tick Speed.',
      'Use SENSE/ORE checks so you never waste ticks re-mining healthy cells or toggling Parity off.',
      'Example skip line: bne t1, x0, 8',
    ],
  },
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
  { label: 'lw ORE',      op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 24 },
  { label: 'lw ROWMASK',  op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 20 },
  { label: 'lw VAL',      op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 28 },
  { label: 'andi t3,t1,1',op: 12, rd: 28,rs1: 6, rs2: 0, imm: 1 },
  { label: 'srli t1,t1,1',op: 14, rd: 6, rs1: 6, rs2: 0, imm: 1 },
  { label: 'lw TICKS',    op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 12 },
  { label: 'bge t1,t3,8', op: 9,  rd: 0, rs1: 6, rs2: 28,imm: 8 },
  { label: 'jal drill_init', op: 10, rd: 1, rs1: 0, rs2: 0, imm: 256 },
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
let lockin = null;
let running = false;
let fast = false;
let dirty = false;
let rafId = 0;
let lastStepAt = 0;
let lastSaveAt = 0;
let showDetails = false;
let hintLevel = 0;
let fsTried = false;
let wrapAnim = null;
let demoTimer = 0;
let libExpanded = -1;
let i2cMode = 'watch';
let i2cTimer = 0;
const I2C_STEP_NAMES = ['1 START', '2 Bit', '3 Byte', '4 ACK', '5 Drill'];
const I2C_STEP_NOTES = [
  'Pull SDA low (2) while SCL stays high (3 -> 2) to signal START.',
  'Set SDA=1 (1), then pulse SCL low -> high -> low (1 -> 3 -> 1).',
  'Shift 0x54 (Drill 0x2A + W) MSB-first across 8 SCL pulses using srli/andi/slli.',
  'Release SDA, pulse SCL, lw t1, GPIO(gp) reads 0 (ACK), bne retries on NACK.',
  'Full write: START -> 0x54 -> 0x00 -> 0x01 -> STOP -> ret. Saves to Library ROM!',
];

let editIdx = -1;
let draft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };

function activeQuestIdx() {
  const m = ex.rf_quest_mask();
  for (let i = 0; i < QUESTS.length; i++) if (!((m >> i) & 1)) return i;
  return QUESTS.length - 1;
}

function saveProgress() {
  try {
    const wc = ex.rf_save_words_count();
    const words = [];
    for (let i = 0; i < wc; i++) words.push(ex.rf_save_word(i) >>> 0);
    const prog = [];
    const n = ex.rf_prog_len();
    for (let i = 0; i < n; i++) {
      prog.push([ex.rf_instr_op(i), ex.rf_instr_rd(i), ex.rf_instr_rs1(i), ex.rf_instr_rs2(i), ex.rf_instr_imm(i)]);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ words, prog }));
  } catch {}
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    const wc = ex.rf_save_words_count();
    if (obj && Array.isArray(obj.words) && obj.words.length >= wc) {
      for (let i = 0; i < wc; i++) ex.rf_load_stage(i, obj.words[i] >>> 0);
      ex.rf_load_commit();
    }
    if (obj && Array.isArray(obj.prog) && obj.prog.length > 0) {
      ex.rf_clear();
      for (const ins of obj.prog) {
        if (Array.isArray(ins) && ins.length === 5) {
          ex.rf_insert(ex.rf_prog_len(), ins[0], ins[1], ins[2], ins[3], ins[4]);
        }
      }
    }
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

function syncRunButton() {
  const btn = $('rf-run');
  if (dirty) {
    btn.textContent = '⚡ Apply';
    btn.className = 'rf-btn rf-accent';
  } else if (running) {
    btn.textContent = '⏸ Pause';
    btn.className = 'rf-btn rf-primary';
  } else {
    btn.textContent = '▶ Run';
    btn.className = 'rf-btn rf-primary';
  }
}

function stopRun() {
  running = false;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  syncRunButton();
}

function startRun() {
  if (dirty) {
    ex.rf_farm_apply();
    dirty = false;
    saveProgress();
  }
  if (ex.rf_run_len() === 0) {
    showBanner('Tap "+ Op" to add instructions, then tap ⚡ Apply.', false);
    return;
  }
  if (ex.rf_status() !== 0) ex.rf_farm_apply();
  running = true;
  lastStepAt = 0;
  syncRunButton();
  if (!rafId) rafId = requestAnimationFrame(runLoop);
}

function runLoop(ts) {
  if (!running) { rafId = 0; return; }
  const spdLv = ex.rf_upg_level(0);
  const mult = 1 + spdLv * 0.75; /* Visibly speeds up running code */
  const baseMs = 240 / mult;
  const interval = fast ? Math.max(14, Math.floor(baseMs / 4)) : baseMs;
  if (!lastStepAt || ts - lastStepAt >= interval) {
    lastStepAt = ts;
    const ticksPerFrame = (fast && spdLv >= 2) ? 2 : 1;
    let st = 0;
    for (let k = 0; k < ticksPerFrame; k++) {
      st = ex.rf_step();
      const wdir = ex.rf_last_wrap();
      if (wdir) wrapAnim = { dir: wdir, startTs: ts };
      const qDone = ex.rf_last_quest_done();
      if (qDone) {
        const q = QUESTS[qDone - 1];
        hintLevel = 0;
        if (lockin) lockin.trigger(ex.rf_row_mask(ex.rf_drone_y()), ex.rf_run_len(), { squashEl: $('rf-canvas').parentElement, regEl: $('rf-canvas').parentElement, codeEl: $('rf-prog') });
        const detailNote = showDetails ? (' ' + LATCH_DETAIL) : '';
        showBanner(`★ Quest done: ${q.name} (+⚡${q.reward})!${detailNote}`, true);
        saveProgress();
      }
      if (st !== 0) break;
    }
    if (ts - lastSaveAt > 4000) { lastSaveAt = ts; saveProgress(); }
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
  if (st === 3) {
    showBanner('Capacitor empty — paused (no fail, banked ⚡ is safe!). Tap ▶ Run to recharge.', false);
  } else if (st === 2) {
    showBanner('Program reached the end. Add a j loop to keep mining continuously, or tap ▶ Run.', false);
  }
}

function showBanner(msg, isWin) {
  const b = $('rf-banner');
  b.textContent = msg;
  b.className = 'rf-banner' + (isWin ? ' is-win' : '');
  b.hidden = !msg;
}

/* --- Colour-blind-safe glowing keycap canvas (no 0/1 digits inside cells) --- */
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

function renderCanvas(nowTs = performance.now()) {
  const canvas = $('rf-canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(280, Math.round(rect.width));
  const ch = Math.max(180, Math.round(rect.height));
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
  const cellW = Math.min(72, Math.max(24, Math.floor((cw - pad * 2 - gap * (w - 1)) / w)));
  const cellH = Math.min(72, Math.max(22, Math.floor((ch - pad * 2 - gap * (hh - 1)) / hh)));
  const side = Math.min(cellW, cellH);
  const rad = Math.min(11, Math.max(5, Math.floor(side * 0.22)));
  const gridW = side * w + gap * (w - 1);
  const gridH = side * hh + gap * (hh - 1);
  const startX = Math.floor((cw - gridW) / 2);
  const startY = Math.floor((ch - gridH) / 2);

  /* Pass 1: Outer neon bloom halo */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const alpha255 = ex.rf_cell_alpha(idx);
      if (!alpha255) continue;
      const rad255 = ex.rf_cell_rad(idx);
      const pulse = ex.rf_cell_pulse(idx);
      const ore = ORES[ex.rf_cell_ore(idx)] || ORES[0];
      const col = pulse > 0 ? mixRgb(ore.rgb, [255, 220, 80], 0.4) : ore.rgb;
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

  /* Pass 2: Rounded glowing keycaps (ore hue + corner glyph, ZERO 0/1 numbers) */
  const decay = Math.max(1, ex.rf_decay());
  const DARK_KEY = [13, 16, 27];
  const DARK_BG = [5, 6, 11];
  const WHITE = [255, 255, 255];
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const ttl = ex.rf_cell_ttl(idx);
      const oreId = ex.rf_cell_ore(idx);
      const ore = ORES[oreId] || ORES[0];
      const alpha255 = ex.rf_cell_alpha(idx);
      const pulse = ex.rf_cell_pulse(idx);
      const frac = Math.min(1, ttl / decay);
      const cx = startX + x * (side + gap);
      const cy = startY + y * (side + gap);

      if (ttl > 0) {
        const col = pulse > 0 ? mixRgb(ore.rgb, [255, 220, 80], 0.35 + (pulse / 255) * 0.25) : ore.rgb;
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

        ctx.strokeStyle = rgbStr(WHITE, 0.28 * lum);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(cx + 1.5, cy + 1.5, side - 3, side - 3, Math.max(3, rad - 1));
        ctx.stroke();

        const bw = Math.max(2, Math.round((side - 8) * frac));
        ctx.fillStyle = 'rgba(5,6,11,0.42)';
        ctx.fillRect(cx + 4, cy + side - 5, side - 8, 2.5);
        ctx.fillStyle = rgbStr(WHITE, 0.85);
        ctx.fillRect(cx + 4, cy + side - 5, bw, 2.5);
      } else {
        ctx.fillStyle = oreId === 6 ? '#1B0E14' : '#0D101B';
        ctx.strokeStyle = oreId === 0 ? '#222940' : rgbStr(ore.rgb, 0.45);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(cx, cy, side, side, rad);
        ctx.fill();
        ctx.stroke();

        /* Partial Tough hit indicator pip */
        if (oreId === 1 && ex.rf_cell_hits(idx) > 0) {
          ctx.fillStyle = rgbStr(ore.rgb, 0.9);
          ctx.beginPath();
          ctx.arc(cx + side * 0.5, cy + side - 6, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      /* Ore glyph badge (non-numeric, colour-blind-safe) */
      if (ore.glyph) {
        ctx.fillStyle = ttl > 0 ? 'rgba(5,6,11,0.82)' : rgbStr(ore.rgb, 0.85);
        ctx.font = `700 ${Math.max(9, Math.round(side * 0.28))}px -apple-system, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(ore.glyph, cx + side - 4, cy + 3);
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
  const mood = ex.rf_status() === 3 ? 'sad' : 'idle';
  const scale = Math.min(0.55, Math.max(0.28, side / 86));
  drawRobot(ctx, droneCx, droneCy - 2, scale, mood, ex.rf_ticks() * 0.25, neon ? 'neon' : 'soft');
  ctx.restore();
}

function fmtRate(x10) {
  return '+' + (x10 / 10).toFixed(1) + '/t';
}

function getNextUnlockOffers() {
  const bank = ex.rf_bank_power();
  const offers = [];
  const fCost = ex.rf_field_cost();
  if (fCost > 0) {
    const nextF = FIELD_NAMES[ex.rf_field_tier() + 1] || 'Next';
    offers.push({ label: `Field ${nextF}`, cost: fCost, canBuy: bank >= fCost, buy: () => ex.rf_buy_field() });
  }
  const opCost = ex.rf_next_cost();
  if (opCost > 0) {
    const t = TIER_UNLOCKS[ex.rf_unlocked_tier() + 1];
    offers.push({ label: t ? t.name : 'Next Op', cost: opCost, canBuy: bank >= opCost, buy: () => ex.rf_unlock_next() });
  }
  const om = ex.rf_ore_mask();
  for (let o = 1; o < ORES.length; o++) {
    if (!((om >> o) & 1)) {
      const oc = ex.rf_ore_cost(o);
      offers.push({ label: `${ORES[o].glyph} ${ORES[o].name}`, cost: oc, canBuy: bank >= oc, buy: () => ex.rf_buy_ore(o) });
      break;
    }
  }
  const spdCost = ex.rf_upg_cost(0);
  if (spdCost > 0) {
    offers.push({ label: `Speed Lv${ex.rf_upg_level(0) + 1}`, cost: spdCost, canBuy: bank >= spdCost, buy: () => ex.rf_buy_upg(0) });
  }
  offers.sort((a, b) => a.cost - b.cost);
  return offers.slice(0, 3);
}

function renderShopStrip() {
  const wrap = $('rf-shop-strip');
  wrap.replaceChildren();
  const offers = getNextUnlockOffers();
  if (offers.length === 0) {
    const done = h('button', 'rf-shop-chip can-buy', '');
    done.type = 'button';
    done.append(h('span', null, 'All unlocked!'), h('small', null, 'Open Shop'));
    done.addEventListener('click', openTree);
    wrap.append(done);
    return;
  }
  for (const off of offers) {
    const btn = h('button', 'rf-shop-chip' + (off.canBuy ? ' can-buy' : ''));
    btn.type = 'button';
    btn.append(h('span', null, off.label), h('small', 'mono', `⚡${off.cost}`));
    btn.addEventListener('click', () => {
      tryFullscreenOnce();
      if (off.canBuy && off.buy()) {
        saveProgress();
        showBanner(`Unlocked ${off.label}!`, true);
        renderAll();
      } else {
        openTree();
      }
    });
    wrap.append(btn);
  }
}

function renderHud() {
  const bank = ex.rf_bank_power();
  const qIdx = activeQuestIdx();
  const qDoneAll = (ex.rf_quest_mask() === ((1 << QUESTS.length) - 1));
  $('rf-quest-btn').textContent = qDoneAll
    ? '★ All 10 Quests Complete!'
    : `🎯 ${QUESTS[qIdx].name}: ${QUESTS[qIdx].goal} (+⚡${QUESTS[qIdx].reward})`;
  $('rf-upg-btn').textContent = '⚡' + bank;

  $('rf-rate').textContent = fmtRate(ex.rf_rate_x10());
  $('rf-best').textContent = 'Best ' + fmtRate(ex.rf_best_rate_x10());
  $('rf-bank-hud').textContent = '⚡' + bank;
  $('rf-power').textContent = 'Cap ' + ex.rf_power();

  const total = ex.rf_w() * ex.rf_h();
  $('rf-alive').textContent = `${ex.rf_alive()}/${total}`;
  $('rf-field-lbl').textContent = `${ex.rf_w()}×${ex.rf_h()}`;
  $('rf-par').textContent = `${ex.rf_prog_len()}/${ex.rf_line_cap()}`;
  const dEl = $('rf-dirty-lbl');
  dEl.textContent = dirty ? '● Draft' : (running ? 'Live' : 'Paused');
  dEl.className = 'mono ' + (dirty ? 'dirty' : (running ? 'pos' : ''));

  const cell = ex.rf_drone_y() * ex.rf_w() + ex.rf_drone_x();
  const ore = ORES[ex.rf_cell_ore(cell)] || ORES[0];
  $('rf-caption').textContent = `Under drone: ${ore.glyph ? ore.glyph + ' ' : ''}${ore.name} (${ore.rate}) — ${ore.desc}`;

  $('rf-hint-btn').textContent = `Hint ${hintLevel}/3`;
  syncRunButton();

  if (showDetails) {
    const libStat = $('rf-lib-stat');
    if (libStat) {
      libStat.textContent = ex.rf_drill_unlocked()
        ? `I2C Library ROM: drill_init (${ex.rf_lib_len()} lines, separate from main cap) · Drill ${ex.rf_drill_active() ? 'ACTIVE (MINE lights 2 cells!)' : 'ready — call jal ra, drill_init'}`
        : 'I2C Library ROM: locked (solve 🔧 I2C Driver to unlock jal ra, drill_init; simplified I2C, no clock stretching/multi-master).';
    }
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

  if (n === 0) {
    list.append(h('li', 'rf-empty', 'Draft is empty. Tap "+ Op" to build, then tap ⚡ Apply (your field keeps running!).'));
    return;
  }

  for (let i = 0; i < n; i++) {
    const isPc = !dirty && i === pcIdx;
    const isLibCall = ex.rf_instr_op(i) === 10 && ex.rf_instr_rd(i) === 1 && ex.rf_instr_imm(i) === 256;
    const li = h('li', 'rf-row' + (isPc ? ' is-pc' : '') + (isLibCall ? ' is-lib' : ''));
    const pc = h('span', 'rf-pc-num mono', String(i * 4).padStart(2, '0'));
    const asm = h('span', 'rf-asm mono', core.s('rf_fmt_instr', i, showDetails ? 1 : 0));
    li.append(pc, asm);
    if (isLibCall) {
      li.append(h('span', 'rf-hex mono', `ROM ${ex.rf_lib_len()}L`));
    } else if (showDetails) {
      const hex = '0x' + (ex.rf_word(i) >>> 0).toString(16).padStart(8, '0');
      li.append(h('span', 'rf-hex mono', hex));
    }
    li.addEventListener('click', () => {
      tryFullscreenOnce();
      if (isLibCall) {
        libExpanded = (libExpanded === i) ? -1 : i;
        renderProgram();
      } else {
        openSheet(i);
      }
    });
    list.append(li);
    if (isLibCall && libExpanded === i) {
      const exp = h('li', 'rf-lib-expand mono');
      const head = h('div', 'rf-sheet-head');
      head.append(h('strong', null, `drill_init (Library ROM · ${ex.rf_lib_len()} lines)`));
      const ed = h('button', 'rf-btn rf-pill', 'Edit call');
      ed.type = 'button';
      ed.addEventListener('click', (e) => { e.stopPropagation(); openSheet(i); });
      head.append(ed);
      exp.append(head);
      const ln = ex.rf_lib_len();
      for (let k = 0; k < ln; k++) {
        exp.append(h('div', null, `${String(k * 4).padStart(2, '0')}  ${core.s('rf_fmt_lib', k)}`));
      }
      list.append(exp);
    }
  }
}

function renderAll(nowTs) {
  renderHud();
  renderCanvas(nowTs);
  renderShopStrip();
  renderProgram();
}

/* --- Shop & Unlocks Sheet (does NOT stop live mining!) --- */
function openTree() {
  renderTree();
  $('rf-tree').hidden = false;
}
function closeTree() { $('rf-tree').hidden = true; }

function renderTree() {
  const bank = ex.rf_bank_power();
  $('rf-tree-title').textContent = `Shop · ⚡${bank} banked`;

  /* Field expansion */
  const fBox = $('rf-tree-field');
  fBox.replaceChildren();
  const ft = ex.rf_field_tier(), fCost = ex.rf_field_cost();
  if (fCost > 0) {
    fBox.append(h('strong', null, `Field Size: ${FIELD_NAMES[ft]} → ${FIELD_NAMES[ft + 1]}`));
    const btn = h('button', 'rf-btn rf-primary', `Expand to ${FIELD_NAMES[ft + 1]} · ⚡${fCost}`);
    btn.type = 'button';
    btn.disabled = bank < fCost;
    btn.addEventListener('click', () => {
      if (ex.rf_buy_field()) { saveProgress(); renderTree(); renderAll(); }
    });
    fBox.append(btn);
  } else {
    fBox.append(h('strong', null, 'Field Size: 8×8 (Max)'));
  }

  /* Next RV32I Instruction Tier */
  const nextBox = $('rf-tree-next');
  nextBox.replaceChildren();
  const maxU = ex.rf_unlocked_tier();
  if (maxU + 1 < TIER_UNLOCKS.length) {
    const cost = ex.rf_next_cost();
    const t = TIER_UNLOCKS[maxU + 1];
    nextBox.append(h('strong', null, 'Next Op: ' + t.name), h('div', null, t.desc));
    const btn = h('button', 'rf-btn rf-primary', `Unlock ${t.name} · ⚡${cost}`);
    btn.type = 'button';
    btn.disabled = bank < cost;
    btn.addEventListener('click', () => {
      if (ex.rf_unlock_next()) {
        saveProgress();
        renderTree();
        renderAll();
        showBanner(`Unlocked ${t.name}! Tap "▶ Watch Op" to see a 1-cell demo.`, true);
      }
    });
    nextBox.append(btn);
  } else {
    nextBox.append(h('strong', null, 'All 10 RV32I instruction tiers unlocked!'));
  }

  /* 6 Unlockable Ore Veins */
  const oWrap = $('rf-tree-ores');
  oWrap.replaceChildren();
  const om = ex.rf_ore_mask();
  for (let o = 1; o < ORES.length; o++) {
    const ore = ORES[o];
    const owned = ((om >> o) & 1) !== 0;
    const cost = ex.rf_ore_cost(o);
    const card = h('div', 'rf-upg-card');
    card.append(h('strong', null, `${ore.glyph} ${ore.name} (${ore.rate})`), h('span', null, ore.desc));
    const btn = h('button', 'rf-btn rf-pill', owned ? 'Active' : `⚡${cost}`);
    btn.type = 'button';
    btn.disabled = owned || bank < cost;
    btn.addEventListener('click', () => {
      if (ex.rf_buy_ore(o)) { saveProgress(); renderTree(); renderAll(); }
    });
    card.append(btn);
    oWrap.append(card);
  }

  /* Side upgrades */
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
      if (ex.rf_buy_upg(k)) { saveProgress(); renderTree(); renderAll(); }
    });
    card.append(btn);
    upgs.append(card);
  }

  const neon = !!ex.rf_neon_get();
  $('rf-neon-btn').textContent = neon ? 'Bloom: Neon (vis_core)' : 'Bloom: Soft pastel';
}

/* --- Isolated 1-2 Cell Single-Instruction Demo (Watch NEVER shows solutions) --- */
function closeDemo() {
  if (demoTimer) { clearInterval(demoTimer); demoTimer = 0; }
  $('rf-demo').hidden = true;
}

function playDemo() {
  if (demoTimer) { clearInterval(demoTimer); demoTimer = 0; }
  const idx = Math.min(OP_DEMOS.length - 1, ex.rf_unlocked_tier());
  const d = OP_DEMOS[idx];
  $('rf-demo-title').textContent = 'Watch Op: ' + d.title;
  $('rf-demo-note').textContent = d.note + ' (Isolated 1–2 cell example — never solves your field!)';
  $('rf-demo-code').textContent = d.code;

  let frameIdx = 0;
  const drawFrame = () => {
    const f = d.frames[frameIdx % d.frames.length];
    const wrap = $('rf-demo-cells');
    wrap.replaceChildren();
    f.lit.forEach((isLit, ci) => {
      const c = h('div', 'rf-demo-cell' + (isLit ? ' is-lit' : ''), ci === f.d ? '🤖' : '');
      wrap.append(c);
    });
    $('rf-demo-step').textContent = `Step ${(frameIdx % d.frames.length) + 1}/${d.frames.length}: ${f.msg}`;
    frameIdx++;
  };
  drawFrame();
  demoTimer = setInterval(drawFrame, 1300);
  $('rf-demo').hidden = false;
}

/* --- Tap-only instruction editor (unlock-gated, live-edit safe) --- */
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
  if (d.op === 10 && d.rd === 1 && d.imm === 256) return 'jal ra, drill_init';
  if (d.op === 10) return `jal ${rn(d.rd)}, ${d.imm}`;
  if (d.op >= 6 && d.op <= 9) return `${OPS[d.op]} ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
  if (d.op === 2 || d.op === 3 || d.op === 15 || d.op === 16) return `${OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
  return `${OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, ${d.imm}`;
}

function renderSheet() {
  $('rf-sheet-title').textContent = editIdx < 0 ? 'Add instruction (live field keeps running)' : `Edit line ${editIdx * 4}`;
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


/* --- I2C Driver Side Puzzle & Logic Analyser (Issue #48) --- */
function stopI2cRun() {
  if (i2cTimer) { clearInterval(i2cTimer); i2cTimer = 0; }
  $('rf-i2c-run').textContent = '▶ Run';
}

function closeI2c() {
  stopI2cRun();
  $('rf-i2c').hidden = true;
}

function showI2cBanner(msg, isWin) {
  const b = $('rf-i2c-banner');
  b.textContent = msg;
  b.className = 'rf-banner' + (isWin ? ' is-win' : '');
  b.hidden = !msg;
}

function renderI2cWave() {
  const canvas = $('rf-i2c-wave');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(280, Math.round(rect.width));
  const ch = 128;
  if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#05060B';
  ctx.fillRect(0, 0, cw, ch);

  const pLen = ex.i2c_w_trace_len();
  const tLen = ex.i2c_w_tgt_len();
  const maxN = Math.max(8, pLen, tLen);
  const left = 44, right = cw - 8;
  const stepW = Math.max(5, Math.min(26, (right - left) / Math.min(maxN, 36)));
  const scrollStart = Math.max(0, Math.max(pLen, 1) - Math.floor((right - left) / stepW));

  /* Gentle mismatch highlight columns (never a fail!) */
  for (let i = scrollStart; i < pLen; i++) {
    const x = left + (i - scrollStart) * stepW;
    if (x > right) break;
    const ps = ex.i2c_w_trace_sda(i), pc = ex.i2c_w_trace_scl(i);
    const ts = i < tLen ? ex.i2c_w_tgt_sda(i) : ps;
    const tc = i < tLen ? ex.i2c_w_tgt_scl(i) : pc;
    if (ps !== ts || pc !== tc) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.fillRect(x, 4, stepW, ch - 8);
    }
  }

  const drawTrace = (yHi, yLo, color, len, getter, dashed) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 1.4 : 2.2;
    if (dashed) ctx.setLineDash([3, 3]);
    ctx.beginPath();
    let prevY = null;
    for (let i = scrollStart; i < len; i++) {
      const x = left + (i - scrollStart) * stepW;
      if (x > right) break;
      const y = getter(i) ? yHi : yLo;
      if (prevY === null) ctx.moveTo(x, y);
      else {
        if (y !== prevY) ctx.lineTo(x, y);
        ctx.lineTo(x + stepW, y);
      }
      if (prevY === null) ctx.lineTo(x + stepW, y);
      prevY = y;
    }
    ctx.stroke();
    ctx.restore();
  };

  /* Labels */
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('SCL', 8, 34);
  ctx.fillText('SDA', 8, 92);

  /* Target traces (subtle dashed) + Player traces (bright neon) */
  drawTrace(16, 46, 'rgba(148,163,184,0.55)', tLen, (i) => ex.i2c_w_tgt_scl(i), true);
  drawTrace(72, 104, 'rgba(148,163,184,0.55)', tLen, (i) => ex.i2c_w_tgt_sda(i), true);
  drawTrace(16, 46, '#11E3FF', pLen, (i) => ex.i2c_w_trace_scl(i), false);
  drawTrace(72, 104, '#39FF14', pLen, (i) => ex.i2c_w_trace_sda(i), false);

  /* Decoded RX bytes badge */
  const rxN = ex.i2c_w_rx_len();
  if (rxN > 0) {
    const bytes = [];
    for (let i = 0; i < rxN; i++) bytes.push('0x' + ex.i2c_w_rx_byte(i).toString(16).toUpperCase().padStart(2, '0'));
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText('RX: ' + bytes.join(' '), left, 122);
  }
  ctx.restore();
}

function renderI2c() {
  const st = ex.i2c_w_step_idx();
  const doneMask = ex.i2c_w_done_mask();
  const sWrap = $('rf-i2c-steps');
  sWrap.replaceChildren();
  I2C_STEP_NAMES.forEach((nm, idx) => {
    const isDone = ((doneMask >> idx) & 1) !== 0;
    const b = h('button', 'rf-chip' + (idx === st ? ' is-on' : ''), (isDone ? '✓ ' : '') + nm);
    b.type = 'button';
    b.addEventListener('click', () => enterI2cStep(idx));
    sWrap.append(b);
  });

  for (const b of $('rf-i2c-modes').querySelectorAll('button')) {
    b.classList.toggle('is-on', b.dataset.imode === i2cMode);
  }

  renderI2cWave();

  const list = $('rf-i2c-prog');
  list.replaceChildren();
  const n = ex.i2c_w_prog_len();
  const pcIdx = ex.i2c_w_pc() >> 2;
  for (let i = 0; i < n; i++) {
    const li = h('li', 'rf-row' + (i === pcIdx ? ' is-pc' : ''));
    li.append(h('span', 'rf-pc-num mono', String(i * 4).padStart(2, '0')), h('span', 'rf-asm mono', core.s('i2c_w_fmt_instr', i)));
    list.append(li);
  }
  if (i2cMode === 'copy' || (i2cMode === 'do' && n === 0)) {
    const solN = ex.i2c_w_sol_count(st);
    const showMax = i2cMode === 'copy' ? solN : Math.min(solN, 1);
    for (let i = n; i < showMax; i++) {
      const li = h('li', 'rf-row is-ghost');
      li.append(h('span', 'rf-pc-num mono', '+'), h('span', 'rf-asm mono', core.s('i2c_w_fmt_sol', st, i)));
      li.addEventListener('click', () => {
        stopI2cRun();
        ex.i2c_w_insert(ex.i2c_w_prog_len(), ex.i2c_w_sol_op(st, i), ex.i2c_w_sol_rd(st, i), ex.i2c_w_sol_rs1(st, i), ex.i2c_w_sol_rs2(st, i), ex.i2c_w_sol_imm(st, i));
        ex.i2c_w_reset();
        renderI2c();
      });
      list.append(li);
    }
  }

  const libBox = $('rf-i2c-lib');
  if (ex.rf_drill_unlocked()) {
    libBox.hidden = false;
    libBox.replaceChildren(
      h('strong', null, `Library ROM: drill_init (${ex.rf_lib_len()} lines)`),
      h('div', null, 'Call jal ra, drill_init in your main Refresh program to spin up the Mining Drill (MINE lights 2 cells + bonus power!).')
    );
    const insBtn = h('button', 'rf-btn rf-accent', '+ Insert jal ra, drill_init into main program');
    insBtn.type = 'button';
    insBtn.addEventListener('click', () => {
      if (ex.rf_insert(0, 10, 1, 0, 0, 256)) {
        dirty = true;
        saveProgress();
        closeI2c();
        showBanner('Inserted jal ra, drill_init! Tap ⚡ Apply to spin up the Mining Drill.', true);
        renderAll();
      } else {
        showI2cBanner('Main line cap full — free 1 line or upgrade Line Cap.', false);
      }
    });
    libBox.append(insBtn);
  } else {
    libBox.hidden = true;
  }
}

function enterI2cStep(idx) {
  stopI2cRun();
  i2cMode = 'watch';
  ex.i2c_w_load_sol(idx);
  showI2cBanner(I2C_STEP_NOTES[idx], false);
  renderI2c();
  startI2cRun();
}

function stepI2cOnce() {
  if (ex.i2c_w_status() !== 0) ex.i2c_w_reset();
  const st = ex.i2c_w_step();
  renderI2c();
  if (st === 1) {
    stopI2cRun();
    saveProgress();
    if (lockin) lockin.trigger(0xFF, ex.i2c_w_prog_len(), { squashEl: $('rf-i2c-wave'), regEl: $('rf-i2c-wave') });
    const stepIdx = ex.i2c_w_step_idx();
    if (stepIdx === 4) {
      showI2cBanner('★ Mining Drill I2C driver matched! Saved to Library ROM as jal ra, drill_init.', true);
      renderAll();
    } else {
      showI2cBanner(`✓ Step ${stepIdx + 1} waveform matched! Try Copy/Do or advance to Step ${stepIdx + 2}.`, true);
    }
  } else if (st === 2) {
    stopI2cRun();
    showI2cBanner('Driver halted before matching target waveform. Check tinted segments and try again!', false);
  }
}

function startI2cRun() {
  if (ex.i2c_w_prog_len() === 0) { showI2cBanner('Tap dashed lines in Copy mode or Watch first.', false); return; }
  if (ex.i2c_w_status() !== 0) ex.i2c_w_reset();
  stopI2cRun();
  $('rf-i2c-run').textContent = '⏸ Pause';
  i2cTimer = setInterval(stepI2cOnce, ex.i2c_w_step_idx() >= 2 ? 45 : 220);
}

function openI2c() {
  $('rf-i2c').hidden = false;
  enterI2cStep(ex.i2c_w_step_idx());
}

async function boot() {
  core = await loadCore('./refresh.wasm?v=20261215.17');
  ex = core.ex;
  lockin = createLockin({
    ex, prefix: 'rf_lockin_',
    isSoundOn: () => { try { const s = JSON.parse(localStorage.getItem('burnout_v1') || '{}'); return !!(s.bits && s.bits.sound); } catch (_) { return false; } },
  });
  window.addEventListener('pointerdown', () => { if (lockin && lockin.active) lockin.skip(); }, { passive: true });
  ex.rf_init_fresh();
  ex.rf_farm_init();
  loadProgress();
  ex.rf_farm_apply();

  $('rf-fs-btn').addEventListener('click', toggleFullscreen);
  $('rf-upg-btn').addEventListener('click', () => { tryFullscreenOnce(); openTree(); });
  $('rf-quest-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    const q = QUESTS[activeQuestIdx()];
    showBanner(`🎯 ${q.name}: ${q.goal} (Reward +⚡${q.reward})`, false);
  });
  $('rf-tree-close').addEventListener('click', closeTree);
  $('rf-tree').addEventListener('click', (e) => { if (e.target === $('rf-tree')) closeTree(); });
  $('rf-neon-btn').addEventListener('click', () => {
    ex.rf_neon_set(ex.rf_neon_get() ? 0 : 1);
    saveProgress();
    renderTree();
    renderCanvas();
  });

  $('rf-demo-close').addEventListener('click', closeDemo);
  $('rf-demo-replay').addEventListener('click', playDemo);
  $('rf-demo').addEventListener('click', (e) => { if (e.target === $('rf-demo')) closeDemo(); });
  $('rf-watch-btn').addEventListener('click', () => { tryFullscreenOnce(); playDemo(); });
  ex.i2c_w_init();
  $('rf-i2c-btn').addEventListener('click', () => { tryFullscreenOnce(); openI2c(); });
  $('rf-i2c-close').addEventListener('click', closeI2c);
  $('rf-i2c').addEventListener('click', (e) => { if (e.target === $('rf-i2c')) closeI2c(); });
  for (const b of $('rf-i2c-modes').querySelectorAll('button')) {
    b.addEventListener('click', () => {
      stopI2cRun();
      i2cMode = b.dataset.imode;
      const st = ex.i2c_w_step_idx();
      if (i2cMode === 'watch') { ex.i2c_w_load_sol(st); showI2cBanner(I2C_STEP_NOTES[st], false); renderI2c(); startI2cRun(); }
      else { ex.i2c_w_clear(); showI2cBanner(i2cMode === 'copy' ? 'Copy mode: tap each dashed line to build the driver, then Run.' : 'Do mode: build your I2C driver, then tap Run or Step.', false); renderI2c(); }
    });
  }
  $('rf-i2c-run').addEventListener('click', () => { if (i2cTimer) stopI2cRun(); else startI2cRun(); });
  $('rf-i2c-step').addEventListener('click', () => { stopI2cRun(); stepI2cOnce(); });
  $('rf-i2c-reset').addEventListener('click', () => { stopI2cRun(); ex.i2c_w_reset(); renderI2c(); });

  $('rf-details-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    showDetails = !showDetails;
    $('rf-details-btn').setAttribute('aria-pressed', String(showDetails));
    $('rf-details').hidden = !showDetails;
    renderAll();
  });

  /* 3-step progressive hints: (1) nudge -> (2) op -> (3) single line */
  $('rf-hint-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    hintLevel = (hintLevel % 3) + 1;
    const q = QUESTS[activeQuestIdx()];
    showBanner(`Hint ${hintLevel}/3: ${q.hints[hintLevel - 1]}`, false);
    renderHud();
  });

  $('rf-add-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    if (ex.rf_prog_len() >= ex.rf_line_cap()) {
      showBanner('Line cap reached (' + ex.rf_line_cap() + '). Upgrade Line Cap in Shop or use a loop!', false);
      return;
    }
    openSheet(-1);
  });

  $('rf-run').addEventListener('click', () => {
    tryFullscreenOnce();
    if (dirty) {
      ex.rf_farm_apply();
      dirty = false;
      saveProgress();
      showBanner('Applied updated program to live field!', true);
      if (!running) startRun(); else renderAll();
    } else if (running) {
      stopRun();
    } else {
      startRun();
    }
  });

  $('rf-step').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    if (dirty) { ex.rf_farm_apply(); dirty = false; }
    if (ex.rf_run_len() === 0) { showBanner('Add an instruction (+ Op) first.', false); return; }
    if (ex.rf_status() !== 0) ex.rf_farm_apply();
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
    ex.rf_reset();
    dirty = false;
    showBanner('Drone reset to (0,0) and capacitor recharged — bank ⚡ kept.', false);
    renderAll();
  });

  $('rf-clear').addEventListener('click', () => {
    tryFullscreenOnce();
    ex.rf_clear();
    dirty = true;
    showBanner('Draft cleared — live field keeps running until you tap ⚡ Apply.', false);
    renderAll();
  });

  $('rf-sheet-close').addEventListener('click', closeSheet);
  $('rf-sheet').addEventListener('click', (e) => { if (e.target === $('rf-sheet')) closeSheet(); });
  $('rf-sheet-del').addEventListener('click', () => {
    if (editIdx >= 0) { ex.rf_delete(editIdx); dirty = true; saveProgress(); }
    closeSheet();
    renderAll();
  });
  $('rf-sheet-save').addEventListener('click', () => {
    const { op, rd, rs1, rs2, imm } = draft;
    const ok = editIdx < 0
      ? ex.rf_insert(ex.rf_prog_len(), op, rd, rs1, rs2, imm)
      : ex.rf_set(editIdx, op, rd, rs1, rs2, imm);
    if (!ok) { showBanner('Locked op or line cap reached!', false); return; }
    dirty = true;
    saveProgress();
    closeSheet();
    renderAll();
  });

  window.addEventListener('resize', () => renderCanvas());
  renderAll();
  startRun();
}

boot().catch((err) => {
  showBanner('Failed to load Refresh core: ' + err.message, false);
});
