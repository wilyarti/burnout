// End-to-end blank-save proof via MCP stdio JSON-RPC (Issue #84):
// Starts from a completely blank save (game_new_blank: 0 B, Tier 0, 1x1, 0/10 regions),
// uses ONLY MCP tools/call requests (no direct WASM calls, no state setters) to farm real
// Bytes by stepping the Drone VM, unlock Drone tiers & farm upgrades, power up and solve
// all 10 Memory Tree regions (all multi-question quiz variants) inside step budget, buy
// all required Unlocks through DMA Boot Bus (unlock 9), and execute memtree_boot_cpu —
// proving cpu_booted === true, repaired_mask === 0x3FF, and bank never goes negative.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const t0Ms = Date.now();
const serverPath = fileURLToPath(new URL('../tools/burnout_mcp.mjs', import.meta.url));
const child = spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'pipe'] });

let stderrBuf = '';
child.stderr.on('data', (d) => { stderrBuf += d.toString(); });

const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
const pending = new Map();
let nextId = 1;
let totalToolCalls = 0;
let totalDroneTicks = 0;
let minBankSeen = Infinity;

child.on('exit', (code, sig) => {
  for (const [, { reject }] of pending) {
    reject(new Error(`MCP server exited unexpectedly (code=${code}, sig=${sig}): ${stderrBuf}`));
  }
  pending.clear();
});

rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.id != null && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});

function rpc(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}

function notify(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
}

function recordBank(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of ['bytes', 'bytes_total', 'bytes_remaining']) {
    if (typeof obj[k] === 'number') {
      assert.ok(obj[k] >= 0, `bank went negative (${k}=${obj[k]})`);
      if (obj[k] < minBankSeen) minBankSeen = obj[k];
    }
  }
}

async function tool(name, args = {}) {
  totalToolCalls++;
  const res = await rpc('tools/call', { name, arguments: args });
  assert.equal(res.isError, false, `tool ${name} returned isError`);
  const parsed = JSON.parse(res.content[0].text);
  recordBank(parsed);
  return parsed;
}

const REGION_PROGRAMS = [
  // R0: Single Bit (3 Qs)
  ['xori a0, a0, 1', 'xori a0, a0, 1', 'xori a0, a0, 1'],
  // R1: Nibble Strip (3 Qs with distinct masks)
  ['andi a0, a0, 5', 'andi a0, a0, 10', 'andi a0, a0, 3'],
  // R2: Byte Strip (3 Qs with distinct masks)
  ['ori a0, a0, 0xA5', 'ori a0, a0, 0x5A', 'ori a0, a0, 0xC3'],
  // R3: Aligned Word (3 Qs with distinct shift amounts)
  ['srli a0, a0, 2', 'srli a0, a0, 1', 'srli a0, a0, 3'],
  // R4: L-Shape Cache (4x32, 2 Qs)
  [[
    'li t0, 0',
    'lw t3, ROWS(gp)',
    'sw t0, ROW(gp)',
    'lw a0, BAD(gp)',
    'lw a1, GOOD(gp)',
    'and a0, a0, a1',
    'sw a0, BAD(gp)',
    'slli t2, t0, 0',
    'addi t0, t0, 1',
    'bne t0, t3, -7',
  ].join('\n')],
  // R5: Ring Buffer (8x32, 2 Qs)
  [[
    'li t0, 0',
    'lw t3, ROWS(gp)',
    'andi t1, t0, 7',
    'sw t1, ROW(gp)',
    'lw a0, BAD(gp)',
    'lw a1, GOOD(gp)',
    'and a0, a0, a1',
    'sw a0, BAD(gp)',
    'addi t0, t0, 1',
    'blt t0, t3, -7',
  ].join('\n')],
  // R6: Hole Page (16x32, 2 Qs)
  [[
    'li t0, 0',
    'lw t3, ROWS(gp)',
    'sw t0, ROW(gp)',
    'lw t1, HOLE(gp)',
    'andi t1, t1, 1',
    'bne t1, x0, 6',
    'lw a0, BAD(gp)',
    'lw a1, GOOD(gp)',
    'xor t2, a0, a1',
    'xor a0, a0, t2',
    'sw a0, BAD(gp)',
    'addi t0, t0, 1',
    'blt t0, t3, -10',
  ].join('\n')],
  // R7: Spare-Row Remap (32x32, 2 Qs)
  [[
    'li t0, 0',
    'lw t3, ROWS(gp)',
    'sw t0, ROW(gp)',
    'lw t1, REMAP(gp)',
    'andi t1, t1, 31',
    'sw t1, ROW(gp)',
    'jal ra, 4',
    'addi t0, t0, 1',
    'bne t0, t3, -6',
    'jal x0, 7',
    'lw a0, BAD(gp)',
    'lw a1, GOOD(gp)',
    'xor t2, a0, a1',
    'xor a0, a0, t2',
    'sw a0, BAD(gp)',
    'ret',
  ].join('\n')],
  // R8: L1 Framebuffer (16x16, 2 Qs)
  [[
    'li t0, 0',
    'lw t3, ROWS(gp)',
    'sw t0, ROW(gp)',
    'lw a0, BAD(gp)',
    'lw a1, GOOD(gp)',
    'xor t2, a0, a1',
    'xor a0, a0, t2',
    'sw a0, BAD(gp)',
    'addi t0, t0, 1',
    'bne t0, t3, -7',
  ].join('\n')],
  // R9: Main RAM Block (128x32, 2 Qs)
  [[
    'li t0, 0',
    'lw t3, ROWS(gp)',
    'slli t1, t0, 0',
    'sw t1, ROW(gp)',
    'lw a0, BAD(gp)',
    'lw a1, GOOD(gp)',
    'xor t2, a0, a1',
    'xor a0, a0, t2',
    'sw a0, BAD(gp)',
    'addi t0, t0, 1',
    'blt t0, t3, -8',
  ].join('\n')],
];

let droneProgKind = '';

async function installBestDroneProgram(state) {
  const tier = state.drone.tier;
  const [wStr, hStr] = state.drone.grid.split('x');
  const w = Number(wStr);
  const h = Number(hStr);
  const hasGyro = state.drone.upgrades.gyro.lvl > 0;
  let kind = 't0';
  let code = 'sw x0, REPAIR(gp)';
  if (tier >= 4 && h >= 4 && hasGyro) {
    kind = `sweep2d_gyro_${w}`;
    code = [
      'li t0, EAST',
      'li t1, SOUTH',
      'loop:',
      `li t2, ${w}`,
      'row:',
      'sw x0, REPAIR(gp)',
      'sw t0, MOVE(gp)',
      'lw t3, MOVED(gp)',
      'bne t3, x0, ok',
      'sw t1, MOVE(gp)',
      'ok:',
      'addi t2, t2, -1',
      'bne t2, x0, row',
      'sw t1, MOVE(gp)',
      'j loop',
    ].join('\n');
  } else if (tier >= 4 && h >= 4) {
    kind = `sweep2d_${w}`;
    code = [
      'li t0, EAST',
      'li t1, SOUTH',
      'loop:',
      `li t2, ${w}`,
      'row:',
      'sw x0, REPAIR(gp)',
      'sw t0, MOVE(gp)',
      'addi t2, t2, -1',
      'bne t2, x0, row',
      'sw t1, MOVE(gp)',
      'j loop',
    ].join('\n');
  } else if (tier >= 2 && w >= 2) {
    kind = 'loop1d';
    code = [
      'li t0, EAST',
      'loop:',
      'sw x0, REPAIR(gp)',
      'sw t0, MOVE(gp)',
      'j loop',
    ].join('\n');
  } else if (tier === 1 && w >= 2) {
    kind = 't1_2x1';
    code = [
      'li t0, EAST',
      'sw x0, REPAIR(gp)',
      'sw t0, MOVE(gp)',
      'sw x0, REPAIR(gp)',
    ].join('\n');
  }
  if (kind !== droneProgKind) {
    const res = await tool('drone_set_program', { code });
    assert.equal(res.ok, true, `failed setting drone program ${kind}: ${res.error}`);
    droneProgKind = kind;
  }
}

async function farmUntilBytes(targetBytes, canLoop = true) {
  let state = await tool('game_get_state');
  let bytesNow = state.bytes;
  if (bytesNow >= targetBytes) return bytesNow;

  // Cap total farming iterations per target so unreachable economy fails fast
  const maxStepTicks = 250000;
  let earnedHere = 0;
  let ticksHere = 0;

  while (bytesNow < targetBytes) {
    assert.ok(ticksHere < maxStepTicks,
      `economy stall: could not farm ${targetBytes} B within ${maxStepTicks} ticks (have ${bytesNow} B, grid ${state.drone.grid}, tier ${state.drone.tier})`);
    if (!canLoop) {
      await tool('drone_reset');
      const st = await tool('drone_step', { ticks: 24 });
      totalDroneTicks += st.ticks_executed;
      ticksHere += st.ticks_executed;
      earnedHere += st.bytes_earned;
      bytesNow = st.bytes_total;
    } else {
      const need = targetBytes - bytesNow;
      const rate = Math.max(1, state.drone.rate_bytes_per_tick || 1);
      const batch = Math.max(64, Math.min(5000, Math.ceil((need / rate) * 1.15)));
      const st = await tool('drone_step', { ticks: batch });
      totalDroneTicks += st.ticks_executed;
      ticksHere += st.ticks_executed;
      earnedHere += st.bytes_earned;
      bytesNow = st.bytes_total;
      if (st.status_name === 'HALT' || st.status_name === 'LOW_POWER') {
        await tool('drone_reset');
      }
      state = { ...state, drone: { ...state.drone, rate_bytes_per_tick: st.rate_bytes_per_tick } };
    }
  }
  assert.ok(earnedHere > 0 || bytesNow >= targetBytes);
  return bytesNow;
}

async function buyFarmUpgradesIfReady() {
  let st = await tool('game_get_state');
  const ft = st.drone.field_tier;
  if (ft >= 3) {
    // 4x4+ board: buy Gyro (glitch dodging), Linked (+3 B/t), Rich (+2 B/t + popcount), Fade upgrades, Core 1
    if (st.drone.upgrades.gyro.lvl === 0) {
      await farmUntilBytes(st.drone.upgrades.gyro.cost, true);
      const r = await tool('drone_buy_upgrade', { kind: 'gyro' });
      assert.equal(r.ok, true, `buy gyro failed: ${r.error}`);
      st = await tool('game_get_state');
      await installBestDroneProgram(st);
    }
    if (!st.drone.upgrades.ores_unlocked.includes('Coupled')) {
      await farmUntilBytes(300, true);
      const r = await tool('drone_buy_upgrade', { kind: 'ore_3' });
      assert.equal(r.ok, true, `buy ore_3 failed: ${r.error}`);
    }
    if (!st.drone.upgrades.ores_unlocked.includes('Dense')) {
      await farmUntilBytes(560, true);
      const r = await tool('drone_buy_upgrade', { kind: 'ore_5' });
      assert.equal(r.ok, true, `buy ore_5 failed: ${r.error}`);
    }
    const wantFade = ft >= 4 ? 5 : 2;
    st = await tool('game_get_state');
    while (st.drone.upgrades.fade.lvl < wantFade && st.drone.upgrades.fade.cost > 0) {
      await farmUntilBytes(st.drone.upgrades.fade.cost, true);
      const r = await tool('drone_buy_upgrade', { kind: 'fade' });
      assert.equal(r.ok, true, `buy fade failed: ${r.error}`);
      st = await tool('game_get_state');
    }
    if (ft >= 4 && !st.drone.upgrades.core1_unlocked) {
      await farmUntilBytes(1400, true);
      const r = await tool('drone_buy_upgrade', { kind: 'core1' });
      assert.equal(r.ok, true, `buy core1 failed: ${r.error}`);
    }
  }
}

try {
  // 1. MCP Handshake & Discovery
  const init = await rpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'burnout-mcp-test', version: '1.0.0' },
  });
  assert.equal(init.serverInfo.name, 'burnout-mcp');
  notify('notifications/initialized', {});

  const tl = await rpc('tools/list', {});
  assert.ok(tl.tools.length >= 20, `expected >=20 tools, got ${tl.tools.length}`);

  const rlRes = await rpc('resources/list', {});
  assert.equal(rlRes.resources.length, 2);
  const docRes = await rpc('resources/read', { uri: 'burnout://docs/commands' });
  assert.ok(docRes.contents[0].text.includes('Control Flow'));

  // 2. Start from a completely blank state (fixed deterministic seed in C core)
  const blank = await tool('game_new_blank');
  assert.equal(blank.bytes, 0);
  assert.equal(blank.cpu_booted, false);
  assert.equal(blank.drone.tier, 0);
  assert.equal(blank.drone.grid, '1x1');
  assert.equal(blank.memtree.repaired_count, 0);
  assert.equal(blank.memtree.repaired_mask, 0);
  assert.equal(blank.drone.program.length, 0);

  // 3. Verify strict player gating (cannot use locked ops, unlock Tier 1 before R0, power R1, or boot CPU early)
  const lockedOp = await tool('drone_set_program', { code: 'li t0, EAST' });
  assert.equal(lockedOp.ok, false);
  const lockedTier = await tool('drone_unlock_tier');
  assert.equal(lockedTier.ok, false);
  const lockedReg = await tool('memtree_power_region', { region_id: 1 });
  assert.equal(lockedReg.ok, false);
  const earlyBoot = await tool('memtree_boot_cpu');
  assert.equal(earlyBoot.ok, false);
  assert.equal(earlyBoot.cpu_booted, false);

  // 4. Test live bitcode OUT feedback on Region 0 with a no-op before solving it
  await tool('memtree_set_program', { code: 'nop' });
  const r0Fail = await tool('memtree_run_program');
  assert.equal(r0Fail.ok, false);
  assert.equal(r0Fail.outcome, 'INCOMPLETE');
  assert.equal(r0Fail.region_feedback.words[0].out_bin, '0');
  assert.equal(r0Fail.region_feedback.words[0].good_bin, '1');
  assert.equal(r0Fail.region_feedback.words[0].out_bits_off, 1);

  // 5. Solve Region 0 (Single Bit) 3-question quiz -> STEP_OK, STEP_OK, PAR (+75 B), grid expands to 2x1
  await tool('memtree_set_program', { code: REGION_PROGRAMS[0][0] });
  const r0q1 = await tool('memtree_run_program');
  assert.equal(r0q1.ok, true);
  assert.equal(r0q1.outcome, 'STEP_OK');
  assert.equal(r0q1.quiz_step, 1);
  assert.equal(r0q1.quiz_total, 3);
  const r0q2 = await tool('memtree_run_program');
  assert.equal(r0q2.outcome, 'STEP_OK');
  assert.equal(r0q2.quiz_step, 2);
  const r0Pass = await tool('memtree_run_program');
  assert.equal(r0Pass.ok, true);
  assert.equal(r0Pass.outcome, 'PAR');
  assert.equal(r0Pass.bytes_total, 75);
  assert.equal(r0Pass.grid, '2x1');

  // 6. Unlock Drone Tier 1 (li + sw MOVE) now that Region 0 is repaired
  const t1 = await tool('drone_unlock_tier');
  assert.equal(t1.ok, true);
  assert.equal(t1.unlocked_tier, 1);
  // Tier 2 is still blocked by C-core joined gate until Region 1 is repaired
  const t2Blocked = await tool('drone_unlock_tier');
  assert.equal(t2Blocked.ok, false);

  // 7. Build a Drone program using text + insert + move line up/down, buy Unlock 1, and farm real Bytes for R1!
  const setD = await tool('drone_set_program', {
    code: 'li t0, EAST\nsw t0, MOVE(gp)\nsw x0, REPAIR(gp)',
  });
  assert.equal(setD.ok, true);
  const mvD = await tool('drone_edit_line', { action: 'move', index: 2, delta: -1 });
  assert.equal(mvD.ok, true);
  assert.ok(mvD.program[1].asm.includes('REPAIR'));
  await tool('drone_edit_line', { action: 'insert', index: 3, asm: 'sw x0, REPAIR(gp)' });
  droneProgKind = 't1_2x1';

  const ul1 = await tool('memtree_buy_unlock', { unlock_id: 1 });
  assert.equal(ul1.ok, true);

  await farmUntilBytes(80, false);

  // 8. Power up & solve Region 1 (3-question quiz with mistake recovery check) -> 4x1
  const p1 = await tool('memtree_power_region', { region_id: 1 });
  assert.equal(p1.ok, true);
  await tool('memtree_set_program', { code: REGION_PROGRAMS[1][0] });
  const r1q1 = await tool('memtree_run_program');
  assert.equal(r1q1.outcome, 'STEP_OK');
  assert.equal(r1q1.quiz_step, 1);
  const r1q2Miss = await tool('memtree_run_program');
  assert.equal(r1q2Miss.outcome, 'INCOMPLETE');
  assert.equal(r1q2Miss.quiz_step, 1);
  assert.ok(r1q2Miss.quiz_mistakes >= 1);
  await tool('memtree_set_program', { code: REGION_PROGRAMS[1][1] });
  const r1q2 = await tool('memtree_run_program');
  assert.equal(r1q2.outcome, 'STEP_OK');
  await tool('memtree_set_program', { code: REGION_PROGRAMS[1][2] });
  const r1Pass = await tool('memtree_run_program');
  assert.equal(r1Pass.ok, true);
  assert.equal(r1Pass.outcome, 'PAR');
  assert.equal(r1Pass.grid, '4x1');

  // 9. Play full progression through Regions 2..9 via MCP only (real drone farming, tier unlocks, unlock tree, quizzes)
  for (let rid = 2; rid < 10; rid++) {
    let st = await tool('game_get_state');
    await installBestDroneProgram(st);

    // Advance Drone Code Tier up to region's req_drone_tier first (so Tier 4 unlocks 2D sweep before 4x4 upgrades)
    const regInfo = st.memtree.regions[rid];
    while (st.drone.tier < regInfo.req_drone_tier) {
      await farmUntilBytes(st.drone.next_tier_cost, st.drone.tier >= 2);
      const tu = await tool('drone_unlock_tier');
      assert.equal(tu.ok, true, `drone_unlock_tier failed at region ${rid}: ${tu.error}`);
      st = await tool('game_get_state');
      await installBestDroneProgram(st);
    }

    await buyFarmUpgradesIfReady();

    // Buy all required Unlock Tree nodes in dependency order for this region
    const insp = await tool('memtree_inspect', { region_id: rid });
    for (const reqU of insp.gates.required_unlocks) {
      if (!reqU.unlocked) {
        for (let u = 1; u <= reqU.id; u++) {
          st = await tool('game_get_state');
          const uNode = st.memtree.unlocks[u];
          if (uNode.level === 0) {
            await farmUntilBytes(uNode.cost, st.drone.tier >= 2);
            const bu = await tool('memtree_buy_unlock', { unlock_id: u });
            assert.equal(bu.ok, true, `buy unlock ${u} failed before R${rid}: ${bu.error}`);
          }
        }
      }
    }

    // Farm & pay exponential region stabilization power-up cost
    st = await tool('game_get_state');
    if (!st.memtree.regions[rid].powered) {
      await farmUntilBytes(regInfo.power_cost, st.drone.tier >= 2);
      const pw = await tool('memtree_power_region', { region_id: rid });
      assert.equal(pw.ok, true, `power region ${rid} failed: ${pw.error}`);
    }

    // Solve all multi-question quiz variants on Region rid inside step budget
    const sel = await tool('memtree_select_region', { region_id: rid });
    const qtot = sel.quiz_total;
    const progs = REGION_PROGRAMS[rid];
    let lastCode = '';
    for (let q = 0; q < qtot; q++) {
      const code = progs[Math.min(q, progs.length - 1)];
      if (code !== lastCode) {
        const sp = await tool('memtree_set_program', { code });
        assert.equal(sp.ok, true, `memtree_set_program R${rid} Q${q + 1} failed: ${sp.error}`);
        lastCode = code;
      }
      const run = await tool('memtree_run_program');
      if (q + 1 < qtot) {
        assert.equal(run.outcome, 'STEP_OK', `R${rid} Q${q + 1} expected STEP_OK, got ${run.outcome}`);
      } else {
        assert.ok(run.outcome === 'PAR' || run.outcome === 'OK',
          `R${rid} final Q failed: outcome=${run.outcome} ticks=${run.used_ticks}/${run.budget_ticks}`);
        assert.ok(run.used_ticks <= run.budget_ticks,
          `R${rid} exceeded budget: ${run.used_ticks} > ${run.budget_ticks}`);
      }
    }
  }

  // 10. Ensure DMA Boot Bus (unlock 9) is purchased (requires unlock 8 first), then boot the CPU!
  let preBoot = await tool('game_get_state');
  await installBestDroneProgram(preBoot);
  await buyFarmUpgradesIfReady();
  for (let u = 1; u <= 9; u++) {
    preBoot = await tool('game_get_state');
    const uNode = preBoot.memtree.unlocks[u];
    if (uNode.level === 0) {
      await farmUntilBytes(uNode.cost, true);
      const bu = await tool('memtree_buy_unlock', { unlock_id: u });
      assert.equal(bu.ok, true, `buy unlock ${u} (${uNode.name}) failed: ${bu.error}`);
    }
  }

  const boot = await tool('memtree_boot_cpu');
  assert.equal(boot.ok, true, `memtree_boot_cpu failed: ${JSON.stringify(boot)}`);
  assert.equal(boot.cpu_booted, true);
  assert.equal(boot.repaired_mask, 0x3FF);
  assert.equal(boot.repaired_regions, 10);
  assert.equal(boot.dma_unlock_level, 1);

  const finalState = await tool('game_get_state');
  assert.equal(finalState.cpu_booted, true);
  assert.equal(finalState.memtree.repaired_mask, 0x3FF);
  assert.equal(finalState.memtree.repaired_count, 10);
  assert.ok(minBankSeen >= 0, `bank went negative (min=${minBankSeen})`);

  // 11. Verify Course Ch 2 (Control Flow & Loops) tutorial puzzle play via MCP
  const ch2 = await tool('course_list', { chapter: 2 });
  assert.equal(ch2.count, 5);
  const p26 = await tool('course_inspect', { puzzle_index: 26 });
  assert.equal(p26.title, 'Max of two');
  const p26Run = await tool('course_run', {
    puzzle_index: 26,
    lines: ['mv x3, x1', 'bge x1, x2, done', 'mv x3, x2', 'done:'],
  });
  assert.equal(p26Run.ok, true, `Ch 2 Max of two failed: ${p26Run.message}`);
  assert.equal(p26Run.chapter_marked_complete, true);

  // 12. Verify docs_lookup & register_mastery statistics
  const docHit = await tool('docs_lookup', { query: 'blt' });
  assert.ok(docHit.matches.length > 0);
  const rm = await tool('register_mastery');
  assert.ok(rm.totalUses > 0, 'register mastery should record executed register uses');
  const t0Stat = rm.registers.find((r) => r.name === 't0');
  const a0Stat = rm.registers.find((r) => r.name === 'a0');
  assert.ok(t0Stat && t0Stat.uses > 0 && t0Stat.masteryPct > 0, 't0 should record uses & mastery');
  assert.ok(a0Stat && a0Stat.uses > 0 && a0Stat.masteryPct > 0, 'a0 should record bitwise uses');

  const elapsedMs = Date.now() - t0Ms;
  assert.ok(elapsedMs < 60000, `full playthrough exceeded 60s budget (${elapsedMs} ms)`);
  console.log(
    `mcp blank-to-cpu-boot ok: 10/10 regions (mask=0x${finalState.memtree.repaired_mask.toString(16).toUpperCase()}) + CPU boot | ` +
    `drone_ticks=${totalDroneTicks} tool_calls=${totalToolCalls} earned=${finalState.total_bytes_earned} B spare=${finalState.bytes} B (${elapsedMs} ms)`
  );
} finally {
  rl.close();
  child.stdin.end();
  child.kill();
  if (stderrBuf) console.error('MCP stderr:', stderrBuf);
}
