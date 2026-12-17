// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Bonus round "Bits". Thin view over core/mini_bits.c (all game state is in C): draws the field on a 2D canvas,
// handles taps, and synthesises sound with WebAudio. Procedural visuals and audio only, no image or sound files.
// Mini game logic based on Hexa by Wilyarti Howard.
import { makeOpIcon } from './op_icons.js?v=20261217.104';
import { css, ramp, PASTELS, CYBER, ACID, HOTPINK, FAULT } from './palette.js?v=20261215.23';
import { drawRobot } from './world.js?v=20261215.23';
import { addRobotCalm, recordBitBash } from './hub_economy.js?v=20261217.118';

const MBE_FLIP = 1, MBE_REJECT = 2, MBE_FIRE = 3, MBE_POP = 4, MBE_OVER = 6;
const PK_DEAD = 0, PK_FALLING = 1, PK_LOCKED = 2;
const NPK = 5, NBITS = 8, MISSILE_MS = 220;
let FIELD_H = 200; const CPU_H = 24, CHIP_W = 56, CHIP_H = 40;
const UNLOCK_POPS = 5;                         // calm pops before the optional timed round opens
const MODES = ['Timed', 'Calm'];               // index = MB_TIMED, MB_CALM in C
const SOFT_INK = '#2E3440';
// Exact RING p_rainbow stops from vis_core.c sampled across bits 7..0 (cyan/ultraviolet/green/yellow/orange/pink/magenta)
const NEON_KEYS = ['#FF00CC', '#FF006C', '#FF3322', '#FF9700', '#C1F306', '#2DFF46', '#11E3FF', '#9D00FF'];
const RISC_OPS = [
  [1, 'slli',    '<< 1',           'slli x5, x5, 1',  '#11E3FF'],
  [2, 'srli',    '>> 1',           'srli x5, x5, 1',  '#2DFF46'],
  [3, 'xori 1',  '^ 1',            'xori x5, x5, 1',  '#FF00CC'],
  [4, 'ori 1',   '| 1',            'ori x5, x5, 1',   '#C1F306'],
  [5, 'andi -2', 'clear last bit', 'andi x5, x5, -2', '#FF9700'],
  [6, 'xori -1', 'not (~x5)',      'xori x5, x5, -1', '#9D00FF'],
  [7, 'addi 1',  '+ 1',            'addi x5, x5, 1',  '#FFE600'],
  [8, 'xor 0',   'clr (x5^x5)',    'xor x5, x5, x5',  '#FF006C'],
];
const MBO_AND = 1, MBO_OR = 2, MBO_XOR = 4, MBO_SLLI = 8, MBO_SRLI = 16;
const COL_STAGES = [
  [0, 'AND',   'AND keeps a bit only where both rows have a 1'],
  [1, 'OR',    'OR sets a bit wherever either row has a 1'],
  [2, 'XOR',   'XOR flips a bit wherever the mask has a 1'],
  [3, 'Mixed', 'Mixed: clear unwanted bits with AND, then set missing bits with OR'],
  [4, 'Shift', 'Shift: slide the 1-bit mask with slli/srli, then set it with OR'],
];
const COL_OPS = [
  [MBO_AND,  'and',  'clear bits', '#FF9700'],
  [MBO_OR,   'or',   'set bits',   '#C1F306'],
  [MBO_XOR,  'xor',  'flip bits',  '#FF00CC'],
  [MBO_SLLI, 'slli', 'x7 << 1',    '#11E3FF'],
  [MBO_SRLI, 'srli', 'x7 >> 1',    '#2DFF46'],
];
const addStressRelief = (pts) => {
  addRobotCalm(pts, 'in_bits');
  recordBitBash({ kind: 'pop', gameId: 'in_bits', inputMode: 'keys', bitsUsed: 8 });
};
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const hex2 = (v) => '0x' + (v & 255).toString(16).toUpperCase().padStart(2, '0');
const bin8 = (v) => (v & 255).toString(2).padStart(8, '0').replace(/(.{4})(?=.)/g, '$1 ');
function sums(v, isHex = false) {
  if (isHex) {
    const hi = (v >> 4) & 15, lo = v & 15;
    return hi + ' × 16 + ' + lo + ' = ' + v + ' = ' + hex2(v);
  }
  const parts = [];
  for (let b = NBITS - 1; b >= 0; b--) if ((v >> b) & 1) parts.push(1 << b);
  return parts.length > 1 ? parts.join(' + ') + ' = ' + v : (parts.length ? 'only the ' + v + ' column is on = ' + v : '0');
}

// ---------- WebAudio synth: a click for a flip, a zap, a burst, a game-over fall. Off until the player turns it on. ----------
// Soft uses sine/triangle (kind, bell-like); the other themes use the sharper square/saw voices.
function createAudio() {
  let ctx = null, master = null, noise = null, on = false, soft = true;
  const ensure = () => {
    if (!on) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.2; master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noise.getChannelData(0); let x = 1;
      for (let i = 0; i < d.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; d[i] = ((x >>> 0) / 4294967296) * 2 - 1; }
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  const tone = (type, f0, f1, dur, vol, delay = 0) => {
    const c = ensure(); if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  };
  const hiss = (dur, f, vol) => {
    const c = ensure(); if (!c) return;
    const t = c.currentTime, s = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise; flt.type = 'bandpass'; flt.frequency.setValueAtTime(f, t); flt.frequency.exponentialRampToValueAtTime(f / 6, t + dur); flt.Q.value = 0.8;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(flt); flt.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
  };
  return {
    set(v) { on = !!v; if (on) ensure(); },
    get on() { return on; },
    soft(v) { soft = !!v; },
    flip(bitOn) { if (soft) tone('sine', bitOn ? 660 : 494, bitOn ? 700 : 470, 0.09, 0.4); else tone('square', bitOn ? 1040 : 620, bitOn ? 1240 : 480, 0.045, 0.35); },
    reject() { if (soft) tone('triangle', 220, 190, 0.12, 0.3); else tone('sawtooth', 150, 100, 0.09, 0.3); },
    zap() { if (soft) { tone('sine', 523, 1047, 0.18, 0.35); } else { tone('sawtooth', 1800, 160, 0.2, 0.4); tone('square', 900, 90, 0.2, 0.15); } },
    burst() {
      if (soft) { tone('sine', 784, 784, 0.25, 0.4); tone('sine', 988, 988, 0.3, 0.35, 0.07); tone('sine', 1319, 1319, 0.4, 0.3, 0.14); hiss(0.12, 4000, 0.15); }
      else { hiss(0.38, 3200, 0.9); tone('sine', 190, 45, 0.3, 0.7); tone('triangle', 660, 990, 0.12, 0.25, 0.05); }
    },
    over() { if (soft) { tone('sine', 392, 330, 0.3, 0.35); tone('sine', 330, 262, 0.5, 0.3, 0.25); } else { tone('sawtooth', 330, 120, 0.5, 0.45); tone('square', 247, 70, 0.7, 0.35, 0.18); hiss(0.6, 900, 0.5); } },
  };
}

// ---------- the view ----------
export function createBits({ ex, bloom, root, store, persist, look, onSound, lockin }) {
  const audio = createAudio();
  audio.set(store().sound);
  let active = false, raf = 0, lastTs = 0, started = false;
  let overlay = 'intro';                       // intro | teach | over | paused | none
  let popMsg = '', popUntil = 0;
  const parts = [], rings = [];                // particles and shock rings (view only)
  const lastPx = [];                           // last drawn centre of each packet, for the burst
  let flash = 0, lastPop = 0, lastHit = 0, lastCombo = 0, lastComboUntil = 0, newBest = false;
  let codeLog = [], colHintOn = false, colAnimSeq = 0;
  let seen = { reg: -1, mask: -1, score: -1, level: -1, list: '', colKey: '' };
  const cache = {};
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const noun = () => (look() === 0 ? 'balloon' : 'packet');
  const fontFamily = () => (look() === 0 ? 'Nunito, ui-rounded, system-ui, sans-serif' : 'ui-monospace, Menlo, monospace');

  // DOM
  const hud = h('div', 'bhud');
  const hScore = h('span', 'bscore mono'), hBest = h('span', 'bbest mono'), hInfo = h('span', 'binfo mono');
  const clkWrap = h('div', 'ng-clk bits-clk mono');
  const clkLabel = h('span', 'ng-clk-lbl', 'CLK 0/14 (drop in 14 ops)');
  const clkTrack = h('div', 'ng-clk-track');
  const clkFill = h('div', 'ng-clk-fill');
  clkTrack.append(clkFill);
  clkWrap.append(clkLabel, clkTrack);
  hud.append(hScore, hBest, hInfo);
  const stage = h('div', 'bstage');
  const canvas = h('canvas', 'bfield'); canvas.setAttribute('aria-hidden', 'true');
  const ov = h('div', 'bov');
  stage.append(canvas, ov);
  const live = h('ul', 'sr-only'); live.id = 'bits-packets'; live.setAttribute('aria-label', 'Numbers on the field');
  const regrow = h('div', 'bregrow');
  const rname = h('span', 'rname mono', 'x5'), rdec = h('span', 'brdec mono', '0'), rhex = h('span', 'brhex mono', '0x00'), rbin = h('span', 'brbin mono', '0000 0000');
  regrow.append(rname, rdec, rhex, rbin);
  const sumline = h('p', 'bsum mono'); sumline.setAttribute('aria-live', 'polite');
  const sw = h('div', 'bswitches');
  const swEl = [], swHex = [h('span', 'bhex mono', '0'), h('span', 'bhex mono', '0')];
  const swRow = h('div', 'bnib-all');
  for (let b = 7; b >= 0; b--) {
    const colWrap = h('div', 'bsw-col ' + (b >= 4 ? 'hi' : 'lo'));
    const wLab = h('span', 'bw mono', String(1 << b));
    const btn = h('button', 'bsw ' + (b >= 4 ? 'hi' : 'lo')); btn.type = 'button'; btn.dataset.bit = String(b);
    btn.append(h('span', 'bv mono', '0'));
    btn.style.setProperty('--c', css(ramp('cyber', b / 7)));
    colWrap.style.setProperty('--nc', NEON_KEYS[b]);
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(b); });
    btn.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(b); } });
    swEl[b] = btn; btn._wLab = wLab;
    colWrap.append(wLab, btn);
    swRow.append(colWrap);
  }
  const riscGrid = h('div', 'brisc'); riscGrid.hidden = true;
  for (const [op, mn, sub, asm, col] of RISC_OPS) {
    const b = h('button', 'brisc-btn mono'); b.type = 'button';
    b.style.setProperty('--nc', col);
    b.setAttribute('aria-label', asm);
    b.append(h('b', null, mn), h('small', null, sub));
    b.addEventListener('click', () => tapOp(op, asm));
    riscGrid.append(b);
  }
  sw.append(swRow, riscGrid);
  const bunker = h('div', 'bbunker');
  const bnkScore = h('div', 'bnk-lcd mono', '00');
  const bnkRoom = h('div', 'bnk-room');
  bnkRoom.append(h('span', 'bnk-door'), h('span', 'bnk-bot', '🤖'));
  const bnkMon = h('div', 'bnk-mon mono');
  bnkMon.append(rdec, rhex);
  bunker.append(bnkScore, bnkRoom, bnkMon);
  const comboBar = h('div', 'bcombo mono'); comboBar.setAttribute('aria-live', 'polite');
  const comboTxt = h('span', 'bcombo-txt', 'Aim for the 🎯 closest target');
  const comboBits = h('span', 'bcombo-bits');
  comboBar.append(comboTxt, comboBits);
  const ctl = h('div', 'bctl');
  const bRestart = h('button', 'btn ghost small', 'Menu'), bMode = h('button', 'btn ghost small'), bFmt = h('button', 'btn ghost small'), bEnc = h('button', 'btn ghost small'), bTarget = h('button', 'btn ghost small'), bSound = h('button', 'btn ghost small');
  for (const b of [bRestart, bMode, bFmt, bEnc, bTarget, bSound]) b.type = 'button';
  ctl.append(bRestart, bMode, bFmt, bEnc, bTarget, bSound);
  // Column-aligned x6 (seed) + x7 (mask) -> x5 (result) workbench (Issue #28)
  const colBox = h('div', 'bcolbox'); colBox.hidden = true;
  const stRow = h('div', 'bcol-stages');
  const stBtns = [];
  for (const [id, name] of COL_STAGES) {
    const b = h('button', 'bcol-st mono', name); b.type = 'button';
    b.addEventListener('click', () => { store().stage = id; persist(); if (started && isCol()) begin(); else { syncEncUi(); renderOverlay(); } });
    stBtns[id] = b; stRow.append(b);
  }
  const parBadge = h('span', 'bcol-par mono', 'Par 1');
  stRow.append(parBadge);
  const codeStrip = h('div', 'bcol-code mono');
  const colGrid = h('div', 'bcol-grid');
  const mkRow = (tag, cls) => {
    const row = h('div', 'bcol-row ' + cls);
    const lab = h('span', 'bcol-rlab mono', tag);
    row.append(lab);
    return { row, lab };
  };
  const hdrRow = mkRow('bit', 'hdr');
  for (let b = 7; b >= 0; b--) hdrRow.row.append(h('span', 'bcol-w mono', String(1 << b)));
  const seedRow = mkRow('x6', 'seed'), maskRow = mkRow('x7', 'mask'), resRow = mkRow('x5', 'res');
  const seedCells = [], maskBtns = [], resCells = [];
  for (let b = 7; b >= 0; b--) {
    const sc = h('span', 'bcol-cell seed mono', '0'); seedCells[b] = sc; seedRow.row.append(sc);
    const mb = h('button', 'bcol-cell mask mono', '0'); mb.type = 'button';
    mb.style.setProperty('--nc', NEON_KEYS[b]);
    mb.addEventListener('click', () => tapMask(b));
    maskBtns[b] = mb; maskRow.row.append(mb);
    const rc = h('span', 'bcol-cell res mono', '0'); rc.style.setProperty('--nc', NEON_KEYS[b]); resCells[b] = rc; resRow.row.append(rc);
  }
  colGrid.append(hdrRow.row, seedRow.row, maskRow.row, resRow.row);
  const colOpsRow = h('div', 'bcol-ops');
  const colOpBtns = {};
  for (const [bit, mn, sub, nc] of COL_OPS) {
    const b = h('button', 'bcol-op mono'); b.type = 'button'; b.style.setProperty('--nc', nc);
    const ic = makeOpIcon(mn, 'op-ic bcol-op-ic');
    if (ic) b.append(ic);
    b.append(h('b', null, mn), h('small', null, sub));
    b.addEventListener('click', () => tapColOp(bit, mn));
    colOpBtns[bit] = b; colOpsRow.append(b);
  }
  const bColClr = h('button', 'bcol-op mono'); bColClr.type = 'button'; bColClr.style.setProperty('--nc', '#FF006C');
  bColClr.append(h('b', null, 'xor 0'), h('small', null, 'clr x5'));
  bColClr.addEventListener('click', () => { if (!started || overlay !== 'none') return; ex.bits_col_reset(); colHintOn = false; resetCodeLog('xor x5, x5, x5'); seen.colKey = ''; syncDom(performance.now()); });
  const bColHint = h('button', 'bcol-op hint mono'); bColHint.type = 'button'; bColHint.style.setProperty('--nc', '#FFE600');
  bColHint.append(h('b', null, '💡'), h('small', null, 'Hint'));
  bColHint.addEventListener('click', () => { if (!started || overlay !== 'none') return; colHintOn = !colHintOn; seen.colKey = ''; syncDom(performance.now()); });
  colOpsRow.append(bColClr, bColHint);
  const colRule = h('div', 'bcol-rule', COL_STAGES[0][2]);
  colBox.append(stRow, colRule, codeStrip, colGrid, colOpsRow);
  const legend = h('p', 'legend', 'Tap neon keys to build register x5. Glowing = 1, dark = 0.');
  root.replaceChildren(hud, clkWrap, stage, live, bunker, comboBar, colBox, sw, sumline, ctl, legend);

  const ctx2d = canvas.getContext('2d');
  let W = 340, dpr = 1;
  function resize() {
    const r = stage.getBoundingClientRect();
    if (!r.width) return;
    W = Math.round(r.width); dpr = Math.min(2, window.devicePixelRatio || 1);
    FIELD_H = Math.max(150, Math.min(205, Math.round(window.innerHeight * 0.23)));
    canvas.style.height = FIELD_H + 'px';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(FIELD_H * dpr);
  }

  // ---------- game control ----------
  const mode = () => (store().mode === 0 && store().timedOpen ? 0 : 1);
  const isHex = () => ex.bits_format() === 1;
  const isClosest = () => store().closest !== false;
  const isRisc = () => store().enc === 'risc';
  const isCol = () => !store().enc || store().enc === 'col';
  const colStage = () => Math.max(0, Math.min(4, store().stage | 0));
  function resetCodeLog(initial) {
    codeLog = [];
    if (initial) codeLog.push(initial);
    if (colStage() === 4) codeLog.push('li x7, 1');
    renderCodeStrip();
  }
  function pushCode(instr, replaceLi = false) {
    if (replaceLi && codeLog.length && codeLog[codeLog.length - 1].startsWith('li x7, ')) codeLog[codeLog.length - 1] = instr;
    else codeLog.push(instr);
    if (codeLog.length > 8) codeLog.shift();
    renderCodeStrip();
  }
  function renderCodeStrip() {
    codeStrip.replaceChildren();
    if (!codeLog.length) { codeStrip.append(h('span', 'bcol-empty', 'Tap x7 mask bits → commits li x7, imm · then tap an op')); return; }
    for (const ln of codeLog) codeStrip.append(h('span', 'bcol-chip', ln));
  }
  function animateCols() {
    if (reducedMotion()) return;
    const my = ++colAnimSeq;
    for (let b = 7; b >= 0; b--) {
      const delay = (7 - b) * 32;
      setTimeout(() => {
        if (my !== colAnimSeq) return;
        const el = resCells[b];
        el.classList.remove('col-wave'); void el.offsetWidth; el.classList.add('col-wave');
      }, delay);
    }
  }
  function syncEncUi() {
    const c = isCol(), r = isRisc();
    colBox.hidden = !c;
    sw.hidden = c;
    riscGrid.hidden = !r;
    sw.classList.toggle('risc-mode', r);
    legend.textContent = c
      ? 'x6 seed (locked) + x7 mask (tap bits → li x7) → x5 result, column by column.'
      : r
        ? 'RV32I ops on x5 (xori -1 = not, andi -2 = clear last bit, xor x5,x5,x5 = clr).'
        : 'Tap neon keys to build register x5. Glowing = 1, dark = 0.';
  }
  function renderCombo() {
    comboBits.replaceChildren();
    if (!lastCombo) {
      comboBar.classList.remove('has');
      comboTxt.textContent = isClosest() ? '🎯 Closest target locked — last hit combo appears here' : 'Last hit combo appears here';
      return;
    }
    comboBar.classList.add('has');
    comboTxt.textContent = '✓ ' + (isHex() ? sums(lastCombo, true) : sums(lastCombo));
    for (let b = NBITS - 1; b >= 0; b--) {
      const on = (lastCombo >> b) & 1;
      const pill = h('span', 'bcb ' + (b >= 4 ? 'hi' : 'lo') + (on ? ' on' : ''), on ? '1' : '0'); pill.style.setProperty('--nc', NEON_KEYS[b]);
      comboBits.append(pill);
      if (b === 4) comboBits.append(h('span', 'bcb-gap', '·'));
    }
  }      // calm unless the player opened the timed round
  const best = () => store().best[mode()] | 0;
  function seedNow() {
    const q = new URLSearchParams(location.search).get('seed');
    return q ? (parseInt(q, 10) >>> 0) || 1 : (Date.now() ^ ((Math.random() * 4294967296) >>> 0)) >>> 0 || 1;
  }
  function begin() {
    ex.bits_set_closest(isClosest() ? 1 : 0);
    ex.bits_set_clock_mode(1);
    if (isCol()) ex.bits_start_col(mode(), colStage(), seedNow());
    else ex.bits_start(mode(), seedNow());
    started = true; newBest = false; overlay = 'none'; popMsg = ''; lastCombo = 0; lastComboUntil = 0; flash = 0; parts.length = 0; rings.length = 0; colHintOn = false;
    resetCodeLog();
    renderCombo();
    seen = { reg: -1, mask: -1, score: -1, level: -1, list: '', colKey: '' }; cache.line = null;
    syncEncUi(); renderOverlay(); labels(); wake();
  }
  function tapMask(b) {
    if (!started || overlay !== 'none' || !isCol()) return;
    if (ex.bits_mask_toggle(b)) {
      pushCode('li x7, ' + ex.bits_mask_reg(), true);
      seen.colKey = '';
    }
    wake();
  }
  function tapColOp(bit, mn) {
    if (!started || overlay !== 'none' || !isCol()) return;
    const srcReg = ex.bits_x5_live() ? 'x5' : 'x6';
    if (ex.bits_col_op(bit)) {
      const asm = (bit === MBO_SLLI || bit === MBO_SRLI) ? (mn + ' x7, x7, 1') : (mn + ' x5, ' + srcReg + ', x7');
      pushCode(asm, false);
      if (bit === MBO_AND || bit === MBO_OR || bit === MBO_XOR) animateCols();
      seen.colKey = '';
    }
    wake();
  }
  function tap(b) {
    if (!started || overlay !== 'none' || isRisc()) return;
    ex.bits_toggle(b);                          // flips, rejects (disabled switch) and fires are events
    wake();
  }
  function tapOp(op, asm) {
    if (!started || overlay !== 'none') return;
    if (ex.bits_op(op)) { popMsg = asm; popUntil = performance.now() + 2500; pushCode(asm, false); }
    wake();
  }
  function setMode(m) { store().mode = m; persist(); labels(); }
  function note(text) { popMsg = text; popUntil = performance.now() + 4500; cache.line = null; syncDom(performance.now()); }
  function toMenu() { overlay = 'intro'; started = false; renderOverlay(); resetDom(); wake(); }

  // ---------- overlays ----------
  function btn(label, fn, cls = 'btn') { const b = h('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function renderOverlay() {
    ov.replaceChildren(); ov.hidden = overlay === 'none'; ov.dataset.kind = overlay;
    stage.classList.toggle('has-ov', overlay !== 'none');
    if (overlay === 'none') return;
    const st = store();
    if (overlay === 'intro') {
      const desc = isCol()
        ? 'Combine locked seed x6 and mask x7 column-by-column to match each target in x5.'
        : isRisc()
          ? 'Use RV32I bit operations to build each target value in register x5.'
          : 'Build each falling number in register x5 by toggling neon bit keys.';
      ov.append(h('h3', null, look() === 0 ? 'Bits' : 'BITS ⚡'),
        h('p', 'bov-desc', desc));
      const row = h('div', 'brow');
      row.append(btn('▶ Play Calm', () => { setMode(1); begin(); }));
      if (st.timedOpen) row.append(btn('⚡ Timed', () => { setMode(0); begin(); }, 'btn ghost'));
      else row.append(h('p', 'dim small blocked', 'Pop ' + UNLOCK_POPS + ' calm (' + Math.min(UNLOCK_POPS, st.calmPops | 0) + '/' + UNLOCK_POPS + ') for Timed'));
      const erow = h('div', 'brow three');
      erow.append(
        btn('Col Ops', () => { store().enc = 'col'; persist(); syncEncUi(); labels(); renderOverlay(); }, isCol() ? 'btn small' : 'btn ghost small'),
        btn('Keys', () => { store().enc = 'keys'; persist(); syncEncUi(); labels(); renderOverlay(); }, (!isCol() && !isRisc()) ? 'btn small' : 'btn ghost small'),
        btn('RISC', () => { store().enc = 'risc'; persist(); syncEncUi(); labels(); renderOverlay(); }, isRisc() ? 'btn small' : 'btn ghost small')
      );
      const frow = h('div', 'brow');
      frow.append(
        btn('Dec (128..1)', () => { ex.bits_set_format(0); labels(); renderOverlay(); }, isHex() ? 'btn ghost small' : 'btn small'),
        btn('Hex (0x2A)', () => { ex.bits_set_format(1); labels(); renderOverlay(); }, isHex() ? 'btn small' : 'btn ghost small')
      );
      ov.append(row, erow, frow);
    } else if (overlay === 'teach') {
      const v = lastPop;
      ov.append(h('h3', null, 'Fixed: ' + (isHex() ? hex2(v) : v)));
      const g = h('div', 'bcols');
      for (let b = NBITS - 1; b >= 0; b--) { const c = h('div', 'bcol' + (((v >> b) & 1) ? ' on' : '')); c.append(h('span', 'mono', String(1 << b)), h('b', 'mono', String((v >> b) & 1))); g.append(c); }
      ov.append(g, h('p', 'bsums mono', sums(v, isHex())), h('p', 'dim small', 'Every switch that is on adds its column. Binary is just that sum.'),
        btn('Tap to continue', () => { ex.bits_resume(); overlay = 'none'; renderOverlay(); wake(); }));
    } else if (overlay === 'over') {
      ov.append(h('h3', 'bad', 'Landed!'), h('p', null, 'Number ' + lastHit + ' reached the CPU.'),
        h('p', 'bsums mono', 'Score ' + ex.bits_score() + (newBest ? ' · new best!' : ' · best ' + best())));
      const row = h('div', 'brow'); row.append(btn('Again', begin), btn('Back to calm', () => { setMode(1); begin(); }, 'btn ghost')); ov.append(row);
    } else if (overlay === 'paused') {
      ov.append(h('h3', null, 'Paused'), btn('Resume', () => { overlay = 'none'; renderOverlay(); wake(); }));
    }
  }

  // ---------- events from C ----------
  const lane = (i) => (look() === 0 ? PASTELS[i % PASTELS.length] : look() === 1 ? [111, 177, 255] : ramp('rainbow', 0.28 + i * 0.14));
  function onEvents(now) {
    let t;
    while ((t = ex.bits_event())) {
      const a = ex.bits_ev_a(), b = ex.bits_ev_b();
      if (t === MBE_FLIP) { audio.flip(b); bloom.pulse(swEl[a], ramp('cyber', a / 7), { dur: 320, amp: 1.1 }); }
      else if (t === MBE_REJECT) { audio.reject(); const el = swEl[a]; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 500); }
      else if (t === MBE_FIRE) { audio.zap(); lastCombo = b; lastComboUntil = now + 1600; renderCombo(); popMsg = '✓ ' + sums(b, isHex()); popUntil = now + 3500; }
      else if (t === MBE_POP) {
        if (lockin) lockin.trigger(b, codeLog.length, { squashEl: isCol() ? colGrid : swBox, regEl: isCol() ? resRow.row : swRow, bitEls: isCol() ? resCells : swEl, codeEl: isCol() ? colCode : null });
        else audio.burst();
        lastPop = b;
        burst(lastPx[a] || [W / 2, 60], lane(a));
        bloom.pulse(rdec, ACID, { dur: 600, amp: 1.2, ok: true, confetti: false });
        popMsg = '✓ ' + (isCol() && codeLog.length ? codeLog.join(' ; ') : sums(b, isHex())); popUntil = now + 4000;
        if (isCol()) { colHintOn = false; resetCodeLog(); seen.colKey = ''; }
        if (ex.bits_score() > best()) { store().best[mode()] = ex.bits_score(); newBest = true; }
        if (mode() === 1) {
          const st = store(); st.calmPops = (st.calmPops | 0) + 1;
          if (st.calmPops >= UNLOCK_POPS && !st.timedOpen) { st.timedOpen = true; popMsg = 'Nice! Open the Menu for an optional timed round: "Ready for speed?"'; popUntil = now + 7000; labels(); }
        }
        persist();
      } else if (t === MBE_OVER) {
        audio.over(); lastHit = ex.bits_pkt_value(a); flash = now; persist();
        overlay = 'over'; renderOverlay();
      }
    }
    if (ex.bits_paused() && overlay === 'none') { overlay = 'teach'; renderOverlay(); }
  }
  function burst(p, rgb) {
    if (reducedMotion()) return;
    const l = look(), n = l === 0 ? 22 : l === 1 ? 8 : 26;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (i % 3) * 0.2, sp = 50 + ((i * 37) % 90);
      const rgbi = l === 0 ? PASTELS[(i + 2) % PASTELS.length] : l === 1 ? [160, 170, 190] : (i % 4 === 0 ? [255, 255, 255] : (i % 2 ? rgb : ramp('rainbow', (i % 7) / 7)));
      parts.push({ x: p[0], y: p[1], vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 20, life: 0, max: (l === 1 ? 0.35 : 0.55) + (i % 5) * 0.08, rgb: rgbi, round: l === 0 && i % 2 === 0 });
    }
    if (l !== 1) rings.push({ x: p[0], y: p[1], life: 0, max: 0.45, rgb });
    while (parts.length > 160) parts.shift();
  }

  // ---------- DOM sync (only when C state changed) ----------
  function syncDom(now) {
    const reg = ex.bits_reg(), mask = (!started || isRisc() || isCol()) ? 0xff : ex.bits_mask(), score = ex.bits_score(), lvl = ex.bits_level();
    if (isCol()) {
      const stg = ex.bits_stage(), sReg = ex.bits_seed_reg(), mReg = ex.bits_mask_reg(), x5L = ex.bits_x5_live(), aOps = ex.bits_allowed_ops(), par = ex.bits_par(), used = ex.bits_ops_used();
      const hOp = colHintOn ? ex.bits_col_hint_op() : 0, hMask = colHintOn ? ex.bits_col_hint_mask() : 0;
      const ck = [stg, sReg, mReg, reg, x5L, aOps, par, used, hOp, hMask, colHintOn ? 1 : 0, isHex() ? 1 : 0].join(':');
      if (ck !== seen.colKey) {
        seen.colKey = ck;
        for (let i = 0; i < stBtns.length; i++) stBtns[i].classList.toggle('on', i === colStage());
        parBadge.textContent = par ? ('Par ' + par + ' · ' + used + ' ops') : 'Par —';
        colRule.textContent = (COL_STAGES[colStage()] || COL_STAGES[0])[2];
        seedRow.lab.textContent = 'seed x6 ' + (isHex() ? hex2(sReg) : sReg);
        maskRow.lab.textContent = 'mask x7 ' + (isHex() ? hex2(mReg) : mReg);
        resRow.lab.textContent  = 'result x5 ' + (isHex() ? hex2(reg) : reg);
        const shiftLocked = stg === 4;
        for (let b = 0; b < NBITS; b++) {
          const sb = (sReg >> b) & 1, mb = (mReg >> b) & 1, rb = (reg >> b) & 1;
          seedCells[b].textContent = sb ? '1' : '0'; seedCells[b].classList.toggle('on', !!sb);
          maskBtns[b].textContent = mb ? '1' : '0'; maskBtns[b].classList.toggle('on', !!mb);
          maskBtns[b].classList.toggle('shift-lock', shiftLocked);
          maskBtns[b].disabled = shiftLocked;
          maskBtns[b].classList.toggle('hint-bit', colHintOn && !shiftLocked && (((mReg ^ hMask) >> b) & 1) === 1);
          resCells[b].textContent = rb ? '1' : '0'; resCells[b].classList.toggle('on', !!rb);
        }
        const srcName = x5L ? 'x5' : 'x6';
        for (const [bit, mn, sub] of COL_OPS) {
          const btnEl = colOpBtns[bit];
          const ok = (aOps & bit) !== 0;
          btnEl.disabled = !ok;
          btnEl.classList.toggle('locked', !ok);
          btnEl.classList.toggle('hint-op', colHintOn && hOp === bit && (shiftLocked || mReg === hMask));
          btnEl.querySelector('small').textContent = ok ? ((bit === MBO_SLLI || bit === MBO_SRLI) ? (bit === MBO_SLLI ? 'x7 << 1' : 'x7 >> 1') : (srcName + ' ' + mn + ' x7')) : 'locked';
        }
        bColHint.classList.toggle('on', colHintOn);
      }
    }
    if (reg !== seen.reg || mask !== seen.mask) {
      for (let b = 0; b < NBITS; b++) {
        const on = (reg >> b) & 1, ok = (mask >> b) & 1, el = swEl[b];
        el.classList.toggle('on', !!on); el.classList.toggle('off', !ok); el.parentElement.classList.toggle('lit', !!on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false'); el.setAttribute('aria-disabled', ok ? 'false' : 'true');
        el.querySelector('.bv').textContent = on ? '1' : '0';
        el.setAttribute('aria-label', 'bit ' + b + ', weight ' + (1 << b) + (ok ? '' : ', not needed'));
        bloom.steady('bsw' + b, on ? el : null, ramp('cyber', b / 7), 0.7);
      }
      const hxMode = isHex();
      for (let b = 0; b < NBITS; b++) swEl[b]._wLab.textContent = String(hxMode ? (1 << (b & 3)) : (1 << b));
      rdec.textContent = hxMode ? (reg & 255).toString(16).toUpperCase().padStart(2, '0') : String(reg).padStart(2, '0');
      rhex.textContent = hex2(reg); rbin.textContent = bin8(reg);
      swHex[1].textContent = ((reg >> 4) & 15).toString(16).toUpperCase(); swHex[0].textContent = (reg & 15).toString(16).toUpperCase();
      seen.reg = reg; seen.mask = mask;
    }
    const showFlash = lastCombo > 0 && now < lastComboUntil && reg === 0;
    for (let b = 0; b < NBITS; b++) swEl[b].classList.toggle('last-hit', showFlash && !!((lastCombo >> b) & 1));
    const cOps = ex.bits_clk_ops(), cPer = Math.max(1, ex.bits_clk_period()), cRem = Math.max(0, cPer - cOps), strk = ex.bits_streak();
    clkLabel.textContent = 'CLK ' + cOps + '/' + cPer + ' (drop in ' + cRem + ' ops)' + (strk > 1 ? ' · 🔥' + strk : '');
    const pct = Math.min(100, Math.round((cOps / cPer) * 100));
    clkFill.style.width = pct + '%';
    clkFill.classList.toggle('warn', pct >= 70);
    if (score !== seen.score || lvl !== seen.level) {
      hScore.textContent = 'Score ' + score; hBest.textContent = 'Best ' + best();
      bnkScore.textContent = String(score).padStart(2, '0');
      seen.score = score; seen.level = lvl;
    }
    const range = ex.bits_range(), nb = ex.bits_needed(range - 1);
    hInfo.textContent = (mode() === 1 ? 'Calm' : 'Lv ' + (lvl + 1)) + ' · 1–' + (range - 1) + ' · ' + nb + ' bits';
    let line;
    if (isRisc() && codeLog.length) line = codeLog.slice(-4).join(' ; ');
    else if (reg) line = isHex() ? sums(reg, true) : sums(reg).replace(/ = \d+$/, '') + ' = ' + reg;
    else if (popMsg && now < popUntil) line = popMsg;
    else line = started ? (isCol() ? 'Tap x7 mask bits, then an op' : isRisc() ? 'Tap RV32I ops to build x5' : 'Tap neon keys to build a number') : '';
    if (line !== cache.line) { sumline.textContent = line; sumline.classList.toggle('ok', !reg && !!popMsg && now < popUntil); cache.line = line; }
    const items = [];
    for (let i = 0; started && i < NPK; i++) if (ex.bits_pkt_state(i) === PK_FALLING && ex.bits_pkt_y(i) >= 0) items.push(ex.bits_pkt_value(i));
    const key = items.join(',');
    if (key !== seen.list) {
      live.replaceChildren(...items.map((v) => h('li', null, 'Number ' + v)));
      live.dataset.values = key; seen.list = key;
    }
  }

  // ---------- drawing ----------
  const rr = (c, x, y, w, hh, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const col = (rgb, a = 1) => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')';
  const shade = (rgb, k) => [Math.round(rgb[0] * k), Math.round(rgb[1] * k), Math.round(rgb[2] * k)];

  function drawCpu(c, L, hot) {
    c.save();
    // Retro starry cobalt night sky + distant teal hills + grass ledge (inspired by Hexa, 100% procedural)
    const sky = c.createLinearGradient(0, 0, 0, FIELD_H);
    if (L === 0) { sky.addColorStop(0, '#0C56B0'); sky.addColorStop(1, '#146AC6'); }
    else if (L === 1) { sky.addColorStop(0, '#0E1C36'); sky.addColorStop(1, '#15294A'); }
    else { sky.addColorStop(0, '#040814'); sky.addColorStop(1, '#08152C'); }
    c.fillStyle = sky; c.fillRect(0, 0, W, FIELD_H);

    // Subtle pixel stars (deterministic positions)
    c.fillStyle = 'rgba(255,255,255,0.65)';
    for (let k = 0; k < 22; k++) {
      const sx = ((k * 73 + 19) % Math.max(1, W - 16)) + 8;
      const sy = ((k * 47 + 11) % (FIELD_H - 76)) + 10;
      c.fillRect(sx, sy, (k % 3 === 0) ? 2 : 1.5, (k % 3 === 0) ? 2 : 1.5);
    }

    // Rolling teal hill silhouette at bottom of sky
    c.fillStyle = L === 0 ? '#115A72' : '#103549';
    c.beginPath(); c.moveTo(0, FIELD_H);
    for (let x = 0; x <= W + 24; x += 24) {
      const hy = FIELD_H - 46 - Math.sin(x * 0.045) * 9 - Math.cos(x * 0.11) * 5;
      c.lineTo(x, hy);
    }
    c.lineTo(W, FIELD_H); c.closePath(); c.fill();

    // Grass ledge + dark soil border along bottom
    c.fillStyle = hot ? '#E06040' : '#4E9E32';
    c.fillRect(0, FIELD_H - 14, W, 8);
    c.fillStyle = '#6CC644';
    c.fillRect(0, FIELD_H - 14, W, 3);
    c.fillStyle = '#3B322C';
    c.fillRect(0, FIELD_H - 6, W, 6);
    c.restore();
  }

  function drawPacket(c, L, i, cx, cy, w, locked, now) {
    const rgb = lane(i), raw = ex.bits_pkt_value(i), v = isHex() ? (raw & 255).toString(16).toUpperCase().padStart(2, '0') : String(raw).padStart(2, '0');
    if (L === 0) {                                   // procedural retro invader-bot carrying a yellow LCD number
      const bob = reducedMotion() ? 0 : Math.sin(now / 180 + i * 1.4) * 2;
      const bw = 38, bh = 34, x = cx - bw / 2, yy = cy - bh / 2 + bob;
      c.save();
      // little legs & waving claws
      c.strokeStyle = '#2B1424'; c.lineWidth = 2.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - 8, yy + bh); c.lineTo(cx - 12, yy + bh + 7); c.moveTo(cx + 8, yy + bh); c.lineTo(cx + 12, yy + bh + 7); c.stroke();
      c.beginPath(); c.moveTo(x, yy + 18); c.lineTo(x - 7, yy + 22); c.moveTo(x + bw, yy + 18); c.lineTo(x + bw + 7, yy + 22); c.stroke();
      c.fillStyle = '#FFF5D6'; c.beginPath(); c.arc(x - 8, yy + 22, 3.5, 0, 7); c.arc(x + bw + 8, yy + 22, 3.5, 0, 7); c.fill();
      // antennae horns
      c.fillStyle = '#B81D5A'; c.strokeStyle = '#2B1424'; c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(cx - 10, yy + 2); c.lineTo(cx - 14, yy - 6); c.lineTo(cx - 5, yy); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(cx + 10, yy + 2); c.lineTo(cx + 14, yy - 6); c.lineTo(cx + 5, yy); c.closePath(); c.fill(); c.stroke();
      // rounded crimson/magenta bot body
      c.fillStyle = locked ? '#FFFFFF' : '#C91E63';
      c.strokeStyle = '#2B1424'; c.lineWidth = 2;
      rr(c, x, yy, bw, bh, 11); c.fill(); c.stroke();
      // visor screen
      c.fillStyle = locked ? '#1E293B' : '#261224';
      rr(c, x + 4, yy + 5, bw - 8, 20, 5); c.fill();
      // glowing yellow number on visor
      c.fillStyle = '#FFE44D';
      c.font = '800 16px ui-monospace, Menlo, monospace';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(v, cx, yy + 15.5);
      c.restore(); return;
    }
    const x = cx - w / 2, yy = cy - CHIP_H / 2;
    c.save();
    if (L === 1) {
      c.fillStyle = '#232937'; c.strokeStyle = locked ? '#6FB1FF' : '#8892A5'; c.lineWidth = locked ? 3 : 1.5;
      rr(c, x, yy, w, CHIP_H, 8); c.fill(); c.stroke();
      c.fillStyle = '#8892A5'; for (let k = 0; k < 3; k++) { c.fillRect(x - 4, yy + 8 + k * 13, 4, 5); c.fillRect(x + w, yy + 8 + k * 13, 4, 5); }
      c.fillStyle = '#E8EBF2';
    } else {
      c.shadowColor = col(rgb, 0.95); c.shadowBlur = locked ? 26 : 14;
      c.fillStyle = locked ? col([255, 255, 255], 0.9) : 'rgba(8,12,24,0.94)'; c.strokeStyle = col(locked ? [255, 255, 255] : rgb, 1); c.lineWidth = 2;
      rr(c, x, yy, w, CHIP_H, 8); c.fill(); c.stroke();
      c.shadowBlur = 0; c.fillStyle = col(rgb, 0.9);
      for (let k = 0; k < 3; k++) { c.fillRect(x - 5, yy + 8 + k * 13, 5, 5); c.fillRect(x + w, yy + 8 + k * 13, 5, 5); }
      const g = Math.floor(now / 140 + i * 3) % 11;
      if (!locked && g === 0) { c.fillStyle = col(FAULT, 0.7); c.fillRect(x + 4, yy + 12 + (i % 3) * 8, w - 8, 3); }
      c.fillStyle = locked ? '#05060B' : '#EAF2FF';
    }
    c.font = '800 22px ' + fontFamily(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(v, cx, cy + 1);
    c.restore();
  }

  function drawBeam(c, L, i, cx, cy, laneH) {
    const t = 1 - ex.bits_pkt_timer(i) / MISSILE_MS, y0 = FIELD_H - CPU_H, y1 = cy + (L === 0 ? 30 : CHIP_H / 2), head = y0 + (y1 - y0) * Math.min(1, t * 1.15), tail = Math.min(y0, head + (L === 1 ? 50 : 70));
    c.save(); c.lineCap = 'round';
    if (L === 0) {                                   // a soft dotted ribbon with a star at the tip
      c.strokeStyle = '#4A8DF0'; c.lineWidth = 4; c.setLineDash([2, 9]); c.beginPath(); c.moveTo(cx, tail); c.lineTo(cx, head); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#FFD84D'; c.strokeStyle = '#E0A92B'; c.lineWidth = 1.5; c.beginPath();
      for (let k = 0; k < 10; k++) { const r = k % 2 ? 4 : 9, a = -Math.PI / 2 + k * Math.PI / 5; c.lineTo(cx + Math.cos(a) * r, head + Math.sin(a) * r); }
      c.closePath(); c.fill(); c.stroke();
    } else if (L === 1) {
      c.strokeStyle = '#6FB1FF'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx, tail); c.lineTo(cx, head); c.stroke();
      c.fillStyle = '#E8EBF2'; c.beginPath(); c.arc(cx, head, 4, 0, 7); c.fill();
    } else {
      const gr = c.createLinearGradient(0, tail, 0, head); gr.addColorStop(0, col(HOTPINK, 0)); gr.addColorStop(1, 'rgba(255,255,255,1)');
      c.shadowColor = col(HOTPINK, 1); c.shadowBlur = 16; c.strokeStyle = gr; c.lineWidth = 4;
      c.beginPath(); c.moveTo(cx, tail); c.lineTo(cx, head); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, head, 4.5, 0, 7); c.fill();
    }
    c.restore();
  }

  function draw(now, dt) {
    const L = look(), c = ctx2d; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, FIELD_H);
    const laneW = W / NPK, top = CHIP_H / 2, span = FIELD_H - CPU_H - CHIP_H;
    c.lineWidth = 1; c.strokeStyle = L === 0 ? 'rgba(46,52,64,0.09)' : 'rgba(130,140,165,0.12)'; c.setLineDash([2, 6]);
    for (let i = 1; i < NPK; i++) { c.beginPath(); c.moveTo(i * laneW, 0); c.lineTo(i * laneW, FIELD_H - CPU_H); c.stroke(); }
    c.setLineDash([]);
    let danger = 0;
    if (started && mode() === 0) for (let i = 0; i < NPK; i++) if (ex.bits_pkt_state(i) === PK_FALLING) danger = Math.max(danger, ex.bits_pkt_y(i) / 1000);
    const hot = danger > 0.7 ? (danger - 0.7) / 0.3 : 0;
    drawCpu(c, L, L === 2 ? hot : hot > 0.05 ? 1 : 0);
    if (started) {
      for (let i = 0; i < NPK; i++) {
        const st = ex.bits_pkt_state(i), y = ex.bits_pkt_y(i) / 1000, cx = laneW * (i + 0.5);
        if (st === PK_DEAD) continue;
        if (y < 0) {                                       // above the field: a marker when it is about to enter
          if (y > -90 && st === PK_FALLING) {
            const a = L === 2 ? 0.35 + 0.35 * Math.sin(now / 120) : 0.5;
            c.fillStyle = L === 0 ? col(lane(i), 0.9) : col(lane(i), a); c.beginPath(); c.moveTo(cx - 7, 4); c.lineTo(cx + 7, 4); c.lineTo(cx, 14); c.fill();
          }
          continue;
        }
        const cy = top + (Math.min(y, 1000) / 1000) * span;
        lastPx[i] = [cx, cy];
        const isTgt = isClosest() && st === PK_FALLING && ex.bits_target() === i;
        if (isTgt) {
          const rw = 26, rh = 24, pulse = reducedMotion() ? 0 : Math.sin(now / 160) * 2;
          c.save(); c.strokeStyle = '#FFE44D'; c.lineWidth = 2.5;
          // corner reticle brackets around the closest target
          const x0 = cx - rw - pulse, x1 = cx + rw + pulse, y0 = cy - rh - pulse, y1 = cy + rh + pulse, k = 8;
          c.beginPath();
          c.moveTo(x0, y0 + k); c.lineTo(x0, y0); c.lineTo(x0 + k, y0);
          c.moveTo(x1 - k, y0); c.lineTo(x1, y0); c.lineTo(x1, y0 + k);
          c.moveTo(x0, y1 - k); c.lineTo(x0, y1); c.lineTo(x0 + k, y1);
          c.moveTo(x1 - k, y1); c.lineTo(x1, y1); c.lineTo(x1, y1 - k);
          c.stroke();
          c.fillStyle = '#FFE44D'; c.beginPath();
          c.moveTo(cx - 5, y0 - 8); c.lineTo(cx + 5, y0 - 8); c.lineTo(cx, y0 - 2); c.closePath(); c.fill();
          c.restore();
        }
        drawPacket(c, L, i, cx, cy, Math.min(CHIP_W, laneW - 8), st === PK_LOCKED, now);
        if (st === PK_LOCKED) drawBeam(c, L, i, cx, cy);
      }
    }
    c.save(); if (L === 2) c.globalCompositeOperation = 'lighter';
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.life += dt;
      if (r.life >= r.max) { rings.splice(i, 1); continue; }
      const u = r.life / r.max; c.strokeStyle = L === 0 ? col([255, 255, 255], 0.9 * (1 - u)) : col(r.rgb, 1 - u); c.lineWidth = 3 * (1 - u) + 1;
      if (L === 2) { c.shadowColor = col(r.rgb, 1); c.shadowBlur = 12; }
      c.beginPath(); c.arc(r.x, r.y, 8 + u * 46, 0, 7); c.stroke();
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life += dt;
      if (p.life >= p.max) { parts.splice(i, 1); continue; }
      p.vy += 180 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const u = 1 - p.life / p.max; c.fillStyle = col(p.rgb, u);
      if (L === 2) { c.shadowColor = col(p.rgb, 1); c.shadowBlur = 8; }
      if (p.round) { c.beginPath(); c.arc(p.x, p.y, 3 * u + 1.5, 0, 7); c.fill(); } else c.fillRect(p.x - 2, p.y - 2, 4 * u + 1.5, 4 * u + 1.5);
    }
    c.restore();
    if (flash) {                                           // game over: a short tint, then it settles
      const u = (now - flash) / (L === 0 ? 500 : 700);
      if (u < 1) { c.fillStyle = L === 0 ? 'rgba(224,144,43,' + 0.22 * (1 - u) + ')' : col(FAULT, 0.35 * (1 - u)); c.fillRect(0, 0, W, FIELD_H); } else flash = 0;
    }
  }

  // ---------- loop (runs only while something moves) ----------
  function anyInFlight() { if (!started) return false; for (let i = 0; i < NPK; i++) if (ex.bits_pkt_state(i) === PK_LOCKED || ex.bits_pkt_state(i) === PK_DEAD) return true; return false; }
  function needsFrame() { return active && ((started && overlay === 'none' && (mode() === 0 || anyInFlight())) || parts.length || rings.length || flash); }
  function frame(ts) {
    raf = 0;
    if (!active) return;
    const dtMs = lastTs ? Math.min(100, ts - lastTs) : 0; lastTs = ts;
    if (started && overlay === 'none' && !(lockin && lockin.hitstop)) ex.bits_tick(Math.round(dtMs));
    onEvents(ts);
    syncDom(ts);
    draw(ts, dtMs / 1000);
    if (needsFrame()) raf = requestAnimationFrame(frame); else lastTs = 0;
  }
  function wake() { if (active && !raf) raf = requestAnimationFrame(frame); }

  bRestart.addEventListener('click', toMenu);
  bMode.addEventListener('click', () => {
    const st = store();
    if (!st.timedOpen) { note('Pop ' + UNLOCK_POPS + ' in calm mode to open the optional timed round (' + Math.min(UNLOCK_POPS, st.calmPops | 0) + '/' + UNLOCK_POPS + ').'); return; }
    setMode(mode() ? 0 : 1); if (started) begin(); else { renderOverlay(); }
  });
  bFmt.addEventListener('click', () => { ex.bits_set_format(isHex() ? 0 : 1); labels(); renderCombo(); resetDom(); syncDom(performance.now()); draw(performance.now(), 0); });
  bTarget.addEventListener('click', () => { store().closest = !isClosest(); ex.bits_set_closest(isClosest() ? 1 : 0); persist(); labels(); renderCombo(); draw(performance.now(), 0); });
  bEnc.addEventListener('click', () => {
    const next = isCol() ? 'keys' : isRisc() ? 'col' : 'risc';
    store().enc = next; persist(); syncEncUi(); labels();
    if (started) begin(); else { resetDom(); syncDom(performance.now()); renderOverlay(); }
  });
  bSound.addEventListener('click', () => { const v = !audio.on; api.setSound(v); if (onSound) onSound(v); });
  function labels() {
    bMode.textContent = store().timedOpen ? MODES[mode()] : 'Calm';
    bFmt.textContent = isHex() ? 'Hex' : 'Dec';
    bEnc.textContent = isCol() ? '⚡ Col Ops' : isRisc() ? '⚡ RISC' : '⚡ Keys';
    bTarget.textContent = isClosest() ? '🎯 Closest' : '🎯 Any';
    bSound.textContent = audio.on ? '🔊 On' : '🔇 Off';
  }
  function resetDom() { seen = { reg: -1, mask: -1, score: -1, level: -1, list: '', colKey: '' }; cache.line = null; popMsg = ''; }

  const api = {
    show() {
      active = true; resize(); ex.bits_set_closest(isClosest() ? 1 : 0); audio.soft(look() === 0); syncEncUi(); labels(); renderCombo(); wake();
      if (started && overlay === 'none' && !ex.bits_over()) { overlay = 'paused'; }   // coming back mid-run: wait for the player
      renderOverlay(); resetDom(); syncDom(performance.now()); draw(performance.now(), 0);
      if (!started) { for (let b = 0; b < NBITS; b++) swEl[b].classList.remove('on', 'off'); }
    },
    hide() {
      active = false; if (raf) cancelAnimationFrame(raf); raf = 0; lastTs = 0;
      for (let b = 0; b < NBITS; b++) bloom.steady('bsw' + b, null, CYBER);
    },
    restyle() { audio.soft(look() === 0); if (active) { renderOverlay(); resetDom(); syncDom(performance.now()); draw(performance.now(), 0); wake(); } },
    setSound(v) { audio.set(v); store().sound = !!v; persist(); labels(); },
    get sound() { return audio.on; },
    resize() { if (active) { resize(); wake(); draw(performance.now(), 0); } },
  };
  window.addEventListener('resize', () => api.resize());
  document.addEventListener('visibilitychange', () => { if (document.hidden && started && overlay === 'none') { overlay = 'paused'; renderOverlay(); } });
  return api;
}
