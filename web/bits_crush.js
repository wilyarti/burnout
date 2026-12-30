// BURNOUT: BITS CRUSH — Freestanding C99 WASM Core + WebGL2 Multi-Pass GPU Juice Renderer.
// 100% of game state lives in C99 g_machine (zero malloc). JS handles WebGL2, Web Audio & DOM HUD.
// Strict CSP compliant (zero innerHTML, zero inline styles, zero TTS/speechSynthesis).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { createVoiceChatController } from './voice_chat.js?v=20261224.271';
// Morse / Bits Crush / Sky Strike stays isolated from the RISC-V / Refresh hub economy.
import { createBitsCrushGL } from './bits_crush_gl.js?v=20261220.197';
import { createSkyStrikeEngine, SKY_HANGAR_CATALOG } from './sky_strike.js?v=20261226.302';
import { createCwMicEncoder } from './cw_mic_encoder.js?v=20261223.250';
import { createMorseIcrTrainer } from './morse_icr.js?v=20261226.300';
import { createEchoCwEngine } from './echo_cw.js?v=20261226.300';
import {
  recordMorseObservation, recordGameObservation, getCrossGameDifficulty,
  getMorseWeightArray, recordLevelUnlock, markGameCompleted,
  mountBayesStatusPill, pullServerBayesWeights,
} from './bayes_engine.js?v=20261226.300';

const SAVE_KEY = 'burnout_bits_crush_v1';
const WASM_URL = './bits_crush.wasm?v=20261226.302';
const MP_PARAMS = new URLSearchParams(window.location.search);
const IS_MP_CHILD = MP_PARAMS.get('mp') === '1';
const MP_SLOT = MP_PARAMS.get('slot') === '2' ? 2 : 1;
const MP_INIT_USER = MP_PARAMS.has('user') ? MP_PARAMS.get('user') : null;
const MP_INIT_MODE = MP_PARAMS.has('mode') ? Number(MP_PARAMS.get('mode')) : null;
const MP_AUTOSTART = MP_PARAMS.get('autostart') === '1';
const IS_STANDALONE = MP_PARAMS.get('standalone') === '1';
const LANES = 5;
const FIELD_W = 560;

// Fixed rainbow place-value colors (bit 0 = 1 -> Blue ... bit 7 = 128 -> Red)
const BIT_COLORS = [
  '#3D5AFE', '#0094FF', '#00FFE6', '#00FF59',
  '#4AFF00', '#E6FF00', '#FF9C00', '#FF2929',
];

const PASSIVE_DEFS = [
  { id: 'shield_plus', icon: '🛡️', name: 'Sugar Shield',   desc: 'Start every run with +1 max Shield (4 total).' },
  { id: 'combo_ext',   icon: '⏱️', name: 'Turbo Combo',    desc: '+35% longer combo decay window for huge chains.' },
  { id: 'fever_fast',  icon: '🔥', name: 'Fever Reactor',  desc: '+28% faster Sugar Fever meter charge.' },
  { id: 'gold_magnet', icon: '🪙', name: 'Golden Magnet',  desc: '2× chance for Golden Coin Packets to drop.' },
  { id: 'slot_luck',   icon: '🍀', name: 'Lucky 7s',       desc: '+20% higher jackpot & triple-match odds in Slots.' },
  { id: 'fast_bonus',  icon: '⚡', name: 'Plasma Clock',   desc: '+25% extra points & coins on Instant/Lightning kills.' },
  { id: 'frost_cap',   icon: '❄️', name: 'Frost Reserve',  desc: 'Start every run with +1 bonus Freeze power-up.' },
  { id: 'prism_fx',    icon: '🌈', name: 'Prism Confetti', desc: 'Extra rainbow particle fireworks & +10% base score.' },
];

const SLOT_SYMS = ['💎', '🎁', '⚡', '❄️', '🍒', '🔥'];
const LEVEL_NAMES = ['3-BIT', '4-BIT HEX', '5-BIT', '5-BIT+', '6-BIT', '6-BIT HEX', '7-BIT', '8-BIT'];

// C99 core constants (mirrored from core/bits_crush.h)
const PHASE_TITLE = 0, PHASE_PLAYING = 1, PHASE_PAUSED = 2, PHASE_OVER = 3, PHASE_COMPLETED = 4;
const MODE_BINARY = 0, MODE_MORSE = 1, MODE_SHIFT = 2, MODE_MORSE_RX = 3, MODE_PANGRAM = 4, MODE_SKY_STRIKE = 5, MODE_ECHO = 6, MODE_BIT_FACTORY = 7;
let currentUiMode = 0;
let quickFoxStartStage = 0;
let prevBayesLevel = 1;
let runCompletionFired = false;
const isSkyStrikeMode = () => currentUiMode === MODE_SKY_STRIKE;
const isEchoMode = () => currentUiMode === MODE_ECHO;
const PANGRAM_STAGE_NAMES = [
  'STG 1 · FOUNDATION',
  'STG 2 · FIELD TRAFFIC',
  'STG 3 · CW ENTRY EXAM',
];
const PANGRAM_DRILL_TITLES = [
  // Stage 1: Foundation & Pangrams (1..16)
  '1943 E/T WARMUP',
  '2-CODE WORDS',
  'TM 11-459 BASICS',
  '1936 KOCH SET',
  'RADIO DISPATCH',
  '1943 FIELD CQ',
  'SHORT SENTENCE',
  'HARD LETTERS',
  'QUICK FOX PANGRAM',
  'PANGRAM II',
  'PANGRAM III',
  'PANGRAM IV',
  'MASTERED: QUARTZ',
  'MASTERED: WALTZ',
  'MASTERED: ZEPPELIN',
  'MASTERED: EXQUISITE',
  // Stage 2: Field Traffic, Callsigns & Q-Codes (17..32)
  'CALLING CQ',
  'RST 599 REPORT',
  'QTH & WEATHER',
  'QRP RIG & ANTENNA',
  'SIGNAL REPORT 579',
  'QRM · PSE QRS',
  '40M QSB FADING',
  'DX CALLSIGN VK2',
  'SIGN-OFF 73 SK',
  'CONTEST 5NN EXCHANGE',
  'MAIDENHEAD GRID',
  'METEO TELEMETRY',
  'MESSAGE CHECK NR',
  '7030 KHZ CQ CALL',
  'QRZ REPEAT REQUEST',
  'STAGE 2 CHECKPOINT',
  // Stage 3: Entry-Level CW Operator License Test (33..48)
  'EXAM 01 · W1AW RST',
  'EXAM 02 · VVV TEST',
  'EXAM 03 · NAME & QTH',
  'EXAM 04 · DIPOLE ANT',
  'EXAM 05 · HOMEBREW RIG',
  'EXAM 06 · WX & BARO',
  'EXAM 07 · ZERO QRN',
  'EXAM 08 · QSL BURO',
  'EXAM 09 · NET CHECK-IN',
  'EXAM 10 · EMERG DRILL',
  'EXAM 11 · QRX STANDBY',
  'EXAM 12 · FOX + 01234',
  'EXAM 13 · DOG + 56789',
  'EXAM 14 · K2CW EXAM',
  'EXAM 15 · 13 WPM PACE',
  'EXAM 16 · CW LICENSE PASS',
];
const MODE_LABELS = ['🍬 BINARY', '📡 MORSE TX', '⚙️ SHIFT ASM', '🎧 MORSE RX', '🦊 QUICK FOX', '✈️ SKY STRIKE', '🎵 ECHO CW', '🏭 BIT FACTORY'];
const MODE_DESCS = [
  'Tap the rainbow piano keys to shatter falling numbers. Chain fast clears for Sugar Fever and beat the higher-tier 👑 Gatekeeper before every Level Up.',
  'Koch Method CW arcade! Live transient RF waveform scope, full A–Z dot/dash legend until mastered, and graduation to a manual Straight Key at Level 6+!',
  'Assembler Barrel-Shifter! Slide register rows (x1–x4) left/right (ROL / ROR) to align every colored bitfield into the TARGET mask, then slam ⚡ FUSE (OR)!',
  'Audio-First Morse Copy! Crisp 600 Hz CW broadcasts with Slow / Med / Fast speed selector & live RF waveform — listen and tap the matching letter!',
  '3-Stage Quick Fox CW Curriculum (48 Levels): Stage 1 Foundation → Stage 2 Field Q-Codes & Callsigns → Stage 3 Entry-Level Amateur Radio CW License Test!',
  'Vertical Morse Shmup! Fly & dodge (WASD / Arrows / Touch-Drag) while keying Morse to lock homing bolts on fighters, bomb armored ground turrets, and call in SOS / EMP / FOX radio strikes!',
  'Sound-First Echo! Words are played ONLY by ear — copy them back out! Too-wide gaps tear letters apart at the dit/dah join; perfect rhythm glows & blooms for 2× points!',
  '3D Co-Op Bitwise Factory! Build conveyor belts, bridges & bitwise gates, deploy robots, forklifts & drones, drive the wheel loader, and team up online in the Sorting Yard!',
];
const STRICT_LABELS = ['RELAXED', 'STANDARD', 'STRICT', 'PRO CW'];
const MORSE_UNIT_SEC = [0.150, 0.092, 0.055]; // Slow (~8 WPM), Med (~13 WPM), Fast (~22 WPM)
const MORSE_SPEED_SHORT = ['🐢 SLOW', '⚡ MED', '🚀 FAST'];
const MORSE_SPEED_LONG  = ['🐢 SLOW · 8 WPM', '⚡ MED · 13 WPM', '🚀 FAST · 22 WPM'];
const PKT_ACTIVE = 1, PKT_HEX = 2, PKT_GOLDEN = 4, PKT_BOSS = 8;
const MAX_PACKETS = 16, MAX_FLOATERS = 24, MAX_QUADS = 1024;
const PKT_STRIDE_U32 = 9, FLT_STRIDE_U32 = 9, SFX_STRIDE_U32 = 3;

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/* ---------- WASM Runtime State ---------- */
let W = null;       // wasm exports
let memU32 = null;  // Uint32Array view of linear memory
let memF32 = null;  // Float32Array view of linear memory
let memU8  = null;  // Uint8Array view of linear memory

let saveView = null;
let quadsView = null;
let postfxView = null;
let packetsPtrU32 = 0;
let floatersPtrU32 = 0;
let sfxPtrU32 = 0;
let typedPtrU8 = 0;
let morsePtrU8 = 0;
let shiftRowsPtrU32 = 0;
let rxChoicesPtrU8 = 0;
let scopeEnvPtrU8 = 0;
let scopeGradePtrU8 = 0;
let scopeFramesPtrU32 = 0;
let pangramPtrU8 = 0;
let pangramScrollX = 0;
let pangramScrollInit = false;
let lastRxSig = '';

let glRenderer = null;
const keyPulse = new Float32Array([0.5, 0.0, 0.55]); // [xNorm, intensity, hue]
function triggerKeyBloom(el, xNorm = 0.5, hue = 0.55) {
  keyPulse[0] = xNorm;
  keyPulse[1] = 0.0; // No full-screen flash on dit/dah keypress
  keyPulse[2] = hue;
  if (el) {
    el.classList.remove('is-bloom');
    void el.offsetWidth;
    el.classList.add('is-bloom');
  }
}
let fieldH = 330;
let prevPhase = PHASE_TITLE;
let prevTotalClears = 0;
let slotSpinning = false;
let lastFrameMs = 0;

/* ---------- Named Operator Persistent Save (localStorage <-> C99 g_machine.save) ---------- */
const LAST_PLAYER_KEY = 'burnout_bits_crush_last_player';
const USERS_LIST_KEY = 'burnout_bits_crush_users_v1';
const KEYBINDS_KEY = 'burnout_bits_crush_keybinds_v1';
let activePlayerName = '';
let letterMasteryView = null;
let bottomBarRect = null; // { x, y, w, h } for direct tap-to-toggle RF Encoder <-> Laser Burst

function normalizePlayerName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
}

function encodePlayerStorageKey(name) {
  const norm = normalizePlayerName(name).toLowerCase();
  if (!norm) return SAVE_KEY;
  let hex = '';
  for (let i = 0; i < norm.length; i++) {
    hex += norm.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return `burnout_bits_crush_p_${hex}`;
}

function decodePlayerStorageKey(key) {
  if (!key || !key.startsWith('burnout_bits_crush_p_')) return '';
  const hex = key.slice('burnout_bits_crush_p_'.length);
  if (!hex || hex.length % 2 !== 0) return '';
  let out = '';
  for (let i = 0; i < hex.length; i += 2) {
    const code = parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isFinite(code)) return '';
    out += String.fromCharCode(code);
  }
  return normalizePlayerName(out);
}

function registerUserName(name) {
  const norm = normalizePlayerName(name);
  if (!norm) return;
  try {
    const list = JSON.parse(localStorage.getItem(USERS_LIST_KEY) || '[]');
    const clean = Array.isArray(list) ? list.map(normalizePlayerName).filter(Boolean) : [];
    const exists = clean.some((n) => n.toLowerCase() === norm.toLowerCase());
    if (!exists) {
      clean.push(norm);
      localStorage.setItem(USERS_LIST_KEY, JSON.stringify(clean));
    }
  } catch {}
}

function listSavedUsers() {
  const seen = new Map();
  try {
    const list = JSON.parse(localStorage.getItem(USERS_LIST_KEY) || '[]');
    if (Array.isArray(list)) {
      for (const item of list) {
        const norm = normalizePlayerName(item);
        if (norm) seen.set(norm.toLowerCase(), norm);
      }
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('burnout_bits_crush_p_')) {
        let name = '';
        try {
          const parsed = JSON.parse(localStorage.getItem(k) || 'null');
          if (parsed && parsed.playerName) name = normalizePlayerName(parsed.playerName);
        } catch {}
        if (!name) name = decodePlayerStorageKey(k);
        if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
      }
    }
  } catch {}
  if (activePlayerName && !seen.has(activePlayerName.toLowerCase())) {
    seen.set(activePlayerName.toLowerCase(), activePlayerName);
  }
  return ['', ...Array.from(seen.values()).sort((a, b) => a.localeCompare(b))];
}

function syncUserButtonLabel() {
  const lbl = $('bcx-user-label');
  if (lbl) lbl.textContent = activePlayerName || 'Guest';
  const input = $('bcx-player-name');
  if (input && document.activeElement !== input) input.value = activePlayerName;
}

function updateProfileMetaUI() {
  syncUserButtonLabel();
  const metaEl = $('bcx-profile-meta');
  if (!metaEl || !W) return;
  const mastered = W.bcw_mastered_count();
  const startLv = Math.min(8, 1 + Math.floor(mastered / 4));
  const startDrill = Math.min(PANGRAM_DRILL_TITLES.length, 1 + Math.floor(mastered / 2));
  const tag = activePlayerName ? `📡 ${activePlayerName.toUpperCase()} · ` : 'GUEST · ';
  metaEl.textContent = `${tag}${mastered}/26 MASTERED · START LV ${startLv} · DRILL ${startDrill}/${PANGRAM_DRILL_TITLES.length}`;
}

function readLocalSave(name = activePlayerName) {
  try {
    const key = encodePlayerStorageKey(name);
    let raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (!raw && !normalizePlayerName(name)) {
      raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    }
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return null;
}

const ECONOMY_VERSION = 2;
const STARTER_PWR = [1, 1, 1, 0];
let pwrView = null;
let serverEconomyState = null;
let serverEconomyAuthed = false;
let gameOverRecordedForRun = false;
let hangarSpendInFlight = false;

function isDingbatServerRoot() {
  try {
    const h = String(window.location.hostname || '').toLowerCase();
    return h === 'dingbat.app' || h.endsWith('.dingbat.app');
  } catch {
    return false;
  }
}

function getAvailableCoins() {
  if (isDingbatServerRoot()) {
    return serverEconomyState ? (Math.max(0, serverEconomyState.coins | 0) >>> 0) : 0;
  }
  return saveView ? (saveView[2] >>> 0) : 0;
}
let localPwrCache = STARTER_PWR.slice();
let crateLocalTaps = 0;
let crateLastTapMs = 0;
let crateInFlight = false;
let crateBuyInFlight = false;
let lastVerifiedRunSubmitted = false;

function initWasmPowerupView(buf) {
  pwrView = null;
  if (!W || typeof W.bcw_machine_ptr !== 'function' || typeof W.bcw_pwr !== 'function') return;
  const mPtr = W.bcw_machine_ptr() >>> 0;
  const probeOffset = (byteOff) => {
    if (mPtr + byteOff + 16 > buf.byteLength) return false;
    const view = new Uint32Array(buf, mPtr + byteOff, 4);
    const orig = view[0];
    const sentinel = orig === 77 ? 78 : 77;
    view[0] = sentinel;
    const matched = (W.bcw_pwr(0) === sentinel);
    view[0] = orig;
    if (matched) { pwrView = view; return true; }
    return false;
  };
  if (probeOffset(152)) return;
  // Fallback scan in case WASM struct layout changes in a future build
  for (let off = 64; off <= 512; off += 4) {
    if (probeOffset(off)) return;
  }
}

function applyActivePowerupsToWasm() {
  if (!pwrView) return;
  const src = (serverEconomyState && Array.isArray(serverEconomyState.pwr) && serverEconomyState.pwr.length === 4)
    ? serverEconomyState.pwr
    : localPwrCache;
  for (let i = 0; i < 4; i++) {
    pwrView[i] = Math.max(0, (src[i] | 0)) >>> 0;
  }
}

function applyServerEconomy(econ, shouldPersist = true) {
  if (!econ || !saveView) return;
  serverEconomyState = econ;
  serverEconomyAuthed = true;
  saveView[2] = Math.max(0, (econ.coins | 0)) >>> 0;
  saveView[3] = Math.max(0, (econ.spins | 0)) >>> 0;
  saveView[4] = Math.max(0, (econ.crates | 0)) >>> 0;
  saveView[5] = ((econ.passives_mask | 0) & 0xFF) >>> 0;
  saveView[6] = Math.max(0, (econ.total_crates_opened | 0)) >>> 0;
  if (Array.isArray(econ.pwr) && econ.pwr.length === 4) {
    localPwrCache = econ.pwr.map((v) => Math.max(0, (v | 0)) >>> 0);
    applyActivePowerupsToWasm();
  }
  if (shouldPersist) persistWasmSave();
  syncHudAndKeys();
  if ($('bcx-loot-modal') && !$('bcx-loot-modal').hidden) syncLootModal();
  if ($('bcx-slot-modal') && !$('bcx-slot-modal').hidden) syncSlotsModal();
  if ($('bcx-hangar-modal') && !$('bcx-hangar-modal').hidden) renderHangar();
}

async function fetchServerEconomy() {
  if (IS_MP_CHILD) return null;
  const apiBase = getServerBaseUrl();
  if (!apiBase) return null;
  try {
    const resp = await fetch(`${apiBase}/api/economy`, {
      method: 'GET',
      credentials: 'include',
    });
    if (resp.status === 401) {
      serverEconomyAuthed = false;
      serverEconomyState = null;
      return null;
    }
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data && data.economy) {
      applyServerEconomy(data.economy, true);
      return data.economy;
    }
  } catch {}
  return null;
}

function notifyServerPowerupUsed(kind) {
  if (pwrView) {
    localPwrCache = [pwrView[0], pwrView[1], pwrView[2], pwrView[3]];
  }
  persistWasmSave();
  if (IS_MP_CHILD || !serverEconomyAuthed) return;
  const apiBase = getServerBaseUrl();
  if (!apiBase) return;
  fetch(`${apiBase}/api/economy/powerup/use`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: kind & 3 }),
  })
    .then((r) => (r.ok || r.status === 400 ? r.json() : null))
    .then((data) => {
      if (data && data.economy) applyServerEconomy(data.economy, true);
    })
    .catch(() => {});
}

let pangramBankedCoins = 0;
let pangramBankedScore = 0;
let pangramLastBankAt = 0;
let echoBankedScore = 0;
let echoLastBankAt = 0;

function tickQuickFoxLiveBank() {
  if (!W || W.bcw_game_mode() !== MODE_PANGRAM || W.bcw_phase() !== PHASE_PLAYING) return;
  const runCoins = Math.max(0, W.bcw_run_coins() | 0);
  const score = Math.max(0, W.bcw_score() | 0);
  if (runCoins < pangramBankedCoins) pangramBankedCoins = 0;
  if (score < pangramBankedScore) pangramBankedScore = 0;
  const now = Date.now();
  if (now - pangramLastBankAt < 9500) return;

  let deltaCoins = runCoins - pangramBankedCoins;
  const deltaScore = score - pangramBankedScore;
  if (deltaCoins <= 0 && deltaScore >= 180) {
    deltaCoins = Math.max(3, Math.min(60, Math.floor(deltaScore / 60)));
  }
  if (deltaCoins >= 3) {
    pangramLastBankAt = now;
    pangramBankedCoins = Math.max(pangramBankedCoins, runCoins);
    pangramBankedScore = score;
    claimServerRunReward(Math.max(deltaScore, deltaCoins * 120), Math.max(1, W.bcw_level() | 0), 0, deltaCoins, 'pangram');
    reportBitsCrushRun('pangram', score, W.bcw_level() | 0, W.bcw_max_combo() | 0, false);
  }
}

function tickEchoCwLiveBank() {
  if (!isEchoMode() || echoCw.state.phase !== PHASE_PLAYING) return;
  const score = Math.max(0, echoCw.state.score | 0);
  if (score < echoBankedScore) echoBankedScore = 0;
  const now = Date.now();
  if (now - echoLastBankAt < 9500) return;

  const deltaScore = score - echoBankedScore;
  if (deltaScore >= 300) {
    const deltaCoins = Math.max(5, Math.min(80, Math.round(deltaScore / 25)));
    echoLastBankAt = now;
    echoBankedScore = score;
    claimServerRunReward(deltaScore, Math.max(1, echoCw.state.level | 0), 0, deltaCoins, 'echo_cw');
    reportBitsCrushRun('echo_cw', score, echoCw.state.level | 0, echoCw.state.streak | 0, false);
  }
}

let COIN_EARNING_MODES = new Set(['morse_rx', 'pangram', 'sky_strike', 'echo_cw']);

function claimServerRunReward(score, level, gatekeepers, runCoins, modeName) {
  if (IS_MP_CHILD || !serverEconomyAuthed) return;
  if (!COIN_EARNING_MODES.has(modeName)) {
    if (serverEconomyState) applyServerEconomy(serverEconomyState, true);
    return;
  }
  const apiBase = getServerBaseUrl();
  if (!apiBase) return;
  fetch(`${apiBase}/api/economy/run/reward`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: modeName,
      score: Math.max(0, score | 0),
      level: Math.max(1, level | 0),
      gatekeepers: Math.max(0, gatekeepers | 0),
      run_coins: Math.max(0, runCoins | 0),
    }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.economy) applyServerEconomy(data.economy, true);
    })
    .catch(() => {});
}

function hydrateSaveIntoWasm(name = activePlayerName) {
  if (!saveView) return;
  const raw = readLocalSave(name);
  if (W && typeof W.bcw_reset_letter_mastery === 'function') W.bcw_reset_letter_mastery();
  if (!raw) {
    saveView[0] = 0;
    saveView[1] = 1;
    saveView[2] = 60;
    saveView[3] = 1;
    saveView[4] = 1;
    saveView[5] = 0;
    saveView[6] = 0;
    localPwrCache = STARTER_PWR.slice();
    applyActivePowerupsToWasm();
    if (serverEconomyState) applyServerEconomy(serverEconomyState, false);
    updateProfileMetaUI();
    return;
  }
  saveView[0] = (raw.bestScore | 0) >>> 0;
  saveView[1] = Math.max(1, (raw.bestLevel | 0)) >>> 0;
  const needsEconomyReset = (raw.economyVersion | 0) < ECONOMY_VERSION;
  if (needsEconomyReset) {
    saveView[2] = 60;
    saveView[3] = 1;
    saveView[4] = 1;
    saveView[5] = 0;
    saveView[6] = 0;
    localPwrCache = STARTER_PWR.slice();
  } else {
    saveView[2] = Math.max(0, (raw.coins ?? 60) | 0) >>> 0;
    saveView[3] = Math.max(0, (raw.spins ?? 1) | 0) >>> 0;
    saveView[4] = Math.max(0, (raw.crates ?? 1) | 0) >>> 0;
    let mask = 0;
    if (typeof raw.passivesMask === 'number') {
      mask = raw.passivesMask >>> 0;
    } else if (Array.isArray(raw.passives)) {
      for (let i = 0; i < PASSIVE_DEFS.length; i++) {
        if (raw.passives.includes(PASSIVE_DEFS[i].id)) mask |= (1 << i);
      }
    }
    saveView[5] = (mask & 0xFF) >>> 0;
    saveView[6] = Math.max(0, (raw.totalCratesOpened | 0)) >>> 0;
    if (Array.isArray(raw.pwr) && raw.pwr.length === 4) {
      localPwrCache = raw.pwr.map((v) => Math.max(0, (v | 0)) >>> 0);
    } else {
      localPwrCache = STARTER_PWR.slice();
    }
  }
  applyActivePowerupsToWasm();
  saveView[7] = (raw.hexMode === 'hex' || raw.hexMode === 1 || raw.fmtHex) ? 1 : 0;
  saveView[8] = (raw.targetMode === 'seq' || raw.targetMode === 1) ? 1 : 0;
  saveView[9] = raw.soundOn === false ? 0 : 1;
  saveView[10] = raw.musicOn === false ? 0 : 1;
  saveView[11] = (raw.gameMode | 0) % 5;
  saveView[12] = (raw.morseSpeed != null ? (raw.morseSpeed | 0) : 1) % 3;
  saveView[13] = (raw.morseKeyMode | 0) % 4;
  saveView[14] = raw.ituStrictMode ? 1 : 0;
  saveView[15] = raw.pangramPacer ? 1 : 0;
  saveView[16] = raw.laserBarMode ? 1 : 0;
  const storedW = Array.isArray(raw.letterWeights) ? raw.letterWeights : raw.letterMastery;
  if (letterMasteryView && Array.isArray(storedW)) {
    for (let i = 0; i < 26; i++) letterMasteryView[i] = Math.max(0, Math.min(100, storedW[i] | 0));
  }
  if (W && typeof W.bcw_hydrate_weights === 'function') W.bcw_hydrate_weights();
  if (serverEconomyState) applyServerEconomy(serverEconomyState, false);
  if (needsEconomyReset) persistWasmSave();
  updateProfileMetaUI();
}

function persistWasmSave() {
  if (!saveView) return;
  if (W && typeof W.bcw_finalize_weights === 'function') W.bcw_finalize_weights();
  const mask = saveView[5] >>> 0;
  const passives = [];
  for (let i = 0; i < PASSIVE_DEFS.length; i++) {
    if ((mask >> i) & 1) passives.push(PASSIVE_DEFS[i].id);
  }
  const obj = {
    economyVersion: ECONOMY_VERSION,
    playerName: activePlayerName,
    bestScore: saveView[0] >>> 0,
    bestLevel: saveView[1] >>> 0,
    coins: saveView[2] >>> 0,
    spins: saveView[3] >>> 0,
    crates: saveView[4] >>> 0,
    passivesMask: mask,
    passives,
    totalCratesOpened: saveView[6] >>> 0,
    pwr: pwrView ? [pwrView[0] >>> 0, pwrView[1] >>> 0, pwrView[2] >>> 0, pwrView[3] >>> 0] : localPwrCache.slice(),
    hexMode: saveView[7] ? 'hex' : 'dec',
    targetMode: saveView[8] ? 'seq' : 'any',
    soundOn: saveView[9] !== 0,
    musicOn: saveView[10] !== 0,
    gameMode: saveView[11] >>> 0,
    morseSpeed: saveView[12] >>> 0,
    morseKeyMode: saveView[13] >>> 0,
    ituStrictMode: saveView[14] !== 0,
    pangramPacer: saveView[15] !== 0,
    laserBarMode: saveView[16] !== 0,
    letterWeights: letterMasteryView ? Array.from(letterMasteryView) : [],
  };
  try {
    const key = encodePlayerStorageKey(activePlayerName);
    localStorage.setItem(key, JSON.stringify(obj));
    if (activePlayerName) {
      registerUserName(activePlayerName);
      if (!IS_MP_CHILD) localStorage.setItem(LAST_PLAYER_KEY, activePlayerName);
    } else if (!IS_MP_CHILD) {
      localStorage.removeItem(LAST_PLAYER_KEY);
    }
  } catch {}
  updateProfileMetaUI();
}

/* ---------- Procedural Web Audio Synthesizer & 5-Layer Additive Soundtrack ---------- */
let audioCtx = null;
let masterGain = null;
let musicGain = null;
let noiseBuf = null;
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98, 1760.0];
const BIT_NOTES  = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
const MUSIC_BASS = [110.00, 87.31, 130.81, 98.00];
const MUSIC_CHORDS = [
  [220.00, 261.63, 329.63, 440.00],
  [174.61, 220.00, 261.63, 349.23],
  [261.63, 329.63, 392.00, 523.25],
  [196.00, 246.94, 293.66, 392.00],
];
const LEAD_NOTES = [
  523.25, 0, 659.25, 0, 783.99, 0, 659.25, 587.33, 523.25, 0, 440.00, 0, 523.25, 0, 659.25, 0,
  523.25, 0, 659.25, 0, 698.46, 0, 659.25, 523.25, 440.00, 0, 523.25, 0, 698.46, 0, 659.25, 0,
  783.99, 0, 659.25, 0, 523.25, 0, 659.25, 783.99, 1046.5, 0, 783.99, 0, 659.25, 0, 523.25, 0,
  783.99, 0, 880.00, 0, 783.99, 0, 659.25, 587.33, 587.33, 0, 659.25, 0, 783.99, 0, 0, 0,
];
const BOSS_LEAD = [
  440.00, 440.00, 0, 523.25, 493.88, 0, 440.00, 0, 392.00, 0, 440.00, 523.25, 659.25, 0, 587.33, 0,
];

let musicStep = 0;
let nextNoteAt = 0;
let musicTimer = null;

function isSoundOn() { return !saveView || saveView[9] !== 0; }
function isMusicOn() { return !saveView || saveView[10] !== 0; }

function ensureAudio() {
  if (!isSoundOn()) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { audioCtx = new AC({ latencyHint: 'interactive' }); } catch { audioCtx = new AC(); }
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.42;
    masterGain.connect(audioCtx.destination);
    musicGain = audioCtx.createGain();
    musicGain.gain.value = 0.38;
    musicGain.connect(masterGain);
    const len = Math.floor(audioCtx.sampleRate * 0.5);
    noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

function tone(freq, dur, type = 'sine', vol = 0.22, delay = 0, slideTo = 0) {
  const ac = ensureAudio();
  if (!ac || !masterGain) return;
  const now = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, freq), now);
  if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(vol, now + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}


/* Zero-latency always-running 600 Hz hardware VCA CW carrier + brass contact click + iambic queue */
const activeCwNodes = [];
const activeCwTimers = [];
let txCarrierOsc = null;
let txCarrierGain = null;
let cwTxQueueEnd = 0;

function ensureTxCarrier(ac) {
  if (txCarrierOsc && txCarrierGain) return true;
  if (!ac || !masterGain) return false;
  txCarrierOsc = ac.createOscillator();
  txCarrierGain = ac.createGain();
  txCarrierOsc.type = 'sine';
  txCarrierOsc.frequency.setValueAtTime(600, ac.currentTime);
  txCarrierGain.gain.setValueAtTime(0.0001, ac.currentTime);
  txCarrierOsc.connect(txCarrierGain);
  txCarrierGain.connect(masterGain);
  txCarrierOsc.start(ac.currentTime);
  return true;
}

function playBrassClick(ac, t0) {
  // Ultra-crisp 1.8ms mechanical brass telegraph contact tick
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(2700, t0);
  osc.frequency.exponentialRampToValueAtTime(950, t0 + 0.0022);
  g.gain.setValueAtTime(0.055, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.0022);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + 0.003);
}

function hapticSnap(ms) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
}

let cwMic = null;
let skyGyroEnabled = false;
let stopSkyGyro = () => {};
let icrTrainer = null;
let icrModeActive = false;
function isMicSidetoneMuted() {
  return !!(cwMic && cwMic.isActive() && cwMic.getConfig().muteSidetone);
}

function cwKeyDown() {
  if (isMicSidetoneMuted()) { setCwLamp(true); return; }
  const ac = ensureAudio();
  if (!ac || !ensureTxCarrier(ac)) return;
  const t0 = ac.currentTime;
  cwTxQueueEnd = 0;
  txCarrierGain.gain.cancelScheduledValues(t0);
  txCarrierGain.gain.setValueAtTime(Math.max(0.0001, txCarrierGain.gain.value), t0);
  txCarrierGain.gain.linearRampToValueAtTime(0.54, t0 + 0.002);
  playBrassClick(ac, t0);
  hapticSnap(10);
  setCwLamp(true);
}
function cwKeyUp() {
  if (txCarrierGain && audioCtx) {
    const t0 = audioCtx.currentTime;
    try {
      txCarrierGain.gain.cancelScheduledValues(t0);
      txCarrierGain.gain.setValueAtTime(Math.max(0.0001, txCarrierGain.gain.value), t0);
      txCarrierGain.gain.linearRampToValueAtTime(0.0001, t0 + 0.0025);
    } catch {}
  }
  setCwLamp(false);
}

function cwTxKeyerPulse(isDah) {
  if (isMicSidetoneMuted()) { setCwLamp(true); setTimeout(() => setCwLamp(false), isDah ? 160 : 65); return; }
  const ac = ensureAudio();
  if (!ac || !ensureTxCarrier(ac)) return;
  const now = ac.currentTime;
  const unit = getMorseUnitSec();
  const dur = isDah ? unit * 3 : unit;
  const gap = Math.max(0.024, unit * 0.85);
  const ramp = 0.0022;

  let t0;
  if (now >= cwTxQueueEnd) {
    // Instant bare-metal fire: 0.0ms wait!
    t0 = now;
    txCarrierGain.gain.cancelScheduledValues(now);
    txCarrierGain.gain.setValueAtTime(Math.max(0.0001, txCarrierGain.gain.value), now);
  } else if (cwTxQueueEnd - now > unit * 1.8) {
    // Ultra-fast burst cap: cleanly gate off for 20ms then snap into new pulse so audio never lags behind thumb
    txCarrierGain.gain.cancelScheduledValues(now);
    txCarrierGain.gain.setValueAtTime(Math.max(0.0001, txCarrierGain.gain.value), now);
    txCarrierGain.gain.linearRampToValueAtTime(0.0001, now + 0.0025);
    t0 = now + 0.022;
  } else {
    // Crisp iambic keyer queue right behind previous pulse + 1u silence gap (zero mush!)
    t0 = cwTxQueueEnd;
  }

  const holdEnd = Math.max(t0 + ramp + 0.008, t0 + dur - ramp);
  const tEnd = holdEnd + ramp;
  txCarrierGain.gain.setValueAtTime(0.0001, t0);
  txCarrierGain.gain.linearRampToValueAtTime(0.52, t0 + ramp);
  txCarrierGain.gain.setValueAtTime(0.52, holdEnd);
  txCarrierGain.gain.linearRampToValueAtTime(0.0001, tEnd);
  playBrassClick(ac, t0);
  hapticSnap(isDah ? 14 : 7);

  cwTxQueueEnd = tEnd + gap;

  const onDelay = Math.max(0, (t0 - now) * 1000);
  const offDelay = Math.max(10, (tEnd - now) * 1000);
  const tidOn = setTimeout(() => setCwLamp(true), onDelay);
  const tidOff = setTimeout(() => setCwLamp(false), offDelay);
  activeCwTimers.push(tidOn, tidOff);
}
function setCwLamp(on) {
  const led = $('bcx-cw-led');
  const rep = $('bcx-rx-replay');
  if (led) led.classList.toggle('is-cw-lit', on);
  if (rep) rep.classList.toggle('is-cw-lit', on);
}
let cwRxQueueEnd = 0;
let cwRxQueuedCount = 0;
function stopActiveCw() {
  while (activeCwNodes.length) {
    const n = activeCwNodes.pop();
    try { n.stop(); n.disconnect(); } catch {}
  }
  while (activeCwTimers.length) {
    clearTimeout(activeCwTimers.pop());
  }
  cwRxQueueEnd = 0;
  cwRxQueuedCount = 0;
  setCwLamp(false);
}
function getMorseUnitSec() {
  const idx = W ? (W.bcw_morse_speed() % 3) : 1;
  return MORSE_UNIT_SEC[idx] || 0.092;
}

function cwPulse(durSec, vol = 0.50, delaySec = 0) {
  const ac = ensureAudio();
  if (!ac || !masterGain) return;
  const t0 = ac.currentTime + delaySec;
  const ramp = 0.003;
  const holdEnd = Math.max(t0 + ramp + 0.008, t0 + durSec - ramp);
  const tEnd = holdEnd + ramp;

  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(600, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + ramp);
  g.gain.setValueAtTime(vol, holdEnd);
  g.gain.linearRampToValueAtTime(0.0001, tEnd);

  osc.connect(g);
  g.connect(masterGain);
  osc.start(t0);
  osc.stop(tEnd + 0.008);
  activeCwNodes.push(osc);
  osc.onended = () => {
    const idx = activeCwNodes.indexOf(osc);
    if (idx >= 0) activeCwNodes.splice(idx, 1);
  };

  // Synced visual light signal flash (matches DiMorse light signal)
  const onMs = Math.max(0, Math.round(delaySec * 1000));
  const offMs = Math.max(onMs + 15, Math.round((delaySec + durSec) * 1000));
  activeCwTimers.push(setTimeout(() => setCwLamp(true), onMs));
  activeCwTimers.push(setTimeout(() => setCwLamp(false), offMs));
}

function activeGamePhase() {
  if (isSkyStrikeMode()) return skyStrike.state.phase;
  if (isEchoMode()) return echoCw.state.phase;
  return W ? W.bcw_phase() : 0;
}

function scheduleMusicStep(t, step) {
  if (!audioCtx || !musicGain) return;
  const sky = isSkyStrikeMode();
  const lv = sky ? skyStrike.state.wave : (W ? W.bcw_level() : 1);
  const fever = sky ? (skyStrike.state.feverMs > 0) : (W ? W.bcw_fever_ms() > 0 : false);
  const boss = sky ? !!skyStrike.state.boss : (W ? W.bcw_gatekeeper_active() !== 0 : false);
  const stepInBar = step & 15;
  const bar = (step >> 4) & 3;
  const root = MUSIC_BASS[bar];
  const chord = MUSIC_CHORDS[bar];

  // Layer 1: Punchy kick & crisp hi-hat
  if (stepInBar % 4 === 0) {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(g); g.connect(musicGain);
    osc.start(t); osc.stop(t + 0.14);
  }
  if (noiseBuf && (stepInBar % 2 === 1 || (fever && stepInBar % 2 === 0))) {
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = audioCtx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.value = stepInBar % 4 === 2 ? 4200 : 7600;
    const g = audioCtx.createGain();
    const v = stepInBar % 4 === 2 ? 0.11 : 0.06;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(flt); flt.connect(g); g.connect(musicGain);
    src.start(t); src.stop(t + 0.05);
  }

  // Layer 2: Driving octave synth bass
  if (stepInBar % 2 === 0) {
    const bassFreq = (stepInBar % 4 === 2) ? root * 2 : root;
    const osc = audioCtx.createOscillator();
    const flt = audioCtx.createBiquadFilter();
    const g = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(bassFreq, t);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(fever ? 1100 : 620, t);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(flt); flt.connect(g); g.connect(musicGain);
    osc.start(t); osc.stop(t + 0.12);
  }

  // Layer 3: Sparkly candy arpeggio (lv >= 2 or fever)
  if (lv >= 2 || fever) {
    const note = chord[stepInBar & 3] * (fever ? 2 : 1);
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(note, t);
    g.gain.setValueAtTime(0.085, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(g); g.connect(musicGain);
    osc.start(t); osc.stop(t + 0.10);
  }

  // Layer 4: Catchy chiptune melody lead (lv >= 3 or boss or fever)
  if (lv >= 3 || boss || fever) {
    const leadFreq = boss ? BOSS_LEAD[stepInBar] : LEAD_NOTES[step & 63];
    if (leadFreq > 0) {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = boss ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(leadFreq * (fever ? 1.5 : 1), t);
      g.gain.setValueAtTime(0.065, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      osc.connect(g); g.connect(musicGain);
      osc.start(t); osc.stop(t + 0.14);
    }
  }
}

function startMusicLoop() {
  if (musicTimer || !isSoundOn() || !isMusicOn()) return;
  const ac = ensureAudio();
  if (!ac) return;
  nextNoteAt = ac.currentTime + 0.04;
  musicTimer = setInterval(() => {
    if (!audioCtx || !isSoundOn() || !isMusicOn() || activeGamePhase() !== PHASE_PLAYING) return;
    const bpm = isSkyStrikeMode()
      ? (122 + Math.min(34, (skyStrike.state.wave - 1) * 4) + (skyStrike.state.feverMs > 0 ? 12 : 0) + (skyStrike.state.boss ? 8 : 0))
      : (W ? W.bcw_current_bpm() : 120);
    const sixteenth = 60 / Math.max(60, bpm) / 4;
    while (nextNoteAt < audioCtx.currentTime + 0.12) {
      scheduleMusicStep(nextNoteAt, musicStep++);
      nextNoteAt += sixteenth;
    }
  }, 30);
}

function stopMusicLoop() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}

function drainSfxQueue() {
  if (!W) return;
  const count = W.bcw_sfx_count();
  if (count === 0) return;
  for (let i = 0; i < count; i++) {
    const base = sfxPtrU32 + i * SFX_STRIDE_U32;
    const type = memU32[base];
    const arg0 = memU32[base + 1];
    const arg1 = memU32[base + 2];
    switch (type) {
      case 1: case 2: { // BIT_ON / BIT_OFF
        const isOn = type === 1;
        const f = BIT_NOTES[arg0 & 7];
        tone(isOn ? f * 1.5 : f * 0.9, 0.075, isOn ? 'triangle' : 'sine', isOn ? 0.24 : 0.14, 0, isOn ? f * 2.0 : f * 0.65);
        break;
      }
      case 3: { // TYPE_KEY
        const f = 330 + (arg0 % 8) * 55;
        tone(f, 0.065, 'triangle', 0.16, 0, f * 1.01);
        tone(f * 2, 0.04, 'sine', 0.07, 0);
        break;
      }
      case 4: { // MATCH (arg1 >= 11 encodes Morse zap power tier 1..5)
        const idx = Math.min(PENTATONIC.length - 1, Math.max(0, arg0 - 1));
        const f = PENTATONIC[idx];
        if (arg1 >= 11) {
          const zlen = Math.min(5, arg1 - 10);
          if (zlen === 1) {
            tone(f * 1.25, 0.075, 'triangle', 0.15, 0, f * 1.45);
          } else if (zlen === 2) {
            tone(f, 0.13, 'triangle', 0.22, 0, f * 1.08);
            tone(f * 1.5, 0.12, 'sine', 0.14, 0.03);
          } else if (zlen === 3) {
            tone(160, 0.14, 'sine', 0.20, 0, 72);
            tone(f, 0.18, 'triangle', 0.26, 0, f * 1.05);
            tone(f * 1.5, 0.18, 'sine', 0.18, 0.03);
            tone(f * 2.0, 0.16, 'triangle', 0.16, 0.06);
          } else {
            tone(130, 0.28, 'sine', 0.34, 0, 42);
            tone(220, 0.22, 'sawtooth', 0.14, 0, 88);
            const chord = zlen >= 5 ? [1, 1.25, 1.5, 2.0, 2.5] : [1, 1.25, 1.5, 2.0];
            chord.forEach((mul, k) => tone(f * mul, 0.26, k % 2 ? 'sine' : 'triangle', 0.22, k * 0.032, f * mul * 1.04));
          }
        } else {
          tone(f, 0.16, 'triangle', 0.28, 0, f * 1.04);
          tone(f * 1.5, 0.18, 'sine', 0.16, 0.035);
          if (arg1 >= 2) tone(f * 2.0, 0.16, 'sine', 0.18, 0.065);
        }
        break;
      }
      case 5: // MULTI_KILL
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, k) => tone(f, 0.22, 'triangle', 0.22, k * 0.045));
        break;
      case 6: // COIN
        tone(1318.5, 0.09, 'sine', 0.18, 0);
        tone(1760.0, 0.14, 'sine', 0.20, 0.055);
        break;
      case 7: // FEVER
        tone(110, 0.45, 'sawtooth', 0.22, 0, 55);
        [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, k) => tone(f, 0.24, 'triangle', 0.2, 0.04 + k * 0.05));
        break;
      case 8: // BOSS_SPAWN
        tone(220, 0.28, 'sawtooth', 0.24, 0, 146.8);
        tone(293.66, 0.28, 'sawtooth', 0.22, 0.18, 196.0);
        tone(110, 0.42, 'triangle', 0.28, 0.32, 82.4);
        break;
      case 9: // LEVEL_UP
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, k) => tone(f, 0.28, 'triangle', 0.24, k * 0.06));
        break;
      case 10: // DAMAGE
        tone(190, 0.26, 'sawtooth', 0.28, 0, 62);
        tone(135, 0.28, 'square', 0.16, 0.05, 50);
        break;
      case 11: // WRONG
        tone(175, 0.18, 'sawtooth', 0.24, 0, 118);
        tone(132, 0.22, 'square', 0.16, 0.04, 88);
        break;
      case 12: // PWR_EMP
        tone(420, 0.32, 'sawtooth', 0.24, 0, 75);
        tone(880, 0.22, 'sine', 0.18, 0.04, 1760);
        break;
      case 13: // PWR_FREEZE
        [1567.98, 1318.5, 1046.5, 1760].forEach((f, k) => tone(f, 0.22, 'sine', 0.16, k * 0.05));
        break;
      case 14: // PWR_ZAP
        tone(1400, 0.16, 'sawtooth', 0.2, 0, 320);
        tone(1046.5, 0.16, 'triangle', 0.22, 0.06, 1567.98);
        break;
      case 15: // CLEAR
        tone(220, 0.07, 'sine', 0.12, 0, 140);
        break;
      case 16: // TAB_HOP
        tone(520, 0.055, 'triangle', 0.14, 0, 640);
        break;
      case 17: // SLOT_WIN
        tone(659.25, 0.14, 'triangle', 0.22, 0);
        tone(880.0, 0.18, 'triangle', 0.22, 0.06);
        break;
      case 18: case 20: // JACKPOT / CRATE_OPEN
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0].forEach((f, k) => tone(f, 0.26, 'triangle', 0.24, k * 0.055));
        break;
      case 19: // CRATE_TAP
        tone(320 + arg0 * 130, 0.09, 'triangle', 0.24, 0, 420 + arg0 * 150);
        break;
      case 21: { // MORSE_DIT: zero-latency WPM-scaled hardware keyer dit
        cwTxKeyerPulse(false);
        break;
      }
      case 22: { // MORSE_DAH: zero-latency WPM-scaled hardware keyer dah
        cwTxKeyerPulse(true);
        break;
      }
      case 23: { // MORSE_PLAY: strict ITU-R M.1677 buffered queue (1:3:1 intra-char, 3u inter-char gap)
        const ac = ensureAudio();
        const mLen = (arg1 >>> 8) & 7;
        const mBits = arg1 & 0xFF;
        const isRx = W.bcw_game_mode() === MODE_MORSE_RX;
        const vol = isRx ? 0.56 : 0.38;
        const unit = getMorseUnitSec();
        const interCharGap = unit * 3; // Mil-spec / ITU-R M.1677 character spacing
        if (!ac) break;
        const now = ac.currentTime;
        // Reset queue cleanly if idle or expired
        if (cwRxQueueEnd <= now + 0.01) {
          cwRxQueueEnd = now + 0.03;
          cwRxQueuedCount = 0;
        }
        // Cap buffer depth to 2 queued characters so audio stays responsive (never stacks a huge backlog)
        if (isRx && cwRxQueuedCount >= 2) {
          break;
        }
        let off = cwRxQueueEnd - now;
        for (let b = 0; b < mLen; b++) {
          const isDah = ((mBits >> (mLen - 1 - b)) & 1) !== 0;
          const dur = isDah ? unit * 3 : unit;
          cwPulse(dur, vol, off);
          off += dur + (b + 1 < mLen ? unit : 0);
        }
        // Reserve full ITU-R 3-unit silence gap after the final element before next char can start
        cwRxQueueEnd = now + off + interCharGap;
        cwRxQueuedCount++;
        const decTimer = setTimeout(() => {
          if (cwRxQueuedCount > 0) cwRxQueuedCount--;
        }, Math.max(20, Math.round((off + interCharGap) * 1000)));
        activeCwTimers.push(decTimer);
        break;
      }
      case 24: // SHIFT_SLIDE (crisp mechanical barrel-shift click)
        tone(arg1 === 0 ? 480 : 380, 0.048, 'triangle', 0.22, 0, arg1 === 0 ? 640 : 290);
        break;
      case 25: // SHIFT_FUSE (massive register OR fusion blast!)
        [440, 554.37, 659.25, 880, 1108.73].forEach((f, k) => tone(f, 0.24, 'triangle', 0.24, k * 0.035));
        break;
      default: break;
    }
  }
  W.bcw_sfx_clear();
  W.bcw_pgs_clear();
}


function morseCodeToStr(code) {
  const len = (code >>> 8) & 7;
  const bits = code & 0xFF;
  const parts = [];
  for (let i = 0; i < len; i++) {
    parts.push(((bits >> (len - 1 - i)) & 1) ? '▬' : '●');
  }
  return parts.join(' ');
}

function drawMorseGlyphs(ctx, code, cx, cy, scale, baseColor = '#00FFE6', matchedCount = 0) {
  const len = (code >>> 8) & 7;
  const bits = code & 0xFF;
  if (len <= 0) return;
  const dotW = 5.6 * scale;
  const dahW = 13.5 * scale;
  const h    = 5.2 * scale;
  const gap  = 5.0 * scale;

  let totalW = 0;
  for (let i = 0; i < len; i++) {
    const isDah = ((bits >> (len - 1 - i)) & 1) !== 0;
    totalW += isDah ? dahW : dotW;
    if (i + 1 < len) totalW += gap;
  }

  let x = cx - totalW * 0.5;
  ctx.save();
  ctx.lineWidth = Math.max(1.5, 2.0 * scale);
  ctx.strokeStyle = 'rgba(10, 4, 24, 0.94)';
  for (let i = 0; i < len; i++) {
    const isDah = ((bits >> (len - 1 - i)) & 1) !== 0;
    ctx.fillStyle = (i < matchedCount) ? '#00FF59' : baseColor;
    if (isDah) {
      const rx = h * 0.5;
      const y = cy - rx;
      ctx.beginPath();
      ctx.roundRect(x, y, dahW, h, rx);
      ctx.stroke();
      ctx.fill();
      x += dahW + gap;
    } else {
      const r = dotW * 0.5;
      ctx.beginPath();
      ctx.arc(x + r, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
      x += dotW + gap;
    }
  }
  ctx.restore();
}

/* ---------- Interactive Morse Code Card Pro PCB (Dichotomic Binary Tree) ---------- */
const PCB_NODES = [
  // Left branch (DIT = Circles — standard CW paddle: DIT left, DAH right)
  { code: '.',    parent: '',    ch: 'E', x: 132, y: 34,  lx: 132, ly: 21, dah: false },
  { code: '..',   parent: '.',   ch: 'I', x: 96,  y: 34,  lx: 96,  ly: 21, dah: false },
  { code: '...',  parent: '..',  ch: 'S', x: 60,  y: 34,  lx: 60,  ly: 21, dah: false },
  { code: '....', parent: '...', ch: 'H', x: 26,  y: 34,  lx: 26,  ly: 21, dah: false },
  { code: '...-', parent: '...', ch: 'V', x: 60,  y: 68,  lx: 44,  ly: 71, dah: true  },
  { code: '..-',  parent: '..',  ch: 'U', x: 96,  y: 68,  lx: 113, ly: 71, dah: true  },
  { code: '..-.', parent: '..-', ch: 'F', x: 96,  y: 98,  lx: 82,  ly: 101, dah: false },
  { code: '.-',   parent: '.',   ch: 'A', x: 132, y: 120, lx: 149, ly: 123, dah: true  },
  { code: '.-.',  parent: '.-',  ch: 'R', x: 96,  y: 120, lx: 96,  ly: 135, dah: false },
  { code: '.-..', parent: '.-.', ch: 'L', x: 60,  y: 120, lx: 46,  ly: 123, dah: false },
  { code: '.--',  parent: '.-',  ch: 'W', x: 132, y: 156, lx: 149, ly: 159, dah: true  },
  { code: '.--.', parent: '.--', ch: 'P', x: 96,  y: 156, lx: 82,  ly: 159, dah: false },
  { code: '.---', parent: '.--', ch: 'J', x: 132, y: 180, lx: 115, ly: 183, dah: true  },
  // Right branch (DAH = Rectangles — standard CW paddle: DIT left, DAH right)
  { code: '-',    parent: '',    ch: 'T', x: 188, y: 34,  lx: 188, ly: 21, dah: true  },
  { code: '--',   parent: '-',   ch: 'M', x: 228, y: 34,  lx: 228, ly: 21, dah: true  },
  { code: '---',  parent: '--',  ch: 'O', x: 270, y: 34,  lx: 270, ly: 21, dah: true  },
  { code: '--.',  parent: '--',  ch: 'G', x: 228, y: 66,  lx: 214, ly: 69, dah: false },
  { code: '--.-', parent: '--.', ch: 'Q', x: 270, y: 66,  lx: 270, ly: 81, dah: true  },
  { code: '--..', parent: '--.', ch: 'Z', x: 228, y: 94,  lx: 214, ly: 97, dah: false },
  { code: '-.',   parent: '-',   ch: 'N', x: 188, y: 114, lx: 174, ly: 117, dah: false },
  { code: '-.-',  parent: '-.',  ch: 'K', x: 228, y: 114, lx: 243, ly: 105, dah: true  },
  { code: '-.--', parent: '-.-', ch: 'Y', x: 270, y: 114, lx: 270, ly: 103, dah: true  },
  { code: '-.-.', parent: '-.-', ch: 'C', x: 228, y: 142, lx: 214, ly: 145, dah: false },
  { code: '-..',  parent: '-.',  ch: 'D', x: 188, y: 156, lx: 174, ly: 159, dah: false },
  { code: '-..-', parent: '-..', ch: 'X', x: 228, y: 156, lx: 247, ly: 159, dah: true  },
  { code: '-...', parent: '-..', ch: 'B', x: 188, y: 180, lx: 205, ly: 183, dah: false },
];
const pcbNodeEls = new Map();
const pcbTraceEls = new Map();

function buildMorseCardPCB() {
  const host = $('bcx-card-svg-host');
  if (!host || host.firstChild) return;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  const svg = el('svg', { viewBox: '0 0 320 194', class: 'bcx-card-svg', role: 'img', 'aria-label': 'Morse Code Card Pro Tree' });

  const tL = el('text', { x: 46, y: 12, class: 'bcx-pcb-title', 'text-anchor': 'start' });
  tL.textContent = 'MORSE';
  const tR = el('text', { x: 274, y: 12, class: 'bcx-pcb-title', 'text-anchor': 'end' });
  tR.textContent = 'CODE';
  svg.append(tL, tR);
  svg.append(el('circle', { cx: 304, cy: 11, r: 5.5, fill: '#f1ebd5', stroke: '#c8bc96', 'stroke-width': 1.5 }));
  svg.append(el('path', { d: 'M152 10 L168 10 L160 22 Z M160 10 L160 34', class: 'bcx-pcb-trace' }));

  const byCode = new Map();
  for (const n of PCB_NODES) byCode.set(n.code, n);

  for (const n of PCB_NODES) {
    const p = n.parent ? byCode.get(n.parent) : { x: 160, y: 34 };
    const line = el('line', { x1: p.x, y1: p.y, x2: n.x, y2: n.y, class: 'bcx-pcb-trace' });
    svg.append(line);
    pcbTraceEls.set(n.code, line);
  }

  for (const n of PCB_NODES) {
    const shape = n.dah
      ? el('rect', { x: n.x - 8, y: n.y - 4.5, width: 16, height: 9, rx: 2, class: 'bcx-pcb-node' })
      : el('circle', { cx: n.x, cy: n.y, r: 5.5, class: 'bcx-pcb-node' });
    svg.append(shape);
    pcbNodeEls.set(n.code, shape);
    const lbl = el('text', { x: n.lx, y: n.ly, class: 'bcx-pcb-lbl', 'text-anchor': 'middle' });
    lbl.textContent = n.ch;
    svg.append(lbl);
  }

  host.append(svg);
}

function syncMorseCardLEDs(morseStr, targetCharCode) {
  if (!pcbNodeEls.size) return;
  const litPrefixes = new Set();
  for (let i = 1; i <= morseStr.length; i++) litPrefixes.add(morseStr.slice(0, i));
  for (const n of PCB_NODES) {
    const nodeEl = pcbNodeEls.get(n.code);
    const trEl = pcbTraceEls.get(n.code);
    const isLit = litPrefixes.has(n.code);
    const isTgt = targetCharCode && n.ch.charCodeAt(0) === targetCharCode;
    nodeEl.classList.toggle('is-lit-dah', isLit && n.dah);
    nodeEl.classList.toggle('is-lit-dit', isLit && !n.dah);
    nodeEl.classList.toggle('is-target', !isLit && !!isTgt);
    if (trEl) {
      trEl.classList.toggle('is-lit-dah', isLit && n.dah);
      trEl.classList.toggle('is-lit-dit', isLit && !n.dah);
    }
  }
}

function toggleCardFullscreen() {
  try {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  } catch {}
}

const shiftRowBtns = [];
function buildShiftRowButtons() {
  const wrap = $('bcx-shift-rows');
  if (!wrap) return;
  wrap.replaceChildren();
  shiftRowBtns.length = 0;
  for (let r = 0; r < 4; r++) {
    const btn = h('button', 'bcx-shift-row-btn', `x${r + 1}`);
    btn.type = 'button';
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!W) return;
      ensureAudio();
      W.bcw_shift_select(r);
      syncHudAndKeys();
    });
    wrap.appendChild(btn);
    shiftRowBtns.push(btn);
  }
}

function syncShiftRowButtons() {
  if (!W) return;
  const cnt = W.bcw_shift_row_count();
  const sel = W.bcw_shift_sel();
  for (let r = 0; r < 4; r++) {
    const btn = shiftRowBtns[r];
    if (!btn) continue;
    btn.hidden = r >= cnt;
    const base = shiftRowsPtrU32 + r * 4;
    const val = memU32[base];
    const tgt = memU32[base + 1];
    const locked = cnt > r && val === tgt;
    btn.classList.toggle('is-active', r === sel);
    btn.classList.toggle('is-locked', locked);
    btn.textContent = locked ? `✓ x${r + 1}` : `x${r + 1}`;
  }
}


function syncRxButtons() {
  if (!W) return;
  const cnt = W.bcw_rx_choice_count();
  let sig = String(cnt);
  for (let i = 0; i < cnt; i++) sig += ':' + memU8[rxChoicesPtrU8 + i];
  if (sig === lastRxSig) return;
  lastRxSig = sig;
  const grid = $('bcx-rx-grid');
  if (!grid) return;
  grid.replaceChildren();
  for (let i = 0; i < cnt; i++) {
    const ch = memU8[rxChoicesPtrU8 + i];
    const lbl = String.fromCharCode(ch);
    const btn = h('button', 'bcx-rx-tile', lbl);
    btn.type = 'button';
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!W) return;
      ensureAudio();
      triggerKeyBloom(btn, (i + 0.5) / Math.max(1, cnt), (0.48 + i * 0.09) % 1);
      W.bcw_morse_rx_guess(ch);
      syncHudAndKeys();
    });
    grid.appendChild(btn);
  }
}


/* ---------- SKY STRIKE (Mode 5 — Vertical Morse Arcade Shooter) ---------- */
const SKY_KEYS_STORAGE = 'burnout_sky_strike_keys_v1';
const SKY_BIND_ACTIONS = [
  { id: 'up',     label: 'Fly Up',           hint: 'Move starfighter up' },
  { id: 'down',   label: 'Fly Down',         hint: 'Move starfighter down' },
  { id: 'left',   label: 'Fly Left',         hint: 'Bank & fly left' },
  { id: 'right',  label: 'Fly Right',        hint: 'Bank & fly right' },
  { id: 'dit',    label: '● DIT (Short)',    hint: 'Short Morse pulse' },
  { id: 'dah',    label: '▬ DAH (Long)',     hint: 'Long Morse pulse' },
  { id: 'submit', label: 'Fire / Straight Key', hint: 'Commit letter (or hold in Straight Key mode)' },
  { id: 'clear',  label: 'Clear Morse',      hint: 'Reset current dots/dashes' },
  { id: 'pwr0',   label: '⚡ EMP Power-Up',   hint: 'Clear bullets & push back enemies' },
  { id: 'pwr1',   label: '❄️ Freeze Power-Up', hint: 'Slow enemy movement' },
  { id: 'pwr2',   label: '💥 Zap Power-Up',   hint: 'Destroy nearest enemies' },
  { id: 'pwr3',   label: '🔥 Fever Power-Up', hint: '2× score overdrive' },
];

function defaultSkyKeys() {
  return {
    up:     'KeyW',
    down:   'KeyS',
    left:   'KeyA',
    right:  'KeyD',
    dit:    'ArrowLeft',
    dah:    'ArrowRight',
    submit: 'Space',
    clear:  'Backspace',
    pwr0:   'Digit1',
    pwr1:   'Digit2',
    pwr2:   'Digit3',
    pwr3:   'Digit4',
  };
}

function loadSkyKeys() {
  const def = defaultSkyKeys();
  try {
    const raw = JSON.parse(localStorage.getItem(SKY_KEYS_STORAGE) || 'null');
    if (raw && typeof raw === 'object') {
      for (const act of SKY_BIND_ACTIONS) {
        if (typeof raw[act.id] === 'string' && raw[act.id]) def[act.id] = raw[act.id];
      }
    }
  } catch {}
  return def;
}

let skyKeys = loadSkyKeys();
let skyBindCapture = null; // actionId string or null

function saveSkyKeys() {
  try { localStorage.setItem(SKY_KEYS_STORAGE, JSON.stringify(skyKeys)); } catch {}
}

function matchSkyKeyAction(code) {
  if (!code) return null;
  for (const act of SKY_BIND_ACTIONS) {
    if (skyKeys[act.id] === code) return act.id;
  }
  return null;
}

function renderSkyBindList() {
  const host = $('bcx-sky-bind-list');
  if (!host) return;
  host.replaceChildren();
  const promptEl = $('bcx-sky-keys-prompt');
  if (promptEl) {
    if (skyBindCapture) {
      const act = SKY_BIND_ACTIONS.find((a) => a.id === skyBindCapture);
      promptEl.hidden = false;
      promptEl.textContent = `⌨️ Press any key for "${act ? act.label : skyBindCapture}"… (Esc to cancel)`;
    } else {
      promptEl.hidden = true;
    }
  }
  for (const act of SKY_BIND_ACTIONS) {
    const row = h('div', `bcx-bind-row${skyBindCapture === act.id ? ' is-listening' : ''}`);
    const lbl = h('div', 'bcx-bind-lbl', act.label);
    lbl.appendChild(h('span', 'bcx-bind-sub', act.hint));
    const btns = h('div', 'bcx-bind-btns');
    const chip = h('button', 'bcx-bind-chip', skyBindCapture === act.id ? 'Press key…' : formatKeyCode(skyKeys[act.id]));
    chip.type = 'button';
    chip.addEventListener('click', () => {
      skyBindCapture = (skyBindCapture === act.id) ? null : act.id;
      renderSkyBindList();
    });
    btns.appendChild(chip);
    row.append(lbl, btns);
    host.appendChild(row);
  }
}

function openSkyKeysModal() {
  if (IS_MP_CHILD || mpHostOpen) return;
  if (isSkyStrikeMode() && skyStrike.state.phase === PHASE_PLAYING) {
    skyStrike.setPaused(true);
    persistWasmSave();
  } else if (W && W.bcw_phase() === PHASE_PLAYING) {
    W.bcw_set_paused(1);
    persistWasmSave();
  }
  $('bcx-settings-modal').hidden = true;
  $('bcx-keys-modal').hidden = true;
  skyBindCapture = null;
  renderSkyBindList();
  if ($('bcx-sky-keys-modal')) $('bcx-sky-keys-modal').hidden = false;
}

function closeSkyKeysModal() {
  skyBindCapture = null;
  saveSkyKeys();
  if ($('bcx-sky-keys-modal')) $('bcx-sky-keys-modal').hidden = true;
  if (!mpHostOpen) {
    if (isSkyStrikeMode()) {
      if (skyStrike.state.phase === PHASE_PAUSED) { skyStrike.setPaused(false); startMusicLoop(); }
    } else if (W && W.bcw_phase() === PHASE_PAUSED) {
      W.bcw_set_paused(0);
      startMusicLoop();
    }
  }
  syncHudAndKeys();
}

function executeSkyKeyAction(action, isDown) {
  if (!W || !isSkyStrikeMode()) return false;
  const phase = skyStrike.state.phase;
  if ((phase === PHASE_TITLE || phase === PHASE_OVER) && isDown && action === 'submit') {
    ensureAudio();
    $('bcx-overlay').hidden = true;
    startActiveModeRun();
    startMusicLoop();
    syncHudAndKeys();
    return true;
  }
  if (phase !== PHASE_PLAYING) return false;
  if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
    skyStrike.setKey(action, isDown);
    return true;
  }
  if (W.bcw_morse_is_straight_key() && (action === 'submit' || action === 'dit')) {
    if (isDown) {
      ensureAudio();
      skySkDownAt = performance.now();
      cwKeyDown();
    } else {
      cwKeyUp();
      if (skySkDownAt > 0) {
        const dur = performance.now() - skySkDownAt;
        skySkDownAt = 0;
        skyStrike.tapMorse(dur >= 170 ? 1 : 0);
      }
    }
    syncHudAndKeys();
    return true;
  }
  if (!isDown) return true;
  ensureAudio();
  if (action === 'dit') {
    skyStrike.tapMorse(0);
    triggerKeyBloom($('bcx-morse-dit'), 0.25, 0.54);
  } else if (action === 'dah') {
    skyStrike.tapMorse(1);
    triggerKeyBloom($('bcx-morse-dah'), 0.75, 0.86);
  } else if (action === 'submit') {
    if (skyStrike.state.groundGunArmed && !skyStrike.state.morseBuf) {
      skyStrike.setBombKey(true);
      skyStrike.fireGroundBomb();
    } else {
      skyStrike.commitMorseBuffer();
    }
  } else if (action === 'clear') {
    skyStrike.clearMorseBuffer();
  } else if (action === 'pwr0') {
    useActivePowerup(0);
  } else if (action === 'pwr1') {
    useActivePowerup(1);
  } else if (action === 'pwr2') {
    useActivePowerup(2);
  } else if (action === 'pwr3') {
    useActivePowerup(3);
  }
  syncHudAndKeys();
  return true;
}

let skySkDownAt = 0;

function reportBitsCrushRun(boardKey, score, level, bestCombo, completed = false, meta = null) {
  if (IS_MP_CHILD) return;
  const apiBase = getServerBaseUrl();
  if (!apiBase) return;
  const s = Math.max(0, score | 0);
  fetch(`${apiBase}/api/sessions`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      game_id: 'bits_crush',
      mode: String(boardKey || 'classic'),
      score: s,
      level: Math.max(0, level | 0),
      best_combo: Math.max(0, bestCombo | 0),
      completed: !!completed,
      meta: meta || undefined,
    }),
  }).catch(() => {});
  if (s > 0) {
    fetch(`${apiBase}/api/scores`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_id: 'bits_crush',
        board_key: String(boardKey || 'classic'),
        score: s,
        meta: meta || undefined,
      }),
    }).catch(() => {});
  }
}

function submitSkyStrikeScore(snap) {
  if (IS_MP_CHILD || !snap || snap.score <= 0) return;
  reportBitsCrushRun('sky_strike', snap.score, snap.level, snap.maxCombo, false, {
    wave: snap.level | 0,
    max_combo: snap.maxCombo | 0,
    bosses: snap.bossesBeaten | 0,
    weapon_tier: snap.weaponTier | 0,
  });
}

const skyStrike = createSkyStrikeEngine({
  sfx: {
    dit: () => tone(600, 0.065, 'sine', 0.22),
    dah: () => tone(600, 0.175, 'sine', 0.24),
    fire: () => tone(880, 0.055, 'triangle', 0.15),
    hit: () => tone(260, 0.075, 'sawtooth', 0.18),
    explode: () => { tone(120, 0.20, 'sawtooth', 0.24); tone(75, 0.26, 'triangle', 0.20); },
    damage: () => { tone(160, 0.18, 'sawtooth', 0.26); tone(105, 0.24, 'square', 0.20); },
    powerup: () => { tone(523, 0.08, 'triangle', 0.20); tone(784, 0.14, 'triangle', 0.22); },
    boss: () => { tone(140, 0.22, 'sawtooth', 0.22); tone(196, 0.26, 'sawtooth', 0.20); },
  },
  getControlHint: () => {
    const f = (id) => formatKeyCode(skyKeys[id]);
    return `FLY: ${f('up')}${f('left')}${f('down')}${f('right')} · DIT: ${f('dit')} · DAH: ${f('dah')}`;
  },
  onSkySync: (payload) => {
    if (onlineMatchActive && lobbyWS && lobbyWS.readyState === WebSocket.OPEN) {
      sendLobby({ type: 'sky_sync', ...payload });
    }
  },
  onClear: (count) => {
    onOnlinePacketCleared();
  },
  onGameOver: (snap) => {
    if (saveView && snap) {
      if (snap.score > saveView[0]) saveView[0] = snap.score >>> 0;
      if (snap.level > saveView[1]) saveView[1] = snap.level >>> 0;
      persistWasmSave();
    }
    submitSkyStrikeScore(snap);
    notifyOnlineMatchFinish();
    if (prevPhase !== PHASE_OVER) {
      prevPhase = PHASE_OVER;
      showGameOverModal();
    }
  },
});

const echoCw = createEchoCwEngine({
  getAudioCtx: () => ensureAudio(),
  isSoundOn: () => isSoundOn(),
});

function startActiveModeRun(seed) {
  if (isEchoMode()) {
    const rect = stageEl ? stageEl.getBoundingClientRect() : null;
    if (rect && rect.width >= 40 && rect.height >= 40) {
      echoCw.resize(rect.width, rect.height);
    }
    const speedIdx = W ? (W.bcw_morse_speed() % 3) : 1;
    echoCw.startRun(speedIdx);
    prevPhase = PHASE_PLAYING;
    prevTotalClears = 0;
    return;
  }
  if (isSkyStrikeMode()) {
    if (!onlineMatchActive) {
      skyStrike.setMultiplayer({ enabled: false, isHost: true, selfId: '' });
    }
    const rect = stageEl ? stageEl.getBoundingClientRect() : null;
    if (rect && rect.width >= 40 && rect.height >= 40) {
      skyStrike.resize(rect.width, rect.height);
  echoCw.resize(rect.width, rect.height);
    }
    const speedIdx = W ? (W.bcw_morse_speed() % 3) : 1;
    const passivesMask = saveView ? (saveView[5] >>> 0) : 0;
    skyStrike.startRun(seed || 0, passivesMask, speedIdx);
    prevPhase = PHASE_PLAYING;
    prevTotalClears = 0;
    startMusicLoop();
    return;
  }
  gameOverRecordedForRun = false;
  W.bcw_start_run();
  runCompletionFired = false;
  prevBayesLevel = W.bcw_level ? (W.bcw_level() | 0) : 1;
  if (currentUiMode === MODE_PANGRAM && quickFoxStartStage > 0 && typeof W.bcw_pangram_set_stage === 'function') {
    W.bcw_pangram_set_stage(quickFoxStartStage);
  }
  syncBayesianToWasm();
  prevPhase = PHASE_PLAYING;
  prevTotalClears = 0;
}

function useActivePowerup(idx) {
  if (!W) return;
  if (isSkyStrikeMode()) {
    if (skyStrike.state.phase !== PHASE_PLAYING) return;
    if (W.bcw_pwr(idx) <= 0) return;
    if (pwrView && pwrView[idx] > 0) {
      pwrView[idx] = (pwrView[idx] - 1) >>> 0;
      localPwrCache[idx] = pwrView[idx];
    }
    skyStrike.usePowerup(idx);
    notifyServerPowerupUsed(idx & 3);
    persistWasmSave();
    syncHudAndKeys();
    return;
  }
  W.bcw_use_powerup(idx);
  syncHudAndKeys();
}

function selectGameMode(mode) {
  if (!W) return;
  currentUiMode = Math.max(0, Math.min(7, mode | 0));
  if (currentUiMode === MODE_SKY_STRIKE || currentUiMode === MODE_ECHO) {
    W.bcw_set_game_mode(MODE_MORSE);
    if (skyStrike.state.phase === PHASE_PLAYING) skyStrike.setPaused(true);
    if (echoCw.state.phase === PHASE_PLAYING) echoCw.setPaused(true);
  } else if (currentUiMode === MODE_BIT_FACTORY) {
    if (skyStrike.state.phase === PHASE_PLAYING) skyStrike.setPaused(true);
    if (echoCw.state.phase === PHASE_PLAYING) echoCw.setPaused(true);
  } else {
    W.bcw_set_game_mode(currentUiMode);
    if (skyStrike.state.phase === PHASE_PLAYING) skyStrike.setPaused(true);
    if (echoCw.state.phase === PHASE_PLAYING) echoCw.setPaused(true);
  }
  persistWasmSave();
  if (!$('bcx-overlay').hidden) {
    $('bcx-ov-desc').textContent = MODE_DESCS[currentUiMode] || MODE_DESCS[0];
    $('bcx-ov-title').textContent = currentUiMode === MODE_BIT_FACTORY ? '🏭 BIT FACTORY · CO-OP'
      : (currentUiMode === MODE_SKY_STRIKE ? '✈️ SKY STRIKE ⚡'
        : (currentUiMode === MODE_MORSE ? '📡 MORSE TX ⚡'
          : (currentUiMode === MODE_MORSE_RX ? '🎧 MORSE RX ⚡'
            : (currentUiMode === MODE_PANGRAM ? '🦊 QUICK FOX · 3 STAGES'
              : (currentUiMode === MODE_ECHO ? '🎵 ECHO CW' : (currentUiMode === MODE_SHIFT ? '⚙️ SHIFT CRUSH ASM' : '🍬 BITS CRUSH ⚡'))))));
    if ($('bcx-play-btn') && !onlineOverlayReturnToLobby) {
      $('bcx-play-btn').textContent = currentUiMode === MODE_BIT_FACTORY ? '🏭 LAUNCH BIT FACTORY' : '▶ START CRUSHING';
    }
    const qfBar = $('bcx-qfox-stages');
    if (qfBar) qfBar.hidden = currentUiMode !== MODE_PANGRAM;
  }
  syncBayesianToWasm();
  tickOnlineMatchSync();
  syncHudAndKeys();
}

function activeBayesGameId() {
  if (currentUiMode === MODE_PANGRAM) return 'quick_fox';
  if (currentUiMode === MODE_SKY_STRIKE) return 'sky_strike';
  if (currentUiMode === MODE_ECHO) return 'echo_cw';
  if (currentUiMode === MODE_MORSE_RX) return 'morse_rx';
  return 'bits_crush';
}

function syncBayesianToWasm() {
  if (!W) return;
  const gid = activeBayesGameId();
  const diff = getCrossGameDifficulty(gid);
  if (typeof W.bcw_set_difficulty_mult === 'function') {
    W.bcw_set_difficulty_mult(diff.speedMult);
  }
  if (typeof W.bcw_letter_mastery_ptr === 'function' && memU8) {
    const ptr = W.bcw_letter_mastery_ptr();
    const arr = getMorseWeightArray();
    for (let i = 0; i < 26; i++) {
      const pct = Math.max(0, Math.min(100, Math.round(arr[i] * 100)));
      if (pct > memU8[ptr + i]) memU8[ptr + i] = pct;
    }
    if (typeof W.bcw_hydrate_weights === 'function') W.bcw_hydrate_weights();
  }
}

function drainWasmBayesianEvents() {
  if (!W) return;
  const gid = activeBayesGameId();
  if (typeof W.bcw_pop_morse_obs === 'function') {
    while (W.bcw_obs_count && W.bcw_obs_count() > 0) {
      const packed = W.bcw_pop_morse_obs();
      if (!packed) break;
      const ch = String.fromCharCode(packed & 0xff);
      const isHit = ((packed >>> 8) & 1) === 1;
      const formGrade = typeof W.bcw_last_form_grade === 'function' ? (W.bcw_last_form_grade() || 1) : 1;
      recordMorseObservation(ch, isHit, { gameId: gid, formGrade });
    }
  }
  const curLv = W.bcw_level ? (W.bcw_level() | 0) : 1;
  if (curLv < prevBayesLevel) {
    prevBayesLevel = curLv;
    runCompletionFired = false;
  } else if (curLv > prevBayesLevel) {
    for (let lv = prevBayesLevel; lv < curLv; lv++) {
      if (currentUiMode === MODE_PANGRAM) {
        const stg = Math.min(3, Math.floor((lv - 1) / 16) + 1);
        const inStg = ((lv - 1) % 16) + 1;
        recordLevelUnlock('quick_fox', lv, `Quick Fox S${stg}·L${inStg} (${PANGRAM_DRILL_TITLES[(lv - 1) % PANGRAM_DRILL_TITLES.length]})`);
      } else {
        recordLevelUnlock(gid, lv);
      }
    }
    prevBayesLevel = curLv;
    recordGameObservation(gid, true, {
      level: curLv,
      stage: (currentUiMode === MODE_PANGRAM && W.bcw_pangram_stage) ? W.bcw_pangram_stage() : 1,
      score: W.bcw_score ? W.bcw_score() : 0,
    });
    syncBayesianToWasm();
  }

  const phase = W.bcw_phase ? W.bcw_phase() : 0;
  const completedFlag = typeof W.bcw_run_completed === 'function' ? W.bcw_run_completed() : 0;
  if (!runCompletionFired && (phase === PHASE_COMPLETED || completedFlag === 1)) {
    runCompletionFired = true;
    const score = W.bcw_score ? W.bcw_score() : 0;
    if (currentUiMode === MODE_PANGRAM) {
      markGameCompleted('quick_fox', {
        score,
        level: 48,
        stage: 3,
        meta: { exam: 'Entry-Level Amateur Radio CW License Test', stages: 3, drills: 48 },
      });
    } else {
      markGameCompleted('bits_crush', {
        score,
        level: Math.max(8, curLv),
        stage: 1,
        meta: { mode: MODE_LABELS[currentUiMode] || 'BINARY' },
      });
    }
  }
}


/* ---------- Piano Keys & Passives UI ---------- */
const keyEls = [];

function buildPianoKeys() {
  const grid = $('bcx-keys-grid');
  grid.replaceChildren();
  keyEls.length = 0;

  for (let bit = 7; bit >= 0; bit--) {
    const val = 1 << bit;
    const btn = h('button', `bcx-key bcx-key-b${bit}`);
    btn.type = 'button';
    btn.dataset.bit = String(bit);
    btn.setAttribute('aria-label', `Toggle bit ${bit} (value ${val})`);
    btn.append(h('span', 'bcx-key-led'), h('span', 'bcx-key-wt', String(val)));

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!W || W.bcw_phase() !== PHASE_PLAYING) return;
      ensureAudio();
      triggerKeyBloom(btn, (7 - bit + 0.5) / 8, (0.64 - bit * 0.09 + 1) % 1);
      W.bcw_flip_bit(bit);
      syncHudAndKeys();
    });
    grid.appendChild(btn);
    keyEls[bit] = btn;
  }
}

function syncPianoKeys() {
  if (!W) return;
  const reg = W.bcw_reg();
  const enabledBits = W.bcw_enabled_bits();
  const isByteMode = enabledBits > 4;
  const typedLen = W.bcw_typed_len();

  const grid = $('bcx-keys-grid');
  if (grid) grid.classList.toggle('is-byte-mode', isByteMode);

  const nextTypedBit = (typedLen > 0 && typedLen < enabledBits) ? (enabledBits - 1 - typedLen) : -1;

  for (let bit = 0; bit < 8; bit++) {
    const btn = keyEls[bit];
    if (!btn) continue;
    const isOn = ((reg >> bit) & 1) !== 0;
    const isLocked = bit >= enabledBits;
    btn.classList.toggle('is-on', isOn);
    btn.classList.toggle('is-locked', isLocked);
    btn.classList.toggle('is-cursor', bit === nextTypedBit);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
  }
}

function renderPassivesUI() {
  if (!saveView) return;
  const mask = saveView[5] >>> 0;
  const strip = $('bcx-passives-strip');
  const grid = $('bcx-unlocks-grid');

  if (strip) {
    strip.replaceChildren();
    let any = false;
    PASSIVE_DEFS.forEach((p, idx) => {
      if ((mask >> idx) & 1) {
        any = true;
        strip.appendChild(h('span', 'bcx-passive-chip', `${p.icon} ${p.name}`));
      }
    });
    if (!any) strip.appendChild(h('span', 'bcx-passive-empty', 'Crack Loot Crates (🎁) to unlock permanent passives!'));
  }

  if (grid) {
    grid.replaceChildren();
    PASSIVE_DEFS.forEach((p, idx) => {
      const unlocked = ((mask >> idx) & 1) !== 0;
      const card = h('div', `bcx-unlock-card${unlocked ? ' is-owned' : ''}`);
      card.append(
        h('span', 'bcx-unlock-ico', unlocked ? p.icon : '🔒'),
        h('div', 'bcx-unlock-body', ''),
      );
      card.lastChild.append(
        h('strong', 'bcx-unlock-name', p.name),
        h('span', 'bcx-unlock-desc', p.desc),
      );
      grid.appendChild(card);
    });
  }
}

/* ---------- HUD Sync ---------- */
function syncHudAndKeys() {
  if (!W || !saveView) return;
  const skyMode = isSkyStrikeMode();
  const skySnap = skyMode ? skyStrike.getSnapshot() : null;
  const phase = skyMode ? skySnap.phase : W.bcw_phase();
  const score = skyMode ? skySnap.score : W.bcw_score();
  const level = skyMode ? skySnap.level : W.bcw_level();
  const lvClears = skyMode ? skySnap.levelClears : W.bcw_level_clears();
  const lvTarget = skyMode ? skySnap.levelTarget : W.bcw_level_target();
  const shields = skyMode ? skySnap.shields : W.bcw_shields();
  const maxShields = skyMode ? skySnap.maxShields : W.bcw_max_shields();
  const combo = skyMode ? skySnap.combo : W.bcw_combo();
  const comboRatio = skyMode ? skySnap.comboRatio : W.bcw_combo_ratio();
  const fever = skyMode ? skySnap.fever : W.bcw_fever();
  const feverMs = skyMode ? skySnap.feverMs : W.bcw_fever_ms();
  const boss = skyMode ? skySnap.bossActive : (W.bcw_gatekeeper_active() !== 0);
  const reg = W.bcw_reg();
  const typedLen = W.bcw_typed_len();

  $('bcx-coins-pill').textContent = `🪙 ${saveView[2].toLocaleString()}`;
  $('bcx-best-pill').textContent = `🏆 ${saveView[0].toLocaleString()}`;
  $('bcx-spins-cnt').textContent = String(saveView[3]);
  $('bcx-crates-cnt').textContent = String(saveView[4]);

  $('bcx-life-val').textContent = '🛡️'.repeat(shields) + '💔'.repeat(Math.max(0, maxShields - shields));
  const mult = Math.min(8, 1 + Math.floor(combo / 3)) * (feverMs > 0 ? 2 : 1);
  $('bcx-combo-val').textContent = `${mult}×`;
  $('bcx-streak-txt').textContent = combo > 0 ? `${combo}🔥` : '0';
  $('bcx-combo-fill').style.transform = `scaleX(${Math.max(0, Math.min(1, comboRatio)).toFixed(3)})`;

  const modeHud = skyMode ? MODE_SKY_STRIKE : W.bcw_game_mode();
  const lvName = level <= LEVEL_NAMES.length ? LEVEL_NAMES[level - 1] : `8-BIT+${level - LEVEL_NAMES.length}`;
  $('bcx-lv-lbl').textContent = skyMode
    ? `WAVE ${level} · GUN LV${skySnap.weaponTier}`
    : (modeHud === MODE_PANGRAM
      ? `DRILL ${(W.bcw_pangram_idx() % PANGRAM_DRILL_TITLES.length) + 1}/${PANGRAM_DRILL_TITLES.length} ⏭ · ${STRICT_LABELS[W.bcw_form_strictness() & 3] || 'RELAXED'}`
      : `LV ${level} · ${lvName}`);
  $('bcx-lv-prog-txt').textContent = boss ? (skyMode ? '🛸 DREADNOUGHT!' : '👑 BOSS!') : `${lvClears}/${lvTarget}`;
  $('bcx-lv-fill').style.transform = `scaleX(${Math.min(1, lvClears / Math.max(1, lvTarget)).toFixed(3)})`;
  $('bcx-score-val').textContent = score.toLocaleString();

  const feverWrap = $('bcx-fever-wrap');
  const feverFill = $('bcx-fever-fill');
  const feverLbl = $('bcx-fever-lbl');
  if (feverMs > 0) {
    feverWrap.classList.add('is-active');
    feverFill.style.transform = `scaleX(${Math.min(1, feverMs / 9500).toFixed(3)})`;
    feverLbl.textContent = `🔥 SUGAR FEVER ACTIVE · 2× SCORE! (${(feverMs / 1000).toFixed(1)}s)`;
  } else {
    feverWrap.classList.remove('is-active');
    feverFill.style.transform = `scaleX(${Math.min(1, fever / 100).toFixed(3)})`;
    feverLbl.textContent = `🔥 FEVER ${Math.round(fever)}%`;
  }

  // Gatekeeper translucent banner
  const bossAlert = $('bcx-boss-alert');
  bossAlert.hidden = !boss || phase !== PHASE_PLAYING;
  if (boss) {
    if (skyMode) {
      $('bcx-boss-title').textContent = `🛸 WAVE ${level} DREADNOUGHT!`;
      $('bcx-boss-sub').textContent = 'Destroy wing turrets with single letters, then bomb the CORE callsign!';
    } else {
      const bossBits = Math.min(8, W.bcw_level_bits() + 2);
      $('bcx-boss-title').textContent = `👑 LV ${level + 1} GATEKEEPER (${bossBits}-BIT)!`;
      $('bcx-boss-sub').textContent = `Higher-tier challenge before Level ${level + 1} — crush it for a Loot Crate + Free Spin!`;
    }
  }

  // Active Mode deck visibility & tab highlight
  const echoMode = isEchoMode();
  if ($('bcx-gl')) $('bcx-gl').hidden = echoMode;
  const mode = currentUiMode === MODE_BIT_FACTORY ? MODE_BIT_FACTORY : (echoMode ? MODE_ECHO : (skyMode ? MODE_SKY_STRIKE : W.bcw_game_mode()));
  const isTxMode = mode === MODE_MORSE || mode === MODE_PANGRAM || mode === MODE_SKY_STRIKE || mode === MODE_ECHO;
  const spamLocked = W.bcw_spam_lock_ms() > 0;
  const deckEl = document.querySelector('.bcx-deck');
  if (deckEl) deckEl.classList.toggle('is-spam-locked', spamLocked);
  const keyModeVal = W.bcw_morse_key_mode ? W.bcw_morse_key_mode() : 0;
  const isCardMode = isTxMode && keyModeVal === 3;
  const isStraightKey = isTxMode && !isCardMode && W.bcw_morse_is_straight_key() !== 0;
  const appEl = $('bcx-app');
  if (appEl) {
    const wasCompact = appEl.classList.contains('is-card-compact');
    appEl.classList.toggle('is-card-compact', isCardMode);
    if (wasCompact !== isCardMode) requestAnimationFrame(resizeStage);
  }
  if ($('bcx-card-bar')) $('bcx-card-bar').hidden = !isCardMode;
  $('bcx-keys-grid').hidden = mode !== MODE_BINARY;
  const isDesktopNoTouch = typeof window.matchMedia === 'function'
    && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const micActive = !!(cwMic && cwMic.isActive());
  const hideTouchPaddles = isDesktopNoTouch && !isCardMode;
  $('bcx-morse-deck').hidden = !isTxMode;
  $('bcx-morse-paddles').hidden = micActive || isStraightKey || isCardMode || hideTouchPaddles;
  $('bcx-morse-straight-key').hidden = micActive || !isStraightKey || hideTouchPaddles;
  if ($('bcx-morse-card')) $('bcx-morse-card').hidden = micActive || !isCardMode;
  const kbBar = $('bcx-morse-kb-bar');
  if (kbBar) {
    const showKbBar = isTxMode && hideTouchPaddles && !micActive;
    const wasHidden = kbBar.hidden;
    kbBar.hidden = !showKbBar;
    if (showKbBar) {
      const b = keybinds?.p1?.bindings || {};
      const fk = (id) => formatKeyCode(b[id]?.key);
      const kbTxt = $('bcx-morse-kb-txt');
      if (kbTxt) {
        if (skyMode) {
          const sf = (id) => formatKeyCode(skyKeys[id]);
          kbTxt.textContent = isStraightKey
            ? `FLY: ${sf('up')} ${sf('left')} ${sf('down')} ${sf('right')} · 🔑 KEY: ${sf('submit')} · CLR: ${sf('clear')}`
            : `FLY: ${sf('up')} ${sf('left')} ${sf('down')} ${sf('right')} · ● DIT: ${sf('dit')} · ▬ DAH: ${sf('dah')} · FIRE: ${sf('submit')} · CLR: ${sf('clear')}`;
        } else {
          kbTxt.textContent = isStraightKey
            ? `🔑 STRAIGHT KEY: Hold ${fk('submit')} / SPACE · CLR: ${fk('clear')} · Mouse L/R = DIT/DAH`
            : `● DIT: ${fk('dit')} (or Left-Click) · ▬ DAH: ${fk('dah')} (or Right-Click) · SEND: ${fk('submit')} · CLR: ${fk('clear')}`;
        }
      }
    }
    if (wasHidden !== kbBar.hidden) requestAnimationFrame(resizeStage);
  }
  $('bcx-shift-deck').hidden = mode !== MODE_SHIFT;
  const showIcr = mode === MODE_MORSE_RX && icrModeActive;
  $('bcx-rx-deck').hidden = mode !== MODE_MORSE_RX || showIcr;
  if ($('bcx-icr-panel')) $('bcx-icr-panel').hidden = !showIcr;
  if ($('bcx-echo-tick-pill')) {
    const tp = $('bcx-echo-tick-pill');
    tp.hidden = !echoMode;
    tp.classList.toggle('is-active', echoCw.state.metronomeOn);
    const wantTxt = echoCw.state.metronomeOn ? '⏱ TICK ✓' : '⏱ TICK';
    if (tp.textContent !== wantTxt) tp.textContent = wantTxt;
  }
  if ($('bcx-echo-replay-pill')) {
    $('bcx-echo-replay-pill').hidden = !echoMode;
  }
  if ($('bcx-icr-pill')) {
    $('bcx-icr-pill').hidden = mode !== MODE_MORSE_RX;
    $('bcx-icr-pill').classList.toggle('is-active', showIcr);
    $('bcx-icr-pill').textContent = showIcr ? '⚡ ICR ON' : '⚡ ICR 30';
  }
  if (mode !== MODE_MORSE_RX && icrTrainer && icrTrainer.isRunning()) {
    icrTrainer.stop();
  }
  if (musicGain) {
    musicGain.gain.value = (mode === MODE_MORSE_RX) ? 0.07 : (isTxMode ? 0.14 : 0.38);
  }
  const mSpeed = W.bcw_morse_speed() % 3;
  const isMorse = isTxMode || mode === MODE_MORSE_RX;
  $('bcx-cw-led').hidden = !isMorse;
  $('bcx-morse-speed-pill').hidden = !isMorse;
  if ($('bcx-morse-speed-pill').textContent !== MORSE_SPEED_SHORT[mSpeed]) {
    $('bcx-morse-speed-pill').textContent = MORSE_SPEED_SHORT[mSpeed];
  }
  if ($('bcx-morse-speed-btn').textContent !== MORSE_SPEED_LONG[mSpeed]) {
    $('bcx-morse-speed-btn').textContent = MORSE_SPEED_LONG[mSpeed];
  }
  if ($('bcx-itu-btn')) $('bcx-itu-btn').textContent = saveView[14] ? '📡 ITU-R M.1677' : '🎮 ARCADE';
  if ($('bcx-pacer-btn')) $('bcx-pacer-btn').textContent = W.bcw_pangram_pacer() ? '🏃 ITU PACER ON' : '⏸ FREE PACE';
  const isQuickFox = mode === MODE_PANGRAM || mode === MODE_ECHO;
  const lBarMode = isQuickFox ? 0 : W.bcw_laser_bar_mode();
  const lChg = Math.round(W.bcw_laser_charge());
  const lOvMs = W.bcw_laser_overdrive_ms();
  if ($('bcx-laser-bar-btn')) {
    const lb = $('bcx-laser-bar-btn');
    lb.disabled = isQuickFox;
    lb.textContent = isQuickFox ? '⚡ LASER OFF (QUICK FOX)' : (lBarMode ? '⚡ LASER BURST' : '📡 RF ENCODER');
  }
  if ($('bcx-laser-bar-pill')) {
    const lp = $('bcx-laser-bar-pill');
    lp.hidden = isQuickFox;
    lp.textContent = lOvMs > 0 ? '⚡ 2× OVERDRIVE' : (lBarMode ? `⚡ ${lChg}%` : `📡 RF · ⚡${lChg}%`);
    lp.classList.toggle('is-laser', lBarMode !== 0);
    lp.classList.toggle('is-overdrive', lOvMs > 0);
  }
  $('bcx-morse-key-pill').hidden = !isTxMode;
  const keyPillTxt = isCardMode ? '🃏 CARD' : (isStraightKey ? '🔑 KEY' : '🎛️ PAD');
  $('bcx-morse-key-pill').textContent = keyPillTxt;
  if ($('bcx-mic-pill')) {
    $('bcx-mic-pill').hidden = !isTxMode;
  }
  const canMobileGyro = !isDesktopNoTouch && ('DeviceOrientationEvent' in window);
  if ($('bcx-tilt-pill')) {
    $('bcx-tilt-pill').hidden = !(skyMode && canMobileGyro);
    if (!skyMode && skyGyroEnabled) stopSkyGyro();
  }
  if ($('bcx-set-tilt-row')) {
    $('bcx-set-tilt-row').hidden = !canMobileGyro;
  }
  if (isCardMode) {
    $('bcx-cb-life').textContent = '🛡️'.repeat(shields) + '💔'.repeat(Math.max(0, maxShields - shields));
    $('bcx-cb-lv').textContent = mode === MODE_PANGRAM
      ? `DRILL ${(W.bcw_pangram_idx() % PANGRAM_DRILL_TITLES.length) + 1}/${PANGRAM_DRILL_TITLES.length} ⏭`
      : `LV ${level}`;
    $('bcx-cb-score').textContent = score.toLocaleString();
    $('bcx-cb-speed').textContent = MORSE_SPEED_SHORT[mSpeed];
    $('bcx-cb-key').textContent = keyPillTxt;
  }
  $('bcx-gamemode-btn').textContent = MODE_LABELS[mode] || MODE_LABELS[0];
  document.querySelectorAll('.bcx-mode-tab').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.mode) === mode);
  });

  // Mode-aware register bar readout
  if (skyMode) {
    const mRaw = skySnap.morseBuf || '';
    const mParts = [];
    for (let i = 0; i < mRaw.length; i++) mParts.push(mRaw[i] === '-' ? '▬' : '●');
    if (isCardMode) syncMorseCardLEDs(mRaw, 0);
    $('bcx-reg-val').textContent = mParts.length ? mParts.join(' ') : '✈️ LOCK ON';
    $('bcx-reg-hex').textContent = `GUN LV${skySnap.weaponTier}`;
    $('bcx-reg-caret').hidden = true;
    $('bcx-reg-enter').hidden = true;
    const tFill = $('bcx-morse-timer-fill');
    if (tFill) tFill.style.transform = `scaleX(${Math.max(0, Math.min(1, skySnap.morseTimeoutRatio)).toFixed(3)})`;
    const hFill = $('bcx-key-hold-fill');
    if (hFill) {
      const holdRatio = skySkDownAt > 0 ? Math.min(1, (performance.now() - skySkDownAt) / 400) : 0;
      hFill.style.transform = `scaleX(${holdRatio.toFixed(3)})`;
    }
  } else if (isTxMode) {
    const mLen = W.bcw_morse_len();
    const mParts = [];
    let mRaw = '';
    for (let i = 0; i < mLen; i++) {
      const c = memU8[morsePtrU8 + i];
      mParts.push(c === 45 ? '▬' : '●');
      mRaw += c === 45 ? '-' : '.';
    }
    if (isCardMode) {
      let tgtCode = 0;
      if (mode === MODE_PANGRAM && pangramPtrU8) {
        const pPos = W.bcw_pangram_pos();
        if (pPos < W.bcw_pangram_len()) tgtCode = memU8[pangramPtrU8 + pPos];
      } else {
        const sid = W.bcw_active_target_id();
        for (let i = 0; i < MAX_PACKETS; i++) {
          const b = packetsPtrU32 + i * PKT_STRIDE_U32;
          if ((memU32[b + 1] & PKT_ACTIVE) && (sid === 0 || memU32[b] === sid)) {
            tgtCode = memU32[b + 3];
            break;
          }
        }
      }
      syncMorseCardLEDs(mRaw, tgtCode);
    }
    $('bcx-reg-val').textContent = mParts.length ? mParts.join(' ') : '· · ·';
    $('bcx-reg-hex').textContent = STRICT_LABELS[W.bcw_form_strictness() & 3] || 'RELAXED';
    $('bcx-reg-caret').hidden = true;
    $('bcx-reg-enter').hidden = true;
    const tFill = $('bcx-morse-timer-fill');
    if (tFill) tFill.style.transform = `scaleX(${Math.max(0, Math.min(1, W.bcw_morse_timeout_ratio())).toFixed(3)})`;
    const hFill = $('bcx-key-hold-fill');
    if (hFill) {
      const holdRatio = Math.min(1, W.bcw_straight_key_hold_ms() / 400);
      hFill.style.transform = `scaleX(${holdRatio.toFixed(3)})`;
    }
  } else if (mode === MODE_MORSE_RX) {
    $('bcx-reg-val').textContent = '🎧 LISTEN';
    $('bcx-reg-hex').textContent = '600Hz';
    $('bcx-reg-caret').hidden = true;
    $('bcx-reg-enter').hidden = true;
    syncRxButtons();
  } else if (mode === MODE_SHIFT) {
    const target = W.bcw_shift_target();
    const sel = W.bcw_shift_sel();
    $('bcx-reg-val').textContent = `OR 0x${reg.toString(16).toUpperCase().padStart(2, '0')}`;
    $('bcx-reg-hex').textContent = `TGT 0x${target.toString(16).toUpperCase().padStart(2, '0')}`;
    $('bcx-reg-caret').hidden = false;
    $('bcx-reg-caret').textContent = `x${sel + 1}`;
    $('bcx-reg-enter').hidden = true;
    syncShiftRowButtons();
  } else {
    $('bcx-reg-val').textContent = String(reg);
    $('bcx-reg-hex').textContent = `0x${reg.toString(16).toUpperCase().padStart(2, '0')}`;
    $('bcx-reg-caret').hidden = typedLen === 0;
    $('bcx-reg-enter').hidden = typedLen === 0;
    if (typedLen > 0) {
      let bitsStr = '';
      for (let i = 0; i < typedLen; i++) bitsStr += String.fromCharCode(memU8[typedPtrU8 + i]);
      $('bcx-reg-caret').textContent = bitsStr;
    }
  }

  // Power-up counts
  const pwrIds = ['bcx-cnt-emp', 'bcx-cnt-freeze', 'bcx-cnt-zap', 'bcx-cnt-fever'];
  const btnIds = ['bcx-pwr-emp', 'bcx-pwr-freeze', 'bcx-pwr-zap', 'bcx-pwr-fever'];
  for (let i = 0; i < 4; i++) {
    const cnt = W.bcw_pwr(i);
    $(pwrIds[i]).textContent = String(cnt);
    $(btnIds[i]).disabled = cnt === 0 || phase !== PHASE_PLAYING;
  }

  // Options modal button labels
  $('bcx-fmt-btn').textContent = saveView[7] ? 'HEX (0x)' : 'DEC (0–9)';
  $('bcx-mode-btn').textContent = saveView[8] ? 'SEQUENTIAL' : 'RANDOM';
  $('bcx-music-btn').textContent = saveView[10] ? '🎵 ON' : '🎵 OFF';
  $('bcx-music-btn').setAttribute('aria-pressed', saveView[10] ? 'true' : 'false');
  $('bcx-sound-btn').textContent = saveView[9] ? '🔊 ON' : '🔇 OFF';
  $('bcx-sound-btn').setAttribute('aria-pressed', saveView[9] ? 'true' : 'false');
  $('bcx-pause-btn').textContent = phase === PHASE_PAUSED ? '▶ RESUME' : '⏸ PAUSE';

  syncPianoKeys();

  // Mirror authoritative server coin balance on dingbat.app so local Classic/SHIFT coins never inflate HUD
  if (isDingbatServerRoot() && serverEconomyState && saveView) {
    saveView[2] = Math.max(0, (serverEconomyState.coins | 0)) >>> 0;
  }

  // Handle transition into Game Over (update prevPhase FIRST to prevent recursive re-entry)
  const enteredGameOver = phase === PHASE_OVER && prevPhase !== PHASE_OVER;
  prevPhase = phase;
  if (enteredGameOver) {
    showGameOverModal();
  }
}

let onlineOverlayReturnToLobby = false;
let localMpMatchEnded = false;

function clearOverlayOutcomeClasses() {
  const ov = $('bcx-overlay');
  if (ov) ov.classList.remove('is-win', 'is-loss');
}

function showGameOverModal(mpOutcome) {
  stopMusicLoop();
  const skyMode = isSkyStrikeMode();
  const skySnap = skyMode ? skyStrike.getSnapshot() : null;
  const score = skyMode ? skySnap.score : W.bcw_score();
  const lv = skyMode ? skySnap.level : W.bcw_level();
  const runCoins = skyMode ? skySnap.runCoins : W.bcw_run_coins();
  const maxCombo = skyMode ? skySnap.maxCombo : W.bcw_max_combo();
  const fast = skyMode ? skySnap.fastestMs : W.bcw_fastest_ms();
  const bosses = skyMode ? skySnap.bossesBeaten : W.bcw_gatekeepers_beaten();
  if (skyMode && saveView) {
    if (score > saveView[0]) saveView[0] = score >>> 0;
    if (lv > saveView[1]) saveView[1] = lv >>> 0;
  }
  persistWasmSave();
  if ((!mpOutcome || !mpOutcome.skipRecord) && !gameOverRecordedForRun) {
    gameOverRecordedForRun = true;
    const modeNames = ['classic', 'morse_tx', 'shift', 'morse_rx', 'pangram', 'sky_strike', 'echo_cw'];
    const wasmMode = W ? (W.bcw_game_mode() | 0) : currentUiMode;
    const effectiveMode = skyMode ? MODE_SKY_STRIKE : (isEchoMode() ? MODE_ECHO : wasmMode);
    const bKey = skyMode ? 'sky_strike' : (modeNames[effectiveMode] || `mode_${effectiveMode}`);
    if (!skyMode && score > 0) {
      reportBitsCrushRun(bKey, score, lv, maxCombo, !!(mpOutcome && mpOutcome.outcome === 'win'), {
        bosses: bosses | 0,
        fastest_ms: fast | 0,
      });
    }
    if (!lastVerifiedRunSubmitted) {
      const unbankedCoins = bKey === 'pangram' ? Math.max(0, runCoins - pangramBankedCoins) : runCoins;
      if (bKey === 'pangram') {
        pangramBankedCoins = Math.max(pangramBankedCoins, runCoins);
        pangramBankedScore = Math.max(pangramBankedScore, score);
      }
      if (unbankedCoins > 0 || bKey !== 'pangram') {
        claimServerRunReward(score, lv, bosses, unbankedCoins, bKey);
      }
    } else if (!COIN_EARNING_MODES.has(bKey) && serverEconomyState) {
      applyServerEconomy(serverEconomyState, true);
    }
    lastVerifiedRunSubmitted = false;
  }

  const ov = $('bcx-overlay');
  clearOverlayOutcomeClasses();
  onlineOverlayReturnToLobby = false;

  if (mpOutcome && (mpOutcome.outcome === 'win' || mpOutcome.outcome === 'loss')) {
    const isWin = mpOutcome.outcome === 'win';
    ov.classList.add(isWin ? 'is-win' : 'is-loss');
    $('bcx-ov-badge').textContent = isWin ? '🏆 2P VICTORY' : '💀 2P DEFEAT';
    $('bcx-ov-title').textContent = isWin ? '🏆 YOU WIN!' : '💀 YOU LOST';
    if (isWin) {
      $('bcx-ov-desc').textContent = mpOutcome.reason === 'disconnect'
        ? `${mpOutcome.opponentName || 'Your opponent'} left the match — victory is yours!${mpOutcome.standingsText ? ' · ' + mpOutcome.standingsText : ''}`
        : `You outlasted ${mpOutcome.opponentName || 'your rival'}!${mpOutcome.standingsText ? ' · ' + mpOutcome.standingsText : ''}`;
    } else {
      $('bcx-ov-desc').textContent = `${mpOutcome.opponentName ? mpOutcome.opponentName + ' won the match!' : 'Your shields went down first!'}${mpOutcome.standingsText ? ' · ' + mpOutcome.standingsText : ''}`;
    }
    if (mpOutcome.isOnline) {
      onlineOverlayReturnToLobby = true;
      $('bcx-play-btn').textContent = '🌐 BACK TO LOBBY';
    } else {
      $('bcx-play-btn').textContent = '▶ PLAY AGAIN';
    }
  } else if (onlineMatchActive) {
    ov.classList.add('is-loss');
    onlineOverlayReturnToLobby = true;
    $('bcx-ov-badge').textContent = '💀 2P DEFEAT';
    $('bcx-ov-title').textContent = '💀 YOU LOST';
    $('bcx-ov-desc').textContent = 'Your shields went down! Finalising match results...';
    $('bcx-play-btn').textContent = '🌐 BACK TO LOBBY';
  } else if (IS_MP_CHILD) {
    ov.classList.add('is-loss');
    $('bcx-ov-badge').textContent = '💀 2P DEFEAT';
    $('bcx-ov-title').textContent = '💀 YOU LOST';
    $('bcx-ov-desc').textContent = 'Your shields went down first! Click Start Both above for a rematch.';
    $('bcx-play-btn').textContent = '▶ PLAY AGAIN';
    window.parent.postMessage({ type: 'bcx-child-ko', slot: MP_SLOT, name: activePlayerName || `P${MP_SLOT}`, score }, mpTargetOrigin());
  } else {
    $('bcx-ov-badge').textContent = 'RUN COMPLETE';
    $('bcx-ov-title').textContent = score >= saveView[0] && score > 0 ? '🏆 NEW HIGH SCORE!' : '💥 SHIELDS DOWN!';
    $('bcx-ov-desc').textContent = 'Spin the Jackpot Slots or crack your Loot Crates for permanent upgrades, then dive back in!';
    $('bcx-play-btn').textContent = '▶ PLAY AGAIN';
  }

  $('bcx-ov-stats').hidden = false;
  $('bcx-ov-secondary').hidden = false;
  $('bcx-st-score').textContent = score.toLocaleString();
  $('bcx-st-lv').textContent = String(lv);
  $('bcx-st-combo').textContent = `${maxCombo}×`;
  $('bcx-st-fast').textContent = fast < 90000 ? `${(fast / 1000).toFixed(2)}s` : '—';
  $('bcx-st-boss').textContent = String(bosses);
  $('bcx-st-coins').textContent = `+${runCoins}`;
  ov.hidden = false;
}

/* ---------- 2D Transparent Text Overlay (Crisp Typography Over WebGL2) ---------- */
const canvas2d = $('bcx-canvas');
const ctx = canvas2d.getContext('2d');

function formatFloaterText(code, arg0, arg1) {
  switch (code) {
    case 0: return `+${arg0}${arg1 > 0 ? ` · +${arg1}🪙` : ''}`;
    case 1: return 'SWEET!';
    case 2: return 'TASTY!';
    case 3: return 'DELICIOUS!';
    case 4: return 'DIVINE!';
    case 5: return 'SUGAR CRUSH!';
    case 6: return 'UNSTOPPABLE!';
    case 7: return 'GODLIKE!';
    case 8: return `💥 ${arg0}× MULTI-CRUSH!`;
    case 9: return `👑 GATEKEEPER CRUSHED!`;
    case 10: return '💔 SHIELD HIT!';
    case 11: return '👑 BOSS ESCAPED!';
    case 12: return `NO MATCH (${arg0})`;
    case 13: return '🔥 SUGAR FEVER 2×!';
    case 14: return '❄️ TIME FREEZE!';
    case 15: return '⚡ EMP PUSHBACK!';
    case 16: return '🎰 +1 FREE SPIN!';
    case 17: return `⬆️ LEVEL ${arg0}!`;
    case 18: return '🚫 NO SPAMMING!';
    case 19: return arg0 > 0 ? `💔 ${arg0} ${arg0 === 1 ? 'LIFE' : 'LIVES'} LEFT!` : '↺ 0 LIVES · RESTART!';
    case 20: return '⏱️ WINDOW MISSED!';
    case 21: return arg0 >= 5 ? '⚡⚡ HYPER ZAP!' : '⚡ MEGA ZAP!';
    case 22: return `⚡ LASER BURST! +${arg1 || 4}× COMBO`;
    default: return '';
  }
}

function rgbaToCss(rgba, alphaMul = 1) {
  const r = (rgba >>> 24) & 0xFF;
  const g = (rgba >>> 16) & 0xFF;
  const b = (rgba >>> 8) & 0xFF;
  const a = ((rgba & 0xFF) / 255) * alphaMul;
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

function renderTextOverlay(dpr) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cssW = canvas2d.width / dpr;
  const cssH = canvas2d.height / dpr;
  ctx.clearRect(0, 0, cssW, cssH);

  const sx = cssW / FIELD_W;
  const sy = cssH / fieldH;
  const shakeX = postfxView[4] * sx;
  const shakeY = postfxView[5] * sy;

  // Graceful Canvas2D background fallback if WebGL2 is unavailable
  if (!glRenderer) {
    ctx.fillStyle = '#120624';
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.strokeStyle = 'rgba(255, 61, 180, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, postfxView[3] * sy);
    ctx.lineTo(cssW, postfxView[3] * sy);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  // 1. Packet labels (decimal / hex numbers, boss crown, sequential target caret)
  const seqTargetId = (saveView[8] || W.bcw_game_mode() === MODE_MORSE_RX) ? W.bcw_active_target_id() : 0;
  const laneW = FIELD_W / LANES;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < MAX_PACKETS; i++) {
    const base = packetsPtrU32 + i * PKT_STRIDE_U32;
    const id = memU32[base];
    const flags = memU32[base + 1];
    if ((flags & PKT_ACTIVE) === 0) continue;
    const lane = memU32[base + 2];
    const val = memU32[base + 3];
    const py = memF32[base + 5] * sy;
    const px = (laneW * lane + laneW * 0.5) * sx;
    const isBoss = (flags & PKT_BOSS) !== 0;
    const isHex = (flags & PKT_HEX) !== 0;
    const isGold = (flags & PKT_GOLDEN) !== 0;
    const isSeqActive = seqTargetId !== 0 && id === seqTargetId;
    const isSeqWait = seqTargetId !== 0 && id !== seqTargetId;

    // Online Jammer Card crimson aura + attacker callsign badge
    const jammer = onlineMatchActive ? jammerTags.get(id) : null;
    if (jammer) {
      const rw = (isBoss ? 128 : 84) * sx;
      const rh = (isBoss ? 54 : 42) * sy;
      ctx.save();
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.95)';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 14;
      ctx.strokeRect(px - rw * 0.5, py - rh * 0.5, rw, rh);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(136, 19, 55, 0.92)';
      const tag = `⚔️ ${jammer.fromName}`;
      ctx.font = `800 ${Math.max(9, Math.round(10 * sx))}px var(--font-mono, monospace)`;
      const tw = ctx.measureText(tag).width + 10;
      ctx.fillRect(px - tw * 0.5, py - rh * 0.5 - 15, tw, 14);
      ctx.fillStyle = '#fecdd3';
      ctx.fillText(tag, px, py - rh * 0.5 - 8);
      ctx.restore();
    }

    // Fallback capsule fill if WebGL2 wasn't available
    if (!glRenderer) {
      const rw = (isBoss ? 124 : 78) * sx;
      const rh = (isBoss ? 50 : 38) * sy;
      ctx.fillStyle = isBoss ? '#592800' : (isGold ? '#4d3b00' : '#241046');
      ctx.strokeStyle = isSeqActive ? '#00FFE6' : (isBoss ? '#FFD43B' : '#FF3DB4');
      ctx.lineWidth = isSeqActive ? 3 : 2;
      ctx.fillRect(px - rw * 0.5, py - rh * 0.5, rw, rh);
      ctx.strokeRect(px - rw * 0.5, py - rh * 0.5, rw, rh);
    }

    ctx.globalAlpha = isSeqWait ? 0.58 : 1.0;
    const curMode = W.bcw_game_mode();
    const isMorseMode = curMode === MODE_MORSE;
    const isMorseRx = curMode === MODE_MORSE_RX;
    const label = isMorseRx
      ? (isSeqActive ? '🔊' : '📡')
      : (isMorseMode ? String.fromCharCode(val) : (isHex ? `0x${val.toString(16).toUpperCase().padStart(2, '0')}` : String(val)));

    const fontPx = Math.round((isBoss ? 22 : (isMorseMode ? 22 : 19)) * Math.min(sx, 1.15));
    ctx.font = `900 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10, 4, 24, 0.92)';
    const showMorseLegend = isMorseMode;
    const yOff = showMorseLegend ? -5 * sy : (isBoss ? 4 : 1);
    ctx.strokeText(label, px, py + yOff);
    ctx.fillStyle = isBoss ? '#FFF3B0' : (isGold ? '#FFE97D' : '#FFFFFF');
    ctx.fillText(label, px, py + yOff);

    if (showMorseLegend) {
      drawMorseGlyphs(ctx, W.bcw_morse_code_for_char(val), px, py + 13 * sy, Math.min(sx, 1.15));
    }

    if (isBoss) {
      ctx.font = `800 ${Math.round(13 * Math.min(sx, 1.1))}px system-ui, sans-serif`;
      ctx.fillText('👑', px, py - 18 * sy);
    } else if (isGold) {
      ctx.font = `800 ${Math.round(11 * Math.min(sx, 1.1))}px system-ui, sans-serif`;
      ctx.fillText('🪙', px + 26 * sx, py - 12 * sy);
    }

    if (isSeqActive) {
      ctx.font = `900 ${Math.round(14 * Math.min(sx, 1.1))}px system-ui, sans-serif`;
      ctx.fillStyle = '#00FFE6';
      ctx.fillText('▼', px, py - (isBoss ? 34 : 28) * sy);
    }
  }
  ctx.globalAlpha = 1.0;

  // 1b. Shift Crush (Assembler) Target Mask + Register x1..x4 Bit Labels + Countdown Bar
  if (W.bcw_game_mode() === MODE_SHIFT && W.bcw_shift_row_count() > 0) {
    const rows = W.bcw_shift_row_count();
    const sel = W.bcw_shift_sel();
    const startX = 104, gapX = 58;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(11 * Math.min(sx, 1.15))}px ui-monospace, monospace`;
    ctx.fillStyle = '#FFE27A';
    ctx.fillText('TARGET', 38 * sx, 48 * sy);

    for (let b = 0; b < 8; b++) {
      const bit = 7 - b;
      const cx = (startX + b * gapX) * sx;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(`b${bit}`, cx, 48 * sy);
    }

    for (let r = 0; r < rows; r++) {
      const base = shiftRowsPtrU32 + r * 4;
      const val = memU32[base];
      const tgt = memU32[base + 1];
      const locked = val === tgt;
      const ry = (108 + r * 58) * sy;

      ctx.font = `900 ${Math.round(13 * Math.min(sx, 1.15))}px ui-monospace, monospace`;
      ctx.fillStyle = locked ? '#00FF59' : (r === sel ? '#00FFE6' : '#D2BFFF');
      ctx.fillText(locked ? `✓x${r + 1}` : `x${r + 1}`, 38 * sx, ry);

      ctx.font = `900 ${Math.round(17 * Math.min(sx, 1.15))}px ui-monospace, monospace`;
      for (let b = 0; b < 8; b++) {
        const bit = 7 - b;
        const cx = (startX + b * gapX) * sx;
        const isOn = ((val >> bit) & 1) !== 0;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(10,4,24,0.9)';
        ctx.strokeText(isOn ? '1' : '0', cx, ry);
        ctx.fillStyle = isOn ? '#FFFFFF' : 'rgba(200,180,240,0.45)';
        ctx.fillText(isOn ? '1' : '0', cx, ry);
      }
    }

    // Glowing countdown timer bar above danger_y
    const ratio = Math.max(0, Math.min(1, W.bcw_shift_ratio()));
    const barW = (FIELD_W - 80) * sx;
    const barX = 40 * sx;
    const barY = (postfxView[3] - 18) * sy;
    ctx.fillStyle = 'rgba(20, 8, 42, 0.72)';
    ctx.fillRect(barX, barY, barW, 8 * sy);
    ctx.fillStyle = ratio < 0.25 ? '#FF2929' : (ratio < 0.5 ? '#FFD43B' : '#00FFE6');
    ctx.fillRect(barX, barY, barW * ratio, 8 * sy);
  }

  // 2. Floating candy callouts & score pops
  for (let i = 0; i < MAX_FLOATERS; i++) {
    const base = floatersPtrU32 + i * FLT_STRIDE_U32;
    if (memU32[base] === 0) continue;
    const code = memU32[base + 1];
    const arg0 = memU32[base + 2];
    const arg1 = memU32[base + 3];
    const rgba = memU32[base + 4];
    const x = memF32[base + 5] * sx;
    const life = memF32[base + 7];
    const maxMs = memF32[base + 8];
    const t = Math.min(1, life / Math.max(1, maxMs));
    const y = (memF32[base + 6] - t * 42) * sy;
    const alpha = t < 0.7 ? 1 : (1 - (t - 0.7) / 0.3);
    const txt = formatFloaterText(code, arg0, arg1);
    if (!txt) continue;

    const isBig = code >= 1 && code !== 12;
    const sz = Math.round((isBig ? 18 : 14) * Math.min(sx, 1.15) * (1 + (1 - t) * 0.12));
    ctx.font = `900 ${sz}px system-ui, -apple-system, sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = `rgba(12, 4, 28, ${(alpha * 0.92).toFixed(3)})`;
    ctx.strokeText(txt, x, y);
    ctx.fillStyle = rgbaToCss(rgba, alpha);
    ctx.fillText(txt, x, y);
  }

  /* Pangram Progression Stage: Horizontal Scrolling Ticker Tape with Morse Code Below Every Letter */
  const gMode = W.bcw_game_mode();
  if (gMode === MODE_PANGRAM && W.bcw_phase() === PHASE_PLAYING && pangramPtrU8) {
    const pLen = W.bcw_pangram_len();
    const pPos = W.bcw_pangram_pos();
    const pIdx = W.bcw_pangram_idx();
    const mLen = W.bcw_morse_len();

    if (pLen > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Top status pill + sentence progress bar
      const pillW = Math.min(cssW - 24, 340);
      const pillH = 30;
      const pillX = (cssW - pillW) * 0.5;
      const pillY = 12;
      ctx.fillStyle = 'rgba(10, 4, 24, 0.86)';
      ctx.strokeStyle = 'rgba(0, 255, 230, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#FFE27A';
      const dIdx = pIdx % PANGRAM_DRILL_TITLES.length;
      const stgNum = Math.floor(dIdx / 16) + 1;
      const lvInStg = (dIdx % 16) + 1;
      const dTitle = PANGRAM_DRILL_TITLES[dIdx] || 'QUICK FOX';
      ctx.fillText(`🦊 S${stgNum}/3 · ${lvInStg}/16 · ${dTitle} · ${W.bcw_shields()}♥`, cssW * 0.5, pillY + 11);

      const progPad = 10;
      const progW = pillW - progPad * 2;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(pillX + progPad, pillY + pillH - 7, progW, 3);
      ctx.fillStyle = '#00FF59';
      ctx.fillRect(pillX + progPad, pillY + pillH - 7, progW * Math.min(1, pPos / Math.max(1, pLen)), 3);

      // Compute cumulative X positions along the scrolling ribbon
      const cellW = Math.max(58, Math.min(76, cssW * 0.175));
      const spaceW = cellW * 0.46;
      const charX = new Float32Array(pLen);
      let cursor = 0;
      for (let i = 0; i < pLen; i++) {
        const isSp = memU8[pangramPtrU8 + i] === 32;
        const wStep = isSp ? spaceW : cellW;
        charX[i] = cursor + wStep * 0.5;
        cursor += wStep;
      }

      const pacerOn = W.bcw_pangram_pacer() !== 0;
      const pacerPos = W.bcw_pangram_pacer_pos();
      const pacerIdx = Math.min(Math.floor(pacerPos), pLen - 1);
      const pacerNext = Math.min(pacerIdx + 1, pLen - 1);
      const pacerFrac = Math.max(0, Math.min(1, pacerPos - pacerIdx));
      const pacerCharX = charX[pacerIdx] + (charX[pacerNext] - charX[pacerIdx]) * pacerFrac;
      const targetScroll = (pacerOn && pacerPos > 0.01)
        ? Math.max(charX[Math.min(pPos, pLen - 1)], pacerCharX)
        : charX[Math.min(pPos, pLen - 1)];
      if (!pangramScrollInit) {
        pangramScrollX = targetScroll;
        pangramScrollInit = true;
      } else {
        const diff = targetScroll - pangramScrollX;
        if (Math.abs(diff) < 0.5) pangramScrollX = targetScroll;
        else pangramScrollX += diff * (diff < -cellW * 1.5 ? 0.24 : 0.20);
      }

      // Scrolling ticker track band
      const tapeH = Math.min(136, Math.max(106, cssH * 0.30));
      const tapeY = Math.max(pillY + pillH + tapeH * 0.5 + 16, cssH * 0.45);
      ctx.fillStyle = 'rgba(8, 3, 20, 0.84)';
      ctx.fillRect(0, tapeY - tapeH * 0.5, cssW, tapeH);
      ctx.strokeStyle = 'rgba(0, 255, 230, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, tapeY - tapeH * 0.5);
      ctx.lineTo(cssW, tapeY - tapeH * 0.5);
      ctx.moveTo(0, tapeY + tapeH * 0.5);
      ctx.lineTo(cssW, tapeY + tapeH * 0.5);
      ctx.stroke();

      // Active target focus reticle (slightly left of center so upcoming letters scroll in from right)
      const focusX = cssW * 0.32;
      const focusW = cellW + 10;
      const focusH = tapeH - 12;
      ctx.fillStyle = 'rgba(0, 255, 230, 0.12)';
      ctx.strokeStyle = '#00FFE6';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(focusX - focusW * 0.5, tapeY - focusH * 0.5, focusW, focusH, 14);
      ctx.fill();
      ctx.stroke();

      // Top pointer caret above active slot
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.fillStyle = '#FFD43B';
      ctx.fillText('▼', focusX, tapeY - tapeH * 0.5 - 10);

      // Draw every letter + its Morse code directly below it
      const letterY = tapeY - tapeH * 0.16;
      const morseY  = tapeY + tapeH * 0.22;
      const glyphScale = Math.max(0.68, Math.min(0.92, cellW / 72));
      const activeLetterSz = Math.round(Math.max(28, Math.min(40, tapeH * 0.31)));
      const sideLetterSz   = Math.round(Math.max(22, Math.min(31, tapeH * 0.24)));

      for (let i = 0; i < pLen; i++) {
        const x = focusX + (charX[i] - pangramScrollX);
        if (x < -cellW || x > cssW + cellW) continue;

        const edgeDist = Math.min(x, cssW - x);
        const edgeAlpha = Math.max(0.15, Math.min(1, edgeDist / (cellW * 0.85)));
        const ch = memU8[pangramPtrU8 + i];

        ctx.save();
        ctx.globalAlpha = edgeAlpha;

        if (ch === 32) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x, tapeY - tapeH * 0.24);
          ctx.lineTo(x, tapeY + tapeH * 0.24);
          ctx.stroke();
        } else {
          const isDone   = i < pPos;
          const isActive = i === pPos;

          ctx.font = `900 ${isActive ? activeLetterSz : sideLetterSz}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = 'rgba(8, 3, 20, 0.92)';
          const chStr = String.fromCharCode(ch);
          ctx.strokeText(chStr, x, letterY);
          ctx.fillStyle = isDone ? '#00FF59' : (isActive ? '#FFFFFF' : 'rgba(232, 224, 255, 0.88)');
          ctx.fillText(chStr, x, letterY);

          const mCode = W.bcw_morse_code_for_char(ch);
          if (isDone) {
            ctx.globalAlpha = edgeAlpha * 0.65;
            drawMorseGlyphs(ctx, mCode, x, morseY, glyphScale, '#00FF59', 0);
          } else if (isActive) {
            drawMorseGlyphs(ctx, mCode, x, morseY, glyphScale * 1.08, '#00FFE6', mLen);
          } else {
            drawMorseGlyphs(ctx, mCode, x, morseY, glyphScale, 'rgba(0, 255, 230, 0.82)', 0);
          }
        }
        ctx.restore();
      }

      if (pacerOn) {
        const pacerX = focusX + (pacerCharX - pangramScrollX);
        const behind = pacerPos - pPos;
        const barCol = behind > 1.4 ? '#FF295C' : '#FFD43B';
        ctx.save();
        ctx.strokeStyle = barCol;
        ctx.lineWidth = 3;
        ctx.shadowColor = barCol;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(pacerX, tapeY - tapeH * 0.5 - 4);
        ctx.lineTo(pacerX, tapeY + tapeH * 0.5 + 4);
        ctx.stroke();
        ctx.shadowBlur = 0;
        const wpmVal = Math.round(1.2 / MORSE_UNIT_SEC[W.bcw_morse_speed() % 3]);
        const tagTxt = pacerPos > 0.01 ? `ITU PACER · ${wpmVal} WPM` : `ITU PACER READY · ${wpmVal} WPM`;
        ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = ctx.measureText(tagTxt).width + 14;
        const tx = Math.max(tw * 0.5 + 8, Math.min(cssW - tw * 0.5 - 8, pacerX));
        const ty = tapeY + tapeH * 0.5 + 18;
        ctx.fillStyle = 'rgba(8, 3, 20, 0.90)';
        ctx.strokeStyle = barCol;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(tx - tw * 0.5, ty - 10, tw, 20, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = barCol;
        ctx.fillText(tagTxt, tx, ty + 1);
        ctx.restore();
      }

      ctx.restore();
    }
  } else {
    pangramScrollInit = false;
  }

  /* Toggleable Bottom Frame Encoder (0) <-> Laser Burst Reactor (1); disabled in Quick Fox */
  const isQuickFoxMode = gMode === MODE_PANGRAM;
  const laserBarOn = !isQuickFoxMode && W.bcw_laser_bar_mode() !== 0;
  const showBottomBar = laserBarOn || ((gMode === MODE_MORSE || gMode === MODE_MORSE_RX || gMode === MODE_PANGRAM) && scopeEnvPtrU8);
  bottomBarRect = null;
  if (showBottomBar && W.bcw_phase() === PHASE_PLAYING) {
    const scopeH = Math.max(50, Math.min(64, 54 * sy));
    const scopeY = cssH - scopeH - 8;
    const scopeX = 10;
    const scopeW = cssW - 20;
    bottomBarRect = { x: scopeX, y: scopeY, w: scopeW, h: scopeH };

    if (laserBarOn) {
      const chg = Math.max(0, Math.min(100, W.bcw_laser_charge()));
      const ovMs = W.bcw_laser_overdrive_ms();
      const tPct = W.bcw_laser_timing_pct();
      const sPct = W.bcw_laser_speed_pct();
      const aPct = W.bcw_laser_acc_pct();
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.012);
      ctx.save();
      ctx.fillStyle = ovMs > 0 ? 'rgba(26, 8, 44, 0.88)' : 'rgba(6, 3, 20, 0.84)';
      ctx.strokeStyle = ovMs > 0 ? '#FFD43B' : (chg >= 80 ? '#FF3DB4' : 'rgba(0, 255, 230, 0.45)');
      ctx.lineWidth = ovMs > 0 ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(scopeX, scopeY, scopeW, scopeH, 10);
      ctx.fill();
      ctx.stroke();

      // Header + 3 live power-up drivers (Timing, Speed, Accuracy)
      ctx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = ovMs > 0 ? '#FFD43B' : '#00FFE6';
      const headTxt = ovMs > 0
        ? `⚡ LASER OVERDRIVE 2× · ${(ovMs / 1000).toFixed(1)}s`
        : `⚡ LASER BURST ${Math.round(chg)}% · TIMING ${tPct}% · SPD ${sPct}% · ACC ${aPct}%`;
      ctx.fillText(headTxt, scopeX + 10, scopeY + 6);

      // Right-corner toggle badge
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255, 226, 122, 0.85)';
      ctx.fillText('📡 RF [TAP]', scopeX + scopeW - 10, scopeY + 6);

      // Plasma Charge Bar
      const barX = scopeX + 10;
      const barY = scopeY + 24;
      const barW = scopeW - 20;
      const barH = Math.max(16, scopeH - 32);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 8);
      ctx.fill();

      const fillFrac = ovMs > 0 ? Math.min(1, ovMs / 6500) : (chg / 100);
      if (fillFrac > 0.005) {
        const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
        if (ovMs > 0) {
          grad.addColorStop(0, '#FFD43B');
          grad.addColorStop(0.5, '#FF3DB4');
          grad.addColorStop(1, '#00FFE6');
        } else {
          grad.addColorStop(0, '#00FFE6');
          grad.addColorStop(0.65, '#9B5CFF');
          grad.addColorStop(1, '#FF3DB4');
        }
        ctx.save();
        ctx.shadowColor = ovMs > 0 ? '#FFD43B' : '#00FFE6';
        ctx.shadowBlur = 10 + pulse * 8;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(barX, barY, Math.max(10, barW * fillFrac), barH, 8);
        ctx.fill();
        ctx.restore();
      }

      // Centered charge status text
      ctx.font = '900 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(
        ovMs > 0 ? '⚡ SCREEN CLEARED · 2× COMBO OVERDRIVE ⚡' : `CHARGE ${Math.round(chg)}% — AUTO-BURST AT 100%`,
        barX + barW * 0.5,
        barY + barH * 0.5 + 0.5
      );
      ctx.restore();
    } else if ((gMode === MODE_MORSE || gMode === MODE_MORSE_RX || gMode === MODE_PANGRAM) && scopeEnvPtrU8) {
    const innerL = scopeX + 6;
    const innerW = scopeW - 12;
    const midY = scopeY + scopeH * 0.58;
    const ampMax = scopeH * 0.30;
    const SPAN_MS = 2400;
    const isTxScope = (gMode === MODE_MORSE || gMode === MODE_PANGRAM);

    ctx.save();
    // Subtle dark strip backing (no permanent capture box!)
    ctx.fillStyle = 'rgba(4, 2, 14, 0.72)';
    ctx.fillRect(scopeX, scopeY, scopeW, scopeH);

    // Faint center baseline
    ctx.strokeStyle = 'rgba(0, 255, 230, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerL, midY);
    ctx.lineTo(innerL + innerW, midY);
    ctx.stroke();

    // Clip to scope strip so rolling frames glide cleanly off the right edge
    ctx.save();
    ctx.beginPath();
    ctx.rect(innerL, scopeY + 14, innerW, scopeH - 16);
    ctx.clip();

    // 1. Draw dynamic rolling capture frames ONLY when opened by a press (rolls left -> right with waveform!)
    let openFrameDur = 0;
    let openFrameRem = 0;
    let hasOpenFrame = false;
    if (isTxScope && scopeFramesPtrU32) {
      const boxTop = scopeY + 16;
      const boxH = scopeH - 20;
      for (let fi = 0; fi < 6; fi++) {
        const base = scopeFramesPtrU32 + fi * 4;
        const st = memU32[base]; // 0=IDLE, 1=OPEN, 2=PASS, 3=FAIL
        if (st === 0) continue;
        const startAge = memF32[base + 1];
        const endAge   = memF32[base + 2];
        const durMs    = memF32[base + 3];
        const xLead    = innerL + (startAge / SPAN_MS) * innerW; // opening edge rolling right
        const xTrail   = innerL + (Math.max(0, endAge) / SPAN_MS) * innerW;   // closing edge (pinned at innerL until pulse finishes)
        const bx = Math.min(xTrail, xLead);
        const bw = Math.max(4, xLead - xTrail);

        if (st === 1) {
          hasOpenFrame = true;
          openFrameDur = durMs;
          openFrameRem = Math.max(0, durMs - startAge);
          const warn = startAge > durMs * 0.76;
          // Open frame rolling with the waveform + dashed closing-limit gate
          ctx.fillStyle = warn ? 'rgba(255, 212, 59, 0.14)' : 'rgba(0, 255, 230, 0.12)';
          ctx.fillRect(bx, boxTop, bw, boxH);
          ctx.strokeStyle = warn ? '#FFD43B' : '#00FFE6';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(bx, boxTop);
          ctx.lineTo(bx + bw, boxTop);
          ctx.lineTo(bx + bw, boxTop + boxH);
          ctx.lineTo(bx, boxTop + boxH);
          ctx.stroke();

          // Spec closing limit gate (exact letter + spec duration)
          const xLimit = innerL + (durMs / SPAN_MS) * innerW;
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = warn ? '#FF2958' : 'rgba(255, 61, 180, 0.72)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(xLimit, boxTop - 1);
          ctx.lineTo(xLimit, boxTop + boxH + 1);
          ctx.stroke();
          ctx.restore();
        } else if (st === 2) {
          ctx.fillStyle = 'rgba(0, 255, 89, 0.15)';
          ctx.strokeStyle = '#00FF59';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(bx, boxTop, bw, boxH, 5);
          ctx.fill();
          ctx.stroke();
        } else if (st === 3) {
          ctx.fillStyle = 'rgba(255, 41, 88, 0.24)';
          ctx.strokeStyle = '#FF2958';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.roundRect(bx, boxTop, bw, boxH, 5);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // 2. Continuous rolling RF waveform (newest at left edge -> rolls left to right with realistic RF noise floor)
    const N = 256;
    const head = W.bcw_scope_head();
    const dx = innerW / (N - 1);
    const nowMs = performance.now();
    const tPhase = nowMs * 0.095;
    const tNoise = nowMs * 0.032;
    let prevX = innerL;
    let prevY = midY;

    for (let i = 0; i < N; i++) {
      const idx = (head - i) & 255;
      const env = memU8[scopeEnvPtrU8 + idx] / 255;
      const grd = memU8[scopeGradePtrU8 + idx];
      const x = innerL + i * dx;
      const rfNoise = (Math.sin(i * 3.1 + tNoise) * 1.35 + Math.sin(i * 8.7 - tNoise * 2.1) * 0.95 + Math.sin(i * 17.3 + tNoise * 3.7) * 0.55);
      const sig = env > 0.02
        ? (Math.sin(i * 1.55 - tPhase) * env * ampMax + rfNoise * 0.35)
        : rfNoise;
      const y = midY - sig;

      if (i > 0) {
        ctx.strokeStyle = grd === 3
          ? '#FF2958'
          : (grd === 2 ? '#FFD43B' : (env > 0.02 ? '#00FFE6' : 'rgba(0, 255, 230, 0.42)'));
        ctx.lineWidth = env > 0.02 ? 2.1 : 1.05;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      prevX = x;
      prevY = y;
    }
    ctx.restore();

    const strict = STRICT_LABELS[W.bcw_form_strictness() & 3] || 'RELAXED';
    const specTag = saveView[14] ? 'ITU-R M.1677' : 'ARCADE';
    ctx.font = '800 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    if (isTxScope) {
      if (hasOpenFrame) {
        ctx.fillStyle = openFrameRem < openFrameDur * 0.24 ? '#FFD43B' : '#00FFE6';
        ctx.fillText(`RF LIVE · FRAME OPEN ${Math.round(openFrameRem)}ms · ${specTag} · ${strict}`, scopeX + 6, scopeY + 2);
      } else {
        ctx.fillStyle = 'rgba(0, 255, 230, 0.72)';
        ctx.fillText(`RF LIVE · ${specTag} · ${strict}`, scopeX + 6, scopeY + 2);
      }
    } else {
      ctx.fillStyle = '#00FFE6';
      ctx.fillText(`RF LIVE · RX 600Hz · ${specTag}`, scopeX + 6, scopeY + 2);
    }
    if (!isQuickFoxMode) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FF85D0';
      ctx.fillText(`⚡ LASER ${Math.round(W.bcw_laser_charge())}% [TAP]`, scopeX + scopeW - 6, scopeY + 2);
    }
    ctx.restore();
    }
  }

  if (onlineMatchActive) {
    renderCombatOverlay(cssW, cssH);
  }
  ctx.restore();
}

/* ---------- Canvas & Stage Dynamic Portrait Sizing ---------- */
const stageEl = $('bcx-stage');
const glCanvas = $('bcx-gl');

function resizeStage() {
  if (!stageEl || !W) return;
  const rect = stageEl.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxW = Math.round(rect.width * dpr);
  const pxH = Math.round(rect.height * dpr);
  if (canvas2d.width !== pxW || canvas2d.height !== pxH) {
    canvas2d.width = pxW;
    canvas2d.height = pxH;
  }
  if (glRenderer) glRenderer.resize(pxW, pxH);
  fieldH = Math.max(260, Math.min(920, Math.round(FIELD_W * (rect.height / rect.width))));
  W.bcw_set_field_height(fieldH);
  skyStrike.resize(rect.width, rect.height);
}

/* ---------- Main 60-120 FPS Loop ---------- */
function tick(now) {
  requestAnimationFrame(tick);
  if (!IS_MP_CHILD) pollGamepads();
  if (mpHostOpen) return;
  if (!W) return;
  const dt = lastFrameMs ? Math.min(50, Math.max(1, now - lastFrameMs)) : 16.666;
  lastFrameMs = now;

  if (isEchoMode()) {
    echoCw.step(dt);
    tickEchoCwLiveBank();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    echoCw.render(ctx, dpr);
    syncHudAndKeys();
    return;
  }
  if (isSkyStrikeMode()) {
    skyStrike.step(dt);
    tickOnlineCombat(dt);
    tickOnlineMatchSync();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas2d.width / dpr;
    const cssH = canvas2d.height / dpr;
    skyStrike.render(ctx, dpr);
    if (onlineMatchActive) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderCombatOverlay(cssW, cssH);
    }
    syncHudAndKeys();
    return;
  }

  stepSimulationFixed(dt);
  drainSfxQueue();
  drainWasmBayesianEvents();
  tickQuickFoxLiveBank();

  // Sync shared BURNOUT hub economy when clears happen
  const clears = W.bcw_level_clears();
  if (clears !== prevTotalClears) {
    if (clears > prevTotalClears) {
      onOnlinePacketCleared();
    }
    prevTotalClears = clears;
    persistWasmSave();
  }
  tickOnlineCombat(dt);

  if (keyPulse[1] > 0.001) {
    keyPulse[1] = Math.max(0, keyPulse[1] - dt * 0.0028);
  }
  if (glRenderer) {
    glRenderer.render(quadsView, W.bcw_quad_count(), W.bcw_opaque_quad_count(), postfxView, keyPulse);
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderTextOverlay(dpr);
  syncHudAndKeys();
}

/* ---------- Modals: Settings, Slots, Loot Crates ---------- */
function openSettings() {
  if (isSkyStrikeMode()) {
    if (skyStrike.state.phase === PHASE_PLAYING) { skyStrike.setPaused(true); persistWasmSave(); }
  } else if (W && W.bcw_phase() === PHASE_PLAYING) { W.bcw_set_paused(1); persistWasmSave(); }
  renderPassivesUI();
  syncHudAndKeys();
  $('bcx-settings-modal').hidden = false;
}
function closeSettings() {
  $('bcx-settings-modal').hidden = true;
  if (isSkyStrikeMode()) {
    if (skyStrike.state.phase === PHASE_PAUSED) { skyStrike.setPaused(false); startMusicLoop(); }
  } else if (W && W.bcw_phase() === PHASE_PAUSED) {
    W.bcw_set_paused(0);
    startMusicLoop();
  }
  syncHudAndKeys();
}

function syncSlotsModal() {
  if (!saveView) return;
  $('bcx-slot-spins-lbl').textContent = `🎟 ${saveView[3]} Free Spin${saveView[3] === 1 ? '' : 's'}`;
  $('bcx-slot-coins-lbl').textContent = `🪙 ${saveView[2].toLocaleString()} Coins`;
  $('bcx-spin-free-btn').disabled = slotSpinning || saveView[3] === 0;
  $('bcx-spin-coin-btn').disabled = slotSpinning || saveView[2] < 60;
}

function openSlots() {
  if (isSkyStrikeMode()) { if (skyStrike.state.phase === PHASE_PLAYING) skyStrike.setPaused(true); }
  else if (W && W.bcw_phase() === PHASE_PLAYING) W.bcw_set_paused(1);
  syncSlotsModal();
  $('bcx-slot-modal').hidden = false;
  fetchServerEconomy();
}
function closeSlots() {
  $('bcx-slot-modal').hidden = true;
  if (isSkyStrikeMode()) { if (skyStrike.state.phase === PHASE_PAUSED) skyStrike.setPaused(false); }
  else if (W && W.bcw_phase() === PHASE_PAUSED) W.bcw_set_paused(0);
  syncHudAndKeys();
}

async function runSlotSpin(useCoins) {
  if (slotSpinning || !W) return;
  ensureAudio();
  slotSpinning = true;
  syncSlotsModal();

  let finalSyms = null;
  let tier = 0;
  let serverEconAfter = null;
  let usedServer = false;

  const apiBase = !IS_MP_CHILD ? getServerBaseUrl() : '';
  if (apiBase) {
    try {
      const resp = await fetch(`${apiBase}/api/economy/slot/spin`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ use_coins: !!useCoins }),
      });
      if (resp.status === 401) {
        serverEconomyAuthed = false;
        serverEconomyState = null;
      } else {
        usedServer = true;
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data || !data.result) {
          if (data && data.economy) applyServerEconomy(data.economy, true);
          $('bcx-slot-result').textContent = (data && data.error) ? `⚠️ ${data.error}` : '⚠️ Spin unavailable right now.';
          slotSpinning = false;
          syncSlotsModal();
          return;
        }
        finalSyms = data.result.syms;
        tier = data.result.tier | 0;
        serverEconAfter = data.economy || null;
      }
    } catch {
      if (serverEconomyAuthed) {
        $('bcx-slot-result').textContent = '⚠️ Server unreachable — try again.';
        slotSpinning = false;
        syncSlotsModal();
        return;
      }
    }
  }

  if (!usedServer) {
    if (!W.bcw_spin_slots(useCoins ? 1 : 0)) {
      slotSpinning = false;
      syncSlotsModal();
      return;
    }
    finalSyms = [W.bcw_last_slot_sym(0), W.bcw_last_slot_sym(1), W.bcw_last_slot_sym(2)];
    tier = W.bcw_last_slot_tier();
  }

  const reels = [$('bcx-reel-0'), $('bcx-reel-1'), $('bcx-reel-2')];
  let step = 0;
  const iv = setInterval(() => {
    step++;
    tone(740, 0.032, 'square', 0.12);
    for (let r = 0; r < 3; r++) {
      if (step < 8 + r * 5) {
        reels[r].textContent = SLOT_SYMS[(step + r * 2) % SLOT_SYMS.length];
      } else {
        reels[r].textContent = SLOT_SYMS[finalSyms[r] % SLOT_SYMS.length];
      }
    }
    if (step >= 20) {
      clearInterval(iv);
      slotSpinning = false;
      if (serverEconAfter) {
        applyServerEconomy(serverEconAfter, true);
        if (tier === 2) { tone(880, 0.12, 'triangle', 0.22); tone(1174, 0.22, 'triangle', 0.22); }
        else if (tier === 1) { tone(660, 0.12, 'triangle', 0.18); }
        else { tone(440, 0.08, 'sine', 0.14); }
      } else {
        drainSfxQueue();
        if (pwrView) localPwrCache = [pwrView[0], pwrView[1], pwrView[2], pwrView[3]];
        persistWasmSave();
      }
      const sTxt = finalSyms.map((i) => SLOT_SYMS[i % SLOT_SYMS.length]).join(' ');
      $('bcx-slot-result').textContent = tier === 2
        ? `🎉 JACKPOT ${sTxt}! Massive reward added to your stash!`
        : (tier === 1 ? `✨ PAIR ${sTxt}! Bonus coins & power-up won!` : `${sTxt} — Consolation +25 Coins!`);
      syncSlotsModal();
      syncHudAndKeys();
    }
  }, 65);
}

function syncLootModal() {
  if (!saveView || !W) return;
  const crates = saveView[4];
  $('bcx-crate-stock').textContent = `Crates: ${crates}`;
  $('bcx-crate-btn').disabled = crateInFlight || crates === 0;
  $('bcx-buy-crate-btn').disabled = crateBuyInFlight || crateInFlight || saveView[2] < 120;
  if (crateInFlight) {
    $('bcx-crate-tap').textContent = 'VERIFYING WITH SERVER...';
  } else {
    $('bcx-crate-tap').textContent = crates === 0
      ? 'NO CRATES — BEAT A GATEKEEPER OR BUY ONE!'
      : (crateLocalTaps === 0 ? 'TAP 3× TO CRACK OPEN!' : `CRACKING... (${crateLocalTaps}/3)`);
  }
  renderPassivesUI();
}

function openLoot() {
  if (isSkyStrikeMode()) { if (skyStrike.state.phase === PHASE_PLAYING) skyStrike.setPaused(true); }
  else if (W && W.bcw_phase() === PHASE_PLAYING) W.bcw_set_paused(1);
  crateLocalTaps = 0;
  $('bcx-loot-reveal').hidden = true;
  syncLootModal();
  $('bcx-loot-modal').hidden = false;
  fetchServerEconomy();
}
function closeLoot() {
  $('bcx-loot-modal').hidden = true;
  if (isSkyStrikeMode()) { if (skyStrike.state.phase === PHASE_PAUSED) skyStrike.setPaused(false); }
  else if (W && W.bcw_phase() === PHASE_PAUSED) W.bcw_set_paused(0);
  syncHudAndKeys();
}

/* ---------- Event Listeners ---------- */
function wireEvents() {
  $('bcx-play-btn').addEventListener('click', () => {
    if (!W) return;
    clearOverlayOutcomeClasses();
    if (onlineOverlayReturnToLobby) {
      onlineOverlayReturnToLobby = false;
      $('bcx-overlay').hidden = true;
      renderLobbyView();
      if (currentUiMode === MODE_BIT_FACTORY) {
    if ($('bcx-lobby-mode')) $('bcx-lobby-mode').value = String(MODE_BIT_FACTORY);
    if ($('bcx-lobby-rules')) $('bcx-lobby-rules').value = 'coop';
  }
  $('bcx-lobby-modal').hidden = false;
      return;
    }
    if (currentUiMode === MODE_BIT_FACTORY) {
      const nm = encodeURIComponent(normalizePlayerName($('bcx-player-name')?.value || activePlayerName || '') || 'Builder');
      window.location.href = `bit_factory.html?v=20261229.431&name=${nm}`;
      return;
    }
    if ($('bcx-player-name')) {
      const entered = normalizePlayerName($('bcx-player-name').value);
      if (entered !== activePlayerName) {
        activePlayerName = entered;
        hydrateSaveIntoWasm(activePlayerName);
      }
      persistWasmSave();
    }
    ensureAudio();
    $('bcx-overlay').hidden = true;
    startActiveModeRun();
    startMusicLoop();
    syncHudAndKeys();
  });

  $('bcx-settings-btn').addEventListener('click', openSettings);
  $('bcx-settings-close').addEventListener('click', closeSettings);
  $('bcx-pause-btn').addEventListener('click', () => {
    if (!W) return;
    const curPhase = isSkyStrikeMode() ? skyStrike.state.phase : W.bcw_phase();
    if (curPhase === PHASE_PAUSED) closeSettings();
    else {
      if (isSkyStrikeMode()) skyStrike.setPaused(true);
      else W.bcw_set_paused(1);
      syncHudAndKeys();
    }
  });
  $('bcx-restart-btn').addEventListener('click', () => {
    if (!W) return;
    $('bcx-settings-modal').hidden = true;
    startActiveModeRun();
    startMusicLoop();
    syncHudAndKeys();
  });

  $('bcx-fmt-btn').addEventListener('click', () => {
    if (!W) return;
    W.bcw_toggle_hex_mode();
    persistWasmSave();
    syncHudAndKeys();
  });
  $('bcx-mode-btn').addEventListener('click', () => {
    if (!W) return;
    W.bcw_toggle_target_mode();
    persistWasmSave();
    syncHudAndKeys();
  });
  $('bcx-music-btn').addEventListener('click', () => {
    if (!saveView) return;
    saveView[10] = saveView[10] ? 0 : 1;
    if (saveView[10]) startMusicLoop(); else stopMusicLoop();
    persistWasmSave();
    syncHudAndKeys();
  });
  $('bcx-sound-btn').addEventListener('click', () => {
    if (!saveView) return;
    saveView[9] = saveView[9] ? 0 : 1;
    if (!saveView[9]) stopMusicLoop(); else if (saveView[10]) startMusicLoop();
    persistWasmSave();
    syncHudAndKeys();
  });

  $('bcx-slot-btn').addEventListener('click', openSlots);
  $('bcx-ov-slot-btn').addEventListener('click', openSlots);
  $('bcx-slot-close').addEventListener('click', closeSlots);
  $('bcx-spin-free-btn').addEventListener('click', () => runSlotSpin(false));
  $('bcx-spin-coin-btn').addEventListener('click', () => runSlotSpin(true));

  $('bcx-loot-btn').addEventListener('click', openLoot);
  $('bcx-ov-loot-btn').addEventListener('click', openLoot);
  $('bcx-loot-close').addEventListener('click', closeLoot);
  const crateBtnEl = $('bcx-crate-btn');
  crateBtnEl.setAttribute('draggable', 'false');
  crateBtnEl.addEventListener('dragstart', (e) => e.preventDefault());
  crateBtnEl.addEventListener('click', async (e) => {
    if (!W || !saveView || crateInFlight || saveView[4] === 0) return;
    // Block drag-clicking / rapid butterfly spam (require >= 180ms between taps)
    const now = performance.now();
    if (now - crateLastTapMs < 180) {
      e.preventDefault();
      return;
    }
    crateLastTapMs = now;
    ensureAudio();

    if (crateLocalTaps < 2) {
      crateLocalTaps++;
      tone(340 + crateLocalTaps * 150, 0.065, 'triangle', 0.2);
      syncLootModal();
      return;
    }

    // 3rd tap: lock button immediately so no further clicks can fire while opening
    crateInFlight = true;
    crateLocalTaps = 0;
    syncLootModal();

    const rev = $('bcx-loot-reveal');
    try {
      const apiBase = !IS_MP_CHILD ? getServerBaseUrl() : '';
      let usedServer = false;
      if (apiBase) {
        try {
          const resp = await fetch(`${apiBase}/api/economy/crate/open`, {
            method: 'POST',
            credentials: 'include',
          });
          if (resp.status === 401) {
            serverEconomyAuthed = false;
            serverEconomyState = null;
          } else {
            usedServer = true;
            const data = await resp.json().catch(() => null);
            if (resp.ok && data && data.economy && data.reward) {
              applyServerEconomy(data.economy, true);
              tone(523, 0.08, 'triangle', 0.2);
              tone(784, 0.16, 'triangle', 0.22);
              rev.hidden = false;
              if (data.reward.kind === 'passive' && data.reward.passive_index < PASSIVE_DEFS.length) {
                const p = PASSIVE_DEFS[data.reward.passive_index];
                rev.textContent = `🎉 UNLOCKED PERMANENT PASSIVE: ${p.icon} ${p.name} — ${p.desc}`;
              } else {
                rev.textContent = '🎉 MEGA POWER PACK UNLOCKED! +1 EMP, +1 Freeze, +1 Zap, +1 Fever & +45 Coins!';
              }
            } else {
              if (data && data.economy) applyServerEconomy(data.economy, true);
              rev.hidden = false;
              rev.textContent = (data && data.error) ? `⚠️ ${data.error}` : '⚠️ Could not open crate.';
            }
          }
        } catch {
          if (serverEconomyAuthed) {
            rev.hidden = false;
            rev.textContent = '⚠️ Server unreachable — crate not opened.';
            usedServer = true;
          }
        }
      }

      // Guest / offline fallback (still protected by crateInFlight + 180ms anti-drag debounce)
      if (!usedServer) {
        let res = 0;
        for (let t = 0; t < 3 && res !== 3; t++) res = W.bcw_tap_crate();
        drainSfxQueue();
        if (res === 3) {
          if (pwrView) localPwrCache = [pwrView[0], pwrView[1], pwrView[2], pwrView[3]];
          persistWasmSave();
          const idx = W.bcw_last_crate_passive();
          rev.hidden = false;
          if (idx < PASSIVE_DEFS.length) {
            const p = PASSIVE_DEFS[idx];
            rev.textContent = `🎉 UNLOCKED PERMANENT PASSIVE: ${p.icon} ${p.name} — ${p.desc}`;
          } else {
            rev.textContent = '🎉 MEGA POWER PACK UNLOCKED! +1 EMP, +1 Freeze, +1 Zap, +1 Fever & +45 Coins!';
          }
        }
      }
    } finally {
      crateInFlight = false;
      crateLastTapMs = performance.now();
      syncLootModal();
      syncHudAndKeys();
    }
  });
  $('bcx-buy-crate-btn').addEventListener('click', async () => {
    if (!W || !saveView || crateBuyInFlight || crateInFlight || saveView[2] < 120) return;
    crateBuyInFlight = true;
    syncLootModal();
    try {
      const apiBase = !IS_MP_CHILD ? getServerBaseUrl() : '';
      let usedServer = false;
      if (apiBase) {
        try {
          const resp = await fetch(`${apiBase}/api/economy/crate/buy`, {
            method: 'POST',
            credentials: 'include',
          });
          if (resp.status === 401) {
            serverEconomyAuthed = false;
            serverEconomyState = null;
          } else {
            usedServer = true;
            const data = await resp.json().catch(() => null);
            if (data && data.economy) applyServerEconomy(data.economy, true);
          }
        } catch {
          if (serverEconomyAuthed) usedServer = true;
        }
      }
      if (!usedServer && W.bcw_buy_crate()) {
        persistWasmSave();
      }
    } finally {
      crateBuyInFlight = false;
      syncLootModal();
      syncHudAndKeys();
    }
  });

  // 3-Mode selector tabs & Options modal mode cycler
  document.querySelectorAll('.bcx-mode-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      ensureAudio();
      selectGameMode(Number(btn.dataset.mode) || 0);
    });
  });
  $('bcx-gamemode-btn').addEventListener('click', () => {
    if (!W) return;
    const nextMode = (currentUiMode + 1) % 7;
    const u = new URL(window.location.href);
    u.searchParams.set('mode', String(nextMode));
    window.location.href = u.toString();
  });
  const cycleMorseSpeed = () => {
    if (!W) return;
    ensureAudio();
    const nextSpd = (W.bcw_morse_speed() + 1) % 3;
    W.bcw_set_morse_speed(nextSpd);
    skyStrike.setSpeedIdx(nextSpd);
    echoCw.setSpeedIdx(nextSpd);
    persistWasmSave();
    syncHudAndKeys();
  };
  const cycleMorseKeyMode = () => {
    if (!W) return;
    ensureAudio();
    cwKeyUp();
    W.bcw_toggle_morse_key_mode();
    if (W.bcw_morse_key_mode && W.bcw_morse_key_mode() === 3 && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
    persistWasmSave();
    syncHudAndKeys();
  };
  $('bcx-morse-key-pill').addEventListener('click', cycleMorseKeyMode);

  // --- Live Audio CW Encoder (Bluetooth / Line-In / Onboard Mic) ---
  let micSkyDownAt = 0;
  let micKeyActiveInGame = false;
  const syncMicUi = () => {
    const active = !!(cwMic && cwMic.isActive());
    const cfg = cwMic ? cwMic.getConfig() : { mode: 'tone', threshold: 0.38, muteSidetone: true };
    const pill = $('bcx-mic-pill');
    const strip = $('bcx-mic-strip');
    const setBtn = $('bcx-mic-set-btn');
    const led = $('bcx-mic-led');
    const modeBtn = $('bcx-mic-mode-btn');
    const muteBtn = $('bcx-mic-mute-btn');
    const slider = $('bcx-mic-thresh');
    const mark = $('bcx-mic-thresh-mark');
    if (pill) {
      pill.classList.toggle('is-active', active);
      pill.textContent = active ? '🎤 LIVE' : '🎤 MIC';
      if (!active) pill.classList.remove('is-key-down');
    }
    if (setBtn) setBtn.textContent = active ? '🎤 ON (LIVE)' : '🎤 OFF';
    if (strip) {
      const wasHidden = strip.hidden;
      strip.hidden = !active;
      if (wasHidden !== strip.hidden) requestAnimationFrame(resizeStage);
    }
    if (led) {
      led.classList.toggle('is-live', active);
      if (!active) led.classList.remove('is-key-down');
    }
    const lockBtn = $('bcx-mic-lock-btn');
    if (lockBtn) {
      lockBtn.textContent = cfg.lockFreq ? `🔒 ${cfg.targetHz}Hz` : '🔓 AUTO';
      lockBtn.classList.toggle('is-on', !!cfg.lockFreq);
      lockBtn.hidden = cfg.mode === 'level';
    }
    if (modeBtn) {
      modeBtn.textContent = cfg.mode === 'level' ? '🔊 LEVEL' : '🎵 FFT';
      modeBtn.classList.toggle('is-on', true);
    }
    if (muteBtn) {
      muteBtn.textContent = cfg.muteSidetone ? '🔇 MUTE' : '🔊 TONE';
      muteBtn.classList.toggle('is-on', cfg.muteSidetone);
    }
    const pct = Math.round(cfg.threshold * 100);
    if (slider && Number(slider.value) !== pct) slider.value = String(pct);
    if (mark) mark.style.left = `${pct}%`;
  };

  cwMic = createCwMicEncoder({
    onKeyDown: () => {
      if ($('bcx-mic-led')) $('bcx-mic-led').classList.add('is-key-down');
      if ($('bcx-mic-pill')) $('bcx-mic-pill').classList.add('is-key-down');
      setCwLamp(true);
      if (!W) return;
      const mode = isEchoMode() ? MODE_ECHO : (isSkyStrikeMode() ? MODE_SKY_STRIKE : W.bcw_game_mode());
      const isTx = mode === MODE_MORSE || mode === MODE_PANGRAM || mode === MODE_SKY_STRIKE || mode === MODE_ECHO;
      const curPhase = isEchoMode() ? echoCw.state.phase : (isSkyStrikeMode() ? skyStrike.state.phase : W.bcw_phase());
      if (!isTx || curPhase !== PHASE_PLAYING) {
        micKeyActiveInGame = false;
        return;
      }
      micKeyActiveInGame = true;
      cwKeyDown();
      if (isEchoMode()) {
        echoCw.onKeyDown();
      } else if (isSkyStrikeMode()) {
        micSkyDownAt = performance.now();
      } else {
        W.bcw_morse_key_down();
      }
    },
    onKeyUp: (holdMs) => {
      if ($('bcx-mic-led')) $('bcx-mic-led').classList.remove('is-key-down');
      if ($('bcx-mic-pill')) $('bcx-mic-pill').classList.remove('is-key-down');
      cwKeyUp();
      if (!micKeyActiveInGame || !W) {
        micKeyActiveInGame = false;
        micSkyDownAt = 0;
        return;
      }
      micKeyActiveInGame = false;
      const curPhase = isEchoMode() ? echoCw.state.phase : (isSkyStrikeMode() ? skyStrike.state.phase : W.bcw_phase());
      if (curPhase !== PHASE_PLAYING) {
        micSkyDownAt = 0;
        return;
      }
      if (isEchoMode()) {
        echoCw.onKeyUp();
      } else if (isSkyStrikeMode()) {
        const dur = micSkyDownAt > 0 ? (performance.now() - micSkyDownAt) : holdMs;
        micSkyDownAt = 0;
        if (dur >= 16) {
          const unitMs = MORSE_UNIT_SEC[W.bcw_morse_speed() % 3] * 1000;
          skyStrike.tapMorse(dur >= unitMs * 2.0 ? 1 : 0);
          syncHudAndKeys();
        }
      } else {
        W.bcw_morse_key_up();
        drainSfxQueue();
        syncHudAndKeys();
      }
    },
    onMeter: (m) => {
      const { level, peakHz, purity, keyDown, active, sr, fftSize, freqBuf, timeBuf, bandMinHz, bandMaxHz, lockFreq, targetHz, lockHalfBwHz } = m;
      const vu = $('bcx-mic-vu-fill');
      if (vu) vu.style.transform = `scaleX(${Math.max(0, Math.min(1, level)).toFixed(3)})`;
      const hz = $('bcx-mic-hz');
      if (hz) {
        if (!active) hz.textContent = '--- Hz';
        else if (cwMic.getConfig().mode === 'level') hz.textContent = `${Math.round(level * 100)}%`;
        else hz.textContent = peakHz > 0 ? `${peakHz}Hz · ${Math.round((purity || 0) * 100)}%` : '--- Hz';
      }
      const sc = $('bcx-mic-scope');
      if (sc && active && freqBuf && timeBuf) {
        const sctx = sc.getContext('2d');
        if (sctx) {
          const w = sc.width;
          const h = sc.height;
          sctx.clearRect(0, 0, w, h);
          const bMin = bandMinHz || 300;
          const bMax = bandMaxHz || 1450;
          const binHz = (sr || 48000) / (fftSize || 2048);

          // Shaded locked passband
          if (lockFreq && cwMic.getConfig().mode !== 'level') {
            const x0 = Math.max(0, ((targetHz - lockHalfBwHz - bMin) / (bMax - bMin)) * w);
            const x1 = Math.min(w, ((targetHz + lockHalfBwHz - bMin) / (bMax - bMin)) * w);
            sctx.fillStyle = keyDown ? 'rgba(250, 204, 21, 0.22)' : 'rgba(52, 211, 153, 0.16)';
            sctx.fillRect(x0, 0, Math.max(2, x1 - x0), h);
            sctx.strokeStyle = 'rgba(52, 211, 153, 0.7)';
            sctx.lineWidth = 1;
            const xc = ((targetHz - bMin) / (bMax - bMin)) * w;
            sctx.beginPath();
            sctx.moveTo(xc, 0);
            sctx.lineTo(xc, h);
            sctx.stroke();
          }

          // FFT spectrum bars (300..1450 Hz)
          const minBin = Math.max(1, Math.floor(bMin / binHz));
          const maxBin = Math.min(freqBuf.length - 1, Math.ceil(bMax / binHz));
          const nBins = Math.max(1, maxBin - minBin + 1);
          const barW = Math.max(1.5, w / nBins);
          for (let i = minBin; i <= maxBin; i++) {
            const db = freqBuf[i];
            const norm = Number.isFinite(db) ? Math.max(0, Math.min(1, (db + 92) / 68)) : 0;
            const bh = norm * (h - 4);
            const x = ((i - minBin) / nBins) * w;
            const binF = i * binHz;
            const isPeak = peakHz > 0 && Math.abs(binF - peakHz) <= binHz * 1.5;
            sctx.fillStyle = isPeak
              ? (keyDown ? '#facc15' : '#34d399')
              : 'rgba(56, 189, 248, 0.42)';
            sctx.fillRect(x, h - bh, Math.max(1, barW - 0.6), bh);
          }

          // Overlaid time-domain waveform (latest 256 samples)
          sctx.beginPath();
          sctx.strokeStyle = keyDown ? '#fde047' : 'rgba(110, 231, 183, 0.78)';
          sctx.lineWidth = 1.25;
          const nWave = Math.min(256, timeBuf.length);
          const wStart = timeBuf.length - nWave;
          const midY = h * 0.42;
          const ampY = h * 0.36;
          for (let i = 0; i < nWave; i++) {
            const x = (i / (nWave - 1)) * w;
            const y = midY - Math.max(-1, Math.min(1, timeBuf[wStart + i] * 2.2)) * ampY;
            if (i === 0) sctx.moveTo(x, y);
            else sctx.lineTo(x, y);
          }
          sctx.stroke();

          // Tiny frequency legend
          sctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
          sctx.font = '9px ui-monospace, monospace';
          sctx.fillText('300Hz', 4, 10);
          sctx.fillText('700Hz', w * 0.35 - 12, 10);
          sctx.fillText('1450Hz', w - 36, 10);
        }
      }
    },
    onDevices: (devices) => {
      const sel = $('bcx-mic-device');
      if (!sel) return;
      const curId = cwMic.getConfig().deviceId;
      sel.textContent = '';
      const defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = 'Default Audio Input (Mic / BT / Line)';
      sel.appendChild(defOpt);
      for (const d of devices) {
        const opt = document.createElement('option');
        opt.value = d.deviceId;
        opt.textContent = d.label;
        if (d.deviceId === curId) opt.selected = true;
        sel.appendChild(opt);
      }
    },
    onStateChange: () => {
      syncMicUi();

      if (W) syncHudAndKeys();
    },
    onError: (msg) => {
      const errEl = $('bcx-mic-err');
      if (!errEl) return;
      errEl.textContent = msg || '';
      errEl.hidden = !msg;
      if (msg && $('bcx-mic-strip')) {
        $('bcx-mic-strip').hidden = false;
        requestAnimationFrame(resizeStage);
      }
    },
  });

  const toggleMicEncoder = async () => {
    if (!cwMic) return;
    if (cwMic.isActive()) {
      cwMic.stop();
    } else {
      ensureAudio();
      await cwMic.start();
    }
    syncMicUi();

  };
  $('bcx-mic-pill')?.addEventListener('click', toggleMicEncoder);
  $('bcx-mic-set-btn')?.addEventListener('click', toggleMicEncoder);
  $('bcx-mic-stop-btn')?.addEventListener('click', () => { cwMic?.stop(); syncMicUi(); });
  $('bcx-mic-device')?.addEventListener('change', (e) => { cwMic?.setDevice(e.target.value); });
  $('bcx-mic-lock-btn')?.addEventListener('click', () => {
    if (!cwMic) return;
    const cfg = cwMic.getConfig();
    if (cfg.lockFreq) {
      cwMic.setFreqLock(false);
    } else {
      const liveHz = cwMic.getPeakHz();
      cwMic.setFreqLock(true, liveHz >= 300 && liveHz <= 1450 ? liveHz : cfg.targetHz);
    }
    syncMicUi();
  });
  $('bcx-mic-scope')?.addEventListener('pointerdown', (e) => {
    if (!cwMic) return;
    const sc = $('bcx-mic-scope');
    const rect = sc.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const hz = Math.round(300 + ratio * (1450 - 300));
    cwMic.setFreqLock(true, hz);
    syncMicUi();
  });
  $('bcx-mic-mode-btn')?.addEventListener('click', () => {
    if (!cwMic) return;
    const next = cwMic.getConfig().mode === 'tone' ? 'level' : 'tone';
    cwMic.setMode(next);
    syncMicUi();
  });
  $('bcx-mic-mute-btn')?.addEventListener('click', () => {
    if (!cwMic) return;
    cwMic.setMuteSidetone(!cwMic.getConfig().muteSidetone);
    syncMicUi();
  });
  $('bcx-mic-thresh')?.addEventListener('input', (e) => {
    if (!cwMic) return;
    cwMic.setThreshold(Number(e.target.value) / 100);
    syncMicUi();
  });
  syncMicUi();

  // --- Mobile-Only Gyro / Tilt Steering for Sky Strike ---
  skyGyroEnabled = false;
  let skyGyroBaseX = null;
  let skyGyroBaseY = null;
  const syncTiltPill = () => {
    const p = $('bcx-tilt-pill');
    if (p) {
      p.classList.toggle('is-active', skyGyroEnabled);
      p.textContent = skyGyroEnabled ? '🧭 TILT ✓' : '🧭 TILT';
    }
    const sb = $('bcx-tilt-set-btn');
    if (sb) {
      sb.classList.toggle('is-active', skyGyroEnabled);
      sb.textContent = skyGyroEnabled ? '🧭 ON (TILT)' : '🧭 OFF';
    }
  };
  const onSkyDeviceOrientation = (e) => {
    if (!skyGyroEnabled || !isSkyStrikeMode()) return;
    if (e.gamma === null || e.beta === null) return;
    const angle = (screen.orientation && typeof screen.orientation.angle === 'number')
      ? screen.orientation.angle
      : (typeof window.orientation === 'number' ? window.orientation : 0);
    // Map device tilt axes consistently across portrait and landscape orientations
    let rawX = e.gamma;
    let rawY = e.beta;
    if (angle === 90) {
      rawX = e.beta;
      rawY = -e.gamma;
    } else if (angle === -90 || angle === 270) {
      rawX = -e.beta;
      rawY = e.gamma;
    } else if (angle === 180) {
      rawX = -e.gamma;
      rawY = -e.beta;
    }
    // Auto-zero to the player's natural holding posture on first reading
    if (skyGyroBaseX === null || skyGyroBaseY === null) {
      skyGyroBaseX = rawX;
      skyGyroBaseY = rawY;
    }
    const dx = rawX - skyGyroBaseX;
    const dy = rawY - skyGyroBaseY;
    const dead = 3.5;
    const mapAxis = (deg, maxDeg) => {
      if (Math.abs(deg) <= dead) return 0;
      const sign = deg < 0 ? -1 : 1;
      return sign * Math.min(1, (Math.abs(deg) - dead) / Math.max(1, maxDeg - dead));
    };
    const tx = mapAxis(dx, 24);
    const ty = mapAxis(dy, 20);
    skyStrike.setTilt(true, tx, ty);
  };
  stopSkyGyro = () => {
    skyGyroEnabled = false;
    skyGyroBaseX = null;
    skyGyroBaseY = null;
    window.removeEventListener('deviceorientation', onSkyDeviceOrientation);
    skyStrike.setTilt(false, 0, 0);
    syncTiltPill();
  };
  async function startSkyGyro() {
    if (!('DeviceOrientationEvent' in window)) return;
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return;
      } catch {
        return;
      }
    }
    skyGyroBaseX = null;
    skyGyroBaseY = null;
    skyGyroEnabled = true;
    window.addEventListener('deviceorientation', onSkyDeviceOrientation);
    skyStrike.setTilt(true, 0, 0);
    syncTiltPill();
  }
  const toggleSkyGyro = () => {
    if (skyGyroEnabled) stopSkyGyro();
    else startSkyGyro();
  };
  $('bcx-tilt-pill')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    toggleSkyGyro();
  });
  $('bcx-tilt-set-btn')?.addEventListener('click', toggleSkyGyro);
  $('bcx-echo-tick-pill')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ensureAudio();
    echoCw.toggleMetronome();
    syncHudAndKeys();
  });
  $('bcx-echo-replay-pill')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    ensureAudio();
    echoCw.playTargetWord();
  });
  window.addEventListener('keydown', (e) => {
    if (!isEchoMode() || echoCw.state.phase !== PHASE_PLAYING || e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    const ek = e.key.toLowerCase();
    if (e.key === ' ') { e.preventDefault(); ensureAudio(); cwKeyDown(); echoCw.onKeyDown(); }
    else if (e.key === '.' || ek === 'z' || ek === 'j' || e.key === 'ArrowLeft') { e.preventDefault(); ensureAudio(); cwTxKeyerPulse(false); echoCw.tapMorse(0); }
    else if (e.key === '-' || ek === 'x' || ek === 'k' || e.key === 'ArrowRight') { e.preventDefault(); ensureAudio(); cwTxKeyerPulse(true); echoCw.tapMorse(1); }
    else if (e.key === 'Enter') { e.preventDefault(); echoCw.commitCurrentChar(); }
    else if (ek === 'r') { e.preventDefault(); ensureAudio(); echoCw.playTargetWord(); }
    else if (ek === 't') { e.preventDefault(); ensureAudio(); echoCw.toggleMetronome(); syncHudAndKeys(); }
  });
  window.addEventListener('keyup', (e) => {
    if (!isEchoMode()) return;
    if (e.key === ' ') { cwKeyUp(); echoCw.onKeyUp(); }
  });


  // --- Instant Character Recognition (ICR 30 WPM) inside 🎧 MORSE RX ---
  let lastIcrLettersKey = '';
  icrTrainer = createMorseIcrTrainer({
    getAudioCtx: () => ensureAudio(),
    onUi: (s) => {
      const badge = $('bcx-icr-badge');
      const zone = $('bcx-icr-zone');
      const bktEl = $('bcx-icr-bkt');
      const strEl = $('bcx-icr-streak');
      const runBtn = $('bcx-icr-run-btn');
      const adaptBtn = $('bcx-icr-adapt-btn');
      const nextBtn = $('bcx-icr-next-btn');
      const fill = $('bcx-icr-timer-fill');
      const flash = $('bcx-icr-flash');
      const wpmVal = $('bcx-icr-wpm-val');
      const winVal = $('bcx-icr-win-val');
      const wpmSl = $('bcx-icr-wpm');
      const winSl = $('bcx-icr-win');
      const tiles = $('bcx-icr-tiles');

      if (badge) badge.textContent = `⚡ ICR · ${s.wpm} WPM`;
      if (zone) zone.textContent = s.totalSeen ? `ZONE ${s.accPct}%` : 'ZONE --%';
      if (bktEl) bktEl.textContent = `🧠 ${s.bktPct}%`;
      if (strEl) strEl.textContent = `🔥 ${s.streak}`;
      if (runBtn) runBtn.textContent = s.running ? '⏸ PAUSE' : '▶ START';
      if (adaptBtn) {
        adaptBtn.classList.toggle('is-on', !!s.autoAdapt);
        adaptBtn.textContent = s.autoAdapt ? 'AUTO ✓' : 'MANUAL';
      }
      if (nextBtn) {
        nextBtn.hidden = !s.nextLetter;
        if (s.nextLetter) nextBtn.textContent = `+${s.nextLetter}`;
      }
      if (wpmVal) wpmVal.textContent = String(s.wpm);
      if (winVal) winVal.textContent = (s.recogMs / 1000).toFixed(2);
      if (wpmSl && Number(wpmSl.value) !== s.wpm) wpmSl.value = String(s.wpm);
      if (winSl && Number(winSl.value) !== s.recogMs) winSl.value = String(s.recogMs);
      if (fill) fill.style.transform = `scaleX(${Math.max(0, Math.min(1, s.progress || 0)).toFixed(3)})`;
      if (flash) {
        flash.classList.remove('is-ok', 'is-miss');
        if (!s.running) flash.textContent = 'READY — PRESS START (TYPE A-Z OR TAP)';
        else if (s.phase === 'playing') flash.textContent = '🎧 LISTEN...';
        else if (s.phase === 'waiting') flash.textContent = '⚡ GUESS NOW!';
        else if (s.phase === 'reveal' && s.lastResult) {
          if (s.lastResult.ok) {
            flash.classList.add('is-ok');
            flash.textContent = `✓ ${s.lastResult.char} (${s.lastResult.rtMs}ms)`;
          } else {
            flash.classList.add('is-miss');
            flash.textContent = `→ ${s.lastResult.char} (MISS FAST)`;
          }
        }
      }
      if (tiles) {
        const key = s.letters.join('');
        if (key !== lastIcrLettersKey) {
          lastIcrLettersKey = key;
          tiles.textContent = '';
          for (const ch of s.letters) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bcx-icr-tile';
            btn.dataset.ch = ch;
            const label = document.createElement('span');
            label.textContent = ch;
            const pct = document.createElement('small');
            pct.textContent = `${s.masteryByChar[ch] ?? 20}%`;
            btn.append(label, pct);
            btn.addEventListener('pointerdown', (e) => {
              e.preventDefault();
              ensureAudio();
              icrTrainer?.submitGuess(ch);
            });
            tiles.appendChild(btn);
          }
        } else {
          for (const btn of tiles.children) {
            const ch = btn.dataset.ch;
            const m = s.masteryByChar[ch] ?? 20;
            btn.classList.toggle('is-mastered', m >= 76);
            const sm = btn.querySelector('small');
            if (sm) sm.textContent = `${m}%`;
          }
        }
      }
    },
  });

  $('bcx-icr-pill')?.addEventListener('click', () => {
    ensureAudio();
    icrModeActive = !icrModeActive;
    icrTrainer?.setActive(icrModeActive);
    if (W) syncHudAndKeys();
    requestAnimationFrame(resizeStage);
  });
  $('bcx-icr-run-btn')?.addEventListener('click', () => {
    ensureAudio();
    icrTrainer?.toggleRun();
  });
  $('bcx-icr-replay-btn')?.addEventListener('click', () => {
    ensureAudio();
    icrTrainer?.replayCurrent();
  });
  $('bcx-icr-adapt-btn')?.addEventListener('click', () => icrTrainer?.toggleAutoAdapt());
  $('bcx-icr-next-btn')?.addEventListener('click', () => icrTrainer?.unlockNextLetter());
  $('bcx-icr-reset-btn')?.addEventListener('click', () => icrTrainer?.resetProgress());
  $('bcx-icr-wpm')?.addEventListener('input', (e) => icrTrainer?.setWpm(e.target.value));
  $('bcx-icr-win')?.addEventListener('input', (e) => icrTrainer?.setRecogMs(e.target.value));

  // Direct keyboard A-Z + Space replay when ICR is running in MORSE RX
  window.addEventListener('keydown', (e) => {
    if (!icrModeActive || !icrTrainer || !icrTrainer.isRunning()) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (e.key === ' ') {
      e.preventDefault();
      ensureAudio();
      icrTrainer.replayCurrent();
      return;
    }
    if (/^[a-zA-Z]$/.test(e.key)) {
      e.preventDefault();
      ensureAudio();
      icrTrainer.submitGuess(e.key);
    }
  });

  if ($('bcx-cb-key')) $('bcx-cb-key').addEventListener('click', cycleMorseKeyMode);
  if ($('bcx-cb-speed')) $('bcx-cb-speed').addEventListener('click', cycleMorseSpeed);
  if ($('bcx-cb-fs')) $('bcx-cb-fs').addEventListener('click', toggleCardFullscreen);
  if ($('bcx-cb-opt')) $('bcx-cb-opt').addEventListener('click', () => $('bcx-settings-btn').click());
  if ($('bcx-morse-deck')) {
    $('bcx-morse-deck').addEventListener('contextmenu', (e) => e.preventDefault());
  }
  if ($('bcx-card-dah')) {
    $('bcx-card-dah').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      ensureAudio();
      if (isEchoMode()) { echoCw.tapMorse(1); }
      else if (isSkyStrikeMode()) { skyStrike.tapMorse(1); syncHudAndKeys(); }
      else if (W) { W.bcw_morse_tap(1); drainSfxQueue(); syncHudAndKeys(); }
      triggerKeyBloom($('bcx-card-dah'), 0.25, 0.86);
    });
  }
  if ($('bcx-card-dit')) {
    $('bcx-card-dit').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      ensureAudio();
      if (isEchoMode()) { echoCw.tapMorse(0); }
      else if (isSkyStrikeMode()) { skyStrike.tapMorse(0); syncHudAndKeys(); }
      else if (W) { W.bcw_morse_tap(0); drainSfxQueue(); syncHudAndKeys(); }
      triggerKeyBloom($('bcx-card-dit'), 0.75, 0.54);
    });
  }
  if ($('bcx-card-clr')) {
    $('bcx-card-clr').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      ensureAudio();
      if (isSkyStrikeMode()) { skyStrike.clearMorseBuffer(); syncHudAndKeys(); }
      else if (W) { W.bcw_clear_reg(); syncHudAndKeys(); }
    });
  }
  $('bcx-morse-speed-pill').addEventListener('click', cycleMorseSpeed);
  $('bcx-morse-speed-btn').addEventListener('click', cycleMorseSpeed);
  if ($('bcx-itu-btn')) {
    $('bcx-itu-btn').addEventListener('click', () => {
      if (!W) return;
      ensureAudio();
      W.bcw_set_itu_strict(W.bcw_itu_strict() ? 0 : 1);
      persistWasmSave();
      syncHudAndKeys();
    });
  }
  if ($('bcx-pacer-btn')) {
    $('bcx-pacer-btn').addEventListener('click', () => {
      if (!W) return;
      ensureAudio();
      W.bcw_toggle_pangram_pacer();
      persistWasmSave();
      syncHudAndKeys();
    });
  }
  const toggleLaserBar = () => {
    if (!W || W.bcw_game_mode() === MODE_PANGRAM) return;
    ensureAudio();
    W.bcw_toggle_laser_bar_mode();
    persistWasmSave();
    syncHudAndKeys();
  };
  if ($('bcx-laser-bar-pill')) $('bcx-laser-bar-pill').addEventListener('click', toggleLaserBar);
  if ($('bcx-laser-bar-btn')) $('bcx-laser-bar-btn').addEventListener('click', toggleLaserBar);

  // Arena canvas pointer events: bottom bar tap-to-toggle + desktop mouse Left=DIT / Right=DAH
  const isDesktopMouse = (e) => e.pointerType === 'mouse' && (typeof window.matchMedia !== 'function' || window.matchMedia('(pointer: fine)').matches);
  let skyDragPointerId = null;
  $('bcx-canvas').addEventListener('pointerdown', (e) => {
    if (!W) return;
    const modalOpen = !$('bcx-settings-modal').hidden || !$('bcx-slot-modal').hidden || !$('bcx-loot-modal').hidden || !$('bcx-users-modal').hidden || !$('bcx-keys-modal').hidden || !$('bcx-mp-host').hidden || !$('bcx-lobby-modal').hidden || !$('bcx-overlay').hidden;
    if (modalOpen) return;

    const rect = $('bcx-canvas').getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    if (isSkyStrikeMode()) {
      if (skyStrike.state.phase !== PHASE_PLAYING) return;
      if (e.button === 2) {
        e.preventDefault();
        ensureAudio();
        skyStrike.tapMorse(1);
        syncHudAndKeys();
        return;
      }
      e.preventDefault();
      ensureAudio();
      if (skyStrike.handleCanvasTap(cx, cy)) {
        syncHudAndKeys();
        return;
      }
      skyDragPointerId = e.pointerId;
      skyStrike.setDrag(true, cx, cy);
      return;
    }
    if (W.bcw_phase() !== PHASE_PLAYING) return;

    // 1. Bottom RF Frame Encoder / Laser Burst bar toggle takes priority
    if (bottomBarRect &&
        cx >= bottomBarRect.x && cx <= bottomBarRect.x + bottomBarRect.w &&
        cy >= bottomBarRect.y && cy <= bottomBarRect.y + bottomBarRect.h) {
      if (e.button === 0 || e.pointerType !== 'mouse') {
        e.preventDefault();
        toggleLaserBar();
      }
      return;
    }

    // 2. Desktop mouse keying inside the arena target area: Left-click = DIT, Right-click = DAH
    const mode = W.bcw_game_mode();
    if (isDesktopMouse(e) && (mode === MODE_MORSE || mode === MODE_PANGRAM)) {
      if (e.button === 0) {
        e.preventDefault();
        ensureAudio();
        W.bcw_morse_tap(0);
        drainSfxQueue();
        triggerKeyBloom($('bcx-morse-dit'), 0.25, 0.54);
        syncHudAndKeys();
      } else if (e.button === 2) {
        e.preventDefault();
        ensureAudio();
        W.bcw_morse_tap(1);
        drainSfxQueue();
        triggerKeyBloom($('bcx-morse-dah'), 0.75, 0.90);
        syncHudAndKeys();
      }
    }
  });
  $('bcx-canvas').addEventListener('pointermove', (e) => {
    if (!isSkyStrikeMode() || skyDragPointerId !== e.pointerId) return;
    const rect = $('bcx-canvas').getBoundingClientRect();
    skyStrike.setDrag(true, e.clientX - rect.left, e.clientY - rect.top);
  });
  const endSkyDrag = (e) => {
    if (skyDragPointerId !== null && (!e || e.pointerId === skyDragPointerId)) {
      skyDragPointerId = null;
      skyStrike.setDrag(false, 0, 0);
    }
  };
  window.addEventListener('pointerup', endSkyDrag);
  window.addEventListener('pointercancel', endSkyDrag);
  $('bcx-canvas').addEventListener('contextmenu', (e) => {
    if (!W) return;
    if (isSkyStrikeMode() && skyStrike.state.phase === PHASE_PLAYING) {
      e.preventDefault();
      return;
    }
    if (W.bcw_phase() !== PHASE_PLAYING) return;
    const mode = W.bcw_game_mode();
    if (mode === MODE_MORSE || mode === MODE_PANGRAM) {
      e.preventDefault();
    }
  });

  // Operator Callsign input encodes persistent profile storage
  if ($('bcx-player-name')) {
    const nameInput = $('bcx-player-name');
    const applyProfileName = () => {
      activePlayerName = normalizePlayerName(nameInput.value);
      if (W) {
        hydrateSaveIntoWasm(activePlayerName);
        renderPassivesUI();
        syncHudAndKeys();
      }
    };
    nameInput.addEventListener('input', applyProfileName);
    nameInput.addEventListener('change', () => {
      applyProfileName();
      if (activePlayerName) {
        try { localStorage.setItem(LAST_PLAYER_KEY, activePlayerName); } catch {}
      }
      persistWasmSave();
    });
  }

  // Morse Iambic Paddles (instant pointerdown + explosive neon bloom; auto-commits on real Morse gap timeout)
  $('bcx-morse-dit').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!W) return;
    ensureAudio();
    if (isSkyStrikeMode()) {
      skyStrike.tapMorse(0);
    } else {
      if (isEchoMode()) { cwTxKeyerPulse(false); echoCw.tapMorse(0); } else { W.bcw_morse_tap(0); drainSfxQueue(); }
    }
    triggerKeyBloom($('bcx-morse-dit'), 0.25, 0.54);
    syncHudAndKeys();
  });
  $('bcx-morse-dah').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!W) return;
    ensureAudio();
    if (isSkyStrikeMode()) {
      skyStrike.tapMorse(1);
    } else {
      if (isEchoMode()) { cwTxKeyerPulse(true); echoCw.tapMorse(1); } else { W.bcw_morse_tap(1); drainSfxQueue(); }
    }
    triggerKeyBloom($('bcx-morse-dah'), 0.75, 0.86);
    syncHudAndKeys();
  });

  // Manual Straight Telegraph Key (live hold-to-key 600 Hz oscillator + transient RF waveform)
  const skBtn = $('bcx-morse-straight-key');
  const startStraightKey = (e) => {
    if (e) e.preventDefault();
    const curPhase = isSkyStrikeMode() ? skyStrike.state.phase : (W ? W.bcw_phase() : 0);
    if (!W || curPhase !== PHASE_PLAYING) return;
    ensureAudio();
    skBtn.classList.add('is-key-down');
    triggerKeyBloom(skBtn, 0.50, 0.52);
    cwKeyDown();
    if (isSkyStrikeMode()) {
      skySkDownAt = performance.now();
    } else {
      W.bcw_morse_key_down();
    }
  };
  const releaseStraightKey = (e) => {
    if (e) e.preventDefault();
    skBtn.classList.remove('is-key-down');
    cwKeyUp();
    if (isSkyStrikeMode()) {
      if (skySkDownAt > 0) {
        const dur = performance.now() - skySkDownAt;
        skySkDownAt = 0;
        skyStrike.tapMorse(dur >= 170 ? 1 : 0);
        syncHudAndKeys();
      }
      return;
    }
    if (W) {
      W.bcw_morse_key_up();
      drainSfxQueue();
      syncHudAndKeys();
    }
  };
  skBtn.addEventListener('pointerdown', startStraightKey);
  skBtn.addEventListener('pointerup', releaseStraightKey);
  skBtn.addEventListener('pointercancel', releaseStraightKey);
  skBtn.addEventListener('pointerleave', (e) => {
    if (skBtn.classList.contains('is-key-down')) releaseStraightKey(e);
  });

  // Morse RX Replay button
  $('bcx-rx-replay').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!W) return;
    ensureAudio();
    triggerKeyBloom($('bcx-rx-replay'), 0.88, 0.13);
    W.bcw_morse_rx_replay();
  });

  // Shift Crush ASM Paddles (instant pointerdown + bloom)
  $('bcx-shift-left').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!W) return;
    ensureAudio();
    triggerKeyBloom($('bcx-shift-left'), 0.20, 0.54);
    W.bcw_shift_slide(W.bcw_shift_sel(), -1);
    syncHudAndKeys();
  });
  $('bcx-shift-right').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!W) return;
    ensureAudio();
    triggerKeyBloom($('bcx-shift-right'), 0.82, 0.86);
    W.bcw_shift_slide(W.bcw_shift_sel(), 1);
    syncHudAndKeys();
  });
  $('bcx-shift-fuse').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!W) return;
    ensureAudio();
    W.bcw_shift_fuse();
    syncHudAndKeys();
  });

  // Direct tap/swipe on the arena canvas to select & slide rows in Shift Crush!
  let swipeStartX = 0, swipeRow = 0, swipeActive = false;
  stageEl.addEventListener('pointerdown', (e) => {
    if (!W || W.bcw_game_mode() !== MODE_SHIFT || W.bcw_phase() !== PHASE_PLAYING) return;
    const rect = stageEl.getBoundingClientRect();
    const fy = ((e.clientY - rect.top) / rect.height) * fieldH;
    const r = Math.round((fy - 108) / 58);
    if (r >= 0 && r < W.bcw_shift_row_count()) {
      ensureAudio();
      swipeRow = r;
      swipeStartX = e.clientX;
      swipeActive = true;
      W.bcw_shift_select(r);
      syncHudAndKeys();
    }
  });
  stageEl.addEventListener('pointermove', (e) => {
    if (!swipeActive || !W) return;
    const dx = e.clientX - swipeStartX;
    if (Math.abs(dx) >= 28) {
      W.bcw_shift_slide(swipeRow, dx > 0 ? 1 : -1);
      swipeStartX = e.clientX;
      syncHudAndKeys();
    }
  });
  window.addEventListener('pointerup', () => { swipeActive = false; });

  // Power-ups & Clear
  $('bcx-pwr-emp').addEventListener('click', () => { if (W) { ensureAudio(); useActivePowerup(0); } });
  $('bcx-pwr-freeze').addEventListener('click', () => { if (W) { ensureAudio(); useActivePowerup(1); } });
  $('bcx-pwr-zap').addEventListener('click', () => { if (W) { ensureAudio(); useActivePowerup(2); } });
  $('bcx-pwr-fever').addEventListener('click', () => { if (W) { ensureAudio(); useActivePowerup(3); } });
  $('bcx-clr-btn').addEventListener('click', () => {
    if (!W) return;
    ensureAudio();
    if (isSkyStrikeMode()) { skyStrike.clearMorseBuffer(); syncHudAndKeys(); }
    else { W.bcw_clear_reg(); syncHudAndKeys(); }
  });
  const skipPangramDrill = () => {
    if (!W || W.bcw_game_mode() !== MODE_PANGRAM || W.bcw_phase() !== PHASE_PLAYING) return;
    ensureAudio();
    W.bcw_pangram_next();
    pangramScrollInit = false;
    syncHudAndKeys();
  };
  $('bcx-lv-lbl')?.addEventListener('click', skipPangramDrill);
  $('bcx-cb-lv')?.addEventListener('click', skipPangramDrill);

  // Direct Keyboard Binary Entry + Arcade Hotkeys (DIT left: Z / . / ← / J, DAH right: X / - / → / K, Straight Key: Space)
  let kbStraightKeyDown = false;
  window.addEventListener('keydown', (e) => {
    if (!W) return;
    if (e.repeat) return;
    const modalOpen = !$('bcx-settings-modal').hidden || !$('bcx-slot-modal').hidden || !$('bcx-loot-modal').hidden || !$('bcx-users-modal').hidden || !$('bcx-keys-modal').hidden || ($('bcx-sky-keys-modal') && !$('bcx-sky-keys-modal').hidden) || ($('bcx-hangar-modal') && !$('bcx-hangar-modal').hidden) || !$('bcx-mp-host').hidden || !$('bcx-lobby-modal').hidden || !$('bcx-overlay').hidden;
    if (skyBindCapture) {
      e.preventDefault();
      if (e.key === 'Escape') { skyBindCapture = null; renderSkyBindList(); return; }
      skyKeys[skyBindCapture] = e.code;
      skyBindCapture = null;
      saveSkyKeys();
      renderSkyBindList();
      syncHudAndKeys();
      return;
    }
    if (bindCapture) {
      e.preventDefault();
      if (e.key === 'Escape') { cancelBindCapture(); return; }
      applyCapturedKey(e.code);
      return;
    }
    if (IS_MP_CHILD && !isTextInputFocused()) {
      window.parent.postMessage({ type: 'bcx-child-key', code: e.code, down: true }, mpTargetOrigin());
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Tab') {
        e.preventDefault();
      }
      return;
    }
    if (mpHostOpen && $('bcx-keys-modal').hidden && $('bcx-users-modal').hidden) {
      if (e.key === 'Escape') { closeMultiplayer(); return; }
      if (!isTextInputFocused() && routeMultiplayerKey(e.code, true)) {
        e.preventDefault();
        return;
      }
      return;
    }
    if (e.key === 'Escape') {
      if (!$('bcx-lobby-modal').hidden) { closeLobbyModal(); return; }
      if ($('bcx-hangar-modal') && !$('bcx-hangar-modal').hidden) { closeHangarModal(); return; }
      if ($('bcx-sky-keys-modal') && !$('bcx-sky-keys-modal').hidden) { closeSkyKeysModal(); return; }
      if (!$('bcx-keys-modal').hidden) { closeKeysModal(); return; }
      if (!$('bcx-users-modal').hidden) { closeUsersModal(); return; }
      if (!$('bcx-settings-modal').hidden) { closeSettings(); return; }
      if (!$('bcx-slot-modal').hidden) { closeSlots(); return; }
      if (!$('bcx-loot-modal').hidden) { closeLoot(); return; }
      if (W.bcw_phase() === PHASE_PLAYING) {
        e.preventDefault();
        W.bcw_esc_delete_nibble();
        syncHudAndKeys();
      }
      return;
    }
    if (modalOpen) return;

    // In Sky Strike, check dedicated Sky Strike keybinds FIRST (WASD + Left/Right arrows default)
    if (!IS_MP_CHILD && !isTextInputFocused() && isSkyStrikeMode()) {
      const skyAct = matchSkyKeyAction(e.code);
      if (skyAct) {
        e.preventDefault();
        executeSkyKeyAction(skyAct, true);
        return;
      }
    }

    // Check Player 1 configured keybind first (supports custom keyboard layout alongside NES pad)
    if (isSkyStrikeMode() && (e.code === 'KeyG' || e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'Space')) {
      skyStrike.setBombKey(false);
    }
    // Echo CW handles its own keyboard listener above (don't let P1 keybinds hijack/double-fire)
    if (isEchoMode()) return;

    // Direct PC keyboard A-Z / 0-9 + Space replay in MORSE RX (before P1 keybinds can hijack letters!)
    if (!isSkyStrikeMode() && !icrModeActive && !isTextInputFocused() && W.bcw_phase() === PHASE_PLAYING && W.bcw_game_mode() === MODE_MORSE_RX) {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === ' ') {
          e.preventDefault();
          ensureAudio();
          W.bcw_morse_rx_replay();
          drainSfxQueue();
          syncHudAndKeys();
          return;
        }
        if (/^[a-zA-Z0-9]$/.test(e.key)) {
          e.preventDefault();
          ensureAudio();
          W.bcw_morse_rx_guess(e.key.toUpperCase().charCodeAt(0));
          drainSfxQueue();
          syncHudAndKeys();
          return;
        }
      }
    }

    if (!IS_MP_CHILD && !isTextInputFocused() && !isSkyStrikeMode()) {
      const p1Act = matchPlayerKeyAction('p1', e.code);
      if (p1Act) {
        e.preventDefault();
        performGameAction(p1Act, true);
        return;
      }
    }

    const k = e.key.toLowerCase();
    if (isSkyStrikeMode() && skyStrike.state.phase === PHASE_PLAYING) {
      if (skyStrike.state.perkDraft && (e.key === '1' || e.key === '2' || e.key === '3')) {
        e.preventDefault();
        ensureAudio();
        skyStrike.chooseBossPerk(Number(e.key) - 1);
        syncHudAndKeys();
        return;
      }
      // Optional secondary Morse fallbacks (primary Sky Strike bindings already ran above)
      if (e.key === '.' || k === 'z' || k === 'j') {
        e.preventDefault(); ensureAudio(); skyStrike.tapMorse(0); triggerKeyBloom($('bcx-morse-dit'), 0.25, 0.54); syncHudAndKeys(); return;
      }
      if (e.key === '-' || k === 'x' || k === 'k') {
        e.preventDefault(); ensureAudio(); skyStrike.tapMorse(1); triggerKeyBloom($('bcx-morse-dah'), 0.75, 0.86); syncHudAndKeys(); return;
      }
      if (e.code === 'KeyG' || e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'Space') {
        if (skyStrike.state.enemies.some((en) => en.kind === 'ground')) {
          e.preventDefault();
          ensureAudio();
          if (!skyStrike.state.groundGunArmed && e.code === 'KeyG') {
            skyStrike.toggleGroundGun();
          } else if (skyStrike.state.groundGunArmed) {
            skyStrike.setBombKey(true);
            skyStrike.fireGroundBomb();
          }
          syncHudAndKeys();
          return;
        }
      }
      if (e.key === 'Enter') { e.preventDefault(); ensureAudio(); skyStrike.commitMorseBuffer(); syncHudAndKeys(); return; }
      if (k === 'c') { e.preventDefault(); skyStrike.clearMorseBuffer(); syncHudAndKeys(); return; }
    }
    if (!isSkyStrikeMode() && W.bcw_phase() === PHASE_PLAYING) {
      const mode = W.bcw_game_mode();
      if (mode === MODE_MORSE || mode === MODE_PANGRAM) {
        if (e.key === '.' || k === 'z' || k === 'j' || e.key === 'ArrowLeft') {
          e.preventDefault(); ensureAudio(); W.bcw_morse_tap(0); drainSfxQueue(); syncHudAndKeys(); return;
        }
        if (e.key === '-' || k === 'x' || k === 'k' || e.key === 'ArrowRight') {
          e.preventDefault(); ensureAudio(); W.bcw_morse_tap(1); drainSfxQueue(); syncHudAndKeys(); return;
        }
        if (e.key === ' ') {
          e.preventDefault(); ensureAudio();
          if (W.bcw_morse_is_straight_key()) {
            kbStraightKeyDown = true;
            W.bcw_morse_key_down();
            drainSfxQueue();
          } else {
            W.bcw_morse_commit();
            drainSfxQueue();
          }
          syncHudAndKeys(); return;
        }
        if (e.key === 'Enter') { e.preventDefault(); ensureAudio(); W.bcw_morse_commit(); drainSfxQueue(); syncHudAndKeys(); return; }
        if (e.key === 'Backspace') { e.preventDefault(); W.bcw_clear_reg(); syncHudAndKeys(); return; }
        if (k === 'p' && mode === MODE_PANGRAM) { e.preventDefault(); ensureAudio(); W.bcw_toggle_pangram_pacer(); persistWasmSave(); syncHudAndKeys(); return; }
      } else if (mode === MODE_SHIFT) {
        if (e.key === 'ArrowLeft' || k === 'a') { e.preventDefault(); ensureAudio(); W.bcw_shift_slide(W.bcw_shift_sel(), -1); drainSfxQueue(); syncHudAndKeys(); return; }
        if (e.key === 'ArrowRight' || k === 'd') { e.preventDefault(); ensureAudio(); W.bcw_shift_slide(W.bcw_shift_sel(), 1); drainSfxQueue(); syncHudAndKeys(); return; }
        if (e.key === 'ArrowUp' || k === 'w') { e.preventDefault(); W.bcw_shift_select((W.bcw_shift_sel() + W.bcw_shift_row_count() - 1) % W.bcw_shift_row_count()); syncHudAndKeys(); return; }
        if (e.key === 'ArrowDown' || k === 's') { e.preventDefault(); W.bcw_shift_select((W.bcw_shift_sel() + 1) % W.bcw_shift_row_count()); syncHudAndKeys(); return; }
        if (e.key >= '1' && e.key <= '4') { e.preventDefault(); W.bcw_shift_select(Number(e.key) - 1); syncHudAndKeys(); return; }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ensureAudio(); W.bcw_shift_fuse(); drainSfxQueue(); syncHudAndKeys(); return; }
      }
      if (e.key === '0' || e.key === '1') {
        e.preventDefault();
        ensureAudio();
        W.bcw_type_bit(e.key === '1' ? 1 : 0);
        syncHudAndKeys();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        ensureAudio();
        W.bcw_tab_nibble();
        syncHudAndKeys();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        W.bcw_backspace();
        syncHudAndKeys();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        ensureAudio();
        W.bcw_submit_encoder();
        syncHudAndKeys();
        return;
      }
      if (k === 'c') { W.bcw_clear_reg(); syncHudAndKeys(); return; }
      if (k === 'q') { W.bcw_use_powerup(0); syncHudAndKeys(); return; }
      if (k === 'w') { W.bcw_use_powerup(1); syncHudAndKeys(); return; }
      if (k === 'e') { W.bcw_use_powerup(2); syncHudAndKeys(); return; }
      if (k === 'r') { W.bcw_use_powerup(3); syncHudAndKeys(); return; }
    }
    if (k === 'h') { W.bcw_toggle_hex_mode(); persistWasmSave(); syncHudAndKeys(); }
    else if (k === 'l' && W.bcw_game_mode() !== MODE_PANGRAM) { W.bcw_toggle_laser_bar_mode(); persistWasmSave(); syncHudAndKeys(); }
    else if (k === 't') { W.bcw_toggle_target_mode(); persistWasmSave(); syncHudAndKeys(); }
    else if (k === 'm') {
      saveView[10] = saveView[10] ? 0 : 1;
      if (saveView[10]) startMusicLoop(); else stopMusicLoop();
      persistWasmSave();
      syncHudAndKeys();
    }
    else if (k === 'p') { openSettings(); }
  });

  window.addEventListener('keyup', (e) => {
    if (isSkyStrikeMode() && !IS_MP_CHILD && !isTextInputFocused()) {
      const skyAct = matchSkyKeyAction(e.code);
      if (skyAct) executeSkyKeyAction(skyAct, false);
    }
    if (kbStraightKeyDown && e.key === ' ') {
      kbStraightKeyDown = false;
      cwKeyUp();
      if (isSkyStrikeMode()) {
        if (skySkDownAt > 0) {
          const dur = performance.now() - skySkDownAt;
          skySkDownAt = 0;
          skyStrike.tapMorse(dur >= 170 ? 1 : 0);
          syncHudAndKeys();
        }
      } else if (W && W.bcw_morse_is_straight_key()) {
        W.bcw_morse_key_up();
        drainSfxQueue();
        syncHudAndKeys();
      }
    }
    if (IS_MP_CHILD && !isTextInputFocused()) {
      window.parent.postMessage({ type: 'bcx-child-key', code: e.code, down: false }, mpTargetOrigin());
      return;
    }
    if (mpHostOpen && $('bcx-keys-modal').hidden) {
      routeMultiplayerKey(e.code, false);
      return;
    }
    if (!IS_MP_CHILD && !isTextInputFocused() && !isSkyStrikeMode()) {
      const p1Act = matchPlayerKeyAction('p1', e.code);
      if (p1Act) performGameAction(p1Act, false);
    }
  });

  // Switch Users, Config Keys (P1/P2 + NES Gamepads), and 2P Split Screen wiring
  wireUserSwitcherEvents();
  wireKeyConfigEvents();
  wireMultiplayerEvents();
  wireReplayEvents();
  wireOnlineLobbyEvents();
  wireHangarEvents();
}

/* ---------- Boot WASM + WebGL2 ---------- */
async function boot() {
  buildPianoKeys();
  buildShiftRowButtons();
  buildMorseCardPCB();
  wireEvents();

  let instance;
  try {
    const resp = await fetch(WASM_URL);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${WASM_URL}`);
    if (WebAssembly.instantiateStreaming) {
      try {
        ({ instance } = await WebAssembly.instantiateStreaming(resp.clone(), {}));
      } catch {
        const buf = await resp.arrayBuffer();
        ({ instance } = await WebAssembly.instantiate(buf, {}));
      }
    } else {
      const buf = await resp.arrayBuffer();
      ({ instance } = await WebAssembly.instantiate(buf, {}));
    }
  } catch (err) {
    console.error('Failed to load Bits Crush WASM:', err);
    $('bcx-ov-desc').textContent = 'Could not load Bits Crush WASM core. Please reload.';
    return;
  }

  W_RAW = instance.exports;
  W = createRecordingWasmProxy(W_RAW);
  const buf = W.memory.buffer;
  memU32 = new Uint32Array(buf);
  memF32 = new Float32Array(buf);
  memU8  = new Uint8Array(buf);

  let seed = (Date.now() ^ (Math.random() * 0xFFFFFFFF)) >>> 0;
  try { const r = new Uint32Array(1); crypto.getRandomValues(r); seed = (r[0] ^ seed) >>> 0; } catch {}
  currentRunSeed = (seed || 0x51F15EED) >>> 0;
  W.bcw_init(currentRunSeed);
  saveView = new Uint32Array(buf, W.bcw_save_ptr(), 17);
  letterMasteryView = new Uint8Array(buf, W.bcw_letter_mastery_ptr(), 26);
  initWasmPowerupView(buf);
  window.addEventListener('pagehide', () => { if (W) persistWasmSave(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && W) persistWasmSave(); });
  if (IS_STANDALONE) document.body.classList.add('is-standalone');
  if (IS_MP_CHILD) {
    document.body.classList.add('is-mp-child');
    document.body.dataset.mpSlot = String(MP_SLOT);
    const badge = $('bcx-mp-slot-badge');
    if (badge) {
      badge.textContent = `P${MP_SLOT}`;
      badge.hidden = false;
    }
    activePlayerName = normalizePlayerName(MP_INIT_USER || '');
  } else {
    try {
      activePlayerName = normalizePlayerName(localStorage.getItem(LAST_PLAYER_KEY) || '');
    } catch {}
  }
  syncUserButtonLabel();
  morsePtrU8 = W.bcw_morse_ptr();
  shiftRowsPtrU32 = W.bcw_shift_rows_ptr() >>> 2;
  rxChoicesPtrU8 = W.bcw_rx_choices_ptr();
  scopeEnvPtrU8 = W.bcw_scope_env_ptr();
  scopeGradePtrU8 = W.bcw_scope_grade_ptr();
  scopeFramesPtrU32 = W.bcw_scope_frames_ptr() >>> 2;
  pangramPtrU8 = W.bcw_pangram_ptr();
  quadsView = new Float32Array(buf, W.bcw_quads_ptr(), MAX_QUADS * 12);
  postfxView = new Float32Array(buf, W.bcw_postfx_ptr(), 16);
  packetsPtrU32 = W.bcw_packets_ptr() >>> 2;
  floatersPtrU32 = W.bcw_floaters_ptr() >>> 2;
  sfxPtrU32 = W.bcw_sfx_ptr() >>> 2;
  typedPtrU8 = W.bcw_typed_ptr();

  hydrateSaveIntoWasm();
  if (MP_INIT_MODE === null && W) {
    currentUiMode = Math.max(0, Math.min(4, W.bcw_game_mode() | 0));
  }
  fetchServerEconomy();
  if (MP_INIT_MODE !== null && Number.isFinite(MP_INIT_MODE)) {
    if (IS_MP_CHILD) {
      W.bcw_set_game_mode(MP_INIT_MODE % 5);
    } else {
      selectGameMode(MP_INIT_MODE);
    }
  } else {
    const hashMode = {
      '#binary': MODE_BINARY,
      '#morse': MODE_MORSE,
      '#shift': MODE_SHIFT,
      '#rx': MODE_MORSE_RX,
      '#pangram': MODE_PANGRAM,
      '#quickfox': MODE_PANGRAM,
      '#sky': MODE_SKY_STRIKE,
      '#echo': MODE_ECHO,
      '#factory': MODE_BIT_FACTORY,
      '#bitfactory': MODE_BIT_FACTORY,
    }[(window.location.hash || '').toLowerCase()];
    if (hashMode !== undefined) selectGameMode(hashMode);
  }
  glRenderer = createBitsCrushGL(glCanvas);
  resizeStage();

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => resizeStage()).observe(stageEl);
  } else {
    window.addEventListener('resize', resizeStage);
  }

  renderPassivesUI();
  if (IS_MP_CHILD && MP_AUTOSTART) {
    $('bcx-overlay').hidden = true;
    W.bcw_start_run();
    prevPhase = PHASE_PLAYING;
    prevTotalClears = 0;
    requestAnimationFrame(resizeStage);
  }
  syncHudAndKeys();
  requestAnimationFrame(tick);
}

/* ============================================================================
 * SWITCH USERS, P1/P2 KEY & NES GAMEPAD CONFIG, AND 2P SPLIT-SCREEN HOST
 * ============================================================================ */

function isTextInputFocused() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/* ---------- 1. Switch Users Modal ---------- */
function switchActiveUser(name) {
  const norm = normalizePlayerName(name);
  if (W) persistWasmSave();
  activePlayerName = norm;
  if (norm) registerUserName(norm);
  if (!IS_MP_CHILD) {
    try {
      if (norm) localStorage.setItem(LAST_PLAYER_KEY, norm);
      else localStorage.removeItem(LAST_PLAYER_KEY);
    } catch {}
  }
  if (W) {
    hydrateSaveIntoWasm(activePlayerName);
    renderPassivesUI();
    syncHudAndKeys();
  }
  syncUserButtonLabel();
  populateMpUserSelects();
}

function deleteUserProfile(name) {
  const norm = normalizePlayerName(name);
  if (!norm) return;
  try {
    localStorage.removeItem(encodePlayerStorageKey(norm));
    const list = JSON.parse(localStorage.getItem(USERS_LIST_KEY) || '[]');
    if (Array.isArray(list)) {
      const next = list.filter((n) => normalizePlayerName(n).toLowerCase() !== norm.toLowerCase());
      localStorage.setItem(USERS_LIST_KEY, JSON.stringify(next));
    }
  } catch {}
  if (activePlayerName.toLowerCase() === norm.toLowerCase()) {
    switchActiveUser('');
  } else {
    populateMpUserSelects();
  }
  renderUsersModal();
}

function renderUsersModal() {
  const listEl = $('bcx-users-list');
  if (!listEl) return;
  listEl.textContent = '';
  const users = listSavedUsers();
  for (const name of users) {
    const isCurrent = name.toLowerCase() === activePlayerName.toLowerCase();
    const raw = readLocalSave(name);
    const best = raw && raw.bestScore ? Number(raw.bestScore) : 0;
    const coins = raw && raw.coins != null ? Number(raw.coins) : 60;
    const weights = raw && Array.isArray(raw.letterWeights) ? raw.letterWeights : [];
    const mastered = weights.filter((w) => w >= 80).length;

    const row = document.createElement('div');
    row.className = 'bcx-user-row' + (isCurrent ? ' is-active' : '');
    row.setAttribute('role', 'listitem');

    const info = document.createElement('div');
    info.className = 'bcx-user-info';

    const title = document.createElement('div');
    title.className = 'bcx-user-name';
    title.textContent = name ? `👤 ${name}` : '👤 Guest (Default)';
    if (isCurrent) {
      const pill = document.createElement('span');
      pill.className = 'bcx-user-active-pill';
      pill.textContent = 'ACTIVE';
      title.appendChild(pill);
    }

    const stats = document.createElement('div');
    stats.className = 'bcx-user-stats';
    stats.textContent = `🏆 ${best.toLocaleString()} · 🪙 ${coins.toLocaleString()} · ${mastered}/26 Mastered`;

    info.appendChild(title);
    info.appendChild(stats);

    const actions = document.createElement('div');
    actions.className = 'bcx-user-actions';

    if (!isCurrent) {
      const swBtn = document.createElement('button');
      swBtn.type = 'button';
      swBtn.className = 'bcx-pill bcx-pill-cyan';
      swBtn.textContent = 'Switch';
      swBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        switchActiveUser(name);
        closeUsersModal();
      });
      actions.appendChild(swBtn);
    }

    if (name) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'bcx-pill bcx-user-del';
      delBtn.title = `Delete ${name}`;
      delBtn.textContent = '🗑️';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteUserProfile(name);
      });
      actions.appendChild(delBtn);
    }

    row.addEventListener('click', () => {
      if (!isCurrent) switchActiveUser(name);
      closeUsersModal();
    });

    row.appendChild(info);
    row.appendChild(actions);
    listEl.appendChild(row);
  }
}

function openUsersModal() {
  if (W && W.bcw_phase() === PHASE_PLAYING) { W.bcw_set_paused(1); persistWasmSave(); }
  $('bcx-settings-modal').hidden = true;
  renderUsersModal();
  $('bcx-users-modal').hidden = false;
  if ($('bcx-new-user-input')) $('bcx-new-user-input').value = '';
}

function closeUsersModal() {
  $('bcx-users-modal').hidden = true;
  if (W && W.bcw_phase() === PHASE_PAUSED && $('bcx-mp-host').hidden) {
    W.bcw_set_paused(0);
    startMusicLoop();
  }
  syncHudAndKeys();
}

function wireUserSwitcherEvents() {
  $('bcx-user-btn')?.addEventListener('click', openUsersModal);
  $('bcx-ov-switch-user')?.addEventListener('click', openUsersModal);
  $('bcx-set-user-btn')?.addEventListener('click', openUsersModal);
  $('bcx-users-close')?.addEventListener('click', closeUsersModal);
  const addUser = () => {
    const inp = $('bcx-new-user-input');
    if (!inp) return;
    const name = normalizePlayerName(inp.value);
    if (!name) return;
    registerUserName(name);
    switchActiveUser(name);
    if (W) persistWasmSave();
    inp.value = '';
    closeUsersModal();
  };
  $('bcx-new-user-btn')?.addEventListener('click', addUser);
  $('bcx-new-user-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addUser(); }
  });
}

/* ---------- 2. Unified Action Executor (Keyboard, NES Gamepad & 2P postMessage) ---------- */
function performGameAction(action, isDown) {
  if (!W) return;
  const skyMode = isSkyStrikeMode();
  const echoMode = isEchoMode();
  const phase = echoMode ? echoCw.state.phase : (skyMode ? skyStrike.state.phase : W.bcw_phase());

  // Start / Restart from Title or Game Over using NES Start / Submit button!
  if ((phase === PHASE_TITLE || phase === PHASE_OVER) && isDown && action === 'submit') {
    ensureAudio();
    $('bcx-overlay').hidden = true;
    startActiveModeRun();
    startMusicLoop();
    syncHudAndKeys();
    return;
  }

  if (phase !== PHASE_PLAYING) return;

  if (skyMode) {
    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
      skyStrike.setKey(action, isDown);
      return;
    }
    if (W.bcw_morse_is_straight_key() && (action === 'submit' || action === 'dit')) {
      if (isDown) {
        ensureAudio();
        skySkDownAt = performance.now();
        cwKeyDown();
      } else {
        cwKeyUp();
        if (skySkDownAt > 0) {
          const dur = performance.now() - skySkDownAt;
          skySkDownAt = 0;
          skyStrike.tapMorse(dur >= 170 ? 1 : 0);
        }
      }
      syncHudAndKeys();
      return;
    }
    if (!isDown) return;
    ensureAudio();
    if (action === 'dit') {
      skyStrike.tapMorse(0);
      triggerKeyBloom($('bcx-morse-dit'), 0.25, 0.54);
    } else if (action === 'dah') {
      skyStrike.tapMorse(1);
      triggerKeyBloom($('bcx-morse-dah'), 0.75, 0.86);
    } else if (action === 'submit') {
      skyStrike.commitMorseBuffer();
    } else if (action === 'clear') {
      skyStrike.clearMorseBuffer();
    }
    syncHudAndKeys();
    return;
  }

  const mode = W.bcw_game_mode();

  if (mode === MODE_MORSE || mode === MODE_PANGRAM) {
    if (W.bcw_morse_is_straight_key() && (action === 'submit' || action === 'dit')) {
      if (isDown) {
        ensureAudio();
        cwKeyDown();
        W.bcw_morse_key_down();
      } else {
        cwKeyUp();
        W.bcw_morse_key_up();
        drainSfxQueue();
      }
      syncHudAndKeys();
      return;
    }
    if (!isDown) return;
    ensureAudio();
    if (action === 'dit') {
      W.bcw_morse_tap(0);
      triggerKeyBloom($('bcx-morse-dit'), 0.25, 0.54);
    } else if (action === 'dah') {
      W.bcw_morse_tap(1);
      triggerKeyBloom($('bcx-morse-dah'), 0.75, 0.86);
    } else if (action === 'submit') {
      W.bcw_morse_commit();
    } else if (action === 'clear') {
      W.bcw_clear_reg();
    } else if (action === 'up') {
      W.bcw_use_powerup(0);
    } else if (action === 'down') {
      W.bcw_use_powerup(1);
    }
    drainSfxQueue();
    syncHudAndKeys();
    return;
  }

  if (!isDown) return;
  ensureAudio();

  if (mode === MODE_SHIFT) {
    if (action === 'dit') {
      W.bcw_shift_slide(W.bcw_shift_sel(), -1);
      triggerKeyBloom($('bcx-shift-left'), 0.20, 0.54);
    } else if (action === 'dah') {
      W.bcw_shift_slide(W.bcw_shift_sel(), 1);
      triggerKeyBloom($('bcx-shift-right'), 0.82, 0.86);
    } else if (action === 'up') {
      W.bcw_shift_select((W.bcw_shift_sel() + W.bcw_shift_row_count() - 1) % W.bcw_shift_row_count());
    } else if (action === 'down') {
      W.bcw_shift_select((W.bcw_shift_sel() + 1) % W.bcw_shift_row_count());
    } else if (action === 'submit') {
      W.bcw_shift_fuse();
    } else if (action === 'clear') {
      W.bcw_clear_reg();
    }
    drainSfxQueue();
    syncHudAndKeys();
    return;
  }

  if (mode === MODE_MORSE_RX) {
    const rxBtns = document.querySelectorAll('#bcx-rx-grid .bcx-rx-tile');
    if (action === 'submit') {
      W.bcw_morse_rx_replay();
    } else if (action === 'dit' && rxBtns[0]) {
      rxBtns[0].click();
    } else if (action === 'dah' && rxBtns[1]) {
      rxBtns[1].click();
    } else if (action === 'up' && rxBtns[2]) {
      rxBtns[2].click();
    } else if (action === 'down' && rxBtns[3]) {
      rxBtns[3].click();
    }
    drainSfxQueue();
    syncHudAndKeys();
    return;
  }

  // MODE_BINARY (default)
  if (action === 'dit') W.bcw_type_bit(0);
  else if (action === 'dah') W.bcw_type_bit(1);
  else if (action === 'submit') W.bcw_submit_encoder();
  else if (action === 'clear') W.bcw_backspace();
  else if (action === 'up') W.bcw_tab_nibble();
  else if (action === 'down') W.bcw_use_powerup(0);
  drainSfxQueue();
  syncHudAndKeys();
}

/* ---------- 3. Config Keys & Generic USB / Bluetooth NES Controller Engine ---------- */
const BIND_ACTIONS = [
  { id: 'dit',    label: 'DIT (●) / Bit 0',      hint: 'NES B' },
  { id: 'dah',    label: 'DAH (▬) / Bit 1',      hint: 'NES A' },
  { id: 'submit', label: 'Fire / Fuse / Start',  hint: 'NES Start' },
  { id: 'clear',  label: 'Clear / Backspace',    hint: 'NES Select' },
  { id: 'up',     label: 'Fly Up / Row Up',      hint: 'NES D-Pad ▲' },
  { id: 'down',   label: 'Fly Down / Row Down',  hint: 'NES D-Pad ▼' },
  { id: 'left',   label: 'Fly Left (Sky Strike)',  hint: 'NES D-Pad ◀' },
  { id: 'right',  label: 'Fly Right (Sky Strike)', hint: 'NES D-Pad ▶' },
];

function defaultKeybinds() {
  return {
    p1: {
      padIndex: 0,
      bindings: {
        dit:    { key: 'KeyZ',      gp: 'B:1' },
        dah:    { key: 'KeyX',      gp: 'B:0' },
        submit: { key: 'Enter',     gp: 'B:9' },
        clear:  { key: 'Backspace', gp: 'B:8' },
        up:     { key: 'KeyW',      gp: 'A:1-' },
        down:   { key: 'KeyS',      gp: 'A:1+' },
        left:   { key: 'KeyA',      gp: 'A:0-' },
        right:  { key: 'KeyD',      gp: 'A:0+' },
      },
    },
    p2: {
      padIndex: 1,
      bindings: {
        dit:    { key: 'KeyJ', gp: 'B:1' },
        dah:    { key: 'KeyK', gp: 'B:0' },
        submit: { key: 'KeyO', gp: 'B:9' },
        clear:  { key: 'KeyP', gp: 'B:8' },
        up:     { key: 'KeyI', gp: 'A:1-' },
        down:   { key: 'KeyM', gp: 'A:1+' },
        left:   { key: 'KeyH', gp: 'A:0-' },
        right:  { key: 'KeyL', gp: 'A:0+' },
      },
    },
  };
}

function loadKeybinds() {
  const def = defaultKeybinds();
  try {
    const raw = JSON.parse(localStorage.getItem(KEYBINDS_KEY) || 'null');
    if (raw && raw.p1 && raw.p2) {
      for (const p of ['p1', 'p2']) {
        if (typeof raw[p].padIndex === 'number') def[p].padIndex = raw[p].padIndex;
        if (raw[p].bindings && typeof raw[p].bindings === 'object') {
          for (const act of BIND_ACTIONS) {
            const b = raw[p].bindings[act.id];
            if (b && typeof b === 'object') {
              def[p].bindings[act.id] = {
                key: typeof b.key === 'string' ? b.key : def[p].bindings[act.id].key,
                gp: typeof b.gp === 'string' ? b.gp : def[p].bindings[act.id].gp,
              };
            }
          }
        }
      }
    }
  } catch {}
  return def;
}

let keybinds = loadKeybinds();
let bindCapture = null; // { player: 'p1'|'p2', actionIdx: number, mode: 'any'|'key'|'gp', wizard: boolean }
const prevGamepadTokens = new Map(); // padIndex -> Set<string>
let lastGpStatusSig = '';

function saveKeybinds() {
  try { localStorage.setItem(KEYBINDS_KEY, JSON.stringify(keybinds)); } catch {}
}

function formatKeyCode(code) {
  if (!code) return '—';
  return code
    .replace(/^Key/, '')
    .replace(/^Digit/, '')
    .replace('ArrowLeft', '◀')
    .replace('ArrowRight', '▶')
    .replace('ArrowUp', '▲')
    .replace('ArrowDown', '▼')
    .replace('Backspace', '⌫')
    .replace('Enter', '⏎')
    .replace('Space', 'SPC');
}

function formatGpCode(gp) {
  if (!gp) return '—';
  if (gp.startsWith('B:')) return `Btn ${gp.slice(2)}`;
  if (gp.startsWith('A:')) return `Axis ${gp.slice(2)}`;
  return gp;
}

function matchPlayerKeyAction(playerKey, code) {
  const cfg = keybinds[playerKey];
  if (!cfg || !code) return null;
  for (const act of BIND_ACTIONS) {
    if (cfg.bindings[act.id]?.key === code) return act.id;
  }
  return null;
}

function getConnectedGamepads() {
  if (typeof navigator.getGamepads !== 'function') return [];
  const raw = navigator.getGamepads() || [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] && raw[i].connected) out.push(raw[i]);
  }
  return out;
}

function readGamepadActiveTokens(gp) {
  const tokens = new Set();
  if (!gp) return tokens;
  if (gp.buttons) {
    for (let i = 0; i < gp.buttons.length; i++) {
      const b = gp.buttons[i];
      if (b && (b.pressed || b.value > 0.5)) tokens.add(`B:${i}`);
    }
  }
  if (gp.axes) {
    for (let i = 0; i < gp.axes.length; i++) {
      const v = gp.axes[i];
      if (v < -0.55) tokens.add(`A:${i}-`);
      else if (v > 0.55) tokens.add(`A:${i}+`);
    }
  }
  return tokens;
}

function renderPadSelects() {
  const pads = getConnectedGamepads();
  for (const p of ['p1', 'p2']) {
    const sel = $(`bcx-pad-sel-${p}`);
    if (!sel) continue;
    sel.textContent = '';
    const optNone = document.createElement('option');
    optNone.value = '-1';
    optNone.textContent = 'Keyboard Only';
    sel.appendChild(optNone);
    for (let idx = 0; idx < 4; idx++) {
      const found = pads.find((g) => g.index === idx);
      const opt = document.createElement('option');
      opt.value = String(idx);
      const shortName = found ? found.id.replace(/\s*\(.*?\)\s*/g, '').slice(0, 22) : 'Not connected';
      opt.textContent = `Pad #${idx + 1}: ${shortName}`;
      sel.appendChild(opt);
    }
    sel.value = String(keybinds[p].padIndex);
  }

  const statusEl = $('bcx-gp-status');
  if (statusEl) {
    if (pads.length === 0) {
      statusEl.textContent = '🎮 No USB / Bluetooth controller awake yet — plug in or press any button on your NES pad.';
    } else {
      const names = pads.map((g) => `#${g.index + 1} ${g.id.replace(/\s*\(.*?\)\s*/g, '').slice(0, 28)}`).join(' · ');
      statusEl.textContent = `🎮 ${pads.length} controller${pads.length === 1 ? '' : 's'} ready: ${names}`;
    }
  }
}

function renderBindLists() {
  for (const p of ['p1', 'p2']) {
    const host = $(`bcx-bind-list-${p}`);
    if (!host) continue;
    host.textContent = '';
    BIND_ACTIONS.forEach((act, idx) => {
      const b = keybinds[p].bindings[act.id];
      const isRowListening = bindCapture && bindCapture.player === p && bindCapture.actionIdx === idx;
      const row = document.createElement('div');
      row.className = 'bcx-bind-row' + (isRowListening ? ' is-listening' : '');

      const lbl = document.createElement('div');
      lbl.className = 'bcx-bind-lbl';
      lbl.textContent = act.label;
      const sub = document.createElement('span');
      sub.className = 'bcx-bind-sub';
      sub.textContent = act.hint;
      lbl.appendChild(sub);

      const btns = document.createElement('div');
      btns.className = 'bcx-bind-btns';

      const kBtn = document.createElement('button');
      kBtn.type = 'button';
      kBtn.className = 'bcx-bind-chip' + (isRowListening && bindCapture.mode !== 'gp' ? ' is-listening' : '');
      kBtn.textContent = isRowListening && bindCapture.mode === 'key' ? 'PRESS…' : `⌨ ${formatKeyCode(b.key)}`;
      kBtn.title = 'Click to bind Keyboard key';
      kBtn.addEventListener('click', () => startBindCapture(p, idx, 'key', false));

      const gBtn = document.createElement('button');
      gBtn.type = 'button';
      gBtn.className = 'bcx-bind-chip is-gp' + (isRowListening && bindCapture.mode !== 'key' ? ' is-listening' : '');
      gBtn.textContent = isRowListening && bindCapture.mode === 'gp' ? 'PRESS…' : `🎮 ${formatGpCode(b.gp)}`;
      gBtn.title = 'Click to bind USB / Bluetooth NES button or D-Pad';
      gBtn.addEventListener('click', () => startBindCapture(p, idx, 'gp', false));

      btns.appendChild(kBtn);
      btns.appendChild(gBtn);
      row.appendChild(lbl);
      row.appendChild(btns);
      host.appendChild(row);
    });
  }

  const promptEl = $('bcx-keys-prompt');
  if (promptEl) {
    if (bindCapture) {
      const act = BIND_ACTIONS[bindCapture.actionIdx];
      const who = bindCapture.player === 'p1' ? 'PLAYER 1' : 'PLAYER 2';
      const what = bindCapture.mode === 'key' ? 'a KEYBOARD key'
        : (bindCapture.mode === 'gp' ? 'an NES CONTROLLER button or D-Pad direction' : 'a KEY or NES CONTROLLER button/D-Pad');
      promptEl.textContent = `Listening for ${who} → ${act.label}: press ${what} now (Esc cancels)`;
      promptEl.hidden = false;
    } else {
      promptEl.hidden = true;
    }
  }
}

function startBindCapture(player, actionIdx, mode, wizard) {
  bindCapture = { player, actionIdx, mode, wizard };
  renderBindLists();
}

function cancelBindCapture() {
  bindCapture = null;
  renderBindLists();
}

function advanceBindCapture() {
  if (!bindCapture) return;
  if (bindCapture.wizard && bindCapture.actionIdx + 1 < BIND_ACTIONS.length) {
    bindCapture.actionIdx += 1;
  } else {
    bindCapture = null;
  }
  saveKeybinds();
  renderPadSelects();
  renderBindLists();
}

function applyCapturedKey(code) {
  if (!bindCapture || bindCapture.mode === 'gp') return;
  const act = BIND_ACTIONS[bindCapture.actionIdx];
  keybinds[bindCapture.player].bindings[act.id].key = code;
  advanceBindCapture();
}

function applyCapturedGamepad(padIndex, token) {
  if (!bindCapture || bindCapture.mode === 'key') return;
  const act = BIND_ACTIONS[bindCapture.actionIdx];
  keybinds[bindCapture.player].bindings[act.id].gp = token;
  if (keybinds[bindCapture.player].padIndex < 0 || bindCapture.wizard) {
    keybinds[bindCapture.player].padIndex = padIndex;
  }
  advanceBindCapture();
}

function pollGamepads() {
  const pads = getConnectedGamepads();
  const keysOpen = $('bcx-keys-modal') && !$('bcx-keys-modal').hidden;
  if (keysOpen) {
    const sig = pads.map((g) => `${g.index}:${g.id}`).join('|');
    if (sig !== lastGpStatusSig) {
      lastGpStatusSig = sig;
      renderPadSelects();
    }
  }

  for (const gp of pads) {
    const curr = readGamepadActiveTokens(gp);
    const prev = prevGamepadTokens.get(gp.index) || new Set();

    // Newly pressed tokens
    for (const tok of curr) {
      if (!prev.has(tok)) {
        if (keysOpen && bindCapture) {
          applyCapturedGamepad(gp.index, tok);
        } else if (mpHostOpen && !keysOpen) {
          dispatchGamepadTokenToPlayer('p1', 1, gp.index, tok, true);
          dispatchGamepadTokenToPlayer('p2', 2, gp.index, tok, true);
        } else if (!keysOpen && $('bcx-users-modal').hidden && $('bcx-settings-modal').hidden && $('bcx-slot-modal').hidden && $('bcx-loot-modal').hidden) {
          dispatchGamepadTokenSingle(gp.index, tok, true);
        }
      }
    }
    // Newly released tokens (for Straight Key hold-release)
    for (const tok of prev) {
      if (!curr.has(tok)) {
        if (mpHostOpen && !keysOpen) {
          dispatchGamepadTokenToPlayer('p1', 1, gp.index, tok, false);
          dispatchGamepadTokenToPlayer('p2', 2, gp.index, tok, false);
        } else if (!keysOpen) {
          dispatchGamepadTokenSingle(gp.index, tok, false);
        }
      }
    }
    prevGamepadTokens.set(gp.index, curr);
  }
}

function dispatchGamepadTokenSingle(padIndex, token, isDown) {
  const cfg = keybinds.p1;
  if (!cfg || cfg.padIndex < 0) return;
  if (cfg.padIndex !== padIndex) return;
  for (const act of BIND_ACTIONS) {
    if (cfg.bindings[act.id]?.gp === token) {
      performGameAction(act.id, isDown);
      return;
    }
  }
}

function dispatchGamepadTokenToPlayer(playerKey, slot, padIndex, token, isDown) {
  const cfg = keybinds[playerKey];
  if (!cfg || cfg.padIndex < 0 || cfg.padIndex !== padIndex) return;
  for (const act of BIND_ACTIONS) {
    if (cfg.bindings[act.id]?.gp === token) {
      sendMpInput(slot, act.id, isDown);
      return;
    }
  }
}

let mpSetupMode = 0;
let keysModalPurpose = 'keys'; // 'keys' | '2p'

function openKeysModal(purpose = 'keys') {
  // Never allow changing keys while an active 2P split-screen match is running
  if (IS_MP_CHILD || mpHostOpen) return;
  if (purpose === '2p' && !isWideScreen()) return;
  keysModalPurpose = purpose;
  if (isSkyStrikeMode()) { if (skyStrike.state.phase === PHASE_PLAYING) { skyStrike.setPaused(true); persistWasmSave(); } }
  else if (W && W.bcw_phase() === PHASE_PLAYING) { W.bcw_set_paused(1); persistWasmSave(); }
  $('bcx-settings-modal').hidden = true;
  bindCapture = null;
  lastGpStatusSig = '';

  const is2p = purpose === '2p';
  const titleEl = $('bcx-keys-title');
  if (titleEl) titleEl.textContent = is2p ? '👥 2P MATCH SETUP · PROFILES & KEYS' : '🎮 CONFIG KEYS';
  if ($('bcx-keys-col-p2')) $('bcx-keys-col-p2').hidden = !is2p;
  if ($('bcx-keys-cols')) $('bcx-keys-cols').classList.toggle('is-single', !is2p);
  if ($('bcx-mp-setup-mode')) $('bcx-mp-setup-mode').hidden = !is2p;
  if ($('bcx-mp-launch-btn')) $('bcx-mp-launch-btn').hidden = !is2p;
  if ($('bcx-keys-done')) $('bcx-keys-done').hidden = is2p;
  document.querySelectorAll('.bcx-mp-only-ctrl').forEach((el) => { el.hidden = !is2p; });

  if (is2p) {
    mpSetupMode = W ? W.bcw_game_mode() : 0;
    document.querySelectorAll('.bcx-mp-mode-btn').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.mpMode) === mpSetupMode);
    });
    populateMpUserSelects();
  }

  renderPadSelects();
  renderBindLists();
  $('bcx-keys-modal').hidden = false;
}

function closeKeysModal() {
  bindCapture = null;
  saveKeybinds();
  keysModalPurpose = 'keys';
  $('bcx-keys-modal').hidden = true;
  if (!mpHostOpen) {
    if (isSkyStrikeMode()) {
      if (skyStrike.state.phase === PHASE_PAUSED) { skyStrike.setPaused(false); startMusicLoop(); }
    } else if (W && W.bcw_phase() === PHASE_PAUSED) {
      W.bcw_set_paused(0);
      startMusicLoop();
    }
  }
  syncHudAndKeys();
}

function wireKeyConfigEvents() {
  const openActiveKeysModal = () => {
    if (isSkyStrikeMode()) openSkyKeysModal();
    else openKeysModal('keys');
  };
  $('bcx-keys-btn')?.addEventListener('click', openActiveKeysModal);
  $('bcx-ov-keys-btn')?.addEventListener('click', openActiveKeysModal);
  $('bcx-set-keys-btn')?.addEventListener('click', openActiveKeysModal);
  $('bcx-morse-kb-cfg')?.addEventListener('click', openActiveKeysModal);
  $('bcx-sky-keys-close')?.addEventListener('click', closeSkyKeysModal);
  $('bcx-sky-keys-done')?.addEventListener('click', closeSkyKeysModal);
  $('bcx-sky-keys-reset')?.addEventListener('click', () => {
    skyKeys = defaultSkyKeys();
    skyBindCapture = null;
    saveSkyKeys();
    renderSkyBindList();
    syncHudAndKeys();
  });
  $('bcx-sky-keys-general')?.addEventListener('click', () => {
    skyBindCapture = null;
    if ($('bcx-sky-keys-modal')) $('bcx-sky-keys-modal').hidden = true;
    openKeysModal('keys');
  });
  document.querySelectorAll('.bcx-mp-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      mpSetupMode = Number(btn.dataset.mpMode) || 0;
      document.querySelectorAll('.bcx-mp-mode-btn').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.mpMode) === mpSetupMode);
      });
    });
  });
  $('bcx-mp-launch-btn')?.addEventListener('click', () => {
    bindCapture = null;
    saveKeybinds();
    $('bcx-keys-modal').hidden = true;
    keysModalPurpose = 'keys';
    launchMultiplayerMatch();
  });
  $('bcx-keys-close')?.addEventListener('click', closeKeysModal);
  $('bcx-keys-done')?.addEventListener('click', closeKeysModal);
  $('bcx-keys-reset')?.addEventListener('click', () => {
    keybinds = defaultKeybinds();
    bindCapture = null;
    saveKeybinds();
    renderPadSelects();
    renderBindLists();
  });
  $('bcx-wizard-p1')?.addEventListener('click', () => startBindCapture('p1', 0, 'any', true));
  $('bcx-wizard-p2')?.addEventListener('click', () => startBindCapture('p2', 0, 'any', true));
  for (const p of ['p1', 'p2']) {
    $(`bcx-pad-sel-${p}`)?.addEventListener('change', (e) => {
      keybinds[p].padIndex = Number(e.target.value);
      saveKeybinds();
    });
  }
  window.addEventListener('gamepadconnected', () => {
    if ($('bcx-keys-modal') && !$('bcx-keys-modal').hidden) renderPadSelects();
  });
  window.addEventListener('gamepaddisconnected', () => {
    if ($('bcx-keys-modal') && !$('bcx-keys-modal').hidden) renderPadSelects();
  });
}

/* ---------- 4. 2-Player Split-Screen Host (Wide Screens >= 760px Only) ---------- */
let mpHostOpen = false;

function mpTargetOrigin() {
  return (window.location.origin && window.location.origin !== 'null') ? window.location.origin : '*';
}

function isWideScreen() {
  return window.innerWidth >= 760;
}

function populateMpUserSelects() {
  const users = listSavedUsers();
  const s1 = $('bcx-mp-user-1');
  const s2 = $('bcx-mp-user-2');
  if (!s1 || !s2) return;
  const prev1 = s1.value || activePlayerName || '';
  const prev2 = s2.value || (users.find((u) => u && u.toLowerCase() !== prev1.toLowerCase()) || '');
  for (const [sel, chosen] of [[s1, prev1], [s2, prev2]]) {
    sel.textContent = '';
    for (const u of users) {
      const opt = document.createElement('option');
      opt.value = u;
      opt.textContent = u || 'Guest';
      sel.appendChild(opt);
    }
    sel.value = users.includes(chosen) ? chosen : '';
  }
}

function sendMpMessage(slot, payload) {
  const frame = $(slot === 1 ? 'bcx-mp-frame-1' : 'bcx-mp-frame-2');
  if (frame && frame.contentWindow) {
    frame.contentWindow.postMessage(payload, mpTargetOrigin());
  }
}

function sendMpInput(slot, action, down) {
  sendMpMessage(slot, { type: 'bcx-input', action, down });
}

function routeMultiplayerKey(code, down) {
  let matched = false;
  const a1 = matchPlayerKeyAction('p1', code);
  if (a1) { sendMpInput(1, a1, down); matched = true; }
  const a2 = matchPlayerKeyAction('p2', code);
  if (a2) { sendMpInput(2, a2, down); matched = true; }
  return matched;
}

function openMultiplayer() {
  openKeysModal('2p');
}

function launchMultiplayerMatch() {
  if (IS_MP_CHILD || !isWideScreen()) return;
  if (W) {
    if (W.bcw_phase() === PHASE_PLAYING) W.bcw_set_paused(1);
    persistWasmSave();
  }
  stopMusicLoop();
  const u1 = $('bcx-mp-user-1')?.value || '';
  const u2 = $('bcx-mp-user-2')?.value || '';
  if ($('bcx-mp-p1-name')) $('bcx-mp-p1-name').textContent = u1 || 'Guest';
  if ($('bcx-mp-p2-name')) $('bcx-mp-p2-name').textContent = u2 || 'Guest';
  const fmtHint = (p) => {
    const b = keybinds[p]?.bindings;
    if (!b) return '';
    return `${formatKeyCode(b.dit?.key)}/${formatKeyCode(b.dah?.key)}/${formatKeyCode(b.submit?.key)}`;
  };
  if ($('bcx-mp-p1-keys')) $('bcx-mp-p1-keys').textContent = fmtHint('p1');
  if ($('bcx-mp-p2-keys')) $('bcx-mp-p2-keys').textContent = fmtHint('p2');
  if ($('bcx-mp-title')) $('bcx-mp-title').textContent = `2P · ${MODE_LABELS[mpSetupMode] || 'BITS CRUSH'}`;
  const mkUrl = (slot, user) => {
    const u = new URL(window.location.href);
    u.searchParams.set('mp', '1');
    u.searchParams.set('slot', String(slot));
    u.searchParams.set('user', user);
    u.searchParams.set('mode', String(mpSetupMode));
    u.searchParams.set('autostart', '1');
    return u.toString();
  };
  $('bcx-mp-host').hidden = false;
  mpHostOpen = true;
  $('bcx-mp-frame-1').src = mkUrl(1, u1);
  $('bcx-mp-frame-2').src = mkUrl(2, u2);
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  window.focus();
}

function closeMultiplayer() {
  mpHostOpen = false;
  $('bcx-mp-host').hidden = true;
  $('bcx-mp-frame-1').src = 'about:blank';
  $('bcx-mp-frame-2').src = 'about:blank';
  if (W) {
    hydrateSaveIntoWasm(activePlayerName);
    renderPassivesUI();
    syncHudAndKeys();
  }
}

function wireMultiplayerEvents() {
  $('bcx-mp-btn')?.addEventListener('click', openMultiplayer);
  $('bcx-ov-mp-btn')?.addEventListener('click', openMultiplayer);
  $('bcx-mp-exit-btn')?.addEventListener('click', closeMultiplayer);
  $('bcx-mp-start-both')?.addEventListener('click', () => {
    localMpMatchEnded = false;
    sendMpMessage(1, { type: 'bcx-start-run' });
    sendMpMessage(2, { type: 'bcx-start-run' });
  });
  $('bcx-mp-user-1')?.addEventListener('change', (e) => {
    sendMpMessage(1, { type: 'bcx-set-user', name: e.target.value });
  });
  $('bcx-mp-user-2')?.addEventListener('change', (e) => {
    sendMpMessage(2, { type: 'bcx-set-user', name: e.target.value });
  });

  window.addEventListener('resize', () => {
    if (mpHostOpen && !isWideScreen()) closeMultiplayer();
  });

  window.addEventListener('message', (e) => {
    const allowedOrigin = window.location.origin;
    if (allowedOrigin && allowedOrigin !== 'null' && e.origin !== allowedOrigin) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object') return;
    if (IS_MP_CHILD) {
      if (msg.type === 'bcx-input' && typeof msg.action === 'string') {
        performGameAction(msg.action, Boolean(msg.down));
      } else if (msg.type === 'bcx-set-user') {
        switchActiveUser(msg.name || '');
      } else if (msg.type === 'bcx-start-run' && W) {
        ensureAudio();
        clearOverlayOutcomeClasses();
        $('bcx-overlay').hidden = true;
        W.bcw_start_run();
        prevPhase = PHASE_PLAYING;
        prevTotalClears = 0;
        syncHudAndKeys();
        requestAnimationFrame(resizeStage);
      } else if (msg.type === 'bcx-mp-result' && W) {
        if (W.bcw_phase() === PHASE_PLAYING) {
          W.bcw_set_paused(1);
        }
        const myScore = W.bcw_score();
        const oppScore = Number(msg.opponentScore || 0);
        showGameOverModal({
          outcome: msg.outcome === 'win' ? 'win' : 'loss',
          opponentName: msg.opponentName || `P${MP_SLOT === 1 ? 2 : 1}`,
          standingsText: `${myScore.toLocaleString()} vs ${oppScore.toLocaleString()}`,
          isOnline: false,
        });
      }
    } else if (mpHostOpen && msg.type === 'bcx-child-ko') {
      if (!localMpMatchEnded) {
        localMpMatchEnded = true;
        const winnerSlot = msg.slot === 1 ? 2 : 1;
        sendMpMessage(winnerSlot, {
          type: 'bcx-mp-result',
          outcome: 'win',
          opponentName: msg.name || `P${msg.slot}`,
          opponentScore: msg.score || 0,
        });
      }
    } else if (mpHostOpen && msg.type === 'bcx-child-key' && $('bcx-keys-modal').hidden) {
      if (msg.code === 'Escape' && msg.down) {
        closeMultiplayer();
        return;
      }
      routeMultiplayerKey(msg.code, Boolean(msg.down));
    }
  });
}


/* ============================================================================
 * DETERMINISTIC 10ms FIXED-TICK REPLAY RECORDER, PLAYBACK & GO SERVER HOOKS
 * ============================================================================ */
const FIXED_TICK_MS = 10;
const BEST_REPLAYS_KEY = 'burnout_bits_crush_best_replays_v1';
const REPLAY_OP_MAP = {
  bcw_morse_tap: 1,
  bcw_morse_key_down: 2,
  bcw_morse_key_up: 3,
  bcw_morse_commit: 4,
  bcw_type_bit: 5,
  bcw_flip_bit: 6,
  bcw_submit_encoder: 7,
  bcw_backspace: 8,
  bcw_tab_nibble: 9,
  bcw_esc_delete_nibble: 10,
  bcw_clear_reg: 11,
  bcw_use_powerup: 12,
  bcw_shift_select: 13,
  bcw_shift_slide: 14,
  bcw_shift_fuse: 15,
  bcw_morse_rx_guess: 16,
  bcw_morse_rx_replay: 17,
};

let W_RAW = null;
let currentRunSeed = 0x51F15EED;
let simAccumMs = 0;
let simTick = 0;
let activeRecording = null; // ReplayV1 object while recording
let replayPlayback = null;  // { data, evIdx } while playing back a replay
let serverRunToken = null;  // { run_id, seed, mode, sig } if Go server issued one

function createRecordingWasmProxy(raw) {
  // WebAssembly.Instance.exports has non-writable, non-configurable properties,
  // so wrapping it directly in a JS Proxy violates the Proxy get-trap invariant.
  const out = {};
  for (const prop of Object.keys(raw)) {
    const val = raw[prop];
    if (typeof val !== 'function') {
      out[prop] = val;
      continue;
    }
    if (prop === 'bcw_start_run') {
      out[prop] = (...args) => {
        if (!replayPlayback) {
          beginReplayRecording();
        }
        const res = val.apply(raw, args);
        if (!replayPlayback) {
          applyActivePowerupsToWasm();
        }
        return res;
      };
      continue;
    }
    const op = REPLAY_OP_MAP[prop];
    if (op) {
      out[prop] = (...args) => {
        // Block live user inputs while watching a replay
        if (replayPlayback) return 0;
        if (activeRecording && raw.bcw_phase() === PHASE_PLAYING) {
          const arg = prop === 'bcw_shift_slide'
            ? (Number(args[1]) || 0)
            : (args.length > 0 ? (Number(args[0]) | 0) : 0);
          const ev = arg ? { t: simTick, o: op, a: arg } : { t: simTick, o: op };
          activeRecording.events.push(ev);
        }
        const res = val.apply(raw, args);
        if (prop === 'bcw_use_powerup' && res && !replayPlayback) {
          notifyServerPowerupUsed(Number(args[0]) & 3);
        }
        return res;
      };
      continue;
    }
    out[prop] = val;
  }
  return out;
}

function beginReplayRecording() {
  if (!W_RAW) return;
  simAccumMs = 0;
  simTick = 0;
  const mode = W_RAW.bcw_game_mode();
  activeRecording = {
    v: 1,
    tick_ms: FIXED_TICK_MS,
    seed: currentRunSeed >>> 0,
    field_h: Math.round(fieldH),
    mode,
    morse_speed: W_RAW.bcw_morse_speed(),
    itu_strict: W_RAW.bcw_itu_strict(),
    key_mode: W_RAW.bcw_morse_key_mode(),
    total_ticks: 0,
    player_name: activePlayerName || 'Guest',
    events: [],
  };
  // Opportunistically request a signed run token from same-origin Go server if running
  const apiBase = getServerBaseUrl();
  if (!IS_MP_CHILD && apiBase) {
    fetch(`${apiBase}/api/runs/start`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((tok) => {
        if (tok && tok.run_id && tok.seed) serverRunToken = tok;
      })
      .catch(() => {});
  }
}

function loadBestReplaysMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(BEST_REPLAYS_KEY) || '{}');
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return {};
}

function finalizeReplayRecording() {
  if (!activeRecording || !W_RAW) return;
  activeRecording.total_ticks = simTick;
  const finalScore = W_RAW.bcw_score();
  const modeKey = String(activeRecording.mode);
  const rec = activeRecording;
  activeRecording = null;

  if (finalScore > 0 && rec.events.length > 0) {
    try {
      const map = loadBestReplaysMap();
      const prev = map[modeKey];
      if (!prev || finalScore >= (prev.score || 0)) {
        map[modeKey] = { score: finalScore, replay: rec };
        localStorage.setItem(BEST_REPLAYS_KEY, JSON.stringify(map));
      }
    } catch {}
    if (serverRunToken && serverRunToken.seed === rec.seed && serverRunToken.mode === rec.mode) {
      const tok = serverRunToken;
      serverRunToken = null;
      const apiBaseSub = getServerBaseUrl();
      if (apiBaseSub) {
        lastVerifiedRunSubmitted = true;
        fetch(`${apiBaseSub}/api/runs/submit`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            run_id: tok.run_id,
            sig: tok.sig,
            player_name: activePlayerName || 'Guest',
            replay: rec,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data && data.economy) applyServerEconomy(data.economy, true);
          })
          .catch(() => {});
      }
    }
  }
  syncBestReplayButton();
}

function syncBestReplayButton() {
  const btn = $('bcx-replay-btn');
  if (!btn || !W_RAW) return;
  const modeKey = String(W_RAW.bcw_game_mode());
  const map = loadBestReplaysMap();
  const best = map[modeKey];
  if (best && best.replay && Array.isArray(best.replay.events) && best.replay.events.length > 0 && !IS_MP_CHILD) {
    btn.hidden = false;
    btn.textContent = `🎬 REPLAY BEST (${Number(best.score || 0).toLocaleString()})`;
  } else {
    btn.hidden = true;
  }
}

function dispatchPlaybackEvent(ev) {
  if (!W_RAW) return;
  const arg = ev.a | 0;
  switch (ev.o) {
    case 1: W_RAW.bcw_morse_tap(arg & 1); break;
    case 2: cwKeyDown(); W_RAW.bcw_morse_key_down(); break;
    case 3: cwKeyUp(); W_RAW.bcw_morse_key_up(); break;
    case 4: W_RAW.bcw_morse_commit(); break;
    case 5: W_RAW.bcw_type_bit(arg & 1); break;
    case 6: W_RAW.bcw_flip_bit(arg & 7); break;
    case 7: W_RAW.bcw_submit_encoder(); break;
    case 8: W_RAW.bcw_backspace(); break;
    case 9: W_RAW.bcw_tab_nibble(); break;
    case 10: W_RAW.bcw_esc_delete_nibble(); break;
    case 11: W_RAW.bcw_clear_reg(); break;
    case 12: W_RAW.bcw_use_powerup(arg & 3); break;
    case 13: W_RAW.bcw_shift_select(arg); break;
    case 14: W_RAW.bcw_shift_slide(W_RAW.bcw_shift_sel(), arg < 0 ? -1 : 1); break;
    case 15: W_RAW.bcw_shift_fuse(); break;
    case 16: W_RAW.bcw_morse_rx_guess(arg & 0xFF); break;
    case 17: W_RAW.bcw_morse_rx_replay(); break;
  }
}

function startReplayPlayback(replayData) {
  if (!W_RAW || !replayData || !Array.isArray(replayData.events)) return;
  persistWasmSave();
  ensureAudio();
  activeRecording = null;
  replayPlayback = { data: replayData, evIdx: 0 };
  simAccumMs = 0;
  simTick = 0;

  W_RAW.bcw_init(replayData.seed >>> 0);
  if (replayData.field_h) W_RAW.bcw_set_field_height(replayData.field_h);
  W_RAW.bcw_set_game_mode(replayData.mode % 5);
  W_RAW.bcw_set_morse_speed((replayData.morse_speed | 0) % 3);
  W_RAW.bcw_set_itu_strict(replayData.itu_strict ? 1 : 0);
  while (W_RAW.bcw_morse_key_mode() !== ((replayData.key_mode | 0) % 4)) {
    W_RAW.bcw_toggle_morse_key_mode();
  }
  W_RAW.bcw_start_run();
  $('bcx-overlay').hidden = true;
  if ($('bcx-replay-banner')) $('bcx-replay-banner').hidden = false;
  prevPhase = PHASE_PLAYING;
  syncHudAndKeys();
}

function stopReplayPlayback() {
  if (!replayPlayback) return;
  replayPlayback = null;
  cwKeyUp();
  if ($('bcx-replay-banner')) $('bcx-replay-banner').hidden = true;
  if (W_RAW) {
    W_RAW.bcw_init(currentRunSeed >>> 0);
    hydrateSaveIntoWasm(activePlayerName);
    resizeStage();
    renderPassivesUI();
    syncHudAndKeys();
    $('bcx-overlay').hidden = false;
  }
}

function stepSimulationFixed(frameDtMs) {
  if (!W_RAW) return;
  const phaseBefore = W_RAW.bcw_phase();
  if (phaseBefore !== PHASE_PLAYING) {
    W_RAW.bcw_step(frameDtMs);
    return;
  }

  simAccumMs += frameDtMs;
  let steps = 0;
  while (simAccumMs >= FIXED_TICK_MS && steps < 10) {
    if (replayPlayback) {
      const evs = replayPlayback.data.events;
      while (replayPlayback.evIdx < evs.length && evs[replayPlayback.evIdx].t <= simTick) {
        dispatchPlaybackEvent(evs[replayPlayback.evIdx]);
        replayPlayback.evIdx++;
      }
    }
    W_RAW.bcw_step(FIXED_TICK_MS);
    simTick++;
    simAccumMs -= FIXED_TICK_MS;
    steps++;

    if (replayPlayback && simTick >= replayPlayback.data.total_ticks) {
      stopReplayPlayback();
      return;
    }
    if (!replayPlayback && W_RAW.bcw_phase() === PHASE_OVER && activeRecording) {
      finalizeReplayRecording();
      notifyOnlineMatchFinish();
      return;
    }
  }

  if (replayPlayback && $('bcx-replay-label')) {
    const curSec = Math.floor((simTick * FIXED_TICK_MS) / 1000);
    const totSec = Math.floor((replayPlayback.data.total_ticks * FIXED_TICK_MS) / 1000);
    const fmt = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    const who = replayPlayback.data.player_name || 'Best';
    $('bcx-replay-label').textContent = `🎬 REPLAY · ${who} · ${fmt(curSec)} / ${fmt(totSec)}`;
  }
}

function wireReplayEvents() {
  $('bcx-replay-btn')?.addEventListener('click', () => {
    if (!W_RAW) return;
    const best = loadBestReplaysMap()[String(W_RAW.bcw_game_mode())];
    if (best && best.replay) startReplayPlayback(best.replay);
  });
  $('bcx-replay-stop')?.addEventListener('click', stopReplayPlayback);
  document.querySelectorAll('.bcx-mode-tab').forEach((btn) => {
    btn.addEventListener('click', () => setTimeout(syncBestReplayButton, 0));
  });
  setTimeout(syncBestReplayButton, 250);
}


/* ============================================================================
 * ONLINE MULTIPLAYER WEBSOCKET LOBBY (CORS-ENABLED, PURE RACE & VERSUS)
 * ============================================================================ */
const SERVER_URL_KEY = 'burnout_bits_crush_server_url_v1';

let lobbyWS = null;
let lobbyPlayerId = '';
let lobbyRoom = null;
let onlineMatchActive = false;
let onlineRules = 'race';
let onlineKingId = '';
let onlineTargetMode = 'king'; // 'king' | 'counter' | 'ko'
let onlineMyTargetId = '';
let onlineMyCrownSec = 0;
let onlineLastCrownTickMs = 0;
let onlineRivals = new Map(); // player_id -> state
const incomingThreats = []; // { fromId, fromName, kind, power, parry, startMs, fireMs }
const jammerTags = new Map(); // pktId -> { fromId, fromName, kind, power }
const combatBeams = []; // { x0, y0, x1, y1, color, life, maxLife, label }
let combatBannerText = '';
let combatBannerColor = '#22d3ee';
let combatBannerUntil = 0;
let onlineAlertText = '';
let onlineAlertUntil = 0;
let lastOnlineSyncMs = 0;
let lastAttackCombo = 0;
let lastAttackBosses = 0;

function getServerBaseUrl() {
  const qp = MP_PARAMS.get('server');
  if (qp) return qp.replace(/\/+$/, '');
  try {
    const saved = (localStorage.getItem(SERVER_URL_KEY) || '').trim().replace(/\/+$/, '');
    if (saved && !/github\.io/i.test(saved)) return saved;
    if (saved && /github\.io/i.test(saved)) localStorage.removeItem(SERVER_URL_KEY);
  } catch {}
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    if (window.location.host !== 'appassets.androidplatform.net' && !/github\.io$/i.test(window.location.hostname)) {
      return window.location.origin;
    }
  }
  return 'https://bitcrush.dingbat.app';
}

function toWebSocketUrl(httpBase) {
  if (!httpBase) return '';
  if (httpBase.startsWith('ws://') || httpBase.startsWith('wss://')) return `${httpBase.replace(/\/+$/, '')}/ws/lobby`;
  if (httpBase.startsWith('https://')) return `wss://${httpBase.slice(8).replace(/\/+$/, '')}/ws/lobby`;
  if (httpBase.startsWith('http://')) return `ws://${httpBase.slice(7).replace(/\/+$/, '')}/ws/lobby`;
  return `wss://${httpBase.replace(/\/+$/, '')}/ws/lobby`;
}

function setLobbyMsg(text, isErr = false) {
  const el = $('bcx-lobby-msg');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('is-err', isErr);
}

function setLobbyDot(connected) {
  const dot = $('bcx-lobby-dot');
  if (dot) dot.textContent = connected ? '🟢' : '⚪';
}

function sendLobby(payload) {
  if (lobbyWS && lobbyWS.readyState === WebSocket.OPEN) {
    lobbyWS.send(JSON.stringify(payload));
    return true;
  }
  setLobbyMsg('Not connected to server — enter your Go server URL and click Connect.', true);
  return false;
}

const voiceChat = createVoiceChatController({ sendSignal: sendLobby, onStatusChange: setLobbyMsg });

function connectLobby(explicitUrl) {
  const base = (explicitUrl != null ? explicitUrl : ($('bcx-lobby-server')?.value || '')).trim().replace(/\/+$/, '') || getServerBaseUrl();
  if (!base) {
    setLobbyMsg('Enter your Go server URL (e.g. https://your-host:8095) and click Connect.', true);
    return;
  }
  try { localStorage.setItem(SERVER_URL_KEY, base); } catch {}
  if ($('bcx-lobby-server')) $('bcx-lobby-server').value = base;

  if (lobbyWS) {
    try { lobbyWS.close(); } catch {}
    lobbyWS = null;
  }
  const wsUrl = toWebSocketUrl(base);
  setLobbyMsg(`Connecting to ${wsUrl}…`);
  setLobbyDot(false);

  const ws = new WebSocket(wsUrl);
  lobbyWS = ws;

  ws.addEventListener('open', () => {
    setLobbyDot(true);
    setLobbyMsg('Connected! Create a room or join a 4-letter code.');
    sendLobby({ type: 'list_rooms' });
  });

  ws.addEventListener('close', () => {
    if (lobbyWS === ws) lobbyWS = null;
    setLobbyDot(false);
    lobbyRoom = null;
    voiceChat.reset();
    renderLobbyView();
    setLobbyMsg('Disconnected from lobby server.', true);
  });

  ws.addEventListener('error', () => {
    setLobbyDot(false);
    setLobbyMsg(`Could not reach ${wsUrl}. Make sure the Go server is running.`, true);
  });

  ws.addEventListener('message', (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    handleLobbyMessage(msg);
  });
}

function handleLobbyMessage(msg) {
  switch (msg.type) {
    case 'welcome':
      lobbyPlayerId = msg.player_id || '';
      voiceChat.onWelcome(lobbyPlayerId, Boolean(msg.authenticated));
      renderOpenRooms(msg.rooms || []);
      renderLobbyView();
      break;
    case 'rooms_list':
      renderOpenRooms(msg.rooms || []);
      break;
    case 'room_state':
      lobbyRoom = msg.room || null;
      if ($('bcx-room-standings')) $('bcx-room-standings').hidden = true;
      voiceChat.onRoomState(lobbyRoom);
      renderLobbyView();
      break;
    case 'voice_status':
      voiceChat.onVoiceStatus(msg);
      break;
    case 'voice_signal':
      voiceChat.onVoiceSignal(msg);
      break;
    case 'left':
      lobbyRoom = null;
      onlineMatchActive = false;
      skyStrike.setMultiplayer({ enabled: false, isHost: true, selfId: '' });
      voiceChat.reset();
      if ($('bcx-rival-bar')) $('bcx-rival-bar').hidden = true;
      renderOpenRooms(msg.rooms || []);
      renderLobbyView();
      break;
    case 'error':
      setLobbyMsg(msg.message || 'Lobby error', true);
      break;
    case 'match_start':
      lobbyRoom = msg.room || lobbyRoom;
      startOnlineMatch(msg.seed >>> 0, msg.mode | 0, msg.rules || 'race');
      break;
    case 'sky_sync':
      if (onlineMatchActive && isSkyStrikeMode()) {
        skyStrike.handleSkySync(msg);
      }
      break;
    case 'rival_state':
      if (msg.king_id) onlineKingId = msg.king_id;
      if (msg.player_id && msg.player_id !== lobbyPlayerId) {
        onlineRivals.set(msg.player_id, msg);
        renderRivalBar();
      }
      break;
    case 'crown_change':
      onlineKingId = msg.king_id || '';
      if (onlineMatchActive && onlineRules === 'koth') {
        const iAmKing = onlineKingId === lobbyPlayerId;
        combatBannerText = iAmKing ? '👑 YOU CLAIMED THE CROWN!' : `👑 ${msg.king_name || 'Rival'} TOOK THE CROWN!`;
        combatBannerColor = iAmKing ? '#facc15' : '#f97316';
        combatBannerUntil = performance.now() + 2400;
        renderRivalBar();
      }
      break;
    case 'incoming_attack':
      if (onlineMatchActive && (onlineRules === 'versus' || onlineRules === 'koth') && (isSkyStrikeMode() ? skyStrike.state.phase === PHASE_PLAYING : (W_RAW && W_RAW.bcw_phase() === PHASE_PLAYING))) {
        const nowMs = performance.now();
        const power = Math.max(1, Math.min(3, msg.power | 0));
        incomingThreats.push({
          fromId: msg.from_id || '',
          fromName: msg.from || 'Rival',
          kind: msg.kind || 'SURGE',
          power,
          parry: Boolean(msg.parry),
          startMs: nowMs,
          fireMs: nowMs + 1600,
        });
        onlineAlertText = `⚠️ ${msg.from || 'Rival'}: ${msg.kind || 'SURGE'}!`;
        onlineAlertUntil = nowMs + 2200;
        renderRivalBar();
      }
      break;
    case 'match_over': {
      const wasActive = onlineMatchActive;
      onlineMatchActive = false;
      lobbyRoom = msg.room || lobbyRoom;
      if ($('bcx-rival-bar')) $('bcx-rival-bar').hidden = true;
      const standings = Array.isArray(msg.standings) ? msg.standings : [];
      let standingsSummary = '';
      if (standings.length) {
        const lines = standings.map((p, idx) => `${idx === 0 ? '🏆' : `#${idx + 1}`} ${p.name}: ${Number(p.score || 0).toLocaleString()}`);
        standingsSummary = lines.join(' · ');
        if ($('bcx-room-standings')) {
          $('bcx-room-standings').textContent = `MATCH RESULTS · ${lines.join('   |   ')}`;
          $('bcx-room-standings').hidden = false;
        }
      }
      renderLobbyView();
      if (wasActive && W_RAW) {
        const curPhase = isSkyStrikeMode() ? skyStrike.state.phase : W_RAW.bcw_phase();
        const alreadyOver = curPhase === PHASE_OVER;
        if (!alreadyOver && curPhase === PHASE_PLAYING) {
          if (isSkyStrikeMode()) skyStrike.setPaused(true);
          else {
            W_RAW.bcw_set_paused(1);
            if (!replayPlayback && activeRecording) finalizeReplayRecording();
          }
        }
        const winnerId = msg.winner_id || (standings[0]?.id ?? '');
        const winnerName = msg.winner_name || (standings[0]?.name ?? '');
        const iWon = winnerId ? winnerId === lobbyPlayerId : !alreadyOver;
        const otherPlayer = standings.find((p) => p.id !== lobbyPlayerId);
        const oppName = iWon
          ? (msg.loser_name || otherPlayer?.name || 'your rival')
          : (winnerName || otherPlayer?.name || 'your rival');
        showGameOverModal({
          outcome: iWon ? 'win' : 'loss',
          opponentName: oppName,
          standingsText: standingsSummary,
          isOnline: true,
          reason: msg.reason || 'ko',
          skipRecord: alreadyOver,
        });
      } else {
        $('bcx-lobby-modal').hidden = false;
      }
      break;
    }
  }
}

function renderOpenRooms(rooms) {
  const host = $('bcx-lobby-rooms');
  if (!host) return;
  host.textContent = '';
  if (!rooms.length) {
    const empty = document.createElement('div');
    empty.className = 'bcx-lobby-msg';
    empty.textContent = 'No open rooms yet — create one and share the 4-letter code!';
    host.appendChild(empty);
    return;
  }
  for (const r of rooms) {
    const row = document.createElement('div');
    row.className = 'bcx-room-item';
    const info = document.createElement('span');
    const modeLbl = MODE_LABELS[r.mode] || 'BITS CRUSH';
    const ruleLbl = r.rules === 'coop' ? '🤝 Co-Op' : (r.rules === 'koth' ? '👑 KOTH' : (r.rules === 'versus' ? '⚔️ Versus' : '🏁 Race'));
    info.textContent = `${r.code} · ${r.host_name} · ${modeLbl} · ${ruleLbl} (${r.player_count}/8)`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bcx-pill bcx-pill-cyan';
    btn.textContent = 'Join';
    btn.addEventListener('click', () => {
      sendLobby({ type: 'join', code: r.code, name: activePlayerName || 'Guest' });
    });
    row.appendChild(info);
    row.appendChild(btn);
    host.appendChild(row);
  }
}

function renderLobbyView() {
  const browseEl = $('bcx-lobby-browse');
  const roomEl = $('bcx-lobby-room');
  if (!browseEl || !roomEl) return;
  if (!lobbyRoom) {
    browseEl.hidden = false;
    roomEl.hidden = true;
    return;
  }
  browseEl.hidden = true;
  roomEl.hidden = false;
  if ($('bcx-room-code')) $('bcx-room-code').textContent = lobbyRoom.code;
  if ($('bcx-room-meta')) {
    const m = MODE_LABELS[lobbyRoom.mode] || 'BITS CRUSH';
    const rl = lobbyRoom.mode === MODE_BIT_FACTORY ? '🤝 CO-OP FACTORY' : (lobbyRoom.rules === 'coop' ? '🤝 CO-OP SQUADRON' : (lobbyRoom.rules === 'koth' ? '👑 KING OF THE HILL' : (lobbyRoom.rules === 'versus' ? '⚔️ VERSUS' : '🏁 RACE')));
    $('bcx-room-meta').textContent = `${m} · ${rl}`;
  }
  const listEl = $('bcx-room-players');
  if (listEl) {
    listEl.textContent = '';
    const me = (lobbyRoom.players || []).find((p) => p.id === lobbyPlayerId);
    for (const p of (lobbyRoom.players || [])) {
      const row = document.createElement('div');
      row.className = 'bcx-room-player-row';
      const left = document.createElement('span');
      left.textContent = `${p.host ? '👑 ' : '👤 '}${p.name}${p.id === lobbyPlayerId ? ' (You)' : ''}`;
      const right = document.createElement('span');
      const vBadge = p.voice_allowed ? ' · 🎙️' : (p.voice_declined ? ' · 🔇' : '');
      right.textContent = (p.ready ? '✅ Ready' : '⏳ Waiting') + vBadge;
      row.appendChild(left);
      row.appendChild(right);
      listEl.appendChild(row);
    }
    if ($('bcx-room-start-btn')) {
      $('bcx-room-start-btn').hidden = !(me && me.host);
      $('bcx-room-start-btn').disabled = lobbyRoom.mode === MODE_BIT_FACTORY ? false : (lobbyRoom.players || []).length < 2;
    }
    if ($('bcx-room-ready-btn') && me) {
      $('bcx-room-ready-btn').textContent = me.ready ? '✓ Ready (Undo)' : '✓ Ready Up';
    }
  }
}

function startOnlineMatch(seed, mode, rules) {
  if (mode === MODE_BIT_FACTORY) {
    const code = lobbyRoom && lobbyRoom.code ? lobbyRoom.code : '';
    const me = lobbyRoom && (lobbyRoom.players || []).find((p) => p.id === lobbyPlayerId);
    const isHost = me && me.host ? '1' : '0';
    const nm = encodeURIComponent(activePlayerName || (me && me.name) || 'Builder');
    window.location.href = `bit_factory.html?v=20261229.431&room=${encodeURIComponent(code)}&name=${nm}&host=${isHost}`;
    return;
  }
  if (!W_RAW) return;
  onlineMatchActive = true;
  onlineRules = rules || 'race';
  onlineRivals.clear();
  incomingThreats.length = 0;
  jammerTags.clear();
  combatBeams.length = 0;
  onlineKingId = (lobbyRoom && lobbyRoom.king_id) ? lobbyRoom.king_id : (lobbyRoom?.players?.[0]?.id || '');
  onlineMyCrownSec = 0;
  onlineLastCrownTickMs = performance.now();
  onlineMyTargetId = '';
  onlineAlertText = '';
  combatBannerText = (onlineRules === 'koth') ? '👑 KING OF THE HILL — CLAIM THE CROWN!' : '';
  combatBannerColor = '#facc15';
  combatBannerUntil = performance.now() + 2400;
  lastAttackCombo = 0;
  lastAttackBosses = 0;
  for (const p of (lobbyRoom?.players || [])) {
    if (p.id !== lobbyPlayerId) {
      onlineRivals.set(p.id, { player_id: p.id, name: p.name, score: 0, shields: 3, max_shields: 3, combo: 0, heat: 0, crown_sec: 0, alive: true });
    }
  }
  currentRunSeed = seed >>> 0;
  currentUiMode = Math.max(0, Math.min(5, (mode | 0) % 6));
  W_RAW.bcw_init(currentRunSeed);
  hydrateSaveIntoWasm(activePlayerName);
  W_RAW.bcw_set_game_mode(currentUiMode === MODE_SKY_STRIKE ? MODE_MORSE : currentUiMode);
  resizeStage();
  clearOverlayOutcomeClasses();
  onlineOverlayReturnToLobby = false;
  $('bcx-lobby-modal').hidden = true;
  $('bcx-overlay').hidden = true;
  ensureAudio();
  const mePlayer = (lobbyRoom?.players || []).find((p) => p.id === lobbyPlayerId);
  skyStrike.setMultiplayer({
    enabled: currentUiMode === MODE_SKY_STRIKE,
    isHost: Boolean(mePlayer && mePlayer.host),
    selfId: lobbyPlayerId,
  });
  startActiveModeRun(currentRunSeed);
  startMusicLoop();
  renderRivalBar();
  syncHudAndKeys();
}

function computeLocalHeat() {
  if (!W_RAW || !memU32 || !memF32) return 0;
  const dangerY = postfxView[3] || fieldH || 300;
  let maxY = 0;
  for (let i = 0; i < MAX_PACKETS; i++) {
    const base = packetsPtrU32 + i * PKT_STRIDE_U32;
    if ((memU32[base + 1] & PKT_ACTIVE) === 0) continue;
    const py = memF32[base + 5];
    if (py > maxY) maxY = py;
  }
  return Math.max(0, Math.min(100, Math.round((maxY / dangerY) * 100)));
}

function findLowestActivePacket() {
  if (!W_RAW || !memU32 || !memF32) return null;
  let best = null;
  for (let i = 0; i < MAX_PACKETS; i++) {
    const base = packetsPtrU32 + i * PKT_STRIDE_U32;
    if ((memU32[base + 1] & PKT_ACTIVE) === 0) continue;
    const py = memF32[base + 5];
    if (!best || py > best.y) {
      best = { id: memU32[base], lane: memU32[base + 2], y: py };
    }
  }
  return best;
}

function cycleOnlineTargetMode() {
  const order = ['king', 'counter', 'ko'];
  onlineTargetMode = order[(order.indexOf(onlineTargetMode) + 1) % order.length];
  renderRivalBar();
}

function onOnlinePacketCleared() {
  if (!onlineMatchActive || (onlineRules !== 'versus' && onlineRules !== 'koth')) return;
  const nowMs = performance.now();

  if (incomingThreats.length > 0) {
    const threat = incomingThreats.shift();
    combatBeams.push({
      x0: 0.5, y0: 0.85, x1: 0.5, y1: 0.0,
      color: '#22d3ee', life: 0.45, maxLife: 0.45,
      label: `🛡️ PARRIED → ${threat.fromName}!`,
    });
    combatBannerText = `🛡️ PARRIED ${threat.fromName} — COUNTER SENT!`;
    combatBannerColor = '#22d3ee';
    combatBannerUntil = nowMs + 1900;
    sendLobby({
      type: 'attack',
      kind: '🛡️ PARRY COUNTER',
      power: 1,
      parry: true,
      target_id: threat.fromId || '',
      target_mode: onlineTargetMode,
    });
    renderRivalBar();
  }

  if (jammerTags.size > 0 && memU32) {
    const activeIds = new Set();
    for (let i = 0; i < MAX_PACKETS; i++) {
      const base = packetsPtrU32 + i * PKT_STRIDE_U32;
      if ((memU32[base + 1] & PKT_ACTIVE) !== 0) activeIds.add(memU32[base]);
    }
    for (const [pktId, tag] of jammerTags.entries()) {
      if (!activeIds.has(pktId)) {
        jammerTags.delete(pktId);
        combatBeams.push({
          x0: 0.5, y0: 0.55, x1: 0.5, y1: 0.0,
          color: '#34d399', life: 0.40, maxLife: 0.40,
          label: `⚡ JAMMER CRUSHED!`,
        });
        combatBannerText = `⚡ CRUSHED ${tag.fromName}'S JAMMER!`;
        combatBannerColor = '#34d399';
        combatBannerUntil = nowMs + 1600;
      }
    }
  }
}

function tickOnlineCombat(dtMs) {
  const dt = dtMs * 0.001;
  for (let i = combatBeams.length - 1; i >= 0; i--) {
    combatBeams[i].life -= dt;
    if (combatBeams[i].life <= 0) combatBeams.splice(i, 1);
  }
  if (!onlineMatchActive) {
    if (stageEl) {
      stageEl.classList.remove('is-king', 'is-under-attack');
    }
    return;
  }
  const nowMs = performance.now();
  const isLivePlay = isSkyStrikeMode() ? (skyStrike.state.phase === PHASE_PLAYING) : (W_RAW && W_RAW.bcw_phase() === PHASE_PLAYING);
  if (onlineRules === 'koth' && onlineKingId === lobbyPlayerId && isLivePlay) {
    onlineMyCrownSec += (nowMs - onlineLastCrownTickMs) * 0.001;
  }
  onlineLastCrownTickMs = nowMs;

  while (incomingThreats.length > 0 && nowMs >= incomingThreats[0].fireMs) {
    const t = incomingThreats.shift();
    if (isSkyStrikeMode()) {
      if (skyStrike.state.phase === PHASE_PLAYING) {
        skyStrike.injectRivalAttack(t.fromName, t.power);
        combatBeams.push({
          x0: 0.5, y0: 0.0, x1: 0.5, y1: 0.45,
          color: '#f43f5e', life: 0.50, maxLife: 0.50,
          label: `⚔️ ${t.fromName} SQUADRON!`,
        });
        combatBannerText = `💥 ${t.fromName} SENT AN INTERCEPTOR WAVE!`;
        combatBannerColor = '#fb7185';
        combatBannerUntil = nowMs + 1800;
      }
    } else if (W_RAW && W_RAW.bcw_phase() === PHASE_PLAYING) {
      const surgeTicks = t.power * 16;
      for (let i = 0; i < surgeTicks; i++) {
        W_RAW.bcw_step(FIXED_TICK_MS);
        simTick++;
      }
      const pkt = findLowestActivePacket();
      if (pkt) {
        jammerTags.set(pkt.id, { fromId: t.fromId, fromName: t.fromName, kind: t.kind, power: t.power });
      }
      combatBeams.push({
        x0: 0.5, y0: 0.0, x1: pkt ? ((pkt.lane + 0.5) / LANES) : 0.5, y1: 0.65,
        color: '#f43f5e', life: 0.50, maxLife: 0.50,
        label: `⚔️ ${t.fromName} HIT!`,
      });
      combatBannerText = `💥 ${t.fromName} JAMMED YOUR SIGNAL!`;
      combatBannerColor = '#fb7185';
      combatBannerUntil = nowMs + 1800;
    }
  }

  if (stageEl) {
    stageEl.classList.toggle('is-king', onlineRules === 'koth' && onlineKingId === lobbyPlayerId);
    stageEl.classList.toggle('is-under-attack', incomingThreats.length > 0);
  }
}

function renderCombatOverlay(cssW, cssH) {
  const nowMs = performance.now();

  if (onlineRules === 'koth' && onlineKingId === lobbyPlayerId) {
    ctx.save();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 1.5;
    const bw = Math.min(280, cssW - 24);
    const bx = (cssW - bw) * 0.5;
    ctx.fillRect(bx, 6, bw, 22);
    ctx.strokeRect(bx, 6, bw, 22);
    ctx.font = '900 11px var(--font-mono, monospace)';
    ctx.fillStyle = '#fef08a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`👑 YOU ARE THE KING · ${onlineMyCrownSec.toFixed(1)}s · MULTI-COUNTER`, cssW * 0.5, 17);
    ctx.restore();
  }

  if (incomingThreats.length > 0) {
    const t = incomingThreats[0];
    const rem = Math.max(0, t.fireMs - nowMs);
    const frac = Math.min(1, rem / Math.max(1, t.fireMs - t.startMs));
    const y0 = (onlineRules === 'koth' && onlineKingId === lobbyPlayerId) ? 34 : 8;
    const bw = Math.min(340, cssW - 20);
    const bx = (cssW - bw) * 0.5;
    ctx.save();
    ctx.fillStyle = 'rgba(136, 19, 55, 0.90)';
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2;
    ctx.fillRect(bx, y0, bw, 28);
    ctx.strokeRect(bx, y0, bw, 28);
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(bx + 2, y0 + 22, (bw - 4) * frac, 4);
    ctx.font = '900 11px var(--font-mono, monospace)';
    ctx.fillStyle = '#ffe4e6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`⚠️ ${t.fromName}: ${t.kind} — CLEAR TO PARRY (${(rem / 1000).toFixed(1)}s)`, cssW * 0.5, y0 + 11);
    ctx.restore();
  }

  for (const b of combatBeams) {
    const a = Math.max(0, b.life / b.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = b.color;
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 16;
    ctx.lineWidth = 5 * a + 1;
    ctx.beginPath();
    ctx.moveTo(b.x0 * cssW, b.y0 * cssH);
    ctx.lineTo(b.x1 * cssW, b.y1 * cssH);
    ctx.stroke();
    ctx.restore();
  }

  if (combatBannerText && nowMs < combatBannerUntil) {
    const y = (incomingThreats.length > 0 ? 74 : 44);
    ctx.save();
    ctx.font = '900 13px var(--font-mono, monospace)';
    ctx.fillStyle = combatBannerColor;
    ctx.shadowColor = combatBannerColor;
    ctx.shadowBlur = 12;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(combatBannerText, cssW * 0.5, y);
    ctx.restore();
  }
}

function renderRivalBar() {
  const bar = $('bcx-rival-bar');
  if (!bar) return;
  if (!onlineMatchActive) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  bar.textContent = '';

  if (onlineRules === 'koth' || onlineRules === 'versus') {
    const tBtn = document.createElement('button');
    tBtn.type = 'button';
    tBtn.className = 'bcx-target-btn';
    const lbl = onlineTargetMode === 'king' ? '👑 KING' : (onlineTargetMode === 'counter' ? '🛡️ COUNTER' : '💀 KO');
    tBtn.textContent = `🎯 ${lbl}`;
    tBtn.title = 'Click or press T to switch attack target (KING / COUNTER / KO)';
    tBtn.addEventListener('click', cycleOnlineTargetMode);
    bar.appendChild(tBtn);
  }

  for (const r of onlineRivals.values()) {
    const isKing = onlineRules === 'koth' && onlineKingId && r.player_id === onlineKingId && r.alive !== false;
    const isTargetingMe = r.alive !== false && r.target_id === lobbyPlayerId;
    const isMyTarget = r.alive !== false && onlineMyTargetId && r.player_id === onlineMyTargetId;
    const chip = document.createElement('span');
    chip.className = 'bcx-rival-chip'
      + (r.alive === false ? ' is-ko' : '')
      + (isKing ? ' is-king' : '')
      + (isTargetingMe ? ' is-targeting-me' : '')
      + (isMyTarget ? ' is-my-target' : '');

    const heat = Math.max(0, Math.min(100, Number(r.heat || 0)));
    const heatWrap = document.createElement('span');
    heatWrap.className = 'bcx-rival-heat';
    const heatFill = document.createElement('span');
    heatFill.className = 'bcx-rival-heat-fill' + (heat >= 72 ? ' is-crit' : (heat >= 45 ? ' is-warn' : ''));
    heatFill.style.height = `${r.alive === false ? 0 : Math.max(12, heat)}%`;
    heatWrap.appendChild(heatFill);
    chip.appendChild(heatWrap);

    const prefix = (isKing ? '👑 ' : '') + (isTargetingMe ? '🎯 ' : '') + (isMyTarget ? '⚔️ ' : '');
    const sh = r.alive === false ? '💀 KO' : `🛡️${r.shields ?? 3}`;
    const crownPart = (onlineRules === 'koth' && Number(r.crown_sec || 0) >= 1) ? ` · 👑${Math.round(r.crown_sec)}s` : '';
    const txt = document.createElement('span');
    txt.textContent = `${prefix}${r.name}: ${Number(r.score || 0).toLocaleString()} · ${sh}${crownPart}`;
    chip.appendChild(txt);
    bar.appendChild(chip);
  }
  if (onlineAlertText && performance.now() < onlineAlertUntil) {
    const alert = document.createElement('span');
    alert.className = 'bcx-rival-alert';
    alert.textContent = onlineAlertText;
    bar.appendChild(alert);
  }
}

function tickOnlineMatchSync() {
  if (!onlineMatchActive || !W_RAW || !lobbyWS || lobbyWS.readyState !== WebSocket.OPEN) return;
  const now = performance.now();
  if (now - lastOnlineSyncMs < 130) return;
  lastOnlineSyncMs = now;

  const skyMode = isSkyStrikeMode();
  const skySnap = skyMode ? skyStrike.getSnapshot() : null;
  const combo = skyMode ? skySnap.combo : W_RAW.bcw_combo();
  const bosses = skyMode ? skySnap.bossesBeaten : W_RAW.bcw_gatekeepers_beaten();
  const heat = skyMode ? Math.round(skySnap.heat * 100) : computeLocalHeat();
  const livePhase = skyMode ? skySnap.phase : W_RAW.bcw_phase();

  if (onlineRules === 'koth' || onlineRules === 'versus') {
    const aliveList = Array.from(onlineRivals.values()).filter((r) => r.alive !== false);
    if (aliveList.length > 0) {
      if (onlineTargetMode === 'king' && onlineKingId && onlineKingId !== lobbyPlayerId && aliveList.some((r) => r.player_id === onlineKingId)) {
        onlineMyTargetId = onlineKingId;
      } else if (onlineTargetMode === 'ko') {
        aliveList.sort((a, b) => (b.heat || 0) - (a.heat || 0));
        onlineMyTargetId = aliveList[0].player_id;
      } else {
        aliveList.sort((a, b) => (b.score || 0) - (a.score || 0));
        onlineMyTargetId = aliveList[0].player_id;
      }
    } else {
      onlineMyTargetId = '';
    }
  }

  if ((onlineRules === 'versus' || onlineRules === 'koth') && livePhase === PHASE_PLAYING) {
    if (combo >= 4 && combo >= lastAttackCombo + 4) {
      lastAttackCombo = combo;
      sendLobby({
        type: 'attack',
        kind: `${combo}× COMBO SURGE`,
        power: combo >= 12 ? 3 : (combo >= 8 ? 2 : 1),
        target_mode: onlineTargetMode,
      });
    } else if (combo < 4) {
      lastAttackCombo = 0;
    }
    if (bosses > lastAttackBosses) {
      lastAttackBosses = bosses;
      sendLobby({
        type: 'attack',
        kind: '👑 GATEKEEPER CRUSH',
        power: 2,
        target_mode: onlineTargetMode,
      });
    }
  }

  sendLobby({
    type: 'state',
    score: skyMode ? skySnap.score : W_RAW.bcw_score(),
    level: skyMode ? skySnap.level : W_RAW.bcw_level(),
    shields: skyMode ? skySnap.shields : W_RAW.bcw_shields(),
    max_shields: skyMode ? skySnap.maxShields : W_RAW.bcw_max_shields(),
    combo,
    heat,
    target_mode: onlineTargetMode,
    alive: livePhase !== PHASE_OVER,
  });
  renderRivalBar();
}

function notifyOnlineMatchFinish() {
  if (!onlineMatchActive || !W_RAW) return;
  const finalScore = isSkyStrikeMode() ? skyStrike.getSnapshot().score : W_RAW.bcw_score();
  sendLobby({ type: 'finish', score: finalScore });
}

function openLobbyModal() {
  if (IS_MP_CHILD || mpHostOpen) return;
  if (isSkyStrikeMode()) {
    if (skyStrike.state.phase === PHASE_PLAYING) { skyStrike.setPaused(true); persistWasmSave(); }
  } else if (W && W.bcw_phase() === PHASE_PLAYING) { W.bcw_set_paused(1); persistWasmSave(); }
  $('bcx-settings-modal').hidden = true;
  if ($('bcx-lobby-server') && !$('bcx-lobby-server').value) {
    $('bcx-lobby-server').value = getServerBaseUrl();
  }
  $('bcx-lobby-modal').hidden = false;
  if (!lobbyWS && getServerBaseUrl()) {
    connectLobby(getServerBaseUrl());
  }
  renderLobbyView();
}

function closeLobbyModal() {
  $('bcx-lobby-modal').hidden = true;
  if (!onlineMatchActive) {
    if (isSkyStrikeMode()) {
      if (skyStrike.state.phase === PHASE_PAUSED) { skyStrike.setPaused(false); startMusicLoop(); }
    } else if (W && W.bcw_phase() === PHASE_PAUSED) {
      W.bcw_set_paused(0);
      startMusicLoop();
    }
  }
  syncHudAndKeys();
}

function wireOnlineLobbyEvents() {
  $('bcx-online-btn')?.addEventListener('click', openLobbyModal);
  $('bcx-ov-online-btn')?.addEventListener('click', openLobbyModal);
  voiceChat.wireUI();
  $('bcx-lobby-close')?.addEventListener('click', closeLobbyModal);
  $('bcx-lobby-connect')?.addEventListener('click', () => connectLobby($('bcx-lobby-server')?.value || ''));
  $('bcx-lobby-refresh')?.addEventListener('click', () => sendLobby({ type: 'list_rooms' }));
  $('bcx-lobby-mode')?.addEventListener('change', (e) => {
    const m = Number(e.target.value);
    if ((m === MODE_SKY_STRIKE || m === MODE_BIT_FACTORY) && $('bcx-lobby-rules')) {
      $('bcx-lobby-rules').value = 'coop';
    }
  });
  $('bcx-lobby-create-btn')?.addEventListener('click', () => {
    const mode = Number($('bcx-lobby-mode')?.value) || 0;
    const rawRule = $('bcx-lobby-rules')?.value;
    const rules = (rawRule === 'versus' || rawRule === 'koth' || rawRule === 'coop') ? rawRule : 'race';
    const voice_enabled = Boolean($('bcx-lobby-voice-chk')?.checked);
    sendLobby({ type: 'create', name: activePlayerName || 'Guest', mode, rules, voice_enabled });
  });
  $('bcx-lobby-join-btn')?.addEventListener('click', () => {
    const code = ($('bcx-lobby-code-in')?.value || '').trim().toUpperCase();
    if (!code) return;
    sendLobby({ type: 'join', code, name: activePlayerName || 'Guest' });
  });
  $('bcx-room-ready-btn')?.addEventListener('click', () => {
    const me = (lobbyRoom?.players || []).find((p) => p.id === lobbyPlayerId);
    sendLobby({ type: 'ready', ready: !(me && me.ready) });
  });
  $('bcx-room-start-btn')?.addEventListener('click', () => sendLobby({ type: 'start' }));
  $('bcx-room-leave-btn')?.addEventListener('click', () => sendLobby({ type: 'leave' }));
}


/* ---------- ✈️ Sky Strike Hangar / Plane Shop / Skill Tree ---------- */
const HANGAR_STORAGE_PREFIX = 'burnout_sky_hangar_v1:';
let hangarTab = 'planes';
let hangarState = {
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

function hangarStorageKey() {
  return HANGAR_STORAGE_PREFIX + (activePlayerName || 'default');
}

function loadHangar() {
  try {
    const raw = JSON.parse(localStorage.getItem(hangarStorageKey()) || 'null');
    if (raw && typeof raw === 'object') {
      hangarState = {
        ...hangarState,
        ...raw,
        ownedPlanes: Array.isArray(raw.ownedPlanes) && raw.ownedPlanes.length ? raw.ownedPlanes : ['viper'],
        ownedSkins: Array.isArray(raw.ownedSkins) && raw.ownedSkins.length ? raw.ownedSkins : ['default'],
        ownedTrails: Array.isArray(raw.ownedTrails) && raw.ownedTrails.length ? raw.ownedTrails : ['none'],
        ownedTags: Array.isArray(raw.ownedTags) && raw.ownedTags.length ? raw.ownedTags : ['none'],
        ownedKillEffects: Array.isArray(raw.ownedKillEffects) && raw.ownedKillEffects.length ? raw.ownedKillEffects : ['none'],
        skills: { ...{
    shields: 0, invuln: 0, lives: 0, shield_regen: 0,
    fire_rate: 0, bomb_dmg: 0, spread: 0, chain_arc: 0,
    wingman: 0, missiles: 0, point_def: 0, bullet_slow: 0,
    afterburner: 0, fever_core: 0, signal_buf: 0, orbital_arc: 0,
  }, ...(raw.skills || {}) },
      };
    }
  } catch {}
  skyStrike.setHangar(hangarState);
}

function saveHangar() {
  try { localStorage.setItem(hangarStorageKey(), JSON.stringify(hangarState)); } catch {}
  skyStrike.setHangar(hangarState);
}

async function spendCoins(cost, reason = 'sky_hangar') {
  const amt = Math.max(0, Math.floor(Number(cost) || 0));
  if (amt <= 0) return true;
  if (isDingbatServerRoot()) {
    if (hangarSpendInFlight || !serverEconomyAuthed || !serverEconomyState) return false;
    if ((serverEconomyState.coins >>> 0) < amt) return false;
    const apiBase = getServerBaseUrl();
    if (!apiBase) return false;
    hangarSpendInFlight = true;
    try {
      const resp = await fetch(`${apiBase}/api/economy/bytes/spend`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amt, reason: String(reason || 'sky_hangar').slice(0, 64) }),
      });
      if (!resp.ok) return false;
      const data = await resp.json().catch(() => null);
      if (!data || !data.economy) return false;
      applyServerEconomy(data.economy, true);
      window.dispatchEvent(new CustomEvent('burnout:bytes-update', {
        detail: { bytes: data.economy.coins, coins: data.economy.coins },
      }));
      return true;
    } catch {
      return false;
    } finally {
      hangarSpendInFlight = false;
    }
  }
  if (!saveView || (saveView[2] >>> 0) < amt) return false;
  saveView[2] = ((saveView[2] >>> 0) - amt) >>> 0;
  persistWasmSave();
  syncHudAndKeys();
  return true;
}

function makeHgCard(title, desc, btnLabel, disabled, equipped, swatchColor, onClick, pipsHtml, spriteSrc) {
  const card = document.createElement('div');
  card.className = 'bcx-hg-item' + (equipped ? ' is-equipped' : '');
  if (spriteSrc) {
    const imgWrap = document.createElement('div');
    imgWrap.className = 'bcx-hg-sprite-wrap';
    const img = document.createElement('img');
    img.className = 'bcx-hg-sprite';
    img.src = spriteSrc;
    img.alt = title;
    imgWrap.appendChild(img);
    card.appendChild(imgWrap);
  }
  const t = document.createElement('div');
  t.className = 'bcx-hg-title';
  const nameSpan = document.createElement('span');
  nameSpan.textContent = title;
  t.appendChild(nameSpan);
  if (swatchColor) {
    const sw = document.createElement('span');
    sw.className = 'bcx-hg-swatch';
    sw.style.background = swatchColor;
    t.appendChild(sw);
  }
  const d = document.createElement('div');
  d.className = 'bcx-hg-desc';
  d.textContent = desc;
  card.appendChild(t);
  card.appendChild(d);
  if (pipsHtml) {
    const pips = document.createElement('div');
    pips.className = 'bcx-hg-pips';
    for (let i = 0; i < pipsHtml.max; i++) {
      const pip = document.createElement('span');
      pip.className = 'bcx-hg-pip' + (i < pipsHtml.cur ? ' is-on' : '');
      pips.appendChild(pip);
    }
    card.appendChild(pips);
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bcx-pill bcx-hg-btn' + (equipped ? ' bcx-pill-green' : '');
  btn.textContent = btnLabel;
  btn.disabled = !!disabled;
  btn.addEventListener('click', onClick);
  card.appendChild(btn);
  return card;
}

function renderHangar() {
  const serverOnly = isDingbatServerRoot();
  const coins = getAvailableCoins();
  const canSpend = !serverOnly || (serverEconomyAuthed && !!serverEconomyState);
  const coinsEl = $('bcx-hangar-coins');
  if (coinsEl) {
    coinsEl.textContent = serverOnly && !serverEconomyAuthed
      ? '🔐 Sign in to spend'
      : `🪙 ${coins.toLocaleString()}`;
  }
  const body = $('bcx-hangar-body');
  if (!body) return;
  body.innerHTML = '';
  if (serverOnly && !serverEconomyAuthed) {
    const note = document.createElement('div');
    note.className = 'bcx-hg-sec';
    note.textContent = '🔐 Server-verified economy active on dingbat.app — sign in to spend account coins.';
    body.appendChild(note);
  }

  document.querySelectorAll('.bcx-hangar-tab').forEach((t) => {
    t.classList.toggle('is-active', t.dataset.htab === hangarTab);
  });

  if (hangarTab === 'planes') {
    const grid = document.createElement('div');
    grid.className = 'bcx-hg-grid';
    for (const pl of SKY_HANGAR_CATALOG.planes) {
      const owned = hangarState.ownedPlanes.includes(pl.id);
      const eq = hangarState.plane === pl.id;
      const lbl = eq ? '✓ EQUIPPED' : (owned ? 'EQUIP' : `🪙 ${pl.cost.toLocaleString()}`);
      grid.appendChild(makeHgCard(pl.name, pl.desc, lbl, eq || (!owned && (!canSpend || coins < pl.cost)), eq, '', async () => {
        if (owned) { hangarState.plane = pl.id; saveHangar(); renderHangar(); }
        else if (await spendCoins(pl.cost, `sky_plane_${pl.id}`)) { hangarState.ownedPlanes.push(pl.id); hangarState.plane = pl.id; saveHangar(); renderHangar(); }
      }, null, pl.sprite));
    }
    body.appendChild(grid);
  } else if (hangarTab === 'skills') {
    const branchMeta = [
      { key: 'ARMOUR', title: '🛡️ Armour & Survival' },
      { key: 'GUN',    title: '💣 Gun & Ordnance' },
      { key: 'DRONES', title: '🛸 Drones & Defence' },
      { key: 'COMMS',  title: '📻 Comms & Flight' },
    ];
    for (const br of branchMeta) {
      const hdr = document.createElement('div');
      hdr.className = 'bcx-hg-sec';
      hdr.textContent = br.title;
      body.appendChild(hdr);
      const grid = document.createElement('div');
      grid.className = 'bcx-hg-grid';
      for (const sk of SKY_HANGAR_CATALOG.skills.filter((s) => s.branch === br.key)) {
        const rank = hangarState.skills[sk.id] || 0;
        const max = sk.costs.length;
        const maxed = rank >= max;
        const reqSkill = sk.req ? SKY_HANGAR_CATALOG.skills.find((x) => x.id === sk.req.id) : null;
        const reqMet = !sk.req || ((hangarState.skills[sk.req.id] || 0) >= sk.req.rank);
        const cost = maxed ? 0 : sk.costs[rank];
        const lbl = !reqMet
          ? `🔒 REQ: ${reqSkill ? reqSkill.name : sk.req.id} R${sk.req.rank}`
          : (maxed ? '✓ MAXED' : `UPGRADE · 🪙 ${cost.toLocaleString()}`);
        const titleStr = sk.icon ? `${sk.icon} ${sk.name} (${rank}/${max})` : `${sk.name} (${rank}/${max})`;
        const card = makeHgCard(titleStr, sk.desc, lbl, !reqMet || maxed || !canSpend || coins < cost, maxed, '', async () => {
          if (reqMet && !maxed && await spendCoins(cost, `sky_skill_${sk.id}_r${rank + 1}`)) {
            hangarState.skills[sk.id] = rank + 1;
            saveHangar();
            renderHangar();
          }
        }, { cur: rank, max }, sk.sprite ? `${sk.sprite}?v=20261225.288` : '');
        if (sk.capstone) card.classList.add('is-capstone');
        if (!reqMet) card.classList.add('is-locked');
        const tierBadge = document.createElement('div');
        tierBadge.className = 'bcx-hg-tier' + (sk.capstone ? ' is-capstone' : '');
        tierBadge.textContent = sk.capstone ? '★ TIER 3 CAPSTONE' : `TIER ${sk.tier || 1}`;
        card.insertBefore(tierBadge, card.firstChild);
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }
  } else {
    const sections = [
      { key: 'killEffects', ownedKey: 'ownedKillEffects', eqKey: 'killEffect', title: '💥 Kill Effects (On Enemy Defeat)' },
      { key: 'skins',       ownedKey: 'ownedSkins',       eqKey: 'skin',       title: '🌀 Animated Plane Auras' },
      { key: 'trails',      ownedKey: 'ownedTrails',      eqKey: 'trail',      title: '✨ Engine Trails & Blooms' },
      { key: 'tags',        ownedKey: 'ownedTags',        eqKey: 'tag',        title: '🏷️ Name Tags' },
    ];
    for (const sec of sections) {
      const hdr = document.createElement('div');
      hdr.className = 'bcx-hg-sec';
      hdr.textContent = sec.title;
      body.appendChild(hdr);
      const grid = document.createElement('div');
      grid.className = 'bcx-hg-grid';
      for (const it of SKY_HANGAR_CATALOG[sec.key]) {
        const owned = hangarState[sec.ownedKey].includes(it.id);
        const eq = hangarState[sec.eqKey] === it.id;
        const sw = it.color || (it.colors ? it.colors[0] : '');
        const desc = it.desc || (it.label ? `Tag: ${it.label}` : (it.colors ? 'Custom exhaust bloom' : 'Animated ship aura'));
        const lbl = eq ? '✓ EQUIPPED' : (owned ? 'EQUIP' : `🪙 ${it.cost.toLocaleString()}`);
        grid.appendChild(makeHgCard(it.name, desc, lbl, eq || (!owned && (!canSpend || coins < it.cost)), eq, sw, async () => {
          if (owned) { hangarState[sec.eqKey] = it.id; saveHangar(); renderHangar(); }
          else if (await spendCoins(it.cost, `sky_${sec.key}_${it.id}`)) { hangarState[sec.ownedKey].push(it.id); hangarState[sec.eqKey] = it.id; saveHangar(); renderHangar(); }
        }));
      }
      body.appendChild(grid);
    }
  }
}

function openHangarModal() {
  if (isSkyStrikeMode() && skyStrike.state.phase === PHASE_PLAYING) {
    skyStrike.setPaused(true);
    persistWasmSave();
  }
  loadHangar();
  renderHangar();
  const m = $('bcx-hangar-modal');
  if (m) m.hidden = false;
  if (isDingbatServerRoot()) {
    fetchServerEconomy().then(() => renderHangar());
  }
}

function closeHangarModal() {
  const m = $('bcx-hangar-modal');
  if (m) m.hidden = true;
}

function setZenFullscreen(on) {
  const enable = Boolean(on);
  document.body.classList.toggle('bcx-zen-fs', enable);
  const exitBtn = $('bcx-fs-exit');
  if (exitBtn) exitBtn.hidden = !enable;
  if (enable) {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  } else if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  }
  requestAnimationFrame(() => resizeStage());
}

function wireHangarEvents() {
  $('bcx-hangar-btn')?.addEventListener('click', openHangarModal);
  $('bcx-ov-hangar-btn')?.addEventListener('click', openHangarModal);
  $('bcx-fs-btn')?.addEventListener('click', () => {
    setZenFullscreen(!document.body.classList.contains('bcx-zen-fs'));
  });
  $('bcx-fs-exit')?.addEventListener('click', () => setZenFullscreen(false));
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.classList.contains('bcx-zen-fs')) {
      document.body.classList.remove('bcx-zen-fs');
      const exitBtn = $('bcx-fs-exit');
      if (exitBtn) exitBtn.hidden = true;
      requestAnimationFrame(() => resizeStage());
    }
  });
  $('bcx-hangar-close')?.addEventListener('click', closeHangarModal);
  $('bcx-hangar-modal')?.addEventListener('click', (e) => {
    if (e.target === $('bcx-hangar-modal')) closeHangarModal();
  });
  document.querySelectorAll('.bcx-hangar-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      hangarTab = btn.dataset.htab || 'planes';
      renderHangar();
    });
  });
  // Wire Quick Fox 3-Stage Curriculum buttons
  document.querySelectorAll('[data-qfox-stage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = Number(btn.dataset.qfoxStage) | 0;
      quickFoxStartStage = Math.max(0, Math.min(2, s));
      document.querySelectorAll('[data-qfox-stage]').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.qfoxStage) === quickFoxStartStage);
      });
      if (W && typeof W.bcw_pangram_set_stage === 'function') {
        W.bcw_pangram_set_stage(quickFoxStartStage);
        syncHudAndKeys();
      }
    });
  });
  // Mount live Bayesian cross-game pressure pill in Bits Crush top bar
  const brand = document.querySelector('.bcx-brand');
  if (brand) mountBayesStatusPill(brand, 'bits_crush', { className: 'bcx-pill' });
  window.addEventListener('burnout:bayes-update', syncBayesianToWasm);
  pullServerBayesWeights().then(syncBayesianToWasm).catch(() => {});
  loadHangar();
}


boot();
