// BURNOUT: Unified Game Hub Economy — Shared Bytes Bank, Robot Calm, and Cross-Game Learning Mastery.
// Strict CSP compliant (zero innerHTML, zero outerHTML, zero inline style mutations).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { saveKey } from './storage.js?v=20261217.120';
import { createRegisterMastery } from './reg_mastery.js?v=20261217.120';

export const HUB_KEY = 'burnout_hub_v1';
export const STRESS_KEY = 'burnout_stress_relief_v1';
const MEMTREE_KEY = 'burnout_memtree_v3';

export const LEARNING_DOMAINS = Object.freeze([
  {
    id: 'binary_bits',
    name: 'Binary & Bit-Bashing',
    icon: '01',
    desc: 'Place values (1..128), 4/8-bit mental decoding, hex fluency, and two\'s complement wrap.',
    masterXp: 320,
    games: ['bits_blitz', 'in_bits', 'mg_odo', 'mg_mc', 'refresh'],
  },
  {
    id: 'bitwise_ops',
    name: 'Bitwise Logic & Shifts',
    icon: '&|^',
    desc: 'Masking, toggling, clearing, and shifting with andi, ori, xori, slli, and srli.',
    masterXp: 340,
    games: ['bits_blitz', 'bit_puzzle', 'mg_shift', 'refresh', 'campaign'],
  },
  {
    id: 'registers_alu',
    name: 'Registers & ALU',
    icon: 'x0',
    desc: 'Loading immediates, register moves, arithmetic (addi, add, sub), and ABI register roles.',
    masterXp: 340,
    games: ['campaign', 'bubble_crush', 'in_bubbles', 'bit_puzzle', 'bits_blitz'],
  },
  {
    id: 'control_flow',
    name: 'Loops & Branching',
    icon: 'j/b',
    desc: 'Unconditional jumps (j), conditional branches (beq, bne, blt, bge), and jal subroutines.',
    masterXp: 340,
    games: ['refresh', 'campaign', 'chains', 'bridge'],
  },
  {
    id: 'memory_ptrs',
    name: 'Memory & Pointers',
    icon: 'lw',
    desc: 'Base+offset loads/stores (lw, sw, lb, sb), linked-list traversal, and spatial addressing.',
    masterXp: 340,
    games: ['chains', 'refresh', 'mg_shelf', 'in_grid', 'campaign'],
  },
  {
    id: 'simd_vector',
    name: 'SIMD & Parallel Lanes',
    icon: '4×',
    desc: 'Packed lane vector arithmetic (vadd.u2) and wide memory sweeps (st1.4s).',
    masterXp: 240,
    games: ['bit_puzzle', 'refresh', 'campaign'],
  },
  {
    id: 'pipeline_hw',
    name: 'Pipeline, Hazards & FPU',
    icon: 'FDE',
    desc: 'Fetch-Decode-Execute cycles, forwarding stalls, cache locality, and integer FPU emulation.',
    masterXp: 300,
    games: ['bridge', 'mg_fde', 'campaign'],
  },
  {
    id: 'hardware_io',
    name: 'Hardware Buses & Calm Ops',
    icon: 'IO',
    desc: 'MMIO drone control, I2C/SPI/UART sensor polling, and thermal stress balance.',
    masterXp: 280,
    games: ['refresh', 'bits_blitz', 'bubble_crush', 'in_grid'],
  },
]);

export const GAME_CATALOG = Object.freeze([
  // GROUP 1: Core Campaigns & Hardware Puzzles (Shared Bytes + Mastery)
  {
    id: 'refresh',
    group: 'campaign',
    title: 'Refresh · Drone & Memory Tree',
    short: 'Refresh',
    href: 'refresh.html?v=20261217.118',
    rewardKind: 'bytes',
    rewardLabel: 'Bytes Bank · Upgrades · Calm Target',
    desc: 'Shared Bytes vault and hardware progression tree: repair DRAM from 1-bit cells to CPU while programming the live repair drone.',
    domains: ['binary_bits', 'bitwise_ops', 'control_flow', 'memory_ptrs', 'simd_vector', 'hardware_io'],
  },
  {
    id: 'campaign',
    group: 'campaign',
    title: 'EMP Repair Campaign (Ch 0–9)',
    short: 'Campaign',
    href: 'index.html?v=20261217.118#map',
    rewardKind: 'bytes',
    rewardLabel: '+Bytes · +Mastery',
    desc: 'Rebuild every burnt-out CPU subsystem from Boot Camp and registers to ALU, RAM, pipeline, and boot.',
    domains: ['registers_alu', 'bitwise_ops', 'control_flow', 'memory_ptrs', 'pipeline_hw'],
  },
  {
    id: 'bit_puzzle',
    group: 'campaign',
    title: 'RISC-V Bit Puzzle',
    short: 'Bit Puzzle',
    href: 'bit-puzzle.html?v=20261217.118',
    rewardKind: 'bytes',
    rewardLabel: '+Bytes · +Mastery',
    desc: '8 progressive stages pairing RV32I bitwise ops and SIMD lane math (vadd.u2) with sliding bit boards.',
    domains: ['bitwise_ops', 'registers_alu', 'simd_vector'],
  },
  {
    id: 'chains',
    group: 'campaign',
    title: 'Chains · Linked Lists in ASM',
    short: 'Chains',
    href: 'chains.html?v=20261217.118',
    rewardKind: 'bytes',
    rewardLabel: '+Bytes · +Mastery',
    desc: 'Walk heap pointers, sum nodes, and patch live DDA pointer faults with sw in RV32I or ARM64.',
    domains: ['memory_ptrs', 'control_flow'],
  },
  {
    id: 'bridge',
    group: 'campaign',
    title: 'Bridge · Act II Co-Processor',
    short: 'Bridge',
    href: 'bridge.html?v=20261217.118',
    rewardKind: 'bytes',
    rewardLabel: '+Bytes · +Mastery',
    desc: 'Lower legacy CISC ops to RV32I, route around dead multipliers/forwarding paths, and emulate an x87 FPU.',
    domains: ['pipeline_hw', 'control_flow', 'memory_ptrs'],
  },
  {
    id: 'skills',
    group: 'campaign',
    title: 'Unified Skill Tree',
    short: 'Skill Tree',
    href: 'skills.html?v=20261217.118',
    rewardKind: 'meta',
    rewardLabel: 'Mastery Map · 40 RV32I Ops',
    desc: 'Visual graph of every RV32I instruction, hardware upgrade, breakage, and mini-game unlock across BURNOUT.',
    domains: ['registers_alu', 'bitwise_ops', 'control_flow', 'memory_ptrs'],
  },

  // GROUP 2: Arcade, Bit-Bashing & Calm Games (Robot Calm + Mastery; Advanced Modes also earn Bytes)
  {
    id: 'quick_fox',
    group: 'arcade',
    title: 'Quick Fox · 3-Stage CW Entry Exam',
    short: 'Quick Fox',
    href: 'bits_crush.html?v=20261226.300#pangram',
    rewardKind: 'hybrid',
    rewardLabel: '3 Stages (48 Levels) · Entry CW License · BKT A–Z',
    desc: 'Extended 3-stage Morse progression: Stage 1 Foundation & Pangrams → Stage 2 Field Q-Codes & Callsigns → Stage 3 Entry-Level Amateur Radio CW License Test.',
    domains: ['binary_bits', 'hardware_io'],
  },
  {
    id: 'bits_crush',
    group: 'arcade',
    title: 'Bits Crush · Jackpot Arcade',
    short: 'Bits Crush',
    href: 'bits_crush.html?v=20261227.304#binary',
    rewardKind: 'hybrid',
    rewardLabel: '🎰 Slots · Loot Crates · Boss +Bytes · Robot Calm',
    desc: 'High-octane Candy-Crush × Bits Blitz arcade: rainbow bit keys, multi-combos, Sugar Fever, 3-reel jackpot slots, crackable loot crates, and pre-level-up Gatekeeper bosses.',
    domains: ['binary_bits', 'bitwise_ops', 'registers_alu'],
  },
  {
    id: 'bits_blitz',
    group: 'arcade',
    title: 'Bits Blitz · Speed Binary & RV32I',
    short: 'Bits Blitz',
    href: 'bits.html?v=20261217.118',
    rewardKind: 'hybrid',
    rewardLabel: 'Keys: Robot Calm + Mastery · RV32I/Col: +Bytes',
    desc: 'Flip binary keys for fast bit-bashing calm & place-value mastery, or switch to RV32I / Col bitwise ops to also earn Shared Bytes.',
    domains: ['binary_bits', 'bitwise_ops', 'registers_alu', 'hardware_io'],
  },
  {
    id: 'bubble_crush',
    group: 'arcade',
    title: 'Bubble Crush · Register Kingdom',
    short: 'Bubble Crush',
    href: 'bubbles.html?v=20261217.118',
    rewardKind: 'calm',
    rewardLabel: 'Robot Calm · +Mastery',
    desc: '104 match-3 stages that cool drone thermal stress while unlocking RV32I registers and command boosters.',
    domains: ['registers_alu', 'bitwise_ops', 'hardware_io'],
  },
  {
    id: 'in_bits',
    group: 'arcade',
    title: 'In-Game Bits Bench',
    short: 'Bits Bench',
    href: 'index.html?v=20261217.118#bits',
    rewardKind: 'calm',
    rewardLabel: 'Robot Calm · +Mastery',
    desc: 'Classic embedded falling-bits drill inside the main workbench for calm cooldowns and binary fluency.',
    domains: ['binary_bits', 'bitwise_ops'],
  },
  {
    id: 'in_bubbles',
    group: 'arcade',
    title: 'In-Game Bubbles',
    short: 'In-Game Bubbles',
    href: 'index.html?v=20261217.118#bubbles',
    rewardKind: 'calm',
    rewardLabel: 'Robot Calm · +Mastery',
    desc: 'Quick embedded bubble-pop chill break that relaxes the Refresh drone and drills register matching.',
    domains: ['registers_alu', 'hardware_io'],
  },
  {
    id: 'in_grid',
    group: 'arcade',
    title: 'Memory Grid 8×8',
    short: 'Grid 8×8',
    href: 'index.html?v=20261217.118#grid',
    rewardKind: 'calm',
    rewardLabel: 'Robot Calm · +Mastery',
    desc: 'Spatial 8×8 address-grid puzzle inside the workbench that adds Robot Calm and builds addressing intuition.',
    domains: ['memory_ptrs', 'hardware_io'],
  },

  {
    id: 'sky_strike',
    group: 'arcade',
    title: 'Sky Strike · Morse Shmup (Co-Op)',
    short: 'Sky Strike',
    href: 'bits_crush.html?v=20261224.262#sky',
    rewardKind: 'hybrid',
    rewardLabel: 'Co-Op · Kenney Pixel Shmup · Gyro Tilt · +Bytes',
    desc: 'Vertical Morse arcade shoot-\u2019em-up with Kenney Pixel Shmup sprites, scrolling islands, BKT adaptive waves, SOS/EMP/FOX brevity codes, and mobile gyro tilt.',
    domains: ['binary_bits', 'hardware_io'],
  },
  {
    id: 'echo_cw',
    group: 'arcade',
    title: 'Echo CW · Sound-First Rhythm',
    short: 'Echo CW',
    href: 'bits_crush.html?v=20261224.262#echo',
    rewardKind: 'calm',
    rewardLabel: 'Audio-First · Metronome · Robot Calm',
    desc: 'Hear Morse words by ear and copy them back out with rhythm scoring, gap-torn letters, bloom glow on clean keying, and toggleable metronome.',
    domains: ['binary_bits', 'hardware_io'],
  },
  {
    id: 'morse_rx',
    group: 'arcade',
    title: 'Morse RX & ICR 30 WPM',
    short: 'Morse RX',
    href: 'bits_crush.html?v=20261224.262#rx',
    rewardKind: 'calm',
    rewardLabel: 'Koch + BKT · Mil-Spec Buffer · Calm',
    desc: 'Queued CW RX broadcasts with ITU-R 3-unit spacing plus the Instant Character Recognition (30 WPM) trainer powered by Koch order and BKT learning zone.',
    domains: ['binary_bits', 'hardware_io'],
  },
  {
    id: 'morse_tx',
    group: 'arcade',
    title: 'Morse TX · Live CW Keying',
    short: 'Morse TX',
    href: 'bits_crush.html?v=20261227.304#morse',
    rewardKind: 'calm',
    rewardLabel: 'Straight Key · Iambic Paddle · Robot Calm',
    desc: 'Transmit live Morse code against falling packets using a straight key or iambic paddles with real-time timing and form scoring.',
    domains: ['binary_bits', 'hardware_io'],
  },
  {
    id: 'shift_asm',
    group: 'arcade',
    title: 'Shift ASM · Bitwise Shifts',
    short: 'Shift ASM',
    href: 'bits_crush.html?v=20261227.304#shift',
    rewardKind: 'hybrid',
    rewardLabel: 'slli / srli / srai · +Bytes · Robot Calm',
    desc: 'Arcade bitwise shift-register mode inside Bits Crush: match target values by chaining left/right logical and arithmetic shifts under pressure.',
    domains: ['bitwise_ops', 'registers_alu'],
  },
  {
    id: 'systems_c',
    group: 'campaign',
    title: 'Systems C11 · Kernel & Wire Track',
    short: 'Systems C11',
    href: 'systems_c.html?v=20261226.300',
    rewardKind: 'bytes',
    rewardLabel: '3 Kernel Nodes · Arena & Zero-Copy Wire',
    desc: 'Real-world Systems C11 track (OpenBSD reallocarray, LibreSSL CBS wire parsing, lock-free arenas) with interactive visualizers and completion certification.',
    domains: ['memory_ptrs', 'pipeline_hw'],
  },
  {
    id: 'asm_bench',
    group: 'campaign',
    title: 'ASM Bench · Sandbox & Benchmarks',
    short: 'ASM Bench',
    href: 'asm_bench.html',
    rewardKind: 'meta',
    rewardLabel: 'Sandbox · RV32I Benchmark',
    desc: 'Standalone assembly scratchpad and cycle benchmark harness for testing tight RV32I routines outside campaign stages.',
    domains: ['registers_alu', 'pipeline_hw'],
  },
  {
    id: 'precalc',
    group: 'campaign',
    title: 'Pre-Calculus · Y9–11 Exact Math',
    short: 'Pre-Calc',
    href: 'precalc.html?v=20261227.304',
    rewardKind: 'bytes',
    rewardLabel: 'Y9–11 Exact Math · +Bytes · +Mastery',
    desc: 'Interactive exact-math modules covering algebra, functions, trig, and pre-calculus foundations without floating-point shortcuts.',
    domains: ['binary_bits', 'registers_alu'],
  },
  {
    id: 'roadmap',
    group: 'campaign',
    title: 'Curriculum & Hardware Roadmap',
    short: 'Roadmap',
    href: 'roadmap.html?v=20261227.304',
    rewardKind: 'meta',
    rewardLabel: 'Curriculum · Hardware Tracks',
    desc: 'Full programmatic curriculum map linking every BURNOUT game, RV32I milestone, Systems C11 node, and hardware target.',
    domains: ['pipeline_hw', 'hardware_io'],
  },
  {
    id: 'docs',
    group: 'campaign',
    title: 'Command Docs & Control Flow',
    short: 'Docs',
    href: 'docs.html?v=20261227.304',
    rewardKind: 'meta',
    rewardLabel: 'RV32I Reference · BPN1 & Ports',
    desc: 'Built-in command documentation, RV32I instruction reference, control-flow examples, and native port build guides.',
    domains: ['registers_alu', 'control_flow'],
  },

  // GROUP 4: Native & Console Ports (BPN1 Binary Wire Compatible)
  {
    id: 'port_r36s',
    group: 'ports',
    title: 'R36S Native Port (ArkOS · ARM64)',
    short: 'R36S',
    href: 'docs.html',
    rewardKind: 'meta',
    rewardLabel: 'C / SDL2 · UDP BPN1 Wi-Fi',
    desc: 'Native ARM64 handheld build in r36s/bits_crush designed to run over USB-C OTG Wi-Fi (RTL8188FTV) using the shared BPN1 binary UDP wire format.',
    domains: ['hardware_io', 'pipeline_hw'],
  },
  {
    id: 'port_snes',
    group: 'ports',
    title: 'SNES Homebrew Port',
    short: 'SNES',
    href: 'docs.html',
    rewardKind: 'meta',
    rewardLabel: '65816 · snes/bits_crush',
    desc: 'Super Nintendo homebrew port of Bits Crush using the Kenney Pixel Shmup sprite assets and 16-bit tile pipelines.',
    domains: ['binary_bits', 'pipeline_hw'],
  },

  // GROUP 3: In-Game Micro-Drills (1-click deep links into index.html#mini:<id>)
  {
    id: 'mg_odo',
    group: 'micro',
    title: '8-Bit Odometer',
    short: 'Odometer',
    href: 'index.html?v=20261217.118#mini:odo',
    rewardKind: 'calm',
    rewardLabel: 'Robot Calm · +Mastery',
    desc: 'Roll an 8-bit counter past 255 to feel unsigned wrap and two\'s complement sign flip firsthand.',
    domains: ['binary_bits'],
  },
  {
    id: 'mg_shift',
    group: 'micro',
    title: 'Bit Shifting Slide',
    short: 'Shifting',
    href: 'index.html?v=20261217.118#mini:shift',
    rewardKind: 'calm',
    rewardLabel: 'Robot Calm · +Mastery',
    desc: 'Slide bits left (×2) and right (÷2) in minimal moves to build shift-and-scale instinct.',
    domains: ['bitwise_ops', 'binary_bits'],
  },
  {
    id: 'mg_fde',
    group: 'micro',
    title: 'F·D·E CPU Cycle',
    short: 'F·D·E',
    href: 'index.html?v=20261217.118#mini:fde',
    rewardKind: 'bytes',
    rewardLabel: '+Bytes · +Mastery',
    desc: 'Manually clock Fetch, Decode, and Execute phases across live RV32I instructions.',
    domains: ['pipeline_hw', 'control_flow'],
  },
  {
    id: 'mg_shelf',
    group: 'micro',
    title: 'lw / sw Memory Shelf',
    short: 'lw/sw Shelf',
    href: 'index.html?v=20261217.118#mini:shelf',
    rewardKind: 'bytes',
    rewardLabel: '+Bytes · +Mastery',
    desc: 'Compare 1-cycle register workbench ops against 5-cycle RAM shelf loads and stores.',
    domains: ['memory_ptrs', 'registers_alu'],
  },
  {
    id: 'mg_mc',
    group: 'micro',
    title: '32-Bit Machine Code Builder',
    short: 'Bit Builder',
    href: 'index.html?v=20261217.118#mini:mc',
    rewardKind: 'bytes',
    rewardLabel: '+Bytes · +Mastery',
    desc: 'Assemble exact 32-bit RV32I instruction words field by field (opcode, rd, funct3, rs1, imm).',
    domains: ['binary_bits', 'pipeline_hw'],
  },
]);

const DOMAIN_MAP = new Map(LEARNING_DOMAINS.map((d) => [d.id, d]));
const GAME_MAP = new Map(GAME_CATALOG.map((g) => [g.id, g]));

const RANKS = [
  { min: 0, label: 'Novice', tier: 0 },
  { min: 25, label: 'Apprentice', tier: 1 },
  { min: 80, label: 'Practitioner', tier: 2 },
  { min: 180, label: 'Proficient', tier: 3 },
  { min: 320, label: 'Master', tier: 4 },
  { min: 560, label: 'Architect', tier: 5 },
];

function emptyHubState() {
  return {
    v: 1,
    bytes: {
      knownBank: 0,
      pending: 0,
      lifetimeEarned: 0,
      claimed: {},
      pendingSources: {},
    },
    calm: {
      pending: 0,
      total: 0,
      lastDroneStress: null,
      lastUpdated: 0,
    },
    domains: {},
    games: {},
    bitBash: {
      flips: 0,
      pops: 0,
      rvOps: 0,
      colOps: 0,
      hexPops: 0,
      cleanPops: 0,
      bosses: 0,
      bitMaskSeen: 0,
    },
    recentLog: [],
  };
}

function readMemTreeStoredBytes() {
  try {
    const raw = localStorage.getItem(MEMTREE_KEY);
    if (!raw) return 0;
    const obj = JSON.parse(raw);
    if (obj && typeof obj.recovered_bytes === 'number' && obj.recovered_bytes > 0) {
      return Math.floor(obj.recovered_bytes);
    }
    if (obj && typeof obj.bytes === 'number' && obj.bytes > 0) {
      return Math.floor(obj.bytes);
    }
  } catch {}
  return 0;
}

function loadHubState() {
  const def = emptyHubState();
  try {
    const raw = localStorage.getItem(HUB_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        if (p.bytes && typeof p.bytes === 'object') {
          def.bytes.knownBank = Math.max(0, Number(p.bytes.knownBank) || 0);
          def.bytes.pending = Math.max(0, Number(p.bytes.pending) || 0);
          def.bytes.lifetimeEarned = Math.max(0, Number(p.bytes.lifetimeEarned) || 0);
          if (p.bytes.claimed && typeof p.bytes.claimed === 'object') def.bytes.claimed = p.bytes.claimed;
          if (p.bytes.pendingSources && typeof p.bytes.pendingSources === 'object') def.bytes.pendingSources = p.bytes.pendingSources;
        }
        if (p.calm && typeof p.calm === 'object') {
          def.calm.pending = Math.max(0, Math.min(100, Number(p.calm.pending) || 0));
          def.calm.total = Math.max(0, Number(p.calm.total) || 0);
          def.calm.lastDroneStress = typeof p.calm.lastDroneStress === 'number' ? p.calm.lastDroneStress : null;
          def.calm.lastUpdated = Number(p.calm.lastUpdated) || 0;
        }
        if (p.domains && typeof p.domains === 'object') def.domains = p.domains;
        if (p.games && typeof p.games === 'object') def.games = p.games;
        if (p.bitBash && typeof p.bitBash === 'object') {
          def.bitBash = { ...def.bitBash, ...p.bitBash };
        }
        if (Array.isArray(p.recentLog)) def.recentLog = p.recentLog.slice(0, 24);
      }
    }
  } catch {}

  // Reconcile pending calm with legacy burnout_stress_relief_v1 key
  try {
    const legacyCalm = Number(localStorage.getItem(STRESS_KEY) || '0');
    if (Number.isFinite(legacyCalm) && legacyCalm > def.calm.pending) {
      def.calm.pending = Math.min(100, Math.round(legacyCalm));
    }
  } catch {}

  // Seed knownBank from MemTree snapshot if never synced yet
  if (def.bytes.knownBank === 0) {
    const mt = readMemTreeStoredBytes();
    if (mt > 0) def.bytes.knownBank = mt;
  }
  return def;
}

function persistHubState(st) {
  try {
    saveKey(HUB_KEY, st);
  } catch {
    try { localStorage.setItem(HUB_KEY, JSON.stringify(st)); } catch {}
  }
  try {
    window.dispatchEvent(new CustomEvent('burnout:hub-update'));
  } catch {}
}

function ensureDomain(st, domainId) {
  if (!st.domains[domainId] || typeof st.domains[domainId] !== 'object') {
    st.domains[domainId] = { xp: 0, actions: 0, subskills: {}, sources: {} };
  }
  const d = st.domains[domainId];
  if (!d.subskills || typeof d.subskills !== 'object') d.subskills = {};
  if (!d.sources || typeof d.sources !== 'object') d.sources = {};
  return d;
}

function ensureGame(st, gameId) {
  if (!st.games[gameId] || typeof st.games[gameId] !== 'object') {
    st.games[gameId] = { sessions: 0, clears: 0, bytesEarned: 0, calmAdded: 0, xpEarned: 0, lastPlayed: 0 };
  }
  return st.games[gameId];
}

function pushLog(st, entry) {
  st.recentLog.unshift({ ...entry, ts: Date.now() });
  if (st.recentLog.length > 20) st.recentLog.length = 20;
}

export function getHubState() {
  return loadHubState();
}

export function getSharedBytes() {
  const st = loadHubState();
  return Math.max(0, Math.floor(st.bytes.knownBank + st.bytes.pending));
}

export function getPendingBytes() {
  const st = loadHubState();
  return Math.max(0, Math.floor(st.bytes.pending));
}

export function getCalmStatus() {
  const st = loadHubState();
  let legacy = 0;
  try { legacy = Math.max(0, Math.min(100, Math.round(Number(localStorage.getItem(STRESS_KEY) || '0')))); } catch {}
  const pending = Math.max(st.calm.pending, legacy);
  return {
    pending,
    total: Math.floor(st.calm.total),
    lastDroneStress: st.calm.lastDroneStress,
  };
}

/**
 * Award shared Bytes currency from substantive RV32I / hardware games.
 * Bytes accumulate in pending and are deposited into Refresh's authoritative bank automatically.
 */
const MORSE_ISOLATED_GAMES = new Set(['bits_crush', 'sky_strike', 'morse_tx', 'morse_rx', 'echo_cw']);

export function reportCloudGameResult({
  gameId,
  boardKey = 'default',
  score = 0,
  level = 0,
  bestCombo = 0,
  durationMs = 0,
  completed = false,
  meta = null,
} = {}) {
  if (!gameId || typeof fetch !== 'function') return;
  const s = Math.max(0, Math.floor(Number(score) || 0));
  const payloadSession = {
    game_id: String(gameId),
    mode: String(boardKey || 'default'),
    score: s,
    level: Math.max(0, Math.floor(Number(level) || 0)),
    best_combo: Math.max(0, Math.floor(Number(bestCombo) || 0)),
    duration_ms: Math.max(0, Math.floor(Number(durationMs) || 0)),
    completed: !!completed,
    meta: meta || undefined,
  };
  fetch('/api/sessions', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payloadSession),
  }).catch(() => {});
  if (s > 0) {
    fetch('/api/scores', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_id: String(gameId),
        board_key: String(boardKey || 'default'),
        score: s,
        meta: meta || undefined,
      }),
    }).catch(() => {});
  }
}

let hubServerBytesQueue = 0;
let hubServerBytesSource = 'hub_game';
let hubServerBytesTimer = null;
let hubServerBytesInFlight = false;

async function flushHubServerBytesEarn(useKeepalive = false) {
  if (hubServerBytesQueue <= 0 || hubServerBytesInFlight || typeof fetch !== 'function') return;
  const amount = Math.min(5000, hubServerBytesQueue);
  const source = hubServerBytesSource || 'hub_game';
  hubServerBytesQueue -= amount;
  hubServerBytesInFlight = true;
  try {
    const resp = await fetch('/api/economy/bytes/earn', {
      method: 'POST',
      credentials: 'include',
      keepalive: !!useKeepalive,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, source }),
    });
    if (resp.ok) {
      const d = await resp.json().catch(() => null);
      if (d && d.economy && typeof d.economy.coins === 'number') {
        const st = loadHubState();
        st.bytes.pending = Math.max(0, Math.floor(st.bytes.pending - amount));
        if (st.bytes.pending === 0) st.bytes.pendingSources = {};
        st.bytes.knownBank = Math.max(0, Math.floor(d.economy.coins));
        persistHubState(st);
        try {
          window.dispatchEvent(new CustomEvent('burnout:bytes-update', {
            detail: { bytes: d.economy.coins + hubServerBytesQueue, award: amount, source },
          }));
        } catch {}
      }
    } else if (resp.status !== 401) {
      hubServerBytesQueue += amount;
    }
  } catch {
    hubServerBytesQueue += amount;
  } finally {
    hubServerBytesInFlight = false;
    if (hubServerBytesQueue > 0 && !useKeepalive) {
      if (hubServerBytesTimer) clearTimeout(hubServerBytesTimer);
      hubServerBytesTimer = setTimeout(() => {
        hubServerBytesTimer = null;
        flushHubServerBytesEarn(false);
      }, 1500);
    }
  }
}

function queueHubServerBytesEarn(amount, source) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (n <= 0 || typeof fetch !== 'function') return;
  hubServerBytesQueue += n;
  if (source) hubServerBytesSource = String(source).slice(0, 48);
  if (hubServerBytesTimer) clearTimeout(hubServerBytesTimer);
  hubServerBytesTimer = setTimeout(() => {
    hubServerBytesTimer = null;
    flushHubServerBytesEarn(false);
  }, 350);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushHubServerBytesEarn(true));
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushHubServerBytesEarn(true);
    });
  }
}

export function earnSharedBytes(amount, gameId, opts = {}) {
  const pts = Math.max(0, Math.floor(Number(amount) || 0));
  const st = loadHubState();
  const srcRaw = String(gameId || '').trim();
  if (pts <= 0 || !srcRaw || MORSE_ISOLATED_GAMES.has(srcRaw)) {
    return { awarded: 0, alreadyClaimed: false, total: Math.floor(st.bytes.knownBank + st.bytes.pending) };
  }
  const key = opts.idempotencyKey ? String(opts.idempotencyKey) : '';
  if (key && st.bytes.claimed[key]) {
    return { awarded: 0, alreadyClaimed: true, total: Math.floor(st.bytes.knownBank + st.bytes.pending) };
  }
  if (key) st.bytes.claimed[key] = 1;
  st.bytes.pending = Math.floor(st.bytes.pending + pts);
  st.bytes.lifetimeEarned = Math.floor(st.bytes.lifetimeEarned + pts);
  const src = String(gameId || 'unknown');
  st.bytes.pendingSources[src] = (st.bytes.pendingSources[src] || 0) + pts;
  const g = ensureGame(st, src);
  g.bytesEarned += pts;
  g.lastPlayed = Date.now();
  if (opts.clear) g.clears += 1;
  pushLog(st, { kind: 'bytes', gameId: src, amount: pts, label: opts.label || `+${pts} B` });
  persistHubState(st);
  queueHubServerBytesEarn(pts, src);
  return { awarded: pts, alreadyClaimed: false, total: Math.floor(st.bytes.knownBank + st.bytes.pending) };
}

/**
 * Called by refresh.js on load/focus to deposit externally earned Bytes into the live Memory Tree bank.
 */
export function consumePendingBytes() {
  const st = loadHubState();
  const amount = Math.max(0, Math.floor(st.bytes.pending));
  if (amount <= 0) return { amount: 0, sources: {} };
  const sources = { ...st.bytes.pendingSources };
  st.bytes.pending = 0;
  st.bytes.pendingSources = {};
  persistHubState(st);
  return { amount, sources };
}

/**
 * Called by refresh.js whenever the authoritative Memory Tree Bytes balance changes.
 */
export function syncAuthoritativeBytes(bankBytes) {
  const val = Math.max(0, Math.floor(Number(bankBytes) || 0));
  const st = loadHubState();
  if (st.bytes.knownBank === val) return;
  st.bytes.knownBank = val;
  persistHubState(st);
}

/**
 * Add Robot Calm from basic / arcade / chill games (cools Refresh Drone Thermal Stress).
 * Keeps burnout_stress_relief_v1 synchronized for instant Refresh compatibility.
 */
export function addRobotCalm(points, gameId, label = '') {
  if (MORSE_ISOLATED_GAMES.has(String(gameId || '').trim())) return getCalmStatus();
  const pts = Math.max(0, Math.round(Number(points) || 0));
  if (pts <= 0) return getCalmStatus();
  const st = loadHubState();
  const src = String(gameId || 'arcade');
  let curLegacy = 0;
  try { curLegacy = Math.max(0, Math.round(Number(localStorage.getItem(STRESS_KEY) || '0'))); } catch {}
  const nextPending = Math.min(100, Math.max(st.calm.pending, curLegacy) + pts);
  st.calm.pending = nextPending;
  st.calm.total = Math.floor(st.calm.total + pts);
  st.calm.lastUpdated = Date.now();
  try { localStorage.setItem(STRESS_KEY, String(nextPending)); } catch {}
  const g = ensureGame(st, src);
  g.calmAdded += pts;
  g.lastPlayed = Date.now();
  if (label) pushLog(st, { kind: 'calm', gameId: src, amount: pts, label });
  persistHubState(st);
  return { pending: nextPending, total: st.calm.total, lastDroneStress: st.calm.lastDroneStress };
}

/**
 * Called by refresh.js to consume buffered Robot Calm and cool the drone.
 */
export function consumePendingCalm() {
  const st = loadHubState();
  let legacy = 0;
  try { legacy = Math.max(0, Math.round(Number(localStorage.getItem(STRESS_KEY) || '0'))); } catch {}
  const amount = Math.min(100, Math.max(st.calm.pending, legacy));
  if (amount > 0 || legacy > 0) {
    st.calm.pending = 0;
    try { localStorage.removeItem(STRESS_KEY); } catch {}
    persistHubState(st);
  }
  return amount;
}

export function syncDroneStress(stressPct) {
  const val = Math.max(0, Math.min(100, Math.round(Number(stressPct) || 0)));
  const st = loadHubState();
  if (st.calm.lastDroneStress === val) return;
  st.calm.lastDroneStress = val;
  persistHubState(st);
}

/**
 * Record learning mastery XP and subskills for ANY game (including basic bit-bashing & chill drills).
 */
export function recordMastery(domainId, xp, opts = {}) {
  if (!DOMAIN_MAP.has(domainId)) return null;
  const gain = Math.max(0, Math.round(Number(xp) || 0));
  const st = loadHubState();
  const d = ensureDomain(st, domainId);
  d.xp += gain;
  d.actions += 1;
  const src = String(opts.gameId || 'unknown');
  d.sources[src] = (d.sources[src] || 0) + gain;
  if (Array.isArray(opts.subskills)) {
    for (const sk of opts.subskills) {
      if (!sk) continue;
      d.subskills[sk] = (d.subskills[sk] || 0) + 1;
    }
  } else if (opts.subskill) {
    d.subskills[opts.subskill] = (d.subskills[opts.subskill] || 0) + 1;
  }
  const g = ensureGame(st, src);
  g.xpEarned += gain;
  g.lastPlayed = Date.now();
  if (opts.clear) g.clears += 1;
  if (opts.session) g.sessions += 1;
  if (opts.label) pushLog(st, { kind: 'mastery', gameId: src, domainId, amount: gain, label: opts.label });
  persistHubState(st);
  return d;
}

export function recordGameSession(gameId) {
  if (MORSE_ISOLATED_GAMES.has(String(gameId || '').trim())) return;
  const st = loadHubState();
  const g = ensureGame(st, String(gameId || 'unknown'));
  g.sessions += 1;
  g.lastPlayed = Date.now();
  persistHubState(st);
}

let sharedRegMastery = null;
function getRegMastery() {
  if (!sharedRegMastery) {
    try {
      const store = typeof localStorage !== 'undefined' ? localStorage : null;
      sharedRegMastery = createRegisterMastery({ storage: store });
    } catch {
      sharedRegMastery = null;
    }
  }
  return sharedRegMastery;
}

/**
 * Dedicated Bit-Bashing & Bits Blitz learning mapper.
 * Maps even raw binary bit flips in bits.html (and in-game Bits) onto binary_bits,
 * bitwise_ops, registers_alu, and reg_mastery.js facets.
 */
export function recordBitBash(event) {
  if (!event || typeof event !== 'object') return;
  const gameId = event.gameId || 'bits_blitz';
  const inputMode = event.inputMode || 'keys'; // 'keys' | 'rv32i' | 'col'
  const st = loadHubState();
  const g = ensureGame(st, gameId);
  g.lastPlayed = Date.now();

  if (event.kind === 'flip') {
    const bit = (event.bit | 0) & 7;
    st.bitBash.flips += 1;
    st.bitBash.bitMaskSeen = (st.bitBash.bitMaskSeen | (1 << bit)) & 0xff;
    const d = ensureDomain(st, 'binary_bits');
    d.xp += 1;
    d.actions += 1;
    d.sources[gameId] = (d.sources[gameId] || 0) + 1;
    d.subskills[`bit_${bit}`] = (d.subskills[`bit_${bit}`] || 0) + 1;
    g.xpEarned += 1;
    persistHubState(st);
    return;
  }

  if (event.kind === 'op') {
    const opName = String(event.opName || 'xori').toLowerCase();
    const isCol = inputMode === 'col';
    if (isCol) st.bitBash.colOps += 1;
    else st.bitBash.rvOps += 1;
    const dBitwise = ensureDomain(st, 'bitwise_ops');
    dBitwise.xp += 4;
    dBitwise.actions += 1;
    dBitwise.sources[gameId] = (dBitwise.sources[gameId] || 0) + 4;
    dBitwise.subskills[opName] = (dBitwise.subskills[opName] || 0) + 1;
    const dReg = ensureDomain(st, 'registers_alu');
    dReg.xp += 2;
    dReg.actions += 1;
    dReg.sources[gameId] = (dReg.sources[gameId] || 0) + 2;
    dReg.subskills[isCol ? 'x7_mask' : 'a0_imm'] = (dReg.subskills[isCol ? 'x7_mask' : 'a0_imm'] || 0) + 1;
    g.xpEarned += 6;
    persistHubState(st);

    const rm = getRegMastery();
    if (rm && typeof rm.recordNamedOp === 'function') {
      try {
        const reg = isCol ? 7 : 10; // x7 (t2) or a0 (x10)
        rm.recordNamedOp(opName, reg, reg, isCol ? 6 : 0, event.imm || 0);
      } catch {}
    }
    return;
  }

  if (event.kind === 'pop') {
    const bitsUsed = Math.max(4, Math.min(8, Number(event.bitsUsed) || 4));
    const wasBoss = !!event.wasBoss;
    const isPerfect = !!event.isPerfect;
    const hexMode = !!event.hexMode;
    st.bitBash.pops += 1;
    if (hexMode) st.bitBash.hexPops += 1;
    if (isPerfect) st.bitBash.cleanPops += 1;
    if (wasBoss) st.bitBash.bosses += 1;

    const binXp = (wasBoss ? 12 : bitsUsed >= 8 ? 6 : 4) + (hexMode ? 2 : 0) + (isPerfect ? 2 : 0);
    const dBin = ensureDomain(st, 'binary_bits');
    dBin.xp += binXp;
    dBin.actions += 1;
    dBin.sources[gameId] = (dBin.sources[gameId] || 0) + binXp;
    dBin.subskills[bitsUsed >= 8 ? '8bit_decode' : '4bit_decode'] = (dBin.subskills[bitsUsed >= 8 ? '8bit_decode' : '4bit_decode'] || 0) + 1;
    if (hexMode) dBin.subskills.hex_read = (dBin.subskills.hex_read || 0) + 1;
    if (isPerfect) dBin.subskills.clean_match = (dBin.subskills.clean_match || 0) + 1;
    if (wasBoss) dBin.subskills.boss_byte = (dBin.subskills.boss_byte || 0) + 1;

    let totalXp = binXp;
    if (inputMode !== 'keys') {
      const bwXp = wasBoss ? 10 : 6;
      const dBw = ensureDomain(st, 'bitwise_ops');
      dBw.xp += bwXp;
      dBw.actions += 1;
      dBw.sources[gameId] = (dBw.sources[gameId] || 0) + bwXp;
      dBw.subskills[inputMode === 'col' ? 'col_mask_pop' : 'rv32i_pop'] = (dBw.subskills[inputMode === 'col' ? 'col_mask_pop' : 'rv32i_pop'] || 0) + 1;
      totalXp += bwXp;
    }

    g.xpEarned += totalXp;
    g.clears += 1;
    persistHubState(st);

    // Even basic bit-bashing pops train a0 bit-masking in reg_mastery.js
    const rm = getRegMastery();
    if (rm && typeof rm.recordNamedOp === 'function') {
      try {
        const targetReg = inputMode === 'col' ? 7 : 10;
        rm.recordNamedOp(inputMode === 'keys' ? 'xori' : 'ori', targetReg, targetReg, 0, (event.value | 0) & 0xff);
      } catch {}
    }
  }
}

export function rankForXp(xp) {
  let cur = RANKS[0];
  for (const r of RANKS) {
    if (xp >= r.min) cur = r;
  }
  return cur;
}

export function getMasterySummary() {
  const st = loadHubState();
  const domains = LEARNING_DOMAINS.map((meta) => {
    const rec = st.domains[meta.id] || { xp: 0, actions: 0, subskills: {}, sources: {} };
    const xp = Math.max(0, Math.floor(rec.xp || 0));
    const pct = Math.min(100, Math.round((xp * 100) / meta.masterXp));
    const rank = rankForXp(xp);
    const subskillList = Object.entries(rec.subskills || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, count]) => ({ id: k, count }));
    const sourceList = Object.entries(rec.sources || {})
      .sort((a, b) => b[1] - a[1])
      .map(([gid, gxp]) => ({ gameId: gid, title: GAME_MAP.get(gid)?.short || gid, xp: gxp }));
    return {
      ...meta,
      xp,
      actions: rec.actions || 0,
      pct,
      rank: rank.label,
      tier: rank.tier,
      subskills: subskillList,
      sources: sourceList,
    };
  });

  const overallPct = Math.round(domains.reduce((a, d) => a + d.pct, 0) / domains.length);
  const totalXp = domains.reduce((a, d) => a + d.xp, 0);
  const rm = getRegMastery();
  const rawReg = rm ? rm.getSummary() : null;
  const regSummary = rawReg
    ? {
        masteredCount: rawReg.masteredCount | 0,
        totalRegs: rawReg.totalRegisters || 10,
        totalOps: rawReg.totalUses | 0,
        pct: rawReg.overallPct | 0,
      }
    : { masteredCount: 0, totalRegs: 10, totalOps: 0, pct: 0 };

  return {
    overallPct,
    totalXp,
    domains,
    regSummary,
    bitBash: st.bitBash,
    games: st.games,
    recentLog: st.recentLog,
  };
}

/**
 * Mounts a compact, CSP-safe live status link (`🎮 Games · 💾 X B · 😌 +Y · 🎓 Z%`)
 * inside any game page header so every game connects directly to the unified Hub.
 */
export function mountSharedStatusPill(anchorEl, opts = {}) {
  if (!anchorEl) return null;
  const link = document.createElement('a');
  link.href = opts.href || 'games.html?v=20261217.118';
  link.className = opts.className || 'hub-pill';
  link.title = 'Open All Games Hub — Shared Bytes, Robot Calm & Learning Mastery';
  link.setAttribute('aria-label', 'Open All Games Hub');

  const render = () => {
    const bytes = getSharedBytes();
    const calm = getCalmStatus();
    const mast = getMasterySummary();
    const calmStr = calm.pending > 0 ? `😌+${calm.pending}` : `😌${calm.total}`;
    link.textContent = opts.compact
      ? `🎮 ${bytes}B · ${calmStr} · ${mast.overallPct}%`
      : `🎮 Hub · ${bytes} B · ${calmStr} · ${mast.overallPct}%`;
  };

  render();
  const onUpdate = () => render();
  window.addEventListener('burnout:hub-update', onUpdate);
  window.addEventListener('burnout:bytes-synced', onUpdate);
  window.addEventListener('burnout:bytes-update', onUpdate);
  window.addEventListener('storage', onUpdate);
  window.addEventListener('focus', onUpdate);

  if (opts.prepend && anchorEl.firstChild) {
    anchorEl.insertBefore(link, anchorEl.firstChild);
  } else {
    anchorEl.appendChild(link);
  }
  return { el: link, refresh: render };
}

export async function reportAsmPuzzleSolved(gameId, itemId, meta = null) {
  if (!gameId || !itemId || MORSE_ISOLATED_GAMES.has(gameId)) return null;
  try {
    const resp = await fetch('/api/progress', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{
          game_id: String(gameId),
          item_id: String(itemId),
          status: 'solved',
          meta: meta || undefined,
        }],
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    if (data && (data.economy || data.coins_award > 0)) {
      const coins = data.economy && typeof data.economy.coins === 'number' ? data.economy.coins : undefined;
      const evDetail = { bytes: coins, coins, award: Number(data.coins_award || 0), gameId, itemId };
      window.dispatchEvent(new CustomEvent('burnout:bytes-update', { detail: evDetail }));
      window.dispatchEvent(new CustomEvent('burnout:coins-update', { detail: evDetail }));
    }
    return data;
  } catch {
    return null;
  }
}
