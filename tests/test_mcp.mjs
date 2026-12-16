// End-to-end MCP stdio client test: plays BURNOUT from a completely blank state via tools/burnout_mcp.mjs.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const serverPath = fileURLToPath(new URL('../tools/burnout_mcp.mjs', import.meta.url));
const child = spawn(process.execPath, [serverPath], { stdio: ['pipe', 'pipe', 'pipe'] });

let stderrBuf = '';
child.stderr.on('data', (d) => { stderrBuf += d.toString(); });

const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
const pending = new Map();
let nextId = 1;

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

async function tool(name, args = {}) {
  const res = await rpc('tools/call', { name, arguments: args });
  assert.equal(res.isError, false, `tool ${name} returned isError`);
  return JSON.parse(res.content[0].text);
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

  // 2. Start from a completely blank state
  const blank = await tool('game_new_blank');
  assert.equal(blank.bytes, 0);
  assert.equal(blank.drone.tier, 0);
  assert.equal(blank.drone.grid, '1x1');
  assert.equal(blank.memtree.repaired_count, 0);
  assert.equal(blank.drone.program.length, 0);

  // 3. Verify strict player gating (cannot use locked ops or power locked regions)
  const lockedOp = await tool('drone_set_program', { code: 'li t0, EAST' });
  assert.equal(lockedOp.ok, false);
  const lockedReg = await tool('memtree_power_region', { region_id: 1 });
  assert.equal(lockedReg.ok, false);

  // 4. Test live bitcode OUT feedback on Region 0 with a no-op before solving it
  await tool('memtree_set_program', { code: 'nop' });
  const r0Fail = await tool('memtree_run_program');
  assert.equal(r0Fail.ok, false);
  assert.equal(r0Fail.outcome, 'INCOMPLETE');
  assert.equal(r0Fail.region_feedback.words[0].out_bin, '0');
  assert.equal(r0Fail.region_feedback.words[0].good_bin, '1');
  assert.equal(r0Fail.region_feedback.words[0].out_bits_off, 1);

  // 5. Solve Region 0 (Single Bit) 3-question quiz -> STEP_OK, STEP_OK, PAR (+75 B), grid expands to 2x1
  await tool('memtree_set_program', { code: 'xori a0, a0, 1' });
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

  // 7. Build a Drone program using text + insert + move line up/down, and farm Bytes!
  const setD = await tool('drone_set_program', {
    code: 'li t0, EAST\nsw t0, MOVE(gp)\nsw x0, REPAIR(gp)',
  });
  assert.equal(setD.ok, true);
  // Swap lines 1 and 2 so REPAIR runs before MOVE
  const mvD = await tool('drone_edit_line', { action: 'move', index: 2, delta: -1 });
  assert.equal(mvD.ok, true);
  assert.ok(mvD.program[1].asm.includes('REPAIR'));
  // Insert a second REPAIR at line 3 and repeat steps to farm enough Bytes
  await tool('drone_edit_line', { action: 'insert', index: 3, asm: 'sw x0, REPAIR(gp)' });

  // Buy Unlock #1 (andi / and, 50 B)
  const ul1 = await tool('memtree_buy_unlock', { unlock_id: 1 });
  assert.equal(ul1.ok, true);

  // Farm Bytes on the live Drone field until we can afford Region 1 stabilization (80 B)
  let bytesNow = ul1.bytes_remaining;
  let farmRounds = 0;
  while (bytesNow < 100 && farmRounds++ < 40) {
    await tool('drone_reset');
    const st = await tool('drone_step', { ticks: 20 });
    bytesNow = st.bytes_total;
  }
  assert.ok(bytesNow >= 80, `expected >=80 B after farming, got ${bytesNow}`);

  // 8. Power up & solve Memory Tree Region 1 (Nibble Strip 1x4) 3-question quiz with distinct masks (5, 10, 3) -> 4x1
  const p1 = await tool('memtree_power_region', { region_id: 1 });
  assert.equal(p1.ok, true);
  await tool('memtree_set_program', { code: 'andi a0, a0, 5' });
  const r1q1 = await tool('memtree_run_program');
  assert.equal(r1q1.outcome, 'STEP_OK');
  assert.equal(r1q1.quiz_step, 1);
  // Re-running old constant 5 on Q2 fails with INCOMPLETE (mistake allowed, quiz_step preserved!)
  const r1q2Miss = await tool('memtree_run_program');
  assert.equal(r1q2Miss.outcome, 'INCOMPLETE');
  assert.equal(r1q2Miss.quiz_step, 1);
  assert.ok(r1q2Miss.quiz_mistakes >= 1);
  // Solve Q2 (mask 10 = 1010) and Q3 (mask 3 = 0011)
  await tool('memtree_set_program', { code: 'andi a0, a0, 10' });
  const r1q2 = await tool('memtree_run_program');
  assert.equal(r1q2.outcome, 'STEP_OK');
  await tool('memtree_set_program', { code: 'andi a0, a0, 3' });
  const r1Pass = await tool('memtree_run_program');
  assert.equal(r1Pass.ok, true);
  assert.equal(r1Pass.outcome, 'PAR');
  assert.equal(r1Pass.grid, '4x1');

  // 9. Unlock Drone Tier 2 (j loops) and write a real label-based infinite loop!
  const t2 = await tool('drone_unlock_tier');
  assert.equal(t2.ok, true);
  assert.equal(t2.unlocked_tier, 2);
  const loopProg = await tool('drone_set_program', {
    code: 'li t0, EAST\nloop:\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)\nj loop',
  });
  assert.equal(loopProg.ok, true);
  const loopRun = await tool('drone_step', { ticks: 64 });
  assert.ok(loopRun.bytes_earned > 0, `loop should earn Bytes, got ${loopRun.bytes_earned}`);
  assert.ok(loopRun.rate_bytes_per_tick > 0, `loop should sustain positive rate`);

  // 10. Verify Course Ch 2 (Control Flow & Loops) tutorial puzzle play via MCP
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

  // 11. Verify docs_lookup & register_mastery statistics
  const docHit = await tool('docs_lookup', { query: 'blt' });
  assert.ok(docHit.matches.length > 0);
  const rm = await tool('register_mastery');
  assert.ok(rm.totalUses > 0, 'register mastery should record executed register uses');
  const t0Stat = rm.registers.find((r) => r.name === 't0');
  const a0Stat = rm.registers.find((r) => r.name === 'a0');
  assert.ok(t0Stat && t0Stat.uses > 0 && t0Stat.masteryPct > 0 && t0Stat.masteryPct < 100,
    `t0 should have partial mastery after li+sw only (got ${t0Stat?.masteryPct}%)`);
  assert.ok(a0Stat && a0Stat.uses > 0 && a0Stat.masteryPct > 0, 'a0 should record bitwise uses');

  console.log('mcp blank-state playthrough ok');
} finally {
  rl.close();
  child.stdin.end();
  child.kill();
  if (stderrBuf) console.error('MCP stderr:', stderrBuf);
}
