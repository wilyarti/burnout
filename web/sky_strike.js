/* BURNOUT: BITS CRUSH — SKY STRIKE (Mode 5)
 * Deimos Rising / Skies of Chaos inspired vertical Morse arcade shoot-'em-up.
 * - Left hand (WASD / Arrows / Touch-Drag) flies & dodges; auto-weave assists one-handed/straight-key play.
 * - Right hand (Morse DIT/DAH paddles, Z/X, ./-, J/K, or Straight Key) locks & fires homing bolts and air-to-ground bombs.
 * - Air interceptors = 1 letter; Armored ground turrets/bunkers = 3-4 letter callsigns; Bosses = destructible hardpoints.
 * - Radio Brevity Codes anytime mid-fight: SOS (shield + bullet clear), EMP (stun + clear), FOX (wingman airstrike).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

const MORSE_TO_CHAR = {
  '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E',
  '..-.': 'F', '--.': 'G', '....': 'H', '..': 'I', '.---': 'J',
  '-.-': 'K', '.-..': 'L', '--': 'M', '-.': 'N', '---': 'O',
  '.--.': 'P', '--.-': 'Q', '.-.': 'R', '...': 'S', '-': 'T',
  '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X', '-.--': 'Y',
  '--..': 'Z',
};

import {
  recordMorseObservation, getCrossGameDifficulty, getMorseLetterStats,
  recordLevelUnlock, markGameCompleted,
} from './bayes_engine.js?v=20261226.300';

const CHAR_TO_MORSE = {};
for (const [code, ch] of Object.entries(MORSE_TO_CHAR)) CHAR_TO_MORSE[ch] = code;

// Progressive Koch-friendly letter pool unlocked by wave
const LETTER_POOL = 'ETANIMSORKDUGWHVFLPBQCYZXJ';
const EASY_GROUND_WORDS = ['AT', 'AN', 'IN', 'ON', 'TO', 'IT', 'AM', 'NO'];
const ARM_CODES = ['E', 'T', 'A', 'N', 'I', 'M'];

export const SKY_HANGAR_CATALOG = {
  planes: [
    { id: 'viper',     name: 'VIPER-1',      cost: 0,     desc: 'Balanced starter interceptor',       sprite: 'assets/sky_planes/viper.png',     col: 0, row: 1, speedMult: 1.00, shieldBonus: 0, fireMult: 1.00, bombDmg: 1 },
    { id: 'sparrow',   name: 'SPARROW-X',    cost: 450,   desc: '+18% speed · +12% fire rate',        sprite: 'assets/sky_planes/sparrow.png',   col: 0, row: 2, speedMult: 1.18, shieldBonus: 0, fireMult: 1.12, bombDmg: 1 },
    { id: 'falcon',    name: 'FALCON-9',     cost: 1200,  desc: '+1 shield · +0.5 bomb dmg',          sprite: 'assets/sky_planes/falcon.png',    col: 0, row: 0, speedMult: 1.08, shieldBonus: 1, fireMult: 1.10, bombDmg: 1.5 },
    { id: 'valkyrie',  name: 'VALKYRIE',     cost: 2800,  desc: '+2 shields · +25% fire rate',        sprite: 'assets/sky_planes/valkyrie.png',  col: 2, row: 2, speedMult: 1.12, shieldBonus: 2, fireMult: 1.25, bombDmg: 1.5 },
    { id: 'hyperion',  name: 'HYPERION',     cost: 5500,  desc: '+2 shields · +40% ROF · 2× dmg',     sprite: 'assets/sky_planes/hyperion.png',  col: 3, row: 0, speedMult: 1.24, shieldBonus: 2, fireMult: 1.40, bombDmg: 2 },
    { id: 'spectre',   name: 'SPECTRE-7',    cost: 9500,  desc: '+3 shields · +45% ROF · 2.5× dmg',   sprite: 'assets/sky_planes/spectre.png',   col: 3, row: 0, speedMult: 1.22, shieldBonus: 3, fireMult: 1.45, bombDmg: 2.5 },
    { id: 'seraphim',  name: 'SERAPHIM',     cost: 16000, desc: '+3 shields · +28% spd · 3× dmg',     sprite: 'assets/sky_planes/seraphim.png',  col: 3, row: 0, speedMult: 1.28, shieldBonus: 3, fireMult: 1.55, bombDmg: 3 },
    { id: 'leviathan', name: 'LEVIATHAN',    cost: 28000, desc: '+4 shields · heavy gunship · 3.5×',  sprite: 'assets/sky_planes/leviathan.png', col: 3, row: 0, speedMult: 1.16, shieldBonus: 4, fireMult: 1.50, bombDmg: 3.5 },
    { id: 'archon',    name: 'ARCHON-OMEGA', cost: 50000, desc: '+5 shields · +70% ROF · 4× apex',    sprite: 'assets/sky_planes/archon.png',    col: 3, row: 0, speedMult: 1.32, shieldBonus: 5, fireMult: 1.70, bombDmg: 4 },
  ],
  skills: [
    // ARMOUR & SURVIVAL
    { id: 'shields',      branch: 'ARMOUR', tier: 1, icon: '🛡️', name: 'Reinforced Hull',  desc: '+1 Max Shield per rank',                                              costs: [80, 200, 420, 800] },
    { id: 'invuln',       branch: 'ARMOUR', tier: 1, icon: '✨', name: 'Phase Plating',    desc: '+0.5s invulnerability after taking a hit',                            costs: [90, 240, 520] },
    { id: 'lives',        branch: 'ARMOUR', tier: 2, icon: '❤️', name: 'Backup Airframe',  desc: '+1 Extra Life (auto-revive + bullet clear)',                          costs: [320, 880, 2200], req: { id: 'shields', rank: 1 } },
    { id: 'shield_regen', branch: 'ARMOUR', tier: 3, capstone: true, icon: '🔋', name: 'Shield Capacitor', desc: 'Auto-recharges +1 shield every 2 waves (R1) / every wave & boss (R2)', costs: [1400, 3600], req: { id: 'shields', rank: 2 } },

    // GUN & ORDNANCE
    { id: 'fire_rate',    branch: 'GUN',    tier: 1, icon: '⚡', name: 'Rapid Loader',     desc: '+18% ground bomb fire rate per rank',                                 costs: [85, 220, 460, 900] },
    { id: 'bomb_dmg',     branch: 'GUN',    tier: 1, icon: '💣', name: 'Heavy Ordnance',   desc: '+1 ground bomb damage per rank',                                      costs: [110, 280, 620, 1200] },
    { id: 'spread',       branch: 'GUN',    tier: 2, icon: '🚀', name: 'Multi-Pod Rack',   desc: 'Twin (R1) / Triple (R2) ground bombs per salvo',                      costs: [380, 1100], req: { id: 'fire_rate', rank: 1 } },
    { id: 'chain_arc',    branch: 'GUN',    tier: 3, capstone: true, icon: '🌩️', name: 'Chain Arc',        desc: 'Morse air kills arc plasma lightning to 1 (R1) / 2 (R2) nearby foes', costs: [1600, 4200], req: { id: 'bomb_dmg', rank: 2 } },

    // DRONES & DEFENCE
    { id: 'wingman',      branch: 'DRONES', tier: 1, sprite: 'assets/sky_planes/wingman.png', name: 'Escort Drones',       desc: '1 (R1) / 2 (R2) orbiting wingman drones that auto-fire plasma',       costs: [280, 950] },
    { id: 'missiles',     branch: 'DRONES', tier: 2, sprite: 'assets/sky_planes/missile.png', name: 'Micro-Missiles',      desc: 'Fires curving homing missiles every 3.8s / 2.6s / 1.8s',              costs: [450, 1150, 2600], req: { id: 'wingman', rank: 1 } },
    { id: 'point_def',    branch: 'DRONES', tier: 2, icon: '🎯', name: 'Point-Defense',    desc: 'Auto-laser zaps 1 incoming bullet every 4.2s / 2.8s / 1.7s',          costs: [420, 1050, 2400], req: { id: 'wingman', rank: 1 } },
    { id: 'bullet_slow',  branch: 'DRONES', tier: 3, capstone: true, icon: '⏱️', name: 'Chrono Field',     desc: 'Cyan aura slows nearby enemy bullets by 32% (R1) / 48% (R2)',          costs: [1800, 4600], req: { id: 'point_def', rank: 1 } },

    // COMMS & FLIGHT
    { id: 'afterburner',  branch: 'COMMS',  tier: 1, icon: '🔥', name: 'Afterburner',      desc: '+12% flight speed & tighter dodge hitbox per rank',                   costs: [100, 260, 560] },
    { id: 'fever_core',   branch: 'COMMS',  tier: 1, icon: '🪙', name: 'Fever Reactor',    desc: '+20% Fever gain & Fever converts enemy bullets into bonus coins',     costs: [160, 420, 980] },
    { id: 'signal_buf',   branch: 'COMMS',  tier: 2, icon: '📡', name: 'Signal Buffer',    desc: '+1.2s/rank combo timer & protects combo on 1st hull hit per wave',    costs: [480, 1350], req: { id: 'fever_core', rank: 1 } },
    { id: 'orbital_arc',  branch: 'COMMS',  tier: 3, capstone: true, icon: '🛰️', name: 'Orbital Beam (ARC)', desc: 'Unlocks "ARC" Morse brevity code: sweeping orbital laser column',   costs: [2200, 5400], req: { id: 'signal_buf', rank: 1 } },
  ],
  skins: [
    { id: 'default', name: 'Factory',        cost: 0,   color: '',        desc: 'Clean hull, no aura' },
    { id: 'fire',    name: '🔥 Inferno Aura', cost: 180, color: '#f97316', desc: 'Flickering orange & red animated fire particles' },
    { id: 'void',    name: '🕳️ Void Warp',    cost: 450, color: '#a855f7', desc: 'Dark & light purple particles + gravity warp ring' },
    { id: 'emerald', name: '☠️ Toxic Venom',  cost: 200, color: '#4ade80', desc: 'Billowing dark/neon green toxic gas & spores' },
    { id: 'cobalt',  name: '⚡ Plasma Storm', cost: 140, color: '#38bdf8', desc: 'Crackling electric cyan arcs around the wings' },
    { id: 'crimson', name: '🩸 Crimson Nova', cost: 160, color: '#f43f5e', desc: 'Swirling ruby plasma petals & hot embers' },
    { id: 'solar',   name: '☀️ Solar Corona', cost: 320, color: '#facc15', desc: 'Radiant golden corona rays & starlight sparks' },
  ],
  killEffects: [
    { id: 'none',      name: 'Standard Blast',   cost: 0,   color: '#94a3b8', desc: 'Classic arcade explosion' },
    { id: 'poison',    name: '☠️ Poison Gas',     cost: 240, color: '#4ade80', desc: 'Puffy dark/light green gas cloud + glowing bloom skull' },
    { id: 'sky_laser', name: '🔥 Sky Laser',      cost: 340, color: '#f97316', desc: 'Orbital laser beam strikes from the sky + fire burst' },
    { id: 'void',      name: '🕳️ The Void',       cost: 480, color: '#a855f7', desc: 'Spinning black hole warps space, then collapses' },
    { id: 'lightning', name: '⚡ Plasma Strike',  cost: 380, color: '#38bdf8', desc: 'High-voltage sky lightning bolt & shockwave' },
    { id: 'nova',      name: '🌟 Solar Nova',     cost: 520, color: '#facc15', desc: 'Blinding golden starburst & expanding corona' },
  ],
  trails: [
    { id: 'none',    name: 'Standard Ion',   cost: 0,   colors: ['#38bdf8'] },
    { id: 'cyan',    name: 'Cyan Afterburn', cost: 90,  colors: ['#22d3ee', '#e0f2fe'] },
    { id: 'flame',   name: 'Solar Flare',    cost: 140, colors: ['#fb923c', '#facc15'] },
    { id: 'plasma',  name: 'Plasma Pink',    cost: 220, colors: ['#f472b6', '#c084fc'] },
    { id: 'rainbow', name: 'Prism Drive',    cost: 420, colors: ['#38bdf8', '#4ade80', '#facc15', '#f472b6', '#c084fc'] },
  ],
  tags: [
    { id: 'none',    name: 'None',       cost: 0,   label: '',           color: '#e2e8f0' },
    { id: 'rookie',  name: 'Callsign',   cost: 60,  label: '[PILOT]',    color: '#38bdf8' },
    { id: 'ace',     name: 'Ace Star',   cost: 180, label: '★ ACE',      color: '#facc15' },
    { id: 'volt',    name: 'Volt',       cost: 240, label: '⚡ VOLT',    color: '#c084fc' },
    { id: 'phoenix', name: 'Phoenix',    cost: 360, label: '🔥 PHOENIX', color: '#fb923c' },
    { id: 'apex',    name: 'Apex Crown', cost: 550, label: '👑 APEX',    color: '#fde047' },
  ],
};

function defaultHangar() {
  return {
    ownedPlanes: ['viper'],
    plane: 'viper',
    skills: {
      shields: 0, invuln: 0, lives: 0, shield_regen: 0,
      fire_rate: 0, bomb_dmg: 0, spread: 0, chain_arc: 0,
      wingman: 0, missiles: 0, point_def: 0, bullet_slow: 0,
      afterburner: 0, fever_core: 0, signal_buf: 0, orbital_arc: 0,
    },
    ownedSkins: ['default'],
    skin: 'default',
    ownedTrails: ['none'],
    trail: 'none',
    ownedTags: ['none'],
    tag: 'none',
    ownedKillEffects: ['none'],
    killEffect: 'none',
  };
}
const BKT_STORAGE_KEY = 'burnout_sky_bkt_v1';
const BKT_INIT = 0.20;
const BKT_LEARN = 0.22;
const BKT_SLIP = 0.10;
const BKT_GUESS = 0.15;
const BKT_MASTERY = 0.92;
const GROUND_WORDS = ['SAM', 'RAD', 'GUN', 'AAK', 'BKR', 'HEX', 'TANK', 'BASE', 'FUEL', 'CORE', 'SILO', 'NODE'];
const BOSS_CORE_WORDS = ['CORE', 'NOVA', 'FLUX', 'APEX', 'ZEUS', 'IRON'];
const BREVITY_CODES = ['SOS', 'EMP', 'FOX', 'ARC'];
const BOSS_PERK_POOL = [
  { id: 'overclock',   icon: '⚡', title: 'OVERCLOCK',     desc: '+25% Bomb ROF & +15% Speed',       color: '#38bdf8' },
  { id: 'drone_salvo', icon: '🛸', title: 'DRONE SALVO',   desc: '+1 Escort Drone & Faster Missiles', color: '#22d3ee' },
  { id: 'aegis_patch', icon: '🛡️', title: 'AEGIS PATCH',   desc: 'Full Shields & +1 Max Shield',      color: '#4ade80' },
  { id: 'arc_surge',   icon: '🌩️', title: 'ARC SURGE',     desc: '+1 Chain Arc & +25% Fever Gain',    color: '#c084fc' },
  { id: 'chrono_plus', icon: '⏱️', title: 'CHRONO PULSE',  desc: '5s Freeze + Wider Slow Aura',       color: '#60a5fa' },
  { id: 'coin_magnet', icon: '🪙', title: 'SALVAGE SURGE', desc: '+40% Run Coins & +50 Instant',      color: '#facc15' },
];

const BIOMES = [
  { name: 'DEIMOS CANYON', bg: '#2b1312', ridge: '#4a1d17', cliff: '#6b2a1e', accent: '#ff7b47', water: false },
  { name: 'ORBITAL DECK',  bg: '#111827', ridge: '#1e293b', cliff: '#334155', accent: '#38bdf8', water: false },
  { name: 'COBALT ATOLL',  bg: '#0c2c4d', ridge: '#134e6f', cliff: '#1e7a56', accent: '#4ade80', water: true },
  { name: 'MAGMA FOUNDRY', bg: '#1c0f13', ridge: '#3b151e', cliff: '#5c1d24', accent: '#facc15', water: false },
];

export function createSkyStrikeEngine(hooks = {}) {
  const sfx = hooks.sfx || {};
  const onScoreEvent = hooks.onScoreEvent || (() => {});
  const onGameOver = hooks.onGameOver || (() => {});
  const onClear = hooks.onClear || (() => {});
  const getControlHint = hooks.getControlHint || (() => 'FLY: WASD / DRAG');
  const onSkySync = hooks.onSkySync || (() => {});
  const SQUAD_COLORS = ['#22d3ee', '#4ade80', '#facc15', '#c084fc', '#fb923c', '#f472b6'];
  function peerColor(id) {
    let h = 0;
    const s = String(id || '');
    for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) | 0;
    return SQUAD_COLORS[Math.abs(h) % SQUAD_COLORS.length];
  }

  const state = {
    phase: 0, // 0=TITLE, 1=PLAYING, 2=PAUSED, 3=OVER
    w: 640,
    h: 520,
    timeMs: 0,
    scrollY: 0,
    wave: 1,
    waveClears: 0,
    waveTarget: 10,
    score: 0,
    runCoins: 0,
    shields: 3,
    maxShields: 3,
    lives: 1,
    maxLives: 1,
    hangar: defaultHangar(),
    trailAccumMs: 0,
    combo: 0,
    maxCombo: 0,
    comboMs: 0,
    comboMaxMs: 4800,
    weaponTier: 1, // 1..4
    fever: 0,
    feverMs: 0,
    freezeMs: 0,
    bossesBeaten: 0,
    fastestMs: 99999,
    shakeMs: 0,
    shakeMag: 0,
    flashMs: 0,
    bannerText: '',
    bannerColor: '#38bdf8',
    bannerUntil: 0,

    // Player fighter
    px: 320,
    py: 420,
    pvx: 0,
    pvy: 0,
    bank: 0, // -1..1 visual roll
    invulnMs: 0,
    respawnMs: 0,
    autoGunTimer: 0,
    dragActive: false,
    dragX: 320,
    dragY: 420,
    tiltActive: false,
    tiltX: 0,
    tiltY: 0,
    keys: { up: false, down: false, left: false, right: false },

    // Morse input & brevity tracker
    morseBuf: '',
    morseTimeoutMs: 0,
    morseTimeoutMaxMs: 650,
    recentChars: '',
    recentCharsMs: 0,
    speedIdx: 1, // 0=slow, 1=med, 2=fast

    // Entities
    enemies: [],     // air fighters & ground turrets
    boss: null,      // active multi-part dreadnought
    bullets: [],     // player homing bolts & bombs
    eBullets: [],    // enemy plasma shots
    particles: [],
    rings: [],
    killFx: [],
    floaters: [],
    wingmen: [],     // FOX airstrike allied jets
    escortDrones: [], // Orbiting Wingman drones
    droneFireCd: 0,
    missiles: [],    // Curving homing micro-missiles
    missileCd: 0,
    pdCd: 0,
    pdBeams: [],     // Point-defense laser flashes
    arcBolts: [],    // Chain Arc plasma lightning
    orbitalBeam: null, // Active ARC orbital laser column
    comboShieldUsed: false,
    runPerks: { overclock: 0, drone_salvo: 0, arc_surge: 0, chrono_plus: 0, coin_magnet: 0 },
    perkDraft: null, // { choices: [...], rects: [...] }
    terrainProps: [],
    groundGunArmed: false,
    groundGunArmCode: 'AT',
    groundGunArmMatched: 0,
    groundGunCd: 0,
    bombKeyHeld: false,
    groundGunPillRect: null,
    groundAlertRect: null,
    bombs: [],
    mapPaused: false,
    spawnTimerMs: 900,
    groundTimerMs: 5200,
    nextId: 1,
    rng: 0x51F15EED,
    bkt: {
      pKnow: {},       // letter -> posterior P(know) in [0.05..0.99]
      unlocked: 4,     // starts at 4 (E, T, A, N) and expands dynamically via BKT
      flow: 0.25,      // live Bayesian skill/intensity index [0.0 .. 1.6]
      masteredCount: 0,
      lastSaveMs: 0,
    },
    mp: {
      enabled: false,
      isHost: true,
      hostAlive: true,
      selfId: '',
      peers: new Map(),
      worldSyncMs: 0,
      wingSyncMs: 0,
    },
  };

  function rand() {
    let x = state.rng | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    state.rng = x >>> 0;
    return (state.rng >>> 0) / 4294967296;
  }

  function speedCommitMs() {
    return state.speedIdx === 0 ? 1050 : (state.speedIdx === 2 ? 480 : 780);
  }

  function getNeededChars() {
    const needed = new Set();
    const hasGround = state.enemies.some((e) => e.kind === 'ground');
    if (hasGround && !state.groundGunArmed) {
      const ch = state.groundGunArmCode[state.groundGunArmMatched];
      if (ch) needed.add(ch);
    }
    for (const e of state.enemies) {
      if (e.kind === 'air') {
        needed.add(e.code);
      } else if (state.groundGunArmed) {
        const ch = e.code[e.matched];
        if (ch) needed.add(ch);
      }
    }
    if (state.boss) {
      const wingsAlive = state.boss.parts.some((pt) => pt.id !== 'core' && pt.alive);
      for (const pt of state.boss.parts) {
        if (!pt.alive) continue;
        if (pt.id === 'core' && wingsAlive) continue;
        const ch = pt.code[pt.matched];
        if (ch) needed.add(ch);
      }
    }
    return needed;
  }

  function adaptiveCommitMs(buf) {
    const base = speedCommitMs();
    if (!buf) return base;
    // Check if any Morse code in the dictionary extends this buffer
    let anyDictExt = false;
    for (const code of Object.keys(MORSE_TO_CHAR)) {
      if (code.length > buf.length && code.startsWith(buf)) {
        anyDictExt = true;
        break;
      }
    }
    if (!anyDictExt) return Math.max(240, Math.round(base * 0.55));

    const curCh = MORSE_TO_CHAR[buf] || '';
    const needed = getNeededChars();
    let anyActiveExt = false;
    if (needed.size > 0) {
      for (const ch of needed) {
        const code = CHAR_TO_MORSE[ch];
        if (code && code.length > buf.length && code.startsWith(buf)) {
          anyActiveExt = true;
          break;
        }
      }
    }

    // Relaxed adaptive window: snappier on unambiguous/short codes without cutting off mid-key
    if (curCh && needed.has(curCh) && !anyActiveExt) {
      return Math.max(280, Math.round(base * 0.62));
    }
    if (curCh && needed.has(curCh)) {
      const mult = buf.length === 1 ? 0.78 : (buf.length === 2 ? 0.82 : 0.86);
      return Math.max(320, Math.round(base * mult));
    }
    if (curCh && !anyActiveExt && buf.length >= 2) {
      return Math.max(300, Math.round(base * 0.72));
    }
    return base;
  }

  function setBanner(text, color = '#38bdf8', durMs = 2000) {
    state.bannerText = text;
    state.bannerColor = color;
    state.bannerUntil = state.timeMs + durMs;
  }

  function addExplosion(x, y, color, count = 18, radius = 58) {
    state.rings.push({ x, y, r: 6, maxR: radius, life: 360, maxLife: 360, color });
    const room = Math.max(0, 260 - state.particles.length);
    const n = Math.min(count, room);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const sp = 45 + rand() * 210;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 260 + rand() * 340,
        maxLife: 600,
        size: 2 + rand() * 4.5,
        color,
      });
    }
  }

  function spawnKillEffect(x, y, scale = 1.0) {
    const kind = state.hangar?.killEffect || 'none';
    if (!kind || kind === 'none') return;
    if (state.killFx.length >= 12) state.killFx.shift();
    const dur = kind === 'void' ? 1150 : kind === 'poison' ? 1250 : kind === 'sky_laser' ? 720 : 780;
    const puffs = [];
    if (kind === 'poison') {
      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2 + rand() * 0.4;
        const dist = (8 + rand() * 26) * scale;
        puffs.push({
          ox: Math.cos(ang) * dist,
          oy: Math.sin(ang) * dist,
          r: (16 + rand() * 18) * scale,
          light: i % 2 === 0,
          phase: rand() * Math.PI * 2,
        });
      }
    } else if (kind === 'void') {
      for (let i = 0; i < 16; i++) {
        puffs.push({
          ang: rand() * Math.PI * 2,
          dist: (28 + rand() * 42) * scale,
          speed: 2.8 + rand() * 3.2,
          size: 1.8 + rand() * 2.4,
          light: i % 3 === 0,
        });
      }
    } else if (kind === 'sky_laser') {
      const fireCols = ['#fde047', '#fb923c', '#f97316', '#ef4444'];
      const room = Math.max(0, 260 - state.particles.length);
      for (let i = 0; i < Math.min(20, room); i++) {
        const a = rand() * Math.PI * 2;
        const sp = 55 + rand() * 220;
        state.particles.push({
          x: x + (rand() - 0.5) * 14,
          y: y + (rand() - 0.5) * 14,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 35,
          life: 320 + rand() * 380,
          maxLife: 700,
          size: 2.5 + rand() * 4.5,
          color: fireCols[i % fireCols.length],
        });
      }
    } else if (kind === 'lightning') {
      for (let b = 0; b < 3; b++) {
        const segs = [];
        let bx = x + (b - 1) * 16;
        for (let s = 0; s <= 7; s++) {
          const frac = s / 7;
          const sy = frac * y;
          const sx = frac < 1 ? bx + (rand() - 0.5) * 28 : x;
          segs.push([sx, sy]);
        }
        puffs.push(segs);
      }
    }
    state.killFx.push({ kind, x, y, scale, life: dur, maxLife: dur, seed: rand() * 100, puffs });
  }

  function addFloater(x, y, text, color = '#fde047') {
    state.floaters.push({ x, y, text, color, life: 950, maxLife: 950 });
  }


  // --- 16-bit Retro Pixel-Art Scrolling Tile-Map Texture Cache ---
  const BAYER_4X4 = [
    [0,  8,  2,  10],
    [12, 4,  14, 6],
    [3,  11, 1,  9],
    [15, 7,  13, 5],
  ];
  const terrainTileCache = new Map();

  // --- Kenney Pixel Shmup (CC0) Sprite Sheet Loader ---
  const kenneyTiles = new Image();
  const kenneyShips = new Image();
  let kenneyTilesReady = false;
  let kenneyShipsReady = false;
  const customPlaneImgs = new Map();
  const customSkySprites = new Map();
  const SKY_SPRITE_URLS = {
    turret:         './assets/sky_planes/turret.png?v=20261224.282',
    enemy_air:      './assets/sky_planes/enemy_air.png?v=20261224.282',
    boss:           './assets/sky_planes/boss.png?v=20261224.282',
    bomb:           './assets/sky_planes/bomb.png?v=20261224.282',
    exhaust:        './assets/sky_planes/exhaust.png?v=20261224.282',
    terrain_canyon: './assets/sky_planes/terrain_canyon.png?v=20261224.282',
    terrain_atoll:  './assets/sky_planes/terrain_atoll.png?v=20261224.282',
    wingman:        './assets/sky_planes/wingman.png?v=20261225.288',
    missile:        './assets/sky_planes/missile.png?v=20261225.288',
  };
  if (typeof Image !== 'undefined') {
    for (const pl of SKY_HANGAR_CATALOG.planes) {
      if (!pl.sprite) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = pl.sprite + '?v=20261224.282';
      customPlaneImgs.set(pl.id, img);
    }
    for (const [key, url] of Object.entries(SKY_SPRITE_URLS)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      customSkySprites.set(key, img);
    }
  }
  function getCustomSprite(key) {
    const img = customSkySprites.get(key);
    return (img && img.complete && img.naturalWidth > 0) ? img : null;
  }
  function drawExhaustPlume(ctx, x, y, w, h, flipY = false, alpha = 0.9) {
    const ex = getCustomSprite('exhaust');
    if (!ex) return;
    const flick = 0.86 + Math.sin(state.timeMs * 0.048 + x * 0.13) * 0.18;
    const dw = w * (0.94 + Math.cos(state.timeMs * 0.037 + y * 0.11) * 0.08);
    const dh = h * flick;
    ctx.save();
    ctx.translate(x, y);
    if (flipY) ctx.scale(1, -1);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ex, -dw * 0.5, 0, dw, dh);
    ctx.restore();
  }
  function drawCustomPlane(ctx, planeId, x, y, size, bank = 0) {
    const img = customPlaneImgs.get(planeId);
    if (!img || !img.complete || !img.naturalWidth) return false;
    ctx.save();
    ctx.translate(x, y);
    // Soft ground shadow offset
    ctx.save();
    ctx.translate(10, 14);
    ctx.globalAlpha = 0.24;
    ctx.rotate(bank * 0.22);
    ctx.scale(0.72, 0.72);
    ctx.filter = 'brightness(0)';
    ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
    ctx.restore();
    // Crisp 16-bit ship with slight banking roll
    ctx.rotate(bank * 0.22);
    ctx.scale(1 - Math.abs(bank) * 0.14, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
    ctx.restore();
    return true;
  }
  const kenneyMapCache = new Map();
  kenneyTiles.onload = () => { kenneyTilesReady = true; kenneyMapCache.clear(); };
  kenneyShips.onload = () => { kenneyShipsReady = true; };
  kenneyTiles.src = './assets/kenney_shmup/tiles_packed.png?v=20261224.262';
  kenneyShips.src = './assets/kenney_shmup/ships_packed.png?v=20261224.262';

  function blitTile(octx, col, row, gx, gy, tilePx) {
    octx.drawImage(kenneyTiles, col * 16, row * 16, 16, 16, gx * tilePx, gy * tilePx, tilePx, tilePx);
  }

  function blitShip(ctx, col, row, x, y, drawSize, flip = false, bank = 0) {
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(1, -1);
    ctx.scale(1 - Math.abs(bank) * 0.14, 1);
    ctx.rotate(bank * 0.16);
    ctx.imageSmoothingEnabled = false;
    // Drop shadow
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.filter = 'brightness(0)';
    ctx.drawImage(kenneyShips, col * 32, row * 32, 32, 32, -drawSize * 0.5 + 6, -drawSize * 0.5 + 10, drawSize, drawSize);
    ctx.restore();
    // Main sprite
    ctx.drawImage(kenneyShips, col * 32, row * 32, 32, 32, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();
  }

  function getKenneyBiomeMap(biomeIdx) {
    if (!kenneyTilesReady) return null;
    if (kenneyMapCache.has(biomeIdx)) return kenneyMapCache.get(biomeIdx);

    const tilePx = 32; // crisp 2× nearest-neighbor of 16×16 Kenney tiles
    const cols = 12;
    const rows = 16;
    const off = document.createElement('canvas');
    off.width = cols * tilePx;
    off.height = rows * tilePx;
    const octx = off.getContext('2d');
    octx.imageSmoothingEnabled = false;

    const isDesert = (biomeIdx % 2 === 0);
    const ox = isDesert ? 6 : 0; // Desert island tiles start at col 7 (offset +6 vs green col 1)

    // Helper: stamp a rectangular Kenney island with rounded auto-tile corners
    const drawIsland = (x0, y0, iw, ih, addTown = true) => {
      for (let dy = 0; dy < ih; dy++) {
        for (let dx = 0; dx < iw; dx++) {
          let c = 2 + ox;
          let r = 4;
          if (dy === 0 && dx === 0) { c = 1 + ox; r = 3; }
          else if (dy === 0 && dx === iw - 1) { c = 3 + ox; r = 3; }
          else if (dy === ih - 1 && dx === 0) { c = 1 + ox; r = 5; }
          else if (dy === ih - 1 && dx === iw - 1) { c = 3 + ox; r = 5; }
          else if (dy === 0) { c = 2 + ox; r = 3; }
          else if (dy === ih - 1) { c = 2 + ox; r = 5; }
          else if (dx === 0) { c = 1 + ox; r = 4; }
          else if (dx === iw - 1) { c = 3 + ox; r = 4; }
          blitTile(octx, c, r, x0 + dx, y0 + dy, tilePx);
        }
      }
      // Decorate interior with Kenney trees, mounds, crates, houses, and flags
      if (iw >= 3 && ih >= 3) {
        const seedBase = biomeIdx * 100 + x0 * 7 + y0 * 13;
        for (let dy = 1; dy < ih - 1; dy++) {
          for (let dx = 1; dx < iw - 1; dx++) {
            const h = hash2D(x0 + dx, y0 + dy, seedBase);
            if (h > 0.78) {
              blitTile(octx, isDesert ? 6 : 0, h > 0.89 ? 5 : 4, x0 + dx, y0 + dy, tilePx);
            } else if (addTown && h < 0.14) {
              blitTile(octx, isDesert ? 6 : 0, 6, x0 + dx, y0 + dy, tilePx);
            } else if (addTown && h >= 0.14 && h < 0.21) {
              blitTile(octx, isDesert ? 6 : 0, 8, x0 + dx, y0 + dy, tilePx);
            } else if (h >= 0.21 && h < 0.28) {
              blitTile(octx, isDesert ? 9 : 3, 9, x0 + dx, y0 + dy, tilePx);
            } else if (h >= 0.28 && h < 0.34) {
              blitTile(octx, isDesert ? 7 : 1, 9, x0 + dx, y0 + dy, tilePx);
            }
          }
        }
      }
    };

    if (biomeIdx === 3) {
      // Badlands / Desert Fortress: full desert floor with water channels & bases
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          blitTile(octx, 8, 4, gx, gy, tilePx);
          const h = hash2D(gx, gy, 303);
          if (h > 0.85) blitTile(octx, 6, 4, gx, gy, tilePx);
          else if (h < 0.08) blitTile(octx, 9, 9, gx, gy, tilePx);
          else if (h < 0.13) blitTile(octx, 7, 9, gx, gy, tilePx);
        }
      }
      // Winding river channel down the map
      for (let gy = 0; gy < rows; gy++) {
        const rx = 5 + Math.round(Math.sin((gy / rows) * Math.PI * 2) * 1.4);
        blitTile(octx, 10, 8, rx, gy, tilePx);
      }
      // Outpost houses & flags
      blitTile(octx, 6, 6, 2, 4, tilePx);
      blitTile(octx, 6, 8, 3, 4, tilePx);
      blitTile(octx, 6, 6, 9, 11, tilePx);
      blitTile(octx, 6, 8, 8, 11, tilePx);
    } else {
      // Ocean backdrop using Kenney water tile (6,3)
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          blitTile(octx, 6, 3, gx, gy, tilePx);
        }
      }
      if (biomeIdx === 0) {
        drawIsland(1, 1, 4, 5, true);
        drawIsland(7, 4, 4, 6, true);
        drawIsland(2, 9, 5, 5, true);
        blitTile(octx, 10, 5, 8, 1, tilePx); // tiny sandbar atoll
      } else if (biomeIdx === 1) {
        drawIsland(0, 2, 5, 5, true);
        drawIsland(6, 1, 5, 4, true);
        drawIsland(3, 8, 6, 6, true);
        blitTile(octx, 4, 5, 1, 11, tilePx); // small grassy islet
      } else {
        drawIsland(1, 0, 5, 6, true);
        drawIsland(7, 2, 4, 5, true);
        drawIsland(0, 8, 4, 5, true);
        drawIsland(6, 9, 5, 5, true);
      }
    }

    kenneyMapCache.set(biomeIdx, off);
    return off;
  }


  function hash2D(ix, iy, seed) {
    let n = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  // Tileable value noise on integer periods (px, py)
  function tileNoise(u, v, px, py, seed) {
    const x = u * px;
    const y = v * py;
    const x0 = Math.floor(x) % px;
    const y0 = Math.floor(y) % py;
    const x1 = (x0 + 1) % px;
    const y1 = (y0 + 1) % py;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash2D(x0, y0, seed);
    const b = hash2D(x1, y0, seed);
    const c = hash2D(x0, y1, seed);
    const d = hash2D(x1, y1, seed);
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  }

  function tileFbm(u, v, basePx, basePy, seed) {
    return tileNoise(u, v, basePx, basePy, seed) * 0.56
      + tileNoise(u, v, basePx * 2, basePy * 2, seed + 17) * 0.28
      + tileNoise(u, v, basePx * 4, basePy * 4, seed + 31) * 0.16;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function getTerrainTile(biomeIdx) {
    if (terrainTileCache.has(biomeIdx)) return terrainTileCache.get(biomeIdx);
    const tw = 160;
    const th = 240;
    const off = document.createElement('canvas');
    off.width = tw;
    off.height = th;
    const octx = off.getContext('2d');
    const img = octx.createImageData(tw, th);
    const data = img.data;

    const put = (x, y, rgb, a = 255) => {
      const ix = ((x % tw) + tw) % tw;
      const iy = ((y % th) + th) % th;
      const idx = (iy * tw + ix) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = a;
    };

    if (biomeIdx === 0) {
      // DEIMOS CANYON — 16-bit layered terracotta mesas, gulches, craters & sandy floor
      const pal = [
        hexToRgb('#1f0d0c'), // deep canyon shadow
        hexToRgb('#351513'), // dark rust floor
        hexToRgb('#4d1f18'), // red dust
        hexToRgb('#672b1e'), // mesa wall
        hexToRgb('#843823'), // plateau mid
        hexToRgb('#a44c2e'), // sunlit ridge
        hexToRgb('#c2683e'), // bright rim highlight
      ];
      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const u = x / tw;
          const v = y / th;
          const h = tileFbm(u, v, 4, 6, 11);
          const hUp = tileFbm(u, ((y - 1 + th) % th) / th, 4, 6, 11);
          const bayer = BAYER_4X4[y & 3][x & 3] / 16;
          // Quantize into 6 elevation bands with ordered Bayer dithering
          const val = h * 5.6 + (bayer - 0.5) * 0.55;
          let band = Math.max(0, Math.min(pal.length - 1, Math.floor(val)));
          // Crisp cliff-edge highlight/shadow bevel
          if (h > 0.52 && hUp <= 0.52) band = 6;
          else if (h < 0.34 && hUp >= 0.34) band = 0;
          else if (h > 0.72 && hUp <= 0.72) band = 6;
          put(x, y, pal[band]);
        }
      }
      // Subtle scattered desert scrub/boulders
      for (let i = 0; i < 65; i++) {
        const bx = Math.floor(hash2D(i, 3, 19) * tw);
        const by = Math.floor(hash2D(i, 7, 23) * th);
        put(bx, by, hexToRgb('#1a0908'));
        put(bx + 1, by, hexToRgb('#b55936'));
        put(bx, by + 1, hexToRgb('#2d110e'));
      }
      // Impact craters
      for (let c = 0; c < 4; c++) {
        const cx = Math.floor(hash2D(c, 1, 91) * tw);
        const cy = Math.floor(hash2D(c, 2, 97) * th);
        const r = 6 + (c % 3) * 3;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const d = Math.hypot(dx, dy);
            if (d <= r && d >= r - 1.5) {
              put(cx + dx, cy + dy, dy < 0 ? pal[0] : pal[6]);
            } else if (d < r - 1.5) {
              put(cx + dx, cy + dy, d < r * 0.5 ? pal[0] : pal[1]);
            }
          }
        }
      }
      // Retro landing strip / road cutting vertically
      const rx = 28;
      for (let y = 0; y < th; y++) {
        for (let dx = -5; dx <= 5; dx++) {
          const edge = Math.abs(dx) === 5;
          const dash = dx === 0 && (y % 14) < 7;
          put(rx + dx, y, edge ? hexToRgb('#281210') : (dash ? hexToRgb('#e2b887') : hexToRgb('#3d3230')));
        }
      }
    } else if (biomeIdx === 1) {
      // ORBITAL DECK — steel hull plating, rivets, glowing cyan conduits & caution strips
      const hullDark = hexToRgb('#0e1524');
      const hullMid = hexToRgb('#182235');
      const hullHi = hexToRgb('#24324a');
      const seam = hexToRgb('#090d16');
      const rivet = hexToRgb('#3b4e6e');
      const cyan = hexToRgb('#22d3ee');
      const cyanDim = hexToRgb('#0e7490');
      const warnY = hexToRgb('#eab308');
      const warnB = hexToRgb('#111827');

      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const px = x % 32;
          const py = y % 32;
          const tileSeed = hash2D(Math.floor(x / 32), Math.floor(y / 32), 42);
          let col = tileSeed < 0.35 ? hullDark : (tileSeed < 0.8 ? hullMid : hullHi);
          // Bevel & seam
          if (px === 0 || py === 0) col = seam;
          else if (px === 1 || py === 1) col = hullHi;
          else if (px === 31 || py === 31) col = hullDark;
          // Rivets
          if ((px === 4 || px === 27) && (py === 4 || py === 27)) col = rivet;
          // Solar array panel pattern on select tiles
          if (tileSeed > 0.78 && px >= 4 && px <= 27 && py >= 4 && py <= 27) {
            col = (px % 4 === 0 || py % 6 === 0) ? seam : hexToRgb('#16314f');
          }
          put(x, y, col);
        }
      }
      // Twin power conduit trenches
      for (const cx of [32, 128]) {
        for (let y = 0; y < th; y++) {
          put(cx - 2, y, seam);
          put(cx - 1, y, cyanDim);
          put(cx, y, (y % 8 < 5) ? cyan : cyanDim);
          put(cx + 1, y, cyanDim);
          put(cx + 2, y, seam);
        }
      }
      // Caution stripes along central runway bay
      for (let y = 0; y < th; y++) {
        for (const bx of [64, 95]) {
          for (let dx = 0; dx < 3; dx++) {
            put(bx + dx, y, ((x_or(bx + dx, y) >> 2) & 1) ? warnY : warnB);
          }
        }
      }
      // Docking markings
      for (let y = 12; y < th; y += 60) {
        for (let x = 70; x < 90; x++) {
          if (x % 4 < 2) put(x, y, hexToRgb('#64748b'));
          if (x % 4 < 2) put(x, y + 1, hexToRgb('#64748b'));
        }
      }
    } else if (biomeIdx === 2) {
      // COBALT ATOLL — 1942/Raiden ocean, Bayer-dithered reefs, foam, sand, jungle islands & runway
      const deep = hexToRgb('#071f3b');
      const midSea = hexToRgb('#0c345d');
      const shallow = hexToRgb('#126782');
      const foam = hexToRgb('#c8f4ff');
      const sand = hexToRgb('#d4b475');
      const grass = hexToRgb('#1e6e42');
      const jungle = hexToRgb('#145334');
      const canopy = hexToRgb('#2d8f52');

      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const u = x / tw;
          const v = y / th;
          const h = tileFbm(u, v, 3, 5, 73);
          const bayer = BAYER_4X4[y & 3][x & 3] / 16;
          let col;
          if (h < 0.42 + (bayer - 0.5) * 0.08) col = deep;
          else if (h < 0.53 + (bayer - 0.5) * 0.06) col = midSea;
          else if (h < 0.60 + (bayer - 0.5) * 0.05) col = shallow;
          else if (h < 0.635) col = foam;
          else if (h < 0.685 + (bayer - 0.5) * 0.03) col = sand;
          else if (h < 0.77 + (bayer - 0.5) * 0.05) col = grass;
          else col = (bayer > 0.55 ? canopy : jungle);
          put(x, y, col);
        }
      }
      // Subtle pixel wave crests in deep water
      for (let i = 0; i < 80; i++) {
        const wx = Math.floor(hash2D(i, 5, 101) * tw);
        const wy = Math.floor(hash2D(i, 9, 103) * th);
        const idx = (wy * tw + wx) * 4;
        if (data[idx] < 16 && data[idx + 2] < 95) {
          put(wx, wy, hexToRgb('#1b5b8c'));
          put(wx + 1, wy, hexToRgb('#2a7bb0'));
          put(wx + 2, wy, hexToRgb('#1b5b8c'));
        }
      }
      // Retro island airstrip on right side
      for (let y = 40; y < 140; y++) {
        for (let dx = -6; dx <= 6; dx++) {
          const edge = Math.abs(dx) === 6;
          const dash = dx === 0 && (y % 12) < 6;
          put(120 + dx, y, edge ? hexToRgb('#1f2937') : (dash ? hexToRgb('#f8fafc') : hexToRgb('#4b5563')));
        }
      }
    } else {
      // MAGMA FOUNDRY — dark basalt crust, glowing dithered lava rivers & industrial bridges
      const basalt0 = hexToRgb('#14090c');
      const basalt1 = hexToRgb('#251116');
      const basalt2 = hexToRgb('#391920');
      const crust = hexToRgb('#4f2326');
      const lavaDark = hexToRgb('#991b1b');
      const lavaMid = hexToRgb('#ea580c');
      const lavaHot = hexToRgb('#facc15');

      for (let y = 0; y < th; y++) {
        for (let x = 0; x < tw; x++) {
          const u = x / tw;
          const v = y / th;
          const h = tileFbm(u, v, 4, 6, 137);
          const bayer = BAYER_4X4[y & 3][x & 3] / 16;
          let col;
          if (h < 0.28) col = lavaHot;
          else if (h < 0.34 + (bayer - 0.5) * 0.06) col = lavaMid;
          else if (h < 0.40 + (bayer - 0.5) * 0.06) col = lavaDark;
          else if (h < 0.50 + (bayer - 0.5) * 0.08) col = basalt0;
          else if (h < 0.68 + (bayer - 0.5) * 0.08) col = basalt1;
          else if (h < 0.82 + (bayer - 0.5) * 0.06) col = basalt2;
          else col = crust;
          put(x, y, col);
        }
      }
      // Industrial steel catwalks spanning horizontally
      for (const gy of [56, 168]) {
        for (let x = 0; x < tw; x++) {
          for (let dy = -3; dy <= 3; dy++) {
            const rail = Math.abs(dy) === 3;
            const truss = (x + dy) % 6 === 0;
            put(x, gy + dy, rail ? hexToRgb('#64748b') : (truss ? hexToRgb('#334155') : hexToRgb('#1e293b')));
          }
        }
      }
    }

    octx.putImageData(img, 0, 0);
    terrainTileCache.set(biomeIdx, off);
    return off;
  }

  function x_or(a, b) {
    return (a + b) | 0;
  }

  function initTerrain() {
    state.terrainProps = [];
    for (let i = 0; i < 24; i++) {
      state.terrainProps.push({
        x: rand() * state.w,
        y: rand() * state.h,
        w: 44 + rand() * 96,
        h: 36 + rand() * 88,
        kind: rand() < 0.5 ? 0 : 1,
      });
    }
  }

  function bktStep(p, correct, fastBonus = false) {
    const clamped = Math.max(0.05, Math.min(0.99, p));
    const post = correct
      ? (clamped * (1 - BKT_SLIP)) / (clamped * (1 - BKT_SLIP) + (1 - clamped) * BKT_GUESS)
      : (clamped * BKT_SLIP) / (clamped * BKT_SLIP + (1 - clamped) * (1 - BKT_GUESS));
    const learnRate = fastBonus ? Math.min(0.36, BKT_LEARN * 1.5) : BKT_LEARN;
    const next = post + (1 - post) * learnRate;
    return Math.max(0.05, Math.min(0.99, next));
  }

  function initBktState() {
    const pKnow = {};
    for (let i = 0; i < LETTER_POOL.length; i++) pKnow[LETTER_POOL[i]] = BKT_INIT;
    let unlocked = 4;
    try {
      const saved = typeof localStorage !== 'undefined'
        ? JSON.parse(localStorage.getItem(BKT_STORAGE_KEY) || 'null')
        : null;
      if (saved && saved.pKnow && typeof saved.pKnow === 'object') {
        for (const ch of LETTER_POOL) {
          const v = Number(saved.pKnow[ch]);
          if (Number.isFinite(v)) {
            pKnow[ch] = Math.max(0.08, Math.min(0.96, v * 0.90 + BKT_INIT * 0.10));
          }
        }
        if (typeof saved.unlocked === 'number') {
          unlocked = Math.max(4, Math.min(LETTER_POOL.length, Math.round(saved.unlocked)));
        }
      }
    } catch {}
    state.bkt.pKnow = pKnow;
    // Hydrate cross-game server/local Bayesian A-Z Morse weights into Sky Strike
    const sharedLetters = getMorseLetterStats();
    for (const s of sharedLetters) {
      if (s.samples > 0 && s.char in state.bkt.pKnow) {
        state.bkt.pKnow[s.char] = Math.max(0.08, Math.min(0.96, state.bkt.pKnow[s.char] * 0.45 + s.pKnow * 0.55));
      }
    }
    state.bkt.unlocked = unlocked;
    recomputeBktMetrics(false);
  }

  function saveBktState() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BKT_STORAGE_KEY, JSON.stringify({
          pKnow: state.bkt.pKnow,
          unlocked: state.bkt.unlocked,
        }));
      }
    } catch {}
  }

  function recomputeBktMetrics(allowUnlock = true) {
    let mastered = 0;
    let activeSum = 0;
    const u = state.bkt.unlocked;
    for (let i = 0; i < LETTER_POOL.length; i++) {
      const p = state.bkt.pKnow[LETTER_POOL[i]] ?? BKT_INIT;
      if (p >= BKT_MASTERY) mastered++;
      if (i < u) activeSum += p;
    }
    state.bkt.masteredCount = mastered;
    const avgUnlocked = activeSum / Math.max(1, u);

    if (allowUnlock && u < LETTER_POOL.length && avgUnlocked >= 0.72) {
      const add = Math.min(2, LETTER_POOL.length - u);
      const newly = LETTER_POOL.slice(u, u + add).split('').join(' +');
      state.bkt.unlocked = u + add;
      setBanner(`🧠 BAYES UNLOCK: +${newly} (${state.bkt.unlocked}/26)`, '#c084fc', 2100);
      if (sfx.powerup) sfx.powerup('bayes');
      saveBktState();
    }
  }

  function observeBkt(ch, correct, reactMs = 2400) {
    if (!ch || !(ch in state.bkt.pKnow)) return;
    const prev = state.bkt.pKnow[ch] ?? BKT_INIT;
    const fastBonus = correct && reactMs > 40 && reactMs < 1800;
    const next = bktStep(prev, correct, fastBonus);
    state.bkt.pKnow[ch] = next;
    recordMorseObservation(ch, correct, { gameId: 'sky_strike', rtMs: reactMs, formGrade: fastBonus ? 1 : 2 });

    const speedFactor = correct ? Math.max(0.4, Math.min(1.5, 2200 / Math.max(550, reactMs))) : 0;
    const delta = correct ? (0.065 * speedFactor) : -0.14;
    const masteryFloor = Math.min(0.65, (state.bkt.masteredCount / 26) * 0.85);
    state.bkt.flow = Math.max(0.05, Math.min(1.6, Math.max(masteryFloor, state.bkt.flow + delta)));

    recomputeBktMetrics(true);
    if (state.timeMs - state.bkt.lastSaveMs > 2500) {
      state.bkt.lastSaveMs = state.timeMs;
      saveBktState();
    }
  }

  function pickWaveLetter() {
    const waveFloor = state.wave === 1 ? 4 : (state.wave === 2 ? 6 : Math.min(LETTER_POOL.length, 3 + state.wave * 3));
    const unlocked = Math.min(LETTER_POOL.length, Math.max(waveFloor, state.bkt.unlocked));
    state.bkt.unlocked = unlocked;
    const used = new Set();
    for (const e of state.enemies) {
      if (e.kind === 'air') used.add(e.code);
    }
    const candidates = [];
    let weightSum = 0;
    for (let i = 0; i < unlocked; i++) {
      const ch = LETTER_POOL[i];
      if (used.has(ch)) continue;
      const p = state.bkt.pKnow[ch] ?? BKT_INIT;
      const w = Math.pow(1.15 - p, 2);
      candidates.push({ ch, w });
      weightSum += w;
    }
    if (candidates.length === 0) {
      return LETTER_POOL[Math.floor(rand() * unlocked)];
    }
    let roll = rand() * weightSum;
    for (const c of candidates) {
      roll -= c.w;
      if (roll <= 0) return c.ch;
    }
    return candidates[candidates.length - 1].ch;
  }

  function spawnAirEnemy(opts = {}) {
    const pad = 44;
    const x = opts.x ?? (pad + rand() * Math.max(80, state.w - pad * 2));
    const letter = opts.code || pickWaveLetter();
    const isAce = !!opts.isAce;
    const crossDiff = getCrossGameDifficulty('sky_strike');
    state.enemies.push({
      id: state.nextId++,
      kind: 'air',
      code: letter,
      matched: 0,
      x,
      y: -36,
      baseX: x,
      vx: (rand() - 0.5) * 20,
      vy: (isAce ? 68 : ((26 + Math.min(58, (state.wave - 1) * 7) + rand() * 12) * (0.85 + state.bkt.flow * 0.72))) * crossDiff.speedMult,
      swayAmp: 10 + Math.min(34, (state.wave * 4) + state.bkt.flow * 14) + rand() * 10,
      swayFreq: 0.8 + Math.min(1.8, state.wave * 0.2 + state.bkt.flow * 0.55),
      age: 0,
      hp: (isAce || (state.bkt.flow >= 1.15 && rand() < 0.22)) ? 2 : 1,
      fireCd: (state.wave === 1 && state.bkt.flow < 0.65) ? 999999 : Math.max(950, (2400 - state.bkt.flow * 800) + rand() * 1200),
      isAce,
      fromName: opts.fromName || '',
      spawnTime: state.timeMs,
    });
  }

  function pickArmCode(exclude = '') {
    const pool = ARM_CODES.filter((c) => c !== exclude);
    return pool[Math.floor(rand() * pool.length)] || 'A';
  }

  function spawnGroundTurret() {
    const pad = 70;
    const x = pad + rand() * Math.max(80, state.w - pad * 2);
    const stopY = 74 + rand() * Math.max(36, Math.min(115, state.h * 0.18));
    const word = state.wave <= 2
      ? EASY_GROUND_WORDS[Math.floor(rand() * EASY_GROUND_WORDS.length)]
      : GROUND_WORDS[Math.floor(rand() * Math.min(GROUND_WORDS.length, 4 + state.wave))];
    const hadGround = state.enemies.some((e) => e.kind === 'ground');
    if (!hadGround && !state.groundGunArmed) {
      state.groundGunArmCode = pickArmCode(state.groundGunArmCode);
      state.groundGunArmMatched = 0;
    }
    state.enemies.push({
      id: state.nextId++,
      kind: 'ground',
      code: word,
      matched: 0,
      x,
      y: -48,
      stopY,
      baseX: x,
      vx: 0,
      vy: 56 + Math.min(18, (state.wave - 1) * 2),
      age: 0,
      hp: 6 + state.wave * 2,
      maxHp: 6 + state.wave * 2,
      hitFlashMs: 0,
      fireCd: 1500 + rand() * 700,
      burstLeft: 0,
      burstCd: 0,
      arcIdx: 0,
      arcTotal: 5,
      arcCenter: Math.PI * 0.5,
      arcDir: rand() < 0.5 ? 1 : -1,
      angle: Math.PI * 0.5,
      spawnTime: state.timeMs,
    });
  }

  function spawnBoss() {
    const leftCh = pickWaveLetter();
    let rightCh = pickWaveLetter();
    if (rightCh === leftCh) rightCh = 'K';
    const coreWord = BOSS_CORE_WORDS[(state.bossesBeaten) % BOSS_CORE_WORDS.length];
    state.boss = {
      x: state.w * 0.5,
      y: -90,
      targetY: 96,
      vx: 54,
      age: 0,
      fireCd: 1200,
      parts: [
        { id: 'left',  ox: -84, oy: 8,  code: leftCh,   matched: 0, alive: true, hp: 1 },
        { id: 'right', ox:  84, oy: 8,  code: rightCh,  matched: 0, alive: true, hp: 1 },
        { id: 'core',  ox:   0, oy: 2,  code: coreWord, matched: 0, alive: true, hp: coreWord.length, shielded: true },
      ],
    };
    setBanner(`👑 DREADNOUGHT BOSS — KNOCK OUT WING TURRETS FIRST!`, '#facc15', 3000);
    if (sfx.boss) sfx.boss();
  }

  function resize(w, h) {
    state.w = Math.max(320, w | 0);
    state.h = Math.max(260, h | 0);
    state.px = Math.max(34, Math.min(state.w - 34, state.px));
    state.py = Math.max(80, Math.min(state.h - 46, state.py));
    if (state.terrainProps.length === 0) initTerrain();
  }

  function startRun(seed = 0, passivesMask = 0, speedIdx = 1) {
    state.rng = (seed || ((Date.now() ^ (Math.random() * 0xFFFFFFFF)) >>> 0)) || 0x51F15EED;
    state.phase = 1;
    state.timeMs = 0;
    state.scrollY = 0;
    state.wave = 1;
    state.waveClears = 0;
    state.waveTarget = 6;
    state.score = 0;
    state.runCoins = 0;
    const hPlane = SKY_HANGAR_CATALOG.planes.find((pl) => pl.id === state.hangar.plane) || SKY_HANGAR_CATALOG.planes[0];
    const hSk = state.hangar.skills || {};
    state.maxShields = 3 + (hPlane.shieldBonus || 0) + (hSk.shields || 0);
    state.shields = state.maxShields;
    state.maxLives = 1 + (hSk.lives || 0);
    state.lives = state.maxLives;
    state.trailAccumMs = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.comboMs = 0;
    state.comboMaxMs = ((passivesMask & 2) ? 6000 : 4800) + ((hSk.signal_buf || 0) * 1200);
    state.comboShieldUsed = false;
    state.runPerks = { overclock: 0, drone_salvo: 0, arc_surge: 0, chrono_plus: 0, coin_magnet: 0 };
    state.perkDraft = null;
    state.weaponTier = 1;
    state.fever = 0;
    state.feverMs = 0;
    state.freezeMs = 0;
    state.bossesBeaten = 0;
    state.fastestMs = 99999;
    state.shakeMs = 0;
    state.flashMs = 0;
    state.px = state.w * 0.5;
    state.py = state.h - 86;
    state.pvx = 0;
    state.pvy = 0;
    state.bank = 0;
    state.invulnMs = 1200;
    state.respawnMs = 0;
    state.mp.hostAlive = true;
    state.morseBuf = '';
    state.morseTimeoutMs = 0;
    state.recentChars = '';
    state.recentCharsMs = 0;
    state.speedIdx = speedIdx % 3;
    state.enemies = [];
    state.boss = null;
    state.bullets = [];
    state.eBullets = [];
    state.particles = [];
    state.rings = [];
    state.killFx = [];
    state.floaters = [];
    state.wingmen = [];
    state.escortDrones = [];
    state.droneFireCd = 650;
    state.missiles = [];
    state.missileCd = 1600;
    state.pdCd = 900;
    state.pdBeams = [];
    state.arcBolts = [];
    state.orbitalBeam = null;
    state.groundGunArmed = false;
    state.groundGunArmCode = pickArmCode();
    state.groundGunArmMatched = 0;
    state.groundGunCd = 0;
    state.bombKeyHeld = false;
    state.groundGunPillRect = null;
    state.groundAlertRect = null;
    state.bombs = [];
    state.mapPaused = false;
    state.spawnTimerMs = 2600;
    state.groundTimerMs = 5200;
    state.mp.worldSyncMs = 0;
    state.mp.wingSyncMs = 0;
    initBktState();
    state.bkt.flow = Math.min(0.45, 0.18 + (state.bkt.masteredCount / 26) * 0.35);
    initTerrain();
    if (!state.mp.enabled || state.mp.isHost) {
      spawnAirEnemy({ x: state.w * 0.5 });
    }
    setBanner(
      state.mp.enabled
        ? '✈️ SQUADRON CO-OP — SHARED AIRSPACE LIVE!'
        : '✈️ SKY STRIKE — FLY + KEY MORSE TO LOCK ON!',
      '#38bdf8',
      2400
    );
  }

  function setPaused(p) {
    if (p && state.phase === 1) state.phase = 2;
    else if (!p && state.phase === 2) state.phase = 1;
  }

  function damagePlayer(msg = 'HULL HIT!') {
    if (state.invulnMs > 0 || state.respawnMs > 0 || state.phase !== 1) return;
    state.shields = Math.max(0, state.shields - 1);
    const sigRank = state.hangar.skills?.signal_buf || 0;
    if (sigRank >= 1 && !state.comboShieldUsed && state.combo > 0) {
      state.comboShieldUsed = true;
      addFloater(state.px, state.py - 46, '📡 COMBO BUFFERED!', '#38bdf8');
    } else {
      state.combo = 0;
      state.weaponTier = Math.max(1, state.weaponTier - 1);
    }
    state.invulnMs = 1500 + ((state.hangar.skills?.invuln || 0) * 500);
    state.shakeMs = 340;
    state.shakeMag = 9;
    state.flashMs = 220;
    addExplosion(state.px, state.py, '#f43f5e', 24, 70);
    addFloater(state.px, state.py - 28, msg, '#fb7185');
    if (sfx.hit) sfx.hit();
    if (state.shields <= 0) {
      if (state.lives > 1) {
        state.lives--;
        state.shields = state.maxShields;
        state.invulnMs = 2400 + ((state.hangar.skills?.invuln || 0) * 500);
        state.eBullets = [];
        state.rings.push({ x: state.px, y: state.py, r: 10, maxR: 120, life: 450, maxLife: 450, color: '#38bdf8' });
        setBanner(`❤️ BACKUP AIRFRAME (${state.lives} LEFT)!`, '#38bdf8', 2200);
        if (sfx.powerup) sfx.powerup('respawn');
        return;
      }
      if (state.mp.enabled && !state.mp.isHost && state.mp.hostAlive) {
        state.respawnMs = 3000;
        state.morseBuf = '';
        state.morseTimeoutMs = 0;
        setBanner('💥 SHOT DOWN — RESPAWNING IN 3s!', '#fb923c', 3000);
        onSkySync({
          kind: 'wing',
          x: +(state.px / Math.max(1, state.w)).toFixed(4),
          y: +(state.py / Math.max(1, state.h)).toFixed(4),
          vx: 0, vy: 0, bank: 0,
          shields: 0, maxShields: state.maxShields, weaponTier: 1,
          morseBuf: '', alive: false,
        });
        return;
      }
      if (state.mp.enabled && state.mp.isHost) {
        state.mp.hostAlive = false;
        onSkySync({ kind: 'host_down' });
      }
      state.phase = 3;
      onGameOver(getSnapshot());
    }
  }

  function triggerBrevityCode(code) {
    if (code === 'SOS') {
      if (state.shields < state.maxShields) state.shields++;
      state.eBullets = [];
      state.invulnMs = Math.max(state.invulnMs, 1800);
      addExplosion(state.px, state.py, '#22d3ee', 28, 160);
      setBanner('📻 SOS RECEIVED — +1 SHIELD & BULLET CLEAR!', '#22d3ee', 2200);
      if (sfx.powerup) sfx.powerup('sos');
    } else if (code === 'EMP') {
      state.freezeMs = Math.max(state.freezeMs, 4500);
      state.eBullets = [];
      state.rings.push({ x: state.px, y: state.py, r: 10, maxR: Math.max(state.w, state.h) * 0.75, life: 520, maxLife: 520, color: '#38bdf8' });
      setBanner('📻 EMP CALL-IN — ENEMY RADAR FROZEN!', '#38bdf8', 2200);
      if (sfx.powerup) sfx.powerup('emp');
    } else if (code === 'FOX') {
      // Spawn twin allied wingmen sweeping up the screen
      for (const ox of [-70, 70]) {
        state.wingmen.push({ x: Math.max(36, Math.min(state.w - 36, state.px + ox)), y: state.h + 40, vy: -390 });
      }
      setBanner('📻 FOX-3 AIRSTRIKE — WINGMEN INBOUND!', '#facc15', 2200);
      if (sfx.powerup) sfx.powerup('fox');
    } else if (code === 'ARC') {
      const arcRank = state.hangar.skills?.orbital_arc || 0;
      if (arcRank < 1) {
        addFloater(state.px, state.py - 32, 'UNLOCK ARC IN HANGAR!', '#94a3b8');
        return;
      }
      const dur = arcRank >= 2 ? 3400 : 2200;
      state.orbitalBeam = {
        x: state.w * 0.14,
        dir: 1,
        width: arcRank >= 2 ? 78 : 54,
        life: dur,
        maxLife: dur,
        tickCd: 0,
        rank: arcRank,
      };
      state.shakeMs = 420;
      state.shakeMag = 8;
      setBanner('🛰️ ORBITAL ARC BEAM — FIRING!', '#facc15', 2400);
      if (sfx.powerup) sfx.powerup('fox');
    }
  }

  function openBossPerkDraft() {
    if (state.mp.enabled) return; // keep multiplayer in real-time lockstep
    const pool = [...BOSS_PERK_POOL];
    const choices = [];
    while (choices.length < 3 && pool.length > 0) {
      const idx = Math.floor(rand() * pool.length);
      choices.push(pool.splice(idx, 1)[0]);
    }
    state.perkDraft = { choices, rects: [] };
    state.eBullets = [];
    state.bombKeyHeld = false;
  }

  function chooseBossPerk(idx) {
    if (!state.perkDraft || !state.perkDraft.choices[idx]) return false;
    const pk = state.perkDraft.choices[idx];
    state.perkDraft = null;
    if (pk.id === 'aegis_patch') {
      state.maxShields++;
      state.shields = state.maxShields;
      state.rings.push({ x: state.px, y: state.py, r: 10, maxR: 110, life: 420, maxLife: 420, color: '#4ade80' });
    } else if (pk.id === 'chrono_plus') {
      state.runPerks.chrono_plus++;
      state.freezeMs = Math.max(state.freezeMs, 5000);
    } else if (pk.id === 'coin_magnet') {
      state.runPerks.coin_magnet++;
      state.runCoins += 50;
      onScoreEvent({ pts: 0, coins: 50, isBoss: false });
      addFloater(state.px, state.py - 34, '+50 🪙 SALVAGE!', '#facc15');
    } else if (pk.id in state.runPerks) {
      state.runPerks[pk.id]++;
    }
    state.invulnMs = Math.max(state.invulnMs, 1500);
    setBanner(`${pk.icon} PERK ACTIVE: ${pk.title}!`, pk.color, 2200);
    if (sfx.powerup) sfx.powerup('arm');
    return true;
  }

  function awardKill(x, y, basePts, isGround = false, isBoss = false) {
    state.combo++;
    if (state.combo > state.maxCombo) state.maxCombo = state.combo;
    state.comboMs = state.comboMaxMs;
    state.weaponTier = state.combo >= 12 ? 4 : (state.combo >= 7 ? 3 : (state.combo >= 3 ? 2 : 1));
    const _sk = state.hangar.skills || {};
    const feverMult = 1 + (_sk.fever_core || 0) * 0.20 + (state.runPerks.arc_surge || 0) * 0.25;
    state.fever = Math.min(100, state.fever + Math.round((isBoss ? 40 : (isGround ? 14 : 8)) * feverMult));
    if (state.fever >= 100 && state.feverMs <= 0) {
      state.fever = 0;
      state.feverMs = 7000 + (_sk.fever_core || 0) * 800;
      if ((_sk.fever_core || 0) >= 1 && state.eBullets.length > 0) {
        const salvaged = Math.min(25, state.eBullets.length);
        for (const eb of state.eBullets) {
          addExplosion(eb.x, eb.y, '#facc15', 4, 18);
        }
        state.eBullets = [];
        state.runCoins += salvaged;
        onScoreEvent({ pts: 0, coins: salvaged, isBoss: false });
        addFloater(state.px, state.py - 34, `+${salvaged} 🪙 FEVER SALVAGE!`, '#facc15');
      }
      setBanner('🔥 OVERDRIVE FEVER — 2× SCORE!', '#f472b6', 2000);
    }
    const mult = (1 + Math.min(4, Math.floor(state.combo / 3)) * 0.5) * (state.feverMs > 0 ? 2 : 1);
    const pts = Math.round(basePts * mult);
    state.score += pts;
    const baseCoins = isBoss ? 35 : (isGround ? 6 : 2);
    const coinMult = 1 + (state.runPerks.coin_magnet || 0) * 0.40;
    const coins = Math.max(1, Math.round(baseCoins * coinMult));
    state.runCoins += coins;
    state.waveClears++;
    addFloater(x, y - 14, `+${pts}`, isBoss ? '#facc15' : (isGround ? '#fb923c' : '#38bdf8'));
    onClear(1);
    onScoreEvent({ pts, coins, isBoss });

    const regenRank = _sk.shield_regen || 0;
    if (isBoss) {
      state.bossesBeaten++;
      const clearedWave = state.wave;
      state.wave++;
      state.waveClears = 0;
      state.waveTarget = 10 + state.wave * 2;
      state.comboShieldUsed = false;
      recordLevelUnlock('sky_strike', clearedWave, `Sky Strike Wave ${clearedWave} Boss Cleared`);
      if (clearedWave >= 10 || (clearedWave >= 6 && state.bkt.masteredCount >= 26)) {
        markGameCompleted('sky_strike', {
          score: state.score,
          level: clearedWave,
          stage: 1,
          meta: { bosses: state.bossesBeaten, mastered: state.bkt.masteredCount },
        });
      }
      if (regenRank >= 2 && state.shields < state.maxShields) {
        state.shields++;
        addFloater(state.px, state.py - 36, '🔋 +1 SHIELD REGEN', '#4ade80');
      }
      setBanner(`🏆 WAVE ${state.wave} — ${BIOMES[(state.wave - 1) % BIOMES.length].name}`, '#4ade80', 2400);
      openBossPerkDraft();
    } else if (!state.boss && state.waveClears >= state.waveTarget) {
      if (state.wave % 3 === 0) {
        spawnBoss();
      } else {
        const clearedWave = state.wave;
        state.wave++;
        state.waveClears = 0;
        state.waveTarget = 10 + state.wave * 2;
        state.comboShieldUsed = false;
        recordLevelUnlock('sky_strike', clearedWave, `Sky Strike Wave ${clearedWave} Cleared`);
        if (regenRank >= 1 && (regenRank >= 2 || state.wave % 2 === 0) && state.shields < state.maxShields) {
          state.shields++;
          addFloater(state.px, state.py - 36, '🔋 +1 SHIELD REGEN', '#4ade80');
        }
        setBanner(`✈️ WAVE ${state.wave} — ${BIOMES[(state.wave - 1) % BIOMES.length].name}`, '#38bdf8', 2200);
      }
    }
  }

  function fireHomingBolt(tx, ty, color, isBomb = false) {
    const spread = state.weaponTier >= 3 ? [-12, 0, 12] : (state.weaponTier === 2 ? [-8, 8] : [0]);
    for (const ox of spread) {
      state.bullets.push({
        x: state.px + ox,
        y: state.py - 18,
        tx, ty,
        color,
        isBomb,
        life: 240,
        maxLife: 240,
      });
    }
    // Slight auto-bank toward target when user isn't manually steering
    if (!state.keys.left && !state.keys.right && !state.dragActive && !state.tiltActive) {
      const dx = tx - state.px;
      state.pvx += Math.max(-180, Math.min(180, dx * 0.65));
    }
  }

  function unlockGroundGun() {
    if (state.groundGunArmed) return false;
    state.groundGunArmed = true;
    state.groundGunArmMatched = 0;
    state.groundGunCd = 0;
    state.rings.push({ x: state.px, y: state.py, r: 8, maxR: 78, life: 380, maxLife: 380, color: '#4ade80' });
    setBanner('💣 GROUND GUN ∞ UNLOCKED — CTRL / G / SPACE TO BOMB!', '#4ade80', 2400);
    if (sfx.powerup) sfx.powerup('arm');
    return true;
  }

  function toggleGroundGun() {
    if (state.phase !== 1) return false;
    const hasGround = state.enemies.some((e) => e.kind === 'ground');
    if (!hasGround) {
      addFloater(state.px, state.py - 28, 'NO GROUND TARGETS', '#94a3b8');
      return false;
    }
    if (!state.groundGunArmed) return unlockGroundGun();
    state.groundGunArmed = false;
    state.groundGunArmMatched = 0;
    addFloater(state.px, state.py - 28, 'GROUND GUN LOCKED', '#fb923c');
    return true;
  }

  const GROUND_BOMB_RANGE = 155;

  function fireGroundBomb() {
    if (state.phase !== 1 || state.respawnMs > 0 || !state.groundGunArmed) return false;
    if (state.groundGunCd > 0) return false;
    const hPlane = SKY_HANGAR_CATALOG.planes.find((pl) => pl.id === state.hangar.plane) || SKY_HANGAR_CATALOG.planes[0];
    const hSk = state.hangar.skills || {};
    const spreadRank = hSk.spread || 0;
    const useTriple = spreadRank >= 2;
    const useTwin = spreadRank >= 1 || state.weaponTier >= 3;
    const offsets = useTriple ? [-16, 0, 16] : (useTwin ? [-11, 11] : [0]);
    const dmg = Math.max(1, Math.round((hPlane.bombDmg || 1) + (hSk.bomb_dmg || 0)));
    for (const ox of offsets) {
      const sx = state.px + ox;
      const sy = state.py - 14;
      state.bombs.push({
        sx,
        sy,
        tx: sx + ox * 1.15,
        ty: sy - GROUND_BOMB_RANGE,
        x: sx,
        y: sy,
        ox,
        t: 0,
        dur: 470,
        z: 1,
        r: useTwin ? 5.5 : 6.5,
        dmg,
      });
    }
    const rofMult = (hPlane.fireMult || 1) * (1 + (hSk.fire_rate || 0) * 0.18) * (1 + (state.runPerks.overclock || 0) * 0.25);
    state.groundGunCd = Math.max(70, Math.round(165 / rofMult));
    if (sfx.dit) sfx.dit();
    return true;
  }

  function handleCanvasTap(cx, cy) {
    if (state.perkDraft && state.perkDraft.rects) {
      for (let i = 0; i < state.perkDraft.rects.length; i++) {
        const r = state.perkDraft.rects[i];
        if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) {
          return chooseBossPerk(i);
        }
      }
      return true; // swallow tap while perk draft is open
    }
    for (const r of [state.groundAlertRect, state.groundGunPillRect]) {
      if (!r) continue;
      if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) {
        if (!state.groundGunArmed) return unlockGroundGun();
        return fireGroundBomb();
      }
    }
    return false;
  }

  function commitMorseChar(ch) {
    if (!ch || state.phase !== 1 || state.respawnMs > 0) return false;
    // Track radio brevity codes (SOS / EMP / FOX)
    state.recentChars = (state.recentChars + ch).slice(-4);
    state.recentCharsMs = 2600;
    for (const bc of BREVITY_CODES) {
      if (state.recentChars.endsWith(bc)) {
        state.recentChars = '';
        triggerBrevityCode(bc);
        if (state.mp.enabled) onSkySync({ kind: 'brevity', code: bc });
        return true;
      }
    }

    // 1. Check active Boss hardpoints first
    if (state.boss) {
      const b = state.boss;
      const wingsAlive = b.parts.some((p) => p.id !== 'core' && p.alive);
      for (const part of b.parts) {
        if (!part.alive) continue;
        if (part.id === 'core' && wingsAlive) continue;
        const needed = part.code[part.matched];
        if (needed === ch) {
          part.matched++;
          observeBkt(ch, true, 1600);
          const hx = b.x + part.ox;
          const hy = b.y + part.oy;
          const bCol = part.id === 'core' ? '#facc15' : '#38bdf8';
          fireHomingBolt(hx, hy, bCol, part.id === 'core');
          if (state.mp.enabled) {
            onSkySync({
              kind: 'shot',
              fx: state.px / Math.max(1, state.w),
              fy: state.py / Math.max(1, state.h),
              tx: hx / Math.max(1, state.w),
              ty: hy / Math.max(1, state.h),
              color: bCol,
              isBomb: part.id === 'core',
              partId: part.id,
              ch,
            });
          }
          if (sfx.clear) sfx.clear();
          if (part.matched >= part.code.length) {
            part.alive = false;
            addExplosion(hx, hy, '#facc15', 30, 80); spawnKillEffect(hx, hy, 1.2);
            state.shakeMs = 240;
            state.shakeMag = 7;
            if (part.id === 'core') {
              addExplosion(b.x, b.y, '#fb7185', 48, 130); spawnKillEffect(b.x, b.y, 1.75);
              if (state.mp.enabled && state.mp.isHost) {
                onSkySync({ kind: 'fx', x: b.x / state.w, y: b.y / state.h, color: '#fb7185', r: 130, text: 'DREADNOUGHT DOWN!' });
              }
              state.boss = null;
              awardKill(b.x, b.y, 1200, true, true);
            } else {
              if (state.mp.enabled && state.mp.isHost) {
                onSkySync({ kind: 'fx', x: hx / state.w, y: hy / state.h, color: '#facc15', r: 80, text: 'TURRET DOWN!' });
              }
              awardKill(hx, hy, 300, false, false);
              const stillWings = b.parts.some((p) => p.id !== 'core' && p.alive);
              if (!stillWings) {
                setBanner('⚡ BOSS CORE EXPOSED — KEY CORE CALLSIGN!', '#facc15', 2200);
              }
            }
          }
          return true;
        }
      }
    }

    // 1b. Ground gun arming code (Deimos Rising style: key code to arm air-to-ground ordnance)
    const hasGroundActive = state.enemies.some((e) => e.kind === 'ground');
    if (hasGroundActive && !state.groundGunArmed) {
      const armNeed = state.groundGunArmCode[state.groundGunArmMatched];
      if (armNeed === ch) {
        state.groundGunArmMatched++;
        if (sfx.clear) sfx.clear();
        if (state.groundGunArmMatched >= state.groundGunArmCode.length) {
          unlockGroundGun();
        } else {
          addFloater(state.px, state.py - 28, `ARM ${state.groundGunArmCode.slice(0, state.groundGunArmMatched)}…`, '#4ade80');
        }
        return true;
      }
    }

    // 2. Check partially-locked ground turrets (only if armed), then lowest air fighter, then fresh ground turret (only if armed)
    const partialGround = state.groundGunArmed
      ? state.enemies
          .filter((e) => e.kind === 'ground' && e.matched > 0 && e.code[e.matched] === ch)
          .sort((a, b) => b.y - a.y)
      : [];
    const matchingAir = state.enemies
      .filter((e) => e.kind === 'air' && e.code === ch)
      .sort((a, b) => b.y - a.y);
    const freshGround = state.groundGunArmed
      ? state.enemies
          .filter((e) => e.kind === 'ground' && e.matched === 0 && e.code[0] === ch)
          .sort((a, b) => b.y - a.y)
      : [];

    const target = partialGround[0] || matchingAir[0] || freshGround[0];
    if (target) {
      const reactMs = state.timeMs - target.spawnTime;
      if (reactMs > 50 && reactMs < state.fastestMs) state.fastestMs = reactMs;
      observeBkt(ch, true, reactMs);

      if (target.kind === 'air') {
        fireHomingBolt(target.x, target.y, '#38bdf8', false);
        if (state.mp.enabled) {
          onSkySync({
            kind: 'shot',
            fx: state.px / Math.max(1, state.w),
            fy: state.py / Math.max(1, state.h),
            tx: target.x / Math.max(1, state.w),
            ty: target.y / Math.max(1, state.h),
            color: '#38bdf8',
            isBomb: false,
            targetId: target.id,
            ch,
          });
        }
        target.hp--;
        if (sfx.clear) sfx.clear();
        if (target.hp <= 0) {
          addExplosion(target.x, target.y, target.isAce ? '#f472b6' : '#38bdf8', 20, 56); spawnKillEffect(target.x, target.y, target.isAce ? 1.25 : 1.0);
          if (state.mp.enabled && state.mp.isHost) {
            onSkySync({ kind: 'fx', x: target.x / state.w, y: target.y / state.h, color: target.isAce ? '#f472b6' : '#38bdf8', r: 56 });
          }
          state.enemies = state.enemies.filter((e) => e.id !== target.id);
          awardKill(target.x, target.y, target.isAce ? 260 : 120, false, false);
          // Chain Arc Capstone + Arc Surge perk: plasma lightning jumps to nearby air targets
          const arcBounces = (state.hangar.skills?.chain_arc || 0) + (state.runPerks.arc_surge || 0);
          if (arcBounces > 0 && (!state.mp.enabled || state.mp.isHost)) {
            let fromX = target.x, fromY = target.y;
            for (let b = 0; b < arcBounces; b++) {
              const near = state.enemies
                .filter((e) => e.kind === 'air')
                .sort((a, c) => Math.hypot(a.x - fromX, a.y - fromY) - Math.hypot(c.x - fromX, c.y - fromY))[0];
              if (!near || Math.hypot(near.x - fromX, near.y - fromY) > 230) break;
              state.arcBolts.push({ x1: fromX, y1: fromY, x2: near.x, y2: near.y, life: 280, maxLife: 280 });
              fromX = near.x; fromY = near.y;
              near.hp--;
              addExplosion(near.x, near.y, '#38bdf8', 16, 46);
              if (near.hp <= 0) {
                spawnKillEffect(near.x, near.y, 0.9);
                state.enemies = state.enemies.filter((e) => e.id !== near.id);
                awardKill(near.x, near.y, near.isAce ? 220 : 110, false, false);
              }
            }
          }
        } else {
          // Ace enemy changes letter on 2nd hit
          target.code = pickWaveLetter();
          addExplosion(target.x, target.y, '#facc15', 10, 34);
          addFloater(target.x, target.y - 18, 'ARMOR CRACK!', '#facc15');
        }
      } else {
        target.matched++;
        fireHomingBolt(target.x, target.y, '#fb923c', true);
        if (state.mp.enabled) {
          onSkySync({
            kind: 'shot',
            fx: state.px / Math.max(1, state.w),
            fy: state.py / Math.max(1, state.h),
            tx: target.x / Math.max(1, state.w),
            ty: target.y / Math.max(1, state.h),
            color: '#fb923c',
            isBomb: true,
            targetId: target.id,
            ch,
          });
        }
        if (sfx.clear) sfx.clear();
        if (target.matched >= target.code.length) {
          addExplosion(target.x, target.y, '#fb923c', 32, 86); spawnKillEffect(target.x, target.y, 1.15);
          if (state.mp.enabled && state.mp.isHost) {
            onSkySync({ kind: 'fx', x: target.x / state.w, y: target.y / state.h, color: '#fb923c', r: 86 });
          }
          state.shakeMs = 200;
          state.shakeMag = 6;
          state.enemies = state.enemies.filter((e) => e.id !== target.id);
          if (!state.enemies.some((e) => e.kind === 'ground')) {
            state.groundGunArmed = false;
            state.groundGunArmMatched = 0;
            state.groundGunArmCode = pickArmCode(state.groundGunArmCode);
            setBanner('✅ ZONE CLEAR — RESUMING FLIGHT', '#38bdf8', 1700);
          }
          awardKill(target.x, target.y, 280, true, false);
        }
      }
      return true;
    }

    if (hasGroundActive && !state.groundGunArmed && state.enemies.some((e) => e.kind === 'ground' && e.code[0] === ch)) {
      addFloater(state.px, state.py - 28, `ARM GUN: ${state.groundGunArmCode}`, '#facc15');
      if (sfx.miss) sfx.miss();
      return false;
    }

    // Miss — brief weapon heat drop + BKT negative observation on lowest active target
    const lowestAir = state.enemies.filter((e) => e.kind === 'air').sort((a, b) => b.y - a.y)[0];
    if (lowestAir) observeBkt(lowestAir.code, false, 4000);
    else state.bkt.flow = Math.max(0.05, state.bkt.flow - 0.08);
    state.combo = 0;
    state.weaponTier = Math.max(1, state.weaponTier - 1);
    addFloater(state.px, state.py - 28, `${ch}? MISS`, '#f87171');
    if (sfx.miss) sfx.miss();
    return false;
  }

  function tapMorse(isDah) {
    if (state.phase !== 1 || state.respawnMs > 0) return;
    if (state.morseBuf.length >= 6) state.morseBuf = '';
    state.morseBuf += isDah ? '-' : '.';
    state.morseTimeoutMaxMs = adaptiveCommitMs(state.morseBuf);
    state.morseTimeoutMs = state.morseTimeoutMaxMs;
    if (isDah) sfx.dah?.(); else sfx.dit?.();
  }

  function commitMorseBuffer() {
    if (!state.morseBuf) return false;
    const ch = MORSE_TO_CHAR[state.morseBuf] || '';
    state.morseBuf = '';
    state.morseTimeoutMs = 0;
    if (ch) return commitMorseChar(ch);
    state.combo = 0;
    if (sfx.miss) sfx.miss();
    return false;
  }

  function clearMorseBuffer() {
    state.morseBuf = '';
    state.morseTimeoutMs = 0;
  }

  function usePowerup(kind) {
    if (state.phase !== 1) return false;
    if (kind === 0) { // EMP
      state.eBullets = [];
      for (const e of state.enemies) e.y = Math.max(24, e.y - 90);
      state.rings.push({ x: state.px, y: state.py, r: 10, maxR: Math.max(state.w, state.h) * 0.7, life: 480, maxLife: 480, color: '#facc15' });
      setBanner('⚡ EMP SHOCKWAVE!', '#facc15', 1400);
      return true;
    }
    if (kind === 1) { // Freeze
      state.freezeMs = Math.max(state.freezeMs, 6000);
      setBanner('❄️ CRYO FREEZE 6S!', '#38bdf8', 1400);
      return true;
    }
    if (kind === 2) { // Zap lowest enemy
      const sorted = [...state.enemies].sort((a, b) => b.y - a.y);
      if (sorted[0]) {
        const t = sorted[0];
        fireHomingBolt(t.x, t.y, '#c084fc', true);
        addExplosion(t.x, t.y, '#c084fc', 26, 70); spawnKillEffect(t.x, t.y, 0.95);
        state.enemies = state.enemies.filter((e) => e.id !== t.id);
        awardKill(t.x, t.y, 200, t.kind === 'ground', false);
      }
      return true;
    }
    if (kind === 3) { // Fever
      state.feverMs = Math.max(state.feverMs, 8000);
      state.weaponTier = 4;
      setBanner('🔥 SUGAR FEVER OVERDRIVE!', '#f472b6', 1600);
      return true;
    }
    return false;
  }

  function injectRivalAttack(fromName, power = 1) {
    if (state.phase !== 1) return;
    const count = Math.min(3, Math.max(1, power | 0));
    for (let i = 0; i < count; i++) {
      spawnAirEnemy({ isAce: true, fromName });
    }
    setBanner(`⚔️ ${fromName || 'RIVAL'} SENT ${count}× ACE SQUADRON!`, '#fb7185', 2200);
  }

  function setMultiplayer(cfg = {}) {
    state.mp.enabled = Boolean(cfg.enabled);
    state.mp.isHost = cfg.isHost !== false;
    state.mp.selfId = cfg.selfId || '';
    state.mp.worldSyncMs = 0;
    state.mp.wingSyncMs = 0;
    if (!state.mp.enabled) {
      state.mp.peers.clear();
    }
  }

  function handleSkySync(msg) {
    if (!msg || !state.mp.enabled) return;
    const fromId = msg.from_id || '';
    const fromName = msg.from_name || 'Wingman';
    const w = Math.max(1, state.w);
    const h = Math.max(1, state.h);

    if (msg.kind === 'wing' && fromId && fromId !== state.mp.selfId) {
      let peer = state.mp.peers.get(fromId);
      const tx = Math.max(20, Math.min(w - 20, Number(msg.x || 0.5) * w));
      const ty = Math.max(40, Math.min(h - 24, Number(msg.y || 0.8) * h));
      if (!peer) {
        peer = {
          id: fromId,
          name: fromName,
          color: peerColor(fromId),
          x: tx, y: ty, tx, ty,
          vx: 0, vy: 0,
          bank: 0, tbank: 0,
          shields: 3, maxShields: 3, weaponTier: 1,
          morseBuf: '', alive: true, lastSeen: state.timeMs,
        };
        state.mp.peers.set(fromId, peer);
      }
      peer.name = fromName;
      peer.tx = tx;
      peer.ty = ty;
      peer.vx = Number(msg.vx || 0) * w;
      peer.vy = Number(msg.vy || 0) * h;
      peer.tbank = Number(msg.bank || 0);
      peer.shields = Number(msg.shields ?? 3);
      peer.maxShields = Number(msg.maxShields ?? 3);
      peer.weaponTier = Number(msg.weaponTier ?? 1);
      peer.morseBuf = typeof msg.morseBuf === 'string' ? msg.morseBuf : '';
      peer.alive = msg.alive !== false;
      peer.lastSeen = state.timeMs;
      return;
    }

    if (msg.kind === 'world' && !state.mp.isHost) {
      if (typeof msg.scrollY === 'number') {
        const diff = msg.scrollY - state.scrollY;
        state.scrollY = Math.abs(diff) > 120 ? msg.scrollY : state.scrollY + diff * 0.45;
      }
      if (typeof msg.wave === 'number') state.wave = msg.wave;
      if (typeof msg.waveClears === 'number') state.waveClears = msg.waveClears;
      if (typeof msg.waveTarget === 'number') state.waveTarget = msg.waveTarget;
      if (typeof msg.freezeMs === 'number') state.freezeMs = Math.max(state.freezeMs, msg.freezeMs);
      if (Array.isArray(msg.enemies)) {
        state.enemies = msg.enemies.map((e) => ({
          id: e.id,
          kind: e.k === 'g' ? 'ground' : 'air',
          x: e.x * w,
          baseX: e.x * w,
          y: e.y * h,
          vy: e.vy || 60,
          swayAmp: 0,
          swayFreq: 0,
          age: 0,
          code: e.c || 'E',
          matched: e.m | 0,
          hp: e.hp || 1,
          isAce: Boolean(e.a),
          fromName: e.fn || '',
          angle: e.ang || 0,
          fireCd: 9999,
          spawnTime: state.timeMs - 300,
        }));
      }
      if (msg.boss) {
        const b = msg.boss;
        state.boss = {
          x: b.x * w,
          y: b.y * h,
          targetY: b.y * h,
          vx: 0,
          age: 0,
          fireCd: 9999,
          parts: (b.parts || []).map((p) => ({
            id: p.id, ox: p.ox, oy: p.oy, code: p.c, matched: p.m | 0, alive: Boolean(p.a),
          })),
        };
      } else {
        state.boss = null;
      }
      if (Array.isArray(msg.eBullets)) {
        state.eBullets = msg.eBullets.map((eb) => ({
          x: eb.x * w,
          y: eb.y * h,
          vx: (eb.vx || 0) * w,
          vy: (eb.vy || 0) * h,
          r: eb.r || 4.5,
          color: eb.col || '#fb7185',
        }));
      }
      return;
    }

    if (msg.kind === 'shot' && fromId !== state.mp.selfId) {
      const peer = state.mp.peers.get(fromId);
      const sx = peer ? peer.x : (Number(msg.fx || 0.5) * w);
      const sy = peer ? (peer.y - 16) : (Number(msg.fy || 0.8) * h - 16);
      const tx = Number(msg.tx || 0.5) * w;
      const ty = Number(msg.ty || 0.3) * h;
      const col = peer ? peer.color : (msg.color || '#22d3ee');
      state.bullets.push({
        x: sx, y: sy, tx, ty,
        color: col,
        isBomb: Boolean(msg.isBomb),
        fromName,
        life: 280,
        maxLife: 280,
      });
      addExplosion(tx, ty, col, 8, 28);
      if (sfx.fire) sfx.fire();

      // Authoritative Host applies teammate's lock/kill onto shared enemies & boss!
      if (state.mp.isHost && state.phase === 1) {
        if (msg.partId && state.boss) {
          const part = state.boss.parts.find((p) => p.id === msg.partId && p.alive);
          if (part && part.code[part.matched] === msg.ch) {
            part.matched++;
            const hx = state.boss.x + part.ox;
            const hy = state.boss.y + part.oy;
            if (part.matched >= part.code.length) {
              part.alive = false;
              addExplosion(hx, hy, '#facc15', 28, 76);
              if (part.id === 'core') {
                addExplosion(state.boss.x, state.boss.y, '#fb7185', 44, 120);
                onSkySync({ kind: 'fx', x: state.boss.x / w, y: state.boss.y / h, color: '#fb7185', r: 120, text: `${fromName} KILLED BOSS!` });
                addFloater(state.boss.x, state.boss.y - 18, `🏆 ${fromName} KILLED BOSS!`, col);
                state.boss = null;
                state.bossesBeaten++;
                state.wave++;
                state.waveClears = 0;
                state.waveTarget = 10 + state.wave * 2;
                setBanner(`🏆 WAVE ${state.wave} — ${BIOMES[(state.wave - 1) % BIOMES.length].name}`, '#4ade80', 2200);
              } else {
                onSkySync({ kind: 'fx', x: hx / w, y: hy / h, color: '#facc15', r: 76, text: `${fromName} TURRET!` });
              }
            }
          }
        } else if (msg.targetId != null) {
          const t = state.enemies.find((e) => e.id === msg.targetId);
          if (t) {
            if (t.kind === 'air') {
              t.hp--;
              if (t.hp <= 0) {
                addExplosion(t.x, t.y, col, 18, 52);
                addFloater(t.x, t.y - 14, `✦ ${fromName}`, col);
                onSkySync({ kind: 'fx', x: t.x / w, y: t.y / h, color: col, r: 52 });
                state.enemies = state.enemies.filter((e) => e.id !== t.id);
                state.waveClears++;
                if (!state.boss && state.waveClears >= state.waveTarget) {
                  if (state.wave % 3 === 0) spawnBoss();
                  else {
                    state.wave++;
                    state.waveClears = 0;
                    state.waveTarget = 10 + state.wave * 2;
                    setBanner(`✈️ WAVE ${state.wave} — ${BIOMES[(state.wave - 1) % BIOMES.length].name}`, '#38bdf8', 2200);
                  }
                }
              } else {
                t.code = pickWaveLetter();
              }
            } else if (t.code[t.matched] === msg.ch) {
              t.matched++;
              if (t.matched >= t.code.length) {
                addExplosion(t.x, t.y, '#fb923c', 30, 82);
                addFloater(t.x, t.y - 14, `💥 ${fromName}`, col);
                onSkySync({ kind: 'fx', x: t.x / w, y: t.y / h, color: '#fb923c', r: 82 });
                state.enemies = state.enemies.filter((e) => e.id !== t.id);
                state.waveClears++;
              }
            }
          }
        }
      }
      return;
    }

    if (msg.kind === 'fx') {
      const fx = Number(msg.x || 0.5) * w;
      const fy = Number(msg.y || 0.3) * h;
      addExplosion(fx, fy, msg.color || '#38bdf8', 22, Number(msg.r || 60));
      if (msg.text) addFloater(fx, fy - 18, msg.text, msg.color || '#facc15');
      if (sfx.explode) sfx.explode();
      return;
    }

    if (msg.kind === 'host_down') {
      state.mp.hostAlive = false;
      if (!state.mp.isHost && state.phase === 1) {
        if (state.respawnMs > 0) {
          state.respawnMs = 0;
          state.phase = 3;
          onGameOver(getSnapshot());
        } else {
          setBanner('⚠️ LEAD PILOT DOWN — NO MORE RESPAWNS!', '#f43f5e', 2800);
        }
      }
      return;
    }

    if (msg.kind === 'brevity' && msg.code) {
      if (msg.code === 'EMP') {
        state.freezeMs = Math.max(state.freezeMs, 4500);
        state.eBullets = [];
        setBanner(`📻 ${fromName} CALLED EMP — RADAR FROZEN!`, '#38bdf8', 2200);
      } else if (msg.code === 'FOX') {
        for (const ox of [-70, 70]) {
          state.wingmen.push({ x: Math.max(36, Math.min(w - 36, w * 0.5 + ox)), y: h + 40, vy: -390 });
        }
        setBanner(`📻 ${fromName} CALLED FOX-3 AIRSTRIKE!`, '#facc15', 2200);
      } else if (msg.code === 'SOS') {
        state.eBullets = [];
        setBanner(`📻 ${fromName} CALLED SOS — BULLETS CLEARED!`, '#22d3ee', 2000);
      }
    }
  }

  function step(dtMs) {
    if (state.phase !== 1) return;
    if (state.perkDraft) {
      state.timeMs += dtMs;
      return;
    }
    const dt = Math.min(0.05, dtMs / 1000);
    state.timeMs += dtMs;
    const slowScale = state.freezeMs > 0 ? 0.32 : 1.0;

    if (state.freezeMs > 0) state.freezeMs = Math.max(0, state.freezeMs - dtMs);
    if (state.feverMs > 0) state.feverMs = Math.max(0, state.feverMs - dtMs);
    if (state.invulnMs > 0) state.invulnMs = Math.max(0, state.invulnMs - dtMs);
    if (state.respawnMs > 0) {
      state.respawnMs = Math.max(0, state.respawnMs - dtMs);
      if (state.respawnMs === 0) {
        if (state.mp.hostAlive) {
          state.px = state.w * 0.5;
          state.py = state.h - 86;
          state.pvx = 0;
          state.pvy = 0;
          state.bank = 0;
          state.shields = state.maxShields;
          state.invulnMs = 2600;
          state.rings.push({ x: state.px, y: state.py, r: 8, maxR: 96, life: 420, maxLife: 420, color: '#22d3ee' });
          setBanner('✈️ REDEPLOYED — 3 LIVES!', '#22d3ee', 1800);
          if (sfx.powerup) sfx.powerup('respawn');
        } else {
          state.phase = 3;
          onGameOver(getSnapshot());
          return;
        }
      }
    }
    if (state.shakeMs > 0) state.shakeMs = Math.max(0, state.shakeMs - dtMs);
    if (state.flashMs > 0) state.flashMs = Math.max(0, state.flashMs - dtMs);
    if (state.comboMs > 0) {
      state.comboMs = Math.max(0, state.comboMs - dtMs);
      if (state.comboMs === 0) state.combo = 0;
    }
    if (state.recentCharsMs > 0) {
      state.recentCharsMs = Math.max(0, state.recentCharsMs - dtMs);
      if (state.recentCharsMs === 0) state.recentChars = '';
    }

    // Morse auto-commit timeout
    if (state.morseBuf.length > 0 && state.morseTimeoutMs > 0) {
      state.morseTimeoutMs -= dtMs;
      if (state.morseTimeoutMs <= 0) commitMorseBuffer();
    }

    // Pause map scroll when ground targets (Deimos Rising turrets) are on screen
    const hasGroundTarget = state.enemies.some((e) => e.kind === 'ground');
    state.mapPaused = hasGroundTarget;
    const scrollSpd = hasGroundTarget ? 0 : (88 + state.wave * 6) * slowScale;
    state.scrollY += scrollSpd * dt;
    if (scrollSpd > 0) {
      for (const p of state.terrainProps) {
        p.y += scrollSpd * dt;
        if (p.y > state.h + 80) {
          p.y = -80 - rand() * 40;
          p.x = rand() * state.w;
        }
      }
    }

    // Player movement (WASD / Arrows / Touch-drag + gentle auto-dodge from incoming bullets when idle)
    const _hPlane = SKY_HANGAR_CATALOG.planes.find((pl) => pl.id === state.hangar.plane) || SKY_HANGAR_CATALOG.planes[0];
    const _hSk = state.hangar.skills || {};
    const afterbRank = _hSk.afterburner || 0;
    const moveSpd = 320 * (_hPlane.speedMult || 1) * (1 + afterbRank * 0.12) * (1 + (state.runPerks.overclock || 0) * 0.15);
    let ix = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
    let iy = (state.keys.down ? 1 : 0) - (state.keys.up ? 1 : 0);
    if (state.dragActive) {
      const dx = state.dragX - state.px;
      const dy = (state.dragY - 28) - state.py;
      state.px += dx * Math.min(1, dt * 14);
      state.py += dy * Math.min(1, dt * 14);
      state.bank += (Math.max(-1, Math.min(1, dx / 45)) - state.bank) * Math.min(1, dt * 10);
    } else if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy) || 1;
      state.px += (ix / len) * moveSpd * dt;
      state.py += (iy / len) * moveSpd * dt;
      state.bank += (ix - state.bank) * Math.min(1, dt * 10);
    } else if (state.tiltActive) {
      const tiltSpd = 360;
      const tx = Math.max(-1, Math.min(1, state.tiltX));
      const ty = Math.max(-1, Math.min(1, state.tiltY));
      state.px += tx * tiltSpd * dt;
      state.py += ty * tiltSpd * dt;
      state.bank += (tx - state.bank) * Math.min(1, dt * 12);
    } else {
      // Gentle auto-weave when steering keys aren't pressed (keeps mobile/straight-key play alive)
      let dodgeX = 0;
      for (const eb of state.eBullets) {
        const dy = state.py - eb.y;
        const dx = state.px - eb.x;
        if (dy > 0 && dy < 150 && Math.abs(dx) < 58) {
          dodgeX += dx >= 0 ? 1 : -1;
        }
      }
      if (dodgeX !== 0) state.pvx += Math.sign(dodgeX) * 520 * dt;
      state.px += state.pvx * dt;
      state.pvx *= Math.pow(0.08, dt);
      state.bank += (Math.max(-1, Math.min(1, state.pvx / 200)) - state.bank) * Math.min(1, dt * 8);
    }
    state.px = Math.max(30, Math.min(state.w - 30, state.px));
    state.py = Math.max(hasGroundTarget ? state.h * 0.14 : state.h * 0.42, Math.min(state.h - 38, state.py));

    // Equipped engine trail / bloom particles
    const _trail = SKY_HANGAR_CATALOG.trails.find((tr) => tr.id === state.hangar.trail);
    if (_trail && _trail.id !== 'none' && state.respawnMs <= 0) {
      state.trailAccumMs += dtMs;
      if (state.trailAccumMs >= 36) {
        state.trailAccumMs = 0;
        const col = _trail.colors[Math.floor(state.timeMs / 90) % _trail.colors.length];
        state.particles.push({
          x: state.px + (rand() - 0.5) * 10,
          y: state.py + 20,
          vx: (rand() - 0.5) * 18,
          vy: 75 + rand() * 45,
          life: 240 + rand() * 140,
          maxLife: 380,
          size: _trail.id === 'rainbow' ? 5.5 : 4.2,
          color: col,
        });
      }
    }

    const isSimOwner = !state.mp.enabled || state.mp.isHost;

    // Spawners (Host-authoritative; scales with player count & Bayesian Flow!)
    if (isSimOwner && !state.boss) {
      const flow = state.bkt.flow;
      const extraPlayers = state.mp.enabled ? state.mp.peers.size : 0;
      const bktBonus = Math.floor(flow * 2.2);
      const baseMaxAir = 2 + Math.floor(state.wave / 2) + bktBonus;
      const maxAir = Math.min(16, baseMaxAir + extraPlayers * Math.max(2, Math.ceil(baseMaxAir * 0.65)));
      const airCount = state.enemies.filter((e) => e.kind === 'air').length;
      state.spawnTimerMs -= dtMs * slowScale;
      if (state.spawnTimerMs <= 0 && airCount < maxAir) {
        spawnAirEnemy();
        if (extraPlayers >= 1 && maxAir - airCount >= 2 && rand() < 0.65) {
          spawnAirEnemy();
        }
        state.spawnTimerMs = Math.max(300, (2650 - state.wave * 140) / ((0.85 + flow * 0.95) * (1 + extraPlayers * 0.7)));
      }
      state.groundTimerMs -= dtMs * slowScale;
      const baseGround = (state.wave >= 3 || flow >= 0.95) ? 2 : 1;
      const maxGround = Math.min(4, baseGround + Math.floor((extraPlayers + 1) / 2));
      const gCount = state.enemies.filter((e) => e.kind === 'ground').length;
      if (state.groundTimerMs <= 0 && gCount < maxGround) {
        spawnGroundTurret();
        if (gCount === 0 && !state.groundGunArmed) {
          setBanner(`⚠️ GROUND TARGET — ARM GUN: ${state.groundGunArmCode}`, '#fb923c', 2600);
        }
        state.groundTimerMs = Math.max(3400, (8200 - state.wave * 280) / ((0.85 + flow * 0.65) * (1 + extraPlayers * 0.35)));
      }
    }

    // Update enemies
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      e.age += dt * slowScale;
      if (e.kind === 'ground') {
        const stopY = e.stopY ?? (state.h * 0.22);
        if (e.y < stopY) e.y = Math.min(stopY, e.y + e.vy * slowScale * dt);
      } else {
        e.y += e.vy * slowScale * dt;
      }
      if (isSimOwner) {
        if (e.kind === 'air') {
          e.x = e.baseX + Math.sin(e.age * e.swayFreq) * e.swayAmp;
          e.x = Math.max(34, Math.min(state.w - 34, e.x));
          if (state.wave >= 2 || state.bkt.flow >= 0.65) {
            e.fireCd -= dtMs * slowScale;
            if (e.fireCd <= 0 && e.y > 24 && e.y < state.h - 160) {
              const ang = Math.atan2(state.py - e.y, state.px - e.x);
              const spd = 95 + Math.min(85, (state.wave - 1) * 10);
              state.eBullets.push({
                x: e.x, y: e.y + 12,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                r: 4.5,
                color: '#fb7185',
              });
              e.fireCd = Math.max(1400, 3600 - state.wave * 200);
            }
          }
        } else {
          // Deimos Rising ground turret: slow sweeping arc spray
          const targetAng = Math.atan2(state.py - e.y, state.px - e.x);
          e.angle = targetAng;
          if (e.y >= (e.stopY ?? (state.h * 0.22)) - 6) {
            if (e.burstLeft > 0) {
              e.burstCd -= dtMs * slowScale;
              if (e.burstCd <= 0) {
                const span = 1.16; // ~66 deg sweeping arc
                const total = Math.max(2, e.arcTotal || 5);
                const frac = (e.arcIdx / (total - 1)) - 0.5;
                const ang = (e.arcCenter ?? targetAng) + frac * span * (e.arcDir || 1);
                e.angle = ang;
                const slowArcSpd = 66 + Math.min(26, state.wave * 3);
                state.eBullets.push({
                  x: e.x + Math.cos(ang) * 14,
                  y: e.y + Math.sin(ang) * 14,
                  vx: Math.cos(ang) * slowArcSpd,
                  vy: Math.sin(ang) * slowArcSpd,
                  r: 6,
                  color: '#fb923c',
                });
                e.arcIdx++;
                e.burstLeft--;
                e.burstCd = 190;
              }
            } else {
              e.fireCd -= dtMs * slowScale;
              if (e.fireCd <= 0) {
                e.arcTotal = 5 + Math.min(2, Math.floor(state.wave / 3));
                e.arcIdx = 0;
                e.arcCenter = targetAng;
                e.arcDir = (e.arcDir || 1) * -1;
                e.burstLeft = e.arcTotal;
                e.burstCd = 0;
                e.fireCd = Math.max(1950, 2900 - state.wave * 110);
              }
            }
          }
        }
      }
      // Collision with local player or escaped past bottom
      if (Math.hypot(e.x - state.px, e.y - state.py) < (e.kind === 'air' ? 28 : 22) && e.kind === 'air') {
        addExplosion(e.x, e.y, '#fb7185', 16, 46);
        if (isSimOwner) state.enemies.splice(i, 1);
        damagePlayer('COLLISION!');
        continue;
      }
      if (isSimOwner && e.y > state.h + 44) {
        if (e.kind === 'air') observeBkt(e.code, false, 5000);
        state.enemies.splice(i, 1);
      }
    }

    // Update boss (Host-authoritative)
    if (isSimOwner && state.boss) {
      const b = state.boss;
      b.age += dt * slowScale;
      if (b.y < b.targetY) {
        b.y = Math.min(b.targetY, b.y + 70 * dt);
      } else {
        b.x += b.vx * slowScale * dt;
        if (b.x < 120) { b.x = 120; b.vx = Math.abs(b.vx); }
        if (b.x > state.w - 120) { b.x = state.w - 120; b.vx = -Math.abs(b.vx); }
      }
      b.fireCd -= dtMs * slowScale;
      if (b.fireCd <= 0) {
        for (const spread of [-0.36, -0.18, 0, 0.18, 0.36]) {
          const ang = Math.PI * 0.5 + spread;
          state.eBullets.push({
            x: b.x, y: b.y + 34,
            vx: Math.cos(ang) * 160,
            vy: Math.sin(ang) * 160,
            r: 5.5,
            color: '#facc15',
          });
        }
        b.fireCd = 1550;
      }
    }

    // Smoothly extrapolate + interpolate teammate ships & emit high-rate sync packets
    if (state.mp.enabled) {
      const lerpAmt = Math.min(1, dt * 20);
      for (const peer of state.mp.peers.values()) {
        peer.tx = Math.max(20, Math.min(state.w - 20, peer.tx + (peer.vx || 0) * dt));
        peer.ty = Math.max(40, Math.min(state.h - 24, peer.ty + (peer.vy || 0) * dt));
        peer.x += (peer.tx - peer.x) * lerpAmt;
        peer.y += (peer.ty - peer.y) * lerpAmt;
        peer.bank += (peer.tbank - peer.bank) * lerpAmt;
      }
      state.mp.wingSyncMs += dtMs;
      if (state.mp.wingSyncMs >= 25) {
        const elapsedSec = Math.max(0.016, state.mp.wingSyncMs / 1000);
        const curVx = state.mp.lastPx != null ? (state.px - state.mp.lastPx) / elapsedSec : 0;
        const curVy = state.mp.lastPy != null ? (state.py - state.mp.lastPy) / elapsedSec : 0;
        state.mp.lastPx = state.px;
        state.mp.lastPy = state.py;
        state.mp.wingSyncMs = 0;
        const iw = 1 / Math.max(1, state.w);
        const ih = 1 / Math.max(1, state.h);
        onSkySync({
          kind: 'wing',
          x: +(state.px * iw).toFixed(4),
          y: +(state.py * ih).toFixed(4),
          vx: +(curVx * iw).toFixed(3),
          vy: +(curVy * ih).toFixed(3),
          bank: +state.bank.toFixed(2),
          shields: state.shields,
          maxShields: state.maxShields,
          weaponTier: state.weaponTier,
          morseBuf: state.morseBuf,
          alive: state.phase === 1 && state.respawnMs <= 0,
        });
      }
      if (state.mp.isHost) {
        state.mp.worldSyncMs += dtMs;
        if (state.mp.worldSyncMs >= 33) {
          state.mp.worldSyncMs = 0;
          const iw = 1 / Math.max(1, state.w);
          const ih = 1 / Math.max(1, state.h);
          onSkySync({
            kind: 'world',
            scrollY: Math.round(state.scrollY),
            wave: state.wave,
            waveClears: state.waveClears,
            waveTarget: state.waveTarget,
            freezeMs: Math.round(state.freezeMs),
            enemies: state.enemies.map((e) => ({
              id: e.id,
              k: e.kind === 'ground' ? 'g' : 'a',
              x: +(e.x * iw).toFixed(4),
              y: +(e.y * ih).toFixed(4),
              vy: Math.round(e.vy),
              c: e.code,
              m: e.matched,
              hp: e.hp,
              a: e.isAce ? 1 : 0,
              fn: e.fromName || '',
              ang: +(e.angle || 0).toFixed(2),
            })),
            boss: state.boss ? {
              x: +(state.boss.x * iw).toFixed(4),
              y: +(state.boss.y * ih).toFixed(4),
              parts: state.boss.parts.map((p) => ({
                id: p.id, ox: p.ox, oy: p.oy, c: p.code, m: p.matched, a: p.alive ? 1 : 0,
              })),
            } : null,
            eBullets: state.eBullets.slice(0, 36).map((eb) => ({
              x: +(eb.x * iw).toFixed(4),
              y: +(eb.y * ih).toFixed(4),
              vx: +(eb.vx * iw).toFixed(4),
              vy: +(eb.vy * ih).toFixed(4),
              r: eb.r,
              col: eb.color,
            })),
          });
        }
      }
    }

    // Update FOX wingmen
    for (let i = state.wingmen.length - 1; i >= 0; i--) {
      const wm = state.wingmen[i];
      wm.y += wm.vy * dt;
      for (let j = state.enemies.length - 1; j >= 0; j--) {
        const e = state.enemies[j];
        if (Math.hypot(e.x - wm.x, e.y - wm.y) < 76) {
          addExplosion(e.x, e.y, '#facc15', 22, 64); spawnKillEffect(e.x, e.y, 1.0);
          awardKill(e.x, e.y, 140, e.kind === 'ground', false);
          state.enemies.splice(j, 1);
        }
      }
      if (wm.y < -60) state.wingmen.splice(i, 1);
    }

    // Update enemy bullets (Chrono Field aura + Afterburner micro-hitbox)
    const chronoRank = _hSk.bullet_slow || 0;
    const chronoR = (chronoRank > 0 || state.runPerks.chrono_plus > 0)
      ? (95 + chronoRank * 25 + state.runPerks.chrono_plus * 30) : 0;
    const chronoFactor = chronoRank >= 2 ? 0.52 : (chronoRank >= 1 ? 0.68 : (state.runPerks.chrono_plus > 0 ? 0.72 : 1.0));
    const playerHitR = Math.max(9.5, 16 - afterbRank * 1.8);
    for (let i = state.eBullets.length - 1; i >= 0; i--) {
      const eb = state.eBullets[i];
      const distP = Math.hypot(eb.x - state.px, eb.y - state.py);
      const bSlow = (chronoR > 0 && distP < chronoR) ? chronoFactor : 1.0;
      eb.x += eb.vx * slowScale * bSlow * dt;
      eb.y += eb.vy * slowScale * bSlow * dt;
      if (distP < playerHitR) {
        state.eBullets.splice(i, 1);
        damagePlayer('DIRECT HIT!');
        continue;
      }
      if (eb.x < -20 || eb.x > state.w + 20 || eb.y < -20 || eb.y > state.h + 20) {
        state.eBullets.splice(i, 1);
      }
    }

    // Escort Drones (wingman skill + Drone Salvo perk)
    const droneCount = Math.min(3, (_hSk.wingman || 0) + (state.runPerks.drone_salvo || 0));
    if (droneCount > 0 && state.respawnMs <= 0) {
      const offsets = droneCount === 1 ? [-48] : (droneCount === 2 ? [-48, 48] : [-56, 0, 56]);
      state.escortDrones = offsets.map((ox, idx) => ({
        x: state.px + ox,
        y: state.py + (ox === 0 ? -42 : 8) + Math.sin(state.timeMs * 0.0055 + idx * 2.1) * 5,
      }));
      state.droneFireCd -= dtMs;
      if (state.droneFireCd <= 0 && isSimOwner) {
        const tgt = state.enemies.find((e) => e.kind === 'air')
          || state.enemies.find((e) => e.kind === 'ground')
          || (state.boss ? { x: state.boss.x, y: state.boss.y, isBossObj: true } : null);
        if (tgt) {
          for (const dr of state.escortDrones) {
            state.bullets.push({
              x: dr.x, y: dr.y - 12, tx: tgt.x, ty: tgt.y,
              color: '#22d3ee', isBomb: false, life: 170, maxLife: 170,
            });
          }
          if (!tgt.isBossObj && tgt.kind === 'air') {
            tgt.hp--;
            if (tgt.hp <= 0) {
              addExplosion(tgt.x, tgt.y, '#22d3ee', 16, 44);
              state.enemies = state.enemies.filter((e) => e.id !== tgt.id);
              awardKill(tgt.x, tgt.y, tgt.isAce ? 200 : 100, false, false);
            }
          } else if (!tgt.isBossObj && tgt.kind === 'ground') {
            tgt.hp -= 1;
            tgt.hitFlashMs = 80;
            addExplosion(tgt.x, tgt.y, '#22d3ee', 6, 20);
            if (tgt.hp <= 0) {
              addExplosion(tgt.x, tgt.y, '#fb923c', 28, 76);
              state.enemies = state.enemies.filter((e) => e.id !== tgt.id);
              awardKill(tgt.x, tgt.y, 260, true, false);
            }
          }
          state.droneFireCd = droneCount >= 2 ? 1750 : 2300;
        }
      }
    } else {
      state.escortDrones = [];
    }

    // Homing Micro-Missiles (missiles skill + Drone Salvo perk)
    const missileRank = _hSk.missiles || 0;
    if (missileRank > 0 && state.respawnMs <= 0 && isSimOwner) {
      state.missileCd -= dtMs;
      if (state.missileCd <= 0 && (state.enemies.length > 0 || state.boss)) {
        const salvo = missileRank >= 3 ? 2 : 1;
        for (let m = 0; m < salvo; m++) {
          const ox = salvo === 2 ? (m === 0 ? -24 : 24) : 0;
          state.missiles.push({
            x: state.px + ox,
            y: state.py - 14,
            vx: ox * 4.5,
            vy: -190,
            life: 2600,
            dmg: 1 + (missileRank >= 2 ? 1 : 0),
          });
        }
        const baseCd = missileRank >= 3 ? 1800 : (missileRank === 2 ? 2600 : 3800);
        state.missileCd = Math.round(baseCd / (1 + (state.runPerks.drone_salvo || 0) * 0.35));
      }
    }
    for (let i = state.missiles.length - 1; i >= 0; i--) {
      const ms = state.missiles[i];
      ms.life -= dtMs;
      let targetObj = null;
      let bestD = 99999;
      for (const e of state.enemies) {
        const d = Math.hypot(e.x - ms.x, e.y - ms.y);
        if (d < bestD) { bestD = d; targetObj = e; }
      }
      if (!targetObj && state.boss) {
        targetObj = { x: state.boss.x, y: state.boss.y, isBossObj: true };
      }
      if (targetObj) {
        const desAng = Math.atan2(targetObj.y - ms.y, targetObj.x - ms.x);
        const curAng = Math.atan2(ms.vy, ms.vx);
        let diff = desAng - curAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const nextAng = curAng + Math.max(-5.2 * dt, Math.min(5.2 * dt, diff));
        const spd = 340;
        ms.vx = Math.cos(nextAng) * spd;
        ms.vy = Math.sin(nextAng) * spd;
      }
      ms.x += ms.vx * dt;
      ms.y += ms.vy * dt;
      if (rand() < 0.55) {
        state.particles.push({
          x: ms.x, y: ms.y, vx: (rand() - 0.5) * 18, vy: 28 + rand() * 20,
          life: 190, maxLife: 190, size: 3.2, color: '#fb923c',
        });
      }
      let hit = false;
      for (let j = state.enemies.length - 1; j >= 0; j--) {
        const e = state.enemies[j];
        if (Math.hypot(e.x - ms.x, e.y - ms.y) < 26) {
          hit = true;
          e.hp -= ms.dmg;
          e.hitFlashMs = 95;
          addExplosion(ms.x, ms.y, '#fb923c', 14, 38);
          if (e.hp <= 0) {
            spawnKillEffect(e.x, e.y, 1.0);
            state.enemies.splice(j, 1);
            awardKill(e.x, e.y, e.kind === 'ground' ? 280 : (e.isAce ? 220 : 110), e.kind === 'ground', false);
          }
          break;
        }
      }
      if (!hit && state.boss && Math.hypot(state.boss.x - ms.x, state.boss.y - ms.y) < 58) {
        hit = true;
        addExplosion(ms.x, ms.y, '#facc15', 16, 42);
        const b = state.boss;
        const livePart = b.parts.find((pt) => pt.id !== 'core' && pt.alive) || b.parts.find((pt) => pt.alive);
        if (livePart) {
          livePart.matched++;
          if (livePart.matched >= livePart.code.length) {
            livePart.alive = false;
            addExplosion(b.x + livePart.ox, b.y + livePart.oy, '#facc15', 26, 70);
            if (livePart.id === 'core') {
              state.boss = null;
              awardKill(b.x, b.y, 1200, true, true);
            } else {
              awardKill(b.x + livePart.ox, b.y + livePart.oy, 280, false, false);
            }
          }
        }
      }
      if (hit || ms.life <= 0 || ms.y < -40 || ms.x < -40 || ms.x > state.w + 40) {
        state.missiles.splice(i, 1);
      }
    }

    // Point-Defense Laser (point_def skill)
    const pdRank = _hSk.point_def || 0;
    if (pdRank > 0 && state.respawnMs <= 0) {
      state.pdCd -= dtMs;
      if (state.pdCd <= 0 && state.eBullets.length > 0) {
        let bestIdx = -1, bestDist = 175;
        for (let i = 0; i < state.eBullets.length; i++) {
          const d = Math.hypot(state.eBullets[i].x - state.px, state.eBullets[i].y - state.py);
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        if (bestIdx >= 0) {
          const eb = state.eBullets[bestIdx];
          state.pdBeams.push({ x1: state.px, y1: state.py - 10, x2: eb.x, y2: eb.y, life: 170, maxLife: 170 });
          addExplosion(eb.x, eb.y, '#22d3ee', 6, 20);
          state.eBullets.splice(bestIdx, 1);
          state.pdCd = pdRank >= 3 ? 1700 : (pdRank === 2 ? 2800 : 4200);
        }
      }
    }

    // Active ARC Orbital Laser Beam
    if (state.orbitalBeam) {
      const ob = state.orbitalBeam;
      ob.life -= dtMs;
      ob.x += ob.dir * (state.w * 0.42) * dt;
      if (ob.x > state.w - 40) { ob.x = state.w - 40; ob.dir = -1; }
      if (ob.x < 40) { ob.x = 40; ob.dir = 1; }
      // Vaporize enemy bullets inside beam
      for (let i = state.eBullets.length - 1; i >= 0; i--) {
        if (Math.abs(state.eBullets[i].x - ob.x) <= ob.width * 0.65) {
          addExplosion(state.eBullets[i].x, state.eBullets[i].y, '#facc15', 4, 14);
          state.eBullets.splice(i, 1);
        }
      }
      ob.tickCd -= dtMs;
      if (ob.tickCd <= 0 && isSimOwner) {
        ob.tickCd = 160;
        for (let j = state.enemies.length - 1; j >= 0; j--) {
          const e = state.enemies[j];
          if (Math.abs(e.x - ob.x) <= ob.width * 0.72) {
            e.hp -= (ob.rank >= 2 ? 2 : 1);
            e.hitFlashMs = 90;
            addExplosion(e.x, e.y, '#facc15', 10, 32);
            if (e.hp <= 0) {
              spawnKillEffect(e.x, e.y, 1.0);
              state.enemies.splice(j, 1);
              awardKill(e.x, e.y, e.kind === 'ground' ? 300 : 120, e.kind === 'ground', false);
            }
          }
        }
        if (state.boss && Math.abs(state.boss.x - ob.x) <= ob.width + 42) {
          const b = state.boss;
          const livePart = b.parts.find((pt) => pt.id !== 'core' && pt.alive) || b.parts.find((pt) => pt.alive);
          if (livePart && rand() < (ob.rank >= 2 ? 0.55 : 0.35)) {
            livePart.matched++;
            addExplosion(b.x + livePart.ox, b.y + livePart.oy, '#facc15', 14, 38);
            if (livePart.matched >= livePart.code.length) {
              livePart.alive = false;
              if (livePart.id === 'core') {
                state.boss = null;
                awardKill(b.x, b.y, 1200, true, true);
              } else {
                awardKill(b.x + livePart.ox, b.y + livePart.oy, 280, false, false);
              }
            }
          }
        }
      }
      if (ob.life <= 0) state.orbitalBeam = null;
    }

    // Decay PD laser beams & Chain Arc bolts
    for (let i = state.pdBeams.length - 1; i >= 0; i--) {
      state.pdBeams[i].life -= dtMs;
      if (state.pdBeams[i].life <= 0) state.pdBeams.splice(i, 1);
    }
    for (let i = state.arcBolts.length - 1; i >= 0; i--) {
      state.arcBolts[i].life -= dtMs;
      if (state.arcBolts[i].life <= 0) state.arcBolts.splice(i, 1);
    }

    // Ground gun cooldown & held arcade fire (infinite ammo while unlocked)
    if (state.groundGunCd > 0) state.groundGunCd = Math.max(0, state.groundGunCd - dtMs);
    if (state.bombKeyHeld && state.groundGunArmed && state.groundGunCd <= 0) {
      fireGroundBomb();
    }

    // Elliptic-curve limited-range ground bombs (Deimos Rising style)
    for (let i = state.bombs.length - 1; i >= 0; i--) {
      const bm = state.bombs[i];
      bm.t = Math.min(1, bm.t + dtMs / (bm.dur || 470));
      // Quarter-ellipse drop: forward progress eases in along sin(t*pi/2), altitude drops along sqrt(1 - t^2)
      const prog = Math.sin(bm.t * Math.PI * 0.5);
      const bow = Math.sin(bm.t * Math.PI) * ((bm.ox || 0) * 0.65);
      bm.x = bm.sx + (bm.tx - bm.sx) * prog + bow;
      bm.y = bm.sy + (bm.ty - bm.sy) * prog;
      bm.z = Math.sqrt(Math.max(0, 1 - bm.t * bm.t));

      let hit = false;
      const impacted = bm.t >= 1;
      if (bm.t >= 0.55) {
        const hitR = impacted ? 36 : 24;
        for (let j = state.enemies.length - 1; j >= 0; j--) {
          const e = state.enemies[j];
          if (e.kind !== 'ground') continue;
          if (Math.hypot(e.x - bm.x, e.y - bm.y) < hitR) {
            hit = true;
            e.hp -= (bm.dmg || 1);
            e.hitFlashMs = 95;
            addExplosion(bm.x, bm.y, '#fde047', 8, 24);
            if (sfx.clear) sfx.clear();
            if (e.hp <= 0) {
              addExplosion(e.x, e.y, '#fb923c', 32, 88); spawnKillEffect(e.x, e.y, 1.15);
              state.shakeMs = 220;
              state.shakeMag = 6;
              if (state.mp.enabled && state.mp.isHost) {
                onSkySync({ kind: 'fx', x: e.x / state.w, y: e.y / state.h, color: '#fb923c', r: 88 });
              }
              state.enemies.splice(j, 1);
              if (!state.enemies.some((en) => en.kind === 'ground')) {
                state.groundGunArmed = false;
                state.groundGunArmMatched = 0;
                state.groundGunArmCode = pickArmCode(state.groundGunArmCode);
                state.bombKeyHeld = false;
                setBanner('✅ ZONE CLEAR — RESUMING FLIGHT', '#38bdf8', 1700);
              }
              awardKill(e.x, e.y, 320, true, false);
            }
            if (!impacted) break;
          }
        }
      }
      if (hit || impacted) {
        if (!hit && impacted) {
          // Ground impact puff at the end of the limited elliptic arc
          addExplosion(bm.x, bm.y, '#fb923c', 5, 16);
        }
        state.bombs.splice(i, 1);
      }
    }

    // Decay ground turret hit flash
    for (const e of state.enemies) {
      if (e.hitFlashMs > 0) e.hitFlashMs = Math.max(0, e.hitFlashMs - dtMs);
    }

    // Update player laser/bomb beams
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      state.bullets[i].life -= dtMs;
      if (state.bullets[i].life <= 0) state.bullets.splice(i, 1);
    }

    // Update particles, rings, floaters
    for (let i = state.killFx.length - 1; i >= 0; i--) {
      state.killFx[i].life -= dtMs;
      if (state.killFx[i].life <= 0) state.killFx.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dtMs;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.rings.length - 1; i >= 0; i--) {
      const r = state.rings[i];
      r.life -= dtMs;
      r.r = r.maxR * (1 - r.life / r.maxLife);
      if (r.life <= 0) state.rings.splice(i, 1);
    }
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.life -= dtMs;
      f.y -= 36 * dt;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }
  }

  function drawFighter(ctx, x, y, bank, color, accent, scale = 1, flip = false) {
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.scale(1, -1);
    ctx.scale((1 - Math.abs(bank) * 0.18) * scale, scale);
    ctx.rotate(bank * 0.14);

    // Drop shadow (Deimos Rising depth cue)
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.moveTo(8, -14);
    ctx.lineTo(24, 14);
    ctx.lineTo(8, 22);
    ctx.lineTo(-8, 14);
    ctx.closePath();
    ctx.fill();

    // Swept wings
    ctx.fillStyle = color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(20, 8);
    ctx.lineTo(14, 15);
    ctx.lineTo(5, 10);
    ctx.lineTo(0, 17);
    ctx.lineTo(-5, 10);
    ctx.lineTo(-14, 15);
    ctx.lineTo(-20, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cockpit canopy
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(0, -4, 4, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Thruster flame
    const fl = 8 + Math.sin(state.timeMs * 0.045) * 4;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(-4, 14);
    ctx.lineTo(4, 14);
    ctx.lineTo(0, 14 + fl);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function measureMorseSymbols(code) {
    if (!code) return 0;
    const dotW = 6.5;
    const dashW = 14;
    const gap = 5;
    let total = 0;
    for (let i = 0; i < code.length; i++) {
      if (i > 0) total += gap;
      total += code[i] === '-' ? dashW : dotW;
    }
    return total;
  }

  function drawMorseSymbols(ctx, cx, cy, code, color) {
    if (!code) return;
    const dotR = 3.25;
    const dotW = 6.5;
    const dashW = 14;
    const dashH = 5.6;
    const gap = 5;
    let curX = cx - measureMorseSymbols(code) * 0.5;
    ctx.fillStyle = color;
    for (let i = 0; i < code.length; i++) {
      if (code[i] === '-') {
        ctx.beginPath();
        ctx.roundRect(curX, cy - dashH * 0.5, dashW, dashH, 2.8);
        ctx.fill();
        curX += dashW + gap;
      } else {
        ctx.beginPath();
        ctx.arc(curX + dotR, cy, dotR, 0, Math.PI * 2);
        ctx.fill();
        curX += dotW + gap;
      }
    }
  }

  function drawMorseTag(ctx, x, y, text, matched, isGround) {
    ctx.save();
    const label = text;
    const nextCh = isGround ? label[matched] : label;
    const pKnow = nextCh ? (state.bkt.pKnow[nextCh] ?? BKT_INIT) : BKT_INIT;
    const isMastered = pKnow >= BKT_MASTERY;
    const hintAlpha = isMastered ? 0 : (pKnow >= 0.80 ? 0.42 : 1.0);
    const mHint = (nextCh && hintAlpha > 0) ? (CHAR_TO_MORSE[nextCh] || '') : '';
    ctx.font = '900 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    const charW = 13;
    const textW = isGround ? (label.length * charW) : ctx.measureText(label).width;
    const morseW = measureMorseSymbols(mHint);
    const tw = Math.max(40, textW + 20, morseW + 20);
    const th = mHint ? 40 : 26;
    const rx = Math.max(6, Math.min(state.w - tw - 6, x - tw * 0.5));
    const cx = rx + tw * 0.5;
    const ry = y;

    ctx.fillStyle = 'rgba(7, 11, 24, 0.93)';
    ctx.strokeStyle = isGround ? '#fb923c' : '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(rx, ry, tw, th, 8);
    ctx.fill();
    ctx.stroke();

    // Draw characters (matched highlighted green, active gold, remaining white)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (isGround) {
      const startX = cx - ((label.length - 1) * charW) * 0.5;
      for (let i = 0; i < label.length; i++) {
        ctx.fillStyle = i < matched ? '#4ade80' : (i === matched ? '#facc15' : '#f8fafc');
        ctx.fillText(label[i], startX + i * charW, ry + 13);
      }
      if (mHint) {
        ctx.save();
        ctx.globalAlpha = hintAlpha;
        drawMorseSymbols(ctx, cx, ry + 30, mHint, '#fde047');
        ctx.restore();
      }
    } else {
      ctx.fillStyle = isMastered ? '#fde047' : '#ffffff';
      ctx.fillText(isMastered ? `${label}★` : label, cx, ry + 13);
      if (mHint) {
        ctx.save();
        ctx.globalAlpha = hintAlpha;
        drawMorseSymbols(ctx, cx, ry + 30, mHint, '#38bdf8');
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawPlayerAura(ctx, skinId, px, py, timeMs) {
    if (!skinId || skinId === 'default') return;
    const t = timeMs * 0.001;
    ctx.save();
    ctx.translate(px, py);

    if (skinId === 'void') {
      // Localized gravitational warp ring + dark/light purple plasma particles
      const warpR = 40 + Math.sin(t * 4.2) * 3.5;
      const g = ctx.createRadialGradient(0, 0, 12, 0, 0, warpR + 12);
      g.addColorStop(0, 'rgba(30, 10, 58, 0.38)');
      g.addColorStop(0.55, 'rgba(126, 34, 206, 0.28)');
      g.addColorStop(0.82, 'rgba(216, 180, 254, 0.22)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, warpR + 12, 0, Math.PI * 2);
      ctx.fill();

      // Dual counter-rotating lensing distortion rings
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.62)';
      ctx.lineWidth = 2.2;
      ctx.save();
      ctx.rotate(t * 2.2);
      ctx.scale(1.12, 0.92);
      ctx.beginPath();
      ctx.arc(0, 0, 31, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = 'rgba(233, 213, 255, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.save();
      ctx.rotate(-t * 3.1);
      ctx.scale(0.92, 1.12);
      ctx.beginPath();
      ctx.arc(0, 0, 35, 0.4, Math.PI * 1.65);
      ctx.stroke();
      ctx.restore();

      // Swirling dark & light purple particles
      for (let i = 0; i < 14; i++) {
        const ang = t * (2.4 + (i % 3) * 0.55) + (i / 14) * Math.PI * 2;
        const rad = 25 + Math.sin(t * 3.5 + i * 1.3) * 9 + (i % 2) * 6;
        const x = Math.cos(ang) * rad;
        const y = Math.sin(ang) * rad;
        const r = i % 2 === 0 ? 3.4 : 2.1;
        ctx.fillStyle = i % 3 === 0 ? '#f3e8ff' : (i % 2 === 0 ? '#a855f7' : '#6b21a8');
        ctx.globalAlpha = 0.62 + Math.sin(t * 6 + i) * 0.28;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (skinId === 'fire') {
      // Animated flickering orange/red/gold fire aura surrounding the player
      ctx.globalCompositeOperation = 'lighter';
      const heat = ctx.createRadialGradient(0, 0, 8, 0, 0, 46);
      heat.addColorStop(0, 'rgba(253, 224, 71, 0.26)');
      heat.addColorStop(0.5, 'rgba(249, 115, 22, 0.30)');
      heat.addColorStop(0.85, 'rgba(220, 38, 38, 0.18)');
      heat.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = heat;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 16; i++) {
        const phase = t * 7.5 + i * 1.37;
        const ang = (i / 16) * Math.PI * 2 + Math.sin(phase * 0.6) * 0.22;
        const flick = 0.5 + 0.5 * Math.sin(phase);
        const rad = 24 + flick * 13;
        const x = Math.cos(ang) * rad;
        const y = Math.sin(ang) * rad - flick * 7;
        const r = 4.2 + flick * 4.5;
        const col = flick > 0.68 ? '#fde047' : (flick > 0.32 ? '#f97316' : '#ef4444');
        const fg = ctx.createRadialGradient(x, y, 0.5, x, y, r);
        fg.addColorStop(0, '#fffbeb');
        fg.addColorStop(0.45, col);
        fg.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (skinId === 'emerald') {
      // Bubbling dark & bright toxic green gas + glowing spores
      for (let i = 0; i < 10; i++) {
        const ang = t * 1.4 + (i / 10) * Math.PI * 2;
        const rad = 24 + Math.sin(t * 2.8 + i) * 7;
        const x = Math.cos(ang) * rad;
        const y = Math.sin(ang) * rad;
        const pr = 11 + Math.sin(t * 4 + i * 2) * 3;
        const tg = ctx.createRadialGradient(x, y, 1, x, y, pr);
        tg.addColorStop(0, i % 2 === 0 ? 'rgba(134, 239, 172, 0.38)' : 'rgba(21, 128, 61, 0.42)');
        tg.addColorStop(1, 'rgba(20, 83, 45, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(x, y, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 8; i++) {
        const ang = -t * 2.6 + i * 0.85;
        const rad = 28 + (i % 3) * 5;
        ctx.fillStyle = '#a3e635';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * rad, Math.sin(ang) * rad, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (skinId === 'cobalt') {
      // Crackling Plasma Storm electric arcs
      ctx.globalCompositeOperation = 'lighter';
      const sg = ctx.createRadialGradient(0, 0, 10, 0, 0, 42);
      sg.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
      sg.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.fill();
      const step = Math.floor(timeMs / 65);
      for (let a = 0; a < 5; a++) {
        const baseAng = (a / 5) * Math.PI * 2 + (step * 0.73);
        ctx.strokeStyle = a % 2 === 0 ? '#e0f2fe' : '#38bdf8';
        ctx.lineWidth = a % 2 === 0 ? 1.8 : 1.2;
        ctx.beginPath();
        for (let s = 0; s <= 4; s++) {
          const ang = baseAng + s * 0.28;
          const jitter = Math.sin(step * 11 + a * 7 + s * 5) * 5;
          const rr = 29 + jitter;
          const x = Math.cos(ang) * rr;
          const y = Math.sin(ang) * rr;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (skinId === 'solar') {
      // Radiant golden corona rays & shimmering sparks
      ctx.globalCompositeOperation = 'lighter';
      const sg = ctx.createRadialGradient(0, 0, 10, 0, 0, 46);
      sg.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
      sg.addColorStop(0.55, 'rgba(250, 204, 21, 0.22)');
      sg.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.rotate(t * 0.9);
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.lineTo(3.5, -40 - Math.sin(t * 5 + i) * 5);
        ctx.lineTo(-3.5, -40 - Math.sin(t * 5 + i) * 5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (skinId === 'crimson') {
      // Swirling ruby plasma petals & hot embers
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 12; i++) {
        const ang = t * 2.8 + (i / 12) * Math.PI * 2;
        const rad = 26 + Math.sin(t * 4.5 + i * 2) * 7;
        const x = Math.cos(ang) * rad;
        const y = Math.sin(ang) * rad;
        const cg = ctx.createRadialGradient(x, y, 0.5, x, y, 7);
        cg.addColorStop(0, '#ffe4e6');
        cg.addColorStop(0.5, '#f43f5e');
        cg.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawKillEffects(ctx) {
    for (const fx of state.killFx) {
      const p = 1 - Math.max(0, fx.life / fx.maxLife); // 0 -> 1
      const fade = Math.max(0, Math.min(1, (1 - p) * 1.45));
      ctx.save();

      if (fx.kind === 'poison') {
        // Puffy dark & light toxic green gas cloud + glowing bloomed skull
        const rise = p * 26 * fx.scale;
        for (const pf of fx.puffs) {
          const expand = 0.55 + p * 0.95;
          const px = fx.x + pf.ox * expand;
          const py = fx.y + pf.oy * expand - rise * 0.7;
          const rr = pf.r * (0.7 + p * 0.65);
          const g = ctx.createRadialGradient(px, py, 2, px, py, rr);
          if (pf.light) {
            g.addColorStop(0, `rgba(163, 230, 53, ${0.58 * fade})`);
            g.addColorStop(0.55, `rgba(74, 222, 128, ${0.36 * fade})`);
            g.addColorStop(1, 'rgba(22, 101, 52, 0)');
          } else {
            g.addColorStop(0, `rgba(21, 128, 61, ${0.65 * fade})`);
            g.addColorStop(0.6, `rgba(20, 83, 45, ${0.42 * fade})`);
            g.addColorStop(1, 'rgba(5, 46, 22, 0)');
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rr, 0, Math.PI * 2);
          ctx.fill();
        }
        // Bloomed glowing toxic skull rising from the center
        const skScale = fx.scale * (0.65 + Math.min(0.6, p * 0.9));
        const sx = fx.x;
        const sy = fx.y - rise;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.scale(skScale, skScale);
        ctx.globalCompositeOperation = 'lighter';
        // Outer green bloom glow
        const bg = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
        bg.addColorStop(0, `rgba(190, 242, 100, ${0.85 * fade})`);
        bg.addColorStop(0.45, `rgba(74, 222, 128, ${0.52 * fade})`);
        bg.addColorStop(1, 'rgba(21, 128, 61, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();
        // Cranium & jaw
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgba(187, 247, 208, ${0.94 * fade})`;
        ctx.strokeStyle = `rgba(22, 163, 74, ${0.95 * fade})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -4, 13, Math.PI * 0.88, Math.PI * 2.12);
        ctx.lineTo(9, 10);
        ctx.lineTo(6, 15);
        ctx.lineTo(-6, 15);
        ctx.lineTo(-9, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Hollow eyes & nose
        ctx.fillStyle = `rgba(5, 46, 22, ${0.95 * fade})`;
        ctx.beginPath();
        ctx.ellipse(-4.6, -2.5, 3.3, 3.8, -0.15, 0, Math.PI * 2);
        ctx.ellipse(4.6, -2.5, 3.3, 3.8, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, 2);
        ctx.lineTo(2.2, 6.2);
        ctx.lineTo(-2.2, 6.2);
        ctx.closePath();
        ctx.fill();
        // Teeth slits
        ctx.strokeStyle = `rgba(5, 46, 22, ${0.88 * fade})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-3.5, 10.5); ctx.lineTo(-3.5, 14.5);
        ctx.moveTo(0, 10.5); ctx.lineTo(0, 14.5);
        ctx.moveTo(3.5, 10.5); ctx.lineTo(3.5, 14.5);
        ctx.stroke();
        ctx.restore();

      } else if (fx.kind === 'sky_laser') {
        // Searing orbital laser beam straight down from the sky + fire corona
        ctx.globalCompositeOperation = 'lighter';
        const beamW = (1 - p * 0.72) * 38 * fx.scale;
        const grad = ctx.createLinearGradient(fx.x - beamW, 0, fx.x + beamW, 0);
        grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
        grad.addColorStop(0.28, `rgba(249, 115, 22, ${0.72 * fade})`);
        grad.addColorStop(0.45, `rgba(253, 224, 71, ${0.92 * fade})`);
        grad.addColorStop(0.5, `rgba(255, 255, 255, ${fade})`);
        grad.addColorStop(0.55, `rgba(253, 224, 71, ${0.92 * fade})`);
        grad.addColorStop(0.72, `rgba(249, 115, 22, ${0.72 * fade})`);
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(fx.x - beamW, 0, beamW * 2, fx.y + 10);

        // Impact fireball & expanding scorch ring
        const impR = (26 + p * 54) * fx.scale;
        const ig = ctx.createRadialGradient(fx.x, fx.y, 2, fx.x, fx.y, impR);
        ig.addColorStop(0, `rgba(255, 255, 255, ${0.95 * fade})`);
        ig.addColorStop(0.32, `rgba(253, 224, 71, ${0.78 * fade})`);
        ig.addColorStop(0.65, `rgba(239, 68, 68, ${0.45 * fade})`);
        ig.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, impR, 0, Math.PI * 2);
        ctx.fill();

      } else if (fx.kind === 'void') {
        // Spinning black hole -> sucks in & warps small radius -> rapidly shrinks & disappears
        const collapse = p < 0.72
          ? Math.min(1, p / 0.16)
          : Math.max(0, Math.pow(1 - (p - 0.72) / 0.28, 2.2));
        const maxR = 46 * fx.scale * collapse;
        if (maxR > 0.8) {
          ctx.translate(fx.x, fx.y);
          // Localized gravitational warp halo
          const wg = ctx.createRadialGradient(0, 0, maxR * 0.25, 0, 0, maxR * 1.45);
          wg.addColorStop(0, 'rgba(2, 1, 10, 0.95)');
          wg.addColorStop(0.45, 'rgba(88, 28, 135, 0.65)');
          wg.addColorStop(0.72, 'rgba(192, 132, 252, 0.42)');
          wg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.arc(0, 0, maxR * 1.45, 0, Math.PI * 2);
          ctx.fill();

          // Spinning accretion spiral arms
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.rotate(p * 11 + fx.seed);
          for (let arm = 0; arm < 3; arm++) {
            ctx.rotate((Math.PI * 2) / 3);
            ctx.strokeStyle = arm === 0 ? 'rgba(243, 232, 255, 0.82)' : 'rgba(168, 85, 247, 0.72)';
            ctx.lineWidth = 2.4 * collapse;
            ctx.beginPath();
            ctx.arc(0, 0, maxR * 0.68, 0, Math.PI * 1.15);
            ctx.stroke();
          }
          // Particles spiraling inward into the singularity
          for (const pt of fx.puffs) {
            const pull = Math.max(0.08, 1 - p * 1.18);
            const ang = pt.ang + p * pt.speed * 3.2;
            const rr = pt.dist * pull * collapse;
            ctx.fillStyle = pt.light ? '#f3e8ff' : '#c084fc';
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * rr, Math.sin(ang) * rr, pt.size * collapse, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // Pitch-black event horizon core + bright photon ring
          ctx.fillStyle = '#02010a';
          ctx.beginPath();
          ctx.arc(0, 0, maxR * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(233, 213, 255, 0.9)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        // Final snap-vanish flash
        if (p >= 0.82) {
          const fp = (p - 0.82) / 0.18;
          ctx.strokeStyle = `rgba(216, 180, 254, ${(1 - fp) * 0.85})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, (8 + fp * 30) * fx.scale, 0, Math.PI * 2);
          ctx.stroke();
        }

      } else if (fx.kind === 'lightning') {
        ctx.globalCompositeOperation = 'lighter';
        for (let b = 0; b < fx.puffs.length; b++) {
          const segs = fx.puffs[b];
          ctx.strokeStyle = b === 1 ? `rgba(255, 255, 255, ${fade})` : `rgba(56, 189, 248, ${0.85 * fade})`;
          ctx.lineWidth = b === 1 ? 3.2 : 1.8;
          ctx.beginPath();
          segs.forEach(([sx, sy], idx) => { if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
          ctx.stroke();
        }
        const lr = (20 + p * 46) * fx.scale;
        ctx.strokeStyle = `rgba(125, 211, 252, ${fade})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, lr, 0, Math.PI * 2);
        ctx.stroke();

      } else if (fx.kind === 'nova') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(fx.x, fx.y);
        ctx.rotate(p * 2.4);
        const nr = (24 + p * 56) * fx.scale;
        const ng = ctx.createRadialGradient(0, 0, 2, 0, 0, nr);
        ng.addColorStop(0, `rgba(255, 255, 255, ${fade})`);
        ng.addColorStop(0.4, `rgba(250, 204, 21, ${0.75 * fade})`);
        ng.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(0, 0, nr, 0, Math.PI * 2);
        ctx.fill();
        for (let r = 0; r < 8; r++) {
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = `rgba(254, 249, 195, ${0.7 * fade})`;
          ctx.beginPath();
          ctx.moveTo(0, -4);
          ctx.lineTo(3, -nr * 1.15);
          ctx.lineTo(-3, -nr * 1.15);
          ctx.closePath();
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  function render(ctx, dpr) {
    const w = state.w;
    const h = state.h;
    const biome = BIOMES[(state.wave - 1) % BIOMES.length];

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Screen shake
    if (state.shakeMs > 0) {
      const s = state.shakeMag * (state.shakeMs / 340);
      ctx.translate((rand() - 0.5) * s * 2, (rand() - 0.5) * s * 2);
    }

    // 1. Scrolling 16-bit Skies-of-Chaos Style Terrain Backdrop
    const biomeIdx = (state.wave - 1) % BIOMES.length;
    const customTerrain = getCustomSprite((biomeIdx === 2 || biomeIdx === 1) ? 'terrain_atoll' : 'terrain_canyon');
    if (customTerrain) {
      const drawW = Math.max(256, Math.ceil(w / Math.max(1, Math.round(w / 256))));
      const drawH = drawW;
      const scrollOff = ((state.scrollY * 0.85) % drawH + drawH) % drawH;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      for (let tx = 0; tx < w; tx += drawW) {
        for (let ty = scrollOff - drawH; ty < h; ty += drawH) {
          ctx.drawImage(customTerrain, tx, Math.floor(ty), drawW, drawH);
        }
      }
      ctx.restore();
      // Biome atmospheric grade so foreground planes, bullets, and Morse pills pop cleanly
      const biomeTint = biomeIdx === 0
        ? 'rgba(18, 6, 4, 0.28)'
        : biomeIdx === 1
          ? 'rgba(10, 18, 42, 0.46)'
          : biomeIdx === 2
            ? 'rgba(4, 12, 26, 0.24)'
            : 'rgba(42, 6, 14, 0.38)';
      ctx.fillStyle = biomeTint;
      ctx.fillRect(0, 0, w, h);
    } else {
      const kTile = getKenneyBiomeMap(biomeIdx);
      const tile = kTile || getTerrainTile(biomeIdx);
      const scale = kTile ? Math.max(1, w / kTile.width) : Math.max(2, Math.round(w / 240));
      const drawW = Math.ceil(tile.width * scale);
      const drawH = Math.ceil(tile.height * scale);
      const scrollOff = ((state.scrollY * 0.85) % drawH + drawH) % drawH;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      for (let tx = 0; tx < w; tx += drawW) {
        for (let ty = scrollOff - drawH; ty < h; ty += drawH) {
          ctx.drawImage(tile, tx, Math.floor(ty), drawW, drawH);
        }
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(4, 8, 18, 0.22)';
      ctx.fillRect(0, 0, w, h);
    }

    // Sparse parallax retro cloud / haze wisps drifting faster than ground
    const cloudOff = (state.scrollY * 1.45) % (h + 180);
    ctx.fillStyle = biome.water ? 'rgba(224, 242, 254, 0.08)' : 'rgba(255, 247, 237, 0.05)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 197 + 60) % Math.max(120, w));
      const cy = ((cloudOff + i * (h / 3.2)) % (h + 180)) - 90;
      ctx.beginPath();
      ctx.roundRect(cx - 54, cy - 12, 108, 24, 12);
      ctx.fill();
    }

    // 2. Ground Turrets & Bunkers (Layer 1 — below air fighters)
    for (const e of state.enemies) {
      if (e.kind !== 'ground') continue;
      ctx.save();
      ctx.translate(e.x, e.y);
      const turretImg = getCustomSprite('turret');
      if (turretImg) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.beginPath();
        ctx.arc(3, 5, 25, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(e.angle - Math.PI * 0.5);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(turretImg, -29, -29, 58, 58);
      } else if (kenneyTilesReady) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(kenneyTiles, 4 * 16, 1 * 16, 16, 16, -20, -20, 40, 40);
        ctx.rotate(e.angle + Math.PI * 0.5);
        ctx.drawImage(kenneyTiles, 6 * 16, 1 * 16, 16, 16, -18, -18, 36, 36);
      } else {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-18, -18, 36, 36, 6);
        ctx.fill();
        ctx.stroke();
        ctx.rotate(e.angle);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(0, -4, 20, 8);
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      if (e.hitFlashMs > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      // Arcade HP bar under ground turret
      const maxHp = Math.max(1, e.maxHp || e.code.length || 6);
      const hpFrac = Math.max(0, Math.min(1, e.hp / maxHp));
      const bw = 44;
      const bh = 6;
      const bx = e.x - bw * 0.5;
      const by = e.y + 22;
      ctx.fillStyle = 'rgba(9, 13, 28, 0.88)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = hpFrac > 0.5 ? '#4ade80' : (hpFrac > 0.25 ? '#facc15' : '#f43f5e');
      ctx.fillRect(bx, by, bw * hpFrac, bh);
      if (state.groundGunArmed) {
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 3. Player Homing Bolts & Air-to-Ground Bombs
    for (const b of state.bullets) {
      const a = Math.max(0, b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.isBomb ? 5 : (state.weaponTier >= 4 ? 5 : 3);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.tx, b.ty);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.tx, b.ty, b.isBomb ? 9 * a : 5 * a, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3b. Elliptic-Arc Ground Bomb Reticle (shows exact limited drop range when armed)
    if (state.phase === 1 && state.groundGunArmed && state.respawnMs <= 0 && state.enemies.some((e) => e.kind === 'ground')) {
      const rx = state.px;
      const ry = state.py - 14 - GROUND_BOMB_RANGE;
      ctx.save();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.52)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(state.px, state.py - 20);
      ctx.quadraticCurveTo(state.px, (state.py + ry) * 0.5, rx, ry);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rx, ry, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rx - 22, ry); ctx.lineTo(rx - 10, ry);
      ctx.moveTo(rx + 10, ry); ctx.lineTo(rx + 22, ry);
      ctx.moveTo(rx, ry - 22); ctx.lineTo(rx, ry - 10);
      ctx.moveTo(rx, ry + 10); ctx.lineTo(rx, ry + 22);
      ctx.stroke();
      ctx.restore();
    }

    // 3c. Elliptic-Arc Ground Bombs (with altitude scale + converging ground shadow)
    for (const bm of state.bombs) {
      const z = bm.z ?? 0.5;
      const scale = 0.65 + z * 0.75;
      const shadowY = bm.y + z * 22;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(bm.x, shadowY, bm.r * 0.85, bm.r * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      const bombImg = getCustomSprite('bomb');
      if (bombImg) {
        const bSize = Math.max(18, Math.round(28 * scale));
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bombImg, bm.x - bSize * 0.5, (bm.y - z * 8) - bSize * 0.5, bSize, bSize);
      } else {
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(bm.x, bm.y - z * 8, bm.r * 0.72 * scale, bm.r * 1.25 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(bm.x, bm.y - z * 8 - 1.5, bm.r * 0.35 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Air Fighters (Layer 2)
    const enemyAirImg = getCustomSprite('enemy_air');
    for (const e of state.enemies) {
      if (e.kind !== 'air') continue;
      if (enemyAirImg) {
        const es = e.isAce ? 68 : 54;
        drawExhaustPlume(ctx, e.x, e.y - es * 0.36, e.isAce ? 20 : 16, e.isAce ? 26 : 20, true, 0.8);
        ctx.save();
        ctx.translate(e.x, e.y);
        if (e.isAce) {
          ctx.strokeStyle = 'rgba(244, 114, 182, 0.72)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, es * 0.52, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.save();
        ctx.translate(8, 12);
        ctx.globalAlpha = 0.24;
        ctx.scale(0.74, 0.74);
        ctx.filter = 'brightness(0)';
        ctx.drawImage(enemyAirImg, -es * 0.5, -es * 0.5, es, es);
        ctx.restore();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(enemyAirImg, -es * 0.5, -es * 0.5, es, es);
        ctx.restore();
      } else if (kenneyShipsReady) {
        blitShip(ctx, 1, e.isAce ? 0 : 1, e.x, e.y, e.isAce ? 54 : 44, true, 0);
      } else {
        drawFighter(ctx, e.x, e.y, 0, e.isAce ? '#ec4899' : '#e11d48', '#fde047', e.isAce ? 1.1 : 0.92, true);
      }
      if (e.fromName) {
        ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#f9a8d4';
        ctx.textAlign = 'center';
        ctx.fillText(`⚔️ ${e.fromName}`, e.x, e.y - 26);
      }
      drawMorseTag(ctx, e.x, e.y + 18, e.code, 0, false);
    }

    // 5. Boss Dreadnought
    if (state.boss) {
      const b = state.boss;
      ctx.save();
      ctx.translate(b.x, b.y);
      const bossImg = getCustomSprite('boss');
      if (bossImg) {
        drawExhaustPlume(ctx, -44, -52, 26, 36, true, 0.85);
        drawExhaustPlume(ctx, 44, -52, 26, 36, true, 0.85);
        ctx.save();
        ctx.translate(12, 18);
        ctx.globalAlpha = 0.26;
        ctx.scale(0.84, 0.84);
        ctx.filter = 'brightness(0)';
        ctx.drawImage(bossImg, -112, -63, 224, 126);
        ctx.restore();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bossImg, -112, -63, 224, 126);
      } else if (kenneyShipsReady) {
        ctx.imageSmoothingEnabled = false;
        ctx.save();
        ctx.scale(1, -1);
        ctx.drawImage(kenneyShips, 2 * 32, 3 * 32, 32, 32, -88, -46, 176, 92);
        ctx.restore();
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -34);
        ctx.lineTo(114, -8);
        ctx.lineTo(96, 30);
        ctx.lineTo(-96, 30);
        ctx.lineTo(-114, -8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      const wingsAlive = b.parts.some((p) => p.id !== 'core' && p.alive);
      for (const part of b.parts) {
        if (!part.alive) continue;
        const hx = b.x + part.ox;
        const hy = b.y + part.oy;
        ctx.fillStyle = part.id === 'core' ? (wingsAlive ? '#475569' : '#facc15') : '#f43f5e';
        ctx.beginPath();
        ctx.arc(hx, hy, part.id === 'core' ? 16 : 11, 0, Math.PI * 2);
        ctx.fill();
        if (part.id !== 'core' || !wingsAlive) {
          drawMorseTag(ctx, hx, hy + 18, part.code, part.matched, part.id === 'core');
        }
      }
    }

    // 6. Allied FOX Wingmen
    for (const wm of state.wingmen) {
      drawExhaustPlume(ctx, wm.x, wm.y + 18, 14, 18, false, 0.78);
      if (!drawCustomPlane(ctx, 'sparrow', wm.x, wm.y, 44, 0)) {
        if (kenneyShipsReady) blitShip(ctx, 3, 1, wm.x, wm.y, 40, false, 0);
        else drawFighter(ctx, wm.x, wm.y, 0, '#facc15', '#38bdf8', 0.9, false);
      }
    }

    // 6b. Squadron Teammate Starfighters (Co-Op / Online Shared Airspace)
    if (state.mp.enabled && state.mp.peers.size > 0) {
      for (const peer of state.mp.peers.values()) {
        ctx.save();
        if (!peer.alive) {
          ctx.globalAlpha = 0.35;
          drawFighter(ctx, peer.x, peer.y, 0, '#64748b', '#94a3b8', 0.85, false);
          ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = '#cbd5e1';
          ctx.textAlign = 'center';
          ctx.fillText(`💀 ${peer.name}`, peer.x, peer.y - 24);
        } else {
          ctx.globalAlpha = 0.92;
          drawFighter(ctx, peer.x, peer.y, peer.bank, peer.color, '#ffffff', 0.96, false);
          // Callsign badge above teammate ship
          ctx.font = '800 11px ui-sans-serif, system-ui, sans-serif';
          const nw = ctx.measureText(peer.name).width + 12;
          ctx.fillStyle = 'rgba(7, 11, 24, 0.82)';
          ctx.strokeStyle = peer.color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(peer.x - nw * 0.5, peer.y - 36, nw, 16, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = peer.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(peer.name, peer.x, peer.y - 28);
          // Live Morse keying pill under teammate ship
          if (peer.morseBuf) {
            const pmw = Math.max(30, measureMorseSymbols(peer.morseBuf) + 14);
            ctx.fillStyle = 'rgba(7, 11, 24, 0.85)';
            ctx.beginPath();
            ctx.roundRect(peer.x - pmw * 0.5, peer.y + 20, pmw, 16, 8);
            ctx.fill();
            drawMorseSymbols(ctx, peer.x, peer.y + 28, peer.morseBuf, peer.color);
          }
        }
        ctx.restore();
      }
    }

    // 7. Player Starfighter
    if (state.phase === 1 || state.phase === 2) {
      if (state.respawnMs > 0) {
        ctx.save();
        ctx.globalAlpha = 0.38 + Math.sin(state.timeMs * 0.015) * 0.18;
        drawFighter(ctx, state.w * 0.5, state.h - 86, 0, '#22d3ee', '#ffffff', 1.0, false);
        ctx.globalAlpha = 1;
        ctx.font = '800 13px ui-monospace, monospace';
        ctx.fillStyle = '#fde047';
        ctx.textAlign = 'center';
        ctx.fillText(`✈️ RESPAWNING IN ${(state.respawnMs / 1000).toFixed(1)}s`, state.w * 0.5, state.h - 46);
        ctx.restore();
      } else if (state.invulnMs <= 0 || Math.floor(state.timeMs / 75) % 2 === 0) {
        const _pl = SKY_HANGAR_CATALOG.planes.find((pl) => pl.id === state.hangar.plane) || SKY_HANGAR_CATALOG.planes[0];
        const _sk = SKY_HANGAR_CATALOG.skins.find((sk) => sk.id === state.hangar.skin);
        const _tg = SKY_HANGAR_CATALOG.tags.find((tg) => tg.id === state.hangar.tag);
        if (_sk && _sk.id !== 'default') {
          drawPlayerAura(ctx, _sk.id, state.px, state.py, state.timeMs);
        }
        const _boost = (state.feverMs > 0 || state.weaponTier >= 4) ? 1.28 : 1.0;
        const _twinJet = (_pl.id !== 'viper' && _pl.id !== 'sparrow');
        if (_twinJet) {
          drawExhaustPlume(ctx, state.px - 9, state.py + 22, 16 * _boost, 24 * _boost, false, 0.92);
          drawExhaustPlume(ctx, state.px + 9, state.py + 22, 16 * _boost, 24 * _boost, false, 0.92);
        } else {
          drawExhaustPlume(ctx, state.px, state.py + 24, 20 * _boost, 28 * _boost, false, 0.94);
        }
        if (!drawCustomPlane(ctx, _pl.id, state.px, state.py, 62, state.bank)) {
          if (kenneyShipsReady) blitShip(ctx, _pl.col, _pl.row, state.px, state.py, 48, false, state.bank);
          else drawFighter(ctx, state.px, state.py, state.bank, _sk?.color || '#e2e8f0', '#38bdf8', 1.05, false);
        }
        if (_tg && _tg.label) {
          ctx.save();
          ctx.font = '800 10px ui-sans-serif, system-ui, sans-serif';
          const tw = ctx.measureText(_tg.label).width + 12;
          ctx.fillStyle = 'rgba(7, 11, 24, 0.84)';
          ctx.strokeStyle = _tg.color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(state.px - tw * 0.5, state.py - 42, tw, 15, 7);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = _tg.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(_tg.label, state.px, state.py - 34.5);
          ctx.restore();
        }
        // Chrono Field translucent cyan ring
        const _cRank = state.hangar.skills?.bullet_slow || 0;
        if (_cRank > 0 || state.runPerks.chrono_plus > 0) {
          const cr = 95 + _cRank * 25 + state.runPerks.chrono_plus * 30;
          ctx.save();
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.34)';
          ctx.fillStyle = 'rgba(34, 211, 238, 0.05)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([8, 6]);
          ctx.lineDashOffset = -(state.timeMs * 0.03);
          ctx.beginPath();
          ctx.arc(state.px, state.py, cr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        // Afterburner micro-hitbox core dot
        if ((state.hangar.skills?.afterburner || 0) >= 1) {
          ctx.save();
          ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
          ctx.beginPath();
          ctx.arc(state.px, state.py, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        if (state.feverMs > 0 || state.weaponTier >= 4) {
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(state.px, state.py, 26, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      // 7b. Orbiting Escort Drones (wingman.png)
      if (state.escortDrones.length > 0 && state.respawnMs <= 0) {
        const wImg = getCustomSprite('wingman');
        for (const dr of state.escortDrones) {
          drawExhaustPlume(ctx, dr.x, dr.y + 14, 9, 12, false, 0.72);
          if (wImg) {
            ctx.drawImage(wImg, dr.x - 16, dr.y - 16, 32, 32);
          } else {
            ctx.save();
            ctx.fillStyle = '#22d3ee';
            ctx.beginPath();
            ctx.moveTo(dr.x, dr.y - 10);
            ctx.lineTo(dr.x + 9, dr.y + 8);
            ctx.lineTo(dr.x - 9, dr.y + 8);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
      }
      // 7c. Homing Micro-Missiles (missile.png)
      if (state.missiles.length > 0) {
        const mImg = getCustomSprite('missile');
        for (const ms of state.missiles) {
          const ang = Math.atan2(ms.vy, ms.vx) + Math.PI * 0.5;
          ctx.save();
          ctx.translate(ms.x, ms.y);
          ctx.rotate(ang);
          if (mImg) {
            ctx.drawImage(mImg, -10, -12, 20, 24);
          } else {
            ctx.fillStyle = '#fb923c';
            ctx.fillRect(-3, -8, 6, 16);
          }
          ctx.restore();
        }
      }
      // 7d. Point-Defense Laser Beams
      for (const pb of state.pdBeams) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pb.life / pb.maxLife);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pb.x1, pb.y1);
        ctx.lineTo(pb.x2, pb.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
      // 7e. Chain Arc Plasma Lightning
      for (const ab of state.arcBolts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ab.life / ab.maxLife);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(ab.x1, ab.y1);
        const mx = (ab.x1 + ab.x2) * 0.5 + (Math.sin(state.timeMs * 0.08) * 14);
        const my = (ab.y1 + ab.y2) * 0.5 + (Math.cos(state.timeMs * 0.09) * 14);
        ctx.lineTo(mx, my);
        ctx.lineTo(ab.x2, ab.y2);
        ctx.stroke();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
      // 7f. ARC Orbital Laser Column
      if (state.orbitalBeam) {
        const ob = state.orbitalBeam;
        const alpha = Math.min(1, ob.life / 350);
        ctx.save();
        ctx.globalAlpha = alpha * 0.88;
        const grad = ctx.createLinearGradient(ob.x - ob.width * 0.6, 0, ob.x + ob.width * 0.6, 0);
        grad.addColorStop(0, 'rgba(250, 204, 21, 0)');
        grad.addColorStop(0.25, 'rgba(251, 146, 60, 0.55)');
        grad.addColorStop(0.5, 'rgba(254, 249, 195, 0.96)');
        grad.addColorStop(0.75, 'rgba(251, 146, 60, 0.55)');
        grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(ob.x - ob.width * 0.6, 0, ob.width * 1.2, h);
        ctx.restore();
      }
      // Live Morse keying pill right below player fighter
      if (state.morseBuf) {
        const mw = Math.max(36, measureMorseSymbols(state.morseBuf) + 18);
        const mx = Math.max(6, Math.min(state.w - mw - 6, state.px - mw * 0.5));
        const my = state.py + 22;
        ctx.fillStyle = 'rgba(7, 11, 24, 0.9)';
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, 20, 10);
        ctx.fill();
        ctx.stroke();
        drawMorseSymbols(ctx, mx + mw * 0.5, my + 10, state.morseBuf, '#fde047');
      }
    }

    // 8. Enemy Plasma Bullets
    for (const eb of state.eBullets) {
      ctx.fillStyle = eb.color;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // 9. Shockwave Rings, Particles & Score Floaters
    for (const r of state.rings) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    drawKillEffects(ctx);
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }
    for (const f of state.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = '800 13px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = f.color;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // 9b. Big pulsing GROUND TARGETS ENGAGED alert button & Armed Bomb HUD
    state.groundGunPillRect = null;
    state.groundAlertRect = null;
    if (state.phase === 1 && state.enemies.some((e) => e.kind === 'ground')) {
      const pulse = 0.5 + 0.5 * Math.sin(state.timeMs * 0.009);
      const armCh = state.groundGunArmCode[state.groundGunArmMatched] || state.groundGunArmCode[0] || 'A';
      const armMorse = (CHAR_TO_MORSE[armCh] || '.-').replace(/\./g, '·').replace(/-/g, '—');

      if (!state.groundGunArmed) {
        // Big clickable/tappable warning alert button
        ctx.save();
        const bw = Math.min(w - 24, 340);
        const bh = 48;
        const bx = (w - bw) * 0.5;
        const by = 14;
        state.groundAlertRect = { x: bx, y: by, w: bw, h: bh };
        ctx.fillStyle = `rgba(${Math.round(125 + pulse * 55)}, 24, 14, 0.94)`;
        ctx.strokeStyle = pulse > 0.5 ? '#fde047' : '#fb923c';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 12);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 13px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#fef08a';
        ctx.fillText('⚠️ GROUND TARGETS ENGAGED!', w * 0.5, by + 16);
        ctx.font = '800 11px ui-monospace, monospace';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`CLICK / [G] / KEY "${armCh}" (${armMorse}) TO ARM BOMBS`, w * 0.5, by + 34);
        ctx.restore();
      } else {
        // Armed status pill at bottom (also tappable to drop bombs)
        ctx.save();
        const label = '💣 GROUND GUN ARMED · FLY CLOSE + [CTRL / G / SPACE]';
        ctx.font = '800 11px ui-monospace, monospace';
        const lw = Math.min(w - 16, ctx.measureText(label).width + 22);
        const lx = (w - lw) * 0.5;
        const ly = h - 44;
        state.groundGunPillRect = { x: lx - 4, y: ly - 4, w: lw + 8, h: 32 };
        ctx.fillStyle = 'rgba(6, 78, 59, 0.9)';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(lx, ly, lw, 24, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#bbf7d0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, w * 0.5, ly + 12);
        ctx.restore();
      }
    }

    // 10. Weapon Tier + Radio Call-Ins & BKT telemetry (compact on narrow mobile)
    const paceX = (0.85 + state.bkt.flow * 0.95).toFixed(1);
    const compact = w < 500;
    ctx.font = compact ? '700 10px ui-monospace, monospace' : '700 11px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.textAlign = 'left';
    const hasArc = (state.hangar.skills?.orbital_arc || 0) >= 1;
    const radioStr = hasArc ? 'SOS/EMP/FOX/ARC' : 'SOS/EMP/FOX';
    const leftHud = compact
      ? `LV${state.weaponTier} · ${radioStr}`
      : `GUN LV${state.weaponTier} · RADIO: ${radioStr} · ${getControlHint()}`;
    ctx.fillText(leftHud, 10, h - 10);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c084fc';
    const rightHud = compact
      ? `🧠 ${state.bkt.unlocked}/26 · ${paceX}×`
      : `🧠 BKT ${state.bkt.unlocked}/26 (${state.bkt.masteredCount}★) · ${paceX}×`;
    ctx.fillText(rightHud, w - 10, h - 10);

    if (state.freezeMs > 0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(0, 0, w, h);
    }
    if (state.flashMs > 0) {
      ctx.fillStyle = `rgba(244, 63, 94, ${(state.flashMs / 220) * 0.35})`;
      ctx.fillRect(0, 0, w, h);
    }
    if (state.bannerText && state.timeMs < state.bannerUntil) {
      ctx.save();
      ctx.font = '800 14px ui-sans-serif, system-ui, sans-serif';
      const bw = ctx.measureText(state.bannerText).width + 28;
      ctx.fillStyle = 'rgba(9, 13, 28, 0.88)';
      ctx.strokeStyle = state.bannerColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect((w - bw) * 0.5, 16, bw, 30, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = state.bannerColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.bannerText, w * 0.5, 31);
      ctx.restore();
    }

    // 11. Mid-Run Boss Perk Draft Overlay (3 interactive cards)
    if (state.perkDraft && state.perkDraft.choices.length > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 10, 24, 0.84)';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#facc15';
      ctx.fillText('🏆 BOSS DEFEATED — CHOOSE A RUN PERK', w * 0.5, Math.max(46, h * 0.16));
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('CLICK A CARD OR PRESS [1] [2] [3]', w * 0.5, Math.max(68, h * 0.16 + 22));

      const cards = state.perkDraft.choices;
      const gap = 12;
      const cardW = Math.min(168, Math.floor((w - 32 - gap * 2) / 3));
      const cardH = Math.min(182, Math.max(134, Math.floor(h * 0.36)));
      const totalW = cardW * cards.length + gap * (cards.length - 1);
      const startX = (w - totalW) * 0.5;
      const startY = Math.max(94, (h - cardH) * 0.5);
      const rects = [];
      const pulse = 0.5 + 0.5 * Math.sin(state.timeMs * 0.008);
      for (let i = 0; i < cards.length; i++) {
        const pk = cards[i];
        const rx = startX + i * (cardW + gap);
        const ry = startY;
        rects.push({ x: rx, y: ry, w: cardW, h: cardH });
        ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
        ctx.strokeStyle = pk.color;
        ctx.lineWidth = 1.8 + pulse * 0.9;
        ctx.beginPath();
        ctx.roundRect(rx, ry, cardW, cardH, 12);
        ctx.fill();
        ctx.stroke();

        // Key badge [1]/[2]/[3]
        ctx.fillStyle = pk.color;
        ctx.beginPath();
        ctx.roundRect(rx + 8, ry + 8, 22, 18, 6);
        ctx.fill();
        ctx.font = '900 11px ui-monospace, monospace';
        ctx.fillStyle = '#06121f';
        ctx.fillText(String(i + 1), rx + 19, ry + 17.5);

        // Icon + Title + Wrapped Desc
        ctx.font = '28px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(pk.icon, rx + cardW * 0.5, ry + 48);
        ctx.font = '900 12px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = pk.color;
        ctx.fillText(pk.title, rx + cardW * 0.5, ry + 82);

        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = '#cbd5e1';
        const words = pk.desc.split(' ');
        let line = '', ly = ry + 106;
        for (const wd of words) {
          const test = line ? `${line} ${wd}` : wd;
          if (ctx.measureText(test).width > cardW - 18 && line) {
            ctx.fillText(line, rx + cardW * 0.5, ly);
            line = wd;
            ly += 15;
          } else {
            line = test;
          }
        }
        if (line) ctx.fillText(line, rx + cardW * 0.5, ly);
      }
      state.perkDraft.rects = rects;
      ctx.restore();
    }

    ctx.restore();
  }

  function getSnapshot() {
    let maxY = 0;
    for (const e of state.enemies) if (e.y > maxY) maxY = e.y;
    const heat = Math.max(0, Math.min(1, maxY / Math.max(1, state.h)));
    return {
      phase: state.phase,
      score: state.score,
      level: state.wave,
      levelClears: state.waveClears,
      levelTarget: state.waveTarget,
      shields: state.shields,
      maxShields: state.maxShields,
      lives: state.lives,
      maxLives: state.maxLives,
      combo: state.combo,
      maxCombo: state.maxCombo,
      comboRatio: state.comboMaxMs > 0 ? state.comboMs / state.comboMaxMs : 0,
      fever: state.fever,
      feverMs: state.feverMs,
      bossActive: !!state.boss,
      bossesBeaten: state.bossesBeaten,
      runCoins: state.runCoins,
      fastestMs: state.fastestMs,
      morseBuf: state.morseBuf,
      morseTimeoutRatio: state.morseTimeoutMaxMs > 0 ? Math.max(0, state.morseTimeoutMs / state.morseTimeoutMaxMs) : 0,
      weaponTier: state.weaponTier,
      heat,
    };
  }

  return {
    state,
    resize,
    startRun,
    setPaused,
    step,
    render,
    tapMorse,
    commitMorseBuffer,
    clearMorseBuffer,
    toggleGroundGun,
    fireGroundBomb,
    handleCanvasTap,
    chooseBossPerk,
    setBombKey(down) { state.bombKeyHeld = !!down; },
    setHangar(h) {
      if (h && typeof h === 'object') {
        state.hangar = {
          ...defaultHangar(),
          ...h,
          skills: { ...defaultHangar().skills, ...(h.skills || {}) },
        };
      }
    },
    usePowerup,
    injectRivalAttack,
    setMultiplayer,
    handleSkySync,
    getSnapshot,
    setSpeedIdx(idx) { state.speedIdx = idx % 3; },
    setKey(dir, down) { if (dir in state.keys) state.keys[dir] = !!down; },
    setDrag(active, x, y) {
      state.dragActive = !!active;
      if (active) { state.dragX = x; state.dragY = y; }
    },
    setTilt(active, x, y) {
      state.tiltActive = !!active;
      if (active) { state.tiltX = x; state.tiltY = y; }
      else { state.tiltX = 0; state.tiltY = 0; }
    },
  };
}
