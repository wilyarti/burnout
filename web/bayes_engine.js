// BURNOUT: Cross-Game Bayesian Difficulty Engine, A-Z Morse BKT, BPN1 Binary Weight Sync,
// Unique Game Completion Codes, & Level-by-Level Skill Tree Unlock Emitter.
// Strict CSP compliant (zero innerHTML, zero outerHTML, zero inline styles).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import {
  BPN_GAME, BPN_OP,
  bpnEncodeFrame, bpnDecodeFrame, bpnCrc32,
  bpnEncodeBayesWeights, bpnDecodeBayesWeights,
  bpnEncodeGameComplete,
} from './bpn_proto.js?v=20261231.515';
import { saveKey } from './storage.js?v=20261217.120';

export const BAYES_STORAGE_KEY = 'burnout_bayes_v1';
export const COMPLETIONS_STORAGE_KEY = 'burnout_completions_v1';
export const LEVEL_UNLOCKS_STORAGE_KEY = 'burnout_skill_unlocks_v1';

export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// Canonical Koch order (A-Z)
export const KOCH_ORDER = [
  'K', 'M', 'R', 'S', 'U', 'A', 'P', 'T', 'L', 'O',
  'W', 'I', 'N', 'J', 'E', 'F', 'Y', 'V', 'G', 'Q',
  'Z', 'H', 'B', 'C', 'D', 'X',
];

// Canonical game endpoints ("completed" definitions) & BPN1 game IDs for every game in web/
export const GAME_ENDPOINTS = Object.freeze({
  quick_fox: {
    id: 'quick_fox',
    bpnId: BPN_GAME.QUICK_FOX,
    prefix: 'QFOX',
    title: 'Quick Fox · 3-Stage CW Entry Exam',
    short: 'Quick Fox',
    stages: 3,
    targetLevel: 48,
    endpointDesc: 'Pass all 3 Stages (48 levels): Foundation → Field Traffic → Entry-Level CW License Exam.',
    capstoneSkill: 'cap_quick_fox',
    capstoneName: '🦊 CW Operator License (Entry-Level)',
    capstonePerk: 'Unlocks Master CW Seal + +15% score boost across Morse games',
    href: 'bits_crush.html#pangram',
  },
  bits_crush: {
    id: 'bits_crush',
    bpnId: BPN_GAME.BITS_CRUSH,
    prefix: 'BCRU',
    title: 'Bits Crush · Binary / Shift / Morse TX',
    short: 'Bits Crush',
    stages: 1,
    targetLevel: 8,
    endpointDesc: 'Defeat the Level 8 Gatekeeper Boss (8-Bit Full Byte Mastery).',
    capstoneSkill: 'cap_bits_crush',
    capstoneName: '🍬 8-Bit Jackpot Overlord',
    capstonePerk: 'Unlocks permanent +1 Starting Shield & +20% Fever Charge',
    href: 'bits_crush.html',
  },
  sky_strike: {
    id: 'sky_strike',
    bpnId: BPN_GAME.SKY_STRIKE,
    prefix: 'SKYS',
    title: 'Sky Strike · Morse Shmup',
    short: 'Sky Strike',
    stages: 1,
    targetLevel: 10,
    endpointDesc: 'Clear Wave 10 Dreadnought Boss (or Master all 26 A–Z Morse airframes).',
    capstoneSkill: 'cap_sky_strike',
    capstoneName: '✈️ Ace CW Wing Commander',
    capstonePerk: 'Unlocks Orbital Arc Brevity Seal & Wingman Overclock',
    href: 'bits_crush.html#sky',
  },
  echo_cw: {
    id: 'echo_cw',
    bpnId: BPN_GAME.ECHO_CW,
    prefix: 'ECHO',
    title: 'Echo CW · Sound-First Rhythm',
    short: 'Echo CW',
    stages: 1,
    targetLevel: 10,
    endpointDesc: 'Complete the 27-word audio rhythm gauntlet (Level 10 Golden Ear).',
    capstoneSkill: 'cap_echo_cw',
    capstoneName: '🎵 Golden Ear Rhythm Master',
    capstonePerk: 'Unlocks Zero-Tear ITU Timing Aura (+25% perfect rhythm bonus)',
    href: 'bits_crush.html#echo',
  },
  morse_rx: {
    id: 'morse_rx',
    bpnId: BPN_GAME.MORSE_RX,
    prefix: 'MRX1',
    title: 'Morse RX & ICR 30 WPM',
    short: 'Morse RX',
    stages: 1,
    targetLevel: 26,
    endpointDesc: 'Unlock & master all 26 Koch letters (or 80%+ Bayesian accuracy on 12+ letters).',
    capstoneSkill: 'cap_morse_rx',
    capstoneName: '🎧 30 WPM Instant Copy Ace',
    capstonePerk: 'Unlocks High-Speed RX Decoder Badge & Bayesian Sight',
    href: 'bits_crush.html#rx',
  },
  bits_blitz: {
    id: 'bits_blitz',
    bpnId: BPN_GAME.BITS_BLITZ,
    prefix: 'BBLZ',
    title: 'Bits Blitz · Speed Binary & RV32I',
    short: 'Bits Blitz',
    stages: 1,
    targetLevel: 8,
    endpointDesc: 'Reach Tier 8 (8-Bit Overclock) or clear 80+ bit packets in a single run.',
    capstoneSkill: 'cap_bits_blitz',
    capstoneName: '⚡ 8-Bit Hyperclock Sprinter',
    capstonePerk: 'Unlocks Faster EMP Recharge & +20% Robot Calm Cooldown',
    href: 'bits.html',
  },
  bubble_crush: {
    id: 'bubble_crush',
    bpnId: BPN_GAME.BUBBLE_CRUSH,
    prefix: 'BUBC',
    title: 'Bubble Crush · Register Kingdom',
    short: 'Bubble Crush',
    stages: 13,
    targetLevel: 12,
    endpointDesc: 'Clear Level 12 Master Gate (or 24+ stages across Register Kingdom).',
    capstoneSkill: 'cap_bubble_crush',
    capstoneName: '🫧 Register Kingdom Sovereign',
    capstonePerk: 'Unlocks Supernova JAL Booster Mastery & Llama Overdrive',
    href: 'bubbles.html',
  },
  bit_puzzle: {
    id: 'bit_puzzle',
    bpnId: BPN_GAME.BIT_PUZZLE,
    prefix: 'BPZL',
    title: 'RISC-V Bit Puzzle',
    short: 'Bit Puzzle',
    stages: 1,
    targetLevel: 8,
    endpointDesc: 'Complete all 8/8 Bitwise & SIMD Sliding Board stages.',
    capstoneSkill: 'cap_bit_puzzle',
    capstoneName: '🧩 SIMD Lane Tactician',
    capstonePerk: 'Unlocks vadd.u2 Parallel Mastery Crest',
    href: 'bit-puzzle.html',
  },
  chains: {
    id: 'chains',
    bpnId: BPN_GAME.CHAINS,
    prefix: 'CHNS',
    title: 'Chains · Linked Lists in ASM',
    short: 'Chains',
    stages: 1,
    targetLevel: 6,
    endpointDesc: 'Complete all 6/6 Heap Pointer & Linked-List ASM stages.',
    capstoneSkill: 'cap_chains',
    capstoneName: '🔗 Heap Pointer Surgeon',
    capstonePerk: 'Unlocks Zero-Fault Pointer Patching Seal',
    href: 'chains.html',
  },
  bridge: {
    id: 'bridge',
    bpnId: BPN_GAME.BRIDGE,
    prefix: 'BRDG',
    title: 'Bridge · Act II Co-Processor',
    short: 'Bridge',
    stages: 4,
    targetLevel: 14,
    endpointDesc: 'Patch all 14/14 Socket 0 Co-Processor microcode & Soft-FP puzzles.',
    capstoneSkill: 'cap_bridge',
    capstoneName: '🔌 Socket 0 Microcode Architect',
    capstonePerk: 'Unlocks Soft-FP Emulation & Forwarding Bypass Mastery',
    href: 'bridge.html',
  },
  refresh: {
    id: 'refresh',
    bpnId: BPN_GAME.REFRESH,
    prefix: 'RFRH',
    title: 'Refresh · Drone & Memory Tree',
    short: 'Refresh',
    stages: 10,
    targetLevel: 10,
    endpointDesc: 'Repair all 10/10 Hardware Memory Tree regions and boot the CPU Core.',
    capstoneSkill: 'cap_refresh',
    capstoneName: '🧠 Mainframe DRAM Restorer',
    capstonePerk: 'Unlocks CPU Boot Authority & Global Vault Multiplier',
    href: 'refresh.html',
  },
  campaign: {
    id: 'campaign',
    bpnId: BPN_GAME.CAMPAIGN,
    prefix: 'CAMP',
    title: 'EMP Repair Campaign (Ch 0–9)',
    short: 'Campaign',
    stages: 9,
    targetLevel: 9,
    endpointDesc: 'Repair all 9 CPU Hardware Chapters (REG → PC → DEC → ALU → RAM → SIMD → CACHE → IRQ → BOOT).',
    capstoneSkill: 'cap_campaign',
    capstoneName: '🗺️ Full RV32I Silicon Master',
    capstonePerk: 'Unlocks Complete CPU Architecture Seal',
    href: 'index.html#map',
  },
  systems_c: {
    id: 'systems_c',
    bpnId: BPN_GAME.SYSTEMS_C,
    prefix: 'SYSC',
    title: 'Systems C11 · Production Kernel Track',
    short: 'Systems C11',
    stages: 1,
    targetLevel: 3,
    endpointDesc: 'Pass all 3/3 Systems C11 Kernel & Zero-Copy Wire nodes.',
    capstoneSkill: 'cap_systems_c',
    capstoneName: '⚙️ Zero-UB Systems Engineer',
    capstonePerk: 'Unlocks Arena & Intrusive Wire-Parser Mastery Badge',
    href: 'systems_c.html',
  },
  asm_bench: {
    id: 'asm_bench',
    bpnId: BPN_GAME.ASM_BENCH,
    prefix: 'ASMB',
    title: 'ASM Bench · RV32I Verification Suite',
    short: 'ASM Bench',
    stages: 1,
    targetLevel: 5,
    endpointDesc: 'Pass all 5/5 RV32I Verification Presets (PWR_EN through Subroutine).',
    capstoneSkill: 'cap_asm_bench',
    capstoneName: '🛠️ Bare-Metal Bench Verifier',
    capstonePerk: 'Unlocks Cycle-Exact Subroutine Benchmark Crest',
    href: 'asm_bench.html',
  },
  times: {
    id: 'times',
    bpnId: BPN_GAME.TIMES,
    prefix: 'TIMB',
    title: 'Times Blitz · 20×20 Bayesian Tables',
    short: 'Times Blitz',
    stages: 7,
    targetLevel: 7,
    endpointDesc: 'Clear all 7/7 Stages (1–2× through 13–20× Overclock mastery).',
    capstoneSkill: 'cap_times',
    capstoneName: '✖ 20×20 Multiplication Grandmaster',
    capstonePerk: 'Unlocks Bayesian Mental Math Crown & 20×20 Mastery Badge',
    href: 'times.html',
  },
  abacus: {
    id: 'abacus',
    bpnId: BPN_GAME.ABACUS,
    prefix: 'JUSN',
    title: 'Jusan Blitz · 1:4 Korean Abacus',
    short: 'Jusan Abacus',
    stages: 6,
    targetLevel: 6,
    endpointDesc: 'Pass all 6/6 Stages (S1 Direct through S6 3-Digit Anzan, 3+ clears each).',
    capstoneSkill: 'cap_abacus',
    capstoneName: '🧮 Korean Jusan Grandmaster',
    capstonePerk: 'Unlocks Golden Soroban Seal & Flash Anzan Mastery Badge',
    href: 'abacus.html',
  },
  hex_slime: {
    id: 'hex_slime',
    bpnId: BPN_GAME.HEX_SLIME,
    prefix: 'SLIM',
    title: 'Slime Hex · Physarum Logic Territory',
    short: 'Slime Hex',
    stages: 10,
    targetLevel: 10,
    endpointDesc: 'Clear all 10/10 Wesnoth-Hex Slime Logic Territory levels.',
    capstoneSkill: 'cap_hex_slime',
    capstoneName: '🍄 Physarum Go-Logic Sovereign',
    capstonePerk: 'Unlocks Bioluminescent Hex Crown & Shortest-Path Badge',
    href: 'hex_slime.html',
  },
  bit_weave: {
    id: 'bit_weave',
    bpnId: BPN_GAME.BIT_WEAVE,
    prefix: 'WEAV',
    title: 'Bit Weave · Organic Gate Loom',
    short: 'Bit Weave',
    stages: 10,
    targetLevel: 10,
    endpointDesc: 'Clear all 10/10 Bit Weave organic gate circuits (2-bit through 8-bit).',
    capstoneSkill: 'cap_bit_weave',
    capstoneName: '🧬 Organic Gate Weaver',
    capstonePerk: 'Unlocks Ramshackle Loom Seal & 8-Bit Circuit Mastery Badge',
    href: 'bit_weave.html',
  },
  octavein: {
    id: 'octavein',
    bpnId: BPN_GAME.OCTAVEIN,
    prefix: 'OCTA',
    title: 'Octavein · 1024-Bit Octagonal Venation',
    short: 'Octavein',
    stages: 10,
    targetLevel: 10,
    endpointDesc: 'Clear all 10/10 Octavein octagonal venation sectors (32-bit through 1024-bit).',
    capstoneSkill: 'cap_octavein',
    capstoneName: '🌿 1024-Bit Venation Sovereign',
    capstonePerk: 'Unlocks Truncated-Octagon Seal & Murray-Law Mastery Badge',
    href: 'octavein.html',
  },
  clockwork: {
    id: 'clockwork',
    bpnId: BPN_GAME.CLOCKWORK,
    prefix: 'CLWK',
    title: 'Clockwork · Free-Floating Sequential Machines',
    short: 'Clockwork',
    stages: 8,
    targetLevel: 8,
    endpointDesc: 'Build all 8/8 Clockwork sequential machines (clocks, locks, counters, serial adder & CBC XOR encrypter).',
    capstoneSkill: 'cap_clockwork',
    capstoneName: '⏱️ Sequential Machine Architect',
    capstonePerk: 'Unlocks D-Flip-Flop Master Seal & Pulse-Clock Mastery Badge',
    href: 'clockwork.html',
  },
});

export const BPN_ID_TO_GAME = Object.freeze(
  Object.fromEntries(Object.values(GAME_ENDPOINTS).map((g) => [g.bpnId, g.id]))
);

// Addictive per-level Skill Tree perk names unlocked when clearing levels in any game
const LEVEL_PERK_FLAVOR = [
  'Signal Lock-On', 'Overclock Capacitor', 'Precision Timing', 'Copper Bus Boost',
  'Turbo Relay', 'Noise Floor Filter', 'Quantum Latch', 'Harmonic Resonance',
  'Hyper-Clock Pulse', 'Cryo Heat-Sink', 'Neural Rhythm Sync', 'Zero-Latency Trigger',
  'Apex Multiplier', 'Phantom Buffer', 'Golden Oscillator', 'Master Seal',
];

// BKT parameters
const MORSE_P0 = 0.20;
const MORSE_LEARN = 0.19;
const MORSE_SLIP = 0.09;
const MORSE_GUESS = 0.14;

const GAME_P0 = 0.15;
const GAME_LEARN = 0.14;
const GAME_SLIP = 0.11;
const GAME_GUESS = 0.12;

let syncTimer = 0;
let syncSeq = 1;
let lastServerPullAt = 0;
let syncDirty = false;
let toastHost = null;

function defaultBayesState() {
  const morse = {};
  for (let i = 0; i < 26; i++) {
    morse[ALPHABET[i]] = { p: MORSE_P0, n: 0, hits: 0, misses: 0, rtMs: 0, streak: 0 };
  }
  const games = {};
  for (const g of Object.values(GAME_ENDPOINTS)) {
    games[g.id] = { p: GAME_P0, n: 0, maxLevel: 0, maxStage: 1, bestScore: 0, streak: 0 };
  }
  return {
    v: 1,
    updatedAt: Math.floor(Date.now() / 1000),
    morseUnlocked: 4,
    morse,
    games,
    deviceSalt: generateDeviceSalt(),
  };
}

function generateDeviceSalt() {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) bytes[i] = (Math.random() * 256) | 0;
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const p = JSON.parse(raw);
    return (p && typeof p === 'object') ? p : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, obj) {
  try {
    saveKey(key, obj);
  } catch {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
  }
}

function loadBayesState() {
  const base = defaultBayesState();
  const saved = readJson(BAYES_STORAGE_KEY, null);
  if (!saved) return base;
  base.updatedAt = Number(saved.updatedAt) || base.updatedAt;
  base.morseUnlocked = Math.max(2, Math.min(26, Number(saved.morseUnlocked) || 4));
  if (typeof saved.deviceSalt === 'string' && saved.deviceSalt.length >= 6) {
    base.deviceSalt = saved.deviceSalt;
  }
  if (saved.morse && typeof saved.morse === 'object') {
    for (let i = 0; i < 26; i++) {
      const ch = ALPHABET[i];
      const s = saved.morse[ch];
      if (s && typeof s === 'object') {
        base.morse[ch] = {
          p: clamp01(Number(s.p), MORSE_P0),
          n: Math.max(0, (s.n | 0)),
          hits: Math.max(0, (s.hits | 0)),
          misses: Math.max(0, (s.misses | 0)),
          rtMs: Math.max(0, Number(s.rtMs) || 0),
          streak: Math.max(0, (s.streak | 0)),
        };
      }
    }
  }
  if (saved.games && typeof saved.games === 'object') {
    for (const id of Object.keys(base.games)) {
      const g = saved.games[id];
      if (g && typeof g === 'object') {
        base.games[id] = {
          p: clamp01(Number(g.p), GAME_P0),
          n: Math.max(0, (g.n | 0)),
          maxLevel: Math.max(0, (g.maxLevel | 0)),
          maxStage: Math.max(1, (g.maxStage | 0)),
          bestScore: Math.max(0, Number(g.bestScore) || 0),
          streak: Math.max(0, (g.streak | 0)),
        };
      }
    }
  }
  return base;
}

function clamp01(v, fallback = 0.2) {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0.03, Math.min(0.99, v));
}

function loadCompletions() {
  const raw = readJson(COMPLETIONS_STORAGE_KEY, null);
  return (raw && typeof raw === 'object') ? raw : {};
}

function loadLevelUnlocks() {
  const raw = readJson(LEVEL_UNLOCKS_STORAGE_KEY, null);
  return (raw && typeof raw === 'object') ? raw : {};
}

// Compute completed bitmask (1 << bpnId)
export function getCompletedMask() {
  const comp = loadCompletions();
  let mask = 0;
  for (const [gid, rec] of Object.entries(comp)) {
    if (rec && rec.status === 'completed') {
      const ep = GAME_ENDPOINTS[gid];
      if (ep && ep.bpnId < 31) mask |= (1 << ep.bpnId);
    }
  }
  return mask >>> 0;
}

export function getAllCompletions() {
  return loadCompletions();
}

export const getCompletion = getGameCompletion;
export function getGameCompletion(gameId) {
  const comp = loadCompletions();
  return comp[gameId] || null;
}

export function getAllLevelUnlocks() {
  return loadLevelUnlocks();
}

// Deterministic, verifiable, unique completion unlock code (e.g. BRN-QFOX-7A3F-91C2-E4B8)
export function generateCompletionCode(gameId, { score = 0, level = 1, stage = 1 } = {}) {
  const ep = GAME_ENDPOINTS[gameId] || { prefix: 'GAME', bpnId: 0 };
  const state = loadBayesState();
  const salt = state.deviceSalt || '00000000';
  const tsHex = (Math.floor(Date.now() / 1000) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
  const raw = `BURNOUT|${gameId}|${ep.bpnId}|S${stage}|L${level}|${score}|${salt}|${tsHex}`;
  const enc = new TextEncoder().encode(raw);
  const crc = bpnCrc32(enc).toString(16).toUpperCase().padStart(8, '0');
  // Secondary FNV1a checksum chunk
  let fnv = 0x811c9dc5;
  for (let i = 0; i < enc.length; i++) {
    fnv ^= enc[i];
    fnv = Math.imul(fnv, 0x01000193);
  }
  const chk = ((fnv >>> 0) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
  return `BRN-${ep.prefix}-${crc.slice(0, 4)}-${crc.slice(4, 8)}-${chk}`;
}

// Pack current Bayesian state into a BPN1 binary frame (152 bytes with header + CRC32 tag)
export function packBayesBinaryFrame(state = loadBayesState(), gameId = BPN_GAME.SYSTEM) {
  const morsePKnow = new Float32Array(26);
  const morseSamples = new Uint8Array(26);
  for (let i = 0; i < 26; i++) {
    const ch = ALPHABET[i];
    const m = state.morse[ch] || { p: MORSE_P0, n: 0 };
    morsePKnow[i] = m.p;
    morseSamples[i] = Math.min(255, m.n | 0);
  }
  const gameSkill = new Float32Array(16);
  for (let i = 0; i < 16; i++) gameSkill[i] = GAME_P0;
  for (const [gid, g] of Object.entries(state.games)) {
    const ep = GAME_ENDPOINTS[gid];
    if (ep && ep.bpnId < 16) gameSkill[ep.bpnId] = g.p;
  }
  const compMask = getCompletedMask();
  const unlocks = Object.keys(loadLevelUnlocks()).length;
  const cross = computeGlobalCrossPressure(state, null);

  const payload = bpnEncodeBayesWeights({
    version: 1,
    flags: 0x02, // cross_pressure_on
    morseUnlocked: state.morseUnlocked,
    globalTier: Math.round(cross.pressure * 255),
    updatedAt: state.updatedAt,
    morsePKnow,
    morseSamples,
    gameSkill,
    completedMask: compMask,
    crossPressure: cross.pressure,
    unlockCount: unlocks,
  });

  return bpnEncodeFrame({
    gameId,
    opcode: BPN_OP.BAYES_WEIGHTS,
    flags: 0,
    slotId: 255,
    sessionId: 0,
    seq: (syncSeq++) >>> 0,
    payload,
    addCrcTag: true,
  });
}

// Merge decoded BPN1 binary server weights into local state (Bayesian sample-weighted fusion)
export function mergeBayesBinaryFrame(arrayBuffer) {
  const frame = bpnDecodeFrame(arrayBuffer);
  if (!frame || frame.opcode !== BPN_OP.BAYES_WEIGHTS) return null;
  const remote = bpnDecodeBayesWeights(frame.payload);
  if (!remote) return null;

  const local = loadBayesState();
  local.morseUnlocked = Math.max(local.morseUnlocked, remote.morseUnlocked);
  local.updatedAt = Math.max(local.updatedAt, remote.updatedAt);

  for (let i = 0; i < 26; i++) {
    const ch = ALPHABET[i];
    const lm = local.morse[ch];
    const rn = remote.morseSamples[i] | 0;
    const rp = remote.morsePKnow[i];
    if (rn > 0 && lm.n === 0) {
      lm.p = clamp01(rp, MORSE_P0);
      lm.n = rn;
    } else if (rn > 0) {
      // Sample-weighted Bayesian log-odds / posterior blend
      const wL = Math.max(1, Math.min(40, lm.n));
      const wR = Math.max(1, Math.min(40, rn));
      lm.p = clamp01((lm.p * wL + rp * wR) / (wL + wR), MORSE_P0);
      lm.n = Math.max(lm.n, rn);
    }
  }

  for (let bpnId = 1; bpnId < 16; bpnId++) {
    const gid = BPN_ID_TO_GAME[bpnId];
    if (!gid || !local.games[gid]) continue;
    const rp = remote.gameSkill[bpnId];
    if (rp > GAME_P0 + 0.01) {
      local.games[gid].p = clamp01(Math.max(local.games[gid].p * 0.65 + rp * 0.35, rp * 0.85), GAME_P0);
    }
  }

  writeJson(BAYES_STORAGE_KEY, local);
  dispatchUpdate(local);
  return local;
}

function dispatchUpdate(state) {
  try {
    window.dispatchEvent(new CustomEvent('burnout:bayes-update', { detail: { state } }));
  } catch {}
}

/** Pull authoritative binary BPN1 Bayesian weights from the server (/api/bayes/weights). */
export async function pullServerBayesWeights({ force = false } = {}) {
  if (typeof fetch === 'undefined') return loadBayesState();
  const now = Date.now();
  if (!force && now - lastServerPullAt < 15_000) return loadBayesState();
  lastServerPullAt = now;
  try {
    const res = await fetch('/api/bayes/weights', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/octet-stream' },
    });
    if (res.ok && res.status === 200) {
      const ab = await res.arrayBuffer();
      if (ab && ab.byteLength >= 144) {
        const merged = mergeBayesBinaryFrame(ab);
        if (merged) return merged;
      }
    }
  } catch {
    // Offline or local dev without server — silently use local weights
  }
  return loadBayesState();
}

/** Push local Bayesian weights as a 152-byte BPN1 binary frame to /api/bayes/weights & merge server reply. */
export async function pushServerBayesWeights({ keepalive = false, gameId = BPN_GAME.SYSTEM } = {}) {
  if (typeof fetch === 'undefined') return null;
  syncDirty = false;
  try {
    const frameBuf = packBayesBinaryFrame(loadBayesState(), gameId);
    const res = await fetch('/api/bayes/weights', {
      method: 'POST',
      credentials: 'include',
      keepalive,
      headers: {
        'Content-Type': 'application/octet-stream',
        Accept: 'application/octet-stream',
      },
      body: frameBuf,
    });
    if (res.ok && !keepalive) {
      const ab = await res.arrayBuffer();
      if (ab && ab.byteLength >= 144) return mergeBayesBinaryFrame(ab);
    }
  } catch {
    // Offline fallback
  }
  return null;
}

function scheduleBinaryPush(gameId = BPN_GAME.SYSTEM, delayMs = 8000) {
  syncDirty = true;
  if (syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = 0;
    if (syncDirty) pushServerBayesWeights({ gameId });
  }, delayMs);
}

/** Update per-letter A-Z Morse Bayesian posterior (shared across Quick Fox, Morse TX, Morse RX, Echo CW, Sky Strike). */
export function recordMorseObservation(ch, correct, { gameId = 'quick_fox', rtMs = 0, formGrade = 1 } = {}) {
  const c = String(ch || '').toUpperCase();
  if (c.length !== 1 || c < 'A' || c > 'Z') return null;
  const state = loadBayesState();
  const rec = state.morse[c];

  // Bayesian Knowledge Tracing update with reaction-time & rhythm quality modulation
  let slip = MORSE_SLIP;
  let guess = MORSE_GUESS;
  if (formGrade === 1 && rtMs > 0 && rtMs < 750) {
    // Crisp fast keying reduces guess likelihood (stronger mastery evidence)
    guess *= 0.65;
  } else if (formGrade >= 2 || rtMs > 1800) {
    // Sloppy or slow keying gives softer credit
    guess = Math.min(0.35, guess * 1.35);
  }

  const pPrev = rec.p;
  let pObs;
  if (correct) {
    pObs = (pPrev * (1 - slip)) / (pPrev * (1 - slip) + (1 - pPrev) * guess);
    rec.hits++;
    rec.streak++;
  } else {
    pObs = (pPrev * slip) / (pPrev * slip + (1 - pPrev) * (1 - guess));
    rec.misses++;
    rec.streak = 0;
  }
  const learnRate = correct ? MORSE_LEARN : (MORSE_LEARN * 0.28);
  rec.p = clamp01(pObs + (1 - pObs) * learnRate, MORSE_P0);
  rec.n++;
  if (rtMs > 0) {
    rec.rtMs = rec.rtMs > 0 ? Math.round(rec.rtMs * 0.78 + rtMs * 0.22) : Math.round(rtMs);
  }

  // Auto-expand Koch unlocked count when average mastery of unlocked pool >= 0.74
  let activeSum = 0;
  const u = state.morseUnlocked;
  for (let i = 0; i < u; i++) {
    activeSum += state.morse[KOCH_ORDER[i]].p;
  }
  if (u < 26 && activeSum / Math.max(1, u) >= 0.74) {
    state.morseUnlocked = Math.min(26, u + 1);
  }

  // Also nudge the source game's skill weight slightly
  const gRec = state.games[gameId];
  if (gRec) {
    const gp = gRec.p;
    const gObs = correct
      ? (gp * 0.92) / (gp * 0.92 + (1 - gp) * 0.25)
      : (gp * 0.14) / (gp * 0.14 + (1 - gp) * 0.86);
    gRec.p = clamp01(gp * 0.92 + (gObs + (1 - gObs) * 0.05) * 0.08, GAME_P0);
    gRec.n++;
  }

  state.updatedAt = Math.floor(Date.now() / 1000);
  writeJson(BAYES_STORAGE_KEY, state);
  const bpnId = GAME_ENDPOINTS[gameId]?.bpnId || BPN_GAME.SYSTEM;
  scheduleBinaryPush(bpnId, 9000);
  dispatchUpdate(state);
  return rec;
}

/** Update a game's Bayesian skill posterior — raises cross-game pressure on ALL OTHER games! */
export function recordGameObservation(gameId, success, { level = 0, stage = 1, score = 0, accuracy = 1 } = {}) {
  const state = loadBayesState();
  if (!state.games[gameId]) {
    state.games[gameId] = { p: GAME_P0, n: 0, maxLevel: 0, maxStage: 1, bestScore: 0, streak: 0 };
  }
  const g = state.games[gameId];
  const pPrev = g.p;
  let pObs;
  if (success) {
    const gGuess = Math.max(0.05, GAME_GUESS * (1.2 - Math.min(1, accuracy) * 0.5));
    pObs = (pPrev * (1 - GAME_SLIP)) / (pPrev * (1 - GAME_SLIP) + (1 - pPrev) * gGuess);
    g.streak++;
  } else {
    pObs = (pPrev * GAME_SLIP) / (pPrev * GAME_SLIP + (1 - pPrev) * (1 - GAME_GUESS));
    g.streak = 0;
  }
  const stepLearn = success ? GAME_LEARN : GAME_LEARN * 0.25;
  g.p = clamp01(pObs + (1 - pObs) * stepLearn, GAME_P0);
  g.n++;
  if (level > g.maxLevel) g.maxLevel = level | 0;
  if (stage > g.maxStage) g.maxStage = stage | 0;
  if (score > g.bestScore) g.bestScore = score;

  state.updatedAt = Math.floor(Date.now() / 1000);
  writeJson(BAYES_STORAGE_KEY, state);
  const bpnId = GAME_ENDPOINTS[gameId]?.bpnId || BPN_GAME.SYSTEM;
  scheduleBinaryPush(bpnId, 6000);
  dispatchUpdate(state);
  return g;
}

/** Get full A-Z Morse Bayesian stats array (26 items). */
export function getMorseLetterStats() {
  const state = loadBayesState();
  const out = [];
  for (let i = 0; i < 26; i++) {
    const ch = ALPHABET[i];
    const m = state.morse[ch];
    out.push({
      char: ch,
      index: i,
      pKnow: m.p,
      samples: m.n,
      hits: m.hits,
      misses: m.misses,
      rtMs: m.rtMs,
      streak: m.streak,
      mastered: m.p >= 0.80,
    });
  }
  return out;
}

/** Get Float32Array(26) of A-Z P(know) weights for pushing into WASM engines. */
export function getMorseWeightArray() {
  const state = loadBayesState();
  const arr = new Float32Array(26);
  for (let i = 0; i < 26; i++) arr[i] = state.morse[ALPHABET[i]].p;
  return arr;
}

/** Bayesian uncertainty-weighted letter sampler (targets weak letters + scales up harder letters under cross-pressure). */
export function pickBayesianMorseChar(pool, excludeChar = '', gameId = 'morse_rx') {
  const letters = Array.isArray(pool) ? pool : String(pool || ALPHABET).split('');
  if (!letters.length) return 'E';
  const state = loadBayesState();
  const diff = getCrossGameDifficulty(gameId);
  let totalW = 0;
  const weights = letters.map((ch) => {
    const m = state.morse[ch] || { p: MORSE_P0, n: 0 };
    const avoid = ch === excludeChar && letters.length > 1 ? 0.30 : 1.0;
    // Higher cross-game pressure slightly boosts tricky long-code letters too
    const weakness = Math.max(0.12, 1.08 - m.p);
    const pressureBias = 1 + diff.pressure * 0.45 * (1 - m.p);
    const w = weakness * pressureBias * avoid;
    totalW += w;
    return w;
  });
  let r = Math.random() * totalW;
  for (let i = 0; i < letters.length; i++) {
    r -= weights[i];
    if (r <= 0) return letters[i];
  }
  return letters[0];
}

function computeGlobalCrossPressure(state, excludeGameId) {
  const contributors = [];
  let sumSkill = 0;
  let count = 0;
  const comp = loadCompletions();
  let completedOthers = 0;

  for (const [gid, g] of Object.entries(state.games)) {
    if (gid === excludeGameId) continue;
    const isDone = comp[gid] && comp[gid].status === 'completed';
    if (isDone) completedOthers++;
    const effective = Math.max(g.p - GAME_P0, isDone ? 0.80 : 0);
    if (g.n > 0 || isDone) {
      sumSkill += Math.max(0, effective);
      count++;
      if (effective >= 0.20) {
        contributors.push({ id: gid, short: GAME_ENDPOINTS[gid]?.short || gid, skill: Math.round(g.p * 100) });
      }
    }
  }

  // Factor in A-Z Morse mastery as well (makes Morse & Arcade games escalate smoothly)
  let morseMastered = 0;
  for (let i = 0; i < 26; i++) {
    if (state.morse[ALPHABET[i]].p >= 0.78) morseMastered++;
  }
  const morseFactor = morseMastered / 26;
  const avgOther = count > 0 ? sumSkill / Math.max(3, count) : 0;
  const compBonus = Math.min(0.45, completedOthers * 0.08);
  const pressure = Math.max(0, Math.min(1, avgOther * 0.85 + compBonus + morseFactor * 0.25));

  contributors.sort((a, b) => b.skill - a.skill);
  return {
    pressure,
    completedOthers,
    morseMastered,
    contributors: contributors.slice(0, 3),
  };
}

/**
 * Cross-Game Bayesian Difficulty Modifiers for `gameId`.
 * Excelling in OTHER games increases speed, spawn pressure, tighter timing windows, and DDA fault rate HERE.
 */
export function getCrossGameDifficulty(gameId) {
  const state = loadBayesState();
  const c = computeGlobalCrossPressure(state, gameId);
  const p = c.pressure; // 0.0 .. 1.0
  const speedMult = Number((1 + p * 0.75).toFixed(2));         // 1.00x .. 1.75x
  const spawnMult = Number((1 - p * 0.36).toFixed(2));         // 1.00x .. 0.64x interval (faster spawns)
  const windowMult = Number((1 - p * 0.35).toFixed(2));        // 1.00x .. 0.65x timing/recog window
  const targetMult = Number((1 + p * 0.45).toFixed(2));        // 1.00x .. 1.45x target score/clears
  const faultChanceBoost = Number((p * 0.32).toFixed(2));      // +0% .. +32% DDA faults
  const tierLabel = p >= 0.80 ? 'OMEGA PRESSURE'
    : p >= 0.55 ? 'HIGH PRESSURE'
      : p >= 0.30 ? 'ADAPTIVE+'
        : p >= 0.12 ? 'WARMING UP'
          : 'BASELINE';
  return {
    pressure: p,
    speedMult,
    spawnMult,
    windowMult,
    targetMult,
    faultChanceBoost,
    tierLabel,
    completedOthers: c.completedOthers,
    morseMastered: c.morseMastered,
    contributors: c.contributors,
  };
}

/** Record a level-by-level Skill Tree unlock (fires for every level cleared in any game!). */
export function recordLevelUnlock(gameId, levelNum, customTitle = '') {
  const ep = GAME_ENDPOINTS[gameId];
  const lv = Math.max(1, levelNum | 0);
  const key = `lvl:${gameId}:${lv}`;
  const unlocks = loadLevelUnlocks();
  if (unlocks[key]) return { isNew: false, entry: unlocks[key] };

  const flavor = LEVEL_PERK_FLAVOR[(lv - 1) % LEVEL_PERK_FLAVOR.length];
  const gameShort = ep ? ep.short : gameId;
  const perkName = customTitle || `${gameShort} Lv.${lv} · ${flavor}`;
  const entry = {
    id: key,
    gameId,
    level: lv,
    name: perkName,
    perk: `+${Math.min(50, 4 + lv * 2)}% ${gameShort} Mastery Resonance`,
    unlockedAt: Math.floor(Date.now() / 1000),
  };
  unlocks[key] = entry;
  writeJson(LEVEL_UNLOCKS_STORAGE_KEY, unlocks);

  recordGameObservation(gameId, true, { level: lv });
  showUnlockToast(`🔓 Skill Unlocked: ${perkName}`, 'skill');
  try {
    window.dispatchEvent(new CustomEvent('burnout:skill-unlock', { detail: entry }));
  } catch {}
  return { isNew: true, entry };
}

/**
 * Mark a game as COMPLETED ("completed" end state), mint its unique Completion Code,
 * transmit the BPN1 binary completion packet to /api/completions, unlock its Skill Tree Capstone,
 * and display the celebratory completion code banner!
 */
export function markGameCompleted(gameId, { score = 0, level = 1, stage = 1, meta = null, silent = false } = {}) {
  const ep = GAME_ENDPOINTS[gameId];
  if (!ep) return null;

  const completions = loadCompletions();
  const existing = completions[gameId];
  const isFirst = !(existing && existing.status === 'completed');

  const code = (existing && existing.code)
    ? existing.code
    : generateCompletionCode(gameId, { score, level, stage });

  const nowSec = Math.floor(Date.now() / 1000);
  const record = {
    gameId,
    bpnId: ep.bpnId,
    status: 'completed',
    code,
    stage: Math.max(existing?.stage || 1, stage | 0),
    level: Math.max(existing?.level || 1, level | 0),
    score: Math.max(existing?.score || 0, score | 0),
    completedAt: existing?.completedAt || nowSec,
    updatedAt: nowSec,
    capstoneSkill: ep.capstoneSkill,
    capstoneName: ep.capstoneName,
    meta: meta || existing?.meta || null,
  };
  completions[gameId] = record;
  writeJson(COMPLETIONS_STORAGE_KEY, completions);

  // Also mark capstone unlock in level unlocks
  const unlocks = loadLevelUnlocks();
  unlocks[ep.capstoneSkill] = {
    id: ep.capstoneSkill,
    gameId,
    level: record.level,
    name: ep.capstoneName,
    perk: ep.capstonePerk,
    code,
    isCapstone: true,
    unlockedAt: record.completedAt,
  };
  writeJson(LEVEL_UNLOCKS_STORAGE_KEY, unlocks);

  // Boost this game's Bayesian skill weight to high mastery (increases pressure on all OTHER games!)
  recordGameObservation(gameId, true, { level: record.level, stage: record.stage, score: record.score, accuracy: 1 });

  // Send BPN1 binary completion frame to server (fire-and-forget, offline safe)
  sendBinaryCompletion(record);
  pushServerBayesWeights({ gameId: ep.bpnId });

  try {
    window.dispatchEvent(new CustomEvent('burnout:game-completed', { detail: { record, isFirst } }));
  } catch {}

  if (!silent) {
    showCompletionModal(record, ep, isFirst);
  }
  return { record, isFirst };
}

async function sendBinaryCompletion(record) {
  if (typeof fetch === 'undefined') return;
  try {
    const payload = bpnEncodeGameComplete({
      gameId: record.bpnId,
      stage: record.stage,
      level: record.level,
      score: record.score,
      completedAt: record.completedAt,
      code: record.code,
    });
    const frame = bpnEncodeFrame({
      gameId: record.bpnId,
      opcode: BPN_OP.GAME_COMPLETE,
      flags: 0x04, // RELIABLE
      slotId: 255,
      sessionId: 0,
      seq: (syncSeq++) >>> 0,
      payload,
      addCrcTag: true,
    });
    await fetch('/api/completions', {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Burnout-Game': record.gameId,
      },
      body: frame,
    });
  } catch {
    // Offline safe — code is stored locally in burnout_completions_v1
  }
}

// --- CSP-Safe UI Helpers (zero innerHTML, zero inline styles) ---
function ensureToastHost() {
  if (toastHost && document.body.contains(toastHost)) return toastHost;
  if (typeof document === 'undefined' || !document.body) return null;
  const host = document.createElement('div');
  host.className = 'bn-toast-host';
  host.setAttribute('aria-live', 'polite');
  document.body.appendChild(host);
  toastHost = host;
  return host;
}

export function showUnlockToast(text, tone = 'skill') {
  const host = ensureToastHost();
  if (!host) return;
  const item = document.createElement('div');
  item.className = `bn-toast bn-toast-${tone}`;
  item.textContent = text;
  host.appendChild(item);
  setTimeout(() => {
    item.classList.add('is-fading');
    setTimeout(() => item.remove(), 350);
  }, 3600);
}

export function showCompletionModal(record, ep, isFirst) {
  if (typeof document === 'undefined' || !document.body) return;
  const existing = document.getElementById('bn-complete-modal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'bn-complete-modal';
  overlay.className = 'bn-complete-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `${ep.title} Completed`);

  const card = document.createElement('div');
  card.className = 'bn-complete-card';

  const badge = document.createElement('div');
  badge.className = 'bn-complete-badge';
  badge.textContent = isFirst ? '🏆 END STATE REACHED · COMPLETED' : '🏆 COMPLETED · UNLOCK CODE VERIFIED';

  const title = document.createElement('h2');
  title.className = 'bn-complete-title';
  title.textContent = ep.title;

  const desc = document.createElement('p');
  desc.className = 'bn-complete-desc';
  desc.textContent = `Skill Tree Capstone Unlocked: ${ep.capstoneName} — ${ep.capstonePerk}. Other games just got harder via Bayesian cross-pressure!`;

  const codeWrap = document.createElement('div');
  codeWrap.className = 'bn-complete-code-wrap';

  const codeLbl = document.createElement('span');
  codeLbl.className = 'bn-complete-code-lbl';
  codeLbl.textContent = 'UNIQUE COMPLETION UNLOCK CODE';

  const codeEl = document.createElement('code');
  codeEl.className = 'bn-complete-code';
  codeEl.textContent = record.code;

  codeWrap.append(codeLbl, codeEl);

  const actions = document.createElement('div');
  actions.className = 'bn-complete-acts';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'bn-complete-btn is-primary';
  copyBtn.textContent = '📋 Copy Unlock Code';
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(record.code);
      copyBtn.textContent = '✓ Copied!';
    } catch {
      copyBtn.textContent = record.code;
    }
  });

  const skillLink = document.createElement('a');
  skillLink.className = 'bn-complete-btn';
  skillLink.href = 'skills.html';
  skillLink.textContent = '🌳 View Skill Tree Unlock';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'bn-complete-btn';
  closeBtn.textContent = 'Continue';
  closeBtn.addEventListener('click', () => overlay.remove());

  actions.append(copyBtn, skillLink, closeBtn);
  card.append(badge, title, desc, codeWrap, actions);
  overlay.appendChild(card);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  document.body.appendChild(overlay);
}

/** Mount a live Cross-Game Bayesian Pressure + Completion Pill inside any game's header bar. */
export function mountBayesStatusPill(container, gameId, { className = '' } = {}) {
  if (!container || typeof document === 'undefined') return null;
  const pill = document.createElement('a');
  pill.href = 'skills.html';
  pill.className = (className ? `${className} ` : '') + 'bn-pressure-pill';

  const refresh = () => {
    const d = getCrossGameDifficulty(gameId);
    const comp = getGameCompletion(gameId);
    if (comp && comp.status === 'completed') {
      pill.textContent = `🏆 DONE · ${d.speedMult}×`;
      pill.title = `COMPLETED! Code: ${comp.code} · Cross-Game Pressure: ${d.speedMult}× (${d.tierLabel}). Click to view Skill Tree unlocks.`;
      pill.classList.add('is-completed');
    } else {
      pill.textContent = `🧠 ${d.speedMult}×`;
      const srcs = d.contributors.length
        ? `Driven by: ${d.contributors.map((c) => `${c.short} ${c.skill}%`).join(', ')}`
        : 'Play other games to escalate cross-game Bayesian pressure';
      pill.title = `Bayesian Cross-Game Pressure: ${d.speedMult}× (${d.tierLabel}). ${srcs}. Click for Skill Tree & A–Z Morse stats.`;
    }
  };

  refresh();
  window.addEventListener('burnout:bayes-update', refresh);
  window.addEventListener('burnout:game-completed', refresh);
  container.appendChild(pill);
  return { el: pill, refresh };
}

// Auto-pull binary Bayesian weights on page boot & flush on pagehide
if (typeof window !== 'undefined') {
  pullServerBayesWeights().catch(() => {});
  window.addEventListener('pagehide', () => {
    if (syncDirty) pushServerBayesWeights({ keepalive: true });
  });
}
