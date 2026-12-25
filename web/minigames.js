// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Five optional bonus mini games (#11-#15): Odometer, Shifting, Fetch-Decode-Execute,
// Registers vs Memory (lw/sw shelf), and Machine-code builder.
// All game state lives in C (core/mini_games.c); this file is a thin tap-only view.

import {
  addRobotCalm, earnSharedBytes, recordMastery, reportAsmPuzzleSolved,
} from './hub_economy.js?v=20261225.298';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const hex8 = (v) => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
const hex2 = (v) => '0x' + (v & 255).toString(16).toUpperCase().padStart(2, '0');
const bin8 = (v) => (v & 255).toString(2).padStart(8, '0').replace(/(.{4})(?=.)/g, '$1 ');

const GAMES = [
  { id: 'odo',   label: 'Odometer',    sub: 'Overflow & signed' },
  { id: 'shift', label: 'Shifting',    sub: 'slli doubles' },
  { id: 'fde',   label: 'F · D · E',   sub: 'CPU cycle' },
  { id: 'shelf', label: 'lw / sw',     sub: 'Regs vs RAM' },
  { id: 'mc',    label: 'Bit Builder', sub: '32-bit word' },
];

export function createMiniGames({ C, ex, root, sfx }) {
  let cur = 'odo';
  let odoCh = 0, shiftCh = 0, fdeCh = 0, shelfCh = 0, mcCh = 0;
  let shelfSelReg = 1, shelfSelSlot = 0;
  let hintOpen = false;
  let msg = '';
  const awardedInSession = new Set();

  function awardMicroDone(id, chIdx) {
    const k = `${id}:${chIdx}`;
    if (awardedInSession.has(k)) return '';
    awardedInSession.add(k);
    if (id === 'odo') {
      addRobotCalm(8, 'mg_odo', 'Odometer Wrap Calm');
      recordMastery('binary_bits', 12, { gameId: 'mg_odo', subskill: 'twos_comp_wrap', clear: true });
      return ' · 😌 +8 Calm · +12 Binary Mastery';
    }
    if (id === 'shift') {
      addRobotCalm(8, 'mg_shift', 'Bit Shift Calm');
      recordMastery('bitwise_ops', 12, { gameId: 'mg_shift', subskill: 'slli_srli_slide', clear: true });
      return ' · 😌 +8 Calm · +12 Bitwise Mastery';
    }
    if (id === 'fde') {
      reportAsmPuzzleSolved('mg_fde', `ch_${chIdx}`);
      const r = earnSharedBytes(15, 'mg_fde', { idempotencyKey: `mg_fde:${chIdx}`, clear: true, label: `F·D·E Cycle #${chIdx + 1} (+15 B)` });
      recordMastery('pipeline_hw', 16, { gameId: 'mg_fde', subskill: 'fetch_decode_exec', clear: true });
      return r.awarded > 0 ? ` · +${r.awarded} Shared B` : ' · +16 Pipeline Mastery';
    }
    if (id === 'shelf') {
      reportAsmPuzzleSolved('mg_shelf', `ch_${chIdx}`);
      const r = earnSharedBytes(15, 'mg_shelf', { idempotencyKey: `mg_shelf:${chIdx}`, clear: true, label: `lw/sw Shelf #${chIdx + 1} (+15 B)` });
      recordMastery('memory_ptrs', 16, { gameId: 'mg_shelf', subskill: 'lw_sw_shelf', clear: true });
      return r.awarded > 0 ? ` · +${r.awarded} Shared B` : ' · +16 Memory Mastery';
    }
    if (id === 'mc') {
      reportAsmPuzzleSolved('mg_mc', `ch_${chIdx}`);
      const r = earnSharedBytes(20, 'mg_mc', { idempotencyKey: `mg_mc:${chIdx}`, clear: true, label: `32-bit Word #${chIdx + 1} (+20 B)` });
      recordMastery('binary_bits', 16, { gameId: 'mg_mc', subskill: 'rv32i_word_encode', clear: true });
      recordMastery('pipeline_hw', 10, { gameId: 'mg_mc', subskill: 'instr_fields' });
      return r.awarded > 0 ? ` · +${r.awarded} Shared B` : ' · +26 Encoding Mastery';
    }
    return '';
  }

  const nav = h('div', 'mg-nav');
  const navBtns = {};
  for (const g of GAMES) {
    const b = h('button', 'mg-tab'); b.type = 'button';
    b.append(h('b', null, g.label), h('small', null, g.sub));
    b.addEventListener('click', () => open(g.id));
    nav.append(b);
    navBtns[g.id] = b;
  }
  const body = h('div', 'mg-body');
  root.replaceChildren(nav, body);

  function mkBtn(label, fn, cls = 'btn') {
    const b = h('button', cls, label); b.type = 'button';
    b.addEventListener('click', () => { fn(); sfx.drain(); render(); });
    return b;
  }

  function startCurrent() {
    hintOpen = false; msg = '';
    if (cur === 'odo') ex.odo_start(odoCh);
    else if (cur === 'shift') ex.shift_start(shiftCh);
    else if (cur === 'fde') ex.fde_start(fdeCh);
    else if (cur === 'shelf') ex.shelf_start(shelfCh);
    else if (cur === 'mc') ex.mc_start(mcCh);
  }

  function open(id) {
    cur = id;
    startCurrent();
    render();
  }

  function challengeBar(count, activeIdx, onPick) {
    const bar = h('div', 'mg-chbar');
    bar.append(h('span', 'dim small', 'Challenge'));
    for (let i = 0; i < count; i++) {
      const b = h('button', 'mg-ch' + (i === activeIdx ? ' on' : ''), String(i + 1));
      b.type = 'button';
      b.addEventListener('click', () => { onPick(i); startCurrent(); sfx.drain(); render(); });
      bar.append(b);
    }
    return bar;
  }

  function hintBlock(text) {
    const d = h('details', 'hint');
    d.open = hintOpen;
    d.append(h('summary', null, 'Hint (always free)'), h('p', null, text));
    d.addEventListener('toggle', () => { hintOpen = d.open; });
    return d;
  }

  // ---------- #11 Odometer ----------
  function renderOdo() {
    const titles = [
      'Roll the 8-bit unsigned odometer past 255 to wrap to 0.',
      'In signed two\'s complement, dial the wheel down to −5.',
      'Reach 127, then add 1 to watch signed overflow flip to −128.',
      'Flip bits directly to build −1 (all eight bits 1 = 255 / −1).',
    ];
    const hints = [
      '250 + 6 = 256, which wraps an 8-bit wheel back to 0.',
      '0 − 5 wraps around to 251 unsigned, which is −5 in signed two\'s complement.',
      'Add +10 and +1 until you hit 127, then tap +1 to see bit 7 (the −128 sign bit) turn on.',
      'Turn on all 8 bits (128+64+32+16+8+4+2+1 = 255 = −1 signed).',
    ];
    const v = ex.odo_value(), sv = ex.odo_signed(), done = !!ex.odo_done();
    const card = h('div', 'mg-pane');
    card.append(challengeBar(4, odoCh, (i) => { odoCh = i; }));
    card.append(h('p', 'goal', titles[odoCh]));

    const wheels = h('div', 'odo-wheels');
    const uBox = h('div', 'odo-box');
    uBox.append(h('span', 'dim small', 'Unsigned (0..255)'), h('b', 'odo-num mono', String(v)), h('span', 'dim mono small', hex2(v)));
    const sBox = h('div', 'odo-box');
    sBox.append(h('span', 'dim small', 'Signed (−128..127)'), h('b', 'odo-num mono', String(sv)), h('span', 'dim mono small', 'bit 7 = −128'));
    wheels.append(uBox, sBox);
    card.append(wheels);

    // 8 interactive bit switches
    const bitsRow = h('div', 'mg-bits');
    for (let b = 7; b >= 0; b--) {
      const on = !!((v >> b) & 1);
      const sw = h('button', 'mg-bit' + (on ? ' on' : '') + (b === 7 ? ' sign' : ''));
      sw.type = 'button';
      sw.append(h('span', 'mono small', b === 7 ? '±128' : String(1 << b)), h('b', 'mono', on ? '1' : '0'));
      sw.addEventListener('click', () => { ex.odo_toggle(b); sfx.drain(); render(); });
      bitsRow.append(sw);
    }
    card.append(bitsRow);

    const ctl = h('div', 'mg-row');
    ctl.append(
      mkBtn('−10', () => { const w = ex.odo_add(-10); if (w) msg = 'Wrapped around!'; }),
      mkBtn('−1',  () => { const w = ex.odo_add(-1);  if (w) msg = 'Wrapped around!'; }),
      mkBtn('+1',  () => { const w = ex.odo_add(1);   if (w) msg = 'Wrapped around! 8 bits rolled over.'; }),
      mkBtn('+10', () => { const w = ex.odo_add(10);  if (w) msg = 'Wrapped around!'; }),
    );
    card.append(ctl);
    if (done) {
      const note = awardMicroDone('odo', odoCh);
      card.append(h('p', 'status good', '✓ Goal reached! That is how 8-bit overflow & two\'s complement work.' + note));
    }
    else if (msg) card.append(h('p', 'status', msg));
    card.append(hintBlock(hints[odoCh]));
    body.replaceChildren(card);
  }

  // ---------- #12 Shifting ----------
  function renderShift() {
    const val = ex.shift_value(), target = ex.shift_target(), slides = ex.shift_slides(), par = ex.shift_par(), lost = ex.shift_lost(), done = !!ex.shift_done();
    const hints = [
      'Every left shift (slli by 1) doubles the number: 5 → 10 → 20 → 40 (3 shifts).',
      'Right shift (srli by 1) halves the number and drops the rightmost bit: 48 → 24 → 12 → 6.',
      'Shift 3 left twice to get 12, then tap "+ start" (add original 3) to reach 15, or shift to 24.',
      'Shift left to double, or right to halve. Watch bits fall off the edge when they slide past bit 7 or bit 0!',
    ];
    const card = h('div', 'mg-pane');
    card.append(challengeBar(4, shiftCh, (i) => { shiftCh = i; }));
    card.append(h('p', 'goal', 'Slide the bits to turn the value into ' + target + ' (par: ' + par + ' slides).'));

    const readout = h('div', 'mg-stat');
    readout.append(
      h('span', 'mono', 'Now: ' + val),
      h('span', 'mono', 'Target: ' + target),
      h('span', 'dim mono small', 'Slides: ' + slides),
    );
    card.append(readout);

    const strip = h('div', 'mg-bits');
    for (let b = 7; b >= 0; b--) {
      const on = !!((val >> b) & 1);
      const cell = h('div', 'mg-bit static' + (on ? ' on' : ''));
      cell.append(h('span', 'mono small', String(1 << b)), h('b', 'mono', on ? '1' : '0'));
      strip.append(cell);
    }
    card.append(strip);

    const ctl = h('div', 'mg-row');
    ctl.append(
      mkBtn('≪ slli (×2)', () => { ex.shift_step(1); }),
      mkBtn('≫ srli (÷2)', () => { ex.shift_step(-1); }),
      mkBtn('+ start', () => { ex.shift_add_start(); }, 'btn ghost'),
      mkBtn('Reset', () => { ex.shift_start(shiftCh); }, 'btn ghost'),
    );
    card.append(ctl);
    if (done) {
      const note = awardMicroDone('shift', shiftCh);
      card.append(h('p', 'status good', '✓ Reached ' + target + ' in ' + slides + ' slide' + (slides === 1 ? '' : 's') + '!' + note));
    }
    else if (lost) card.append(h('p', 'status', 'A 1-bit slid off the end and was lost!'));
    card.append(hintBlock(hints[shiftCh % hints.length]));
    body.replaceChildren(card);
  }

  // ---------- #13 Fetch · Decode · Execute ----------
  function renderFde() {
    const pc = ex.fde_pc(), phase = ex.fde_phase(), done = !!ex.fde_done(), nlines = ex.fde_nlines();
    const card = h('div', 'mg-pane');
    card.append(challengeBar(3, fdeCh, (i) => { fdeCh = i; }));
    card.append(h('p', 'goal', 'Run the CPU conveyor belt by tapping Fetch → Decode → Execute for each instruction.'));

    // Instruction list with PC pointer
    const list = h('ol', 'fde-list');
    for (let i = 0; i < nlines; i++) {
      const li = h('li', 'fde-line mono' + (!done && pc === i * 4 ? ' cur' : ''));
      li.append(h('span', 'dim small', '0x' + (i * 4).toString(16).padStart(2, '0')), h('span', null, C.s('fde_line_text', i)));
      list.append(li);
    }
    card.append(list);

    // 3 big station buttons
    const stations = ['1 · Fetch', '2 · Decode', '3 · Execute'];
    const row = h('div', 'mg-row3');
    stations.forEach((label, idx) => {
      const b = mkBtn(label, () => {
        const ok = ex.fde_tap(idx);
        msg = ok ? ['Fetched instruction at PC ' + pc, 'Decoded opcode & operands', 'Executed & updated PC!'][idx] : 'Tap ' + stations[phase] + ' next!';
      }, 'btn' + (!done && idx === phase ? '' : ' ghost'));
      b.disabled = done;
      row.append(b);
    });
    card.append(row);

    const regs = h('div', 'mg-stat mono');
    regs.append(
      h('span', null, 'PC = ' + pc),
      h('span', null, 'x1 = ' + ex.fde_reg(1)),
      h('span', null, 'x2 = ' + ex.fde_reg(2)),
      h('span', null, 'x3 = ' + ex.fde_reg(3)),
    );
    card.append(regs);

    if (done) {
      const note = awardMicroDone('fde', fdeCh);
      card.append(h('p', 'status good', '✓ Program finished in ' + ex.fde_steps() + ' ticks!' + note), mkBtn('Play again', () => ex.fde_start(fdeCh), 'btn wide'));
    }
    else if (msg) card.append(h('p', 'status', msg));
    card.append(hintBlock('Every CPU repeats the same 3-beat rhythm: Fetch the word at PC, Decode what it means, Execute it and advance PC.'));
    body.replaceChildren(card);
  }

  // ---------- #14 Registers vs Memory (lw / sw shelf) ----------
  function renderShelf() {
    const goals = [
      'Store x1 (7) onto RAM shelf slot 3 (sw), then load it into x2 (lw).',
      'Swap RAM slot 0 (10) and slot 1 (20) using your fast registers.',
      'Load RAM slots 0..3 (3, 5, 7, 9) and add them all into x1 (= 24).',
    ];
    const hints = [
      'Pick x1 and slot 3, tap sw (store). Then pick x2 and slot 3, tap lw (load).',
      'lw x1 from slot 0, lw x2 from slot 1, sw x2 to slot 0, sw x1 to slot 1.',
      'Load slot 0 into x1, then for slots 1, 2, 3: load into x2 and tap "x1 ← x1 + x2".',
    ];
    const done = !!ex.shelf_done(), cost = ex.shelf_cost();
    const card = h('div', 'mg-pane');
    card.append(challengeBar(3, shelfCh, (i) => { shelfCh = i; }));
    card.append(h('p', 'goal', goals[shelfCh]));

    // Workbench (registers, 1 cycle)
    const wb = h('div', 'shelf-group');
    wb.append(h('div', 'dim small', 'Workbench · Registers (1 cycle) — tap to select'));
    const rRow = h('div', 'mg-row4');
    for (let r = 1; r <= 3; r++) {
      const b = h('button', 'shelf-box' + (shelfSelReg === r ? ' on' : '')); b.type = 'button';
      b.append(h('span', 'mono small', 'x' + r), h('b', 'mono', String(ex.shelf_reg(r))));
      b.addEventListener('click', () => { shelfSelReg = r; render(); });
      rRow.append(b);
    }
    wb.append(rRow);
    card.append(wb);

    // Shelf (RAM, 5 cycles)
    const sh = h('div', 'shelf-group');
    sh.append(h('div', 'dim small', 'Memory Shelf · RAM (5 cycles) — tap slot to select'));
    const mRow = h('div', 'mg-row4');
    for (let s = 0; s < 4; s++) {
      const b = h('button', 'shelf-box mem' + (shelfSelSlot === s ? ' on' : '')); b.type = 'button';
      b.append(h('span', 'mono small', 'M[' + s + ']'), h('b', 'mono', String(ex.shelf_mem(s))));
      b.addEventListener('click', () => { shelfSelSlot = s; render(); });
      mRow.append(b);
    }
    sh.append(mRow);
    card.append(sh);

    const ctl = h('div', 'mg-row');
    ctl.append(
      mkBtn('sw x' + shelfSelReg + ' → M[' + shelfSelSlot + ']', () => { ex.shelf_sw(shelfSelReg, shelfSelSlot); }),
      mkBtn('lw x' + shelfSelReg + ' ← M[' + shelfSelSlot + ']', () => { ex.shelf_lw(shelfSelReg, shelfSelSlot); }),
      mkBtn('x1 ← x1 + x2', () => { ex.shelf_add(1, 1, 2); }, 'btn ghost'),
      mkBtn('Reset', () => { ex.shelf_start(shelfCh); }, 'btn ghost'),
    );
    card.append(ctl);
    card.append(h('p', 'dim mono small', 'Total cycles spent: ' + cost + ' (register ops = 1, RAM lw/sw = 5)'));
    if (done) {
      const note = awardMicroDone('shelf', shelfCh);
      card.append(h('p', 'status good', '✓ Shelf challenge complete in ' + cost + ' cycles!' + note));
    }
    card.append(hintBlock(hints[shelfCh]));
    body.replaceChildren(card);
  }

  // ---------- #15 Machine-code builder ----------
  function renderMc() {
    const word = ex.mc_word(), target = ex.mc_target(), done = !!ex.mc_done(), isR = !!ex.mc_is_r_type();
    const prompts = [
      'Encode: addi x1, x0, 5   (opcode=0x13, rd=1, funct3=0, rs1=0, imm=5)',
      'Encode: addi x2, x1, 3   (opcode=0x13, rd=2, funct3=0, rs1=1, imm=3)',
      'Encode: add  x3, x1, x2  (opcode=0x33, rd=3, funct3=0, rs1=1, rs2=2)',
    ];
    const card = h('div', 'mg-pane');
    card.append(challengeBar(3, mcCh, (i) => { mcCh = i; }));
    card.append(h('p', 'goal', prompts[mcCh % prompts.length]));

    const strip = h('div', 'mc-word mono');
    strip.append(h('span', null, 'Built: ' + hex8(word)), h('span', 'dim', 'Target: ' + hex8(target)));
    card.append(strip);

    // 32-bit colour-coded field preview
    const bitsStr = (word >>> 0).toString(2).padStart(32, '0');
    const fields = isR
      ? [['funct7', bitsStr.slice(0, 7), 'f-imm'], ['rs2', bitsStr.slice(7, 12), 'f-rs2'], ['rs1', bitsStr.slice(12, 17), 'f-rs1'], ['f3', bitsStr.slice(17, 20), 'f-f3'], ['rd', bitsStr.slice(20, 25), 'f-rd'], ['opcode', bitsStr.slice(25, 32), 'f-op']]
      : [['imm[11:0]', bitsStr.slice(0, 12), 'f-imm'], ['rs1', bitsStr.slice(12, 17), 'f-rs1'], ['f3', bitsStr.slice(17, 20), 'f-f3'], ['rd', bitsStr.slice(20, 25), 'f-rd'], ['opcode', bitsStr.slice(25, 32), 'f-op']];
    const fRow = h('div', 'mc-fields');
    for (const [name, bits, cls] of fields) {
      const box = h('div', 'mc-f ' + cls);
      box.append(h('span', 'small', name), h('b', 'mono', bits));
      fRow.append(box);
    }
    card.append(fRow);

    // Tap controls for each field
    const pick = (label, fieldId, choices) => {
      const row = h('div', 'mc-pick');
      row.append(h('span', 'dim small mono', label));
      for (const [txt, val] of choices) {
        row.append(mkBtn(txt, () => { ex.mc_set(fieldId, val); }, 'btn ghost small'));
      }
      return row;
    };
    card.append(
      pick('opcode', 0, [['0x13 (addi)', 0x13], ['0x33 (add)', 0x33]]),
      pick('rd',     1, [['x0', 0], ['x1', 1], ['x2', 2], ['x3', 3]]),
      pick('funct3', 2, [['0 (add/addi)', 0], ['7 (and)', 7]]),
      pick('rs1',    3, [['x0', 0], ['x1', 1], ['x2', 2]]),
      isR
        ? pick('rs2', 4, [['x0', 0], ['x1', 1], ['x2', 2], ['x3', 3]])
        : pick('imm', 4, [['0', 0], ['1', 1], ['3', 3], ['5', 5], ['7', 7]]),
    );

    if (done) {
      const note = awardMicroDone('mc', mcCh);
      card.append(h('p', 'status good', '✓ Exact 32-bit machine word ' + hex8(word) + '!' + note));
    }
    card.append(hintBlock('RISC-V packs every instruction into 32 bits: opcode in bits 0..6, rd in 7..11, funct3 in 12..14, rs1 in 15..19, and imm or rs2+funct7 in bits 20..31.'));
    body.replaceChildren(card);
  }

  function render() {
    for (const g of GAMES) navBtns[g.id].classList.toggle('on', g.id === cur);
    if (cur === 'odo') renderOdo();
    else if (cur === 'shift') renderShift();
    else if (cur === 'fde') renderFde();
    else if (cur === 'shelf') renderShelf();
    else if (cur === 'mc') renderMc();
  }

  return {
    show(id) { cur = id || cur; startCurrent(); render(); },
    open,
  };
}
