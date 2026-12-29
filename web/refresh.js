// BURNOUT: Refresh — EMP Memory Tree Repair & RV32I/ARM64 Control-Loop Bench (Issues #30, #36, #45, #48, #60, #69).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { loadCore } from './core.js?v=20261215.38';
import { drawRobot } from './world.js?v=20261215.38';
import { createLockin, LATCH_DETAIL } from './lockin.js?v=20261215.38';
import { createRefreshMusic } from './music.js?v=20261215.38';
import { createRefreshLibraryUI } from './refresh_lib_ui.js?v=20261228.326';
import { createRefreshWorkspace } from './refresh_workspace.js?v=20261229.335';
import { createMemTreeController } from './refresh_memtree.js?v=20261229.344';
import { createAdvLabController } from './refresh_adv_lab.js?v=20261229.344';
import { queueCloudSave, getCloudUser, listCodeHistory, saveCodeSnapshot, updateCodeSnapshot, deleteCodeSnapshot } from './cloud_auth.js?v=20261229.345';
import { makeOpIcon } from './op_icons.js?v=20261217.104';
import { mountAsmCanvas } from './lib/asm_env.js?v=20261229.343';
import { createRegisterMastery, renderRegisterMasteryPanel, REG_MASTERY_KEY } from './reg_mastery.js?v=20261216.50';
import { createTelemetryRuntime, createAiBridge, mountAiPanel } from './telemetry.js?v=20261227.311';
import { initCoachUI } from './coach_tutor.js?v=20261216.50';
import {
  initPersistentStorage, isStoragePersisted, saveKey, loadKey, removeKeys, resetAllBurnoutProgress,
  getProfile, setProfile, downloadBackupJson, restoreBackupJsonText,
} from './storage.js?v=20261229.345';
import {
  consumePendingBytes, syncAuthoritativeBytes, consumePendingCalm, syncDroneStress,
  recordMastery,
  reportCloudGameResult,
  reportAsmPuzzleSolved,
} from './hub_economy.js?v=20261225.298';

const REPO_ISSUES_NEW = 'https://github.com/wilyarti/burnout/issues/new';

const STORAGE_KEY = 'burnout_refresh_v2';
const OPS = [
  'li', 'addi', 'add', 'sub', 'lw', 'sw', 'beq', 'bne', 'blt', 'bge', 'jal', 'j',
  'andi', 'slli', 'srli', 'or', 'xor', 'jalr',
  'str+', 'stp', 'st1.4s', 'st1m.4s', 'ctz',
];
const ARM64_OPS = [
  'mov', 'adds', 'add', 'sub', 'ldr', 'str', 'cbz', 'cbnz', 'b.lt', 'b.ge', 'bl', 'b',
  'and', 'lsl', 'lsr', 'orr', 'eor', 'ret',
  'str+,dir', 'stp 2×', 'st1 {v0.4s}', 'st1m {v0.4s}', 'ctz',
];
const ARM64_REG_NAME = {
  0: 'xzr', 5: 'x0', 6: 'x1', 7: 'x2', 28: 'x3', 3: 'x28', 2: 'sp', 10: 'x4', 1: 'x30',
};
const DIRS = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
const DIR_ARROWS = ['↑', '→', '↓', '←'];
const MMIO_SLOTS = {
  0: 'MOVE', 4: 'REPAIR', 8: 'SENSE', 12: 'TICKS',
  16: 'POSX', 20: 'ROWMASK', 24: 'CELL', 28: 'VAL',
  32: 'GPIO', 36: 'SPI', 40: 'UART', 44: 'BANK',
  48: 'MOVED', 52: 'SCAN', 56: 'STRESS',
  60: 'RECON', 64: 'WALLS',
};
const OP_HINTS = [
  'Load number / dir', 'Add / count', 'Add regs', 'Subtract regs',
  'Read sensor', 'Send command', 'Branch if =', 'Branch if ≠',
  'Branch if <', 'Branch if ≥', 'Call helper', 'Jump / loop',
  'Bitmask AND', 'Shift left', 'Shift right', 'Bitwise OR',
  'Bitwise XOR', 'Return', 'Repair + step', '2× repair', '4× SIMD sweep',
  '4× Masked NEON', 'Count trailing 0s',
];
const REG_ROLES = {
  5: 'dir / temp 1',
  6: 'dir / sensor',
  7: 'loop counter',
  28: 'scratch',
  10: 'arg / result',
  0: 'always 0',
  3: 'drone I/O',
  2: 'stack RAM',
  1: 'return addr',
};
const DATA_REG_IDS = [5, 6, 7, 28, 10];
const SRC_REG_IDS = [5, 6, 7, 28, 10, 0];
const WRITE_SLOTS = [
  { imm: 4,  name: 'REPAIR', hint: 'Pulse the repair beam on the cell under the drone' },
  { imm: 0,  name: 'MOVE',   hint: 'Step 1 cell in the direction held by a register' },
  { imm: 44, name: 'BANK',   hint: 'Switch active DRAM bank index' },
  { imm: 36, name: 'SPI',    hint: 'Write command byte to SPI sensor bus' },
  { imm: 40, name: 'UART',   hint: 'Send telemetry byte over UART' },
];
const READ_SLOTS = [
  { imm: 8,  name: 'SENSE',   hint: '1 = intact, 0 = dark, -1 = Short fault' },
  { imm: 24, name: 'CELL',    hint: 'Fault type ID under drone (0 Soft .. 6 Short)' },
  { imm: 20, name: 'ROWMASK', hint: 'Bitmask of intact cells in current row' },
  { imm: 28, name: 'VAL',     hint: 'Data value stored in current cell' },
  { imm: 12, name: 'TICKS',   hint: 'Remaining charge ticks on current cell' },
  { imm: 16, name: 'POSX',    hint: 'Drone column index (0 .. width-1)' },
  { imm: 44, name: 'BANK',    hint: 'Active DRAM bank index' },
  { imm: 48, name: 'MOVED',   hint: 'Gyro flag: 1 if drone moved last tick' },
  { imm: 52, name: 'SCAN',    hint: 'Lidar fault preview of next cell ahead' },
  { imm: 56, name: 'STRESS',  hint: 'Thermal stress reading from Cooler sensor' },
  { imm: 60, name: 'RECON',   hint: '32-bit REPAIR_MASK for current row (from SPI Recon Drone)' },
  { imm: 64, name: 'WALLS',   hint: '32-bit WALL_MASK for current row (Glitch Fault bitboard)' },
];
const ROM_HELPERS = [
  { imm: 256,  name: 'drill_init',   hint: 'Initialize bus probe driver' },
  { imm: 512,  name: 'scanner_read', hint: 'Read SPI row scanner helper' },
  { imm: 768,  name: 'beacon_tx',    hint: 'Transmit UART telemetry beacon' },
  { imm: 1024, name: 'has_moved',    hint: 'Query Gyro motion helper' },
];
const REGS = [
  { id: 0, name: 'x0' }, { id: 5, name: 't0' }, { id: 6, name: 't1' },
  { id: 7, name: 't2' }, { id: 28, name: 't3' }, { id: 3, name: 'gp' },
  { id: 2, name: 'sp' }, { id: 10, name: 'a0' }, { id: 1, name: 'ra' },
];
const REG_NAME = Object.fromEntries(REGS.map((r) => [r.id, r.name]));

const FIELD_NAMES = ['1×1', '2×1', '4×1', '4×2', '4×4', '8×4', '8×8', '16×8', '16×16', '32×16', '32×32'];

/* 7 DRAM Fault classes: colour-blind-safe hues + non-numeric glyphs (never 0/1) */
const ORES = [
  { name: 'Soft',     glyph: '',  rgb: [17, 227, 255],  rate: '+1 B/t', desc: 'Repair once, fades steadily.' },
  { name: 'Deep',     glyph: '◆', rgb: [255, 151, 0],   rate: '+2 B/t', desc: 'Needs 2 REPAIR pulses in a row to restore.' },
  { name: 'Leaky',    glyph: '⚡', rgb: [255, 0, 108],   rate: '+3 B/t', desc: 'Fades 3× faster — check TICKS.' },
  { name: 'Coupled',  glyph: '∞', rgb: [45, 255, 70],   rate: '+3 B/t', desc: 'Recovers bytes only when left & right neighbours are intact.' },
  { name: 'Toggle',   glyph: '⇄', rgb: [168, 85, 247],  rate: '+2 B/t', desc: 'REPAIR toggles on/off — test SENSE first.' },
  { name: 'Dense',    glyph: '★', rgb: [250, 204, 21],  rate: '+2 B/t', desc: 'Instant popcount(VAL) byte bonus on restore.' },
  { name: 'Short',    glyph: '✕', rgb: [239, 68, 68],   rate: '-4 B', desc: 'Costs -4 B if pulsed — skip with SENSE/CELL.' },
];

/* Navigable Field Guide data ("The Farmer Was Replaced"-style manual) */
const CELL_GUIDE = [
  {
    col: 0, cellId: 'CELL = 0', name: 'Soft Cell', glyph: '', color: '#11e3ff',
    rate: '+1 B/t', rateTone: 'is-good', sensor: 'SENSE(gp)',
    what: 'Standard DRAM memory cell. Starts unpowered (grey-blue). Once repaired, it glows cyan and pays +1 Byte per tick until its charge bar drains.',
    how: 'Send a single REPAIR pulse while standing on the cell, then move on. Loop back before its charge bar empties to keep it earning.',
    code: 'sw x0, REPAIR(gp)   # repair once\nli t0, EAST\nsw t0, MOVE(gp)     # step to next cell',
  },
  {
    col: 1, cellId: 'CELL = 1', name: 'Deep Fault', glyph: '◆', color: '#ff9700',
    rate: '+2 B/t', rateTone: 'is-good', sensor: 'CELL(gp) == 1',
    what: 'Heavy-oxidation cell marked with dark gold traces and an orange ◆ diamond. Pays double (+2 B/t) when restored, glowing bright copper-gold.',
    how: 'Needs TWO REPAIR pulses in a row before leaving. One pulse only primes it (a small orange dot appears at the bottom); a second pulse restores full charge.',
    code: 'sw x0, REPAIR(gp)   # pulse 1 (prime)\nsw x0, REPAIR(gp)   # pulse 2 (restore)',
  },
  {
    col: 2, cellId: 'CELL = 2', name: 'Leaky Cell', glyph: '⚡', color: '#ff006c',
    rate: '+3 B/t', rateTone: 'is-good', sensor: 'TICKS(gp)',
    what: 'High-yield capacitor marked with ⚡. Pays +3 B/t while charged, but leaks charge 3× faster than a Soft cell.',
    how: 'Keep your sweep loop short, or read TICKS(gp) (remaining charge ticks) and refresh Leaky cells early before they drop to 0.',
    code: 'lw t1, TICKS(gp)    # remaining charge\nli t2, 6\nbge t1, t2, 8       # skip if >= 6t left\nsw x0, REPAIR(gp)   # top up leaky cell',
  },
  {
    col: 3, cellId: 'CELL = 3', name: 'Coupled Cell', glyph: '∞', color: '#2dff46',
    rate: '+3 B/t', rateTone: 'is-good', sensor: 'ROWMASK(gp)',
    what: 'Linked capacitor marked with green ∞. Only pays its +3 B/t yield when BOTH its left and right neighbour cells are currently charged.',
    how: 'Sweep across the whole row so adjacent cells stay charged together. When linked neighbours are alive, neon tethers connect them.',
    code: '# Sweep across the full row so left & right\n# neighbours stay charged at the same time:\nsw x0, REPAIR(gp)\nli t0, EAST\nsw t0, MOVE(gp)',
  },
  {
    col: 4, cellId: 'CELL = 4', name: 'Toggle Cell', glyph: '⇄', color: '#a855f7',
    rate: '+2 B/t', rateTone: 'is-good', sensor: 'SENSE(gp)',
    what: 'Bistable latch cell marked with purple ⇄. Pulsing REPAIR flips its state: off → on, OR on → off! Blindly repairing an already-charged Toggle turns it OFF.',
    how: 'Read SENSE(gp) first (0 = dead, 1 = already charged) and skip REPAIR whenever SENSE is non-zero.',
    code: 'lw t1, SENSE(gp)    # 1 if already alive\nbne t1, x0, 8       # skip if already ON\nsw x0, REPAIR(gp)   # only pulse when OFF',
  },
  {
    col: 5, cellId: 'CELL = 5', name: 'Dense Cell', glyph: '★', color: '#facc15',
    rate: '+2 B/t + bonus', rateTone: 'is-good', sensor: 'VAL(gp)',
    what: 'High-density cell marked with gold ★. Pays +2 B/t plus an instant Byte bonus equal to the number of 1-bits (popcount) in VAL(gp) when restored.',
    how: 'Repair it whenever it drains to harvest the instant popcount bonus repeatedly.',
    code: 'lw t1, SENSE(gp)\nbne t1, x0, 8       # wait until drained\nsw x0, REPAIR(gp)   # collect +popcnt(VAL)',
  },
  {
    col: 6, cellId: 'CELL = 6', name: 'Shorted Cell', glyph: '✕', color: '#ef4444',
    rate: '-4 B penalty', rateTone: 'is-bad', sensor: 'CELL(gp) == 6',
    what: 'Dead short-circuit marked with red ✕. Pulsing REPAIR on a Shorted cell zaps your bank for -4 Bytes and never generates income.',
    how: 'Check CELL(gp) before repairing and branch past REPAIR whenever CELL equals 6.',
    code: 'lw t1, CELL(gp)     # read fault class ID\nli t2, 6            # 6 = Shorted cell\nbeq t1, t2, 8       # skip REPAIR!\nsw x0, REPAIR(gp)',
  },
  {
    col: 7, cellId: 'SCAN(gp)', name: 'Glitch Hazard', glyph: '⚠', color: '#f0abfc',
    rate: 'Obstacle', rateTone: 'is-bad', sensor: 'SCAN(gp) / MOVED(gp)',
    isGlitch: true,
    what: 'Cracked magenta ⚠ distortion that spawns on high-power 4×4+ banks. It temporarily blocks the cell underneath — the drone cannot step onto it, and it shifts every ~36 ticks.',
    how: 'Read SCAN(gp) for adjacent glitches (bit 0 = N, bit 1 = E, bit 2 = S, bit 3 = W), or check MOVED(gp) == 0 after a blocked MOVE to steer around it. LiDAR upgrades reduce glitch count.',
    code: 'lw t1, SCAN(gp)     # bit1 (2) = glitch EAST\nandi t1, t1, 2\nbne t1, x0, 12      # if blocked, go SOUTH\nli t0, EAST\nsw t0, MOVE(gp)',
  },
];

const TIER_UNLOCKS = [
  { name: 'REPAIR',             desc: 'Restore the DRAM cell under the repair bot.' },
  { name: 'MOVE + li dirs',     desc: 'Load NORTH/EAST/SOUTH/WEST and step across cells.' },
  { name: 'j (loop)',           desc: 'Jump backwards so your drone runs forever.' },
  { name: '2D steering',        desc: 'Combine EAST and SOUTH moves for multi-row sweeps.' },
  { name: 'addi + bne',         desc: 'Counted loops for rows and Deep fault double-pulses.' },
  { name: 'SENSE + CELL + beq', desc: 'Inspect intact state or fault class and skip Shorts or Toggles.' },
  { name: 'ROWMASK + bitwise',  desc: 'Read row bitmask (ROWMASK), VAL, andi, srli, xor.' },
  { name: 'Nested loops',       desc: 'Full 8×8 torus sweeps with inner + outer counters.' },
  { name: 'TICKS + blt/bge',    desc: 'Check remaining ticks to prioritize Leaky cells.' },
  { name: 'jal / ret',          desc: 'Reusable subroutines with jal ra and ret (jalr).' },
  { name: 'Scratchpad RAM (sp)',desc: '64-byte stack/RAM at 0x10000100 for sw/lw via sp.' },
  { name: 'Hardware IRQ',       desc: 'Alerts when Leaky cells drop <=20% (+2 B rescue bonus).' },
];

const ARM64_TIERS = [
  { name: 'AArch64 Core (+25%)', desc: 'Dual-Issue +25% recovery, mov, str [x28,#REPAIR/#MOVE], b loop.' },
  { name: 'adds / subs + cbz/cbnz', desc: 'ARM64 counted loops and zero-compare branches.' },
  { name: 'ldr Sensors + b.lt/b.ge', desc: 'Read SENSE, CELL, TICKS and branch conditionally.' },
  { name: 'ROWMASK + Bitwise', desc: 'Read ROWMASK/VAL with and, lsl, lsr, orr, eor.' },
  { name: 'str post-index (Repair+Step)', desc: 'str xzr, [x28,#REPAIR], #dir repairs AND moves in 1 tick!' },
  { name: 'stp Dual-Cell Burst', desc: 'stp x0, x1, [x28,#REPAIR] restores current + east cell in 1 tick!' },
  { name: 'NEON st1 {v0.4s} Sweep', desc: '128-bit SIMD sweeps 4 row cells in a single tick!' },
  { name: 'bl / ret + sp Stack', desc: 'AArch64 subroutines (bl/ret) and 64-byte stack RAM.' },
];

const ARM64_PRESETS = [
  { title: 'Repair cell',     label: 'str REPAIR',        op: 5,  rd: 0, rs1: 3, rs2: 0, imm: 4 },
  { title: 'Move drone',      label: 'str MOVE x0',       op: 5,  rd: 0, rs1: 3, rs2: 5, imm: 0 },
  { title: 'Set direction',   label: 'mov x0, #EAST',     op: 0,  rd: 5, rs1: 0, rs2: 0, imm: 1 },
  { title: 'Loop to start',   label: 'b → line 00',       op: 11, rd: 0, rs1: 0, rs2: 0, imm: -8, autoLoop: true },
  { title: 'Repair + step →', label: 'str+ REPAIR,#EAST', op: 18, rd: 0, rs1: 3, rs2: 0, imm: 1 },
  { title: '2× cell burst',   label: 'stp 2× REPAIR',     op: 19, rd: 0, rs1: 3, rs2: 0, imm: 4 },
  { title: '4× SIMD sweep',   label: 'st1 {v0.4s} 4×',    op: 20, rd: 0, rs1: 3, rs2: 0, imm: 4 },
  { title: 'Count down x2',   label: 'subs x2,x2,#1',     op: 1,  rd: 7, rs1: 7, rs2: 0, imm: -1 },
  { title: 'Loop while x2≠0', label: 'cbnz x2, #-12',     op: 7,  rd: 0, rs1: 7, rs2: 0, imm: -12 },
  { title: 'Read SENSE',      label: 'ldr SENSE',         op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 8 },
  { title: 'Read fault type', label: 'ldr CELL',          op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 24 },
  { title: 'Read row bits',   label: 'ldr ROWMASK',       op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 20 },
  { title: 'Init bus probe',  label: 'bl drill_init',     op: 10, rd: 1, rs1: 0, rs2: 0, imm: 256 },
  { title: 'Read SPI scan',   label: 'bl scanner_read',   op: 10, rd: 1, rs1: 0, rs2: 0, imm: 512 },
  { title: 'Send UART ping',  label: 'bl beacon_tx',      op: 10, rd: 1, rs1: 0, rs2: 0, imm: 768 },
  { title: 'Return',          label: 'ret',               op: 17, rd: 0, rs1: 1, rs2: 0, imm: 0 },
];

/* Isolated 1-2 cell single-instruction demos — NEVER shows quest/field solutions */
const OP_DEMOS = [
  { title: 'sw x0, REPAIR(gp)', note: 'Stores to REPAIR(gp) to restore the single DRAM cell under the repair bot.', code: 'sw x0, REPAIR(gp)', frames: [{ d: 0, lit: [0], msg: 'Before: cell is dark' }, { d: 0, lit: [1], msg: 'After REPAIR: cell restored!' }] },
  { title: 'li t0, EAST + sw MOVE', note: 'Loads a direction into t0, then writes t0 to MOVE(gp) to step 1 square.', code: 'li t0, EAST\nsw t0, MOVE(gp)', frames: [{ d: 0, lit: [0, 0], msg: 't0 = EAST (1)' }, { d: 1, lit: [0, 0], msg: 'MOVE steps drone right (wraps at edge)' }] },
  { title: 'j -4 (jump back)', note: 'Jumps PC backwards by N bytes (each line = 4 bytes) to repeat.', code: 'sw x0, REPAIR(gp)\nj -4', frames: [{ d: 0, lit: [1], msg: 'Line 00 runs: REPAIR' }, { d: 0, lit: [1], msg: 'Line 04 jumps PC back to 00!' }] },
  { title: 'Two directions', note: 'Hold EAST in t0 and SOUTH in t1 to steer in 2D.', code: 'li t0, EAST\nli t1, SOUTH', frames: [{ d: 0, lit: [0, 0], msg: 't0 = EAST, t1 = SOUTH' }, { d: 1, lit: [0, 0], msg: 'Write t0 or t1 to MOVE(gp)' }] },
  { title: 'addi + bne (counter)', note: 'Subtract 1 from a counter each pass and branch back until it hits 0.', code: 'addi t2, t2, -1\nbne t2, x0, -4', frames: [{ d: 0, lit: [1], msg: 't2 = 2 -> addi makes t2 = 1 (not 0 -> branch!)' }, { d: 0, lit: [1], msg: 't2 = 1 -> addi makes t2 = 0 (fall through)' }] },
  { title: 'lw SENSE / CELL + beq', note: 'Read SENSE(gp) (1=intact, 0=dead, -1=Short) or CELL(gp) (0..6), then branch.', code: 'lw t1, SENSE(gp)\nbne t1, x0, 8', frames: [{ d: 0, lit: [1], msg: 'Cell is lit -> SENSE returns 1' }, { d: 0, lit: [1], msg: 'bne skips the next line (+8 bytes)!' }] },
  { title: 'ROWMASK + andi / srli', note: 'ROWMASK(gp) returns the whole row as bits; andi 1 tests bit 0, srli 1 shifts right.', code: 'lw t1, ROWMASK(gp)\nandi t3, t1, 1', frames: [{ d: 0, lit: [1, 0], msg: 'Row bits = 0b01 -> t1 = 1' }, { d: 0, lit: [1, 0], msg: 'andi t3, t1, 1 extracts bit 0 (= 1)' }] },
  { title: 'Outer + inner counters', note: 'Use t2 for columns and move SOUTH when t2 reaches 0.', code: 'li t2, 4\naddi t2, t2, -1', frames: [{ d: 0, lit: [1, 1], msg: 'Inner loop counts columns in t2' }, { d: 1, lit: [1, 1], msg: 'When t2 == 0, step SOUTH and reset t2' }] },
  { title: 'lw TICKS + blt/bge', note: 'TICKS(gp) returns remaining charge ticks; branch with blt or bge.', code: 'lw t1, TICKS(gp)\nbge t1, t3, 8', frames: [{ d: 0, lit: [1], msg: 'TICKS = 25, threshold t3 = 15' }, { d: 0, lit: [1], msg: '25 >= 15 -> bge skips redundant repair!' }] },
  { title: 'jal ra + ret', note: 'jal saves the next PC in ra and jumps to a helper; ret jumps back to ra.', code: 'jal ra, 8\nret  # jalr x0, 0(ra)', frames: [{ d: 0, lit: [1], msg: 'jal jumps to subroutine, saves return PC in ra' }, { d: 0, lit: [1], msg: 'ret returns right after the jal!' }] },
  { title: 'Scratchpad RAM (sp)', note: 'Save and restore registers in 64-byte scratchpad RAM using sp.', code: 'sw t0, -4(sp)\nlw t1, -4(sp)', frames: [{ d: 0, lit: [1], msg: 'sw writes t0 into RAM[15]' }, { d: 0, lit: [1], msg: 'lw restores it into t1!' }] },
  { title: 'Hardware IRQ Rescue', note: 'When a Leaky cell drops <=20% charge, IRQ flashes; repairing it recovers +2 B bonus!', code: 'lw t1, TICKS(gp)\nblt t1, t3, 4', frames: [{ d: 0, lit: [1], msg: 'IRQ LED flashes on low Unstable cell' }, { d: 0, lit: [1], msg: 'Emergency REPAIR awards +2 B rescue bonus!' }] },
];

/* 10 Persistent-field Quests with 3-step progressive hints (never full program!) */
const QUESTS = [
  { name: '1 · First Spark', reward: 15, goal: 'Light 1 cell on your field.', hints: ['Your repair bot starts on cell 0 — tell it to repair.', 'Use sw with the REPAIR(gp) slot.', 'Example line: sw x0, REPAIR(gp)'] },
  { name: '2 · Steady Loop', reward: 30, goal: 'Sustain +2.0/t power rate for 20 ticks.', hints: ['Unlock Field 2×1, MOVE+li, and j in the Shop so your drone patrols continuously.', 'Loop REPAIR and MOVE EAST using a backward j jump.', 'Example jump line: j -8'] },
  { name: '3 · Four-Bit Strip', reward: 50, goal: 'Keep 4 cells alive for 30 ticks.', hints: ['Expand to a 4×1 field and let your EAST loop wrap around the torus.', 'Because MOVE wraps mod width, one EAST loop covers all 4 cells.', 'Example steer line: sw t0, MOVE(gp)'] },
  { name: '4 · Deep Fault', reward: 60, goal: 'Unlock & restore a ◆ Deep fault cell (2 REPAIR pulses in a row).', hints: ['Unlock ◆ Deep Faults in Silicon; Deep cells need two REPAIR pulses before leaving.', 'Use two REPAIR pulses or a small counter with addi + bne on Deep cells.', 'Example counter line: addi t2, t2, -1'] },
  { name: '5 · Power Surge', reward: 90, goal: 'Reach +10.0/t rolling power rate.', hints: ['Expand to 4×4 or unlock higher-density fault banks (Deep +2 B/t, Leaky +3 B/t) and Tick Speed.', 'Sweep rows with a counted loop (addi + bne) and step SOUTH between rows.', 'Example branch line: bne t2, x0, -12'] },
  { name: '6 · Leaky Refresh', reward: 100, goal: 'Keep an ⚡ Leaky cell intact for 25 ticks.', hints: ['Unlock ⚡ Leaky Cells; they recover +3 B/t but fade 3× faster than Soft cells.', 'Tighten your loop or read TICKS(gp) + blt/bge to refresh low-charge cells first.', 'Example sensor line: lw t1, TICKS(gp)'] },
  { name: '7 · Coupled Row', reward: 120, goal: 'Restore ∞ Coupled cells (both neighbours intact) 20 times.', hints: ['Unlock ∞ Coupled Cells; they recover +3 B/t only when both neighbours are intact.', 'Keep whole rows lit together, or check neighbours with ROWMASK(gp) + andi.', 'Example mask line: lw t1, ROWMASK(gp)'] },
  { name: '8 · Clean Sweep', reward: 140, goal: 'Run 40 ticks on a bank with ✕ Shorts without pulsing one.', hints: ['Unlock ✕ Shorted Cells; pulsing a Short costs -4 B and breaks the streak.', 'Read SENSE(gp) (-1 on Short) or CELL(gp) (6 on Short) and branch past REPAIR.', 'Example check line: lw t1, CELL(gp)'] },
  { name: '9 · 16-Bit Bank', reward: 200, goal: 'Keep 16 cells alive for 80 ticks.', hints: ['On a 4×4 (or 8×8) field, sweep every row cleanly and upgrade Fade Time if cells dim.', 'Use an inner column counter (t2) + SOUTH step + outer jump.', 'Example row step: sw t1, MOVE(gp)'] },
  { name: '10 · Full Array', reward: 400, goal: 'Reach +30.0/t rolling power rate.', hints: ['Expand to 8×8, unlock Bus Drivers (I2C Probe / UART Beacon) or Core 1, and boost Tick Speed.', 'Use SENSE/CELL checks so you never waste ticks re-pulsing intact cells or toggling Toggle cells off.', 'Example skip line: bne t1, x0, 8'] },
];

const PRESETS = [
  { title: 'Repair cell',     label: 'sw REPAIR',        op: 5,  rd: 0, rs1: 3, rs2: 0, imm: 4 },
  { title: 'Move drone',      label: 'sw MOVE t0',       op: 5,  rd: 0, rs1: 3, rs2: 5, imm: 0 },
  { title: 'Set direction',   label: 'li t0, EAST',      op: 0,  rd: 5, rs1: 0, rs2: 0, imm: 1 },
  { title: 'Loop to start',   label: 'j → line 00',      op: 11, rd: 0, rs1: 0, rs2: 0, imm: -8, autoLoop: true },
  { title: 'Count down t2',   label: 'addi t2, t2, -1',  op: 1,  rd: 7, rs1: 7, rs2: 0, imm: -1 },
  { title: 'Loop if t2 ≠ 0',  label: 'bne t2, x0, -12',  op: 7,  rd: 0, rs1: 7, rs2: 0, imm: -12 },
  { title: 'Read SENSE',      label: 'lw t1, SENSE',     op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 8 },
  { title: 'Read fault type', label: 'lw t1, CELL',      op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 24 },
  { title: 'Read row bits',   label: 'lw t1, ROWMASK',   op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 20 },
  { title: 'Read cell value', label: 'lw t1, VAL',       op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 28 },
  { title: 'Test bit 0',      label: 'andi t3, t1, 1',   op: 12, rd: 28,rs1: 6, rs2: 0, imm: 1 },
  { title: 'Shift right 1',   label: 'srli t1, t1, 1',   op: 14, rd: 6, rs1: 6, rs2: 0, imm: 1 },
  { title: 'Read charge',     label: 'lw t1, TICKS',     op: 4,  rd: 6, rs1: 3, rs2: 0, imm: 12 },
  { title: 'Skip if t1 ≥ t3', label: 'bge t1, t3, 8',    op: 9,  rd: 0, rs1: 6, rs2: 28,imm: 8 },
  { title: 'Init bus probe',  label: 'jal drill_init',   op: 10, rd: 1, rs1: 0, rs2: 0, imm: 256 },
  { title: 'Read SPI scan',   label: 'jal scanner_read', op: 10, rd: 1, rs1: 0, rs2: 0, imm: 512 },
  { title: 'Send UART ping',  label: 'jal beacon_tx',    op: 10, rd: 1, rs1: 0, rs2: 0, imm: 768 },
  { title: 'Switch bank',     label: 'sw BANK t0',       op: 5,  rd: 0, rs1: 3, rs2: 5, imm: 44 },
  { title: 'Save to stack',   label: 'sw t0, -4(sp)',    op: 5,  rd: 0, rs1: 2, rs2: 5, imm: -4 },
  { title: 'Load from stack', label: 'lw t0, -4(sp)',    op: 4,  rd: 5, rs1: 2, rs2: 0, imm: -4 },
  { title: 'Call helper',     label: 'jal ra, 12',       op: 10, rd: 1, rs1: 0, rs2: 0, imm: 12 },
  { title: 'Return',          label: 'ret',              op: 17, rd: 0, rs1: 1, rs2: 0, imm: 0 },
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
let music = null;
let running = false;
let userPaused = false;
let fast = false;
let dirty = false;
let rafId = 0;
let lastStepAt = 0;
let lastSaveAt = 0;
let showDetails = false;
let hintLevel = 0;
let wrapAnim = null;
let canvasCssW = 0, canvasCssH = 0;
let workspace = null;
let telemetry = null;
let libUi = null;
// Animated 2D Bot Sprite Sheet (9x8 grid of 128x128 frames: Idle, Move, Repair, Bump, Stressed, Happy, Scan, Compute)
const BOT_CELL = 128;
const BOT_ROWS = [
  { row: 0, frames: 9, fps: 8 },  // 0: idle
  { row: 1, frames: 9, fps: 12 }, // 1: move
  { row: 2, frames: 9, fps: 14 }, // 2: repair / mine
  { row: 3, frames: 6, fps: 12 }, // 3: bump / blocked / short
  { row: 4, frames: 9, fps: 11 }, // 4: stressed / hot
  { row: 5, frames: 9, fps: 11 }, // 5: happy / relaxed
  { row: 6, frames: 9, fps: 15 }, // 6: scan / sense (LW MMIO)
  { row: 7, frames: 9, fps: 15 }, // 7: compute / branch / jump
];
const botImg = new Image();
let botImgReady = false;
botImg.onload = () => { botImgReady = true; if (ex) renderCanvas(); };
botImg.src = 'assets/bot_sheet.webp?v=20261228.325';

// Raster 8x2 DRAM Cell Tileset (128x128 per tile: Row 0 = unpowered, Row 1 = charged, Col 7 = glitch)
const TILE_CELL = 128;
const tilesImg = new Image();
let tilesImgReady = false;
tilesImg.onload = () => { tilesImgReady = true; if (ex) renderCanvas(); };
tilesImg.src = 'assets/tiles_sheet.webp?v=20261215.39';

function drawTileSprite(ctx, cx, cy, side, col, row, alpha = 1) {
  if (!tilesImgReady) return false;
  ctx.save();
  if (alpha < 1) ctx.globalAlpha = alpha;
  ctx.drawImage(
    tilesImg,
    col * TILE_CELL, row * TILE_CELL, TILE_CELL, TILE_CELL,
    cx, cy, side, side
  );
  ctx.restore();
  return true;
}

const botAnim = {
  state: 0,
  until: 0,
  lastMines: 0,
  lastBumps: 0,
  lastX: -1,
  lastY: -1,
  lastDir: 1,
};

function triggerBotAnim(state, durMs, nowTs = performance.now()) {
  botAnim.state = state;
  botAnim.until = nowTs + durMs;
}

function drawBotSprite(ctx, cx, cy, drawSize, stateIdx, flipX, nowTs) {
  if (!botImgReady) return false;
  const spec = BOT_ROWS[stateIdx] || BOT_ROWS[0];
  const frame = Math.floor((nowTs / 1000) * spec.fps) % spec.frames;
  ctx.save();
  ctx.translate(cx, cy);
  if (flipX) ctx.scale(-1, 1);
  ctx.drawImage(
    botImg,
    frame * BOT_CELL, spec.row * BOT_CELL, BOT_CELL, BOT_CELL,
    -drawSize / 2, -drawSize / 2, drawSize, drawSize
  );
  ctx.restore();
  return true;
}

let demoTimer = 0;
let libExpanded = -1;
let treeBranch = 'cpu';
let i2cMode = 'watch';
let i2cTimer = 0;
const popups = [];
let moveAnim = null;
let bumpAnim = null;
const stepVfx = [];
let stepPill = null;
let cycleClearAnim = null;
let cycleClearHoldUntil = 0;
let cycleClearAutoStop = false;
let camFollowEasing = false;
let animPumpId = 0;

function clearStepAnims() {
  moveAnim = null;
  bumpAnim = null;
  stepVfx.length = 0;
  stepPill = null;
  cycleClearAnim = null;
  cycleClearHoldUntil = 0;
  cycleClearAutoStop = false;
}

function hasActiveCanvasAnim(nowTs) {
  if (camFollowEasing || wrapAnim || moveAnim || bumpAnim || cycleClearAnim || popups.length > 0 || stepVfx.length > 0) return true;
  if (stepPill && nowTs < stepPill.startTs + stepPill.durMs) return true;
  return false;
}

function ensureAnimPump() {
  if (running || animPumpId) return;
  const tick = (ts) => {
    animPumpId = 0;
    if (running) return;
    renderCanvas(ts);
    if (hasActiveCanvasAnim(ts)) {
      animPumpId = requestAnimationFrame(tick);
    }
  };
  animPumpId = requestAnimationFrame(tick);
}

function pushStepVfx(vfx) {
  stepVfx.push(vfx);
  if (stepVfx.length > 16) stepVfx.shift();
}

function setStepPill(x, y, label, color, nowTs, durMs = 520) {
  stepPill = { x, y, label, color, startTs: nowTs, durMs };
}

let lastStepWasVerb = false;
function isVerbInsn(op, rs1, imm) {
  return (op === 5 && rs1 === 3 && (imm === 0 || imm === 4)) || op >= 18;
}

function recordStepAnimation(info, nowTs, isManualStep = false) {
  const { op, rs1, imm, pcBefore, pcAfter, x0, y0, x1, y1, ore0, ttl1, dudHit, bumped, rdVal } = info;
  const brOps = (op >= 6 && op <= 9);
  const fastScale = (running && fast) ? 0.6 : 1;

  // 1. Glitch bump (raster row 3: bump/shock)
  if (bumped) {
    const dir = ex.rf_drone_dir ? ex.rf_drone_dir() : 1;
    triggerBotAnim(3, Math.round(520 * fastScale), nowTs);
    bumpAnim = { x: x0, y: y0, dir, startTs: nowTs, durMs: Math.round(240 * fastScale) };
    pushStepVfx({ kind: 'short', x: x0, y: y0, color: '#FB7185', startTs: nowTs, durMs: Math.round(360 * fastScale) });
    setStepPill(x0, y0, 'MOVE', '#FB7185', nowTs, Math.round(440 * fastScale));
    return;
  }

  // 2. Movement (SW MOVE or ARM post-index -> raster row 1: move + MOVE pill)
  const moved = (x1 !== x0 || y1 !== y0) || (op === 5 && rs1 === 3 && imm === 0);
  if (moved) {
    const dir = ex.rf_drone_dir ? ex.rf_drone_dir() : 1;
    const wrapped = Math.abs(x1 - x0) > 1 || Math.abs(y1 - y0) > 1;
    triggerBotAnim(1, Math.round(380 * fastScale), nowTs);
    if (!wrapped && (x1 !== x0 || y1 !== y0)) {
      moveAnim = { fromX: x0, fromY: y0, toX: x1, toY: y1, dir, startTs: nowTs, durMs: Math.round(150 * fastScale) };
    }
    pushStepVfx({ kind: 'trail', x: x0, y: y0, x1, y1, dir, color: '#38BDF8', startTs: nowTs, durMs: Math.round(260 * fastScale) });
    setStepPill(x1, y1, 'MOVE', '#38BDF8', nowTs, Math.round(420 * fastScale));
    if (op === 5 && rs1 === 3 && imm === 0) return;
  }

  // 3. Mine / Repair pulse (SW REPAIR -> raster row 2: repair or row 3: short + MINE pill)
  if (op === 5 && rs1 === 3 && imm === 4) {
    if (dudHit) {
      triggerBotAnim(3, Math.round(520 * fastScale), nowTs);
      pushStepVfx({ kind: 'short', x: x1, y: y1, color: '#EF4444', startTs: nowTs, durMs: Math.round(440 * fastScale) });
      setStepPill(x1, y1, 'MINE', '#FB7185', nowTs, Math.round(520 * fastScale));
    } else if (ore0 === 4) {
      const lit = ttl1 > 0;
      triggerBotAnim(2, Math.round(420 * fastScale), nowTs);
      pushStepVfx({ kind: 'repair', x: x1, y: y1, color: lit ? '#C084FC' : '#F472B6', startTs: nowTs, durMs: Math.round(340 * fastScale) });
      setStepPill(x1, y1, 'MINE', lit ? '#C084FC' : '#F472B6', nowTs, Math.round(460 * fastScale));
    } else if (ore0 === 1 && ttl1 === 0) {
      triggerBotAnim(2, Math.round(420 * fastScale), nowTs);
      pushStepVfx({ kind: 'repair', x: x1, y: y1, color: '#FB923C', startTs: nowTs, durMs: Math.round(340 * fastScale) });
      setStepPill(x1, y1, 'MINE', '#FB923C', nowTs, Math.round(460 * fastScale));
    } else {
      triggerBotAnim(2, Math.round(420 * fastScale), nowTs);
      pushStepVfx({ kind: 'repair', x: x1, y: y1, color: '#22D3EE', startTs: nowTs, durMs: Math.round(340 * fastScale) });
      setStepPill(x1, y1, 'MINE', '#22D3EE', nowTs, Math.round(460 * fastScale));
    }
    return;
  }

  // Non-verb CPU instructions (scan/branch/jump/ALU) only animate in manual Step mode
  if (!isManualStep) return;

  // 4. MMIO Sensor Read (LW rd, MMIO(gp) -> raster row 6: scan + radar sweep, no text pill)
  if (op === 4 && rs1 === 3) {
    let color = '#22D3EE';
    if (imm === 24) {
      const o = ORES[rdVal] || ORES[0];
      color = `rgb(${o.rgb[0]},${o.rgb[1]},${o.rgb[2]})`;
    } else if (imm === 8) {
      color = rdVal === 0xFFFFFFFF ? '#FB7185' : (rdVal > 0 ? '#4ADE80' : '#94A3B8');
    }
    triggerBotAnim(6, Math.round(460 * fastScale), nowTs);
    pushStepVfx({ kind: 'scan', x: x1, y: y1, color, startTs: nowTs, durMs: Math.round(340 * fastScale) });
    return;
  }

  // 5. Conditional Branches (BEQ/BNE/BLT/BGE -> raster row 7: compute/branch, no text pill)
  if (brOps) {
    const taken = pcAfter !== ((pcBefore + 4) >>> 0);
    const color = taken ? '#4ADE80' : '#94A3B8';
    triggerBotAnim(7, Math.round((taken ? 460 : 300) * fastScale), nowTs);
    pushStepVfx({ kind: 'branch', x: x1, y: y1, taken, isLoop: taken && pcAfter <= pcBefore, color, startTs: nowTs, durMs: Math.round((taken ? 320 : 180) * fastScale) });
    return;
  }

  // 6. Unconditional Jumps (J/JAL/JALR -> raster row 7: compute/branch, no text pill)
  if (op === 10 || op === 11 || op === 17) {
    const isLoop = pcAfter <= pcBefore;
    const color = isLoop ? '#FACC15' : '#818CF8';
    triggerBotAnim(7, Math.round(380 * fastScale), nowTs);
    pushStepVfx({ kind: 'jump', x: x1, y: y1, isLoop, color, startTs: nowTs, durMs: Math.round(280 * fastScale) });
    return;
  }

  // 7. ALU / Immediate (LI, ADDI, ADD, SUB, bitwise -> raster row 7: compute, no text pill)
  if (op <= 3 || (op >= 12 && op <= 16)) {
    triggerBotAnim(7, Math.round(320 * fastScale), nowTs);
    pushStepVfx({ kind: 'alu', x: x1, y: y1, color: '#FBBF24', startTs: nowTs, durMs: Math.round(220 * fastScale) });
    return;
  }

  // 8. Other SW (TURN / GPIO / SPI / UART / BANK / RAM)
  if (op === 5) {
    triggerBotAnim(7, Math.round(320 * fastScale), nowTs);
    pushStepVfx({ kind: 'alu', x: x1, y: y1, color: '#38BDF8', startTs: nowTs, durMs: Math.round(240 * fastScale) });
  }
}

const BUS_STEP_NAMES = ['1 START', '2 Bit', '3 Byte', '4 ACK', '5 I2C Drill', '6 SPI Scan', '7 UART Tx'];
const BUS_STEP_NOTES = [
  'I2C START: pull SDA low (2) while SCL stays high (3 -> 2).',
  'I2C Bit: set SDA=1 (1), then pulse SCL low -> high -> low (1 -> 3 -> 1).',
  'I2C Byte: shift 0x54 (Drill 0x2A + W) MSB-first across 8 SCL pulses.',
  'I2C ACK: release SDA, pulse SCL, lw GPIO(gp) reads 0 (ACK), bne retries on NACK.',
  'I2C Drill: START -> 0x54 -> 0x00 -> 0x01 -> STOP -> ret. Saves jal ra, drill_init!',
  'SPI Scanner: CS=0, shift 0x05 MSB-first on MOSI/SCLK, read MISO -> a0, CS=1, ret. Saves jal ra, scanner_read!',
  'UART Beacon: 8N1 TX Start(0) -> 0xA5 LSB-first -> Stop(1) -> ret. Saves jal ra, beacon_tx (+50% Surge)!',
];
const BUS_DATASHEETS = [
  { title: 'Datasheet · Dual Repair Probe (I2C 0x2A)', body: 'Write 0x01 to reg 0x00 (addr+W = 0x54). GPIO(gp): bit0=SDA, bit1=SCL. Simplified I2C.' },
  { title: 'Datasheet · Ore Scanner (SPI Mode 0)', body: 'CS=0, clock 0x05 MSB-first on MOSI (bit2) + SCLK (bit1), read MISO via lw SPI(gp) into a0, CS=1. Grants +1/t boost!' },
  { title: 'Datasheet · Overclock Beacon (UART 8N1)', body: 'Idle TX=1, Start=0, 8 data bits LSB-first of 0xA5, Stop=1 on UART(gp). Triggers 60-tick +50% Power Surge!' },
];

let editIdx = -1;
let insertAtIdx = -1;
let codeTextMode = false;
let draft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };
let memTree = null;

function syncRfBankToMtBytes(targetBytes) {
  if (!ex || typeof ex.rf_save_words_count !== 'function') return;
  const want = Math.max(0, targetBytes >>> 0);
  if ((ex.rf_bank_power() >>> 0) === want) return;
  const wc = ex.rf_save_words_count();
  const words = [];
  for (let i = 0; i < wc; i++) words.push(ex.rf_save_word(i) >>> 0);
  words[3] = want;
  for (let i = 0; i < wc; i++) ex.rf_load_stage(i, words[i]);
  ex.rf_load_commit();
}

function countRepairedMemRegions() {
  if (!ex || !ex.mt_w_repaired_mask) return 0;
  const mask = ex.mt_w_repaired_mask() >>> 0;
  let c = 0;
  for (let r = 0; r < 13; r++) if ((mask >>> r) & 1) c++;
  return c;
}

/* Rules v2 (Issue #86): Drone tiers & fields are ungated flavour sandbox (no Memory Tree gates) */
function droneTierGate() {
  return { met: true, reqRid: -1 };
}

function fieldTierGate() {
  return { met: true, reqFixed: 0, fixed: countRepairedMemRegions() };
}

let pendingServerBytesDelta = 0;
let bytesFlushTimer = null;
let bytesFlushInFlight = false;
let lastReportedRefreshScore = 0;
let lastReportedRefreshAt = 0;

function reportRefreshActivityScore(force = false) {
  if (!ex) return;
  const nowMs = Date.now();
  if (!force && (nowMs - lastReportedRefreshAt) < 15000) return;
  const mtB = ex.mt_w_recovered_bytes ? (ex.mt_w_recovered_bytes() >>> 0) : 0;
  const bankB = ex.rf_bank_power ? (ex.rf_bank_power() >>> 0) : 0;
  const quests = typeof countCompletedQuests === 'function' ? countCompletedQuests() : 0;
  const rateX10 = ex.rf_best_rate_x10 ? (ex.rf_best_rate_x10() >>> 0) : 0;
  const score = Math.max(mtB, bankB) + quests * 150;
  if (score <= 0 || (!force && score <= lastReportedRefreshScore)) return;
  lastReportedRefreshScore = Math.max(lastReportedRefreshScore, score);
  lastReportedRefreshAt = nowMs;
  reportCloudGameResult({
    gameId: 'refresh',
    boardKey: 'memtree',
    score,
    level: quests + 1,
    meta: { bytes: Math.max(mtB, bankB), rate_x10: rateX10, quests },
  });
}

async function flushServerBytesEarn(useKeepalive = false) {
  if (pendingServerBytesDelta <= 0 || bytesFlushInFlight) return;
  const amount = Math.min(5000, pendingServerBytesDelta);
  pendingServerBytesDelta -= amount;
  bytesFlushInFlight = true;
  try {
    const resp = await fetch('/api/economy/bytes/earn', {
      method: 'POST',
      credentials: 'include',
      keepalive: !!useKeepalive,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, source: 'refresh_drone' }),
    });
    if (resp.ok) {
      const d = await resp.json().catch(() => null);
      if (d && d.economy && typeof d.economy.coins === 'number') {
        window.dispatchEvent(new CustomEvent('burnout:bytes-update', {
          detail: { bytes: d.economy.coins + pendingServerBytesDelta },
        }));
        reportRefreshActivityScore(useKeepalive);
      }
    } else if (resp.status !== 401) {
      pendingServerBytesDelta += amount;
    }
  } catch {
    pendingServerBytesDelta += amount;
  } finally {
    bytesFlushInFlight = false;
    if (pendingServerBytesDelta > 0 && !useKeepalive) {
      if (bytesFlushTimer) clearTimeout(bytesFlushTimer);
      bytesFlushTimer = setTimeout(() => flushServerBytesEarn(false), 2500);
    }
  }
}

function queueServerBytesEarn(delta) {
  const n = Math.floor(Number(delta) || 0);
  if (n <= 0) return;
  pendingServerBytesDelta += n;
  if (!bytesFlushTimer) {
    bytesFlushTimer = setTimeout(() => {
      bytesFlushTimer = null;
      flushServerBytesEarn(false);
    }, 2500);
  }
}

function spendServerBytes(amount, reason = 'refresh_upgrade') {
  const n = Math.floor(Number(amount) || 0);
  if (n <= 0) return;
  if (pendingServerBytesDelta >= n) {
    pendingServerBytesDelta -= n;
    return;
  }
  const netSpend = n - pendingServerBytesDelta;
  pendingServerBytesDelta = 0;
  fetch('/api/economy/bytes/spend', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: netSpend, reason }),
  }).then((r) => r.ok ? r.json() : null).then((d) => {
    if (d && d.economy && typeof d.economy.coins === 'number') {
      window.dispatchEvent(new CustomEvent('burnout:bytes-update', {
        detail: { bytes: d.economy.coins + pendingServerBytesDelta },
      }));
    }
  }).catch(() => {});
}

window.addEventListener('pagehide', () => flushServerBytesEarn(true));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushServerBytesEarn(true);
});

function syncMtBytesFromRfBank(saveNow = true) {
  if (!ex || !ex.mt_w_set_bytes) return;
  const bank = ex.rf_bank_power() >>> 0;
  const prevMt = ex.mt_w_recovered_bytes() >>> 0;
  if (prevMt !== bank) {
    ex.mt_w_set_bytes(bank);
    if (bank < prevMt) spendServerBytes(prevMt - bank, 'refresh_upgrade');
    else if (bank > prevMt) queueServerBytesEarn(bank - prevMt);
  }
  if (memTree) memTree.syncExternalBytes(saveNow);
}

let droneStepCount = 0;

function applyDroneProgramState() {
  if (!ex) return;
  ex.rf_farm_apply();
  droneStepCount = 0;
  clearStepAnims();
  dirty = false;
  if (typeof recordCurrentDroneProgMastery === 'function') recordCurrentDroneProgMastery();
}

/* --- ES6 Macro Block Preprocessor (Scratch-style collapsible blocks -> flat WASM instructions) --- */
let droneBlocks = [];
let selBlockAnchor = -1;
let selBlockEnd = -1;

function clearBlockSelection() {
  selBlockAnchor = -1;
  selBlockEnd = -1;
  updateSelMacroBar();
}

function getSelectedBlockRange() {
  if (selBlockAnchor < 0 || selBlockEnd < 0 || droneBlocks.length === 0) return null;
  const maxIdx = droneBlocks.length - 1;
  const a = Math.max(0, Math.min(maxIdx, selBlockAnchor));
  const b = Math.max(0, Math.min(maxIdx, selBlockEnd));
  return { lo: Math.min(a, b), hi: Math.max(a, b) };
}

function toggleBlockSelect(bi) {
  if (selBlockAnchor < 0) {
    selBlockAnchor = bi;
    selBlockEnd = bi;
  } else if (selBlockAnchor === bi && selBlockEnd === bi) {
    selBlockAnchor = -1;
    selBlockEnd = -1;
  } else {
    selBlockEnd = bi;
  }
  renderProgram();
}

function updateSelMacroBar() {
  const bar = $('rf-sel-macro-bar');
  const info = $('rf-sel-macro-info');
  if (!bar || !info) return;
  const rng = getSelectedBlockRange();
  if (!rng) {
    bar.hidden = true;
    return;
  }
  ensureBlocksSynced();
  const slice = droneBlocks.slice(rng.lo, rng.hi + 1);
  let totalOps = 0;
  for (const b of slice) totalOps += (b._flatLen || 1);
  const firstPc = String((slice[0]._flatStart | 0) * 4).padStart(2, '0');
  const lastB = slice[slice.length - 1];
  const lastPc = String(((lastB._flatStart | 0) + Math.max(1, lastB._flatLen || 1) - 1) * 4).padStart(2, '0');
  info.textContent = `${totalOps}L (${firstPc}–${lastPc})`;
  bar.hidden = false;
}

function convertSelectionToMacro() {
  const rng = getSelectedBlockRange();
  if (!rng || !libUi || typeof libUi.createMacro !== 'function') return;
  const inp = $('rf-sel-macro-name');
  const rawName = inp ? inp.value.trim() : '';
  if (!rawName) {
    showBanner('Enter a name for the new macro first.', false);
    if (inp) inp.focus();
    return;
  }
  const slice = droneBlocks.slice(rng.lo, rng.hi + 1);
  const ops = expandDroneBlocksPreview(slice);
  if (!ops.length) {
    showBanner('Selected block range has no instructions.', false);
    return;
  }
  const created = libUi.createMacro(rawName, ops);
  if (!created || !created.ok) {
    showBanner((created && created.error) || 'Could not create macro.', false);
    return;
  }
  const next = droneBlocks.slice();
  next.splice(rng.lo, rng.hi - rng.lo + 1, { kind: 'macro', name: created.name, expanded: false });
  const comp = compileDroneBlocksToWasm(next);
  if (!comp.ok) {
    showBanner(comp.error || 'Failed to replace selection with macro.', false);
    return;
  }
  if (inp) inp.value = '';
  clearBlockSelection();
  saveProgress();
  if (workspace) workspace.markDirty();
  showBanner(`Created macro @${created.name}() (${ops.length}L)!`, true);
  renderAll();
}

function findMacroByName(name) {
  if (!libUi || typeof libUi.getEntries !== 'function') return null;
  return libUi.getEntries().find((e) => e.kind === 2 && e.name === name) || null;
}

function syncBlocksFromWasm() {
  if (!ex) return;
  const n = ex.rf_prog_len();
  droneBlocks = [];
  for (let i = 0; i < n; i++) {
    droneBlocks.push({
      kind: 'op',
      op: ex.rf_instr_op(i),
      rd: ex.rf_instr_rd(i),
      rs1: ex.rf_instr_rs1(i),
      rs2: ex.rf_instr_rs2(i),
      imm: ex.rf_instr_imm(i),
      _flatStart: i,
      _flatLen: 1,
    });
  }
}

function expandDroneBlocksPreview(blocks = droneBlocks) {
  const flat = [];
  for (const b of blocks) {
    b._flatStart = flat.length;
    if (b.kind === 'macro') {
      const entry = findMacroByName(b.name);
      const ops = entry && Array.isArray(entry.ops) ? entry.ops : [];
      b._missing = !entry;
      b._flatLen = ops.length;
      for (const op of ops) {
        flat.push({
          op: op.op | 0,
          rd: (op.rd || 0) | 0,
          rs1: (op.rs1 || 0) | 0,
          rs2: (op.rs2 || 0) | 0,
          imm: (op.imm || 0) | 0,
        });
      }
    } else {
      b._flatLen = 1;
      flat.push({
        op: b.op | 0,
        rd: (b.rd || 0) | 0,
        rs1: (b.rs1 || 0) | 0,
        rs2: (b.rs2 || 0) | 0,
        imm: (b.imm || 0) | 0,
      });
    }
  }
  return flat;
}

function compileDroneBlocksToWasm(candidateBlocks = droneBlocks) {
  if (!ex) return { ok: false, error: 'WASM not ready' };
  const flat = expandDroneBlocksPreview(candidateBlocks);
  const cap = ex.rf_line_cap ? ex.rf_line_cap() : 64;
  if (flat.length > cap) {
    return { ok: false, error: `Expanded program exceeds ${cap}-line cap (${flat.length}/${cap}).` };
  }
  for (const ins of flat) {
    if (ex.rf_op_unlocked && !ex.rf_op_unlocked(ins.op, ins.rs1, ins.imm)) {
      return { ok: false, error: `${OPS[ins.op] || 'Instruction'} is locked at this tier — repair later hardware stages to unlock it.` };
    }
  }
  droneBlocks = candidateBlocks;
  ex.rf_clear();
  for (let i = 0; i < flat.length; i++) {
    const ins = flat[i];
    ex.rf_insert(i, ins.op, ins.rd, ins.rs1, ins.rs2, ins.imm);
  }
  if (typeof ex.rf_ulib_link_main === 'function') ex.rf_ulib_link_main();
  applyDroneProgramState();
  return { ok: true, flatLen: flat.length };
}

function ensureBlocksSynced() {
  const flat = expandDroneBlocksPreview(droneBlocks);
  const n = ex ? ex.rf_prog_len() : 0;
  if (flat.length !== n) {
    syncBlocksFromWasm();
  }
}

/* Drone mining feeds the shared single-currency Byte bank */
function stepDroneTick(nowTs = performance.now(), isManualStep = false) {
  const pcBefore = ex.rf_pc() >>> 0;
  const idxBefore = pcBefore >> 2;
  const hasInsn = pcBefore < 256 && idxBefore < ex.rf_prog_len();
  const op = hasInsn ? ex.rf_instr_op(idxBefore) : -1;
  const rd = hasInsn ? ex.rf_instr_rd(idxBefore) : 0;
  const rs1 = hasInsn ? ex.rf_instr_rs1(idxBefore) : 0;
  const imm = hasInsn ? ex.rf_instr_imm(idxBefore) : 0;
  if (hasInsn) {
    recordRegHint(op, rd, rs1, imm);
  }
  const w = ex.rf_w();
  const x0 = ex.rf_drone_x(), y0 = ex.rf_drone_y();
  const cell0 = y0 * w + x0;
  const ore0 = ex.rf_cell_ore(cell0);
  const dud0 = ex.rf_dud_hits ? ex.rf_dud_hits() : 0;
  const bumps0 = ex.rf_glitch_bumps ? ex.rf_glitch_bumps() : 0;
  const before = ex.rf_bank_power() >>> 0;
  const st = ex.rf_step();
  droneStepCount++;
  const after = ex.rf_bank_power() >>> 0;
  if (ex.rf_cycle_cleared && ex.rf_cycle_cleared()) {
    const payout = ex.rf_last_cycle_payout ? ex.rf_last_cycle_payout() : 0;
    const eff = ex.rf_last_cycle_eff ? ex.rf_last_cycle_eff() : 100;
    const cTicks = ex.rf_last_cycle_ticks ? ex.rf_last_cycle_ticks() : 0;
    const cNum = Math.max(1, (ex.rf_cycle_num ? ex.rf_cycle_num() : 2) - 1);
    cycleClearAnim = { startTs: nowTs, payout, eff, ticks: cTicks, num: cNum };
    cycleClearHoldUntil = nowTs + 1500;
    cycleClearAutoStop = true;
    triggerBotAnim(5, 2000, nowTs);
    showBanner(`✅ Full Refresh #${cNum}! ${eff}% eff (${cTicks}t) → +${payout} B · All tiles active — bot paused`, true);
  }
  const x1 = ex.rf_drone_x(), y1 = ex.rf_drone_y();
  const dud1 = ex.rf_dud_hits ? ex.rf_dud_hits() : 0;
  const bumps1 = ex.rf_glitch_bumps ? ex.rf_glitch_bumps() : 0;
  lastStepWasVerb = hasInsn && (isVerbInsn(op, rs1, imm) || x1 !== x0 || y1 !== y0 || dud1 > dud0 || bumps1 > bumps0);
  if (hasInsn) {
    const cell1 = y1 * w + x1;
    const ttl1 = ex.rf_cell_ttl(cell1);
    const pcAfter = ex.rf_pc() >>> 0;
    const rdVal = rd > 0 ? (ex.rf_reg(rd) >>> 0) : 0;
    recordStepAnimation({
      op, rd, rs1, imm, pcBefore, pcAfter,
      x0, y0, x1, y1, ore0, ttl1,
      dudHit: dud1 > dud0,
      bumped: bumps1 > bumps0,
      rdVal,
    }, nowTs, isManualStep);
    if (!running) ensureAnimPump();
  }
  if (after > before && ex.mt_w_add_bytes) {
    const earned = after - before;
    ex.mt_w_add_bytes(earned);
    queueServerBytesEarn(earned);
    if (memTree) memTree.syncExternalBytes(false);
  }
  return st;
}

function activeQuestIdx() {
  const m = ex.rf_quest_mask();
  for (let i = 0; i < QUESTS.length; i++) if (!((m >> i) & 1)) return i;
  return QUESTS.length - 1;
}

function isArm64() {
  return !!(ex && ex.rf_arm64_unlocked() && ex.rf_arch_mode() === 1);
}

function regName(r) {
  if (isArm64()) return ARM64_REG_NAME[r] || ('x' + r);
  return REG_NAME[r] || ('x' + r);
}

let isResettingRun = false;

function saveProgress() {
  if (isResettingRun) return;
  try {
    const wc = ex.rf_save_words_count();
    const words = [];
    for (let i = 0; i < wc; i++) words.push(ex.rf_save_word(i) >>> 0);
    const prog = [];
    const n = ex.rf_prog_len();
    for (let i = 0; i < n; i++) {
      prog.push([ex.rf_instr_op(i), ex.rf_instr_rd(i), ex.rf_instr_rs1(i), ex.rf_instr_rs2(i), ex.rf_instr_imm(i)]);
    }
    const blocks = droneBlocks.map((b) => (b.kind === 'macro'
      ? { kind: 'macro', name: b.name }
      : { kind: 'op', op: b.op, rd: b.rd, rs1: b.rs1, rs2: b.rs2, imm: b.imm }));
    saveKey(STORAGE_KEY, { words, prog, blocks, paused: userPaused, savedAt: Date.now() });
    queueCloudSave();
    scheduleAutoSnapshotCheck();
  } catch {}
}

function loadProgress() {
  try {
    const obj = loadKey(STORAGE_KEY);
    if (!obj) return;
    const wc = ex.rf_save_words_count();
    if (obj && Array.isArray(obj.words) && obj.words.length >= wc) {
      for (let i = 0; i < wc; i++) ex.rf_load_stage(i, obj.words[i] >>> 0);
      ex.rf_load_commit();
    }
    if (obj && Array.isArray(obj.blocks) && obj.blocks.length > 0) {
      droneBlocks = obj.blocks.map((b) => (b && b.kind === 'macro'
        ? { kind: 'macro', name: String(b.name || ''), expanded: false }
        : { kind: 'op', op: b.op | 0, rd: b.rd | 0, rs1: b.rs1 | 0, rs2: b.rs2 | 0, imm: b.imm | 0 }));
      const flat = expandDroneBlocksPreview(droneBlocks);
      if (flat.length > 0) {
        ex.rf_clear();
        for (let i = 0; i < flat.length; i++) {
          const ins = flat[i];
          ex.rf_insert(i, ins.op, ins.rd, ins.rs1, ins.rs2, ins.imm);
        }
      }
    } else if (obj && Array.isArray(obj.prog) && obj.prog.length > 0) {
      ex.rf_clear();
      for (const ins of obj.prog) {
        if (Array.isArray(ins) && ins.length === 5) {
          ex.rf_insert(ex.rf_prog_len(), ins[0], ins[1], ins[2], ins[3], ins[4]);
        }
      }
      syncBlocksFromWasm();
    }
    if (obj && typeof obj.paused === 'boolean') {
      userPaused = obj.paused;
    }
  } catch {}
}

const LOCAL_HIST_KEY = 'burnout_code_history_local_v1';
let lastSnapLineCount = -1;
let lastSnapSig = '';
let autoSnapTimer = 0;

function readCurrentProgramPayload() {
  const prog = [];
  const n = ex.rf_prog_len();
  for (let i = 0; i < n; i++) {
    prog.push([ex.rf_instr_op(i), ex.rf_instr_rd(i), ex.rf_instr_rs1(i), ex.rf_instr_rs2(i), ex.rf_instr_imm(i)]);
  }
  const blocks = droneBlocks.map((b) => (b.kind === 'macro'
    ? { kind: 'macro', name: b.name }
    : { kind: 'op', op: b.op, rd: b.rd, rs1: b.rs1, rs2: b.rs2, imm: b.imm }));
  const previewLines = [];
  for (let i = 0; i < Math.min(n, 3); i++) {
    try { previewLines.push(core.s('rf_fmt_instr', i, 0)); } catch {}
  }
  const preview = previewLines.join(' ; ') + (n > 3 ? ` (+${n - 3} more)` : '');
  const sig = JSON.stringify(prog);
  return { prog, blocks, line_count: n, preview, sig };
}

function loadLocalCodeHistory() {
  try {
    const raw = localStorage.getItem(LOCAL_HIST_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function saveLocalCodeHistory(arr) {
  try { localStorage.setItem(LOCAL_HIST_KEY, JSON.stringify(arr.slice(0, 30))); } catch {}
}

async function captureCodeSnapshot(label = '', { force = false, pinned = false } = {}) {
  try {
    const cur = readCurrentProgramPayload();
    if (cur.line_count === 0) return null;
    if (!force && cur.sig === lastSnapSig) return null;
    if (!force && cur.line_count < 4) return null;
    lastSnapSig = cur.sig;
    lastSnapLineCount = cur.line_count;
    const snapReq = {
      game_id: 'refresh',
      label: String(label || '').slice(0, 80),
      line_count: cur.line_count,
      preview: cur.preview.slice(0, 220),
      prog: cur.prog,
      blocks: cur.blocks,
      pinned: Boolean(pinned),
    };
    if (getCloudUser()) {
      const saved = await saveCodeSnapshot(snapReq);
      if (saved) return saved;
    }
    const localList = loadLocalCodeHistory();
    const filtered = localList.filter((it) => JSON.stringify(it.prog) !== cur.sig);
    const localItem = {
      id: 'local_' + Date.now(),
      ...snapReq,
      device_label: 'Local',
      created_at: Date.now(),
    };
    filtered.unshift(localItem);
    saveLocalCodeHistory(filtered);
    return localItem;
  } catch {
    return null;
  }
}

function scheduleAutoSnapshotCheck() {
  try {
    const n = ex.rf_prog_len();
    if (n < 4) return;
    if (lastSnapLineCount >= 0 && Math.abs(n - lastSnapLineCount) < 3) return;
    if (autoSnapTimer) clearTimeout(autoSnapTimer);
    autoSnapTimer = setTimeout(() => {
      autoSnapTimer = 0;
      captureCodeSnapshot('Auto snapshot');
    }, 6000);
  } catch {}
}

function restoreCodeSnapshot(snap) {
  if (!snap) return;
  if (ex.rf_prog_len() >= 4) captureCodeSnapshot('Before Restore', { force: true });
  stopRun();
  if (Array.isArray(snap.blocks) && snap.blocks.length > 0) {
    droneBlocks = snap.blocks.map((b) => (b && b.kind === 'macro'
      ? { kind: 'macro', name: String(b.name || ''), expanded: false }
      : { kind: 'op', op: b.op | 0, rd: b.rd | 0, rs1: b.rs1 | 0, rs2: b.rs2 | 0, imm: b.imm | 0 }));
    compileDroneBlocksToWasm(droneBlocks);
  } else if (Array.isArray(snap.prog) && snap.prog.length > 0) {
    ex.rf_clear();
    for (const ins of snap.prog) {
      if (Array.isArray(ins) && ins.length === 5) {
        ex.rf_insert(ex.rf_prog_len(), ins[0], ins[1], ins[2], ins[3], ins[4]);
      }
    }
    syncBlocksFromWasm();
  }
  saveProgress();
  if (workspace) workspace.markDirty();
  renderAll();
  showBanner(`Restored snapshot (${snap.line_count || ex.rf_prog_len()} lines)!`, true);
}

async function renderHistoryModal() {
  const listEl = $('rf-hist-list');
  const statusEl = $('rf-hist-status');
  if (!listEl) return;
  listEl.replaceChildren();
  if (statusEl) statusEl.textContent = 'Loading snapshots…';
  let snaps = null;
  const signedIn = Boolean(getCloudUser());
  if (signedIn) {
    snaps = await listCodeHistory('refresh');
  }
  const isCloud = Array.isArray(snaps);
  if (!isCloud) snaps = loadLocalCodeHistory();
  if (statusEl) {
    statusEl.textContent = isCloud
      ? `${snaps.length} cloud snapshot(s) in MySQL — auto-saved on large edits, Clear, and Apply.`
      : `${snaps.length} local snapshot(s) (sign in to sync history across devices).`;
  }
  if (!snaps.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'No snapshots yet. Click “＋ Save Snapshot” or make a large edit (≥4 lines).';
    listEl.appendChild(empty);
    return;
  }
  for (const snap of snaps) {
    const item = document.createElement('div');
    item.className = 'rf-hist-item' + (snap.pinned ? ' is-pinned' : '');
    const top = document.createElement('div');
    top.className = 'rf-hist-top';

    const title = document.createElement('span');
    title.className = 'rf-hist-title';
    title.textContent = (snap.pinned ? '📌 ' : '') + (snap.label || `Snapshot (${snap.line_count} lines)`);

    const meta = document.createElement('span');
    meta.className = 'rf-hist-meta mono';
    const dt = snap.created_at ? new Date(snap.created_at).toLocaleString() : '';
    const dev = snap.device_label ? ` · ${snap.device_label}` : '';
    meta.textContent = `${snap.line_count}L${dev} · ${dt}`;
    top.append(title, meta);

    const prev = document.createElement('pre');
    prev.className = 'rf-hist-preview mono';
    prev.textContent = snap.preview || `${snap.line_count} instruction(s)`;

    const acts = document.createElement('div');
    acts.className = 'rf-hist-actions';

    const btnRestore = document.createElement('button');
    btnRestore.type = 'button';
    btnRestore.className = 'rf-btn rf-primary rf-btn-xs';
    btnRestore.textContent = '↺ Restore';
    btnRestore.addEventListener('click', () => {
      restoreCodeSnapshot(snap);
      const modal = $('rf-history-modal');
      if (modal) modal.hidden = true;
    });

    const btnRename = document.createElement('button');
    btnRename.type = 'button';
    btnRename.className = 'rf-btn rf-btn-xs';
    btnRename.textContent = '✎ Rename';
    btnRename.addEventListener('click', async () => {
      const next = window.prompt('Snapshot label:', snap.label || '');
      if (next === null) return;
      if (isCloud) {
        await updateCodeSnapshot(snap.id, { label: next });
      } else {
        const arr = loadLocalCodeHistory().map((x) => (x.id === snap.id ? { ...x, label: next } : x));
        saveLocalCodeHistory(arr);
      }
      renderHistoryModal();
    });

    const btnPin = document.createElement('button');
    btnPin.type = 'button';
    btnPin.className = 'rf-btn rf-btn-xs';
    btnPin.textContent = snap.pinned ? 'Unpin' : '📌 Pin';
    btnPin.addEventListener('click', async () => {
      const nextPin = !snap.pinned;
      if (isCloud) {
        await updateCodeSnapshot(snap.id, { pinned: nextPin });
      } else {
        const arr = loadLocalCodeHistory().map((x) => (x.id === snap.id ? { ...x, pinned: nextPin } : x));
        saveLocalCodeHistory(arr);
      }
      renderHistoryModal();
    });

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'rf-btn rf-danger rf-btn-xs';
    btnDel.textContent = '🗑 Delete';
    btnDel.addEventListener('click', async () => {
      if (isCloud) {
        await deleteCodeSnapshot(snap.id);
      } else {
        const arr = loadLocalCodeHistory().filter((x) => x.id !== snap.id);
        saveLocalCodeHistory(arr);
      }
      renderHistoryModal();
    });

    acts.append(btnRestore, btnRename, btnPin, btnDel);
    item.append(top, prev, acts);
    listEl.appendChild(item);
  }
}

function toggleFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement) {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
  } else if (el.requestFullscreen) {
    el.requestFullscreen().catch(() => {});
  }
}

function makeToolbarIcon(kind) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'nk-ic');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (kind === 'pause') {
    for (const x of ['6', '14']) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', x);
      r.setAttribute('y', '5');
      r.setAttribute('width', '4');
      r.setAttribute('height', '14');
      r.setAttribute('fill', 'currentColor');
      svg.appendChild(r);
    }
  } else if (kind === 'apply') {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M13 2L4 14h7l-1 8 9-12h-7l1-8z');
    p.setAttribute('fill', 'currentColor');
    svg.appendChild(p);
  } else {
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', '6,4 20,12 6,20');
    poly.setAttribute('fill', 'currentColor');
    svg.appendChild(poly);
  }
  return svg;
}

function getStageTheme() {
  const isDark = document.documentElement.dataset.theme === 'nuklear';
  const cs = getComputedStyle(document.documentElement);
  const v = (name, fb) => (cs.getPropertyValue(name) || '').trim() || fb;
  return {
    isDark,
    bg: v('--nk-stage-bg', isDark ? '#262b30' : '#ece7df'),
    grid: v('--nk-stage-grid', isDark ? 'rgba(176, 192, 208, 0.08)' : 'rgba(60, 52, 42, 0.09)'),
    die: v('--nk-stage-die', isDark ? '#1e2226' : '#f7f4ee'),
    dieBorder: v('--nk-stage-die-border', isDark ? '#3e454d' : '#b7aea1'),
    cellOff: v('--nk-stage-cell-off', isDark ? '#2b3138' : '#e1dad0'),
    cellBorder: v('--nk-stage-cell-border', isDark ? '#454e57' : '#b4ab9e'),
    ink: v('--nk-stage-ink', isDark ? '#d9dde2' : '#262522'),
    inkDim: v('--nk-stage-ink-dim', isDark ? '#8c96a1' : '#656058'),
    accent: v('--nk-accent', isDark ? '#2e5d84' : '#5685c4'),
  };
}

function syncRunButton() {
  const btn = $('rf-run');
  if (!btn) return;
  if (dirty) {
    btn.replaceChildren(makeToolbarIcon('apply'), h('span', null, 'Apply'));
    btn.title = 'Apply changes (Enter)';
    btn.setAttribute('aria-label', 'Apply changes');
    btn.className = 'rf-btn rf-accent rf-tb-run';
  } else if (running) {
    btn.replaceChildren(makeToolbarIcon('pause'), h('span', null, 'Pause'));
    btn.title = 'Pause (Enter)';
    btn.setAttribute('aria-label', 'Pause');
    btn.className = 'rf-btn rf-primary rf-tb-run';
  } else {
    btn.replaceChildren(makeToolbarIcon('run'), h('span', null, 'Run'));
    btn.title = 'Run (Enter)';
    btn.setAttribute('aria-label', 'Run');
    btn.className = 'rf-btn rf-primary rf-tb-run';
  }
}

function stopRun() {
  running = false;
  if (music) music.setRunning(false);
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  if (workspace && workspace.getUi().ghost) workspace.setUi({ ghost: false });
  syncRunButton();
}

function startRun() {
  if (dirty) {
    applyDroneProgramState();
    saveProgress();
  }
  if (ex.rf_run_len() === 0) {
    showBanner('Tap "+ Op" to add instructions, then tap ⚡ Apply.', false);
    return;
  }
  if (ex.rf_status() !== 0) { ex.rf_farm_apply(); droneStepCount = 0; }
  if (ex.rf_field_tier && ex.rf_field_tier() >= 8 && ex.rf_spi_unlocked && ex.rf_spi_unlocked() &&
      ex.rf_recon_phase && ex.rf_recon_phase() === 0 && ex.rf_recon_start) {
    ex.rf_recon_start();
  }
  cycleClearAutoStop = false;
  cycleClearHoldUntil = 0;
  running = true;
  if (music) music.setRunning(true);
  lastStepAt = 0;
  if (workspace) {
    const curUi = workspace.getUi();
    if (curUi.screen === 'PLAY') {
      workspace.setUi({ sheet: curUi.sheet === 'FULL' ? 'PEEK' : curUi.sheet, ghost: true });
    }
  }
  syncRunButton();
  if (!rafId) rafId = requestAnimationFrame(runLoop);
}

function capturePopup(ts) {
  const k = ex.rf_ev_kind();
  if (!k) return;
  const val = ex.rf_ev_val();
  const cell = ex.rf_ev_cell();
  let txt = '', color = '#FACC15';
  if (k === 1) { txt = `★+${val}`; color = '#FDE047'; }
  else if (k === 2) { txt = `✕${val}`; color = '#FB7185'; }
  else if (k === 3) { txt = `∞+${val}`; color = '#4ADE80'; }
  else if (k === 4) { txt = '⚡×1.5!'; color = '#22D3EE'; }
  else if (k === 5) { txt = `C1 +${val}`; color = '#38BDF8'; }
  else if (k === 6) { txt = `NEON +${val}`; color = '#C084FC'; }
  if (txt) {
    popups.push({ cell, txt, color, startTs: ts });
    if (popups.length > 12) popups.shift();
  }
}

function runLoop(ts) {
  if (!running) { rafId = 0; return; }
  if (cycleClearHoldUntil && ts < cycleClearHoldUntil) {
    renderCanvas(ts);
    rafId = requestAnimationFrame(runLoop);
    return;
  }
  const inRom = ex.rf_pc() >= 256;
  const spdLv = ex.rf_upg_level(0);
  const mult = 1 + spdLv * 0.75;
  const baseMs = 240 / mult;
  const interval = inRom ? 16 : (fast ? Math.max(14, Math.floor(baseMs / 4)) : baseMs);
  if (!lastStepAt || ts - lastStepAt >= interval) {
    lastStepAt = ts;
    const verbsPerBeat = inRom ? 16 : ((fast && spdLv >= 2) ? 2 : 1);
    const maxCpuTicksPerBeat = inRom ? 16 : (verbsPerBeat * 32);
    let st = 0;
    let verbsDone = 0;
    let cpuTicks = 0;
    for (let k = 0; k < maxCpuTicksPerBeat; k++) {
      st = stepDroneTick(ts, false);
      cpuTicks++;
      capturePopup(ts);
      const wdir = ex.rf_last_wrap();
      if (wdir) wrapAnim = { dir: wdir, startTs: ts };
      const qDone = ex.rf_last_quest_done();
      if (qDone) {
        const q = QUESTS[qDone - 1];
        hintLevel = 0;
        if (lockin) lockin.trigger(typeof ex.rf_row_mask === 'function' ? ex.rf_row_mask(ex.rf_drone_y()) : 0, ex.rf_run_len(), { squashEl: $('rf-canvas').parentElement, regEl: $('rf-canvas').parentElement, codeEl: $('rf-prog') });
        const detailNote = showDetails ? (' ' + LATCH_DETAIL) : '';
        showBanner(`★ Quest done: ${q.name} (+${q.reward} B)!${detailNote}`, true);
        saveProgress();
        if (memTree) memTree.syncExternalBytes(true);
      }
      if (st !== 0) break;
      if (cycleClearHoldUntil && ts < cycleClearHoldUntil) break;
      if (inRom && ex.rf_pc() < 256) break;
      if (!inRom && lastStepWasVerb) {
        verbsDone++;
        if (verbsDone >= verbsPerBeat) break;
      }
    }
    const ticksPerFrame = cpuTicks;
    if (music) music.drainFromWasm(ex, true, (1000 / Math.max(14, interval)) * ticksPerFrame);
    if (ts - lastSaveAt > 4000) {
      lastSaveAt = ts;
      saveProgress();
      if (memTree) memTree.syncExternalBytes(true);
    }
    renderAll(ts);
    if (cycleClearAutoStop) {
      cycleClearAutoStop = false;
      cycleClearHoldUntil = 0;
      stopRun();
      ensureAnimPump();
      saveProgress();
      if (memTree) memTree.syncExternalBytes(true);
      return;
    }
    if (st !== 0) {
      stopRun();
      saveProgress();
      if (memTree) memTree.syncExternalBytes(true);
      handleStopStatus(st);
      return;
    }
  } else if (hasActiveCanvasAnim(ts)) {
    renderCanvas(ts);
  }
  rafId = requestAnimationFrame(runLoop);
}

function handleStopStatus(st) {
  if (st === 3) {
    showBanner('Capacitor empty — paused (no fail, banked B is safe!). Tap ▶ Run to recharge.', false);
  } else if (st === 2) {
    if (ex.rf_op_unlocked(11, 0, 0)) {
      showBanner('Program reached the end. Add a j loop to keep repairing continuously, or tap ▶ Run.', false);
    } else {
      showBanner('Program finished (+B earned). Tap ▶ Run again, or open 📘 Learn and 🗺 Map to repair the next region.', false);
    }
  }
}

function makeDismissBtn(targetEl, label = 'Dismiss') {
  const btn = h('button', 'rf-dismiss-btn', '✕');
  btn.type = 'button';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.addEventListener('click', () => { targetEl.hidden = true; });
  return btn;
}

function showBanner(msg, isWin) {
  const b = $('rf-banner');
  b.className = 'rf-banner' + (isWin ? ' is-win' : '');
  if (!msg) {
    b.replaceChildren();
    b.hidden = true;
    return;
  }
  b.replaceChildren(
    h('span', 'rf-banner-txt', msg),
    makeDismissBtn(b, 'Dismiss banner'),
  );
  b.hidden = false;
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
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const cw = Math.max(260, Math.round(canvasCssW || canvas.clientWidth || 320));
  const ch = Math.max(160, Math.round(canvasCssH || canvas.clientHeight || 200));
  const bw = Math.min(3840, Math.round(cw * dpr));
  const bh = Math.min(2160, Math.round(ch * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const sx = bw / cw, sy = bh / ch;
  const ctx = canvas.getContext('2d');
  const neon = !!ex.rf_neon_get();
  const st = getStageTheme();
  ctx.save();
  ctx.scale(sx, sy);
  ctx.fillStyle = st.bg;
  ctx.fillRect(0, 0, cw, ch);

  const w = ex.rf_w(), hh = ex.rf_h();
  const isDesktop = window.innerWidth >= 900;
  let visBottom = ch;
  if (!isDesktop) {
    const sheetEl = $('rf-screen-play');
    if (sheetEl && !sheetEl.hidden) {
      const cr = canvas.getBoundingClientRect();
      const sr = sheetEl.getBoundingClientRect();
      const relTop = sr.top - cr.top;
      if (relTop > 72 && relTop < ch) visBottom = relTop;
    }
  }
  const gap = w >= 8 ? 4 : 8;
  const pad = w >= 8 ? 16 : 24;
  const availH = isDesktop ? Math.max(180, ch - 64) : Math.max(88, visBottom - 44);
  const cellW = Math.min(84, Math.max(20, Math.floor((cw - pad * 2 - gap * (w - 1)) / w)));
  const cellH = Math.min(84, Math.max(20, Math.floor((availH - pad - gap * (hh - 1)) / hh)));
  const side = Math.min(cellW, cellH);
  const rad = Math.min(11, Math.max(5, Math.floor(side * 0.22)));
  const gridW = side * w + gap * (w - 1);
  const gridH = side * hh + gap * (hh - 1);
  const startX = Math.floor((cw - gridW) / 2);
  const startY = Math.floor((visBottom - gridH) / 2) + 7;
  if (workspace) workspace.setBoardMetrics({ cw, ch, startX, startY, side, gap, w, h: hh });

  const cam = workspace ? workspace.getCamera() : { x: 0, y: 0, zoom: 1, selectedTile: null, followBot: false, isDragging: false };
  // Comfort-deadzone, board-clamped, dt-smoothed robot camera follow (zero micro-jitter or wraparound whip)
  camFollowEasing = false;
  if (cam.followBot && !cam.isDragging) {
    const z = cam.zoom;
    const bx = ex.rf_drone_x();
    const by = ex.rf_drone_y();
    const robotWx = startX + bx * (side + gap) + side / 2;
    const robotWy = startY + by * (side + gap) + side / 2;

    // Robot position on screen under current camera
    const screenX = cw / 2 + cam.x + (robotWx - cw / 2) * z;
    const screenY = ch / 2 + cam.y + (robotWy - ch / 2) * z;

    // Generous inner deadzone: camera stays completely still while bot is inside central window
    const marginX = Math.max(48, cw * 0.26);
    const marginY = Math.max(44, visBottom * 0.27);
    let targetCamX = cam.x;
    let targetCamY = cam.y;
    if (screenX < marginX) targetCamX += (marginX - screenX);
    else if (screenX > cw - marginX) targetCamX -= (screenX - (cw - marginX));
    if (screenY < marginY) targetCamY += (marginY - screenY);
    else if (screenY > visBottom - marginY) targetCamY -= (screenY - (visBottom - marginY));

    // Clamp strictly to board bounds so camera never pans into empty void past the edges
    const boardCenterX = startX + gridW / 2;
    const boardCenterY = startY + gridH / 2;
    const halfBW = (gridW * z) / 2 + 24;
    const halfBH = (gridH * z) / 2 + 24;
    const baseCenterCamX = (cw / 2 - boardCenterX) * z;
    const baseCenterCamY = (visBottom / 2 - ch / 2) + (ch / 2 - boardCenterY) * z;
    const maxPanX = Math.max(0, halfBW - cw / 2);
    const maxPanY = Math.max(0, halfBH - visBottom / 2);
    targetCamX = Math.max(baseCenterCamX - maxPanX, Math.min(baseCenterCamX + maxPanX, targetCamX));
    targetCamY = Math.max(baseCenterCamY - maxPanY, Math.min(baseCenterCamY + maxPanY, targetCamY));

    const dtSec = Math.min(0.05, Math.max(0.008, (nowTs - (renderCanvas._lastCamTs || nowTs - 16)) / 1000));
    renderCanvas._lastCamTs = nowTs;
    const ddx = targetCamX - cam.x;
    const ddy = targetCamY - cam.y;
    const dist = Math.hypot(ddx, ddy);
    if (dist > 0.75) {
      const alpha = 1 - Math.exp(-5.0 * dtSec); // smooth, framerate-independent glide
      let stepX = ddx * alpha;
      let stepY = ddy * alpha;
      const stepLen = Math.hypot(stepX, stepY);
      const maxStep = 820 * dtSec; // cap wraparound speed so screen never whips
      if (stepLen > maxStep) {
        const sc = maxStep / stepLen;
        stepX *= sc;
        stepY *= sc;
      }
      cam.x += stepX;
      cam.y += stepY;
      camFollowEasing = true;
      if (!running) ensureAnimPump();
    } else if (dist > 0.05) {
      cam.x = targetCamX;
      cam.y = targetCamY;
    }
  } else {
    renderCanvas._lastCamTs = nowTs;
  }

  // Subtle spatial blueprint grid that pans & zooms with the 2D board
  ctx.save();
  const bgStep = Math.max(16, Math.round(36 * cam.zoom));
  const offX = (((cw / 2 + cam.x) % bgStep) + bgStep) % bgStep;
  const offY = (((ch / 2 + cam.y) % bgStep) + bgStep) % bgStep;
  ctx.strokeStyle = st.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = offX; gx < cw; gx += bgStep) { ctx.moveTo(gx, 0); ctx.lineTo(gx, ch); }
  for (let gy = offY; gy < ch; gy += bgStep) { ctx.moveTo(0, gy); ctx.lineTo(cw, gy); }
  ctx.stroke();
  ctx.restore();

  // Apply 2D camera transform
  ctx.save();
  ctx.translate(cw / 2 + cam.x, ch / 2 + cam.y);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cw / 2, -ch / 2);

  // Flat Nuklear DRAM die tray matching active chrome
  const trayPad = w >= 8 ? 10 : 14;
  ctx.save();
  ctx.fillStyle = st.die;
  ctx.fillRect(startX - trayPad, startY - trayPad - 14, gridW + trayPad * 2, gridH + trayPad * 2 + 14);
  ctx.strokeStyle = st.dieBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(startX - trayPad + 0.5, startY - trayPad - 13.5, gridW + trayPad * 2 - 1, gridH + trayPad * 2 + 13);
  ctx.fillStyle = st.inkDim;
  ctx.font = '700 10px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`DRAM BANK · ${w}×${hh}`, startX - trayPad + 7, startY - trayPad - 10);
  ctx.restore();

  /* Dynamic Vein Event backdrop (Surge row highlight / Brownout vignette) */
  const evKind = ex.rf_event_kind();
  if (evKind === 1) {
    const sy = startY + ex.rf_event_row() * (side + gap) - 3;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.20)';
    ctx.beginPath();
    ctx.roundRect(startX - 5, sy, gridW + 10, side + 6, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (evKind === 2) {
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, cw - 4, ch - 4);
  }

  /* Pass 1: Outer bloom halo (soft tint on pastel, additive glow on nuklear dark) */
  ctx.save();
  ctx.globalCompositeOperation = st.isDark ? 'lighter' : 'source-over';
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
      const baseMul = st.isDark ? (neon ? 0.52 : 0.42) : (neon ? 0.30 : 0.22);
      const a = (alpha255 / 255) * baseMul + (pulse / 255) * 0.12;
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
      const isGlitch = ex.rf_glitch_at && ex.rf_glitch_at(idx);

      const tileCol = Math.max(0, Math.min(6, oreId));
      if (isGlitch) {
        if (!drawTileSprite(ctx, cx, cy, side, 7, 0, 1)) {
          ctx.save();
          ctx.fillStyle = '#2A0826';
          ctx.strokeStyle = '#E879F9';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(cx, cy, side, side, rad);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx + 4, cy + side - 4); ctx.lineTo(cx + side - 4, cy + 4);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.fillStyle = '#F0ABFC';
        ctx.shadowColor = 'rgba(5,6,11,0.9)';
        ctx.shadowBlur = 4;
        ctx.font = `800 ${Math.max(11, Math.round(side * 0.36))}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⚠', cx + side / 2, cy + side / 2);
        ctx.restore();
      } else if (ttl > 0) {
        const lum = Math.max(0.28, alpha255 / 255);
        if (tilesImgReady) {
          drawTileSprite(ctx, cx, cy, side, tileCol, 0, 1);
          drawTileSprite(ctx, cx, cy, side, tileCol, 1, lum);
          if (pulse > 0) {
            ctx.save();
            ctx.strokeStyle = `rgba(255, 232, 120, ${(0.35 + (pulse / 255) * 0.5).toFixed(2)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(cx + 1, cy + 1, side - 2, side - 2, rad);
            ctx.stroke();
            ctx.restore();
          }
        } else {
          const col = pulse > 0 ? mixRgb(ore.rgb, [255, 220, 80], 0.35 + (pulse / 255) * 0.25) : ore.rgb;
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
        }

        const bw = Math.max(2, Math.round((side - 8) * frac));
        ctx.fillStyle = 'rgba(5,6,11,0.55)';
        ctx.fillRect(cx + 4, cy + side - 5, side - 8, 2.5);
        ctx.fillStyle = rgbStr(WHITE, 0.9);
        ctx.fillRect(cx + 4, cy + side - 5, bw, 2.5);
      } else {
        if (!drawTileSprite(ctx, cx, cy, side, tileCol, 0, 1)) {
          ctx.fillStyle = oreId === 6 ? (st.isDark ? '#3a1f24' : '#f1d6d4') : st.cellOff;
          ctx.strokeStyle = oreId === 0 ? st.cellBorder : rgbStr(ore.rgb, st.isDark ? 0.55 : 0.65);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(cx, cy, side, side, rad);
          ctx.fill();
          ctx.stroke();
        }

        if (oreId === 1 && ex.rf_cell_hits(idx) > 0) {
          ctx.fillStyle = rgbStr(ore.rgb, 0.95);
          ctx.beginPath();
          ctx.arc(cx + side * 0.5, cy + side - 6, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (ore.glyph) {
        ctx.fillStyle = ttl > 0 ? 'rgba(5,6,11,0.82)' : rgbStr(ore.rgb, 0.85);
        ctx.font = `700 ${Math.max(9, Math.round(side * 0.28))}px -apple-system, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(ore.glyph, cx + side - 4, cy + 3);
      }
    }
  }

  /* Pass 2.5: Glowing neon tether arcs for active ∞ Linked cells */
  if (w >= 2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
    ctx.shadowColor = '#22C55E';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2;
    for (let y = 0; y < hh; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (ex.rf_cell_ore(idx) !== 3 || ex.rf_cell_ttl(idx) <= 0) continue;
        const lx = (x + w - 1) & (w - 1);
        const rx = (x + 1) & (w - 1);
        if (ex.rf_cell_ttl(y * w + lx) > 0 && ex.rf_cell_ttl(y * w + rx) > 0) {
          const midX = startX + x * (side + gap) + side / 2;
          const midY = startY + y * (side + gap) + side / 2;
          if (x > 0) {
            const leftX = startX + lx * (side + gap) + side / 2;
            ctx.beginPath();
            ctx.moveTo(leftX, midY);
            ctx.quadraticCurveTo((leftX + midX) / 2, midY - side * 0.25, midX, midY);
            ctx.stroke();
          }
          if (x + 1 < w) {
            const rightX = startX + rx * (side + gap) + side / 2;
            ctx.beginPath();
            ctx.moveTo(midX, midY);
            ctx.quadraticCurveTo((midX + rightX) / 2, midY - side * 0.25, rightX, midY);
            ctx.stroke();
          }
        }
      }
    }
    ctx.restore();
  }

  /* Pass 3: Core 1 Autonomous Drone (cyan halo) + Core 0 Player Drone */
  const scale = Math.min(0.55, Math.max(0.28, side / 86));
  if (ex.rf_core1_unlocked()) {
    const c1x = startX + ex.rf_c1_x() * (side + gap) + side / 2;
    const c1y = startY + ex.rf_c1_y() * (side + gap) + side / 2;
    ctx.save();
    ctx.strokeStyle = '#22D3EE';
    ctx.shadowColor = '#06B6D4';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c1x, c1y, side * 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (!drawBotSprite(ctx, c1x, c1y - 2, side * 0.92, 0, ex.rf_c1_dir && ex.rf_c1_dir() === 3, nowTs + 350)) {
      drawRobot(ctx, c1x, c1y - 2, scale * 0.88, 'idle', ex.rf_ticks() * 0.35 + 1.5, 'neon');
    }
    ctx.fillStyle = '#67E8F9';
    ctx.font = '800 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('C1', c1x, c1y + side * 0.44);
  }

  const dx = ex.rf_drone_x(), dy = ex.rf_drone_y();
  const cellCenter = (cx, cy) => [startX + cx * (side + gap) + side / 2, startY + cy * (side + gap) + side / 2];
  let [droneCx, droneCy] = cellCenter(dx, dy);

  // Smooth ease-out glide between adjacent cells
  if (moveAnim) {
    const t = (nowTs - moveAnim.startTs) / Math.max(1, moveAnim.durMs);
    if (t >= 1 || moveAnim.toX !== dx || moveAnim.toY !== dy) {
      moveAnim = null;
    } else {
      const ease = 1 - Math.pow(1 - Math.max(0, t), 3);
      const [fx, fy] = cellCenter(moveAnim.fromX, moveAnim.fromY);
      droneCx = fx + (droneCx - fx) * ease;
      droneCy = fy + (droneCy - fy) * ease;
    }
  }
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
  if (bumpAnim) {
    const t = (nowTs - bumpAnim.startTs) / Math.max(1, bumpAnim.durMs);
    if (t >= 1) {
      bumpAnim = null;
    } else {
      const kick = Math.sin(t * Math.PI) * side * 0.24;
      if (bumpAnim.dir === 0) droneCy -= kick;
      else if (bumpAnim.dir === 1) droneCx += kick;
      else if (bumpAnim.dir === 2) droneCy += kick;
      else droneCx -= kick;
    }
  }

  /* Pass 2.5: Per-step action VFX (scan radar, repair shockwave/sparks, move wake, branch/loop arcs) */
  let activeRepairColor = null;
  let activeRepairAge = 1;
  for (let i = stepVfx.length - 1; i >= 0; i--) {
    const v = stepVfx[i];
    const age = (nowTs - v.startTs) / Math.max(1, v.durMs);
    if (age >= 1) { stepVfx.splice(i, 1); continue; }
    const [vx, vy] = cellCenter(v.x, v.y);
    const alpha = Math.max(0, 1 - age);
    ctx.save();
    if (v.kind === 'trail') {
      // Directional thruster chevron wake behind drone
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = v.color;
      ctx.lineWidth = Math.max(1.8, side * 0.055);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const ang = v.dir === 0 ? -Math.PI / 2 : v.dir === 1 ? 0 : v.dir === 2 ? Math.PI / 2 : Math.PI;
      ctx.translate(vx, vy);
      ctx.rotate(ang);
      const shift = age * side * 0.22;
      const sz = side * 0.16;
      for (let c = 0; c < 2; c++) {
        const ox = -side * 0.12 + c * side * 0.16 + shift;
        ctx.beginPath();
        ctx.moveTo(ox - sz * 0.6, -sz);
        ctx.lineTo(ox + sz * 0.4, 0);
        ctx.lineTo(ox - sz * 0.6, sz);
        ctx.stroke();
      }
    } else if (v.kind === 'scan') {
      // Radar sonar ring + horizontal laser sweep across tile
      ctx.strokeStyle = v.color;
      ctx.globalAlpha = alpha * 0.9;
      ctx.lineWidth = Math.max(1.8, side * 0.05);
      const r = side * (0.18 + age * 0.36);
      ctx.beginPath();
      ctx.arc(vx, vy, r, 0, Math.PI * 2);
      ctx.stroke();
      const sweepY = vy - side * 0.42 + age * side * 0.84;
      ctx.globalAlpha = alpha * 0.75;
      ctx.beginPath();
      ctx.moveTo(vx - side * 0.42, sweepY);
      ctx.lineTo(vx + side * 0.42, sweepY);
      ctx.stroke();
    } else if (v.kind === 'repair') {
      // Expanding electric shockwave ring + 6 welding sparks
      activeRepairColor = v.color;
      activeRepairAge = age;
      ctx.strokeStyle = v.color;
      ctx.fillStyle = v.color;
      ctx.shadowColor = v.color;
      ctx.shadowBlur = 10;
      ctx.globalAlpha = alpha * 0.95;
      ctx.lineWidth = Math.max(2, side * 0.065 * (1 - age * 0.5));
      ctx.beginPath();
      ctx.arc(vx, vy, side * (0.16 + age * 0.4), 0, Math.PI * 2);
      ctx.stroke();
      const sparkR = side * (0.14 + age * 0.42);
      const dotR = Math.max(1.5, side * 0.045 * (1 - age * 0.6));
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + age * 0.7;
        ctx.beginPath();
        ctx.arc(vx + Math.cos(a) * sparkR, vy + Math.sin(a) * sparkR, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (v.kind === 'short') {
      // Red short-circuit X-flash + shockwave + micro-shake on drone
      if (v.x === dx && v.y === dy && age < 0.6) {
        droneCx += Math.sin(age * 48) * side * 0.07 * (1 - age);
      }
      ctx.strokeStyle = v.color;
      ctx.shadowColor = '#EF4444';
      ctx.shadowBlur = 12;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(2.5, side * 0.075);
      const xr = side * (0.24 + age * 0.18);
      ctx.beginPath();
      ctx.moveTo(vx - xr, vy - xr); ctx.lineTo(vx + xr, vy + xr);
      ctx.moveTo(vx + xr, vy - xr); ctx.lineTo(vx - xr, vy + xr);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.8, side * 0.05);
      ctx.beginPath();
      ctx.arc(vx, vy, side * (0.2 + age * 0.36), 0, Math.PI * 2);
      ctx.stroke();
    } else if (v.kind === 'branch' || v.kind === 'jump') {
      // Taken branch / jump arc around drone
      ctx.strokeStyle = v.color;
      ctx.globalAlpha = alpha * (v.taken === false ? 0.5 : 0.92);
      ctx.lineWidth = Math.max(1.8, side * 0.055);
      ctx.lineCap = 'round';
      const r = side * 0.42;
      if (v.isLoop) {
        const startA = -Math.PI * 0.75 + age * Math.PI * 0.8;
        ctx.beginPath();
        ctx.arc(vx, vy, r, startA, startA + Math.PI * 1.25);
        ctx.stroke();
      } else if (v.taken !== false) {
        ctx.beginPath();
        ctx.arc(vx, vy, r, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(vx, vy, side * (0.28 + age * 0.1), 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (v.kind === 'alu') {
      // Subtle CPU register-write ring
      ctx.strokeStyle = v.color;
      ctx.globalAlpha = alpha * 0.65;
      ctx.lineWidth = Math.max(1.4, side * 0.04);
      ctx.beginPath();
      ctx.arc(vx, vy, side * (0.26 + age * 0.14), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  const curMines = ex.rf_total_mines ? ex.rf_total_mines() : 0;
  const curBumps = ex.rf_glitch_bumps ? ex.rf_glitch_bumps() : 0;
  const curDir = ex.rf_drone_dir ? ex.rf_drone_dir() : 1;
  if (curBumps > botAnim.lastBumps) { botAnim.lastBumps = curBumps; triggerBotAnim(3, 520, nowTs); }
  else if (curMines > botAnim.lastMines) { botAnim.lastMines = curMines; triggerBotAnim(2, 420, nowTs); }
  else if (botAnim.lastX >= 0 && (dx !== botAnim.lastX || dy !== botAnim.lastY)) { triggerBotAnim(1, 360, nowTs); }
  botAnim.lastX = dx; botAnim.lastY = dy; botAnim.lastDir = curDir;
  const stressNow = ex.rf_stress ? ex.rf_stress() : 0;
  const activeState = (nowTs < botAnim.until) ? botAnim.state : (stressNow >= 75 ? 4 : 0);
  const flipX = (activeState === 1 || activeState === 2) && curDir === 3;
  if (!drawBotSprite(ctx, droneCx, droneCy - 2, side * 1.08, activeState, flipX, nowTs)) {
    const mood = ex.rf_status() === 3 ? 'sad' : 'idle';
    drawRobot(ctx, droneCx, droneCy - 2, scale, mood, ex.rf_ticks() * 0.25, neon ? 'neon' : 'soft');
  }
  if (activeRepairColor && activeRepairAge < 0.75) {
    // Crisp repair plasma beam from drone emitter to tile center
    ctx.save();
    ctx.strokeStyle = activeRepairColor;
    ctx.shadowColor = activeRepairColor;
    ctx.shadowBlur = 8;
    ctx.globalAlpha = Math.max(0, 1 - activeRepairAge / 0.75) * 0.9;
    ctx.lineWidth = Math.max(2, side * 0.06);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(droneCx, droneCy + side * 0.05);
    ctx.lineTo(droneCx, droneCy + side * 0.38);
    ctx.stroke();
    ctx.restore();
  }

  /* Pass 3.5: Crisp per-step floating action pill above drone */
  if (stepPill) {
    const age = (nowTs - stepPill.startTs) / Math.max(1, stepPill.durMs);
    if (age >= 1) {
      stepPill = null;
    } else {
      const alpha = age < 0.7 ? 1 : Math.max(0, (1 - age) / 0.3);
      const lift = age * Math.min(10, side * 0.18);
      const px = droneCx;
      const py = droneCy - side * 0.56 - lift;
      const fontPx = Math.max(9, Math.min(12, Math.round(side * 0.21)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontPx}px ui-monospace, monospace`;
      const tw = ctx.measureText(stepPill.label).width;
      const pw = tw + 12;
      const ph = fontPx + 7;
      ctx.fillStyle = st.isDark ? 'rgba(13, 18, 24, 0.92)' : 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = stepPill.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(px - pw / 2, py - ph / 2, pw, ph, ph / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = stepPill.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(stepPill.label, px, py + 0.5);
      ctx.restore();
    }
  }

  /* Pass 4: Floating field popups */
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    const age = (nowTs - p.startTs) / 850;
    if (age >= 1) { popups.splice(i, 1); continue; }
    const px = startX + (p.cell % w) * (side + gap) + side / 2;
    const jScale = Math.max(0.65, Math.min(1.5, side / 48));
    const py = startY + Math.floor(p.cell / w) * (side + gap) + side * 0.25 - age * Math.round(24 * jScale);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - age);
    ctx.font = `800 ${Math.round(12 * jScale)}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.fillStyle = st.isDark ? 'rgba(18, 22, 26, 0.9)' : 'rgba(255, 255, 255, 0.85)';
    ctx.fillText(p.txt, px + 1, py + 1);
    ctx.fillStyle = p.color;
    ctx.fillText(p.txt, px, py);
    ctx.restore();
  }

  if (cam.selectedTile && cam.selectedTile.x < w && cam.selectedTile.y < hh) {
    const sx0 = startX + cam.selectedTile.x * (side + gap) - 2;
    const sy0 = startY + cam.selectedTile.y * (side + gap) - 2;
    ctx.strokeStyle = st.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(sx0, sy0, side + 4, side + 4, rad + 2);
    ctx.stroke();
  }

  /* Pass 4.5: Full Refresh Cycle celebration bloom (2.4s total, 1.5s lit-board hold) */
  if (cycleClearAnim) {
    const age = (nowTs - cycleClearAnim.startTs) / 2400;
    if (age >= 1) {
      cycleClearAnim = null;
    } else {
      const alpha = age < 0.12 ? (age / 0.12) : (age < 0.70 ? 1 : Math.max(0, (1 - age) / 0.30));
      const pulse = 0.85 + 0.15 * Math.sin(age * Math.PI * 5);
      const gridW = w * side + (w - 1) * gap;
      const gridH = hh * side + (hh - 1) * gap;
      ctx.save();
      // Soft emerald bloom wash across the completed board
      ctx.globalAlpha = alpha * 0.16 * pulse;
      ctx.fillStyle = '#22C55E';
      ctx.beginPath();
      ctx.roundRect(startX - 4, startY - 4, gridW + 8, gridH + 8, rad + 4);
      ctx.fill();

      ctx.globalAlpha = alpha * 0.92 * pulse;
      ctx.strokeStyle = '#4ADE80';
      ctx.shadowColor = '#22C55E';
      ctx.shadowBlur = 22 * pulse;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(startX - 4, startY - 4, gridW + 8, gridH + 8, rad + 4);
      ctx.stroke();

      const msg = `FULL REFRESH #${cycleClearAnim.num} · ${cycleClearAnim.eff}% EFF · +${cycleClearAnim.payout} B`;
      const cx = startX + gridW / 2;
      const cy = startY + gridH / 2 - age * 18;
      const fpx = Math.max(11, Math.min(15, Math.round(gridW * 0.036)));
      ctx.shadowBlur = 0;
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.font = `800 ${fpx}px ui-monospace, monospace`;
      const tw = ctx.measureText(msg).width;
      const pw = tw + 22;
      const ph = fpx + 14;
      ctx.fillStyle = st.isDark ? 'rgba(10, 18, 16, 0.94)' : 'rgba(240, 253, 244, 0.96)';
      ctx.strokeStyle = '#22C55E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, ph / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = st.isDark ? '#4ADE80' : '#15803D';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(msg, cx, cy + 0.5);
      ctx.restore();
    }
  }

  /* Pass 4.6: Hovering Recon Micro-Drone (elevated above ground bot / active scan cell) */
  if (ex.rf_recon_phase && ex.rf_recon_phase() > 0) {
    const rPhase = ex.rf_recon_phase();
    const rx = rPhase === 1 ? ex.rf_recon_x() : dx;
    const ry = rPhase === 1 ? ex.rf_recon_y() : dy;
    const [rcx, rcy] = cellCenter(rx, ry);
    const bob = Math.sin(nowTs * 0.006) * Math.max(2, side * 0.07);
    const hoverY = rcy - side * 0.48 + bob;
    const dr = Math.max(4, side * 0.22);
    ctx.save();
    // Translucent scan cone beam down to tile
    const beamGrad = ctx.createLinearGradient(rcx, hoverY, rcx, rcy + side * 0.2);
    beamGrad.addColorStop(0, rPhase === 1 ? 'rgba(56, 189, 248, 0.55)' : 'rgba(52, 211, 153, 0.28)');
    beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(rcx - dr * 0.4, hoverY + dr * 0.3);
    ctx.lineTo(rcx + dr * 0.4, hoverY + dr * 0.3);
    ctx.lineTo(rcx + side * 0.42, rcy + side * 0.15);
    ctx.lineTo(rcx - side * 0.42, rcy + side * 0.15);
    ctx.closePath();
    ctx.fill();
    // Ground drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(rcx, rcy + side * 0.12, dr * 0.85, dr * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    // Rotor ring + chassis
    ctx.strokeStyle = rPhase === 1 ? '#38BDF8' : '#34D399';
    ctx.shadowColor = rPhase === 1 ? '#38BDF8' : '#34D399';
    ctx.shadowBlur = 10;
    ctx.lineWidth = Math.max(1.5, dr * 0.22);
    ctx.beginPath();
    ctx.ellipse(rcx, hoverY, dr * 1.15, dr * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(rcx, hoverY, dr * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rPhase === 1 ? '#7DD3FC' : '#6EE7B7';
    ctx.beginPath();
    ctx.arc(rcx, hoverY, dr * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // camera transform

  /* Pass 5: Pinned Recon Color Matrix HUD (bottom-right overlay when SPI Recon active) */
  if (ex.rf_recon_phase && ex.rf_recon_phase() > 0 && ex.rf_recon_cell) {
    const rPhase = ex.rf_recon_phase();
    const scanned = ex.rf_recon_scanned ? ex.rf_recon_scanned() : 0;
    const rTotal = ex.rf_recon_total ? ex.rf_recon_total() : (w * hh);
    const seed = ex.rf_recon_seed ? ex.rf_recon_seed() : 0;
    const cellPx = Math.max(2, Math.min(6, Math.floor(96 / Math.max(w, hh))));
    const matW = w * cellPx;
    const matH = hh * cellPx;
    const pad = 8;
    const boxW = Math.max(128, matW + pad * 2);
    const boxH = matH + pad * 2 + 18;
    const bx = cw - boxW - 10;
    const by = ch - boxH - 10;
    ctx.save();
    ctx.fillStyle = st.isDark ? 'rgba(9, 13, 24, 0.88)' : 'rgba(248, 250, 252, 0.92)';
    ctx.strokeStyle = rPhase === 1 ? '#38BDF8' : '#34D399';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillStyle = rPhase === 1 ? '#38BDF8' : '#34D399';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const label = rPhase === 1 ? `SPI RECON ${scanned}/${rTotal}` : `RECON MATRIX #${seed}`;
    ctx.fillText(label, bx + pad, by + 5);
    const ox = bx + Math.floor((boxW - matW) / 2);
    const oy = by + 20;
    for (let ry = 0; ry < hh; ry++) {
      for (let rx = 0; rx < w; rx++) {
        const v = ex.rf_recon_cell(ry * w + rx);
        if (v === 0xFF) ctx.fillStyle = 'rgba(100,116,139,0.22)';
        else if (v === 0x80) ctx.fillStyle = '#E879F9';
        else {
          const ore = ORES[v] || ORES[0];
          ctx.fillStyle = rgbStr(ore.rgb, 0.95);
        }
        ctx.fillRect(ox + rx * cellPx, oy + ry * cellPx, Math.max(1, cellPx - (cellPx > 3 ? 1 : 0)), Math.max(1, cellPx - (cellPx > 3 ? 1 : 0)));
      }
    }
    ctx.restore();
  }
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
    const nextFt = ex.rf_field_tier() + 1;
    const nextF = FIELD_NAMES[nextFt] || 'Next';
    const fg = fieldTierGate(nextFt);
    offers.push({
      label: fg.met ? `Field ${nextF}` : `🔒 Field ${nextF} (${fg.fixed}/${fg.reqFixed} reg)`,
      cost: fCost,
      canBuy: fg.met && bank >= fCost,
      buy: () => fg.met && ex.rf_buy_field(),
      onLocked: () => { if (workspace) workspace.setPanelOpen('memtree', true); },
    });
  }
  const opCost = ex.rf_next_cost();
  if (opCost > 0) {
    const nextTier = ex.rf_unlocked_tier() + 1;
    const t = TIER_UNLOCKS[nextTier];
    const dg = droneTierGate(nextTier);
    offers.push({
      label: dg.met ? (t ? t.name : 'Next Op') : `🔒 ${t ? t.name : 'Next Op'} (fix R${dg.reqRid})`,
      cost: opCost,
      canBuy: dg.met && bank >= opCost,
      buy: () => dg.met && ex.rf_unlock_next(),
      onLocked: () => {
        if (workspace) workspace.setPanelOpen('memtree', true);
        if (memTree && dg.reqRid >= 0) memTree.selectNode(dg.reqRid);
      },
    });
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
  if (!ex.rf_core1_unlocked()) {
    offers.push({ label: '🤖 Core 1 Drone', cost: 1400, canBuy: bank >= 1400, buy: () => ex.rf_buy_core1() });
  }
  if (!ex.rf_arm64_unlocked()) {
    offers.push({ label: '⚡ ARM64 Core', cost: 1800, canBuy: bank >= 1800, buy: () => ex.rf_buy_arm64() });
  } else if (isArm64()) {
    const aCost = ex.rf_arm64_next_cost();
    if (aCost > 0) {
      const at = ARM64_TIERS[ex.rf_arm64_tier() + 1];
      offers.push({ label: at ? at.name : 'ARM64 Tier', cost: aCost, canBuy: bank >= aCost, buy: () => ex.rf_unlock_arm64_next() });
    }
  }
  if (!ex.rf_bank_unlocked()) {
    offers.push({ label: '💾 DRAM Bank 1', cost: 2800, canBuy: bank >= 2800, buy: () => ex.rf_buy_bank() });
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
    done.append(h('span', null, 'All unlocked!'), h('small', null, 'Open Skill Tree'));
    done.addEventListener('click', openTree);
    wrap.append(done);
    return;
  }
  for (const off of offers) {
    const btn = h('button', 'rf-shop-chip' + (off.canBuy ? ' can-buy' : ''));
    btn.type = 'button';
    btn.append(h('span', null, off.label), h('small', 'mono', `${off.cost} B`));
    btn.addEventListener('click', () => {
      if (off.canBuy && off.buy()) {
        syncMtBytesFromRfBank(true);
        saveProgress();
        showBanner(`Unlocked ${off.label}!`, true);
        renderAll();
      } else if (off.onLocked) {
        off.onLocked();
      } else {
        openTree();
      }
    });
    wrap.append(btn);
  }
}

function renderStageHead() {
  const head = $('rf-stage-head');
  const badges = $('rf-event-badges');
  badges.replaceChildren();
  if (ex.rf_cycle_total && ex.rf_cycle_total() > 0) {
    const cNum = ex.rf_cycle_num();
    const cLit = ex.rf_cycle_lit();
    const cTot = ex.rf_cycle_total();
    const cT = ex.rf_cycle_ticks();
    badges.append(h('span', 'rf-badge is-beacon mono', `🔄 Cycle #${cNum} · ${cLit}/${cTot} lit · ${cT}t`));
    if (ex.rf_last_cycle_payout && ex.rf_last_cycle_payout() > 0) {
      badges.append(h('span', 'rf-badge is-drill mono', `Last: ${ex.rf_last_cycle_eff()}% eff → +${ex.rf_last_cycle_payout()} B`));
    }
  }
  const evKind = ex.rf_event_kind();
  if (evKind === 1) {
    badges.append(h('span', 'rf-badge is-surge mono', `⚡ Surge Row ${ex.rf_event_row()} 2× (${ex.rf_event_ticks()}t)`));
  } else if (evKind === 2) {
    badges.append(h('span', 'rf-badge is-brown mono', `☄ Brownout +50% (${ex.rf_event_ticks()}t)`));
  }
  if (ex.rf_irq_flash() > 0) {
    badges.append(h('span', 'rf-badge is-irq mono', '🔔 IRQ Low Unstable!'));
  }
  if (ex.rf_beacon_ticks() > 0) {
    badges.append(h('span', 'rf-badge is-beacon mono', `📡 Beacon ×1.5 (${ex.rf_beacon_ticks()}t)`));
  }
  if (ex.rf_drill_active()) {
    badges.append(h('span', 'rf-badge is-drill mono', '⛏ Drill 2×'));
  }

  const archBtn = $('rf-arch-toggle');
  const bankBtn = $('rf-bank-toggle');
  const c1Btn = $('rf-c1-toggle');
  const hasArm = !!ex.rf_arm64_unlocked();
  const hasBank = !!ex.rf_bank_unlocked();
  const hasC1 = !!ex.rf_core1_unlocked();
  archBtn.hidden = !hasArm;
  if (hasArm) {
    const a64 = isArm64();
    archBtn.textContent = a64 ? 'ARM64 +25%' : 'RV32I';
    archBtn.className = 'rf-mini-btn is-arch' + (a64 ? ' is-arm64' : '');
  }
  bankBtn.hidden = !hasBank;
  if (hasBank) bankBtn.textContent = `Bank ${ex.rf_active_bank()}`;
  c1Btn.hidden = !hasC1;
  if (hasC1) {
    c1Btn.textContent = ex.rf_core1_mode() ? 'C1: Sweep' : 'C1: Hunt';
    c1Btn.className = 'rf-mini-btn is-alt';
  }
  head.hidden = badges.childElementCount === 0 && !hasArm && !hasBank && !hasC1;
}

function renderHud() {
  const bank = ex.rf_bank_power();
  if (ex.mt_w_active_region && ex.mt_w_repaired_mask) {
    let fixed = 0;
    const mask = ex.mt_w_repaired_mask();
    for (let r = 0; r < 13; r++) if ((mask >>> r) & 1) fixed++;
    const act = ex.mt_w_active_region();
    if (ex.mt_w_cpu_booted && ex.mt_w_cpu_booted()) {
      $('rf-quest-btn').textContent = 'Mainframe CPU Booted (13/13)';
    } else if (fixed >= 10) {
      $('rf-quest-btn').textContent = 'All 10 Regions Fixed — Boot CPU';
    } else {
      const rew = ex.mt_w_reg_bytes ? ex.mt_w_reg_bytes(act) : 40;
      const bud = ex.mt_w_reg_budget ? ex.mt_w_reg_budget(act) : 3;
      $('rf-quest-btn').textContent = `Region ${Math.min(act + 1, 13)}/13 · budget ${bud} · ~${rew} B`;
    }
  } else {
    const qIdx = activeQuestIdx();
    const qDoneAll = (ex.rf_quest_mask() === ((1 << QUESTS.length) - 1));
    $('rf-quest-btn').textContent = qDoneAll
      ? '★ All 10 Quests Complete!'
      : `🎯 ${QUESTS[qIdx].name}: ${QUESTS[qIdx].goal} (+${QUESTS[qIdx].reward} B)`;
  }
  const mtBytes = ex.mt_w_recovered_bytes ? ex.mt_w_recovered_bytes() : bank;
  $('rf-upg-btn').textContent = `⚡ ${mtBytes.toLocaleString()} B`;
  syncAuthoritativeBytes(mtBytes);

  $('rf-rate').textContent = fmtRate(ex.rf_rate_x10());
  $('rf-best').textContent = 'Best ' + fmtRate(ex.rf_best_rate_x10());
  $('rf-bank-hud').textContent = `${mtBytes} B`;
  $('rf-power').textContent = ex.mt_w_recovered_bytes ? 'Single Currency' : ('Cap ' + ex.rf_power());

  if (ex.mt_w_repaired_mask) {
    let fixed = 0;
    const mask = ex.mt_w_repaired_mask();
    for (let r = 0; r < 13; r++) if ((mask >>> r) & 1) fixed++;
    $('rf-alive').textContent = `${fixed}/13`;
    $('rf-field-lbl').textContent = 'EMP Tree';
    const act = ex.mt_w_active_region ? ex.mt_w_active_region() : 0;
    const best = ex.mt_w_best_ticks ? ex.mt_w_best_ticks(act) : 0;
    const par = ex.mt_w_reg_par ? ex.mt_w_reg_par(act) : 1;
    $('rf-par').textContent = best ? `${best}/${par}` : `—/${par}`;
  } else {
    const banks = ex.rf_bank_unlocked() ? 2 : 1;
    const total = ex.rf_w() * ex.rf_h() * banks;
    $('rf-alive').textContent = `${ex.rf_alive()}/${total}`;
    $('rf-field-lbl').textContent = banks > 1 ? `${ex.rf_w()}×${ex.rf_h()} ×2` : `${ex.rf_w()}×${ex.rf_h()}`;
    $('rf-par').textContent = `${ex.rf_prog_len()}/${ex.rf_line_cap()}`;
  }
  if (ex.rf_stress && $('rf-stress-val')) {
    const st = ex.rf_stress();
    syncDroneStress(st);
    const icon = st >= 75 ? '🥵' : st >= 45 ? '😰' : '😌';
    $('rf-stress-val').textContent = `${icon} ${st}%`;
    $('rf-stress-sub').textContent = st >= 75 ? '50% yield!' : st >= 45 ? 'Warm' : 'Calm';
    $('rf-stress-btn')?.classList.toggle('is-warn', st >= 45 && st < 75);
    $('rf-stress-btn')?.classList.toggle('is-hot', st >= 75);
  }
  const dEl = $('rf-dirty-lbl');
  if (dEl) {
    dEl.textContent = dirty ? 'Draft' : (running ? 'Live' : 'Paused');
    dEl.className = 'rf-tab-pill mono ' + (dirty ? 'dirty' : (running ? 'pos' : ''));
  }

  renderStageHead();

  const cell = ex.rf_drone_y() * ex.rf_w() + ex.rf_drone_x();
  const ore = ORES[ex.rf_cell_ore(cell)] || ORES[0];
  const captionTxt = `Under drone: ${ore.glyph ? ore.glyph + ' ' : ''}${ore.name} (${ore.rate}) — ${ore.desc}`;
  $('rf-caption').textContent = captionTxt;
  const playCap = $('rf-play-caption');
  if (playCap) playCap.textContent = captionTxt;
  const stageDroneCap = $('rf-stage-drone-tip');
  if (stageDroneCap) stageDroneCap.textContent = captionTxt;

  $('rf-hint-btn').textContent = `Hint ${hintLevel}/3`;
  syncRunButton();

  if (showDetails) {
    const libStat = $('rf-lib-stat');
    const playLibStat = $('rf-play-lib-stat');
    if (libStat || playLibStat) {
      const buses = [
        `I2C Drill: ${ex.rf_drill_unlocked() ? (ex.rf_drill_active() ? 'ACTIVE' : 'ROM ready') : 'locked'}`,
        `SPI Scan: ${ex.rf_spi_unlocked() ? (ex.rf_spi_boost() ? `BOOST ${ex.rf_spi_boost()}t` : 'ROM ready') : 'locked'}`,
        `UART Beacon: ${ex.rf_uart_unlocked() ? (ex.rf_beacon_ticks() ? `SURGE ${ex.rf_beacon_ticks()}t` : 'ROM ready') : 'locked'}`,
      ];
      const busTxt = buses.join(' · ');
      if (libStat) libStat.textContent = busTxt;
      if (playLibStat) playLibStat.textContent = busTxt;
    }
    const tel = $('rf-telemetry');
    if (tel) {
      const m = ex.rf_total_mines(), w = ex.rf_wasted_mines(), d = ex.rf_dud_hits(), r = ex.rf_rich_harvests();
      const eff = m > 0 ? Math.max(0, Math.round(((m - w - d) * 100) / m)) : 100;
      tel.textContent = `Telemetry: ${m} mines · ${w} wasted · ${d} duds · ${r} rich · ${eff}% eff`;
    }
    $('rf-regs').textContent = [5, 6, 7, 28, 10, 1]
      .map((r) => `${regName(r)}=${ex.rf_reg(r)}`)
      .join('  ');
  }
}

let activePlayTab = 'code';
let rfAsm = null;
function ensureDroneAsmCanvas() {
  if (!rfAsm) {
    const host = $('rf-asm-canvas-host');
    if (host) rfAsm = mountAsmCanvas(host);
  }
  return rfAsm;
}
function syncDroneAsmCanvas() {
  const inst = ensureDroneAsmCanvas();
  if (!inst || !ex) return;
  const rid = typeof ex.mt_w_active_region === 'function' ? ex.mt_w_active_region() : 2;
  const unitBits = rid === 0 ? 1 : (rid === 1 ? 4 : (rid <= 8 ? 8 : (rid === 9 ? 16 : 32)));
  const inLab = activePlayTab === 'lab';
  const lines = [];
  const initRegs = [];
  let livePc = 0;
  let liveSteps = 0;
  let a0 = 0;

  if (inLab) {
    // Separate Lab state machine: only commands run in this Lab session & only registers used by them
    for (const entry of labHistory) lines.push(entry.asm);
    for (let r = 1; r < 32; r++) initRegs.push([r, labRegs[r] >>> 0]);
    a0 = labRegs[10] >>> 0;
    livePc = (labHistory.length * 4) >>> 0;
    liveSteps = labStepCount;
  } else {
    const n = ex.rf_prog_len();
    for (let i = 0; i < n; i++) lines.push(core.s('rf_fmt_instr', i, 0));
    for (let r = 1; r < 32; r++) initRegs.push([r, ex.rf_reg(r) >>> 0]);
    a0 = ex.rf_reg(10) >>> 0;
    livePc = ex.rf_pc() >>> 0;
    liveSteps = droneStepCount;
  }

  inst.sync({
    unitBits,
    targetReg: 10,
    badVal: a0,
    goodVal: a0,
    initRegs,
    source: lines.join('\n'),
    runSteps: 0,
    livePc,
    liveSteps,
    selectedTrace: -1,
    hideBits: true,
  });
  renderRegDecoder();
}

/* --- Live Register Decoder (decodes raw WASM register numbers into hardware meanings) --- */
const DECODER_REGS = [5, 6, 7, 28, 10]; // t0, t1, t2, t3, a0
const REG_DECODE_MODES = [
  ['auto',    'Auto'],
  ['cell',    'CELL'],
  ['sense',   'SENSE'],
  ['dir',     'DIR'],
  ['rowmask', 'ROWMASK'],
  ['scan',    'SCAN'],
  ['moved',   'MOVED'],
  ['ticks',   'TICKS'],
  ['posx',    'POSX'],
  ['val',     'VAL'],
  ['stress',  'STRESS'],
  ['bank',    'BANK'],
  ['num',     'Num'],
];
const CELL_DECODE_TABLE = [
  { label: 'Soft',      detail: '+1 B/t · 1-hit',        tone: 'info' },
  { label: '◆ Deep',    detail: '+2 B/t · 2-hit',        tone: 'warn' },
  { label: '⚡ Leaky',  detail: '+3 B/t · 3× fade',      tone: 'warn' },
  { label: '∞ Coupled', detail: '+3 B/t w/ L+R lit',     tone: 'info' },
  { label: '⇄ Toggle',  detail: 'flips on↔off',          tone: 'warn' },
  { label: '★ Dense',   detail: 'popcount bonus',        tone: 'ok'   },
  { label: '✕ Short',   detail: '-4 pwr · skip!',        tone: 'bad'  },
];
const regAutoHint = new Map();
const labAutoHint = new Map();

function popcount8Js(v) {
  let x = v & 0xFF, c = 0;
  while (x) { c += x & 1; x >>= 1; }
  return c;
}

function recordRegHint(op, rd, rs1, imm, forLab = false) {
  if (!rd || rd === 0) return;
  const targetMap = forLab ? labAutoHint : regAutoHint;
  if (op === 4 && rs1 === 3) {
    const map = {
      8: 'sense', 12: 'ticks', 16: 'posx', 20: 'rowmask',
      24: 'cell', 28: 'val', 44: 'bank', 48: 'moved',
      52: 'scan', 56: 'stress',
    };
    targetMap.set(rd, map[imm] || 'num');
  } else if (op === 0) {
    targetMap.set(rd, ((rd === 5 || rd === 6) && imm >= 0 && imm <= 3) ? 'dir' : 'num');
  } else if (op === 1 || op === 2 || op === 3 || op === 12 || op === 13 || op === 14 || op === 15 || op === 16) {
    targetMap.set(rd, 'num');
  }
}

function decodeRegValue(rawVal, mode) {
  const u = rawVal >>> 0;
  const s = rawVal | 0;
  const w = ex ? Math.max(1, ex.rf_w()) : 4;
  if (mode === 'cell') {
    const c = CELL_DECODE_TABLE[u];
    if (c) return { text: `${c.label} (${c.detail})`, tone: c.tone };
    return { text: `Unknown cell (${u})`, tone: 'muted' };
  }
  if (mode === 'sense') {
    if (s === -1 || u === 0xFFFFFFFF) return { text: '✕ Short / Dud (-1)', tone: 'bad' };
    if (u === 1) return { text: '✓ Healthy / Lit (1)', tone: 'ok' };
    if (u === 0) return { text: '○ Faded / Dark (0)', tone: 'muted' };
    return { text: `Sense ${s}`, tone: 'muted' };
  }
  if (mode === 'dir') {
    const d = u & 3;
    return { text: `${DIR_ARROWS[d]} ${DIRS[d]} (${d})`, tone: 'info' };
  }
  if (mode === 'rowmask') {
    const mask = u & ((1 << w) - 1);
    const bits = mask.toString(2).padStart(w, '0');
    const pop = popcount8Js(mask);
    return { text: `0b${bits} (${pop}/${w} lit)`, tone: pop === w ? 'ok' : 'info' };
  }
  if (mode === 'scan') {
    const blocked = [];
    if (u & 1) blocked.push('N');
    if (u & 2) blocked.push('E');
    if (u & 4) blocked.push('S');
    if (u & 8) blocked.push('W');
    return blocked.length
      ? { text: `⚠ Blocked: ${blocked.join(', ')}`, tone: 'bad' }
      : { text: '✓ All 4 dirs clear', tone: 'ok' };
  }
  if (mode === 'moved') {
    return u ? { text: '✓ Moved OK (1)', tone: 'ok' } : { text: '⚠ Blocked (0)', tone: 'bad' };
  }
  if (mode === 'ticks') {
    return u > 0 ? { text: `${u}t charge left`, tone: u <= 3 ? 'warn' : 'ok' } : { text: '0t (Faded)', tone: 'muted' };
  }
  if (mode === 'posx') {
    return { text: `Col x = ${u}`, tone: 'info' };
  }
  if (mode === 'val') {
    const b = u & 0xFF;
    const pop = popcount8Js(b);
    return { text: `0x${b.toString(16).toUpperCase().padStart(2, '0')} (${pop} bits · +${pop} B)`, tone: 'ok' };
  }
  if (mode === 'stress') {
    const st = u >= 75 ? '⚠ Overheated' : (u >= 40 ? 'Warm' : 'Nominal');
    return { text: `${u}% · ${st}`, tone: u >= 75 ? 'bad' : (u >= 40 ? 'warn' : 'ok') };
  }
  if (mode === 'bank') {
    return { text: `DRAM Bank ${u & 1}`, tone: 'info' };
  }
  if (s < 0) return { text: `${s} (0x${(u & 0xFF).toString(16).toUpperCase().padStart(2, '0')})`, tone: 'muted' };
  if (u === 0) return { text: '0', tone: 'muted' };
  return { text: `${u} · 0x${u.toString(16).toUpperCase().padStart(2, '0')}`, tone: 'muted' };
}

function renderRegDecoder() {
  const wrap = $('rf-reg-dec-rows');
  if (!wrap || !ex) return;
  const inLab = activePlayTab === 'lab';
  const hintMap = inLab ? labAutoHint : regAutoHint;
  const subEl = $('rf-reg-dec-sub');
  if (subEl) subEl.textContent = inLab ? 'Lab state · inferred types' : 'Live CPU · inferred types';

  wrap.replaceChildren();
  let shown = 0;
  for (const r of DECODER_REGS) {
    const raw = inLab ? (labRegs[r] >>> 0) : (ex.rf_reg(r) >>> 0);
    const hasHint = hintMap.has(r);
    if (!hasHint && raw === 0) continue;
    const mode = hintMap.get(r) || 'num';
    const signed = raw | 0;
    const dec = decodeRegValue(raw, mode);

    const row = h('div', 'rf-reg-dec-row rf-reg-dec-auto');
    row.append(
      h('span', 'rf-reg-dec-name mono', regName(r)),
      h('span', 'rf-reg-dec-raw mono', signed === -1 ? '-1' : String(raw)),
      h('span', 'rf-reg-dec-type mono', mode.toUpperCase()),
      h('span', 'rf-reg-dec-val is-' + dec.tone, dec.text),
    );
    wrap.append(row);
    shown++;
  }
  if (shown === 0) {
    wrap.append(h('div', 'rf-reg-dec-empty mono', inLab
      ? 'No active registers yet — run a Lab op to auto-decode.'
      : 'No active registers yet — run or step your code to auto-decode.'));
  }
}

function renderProgram() {
  const list = $('rf-prog');
  list.replaceChildren();
  ensureBlocksSynced();
  const n = ex.rf_prog_len();
  const rawPc = ex.rf_pc();
  const pcIdx = rawPc >> 2;
  const inRomKind = rawPc >= 768 ? 768 : (rawPc >= 512 ? 512 : (rawPc >= 256 ? 256 : 0));
  const callerIdx = inRomKind ? ((ex.rf_reg(1) - 4) >> 2) : -1;

  if (droneBlocks.length === 0) {
    clearBlockSelection();
    list.append(h('li', 'rf-empty', 'Program is empty. Click "+ Op" or "+ Macro" to build.'));
    syncDroneAsmCanvas();
    return;
  }

  let maxHits = 1;
  for (let i = 0; i < n; i++) {
    const ht = ex.rf_line_hits(i);
    if (ht > maxHits) maxHits = ht;
  }

  const mkRowBtn = (txt, cls, title, disabled, onClick) => {
    const b = h('button', 'rf-rbtn' + (cls ? ' ' + cls : ''), txt);
    b.type = 'button';
    b.title = title;
    b.disabled = !!disabled;
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
  };

  const selRange = getSelectedBlockRange();
  const macroStartByFlat = new Map();
  for (const b of droneBlocks) {
    if (b.kind === 'macro' && (b._flatLen | 0) > 0) macroStartByFlat.set(b._flatStart | 0, b.name);
  }
  updateSelMacroBar();

  for (let bi = 0; bi < droneBlocks.length; bi++) {
    const blk = droneBlocks[bi];
    const flatStart = blk._flatStart | 0;
    const flatLen = blk._flatLen | 0;
    const isSel = !!(selRange && bi >= selRange.lo && bi <= selRange.hi);

    if (blk.kind === 'macro') {
      const inMacroPc = !dirty && flatLen > 0 && pcIdx >= flatStart && pcIdx < flatStart + flatLen;
      const li = h('li', 'rf-row is-macro-block' + (inMacroPc ? ' is-pc' : '') + (isSel ? ' is-selected' : ''));
      const startPcHex = String(flatStart * 4).padStart(2, '0');
      const endPcHex = flatLen > 1 ? String((flatStart + flatLen - 1) * 4).padStart(2, '0') : '';
      const pcSpan = h('span', 'rf-pc-num is-selectable mono', endPcHex ? `${startPcHex}–${endPcHex}` : startPcHex);
      pcSpan.title = 'Click to select range for a Macro';
      pcSpan.addEventListener('click', (e) => { e.stopPropagation(); toggleBlockSelect(bi); });
      const badge = h('span', 'rf-macro-badge mono', 'MACRO');
      const nameEl = h('span', 'rf-asm rf-macro-name mono', `${blk.name}()`);
      const metaTxt = blk._missing
        ? 'missing!'
        : (inMacroPc ? `▸ ${pcIdx - flatStart + 1}/${flatLen}` : `${flatLen}L · 0c`);
      const metaEl = h('span', 'rf-macro-meta mono' + (inMacroPc ? ' is-live' : ''), metaTxt);
      li.append(pcSpan, badge, nameEl, metaEl);

      const acts = h('span', 'rf-row-acts');
      acts.append(
        mkRowBtn(blk.expanded ? '▾' : '▸', '', blk.expanded ? 'Collapse macro lines' : 'Expand macro lines', false, () => {
          blk.expanded = !blk.expanded;
          renderProgram();
        }),
        mkRowBtn('+', '', `Insert before macro ${blk.name}`, false, () => openSheet(-1, bi)),
        mkRowBtn('↑', '', 'Move macro block up', bi === 0, () => {
          const next = droneBlocks.slice();
          [next[bi - 1], next[bi]] = [next[bi], next[bi - 1]];
          const res = compileDroneBlocksToWasm(next);
          if (res.ok) { saveProgress(); if (workspace) workspace.markDirty(); renderAll(); }
        }),
        mkRowBtn('↓', '', 'Move macro block down', bi === droneBlocks.length - 1, () => {
          const next = droneBlocks.slice();
          [next[bi], next[bi + 1]] = [next[bi + 1], next[bi]];
          const res = compileDroneBlocksToWasm(next);
          if (res.ok) { saveProgress(); if (workspace) workspace.markDirty(); renderAll(); }
        }),
        mkRowBtn('×', 'is-del', `Delete macro block ${blk.name}`, false, () => {
          const next = droneBlocks.slice();
          next.splice(bi, 1);
          const res = compileDroneBlocksToWasm(next);
          if (res.ok) {
            saveProgress();
            telemetry?.emit('sandbox_op_delete', { idx: bi, macro: blk.name });
            if (workspace) workspace.markDirty();
            renderAll();
          }
        })
      );
      li.append(acts);
      li.addEventListener('click', () => {
        blk.expanded = !blk.expanded;
        renderProgram();
      });
      list.append(li);

      if (blk.expanded) {
        const exp = h('li', 'rf-macro-expand mono');
        const head = h('div', 'rf-macro-expand-head');
        head.append(h('strong', null, `${blk.name}() · expanded ${flatLen} line${flatLen === 1 ? '' : 's'} (0c call)`));
        const edBtn = h('button', 'rf-btn rf-btn-xs', 'Edit in Library');
        edBtn.type = 'button';
        edBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (libUi) libUi.open('lib');
          if (workspace) workspace.openInstrOverlay('rf-lib-modal');
        });
        head.append(edBtn);
        exp.append(head);
        if (flatLen === 0) {
          exp.append(h('div', 'rf-macro-exp-line', '(Macro not found or empty — open Library to edit)'));
        } else {
          for (let k = 0; k < flatLen; k++) {
            const fi = flatStart + k;
            const subPc = !dirty && fi === pcIdx;
            const row = h('div', 'rf-macro-exp-line' + (subPc ? ' is-pc' : ''));
            row.append(
              h('span', 'rf-macro-exp-pc', String(fi * 4).padStart(2, '0')),
              h('span', null, core.s('rf_fmt_instr', fi, showDetails ? 1 : 0))
            );
            exp.append(row);
          }
        }
        list.append(exp);
      }
      continue;
    }

    const i = flatStart;
    if (i >= n) continue;
    const op = ex.rf_instr_op(i);
    const rd = ex.rf_instr_rd(i);
    const imm = ex.rf_instr_imm(i);
    const isLibCall = op === 10 && rd === 1 && (imm === 256 || imm === 512 || imm === 768);
    const isActiveRomCall = !dirty && inRomKind > 0 && isLibCall && imm === inRomKind && i === callerIdx;
    const isPc = (!dirty && i === pcIdx) || isActiveRomCall;
    const li = h('li', 'rf-row' + (isPc ? ' is-pc' : '') + (isLibCall ? ' is-lib' : '') + (isSel ? ' is-selected' : ''));

    /* Per-line execution heat bar */
    const hits = ex.rf_line_hits(i);
    if (!dirty && hits > 0) {
      const heat = h('div', 'rf-heat');
      heat.style.width = `${Math.min(100, Math.round((hits * 100) / maxHits))}%`;
      li.append(heat);
    }

    const pc = h('span', 'rf-pc-num is-selectable mono', String(i * 4).padStart(2, '0'));
    pc.title = 'Click to select lines for a Macro (click another line to extend range)';
    pc.addEventListener('click', (e) => { e.stopPropagation(); toggleBlockSelect(bi); });
    const asm = h('span', 'rf-asm mono', core.s('rf_fmt_instr', i, showDetails ? 1 : 0));
    li.append(pc, asm);

    /* Resolved branch-target gutter badge */
    if (isLibCall) {
      const baseLbl = imm === 256 ? '→I2C' : imm === 512 ? '→SPI' : '→UART';
      const lbl = isActiveRomCall ? `${baseLbl} +${(rawPc - inRomKind) >> 2}` : baseLbl;
      li.append(h('span', 'rf-target is-rom mono', lbl));
    } else if (op >= 6 && op <= 11) {
      const tgt = i * 4 + imm;
      const tgtIdx = tgt >> 2;
      const loopsInit = tgt >= 0 && tgtIdx < n && ex.rf_instr_op(tgtIdx) === 10 && ex.rf_instr_rd(tgtIdx) === 1 && ex.rf_instr_imm(tgtIdx) === 256;
      const tgtMacro = macroStartByFlat.get(tgtIdx);
      const badge = tgt >= 0 && tgtIdx < n
        ? (loopsInit ? `⚠→${String(tgt).padStart(2, '0')} (re-inits I2C!)` : (tgtMacro ? `→@${tgtMacro}` : `→${String(tgt).padStart(2, '0')}`))
        : '→HALT';
      li.append(h('span', 'rf-target mono', badge));
    } else if (showDetails) {
      const hex = '0x' + (ex.rf_word(i) >>> 0).toString(16).padStart(8, '0');
      li.append(h('span', 'rf-hex mono', hex));
    }

    /* Inline per-line controls: insert before (+), move up (↑), move down (↓), delete (×) */
    const acts = h('span', 'rf-row-acts');
    acts.append(
      mkRowBtn('+', '', `Insert before ${String(i * 4).padStart(2, '0')}`, false, () => openSheet(-1, bi)),
      mkRowBtn('↑', '', 'Move line up', bi === 0, () => {
        const next = droneBlocks.slice();
        [next[bi - 1], next[bi]] = [next[bi], next[bi - 1]];
        const res = compileDroneBlocksToWasm(next);
        if (res.ok) { saveProgress(); if (workspace) workspace.markDirty(); renderAll(); }
      }),
      mkRowBtn('↓', '', 'Move line down', bi === droneBlocks.length - 1, () => {
        const next = droneBlocks.slice();
        [next[bi], next[bi + 1]] = [next[bi + 1], next[bi]];
        const res = compileDroneBlocksToWasm(next);
        if (res.ok) { saveProgress(); if (workspace) workspace.markDirty(); renderAll(); }
      }),
      mkRowBtn('×', 'is-del', 'Delete line', false, () => {
        const next = droneBlocks.slice();
        next.splice(bi, 1);
        const res = compileDroneBlocksToWasm(next);
        if (res.ok) {
          saveProgress();
          telemetry?.emit('sandbox_op_delete', { idx: bi });
          if (workspace) workspace.markDirty();
          renderAll();
        }
      })
    );
    li.append(acts);

    li.addEventListener('click', () => {
      if (isLibCall && imm === 256) {
        libExpanded = (libExpanded === i) ? -1 : i;
        renderProgram();
      } else {
        openSheet(bi);
      }
    });
    list.append(li);

    if (isLibCall && imm === 256 && libExpanded === i) {
      const exp = h('li', 'rf-lib-expand mono');
      const head = h('div', 'rf-sheet-head');
      head.append(h('strong', null, `drill_init (I2C ROM · ${ex.rf_lib_len()} lines)`));
      const ed = h('button', 'rf-btn rf-pill', 'Edit call');
      ed.type = 'button';
      ed.addEventListener('click', (e) => { e.stopPropagation(); openSheet(bi); });
      head.append(ed);
      exp.append(head);
      const ln = ex.rf_lib_len();
      for (let k = 0; k < ln; k++) {
        exp.append(h('div', null, `${String(k * 4).padStart(2, '0')}  ${core.s('rf_fmt_lib', k)}`));
      }
      list.append(exp);
    }
  }
  syncDroneAsmCanvas();
}

function renderWideLeft() {
  const el = $('rf-wide-left');
  if (!el || window.innerWidth < 1200) return;
  el.replaceChildren();
  const isaBox = h('div', 'rf-tree-box');
  const a64 = isArm64();
  isaBox.append(
    h('strong', null, a64 ? `ARM64 Tree · Tier ${ex.rf_arm64_tier()}/7` : `RV32I Tree · Tier ${ex.rf_unlocked_tier()}/11`),
    h('div', 'rf-mmio', a64 ? 'Dual-Issue +25% active · AArch64 + NEON ops' : 'Tap ⚡ Bank to open full 5-branch Skill Tree')
  );
  const openT = h('button', 'rf-btn rf-primary', 'Open Full Skill Tree');
  openT.type = 'button';
  openT.addEventListener('click', openTree);
  isaBox.append(openT);
  el.append(isaBox);

  const romBox = h('div', 'rf-tree-box');
  romBox.append(
    h('strong', null, 'Library ROMs & Buses'),
    h('div', 'rf-mmio', `I2C Drill: ${ex.rf_drill_unlocked() ? 'Ready' : 'Locked'} · SPI Scan: ${ex.rf_spi_unlocked() ? 'Ready' : 'Locked'} · UART: ${ex.rf_uart_unlocked() ? 'Ready' : 'Locked'}`)
  );
  const openB = h('button', 'rf-btn', 'Open Bus Logic Analyser');
  openB.type = 'button';
  openB.addEventListener('click', openI2c);
  romBox.append(openB);
  el.append(romBox);
}

function computeFunnelHint() {
  if (!ex) return null;
  const w = ex.rf_w();
  const h = ex.rf_h();
  const ft = ex.rf_field_tier();
  const bytes = ex.mt_w_recovered_bytes ? (ex.mt_w_recovered_bytes() >>> 0) : (ex.rf_bank_power() >>> 0);
  const a64 = isArm64();

  const n = ex.rf_prog_len();
  let hasRepair = false, hasMove = false, hasLi = false, hasLoop = false, hasSense = false;
  for (let i = 0; i < n; i++) {
    const op = ex.rf_instr_op(i);
    const imm = ex.rf_instr_imm(i);
    if ((op === 5 && imm === 4) || (op >= 18 && op <= 20)) hasRepair = true;
    if ((op === 5 && imm === 0) || op === 18) hasMove = true;
    if (op === 0) hasLi = true;
    if (op === 11 || (op >= 6 && op <= 9)) hasLoop = true;
    if (op === 4 && (imm === 8 || imm === 24 || imm === 20)) hasSense = true;
  }

  const stage = `${w}×${h}`;
  if (ft === 0) {
    if (!hasRepair) {
      return {
        stage,
        msg: 'Add REPAIR to mine this bit (+1 B/tick), then tap ▶ Run. Mining + the Bit puzzle in Map (+40 B) gives 50 B to unlock 2×1 & MOVE.',
        code: a64
          ? 'str xzr, [x28, #REPAIR]   // mine cell (+1 B/tick)'
          : 'sw x0, REPAIR(gp)         # mine cell (+1 B/tick)',
      };
    }
    if (bytes >= 50) {
      return {
        stage,
        msg: `You have ${bytes} B — enough to expand! Open Upgrades → Expand to 2×1 to unlock MOVE, li & j.`,
        code: '',
      };
    }
    return null;
  }
  if (ft === 1) {
    if (!hasLi || !hasMove) {
      return {
        stage,
        msg: '2 bits live! Store EAST (1) in a register, REPAIR the current cell, then MOVE east (wraps around) and loop with j -8 to mine both bits (+2 B/t).',
        code: a64
          ? 'mov x0, #EAST             // 1 = east\nstr xzr, [x28, #REPAIR]   // mine current cell\nstr x0, [x28, #MOVE]      // step east (wraps 2×1)\nb #-8                     // loop REPAIR + MOVE'
          : 'li t0, EAST               # 1 = east\nsw x0, REPAIR(gp)         # mine current cell\nsw t0, MOVE(gp)           # step east (wraps 2×1)\nj -8                      # loop REPAIR + MOVE',
      };
    }
    if (!hasLoop) {
      return {
        stage,
        msg: 'Add a jump at the end so the drone repeats REPAIR + MOVE continuously instead of halting.',
        code: a64
          ? 'b #-8                     // loop back to REPAIR'
          : 'j -8                      # loop back to REPAIR',
      };
    }
    if (bytes >= 140) {
      return {
        stage,
        msg: `You have ${bytes} B! Open Upgrades → Expand to 4×1 (Nibble) for 4× mining throughput.`,
        code: '',
      };
    }
    return null;
  }
  if (ft === 2) {
    if (!hasMove || !hasLoop) {
      return {
        stage,
        msg: '4-bit strip! Load EAST into a register, then loop REPAIR + MOVE to keep all 4 cells glowing (+4 B/t).',
        code: a64
          ? 'mov x0, #EAST\nstr xzr, [x28, #REPAIR]\nstr x0, [x28, #MOVE]\nb #-8'
          : 'li t0, EAST               # walk east across 4 bits\nsw x0, REPAIR(gp)         # mine cell\nsw t0, MOVE(gp)           # advance (wraps at edge)\nj -8                      # repeat',
      };
    }
    if (bytes >= 420) {
      return {
        stage,
        msg: `You have ${bytes} B! Open Upgrades → Expand to 4×4 (2D grid).`,
        code: '',
      };
    }
    return null;
  }
  if (ft === 3) {
    if (!hasMove || !hasLoop) {
      return {
        stage,
        msg: '2D 4×4 grid! Sweep a row with a counter (addi + bne), then step SOUTH to drop to the next row.',
        code: a64
          ? 'mov x0, #EAST\nmov x1, #SOUTH\nmov x2, #4\nstr xzr, [x28, #REPAIR]\nstr x0, [x28, #MOVE]\nsubs x2, x2, #1\ncbnz x2, #-12\nstr x1, [x28, #MOVE]\nb #-24'
          : 'li t0, EAST               # row direction\nli t1, SOUTH              # next-row direction\nli t2, 4                  # 4 cells per row\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)\naddi t2, t2, -1\nbne t2, x0, -12           # finish row\nsw t1, MOVE(gp)           # drop down 1 row\nj -24                     # reset counter',
      };
    }
    if (bytes >= 1400) {
      return {
        stage,
        msg: `You have ${bytes} B! Open Upgrades → Expand to 8×8 (64-bit array).`,
        code: '',
      };
    }
    return null;
  }
  if (!hasSense) {
    return {
      stage,
      msg: '8×8 full array! Poll SENSE/CELL to skip Shorts (-4 B) and double-tap Deep faults (+2 B/t).',
      code: a64
        ? 'ldr x3, [x28, #SENSE]\ncbz x3, #8\nstr xzr, [x28, #REPAIR]\nstr x0, [x28, #MOVE]'
        : 'lw t3, SENSE(gp)          # 1=needs repair, 0=healthy\nbeq t3, x0, 8             # skip healthy cells\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)',
    };
  }
  return null;
}

function renderFunnelTip() {
  const btn = $('rf-tip-btn');
  const stageEl = $('rf-funnel-stage');
  const txtEl = $('rf-funnel-txt');
  const codeEl = $('rf-funnel-code');
  const hint = computeFunnelHint();

  if (btn) {
    const lit = !!hint;
    btn.disabled = !lit;
    btn.classList.toggle('is-lit', lit);
    btn.title = lit ? `Hint available (${hint.stage})` : 'No hint available right now';
  }
  if (hint && stageEl && txtEl && codeEl) {
    stageEl.textContent = hint.stage;
    txtEl.textContent = hint.msg;
    codeEl.textContent = hint.code;
    codeEl.hidden = !hint.code;
  }
}

function renderAll(nowTs) {
  renderHud();
  renderCanvas(nowTs);
  renderShopStrip();
  renderWideLeft();
  renderProgram();
  renderFunnelTip();
}

/* --- 4-Branch Microcontroller Skill Tree Sheet (does NOT stop live repair!) --- */
function openTree() {
  renderTree();
  if (workspace) workspace.openInstrOverlay('rf-tree'); else $('rf-tree').hidden = false;
}
function closeTree() { if (workspace) workspace.closeOverlay(); else $('rf-tree').hidden = true; }

function renderTree() {
  const bank = ex.rf_bank_power();
  $('rf-tree-title').textContent = `Drone Skill Tree · ${bank} B`;
  for (const b of $('rf-tree-tabs').querySelectorAll('button')) {
    b.classList.toggle('is-on', b.dataset.branch === treeBranch);
  }

  const body = $('rf-tree-body');
  body.replaceChildren();

  if (treeBranch === 'cpu') {
    /* Branch 1: CPU Core (12 ISA tiers + Side Upgrades) */
    const nextBox = h('div', 'rf-tree-box');
    const maxU = ex.rf_unlocked_tier();
    if (maxU + 1 < TIER_UNLOCKS.length) {
      const nextTier = maxU + 1;
      const cost = ex.rf_next_cost();
      const t = TIER_UNLOCKS[nextTier];
      const dg = droneTierGate(nextTier);
      nextBox.append(h('strong', null, `Tier ${nextTier}/11 · ${t.name}`), h('div', null, t.desc));
      if (!dg.met) {
        nextBox.append(h('div', 'rf-mmio', `🔒 Joined Gate: Repair Hardware Region R${dg.reqRid} in 🧠 Memory Tree first.`));
      }
      const btn = h(
        'button',
        'rf-btn rf-primary',
        dg.met ? `Unlock ${t.name} · ${cost} B` : `🔒 Repair Region R${dg.reqRid} first (${cost} B)`
      );
      btn.type = 'button';
      btn.disabled = !dg.met || bank < cost;
      btn.addEventListener('click', () => {
        if (dg.met && ex.rf_unlock_next()) {
          syncMtBytesFromRfBank(true);
          saveProgress(); renderTree(); renderAll();
          showBanner(`Unlocked ${t.name}! Tap "▶ Watch" to see a 1-cell demo.`, true);
        }
      });
      nextBox.append(btn);
    } else {
      nextBox.append(h('strong', null, 'All 12 CPU ISA tiers unlocked (including Scratchpad RAM & Hardware IRQ)!'));
    }
    body.append(nextBox);

    const upgs = h('div', 'rf-tree-upgs');
    const names = [
      ['Tick Speed', 5], ['Fade Time', 5], ['Line Cap', 5],
      ['🧭 Gyro (has_moved)', 3], ['📡 LiDAR (SCAN)', 3], ['❄️ Thermal (STRESS)', 3],
    ];
    for (let k = 0; k < names.length; k++) {
      const lv = ex.rf_upg_level(k), cost = ex.rf_upg_cost(k);
      const card = h('div', 'rf-upg-card');
      card.append(h('strong', null, names[k][0]), h('span', 'mono', `Lv ${lv}/${names[k][1]}`));
      const btn = h('button', 'rf-btn rf-pill', cost ? `${cost} B` : 'Max');
      btn.type = 'button';
      btn.disabled = !cost || bank < cost;
      btn.addEventListener('click', () => {
        if (ex.rf_buy_upg(k)) { syncMtBytesFromRfBank(true); saveProgress(); renderTree(); renderAll(); }
      });
      card.append(btn);
      upgs.append(card);
    }
    body.append(upgs);
  } else if (treeBranch === 'arm64') {
    const hasArm = !!ex.rf_arm64_unlocked();
    const box = h('div', 'rf-tree-box');
    if (!hasArm) {
      box.append(
        h('strong', null, '⚡ Upgrade CPU: RISC-V (RV32I) → ARM64 (AArch64)'),
        h('div', null, 'Unlocks the 64-bit ARM64 architecture (+25% Dual-Issue yield), authentic AArch64 assembly (mov/str/ldr/cbnz/bl/ret), and an 8-tier ARM64 Skill Tree with Post-Indexed Repair+Step, STP Dual-Cell Burst, and 128-bit NEON 4-Cell Row Sweep!')
      );
      const btn = h('button', 'rf-btn rf-primary', 'Unlock ARM64 Architecture · 1800 B');
      btn.type = 'button';
      btn.disabled = bank < 1800;
      btn.addEventListener('click', () => {
        if (ex.rf_buy_arm64()) {
          syncMtBytesFromRfBank(true);
          saveProgress(); renderTree(); renderAll();
          showBanner('★ ARM64 (AArch64) Core Online! +25% Dual-Issue yield & new assembler active.', true);
        }
      });
      box.append(btn);
      body.append(box);
    } else {
      const a64 = isArm64();
      box.append(
        h('strong', null, a64 ? '✓ Active ISA: ARM64 (AArch64 · +25% Dual-Issue)' : 'Active ISA: RV32I (ARM64 unlocked)'),
        h('div', null, 'Switch freely between RISC-V and ARM64 at any time without losing your field or bank.')
      );
      const swBtn = h('button', 'rf-btn rf-accent', a64 ? 'Switch to RV32I' : 'Switch to ARM64 (+25% yield)');
      swBtn.type = 'button';
      swBtn.addEventListener('click', () => {
        ex.rf_set_arch(a64 ? 0 : 1);
        saveProgress(); renderTree(); renderAll();
        showBanner(a64 ? 'Switched assembler to RV32I.' : 'Switched assembler to ARM64 (+25% Dual-Issue yield)!', true);
      });
      box.append(swBtn);
      body.append(box);

      const curT = ex.rf_arm64_tier();
      const nextBox = h('div', 'rf-tree-box');
      if (curT + 1 < ARM64_TIERS.length) {
        const cost = ex.rf_arm64_next_cost();
        const t = ARM64_TIERS[curT + 1];
        nextBox.append(h('strong', null, `ARM64 Tier ${curT + 1}/7 · ${t.name}`), h('div', null, t.desc));
        const btn = h('button', 'rf-btn rf-primary', `Unlock ${t.name} · ${cost} B`);
        btn.type = 'button';
        btn.disabled = bank < cost;
        btn.addEventListener('click', () => {
          if (ex.rf_unlock_arm64_next()) {
            syncMtBytesFromRfBank(true);
            saveProgress(); renderTree(); renderAll();
            showBanner(`Unlocked ARM64 ${t.name}!`, true);
          }
        });
        nextBox.append(btn);
      } else {
        nextBox.append(h('strong', null, '★ All 8 ARM64 AArch64 + NEON tiers unlocked!'));
      }
      body.append(nextBox);

      const listBox = h('div', 'rf-tree-ores');
      ARM64_TIERS.forEach((t, idx) => {
        const card = h('div', 'rf-upg-card');
        card.append(h('strong', null, (idx <= curT ? '✓ ' : '🔒 ') + t.name), h('span', null, t.desc));
        listBox.append(card);
      });
      body.append(listBox);
    }
  } else if (treeBranch === 'buses') {
    /* Branch 2: Peripherals & Bus Drivers (I2C, SPI, UART) */
    const buses = [
      { title: 'I2C · Dual Repair Probe (0x2A)', unlocked: !!ex.rf_drill_unlocked(), desc: 'Write I2C driver → jal ra, drill_init lights 2 adjacent cells + bonus power.', step: 4 },
      { title: 'SPI · Ore Scanner (Mode 0)', unlocked: !!ex.rf_spi_unlocked(), desc: 'Write 4-wire SPI driver → jal ra, scanner_read returns row ore mask + 20t boost.', step: 5 },
      { title: 'UART · Overclock Beacon (8N1)', unlocked: !!ex.rf_uart_unlocked(), desc: 'Write UART 8N1 TX driver → jal ra, beacon_tx triggers 60t +50% Power Surge.', step: 6 },
    ];
    for (const bus of buses) {
      const box = h('div', 'rf-tree-box');
      box.append(h('strong', null, (bus.unlocked ? '✓ ' : '🔒 ') + bus.title), h('div', null, bus.desc));
      const btn = h('button', 'rf-btn ' + (bus.unlocked ? 'rf-accent' : 'rf-primary'), bus.unlocked ? 'Open Logic Analyser' : 'Write Driver in Logic Analyser');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        closeTree();
        if (workspace) workspace.openInstrOverlay('rf-i2c'); else $('rf-i2c').hidden = false;
        enterI2cStep(bus.step);
      });
      box.append(btn);
      body.append(box);
    }
  } else if (treeBranch === 'silicon') {
    /* Branch 3: Silicon & DRAM Array (Field size, Bank 1, Vein Seeder, 6 Ore Veins) */
    const fBox = h('div', 'rf-tree-box');
    const ft = ex.rf_field_tier(), fCost = ex.rf_field_cost();
    if (fCost > 0) {
      const fg = fieldTierGate(ft + 1);
      fBox.append(h('strong', null, `DRAM Grid: ${FIELD_NAMES[ft]} → ${FIELD_NAMES[ft + 1]}`));
      if (!fg.met) {
        fBox.append(h('div', 'rf-mmio', `🔒 Joined Gate: Repair ${fg.reqFixed} Memory Regions (${fg.fixed}/${fg.reqFixed}) to expand to ${FIELD_NAMES[ft + 1]}.`));
      }
      const btn = h(
        'button',
        'rf-btn rf-primary',
        fg.met ? `Expand to ${FIELD_NAMES[ft + 1]} · ${fCost} B` : `🔒 Need ${fg.reqFixed} Regions Repaired`
      );
      btn.type = 'button';
      btn.disabled = !fg.met || bank < fCost;
      btn.addEventListener('click', () => {
        if (fg.met && ex.rf_buy_field()) { syncMtBytesFromRfBank(true); saveProgress(); renderTree(); renderAll(); }
      });
      fBox.append(btn);
    } else {
      fBox.append(h('strong', null, 'DRAM Grid: 8×8 (Max per bank)'));
    }
    body.append(fBox);

    const bBox = h('div', 'rf-tree-box');
    const hasBank = !!ex.rf_bank_unlocked();
    bBox.append(
      h('strong', null, hasBank ? '✓ Dual-Bank DRAM (2 × 64 = 128 cells)' : '💾 Unlock DRAM Bank 1 (128 cells)'),
      h('div', null, 'Both banks generate power simultaneously! Switch via sw t0, BANK(gp) or the Bank 0/1 toggle.')
    );
    if (!hasBank) {
      const btn = h('button', 'rf-btn rf-primary', 'Unlock Bank 1 · 2800 B');
      btn.type = 'button';
      btn.disabled = bank < 2800;
      btn.addEventListener('click', () => {
        if (ex.rf_buy_bank()) { syncMtBytesFromRfBank(true); saveProgress(); renderTree(); renderAll(); showBanner('DRAM Bank 1 unlocked — 2 banks running in parallel!', true); }
      });
      bBox.append(btn);
    }
    const reroll = h('button', 'rf-btn', '🎲 Vein Seeder (re-roll fault map) · 50 B');
    reroll.type = 'button';
    reroll.disabled = bank < 50;
    reroll.addEventListener('click', () => {
      if (ex.rf_buy_reroll()) { syncMtBytesFromRfBank(true); saveProgress(); renderTree(); renderAll(); showBanner('Vein Seeder re-rolled fault layout across your banks!', true); }
    });
    bBox.append(reroll);
    body.append(bBox);

    const oWrap = h('div', 'rf-tree-ores');
    const om = ex.rf_ore_mask();
    for (let o = 1; o < ORES.length; o++) {
      const ore = ORES[o];
      const owned = ((om >> o) & 1) !== 0;
      const cost = ex.rf_ore_cost(o);
      const card = h('div', 'rf-upg-card');
      card.append(h('strong', null, `${ore.glyph} ${ore.name} (${ore.rate})`), h('span', null, ore.desc));
      const btn = h('button', 'rf-btn rf-pill', owned ? 'Active' : `${cost} B`);
      btn.type = 'button';
      btn.disabled = owned || bank < cost;
      btn.addEventListener('click', () => {
        if (ex.rf_buy_ore(o)) { syncMtBytesFromRfBank(true); saveProgress(); renderTree(); renderAll(); }
      });
      card.append(btn);
      oWrap.append(card);
    }
    body.append(oWrap);
  } else {
    /* Branch 4: Dual-Core Co-Processor (Core 1 Drone) */
    const cBox = h('div', 'rf-tree-box');
    const hasC1 = !!ex.rf_core1_unlocked();
    cBox.append(
      h('strong', null, hasC1 ? '✓ Core 1 Co-Processor Online' : '🤖 Unlock Core 1 Autonomous Drone'),
      h('div', null, 'Spawns a 2nd cyan-visor co-processor drone on the same persistent field — repairs alongside Core 0 and skips Shorts & Toggle cells.')
    );
    if (!hasC1) {
      const btn = h('button', 'rf-btn rf-primary', 'Unlock Core 1 Drone · 1400 B');
      btn.type = 'button';
      btn.disabled = bank < 1400;
      btn.addEventListener('click', () => {
        if (ex.rf_buy_core1()) { syncMtBytesFromRfBank(true); saveProgress(); renderTree(); renderAll(); showBanner('Core 1 Autonomous Drone deployed!', true); }
      });
      cBox.append(btn);
    } else {
      const m = ex.rf_core1_mode();
      const mBtn = h('button', 'rf-btn rf-accent', m === 0 ? 'Mode: Hunter (tap for Sweeper)' : 'Mode: Sweeper (tap for Hunter)');
      mBtn.type = 'button';
      mBtn.addEventListener('click', () => {
        ex.rf_set_core1_mode(m ? 0 : 1);
        saveProgress(); renderTree(); renderAll();
      });
      cBox.append(mBtn);
    }
    body.append(cBox);
  }

  const neon = !!ex.rf_neon_get();
  $('rf-neon-btn').textContent = neon ? 'Bloom: Neon (vis_core)' : 'Bloom: Soft pastel';
}

/* --- Isolated 1-2 Cell Single-Instruction Demo (Watch NEVER shows solutions) --- */
function closeDemo() {
  if (demoTimer) { clearInterval(demoTimer); demoTimer = 0; }
  if (workspace) workspace.closeOverlay(); else $('rf-demo').hidden = true;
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
  if (workspace) workspace.openInstrOverlay('rf-demo'); else $('rf-demo').hidden = false;
}

/* --- Human-friendly instruction editor (unlock-gated, live-edit safe) --- */
function slotLabel(off, isStore) {
  if (off === 12 && isStore) return 'TURN';
  return MMIO_SLOTS[off] || String(off);
}

function getCurrentLineIdx() {
  ensureBlocksSynced();
  if (editIdx >= 0 && editIdx < droneBlocks.length) return droneBlocks[editIdx]._flatStart | 0;
  if (insertAtIdx >= 0 && insertAtIdx < droneBlocks.length) return droneBlocks[insertAtIdx]._flatStart | 0;
  return ex.rf_prog_len();
}

function commitSheetDraft(d) {
  ensureBlocksSynced();
  const { op, rd, rs1, rs2, imm } = d;
  const isNew = editIdx < 0;
  const at = (insertAtIdx >= 0 && insertAtIdx <= droneBlocks.length) ? insertAtIdx : droneBlocks.length;
  const next = droneBlocks.slice();
  const blk = { kind: 'op', op, rd, rs1, rs2, imm };
  if (isNew) next.splice(at, 0, blk);
  else next[editIdx] = blk;
  const res = compileDroneBlocksToWasm(next);
  if (!res.ok) {
    const msg = res.error || 'Could not update instruction.';
    const noteEl = $('rf-sheet-note');
    if (noteEl) { noteEl.textContent = msg; noteEl.hidden = false; }
    showBanner(msg, false);
    return false;
  }
  saveProgress();
  telemetry?.emit(isNew ? 'sandbox_op_insert' : 'sandbox_op_edit', { op, rd, rs1, rs2, imm, at });
  if (workspace) workspace.markDirty();
  closeSheet();
  renderAll();
  return true;
}

function fmtDraft(d = draft) {
  const rn = (r) => regName(r);
  if (isArm64()) {
    if (d.op === 18) return `str xzr, [x28, #REPAIR], #${DIRS[d.imm & 3]}`;
    if (d.op === 19) return 'stp x0, x1, [x28, #REPAIR]  // dual-cell burst';
    if (d.op === 20) return 'st1 {v0.4s}, [x28, #REPAIR]  // NEON 4-cell sweep';
    if (d.op === 0) {
      const val = ((d.rd === 5 || d.rd === 6) && d.imm >= 0 && d.imm <= 3) ? ('#' + DIRS[d.imm]) : ('#' + d.imm);
      return `mov ${rn(d.rd)}, ${val}`;
    }
    if (d.op === 1) return d.imm < 0 ? `subs ${rn(d.rd)}, ${rn(d.rs1)}, #${-d.imm}` : `adds ${rn(d.rd)}, ${rn(d.rs1)}, #${d.imm}`;
    if (d.op === 4) return `ldr ${rn(d.rd)}, [${rn(d.rs1)}, #${d.rs1 === 3 ? slotLabel(d.imm, false) : d.imm}]`;
    if (d.op === 5) return `str ${rn(d.rs2)}, [${rn(d.rs1)}, #${d.rs1 === 3 ? slotLabel(d.imm, true) : d.imm}]`;
    if (d.op === 6 && d.rs2 === 0) return `cbz ${rn(d.rs1)}, #${d.imm}`;
    if (d.op === 7 && d.rs2 === 0) return `cbnz ${rn(d.rs1)}, #${d.imm}`;
    if (d.op >= 6 && d.op <= 9) return `${ARM64_OPS[d.op]} ${rn(d.rs1)}, ${rn(d.rs2)}, #${d.imm}`;
    if (d.op === 10 && d.rd === 1 && d.imm === 256) return 'bl drill_init';
    if (d.op === 10 && d.rd === 1 && d.imm === 512) return 'bl scanner_read';
    if (d.op === 10 && d.rd === 1 && d.imm === 768) return 'bl beacon_tx';
    if (d.op === 10 && d.rd === 1 && d.imm === 1024) return 'bl has_moved';
    if (d.op === 10) return `bl #${d.imm}`;
    if (d.op === 11) return `b #${d.imm}`;
    if (d.op === 17) return 'ret';
    if (d.op === 2 || d.op === 3 || d.op === 15 || d.op === 16) return `${ARM64_OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
    return `${ARM64_OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, #${d.imm}`;
  }
  if (d.op === 0) {
    const val = ((d.rd === 5 || d.rd === 6) && d.imm >= 0 && d.imm <= 3) ? DIRS[d.imm] : String(d.imm);
    return `li ${rn(d.rd)}, ${val}`;
  }
  if (d.op === 4) return `lw ${rn(d.rd)}, ${d.rs1 === 3 ? slotLabel(d.imm, false) : d.imm}(${rn(d.rs1)})`;
  if (d.op === 5) return `sw ${rn(d.rs2)}, ${d.rs1 === 3 ? slotLabel(d.imm, true) : d.imm}(${rn(d.rs1)})`;
  if (d.op === 11) return `j ${d.imm}`;
  if (d.op === 17 && d.rd === 0 && d.rs1 === 1 && d.imm === 0) return 'ret';
  if (d.op === 17) return `jalr ${rn(d.rd)}, ${d.imm}(${rn(d.rs1)})`;
  if (d.op === 10 && d.rd === 1 && d.imm === 256) return 'jal ra, drill_init';
  if (d.op === 10 && d.rd === 1 && d.imm === 512) return 'jal ra, scanner_read';
  if (d.op === 10 && d.rd === 1 && d.imm === 768) return 'jal ra, beacon_tx';
  if (d.op === 10 && d.rd === 1 && d.imm === 1024) return 'jal ra, has_moved';
  if (d.op === 10) return `jal ${rn(d.rd)}, ${d.imm}`;
  if (d.op >= 6 && d.op <= 9) return `${OPS[d.op]} ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
  if (d.op === 2 || d.op === 3 || d.op === 15 || d.op === 16) return `${OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
  return `${OPS[d.op]} ${rn(d.rd)}, ${rn(d.rs1)}, ${d.imm}`;
}

function describeJumpTarget(imm) {
  const curIdx = getCurrentLineIdx();
  const n = ex.rf_prog_len();
  const tgtIdx = curIdx + Math.round(imm / 4);
  if (imm % 4 === 0 && tgtIdx >= 0 && tgtIdx < n) {
    const code = core.s('rf_fmt_instr', tgtIdx, 0);
    return `Line ${String(tgtIdx * 4).padStart(2, '0')} (${code})`;
  }
  if (imm % 4 === 0 && tgtIdx === n) return 'End of program';
  return `${imm >= 0 ? '+' : ''}${imm} bytes`;
}

function describeDraft(d = draft) {
  const rn = (r) => regName(r);
  if (d.op === 5) {
    if (d.rs1 === 3) {
      if (d.imm === 4) return 'Pulse the repair beam on the cell under the drone.';
      if (d.imm === 0) return `Step the drone 1 cell in the direction held in ${rn(d.rs2)}.`;
      const s = WRITE_SLOTS.find((x) => x.imm === d.imm);
      return s ? `${s.hint} (using ${rn(d.rs2)}).` : `Write ${rn(d.rs2)} to drone I/O slot ${d.imm}.`;
    }
    return `Save ${rn(d.rs2)} into stack RAM at ${d.imm}(${rn(d.rs1)}).`;
  }
  if (d.op === 4) {
    if (d.rs1 === 3) {
      const s = READ_SLOTS.find((x) => x.imm === d.imm);
      return s ? `Read ${s.name} into ${rn(d.rd)} — ${s.hint}.` : `Read drone sensor ${d.imm} into ${rn(d.rd)}.`;
    }
    return `Load value from stack RAM ${d.imm}(${rn(d.rs1)}) into ${rn(d.rd)}.`;
  }
  if (d.op === 0) {
    const dirNote = (d.imm >= 0 && d.imm <= 3) ? ` (${DIR_ARROWS[d.imm]} ${DIRS[d.imm]})` : '';
    return `Store ${d.imm}${dirNote} into ${rn(d.rd)}.`;
  }
  if (d.op === 1) {
    if (d.rd === d.rs1 && d.imm < 0) return `Subtract ${-d.imm} from ${rn(d.rd)}.`;
    if (d.rd === d.rs1 && d.imm >= 0) return `Add ${d.imm} to ${rn(d.rd)}.`;
    return `Set ${rn(d.rd)} = ${rn(d.rs1)} ${d.imm < 0 ? '-' : '+'} ${Math.abs(d.imm)}.`;
  }
  if (d.op === 2) return `Set ${rn(d.rd)} = ${rn(d.rs1)} + ${rn(d.rs2)}.`;
  if (d.op === 3) return `Set ${rn(d.rd)} = ${rn(d.rs1)} - ${rn(d.rs2)}.`;
  if (d.op === 11) return `Jump unconditionally to ${describeJumpTarget(d.imm)}.`;
  if (d.op >= 6 && d.op <= 9) {
    const sym = ['==', '≠', '<', '≥'][d.op - 6];
    const rhs = d.rs2 === 0 ? '0' : rn(d.rs2);
    return `If ${rn(d.rs1)} ${sym} ${rhs}, jump to ${describeJumpTarget(d.imm)}.`;
  }
  if (d.op === 10) {
    const helper = ROM_HELPERS.find((x) => x.imm === d.imm);
    if (helper) return `Call ROM helper ${helper.name} — ${helper.hint}.`;
    return `Call subroutine at ${describeJumpTarget(d.imm)} and save return address in ${rn(d.rd)}.`;
  }
  if (d.op === 12) return `Keep only bits matching mask ${d.imm}: ${rn(d.rd)} = ${rn(d.rs1)} & ${d.imm}.`;
  if (d.op === 13) return `Shift ${rn(d.rs1)} left by ${d.imm} bit${d.imm === 1 ? '' : 's'} into ${rn(d.rd)}.`;
  if (d.op === 14) return `Shift ${rn(d.rs1)} right by ${d.imm} bit${d.imm === 1 ? '' : 's'} into ${rn(d.rd)}.`;
  if (d.op === 15) return `Bitwise OR: ${rn(d.rd)} = ${rn(d.rs1)} | ${rn(d.rs2)}.`;
  if (d.op === 16) return `Bitwise XOR: ${rn(d.rd)} = ${rn(d.rs1)} ^ ${rn(d.rs2)}.`;
  if (d.op === 17) return 'Return to the instruction after the last call (jal / bl).';
  if (d.op === 18) return `Repair current cell and step ${DIR_ARROWS[d.imm & 3]} ${DIRS[d.imm & 3]} in a single tick.`;
  if (d.op === 19) return 'Restore the current cell and its eastern neighbour in 1 tick.';
  if (d.op === 20) return 'SIMD sweep: restore 4 cells in the current row in 1 tick.';
  return '';
}

let sheetPresetEntries = [];

function isPresetMatch(p, loopOff) {
  const immVal = p.autoLoop ? loopOff : p.imm;
  if (draft.op !== p.op || draft.rs1 !== p.rs1) return false;
  if (p.op === 0) return draft.imm >= 0 && draft.imm <= 3 && (draft.rd === 5 || draft.rd === 6);
  if (p.op === 5 && p.imm === 0) return draft.imm === 0;
  return draft.rd === p.rd && draft.rs2 === p.rs2 && draft.imm === immVal;
}

function syncPresetHighlight() {
  for (const entry of sheetPresetEntries) {
    const matched = isPresetMatch(entry.preset, entry.loopOff);
    entry.el.classList.toggle('is-on', matched);
    entry.el.setAttribute('aria-pressed', matched ? 'true' : 'false');
  }
}

function updateSheetPreview() {
  const ok = !!ex.rf_op_unlocked(draft.op, draft.rs1, draft.imm);
  $('rf-preview').textContent = ok ? fmtDraft() : fmtDraft() + '  (locked)';
  const descEl = $('rf-preview-desc');
  if (descEl) {
    descEl.textContent = ok
      ? describeDraft()
      : 'This combination is still locked — unlock more instructions in Upgrades or the Memory Tree.';
    descEl.classList.toggle('is-locked', !ok);
  }
  $('rf-sheet-save').disabled = !ok;
  syncPresetHighlight();
}

function makeRegSelect(curVal, ids, onChange) {
  const sel = h('select', 'rf-field-sel mono');
  const list = ids.includes(curVal) ? ids : [curVal, ...ids];
  for (const id of list) {
    const role = REG_ROLES[id] || '';
    const opt = h('option', '', role ? `${regName(id)} — ${role}` : regName(id));
    opt.value = String(id);
    if (id === curVal) opt.selected = true;
    sel.append(opt);
  }
  sel.addEventListener('change', () => onChange(parseInt(sel.value, 10)));
  return sel;
}

function makeFieldRow(labelText, controlEl, hintText = '') {
  const row = h('div', 'rf-field-row');
  row.append(h('label', 'rf-field-lbl', labelText));
  const body = h('div', 'rf-field-ctrl');
  body.append(controlEl);
  if (hintText) body.append(h('div', 'rf-field-hint', hintText));
  row.append(body);
  return row;
}

function makeNumberInput(val, min, max, step, onLive) {
  const inp = h('input', 'rf-field-num mono');
  inp.type = 'number';
  inp.min = String(min);
  inp.max = String(max);
  inp.step = String(step);
  inp.value = String(val);
  inp.addEventListener('input', () => {
    const n = parseInt(inp.value, 10);
    if (!Number.isNaN(n)) onLive(Math.max(min, Math.min(max, n)));
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !$('rf-sheet-save').disabled) {
      e.preventDefault();
      commitSheetDraft(draft);
    }
  });
  return inp;
}

function makeJumpTargetRow(fWrap) {
  ensureBlocksSynced();
  const curIdx = getCurrentLineIdx();
  const n = ex.rf_prog_len();
  const wrap = h('div', 'rf-jump-ctrl');
  const sel = h('select', 'rf-field-sel mono');
  let matched = false;

  const macroBlocks = droneBlocks.filter((b) => b.kind === 'macro' && (b._flatLen | 0) > 0);
  const macroAtFlat = new Map();
  for (const b of macroBlocks) macroAtFlat.set(b._flatStart | 0, b.name);

  if (macroBlocks.length > 0) {
    const mGroup = h('optgroup', '', '');
    mGroup.label = 'Macros in program';
    for (const b of macroBlocks) {
      const mStart = b._flatStart | 0;
      const off = (mStart - curIdx) * 4;
      const opt = h('option', '', `@${b.name}() · Line ${String(mStart * 4).padStart(2, '0')} (${off >= 0 ? '+' : ''}${off})`);
      opt.value = String(off);
      if (!matched && draft.imm === off) { opt.selected = true; matched = true; }
      mGroup.append(opt);
    }
    sel.append(mGroup);
  }

  const lGroup = macroBlocks.length > 0 ? h('optgroup', '', '') : sel;
  if (lGroup !== sel) lGroup.label = 'Program lines';
  for (let i = 0; i < n; i++) {
    const off = (i - curIdx) * 4;
    const code = core.s('rf_fmt_instr', i, 0);
    const mTag = macroAtFlat.has(i) ? ` [@${macroAtFlat.get(i)}()]` : '';
    const opt = h('option', '', `Line ${String(i * 4).padStart(2, '0')} · ${code}${mTag} (${off >= 0 ? '+' : ''}${off})`);
    opt.value = String(off);
    if (!matched && draft.imm === off) { opt.selected = true; matched = true; }
    lGroup.append(opt);
  }
  if (lGroup !== sel) sel.append(lGroup);
  const endOff = (n - curIdx) * 4;
  const endOpt = h('option', '', `End of program (${endOff >= 0 ? '+' : ''}${endOff})`);
  endOpt.value = String(endOff);
  if (!matched && draft.imm === endOff) { endOpt.selected = true; matched = true; }
  sel.append(endOpt);

  const customOpt = h('option', '', `Custom offset (${draft.imm >= 0 ? '+' : ''}${draft.imm} B)`);
  customOpt.value = 'custom';
  if (!matched) customOpt.selected = true;
  sel.append(customOpt);

  const numInp = makeNumberInput(draft.imm, -256, 768, 4, (v) => {
    draft.imm = v;
    let found = false;
    for (const o of sel.options) {
      if (o.value === String(v)) { sel.value = String(v); found = true; break; }
    }
    if (!found) {
      customOpt.textContent = `Custom offset (${v >= 0 ? '+' : ''}${v} B)`;
      sel.value = 'custom';
    }
    updateSheetPreview();
  });
  numInp.classList.add('rf-field-num-sm');
  numInp.setAttribute('aria-label', 'Byte offset');

  sel.addEventListener('change', () => {
    if (sel.value === 'custom') return;
    draft.imm = parseInt(sel.value, 10);
    numInp.value = String(draft.imm);
    updateSheetPreview();
  });

  const numWrap = h('div', 'rf-offset-wrap');
  numWrap.append(h('span', 'rf-offset-tag', 'Bytes'), numInp);
  wrap.append(sel, numWrap);
  fWrap.append(makeFieldRow('Jump to', wrap, 'Each line is 4 bytes — picking a line computes the byte offset automatically.'));
}

/* --- IDE-style Op Categories (Load/Store, Bitwise & Math, Branching) & Compact Snippet Bar --- */
const OP_CAT_LIST = [
  { key: 'ls',  label: 'Load / Store' },
  { key: 'bit', label: 'Bitwise & Math' },
  { key: 'br',  label: 'Branching' },
];
function opCategory(opIdx) {
  if (opIdx === 0 || opIdx === 4 || opIdx === 5 || opIdx >= 18) return 'ls';
  if (opIdx === 1 || opIdx === 2 || opIdx === 3 || (opIdx >= 12 && opIdx <= 16)) return 'bit';
  return 'br';
}
function presetGroupLabel(p) {
  if (p.op === 4 && p.rs1 === 3) return 'Sensors (lw)';
  if ((p.op === 5 && p.rs1 === 3) || p.op === 0 || p.op >= 18) return 'Drone & Direction';
  if (p.op === 12 || p.op === 13 || p.op === 14 || p.op === 15 || p.op === 16) return 'Bitwise';
  return 'Loops & Counters';
}
function isPinnedPreset(p) {
  if (p.op === 5 && p.rs1 === 3 && (p.imm === 4 || p.imm === 0)) return true; // Repair, Move
  if (p.op === 4 && p.rs1 === 3 && (p.imm === 8 || p.imm === 24)) return true; // SENSE, CELL
  return false;
}
function shortPinLabel(p) {
  if (p.op === 5 && p.imm === 4) return 'Repair';
  if (p.op === 5 && p.imm === 0) return 'Move';
  if (p.op === 4 && p.imm === 8) return 'SENSE';
  if (p.op === 4 && p.imm === 24) return 'CELL';
  return p.title || p.label;
}
function renderSnippetBar(pWrap, selEl, presetList, loopOff, currentDraft, entriesOut, onSelect, onInstant) {
  pWrap.replaceChildren();
  entriesOut.length = 0;
  const unlocked = [];
  for (const p of presetList) {
    const immVal = p.autoLoop ? loopOff : p.imm;
    if (!ex.rf_op_unlocked(p.op, p.rs1, immVal)) continue;
    unlocked.push({ p, immVal });
  }
  const matchFn = (p, immVal) => {
    if (currentDraft.op !== p.op || currentDraft.rs1 !== p.rs1) return false;
    if (p.op === 0) return currentDraft.imm >= 0 && currentDraft.imm <= 3 && (currentDraft.rd === 5 || currentDraft.rd === 6);
    if (p.op === 5 && p.imm === 0) return currentDraft.imm === 0;
    return currentDraft.rd === p.rd && currentDraft.rs2 === p.rs2 && currentDraft.imm === immVal;
  };
  for (const { p, immVal } of unlocked) {
    if (!isPinnedPreset(p)) continue;
    const isMatch = matchFn(p, immVal);
    const chip = h('button', 'rf-pin-chip mono' + (isMatch ? ' is-on' : ''), shortPinLabel(p));
    chip.type = 'button';
    chip.title = `${p.title || p.label} (${p.label}) — click to load, double-click to execute`;
    chip.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    chip.addEventListener('click', () => onSelect({ op: p.op, rd: p.rd, rs1: p.rs1, rs2: p.rs2, imm: immVal }));
    chip.addEventListener('dblclick', () => onInstant({ op: p.op, rd: p.rd, rs1: p.rs1, rs2: p.rs2, imm: immVal }));
    entriesOut.push({ el: chip, preset: p, loopOff });
    pWrap.append(chip);
  }
  if (selEl) {
    selEl.replaceChildren();
    const defOpt = h('option', '', 'Snippets ▾');
    defOpt.value = '';
    selEl.append(defOpt);
    const groups = new Map();
    unlocked.forEach((item, idx) => {
      const g = presetGroupLabel(item.p);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push({ ...item, idx });
    });
    for (const [gLabel, items] of groups.entries()) {
      const og = document.createElement('optgroup');
      og.label = gLabel;
      for (const { p, immVal, idx } of items) {
        const asmText = p.autoLoop ? (isArm64() ? `b #${immVal}` : `j ${immVal}`) : p.label;
        const opt = h('option', '', `${p.title || p.label}  (${asmText})`);
        opt.value = String(idx);
        og.append(opt);
      }
      selEl.append(og);
    }
    selEl.onchange = () => {
      const idx = parseInt(selEl.value, 10);
      if (!Number.isNaN(idx) && unlocked[idx]) {
        const { p, immVal } = unlocked[idx];
        onSelect({ op: p.op, rd: p.rd, rs1: p.rs1, rs2: p.rs2, imm: immVal });
      }
      selEl.value = '';
    };
  }
}

let sheetOpCat = 'ls';
let labOpCat = 'ls';

function renderSheet() {
  const isAdd = editIdx < 0;
  const curIdx = getCurrentLineIdx();
  $('rf-sheet-title').textContent = isAdd
    ? (insertAtIdx >= 0 ? `Insert before Line ${String(insertAtIdx * 4).padStart(2, '0')}` : 'Add Drone Instruction')
    : `Edit Line ${String(editIdx * 4).padStart(2, '0')}`;
  $('rf-sheet-save').textContent = isAdd ? 'Insert' : 'Save';
  $('rf-sheet-del').hidden = isAdd;
  const pHint = $('rf-presets-hint');
  if (pHint) pHint.textContent = isAdd ? 'Click to load · double-click to insert' : 'Click to load into params';

  const noteEl = $('rf-sheet-note');
  if (noteEl) {
    const cap = ex.rf_line_cap ? ex.rf_line_cap() : 0;
    if (isAdd && cap > 0 && ex.rf_prog_len() >= cap) {
      noteEl.textContent = `Program is at the ${cap}-line limit — remove a line or click an existing line to edit it.`;
      noteEl.hidden = false;
    } else {
      noteEl.hidden = true;
    }
  }

  // 0. Saved Macros & Functions (Add mode)
  const macSec = $('rf-sheet-macros-sec');
  const macWrap = $('rf-sheet-macros');
  if (macSec && macWrap) {
    macWrap.replaceChildren();
    const entries = (isAdd && libUi && typeof libUi.getEntries === 'function') ? libUi.getEntries() : [];
    macSec.hidden = !isAdd || entries.length === 0;
    for (const ent of entries) {
      const btn = h('button', 'rf-sheet-macro-btn mono');
      btn.type = 'button';
      btn.append(
        h('span', 'rf-sheet-macro-tag', ent.kind === 2 ? 'MACRO' : 'FUNC'),
        document.createTextNode(`${ent.name} (${(ent.ops || []).length}L)`)
      );
      btn.addEventListener('click', () => {
        const targetAt = insertAtIdx >= 0 ? insertAtIdx : -1;
        closeSheet();
        libUi.insertByName(ent.name, targetAt);
      });
      macWrap.appendChild(btn);
    }
  }

  // 1. Compact IDE Snippet Bar (4 pinned chips + categorized dropdown)
  const pWrap = $('rf-presets');
  const presetList = isArm64() ? ARM64_PRESETS : PRESETS;
  const loopOff = curIdx > 0 ? -curIdx * 4 : 0;
  renderSnippetBar(
    pWrap, $('rf-sheet-snippet-sel'), presetList, loopOff, draft, sheetPresetEntries,
    (next) => { draft = next; sheetOpCat = opCategory(next.op); renderSheet(); },
    (next) => { draft = next; sheetOpCat = opCategory(next.op); if (isAdd) commitSheetDraft(next); else renderSheet(); }
  );

  // 2. Categorized Operation Picker (Load/Store | Bitwise & Math | Branching)
  const catWrap = $('rf-sheet-cat-tabs');
  if (catWrap) {
    catWrap.querySelectorAll('.rf-op-cat-btn').forEach((btn) => {
      const key = btn.dataset.opCat;
      btn.classList.toggle('is-on', sheetOpCat === key);
      btn.onclick = () => { sheetOpCat = key; renderSheet(); };
    });
  }
  const oWrap = $('rf-ops');
  oWrap.replaceChildren();
  const opLabels = isArm64() ? ARM64_OPS : OPS;
  opLabels.forEach((name, idx) => {
    if (opCategory(idx) !== sheetOpCat) return;
    const testImm = idx === 5 ? 4 : (idx === 4 ? 8 : (idx === 18 ? 1 : 0));
    const testRs1 = (idx === 4 || idx === 5 || idx >= 18) ? 3 : 0;
    if (!ex.rf_op_unlocked(idx, testRs1, testImm)) return;
    const b = h('button', 'rf-op-pill' + (draft.op === idx ? ' is-on' : ''));
    b.type = 'button';
    const ic = makeOpIcon(name, 'op-ic rf-op-ic');
    if (ic) b.append(ic);
    const meta = h('span', 'rf-op-meta');
    meta.append(
      h('span', 'rf-op-name mono', name),
      h('span', 'rf-op-hint', OP_HINTS[idx] || ''),
    );
    b.append(meta);
    b.addEventListener('click', () => {
      draft.op = idx;
      if (idx === 5) {
        draft.rs1 = 3;
        if (!ex.rf_op_unlocked(5, 3, draft.imm)) draft.imm = 4;
        if (draft.imm === 4) draft.rs2 = 0;
        else if (draft.rs2 === 0) draft.rs2 = 5;
      } else if (idx === 4) {
        draft.rs1 = 3;
        if (draft.rd === 0) draft.rd = 6;
        if (!READ_SLOTS.some((s) => s.imm === draft.imm) || !ex.rf_op_unlocked(4, 3, draft.imm)) draft.imm = 8;
      } else if (idx === 0) {
        if (draft.rd === 0) draft.rd = 5;
        if (draft.imm < 0 || draft.imm > 16) draft.imm = 1;
      } else if (idx === 11) {
        draft.imm = curIdx > 0 ? -curIdx * 4 : 0;
      } else if (idx >= 6 && idx <= 9) {
        if (draft.rs1 === 0) draft.rs1 = 7;
        draft.imm = curIdx > 0 ? -curIdx * 4 : 8;
      } else if (idx === 1) {
        if (draft.rd === 0) draft.rd = 7;
        if (draft.rs1 === 0) draft.rs1 = draft.rd;
        if (draft.imm === 0 || draft.imm === 4) draft.imm = -1;
      } else if (idx === 10) {
        draft.rd = 1;
        const firstHelper = ROM_HELPERS.find((x) => ex.rf_op_unlocked(10, 0, x.imm));
        draft.imm = firstHelper ? firstHelper.imm : 8;
      } else if (idx === 17) {
        draft.rd = 0; draft.rs1 = 1; draft.imm = 0;
      } else if (idx === 18) {
        draft.rs1 = 3; draft.imm = 1;
      } else if (idx === 19 || idx === 20) {
        draft.rs1 = 3; draft.imm = 4;
      } else if (idx === 12 || idx === 13 || idx === 14) {
        if (draft.rd === 0) draft.rd = 28;
        if (draft.rs1 === 0) draft.rs1 = 6;
        if (draft.imm <= 0) draft.imm = 1;
      } else {
        if (draft.rd === 0) draft.rd = 5;
        if (draft.rs1 === 0) draft.rs1 = 5;
        if (draft.rs2 === 0) draft.rs2 = 6;
      }
      renderSheet();
    });
    oWrap.append(b);
  });

  // 3. Smart Context-Aware Parameter Builder
  const fWrap = $('rf-fields');
  fWrap.replaceChildren();
  const stackUnlocked = !!ex.rf_op_unlocked(5, 2, -4);

  if (draft.op === 5) {
    // Store / Drone command
    if (stackUnlocked) {
      const seg = h('div', 'rf-chip-group');
      const bIo = h('button', 'rf-slot-chip' + (draft.rs1 === 3 ? ' is-on' : ''), 'Drone I/O (gp)');
      bIo.type = 'button';
      bIo.addEventListener('click', () => { draft.rs1 = 3; draft.imm = 4; draft.rs2 = 0; renderSheet(); });
      const bSp = h('button', 'rf-slot-chip' + (draft.rs1 === 2 ? ' is-on' : ''), 'Stack RAM (sp)');
      bSp.type = 'button';
      bSp.addEventListener('click', () => { draft.rs1 = 2; draft.imm = -4; if (draft.rs2 === 0) draft.rs2 = 5; renderSheet(); });
      seg.append(bIo, bSp);
      fWrap.append(makeFieldRow('Target', seg));
    } else if (draft.rs1 !== 3) {
      draft.rs1 = 3;
    }

    if (draft.rs1 === 3) {
      const slotsWrap = h('div', 'rf-chip-group');
      const unlockedWrite = WRITE_SLOTS.filter((s) => ex.rf_op_unlocked(5, 3, s.imm));
      let activeSlot = unlockedWrite.find((s) => s.imm === draft.imm);
      for (const s of unlockedWrite) {
        const b = h('button', 'rf-slot-chip mono' + (draft.imm === s.imm ? ' is-on' : ''), s.name);
        b.type = 'button';
        b.addEventListener('click', () => {
          draft.imm = s.imm;
          if (s.imm === 4) draft.rs2 = 0;
          else if (draft.rs2 === 0) draft.rs2 = 5;
          renderSheet();
        });
        slotsWrap.append(b);
      }
      fWrap.append(makeFieldRow('Command', slotsWrap, activeSlot ? activeSlot.hint : ''));

      if (draft.imm === 4) {
        draft.rs2 = 0;
        fWrap.append(h('div', 'rf-field-info', 'No register needed — REPAIR pulses the cell directly under the drone.'));
      } else {
        const lbl = draft.imm === 0 ? 'Direction reg' : 'Value reg';
        const hint = draft.imm === 0 ? 'Load NORTH/EAST/SOUTH/WEST into this register first using li.' : '';
        fWrap.append(makeFieldRow(lbl, makeRegSelect(draft.rs2, SRC_REG_IDS, (v) => {
          draft.rs2 = v;
          updateSheetPreview();
        }), hint));
      }
    } else {
      fWrap.append(makeFieldRow('Value reg', makeRegSelect(draft.rs2, SRC_REG_IDS, (v) => {
        draft.rs2 = v;
        updateSheetPreview();
      })));
      const offRow = h('div', 'rf-num-row');
      const num = makeNumberInput(draft.imm, -64, 60, 4, (v) => { draft.imm = v; updateSheetPreview(); });
      offRow.append(num);
      for (const q of [-4, -8, -12, -16]) {
        const b = h('button', 'rf-qchip mono' + (draft.imm === q ? ' is-on' : ''), String(q));
        b.type = 'button';
        b.addEventListener('click', () => { draft.imm = q; renderSheet(); });
        offRow.append(b);
      }
      fWrap.append(makeFieldRow('Stack offset', offRow, 'Byte offset from sp (multiples of 4).'));
    }
  } else if (draft.op === 4) {
    // Load / Read Sensor
    if (stackUnlocked) {
      const seg = h('div', 'rf-chip-group');
      const bIo = h('button', 'rf-slot-chip' + (draft.rs1 === 3 ? ' is-on' : ''), 'Drone Sensor (gp)');
      bIo.type = 'button';
      bIo.addEventListener('click', () => { draft.rs1 = 3; draft.imm = 8; renderSheet(); });
      const bSp = h('button', 'rf-slot-chip' + (draft.rs1 === 2 ? ' is-on' : ''), 'Stack RAM (sp)');
      bSp.type = 'button';
      bSp.addEventListener('click', () => { draft.rs1 = 2; draft.imm = -4; renderSheet(); });
      seg.append(bIo, bSp);
      fWrap.append(makeFieldRow('Source', seg));
    } else if (draft.rs1 !== 3) {
      draft.rs1 = 3;
    }

    fWrap.append(makeFieldRow('Save into', makeRegSelect(draft.rd, DATA_REG_IDS, (v) => {
      draft.rd = v;
      updateSheetPreview();
    })));

    if (draft.rs1 === 3) {
      const slotsWrap = h('div', 'rf-chip-group');
      const unlockedRead = READ_SLOTS.filter((s) => ex.rf_op_unlocked(4, 3, s.imm));
      const activeSlot = unlockedRead.find((s) => s.imm === draft.imm);
      for (const s of unlockedRead) {
        const b = h('button', 'rf-slot-chip mono' + (draft.imm === s.imm ? ' is-on' : ''), s.name);
        b.type = 'button';
        b.addEventListener('click', () => { draft.imm = s.imm; renderSheet(); });
        slotsWrap.append(b);
      }
      fWrap.append(makeFieldRow('Sensor', slotsWrap, activeSlot ? activeSlot.hint : ''));
    } else {
      const offRow = h('div', 'rf-num-row');
      offRow.append(makeNumberInput(draft.imm, -64, 60, 4, (v) => { draft.imm = v; updateSheetPreview(); }));
      for (const q of [-4, -8, -12, -16]) {
        const b = h('button', 'rf-qchip mono' + (draft.imm === q ? ' is-on' : ''), String(q));
        b.type = 'button';
        b.addEventListener('click', () => { draft.imm = q; renderSheet(); });
        offRow.append(b);
      }
      fWrap.append(makeFieldRow('Stack offset', offRow, 'Byte offset from sp (multiples of 4).'));
    }
  } else if (draft.op === 0) {
    // Load Immediate / Direction
    fWrap.append(makeFieldRow('Save into', makeRegSelect(draft.rd, DATA_REG_IDS, (v) => {
      draft.rd = v;
      updateSheetPreview();
    })));
    const valWrap = h('div', 'rf-val-stack');
    const dirRow = h('div', 'rf-chip-group');
    DIRS.forEach((dName, di) => {
      const b = h('button', 'rf-slot-chip' + (draft.imm === di ? ' is-on' : ''), `${DIR_ARROWS[di]} ${dName} (${di})`);
      b.type = 'button';
      b.addEventListener('click', () => { draft.imm = di; renderSheet(); });
      dirRow.append(b);
    });
    const numRow = h('div', 'rf-num-row');
    numRow.append(makeNumberInput(draft.imm, -256, 768, 1, (v) => { draft.imm = v; updateSheetPreview(); }));
    for (const q of [4, 8, 16]) {
      const b = h('button', 'rf-qchip mono' + (draft.imm === q ? ' is-on' : ''), String(q));
      b.type = 'button';
      b.addEventListener('click', () => { draft.imm = q; renderSheet(); });
      numRow.append(b);
    }
    valWrap.append(dirRow, numRow);
    fWrap.append(makeFieldRow('Value', valWrap, 'Pick a compass direction for MOVE, or enter any counter/constant.'));
  } else if (draft.op === 11) {
    // Unconditional Jump
    makeJumpTargetRow(fWrap);
  } else if (draft.op >= 6 && draft.op <= 9) {
    // Conditional Branch
    const sym = ['==', '≠', '<', '≥'][draft.op - 6];
    const condRow = h('div', 'rf-cond-row');
    condRow.append(
      makeRegSelect(draft.rs1, SRC_REG_IDS, (v) => { draft.rs1 = v; updateSheetPreview(); }),
      h('span', 'rf-cond-op mono', sym),
      makeRegSelect(draft.rs2, SRC_REG_IDS, (v) => { draft.rs2 = v; updateSheetPreview(); }),
    );
    fWrap.append(makeFieldRow('If', condRow, 'Compare two registers (choose x0 / always 0 for zero checks).'));
    makeJumpTargetRow(fWrap);
  } else if (draft.op === 10) {
    // jal / bl (ROM helpers + subroutines)
    const helpers = ROM_HELPERS.filter((x) => ex.rf_op_unlocked(10, 0, x.imm));
    if (helpers.length) {
      const hWrap = h('div', 'rf-chip-group');
      const activeH = helpers.find((x) => x.imm === draft.imm);
      for (const hp of helpers) {
        const b = h('button', 'rf-slot-chip mono' + (draft.imm === hp.imm ? ' is-on' : ''), hp.name);
        b.type = 'button';
        b.addEventListener('click', () => { draft.rd = 1; draft.imm = hp.imm; renderSheet(); });
        hWrap.append(b);
      }
      fWrap.append(makeFieldRow('Bus Helper', hWrap, activeH ? activeH.hint : 'Pick a built-in ROM driver helper.'));
    }
    if (ex.rf_op_unlocked(10, 0, 8)) {
      makeJumpTargetRow(fWrap);
    }
  } else if (draft.op === 1 || draft.op === 12 || draft.op === 13 || draft.op === 14) {
    // Register + Immediate ALU (addi, andi, slli, srli)
    fWrap.append(makeFieldRow('Save into', makeRegSelect(draft.rd, DATA_REG_IDS, (v) => {
      draft.rd = v;
      updateSheetPreview();
    })));
    fWrap.append(makeFieldRow('Source reg', makeRegSelect(draft.rs1, SRC_REG_IDS, (v) => {
      draft.rs1 = v;
      updateSheetPreview();
    })));
    const quick = draft.op === 1 ? [-1, 1, -4, 4] : (draft.op === 12 ? [1, 3, 7, 15] : [1, 2, 4, 8]);
    const lbl = draft.op === 1 ? 'Add amount' : (draft.op === 12 ? 'Bitmask' : 'Shift bits');
    const numRow = h('div', 'rf-num-row');
    numRow.append(makeNumberInput(draft.imm, -256, 768, 1, (v) => { draft.imm = v; updateSheetPreview(); }));
    for (const q of quick) {
      const b = h('button', 'rf-qchip mono' + (draft.imm === q ? ' is-on' : ''), (draft.op === 1 && q > 0) ? `+${q}` : String(q));
      b.type = 'button';
      b.addEventListener('click', () => { draft.imm = q; renderSheet(); });
      numRow.append(b);
    }
    fWrap.append(makeFieldRow(lbl, numRow));
  } else if (draft.op === 2 || draft.op === 3 || draft.op === 15 || draft.op === 16) {
    // Register-Register ALU (add, sub, or, xor)
    fWrap.append(makeFieldRow('Save into', makeRegSelect(draft.rd, DATA_REG_IDS, (v) => {
      draft.rd = v;
      updateSheetPreview();
    })));
    fWrap.append(makeFieldRow('Left reg', makeRegSelect(draft.rs1, SRC_REG_IDS, (v) => {
      draft.rs1 = v;
      updateSheetPreview();
    })));
    fWrap.append(makeFieldRow('Right reg', makeRegSelect(draft.rs2, SRC_REG_IDS, (v) => {
      draft.rs2 = v;
      updateSheetPreview();
    })));
  } else if (draft.op === 17) {
    // ret / jalr
    fWrap.append(h('div', 'rf-field-info', 'Returns execution to the line immediately after the last jal / bl call.'));
  } else if (draft.op === 18) {
    // ARM64 post-index Repair + Step
    const dirRow = h('div', 'rf-chip-group');
    DIRS.forEach((dName, di) => {
      const b = h('button', 'rf-slot-chip' + ((draft.imm & 3) === di ? ' is-on' : ''), `${DIR_ARROWS[di]} ${dName}`);
      b.type = 'button';
      b.addEventListener('click', () => { draft.imm = di; renderSheet(); });
      dirRow.append(b);
    });
    fWrap.append(makeFieldRow('Step dir', dirRow, 'Repairs the current cell and steps 1 square in the same tick.'));
  } else if (draft.op === 19 || draft.op === 20) {
    fWrap.append(h('div', 'rf-field-info', describeDraft()));
  }

  updateSheetPreview();
}

function openSheet(idx, insertBefore = -1) {
  ensureBlocksSynced();
  editIdx = idx;
  insertAtIdx = idx < 0 ? insertBefore : -1;
  if (idx >= 0 && idx < droneBlocks.length && droneBlocks[idx].kind === 'op') {
    const b = droneBlocks[idx];
    draft = { op: b.op, rd: b.rd, rs1: b.rs1, rs2: b.rs2, imm: b.imm };
  } else {
    draft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };
  }
  sheetOpCat = opCategory(draft.op);
  renderSheet();
  if (workspace) workspace.openInstrOverlay('rf-sheet'); else $('rf-sheet').hidden = false;
}

function closeSheet() { if (workspace) workspace.closeOverlay(); else $('rf-sheet').hidden = true; insertAtIdx = -1; }

/* --- Experimentation Lab Tab (Separate Manual-Step State Machine) --- */
let labDraft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };
let labPresetEntries = [];
const labRegs = new Uint32Array(32);
let labHistory = [];
let labStepCount = 0;

function resetLabMachine() {
  labRegs.fill(0);
  if (ex) {
    labRegs[2] = ex.rf_reg(2) >>> 0; // preserve sp (stack RAM)
    labRegs[3] = ex.rf_reg(3) >>> 0; // preserve gp (REF_MMIO_BASE)
  }
  labHistory = [];
  labStepCount = 0;
  labAutoHint.clear();
  const resEl = $('rf-lab-result');
  if (resEl) {
    resEl.className = 'rf-lab-result mono';
    resEl.replaceChildren(
      h('span', 'rf-lab-res-tag', 'LAB'),
      h('span', 'rf-lab-res-msg', 'Lab state reset — run any op to step manually.'),
      makeDismissBtn(resEl, 'Dismiss lab notice'),
    );
  }
}

function isLabPresetMatch(p, loopOff) {
  const immVal = p.autoLoop ? loopOff : p.imm;
  if (labDraft.op !== p.op || labDraft.rs1 !== p.rs1) return false;
  if (p.op === 0) return labDraft.imm >= 0 && labDraft.imm <= 3 && (labDraft.rd === 5 || labDraft.rd === 6);
  if (p.op === 5 && p.imm === 0) return labDraft.imm === 0;
  return labDraft.rd === p.rd && labDraft.rs2 === p.rs2 && labDraft.imm === immVal;
}

function updateLabPreview() {
  const prevEl = $('rf-lab-preview');
  if (!prevEl || !ex) return;
  const ok = !!ex.rf_op_unlocked(labDraft.op, labDraft.rs1, labDraft.imm);
  prevEl.textContent = ok ? fmtDraft(labDraft) : fmtDraft(labDraft) + '  (locked)';
  const descEl = $('rf-lab-desc');
  if (descEl) {
    descEl.textContent = ok
      ? describeDraft(labDraft)
      : 'This combination is still locked — unlock more instructions in Upgrades or the Memory Tree.';
    descEl.classList.toggle('is-locked', !ok);
  }
  const runBtn = $('rf-lab-run');
  if (runBtn) runBtn.disabled = !ok;
  for (const entry of labPresetEntries) {
    const matched = isLabPresetMatch(entry.preset, entry.loopOff);
    entry.el.classList.toggle('is-on', matched);
    entry.el.setAttribute('aria-pressed', matched ? 'true' : 'false');
  }
}

function execLabCommand(cmd) {
  if (!ex || typeof ex.rf_exec_immediate !== 'function') return;
  if (!ex.rf_op_unlocked(cmd.op, cmd.rs1, cmd.imm)) {
    showBanner('That instruction is still locked.', false);
    return;
  }
  if (running) { userPaused = true; stopRun(); }

  const prevX = ex.rf_drone_x(), prevY = ex.rf_drone_y();
  const w = ex.rf_w();
  const prevCell = prevY * w + prevX;
  const prevTtl = ex.rf_cell_ttl(prevCell);
  const prevOre = ex.rf_cell_ore(prevCell);
  const prevRdVal = cmd.rd ? (labRegs[cmd.rd] >>> 0) : 0;
  const prevBank = ex.rf_bank_power() >>> 0;

  // Evaluate branch condition against Lab's own register state
  let branchNote = '';
  if (cmd.op >= 6 && cmd.op <= 9) {
    const a = labRegs[cmd.rs1] >>> 0;
    const b = labRegs[cmd.rs2] >>> 0;
    const taken = cmd.op === 6 ? (a === b)
      : cmd.op === 7 ? (a !== b)
      : cmd.op === 8 ? ((a | 0) < (b | 0))
      : ((a | 0) >= (b | 0));
    branchNote = `Condition ${taken ? 'TAKEN (true)' : 'NOT TAKEN (false)'}`;
  } else if (cmd.op === 11 || cmd.op === 10 || cmd.op === 17) {
    branchNote = 'Control-flow op tested in Lab';
  }

  // Isolate Lab's register file from the Code program's registers (always keeping gp=MMIO & sp=RAM valid)
  if (!labRegs[3]) labRegs[3] = ex.rf_reg(3) >>> 0;
  if (!labRegs[2]) labRegs[2] = ex.rf_reg(2) >>> 0;
  const savedCodeRegs = new Uint32Array(32);
  const hasSetReg = typeof ex.rf_set_reg === 'function';
  if (hasSetReg) {
    for (let r = 1; r < 32; r++) {
      savedCodeRegs[r] = ex.rf_reg(r) >>> 0;
      if (r !== 3) ex.rf_set_reg(r, labRegs[r] >>> 0);
    }
  }

  recordRegHint(cmd.op, cmd.rd, cmd.rs1, cmd.imm, true);
  const st = ex.rf_exec_immediate(cmd.op, cmd.rd, cmd.rs1, cmd.rs2, cmd.imm);

  if (hasSetReg) {
    for (let r = 1; r < 32; r++) {
      labRegs[r] = ex.rf_reg(r) >>> 0;
      ex.rf_set_reg(r, savedCodeRegs[r] >>> 0);
    }
  } else {
    for (let r = 1; r < 32; r++) labRegs[r] = ex.rf_reg(r) >>> 0;
  }
  labRegs[0] = 0;
  labStepCount++;

  const afterBank = ex.rf_bank_power() >>> 0;
  if (afterBank > prevBank && ex.mt_w_add_bytes) {
    const earned = afterBank - prevBank;
    ex.mt_w_add_bytes(earned);
    queueServerBytesEarn(earned);
    if (memTree) memTree.syncExternalBytes(true);
  }

  const asm = fmtDraft(cmd);
  labHistory.push({ asm, op: cmd.op, rd: cmd.rd, rs1: cmd.rs1, rs2: cmd.rs2, imm: cmd.imm });
  if (labHistory.length > 64) labHistory.shift();
  let msg = '';
  let tone = 'info';

  if (cmd.op === 4 && cmd.rs1 === 3) {
    const afterVal = labRegs[cmd.rd] >>> 0;
    const mode = labAutoHint.get(cmd.rd) || 'num';
    const dec = decodeRegValue(afterVal, mode);
    msg = `${regName(cmd.rd)} = ${(afterVal | 0) === -1 ? -1 : afterVal} → ${dec.text}`;
    tone = dec.tone;
  } else if (cmd.op === 5 && cmd.rs1 === 3 && cmd.imm === 4) {
    const afterTtl = ex.rf_cell_ttl(prevCell);
    const oreInfo = CELL_DECODE_TABLE[prevOre] || CELL_DECODE_TABLE[0];
    if (prevOre === 6) {
      msg = `✕ Hit Short at (${prevX}, ${prevY}) · -4 power (skip Shorts!)`;
      tone = 'bad';
    } else if (prevOre === 1 && prevTtl === 0 && afterTtl === 0) {
      msg = `◆ Deep cell (${prevX}, ${prevY}) · hit 1/2 — run REPAIR once more to light`;
      tone = 'warn';
    } else if (prevOre === 4 && prevTtl > 0 && afterTtl === 0) {
      msg = `⇄ Toggle cell (${prevX}, ${prevY}) flipped OFF`;
      tone = 'warn';
    } else {
      msg = `✓ Repaired (${prevX}, ${prevY}) · ${oreInfo.label} (${afterTtl}t charge)`;
      tone = 'ok';
    }
  } else if (cmd.op === 5 && cmd.rs1 === 3 && cmd.imm === 0) {
    const nx = ex.rf_drone_x(), ny = ex.rf_drone_y();
    const dir = (labRegs[cmd.rs2] >>> 0) & 3;
    if (nx === prevX && ny === prevY && (w > 1 || ex.rf_h() > 1)) {
      msg = `⚠ Move ${DIR_ARROWS[dir]} ${DIRS[dir]} BLOCKED by Glitch · stayed at (${nx}, ${ny})`;
      tone = 'bad';
    } else {
      const nextOre = CELL_DECODE_TABLE[ex.rf_cell_ore(ny * w + nx)] || CELL_DECODE_TABLE[0];
      msg = `Moved ${DIR_ARROWS[dir]} ${DIRS[dir]} → (${nx}, ${ny}) · under drone: ${nextOre.label}`;
      tone = 'ok';
    }
  } else if (branchNote) {
    msg = branchNote;
    tone = 'info';
  } else if (cmd.rd && cmd.rd !== 0) {
    const afterVal = labRegs[cmd.rd] >>> 0;
    const mode = labAutoHint.get(cmd.rd) || 'num';
    const dec = decodeRegValue(afterVal, mode);
    msg = `${regName(cmd.rd)}: ${prevRdVal} → ${afterVal} (${dec.text})`;
    tone = 'ok';
  } else {
    msg = `Executed · drone at (${ex.rf_drone_x()}, ${ex.rf_drone_y()})`;
    tone = 'ok';
  }

  const resEl = $('rf-lab-result');
  if (resEl) {
    resEl.hidden = false;
    resEl.className = 'rf-lab-result mono is-' + tone;
    resEl.replaceChildren(
      h('span', 'rf-lab-res-tag', asm),
      h('span', 'rf-lab-res-msg', msg),
      makeDismissBtn(resEl, 'Dismiss lab result'),
    );
  }

  capturePopup(performance.now());
  const wdir = ex.rf_last_wrap();
  if (wdir) wrapAnim = { dir: wdir, startTs: performance.now() };
  saveProgress();
  renderAll();
  if (st !== 0) handleStopStatus(st);
}

function renderLabPane() {
  const pWrap = $('rf-lab-presets');
  const oWrap = $('rf-lab-ops');
  const fWrap = $('rf-lab-fields');
  if (!pWrap || !oWrap || !fWrap || !ex) return;

  const curIdx = ex.rf_prog_len();
  const loopOff = curIdx > 0 ? -curIdx * 4 : 0;

  // 1. Compact IDE Snippet Bar (4 pinned chips + categorized dropdown)
  const presetList = isArm64() ? ARM64_PRESETS : PRESETS;
  renderSnippetBar(
    pWrap, $('rf-lab-snippet-sel'), presetList, loopOff, labDraft, labPresetEntries,
    (next) => { labDraft = next; labOpCat = opCategory(next.op); renderLabPane(); },
    (next) => { labDraft = next; labOpCat = opCategory(next.op); renderLabPane(); execLabCommand(next); }
  );

  // 2. Categorized Operation Picker (Load/Store | Bitwise & Math | Branching)
  const catWrap = $('rf-lab-cat-tabs');
  if (catWrap) {
    catWrap.querySelectorAll('.rf-op-cat-btn').forEach((btn) => {
      const key = btn.dataset.opCat;
      btn.classList.toggle('is-on', labOpCat === key);
      btn.onclick = () => { labOpCat = key; renderLabPane(); };
    });
  }
  oWrap.replaceChildren();
  const opLabels = isArm64() ? ARM64_OPS : OPS;
  opLabels.forEach((name, idx) => {
    if (opCategory(idx) !== labOpCat) return;
    const testImm = idx === 5 ? 4 : (idx === 4 ? 8 : (idx === 18 ? 1 : 0));
    const testRs1 = (idx === 4 || idx === 5 || idx >= 18) ? 3 : 0;
    if (!ex.rf_op_unlocked(idx, testRs1, testImm)) return;
    const b = h('button', 'rf-op-pill' + (labDraft.op === idx ? ' is-on' : ''));
    b.type = 'button';
    const ic = makeOpIcon(name, 'op-ic rf-op-ic');
    if (ic) b.append(ic);
    const meta = h('span', 'rf-op-meta');
    meta.append(
      h('span', 'rf-op-name mono', name),
      h('span', 'rf-op-hint', OP_HINTS[idx] || ''),
    );
    b.append(meta);
    b.addEventListener('click', () => {
      labDraft.op = idx;
      if (idx === 5) {
        labDraft.rs1 = 3;
        if (!ex.rf_op_unlocked(5, 3, labDraft.imm)) labDraft.imm = 4;
        if (labDraft.imm === 4) labDraft.rs2 = 0;
        else if (labDraft.rs2 === 0) labDraft.rs2 = 5;
      } else if (idx === 4) {
        labDraft.rs1 = 3;
        if (labDraft.rd === 0) labDraft.rd = 6;
        if (!READ_SLOTS.some((s) => s.imm === labDraft.imm) || !ex.rf_op_unlocked(4, 3, labDraft.imm)) labDraft.imm = 8;
      } else if (idx === 0) {
        if (labDraft.rd === 0) labDraft.rd = 5;
        if (labDraft.imm < 0 || labDraft.imm > 16) labDraft.imm = 1;
      } else if (idx === 11) {
        labDraft.imm = loopOff;
      } else if (idx >= 6 && idx <= 9) {
        if (labDraft.rs1 === 0) labDraft.rs1 = 7;
        labDraft.imm = curIdx > 0 ? loopOff : 8;
      } else if (idx === 1) {
        if (labDraft.rd === 0) labDraft.rd = 7;
        if (labDraft.rs1 === 0) labDraft.rs1 = labDraft.rd;
        if (labDraft.imm === 0 || labDraft.imm === 4) labDraft.imm = -1;
      } else if (idx === 10) {
        labDraft.rd = 1;
        const firstHelper = ROM_HELPERS.find((x) => ex.rf_op_unlocked(10, 0, x.imm));
        labDraft.imm = firstHelper ? firstHelper.imm : 8;
      } else if (idx === 17) {
        labDraft.rd = 0; labDraft.rs1 = 1; labDraft.imm = 0;
      } else if (idx === 18) {
        labDraft.rs1 = 3; labDraft.imm = 1;
      } else if (idx === 19 || idx === 20) {
        labDraft.rs1 = 3; labDraft.imm = 4;
      } else if (idx === 12 || idx === 13 || idx === 14) {
        if (labDraft.rd === 0) labDraft.rd = 28;
        if (labDraft.rs1 === 0) labDraft.rs1 = 6;
        if (labDraft.imm <= 0) labDraft.imm = 1;
      } else {
        if (labDraft.rd === 0) labDraft.rd = 5;
        if (labDraft.rs1 === 0) labDraft.rs1 = 5;
        if (labDraft.rs2 === 0) labDraft.rs2 = 6;
      }
      renderLabPane();
    });
    oWrap.append(b);
  });

  // 3. Context-Aware Parameter Builder (mirrors + Op modal)
  fWrap.replaceChildren();
  const stackUnlocked = !!ex.rf_op_unlocked(5, 2, -4);
  const mkLabNum = (val, min, max, step, onLive) => {
    const inp = h('input', 'rf-field-num mono');
    inp.type = 'number';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(val);
    inp.addEventListener('input', () => {
      const n = parseInt(inp.value, 10);
      if (!Number.isNaN(n)) onLive(Math.max(min, Math.min(max, n)));
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !$('rf-lab-run')?.disabled) {
        e.preventDefault();
        execLabCommand(labDraft);
      }
    });
    return inp;
  };

  if (labDraft.op === 5) {
    if (stackUnlocked) {
      const seg = h('div', 'rf-chip-group');
      const bIo = h('button', 'rf-slot-chip' + (labDraft.rs1 === 3 ? ' is-on' : ''), 'Drone I/O (gp)');
      bIo.type = 'button';
      bIo.addEventListener('click', () => { labDraft.rs1 = 3; labDraft.imm = 4; labDraft.rs2 = 0; renderLabPane(); });
      const bSp = h('button', 'rf-slot-chip' + (labDraft.rs1 === 2 ? ' is-on' : ''), 'Stack RAM (sp)');
      bSp.type = 'button';
      bSp.addEventListener('click', () => { labDraft.rs1 = 2; labDraft.imm = -4; if (labDraft.rs2 === 0) labDraft.rs2 = 5; renderLabPane(); });
      seg.append(bIo, bSp);
      fWrap.append(makeFieldRow('Target', seg));
    } else if (labDraft.rs1 !== 3) {
      labDraft.rs1 = 3;
    }

    if (labDraft.rs1 === 3) {
      const slotsWrap = h('div', 'rf-chip-group');
      const unlockedWrite = WRITE_SLOTS.filter((s) => ex.rf_op_unlocked(5, 3, s.imm));
      const activeSlot = unlockedWrite.find((s) => s.imm === labDraft.imm);
      for (const s of unlockedWrite) {
        const b = h('button', 'rf-slot-chip mono' + (labDraft.imm === s.imm ? ' is-on' : ''), s.name);
        b.type = 'button';
        b.addEventListener('click', () => {
          labDraft.imm = s.imm;
          if (s.imm === 4) labDraft.rs2 = 0;
          else if (labDraft.rs2 === 0) labDraft.rs2 = 5;
          renderLabPane();
        });
        slotsWrap.append(b);
      }
      fWrap.append(makeFieldRow('Command', slotsWrap, activeSlot ? activeSlot.hint : ''));
      if (labDraft.imm === 4) {
        labDraft.rs2 = 0;
        fWrap.append(h('div', 'rf-field-info', 'No register needed — REPAIR pulses the cell directly under the drone.'));
      } else {
        const lbl = labDraft.imm === 0 ? 'Direction reg' : 'Value reg';
        const hint = labDraft.imm === 0 ? 'Load NORTH/EAST/SOUTH/WEST into this register first using li.' : '';
        fWrap.append(makeFieldRow(lbl, makeRegSelect(labDraft.rs2, SRC_REG_IDS, (v) => {
          labDraft.rs2 = v;
          updateLabPreview();
        }), hint));
      }
    } else {
      fWrap.append(makeFieldRow('Value reg', makeRegSelect(labDraft.rs2, SRC_REG_IDS, (v) => {
        labDraft.rs2 = v;
        updateLabPreview();
      })));
      const offRow = h('div', 'rf-num-row');
      offRow.append(mkLabNum(labDraft.imm, -64, 60, 4, (v) => { labDraft.imm = v; updateLabPreview(); }));
      for (const q of [-4, -8, -12, -16]) {
        const b = h('button', 'rf-qchip mono' + (labDraft.imm === q ? ' is-on' : ''), String(q));
        b.type = 'button';
        b.addEventListener('click', () => { labDraft.imm = q; renderLabPane(); });
        offRow.append(b);
      }
      fWrap.append(makeFieldRow('Stack offset', offRow, 'Byte offset from sp (multiples of 4).'));
    }
  } else if (labDraft.op === 4) {
    if (stackUnlocked) {
      const seg = h('div', 'rf-chip-group');
      const bIo = h('button', 'rf-slot-chip' + (labDraft.rs1 === 3 ? ' is-on' : ''), 'Drone Sensor (gp)');
      bIo.type = 'button';
      bIo.addEventListener('click', () => { labDraft.rs1 = 3; labDraft.imm = 8; renderLabPane(); });
      const bSp = h('button', 'rf-slot-chip' + (labDraft.rs1 === 2 ? ' is-on' : ''), 'Stack RAM (sp)');
      bSp.type = 'button';
      bSp.addEventListener('click', () => { labDraft.rs1 = 2; labDraft.imm = -4; renderLabPane(); });
      seg.append(bIo, bSp);
      fWrap.append(makeFieldRow('Source', seg));
    } else if (labDraft.rs1 !== 3) {
      labDraft.rs1 = 3;
    }

    fWrap.append(makeFieldRow('Save into', makeRegSelect(labDraft.rd, DATA_REG_IDS, (v) => {
      labDraft.rd = v;
      updateLabPreview();
    })));

    if (labDraft.rs1 === 3) {
      const slotsWrap = h('div', 'rf-chip-group');
      const unlockedRead = READ_SLOTS.filter((s) => ex.rf_op_unlocked(4, 3, s.imm));
      const activeSlot = unlockedRead.find((s) => s.imm === labDraft.imm);
      for (const s of unlockedRead) {
        const b = h('button', 'rf-slot-chip mono' + (labDraft.imm === s.imm ? ' is-on' : ''), s.name);
        b.type = 'button';
        b.addEventListener('click', () => { labDraft.imm = s.imm; if (!labDraft.rd) labDraft.rd = 6; renderLabPane(); });
        slotsWrap.append(b);
      }
      fWrap.append(makeFieldRow('Sensor', slotsWrap, activeSlot ? activeSlot.hint : ''));
    } else {
      const offRow = h('div', 'rf-num-row');
      offRow.append(mkLabNum(labDraft.imm, -64, 60, 4, (v) => { labDraft.imm = v; updateLabPreview(); }));
      for (const q of [-4, -8, -12, -16]) {
        const b = h('button', 'rf-qchip mono' + (labDraft.imm === q ? ' is-on' : ''), String(q));
        b.type = 'button';
        b.addEventListener('click', () => { labDraft.imm = q; renderLabPane(); });
        offRow.append(b);
      }
      fWrap.append(makeFieldRow('Stack offset', offRow, 'Byte offset from sp (multiples of 4).'));
    }
  } else if (labDraft.op === 0) {
    fWrap.append(makeFieldRow('Save into', makeRegSelect(labDraft.rd, DATA_REG_IDS, (v) => {
      labDraft.rd = v;
      updateLabPreview();
    })));
    const valWrap = h('div', 'rf-val-stack');
    const dirRow = h('div', 'rf-chip-group');
    DIRS.forEach((dName, di) => {
      const b = h('button', 'rf-slot-chip' + (labDraft.imm === di ? ' is-on' : ''), `${DIR_ARROWS[di]} ${dName} (${di})`);
      b.type = 'button';
      b.addEventListener('click', () => { labDraft.imm = di; renderLabPane(); });
      dirRow.append(b);
    });
    const numRow = h('div', 'rf-num-row');
    numRow.append(mkLabNum(labDraft.imm, -256, 768, 1, (v) => { labDraft.imm = v; updateLabPreview(); }));
    for (const q of [4, 8, 16]) {
      const b = h('button', 'rf-qchip mono' + (labDraft.imm === q ? ' is-on' : ''), String(q));
      b.type = 'button';
      b.addEventListener('click', () => { labDraft.imm = q; renderLabPane(); });
      numRow.append(b);
    }
    valWrap.append(dirRow, numRow);
    fWrap.append(makeFieldRow('Value', valWrap, 'Pick a compass direction for MOVE, or enter any counter/constant.'));
  } else if (labDraft.op >= 6 && labDraft.op <= 9) {
    const sym = ['==', '≠', '<', '≥'][labDraft.op - 6];
    const condRow = h('div', 'rf-cond-row');
    condRow.append(
      makeRegSelect(labDraft.rs1, SRC_REG_IDS, (v) => { labDraft.rs1 = v; updateLabPreview(); }),
      h('span', 'rf-cond-op mono', sym),
      makeRegSelect(labDraft.rs2, SRC_REG_IDS, (v) => { labDraft.rs2 = v; updateLabPreview(); }),
    );
    fWrap.append(makeFieldRow('Test if', condRow, 'Tests the branch condition against live registers without altering program PC.'));
  } else if (labDraft.op === 1 || labDraft.op === 12 || labDraft.op === 13 || labDraft.op === 14) {
    fWrap.append(makeFieldRow('Save into', makeRegSelect(labDraft.rd, DATA_REG_IDS, (v) => {
      labDraft.rd = v;
      updateLabPreview();
    })));
    fWrap.append(makeFieldRow('Source reg', makeRegSelect(labDraft.rs1, SRC_REG_IDS, (v) => {
      labDraft.rs1 = v;
      updateLabPreview();
    })));
    const quick = labDraft.op === 1 ? [-1, 1, -4, 4] : (labDraft.op === 12 ? [1, 3, 7, 15] : [1, 2, 4, 8]);
    const lbl = labDraft.op === 1 ? 'Add amount' : (labDraft.op === 12 ? 'Bitmask' : 'Shift bits');
    const numRow = h('div', 'rf-num-row');
    numRow.append(mkLabNum(labDraft.imm, -256, 768, 1, (v) => { labDraft.imm = v; updateLabPreview(); }));
    for (const q of quick) {
      const b = h('button', 'rf-qchip mono' + (labDraft.imm === q ? ' is-on' : ''), (labDraft.op === 1 && q > 0) ? `+${q}` : String(q));
      b.type = 'button';
      b.addEventListener('click', () => { labDraft.imm = q; renderLabPane(); });
      numRow.append(b);
    }
    fWrap.append(makeFieldRow(lbl, numRow));
  } else if (labDraft.op === 2 || labDraft.op === 3 || labDraft.op === 15 || labDraft.op === 16) {
    fWrap.append(makeFieldRow('Save into', makeRegSelect(labDraft.rd, DATA_REG_IDS, (v) => {
      labDraft.rd = v;
      updateLabPreview();
    })));
    fWrap.append(makeFieldRow('Left reg', makeRegSelect(labDraft.rs1, SRC_REG_IDS, (v) => {
      labDraft.rs1 = v;
      updateLabPreview();
    })));
    fWrap.append(makeFieldRow('Right reg', makeRegSelect(labDraft.rs2, SRC_REG_IDS, (v) => {
      labDraft.rs2 = v;
      updateLabPreview();
    })));
  } else if (labDraft.op === 18) {
    const dirRow = h('div', 'rf-chip-group');
    DIRS.forEach((dName, di) => {
      const b = h('button', 'rf-slot-chip' + ((labDraft.imm & 3) === di ? ' is-on' : ''), `${DIR_ARROWS[di]} ${dName}`);
      b.type = 'button';
      b.addEventListener('click', () => { labDraft.imm = di; renderLabPane(); });
      dirRow.append(b);
    });
    fWrap.append(makeFieldRow('Step dir', dirRow, 'Repairs the current cell and steps 1 square in the same tick.'));
  } else {
    fWrap.append(h('div', 'rf-field-info', describeDraft(labDraft)));
  }

  updateLabPreview();
}

/* --- Keyboard Assembly Parser for Drone Sandbox (RV32I + ARM64 aliases + labels + hex/bin) --- */
const DRONE_REGS = {
  x0: 0, zero: 0, xzr: 0, ra: 1, x30: 1, lr: 1, sp: 2, gp: 3, x3: 3,
  t0: 5, x5: 5, t1: 6, x6: 6, t2: 7, x7: 7, a0: 10, x10: 10, t3: 28, x28: 28,
};
const DRONE_ARM_REGS = { x0: 5, x1: 6, x2: 7, x3: 28, x4: 10, x28: 3, x30: 1, xzr: 0, sp: 2 };
const DRONE_CONSTS = {
  NORTH: 0, EAST: 1, SOUTH: 2, WEST: 3,
  MOVE: 0, REPAIR: 4, MINE: 4, SENSE: 8, TICKS: 12, TURN: 12, POSX: 16, ROWMASK: 20, CELL: 24, ORE: 24, VAL: 28,
  GPIO: 32, SPI: 36, UART: 40, BANK: 44, MOVED: 48, SCAN: 52, STRESS: 56,
  RECON: 60, WALLS: 64,
  DRILL_INIT: 256, SCANNER_READ: 512, BEACON_TX: 768, HAS_MOVED: 1024,
};

function parseDroneInt(tok, labels, linePc) {
  if (tok == null) return NaN;
  const s = tok.trim().replace(/^#/, '');
  if (!s) return NaN;
  const up = s.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(DRONE_CONSTS, up)) return DRONE_CONSTS[up];
  if (labels && Object.prototype.hasOwnProperty.call(labels, s.toLowerCase())) {
    return labels[s.toLowerCase()] - linePc;
  }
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

function parseDroneReg(tok) {
  if (!tok) return -1;
  const k = tok.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (isArm64() && Object.prototype.hasOwnProperty.call(DRONE_ARM_REGS, k)) return DRONE_ARM_REGS[k];
  if (Object.prototype.hasOwnProperty.call(DRONE_REGS, k)) return DRONE_REGS[k];
  return -1;
}

function parseDroneMem(rawTokens, startIdx) {
  const joined = rawTokens.slice(startIdx).join(' ').trim();
  // RV32I style: REPAIR(gp) or -4(sp)
  const mRv = joined.match(/^([^(]+)\(([^)]+)\)$/);
  if (mRv) {
    const rs1 = parseDroneReg(mRv[2]);
    const imm = parseDroneInt(mRv[1], null, 0);
    if (rs1 >= 0 && !Number.isNaN(imm)) return { rs1, imm };
  }
  // ARM64 style: [x28, #REPAIR] or [x28 #REPAIR]
  const mArm = joined.match(/^\[([^\s,\]]+)(?:[\s,]+([^\]]+))?\]$/);
  if (mArm) {
    const rs1 = parseDroneReg(mArm[1]);
    const imm = mArm[2] ? parseDroneInt(mArm[2], null, 0) : 0;
    if (rs1 >= 0 && !Number.isNaN(imm)) return { rs1, imm };
  }
  return null;
}

function stripAsmComment(rawLine) {
  // Preserve ARM64 immediates like #EAST, #8, #-32, #REPAIR; strip ;, //, or # comments preceded by start-of-line or space-then-space
  return rawLine.replace(/(;|\/\/).*$/, '').replace(/(^|\s)#(?=\s|$).*$/, '').trim();
}

function parseDroneAsmLine(rawLine, labels = null, linePc = 0) {
  const noComment = stripAsmComment(rawLine);
  if (!noComment) return { empty: true };
  // Strip optional leading address prefix like "04  "
  const clean = noComment.replace(/^\d{2}\s+/, '').replace(/^[A-Za-z_][\w]*:\s*/, '').trim();
  if (!clean) return { empty: true };
  const parts = clean.split(/[\s,]+/).filter(Boolean);
  const op = parts[0].toLowerCase();
  const a = parts.slice(1);

  if (op === 'nop') return { op: 1, rd: 0, rs1: 0, rs2: 0, imm: 0 };
  if (op === 'ret') return { op: 17, rd: 0, rs1: 1, rs2: 0, imm: 0 };
  if (op === 'li' || op === 'mov') {
    const rd = parseDroneReg(a[0]), imm = parseDroneInt(a[1], labels, linePc);
    if (rd < 0 || Number.isNaN(imm)) return { error: `Use: ${op} t0, EAST` };
    return { op: 0, rd, rs1: 0, rs2: 0, imm };
  }
  if (op === 'addi' || op === 'adds' || op === 'subs') {
    const rd = parseDroneReg(a[0]), rs1 = parseDroneReg(a[1]);
    let imm = parseDroneInt(a[2], labels, linePc);
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} t2, t2, -1` };
    if (op === 'subs') imm = -imm;
    return { op: 1, rd, rs1, rs2: 0, imm };
  }
  const rOps = { add: 2, sub: 3, or: 15, orr: 15, xor: 16, eor: 16 };
  if (op in rOps) {
    const rd = parseDroneReg(a[0]), rs1 = parseDroneReg(a[1]), rs2 = parseDroneReg(a[2]);
    if (rd < 0 || rs1 < 0 || rs2 < 0) return { error: `Use: ${op} t0, t1, t2` };
    return { op: rOps[op], rd, rs1, rs2, imm: 0 };
  }
  const bitImmOps = { andi: 12, and: 12, slli: 13, lsl: 13, srli: 14, lsr: 14 };
  if (op in bitImmOps) {
    const rd = parseDroneReg(a[0]), rs1 = parseDroneReg(a[1]), imm = parseDroneInt(a[2], labels, linePc);
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} t3, t1, 1` };
    return { op: bitImmOps[op], rd, rs1, rs2: 0, imm };
  }
  if (op === 'lw' || op === 'ldr') {
    const rd = parseDroneReg(a[0]), mem = parseDroneMem(a, 1);
    if (rd < 0 || !mem) return { error: `Use: ${op} t1, SENSE(gp)` };
    return { op: 4, rd, rs1: mem.rs1, rs2: 0, imm: mem.imm };
  }
  if (op === 'sw' || op === 'str') {
    const rs2 = parseDroneReg(a[0]), mem = parseDroneMem(a, 1);
    if (rs2 < 0 || !mem) return { error: `Use: ${op} x0, REPAIR(gp)` };
    return { op: 5, rd: 0, rs1: mem.rs1, rs2, imm: mem.imm };
  }
  if (op === 'cbz' || op === 'cbnz') {
    const rs1 = parseDroneReg(a[0]), imm = parseDroneInt(a[1], labels, linePc);
    if (rs1 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} x2, -12` };
    return { op: op === 'cbz' ? 6 : 7, rd: 0, rs1, rs2: 0, imm };
  }
  const brOps = { beq: 6, bne: 7, blt: 8, 'b.lt': 8, bge: 9, 'b.ge': 9 };
  if (op in brOps) {
    const rs1 = parseDroneReg(a[0]), rs2 = parseDroneReg(a[1]), imm = parseDroneInt(a[2], labels, linePc);
    if (rs1 < 0 || rs2 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} t1, x0, 8` };
    return { op: brOps[op], rd: 0, rs1, rs2, imm };
  }
  if (op === 'j' || op === 'b') {
    const imm = parseDroneInt(a[0], labels, linePc);
    if (Number.isNaN(imm)) return { error: `Use: ${op} -8 (or label)` };
    return { op: 11, rd: 0, rs1: 0, rs2: 0, imm };
  }
  if (op === 'jal' || op === 'bl') {
    if (a.length === 1) {
      const imm = parseDroneInt(a[0], labels, linePc);
      if (Number.isNaN(imm)) return { error: `Use: ${op} drill_init` };
      return { op: 10, rd: 1, rs1: 0, rs2: 0, imm };
    }
    const rd = parseDroneReg(a[0]), imm = parseDroneInt(a[1], labels, linePc);
    if (rd < 0 || Number.isNaN(imm)) return { error: `Use: jal ra, drill_init` };
    return { op: 10, rd, rs1: 0, rs2: 0, imm };
  }
  if (op === 'jalr') {
    const rd = a.length >= 2 ? parseDroneReg(a[0]) : 0;
    const rs1 = a.length >= 2 ? parseDroneReg(a[1]) : parseDroneReg(a[0]);
    const imm = a.length >= 3 ? parseDroneInt(a[2], labels, linePc) : 0;
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: 'Use: jalr x0, ra, 0 (or ret)' };
    return { op: 17, rd, rs1, rs2: 0, imm };
  }
  if (op === 'str+') {
    const dir = a.length ? parseDroneInt(a[a.length - 1], labels, linePc) : 1;
    return { op: 18, rd: 0, rs1: 3, rs2: 0, imm: Number.isNaN(dir) ? 1 : (dir & 3) };
  }
  if (op === 'stp') {
    return { op: 19, rd: 0, rs1: 3, rs2: 0, imm: 4 };
  }
  if (op === 'st1' || op === 'st1.4s') {
    return { op: 20, rd: 0, rs1: 3, rs2: 0, imm: 4 };
  }
  if (op === 'st1m' || op === 'st1m.4s') {
    const regTok = a.find((tok) => !tok.startsWith('{') && !tok.endsWith('}'));
    const rs1 = parseDroneReg(regTok || 'x2');
    if (rs1 < 0) return { error: 'Use: st1m {v0.4s}, x2' };
    return { op: 21, rd: 0, rs1, rs2: 0, imm: 0 };
  }
  if (op === 'ctz') {
    const rd = parseDroneReg(a[0]), rs1 = parseDroneReg(a[1]);
    if (rd < 0 || rs1 < 0) return { error: 'Use: ctz x1, x2' };
    return { op: 22, rd, rs1, rs2: 0, imm: 0 };
  }
  return { error: `Unknown op "${parts[0]}"` };
}

function matchMacroDirective(body) {
  const m = body.match(/^(?:@|macro\s+)([A-Za-z_][\w]*)\s*(?:\(\s*\))?$/i);
  return m ? m[1] : null;
}

function assembleDroneText(source) {
  const rawLines = source.split('\n');
  const labels = {};
  let pc = 0;
  for (const raw of rawLines) {
    const s = stripAsmComment(raw);
    if (!s) continue;
    const m = s.match(/^([A-Za-z_][\w]*):\s*(.*)$/);
    const body = m ? m[2].trim() : s;
    if (m) labels[m[1].toLowerCase()] = pc;
    if (!body) continue;
    const macName = matchMacroDirective(body);
    if (macName) {
      const ent = findMacroByName(macName);
      pc += (ent && Array.isArray(ent.ops) ? ent.ops.length : 0) * 4;
    } else {
      pc += 4;
    }
  }
  const insns = [];
  const blocks = [];
  pc = 0;
  for (let ln = 0; ln < rawLines.length; ln++) {
    const s = stripAsmComment(rawLines[ln]);
    if (!s) continue;
    const m = s.match(/^([A-Za-z_][\w]*):\s*(.*)$/);
    const body = m ? m[2].trim() : s;
    if (!body) continue;
    const macName = matchMacroDirective(body);
    if (macName) {
      const ent = findMacroByName(macName);
      if (!ent) return { error: `Line ${ln + 1}: Unknown macro "${macName}". Save it in Macros first.` };
      blocks.push({ kind: 'macro', name: ent.name, expanded: false });
      for (const op of (ent.ops || [])) {
        insns.push({ op: op.op | 0, rd: (op.rd || 0) | 0, rs1: (op.rs1 || 0) | 0, rs2: (op.rs2 || 0) | 0, imm: (op.imm || 0) | 0 });
        pc += 4;
      }
      continue;
    }
    const parsed = parseDroneAsmLine(body, labels, pc);
    if (parsed.empty) continue;
    if (parsed.error) return { error: `Line ${ln + 1}: ${parsed.error}` };
    if (!ex.rf_op_unlocked(parsed.op, parsed.rs1, parsed.imm)) {
      return { error: `Line ${ln + 1}: "${body}" is locked — complete its lesson in 📘 Learn first.` };
    }
    insns.push(parsed);
    blocks.push({ kind: 'op', op: parsed.op, rd: parsed.rd, rs1: parsed.rs1, rs2: parsed.rs2, imm: parsed.imm });
    pc += 4;
  }
  if (insns.length > ex.rf_line_cap()) {
    return { error: `Too many lines (${insns.length}/${ex.rf_line_cap()}). Upgrade Line Cap or shorten your loop.` };
  }
  return { insns, blocks };
}

function syncCodeTextAreaFromProg() {
  const ta = $('rf-code-ta');
  if (!ta) return;
  ensureBlocksSynced();
  const lines = [];
  for (const b of droneBlocks) {
    if (b.kind === 'macro') lines.push(`@${b.name}`);
    else lines.push(core.s('rf_fmt_instr', b._flatStart | 0, 0));
  }
  ta.value = lines.join('\n');
}

/* --- 3-Bus Hardware Driver Side Puzzles & Logic Analyser (I2C, SPI, UART) --- */
function stopI2cRun() {
  if (i2cTimer) { clearInterval(i2cTimer); i2cTimer = 0; }
  $('rf-i2c-run').textContent = '▶ Run';
}

function closeI2c() {
  stopI2cRun();
  if (workspace) workspace.closeOverlay(); else $('rf-i2c').hidden = true;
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
  const stTheme = getStageTheme();
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = stTheme.die;
  ctx.fillRect(0, 0, cw, ch);

  const st = ex.i2c_w_step_idx();
  const ch1Lbl = st === 5 ? 'SCLK' : st === 6 ? 'ACTV' : 'SCL';
  const ch0Lbl = st === 5 ? 'MOSI' : st === 6 ? 'TX'   : 'SDA';

  const pLen = ex.i2c_w_trace_len();
  const tLen = ex.i2c_w_tgt_len();
  const maxN = Math.max(8, pLen, tLen);
  const left = 44, right = cw - 8;
  const stepW = Math.max(5, Math.min(26, (right - left) / Math.min(maxN, 36)));
  const scrollStart = Math.max(0, Math.max(pLen, 1) - Math.floor((right - left) / stepW));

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
      if (prevY === null) { ctx.moveTo(x, y); ctx.lineTo(x + stepW, y); }
      else {
        if (y !== prevY) ctx.lineTo(x, y);
        ctx.lineTo(x + stepW, y);
      }
      prevY = y;
    }
    ctx.stroke();
    ctx.restore();
  };

  ctx.font = '700 10px ui-monospace, monospace';
  ctx.fillStyle = stTheme.inkDim;
  ctx.fillText(ch1Lbl, 6, 34);
  ctx.fillText(ch0Lbl, 6, 92);

  drawTrace(16, 46, stTheme.isDark ? 'rgba(148,163,184,0.55)' : 'rgba(90,82,72,0.45)', tLen, (i) => ex.i2c_w_tgt_scl(i), true);
  drawTrace(72, 104, stTheme.isDark ? 'rgba(148,163,184,0.55)' : 'rgba(90,82,72,0.45)', tLen, (i) => ex.i2c_w_tgt_sda(i), true);
  drawTrace(16, 46, stTheme.isDark ? '#5eb0ef' : '#2563eb', pLen, (i) => ex.i2c_w_trace_scl(i), false);
  drawTrace(72, 104, stTheme.isDark ? '#4cc38a' : '#16834c', pLen, (i) => ex.i2c_w_trace_sda(i), false);

  const rxN = ex.i2c_w_rx_len();
  if (st <= 4 && rxN > 0) {
    const bytes = [];
    for (let i = 0; i < rxN; i++) bytes.push('0x' + ex.i2c_w_rx_byte(i).toString(16).toUpperCase().padStart(2, '0'));
    ctx.fillStyle = stTheme.ink;
    ctx.fillText('RX: ' + bytes.join(' '), left, 122);
  }
  ctx.restore();
}

function renderI2c() {
  const st = ex.i2c_w_step_idx();
  const doneMask = ex.i2c_w_done_mask();
  const ds = BUS_DATASHEETS[st === 5 ? 1 : st === 6 ? 2 : 0];
  const dsEl = $('rf-bus-datasheet');
  dsEl.replaceChildren(h('strong', null, ds.title), h('span', null, ds.body));

  const sWrap = $('rf-i2c-steps');
  sWrap.replaceChildren();
  BUS_STEP_NAMES.forEach((nm, idx) => {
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
  const unlockedMacros = [];
  if (ex.rf_drill_unlocked()) unlockedMacros.push({ name: 'jal ra, drill_init', imm: 256, note: 'I2C Dual Repair Probe' });
  if (ex.rf_spi_unlocked())   unlockedMacros.push({ name: 'jal ra, scanner_read', imm: 512, note: 'SPI Ore Scanner' });
  if (ex.rf_uart_unlocked())  unlockedMacros.push({ name: 'jal ra, beacon_tx', imm: 768, note: 'UART Beacon Surge' });

  if (unlockedMacros.length > 0) {
    libBox.hidden = false;
    libBox.replaceChildren(h('strong', null, 'Unlocked Library ROMs (zero main line-cap cost):'));
    for (const m of unlockedMacros) {
      const insBtn = h('button', 'rf-btn rf-accent', `+ Insert ${m.name} (${m.note})`);
      insBtn.type = 'button';
      insBtn.addEventListener('click', () => {
        if (ex.rf_insert(0, 10, 1, 0, 0, m.imm)) {
          dirty = true;
          saveProgress();
          closeI2c();
          showBanner(`Inserted ${m.name}! Tap ⚡ Apply to run it on your live field.`, true);
          renderAll();
        } else {
          showI2cBanner('Main line cap full — free 1 line or upgrade Line Cap.', false);
        }
      });
      libBox.append(insBtn);
    }
  } else {
    libBox.hidden = true;
  }
}

function enterI2cStep(idx) {
  stopI2cRun();
  i2cMode = 'watch';
  ex.i2c_w_load_sol(idx);
  showI2cBanner(BUS_STEP_NOTES[idx], false);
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
      showI2cBanner('★ Dual Repair Probe I2C driver matched! Saved to ROM as jal ra, drill_init.', true);
      renderAll();
    } else if (stepIdx === 5) {
      showI2cBanner('★ SPI Ore Scanner driver matched! Saved to ROM as jal ra, scanner_read.', true);
      renderAll();
    } else if (stepIdx === 6) {
      showI2cBanner('★ UART Beacon TX driver matched! Saved to ROM as jal ra, beacon_tx.', true);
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
  i2cTimer = setInterval(stepI2cOnce, ex.i2c_w_step_idx() >= 2 ? 40 : 210);
}

function openI2c() {
  if (workspace) workspace.openInstrOverlay('rf-i2c'); else $('rf-i2c').hidden = false;
  enterI2cStep(ex.i2c_w_step_idx());
}

/* --- Scoreboard, Username Profile & JSON Backup/Restore Modal --- */
function countCompletedQuests() {
  let m = ex.rf_quest_mask(), c = 0;
  for (let i = 0; i < QUESTS.length; i++) if ((m >> i) & 1) c++;
  return c;
}

async function fetchScoreboard() {
  const list = $('rf-board-list');
  list.replaceChildren(h('div', 'rf-empty', 'Loading leaderboard…'));
  try {
    const res = await fetch('./scoreboard.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const myName = getProfile().username.toLowerCase();
    list.replaceChildren();
    if (entries.length === 0) {
      list.append(h('div', 'rf-empty', 'No scores yet — be the first to submit!'));
      return;
    }
    entries.slice(0, 20).forEach((e, idx) => {
      const isMe = myName && String(e.username || '').toLowerCase() === myName;
      const row = h('div', 'rf-board-row' + (isMe ? ' is-me' : ''));
      const arch = e.arch === 'ARM64' ? 'ARM64' : 'RV32I';
      row.append(
        h('span', 'mono', `#${idx + 1}`),
        h('strong', 'mono', String(e.username || 'Player')),
        h('span', 'rf-arch-tag mono' + (arch === 'ARM64' ? ' is-arm64' : ''), arch),
        h('span', 'mono', `${fmtRate(Number(e.bestRateX10) || 0)} · ⚡${Number(e.bankPower) || 0}`)
      );
      list.append(row);
    });
  } catch {
    list.replaceChildren(h('div', 'rf-empty', 'Leaderboard offline — submit via GitHub Actions when online.'));
  }
}

function renderBoardModal() {
  const prof = getProfile();
  const inp = $('rf-username');
  if (document.activeElement !== inp) inp.value = prof.username;
  const arch = isArm64() ? 'ARM64' : 'RV32I';
  $('rf-board-me').textContent = `Current best: ${fmtRate(ex.rf_best_rate_x10())} · ⚡${ex.rf_bank_power()} · ${countCompletedQuests()}/13 quests · ${arch}`;
  $('rf-persist-stat').textContent = isStoragePersisted()
    ? '✓ Browser persistent storage granted (IndexedDB + localStorage mirrored).'
    : 'IndexedDB + localStorage auto-mirror active (download JSON for cross-device backup).';
}

function openBoard() {
  renderBoardModal();
  if (workspace) workspace.setUi({ screen: 'BOARD', overlay: 'NONE' });
  fetchScoreboard();
}
function closeBoard() { if (workspace) workspace.setUi({ screen: 'PLAY', overlay: 'NONE' }); }

function submitScoreViaGitHub() {
  const clean = setProfile($('rf-username').value);
  $('rf-username').value = clean;
  const user = clean || 'Player';
  const arch = isArm64() ? 'ARM64' : 'RV32I';
  const rateX10 = ex.rf_best_rate_x10();
  const bank = ex.rf_bank_power();
  const quests = countCompletedQuests();
  const lines = ex.rf_prog_len();
  const title = `[SCORE] ${user} (${arch}) ${fmtRate(rateX10)}`;
  const body = [
    `username: ${user}`,
    `arch: ${arch}`,
    `best_rate_x10: ${rateX10}`,
    `bank_power: ${bank}`,
    `quests: ${quests}`,
    `lines: ${lines}`,
    '',
    'Submitted from BURNOUT Refresh — GitHub Actions will merge this into web/scoreboard.json automatically.',
  ].join('\n');
  const url = `${REPO_ISSUES_NEW}?title=${encodeURIComponent(title)}&labels=scoreboard&body=${encodeURIComponent(body)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  renderBoardModal();
}

async function boot() {
  telemetry = createTelemetryRuntime({ page: 'refresh' });
  telemetry.installDomHooks(document);
  const aiBridge = createAiBridge({ telemetry });
  mountAiPanel({ telemetry, aiBridge });

  await initPersistentStorage();
  core = await loadCore('./refresh.wasm?v=20261229.339');
  ex = core.ex;
  lockin = createLockin({
    ex, prefix: 'rf_lockin_',
    isSoundOn: () => { try { const s = JSON.parse(localStorage.getItem('burnout_v1') || '{}'); return !!(s.bits && s.bits.sound); } catch (_) { return false; } },
  });
  const musSaved = loadKey('burnout_music_v1') || {};
  music = createRefreshMusic(musSaved);
  window.addEventListener('pointerdown', () => {
    if (music) music.unlockOnGesture();
    if (lockin && lockin.active) lockin.skip();
  }, { passive: true });
  ex.rf_init_fresh();
  ex.rf_farm_init();
  loadProgress();
  ex.rf_farm_apply();

  const regMastery = createRegisterMastery({
    storage: localStorage,
    onChange: () => {
      renderRegisterMasteryPanel($('rf-mastery-body'), $('rf-mastery-status'), regMastery);
    },
  });
  const recordCurrentDroneProgMastery = () => {
    const ops = [];
    const n = ex.rf_prog_len();
    for (let i = 0; i < n; i++) {
      ops.push({
        op: ex.rf_instr_op(i),
        rd: ex.rf_instr_rd(i),
        rs1: ex.rf_instr_rs1(i),
        rs2: ex.rf_instr_rs2(i),
        imm: ex.rf_instr_imm(i),
      });
    }
    if (ops.length > 0) regMastery.recordDroneOps(ops);
  };
  renderRegisterMasteryPanel($('rf-mastery-body'), $('rf-mastery-status'), regMastery);

  $('rf-fs-btn').addEventListener('click', toggleFullscreen);
  $('rf-upg-btn').addEventListener('click', () => { if (workspace) workspace.setPanelOpen('unlocks', true); else openTree(); });
  $('rf-board-btn')?.addEventListener('click', () => { openBoard(); });
  $('rf-board-close')?.addEventListener('click', closeBoard);
  $('rf-board')?.addEventListener('click', (e) => { if (e.target === $('rf-board')) closeBoard(); });
  $('rf-board-refresh').addEventListener('click', fetchScoreboard);
  libUi = createRefreshLibraryUI({
    ex, mem: ex.memory, str: (fn, ...a) => core.s(fn, ...a),
    getCurrentProgramText: () => {
      const lines = [];
      const n = ex.rf_prog_len();
      for (let i = 0; i < n; i++) lines.push(core.s('rf_fmt_instr', i, 0));
      return lines.join('\n');
    },
    parseProgramText: (src) => assembleDroneText(src),
    onInsertCall: ({ entry, callImm, insertAt = -1 }) => {
      ensureBlocksSynced();
      const at = (insertAt >= 0 && insertAt <= droneBlocks.length) ? insertAt : droneBlocks.length;
      const next = droneBlocks.slice();
      if (entry.kind === 2) {
        // Insert as a single collapsible Scratch-style macro block (expands in ES6 preprocessor before WASM)
        next.splice(at, 0, { kind: 'macro', name: entry.name, expanded: false });
      } else {
        // Function: insert li a0..aN placeholders + jal ra, func
        const add = [];
        for (let a = 0; a < (entry.nargs || 0) && a < 4; a++) {
          add.push({ kind: 'op', op: 0, rd: 10 + a, rs1: 0, rs2: 0, imm: 0 });
        }
        add.push({ kind: 'op', op: 10, rd: 1, rs1: 0, rs2: 0, imm: callImm });
        next.splice(at, 0, ...add);
      }
      const res = compileDroneBlocksToWasm(next);
      if (!res.ok) {
        showBanner(res.error || 'Could not insert macro.', false);
        return;
      }
      if (workspace) workspace.markDirty();
      if (codeTextMode) syncCodeTextAreaFromProg();
      renderAll();
      saveProgress();
      const lineCnt = entry.kind === 2 ? (entry.ops || []).length : ((entry.nargs || 0) + 1);
      showBanner(`Inserted ${entry.kind === 2 ? 'MACRO block' : 'function'} "${entry.name}" (${lineCnt} expanded line${lineCnt === 1 ? '' : 's'}).`, true);
    },
    onLibraryChanged: () => {
      if (droneBlocks.some((b) => b.kind === 'macro')) {
        const res = compileDroneBlocksToWasm(droneBlocks);
        if (res.ok) {
          saveProgress();
          if (codeTextMode) syncCodeTextAreaFromProg();
          renderAll();
        }
      }
    },
    onCoachNote: (msg) => {
      telemetry.emit('coach_warning', { msg: String(msg || '').slice(0, 120) });
      const b = $('rf-banner');
      if (b) { b.hidden = false; b.textContent = 'Coach: ' + msg; }
    },
  });
  if (droneBlocks.some((b) => b.kind === 'macro')) compileDroneBlocksToWasm(droneBlocks);
  if ($('rf-lib-btn')) $('rf-lib-btn').addEventListener('click', () => { telemetry.emit('lib_open', {}); libUi.open('lib'); if (workspace) workspace.openInstrOverlay('rf-lib-modal'); });
  if ($('rf-code-open-lib')) $('rf-code-open-lib').addEventListener('click', () => { telemetry.emit('lib_open', { from: 'code_bar' }); libUi.open('lib'); if (workspace) workspace.openInstrOverlay('rf-lib-modal'); });
  if ($('rf-lib-close')) $('rf-lib-close').addEventListener('click', () => { if (workspace) workspace.closeOverlay(); });
  if ($('rf-lib-modal')) $('rf-lib-modal').addEventListener('click', (e) => { if (e.target === $('rf-lib-modal')) { if (workspace) workspace.closeOverlay(); else $('rf-lib-modal').hidden = true; } });
  const syncMusUi = () => {
    const p = music.getPrefs();
    for (const b of $('rf-mus-modes').querySelectorAll('button')) b.classList.toggle('is-on', b.dataset.mmode === p.mode);
    $('rf-mus-vol').value = String(Math.round(p.volume * 100));
    $('rf-mus-reduce').textContent = p.reduceAudio ? 'No Clicks' : 'Clicks On';
    $('rf-mus-reduce').setAttribute('aria-pressed', String(p.reduceAudio));
  };
  syncMusUi();
  for (const b of $('rf-mus-modes').querySelectorAll('button')) {
    b.addEventListener('click', () => { music.setMode(b.dataset.mmode); saveKey('burnout_music_v1', music.getPrefs()); syncMusUi(); });
  }
  $('rf-mus-vol').addEventListener('input', (e) => {
    music.setVolume(Number(e.target.value) / 100);
    saveKey('burnout_music_v1', music.getPrefs());
  });
  $('rf-mus-reduce').addEventListener('click', () => {
    music.setReduceAudio(!music.getPrefs().reduceAudio);
    saveKey('burnout_music_v1', music.getPrefs());
    syncMusUi();
  });
  $('rf-save-user').addEventListener('click', () => {
    const clean = setProfile($('rf-username').value);
    $('rf-username').value = clean;
    renderBoardModal();
    showBanner(clean ? `Saved player handle: ${clean}` : 'Cleared player handle.', true);
  });
  $('rf-submit-score').addEventListener('click', submitScoreViaGitHub);
  $('rf-dl-backup').addEventListener('click', () => {
    saveProgress();
    downloadBackupJson();
    const m = $('rf-backup-msg');
    m.textContent = '✓ Downloaded burnout-backup JSON.';
    m.hidden = false;
  });
  $('rf-ul-backup').addEventListener('click', () => $('rf-restore-file').click());
  $('rf-restore-file').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const m = $('rf-backup-msg');
    try {
      const text = await file.text();
      const count = await restoreBackupJsonText(text);
      ex.rf_init_fresh();
      ex.rf_farm_init();
      loadProgress();
      ex.rf_farm_apply();
      dirty = false;
      renderBoardModal();
      renderAll();
      m.textContent = `✓ Restored ${count} save slot(s) from ${file.name}!`;
      m.hidden = false;
      showBanner('Settings & progress restored from JSON backup!', true);
    } catch (err) {
      m.textContent = 'Restore failed: ' + err.message;
      m.hidden = false;
    }
  });
  $('rf-arch-toggle').addEventListener('click', () => {
    ex.rf_set_arch(isArm64() ? 0 : 1);
    saveProgress();
    renderAll();
    showBanner(isArm64() ? 'Switched to ARM64 (AArch64 · +25% Dual-Issue)!' : 'Switched to RV32I.', true);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveProgress(); });
  window.addEventListener('pagehide', () => saveProgress());
  $('rf-quest-btn').addEventListener('click', () => {
    openHwModal();
  });
  $('rf-ng-region-btn')?.addEventListener('click', () => {
    openHwModal();
  });
  $('rf-ng-unlock-btn')?.addEventListener('click', () => {
    if (workspace) workspace.setPanelOpen('unlocks', true);
  });
  $('rf-code-open-mt')?.addEventListener('click', () => {
    if (workspace) workspace.setPanelOpen('memtree', true);
  });
  $('rf-code-open-ul')?.addEventListener('click', () => {
    if (workspace) workspace.setPanelOpen('unlocks', true);
  });
  $('rf-bank-toggle').addEventListener('click', () => {
    ex.rf_set_bank(ex.rf_active_bank() ? 0 : 1);
    renderAll();
  });
  $('rf-c1-toggle').addEventListener('click', () => {
    ex.rf_set_core1_mode(ex.rf_core1_mode() ? 0 : 1);
    saveProgress();
    renderAll();
  });
  $('rf-tree-close').addEventListener('click', closeTree);
  $('rf-tree').addEventListener('click', (e) => { if (e.target === $('rf-tree')) closeTree(); });
  for (const b of $('rf-tree-tabs').querySelectorAll('button')) {
    b.addEventListener('click', () => { treeBranch = b.dataset.branch; renderTree(); });
  }
  $('rf-neon-btn').addEventListener('click', () => {
    ex.rf_neon_set(ex.rf_neon_get() ? 0 : 1);
    saveProgress();
    renderTree();
    renderCanvas();
  });

  $('rf-demo-close').addEventListener('click', closeDemo);
  $('rf-demo-replay').addEventListener('click', playDemo);
  $('rf-demo').addEventListener('click', (e) => { if (e.target === $('rf-demo')) closeDemo(); });
  $('rf-watch-btn').addEventListener('click', () => { playDemo(); });

  $('rf-dry-btn').addEventListener('click', () => {
    ex.rf_dry_run();
    const rate = fmtRate(ex.rf_dry_rate_x10());
    const wasted = ex.rf_dry_wasted();
    const halted = !!ex.rf_dry_halted();
    telemetry.emit('sandbox_dry_run', { rate, wasted, halted });
    showBanner(
      `🧪 16t Draft Sandbox: ${rate} · ${wasted} wasted mines · ${halted ? 'halts early (add a j loop!)' : 'loops cleanly!'}`,
      !halted && wasted === 0
    );
  });

  ex.i2c_w_init();
  $('rf-i2c-btn').addEventListener('click', () => { telemetry.emit('bus_open', {}); openI2c(); });
  const advLab = createAdvLabController({
    onOpen: () => {
      if (workspace) workspace.openInstrOverlay('rf-adv-lab');
      else { const m = $('rf-adv-lab'); if (m) m.hidden = false; }
    },
    onClose: () => {
      if (workspace) workspace.closeOverlay();
      else { const m = $('rf-adv-lab'); if (m) m.hidden = true; }
    },
    onCloudSave: () => queueCloudSave(),
    onRewardBytes: (bytes, label) => {
      const bonus = Math.max(0, Number(bytes) || 0);
      if (bonus > 0 && ex && typeof ex.rf_bank_power === 'function') {
        const nextBank = (ex.rf_bank_power() >>> 0) + bonus;
        syncRfBankToMtBytes(nextBank);
        syncAuthoritativeBytes(nextBank);
      }
      recordMastery('memory_ptrs', 18, { gameId: 'refresh', subskill: `adv_${String(label || '').split(' ')[0].toLowerCase()}`, clear: true });
      reportAsmPuzzleSolved('refresh', `adv_${String(label || '').split(' ')[0].toLowerCase()}`, { bytes: bonus }).catch(() => {});
      showBanner(`✅ ${label} (+${bonus} B)!`, true);
      saveProgress();
      renderHud();
    },
  });
  $('rf-adv-lab-btn')?.addEventListener('click', () => advLab.open());
  if (location.hash === '#adv-lab') setTimeout(() => advLab.open(), 120);
  $('rf-i2c-close').addEventListener('click', closeI2c);
  $('rf-i2c').addEventListener('click', (e) => { if (e.target === $('rf-i2c')) closeI2c(); });
  for (const b of $('rf-i2c-modes').querySelectorAll('button')) {
    b.addEventListener('click', () => {
      stopI2cRun();
      i2cMode = b.dataset.imode;
      const st = ex.i2c_w_step_idx();
      if (i2cMode === 'watch') { ex.i2c_w_load_sol(st); showI2cBanner(BUS_STEP_NOTES[st], false); renderI2c(); startI2cRun(); }
      else { ex.i2c_w_clear(); showI2cBanner(i2cMode === 'copy' ? 'Copy mode: tap each dashed line to build the driver, then Run.' : 'Do mode: build your bus driver, then tap Run or Step.', false); renderI2c(); }
    });
  }
  $('rf-i2c-run').addEventListener('click', () => { if (i2cTimer) stopI2cRun(); else startI2cRun(); });
  $('rf-i2c-step').addEventListener('click', () => { stopI2cRun(); stepI2cOnce(); });
  $('rf-i2c-reset').addEventListener('click', () => { stopI2cRun(); ex.i2c_w_reset(); renderI2c(); });

  $('rf-details-btn')?.addEventListener('click', () => {
    showDetails = !showDetails;
    $('rf-details-btn').setAttribute('aria-pressed', String(showDetails));
    $('rf-details-btn').textContent = showDetails ? 'ⓘ On' : 'ⓘ Off';
    renderAll();
  });
  $('rf-menu-fs')?.addEventListener('click', () => { if (workspace) workspace.closeOverlay(); toggleFullscreen(); });
  $('rf-menu-new-run')?.addEventListener('click', () => { if (workspace) workspace.closeOverlay(); $('rf-new-run-btn')?.click(); });
  $('rf-learn-lesson-btn')?.addEventListener('click', () => {
    if (memTree && ex.mt_w_active_region) {
      const rid = ex.mt_w_active_region();
      memTree.openCourseChapter(ex.mt_w_reg_chapter(rid), ex.mt_w_reg_lesson(rid));
    }
  });

  $('rf-hint-btn').addEventListener('click', () => {
    hintLevel = (hintLevel % 3) + 1;
    const q = QUESTS[activeQuestIdx()];
    telemetry.emit('hint_used', { level: hintLevel, quest: q?.name || '' });
    showBanner(`Hint ${hintLevel}/3: ${q.hints[hintLevel - 1]}`, false);
    renderHud();
  });

  $('rf-add-btn').addEventListener('click', () => {
    if (ex.rf_prog_len() >= ex.rf_line_cap()) {
      showBanner('Line cap reached (' + ex.rf_line_cap() + '). Upgrade Line Cap in CPU branch or use a loop!', false);
      return;
    }
    openSheet(-1);
  });
  $('rf-add-macro-btn')?.addEventListener('click', () => {
    telemetry?.emit('lib_open', { from: 'toolbar_macro_btn' });
    if (libUi) libUi.open('lib');
    if (workspace) workspace.openInstrOverlay('rf-lib-modal');
  });
  $('rf-sheet-macros-manage')?.addEventListener('click', () => {
    closeSheet();
    if (libUi) libUi.open('lib');
    if (workspace) workspace.openInstrOverlay('rf-lib-modal');
  });

  $('rf-run').addEventListener('click', () => {
    if (dirty) {
      ex.rf_farm_apply();
      dirty = false;
      recordCurrentDroneProgMastery();
      saveProgress();
      telemetry.emit('sandbox_apply', { lines: ex.rf_prog_len(), paused: userPaused });
      if (userPaused) {
        showBanner('Applied updated program (paused — tap ▶ Run to resume).', true);
        renderAll();
      } else {
        showBanner('Applied updated program to live field!', true);
        if (!running) startRun(); else renderAll();
      }
    } else if (running) {
      userPaused = true;
      stopRun();
      if (ex.rf_field_tier && ex.rf_field_tier() >= 8 && ex.rf_rescramble) {
        ex.rf_rescramble();
        showBanner('Paused on Stage 8+: board rescrambled (anti-hardcode lock). Run SPI Recon on next run.', false);
      }
      saveProgress();
      telemetry.emit('sandbox_pause', {});
      renderAll();
    } else {
      userPaused = false;
      recordCurrentDroneProgMastery();
      startRun();
      saveProgress();
      telemetry.emit('sandbox_run', { lines: ex.rf_run_len() });
    }
  });

  $('rf-step').addEventListener('click', () => {
    if (workspace && workspace.getUi().screen === 'PLAY') {
      const cur = workspace.getUi();
      workspace.setUi({ sheet: cur.sheet === 'FULL' ? 'PEEK' : cur.sheet, ghost: true });
      $('rf-win-mastery')?.classList.add('is-stepping');
    }
    userPaused = true;
    stopRun();
    if (dirty) { ex.rf_farm_apply(); dirty = false; recordCurrentDroneProgMastery(); }
    if (ex.rf_run_len() === 0) { showBanner('Add an instruction (+ Op) first.', false); return; }
    if (ex.rf_status() !== 0) { ex.rf_farm_apply(); droneStepCount = 0; }
    const st = stepDroneTick(performance.now(), true);
    telemetry.emit('sandbox_step', { pc: ex.rf_pc(), status: st });
    capturePopup(performance.now());
    const wdir = ex.rf_last_wrap();
    if (wdir) wrapAnim = { dir: wdir, startTs: performance.now() };
    saveProgress();
    if (memTree) memTree.syncExternalBytes(true);
    renderAll();
    if (st !== 0) handleStopStatus(st);
  });

  $('rf-fast').addEventListener('click', () => {
    fast = !fast;
    $('rf-fast').setAttribute('aria-pressed', String(fast));
    telemetry.emit('sandbox_speed', { fast });
  });

  $('rf-reset').addEventListener('click', () => {
    if (ex.rf_field_tier && ex.rf_field_tier() >= 8 && ex.rf_rescramble) {
      ex.rf_rescramble();
    }
    ex.rf_reset();
    regAutoHint.clear();
    droneStepCount = 0;
    dirty = false;
    telemetry.emit('sandbox_reset', {});
    showBanner(
      ex.rf_field_tier && ex.rf_field_tier() >= 8
        ? 'Drone reset to (0,0) and Stage 8+ board rescrambled — bank ⚡ kept.'
        : 'Drone reset to (0,0) and capacitor recharged — bank ⚡ kept.',
      false
    );
    renderAll();
  });

  $('rf-tip-btn')?.addEventListener('click', () => {
    if (!computeFunnelHint()) return;
    renderFunnelTip();
    if (workspace) workspace.openInstrOverlay('rf-funnel-modal');
    else $('rf-funnel-modal').hidden = false;
  });
  $('rf-funnel-close')?.addEventListener('click', () => {
    if (workspace) workspace.closeOverlay();
    else $('rf-funnel-modal').hidden = true;
  });
  $('rf-funnel-modal')?.addEventListener('click', (e) => {
    if (e.target === $('rf-funnel-modal')) {
      if (workspace) workspace.closeOverlay();
      else $('rf-funnel-modal').hidden = true;
    }
  });

  $('rf-clear').addEventListener('click', () => {
    if (ex.rf_prog_len() >= 4) captureCodeSnapshot('Before Clear', { force: true });
    stopRun();
    droneBlocks = [];
    compileDroneBlocksToWasm(droneBlocks);
    saveProgress();
    telemetry.emit('sandbox_clear', {});
    if (workspace) workspace.markDirty();
    if (codeTextMode) syncCodeTextAreaFromProg();
    showBanner('Program cleared and drone CPU reset.', false);
    renderAll();
  });

  $('rf-sheet-close').addEventListener('click', closeSheet);
  $('rf-sheet').addEventListener('click', (e) => { if (e.target === $('rf-sheet')) closeSheet(); });
  $('rf-sheet-del').addEventListener('click', () => {
    ensureBlocksSynced();
    if (editIdx >= 0 && editIdx < droneBlocks.length) {
      const next = droneBlocks.slice();
      next.splice(editIdx, 1);
      if (compileDroneBlocksToWasm(next).ok) {
        saveProgress();
        telemetry?.emit('sandbox_op_delete', { idx: editIdx });
        if (workspace) workspace.markDirty();
      }
    }
    closeSheet();
    renderAll();
  });
  $('rf-sheet-save').addEventListener('click', () => {
    commitSheetDraft(draft);
  });

  // Code window keyboard text mode + quick single-line entry
  const setCodeTextMode = (on) => {
    codeTextMode = !!on;
    const btn = $('rf-code-text-btn');
    const progWrap = $('rf-prog-wrap');
    const qRow = $('rf-code-quick-row');
    const tWrap = $('rf-code-text-wrap');
    if (btn) {
      btn.textContent = codeTextMode ? '🧱 Blocks' : '⌨ Text';
      btn.classList.toggle('is-save', codeTextMode);
    }
    if (progWrap) progWrap.hidden = codeTextMode;
    if (qRow) qRow.hidden = !codeTextMode;
    if (tWrap) tWrap.hidden = !codeTextMode;
    if (codeTextMode) {
      syncCodeTextAreaFromProg();
      $('rf-code-ta')?.focus();
    }
  };
  $('rf-code-text-btn')?.addEventListener('click', () => {
    setCodeTextMode(!codeTextMode);
    const menu = $('rf-code-menu');
    if (menu) menu.open = false;
  });
  const closeCodeMenu = () => { const m = $('rf-code-menu'); if (m) m.open = false; };
  for (const id of ['rf-code-open-lib', 'rf-code-open-mt', 'rf-code-open-ul', 'rf-script-save']) {
    $(id)?.addEventListener('click', closeCodeMenu);
  }
  document.addEventListener('pointerdown', (e) => {
    const m = $('rf-code-menu');
    if (m && m.open && !m.contains(e.target)) m.open = false;
  });

  const applyCodeText = () => {
    const ta = $('rf-code-ta');
    if (!ta) return;
    const res = assembleDroneText(ta.value);
    if (res.error) { showBanner(res.error, false); return; }
    const comp = compileDroneBlocksToWasm(res.blocks || []);
    if (!comp.ok) { showBanner(comp.error || 'Apply failed.', false); return; }
    saveProgress();
    if (res.insns.length >= 4) captureCodeSnapshot('Text Apply', { force: true });
    telemetry.emit('sandbox_text_apply', { lines: res.insns.length });
    if (workspace) workspace.markDirty();
    showBanner(`Applied ${res.insns.length} line(s) from text editor!`, true);
    if (!userPaused && !running && res.insns.length > 0) startRun();
    else renderAll();
  };
  $('rf-code-apply-text')?.addEventListener('click', applyCodeText);
  $('rf-history-btn')?.addEventListener('click', () => {
    const m = $('rf-history-modal');
    if (!m) return;
    m.hidden = false;
    renderHistoryModal();
  });
  $('rf-hist-close')?.addEventListener('click', () => {
    const m = $('rf-history-modal');
    if (m) m.hidden = true;
  });
  $('rf-history-modal')?.addEventListener('click', (e) => {
    if (e.target === $('rf-history-modal')) $('rf-history-modal').hidden = true;
  });
  $('rf-hist-save-btn')?.addEventListener('click', async () => {
    const inp = $('rf-hist-label');
    const lbl = inp ? inp.value.trim() : '';
    const saved = await captureCodeSnapshot(lbl || 'Manual snapshot', { force: true, pinned: Boolean(lbl) });
    if (saved && inp) inp.value = '';
    renderHistoryModal();
  });
  $('rf-sel-macro-btn')?.addEventListener('click', convertSelectionToMacro);
  $('rf-sel-macro-clear')?.addEventListener('click', () => { clearBlockSelection(); renderProgram(); });
  $('rf-sel-macro-name')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); convertSelectionToMacro(); }
    else if (e.key === 'Escape') { clearBlockSelection(); renderProgram(); }
  });
  $('rf-code-ta')?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      applyCodeText();
    }
  });

  const submitQuickOp = () => {
    const inp = $('rf-code-quick-in');
    if (!inp) return;
    const raw = inp.value.trim();
    if (!raw) {
      inp.focus();
      showBanner('Type an instruction first (e.g. sw x0, REPAIR(gp)).', false);
      return;
    }
    const macName = matchMacroDirective(raw);
    if (macName) {
      const ent = findMacroByName(macName);
      if (!ent) { showBanner(`Unknown macro "${macName}" — save it in Macros first.`, false); return; }
      ensureBlocksSynced();
      const next = droneBlocks.slice();
      next.push({ kind: 'macro', name: ent.name, expanded: false });
      const comp = compileDroneBlocksToWasm(next);
      if (!comp.ok) { showBanner(comp.error || 'Line cap reached.', false); return; }
      inp.value = '';
      saveProgress();
      if (workspace) workspace.markDirty();
      showBanner('', false);
      if (codeTextMode) syncCodeTextAreaFromProg();
      renderAll();
      inp.focus();
      return;
    }
    const res = parseDroneAsmLine(raw, null, ex.rf_prog_len() * 4);
    if (res.empty) return;
    if (res.error) { showBanner(res.error, false); return; }
    if (!ex.rf_op_unlocked(res.op, res.rs1, res.imm)) {
      showBanner(`"${raw}" is locked — complete its lesson in 📘 Learn first.`, false);
      return;
    }
    ensureBlocksSynced();
    const next = droneBlocks.slice();
    next.push({ kind: 'op', op: res.op, rd: res.rd, rs1: res.rs1, rs2: res.rs2, imm: res.imm });
    const comp = compileDroneBlocksToWasm(next);
    if (!comp.ok) {
      showBanner(comp.error || 'Line cap reached (' + ex.rf_line_cap() + ').', false);
      return;
    }
    inp.value = '';
    saveProgress();
    telemetry?.emit('sandbox_op_typed', { raw });
    if (workspace) workspace.markDirty();
    showBanner('', false);
    if (codeTextMode) syncCodeTextAreaFromProg();
    renderAll();
    inp.focus();
  };
  $('rf-code-quick-add')?.addEventListener('click', submitQuickOp);
  $('rf-code-quick-in')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitQuickOp(); }
  });

  const syncCanvasSize = () => {
    const r = $('rf-canvas').getBoundingClientRect();
    canvasCssW = Math.round(r.width);
    canvasCssH = Math.round(r.height);
    renderWideLeft();
    renderCanvas();
  };
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncCanvasSize).observe($('rf-canvas'));
  } else {
    window.addEventListener('resize', syncCanvasSize);
  }
  activePlayTab = 'code';
  let returnToHwModal = false;

  const isHwModalOpen = () => {
    const m = $('rf-hw-modal');
    return !!(m && !m.hidden);
  };

  function openHwModal() {
    if (memTree) memTree.render();
    if (workspace) {
      workspace.setUi({ screen: 'PLAY' });
      workspace.openInstrOverlay('rf-hw-modal');
    } else {
      const m = $('rf-hw-modal');
      if (m) m.hidden = false;
    }
    telemetry.emit('hw_modal_open', { rid: memTree ? memTree.getActiveRegion() : 0 });
  }

  function closeHwModal() {
    returnToHwModal = false;
    if (workspace) workspace.closeOverlay();
    else {
      const m = $('rf-hw-modal');
      if (m) m.hidden = true;
    }
  }

  const setPlayTab = (tab) => {
    const prevTab = activePlayTab;
    activePlayTab = (tab === 'lab' || tab === 'macros' || tab === 'docs' || tab === 'regs') ? tab : 'code';
    if (prevTab === 'lab' || activePlayTab === 'lab') {
      resetLabMachine();
    }
    const playEl = $('rf-screen-play');
    if (playEl) playEl.dataset.playTab = activePlayTab;
    const tabs = [
      ['code', $('rf-tab-code'), $('rf-pane-code')],
      ['lab', $('rf-tab-lab'), $('rf-pane-lab')],
      ['macros', $('rf-tab-macros'), $('rf-pane-macros')],
      ['docs', $('rf-tab-docs'), $('rf-pane-docs')],
      ['regs', $('rf-tab-regs'), $('rf-pane-regs')],
    ];
    for (const [key, btn, pane] of tabs) {
      const on = activePlayTab === key;
      if (btn) {
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      }
      if (pane) pane.hidden = !on;
    }
    const drTb = $('rf-tb-drone');
    if (drTb) drTb.hidden = activePlayTab !== 'code';
    const liveWrap = $('rf-live-machine-wrap');
    if (liveWrap) liveWrap.hidden = !(activePlayTab === 'code' || activePlayTab === 'lab');
    if (activePlayTab === 'lab') renderLabPane();
    if (activePlayTab === 'code' || activePlayTab === 'lab') syncDroneAsmCanvas();
    telemetry.emit('play_tab_change', { tab: activePlayTab });
  };

  $('rf-tab-code')?.addEventListener('click', () => setPlayTab('code'));
  $('rf-tab-lab')?.addEventListener('click', () => setPlayTab('lab'));
  $('rf-tab-macros')?.addEventListener('click', () => setPlayTab('macros'));
  $('rf-tab-docs')?.addEventListener('click', () => setPlayTab('docs'));
  $('rf-tab-regs')?.addEventListener('click', () => setPlayTab('regs'));

  $('rf-lab-run')?.addEventListener('click', () => execLabCommand(labDraft));
  $('rf-lab-result-close')?.addEventListener('click', () => { const el = $('rf-lab-result'); if (el) el.hidden = true; });

  // Macros & Docs tab action shortcuts
  $('rf-play-lib-btn')?.addEventListener('click', () => $('rf-lib-btn')?.click());
  $('rf-play-bus-btn')?.addEventListener('click', () => $('rf-i2c-btn')?.click());
  $('rf-play-watch-btn')?.addEventListener('click', () => $('rf-watch-btn')?.click());
  $('rf-play-lesson-btn')?.addEventListener('click', () => {
    if (memTree && ex.mt_w_active_region) {
      const rid = ex.mt_w_active_region();
      memTree.openCourseChapter(ex.mt_w_reg_chapter(rid), ex.mt_w_reg_lesson(rid));
    }
  });

  // Roomy Hardware Progression Quiz Modal controls
  $('rf-hw-close')?.addEventListener('click', closeHwModal);
  $('rf-hw-modal')?.addEventListener('click', (e) => {
    if (e.target === $('rf-hw-modal')) closeHwModal();
  });
  $('rf-hw-prev')?.addEventListener('click', () => {
    if (!memTree) return;
    const cur = memTree.getActiveRegion();
    if (cur > 0) memTree.selectNode(cur - 1);
  });
  $('rf-hw-next')?.addEventListener('click', () => {
    if (!memTree) return;
    memTree.advanceNext();
  });
  $('rf-hw-run')?.addEventListener('click', () => { if (memTree) memTree.runCurrentProgram(); });
  $('rf-hw-step')?.addEventListener('click', () => { if (memTree) memTree.stepSandbox(); });
  $('rf-hw-trace-reset')?.addEventListener('click', () => { if (memTree) memTree.resetSandboxTrace(); });
  $('rf-hw-lesson')?.addEventListener('click', () => {
    if (memTree && ex.mt_w_active_region) {
      returnToHwModal = true;
      const rid = ex.mt_w_active_region();
      memTree.openCourseChapter(ex.mt_w_reg_chapter(rid), ex.mt_w_reg_lesson(rid));
    }
  });
  $('rf-hw-clear')?.addEventListener('click', () => { if (memTree) memTree.clearCurrentProgram(); });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'Enter' && $('rf-sheet').hidden) {
      e.preventDefault();
      if (isHwModalOpen()) $('rf-hw-run')?.click();
      else $('rf-run')?.click();
    } else if (e.key === ' ' && $('rf-sheet').hidden) {
      if (isHwModalOpen()) {
        e.preventDefault();
        $('rf-hw-step')?.click();
      } else if (activePlayTab === 'code') {
        e.preventDefault();
        $('rf-step')?.click();
      }
    } else if (!$('rf-sheet').hidden && e.key >= '1' && e.key <= '9') {
      const chips = $('rf-presets').querySelectorAll('button');
      const idx = Number(e.key) - 1;
      if (chips[idx]) { e.preventDefault(); chips[idx].click(); }
    }
  });
  const setStageInspectorOpen = (open) => {
    const bar = $('rf-stage-inspector');
    const btn = $('rf-insp-toggle');
    if (bar) bar.hidden = !open;
    if (btn) btn.setAttribute('aria-pressed', open ? 'true' : 'false');
  };
  $('rf-stage-insp-close')?.addEventListener('click', () => setStageInspectorOpen(false));
  $('rf-insp-toggle')?.addEventListener('click', () => {
    const bar = $('rf-stage-inspector');
    setStageInspectorOpen(bar ? bar.hidden : true);
  });
  let lastInspectedGuideIdx = 0;
  let cellGuideIdx = 0;

  const makeCellThumb = (entry, charged = false, large = false) => {
    const d = h('div', 'rf-cell-thumb' + (large ? ' is-lg' : ''));
    const xPct = (entry.col / 7) * 100;
    const yPct = charged && !entry.isGlitch ? 100 : 0;
    d.style.backgroundPosition = `${xPct.toFixed(4)}% ${yPct}%`;
    if (entry.isGlitch) {
      d.appendChild(h('span', 'rf-cell-thumb-warn', '⚠'));
    } else if (entry.glyph) {
      const g = h('span', 'rf-cell-thumb-glyph', entry.glyph);
      g.style.color = charged ? '#0b1020' : entry.color;
      d.appendChild(g);
    }
    return d;
  };

  const renderCellGuide = () => {
    const navEl = $('rf-guide-nav');
    const bodyEl = $('rf-guide-body');
    const pageEl = $('rf-guide-page');
    const prevBtn = $('rf-guide-prev');
    const nextBtn = $('rf-guide-next');
    if (!navEl || !bodyEl) return;

    cellGuideIdx = ((cellGuideIdx % CELL_GUIDE.length) + CELL_GUIDE.length) % CELL_GUIDE.length;
    const cur = CELL_GUIDE[cellGuideIdx];

    navEl.replaceChildren();
    CELL_GUIDE.forEach((entry, idx) => {
      const btn = h('button', 'rf-guide-nav-item' + (idx === cellGuideIdx ? ' is-active' : ''));
      btn.type = 'button';
      btn.appendChild(makeCellThumb(entry, !entry.isGlitch, false));
      const txt = h('div', 'rf-guide-nav-txt');
      txt.append(
        h('strong', '', `${entry.glyph ? entry.glyph + ' ' : ''}${entry.name}`),
        h('span', 'mono', `${entry.rate}`)
      );
      btn.appendChild(txt);
      btn.addEventListener('click', () => {
        cellGuideIdx = idx;
        renderCellGuide();
      });
      navEl.appendChild(btn);
    });

    bodyEl.replaceChildren();
    const hdr = h('div', 'rf-guide-hdr');
    hdr.appendChild(h('h3', '', `${cur.glyph ? cur.glyph + ' ' : ''}${cur.name}`));
    const badges = h('div', 'rf-guide-badges');
    badges.append(
      h('span', 'rf-guide-pill mono', cur.cellId),
      h('span', 'rf-guide-pill mono ' + cur.rateTone, cur.rate),
      h('span', 'rf-guide-pill mono', `Sensor: ${cur.sensor}`)
    );
    hdr.appendChild(badges);
    bodyEl.appendChild(hdr);

    const photos = h('div', 'rf-guide-photos');
    if (cur.isGlitch) {
      const p1 = h('div', 'rf-guide-photo-card');
      p1.append(makeCellThumb(cur, false, true), h('span', '', 'Glitch Hazard (Impassable)'));
      photos.appendChild(p1);
    } else {
      const p1 = h('div', 'rf-guide-photo-card');
      p1.append(makeCellThumb(cur, false, true), h('span', '', 'Unpowered / Dead'));
      const p2 = h('div', 'rf-guide-photo-card');
      p2.append(makeCellThumb(cur, true, true), h('span', '', 'Repaired / Charged'));
      photos.append(p1, h('span', 'rf-guide-arrow', '→'), p2);
    }
    bodyEl.appendChild(photos);

    const secWhat = h('div', 'rf-guide-sec');
    secWhat.append(h('span', 'rf-guide-sec-lbl', 'What It Does'), h('p', '', cur.what));
    const secHow = h('div', 'rf-guide-sec');
    secHow.append(h('span', 'rf-guide-sec-lbl', 'How to Repair / Handle'), h('p', '', cur.how));
    const secCode = h('div', 'rf-guide-sec');
    secCode.append(h('span', 'rf-guide-sec-lbl', 'RV32I Example'), h('pre', 'rf-guide-code mono', cur.code));
    bodyEl.append(secWhat, secHow, secCode);

    if (pageEl) pageEl.textContent = `${cellGuideIdx + 1} / ${CELL_GUIDE.length}`;
    if (prevBtn) prevBtn.disabled = cellGuideIdx === 0;
    if (nextBtn) nextBtn.disabled = cellGuideIdx === CELL_GUIDE.length - 1;
  };

  const openCellGuide = (idx = lastInspectedGuideIdx) => {
    const modal = $('rf-cell-guide');
    if (!modal) return;
    cellGuideIdx = Math.max(0, Math.min(CELL_GUIDE.length - 1, idx | 0));
    renderCellGuide();
    modal.hidden = false;
  };
  const closeCellGuide = () => {
    const modal = $('rf-cell-guide');
    if (modal) modal.hidden = true;
  };

  $('rf-cell-guide-btn')?.addEventListener('click', () => openCellGuide(lastInspectedGuideIdx));
  $('rf-stage-insp-guide')?.addEventListener('click', () => openCellGuide(lastInspectedGuideIdx));
  $('rf-docs-guide-btn')?.addEventListener('click', () => openCellGuide(lastInspectedGuideIdx));
  $('rf-guide-close')?.addEventListener('click', closeCellGuide);
  $('rf-guide-prev')?.addEventListener('click', () => { if (cellGuideIdx > 0) { cellGuideIdx--; renderCellGuide(); } });
  $('rf-guide-next')?.addEventListener('click', () => { if (cellGuideIdx < CELL_GUIDE.length - 1) { cellGuideIdx++; renderCellGuide(); } });
  $('rf-cell-guide')?.addEventListener('click', (e) => { if (e.target === $('rf-cell-guide')) closeCellGuide(); });
  window.addEventListener('keydown', (e) => {
    const modal = $('rf-cell-guide');
    if (!modal || modal.hidden) return;
    if (e.key === 'Escape') { closeCellGuide(); }
    else if (e.key === 'ArrowLeft' && cellGuideIdx > 0) { cellGuideIdx--; renderCellGuide(); }
    else if (e.key === 'ArrowRight' && cellGuideIdx < CELL_GUIDE.length - 1) { cellGuideIdx++; renderCellGuide(); }
  });

  // Populate interactive sprite-backed Cell list inside the Docs tab
  const docsCellList = $('rf-docs-cell-list');
  if (docsCellList) {
    docsCellList.replaceChildren();
    CELL_GUIDE.forEach((entry, idx) => {
      const btn = h('button', 'rf-docs-cell-btn');
      btn.type = 'button';
      btn.appendChild(makeCellThumb(entry, !entry.isGlitch, false));
      const meta = h('div', 'rf-docs-cell-meta');
      meta.append(
        h('strong', '', `${entry.glyph ? entry.glyph + ' ' : ''}${entry.name}`),
        h('span', 'mono', entry.rate)
      );
      btn.appendChild(meta);
      btn.addEventListener('click', () => openCellGuide(idx));
      docsCellList.appendChild(btn);
    });
  }

  const updateTileTip = (tile) => {
    const el = $('rf-tile-tip');
    const playEl = $('rf-play-tile-tip');
    const stageEl = $('rf-stage-tile-tip');
    if (!el && !playEl && !stageEl) return;
    let text = 'Tap any DRAM cell on the stage to inspect its fault class and charge.';
    if (tile) {
      const w = ex.rf_w();
      const idx = tile.y * w + tile.x;
      const ore = ex.rf_cell_ore ? ex.rf_cell_ore(idx) : 0;
      const ttl = ex.rf_cell_ttl ? ex.rf_cell_ttl(idx) : 0;
      const isGlitch = ex.rf_glitch_at && ex.rf_glitch_at(idx);
      const info = ORES[ore] || ORES[0];
      lastInspectedGuideIdx = isGlitch ? 7 : Math.max(0, Math.min(6, ore));
      text = isGlitch
        ? `Tile (${tile.x}, ${tile.y}) · ⚠ Glitch Hazard (blocks ${info.name}) — Impassable distortion; steer around with SCAN(gp) or MOVED(gp).`
        : `Tile (${tile.x}, ${tile.y}) · ${info.glyph ? info.glyph + ' ' : ''}${info.name} (${info.rate}) — ${info.desc} · Charge: ${ttl}t`;
      setStageInspectorOpen(true);
    }
    if (el) el.textContent = text;
    if (playEl) playEl.textContent = text;
    if (stageEl) stageEl.textContent = text;
  };
  workspace = createRefreshWorkspace({
    canvas: $('rf-canvas'),
    ex,
    telemetry,
    onCameraChange: () => {
      renderCanvas();
      if (!running) ensureAnimPump();
    },
    onProgramChanged: () => {
      applyDroneProgramState();
      saveProgress();
      if (codeTextMode) syncCodeTextAreaFromProg();
      renderAll();
    },
    onTileSelected: (tile) => {
      updateTileTip(tile);
      renderCanvas();
    },
    onOpenTree: () => {
      $('rf-upg-btn')?.click();
    },
    onSaveGlobal: () => saveProgress(),
    onScreenChanged: (scr) => {
      if (scr === 'BOARD') { renderBoardModal(); fetchScoreboard(); }
      if (scr === 'PLAY') requestAnimationFrame(syncCanvasSize);
    },
    onThemeChanged: () => renderCanvas(),
    onSheetChanged: () => {
      requestAnimationFrame(() => renderCanvas());
      setTimeout(() => renderCanvas(), 170);
    },
  });
  let hwTransRaf = 0;
  let hwTransCloseTimer = 0;
  function closeHardwareTransition() {
    if (workspace) workspace.setUi({ overlay: 'NONE' });
    else { const ov = $('rf-hw-trans'); if (ov) ov.hidden = true; }
    if (hwTransRaf) { cancelAnimationFrame(hwTransRaf); hwTransRaf = 0; }
    if (hwTransCloseTimer) { clearTimeout(hwTransCloseTimer); hwTransCloseTimer = 0; }
  }
  $('rf-hw-go')?.addEventListener('click', closeHardwareTransition);
  $('rf-hw-trans')?.addEventListener('click', (e) => {
    if (e.target === $('rf-hw-trans')) closeHardwareTransition();
  });

  function playHardwareTransition(bytes, info) {
    const ov = $('rf-hw-trans');
    const cv = $('rf-hw-canvas');
    if (!ov || !cv || !info) return;
    closeHardwareTransition();
    $('rf-hw-badge').textContent = info.isPar
      ? `★ PAR CLEAR (+50% BONUS) · +${bytes} B`
      : `✅ HARDWARE REPAIRED · +${bytes} B`;
    $('rf-hw-route').textContent = info.toRid !== info.fromRid
      ? `${info.fromName}  →  ${info.toName}`
      : `${info.fromName} · Re-verified`;
    $('rf-hw-next-meta').textContent = info.toMeta || '';
    ov.hidden = false;

    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const t0 = performance.now();
    const dur = 1900;
    const drawChip = (cx, cy, label, sub, stroke, fill, glow) => {
      const cw = 136, ch = 76;
      const x = cx - cw / 2, y = cy - ch / 2;
      ctx.save();
      ctx.shadowColor = glow;
      ctx.shadowBlur = 14;
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, cw, ch, 10);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      // IC pins top & bottom
      ctx.fillStyle = stroke;
      for (let i = 0; i < 6; i++) {
        const px = x + 16 + i * 20;
        ctx.fillRect(px, y - 7, 6, 7);
        ctx.fillRect(px, y + ch, 6, 7);
      }
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 11.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label.slice(0, 18), cx, cy - 4);
      ctx.fillStyle = stroke;
      ctx.font = '700 10px monospace';
      ctx.fillText(sub, cx, cy + 16);
      ctx.restore();
    };

    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const hwSt = getStageTheme();
      ctx.clearRect(0, 0, W, H);
      // Themed PCB substrate + subtle grid
      ctx.fillStyle = hwSt.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = hwSt.grid;
      ctx.lineWidth = 1;
      for (let gx = 0; gx < W; gx += 20) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      for (let gy = 0; gy < H; gy += 20) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

      // Copper/cyan PCB bus traces between old chip and new chip
      const xA = 92, xB = W - 92, yMid = H / 2;
      for (const dy of [-16, 0, 16]) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = dy === 0 ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(xA + 68, yMid + dy);
        ctx.lineTo(xB - 68, yMid + dy);
        ctx.stroke();
      }
      // Energized trace behind spider-mech
      const botX = xA + (xB - xA) * ease;
      const g = ctx.createLinearGradient(xA, yMid, botX, yMid);
      g.addColorStop(0, '#10B981');
      g.addColorStop(1, '#38BDF8');
      ctx.strokeStyle = g;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(xA + 68, yMid);
      ctx.lineTo(Math.max(xA + 68, botX), yMid);
      ctx.stroke();

      drawChip(xA, yMid, info.fromName || 'Repaired Die', '✓ ONLINE', '#10B981', '#062C22', 'rgba(16,185,129,0.5)');
      const nextGlow = p >= 0.95 ? 'rgba(56,189,248,0.75)' : 'rgba(245,158,11,0.45)';
      const nextCol = p >= 0.95 ? '#38BDF8' : '#F59E0B';
      drawChip(xB, yMid, info.toName || 'Next Hardware', p >= 0.95 ? '▶ ACTIVE' : 'NEXT DIE', nextCol, '#171C2E', nextGlow);

      // Animated spider-mech walking along bus trace
      if (botImgReady && botImg.naturalWidth) {
        const row = p < 0.96 ? 1 : 5; // Move row while scurrying, Happy row on arrival
        const frame = Math.floor((now - t0) / 85) % 8;
        const fw = Math.floor(botImg.naturalWidth / 9);
        const fh = Math.floor(botImg.naturalHeight / 6);
        const sz = 78;
        const bob = Math.sin((now - t0) / 70) * 2.5;
        ctx.drawImage(botImg, frame * fw, row * fh, fw, fh, botX - sz / 2, yMid - sz / 2 - 14 + bob, sz, sz);
      }

      if (p < 1) {
        hwTransRaf = requestAnimationFrame(tick);
      } else {
        hwTransCloseTimer = setTimeout(closeHardwareTransition, 950);
      }
    };
    hwTransRaf = requestAnimationFrame(tick);
  }

  function syncBoardGridFromMemTree() {
    if (!ex.mt_w_repaired_mask || !ex.rf_sync_field_tier) {
      return { grew: false, newOres: false, newBank: false, notes: [] };
    }
    const mask = ex.mt_w_repaired_mask();
    let fixed = 0;
    for (let r = 0; r < 13; r++) if ((mask >>> r) & 1) fixed++;

    // Unified lockstep board & fault progression:
    //   0 -> 1x1 Soft
    //   1 -> 2x1 Soft (R1 Nibble)
    //   2..3 -> 4x1 Soft (R2 Byte, R3 Cell R/W)
    //   4..5 -> 4x4 + Deep 2-hit + bne loops (R4 4x4 Loop, R5 Framebuffer)
    //   6 -> 8x8 + Short (-4 B) & Toggle + beq skips & Macros (R6 Hole Page)
    //   7 -> 8x8 + Leaky & Dense + srli/slli (R7 Shift Array)
    //   8 -> 8x8 + TICKS/blt (R8 Ring Buffer)
    //   9+ -> 8x8 + Coupled + Dual-Bank + jal/ret Functions (R9 Remap)
    const targetTier = fixed >= 10 ? 10 : fixed;
    const grew = ex.rf_sync_field_tier(targetTier) === 1;

    let targetOreMask = 1; // ORE_PLAIN (Soft)
    if (fixed >= 4) targetOreMask |= (1 << 1);            // ORE_TOUGH (◆ Deep)
    if (fixed >= 6) targetOreMask |= (1 << 6) | (1 << 4); // ORE_DUD (✕ Short) + ORE_PARITY (⇄ Toggle)
    if (fixed >= 7) targetOreMask |= (1 << 2) | (1 << 5); // ORE_UNSTABLE (⚡ Leaky) + ORE_RICH (★ Dense)
    if (fixed >= 9) targetOreMask |= (1 << 3);            // ORE_LINKED (∞ Coupled)
    const prevOreMask = ex.rf_ore_mask ? (ex.rf_ore_mask() >>> 0) : 1;
    const newOres = ex.rf_sync_ore_mask ? (ex.rf_sync_ore_mask(targetOreMask) === 1) : false;

    const targetDroneTier =
      fixed >= 9 ? 9 :
      fixed >= 8 ? 8 :
      fixed >= 7 ? 6 :
      fixed >= 6 ? 5 :
      fixed >= 4 ? 4 :
      fixed >= 2 ? 2 :
      fixed >= 1 ? 1 : 0;
    const droneSynced = ex.rf_sync_drone_tier ? (ex.rf_sync_drone_tier(targetDroneTier) === 1) : false;
    const newBank = (fixed >= 9 && ex.rf_sync_bank_unlock) ? (ex.rf_sync_bank_unlock(1) === 1) : false;

    const notes = [];
    if (grew) notes.push(`Board ${ex.rf_w()}×${ex.rf_h()}`);
    if (newOres) {
      const added = targetOreMask & (~prevOreMask);
      const names = [];
      if (added & (1 << 1)) names.push('◆ Deep');
      if (added & (1 << 6)) names.push('✕ Short');
      if (added & (1 << 4)) names.push('⇄ Toggle');
      if (added & (1 << 2)) names.push('⚡ Leaky');
      if (added & (1 << 5)) names.push('★ Dense');
      if (added & (1 << 3)) names.push('∞ Coupled');
      if (names.length) notes.push(`${names.join(' & ')} cells`);
    }
    if (newBank) notes.push('Dual-Bank');

    if (grew || newOres || droneSynced || newBank) {
      saveProgress();
      renderAll();
    }
    return { grew, newOres, newBank, notes };
  }

  let coach = null;
  window.addEventListener('burnout:cloud-pulled', (ev) => {
    const keys = (ev && ev.detail && Array.isArray(ev.detail.keys)) ? ev.detail.keys : [];
    if (keys.includes(STORAGE_KEY)) loadProgress();
    if (keys.includes('burnout_memtree_v3') && memTree && typeof memTree.reloadFromStorage === 'function') {
      memTree.reloadFromStorage();
      syncBoardGridFromMemTree();
    }
    if (keys.includes(STORAGE_KEY) || keys.includes('burnout_memtree_v3')) {
      renderAll();
    }
  });
  memTree = createMemTreeController({
    ex,
    telemetry,
    aiBridge,
    getDroneTier: () => ex.rf_unlocked_tier(),
    getDroneTierName: (t) => (TIER_UNLOCKS[t] ? TIER_UNLOCKS[t].name : `Tier ${t}`),
    onOpenTools: () => {
      if (workspace) workspace.setUi({ screen: 'LEARN', overlay: 'NONE' });
    },
    onOpenHwModal: () => {
      openHwModal();
    },
    onRegionSelected: () => {
      openHwModal();
    },
    onQuizOpenChange: (open) => {
      if (!workspace) return;
      if (open) {
        if (isHwModalOpen()) returnToHwModal = true;
        workspace.setUi({ overlay: 'QUIZ' });
      } else if (returnToHwModal) {
        returnToHwModal = false;
        workspace.openInstrOverlay('rf-hw-modal');
      } else {
        workspace.setUi({ overlay: 'NONE' });
      }
    },
    onRegionRunState: (isRunning) => {
      if (!workspace || isHwModalOpen()) return;
      const cur = workspace.getUi();
      if (isRunning && cur.screen === 'PLAY') {
        workspace.setUi({ sheet: cur.sheet === 'FULL' ? 'PEEK' : cur.sheet, ghost: true });
      } else if (!isRunning && cur.ghost && !running) {
        workspace.setUi({ ghost: false });
      }
    },
    onOpenUnlocks: () => {
      if (workspace) workspace.setPanelOpen('unlocks', true);
    },
    onProgramExecuted: (ops) => {
      regMastery.recordMemTreeOps(ops);
    },
    onBytesChanged: (bytes) => {
      syncRfBankToMtBytes(bytes);
      syncAuthoritativeBytes(bytes);
      saveProgress();
      renderHud();
      renderShopStrip();
      coach?.sync();
    },
    onCoachRun: () => coach?.onRun(),
    onCoachPurchase: (uid, cost) => {
      coach?.onPurchase(uid, cost);
      const spendAmt = Math.max(0, Math.floor(Number(cost) || 0));
      if (spendAmt > 0) {
        fetch('/api/economy/bytes/spend', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: spendAmt, reason: `refresh_unlock_${uid}` }),
        }).then((r) => r.ok ? r.json() : null).then((d) => {
          if (d && d.economy && typeof d.economy.coins === 'number') {
            window.dispatchEvent(new CustomEvent('burnout:bytes-update', { detail: { bytes: d.economy.coins } }));
          }
        }).catch(() => {});
      }
    },
    onCoachRegion: () => coach?.onRegionChanged(),
    onRegionRepaired: (rid, bytes, info) => {
      const mtNow = ex.mt_w_recovered_bytes();
      syncRfBankToMtBytes(mtNow);
      syncAuthoritativeBytes(mtNow);
      const rDomain = rid <= 1 ? 'binary_bits'
        : rid <= 3 ? 'bitwise_ops'
          : (rid === 4 || rid === 5) ? 'memory_ptrs'
            : rid <= 5 ? 'control_flow'
              : rid <= 7 ? 'hardware_io'
                : 'simd_vector';
      recordMastery(rDomain, 24, { gameId: 'refresh', subskill: `memtree_r${rid}`, clear: true });
      reportCloudGameResult({ gameId: 'refresh', boardKey: 'memtree', score: Math.max(mtNow, (rid + 1) * 150 + (bytes || 0)), level: rid + 1, completed: true, meta: { region: rid, bytes } });
      reportAsmPuzzleSolved('refresh', `region_${rid}`, { region: rid, bytes }).then((res) => {
        if (res && res.coins_award > 0) {
          showBanner(`⚡ +${res.coins_award} Bytes credited to your account for repairing Region ${rid + 1}!`, true);
        }
      });
      const sync = syncBoardGridFromMemTree();
      if (sync.grew) telemetry.emit('board_grid_expand', { w: ex.rf_w(), h: ex.rf_h() });
      triggerBotAnim(5, 1800);
      const gridNote = sync.notes.length ? ` Unlocked: ${sync.notes.join(' + ')}!` : '';
      showBanner(`✅ Memory region permanently repaired (+${bytes} B recovered)!${gridNote}`, true);
      saveProgress();
      renderHud();
      renderShopStrip();
      if (info && info.toRid !== info.fromRid) {
        if (sync.notes.length) info.toMeta = `${info.toMeta} · ${sync.notes.join(' + ')}!`;
        playHardwareTransition(bytes, info);
      }
    },
  });
  const newRunBtn = $('rf-new-run-btn');
  if (newRunBtn) {
    newRunBtn.addEventListener('click', async () => {
      if (!confirm('Reset ALL Refresh progress (Drone, Memory Tree, Unlocks, Scripts, Mastery, Lessons, Library) and start a fresh 0 B run?')) return;
      isResettingRun = true;
      running = false;
      try {
        await removeKeys([
          STORAGE_KEY,
          'burnout_memtree_v3',
          'burnout_memtree_v2',
          'burnout_rf_scripts_v1',
          REG_MASTERY_KEY,
          'burnout_learned_puzzles_v1',
          'burnout_chapters_done_v1',
          'burnout.lib.v1',
          'burnout_stress_relief_v1',
          'burnout_hub_v1',
          'burnout.coach.pknow.v1',
          'burnout.coach.log.v1',
        ]);
      } catch {}
      location.reload();
    });
  }
  const resetAllBtn = $('rf-reset-all-btn');
  if (resetAllBtn) {
    resetAllBtn.addEventListener('click', async () => {
      if (!confirm('Delete ALL saved BURNOUT progress across EVERY game (Campaign, Refresh, Shared Bytes, Robot Calm, Mastery, Bits Blitz, Bubble Crush, Bit Puzzle, Chains, Bridge)? This cannot be undone.')) return;
      isResettingRun = true;
      running = false;
      try { await resetAllBurnoutProgress(); } catch {}
      location.reload();
    });
  }

  // Unify single currency between Drone Sandbox bank and EMP Memory Tree bytes
  if (ex.mt_w_recovered_bytes && ex.mt_w_set_bytes) {
    const startMt = ex.mt_w_recovered_bytes() >>> 0;
    const startRf = ex.rf_bank_power() >>> 0;
    let boughtAnyUnlock = false;
    if (ex.mt_w_unlock_count) {
      for (let u = 1; u < ex.mt_w_unlock_count(); u++) {
        if (ex.mt_w_unlock_lvl(u) > 0) boughtAnyUnlock = true;
      }
    }
    if (startMt === 0 && startRf > 0 && ex.mt_w_repaired_mask() === 0 && !boughtAnyUnlock) {
      ex.mt_w_set_bytes(startRf);
      memTree.syncExternalBytes(true);
    } else {
      syncRfBankToMtBytes(startMt);
    }
  }

  telemetry.registerStateProvider('drone', () => {
    const prog = [];
    const n = ex.rf_prog_len();
    for (let i = 0; i < n; i++) prog.push(core.s('rf_fmt_line', i));
    return {
      arch: isArm64() ? 'ARM64' : 'RV32I',
      grid: `${ex.rf_w()}x${ex.rf_h()}`,
      running,
      dirty,
      fast,
      rate: fmtRate(ex.rf_rate_x10()),
      bestRate: fmtRate(ex.rf_best_rate_x10()),
      stress: ex.rf_stress ? ex.rf_stress() : 0,
      pc: ex.rf_pc(),
      regs: {
        t0: ex.rf_reg(5), t1: ex.rf_reg(6), t2: ex.rf_reg(7),
        t3: ex.rf_reg(28), a0: ex.rf_reg(10), ra: ex.rf_reg(1),
      },
      buses: {
        i2cDrill: !!ex.rf_drill_unlocked(),
        spiScan: !!ex.rf_spi_unlocked(),
        uart: !!ex.rf_uart_unlocked(),
      },
      program: prog,
    };
  });
  telemetry.registerStateProvider('register_mastery', () => regMastery.getSummary());

  coach = initCoachUI({
    ex,
    mem: ex.memory,
    onNavigateNode(node) {
      if (!node) return;
      if (node.kind === 'region') {
        workspace.setPanelOpen('memtree', true);
        memTree.selectNode(node.ref_id | 0);
      } else if (node.kind === 'unlock') {
        workspace.setPanelOpen('unlocks', true);
      } else if (node.kind === 'chapter') {
        memTree.openCourseChapter(node.ref_id | 0);
      } else {
        workspace.setPanelOpen('memtree', true);
      }
    },
  });
  syncBoardGridFromMemTree();
  if (location.hash.includes('node=')) {
    workspace.setPanelOpen('memtree', true);
  }
  window.addEventListener('burnout:bytes-synced', (ev) => {
    const srvB = ev && ev.detail && typeof ev.detail.bytes === 'number' ? ev.detail.bytes : null;
    if (srvB === null || !ex || !ex.mt_w_set_bytes) return;
    const target = (srvB + pendingServerBytesDelta) >>> 0;
    const curMt = ex.mt_w_recovered_bytes ? (ex.mt_w_recovered_bytes() >>> 0) : 0;
    if (target !== curMt) {
      ex.mt_w_set_bytes(target);
      syncRfBankToMtBytes(target);
      if (memTree) memTree.syncExternalBytes(true);
      renderHud();
      renderShopStrip();
    }
  });
  const consumeExternalHubRewards = () => {
    try {
      const notes = [];
      const ext = consumePendingBytes();
      if (ext.amount > 0 && ex.mt_w_recovered_bytes && ex.mt_w_set_bytes) {
        const curMt = ex.mt_w_recovered_bytes() >>> 0;
        const nextMt = curMt + ext.amount;
        ex.mt_w_set_bytes(nextMt);
        syncRfBankToMtBytes(nextMt);
        syncAuthoritativeBytes(nextMt);
        if (memTree) memTree.syncExternalBytes(true);
        saveProgress();
        notes.push(`💾 +${ext.amount} Shared B synced from other games`);
      } else if (ex.mt_w_recovered_bytes) {
        syncAuthoritativeBytes(ex.mt_w_recovered_bytes() >>> 0);
      }

      const calmPts = consumePendingCalm();
      if (calmPts > 0 && ex.rf_relax) {
        const before = ex.rf_stress ? ex.rf_stress() : 0;
        ex.rf_relax(Math.min(100, Math.round(calmPts)));
        if (before > 0) {
          triggerBotAnim(5, 1600);
          notes.push(`😌 Drone cooled down −${Math.min(before, Math.round(calmPts))}% stress`);
        }
      }
      if (notes.length) {
        showBanner(notes.join(' · '), true);
        renderHud();
        renderShopStrip();
      }
    } catch {}
  };
  consumeExternalHubRewards();
  window.addEventListener('focus', consumeExternalHubRewards);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) consumeExternalHubRewards(); });
  $('rf-stress-btn')?.addEventListener('click', () => {
    const st = ex.rf_stress ? ex.rf_stress() : 0;
    const b = $('rf-banner');
    if (!b) return;
    b.hidden = false;
    b.className = 'rf-banner';
    b.replaceChildren(
      document.createTextNode(`Drone Stress ${st}%${st >= 75 ? ' (recovery rate halved!)' : ''}. Calm break: `),
      Object.assign(h('a', 'rf-sbtn', '🎮 All Games'), { href: 'games.html?v=20261217.118' }),
      document.createTextNode(' '),
      Object.assign(h('a', 'rf-sbtn', '⚡ Bits'), { href: 'bits.html?v=20261217.118' }),
      document.createTextNode(' '),
      Object.assign(h('a', 'rf-sbtn', '🫧 Bubbles'), { href: 'bubbles.html?v=20261217.118' }),
      document.createTextNode(' '),
      Object.assign(h('a', 'rf-sbtn', '◼ Grid'), { href: 'index.html?v=20261217.118#grid' }),
    );
  });
  syncCanvasSize();
  renderAll();
  if (!userPaused) startRun();
  let lastAnimDraw = 0;
  const animLoop = (ts) => {
    if (botImgReady && !document.hidden && ts - lastAnimDraw >= 80) {
      lastAnimDraw = ts;
      renderCanvas(ts);
    }
    requestAnimationFrame(animLoop);
  };
  requestAnimationFrame(animLoop);
}

boot().catch((err) => {
  showBanner('Failed to load Refresh core: ' + err.message, false);
});
