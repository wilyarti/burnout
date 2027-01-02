/* ============================================================================
   CLOCKWORK — Free-Floating Sequential Pulse Machines (Clocks, Locks, Adders,
   Counters, Encrypters) using ANSI/IEEE Gates + DFF 1-Tick Memory Flip-Flops
   ============================================================================ */

import { recordLevelUnlock, markGameCompleted, getGameCompletion } from './bayes_engine.js?v=20261231.515';

const STORAGE_KEY = 'burnout_clockwork_cleared_v1';
const $ = (id) => document.getElementById(id);

const GATE_DEFS = [
  { type: 'DFF',  key: '1', label: 'DFF',  inputs: 1, seq: true,  desc: '1-tick memory flip-flop (stores D -> Q on clock)' },
  { type: 'XOR',  key: '2', label: 'XOR',  inputs: 2, seq: false, fn: (a, b) => (a ^ b) & 1 },
  { type: 'AND',  key: '3', label: 'AND',  inputs: 2, seq: false, fn: (a, b) => (a & b) & 1 },
  { type: 'OR',   key: '4', label: 'OR',   inputs: 2, seq: false, fn: (a, b) => (a | b) & 1 },
  { type: 'NOT',  key: '5', label: 'NOT',  inputs: 1, seq: false, fn: (a) => (a ^ 1) & 1 },
  { type: 'NAND', key: '6', label: 'NAND', inputs: 2, seq: false, fn: (a, b) => ((a & b) ^ 1) & 1 },
  { type: 'NOR',  key: '7', label: 'NOR',  inputs: 2, seq: false, fn: (a, b) => ((a | b) ^ 1) & 1 },
];
const GATE_MAP = new Map(GATE_DEFS.map((g) => [g.type, g]));

// 8 Real Sequential Machines: Clocks -> Locks -> Counters -> Adders -> Encrypters
const LEVELS = [
  {
    id: 0, cat: 'Clock', name: 'Clock Divider (÷2)', ticks: 8,
    inNames: [], outNames: ['CLK/2'],
    goal: 'Build an oscillating toggle clock (0,1,0,1...) using NOT + DFF in a feedback loop!',
    tests: [{
      inStreams: [],
      targetStreams: [[0, 1, 0, 1, 0, 1, 0, 1]],
    }],
  },
  {
    id: 1, cat: 'Clock', name: '1-Tick Pulse Echo', ticks: 8,
    inNames: ['IN'], outNames: ['ECHO'],
    goal: 'Delay the incoming pulse stream by exactly 1 clock tick using a DFF memory gate.',
    tests: [
      { inStreams: [[1, 0, 1, 1, 0, 0, 1, 0]], targetStreams: [[0, 1, 0, 1, 1, 0, 0, 1]] },
      { inStreams: [[0, 1, 1, 0, 1, 0, 0, 1]], targetStreams: [[0, 0, 1, 1, 0, 1, 0, 0]] },
    ],
  },
  {
    id: 2, cat: 'Lock', name: 'Double-Pulse Lock (1→1)', ticks: 8,
    inNames: ['KEY'], outNames: ['OPEN'],
    goal: 'Electronic Lock: unlock (1) ONLY when two 1-pulses arrive back-to-back (KEY & DFF(KEY)).',
    tests: [
      { inStreams: [[1, 0, 1, 1, 0, 1, 1, 1]], targetStreams: [[0, 0, 0, 1, 0, 0, 1, 1]] },
      { inStreams: [[0, 1, 1, 0, 0, 1, 0, 1]], targetStreams: [[0, 0, 1, 0, 0, 0, 0, 0]] },
    ],
  },
  {
    id: 3, cat: 'Lock', name: 'Latched Alarm Lock', ticks: 8,
    inNames: ['TRIG'], outNames: ['LOCK'],
    goal: 'Sticky Latch: stay 0 until TRIG pulses 1 once, then stay locked ON (1) forever (TRIG | DFF)!',
    tests: [
      { inStreams: [[0, 0, 1, 0, 0, 0, 0, 0]], targetStreams: [[0, 0, 1, 1, 1, 1, 1, 1]] },
      { inStreams: [[0, 0, 0, 0, 1, 0, 0, 0]], targetStreams: [[0, 0, 0, 0, 1, 1, 1, 1]] },
    ],
  },
  {
    id: 4, cat: 'Clock', name: 'Rising-Edge Trigger', ticks: 8,
    inNames: ['SIG'], outNames: ['EDGE'],
    goal: 'Fire a single 1-tick pulse ONLY on the rising edge when SIG jumps 0 → 1 (SIG & ~DFF(SIG)).',
    tests: [
      { inStreams: [[0, 1, 1, 1, 0, 0, 1, 1]], targetStreams: [[0, 1, 0, 0, 0, 0, 1, 0]] },
      { inStreams: [[1, 1, 0, 1, 0, 1, 1, 0]], targetStreams: [[1, 0, 0, 1, 0, 1, 0, 0]] },
    ],
  },
  {
    id: 5, cat: 'Counter', name: '2-Bit Binary Counter', ticks: 8,
    inNames: [], outNames: ['BIT0', 'BIT1'],
    goal: 'Count 00 → 01 → 10 → 11 → 00 on every tick! Toggle BIT0 (~Q0), toggle BIT1 with Q1 ^ Q0.',
    tests: [{
      inStreams: [],
      targetStreams: [
        [0, 1, 0, 1, 0, 1, 0, 1],
        [0, 0, 1, 1, 0, 0, 1, 1],
      ],
    }],
  },
  {
    id: 6, cat: 'Adder', name: 'Bit-Serial Pulse Adder', ticks: 8,
    inNames: ['A', 'B'], outNames: ['SUM'],
    goal: 'Add binary pulse trains (LSB first) with 1 Full Adder + 1 DFF carry loop! (5+3=8 & 13+7=20)',
    tests: [
      // 5 (10100000) + 3 (11000000) = 8 (00010000)
      { inStreams: [[1, 0, 1, 0, 0, 0, 0, 0], [1, 1, 0, 0, 0, 0, 0, 0]], targetStreams: [[0, 0, 0, 1, 0, 0, 0, 0]] },
      // 13 (10110000) + 7 (11100000) = 20 (00101000)
      { inStreams: [[1, 0, 1, 1, 0, 0, 0, 0], [1, 1, 1, 0, 0, 0, 0, 0]], targetStreams: [[0, 0, 1, 0, 1, 0, 0, 0]] },
    ],
  },
  {
    id: 7, cat: 'Encrypter', name: 'CBC XOR Stream Encrypter', ticks: 8,
    inNames: ['MSG', 'SEED'], outNames: ['CIPHER'],
    goal: 'Cipher-Block-Chaining Encrypter: CIPHER = MSG ^ SEED ^ DFF(CIPHER) (2 XORs + 1 DFF loop)!',
    tests: [
      { inStreams: [[1, 0, 1, 1, 0, 1, 0, 0], [0, 1, 1, 0, 1, 0, 1, 1]], targetStreams: [[1, 0, 0, 1, 0, 1, 0, 1]] },
      { inStreams: [[0, 1, 0, 1, 1, 1, 0, 1], [1, 1, 0, 1, 0, 1, 1, 0]], targetStreams: [[1, 1, 1, 1, 0, 0, 1, 0]] },
    ],
  },
];

const SANDBOX_LEVEL = {
  id: 99, cat: 'Sandbox', name: 'Free Pulse Sandbox', ticks: 8,
  inNames: ['A', 'B', 'C'], outNames: ['OUT0', 'OUT1'],
  goal: 'Free Sandbox: tap left lights to toggle live pulses, press ▶ Run or ⏭ +1 Tick to test any machine!',
  tests: [{ inStreams: [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]], targetStreams: [] }],
};

// ---------- State ----------
const state = {
  levelIdx: 0,
  sandbox: false,
  activeLevel: LEVELS[0],
  clearedLevels: new Set(),
  won: false,
  muted: false,

  // Clock
  running: false,
  hz: 2,
  tick: 0,
  clockAccum: 0,
  sandboxInBits: [0, 0, 0],

  // Circuit
  nextGateId: 1,
  gates: [], // { id, type, nx, ny, val, q }
  wires: [], // { id, from:{kind:'in'|'gate', idx|id}, to:{kind:'out'|'gate', idx|id, port} }
  nextWireId: 1,
  undoStack: [],

  // Simulation snapshots for primary test [tick 0..ticks-1]
  simFrames: [], // [{ inVals, gateVals, outVals, combCycle }]
  allTestsPass: false,
  matchPct: 0,
  hasCombCycle: false,

  // UI & Pointer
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
  drag: null,
  pendingWire: null,
  lastGateTapTs: 0,
  lastGateTapId: -1,
  particles: [],
  animTime: 0,
  toastTimer: null,
};

let canvas, ctx, audioCtx = null;

function playTone(freq, dur = 0.07, type = 'triangle', vol = 0.06) {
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
  const el = $('cw-toast');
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
  evaluateAllTests(false);
}

// ---------- Synchronous Clocked Simulation Engine ----------
function runTestSimulation(inStreams, numTicks, nOut) {
  const incoming = new Map();
  for (const w of state.wires) {
    const k = w.to.kind === 'out' ? `out:${w.to.idx}` : `gate:${w.to.id}:${w.to.port}`;
    incoming.set(k, w.from);
  }

  // DFF stored states start at 0 at t=0
  const dffQ = new Map();
  for (const g of state.gates) if (g.type === 'DFF') dffQ.set(g.id, 0);

  const frames = [];
  let anyCombCycle = false;

  for (let t = 0; t < numTicks; t++) {
    const inVals = inStreams.map((s) => (s[t] ? 1 : 0));
    const gateVals = new Map();
    for (const g of state.gates) {
      gateVals.set(g.id, g.type === 'DFF' ? (dffQ.get(g.id) || 0) : 0);
    }

    const readSrc = (from) => {
      if (!from) return null;
      if (from.kind === 'in') return inVals[from.idx] ? 1 : 0;
      return gateVals.has(from.id) ? gateVals.get(from.id) : 0;
    };

    // Evaluate combinational gates to fixed point (DFF outputs stay constant during tick!)
    const combGates = state.gates.filter((g) => g.type !== 'DFF');
    const maxPasses = Math.max(2, combGates.length + 2);
    let changed = true;
    let passes = 0;
    while (changed && passes < maxPasses) {
      changed = false;
      passes++;
      for (const g of combGates) {
        const def = GATE_MAP.get(g.type);
        const args = [];
        for (let p = 0; p < def.inputs; p++) {
          const v = readSrc(incoming.get(`gate:${g.id}:${p}`));
          args.push(v === null ? 0 : v);
        }
        const nv = def.fn(...args) & 1;
        if (nv !== gateVals.get(g.id)) {
          gateVals.set(g.id, nv);
          changed = true;
        }
      }
    }
    if (changed && combGates.length > 0) anyCombCycle = true;

    const outVals = [];
    for (let i = 0; i < nOut; i++) {
      const src = incoming.get(`out:${i}`);
      outVals.push(src ? readSrc(src) : null);
    }

    frames.push({ inVals, gateVals, outVals, combCycle: changed && combGates.length > 0 });

    // Rising clock edge: latch every DFF's D input for next tick!
    const nextQ = new Map();
    for (const g of state.gates) {
      if (g.type === 'DFF') {
        const v = readSrc(incoming.get(`gate:${g.id}:0`));
        nextQ.set(g.id, v === null ? 0 : v);
      }
    }
    for (const [id, qv] of nextQ.entries()) dffQ.set(id, qv);
  }

  return { frames, anyCombCycle };
}

function evaluateAllTests(allowWin = true) {
  const lvl = state.activeLevel;
  const nOut = lvl.outNames.length;

  if (state.sandbox) {
    const streams = state.sandboxInBits.map((b) => new Array(lvl.ticks).fill(b));
    const sim = runTestSimulation(streams, lvl.ticks, nOut);
    state.simFrames = sim.frames;
    state.hasCombCycle = sim.anyCombCycle;
    state.matchPct = 100;
    state.allTestsPass = false;
    updateWaveBar();
    updateHUD();
    return;
  }

  let totalChecks = 0;
  let passedChecks = 0;
  let anyCycle = false;
  let primaryFrames = [];

  lvl.tests.forEach((tc, idx) => {
    const sim = runTestSimulation(tc.inStreams, lvl.ticks, nOut);
    if (sim.anyCombCycle) anyCycle = true;
    if (idx === 0) primaryFrames = sim.frames;

    for (let oi = 0; oi < nOut; oi++) {
      for (let t = 0; t < lvl.ticks; t++) {
        totalChecks++;
        const got = sim.frames[t].outVals[oi];
        const want = tc.targetStreams[oi][t];
        if (got !== null && got === want) passedChecks++;
      }
    }
  });

  state.simFrames = primaryFrames;
  state.hasCombCycle = anyCycle;
  state.matchPct = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;
  state.allTestsPass = !anyCycle && totalChecks > 0 && passedChecks === totalChecks;

  updateWaveBar();
  updateHUD();

  if (allowWin && !state.won && state.allTestsPass) {
    triggerWin();
  }
}

function triggerWin() {
  state.won = true;
  const lvl = state.activeLevel;
  const nGates = state.gates.length;
  const nDffs = state.gates.filter((g) => g.type === 'DFF').length;

  const { outPins } = getLayout();
  for (const p of outPins) spawnSparks(p.cx, p.cy, '#4ade80', 16);
  playTone(523.25, 0.14, 'triangle', 0.11);
  setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.11), 95);
  setTimeout(() => playTone(783.99, 0.22, 'triangle', 0.12), 190);
  setTimeout(() => playTone(1046.5, 0.30, 'sine', 0.12), 290);

  let badgeLine = '';
  if (!state.sandbox) {
    state.clearedLevels.add(lvl.id);
    saveCleared();
    recordLevelUnlock('clockwork', lvl.id + 1, lvl.name);
    if (state.clearedLevels.size >= LEVELS.length && !getGameCompletion('clockwork')) {
      const rec = markGameCompleted('clockwork', {
        score: state.clearedLevels.size * 1000,
        level: LEVELS.length,
        meta: { cleared: LEVELS.length },
      });
      if (rec && rec.code) badgeLine = ` 🏆 GRANDMASTER BADGE: ${rec.code}`;
    }
  }

  $('cw-win-kicker').textContent = `MACHINE ${lvl.id + 1}/${LEVELS.length} VERIFIED`;
  $('cw-win-title').textContent = `⏱️ ${lvl.name} — 100% Sync!`;
  $('cw-win-desc').textContent = `Passed all ${lvl.tests.length} multi-tick pulse train test${lvl.tests.length > 1 ? 's' : ''}.${badgeLine}`;
  $('cw-win-cat').textContent = lvl.cat;
  $('cw-win-gates').textContent = String(nGates);
  $('cw-win-dffs').textContent = String(nDffs);
  $('cw-btn-next').textContent = lvl.id + 1 < LEVELS.length ? 'Next Machine →' : '🧪 Enter Free Sandbox';
  if (!state.running) state.running = true;
  updateHUD();
  showToast('✓ 100% Sync! Watching machine run…', 3200);
  if (state.winModalTimer) clearTimeout(state.winModalTimer);
  state.winModalTimer = setTimeout(() => {
    if (state.won && state.activeLevel === lvl) {
      $('cw-win-modal').hidden = false;
    }
  }, 3400);
}

// ---------- HUD & Waveform Strip ----------
function updateHUD() {
  const lvl = state.activeLevel;
  $('cw-tick-val').textContent = `${state.tick + 1} / ${lvl.ticks}`;
  $('cw-match-val').textContent = state.sandbox ? 'LIVE' : `${state.matchPct}%`;
  $('cw-cycle-warn').hidden = !state.hasCombCycle;
  $('cw-btn-play').textContent = state.running ? '⏸ Pause' : '▶ Run';
  $('cw-btn-speed').textContent = `${state.hz} Hz`;

  const comp = getGameCompletion('clockwork');
  $('cw-trophy-pill').textContent = comp
    ? `🏆 ${state.clearedLevels.size}/${LEVELS.length} · ${comp.code}`
    : `🏆 ${state.clearedLevels.size}/${LEVELS.length}`;
}

function updateWaveBar() {
  const bar = $('cw-wave-bar');
  bar.textContent = '';
  const lvl = state.activeLevel;
  const tc0 = lvl.tests[0];
  const nOut = lvl.outNames.length;

  for (let oi = 0; oi < nOut; oi++) {
    const row = document.createElement('div');
    row.className = 'cw-wave-row';

    const lbl = document.createElement('span');
    lbl.className = 'cw-wave-lbl';
    lbl.textContent = lvl.outNames[oi];
    row.appendChild(lbl);

    for (let t = 0; t < lvl.ticks; t++) {
      const cell = document.createElement('div');
      cell.className = `cw-wave-cell${state.tick === t ? ' is-now' : ''}`;
      cell.title = `Jump to tick ${t + 1}`;
      cell.addEventListener('click', () => {
        state.tick = t;
        updateWaveBar();
        updateHUD();
      });

      const got = state.simFrames[t] ? state.simFrames[t].outVals[oi] : null;
      const tgt = !state.sandbox && tc0.targetStreams[oi] ? tc0.targetStreams[oi][t] : null;

      const dGot = document.createElement('span');
      const err = tgt !== null && got !== tgt;
      dGot.className = `cw-dot${got === 1 ? ' got-1' : ''}${err ? ' got-err' : ''}`;
      cell.appendChild(dGot);

      if (tgt !== null) {
        const dTgt = document.createElement('span');
        dTgt.className = `cw-dot${tgt === 1 ? ' tgt-1' : ''}`;
        cell.appendChild(dTgt);
      }
      row.appendChild(cell);
    }
    bar.appendChild(row);
  }
}

function loadLevel(idx, isSandbox = false) {
  state.sandbox = isSandbox;
  const lvl = isSandbox ? SANDBOX_LEVEL : LEVELS[Math.max(0, Math.min(LEVELS.length - 1, idx))];
  state.levelIdx = isSandbox ? state.levelIdx : lvl.id;
  state.activeLevel = lvl;
  state.gates = [];
  state.wires = [];
  state.undoStack = [];
  state.pendingWire = null;
  state.drag = null;
  state.selectedGateId = null;
  if (state.winModalTimer) { clearTimeout(state.winModalTimer); state.winModalTimer = null; }
  state.won = false;
  state.tick = 0;
  state.running = true;
  state.clockAccum = 0;
  state.sandboxInBits = [0, 0, 0];

  $('cw-level-badge').textContent = isSandbox
    ? '🧪 Free Pulse Sandbox'
    : `LVL ${lvl.id + 1}/${LEVELS.length} · ${lvl.name}`;
  $('cw-goal-text').textContent = lvl.goal;
  $('cw-win-modal').hidden = true;
  $('cw-levels-modal').hidden = true;

  evaluateAllTests(false);
}

function openLevelsModal() {
  const grid = $('cw-level-grid');
  grid.textContent = '';
  for (const lvl of LEVELS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cw-lvl-card${state.clearedLevels.has(lvl.id) ? ' cleared' : ''}${!state.sandbox && state.activeLevel.id === lvl.id ? ' current' : ''}`;

    const top = document.createElement('div');
    top.className = 'cw-lvl-top';
    const n = document.createElement('span');
    n.textContent = `LVL ${lvl.id + 1}`;
    const st = document.createElement('span');
    st.textContent = state.clearedLevels.has(lvl.id) ? '✓ Verified' : lvl.cat;
    top.append(n, st);

    const nm = document.createElement('div');
    nm.className = 'cw-lvl-name';
    nm.textContent = lvl.name;

    const cat = document.createElement('div');
    cat.className = 'cw-lvl-cat';
    cat.textContent = `${lvl.inNames.length} in → ${lvl.outNames.length} out · ${lvl.ticks} ticks`;

    btn.append(top, nm, cat);
    btn.addEventListener('click', () => loadLevel(lvl.id, false));
    grid.appendChild(btn);
  }
  $('cw-levels-modal').hidden = false;
}

// ---------- Layout & Free-Floating Gate Geometry (exact index.html look!) ----------
function getGateDims(type) {
  const compact = state.width < 520;
  return { w: compact ? 58 : 66, h: type === 'DFF' ? (compact ? 42 : 46) : (compact ? 38 : 42) };
}

function getLayout() {
  const lvl = state.activeLevel;
  const nIn = lvl.inNames.length;
  const nOut = lvl.outNames.length;
  const compact = state.width < 520;
  const lightR = compact ? 14 : 17;
  const padX = compact ? 24 : 36;
  const padTop = compact ? 26 : 32;
  const padBot = compact ? 26 : 32;
  const usableH = Math.max(140, state.height - padTop - padBot);

  const inCx = padX;
  const outTgtCx = state.width - padX;
  const outCurCx = state.sandbox ? outTgtCx : outTgtCx - lightR * 2.15;
  const inPortX = inCx + lightR + 6;
  const outPortX = outCurCx - lightR - 6;

  const midStart = (nIn > 0 ? inPortX : 18) + (compact ? 16 : 26);
  const midEnd = outPortX - (compact ? 16 : 26);
  const gateW = compact ? 58 : 66;
  const gateH = compact ? 42 : 46;
  const spanX = Math.max(20, midEnd - midStart - gateW);
  const spanY = Math.max(20, usableH - gateH);

  const inPins = [];
  if (nIn > 0) {
    const step = usableH / nIn;
    for (let i = 0; i < nIn; i++) {
      const cy = padTop + step * (i + 0.5);
      inPins.push({ idx: i, name: lvl.inNames[i], cx: inCx, cy, r: lightR, portX: inPortX, portY: cy });
    }
  }

  const outPins = [];
  const oStep = usableH / nOut;
  for (let i = 0; i < nOut; i++) {
    const cy = padTop + oStep * (i + 0.5);
    outPins.push({ idx: i, name: lvl.outNames[i], cx: outTgtCx, curCx: outCurCx, cy, r: lightR, portX: outPortX, portY: cy });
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
  const isXor = g.type === 'XOR';
  const inOff = isXor ? 3 : (isCurved ? 6 : 0);

  const inputs = [];
  if (def.inputs === 1) {
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 0, x: x + inOff, y: cy });
  } else {
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 0, x: x + inOff, y: y + h * 0.28 });
    inputs.push({ role: 'dst', kind: 'gate', id: g.id, port: 1, x: x + inOff, y: y + h * 0.72 });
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
  for (const p of lay.inPins) ports.push({ role: 'src', kind: 'in', idx: p.idx, x: p.portX, y: p.portY });
  for (const p of lay.outPins) ports.push({ role: 'dst', kind: 'out', idx: p.idx, x: p.portX, y: p.portY });
  for (const g of state.gates) {
    const gr = getGateRect(g, lay);
    for (const inp of gr.inputs) ports.push(inp);
    ports.push(gr.output);
  }
  return ports;
}

// ---------- Gate Spawn + Auto-Connect ----------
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
  const presetPos = [
    [0.24, 0.28], [0.24, 0.72], [0.56, 0.50], [0.56, 0.20],
    [0.56, 0.78], [0.82, 0.50], [0.82, 0.22], [0.82, 0.78],
  ];
  const [nx, ny] = presetPos[idx] || [
    Math.min(0.86, 0.22 + ((Math.floor(idx / 3) * 0.28) % 0.65)),
    [0.22, 0.50, 0.78][idx % 3],
  ];

  const gate = { id: state.nextGateId++, type, nx, ny };
  const prevGates = [...state.gates];
  state.gates.push(gate);
  state.selectedGateId = gate.id;

  const nIn = lvl.inNames.length;
  const nOut = lvl.outNames.length;
  if (def.inputs === 1) {
    if (prevGates.length > 0 && (nIn === 0 || idx >= nIn)) {
      setWireDirect({ kind: 'gate', id: prevGates[prevGates.length - 1].id }, { kind: 'gate', id: gate.id, port: 0 });
    } else if (nIn > 0) {
      setWireDirect({ kind: 'in', idx: idx % nIn }, { kind: 'gate', id: gate.id, port: 0 });
    }
  } else {
    if (nIn >= 2 && idx === 0) {
      setWireDirect({ kind: 'in', idx: 0 }, { kind: 'gate', id: gate.id, port: 0 });
      setWireDirect({ kind: 'in', idx: 1 }, { kind: 'gate', id: gate.id, port: 1 });
    } else if (nIn >= 1 && prevGates.length >= 1) {
      setWireDirect({ kind: 'in', idx: 0 }, { kind: 'gate', id: gate.id, port: 0 });
      setWireDirect({ kind: 'gate', id: prevGates[prevGates.length - 1].id }, { kind: 'gate', id: gate.id, port: 1 });
    } else if (prevGates.length >= 2) {
      setWireDirect({ kind: 'gate', id: prevGates[prevGates.length - 2].id }, { kind: 'gate', id: gate.id, port: 0 });
      setWireDirect({ kind: 'gate', id: prevGates[prevGates.length - 1].id }, { kind: 'gate', id: gate.id, port: 1 });
    }
  }

  const wiredOuts = new Set(state.wires.filter((w) => w.to.kind === 'out').map((w) => w.to.idx));
  for (let oi = 0; oi < nOut; oi++) {
    if (!wiredOuts.has(oi)) {
      setWireDirect({ kind: 'gate', id: gate.id }, { kind: 'out', idx: oi });
      break;
    }
  }

  const gr = getGateRect(gate);
  spawnSparks(gr.x + gr.w / 2, gr.cy, type === 'DFF' ? '#facc15' : '#4ade80', 10);
  playTone(type === 'DFF' ? 520 : 440, 0.06, 'triangle', 0.07);
  evaluateAllTests(true);
}

function deleteGate(gateId) {
  const idx = state.gates.findIndex((g) => g.id === gateId);
  if (idx === -1) return;
  pushUndo();
  const gr = getGateRect(state.gates[idx]);
  state.gates.splice(idx, 1);
  state.wires = state.wires.filter((w) =>
    !(w.from.kind === 'gate' && w.from.id === gateId) &&
    !(w.to.kind === 'gate' && w.to.id === gateId)
  );
  if (state.selectedGateId === gateId) state.selectedGateId = null;
  spawnSparks(gr.x + gr.w / 2, gr.cy, '#f87171', 10);
  playTone(220, 0.07, 'sawtooth', 0.05);
  evaluateAllTests(false);
}

function connectPorts(srcPort, dstPort) {
  if (srcPort.kind === 'gate' && dstPort.kind === 'gate' && srcPort.id === dstPort.id) {
    const g = state.gates.find((x) => x.id === srcPort.id);
    if (!g || g.type !== 'DFF') {
      showToast('Use a DFF gate to create a feedback loop!');
      return;
    }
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
  evaluateAllTests(true);
}

function deleteWire(wireId) {
  const idx = state.wires.findIndex((w) => w.id === wireId);
  if (idx === -1) return;
  pushUndo();
  state.wires.splice(idx, 1);
  playTone(260, 0.06, 'sine', 0.06);
  evaluateAllTests(false);
}

function spawnSparks(x, y, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 1.1 + Math.random() * 2.5;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.0, color });
  }
}

// ---------- ANSI/IEEE Gate Symbols + DFF Flip-Flop Box ----------
function drawGateSymbol(type, x, y, w, hh, fill, stroke) {
  const cy = y + hh / 2;
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (type === 'DFF') {
    // Classic clocked D-Flip-Flop box with clock triangle on bottom!
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, hh, 7) : ctx.rect(x, y, w, hh);
    ctx.fill();
    ctx.stroke();
    // Clock edge chevron at bottom center
    const cx = x + w * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - 6, y + hh);
    ctx.lineTo(cx, y + hh - 7);
    ctx.lineTo(cx + 6, y + hh);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const hasBubble = type === 'NOT' || type === 'NAND' || type === 'NOR';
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
  } else {
    const isXor = type === 'XOR';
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

// ---------- Wire Curves (handles feedback loops cleanly!) ----------
function wireCurvePoints(p0, p1) {
  if (p1.x > p0.x + 16) {
    const dx = Math.max(36, (p1.x - p0.x) * 0.45);
    return { x0: p0.x, y0: p0.y, cx1: p0.x + dx, y1c: p0.y, cx2: p1.x - dx, y2c: p1.y, x1: p1.x, y1: p1.y };
  }
  // Feedback loop arches smoothly below or above!
  const arch = (p0.y > state.height * 0.52) ? -72 : 72;
  return {
    x0: p0.x, y0: p0.y,
    cx1: p0.x + 56, y1c: p0.y + arch,
    cx2: p1.x - 56, y2c: p1.y + arch,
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

// ---------- Hit Testing & Pointer Events ----------
function hitTestPort(x, y, radius = 20, roleFilter = null) {
  let best = null;
  let bestD = radius;
  for (const p of getAllPorts()) {
    if (roleFilter && p.role !== roleFilter) continue;
    const d = Math.hypot(x - p.x, y - p.y);
    if (d <= bestD) { bestD = d; best = p; }
  }
  return best;
}

function hitTestGate(x, y) {
  const lay = getLayout();
  for (let i = state.gates.length - 1; i >= 0; i--) {
    const g = state.gates[i];
    const gr = getGateRect(g, lay);
    if (Math.hypot(x - gr.delX, y - gr.delY) <= gr.delR + 6) return { gate: g, gr, onDelete: true };
    if (x >= gr.x - 8 && x <= gr.x + gr.w + 8 && y >= gr.y - 8 && y <= gr.y + gr.h + 8) {
      return { gate: g, gr, onDelete: false };
    }
  }
  return null;
}

function hitTestWire(x, y) {
  const lay = getLayout();
  let bestId = null;
  let bestD = 10;
  for (const w of state.wires) {
    const p0 = getPortCoords(w.from, 'src', lay);
    const p1 = getPortCoords(w.to, 'dst', lay);
    if (!p0 || !p1) continue;
    const b = wireCurvePoints(p0, p1);
    for (let s = 1; s < 22; s++) {
      const pt = evalBezier(b, s / 22);
      const d = Math.hypot(x - pt.x, y - pt.y);
      if (d < bestD) { bestD = d; bestId = w.id; }
    }
  }
  return bestId;
}

function hitTestInLight(x, y) {
  for (const p of getLayout().inPins) {
    if (Math.hypot(x - p.cx, y - p.cy) <= p.r + 8) return p.idx;
  }
  return -1;
}

function samePort(a, b) {
  return Boolean(a && b && a.role === b.role && a.kind === b.kind && a.idx === b.idx && a.id === b.id && a.port === b.port);
}

function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function onPointerDown(e) {
  if (e.button === 2) return;
  const { x, y } = getCanvasPos(e);
  state.mouseX = x;
  state.mouseY = y;

  const hitG = hitTestGate(x, y);
  if (hitG && hitG.onDelete && (state.hoverGateId === hitG.gate.id || state.selectedGateId === hitG.gate.id)) {
    deleteGate(hitG.gate.id);
    return;
  }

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
    const idx = state.gates.indexOf(hitG.gate);
    if (idx !== -1) { state.gates.splice(idx, 1); state.gates.push(hitG.gate); }
    canvas.setPointerCapture?.(e.pointerId);
    state.drag = { mode: 'gate', id: hitG.gate.id, offX: x - hitG.gr.x, offY: y - hitG.gr.y };
    canvas.style.cursor = 'grabbing';
    return;
  }

  if (state.sandbox) {
    const inIdx = hitTestInLight(x, y);
    if (inIdx !== -1) {
      state.sandboxInBits[inIdx] ^= 1;
      playTone(state.sandboxInBits[inIdx] ? 640 : 360, 0.05, 'triangle', 0.06);
      evaluateAllTests(false);
      return;
    }
  }

  if (state.pendingWire) { state.pendingWire = null; return; }
  const wId = hitTestWire(x, y);
  if (wId !== null) { deleteWire(wId); return; }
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
      g.nx = Math.max(0, Math.min(1, (x - state.drag.offX - lay.midStart) / lay.spanX));
      g.ny = Math.max(0, Math.min(1, (y - state.drag.offY - lay.topPad) / lay.spanY));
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
  canvas.style.cursor = state.hoverPort ? 'crosshair' : (state.hoverDeleteGateId || state.hoverWireId ? 'pointer' : (state.hoverGateId ? 'grab' : 'default'));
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
      state.pendingWire = (state.pendingWire && samePort(state.pendingWire, drag.fromPort)) ? null : drag.fromPort;
    }
  }
}

function onContextMenu(e) {
  e.preventDefault();
  const { x, y } = getCanvasPos(e);
  state.pendingWire = null;
  const hitG = hitTestGate(x, y);
  if (hitG) { deleteGate(hitG.gate.id); return; }
  const wId = hitTestWire(x, y);
  if (wId !== null) deleteWire(wId);
}

// ---------- Render Loop ----------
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

function render(now) {
  const dt = Math.min(0.05, (now * 0.001) - (state.animTime || now * 0.001));
  state.animTime = now * 0.001;

  // Advance live clock
  if (state.running) {
    state.clockAccum += dt;
    const period = 1 / state.hz;
    if (state.clockAccum >= period) {
      state.clockAccum -= period;
      state.tick = (state.tick + 1) % state.activeLevel.ticks;
      updateWaveBar();
      updateHUD();
    }
  }

  ctx.clearRect(0, 0, state.width, state.height);

  // Subtle dot grid (matching index.html)
  ctx.fillStyle = '#1b2333';
  for (let gx = 16; gx < state.width; gx += 20) {
    for (let gy = 16; gy < state.height; gy += 20) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  const lay = getLayout();
  const lvl = state.activeLevel;
  const frame = state.simFrames[state.tick] || { inVals: [], gateVals: new Map(), outVals: [] };
  const tc0 = lvl.tests[0];
  const sigHi = '#4ade80';
  const sigLo = '#64748b';

  // 1. Wires
  for (const w of state.wires) {
    const p0 = getPortCoords(w.from, 'src', lay);
    const p1 = getPortCoords(w.to, 'dst', lay);
    if (!p0 || !p1) continue;
    const val = w.from.kind === 'in'
      ? (frame.inVals[w.from.idx] ? 1 : 0)
      : (frame.gateVals.get(w.from.id) ? 1 : 0);
    const hovered = state.hoverWireId === w.id;
    const b = wireCurvePoints(p0, p1);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y0);
    ctx.bezierCurveTo(b.cx1, b.y1c, b.cx2, b.y2c, b.x1, b.y1);
    ctx.lineCap = 'round';
    if (hovered) {
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 4.5;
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
      const t = (state.animTime * 0.85 + w.id * 0.23) % 1;
      const pt = evalBezier(b, t);
      ctx.fillStyle = '#dcfce7';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Pending wire preview
  const activeFrom = state.drag?.mode === 'wire' ? state.drag.fromPort : state.pendingWire;
  if (activeFrom) {
    const endPt = state.snapPort ? { x: state.snapPort.x, y: state.snapPort.y } : { x: state.mouseX, y: state.mouseY };
    const p0 = activeFrom.role === 'src' ? { x: activeFrom.x, y: activeFrom.y } : endPt;
    const p1 = activeFrom.role === 'src' ? endPt : { x: activeFrom.x, y: activeFrom.y };
    const b = wireCurvePoints(p0, p1);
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

  // 2. Left Input Lights (pure glowing orbs)
  for (const p of lay.inPins) {
    const val = frame.inVals[p.idx] ? 1 : 0;
    ctx.strokeStyle = val ? sigHi : sigLo;
    ctx.lineWidth = val ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(p.cx + p.r, p.cy);
    ctx.lineTo(p.portX, p.portY);
    ctx.stroke();
    drawLightOrb(p.cx, p.cy, p.r, val === 1, '#4ade80', 'rgba(74, 222, 128, 0.5)');
    drawPortDot(p.portX, p.portY, val === 1, isPortHighlighted('src', 'in', p.idx));
  }

  // 3. Right Output Light Capsules ([Your Live Light | Target Light])
  for (const p of lay.outPins) {
    const cur = frame.outVals[p.idx];
    const tgt = !state.sandbox && tc0.targetStreams[p.idx] ? tc0.targetStreams[p.idx][state.tick] : null;
    const matched = tgt !== null && cur !== null && cur === tgt;
    const mismatch = tgt !== null && cur !== null && cur !== tgt;
    const rSmall = p.r * 0.78;

    ctx.strokeStyle = cur === 1 ? sigHi : sigLo;
    ctx.lineWidth = cur === 1 ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(p.portX, p.portY);
    ctx.lineTo(p.curCx - rSmall, p.cy);
    ctx.stroke();

    if (state.sandbox) {
      drawLightOrb(p.cx, p.cy, p.r, cur === 1, '#4ade80', 'rgba(74, 222, 128, 0.5)');
    } else {
      const capPad = 4;
      const capX = p.curCx - rSmall - capPad;
      const capY = p.cy - rSmall - capPad;
      const capW = (p.cx + rSmall + capPad) - capX;
      const capH = (rSmall + capPad) * 2;
      const capR = capH / 2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(capX + capR, capY);
      ctx.arcTo(capX + capW, capY, capX + capW, capY + capH, capR);
      ctx.arcTo(capX + capW, capY + capH, capX, capY + capH, capR);
      ctx.arcTo(capX, capY + capH, capX, capY, capR);
      ctx.arcTo(capX, capY, capX + capW, capY, capR);
      ctx.closePath();
      ctx.fillStyle = matched ? 'rgba(34,197,94,0.16)' : (mismatch ? 'rgba(248,113,113,0.16)' : 'rgba(15,23,42,0.75)');
      ctx.fill();
      ctx.strokeStyle = matched ? '#4ade80' : (mismatch ? '#f87171' : '#334155');
      ctx.lineWidth = matched || mismatch ? 2 : 1.3;
      ctx.stroke();
      ctx.restore();

      drawLightOrb(p.curCx, p.cy, rSmall * 0.9, cur === 1, '#4ade80', 'rgba(74, 222, 128, 0.45)');
      drawLightOrb(p.cx, p.cy, rSmall * 0.9, tgt === 1, '#facc15', 'rgba(250, 204, 21, 0.5)');
    }
    drawPortDot(p.portX, p.portY, cur === 1, isPortHighlighted('dst', 'out', p.idx));
  }

  // 4. Gates + DFF Memory Flip-Flops
  for (const g of state.gates) {
    const gr = getGateRect(g, lay);
    const bit = (frame.gateVals.get(g.id) || 0) === 1;
    const isDragging = state.drag?.mode === 'gate' && state.drag.id === g.id;
    const isHover = state.hoverGateId === g.id || state.selectedGateId === g.id;
    const isDff = g.type === 'DFF';
    const stroke = isDragging ? '#38bdf8' : (bit ? (isDff ? '#facc15' : sigHi) : (isHover ? '#e2e8f0' : (isDff ? '#a16207' : '#475569')));
    const fill = bit ? (isDff ? '#2b240f' : '#172d22') : '#1b2436';

    drawGateSymbol(g.type, gr.x, gr.y, gr.w, gr.h, fill, stroke);

    ctx.fillStyle = isDff ? '#fde047' : '#e2e8f0';
    ctx.font = '700 11px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textCx = g.type === 'NOT' ? gr.x + gr.w * 0.34 : (g.type === 'XOR' ? gr.x + gr.w * 0.52 : gr.x + gr.w * 0.48);
    ctx.fillText(g.type, textCx, gr.cy - (isDff ? 2 : 0));

    if (isHover || isDragging) {
      ctx.save();
      ctx.fillStyle = '#f87171';
      ctx.beginPath();
      ctx.arc(gr.delX, gr.delY, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText('×', gr.delX, gr.delY + 0.5);
      ctx.restore();
    }

    for (const inp of gr.inputs) drawPortDot(inp.x, inp.y, false, isPortHighlighted('dst', 'gate', g.id, inp.port));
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

// ---------- Boot ----------
function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  state.width = Math.max(280, rect.width);
  state.height = Math.max(200, rect.height);
  state.dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(state.width * state.dpr);
  canvas.height = Math.floor(state.height * state.dpr);
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
}

function buildPalette() {
  const pal = $('cw-palette');
  pal.textContent = '';
  for (const def of GATE_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cw-gate-btn';
    btn.dataset.type = def.type;
    btn.textContent = `+ ${def.label}`;
    btn.title = `${def.label} [${def.key}]${def.desc ? ' — ' + def.desc : ''}`;
    btn.addEventListener('click', () => spawnGate(def.type));
    pal.appendChild(btn);
  }
}

function init() {
  canvas = $('cw-canvas');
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

  $('cw-btn-play').addEventListener('click', () => {
    state.running = !state.running;
    updateHUD();
  });
  $('cw-btn-step').addEventListener('click', () => {
    state.running = false;
    state.tick = (state.tick + 1) % state.activeLevel.ticks;
    playTone(520, 0.04, 'sine', 0.05);
    updateWaveBar();
    updateHUD();
  });
  $('cw-btn-speed').addEventListener('click', () => {
    const speeds = [1, 2, 4];
    state.hz = speeds[(speeds.indexOf(state.hz) + 1) % speeds.length];
    updateHUD();
  });
  $('cw-btn-reset-clk').addEventListener('click', () => {
    state.tick = 0;
    state.clockAccum = 0;
    updateWaveBar();
    updateHUD();
  });

  $('cw-btn-levels').addEventListener('click', openLevelsModal);
  $('cw-btn-close-levels').addEventListener('click', () => { $('cw-levels-modal').hidden = true; });
  $('cw-btn-sandbox').addEventListener('click', () => loadLevel(0, true));
  $('cw-btn-undo').addEventListener('click', doUndo);
  $('cw-btn-clear').addEventListener('click', () => {
    if (state.gates.length === 0 && state.wires.length === 0) return;
    pushUndo();
    state.gates = [];
    state.wires = [];
    state.pendingWire = null;
    state.selectedGateId = null;
    evaluateAllTests(false);
  });
  $('cw-btn-mute').addEventListener('click', () => {
    state.muted = !state.muted;
    $('cw-btn-mute').textContent = state.muted ? '🔇' : '🔊';
  });
  $('cw-btn-help').addEventListener('click', () => { $('cw-help-modal').hidden = false; });
  $('cw-btn-close-help').addEventListener('click', () => { $('cw-help-modal').hidden = true; });
  $('cw-btn-next').addEventListener('click', () => {
    if (!state.sandbox && state.activeLevel.id + 1 < LEVELS.length) {
      loadLevel(state.activeLevel.id + 1, false);
    } else {
      loadLevel(0, true);
    }
  });
  $('cw-btn-replay').addEventListener('click', () => { $('cw-win-modal').hidden = true; });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); return; }
    if (e.key === ' ') { e.preventDefault(); $('cw-btn-play').click(); return; }
    if (e.key.toLowerCase() === 's') { $('cw-btn-step').click(); return; }
    if (e.key.toLowerCase() === 'r') { $('cw-btn-clear').click(); return; }
    if (e.key === 'Escape') {
      state.pendingWire = null;
      $('cw-levels-modal').hidden = true;
      $('cw-help-modal').hidden = true;
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedGateId !== null) {
      e.preventDefault();
      deleteGate(state.selectedGateId);
      return;
    }
    const def = GATE_DEFS.find((g) => g.key === e.key);
    if (def) spawnGate(def.type);
  });

  loadLevel(0, false);
  requestAnimationFrame(render);
}

init();
