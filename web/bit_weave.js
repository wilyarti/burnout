/* ============================================================================
   BIT WEAVE — Organic Bitwise Gate Loom (2-Bit → 8-Bit Ramshackle Circuits)
   ANSI/IEEE Logic Gate Symbols (matching index.html) + Glowing Light I/O Rails
   ============================================================================ */

import { recordLevelUnlock, markGameCompleted, getGameCompletion } from './bayes_engine.js?v=20261231.509';

const STORAGE_KEY = 'burnout_bit_weave_cleared_v1';
const $ = (id) => document.getElementById(id);

const GATE_DEFS = [
  { type: 'AND',  key: '1', sym: '&',   label: 'AND',  sub: 'a & b',     inputs: 2, fn: (a, b) => (a & b) & 1 },
  { type: 'OR',   key: '2', sym: '|',   label: 'OR',   sub: 'a | b',     inputs: 2, fn: (a, b) => (a | b) & 1 },
  { type: 'XOR',  key: '3', sym: '^',   label: 'XOR',  sub: 'a ^ b',     inputs: 2, fn: (a, b) => (a ^ b) & 1 },
  { type: 'NOT',  key: '4', sym: '~',   label: 'NOT',  sub: '!a',        inputs: 1, fn: (a) => (a ^ 1) & 1 },
  { type: 'NAND', key: '5', sym: '!&',  label: 'NAND', sub: '!(a & b)',  inputs: 2, fn: (a, b) => ((a & b) ^ 1) & 1 },
  { type: 'NOR',  key: '6', sym: '!|',  label: 'NOR',  sub: '!(a | b)',  inputs: 2, fn: (a, b) => ((a | b) ^ 1) & 1 },
  { type: 'XNOR', key: '7', sym: '=',   label: 'XNOR', sub: 'a == b',    inputs: 2, fn: (a, b) => ((a ^ b) ^ 1) & 1 },
  { type: 'MUX',  key: '8', sym: 'MUX', label: 'MUX',  sub: 'S ? B : A', inputs: 3, fn: (a, b, s) => (s ? b : a) & 1 },
];

const GATE_MAP = new Map(GATE_DEFS.map((g) => [g.type, g]));

function allBitCombos(n) {
  const out = [];
  const total = 1 << n;
  for (let m = 0; m < total; m++) {
    const bits = [];
    for (let i = 0; i < n; i++) bits.push((m >> i) & 1);
    out.push(bits);
  }
  return out;
}

function fromMasks(n, masks) {
  return masks.map((m) => {
    const bits = [];
    for (let i = 0; i < n; i++) bits.push((m >> i) & 1);
    return bits;
  });
}

// 10 Progressive Levels: 2-bit -> 3-bit -> 4-bit -> 6-bit -> 8-bit
const LEVELS = [
  {
    id: 0, name: 'Cross & Flip', bitsTag: '2-Bit', nIn: 2, nOut: 2, par: 1,
    goal: 'Match the glowing target lights on the right across all 4 cases.',
    cases: allBitCombos(2),
    targetFn: (b) => [b[1] ^ 1, b[0]],
  },
  {
    id: 1, name: 'Half Adder', bitsTag: '2-Bit', nIn: 2, nOut: 2, par: 2,
    goal: '2-Bit Half Adder: top = Sum (XOR), bottom = Carry (AND).',
    cases: allBitCombos(2),
    targetFn: (b) => [b[0] ^ b[1], b[0] & b[1]],
  },
  {
    id: 2, name: 'Majority & Parity', bitsTag: '3-Bit', nIn: 3, nOut: 2, par: 5,
    goal: 'Top light = Majority (2+ glowing inputs), bottom = Odd Parity.',
    cases: allBitCombos(3),
    targetFn: (b) => [(b[0] + b[1] + b[2]) >= 2 ? 1 : 0, b[0] ^ b[1] ^ b[2]],
  },
  {
    id: 3, name: 'Selector & Bus', bitsTag: '3-Bit', nIn: 3, nOut: 3, par: 3,
    goal: 'Bottom input selects top two (MUX), middle = OR, bottom = AND.',
    cases: allBitCombos(3),
    targetFn: (b) => [b[2] ? b[1] : b[0], b[0] | b[1], b[0] & b[1]],
  },
  {
    id: 4, name: 'Nibble Twist', bitsTag: '4-Bit', nIn: 4, nOut: 4, par: 2,
    goal: '4-Bit twist: mash gates until all 8 test patterns light up green.',
    cases: fromMasks(4, [0b0000, 0b0001, 0b0010, 0b0101, 0b1010, 0b1100, 0b1110, 0b1111]),
    targetFn: (b) => [b[3] ^ b[2], b[0], b[1], b[2] ^ 1],
  },
  {
    id: 5, name: '4-Bit Gray Code', bitsTag: '4-Bit', nIn: 4, nOut: 4, par: 3,
    goal: '4-Bit Gray Code: each lower light XORs adjacent inputs; bottom passes through.',
    cases: fromMasks(4, [0b0000, 0b0001, 0b0011, 0b0100, 0b0110, 0b1001, 0b1011, 0b1111]),
    targetFn: (b) => [b[1] ^ b[0], b[2] ^ b[1], b[3] ^ b[2], b[3]],
  },
  {
    id: 6, name: '4-Bit Incrementer (+1)', bitsTag: '4-Bit', nIn: 4, nOut: 4, par: 6,
    goal: 'Add +1 to the 4-bit input pattern (wrapping 15 → 0).',
    cases: fromMasks(4, [0b0000, 0b0001, 0b0011, 0b0101, 0b0111, 0b1010, 0b1101, 0b1111]),
    targetFn: (b) => {
      const v = ((b[0] | (b[1] << 1) | (b[2] << 2) | (b[3] << 3)) + 1) & 0xF;
      return [v & 1, (v >> 1) & 1, (v >> 2) & 1, (v >> 3) & 1];
    },
  },
  {
    id: 7, name: 'Dual 3-Bit Mixer', bitsTag: '6-Bit', nIn: 6, nOut: 6, par: 6,
    goal: 'Mix top 3 lights with bottom 3 lights: top 3 outputs = XOR, bottom 3 = AND.',
    cases: fromMasks(6, [0b000000, 0b001101, 0b101011, 0b111000, 0b010110, 0b110111, 0b100101, 0b111111]),
    targetFn: (b) => [b[0] ^ b[3], b[1] ^ b[4], b[2] ^ b[5], b[0] & b[3], b[1] & b[4], b[2] & b[5]],
  },
  {
    id: 8, name: '8-Bit Nibble Scrambler', bitsTag: '8-Bit', nIn: 8, nOut: 8, par: 5,
    goal: 'Full 8-bit loom: XOR halves into top 4, pass 0–2 into 4–6, invert 3 into 7.',
    cases: fromMasks(8, [0x00, 0x0F, 0xF0, 0xAA, 0x55, 0x3C, 0xC9, 0xFF]),
    targetFn: (b) => [
      b[0] ^ b[4], b[1] ^ b[5], b[2] ^ b[6], b[3] ^ b[7],
      b[0], b[1], b[2], b[3] ^ 1,
    ],
  },
  {
    id: 9, name: '8-Bit Byte Weaver (Boss)', bitsTag: '8-Bit', nIn: 8, nOut: 8, par: 7,
    goal: 'Grand Finale: Full 8-Bit Gray Code weave across all 8 test vectors!',
    cases: fromMasks(8, [0x00, 0x01, 0x55, 0xAA, 0x33, 0xCC, 0x8F, 0xFF]),
    targetFn: (b) => [
      b[1] ^ b[0], b[2] ^ b[1], b[3] ^ b[2], b[4] ^ b[3],
      b[5] ^ b[4], b[6] ^ b[5], b[7] ^ b[6], b[7],
    ],
  },
];

function generateEndlessLevel(round) {
  let seed = (round * 2654435761 + 0x9E3779B9) >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const ops = [
    (a, b) => a ^ b,
    (a, b) => a & b,
    (a, b) => a | b,
    (a, b) => (a ^ b) ^ 1,
  ];
  const rules = [];
  let par = 0;
  for (let i = 0; i < 8; i++) {
    const r = rand();
    if (r < 0.22) {
      const src = Math.floor(rand() * 8);
      rules.push((b) => b[src] ^ 1);
      par += 1;
    } else if (r < 0.35) {
      const src = (i + 1 + Math.floor(rand() * 7)) % 8;
      rules.push((b) => b[src]);
    } else {
      const a = Math.floor(rand() * 8);
      let bIdx = Math.floor(rand() * 8);
      if (bIdx === a) bIdx = (a + 1) % 8;
      const fn = ops[Math.floor(rand() * ops.length)];
      rules.push((b) => fn(b[a], b[bIdx]));
      par += 1;
    }
  }
  const masks = [0x00, 0xFF, 0xAA, 0x55];
  for (let k = 0; k < 4; k++) masks.push(Math.floor(rand() * 256));
  return {
    id: 100 + round,
    name: `Endless 8-Bit #${round}`,
    bitsTag: '8-Bit',
    nIn: 8,
    nOut: 8,
    par: Math.max(4, par),
    goal: 'Procedural 8-Bit Forge: match every glowing target light across all 8 test cases.',
    cases: fromMasks(8, masks),
    targetFn: (b) => rules.map((fn) => fn(b)),
  };
}

// ---------- State ----------
const state = {
  levelIdx: 0,
  endlessMode: false,
  endlessRound: 1,
  activeLevel: LEVELS[0],
  clearedLevels: new Set(),
  score: 0,
  won: false,
  muted: false,

  nextGateId: 1,
  gates: [], // { id, type, nx, ny, val } — normalized (0..1) like special.js!
  wires: [], // { id, from: { kind:'in'|'gate', idx|id }, to: { kind:'out'|'gate', idx|id, port } }
  nextWireId: 1,
  undoStack: [],

  activeCaseIdx: 0,
  manualMode: false,
  manualInputs: [],
  caseResults: [],
  liveInVals: [],
  liveOutVals: [],
  liveGateVals: new Map(),
  hasCycle: false,

  width: 640,
  height: 460,
  dpr: 1,
  mouseX: 0,
  mouseY: 0,
  hoverPort: null,
  snapPort: null,
  hoverWireId: null,
  hoverGateId: null,
  hoverDeleteGateId: null,
  selectedGateId: null,
  drag: null, // { mode:'gate', id, offX, offY } | { mode:'wire', fromPort, startX, startY, x, y, moved }
  pendingWire: null,
  lastGateTapTs: 0,
  lastGateTapId: -1,
  particles: [],
  animTime: 0,
  toastTimer: null,
};

let canvas, ctx, audioCtx = null;

function playTone(freq, dur = 0.08, type = 'triangle', vol = 0.07) {
  if (state.muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + dur);
  } catch { /* audio unavailable */ }
}

function loadCleared() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) state.clearedLevels = new Set(arr);
    }
  } catch { /* ignore */ }
}

function saveCleared() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.clearedLevels]));
  } catch { /* ignore */ }
}

function showToast(msg, ms = 2200) {
  const el = $('bw-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

function pushUndo() {
  state.undoStack.push({
    gates: state.gates.map((g) => ({ ...g })),
    wires: state.wires.map((w) => ({ id: w.id, from: { ...w.from }, to: { ...w.to } })),
  });
  if (state.undoStack.length > 40) state.undoStack.shift();
}

function doUndo() {
  if (state.undoStack.length === 0) return;
  const snap = state.undoStack.pop();
  state.gates = snap.gates;
  state.wires = snap.wires;
  state.pendingWire = null;
  state.selectedGateId = null;
  playTone(300, 0.06, 'sine', 0.05);
  evaluateAll(false);
}

// ---------- Layout & Geometry (Responsive Mobile + Desktop) ----------
function getGateDims(type) {
  const compact = state.width < 520;
  const def = GATE_MAP.get(type);
  const w = compact ? 58 : 66;
  const h = def && def.inputs === 3 ? (compact ? 48 : 54) : (compact ? 38 : 42);
  return { w, h };
}

function getLayout() {
  const lvl = state.activeLevel;
  const compact = state.width < 520;
  const lightR = lvl.nIn >= 8 ? (compact ? 11 : 14) : (compact ? 15 : 18);
  const padX = compact ? 24 : 36;
  const padTop = compact ? 26 : 30;
  const padBot = compact ? 24 : 28;
  const usableH = Math.max(140, state.height - padTop - padBot);

  const inCx = padX;
  const outCx = state.width - padX;
  const inPortX = inCx + lightR + 6;
  const outPortX = outCx - lightR - 6;

  const midStart = inPortX + (compact ? 16 : 26);
  const midEnd = outPortX - (compact ? 16 : 26);
  const gateW = compact ? 58 : 66;
  const gateH = compact ? 42 : 46;
  const spanX = Math.max(20, midEnd - midStart - gateW);
  const spanY = Math.max(20, usableH - gateH);

  const inPins = [];
  const inStep = usableH / lvl.nIn;
  for (let i = 0; i < lvl.nIn; i++) {
    const cy = padTop + inStep * (i + 0.5);
    inPins.push({ idx: i, cx: inCx, cy, r: lightR, portX: inPortX, portY: cy });
  }

  const outPins = [];
  const outStep = usableH / lvl.nOut;
  for (let i = 0; i < lvl.nOut; i++) {
    const cy = padTop + outStep * (i + 0.5);
    outPins.push({ idx: i, cx: outCx, cy, r: lightR, portX: outPortX, portY: cy });
  }

  return { inPins, outPins, midStart, midEnd, topPad: padTop, spanX, spanY, lightR };
}

function getGateRect(g, lay = getLayout()) {
  const { w, h } = getGateDims(g.type);
  const x = Math.round(lay.midStart + Math.max(0, Math.min(1, g.nx)) * lay.spanX);
  const y = Math.round(lay.topPad + Math.max(0, Math.min(1, g.ny)) * lay.spanY);
  const cy = y + h / 2;
  const def = GATE_MAP.get(g.type);
  const isCurved = g.type === 'OR' || g.type === 'NOR';
  const isXor = g.type === 'XOR' || g.type === 'XNOR';
  const inOff = isXor ? 3 : (isCurved ? 6 : 0);

  const inputs = [];
  if (def.inputs === 1) {
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 0, x: x + inOff, y: cy });
  } else if (def.inputs === 2) {
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 0, x: x + inOff, y: y + h * 0.28 });
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 1, x: x + inOff, y: y + h * 0.72 });
  } else {
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 0, x: x, y: y + h * 0.20 });
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 1, x: x, y: y + h * 0.50 });
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 2, x: x, y: y + h * 0.80 });
  }
  const output = { role: 'src', kind: 'gate', id: g.id, x: x + w, y: cy };
  return { x, y, w, h, cy, inputs, output, delX: x + w - 4, delY: y - 6, delR: 9 };
}

function getPortCoords(ref, role, lay = getLayout()) {
  if (role === 'src') {
    if (ref.kind === 'in') {
      const p = lay.inPins[ref.idx];
      return p ? { x: p.portX, y: p.portY } : null;
    }
    const g = state.gates.find((x) => x.id === ref.id);
    return g ? getGateRect(g, lay).output : null;
  }
  if (ref.kind === 'out') {
    const p = lay.outPins[ref.idx];
    return p ? { x: p.portX, y: p.portY } : null;
  }
  const g = state.gates.find((x) => x.id === ref.id);
  return g ? (getGateRect(g, lay).inputs[ref.port] || null) : null;
}

function getAllPorts(lay = getLayout()) {
  const ports = [];
  for (const p of lay.inPins) {
    ports.push({ role: 'src', kind: 'in', idx: p.idx, x: p.portX, y: p.portY });
  }
  for (const p of lay.outPins) {
    ports.push({ role: 'dst', kind: 'out', idx: p.idx, x: p.portX, y: p.portY });
  }
  for (const g of state.gates) {
    const gr = getGateRect(g, lay);
    for (const inp of gr.inputs) ports.push(inp);
    ports.push(gr.output);
  }
  return ports;
}

// ---------- ANSI/IEEE Logic Gate Symbol Renderer (from index.html / special.js) ----------
function drawGateSymbol(type, x, y, w, hh, fill, stroke) {
  const cy = y + hh / 2;
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const hasBubble = type === 'NOT' || type === 'NAND' || type === 'NOR' || type === 'XNOR';
  const bubR = 4.2;
  const bw = hasBubble ? w - bubR * 2 : w;

  if (type === 'NOT') {
    ctx.beginPath();
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x + bw, cy);
    ctx.lineTo(x, y + hh - 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (type === 'AND' || type === 'NAND') {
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
  } else if (type === 'MUX') {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + bw, y + hh * 0.18);
    ctx.lineTo(x + bw, y + hh * 0.82);
    ctx.lineTo(x, y + hh);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // OR / NOR / XOR / XNOR
    const isXor = type === 'XOR' || type === 'XNOR';
    const ox = isXor ? x + 6 : x;
    const gw = isXor ? bw - 6 : bw;
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.quadraticCurveTo(ox + gw * 0.55, y, ox + gw, cy);
    ctx.quadraticCurveTo(ox + gw * 0.55, y + hh, ox, y + hh);
    ctx.quadraticCurveTo(ox + gw * 0.24, cy, ox, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (isXor) {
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

// ---------- Circuit Simulation ----------
function simulateOnce(inBits) {
  const gateVals = new Map();
  for (const g of state.gates) gateVals.set(g.id, 0);

  const incoming = new Map();
  for (const w of state.wires) {
    const k = w.to.kind === 'out' ? `out:${w.to.idx}` : `gate:${w.to.id}:${w.to.port}`;
    incoming.set(k, w.from);
  }

  const readSrc = (from) => {
    if (!from) return null;
    if (from.kind === 'in') return inBits[from.idx] ? 1 : 0;
    return gateVals.has(from.id) ? gateVals.get(from.id) : 0;
  };

  const maxPasses = Math.max(2, state.gates.length + 2);
  let changed = true;
  let passes = 0;
  while (changed && passes < maxPasses) {
    changed = false;
    passes++;
    for (const g of state.gates) {
      const def = GATE_MAP.get(g.type);
      const args = [];
      for (let p = 0; p < def.inputs; p++) {
        const src = incoming.get(`gate:${g.id}:${p}`);
        const v = readSrc(src);
        args.push(v === null ? 0 : v);
      }
      const nextV = def.fn(...args) & 1;
      if (nextV !== gateVals.get(g.id)) {
        gateVals.set(g.id, nextV);
        changed = true;
      }
    }
  }

  const hasCycle = changed && state.gates.length > 0;

  const outVals = [];
  for (let i = 0; i < state.activeLevel.nOut; i++) {
    const src = incoming.get(`out:${i}`);
    outVals.push(src ? readSrc(src) : null);
  }

  return { gateVals, outVals, hasCycle };
}

function evaluateAll(allowWin = true) {
  const lvl = state.activeLevel;
  let anyCycle = false;
  const results = [];

  for (const cBits of lvl.cases) {
    const sim = simulateOnce(cBits);
    if (sim.hasCycle) anyCycle = true;
    const target = lvl.targetFn(cBits);
    let pass = true;
    for (let i = 0; i < lvl.nOut; i++) {
      if (sim.outVals[i] === null || sim.outVals[i] !== target[i]) {
        pass = false;
        break;
      }
    }
    results.push({ pass, outVals: sim.outVals, targetVals: target, inVals: cBits });
  }

  state.caseResults = results;
  state.hasCycle = anyCycle;

  const displayIn = state.manualMode
    ? state.manualInputs
    : lvl.cases[Math.min(state.activeCaseIdx, lvl.cases.length - 1)];
  const liveSim = simulateOnce(displayIn);
  state.liveInVals = [...displayIn];
  state.liveOutVals = liveSim.outVals;
  state.liveGateVals = liveSim.gateVals;
  for (const g of state.gates) {
    g.val = liveSim.gateVals.get(g.id) || 0;
  }

  updateHUD();

  const passCount = results.filter((r) => r.pass).length;
  if (allowWin && !state.won && !anyCycle && passCount === results.length && results.length > 0) {
    triggerWin();
  }
}

function triggerWin() {
  state.won = true;
  const lvl = state.activeLevel;
  const nGates = state.gates.length;
  const nWires = state.wires.length;

  let styleRank = '⚡ Minimalist Architect';
  if (nGates > lvl.par + 7) styleRank = '🍝 Glorious Ramshackle';
  else if (nGates > lvl.par + 3) styleRank = '🧬 Organic Weaver';
  else if (nGates > lvl.par) styleRank = '🔧 Pragmatic Tinkerer';

  const bonus = 500 + lvl.nOut * 120 + Math.max(0, (lvl.par + 4 - nGates) * 40);
  state.score += bonus;

  const { outPins } = getLayout();
  for (const p of outPins) spawnSparks(p.cx, p.cy, '#4ade80', 14);
  playTone(523.25, 0.14, 'triangle', 0.11);
  setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.11), 95);
  setTimeout(() => playTone(783.99, 0.22, 'triangle', 0.12), 190);
  setTimeout(() => playTone(1046.5, 0.30, 'sine', 0.12), 290);

  let badgeLine = '';
  if (!state.endlessMode) {
    state.clearedLevels.add(lvl.id);
    saveCleared();
    recordLevelUnlock('bit_weave', lvl.id + 1, lvl.name);
    if (state.clearedLevels.size >= LEVELS.length && !getGameCompletion('bit_weave')) {
      const rec = markGameCompleted('bit_weave', {
        score: state.score,
        level: LEVELS.length,
        meta: { cleared: LEVELS.length },
      });
      if (rec && rec.code) badgeLine = ` 🏆 GRANDMASTER BADGE: ${rec.code}`;
    }
  }

  $('bw-win-kicker').textContent = state.endlessMode
    ? `ENDLESS ROUND #${state.endlessRound} CLEARED`
    : `LEVEL ${lvl.id + 1}/${LEVELS.length} CLEARED`;
  $('bw-win-title').textContent = `🧬 ${lvl.name} — All ${lvl.cases.length} Tests Green!`;
  $('bw-win-desc').textContent = `Your ${nGates}-gate organic contraption passed every light pattern (+${bonus} pts).${badgeLine}`;
  $('bw-win-style').textContent = styleRank;
  $('bw-win-gates').textContent = `${nGates} (par ${lvl.par})`;
  $('bw-win-wires').textContent = String(nWires);
  $('bw-btn-next').textContent = state.endlessMode
    ? `Endless #${state.endlessRound + 1} →`
    : (lvl.id + 1 < LEVELS.length ? 'Next Level →' : '∞ Enter Endless 8-Bit');

  updateHUD();
  $('bw-win-modal').hidden = false;
}

// ---------- HUD & Modals ----------
function updateHUD() {
  const lvl = state.activeLevel;
  const passCount = state.caseResults.filter((r) => r.pass).length;
  $('bw-pass-stat').textContent = `${passCount} / ${lvl.cases.length}`;
  $('bw-gate-count').textContent = String(state.gates.length);
  $('bw-wire-count').textContent = String(state.wires.length);
  $('bw-score').textContent = String(state.score);
  $('bw-cycle-warn').hidden = !state.hasCycle;

  const comp = getGameCompletion('bit_weave');
  $('bw-trophy-pill').textContent = comp
    ? `🏆 ${state.clearedLevels.size}/${LEVELS.length} · ${comp.code}`
    : `🏆 ${state.clearedLevels.size}/${LEVELS.length}`;

  const strip = $('bw-tests-strip');
  strip.textContent = '';
  state.caseResults.forEach((res, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bw-test-pill ${res.pass ? 'pass' : 'fail'}${!state.manualMode && state.activeCaseIdx === idx ? ' active' : ''}`;
    btn.textContent = `T${idx + 1} ${res.pass ? '✓' : '✗'}`;
    btn.addEventListener('click', () => {
      state.manualMode = false;
      state.activeCaseIdx = idx;
      playTone(460, 0.05, 'sine', 0.05);
      evaluateAll(false);
    });
    strip.appendChild(btn);
  });

  if (state.manualMode) {
    const poke = document.createElement('span');
    poke.className = 'bw-test-pill active';
    poke.textContent = 'POKE';
    strip.appendChild(poke);
  }
}

function loadLevel(idx, isEndless = false) {
  state.endlessMode = isEndless;
  const lvl = isEndless
    ? generateEndlessLevel(state.endlessRound)
    : LEVELS[Math.max(0, Math.min(LEVELS.length - 1, idx))];
  state.levelIdx = isEndless ? state.levelIdx : lvl.id;
  state.activeLevel = lvl;
  state.gates = [];
  state.wires = [];
  state.undoStack = [];
  state.pendingWire = null;
  state.drag = null;
  state.selectedGateId = null;
  state.won = false;
  state.activeCaseIdx = 0;
  state.manualMode = false;
  state.manualInputs = new Array(lvl.nIn).fill(0);

  $('bw-level-badge').textContent = isEndless
    ? `∞ ${lvl.name}`
    : `LVL ${lvl.id + 1}/${LEVELS.length} · ${lvl.name} (${lvl.bitsTag})`;
  $('bw-goal-text').textContent = lvl.goal;
  $('bw-win-modal').hidden = true;
  $('bw-levels-modal').hidden = true;

  evaluateAll(false);
}

function openLevelsModal() {
  const grid = $('bw-level-grid');
  grid.textContent = '';
  for (const lvl of LEVELS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bw-lvl-card${state.clearedLevels.has(lvl.id) ? ' cleared' : ''}${!state.endlessMode && state.activeLevel.id === lvl.id ? ' current' : ''}`;

    const top = document.createElement('div');
    top.className = 'bw-lvl-top';
    const num = document.createElement('span');
    num.textContent = `LVL ${lvl.id + 1}`;
    const st = document.createElement('span');
    st.textContent = state.clearedLevels.has(lvl.id) ? '✓ Cleared' : lvl.bitsTag;
    top.append(num, st);

    const nm = document.createElement('div');
    nm.className = 'bw-lvl-name';
    nm.textContent = lvl.name;

    const meta = document.createElement('div');
    meta.className = 'bw-lvl-meta';
    meta.textContent = `${lvl.nIn} in → ${lvl.nOut} out · ${lvl.cases.length} tests`;

    btn.append(top, nm, meta);
    btn.addEventListener('click', () => loadLevel(lvl.id, false));
    grid.appendChild(btn);
  }
  $('bw-levels-modal').hidden = false;
}

// ---------- Gate Spawn + Auto-Connect (just like index.html / special.js!) ----------
function setWireDirect(fromRef, toRef) {
  state.wires = state.wires.filter((w) => {
    if (toRef.kind === 'out') return !(w.to.kind === 'out' && w.to.idx === toRef.idx);
    return !(w.to.kind === 'gate' && w.to.id === toRef.id && w.to.port === toRef.port);
  });
  state.wires.push({ id: state.nextWireId++, from: fromRef, to: toRef });
}

function spawnGate(type) {
  const def = GATE_MAP.get(type);
  if (!def) return;
  pushUndo();

  const lvl = state.activeLevel;
  const idx = state.gates.length;

  // Clean left-to-right tree placement (matching special.js presetPos)
  const presetPos = [
    [0.20, 0.20],
    [0.20, 0.74],
    [0.54, 0.47],
    [0.54, 0.18],
    [0.54, 0.76],
    [0.84, 0.47],
    [0.84, 0.18],
    [0.84, 0.76],
  ];
  const [nx, ny] = presetPos[idx] || [
    Math.min(0.88, 0.18 + ((Math.floor(idx / 4) * 0.26) % 0.72)),
    [0.14, 0.38, 0.62, 0.86][idx % 4],
  ];

  const gate = { id: state.nextGateId++, type, nx, ny, val: 0 };
  const prevGates = [...state.gates];
  state.gates.push(gate);
  state.selectedGateId = gate.id;

  // Auto-connect inputs like index.html's gates module:
  // Early gates pull from input lights; later gates chain from previous gates!
  const nIn = lvl.nIn;
  const pickAutoSources = () => {
    if (prevGates.length >= 2 && idx >= Math.min(2, Math.ceil(nIn / 2))) {
      // Chain from the two most recent gates
      const gA = prevGates[prevGates.length - 2];
      const gB = prevGates[prevGates.length - 1];
      if (def.inputs === 1) return [{ kind: 'gate', id: gB.id }];
      if (def.inputs === 2) return [{ kind: 'gate', id: gA.id }, { kind: 'gate', id: gB.id }];
      return [{ kind: 'gate', id: gA.id }, { kind: 'gate', id: gB.id }, { kind: 'in', idx: nIn - 1 }];
    }
    const base = (idx * 2) % nIn;
    if (def.inputs === 1) return [{ kind: 'in', idx: idx % nIn }];
    if (def.inputs === 2) return [{ kind: 'in', idx: base }, { kind: 'in', idx: (base + 1) % nIn }];
    return [{ kind: 'in', idx: 0 }, { kind: 'in', idx: Math.min(1, nIn - 1) }, { kind: 'in', idx: Math.min(2, nIn - 1) }];
  };

  const srcs = pickAutoSources();
  srcs.forEach((srcRef, pIdx) => {
    setWireDirect(srcRef, { kind: 'gate', id: gate.id, port: pIdx });
  });

  // Auto-connect output to the first unwired Output Light on the right!
  const wiredOuts = new Set(state.wires.filter((w) => w.to.kind === 'out').map((w) => w.to.idx));
  for (let oi = 0; oi < lvl.nOut; oi++) {
    if (!wiredOuts.has(oi)) {
      setWireDirect({ kind: 'gate', id: gate.id }, { kind: 'out', idx: oi });
      break;
    }
  }

  const gr = getGateRect(gate);
  spawnSparks(gr.x + gr.w / 2, gr.cy, '#4ade80', 10);
  playTone(440, 0.06, 'triangle', 0.07);
  evaluateAll(true);
}

function deleteGate(gateId) {
  const idx = state.gates.findIndex((g) => g.id === gateId);
  if (idx === -1) return;
  pushUndo();
  const g = state.gates[idx];
  const gr = getGateRect(g);
  state.gates.splice(idx, 1);
  state.wires = state.wires.filter((w) =>
    !(w.from.kind === 'gate' && w.from.id === gateId) &&
    !(w.to.kind === 'gate' && w.to.id === gateId)
  );
  if (state.selectedGateId === gateId) state.selectedGateId = null;
  spawnSparks(gr.x + gr.w / 2, gr.cy, '#f87171', 10);
  playTone(220, 0.07, 'sawtooth', 0.05);
  evaluateAll(false);
}

function connectPorts(srcPort, dstPort) {
  if (srcPort.kind === 'gate' && dstPort.kind === 'gate' && srcPort.id === dstPort.id) {
    showToast('Cannot wire a gate directly to itself');
    return;
  }
  pushUndo();
  const fromRef = srcPort.kind === 'in'
    ? { kind: 'in', idx: srcPort.idx }
    : { kind: 'gate', id: srcPort.id };
  const toRef = dstPort.kind === 'out'
    ? { kind: 'out', idx: dstPort.idx }
    : { kind: 'gate', id: dstPort.id, port: dstPort.port };

  setWireDirect(fromRef, toRef);
  spawnSparks(dstPort.x, dstPort.y, '#4ade80', 9);
  playTone(580, 0.07, 'triangle', 0.08);
  evaluateAll(true);
}

function deleteWire(wireId) {
  const idx = state.wires.findIndex((w) => w.id === wireId);
  if (idx === -1) return;
  pushUndo();
  state.wires.splice(idx, 1);
  playTone(260, 0.06, 'sine', 0.06);
  evaluateAll(false);
}

function spawnSparks(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 1.1 + Math.random() * 2.6;
    state.particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1.0, color });
  }
}

// ---------- Hit Testing ----------
function hitTestPort(x, y, radius = 20, roleFilter = null) {
  const ports = getAllPorts();
  let best = null;
  let bestD = radius;
  for (const p of ports) {
    if (roleFilter && p.role !== roleFilter) continue;
    const d = Math.hypot(x - p.x, y - p.y);
    if (d <= bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function hitTestGate(x, y) {
  const lay = getLayout();
  for (let i = state.gates.length - 1; i >= 0; i--) {
    const g = state.gates[i];
    const gr = getGateRect(g, lay);
    const onDelete = Math.hypot(x - gr.delX, y - gr.delY) <= gr.delR + 6;
    if (onDelete) return { gate: g, gr, onDelete: true };
    if (x >= gr.x - 8 && x <= gr.x + gr.w + 8 && y >= gr.y - 8 && y <= gr.y + gr.h + 8) {
      return { gate: g, gr, onDelete: false };
    }
  }
  return null;
}

function hitTestInLight(x, y) {
  const { inPins } = getLayout();
  for (const p of inPins) {
    if (Math.hypot(x - p.cx, y - p.cy) <= p.r + 8) return p.idx;
  }
  return -1;
}

function wireBezierPts(p0, p1) {
  const dx = Math.max(38, Math.abs(p1.x - p0.x) * 0.45);
  return {
    x0: p0.x, y0: p0.y,
    cx1: p0.x + dx, y1c: p0.y,
    cx2: p1.x - dx, y2c: p1.y,
    x1: p1.x, y1: p1.y,
  };
}

function evalBezier(b, t) {
  const u = 1 - t;
  return {
    x: u * u * u * b.x0 + 3 * u * u * t * b.cx1 + 3 * u * t * t * b.cx2 + t * t * t * b.x1,
    y: u * u * u * b.y0 + 3 * u * u * t * b.y1c + 3 * u * t * t * b.y2c + t * t * t * b.y1,
  };
}

function hitTestWire(x, y) {
  const lay = getLayout();
  let bestId = null;
  let bestD = 10;
  for (const w of state.wires) {
    const p0 = getPortCoords(w.from, 'src', lay);
    const p1 = getPortCoords(w.to, 'dst', lay);
    if (!p0 || !p1) continue;
    const b = wireBezierPts(p0, p1);
    for (let s = 1; s < 20; s++) {
      const pt = evalBezier(b, s / 20);
      const d = Math.hypot(x - pt.x, y - pt.y);
      if (d < bestD) {
        bestD = d;
        bestId = w.id;
      }
    }
  }
  return bestId;
}

// ---------- Pointer & Keyboard Events (PointerCapture for effortless mobile dragging!) ----------
function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function onPointerDown(e) {
  if (e.button === 2) return;
  const { x, y } = getCanvasPos(e);
  state.mouseX = x;
  state.mouseY = y;

  // 1. Delete '×' badge on hovered/selected gate
  const hitG = hitTestGate(x, y);
  if (hitG && hitG.onDelete && (state.hoverGateId === hitG.gate.id || state.selectedGateId === hitG.gate.id)) {
    deleteGate(hitG.gate.id);
    return;
  }

  // 2. Ports (drag-to-wire OR tap-to-wire)
  const port = hitTestPort(x, y, 20);
  if (port) {
    if (state.pendingWire && state.pendingWire.role !== port.role) {
      const src = state.pendingWire.role === 'src' ? state.pendingWire : port;
      const dst = state.pendingWire.role === 'dst' ? state.pendingWire : port;
      connectPorts(src, dst);
      state.pendingWire = null;
      return;
    }
    canvas.setPointerCapture?.(e.pointerId);
    state.drag = { mode: 'wire', fromPort: port, startX: x, startY: y, x, y, moved: false };
    state.snapPort = null;
    playTone(500, 0.04, 'sine', 0.05);
    return;
  }

  // 3. Gate body (smooth drag OR double-tap to delete)
  if (hitG) {
    const now = performance.now();
    if (state.lastGateTapId === hitG.gate.id && (now - state.lastGateTapTs) < 340) {
      state.lastGateTapId = -1;
      deleteGate(hitG.gate.id);
      return;
    }
    state.lastGateTapId = hitG.gate.id;
    state.lastGateTapTs = now;
    state.pendingWire = null;
    state.selectedGateId = hitG.gate.id;

    // Bring gate to top z-order
    const idx = state.gates.indexOf(hitG.gate);
    if (idx !== -1) {
      state.gates.splice(idx, 1);
      state.gates.push(hitG.gate);
    }

    canvas.setPointerCapture?.(e.pointerId);
    state.drag = { mode: 'gate', id: hitG.gate.id, offX: x - hitG.gr.x, offY: y - hitG.gr.y };
    canvas.style.cursor = 'grabbing';
    return;
  }

  // 4. Input light orb on left rail (tap to poke 0/1)
  const inIdx = hitTestInLight(x, y);
  if (inIdx !== -1) {
    state.pendingWire = null;
    if (!state.manualMode) {
      state.manualMode = true;
      state.manualInputs = [...state.liveInVals];
    }
    state.manualInputs[inIdx] ^= 1;
    playTone(state.manualInputs[inIdx] ? 640 : 360, 0.05, 'triangle', 0.06);
    evaluateAll(false);
    return;
  }

  // 5. Cancel pending wire or snip wire
  if (state.pendingWire) {
    state.pendingWire = null;
    return;
  }

  const wId = hitTestWire(x, y);
  if (wId !== null) {
    deleteWire(wId);
    return;
  }

  state.selectedGateId = null;
}

function onPointerMove(e) {
  const { x, y } = getCanvasPos(e);
  state.mouseX = x;
  state.mouseY = y;

  if (state.drag?.mode === 'gate') {
    const g = state.gates.find((item) => item.id === state.drag.id);
    if (g) {
      const lay = getLayout();
      const gx = x - state.drag.offX;
      const gy = y - state.drag.offY;
      g.nx = Math.max(0, Math.min(1, (gx - lay.midStart) / lay.spanX));
      g.ny = Math.max(0, Math.min(1, (gy - lay.topPad) / lay.spanY));
    }
    return;
  }

  if (state.drag?.mode === 'wire') {
    state.drag.x = x;
    state.drag.y = y;
    if (Math.hypot(x - state.drag.startX, y - state.drag.startY) > 6) state.drag.moved = true;
    const wantRole = state.drag.fromPort.role === 'src' ? 'dst' : 'src';
    state.snapPort = hitTestPort(x, y, 28, wantRole);
    return;
  }

  state.hoverPort = hitTestPort(x, y, 20);
  const hitG = state.hoverPort ? null : hitTestGate(x, y);
  state.hoverGateId = hitG ? hitG.gate.id : null;
  state.hoverDeleteGateId = hitG && hitG.onDelete ? hitG.gate.id : null;
  state.hoverWireId = (!state.hoverPort && !hitG && !state.pendingWire) ? hitTestWire(x, y) : null;

  if (state.hoverPort) canvas.style.cursor = 'crosshair';
  else if (state.hoverDeleteGateId) canvas.style.cursor = 'pointer';
  else if (state.hoverGateId) canvas.style.cursor = 'grab';
  else if (state.hoverWireId || hitTestInLight(x, y) !== -1) canvas.style.cursor = 'pointer';
  else canvas.style.cursor = 'default';
}

function onPointerUp(e) {
  if (!state.drag) return;
  const drag = state.drag;
  state.drag = null;
  canvas.releasePointerCapture?.(e.pointerId);
  canvas.style.cursor = 'default';

  if (drag.mode === 'wire') {
    const snap = state.snapPort;
    state.snapPort = null;
    if (snap) {
      const src = drag.fromPort.role === 'src' ? drag.fromPort : snap;
      const dst = drag.fromPort.role === 'dst' ? drag.fromPort : snap;
      state.pendingWire = null;
      connectPorts(src, dst);
      return;
    }
    if (!drag.moved) {
      // Tap-to-connect toggle
      state.pendingWire = (state.pendingWire && samePort(state.pendingWire, drag.fromPort))
        ? null
        : drag.fromPort;
    }
  }
}

function onContextMenu(e) {
  e.preventDefault();
  const { x, y } = getCanvasPos(e);
  state.pendingWire = null;

  const hitG = hitTestGate(x, y);
  if (hitG) {
    deleteGate(hitG.gate.id);
    return;
  }
  const wId = hitTestWire(x, y);
  if (wId !== null) deleteWire(wId);
}

function samePort(a, b) {
  if (!a || !b) return false;
  return a.role === b.role && a.kind === b.kind && a.idx === b.idx && a.id === b.id && a.port === b.port;
}

// ---------- Rendering (Exact index.html Gate Aesthetics + Pure Light Orbs) ----------
function drawLightOrb(cx, cy, r, isLit, colorHex, glowRgba) {
  ctx.save();
  if (isLit) {
    const rad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r * 2.1);
    rad.addColorStop(0, glowRgba);
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lamp body
  const orb = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.28, r * 0.1, cx, cy, r);
  if (isLit) {
    orb.addColorStop(0, '#ecfdf5');
    orb.addColorStop(0.45, colorHex);
    orb.addColorStop(1, '#15803d');
  } else {
    orb.addColorStop(0, '#2a364f');
    orb.addColorStop(0.65, '#151d2e');
    orb.addColorStop(1, '#0b101c');
  }
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isLit ? '#bbf7d0' : '#334155';
  ctx.lineWidth = isLit ? 2 : 1.5;
  ctx.stroke();
  ctx.restore();
}

function render(now) {
  state.animTime = now * 0.001;
  ctx.clearRect(0, 0, state.width, state.height);

  // Clean schematic dot grid (matching special.js)
  ctx.fillStyle = '#1b2333';
  for (let gx = 16; gx < state.width; gx += 20) {
    for (let gy = 16; gy < state.height; gy += 20) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  const lay = getLayout();
  const sigHi = '#4ade80';
  const sigLo = '#64748b';
  const gateBg = '#1b2436';
  const gateBd = '#475569';
  const accent = '#38bdf8';

  // 1. Wires (smooth organic Bezier cables, glowing green on 1, slate on 0)
  for (const w of state.wires) {
    const p0 = getPortCoords(w.from, 'src', lay);
    const p1 = getPortCoords(w.to, 'dst', lay);
    if (!p0 || !p1) continue;
    const val = w.from.kind === 'in'
      ? (state.liveInVals[w.from.idx] ? 1 : 0)
      : (state.liveGateVals.get(w.from.id) ? 1 : 0);
    const hovered = state.hoverWireId === w.id;
    const b = wireBezierPts(p0, p1);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y0);
    ctx.bezierCurveTo(b.cx1, b.y1c, b.cx2, b.y2c, b.x1, b.y1);
    ctx.lineCap = 'round';
    if (hovered) {
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 4.5;
      ctx.shadowColor = '#f87171';
      ctx.shadowBlur = 10;
    } else if (val === 1) {
      ctx.strokeStyle = sigHi;
      ctx.lineWidth = 3;
      ctx.shadowColor = 'rgba(74, 222, 128, 0.55)';
      ctx.shadowBlur = 9;
    } else {
      ctx.strokeStyle = sigLo;
      ctx.lineWidth = 2;
    }
    ctx.stroke();

    if (val === 1 && !hovered) {
      const t = (state.animTime * 0.72 + (w.id * 0.27)) % 1;
      const pt = evalBezier(b, t);
      ctx.fillStyle = '#dcfce7';
      ctx.shadowColor = sigHi;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Active drag/pending wire preview
  const activeFrom = state.drag?.mode === 'wire' ? state.drag.fromPort : state.pendingWire;
  if (activeFrom) {
    const endPt = state.snapPort
      ? { x: state.snapPort.x, y: state.snapPort.y }
      : { x: state.mouseX, y: state.mouseY };
    const p0 = activeFrom.role === 'src' ? { x: activeFrom.x, y: activeFrom.y } : endPt;
    const p1 = activeFrom.role === 'src' ? endPt : { x: activeFrom.x, y: activeFrom.y };
    const b = wireBezierPts(p0, p1);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = state.snapPort ? '#4ade80' : '#facc15';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y0);
    ctx.bezierCurveTo(b.cx1, b.y1c, b.cx2, b.y2c, b.x1, b.y1);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Left Rail: Pure Input Lights (Glowing = 1, Dull = 0, zero text!)
  for (const p of lay.inPins) {
    const val = state.liveInVals[p.idx] ? 1 : 0;
    // Short stem from light to port
    ctx.strokeStyle = val ? sigHi : sigLo;
    ctx.lineWidth = val ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(p.cx + p.r, p.cy);
    ctx.lineTo(p.portX, p.portY);
    ctx.stroke();

    drawLightOrb(p.cx, p.cy, p.r, val === 1, '#4ade80', 'rgba(74, 222, 128, 0.52)');
    drawPortDot(p.portX, p.portY, val === 1, isPortHighlighted('src', 'in', p.idx));
  }

  // 3. Right Rail: Pure Target Output Lights (Zero text!)
  // Outer ring = target state (glowing amber/cyan halo if target wants 1, dark ring if target wants 0)
  // Inner orb = live incoming signal (glowing green if 1, dull if 0)
  // Outer status arc = bright emerald when matched, soft red pulse when mismatched
  const targetVals = state.activeLevel.targetFn(state.liveInVals);
  for (const p of lay.outPins) {
    const cur = state.liveOutVals[p.idx];
    const tgt = targetVals[p.idx];
    const matched = cur !== null && cur === tgt;

    // Short stem from port to light
    ctx.strokeStyle = cur === 1 ? sigHi : sigLo;
    ctx.lineWidth = cur === 1 ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(p.portX, p.portY);
    ctx.lineTo(p.cx - p.r, p.cy);
    ctx.stroke();

    // Target outer ring (shows whether this output WANTS to be lit or dull)
    ctx.save();
    if (tgt === 1) {
      const aura = ctx.createRadialGradient(p.cx, p.cy, p.r * 0.7, p.cx, p.cy, p.r * 2.1);
      aura.addColorStop(0, matched ? 'rgba(74, 222, 128, 0.55)' : 'rgba(250, 204, 21, 0.45)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, p.r * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner bulb shows target brightness when matched, or live signal
    const lit = cur === 1;
    drawLightOrb(p.cx, p.cy, p.r * 0.84, lit, '#4ade80', 'rgba(74, 222, 128, 0.5)');

    // Target ring around bulb: bright gold/green when target=1, dark slate when target=0
    ctx.beginPath();
    ctx.arc(p.cx, p.cy, p.r + 3.5, 0, Math.PI * 2);
    ctx.strokeStyle = matched
      ? '#4ade80'
      : (tgt === 1 ? '#facc15' : '#475569');
    ctx.lineWidth = matched ? 2.6 : (tgt === 1 ? 2.6 : 1.6);
    if (!matched && cur === null) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small target core dot if target=1 and currently unlit so you can tell at a glance it WANTS glow
    if (tgt === 1 && !lit) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, Math.max(3, p.r * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    drawPortDot(p.portX, p.portY, cur === 1, isPortHighlighted('dst', 'out', p.idx));
  }

  // 4. ANSI/IEEE Logic Gate Symbols (exact index.html look!)
  for (const g of state.gates) {
    const gr = getGateRect(g, lay);
    const bit = g.val === 1;
    const isDragging = state.drag?.mode === 'gate' && state.drag.id === g.id;
    const isHover = state.hoverGateId === g.id || state.selectedGateId === g.id;
    const stroke = isDragging ? accent : (bit ? sigHi : (isHover ? '#e2e8f0' : gateBd));
    const fill = bit ? '#172d22' : gateBg;

    drawGateSymbol(g.type, gr.x, gr.y, gr.w, gr.h, fill, stroke);

    // Crisp gate label inside symbol (just like special.js)
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isNot = g.type === 'NOT';
    const isXor = g.type === 'XOR' || g.type === 'XNOR';
    const hasBub = g.type === 'NAND' || g.type === 'NOR' || g.type === 'XNOR';
    const textCx = isNot
      ? gr.x + gr.w * 0.34
      : (isXor ? gr.x + gr.w * 0.52 : (hasBub ? gr.x + gr.w * 0.40 : gr.x + gr.w * 0.46));
    ctx.fillText(g.type, textCx, gr.cy);

    // Delete '×' badge on hover/select
    if (isHover || isDragging) {
      ctx.save();
      ctx.fillStyle = '#f87171';
      ctx.beginPath();
      ctx.arc(gr.delX, gr.delY, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×', gr.delX, gr.delY + 0.5);
      ctx.restore();
    }

    // Ports on gate
    for (const inp of gr.inputs) {
      drawPortDot(inp.x, inp.y, false, isPortHighlighted('dst', 'gate', g.id, inp.port));
    }
    drawPortDot(gr.output.x, gr.output.y, bit, isPortHighlighted('src', 'gate', g.id));
  }

  // 5. Sparks
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx;
    pt.y += pt.vy;
    pt.life -= 0.035;
    if (pt.life <= 0) { state.particles.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = pt.life;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  requestAnimationFrame(render);
}

function isPortHighlighted(role, kind, idOrIdx, port = undefined) {
  const check = (p) => {
    if (!p || p.role !== role || p.kind !== kind) return false;
    if (kind === 'in' || kind === 'out') return p.idx === idOrIdx;
    if (role === 'src') return p.id === idOrIdx;
    return p.id === idOrIdx && p.port === port;
  };
  if (check(state.snapPort) || check(state.hoverPort)) return 'snap';
  const activeFrom = state.drag?.mode === 'wire' ? state.drag.fromPort : state.pendingWire;
  if (activeFrom && activeFrom.role !== role) return 'compat';
  return false;
}

function drawPortDot(x, y, isHigh, hl) {
  ctx.save();
  const r = hl === 'snap' ? 8 : (hl === 'compat' ? 6.5 : 4.8);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = hl === 'snap' ? '#facc15' : (isHigh ? '#4ade80' : '#1e293b');
  ctx.fill();
  ctx.strokeStyle = hl === 'snap' ? '#fef08a' : (hl === 'compat' ? '#38bdf8' : (isHigh ? '#bbf7d0' : '#64748b'));
  ctx.lineWidth = hl ? 2.2 : 1.6;
  ctx.stroke();
  ctx.restore();
}

// ---------- Resize & Boot ----------
function resizeCanvas() {
  const wrap = canvas.parentElement;
  const rect = wrap.getBoundingClientRect();
  state.width = Math.max(280, rect.width);
  state.height = Math.max(220, rect.height);
  state.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(state.width * state.dpr);
  canvas.height = Math.floor(state.height * state.dpr);
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}

function buildPalette() {
  const pal = $('bw-palette');
  pal.textContent = '';
  for (const def of GATE_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bw-gate-btn';
    btn.dataset.type = def.type;
    btn.title = `Add ${def.label} gate [${def.key}] — ${def.sub}`;

    const lbl = document.createElement('span');
    lbl.className = 'bw-gate-label';
    lbl.textContent = `+ ${def.label}`;

    btn.append(lbl);
    btn.addEventListener('click', () => spawnGate(def.type));
    pal.appendChild(btn);
  }
}

function init() {
  canvas = $('bw-canvas');
  ctx = canvas.getContext('2d');
  loadCleared();
  buildPalette();
  resizeCanvas();

  window.addEventListener('resize', resizeCanvas);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  $('bw-btn-levels').addEventListener('click', openLevelsModal);
  $('bw-btn-close-levels').addEventListener('click', () => { $('bw-levels-modal').hidden = true; });
  $('bw-btn-endless').addEventListener('click', () => {
    state.endlessRound = 1;
    loadLevel(0, true);
  });
  $('bw-btn-undo').addEventListener('click', doUndo);
  $('bw-btn-clear').addEventListener('click', () => {
    if (state.gates.length === 0 && state.wires.length === 0) return;
    pushUndo();
    state.gates = [];
    state.wires = [];
    state.pendingWire = null;
    state.selectedGateId = null;
    playTone(220, 0.08, 'sine', 0.06);
    evaluateAll(false);
  });
  $('bw-btn-mute').addEventListener('click', () => {
    state.muted = !state.muted;
    $('bw-btn-mute').textContent = state.muted ? '🔇' : '🔊';
  });
  $('bw-btn-help').addEventListener('click', () => { $('bw-help-modal').hidden = false; });
  $('bw-btn-close-help').addEventListener('click', () => { $('bw-help-modal').hidden = true; });

  $('bw-btn-next').addEventListener('click', () => {
    if (state.endlessMode) {
      state.endlessRound++;
      loadLevel(0, true);
    } else if (state.activeLevel.id + 1 < LEVELS.length) {
      loadLevel(state.activeLevel.id + 1, false);
    } else {
      state.endlessRound = 1;
      loadLevel(0, true);
    }
  });
  $('bw-btn-replay').addEventListener('click', () => { $('bw-win-modal').hidden = true; });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      doUndo();
      return;
    }
    if (e.key === 'Escape') {
      state.pendingWire = null;
      $('bw-levels-modal').hidden = true;
      $('bw-help-modal').hidden = true;
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedGateId !== null) {
      e.preventDefault();
      deleteGate(state.selectedGateId);
      return;
    }
    if (e.key.toLowerCase() === 'r') {
      $('bw-btn-clear').click();
      return;
    }
    const def = GATE_DEFS.find((g) => g.key === e.key);
    if (def) spawnGate(def.type);
  });

  loadLevel(0, false);
  requestAnimationFrame(render);
}

init();
