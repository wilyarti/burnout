/* ============================================================================
   BIT WEAVE — Organic Bitwise Gate Loom (2-Bit → 8-Bit Ramshackle Circuits)
   Free-form node & elastic Bezier cable workbench with live truth-table tests
   ============================================================================ */

import { recordLevelUnlock, markGameCompleted, getGameCompletion } from './bayes_engine.js?v=20261231.509';

const STORAGE_KEY = 'burnout_bit_weave_cleared_v1';
const $ = (id) => document.getElementById(id);

const GATE_DEFS = [
  { type: 'AND',  key: '1', sym: '&',   label: 'AND',  sub: 'a & b',     inputs: 2, color: '#38bdf8', fn: (a, b) => (a & b) & 1 },
  { type: 'OR',   key: '2', sym: '|',   label: 'OR',   sub: 'a | b',     inputs: 2, color: '#818cf8', fn: (a, b) => (a | b) & 1 },
  { type: 'XOR',  key: '3', sym: '^',   label: 'XOR',  sub: 'a ^ b',     inputs: 2, color: '#facc15', fn: (a, b) => (a ^ b) & 1 },
  { type: 'NOT',  key: '4', sym: '~',   label: 'NOT',  sub: '!a',        inputs: 1, color: '#fb7185', fn: (a) => (a ^ 1) & 1 },
  { type: 'NAND', key: '5', sym: '!&',  label: 'NAND', sub: '!(a & b)',  inputs: 2, color: '#c084fc', fn: (a, b) => ((a & b) ^ 1) & 1 },
  { type: 'NOR',  key: '6', sym: '!|',  label: 'NOR',  sub: '!(a | b)',  inputs: 2, color: '#f472b6', fn: (a, b) => ((a | b) ^ 1) & 1 },
  { type: 'XNOR', key: '7', sym: '=',   label: 'XNOR', sub: 'a == b',    inputs: 2, color: '#34d399', fn: (a, b) => ((a ^ b) ^ 1) & 1 },
  { type: 'MUX',  key: '8', sym: 'MUX', label: 'MUX',  sub: 'S ? B : A', inputs: 3, color: '#fb923c', fn: (a, b, s) => (s ? b : a) & 1 },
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
    goal: 'Cross the lanes and invert B1: OUT0 = ~B1, OUT1 = B0.',
    outHints: ['~B1', 'B0'],
    cases: allBitCombos(2),
    targetFn: (b) => [b[1] ^ 1, b[0]],
  },
  {
    id: 1, name: 'Half Adder', bitsTag: '2-Bit', nIn: 2, nOut: 2, par: 2,
    goal: 'Classic 2-bit Half Adder: OUT0 = Sum (B0 ^ B1), OUT1 = Carry (B0 & B1).',
    outHints: ['B0 ^ B1', 'B0 & B1'],
    cases: allBitCombos(2),
    targetFn: (b) => [b[0] ^ b[1], b[0] & b[1]],
  },
  {
    id: 2, name: 'Majority & Parity', bitsTag: '3-Bit', nIn: 3, nOut: 2, par: 5,
    goal: 'OUT0 = 1 if at least two inputs are 1 (Majority). OUT1 = odd parity (B0 ^ B1 ^ B2).',
    outHints: ['Maj(3)', 'B0^B1^B2'],
    cases: allBitCombos(3),
    targetFn: (b) => [(b[0] + b[1] + b[2]) >= 2 ? 1 : 0, b[0] ^ b[1] ^ b[2]],
  },
  {
    id: 3, name: 'Selector & Bus', bitsTag: '3-Bit', nIn: 3, nOut: 3, par: 3,
    goal: 'B2 selects between B0 and B1 on OUT0 (MUX). OUT1 = B0 | B1, OUT2 = B0 & B1.',
    outHints: ['B2?B1:B0', 'B0 | B1', 'B0 & B1'],
    cases: allBitCombos(3),
    targetFn: (b) => [b[2] ? b[1] : b[0], b[0] | b[1], b[0] & b[1]],
  },
  {
    id: 4, name: 'Nibble Twist', bitsTag: '4-Bit', nIn: 4, nOut: 4, par: 2,
    goal: 'Rotate 4 bits left by 1, invert OUT3, and XOR OUT0 with B2: build any tangle that passes!',
    outHints: ['B3 ^ B2', 'B0', 'B1', '~B2'],
    cases: fromMasks(4, [0b0000, 0b0001, 0b0010, 0b0101, 0b1010, 0b1100, 0b1110, 0b1111]),
    targetFn: (b) => [b[3] ^ b[2], b[0], b[1], b[2] ^ 1],
  },
  {
    id: 5, name: '4-Bit Gray Code', bitsTag: '4-Bit', nIn: 4, nOut: 4, par: 3,
    goal: 'Convert 4-bit binary into Gray Code: OUT3 = B3, and each lower bit = B[i+1] ^ B[i].',
    outHints: ['B1 ^ B0', 'B2 ^ B1', 'B3 ^ B2', 'B3'],
    cases: fromMasks(4, [0b0000, 0b0001, 0b0011, 0b0100, 0b0110, 0b1001, 0b1011, 0b1111]),
    targetFn: (b) => [b[1] ^ b[0], b[2] ^ b[1], b[3] ^ b[2], b[3]],
  },
  {
    id: 6, name: '4-Bit Incrementer (+1)', bitsTag: '4-Bit', nIn: 4, nOut: 4, par: 6,
    goal: 'Add +1 to the 4-bit input (wrapping 15 → 0). Ripple carry or ramshackle — anything goes!',
    outHints: ['~B0', 'B1^B0', 'B2^(1&0)', 'B3^c2'],
    cases: fromMasks(4, [0b0000, 0b0001, 0b0011, 0b0101, 0b0111, 0b1010, 0b1101, 0b1111]),
    targetFn: (b) => {
      const v = ((b[0] | (b[1] << 1) | (b[2] << 2) | (b[3] << 3)) + 1) & 0xF;
      return [v & 1, (v >> 1) & 1, (v >> 2) & 1, (v >> 3) & 1];
    },
  },
  {
    id: 7, name: 'Dual 3-Bit Mixer', bitsTag: '6-Bit', nIn: 6, nOut: 6, par: 6,
    goal: 'Split into A (B0–B2) and B (B3–B5): OUT0–2 = A ^ B, OUT3–5 = A & B.',
    outHints: ['B0^B3', 'B1^B4', 'B2^B5', 'B0&B3', 'B1&B4', 'B2&B5'],
    cases: fromMasks(6, [0b000000, 0b001101, 0b101011, 0b111000, 0b010110, 0b110111, 0b100101, 0b111111]),
    targetFn: (b) => [b[0] ^ b[3], b[1] ^ b[4], b[2] ^ b[5], b[0] & b[3], b[1] & b[4], b[2] & b[5]],
  },
  {
    id: 8, name: '8-Bit Nibble Scrambler', bitsTag: '8-Bit', nIn: 8, nOut: 8, par: 5,
    goal: 'First full byte! XOR low & high nibbles into OUT0–3, copy B0–2 to OUT4–6, invert B3 on OUT7.',
    outHints: ['B0^B4', 'B1^B5', 'B2^B6', 'B3^B7', 'B0', 'B1', 'B2', '~B3'],
    cases: fromMasks(8, [0x00, 0x0F, 0xF0, 0xAA, 0x55, 0x3C, 0xC9, 0xFF]),
    targetFn: (b) => [
      b[0] ^ b[4], b[1] ^ b[5], b[2] ^ b[6], b[3] ^ b[7],
      b[0], b[1], b[2], b[3] ^ 1,
    ],
  },
  {
    id: 9, name: '8-Bit Byte Weaver (Boss)', bitsTag: '8-Bit', nIn: 8, nOut: 8, par: 7,
    goal: 'Grand Finale: Full 8-Bit Gray Code Loom! OUT7 = B7, and OUT[i] = B[i+1] ^ B[i] for bits 0–6.',
    outHints: ['B1^B0', 'B2^B1', 'B3^B2', 'B4^B3', 'B5^B4', 'B6^B5', 'B7^B6', 'B7'],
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
    { name: '^', fn: (a, b) => a ^ b },
    { name: '&', fn: (a, b) => a & b },
    { name: '|', fn: (a, b) => a | b },
    { name: '=', fn: (a, b) => (a ^ b) ^ 1 },
  ];
  const rules = [];
  const outHints = [];
  let par = 0;
  for (let i = 0; i < 8; i++) {
    const r = rand();
    if (r < 0.22) {
      const src = Math.floor(rand() * 8);
      rules.push((b) => b[src] ^ 1);
      outHints.push(`~B${src}`);
      par += 1;
    } else if (r < 0.35) {
      const src = (i + 1 + Math.floor(rand() * 7)) % 8;
      rules.push((b) => b[src]);
      outHints.push(`B${src}`);
    } else {
      const a = Math.floor(rand() * 8);
      let bIdx = Math.floor(rand() * 8);
      if (bIdx === a) bIdx = (a + 1) % 8;
      const op = ops[Math.floor(rand() * ops.length)];
      rules.push((b) => op.fn(b[a], b[bIdx]));
      outHints.push(`B${a}${op.name}B${bIdx}`);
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
    goal: 'Procedural 8-Bit Forge: mash gates together to match every output pin across all 8 test vectors!',
    outHints,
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

  // Circuit graph
  nextGateId: 1,
  gates: [], // { id, type, x, y, val }
  wires: [], // { id, from: { kind:'in'|'gate', idx|id }, to: { kind:'out'|'gate', idx|id, port } }
  nextWireId: 1,
  undoStack: [],

  // Evaluation & test cases
  activeCaseIdx: 0,
  manualMode: false,
  manualInputs: [],
  caseResults: [], // array of { pass, outVals, targetVals }
  liveInVals: [],
  liveOutVals: [],
  liveGateVals: new Map(),
  hasCycle: false,

  // Interaction
  width: 960,
  height: 600,
  dpr: 1,
  mouseX: 0,
  mouseY: 0,
  hoverPort: null,
  hoverWireId: null,
  hoverGateId: null,
  hoverDeleteGateId: null,
  selectedGateId: null,
  dragGate: null, // { id, offX, offY, moved }
  pendingWire: null, // { kind: 'src'|'dst', portRef }
  spawnCursor: 0,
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

// ---------- Geometry Helpers ----------
function getGateSize(type) {
  const def = GATE_MAP.get(type);
  const nIn = def ? def.inputs : 2;
  return { w: 94, h: nIn === 3 ? 74 : (nIn === 1 ? 50 : 60) };
}

function getRailLayout() {
  const lvl = state.activeLevel;
  const padTop = 44;
  const padBot = 36;
  const availH = Math.max(180, state.height - padTop - padBot);

  const inX = Math.min(94, Math.max(66, state.width * 0.08));
  const outX = state.width - Math.min(110, Math.max(78, state.width * 0.095));

  const inPins = [];
  for (let i = 0; i < lvl.nIn; i++) {
    const t = lvl.nIn === 1 ? 0.5 : i / (lvl.nIn - 1);
    const y = padTop + t * availH;
    inPins.push({
      idx: i,
      boxX: inX - 46,
      boxY: y - 18,
      boxW: 66,
      boxH: 36,
      portX: inX + 26,
      portY: y,
    });
  }

  const outPins = [];
  for (let i = 0; i < lvl.nOut; i++) {
    const t = lvl.nOut === 1 ? 0.5 : i / (lvl.nOut - 1);
    const y = padTop + t * availH;
    outPins.push({
      idx: i,
      boxX: outX - 18,
      boxY: y - 20,
      boxW: 86,
      boxH: 40,
      portX: outX - 24,
      portY: y,
    });
  }

  return { inPins, outPins };
}

function getGatePorts(g) {
  const def = GATE_MAP.get(g.type);
  const { w, h } = getGateSize(g.type);
  const inputs = [];
  const nIn = def.inputs;
  for (let i = 0; i < nIn; i++) {
    const frac = (i + 1) / (nIn + 1);
    inputs.push({
      role: 'dst',
      kind: 'gate',
      id: g.id,
      port: i,
      x: g.x - w / 2,
      y: g.y - h / 2 + h * frac,
    });
  }
  const output = {
    role: 'src',
    kind: 'gate',
    id: g.id,
    x: g.x + w / 2,
    y: g.y,
  };
  return { inputs, output, w, h };
}

function getPortCoords(ref, role) {
  const { inPins, outPins } = getRailLayout();
  if (role === 'src') {
    if (ref.kind === 'in') {
      const p = inPins[ref.idx];
      return p ? { x: p.portX, y: p.portY } : null;
    }
    const g = state.gates.find((x) => x.id === ref.id);
    if (!g) return null;
    return getGatePorts(g).output;
  } else {
    if (ref.kind === 'out') {
      const p = outPins[ref.idx];
      return p ? { x: p.portX, y: p.portY } : null;
    }
    const g = state.gates.find((x) => x.id === ref.id);
    if (!g) return null;
    return getGatePorts(g).inputs[ref.port] || null;
  }
}

function getAllPorts() {
  const { inPins, outPins } = getRailLayout();
  const ports = [];
  for (const p of inPins) {
    ports.push({ role: 'src', kind: 'in', idx: p.idx, x: p.portX, y: p.portY });
  }
  for (const p of outPins) {
    ports.push({ role: 'dst', kind: 'out', idx: p.idx, x: p.portX, y: p.portY });
  }
  for (const g of state.gates) {
    const gp = getGatePorts(g);
    for (const inp of gp.inputs) ports.push(inp);
    ports.push(gp.output);
  }
  return ports;
}

// ---------- Circuit Simulation ----------
function simulateOnce(inBits) {
  const gateVals = new Map();
  for (const g of state.gates) gateVals.set(g.id, 0);

  // Build lookup: dstKey -> wire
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

  // Iterative fixed-point relaxation (converges in <= gates.length passes for any DAG)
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

  // Live display inputs (active test case or manual poke)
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

  // Celebration particles from right rail
  const { outPins } = getRailLayout();
  for (const p of outPins) {
    spawnSparks(p.portX + 20, p.portY, '#34d399', 16);
  }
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
      if (rec && rec.code) {
        badgeLine = ` 🏆 GRANDMASTER BADGE UNLOCKED: ${rec.code}`;
      }
    }
  }

  $('bw-win-kicker').textContent = state.endlessMode
    ? `ENDLESS ROUND #${state.endlessRound} CLEARED`
    : `LEVEL ${lvl.id + 1}/${LEVELS.length} CLEARED`;
  $('bw-win-title').textContent = `🧬 ${lvl.name} — All ${lvl.cases.length} Tests Green!`;
  $('bw-win-desc').textContent = `Your ${nGates}-gate organic contraption passed every single input vector (+${bonus} pts).${badgeLine}`;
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
    : `🏆 ${state.clearedLevels.size}/${LEVELS.length} Cleared`;

  const strip = $('bw-tests-strip');
  strip.textContent = '';
  state.caseResults.forEach((res, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bw-test-pill ${res.pass ? 'pass' : 'fail'}${!state.manualMode && state.activeCaseIdx === idx ? ' active' : ''}`;
    btn.textContent = `T${idx + 1} ${res.pass ? '✓' : '✗'}`;
    btn.title = `Load Test Case ${idx + 1} (${res.inVals.join('')})`;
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
  state.selectedGateId = null;
  state.won = false;
  state.activeCaseIdx = 0;
  state.manualMode = false;
  state.manualInputs = new Array(lvl.nIn).fill(0);
  state.spawnCursor = 0;

  $('bw-level-badge').textContent = isEndless
    ? `∞ ${lvl.name} (${lvl.bitsTag})`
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

// ---------- Gate & Wire Actions ----------
function spawnGate(type, x = null, y = null) {
  if (!GATE_MAP.has(type)) return;
  pushUndo();
  const col = state.spawnCursor % 4;
  const row = Math.floor(state.spawnCursor / 4) % 4;
  state.spawnCursor++;

  const cx = x !== null ? x : state.width * 0.34 + col * 116 + (row % 2) * 28;
  const cy = y !== null ? y : Math.max(90, Math.min(state.height - 90, state.height * 0.25 + row * 94));
  const clampedX = Math.max(185, Math.min(state.width - 210, cx));
  const clampedY = Math.max(54, Math.min(state.height - 54, cy));

  const gate = { id: state.nextGateId++, type, x: clampedX, y: clampedY, val: 0 };
  state.gates.push(gate);
  state.selectedGateId = gate.id;
  spawnSparks(clampedX, clampedY, GATE_MAP.get(type).color, 10);
  playTone(420, 0.06, 'triangle', 0.07);
  evaluateAll(true);
}

function deleteGate(gateId) {
  const idx = state.gates.findIndex((g) => g.id === gateId);
  if (idx === -1) return;
  pushUndo();
  const g = state.gates[idx];
  state.gates.splice(idx, 1);
  state.wires = state.wires.filter((w) =>
    !(w.from.kind === 'gate' && w.from.id === gateId) &&
    !(w.to.kind === 'gate' && w.to.id === gateId)
  );
  if (state.selectedGateId === gateId) state.selectedGateId = null;
  spawnSparks(g.x, g.y, '#fb7185', 10);
  playTone(220, 0.07, 'sawtooth', 0.05);
  evaluateAll(false);
}

function connectPorts(srcPort, dstPort) {
  // Prevent direct self-loop on same gate
  if (srcPort.kind === 'gate' && dstPort.kind === 'gate' && srcPort.id === dstPort.id) {
    showToast('Cannot wire a gate directly to itself');
    return;
  }
  pushUndo();
  // Replace any existing wire plugged into this destination input port
  state.wires = state.wires.filter((w) => {
    if (dstPort.kind === 'out') {
      return !(w.to.kind === 'out' && w.to.idx === dstPort.idx);
    }
    return !(w.to.kind === 'gate' && w.to.id === dstPort.id && w.to.port === dstPort.port);
  });

  const fromRef = srcPort.kind === 'in'
    ? { kind: 'in', idx: srcPort.idx }
    : { kind: 'gate', id: srcPort.id };
  const toRef = dstPort.kind === 'out'
    ? { kind: 'out', idx: dstPort.idx }
    : { kind: 'gate', id: dstPort.id, port: dstPort.port };

  state.wires.push({ id: state.nextWireId++, from: fromRef, to: toRef });
  spawnSparks(dstPort.x, dstPort.y, '#38bdf8', 9);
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
    const spd = 1.1 + Math.random() * 2.8;
    state.particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 1.0,
      color,
    });
  }
}

// ---------- Hit Testing ----------
function hitTestPort(x, y, radius = 15) {
  const ports = getAllPorts();
  let best = null;
  let bestD = radius;
  for (const p of ports) {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d <= bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function hitTestGate(x, y) {
  for (let i = state.gates.length - 1; i >= 0; i--) {
    const g = state.gates[i];
    const { w, h } = getGateSize(g.type);
    if (x >= g.x - w / 2 && x <= g.x + w / 2 && y >= g.y - h / 2 && y <= g.y + h / 2) {
      const delX = g.x + w / 2 - 11;
      const delY = g.y - h / 2 + 11;
      const onDelete = Math.hypot(x - delX, y - delY) <= 10;
      return { gate: g, onDelete };
    }
  }
  return null;
}

function hitTestInBox(x, y) {
  const { inPins } = getRailLayout();
  for (const p of inPins) {
    if (x >= p.boxX && x <= p.boxX + p.boxW && y >= p.boxY && y <= p.boxY + p.boxH) {
      return p.idx;
    }
  }
  return -1;
}

function wireBezierPts(p0, p1) {
  const dx = Math.max(46, Math.abs(p1.x - p0.x) * 0.48);
  return {
    x0: p0.x, y0: p0.y,
    cx1: p0.x + dx, y1c: p0.y,
    cx2: p1.x - dx, y2c: p1.y,
    x1: p1.x, y1: p1.y,
  };
}

function evalBezier(b, t) {
  const u = 1 - t;
  const x = u * u * u * b.x0 + 3 * u * u * t * b.cx1 + 3 * u * t * t * b.cx2 + t * t * t * b.x1;
  const y = u * u * u * b.y0 + 3 * u * u * t * b.y1c + 3 * u * t * t * b.y2c + t * t * t * b.y1;
  return { x, y };
}

function hitTestWire(x, y) {
  let bestId = null;
  let bestD = 9;
  for (const w of state.wires) {
    const p0 = getPortCoords(w.from, 'src');
    const p1 = getPortCoords(w.to, 'dst');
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

// ---------- Pointer & Keyboard Events ----------
function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function onPointerDown(e) {
  if (e.button === 2) return; // handled by contextmenu
  const { x, y } = getCanvasPos(e);
  state.mouseX = x;
  state.mouseY = y;

  // 1. Check ports first
  const port = hitTestPort(x, y, 16);
  if (port) {
    if (state.pendingWire) {
      if (state.pendingWire.role !== port.role) {
        const src = state.pendingWire.role === 'src' ? state.pendingWire : port;
        const dst = state.pendingWire.role === 'dst' ? state.pendingWire : port;
        connectPorts(src, dst);
      }
      state.pendingWire = null;
      return;
    }
    state.pendingWire = port;
    playTone(500, 0.04, 'sine', 0.05);
    return;
  }

  // 2. Check left IN bit toggle box
  const inIdx = hitTestInBox(x, y);
  if (inIdx !== -1) {
    state.pendingWire = null;
    if (!state.manualMode) {
      state.manualMode = true;
      state.manualInputs = [...state.liveInVals];
    }
    state.manualInputs[inIdx] ^= 1;
    playTone(state.manualInputs[inIdx] ? 620 : 380, 0.05, 'triangle', 0.06);
    evaluateAll(false);
    return;
  }

  // 3. Check gate hit (delete button or drag body)
  const hitG = hitTestGate(x, y);
  if (hitG) {
    state.pendingWire = null;
    if (hitG.onDelete) {
      deleteGate(hitG.gate.id);
      return;
    }
    state.selectedGateId = hitG.gate.id;
    // Move gate to top of z-order
    const idx = state.gates.indexOf(hitG.gate);
    if (idx !== -1) {
      state.gates.splice(idx, 1);
      state.gates.push(hitG.gate);
    }
    state.dragGate = {
      id: hitG.gate.id,
      offX: x - hitG.gate.x,
      offY: y - hitG.gate.y,
      moved: false,
    };
    return;
  }

  // 4. Cancel pending wire or snip hovered wire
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

  if (state.dragGate) {
    const g = state.gates.find((item) => item.id === state.dragGate.id);
    if (g) {
      g.x = Math.max(175, Math.min(state.width - 195, x - state.dragGate.offX));
      g.y = Math.max(46, Math.min(state.height - 46, y - state.dragGate.offY));
      state.dragGate.moved = true;
    }
    return;
  }

  state.hoverPort = hitTestPort(x, y, 16);
  const hitG = state.hoverPort ? null : hitTestGate(x, y);
  state.hoverGateId = hitG ? hitG.gate.id : null;
  state.hoverDeleteGateId = hitG && hitG.onDelete ? hitG.gate.id : null;
  state.hoverWireId = (!state.hoverPort && !hitG && !state.pendingWire) ? hitTestWire(x, y) : null;

  if (state.hoverPort) canvas.style.cursor = 'pointer';
  else if (state.hoverDeleteGateId) canvas.style.cursor = 'pointer';
  else if (state.hoverGateId) canvas.style.cursor = 'grab';
  else if (state.hoverWireId) canvas.style.cursor = 'pointer';
  else if (hitTestInBox(x, y) !== -1) canvas.style.cursor = 'pointer';
  else canvas.style.cursor = 'default';
}

function onPointerUp(e) {
  const { x, y } = getCanvasPos(e);
  if (state.dragGate) {
    state.dragGate = null;
    return;
  }
  if (state.pendingWire) {
    const port = hitTestPort(x, y, 18);
    if (port && port.role !== state.pendingWire.role) {
      const src = state.pendingWire.role === 'src' ? state.pendingWire : port;
      const dst = state.pendingWire.role === 'dst' ? state.pendingWire : port;
      connectPorts(src, dst);
      state.pendingWire = null;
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
  const port = hitTestPort(x, y, 16);
  if (port && port.role === 'dst') {
    const w = state.wires.find((item) =>
      port.kind === 'out'
        ? (item.to.kind === 'out' && item.to.idx === port.idx)
        : (item.to.kind === 'gate' && item.to.id === port.id && item.to.port === port.port)
    );
    if (w) deleteWire(w.id);
    return;
  }
  const wId = hitTestWire(x, y);
  if (wId !== null) deleteWire(wId);
}

// ---------- Rendering ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function render(now) {
  state.animTime = now * 0.001;
  ctx.clearRect(0, 0, state.width, state.height);

  // Subtle blueprint dot grid
  ctx.fillStyle = 'rgba(148, 163, 184, 0.13)';
  const step = 28;
  for (let gx = 20; gx < state.width; gx += step) {
    for (let gy = 20; gy < state.height; gy += step) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // Rail divider guides
  const { inPins, outPins } = getRailLayout();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(inPins[0].portX + 20, 12);
  ctx.lineTo(inPins[0].portX + 20, state.height - 12);
  ctx.moveTo(outPins[0].portX - 20, 12);
  ctx.lineTo(outPins[0].portX - 20, state.height - 12);
  ctx.stroke();

  // Column Headers
  ctx.font = '700 10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(56, 189, 248, 0.7)';
  ctx.fillText('INPUT BITS (CLICK TO POKE)', inPins[0].boxX + 34, 18);
  ctx.fillStyle = 'rgba(52, 211, 153, 0.75)';
  ctx.fillText('TARGET OUTPUTS', outPins[0].boxX + 42, 18);

  // 1. Draw Wires
  for (const w of state.wires) {
    const p0 = getPortCoords(w.from, 'src');
    const p1 = getPortCoords(w.to, 'dst');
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

    if (hovered) {
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 5;
      ctx.shadowColor = '#fb7185';
      ctx.shadowBlur = 12;
    } else if (val === 1) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
      ctx.shadowBlur = 10;
    } else {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.4;
    }
    ctx.stroke();

    // Animated signal pulse bead on HIGH wires
    if (val === 1 && !hovered) {
      const t = (state.animTime * 0.75 + (w.id * 0.23)) % 1;
      const pt = evalBezier(b, t);
      ctx.fillStyle = '#fef08a';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Pending wire preview
  if (state.pendingWire) {
    const p0 = state.pendingWire.role === 'src'
      ? { x: state.pendingWire.x, y: state.pendingWire.y }
      : { x: state.mouseX, y: state.mouseY };
    const p1 = state.pendingWire.role === 'src'
      ? { x: state.mouseX, y: state.mouseY }
      : { x: state.pendingWire.x, y: state.pendingWire.y };
    const b = wireBezierPts(p0, p1);
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y0);
    ctx.bezierCurveTo(b.cx1, b.y1c, b.cx2, b.y2c, b.x1, b.y1);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Draw Left Input Pins
  for (const p of inPins) {
    const val = state.liveInVals[p.idx] ? 1 : 0;
    roundRect(p.boxX, p.boxY, p.boxW, p.boxH, 9);
    ctx.fillStyle = val ? 'rgba(16, 185, 129, 0.22)' : '#111a2e';
    ctx.fill();
    ctx.strokeStyle = val ? '#34d399' : '#293a5e';
    ctx.lineWidth = val ? 2 : 1.4;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`B${p.idx}`, p.boxX + 9, p.portY + 4);

    ctx.textAlign = 'right';
    ctx.font = '800 16px Inter, system-ui, sans-serif';
    ctx.fillStyle = val ? '#6ee7b7' : '#64748b';
    ctx.fillText(String(val), p.boxX + p.boxW - 10, p.portY + 6);

    drawPortDot(p.portX, p.portY, val === 1, isHoveredPort('src', 'in', p.idx));
  }

  // 3. Draw Right Output Pins
  const targetVals = state.activeLevel.targetFn(state.liveInVals);
  for (const p of outPins) {
    const cur = state.liveOutVals[p.idx];
    const tgt = targetVals[p.idx];
    const matched = cur !== null && cur === tgt;

    roundRect(p.boxX, p.boxY, p.boxW, p.boxH, 9);
    ctx.fillStyle = matched
      ? 'rgba(16, 185, 129, 0.18)'
      : (cur !== null ? 'rgba(244, 63, 94, 0.15)' : '#111a2e');
    ctx.fill();
    ctx.strokeStyle = matched ? '#34d399' : (cur !== null ? '#fb7185' : '#293a5e');
    ctx.lineWidth = matched ? 2 : 1.4;
    ctx.stroke();

    // Top row: OUT label + hint
    ctx.textAlign = 'left';
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    const hint = state.activeLevel.outHints[p.idx] || `OUT${p.idx}`;
    ctx.fillText(hint, p.boxX + 8, p.boxY + 14);

    // Bottom row: cur -> tgt
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = matched ? '#6ee7b7' : (cur !== null ? '#fda4af' : '#64748b');
    const curTxt = cur === null ? '?' : String(cur);
    ctx.fillText(`${curTxt} → ${tgt}`, p.boxX + 8, p.boxY + 32);

    ctx.textAlign = 'right';
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = matched ? '#34d399' : '#fb7185';
    ctx.fillText(matched ? '✓' : '✗', p.boxX + p.boxW - 8, p.boxY + 32);

    drawPortDot(p.portX, p.portY, cur === 1, isHoveredPort('dst', 'out', p.idx));
  }

  // 4. Draw Gate Nodes
  for (const g of state.gates) {
    const def = GATE_MAP.get(g.type);
    const gp = getGatePorts(g);
    const x0 = g.x - gp.w / 2;
    const y0 = g.y - gp.h / 2;
    const isSel = state.selectedGateId === g.id;
    const isHov = state.hoverGateId === g.id;

    ctx.save();
    roundRect(x0, y0, gp.w, gp.h, 11);
    ctx.fillStyle = g.val ? '#15233e' : '#0f172a';
    if (g.val) {
      ctx.shadowColor = def.color;
      ctx.shadowBlur = 12;
    }
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = isSel ? '#facc15' : (g.val ? def.color : (isHov ? '#64748b' : '#293a5e'));
    ctx.lineWidth = isSel ? 2.4 : (g.val ? 2 : 1.5);
    ctx.stroke();

    // Gate Symbol & Label
    ctx.textAlign = 'center';
    ctx.font = '800 15px Inter, system-ui, sans-serif';
    ctx.fillStyle = def.color;
    ctx.fillText(def.label, g.x - 4, g.y - 3);

    ctx.font = '700 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = g.val ? '#fef08a' : '#64748b';
    ctx.fillText(`out: ${g.val}`, g.x - 4, g.y + 15);

    // MUX pin labels (A, B, S)
    if (g.type === 'MUX') {
      ctx.font = '700 9px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#94a3b8';
      const labels = ['A', 'B', 'S'];
      gp.inputs.forEach((inp, i) => {
        ctx.fillText(labels[i], inp.x + 9, inp.y + 3);
      });
    }

    // Delete X button on hover/select
    if (isHov || isSel) {
      const dx = x0 + gp.w - 11;
      const dy = y0 + 11;
      ctx.beginPath();
      ctx.arc(dx, dy, 8, 0, Math.PI * 2);
      ctx.fillStyle = state.hoverDeleteGateId === g.id ? '#e11d48' : 'rgba(30, 41, 59, 0.9)';
      ctx.fill();
      ctx.font = '800 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText('×', dx, dy + 4);
    }

    // Draw gate ports
    for (const inp of gp.inputs) {
      drawPortDot(inp.x, inp.y, false, isHoveredPort('dst', 'gate', g.id, inp.port));
    }
    drawPortDot(gp.output.x, gp.output.y, g.val === 1, isHoveredPort('src', 'gate', g.id));
    ctx.restore();
  }

  // 5. Particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx;
    pt.y += pt.vy;
    pt.life -= 0.032;
    if (pt.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = pt.life;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  requestAnimationFrame(render);
}

function isHoveredPort(role, kind, idOrIdx, port = undefined) {
  const hp = state.hoverPort;
  if (!hp || hp.role !== role || hp.kind !== kind) return false;
  if (kind === 'in' || kind === 'out') return hp.idx === idOrIdx;
  if (role === 'src') return hp.id === idOrIdx;
  return hp.id === idOrIdx && hp.port === port;
}

function drawPortDot(x, y, isHigh, isHov) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, isHov ? 8.5 : 6.2, 0, Math.PI * 2);
  ctx.fillStyle = isHov ? '#facc15' : (isHigh ? '#38bdf8' : '#1e293b');
  ctx.fill();
  ctx.strokeStyle = isHov ? '#fef08a' : (isHigh ? '#bae6fd' : '#64748b');
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// ---------- Resize & Boot ----------
function resizeCanvas() {
  const wrap = canvas.parentElement;
  const rect = wrap.getBoundingClientRect();
  state.width = Math.max(480, rect.width);
  state.height = Math.max(320, rect.height);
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

    const sym = document.createElement('span');
    sym.className = 'bw-gate-sym';
    sym.textContent = def.sym;

    const lbl = document.createElement('span');
    lbl.className = 'bw-gate-label';
    lbl.textContent = `${def.key}. ${def.label}`;

    const sub = document.createElement('span');
    sub.className = 'bw-gate-sub';
    sub.textContent = def.sub;

    btn.append(sym, lbl, sub);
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
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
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
  $('bw-btn-replay').addEventListener('click', () => {
    $('bw-win-modal').hidden = true;
  });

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
