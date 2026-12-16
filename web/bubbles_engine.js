/* BURNOUT: Register Crush — Pure UI/Stripe Helpers & Metadata (Logic lives in core/mini_bubbles.c -> core.wasm).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Issues #88 & #89: Striped multi-bit bubbles (BIT_COLOURS) + real RV32I op metadata & daily seed. */

export const COLS = 8;
export const ROWS = 4;
export const CELLS = 32;
export const STAGES_PER_LEVEL = 8;
export const TOTAL_LEVELS = 13;
export const TOTAL_STAGES = TOTAL_LEVELS * STAGES_PER_LEVEL; /* 104 stages */

/* Colour-blind-safe OKLab pastel palette matching web/bubbles.js (bits 0..7 = values 1, 2, 4, ..., 128) */
export const BIT_COLOURS = [
  '#F9AEA2', '#8BDFFA', '#E5D367', '#B7F0AB',
  '#A1B5F2', '#D3B460', '#99F2E0', '#E4A0BF',
];

export const OP_LI   = 1;
export const OP_MV   = 2;
export const OP_ADD  = 3;
export const OP_ADDI = 4;
export const OP_XOR  = 5;
export const OP_OR   = 6;
export const OP_AND  = 7;
export const OP_SLLI = 8;
export const OP_SRLI = 9;
export const OP_SUB  = 10;
export const OP_SWAP = 11;
export const OP_LW   = 12;
export const OP_ANDI = 13;

export const PWR_NONE    = 0;
export const PWR_SHIFT   = 1; /* Match 4 -> slli 1 across row */
export const PWR_RAINBOW = 2; /* Match 5 -> li 255 wildcard */
export const PWR_MASK    = 3; /* L/T shape -> andi strip 1 bit in 3x3 */

export const GOAL_LINES      = 0;
export const GOAL_JUNK       = 1;
export const GOAL_TARGET_REG = 2;
export const GOAL_FEWEST     = 3;
export const GOAL_BUILD_VAL  = 4;
export const GOAL_SCORE      = 5;

export const DIFF_EASY   = 0;
export const DIFF_NORMAL = 1;
export const DIFF_HARD   = 2;

export const COMBO_CALLOUTS = ['', '', 'SWEET!', 'CLEAN!', 'SHARP!', 'SUPER!', 'BIT-CRUSH!'];

/** Pure helper (#88): returns set bit indices 0..7 in ascending order for 8-bit value v. */
export function stripeBands(v) {
  const u = (v >>> 0) & 0xFF;
  const bits = [];
  for (let b = 0; b < 8; b++) {
    if ((u >> b) & 1) bits.push(b);
  }
  return bits;
}

export function popcount8(v) {
  return stripeBands(v).length;
}

/** Deterministic daily board seed (YYYYMMDD) for the optional Daily Board & leaderboard (#89). */
export function dailySeed(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  return (y * 10000 + m * 100 + d) >>> 0;
}

/** Deterministic seed for a stage on the Road Map. */
export function stageSeed(stage) {
  return ((20260101 + (stage | 0) * 17) >>> 0);
}

export function levelForStage(stage) {
  return Math.max(0, Math.min(TOTAL_LEVELS - 1, Math.floor((stage | 0) / STAGES_PER_LEVEL)));
}

/** Real RV32I op metadata, plain-English captions, Watch->Copy->Do intros, and chapter lesson links (#74, #89). */
export const OP_META = {
  [OP_SWAP]: { name: 'swap', short: '3× xor', caption: 'Swap two neighbours', introStage: 0,  lesson: 'index.html?puzzle=4',  demo: 'Swap uses 3 real xor instructions to trade two registers.' },
  [OP_XOR]:  { name: 'xor',  short: 'a ^ b',  caption: 'Cancel shared stripes', introStage: 0,  lesson: 'index.html?puzzle=36', demo: 'Drag onto a neighbour with xor: matching stripes cancel out (3 ^ 1 = 2)!' },
  [OP_SLLI]: { name: 'slli', short: '<< 1',   caption: 'Shift row ×2',          introStage: 0,  lesson: 'index.html?puzzle=3',  demo: 'Tap a Row Handle (R0–R3) to shift every bubble in that row up one colour (×2).' },
  [OP_AND]:  { name: 'and',  short: 'a & b',  caption: 'Keep shared stripes',   introStage: 1,  lesson: 'index.html?puzzle=36', demo: 'and keeps only stripes both bubbles share — and clears stuck-at-1 bits!' },
  [OP_OR]:   { name: 'or',   short: 'a | b',  caption: 'Join stripes',          introStage: 4,  lesson: 'index.html?puzzle=36', demo: 'or combines stripes from two bubbles with no carry (3 | 6 = 7).' },
  [OP_ADD]:  { name: 'add',  short: 'a + b',  caption: 'Sum two values',        introStage: 8,  lesson: 'index.html?puzzle=1',  demo: 'add sums two registers (1 + 2 = 3, making a two-stripe bubble!).' },
  [OP_SRLI]: { name: 'srli', short: '>> 1',   caption: 'Shift row ÷2',          introStage: 8,  lesson: 'index.html?puzzle=37', demo: 'srli on a Row Handle shifts every bubble in that row down one colour (÷2).' },
  [OP_SUB]:  { name: 'sub',  short: 'a - b',  caption: 'Subtract values',       introStage: 12, lesson: 'index.html?puzzle=2',  demo: 'sub subtracts the dragged bubble from the target (8 − 2 = 6).' },
};

/* 13 Road Map chapters (Levels 0–12, 8 stages each = 104 stages) */
export const LEVELS = [
  { level: 0,  reg: 'x0',  cmd: 'xor',  title: 'Ground & XOR Swap',   desc: 'Swap neighbours (3× xor) and cancel matching stripes' },
  { level: 1,  reg: 'x1',  cmd: 'and',  title: 'Stuck Bit Mask',      desc: 'Use and / andi to keep shared stripes and clear stuck bits' },
  { level: 2,  reg: 'x2',  cmd: 'or',   title: 'Stripe Union',        desc: 'Join stripes with or (3 | 6 = 7) for bigger popcount scores' },
  { level: 3,  reg: 'x3',  cmd: 'add',  title: 'Binary Carry',        desc: 'Combine bubbles with add (1 + 2 = 3) and shift rows with srli' },
  { level: 4,  reg: 'x4',  cmd: 'sub',  title: 'Difference Engine',   desc: 'Carve exact multi-bit targets with sub (8 − 2 = 6)' },
  { level: 5,  reg: 'x5',  cmd: 'slli', title: 'Row Lane Shifter',    desc: 'Trigger 4-match row shifts and cascade whole register lanes' },
  { level: 6,  reg: 'x6',  cmd: 'andi', title: 'L/T Mask Bomb',       desc: 'Build L/T matches to strip a colour bit across 3×3 registers' },
  { level: 7,  reg: 'x7',  cmd: 'li',   title: 'Wildcard 255 Core',   desc: 'Line up 5 identical bubbles to forge a 255 rainbow wildcard' },
  { level: 8,  reg: 'x8',  cmd: 'lw',   title: 'Deterministic Deck',  desc: 'Plan ahead using the visible Next-3 lw refill queue' },
  { level: 9,  reg: 'x9',  cmd: 'xor',  title: 'Multi-Bit Cascades',  desc: 'Chain striped pops for 2× and 3× popcount score multipliers' },
  { level: 10, reg: 'x10', cmd: 'or',   title: 'Register Synthesis',  desc: 'Build target multi-bit register values under par' },
  { level: 11, reg: 'x11', cmd: 'and',  title: 'Clean Silicon',       desc: 'Purge corrupted cells and stuck-at-1 registers in tight budgets' },
  { level: 12, reg: 'x12', cmd: 'lw',   title: 'Full RV32I Mastery',  desc: 'Master all 32 registers, combos, and replay-verified clears' },
];
