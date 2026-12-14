// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// WASM smoke test: load web/core.wasm with no imports and solve every puzzle through the exports.
import { readFileSync } from 'node:fs';
const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../web/core.wasm', import.meta.url)), {});
const ex = instance.exports;
const dec = new TextDecoder();
const s = (n) => dec.decode(new Uint8Array(ex.memory.buffer, ex.text_ptr(), n));
ex.init();
const ops = {}; for (let i = 0; i < ex.pal_count(); i++) ops[s(ex.pal_name(i))] = i;
const sols = [
  [['li', 1, 5]], [['add', 3, 1, 2]], [['li', 3, 5], ['sub', 2, 3, 1]],
  [['add', 2, 1, 1], ['add', 2, 2, 2]], [['add', 1, 1, 2], ['sub', 2, 1, 2], ['sub', 1, 1, 2]],
  // chapter 0: boot camp, 7 lessons x 3 rounds (watch, copy, do)
  [['li', 1, 7]], [['li', 2, 4]], [['li', 3, 9]],
  [['mv', 2, 1]], [['mv', 3, 2]], [['mv', 3, 1]],
  [['addi', 1, 1, 1]], [['addi', 2, 2, 1]], [['addi', 3, 3, 2]],
  [['add', 3, 1, 2]], [['add', 1, 2, 3]], [['add', 2, 1, 3]],
  [['add', 1, 1, 1]], [['add', 2, 2, 2]], [['add', 3, 3, 3]],
  [['li', 2, 5], ['add', 3, 1, 2]], [['li', 2, 4], ['add', 3, 1, 2]], [['li', 1, 6], ['add', 3, 2, 1]],
  [['li', 1, 5]], [['li', 2, 6]], [['mv', 2, 1]],
];
let fail = 0;
for (let p = 0; p < ex.puzzle_count(); p++) {
  ex.puzzle_select(p); ex.prog_clear();
  sols[p].forEach(([m, ...a], i) => { ex.prog_insert(i, ops[m]); a.forEach((v, k) => ex.prog_set_arg(i, k, v)); });
  const r = ex.check(); const msg = s(ex.check_msg());
  console.log(`puzzle ${p + 1} ${s(ex.puzzle_title(p))}: result=${r} ${msg}`);
  if (!(r & 7) || (r & 7) !== 7) fail++;
}
if (ex.puzzle_count() !== sols.length) { console.log('solutions cover', sols.length, 'of', ex.puzzle_count()); fail++; }
// the tap guide, driven through the exports, reaches the same solutions
for (let p = 0; p < ex.puzzle_count(); p++) {
  ex.puzzle_select(p);
  if (!ex.puzzle_nsol()) continue;
  ex.prog_clear();
  for (let n = 0; n < 30; n++) {
    const g = ex.guide_next(), a = ex.guide_a(), b = ex.guide_b(), c = ex.guide_c();
    if (g === 1) ex.prog_insert(a, b); else if (g === 2) ex.prog_set_op(a, b); else if (g === 3) ex.prog_set_arg(a, b, c); else if (g === 4) ex.prog_delete(a); else break;
  }
  if (ex.guide_next() !== 5 || (ex.check() & 7) !== 7) { console.log('guide failed on puzzle', p + 1); fail++; }
}
// regression: Times four (puzzle 4) loads x1 per input set, and no single add/mv passes it
{
  ex.puzzle_select(3);
  const xs = [3, -5, 0, 250]; let bad = 0;
  xs.forEach((x, s) => { ex.dbg_reset(s); if ((ex.reg_value(1) | 0) !== x || (ex.reg_want(2) | 0) !== 4 * x) bad++; });
  let passes = 0;
  for (const m of ['add', 'mv']) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) for (let c = 0; c < 8; c++) {
    ex.prog_clear(); ex.prog_insert(0, ops[m]); [a, b, c].forEach((v, k) => ex.prog_set_arg(0, k, v));
    if (ex.check() & 1) passes++;
  }
  if (ex.prog_insert(0, ops.li)) bad++;
  if (bad || passes) { console.log('times four regression: bad', bad, 'one-instruction passes', passes); fail++; }
}
// Bits bonus round through the exports: pop packets by tapping their bits, a power of two included
{
  let bad = 0; const tickMs = (ms) => { for (let t = 0; t < ms; t += 10) ex.bits_tick(10); };
  ex.bits_start(0, 12345);
  if (!ex.bits_running() || ex.bits_speed() !== 28 || ex.bits_range() !== 8) bad++;
  const pop = (i, want) => {
    const v = ex.bits_pkt_value(i); if (want !== undefined && v !== want) return false;
    for (let b = 7; b >= 0; b--) if ((v >> b) & 1) { if (!ex.bits_toggle(b)) return false; if (ex.bits_pkt_state(i) === 2) break; }
    tickMs(300); return ex.bits_pkt_state(i) === 0;
  };
  let popped = 0;
  for (let n = 0; n < 3; n++) {
    for (let t = 0; t < 60000 && !(ex.bits_pkt_state(0) === 1 && ex.bits_pkt_y(0) >= 0); t += 10) ex.bits_tick(10);
    if (pop(0)) popped++;
    if (ex.bits_paused()) ex.bits_resume();
  }
  if (popped !== 3 || ex.bits_score() !== 3) bad++;
  // a power of two can be built: with a packet of 8 on the field, switch 3 works and 4..7 are disabled
  ex.bits_start(0, 99); let found = -1;
  for (let seed = 1; seed < 400 && found < 0; seed++) { ex.bits_start(0, seed); if (ex.bits_pkt_value(0) === 4 || ex.bits_pkt_value(0) === 2 || ex.bits_pkt_value(0) === 1) found = seed; }
  if (found < 0 || ex.bits_needed(8) !== 4 || ex.bits_needed(128) !== 8 || ex.bits_needed(1) !== 1) bad++;
  if (ex.bits_mask() > 7) bad++;
  ex.bits_start(1, 7); if (ex.bits_speed() !== 0) bad++;      // calm: nothing falls
  if (bad) { console.log('bits regression: bad', bad); fail++; } else console.log('bits ok: popped', popped, 'packets through the exports');
}
if (ex.theme_get() !== 0 || ex.details_get() !== 0) { console.log('default theme is not Soft / details not off'); fail++; }
ex.theme_set(2); if (ex.theme_get() !== 2) { console.log('theme_set(2) failed'); fail++; }
ex.theme_set(9); if (ex.theme_get() !== 0) { console.log('theme_set(9) should fall back to Soft'); fail++; }
ex.details_set(1); if (ex.details_get() !== 1) { console.log('details_set failed'); fail++; } ex.details_set(0);
if (ex.memory.buffer.byteLength !== 131072) { console.log('unexpected memory size', ex.memory.buffer.byteLength); fail++; }
const imports = WebAssembly.Module.imports(new WebAssembly.Module(readFileSync(new URL('../web/core.wasm', import.meta.url))));
if (imports.length) { console.log('unexpected imports', imports); fail++; }
console.log(fail ? 'SMOKE FAIL' : 'smoke ok'); process.exit(fail ? 1 : 0);
