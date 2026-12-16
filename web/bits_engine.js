// BURNOUT: BITS BLITZ — Pure Speed-Driven Binary & RV32I Arcade Engine.
// Deterministic, zero-DOM ES module for both browser (web/bits.html) and Node smoke tests.
// Mini-game heritage inspired by Hexa by Wilyarti Howard.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

export const LANES = 5;
export const NBITS = 8;
export const FIELD_H = 1000;
export const DANGER_Y = 780;
export const MAX_SHIELDS = 3;
export const RUSH_DURATION_MS = 60000;
export const HYPER_DURATION_MS = 7500;
export const MISSILE_MS = 165;
export const MAX_DT_MS = 100;

export const GAME_MODES = Object.freeze({
  BLITZ: 'blitz', // 3-shield escalating speed survival
  RUSH: 'rush',   // 60-second pure speedrun time attack
  ZEN: 'zen',     // calm endless practice with full juice
});

export const INPUT_MODES = Object.freeze({
  KEYS: 'keys',   // 8 neon bit keys (fastest arcade mode)
  RISC: 'risc',   // RV32I bitwise + shift ops on x5
  COL: 'col',     // x6 seed + x7 mask -> x5 column-aligned ops
});

export const COL_STAGES = Object.freeze([
  { id: 0, name: 'AND',   ops: 1,      rule: 'AND keeps a bit only where both x6 & x7 have 1' },
  { id: 1, name: 'OR',    ops: 2,      rule: 'OR sets a bit wherever x6 or x7 has 1' },
  { id: 2, name: 'XOR',   ops: 4,      rule: 'XOR flips every bit where x7 has 1' },
  { id: 3, name: 'MIXED', ops: 1 | 2,  rule: 'Clear extra bits with AND, set missing bits with OR' },
  { id: 4, name: 'SHIFT', ops: 8 | 16 | 2, rule: 'Slide the 1-bit x7 mask with slli/srli, then OR' },
]);

export const MBO_AND = 1;
export const MBO_OR = 2;
export const MBO_XOR = 4;
export const MBO_SLLI = 8;
export const MBO_SRLI = 16;

export const RISC_OPS = Object.freeze([
  { id: 1, mn: 'slli',    sub: '<< 1',       asm: 'slli x5, x5, 1',  color: '#11E3FF' },
  { id: 2, mn: 'srli',    sub: '>> 1',       asm: 'srli x5, x5, 1',  color: '#2DFF46' },
  { id: 3, mn: 'xori 1',  sub: '^ 1',        asm: 'xori x5, x5, 1',  color: '#FF38D4' },
  { id: 4, mn: 'ori 1',   sub: '| 1',        asm: 'ori x5, x5, 1',   color: '#C7FF2E' },
  { id: 5, mn: 'andi -2', sub: 'clr bit 0',  asm: 'andi x5, x5, -2', color: '#FF9E2C' },
  { id: 6, mn: 'xori -1', sub: 'not (~x5)',  asm: 'xori x5, x5, -1', color: '#B56BFF' },
  { id: 7, mn: 'addi 1',  sub: '+ 1',        asm: 'addi x5, x5, 1',  color: '#FFE642' },
  { id: 8, mn: 'xor 0',   sub: 'clr x5',     asm: 'xor x5, x5, x5',  color: '#FF4F7B' },
]);

export const VELOCITY_TIERS = Object.freeze([
  { minPops: 0,  name: '4-Bit Warmup', bits: 4, maxVal: 15,  speed: 52,  maxActive: 2, spawnMs: 2200 },
  { minPops: 5,  name: 'Nibble Rush',  bits: 5, maxVal: 31,  speed: 68,  maxActive: 3, spawnMs: 1880 },
  { minPops: 12, name: '6-Bit Surge',  bits: 6, maxVal: 63,  speed: 86,  maxActive: 3, spawnMs: 1620 },
  { minPops: 22, name: 'Byte Breaker', bits: 7, maxVal: 127, speed: 106, maxActive: 4, spawnMs: 1400 },
  { minPops: 35, name: 'Full 8-Bit',   bits: 8, maxVal: 255, speed: 128, maxActive: 4, spawnMs: 1220 },
  { minPops: 50, name: 'Overclock',    bits: 8, maxVal: 255, speed: 152, maxActive: 5, spawnMs: 1060 },
  { minPops: 70, name: 'Warp Speed',   bits: 8, maxVal: 255, speed: 178, maxActive: 5, spawnMs: 920  },
  { minPops: 95, name: 'BURNOUT',      bits: 8, maxVal: 255, speed: 208, maxActive: 5, spawnMs: 800  },
]);

export const HEX_TWINS = Object.freeze([0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xAA, 0xCC, 0xEE, 0xFF]);

export function makeRng(seed) {
  let s = (seed >>> 0) || 0x9E3779B9;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function popcount8(v) {
  let x = v & 0xFF, c = 0;
  while (x) { x &= x - 1; c++; }
  return c;
}

export function bitsNeeded(max) {
  let n = 0, x = max >>> 0;
  while (x) { n++; x >>>= 1; }
  return n || 1;
}

export function hex2(v) {
  return '0x' + (v & 0xFF).toString(16).toUpperCase().padStart(2, '0');
}

export function formatVal(v, isHex) {
  const n = v & 0xFF;
  return isHex ? n.toString(16).toUpperCase().padStart(2, '0') : String(n);
}

export function sumFormula(v, isHex) {
  const n = v & 0xFF;
  if (isHex) {
    const hi = (n >> 4) & 15, lo = n & 15;
    return `${hi}×16 + ${lo} = ${n} (${hex2(n)})`;
  }
  const parts = [];
  for (let b = 7; b >= 0; b--) if ((n >> b) & 1) parts.push(1 << b);
  return parts.length > 1 ? `${parts.join(' + ')} = ${n}` : (parts.length ? `bit ${n} = ${n}` : '0');
}

export function comboMultiplier(combo) {
  if (combo >= 16) return 12;
  if (combo >= 11) return 8;
  if (combo >= 7)  return 5;
  if (combo >= 4)  return 3;
  if (combo >= 2)  return 2;
  return 1;
}

export function comboWindowMs(combo) {
  const mult = comboMultiplier(combo);
  if (mult >= 12) return 2450;
  if (mult >= 8)  return 2800;
  if (mult >= 5)  return 3200;
  if (mult >= 3)  return 3650;
  if (mult >= 2)  return 4100;
  return 4600;
}

export function getTierForPops(pops) {
  for (let i = VELOCITY_TIERS.length - 1; i >= 0; i--) {
    if (pops >= VELOCITY_TIERS[i].minPops) return { index: i, ...VELOCITY_TIERS[i] };
  }
  return { index: 0, ...VELOCITY_TIERS[0] };
}

export function speedRank(score, maxCombo, ppm) {
  if (score >= 45000 || (maxCombo >= 18 && ppm >= 34)) return 'S+';
  if (score >= 24000 || (maxCombo >= 12 && ppm >= 26)) return 'S';
  if (score >= 12000 || maxCombo >= 8) return 'A';
  if (score >= 5000 || maxCombo >= 4) return 'B';
  return 'C';
}

// Column-mode reachability BFS (matches core/mini_bits.c guarantees)
export function colReachableMap(stage, seed, wmask) {
  const dist = new Uint8Array(256);
  const s = seed & wmask;
  if (stage === 0) { // AND
    for (let t = 1; t <= wmask; t++) if (t !== s && (t & ~s) === 0) dist[t] = 1;
  } else if (stage === 1) { // OR
    for (let t = 1; t <= wmask; t++) if (t !== s && (s & ~t) === 0) dist[t] = 1;
  } else if (stage === 2) { // XOR
    for (let t = 1; t <= wmask; t++) if (t !== s) dist[t] = 1;
  } else if (stage === 3) { // MIXED (AND + OR)
    for (let t = 1; t <= wmask; t++) {
      if (t === s) continue;
      dist[t] = ((t & ~s) === 0 || (s & ~t) === 0) ? 1 : 2;
    }
  } else if (stage === 4) { // SHIFT (slli/srli on x7 + OR)
    for (let k = 1; k < 8; k++) {
      const bit = 1 << k;
      if (!(bit & wmask) || (s & bit)) continue;
      const t = (s | bit) & wmask;
      if (t && t !== s) dist[t] = k + 1;
    }
  }
  return dist;
}

function pickColSeed(state, wmask) {
  const stage = state.colStage;
  for (let attempt = 0; attempt < 64; attempt++) {
    const s = Math.floor(state.rng() * (wmask + 1)) & wmask;
    if (stage === 0 && popcount8(s) < 3) continue;
    if (stage === 1 && popcount8(wmask & ~s) < 3) continue;
    if (stage === 4 && popcount8(wmask & ~s) < 3) continue;
    if (stage === 3 && (popcount8(s) < 2 || popcount8(wmask & ~s) < 2)) continue;
    const dist = colReachableMap(stage, s, wmask);
    let cnt = 0;
    for (let t = 1; t <= wmask; t++) if (dist[t]) cnt++;
    if (cnt >= (stage === 4 ? 3 : 5)) return s;
  }
  if (stage === 0) return wmask;
  if (stage === 1) return 0x01 & wmask;
  if (stage === 4) return 0x00;
  return 0x05 & wmask;
}

export function createBlitzState(opts = {}) {
  const mode = opts.mode || GAME_MODES.BLITZ;
  const inputMode = opts.inputMode || INPUT_MODES.KEYS;
  const isHex = !!opts.isHex;
  const closestOnly = !!opts.closestOnly;
  const colStage = Math.max(0, Math.min(4, opts.colStage | 0));
  const seed = (opts.seed >>> 0) || ((Date.now() ^ 0x5A17C31) >>> 0);
  const rng = makeRng(seed);

  const state = {
    seed,
    rng,
    mode,
    inputMode,
    isHex,
    closestOnly,
    colStage,
    running: true,
    paused: false,
    over: false,
    overReason: '',
    elapsedMs: 0,
    timeLeftMs: mode === GAME_MODES.RUSH ? RUSH_DURATION_MS : 0,

    // Scoring & Speed Metrics
    score: 0,
    pops: 0,
    tier: 0,
    combo: 0,
    maxCombo: 0,
    comboLeftMs: 0,
    comboMaxMs: 4600,
    lastKillAtMs: 0,
    fastestKillMs: 0,
    ewmaSolveMs: 2200,
    perfectKills: 0,
    clutchSaves: 0,
    bossesCrushed: 0,
    chainKills: 0,
    boardClears: 0,
    tapsThisKill: 0,
    opsThisKill: 0,

    // Shields, Hyperclock & EMP
    shields: mode === GAME_MODES.BLITZ ? MAX_SHIELDS : MAX_SHIELDS,
    maxShields: MAX_SHIELDS,
    hyper: 0,             // 0..100
    hyperLeftMs: 0,       // >0 when Overclock Fever Bullet-Time is active
    hyperCount: 0,
    empCharges: 1,        // tactical EMP pulse (earned from bosses)
    maxEmpCharges: 2,
    clutchSlowMs: 0,      // brief 450ms matrix slow-mo after a clutch save
    hitstopMs: 0,         // crisp 35-55ms impact freeze on big kills

    // Register & Col-Ops State
    reg: 0,
    seedReg: 0,
    maskReg: colStage === 4 ? 1 : 0,
    x5Live: false,
    codeLog: [],

    // Wave Director & Spawner
    packets: Array.from({ length: LANES }, (_, lane) => ({
      lane,
      state: 'dead', // 'dead' | 'falling' | 'locked'
      value: 0,
      y: -60,
      speedMult: 1,
      spawnedAtMs: 0,
      lockLeftMs: 0,
      boss: false,
      waveTag: '',
      seedVal: 0,
    })),
    spawnCooldownMs: 250,
    nextBossAt: 12,
    waveQueue: [],
    waveCooldownPops: 6,
    lastPopValue: 0,
    events: [],
  };

  if (inputMode === INPUT_MODES.COL) {
    const wmask = getColWmask(state);
    state.seedReg = pickColSeed(state, wmask);
    state.maskReg = state.colStage === 4 ? 1 : 0;
  }

  // Spawn 2 crisp opening packets immediately so action starts at t=0
  spawnPacket(state, { y: 40, preferLowBits: true });
  spawnPacket(state, { y: -45, preferLowBits: true });
  state.spawnCooldownMs = 1500;
  return state;
}

export function getColWmask(state) {
  const bits = state.pops < 6 ? 4 : state.pops < 16 ? 6 : 8;
  return (1 << bits) - 1;
}

export function getEnabledBitMask(state) {
  if (state.inputMode !== INPUT_MODES.KEYS) return 0xFF;
  const tier = getTierForPops(state.pops);
  let max = tier.maxVal;
  for (const p of state.packets) {
    if (p.state !== 'dead' && p.value > max) max = p.value;
  }
  const bits = Math.max(4, Math.min(8, bitsNeeded(max)));
  return (1 << bits) - 1;
}

export function getTargetPacketIndex(state) {
  let best = -1, bestY = -9999;
  for (let i = 0; i < LANES; i++) {
    const p = state.packets[i];
    if (p.state === 'falling' && p.y >= -30 && p.y > bestY) {
      bestY = p.y;
      best = i;
    }
  }
  return best;
}

export function getActiveCount(state) {
  let n = 0;
  for (const p of state.packets) if (p.state !== 'dead') n++;
  return n;
}

export function getPpm(state) {
  if (state.elapsedMs < 1500 || state.pops === 0) return 0;
  return Math.round((state.pops * 60000) / state.elapsedMs);
}

function pushEvent(state, ev) {
  state.events.push(ev);
  if (state.events.length > 64) state.events.shift();
}

export function drainEvents(state) {
  const out = state.events.slice();
  state.events.length = 0;
  return out;
}

function valueTaken(state, v) {
  for (const p of state.packets) if (p.state !== 'dead' && p.value === v) return true;
  return false;
}

function pickFreeLane(state) {
  const free = [];
  for (let i = 0; i < LANES; i++) if (state.packets[i].state === 'dead') free.push(i);
  if (!free.length) return -1;
  return free[Math.floor(state.rng() * free.length)];
}

function queueMiniWave(state, tier) {
  const maxV = tier.maxVal;
  const roll = state.rng();
  if (roll < 0.36) {
    // Powers of Two Sprint: rapid 1-tap dopamine spree!
    const pows = [];
    for (let b = 0; b < tier.bits; b++) pows.push(1 << b);
    // shuffle
    for (let i = pows.length - 1; i > 0; i--) {
      const j = Math.floor(state.rng() * (i + 1));
      [pows[i], pows[j]] = [pows[j], pows[i]];
    }
    const take = pows.slice(0, 3);
    for (const v of take) state.waveQueue.push({ value: v, tag: 'POW2' });
    pushEvent(state, { type: 'wave_announce', label: '⚡ POWERS OF TWO SPRINT!' });
  } else if (roll < 0.68 && maxV >= 31) {
    // Bit-Shift Ladder: v -> 2v -> 4v
    const base = 1 + Math.floor(state.rng() * Math.min(15, Math.floor(maxV / 4)));
    const seq = [base, (base << 1) & 0xFF, (base << 2) & 0xFF].filter((v) => v > 0 && v <= maxV);
    for (const v of seq) state.waveQueue.push({ value: v, tag: 'SHIFT' });
    pushEvent(state, { type: 'wave_announce', label: '⏩ BIT-SHIFT LADDER!' });
  } else if (maxV >= 127) {
    // Hex Twins: satisfying symmetric bytes like 0x11, 0x33, 0x55, 0xAA, 0xFF
    const pool = HEX_TWINS.filter((v) => v <= maxV);
    for (let k = 0; k < 3 && pool.length; k++) {
      const idx = Math.floor(state.rng() * pool.length);
      state.waveQueue.push({ value: pool.splice(idx, 1)[0], tag: 'TWIN' });
    }
    pushEvent(state, { type: 'wave_announce', label: '💎 SYMMETRIC BYTE WAVE!' });
  }
}

function pickPacketValue(state, tier, opts = {}) {
  if (state.inputMode === INPUT_MODES.COL) {
    const wmask = getColWmask(state);
    const dist = colReachableMap(state.colStage, state.seedReg, wmask);
    const cands = [];
    for (let t = 1; t <= wmask; t++) {
      if (dist[t] && !valueTaken(state, t)) cands.push(t);
    }
    if (cands.length) return { value: cands[Math.floor(state.rng() * cands.length)], tag: '' };
    // Re-roll seed if exhausted
    state.seedReg = pickColSeed(state, wmask);
    const dist2 = colReachableMap(state.colStage, state.seedReg, wmask);
    const cands2 = [];
    for (let t = 1; t <= wmask; t++) if (dist2[t] && !valueTaken(state, t)) cands2.push(t);
    return { value: cands2.length ? cands2[Math.floor(state.rng() * cands2.length)] : 1, tag: '' };
  }

  // Boss Byte: high bit-density juicy bounty
  if (opts.boss) {
    const lo = Math.max(15, Math.floor(tier.maxVal * 0.45));
    for (let a = 0; a < 40; a++) {
      const v = lo + Math.floor(state.rng() * (tier.maxVal - lo + 1));
      if (v > 0 && v <= 255 && !valueTaken(state, v) && popcount8(v) >= 3) {
        return { value: v, tag: 'BOSS' };
      }
    }
    return { value: Math.min(255, Math.max(15, tier.maxVal)), tag: 'BOSS' };
  }

  // Pull from queued mini-wave if available
  while (state.waveQueue.length) {
    const next = state.waveQueue.shift();
    if (!valueTaken(state, next.value)) return next;
  }

  // Clutch lifeline: if player is on last shield or low time, occasionally feed a clean 1-2 bit target
  const clutch = (state.mode === GAME_MODES.BLITZ && state.shields <= 1) ||
                 (state.mode === GAME_MODES.RUSH && state.timeLeftMs > 0 && state.timeLeftMs < 10000);
  if (opts.preferLowBits || (clutch && state.rng() < 0.35)) {
    for (let a = 0; a < 30; a++) {
      const b1 = Math.floor(state.rng() * tier.bits);
      const b2 = Math.floor(state.rng() * tier.bits);
      const v = ((1 << b1) | (state.rng() < 0.45 ? 0 : (1 << b2))) & tier.maxVal;
      if (v > 0 && !valueTaken(state, v)) return { value: v, tag: '' };
    }
  }

  // Hamming-1 Chain Director: 26% chance to spawn a value 1 bit flip away from an active packet
  // so skilled players can snap rapid double-kills!
  if (state.pops >= 3 && state.rng() < 0.26) {
    const active = state.packets.filter((p) => p.state === 'falling' && !p.boss);
    if (active.length) {
      const ref = active[Math.floor(state.rng() * active.length)];
      const flipBit = 1 << Math.floor(state.rng() * tier.bits);
      const v = (ref.value ^ flipBit) & tier.maxVal;
      if (v > 0 && v <= tier.maxVal && !valueTaken(state, v)) {
        return { value: v, tag: 'LINK' };
      }
    }
  }

  // Standard random value within tier range
  for (let a = 0; a < 48; a++) {
    const v = 1 + Math.floor(state.rng() * tier.maxVal);
    if (!valueTaken(state, v)) return { value: v, tag: '' };
  }
  for (let v = 1; v <= tier.maxVal; v++) if (!valueTaken(state, v)) return { value: v, tag: '' };
  return { value: 1, tag: '' };
}

export function spawnPacket(state, opts = {}) {
  const lane = opts.lane != null ? opts.lane : pickFreeLane(state);
  if (lane < 0 || state.packets[lane].state !== 'dead') return -1;

  const tier = getTierForPops(state.pops);
  const isBoss = !!opts.boss;
  const picked = pickPacketValue(state, tier, { boss: isBoss, preferLowBits: opts.preferLowBits });
  const p = state.packets[lane];
  p.state = 'falling';
  p.value = picked.value;
  p.y = opts.y != null ? opts.y : -42;
  p.speedMult = isBoss ? 0.74 : (0.92 + state.rng() * 0.16);
  p.spawnedAtMs = state.elapsedMs;
  p.lockLeftMs = 0;
  p.boss = isBoss;
  p.waveTag = picked.tag || '';
  p.seedVal = state.seedReg;

  pushEvent(state, { type: 'spawn', lane, value: p.value, boss: isBoss, tag: p.waveTag });
  return lane;
}

function firePacket(state, idx, { isChain = false, isEmp = false } = {}) {
  const p = state.packets[idx];
  if (!p || p.state !== 'falling') return false;
  p.state = 'locked';
  p.lockLeftMs = isChain ? 110 : MISSILE_MS;

  const prevReg = state.reg;
  if (!isChain && !isEmp) {
    state.reg = 0;
    state.x5Live = false;
  }

  pushEvent(state, {
    type: 'fire',
    lane: idx,
    value: p.value,
    y: p.y,
    boss: p.boss,
    isChain,
    isEmp,
    regCleared: prevReg,
  });
  return true;
}

function checkMatch(state) {
  if (state.over || state.paused || !state.running) return false;
  const targetVal = state.reg & 0xFF;
  if (targetVal === 0) return false;

  let hitIdx = -1;
  if (state.closestOnly) {
    const tgt = getTargetPacketIndex(state);
    if (tgt >= 0 && state.packets[tgt].value === targetVal) hitIdx = tgt;
  } else {
    // Prefer lowest falling packet with matching value
    let bestY = -9999;
    for (let i = 0; i < LANES; i++) {
      const p = state.packets[i];
      if (p.state === 'falling' && p.value === targetVal && p.y > bestY) {
        bestY = p.y;
        hitIdx = i;
      }
    }
  }

  if (hitIdx >= 0) {
    firePacket(state, hitIdx);
    return true;
  }
  return false;
}

function resolvePop(state, idx) {
  const p = state.packets[idx];
  const val = p.value;
  const popY = p.y;
  const wasBoss = p.boss;
  p.state = 'dead';
  p.boss = false;
  p.lockLeftMs = 0;

  // Compute kill speed
  const sinceLast = state.lastKillAtMs > 0 ? (state.elapsedMs - state.lastKillAtMs) : (state.elapsedMs - p.spawnedAtMs);
  const sinceSpawn = Math.max(120, state.elapsedMs - p.spawnedAtMs);
  const killMs = Math.max(150, Math.min(sinceLast, sinceSpawn));
  state.lastKillAtMs = state.elapsedMs;
  if (state.fastestKillMs === 0 || killMs < state.fastestKillMs) state.fastestKillMs = Math.round(killMs);
  state.ewmaSolveMs = Math.round(state.ewmaSolveMs * 0.72 + Math.min(5000, killMs) * 0.28);

  // Speed grade
  let speedGrade = 'CLEAN', speedMult = 1.0;
  if (killMs <= 1150)      { speedGrade = 'INSTANT'; speedMult = 2.5; }
  else if (killMs <= 1950) { speedGrade = 'BLAZING'; speedMult = 1.6; }
  else if (killMs <= 3000) { speedGrade = 'QUICK';   speedMult = 1.2; }

  // Precision check
  const bitsInVal = popcount8(val);
  const isPerfect = (state.inputMode === INPUT_MODES.KEYS && state.tapsThisKill > 0 && state.tapsThisKill === bitsInVal) ||
                    (state.inputMode === INPUT_MODES.COL && state.opsThisKill > 0 && state.opsThisKill <= 2);
  if (isPerfect) state.perfectKills++;

  // Clutch Save check
  const isClutch = popY >= DANGER_Y && state.mode !== GAME_MODES.ZEN;
  if (isClutch) {
    state.clutchSaves++;
    state.clutchSlowMs = Math.max(state.clutchSlowMs, 480);
  }

  // Combo & Multiplier
  state.pops++;
  state.combo++;
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  const mult = comboMultiplier(state.combo);
  state.comboMaxMs = comboWindowMs(state.combo);
  state.comboLeftMs = state.comboMaxMs;

  // Score calculation
  const feverMult = state.hyperLeftMs > 0 ? 2 : 1;
  const bossMult = wasBoss ? 5 : 1;
  const perfectMult = isPerfect ? 1.5 : 1.0;
  const clutchMult = isClutch ? 2.0 : 1.0;
  const basePts = 100 + bitsInVal * 25 + state.tier * 20;
  const gained = Math.round(basePts * speedMult * mult * feverMult * bossMult * perfectMult * clutchMult);
  state.score += gained;
  state.lastPopValue = val;
  state.tapsThisKill = 0;
  state.opsThisKill = 0;

  // Hitstop on dramatic kills
  if (wasBoss || isClutch || speedGrade === 'INSTANT') {
    state.hitstopMs = Math.max(state.hitstopMs, wasBoss ? 55 : 32);
  }

  // Tier progression check
  const nextTier = getTierForPops(state.pops);
  if (nextTier.index > state.tier) {
    state.tier = nextTier.index;
    pushEvent(state, { type: 'tier_up', tier: state.tier, name: nextTier.name });
  }

  // Hyperclock charging (when not already in Hyperclock)
  if (state.hyperLeftMs <= 0) {
    let charge = 13 + (speedGrade === 'INSTANT' ? 9 : speedGrade === 'BLAZING' ? 5 : 2);
    if (isPerfect) charge += 5;
    if (isClutch) charge += 14;
    if (wasBoss) charge += 38;
    state.hyper = Math.min(100, state.hyper + charge);
    if (state.hyper >= 100) {
      triggerHyperclock(state);
    }
  } else {
    // Active Hyperclock Overdrive perks: plasma pushback + Hamming-1 Chain-Lightning auto-zap!
    let pushed = 0;
    let chainLane = -1;
    for (let i = 0; i < LANES; i++) {
      const other = state.packets[i];
      if (other.state !== 'falling') continue;
      other.y = Math.max(-20, other.y - 165);
      pushed++;
      if (chainLane < 0 && !other.boss && popcount8(other.value ^ val) === 1) {
        chainLane = i;
      }
    }
    if (chainLane >= 0) {
      state.chainKills++;
      firePacket(state, chainLane, { isChain: true });
      pushEvent(state, { type: 'chain_arc', fromLane: idx, toLane: chainLane, value: state.packets[chainLane].value });
    } else if (pushed > 0) {
      pushEvent(state, { type: 'hyper_push', lane: idx });
    }
  }

  // Boss Byte rewards
  if (wasBoss) {
    state.bossesCrushed++;
    if (state.empCharges < state.maxEmpCharges) state.empCharges++;
    if (state.mode === GAME_MODES.BLITZ && state.shields < state.maxShields) state.shields++;
    if (state.mode === GAME_MODES.RUSH) state.timeLeftMs += 4000;
    for (const other of state.packets) {
      if (other.state === 'falling') other.y = Math.max(-20, other.y - 220);
    }
    pushEvent(state, { type: 'boss_clear', lane: idx, gained });
  }

  // Refresh Col-Ops seed on kill
  if (state.inputMode === INPUT_MODES.COL) {
    const wmask = getColWmask(state);
    state.seedReg = pickColSeed(state, wmask);
    state.maskReg = state.colStage === 4 ? 1 : 0;
    state.codeLog = [];
  }

  pushEvent(state, {
    type: 'pop',
    lane: idx,
    value: val,
    y: popY,
    gained,
    combo: state.combo,
    mult: mult * feverMult,
    killMs: Math.round(killMs),
    speedGrade,
    isPerfect,
    isClutch,
    wasBoss,
  });

  // Zero-Wait Board Clear Bonus!
  if (getActiveCount(state) === 0) {
    state.boardClears++;
    const bonus = 300 * mult * feverMult;
    state.score += bonus;
    if (state.hyperLeftMs <= 0) state.hyper = Math.min(100, state.hyper + 15);
    state.spawnCooldownMs = Math.min(state.spawnCooldownMs, 170);
    pushEvent(state, { type: 'board_clear', bonus });
  }

  // Schedule next Boss or Mini-Wave
  if (state.pops >= state.nextBossAt && !state.packets.some((q) => q.boss && q.state !== 'dead')) {
    state.nextBossAt = state.pops + 12;
    spawnPacket(state, { boss: true, y: -50 });
  } else {
    state.waveCooldownPops--;
    if (state.waveCooldownPops <= 0 && state.waveQueue.length === 0 && state.inputMode !== INPUT_MODES.COL) {
      state.waveCooldownPops = 8 + Math.floor(state.rng() * 4);
      queueMiniWave(state, getTierForPops(state.pops));
    }
  }
}

export function triggerHyperclock(state) {
  state.hyper = 100;
  state.hyperLeftMs = HYPER_DURATION_MS;
  state.hyperCount++;
  let shieldHealed = false;
  if (state.mode === GAME_MODES.BLITZ && state.shields < state.maxShields) {
    state.shields++;
    shieldHealed = true;
  }
  if (state.mode === GAME_MODES.RUSH) {
    state.timeLeftMs += 2500;
  }
  // Gentle shockwave pushback on ignition
  for (const p of state.packets) {
    if (p.state === 'falling') p.y = Math.max(-25, p.y - 160);
  }
  pushEvent(state, { type: 'hyper_start', durationMs: HYPER_DURATION_MS, shieldHealed });
}

export function triggerEmpPulse(state) {
  if (state.over || state.paused || !state.running || state.empCharges <= 0) return false;
  const tgt = getTargetPacketIndex(state);
  if (tgt < 0) return false;
  state.empCharges--;
  firePacket(state, tgt, { isEmp: true });
  for (let i = 0; i < LANES; i++) {
    if (i !== tgt && state.packets[i].state === 'falling') {
      state.packets[i].y = Math.max(-30, state.packets[i].y - 300);
    }
  }
  pushEvent(state, { type: 'emp_pulse', lane: tgt, remaining: state.empCharges });
  return true;
}

// ---------- Player Input Actions ----------
export function toggleBit(state, bit) {
  if (state.over || state.paused || !state.running) return false;
  if (bit < 0 || bit >= NBITS) return false;
  if (state.inputMode !== INPUT_MODES.KEYS) return false;
  const mask = getEnabledBitMask(state);
  if (!((mask >> bit) & 1)) {
    pushEvent(state, { type: 'reject', bit });
    return false;
  }
  state.reg ^= (1 << bit);
  const on = !!((state.reg >> bit) & 1);
  if (on) state.tapsThisKill++;
  pushEvent(state, { type: 'flip', bit, on, reg: state.reg });
  checkMatch(state);
  return true;
}

export function clearReg(state) {
  if (state.over || state.paused || !state.running) return false;
  if (state.reg === 0 && !state.x5Live) return false;
  state.reg = 0;
  state.x5Live = false;
  state.tapsThisKill = 0;
  state.opsThisKill = 0;
  state.codeLog = [];
  pushEvent(state, { type: 'clear' });
  return true;
}

export function applyRiscOp(state, opId) {
  if (state.over || state.paused || !state.running) return false;
  if (state.inputMode !== INPUT_MODES.RISC) return false;
  let r = state.reg & 0xFF;
  if (opId === 1) r = (r << 1) & 0xFF;
  else if (opId === 2) r = (r >>> 1) & 0xFF;
  else if (opId === 3) r = (r ^ 1) & 0xFF;
  else if (opId === 4) r = (r | 1) & 0xFF;
  else if (opId === 5) r = (r & 0xFE) & 0xFF;
  else if (opId === 6) r = (~r) & 0xFF;
  else if (opId === 7) r = (r + 1) & 0xFF;
  else if (opId === 8) r = 0;
  else return false;

  state.reg = r;
  state.opsThisKill++;
  const meta = RISC_OPS.find((o) => o.id === opId);
  if (meta) {
    state.codeLog.push(meta.asm);
    if (state.codeLog.length > 6) state.codeLog.shift();
  }
  pushEvent(state, { type: 'op', opId, reg: r, asm: meta ? meta.asm : '' });
  checkMatch(state);
  return true;
}

export function toggleColMaskBit(state, bit) {
  if (state.over || state.paused || !state.running) return false;
  if (state.inputMode !== INPUT_MODES.COL || state.colStage === 4) return false;
  if (bit < 0 || bit >= NBITS) return false;
  state.maskReg = (state.maskReg ^ (1 << bit)) & 0xFF;
  const instr = `li x7, ${state.isHex ? hex2(state.maskReg) : state.maskReg}`;
  if (state.codeLog.length && state.codeLog[state.codeLog.length - 1].startsWith('li x7, ')) {
    state.codeLog[state.codeLog.length - 1] = instr;
  } else {
    state.codeLog.push(instr);
    if (state.codeLog.length > 6) state.codeLog.shift();
  }
  pushEvent(state, { type: 'flip', bit, on: !!((state.maskReg >> bit) & 1), reg: state.maskReg });
  return true;
}

export function applyColOp(state, opBit) {
  if (state.over || state.paused || !state.running) return false;
  if (state.inputMode !== INPUT_MODES.COL) return false;
  const stageMeta = COL_STAGES[state.colStage] || COL_STAGES[0];
  if (!(stageMeta.ops & opBit)) return false;

  const src = state.x5Live ? state.reg : state.seedReg;
  const srcName = state.x5Live ? 'x5' : 'x6';
  let asm = '';
  if (opBit === MBO_SLLI) {
    state.maskReg = ((state.maskReg << 1) & 0xFF) || 1;
    asm = 'slli x7, x7, 1';
  } else if (opBit === MBO_SRLI) {
    state.maskReg = (state.maskReg >>> 1) || 1;
    asm = 'srli x7, x7, 1';
  } else if (opBit === MBO_AND) {
    state.reg = (src & state.maskReg) & 0xFF;
    state.x5Live = true;
    asm = `and x5, ${srcName}, x7`;
  } else if (opBit === MBO_OR) {
    state.reg = (src | state.maskReg) & 0xFF;
    state.x5Live = true;
    asm = `or x5, ${srcName}, x7`;
  } else if (opBit === MBO_XOR) {
    state.reg = (src ^ state.maskReg) & 0xFF;
    state.x5Live = true;
    asm = `xor x5, ${srcName}, x7`;
  } else {
    return false;
  }
  state.opsThisKill++;
  state.codeLog.push(asm);
  if (state.codeLog.length > 6) state.codeLog.shift();
  pushEvent(state, { type: 'op', opId: opBit, reg: state.reg, asm });
  checkMatch(state);
  return true;
}

// ---------- Main Simulation Tick ----------
export function tickBlitz(state, rawDtMs) {
  if (!state.running || state.paused || state.over) return;
  const dtMs = Math.max(0, Math.min(MAX_DT_MS, rawDtMs));
  if (dtMs <= 0) return;

  // Brief impact hitstop for punchy feel
  if (state.hitstopMs > 0) {
    state.hitstopMs = Math.max(0, state.hitstopMs - dtMs);
    return;
  }

  state.elapsedMs += dtMs;

  // 60s Rush countdown
  if (state.mode === GAME_MODES.RUSH) {
    state.timeLeftMs = Math.max(0, state.timeLeftMs - dtMs);
    if (state.timeLeftMs <= 0) {
      state.over = true;
      state.running = false;
      state.overReason = 'TIME UP!';
      pushEvent(state, { type: 'game_over', reason: 'TIME UP!', score: state.score });
      return;
    }
  }

  // Hyperclock countdown
  if (state.hyperLeftMs > 0) {
    state.hyperLeftMs = Math.max(0, state.hyperLeftMs - dtMs);
    state.hyper = Math.round((state.hyperLeftMs / HYPER_DURATION_MS) * 100);
    if (state.hyperLeftMs <= 0) {
      state.hyper = 0;
      pushEvent(state, { type: 'hyper_end' });
    }
  }

  // Clutch bullet-time decay
  if (state.clutchSlowMs > 0) {
    state.clutchSlowMs = Math.max(0, state.clutchSlowMs - dtMs);
  }

  // Combo decay (runs at 0.45x speed during Hyperclock!)
  if (state.combo > 0) {
    const comboDrain = state.hyperLeftMs > 0 ? dtMs * 0.45 : dtMs;
    state.comboLeftMs -= comboDrain;
    if (state.comboLeftMs <= 0) {
      const lost = state.combo;
      state.combo = 0;
      state.comboLeftMs = 0;
      pushEvent(state, { type: 'combo_break', lost });
    }
  }

  // Compute effective fall speed (Dynamic Flow Director!)
  const tier = getTierForPops(state.pops);
  const dtSec = dtMs / 1000;
  let timeScale = 1.0;
  if (state.hyperLeftMs > 0) timeScale *= 0.42;        // Bullet-Time slow-mo!
  else if (state.clutchSlowMs > 0) timeScale *= 0.55;  // Clutch save slow-mo
  if (state.mode === GAME_MODES.ZEN) timeScale *= 0.45;
  if (state.mode === GAME_MODES.BLITZ && state.shields <= 1) timeScale *= 0.88; // subtle lifeline

  // Flow Boost: reward blazing players with faster cadence so they never starve for targets
  const flowBoost = (state.ewmaSolveMs < 1350 && state.combo >= 4)
    ? Math.min(1.26, 1.0 + (1350 - state.ewmaSolveMs) / 2800)
    : 1.0;

  // Advance packets
  for (let i = 0; i < LANES; i++) {
    const p = state.packets[i];
    if (p.state === 'locked') {
      p.lockLeftMs -= dtMs;
      if (p.lockLeftMs <= 0) resolvePop(state, i);
      continue;
    }
    if (p.state !== 'falling') continue;

    const dy = tier.speed * p.speedMult * timeScale * dtSec;
    p.y += dy;

    if (state.mode === GAME_MODES.ZEN) {
      if (p.y > 820) p.y = 820;
      continue;
    }

    if (p.y >= FIELD_H) {
      handleBreach(state, i);
      if (state.over) return;
    }
  }

  // Smart Spawner
  const activeCount = getActiveCount(state);
  const desiredMax = Math.min(LANES, tier.maxActive + (state.hyperLeftMs > 0 ? 1 : 0));
  state.spawnCooldownMs -= dtMs * flowBoost;
  if (activeCount < desiredMax && (state.spawnCooldownMs <= 0 || activeCount === 0)) {
    const lane = spawnPacket(state);
    if (lane >= 0) {
      state.spawnCooldownMs = tier.spawnMs / flowBoost;
    }
  }
}

function handleBreach(state, laneIdx) {
  const p = state.packets[laneIdx];
  const hitVal = p.value;
  p.state = 'dead';
  p.boss = false;

  // Break combo
  state.combo = 0;
  state.comboLeftMs = 0;

  if (state.mode === GAME_MODES.RUSH) {
    // 60s Rush: time penalty + EMP pushback instead of sudden death
    state.timeLeftMs = Math.max(0, state.timeLeftMs - 3500);
    for (const other of state.packets) {
      if (other.state === 'falling') other.y = Math.max(-20, other.y - 320);
    }
    pushEvent(state, { type: 'shield_hit', lane: laneIdx, value: hitVal, shieldsLeft: state.shields, timePenaltyMs: 3500 });
    if (state.timeLeftMs <= 0) {
      state.over = true;
      state.running = false;
      state.overReason = 'TIME UP!';
      pushEvent(state, { type: 'game_over', reason: 'TIME UP!', score: state.score, lastHit: hitVal });
    }
    return;
  }

  // Blitz Mode: 3-Shield Mercy + EMP Knockback
  state.shields = Math.max(0, state.shields - 1);
  if (state.shields > 0) {
    for (const other of state.packets) {
      if (other.state === 'falling') other.y = Math.max(-25, other.y - 360);
    }
    state.hitstopMs = 55;
    pushEvent(state, { type: 'shield_hit', lane: laneIdx, value: hitVal, shieldsLeft: state.shields });
  } else {
    state.over = true;
    state.running = false;
    state.overReason = `BYTE ${state.isHex ? hex2(hitVal) : hitVal} BREACHED CPU!`;
    pushEvent(state, { type: 'game_over', reason: state.overReason, score: state.score, lastHit: hitVal });
  }
}
