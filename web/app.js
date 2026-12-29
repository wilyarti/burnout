// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Thin UI shell. All CPU, puzzle, grading and telemetry state lives in C (core.wasm).
// DOM is built from <template>s with textContent only (no innerHTML).
import { makeOpIcon } from './op_icons.js?v=20261217.104';
import { mountAsmCanvas } from './lib/asm_env.js?v=20261227.312';
import { loadCore } from './core.js?v=20261215.23';
import { initPersistentStorage, saveKey, resetAllBurnoutProgress } from './storage.js?v=20261229.345';
import { queueCloudSave } from './cloud_auth.js?v=20261229.345';
import { createBloom } from './bloom.js?v=20261215.23';
import { createFx } from './theme.js?v=20261215.23';
import { css, classRgb, regRgb, setLook, CYBER, ACID, GOLD, HOTPINK, FAULT, ramp } from './palette.js?v=20261215.23';
import { createBoxes } from './boot.js?v=20261215.23';
import { createBits } from './bits.js?v=20261217.104';
import { createBubbles } from './bubbles.js?v=20261217.104';
import { createGrid } from './grid.js?v=20261215.23';
import { createSfx } from './sfx.js?v=20261215.23';
import { createLockin } from './lockin.js?v=20261215.23';
import { createWorld, createPlatformer } from './world.js?v=20261221.213';
import { createMiniGames } from './minigames.js?v=20261225.298';
import { createSpecial, renderExtraDebug, PK_CODE, PK_GATES } from './special.js?v=20261229.348';
import { buildLevelLeaderboardNode, buildFullLeaderboardNodes } from './leaderboard.js?v=20261215.23';
import {
  earnSharedBytes, recordMastery, mountSharedStatusPill, reportCloudGameResult, reportAsmPuzzleSolved,
} from './hub_economy.js?v=20261226.302';
import {
  recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.302';

const $ = (id) => document.getElementById(id);
const tpl = (id) => $(id).content.firstElementChild.cloneNode(true);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const STORE = 'burnout.v1';
const THEMES = ['soft', 'focus', 'neon'];       // index = THEME_* in C
const CHROME = ['#FFF8EF', '#11141B', '#05060B'];
const HISTORY_CAP = 2000;          // persisted events
const PARTS = ['GATES', 'REG', 'PC', 'DEC', 'ALU', 'RAM', 'SIMD', 'CACHE', 'IRQ', 'BOOT'];
const RES_WORKS = 1, RES_LINES = 2, RES_CYCLES = 4, RES_BONUS = 8;
const OPK_REG = 1, OPK_IMM = 2, OPK_LABEL = 3, OPK_VREG = 4, OPK_CSR = 5;
const RUN_READY = 0, RUN_DONE = 1, RUN_ERROR = 2;
const EV_RUN = 6, EV_RESET = 7, EV_INTRO_SKIPPED = 12, EV_DEMO_DONE = 13, EV_NAMES = 16;
const GD_NONE = 0, GD_ADD = 1, GD_OP = 2, GD_ARG = 3, GD_DELETE = 4, GD_DONE = 5;
// plain-words form of each op class, shown with the real operand names (rd, rs1, rs2, imm)
const FORM = { 1: 'rd ← imm', 2: 'rd ← rs1 + imm', 4: 'rd ← rs1 + rs2', 8: 'rd ← rs1 − rs2', 16: 'rd ← rs1' };
const STEP_MS = 380;

let C, ex, bloom, lockin;
let save = { stars: [], progs: {}, gateCircuits: {}, cur: 0, mastery: [], history: [], seen: 0, savedAt: 0, tutor: { on: false, url: 'http://localhost:8080/v1/chat/completions', model: 'local' }, theme: 'soft', details: false,
  bits: { sound: false, best: [0, 0], mode: 1, unlocked: false, calmPops: 0, timedOpen: false },
  bubbles: { level: 0, lv: [0, 0, 0, 0, 0, 0], clears: 0, timedOpen: false, timed: false },
  grid: { level: 0, stars: [], clears: 0 } };
let regEls = [], lineEls = [], endEl = null;
let running = false, runTimer = 0;
let bits, bitsOn = false, bub, bubOn = false, grid, gridOn = false, world, worldOn = false, mg, mgOn = false, sfx, plat, special, showAbi = false, showAllRegs = false;
let boxes, boot = false, passed = false, hintShown = false, readyForSnap = false;   // chapter 0 view state (all game state is in C)
let animSeq = 0, demoSeq = 0, animP = Promise.resolve(), demoClicking = false, guideEl = null;
let sheetKind = '', sheetCtx = null, keypadGet = null, shownSet = 0;
let bootFirst = 0, nLessons = 0, ch1Last = 0;
let logSeen = 0;                   // C log sequence already copied into save.history

const t0 = Date.now();
const now = () => ex.set_now((Date.now() - t0) >>> 0);   // ms since page load
const hex = (v) => '0x' + (v >>> 0).toString(16).padStart(8, '0');
const bin = (v) => (v >>> 0).toString(2).padStart(32, '0').replace(/(.{4})(?=.)/g, '$1 ');
const sdec = (v) => String(v | 0);

// ---------- persistence ----------
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && typeof s === 'object') save = Object.assign(save, s, { tutor: Object.assign(save.tutor, s.tutor || {}) });
    const sharedAi = JSON.parse(localStorage.getItem('burnout_ai_cfg_v1') || 'null');
    if (sharedAi && typeof sharedAi === 'object') {
      if (sharedAi.model && (!save.tutor.model || save.tutor.model === 'local')) save.tutor.model = sharedAi.model;
    }
  } catch (e) { /* corrupt or blocked storage: start fresh */ }
  if (!Array.isArray(save.history)) save.history = [];
  if (!save.gateCircuits || typeof save.gateCircuits !== 'object') save.gateCircuits = {};
  save.theme = THEMES.includes(save.theme) ? save.theme : 'soft'; save.details = !!save.details;
  const bs = save.bits && typeof save.bits === 'object' ? save.bits : {};
  const bb = save.bubbles && typeof save.bubbles === 'object' ? save.bubbles : {};
  save.bubbles = { level: Math.min(400, Math.max(0, bb.level | 0)), lv: [0, 1, 2, 3, 4, 5].map((i) => (Array.isArray(bb.lv) ? Math.min(3, Math.max(0, bb.lv[i] | 0)) : 0)), clears: bb.clears | 0, timedOpen: !!bb.timedOpen, timed: !!bb.timed && !!bb.timedOpen };
  save.bits = { sound: !!bs.sound, best: [0, 1].map((m) => (Array.isArray(bs.best) ? bs.best[m] | 0 : 0)), timedOpen: !!bs.timedOpen, mode: bs.mode === 0 && bs.timedOpen ? 0 : 1, calmPops: bs.calmPops | 0, unlocked: !!bs.unlocked };
  const gr = save.grid && typeof save.grid === 'object' ? save.grid : {};
  save.grid = { level: Math.min(200, Math.max(0, gr.level | 0)), stars: Array.isArray(gr.stars) ? gr.stars.map((x) => Math.min(3, Math.max(0, x | 0))) : [], clears: gr.clears | 0 };
}
function drainLog() {
  // append new C events to the persisted history (capped), oldest dropped
  const total = ex.log_total(), cap = ex.log_cap();
  let seq = Math.max(logSeen, total - cap);
  for (; seq < total; seq++) {
    save.history.push([ex.log_field(seq, 0) + t0, ex.log_field(seq, 1), ex.log_field(seq, 2), ex.log_field(seq, 3), ex.log_field(seq, 4), ex.log_field(seq, 5)]);
  }
  logSeen = total;
  if (save.history.length > HISTORY_CAP) save.history.splice(0, save.history.length - HISTORY_CAP);
}
function persist(opts = {}) {
  drainLog();
  const p = ex.puzzle_index(), lines = [];
  for (let i = 0; i < ex.prog_len(); i++) lines.push([ex.prog_op(i), ex.prog_arg(i, 0), ex.prog_arg(i, 1), ex.prog_arg(i, 2)]);
  save.progs = { [p]: lines };       // only the current puzzle's program survives a reload; switching puzzles starts fresh
  if (special && ex.puzzle_kind(p) === PK_GATES) {
    const gs = special.getGateState();
    if (!save.gateCircuits || typeof save.gateCircuits !== 'object') save.gateCircuits = {};
    if (gs && Array.isArray(gs.gates) && gs.gates.length > 0) save.gateCircuits[p] = gs;
    else delete save.gateCircuits[p];
  }
  save.cur = p;
  save.savedAt = Date.now();
  for (let i = 0; i < ex.puzzle_count(); i++) save.stars[i] = ex.stars_get(i);
  for (let s = 0; s < ex.skill_count(); s++) save.mastery[s] = Math.round(ex.mastery_get(s) * 1000) / 1000;
  saveKey(STORE, save);
  if (opts.syncCloud !== false) queueCloudSave();
}

// ---------- boot ----------

const LEARNED_PUZ_KEY = 'burnout_learned_puzzles_v1';
function parseRefreshDeepLink() {
  const out = { p: null, ret: null, mode: null, miniId: null };
  try {
    const hstr = (location.hash || '').replace(/^#/, '');
    if (!hstr) return out;
    const low = hstr.toLowerCase();
    if (low === 'map' || low === 'world') { out.mode = 'world'; return out; }
    if (low === 'bits') { out.mode = 'bits'; return out; }
    if (low === 'bubbles') { out.mode = 'bubbles'; return out; }
    if (low === 'grid') { out.mode = 'grid'; return out; }
    if (low === 'mini' || low.startsWith('mini:')) {
      out.mode = 'mini';
      const sub = low.split(':')[1] || 'odo';
      if (['odo', 'shift', 'fde', 'shelf', 'mc'].includes(sub)) out.miniId = sub;
      return out;
    }
    const params = new URLSearchParams(hstr);
    if (params.has('p')) {
      const n = Number(params.get('p'));
      if (Number.isInteger(n) && n >= 0) out.p = n;
    }
    if (params.has('return')) {
      const raw = decodeURIComponent(params.get('return') || '');
      if (/^refresh\.html(#node=\d+)?$/.test(raw)) out.ret = raw;
    }
  } catch {}
  return out;
}
const refreshDeepLink = parseRefreshDeepLink();
const CHAPTER_DOMAINS = [
  'registers_alu', // Ch 0 Boot
  'bitwise_ops',   // Ch 1 Logic Gates
  'registers_alu', // Ch 2 Regs
  'control_flow',  // Ch 3 PC / Branches
  'binary_bits',   // Ch 4 Decoder / 32-bit
  'bitwise_ops',   // Ch 5 ALU / Bitwise
  'memory_ptrs',   // Ch 6 RAM / lw sw
  'simd_vector',   // Ch 7 SIMD / Vector
  'pipeline_hw',   // Ch 8 Cache
  'pipeline_hw',   // Ch 9 IRQ
  'pipeline_hw',   // Ch 10 Boot
];
function recordLearnedPuzzle(p) {
  try {
    const raw = localStorage.getItem(LEARNED_PUZ_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    const set = new Set(Array.isArray(arr) ? arr : []);
    set.add(p);
    saveKey(LEARNED_PUZ_KEY, Array.from(set));
    queueCloudSave();
    const ch = ex ? Math.max(0, Math.min(10, ex.puzzle_chapter(p) | 0)) : 0;
    const rewardBytes = 20 + ch * 8;
    reportAsmPuzzleSolved('campaign', `p_${p}`, { chapter: ch });
    reportCloudGameResult({
      gameId: 'burnout',
      boardKey: 'campaign',
      score: set.size * 100 + rewardBytes,
      level: ch + 1,
      completed: true,
      meta: { puzzle: p, chapter: ch, solved: set.size },
    });
    earnSharedBytes(rewardBytes, 'campaign', {
      idempotencyKey: `campaign:p_${p}`,
      clear: true,
      label: `Campaign Ch ${ch} Puzzle #${p} (+${rewardBytes} B)`,
    });
    recordMastery(CHAPTER_DOMAINS[ch] || 'registers_alu', 18, {
      gameId: 'campaign',
      subskill: `ch${ch}_p${p}`,
      clear: true,
    });
  } catch {}
}

async function main() {
  await initPersistentStorage();
  loadSave();
  bloom = createFx($('bloom'), createBloom, () => THEMES.indexOf(document.documentElement.dataset.theme));
  try {
    C = await loadCore('core.wasm?v=20261229.348');
  } catch (e) {
    $('p-title').textContent = 'Core failed to load';
    $('p-intro').textContent = String(e && e.message || e);
    return;
  }
  ex = C.ex;
  now(); ex.init();
  ex.theme_set(THEMES.indexOf(save.theme)); ex.details_set(save.details ? 1 : 0); mirrorTheme();
  for (let i = 0; i < ex.puzzle_count(); i++) ex.stars_set(i, save.stars[i] | 0);
  for (let s = 0; s < ex.skill_count(); s++) if (typeof save.mastery[s] === 'number') ex.mastery_set(s, save.mastery[s]);
  delete save.seenSession; delete save.sessionBase;
  for (let i = 0; i < ex.puzzle_count(); i++) {
    const ch = ex.puzzle_chapter(i);
    if (ch === 0) { if (!nLessons) bootFirst = i; nLessons = Math.max(nLessons, ex.puzzle_lesson(i) + 1); }
    else if (ch === 2) ch1Last = i;
  }
  sfx = createSfx({ ex, look: () => ex.theme_get(), store: () => save.bits, persist, onChange: syncSoundBtn });
  lockin = createLockin({ ex, prefix: 'lockin_', sfx });
  window.addEventListener('pointerdown', () => { if (lockin && lockin.active) lockin.skip(); }, { passive: true });
  boxes = createBoxes($('boxes'), bloom, () => ex.theme_get());
  bub = createBubbles({ ex, C, root: $('bubblescard'), store: () => save.bubbles, persist, look: () => ex.theme_get(), sfx, lockin });
  grid = createGrid({ ex, root: $('gridcard'), store: () => save.grid, persist, sfx, lockin });
  bits = createBits({ ex, bloom, root: $('bitscard'), store: () => save.bits, persist, look: () => ex.theme_get(), onSound: (v) => sfx.set(v, true), lockin });
  world = createWorld({ ex, root: $('worldcard'), onSelectChapter: (ch) => openChapter(ch), onSelectBoot: () => openChapter(0), look: () => ex.theme_get() });
  plat = createPlatformer($('plat'), () => ex.theme_get());
  mg = createMiniGames({ C, ex, root: $('mgcard'), sfx });
  special = createSpecial({ C, ex, root: $('specialcard'), sfx, onCheck: runTest, onGateChange: () => persist() });
  logSeen = 0;                       // history stores absolute epoch ms (C time + page-load epoch)
  bind();
  mountSharedStatusPill(document.querySelector('.top-acts'), { className: 'pill', compact: true, prepend: true });
  const initP = (refreshDeepLink.p != null && refreshDeepLink.p < ex.puzzle_count()) ? refreshDeepLink.p : startIndex();
  selectPuzzle(initP);
  if (refreshDeepLink.mode === 'world') openWorld();
  else if (refreshDeepLink.mode === 'bits') openEmbeddedBits();
  else if (refreshDeepLink.mode === 'bubbles') openBubbles();
  else if (refreshDeepLink.mode === 'grid') openGrid();
  else if (refreshDeepLink.mode === 'mini') openMiniGames(refreshDeepLink.miniId || 'odo');
  window.addEventListener('burnout:cloud-pulled', (ev) => {
    const keys = ev && ev.detail && Array.isArray(ev.detail.keys) ? ev.detail.keys : [];
    if (keys.length && !keys.includes(STORE)) return;
    loadSave();
    for (let i = 0; i < ex.puzzle_count(); i++) {
      ex.stars_set(i, ex.stars_get(i) | (save.stars[i] | 0));
    }
    for (let s = 0; s < ex.skill_count(); s++) {
      if (typeof save.mastery[s] === 'number') ex.mastery_set(s, Math.max(ex.mastery_get(s), save.mastery[s]));
    }
    const p = ex.puzzle_index();
    if (special && ex.puzzle_kind(p) === PK_GATES && save.gateCircuits && save.gateCircuits[p]) {
      const curState = special.getGateState();
      if (!curState || !curState.gates || curState.gates.length === 0) {
        special.loadGateState(save.gateCircuits[p]);
      }
      special.render();
    }
    renderBoard();
    renderPuzzles();
    renderBrief();
  });
  readyForSnap = true;
}

// the theme lives in C (g_machine.theme); the page just mirrors it onto <html data-theme> and the browser chrome colour
function mirrorTheme() {
  const t = ex.theme_get(), de = document.documentElement;
  de.dataset.theme = THEMES[t];
  if (t === 2) delete de.dataset.calm; else de.dataset.calm = '1';
  if (ex.details_get()) de.dataset.details = '1'; else delete de.dataset.details;
  $('details').setAttribute('aria-pressed', ex.details_get() ? 'true' : 'false');
  $('details').textContent = ex.details_get() ? 'Hide details' : 'Show details';
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = CHROME[t];
  save.theme = THEMES[t]; save.details = !!ex.details_get();
  setLook(t);
  bloom.apply();
  if (bits) bits.restyle();
  if (bub) bub.restyle();
  if (grid) grid.restyle();
}
function setTheme(t) {
  ex.theme_set(t); ex.details_set(t === 0 ? 0 : 1);     // Focus and Neon keep their technical look; Soft hides the details
  mirrorTheme(); persist();
  if (!bitsOn && !bubOn && !gridOn) selectPuzzle(ex.puzzle_index());          // rebuild so the register colours follow the theme
}
function setDetails(on) { ex.details_set(on ? 1 : 0); mirrorTheme(); persist(); if (bub) bub.restyle(); if (grid) grid.restyle(); }

function bind() {
  $('b-reset').addEventListener('click', () => { stopRun(); now(); ex.log_event(EV_RESET, ex.dbg_set(), 0); ex.dbg_reset(ex.dbg_set()); updateDebug(); setStatus('Reset. Inputs reloaded.'); persist(); });
  $('b-step').addEventListener('click', () => { stopRun(); stepOnce(); persist(); });
  $('b-run').addEventListener('click', () => (running ? stopRun() : startRun()));
  $('b-test').addEventListener('click', () => { stopRun(); runTest(); });
  $('add').addEventListener('click', () => openPalette('Add instruction', (op) => { now(); ex.prog_insert(ex.prog_len(), op); edited(ex.prog_len() - 1); }));
  $('restore').addEventListener('click', confirmRestore);
  $('settings').addEventListener('click', openSettings);
  if ($('lb-btn')) $('lb-btn').addEventListener('click', () => openSheet('Leaderboard', buildFullLeaderboardNodes((i) => i < ex.puzzle_count() ? C.s('puzzle_title', i) : ('Level ' + i)), 'Close'));
  $('sound-btn').addEventListener('click', () => { const next = !sfx.on; sfx.set(next); bits.setSound(next); });
  syncSoundBtn(sfx.on);
  $('details').addEventListener('click', () => setDetails(!ex.details_get()));
  $('scrim').addEventListener('click', closeSheet);
  $('sheet-close').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  $('p-hintbox').addEventListener('toggle', () => { if ($('p-hintbox').open) { now(); ex.hint_use(); persist(); } syncTutorUi(); });
  $('p-show').addEventListener('click', onHint);
  $('p-cancel-tip').addEventListener('click', cancelTip);
  $('boot-skip').addEventListener('click', skipBootTutor);
  $('phases').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-round]');
    if (!btn || !boot) return;
    const r = parseInt(btn.dataset.round, 10), p = ex.puzzle_index(), first = p - ex.puzzle_round(p);
    if (r >= 0 && r <= 2 && first + r !== p) selectPuzzle(first + r);
  });
  $('ch-map').addEventListener('click', openWorld);
  for (let ch = 0; ch <= 10; ch++) {
    const el = $('ch-' + ch);
    if (el) el.addEventListener('click', () => openChapter(ch));
  }
  $('ch-bub').addEventListener('click', openBubbles);
  $('ch-grid').addEventListener('click', openGrid);
  $('ch-mg').addEventListener('click', () => openMiniGames('odo'));
  $('modebar-menu').addEventListener('click', openModesSheet);
  $('modebar-top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  $('abi-toggle').addEventListener('click', () => { showAbi = !showAbi; ex.abi_names_set(showAbi ? 1 : 0); $('abi-toggle').classList.toggle('on', showAbi); buildRegs(); renderProg(); updateDebug(); });
  $('regs-toggle')?.addEventListener('click', () => { showAllRegs = !showAllRegs; $('regs-toggle').classList.toggle('on', showAllRegs); updateRegs(0); });
  $('nudge-shift').addEventListener('click', () => openMiniGames('shift'));
  $('b0-reset').addEventListener('click', () => selectPuzzle(ex.puzzle_index()));
  $('b0-hint').addEventListener('click', onHint);
  $('b0-check').addEventListener('click', bootCheck);
  $('b0-next').addEventListener('click', bootNext);
  document.addEventListener('click', lockTaps, true);
  $('p-introbox').addEventListener('toggle', () => { if (!$('p-introbox').open) { now(); ex.log_event(EV_INTRO_SKIPPED, ex.puzzle_index(), 0); persist(); } });
  $('tutor-ask').addEventListener('click', askTutor);
}

function firstUnsolved(lo, hi, dflt) { for (let i = lo; i <= hi; i++) if (!(ex.stars_get(i) & RES_WORKS)) return i; return dflt; }
function firstBootDo() {
  const list = chapterPuzzles(0);
  const u = list.find((i) => ex.puzzle_round(i) === 2 && !(ex.stars_get(i) & RES_WORKS));
  return u !== undefined ? u : (list[2] !== undefined ? list[2] : list[0]);
}
function startIndex() {
  const cur = Math.min(save.cur | 0, ex.puzzle_count() - 1);
  let solved1 = false;
  for (let i = 0; i < ex.puzzle_count(); i++) if (ex.puzzle_chapter(i) >= 1 && (ex.stars_get(i) & RES_WORKS)) solved1 = true;
  if (save.pickedCh1 || solved1 || cur >= bootFirst) {
    if (ex.puzzle_chapter(cur) === 0 && ex.puzzle_round(cur) < 2) return cur + (2 - ex.puzzle_round(cur));
    return cur;
  }
  const idx = firstBootDo();                                                // new player: boot camp Do round (manual tutor)
  return idx !== undefined ? idx : 0;
}
function syncBar() {
  const bar = document.querySelector('.controls:not([hidden])');
  document.documentElement.style.setProperty('--bar-h', (bar && !bitsOn && !bubOn && !gridOn ? bar.offsetHeight : bitsOn || bubOn || gridOn ? 0 : 74) + 'px');
}
addEventListener('resize', () => { syncBar(); if (world) world.resize(); if (plat) plat.resize(); });
function chapterPuzzles(ch) {
  const arr = [];
  for (let i = 0; i < ex.puzzle_count(); i++) if (ex.puzzle_chapter(i) === ch) arr.push(i);
  return arr;
}
function openChapter(ch) {
  if (ch >= 1) save.pickedCh1 = true;
  if (ch === 0) { const idx = firstBootDo(); if (idx !== undefined) selectPuzzle(idx); return; }
  const list = chapterPuzzles(ch);
  if (!list.length) return;
  const first = list.find((i) => !(ex.stars_get(i) & RES_WORKS));
  selectPuzzle(first !== undefined ? first : list[0]);
}
function openWorld() {
  stopRun(); cancelBoot(); closeSheet();
  if (bitsOn) { bitsOn = false; bits.hide(); }
  if (bubOn) { bubOn = false; bub.hide(); }
  if (gridOn) { gridOn = false; grid.hide(); }
  boot = false; mgOn = false; worldOn = true;
  applyChapter(); world.show(); renderBoard();
}
function openMiniGames(id = 'odo') {
  stopRun(); cancelBoot(); closeSheet();
  if (bitsOn) { bitsOn = false; bits.hide(); }
  if (bubOn) { bubOn = false; bub.hide(); }
  if (gridOn) { gridOn = false; grid.hide(); }
  if (worldOn) { worldOn = false; world.hide(); }
  boot = false; mgOn = true;
  applyChapter(); mg.show(id); renderBoard();
}
function applyChapter() {
  const curCh = ex ? ex.puzzle_chapter(ex.puzzle_index()) : 1;
  const pKind = ex ? ex.puzzle_kind(ex.puzzle_index()) : PK_CODE;
  const isSpec = !boot && !bitsOn && !bubOn && !gridOn && !worldOn && !mgOn && pKind !== PK_CODE;
  document.body.classList.toggle('ch0', boot);
  document.body.classList.toggle('bits', bitsOn);
  document.body.classList.toggle('bubbles', bubOn);
  document.body.classList.toggle('grid', gridOn);
  document.body.classList.toggle('world', worldOn);
  document.body.classList.toggle('mg', mgOn);
  $('worldcard').hidden = !worldOn;
  $('mgcard').hidden = !mgOn;
  $('bitscard').hidden = !bitsOn;
  $('bubblescard').hidden = !bubOn;
  $('gridcard').hidden = !gridOn;
  $('bootcard').hidden = !boot;
  $('brief').hidden = boot || bitsOn || bubOn || gridOn || worldOn || mgOn;
  $('specialcard').hidden = !isSpec;
  $('regcard').hidden = boot || bitsOn || bubOn || gridOn || worldOn || mgOn || isSpec;
  $('progcard').hidden = bitsOn || bubOn || gridOn || worldOn || mgOn || isSpec;
  $('controls').hidden = boot || bitsOn || bubOn || gridOn || worldOn || mgOn || isSpec;
  $('controls0').hidden = !boot || bitsOn || bubOn || gridOn || worldOn || mgOn;
  $('ch-map').classList.toggle('on', worldOn);
  $('ch-bits').classList.toggle('on', bitsOn);
  $('ch-bub').classList.toggle('on', bubOn);
  $('ch-grid').classList.toggle('on', gridOn);
  $('ch-mg').classList.toggle('on', mgOn);
  for (let ch = 0; ch <= 10; ch++) {
    const el = $('ch-' + ch);
    if (el) el.classList.toggle('on', !bitsOn && !bubOn && !gridOn && !worldOn && !mgOn && curCh === ch);
  }
  const mt = $('modebar-title');
  if (mt) mt.textContent = bitsOn ? 'Bits ⚡' : bubOn ? 'Bubbles 🫧' : gridOn ? 'Grid 8×8 ◼' : worldOn ? '🗺 Map' : mgOn ? '🎮 Mini Games' : boot ? '0 · Boot Camp' : ('Ch ' + curCh + ' · ' + (PARTS[curCh - 1] || 'Repair'));
  syncBar();
  const activeCard = bitsOn ? $('bitscard') : bubOn ? $('bubblescard') : gridOn ? $('gridcard') : worldOn ? $('worldcard') : mgOn ? $('mgcard') : boot ? $('bootcard') : $('brief');
  snapToView(activeCard);
}
function snapToView(el) {
  if (!readyForSnap || !el || el.hidden) return;
  requestAnimationFrame(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  });
}
function selectPuzzle(p) {
  stopRun(); cancelBoot(); closeSheet();
  if (bitsOn) { bitsOn = false; bits.hide(); }
  if (bubOn) { bubOn = false; bub.hide(); }
  if (gridOn) { gridOn = false; grid.hide(); }
  if (worldOn) { worldOn = false; world.hide(); }
  if (mgOn) { mgOn = false; }
  now();
  ex.puzzle_select(p);
  boot = ex.puzzle_chapter(p) === 0;
  passed = false; hintShown = false;
  applyChapter();
  if (boot) { bloom.steady('pc', null, CYBER, 0.45); startBootRound(); persist(); return; }
  const saved = save.progs[p];
  if (Array.isArray(saved)) {
    ex.log_mute(1);
    ex.prog_clear();
    for (const ln of saved) {
      if (!Array.isArray(ln)) continue;
      const at = ex.prog_len();
      if (!ex.prog_insert(at, ln[0] | 0)) continue;
      for (let k = 0; k < ex.pal_nargs(ln[0] | 0); k++) ex.prog_set_arg(at, k, ln[k + 1] | 0);
    }
    ex.log_mute(0);
  }
  $('p-hintbox').open = false;
  $('tutor-reply').textContent = '';
  setStatus('');
  special.resetForPuzzle(p);
  if (ex.puzzle_kind(p) === PK_GATES && save.gateCircuits && save.gateCircuits[p]) {
    special.loadGateState(save.gateCircuits[p]);
  }
  const ch = ex.puzzle_chapter(p);
  $('abi-toggle').hidden = ch < 5;
  $('nudge-shift').hidden = p !== 3;
  buildRegs();
  renderAll();
  if (ex.puzzle_kind(p) !== PK_CODE) special.render();
  plat.moveTo(0, ex.reg_count(), 'idle', '');
  sfx.drain();
  persist();
}

function renderAll() {
  renderBoard(); renderPuzzles(); renderBrief(); renderSets(); renderProg(); updateDebug();
}

// ---------- header / board ----------
function chapterSolved(ch) {
  const list = chapterPuzzles(ch);
  return list.length > 0 && list.every((i) => !!(ex.stars_get(i) & RES_WORKS));
}
function allSolved() { for (let ch = 1; ch <= 10; ch++) if (!chapterSolved(ch)) return false; return true; }
function renderBoard() {
  renderTabs();
  const ol = $('board'); ol.replaceChildren();
  const curCh = ex.puzzle_chapter(ex.puzzle_index());
  PARTS.forEach((name, i) => {
    const ch = i + 1;
    const fixed = chapterSolved(ch);
    const li = h('li', 'part', name);
    if (fixed) li.classList.add('fixed');
    else if (!worldOn && !bitsOn && !bubOn && !gridOn && !mgOn && curCh === ch) li.classList.add('active');
    li.title = 'Chapter ' + ch + ' · ' + name;
    li.addEventListener('click', () => openChapter(ch));
    ol.append(li);
    if (i === 0) bloom.steady('part0', li, fixed ? ACID : CYBER, fixed ? 0.9 : 0.5);
  });
}
function starText(m, hasBonus) { return (m & 1 ? '★' : '☆') + (m & 2 ? '★' : '☆') + (m & 4 ? '★' : '☆') + (hasBonus ? (m & 8 ? '◆' : '◇') : ''); }
function renderPuzzles() {
  const nav = $('puzzles'); nav.replaceChildren();
  const cur = ex.puzzle_index();
  if (boot) { renderLessons(nav, cur); return; }
  const curCh = ex.puzzle_chapter(cur);
  const list = chapterPuzzles(curCh);
  list.forEach((i, idx) => {
    const chip = tpl('tpl-chip');
    const m = ex.stars_get(i);
    chip.querySelector('.cn').textContent = String(idx + 1);
    chip.querySelector('.ct').textContent = C.s('puzzle_title', i);
    chip.querySelector('.cs').textContent = starText(m, i === 85 || i === ch1Last || i === 30 || i === 40 || i === 45 || i === 51 || i === 56 || i === 61 || i === 66);
    chip.classList.toggle('on', i === cur);
    chip.classList.toggle('solved', !!(m & RES_WORKS));
    chip.setAttribute('aria-current', i === cur ? 'true' : 'false');
    chip.addEventListener('click', () => { if (i !== ex.puzzle_index()) selectPuzzle(i); });
    nav.append(chip);
    if (i === cur) requestAnimationFrame(() => { nav.scrollLeft = Math.max(0, chip.offsetLeft - nav.offsetLeft - 40); });
  });
}
function renderBrief() {
  const p = ex.puzzle_index();
  $('p-title').textContent = (p + 1) + ' · ' + C.s('puzzle_title', p);
  $('p-intro').textContent = C.s('puzzle_intro');
  $('p-goal').textContent = C.s('puzzle_goal');
  $('p-hint').textContent = C.s('puzzle_hint');
  $('p-bonus').textContent = C.s('puzzle_bonus');
  renderStars($('p-stars'), ex.stars_get(p));
  $('tutor').hidden = !save.tutor.on;
  $('p-show').hidden = !ex.puzzle_nsol();
}
function renderStars(box, m) {
  box.replaceChildren();
  const items = [[RES_WORKS, 'works'], [RES_LINES, '≤ ' + ex.puzzle_par_lines() + ' instr'], [RES_CYCLES, '≤ ' + ex.puzzle_par_cycles() + (ex.puzzle_par_cycles() === 1 ? ' cycle' : ' cycles')]];
  if (C.s('puzzle_bonus')) items.push([RES_BONUS, 'bonus']);
  const els = [];
  for (const [bit, label] of items) {
    const s = tpl('tpl-star');
    s.querySelector('.sl').textContent = label;
    if (bit === RES_BONUS) { s.classList.add('bonus'); s.querySelector('.si').textContent = '◆'; }
    s.classList.toggle('on', !!(m & bit));
    box.append(s); els.push([bit, s]);
  }
  return els;
}
function renderSets() {
  const box = $('sets'); box.replaceChildren();
  const n = ex.puzzle_nsets();
  if (n <= 1) { box.hidden = true; return; }
  box.hidden = false;
  box.append(h('span', null, 'Input set'));
  for (let i = 0; i < n; i++) {
    const b = h('button', ex.dbg_set() === i ? 'on' : '', String(i + 1));
    b.setAttribute('aria-label', 'Input set ' + (i + 1));
    b.addEventListener('click', () => { stopRun(); now(); ex.dbg_reset(i); renderSets(); updateDebug(); setStatus('Loaded input set ' + (i + 1) + '.'); });
    box.append(b);
  }
}

// ---------- registers ----------
function buildRegs() {
  const box = $('regs'); box.replaceChildren(); regEls = [];
  const n = ex.reg_count();
  for (let r = 0; r < n; r++) {
    const row = tpl('tpl-reg');
    const role = ex.reg_role(r);
    row.style.setProperty('--c', css(regRgb(r, n)));
    row.querySelector('.rname').textContent = C.s('reg_name', r);
    row.querySelector('.rtag').textContent = r === 0 ? (showAbi ? 'always 0' : 'zero') : (role === 3 ? 'in·out' : role === 1 ? 'in' : role === 2 ? 'out' : '');
    if (r === 0) row.classList.add('zero');
    if (role) row.classList.add('io');
    box.append(row);
    regEls.push({ row, dec: row.querySelector('.rdec'), hex: row.querySelector('.rhex'), bin: row.querySelector('.rbin'), want: row.querySelector('.rwant'), role });
  }
}
function computeVisibleRegMask() {
  const n = regEls.length;
  let mask = 0;
  for (let r = 0; r < n; r++) {
    if (regEls[r].role !== 0) mask |= (1 << r);
    if ((ex.reg_value(r) >>> 0) !== 0) mask |= (1 << r);
  }
  const plen = ex.prog_len();
  for (let i = 0; i < plen; i++) {
    const op = ex.prog_op(i);
    const na = ex.pal_nargs(op);
    for (let k = 0; k < na; k++) {
      if (ex.pal_kind(op, k) === OPK_REG) {
        const rr = ex.prog_arg(i, k) | 0;
        if (rr >= 0 && rr < n) mask |= (1 << rr);
      }
    }
  }
  /* Include 1 spare temp register (lowest unused r > 0) so players see a free scratch slot */
  for (let r = 1; r < n; r++) {
    if (!(mask & (1 << r))) { mask |= (1 << r); break; }
  }
  return mask;
}
function updateRegs(changed) {
  const n = regEls.length;
  const visMask = computeVisibleRegMask();
  let hiddenCount = 0;
  for (let r = 0; r < n; r++) {
    const e = regEls[r], v = ex.reg_value(r);
    const isVis = showAllRegs || !!(visMask & (1 << r)) || !!(changed & (1 << r));
    e.row.hidden = !isVis;
    if (!isVis) hiddenCount++;
    e.dec.textContent = sdec(v);
    e.hex.textContent = hex(v);
    e.bin.textContent = bin(v);
    e.bin.hidden = !showAllRegs;
    e.row.classList.toggle('hot', !!(changed & (1 << r)));
    if (e.role & 2) {
      const w = ex.reg_want(r);
      const ok = (w >>> 0) === (v >>> 0);
      e.want.textContent = (ok ? '✓ ' : 'target ') + sdec(w);
      e.want.classList.toggle('ok', ok);
    } else e.want.textContent = '';
  }
  const tog = $('regs-toggle');
  if (tog) {
    tog.hidden = (!showAllRegs && hiddenCount === 0);
    tog.textContent = showAllRegs ? 'Used only' : `All ${n}`;
  }
}

// ---------- program ----------
let owAsm = null;
function ensureOverworldAsmCanvas() {
  if (!owAsm) {
    const host = $('ow-asm-canvas-host');
    if (host) owAsm = mountAsmCanvas(host);
  }
  return owAsm;
}
function syncOverworldAsmCanvas() {
  const inst = ensureOverworldAsmCanvas();
  if (!inst || !ex || !C) return;
  const n = ex.prog_len();
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(C.s('line_text', i));
  const nregs = ex.reg_count();
  let targetReg = 1;
  let hasOutReg = false;
  const initRegs = [];
  for (let r = 1; r < nregs; r++) {
    const v = ex.reg_value(r) >>> 0;
    initRegs.push([r, v]);
    if (ex.reg_role(r) & 2) { targetReg = r; hasOutReg = true; }
  }
  const initMemAddr = [];
  if (typeof ex.mem_byte === 'function') {
    for (let a = 0x100; a < 0x140; a += 4) {
      const w = ((ex.mem_byte(a) & 0xFF)
        | ((ex.mem_byte(a + 1) & 0xFF) << 8)
        | ((ex.mem_byte(a + 2) & 0xFF) << 16)
        | ((ex.mem_byte(a + 3) & 0xFF) << 24)) >>> 0;
      if (w !== 0) initMemAddr.push([a, w]);
    }
  }
  const want = hasOutReg ? (ex.reg_want(targetReg) >>> 0) : (ex.reg_value(targetReg) >>> 0);
  const bad = ex.reg_value(targetReg) >>> 0;
  const unitBits = (!hasOutReg || initMemAddr.length > 0)
    ? 32
    : ((want <= 0xFF && bad <= 0xFF && typeof ex.puzzle_id === 'function' && ex.puzzle_id() <= 12) ? 8 : 32);
  inst.sync({
    unitBits,
    targetReg,
    badVal: bad,
    goodVal: want,
    initRegs,
    initMemAddr: initMemAddr.length > 0 ? initMemAddr : null,
    hideBits: !hasOutReg,
    source: lines.join('\n'),
    runSteps: n > 0 ? 64 : 0,
    selectedTrace: -1,
  });
}

function renderProg() {
  const ol = $('prog'); ol.replaceChildren(); lineEls = [];
  const n = ex.prog_len(), bytes = ex.insn_bytes(), nregs = ex.reg_count();
  if (!n) ol.append(h('li', 'empty', 'No instructions yet. Tap + to add one.'));
  for (let i = 0; i < n; i++) {
    const li = tpl('tpl-line');
    const op = ex.prog_op(i);
    li.querySelector('.lno').textContent = String(i * bytes).padStart(2, '0');
    const mn = li.querySelector('.mn');
    mn.textContent = C.s('pal_name', op);
    mn.style.setProperty('--c', css(classRgb(ex.pal_class(op))));
    mn.setAttribute('aria-label', 'Line ' + (i + 1) + ' ' + C.s('line_text', i) + '. Edit line');
    mn.addEventListener('click', () => openLineMenu(i));
    const args = li.querySelector('.args');
    for (let k = 0; k < ex.pal_nargs(op); k++) {
      const b = tpl('tpl-arg');
      const v = ex.prog_arg(i, k);
      if (boot) b.dataset.role = operandName(op, k);
      const kind = ex.pal_kind(op, k);
      if (kind === OPK_REG) {
        b.textContent = C.s('reg_name', v);
        b.style.setProperty('--c', css(regRgb(v, nregs)));
        b.addEventListener('click', () => openRegPicker(i, k));
      } else if (kind === OPK_LABEL) {
        b.textContent = v >= n ? 'END' : 'L' + v;
        b.classList.add('imm');
        b.addEventListener('click', () => openLabelPicker(i, k));
      } else if (kind === OPK_VREG) {
        b.textContent = 'v' + v;
        b.style.setProperty('--c', css(regRgb((v % 4) + 1, 8)));
        b.addEventListener('click', () => openVregPicker(i, k));
      } else if (kind === OPK_CSR) {
        b.textContent = C.s('csr_name', v);
        b.classList.add('imm');
        b.addEventListener('click', () => openCsrPicker(i, k));
      } else {
        b.textContent = String(v);
        b.classList.add('imm');
        b.addEventListener('click', () => openKeypad(i, k));
      }
      args.append(b);
    }
    const text = C.s('line_text', i), real = C.s('line_real', i);
    li.querySelector('.real').textContent = (real !== text ? '= ' + real + '   ' : '') + hex(ex.line_word(i));
    li.append(h('span', 'sym mono', symText(i)));
    ol.append(li); lineEls.push(li);
  }
  endEl = h('li', 'line end mono', '— end of program —');
  ol.append(endEl);
  $('add').disabled = n >= ex.prog_max();
  syncOverworldAsmCanvas();
}
function edited(focusLine = -1) {
  stopRun();
  renderProg();
  if (boot) { passed = false; sfx.drain(); renderBootBar(); liveRun(focusLine); applyGuide(); persist(); return; }
  updateDebug();
  if (focusLine >= 0 && lineEls[focusLine]) bloom.pulse(lineEls[focusLine], CYBER, { amp: 0.9 });
  persist();
}

// ---------- debugger ----------
function setStatus(text, kind = '') { const s = $('status'); s.textContent = text; s.className = 'status' + (kind ? ' ' + kind : ''); }
function updateDebug(changed = 0) {
  syncOverworldAsmCanvas();
  updateRegs(changed);
  const pc = ex.dbg_pc(), st = ex.dbg_status();
  lineEls.forEach((li, i) => li.classList.toggle('cur', i === pc && st === RUN_READY));
  if (endEl) endEl.classList.toggle('cur', st === RUN_DONE);
  const curEl = st === RUN_READY ? lineEls[pc] : null;
  bloom.steady('pc', curEl, CYBER, 0.45);
  $('pcinfo').textContent = 'pc ' + hex(pc * ex.insn_bytes()).replace(/^0x0+(?=.)/, '0x') + ' · cycle ' + ex.dbg_cycles();
  $('b-run').classList.toggle('on', running);
  $('b-run').querySelector('span').textContent = running ? 'Pause' : 'Run';
  renderExtraDebug(ex, $('extra-dbg'), ex.puzzle_chapter(ex.puzzle_index()));
  if (changed) {
    for (let r = 0; r < regEls.length; r++) if (changed & (1 << r)) { plat.moveTo(r, regEls.length, 'squish', C.s('reg_name', r) + ' = ' + sdec(ex.reg_value(r))); break; }
  }
  sfx.drain();
  bloom.kick();
}
function flicker(el) { if (!el) return; el.classList.remove('flicker'); void el.offsetWidth; el.classList.add('flicker'); setTimeout(() => el.classList.remove('flicker'), 700); }
function stepOnce() {
  now();
  const before = ex.dbg_status();
  if (before === RUN_DONE) { setStatus('End of program. Reset to run again, or Test it.'); flicker(endEl); return RUN_DONE; }
  if (before === RUN_ERROR) { setStatus('The CPU hit an illegal instruction. Reset.', 'bad'); return RUN_ERROR; }
  const pc = ex.dbg_pc();
  const st = ex.dbg_step();
  const changed = ex.reg_changed(), dropped = ex.reg_discarded();
  updateDebug(changed);
  const n = regEls.length;
  if (lineEls[pc]) bloom.pulse(lineEls[pc], classRgb(ex.pal_class(ex.prog_op(pc))), { amp: 1.0, dur: 600 });
  for (let r = 0; r < n; r++) if (changed & (1 << r)) bloom.pulse(regEls[r].row, regRgb(r, n), { amp: 1.6 });
  if (dropped & 1) {
    flicker(regEls[0] && regEls[0].row); flicker(lineEls[pc]);
    setStatus('x0 is wired to ground. The write vanished.', 'bad');
    if (navigator.vibrate) navigator.vibrate(30);
  } else if (st === RUN_ERROR) {
    flicker(lineEls[pc]); setStatus('Illegal instruction.', 'bad');
  } else {
    setStatus(C.s('line_real', pc) + (st === RUN_DONE ? '  · program finished' : ''));
  }
  return st;
}
function startRun() {
  now();
  if (ex.dbg_status() !== RUN_READY) ex.dbg_reset(ex.dbg_set());
  ex.log_event(EV_RUN, ex.dbg_set(), 0);
  running = true; updateDebug();
  const tick = () => {
    if (!running) return;
    const st = stepOnce();
    if (st === RUN_READY) { runTimer = setTimeout(tick, STEP_MS); return; }
    running = false; updateDebug(ex.reg_changed());
    if (st === RUN_DONE) runTimer = setTimeout(runTest, STEP_MS);
    else persist();
  };
  runTimer = setTimeout(tick, 120);
}
function stopRun() { running = false; clearTimeout(runTimer); if (ex) { $('b-run').classList.remove('on'); $('b-run').querySelector('span').textContent = 'Run'; } }

// ---------- grading ----------
function runTest() {
  now();
  const p = ex.puzzle_index(), before = ex.stars_get(p);
  const r = ex.check();
  const msg = C.s('check_msg');
  persist();
  renderBoard(); renderPuzzles(); renderBrief();
  const ok = !!(r & RES_WORKS);
  if (ok) {
    recordLearnedPuzzle(p);
    setStatus(msg, 'good');
    bloom.pulse($('brief'), ACID, { amp: 1.2, dur: 1100, ok: true });
    bloom.pulse($('progcard'), ramp('rainbow', 0.84), { amp: 0.9, dur: 1100 });
  } else {
    setStatus(msg, 'bad');
    flicker($('progcard')); flicker($('regcard'));
    if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
  }
  sfx.drain();
  showResult(r, msg, before);
}
function showResult(r, msg, before) {
  const ok = !!(r & RES_WORKS);
  const nodes = [h('div', 'result-title ' + (ok ? 'ok' : 'bad'), ok ? 'REPAIRED' : 'FAULT'), h('p', 'result-msg', msg)];
  const sbox = h('div', 'stars'); sbox.style.justifyContent = 'center';
  const stars = renderStars(sbox, r);
  nodes.push(sbox);
  if (ok && !(r & RES_LINES)) nodes.push(h('p', 'result-msg dim', 'Works! Can you do it in fewer instructions?'));
  if (ok && C.s('puzzle_bonus') && !(r & RES_BONUS)) nodes.push(h('p', 'result-msg dim', C.s('puzzle_bonus')));
  if (!ok) nodes.push(h('p', 'result-msg dim', 'Pick that input set above, then Step through to see where it goes wrong.'));
  const p = ex.puzzle_index(), curCh = ex.puzzle_chapter(p), list = chapterPuzzles(curCh);
  const idxInCh = list.indexOf(p), lastInCh = idxInCh === list.length - 1;
  if (ok && refreshDeepLink.ret) {
    const retA = h('a', 'btn pri', '← Return to Refresh');
    retA.href = refreshDeepLink.ret;
    nodes.push(retA);
  }
    if (ok) {
    plat.moveTo(Math.min(3, ex.reg_count() - 1), ex.reg_count(), 'happy', 'Repaired!');
    sfx.drain();
    if (ex.puzzle_kind(p) === PK_CODE) {
      const nW = ex.prog_len(), words = [];
      for (let i = 0; i < nW; i++) words.push(ex.line_word(i) >>> 0);
      nodes.push(buildLevelLeaderboardNode({ level: p, cycles: ex.check_cycles(), size: nW, words, ver: '20261215.23' }));
    }
  }
  if (ok && curCh === 10 && lastInCh) {
    nodes.push(h('p', 'result-msg', '🎉 Computer fully repaired! All 10 parts are back online.'));
    recordLevelUnlock('campaign', curCh, `EMP Campaign Ch.${curCh} (${PARTS[curCh - 1] || 'BOOT'})`);
    markGameCompleted('campaign', {
      score: ex.puzzle_count() * 100,
      level: curCh,
      stage: curCh,
      meta: { puzzle: p + 1 },
    });
  } else if (ok && lastInCh && curCh >= 1 && curCh < 10) {
    recordLevelUnlock('campaign', curCh, `EMP Campaign Ch.${curCh} (${PARTS[curCh - 1] || 'SYS'})`);
    const nextChBtn = h('button', 'btn wide', 'Next chapter (' + (curCh + 1) + ' · ' + PARTS[curCh] + ') →');
    nextChBtn.addEventListener('click', () => { closeSheet(); openChapter(curCh + 1); });
    nodes.push(nextChBtn);
  } else if (ok && !lastInCh) {
    const next = h('button', 'btn wide', 'Next puzzle →');
    next.addEventListener('click', () => { closeSheet(); selectPuzzle(list[idxInCh + 1]); });
    nodes.push(next);
  }
  if (ok) {
    const skBtn = h('a', 'btn ghost wide', '🌳 See what this unlocked →');
    skBtn.href = 'skills.html?v=20261215.23';
    nodes.push(skBtn);
  }
  openSheet(ok ? 'Test passed' : 'Test failed', nodes, ok ? 'Keep tinkering' : 'Back to the bench');
  requestAnimationFrame(() => stars.forEach(([bit, el], i) => {
    if (!(r & bit)) return;
    const fresh = !(before & bit);
    setTimeout(() => bloom.pulse(el, bit === RES_BONUS ? HOTPINK : GOLD, { amp: fresh ? 2.0 : 1.0, dur: 900, ok: fresh }), 120 * i);
  }));
}

// ---------- sheets ----------
let sheetOpen = false;
function openSheet(title, nodes, closeLabel = 'Close', kind = '', ctx = null) {
  sheetKind = kind; sheetCtx = ctx; if (kind !== 'keypad') keypadGet = null;
  $('sheet-title').textContent = title;
  const list = Array.isArray(nodes) ? nodes : [nodes];
  $('sheet-body').replaceChildren(...list);
  $('sheet-close').textContent = closeLabel;
  $('sheet').hidden = false; sheetOpen = true;
  bloom.kick();
  applyGuide();
}
function closeSheet() { if (!sheetOpen) return; $('sheet').hidden = true; sheetOpen = false; sheetKind = ''; sheetCtx = null; keypadGet = null; bloom.kick(); applyGuide(); }

function openPalette(title, onPick, current = -1, mode = 'add') {
  const nodes = [];
  if (boot) title = 'Choose an instruction';
  for (let op = 0; op < ex.pal_count(); op++) {
    const b = tpl('tpl-op');
    const allowed = !!ex.pal_allowed(op);
    if (boot && !allowed) continue;
    b.dataset.op = String(op);
    b.style.setProperty('--c', css(classRgb(ex.pal_class(op))));
    const opName = C.s('pal_name', op);
    const ic = makeOpIcon(opName, 'op-ic');
    if (ic) { b.classList.add('has-ic'); b.prepend(ic); }
    b.querySelector('.opn').textContent = opName;
    b.querySelector('.opf').textContent = C.s('pal_form', op) + (op === current ? '   (current)' : '');
    b.querySelector('.opd').textContent = allowed ? C.s('pal_note', op) : 'Burnt out. Not available in this puzzle.';
    if (boot) { b.querySelector('.opf').textContent = C.s('pal_form', op); b.querySelector('.opd').textContent = FORM[ex.pal_class(op)] || ''; }
    if (!allowed) { b.classList.add('burnt'); b.disabled = true; }
    b.addEventListener('click', () => { closeSheet(); onPick(op); });
    nodes.push(b);
  }
  openSheet(title, nodes, 'Cancel', 'palette', { mode });
}
function openLineMenu(i) {
  const n = ex.prog_len();
  const mk = (label, fn, cls = 'btn ghost wide', disabled = false) => { const b = h('button', cls, label); b.disabled = disabled; b.addEventListener('click', fn); return b; };
  const nodes = [
    h('p', 'mono', boot ? symText(i) : C.s('line_text', i) + '   →   ' + C.s('line_real', i) + '   ' + hex(ex.line_word(i))),
    mk(boot ? 'Change instruction' : 'Change instruction', () => openPalette('Change line ' + (i + 1), (op) => { now(); ex.prog_set_op(i, op); edited(i); }, ex.prog_op(i), 'change'), 'btn wide'),
    mk('Insert a line above', () => openPalette('Insert above line ' + (i + 1), (op) => { now(); ex.prog_insert(i, op); edited(i); }, -1, 'insert'), 'btn ghost wide', n >= ex.prog_max()),
    h('div', 'row2'),
    mk('Delete line', () => { closeSheet(); now(); ex.prog_delete(i); edited(); }, 'btn danger wide'),
  ];
  nodes[1].dataset.act = 'change'; nodes[4].dataset.act = 'delete';
  if (boot) { nodes[2].hidden = true; nodes[3].hidden = true; }
  nodes[3].append(
    mk('▲ Move up', () => { closeSheet(); now(); ex.prog_move(i, -1); edited(i - 1); }, 'btn ghost', i === 0),
    mk('▼ Move down', () => { closeSheet(); now(); ex.prog_move(i, 1); edited(i + 1); }, 'btn ghost', i >= n - 1));
  openSheet('Line ' + (i + 1), nodes, 'Cancel', 'menu', { i });
}
function operandName(op, k) { return (C.s('pal_form', op).split(', ')[k] || 'operand').trim(); }
const ROLE = { rd: 'destination register', rs1: 'source register', rs2: 'source register', imm: 'immediate (a constant)' };
function openRegPicker(i, k) {
  const op = ex.prog_op(i), name = operandName(op, k), n = ex.reg_count(), cur = ex.prog_arg(i, k);
  const grid = h('div', 'regpick');
  for (let r = 0; r < n; r++) {
    const b = h('button', r === cur ? 'on' : '', C.s('reg_name', r));
    b.style.setProperty('--c', css(regRgb(r, n)));
    b.dataset.reg = String(r);
    if (!boot) b.append(h('small', null, r === 0 ? 'always 0' : sdec(ex.reg_value(r))));
    else if (r === 0) b.append(h('small', null, 'always 0'));
    b.addEventListener('click', () => { closeSheet(); now(); ex.prog_set_arg(i, k, r); edited(i); });
    grid.append(b);
  }
  const what = k === 0 ? 'Destination: the register that gets the result.' : 'Source: a register that is only read.';
  if (boot) openSheet(name + ' · ' + (ROLE[name] || 'register'), [grid], 'Cancel', 'reg', { i, k });
  else openSheet(name + ' for line ' + (i + 1), [h('p', 'dim', what), grid], 'Cancel', 'reg', { i, k });
}
function openLabelPicker(i, k) {
  const n = ex.prog_len(), cur = ex.prog_arg(i, k);
  const grid = h('div', 'regpick');
  for (let ln = 0; ln <= n; ln++) {
    const b = h('button', ln === cur ? 'on' : '', ln === n ? 'END' : 'L' + ln);
    b.append(h('small', null, ln === n ? 'after last' : 'line ' + (ln + 1)));
    b.addEventListener('click', () => { closeSheet(); now(); ex.prog_set_arg(i, k, ln); edited(i); });
    grid.append(b);
  }
  openSheet('Jump target for line ' + (i + 1), [h('p', 'dim', 'Pick which instruction line to jump to (or END to finish).'), grid], 'Cancel');
}
function openVregPicker(i, k) {
  const cur = ex.prog_arg(i, k), grid = h('div', 'regpick');
  for (let v = 0; v < 4; v++) {
    const b = h('button', v === cur ? 'on' : '', 'v' + v);
    b.style.setProperty('--c', css(regRgb(v + 1, 8)));
    b.append(h('small', null, '4 lanes'));
    b.addEventListener('click', () => { closeSheet(); now(); ex.prog_set_arg(i, k, v); edited(i); });
    grid.append(b);
  }
  openSheet('Vector register for line ' + (i + 1), [grid], 'Cancel');
}
function openCsrPicker(i, k) {
  const cur = ex.prog_arg(i, k), grid = h('div', 'regpick');
  for (let c = 0; c < 5; c++) {
    const b = h('button', c === cur ? 'on' : '', C.s('csr_name', c));
    b.addEventListener('click', () => { closeSheet(); now(); ex.prog_set_arg(i, k, c); edited(i); });
    grid.append(b);
  }
  openSheet('Control register (CSR) for line ' + (i + 1), [grid], 'Cancel');
}
function openKeypad(i, k) {
  const op = ex.prog_op(i), min = ex.pal_imm_min(op), max = ex.pal_imm_max(op);
  let s = String(ex.prog_arg(i, k));
  const disp = h('div', 'kdisp');
  const valid = () => { const v = Number(s); return Number.isInteger(v) && v >= min && v <= max; };
  const upd = () => { disp.textContent = s; disp.classList.toggle('bad', !valid()); };
  const press = (key) => {
    if (key === '±') s = s.startsWith('-') ? s.slice(1) : (s === '0' ? s : '-' + s);
    else if (key === '⌫') { s = s.slice(0, -1); if (s === '' || s === '-') s = '0'; }
    else if (s.replace('-', '').length < 5) s = s === '0' ? key : s === '-0' ? '-' + key : s + key;
    upd();
  };
  const keys = h('div', 'keys');
  keypadGet = () => s;
  for (const key of ['7', '8', '9', '4', '5', '6', '1', '2', '3', '±', '0', '⌫']) {
    if (boot && key === '±') { keys.append(h('span', 'spacer')); continue; }
    const b = h('button', null, key); b.dataset.key = key; b.addEventListener('click', () => { press(key); applyGuide(); }); keys.append(b);
  }
  const nudge = h('div', 'row2');
  for (const d of [-1, 1]) {
    const b = h('button', 'btn ghost', d < 0 ? '− 1' : '+ 1');
    b.addEventListener('click', () => { s = String(Math.min(max, Math.max(min, (Number(s) | 0) + d))); upd(); });
    nudge.append(b);
  }
  const okb = h('button', 'btn wide', 'Set'); okb.dataset.act = 'set';
  okb.addEventListener('click', () => {
    if (!valid()) { flicker(disp); return; }
    closeSheet(); now(); ex.prog_set_arg(i, k, Number(s)); edited(i);
  });
  upd();
  const kctx = { i, k };
  if (boot) openSheet('imm · immediate (a constant)', [disp, keys, okb], 'Cancel', 'keypad', kctx);
  else openSheet('Immediate for line ' + (i + 1), [h('p', 'dim', 'A whole number from ' + min + ' to ' + max + ', baked into the instruction itself.'), disp, keys, nudge, okb], 'Cancel', 'keypad', kctx);
  keypadGet = () => s;
}
function confirmRestore() {
  const b = h('button', 'btn danger wide', 'Restore starter code');
  b.addEventListener('click', () => { closeSheet(); now(); ex.prog_load_start(); edited(); setStatus('Starter code restored.'); });
  openSheet('Restore program?', [h('p', null, 'This throws away your program for this puzzle and puts back the starting code. Stars you already earned stay.'), b], 'Cancel');
}

// ---------- settings, export, local tutor ----------
// ---------- bonus round: Bits ----------
function bitsUnlocked() {
  if (save.bits.unlocked) return true;
  let camp = nLessons > 0;
  for (let i = bootFirst; camp && i < ex.puzzle_count(); i++) if (!(ex.stars_get(i) & RES_WORKS)) camp = false;
  if (camp) return true;
  for (let i = 0; i <= ch1Last; i++) if (ex.stars_get(i) & RES_WORKS) return true;   // moved on to chapter 1: it is a bonus, never a gate
  return false;
}
function syncSoundBtn(on) { const b = $('sound-btn'); if (!b) return; b.textContent = on ? '🔊' : '🔇'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
function renderTabs() { $('ch-bits').textContent = 'Bits ⚡'; }
function openBits() {
  location.href = 'bits.html?v=20261217.118';
}
function openEmbeddedBits() {
  if (bitsOn) return;
  stopRun(); cancelBoot(); closeSheet(); bloom.steady('pc', null, CYBER, 0.45);
  if (bubOn) { bubOn = false; bub.hide(); }
  if (gridOn) { gridOn = false; grid.hide(); }
  if (worldOn) { worldOn = false; world.hide(); } mgOn = false; boot = false; bitsOn = true;
  applyChapter(); bits.show(); persist();
}
function openBubbles() {
  if (bubOn) return;
  stopRun(); cancelBoot(); closeSheet(); bloom.steady('pc', null, CYBER, 0.45);
  if (bitsOn) { bitsOn = false; bits.hide(); }
  if (gridOn) { gridOn = false; grid.hide(); }
  if (worldOn) { worldOn = false; world.hide(); } mgOn = false; boot = false; bubOn = true;
  applyChapter(); bub.show(); persist();
}
function openGrid() {
  if (gridOn) return;
  stopRun(); cancelBoot(); closeSheet(); bloom.steady('pc', null, CYBER, 0.45);
  if (bitsOn) { bitsOn = false; bits.hide(); }
  if (bubOn) { bubOn = false; bub.hide(); }
  if (worldOn) { worldOn = false; world.hide(); } mgOn = false; boot = false; gridOn = true;
  applyChapter(); grid.show(); persist();
}
function openModesSheet() {
  const body = h('div', 'modes-sheet');
  const addBtn = (label, fn, active) => {
    const b = h('button', 'btn ' + (active ? '' : 'ghost ') + 'modes-btn', label);
    b.type = 'button';
    b.addEventListener('click', () => { closeSheet(); fn(); });
    body.append(b);
  };
  const curCh = ex ? ex.puzzle_chapter(ex.puzzle_index()) : 1;
  addBtn('🗺 Map', openWorld, worldOn);
  addBtn('0 · Boot', () => openChapter(0), boot);
  addBtn('Bits ⚡', openBits, bitsOn);
  addBtn('Bubbles 🫧', openBubbles, bubOn);
  addBtn('Grid 8×8 ◼', openGrid, gridOn);
  addBtn('Refresh 🔋', () => { location.href = 'refresh.html?v=20261215.23'; }, false);
  addBtn('Chains 🔗', () => { location.href = 'chains.html?v=20261215.23'; }, false);
  addBtn('🌳 Skills', () => { location.href = 'skills.html?v=20261215.23'; }, false);
  addBtn('🎮 Mini', () => openMiniGames('odo'), mgOn);
  for (let ch = 1; ch <= 10; ch++) {
    addBtn(ch + ' · ' + PARTS[ch - 1], () => openChapter(ch), !boot && !bitsOn && !bubOn && !gridOn && !worldOn && !mgOn && curCh === ch);
  }
  openSheet('Switch Mode', [body], 'Close', 'modes');
}
function openSettings() {
  const on = h('input'); on.type = 'checkbox'; on.checked = !!save.tutor.on; on.id = 'tutor-on';
  const lab = h('label', 'check'); lab.append(on, h('span', null, 'Local tutor (llama.cpp / Ollama / LM Studio, OpenAI-compatible). Off by default; only sends when you tap Ask tutor.'));
  const url = h('input'); url.type = 'url'; url.value = save.tutor.url; url.spellcheck = false; url.autocomplete = 'off';
  const f = h('label', 'field'); f.append(h('span', null, 'Tutor endpoint'), url);
  const mdl = h('input'); mdl.type = 'text'; mdl.value = save.tutor.model || 'local'; mdl.spellcheck = false; mdl.autocomplete = 'off'; mdl.placeholder = 'auto / llama3.2:latest';
  const fm = h('label', 'field'); fm.append(h('span', null, 'Tutor model (blank or "local" auto-detects from /v1/models)'), mdl);
  const apply = () => {
    save.tutor.on = on.checked;
    save.tutor.url = url.value.trim() || 'http://localhost:8080/v1/chat/completions';
    save.tutor.model = mdl.value.trim() || 'local';
    persist();
    try {
      const prev = JSON.parse(localStorage.getItem('burnout_ai_cfg_v1') || '{}');
      localStorage.setItem('burnout_ai_cfg_v1', JSON.stringify(Object.assign(prev, { url: save.tutor.url, model: save.tutor.model })));
    } catch {}
    renderBrief();
  };
  on.addEventListener('change', apply); url.addEventListener('change', apply); mdl.addEventListener('change', apply);
  const th = h('div', 'themes');
  [['Soft', 'pastel, friendly (default)'], ['Focus', 'dark, flat, quiet'], ['Neon', 'glowing, original']].forEach(([label, sub], t) => {
    const tb = h('button', 'btn themebtn' + (ex.theme_get() === t ? ' on' : ' ghost')); tb.type = 'button';
    tb.append(h('b', null, label), h('small', null, sub));
    tb.addEventListener('click', () => { setTheme(t); openSettings(); });
    th.append(tb);
  });
  const thl = h('p', 'dim small', 'Look. Soft hides the technical details by default (binary rows, hex, pc and cycle counters, machine code); Focus and Neon show them. "Show details" at the top switches them on or off any time.');
  const snd = h('input'); snd.type = 'checkbox'; snd.checked = sfx.on; snd.id = 'bits-sound';
  const slab = h('label', 'check'); slab.append(snd, h('span', null, 'Sound effects (synthesised in your browser). Off by default.'));
  snd.addEventListener('change', () => { sfx.set(snd.checked); bits.setSound(snd.checked); });
  const exp = h('button', 'btn ghost wide', 'Export session (JSON)');
  exp.addEventListener('click', exportSession);
  const resetAll = h('button', 'btn ghost wide', '↺ Reset All Progress (All Games)');
  resetAll.type = 'button';
  resetAll.addEventListener('click', async () => {
    if (!confirm('Delete ALL saved BURNOUT progress across every game (Campaign, Refresh, Shared Bytes, Robot Calm, Mastery, Bits, Bubbles, Bit Puzzle, Chains, Bridge)? This cannot be undone.')) return;
    await resetAllBurnoutProgress();
    location.reload();
  });
  const note = h('p', 'dim small', 'Session data (events, skill mastery, stars) stays on this device unless you export it. Stored events: ' + save.history.length + '/' + HISTORY_CAP + '.');
  const about = h('p', 'dim small', 'About: Mini game logic based on Hexa by Wilyarti Howard. Font: Nunito (OFL). All visuals, robot sprites, and WebAudio sounds are procedural; zero third-party binary assets. See docs/ASSETS.md.');
  openSheet('Settings', [thl, th, slab, lab, f, fm, exp, resetAll, note, about], 'Done');
}
function sessionJson() {
  persist();
  const len = ex.export_json();
  const core = JSON.parse(new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ex.json_ptr(), len)));
  const names = []; for (let t = 0; t < EV_NAMES; t++) names.push(C.s('ev_name', t));
  core.history = save.history.map((e) => ({ t: e[0], type: names[e[1]] || e[1], puzzle: e[2], skill: e[3], a: e[4], b: e[5] }));
  core.exported_at = new Date().toISOString();
  return JSON.stringify(core, null, 1);
}
async function exportSession() {
  const text = sessionJson();
  let copied = false;
  try { await navigator.clipboard.writeText(text); copied = true; } catch (e) { /* clipboard blocked */ }
  try {
    const a = h('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'burnout-session-' + Date.now() + '.json'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { /* download blocked */ }
  setStatus(copied ? 'Session JSON copied and downloaded.' : 'Session JSON downloaded.', 'good');
}
async function tutorFetch(targetUrl, init, signal) {
  const method = (init && init.method) || 'GET';
  const body = init && init.body ? init.body : undefined;
  if (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) {
    try {
      const pr = await fetch(`${location.origin}/ai-proxy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({ url: targetUrl, method, body: body ? JSON.parse(body) : null }),
      });
      if (pr.status !== 404 && pr.status !== 405 && pr.status !== 501) return pr;
    } catch {}
  }
  return fetch(targetUrl, Object.assign({ signal }, init));
}
async function detectTutorModel(chatUrl, signal) {
  try {
    const u = new URL(chatUrl);
    u.pathname = '/v1/models';
    u.search = '';
    const res = await tutorFetch(u.toString(), { method: 'GET' }, signal);
    if (!res.ok) return '';
    const j = await res.json();
    const list = Array.isArray(j && j.data) ? j.data : (Array.isArray(j && j.models) ? j.models : []);
    const first = list[0];
    return (first && (first.id || first.name || first.model)) || '';
  } catch { return ''; }
}
async function askTutor() {
  const out = $('tutor-reply');
  out.className = 'tutor-reply'; out.textContent = 'Asking the tutor…';
  const names = []; for (let t = 0; t < EV_NAMES; t++) names.push(C.s('ev_name', t));
  const total = ex.log_total(), first = Math.max(0, total - 20, total - ex.log_cap());
  const ev = [];
  for (let q = first; q < total; q++) ev.push(names[ex.log_field(q, 1)] + '(' + ex.log_field(q, 4) + ',' + ex.log_field(q, 5) + ')');
  const mastery = []; for (let s = 0; s < ex.skill_count(); s++) mastery.push(C.s('skill_name', s) + '=' + ex.mastery_get(s).toFixed(2));
  const prog = []; for (let i = 0; i < ex.prog_len(); i++) prog.push(C.s('line_text', i));
  const p = ex.puzzle_index();
  const prompt = 'Puzzle: ' + C.s('puzzle_title', p) + '. Goal: ' + C.s('puzzle_goal') + '\nProgram (RISC-V RV32I):\n' + (prog.join('\n') || '(empty)') +
    '\nLast result: ' + C.s('check_msg') + '\nRecent events: ' + ev.join(' ') + '\nSkill mastery: ' + mastery.join(' ');
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 45000);
  try {
    let model = (save.tutor.model || '').trim();
    if (!model || model === 'local') {
      const detected = await detectTutorModel(save.tutor.url, ctl.signal);
      if (detected) { model = detected; save.tutor.model = detected; persist(); }
      else model = 'local';
    }
    const postChat = (m) => tutorFetch(save.tutor.url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: m, temperature: 0.3, max_tokens: 300,
        messages: [
          { role: 'system', content: 'You tutor a complete beginner learning RISC-V assembly through a puzzle game. Reply in plain text, under 100 words. Give one nudge or question, never the full solution.' },
          { role: 'user', content: prompt },
        ],
      }),
    }, ctl.signal);
    let res = await postChat(model);
    if (res.status === 404) {
      const detected = await detectTutorModel(save.tutor.url, ctl.signal);
      if (detected && detected !== model) {
        model = detected; save.tutor.model = detected; persist();
        res = await postChat(model);
      }
    }
    if (!res.ok) {
      let detail = 'HTTP ' + res.status;
      try {
        const ej = await res.json();
        const msg = ej && ((ej.error && ej.error.message) || ej.error || ej.message);
        if (msg) detail += ': ' + msg;
      } catch {}
      throw new Error(detail);
    }
    const j = await res.json();
    const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    out.textContent = typeof text === 'string' && text.trim() ? text.trim() : 'The tutor sent an empty reply.';
  } catch (e) {
    out.className = 'tutor-reply bad';
    out.textContent = 'Tutor unreachable at ' + save.tutor.url + ' (' + (e.name === 'AbortError' ? 'timed out' : (e.message || 'network error')) + '). Start a local model server there, or check endpoint/model in Settings.';
  } finally { clearTimeout(timer); }
}

// ---------- chapter 0: boot camp ----------
// Rounds per lesson: 0 watch (ghost hand plays the taps), 1 copy (only the next tap is live), 2 do (free; Hint highlights the next tap).
// Each tap runs its instruction at once: sources fly into the destination register. Correctness is graded by C (check()).
const readRegs = () => { const a = []; for (let r = 0; r < ex.reg_count(); r++) a.push(ex.reg_value(r)); return a; };
const outRegs = () => { const a = []; for (let r = 0; r < ex.reg_count(); r++) if (ex.reg_role(r) & 2) a.push(r); return a; };
const round = () => ex.puzzle_round(ex.puzzle_index());
const lockActive = () => boot && round() < 2;

function symText(i) {
  const op = ex.prog_op(i), a = (k) => ex.prog_arg(i, k), n = (k) => C.s('reg_name', a(k));
  switch (ex.pal_class(op)) {
    case 1: return n(0) + ' ← ' + a(1);
    case 2: return n(0) + ' ← ' + n(1) + (a(2) < 0 ? ' − ' + (-a(2)) : ' + ' + a(2));
    case 4: return n(0) + ' ← ' + n(1) + ' + ' + n(2);
    case 8: return n(0) + ' ← ' + n(1) + ' − ' + n(2);
    case 16: return n(0) + ' ← ' + n(1);
    default: return '';
  }
}

function cancelBoot() { cycling = false; demoSeq++; animSeq++; if (boxes) boxes.clearTokens(); const hd = $('hand'); if (hd) hd.hidden = true; passed = false; document.body.classList.remove('tutor-locked', 'tutor-guided'); }

function renderLessons(nav, cur) {
  for (let L = 0; L < nLessons; L++) {
    const first = bootFirst + L * 3;
    const chip = tpl('tpl-chip');
    let pips = '', done = 0;
    for (let r = 0; r < 3; r++) { const ok = !!(ex.stars_get(first + r) & RES_WORKS); done += ok; pips += ok ? '●' : '○'; }
    chip.querySelector('.cn').textContent = String(L + 1);
    chip.querySelector('.ct').textContent = C.s('puzzle_title', first);
    chip.querySelector('.cs').textContent = pips;
    const on = ex.puzzle_lesson(cur) === L;
    chip.classList.toggle('on', on); chip.classList.toggle('solved', !!(ex.stars_get(first + 2) & RES_WORKS));
    chip.setAttribute('aria-current', on ? 'true' : 'false');
    chip.addEventListener('click', () => { if (!on) selectPuzzle(first + 2); });
    nav.append(chip);
    if (on) requestAnimationFrame(() => { nav.scrollLeft = Math.max(0, chip.offsetLeft - nav.offsetLeft - 40); });
  }
}

function refreshGoals() { for (let r = 0; r < ex.reg_count(); r++) boxes.setGoal(r, ex.reg_role(r) & 2 ? ex.reg_want(r) | 0 : null); }
function renderBootSets() {
  const box = $('b-sets'), n = ex.puzzle_nsets();
  box.replaceChildren();
  if (n <= 1) { box.hidden = true; return; }
  box.hidden = false;
  box.append(h('span', null, 'Input set'));
  for (let s = 0; s < n; s++) {
    const b = h('button', shownSet === s ? 'on' : '', String(s + 1));
    b.setAttribute('aria-label', 'Input set ' + (s + 1));
    b.addEventListener('click', () => { animSeq++; boxes.clearTokens(); $('b-cap').textContent = ''; showSet(s); });
    box.append(b);
  }
}
// Load input set s: the same program runs on different IN values; goals and marks follow.
function showSet(s) {
  ex.log_mute(1); ex.dbg_reset(s);
  while (ex.dbg_status() === RUN_READY) ex.dbg_step();
  ex.log_mute(0);
  shownSet = s; refreshGoals();
  boxes.setAll(readRegs()); matchMarks(); renderBootSets();
  ex.log_mute(1); ex.dbg_reset(0); ex.log_mute(0);
}
function renderBootCard() {
  const p = ex.puzzle_index(), r = ex.puzzle_round(p), first = p - r;
  $('b-line').textContent = C.s('puzzle_line');
  $('b-cap').textContent = '';
  renderBootSets();
  [...$('phases').children].forEach((s, k) => { s.classList.toggle('on', k === r); s.classList.toggle('done', k !== r && !!(ex.stars_get(first + k) & RES_WORKS)); });
  renderPuzzles(); renderBoard(); renderProg();
  renderBootBar();
}
function nextInfo() {
  const p = ex.puzzle_index(), q = p + 1;
  if (q >= ex.puzzle_count() || ex.puzzle_chapter(q) !== 0) return { to: 67, label: 'Chapter 1 · Gates' };
  if (ex.puzzle_lesson(q) !== ex.puzzle_lesson(p)) return { to: q + (2 - ex.puzzle_round(q)), label: 'Next lesson' };
  return { to: q, label: ['Watch', 'Copy', 'Do'][ex.puzzle_round(q)] };
}
function renderBootBar() {
  for (const id of ['b0-reset', 'b0-hint', 'b0-check']) $(id).hidden = passed && !cycling;
  $('b0-next').hidden = !passed || cycling;
  if (passed) $('b0-nexttxt').textContent = nextInfo().label;
}

function startBootRound() {
  const n = ex.reg_count(), names = [];
  for (let r = 0; r < n; r++) names.push(C.s('reg_name', r));
  const roles = []; for (let r = 0; r < n; r++) roles.push(ex.reg_role(r));
  boxes.build(n, names, roles);
  ex.log_mute(1); ex.dbg_reset(0); ex.log_mute(0);
  shownSet = 0; refreshGoals();
  boxes.setAll(readRegs());
  renderBootCard();
  if (ex.prog_len()) liveRun(0);          // a starter program runs once so its effect is visible
  if (round() === 0) runDemo();
  applyGuide();
}

// Run the whole program from reset: lines before 'focus' instantly, line 'focus' animated, the rest instantly.
function liveRun(focus) {
  const seq = ++animSeq, alive = () => seq === animSeq;
  animP = (async () => {
    boxes.clearTokens();
    $('b-cap').textContent = '';
    const len = ex.prog_len(), upto = focus >= 0 && focus < len ? focus : len, n = ex.reg_count();
    ex.log_mute(1); ex.dbg_reset(0);
    if (shownSet !== 0) { shownSet = 0; refreshGoals(); renderBootSets(); }
    for (let j = 0; j < upto && ex.dbg_status() === RUN_READY; j++) ex.dbg_step();
    const before = readRegs();
    ex.log_mute(0);
    boxes.setAll(before);
    outRegs().forEach((r) => boxes.mark(r, (before[r] >>> 0) === (ex.reg_want(r) >>> 0) ? 'ok' : ''));
    if (upto < len && ex.dbg_status() === RUN_READY) {
      const pc = ex.dbg_pc(), op = ex.prog_op(pc), a = (k) => ex.prog_arg(pc, k), lineEl = lineEls[pc];
      const reg = (k) => ({ el: boxes.box(a(k)), val: before[a(k)], color: regRgb(a(k), n) });
      const imm = (k) => ({ el: lineEl.querySelectorAll('.arg')[k], val: a(k), color: GOLD });
      let srcs = [];
      switch (ex.pal_class(op)) {
        case 1: srcs = [imm(1)]; break;
        case 2: srcs = [reg(1), imm(2)]; break;
        case 4: srcs = [reg(1), reg(2)]; break;
        case 8: srcs = [reg(1), Object.assign(reg(2), { text: '−' + before[a(2)] })]; break;
        case 16: srcs = [reg(1)]; break;
        default: break;
      }
      now();
      ex.dbg_step();
      const rd = a(0), info = { rd, srcs, result: ex.reg_value(rd), discarded: !!(ex.reg_discarded() & 1) };
      lineEls.forEach((l) => l.classList.remove('cur')); if (lineEl) { lineEl.classList.add('cur'); bloom.pulse(lineEl, classRgb(ex.pal_class(op)), { amp: 1.0, dur: 600 }); }
      await boxes.play(info, alive);
      if (!alive()) return;
      lineEls.forEach((l) => l.classList.remove('cur'));
    }
    ex.log_mute(1);
    while (ex.dbg_status() === RUN_READY) ex.dbg_step();
    ex.log_mute(0);
    boxes.setAll(readRegs());
    afterRun();
  })();
  return animP;
}

function matchMarks() {
  let all = true;
  const outs = outRegs();
  for (const r of outs) { const ok = (ex.reg_value(r) >>> 0) === (ex.reg_want(r) >>> 0); boxes.mark(r, ok ? 'ok' : ''); all = all && ok; }
  return all && outs.length > 0;
}
function afterRun() {
  if (!matchMarks() || !ex.prog_len()) return;
  now();
  const res = ex.check(); sfx.drain();    // C grades every input set; a hard-coded answer fails the other one
  persist();
  if (res & RES_WORKS) bootPassed(); else showMismatch(ex.check_fail_set());
}
function showMismatch(set) {
  ex.log_mute(1); ex.dbg_reset(set);
  while (ex.dbg_status() === RUN_READY) ex.dbg_step();
  ex.log_mute(0);
  shownSet = set; refreshGoals(); renderBootSets();
  boxes.setAll(readRegs());
  for (const r of outRegs()) boxes.mark(r, (ex.reg_value(r) >>> 0) === (ex.reg_want(r) >>> 0) ? 'ok' : 'bad');
  $('b-cap').textContent = ex.puzzle_nsets() > 1 ? 'input set ' + (set + 1) + ' of ' + ex.puzzle_nsets() + ' fails' : '';
  if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
  ex.log_mute(1); ex.dbg_reset(0); ex.log_mute(0);
}
function bootCheck() {
  now();
  animSeq++; boxes.clearTokens();         // settle any animation, then grade what is on screen
  const res = ex.check(); sfx.drain(); persist();
  if (res & RES_WORKS) { ex.log_mute(1); ex.dbg_reset(0); while (ex.dbg_status() === RUN_READY) ex.dbg_step(); ex.log_mute(0); boxes.setAll(readRegs()); matchMarks(); bootPassed(); }
  else showMismatch(ex.check_fail_set());
}
let cycling = false;
function bootPassed() {
  if (passed) return;
  passed = true;
  const p = ex.puzzle_index(), my = animSeq;
  recordLearnedPuzzle(p);
  if (ex.puzzle_round(p) === 0) { now(); ex.log_event(EV_DEMO_DONE, p, 0); }
  persist();
  renderPuzzles(); renderBootCard();
  $('phases').children[ex.puzzle_round(p)].classList.add('done');
  const n = ex.puzzle_nsets();
  cycling = n > 1; renderBootBar();
  (async () => {                       // show the same program running on every input set
    for (let s = 1; s < n && cycling; s++) { await boxes.sleep(900); if (my !== animSeq) { cycling = false; return; } showSet(s); }
    if (n > 1) { await boxes.sleep(1000); if (my === animSeq) showSet(0); }
    cycling = false; renderBootBar(); applyGuide();
  })();
  applyGuide();
}
function bootNext() { const nx = nextInfo(); selectPuzzle(nx.to); }

// ---------- tap guide ----------
function guideTarget() {
  if (!ex) return null;
  if (boot && passed) return cycling ? null : $('b0-next');
  const g = ex.guide_next();
  if (g === GD_NONE) return null;
  const a = ex.guide_a(), b = ex.guide_b(), c = ex.guide_c();
  const sb = $('sheet-body'), close = $('sheet-close');
  if (g === GD_DONE) return sheetOpen ? close : (boot ? $('b0-check') : $('b-test'));
  if (sheetOpen) {
    if (sheetKind === 'palette') {
      const want = (g === GD_ADD && sheetCtx.mode === 'add') || (g === GD_OP && sheetCtx.mode === 'change');
      return (want && sb.querySelector('[data-op="' + b + '"]')) || close;
    }
    if (sheetKind === 'reg') return (g === GD_ARG && sheetCtx.i === a && sheetCtx.k === b && sb.querySelector('[data-reg="' + c + '"]')) || close;
    if (sheetKind === 'keypad') {
      if (!(g === GD_ARG && sheetCtx.i === a && sheetCtx.k === b)) return close;
      const tgt = String(c), s = keypadGet ? keypadGet() : '0', base = s === '0' ? '' : s;
      if (s === tgt) return sb.querySelector('[data-act="set"]');
      const key = tgt.startsWith(base) && tgt.length > base.length ? tgt[base.length] : '⌫';
      return sb.querySelector('[data-key="' + key + '"]') || close;
    }
    if (sheetKind === 'menu') {
      if (g === GD_OP && sheetCtx.i === a) return sb.querySelector('[data-act="change"]');
      if (g === GD_DELETE && sheetCtx.i === a) return sb.querySelector('[data-act="delete"]');
    }
    return close;
  }
  switch (g) {
    case GD_ADD: return $('add');
    case GD_OP: case GD_DELETE: return lineEls[a] ? lineEls[a].querySelector('.mn') : null;
    case GD_ARG: return lineEls[a] ? lineEls[a].querySelectorAll('.arg')[b] : null;
    default: return null;
  }
}
function syncTutorUi() {
  const isWatch = boot && round() === 0 && !passed;
  const isCopy = boot && round() === 1 && !passed;
  document.body.classList.toggle('tutor-locked', isWatch);
  document.body.classList.toggle('tutor-guided', isCopy);
  const bar = $('boot-tutor'), txt = $('boot-tutor-txt'), sk = $('boot-skip');
  if (bar && txt && sk) {
    if (isWatch) {
      bar.hidden = false;
      txt.textContent = '🎓 Tutor mode · Watching (controls locked)';
      sk.textContent = 'Skip tutor ✕';
    } else if (isCopy) {
      bar.hidden = false;
      txt.textContent = '🎓 Tutor mode · Guided copy';
      sk.textContent = 'Skip to Do ✕';
    } else if (boot && hintShown) {
      bar.hidden = false;
      txt.textContent = '💡 Tip active · Follow the highlight';
      sk.textContent = 'Cancel tip ✕';
    } else {
      bar.hidden = true;
    }
  }
  const ctip = $('p-cancel-tip');
  if (ctip) ctip.hidden = boot || !(hintShown || $('p-hintbox').open);
}
function skipBootTutor() {
  if (!boot) { cancelTip(); return; }
  const r = round();
  if (r < 2) {
    const p = ex.puzzle_index(), doIdx = p + (2 - r);
    closeSheet(); cancelBoot();
    selectPuzzle(doIdx);
  } else {
    cancelTip();
  }
}
function cancelTip() {
  hintShown = false; demoSeq++;
  const hd = $('hand'); if (hd) hd.hidden = true;
  if ($('p-hintbox')) $('p-hintbox').open = false;
  applyGuide();
}
function applyGuide() {
  document.querySelectorAll('.guide').forEach((e) => e.classList.remove('guide'));
  guideEl = null;
  const lock = lockActive() && !!ex.puzzle_nsol();
  $('progcard').classList.toggle('locked', lock); $('sheet').classList.toggle('locked', lock);
  syncTutorUi();
  if (!ex || !(hintShown || lock)) return;
  const t = guideTarget();
  if (t) { t.classList.add('guide'); guideEl = t; }
}
// copy and watch rounds: only the highlighted control reacts (the demo's own taps are let through)
function lockTaps(e) {
  if (!lockActive() || demoClicking || !ex || e.target.nodeType !== 1) return;
  if (!e.target.closest('#progcard, #sheet-body, #b0-check')) return;
  if (guideEl && guideEl.contains(e.target)) return;
  e.stopPropagation(); e.preventDefault();
  if (guideEl) { guideEl.classList.remove('flicker'); void guideEl.offsetWidth; guideEl.classList.add('flicker'); setTimeout(() => guideEl && guideEl.classList.remove('flicker'), 700); }
}
function moveHand(el) {
  const hd = $('hand'), r = el.getBoundingClientRect();
  hd.hidden = false;
  hd.style.left = (r.left + r.width / 2) + 'px'; hd.style.top = (r.top + r.height / 2) + 'px';
}
function onHint() {
  now(); const lvl = ex.hint_use(); hintShown = true; persist();
  applyGuide();
  if (guideEl && lvl >= 2) {      // second hint onward: also point a finger at it
    if (!guideEl.closest('#sheet')) guideEl.scrollIntoView({ block: 'center' });
    moveHand(guideEl); const my = ++demoSeq; setTimeout(() => { if (my === demoSeq) $('hand').hidden = true; }, 2600);
  }
}
async function runDemo() {
  const my = ++demoSeq, sleep = boxes.sleep, hd = $('hand');
  await sleep(700);
  for (let n = 0; n < 40 && my === demoSeq && !passed; n++) {
    await animP;
    if (my !== demoSeq) return;
    const t = guideTarget();
    if (!t || t === $('b0-check') || t === $('b0-next')) break;
    if (!t.closest('#sheet')) t.scrollIntoView({ block: 'center' });
    moveHand(t);
    await sleep(750);
    if (my !== demoSeq) return;
    restartTap(hd);
    await sleep(260);
    demoClicking = true; try { t.click(); } finally { demoClicking = false; }
    await sleep(500);
  }
  if (my === demoSeq) { await animP; hd.hidden = true; }
}
function restartTap(el) { el.classList.remove('tap'); void el.offsetWidth; el.classList.add('tap'); }

main();
