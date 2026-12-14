// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Interactive puzzle cards for Ch3 (Decoder/Encode/Illegal), Ch4 (Full Adder gates), Ch7 (Cache),
// plus extra debugger readouts for Ch5+ RAM, Ch6 SIMD vectors, and Ch8-9 MMIO/CSR peripherals.

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const hex8 = (v) => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');

export const PK_CODE = 0, PK_ENCODE = 1, PK_DECODE = 2, PK_ILLEGAL = 3, PK_GATES = 4, PK_CACHE = 5;

export function createSpecial({ C, ex, root, sfx, onCheck }) {
  let encFields = { op: 0x13, rd: 0, f3: 0, rs1: 0, imm: 0 };
  let decChoices = [0, 0, 0];
  let illChoice = 0;
  let gateIn1 = 0, gateIn2 = 1;
  let cacheState = { ways: 1, line: 4, pol: 1, wp: 0, pre: 0, tr: 0 };
  let manualSlots = [0, 0, 0, 0, 0, 0];

  function resetForPuzzle(p) {
    encFields = { op: 0x13, rd: 0, f3: 0, rs1: 0, imm: 0 };
    decChoices = [0, 0, 0];
    illChoice = 0;
    gateIn1 = 0; gateIn2 = 1;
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
    const ng = ex.gate_ui_count();
    const ok = !!ex.gate_ui_eval();
    const wireNames = ['A (w0)', 'B (w1)', 'Cin (w2)'];
    for (let i = 0; i < ng; i++) wireNames.push('G' + i + ' (w' + (3 + i) + ')');

    const wrap = h('div', 'spec-wrap');
    wrap.append(h('h2', null, '1-Bit Full Adder Gate Bench'));
    wrap.append(h('p', 'dim small', 'Inputs: w0=A, w1=B, w2=Cin. Add XOR/AND/OR gates, then set Sum and Cout output wires. (' + ng + ' gates wired, truth table: ' + (ok ? 'PASS ✓' : 'incomplete') + ')'));

    const p1 = h('div', 'mc-pick'); p1.append(h('span', 'dim small mono', 'in1'));
    wireNames.forEach((n, i) => p1.append(mkBtn('w' + i, () => { gateIn1 = i; }, 'btn small' + (gateIn1 === i ? '' : ' ghost'))));
    const p2 = h('div', 'mc-pick'); p2.append(h('span', 'dim small mono', 'in2'));
    wireNames.forEach((n, i) => p2.append(mkBtn('w' + i, () => { gateIn2 = i; }, 'btn small' + (gateIn2 === i ? '' : ' ghost'))));
    wrap.append(p1, p2);

    const addRow = h('div', 'mg-row3');
    addRow.append(
      mkBtn('+ XOR', () => { ex.gate_ui_add(1, gateIn1, gateIn2); }, 'btn small'),
      mkBtn('+ AND', () => { ex.gate_ui_add(2, gateIn1, gateIn2); }, 'btn small'),
      mkBtn('+ OR',  () => { ex.gate_ui_add(3, gateIn1, gateIn2); }, 'btn small'),
    );
    wrap.append(addRow);

    if (ng >= 2) {
      const outRow = h('div', 'mg-row');
      outRow.append(
        mkBtn('Use w' + (3 + Math.min(1, ng - 1)) + ' & w' + (2 + ng) + ' as Sum/Cout', () => { ex.gate_ui_set_out(3 + Math.min(1, ng - 1), 2 + ng); }, 'btn ghost small'),
        mkBtn('Clear gates', () => { ex.gate_ui_reset(); gateIn1 = 0; gateIn2 = 1; }, 'btn danger small'),
      );
      wrap.append(outRow);
    } else {
      wrap.append(mkBtn('Clear gates', () => { ex.gate_ui_reset(); gateIn1 = 0; gateIn2 = 1; }, 'btn danger small'));
    }
    wrap.append(mkBtn('Test Truth Table ✓', () => onCheck(), 'btn wide'));
    root.replaceChildren(wrap);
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
