/* BURNOUT: Automated Layout, Deduplication & WASM Canvas Geometry Audit.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(p, 'utf8');

// 1. Every code execution window uses the single reusable WASM library
for (const f of [
  'web/refresh_memtree.js',
  'web/refresh_course_modal.js',
  'web/refresh.js',
  'web/app.js',
  'web/asm_bench.js',
]) {
  assert.match(read(f), /lib\/asm_env\.js/, `${f} must import web/lib/asm_env.js`);
}

// 2. Zero duplicate Run/Clear/Lesson buttons in Hardware Stage Modal
const mt = read('web/refresh_memtree.js');
assert.doesNotMatch(mt, /Run Program/, 'Stage modal must not duplicate Run Program button');
assert.doesNotMatch(mt, /Mini Execution Sandbox/, 'Stage modal must not duplicate Mini Execution Sandbox header');

// 3. Drone Code editor commands live next to Run (no separate .rf-tutor-bar row)
const rh = read('web/refresh.html');
assert.doesNotMatch(rh, /id="rf-win-code"[\s\S]{0,400}rf-tutor-bar/, 'Code editor commands must live in #rf-tb-drone, not separate .rf-tutor-bar');
assert.match(rh, /id="rf-tb-drone"[\s\S]*?id="rf-add-btn"[\s\S]*?id="rf-code-text-btn"[\s\S]*?id="rf-clear"/, 'Editor commands must sit beside Run in #rf-tb-drone');

// 4. Zero nested 34dvh scroll trap on .mt-prog-box + full-screen mobile modal rules
const rc = read('web/refresh.css');
assert.doesNotMatch(rc, /\.mt-prog-box\s*\{\s*max-height:\s*34dvh/, '.mt-prog-box must not clip inside a 34dvh nested scroll trap');
assert.match(rc, /#rf-hw-modal \.rf-hw-modal-card[\s\S]*?width:\s*100vw;[\s\S]*?height:\s*100dvh;[\s\S]*?border:\s*0;/, 'Mobile modals must be full-screen with zero outer border');

// 5. Borderless .asm-env-host in nk.css
const nk = read('web/nk.css');
assert.match(nk, /\.asm-env-host\s*\{[\s\S]*?border:\s*none;/, '.asm-env-host must be borderless');

// 6. V8 WebAssembly geometry & zero-overflow check across 320px, 360px, 720px viewports
const { instance } = await WebAssembly.instantiate(fs.readFileSync('web/asm_env.wasm'));
const ex = instance.exports;
ex.asm_env_init();
for (const [unit, bad, good, code] of [
  [1, 0, 1, 'xori a0, a0, 1\n'],
  [4, 0xF, 0x3, 'andi a0, a0, 0x3\n'],
  [8, 0xA0, 0xA5, 'ori a0, a0, 5\n'],
  [16, 0x0010, 0x0020, 'slli a0, a0, 1\n'],
  [32, 0, 5, 'addi a0, x0, 5\n'],
]) {
  ex.asm_env_configure(unit, 10, bad, good);
  const enc = new TextEncoder().encode(code);
  new Uint8Array(ex.memory.buffer, ex.asm_env_src_ptr(), enc.length).set(enc);
  ex.asm_env_set_source(enc.length);
  ex.asm_env_run(32);
  assert.equal(ex.asm_env_diff_mask(), 0, `unit ${unit} should match`);
  for (const w of [320, 360, 720]) {
    for (const flg of [0, 1, 2, 4]) {
      const n = ex.asm_env_build_frame(w, flg);
      const cmds = new Int32Array(ex.memory.buffer, ex.asm_env_cmd_ptr(), n * 8);
      for (let i = 0; i < n; i++) {
        const kind = cmds[i * 8];
        const x = cmds[i * 8 + 1];
        const cw = cmds[i * 8 + 3];
        if (kind === 1 || kind === 2) {
          assert.ok(x >= 0 && x + cw <= w, `WASM rect overflow unit=${unit} w=${w} flg=${flg}: x=${x} cw=${cw}`);
        }
      }
    }
  }
}


// 7. Full Adder schematic uses HiDPI logic-gate canvas (no misplaced assembler canvas)
assert.match(read('web/special.js'), /drawGateSchematic/, 'Full Adder bench must render logic-gate schematic canvas');
assert.doesNotMatch(read('web/special.js'), /mountAsmCanvas/, 'Full Adder gate bench must not show an assembler canvas');

// 8. Verify 5-gate Full Adder logic in web/asm_env.wasm as well
const fullAdderAsm = [
  'xor a3, a0, a1',
  'xor a4, a3, a2',
  'and a5, a0, a1',
  'and a6, a3, a2',
  'or a7, a5, a6',
  'slli t3, a7, 1',
  'or t4, t3, a4',
].join('\n');
for (let r = 0; r < 8; r++) {
  const A = (r >> 2) & 1, B = (r >> 1) & 1, Cin = r & 1;
  const want = ((((A + B + Cin) >> 1) & 1) << 1) | ((A + B + Cin) & 1);
  ex.asm_env_configure(2, 29, 0, want);
  ex.asm_env_set_init_reg(10, A);
  ex.asm_env_set_init_reg(11, B);
  ex.asm_env_set_init_reg(12, Cin);
  ex.asm_env_reset();
  const enc = new TextEncoder().encode(fullAdderAsm);
  new Uint8Array(ex.memory.buffer, ex.asm_env_src_ptr(), enc.length).set(enc);
  ex.asm_env_set_source(enc.length);
  ex.asm_env_run(64);
  assert.equal(ex.asm_env_diff_mask(), 0, `Full Adder WASM row ${A}${B}${Cin} must match`);
}

console.log('PASS: test_layout_audit (all 5 screens, zero duplicate Run buttons, zero scroll traps, zero WASM overflow across 320/360/720px)');
