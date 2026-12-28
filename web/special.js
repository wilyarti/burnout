// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Interactive puzzle cards for Ch3 (Decoder/Encode/Illegal), Ch4 (Full Adder gates), Ch7 (Cache),
// plus extra debugger readouts for Ch5+ RAM, Ch6 SIMD vectors, and Ch8-9 MMIO/CSR peripherals.

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const hex8 = (v) => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');

export const PK_CODE = 0, PK_ENCODE = 1, PK_DECODE = 2, PK_ILLEGAL = 3, PK_GATES = 4, PK_CACHE = 5;

const GATE_MAX = 8;
const GATE_OP_NAME = ['', 'XOR', 'AND', 'OR'];

const GATE_CHALLENGES = [
  {
    id: 0,
    title: 'Lesson 1 · AND Gate Schematic',
    goal: 'Goal: Out = A · B   (1 only when BOTH A and B are 1)',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: A & B, want2: 0 }),
  },
  {
    id: 1,
    title: 'Lesson 2 · OR Gate Schematic',
    goal: 'Goal: Out = A + B   (1 when EITHER A or B is 1)',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: A | B, want2: 0 }),
  },
  {
    id: 2,
    title: 'Lesson 3 · XOR Gate Schematic',
    goal: 'Goal: Out = A ⊕ B   (1 when A and B DIFFER — 1-bit sum!)',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: A ^ B, want2: 0 }),
  },
  {
    id: 3,
    title: 'Lesson 4 · Half Adder Schematic',
    goal: 'Goal: Sum = A ⊕ B   ·   Cout = A · B   (adds A + B)',
    nInputs: 2, nOutputs: 2, out1: 'Sum', out2: 'Cout',
    evalWant: (A, B) => ({ want1: A ^ B, want2: A & B }),
  },
  {
    id: 4,
    title: 'Lesson 5 · 3-Bit Sum Schematic',
    goal: 'Goal: Sum = (A ⊕ B) ⊕ Cin   (chain two XOR gates)',
    nInputs: 3, nOutputs: 1, out1: 'Sum', out2: '',
    evalWant: (A, B, Cin) => ({ want1: (A + B + Cin) & 1, want2: 0 }),
  },
  {
    id: 5,
    title: 'Lesson 6 · Carry Out Schematic',
    goal: 'Goal: Cout = (A·B) + (Cin·(A⊕B))   (1 when ≥ 2 inputs are 1)',
    nInputs: 3, nOutputs: 1, out1: 'Cout', out2: '',
    evalWant: (A, B, Cin) => ({ want1: ((A + B + Cin) >> 1) & 1, want2: 0 }),
  },
  {
    id: 6,
    title: '1-Bit Full Adder Schematic',
    goal: 'Goal: Sum = A ⊕ B ⊕ Cin   ·   Cout = (A·B) + (Cin·(A⊕B))',
    nInputs: 3, nOutputs: 2, out1: 'Sum', out2: 'Cout',
    evalWant: (A, B, Cin) => ({ want1: (A + B + Cin) & 1, want2: ((A + B + Cin) >> 1) & 1 }),
  },
];

function wireShort(idx) {
  if (idx === 0) return 'A (w0)';
  if (idx === 1) return 'B (w1)';
  if (idx === 2) return 'Cin (w2)';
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

// ---------- HiDPI ANSI/IEEE Logic Gate Schematic Renderer ----------
function drawGateSymbol(ctx, kind, x, y, w, hh, fill, stroke) {
  const cy = y + hh / 2;
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (kind === 2) {
    // AND gate: flat left, semicircular right
    const r = hh / 2;
    const mid = x + w - r;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(mid, y);
    ctx.arc(mid, cy, r, -Math.PI / 2, Math.PI / 2, false);
    ctx.lineTo(x, y + hh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // OR / XOR gate: curved back, pointed nose
    const ox = kind === 1 ? x + 6 : x;
    const gw = kind === 1 ? w - 6 : w;
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.quadraticCurveTo(ox + gw * 0.55, y, ox + gw, cy);
    ctx.quadraticCurveTo(ox + gw * 0.55, y + hh, ox, y + hh);
    ctx.quadraticCurveTo(ox + gw * 0.24, cy, ox, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (kind === 1) {
      // XOR extra input arc
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + gw * 0.24, cy, x, y + hh);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawGateSchematic(canvas, state) {
  const { gates, outSum, outCout, sel, sumPassCount = 0, coutPassCount = 0, dark, chal = GATE_CHALLENGES[6] } = state;
  const nInputs = chal.nInputs || 3;
  const nOutputs = chal.nOutputs || 2;
  const totalRows = nInputs === 2 ? 4 : 8;
  const cssW = Math.max(320, Math.floor(canvas.clientWidth || 640));
  const ng = gates.length;

  // Topological depth per wire: inputs=0, gates=1+max(in1,in2)
  const depth = [0, 0, 0];
  for (let i = 0; i < ng; i++) {
    const g = gates[i];
    depth.push(1 + Math.max(depth[g.in1] || 0, depth[g.in2] || 0));
  }
  const maxGateDepth = ng > 0 ? Math.max(...depth.slice(3)) : 0;
  const outCol = maxGateDepth + 1;
  const cols = [];
  for (let d = 0; d <= maxGateDepth; d++) cols.push([]);
  cols[0] = nInputs === 2 ? [0, 1] : [0, 1, 2];
  for (let i = 0; i < ng; i++) cols[depth[3 + i]].push(3 + i);

  const maxRowsInCol = Math.max(3, ...cols.map((c) => c.length));
  const topPad = 28, botPad = 28;
  const cssH = Math.max(236, topPad + botPad + maxRowsInCol * 64);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  canvas.style.height = cssH + 'px';

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);

  // Palette (clean engineering schematic: crisp dark or crisp paper)
  const bg      = dark ? '#111620' : '#f8fafc';
  const gridCol = dark ? '#1b2333' : '#e2e8f0';
  const ink     = dark ? '#e2e8f0' : '#0f172a';
  const muted   = dark ? '#94a3b8' : '#64748b';
  const gateBg  = dark ? '#1b2436' : '#ffffff';
  const gateBd  = dark ? '#475569' : '#334155';
  const sigHi   = dark ? '#4ade80' : '#16a34a';
  const sigLo   = dark ? '#64748b' : '#94a3b8';
  const warnCol = dark ? '#fbbf24' : '#d97706';
  const errCol  = dark ? '#f87171' : '#dc2626';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  // Subtle schematic dot grid
  ctx.fillStyle = gridCol;
  for (let gx = 16; gx < cssW; gx += 20) {
    for (let gy = 16; gy < cssH; gy += 20) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  const padL = 12, padR = 12;
  const inBoxW = 62, inBoxH = 34;
  const outBoxW = 84, outBoxH = 38;
  const gateW = 54, gateH = 32;

  const leftX = padL;
  const rightX = cssW - padR - outBoxW;
  const midStart = leftX + inBoxW + 24;
  const midEnd = rightX - 24;

  // Compute pin positions for every wire (output anchor) and gate input anchors
  const wireOut = []; // { x, y, col }
  const gatePos = []; // { x, y, cy, col, in1x, in1y, in2x, in2y }
  const inputHits = []; // clickable A/B/Cin boxes

  // Column 0: A, B (, Cin) inputs
  const inNames = ['A', 'B', 'Cin'];
  const usableH = cssH - topPad - botPad;
  const inStep = usableH / nInputs;
  for (let i = 0; i < nInputs; i++) {
    const cy = topPad + inStep * (i + 0.5);
    const y = Math.round(cy - inBoxH / 2);
    wireOut[i] = { x: leftX + inBoxW, y: cy, col: 0 };
    inputHits.push({ idx: i, x: leftX, y, w: inBoxW, h: inBoxH });
  }

  // Gate columns 1..maxGateDepth
  for (let d = 1; d <= maxGateDepth; d++) {
    const list = cols[d];
    const frac = maxGateDepth === 1 ? 0.5 : (d - 0.5) / maxGateDepth;
    const gx = Math.round(midStart + frac * Math.max(24, midEnd - midStart - gateW));
    const step = usableH / Math.max(1, list.length);
    list.forEach((wIdx, rowIdx) => {
      const cy = topPad + step * (rowIdx + 0.5);
      const gy = Math.round(cy - gateH / 2);
      const g = gates[wIdx - 3];
      const inOff = g.kind === 2 ? 0 : (g.kind === 1 ? 3 : 6);
      gatePos[wIdx - 3] = {
        x: gx, y: gy, cy, col: d,
        in1x: gx + inOff, in1y: gy + gateH * 0.29,
        in2x: gx + inOff, in2y: gy + gateH * 0.71,
      };
      wireOut[wIdx] = { x: gx + gateW, y: cy, col: d };
    });
  }

  // Right column: 1 or 2 output terminals
  const outDefs = nOutputs === 1
    ? [{ label: chal.out1, wire: outSum, want: sel.want1, got: sel.got1, passCount: sumPassCount, cy: topPad + usableH * 0.50 }]
    : [
        { label: chal.out1, wire: outSum,  want: sel.want1, got: sel.got1, passCount: sumPassCount,  cy: topPad + usableH * 0.30 },
        { label: chal.out2, wire: outCout, want: sel.want2, got: sel.got2, passCount: coutPassCount, cy: topPad + usableH * 0.70 },
      ];

  // Count fanout per wire to draw junction dots cleanly
  const fanout = new Array(3 + ng).fill(0);
  gates.forEach((g) => { fanout[g.in1]++; fanout[g.in2]++; });
  outDefs.forEach((o) => { if (o.wire < fanout.length) fanout[o.wire]++; });

  // Helper: route orthogonal wires cleanly; wires skipping gate columns use top/bottom bypass rails
  // so they NEVER pass behind gate symbols and look falsely connected.
  let routeIdx = 0;
  let topBypassIdx = 0;
  let botBypassIdx = 0;
  function drawWire(sx, sy, dx, dy, bit, srcCol, dstCol, isOutput = false) {
    const active = bit === 1;
    ctx.save();
    ctx.strokeStyle = active ? sigHi : sigLo;
    ctx.lineWidth = active ? 2.4 : 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isOutput && srcCol === 0 && maxGateDepth > 0) {
      ctx.setLineDash([4, 3]);
    }

    ctx.beginPath();
    ctx.moveTo(sx, sy);

    if (dstCol > srcCol + 1 && maxGateDepth > 0) {
      // Bypass intermediate gate column(s) via dedicated top or bottom channel
      const goTop = ((sy + dy) * 0.5) < cssH * 0.5;
      const laneIdx = goTop ? (topBypassIdx++) : (botBypassIdx++);
      const laneY = goTop
        ? (8 + (laneIdx % 3) * 6)
        : (cssH - 8 - (laneIdx % 3) * 6);
      const exitX = sx + 8 + (laneIdx % 3) * 4;
      const entryX = dx - 8 - (laneIdx % 3) * 4;
      ctx.lineTo(exitX, sy);
      ctx.lineTo(exitX, laneY);
      ctx.lineTo(entryX, laneY);
      ctx.lineTo(entryX, dy);
      ctx.lineTo(dx, dy);
    } else {
      const gap = dx - sx;
      const stagger = ((routeIdx++ % 5) - 2) * 4;
      const midX = Math.max(sx + 8, Math.min(dx - 8, sx + gap * 0.5 + stagger));
      if (Math.abs(sy - dy) < 1.5) {
        ctx.lineTo(dx, dy);
      } else {
        ctx.lineTo(midX, sy);
        ctx.lineTo(midX, dy);
        ctx.lineTo(dx, dy);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Small terminal dot at destination pin
    ctx.fillStyle = active ? sigHi : sigLo;
    ctx.beginPath();
    ctx.arc(dx, dy, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Empty-state dashed workspace frame when 0 gates wired (label drawn after wires so traces never cut through text)
  const emptyBx = leftX + inBoxW + 20;
  const emptyBw = Math.max(80, rightX - emptyBx - 20);
  if (ng === 0) {
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(emptyBx, 38, emptyBw, cssH - 76);
    ctx.restore();
  }

  // Draw all gate input wires
  for (let i = 0; i < ng; i++) {
    const g = gates[i];
    const gp = gatePos[i];
    const s1 = wireOut[g.in1];
    const s2 = wireOut[g.in2];
    if (s1) drawWire(s1.x, s1.y, gp.in1x, gp.in1y, sel.w[g.in1] || 0, s1.col, gp.col);
    if (s2) drawWire(s2.x, s2.y, gp.in2x, gp.in2y, sel.w[g.in2] || 0, s2.col, gp.col);
  }

  // Draw Sum and Cout output wires
  outDefs.forEach((o) => {
    const src = wireOut[o.wire];
    if (src) drawWire(src.x, src.y, rightX, o.cy, sel.w[o.wire] || 0, src.col, outCol, true);
  });

  // Draw empty-state hint on an opaque backdrop pill so direct input->output wires never clash with text
  if (ng === 0) {
    ctx.save();
    const cx = emptyBx + emptyBw / 2;
    const cy = cssH - 60;
    const line1 = 'Add XOR, AND, OR gates below';
    const line2 = nInputs === 2 ? 'Tap A or B to toggle 0 / 1' : 'Tap A, B, or Cin to toggle 0 / 1';
    ctx.font = '600 12px ui-monospace, Menlo, Consolas, monospace';
    const w1 = ctx.measureText(line1).width;
    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    const w2 = ctx.measureText(line2).width;
    const pillW = Math.min(emptyBw - 16, Math.max(w1, w2) + 20);
    ctx.fillStyle = bg;
    ctx.fillRect(cx - pillW / 2, cy - 18, pillW, 38);
    ctx.fillStyle = muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(line1, cx, cy - 7);
    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(line2, cx, cy + 10);
    ctx.restore();
  }

  // Draw junction dots at fanout > 1 sources
  for (let wIdx = 0; wIdx < wireOut.length; wIdx++) {
    if (fanout[wIdx] > 1 && wireOut[wIdx]) {
      const p = wireOut[wIdx];
      ctx.fillStyle = (sel.w[wIdx] || 0) ? sigHi : sigLo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Draw Input Pin Boxes (A, B, Cin)
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textBaseline = 'middle';
  inputHits.forEach((box) => {
    const bit = sel.w[box.idx] || 0;
    ctx.fillStyle = bit ? (dark ? 'rgba(34,197,94,0.22)' : '#dcfce7') : gateBg;
    ctx.strokeStyle = bit ? sigHi : gateBd;
    ctx.lineWidth = bit ? 2 : 1.5;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.strokeRect(box.x, box.y, box.w, box.h);

    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.fillText(inNames[box.idx], box.x + 7, box.y + box.h / 2 - 5);
    ctx.fillStyle = muted;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('w' + box.idx, box.x + 7, box.y + box.h / 2 + 8);

    ctx.fillStyle = bit ? sigHi : muted;
    ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(bit), box.x + box.w - 7, box.y + box.h / 2);
    ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  });

  // Draw Logic Gate Symbols + clean pill label for wire ID & live bit
  for (let i = 0; i < ng; i++) {
    const g = gates[i];
    const gp = gatePos[i];
    const wIdx = 3 + i;
    const bit = sel.w[wIdx] || 0;
    const stroke = bit ? sigHi : gateBd;
    const fill = bit ? (dark ? '#172d22' : '#f0fdf4') : gateBg;

    drawGateSymbol(ctx, g.kind, gp.x, gp.y, gateW, gateH, fill, stroke);

    // Gate op label centered inside symbol
    ctx.fillStyle = ink;
    ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textCx = g.kind === 1 ? gp.x + gateW * 0.54 : gp.x + gateW * 0.46;
    ctx.fillText(GATE_OP_NAME[g.kind], textCx, gp.cy);

    // Wire name + live bit on a small opaque backdrop above the gate so wires never clash
    const lbl = `w${wIdx}=${bit}`;
    ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
    const tw = ctx.measureText(lbl).width + 6;
    const lx = gp.x + gateW * 0.5;
    const ly = gp.y - 9;
    ctx.fillStyle = bg;
    ctx.fillRect(lx - tw / 2, ly - 6, tw, 12);
    ctx.fillStyle = bit ? sigHi : muted;
    ctx.fillText(lbl, lx, ly);
  }

  // Draw Output Terminals (Sum, Cout): green ONLY when all 8/8 truth-table rows match
  outDefs.forEach((o) => {
    const oy = Math.round(o.cy - outBoxH / 2);
    const allOk = o.passCount === totalRows;
    const rowOk = o.got === o.want;
    const bdCol = allOk ? sigHi : (rowOk ? warnCol : errCol);
    const fillCol = allOk
      ? (dark ? 'rgba(34,197,94,0.18)' : '#dcfce7')
      : rowOk
        ? (dark ? 'rgba(251,191,36,0.12)' : '#fef3c7')
        : (dark ? 'rgba(248,113,113,0.16)' : '#fee2e2');

    ctx.fillStyle = fillCol;
    ctx.strokeStyle = bdCol;
    ctx.lineWidth = 2;
    ctx.fillRect(rightX, oy, outBoxW, outBoxH);
    ctx.strokeRect(rightX, oy, outBoxW, outBoxH);

    ctx.fillStyle = ink;
    ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.label, rightX + 7, o.cy - 7);

    ctx.fillStyle = muted;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`w${o.wire} · ${o.passCount}/${totalRows}`, rightX + 7, o.cy + 8);

    ctx.fillStyle = bdCol;
    ctx.font = '700 14px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(rowOk ? String(o.got) : `${o.got}≠${o.want}`, rightX + outBoxW - 6, o.cy - 5);
  });

  ctx.restore();
  return inputHits;
}

export function createSpecial({ C, ex, root, sfx, onCheck }) {
  let encFields = { op: 0x13, rd: 0, f3: 0, rs1: 0, imm: 0 };
  let decChoices = [0, 0, 0];
  let illChoice = 0;
  let gateIn1 = 0, gateIn2 = 1;
  let gates = [];
  let outSum = 0, outCout = 0;
  let sumPicked = false, coutPicked = false;
  let activeRow = 7; // Default to A=1, B=1, Cin=1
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
    const chalIdx = typeof ex.gate_ui_challenge === 'function' ? ex.gate_ui_challenge() : 6;
    const chal = GATE_CHALLENGES[chalIdx] || GATE_CHALLENGES[6];
    const nInputs = chal.nInputs;
    const nOutputs = chal.nOutputs;
    const totalRows = nInputs === 2 ? 4 : 8;
    if (activeRow >= totalRows) activeRow = totalRows - 1;

    const ng = gates.length;
    const totalWires = 3 + ng;
    const okCore = !!ex.gate_ui_eval();

    // Evaluate all truth-table rows in binary order (00..11 or 000..111)
    const rows = [];
    let passCount = 0;
    let sumPassCount = 0;
    let coutPassCount = 0;
    for (let r = 0; r < totalRows; r++) {
      const A = nInputs === 2 ? ((r >> 1) & 1) : ((r >> 2) & 1);
      const B = nInputs === 2 ? (r & 1) : ((r >> 1) & 1);
      const Cin = nInputs === 2 ? 0 : (r & 1);
      const w = evalGateNetlist(gates, A, B, Cin);
      const { want1, want2 } = chal.evalWant(A, B, Cin);
      const got1 = w[outSum] || 0;
      const got2 = nOutputs === 2 ? (w[outCout] || 0) : 0;
      const ok1 = got1 === want1;
      const ok2 = nOutputs === 1 ? true : (got2 === want2);
      if (ok1) sumPassCount++;
      if (ok2) coutPassCount++;
      const pass = ok1 && ok2;
      if (pass) passCount++;
      rows.push({ r, A, B, Cin, w, want1, want2, got1, got2, pass });
    }

    const wireTiny = (i) => (i === 0 ? 'A' : i === 1 ? 'B' : i === 2 ? 'Cin' : `w${i}`);
    const wireDesc = (i) => {
      if (i === 0) return 'A (w0)';
      if (i === 1) return 'B (w1)';
      if (i === 2) return 'Cin (w2)';
      const g = gates[i - 3];
      return g ? `w${i}: ${GATE_OP_NAME[g.kind]}(${wireTiny(g.in1)}, ${wireTiny(g.in2)})` : `w${i}`;
    };
    const mkWireSelect = (curVal, ariaLbl, onChange) => {
      const selEl = document.createElement('select');
      selEl.className = 'ga-select mono';
      selEl.setAttribute('aria-label', ariaLbl);
      for (let i = 0; i < totalWires; i++) {
        if (nInputs === 2 && i === 2) continue; // Hide unused Cin wire on 2-input lessons
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = wireDesc(i);
        if (i === curVal) opt.selected = true;
        selEl.appendChild(opt);
      }
      selEl.addEventListener('change', () => {
        onChange(Number(selEl.value) | 0);
        sfx.drain();
        render();
      });
      return selEl;
    };

    const sel = rows[activeRow] || rows[0];
    const wrap = h('div', 'spec-wrap ga-bench');

    // 1. Header bar with live status + Undo / Clear
    const hdr = h('div', 'ga-hdr');
    hdr.append(h('h2', null, chal.title));
    const hdrRight = h('div', 'ga-hdr-right');
    const statusCls = 'ga-pill mono' + (passCount === totalRows && okCore ? ' ok' : '');
    hdrRight.append(h('span', statusCls, `${ng}/${GATE_MAX} gates · ${passCount}/${totalRows} PASS`));
    const undoBtn = mkBtn('Undo', () => {
      if (gates.length > 0) {
        gates.pop();
        syncGatesToCore();
      }
    }, 'btn ghost small ga-mini');
    undoBtn.disabled = ng === 0;
    const clrBtn = mkBtn('Clear', () => resetGates(), 'btn danger small ga-mini');
    clrBtn.disabled = ng === 0;
    hdrRight.append(undoBtn, clrBtn);
    hdr.append(hdrRight);
    wrap.append(hdr);

    // Compact 1-line goal spec + quick gate reference strip
    wrap.append(h('div', 'ga-goal mono', chal.goal));
    wrap.append(h('div', 'dim small mono', 'Gate rules:  AND = 1 when both are 1   ·   OR = 1 when either is 1   ·   XOR = 1 when inputs differ'));

    // 2. Interactive Logic Gate Schematic Canvas
    const schemBox = h('div', 'ga-schem-wrap');
    const canvas = h('canvas', 'ga-schem-canvas');
    schemBox.append(canvas);
    wrap.append(schemBox);

    // 3. Compact Gate Builder (2 inline dropdowns + 3 gate buttons)
    const builder = h('div', 'ga-section');
    const nextWireLabel = ng < GATE_MAX ? `Add gate → w${3 + ng}` : `Gate limit reached (${GATE_MAX}/${GATE_MAX})`;
    builder.append(h('div', 'ga-sec-title mono', nextWireLabel));

    if (nInputs === 2 && gateIn1 === 2) gateIn1 = 0;
    if (nInputs === 2 && gateIn2 === 2) gateIn2 = 1;
    const inGrid = h('div', 'ga-pick-grid');
    const f1 = h('label', 'ga-field');
    f1.append(h('span', 'dim small mono ga-lbl', 'in1'), mkWireSelect(gateIn1, 'Gate input 1', (v) => { gateIn1 = v; }));
    const f2 = h('label', 'ga-field');
    f2.append(h('span', 'dim small mono ga-lbl', 'in2'), mkWireSelect(gateIn2, 'Gate input 2', (v) => { gateIn2 = v; }));
    inGrid.append(f1, f2);
    builder.append(inGrid);

    const addGate = (kind) => {
      if (gates.length >= GATE_MAX) return;
      gates.push({ kind, in1: gateIn1, in2: gateIn2 });
      const newW = 2 + gates.length;
      if (nOutputs === 1) {
        if (!sumPicked) outSum = newW;
      } else {
        if (!sumPicked && gates.length <= 2) outSum = newW;
        if (!coutPicked) outCout = newW;
      }
      syncGatesToCore();
    };

    const addRow = h('div', 'mg-row3');
    const bXor = mkBtn('+ XOR', () => addGate(1), 'btn small');
    const bAnd = mkBtn('+ AND', () => addGate(2), 'btn small');
    const bOr  = mkBtn('+ OR',  () => addGate(3), 'btn small');
    if (ng >= GATE_MAX) { bXor.disabled = true; bAnd.disabled = true; bOr.disabled = true; }
    addRow.append(bXor, bAnd, bOr);
    builder.append(addRow);
    wrap.append(builder);

    // 4. Compact Output Terminals (1 or 2 dropdowns with per-output score)
    const outSec = h('div', 'ga-section');
    outSec.append(h('div', 'ga-sec-title mono', nOutputs === 1
      ? `Output terminal (wire to ${chal.out1})`
      : `Output terminals (wire to ${chal.out1} & ${chal.out2})`));
    const outGrid = h('div', 'ga-pick-grid');
    const fSum = h('label', 'ga-field');
    fSum.append(
      h('span', 'mono ga-lbl' + (sumPassCount === totalRows ? ' ga-ok' : ' dim'), `${chal.out1} (${sumPassCount}/${totalRows})`),
      mkWireSelect(outSum, `${chal.out1} output wire`, (v) => { outSum = v; sumPicked = true; syncGatesToCore(); })
    );
    outGrid.append(fSum);
    if (nOutputs === 2) {
      const fCout = h('label', 'ga-field');
      fCout.append(
        h('span', 'mono ga-lbl' + (coutPassCount === totalRows ? ' ga-ok' : ' dim'), `${chal.out2} (${coutPassCount}/${totalRows})`),
        mkWireSelect(outCout, `${chal.out2} output wire`, (v) => { outCout = v; coutPicked = true; syncGatesToCore(); })
      );
      outGrid.append(fCout);
    }
    outSec.append(outGrid);
    wrap.append(outSec);

    // 5. Live Truth Table (click any row to probe live signals on the schematic)
    const ttSec = h('div', 'ga-section');
    ttSec.append(h('div', 'ga-sec-title mono', 'Truth Table (tap any row to test on schematic)'));
    const tbl = h('table', 'ga-tt mono');
    const thead = h('thead');
    const htr = h('tr');
    const colsHdr = nInputs === 2
      ? (nOutputs === 1 ? ['A', 'B', `Want (${chal.out1})`, `Yours (${chal.out1})`, 'Row']
                        : ['A', 'B', `Want (${chal.out2},${chal.out1})`, `Yours (${chal.out2},${chal.out1})`, 'Row'])
      : (nOutputs === 1 ? ['A', 'B', 'Cin', `Want (${chal.out1})`, `Yours (${chal.out1})`, 'Row']
                        : ['A', 'B', 'Cin', `Want (${chal.out2},${chal.out1})`, `Yours (${chal.out2},${chal.out1})`, 'Row']);
    colsHdr.forEach((t) => htr.append(h('th', null, t)));
    thead.append(htr);
    tbl.append(thead);

    const tbody = h('tbody');
    rows.forEach((row) => {
      const tr = h('tr', (row.pass ? 'is-ok' : 'is-bad') + (row.r === activeRow ? ' is-sel' : ''));
      tr.append(h('td', null, String(row.A)), h('td', null, String(row.B)));
      if (nInputs === 3) tr.append(h('td', null, String(row.Cin)));
      tr.append(
        h('td', null, nOutputs === 1 ? String(row.want1) : `${row.want2}${row.want1}`),
        h('td', null, nOutputs === 1 ? String(row.got1) : `${row.got2}${row.got1}`),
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

    // 6. Single Primary Submit Button
    const submitLbl = passCount === totalRows && okCore
      ? `Submit Circuit (${totalRows}/${totalRows} PASS) ✓`
      : `Check Truth Table (${passCount}/${totalRows} passing)`;
    wrap.append(mkBtn(submitLbl, () => onCheck(), 'btn wide'));

    root.replaceChildren(wrap);

    // Draw the live schematic canvas after DOM attachment so clientWidth is measured accurately
    const dt = (document.documentElement.dataset.theme || '').toLowerCase();
    const bt = (document.documentElement.dataset.burnoutTheme || '').toLowerCase();
    const isDark = dt === 'dark' || dt === 'focus' || dt === 'neon' || bt === 'nuklear' || bt === 'synthwave' || bt === 'dracula';
    const inputHits = drawGateSchematic(canvas, { gates, outSum, outCout, sel, sumPassCount, coutPassCount, dark: isDark, chal });

    // Allow clicking A, B, or Cin directly on the schematic to toggle input bits live
    canvas.addEventListener('click', (ev) => {
      const rect = canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      for (const box of inputHits) {
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
          const bitMask = nInputs === 2
            ? (box.idx === 0 ? 2 : 1)
            : (box.idx === 0 ? 4 : (box.idx === 1 ? 2 : 1));
          activeRow ^= bitMask;
          sfx.drain();
          render();
          return;
        }
      }
    });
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
  if (ch < 6 || ch === 8) { box.hidden = true; box.replaceChildren(); return; }
  box.hidden = false;
  const nodes = [];

  if (ch === 6 || ch === 7 || ch >= 9) {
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

  if (ch === 7 || ch === 10) {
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

  if (ch >= 9) {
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
