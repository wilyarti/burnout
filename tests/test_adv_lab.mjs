// Node unit test for BURNOUT Advanced Pointer & Assembler Lab (web/refresh_adv_lab.js).
// Verifies every exercise's built-in solution passes AND meets <= parSize,
// plus checks P3 unsigned bltu, P8 sign-boundary, A10 mret, and step-trace recording.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modSrc = fs.readFileSync(path.join(__dirname, '../web/refresh_adv_lab.js'), 'utf8');
const mod = await import(`data:text/javascript;base64,${Buffer.from(modSrc).toString('base64')}`);
const { ADV_EXERCISES, runRv32, runArm64, AdvMemBus } = mod;

let passed = 0;

for (const ex of ADV_EXERCISES) {
  const out = ex.verify(ex.solution);
  assert.equal(out.ok, true, `${ex.id} (${ex.title}) solution FAILED: ${out.msg}`);
  assert.ok(out.res, `${ex.id}: missing res object`);
  assert.ok(
    out.res.insnCount <= ex.parSize,
    `${ex.id} (${ex.title}): insnCount ${out.res.insnCount} exceeds parSize ${ex.parSize}`
  );
  passed++;
  console.log(`  PASS ${ex.id.padEnd(3)} [${ex.arch.padEnd(5)}] insns=${String(out.res.insnCount).padStart(2)}/${String(ex.parSize).padStart(2)} steps=${out.res.steps}`);
}

// Specific regression checks
const p3 = ADV_EXERCISES.find((e) => e.id === 'P3');
assert.ok(p3.ops.includes('bltu'), 'P3 ops must include bltu');
assert.ok(!p3.ops.includes('blt'), 'P3 ops must not include signed blt');
assert.ok(p3.solution.includes('bltu'), 'P3 solution must use unsigned bltu');

// Verify P8 rejects signed blt/bge across 0x7FFFFFF0..0x80000010
const p8 = ADV_EXERCISES.find((e) => e.id === 'P8');
const badSignedP8 = 'blt a0, a1, oob\nbge a0, a2, oob\nli a0, 1\nj done\noob:\nli a0, 0\ndone:';
const badP8Res = p8.verify(badSignedP8);
assert.equal(badP8Res.ok, false, 'P8 must reject signed blt/bge across 0x7FFFFFFF->0x80000000');

// Verify A10 rejects ret instead of mret
const a10 = ADV_EXERCISES.find((e) => e.id === 'A10');
const badA10 = a10.solution.replace('mret', 'ret');
const badA10Res = a10.verify(badA10);
assert.equal(badA10Res.ok, false, 'A10 must require mret');

// Verify step-trace & memory watch recording in runRv32 and runArm64
const mem = new AdvMemBus();
mem.storeU32(0x80000000, 0x11223344);
const trRv = runRv32('lw t0, 0(a0)\nxori t0, t0, 0xFF\nsw t0, 0(a0)', {
  regsInit: { a0: 0x80000000 },
  mem,
  recordTrace: true,
  watchAddrs: [0x80000000],
});
assert.equal(trRv.trace.length, 3, 'RV32 trace should capture 3 steps');
assert.equal(trRv.initMem[0x80000000], 0x11223344);
assert.equal(trRv.trace[2].memSnap[0x80000000], 0x112233BB);

const trArm = runArm64('mov x0, #5\nadd x0, x0, #7', { recordTrace: true });
assert.equal(trArm.trace.length, 2, 'ARM64 trace should capture 2 steps');
assert.equal(trArm.trace[1].regs[0], 12);

console.log(`PASS: test_adv_lab (${passed}/${ADV_EXERCISES.length} exercises + 4 regression checks)`);
