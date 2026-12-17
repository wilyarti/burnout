// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Mini game "Bubble Rows": a match-3 grid where every cell is a real register (8 x 4 = x0..x31).
// Thin view over core/mini_bubbles.c: all game state (registers, deck, goal, program, stars, generator) is in C.
// Everything drawn here is procedural: CSS gradients, tiny SVG shapes built in code, Web Animations. No image or sound files.
// Colours: one pastel per bit value (1..128), chosen in OKLab for similar lightness and wide hue spread, then searched so every
// pair stays apart under normal vision, protanopia and deuteranopia (min OKLab distance about 0.07). Each bit also has a shape,
// so colour is never the only cue. A value is drawn as stripes of its set bits; 255 (all eight) is a rainbow wildcard.
import { makeOpIcon } from './op_icons.js?v=20261217.104';
import { SFX_TAP, SFX_HOP, SFX_DRAIN, SFX_OK, SFX_MISMATCH, SFX_POP, SFX_UNLOCK } from './sfx.js?v=20261215.23';
import { addRobotCalm, recordMastery } from './hub_economy.js?v=20261217.118';

const OP_LI = 1, OP_MV = 2, OP_ADD = 3, OP_ADDI = 4, OP_XOR = 5, OP_OR = 6, OP_AND = 7, OP_SLLI = 8, OP_SRLI = 9, OP_SUB = 10, OP_MAX = 10;
const E_EXEC = 1, E_POP = 2, E_REJECT = 3, E_UNDO = 4, E_MATCH = 5, E_NEXT = 6, E_DEAL = 7, E_SHIFT_LOSS = 8;
const E_CASCADE = 9, E_REFILL = 10, E_POWERUP = 11, E_RESHUFFLE = 12;
const R_OP = 1, R_LOCKED = 2, R_FULL = 3, R_ARGS = 4, R_WON = 5;
const LEVELS = 12, UNLOCK_CLEARS = 2, CELLS = 32, COLS = 8, PTR = 5;
export const BIT_COLOURS = ['#F9AEA2', '#8BDFFA', '#E5D367', '#B7F0AB', '#A1B5F2', '#D3B460', '#99F2E0', '#E4A0BF'];   // bits 0..7 = values 1, 2, 4, ... 128
const SVGNS = 'http://www.w3.org/2000/svg';
const SHAPES = [                                  // dot, diamond, star, heart, triangle, plus, moon, square (10 x 10 viewBox)
  ['circle', { cx: 5, cy: 5, r: 3.2 }],
  ['path', { d: 'M5 .8 9.2 5 5 9.2.8 5z' }],
  ['path', { d: 'M5 .6l1.3 2.9 3.1.3-2.3 2.1.7 3.1L5 7.4 2.2 9l.7-3.1L.6 3.8l3.1-.3z' }],
  ['path', { d: 'M5 9 1.2 5.2A2.4 2.4 0 0 1 5 2.3a2.4 2.4 0 0 1 3.8 2.9z' }],
  ['path', { d: 'M5 1 9.3 8.6H.7z' }],
  ['path', { d: 'M3.7.8h2.6v2.9h2.9v2.6H6.3v2.9H3.7V6.3H.8V3.7h2.9z' }],
  ['path', { d: 'M6.8 1A4.2 4.2 0 1 0 9 6.8 3.4 3.4 0 0 1 6.8 1z' }],
  ['rect', { x: 1.6, y: 1.6, width: 6.8, height: 6.8, rx: 1.6 }],
];
const OPS = [null, 'li', 'mv', 'add', 'addi', 'xor', 'or', 'and', 'slli', 'srli', 'sub'];
const CAPTION = [null, 'load card', 'copy cell', 'add two', 'move line', 'cancel bits', 'join bits', 'shared bits', 'shift ×2', 'shift ÷2', 'subtract'];
const SEQ = [
  null,
  ['dest'],                      // li
  ['src', 'dest'],               // mv
  ['dest', 'src', 'src'],        // add
  ['delta'],                     // addi
  ['dest', 'src', 'src'],        // xor
  ['dest', 'src', 'src'],        // or
  ['dest', 'src', 'src'],        // and
  ['dest', 'src'],               // slli
  ['dest', 'src'],               // srli
  ['dest', 'src', 'src'],        // sub
];
const LINES = [
  'li loads the top card into a cell. Three equal in a line pop.',
  'mv copies a cell. The original stays.',
  'Pops leave empty cells. Set the second line up first.',
  'add sums two cells: 1 + 2 = 3, shown as two stripes.',
  'Grey cells are reserved registers. You cannot use them.',
  'addi x5 moves the target line. Row 0 is too short here.',
  'xor cancels matching stripes (3 ^ 1 = 2). Equal bubbles cancel to 0.',
  'or joins stripes with no carry (3 | 6 = 7, while 3 + 6 = 9).',
  'and keeps only stripes both cells share (6 & 12 = 4).',
  'slli shifts bits left by 1 (×2, one colour up). Bits past 128 are lost.',
  'srli shifts bits right by 1 (÷2, one colour down). Bit 0 (1) falls off.',
  'sub subtracts the second cell from the first (8 − 2 = 6).',
];
const REJECT = {
  [R_OP]: 'That instruction is not in this level.', [R_LOCKED]: 'That cell is a reserved register (grey). It is locked.',
  [R_FULL]: 'The program is full. Undo a step.', [R_ARGS]: 'That does not fit here.', [R_WON]: 'The level is already done.',
};
const isBinOp = (op) => op === OP_ADD || op === OP_XOR || op === OP_OR || op === OP_AND || op === OP_SUB;
const isShift = (op) => op === OP_SLLI || op === OP_SRLI;
const addStressRelief = (pts) => {
  addRobotCalm(pts, 'in_bubbles');
  recordMastery('registers_alu', Math.max(4, Math.round(pts)), { gameId: 'in_bubbles', subskill: 'reg_bubble_match', clear: true });
};
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
function shape(bit) {
  const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 10 10'); s.setAttribute('class', 'bb-sh');
  const [tag, attrs] = SHAPES[bit]; const e = document.createElementNS(SVGNS, tag);
  for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k]));
  s.append(e); return s;
}
// Paint value v onto a bubble element (colour stripes + shapes + number). 0 is an empty cell; 255 is rainbow wildcard.
function paint(el, v) {
  el.replaceChildren(); el.style.backgroundImage = ''; el.style.backgroundColor = '';
  const u = v >>> 0, low = u & 255;
  el.classList.toggle('empty', u === 0); el.classList.toggle('wild', low === 255 && u === 255);
  el.dataset.v = String(u);
  if (u === 0) return;
  const bits = []; for (let b = 0; b < 8; b++) if ((low >> b) & 1) bits.push(b);
  if (u > 255 && bits.length === 0) el.style.backgroundColor = '#D9CFE8';
  else if (u === 255) el.style.backgroundImage = 'conic-gradient(from 0deg,' + BIT_COLOURS.concat(BIT_COLOURS[0]).join(',') + ')';
  else if (bits.length === 1) el.style.backgroundColor = BIT_COLOURS[bits[0]];
  else {
    const w = 100 / bits.length;
    el.style.backgroundImage = 'linear-gradient(90deg,' + bits.map((b, i) => BIT_COLOURS[b] + ' ' + (i * w) + '% ' + ((i + 1) * w) + '%').join(',') + ')';
  }
  const gl = h('span', 'bb-gl');
  if (u === 255) gl.append(shape(2)); else for (const b of bits.slice(0, 4)) gl.append(shape(b));
  const label = u > 9999 ? '9999+' : String(u);
  el.append(gl, h('span', 'bb-numtxt' + (label.length > 2 ? ' long' : ''), label));
}
const bubble = (v, cls = '') => { const e = h('div', 'bb-bub ' + cls); paint(e, v); return e; };

export function createBubbles({ C, ex, root, store, persist, look, sfx, lockin }) {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let active = false, started = false, phase = 'do', busy = false, demoSeq = 0, hintOn = false, hold = 0;
  let lastRegs = [], build = null, swapSel = -1, m3Stage = 0, msgTimer = 0, tick = 0, lastTs = 0, lastStars = 0, seed0 = 0, lands = 0, seq = Promise.resolve(), pending = 0;
  const cellEl = [], opEl = [], deckEl = [];

  // ---------- DOM (built once) ----------
  const hud = h('div', 'bb-hud');
  const bPrev = h('button', 'btn ghost small bb-nav', '‹'), bNext = h('button', 'btn ghost small bb-nav', '›');
  const hTitle = h('span', 'bb-title'), hStars = h('span', 'bb-stars'), bMode = h('button', 'btn ghost small bb-mode'), bMatch3 = h('button', 'btn ghost small bb-m3', 'Match-3');
  for (const b of [bPrev, bNext, bMode, bMatch3]) b.type = 'button';
  bPrev.setAttribute('aria-label', 'Previous level'); bNext.setAttribute('aria-label', 'Next level');
  hud.append(bPrev, hTitle, bNext, hStars, bMatch3, bMode);
  const top = h('div', 'bb-top');
  const goal = h('div', 'bb-goal'); const goalText = h('div', 'bb-goaltext'); const goalProg = h('div', 'bb-goalprog');
  goal.append(h('div', 'bb-label', 'Goal'), goalText, goalProg);
  const deck = h('div', 'bb-deck'); deck.append(h('div', 'bb-label', 'Next cards'));
  const deckRow = h('div', 'bb-deckrow'); deck.append(deckRow);
  for (let k = 0; k < 3; k++) { const s = h('div', 'bb-deckslot' + (k === 0 ? ' top' : '')); deckEl[k] = s; deckRow.append(s); }
  top.append(goal, deck);
  const phases = h('div', 'bb-phases'); const phEl = {};
  for (const [k, t] of [['watch', 'Watch'], ['copy', 'Copy'], ['do', 'Do']]) { const b = h('button', 'bb-ph', t); b.type = 'button'; b.addEventListener('click', () => setPhase(k)); phEl[k] = b; phases.append(b); }
  const tutorBar = h('div', 'tutor-bar bb-tutor'); tutorBar.hidden = true;
  const tutorTxt = h('span', 'tutor-txt');
  const bSkip = h('button', 'btn ghost small tutor-skip', 'Skip tutor ✕'); bSkip.type = 'button';
  tutorBar.append(tutorTxt, bSkip);
  const msg = h('p', 'bb-msg'); msg.setAttribute('aria-live', 'polite');
  const stage = h('div', 'bb-stage');
  const grid = h('div', 'bb-grid'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Registers x0 to x31');
  for (let i = 0; i < CELLS; i++) {
    const b = h('button', 'bb-cell'); b.type = 'button'; b.dataset.cell = String(i);
    const wrap = h('div', 'bb-wrap'); const bub = bubble(0); const lab = h('span', 'bb-name', 'x' + i);
    wrap.append(bub); b.append(wrap, lab); b._bub = bub; b._lab = lab;
    b.addEventListener('click', () => onCell(i, false));
    cellEl[i] = b; grid.append(b);
  }
  const legend = h('p', 'bb-legend', 'Each cell is a register (x0–x31). Grey = reserved · 255 = rainbow wildcard.');
  const dpanel = h('div', 'bb-dpanel mono');
  stage.append(grid, legend, dpanel);
  const progHead = h('div', 'bb-proghead'); const progCount = h('span', 'bb-count'); progHead.append(h('span', null, 'Program'), progCount);
  const prog = h('div', 'bb-prog'); prog.setAttribute('aria-label', 'Your program');
  const builder = h('div', 'bb-build');
  const prompt = h('div', 'bb-prompt');
  const opsRow = h('div', 'bb-ops');
  const deltaRow = h('div', 'bb-delta'); deltaRow.hidden = true;
  const dMinus = h('button', 'bb-op', ''), dPlus = h('button', 'bb-op', '');
  for (const [b, t, c] of [[dMinus, 'addi x5, x5, -1', 'row up'], [dPlus, 'addi x5, x5, 1', 'row down']]) { b.type = 'button'; const ic = makeOpIcon('addi', 'op-ic bb-op-ic'); if (ic) b.append(ic); b.append(h('b', null, t), h('small', null, c)); deltaRow.append(b); }
  dMinus.addEventListener('click', () => onDelta(-1, false)); dPlus.addEventListener('click', () => onDelta(1, false));
  builder.append(prompt, opsRow, deltaRow);
  const ctl = h('div', 'bb-ctl');
  const bUndo = h('button', 'btn ghost small', '↶ Undo'), bHint = h('button', 'btn ghost small', '👆 Hint'), bCancel = h('button', 'btn ghost small bb-cancel', 'Cancel');
  for (const b of [bUndo, bHint, bCancel]) b.type = 'button';
  ctl.append(bUndo, bHint, bCancel);
  const hand = h('div', 'bb-hand', '👆'); hand.hidden = true; hand.setAttribute('aria-hidden', 'true');
  root.replaceChildren(hud, top, phases, tutorBar, msg, stage, progHead, prog, builder, ctl, hand);
  for (let op = 1; op <= OP_MAX; op++) {
    const b = h('button', 'bb-op'); b.type = 'button'; b.dataset.op = OPS[op];
    const ic = makeOpIcon(OPS[op], 'op-ic bb-op-ic');
    if (ic) b.append(ic);
    b.append(h('b', null, OPS[op]), h('small', null, CAPTION[op]));
    b.addEventListener('click', () => onOp(op, false)); opEl[op] = b; opsRow.append(b);
  }

  // ---------- helpers ----------
  const details = () => document.documentElement.dataset.details === '1';
  const level = () => ex.bub_level();
  const isFixed = () => level() < LEVELS;
  const isFullBoard = () => !!(ex.bub_full_board && ex.bub_full_board());
  const locked = (i) => (ex.bub_locked() >>> i) & 1;
  function say(text, ms = 0) {
    clearTimeout(msgTimer); msg.textContent = text;
    if (ms) msgTimer = setTimeout(() => { msg.textContent = baseMsg(); }, ms);
  }
  function baseMsg() {
    if (phase === 'watch') return 'Watch: the hand taps through the level.';
    if (phase === 'copy') return 'Your turn to copy. Follow the hand.';
    if (isFullBoard()) return 'Tap two adjacent bubbles to xor-swap (3 RV32I ops), or pick an ALU op below.';
    return isFixed() ? LINES[level()] : 'Pop the goal. Fewer instructions earn more stars.';
  }
  function rel(el) {
    const a = el.getBoundingClientRect(), r = root.getBoundingClientRect();
    return { x: a.left - r.left + a.width / 2, y: a.top - r.top + a.height / 2, w: a.width, h: a.height };
  }
  function fly(fromEl, toEl, v, delay = 0) {                               // a copy of a bubble travels from one place to another
    if (reduced() || !fromEl || !toEl) return Promise.resolve();
    const a = rel(fromEl), b = rel(toEl), s = Math.min(a.w, 40);
    const o = bubble(v, 'bb-fly'); o.style.width = o.style.height = s + 'px'; o.style.left = (a.x - s / 2) + 'px'; o.style.top = (a.y - s / 2) + 'px';
    root.append(o);
    const dx = b.x - a.x, dy = b.y - a.y;
    const anim = o.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: 'translate(' + dx * 0.5 + 'px,' + (dy * 0.5 - 22) + 'px) scale(1.15)', offset: 0.5 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.95)' }], { duration: 380, delay, easing: 'ease-in-out', fill: 'both' });
    return anim.finished.then(() => o.remove(), () => o.remove());
  }
  function burst(el, v) {
    if (reduced()) return;
    const r = rel(el), cols = [];
    for (let b = 0; b < 8; b++) if (((v & 255) >> b) & 1) cols.push(BIT_COLOURS[b]);
    if (!cols.length) cols.push('#D9CFE8');
    for (let i = 0; i < 10; i++) {
      const p = h('i', 'bb-spark'); p.style.background = cols[i % cols.length];
      p.style.left = r.x + 'px'; p.style.top = r.y + 'px'; root.append(p);
      const ang = (i / 10) * Math.PI * 2 + (i % 3) * 0.3, dist = 24 + (i * 11) % 26;
      p.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + Math.cos(ang) * dist + 'px,' + (Math.sin(ang) * dist + 8) + 'px) scale(.2)', opacity: 0 }], { duration: 600 + (i % 4) * 60, easing: 'ease-out', fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove());
    }
  }
  const squish = (el) => { if (!reduced() && el) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.2,.82)' }, { transform: 'scale(.94,1.08)' }, { transform: 'scale(1)' }], { duration: 340, easing: 'ease-out' }); };
  const shake = (el) => { if (!reduced() && el) el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' }], { duration: 300 }); };

  // ---------- rendering from the C state ----------
  function renderGoal() {
    const n = ex.bub_goal_n(), v = ex.bub_goal_value(), row = ex.bub_row();
    if (isFullBoard()) {
      const gk = ex.bub_goal_kind ? ex.bub_goal_kind() : 0;
      const gr = ex.bub_goal_reg ? ex.bub_goal_reg() : 0;
      if (gk === 1) goalText.textContent = 'Clear ' + n + ' junk registers (adjacent match)';
      else if (gk === 2) { goalText.replaceChildren(document.createTextNode('Set x' + gr + ' = ')); if (v) goalText.append(bubble(v, 'bb-mini')); }
      else if (gk === 3) goalText.textContent = 'Pop ' + n + ' lines in fewest ops';
      else goalText.textContent = 'Pop ' + n + (n === 1 ? ' match' : ' matches') + ' anywhere';
      goalProg.textContent = ex.bub_goal_count() + ' / ' + n;
      return;
    }
    goalText.replaceChildren(document.createTextNode('Pop ' + n + (n === 1 ? ' line' : ' lines') + (v ? ' of ' : ' ')));
    if (v) goalText.append(bubble(v, 'bb-mini'));
    goalText.append(document.createTextNode((v ? ' ' : '') + 'on row ' + row + ' ▶'));
    goalProg.textContent = ex.bub_goal_count() + ' / ' + n;
  }
  function render() {
    if (!started) return;
    const len = ex.bub_prog_len(), won = ex.bub_won(), row = ex.bub_row(), rm = ex.bub_row_mask() >>> 0, lk = ex.bub_locked() >>> 0;
    const fb = isFullBoard(), junkMask = (fb && ex.bub_junk_mask) ? (ex.bub_junk_mask() >>> 0) : 0;
    const need = build ? SEQ[build.op][build.args.length] : '';
    grid.classList.toggle('picking', need === 'dest' || need === 'src');
    let visRows = 0; for (let r = 0; r < 4; r++) if ((rm >> r) & 1) visRows++;
    legend.textContent = visRows < 4
      ? 'Showing ' + visRows + (visRows === 1 ? ' register row' : ' register rows') + ' for this lesson (more rows unlock later).'
      : 'All 4 register rows (x0–x31). Grey = reserved · 255 = rainbow wildcard.';
    for (let i = 0; i < CELLS; i++) {
      const el = cellEl[i], v = ex.bub_reg(i) >>> 0, isLk = (lk >>> i) & 1, isPtr = !fb && i === PTR, r = (i / COLS) | 0;
      const isJunk = !!((junkMask >>> i) & 1), pwr = (fb && ex.bub_pwr) ? ex.bub_pwr(i) : 0;
      el.hidden = !((rm >> r) & 1);
      el.classList.toggle('grey', !!isLk && !isPtr); el.classList.toggle('ptr', isPtr); el.classList.toggle('tl', !fb && r === row);
      el.classList.toggle('junk', isJunk); el.classList.toggle('swap-sel', fb && !build && swapSel === i);
      el.classList.toggle('tl-l', r === row && i % COLS === 0); el.classList.toggle('tl-r', r === row && i % COLS === COLS - 1);
      if (!((hold >>> i) & 1)) {
        if (isPtr) {
          const sv = v | 0, pv = 'p' + sv;
          if (el._bub.dataset.v !== pv) {
            const lbl = '▶' + sv;
            el._bub.replaceChildren(h('span', 'bb-numtxt' + (lbl.length > 3 ? ' long' : ''), lbl));
            el._bub.dataset.v = pv; el._bub.classList.remove('empty');
            el._bub.style.backgroundImage = ''; el._bub.style.backgroundColor = '';
          }
        } else if (isLk) {
          if (el._bub.dataset.v !== 'g') {
            el._bub.replaceChildren(h('span', 'bb-numtxt', i === 0 ? '0' : '🔒'));
            el._bub.dataset.v = 'g'; el._bub.classList.remove('empty');
            el._bub.style.backgroundImage = ''; el._bub.style.backgroundColor = '';
          }
        } else {
          const pKey = v + ':' + pwr + ':' + (isJunk ? 1 : 0);
          if (el._bub.dataset.v !== pKey) {
            paint(el._bub, v);
            el._bub.dataset.v = pKey;
            if (pwr) el._bub.append(h('span', 'bb-pwr', pwr === 1 ? '⚡' : pwr === 2 ? '🌈' : '💣'));
            else if (isJunk) el._bub.append(h('span', 'bb-pwr', '🪨'));
          }
        }
      }
      const cand = (need === 'dest' && !isLk) || (need === 'src' && !isLk && v !== 0);
      el.classList.toggle('cand', cand);
      let pickTag = '';
      if (build) {
        const roles = [];
        for (let k = 0; k < build.args.length; k++) {
          if (build.args[k] === i) {
            const sk = SEQ[build.op][k];
            roles.push(sk === 'dest' ? 'DEST' : (k === 1 || build.op === OP_MV) ? 'A' : 'B');
          }
        }
        pickTag = roles.join('+');
      }
      el.classList.toggle('picked', !!pickTag);
      if (pickTag) el.dataset.pick = pickTag; else delete el.dataset.pick;
      el.disabled = fb ? (busy || won || !!isLk) : !(need === 'dest' || need === 'src');
      el.setAttribute('aria-label', 'x' + i + (isPtr ? ', target row pointer, value ' + (v | 0) + ', row ' + row : isLk ? ', reserved, locked' : v ? ', value ' + v : ', empty'));
    }
    for (let k = 0; k < 3; k++) { const c = ex.bub_card(k); if (deckEl[k].dataset.v !== String(c)) { deckEl[k].replaceChildren(bubble(c)); deckEl[k].dataset.v = String(c); } }
    renderGoal();
    prog.replaceChildren();
    for (let i = 0; i < len; i++) {
      const c = h('span', 'bb-chip mono' + (i === len - 1 ? ' new' : '')); c.textContent = C.s('bub_prog_text', i, 0);
      if (details()) c.append(h('small', null, C.s('bub_prog_text', i, 1)));
      prog.append(c);
    }
    if (!len) prog.append(h('span', 'bb-empty', 'Your instructions appear here.'));
    progCount.textContent = len + (ex.bub_par() ? ' · par ' + ex.bub_par() : '');
    dpanel.textContent = details() ? 'x5 = 0x' + (ex.bub_reg(PTR) >>> 0).toString(16).padStart(8, '0') + ' (row ' + row + ')   ' + regDump() : '';
    const lv = level();
    hTitle.textContent = fb ? ('Match-3 · Stage ' + (m3Stage + 1)) : (isFixed() ? 'Level ' + (lv + 1) + ' of ' + LEVELS : 'Level ' + (lv + 1));
    bMatch3.textContent = fb ? 'Lessons' : 'Match-3';
    bMatch3.classList.toggle('on', fb);
    hStars.textContent = isFixed() ? starText(store().lv[lv] | 0) : lastStars ? starText(lastStars) : '';
    bPrev.disabled = lv === 0 || busy; bNext.disabled = lv >= store().level || busy;
    for (const k of ['watch', 'copy', 'do']) phEl[k].classList.toggle('on', phase === k);
    phases.dataset.phase = phase;
    const isWatch = phase === 'watch', isCopy = phase === 'copy', isTip = phase === 'do' && hintOn;
    root.classList.toggle('tutor-locked', isWatch);
    root.classList.toggle('tutor-guided', isCopy);
    if (isWatch) { tutorBar.hidden = false; tutorTxt.textContent = '🎓 Tutor mode · Watching (controls locked)'; bSkip.textContent = 'Skip tutor ✕'; }
    else if (isCopy) { tutorBar.hidden = false; tutorTxt.textContent = '🎓 Tutor mode · Guided copy'; bSkip.textContent = 'Skip to Do ✕'; }
    else if (isTip) { tutorBar.hidden = false; tutorTxt.textContent = '💡 Tip active · Follow the hand'; bSkip.textContent = 'Cancel tip ✕'; }
    else { tutorBar.hidden = true; }
    renderPrompt();
    prompt.hidden = !build; opsRow.hidden = need === 'delta'; deltaRow.hidden = need !== 'delta';
    bCancel.hidden = !build;
    let vis = 0;
    const pal = ex.bub_palette();
    for (let op = 1; op <= OP_MAX; op++) {
      const b = opEl[op], on = (pal >> op) & 1;
      b.hidden = !on;
      if (on) vis++;
      b.disabled = busy || won || (!!build && build.op !== op);
      b.classList.toggle('on', !!build && build.op === op);
    }
    opsRow.classList.toggle('two-row', vis > 4);
    dMinus.disabled = dPlus.disabled = busy;
    bUndo.disabled = busy || won || len === 0; bHint.disabled = busy || won || phase === 'watch';
    stage.classList.toggle('timed', !!ex.bub_timed());
    const st = store();
    bMode.textContent = st.timedOpen ? (ex.bub_timed() ? 'Timed' : 'Calm') : 'Calm';
    root.classList.toggle('demo', phase === 'watch');
    for (let i = 0; i < CELLS; i++) lastRegs[i] = ex.bub_reg(i) >>> 0;
    placeHand();
  }
  function regDump() {
    const out = [];
    for (let i = 1; i < CELLS; i++) if (i !== PTR && ex.bub_reg(i)) out.push('x' + i + '=' + (ex.bub_reg(i) >>> 0) + '(' + (ex.bub_reg(i) & 255).toString(2).padStart(8, '0') + ')');
    return out.slice(0, 6).join(' ');
  }
  const OP_SYM = { [OP_ADD]: '+', [OP_SUB]: '−', [OP_XOR]: '^', [OP_OR]: '|', [OP_AND]: '&' };
  function renderPrompt() {
    prompt.replaceChildren();
    if (!build) return;
    const a = build.args, nm = OPS[build.op], val = (idx) => ex.bub_reg(idx) >>> 0;
    const mkSlot = (lbl, done, active) => h('span', 'bb-slot' + (done ? ' done' : '') + (active ? ' active' : ''), lbl);
    const bar = h('div', 'bb-slots');
    if (isBinOp(build.op)) {
      const sym = OP_SYM[build.op] || nm;
      bar.append(
        mkSlot(a.length > 0 ? '1. Dest: x' + a[0] : '1. Tap Dest', a.length > 0, a.length === 0),
        h('span', 'bb-sym', '='),
        mkSlot(a.length > 1 ? '2. A: x' + a[1] + ' (' + val(a[1]) + ')' : '2. Tap Bubble A', a.length > 1, a.length === 1),
        h('span', 'bb-sym', sym),
        mkSlot(a.length > 2 ? '3. B: x' + a[2] + ' (' + val(a[2]) + ')' : '3. Tap Bubble B', a.length > 2, a.length === 2),
      );
    } else if (build.op === OP_LI) {
      bar.append(mkSlot('Tap cell to load ' + ex.bub_card(0), false, true));
    } else if (build.op === OP_MV) {
      bar.append(
        mkSlot(a.length > 0 ? '1. Copy: x' + a[0] + ' (' + val(a[0]) + ')' : '1. Tap Bubble to copy', a.length > 0, a.length === 0),
        h('span', 'bb-sym', '→'),
        mkSlot('2. Tap Dest', false, a.length === 1),
      );
    } else if (isShift(build.op)) {
      bar.append(
        mkSlot(a.length > 0 ? '1. Dest: x' + a[0] : '1. Tap Dest', a.length > 0, a.length === 0),
        h('span', 'bb-sym', '='),
        mkSlot('2. Tap Bubble ' + (build.op === OP_SLLI ? '<< 1' : '>> 1'), false, a.length === 1),
      );
    } else {
      bar.append(mkSlot(nm + ' x5, x5, ? · Tap Up or Down', false, true));
    }
    if (a.length > 0) {
      const back = h('button', 'bb-slot-back', '← Undo tap');
      back.type = 'button';
      back.addEventListener('click', () => { build.args.pop(); sfx.play(SFX_TAP); render(); });
      bar.append(back);
    }
    prompt.append(bar);
  }

  // ---------- taps ----------
  const userBlocked = (auto) => !auto && (busy || phase === 'watch');
  function onOp(op, auto) {
    if (userBlocked(auto) || ex.bub_won() || !((ex.bub_palette() >> op) & 1)) return;
    build = { op, args: [] }; swapSel = -1; hintOn = false; sfx.play(SFX_TAP); render();
  }
  function onCell(i, auto) {
    if (userBlocked(auto)) return;
    if (!build && isFullBoard() && ex.bub_swap) {
      if (locked(i) || ex.bub_won()) return;
      if (swapSel < 0) { swapSel = i; sfx.play(SFX_TAP); squish(cellEl[i]._bub); render(); return; }
      if (swapSel === i) { swapSel = -1; sfx.play(SFX_TAP); render(); return; }
      const r1 = (swapSel / COLS) | 0, c1 = swapSel % COLS, r2 = (i / COLS) | 0, c2 = i % COLS;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) {
        swapSel = i; sfx.play(SFX_TAP); squish(cellEl[i]._bub); render(); return;
      }
      const a = swapSel; swapSel = -1;
      const pre = []; for (let k = 0; k < CELLS; k++) pre[k] = ex.bub_reg(k) >>> 0;
      ex.bub_swap(a, i);
      pump({ op: 'swap', pre, rd: i, rs1: a });
      return;
    }
    if (!build) return;
    const need = SEQ[build.op][build.args.length];
    if (need !== 'dest' && need !== 'src') return;
    if (locked(i)) { say(i === 0 ? 'x0 is always 0. It is a reserved register, so it is locked.' : i === PTR ? 'x5 holds the target row. Only addi moves it.' : REJECT[R_LOCKED], 4000); shake(cellEl[i]); sfx.play(SFX_MISMATCH); return; }
    if (!auto && need === 'src' && (ex.bub_reg(i) >>> 0) === 0) {
      say('Pick a filled bubble for ' + (build.args.length <= 1 ? 'Bubble A' : 'Bubble B') + ' (empty cells are 0).', 2600);
      shake(cellEl[i]); sfx.play(SFX_MISMATCH); return;
    }
    build.args.push(i); hintOn = false; sfx.play(SFX_TAP); squish(cellEl[i]._bub);
    if (build.args.length === SEQ[build.op].length) commit(); else render();
  }
  function onDelta(d, auto) {
    if (userBlocked(auto) || !build || build.op !== OP_ADDI) return;
    build.args.push(d); hintOn = false; sfx.play(SFX_TAP); commit();
  }
  function commit() {
    const b = build, a = b.args; build = null;
    const ctx = { op: b.op, pre: [], card: ex.bub_card(0) };
    for (let i = 0; i < CELLS; i++) ctx.pre[i] = ex.bub_reg(i) >>> 0;
    let rd = 0, rs1 = 0, rs2 = 0, imm = 0;
    if (b.op === OP_LI) rd = a[0];
    else if (b.op === OP_MV) { rs1 = a[0]; rd = a[1]; }
    else if (isShift(b.op)) { rd = a[0]; rs1 = a[1]; imm = 1; }
    else if (isBinOp(b.op)) { rd = a[0]; rs1 = a[1]; rs2 = a[2]; }
    else { rd = PTR; rs1 = PTR; imm = a[0]; }
    Object.assign(ctx, { rd, rs1, rs2, imm });
    ex.bub_exec(b.op, rd, rs1, rs2, imm);
    pump(ctx);
  }
  function mathReadout(ctx, pv) {
    if (!ctx || !pv) return '';
    const a = ctx.pre[ctx.rs1] >>> 0, b = ctx.pre[ctx.rs2] >>> 0, res = pv[ctx.rd] >>> 0;
    if (ctx.op === OP_ADD) return 'Math: ' + a + ' + ' + b + ' = ' + res;
    if (ctx.op === OP_SUB) return 'Math: ' + a + ' − ' + b + ' = ' + res;
    if (ctx.op === OP_XOR) return 'Math: ' + a + ' ^ ' + b + ' = ' + res + (res === 0 ? ' (equal bits cancel!)' : '');
    if (ctx.op === OP_OR) return 'Math: ' + a + ' | ' + b + ' = ' + res + ' (union, no carry)';
    if (ctx.op === OP_AND) return 'Math: ' + a + ' & ' + b + ' = ' + res + ' (shared bits)';
    if (ctx.op === OP_SLLI) return 'Math: ' + a + ' << 1 = ' + res + ' (×2)';
    if (ctx.op === OP_SRLI) return 'Math: ' + a + ' >> 1 = ' + res + ' (÷2)';
    return '';
  }
  function predict(ctx) {                            // the values just before the pop (mirrors the C core)
    const v = ctx.pre.slice();
    if (ctx.op === OP_LI || ctx.op === 'deal') v[ctx.rd] = ctx.card;
    else if (ctx.op === OP_MV) v[ctx.rd] = v[ctx.rs1];
    else if (ctx.op === OP_ADD) v[ctx.rd] = (v[ctx.rs1] + v[ctx.rs2]) >>> 0;
    else if (ctx.op === OP_XOR) v[ctx.rd] = (v[ctx.rs1] ^ v[ctx.rs2]) >>> 0;
    else if (ctx.op === OP_OR) v[ctx.rd] = (v[ctx.rs1] | v[ctx.rs2]) >>> 0;
    else if (ctx.op === OP_AND) v[ctx.rd] = (v[ctx.rs1] & v[ctx.rs2]) >>> 0;
    else if (ctx.op === OP_SUB) v[ctx.rd] = (v[ctx.rs1] - v[ctx.rs2]) >>> 0;
    else if (ctx.op === OP_SLLI) v[ctx.rd] = (v[ctx.rs1] << 1) >>> 0;
    else if (ctx.op === OP_SRLI) v[ctx.rd] = (v[ctx.rs1] >>> 1) >>> 0;
    return v;
  }
  function lock() { pending++; busy = true; }
  function unlock() { if (--pending <= 0) { pending = 0; busy = false; hold = 0; if (active) render(); } }
  function pump(ctx) {
    const evs = []; let t;
    while ((t = ex.bub_event())) evs.push([t, ex.bub_ev_a(), ex.bub_ev_b()]);
    const dealEv = evs.find((e) => e[0] === E_DEAL);
    if (dealEv) { ctx = ctx || { pre: lastRegs.slice() }; ctx.op = 'deal'; ctx.rd = dealEv[1]; ctx.card = dealEv[2]; }
    const popEv = evs.find((e) => e[0] === E_POP || e[0] === E_CASCADE);
    if (popEv && ctx) hold = popEv[1] >>> 0;
    const pv = ctx ? predict(ctx) : null;
    render();
    let fl = Promise.resolve();
    for (const [type, a, b] of evs) {
      if (type === E_EXEC && ctx) {
        fl = flights(ctx);
        const eq = mathReadout(ctx, pv);
        if (eq && phase !== 'watch') say(eq, 3200);
      }
      else if (type === E_DEAL) fl = flights(ctx);
      else if (type === E_SHIFT_LOSS) {
        say(b === 7 ? 'Bit 7 (128) shifted past 8 bits!' : 'Bit 0 (1) fell off the right!', 3200);
      } else if (type === E_REJECT) { say(REJECT[a] || REJECT[R_ARGS], 3500); sfx.play(SFX_MISMATCH); }
      else if (type === E_POP || type === E_CASCADE) {
        const mask = a >>> 0, vals = pv || (ctx && ctx.pre) || lastRegs; lock();
        if (type === E_CASCADE) say(`Cascade ×${b}! Free lw refill chain`, 2200);
        fl.then(() => {
          if (lockin) {
            const bitEls = [];
            for (let i = 0; i < CELLS; i++) if ((mask >>> i) & 1) bitEls.push(cellEl[i]._bub);
            lockin.trigger((1 << bitEls.length) - 1, ex.bub_prog_len(), { squashEl: grid, regEl: grid, bitEls, codeEl: prog });
          }
          return popAnim(mask, vals);
        }).finally(unlock);
        fl = Promise.resolve();
      } else if (type === E_REFILL) {
        say(`Refill: lw (${b} cells from memory queue)`, 1800);
      } else if (type === E_POWERUP) {
        const pn = b === 1 ? "Shift Bomb (slli)" : b === 2 ? "Rainbow (255)" : "Mask Bomb (andi 0)";
        say(`Power-up forged at x${a}: ${pn}!`, 2600);
      } else if (type === E_RESHUFFLE) {
        say("No moves left — free board reshuffle!", 2400);
      } else if (type === E_MATCH) onMatch(a, b, popEv ? 900 : 200);
    }
  }
  function flights(ctx) {
    const dest = cellEl[ctx.rd]; if (!dest) return Promise.resolve();
    sfx.play(SFX_HOP);
    const hideDest = () => { if (!reduced()) dest._bub.style.visibility = 'hidden'; };
    const showDest = () => { dest._bub.style.visibility = ''; squish(dest._bub); };
    let p;
    if (ctx.op === OP_LI || ctx.op === 'deal') { hideDest(); p = fly(deckEl[0].firstChild, dest._bub, ctx.card); }
    else if (ctx.op === OP_MV || isShift(ctx.op)) { hideDest(); p = fly(cellEl[ctx.rs1]._bub, dest._bub, ctx.pre[ctx.rs1]); }
    else if (isBinOp(ctx.op)) { hideDest(); p = Promise.all([fly(cellEl[ctx.rs1]._bub, dest._bub, ctx.pre[ctx.rs1]), fly(cellEl[ctx.rs2]._bub, dest._bub, ctx.pre[ctx.rs2], 90)]); }
    else return Promise.resolve();
    return p.then(showDest);
  }
  async function popAnim(mask, vals) {
    sfx.play(SFX_POP); addStressRelief(15);
    for (let i = 0; i < CELLS; i++) if ((mask >>> i) & 1) { paint(cellEl[i]._bub, vals[i] >>> 0); cellEl[i]._bub.style.visibility = ''; }
    if (reduced()) { await sleep(250); for (let i = 0; i < CELLS; i++) if ((mask >>> i) & 1) paint(cellEl[i]._bub, 0); hold &= ~mask; return; }
    const anims = [];
    for (let i = 0; i < CELLS; i++) if ((mask >>> i) & 1) {
      burst(cellEl[i]._bub, vals[i] >>> 0);
      anims.push(cellEl[i]._bub.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.3)', opacity: 1, offset: 0.4 }, { transform: 'scale(.2)', opacity: 0 }], { duration: 480, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => 0));
    }
    try {
      await Promise.all(anims);
    } finally {
      for (let i = 0; i < CELLS; i++) if ((mask >>> i) & 1) { cellEl[i]._bub.getAnimations().forEach((x) => x.cancel()); paint(cellEl[i]._bub, 0); }
      hold &= ~mask;
    }
  }

  // ---------- win: stars, then the next level slides in ----------
  function onMatch(stars) {
    hintOn = false; lock();
    const st = store(), lv = level(), ph = phase;
    seq = seq.then(() => sleep(reduced() ? 100 : 700)).then(() => {
      sfx.play(SFX_OK);
      say(ph === 'do' ? 'Goal done! ' + starText(stars) + (stars === 3 ? '  par or better' : '') : ph === 'watch' ? 'That is the whole level. Now you try.' : 'You did it. Once more, on your own.');
      if (ph === 'do') {
        lastStars = stars;
        if (lv < LEVELS) st.lv[lv] = Math.max(st.lv[lv] | 0, stars);
        st.clears = (st.clears | 0) + 1;
        if (st.clears >= UNLOCK_CLEARS && !st.timedOpen) { st.timedOpen = true; sfx.play(SFX_UNLOCK); setTimeout(() => say('Optional: tap Calm to try the timed round.', 6000), 1800); }
        if (lv + 1 > st.level) st.level = lv + 1;
        persist();
      }
      render();
      return sleep(reduced() ? 600 : 1700);
    }).then(() => {
      unlock();
      if (!active) return;
      if (ph === 'watch') { restart(); phase = 'copy'; begin(); }
      else if (ph === 'copy') { restart(); phase = 'do'; begin(); }
      else if (isFullBoard() && ex.bub_start_match3) { m3Stage++; ex.bub_start_match3(m3Stage, seed0 + 100 + m3Stage); ex.bub_event(); swapSel = -1; build = null; begin(); slideIn(); }
      else { ex.bub_next(); ex.bub_event(); phase = levelPhase(level()); build = null; begin(); slideIn(); }
    });
  }
  function restart() { ex.bub_start(level(), seed0 + level() + (store().clears | 0)); ex.bub_event(); build = null; }
  function slideIn() {
    requestAnimationFrame(() => root.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }));
    if (reduced()) return;
    grid.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 380, easing: 'ease-out' });
    top.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380 });
  }
  const levelPhase = () => 'do';
  function setPhase(k) {
    if (k === phase && !busy) return;
    demoSeq++; hand.hidden = true; pending = 0; busy = false; hold = 0;
    phase = k; restart(); begin();
  }
  function begin() {
    clearTimeout(msgTimer); hintOn = false; build = null; hold = 0;
    msg.textContent = baseMsg(); render();
    if (phase === 'watch') runDemo();
  }

  // ---------- the ghost hand ----------
  const tapsFor = (op, rd, r1, r2, im) => (
    op === OP_LI ? [rd] :
    op === OP_MV ? [r1, rd] :
    isShift(op) ? [rd, r1] :
    isBinOp(op) ? [rd, r1, r2] :
    [im]
  );
  function targetEl(kind, val) { return kind === 'delta' ? (val > 0 ? dPlus : dMinus) : cellEl[val]; }
  function nextTarget() {
    const r = ex.bub_hint();
    if (r === 2) return { el: build ? bCancel : bUndo, why: build ? '' : 'Undo this step, then follow the hand.' };
    if (r !== 1) return null;
    const op = ex.bub_hint_field(0), vals = tapsFor(op, ex.bub_hint_field(1), ex.bub_hint_field(2), ex.bub_hint_field(3), ex.bub_hint_field(4) | 0);
    if (!build) return { el: opEl[op] };
    if (build.op !== op || build.args.some((a, i) => a !== vals[i])) return { el: bCancel, why: 'Cancel, then follow the hand.' };
    const k = build.args.length;
    return { el: targetEl(SEQ[op][k], vals[k]) };
  }
  function placeHand() {
    if (!active || !started || busy || phase === 'watch' || (phase === 'do' && !hintOn) || ex.bub_won()) { if (phase !== 'watch') hand.hidden = true; return; }
    const t = nextTarget();
    if (!t || !t.el) { hand.hidden = true; return; }
    if (t.why) say(t.why, 4000);
    pointAt(t.el);
  }
  function pointAt(el) {
    hand.hidden = false; const r = rel(el);
    hand.style.transform = 'translate(' + (r.x - 8) + 'px,' + (r.y - 6) + 'px)';
  }
  async function runDemo() {
    const my = ++demoSeq; const live = () => my === demoSeq && active && phase === 'watch';
    await sleep(reduced() ? 300 : 900);
    const total = ex.bub_sol_len();
    for (let i = 0; i < total && live(); i++) {
      const f = (k) => ex.bub_sol_field(i, k), op = f(0), vals = tapsFor(op, f(1), f(2), f(3), f(4) | 0);
      const steps = [[opEl[op], () => onOp(op, true)]];
      SEQ[op].forEach((kind, k) => steps.push([targetEl(kind, vals[k]), kind === 'delta' ? () => onDelta(vals[k], true) : () => onCell(vals[k], true)]));
      for (const [el, go] of steps) {
        if (!live()) return;
        pointAt(el); await sleep(reduced() ? 150 : 650); if (!live()) return;
        if (!reduced()) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(.9)' }, { transform: 'scale(1)' }], { duration: 220 });
        go(); await sleep(reduced() ? 150 : 520);
        while (busy && live()) await sleep(100);
      }
    }
  }
  function skip() {
    demoSeq++; hand.hidden = true; pending = 0; busy = false; hold = 0;
    if (phase !== 'do') { phase = 'do'; restart(); begin(); }
    else if (hintOn) { hintOn = false; render(); }
  }

  // ---------- controls ----------
  bUndo.addEventListener('click', () => {
    if (busy || phase === 'watch') return;
    if (build) { build = null; render(); return; }
    if (ex.bub_undo()) { ex.bub_event(); sfx.play(SFX_TAP); hintOn = false; render(); }
  });
  bCancel.addEventListener('click', () => { if (busy || phase === 'watch') return; build = null; sfx.play(SFX_TAP); render(); });
  bHint.addEventListener('click', () => { if (busy || phase === 'watch') return; hintOn = true; sfx.play(SFX_TAP); render(); });
  bSkip.addEventListener('click', skip);
  bMatch3.addEventListener('click', () => {
    if (busy) return;
    demoSeq++; swapSel = -1; build = null;
    if (isFullBoard()) { gotoLevel(level()); return; }
    if (ex.bub_start_match3) { ex.bub_start_match3(m3Stage, seed0 + 100 + m3Stage); ex.bub_event(); phase = 'do'; begin(); slideIn(); }
  });
  bPrev.addEventListener('click', () => gotoLevel(level() - 1));
  bNext.addEventListener('click', () => gotoLevel(level() + 1));
  bMode.addEventListener('click', () => {
    const st = store();
    if (!st.timedOpen) { say('Clear ' + UNLOCK_CLEARS + ' levels to open the optional timed round (' + Math.min(UNLOCK_CLEARS, st.clears | 0) + '/' + UNLOCK_CLEARS + ').', 5000); return; }
    st.timed = !st.timed; ex.bub_set_timed(st.timed ? 1 : 0); persist(); say(st.timed ? 'Timed: a card is dealt into an empty cell every few seconds. Nothing is ever lost.' : 'Calm: nothing moves.', 4500); render(); schedule();
  });
  function gotoLevel(l) {
    if (busy || l < 0 || l > store().level) return;
    demoSeq++; ex.bub_start(l, seed0 + l + (store().clears | 0)); ex.bub_event();
    if (store().timed && store().timedOpen) ex.bub_set_timed(1);
    phase = levelPhase(l); build = null; begin(); slideIn();
  }

  // ---------- timed mode: a 100 ms timer that exists only while the timed round runs ----------
  function schedule() {
    clearInterval(tick); tick = 0;
    if (!active || !ex.bub_timed()) return;
    lastTs = performance.now();
    tick = setInterval(() => {
      const t = performance.now(), dt = Math.round(Math.min(100, t - lastTs)); lastTs = t;
      if (busy || ex.bub_won() || phase !== 'do') return;
      ex.bub_tick(dt);
      if (ex.bub_deals() !== lands) {
        lands = ex.bub_deals();
        pump({ pre: lastRegs.slice() });
      }
    }, 100);
  }

  const api = {
    show() {
      active = true;
      if (!started) {
        const q = new URLSearchParams(location.search).get('seed');
        seed0 = q ? (parseInt(q, 10) >>> 0) || 1 : (Date.now() ^ ((Math.random() * 4294967296) >>> 0)) >>> 0 || 1;
        const st = store();
        ex.bub_start(Math.min(st.level, 400), seed0 + st.level); ex.bub_event(); started = true;
        if (st.timed && st.timedOpen) ex.bub_set_timed(1);
        phase = levelPhase(level()); begin();
      } else { render(); if (phase === 'watch') begin(); }
      schedule(); sfx.play(SFX_TAP);
    },
    hide() { active = false; demoSeq++; clearInterval(tick); tick = 0; hand.hidden = true; clearTimeout(msgTimer); },
    restyle() { if (active) { for (const c of cellEl) delete c._bub.dataset.v; render(); } },
    resize() { if (active) render(); },
  };
  addEventListener('resize', () => api.resize());
  return api;
}
