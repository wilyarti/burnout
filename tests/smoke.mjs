// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// WASM smoke test: load web/core.wasm with no imports and solve every puzzle & mini game through the exports.
import { readFileSync } from 'node:fs';
const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../web/core.wasm', import.meta.url)), {});
const ex = instance.exports;
const dec = new TextDecoder();
const s = (n) => dec.decode(new Uint8Array(ex.memory.buffer, ex.text_ptr(), n));
ex.init();
const ops = {}; for (let i = 0; i < ex.pal_count(); i++) ops[s(ex.pal_name(i))] = i;

const sols = [
  // Ch 1 (0..4): Registers
  [['li', 1, 5]], [['add', 3, 1, 2]], [['li', 3, 5], ['sub', 2, 3, 1]],
  [['add', 2, 1, 1], ['add', 2, 2, 2]], [['add', 1, 1, 2], ['sub', 2, 1, 2], ['sub', 1, 1, 2]],
  // Ch 0 (5..25): Boot camp, 7 lessons x 3 rounds (watch, copy, do)
  [['li', 1, 7]], [['li', 2, 4]], [['li', 3, 9]],
  [['mv', 2, 1]], [['mv', 3, 2]], [['mv', 3, 1]],
  [['addi', 1, 1, 1]], [['addi', 2, 2, 1]], [['addi', 3, 3, 2]],
  [['add', 3, 1, 2]], [['add', 1, 2, 3]], [['add', 2, 1, 3]],
  [['add', 1, 1, 1]], [['add', 2, 2, 2]], [['add', 3, 3, 3]],
  [['li', 2, 5], ['add', 3, 1, 2]], [['li', 2, 4], ['add', 3, 1, 2]], [['li', 1, 6], ['add', 3, 2, 1]],
  [['li', 1, 5]], [['li', 2, 6]], [['mv', 2, 1]],
  // Ch 2 (26..30): PC & branches
  [['mv', 3, 1], ['bge', 1, 2, 3], ['mv', 3, 2]],
  [['li', 2, 0], ['beq', 1, 0, 5], ['addi', 1, 1, -1], ['addi', 2, 2, 1], ['bne', 1, 0, 2]],
  [['li', 2, 0], ['beq', 1, 0, 5], ['add', 2, 2, 1], ['addi', 1, 1, -1], ['bne', 1, 0, 2]],
  [['li', 3, 0], ['beq', 2, 0, 5], ['add', 3, 3, 1], ['addi', 2, 2, -1], ['bne', 2, 0, 2]],
  [['srai', 3, 1, 31], ['xor', 2, 1, 3], ['sub', 2, 2, 3]],
  // Ch 3 (31..35): Decoder & encoding
  () => { ex.dec_set_word(0x00500093); },
  () => { ex.dec_set_choice(0, 1); ex.dec_set_choice(1, 2); ex.dec_set_choice(2, 3); },
  () => { ex.dec_set_choice(0, 2); },
  [['addi', 1, 0, -1]],
  [['lui', 1, 0x12346], ['addi', 1, 1, -1]],
  // Ch 4 (36..40): ALU, binary & flags
  [['andi', 2, 1, -16]],
  [['slli', 3, 1, 3], ['slli', 4, 1, 1], ['add', 2, 3, 4]],
  [['slti', 2, 1, 0]],
  [['sltu', 3, 1, 2]],
  () => {
    ex.gate_ui_reset();
    ex.gate_ui_add(1, 0, 1); ex.gate_ui_add(1, 3, 2);
    ex.gate_ui_add(2, 0, 1); ex.gate_ui_add(2, 3, 2); ex.gate_ui_add(3, 5, 6);
    ex.gate_ui_set_out(4, 7);
  },
  // Ch 5 (41..45): RAM, stack & calls
  [['lw', 1, 0, 256], ['sw', 1, 0, 260]],
  [['li', 3, 256], ['lw', 1, 3, 0], ['lw', 4, 3, 4], ['add', 1, 1, 4], ['lw', 4, 3, 8], ['add', 1, 1, 4], ['lw', 4, 3, 12], ['add', 1, 1, 4]],
  [['li', 3, 256], ['lw', 1, 3, 0], ['lw', 2, 3, 12], ['sw', 2, 3, 0], ['sw', 1, 3, 12], ['lw', 1, 3, 4], ['lw', 2, 3, 8], ['sw', 2, 3, 4], ['sw', 1, 3, 8]],
  [['call', 3], ['call', 3], ['j', 5], ['add', 10, 10, 10], ['ret']],
  [['li', 11, 1], ['beq', 10, 0, 9], ['mv', 12, 11], ['mv', 13, 10], ['addi', 13, 13, -1], ['beq', 13, 0, 8], ['add', 11, 11, 12], ['j', 4], ['addi', 10, 10, -1], ['bne', 10, 0, 2], ['mv', 10, 11]],
  // Ch 6 (46..51): SIMD vector unit
  [['vld', 0, 0, 256], ['vld', 1, 0, 264], ['vadd', 2, 0, 1], ['vst', 2, 0, 272]],
  [['vld', 0, 0, 256], ['vld', 1, 0, 264], ['vqadd', 2, 0, 1], ['vst', 2, 0, 272]],
  [['vld', 0, 0, 256], ['vld', 1, 0, 264], ['vmask', 2, 0, 1], ['vsel', 2, 1, 0], ['vst', 2, 0, 272]],
  [['vld', 0, 0, 256], ['vld', 1, 0, 264], ['vadd', 0, 0, 1], ['vhsum', 1, 0]],
  [['vld', 0, 0, 256], ['vld', 1, 0, 264], ['vdeint', 2, 0, 1], ['vst', 2, 0, 272], ['vst', 3, 0, 280]],
  [['li', 1, 0], ['vld', 0, 0, 256], ['vld', 1, 0, 264], ['vmac', 1, 0, 1]],
  // Ch 7 (52..56): Cache
  () => { [0, 1, 0, 1, 0, 1].forEach((sl, st) => ex.cache_ui_manual(st, sl)); },
  () => { ex.cache_ui_set(2, 4, 1, 0, 0, 0); },
  () => { ex.cache_ui_set(4, 4, 0, 0, 0, 0); },
  () => { ex.cache_ui_set(1, 4, 1, 1, 0, 0); },
  () => { ex.cache_ui_set(1, 16, 1, 0, 1, 1); },
  // Ch 8 (57..61): Interrupts & peripherals
  [['li', 1, 4], ['sw', 1, 0, 1024]],
  [['lw', 1, 0, 1028], ['andi', 1, 1, 1], ['sw', 1, 0, 1024]],
  [['lw', 1, 0, 1048], ['beq', 1, 0, 5], ['lw', 2, 0, 1044], ['sw', 2, 0, 1040], ['j', 0]],
  [['li', 2, 36], ['csrrw', 0, 0, 2], ['li', 2, 128], ['csrrs', 0, 2, 2], ['li', 2, 8], ['csrrs', 0, 1, 2], ['li', 2, 10], ['sw', 2, 0, 1036], ['j', 13], ['li', 3, 1], ['sw', 3, 0, 1024], ['sw', 0, 0, 1056], ['mret']],
  [['li', 2, 48], ['csrrw', 0, 0, 2], ['li', 2, 128], ['csrrs', 0, 2, 2], ['li', 2, 8], ['csrrs', 0, 1, 2], ['li', 2, 8], ['sw', 2, 0, 1036], ['lw', 3, 0, 256], ['addi', 3, 3, 1], ['sw', 3, 0, 256], ['j', 17], ['lw', 5, 0, 256], ['addi', 5, 5, 1], ['sw', 5, 0, 256], ['sw', 0, 0, 1056], ['mret']],
  // Ch 9 (62..66): Final repair — ESP32-P4-like memory map
  [['lw', 1, 0, 1032], ['li', 2, 8], ['blt', 1, 2, 0], ['li', 3, 1], ['sw', 3, 0, 1024]],
  [['li', 2, 0], ['li', 3, 6], ['li', 4, 3], ['lw', 1, 0, 1028], ['beq', 1, 0, 7], ['addi', 2, 2, 1], ['j', 8], ['li', 2, 0], ['beq', 2, 4, 12], ['addi', 3, 3, -1], ['bne', 3, 0, 3], ['j', 14], ['li', 5, 1], ['sw', 5, 0, 1024]],
  [['lw', 1, 0, 1044], ['li', 2, 76], ['bne', 1, 2, 7], ['li', 3, 1], ['sw', 3, 0, 1024], ['li', 3, 75], ['sw', 3, 0, 1040]],
  [['li', 1, 1000], ['li', 2, -1000], ['sw', 1, 0, 1052], ['sw', 2, 0, 1052], ['sw', 1, 0, 1052], ['sw', 2, 0, 1052]],
  [['vld', 0, 0, 256], ['vld', 1, 0, 264], ['vqadd', 2, 0, 1], ['vst', 2, 0, 272], ['lh', 1, 0, 272], ['sw', 1, 0, 1052], ['lh', 1, 0, 274], ['sw', 1, 0, 1052], ['lh', 1, 0, 276], ['sw', 1, 0, 1052], ['lh', 1, 0, 278], ['sw', 1, 0, 1052]],
  // Ch 1 (67..73): Logic Gates
  () => { ex.gate_ui_reset(); ex.gate_ui_add(2, 0, 1); ex.gate_ui_set_out(3, 0); },
  () => { ex.gate_ui_reset(); ex.gate_ui_add(3, 0, 1); ex.gate_ui_set_out(3, 0); },
  () => { ex.gate_ui_reset(); ex.gate_ui_add(1, 0, 1); ex.gate_ui_set_out(3, 0); },
  () => { ex.gate_ui_reset(); ex.gate_ui_add(1, 0, 1); ex.gate_ui_add(2, 0, 1); ex.gate_ui_set_out(3, 4); },
  () => { ex.gate_ui_reset(); ex.gate_ui_add(1, 0, 1); ex.gate_ui_add(1, 3, 2); ex.gate_ui_set_out(4, 0); },
  () => { ex.gate_ui_reset(); ex.gate_ui_add(1, 0, 1); ex.gate_ui_add(2, 0, 1); ex.gate_ui_add(2, 3, 2); ex.gate_ui_add(3, 4, 5); ex.gate_ui_set_out(6, 0); },
  () => { ex.gate_ui_reset(); ex.gate_ui_add(1, 0, 1); ex.gate_ui_add(1, 3, 2); ex.gate_ui_add(2, 0, 1); ex.gate_ui_add(2, 3, 2); ex.gate_ui_add(3, 5, 6); ex.gate_ui_set_out(4, 7); },
];

let fail = 0;
for (let p = 0; p < ex.puzzle_count(); p++) {
  ex.puzzle_select(p); ex.prog_clear();
  if (typeof sols[p] === 'function') {
    sols[p]();
  } else {
    sols[p].forEach(([m, ...a], i) => { ex.prog_insert(i, ops[m]); a.forEach((v, k) => ex.prog_set_arg(i, k, v)); });
  }
  const r = ex.check(); const msg = s(ex.check_msg());
  console.log(`puzzle ${p + 1} [ch${ex.puzzle_chapter(p)}] ${s(ex.puzzle_title(p))}: result=${r} ${msg}`);
  if (!(r & 1)) fail++;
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
  xs.forEach((x, idx) => { ex.dbg_reset(idx); if ((ex.reg_value(1) | 0) !== x || (ex.reg_want(2) | 0) !== 4 * x) bad++; });
  let passes = 0;
  for (const m of ['add', 'mv']) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) for (let c = 0; c < 8; c++) {
    ex.prog_clear(); ex.prog_insert(0, ops[m]); [a, b, c].forEach((v, k) => ex.prog_set_arg(0, k, v));
    if (ex.check() & 1) passes++;
  }
  if (ex.prog_insert(0, ops.li)) bad++;
  if (bad || passes) { console.log('times four regression: bad', bad, 'one-instruction passes', passes); fail++; }
}

// Bits bonus round (#10 hex nibbles + decimal)
{
  let bad = 0; const tickMs = (ms) => { for (let t = 0; t < ms; t += 10) ex.bits_tick(10); };
  ex.bits_set_format(0);
  ex.bits_start(0, 12345);
  if (!ex.bits_running() || ex.bits_speed() !== 28 || ex.bits_range() !== 8) bad++;
  const pop = (i) => {
    const v = ex.bits_pkt_value(i);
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
  ex.bits_set_format(1);
  if (ex.bits_format() !== 1 || ex.bits_nibble(0x2a, 1) !== 2 || ex.bits_nibble(0x2a, 0) !== 10) bad++;
  ex.bits_start(1, 7); if (ex.bits_speed() !== 0) bad++;
  ex.bits_set_format(0);
  for (let st = 0; st < 5; st++) {
    ex.bits_start_col(1, st, 100 + st);
    const t = ex.bits_target(), par = ex.bits_par();
    if (!ex.bits_col_mode() || t < 0 || par <= 0) bad++;
    for (let k = 0; k < par && ex.bits_pkt_state(t) === 1; k++) {
      const hop = ex.bits_col_hint_op();
      if (st !== 4) { const wm = ex.bits_col_hint_mask(), d = ex.bits_mask_reg() ^ wm; for (let b = 0; b < 8; b++) if ((d >> b) & 1) ex.bits_mask_toggle(b); }
      if (!ex.bits_col_op(hop)) bad++;
    }
    if (ex.bits_pkt_state(t) !== 2) bad++;
  }
  if (bad) { console.log('bits regression: bad', bad); fail++; } else console.log('bits + hex ok');
}

// Mini games #11..#15, Overworld #9, SFX #16
{
  let bad = 0;
  // #11 Odometer
  ex.odo_start(0); const w1 = ex.odo_add(6);
  if (ex.odo_value() !== 0 || !w1 || !ex.odo_done()) bad++;
  ex.odo_start(1); ex.odo_add(-5);
  if ((ex.odo_signed() | 0) !== -5 || !ex.odo_done()) bad++;
  // #12 Shifting
  ex.shift_start(0); ex.shift_step(1); ex.shift_step(1); ex.shift_step(1);
  if (!ex.shift_done() || ex.shift_value() !== 40) bad++;
  // #13 FDE
  ex.fde_start(0);
  for (let i = 0; i < 9; i++) ex.fde_tap(i % 3);
  if (!ex.fde_done() || ex.fde_reg(3) !== 10) bad++;
  // #14 Shelf
  ex.shelf_start(0); ex.shelf_sw(1, 3); ex.shelf_lw(2, 3);
  if (!ex.shelf_done() || ex.shelf_cost() !== 10) bad++;
  // #15 Machine-code builder
  ex.mc_start(0); ex.mc_set(0, 0x13); ex.mc_set(1, 1); ex.mc_set(2, 0); ex.mc_set(3, 0); ex.mc_set(4, 5);
  if (!ex.mc_done() || ex.mc_word() !== 0x00500093) bad++;
  // #9 Overworld
  if (ex.world_unlocked() < 1) bad++;
  ex.world_select(0);
  if (ex.world_area() !== 0) bad++;
  // #16 SFX queue drains cleanly
  let drained = 0; while (ex.sfx_next() !== 0 && drained < 64) drained++;
  if (drained === 0) bad++;
  if (bad) { console.log('minigames/world/sfx regression: bad', bad); fail++; } else console.log('minigames + overworld + sfx ok');
}


// Bubble Rows (8 x 4 register grid): follow the hints through the six hand-made levels and a generated one.
{
  let bad = 0;
  const follow = () => { let g = 0; while (ex.bub_hint() === 1 && g++ < 16) if (!ex.bub_exec(ex.bub_hint_field(0), ex.bub_hint_field(1), ex.bub_hint_field(2), ex.bub_hint_field(3), ex.bub_hint_field(4) | 0)) { bad++; break; } };
  for (let lv = 0; lv < 12; lv++) {
    ex.bub_start(lv, 5); follow();
    if (!ex.bub_won() || ex.bub_stars() !== 3 || ex.bub_prog_len() !== ex.bub_par()) bad++;
  }
  for (let sd = 1; sd <= 30; sd++) { ex.bub_start(12, sd * 7919); follow(); if (!ex.bub_won() || ex.bub_level() !== 12) bad++; }
  ex.bub_start(0, 5); ex.bub_exec(1, 11, 0, 0, 0);
  if (s(ex.bub_prog_text(0, 0)) !== 'li x11, 4' || s(ex.bub_prog_text(0, 1)) !== 'addi x11, x0, 4' || !ex.bub_won() || ex.bub_reg(9) !== 0) bad++;
  ex.bub_start(5, 5); ex.bub_exec(4, 5, 5, 0, -1);
  if (ex.bub_row() !== 3 || s(ex.bub_prog_text(0, 0)) !== 'addi x5, x5, -1') bad++;
  // Issue #47 repro: Level 4 (idx 3), li x11,1; li x12,2; add x14,x11,x12; mv x13,x14; mv x12,x13
  {
    ex.bub_start(3, 5);
    while (ex.bub_event()) {}
    if (!ex.bub_exec(1, 11, 0, 0, 0)) bad++;
    if (!ex.bub_exec(1, 12, 0, 0, 0)) bad++;
    if (!ex.bub_exec(3, 14, 11, 12, 0)) bad++;
    if (!ex.bub_exec(2, 13, 14, 0, 0)) bad++;
    while (ex.bub_event()) {}
    if (!ex.bub_exec(2, 12, 13, 0, 0)) bad++;
    let sawPop = 0, popMask = 0, sawMatch = 0;
    let ev;
    while ((ev = ex.bub_event())) {
      if (ev === 2) { sawPop++; popMask = ex.bub_ev_a() >>> 0; }
      if (ev === 5) sawMatch++;
    }
    const wantMask = (1 << 12) | (1 << 13) | (1 << 14);
    if (!sawPop || popMask !== wantMask || !sawMatch) bad++;
    if (ex.bub_reg(11) !== 1 || ex.bub_reg(12) !== 0 || ex.bub_reg(13) !== 0 || ex.bub_reg(14) !== 0) bad++;
    if (ex.bub_goal_count() !== 1 || !ex.bub_won() || ex.bub_stars() !== 3) bad++;
    // Verify bubbles.js destructures lockin so E_POP cannot throw ReferenceError
    const bubJs = readFileSync(new URL('../web/bubbles.js', import.meta.url), 'utf8');
    if (!bubJs.includes('createBubbles({ C, ex, root, store, persist, look, sfx, lockin })')) bad++;
  }
  if (bad) { console.log('bubbles regression: bad', bad); fail++; } else console.log('bubbles ok');
}

if (ex.theme_get() !== 0 || ex.details_get() !== 0) { console.log('default theme is not Soft / details not off'); fail++; }
ex.theme_set(2); if (ex.theme_get() !== 2) { console.log('theme_set(2) failed'); fail++; }
ex.theme_set(9); if (ex.theme_get() !== 0) { console.log('theme_set(9) should fall back to Soft'); fail++; }
ex.details_set(1); if (ex.details_get() !== 1) { console.log('details_set failed'); fail++; } ex.details_set(0);
if (ex.memory.buffer.byteLength !== 131072) { console.log('unexpected memory size', ex.memory.buffer.byteLength); fail++; }
const imports = WebAssembly.Module.imports(new WebAssembly.Module(readFileSync(new URL('../web/core.wasm', import.meta.url))));
if (imports.length) { console.log('unexpected imports', imports); fail++; }
{
  let gbad = 0;
  ex.grid_start(0, 42);
  if (ex.grid_bits() !== 4 || ex.grid_remaining() !== 32 || ex.grid_drop_period() < 20) gbad++;
  let steps = 0;
  while (ex.grid_lines() === 0 && steps++ < 200) {
    let tgt = 0; for (let c = 0; c < 8; c++) { const v = ex.grid_cell(56 + c); if (v) { tgt = v; break; } }
    const hop = ex.grid_hint_op(tgt);
    if (!hop) { gbad++; break; }
    ex.grid_step(hop);
  }
  if (ex.grid_lines() !== 1) gbad++;
  if (gbad) { console.log('grid failed:', gbad); fail++; } else console.log('grid ok');
}

// Refresh standalone WASM + HTML + manifest (Issues #30, #33, #36)
{
  let rbad = 0;
  const rfBytes = readFileSync(new URL('../web/refresh.wasm', import.meta.url));
  const rfMod = new WebAssembly.Module(rfBytes);
  if (WebAssembly.Module.imports(rfMod).length) rbad++;
  const rfInst = await WebAssembly.instantiate(rfMod, {});
  const rx = rfInst.exports;
  if (rx.memory.buffer.byteLength !== 131072) rbad++;
  if (rx.rf_tier_count() !== 12) rbad++;
  // Unlock gating on fresh profile: Tier 0 allows SW (5) but rejects LI (0), J (11), ANDI (12)
  rx.rf_init_fresh();
  if (!rx.rf_op_unlocked(5, 3, 4) || rx.rf_op_unlocked(5, 3, 0) || rx.rf_op_unlocked(0, 0, 1) || rx.rf_op_unlocked(11, 0, 0) || rx.rf_op_unlocked(12, 5, 1)) rbad++;
  if (rx.rf_insert(0, 0, 5, 0, 0, 1) !== 0) rbad++;
  if (rx.rf_insert(0, 5, 0, 3, 0, 4) !== 1) rbad++;
  // Solve all 10 tiers within par
  for (let lv = 0; lv < 10; lv++) {
    rx.rf_load_sol(lv);
    if (rx.rf_prog_len() > rx.rf_par()) rbad++;
    let g = 0;
    while (rx.rf_status() === 0 && g++ < 4000) rx.rf_step();
    if (rx.rf_status() !== 1) rbad++;
  }
  // Tick-driven bloom + save/load blob roundtrip
  rx.rf_load_sol(0);
  rx.rf_step();
  if (rx.rf_cell_alpha(0, 0) <= 0 || rx.rf_cell_rad(0, 0) <= 0) rbad++;
  const swc = rx.rf_save_words_count();
  if (swc !== 12) rbad++;
  const saved = [];
  for (let i = 0; i < swc; i++) saved.push(rx.rf_save_word(i));
  const wantBank = rx.rf_bank_power();
  const wantTier = rx.rf_unlocked_tier();
  rx.rf_init_fresh();
  for (let i = 0; i < swc; i++) rx.rf_load_stage(i, saved[i]);
  if (!rx.rf_load_commit()) rbad++;
  if (rx.rf_bank_power() !== wantBank || rx.rf_unlocked_tier() !== wantTier) rbad++;
  // Issue #45 persistent farm smoke
  rx.rf_farm_init();
  rx.rf_step();
  if (!rx.rf_farm_mode() || rx.rf_alive() < 1 || rx.rf_w() !== 1) rbad++;
  const rfHtml = readFileSync(new URL('../web/refresh.html', import.meta.url), 'utf8');
  if (!rfHtml.includes('refresh-manifest.json') || !rfHtml.includes('Content-Security-Policy')) rbad++;
  if (rfHtml.includes('data-mode="copy"')) rbad++;
  const rfMan = JSON.parse(readFileSync(new URL('../web/refresh-manifest.json', import.meta.url), 'utf8'));
  if (rfMan.display !== 'fullscreen') rbad++;
  // Issue #48 I2C driver side puzzle + jal ra, drill_init smoke
  rx.i2c_w_init();
  for (let st = 0; st < 7; st++) {
    rx.i2c_w_load_sol(st);
    let g = 0;
    while (rx.i2c_w_status() === 0 && g++ < 500) rx.i2c_w_step();
    if (rx.i2c_w_status() !== 1) rbad++;
  }
  if (!rx.rf_drill_unlocked() || !rx.rf_spi_unlocked() || !rx.rf_uart_unlocked() || rx.rf_lib_len() < 10) rbad++;
  if (!rx.rf_dry_run()) rbad++;
  rx.rf_farm_init();
  // Verify jal ra, drill_init works in main Refresh WASM
  rx.rf_clear();
  if (rx.rf_insert(0, 10, 1, 0, 0, 256) !== 1) rbad++;
  if (rx.rf_insert(1, 5, 0, 3, 0, 4) !== 1) rbad++;
  rx.rf_farm_apply();
  let dg = 0;
  while (rx.rf_status() === 0 && dg++ < 500) rx.rf_step();
  if (!rx.rf_drill_active() || rx.rf_alive() < 1) rbad++;
  // ARM64 architecture upgrade + 8-tier tree + super-ops + scoreboard/storage files
  if (rx.rf_arm64_unlocked() !== 0 || rx.rf_arch_mode() !== 0) rbad++;
  const sb = JSON.parse(readFileSync(new URL('../web/scoreboard.json', import.meta.url), 'utf8'));
  if (!Array.isArray(sb.entries) || sb.entries.length < 1) rbad++;
  const stJs = readFileSync(new URL('../web/storage.js', import.meta.url), 'utf8');
  if (!stJs.includes('initPersistentStorage') || !stJs.includes('restoreBackupJsonText')) rbad++;
  const rfJs = readFileSync(new URL('../web/refresh.js', import.meta.url), 'utf8');
  if (!rfJs.includes('userPaused') || !rfJs.includes('submitScoreViaGitHub')) rbad++;
  if (rbad) { console.log('refresh failed:', rbad); fail++; } else console.log('refresh ok');
}

// Solution lock-in sequence smoke test (Issue #39): core.wasm (Bits/Bubbles/Grid) + refresh.wasm
{
  let lbad = 0;
  // core.wasm lock-in runs < 500ms and returns to idle
  ex.lockin_trigger(0x5A, 4);
  if (!ex.lockin_active() || ex.lockin_phase() !== 1) lbad++;
  let ms = 0, clunk = 0;
  while (ex.lockin_active() && ms < 500) {
    ex.lockin_tick(20); ms += 20;
    if (ex.lockin_ev_clunk()) clunk++;
  }
  if (ex.lockin_active() || ex.lockin_phase() !== 0 || ms >= 500 || clunk !== 1) lbad++;
  ex.lockin_trigger(0xFF, 2); ex.lockin_skip();
  if (ex.lockin_active()) lbad++;
  // refresh.wasm lock-in triggers on tier clear and returns to idle < 500ms
  const rfMod2 = new WebAssembly.Module(readFileSync(new URL('../web/refresh.wasm', import.meta.url)));
  const rx2 = (await WebAssembly.instantiate(rfMod2, {})).exports;
  rx2.rf_load_sol(0);
  let g = 0; while (rx2.rf_status() === 0 && g++ < 200) rx2.rf_step();
  if (!rx2.rf_lockin_active()) lbad++;
  let rms = 0, rclunk = 0;
  while (rx2.rf_lockin_active() && rms < 500) {
    rx2.rf_lockin_tick(20); rms += 20;
    if (rx2.rf_lockin_ev_clunk()) rclunk++;
  }
  if (rx2.rf_lockin_active() || rx2.rf_lockin_phase() !== 0 || rms >= 500 || rclunk !== 1) lbad++;
  if (lbad) { console.log('lockin failed:', lbad); fail++; } else console.log('lockin ok');
}
// Chains standalone WASM smoke test (6 linked-list stages + DDA fault/patch)
{
  let cbad = 0;
  const chBytes = readFileSync(new URL('../web/chains.wasm', import.meta.url));
  const chMod = new WebAssembly.Module(chBytes);
  if (WebAssembly.Module.imports(chMod).length) cbad++;
  const cx = (await WebAssembly.instantiate(chMod, {})).exports;
  if (cx.memory.buffer.byteLength !== 131072) cbad++;
  cx.ch_w_init(12345);
  cx.ch_w_set_dda(0);
  for (let st = 0; st < 6; st++) {
    cx.ch_w_load_sol(st);
    let g = 0;
    while (cx.ch_w_status() === 0 && g++ < 120) cx.ch_w_step();
    if (cx.ch_w_status() !== 1) cbad++;
  }
  if (cbad) { console.log('chains failed:', cbad); fail++; } else console.log('chains ok');
}
// Leaderboard parser resilience & replay encoding (#58)
{
  const lb = await import('data:text/javascript;base64,' + readFileSync(new URL('../web/leaderboard.js', import.meta.url)).toString('base64'));
  let lbbad = 0;
  for (const junk of [null, undefined, '', '{bad json', '[]', '{"levels":"nope"}', 42]) {
    const p = lb.parseLeaderboard(junk);
    if (!p || typeof p.levels !== 'object') lbbad++;
  }
  const rep = lb.encodePuzzleReplay(0, [0x00500093]);
  if (!rep || rep.length < 12) lbbad++;
  if (lb.sanitizeName('Alice_1') !== 'Alice_1' || lb.sanitizeName('a') !== '') lbbad++;
  if (lbbad) { console.log('leaderboard failed:', lbbad); fail++; } else console.log('leaderboard ok');
}
// Refresh Module Data Sheets (#60) & User Library/Bench/Coach (#61) WASM + .s round-trip
{
  let rbad = 0;
  const rfBytes = readFileSync(new URL('../web/refresh.wasm', import.meta.url));
  const rfMod = new WebAssembly.Module(rfBytes);
  if (WebAssembly.Module.imports(rfMod).length) rbad++;
  const rx = (await WebAssembly.instantiate(rfMod, {})).exports;
  if (rx.memory.buffer.byteLength !== 131072) rbad++;
  if (rx.rf_mod_count() !== 20) rbad++;
  rx.rf_ulib_init();
  const ptr = rx.rf_ulib_name_ptr();
  const mem = new Uint8Array(rx.memory.buffer);
  const nm = 'inc_a0';
  for (let i = 0; i < nm.length; i++) mem[ptr + i] = nm.charCodeAt(i);
  mem[ptr + nm.length] = 0;
  const slot = rx.rf_ulib_create(1, 1, 1);
  if (slot < 0) rbad++;
  rx.rf_ulib_push_op(slot, 1, 10, 10, 0, 5); // addi a0, a0, 5
  rx.rf_ulib_push_op(slot, 17, 0, 1, 0, 0);  // ret
  const ok = rx.rf_ulib_bench_run(slot, 10, 0, 0, 0);
  if (!ok || rx.rf_ulib_bench_a0() !== 15 || rx.rf_ulib_coach_flags() !== 0) rbad++;
  const ui = await import('data:text/javascript;base64,' + readFileSync(new URL('../web/refresh_lib_ui.js', import.meta.url)).toString('base64'));
  const asm = ui.exportLibraryAsm([{ name: 'inc_a0', kind: 1, nargs: 1, argNames: ['x'], ret: 1, ops: [{ op: 1, rd: 10, rs1: 10, rs2: 0, imm: 5 }, { op: 17, rd: 0, rs1: 1, rs2: 0, imm: 0 }] }]);
  const imp = ui.importLibraryAsm(asm);
  if (imp.length !== 1 || imp[0].name !== 'inc_a0' || imp[0].ops.length !== 2) rbad++;
  if (rbad) { console.log('refresh_lib_modules failed:', rbad); fail++; } else console.log('refresh_lib_modules ok');
}

// Issue #63: Bubbles Full-Board Match-3 WASM exports
{
  let mbad = 0;
  ex.bub_start_match3(0, 777);
  if (ex.bub_full_board() !== 1 || ex.bub_reg(0) !== 0) mbad++;
  for (let i = 1; i < 32; i++) if (ex.bub_reg(i) === 0) mbad++;
  if (ex.bub_swap(0, 1) !== 0 || ex.bub_swap(1, 15) !== 0) mbad++;
  if (mbad) { console.log('bubbles_match3 failed:', mbad); fail++; } else console.log('bubbles_match3 ok');
}
// Issue #62: Skill Tree standalone WASM (0 imports, 128 KiB, 40 RV32I, valid DAG)
{
  let sbad = 0;
  const skBytes = readFileSync(new URL('../web/skills.wasm', import.meta.url));
  const skMod = new WebAssembly.Module(skBytes);
  if (WebAssembly.Module.imports(skMod).length) sbad++;
  const sx = (await WebAssembly.instantiate(skMod, {})).exports;
  if (sx.memory.buffer.byteLength !== 131072) sbad++;
  if (sx.sk_validate() !== 1) sbad++;
  if (sx.sk_rv32i_count() !== 40) sbad++;
  if (sx.sk_count() < 90) sbad++;
  const sdec = new TextDecoder();
  const ss = (n) => sdec.decode(new Uint8Array(sx.memory.buffer, sx.text_ptr(), n));
  if (ss(sx.sk_id(0)) !== 'root') sbad++;
  if (sbad) { console.log('skills failed:', sbad); fail++; } else console.log('skills ok');
}
// Screenshot regressions: Refresh core ex.memory & Grid 8x8 mobile min-width: 0
{
  let fbad = 0;
  const rfJs = readFileSync(new URL('../web/refresh.js', import.meta.url), 'utf8');
  if (rfJs.includes('mem: core.mem') || !rfJs.includes('mem: ex.memory')) fbad++;
  const css = readFileSync(new URL('../web/style.css', import.meta.url), 'utf8');
  if (!css.includes('.ng-sq, .bb-cell, .bcol-cell { min-width: 0; min-height: 0; }')) fbad++;
  if (fbad) { console.log('ui_regressions failed:', fbad); fail++; } else console.log('ui_regressions ok');
}

// Issue #69: EMP Memory Tree WASM exports, skills lesson validation, zero mining/coin wording
{
  let m69 = 0;
  const skMod2 = new WebAssembly.Module(readFileSync(new URL('../web/skills.wasm', import.meta.url)));
  const sx2 = (await WebAssembly.instantiate(skMod2, {})).exports;
  if (sx2.sk_validate_lessons() !== 1) m69++;
  const rfMod2 = new WebAssembly.Module(readFileSync(new URL('../web/refresh.wasm', import.meta.url)));
  if (WebAssembly.Module.imports(rfMod2).length) m69++;
  const rx2 = (await WebAssembly.instantiate(rfMod2, {})).exports;
  if (rx2.memory.buffer.byteLength !== 131072) m69++;
  rx2.mt_w_init();
  if (rx2.mt_w_node_count() !== 20 || rx2.mt_w_region_count() !== 14) m69++;
  if (rx2.mt_w_addr_field(0x1B25F, 0) !== 1 || rx2.mt_w_addr_field(0x1B25F, 4) !== 31) m69++;
  rx2.mt_w_select_region(0);
  const b0 = rx2.mt_w_bad(0) >>> 0;
  const g0 = rx2.mt_w_good(0) >>> 0;
  rx2.mt_w_apply_op(0, 0, (b0 ^ g0) >>> 0);
  if (rx2.mt_w_is_repaired(0) !== 1 || rx2.mt_w_recovered_bytes() === 0) m69++;
  for (const fn of ['../web/refresh.html', '../web/refresh.js', '../web/refresh_memtree.js', '../web/refresh_workspace.js']) {
    const txt = readFileSync(new URL(fn, import.meta.url), 'utf8');
    if (/\b(mining|coin|coins)\b/i.test(txt)) m69++;
  }
  if (m69) { console.log('mem_tree_issue69 failed:', m69); fail++; } else console.log('mem_tree_issue69 ok');
}

// Issue #74 + #86 (Rules v2): Size budgets, Difficulty tolerance, lesson+quiz unlocks, 0-B auto-advance & real memory tables
{
  let m74 = 0;
  const coreMod86 = new WebAssembly.Module(readFileSync(new URL('../web/core.wasm', import.meta.url)));
  const cx86 = (await WebAssembly.instantiate(coreMod86, {})).exports;
  cx86.init();
  if (cx86.settings_tolerance_get() !== 150) m74++;
  if (cx86.settings_tolerance_set(120) !== 120 || cx86.settings_tolerance_get() !== 120) m74++;
  if (cx86.settings_tolerance_set(999) !== 400 || cx86.settings_tolerance_set(150) !== 150) m74++;

  const rfMod74 = new WebAssembly.Module(readFileSync(new URL('../web/refresh.wasm', import.meta.url)));
  const rx74 = (await WebAssembly.instantiate(rfMod74, {})).exports;
  const td74 = new TextDecoder();
  rx74.mt_w_init();
  if (rx74.mt_w_upgrade_count() !== 8 || rx74.mt_w_insn_group_count() !== 8) m74++;
  if (rx74.mt_w_prog_len() !== 0 || rx74.mt_w_powered_mask() !== 1) m74++;
  if (rx74.mt_w_tolerance_get() !== 150 || rx74.mt_w_diff_mult() !== 150) m74++;
  if (rx74.mt_w_reg_lesson(8) !== 37 || rx74.mt_w_reg_chapter(8) !== 5) m74++;
  if (rx74.mt_w_reg_lesson(12) !== 44 || rx74.mt_w_reg_chapter(12) !== 6) m74++;
  // Over-budget 3x (size 3 > Normal budget 2 on R0) triggers streak == 3 without awarding bytes
  rx74.mt_w_select_region(0);
  rx74.mt_w_prog_clear();
  rx74.mt_w_prog_push(1, 0, 0, 0, 0);
  rx74.mt_w_prog_push(1, 0, 0, 0, 0);
  rx74.mt_w_prog_push(4, 10, 10, 0, 1);
  for (let i = 0; i < 3; i++) {
    if (rx74.mt_w_run_prog() !== 1) m74++;
  }
  if (rx74.mt_w_over_streak(0) !== 3 || rx74.mt_w_recovered_bytes() !== 0) m74++;
  // Compose R0 solution (xori a0,a0,1) across all 3 quiz questions -> STEP_OK, STEP_OK, PAR + auto-power R1 at 0 B
  rx74.mt_w_prog_clear();
  rx74.mt_w_prog_push(4, 10, 10, 0, 1);
  if (rx74.mt_w_quiz_total(0) !== 3) m74++;
  if (rx74.mt_w_run_prog() !== 5 || rx74.mt_w_quiz_step(0) !== 1) m74++;
  if (rx74.mt_w_run_prog() !== 5 || rx74.mt_w_quiz_step(0) !== 2) m74++;
  const st0 = rx74.mt_w_run_prog();
  const r0Bytes = rx74.mt_w_recovered_bytes() >>> 0;
  if (st0 !== 3 || rx74.mt_w_is_star(0) !== 1 || rx74.mt_w_active_region() !== 1 || rx74.mt_w_prog_len() !== 0 || r0Bytes === 0) m74++;
  // Rule 1: R1 auto-powered at 0 B, repeat R0 pays 0 B, drone farm pays 0 B
  if (rx74.mt_w_is_powered(1) !== 1) m74++;
  rx74.mt_w_select_region(0);
  rx74.mt_w_prog_clear();
  rx74.mt_w_prog_push(4, 10, 10, 0, 1);
  rx74.mt_w_run_prog();
  if ((rx74.mt_w_recovered_bytes() >>> 0) !== r0Bytes) m74++;
  rx74.rf_init_fresh();
  rx74.rf_farm_init();
  rx74.rf_insert(0, 5, 0, 3, 0, 4);
  rx74.rf_farm_apply();
  for (let t = 0; t < 20; t++) rx74.rf_step();
  if ((rx74.rf_bank_power() >>> 0) !== 0) m74++;
  // Rule 1: Lesson + Quiz BOTH required to unlock AND (group 1)
  if (rx74.mt_w_insn_group_unlocked(1) !== 0) m74++;
  rx74.mt_w_complete_lesson(1);
  if (rx74.mt_w_insn_group_unlocked(1) !== 0) m74++;
  rx74.mt_w_pass_quiz(1);
  if (rx74.mt_w_insn_group_unlocked(1) !== 1) m74++;
  // Rule 5: Preload header for R4 exposes real virtual memory addresses
  const hdrLen = rx74.mt_w_reg_preload_hdr(4);
  const hdrTxt = td74.decode(new Uint8Array(rx74.memory.buffer, rx74.mt_text_ptr(), hdrLen));
  if (!hdrTxt.includes('0x8000_0000')) m74++;
  // Chapter completion tracking + skills.wasm sk_chapter
  rx74.mt_w_complete_chapter(0);
  if (rx74.mt_w_chapter_done(0) !== 1) m74++;
  const skMod74 = new WebAssembly.Module(readFileSync(new URL('../web/skills.wasm', import.meta.url)));
  const sx74 = (await WebAssembly.instantiate(skMod74, {})).exports;
  if (sx74.sk_chapter(0) > 10 && sx74.sk_chapter(0) !== 255) m74++;
  // UI DOM IDs & zero mining/coin wording
  const rfHtml74 = readFileSync(new URL('../web/refresh.html', import.meta.url), 'utf8');
  for (const id of [
    'rf-next-goal-strip', 'rf-win-unlocks', 'rf-course-modal', 'rf-course-suggest',
    'rf-ng-budget-prog', 'rf-ng-unlock-prog', 'rf-tol-bar', 'rf-tol-slider', 'rf-tol-val',
    'rf-code-text-btn', 'rf-code-quick-in', 'rf-code-ta', 'rf-code-apply-text',
    'rf-code-open-lib', 'rf-win-mastery', 'rf-mastery-body', 'rf-dock-mastery',
  ]) {
    if (!rfHtml74.includes(id)) m74++;
  }
  const rmTxt = readFileSync(new URL('../web/reg_mastery.js', import.meta.url), 'utf8');
  if (/\b(mining|coin|coins)\b/i.test(rmTxt) || /\.innerHTML\b/.test(rmTxt)) m74++;
  // Memory Tree live bitcode output feedback + insert/move + Drone rf_move
  rx74.mt_w_select_region(1);
  rx74.mt_w_prog_clear();
  rx74.mt_w_prog_push(4, 10, 10, 0, 1); // MTOP_XORI(4) a0, a0, 1 on BAD 0b1111 -> OUT 0b1110 (14)
  if (rx74.mt_w_run_prog() !== 0) m74++; // MT_RES_INCOMPLETE (0)
  if (rx74.mt_w_last_out_valid() !== 1 || rx74.mt_w_last_out_region() !== 1 || (rx74.mt_w_last_out(0) >>> 0) !== 14) m74++;
  if (rx74.mt_w_prog_insert(0, 5, 10, 10, 0, 5) !== 2 || rx74.mt_w_prog_len() !== 2) m74++; // insert MTOP_ANDI(5) at 0
  if (rx74.mt_w_prog_move(0, 1) !== 1 || rx74.mt_w_prog_move(0, -1) !== 0) m74++;
  rx74.rf_load_sol(1);
  const op0 = rx74.rf_instr_op(0), op1 = rx74.rf_instr_op(1);
  if (rx74.rf_move(1, -1) !== 1 || rx74.rf_instr_op(0) !== op1 || rx74.rf_instr_op(1) !== op0) m74++;
  const cmJs = readFileSync(new URL('../web/refresh_course_modal.js', import.meta.url), 'utf8');
  if (!cmJs.includes('loadCore') || /\b(mining|coin|coins)\b/i.test(cmJs)) m74++;
  if (m74) { console.log('mem_tree_issue74 failed:', m74); fail++; } else console.log('mem_tree_issue74 ok');
}

{
  let m78 = 0;
  const mod78 = new WebAssembly.Module(readFileSync(new URL('../web/refresh.wasm', import.meta.url)));
  const inst78 = await WebAssembly.instantiate(mod78, {});
  const ex78 = inst78.exports;
  const td78 = new TextDecoder();
  ex78.mt_w_init();
  ex78.coach_w_init();
  if (ex78.coach_w_node_count() !== 29) m78++;
  if (ex78.coach_w_crit_tenths() <= 0) m78++;
  const nm = ex78.coach_w_next_move();
  if (nm < 0 || nm >= 29) m78++;
  const hlen = ex78.coach_w_get_hint(100, 4);
  const htxt = td78.decode(new Uint8Array(ex78.memory.buffer, ex78.coach_w_hint_ptr(), hlen));
  if (!htxt.includes('xori')) m78++;
  ex78.coach_ptr(500, 1, 2, 3);
  if (ex78.coach_w_event_count() < 1) m78++;
  const slen = ex78.coach_w_snapshot();
  const snap = JSON.parse(td78.decode(new Uint8Array(ex78.memory.buffer, ex78.coach_w_json_ptr(), slen)));
  if (!snap.next_move || !snap.grounding_op) m78++;

  const ctSrc = readFileSync(new URL('../web/coach_tutor.js', import.meta.url), 'utf8');
  const ct = await import('data:text/javascript;base64,' + Buffer.from(ctSrc).toString('base64'));
  // Tutor off by default
  if (ct.defaultTutorConfig().mode !== 'off') m78++;
  let fetchCalled = 0;
  let fakeNow = 100000;
  const memStore = new Map();
  const storage = { getItem: (k) => memStore.get(k) ?? null, setItem: (k, v) => memStore.set(k, String(v)) };
  const clientOff = ct.createTutorClient({
    fetchFn: async () => { fetchCalled++; return { ok: true, json: async () => ({}) }; },
    nowFn: () => fakeNow,
    storage,
  });
  const offRes = await clientOff.ask({ snapshot: snap, groundingOp: 'xori a0, a0, 1', cannedHint: 'Use xori.' });
  if (!offRes.fallback || offRes.reason !== 'disabled' || fetchCalled !== 0) m78++;

  // Mocked endpoint: grounded reply passes, mismatched op falls back to canned hint
  let lastBody = null;
  let mockReply = 'Try xori a0, a0, 1 to flip the bad bit!';
  const clientOn = ct.createTutorClient({
    fetchFn: async (_url, opts) => {
      fetchCalled++;
      lastBody = JSON.parse(opts.body);
      return { ok: true, json: async () => ({ message: { content: mockReply } }) };
    },
    nowFn: () => fakeNow,
    storage,
  });
  clientOn.setConfig({ mode: 'ollama', url: 'http://localhost:11434/api/chat', model: 'llama3.2:3b' });
  const okRes = await clientOn.ask({ snapshot: snap, groundingOp: 'xori a0, a0, 1', cannedHint: 'Use xori.' });
  if (!okRes.ok || okRes.fallback || !lastBody || !lastBody.messages[1].content.includes('The correct next step is xori a0, a0, 1')) m78++;
  // Rate limit within 20s
  const rlRes = await clientOn.ask({ snapshot: snap, groundingOp: 'xori a0, a0, 1', cannedHint: 'Use xori.' });
  if (!rlRes.fallback || rlRes.reason !== 'rate_limited') m78++;
  // Advance past 20s, return mismatched op -> falls back to canned hint
  fakeNow += 25000;
  mockReply = 'Just use slli to shift left instead!';
  const badRes = await clientOn.ask({ snapshot: snap, groundingOp: 'xori a0, a0, 1', cannedHint: 'Use xori.' });
  if (!badRes.fallback || badRes.reason !== 'mismatch' || badRes.text !== 'Use xori.') m78++;

  // Pointer sampler: records (panel, cell), not pixels; throttled & idle when still
  const samples = [];
  let pNow = 1000;
  const ps = ct.createPointerSampler({ onSample: (s) => samples.push(s), nowFn: () => pNow });
  ps.record(1, 2, 4, pNow);
  ps.record(1, 2, 5, pNow + 100); // throttled (<250ms)
  ps.record(1, 2, 4, pNow + 300); // same (panel, cell) -> still/idle -> ignored
  ps.record(1, 2, 5, pNow + 300); // moved cell after >=250ms -> recorded
  if (samples.length !== 2) m78++;
  if ('x' in samples[0] || 'y' in samples[0] || samples[0].panel !== 2 || samples[0].cell !== 4) m78++;

  if (m78) { console.log('issue78_coach_tutor failed:', m78); fail++; } else console.log('issue78_coach_tutor ok');
}

{
  let mbc = 0;
  const beSrc = readFileSync(new URL('../web/bubbles_engine.js', import.meta.url), 'utf8');
  const be = await import('data:text/javascript;base64,' + Buffer.from(beSrc).toString('base64'));
  if (be.LEVELS.length !== 13 || be.STAGES_PER_LEVEL !== 8 || be.TOTAL_STAGES !== 104) mbc++;
  // Every 8 cleared stages unlocks the next level & command (0..12)
  if (be.unlockedLevelCount(0) !== 1 || be.unlockedLevelCount(8) !== 2 || be.unlockedLevelCount(96) !== 13) mbc++;
  // Fresh stage 0 has valid moves and no initial matches
  const st0 = be.createGameState(0, 12345);
  if (be.findMatchGroups(st0.grid).length !== 0) mbc++;
  if (be.findValidMoves(st0.grid).length === 0) mbc++;
  // Valid swap scores points and decrements moves
  const mv = be.findValidMoves(st0.grid)[0];
  const mBefore = st0.movesLeft;
  const rOk = be.trySwap(st0, mv.r1, mv.c1, mv.r2, mv.c2);
  if (!rOk.valid || st0.movesLeft !== mBefore - 1 || st0.score <= 0) mbc++;
  // Stage 3+ includes unmovable rocks (SP_ROCK) that cannot be swapped
  const st3 = be.createGameState(3, 9999);
  let rockPos = null;
  for (let r = 0; r < be.GRID && !rockPos; r++) {
    for (let c = 0; c < be.GRID && !rockPos; c++) {
      if (st3.grid[r][c]?.special === be.SP_ROCK) rockPos = { r, c };
    }
  }
  if (!rockPos) mbc++;
  else {
    const rBad = be.trySwap(st3, rockPos.r, rockPos.c, rockPos.r, Math.min(7, rockPos.c + 1));
    if (rBad.valid) mbc++;
  }
  // Clickable Register Command booster (addi row blast) clears row and consumes 1 charge
  const stB = be.createGameState(1, 54321);
  const chBefore = stB.boosterCharges;
  const rBoost = be.useCommandBooster(stB, 'addi', 2, 2);
  if (!rBoost.valid || stB.boosterCharges > chBefore) mbc++;
  // Win Streak Super-Charger spawns free opening specials & extra charge on streak >= 3
  const stStr = be.createGameState(0, 12345, false, 3);
  if (!stStr.streakGifts || stStr.streakGifts.length < 3 || stStr.boosterCharges !== 3) mbc++;
  // Overclock Fever triggers at 100% and activates 3 turns of 2x score + free powerup gifts
  const stFev = be.createGameState(0, 12345);
  stFev.fever = 95;
  const mvF = be.findValidMoves(stFev.grid)[0];
  const rFev = be.trySwap(stFev, mvF.r1, mvF.c1, mvF.r2, mvF.c2);
  if (!rFev.valid || (!stFev.won && stFev.feverTurns <= 0)) mbc++;

  // Also keep verifying core.wasm bub_* C match-3 exports (determinism, op-drag, shift, row op, replay)
  ex.bub_start_match3(6, 20261216);
  const snapA = Array.from({ length: 32 }, (_, i) => ex.bub_reg(i));
  const deckA = [ex.bub_card(0), ex.bub_card(1), ex.bub_card(2)];
  ex.bub_start_match3(6, 20261216);
  const snapB = Array.from({ length: 32 }, (_, i) => ex.bub_reg(i));
  const deckB = [ex.bub_card(0), ex.bub_card(1), ex.bub_card(2)];
  if (JSON.stringify(snapA) !== JSON.stringify(snapB)) mbc++;
  if (JSON.stringify(deckA) !== JSON.stringify(deckB)) mbc++;
  const OP_XOR = 5;
  const pv = ex.bub_preview_op(OP_XOR, 9, 10);
  if (pv === 0xFFFFFFFF || pv !== ((ex.bub_reg(10) ^ ex.bub_reg(9)) & 0xFF)) mbc++;
  if (ex.bub_op_drag(OP_XOR, 9, 10) !== 1) mbc++;
  if (ex.bub_strip_len() < 1 || ex.bub_prog_word(0) === 0 || ex.bub_replay_ok() !== 1) mbc++;
  ex.bub_start_match3(0, 7777);
  const ch0 = ex.bub_op_charges();
  if (ch0 < 1 || ex.bub_cell_shift(9, 0) !== 1 || ex.bub_op_charges() > ch0 || ex.bub_replay_ok() !== 1) mbc++;
  if (ex.bub_row_charges() < 1 || ex.bub_row_op(1, 0) !== 1 || ex.bub_replay_ok() !== 1) mbc++;

  // Standalone bubbles.html structure (8x8 board, Fever bar, Win Streak crown, Register Command deck)
  const bHtml = readFileSync(new URL('../web/bubbles.html', import.meta.url), 'utf8');
  if (!bHtml.includes('bc-road-canvas') || !bHtml.includes('bc-cmd-bar') || !bHtml.includes('bc-li-picker') || !bHtml.includes('bc-fever-fill') || !bHtml.includes('bc-streak-pill')) mbc++;
  if (mbc) { console.log('bubbles_crush_standalone failed:', mbc); fail++; } else console.log('bubbles_crush_standalone ok');
}

// Standalone Bits Blitz (web/bits.html + web/bits_engine.js) speed-arcade smoke test
{
  let bbad = 0;
  const bz = await import(new URL('../web/bits_engine.js', import.meta.url).href);
  const st = bz.createBlitzState({ mode: bz.GAME_MODES.BLITZ, inputMode: bz.INPUT_MODES.KEYS, seed: 4242 });
  if (st.shields !== 3 || st.empCharges !== 1 || bz.getActiveCount(st) < 2) bbad++;
  // Toggle bits to match lowest packet and verify missile -> pop -> score + combo + hypercharge
  const tgtIdx = bz.getTargetPacketIndex(st);
  if (tgtIdx < 0) bbad++;
  else {
    const val = st.packets[tgtIdx].value;
    for (let b = 0; b < 8; b++) if ((val >> b) & 1) bz.toggleBit(st, b);
    if (st.packets[tgtIdx].state !== 'locked' || st.reg !== 0) bbad++;
    for (let t = 0; t < 300; t += 20) bz.tickBlitz(st, 20);
    if (st.pops !== 1 || st.combo !== 1 || st.score <= 0 || st.hyper <= 0) bbad++;
  }
  // Hyperclock Overdrive activation at 100% triggers 2x bullet-time + Hamming-1 chain lightning
  st.hyper = 96;
  const tgt2 = bz.getTargetPacketIndex(st);
  if (tgt2 >= 0) {
    const v2 = st.packets[tgt2].value;
    for (let b = 0; b < 8; b++) if ((v2 >> b) & 1) bz.toggleBit(st, b);
    for (let t = 0; t < 300; t += 20) bz.tickBlitz(st, 20);
    if (st.hyperLeftMs <= 0 || st.hyperCount < 1) bbad++;
  }
  // Tactical EMP Pulse vaporizes lowest threat and consumes 1 charge
  const empBefore = st.empCharges;
  if (empBefore > 0 && bz.getTargetPacketIndex(st) >= 0) {
    if (!bz.triggerEmpPulse(st) || st.empCharges !== empBefore - 1) bbad++;
  }
  // 3-Shield Mercy: breaching reduces shields from 3 -> 2 without instant game over
  const stSh = bz.createBlitzState({ mode: bz.GAME_MODES.BLITZ, seed: 777 });
  const shIdx = bz.getTargetPacketIndex(stSh);
  stSh.packets[shIdx].y = bz.FIELD_H - 1;
  bz.tickBlitz(stSh, 50);
  if (stSh.shields !== 2 || stSh.over) bbad++;
  // 60s Rush mode initializes 60,000ms timer and counts down
  const stRush = bz.createBlitzState({ mode: bz.GAME_MODES.RUSH, seed: 888 });
  bz.tickBlitz(stRush, 100);
  if (stRush.timeLeftMs >= 60000 || stRush.timeLeftMs <= 0) bbad++;
  // Col-Ops mode guarantees reachable targets
  const stCol = bz.createBlitzState({ mode: bz.GAME_MODES.ZEN, inputMode: bz.INPUT_MODES.COL, colStage: 2, seed: 999 });
  if (bz.getTargetPacketIndex(stCol) < 0) bbad++;
  // Standalone bits.html structure & CSP + index.html link
  const bitsHtml = readFileSync(new URL('../web/bits.html', import.meta.url), 'utf8');
  if (!bitsHtml.includes('Content-Security-Policy') || !bitsHtml.includes('bb-hyper-fill') || !bitsHtml.includes('bb-keys-grid') || !bitsHtml.includes('bits_rush.js')) bbad++;
  const idxHtml = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  if (!idxHtml.includes('href="bits.html')) bbad++;
  if (bbad) { console.log('bits_blitz_standalone failed:', bbad); fail++; } else console.log('bits_blitz_standalone ok');
}

// Act II: Socket 0 Bridge (web/bridge.wasm + web/bridge.js) smoke test
{
  let brFail = 0;
  const brMod = new WebAssembly.Module(readFileSync(new URL('../web/bridge.wasm', import.meta.url)));
  const bx = (await WebAssembly.instantiate(brMod, {})).exports;
  bx.br_init();
  const n = bx.br_puzzle_count();
  if (n !== 14) brFail++;
  for (let p = 0; p < n; p++) {
    bx.br_load_solution(p);
    if (bx.br_run() !== 1) brFail++;
  }
  if (bx.br_solved_mask() !== 0x3FFF) brFail++;
  // Verify broken forwarding path rejects a RAW hazard on puzzle 6
  bx.br_select_puzzle(6);
  bx.br_prog_push(4, 4, 2, 0, 1); // addi a2, a0, 1
  bx.br_prog_push(4, 5, 3, 0, 2); // addi a3, a1, 2
  bx.br_prog_push(2, 2, 4, 5, 0); // add a0, a2, a3 (RAW hazard on a3!)
  if (bx.br_run() !== 5) brFail++; // BR_RES_HAZARD (5)
  // Verify load-use stall trips 4-cycle watchdog on puzzle 8 if lw feeds add directly
  bx.br_select_puzzle(8);
  bx.br_prog_push(4, 7, 3, 0, 7);  // addi t1, a1, 7
  bx.br_prog_push(16, 6, 2, 0, 0); // lw t0, 0(a0)
  bx.br_prog_push(2, 2, 6, 7, 0);  // add a0, t0, t1 (+2 stall -> 5 cycles > 4 watchdog!)
  if (bx.br_run() !== 3) brFail++; // BR_RES_WATCHDOG (3)
  const brJs = readFileSync(new URL('../web/bridge.js', import.meta.url), 'utf8');
  if (/\.innerHTML\b/.test(brJs)) brFail++;
  if (brFail) { console.log('bridge_act2 failed:', brFail); fail++; } else console.log('bridge_act2 ok');
}

// Standalone RISC-V Bit Puzzle (web/bit_puzzle.wasm + web/bit-puzzle.*)
{
  let bpFail = 0;
  const bpMod = new WebAssembly.Module(readFileSync(new URL('../web/bit_puzzle.wasm', import.meta.url)));
  const bpx = (await WebAssembly.instantiate(bpMod, {})).exports;
  bpx.bp_init(0, 1234);
  if (bpx.bp_grid_dim() !== 3 || bpx.bp_reg(0) !== 0x55 || bpx.bp_target(0) !== 0x05) bpFail++;
  if (!bpx.bp_op(3, 0, 0, 0, 0x0F) || bpx.bp_reg(0) !== 0x05 || bpx.bp_reg_solved() !== 1) bpFail++;
  if (!bpx.bp_undo() || bpx.bp_reg(0) !== 0x55) bpFail++;
  bpx.bp_init(7, 42);
  if (bpx.bp_grid_dim() !== 6 || !bpx.bp_op(7, 0, 0, 1, 0) || bpx.bp_reg(0) !== 0xBF) bpFail++;
  const bpHtml = readFileSync(new URL('../web/bit-puzzle.html', import.meta.url), 'utf8');
  const bpJs = readFileSync(new URL('../web/bit-puzzle.js', import.meta.url), 'utf8');
  const bpCss = readFileSync(new URL('../web/bit-puzzle.css', import.meta.url), 'utf8');
  if (!/wasm-unsafe-eval/.test(bpHtml)) bpFail++;
  if (/\.innerHTML\b|\.outerHTML\b|\.style\./.test(bpJs)) bpFail++;
  if (/box-shadow/.test(bpCss)) bpFail++;
  if (bpFail) { console.log('bit_puzzle failed:', bpFail); fail++; } else console.log('bit_puzzle ok');
}

// Unified All Games Hub, Shared Bytes, Robot Calm & Bit-Bashing Mastery (web/games.* + web/hub_economy.js)
{
  let ghFail = 0;
  const ghHtml = readFileSync(new URL('../web/games.html', import.meta.url), 'utf8');
  const ghCss = readFileSync(new URL('../web/games.css', import.meta.url), 'utf8');
  const ghJs = readFileSync(new URL('../web/games.js', import.meta.url), 'utf8');
  const ecoJs = readFileSync(new URL('../web/hub_economy.js', import.meta.url), 'utf8');
  if (!ghHtml.includes('Content-Security-Policy') || !ghHtml.includes('gh-domain-grid') || !ghHtml.includes('gh-bit-weights')) ghFail++;
  if (/box-shadow/.test(ghCss)) ghFail++;
  if (/\.innerHTML\b|\.outerHTML\b|\.style\./.test(ghJs)) ghFail++;
  if (/\.innerHTML\b|\.outerHTML\b|\.style\./.test(ecoJs)) ghFail++;
  if (!ecoJs.includes('recordBitBash') || !ecoJs.includes('addRobotCalm') || !ecoJs.includes('earnSharedBytes')) ghFail++;
  // Verify every standalone HTML page links back to games.html
  for (const page of ['../web/index.html', '../web/refresh.html', '../web/bits.html', '../web/bubbles.html', '../web/bit-puzzle.html', '../web/chains.html', '../web/bridge.html', '../web/skills.html']) {
    const html = readFileSync(new URL(page, import.meta.url), 'utf8');
    if (!html.includes('games.html')) ghFail++;
  }
  // Runtime check: hub_economy recordBitBash (flip/op/pop), addRobotCalm, earnSharedBytes, and reg_mastery recordNamedOp
  const memLS = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (memLS.has(k) ? memLS.get(k) : null),
    setItem: (k, v) => { memLS.set(k, String(v)); },
    removeItem: (k) => { memLS.delete(k); },
  };
  try {
    const eco = await import(new URL('../web/hub_economy.js', import.meta.url).href);
    eco.recordBitBash({ kind: 'flip', gameId: 'bits_blitz', inputMode: 'keys', bit: 3 });
    eco.recordBitBash({ kind: 'op', gameId: 'bits_blitz', inputMode: 'rv32i', opName: 'xori', imm: 5 });
    eco.recordBitBash({ kind: 'pop', gameId: 'bits_blitz', inputMode: 'keys', bitsUsed: 8, value: 0x55, isPerfect: true });
    eco.addRobotCalm(10, 'bits_blitz');
    const bRes = eco.earnSharedBytes(25, 'bit_puzzle', { idempotencyKey: 'smoke_bp_0' });
    const bDup = eco.earnSharedBytes(25, 'bit_puzzle', { idempotencyKey: 'smoke_bp_0' });
    const sum = eco.getMasterySummary();
    if (bRes.awarded !== 25 || bDup.awarded !== 0 || eco.getSharedBytes() !== 25) ghFail++;
    if (eco.getCalmStatus().pending !== 10 || sum.bitBash.pops < 1 || sum.bitBash.flips < 1) ghFail++;
    if (sum.regSummary.totalOps < 2 || sum.regSummary.totalRegs !== 10) ghFail++;
  } catch (e) {
    console.log('hub_economy runtime error:', e);
    ghFail++;
  } finally {
    globalThis.localStorage = prevLS;
  }
  if (ghFail) { console.log('unified_games_hub failed:', ghFail); fail++; } else console.log('unified_games_hub ok');
}

console.log(fail ? 'SMOKE FAIL' : 'smoke ok'); process.exit(fail ? 1 : 0);
