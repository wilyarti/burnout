// BURNOUT: EMP Memory Tree, Real RV32I Region Runner, Rules v2 Size Budgets & Earnings Upgrades (Issues #69, #74, #86).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles (strict CSP). All state, VM execution & verification live in core/mem_tree.c.
import { makeOpIcon } from './op_icons.js?v=20261217.104';
import { createCourseModal, loadDoneChapters } from './refresh_course_modal.js?v=20261227.312';
import { mountAsmCanvas } from './lib/asm_env.js?v=20261229.336';
import { saveKey } from './storage.js?v=20261229.345';
import { queueCloudSave } from './cloud_auth.js?v=20261229.345';
import { recordLevelUnlock, markGameCompleted } from './bayes_engine.js?v=20261226.300';

const MT_SAVE_KEY = 'burnout_memtree_v3';
const SCRIPTS_KEY = 'burnout_rf_scripts_v1';
const MT_TOTAL_REGIONS = 14;
const MT_REPAIR_REGIONS = 13; /* R0..R12 repairable, R13 = CPU Boot */

const SHAPE_NAMES = [
  '1×N Strip', '4×4 Row Loop (12×8)', 'Ring Buffer (16×32)', 'Holes (16×32 Bitmap)',
  'Spare-Row Remap (32×32)', '16×16 Framebuffer', '128×32 (512 B)', 'CPU Boot',
];

const FAULT_NAMES = [
  'Flipped bits → xori / xor',
  'Stuck-at-1 → andi / and',
  'Stuck-at-0 → ori / or',
  'Shifted bits → srli / slli',
  'Lost word → RAID XOR parity',
  'Mixed per row → damage table + syndrome',
];

const STAGE_UNIT_NAMES = ['bit', 'nibble', 'byte', 'byte'];

const LOOP_REG_ROLES = {
  a0: 'bad ptr',
  a1: 'dmg ptr',
  a2: 'count',
  a3: 'mask',
  a4: 'aux ptr',
  a5: 'remap ptr',
  t0: 'temp',
  t1: 'temp',
  t2: 'temp',
  t3: 'temp',
  x0: 'always 0',
  ra: 'ret addr',
};

const SMALL_PRELOAD_HDR = [
  '# a0 = active 1-bit cell (holds input & output bit)',
  '# a0 = active 4-bit nibble (holds input & output nibble)',
  '# a0 = active 8-bit byte (holds input & output byte)',
  '# a0 = active 8-bit byte (shifted left — slide right with srli)',
  '# RAM 1/4: cell lives in memory at 0(a0), not inside a0 · 1) lw t0, 0(a0)  2) xori t0  3) sw t0, 0(a0)',
  '# RAM 2/4: Row 0 is at 0(a0), Row 1 is at 4(a0) (+4 bytes per word) — fix both without a loop',
];

function stageFocusOp(rid) {
  if (rid === 0) return 'xori';
  if (rid === 1) return 'andi';
  if (rid === 2) return 'ori';
  if (rid === 3) return 'srli';
  if (rid === 4 || rid === 5) return 'lw';
  if (rid === 6) return 'bne';
  if (rid === 7) return 'andi';
  if (rid === 8) return 'srli';
  if (rid === 9) return 'xor';
  if (rid === 10) return 'beq';
  if (rid === 11) return 'slli';
  if (rid === 12) return 'jal';
  return '';
}

function stageExampleOp(rid) {
  if (rid === 0) return 'xori a0, a0, 1';
  if (rid === 1) return 'andi a0, a0, 5';
  if (rid === 2) return 'ori a0, a0, 0xA5';
  if (rid === 3) return 'srli a0, a0, 2';
  if (rid === 4) return 'lw t0, 0(a0)';
  if (rid === 5) return 'lw t0, 4(a0)';
  if (rid === 6) return 'bne a2, x0, -5';
  if (rid === 7) return 'andi t0, t0, 0x55';
  if (rid === 8) return 'srli t0, t0, 2';
  if (rid === 9) return 'xor t0, t0, t1';
  if (rid === 10) return 'beq t0, x0, 5';
  if (rid === 11) return 'slli t1, t1, 2';
  if (rid === 12) return 'jal ra, 5';
  return 'lw t0, 0(a0)';
}

/* Composable RV32I instruction palettes (gated ONLY by lesson + quiz via mt_w_op_unlocked, never Bytes) */
const PALETTE_SINGLE_OPS = [
  { op: 4,  label: 'xori', tip: 'xori rd, rs1, imm — Bitwise XOR immediate', rd: 10, rs1: 10, rs2: 0,  imm: 0, insnGroup: 0, minRid: 0, focusOp: 'xori' },
  { op: 5,  label: 'andi', tip: 'andi rd, rs1, imm — Bitwise AND immediate', rd: 10, rs1: 10, rs2: 0,  imm: 0, insnGroup: 1, minRid: 1, focusOp: 'andi' },
  { op: 6,  label: 'ori',  tip: 'ori rd, rs1, imm — Bitwise OR immediate',   rd: 10, rs1: 10, rs2: 0,  imm: 0, insnGroup: 2, minRid: 2, focusOp: 'ori' },
  { op: 8,  label: 'srli', tip: 'srli rd, rs1, imm — Shift right logical',   rd: 10, rs1: 10, rs2: 0,  imm: 1, insnGroup: 3, minRid: 3, focusOp: 'srli' },
  { op: 1,  label: 'nop',  tip: 'nop — No operation (addi x0, x0, 0)',       rd: 0,  rs1: 0,  rs2: 0,  imm: 0, insnGroup: 0, minRid: 0, focusOp: '' },
];

const PALETTE_CELL_RW_OPS = [
  { op: 12, label: 'lw',   tip: 'lw t0, 0(a0) — Load cell from 32-bit RAM slot at a0 into temp t0', rd: 5,  rs1: 10, rs2: 0, imm: 0, insnGroup: 5, focusOp: 'lw' },
  { op: 4,  label: 'xori', tip: 'xori t0, t0, mask — Flip bits in temp register t0',                rd: 5,  rs1: 5,  rs2: 0, imm: 0, insnGroup: 0, focusOp: 'xori' },
  { op: 5,  label: 'andi', tip: 'andi t0, t0, mask — Clear bits in temp register t0',               rd: 5,  rs1: 5,  rs2: 0, imm: 0, insnGroup: 1, focusOp: 'andi' },
  { op: 6,  label: 'ori',  tip: 'ori t0, t0, mask — Set bits in temp register t0',                  rd: 5,  rs1: 5,  rs2: 0, imm: 0, insnGroup: 2, focusOp: 'ori' },
  { op: 13, label: 'sw',   tip: 'sw t0, 0(a0) — Store fixed t0 back into RAM slot at a0',           rd: 0,  rs1: 10, rs2: 5, imm: 0, insnGroup: 5, focusOp: 'sw' },
  { op: 1,  label: 'nop',  tip: 'nop — No operation (addi x0, x0, 0)',                              rd: 0,  rs1: 0,  rs2: 0, imm: 0, insnGroup: 0, focusOp: '' },
];

const PALETTE_LOOP_OPS = [
  { op: 12, label: 'lw',   tip: 'lw rd, imm(rs1) — Load 32-bit word',       rd: 5,  rs1: 10, rs2: 0,  imm: 0,    insnGroup: 5 },
  { op: 20, label: 'lbu',  tip: 'lbu rd, imm(rs1) — Load unsigned byte',    rd: 5,  rs1: 11, rs2: 0,  imm: 0,    insnGroup: 5 },
  { op: 13, label: 'sw',   tip: 'sw rs2, imm(rs1) — Store 32-bit word',     rd: 0,  rs1: 10, rs2: 5,  imm: 0,    insnGroup: 5 },
  { op: 0,  label: 'li',   tip: 'li rd, imm — Load immediate constant',     rd: 5,  rs1: 0,  rs2: 0,  imm: 0,    insnGroup: 0 },
  { op: 1,  label: 'addi', tip: 'addi rd, rs1, imm — Add immediate',        rd: 10, rs1: 10, rs2: 0,  imm: 4,    insnGroup: 0 },
  { op: 2,  label: 'add',  tip: 'add rd, rs1, rs2 — Add two registers',     rd: 7,  rs1: 10, rs2: 6,  imm: 0,    insnGroup: 6 },
  { op: 3,  label: 'sub',  tip: 'sub rd, rs1, rs2 — Subtract registers',    rd: 28, rs1: 7,  rs2: 10, imm: 0,    insnGroup: 6 },
  { op: 10, label: 'and',  tip: 'and rd, rs1, rs2 — Bitwise AND',           rd: 5,  rs1: 5,  rs2: 6,  imm: 0,    insnGroup: 1 },
  { op: 5,  label: 'andi', tip: 'andi rd, rs1, imm — Bitwise AND imm',      rd: 5,  rs1: 5,  rs2: 0,  imm: 0x55, insnGroup: 1 },
  { op: 11, label: 'or',   tip: 'or rd, rs1, rs2 — Bitwise OR',             rd: 5,  rs1: 5,  rs2: 6,  imm: 0,    insnGroup: 2 },
  { op: 6,  label: 'ori',  tip: 'ori rd, rs1, imm — Bitwise OR imm',        rd: 5,  rs1: 5,  rs2: 0,  imm: 0xA5, insnGroup: 2 },
  { op: 9,  label: 'xor',  tip: 'xor rd, rs1, rs2 — Bitwise XOR',           rd: 5,  rs1: 5,  rs2: 6,  imm: 0,    insnGroup: 6 },
  { op: 4,  label: 'xori', tip: 'xori rd, rs1, imm — Bitwise XOR imm',      rd: 5,  rs1: 5,  rs2: 0,  imm: 1,    insnGroup: 0 },
  { op: 8,  label: 'srli', tip: 'srli rd, rs1, imm — Shift right logical',  rd: 5,  rs1: 5,  rs2: 0,  imm: 2,    insnGroup: 3 },
  { op: 7,  label: 'slli', tip: 'slli rd, rs1, imm — Shift left logical',   rd: 6,  rs1: 6,  rs2: 0,  imm: 2,    insnGroup: 3 },
  { op: 15, label: 'bne',  tip: 'bne rs1, rs2, off — Branch if not equal',  rd: 0,  rs1: 12, rs2: 0,  imm: -5,   insnGroup: 4 },
  { op: 14, label: 'beq',  tip: 'beq rs1, rs2, off — Branch if equal',      rd: 0,  rs1: 5,  rs2: 0,  imm: 5,    insnGroup: 4 },
  { op: 16, label: 'blt',  tip: 'blt rs1, rs2, off — Branch if less than',  rd: 0,  rs1: 5,  rs2: 12, imm: -9,   insnGroup: 4 },
  { op: 18, label: 'jal',  tip: 'jal rd, off — Jump and link',              rd: 1,  rs1: 0,  rs2: 0,  imm: 5,    insnGroup: 7 },
  { op: 19, label: 'ret',  tip: 'ret — Return from subroutine',             rd: 0,  rs1: 1,  rs2: 0,  imm: 0,    insnGroup: 7 },
];

// Focused per-stage ops & register pools for loop stages (rid 6..12) so mobile palettes stay compact.
const STAGE_FOCUS_OPS = {
  6:  ['lw', 'xori', 'sw', 'addi', 'bne'],
  7:  ['lw', 'andi', 'sw', 'addi', 'bne'],
  8:  ['lw', 'srli', 'sw', 'addi', 'bne'],
  9:  ['lw', 'xor', 'sw', 'addi', 'bne'],
  10: ['lbu', 'beq', 'lw', 'xor', 'sw', 'addi', 'bne'],
  11: ['li', 'andi', 'slli', 'add', 'lw', 'and', 'sw', 'addi', 'blt', 'bne'],
  12: ['lw', 'xor', 'sw', 'addi', 'bne', 'jal', 'ret'],
};
const STAGE_REG_POOLS = {
  6:  [5, 10, 12, 0],                        // t0, a0, a2, x0
  7:  [5, 10, 12, 0],                        // t0, a0, a2, x0
  8:  [5, 10, 12, 0],                        // t0, a0, a2, x0
  9:  [5, 6, 10, 12, 14, 0],                 // t0, t1, a0, a2, a4, x0
  10: [5, 6, 10, 11, 12, 14, 0],             // t0, t1, a0, a1, a2, a4, x0
  11: [5, 6, 7, 28, 10, 12, 14, 0],          // t0..t3, a0, a2, a4, x0
  12: [5, 6, 10, 12, 14, 15, 0, 1],          // t0, t1, a0, a2, a4, a5, x0, ra
};

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

const SVG_NS = 'http://www.w3.org/2000/svg';

const HW_STAGES = [
  { short: 'PWR_EN',    spec: '1-bit',   full: 'PWR_EN Latch (1-bit)',      story: 'Toggle the 1-bit power-on latch to energize the mainboard rail.' },
  { short: 'FAULT',     spec: '4-bit',   full: 'FAULT_CLR Mask (4-bit)',    story: 'Clear stuck-at-1 EMP fault flags across all 4 PMIC power rails.' },
  { short: 'PERIPH',    spec: '8-bit',   full: 'PERIPH_EN Reg (8-bit)',     story: 'Set enable bits in the 8-bit peripheral register to wake bus clocks.' },
  { short: 'BIT_SHIFT', spec: '8-bit',   full: 'BIT_SHIFT Reg (8-bit)',     story: 'Slide a shifted 8-bit register back into alignment with srli.' },
  { short: 'DRAM_CFG',  spec: 'Mem 1/4', full: 'DRAM_CFG Reg (1×8 R/W)',    story: 'Memory 1/4: First RAM read-modify-write (lw → xori → sw) at 0(a0).' },
  { short: 'DRAM_PAIR', spec: 'Mem 2/4', full: 'DRAM_PAIR Stride (2×8)',    story: 'Memory 2/4: Patch two adjacent RAM words at 0(a0) and 4(a0) (+4 byte stride).' },
  { short: 'DRAM_LOOP', spec: 'Mem 3/4', full: 'DRAM_LOOP Count (10×8)',    story: 'Memory 3/4: First bne countdown loop — patch 10 rows with a simple xori flip.' },
  { short: 'SCRUB',     spec: 'Mem 4/4', full: 'DRAM Bank Scrub (12×8)',    story: 'Memory 4/4: Reuse your 6-line loop with an andi keep-mask to clear stuck-1 noise.' },
  { short: 'RX_SYNC',   spec: '12×8',    full: 'RX Bit-Slip Align (12×8)',  story: 'Reuse your 6-line loop with srli to realign 12 shifted serial RX bytes.' },
  { short: 'OLED',      spec: '16×16',   full: 'OLED Framebuffer (16×16)',  story: 'Walk two pointers (a0 & a4) with xor to reveal the 16×16 boot emblem.' },
  { short: 'PAGES',     spec: '16×32',   full: 'Bad-Page Table (16×32)',    story: 'Check per-page status bytes with lbu, skip healthy pages with beq, scrub faults.' },
  { short: 'DMA_RING',  spec: '16×32',   full: 'DMA Ring Buffer (16×32)',   story: 'Wrap circular DMA indices with andi 15 and scale word offsets with slli 2.' },
  { short: 'PPR_MAP',   spec: '32×32',   full: 'Spare-Row PPR (32×32)',     story: 'Remap dead DRAM rows via Post-Package Repair table a5 and a jal/ret helper.' },
  { short: 'CPU',       spec: 'Boot',    full: 'CPU Boot Core',             story: 'All 13 subsystems online — release reset vector to boot the mainframe CPU.' },
];

const STAGE_EDU = [
  {
    hw: 'The mainboard power-on latch (PWR_EN) is stuck in the wrong state.',
    rule: 'xori (XOR immediate) flips any bit where the mask has a 1 (0→1, 1→0) and leaves 0 bits alone.',
    how: 'Flip bit 0 with: xori a0, a0, 1',
  },
  {
    hw: 'An EMP tripped the 4-rail PMIC fault latch (3V3, 1V8, DDR, CORE), sticking bits to 1.',
    rule: 'andi (AND immediate) keeps a bit ONLY where both inputs are 1. A 0 in your mask clears a stuck bit to 0.',
    how: 'Add the bit weights (b3=8, b2=4, b1=2, b0=1) of the 1s in GOOD to get your mask, then run: andi a0, a0, <mask>',
  },
  {
    hw: 'The 8-bit peripheral enable register (PERIPH_EN) has dead 0 bits keeping bus clocks off.',
    rule: 'ori (OR immediate) forces a bit to 1 wherever your mask has a 1, while leaving existing 1s untouched.',
    how: 'Use the GOOD value (decimal or 0x hex) as your mask to turn those bits on: ori a0, a0, <GOOD>',
  },
  {
    hw: 'A clock glitch shifted the 8-bit timing register (BIT_SHIFT) to the left.',
    rule: 'srli (Shift Right Logical Immediate) slides every bit right by N positions and fills the left with 0s.',
    how: 'Count how many positions right the 1s need to move, then run: srli a0, a0, <shift>',
  },
  {
    hw: 'Memory 1/4: DRAM_CFG lives in RAM at address a0, not inside a CPU register.',
    rule: 'CPU ops cannot edit RAM directly: load into t0 (lw), flip the broken bits (xori), then store back to 0(a0) (sw).',
    how: '3-step read-modify-write: lw t0, 0(a0) → xori t0, t0, <XOR mask> → sw t0, 0(a0)',
  },
  {
    hw: 'Memory 2/4: Two adjacent RAM cells sit side by side — Row 0 at 0(a0) and Row 1 at 4(a0).',
    rule: 'Each 32-bit word in RISC-V RAM is 4 bytes wide, so the next row is always +4 bytes away (offset 4). No loop needed yet!',
    how: 'Fix Row 0 at 0(a0) (lw/xori/sw), then repeat those 3 lines with offset 4(a0) for Row 1.',
  },
  {
    hw: 'Memory 3/4: 10 RAM rows all have the same bits flipped — too many to copy-paste by hand!',
    rule: 'Turn your 3-line fix into a counted loop: patch 0(a0), move a0 forward +4 bytes, subtract 1 from counter a2, and jump back 5 lines with bne while a2 ≠ 0.',
    how: 'lw t0, 0(a0) → xori t0, t0, <mask> → sw t0, 0(a0) → addi a0, a0, 4 → addi a2, a2, -1 → bne a2, x0, -5',
  },
  {
    hw: 'Memory 4/4: 12 DRAM rows have varying stuck-at-1 bits — reuse your exact 6-line loop with an andi keep-mask.',
    rule: 'Every GOOD row only uses the same safe bit positions (e.g. 0x55 = 01010101). One andi with that keep-mask clears all stuck-at-1 noise across all 12 rows.',
    how: 'lw t0, 0(a0) → andi t0, t0, <keep-mask> → sw t0, 0(a0) → addi a0, a0, 4 → addi a2, a2, -1 → bne a2, x0, -5',
  },
  {
    hw: 'A clock glitch shifted 12 incoming serial RX bytes to the left.',
    rule: 'Reuse your 6-line loop, swapping the middle op to srli t0, t0, <shift> to realign every row.',
    how: 'lw t0, 0(a0) → srli t0, t0, <shift> → sw t0, 0(a0) → addi a0, a0, 4 → addi a2, a2, -1 → bne a2, x0, -5',
  },
  {
    hw: 'The 16×16 OLED status framebuffer is scrambled; its per-row repair syndrome lives in a second buffer at a4.',
    rule: 'Walk two pointers together: load the damaged row from 0(a0) and its syndrome from 0(a4), xor them, store to 0(a0), and step both pointers by +4.',
    how: 'lw t0, 0(a0) → lw t1, 0(a4) → xor t0, t0, t1 → sw t0, 0(a0) → addi a0, +4 → addi a4, +4 → addi a2, -1 → bne a2, x0, -7',
  },
  {
    hw: 'Some L2 cache pages are healthy ("holes") and must not be touched; a1 holds a 1-byte damage flag per row.',
    rule: 'Load the damage byte with lbu t0, 0(a1). If it equals 0 (healthy), skip the 4 repair lines with beq t0, x0, 5.',
    how: 'lbu t0, 0(a1) → beq t0, x0, 5 → lw/lw/xor/sw → addi a0, +4 → addi a4, +4 → addi a1, +1 → addi a2, -1 → bne a2, x0, -10',
  },
  {
    hw: 'The 16-word DMA ring buffer wraps around from index 15 back to 0.',
    rule: 'For power-of-2 ring sizes, andi idx, idx, 15 wraps modulo 16 in 1 op, and slli off, idx, 2 multiplies by 4 bytes/word.',
    how: 'Wrap idx (andi 15) → scale (slli 2) → add base a0/a4 → lw/lw/and/sw → addi idx, +1 → blt idx, a2, -9',
  },
  {
    hw: 'Dead DRAM rows are redirected through a Post-Package Repair (PPR) address table at a5.',
    rule: 'Load the real row pointer from 0(a5), then jump to a reusable fix_word helper with jal ra, 5 (return with ret).',
    how: 'Loop through a5/a2, call jal ra, fix_word for each row, and end the helper with ret (jalr x0, 0(ra)).',
  },
];

const REG_LABELS = [
  'x0', 'ra', 'sp', 'gp', 'tp', 't0', 't1', 't2', 's0', 's1',
  'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7',
  's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11',
  't3', 't4', 't5', 't6',
];

const MT_OP_META = [
  { name: 'li',   fmt: 'ri'  }, // 0
  { name: 'addi', fmt: 'rri' }, // 1
  { name: 'add',  fmt: 'rrr' }, // 2
  { name: 'sub',  fmt: 'rrr' }, // 3
  { name: 'xori', fmt: 'rri' }, // 4
  { name: 'andi', fmt: 'rri' }, // 5
  { name: 'ori',  fmt: 'rri' }, // 6
  { name: 'slli', fmt: 'rri' }, // 7
  { name: 'srli', fmt: 'rri' }, // 8
  { name: 'xor',  fmt: 'rrr' }, // 9
  { name: 'and',  fmt: 'rrr' }, // 10
  { name: 'or',   fmt: 'rrr' }, // 11
  { name: 'lw',   fmt: 'ld'  }, // 12
  { name: 'sw',   fmt: 'st'  }, // 13
  { name: 'beq',  fmt: 'br'  }, // 14
  { name: 'bne',  fmt: 'br'  }, // 15
  { name: 'blt',  fmt: 'br'  }, // 16
  { name: 'bge',  fmt: 'br'  }, // 17
  { name: 'jal',  fmt: 'ri'  }, // 18
  { name: 'ret',  fmt: 'ret' }, // 19
  { name: 'lbu',  fmt: 'ld'  }, // 20
];

function parseFlexibleImm(raw) {
  const s = String(raw || '').trim().replace(/_/g, '');
  if (!s || s === '-' || s === '+' || s === '0x' || s === '0X' || s === '0b' || s === '0B') return null;
  let val = NaN;
  if (/^[+-]?0[xX][0-9a-fA-F]+$/.test(s)) {
    const neg = s.startsWith('-');
    val = parseInt(s.replace(/^[+-]?0[xX]/, ''), 16) * (neg ? -1 : 1);
  } else if (/^[+-]?0[bB][01]+$/.test(s)) {
    const neg = s.startsWith('-');
    val = parseInt(s.replace(/^[+-]?0[bB]/, ''), 2) * (neg ? -1 : 1);
  } else if (/^[+-]?\d+$/.test(s)) {
    val = parseInt(s, 10);
  }
  return Number.isFinite(val) ? (val | 0) : null;
}

function isPartialImmPrefix(raw) {
  const s = String(raw || '').trim();
  return s === '' || s === '-' || s === '+' || s === '0x' || s === '0X' || s === '0b' || s === '0B';
}

function getImmBounds(op, rid) {
  const bits = rid === 0 ? 1 : rid === 1 ? 4 : (rid >= 2 && rid <= 8) ? 8 : rid === 9 ? 16 : 32;
  const uMax = bits === 1 ? 1 : bits === 4 ? 15 : bits === 8 ? 255 : 2047;
  if (op === 7 || op === 8) {
    const maxS = Math.max(0, bits - 1);
    return { min: 0, max: maxS, label: `0–${maxS}`, hint: `shift 0–${maxS}` };
  }
  if (op === 4 || op === 5 || op === 6) {
    if (rid <= 3) {
      const hexMax = uMax.toString(16).toUpperCase();
      return { min: 0, max: uMax, label: `0–${uMax}`, hint: `0–${uMax} (0x0–0x${hexMax})` };
    }
    return { min: -2048, max: 2047, label: '-2048..2047', hint: '-2048..2047' };
  }
  if (op === 1) {
    if (rid <= 2) return { min: -uMax, max: uMax, label: `${-uMax}..${uMax}`, hint: `${-uMax}..${uMax}` };
    return { min: -2048, max: 2047, label: '-2048..2047', hint: '-2048..2047' };
  }
  if (op === 0) {
    if (rid <= 2) return { min: 0, max: uMax, label: `0–${uMax}`, hint: `0–${uMax}` };
    return { min: -2147483648, max: 4294967295, label: '32-bit int', hint: '32-bit integer' };
  }
  if (op === 14 || op === 15 || op === 16 || op === 17 || op === 18) {
    return { min: -64, max: 64, label: '-64..64', hint: 'offset -64..64' };
  }
  return { min: -2048, max: 2047, label: '-2048..2047', hint: '-2048..2047' };
}

function opUsesImm(op) {
  const m = MT_OP_META[op];
  return Boolean(m && (m.fmt === 'rri' || m.fmt === 'ri' || m.fmt === 'ld' || m.fmt === 'st' || m.fmt === 'br'));
}

const TUTOR_PRESETS = [
  { id: 'llamacpp', label: 'llama.cpp', url: 'http://localhost:8080/v1/chat/completions',  model: 'local' },
  { id: 'ollama',   label: 'Ollama',    url: 'http://localhost:11434/v1/chat/completions', model: 'llama3.2:3b' },
  { id: 'lmstudio', label: 'LM Studio', url: 'http://localhost:1234/v1/chat/completions',  model: 'local-model' },
];

function svgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** High-craft schematic SVG icon for each stage of the hardware progression tree (Bit -> ... -> CPU). */
function createHwStageSvg(rid, cls = 'rf-hw-svg') {
  const svg = svgEl('svg', { viewBox: '0 0 28 28', 'aria-hidden': 'true' });
  svg.setAttribute('class', cls);
  const stroke = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'square', 'stroke-linejoin': 'miter' };
  const thin = { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'square' };

  switch (rid) {
    case 0: // Bit (1x1 DRAM transistor-capacitor cell)
      svg.append(
        svgEl('path', { ...thin, d: 'M2 14h6M20 14h6M14 2v6M14 20v6' }),
        svgEl('rect', { ...stroke, x: 8, y: 8, width: 12, height: 12 }),
        svgEl('rect', { x: 11.5, y: 11.5, width: 5, height: 5, fill: 'currentColor' })
      );
      break;
    case 1: // Nibble (1x4 strip with 4 cells & pins)
      svg.append(
        svgEl('path', { ...thin, d: 'M6 5v3M11.3 5v3M16.7 5v3M22 5v3M6 20v3M11.3 20v3M16.7 20v3M22 20v3' }),
        svgEl('rect', { ...stroke, x: 3, y: 8, width: 22, height: 12 }),
        svgEl('path', { ...thin, d: 'M8.5 8v12M14 8v12M19.5 8v12' }),
        svgEl('rect', { x: 4.5, y: 11, width: 2.5, height: 6, fill: 'currentColor' }),
        svgEl('rect', { x: 15.5, y: 11, width: 2.5, height: 6, fill: 'currentColor' })
      );
      break;
    case 2: // Byte (8-bit 2x4 dual-row chip)
      svg.append(
        svgEl('path', { ...thin, d: 'M6 3v3M11.3 3v3M16.7 3v3M22 3v3M6 22v3M11.3 22v3M16.7 22v3M22 22v3' }),
        svgEl('rect', { ...stroke, x: 3, y: 6, width: 22, height: 16 }),
        svgEl('path', { ...thin, d: 'M3 14h22M8.5 6v16M14 6v16M19.5 6v16' }),
        svgEl('rect', { x: 4.5, y: 8, width: 2.5, height: 4, fill: 'currentColor' }),
        svgEl('rect', { x: 10, y: 16, width: 2.5, height: 4, fill: 'currentColor' }),
        svgEl('rect', { x: 21, y: 8, width: 2.5, height: 4, fill: 'currentColor' })
      );
      break;
    case 3: // Single Cell R/W (memory cell with load/store bus arrows)
      svg.append(
        svgEl('rect', { ...stroke, x: 5, y: 7, width: 12, height: 14 }),
        svgEl('rect', { x: 8, y: 10, width: 6, height: 8, fill: 'currentColor', 'fill-opacity': '0.35' }),
        svgEl('path', { ...stroke, d: 'M17 11h7M21.5 8.5L24 11l-2.5 2.5' }),
        svgEl('path', { ...stroke, d: 'M24 17h-7M19.5 14.5L17 17l2.5 2.5' })
      );
      break;
    case 4: // 4x4 Row Loop (4x4 DRAM grid with loop corner)
      svg.append(
        svgEl('path', { ...stroke, d: 'M4 4h11v9h9v11H4V4Z' }),
        svgEl('path', { ...thin, d: 'M4 13h11M9.5 4v20M15 18.5h9' }),
        svgEl('rect', { x: 18, y: 5, width: 6, height: 5, fill: 'currentColor', 'fill-opacity': '0.35' }),
        svgEl('rect', { ...thin, x: 18, y: 5, width: 6, height: 5 })
      );
      break;
    case 5: // L1 Framebuffer (16x16 display VRAM)
      svg.append(
        svgEl('rect', { ...stroke, x: 3, y: 4, width: 22, height: 16 }),
        svgEl('path', { ...stroke, d: 'M9 24h10M14 20v4' }),
        svgEl('rect', { x: 6, y: 7, width: 3.5, height: 3.5, fill: 'currentColor' }),
        svgEl('rect', { x: 12, y: 7, width: 4, height: 3.5, fill: 'currentColor', 'fill-opacity': '0.45' }),
        svgEl('rect', { x: 18.5, y: 7, width: 3.5, height: 3.5, fill: 'currentColor' }),
        svgEl('rect', { x: 9, y: 13, width: 10, height: 3.5, fill: 'currentColor' })
      );
      break;
    case 6: // Hole Page (8x8 bitmap matrix with X cutout)
      svg.append(
        svgEl('rect', { ...stroke, x: 3, y: 4, width: 22, height: 20 }),
        svgEl('path', { ...thin, d: 'M3 10.5h22M3 17.5h22M10 4v20M18 4v20' }),
        svgEl('path', { ...stroke, d: 'M11.5 12l5 4M16.5 12l-5 4' }),
        svgEl('rect', { x: 4.5, y: 5.5, width: 4, height: 3.5, fill: 'currentColor', 'fill-opacity': '0.5' }),
        svgEl('rect', { x: 19.5, y: 19, width: 4, height: 3.5, fill: 'currentColor', 'fill-opacity': '0.5' })
      );
      break;
    case 7: // Byte Shift Array (bit cells + right-shift chevron)
      svg.append(
        svgEl('rect', { ...stroke, x: 3, y: 5, width: 22, height: 18 }),
        svgEl('path', { ...stroke, d: 'M8 10l4 4-4 4M15 10l4 4-4 4' }),
        svgEl('path', { ...thin, d: 'M3 5h22M3 23h22' })
      );
      break;
    case 8: // Ring Buffer (circular index wrap)
      svg.append(
        svgEl('rect', { ...stroke, x: 4, y: 4, width: 20, height: 20 }),
        svgEl('rect', { ...stroke, x: 10, y: 10, width: 8, height: 8 }),
        svgEl('path', { ...thin, d: 'M14 4v6M14 18v6M4 14h6M18 14h6' }),
        svgEl('rect', { x: 19, y: 5.5, width: 3.5, height: 3.5, fill: 'currentColor' }),
        svgEl('rect', { x: 5.5, y: 19, width: 3.5, height: 3.5, fill: 'currentColor' })
      );
      break;
    case 9: // Spare-Row Remap (indirect table + jal helper)
      svg.append(
        svgEl('rect', { ...stroke, x: 3, y: 4, width: 10, height: 20 }),
        svgEl('path', { ...thin, d: 'M3 9h10M3 14h10M3 19h10' }),
        svgEl('rect', { ...stroke, x: 18, y: 6, width: 7, height: 16 }),
        svgEl('path', { ...thin, d: 'M18 11.5h7M18 16.5h7' }),
        svgEl('path', { ...stroke, d: 'M13 11.5h5M15.5 9l2.5 2.5-2.5 2.5' })
      );
      break;
    default: // 10: CPU Boot Core
      svg.append(
        svgEl('path', { ...thin, d: 'M9 2v3M14 2v3M19 2v3M9 23v3M14 23v3M19 23v3M2 9h3M2 14h3M2 19h3M23 9h3M23 14h3M23 19h3' }),
        svgEl('rect', { ...stroke, x: 5, y: 5, width: 18, height: 18 }),
        svgEl('polygon', { points: '15,8 10.5,14.5 14,14.5 13,20 17.5,13.5 14,13.5', fill: 'currentColor' })
      );
      break;
  }
  return svg;
}

function readStr(ex, len) {
  if (!len || !ex.mt_text_ptr) return '';
  return new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ex.mt_text_ptr(), len));
}

function loadSavedScripts() {
  try {
    const raw = localStorage.getItem(SCRIPTS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.scripts)) return parsed.scripts;
  } catch {}
  return [];
}

function toleranceLabel(tol) {
  if (tol <= 125) return 'Hard';
  if (tol <= 170) return 'Normal';
  if (tol <= 260) return 'Relaxed';
  return 'Easy';
}

const MT_REGS = {
  x0: 0, zero: 0, ra: 1, sp: 2, gp: 3, tp: 4,
  t0: 5, t1: 6, t2: 7, s0: 8, fp: 8, s1: 9,
  a0: 10, a1: 11, a2: 12, a3: 13, a4: 14, a5: 15, a6: 16, a7: 17,
  s2: 18, s3: 19, s4: 20, s5: 21, s6: 22, s7: 23, s8: 24, s9: 25, s10: 26, s11: 27,
  t3: 28, t4: 29, t5: 30, t6: 31,
};
for (let i = 0; i < 32; i++) MT_REGS['x' + i] = i;

const MT_MMIO = {
  BAD: 0, GOOD: 4, ROW: 8, ROWS: 12, PARITY: 16, HOLE: 20, REMAP: 24, STRIDE: 28,
};

function parseIntLit(tok) {
  if (tok == null) return NaN;
  const s = tok.trim();
  if (/^-?0b[01_]+$/i.test(s)) {
    const neg = s.startsWith('-');
    const v = parseInt(s.replace(/^-?0b/i, '').replace(/_/g, ''), 2);
    return neg ? -v : v;
  }
  if (/^-?0x[0-9a-f_]+$/i.test(s)) {
    const neg = s.startsWith('-');
    const v = parseInt(s.replace(/^-?0x/i, '').replace(/_/g, ''), 16);
    return neg ? -v : v;
  }
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  return NaN;
}

function parseMtReg(tok) {
  if (!tok) return -1;
  const k = tok.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(MT_REGS, k) ? MT_REGS[k] : -1;
}

function parseMtMemArg(tok) {
  const m = tok && tok.trim().match(/^([^(]+)\(([^)]+)\)$/);
  if (!m) return null;
  const offRaw = m[1].trim();
  const base = parseMtReg(m[2]);
  if (base < 0) return null;
  const upper = offRaw.toUpperCase();
  const imm = Object.prototype.hasOwnProperty.call(MT_MMIO, upper) ? MT_MMIO[upper] : parseIntLit(offRaw);
  if (Number.isNaN(imm)) return null;
  return { base, imm };
}

function parseMtAsmLine(rawLine) {
  const clean = rawLine.replace(/[#;].*$/, '').replace(/^\s*\d+\.\s*/, '').trim();
  if (!clean) return { empty: true };
  const parts = clean.split(/[\s,]+/).filter(Boolean);
  const op = parts[0].toLowerCase();
  const a = parts.slice(1);
  if (op === 'nop') return { op: 1, rd: 0, rs1: 0, rs2: 0, imm: 0 };
  if (op === 'ret') return { op: 19, rd: 0, rs1: 1, rs2: 0, imm: 0 };
  if (op === 'li') {
    const rd = parseMtReg(a[0]), imm = parseIntLit(a[1]);
    if (rd < 0 || Number.isNaN(imm)) return { error: 'Use: li rd, imm' };
    return { op: 0, rd, rs1: 0, rs2: 0, imm };
  }
  const immOps = { addi: 1, xori: 4, andi: 5, ori: 6, slli: 7, srli: 8 };
  if (op in immOps) {
    const rd = parseMtReg(a[0]), rs1 = parseMtReg(a[1]), imm = parseIntLit(a[2]);
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} rd, rs1, imm` };
    return { op: immOps[op], rd, rs1, rs2: 0, imm };
  }
  const rOps = { add: 2, sub: 3, xor: 9, and: 10, or: 11 };
  if (op in rOps) {
    const rd = parseMtReg(a[0]), rs1 = parseMtReg(a[1]), rs2 = parseMtReg(a[2]);
    if (rd < 0 || rs1 < 0 || rs2 < 0) return { error: `Use: ${op} rd, rs1, rs2` };
    return { op: rOps[op], rd, rs1, rs2, imm: 0 };
  }
  if (op === 'lw') {
    const rd = parseMtReg(a[0]), mem = parseMtMemArg(a[1]);
    if (rd < 0 || !mem) return { error: 'Use: lw rd, 0(a0)' };
    return { op: 12, rd, rs1: mem.base, rs2: 0, imm: mem.imm };
  }
  if (op === 'lbu') {
    const rd = parseMtReg(a[0]), mem = parseMtMemArg(a[1]);
    if (rd < 0 || !mem) return { error: 'Use: lbu rd, 0(a1)' };
    return { op: 20, rd, rs1: mem.base, rs2: 0, imm: mem.imm };
  }
  if (op === 'sw') {
    const rs2 = parseMtReg(a[0]), mem = parseMtMemArg(a[1]);
    if (rs2 < 0 || !mem) return { error: 'Use: sw rs2, 0(a0)' };
    return { op: 13, rd: 0, rs1: mem.base, rs2, imm: mem.imm };
  }
  const brOps = { beq: 14, bne: 15, blt: 16, bge: 17 };
  if (op in brOps) {
    const rs1 = parseMtReg(a[0]), rs2 = parseMtReg(a[1]), imm = parseIntLit(a[2]);
    if (rs1 < 0 || rs2 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} rs1, rs2, offset` };
    return { op: brOps[op], rd: 0, rs1, rs2, imm };
  }
  if (op === 'jal') {
    if (a.length === 1) {
      const imm = parseIntLit(a[0]);
      if (Number.isNaN(imm)) return { error: 'Use: jal rd, offset' };
      return { op: 18, rd: 1, rs1: 0, rs2: 0, imm };
    }
    const rd = parseMtReg(a[0]), imm = parseIntLit(a[1]);
    if (rd < 0 || Number.isNaN(imm)) return { error: 'Use: jal rd, offset' };
    return { op: 18, rd, rs1: 0, rs2: 0, imm };
  }
  if (op === 'jalr') {
    const rd = a.length >= 2 ? parseMtReg(a[0]) : 0;
    const rs1 = a.length >= 2 ? parseMtReg(a[1]) : parseMtReg(a[0]);
    const imm = a.length >= 3 ? parseIntLit(a[2]) : 0;
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: 'Use: jalr x0, ra, 0 (or ret)' };
    return { op: 19, rd, rs1, rs2: 0, imm };
  }
  return { error: `Unknown op "${parts[0]}"` };
}

export function createMemTreeController({
  ex,
  telemetry,
  aiBridge,
  onBytesChanged,
  onRegionRepaired,
  onRegionSelected,
  onOpenHwModal,
  onQuizOpenChange,
  onRegionRunState,
  onProgramExecuted,
  onCoachRun,
  onCoachPurchase,
  onCoachRegion,
}) {
  const emit = (kind, data) => { if (telemetry) telemetry.emit(kind, data); };
  const win = document.getElementById('rf-screen-map') || document.getElementById('rf-win-memtree');
  const treeListEl = document.getElementById('rf-mt-tree');
  const hwBoardHostEl = document.getElementById('rf-hw-board-svg-host');
  const hwBoardCountEl = document.getElementById('rf-hw-board-count');
  const hwBoardCapEl = document.getElementById('rf-hw-board-caption');
  const addrInputEl = document.getElementById('rf-mt-addr');
  const addrFieldsEl = document.getElementById('rf-mt-fields');
  const decodeStripEl = document.getElementById('rf-mt-decode-strip');
  const regionBoxEl = document.getElementById('rf-mt-region');
  const hwStripEl = document.getElementById('rf-hw-strip');
  const hwSandboxEl = document.getElementById('rf-hw-sandbox');
  const hwTutorBoxEl = document.getElementById('rf-hw-tutor-box');
  const hwTutorBtn = document.getElementById('rf-hw-tutor-btn');
  const hwAlertsBtn = document.getElementById('rf-hw-alerts-btn');
  const hwAlertsLbl = document.getElementById('rf-hw-alerts-lbl');
  const hwAlertsBadge = document.getElementById('rf-hw-alerts-badge');
  const hwAlertsPop = document.getElementById('rf-hw-alerts-pop');
  const hwAlertsClose = document.getElementById('rf-hw-alerts-close');
  const hwAlertsList = document.getElementById('rf-hw-alerts-list');
  const hwModalEl = document.getElementById('rf-hw-modal');
  const hwViewModeBtn = document.getElementById('rf-hw-view-mode');
  const hwModalIcEl = document.getElementById('rf-hw-modal-ic');
  const hwModalTitleEl = document.getElementById('rf-hw-modal-title');
  const hwStageStripEl = document.getElementById('rf-hw-stage-strip');
  const hwPrevBtn = document.getElementById('rf-hw-prev');
  const hwNextBtn = document.getElementById('rf-hw-next');
  const CLEAN_VIEW_STORAGE_KEY = 'burnout_hw_clean_view';
  let hwCleanView = (() => {
    try { return localStorage.getItem(CLEAN_VIEW_STORAGE_KEY) !== '0'; } catch { return true; }
  })();
  let hwCleanHintOpen = false;
  let hwCleanTutorOpen = false;
  let hwCleanLastRid = -1;
  const syncHwViewMode = () => {
    if (hwModalEl) {
      hwModalEl.classList.toggle('is-clean-view', hwCleanView);
      hwModalEl.classList.toggle('is-tutor-open', hwCleanTutorOpen);
    }
    if (hwViewModeBtn) {
      hwViewModeBtn.textContent = hwCleanView ? '⊞ Full' : '⊟ Clean';
      hwViewModeBtn.setAttribute('aria-pressed', hwCleanView ? 'true' : 'false');
      hwViewModeBtn.title = hwCleanView
        ? 'Switch to Full modal view (all panels expanded)'
        : 'Switch to Clean view (compact single-screen layout)';
    }
    if (hwTutorBtn) {
      hwTutorBtn.classList.toggle('is-active', hwCleanView && hwCleanTutorOpen);
      hwTutorBtn.setAttribute('aria-expanded', (!hwCleanView || hwCleanTutorOpen) ? 'true' : 'false');
    }
  };
  if (hwViewModeBtn) {
    hwViewModeBtn.addEventListener('click', () => {
      hwCleanView = !hwCleanView;
      try { localStorage.setItem(CLEAN_VIEW_STORAGE_KEY, hwCleanView ? '1' : '0'); } catch {}
      syncHwViewMode();
    });
  }
  syncHwViewMode();
  const bytesBadgeEl = document.getElementById('rf-mt-bytes');
  const decodeAnimBtn = document.getElementById('rf-mt-anim-btn');
  const addrDetailsEl = document.getElementById('rf-mt-addr-details');
  const addrPreviewEl = document.getElementById('rf-mt-addr-preview');

  // Rule 3: Difficulty Tolerance Slider
  const tolSliderEl = document.getElementById('rf-tol-slider');
  const tolValEl = document.getElementById('rf-tol-val');
  const tolStopBtns = Array.from(document.querySelectorAll('.mt-tol-stop'));

  // Always-visible Next-Goal Strip & Resource Counters
  const ngRegionBtn = document.getElementById('rf-ng-region-btn');
  const ngTitleEl = document.getElementById('rf-ng-title');
  const ngBudgetEl = document.getElementById('rf-ng-budget-txt');
  const ngBudgetProg = document.getElementById('rf-ng-budget-prog');
  const ngUnlockBtn = document.getElementById('rf-ng-unlock-btn');
  const ngUnlockEl = document.getElementById('rf-ng-unlock-txt');
  const ngUnlockProg = document.getElementById('rf-ng-unlock-prog');
  const hudBytesEl = document.getElementById('rf-bank-hud');
  const hudUpgBtn = document.getElementById('rf-upg-btn');
  const hudRegionsEl = document.getElementById('rf-alive');
  const hudParEl = document.getElementById('rf-par');

  // Earnings Upgrades Panel (Rule 4)
  const unlocksGridEl = document.getElementById('rf-unlocks-grid');
  const unlocksBytesEl = document.getElementById('rf-unlocks-bytes');

  // Course Suggestion Card
  const suggestEl = document.getElementById('rf-course-suggest');

  if ((!win && !regionBoxEl) || !ex || typeof ex.mt_w_init !== 'function') {
    return {
      render() {},
      selectNode() {},
      runCurrentProgram() {},
      clearCurrentProgram() {},
      stepSandbox() {},
      resetSandboxTrace() {},
      getActiveRegion: () => 0,
      setTolerance() {},
      openCourseChapter() {},
      syncExternalBytes() {},
      getRecoveredBytes: () => 0,
    };
  }

  ex.mt_w_init();

  const courseModal = createCourseModal({
    rfEx: ex,
    telemetry,
    onVisibilityChange: onQuizOpenChange,
    onChapterCompleted: () => {
      dismissedSuggest.clear();
      dismissedMissingInsn.clear();
      saveState();
      render();
    },
  });

  // Sync previously completed chapters from shared localStorage (both lesson + quiz)
  for (const ch of loadDoneChapters()) {
    ex.mt_w_complete_chapter(ch);
    if (ex.mt_w_pass_chapter_quiz) ex.mt_w_pass_chapter_quiz(ch);
  }

  let zoomedRow = -1;
  let decodeStep = -1;
  let decodeTimer = null;
  let currentAddr = 0x00000000;
  let lastRunMsg = '';
  let lastRunTone = '';
  let lastLoopHint = false;
  let mtInsertAt = -1;
  let showAllOps = false;
  let activePcLine = 0;
  let pcSweepTimer = 0;
  let sandboxStepIdx = -1; // -1 = show final state after executing program; >=0 = inspect specific step
  const hwAsmHost = h('div', 'asm-env-host');
  const hwAsm = mountAsmCanvas(hwAsmHost, {
    onTraceSelect(idx) {
      stopPcSweep();
      sandboxStepIdx = idx;
      const rid = ex.mt_w_active_region();
      const sim = simulateRegionTrace(rid);
      if (sim.trace[idx]) activePcLine = sim.trace[idx].pc;
      applyPcHighlightDom();
      renderHwSandbox();
    },
  });
  let pendingFocusImmIdx = -1;
  let hwAlertsOpen = false;
  let lastAlertRid = -1;
  const hwAlertsData = { missing: null, runNotice: null, verdict: null };
  const invalidImmErrors = new Map(); // lineIdx -> { raw, badge, msg }

  function onProgramMutated() {
    const hadPending = !!pendingAdvance;
    pendingAdvance = null;
    lastRunMsg = '';
    lastLoopHint = false;
    hwAlertsData.runNotice = null;
    sandboxStepIdx = -1;
    if (hwAlertsOpen) setHwAlertsOpen(false);
    if (hadPending) renderHwModalHeader();
  }

  function clearProgState() {
    onProgramMutated();
    stopPcSweep();
    activePcLine = 0;
    mtInsertAt = -1;
    showAllOps = false;
    invalidImmErrors.clear();
    ex.mt_w_prog_clear();
  }

  function stopPcSweep() {
    if (pcSweepTimer) {
      clearTimeout(pcSweepTimer);
      pcSweepTimer = 0;
    }
  }

  function applyPcHighlightDom() {
    if (!regionBoxEl) return;
    const rows = regionBoxEl.querySelectorAll('.mt-prog-list > .mt-prog-line');
    rows.forEach((row, idx) => {
      row.classList.toggle('is-pc', idx === activePcLine);
    });
  }

  function sweepActivePc(lineCount) {
    stopPcSweep();
    if (lineCount <= 0) {
      activePcLine = 0;
      return;
    }
    activePcLine = 0;
    applyPcHighlightDom();
    if (lineCount === 1) return;
    let idx = 0;
    const stepNext = () => {
      idx++;
      if (idx >= lineCount) {
        pcSweepTimer = 0;
        return;
      }
      activePcLine = idx;
      applyPcHighlightDom();
      pcSweepTimer = setTimeout(stepNext, 95);
    };
    pcSweepTimer = setTimeout(stepNext, 95);
  }
  let mtTextMode = false;
  let pendingAdvance = null;
  let dismissedSuggest = new Set();
  let dismissedMissingInsn = new Set();
  let freshBootPromptDismissed = false;

  function loadSave() {
    try {
      const raw = localStorage.getItem(MT_SAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.tolerance === 'number' && ex.mt_w_tolerance_set) {
        ex.mt_w_tolerance_set(saved.tolerance >>> 0);
      }
      if (typeof saved.lessonDoneMask === 'number' && ex.mt_w_complete_lesson) {
        for (let g = 0; g < 8; g++) {
          if ((saved.lessonDoneMask >>> g) & 1) ex.mt_w_complete_lesson(g);
        }
      }
      if (typeof saved.quizPassedMask === 'number' && ex.mt_w_pass_quiz) {
        for (let g = 0; g < 8; g++) {
          if ((saved.quizPassedMask >>> g) & 1) ex.mt_w_pass_quiz(g);
        }
      }
      // Migrate legacy 11-stage saves (schemaVersion < 4) into the 14-stage smooth ramp
      const isLegacyV3 = (saved.schemaVersion | 0) < 4;
      let repMask = (typeof saved.repairedMask === 'number') ? (saved.repairedMask >>> 0) : 0;
      let powMask = (typeof saved.poweredMask === 'number') ? (saved.poweredMask >>> 0) : 1;
      let selReg = (typeof saved.selectedRegion === 'number') ? (saved.selectedRegion | 0) : 0;
      if (isLegacyV3 && (repMask !== 0 || powMask > 1)) {
        const oldToNew = [0, 1, 2, 4, 7, 9, 10, 8, 11, 12, 13];
        let newRep = 0;
        for (let o = 0; o < oldToNew.length; o++) {
          if ((repMask >>> o) & 1) newRep |= (1 << oldToNew[o]);
        }
        // Power every stage up through the highest reached + next unrepaired stage
        let newPow = 1 | newRep;
        let firstUnrep = MT_REPAIR_REGIONS;
        for (let r = 0; r < MT_REPAIR_REGIONS; r++) {
          if (((newRep >>> r) & 1) === 0) { firstUnrep = r; break; }
          newPow |= (1 << (r + 1));
        }
        for (let r = 0; r <= firstUnrep && r < MT_TOTAL_REGIONS; r++) newPow |= (1 << r);
        if ((newRep >>> 4) & 1) newPow |= (1 << 5); // if DRAM_CFG was already done, unlock DRAM_PAIR too
        repMask = newRep >>> 0;
        powMask = newPow >>> 0;
        selReg = firstUnrep < MT_TOTAL_REGIONS ? firstUnrep : 0;
      }
      if (typeof saved.repairedMask === 'number' && typeof saved.recoveredBytes === 'number') {
        ex.mt_w_set_state(repMask, saved.recoveredBytes >>> 0);
      }
      if (typeof saved.poweredMask === 'number' && ex.mt_w_set_powered_mask) {
        ex.mt_w_set_powered_mask((powMask | repMask | 1) >>> 0);
      }
      const upgArr = Array.isArray(saved.upgrades) ? saved.upgrades : saved.unlocks;
      if (Array.isArray(upgArr)) {
        const cnt = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
        for (let u = 0; u < upgArr.length && u < cnt; u++) {
          const target = upgArr[u] | 0;
          for (let k = 0; k < target; k++) {
            const curB = ex.mt_w_recovered_bytes();
            const cost = ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(u) : ex.mt_w_unlock_cost(u);
            if (curB < cost) ex.mt_w_set_bytes(cost);
            if (ex.mt_w_buy_upgrade) ex.mt_w_buy_upgrade(u);
            else ex.mt_w_buy_unlock(u);
            if (curB < cost) ex.mt_w_set_bytes(curB);
          }
        }
      }
      if (!isLegacyV3 && Array.isArray(saved.quizSteps) && ex.mt_w_set_quiz_step) {
        for (let r = 0; r < saved.quizSteps.length && r < MT_TOTAL_REGIONS; r++) {
          ex.mt_w_set_quiz_step(r, saved.quizSteps[r] | 0);
        }
      }
      if (typeof saved.selectedRegion === 'number') {
        ex.mt_w_select_region(Math.max(0, Math.min(MT_TOTAL_REGIONS - 1, selReg)));
      }
      if (saved.repairedMask > 0) freshBootPromptDismissed = true;
    } catch {}
  }

  function saveState() {
    try {
      const upgrades = [];
      const uCnt = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
      for (let u = 0; u < uCnt; u++) {
        upgrades.push(ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u));
      }
      const quizSteps = [];
      if (ex.mt_w_quiz_step) {
        for (let r = 0; r < MT_TOTAL_REGIONS; r++) quizSteps.push(ex.mt_w_quiz_step(r));
      }
      saveKey(MT_SAVE_KEY, {
        schemaVersion: 4,
        tolerance: ex.mt_w_tolerance_get ? (ex.mt_w_tolerance_get() >>> 0) : 150,
        lessonDoneMask: ex.mt_w_lesson_done_mask ? (ex.mt_w_lesson_done_mask() >>> 0) : 1,
        quizPassedMask: ex.mt_w_quiz_passed_mask ? (ex.mt_w_quiz_passed_mask() >>> 0) : 1,
        repairedMask: ex.mt_w_repaired_mask() >>> 0,
        poweredMask: (ex.mt_w_powered_mask ? ex.mt_w_powered_mask() : 1) >>> 0,
        recoveredBytes: ex.mt_w_recovered_bytes() >>> 0,
        selectedRegion: ex.mt_w_active_region() >>> 0,
        upgrades,
        quizSteps,
      });
      queueCloudSave();
    } catch {}
  }

  function hex32(v, digits = 8) {
    return '0x' + ((v >>> 0).toString(16).toUpperCase().padStart(digits, '0'));
  }

  function binStr(v, bits) {
    let s = '';
    for (let i = bits - 1; i >= 0; i--) s += ((v >>> i) & 1) ? '1' : '0';
    return s;
  }

  function fmtStageShort(v, bits) {
    const u = bits >= 32 ? (v >>> 0) : ((v >>> 0) & ((1 << bits) - 1));
    if (bits === 1) return String(u & 1);
    if (bits === 4) return `0x${u.toString(16).toUpperCase()}`;
    if (bits === 8) return hex32(u, 2);
    return hex32(u, Math.max(1, Math.ceil(bits / 4)));
  }

  function fmtStageVal(v, bits) {
    const u = bits >= 32 ? (v >>> 0) : ((v >>> 0) & ((1 << bits) - 1));
    if (bits === 1) return `${u & 1}`;
    if (bits === 4) return `${binStr(u, 4)} (0x${u.toString(16).toUpperCase()})`;
    if (bits === 8) return hex32(u, 2);
    return hex32(u, Math.max(1, Math.ceil(bits / 4)));
  }

  function countRepaired10() {
    const mask = ex.mt_w_repaired_mask() >>> 0;
    let c = 0;
    for (let r = 0; r < MT_REPAIR_REGIONS; r++) if ((mask >>> r) & 1) c++;
    return c;
  }

  function countStars10() {
    const mask = ex.mt_w_star_mask ? (ex.mt_w_star_mask() >>> 0) : 0;
    let c = 0;
    for (let r = 0; r < MT_REPAIR_REGIONS; r++) if ((mask >>> r) & 1) c++;
    return c;
  }

  function findNextUpgrade() {
    const n = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
    for (let u = 0; u < n; u++) {
      const lvl = ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u);
      const mx = ex.mt_w_upgrade_max ? ex.mt_w_upgrade_max(u) : ex.mt_w_unlock_max(u);
      if (lvl < mx) {
        const p = ex.mt_w_upgrade_parent ? ex.mt_w_upgrade_parent(u) : ex.mt_w_unlock_parent(u);
        const pLvl = p < 0 ? 1 : (ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(p) : ex.mt_w_unlock_lvl(p));
        if (p < 0 || pLvl > 0) return u;
      }
    }
    return -1;
  }

  function renderToleranceBar() {
    if (!ex.mt_w_tolerance_get) return;
    const tol = ex.mt_w_tolerance_get() >>> 0;
    const multX100 = ex.mt_w_diff_mult ? ex.mt_w_diff_mult() : 150;
    const multTxt = (multX100 / 100).toFixed(1);
    if (tolSliderEl && Number(tolSliderEl.value) !== tol) {
      tolSliderEl.value = String(tol);
    }
    if (tolValEl) {
      tolValEl.textContent = `${toleranceLabel(tol)} ${tol}% · ${multTxt}× B`;
    }
    for (const btn of tolStopBtns) {
      const stopVal = Number(btn.dataset.tol);
      btn.classList.toggle('is-on', stopVal === tol);
    }
  }

  function setTolerance(tol) {
    if (!ex.mt_w_tolerance_set) return;
    const clamped = ex.mt_w_tolerance_set(tol >>> 0);
    emit('tolerance_change', { tolerance: clamped, diffMultX100: ex.mt_w_diff_mult ? ex.mt_w_diff_mult() : 150 });
    saveState();
    render();
  }

  if (tolSliderEl) {
    tolSliderEl.addEventListener('input', () => setTolerance(Number(tolSliderEl.value)));
  }
  for (const btn of tolStopBtns) {
    btn.addEventListener('click', () => setTolerance(Number(btn.dataset.tol)));
  }

  function renderNextGoalStrip() {
    const rid = ex.mt_w_active_region();
    const title = readStr(ex, ex.mt_w_reg_title(rid));
    const budgetSize = ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(rid) : ex.mt_w_reg_budget(rid);
    const parSize = ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(rid) : ex.mt_w_reg_par(rid);
    const pLen = ex.mt_w_prog_len();
    const bytes = ex.mt_w_recovered_bytes();
    const fixed = countRepaired10();
    const stars = countStars10();
    const isPowered = rid >= 10 || !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1;
    const qStep = ex.mt_w_quiz_step ? ex.mt_w_quiz_step(rid) : 0;
    const qTot = ex.mt_w_quiz_total ? ex.mt_w_quiz_total(rid) : 1;
    const qTag = (rid < MT_REPAIR_REGIONS && qTot > 1 && !ex.mt_w_is_repaired(rid)) ? ` · Q${Math.min(qStep + 1, qTot)}/${qTot}` : '';

    if (ngTitleEl) {
      ngTitleEl.textContent = rid < MT_REPAIR_REGIONS
        ? (isPowered ? `${title}${qTag}` : `Repair R${rid - 1} to power ${title}`)
        : `CPU Boot (${fixed}/${MT_REPAIR_REGIONS})`;
    }
    if (ngRegionBtn) {
      ngRegionBtn.title = rid < MT_REPAIR_REGIONS
        ? `${title} · size ${pLen}/${budgetSize} · par ${parSize} · ★ ${stars}/${MT_REPAIR_REGIONS}`
        : `Final: CPU Boot Core (${fixed}/${MT_REPAIR_REGIONS} regions repaired)`;
    }
    if (ngBudgetEl) {
      ngBudgetEl.textContent = rid < MT_REPAIR_REGIONS
        ? `${pLen}/${budgetSize} · par ${parSize}`
        : `${fixed}/${MT_REPAIR_REGIONS} · ★${stars}`;
    }
    if (ngBudgetProg) {
      if (rid < MT_REPAIR_REGIONS) {
        ngBudgetProg.max = Math.max(1, budgetSize);
        ngBudgetProg.value = Math.min(pLen, budgetSize);
      } else {
        ngBudgetProg.max = 10;
        ngBudgetProg.value = fixed;
      }
    }

    const nextU = findNextUpgrade();
    if (nextU >= 0) {
      const cost = ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(nextU) : ex.mt_w_unlock_cost(nextU);
      const uName = readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(nextU) : ex.mt_w_unlock_name(nextU));
      const isReady = bytes >= cost;
      if (ngUnlockEl) {
        ngUnlockEl.textContent = isReady
          ? `Ready: ${uName} (${cost} B)`
          : `${uName} · ${bytes}/${cost} B`;
      }
      if (ngUnlockBtn) {
        ngUnlockBtn.classList.toggle('is-ready', isReady);
        ngUnlockBtn.title = isReady
          ? `Optional earnings boost ready: ${uName} (${cost} B)`
          : `Optional earnings boost: ${uName} (${bytes}/${cost} B)`;
      }
      document.getElementById('rf-dock-unlocks')?.classList.toggle('has-ready', isReady);
      if (ngUnlockProg) {
        ngUnlockProg.max = Math.max(1, cost);
        ngUnlockProg.value = Math.min(bytes, cost);
      }
    } else {
      if (ngUnlockEl) ngUnlockEl.textContent = 'All upgrades maxed';
      if (ngUnlockBtn) ngUnlockBtn.classList.remove('is-ready');
      if (ngUnlockProg) { ngUnlockProg.max = 1; ngUnlockProg.value = 1; }
    }

    if (hudBytesEl) hudBytesEl.textContent = `${bytes} B`;
    if (hudUpgBtn) hudUpgBtn.textContent = `${bytes} B`;
    if (hudRegionsEl) hudRegionsEl.textContent = `${fixed}/${MT_REPAIR_REGIONS}`;
    if (hudParEl) {
      const bestSz = ex.mt_w_best_size ? ex.mt_w_best_size(rid) : 0;
      hudParEl.textContent = bestSz ? `${bestSz}/${parSize}★` : `${pLen}/${budgetSize}`;
    }
    if (bytesBadgeEl) bytesBadgeEl.textContent = `${bytes} B · ${fixed}/${MT_REPAIR_REGIONS} · ★${stars}`;
    if (unlocksBytesEl) unlocksBytesEl.textContent = `${bytes} B`;
  }

  function renderCourseSuggestion() {
    if (!suggestEl) return;
    const rid = ex.mt_w_active_region();
    if (rid >= 10) { suggestEl.hidden = true; return; }
    const streak = ex.mt_w_over_streak(rid);
    const ch = ex.mt_w_reg_chapter(rid);
    const puz = ex.mt_w_reg_lesson(rid);
    const insn = readStr(ex, ex.mt_w_reg_insn(rid));
    const isFresh = countRepaired10() === 0 && !freshBootPromptDismissed;

    const showAfter3 = streak >= 3;
    const showFresh = isFresh && !ex.mt_w_chapter_done(0);

    if (!showFresh && !showAfter3) {
      suggestEl.hidden = true;
      return;
    }

    suggestEl.hidden = false;
    suggestEl.replaceChildren();
    let msg = '';
    let targetCh = ch;
    let targetPuz = puz;
    if (showAfter3) {
      msg = `Over size budget ${streak}×? The ${courseModal.getChapterName(ch)} lesson walks through ${insn}, or adjust Difficulty Tolerance above.`;
    } else {
      msg = 'New here? Take the quick 2-min Boot Camp (Ch 0) before your first repair, or jump straight in.';
      targetCh = 0;
      targetPuz = 5;
    }

    const txt = h('span', 'mt-suggest-txt', msg);
    const takeBtn = h('button', 'rf-btn rf-primary rf-pill', '📖 Take lesson');
    takeBtn.type = 'button';
    takeBtn.addEventListener('click', () => courseModal.openChapter(targetCh, targetPuz, showAfter3 ? stageFocusOp(rid) : ''));

    const skipBtn = h('button', 'rf-sbtn', 'Try anyway');
    skipBtn.type = 'button';
    skipBtn.addEventListener('click', () => {
      if (isFresh) freshBootPromptDismissed = true;
      dismissedSuggest.add(`r${rid}`);
      suggestEl.hidden = true;
      emit('course_suggest_dismiss', { rid, chapter: targetCh });
    });

    const btns = h('div', 'mt-suggest-btns');
    btns.append(takeBtn, skipBtn);
    suggestEl.append(txt, btns);
  }

  function renderUnlockTree() {
    if (!unlocksGridEl) return;
    unlocksGridEl.replaceChildren();
    const n = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
    const bytes = ex.mt_w_recovered_bytes();

    for (let u = 0; u < n; u++) {
      const parent = ex.mt_w_upgrade_parent ? ex.mt_w_upgrade_parent(u) : ex.mt_w_unlock_parent(u);
      const lvl = ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u);
      const maxLvl = ex.mt_w_upgrade_max ? ex.mt_w_upgrade_max(u) : ex.mt_w_unlock_max(u);
      const cost = ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(u) : ex.mt_w_unlock_cost(u);
      const icon = readStr(ex, ex.mt_w_upgrade_icon ? ex.mt_w_upgrade_icon(u) : ex.mt_w_unlock_icon(u));
      const name = readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(u) : ex.mt_w_unlock_name(u));
      const desc = readStr(ex, ex.mt_w_upgrade_desc ? ex.mt_w_upgrade_desc(u) : ex.mt_w_unlock_desc(u));
      const pLvl = parent < 0 ? 1 : (ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(parent) : ex.mt_w_unlock_lvl(parent));
      const parentMet = parent < 0 || pLvl > 0;
      const canBuy = (ex.mt_w_can_buy_upgrade ? ex.mt_w_can_buy_upgrade(u) : ex.mt_w_can_buy_unlock(u)) === 1;
      const maxed = lvl >= maxLvl;

      const card = h(
        'div',
        'mt-ul-card' +
          (maxed ? ' is-done' : '') +
          (!parentMet ? ' is-locked' : '') +
          (canBuy ? ' is-ready' : '')
      );
      const top = h('div', 'mt-ul-top');
      top.append(
        h('strong', '', `${icon} ${name}`),
        h('span', 'mt-ul-lvl mono', `${lvl}/${maxLvl}`)
      );
      card.append(top, h('div', 'mt-ul-desc', desc));

      const foot = h('div', 'mt-ul-foot');
      if (!parentMet) {
        const pName = readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(parent) : ex.mt_w_unlock_name(parent));
        foot.append(h('span', 'mt-ul-need', `Needs ${pName}`));
      } else if (maxed) {
        foot.append(h('span', 'mt-ul-done mono', '✓ Maxed'));
      } else {
        const buyBtn = h('button', 'rf-btn rf-pill' + (canBuy ? ' rf-primary' : ''), `${cost} B`);
        buyBtn.type = 'button';
        buyBtn.disabled = !canBuy;
        buyBtn.title = canBuy ? `Buy ${name} for ${cost} B (earnings boost only)` : `Need ${cost - bytes} more B`;
        buyBtn.addEventListener('click', () => {
          const ok = ex.mt_w_buy_upgrade ? ex.mt_w_buy_upgrade(u) : ex.mt_w_buy_unlock(u);
          if (ok) {
            emit('upgrade_buy', { id: u, name, cost, bytesLeft: ex.mt_w_recovered_bytes() });
            saveState();
            if (onCoachPurchase) onCoachPurchase(u, cost);
            if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
            render();
          }
        });
        foot.append(buyBtn);
      }

      card.appendChild(foot);
      unlocksGridEl.appendChild(card);
    }
  }

  function renderAddressDecode(addr) {
    currentAddr = addr >>> 0;
    if (addrInputEl && document.activeElement !== addrInputEl) {
      addrInputEl.value = hex32(currentAddr, 5);
    }
    const ch = ex.mt_w_addr_field(currentAddr, 0);
    const rank = ex.mt_w_addr_field(currentAddr, 1);
    const bank = ex.mt_w_addr_field(currentAddr, 2);
    const row = ex.mt_w_addr_field(currentAddr, 3);
    const col = ex.mt_w_addr_field(currentAddr, 4);

    if (addrPreviewEl) {
      addrPreviewEl.textContent = `${hex32(currentAddr, 5)} · CH${ch} B${bank} R${row} C${col}`;
    }

    if (addrFieldsEl) {
      addrFieldsEl.replaceChildren();
      const fields = [
        { cls: 'mt-f-ch',   lbl: 'CH[16]',     val: String(ch),  op: 'srli 16 · andi 1' },
        { cls: 'mt-f-rank', lbl: 'RANK[15]',   val: String(rank),op: 'srli 15 · andi 1' },
        { cls: 'mt-f-bank', lbl: 'BANK[13:12]',val: String(bank),op: 'srli 12 · andi 3' },
        { cls: 'mt-f-row',  lbl: 'ROW[11:5]',  val: String(row), op: 'srli 5 · andi 127' },
        { cls: 'mt-f-col',  lbl: 'COL[4:0]',   val: String(col), op: 'andi 31' },
      ];
      fields.forEach((f, idx) => {
        const pill = h('span', 'mt-field-pill ' + f.cls + (decodeStep === idx ? ' is-active' : ''));
        pill.append(h('small', '', f.lbl), h('strong', 'mono', f.val));
        pill.title = f.op;
        addrFieldsEl.appendChild(pill);
      });
    }

    if (decodeStripEl) {
      const pathStr = readStr(ex, ex.mt_w_decode_path(currentAddr));
      const ids = pathStr ? pathStr.split(',').map(Number) : [];
      const names = ids.map((id) => readStr(ex, ex.mt_w_node_name(id)));
      const ops = [
        `srli t0, a0, 16; andi t0, t0, 1  # CH=${ch}`,
        `srli t0, a0, 15; andi t0, t0, 1  # RANK=${rank}`,
        `srli t0, a0, 12; andi t0, t0, 3  # BANK=${bank}`,
        `srli t0, a0, 5;  andi t0, t0, 127 # ROW=${row}`,
        `andi t0, a0, 31                  # COL=${col}`,
      ];
      decodeStripEl.replaceChildren();
      const line = decodeStep >= 0 && decodeStep < ops.length ? ops[decodeStep] : `Path: ${names.join(' → ')}`;
      decodeStripEl.appendChild(h('span', 'mono', line));
    }
  }

  function runDecodeAnimation() {
    if (addrDetailsEl) addrDetailsEl.open = true;
    emit('addr_decode', { addr: hex32(currentAddr, 5) });
    if (decodeTimer) clearInterval(decodeTimer);
    decodeStep = 0;
    renderAddressDecode(currentAddr);
    decodeTimer = setInterval(() => {
      decodeStep++;
      if (decodeStep >= 5) {
        clearInterval(decodeTimer);
        decodeTimer = null;
        decodeStep = -1;
      }
      renderAddressDecode(currentAddr);
    }, 520);
  }

  function renderTree() {
    if (!treeListEl) return;
    treeListEl.replaceChildren();
    const nNodes = ex.mt_w_node_count();
    const activeReg = ex.mt_w_active_region();
    const repMask = ex.mt_w_repaired_mask() >>> 0;
    const starMask = ex.mt_w_star_mask ? (ex.mt_w_star_mask() >>> 0) : 0;

    const depth = new Array(nNodes).fill(0);
    for (let i = 0; i < nNodes; i++) {
      const p = ex.mt_w_node_parent(i);
      if (p >= 0 && p < nNodes) depth[i] = depth[p] + 1;
    }

    for (let i = 0; i < nNodes; i++) {
      const rid = ex.mt_w_node_region(i);
      const name = readStr(ex, ex.mt_w_node_name(i));
      const payload = readStr(ex, ex.mt_w_node_payload(i));
      const isRepaired = rid >= 0 && ((repMask >>> rid) & 1) === 1;
      const isStar = rid >= 0 && ((starMask >>> rid) & 1) === 1;
      const isPowered = rid < 0 || rid >= 10 || !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1;
      const isActive = rid >= 0 && rid === activeReg;

      const d = Math.min(depth[i], 5);
      const row = h(
        'button',
        'mt-node-row' +
          (rid >= 0 ? ' is-region' : ` is-branch mt-d${d}`) +
          (isActive ? ' is-active' : '') +
          (isRepaired ? ' is-repaired' : '') +
          (rid >= 0 && rid < MT_REPAIR_REGIONS && !isPowered ? ' is-locked' : '')
      );
      row.type = 'button';
      row.title = payload ? `${name} — ${payload}` : name;
      const icon = rid < 0 ? '📂' : (isRepaired ? (isStar ? '★' : '✅') : (rid === MT_REPAIR_REGIONS ? '⚡' : (isPowered ? '🔧' : '⬜')));
      row.append(h('span', 'mt-node-name', `${icon} ${name}`));
      if (rid >= 0) {
        const qStep = (rid < MT_REPAIR_REGIONS && ex.mt_w_quiz_step) ? ex.mt_w_quiz_step(rid) : 0;
        const qTot = (rid < MT_REPAIR_REGIONS && ex.mt_w_quiz_total) ? ex.mt_w_quiz_total(rid) : 1;
        const badgeTxt = isRepaired
          ? (isStar ? '★Par' : 'Fixed')
          : (rid === MT_REPAIR_REGIONS ? 'CPU' : (isPowered ? `${qStep}/${qTot}` : `R${rid - 1}`));
        row.append(h('span', 'mt-node-meta mono', badgeTxt));
      }

      row.addEventListener('click', () => {
        renderAddressDecode(ex.mt_w_node_addr_lo(i));
        if (rid >= 0) {
          zoomedRow = -1;
          lastRunMsg = '';
          lastLoopHint = false;
          ex.mt_w_select_region(rid);
        clearProgState();
          if (onRegionSelected) onRegionSelected(rid);
          emit('region_select', { rid, name, powered: isPowered });
          saveState();
          render();
        } else if (addrDetailsEl) {
          addrDetailsEl.open = true;
        }
      });
      treeListEl.appendChild(row);
    }
  }

  function runCurrentProgram() {
    if (invalidImmErrors.size > 0) {
      const firstErr = invalidImmErrors.values().next().value;
      lastRunTone = 'is-warn';
      lastRunMsg = firstErr ? firstErr.msg : 'Fix highlighted out-of-range value before running.';
      render();
      return;
    }
    sandboxStepIdx = -1;
    if (onRegionRunState) onRegionRunState(true);
    const ridBefore = ex.mt_w_active_region();
    pendingAdvance = null;
    sandboxStepIdx = -1;
    const wasRepaired = ex.mt_w_is_repaired(ridBefore) === 1;
    const progLines = [];
    const progOps = [];
    const pLenBefore = ex.mt_w_prog_len();
    for (let i = 0; i < pLenBefore; i++) {
      progLines.push(readStr(ex, ex.mt_w_prog_fmt(i)));
      if (ex.mt_w_prog_get_op) {
        progOps.push({
          op: ex.mt_w_prog_get_op(i),
          rd: ex.mt_w_prog_get_rd(i),
          rs1: ex.mt_w_prog_get_rs1(i),
          rs2: ex.mt_w_prog_get_rs2(i),
          imm: ex.mt_w_prog_get_imm(i),
        });
      }
    }
    const preSim = simulateRegionTrace(ridBefore);
    const STAGE_REQUIRED_OPS = {
      0:  { ops: [4], label: 'xori' },
      1:  { ops: [5, 10], label: 'andi' },
      2:  { ops: [6, 11], label: 'ori' },
      3:  { ops: [8], label: 'srli' },
      4:  { ops: [12, 20], ops2: [13], label: 'lw + sw' },
      5:  { ops: [12, 20], ops2: [13], label: 'lw + sw' },
      6:  { ops: [4, 9], ops2: [14, 15, 16, 17], label: 'xori + branch (bne)' },
      7:  { ops: [5, 10], ops2: [14, 15, 16, 17], label: 'andi + branch (bne)' },
      8:  { ops: [8], ops2: [14, 15, 16, 17], label: 'srli + branch (bne)' },
      9:  { ops: [9], label: 'xor' },
      10: { ops: [14], label: 'beq' },
      11: { ops: [7], label: 'slli' },
      12: { ops: [18], label: 'jal' },
    };
    const reqSpec = STAGE_REQUIRED_OPS[ridBefore];
    if (reqSpec && progOps.length > 0) {
      const hasPrimary = progOps.some((ins) => reqSpec.ops.includes(ins.op));
      const hasSecondary = !reqSpec.ops2 || progOps.some((ins) => reqSpec.ops2.includes(ins.op));
      if (!hasPrimary || !hasSecondary) {
        lastRunTone = 'is-warn';
        lastRunMsg = `This stage teaches ${reqSpec.label} — solve it using ${reqSpec.label} instead of bypassing with another instruction.`;
        if (onRegionRunState) onRegionRunState(false);
        render();
        if (hwAlertsPop) {
          hwAlertsPop.hidden = false;
          if (hwAlertsBtn) hwAlertsBtn.setAttribute('aria-expanded', 'true');
        }
        return;
      }
    }
    const outcome = ex.mt_w_run_prog();
    if (outcome === 1 || outcome === 2) {
      const stageMeta = HW_STAGES[ridBefore] || { short: `R${ridBefore}` };
      recordLevelUnlock('refresh', ridBefore + 1, `Refresh R${ridBefore + 1}: ${stageMeta.short}`);
    }
    if (onProgramExecuted && progOps.length > 0 && outcome !== 4) {
      onProgramExecuted(progOps, { rid: ridBefore, outcome });
    }
    if (onCoachRun) onCoachRun(outcome);
    const progSize = ex.mt_w_last_prog_size ? ex.mt_w_last_prog_size() : pLenBefore;
    const budgetSize = ex.mt_w_last_budget_size ? ex.mt_w_last_budget_size() : ex.mt_w_reg_budget(ridBefore);
    const parSize = ex.mt_w_last_par_size ? ex.mt_w_last_par_size() : ex.mt_w_reg_par(ridBefore);
    const steps = ex.mt_w_last_used();
    const bounty = ex.mt_w_last_bounty();
    const effX1000 = ex.mt_w_last_eff_x1000 ? ex.mt_w_last_eff_x1000() : 1000;
    const isStar = ex.mt_w_last_is_star ? ex.mt_w_last_is_star() === 1 : outcome === 3;
    const tooLongHint = ex.mt_w_last_too_long_hint ? ex.mt_w_last_too_long_hint() === 1 : false;
    const nextR = ex.mt_w_last_next();
    const qStepNow = ex.mt_w_quiz_step ? ex.mt_w_quiz_step(ridBefore) : 0;
    const qTot = ex.mt_w_quiz_total ? ex.mt_w_quiz_total(ridBefore) : 1;
    const outcomeNames = ['incomplete', 'over_budget', 'ok', 'par', 'locked', 'step_ok'];
    lastLoopHint = false;

    emit('region_run', {
      rid: ridBefore,
      outcome: outcomeNames[outcome] || String(outcome),
      progSize,
      budgetSize,
      parSize,
      steps,
      effX1000,
      isStar,
      tooLongHint,
      bounty,
      nextRid: nextR,
      quizStep: qStepNow,
      quizTotal: qTot,
      lines: progLines.length,
      prog: progLines.slice(0, 12),
    });

    if (outcome === 4) {
      lastRunTone = 'is-warn';
      lastRunMsg = 'Not unlocked yet — repair the prior region first or complete the lesson + quiz for locked instructions.';
    } else if (outcome === 5) {
      const rem = Math.max(0, qTot - qStepNow);
      pendingAdvance = {
        kind: 'quiz',
        fromRid: ridBefore,
        toRid: ridBefore,
        snapSim: preSim,
        snapProg: progLines.slice(),
      };
      lastRunTone = 'is-ok';
      lastRunMsg = `✅ Question ${qStepNow}/${qTot} passed (size ${progSize}/${budgetSize}, ${steps} steps)! Click Next Question ▶ for the next variant (${rem} remaining).`;
      saveState();
    } else if (outcome === 2 || outcome === 3) {
      lastRunTone = 'is-ok';
      const effTxt = (effX1000 / 1000).toFixed(2);
      const bountyTxt = wasRepaired ? '0 B (repeat run — one-time repair)' : `+${bounty} B (${effTxt}× eff)`;
      lastRunMsg = isStar
        ? `★ Par Star! Size ${progSize}/${parSize} (${steps} steps) · ${bountyTxt}.`
        : `✅ Repaired! Size ${progSize}/${budgetSize} (${steps} steps) · ${bountyTxt}.`;
      if (nextR !== ridBefore) {
        ex.mt_w_select_region(ridBefore);
        pendingAdvance = {
          kind: 'stage',
          fromRid: ridBefore,
          toRid: nextR,
          snapSim: preSim,
          snapProg: progLines.slice(),
        };
        lastRunMsg += ` Click Next Stage ▶ to continue to Stage ${nextR + 1}.`;
      }
      emit('region_repaired', { rid: ridBefore, bounty, isPar: isStar, progSize, budgetSize, steps });
      saveState();
      if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
      if (onRegionRepaired && !wasRepaired) onRegionRepaired(ridBefore, bounty, null);
    } else if (outcome === 1) {
      lastRunTone = 'is-warn';
      lastLoopHint = tooLongHint;
      lastRunMsg = tooLongHint
        ? `Too long: try a loop — program size ${progSize} / budget ${budgetSize} (par ${parSize}). Free retry!`
        : `Not yet: size ${progSize} / budget ${budgetSize} (${steps} steps). Free retry — edit or adjust Difficulty Tolerance.`;
    } else {
      lastRunTone = 'is-warn';
      const hint = readStr(ex, ex.mt_w_reg_hint(ridBefore));
      lastRunMsg = pLenBefore === 0
        ? `Empty program — add RV32I instructions from the palette below. Hint: ${hint}`
        : `Not repaired yet (size ${progSize}/${budgetSize}, ${steps} steps) — check OUT diff below and retry. Hint: ${hint}`;
    }
    render();
    const pLenAfter = ex.mt_w_prog_len();
    if (pLenAfter > 0 && outcome !== 4) {
      sweepActivePc(pLenAfter);
    } else {
      stopPcSweep();
      activePcLine = 0;
    }
  }

  function renderFramebufferCanvas() {
    const wrap = h('div', 'mt-fb-wrap');
    const cv = document.createElement('canvas');
    cv.width = 160;
    cv.height = 160;
    cv.className = 'mt-fb-canvas';
    cv.setAttribute('aria-label', '16x16 Framebuffer live pixel reveal');
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, 160, 160);
      for (let y = 0; y < 16; y++) {
        const bad = ex.mt_w_bad(y) >>> 0;
        const good = ex.mt_w_good(y) >>> 0;
        for (let x = 0; x < 16; x++) {
          const bit = 15 - x;
          const b = (bad >>> bit) & 1;
          const g = (good >>> bit) & 1;
          ctx.fillStyle = b === g ? (g ? '#10B981' : '#1E293B') : '#EF4444';
          ctx.fillRect(x * 10 + 1, y * 10 + 1, 8, 8);
        }
      }
    }
    wrap.append(cv, h('div', 'mt-fb-hint', 'Run your RV32I loop over a0/a4/a2 to repair all 16 rows and reveal the emblem live.'));
    return wrap;
  }

  function renderSemanticZoomHeatmap() {
    const wrap = h('div', 'mt-heat-wrap');
    if (zoomedRow >= 0 && zoomedRow < 128) {
      const top = h('div', 'mt-heat-head');
      const backBtn = h('button', 'rf-sbtn', '← Back to 128-Word Heatmap');
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => { zoomedRow = -1; render(); });
      top.append(backBtn, h('span', 'mono', `Word #${zoomedRow} (32 bits)`));
      wrap.appendChild(top);

      const bad = ex.mt_w_bad(zoomedRow) >>> 0;
      const good = ex.mt_w_good(zoomedRow) >>> 0;
      const diff = (bad ^ good) >>> 0;
      const card = h('div', 'mt-word-detail mono');
      card.append(
        h('div', '', `BAD : ${hex32(bad)} (${binStr(bad, 32)})`),
        h('div', '', `GOOD: ${hex32(good)} (${binStr(good, 32)})`),
        h('div', 'mt-syndrome', `SYND: ${hex32(diff)} (${ex.mt_w_broken_word(zoomedRow)} broken bits)`)
      );
      wrap.appendChild(card);
      return wrap;
    }

    wrap.appendChild(h('div', 'mt-fb-hint', '128×32 (512 B) Semantic Zoom: tap any word to inspect its 32 bits, then run your RV32I loop over a0/a4/a2.'));
    const grid = h('div', 'mt-heat-grid');
    for (let r = 0; r < 128; r++) {
      const broken = ex.mt_w_broken_word(r);
      const cell = h('button', 'mt-heat-cell' + (broken === 0 ? ' is-ok' : (broken > 8 ? ' is-hot' : ' is-warm')));
      cell.type = 'button';
      cell.title = `Word ${r}: ${broken} broken bits`;
      cell.textContent = broken === 0 ? '✓' : String(broken);
      cell.addEventListener('click', () => { zoomedRow = r; render(); });
      grid.appendChild(cell);
    }
    wrap.appendChild(grid);
    return wrap;
  }

  function renderCpuBootEnding() {
    const box = h('div', 'mt-boot-box');
    const booted = ex.mt_w_cpu_booted() === 1;
    const scripts = loadSavedScripts();
    if (booted) {
      box.append(
        h('strong', 'mt-boot-title', '🚀 Mainframe CPU Booted!'),
        h('p', '', 'All 10 EMP memory regions restored. Your saved Library & scripts are now running on the mainframe core:')
      );
      const list = h('ul', 'mt-boot-list mono');
      if (scripts.length) {
        scripts.forEach((sc) => list.appendChild(h('li', '', `▶ ${sc.name || 'main.s'} (${(sc.lines || []).length} insns) — ONLINE`)));
      } else {
        list.appendChild(h('li', '', '▶ main.s (RV32I repair kernel) — ONLINE'));
      }
      box.appendChild(list);
      return box;
    }

    const fixed = countRepaired10();
    const ready = fixed >= 10;
    box.append(
      h('strong', '', `CPU Boot Core (${fixed}/${MT_REPAIR_REGIONS} regions repaired)`),
      h('p', '', 'Repair all 10 memory regions to boot the Mainframe CPU — zero upgrade purchases required.')
    );
    const bootBtn = h(
      'button',
      'rf-btn rf-primary',
      ready ? '⚡ Boot Mainframe CPU' : `Need ${10 - fixed} more regions`
    );
    bootBtn.type = 'button';
    bootBtn.disabled = !ready;
    bootBtn.addEventListener('click', () => {
      if (ex.mt_w_boot_cpu()) {
        emit('cpu_boot', { repaired: fixed, bytes: ex.mt_w_recovered_bytes() });
        markGameCompleted('refresh', {
          score: ex.mt_w_recovered_bytes() >>> 0,
          level: 10,
          stage: 10,
          meta: { repairedRegions: fixed },
        });
        saveState();
        if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
        render();
      }
    });
    box.appendChild(bootBtn);
    return box;
  }

  function renderRegionGateCard(rid) {
    const prevTitle = rid > 0 ? readStr(ex, ex.mt_w_reg_title(rid - 1)) : '';
    const card = h('div', 'mt-gate-card');
    card.append(
      h('strong', 'mt-gate-title', `⬜ Repair ${prevTitle} First`),
      h('p', 'mt-gate-sub', 'Hardware advances automatically at 0 B as soon as you repair the previous memory region.')
    );
    if (rid > 0) {
      const actions = h('div', 'mt-reg-actions');
      const goBtn = h('button', 'rf-btn rf-primary', `Go to R${rid - 1}: ${prevTitle}`);
      goBtn.type = 'button';
      goBtn.addEventListener('click', () => {
        ex.mt_w_select_region(rid - 1);
        clearProgState();
        lastRunMsg = '';
        lastLoopHint = false;
        saveState();
        render();
      });
      actions.appendChild(goBtn);
      card.appendChild(actions);
    }
    return card;
  }

  function renderRegion() {
    if (!regionBoxEl) return;
    regionBoxEl.replaceChildren();
    const rid = ex.mt_w_active_region();
    const stageInfo = HW_STAGES[rid] || HW_STAGES[0];
    const title = readStr(ex, ex.mt_w_reg_title(rid));
    const hint = readStr(ex, ex.mt_w_reg_hint(rid));
    const flt = ex.mt_w_reg_fault(rid);
    const shape = ex.mt_w_reg_shape(rid);
    const rows = ex.mt_w_cur_rows();
    const bits = ex.mt_w_cur_bits();
    const parSize = ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(rid) : ex.mt_w_reg_par(rid);
    const budgetSize = ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(rid) : ex.mt_w_reg_budget(rid);
    const pLen = ex.mt_w_prog_len();
    const isRepaired = ex.mt_w_is_repaired(rid) === 1;
    const isStar = ex.mt_w_is_star ? ex.mt_w_is_star(rid) === 1 : false;

    const head = h('div', 'mt-reg-head');
    head.append(h('strong', '', `${title} · ${SHAPE_NAMES[shape] || ''}`));
    const badges = h('span', 'mt-reg-badge mono' + (isRepaired ? ' is-done' : ''),
      isRepaired ? `✓ Fixed · Par ${parSize}` : `Size ${pLen}/${budgetSize} · Par ${parSize}`);
    head.append(badges);
    if (isStar) head.append(h('span', 'mt-star-badge mono', '★ Par'));
    regionBoxEl.appendChild(head);
    if (rid !== hwCleanLastRid) {
      hwCleanLastRid = rid;
      hwCleanHintOpen = false;
    }
    const edu = STAGE_EDU[rid];
    if (edu) {
      const cleanGoal = h('div', 'mt-clean-goal');
      const reqTag = (HW_STAGES[rid] && rid < MT_REPAIR_REGIONS) ? ['xori','andi','ori','srli','lw/sw','+4 stride','bne loop','andi loop','srli loop','xor','beq','slli','jal'][rid] : '';
      if (reqTag) cleanGoal.appendChild(h('span', 'mt-clean-op-badge mono', `Use: ${reqTag}`));
      cleanGoal.appendChild(h('span', 'mt-clean-goal-txt', edu.hw));
      const hintBtn = h('button', 'rf-sbtn mt-clean-hint-btn' + (hwCleanHintOpen ? ' is-open' : ''), hwCleanHintOpen ? '✕ Hint' : '💡 Hint');
      hintBtn.type = 'button';
      hintBtn.setAttribute('aria-expanded', hwCleanHintOpen ? 'true' : 'false');
      const eduCard = h('div', 'mt-edu-card' + (hwCleanHintOpen ? ' is-hint-open' : ''));
      const r2 = h('div', 'mt-edu-row');
      r2.append(h('span', 'mt-edu-lbl', 'How it works'), h('span', 'mt-edu-txt', edu.rule));
      const r3 = h('div', 'mt-edu-row');
      r3.append(h('span', 'mt-edu-lbl', 'How to solve'), h('span', 'mt-edu-txt mono', edu.how));
      eduCard.append(r2, r3);
      if (rid === 4 || rid === 5) {
        const rReg = h('div', 'mt-edu-row');
        rReg.append(h('span', 'mt-edu-lbl', 'Registers'), h('span', 'mt-edu-txt mono', rid === 4
          ? 'a0 = RAM address (do not overwrite) · t0 = temp register for your value'
          : 'a0 = RAM base (Row 0 = 0(a0), Row 1 = 4(a0)) · t0 = temp register'));
        eduCard.appendChild(rReg);
      } else if (rid >= 6 && rid < MT_REPAIR_REGIONS) {
        const rReg = h('div', 'mt-edu-row');
        rReg.append(h('span', 'mt-edu-lbl', 'Registers'), h('span', 'mt-edu-txt mono', 'a0 = RAM ptr (+4/row) · a2 = rows left (-1/row) · t0/t1 = temp'));
        eduCard.appendChild(rReg);
      }
      hintBtn.addEventListener('click', () => {
        hwCleanHintOpen = !hwCleanHintOpen;
        eduCard.classList.toggle('is-hint-open', hwCleanHintOpen);
        hintBtn.classList.toggle('is-open', hwCleanHintOpen);
        hintBtn.textContent = hwCleanHintOpen ? '✕ Hint' : '💡 Hint';
        hintBtn.setAttribute('aria-expanded', hwCleanHintOpen ? 'true' : 'false');
      });
      cleanGoal.appendChild(hintBtn);
      regionBoxEl.append(cleanGoal, eduCard);
    } else {
      regionBoxEl.appendChild(h('div', 'mt-reg-fault', `${FAULT_NAMES[flt] || ''} — ${hint}`));
    }

    hwAlertsData.missing = null;
    hwAlertsData.runNotice = null;

    if (shape === 7) {
      regionBoxEl.appendChild(renderCpuBootEnding());
      return;
    }

    const isPowered = !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1;
    if (!isPowered) {
      regionBoxEl.appendChild(renderRegionGateCard(rid));
      return;
    }

    // Rule 1: Missing instruction prompt — routed to toolbar warning-triangle popover (no layout shift)
    const missingIg = ex.mt_w_region_missing_insn ? ex.mt_w_region_missing_insn(rid) : 0;
    if (missingIg > 0 && !dismissedMissingInsn.has(`r${rid}_g${missingIg}`)) {
      hwAlertsData.missing = {
        rid,
        missingIg,
        mnem: readStr(ex, ex.mt_w_insn_group_mnem(missingIg)),
        ch: ex.mt_w_insn_group_chapter(missingIg),
        puz: ex.mt_w_insn_group_lesson(missingIg),
      };
    }

    // Multi-Question Verification Quiz Progress Strip + Plain-English Question Copy
    if (ex.mt_w_quiz_total) {
      const qTot = ex.mt_w_quiz_total(rid);
      const qStep = isRepaired ? qTot : ex.mt_w_quiz_step(rid);
      const mistakes = ex.mt_w_quiz_mistakes ? ex.mt_w_quiz_mistakes(rid) : 0;
      const qBar = h('div', 'mt-quiz-bar' + (isRepaired ? ' is-done' : ''));
      const qTop = h('div', 'mt-quiz-top');
      const left = h('strong', '', isRepaired
        ? `✓ Repaired (${qTot}/${qTot} · repeat runs pay 0 B)`
        : `Question ${Math.min(qStep + 1, qTot)} of ${qTot}`);
      const dots = h('div', 'mt-quiz-dots');
      for (let q = 0; q < qTot; q++) {
        const cls = q < qStep ? ' is-pass' : (q === qStep && !isRepaired ? ' is-cur' : '');
        dots.appendChild(h('span', 'mt-qdot mono' + cls, q < qStep ? '✓' : String(q + 1)));
      }
      const meta = h('span', 'mt-quiz-meta mono', `Retries: ${mistakes} (free)`);
      qTop.append(left, dots, meta);
      qBar.appendChild(qTop);

      if (!isRepaired && ex.mt_w_bad && ex.mt_w_good) {
        const mask = bits >= 32 ? 0xFFFFFFFF : ((1 << bits) - 1);
        const bad0 = ((ex.mt_w_orig_bad ? ex.mt_w_orig_bad(0) : ex.mt_w_bad(0)) >>> 0) & mask;
        const good0 = (ex.mt_w_good(0) >>> 0) & mask;
        const hexW = bits <= 4 ? 1 : (bits <= 8 ? 2 : (bits <= 16 ? 4 : 8));
        const fmtHex = (v) => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(hexW, '0');
        const fmtBin = (v) => (v >>> 0).toString(2).padStart(bits, '0');
        let taskCopy = '';
        if (rid <= 3) {
          const valDesc = bits <= 8
            ? `${fmtHex(bad0)} (${bad0}, bin ${fmtBin(bad0)}) → ${fmtHex(good0)} (${good0}, bin ${fmtBin(good0)})`
            : `${fmtHex(bad0)} → ${fmtHex(good0)}`;
          taskCopy = `Change register a0 from ${valDesc}.`;
        } else if (rid === 4) {
          taskCopy = `RAM at 0(a0) holds ${fmtHex(bad0)} (${bad0}). Load it into t0, turn it into ${fmtHex(good0)} (${good0}), and store t0 back to 0(a0). Keep a0 as the address.`;
        } else if (rid === 5) {
          const bad1 = (ex.mt_w_bad(1) >>> 0) & mask;
          const good1 = (ex.mt_w_good(1) >>> 0) & mask;
          taskCopy = `Fix 2 RAM rows without a loop: Row 0 at 0(a0) (${fmtHex(bad0)} → ${fmtHex(good0)}) and Row 1 at 4(a0) (${fmtHex(bad1)} → ${fmtHex(good1)}).`;
        } else if (rid === 6) {
          const diff0 = (bad0 ^ good0) & mask;
          taskCopy = `Write your first bne loop to fix all ${rows} RAM rows (+4 bytes/row, counter a2 = ${rows}). Every row has the exact same XOR flip: ${fmtHex(diff0)} (${diff0}).`;
        } else if (rid === 7) {
          let allStuck = 0;
          for (let r = 0; r < rows; r++) {
            const rb = (ex.mt_w_bad(r) >>> 0) & mask;
            const rg = (ex.mt_w_good(r) >>> 0) & mask;
            allStuck |= (rb & (~rg)) & mask;
          }
          const keepMask = (~allStuck) & mask;
          taskCopy = `Reuse your 6-line loop on ${rows} rows (+4 bytes/row, a2 = ${rows}). All rows share one andi keep-mask: ${fmtHex(keepMask)} (${keepMask}, bin ${fmtBin(keepMask)}).`;
        } else {
          taskCopy = `Fix all ${rows} RAM rows starting at 0(a0) (+4 bytes/row, loop counter a2 = ${rows}; Row 0: ${fmtHex(bad0)} → ${fmtHex(good0)}).`;
        }
        qBar.appendChild(h('div', 'mt-quiz-copy', taskCopy));
      }
      regionBoxEl.appendChild(qBar);
    }

    // Rule 2 & run status messages — routed to toolbar warning-triangle popover (no layout shift)
    if (lastLoopHint || lastRunMsg) {
      hwAlertsData.runNotice = {
        isLoopHint: lastLoopHint,
        tone: lastLoopHint ? 'is-warn' : (lastRunTone || 'is-warn'),
        msg: lastRunMsg,
      };
    }

    const hasLastOut = ex.mt_w_last_out_valid && ex.mt_w_last_out_valid() === 1 && ex.mt_w_last_out_region() === rid;

    const renderBitDiff = (outVal, goodVal, bitCount) => {
      const wrap = h('span', 'mt-bit-diff mono');
      const showBits = bitCount <= 16 ? bitCount : 32;
      for (let b = showBits - 1; b >= 0; b--) {
        const ob = (outVal >>> b) & 1;
        const gb = (goodVal >>> b) & 1;
        wrap.appendChild(h('span', ob === gb ? 'mt-b-ok' : 'mt-b-err', String(ob)));
        if (showBits === 32 && b > 0 && b % 4 === 0) wrap.appendChild(h('span', 'mt-b-sep', ' '));
      }
      return wrap;
    };

    if (shape === 5) {
      regionBoxEl.appendChild(renderFramebufferCanvas());
    } else if (shape === 6) {
      regionBoxEl.appendChild(renderSemanticZoomHeatmap());
    } else {
      const list = h('div', 'mt-rows-list' + (rows <= 1 ? ' is-single-row' : ''));
      const showRows = Math.min(rows, 4);
      for (let r = 0; r < showRows; r++) {
        const bad = ex.mt_w_bad(r) >>> 0;
        const good = ex.mt_w_good(r) >>> 0;
        const broken = ex.mt_w_broken_word(r);
        const rowEl = h('div', 'mt-bit-row' + (broken === 0 ? ' is-clean' : ''));
        const badTxt = bits <= 8 ? binStr(bad, bits) : hex32(bad, Math.ceil(bits / 4));
        const goodTxt = bits <= 8 ? binStr(good, bits) : hex32(good, Math.ceil(bits / 4));
        rowEl.append(
          h('span', 'mono mt-row-idx', `R${r}`),
          h('span', 'mono mt-row-bad', `BAD ${badTxt}`),
          h('span', 'mono mt-row-good', `GOOD ${goodTxt}`),
          h('span', 'mt-row-ok mono', broken === 0 ? '✓' : `${broken} ${broken === 1 ? 'bit' : 'bits'}`)
        );
        list.appendChild(rowEl);

        if (hasLastOut) {
          const outVal = ex.mt_w_last_out(r) >>> 0;
          const diff = (outVal ^ good) >>> 0;
          let diffCnt = 0;
          for (let b = 0; b < bits; b++) if ((diff >>> b) & 1) diffCnt++;
          const outRow = h('div', 'mt-out-row' + (diffCnt === 0 ? ' is-match' : ''));
          outRow.append(
            h('span', 'mono mt-out-lbl', 'OUT'),
            renderBitDiff(outVal, good, bits),
            h('span', 'mono mt-out-hex', fmtStageShort(outVal, bits)),
            h('span', 'mono mt-out-diff', diffCnt === 0 ? '✓ match' : `${diffCnt} ${diffCnt === 1 ? 'bit' : 'bits'} off`)
          );
          list.appendChild(outRow);
        }
      }
      if (rows > showRows) {
        list.appendChild(h('div', 'mt-fb-hint', `+ ${rows - showRows} more rows in this ${SHAPE_NAMES[shape] || 'region'}.`));
      }
      regionBoxEl.appendChild(list);
    }

    if (hasLastOut && (shape === 5 || shape === 6)) {
      const a0 = ex.mt_w_last_out_a0() >>> 0;
      const out0 = ex.mt_w_last_out(0) >>> 0;
      const g0 = ex.mt_w_good(0) >>> 0;
      const outBox = h('div', 'mt-out-row');
      outBox.append(
        h('span', 'mono mt-out-lbl', 'R0 OUT'),
        h('span', 'mono', `${hex32(out0, Math.ceil(bits / 4))} vs ${hex32(g0, Math.ceil(bits / 4))}`),
        h('span', 'mono mt-out-hex', `a0=${hex32(a0, 8)}`)
      );
      regionBoxEl.appendChild(outBox);
    }

    // Rule 5: Read-only preloaded registers header above program strip
    if (rid < SMALL_PRELOAD_HDR.length) {
      regionBoxEl.appendChild(h('div', 'mt-preload-hdr mono is-simple-preload', SMALL_PRELOAD_HDR[rid]));
    } else if (ex.mt_w_reg_preload_hdr) {
      const hdrText = readStr(ex, ex.mt_w_reg_preload_hdr(rid));
      if (hdrText) {
        regionBoxEl.appendChild(h('div', 'mt-preload-hdr mono', hdrText));
      }
    }

    // Real RV32I Program Editor & Runner
    const progWrap = h('div', 'mt-prog-box');
    const progHead = h('div', 'mt-prog-head');
    const stageMeta = HW_STAGES[rid] || { short: 'prog' };
    const asmFile = `${(stageMeta.short || 'prog').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.s`;
    progHead.append(h('strong', 'mono', `${asmFile} · ${pLen}/${budgetSize} · par ${parSize}`));
    const txtBtn = h('button', 'rf-sbtn' + (mtTextMode ? ' is-save' : ''), mtTextMode ? '🧱 Blocks' : '⌨ Text');
    txtBtn.type = 'button';
    txtBtn.title = 'Toggle hand-typed RV32I text editor';
    txtBtn.addEventListener('click', () => {
      mtTextMode = !mtTextMode;
      render();
    });
    progHead.append(txtBtn);
    progWrap.appendChild(progHead);

    const pushOrInsertMt = (op, rd, rs1, rs2, imm, label, autoFocusImm = false) => {
      onProgramMutated();
      invalidImmErrors.clear();
      let insertedIdx = ex.mt_w_prog_len();
      if (mtInsertAt >= 0 && mtInsertAt <= ex.mt_w_prog_len() && ex.mt_w_prog_insert) {
        insertedIdx = mtInsertAt;
        ex.mt_w_prog_insert(mtInsertAt, op, rd, rs1, rs2, imm);
        mtInsertAt++;
      } else {
        ex.mt_w_prog_push(op, rd, rs1, rs2, imm);
      }
      if (autoFocusImm) pendingFocusImmIdx = insertedIdx;
      emit('region_op_add', { rid, op: label });
    };

    const updateMtInstr = (idx, op, rd, rs1, rs2, imm) => {
      if (!ex.mt_w_prog_del || !ex.mt_w_prog_insert) return;
      onProgramMutated();
      ex.mt_w_prog_del(idx);
      ex.mt_w_prog_insert(idx, op, rd, rs1, rs2, imm);
    };

    if (mtTextMode) {
      const ta = h('textarea', 'mt-prog-ta mono');
      ta.rows = Math.max(5, Math.min(12, pLen + 2));
      ta.spellcheck = false;
      ta.setAttribute('aria-label', 'RV32I assembly program text');
      const lines = [];
      for (let i = 0; i < pLen; i++) lines.push(readStr(ex, ex.mt_w_prog_fmt(i)));
      ta.value = lines.join('\n');
      ta.placeholder = `Type RV32I assembly, one instruction per line:\n${stageExampleOp(rid)}`;
      const applyText = (andRun) => {
        const parsed = [];
        const rawLines = ta.value.split('\n');
        for (let ln = 0; ln < rawLines.length; ln++) {
          const res = parseMtAsmLine(rawLines[ln]);
          if (res.empty) continue;
          if (res.error) {
            lastRunTone = 'is-warn';
            lastRunMsg = `Line ${ln + 1}: ${res.error}`;
            render();
            return;
          }
          if (ex.mt_w_op_unlocked(res.op) !== 1) {
            lastRunTone = 'is-warn';
            lastRunMsg = `Line ${ln + 1}: instruction locked — finish its lesson + quiz in 📖 Lesson to unlock (0 B).`;
            render();
            return;
          }
          if (opUsesImm(res.op)) {
            const b = getImmBounds(res.op, rid);
            if (res.imm < b.min || res.imm > b.max) {
              lastRunTone = 'is-warn';
              lastRunMsg = `Line ${ln + 1}: ${res.imm} is out of range for ${stageInfo.short} (${b.hint}).`;
              render();
              return;
            }
          }
          parsed.push(res);
        }
        clearProgState();
        for (const ins of parsed) ex.mt_w_prog_push(ins.op, ins.rd, ins.rs1, ins.rs2, ins.imm);
        lastRunTone = 'is-ok';
        lastRunMsg = `Applied ${parsed.length} instruction(s).`;
        if (andRun) runCurrentProgram();
        else render();
      };
      ta.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          applyText(true);
        }
      });
      progWrap.appendChild(ta);
      const tActs = h('div', 'mt-reg-actions');
      const applyBtn = h('button', 'rf-btn', '✓ Apply Text');
      applyBtn.type = 'button';
      applyBtn.addEventListener('click', () => applyText(false));
      const runTxtBtn = h('button', 'rf-btn rf-primary', '▶ Apply & Run (Ctrl+Enter)');
      runTxtBtn.type = 'button';
      runTxtBtn.addEventListener('click', () => applyText(true));
      tActs.append(applyBtn, runTxtBtn);
      progWrap.appendChild(tActs);
    } else {
      const ol = h('ol', 'mt-prog-list mono');
      let focusImmTarget = null;
      if (pLen === 0) {
        activePcLine = 0;
        ol.appendChild(h('li', 'mt-prog-empty', '# Tap an RV32I op below, then enter your mask or value'));
      } else {
        if (activePcLine >= pLen) activePcLine = pLen - 1;
        if (activePcLine < 0) activePcLine = 0;
        const baseRegPool = rid <= 3
          ? [10] // single-register stage: only a0 (active bit/nibble/byte)
          : (rid === 4 || rid === 5)
            ? [5, 10] // Non-loop RAM R/W: t0 (temp byte) & a0 (RAM base address)
            : (STAGE_REG_POOLS[rid] || [10, 11, 12, 14, 15, 5, 6, 7, 28, 0, 1]);
        const unitLbl = STAGE_UNIT_NAMES[rid] || 'byte';
        const regRoleTip = (r) => {
          const nm = REG_LABELS[r] || `x${r}`;
          if (rid <= 3) return r === 10 ? `a0 (${unitLbl})` : (r === 0 ? 'x0 (always 0)' : `${nm} (temp)`);
          if (rid === 4 || rid === 5) return r === 10 ? 'a0 (RAM address)' : (r === 5 ? 't0 (temp register)' : nm);
          const role = LOOP_REG_ROLES[nm];
          return role ? `${nm} (${role})` : nm;
        };
        const regOptLabel = (r) => REG_LABELS[r] || `x${r}`;
        for (let i = 0; i < pLen; i++) {
          const isPc = i === activePcLine;
          const li = h('li', 'mt-prog-line' + (isPc ? ' is-pc' : '') + (mtInsertAt === i ? ' is-ins-target' : ''));
          li.appendChild(h('span', 'mt-prog-num mono', String(i).padStart(2, '0')));

          const curOp = ex.mt_w_prog_get_op ? ex.mt_w_prog_get_op(i) : 1;
          const curRd = ex.mt_w_prog_get_rd ? ex.mt_w_prog_get_rd(i) : 0;
          const curRs1 = ex.mt_w_prog_get_rs1 ? ex.mt_w_prog_get_rs1(i) : 0;
          const curRs2 = ex.mt_w_prog_get_rs2 ? ex.mt_w_prog_get_rs2(i) : 0;
          const curImm = ex.mt_w_prog_get_imm ? ex.mt_w_prog_get_imm(i) : 0;
          const meta = MT_OP_META[curOp] || { name: 'op', fmt: 'raw' };
          const isNop = curOp === 1 && curRd === 0 && curRs1 === 0 && curImm === 0;

          const inlineWrap = h('span', 'mt-prog-inline');
          const makeRegSel = (curVal, label, onPick) => {
            const sel = document.createElement('select');
            sel.className = 'mt-prog-sel mono';
            sel.title = regRoleTip(curVal);
            sel.setAttribute('aria-label', `${meta.name} ${label}`);
            const pool = baseRegPool.includes(curVal) ? baseRegPool : [curVal, ...baseRegPool];
            for (const r of pool) {
              const opt = document.createElement('option');
              opt.value = String(r);
              opt.textContent = regOptLabel(r);
              if (r === curVal) opt.selected = true;
              sel.appendChild(opt);
            }
            sel.addEventListener('click', (e) => e.stopPropagation());
            sel.addEventListener('change', (e) => {
              e.stopPropagation();
              onPick(Number(sel.value) | 0);
            });
            return sel;
          };

          const makeImmInp = (curVal, label, onUpdate) => {
            const bounds = getImmBounds(curOp, rid);
            const frag = document.createDocumentFragment();
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.inputMode = 'text';
            inp.spellcheck = false;
            inp.autocomplete = 'off';
            inp.className = 'mt-prog-imm mono';
            const prevBad = invalidImmErrors.get(i);
            inp.value = prevBad ? prevBad.raw : String(curVal);
            inp.placeholder = bounds.label;
            inp.title = `Valid range: ${bounds.hint} · accepts decimal, hex (0x...), or binary (0b...)`;
            inp.setAttribute('aria-label', `${meta.name} ${label} (${bounds.label})`);
            const errEl = h('span', 'mt-prog-err mono', prevBad ? prevBad.badge : '');
            errEl.hidden = !prevBad;
            if (prevBad) inp.classList.add('is-invalid');

            const validateRaw = (raw, allowPartial) => {
              const s = String(raw || '').trim();
              if (allowPartial && isPartialImmPrefix(s)) {
                inp.classList.remove('is-invalid');
                errEl.hidden = true;
                invalidImmErrors.set(i, {
                  raw: inp.value,
                  badge: `${bounds.label}`,
                  msg: `Line ${i + 1}: enter a value in ${bounds.hint}.`,
                });
                return { ok: false, partial: true };
              }
              const parsed = parseFlexibleImm(s);
              if (parsed == null) {
                const msg = `Line ${i + 1}: "${s || '(empty)'}" is not a valid number (valid: ${bounds.hint}).`;
                inp.classList.add('is-invalid');
                errEl.textContent = 'invalid';
                errEl.hidden = false;
                invalidImmErrors.set(i, { raw: inp.value, badge: 'invalid', msg });
                return { ok: false, msg };
              }
              if (parsed < bounds.min || parsed > bounds.max) {
                const badge = `${bounds.label} only`;
                const msg = `Line ${i + 1}: ${s} is out of range for ${stageInfo.short} (${meta.name}) — valid range is ${bounds.hint}.`;
                inp.classList.add('is-invalid');
                errEl.textContent = badge;
                errEl.hidden = false;
                invalidImmErrors.set(i, { raw: inp.value, badge, msg });
                return { ok: false, msg };
              }
              inp.classList.remove('is-invalid');
              errEl.hidden = true;
              invalidImmErrors.delete(i);
              return { ok: true, value: parsed };
            };

            inp.addEventListener('click', (e) => e.stopPropagation());
            inp.addEventListener('input', (e) => {
              e.stopPropagation();
              const chk = validateRaw(inp.value, true);
              if (chk.ok) onUpdate(chk.value, false);
            });
            inp.addEventListener('change', (e) => {
              e.stopPropagation();
              const chk = validateRaw(inp.value, false);
              if (chk.ok) onUpdate(chk.value, true);
            });
            inp.addEventListener('keydown', (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const chk = validateRaw(inp.value, false);
                if (!chk.ok) {
                  lastRunTone = 'is-warn';
                  lastRunMsg = chk.msg;
                  render();
                  return;
                }
                onUpdate(chk.value, false);
                runCurrentProgram();
              }
            });
            if (i === pendingFocusImmIdx) focusImmTarget = inp;
            frag.append(inp, errEl);
            return frag;
          };

          if (isNop) {
            inlineWrap.appendChild(h('span', 'mt-prog-op', 'nop'));
          } else if (meta.fmt === 'rri' && rid <= 3 && curRd === 10 && curRs1 === 10) {
            const argLbl = (curOp === 7 || curOp === 8) ? 'shift' : (curOp === 1 ? 'add' : 'mask');
            const regPill = h('span', 'mt-prog-reg-pill', `a0 (${unitLbl})`);
            regPill.title = `Register a0 holds the active ${unitLbl} (both input & result)`;
            inlineWrap.append(
              h('span', 'mt-prog-op', meta.name),
              regPill,
              h('span', 'mt-prog-arg-lbl', `${argLbl}:`),
              makeImmInp(curImm, argLbl, (v, full) => {
                updateMtInstr(i, curOp, curRd, curRs1, curRs2, v);
                if (full) render(); else renderHwSandbox();
              })
            );
          } else if (meta.fmt === 'rri') {
            inlineWrap.append(
              h('span', 'mt-prog-op', meta.name),
              makeRegSel(curRd, 'dest', (v) => { updateMtInstr(i, curOp, v, curRs1, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeRegSel(curRs1, 'src', (v) => { updateMtInstr(i, curOp, curRd, v, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeImmInp(curImm, 'immediate', (v, full) => {
                updateMtInstr(i, curOp, curRd, curRs1, curRs2, v);
                if (full) render(); else renderHwSandbox();
              })
            );
          } else if (meta.fmt === 'ri') {
            inlineWrap.append(
              h('span', 'mt-prog-op', meta.name),
              makeRegSel(curRd, 'rd', (v) => { updateMtInstr(i, curOp, v, curRs1, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeImmInp(curImm, 'immediate', (v, full) => {
                updateMtInstr(i, curOp, curRd, curRs1, curRs2, v);
                if (full) render(); else renderHwSandbox();
              })
            );
          } else if (meta.fmt === 'rrr') {
            inlineWrap.append(
              h('span', 'mt-prog-op', meta.name),
              makeRegSel(curRd, 'rd', (v) => { updateMtInstr(i, curOp, v, curRs1, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeRegSel(curRs1, 'rs1', (v) => { updateMtInstr(i, curOp, curRd, v, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeRegSel(curRs2, 'rs2', (v) => { updateMtInstr(i, curOp, curRd, curRs1, v, curImm); render(); })
            );
          } else if (meta.fmt === 'ld') {
            inlineWrap.append(
              h('span', 'mt-prog-op', meta.name),
              makeRegSel(curRd, 'rd', (v) => { updateMtInstr(i, curOp, v, curRs1, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeImmInp(curImm, 'offset', (v, full) => {
                updateMtInstr(i, curOp, curRd, curRs1, curRs2, v);
                if (full) render(); else renderHwSandbox();
              }),
              h('span', 'mt-prog-sep', '('),
              makeRegSel(curRs1, 'base', (v) => { updateMtInstr(i, curOp, curRd, v, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ')')
            );
          } else if (meta.fmt === 'st') {
            inlineWrap.append(
              h('span', 'mt-prog-op', meta.name),
              makeRegSel(curRs2, 'src', (v) => { updateMtInstr(i, curOp, curRd, curRs1, v, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeImmInp(curImm, 'offset', (v, full) => {
                updateMtInstr(i, curOp, curRd, curRs1, curRs2, v);
                if (full) render(); else renderHwSandbox();
              }),
              h('span', 'mt-prog-sep', '('),
              makeRegSel(curRs1, 'base', (v) => { updateMtInstr(i, curOp, curRd, v, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ')')
            );
          } else if (meta.fmt === 'br') {
            inlineWrap.append(
              h('span', 'mt-prog-op', meta.name),
              makeRegSel(curRs1, 'rs1', (v) => { updateMtInstr(i, curOp, curRd, v, curRs2, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeRegSel(curRs2, 'rs2', (v) => { updateMtInstr(i, curOp, curRd, curRs1, v, curImm); render(); }),
              h('span', 'mt-prog-sep', ','),
              makeImmInp(curImm, 'offset', (v, full) => {
                updateMtInstr(i, curOp, curRd, curRs1, curRs2, v);
                if (full) render(); else renderHwSandbox();
              })
            );
          } else if (meta.fmt === 'ret') {
            inlineWrap.appendChild(h('span', 'mt-prog-op', 'ret'));
          } else {
            inlineWrap.appendChild(h('span', 'mt-prog-code', readStr(ex, ex.mt_w_prog_fmt(i))));
          }
          li.appendChild(inlineWrap);

          li.addEventListener('click', () => {
            stopPcSweep();
            activePcLine = i;
            applyPcHighlightDom();
          });
          const ctrls = h('span', 'mt-line-ctrls');
          const insB = h('button', 'mt-lbtn', '+');
          insB.type = 'button';
          insB.title = `Insert before line ${i + 1}`;
          insB.addEventListener('click', (e) => {
            e.stopPropagation();
            mtInsertAt = (mtInsertAt === i) ? -1 : i;
            render();
          });
          const upB = h('button', 'mt-lbtn', '↑');
          upB.type = 'button';
          upB.disabled = i === 0;
          upB.title = 'Move line up';
          upB.addEventListener('click', (e) => {
            e.stopPropagation();
            onProgramMutated();
            invalidImmErrors.clear();
            if (ex.mt_w_prog_move) ex.mt_w_prog_move(i, -1);
            if (activePcLine === i) activePcLine = Math.max(0, i - 1);
            render();
          });
          const dnB = h('button', 'mt-lbtn', '↓');
          dnB.type = 'button';
          dnB.disabled = i === pLen - 1;
          dnB.title = 'Move line down';
          dnB.addEventListener('click', (e) => {
            e.stopPropagation();
            onProgramMutated();
            invalidImmErrors.clear();
            if (ex.mt_w_prog_move) ex.mt_w_prog_move(i, 1);
            if (activePcLine === i) activePcLine = Math.min(pLen - 1, i + 1);
            render();
          });
          const delB = h('button', 'mt-lbtn is-del', '×');
          delB.type = 'button';
          delB.title = 'Delete line';
          delB.addEventListener('click', (e) => {
            e.stopPropagation();
            onProgramMutated();
            invalidImmErrors.clear();
            if (ex.mt_w_prog_del) ex.mt_w_prog_del(i);
            const nextLen = ex.mt_w_prog_len();
            if (mtInsertAt > nextLen) mtInsertAt = -1;
            if (activePcLine >= nextLen) activePcLine = Math.max(0, nextLen - 1);
            emit('region_op_del', { rid, idx: i });
            render();
          });
          ctrls.append(insB, upB, dnB, delB);
          li.appendChild(ctrls);
          ol.appendChild(li);
        }
      }
      progWrap.appendChild(ol);
      pendingFocusImmIdx = -1;
      if (focusImmTarget) {
        queueMicrotask(() => {
          focusImmTarget.focus();
          focusImmTarget.select();
        });
      }

      // Quick single-line keyboard input (supports hex 0xA5, binary 0b10100101, real memory & MMIO)
      const qRow = h('div', 'mt-quick-row');
      const qIn = h('input', 'rf-script-name mono mt-quick-in');
      qIn.type = 'text';
      qIn.spellcheck = false;
      qIn.autocomplete = 'off';
      const exOp = stageExampleOp(rid);
      qIn.placeholder = mtInsertAt >= 0
        ? `Insert before line ${mtInsertAt + 1} (e.g. ${exOp})…`
        : `Type RV32I op & press Enter (e.g. ${exOp})…`;
      const addTyped = () => {
        const res = parseMtAsmLine(qIn.value);
        if (res.empty) return;
        if (res.error) {
          lastRunTone = 'is-warn';
          lastRunMsg = res.error;
          render();
          return;
        }
        if (ex.mt_w_op_unlocked(res.op) !== 1) {
          lastRunTone = 'is-warn';
          lastRunMsg = `"${qIn.value.trim()}" is locked — finish its lesson + quiz in 📖 Lesson to unlock (0 B).`;
          render();
          return;
        }
        if (opUsesImm(res.op)) {
          const b = getImmBounds(res.op, rid);
          if (res.imm < b.min || res.imm > b.max) {
            lastRunTone = 'is-warn';
            lastRunMsg = `Out of range: ${res.imm} is outside ${b.hint} for ${stageInfo.short}.`;
            render();
            return;
          }
        }
        pushOrInsertMt(res.op, res.rd, res.rs1, res.rs2, res.imm, qIn.value.trim(), false);
        lastRunMsg = '';
        render();
      };
      const qAdd = h('button', 'rf-sbtn is-save mt-quick-add', mtInsertAt >= 0 ? `Insert @${mtInsertAt + 1}` : '+ Add');
      qAdd.type = 'button';
      const syncQuickAddState = () => {
        qAdd.disabled = qIn.value.trim().length === 0;
      };
      syncQuickAddState();
      qIn.addEventListener('input', syncQuickAddState);
      qIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (!qAdd.disabled) addTyped(); }
        else if (e.key === 'Escape' && mtInsertAt >= 0) { mtInsertAt = -1; render(); }
      });
      qAdd.addEventListener('click', addTyped);
      qRow.append(qIn, qAdd);
      progWrap.appendChild(qRow);

      // Instruction Palette (locked ops open their Chapter lesson + quiz modal — zero Byte cost!)
      const pal = h('div', 'mt-pal');
      const reqIgMask = ex.mt_w_reg_req_ig_mask ? (ex.mt_w_reg_req_ig_mask(rid) | 1) : 0xFF;
      const focusLabels = STAGE_FOCUS_OPS[rid] || null;
      const canFilterLoop = rid >= 6 && rid <= 12;
      const activePalette = rid <= 3
        ? PALETTE_SINGLE_OPS.filter((it) => rid >= (it.minRid ?? 0))
        : (rid === 4 || rid === 5)
          ? PALETTE_CELL_RW_OPS
          : (showAllOps || !canFilterLoop)
            ? PALETTE_LOOP_OPS
            : (focusLabels
                ? PALETTE_LOOP_OPS.filter((it) => focusLabels.includes(it.label))
                : PALETTE_LOOP_OPS.filter((it) => (reqIgMask & (1 << it.insnGroup)) !== 0));
      for (const item of activePalette) {
        const unlocked = ex.mt_w_op_unlocked(item.op) === 1;
        const btn = h('button', 'rf-sbtn mono' + (unlocked ? '' : ' is-locked') + (item.label === 'nop' ? ' mt-op-nop' : ''));
        const ic = unlocked ? makeOpIcon(item.label, 'op-ic rf-op-ic') : null;
        if (ic) btn.append(ic, document.createTextNode(item.label));
        else btn.textContent = (unlocked ? '+ ' : '🔒 ') + item.label;
        btn.type = 'button';
        btn.title = unlocked ? (item.tip || item.label) : `${item.label} is locked — click to learn or unlock (0 B)`;
        btn.addEventListener('click', () => {
          if (!unlocked) {
            const g = item.insnGroup;
            const gName = readStr(ex, ex.mt_w_insn_group_name(g));
            const gCh = ex.mt_w_insn_group_chapter(g);
            const gPuz = ex.mt_w_insn_group_lesson(g);
            const gMnem = item.focusOp || readStr(ex, ex.mt_w_insn_group_mnem(g)).toLowerCase();
            emit('region_op_locked_click', { rid, op: item.label, insnGroup: g, chapter: gCh });
            lastRunTone = 'is-warn';
            lastRunMsg = `${item.label} unlocks via ${gName} (Ch ${gCh} lesson + quiz, 0 B).`;
            courseModal.openChapter(gCh, gPuz, gMnem);
            render();
            return;
          }
          const wantsImm = item.label !== 'nop' && [0, 1, 4, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18, 20].includes(item.op);
          pushOrInsertMt(item.op, item.rd, item.rs1, item.rs2, item.imm, item.label, wantsImm);
          render();
        });
        pal.appendChild(btn);
      }
      if (canFilterLoop) {
        const moreBtn = h('button', 'rf-sbtn mono', showAllOps ? '− Less' : '+ All');
        moreBtn.type = 'button';
        moreBtn.title = showAllOps ? 'Show only ops needed for this stage' : 'Show all 20 RV32I loop instructions';
        moreBtn.addEventListener('click', () => {
          showAllOps = !showAllOps;
          render();
        });
        pal.appendChild(moreBtn);
      }
      progWrap.appendChild(pal);

      // Compact inline unlock strip right under the palette (never shifts program boxes above)
      if (missingIg > 0) {
        const gName = readStr(ex, ex.mt_w_insn_group_name(missingIg));
        const gCh = ex.mt_w_insn_group_chapter(missingIg);
        const gPuz = ex.mt_w_insn_group_lesson(missingIg);
        const gMnem = readStr(ex, ex.mt_w_insn_group_mnem(missingIg));
        const uRow = h('div', 'mt-pal-unlock');
        uRow.appendChild(h('span', 'mt-pal-unlock-txt', `🔒 This stage needs ${gName} (0 B):`));
        const uActs = h('span', 'mt-pal-unlock-acts');
        const learnBtn = h('button', 'rf-sbtn rf-primary', `📖 Learn Ch ${gCh}`);
        learnBtn.type = 'button';
        learnBtn.addEventListener('click', () => courseModal.openChapter(gCh, gPuz, gMnem.toLowerCase()));
        const skipBtn = h('button', 'rf-sbtn', 'Unlock Now');
        skipBtn.type = 'button';
        skipBtn.addEventListener('click', () => {
          if (ex.mt_w_complete_lesson) ex.mt_w_complete_lesson(missingIg);
          if (ex.mt_w_pass_quiz) ex.mt_w_pass_quiz(missingIg);
          dismissedMissingInsn.add(`r${rid}_g${missingIg}`);
          lastRunTone = 'is-ok';
          lastRunMsg = `✓ Unlocked ${gName} — ready to solve!`;
          saveState();
          render();
        });
        uActs.append(learnBtn, skipBtn);
        uRow.appendChild(uActs);
        progWrap.appendChild(uRow);
      }

      /* Top toolbar Run & Verify executes & verifies; edits also run live in WASM */
    }

    regionBoxEl.appendChild(progWrap);
  }

  /** Render the top progressing single-branch hardware tree (Bit -> Nibble -> Byte -> ... -> CPU). */
  function renderHardwareBoardSvg() {
    if (!hwBoardHostEl) return;
    const repMask = ex.mt_w_repaired_mask() >>> 0;
    const powMask = ex.mt_w_powered_mask() >>> 0;
    const curRid = ex.mt_w_active_region();
    const cpuBooted = !!(ex.mt_w_cpu_booted && ex.mt_w_cpu_booted());

    let onlineCount = 0;
    for (let r = 0; r < MT_REPAIR_REGIONS; r++) if ((repMask >>> r) & 1) onlineCount++;
    if (hwBoardCountEl) {
      hwBoardCountEl.textContent = cpuBooted ? 'CPU BOOTED' : `${onlineCount}/${MT_REPAIR_REGIONS} ONLINE`;
      hwBoardCountEl.className = 'mono rf-tab-pill' + (cpuBooted || onlineCount === MT_REPAIR_REGIONS ? ' pos' : '');
    }

    const svgEl = (tag, attrs) => {
      const el = document.createElementNS(SVG_NS, tag);
      if (attrs) for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };

    const svg = svgEl('svg', {
      viewBox: '0 0 640 318',
      class: 'rf-hw-board-svg',
      role: 'img',
      'aria-label': 'Interactive EMP recovery mainboard schematic showing subsystem bring-up status',
    });

    // PCB substrate + 4 corner mounting holes + silkscreen header
    svg.appendChild(svgEl('rect', { x: 4, y: 4, width: 632, height: 310, class: 'hw-pcb-bg' }));
    for (const [cx, cy] of [[16, 16], [624, 16], [16, 302], [624, 302]]) {
      svg.appendChild(svgEl('circle', { cx, cy, r: 4, class: 'hw-pcb-hole' }));
    }
    const silk = svgEl('text', { x: 30, y: 20, class: 'hw-pcb-silk' });
    silk.textContent = 'BURNOUT MAINBOARD REV 4.3 · 14-STAGE BRING-UP (BITS → 4-MODULE MEM/LOOPS → CPU)';
    svg.appendChild(silk);

    // 4-row serpentine layout: Row 1 (R0..R3 Bits), Row 2 (R4..R7 Mem/Loops), Row 3 (R8..R11 Systems), Row 4 (R12 + R13 CPU)
    const chips = [
      { id: 0,  x: 24,  y: 34,  w: 126, h: 50, code: 'R0 · 1b',     name: 'PWR_EN',    sub: 'Power Latch' },
      { id: 1,  x: 180, y: 34,  w: 126, h: 50, code: 'R1 · 4b',     name: 'FAULT_CLR', sub: '4-Rail PMIC' },
      { id: 2,  x: 336, y: 34,  w: 126, h: 50, code: 'R2 · 8b',     name: 'PERIPH_EN', sub: 'Bus Clocks' },
      { id: 3,  x: 492, y: 34,  w: 126, h: 50, code: 'R3 · 8b',     name: 'BIT_SHIFT', sub: 'Shift Reg' },

      { id: 4,  x: 492, y: 104, w: 126, h: 50, code: 'R4 · MEM 1',  name: 'DRAM_CFG',  sub: '1×8 lw/sw' },
      { id: 5,  x: 336, y: 104, w: 126, h: 50, code: 'R5 · MEM 2',  name: 'DRAM_PAIR', sub: '2×8 +4 Stride' },
      { id: 6,  x: 180, y: 104, w: 126, h: 50, code: 'R6 · MEM 3',  name: 'DRAM_LOOP', sub: '10×8 bne Loop' },
      { id: 7,  x: 24,  y: 104, w: 126, h: 50, code: 'R7 · MEM 4',  name: 'SCRUB',     sub: '12×8 andi Loop' },

      { id: 8,  x: 24,  y: 174, w: 126, h: 50, code: 'R8 · 12×8',   name: 'RX_SYNC',   sub: 'Serial Shift' },
      { id: 9,  x: 180, y: 174, w: 126, h: 50, code: 'R9 · 16×16',  name: 'OLED',      sub: '2-Ptr VRAM' },
      { id: 10, x: 336, y: 174, w: 126, h: 50, code: 'R10 · 16×32', name: 'PAGE_TBL',  sub: 'L2 Hole Skip' },
      { id: 11, x: 492, y: 174, w: 126, h: 50, code: 'R11 · 16×32', name: 'DMA_RING',  sub: 'Ring Buffer' },

      { id: 12, x: 336, y: 246, w: 282, h: 54, code: 'R12 · 32×32', name: 'PPR_MAP',   sub: 'Spare-Row Remap · jal/ret' },
      { id: 13, x: 24,  y: 244, w: 274, h: 58, code: 'R13 · BOOT',  name: 'CPU CORE',  sub: cpuBooted ? 'BOOTED · ONLINE' : 'Reset Vector' },
    ];

    // Copper bus traces connecting R(i) -> R(i+1)
    const traces = [
      { from: 0,  d: 'M150 59 H180' },
      { from: 1,  d: 'M306 59 H336' },
      { from: 2,  d: 'M462 59 H492' },
      { from: 3,  d: 'M555 84 V104' },
      { from: 4,  d: 'M492 129 H462' },
      { from: 5,  d: 'M336 129 H306' },
      { from: 6,  d: 'M180 129 H150' },
      { from: 7,  d: 'M87 154 V174' },
      { from: 8,  d: 'M150 199 H180' },
      { from: 9,  d: 'M306 199 H336' },
      { from: 10, d: 'M462 199 H492' },
      { from: 11, d: 'M555 224 V246' },
      { from: 12, d: 'M336 273 H298' },
    ];

    for (const tr of traces) {
      const done = ((repMask >>> tr.from) & 1) !== 0;
      const nextActive = curRid === tr.from + 1;
      const cls = 'hw-trace' + (done ? ' is-lit' : (nextActive ? ' is-active' : ''));
      svg.appendChild(svgEl('path', { d: tr.d, class: cls }));
    }

    // Draw each IC chip
    for (const c of chips) {
      const isDone = c.id === MT_REPAIR_REGIONS ? cpuBooted : (((repMask >>> c.id) & 1) !== 0);
      const isPow = c.id === MT_REPAIR_REGIONS ? (onlineCount >= MT_REPAIR_REGIONS) : (((powMask >>> c.id) & 1) !== 0);
      const isCur = curRid === c.id;
      const cls = 'hw-chip' + (isDone ? ' is-done' : (isCur ? ' is-active' : (isPow ? ' is-ready' : ' is-locked')));

      const g = svgEl('g', { class: cls, tabindex: isPow || isDone ? '0' : '-1', role: 'button', 'aria-label': `${c.name} (${c.sub})` });

      // IC pins along top & bottom edges
      const pinCount = c.id === MT_REPAIR_REGIONS ? 8 : 5;
      for (let pIdx = 0; pIdx < pinCount; pIdx++) {
        const px = c.x + 14 + pIdx * ((c.w - 28) / Math.max(1, pinCount - 1));
        g.appendChild(svgEl('line', { x1: px, y1: c.y - 4, x2: px, y2: c.y, class: 'hw-chip-pin' }));
        g.appendChild(svgEl('line', { x1: px, y1: c.y + c.h, x2: px, y2: c.y + c.h + 4, class: 'hw-chip-pin' }));
      }

      // Main IC package body
      g.appendChild(svgEl('rect', { x: c.x, y: c.y, width: c.w, height: c.h, class: 'hw-chip-body' }));

      // Status LED square in top-right corner
      g.appendChild(svgEl('rect', { x: c.x + c.w - 13, y: c.y + 6, width: 7, height: 7, class: 'hw-chip-led' }));

      // Code tag, subsystem name, subtitle
      const tCode = svgEl('text', { x: c.x + 8, y: c.y + 14, class: 'hw-chip-code' });
      tCode.textContent = c.code;
      const tName = svgEl('text', { x: c.x + 8, y: c.y + 30, class: 'hw-chip-name' });
      tName.textContent = c.name;
      const tSub = svgEl('text', { x: c.x + 8, y: c.y + 43, class: 'hw-chip-sub' });
      tSub.textContent = isDone ? '● ONLINE' : (isPow ? c.sub : '○ OFFLINE');
      g.append(tCode, tName, tSub);

      // R5 OLED mini 4x4 pixel display inside the chip
      if (c.id === 5) {
        const ox = c.x + c.w - 38;
        const oy = c.y + 18;
        g.appendChild(svgEl('rect', { x: ox, y: oy, width: 28, height: 24, class: 'hw-oled-screen' }));
        const emblem = [
          0, 1, 1, 0,
          1, 1, 1, 1,
          1, 0, 0, 1,
          0, 1, 1, 0,
        ];
        for (let py = 0; py < 4; py++) {
          for (let px = 0; px < 4; px++) {
            const on = emblem[py * 4 + px] === 1;
            g.appendChild(svgEl('rect', {
              x: ox + 3 + px * 6,
              y: oy + 3 + py * 5,
              width: 4,
              height: 3.5,
              class: 'hw-oled-px' + (on ? ' is-on' : ''),
            }));
          }
        }
      }

      if (isPow || isDone) {
        const activateChip = () => {
          ex.mt_w_select_region(c.id);
          clearProgState();
          saveState();
          render();
          if (onOpenHwModal) onOpenHwModal(c.id);
          else if (onRegionSelected) onRegionSelected(c.id);
        };
        g.addEventListener('click', activateChip);
        g.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            activateChip();
          }
        });
      }

      svg.appendChild(g);
    }

    hwBoardHostEl.replaceChildren(svg);

    if (hwBoardCapEl) {
      const st = HW_STAGES[curRid] || HW_STAGES[0];
      const curDone = curRid === MT_REPAIR_REGIONS ? cpuBooted : (((repMask >>> curRid) & 1) !== 0);
      const stateLbl = curDone ? 'ONLINE' : 'POWERED — READY TO ACTIVATE';
      hwBoardCapEl.textContent = `${st.full} · ${stateLbl} — ${st.story}`;
    }
  }

  function renderHwProgressionStrip() {
    if (!hwStripEl) return;
    hwStripEl.replaceChildren();
    const activeReg = ex.mt_w_active_region();
    const repMask = ex.mt_w_repaired_mask() >>> 0;
    const starMask = ex.mt_w_star_mask ? (ex.mt_w_star_mask() >>> 0) : 0;
    const regCount = Math.min(HW_STAGES.length, ex.mt_w_region_count ? ex.mt_w_region_count() : MT_TOTAL_REGIONS);
    const fixed10 = countRepaired10();

    let activeBtn = null;
    for (let r = 0; r < regCount; r++) {
      const stage = HW_STAGES[r];
      const isRepaired = r < MT_REPAIR_REGIONS ? (((repMask >>> r) & 1) === 1) : (ex.mt_w_cpu_booted() === 1);
      const isStar = r < MT_REPAIR_REGIONS && (((starMask >>> r) & 1) === 1);
      const isPowered = r < MT_REPAIR_REGIONS
        ? (!ex.mt_w_is_powered || ex.mt_w_is_powered(r) === 1)
        : fixed10 >= 10;
      const isCur = r === activeReg;
      const qStep = (r < MT_REPAIR_REGIONS && ex.mt_w_quiz_step) ? ex.mt_w_quiz_step(r) : 0;
      const qTot = (r < MT_REPAIR_REGIONS && ex.mt_w_quiz_total) ? ex.mt_w_quiz_total(r) : 1;

      const btn = h(
        'button',
        'rf-hw-node' +
          (isCur ? ' is-cur' : '') +
          (isRepaired ? ' is-done' : (isPowered ? ' is-ready' : ' is-locked'))
      );
      btn.type = 'button';
      btn.dataset.region = String(r);
      btn.setAttribute('aria-current', isCur ? 'step' : 'false');
      const fullTitle = readStr(ex, ex.mt_w_reg_title(r)) || stage.full;
      btn.title = `${stage.short} (${stage.spec}) — ${fullTitle}. Click to open Hardware Quiz & Sandbox.`;

      btn.appendChild(createHwStageSvg(r, 'rf-hw-svg'));
      const meta = h('span', 'rf-hwn-meta');
      meta.appendChild(h('span', 'rf-hwn-lbl', stage.short));
      let subTxt = stage.spec;
      if (isRepaired) subTxt = isStar ? `★ ${stage.spec}` : `✓ ${stage.spec}`;
      else if (r === MT_REPAIR_REGIONS) subTxt = `${fixed10}/${MT_REPAIR_REGIONS}`;
      else if (isPowered && qTot > 1) subTxt = `${stage.spec} · ${qStep}/${qTot}`;
      else if (!isPowered) subTxt = `🔒 ${stage.spec}`;
      meta.appendChild(h('span', 'rf-hwn-sub mono', subTxt));
      btn.appendChild(meta);

      btn.addEventListener('click', () => {
        zoomedRow = -1;
        lastRunMsg = '';
        lastLoopHint = false;
        sandboxStepIdx = -1;
        stopPcSweep();
        activePcLine = 0;
        if (ex.mt_w_active_region() !== r) {
          ex.mt_w_select_region(r);
          clearProgState();
          if (onCoachRegion) onCoachRegion(r);
          emit('region_select', { rid: r, source: 'hw_strip' });
          saveState();
        }
        render();
        if (onOpenHwModal) onOpenHwModal(r);
        else if (onRegionSelected) onRegionSelected(r);
      });

      hwStripEl.appendChild(btn);
      if (isCur) activeBtn = btn;

      if (r < regCount - 1) {
        hwStripEl.appendChild(h('span', 'rf-hw-link' + (isRepaired ? ' is-lit' : '')));
      }
    }

    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      try {
        activeBtn.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
      } catch {}
    }
  }

  function renderHwModalHeader() {
    const rid = ex.mt_w_active_region();
    const stage = HW_STAGES[rid] || HW_STAGES[0];
    const title = readStr(ex, ex.mt_w_reg_title(rid)) || stage.full;
    if (hwModalIcEl) {
      hwModalIcEl.replaceChildren(createHwStageSvg(rid, 'rf-hw-svg'));
    }
    if (hwModalTitleEl) {
      hwModalTitleEl.textContent = `Stage ${rid + 1}/${HW_STAGES.length} · ${stage.short} — ${title}`;
    }
    if (hwStageStripEl) {
      hwStageStripEl.replaceChildren();
      for (let i = 0; i < HW_STAGES.length; i++) {
        const rep = ex.mt_w_is_repaired ? ex.mt_w_is_repaired(i) === 1 : false;
        const pwr = ex.mt_w_is_powered ? ex.mt_w_is_powered(i) === 1 : i === 0;
        const cur = i === rid;
        const btn = h('button', 'mt-cdot mono' + (cur ? ' is-cur' : '') + (rep ? ' is-done' : '') + (!pwr && !rep && !cur ? ' is-locked' : ''), String(i + 1));
        btn.type = 'button';
        btn.title = `Stage ${i + 1}: ${HW_STAGES[i].short} — ${HW_STAGES[i].full}`;
        btn.addEventListener('click', () => {
          pendingAdvance = null;
          ex.mt_w_select_region(i);
          clearProgState();
          if (onCoachRegion) onCoachRegion(i);
          zoomedRow = -1;
          lastLoopHint = false;
          emit('region_select', { rid: i });
          saveState();
          render();
        });
        hwStageStripEl.appendChild(btn);
      }
    }
    if (hwPrevBtn) hwPrevBtn.disabled = rid <= 0;
    if (hwNextBtn) {
      const hasPending = !!pendingAdvance;
      hwNextBtn.disabled = !hasPending && rid >= HW_STAGES.length - 1;
      hwNextBtn.classList.toggle('is-next-ready', hasPending);
      hwNextBtn.textContent = hasPending
        ? (pendingAdvance.kind === 'quiz' ? 'Next Question ▶' : 'Next Stage ▶')
        : 'Next ▶';
    }
  }

  /** Step-by-step RV32I sandbox simulator for live failure diagnostics inside #rf-hw-modal. */
  function simulateRegionTrace(rid) {
    const bits = ex.mt_w_cur_bits();
    const rows = Math.max(1, ex.mt_w_cur_rows());
    const fault = ex.mt_w_reg_fault(rid);
    const mask = bits >= 32 ? 0xFFFFFFFF : (((1 << bits) - 1) >>> 0);
    const rawBad = (r) => ((ex.mt_w_orig_bad ? ex.mt_w_orig_bad(r) : ex.mt_w_bad(r)) >>> 0) & mask;
    const bad0 = rawBad(0);
    const good0 = (ex.mt_w_good(0) >>> 0) & mask;
    const pLen = ex.mt_w_prog_len();
    const usesMemTables = rid >= 4 && rid < MT_REPAIR_REGIONS;

    const regs = new Uint32Array(32);
    const memBad = new Map();
    const memDmg = new Map();
    const memAux = new Map();
    const memRemap = new Map();

    const WORDS_BASE = 0x80000000 >>> 0;
    const DMG_BASE   = 0x80000400 >>> 0;
    const AUX_BASE   = 0x80000800 >>> 0;
    const REMAP_BASE = 0x80000C00 >>> 0;

    if (usesMemTables) {
      const sampleRows = Math.min(rows, 128);
      for (let r = 0; r < sampleRows; r++) {
        const b = rawBad(r);
        const g = (ex.mt_w_good(r) >>> 0) & mask;
        let aux = (b ^ g) & mask;
        if (fault === 1) aux = (~(b & ~g)) & mask;      // FLT_STUCK1 clear mask
        else if (fault === 2) aux = ((~b) & g) & mask;  // FLT_STUCK0 set mask
        const physIdx = (rid === 12) ? ((r + 3) % sampleRows) : r;
        memBad.set((WORDS_BASE + physIdx * 4) >>> 0, b);
        memDmg.set((DMG_BASE + r) >>> 0, b !== g ? 1 : 0);
        memAux.set((AUX_BASE + physIdx * 4) >>> 0, aux);
        memRemap.set((REMAP_BASE + r * 4) >>> 0, (WORDS_BASE + physIdx * 4) >>> 0);
      }
      regs[10] = WORDS_BASE;
      regs[11] = DMG_BASE;
      regs[12] = rows >>> 0;
      regs[13] = mask >>> 0;
      regs[14] = AUX_BASE;
      regs[15] = REMAP_BASE;
    } else {
      regs[10] = bad0;
      regs[11] = good0;
      regs[12] = 1;
      regs[13] = mask;
      regs[14] = rows >>> 0;
    }

    const insns = [];
    for (let i = 0; i < pLen; i++) {
      insns.push({
        op: ex.mt_w_prog_get_op ? ex.mt_w_prog_get_op(i) : 1,
        rd: ex.mt_w_prog_get_rd ? ex.mt_w_prog_get_rd(i) : 0,
        rs1: ex.mt_w_prog_get_rs1 ? ex.mt_w_prog_get_rs1(i) : 0,
        rs2: ex.mt_w_prog_get_rs2 ? ex.mt_w_prog_get_rs2(i) : 0,
        imm: ex.mt_w_prog_get_imm ? ex.mt_w_prog_get_imm(i) : 0,
        asm: readStr(ex, ex.mt_w_prog_fmt(i)),
      });
    }

    const readWord = (addr) => {
      const a = ((addr >>> 0) & ~3) >>> 0;
      if (memBad.has(a)) return memBad.get(a) >>> 0;
      if (memAux.has(a)) return memAux.get(a) >>> 0;
      if (memRemap.has(a)) return memRemap.get(a) >>> 0;
      return 0;
    };
    const readByte = (addr) => {
      const a = addr >>> 0;
      if (memDmg.has(a)) return memDmg.get(a) & 0xFF;
      return readWord(a) & 0xFF;
    };
    const writeWord = (addr, val) => {
      const a = ((addr >>> 0) & ~3) >>> 0;
      memBad.set(a, val >>> 0);
    };

    const snapRegs = () => ({
      a0: regs[10] >>> 0,
      a1: regs[11] >>> 0,
      a2: regs[12] >>> 0,
      a3: regs[13] >>> 0,
      a4: regs[14] >>> 0,
      a5: regs[15] >>> 0,
      ra: regs[1] >>> 0,
      t0: regs[5] >>> 0,
      t1: regs[6] >>> 0,
      t2: regs[7] >>> 0,
      t3: regs[28] >>> 0,
    });

    const initialRegs = snapRegs();
    const trace = [];
    let pc = 0;
    let halted = false;
    let loopCapHit = false;
    const MAX_STEPS = 64;
    const row0Addr = rid === 12 ? (memRemap.get(REMAP_BASE) >>> 0) : WORDS_BASE;

    for (let s = 0; s < MAX_STEPS && pc >= 0 && pc < insns.length && !halted; s++) {
      const ins = insns[pc];
      const v1 = regs[ins.rs1] >>> 0;
      const v2 = regs[ins.rs2] >>> 0;
      const imm = ins.imm | 0;
      let nextPc = pc + 1;
      let changedReg = -1;
      let beforeVal = 0;
      let afterVal = 0;
      let note = '';

      const writeReg = (rd, val) => {
        if (rd > 0 && rd < 32) {
          beforeVal = regs[rd] >>> 0;
          regs[rd] = val >>> 0;
          afterVal = regs[rd] >>> 0;
          changedReg = rd;
        }
      };

      switch (ins.op) {
        case 0: writeReg(ins.rd, imm >>> 0); break; // li
        case 1: writeReg(ins.rd, (v1 + imm) >>> 0); break; // addi
        case 2: writeReg(ins.rd, (v1 + v2) >>> 0); break; // add
        case 3: writeReg(ins.rd, (v1 - v2) >>> 0); break; // sub
        case 4: writeReg(ins.rd, (v1 ^ (imm >>> 0)) >>> 0); break; // xori
        case 5: writeReg(ins.rd, (v1 & (imm >>> 0)) >>> 0); break; // andi
        case 6: writeReg(ins.rd, (v1 | (imm >>> 0)) >>> 0); break; // ori
        case 7: writeReg(ins.rd, (v1 << (imm & 31)) >>> 0); break; // slli
        case 8: writeReg(ins.rd, (v1 >>> (imm & 31)) >>> 0); break; // srli
        case 9: writeReg(ins.rd, (v1 ^ v2) >>> 0); break; // xor
        case 10: writeReg(ins.rd, (v1 & v2) >>> 0); break; // and
        case 11: writeReg(ins.rd, (v1 | v2) >>> 0); break; // or
        case 12: writeReg(ins.rd, readWord((v1 + imm) >>> 0)); break; // lw
        case 20: writeReg(ins.rd, readByte((v1 + imm) >>> 0)); break; // lbu
        case 13: { // sw
          const addr = (v1 + imm) >>> 0;
          writeWord(addr, v2);
          note = `mem[${hex32(addr, 8)}]=${fmtStageShort(v2, bits)}`;
          break;
        }
        case 14: if (v1 === v2) { nextPc = pc + imm; note = `branch → #${nextPc}`; } else { note = 'not taken'; } break;
        case 15: if (v1 !== v2) { nextPc = pc + imm; note = `branch → #${nextPc}`; } else { note = 'not taken'; } break;
        case 16: if ((v1 | 0) < (v2 | 0)) { nextPc = pc + imm; note = `branch → #${nextPc}`; } else { note = 'not taken'; } break;
        case 17: if ((v1 | 0) >= (v2 | 0)) { nextPc = pc + imm; note = `branch → #${nextPc}`; } else { note = 'not taken'; } break;
        case 18: writeReg(ins.rd, nextPc); nextPc = pc + imm; note = `jump → #${nextPc}`; break;
        case 19: {
          if (regs[ins.rs1] > 0 && regs[ins.rs1] < insns.length) {
            nextPc = regs[ins.rs1] >>> 0;
            note = `ret → #${nextPc}`;
          } else {
            halted = true;
            note = 'ret';
          }
          break;
        }
        default: break;
      }

      const curOut0 = usesMemTables
        ? ((memBad.get(row0Addr) >>> 0) & mask)
        : ((regs[10] >>> 0) & mask);

      trace.push({
        step: s + 1,
        pc,
        op: ins.op,
        imm,
        asm: ins.asm,
        changedReg: changedReg >= 0 ? REG_LABELS[changedReg] : '',
        before: beforeVal,
        after: afterVal,
        note,
        out0: curOut0,
        regs: snapRegs(),
      });

      pc = nextPc;
      if (s === MAX_STEPS - 1 && pc >= 0 && pc < insns.length && !halted) {
        loopCapHit = true;
      }
    }

    const finalOut0 = trace.length > 0 ? trace[trace.length - 1].out0 : bad0;
    const finalRegs = trace.length > 0 ? trace[trace.length - 1].regs : initialRegs;
    return {
      bits,
      rows,
      fault,
      mask,
      bad0,
      good0,
      isLoopRegion: usesMemTables,
      initialRegs,
      finalRegs,
      finalOut0,
      trace,
      loopCapHit,
    };
  }

  /** Prototype animated MCU -> PMIC FAULT_CLR (4-rail) circuit schematic for Stage 2 (rid === 1). */
  function buildFaultClrCircuitSection({ sim, inspected, liveOut0, pLen, diffBits, isRepaired }) {
    const sec = h('div', 'hw-sb-section hw-cir-sec');
    const allOk = diffBits.length === 0 && (pLen > 0 || isRepaired);
    const activeStep = inspected || (sim.trace.length > 0 ? sim.trace[sim.trace.length - 1] : null);
    const hasOp = pLen > 0 && !!activeStep;

    const kick = h('div', 'hw-sb-kicker');
    const statusTxt = allOk
      ? '✓ ALL 4 RAILS OK · PWR_OK LIT'
      : hasOp
        ? `STEP #${activeStep.step} · ${diffBits.length} FAULT${diffBits.length === 1 ? '' : 'S'} ACTIVE`
        : `${diffBits.length} STUCK FAULT${diffBits.length === 1 ? '' : 'S'} · IDLE`;
    kick.append(
      h('span', '', 'Live Circuit · MCU → PMIC FAULT_CLR'),
      h('span', 'mono ' + (allOk ? 'hw-cir-st-ok' : 'hw-cir-st-err'), statusTxt)
    );
    sec.appendChild(kick);

    const svg = svgEl('svg', {
      viewBox: '0 0 470 164',
      class: 'hw-cir-svg' + (allOk ? ' is-all-ok' : hasOp ? ' is-running' : ' is-idle'),
      role: 'img',
      'aria-label': 'Animated circuit diagram showing RV32I MCU driving the 4-bit PMIC FAULT_CLR register and 4 power rail LEDs',
    });

    // PCB substrate + corner mounting holes + silkscreen header
    svg.appendChild(svgEl('rect', { x: 2, y: 2, width: 466, height: 160, class: 'hw-cir-pcb' }));
    for (const [hx, hy] of [[10, 10], [460, 10], [10, 154], [460, 154]]) {
      svg.appendChild(svgEl('circle', { cx: hx, cy: hy, r: 3, class: 'hw-cir-hole' }));
    }
    const topSilk = svgEl('text', { x: 20, y: 14, class: 'hw-cir-silk' });
    topSilk.textContent = 'RV32I BUS → PMIC FAULT_CLR (0x4000_0004) → 4-RAIL STATUS LEDs';
    svg.appendChild(topSilk);

    const ys = [46, 68, 90, 112]; // rows for b3, b2, b1, b0
    const railNames = ['3V3', '1V8', 'DDR', 'CORE'];

    // --- LEFT IC: RV32I MCU ---
    const mcuCls = 'hw-cir-ic' + (allOk ? ' is-ok' : hasOp ? ' is-active' : '');
    const mcuG = svgEl('g', { class: mcuCls });
    for (const y of ys) {
      mcuG.appendChild(svgEl('line', { x1: 8, y1: y, x2: 14, y2: y, class: 'hw-cir-pin' }));
      mcuG.appendChild(svgEl('line', { x1: 126, y1: y, x2: 132, y2: y, class: 'hw-cir-pin' }));
    }
    mcuG.appendChild(svgEl('rect', { x: 14, y: 24, width: 112, height: 114, class: 'hw-cir-ic-body' }));
    mcuG.appendChild(svgEl('path', { d: 'M62 24 A8 8 0 0 0 78 24', class: 'hw-cir-notch' }));

    const mcuTitle = svgEl('text', { x: 70, y: 41, 'text-anchor': 'middle', class: 'hw-cir-title' });
    mcuTitle.textContent = 'RV32I MCU';
    mcuG.appendChild(mcuTitle);

    // Live a0 register readout inside MCU
    mcuG.appendChild(svgEl('rect', { x: 22, y: 48, width: 96, height: 34, class: 'hw-cir-regbox' }));
    const a0Bin = (liveOut0 & 0xF).toString(2).padStart(4, '0');
    const a0Line = svgEl('text', { x: 70, y: 63, 'text-anchor': 'middle', class: 'hw-cir-regval' });
    a0Line.textContent = `a0 = ${a0Bin}`;
    const a0Hex = svgEl('text', { x: 70, y: 76, 'text-anchor': 'middle', class: 'hw-cir-sub' });
    a0Hex.textContent = `0x${(liveOut0 & 0xF).toString(16).toUpperCase()} · dec ${liveOut0 & 0xF}`;
    mcuG.append(a0Line, a0Hex);

    // Active instruction box inside MCU
    mcuG.appendChild(svgEl('rect', { x: 22, y: 89, width: 96, height: 22, class: 'hw-cir-opbox' }));
    const opTxt = svgEl('text', { x: 70, y: 103, 'text-anchor': 'middle', class: 'hw-cir-optxt' });
    const rawAsm = hasOp ? String(activeStep.asm || '').replace(/\s+/g, ' ').trim() : 'IDLE (0 ops)';
    opTxt.textContent = rawAsm.length > 15 ? rawAsm.slice(0, 14) + '…' : rawAsm;
    mcuG.appendChild(opTxt);

    // MCU status indicator
    mcuG.appendChild(svgEl('rect', {
      x: 24, y: 120, width: 7, height: 7,
      class: 'hw-cir-mcu-led' + (allOk ? ' is-ok' : hasOp ? ' is-run' : ''),
    }));
    const mcuStat = svgEl('text', { x: 36, y: 127, class: 'hw-cir-sub' });
    mcuStat.textContent = allOk ? 'BUS VERIFIED' : hasOp ? 'DRIVING BUS' : 'AWAITING OP';
    mcuG.appendChild(mcuStat);
    svg.appendChild(mcuG);

    // Determine optional per-bit ALU mask tag from active op (andi=5, xori=4, ori=6)
    const opCode = hasOp ? activeStep.op : -1;
    const opSym = opCode === 5 ? '&' : opCode === 4 ? '^' : opCode === 6 ? '|' : '';
    const opImm = hasOp ? ((activeStep.imm >>> 0) & 0xF) : 0;

    // --- MIDDLE IC: PMIC FAULT_CLR REGISTER ---
    const pmicG = svgEl('g', { class: 'hw-cir-ic' + (allOk ? ' is-ok' : ' is-err') });
    pmicG.appendChild(svgEl('rect', { x: 196, y: 22, width: 122, height: 118, class: 'hw-cir-ic-body' }));
    const pmicTitle = svgEl('text', { x: 257, y: 34, 'text-anchor': 'middle', class: 'hw-cir-title' });
    pmicTitle.textContent = 'PMIC · FAULT_CLR';
    pmicG.appendChild(pmicTitle);

    // --- COLLECTOR BUS + MASTER PWR_OK LAMP ---
    const colG = svgEl('g', { class: 'hw-cir-collector' });
    colG.appendChild(svgEl('line', {
      x1: 398, y1: ys[0], x2: 398, y2: ys[3],
      class: 'hw-cir-wire' + (allOk ? ' is-ok' : ''),
    }));
    colG.appendChild(svgEl('line', {
      x1: 398, y1: 79, x2: 412, y2: 79,
      class: 'hw-cir-wire' + (allOk ? ' is-ok' : ''),
    }));
    if (allOk) {
      colG.appendChild(svgEl('line', {
        x1: 398, y1: 79, x2: 412, y2: 79,
        class: 'hw-cir-pulse is-ok d0',
      }));
    }

    // Per-bit bus traces (MCU -> PMIC -> Rail LED -> Collector)
    for (let i = 0; i < 4; i++) {
      const bitIdx = 3 - i; // b3, b2, b1, b0
      const y = ys[i];
      const curBit = (liveOut0 >>> bitIdx) & 1;
      const badBit = (sim.bad0 >>> bitIdx) & 1;
      const goodBit = (sim.good0 >>> bitIdx) & 1;
      const isBitOk = curBit === goodBit;
      const wasCleared = badBit !== goodBit && isBitOk;
      const delayCls = `d${i}`;

      // 1. Trace: MCU pin (132) -> PMIC pin (196)
      const wireCls = 'hw-cir-wire' + (isBitOk ? ' is-ok' : ' is-err');
      svg.appendChild(svgEl('line', { x1: 132, y1: y, x2: 196, y2: y, class: wireCls }));

      // Animated data pulse traveling MCU -> PMIC
      if (hasOp || !isBitOk) {
        const pulseCls = 'hw-cir-pulse ' + delayCls + (
          wasCleared ? ' is-fast-ok' : isBitOk ? ' is-ok' : hasOp ? ' is-err' : ' is-warn'
        );
        svg.appendChild(svgEl('line', { x1: 132, y1: y, x2: 196, y2: y, class: pulseCls }));
      }

      // Optional inline bitmask badge on the bus wire when an immediate bit op is active
      if (opSym) {
        const mBit = (opImm >>> bitIdx) & 1;
        const gateCls = 'hw-cir-gate' + (wasCleared ? ' is-ok' : !isBitOk ? ' is-err' : '');
        svg.appendChild(svgEl('rect', { x: 151, y: y - 7, width: 26, height: 14, class: gateCls }));
        const gTxt = svgEl('text', { x: 164, y: y + 3, 'text-anchor': 'middle', class: 'hw-cir-gatetxt' });
        gTxt.textContent = `${opSym}${mBit}`;
        svg.appendChild(gTxt);
      }

      // 2. Register latch cell inside PMIC
      const cellCls = 'hw-cir-latch' + (isBitOk ? ' is-ok' : ' is-err');
      pmicG.appendChild(svgEl('rect', { x: 204, y: y - 8, width: 106, height: 16, class: cellCls }));
      const lblLeft = svgEl('text', { x: 209, y: y + 3, class: 'hw-cir-latch-lbl' });
      lblLeft.textContent = `b${bitIdx}(${1 << bitIdx}) ${railNames[i]}`;
      const lblRight = svgEl('text', { x: 305, y: y + 3, 'text-anchor': 'end', class: 'hw-cir-latch-val' });
      lblRight.textContent = isBitOk ? `${curBit} · OK` : `${curBit} ≠ ${goodBit}`;
      pmicG.append(lblLeft, lblRight);

      // 3. Output trace: PMIC right edge (318) -> Rail LED (354)
      svg.appendChild(svgEl('line', { x1: 318, y1: y, x2: 354, y2: y, class: wireCls }));
      svg.appendChild(svgEl('line', {
        x1: 318, y1: y, x2: 354, y2: y,
        class: 'hw-cir-pulse ' + delayCls + (isBitOk ? ' is-ok' : ' is-err'),
      }));

      // 4. Rail Status LED + Collector tap
      const ledCls = 'hw-cir-led' + (isBitOk ? ' is-ok' : ' is-err');
      svg.appendChild(svgEl('circle', { cx: 360, cy: y, r: 5.5, class: ledCls }));
      const ledLbl = svgEl('text', { x: 369, y: y + 3, class: 'hw-cir-ledtxt' + (isBitOk ? ' is-ok' : ' is-err') });
      ledLbl.textContent = isBitOk ? 'ON' : 'FLT';
      svg.appendChild(ledLbl);

      colG.appendChild(svgEl('line', {
        x1: 390, y1: y, x2: 398, y2: y,
        class: 'hw-cir-wire' + (isBitOk ? ' is-ok' : ''),
      }));
    }

    svg.appendChild(pmicG);
    svg.appendChild(colG);

    // --- MASTER PWR_OK LAMP (Rightmost Output) ---
    const lampG = svgEl('g', { class: 'hw-cir-lamp' + (allOk ? ' is-lit' : ' is-fault') });
    lampG.appendChild(svgEl('rect', { x: 412, y: 46, width: 46, height: 66, class: 'hw-cir-lamp-box' }));

    // Schematic light rays around lamp (lit when all 4 rails OK)
    const cx = 435;
    const cy = 73;
    const rays = [
      [0, -14, 0, -19], [10, -10, 14, -14], [14, 0, 19, 0], [10, 10, 14, 14],
      [0, 14, 0, 19], [-10, 10, -14, 14], [-14, 0, -19, 0], [-10, -10, -14, -14],
    ];
    for (const [x1, y1, x2, y2] of rays) {
      lampG.appendChild(svgEl('line', {
        x1: cx + x1, y1: cy + y1, x2: cx + x2, y2: cy + y2,
        class: 'hw-cir-ray',
      }));
    }
    lampG.appendChild(svgEl('circle', { cx, cy, r: 10, class: 'hw-cir-lamp-bulb' }));
    const lampState = svgEl('text', { x: 435, y: 104, 'text-anchor': 'middle', class: 'hw-cir-lamp-lbl' });
    lampState.textContent = allOk ? 'PWR OK' : 'FAULT';
    lampG.appendChild(lampState);
    svg.appendChild(lampG);

    // Bottom live caption inside PCB silkscreen
    const botSilk = svgEl('text', { x: 20, y: 154, class: 'hw-cir-foot' + (allOk ? ' is-ok' : '') });
    if (allOk) {
      botSilk.textContent = '✓ Fault latches cleared — 3V3, 1V8, DDR & CORE rails energized!';
    } else {
      const badRails = diffBits.map((b) => `b${b} (${railNames[3 - b]})`).join(', ');
      botSilk.textContent = `Fault active on ${badRails} — drive a0 with andi a0, a0, ${sim.good0 & 0xF} to clear`;
    }
    svg.appendChild(botSilk);

    sec.appendChild(svg);
    return sec;
  }

  /** Render the right-hand Mini Execution & Failure Diagnostic Sandbox inside #rf-hw-modal. */
  function renderHwSandbox() {
    if (!hwSandboxEl) return;
    hwSandboxEl.replaceChildren();

    const rid = ex.mt_w_active_region();
    const stage = HW_STAGES[rid] || HW_STAGES[0];
    const title = readStr(ex, ex.mt_w_reg_title(rid)) || stage.full;
    const shape = ex.mt_w_reg_shape(rid);
    const budgetSize = ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(rid) : ex.mt_w_reg_budget(rid);
    const parSize = ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(rid) : ex.mt_w_reg_par(rid);
    const pLen = ex.mt_w_prog_len();
    const isRepaired = ex.mt_w_is_repaired(rid) === 1;
    const isPowered = rid >= 10 ? (countRepaired10() >= 10) : (!ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1);

    // Header card with large bespoke hardware SVG
    /* Stage title & budget already shown in modal header — render canvas flush */

    if (rid >= 10) {
      const fixed = countRepaired10();
      hwAlertsData.verdict = {
        tone: fixed >= 10 ? 'is-ok' : 'is-warn',
        title: fixed >= 10 ? '✓ All 10 Memory Stages Online' : `Waiting on ${10 - fixed} Hardware Stage(s)`,
        reasons: [fixed >= 10
          ? 'Mainframe memory bus verified from Bit (1-bit) through 512B Main RAM. Boot the CPU on the left!'
          : 'Click earlier stages along the top hardware tree (Bit → Nibble → Byte → … → RAM) to repair them first.'],
      };
      renderHwAlerts();
      return;
    }

    if (!isPowered) {
      const prevStage = HW_STAGES[Math.max(0, rid - 1)];
      hwAlertsData.verdict = {
        tone: 'is-warn',
        title: `Stage Locked — Repair ${prevStage.short} First`,
        reasons: [
          'Hardware powers up sequentially along the single-branch tree at 0 B cost.',
          `Use the ◀ Prev button above or click ${prevStage.short} in the top progression tree.`,
        ],
      };
      renderHwAlerts();
      return;
    }

    const sim = simulateRegionTrace(rid);
    if (sandboxStepIdx >= sim.trace.length) sandboxStepIdx = sim.trace.length - 1;
    const inspected = sandboxStepIdx >= 0 && sim.trace[sandboxStepIdx] ? sim.trace[sandboxStepIdx] : null;
    const liveOut0 = inspected ? inspected.out0 : (pLen > 0 ? sim.finalOut0 : sim.bad0);
    const liveRegs = inspected ? inspected.regs : sim.finalRegs;
    const diffMask = (liveOut0 ^ sim.good0) & sim.mask;
    const badDiffMask = (sim.bad0 ^ sim.good0) & sim.mask;
    const stuck1 = (liveOut0 & ~sim.good0) & sim.mask;
    const stuck0 = (~liveOut0 & sim.good0) & sim.mask;

    const diffBits = [];
    for (let b = sim.bits - 1; b >= 0; b--) {
      if ((diffMask >>> b) & 1) diffBits.push(b);
    }

    // 1. Diagnostic Verdict ("Why It Fails" / Verification Readout)
    const missingIg = ex.mt_w_region_missing_insn ? ex.mt_w_region_missing_insn(rid) : 0;
    const reasons = [];
    let verdictTone = 'is-warn';
    let verdictTitle = 'Ready to Test';

    if (pLen === 0) {
      if (lastRunTone === 'is-ok') {
        verdictTone = 'is-ok';
        verdictTitle = '✓ Previous Variant Passed — Ready for New Variant';
      } else {
        verdictTone = 'is-warn';
        verdictTitle = 'No Instructions Yet — Why Output Fails';
      }
      reasons.push(`Row 0 starts broken: BAD = ${fmtStageVal(sim.bad0, sim.bits)} vs target GOOD = ${fmtStageVal(sim.good0, sim.bits)} (${diffBits.length} bit${diffBits.length === 1 ? '' : 's'} wrong).`);
      if (badDiffMask !== 0) {
        reasons.push(`XOR difference mask is ${fmtStageVal(badDiffMask, sim.bits)} (bits: ${diffBits.slice(0, 8).map((b) => 'b' + b).join(', ')}${diffBits.length > 8 ? '…' : ''}).`);
      }
      if (missingIg > 0) {
        const mnem = readStr(ex, ex.mt_w_insn_group_mnem(missingIg));
        reasons.push(`Recommended op "${mnem}" is locked — click Lesson to unlock it at 0 B.`);
      } else {
        reasons.push('Add an RV32I op on the left, then click Step or Run & Verify.');
      }
    } else if (sim.loopCapHit) {
      verdictTone = 'is-err';
      verdictTitle = 'Failed: Infinite / Unbounded Loop (64-step sandbox cap)';
      reasons.push('Your branch kept jumping backward without terminating. Decrement a2 (addi a2, a2, -1) and branch with bne a2, x0, offset.');
    } else if (diffBits.length > 0) {
      verdictTone = 'is-err';
      verdictTitle = inspected
        ? `Step ${inspected.step}/${sim.trace.length} · ${diffBits.length} Bit${diffBits.length === 1 ? '' : 's'} Still Wrong`
        : `Failed: Row 0 Output Off by ${diffBits.length} Bit${diffBits.length === 1 ? '' : 's'}`;
      if (liveOut0 === sim.bad0 && !inspected) {
        if (rid === 4 || rid === 5) {
          const hasLw = sim.trace.some((s) => s.op === 12 || s.op === 20);
          const hasSw = sim.trace.some((s) => s.op === 13);
          if (!hasLw) {
            reasons.push('Missing lw: t0 starts at 0 because the cell lives in RAM at a0 (0x80000000). Add lw t0, 0(a0) first!');
          } else if (!hasSw) {
            reasons.push('Missing sw: t0 changed, but RAM[0x80000000] was not written back yet. Add sw t0, 0(a0) at the end!');
          } else {
            reasons.push(`RAM[a0] stayed equal to BAD (${fmtStageVal(sim.bad0, sim.bits)}) — check your xori/andi/ori mask on t0.`);
          }
        } else {
          reasons.push(`Output stayed equal to BAD (${fmtStageVal(sim.bad0, sim.bits)}) — your instructions didn't change ${sim.isLoopRegion ? 'mem[a0] (remember sw t0, 0(a0))' : 'a0'}.`);
        }
      }
      if (sim.fault === 3) {
        reasons.push(`Shifted-bit fault: BAD (${fmtStageVal(sim.bad0, sim.bits)}) is shifted left relative to GOOD (${fmtStageVal(sim.good0, sim.bits)}) — slide the bits right with srli ${rid === 3 ? 'a0, a0' : 't0, t0'}, <shift>.`);
      } else {
        if (stuck1 !== 0) {
          if (rid === 7 && sim.rows > 1) {
            let allStuck1 = 0;
            for (let r = 0; r < sim.rows; r++) {
              const rb = (ex.mt_w_bad(r) >>> 0) & sim.mask;
              const rg = (ex.mt_w_good(r) >>> 0) & sim.mask;
              allStuck1 |= (rb & (~rg)) & sim.mask;
            }
            const keepAll = (~allStuck1) & sim.mask;
            reasons.push(`Across all ${sim.rows} rows, stuck-at-1 bits are ${fmtStageVal(allStuck1, sim.bits)} — clear them all at once with: andi t0, t0, ${fmtStageVal(keepAll, sim.bits)} (${keepAll}).`);
          } else {
            reasons.push(`Bits stuck at 1 (must be 0): mask ${fmtStageVal(stuck1, sim.bits)} — clear them with andi / and or flip with xori.`);
          }
        }
        if (stuck0 !== 0) {
          reasons.push(`Bits stuck at 0 (must be 1): mask ${fmtStageVal(stuck0, sim.bits)} — set them with ori / or or flip with xori.`);
        }
      }
      reasons.push(`Exact differing bit positions: ${diffBits.slice(0, 8).map((b) => 'b' + b).join(', ')}${diffBits.length > 8 ? '…' : ''} (XOR ${fmtStageVal(diffMask, sim.bits)}).`);
      if (pLen > budgetSize) {
        reasons.push(`Also over size budget: ${pLen}/${budgetSize} instructions (par ${parSize}).`);
      }
    } else if (pLen > budgetSize) {
      verdictTone = 'is-warn';
      verdictTitle = `Bits Match, But Over Size Budget (${pLen}/${budgetSize})`;
      reasons.push(`Row 0 bits match GOOD (${fmtStageVal(sim.good0, sim.bits)}), but your program uses ${pLen} ops (budget ${budgetSize}, par ${parSize}).`);
      reasons.push('Remove redundant ops, combine masks, or use a loop to fit inside the budget.');
    } else {
      verdictTone = 'is-ok';
      verdictTitle = isRepaired
        ? '✓ Stage Already Repaired (All Variants Passed)'
        : (inspected ? `✓ Row 0 Matches at Step ${inspected.step}!` : '✓ Row 0 Matches Target — Click Run & Verify');
      reasons.push(isRepaired
        ? `Hardware is clean (BAD = GOOD = ${fmtStageVal(sim.good0, sim.bits)}). Click Next ▶ to continue to the next stage.`
        : `OUT = ${fmtStageVal(liveOut0, sim.bits)} matches GOOD (${pLen}/${budgetSize} ops, par ${parSize}).`);
      if (sim.rows > 1) {
        reasons.push(`Click Run & Verify to validate all ${sim.rows} rows in the real WASM RV32I core.`);
      }
    }

    hwAlertsData.verdict = null;
    renderHwAlerts();

    // 1b. Live Animated MCU -> Register -> Hardware Circuit Prototype (Stage 2: FAULT_CLR 4-bit PMIC)
    if (rid === 1) {
      hwSandboxEl.appendChild(buildFaultClrCircuitSection({ sim, inspected, liveOut0, pLen, diffBits, isRepaired }));
    }

    // 2-4. Standardised WASM Execution Environment Canvas (MTMC-16 Active Register LED Panel)
    const snap = pendingAdvance && pendingAdvance.fromRid === rid ? pendingAdvance : null;
    const activeSim = snap ? snap.snapSim : sim;
    const progLines = snap ? snap.snapProg : [];
    if (!snap) {
      for (let i = 0; i < pLen; i++) progLines.push(readStr(ex, ex.mt_w_prog_fmt(i)));
    }
    const usesMem = rid >= 4 && rid < MT_REPAIR_REGIONS;
    const initRegs = usesMem
      ? [[10, 0], [5, 0]]
      : [[10, activeSim.bad0 >>> 0]];
    if (usesMem && rid >= 6 && activeSim.rows > 1) {
      initRegs.push([12, activeSim.rows >>> 0]);
    }
    const rowMask = activeSim.bits >= 32 ? 0xFFFFFFFF : ((1 << activeSim.bits) - 1);
    const visRows = usesMem ? Math.min(activeSim.rows, 4) : 0;
    const initMem = usesMem ? [] : null;
    const initMemGood = usesMem ? [] : null;
    for (let r = 0; r < visRows; r++) {
      const rb = r === 0 ? (activeSim.bad0 >>> 0) : (((ex.mt_w_orig_bad ? ex.mt_w_orig_bad(r) : ex.mt_w_bad(r)) >>> 0) & rowMask);
      const rg = r === 0 ? (activeSim.good0 >>> 0) : ((ex.mt_w_good(r) >>> 0) & rowMask);
      initMem.push([r, rb]);
      initMemGood.push([r, rg]);
    }
    hwSandboxEl.appendChild(hwAsmHost);
    hwAsm.sync({
      unitBits: activeSim.bits,
      targetReg: (rid === 4 || rid === 5) ? 5 : 10,
      targetIsMem: usesMem,
      badVal: activeSim.bad0 >>> 0,
      goodVal: activeSim.good0 >>> 0,
      initRegs,
      initMem,
      initMemGood,
      source: progLines.map((ln) => ln.replace(/^(\s*(?:beq|bne|blt|bge|jal)\b.*?,\s*)(-?\d+)(\s*)$/i, (_, pre, off, post) => `${pre}${Number(off) * 4}${post}`)).join('\n'),
      runSteps: progLines.length > 0 ? 64 : 0,
      selectedTrace: inspected ? sandboxStepIdx : -1,
    });

    // Live error / mismatch / ready verdict directly below asm-env-canvas
    if (!snap && (verdictTitle || reasons.length > 0)) {
      const vBox = h('div', 'hw-sb-verdict ' + verdictTone);
      vBox.style.marginTop = '8px';
      vBox.appendChild(h('div', 'hw-sb-verdict-title', verdictTitle));
      if (reasons.length > 0) {
        const vList = h('ul', 'hw-sb-verdict-list');
        for (const rTxt of reasons) vList.appendChild(h('li', '', rTxt));
        vBox.appendChild(vList);
      }
      hwSandboxEl.appendChild(vBox);
    }
  }

  function stepSandbox() {
    pendingAdvance = null;
    stopPcSweep();
    const rid = ex.mt_w_active_region();
    const sim = simulateRegionTrace(rid);
    if (sim.trace.length === 0) {
      sandboxStepIdx = -1;
      renderHwSandbox();
      return;
    }
    if (sandboxStepIdx < 0 || sandboxStepIdx >= sim.trace.length - 1) {
      sandboxStepIdx = 0;
    } else {
      sandboxStepIdx++;
    }
    activePcLine = sim.trace[sandboxStepIdx].pc;
    applyPcHighlightDom();
    renderHwSandbox();
  }

  function resetSandboxTrace() {
    pendingAdvance = null;
    stopPcSweep();
    sandboxStepIdx = -1;
    activePcLine = 0;
    applyPcHighlightDom();
    renderHwSandbox();
  }

  function setHwAlertsOpen(open) {
    hwAlertsOpen = !!open;
    if (hwAlertsPop) hwAlertsPop.hidden = !hwAlertsOpen;
    if (hwAlertsBtn) hwAlertsBtn.setAttribute('aria-expanded', hwAlertsOpen ? 'true' : 'false');
  }

  function renderHwAlerts() {
    const rid = ex.mt_w_active_region();
    if (rid !== lastAlertRid) {
      lastAlertRid = rid;
      setHwAlertsOpen(false);
    }

    const { missing, runNotice, verdict } = hwAlertsData;
    let warnCount = 0;
    let hasErr = false;
    let hasOk = false;
    const tipParts = [];

    if (missing) {
      warnCount++;
      tipParts.push(`Needs ${missing.mnem} (Ch ${missing.ch})`);
    }
    if (runNotice && runNotice.msg) {
      if (runNotice.tone === 'is-ok') hasOk = true;
      else {
        warnCount++;
        if (runNotice.tone === 'is-err') hasErr = true;
      }
      tipParts.push(runNotice.msg);
    }
    if (verdict) {
      if (verdict.tone === 'is-ok') hasOk = true;
      else {
        warnCount++;
        if (verdict.tone === 'is-err') hasErr = true;
      }
      tipParts.push(verdict.title);
    }

    if (hwAlertsBtn) {
      hwAlertsBtn.classList.toggle('is-err', hasErr);
      hwAlertsBtn.classList.toggle('is-warn', !hasErr && warnCount > 0);
      hwAlertsBtn.classList.toggle('is-ok', !hasErr && warnCount === 0 && hasOk);
      hwAlertsBtn.title = tipParts.length
        ? `${tipParts[0]} (click to view all notices)`
        : 'Stage warnings & notices';
    }
    if (hwAlertsLbl) {
      if (hasErr) hwAlertsLbl.textContent = 'Alerts';
      else if (warnCount > 0) hwAlertsLbl.textContent = 'Notices';
      else if (hasOk) hwAlertsLbl.textContent = 'Ready';
      else hwAlertsLbl.textContent = 'Notices';
    }
    if (hwAlertsBadge) {
      hwAlertsBadge.hidden = warnCount === 0;
      hwAlertsBadge.textContent = String(warnCount);
    }

    if (!hwAlertsList) return;
    hwAlertsList.replaceChildren();

    if (missing) {
      const card = h('div', 'mt-missing-insn rf-hw-alert-card');
      card.append(h('span', '', `Needs ${missing.mnem}: take the lesson & quiz (Ch ${missing.ch}) to unlock`));
      const acts = h('span', 'mt-missing-insn-acts');
      const takeBtn = h('button', 'rf-btn rf-primary rf-pill', '📖 Take lesson');
      takeBtn.type = 'button';
      takeBtn.addEventListener('click', () => {
        setHwAlertsOpen(false);
        courseModal.openChapter(missing.ch, missing.puz, missing.mnem.toLowerCase());
      });
      const tryBtn = h('button', 'rf-sbtn', 'Skip & Unlock');
      tryBtn.type = 'button';
      tryBtn.addEventListener('click', () => {
        dismissedMissingInsn.add(`r${missing.rid}_g${missing.missingIg}`);
        if (typeof ex.mt_w_complete_lesson === 'function') ex.mt_w_complete_lesson(missing.missingIg);
        if (typeof ex.mt_w_pass_quiz === 'function') ex.mt_w_pass_quiz(missing.missingIg);
        saveMt();
        lastRunTone = 'is-ok';
        lastRunMsg = `✓ Unlocked ${missing.mnem} — ready to solve this region!`;
        emit('missing_insn_try_anyway', { rid: missing.rid, insnGroup: missing.missingIg, mnem: missing.mnem, unlocked: true });
        render();
      });
      acts.append(takeBtn, tryBtn);
      card.append(acts);
      hwAlertsList.appendChild(card);
    }

    if (runNotice && runNotice.msg) {
      if (runNotice.isLoopHint) {
        const lh = h('div', 'mt-loop-hint rf-hw-alert-card');
        lh.append(h('span', '', runNotice.msg));
        const acts = h('span', 'mt-missing-insn-acts');
        const loopBtn = h('button', 'rf-btn rf-primary rf-pill', '📖 Ch 2: Loops');
        loopBtn.type = 'button';
        loopBtn.addEventListener('click', () => {
          setHwAlertsOpen(false);
          courseModal.openChapter(2, 16);
        });
        const disBtn = h('button', 'rf-sbtn', 'Dismiss');
        disBtn.type = 'button';
        disBtn.addEventListener('click', () => { lastLoopHint = false; lastRunMsg = ''; render(); });
        acts.append(loopBtn, disBtn);
        lh.append(acts);
        hwAlertsList.appendChild(lh);
      } else {
        const msgBox = h('div', 'mt-run-msg rf-hw-alert-card ' + runNotice.tone);
        msgBox.append(h('span', '', runNotice.msg));
        const disBtn = h('button', 'rf-sbtn', 'Dismiss');
        disBtn.type = 'button';
        disBtn.addEventListener('click', () => { lastRunMsg = ''; render(); });
        msgBox.append(disBtn);
        hwAlertsList.appendChild(msgBox);
      }
    }

    if (verdict) {
      const vBox = h('div', 'hw-sb-verdict ' + verdict.tone);
      vBox.appendChild(h('div', 'hw-sb-verdict-title', verdict.title));
      const vList = h('ul', 'hw-sb-verdict-list');
      for (const rTxt of verdict.reasons) vList.appendChild(h('li', '', rTxt));
      vBox.appendChild(vList);
      hwAlertsList.appendChild(vBox);
    }

    if (hwAlertsList.childElementCount === 0) {
      hwAlertsList.appendChild(h('div', 'rf-hw-alerts-empty', 'No warnings or notices for this stage.'));
    }
  }

  if (hwAlertsBtn) {
    hwAlertsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setHwAlertsOpen(!hwAlertsOpen);
    });
  }
  if (hwAlertsClose) {
    hwAlertsClose.addEventListener('click', () => setHwAlertsOpen(false));
  }
  document.addEventListener('pointerdown', (e) => {
    if (!hwAlertsOpen || !hwAlertsPop) return;
    if (hwAlertsPop.contains(e.target) || (hwAlertsBtn && hwAlertsBtn.contains(e.target))) return;
    setHwAlertsOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && hwAlertsOpen) {
      e.stopPropagation();
      setHwAlertsOpen(false);
    }
  }, true);

  function render() {
    renderToleranceBar();
    renderHwProgressionStrip();
    renderHardwareBoardSvg();
    renderHwModalHeader();
    renderNextGoalStrip();
    renderCourseSuggestion();
    renderUnlockTree();
    renderTree();
    renderAddressDecode(currentAddr);
    renderRegion();
    renderHwSandbox();
    renderHwAlerts();
  }

  if (addrInputEl) {
    addrInputEl.addEventListener('change', () => {
      const parsed = parseInt(addrInputEl.value.trim(), 16);
      if (!Number.isNaN(parsed)) renderAddressDecode(parsed >>> 0);
    });
  }
  if (decodeAnimBtn) decodeAnimBtn.addEventListener('click', runDecodeAnimation);

  loadSave();

  try {
    const m = location.hash.match(/node=(\d+)/);
    if (m) {
      const rid = Math.max(0, Math.min(ex.mt_w_region_count() - 1, Number(m[1])));
      ex.mt_w_select_region(rid);
      clearProgState();
      if (win) win.hidden = false;
    }
  } catch {}

  // Mount persistent Local LLM Tutor chat panel inside #rf-hw-modal (never wiped by sandbox redraws)
  function mountHwTutorPanel() {
    if (!hwTutorBoxEl) return;
    hwTutorBoxEl.replaceChildren();

    const kick = h('div', 'hw-sb-kicker');
    const titleSpan = h('span', '', '🤖 Local LLM Tutor');
    const rightActs = h('span', 'hw-tutor-actions');
    const cfgBadge = h('span', 'mono', '');
    const cfgToggle = h('button', 'rf-sbtn', '⚙ Setup');
    cfgToggle.type = 'button';
    const clrLogBtn = h('button', 'rf-sbtn', 'Clear');
    clrLogBtn.type = 'button';
    rightActs.append(cfgBadge, cfgToggle, clrLogBtn);
    kick.append(titleSpan, rightActs);
    hwTutorBoxEl.appendChild(kick);

    const cfgWrap = h('div', 'hw-tutor-cfg');
    cfgWrap.hidden = true;
    const presetRow = h('div', 'hw-tutor-presets');
    const urlInp = h('input', 'rf-script-name mono');
    urlInp.type = 'url';
    urlInp.setAttribute('aria-label', 'Local LLM endpoint URL');
    const modelInp = h('input', 'rf-script-name mono');
    modelInp.type = 'text';
    modelInp.setAttribute('aria-label', 'Local LLM model name');
    const testBtn = h('button', 'rf-sbtn is-save', 'Test');
    testBtn.type = 'button';
    const statusLine = h('div', 'hw-tutor-status mono', '');

    const syncCfgUi = () => {
      if (!aiBridge) {
        cfgBadge.textContent = 'offline';
        return;
      }
      const c = aiBridge.getCfg();
      urlInp.value = c.url || '';
      modelInp.value = c.model || 'local';
      let hostLbl = 'local';
      if (c.url.includes('11434')) hostLbl = 'Ollama';
      else if (c.url.includes('8080')) hostLbl = 'llama.cpp';
      else if (c.url.includes('1234')) hostLbl = 'LM Studio';
      cfgBadge.textContent = `${hostLbl} · ${c.model || 'local'}`;
    };

    for (const p of TUTOR_PRESETS) {
      const pb = h('button', 'rf-sbtn', p.label);
      pb.type = 'button';
      pb.addEventListener('click', () => {
        if (!aiBridge) return;
        aiBridge.setCfg({ url: p.url, model: p.model });
        syncCfgUi();
        statusLine.className = 'hw-tutor-status mono';
        statusLine.textContent = `Switched to ${p.label} (${p.url})`;
      });
      presetRow.appendChild(pb);
    }

    const urlRow = h('div', 'hw-tutor-cfg-row');
    urlRow.append(h('span', 'mono', 'URL'), urlInp);
    const mdlRow = h('div', 'hw-tutor-cfg-row');
    mdlRow.append(h('span', 'mono', 'Model'), modelInp, testBtn);
    cfgWrap.append(presetRow, urlRow, mdlRow, statusLine);
    hwTutorBoxEl.appendChild(cfgWrap);

    urlInp.addEventListener('change', () => {
      if (aiBridge) { aiBridge.setCfg({ url: urlInp.value.trim() }); syncCfgUi(); }
    });
    modelInp.addEventListener('change', () => {
      if (aiBridge) { aiBridge.setCfg({ model: modelInp.value.trim() }); syncCfgUi(); }
    });
    testBtn.addEventListener('click', async () => {
      if (!aiBridge) return;
      aiBridge.setCfg({ url: urlInp.value.trim(), model: modelInp.value.trim() });
      syncCfgUi();
      statusLine.className = 'hw-tutor-status mono';
      statusLine.textContent = 'Testing local model…';
      const r = await aiBridge.testConnection();
      if (r.detectedModel) {
        aiBridge.setCfg({ model: r.detectedModel });
        syncCfgUi();
      }
      statusLine.className = 'hw-tutor-status mono ' + (r.ok ? 'is-ok' : 'is-err');
      statusLine.textContent = r.text;
    });
    cfgToggle.addEventListener('click', () => {
      cfgWrap.hidden = !cfgWrap.hidden;
    });

    const quickRow = h('div', 'hw-tutor-quick');
    const logEl = h('div', 'hw-tutor-log');
    const appendMsg = (role, text, isErr = false) => {
      const box = h('div', 'hw-tutor-msg' + (role === 'user' ? ' is-user' : isErr ? ' is-err' : ' is-bot'));
      box.append(
        h('span', 'hw-tutor-who', role === 'user' ? 'You' : (isErr ? 'Connection Error' : 'Local Tutor')),
        document.createTextNode(text)
      );
      logEl.appendChild(box);
      logEl.scrollTop = logEl.scrollHeight;
      return box;
    };

    let tutorHistory = [];
    let tutorHistoryRid = -1;
    const resetWelcome = () => {
      tutorHistory = [];
      tutorHistoryRid = ex.mt_w_active_region();
      logEl.replaceChildren();
      appendMsg('bot', 'Ask your local LLM about the current bit/nibble/byte stage, why your output fails, or how an RV32I instruction works. Click ⚙ Setup to switch between llama.cpp, Ollama, or LM Studio.');
    };
    resetWelcome();
    clrLogBtn.addEventListener('click', resetWelcome);

    const form = h('div', 'hw-tutor-form');
    const qInput = h('input', 'rf-script-name hw-tutor-in');
    qInput.type = 'text';
    qInput.placeholder = 'Ask your local LLM about this stage…';
    qInput.setAttribute('aria-label', 'Ask local LLM tutor');
    const sendBtn = h('button', 'rf-btn rf-primary', 'Ask');
    sendBtn.type = 'button';

    let busy = false;
    const sendQuestion = async (qText) => {
      const q = String(qText || '').trim();
      if (!q || busy) return;
      if (!aiBridge) {
        appendMsg('bot', 'Local AI bridge is unavailable on this page.', true);
        return;
      }
      busy = true;
      sendBtn.disabled = true;
      qInput.value = '';
      appendMsg('user', q);
      const thinking = appendMsg('bot', 'Thinking…');
      try {
        const curRid = ex.mt_w_active_region();
        if (curRid !== tutorHistoryRid) {
          tutorHistory = [];
          tutorHistoryRid = curRid;
        }
        const reply = await aiBridge.ask({ mode: 'student', userQuestion: q, history: tutorHistory.slice(-6) });
        tutorHistory.push({ role: 'user', content: q }, { role: 'assistant', content: reply });
        if (tutorHistory.length > 10) tutorHistory = tutorHistory.slice(-10);
        thinking.remove();
        appendMsg('bot', reply);
      } catch (err) {
        thinking.remove();
        cfgWrap.hidden = false;
        appendMsg('bot', err?.message || String(err), true);
      } finally {
        busy = false;
        sendBtn.disabled = false;
        qInput.focus();
      }
    };

    for (const [lbl, prompt] of [
      ['Why does this fail?', 'Look at my current BAD vs GOOD bits and current program. Why does my output fail or what should I try next?'],
      ['Explain this op', 'Explain how the recommended RV32I instruction for this stage works on these bits.'],
      ['Give a hint', 'Give me one short hint for the mask or value to enter without spoiling the full solution.'],
    ]) {
      const qb = h('button', 'rf-sbtn', lbl);
      qb.type = 'button';
      qb.addEventListener('click', () => sendQuestion(prompt));
      quickRow.appendChild(qb);
    }

    qInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendQuestion(qInput.value);
      }
    });
    sendBtn.addEventListener('click', () => sendQuestion(qInput.value));
    form.append(qInput, sendBtn);

    hwTutorBoxEl.append(quickRow, logEl, form);
    syncCfgUi();

    if (hwTutorBtn) {
      hwTutorBtn.addEventListener('click', () => {
        if (hwCleanView) {
          hwCleanTutorOpen = !hwCleanTutorOpen;
          syncHwViewMode();
          if (!hwCleanTutorOpen) return;
        }
        hwTutorBoxEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        qInput.focus();
      });
    }
  }

  mountHwTutorPanel();
  render();

  if (telemetry) {
    emit('region_select', { rid: ex.mt_w_active_region(), initial: true });
    telemetry.registerStateProvider('memtree', () => {
      const rid = ex.mt_w_active_region();
      const rows = ex.mt_w_cur_rows();
      const bits = ex.mt_w_cur_bits();
      const sim = simulateRegionTrace(rid);
      const sampleRows = [];
      for (let r = 0; r < Math.min(rows, 4); r++) {
        const bad = ex.mt_w_bad(r) >>> 0;
        const good = ex.mt_w_good(r) >>> 0;
        sampleRows.push({
          row: r,
          bad: bits <= 8 ? binStr(bad, bits) : hex32(bad, Math.ceil(bits / 4)),
          good: bits <= 8 ? binStr(good, bits) : hex32(good, Math.ceil(bits / 4)),
          brokenBits: ex.mt_w_broken_word(r),
        });
      }
      const program = [];
      const pLen = ex.mt_w_prog_len();
      for (let i = 0; i < pLen; i++) program.push(readStr(ex, ex.mt_w_prog_fmt(i)));
      return {
        activeRegion: rid,
        title: readStr(ex, ex.mt_w_reg_title(rid)),
        bits,
        shape: SHAPE_NAMES[ex.mt_w_reg_shape(rid)] || '',
        fault: FAULT_NAMES[ex.mt_w_reg_fault(rid)] || '',
        recommendedOp: stageFocusOp(rid),
        exampleOp: stageExampleOp(rid),
        hint: readStr(ex, ex.mt_w_reg_hint(rid)),
        repairedCount: countRepaired10(),
        starCount: countStars10(),
        repairedMask: ex.mt_w_repaired_mask() >>> 0,
        starMask: ex.mt_w_star_mask ? (ex.mt_w_star_mask() >>> 0) : 0,
        poweredMask: (ex.mt_w_powered_mask ? ex.mt_w_powered_mask() : 1) >>> 0,
        isPowered: !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1,
        tolerance: ex.mt_w_tolerance_get ? (ex.mt_w_tolerance_get() >>> 0) : 150,
        diffMultX100: ex.mt_w_diff_mult ? (ex.mt_w_diff_mult() >>> 0) : 150,
        bytes: ex.mt_w_recovered_bytes() >>> 0,
        budgetSize: ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(rid) : ex.mt_w_reg_budget(rid),
        parSize: ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(rid) : ex.mt_w_reg_par(rid),
        parSteps: ex.mt_w_reg_par_steps ? ex.mt_w_reg_par_steps(rid) : 1,
        lastUsedSteps: ex.mt_w_last_used(),
        overStreak: ex.mt_w_over_streak(rid),
        cpuBooted: ex.mt_w_cpu_booted() === 1,
        sandboxOut0: bits <= 8 ? binStr(sim.finalOut0, bits) : hex32(sim.finalOut0, Math.ceil(bits / 4)),
        sandboxDiffMask: bits <= 8 ? binStr((sim.finalOut0 ^ sim.good0) & sim.mask, bits) : hex32((sim.finalOut0 ^ sim.good0) & sim.mask, Math.ceil(bits / 4)),
        usesMem: rid >= 4 && rid < MT_REPAIR_REGIONS,
        bad0Val: sim.bad0 >>> 0,
        good0Val: sim.good0 >>> 0,
        out0Val: sim.finalOut0 >>> 0,
        badGoodXorVal: ((sim.bad0 ^ sim.good0) & sim.mask) >>> 0,
        outGoodXorVal: ((sim.finalOut0 ^ sim.good0) & sim.mask) >>> 0,
        matchesGood: (((sim.finalOut0 ^ sim.good0) & sim.mask) >>> 0) === 0,
        traceSummary: (sim.trace || []).slice(0, 8).map((t) => ({
          step: t.step,
          text: t.text || '',
          out0: t.out0 >>> 0,
        })),
        sampleRows,
        program,
        lastRunMsg,
      };
    });
    telemetry.registerStateProvider('unlocks', () => {
      const list = [];
      const n = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
      for (let u = 0; u < n; u++) {
        list.push({
          id: u,
          name: readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(u) : ex.mt_w_unlock_name(u)),
          lvl: ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u),
          max: ex.mt_w_upgrade_max ? ex.mt_w_upgrade_max(u) : ex.mt_w_unlock_max(u),
          cost: ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(u) : ex.mt_w_unlock_cost(u),
          canBuy: (ex.mt_w_can_buy_upgrade ? ex.mt_w_can_buy_upgrade(u) : ex.mt_w_can_buy_unlock(u)) === 1,
        });
      }
      return list;
    });
    telemetry.registerStateProvider('course', () => courseModal.getState());
  }

  return {
    render,
    reloadFromStorage() {
      loadSave();
      pendingAdvance = null;
      sandboxStepIdx = -1;
      render();
    },
    runCurrentProgram,
    stepSandbox,
    resetSandboxTrace,
    getActiveRegion: () => ex.mt_w_active_region(),
    advanceNext() {
      if (pendingAdvance) {
        const adv = pendingAdvance;
        pendingAdvance = null;
        clearProgState();
        if (adv.kind === 'stage' && adv.toRid !== adv.fromRid) {
          ex.mt_w_select_region(adv.toRid);
          if (onCoachRegion) onCoachRegion(adv.toRid);
          emit('region_select', { rid: adv.toRid });
        }
        zoomedRow = -1;
        lastLoopHint = false;
        lastRunMsg = '';
        saveState();
        render();
        return;
      }
      const cur = ex.mt_w_active_region();
      if (cur < HW_STAGES.length - 1) {
        ex.mt_w_select_region(cur + 1);
        clearProgState();
        if (onCoachRegion) onCoachRegion(cur + 1);
        zoomedRow = -1;
        lastLoopHint = false;
        emit('region_select', { rid: cur + 1 });
        saveState();
        render();
      }
    },
    clearCurrentProgram() {
      clearProgState();
      lastLoopHint = false;
      emit('region_prog_clear', { rid: ex.mt_w_active_region() });
      render();
    },
    setTolerance,
    openCourseChapter: (ch, puz, focusOp) => {
      const rid = ex.mt_w_active_region ? ex.mt_w_active_region() : -1;
      const inferred = focusOp != null
        ? focusOp
        : (rid >= 0 && ex.mt_w_reg_chapter && ex.mt_w_reg_chapter(rid) === ch ? stageFocusOp(rid) : '');
      return courseModal.openChapter(ch, puz, inferred);
    },
    selectNode(rid) {
      ex.mt_w_select_region(rid);
      clearProgState();
      if (onCoachRegion) onCoachRegion(rid);
      zoomedRow = -1;
      lastLoopHint = false;
      emit('region_select', { rid });
      saveState();
      render();
    },
    syncExternalBytes(saveNow = false) {
      if (saveNow) saveState();
      renderHwProgressionStrip();
      renderHardwareBoardSvg();
      renderNextGoalStrip();
      renderUnlockTree();
    },
    getRecoveredBytes: () => ex.mt_w_recovered_bytes() >>> 0,
  };
}
