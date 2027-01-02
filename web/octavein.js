/* ============================================================================
   OCTAVEIN — Octagonal-Square Tiling × Gate-Triggered Venation × 32–1024-Bit
   Drop gates -> auxin pulls 8-way Dijkstra veins -> Tero Physarum flow ODE
   ============================================================================ */

import { recordLevelUnlock, markGameCompleted, getGameCompletion } from './bayes_engine.js?v=20261231.513';

const STORAGE_KEY = 'burnout_octavein_cleared_v1';
const $ = (id) => document.getElementById(id);

const TOOLS = [
  { id: 'xor',   key: '1', sym: '^',  label: 'XOR',   sub: '2-in diff',  arity: 2, color: '#facc15' },
  { id: 'and',   key: '2', sym: '&',  label: 'AND',   sub: '2-in mask',  arity: 2, color: '#38bdf8' },
  { id: 'or',    key: '3', sym: '|',  label: 'OR',    sub: '2-in union', arity: 2, color: '#818cf8' },
  { id: 'not',   key: '4', sym: '~',  label: 'NOT',   sub: '1-in flip',  arity: 1, color: '#fb7185' },
  { id: 'rol',   key: '5', sym: '↺',  label: 'SHIFT', sub: '1-in scroll', arity: 1, color: '#c084fc' },
  { id: 'flip',  key: '6', sym: '⇅',  label: 'MIRR',  sub: '1-in mirror', arity: 1, color: '#34d399' },
  { id: 'relay', key: '7', sym: '◉',  label: 'RELAY', sub: '1-in steer', arity: 1, color: '#fb923c' },
  { id: 'erase', key: '8', sym: '×',  label: 'Erase', sub: 'remove',     arity: 0, color: '#94a3b8' },
];
const TOOL_MAP = new Map(TOOLS.map((t) => [t.id, t]));

const DIRS_8 = [
  [1, 0, 1.0], [-1, 0, 1.0], [0, 1, 1.0], [0, -1, 1.0],
  [1, 1, 1.38], [1, -1, 1.38], [-1, 1, 1.38], [-1, -1, 1.38],
];

const TERRAIN_COST = {
  normal: 1.0,
  copper: 0.42,
  silicon: 2.6,
  basalt: Infinity,
};

// ---------- 32-Bit to 1024-Bit Bitmap Vector Math (Uint32Array) ----------
function makeVec(w, h, fn) {
  const total = w * h;
  const words = Math.ceil(total / 32);
  const arr = new Uint32Array(words);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (fn(x, y, w, h)) {
        const idx = y * w + x;
        arr[idx >>> 5] |= (1 << (idx & 31));
      }
    }
  }
  return arr;
}

function getBit(vec, idx) {
  return (vec[idx >>> 5] >>> (idx & 31)) & 1;
}

function setBit(vec, idx) {
  vec[idx >>> 5] |= (1 << (idx & 31));
}

function vecOp(op, a, b, w, h) {
  const total = w * h;
  const words = a.length;
  const out = new Uint32Array(words);
  if (op === 'xor') {
    for (let i = 0; i < words; i++) out[i] = (a[i] ^ b[i]) >>> 0;
  } else if (op === 'and') {
    for (let i = 0; i < words; i++) out[i] = (a[i] & b[i]) >>> 0;
  } else if (op === 'or') {
    for (let i = 0; i < words; i++) out[i] = (a[i] | b[i]) >>> 0;
  } else if (op === 'not') {
    for (let i = 0; i < words; i++) out[i] = (~a[i]) >>> 0;
    const rem = total & 31;
    if (rem !== 0) out[words - 1] &= ((1 << rem) - 1);
  } else if (op === 'rol') {
    const shift = Math.max(1, w >> 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sx = (x - shift + w) % w;
        if (getBit(a, y * w + sx)) setBit(out, y * w + x);
      }
    }
  } else if (op === 'flip') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (getBit(a, (h - 1 - y) * w + x)) setBit(out, y * w + x);
      }
    }
  } else {
    // relay / copy
    for (let i = 0; i < words; i++) out[i] = a[i];
  }
  return out;
}

function popcountVec(vec) {
  let c = 0;
  for (let i = 0; i < vec.length; i++) {
    let v = vec[i] >>> 0;
    v = v - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    c += (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
  }
  return c;
}

function matchCountVec(a, b, total) {
  if (!a || !b) return 0;
  let same = 0;
  const words = a.length;
  for (let i = 0; i < words; i++) {
    const eq = (~(a[i] ^ b[i])) >>> 0;
    let v = eq;
    if (i === words - 1 && (total & 31) !== 0) v &= ((1 << (total & 31)) - 1);
    v = v - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    same += (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
  }
  return same;
}

// ---------- Visual Pattern Generators (scale cleanly from 8x4 up to 32x32!) ----------
const PATTERNS = {
  checker: (x, y) => ((x + y) & 1) === 0,
  vstripes: (x, y, w) => ((Math.floor((x * 4) / w)) & 1) === 0,
  hstripes: (x, y, w, h) => ((Math.floor((y * 4) / h)) & 1) === 0,
  bigSquare: (x, y, w, h) => x >= w * 0.125 && x < w * 0.875 && y >= h * 0.125 && y < h * 0.875,
  innerSquare: (x, y, w, h) => x >= w * 0.3125 && x < w * 0.6875 && y >= h * 0.3125 && y < h * 0.6875,
  chevron: (x, y, w, h) => Math.abs((x / w) - 0.35 - Math.abs((y / h) - 0.5) * 0.6) < 0.16,
  diagTop: (x, y, w, h) => Math.abs((x / w) - (y / h)) < 0.16 && y < h * 0.65,
  rings: (x, y, w, h) => {
    const dx = (x + 0.5) / w - 0.5;
    const dy = (y + 0.5) / h - 0.5;
    const r = Math.hypot(dx, dy);
    return (Math.floor(r * 10) & 1) === 0 && r < 0.48;
  },
  circle: (x, y, w, h) => Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) < 0.40,
  grid: (x, y) => (x % 3 === 0) || (y % 3 === 0),
  diagBand: (x, y, w, h) => Math.abs((x / w) + (y / h) - 1.0) < 0.14,
  diamond: (x, y, w, h) => Math.abs((x + 0.5) / w - 0.5) + Math.abs((y + 0.5) / h - 0.5) < 0.38,
  mandala: (x, y, w, h) => {
    const dx = (x + 0.5) / w - 0.5;
    const dy = (y + 0.5) / h - 0.5;
    const r = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    return r < 0.44 && (Math.sin(a * 6) > 0 || r < 0.14);
  },
  weave: (x, y) => (((x >> 1) + (y >> 1)) & 1) === 0,
  star: (x, y, w, h) => {
    const dx = Math.abs((x + 0.5) / w - 0.5);
    const dy = Math.abs((y + 0.5) / h - 0.5);
    return (dx < 0.11 && dy < 0.44) || (dy < 0.11 && dx < 0.44) || (dx + dy < 0.28);
  },
  halftone: (x, y, w, h) => y < h * 0.45 && ((x & 1) === 0) && ((y & 1) === 0),
};

// ---------- 10 Levels: 32-Bit -> 64-Bit -> 256-Bit -> 1024-Bit ----------
function buildLevelDef(spec) {
  const { bw, bh } = spec;
  const srcVecs = spec.sources.map((s) => makeVec(bw, bh, PATTERNS[s.pat]));
  const tgtVec = spec.buildTarget(srcVecs, bw, bh);
  return { ...spec, srcVecs, tgtVec, totalBits: bw * bh };
}

const LEVEL_SPECS = [
  {
    id: 0, name: '32-Bit Invert', cols: 7, rows: 5, bw: 8, bh: 4, par: 1,
    goal: 'Drop a NOT (~) gate between the Source and Target — veins sprout automatically!',
    sources: [{ c: 0, r: 2, pat: 'checker' }],
    sink: { c: 6, r: 2 },
    copper: [[2, 2], [3, 2], [4, 2]],
    silicon: [],
    basalt: [],
    buildTarget: ([a], w, h) => vecOp('not', a, null, w, h),
  },
  {
    id: 1, name: '32-Bit Copper Mask', cols: 7, rows: 5, bw: 8, bh: 4, par: 1,
    goal: 'Drop an AND (&) gate where it pulls both Sources to carve their intersection!',
    sources: [{ c: 0, r: 1, pat: 'vstripes' }, { c: 0, r: 3, pat: 'hstripes' }],
    sink: { c: 6, r: 2 },
    copper: [[2, 2], [3, 2], [4, 2]],
    silicon: [],
    basalt: [[3, 0], [3, 4]],
    buildTarget: ([a, b], w, h) => vecOp('and', a, b, w, h),
  },
  {
    id: 2, name: '64-Bit Hollow Frame', cols: 8, rows: 5, bw: 8, bh: 8, par: 1,
    goal: '64-Bit bus! Drop XOR (^) along the Copper ridge to hollow out the square.',
    sources: [{ c: 0, r: 1, pat: 'bigSquare' }, { c: 0, r: 3, pat: 'innerSquare' }],
    sink: { c: 7, r: 2 },
    copper: [[2, 1], [3, 1], [4, 1], [5, 1]],
    silicon: [[3, 3], [4, 3]],
    basalt: [[3, 2], [4, 2]],
    buildTarget: ([a, b], w, h) => vecOp('xor', a, b, w, h),
  },
  {
    id: 3, name: '64-Bit Shifted Echo', cols: 8, rows: 5, bw: 8, bh: 8, par: 2,
    goal: 'Drop SHIFT (↺) near the Source, then XOR (^) downstream to merge original + shifted!',
    sources: [{ c: 0, r: 2, pat: 'chevron' }],
    sink: { c: 7, r: 2 },
    copper: [[2, 1], [3, 1], [5, 2]],
    silicon: [[2, 3], [3, 3]],
    basalt: [],
    buildTarget: ([a], w, h) => vecOp('xor', a, vecOp('rol', a, null, w, h), w, h),
  },
  {
    id: 4, name: '64-Bit Mirror Crest', cols: 8, rows: 5, bw: 8, bh: 8, par: 2,
    goal: 'Combine the Source with a vertically mirrored copy (MIRR ⇅ + OR |).',
    sources: [{ c: 0, r: 2, pat: 'diagTop' }],
    sink: { c: 7, r: 2 },
    copper: [[2, 3], [3, 3], [5, 2]],
    silicon: [[4, 1]],
    basalt: [[3, 2]],
    buildTarget: ([a], w, h) => vecOp('or', a, vecOp('flip', a, null, w, h), w, h),
  },
  {
    id: 5, name: '256-Bit Silicon Swamp', cols: 9, rows: 5, bw: 16, bh: 16, par: 2,
    goal: '256-Bit glyphs! XOR the two Sources, then invert with NOT (~) around the Silicon bog.',
    sources: [{ c: 0, r: 1, pat: 'rings' }, { c: 0, r: 3, pat: 'vstripes' }],
    sink: { c: 8, r: 2 },
    copper: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1]],
    silicon: [[3, 2], [4, 2], [5, 2], [3, 3], [4, 3]],
    basalt: [[4, 4]],
    buildTarget: ([a, b], w, h) => vecOp('not', vecOp('xor', a, b, w, h), null, w, h),
  },
  {
    id: 6, name: '256-Bit Dual Mask', cols: 9, rows: 6, bw: 16, bh: 16, par: 2,
    goal: 'Placement = wiring! Mask Circle & Grid with AND (&), then union with Diagonal (OR |).',
    sources: [{ c: 0, r: 0, pat: 'circle' }, { c: 0, r: 2, pat: 'grid' }, { c: 0, r: 5, pat: 'diagBand' }],
    sink: { c: 8, r: 3 },
    copper: [[2, 1], [3, 1], [5, 3], [6, 3]],
    silicon: [[3, 3], [4, 3]],
    basalt: [[4, 2]],
    buildTarget: ([a, b, c], w, h) => vecOp('or', vecOp('and', a, b, w, h), c, w, h),
  },
  {
    id: 7, name: '256-Bit Shift & Carve', cols: 9, rows: 5, bw: 16, bh: 16, par: 2,
    goal: 'Scroll the top Diamond (SHIFT ↺), then XOR (^) it against the bottom Checkerboard!',
    sources: [{ c: 0, r: 1, pat: 'diamond' }, { c: 0, r: 3, pat: 'checker' }],
    sink: { c: 8, r: 2 },
    copper: [[2, 1], [3, 1], [5, 2], [6, 2]],
    silicon: [[2, 2], [3, 2]],
    basalt: [[4, 0], [4, 4]],
    buildTarget: ([a, b], w, h) => vecOp('xor', vecOp('rol', a, null, w, h), b, w, h),
  },
  {
    id: 8, name: '1024-Bit Mandala Core', cols: 9, rows: 6, bw: 32, bh: 32, par: 2,
    goal: '1,024-BIT BUS (32×32)! Intersect Mandala & Weave (AND &), then invert with NOT (~).',
    sources: [{ c: 0, r: 1, pat: 'mandala' }, { c: 0, r: 4, pat: 'weave' }],
    sink: { c: 8, r: 2 },
    copper: [[2, 2], [3, 2], [5, 2], [6, 2]],
    silicon: [[4, 1], [4, 3], [4, 4]],
    basalt: [[4, 2]],
    buildTarget: ([a, b], w, h) => vecOp('not', vecOp('and', a, b, w, h), null, w, h),
  },
  {
    id: 9, name: '1024-Bit Grand Venation', cols: 10, rows: 6, bw: 32, bh: 32, par: 3,
    goal: 'Boss: 1024-Bit! Combine (Star ^ Rings) with MIRR(Halftone) via OR (|) across the ridge!',
    sources: [{ c: 0, r: 0, pat: 'star' }, { c: 0, r: 2, pat: 'rings' }, { c: 0, r: 5, pat: 'halftone' }],
    sink: { c: 9, r: 3 },
    copper: [[2, 1], [3, 1], [4, 1], [3, 5], [5, 3], [6, 3], [7, 3]],
    silicon: [[4, 2], [4, 3], [4, 4]],
    basalt: [[5, 1], [5, 5]],
    buildTarget: ([a, b, c], w, h) => vecOp('or', vecOp('xor', a, b, w, h), vecOp('flip', c, null, w, h), w, h),
  },
];

const LEVELS = LEVEL_SPECS.map(buildLevelDef);

function generateEndlessLevel(round) {
  let seed = (round * 2654435761 + 0x9E3779B9) >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const patNames = Object.keys(PATTERNS);
  const p1 = patNames[Math.floor(rand() * patNames.length)];
  let p2 = patNames[Math.floor(rand() * patNames.length)];
  if (p2 === p1) p2 = patNames[(patNames.indexOf(p1) + 3) % patNames.length];
  const ops2 = ['xor', 'and', 'or'];
  const ops1 = ['not', 'rol', 'flip'];
  const op2 = ops2[Math.floor(rand() * ops2.length)];
  const op1 = ops1[Math.floor(rand() * ops1.length)];

  const copper = [];
  const silicon = [];
  const basalt = [];
  for (let c = 2; c <= 6; c++) {
    for (let r = 0; r < 6; r++) {
      const v = rand();
      if (v < 0.14) copper.push([c, r]);
      else if (v < 0.24) silicon.push([c, r]);
      else if (v < 0.30 && c >= 3 && c <= 5) basalt.push([c, r]);
    }
  }

  return buildLevelDef({
    id: 100 + round,
    name: `Endless 1024-Bit #${round}`,
    cols: 9, rows: 6, bw: 32, bh: 32, par: 2,
    goal: `Procedural 1024-Bit Forge: combine the two patterns (${op2.toUpperCase()} + ${op1.toUpperCase()})!`,
    sources: [{ c: 0, r: 1, pat: p1 }, { c: 0, r: 4, pat: p2 }],
    sink: { c: 8, r: 2 },
    copper, silicon, basalt,
    buildTarget: ([a, b], w, h) => vecOp(op1, vecOp(op2, a, b, w, h), null, w, h),
  });
}

// ---------- State ----------
const state = {
  levelIdx: 0,
  endlessMode: false,
  endlessRound: 1,
  activeLevel: LEVELS[0],
  clearedLevels: new Set(),
  tool: 'xor',
  score: 0,
  won: false,
  muted: false,

  cells: new Map(), // key "c,r" -> { c, r, terrain, kind:'empty'|'source'|'gate'|'sink', gateType, vec, targetVec, popFrac, inputs:[], order:0 }
  veinEdges: new Map(), // key "c1,r1|c2,r2" -> { a, b, targetD, D, active, flow, color }
  diamondBridges: new Set(), // key "c,r" (top-left of 2x2) where diagonal veins cross

  matchPct: 0,
  avgFlow: 0,
  width: 800,
  height: 520,
  dpr: 1,
  cellSize: 64,
  originX: 40,
  originY: 40,
  hoverCell: null,
  particles: [],
  animTime: 0,
  toastTimer: null,
};

const cellKey = (c, r) => `${c},${r}`;
const edgeKey = (c1, r1, c2, r2) => (c1 < c2 || (c1 === c2 && r1 < r2))
  ? `${c1},${r1}|${c2},${r2}`
  : `${c2},${r2}|${c1},${r1}`;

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
  } catch { /* ignore */ }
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
  const el = $('ov-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// ---------- Weighted 8-Way Dijkstra Shortest Path (Terrain-Aware Venation!) ----------
function shortestPath8(fromCell, toCell) {
  const lvl = state.activeLevel;
  const startK = cellKey(fromCell.c, fromCell.r);
  const endK = cellKey(toCell.c, toCell.r);
  const dist = new Map([[startK, 0]]);
  const prev = new Map();
  const pq = [{ c: fromCell.c, r: fromCell.r, d: 0 }];

  while (pq.length > 0) {
    pq.sort((a, b) => a.d - b.d);
    const cur = pq.shift();
    const ck = cellKey(cur.c, cur.r);
    if (cur.d > (dist.get(ck) ?? Infinity)) continue;
    if (ck === endK) break;

    for (const [dc, dr, stepMult] of DIRS_8) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc < 0 || nc >= lvl.cols || nr < 0 || nr >= lvl.rows) continue;
      const nk = cellKey(nc, nr);
      const nb = state.cells.get(nk);
      if (!nb || nb.terrain === 'basalt') continue;
      // Avoid plowing through unrelated source/sink blocks
      if (nk !== endK && (nb.kind === 'source' || nb.kind === 'sink')) continue;
      const nd = cur.d + stepMult * (TERRAIN_COST[nb.terrain] || 1.0);
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd);
        prev.set(nk, ck);
        pq.push({ c: nc, r: nr, d: nd });
      }
    }
  }

  if (!dist.has(endK)) return null;
  const path = [];
  let k = endK;
  while (k) {
    const [c, r] = k.split(',').map(Number);
    path.push({ c, r });
    k = prev.get(k);
  }
  path.reverse();
  return { cost: dist.get(endK), path };
}

// ---------- Gate-Triggered Venation Solver + Tero Conductance Targets ----------
function recomputeVenation(allowWin = true) {
  const lvl = state.activeLevel;

  // Reset active edge targets (existing edges decay smoothly via Tero ODE!)
  for (const e of state.veinEdges.values()) {
    e.active = false;
    e.targetD = 0;
    e.flow = 0;
  }
  state.diamondBridges.clear();

  const sources = [];
  const gates = [];
  let sink = null;
  for (const cell of state.cells.values()) {
    cell.inputs = [];
    if (cell.kind === 'source') sources.push(cell);
    else if (cell.kind === 'gate') {
      cell.vec = null;
      cell.popFrac = 0;
      gates.push(cell);
    } else if (cell.kind === 'sink') {
      cell.vec = null;
      cell.popFrac = 0;
      sink = cell;
    }
  }

  // Evaluate gates strictly left-to-right (by column, then placement order) so flow is always a clean DAG
  gates.sort((a, b) => (a.c - b.c) || (a.order - b.order));

  const upstreamPool = [...sources];

  const addVeinPath = (path, popFrac, color) => {
    // Murray's Law scaling: cube-root boosted flow thickness
    const murrayD = 0.28 + Math.pow(Math.max(0.04, popFrac), 1 / 3) * 0.92;
    for (let i = 0; i < path.length - 1; i++) {
      const p0 = path[i];
      const p1 = path[i + 1];
      const ek = edgeKey(p0.c, p0.r, p1.c, p1.r);
      let ed = state.veinEdges.get(ek);
      if (!ed) {
        ed = { a: p0, b: p1, D: 0.08, targetD: murrayD, active: true, flow: popFrac, color };
        state.veinEdges.set(ek, ed);
      } else {
        ed.active = true;
        ed.targetD = Math.min(1.6, Math.max(ed.targetD, murrayD) + (ed.flow > 0 ? 0.22 : 0));
        ed.flow = Math.min(1, ed.flow + popFrac);
        ed.color = color;
      }
      // Track corner diamond crossover bridges on diagonal hops
      if (p0.c !== p1.c && p0.r !== p1.r) {
        state.diamondBridges.add(`${Math.min(p0.c, p1.c)},${Math.min(p0.r, p1.r)}`);
      }
    }
  };

  for (const g of gates) {
    const def = TOOL_MAP.get(g.gateType);
    if (!def) continue;
    // Auxin Pull: find lowest-resistance paths from available upstream nodes strictly to the left (or earlier)
    const candidates = [];
    for (const up of upstreamPool) {
      if (!up.vec) continue;
      if (up.c > g.c) continue;
      const sp = shortestPath8(up, g);
      if (sp) candidates.push({ up, cost: sp.cost, path: sp.path });
    }
    candidates.sort((a, b) => a.cost - b.cost);
    const chosen = candidates.slice(0, def.arity);
    if (chosen.length < def.arity) continue;

    g.inputs = chosen.map((x) => x.up);
    if (def.arity === 1) {
      g.vec = vecOp(g.gateType, chosen[0].up.vec, null, lvl.bw, lvl.bh);
    } else {
      g.vec = vecOp(g.gateType, chosen[0].up.vec, chosen[1].up.vec, lvl.bw, lvl.bh);
    }
    g.popFrac = popcountVec(g.vec) / lvl.totalBits;

    for (const ch of chosen) {
      addVeinPath(ch.path, ch.up.popFrac, def.color);
    }
    upstreamPool.push(g);
  }

  // Sink pulls the nearest upstream Gate (or Source if no gate exists)
  if (sink) {
    const cands = [];
    const preferGates = upstreamPool.filter((u) => u.kind === 'gate' && u.vec);
    const pool = preferGates.length > 0 ? preferGates : upstreamPool;
    for (const up of pool) {
      if (!up.vec) continue;
      const sp = shortestPath8(up, sink);
      if (sp) cands.push({ up, cost: sp.cost, path: sp.path });
    }
    cands.sort((a, b) => a.cost - b.cost);
    if (cands.length > 0) {
      const best = cands[0];
      sink.inputs = [best.up];
      sink.vec = best.up.vec;
      sink.popFrac = best.up.popFrac;
      addVeinPath(best.path, best.up.popFrac, '#4ade80');
    }
  }

  // Compute bit-match %
  let matchedBits = 0;
  if (sink && sink.vec) {
    matchedBits = matchCountVec(sink.vec, lvl.tgtVec, lvl.totalBits);
  }
  state.matchPct = Math.round((matchedBits / lvl.totalBits) * 100);
  const activeEdges = [...state.veinEdges.values()].filter((e) => e.active);
  state.avgFlow = activeEdges.length
    ? Math.round((activeEdges.reduce((s, e) => s + e.flow, 0) / activeEdges.length) * 100)
    : 0;

  updateHUD(sink);
  renderMiniPreview($('ov-prev-live'), sink ? sink.vec : null, lvl.bw, lvl.bh, '#4ade80');
  renderMiniPreview($('ov-prev-tgt'), lvl.tgtVec, lvl.bw, lvl.bh, '#facc15');

  if (allowWin && !state.won && sink && sink.vec && matchedBits === lvl.totalBits && gates.length > 0) {
    triggerWin(gates.length);
  }
}

function triggerWin(gateCount) {
  state.won = true;
  const lvl = state.activeLevel;
  const bonus = 600 + lvl.totalBits * 2 + Math.max(0, (lvl.par + 2 - gateCount) * 120);
  state.score += bonus;

  const sinkPos = cellCenter(lvl.sink.c, lvl.sink.r);
  spawnSparks(sinkPos.x, sinkPos.y, '#4ade80', 26);
  playTone(523.25, 0.14, 'triangle', 0.11);
  setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.11), 95);
  setTimeout(() => playTone(783.99, 0.22, 'triangle', 0.12), 190);
  setTimeout(() => playTone(1046.5, 0.30, 'sine', 0.12), 290);

  let badgeLine = '';
  if (!state.endlessMode) {
    state.clearedLevels.add(lvl.id);
    saveCleared();
    recordLevelUnlock('octavein', lvl.id + 1, lvl.name);
    if (state.clearedLevels.size >= LEVELS.length && !getGameCompletion('octavein')) {
      const rec = markGameCompleted('octavein', {
        score: state.score,
        level: LEVELS.length,
        meta: { cleared: LEVELS.length },
      });
      if (rec && rec.code) badgeLine = ` 🏆 GRANDMASTER BADGE: ${rec.code}`;
    }
  }

  $('ov-win-kicker').textContent = state.endlessMode
    ? `ENDLESS 1024-BIT #${state.endlessRound} CLEARED`
    : `LEVEL ${lvl.id + 1}/${LEVELS.length} CLEARED`;
  $('ov-win-title').textContent = `🌿 ${lvl.name} — ${lvl.totalBits}/${lvl.totalBits} Bits Matched!`;
  $('ov-win-desc').textContent = `Your octagonal venation converged cleanly (+${bonus} pts).${badgeLine}`;
  $('ov-win-res').textContent = `${lvl.totalBits}-BIT (${lvl.bw}×${lvl.bh})`;
  $('ov-win-gates').textContent = `${gateCount} (par ${lvl.par})`;
  $('ov-win-flow').textContent = `${state.avgFlow}%`;
  $('ov-btn-next').textContent = state.endlessMode
    ? `Endless #${state.endlessRound + 1} →`
    : (lvl.id + 1 < LEVELS.length ? 'Next Level →' : '∞ Enter Endless 1024-Bit');

  updateHUD();
  showToast('✓ Venation converged! Watching flow…', 2400);
  if (state.winModalTimer) clearTimeout(state.winModalTimer);
  state.winModalTimer = setTimeout(() => {
    if (state.won && state.activeLevel === lvl) {
      $('ov-win-modal').hidden = false;
    }
  }, 2500);
}

// ---------- HUD & Mini Bitmap Inspector ----------
function renderMiniPreview(cv, vec, bw, bh, color) {
  if (!cv) return;
  const c2 = cv.getContext('2d');
  c2.clearRect(0, 0, cv.width, cv.height);
  c2.fillStyle = '#060a12';
  c2.fillRect(0, 0, cv.width, cv.height);
  if (!vec) return;
  const px = cv.width / bw;
  const py = cv.height / bh;
  c2.fillStyle = color;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      if (getBit(vec, y * bw + x)) {
        c2.fillRect(x * px, y * py, Math.ceil(px), Math.ceil(py));
      }
    }
  }
}

function updateHUD() {
  const lvl = state.activeLevel;
  const gateCount = [...state.cells.values()].filter((c) => c.kind === 'gate').length;
  $('ov-bus-bits').textContent = `${lvl.totalBits}-BIT`;
  $('ov-match-pct').textContent = `${state.matchPct}%`;
  $('ov-gate-count').textContent = String(gateCount);
  $('ov-score').textContent = String(state.score);

  const comp = getGameCompletion('octavein');
  $('ov-trophy-pill').textContent = comp
    ? `🏆 ${state.clearedLevels.size}/${LEVELS.length} · ${comp.code}`
    : `🏆 ${state.clearedLevels.size}/${LEVELS.length}`;
}

let gatePlacementSeq = 1;

function loadLevel(idx, isEndless = false) {
  state.endlessMode = isEndless;
  const lvl = isEndless
    ? generateEndlessLevel(state.endlessRound)
    : LEVELS[Math.max(0, Math.min(LEVELS.length - 1, idx))];
  state.levelIdx = isEndless ? state.levelIdx : lvl.id;
  state.activeLevel = lvl;
  if (state.winModalTimer) { clearTimeout(state.winModalTimer); state.winModalTimer = null; }
  state.won = false;
  state.cells.clear();
  state.veinEdges.clear();
  state.diamondBridges.clear();
  state.particles = [];
  gatePlacementSeq = 1;

  const copperSet = new Set(lvl.copper.map(([c, r]) => cellKey(c, r)));
  const siliconSet = new Set(lvl.silicon.map(([c, r]) => cellKey(c, r)));
  const basaltSet = new Set(lvl.basalt.map(([c, r]) => cellKey(c, r)));

  for (let r = 0; r < lvl.rows; r++) {
    for (let c = 0; c < lvl.cols; c++) {
      const k = cellKey(c, r);
      const terrain = basaltSet.has(k) ? 'basalt' : (copperSet.has(k) ? 'copper' : (siliconSet.has(k) ? 'silicon' : 'normal'));
      state.cells.set(k, {
        c, r, terrain, kind: 'empty', gateType: null,
        vec: null, targetVec: null, popFrac: 0, inputs: [], order: 0,
      });
    }
  }

  lvl.sources.forEach((s, i) => {
    const cell = state.cells.get(cellKey(s.c, s.r));
    if (cell) {
      cell.kind = 'source';
      cell.terrain = 'normal';
      cell.vec = lvl.srcVecs[i];
      cell.popFrac = popcountVec(cell.vec) / lvl.totalBits;
    }
  });

  const sk = state.cells.get(cellKey(lvl.sink.c, lvl.sink.r));
  if (sk) {
    sk.kind = 'sink';
    sk.terrain = 'normal';
    sk.targetVec = lvl.tgtVec;
  }

  $('ov-level-badge').textContent = isEndless
    ? `∞ ${lvl.name}`
    : `LVL ${lvl.id + 1}/${LEVELS.length} · ${lvl.name}`;
  $('ov-goal-text').textContent = lvl.goal;
  $('ov-win-modal').hidden = true;
  $('ov-levels-modal').hidden = true;

  computeGridMetrics();
  recomputeVenation(false);
}

function openLevelsModal() {
  const grid = $('ov-level-grid');
  grid.textContent = '';
  for (const lvl of LEVELS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ov-lvl-card${state.clearedLevels.has(lvl.id) ? ' cleared' : ''}${!state.endlessMode && state.activeLevel.id === lvl.id ? ' current' : ''}`;

    const top = document.createElement('div');
    top.className = 'ov-lvl-top';
    const n = document.createElement('span');
    n.textContent = `LVL ${lvl.id + 1}`;
    const st = document.createElement('span');
    st.textContent = state.clearedLevels.has(lvl.id) ? '✓ Cleared' : `${lvl.totalBits}-BIT`;
    top.append(n, st);

    const nm = document.createElement('div');
    nm.className = 'ov-lvl-name';
    nm.textContent = lvl.name;

    const meta = document.createElement('div');
    meta.className = 'ov-lvl-meta';
    meta.textContent = `${lvl.bw}×${lvl.bh} glyph · ${lvl.cols}×${lvl.rows} octagons`;

    btn.append(top, nm, meta);
    btn.addEventListener('click', () => loadLevel(lvl.id, false));
    grid.appendChild(btn);
  }
  $('ov-levels-modal').hidden = false;
}

// ---------- Octagonal-Square Geometry & Rendering ----------
function computeGridMetrics() {
  const lvl = state.activeLevel;
  const padX = 22;
  const padY = 22;
  const maxW = (state.width - padX * 2) / lvl.cols;
  const maxH = (state.height - padY * 2) / lvl.rows;
  state.cellSize = Math.max(32, Math.min(92, Math.floor(Math.min(maxW, maxH))));
  state.originX = Math.floor((state.width - state.cellSize * lvl.cols) / 2);
  state.originY = Math.floor((state.height - state.cellSize * lvl.rows) / 2);
}

function cellCenter(c, r) {
  return {
    x: state.originX + (c + 0.5) * state.cellSize,
    y: state.originY + (r + 0.5) * state.cellSize,
  };
}

function drawOctagonPath(cx, cy, half) {
  const cut = half * 0.4142; // tan(22.5°) -> true regular octagon!
  ctx.beginPath();
  ctx.moveTo(cx - cut, cy - half);
  ctx.lineTo(cx + cut, cy - half);
  ctx.lineTo(cx + half, cy - cut);
  ctx.lineTo(cx + half, cy + cut);
  ctx.lineTo(cx + cut, cy + half);
  ctx.lineTo(cx - cut, cy + half);
  ctx.lineTo(cx - half, cy + cut);
  ctx.lineTo(cx - half, cy - cut);
  ctx.closePath();
}

function drawBitmapInside(cx, cy, size, vec, bw, bh, fgColor, bgColor = 'rgba(6, 10, 18, 0.85)') {
  const x0 = cx - size / 2;
  const y0 = cy - size / 2;
  ctx.fillStyle = bgColor;
  ctx.fillRect(x0, y0, size, size);
  if (!vec) return;
  const px = size / bw;
  const py = size / bh;
  ctx.fillStyle = fgColor;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      if (getBit(vec, y * bw + x)) {
        ctx.fillRect(x0 + x * px, y0 + y * py, Math.max(1, px - 0.15), Math.max(1, py - 0.15));
      }
    }
  }
}

function spawnSparks(x, y, color, count = 12) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 1.2 + Math.random() * 2.8;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.0, color });
  }
}

function render(now) {
  const dt = Math.min(0.05, (now * 0.001) - (state.animTime || now * 0.001));
  state.animTime = now * 0.001;
  ctx.clearRect(0, 0, state.width, state.height);

  const lvl = state.activeLevel;
  const cs = state.cellSize;
  const half = cs * 0.47;

  // 1. Update Tero Physarum hydraulic ODE on every vein edge: dD/dt = f(|Q|) - gamma * D
  for (const [ek, ed] of state.veinEdges.entries()) {
    const gamma = ed.active ? 2.4 : 3.2;
    ed.D += (ed.targetD - ed.D) * Math.min(1, dt * gamma);
    if (!ed.active && ed.D < 0.025) {
      state.veinEdges.delete(ek);
    }
  }

  // 2. Draw Octagon Tiles
  for (const cell of state.cells.values()) {
    const { x, y } = cellCenter(cell.c, cell.r);
    const isHov = state.hoverCell && state.hoverCell.c === cell.c && state.hoverCell.r === cell.r;

    drawOctagonPath(x, y, half);
    if (cell.terrain === 'basalt') {
      ctx.fillStyle = '#0c1220';
      ctx.strokeStyle = '#1f2b42';
    } else if (cell.terrain === 'copper') {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.13)';
      ctx.strokeStyle = isHov ? '#facc15' : 'rgba(251, 146, 60, 0.45)';
    } else if (cell.terrain === 'silicon') {
      ctx.fillStyle = 'rgba(139, 92, 246, 0.12)';
      ctx.strokeStyle = isHov ? '#facc15' : 'rgba(139, 92, 246, 0.38)';
    } else {
      ctx.fillStyle = '#0e1628';
      ctx.strokeStyle = isHov ? '#38bdf8' : '#1f3050';
    }
    ctx.lineWidth = isHov ? 2.2 : 1.3;
    ctx.fill();
    ctx.stroke();

    if (cell.terrain === 'basalt') {
      // Mountain chevron icon
      ctx.fillStyle = '#2b3a55';
      ctx.beginPath();
      ctx.moveTo(x, y - half * 0.28);
      ctx.lineTo(x + half * 0.26, y + half * 0.22);
      ctx.lineTo(x - half * 0.26, y + half * 0.22);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 3. Draw Corner Diamonds (Truncated Square Tiling Junctions / Crossover Bridges)
  const diagR = cs * 0.17;
  for (let r = 0; r < lvl.rows - 1; r++) {
    for (let c = 0; c < lvl.cols - 1; c++) {
      const dx = state.originX + (c + 1) * cs;
      const dy = state.originY + (r + 1) * cs;
      const activeBridge = state.diamondBridges.has(`${c},${r}`);
      ctx.beginPath();
      ctx.moveTo(dx, dy - diagR);
      ctx.lineTo(dx + diagR, dy);
      ctx.lineTo(dx, dy + diagR);
      ctx.lineTo(dx - diagR, dy);
      ctx.closePath();
      ctx.fillStyle = activeBridge ? 'rgba(56, 189, 248, 0.25)' : '#09101e';
      ctx.strokeStyle = activeBridge ? '#38bdf8' : '#1c2a44';
      ctx.lineWidth = activeBridge ? 1.6 : 1;
      ctx.fill();
      ctx.stroke();
    }
  }

  // 4. Draw Living Tero Physarum Veins (Murray's Law thickness + shuttle pulses!)
  for (const ed of state.veinEdges.values()) {
    const p0 = cellCenter(ed.a.c, ed.a.r);
    const p1 = cellCenter(ed.b.c, ed.b.r);
    const lw = Math.max(1.2, ed.D * (cs * 0.11));

    ctx.save();
    ctx.globalAlpha = Math.min(1, ed.D * 1.15);
    ctx.strokeStyle = ed.color || '#4ade80';
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.shadowColor = ed.color || '#4ade80';
    ctx.shadowBlur = 10 * ed.D;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    // Shuttle-streaming protoplasm pulse
    if (ed.active && ed.D > 0.2) {
      const t = (state.animTime * 0.9 + (ed.a.c * 0.19 + ed.a.r * 0.31)) % 1;
      const px = p0.x + (p1.x - p0.x) * t;
      const py = p0.y + (p1.y - p0.y) * t;
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2, lw * 0.42), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Draw Sources, Gates, and Sinks with Live Bitmaps inside their Octagons!
  const bmpSize = Math.max(18, Math.floor(cs * 0.48));
  for (const cell of state.cells.values()) {
    if (cell.kind === 'empty') continue;
    const { x, y } = cellCenter(cell.c, cell.r);

    if (cell.kind === 'source') {
      drawOctagonPath(x, y, half * 0.92);
      ctx.fillStyle = '#0d2922';
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.4;
      ctx.fill();
      ctx.stroke();
      drawBitmapInside(x, y + 3, bmpSize, cell.vec, lvl.bw, lvl.bh, '#34d399');
      ctx.fillStyle = '#6ee7b7';
      ctx.font = `700 ${Math.max(8, Math.floor(cs * 0.13))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('SRC', x, y - half * 0.62);
    } else if (cell.kind === 'sink') {
      const ok = state.matchPct === 100 && cell.vec;
      drawOctagonPath(x, y, half * 0.95);
      ctx.fillStyle = ok ? '#0f2f21' : '#101d38';
      ctx.strokeStyle = ok ? '#4ade80' : '#facc15';
      ctx.lineWidth = 2.8;
      ctx.fill();
      ctx.stroke();
      // Draw target bitmap inside sink; overlay green when matched
      drawBitmapInside(x, y + 3, bmpSize, lvl.tgtVec, lvl.bw, lvl.bh, ok ? '#4ade80' : '#facc15');
      ctx.fillStyle = ok ? '#4ade80' : '#fde047';
      ctx.font = `800 ${Math.max(8, Math.floor(cs * 0.14))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`${state.matchPct}%`, x, y - half * 0.62);
    } else if (cell.kind === 'gate') {
      const def = TOOL_MAP.get(cell.gateType);
      const col = def ? def.color : '#38bdf8';
      drawOctagonPath(x, y, half * 0.90);
      ctx.fillStyle = '#131f37';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.fill();
      ctx.stroke();

      if (cell.vec) {
        drawBitmapInside(x, y + 5, bmpSize * 0.84, cell.vec, lvl.bw, lvl.bh, col);
      }
      ctx.fillStyle = col;
      ctx.font = `800 ${Math.max(9, Math.floor(cs * 0.17))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(def ? def.label : '?', x, y - half * 0.56);
    }
  }

  // 6. Sparks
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

// ---------- Interaction ----------
function pixelToCell(px, py) {
  const c = Math.floor((px - state.originX) / state.cellSize);
  const r = Math.floor((py - state.originY) / state.cellSize);
  const lvl = state.activeLevel;
  if (c < 0 || c >= lvl.cols || r < 0 || r >= lvl.rows) return null;
  return state.cells.get(cellKey(c, r)) || null;
}

function interactCell(cell, forceErase = false) {
  if (!cell || state.won) return;
  if (cell.kind === 'source' || cell.kind === 'sink') return;
  if (cell.terrain === 'basalt') {
    showToast('Basalt rock blocks gates and veins');
    return;
  }

  const toolId = forceErase ? 'erase' : state.tool;
  const { x, y } = cellCenter(cell.c, cell.r);

  if (toolId === 'erase') {
    if (cell.kind === 'gate') {
      cell.kind = 'empty';
      cell.gateType = null;
      cell.vec = null;
      spawnSparks(x, y, '#fb7185', 10);
      playTone(230, 0.07, 'sine', 0.06);
      recomputeVenation(false);
    }
    return;
  }

  const def = TOOL_MAP.get(toolId);
  if (!def) return;
  cell.kind = 'gate';
  cell.gateType = toolId;
  cell.order = gatePlacementSeq++;
  spawnSparks(x, y, def.color, 12);
  playTone(460, 0.07, 'triangle', 0.08);
  recomputeVenation(true);
}

function buildPalette() {
  const pal = $('ov-palette');
  pal.textContent = '';
  for (const t of TOOLS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ov-tool-btn${state.tool === t.id ? ' is-active' : ''}`;
    btn.dataset.id = t.id;
    btn.title = `${t.label} [${t.key}] — ${t.sub}`;

    const sym = document.createElement('span');
    sym.className = 'ov-tool-sym';
    sym.textContent = t.sym;
    const lbl = document.createElement('span');
    lbl.className = 'ov-tool-lbl';
    lbl.textContent = `${t.key}. ${t.label}`;
    const sub = document.createElement('span');
    sub.className = 'ov-tool-sub';
    sub.textContent = t.sub;

    btn.append(sym, lbl, sub);
    btn.addEventListener('click', () => selectTool(t.id));
    pal.appendChild(btn);
  }
}

function selectTool(id) {
  if (!TOOL_MAP.has(id)) return;
  state.tool = id;
  $('ov-palette').querySelectorAll('.ov-tool-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.id === id);
  });
}

function resizeCanvas() {
  const wrap = canvas.parentElement;
  const rect = wrap.getBoundingClientRect();
  state.width = Math.max(280, rect.width);
  state.height = Math.max(220, rect.height);
  state.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(state.width * state.dpr);
  canvas.height = Math.floor(state.height * state.dpr);
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  computeGridMetrics();
}

function init() {
  canvas = $('ov-canvas');
  ctx = canvas.getContext('2d');
  loadCleared();
  buildPalette();
  resizeCanvas();

  window.addEventListener('resize', resizeCanvas);
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.hoverCell = pixelToCell(e.clientX - rect.left, e.clientY - rect.top);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) return;
    const rect = canvas.getBoundingClientRect();
    const cell = pixelToCell(e.clientX - rect.left, e.clientY - rect.top);
    interactCell(cell, false);
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const cell = pixelToCell(e.clientX - rect.left, e.clientY - rect.top);
    interactCell(cell, true);
  });

  $('ov-btn-levels').addEventListener('click', openLevelsModal);
  $('ov-btn-close-levels').addEventListener('click', () => { $('ov-levels-modal').hidden = true; });
  $('ov-btn-endless').addEventListener('click', () => {
    state.endlessRound = 1;
    loadLevel(0, true);
  });
  $('ov-btn-clear').addEventListener('click', () => {
    for (const c of state.cells.values()) {
      if (c.kind === 'gate') { c.kind = 'empty'; c.gateType = null; c.vec = null; }
    }
    playTone(220, 0.08, 'sine', 0.06);
    recomputeVenation(false);
  });
  $('ov-btn-mute').addEventListener('click', () => {
    state.muted = !state.muted;
    $('ov-btn-mute').textContent = state.muted ? '🔇' : '🔊';
  });
  $('ov-btn-help').addEventListener('click', () => { $('ov-help-modal').hidden = false; });
  $('ov-btn-close-help').addEventListener('click', () => { $('ov-help-modal').hidden = true; });
  $('ov-btn-next').addEventListener('click', () => {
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
  $('ov-btn-replay').addEventListener('click', () => { $('ov-win-modal').hidden = true; });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'Escape') {
      $('ov-levels-modal').hidden = true;
      $('ov-help-modal').hidden = true;
      return;
    }
    if (e.key.toLowerCase() === 'r') { $('ov-btn-clear').click(); return; }
    const t = TOOLS.find((x) => x.key === e.key);
    if (t) selectTool(t.id);
  });

  loadLevel(0, false);
  requestAnimationFrame(render);
}

init();
