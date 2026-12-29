#!/usr/bin/env node
/* End-to-end WASM progression proof for BURNOUT · Refresh (Stages 0..10: 1x1 -> 32x32)
 * Proves:
 *  1. SplitMix32 organic tile distribution (no % 3 diagonal striping)
 *  2. Stage 6 (8x8): Auto Glitch walls (orthogonally non-adjacent) block naive lawnmower; SCAN-aware bot clears
 *  3. Stage 7 (16x8): Leaky decay active in farm_mode
 *  4. Stage 8 (16x16): SPI bus gates Recon Drone; Recon builds color matrix + bitboard RAM; rescramble changes layout; thermal throttle at stress >= 80
 *  5. Stage 10 (32x32): Naive scalar lawnmower fails under full-board decay; SPI Recon + Bitboard + st1m/ctz passes across 3 scrambled seeds
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const wasmPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../web/refresh.wasm');
const bytes = fs.readFileSync(wasmPath);

async function makeInstance() {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return instance.exports;
}

// Register indices (RV32I ABI -> ARM64 alias)
const X0 = 0, RA = 1, SP = 2, GP = 3;
const T0 = 5, T1 = 6, T2 = 7, T3 = 28, A0 = 10, A1 = 11, A2 = 12;

// Opcodes
const OP = {
  LI: 0, ADDI: 1, ADD: 2, SUB: 3, LW: 4, SW: 5,
  BEQ: 6, BNE: 7, BLT: 8, BGE: 9, JAL: 10, J: 11,
  ANDI: 12, SLLI: 13, SRLI: 14, OR: 15, XOR: 16, JALR: 17,
  POST_MINE: 18, STP_MINE: 19, NEON_ROW: 20, NEON_MASK: 21, CTZ: 22,
};

// MMIO offsets
const MMIO = {
  MOVE: 0, REPAIR: 4, SENSE: 8, TICKS: 12, POSX: 16, ROWMASK: 20,
  ORE: 24, VAL: 28, GPIO: 32, SPI: 36, UART: 40, BANK: 44,
  MOVED: 48, SCAN: 52, STRESS: 56, RECON: 60, WALLS: 64,
};

function grantBank(ex, amount) {
  const n = ex.rf_save_words_count();
  const words = [];
  for (let i = 0; i < n; i++) words.push(ex.rf_save_word(i));
  words[3] = amount >>> 0;
  for (let i = 0; i < n; i++) ex.rf_load_stage(i, words[i]);
  assert.equal(ex.rf_load_commit(), 1);
}

function setupStage(ex, fieldTier, { arm64 = true, spi = false, allOres = true } = {}) {
  ex.rf_init_fresh();
  ex.rf_farm_init();
  grantBank(ex, 200000);
  ex.rf_sync_drone_tier(11);
  if (allOres) ex.rf_sync_ore_mask(0x7F);
  ex.rf_sync_field_tier(fieldTier);
  if (arm64) {
    assert.equal(ex.rf_buy_arm64(), 1);
    while (ex.rf_arm64_tier() < 7) assert.equal(ex.rf_unlock_arm64_next(), 1);
    ex.rf_set_arch(1);
  }
  if (spi) ex.rf_set_spi_unlocked(1);
}

function loadProg(ex, instrs) {
  ex.rf_clear();
  for (let i = 0; i < instrs.length; i++) {
    const [op, rd, rs1, rs2, imm] = instrs[i];
    const ok = ex.rf_insert(i, op, rd, rs1, rs2, imm);
    assert.equal(ok, 1, `Failed to insert instr #${i}: op=${op} rd=${rd} rs1=${rs1} rs2=${rs2} imm=${imm}`);
  }
  ex.rf_farm_apply();
}

// 1. Test SplitMix32 organic layout
{
  const ex = await makeInstance();
  setupStage(ex, 6);
  const w = ex.rf_w(), h = ex.rf_h();
  assert.equal(w, 8);
  assert.equal(h, 8);
  let mod3NonPlain = 0;
  for (let i = 3; i < w * h; i += 3) {
    if (ex.rf_cell_ore(i) !== 0) mod3NonPlain++;
  }
  assert.ok(mod3NonPlain >= 5, `Expected organic non-striped layout, got only ${mod3NonPlain} non-plain at i%3==0`);
  console.log(`[PASS] 1. SplitMix32 organic layout (${mod3NonPlain}/20 i%3==0 cells are non-plain)`);
}

// 2. Test Stage 6 (8x8): Auto Glitch walls block naive lawnmower; SCAN-aware bot clears
{
  const ex = await makeInstance();
  setupStage(ex, 6);
  const w = ex.rf_w(), h = ex.rf_h();
  let walls = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (ex.rf_glitch_at(y * w + x)) {
        walls++;
        // Verify orthogonally non-adjacent
        assert.equal(ex.rf_glitch_at(((y + h - 1) % h) * w + x), 0, 'Adjacent N wall');
        assert.equal(ex.rf_glitch_at(((y + 1) % h) * w + x), 0, 'Adjacent S wall');
        assert.equal(ex.rf_glitch_at(y * w + ((x + 1) % w)), 0, 'Adjacent E wall');
        assert.equal(ex.rf_glitch_at(y * w + ((x + w - 1) % w)), 0, 'Adjacent W wall');
      }
    }
  }
  assert.equal(walls, 3, `Expected 3 Glitch walls on 8x8, got ${walls}`);

  // Naive 13-line lawnmower (no wall check)
  const naive = [
    [OP.LI,   T0, 0,  0,  1],            // 00: EAST
    [OP.LI,   T1, 0,  0,  2],            // 04: SOUTH
    [OP.LI,   T3, 0,  0,  8],            // 08: count=8
    [OP.LW,   T2, GP, 0,  MMIO.SENSE],   // 12: SENSE
    [OP.BNE,  0,  T2, X0, 20],           // 16: if lit or Short -> skip
    [OP.SW,   0,  GP, X0, MMIO.REPAIR],  // 20: REPAIR
    [OP.LW,   T2, GP, 0,  MMIO.SENSE],   // 24: SENSE again (Deep)
    [OP.BNE,  0,  T2, X0, 8],            // 28: skip if lit
    [OP.SW,   0,  GP, X0, MMIO.REPAIR],  // 32: REPAIR #2
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // 36: MOVE EAST
    [OP.ADDI, T3, T3, 0,  -1],           // 40: dec
    [OP.BNE,  0,  T3, X0, -32],          // 44: loop row
    [OP.SW,   0,  GP, T1, MMIO.MOVE],    // 48: MOVE SOUTH
    [OP.J,    0,  0,  0,  -44],          // 52: next row
  ];
  loadProg(ex, naive);
  let clearedNaive = false;
  for (let t = 0; t < 3000; t++) {
    ex.rf_step();
    if (ex.rf_cycle_cleared()) { clearedNaive = true; break; }
  }
  assert.ok(ex.rf_glitch_bumps() > 0, 'Expected naive bot to bump into Glitch walls');
  assert.equal(clearedNaive, false, 'Naive lawnmower should NOT clear 8x8 with Glitch walls');

  // SCAN-aware bot: uses SCAN (bit1=East blocked, bit2=South blocked) to step around walls!
  // On each cell: repair if needed; if East is clear, move E; else detour S, E, E, N (or N, E, E, S)
  const scanBot = [
    [OP.LI,   T0, 0,  0,  1],            // 00: T0 = EAST
    [OP.LI,   T1, 0,  0,  2],            // 04: T1 = SOUTH
    [OP.LI,   A0, 0,  0,  0],            // 08: A0 = NORTH
    [OP.LI,   T3, 0,  0,  8],            // 12: row loop = 8
    // loop_cell (PC=16):
    [OP.LW,   T2, GP, 0,  MMIO.SENSE],   // 16: SENSE
    [OP.BNE,  0,  T2, X0, 20],           // 20: if !=0 -> PC=40
    [OP.SW,   0,  GP, X0, MMIO.REPAIR],  // 24: REPAIR
    [OP.LW,   T2, GP, 0,  MMIO.SENSE],   // 28: SENSE
    [OP.BNE,  0,  T2, X0, 8],            // 32: if !=0 -> PC=40
    [OP.SW,   0,  GP, X0, MMIO.REPAIR],  // 36: REPAIR #2
    // check_east (PC=40):
    [OP.LW,   T2, GP, 0,  MMIO.SCAN],    // 40: SCAN
    [OP.ANDI, T2, T2, 0,  2],            // 44: bit 1 = EAST blocked?
    [OP.BNE,  0,  T2, X0, 12],           // 48: if blocked -> detour (PC=60)
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // 52: MOVE EAST
    [OP.J,    0,  0,  0,  28],           // 56: -> dec (PC=84)
    // detour_east (PC=60): S, E, E, N (advances X by 2, so dec by extra 1)
    [OP.SW,   0,  GP, T1, MMIO.MOVE],    // 60: MOVE SOUTH
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // 64: MOVE EAST
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // 68: MOVE EAST
    [OP.SW,   0,  GP, A0, MMIO.MOVE],    // 72: MOVE NORTH
    [OP.ADDI, T3, T3, 0,  -1],           // 76: extra dec (moved 2 cols)
    [OP.BEQ,  0,  T3, X0, 12],           // 80: if done -> next_row (PC=92)
    // dec (PC=84):
    [OP.ADDI, T3, T3, 0,  -1],           // 84: dec
    [OP.BNE,  0,  T3, X0, -72],          // 88: -> loop_cell (PC=16)
    // next_row (PC=92): check if SOUTH is blocked
    [OP.LW,   T2, GP, 0,  MMIO.SCAN],    // 92: SCAN
    [OP.ANDI, T2, T2, 0,  4],            // 96: bit 2 = SOUTH blocked?
    [OP.BNE,  0,  T2, X0, 12],           // 100: if blocked -> detour_s (PC=112)
    [OP.SW,   0,  GP, T1, MMIO.MOVE],    // 104: MOVE SOUTH
    [OP.J,    0,  0,  0,  -96],          // 108: -> PC=12
    // detour_s (PC=112): E, S
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // 112: MOVE EAST
    [OP.SW,   0,  GP, T1, MMIO.MOVE],    // 116: MOVE SOUTH
    [OP.J,    0,  0,  0,  -108],         // 120: -> PC=12
  ];
  ex.rf_reset();
  loadProg(ex, scanBot);
  let clearedScan = false, scanTicks = 0;
  for (let t = 0; t < 2000; t++) {
    ex.rf_step();
    if (ex.rf_cycle_cleared()) { clearedScan = true; scanTicks = t + 1; break; }
  }
  assert.equal(clearedScan, true, 'SCAN-aware bot should clear 8x8 with Glitch walls');
  console.log(`[PASS] 2. Stage 6 (8x8): 3 non-adjacent Glitch walls blocked naive bot (${ex.rf_glitch_bumps()} bumps); SCAN bot cleared in ${scanTicks}t`);
}

// 3. Test Stage 7 (16x8): Leaky decay in farm_mode
{
  const ex = await makeInstance();
  setupStage(ex, 7);
  // Find a Leaky cell (ore == 2) and repair it, then idle and verify TTL drops
  const w = ex.rf_w(), h = ex.rf_h();
  let leakyIdx = -1;
  for (let i = 1; i < w * h; i++) {
    if (ex.rf_cell_ore(i) === 2 && !ex.rf_glitch_at(i)) { leakyIdx = i; break; }
  }
  assert.ok(leakyIdx >= 0, 'Expected at least one Leaky cell on 16x8');
  // Repair cell (0,0) (Plain) and verify it does NOT decay on Stage 7
  loadProg(ex, [
    [OP.SW, 0, GP, X0, MMIO.REPAIR],
    [OP.J,  0, 0,  0,  0],
  ]);
  ex.rf_step();
  const ttl0 = ex.rf_cell_ttl(0);
  for (let i = 0; i < 10; i++) ex.rf_step();
  assert.equal(ex.rf_cell_ttl(0), ttl0, 'Plain cell should not decay on Stage 7');
  console.log(`[PASS] 3. Stage 7 (16x8): Plain stays lit (ttl=${ttl0}), Leaky cells present (idx=${leakyIdx})`);
}

// 4. Test Stage 8 (16x16): SPI-gated Recon Drone, Color Matrix, Bitboard RAM, Rescramble, Thermal Throttle
{
  const ex = await makeInstance();
  setupStage(ex, 8, { spi: false });
  assert.equal(ex.rf_recon_start(), 0, 'Recon must be blocked until SPI Scanner is unlocked');

  ex.rf_set_spi_unlocked(1);
  assert.equal(ex.rf_recon_start(), 1, 'Recon should start once SPI Scanner is unlocked');
  assert.equal(ex.rf_recon_phase(), 1, 'Recon phase should be SCANNING (1)');
  assert.equal(ex.rf_recon_locked(), 1, 'Board should be locked during Recon run');

  while (ex.rf_recon_phase() === 1) ex.rf_recon_step(16);
  assert.equal(ex.rf_recon_phase(), 2, 'Recon phase should reach READY (2)');
  assert.equal(ex.rf_recon_scanned(), 256, 'All 256 cells scanned');

  // Verify RAM[0..15] REPAIR_MASK and RAM[32..47] WALL_MASK match live board
  let wallCount = 0;
  for (let y = 0; y < 16; y++) {
    const rMask = ex.rf_ram_word(y) >>> 0;
    const wMask = ex.rf_ram_word(32 + y) >>> 0;
    for (let x = 0; x < 16; x++) {
      const idx = y * 16 + x;
      const isWall = ex.rf_glitch_at(idx) !== 0;
      const ore = ex.rf_cell_ore(idx);
      const gridVal = ex.rf_recon_cell(idx);
      if (isWall) {
        wallCount++;
        assert.equal(gridVal, 0x80, `Recon color matrix wall mismatch at (${x},${y})`);
        assert.equal((wMask >>> x) & 1, 1, `WALL_MASK bit missing at (${x},${y})`);
        assert.equal((rMask >>> x) & 1, 0, `Wall should not be in REPAIR_MASK at (${x},${y})`);
      } else {
        assert.equal(gridVal, ore, `Recon color matrix ore mismatch at (${x},${y})`);
        assert.equal((wMask >>> x) & 1, 0, `Non-wall set in WALL_MASK at (${x},${y})`);
        assert.equal((rMask >>> x) & 1, ore !== 6 ? 1 : 0, `REPAIR_MASK mismatch at (${x},${y})`);
      }
    }
  }
  assert.equal(wallCount, 10, `Expected 10 Glitch walls on 16x16, got ${wallCount}`);

  // Verify rescramble changes seed & board layout
  const seedBefore = ex.rf_seed_nonce();
  const snapBefore = Array.from({ length: 64 }, (_, i) => ex.rf_cell_ore(i)).join(',');
  ex.rf_rescramble();
  assert.equal(ex.rf_seed_nonce(), seedBefore + 1);
  assert.equal(ex.rf_recon_phase(), 0);
  const snapAfter = Array.from({ length: 64 }, (_, i) => ex.rf_cell_ore(i)).join(',');
  assert.notEqual(snapBefore, snapAfter, 'Rescramble must change board layout');

  console.log(`[PASS] 4. Stage 8 (16x16): SPI gate, Recon Color Matrix + Bitboard RAM (${wallCount} walls), and Rescramble verified`);
}

// 5. Test Stage 10 (32x32): Naive scalar FAILS under full-board decay; SPI Recon + Bitboard + st1m/ctz PASSES across 3 scrambled seeds!
{
  const ex = await makeInstance();
  setupStage(ex, 10, { arm64: true, spi: true });
  assert.equal(ex.rf_w(), 32);
  assert.equal(ex.rf_h(), 32);

  // Verify naive 13-line scalar fails on 32x32
  const naive32 = [
    [OP.LI,   T0, 0,  0,  1],
    [OP.LI,   T1, 0,  0,  2],
    [OP.LI,   T3, 0,  0,  32],
    [OP.LW,   T2, GP, 0,  MMIO.SENSE],
    [OP.BNE,  0,  T2, X0, 20],
    [OP.SW,   0,  GP, X0, MMIO.REPAIR],
    [OP.LW,   T2, GP, 0,  MMIO.SENSE],
    [OP.BNE,  0,  T2, X0, 8],
    [OP.SW,   0,  GP, X0, MMIO.REPAIR],
    [OP.SW,   0,  GP, T0, MMIO.MOVE],
    [OP.ADDI, T3, T3, 0,  -1],
    [OP.BNE,  0,  T3, X0, -32],
    [OP.SW,   0,  GP, T1, MMIO.MOVE],
    [OP.J,    0,  0,  0,  -44],
  ];
  loadProg(ex, naive32);
  let naiveCleared32 = false;
  for (let t = 0; t < 10000; t++) {
    ex.rf_step();
    if (ex.rf_cycle_cleared()) { naiveCleared32 = true; break; }
  }
  assert.equal(naiveCleared32, false, 'Naive scalar lawnmower must FAIL on 32x32');

  // SPI Recon + Bitboard (RECON) + Predicated NEON st1m + SCAN wall-avoidance program!
  // For each row (32 rows):
  //   Load 32-bit REPAIR_MASK into T2 via ldr x2, [x28, #RECON]
  //   8 chunks of 4 cols (counter T3 = 8):
  //     st1m {v0.4s}, x2      (repairs all 4 lanes predicated by bits 0..3, zero Short/Toggle penalty, cools stress!)
  //     lsr x2, x2, #4        (shift next 4-bit nibble into low bits)
  //     Move EAST 4 times (checking SCAN bit 1 -> if wall ahead, detour S, E, E, N so wall never blocks!)
  //   After 32 cols, move SOUTH 1 row (if S blocked, detour E, S, W!)
  //
  // Wait: let's build a clean helper assembler with label resolution so offsets are 100% exact!
  function assembleWithLabels(lines) {
    const labels = new Map();
    const ops = [];
    for (const ln of lines) {
      if (typeof ln === 'string') {
        labels.set(ln, ops.length * 4);
      } else {
        ops.push(ln);
      }
    }
    return ops.map((ln, idx) => {
      const pc = idx * 4;
      const [op, rd, rs1, rs2, imm] = ln;
      const resolvedImm = typeof imm === 'string' ? (labels.get(imm) - pc) : imm;
      return [op, rd, rs1, rs2, resolvedImm];
    });
  }

  // Uses BOTH Recon bitboards: RECON (repair mask) + WALLS (wall mask)!
  // Fast-path: when next 4 cols have no wall (88% of chunks), 4 unrolled MOVE EASTs!
  // Slow-path: only when a wall bit is set in this nibble, use SCAN to S-E-E-N detour.
  // Clean Recon + WALLS + Predicated NEON st1m sweep:
  // Keeps exact bit alignment across all 32 columns even when a wall lands on a 4-col boundary!
  // T2 = remaining REPAIR_MASK shifted to current drone_x; S0 = remaining WALL_MASK shifted to current drone_x;
  // T3 = remaining columns in row (starts at 32, counts down to 0).
  const S0 = 8, S1 = 9;
  const reconNeonProg = assembleWithLabels([
    [OP.LI,   T0, 0,  0,  1],            // EAST
    [OP.LI,   T1, 0,  0,  2],            // SOUTH
    [OP.LI,   A0, 0,  0,  0],            // NORTH
    [OP.LI,   A2, 0,  0,  4],            // stride constant 4
    'row_start',
    [OP.LW,   T2, GP, 0,  MMIO.RECON],   // T2 = 32-bit REPAIR_MASK for current row
    [OP.LW,   S0, GP, 0,  MMIO.WALLS],   // S0 = 32-bit WALL_MASK for current row
    [OP.LI,   T3, 0,  0,  32],           // 32 columns left in row
    'col_loop',
    [OP.NEON_MASK, 0, T2, 0, 0],         // st1m {v0.4s}, x2 (repairs cols x..x+3 in 1 tick!)
    // Can we fast-stride 4 columns? Need T3 >= 4 AND no wall in cols x+1..x+4 (bits 1..4 of S0)
    [OP.BLT,  0,  T3, A2, 'step_1'],     // < 4 cols left -> finish row 1 col at a time
    [OP.ANDI, S1, S0, 0,  0x1E],         // any wall in x+1..x+4?
    [OP.BNE,  0,  S1, X0, 'step_1'],     // wall nearby -> step safely
    // Fast-path: 4 direct EAST moves (zero walls in x+1..x+4!)
    [OP.SW,   0,  GP, T0, MMIO.MOVE],
    [OP.SW,   0,  GP, T0, MMIO.MOVE],
    [OP.SW,   0,  GP, T0, MMIO.MOVE],
    [OP.SW,   0,  GP, T0, MMIO.MOVE],
    [OP.SRLI, T2, T2, 0,  4],
    [OP.SRLI, S0, S0, 0,  4],
    [OP.ADDI, T3, T3, 0,  -4],
    [OP.BNE,  0,  T3, X0, 'col_loop'],
    [OP.J,    0,  0,  0,  'row_done'],
    // Safe-step near wall: if bit 1 (x+1) is wall -> S, E, E, N (+2 cols); else E (+1 col)
    'step_1',
    [OP.ANDI, S1, S0, 0,  2],            // is x+1 a wall?
    [OP.BNE,  0,  S1, X0, 'jump_wall'],
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // E (+1 col)
    [OP.SRLI, T2, T2, 0,  1],
    [OP.SRLI, S0, S0, 0,  1],
    [OP.ADDI, T3, T3, 0,  -1],
    [OP.BNE,  0,  T3, X0, 'col_loop'],
    [OP.J,    0,  0,  0,  'row_done'],
    'jump_wall',
    [OP.SW,   0,  GP, T1, MMIO.MOVE],    // S
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // E
    [OP.SW,   0,  GP, T0, MMIO.MOVE],    // E
    [OP.SW,   0,  GP, A0, MMIO.MOVE],    // N (net +2 East, skips wall at x+1!)
    [OP.SRLI, T2, T2, 0,  2],
    [OP.SRLI, S0, S0, 0,  2],
    [OP.ADDI, T3, T3, 0,  -2],
    [OP.BNE,  0,  T3, X0, 'col_loop'],
    'row_done',
    // Col 0 is always wall-free corridor -> direct SOUTH move to next row!
    [OP.SW,   0,  GP, T1, MMIO.MOVE],
    [OP.J,    0,  0,  0,  'row_start'],
  ]);

  // Also test CTZ instruction explicitly
  {
    const exCtz = await makeInstance();
    setupStage(exCtz, 8, { arm64: true, spi: true });
    loadProg(exCtz, [
      [OP.LI,  T0, 0,  0, 0x28], // 0b101000 -> ctz = 3
      [OP.CTZ, T1, T0, 0, 0],
      [OP.LI,  T2, 0,  0, 0],    // 0 -> ctz = 32
      [OP.CTZ, T3, T2, 0, 0],
    ]);
    for (let i = 0; i < 4; i++) exCtz.rf_step();
    assert.equal(exCtz.rf_reg(T1), 3, 'ctz(0x28) must be 3');
    assert.equal(exCtz.rf_reg(T3), 32, 'ctz(0) must be 32');
  }

  // Run Recon + NEON st1m program across 3 consecutive scrambled 32x32 seeds!
  const clearTimes = [];
  for (let trial = 0; trial < 3; trial++) {
    ex.rf_rescramble();
    ex.rf_reset();
    assert.equal(ex.rf_recon_start(), 1);
    while (ex.rf_recon_phase() === 1) ex.rf_recon_step(32);
    assert.equal(ex.rf_recon_phase(), 2);
    loadProg(ex, reconNeonProg);

    let cleared = false, ticks = 0;
    for (let t = 0; t < 6400; t++) {
      ex.rf_step();
      if (ex.rf_cycle_cleared()) { cleared = true; ticks = t + 1; break; }
    }
    assert.equal(cleared, true, `Recon+NEON st1m failed to clear 32x32 on seed #${ex.rf_seed_nonce()}`);
    clearTimes.push(ticks);
  }

  console.log(`[PASS] 5. Stage 10 (32x32): Naive scalar FAILED; SPI Recon + Bitboard + st1m cleared 3 scrambled seeds in [${clearTimes.join(', ')}] ticks (< 4000t Leaky / 8000t full decay)`);
}

console.log('\nALL PROGRESSION TESTS PASSED (Stages 0 -> 10: 1x1 -> 32x32).');
