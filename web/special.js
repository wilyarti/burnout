// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Interactive puzzle cards for Ch3 (Decoder/Encode/Illegal), Ch4 (Full Adder gates), Ch7 (Cache),
// plus extra debugger readouts for Ch5+ RAM, Ch6 SIMD vectors, and Ch8-9 MMIO/CSR peripherals.

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const hex8 = (v) => '0x' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0');

export const PK_CODE = 0, PK_ENCODE = 1, PK_DECODE = 2, PK_ILLEGAL = 3, PK_GATES = 4, PK_CACHE = 5;

const GATE_MAX = 8;
const GATE_OP_NAME = ['', 'XOR', 'AND', 'OR', 'NOT', 'NAND', 'NOR'];

const GATE_CHALLENGES = [
  {
    id: 0,
    title: 'Stage 1 · Single Gate · AND',
    goal: 'Goal: Out = 1 only when BOTH A and B are 1   (A · B)',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: A & B, want2: 0 }),
  },
  {
    id: 1,
    title: 'Stage 1 · Single Gate · OR',
    goal: 'Goal: Out = 1 when EITHER A or B (or both) is 1   (A + B)',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: A | B, want2: 0 }),
  },
  {
    id: 2,
    title: 'Stage 1 · Single Gate · XOR',
    goal: 'Goal: Out = 1 only when A and B are DIFFERENT   (A ⊕ B)',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: A ^ B, want2: 0 }),
  },
  {
    id: 3,
    title: 'Stage 1 · Single Gate · NOT (Inverter)',
    goal: 'Goal: Out = opposite of A   (~A · RV32I: xori rd, rs, -1)',
    nInputs: 1, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A) => ({ want1: A ^ 1, want2: 0 }),
  },
  {
    id: 4,
    title: 'Stage 1 · Single Gate · NAND',
    goal: 'Goal: Out = 0 only when BOTH A and B are 1   (~(A · B))',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: (A & B) ^ 1, want2: 0 }),
  },
  {
    id: 5,
    title: 'Stage 1 · Single Gate · NOR',
    goal: 'Goal: Out = 1 only when BOTH A and B are 0   (~(A + B))',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: (A | B) ^ 1, want2: 0 }),
  },
  {
    id: 6,
    title: 'Stage 2 · Solo Chain · 3-Way AND',
    goal: 'Goal: Chain 2 AND gates — Out = 1 only when ALL THREE are 1   (A · B · Cin)',
    nInputs: 3, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B, Cin) => ({ want1: A & B & Cin, want2: 0 }),
  },
  {
    id: 7,
    title: 'Stage 2 · Solo Chain · 3-Way OR',
    goal: 'Goal: Chain 2 OR gates — Out = 1 when ANY input is 1   (A + B + Cin)',
    nInputs: 3, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B, Cin) => ({ want1: A | B | Cin, want2: 0 }),
  },
  {
    id: 8,
    title: 'Stage 2 · Solo Chain · 3-Way XOR',
    goal: 'Goal: Chain 2 XOR gates — Sum = 1 when 1 or 3 inputs are 1   (A ⊕ B ⊕ Cin)',
    nInputs: 3, nOutputs: 1, out1: 'Sum', out2: '',
    evalWant: (A, B, Cin) => ({ want1: (A + B + Cin) & 1, want2: 0 }),
  },
  {
    id: 9,
    title: 'Stage 3 · 2-Type Mix · Bit Clear (BIC)',
    goal: 'Goal: NOT + AND — Out = 1 only when A is 1 AND B is 0   (A · ~B)',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: A & (B ^ 1), want2: 0 }),
  },
  {
    id: 10,
    title: 'Stage 3 · 2-Type Mix · Equal Check (XNOR)',
    goal: 'Goal: XOR → NOT — Out = 1 when A and B are EQUAL   (~(A ⊕ B))',
    nInputs: 2, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B) => ({ want1: (A ^ B) ^ 1, want2: 0 }),
  },
  {
    id: 11,
    title: 'Stage 3 · 2-Type Mix · Zero Flag (Z)',
    goal: 'Goal: OR → NOR — Out = 1 only when ALL THREE bits are 0   (~(A + B + Cin))',
    nInputs: 3, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B, Cin) => ({ want1: (A | B | Cin) ^ 1, want2: 0 }),
  },
  {
    id: 12,
    title: 'Stage 3 · 2-Type Mix · Half Adder',
    goal: 'Goal: Side-by-side XOR & AND — Sum = A ⊕ B  ·  Cout = A · B',
    nInputs: 2, nOutputs: 2, out1: 'Sum', out2: 'Cout',
    evalWant: (A, B) => ({ want1: A ^ B, want2: A & B }),
  },
  {
    id: 13,
    title: 'Stage 3 · 2-Type Mix · Enable Switch',
    goal: 'Goal: OR → AND — Out = 1 when A is 1 AND (B or Cin is 1)   (A · (B + Cin))',
    nInputs: 3, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B, Cin) => ({ want1: A & (B | Cin), want2: 0 }),
  },
  {
    id: 14,
    title: 'Stage 3 · 2-Type Mix · Override Switch',
    goal: 'Goal: AND → OR — Out = 1 when (A & B are 1) OR Cin is 1   ((A · B) + Cin)',
    nInputs: 3, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B, Cin) => ({ want1: (A & B) | Cin, want2: 0 }),
  },
  {
    id: 15,
    title: 'Stage 3 · 2-Type Mix · Carry Helper',
    goal: 'Goal: XOR → AND — Out = 1 when Cin is 1 AND (A & B differ)   (Cin · (A ⊕ B))',
    nInputs: 3, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B, Cin) => ({ want1: Cin & (A ^ B), want2: 0 }),
  },
  {
    id: 16,
    title: 'Stage 3 · 2-Type Mix · Dual Pair OR',
    goal: 'Goal: 2 ANDs → OR — Out = 1 when (A & B) OR (B & Cin)   ((A·B) + (B·Cin))',
    nInputs: 3, nOutputs: 1, out1: 'Out', out2: '',
    evalWant: (A, B, Cin) => ({ want1: (A & B) | (B & Cin), want2: 0 }),
  },
  {
    id: 17,
    title: 'Stage 4 · 3-Type Circuit · Carry Out',
    goal: 'Goal: Combine A·B and Cin·(A⊕B) with OR — Cout = 1 when ≥ 2 inputs are 1',
    nInputs: 3, nOutputs: 1, out1: 'Cout', out2: '',
    evalWant: (A, B, Cin) => ({ want1: ((A + B + Cin) >> 1) & 1, want2: 0 }),
  },
  {
    id: 18,
    title: 'Stage 4 · Capstone · 1-Bit Full Adder',
    goal: 'Goal: Reuse A⊕B for both Sum = A⊕B⊕Cin and Cout = (A·B)+(Cin·(A⊕B))',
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
    else if (g.kind === 4) out = x ^ 1;
    else if (g.kind === 5) out = (x & y) ^ 1;
    else if (g.kind === 6) out = (x | y) ^ 1;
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

  const hasBubble = kind === 4 || kind === 5 || kind === 6;
  const bubR = 4.2;
  const bw = hasBubble ? w - bubR * 2 : w;

  if (kind === 4) {
    // NOT gate: triangle + output inversion bubble
    ctx.beginPath();
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x + bw, cy);
    ctx.lineTo(x, y + hh - 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 2 || kind === 5) {
    // AND / NAND gate: flat left, semicircular right
    const r = hh / 2;
    const mid = x + bw - r;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(mid, y);
    ctx.arc(mid, cy, r, -Math.PI / 2, Math.PI / 2, false);
    ctx.lineTo(x, y + hh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // OR / XOR / NOR gate: curved back, pointed nose
    const ox = kind === 1 ? x + 6 : x;
    const gw = kind === 1 ? bw - 6 : bw;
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
  if (hasBubble) {
    ctx.beginPath();
    ctx.arc(x + bw + bubR, cy, bubR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function topoSortGates(gates, outSum, outCout) {
  const n = gates.length;
  const indeg = new Array(n).fill(0);
  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const g = gates[i];
    if (g.in1 >= 3 && g.in1 - 3 < n) {
      adj[g.in1 - 3].push(i);
      indeg[i]++;
    }
    if (g.kind !== 4 && g.in2 >= 3 && g.in2 - 3 < n) {
      adj[g.in2 - 3].push(i);
      indeg[i]++;
    }
  }
  const q = [];
  for (let i = 0; i < n; i++) if (indeg[i] === 0) q.push(i);
  const order = [];
  while (q.length) {
    q.sort((a, b) => a - b);
    const u = q.shift();
    order.push(u);
    for (const v of adj[u]) {
      indeg[v]--;
      if (indeg[v] === 0) q.push(v);
    }
  }
  if (order.length !== n) return null; // Cycle detected!
  const mapWire = (w) => {
    if (w < 3) return w;
    const ni = order.indexOf(w - 3);
    return ni >= 0 ? 3 + ni : 0;
  };
  const nextGates = order.map((oldIdx) => {
    const g = gates[oldIdx];
    return { ...g, in1: mapWire(g.in1), in2: mapWire(g.in2) };
  });
  return { gates: nextGates, outSum: mapWire(outSum), outCout: mapWire(outCout) };
}

function drawGateSchematic(canvas, state) {
  const {
    gates, outSum, outCout, sel, sumPassCount = 0, coutPassCount = 0,
    dark, chal = GATE_CHALLENGES[18], ui = {},
  } = state;
  const nInputs = chal.nInputs || 3;
  const nOutputs = chal.nOutputs || 2;
  const totalRows = nInputs === 1 ? 2 : (nInputs === 2 ? 4 : 8);
  const cssW = Math.max(320, Math.floor(canvas.clientWidth || 640));
  const ng = gates.length;

  const topPad = 28, botPad = 28;
  const cssH = nInputs === 3 ? 296 : 264;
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
  const accent  = dark ? '#38bdf8' : '#2563eb';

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
  const inBoxW = 64, inBoxH = 38;
  const outBoxW = 86, outBoxH = 42;
  const gateW = 62, gateH = 38;

  const leftX = padL;
  const rightX = cssW - padR - outBoxW;
  const midStart = leftX + inBoxW + 26;
  const midEnd = rightX - 26;
  const usableH = cssH - topPad - botPad;

  const wireOut = [];
  const gatePos = [];
  const inputHits = [];
  const srcPins = [];
  const dstPins = [];
  const gateHits = [];

  // Column 0: A, B (, Cin) inputs
  const inNames = ['A', 'B', 'Cin'];
  const inStep = usableH / nInputs;
  for (let i = 0; i < nInputs; i++) {
    const cy = topPad + inStep * (i + 0.5);
    const y = Math.round(cy - inBoxH / 2);
    const px = leftX + inBoxW;
    wireOut[i] = { x: px, y: cy };
    inputHits.push({ idx: i, x: leftX, y, w: inBoxW - 6, h: inBoxH });
    srcPins.push({ wire: i, x: px, y: cy, label: inNames[i] });
  }

  // Draggable Gate positions from normalized (nx, ny)
  const spanX = Math.max(24, midEnd - midStart - gateW);
  const spanY = Math.max(24, usableH - gateH);
  for (let i = 0; i < ng; i++) {
    const g = gates[i];
    const nx = Number.isFinite(g.nx) ? g.nx : 0.5;
    const ny = Number.isFinite(g.ny) ? g.ny : ((i + 0.5) / Math.max(1, ng));
    const gx = Math.round(midStart + Math.max(0, Math.min(1, nx)) * spanX);
    const gy = Math.round(topPad + Math.max(0, Math.min(1, ny)) * spanY);
    const cy = gy + gateH / 2;
    const isNot = g.kind === 4;
    const inOff = (g.kind === 2 || g.kind === 4 || g.kind === 5) ? 0 : (g.kind === 1 ? 3 : 6);
    const in1x = gx + inOff, in1y = isNot ? cy : gy + gateH * 0.28;
    const in2x = gx + inOff, in2y = gy + gateH * 0.72;
    const outX = gx + gateW;
    gatePos[i] = { x: gx, y: gy, cy, in1x, in1y, in2x, in2y, outX, isNot };
    wireOut[3 + i] = { x: outX, y: cy };
    srcPins.push({ wire: 3 + i, x: outX, y: cy, label: `w${3 + i}` });
    dstPins.push({ kind: 'gate_in1', gIdx: i, x: in1x, y: in1y, label: isNot ? `w${3 + i} in` : `w${3 + i} in1` });
    if (!isNot) dstPins.push({ kind: 'gate_in2', gIdx: i, x: in2x, y: in2y, label: `w${3 + i} in2` });
    gateHits.push({ gIdx: i, x: gx, y: gy, w: gateW, h: gateH, delX: gx + gateW - 4, delY: gy - 6, delR: 8 });
  }

  // Right column: 1 or 2 output terminals
  const outDefs = nOutputs === 1
    ? [{ kind: 'out1', label: chal.out1, wire: outSum, want: sel.want1, got: sel.got1, passCount: sumPassCount, cy: topPad + usableH * 0.50 }]
    : [
        { kind: 'out1', label: chal.out1, wire: outSum,  want: sel.want1, got: sel.got1, passCount: sumPassCount,  cy: topPad + usableH * 0.30 },
        { kind: 'out2', label: chal.out2, wire: outCout, want: sel.want2, got: sel.got2, passCount: coutPassCount, cy: topPad + usableH * 0.70 },
      ];
  outDefs.forEach((o) => {
    dstPins.push({ kind: o.kind, gIdx: -1, x: rightX, y: o.cy, label: o.label });
  });

  // Count fanout per wire to draw junction dots cleanly
  const fanout = new Array(3 + ng).fill(0);
  gates.forEach((g) => { fanout[g.in1]++; if (g.kind !== 4) fanout[g.in2]++; });
  outDefs.forEach((o) => { if (o.wire < fanout.length) fanout[o.wire]++; });

  // Clean orthogonal wire routing supporting arbitrary draggable gate positions
  let routeIdx = 0;
  function drawWire(sx, sy, dx, dy, bit, isOutput = false) {
    const active = bit === 1;
    ctx.save();
    ctx.strokeStyle = active ? sigHi : sigLo;
    ctx.lineWidth = active ? 2.5 : 1.7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (isOutput && ng > 0 && sx < midStart) {
      ctx.setLineDash([4, 3]);
    }
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    const stagger = ((routeIdx++ % 5) - 2) * 5;
    if (dx > sx + 18) {
      const midX = Math.max(sx + 10, Math.min(dx - 10, (sx + dx) * 0.5 + stagger));
      if (Math.abs(sy - dy) < 1.5) {
        ctx.lineTo(dx, dy);
      } else {
        ctx.lineTo(midX, sy);
        ctx.lineTo(midX, dy);
        ctx.lineTo(dx, dy);
      }
    } else {
      // Backwards wrap-around route when target gate was dragged left of source gate
      const goUp = sy > cssH * 0.5;
      const detourY = Math.max(12, Math.min(cssH - 12, (sy + dy) * 0.5 + (goUp ? -36 : 36)));
      ctx.lineTo(sx + 12, sy);
      ctx.lineTo(sx + 12, detourY);
      ctx.lineTo(dx - 14, detourY);
      ctx.lineTo(dx - 14, dy);
      ctx.lineTo(dx, dy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Empty-state dashed frame when 0 gates wired
  const emptyBx = leftX + inBoxW + 20;
  const emptyBw = Math.max(80, rightX - emptyBx - 20);
  if (ng === 0) {
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(emptyBx, 36, emptyBw, cssH - 72);
    ctx.restore();
  }

  // Draw all gate input wires
  for (let i = 0; i < ng; i++) {
    const g = gates[i];
    const gp = gatePos[i];
    const s1 = wireOut[g.in1];
    const s2 = wireOut[g.in2];
    if (s1) drawWire(s1.x, s1.y, gp.in1x, gp.in1y, sel.w[g.in1] || 0);
    if (!gp.isNot && s2) drawWire(s2.x, s2.y, gp.in2x, gp.in2y, sel.w[g.in2] || 0);
  }

  // Draw Output terminal wires
  outDefs.forEach((o) => {
    const src = wireOut[o.wire];
    if (src) drawWire(src.x, src.y, rightX, o.cy, sel.w[o.wire] || 0, true);
  });

  // Empty-state hint pill drawn over wires so traces never clash with text
  if (ng === 0) {
    ctx.save();
    const cx = emptyBx + emptyBw / 2;
    const cy = cssH - 60;
    const line1 = 'Add logic gates below';
    const line2 = 'Drag gates to move · Drag pin → pin to wire';
    ctx.font = '600 12px ui-monospace, Menlo, Consolas, monospace';
    const w1 = ctx.measureText(line1).width;
    ctx.font = '11px ui-monospace, Menlo, Consolas, monospace';
    const w2 = ctx.measureText(line2).width;
    const pillW = Math.min(emptyBw - 12, Math.max(w1, w2) + 20);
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

  // Draw Input Pin Boxes (A, B, Cin)
  ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  ctx.textBaseline = 'middle';
  inputHits.forEach((box) => {
    const bit = sel.w[box.idx] || 0;
    const fullW = inBoxW;
    ctx.fillStyle = bit ? (dark ? 'rgba(34,197,94,0.22)' : '#dcfce7') : gateBg;
    ctx.strokeStyle = bit ? sigHi : gateBd;
    ctx.lineWidth = bit ? 2 : 1.5;
    ctx.fillRect(box.x, box.y, fullW, box.h);
    ctx.strokeRect(box.x, box.y, fullW, box.h);

    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.fillText(inNames[box.idx], box.x + 7, box.y + box.h / 2 - 6);
    ctx.fillStyle = muted;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText('w' + box.idx, box.x + 7, box.y + box.h / 2 + 8);

    ctx.fillStyle = bit ? sigHi : muted;
    ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(bit), box.x + fullW - 10, box.y + box.h / 2);
    ctx.font = '700 12px ui-monospace, Menlo, Consolas, monospace';
  });

  // Draw Logic Gate Symbols + live bit label + hover delete badge
  for (let i = 0; i < ng; i++) {
    const g = gates[i];
    const gp = gatePos[i];
    const wIdx = 3 + i;
    const bit = sel.w[wIdx] || 0;
    const isDragging = ui.drag?.mode === 'gate' && ui.drag.gIdx === i;
    const isHover = ui.hoverGate === i;
    const stroke = isDragging ? accent : (bit ? sigHi : (isHover ? ink : gateBd));
    const fill = bit ? (dark ? '#172d22' : '#f0fdf4') : gateBg;

    drawGateSymbol(ctx, g.kind, gp.x, gp.y, gateW, gateH, fill, stroke);

    ctx.fillStyle = ink;
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textCx = g.kind === 4 ? gp.x + gateW * 0.34 : (g.kind === 1 ? gp.x + gateW * 0.54 : (g.kind >= 5 ? gp.x + gateW * 0.40 : gp.x + gateW * 0.46));
    ctx.fillText(GATE_OP_NAME[g.kind], textCx, gp.cy);

    // Wire name + live bit above gate
    const lbl = `w${wIdx}=${bit}`;
    ctx.font = '700 10px ui-monospace, Menlo, Consolas, monospace';
    const tw = ctx.measureText(lbl).width + 6;
    const lx = gp.x + gateW * 0.44;
    const ly = gp.y - 9;
    ctx.fillStyle = bg;
    ctx.fillRect(lx - tw / 2, ly - 6, tw, 12);
    ctx.fillStyle = bit ? sigHi : muted;
    ctx.fillText(lbl, lx, ly);

    // Delete '×' badge when hovered or selected
    if (isHover || isDragging) {
      const gh = gateHits[i];
      ctx.save();
      ctx.fillStyle = errCol;
      ctx.beginPath();
      ctx.arc(gh.delX, gh.delY, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×', gh.delX, gh.delY + 0.5);
      ctx.restore();
    }
  }

  // Draw Output Terminals (Out / Sum, Cout)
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
    ctx.fillText(o.label, rightX + 9, o.cy - 7);

    ctx.fillStyle = muted;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(`w${o.wire} · ${o.passCount}/${totalRows}`, rightX + 9, o.cy + 9);

    ctx.fillStyle = bdCol;
    ctx.font = '700 14px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(rowOk ? String(o.got) : `${o.got}≠${o.want}`, rightX + outBoxW - 6, o.cy - 5);
  });

  // Helper to compare pin identity
  const samePin = (a, b) => a && b && a.kind === b.kind && a.gIdx === b.gIdx && a.wire === b.wire;
  const isWiring = ui.drag?.mode === 'wire' || Boolean(ui.pendingPin);
  const activeFrom = ui.drag?.mode === 'wire' ? ui.drag.fromPin : ui.pendingPin;
  const activeFromIsSrc = activeFrom ? (activeFrom.wire !== undefined) : false;

  // Draw interactive Pin Sockets (Output pins on right, Input pins on left)
  srcPins.forEach((pin) => {
    const bit = sel.w[pin.wire] || 0;
    const isSnap = samePin(ui.snapPin, pin) || samePin(activeFrom, pin);
    const isCompat = isWiring && !activeFromIsSrc;
    const r = isSnap ? 7 : (isCompat ? 6 : 5);
    ctx.save();
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, r, 0, Math.PI * 2);
    ctx.fillStyle = isSnap ? accent : (bit ? sigHi : bg);
    ctx.fill();
    ctx.lineWidth = isSnap ? 2.5 : 2;
    ctx.strokeStyle = isSnap ? '#ffffff' : (isCompat ? accent : (bit ? sigHi : gateBd));
    ctx.stroke();
    ctx.restore();
  });

  dstPins.forEach((pin) => {
    const isSnap = samePin(ui.snapPin, pin) || samePin(activeFrom, pin);
    const isCompat = isWiring && activeFromIsSrc;
    const r = isSnap ? 7 : (isCompat ? 6 : 5);
    ctx.save();
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, r, 0, Math.PI * 2);
    ctx.fillStyle = isSnap ? accent : bg;
    ctx.fill();
    ctx.lineWidth = isSnap ? 2.5 : 2;
    ctx.strokeStyle = isSnap ? '#ffffff' : (isCompat ? accent : muted);
    ctx.stroke();
    ctx.restore();
  });

  // Draw live rubber-band wire preview while dragging a wire
  if (ui.drag?.mode === 'wire') {
    const fx = ui.drag.fromPin.x;
    const fy = ui.drag.fromPin.y;
    const tx = ui.snapPin ? ui.snapPin.x : ui.drag.x;
    const ty = ui.snapPin ? ui.snapPin.y : ui.drag.y;
    ctx.save();
    ctx.strokeStyle = ui.snapPin ? sigHi : accent;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 4]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    const cpx = (fx + tx) * 0.5;
    ctx.bezierCurveTo(cpx, fy, cpx, ty, tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.restore();
  return {
    inputHits, srcPins, dstPins, gateHits,
    bounds: { midStart, midEnd, topPad, usableH, gateW, gateH, spanX, spanY },
  };
}

export function createSpecial({ C, ex, root, sfx, onCheck, onGateChange }) {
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

  function notifyGateChange() {
    if (typeof onGateChange === 'function') onGateChange(getGateState());
  }

  function getGateState() {
    return {
      gates: gates.map((g) => ({
        kind: g.kind | 0,
        in1: g.in1 | 0,
        in2: g.in2 | 0,
        nx: typeof g.nx === 'number' ? Math.round(g.nx * 1000) / 1000 : 0.5,
        ny: typeof g.ny === 'number' ? Math.round(g.ny * 1000) / 1000 : 0.5,
      })),
      outSum: outSum | 0,
      outCout: outCout | 0,
    };
  }

  function loadGateState(saved) {
    if (!saved || typeof saved !== 'object' || !Array.isArray(saved.gates)) return false;
    const clean = [];
    for (let i = 0; i < Math.min(GATE_MAX, saved.gates.length); i++) {
      const g = saved.gates[i];
      if (!g || typeof g !== 'object') continue;
      const kind = g.kind | 0;
      if (kind < 1 || kind > 6) continue;
      const maxIn = 2 + clean.length;
      const in1 = Math.max(0, Math.min(maxIn, g.in1 | 0));
      const in2 = Math.max(0, Math.min(maxIn, g.in2 | 0));
      const nx = typeof g.nx === 'number' ? Math.max(0, Math.min(1, g.nx)) : Math.min(0.88, 0.22 + Math.floor(i / 3) * 0.34);
      const ny = typeof g.ny === 'number' ? Math.max(0, Math.min(1, g.ny)) : [0.22, 0.72, 0.47][i % 3];
      clean.push({ kind, in1, in2, nx, ny });
    }
    gates = clean;
    const maxW = 2 + gates.length;
    outSum = Math.max(0, Math.min(maxW, saved.outSum | 0));
    outCout = Math.max(0, Math.min(maxW, saved.outCout | 0));
    sumPicked = outSum > 0;
    coutPicked = outCout > 0;
    gateIn1 = 0;
    gateIn2 = 1;
    pendingPin = null;
    wireWarn = '';
    syncGatesToCore();
    return true;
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
    notifyGateChange();
  }

  function resetForPuzzle(p) {
    encFields = { op: 0x13, rd: 0, f3: 0, rs1: 0, imm: 0 };
    decChoices = [0, 0, 0];
    illChoice = 0;
    gates = [];
    gateIn1 = 0; gateIn2 = 1;
    outSum = 0; outCout = 0;
    sumPicked = false; coutPicked = false;
    pendingPin = null; wireWarn = '';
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

  let pendingPin = null;
  let wireWarn = '';

  function connectPins(srcWire, dstPin) {
    wireWarn = '';
    const nextGates = gates.map((g) => ({ ...g }));
    let nextSum = outSum;
    let nextCout = outCout;
    if (dstPin.kind === 'gate_in1') {
      nextGates[dstPin.gIdx].in1 = srcWire;
    } else if (dstPin.kind === 'gate_in2') {
      nextGates[dstPin.gIdx].in2 = srcWire;
    } else if (dstPin.kind === 'out1') {
      nextSum = srcWire;
      sumPicked = true;
    } else if (dstPin.kind === 'out2') {
      nextCout = srcWire;
      coutPicked = true;
    }
    const sorted = topoSortGates(nextGates, nextSum, nextCout);
    if (!sorted) {
      wireWarn = 'No feedback loops allowed — connect outputs forward only.';
      return false;
    }
    gates = sorted.gates;
    outSum = sorted.outSum;
    outCout = sorted.outCout;
    syncGatesToCore();
    notifyGateChange();
    return true;
  }

  function deleteGate(gIdx) {
    if (gIdx < 0 || gIdx >= gates.length) return;
    const delW = 3 + gIdx;
    const remap = (w, fallback) => (w === delW ? fallback : (w > delW ? w - 1 : w));
    gates.splice(gIdx, 1);
    gates = gates.map((g) => ({
      ...g,
      in1: remap(g.in1, 0),
      in2: remap(g.in2, 1),
    }));
    outSum = remap(outSum, 0);
    outCout = remap(outCout, 0);
    pendingPin = null;
    wireWarn = '';
    syncGatesToCore();
    notifyGateChange();
  }

  function renderGates() {
    syncGatesToCore();
    const chalIdx = ex.gate_ui_challenge ? ex.gate_ui_challenge() : 18;
    const chal = GATE_CHALLENGES[chalIdx] || GATE_CHALLENGES[18];
    const nInputs = chal.nInputs;
    const nOutputs = chal.nOutputs;
    const totalRows = nInputs === 1 ? 2 : (nInputs === 2 ? 4 : 8);
    const ng = gates.length;
    const okCore = ex.gate_ui_eval() !== 0;

    if (activeRow >= totalRows) activeRow = totalRows - 1;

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

    const sel = rows[activeRow] || rows[0];
    const wrap = h('div', 'spec-wrap ga-bench');

    // 1. Header bar with live status + Undo / Clear
    const hdr = h('div', 'ga-hdr');
    hdr.append(h('h2', null, chal.title));
    const hdrRight = h('div', 'ga-hdr-right');
    const statusCls = 'ga-pill mono' + (passCount === totalRows && okCore ? ' ok' : '');
    hdrRight.append(h('span', statusCls, `${ng}/${GATE_MAX} gates · ${passCount}/${totalRows} PASS`));
    const undoBtn = mkBtn('Undo', () => {
      if (gates.length > 0) deleteGate(gates.length - 1);
    }, 'btn ghost small ga-mini');
    undoBtn.disabled = ng === 0;
    const clrBtn = mkBtn('Clear', () => { pendingPin = null; wireWarn = ''; resetGates(); }, 'btn danger small ga-mini');
    clrBtn.disabled = ng === 0;
    hdrRight.append(undoBtn, clrBtn);
    hdr.append(hdrRight);
    wrap.append(hdr);

    // Compact 1-line goal spec + quick gate reference strip
    wrap.append(h('div', 'ga-goal mono', chal.goal));
    wrap.append(h('div', 'dim small mono', 'Gate rules:  AND = 1 when both are 1   ·   OR = 1 when either is 1   ·   XOR = 1 when inputs differ'));

    // 2. Interactive Drag-and-Drop Logic Gate Schematic Canvas
    const schemBox = h('div', 'ga-schem-wrap');
    const canvas = h('canvas', 'ga-schem-canvas');
    schemBox.append(canvas);
    wrap.append(schemBox);

    // Hint / warning strip
    const hintBar = h('div', 'ga-hint-bar mono');
    hintBar.append(h('span', null, pendingPin
      ? `Wiring from ${pendingPin.label} — click a glowing socket to connect (or click canvas to cancel)`
      : 'Drag gates to move · Drag pin → pin to wire · Double-click gate to delete · Tap A/B to toggle'));
    if (wireWarn) hintBar.append(h('span', 'ga-warn', wireWarn));
    wrap.append(hintBar);

    // 3. One-tap Gate Spawner (+ XOR / + AND / + OR)
    const addGate = (kind) => {
      if (gates.length >= GATE_MAX) return;
      wireWarn = '';
      pendingPin = null;
      // Place new gate in a clean left-to-right tree layout and auto-wire first 3 gates:
      // 1st: A + B, 2nd: B + Cin, 3rd: Gate 1 + Gate 2 -> Cout/Out
      const idx = gates.length;
      const presetPos = [
        [0.22, 0.22],
        [0.22, 0.72],
        [0.56, 0.47],
        [0.56, 0.20],
        [0.56, 0.74],
        [0.84, 0.47],
        [0.84, 0.20],
        [0.84, 0.74],
      ];
      const [nx, ny] = presetPos[idx] || [
        Math.min(0.88, 0.22 + Math.floor(idx / 3) * 0.34),
        [0.22, 0.72, 0.47][idx % 3],
      ];
      let in1 = 0;
      let in2 = kind === 4 ? 0 : (nInputs >= 2 ? 1 : 0);
      if (idx === 1 && nInputs >= 3) {
        in1 = 1;
        in2 = kind === 4 ? 1 : 2;
      } else if (idx === 2) {
        in1 = 3;
        in2 = kind === 4 ? 3 : 4;
      }
      gates.push({ kind, in1, in2, nx, ny });
      const newW = 2 + gates.length;
      if (nOutputs === 1) {
        if (!sumPicked) outSum = newW;
      } else {
        if (!sumPicked && gates.length <= 2) outSum = newW;
        if (!coutPicked) outCout = newW;
      }
      syncGatesToCore();
      notifyGateChange();
    };

    const addRow1 = h('div', 'mg-row3');
    const bAnd  = mkBtn('+ AND',  () => addGate(2), 'btn small');
    const bOr   = mkBtn('+ OR',   () => addGate(3), 'btn small');
    const bXor  = mkBtn('+ XOR',  () => addGate(1), 'btn small');
    const addRow2 = h('div', 'mg-row3');
    const bNot  = mkBtn('+ NOT',  () => addGate(4), 'btn small');
    const bNand = mkBtn('+ NAND', () => addGate(5), 'btn small');
    const bNor  = mkBtn('+ NOR',  () => addGate(6), 'btn small');
    if (ng >= GATE_MAX) {
      [bAnd, bOr, bXor, bNot, bNand, bNor].forEach((b) => { b.disabled = true; });
    }
    addRow1.append(bAnd, bOr, bXor);
    addRow2.append(bNot, bNand, bNor);
    wrap.append(addRow1, addRow2);

    // 4. Live Truth Table (click any row to probe live signals on the schematic)
    const ttSec = h('div', 'ga-section');
    ttSec.append(h('div', 'ga-sec-title mono', 'Truth Table (tap any row to test on schematic)'));
    const tbl = h('table', 'ga-tt mono');
    const thead = h('thead');
    const htr = document.createElement('tr');
    const wantHdr = nOutputs === 1 ? `Want (${chal.out1})` : `Want (${chal.out2},${chal.out1})`;
    const yoursHdr = nOutputs === 1 ? `Yours (${chal.out1})` : `Yours (${chal.out2},${chal.out1})`;
    const headers = nInputs === 1
      ? ['A', wantHdr, yoursHdr, 'Row']
      : (nInputs === 2
        ? ['A', 'B', wantHdr, yoursHdr, 'Row']
        : ['A', 'B', 'Cin', wantHdr, yoursHdr, 'Row']);
    headers.forEach((txt) => htr.append(h('th', null, txt)));
    thead.append(htr);
    tbl.append(thead);

    const tbody = document.createElement('tbody');
    rows.forEach((row) => {
      const tr = document.createElement('tr');
      tr.className = (row.pass ? 'is-ok' : 'is-bad') + (row.r === activeRow ? ' is-sel' : '');
      const wantStr = nOutputs === 1 ? String(row.want1) : `${row.want2}${row.want1}`;
      const gotStr  = nOutputs === 1 ? String(row.got1)  : `${row.got2}${row.got1}`;
      const cells = nInputs === 1
        ? [String(row.A), wantStr, gotStr, row.pass ? '✓' : '✗']
        : (nInputs === 2
          ? [String(row.A), String(row.B), wantStr, gotStr, row.pass ? '✓' : '✗']
          : [String(row.A), String(row.B), String(row.Cin), wantStr, gotStr, row.pass ? '✓' : '✗']);
      cells.forEach((c) => tr.append(h('td', null, c)));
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

    // 5. Single Primary Submit Button
    const submitLbl = passCount === totalRows && okCore
      ? `Submit Circuit (${totalRows}/${totalRows} PASS) ✓`
      : `Check Truth Table (${passCount}/${totalRows} passing)`;
    wrap.append(mkBtn(submitLbl, () => onCheck(), 'btn wide'));

    root.replaceChildren(wrap);

    // Draw the live schematic canvas and attach Pointer Events for dragging gates & wiring pins
    const dt = (document.documentElement.dataset.theme || '').toLowerCase();
    const bt = (document.documentElement.dataset.burnoutTheme || '').toLowerCase();
    const isDark = dt === 'dark' || dt === 'focus' || dt === 'neon' || bt === 'nuklear' || bt === 'synthwave' || bt === 'dracula';

    const ui = { drag: null, hoverGate: -1, snapPin: null, pendingPin };
    let geo = drawGateSchematic(canvas, { gates, outSum, outCout, sel, sumPassCount, coutPassCount, dark: isDark, chal, ui });
    const redraw = () => {
      ui.pendingPin = pendingPin;
      geo = drawGateSchematic(canvas, { gates, outSum, outCout, sel, sumPassCount, coutPassCount, dark: isDark, chal, ui });
    };

    const getPt = (ev) => {
      const rect = canvas.getBoundingClientRect();
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    };
    const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
    const findPin = (list, x, y, rad = 16) => {
      let best = null, bestD = rad;
      for (const pin of list) {
        const d = dist(x, y, pin.x, pin.y);
        if (d <= bestD) { bestD = d; best = pin; }
      }
      return best;
    };
    const findGate = (x, y) => {
      for (let i = geo.gateHits.length - 1; i >= 0; i--) {
        const g = geo.gateHits[i];
        if (x >= g.x - 4 && x <= g.x + g.w + 4 && y >= g.y - 4 && y <= g.y + g.h + 4) return g;
      }
      return null;
    };

    let lastGateClickTs = 0;
    let lastGateClickIdx = -1;

    canvas.addEventListener('pointerdown', (ev) => {
      const { x, y } = getPt(ev);

      // 1. Check delete '×' badge on hovered gate
      if (ui.hoverGate >= 0 && geo.gateHits[ui.hoverGate]) {
        const gh = geo.gateHits[ui.hoverGate];
        if (dist(x, y, gh.delX, gh.delY) <= gh.delR + 4) {
          deleteGate(gh.gIdx);
          sfx.drain();
          render();
          return;
        }
      }

      // 2. Check pins (source or destination) first for drag-to-wire or click-to-wire
      const hitSrc = findPin(geo.srcPins, x, y, 16);
      const hitDst = findPin(geo.dstPins, x, y, 16);
      const hitPin = (hitSrc && hitDst)
        ? (dist(x, y, hitSrc.x, hitSrc.y) <= dist(x, y, hitDst.x, hitDst.y) ? hitSrc : hitDst)
        : (hitSrc || hitDst);

      if (hitPin) {
        // Complete click-to-connect if a compatible pendingPin was already selected
        if (pendingPin) {
          const pendIsSrc = pendingPin.wire !== undefined;
          const hitIsSrc = hitPin.wire !== undefined;
          if (pendIsSrc !== hitIsSrc) {
            const srcW = pendIsSrc ? pendingPin.wire : hitPin.wire;
            const dstP = pendIsSrc ? hitPin : pendingPin;
            pendingPin = null;
            connectPins(srcW, dstP);
            sfx.drain();
            render();
            return;
          }
        }
        canvas.setPointerCapture?.(ev.pointerId);
        ui.drag = { mode: 'wire', fromPin: hitPin, startX: x, startY: y, x, y, moved: false };
        ui.snapPin = null;
        redraw();
        return;
      }

      // 3. Check gate body for dragging (or double-click to delete)
      const gh = findGate(x, y);
      if (gh) {
        const now = performance.now();
        if (lastGateClickIdx === gh.gIdx && (now - lastGateClickTs) < 340) {
          lastGateClickIdx = -1;
          deleteGate(gh.gIdx);
          sfx.drain();
          render();
          return;
        }
        lastGateClickIdx = gh.gIdx;
        lastGateClickTs = now;
        pendingPin = null;
        canvas.setPointerCapture?.(ev.pointerId);
        ui.drag = { mode: 'gate', gIdx: gh.gIdx, offX: x - gh.x, offY: y - gh.y };
        canvas.style.cursor = 'grabbing';
        redraw();
        return;
      }

      // 4. Check Input boxes (A, B, Cin) to toggle 0 / 1
      for (const box of geo.inputHits) {
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
          pendingPin = null;
          const bitMask = nInputs === 2
            ? (box.idx === 0 ? 2 : 1)
            : (box.idx === 0 ? 4 : (box.idx === 1 ? 2 : 1));
          activeRow ^= bitMask;
          sfx.drain();
          render();
          return;
        }
      }

      // 5. Clicking empty canvas clears pending click-to-wire selection
      if (pendingPin) {
        pendingPin = null;
        render();
      }
    });

    canvas.addEventListener('pointermove', (ev) => {
      const { x, y } = getPt(ev);
      if (ui.drag?.mode === 'gate') {
        const b = geo.bounds;
        const gx = x - ui.drag.offX;
        const gy = y - ui.drag.offY;
        gates[ui.drag.gIdx].nx = Math.max(0, Math.min(1, (gx - b.midStart) / b.spanX));
        gates[ui.drag.gIdx].ny = Math.max(0, Math.min(1, (gy - b.topPad) / b.spanY));
        redraw();
        return;
      }
      if (ui.drag?.mode === 'wire') {
        ui.drag.x = x;
        ui.drag.y = y;
        if (dist(x, y, ui.drag.startX, ui.drag.startY) > 6) ui.drag.moved = true;
        const fromIsSrc = ui.drag.fromPin.wire !== undefined;
        ui.snapPin = findPin(fromIsSrc ? geo.dstPins : geo.srcPins, x, y, 26);
        redraw();
        return;
      }

      // Hover feedback
      const hitSrc = findPin(geo.srcPins, x, y, 16);
      const hitDst = findPin(geo.dstPins, x, y, 16);
      const gh = findGate(x, y);
      const nextHover = gh ? gh.gIdx : -1;
      const onDel = nextHover >= 0 && dist(x, y, gh.delX, gh.delY) <= gh.delR + 4;
      const onInput = geo.inputHits.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
      canvas.style.cursor = (hitSrc || hitDst) ? 'crosshair' : (onDel || onInput ? 'pointer' : (gh ? 'grab' : 'default'));
      if (nextHover !== ui.hoverGate) {
        ui.hoverGate = nextHover;
        redraw();
      }
    });

    const endDrag = (ev) => {
      if (!ui.drag) return;
      const drag = ui.drag;
      ui.drag = null;
      canvas.releasePointerCapture?.(ev.pointerId);
      canvas.style.cursor = 'default';

      if (drag.mode === 'gate') {
        notifyGateChange();
        redraw();
        return;
      }
      if (drag.mode === 'wire') {
        const snap = ui.snapPin;
        ui.snapPin = null;
        if (snap) {
          const fromIsSrc = drag.fromPin.wire !== undefined;
          const srcW = fromIsSrc ? drag.fromPin.wire : snap.wire;
          const dstP = fromIsSrc ? snap : drag.fromPin;
          pendingPin = null;
          connectPins(srcW, dstP);
          sfx.drain();
          render();
          return;
        }
        if (!drag.moved) {
          // Toggle tap-to-connect selection
          pendingPin = (pendingPin && pendingPin.wire === drag.fromPin.wire && pendingPin.kind === drag.fromPin.kind && pendingPin.gIdx === drag.fromPin.gIdx)
            ? null
            : drag.fromPin;
          render();
          return;
        }
        redraw();
        return;
      }
      redraw();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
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

  return { resetForPuzzle, render, getGateState, loadGateState };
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
