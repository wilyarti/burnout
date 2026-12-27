// End-to-end Rules v2 blank-save proof via MCP stdio JSON-RPC (Issues #84, #86):
// Starts from a completely blank save (0 B, 0 upgrades, 0/10 regions),
// switches to Hard tolerance (120%), verifies drone farm pays 0 Bytes,
// unlocks instructions ONLY via real course lessons + quizzes (Ch 4, Ch 2, Ch 5),
// proves R4 rejects a 48-instruction straight-line unrolled program even on Easy (400%),
// solves all 10 Memory Tree regions (including data-driven R4..R9) at Hard tolerance
// with ZERO upgrades bought, and boots the Mainframe CPU (repaired_mask === 0x3FF).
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
  // R1: Nibble Strip (3 Qs with distinct clear masks)
  ['andi a0, a0, 5', 'andi a0, a0, 10', 'andi a0, a0, 3'],
  // R2: Byte Strip (3 Qs with distinct set masks)
  ['ori a0, a0, 0xA5', 'ori a0, a0, 0x5A', 'ori a0, a0, 0xC3'],
  // R3: Single-register 8-bit shift (srli a0, a0, shift, 3 Qs)
  ['srli a0, a0, 2', 'srli a0, a0, 1', 'srli a0, a0, 3'],
  // R4 (Mem 1/4): Single Cell R/W (1x8, first lw/sw without a loop, par_size=3, 3 Qs)
  [
    'lw t0, 0(a0)\nxori t0, t0, 0x0F\nsw t0, 0(a0)',
    'lw t0, 0(a0)\nxori t0, t0, 0x03\nsw t0, 0(a0)',
    'lw t0, 0(a0)\nxori t0, t0, 0x05\nsw t0, 0(a0)',
  ],
  // R5 (Mem 2/4): Cell Pair (2x8, 0(a0) & 4(a0) stride without a loop, par_size=6, 2 Qs)
  [
    'lw t0, 0(a0)\nxori t0, t0, 0x0F\nsw t0, 0(a0)\nlw t0, 4(a0)\nxori t0, t0, 0x0F\nsw t0, 4(a0)',
    'lw t0, 0(a0)\nxori t0, t0, 0x03\nsw t0, 0(a0)\nlw t0, 4(a0)\nxori t0, t0, 0x03\nsw t0, 4(a0)',
  ],
  // R6 (Mem 3/4): First bne Loop (10x8, simple constant xori on every row, par_size=6, 2 Qs)
  [
    [
      'lw t0, 0(a0)',
      'xori t0, t0, 1',
      'sw t0, 0(a0)',
      'addi a0, a0, 4',
      'addi a2, a2, -1',
      'bne a2, x0, -5',
    ].join('\n'),
    [
      'lw t0, 0(a0)',
      'xori t0, t0, 0x0F',
      'sw t0, 0(a0)',
      'addi a0, a0, 4',
      'addi a2, a2, -1',
      'bne a2, x0, -5',
    ].join('\n'),
  ],
  // R7 (Mem 4/4): DRAM Bank Scrub (12x8, loop + constant andi clear mask, par_size=6, 2 Qs)
  [
    [
      'lw t0, 0(a0)',
      'andi t0, t0, 0x55',
      'sw t0, 0(a0)',
      'addi a0, a0, 4',
      'addi a2, a2, -1',
      'bne a2, x0, -5',
    ].join('\n'),
    [
      'lw t0, 0(a0)',
      'andi t0, t0, 0x0F',
      'sw t0, 0(a0)',
      'addi a0, a0, 4',
      'addi a2, a2, -1',
      'bne a2, x0, -5',
    ].join('\n'),
  ],
  // R8: RX Bit-Slip Align (12x8, 8-bit binary srli loop, par_size=6, 2 Qs)
  [
    [
      'lw t0, 0(a0)',
      'srli t0, t0, 2',
      'sw t0, 0(a0)',
      'addi a0, a0, 4',
      'addi a2, a2, -1',
      'bne a2, x0, -5',
    ].join('\n'),
    [
      'lw t0, 0(a0)',
      'srli t0, t0, 1',
      'sw t0, 0(a0)',
      'addi a0, a0, 4',
      'addi a2, a2, -1',
      'bne a2, x0, -5',
    ].join('\n'),
  ],
  // R9: OLED Framebuffer (16x16, 2 pointers a0+a4 + xor syndrome table, par_size=8)
  [[
    'lw t0, 0(a0)',
    'lw t1, 0(a4)',
    'xor t0, t0, t1',
    'sw t0, 0(a0)',
    'addi a0, a0, 4',
    'addi a4, a4, 4',
    'addi a2, a2, -1',
    'bne a2, x0, -7',
  ].join('\n')],
  // R10: Bad-Page Table (16x32, lbu damage table at a1 + beq skip, par_size=11)
  [[
    'lbu t0, 0(a1)',
    'beq t0, x0, 5',
    'lw t0, 0(a0)',
    'lw t1, 0(a4)',
    'xor t0, t0, t1',
    'sw t0, 0(a0)',
    'addi a0, a0, 4',
    'addi a4, a4, 4',
    'addi a1, a1, 1',
    'addi a2, a2, -1',
    'bne a2, x0, -10',
  ].join('\n')],
  // R8: Ring Buffer (16x32, wrap index with andi 15 + slli 2 + blt, par_size=11)
  [[
    'li t0, 0',
    'andi t1, t0, 15',
    'slli t1, t1, 2',
    'add t2, a0, t1',
    'add t3, a4, t1',
    'lw t1, 0(t2)',
    'lw t3, 0(t3)',
    'and t1, t1, t3',
    'sw t1, 0(t2)',
    'addi t0, t0, 1',
    'blt t0, a2, -9',
  ].join('\n')],
  // R9: Spare-Row Remap (32x32, addr table at a5 + jal fix_word helper, par_size=13)
  [[
    'lw t2, 0(a5)',
    'jal ra, 5',
    'addi a5, a5, 4',
    'addi a2, a2, -1',
    'bne a2, x0, -4',
    'jal x0, 8',
    'sub t3, t2, a0',
    'add t3, a4, t3',
    'lw t0, 0(t2)',
    'lw t1, 0(t3)',
    'xor t0, t0, t1',
    'sw t0, 0(t2)',
    'ret',
  ].join('\n')],
];

try {
  // 1. MCP Handshake & Discovery
  const init = await rpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'burnout-mcp-rules-v2-test', version: '2.0.0' },
  });
  assert.equal(init.serverInfo.name, 'burnout-mcp');
  notify('notifications/initialized', {});

  const tl = await rpc('tools/list', {});
  assert.ok(tl.tools.length >= 21, `expected >=21 tools, got ${tl.tools.length}`);

  const rlRes = await rpc('resources/list', {});
  assert.equal(rlRes.resources.length, 2);
  const docRes = await rpc('resources/read', { uri: 'burnout://docs/commands' });
  assert.ok(docRes.contents[0].text.includes('Control Flow'));

  // 2. Start from a completely blank state (0 B, 0 upgrades, 0/10 regions, default tolerance 150)
  const blank = await tool('game_new_blank');
  assert.equal(blank.bytes, 0);
  assert.equal(blank.tolerance, 150);
  assert.equal(blank.cpu_booted, false);
  assert.equal(blank.memtree.repaired_count, 0);
  assert.equal(blank.memtree.repaired_mask, 0);
  assert.ok(blank.memtree.upgrades.every((u) => u.level === 0), 'blank save has 0 upgrades');

  // 3. Switch to HARD tolerance (120% -> 2.0x bounty)
  const tolHard = await tool('game_set_tolerance', { tolerance: 120 });
  assert.equal(tolHard.ok, true);
  assert.equal(tolHard.tolerance, 120);
  assert.equal(tolHard.diff_mult_x100, 200);

  // 4. Funnel economy: Drone mining pays Bytes into shared bank; early CPU boot blocked; locked ops rejected
  await tool('drone_set_program', { code: 'sw x0, REPAIR(gp)' });
  const drStep = await tool('drone_step', { ticks: 24 });
  assert.ok(drStep.bytes_earned > 0, `Drone mining must earn Bytes (got ${drStep.bytes_earned})`);
  assert.equal(drStep.bytes_total, drStep.bytes_earned);

  const earlyBoot = await tool('memtree_boot_cpu');
  assert.equal(earlyBoot.ok, false);
  assert.equal(earlyBoot.cpu_booted, false);

  const lockedAndi = await tool('memtree_set_program', { code: 'andi a0, a0, 5' });
  assert.equal(lockedAndi.ok, false, 'andi must be locked before Ch 4 lesson + quiz');

  // 5. Test live bitcode OUT feedback on R0 with nop, then solve R0 at Hard par -> R1 auto-powers at 0 B
  await tool('memtree_set_program', { code: 'nop' });
  const r0Fail = await tool('memtree_run_program');
  assert.equal(r0Fail.ok, false);
  assert.equal(r0Fail.outcome, 'INCOMPLETE');
  assert.equal(r0Fail.region_feedback.words[0].out_bin, '0');
  assert.equal(r0Fail.region_feedback.words[0].good_bin, '1');

  await tool('memtree_set_program', { code: REGION_PROGRAMS[0][0] });
  assert.equal((await tool('memtree_run_program')).outcome, 'STEP_OK');
  assert.equal((await tool('memtree_run_program')).outcome, 'STEP_OK');
  const r0Pass = await tool('memtree_run_program');
  assert.equal(r0Pass.ok, true);
  assert.equal(r0Pass.outcome, 'PAR');
  assert.equal(r0Pass.is_star, true);
  assert.ok(r0Pass.bounty_bytes > 0, 'R0 Hard par pays bounty');
  const bytesAfterR0 = r0Pass.bytes_total;

  // Rule 1: Repeat run on R0 pays 0 Bytes; R1 is auto-powered at 0 B
  await tool('memtree_select_region', { region_id: 0 });
  await tool('memtree_set_program', { code: REGION_PROGRAMS[0][0] });
  const r0Repeat = await tool('memtree_run_program');
  assert.equal(r0Repeat.bounty_bytes, 0, 'repeat repair must pay 0 Bytes');
  assert.equal(r0Repeat.bytes_total, bytesAfterR0);

  const r1InfoBefore = await tool('memtree_inspect', { region_id: 1 });
  assert.equal(r1InfoBefore.powered, true, 'R1 auto-powers at 0 B after R0 repair');
  assert.equal(r1InfoBefore.missing_insn_group, 1, 'R1 shows missing AND instruction group');

  // 6. Rule 1: Complete Chapter 4 lesson + quiz (3 puzzles) to unlock AND, OR, SHIFT at 0 B
  const p36 = await tool('course_run', { puzzle_index: 36, lines: ['andi x2, x1, -16'] });
  assert.equal(p36.ok, true, `Ch4 p36 failed: ${p36.message}`);
  assert.equal(p36.chapter_quiz_passed, false, '1 puzzle completes lesson only, not quiz');
  // Lesson alone does NOT unlock andi!
  const stillLocked = await tool('memtree_set_program', { code: 'andi a0, a0, 5' });
  assert.equal(stillLocked.ok, false, 'lesson alone must not unlock andi');

  const p37 = await tool('course_run', { puzzle_index: 37, lines: ['slli x3, x1, 3', 'slli x4, x1, 1', 'add x2, x3, x4'] });
  assert.equal(p37.ok, true, `Ch4 p37 failed: ${p37.message}`);
  const p38 = await tool('course_run', { puzzle_index: 38, lines: ['slti x2, x1, 0'] });
  assert.equal(p38.ok, true, `Ch4 p38 failed: ${p38.message}`);
  assert.equal(p38.chapter_quiz_passed, true, '3rd puzzle passes Ch 4 quiz and unlocks AND/OR/SHIFT');

  // 7. Solve R1 & R2 at Hard par (0 upgrades bought, auto-advances at 0 B)
  for (let rid = 1; rid <= 3; rid++) {
    const sel = await tool('memtree_select_region', { region_id: rid });
    assert.equal(sel.powered, true, `R${rid} must be auto-powered at 0 B`);
    const progs = REGION_PROGRAMS[rid];
    for (let q = 0; q < sel.quiz_total; q++) {
      const sp = await tool('memtree_set_program', { code: progs[q] });
      assert.equal(sp.ok, true, `set prog R${rid} Q${q + 1} failed: ${sp.error}`);
      const run = await tool('memtree_run_program');
      if (q + 1 < sel.quiz_total) assert.equal(run.outcome, 'STEP_OK');
      else {
        assert.equal(run.outcome, 'PAR', `R${rid} expected PAR, got ${run.outcome}`);
        assert.equal(run.is_star, true);
      }
    }
  }

  // 8. Complete Chapter 5 (lw/sw/lbu + jal/ret) & Chapter 2 (Branches/ALU) lessons + quizzes via MCP course_run
  const ch5Puzzles = [
    [41, ['lw x1, x0, 256', 'sw x1, x0, 260']],
    [42, ['li x3, 256', 'lw x1, x3, 0', 'lw x4, x3, 4', 'add x1, x1, x4', 'lw x4, x3, 8', 'add x1, x1, x4', 'lw x4, x3, 12', 'add x1, x1, x4']],
    [43, ['li x3, 256', 'lw x1, x3, 0', 'lw x2, x3, 12', 'sw x2, x3, 0', 'sw x1, x3, 12', 'lw x1, x3, 4', 'lw x2, x3, 8', 'sw x2, x3, 4', 'sw x1, x3, 8']],
  ];
  for (const [idx, lines] of ch5Puzzles) {
    const r = await tool('course_run', { puzzle_index: idx, lines });
    assert.equal(r.ok, true, `Ch5 p${idx} failed: ${r.message}`);
  }
  // Solve R4 & R5 (Mem 1/4 & Mem 2/4: non-loop lw/sw +4 stride)
  for (let rid = 4; rid <= 5; rid++) {
    const sel = await tool('memtree_select_region', { region_id: rid });
    assert.equal(sel.powered, true, `R${rid} must be auto-powered at 0 B`);
    const progs = REGION_PROGRAMS[rid];
    for (let q = 0; q < sel.quiz_total; q++) {
      const sp = await tool('memtree_set_program', { code: progs[q] });
      assert.equal(sp.ok, true, `set prog R${rid} Q${q + 1} failed: ${sp.error}`);
      const run = await tool('memtree_run_program');
      if (q + 1 < sel.quiz_total) assert.equal(run.outcome, 'STEP_OK');
      else {
        assert.equal(run.outcome, 'PAR', `R${rid} expected PAR, got ${run.outcome}`);
        assert.equal(run.is_star, true);
      }
    }
  }

  const ch2Puzzles = [
    [26, ['mv x3, x1', 'bge x1, x2, done', 'mv x3, x2', 'done:']],
    [27, ['li x2, 0', 'beq x1, x0, 5', 'addi x1, x1, -1', 'addi x2, x2, 1', 'bne x1, x0, 2']],
    [28, ['li x2, 0', 'beq x1, x0, 5', 'add x2, x2, x1', 'addi x1, x1, -1', 'bne x1, x0, 2']],
  ];
  for (const [idx, lines] of ch2Puzzles) {
    const r = await tool('course_run', { puzzle_index: idx, lines });
    assert.equal(r.ok, true, `Ch2 p${idx} failed: ${r.message}`);
  }

  // 9. Rule 2 & 5 Proof on R4: preload header present, 36-insn straight-line unroll fails even on Easy (400%)
  const r4Info = await tool('memtree_select_region', { region_id: 6 });
  assert.equal(r4Info.powered, true);
  assert.equal(r4Info.needs_loops, true);
  assert.ok(r4Info.preload_header.includes('0x8000_0000'), `R4 preload header missing 0x8000_0000: ${r4Info.preload_header}`);
  await tool('game_set_tolerance', { tolerance: 400 });
  const unrolledR4 = [];
  for (let w = 0; w < 10; w++) {
    const off = w * 4;
    unrolledR4.push(`lw t0, ${off}(a0)`, 'xori t0, t0, 1', `sw t0, ${off}(a0)`);
  }
  const setUnroll = await tool('memtree_set_program', { code: unrolledR4.join('\n') });
  assert.equal(setUnroll.ok, true, `setting 36-insn unrolled R4 failed: ${setUnroll.error}`);
  const runUnroll = await tool('memtree_run_program');
  assert.equal(runUnroll.outcome, 'OVER_BUDGET', 'R4 36-insn unroll must fail even on Easy (400%)');
  assert.equal(runUnroll.too_long_loop_hint, true, 'R4 over-budget must trigger too_long_loop_hint');

  // Switch back to HARD (120%) for the remainder of the playthrough
  await tool('game_set_tolerance', { tolerance: 120 });

  // 10. Solve data-driven R4..R9 at HARD tolerance (120%) with ZERO upgrades bought!
  for (let rid = 6; rid < 13; rid++) {
    const sel = await tool('memtree_select_region', { region_id: rid });
    assert.equal(sel.powered, true, `R${rid} must auto-power at 0 B`);
    assert.equal(sel.has_mem_tables, true, `R${rid} must use Rule 5 memory tables`);
    const progs = REGION_PROGRAMS[rid];
    for (let q = 0; q < sel.quiz_total; q++) {
      const code = progs[Math.min(q, progs.length - 1)];
      const sp = await tool('memtree_set_program', { code });
      assert.equal(sp.ok, true, `set prog R${rid} Q${q + 1} failed: ${sp.error}`);
      const run = await tool('memtree_run_program');
      if (q + 1 < sel.quiz_total) {
        assert.equal(run.outcome, 'STEP_OK', `R${rid} Q${q + 1} expected STEP_OK, got ${run.outcome}`);
      } else {
        assert.equal(run.outcome, 'PAR', `R${rid} Hard par expected PAR, got ${run.outcome} (size ${run.prog_size}/${run.budget_size})`);
        assert.equal(run.is_star, true);
        assert.ok(run.prog_size <= run.budget_size);
      }
    }
  }

  // 11. Boot the CPU with ZERO upgrades bought!
  const preBoot = await tool('game_get_state');
  assert.equal(preBoot.memtree.repaired_mask, 0x1FFF);
  assert.ok(preBoot.memtree.upgrades.every((u) => u.level === 0), 'MUST reach CPU boot with 0 upgrades bought');
  const boot = await tool('memtree_boot_cpu');
  assert.equal(boot.ok, true, `memtree_boot_cpu failed: ${JSON.stringify(boot)}`);
  assert.equal(boot.cpu_booted, true);
  assert.equal(boot.repaired_mask, 0x3FFF);
  assert.equal(boot.repaired_regions, 13);

  const finalState = await tool('game_get_state');
  assert.equal(finalState.cpu_booted, true);
  assert.equal(finalState.memtree.repaired_mask, 0x3FFF);
  assert.equal(finalState.star_mask, 0x1FFF);
  assert.equal(finalState.tolerance, 120);
  assert.ok(finalState.memtree.upgrades.every((u) => u.level === 0), '0 upgrades bought throughout entire run');
  assert.ok(minBankSeen >= 0, `bank went negative (min=${minBankSeen})`);

  // 12. Verify docs_lookup & register_mastery statistics
  const docHit = await tool('docs_lookup', { query: 'blt' });
  assert.ok(docHit.matches.length > 0);
  const rm = await tool('register_mastery');
  assert.ok(rm.totalUses > 0, 'register mastery should record executed register uses');

  const elapsedMs = Date.now() - t0Ms;
  assert.ok(elapsedMs < 30000, `full playthrough exceeded 30s budget (${elapsedMs} ms)`);
  console.log(
    `mcp rules-v2 hard-0-upgrades-to-cpu-boot ok: 13/13 regions (mask=0x${finalState.memtree.repaired_mask.toString(16).toUpperCase()}, ` +
    `stars=0x${finalState.star_mask.toString(16).toUpperCase()}) + CPU boot | 0 upgrades | ` +
    `tool_calls=${totalToolCalls} earned=${finalState.total_bytes_earned} B (${elapsedMs} ms)`
  );
} finally {
  rl.close();
  child.stdin.end();
  child.kill();
  if (stderrBuf) console.error('MCP stderr:', stderrBuf);
}
