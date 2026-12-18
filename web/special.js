// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Interactive puzzle cards for Ch3 (Decoder/Encode/Illegal), Ch4 (Full Adder gates), Ch7 (Cache),
// plus extra debugger readouts for Ch5+ RAM, Ch6 SIMD vectors, and Ch8-9 MMIO/CSR peripherals.

import { mountAsmCanvas, ASM_UNIT } from './lib/asm_env.js?v=20261218.137';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const hex8 = (v) => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');

export const PK_CODE = 0, PK_ENCODE = 1, PK_DECODE = 2, PK_ILLEGAL = 3, PK_GATES = 4, PK_CACHE = 5;

const GATE_MAX = 8;
const GATE_OP_NAME = ['', 'XOR', 'AND', 'OR'];
const GATE_OP_ASM  = ['', 'xor', 'and', 'or'];
const WIRE_REGS = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 't0', 't1', 't2'];

function wireShort(idx) {
  if (idx === 0) return 'w0·A';
  if (idx === 1) return 'w1·B';
  if (idx === 2) return 'w2·Cin';
  return 'w' + idx;
}

function evalGateNetlist(gates, a, b, cin) {
  const w = [a & 1, b & 1, cin & 1];
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i];
    const x = w[g.in1] || 0;
    const y = w[g.in2] || 0;
    let out = 0;
    if (g.kind === 1) out = x ^ y;
    else if (g.kind === 2) out = x & y;
    else if (g.kind === 3) out = x | y;
    w.push(out & 1);
  }
  return w;
}

function buildGateAsm(gates, outSum, outCout) {
  const lines = [];
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i];
    const rd = WIRE_REGS[3 + i];
    const r1 = WIRE_REGS[g.in1];
    const r2 = WIRE_REGS[g.in2];
    lines.push(`${GATE_OP_ASM[g.kind]} ${rd}, ${r1}, ${r2}`);
  }
  const sumReg = WIRE_REGS[outSum] || 'a0';
  const coutReg = WIRE_REGS[outCout] || 'a0';
  lines.push(`slli t3, ${coutReg}, 1`);
  lines.push(`or t4, t3, ${sumReg}`);
  return lines.join('\n');
}

export function createSpecial({ C, ex, root, sfx, onCheck }) {
  let encFields = { op: 0x13, rd: 0, f3: 0, rs1: 0, imm: 0 };
  let decChoices = [0, 0, 0];
  let illChoice = 0;
  let gateIn1 = 0, gateIn2 = 1;
  let gates = [];
  let outSum = 0, outCout = 0;
  let sumPicked = false, coutPicked = false;
  let activeRow = 7; // Default to A=1, B=1, Cin=1 (Sum=1, Cout=1)
  let gateCanvasHost = null;
  let gateCanvas = null;
  let cacheState = { ways: 1, line: 4, pol: 1, wp: 0, pre: 0, tr: 0 };
  let manualSlots = [0, 0, 0, 0, 0, 0];

  function syncGatesToCore() {
    ex.gate_ui_reset();
    for (let i = 0; i < gates.length; i++) {
      ex.gate_ui_add(gates[i].kind, gates[i].in1, gates[i].in2);
    }
    const maxW = 2 + gates.length;
    if (gateIn1 > maxW) gateIn1 = 0;
    if (gateIn2 > maxW) gateIn2 = Math.min(1, maxW);
    if (outSum > maxW) outSum = maxW;
    if (outCout > maxW) outCout = maxW;
    ex.gate_ui_set_out(outSum, outCout);
  }

  function resetGates() {
    gates = [];
    gateIn1 = 0;
    gateIn2 = 1;
    outSum = 0;
    outCout = 0;
    sumPicked = false;
    coutPicked = false;
    activeRow = 7;
    syncGatesToCore();
  }

  function resetForPuzzle(p) {
    encFields = { op: 0x13, rd: 0, f3: 0, rs1: 0, imm: 0 };
    decChoices = [0, 0, 0];
    illChoice = 0;
    gates = [];
    gateIn1 = 0; gateIn2 = 1;
    outSum = 0; outCout = 0;
    sumPicked = false; coutPicked = false;
    activeRow = 7;
    cacheState = { ways: p === 54 ? 4 : 1, line: 4, pol: 1, wp: 0, pre: 0, tr: 0 };
    manualSlots = [0, 0, 0, 0, 0, 0];
  }

  function mkBtn(label, fn, cls = 'btn ghost small') {
    const b = h('button', cls, label); b.type = 'button';
    b.addEventListener('click', () => { fn(); sfx.drain(); render(); });
    return b;
  }

  function renderEncode() {
    const w = ((encFields.imm & 0xfff) << 20) | ((encFields.rs1 & 31) << 15) | ((encFields.f3 & 7) << 12) | ((encFields.rd & 31) << 7) | (encFields.op & 0x7f);
    ex.dec_set_word(w >>> 0);
    const wrap = h('div', 'spec-wrap');
    wrap.append(h('h2', null, '32-bit Instruction Encoder'));
    wrap.append(h('div', 'mc-word mono', 'Word: ' + hex8(w) + '   (target: addi x1, x0, 5)'));
    const pick = (label, key, opts) => {
      const row = h('div', 'mc-pick');
      row.append(h('span', 'dim small mono', label));
      for (const [txt, val] of opts) {
        row.append(mkBtn(txt, () => { encFields[key] = val; }, 'btn small' + (encFields[key] === val ? '' : ' ghost')));
      }
      return row;
    };
    wrap.append(
      pick('opcode', 'op',  [['0x13 (OP-IMM)', 0x13], ['0x33 (OP)', 0x33]]),
      pick('rd',     'rd',  [['x0', 0], ['x1', 1], ['x2', 2], ['x3', 3]]),
      pick('funct3', 'f3',  [['0 (addi)', 0], ['7 (andi)', 7]]),
      pick('rs1',    'rs1', [['x0', 0], ['x1', 1], ['x2', 2]]),
      pick('imm',    'imm', [['0', 0], ['3', 3], ['5', 5], ['7', 7]]),
      mkBtn('Check Encoding ✓', () => onCheck(), 'btn wide'),
    );
    root.replaceChildren(wrap);
  }

  function renderDecode() {
    const wrap = h('div', 'spec-wrap');
    wrap.append(h('h2', null, 'Decode 3 Machine Words'));
    const opts = [
      ['0x00500093', ['li x2, 5', 'addi x1, x0, 5', 'add x1, x0, x5', 'sub x1, x0, x5']],
      ['0x002081B3', ['sub x3, x1, x2', 'addi x3, x1, 2', 'add x3, x1, x2', 'xor x3, x1, x2']],
      ['0x40208133', ['add x2, x1, x2', 'addi x2, x1, -2', 'or x2, x1, x2', 'sub x2, x1, x2']],
    ];
    opts.forEach(([wordHex, choices], idx) => {
      const grp = h('div', 'spec-choices');
      grp.append(h('b', 'mono', 'Word ' + (idx + 1) + ': ' + wordHex));
      const row = h('div', 'mg-row');
      choices.forEach((label, ci) => {
        row.append(mkBtn(label, () => { decChoices[idx] = ci; ex.dec_set_choice(idx, ci); }, 'spec-opt mono' + (decChoices[idx] === ci ? ' on' : '')));
      });
      grp.append(row);
      wrap.append(grp);
    });
    wrap.append(mkBtn('Check Decodings ✓', () => onCheck(), 'btn wide'));
    root.replaceChildren(wrap);
  }

  function renderIllegal() {
    const wrap = h('div', 'spec-wrap');
    wrap.append(h('h2', null, 'Spot the Illegal Word'));
    const words = [
      ['Word A · 0x00500093', 'opcode 0010011 (addi x1, x0, 5)'],
      ['Word B · 0x002081B3', 'opcode 0110011 (add x3, x1, x2)'],
      ['Word C · 0x00000000', 'opcode 0000000 (all zeros)'],
      ['Word D · 0x40208133', 'opcode 0110011 (sub x2, x1, x2)'],
    ];
    const list = h('div', 'spec-choices');
    words.forEach(([title, sub], idx) => {
      const b = h('button', 'spec-opt' + (illChoice === idx ? ' on' : '')); b.type = 'button';
      b.append(h('b', 'mono', title), h('div', 'dim small', sub));
      b.addEventListener('click', () => { illChoice = idx; ex.dec_set_choice(0, idx); sfx.drain(); render(); });
      list.append(b);
    });
    wrap.append(list, mkBtn('Check Choice ✓', () => onCheck(), 'btn wide'));
    root.replaceChildren(wrap);
  }

  function renderGates() {
    syncGatesToCore();
    const ng = gates.length;
    const totalWires = 3 + ng;
    const okCore = !!ex.gate_ui_eval();

    // Evaluate all 8 truth-table rows in human-readable binary order (000 .. 111)
    const rows = [];
    let passCount = 0;
    for (let r = 0; r < 8; r++) {
      const A = (r >> 2) & 1;
      const B = (r >> 1) & 1;
      const Cin = r & 1;
      const w = evalGateNetlist(gates, A, B, Cin);
      const wantSum = (A + B + Cin) & 1;
      const wantCout = ((A + B + Cin) >> 1) & 1;
      const gotSum = w[outSum] || 0;
      const gotCout = w[outCout] || 0;
      const pass = gotSum === wantSum && gotCout === wantCout;
      if (pass) passCount++;
      rows.push({ r, A, B, Cin, w, wantSum, wantCout, gotSum, gotCout, pass });
    }

    const sel = rows[activeRow] || rows[0];
    const wrap = h('div', 'spec-wrap ga-bench');

    // 1. Header bar with live pass count
    const hdr = h('div', 'ga-hdr');
    hdr.append(h('h2', null, '1-Bit Full Adder Gate Bench'));
    const statusCls = 'ga-pill mono' + (passCount === 8 && okCore ? ' ok' : '');
    hdr.append(h('span', statusCls, `${ng}/${GATE_MAX} gates · ${passCount}/8 rows ${passCount === 8 ? 'PASS ✓' : ''}`));
    wrap.append(hdr);

    wrap.append(h('p', 'dim small ga-sub',
      'Fixed inputs: w0 = A, w1 = B, w2 = Cin. Each gate outputs the next wire (w3, w4, …). Click any truth-table row to probe live wires in the WASM canvas.'));

    // 2. Dark IDE Netlist Panel (shows every wired gate + live bit value for selected row)
    const netBox = h('div', 'ga-netlist');
    const netBar = h('div', 'ga-netbar mono');
    netBar.append(h('span', 'ga-netfile', `netlist.gates  ·  probing A=${sel.A} B=${sel.B} Cin=${sel.Cin}`));
    const netActs = h('div', 'ga-netacts');
    const undoBtn = mkBtn('Undo', () => {
      if (gates.length > 0) {
        gates.pop();
        syncGatesToCore();
      }
    }, 'btn ghost small ga-mini');
    undoBtn.disabled = ng === 0;
    const clrBtn = mkBtn('Clear', () => resetGates(), 'btn danger small ga-mini');
    clrBtn.disabled = ng === 0;
    netActs.append(undoBtn, clrBtn);
    netBar.append(netActs);
    netBox.append(netBar);

    const netBody = h('div', 'ga-netbody mono');
    const inLabels = [
      ['w0', 'a0', 'Input A', sel.w[0]],
      ['w1', 'a1', 'Input B', sel.w[1]],
      ['w2', 'a2', 'Input Cin', sel.w[2]],
    ];
    inLabels.forEach(([wn, rn, desc, bit], idx) => {
      const row = h('div', 'ga-netline is-in');
      row.append(
        h('span', 'ga-ln', wn),
        h('span', 'ga-expr', `${desc}  (${rn})`),
      );
      if (outSum === idx) row.append(h('span', 'ga-tag sum', 'Sum'));
      if (outCout === idx) row.append(h('span', 'ga-tag cout', 'Cout'));
      row.append(h('span', 'ga-bit' + (bit ? ' hi' : ''), String(bit)));
      netBody.append(row);
    });

    if (ng === 0) {
      netBody.append(h('div', 'ga-empty', '# No gates wired yet — choose in1 & in2 below and click + XOR, + AND, or + OR to create w3'));
    } else {
      gates.forEach((g, idx) => {
        const wn = 3 + idx;
        const bit = sel.w[wn] || 0;
        const row = h('div', 'ga-netline');
        row.append(
          h('span', 'ga-ln', 'w' + wn),
          h('span', 'ga-expr', `${wireShort(g.in1)} ${GATE_OP_NAME[g.kind]} ${wireShort(g.in2)}  (${WIRE_REGS[wn]})`),
        );
        if (outSum === wn) row.append(h('span', 'ga-tag sum', 'Sum'));
        if (outCout === wn) row.append(h('span', 'ga-tag cout', 'Cout'));
        row.append(h('span', 'ga-bit' + (bit ? ' hi' : ''), String(bit)));
        netBody.append(row);
      });
    }
    netBox.append(netBody);
    wrap.append(netBox);

    // 3. Gate Builder: pick in1, in2, then add XOR / AND / OR
    const builder = h('div', 'ga-section');
    const nextWireLabel = ng < GATE_MAX ? `Add next gate → w${3 + ng}` : `Gate limit reached (${GATE_MAX}/${GATE_MAX})`;
    builder.append(h('div', 'ga-sec-title mono', nextWireLabel));

    const p1 = h('div', 'mc-pick');
    p1.append(h('span', 'dim small mono ga-lbl', 'in1'));
    for (let i = 0; i < totalWires; i++) {
      p1.append(mkBtn(wireShort(i), () => { gateIn1 = i; }, 'btn small' + (gateIn1 === i ? '' : ' ghost')));
    }
    const p2 = h('div', 'mc-pick');
    p2.append(h('span', 'dim small mono ga-lbl', 'in2'));
    for (let i = 0; i < totalWires; i++) {
      p2.append(mkBtn(wireShort(i), () => { gateIn2 = i; }, 'btn small' + (gateIn2 === i ? '' : ' ghost')));
    }
    builder.append(p1, p2);

    const addGate = (kind) => {
      if (gates.length >= GATE_MAX) return;
      gates.push({ kind, in1: gateIn1, in2: gateIn2 });
      const newW = 2 + gates.length;
      if (!sumPicked) {
        if (gates.length <= 2) outSum = newW;
      }
      if (!coutPicked) {
        outCout = newW;
      }
      syncGatesToCore();
    };

    const addRow = h('div', 'mg-row3');
    const bXor = mkBtn(`+ XOR (${wireShort(gateIn1)} ^ ${wireShort(gateIn2)})`, () => addGate(1), 'btn small');
    const bAnd = mkBtn(`+ AND (${wireShort(gateIn1)} & ${wireShort(gateIn2)})`, () => addGate(2), 'btn small');
    const bOr  = mkBtn(`+ OR (${wireShort(gateIn1)} | ${wireShort(gateIn2)})`,  () => addGate(3), 'btn small');
    if (ng >= GATE_MAX) { bXor.disabled = true; bAnd.disabled = true; bOr.disabled = true; }
    addRow.append(bXor, bAnd, bOr);
    builder.append(addRow);
    wrap.append(builder);

    // 4. Explicit Sum & Cout output wire selectors
    const outSec = h('div', 'ga-section');
    outSec.append(h('div', 'ga-sec-title mono', 'Output wires (which wires drive Sum and Cout?)'));
    const pSum = h('div', 'mc-pick');
    pSum.append(h('span', 'dim small mono ga-lbl', 'Sum →'));
    for (let i = 0; i < totalWires; i++) {
      pSum.append(mkBtn(wireShort(i), () => { outSum = i; sumPicked = true; syncGatesToCore(); }, 'btn small' + (outSum === i ? '' : ' ghost')));
    }
    const pCout = h('div', 'mc-pick');
    pCout.append(h('span', 'dim small mono ga-lbl', 'Cout →'));
    for (let i = 0; i < totalWires; i++) {
      pCout.append(mkBtn(wireShort(i), () => { outCout = i; coutPicked = true; syncGatesToCore(); }, 'btn small' + (outCout === i ? '' : ' ghost')));
    }
    outSec.append(pSum, pCout);
    wrap.append(outSec);

    // 5. Live 8-Row Truth Table (clickable to probe any row in WASM canvas)
    const ttSec = h('div', 'ga-section');
    ttSec.append(h('div', 'ga-sec-title mono', 'Live 8-Row Truth Table (click any row to trace in WASM)'));
    const tbl = h('table', 'ga-tt mono');
    const thead = h('thead');
    const htr = h('tr');
    ['A', 'B', 'Cin', 'Want (Cout,Sum)', 'Yours (Cout,Sum)', 'Row'].forEach((t) => htr.append(h('th', null, t)));
    thead.append(htr);
    tbl.append(thead);

    const tbody = h('tbody');
    rows.forEach((row) => {
      const tr = h('tr', (row.pass ? 'is-ok' : 'is-bad') + (row.r === activeRow ? ' is-sel' : ''));
      tr.append(
        h('td', null, String(row.A)),
        h('td', null, String(row.B)),
        h('td', null, String(row.Cin)),
        h('td', null, `${row.wantCout}${row.wantSum}`),
        h('td', null, `${row.gotCout}${row.gotSum}`),
        h('td', null, row.pass ? '✓' : '✗'),
      );
      tr.addEventListener('click', () => {
        activeRow = row.r;
        sfx.drain();
        render();
      });
      tbody.append(tr);
    });
    tbl.append(tbody);
    ttSec.append(tbl);
    wrap.append(ttSec);

    // 6. Standardised WASM Execution Canvas (web/asm_env.wasm)
    const wasmSec = h('div', 'ga-section');
    wasmSec.append(h('div', 'ga-sec-title mono',
      `WASM Bit-Diff & Gate Trace · Row A=${sel.A}, B=${sel.B}, Cin=${sel.Cin} → b1=Cout (${wireShort(outCout)}), b0=Sum (${wireShort(outSum)})`));
    if (!gateCanvasHost) {
      gateCanvasHost = h('div', 'ga-wasm-host');
      gateCanvas = mountAsmCanvas(gateCanvasHost);
    }
    wasmSec.append(gateCanvasHost);
    wrap.append(wasmSec);

    // 7. Single Primary Submit Button
    const submitLbl = passCount === 8 && okCore ? 'Submit Full Adder (8/8 PASS) ✓' : `Check Truth Table (${passCount}/8 passing)`;
    wrap.append(mkBtn(submitLbl, () => onCheck(), 'btn wide'));

    root.replaceChildren(wrap);

    // Sync WASM canvas after DOM attachment so ResizeObserver measures exact width
    if (gateCanvas) {
      const asmSource = buildGateAsm(gates, outSum, outCout);
      gateCanvas.sync({
        unitBits: ASM_UNIT.CRUMB,
        targetReg: 29, // t4 = (Cout << 1) | Sum
        badVal: 0,
        goodVal: (sel.wantCout << 1) | sel.wantSum,
        initRegs: [
          [10, sel.A],   // a0 = w0 (A)
          [11, sel.B],   // a1 = w1 (B)
          [12, sel.Cin], // a2 = w2 (Cin)
        ],
        source: asmSource,
        runSteps: 64,
      });
    }
  }

  function renderCache() {
    const p = ex.puzzle_index();
    const wrap = h('div', 'spec-wrap');
    wrap.append(h('h2', null, 'Cache Controller Bench'));
    const cyc = ex.cache_ui_run(), hits = ex.cache_ui_stat(0), misses = ex.cache_ui_stat(1);
    wrap.append(h('div', 'mg-stat mono', 'Cycles: ' + cyc + '  ·  Hits: ' + hits + '  ·  Misses: ' + misses));

    if (p === 52) {
      wrap.append(h('p', 'dim small', 'Trace: [0, 4, 0, 4, 8, 4]. Choose which cache slot (0 or 1) holds each miss:'));
      const row = h('div', 'mg-row3');
      [0, 4, 0, 4, 8, 4].forEach((addr, step) => {
        row.append(mkBtn('#' + (step + 1) + ' @' + addr + ' → S' + manualSlots[step], () => {
          manualSlots[step] = manualSlots[step] ? 0 : 1;
          ex.cache_ui_manual(step, manualSlots[step]);
        }, 'btn small' + (manualSlots[step] ? '' : ' ghost')));
      });
      wrap.append(row);
    } else {
      const apply = () => ex.cache_ui_set(cacheState.ways, cacheState.line, cacheState.pol, cacheState.wp, cacheState.pre, cacheState.tr);
      const pick = (label, key, opts) => {
        const row = h('div', 'mc-pick');
        row.append(h('span', 'dim small mono', label));
        for (const [txt, val] of opts) {
          row.append(mkBtn(txt, () => { cacheState[key] = val; apply(); }, 'btn small' + (cacheState[key] === val ? '' : ' ghost')));
        }
        return row;
      };
      wrap.append(
        pick('Ways',        'ways', [['1-way (direct)', 1], ['2-way', 2], ['4-way (full)', 4]]),
        pick('Line size',   'line', [['4 B', 4], ['8 B', 8], ['16 B', 16]]),
        pick('Replacement', 'pol',  [['LRU', 0], ['FIFO', 1], ['Random', 2]]),
        pick('Write',       'wp',   [['Write-through', 0], ['Write-back', 1]]),
        pick('Prefetch',    'pre',  [['Off', 0], ['Next-line', 1]]),
        pick('Loop order',  'tr',   [['Column-major', 0], ['Row-major', 1]]),
      );
    }
    wrap.append(mkBtn('Test Cache Config ✓', () => onCheck(), 'btn wide'));
    root.replaceChildren(wrap);
  }

  function render() {
    const k = ex.puzzle_kind(ex.puzzle_index());
    if (k === PK_ENCODE) renderEncode();
    else if (k === PK_DECODE) renderDecode();
    else if (k === PK_ILLEGAL) renderIllegal();
    else if (k === PK_GATES) renderGates();
    else if (k === PK_CACHE) renderCache();
  }

  return { resetForPuzzle, render };
}

// ---------- Extra Debugger Panels (RAM for Ch5+, SIMD for Ch6, MMIO/CSR for Ch8-9) ----------
export function renderExtraDebug(ex, box, ch) {
  if (ch < 5 || ch === 7) { box.hidden = true; box.replaceChildren(); return; }
  box.hidden = false;
  const nodes = [];

  if (ch === 5 || ch === 6 || ch >= 8) {
    nodes.push(h('div', 'dim small mono', 'RAM (0x100 .. 0x11C)'));
    const grid = h('div', 'ram-grid');
    for (let a = 0x100; a < 0x120; a += 4) {
      const v = ex.mem_byte(a) | (ex.mem_byte(a + 1) << 8) | (ex.mem_byte(a + 2) << 16) | (ex.mem_byte(a + 3) << 24);
      const cell = h('div', 'ram-cell mono');
      cell.append(h('span', 'dim', '0x' + a.toString(16)), h('b', null, String(v | 0)));
      grid.append(cell);
    }
    nodes.push(grid);
  }

  if (ch === 6 || ch === 9) {
    nodes.push(h('div', 'dim small mono', 'SIMD Vector Registers (4 × 16-bit lanes)'));
    for (let v = 0; v < 4; v++) {
      const row = h('div', 'simd-row mono');
      row.append(h('b', 'dim', 'v' + v));
      for (let lane = 0; lane < 4; lane++) {
        row.append(h('span', 'simd-lane', String(ex.vreg_lane(v, lane))));
      }
      nodes.push(row);
    }
  }

  if (ch >= 8) {
    nodes.push(h('div', 'dim small mono', 'Peripherals & Interrupts (MMIO / CSR)'));
    const gpio = ex.mmio_gpio_out();
    const leds = h('div', 'mmio-leds');
    leds.append(h('span', 'dim small mono', 'LEDs:'));
    for (let b = 0; b < 4; b++) leds.append(h('span', 'led' + ((gpio >> b) & 1 ? ' on' : '')));
    leds.append(h('span', 'dim small mono', 'TIMG=' + ex.mmio_timer_cnt() + '  IRQ=' + ex.dbg_irq_fired()));
    nodes.push(leds);

    const txN = ex.mmio_uart_tx_len(), dacN = ex.mmio_dac_len();
    let txStr = '';
    for (let i = 0; i < txN; i++) txStr += String.fromCharCode(ex.mmio_uart_tx_byte(i));
    let dacStr = '';
    for (let i = 0; i < Math.min(4, dacN); i++) dacStr += (i ? ', ' : '') + ex.mmio_dac_sample(i);
    nodes.push(h('div', 'dim small mono', 'UART TX: "' + txStr + '"   DAC[' + dacN + ']: [' + dacStr + ']'));
  }

  box.replaceChildren(...nodes);
}
