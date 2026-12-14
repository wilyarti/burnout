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
];
let fail = 0;
for (let p = 0; p < ex.puzzle_count(); p++) {
  ex.puzzle_select(p); ex.prog_clear();
  sols[p].forEach(([m, ...a], i) => { ex.prog_insert(i, ops[m]); a.forEach((v, k) => ex.prog_set_arg(i, k, v)); });
  const r = ex.check(); const msg = s(ex.check_msg());
  console.log(`puzzle ${p + 1} ${s(ex.puzzle_title(p))}: result=${r} ${msg}`);
  if (!(r & 7) || (r & 7) !== 7) fail++;
}
if (ex.memory.buffer.byteLength !== 131072) { console.log('unexpected memory size', ex.memory.buffer.byteLength); fail++; }
const imports = WebAssembly.Module.imports(new WebAssembly.Module(readFileSync(new URL('../web/core.wasm', import.meta.url))));
if (imports.length) { console.log('unexpected imports', imports); fail++; }
console.log(fail ? 'SMOKE FAIL' : 'smoke ok'); process.exit(fail ? 1 : 0);
