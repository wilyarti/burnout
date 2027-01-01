/* ============================================================================
   SLIME HEX — Wesnoth Hexes × Physarum Shortest-Path Slime × Logic Gates × Go
   Strict CSP compliant (zero innerHTML, zero inline styles).
   ============================================================================ */
import { recordLevelUnlock, markGameCompleted, getGameCompletion } from './bayes_engine.js?v=20261231.508';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'burnout_hex_slime_cleared_v1';

// Axial hex directions (pointy-top)
const HEX_DIRS = [
  [1, 0], [1, -1], [0, -1],
  [-1, 0], [-1, 1], [0, 1],
];

const TOOLS = [
  { id: 'wire',  sym: '〰', name: 'Slime Wire', cost: 1, key: '1', color: '#facc15', desc: 'Single-stream wire (won\'t merge streams)' },
  { id: 'add',   sym: '+',  name: 'ADD Gate',   cost: 2, key: '2', color: '#38bdf8', desc: 'Junction (2+ streams): sum inputs' },
  { id: 'shl',   sym: '«1', name: 'SHL ×2',     cost: 2, key: '3', color: '#c084fc', desc: 'Inline bitwise: shift left (×2)' },
  { id: 'xor',   sym: '^',  name: 'XOR Gate',   cost: 2, key: '4', color: '#fb923c', desc: 'Junction (2+ streams): bitwise XOR' },
  { id: 'and',   sym: '&',  name: 'AND Gate',   cost: 2, key: '5', color: '#34d399', desc: 'Junction (2+ streams): bitwise AND' },
  { id: 'or',    sym: '|',  name: 'OR Gate',    cost: 2, key: '6', color: '#818cf8', desc: 'Junction (2+ streams): bitwise OR' },
  { id: 'not',   sym: '~',  name: 'NOT 4b',     cost: 2, key: '7', color: '#f472b6', desc: 'Inline bitwise: invert 4-bit (~x & 15)' },
  { id: 'erase', sym: '✕',  name: 'Erase',      cost: 0, key: '8', color: '#94a3b8', desc: 'Remove gate & refund biomass' },
];
const JUNCTION_GATES = new Set(['add', 'xor', 'and', 'or']);

// 10 Hand-Crafted Wesnoth-Hex Levels (radius 3 or 4)
const LEVELS = [
  {
    id: 0, name: 'First Tendril', radius: 3, biomass: 14, par: 4, rotRate: 0,
    goal: 'Connect Sources 1 and 2 into an ADD (+) gate feeding Target 3.',
    sources: [{ q: -2, r: 0, val: 1 }, { q: -2, r: 2, val: 2 }],
    sinks:   [{ q: 2, r: -1, target: 3 }],
    rocks:   [{ q: 0, r: -1 }, { q: 0, r: 2 }],
    rot:     [],
  },
  {
    id: 1, name: 'Bit Doubler', radius: 3, biomass: 16, par: 4, rotRate: 0,
    goal: 'Chain two SHL («1) gates from Source 1 to forge 4 (1 → 2 → 4).',
    sources: [{ q: -3, r: 1, val: 1 }],
    sinks:   [{ q: 3, r: -1, target: 4 }],
    rocks:   [{ q: 0, r: -2 }, { q: 0, r: 1 }],
    rot:     [],
  },
  {
    id: 2, name: 'Go Encirclement', radius: 3, biomass: 22, par: 6, rotRate: 6.5,
    goal: 'Surround the Crimson Rot cluster (0 empty neighbors) to capture it in Go style, then route 2 + 4 → 6!',
    sources: [{ q: -3, r: 0, val: 2 }, { q: -2, r: 2, val: 4 }],
    sinks:   [{ q: 3, r: -1, target: 6 }],
    rocks:   [{ q: 0, r: -3 }, { q: 0, r: 3 }],
    rot:     [{ q: 0, r: 0 }, { q: 1, r: 0 }],
  },
  {
    id: 3, name: 'XOR Mask', radius: 3, biomass: 20, par: 5, rotRate: 7.0,
    goal: 'Route 5 and 3 through an XOR (^) gate to output 6 (101 ^ 011 = 110).',
    sources: [{ q: -2, r: -1, val: 5 }, { q: -2, r: 2, val: 3 }],
    sinks:   [{ q: 2, r: 0, target: 6 }],
    rocks:   [{ q: 0, r: 1 }, { q: 1, r: -2 }],
    rot:     [{ q: 0, r: 0 }],
  },
  {
    id: 4, name: 'Dual Sinks', radius: 3, biomass: 24, par: 8, rotRate: 6.0,
    goal: 'Branch your slime network to satisfy BOTH Target 5 and Target 8 simultaneously!',
    sources: [{ q: -3, r: 1, val: 1 }, { q: -2, r: 2, val: 4 }],
    sinks:   [{ q: 2, r: -2, target: 5 }, { q: 2, r: 1, target: 8 }],
    rocks:   [{ q: 0, r: 0 }],
    rot:     [{ q: 1, r: -1 }, { q: 0, r: 2 }],
  },
  {
    id: 5, name: 'Octet Forge', radius: 4, biomass: 28, par: 9, rotRate: 5.5,
    goal: 'Forge 13 (1101₂) using SHL («1) and ADD (+) while holding back Crimson Rot.',
    sources: [{ q: -3, r: 0, val: 1 }, { q: -3, r: 3, val: 3 }],
    sinks:   [{ q: 3, r: -1, target: 13 }],
    rocks:   [{ q: -1, r: -2 }, { q: 1, r: 2 }, { q: 0, r: -1 }],
    rot:     [{ q: 1, r: 0 }, { q: 1, r: -1 }],
  },
  {
    id: 6, name: 'The Go Wall', radius: 4, biomass: 32, par: 10, rotRate: 5.0,
    goal: 'Capture the central Crimson fort to open the shortest path to Target 15 (1111₂)!',
    sources: [{ q: -4, r: 1, val: 3 }, { q: -3, r: 3, val: 4 }, { q: -3, r: -1, val: 8 }],
    sinks:   [{ q: 4, r: -2, target: 15 }],
    rocks:   [{ q: 0, r: -3 }, { q: 0, r: 3 }],
    rot:     [{ q: 0, r: 0 }, { q: 0, r: 1 }, { q: 1, r: 0 }],
  },
  {
    id: 7, name: 'Bitwise Crucible', radius: 4, biomass: 34, par: 11, rotRate: 5.0,
    goal: 'Use NOT (~) or XOR (^) + ADD (+) to feed BOTH Target 9 and Target 14.',
    sources: [{ q: -3, r: -1, val: 6 }, { q: -3, r: 2, val: 3 }, { q: -1, r: 3, val: 5 }],
    sinks:   [{ q: 3, r: -2, target: 9 }, { q: 3, r: 1, target: 14 }],
    rocks:   [{ q: 0, r: 0 }, { q: 1, r: -2 }, { q: -1, r: 1 }],
    rot:     [{ q: 1, r: 1 }, { q: 2, r: 0 }],
  },
  {
    id: 8, name: 'Physarum Maze', radius: 4, biomass: 36, par: 12, rotRate: 4.5,
    goal: 'Thread through Wesnoth mountain hexes to build 21 (1 + 4 + 16) under par!',
    sources: [{ q: -4, r: 2, val: 1 }, { q: -2, r: -2, val: 4 }],
    sinks:   [{ q: 4, r: -2, target: 21 }],
    rocks:   [{ q: -1, r: 0 }, { q: -1, r: 1 }, { q: 1, r: -1 }, { q: 1, r: 0 }, { q: 0, r: 2 }, { q: 0, r: -2 }],
    rot:     [{ q: 2, r: -1 }, { q: 2, r: 0 }],
  },
  {
    id: 9, name: 'Go-Slime Singularity', radius: 4, biomass: 44, par: 15, rotRate: 4.2,
    goal: 'Grand Finale: Feed all THREE Sinks (7, 12, 19) while capturing the Crimson core!',
    sources: [{ q: -4, r: 1, val: 3 }, { q: -3, r: 3, val: 4 }, { q: -3, r: -1, val: 6 }],
    sinks:   [{ q: 3, r: -3, target: 7 }, { q: 4, r: -1, target: 12 }, { q: 2, r: 2, target: 19 }],
    rocks:   [{ q: -1, r: -2 }, { q: 1, r: 1 }],
    rot:     [{ q: 0, r: 0 }, { q: 1, r: -1 }, { q: 0, r: 1 }],
  },
];

function hexKey(q, r) { return `${q},${r}`; }
function hexDist(q1, r1, q2, r2) {
  return (Math.abs(q1 - q2) + Math.abs(q1 + r1 - q2 - r2) + Math.abs(r1 - r2)) / 2;
}

function loadCleared() {
  try {
    const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(arr)) return new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < LEVELS.length));
  } catch (_) {}
  return new Set();
}
function saveCleared(set) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...set].sort((a, b) => a - b))); } catch (_) {}
}

// WebAudio synth for organic slime squelch, gate click, Go capture chime
let audioCtx = null;
function playSfx(freq, dur = 0.08, type = 'sine', vol = 0.08) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, audioCtx.currentTime);
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + dur);
  } catch (_) {}
}

const state = {
  levelIdx: 0,
  endlessMode: false,
  endlessRound: 1,
  activeLevel: LEVELS[0],
  clearedLevels: loadCleared(),
  tool: 'wire',
  cells: new Map(), // key -> { q, r, kind: 'empty'|'rock'|'source'|'sink'|'rot'|'slime', gate, val, target, outVal, dist, onShortest, veinStrength, pulse }
  biomass: 14,
  score: 0,
  captures: 0,
  won: false,
  rotTimer: 0,
  pulseTimer: 0,
  particles: [],
  pulses: [], // animated Physarum nutrient orbs traveling along shortest paths
  hoverKey: null,
  hexSize: 34,
  originX: 0,
  originY: 0,
  t: 0,
};

const canvas = $('sh-canvas');
const ctx = canvas.getContext('2d');
let toastTimer = null;

function showToast(msg) {
  const el = $('sh-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

function generateEndlessLevel(round) {
  const radius = 4;
  const srcA = 1 + (round % 4);
  const srcB = 2 + ((round * 3) % 5);
  const target1 = srcA + srcB;
  const target2 = Math.max(2, (srcA << 1) + srcB);
  return {
    id: -round,
    name: `Endless Sector #${round}`,
    radius,
    biomass: 30 + Math.min(20, round * 2),
    par: 10,
    rotRate: Math.max(3.5, 6.2 - round * 0.2),
    goal: `Endless #${round}: Feed Target ${target1} and Target ${target2} while capturing Crimson Rot!`,
    sources: [{ q: -3, r: 0, val: srcA }, { q: -2, r: 3, val: srcB }],
    sinks: [{ q: 3, r: -2, target: target1 }, { q: 3, r: 1, target: target2 }],
    rocks: [{ q: 0, r: -2 }, { q: 0, r: 2 }],
    rot: [{ q: 1, r: 0 }, { q: 0, r: 0 }],
  };
}

function loadLevel(idx, isEndless = false) {
  state.endlessMode = isEndless;
  const lvl = isEndless ? generateEndlessLevel(state.endlessRound) : LEVELS[Math.max(0, Math.min(LEVELS.length - 1, idx))];
  state.levelIdx = isEndless ? state.levelIdx : lvl.id;
  state.activeLevel = lvl;
  state.biomass = lvl.biomass;
  state.captures = 0;
  if (state.winPulseTimer) { clearTimeout(state.winPulseTimer); state.winPulseTimer = null; }
  if (state.winModalTimer) { clearTimeout(state.winModalTimer); state.winModalTimer = null; }
  state.won = false;
  state.rotTimer = 0;
  state.pulseTimer = 0;
  state.particles = [];
  state.pulses = [];
  state.cells.clear();

  const R = lvl.radius;
  for (let q = -R; q <= R; q++) {
    for (let r = -R; r <= R; r++) {
      if (Math.abs(q + r) > R) continue;
      state.cells.set(hexKey(q, r), {
        q, r, kind: 'empty', gate: null, val: 0, target: 0,
        outVal: null, dist: Infinity, parents: [], onShortest: false, veinStrength: 0.2,
      });
    }
  }
  for (const rk of lvl.rocks) {
    const c = state.cells.get(hexKey(rk.q, rk.r));
    if (c) c.kind = 'rock';
  }
  for (const s of lvl.sources) {
    const c = state.cells.get(hexKey(s.q, s.r));
    if (c) { c.kind = 'source'; c.val = s.val; c.outVal = s.val; c.veinStrength = 1.0; }
  }
  for (const sk of lvl.sinks) {
    const c = state.cells.get(hexKey(sk.q, sk.r));
    if (c) { c.kind = 'sink'; c.target = sk.target; }
  }
  for (const rt of lvl.rot) {
    const c = state.cells.get(hexKey(rt.q, rt.r));
    if (c && c.kind === 'empty') c.kind = 'rot';
  }

  $('sh-win-modal').hidden = true;
  $('sh-levels-modal').hidden = true;
  $('sh-level-badge').textContent = isEndless
    ? `∞ ${lvl.name}`
    : `LVL ${lvl.id + 1}/${LEVELS.length} · ${lvl.name}`;
  $('sh-goal-text').textContent = lvl.goal;
  resizeCanvas();
  recomputeNetwork(false);
  updateTopHUD();
}

function getNeighbors(cell) {
  const out = [];
  for (const [dq, dr] of HEX_DIRS) {
    const n = state.cells.get(hexKey(cell.q + dq, cell.r + dr));
    if (n) out.push(n);
  }
  return out;
}

function isConductive(c) {
  return c.kind === 'source' || c.kind === 'slime' || c.kind === 'sink';
}

// Evaluate shortest-path BFS signal flow + Physarum vein reinforcement
function recomputeNetwork(checkWin = true) {
  // Reset flow state
  for (const c of state.cells.values()) {
    c.dist = Infinity;
    c.parents = [];
    c.onShortest = false;
    c.needsJunction = false;
    c.streamClash = false;
    c.outVal = c.kind === 'source' ? c.val : null;
    c.streamId = c.kind === 'source' ? `src:${c.q},${c.r}` : null;
  }

  // Multi-source BFS shortest path through conductive slime/gates/sinks
  const queue = [];
  for (const c of state.cells.values()) {
    if (c.kind === 'source') {
      c.dist = 0;
      queue.push(c);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.kind === 'sink') continue; // Sinks absorb signal
    for (const nb of getNeighbors(cur)) {
      if (!isConductive(nb) || nb.kind === 'source') continue;
      if (nb.dist > cur.dist + 1) {
        nb.dist = cur.dist + 1;
        nb.parents = [cur];
        queue.push(nb);
      } else if (nb.dist === cur.dist + 1) {
        nb.parents.push(cur);
      }
    }
  }

  // Evaluate logic gates in topological BFS order (by dist)
  const ordered = [...state.cells.values()]
    .filter((c) => c.dist > 0 && c.dist < Infinity)
    .sort((a, b) => a.dist - b.dist);

  for (const c of ordered) {
    // Inputs come from strictly upstream neighbors (dist < c.dist) that have a valid outVal
    const upNeighbors = getNeighbors(c).filter((nb) => nb.dist < c.dist && nb.outVal !== null);
    if (upNeighbors.length === 0) continue;
    const inputs = upNeighbors.map((nb) => nb.outVal);
    const distinctStreams = new Set(upNeighbors.map((nb) => nb.streamId).filter(Boolean));

    if (c.kind === 'sink') {
      // Sink sums all upstream feeds arriving directly at it
      c.outVal = inputs.reduce((acc, v) => acc + v, 0);
    } else if (c.kind === 'slime') {
      if (JUNCTION_GATES.has(c.gate)) {
        // Binary gates (ADD, XOR, AND, OR) only fire as 3-point junctions (2+ upstream inputs)
        if (inputs.length < 2) {
          c.needsJunction = true;
          c.outVal = null;
          continue;
        }
        if (c.gate === 'add') c.outVal = inputs.reduce((acc, v) => acc + v, 0);
        else if (c.gate === 'xor') c.outVal = inputs.reduce((acc, v) => acc ^ v, 0);
        else if (c.gate === 'and') c.outVal = inputs.reduce((acc, v) => acc & v, inputs[0]);
        else if (c.gate === 'or') c.outVal = inputs.reduce((acc, v) => acc | v, 0);
        c.streamId = `gate:${c.q},${c.r}`;
      } else if (c.gate === 'shl') {
        if (distinctStreams.size > 1) {
          c.streamClash = true;
          c.outVal = null;
          continue;
        }
        c.outVal = inputs[0] << 1;
        c.streamId = `gate:${c.q},${c.r}`;
      } else if (c.gate === 'not') {
        if (distinctStreams.size > 1) {
          c.streamClash = true;
          c.outVal = null;
          continue;
        }
        c.outVal = (~inputs[0]) & 0xF;
        c.streamId = `gate:${c.q},${c.r}`;
      } else {
        // Plain 'wire': will NOT merge different streams without a junction gate!
        if (distinctStreams.size > 1) {
          c.streamClash = true;
          c.outVal = null;
          continue;
        }
        c.outVal = inputs[0];
        c.streamId = upNeighbors[0].streamId;
      }
    }
  }

  // Backtrack from reached Sinks along shortest-path parents to reinforce Physarum veins!
  const backQueue = [];
  for (const c of state.cells.values()) {
    if (c.kind === 'sink' && c.dist < Infinity) {
      c.onShortest = true;
      backQueue.push(c);
    }
  }
  while (backQueue.length > 0) {
    const cur = backQueue.pop();
    for (const p of cur.parents) {
      if (!p.onShortest) {
        p.onShortest = true;
        backQueue.push(p);
      }
    }
  }

  // Check if all sinks match their exact target!
  if (checkWin && !state.won) {
    const sinks = [...state.cells.values()].filter((c) => c.kind === 'sink');
    if (sinks.length > 0 && sinks.every((sk) => sk.outVal === sk.target)) {
      triggerLevelWin();
    }
  }
  updateTopHUD();
}

// Go-Style Territory Capture: any Crimson Rot group with 0 empty neighbors flips into Golden Slime!
function checkGoCaptures() {
  const visited = new Set();
  let capturedTotal = 0;

  for (const cell of state.cells.values()) {
    if (cell.kind !== 'rot') continue;
    const k = hexKey(cell.q, cell.r);
    if (visited.has(k)) continue;

    // Flood-fill this Crimson Rot connected component
    const group = [];
    const stack = [cell];
    visited.add(k);
    let liberties = 0;

    while (stack.length > 0) {
      const cur = stack.pop();
      group.push(cur);
      for (const nb of getNeighbors(cur)) {
        if (nb.kind === 'empty') {
          liberties++;
        } else if (nb.kind === 'rot') {
          const nk = hexKey(nb.q, nb.r);
          if (!visited.has(nk)) {
            visited.add(nk);
            stack.push(nb);
          }
        }
      }
    }

    if (liberties === 0) {
      // CAPTURED! Flip entire group into Golden Slime Wire!
      for (const g of group) {
        g.kind = 'slime';
        g.gate = 'wire';
        g.veinStrength = 1.0;
        const pt = hexToPixel(g.q, g.r);
        spawnParticles(pt.x, pt.y, '#facc15', 16);
      }
      capturedTotal += group.length;
    }
  }

  if (capturedTotal > 0) {
    state.captures += capturedTotal;
    const bonus = capturedTotal * 150;
    state.score += bonus;
    state.biomass += capturedTotal * 2;
    playSfx(660, 0.18, 'triangle', 0.12);
    playSfx(880, 0.22, 'sine', 0.10);
    showToast(`⚫ GO CAPTURE! Flipped ${capturedTotal} Crimson hex${capturedTotal > 1 ? 'es' : ''} (+${bonus} pts, +${capturedTotal * 2} biomass)`);
  }
}

function stepCrimsonRot() {
  if (state.won || !state.activeLevel.rotRate) return;
  const frontier = [];
  for (const c of state.cells.values()) {
    if (c.kind !== 'rot') continue;
    for (const nb of getNeighbors(c)) {
      if (nb.kind === 'empty') frontier.push(nb);
    }
  }
  if (frontier.length === 0) return;
  const pick = frontier[Math.floor(Math.random() * frontier.length)];
  pick.kind = 'rot';
  const pt = hexToPixel(pick.q, pick.r);
  spawnParticles(pt.x, pt.y, '#f43f5e', 8);
  checkGoCaptures();
  recomputeNetwork(true);
  if (c.needsJunction) {
    showToast(`${toolDef.name} needs 2+ incoming streams (junction only)!`);
  } else if (c.streamClash) {
    showToast('Streams won\'t merge on a wire — place +, ^, &, or | here!');
  }
}

function emitSlimePulse() {
  // Spawn glowing Physarum nutrient pulses traveling from Sources -> Sinks along shortest paths
  for (const c of state.cells.values()) {
    if (!c.onShortest || c.dist === 0) continue;
    for (const p of c.parents) {
      if (p.onShortest) {
        const a = hexToPixel(p.q, p.r);
        const b = hexToPixel(c.q, c.r);
        state.pulses.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, p: 0, speed: 2.2 });
      }
    }
  }
  playSfx(440, 0.09, 'sine', 0.06);
}

function triggerLevelWin() {
  state.won = true;
  emitSlimePulse();
  playSfx(523, 0.14, 'triangle', 0.12);
  setTimeout(() => playSfx(659, 0.16, 'triangle', 0.12), 90);
  setTimeout(() => playSfx(784, 0.28, 'sine', 0.13), 180);

  const slimeCells = [...state.cells.values()].filter((c) => c.kind === 'slime');
  const activePathLen = slimeCells.filter((c) => c.onShortest).length;
  const par = state.activeLevel.par;
  const underPar = activePathLen <= par;
  const lvlBonus = 500 + (underPar ? 350 : 100) + state.biomass * 25;
  state.score += lvlBonus;

  const { slimePct } = calcTerritory();

  let badgeLine = '';
  if (!state.endlessMode) {
    state.clearedLevels.add(state.activeLevel.id);
    saveCleared(state.clearedLevels);
    recordLevelUnlock('hex_slime', state.activeLevel.id + 1, state.activeLevel.name);
    if (state.clearedLevels.size >= LEVELS.length && !getGameCompletion('hex_slime')) {
      const rec = markGameCompleted('hex_slime', {
        score: state.score,
        stage: LEVELS.length,
        level: LEVELS.length,
        meta: { captures: state.captures },
      });
      badgeLine = ` 🏆 GRANDMASTER BADGE UNLOCKED: ${rec?.code || ''}`;
    }
  }

  $('sh-win-kicker').textContent = underPar ? '★ SHORTEST-PATH PAR ACHIEVED!' : 'LEVEL CLEARED';
  $('sh-win-title').textContent = `🍄 ${state.activeLevel.name} Converged!`;
  $('sh-win-desc').textContent = `All Target Sinks locked in! +${lvlBonus.toLocaleString()} pts.${badgeLine}`;
  $('sh-win-path').textContent = `${activePathLen} / ${par} hex`;
  $('sh-win-caps').textContent = String(state.captures);
  $('sh-win-terr').textContent = `${slimePct}%`;
  $('sh-btn-next').textContent = state.endlessMode
    ? `Endless #${state.endlessRound + 1} →`
    : (state.levelIdx + 1 < LEVELS.length ? 'Next Level →' : '∞ Play Endless →');
  updateTopHUD();
  showToast('✓ All Target Sinks locked in! Watching pulses…');
  const wonLevel = state.activeLevel;
  if (state.winPulseTimer) clearTimeout(state.winPulseTimer);
  if (state.winModalTimer) clearTimeout(state.winModalTimer);
  state.winPulseTimer = setTimeout(() => {
    if (state.won && state.activeLevel === wonLevel) emitSlimePulse();
  }, 1100);
  state.winModalTimer = setTimeout(() => {
    if (state.won && state.activeLevel === wonLevel) {
      $('sh-win-modal').hidden = false;
    }
  }, 2400);
}

function calcTerritory() {
  let playable = 0, slime = 0, rot = 0;
  for (const c of state.cells.values()) {
    if (c.kind === 'rock') continue;
    playable++;
    if (c.kind === 'slime' || c.kind === 'source') slime++;
    else if (c.kind === 'rot') rot++;
  }
  return {
    slimePct: playable ? Math.round((slime / playable) * 100) : 0,
    rotPct: playable ? Math.round((rot / playable) * 100) : 0,
  };
}

function updateTopHUD() {
  const { slimePct, rotPct } = calcTerritory();
  const activeLen = [...state.cells.values()].filter((c) => c.kind === 'slime' && c.onShortest).length;
  $('sh-slime-pct').textContent = `${slimePct}%`;
  $('sh-rot-pct').textContent = `${rotPct}%`;
  $('sh-biomass').textContent = String(state.biomass);
  $('sh-path-len').textContent = `${activeLen} / ${state.activeLevel.par}`;
  $('sh-score').textContent = state.score.toLocaleString();

  const comp = getGameCompletion('hex_slime');
  $('sh-trophy-pill').textContent = comp
    ? `🏆 MASTERED 10/10 · ${comp.code}`
    : `🏆 ${state.clearedLevels.size}/${LEVELS.length} Cleared`;
}

// ---------------- Hex Geometry & Rendering ----------------
function resizeCanvas() {
  const wrap = canvas.parentElement;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  canvas.width = Math.max(1, Math.floor(w * dpr));
  canvas.height = Math.max(1, Math.floor(h * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const R = state.activeLevel ? state.activeLevel.radius : 3;
  const maxHexW = w / ((2 * R + 2.2) * Math.sqrt(3));
  const maxHexH = h / ((2 * R + 2.2) * 1.55);
  state.hexSize = Math.max(18, Math.min(44, Math.floor(Math.min(maxHexW, maxHexH))));
  state.originX = w * 0.5;
  state.originY = h * 0.5;
}

function hexToPixel(q, r) {
  const s = state.hexSize;
  const x = s * Math.sqrt(3) * (q + r / 2) + state.originX;
  const y = s * 1.5 * r + state.originY;
  return { x, y };
}

function pixelToHex(px, py) {
  const s = state.hexSize;
  const x = px - state.originX;
  const y = py - state.originY;
  const qf = ((Math.sqrt(3) / 3) * x - (1 / 3) * y) / s;
  const rf = ((2 / 3) * y) / s;
  return hexRound(qf, rf);
}

function hexRound(qf, rf) {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  let s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

function drawHexPath(cx, cy, radius) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 180) * (60 * i - 30);
    const vx = cx + radius * Math.cos(ang);
    const vy = cy + radius * Math.sin(ang);
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
}

function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 30 + Math.random() * 110;
    state.particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, color, life: 0.45 + Math.random() * 0.35, maxLife: 0.8 });
  }
}

function render(now) {
  requestAnimationFrame(render);
  const dt = Math.min(0.05, (now - (state.lastTs || now)) / 1000);
  state.lastTs = now;
  state.t += dt;

  // Periodic Crimson Rot expansion & Physarum auto-pulse
  if (!state.won && state.activeLevel.rotRate > 0) {
    state.rotTimer += dt;
    if (state.rotTimer >= state.activeLevel.rotRate) {
      state.rotTimer = 0;
      stepCrimsonRot();
    }
  }
  state.pulseTimer += dt;
  if (state.pulseTimer >= 2.2) {
    state.pulseTimer = 0;
    emitSlimePulse();
  }

  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.clearRect(0, 0, w, h);

  const s = state.hexSize;

  // 1. Draw Wesnoth-style hex tiles
  for (const [k, c] of state.cells) {
    const { x, y } = hexToPixel(c.q, c.r);
    const isHover = k === state.hoverKey;

    // Smooth Physarum vein strength reinforcement/decay
    const targetVein = c.onShortest ? 1.0 : (c.dist < Infinity ? 0.48 : 0.18);
    c.veinStrength += (targetVein - c.veinStrength) * Math.min(1, dt * 4.5);

    drawHexPath(x, y, s - 1.5);
    if (c.kind === 'rock') {
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.font = `900 ${Math.round(s * 0.48)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⛰', x, y);
      continue;
    }

    if (c.kind === 'empty') {
      ctx.fillStyle = isHover ? 'rgba(250, 204, 21, 0.14)' : 'rgba(22, 34, 56, 0.85)';
      ctx.fill();
      ctx.strokeStyle = isHover ? '#facc15' : 'rgba(100, 116, 139, 0.32)';
      ctx.lineWidth = isHover ? 2 : 1.2;
      ctx.stroke();
    } else if (c.kind === 'rot') {
      const throb = 0.78 + 0.22 * Math.sin(state.t * 4 + c.q);
      ctx.fillStyle = `rgba(159, 18, 57, ${0.75 * throb})`;
      ctx.fill();
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (c.kind === 'source') {
      ctx.fillStyle = 'rgba(6, 95, 70, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else if (c.kind === 'sink') {
      const matched = c.outVal === c.target;
      ctx.fillStyle = matched ? 'rgba(6, 95, 70, 0.95)' : 'rgba(30, 58, 138, 0.88)';
      ctx.fill();
      ctx.strokeStyle = matched ? '#4ade80' : '#38bdf8';
      ctx.lineWidth = matched ? 3.2 : 2.4;
      ctx.stroke();
    } else if (c.kind === 'slime') {
      const alpha = c.streamClash || c.needsJunction ? 0.14 : (0.22 + 0.32 * c.veinStrength);
      ctx.fillStyle = c.streamClash
        ? 'rgba(244, 63, 94, 0.22)'
        : (c.needsJunction ? 'rgba(245, 158, 11, 0.18)' : `rgba(202, 138, 4, ${alpha})`);
      ctx.fill();
      if (c.streamClash || c.needsJunction) ctx.setLineDash([4, 3]);
      ctx.strokeStyle = c.streamClash
        ? '#fb7185'
        : (c.needsJunction ? '#fbbf24' : (c.onShortest ? '#fde047' : 'rgba(250, 204, 21, 0.55)'));
      ctx.lineWidth = c.onShortest ? 2.6 : 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 2. Draw organic Physarum slime veins connecting conductive neighbors
  for (const c of state.cells.values()) {
    if (!isConductive(c) || c.streamClash) continue;
    const a = hexToPixel(c.q, c.r);
    for (const p of c.parents) {
      if (p.outVal === null) continue;
      const b = hexToPixel(p.q, p.r);
      const isMain = c.onShortest && p.onShortest;
      ctx.beginPath();
      const midX = (a.x + b.x) * 0.5 + Math.sin(state.t * 2.5 + c.q + c.r) * (isMain ? 3 : 1.5);
      const midY = (a.y + b.y) * 0.5 + Math.cos(state.t * 2.5 + c.q) * (isMain ? 3 : 1.5);
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(midX, midY, a.x, a.y);
      ctx.strokeStyle = isMain ? 'rgba(253, 224, 71, 0.92)' : 'rgba(250, 204, 21, 0.35)';
      ctx.lineWidth = isMain ? Math.max(4, s * 0.16) : Math.max(2, s * 0.07);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  // 3. Draw animated nutrient pulses along shortest paths
  for (let i = state.pulses.length - 1; i >= 0; i--) {
    const pl = state.pulses[i];
    pl.p += dt * pl.speed;
    if (pl.p >= 1) { state.pulses.splice(i, 1); continue; }
    const x = pl.x0 + (pl.x1 - pl.x0) * pl.p;
    const y = pl.y0 + (pl.y1 - pl.y0) * pl.p;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(3, s * 0.13), 0, Math.PI * 2);
    ctx.fillStyle = '#fef9c3';
    ctx.fill();
  }

  // 4. Draw symbols & live computed values on hexes
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of state.cells.values()) {
    const { x, y } = hexToPixel(c.q, c.r);
    if (c.kind === 'source') {
      ctx.fillStyle = '#a7f3d0';
      ctx.font = `900 ${Math.round(s * 0.26)}px sans-serif`;
      ctx.fillText('SRC', x, y - s * 0.34);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(s * 0.52)}px monospace`;
      ctx.fillText(String(c.val), x, y + s * 0.1);
    } else if (c.kind === 'sink') {
      const matched = c.outVal === c.target;
      ctx.fillStyle = matched ? '#bbf7d0' : '#bae6fd';
      ctx.font = `900 ${Math.round(s * 0.24)}px sans-serif`;
      ctx.fillText(matched ? '✓ MATCH' : 'TARGET', x, y - s * 0.38);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(s * 0.44)}px monospace`;
      ctx.fillText(String(c.target), x, y + s * 0.02);
      ctx.fillStyle = matched ? '#4ade80' : '#fbbf24';
      ctx.font = `800 ${Math.round(s * 0.25)}px monospace`;
      ctx.fillText(`in:${c.outVal !== null ? c.outVal : '—'}`, x, y + s * 0.42);
    } else if (c.kind === 'slime') {
      const tDef = TOOLS.find((t) => t.id === c.gate) || TOOLS[0];
      ctx.fillStyle = tDef.color;
      ctx.font = `900 ${Math.round(s * 0.42)}px monospace`;
      ctx.fillText(tDef.sym, x, y - s * 0.14);
      if (c.outVal !== null) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(s * 0.3)}px monospace`;
        ctx.fillText(String(c.outVal), x, y + s * 0.34);
      } else if (c.needsJunction) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = `800 ${Math.round(s * 0.22)}px monospace`;
        ctx.fillText('2-in', x, y + s * 0.36);
      } else if (c.streamClash) {
        ctx.fillStyle = '#fb7185';
        ctx.font = `800 ${Math.round(s * 0.22)}px monospace`;
        ctx.fillText('gate!', x, y + s * 0.36);
      }
    } else if (c.kind === 'rot') {
      ctx.fillStyle = '#fecdd3';
      ctx.font = `900 ${Math.round(s * 0.42)}px sans-serif`;
      ctx.fillText('☣', x, y);
    }
  }

  // 5. Particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { state.particles.splice(i, 1); continue; }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - 2.5, pt.y - 2.5, 5, 5);
  }
  ctx.globalAlpha = 1;
}

// ---------------- Interaction ----------------
function interactHex(q, r, forceErase = false) {
  if (state.won) return;
  const c = state.cells.get(hexKey(q, r));
  if (!c) return;
  if (c.kind === 'rock' || c.kind === 'source' || c.kind === 'sink' || c.kind === 'rot') {
    if (c.kind === 'rot') showToast('Surround Crimson Rot with Slime to capture it (Go rule)!');
    return;
  }

  const toolId = forceErase ? 'erase' : state.tool;
  const toolDef = TOOLS.find((t) => t.id === toolId) || TOOLS[0];

  if (toolId === 'erase') {
    if (c.kind === 'slime') {
      const prevDef = TOOLS.find((t) => t.id === c.gate);
      state.biomass += prevDef ? prevDef.cost : 1;
      c.kind = 'empty';
      c.gate = null;
      playSfx(240, 0.06, 'sine', 0.06);
      recomputeNetwork(false);
    }
    return;
  }

  // Placing or upgrading a gate on empty or existing slime hex
  const prevCost = c.kind === 'slime' ? ((TOOLS.find((t) => t.id === c.gate) || {}).cost || 1) : 0;
  if (c.kind === 'slime' && c.gate === toolId) return;
  const netCost = toolDef.cost - prevCost;
  if (state.biomass < netCost) {
    showToast('Out of Biomass! Erase unused slime or capture Crimson Rot (+2 biomass/hex).');
    playSfx(160, 0.1, 'sawtooth', 0.07);
    return;
  }

  state.biomass -= netCost;
  c.kind = 'slime';
  c.gate = toolId;
  c.veinStrength = 0.7;
  const pt = hexToPixel(c.q, c.r);
  spawnParticles(pt.x, pt.y, toolDef.color, 10);
  playSfx(320 + toolDef.cost * 90, 0.07, 'triangle', 0.07);

  checkGoCaptures();
  recomputeNetwork(true);
}

function buildToolbar() {
  const wrap = $('sh-tools');
  wrap.replaceChildren();
  TOOLS.forEach((t) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sh-tool-btn' + (state.tool === t.id ? ' is-active' : '');
    btn.title = `${t.desc} [${t.key}]`;
    const sym = document.createElement('span');
    sym.className = 'sh-tool-sym';
    sym.textContent = t.sym;
    const nm = document.createElement('span');
    nm.className = 'sh-tool-name';
    nm.textContent = `${t.key}. ${t.name}`;
    const cost = document.createElement('span');
    cost.className = 'sh-tool-cost';
    cost.textContent = t.cost > 0 ? `${t.cost} bio` : 'refund';
    btn.append(sym, nm, cost);
    btn.addEventListener('click', () => {
      state.tool = t.id;
      buildToolbar();
    });
    wrap.appendChild(btn);
  });
}

function renderLevelGrid() {
  const grid = $('sh-level-grid');
  grid.replaceChildren();
  LEVELS.forEach((lvl) => {
    const done = state.clearedLevels.has(lvl.id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'sh-lvl-card' + (done ? ' is-cleared' : '') + (!state.endlessMode && state.levelIdx === lvl.id ? ' is-current' : '');
    const title = document.createElement('strong');
    title.textContent = `${done ? '✅ ' : ''}${lvl.id + 1}. ${lvl.name}`;
    const sub = document.createElement('small');
    sub.textContent = `Par ${lvl.par} · ${lvl.sinks.length} sink${lvl.sinks.length > 1 ? 's' : ''}${lvl.rotRate ? ' · Crimson Rot' : ''}`;
    card.append(title, sub);
    card.addEventListener('click', () => loadLevel(lvl.id, false));
    grid.appendChild(card);
  });
}

// Canvas pointer events
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const h = pixelToHex(e.clientX - rect.left, e.clientY - rect.top);
  const k = hexKey(h.q, h.r);
  state.hoverKey = state.cells.has(k) ? k : null;
});
canvas.addEventListener('pointerleave', () => { state.hoverKey = null; });
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const h = pixelToHex(e.clientX - rect.left, e.clientY - rect.top);
  interactHex(h.q, h.r, e.button === 2);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Buttons & Keyboard
$('sh-btn-pulse').addEventListener('click', emitSlimePulse);
$('sh-btn-reset').addEventListener('click', () => loadLevel(state.levelIdx, state.endlessMode));
$('sh-btn-levels').addEventListener('click', () => { renderLevelGrid(); $('sh-levels-modal').hidden = false; });
$('sh-btn-close-levels').addEventListener('click', () => { $('sh-levels-modal').hidden = true; });
$('sh-btn-endless').addEventListener('click', () => { state.endlessRound = 1; loadLevel(0, true); });
$('sh-btn-help').addEventListener('click', () => { $('sh-help-modal').hidden = false; });
$('sh-btn-close-help').addEventListener('click', () => { $('sh-help-modal').hidden = true; });
$('sh-btn-replay').addEventListener('click', () => loadLevel(state.levelIdx, state.endlessMode));
$('sh-btn-next').addEventListener('click', () => {
  if (state.endlessMode) {
    state.endlessRound++;
    loadLevel(0, true);
  } else if (state.levelIdx + 1 < LEVELS.length) {
    loadLevel(state.levelIdx + 1, false);
  } else {
    state.endlessRound = 1;
    loadLevel(0, true);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === ' ') { e.preventDefault(); emitSlimePulse(); return; }
  if (e.key.toLowerCase() === 'r') { loadLevel(state.levelIdx, state.endlessMode); return; }
  const found = TOOLS.find((t) => t.key === e.key);
  if (found) { state.tool = found.id; buildToolbar(); }
});
window.addEventListener('resize', resizeCanvas);

// Boot
buildToolbar();
loadLevel(0, false);
requestAnimationFrame(render);
