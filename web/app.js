// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Thin UI shell. All CPU, puzzle, grading and telemetry state lives in C (core.wasm).
// DOM is built from <template>s with textContent only (no innerHTML).
import { loadCore } from './core.js';
import { createBloom } from './bloom.js';
import { css, classRgb, regRgb, CYBER, ACID, GOLD, HOTPINK, FAULT, ramp } from './palette.js';

const $ = (id) => document.getElementById(id);
const tpl = (id) => $(id).content.firstElementChild.cloneNode(true);
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const STORE = 'burnout.v1';
const HISTORY_CAP = 2000;          // persisted events
const PARTS = ['REG', 'PC', 'DEC', 'ALU', 'RAM', 'SIMD', 'CACHE', 'IRQ', 'BOOT'];
const RES_WORKS = 1, RES_LINES = 2, RES_CYCLES = 4, RES_BONUS = 8;
const OPK_REG = 1, OPK_IMM = 2;
const RUN_READY = 0, RUN_DONE = 1, RUN_ERROR = 2;
const EV_RUN = 6, EV_RESET = 7, EV_HINT_USED = 10, EV_INTRO_SKIPPED = 12;
const STEP_MS = 380;

let C, ex, bloom;
let save = { stars: [], progs: {}, cur: 0, mastery: [], history: [], seen: 0, tutor: { on: false, url: 'http://localhost:8080/v1/chat/completions' } };
let regEls = [], lineEls = [], endEl = null;
let running = false, runTimer = 0;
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
  } catch (e) { /* corrupt or blocked storage: start fresh */ }
  if (!Array.isArray(save.history)) save.history = [];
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
function persist() {
  drainLog();
  const p = ex.puzzle_index(), lines = [];
  for (let i = 0; i < ex.prog_len(); i++) lines.push([ex.prog_op(i), ex.prog_arg(i, 0), ex.prog_arg(i, 1), ex.prog_arg(i, 2)]);
  save.progs[p] = lines;
  save.cur = p;
  for (let i = 0; i < ex.puzzle_count(); i++) save.stars[i] = ex.stars_get(i);
  for (let s = 0; s < ex.skill_count(); s++) save.mastery[s] = Math.round(ex.mastery_get(s) * 1000) / 1000;
  try { localStorage.setItem(STORE, JSON.stringify(save)); } catch (e) { /* quota/private mode */ }
}

// ---------- boot ----------
async function main() {
  loadSave();
  bloom = createBloom($('bloom'));
  try {
    C = await loadCore('core.wasm');
  } catch (e) {
    $('p-title').textContent = 'Core failed to load';
    $('p-intro').textContent = String(e && e.message || e);
    return;
  }
  ex = C.ex;
  now(); ex.init();
  for (let i = 0; i < ex.puzzle_count(); i++) ex.stars_set(i, save.stars[i] | 0);
  for (let s = 0; s < ex.skill_count(); s++) if (typeof save.mastery[s] === 'number') ex.mastery_set(s, save.mastery[s]);
  delete save.seenSession; delete save.sessionBase;
  logSeen = 0;                       // history stores absolute epoch ms (C time + page-load epoch)
  bind();
  selectPuzzle(Math.min(save.cur | 0, ex.puzzle_count() - 1));
}

function bind() {
  $('b-reset').addEventListener('click', () => { stopRun(); now(); ex.log_event(EV_RESET, ex.dbg_set(), 0); ex.dbg_reset(ex.dbg_set()); updateDebug(); setStatus('Reset. Inputs reloaded.'); persist(); });
  $('b-step').addEventListener('click', () => { stopRun(); stepOnce(); persist(); });
  $('b-run').addEventListener('click', () => (running ? stopRun() : startRun()));
  $('b-test').addEventListener('click', () => { stopRun(); runTest(); });
  $('add').addEventListener('click', () => openPalette('Add instruction', (op) => { now(); ex.prog_insert(ex.prog_len(), op); edited(ex.prog_len() - 1); }));
  $('restore').addEventListener('click', confirmRestore);
  $('settings').addEventListener('click', openSettings);
  $('scrim').addEventListener('click', closeSheet);
  $('sheet-close').addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  $('p-hintbox').addEventListener('toggle', () => { if ($('p-hintbox').open) { now(); ex.log_event(EV_HINT_USED, ex.puzzle_index(), 0); persist(); } });
  $('p-introbox').addEventListener('toggle', () => { if (!$('p-introbox').open) { now(); ex.log_event(EV_INTRO_SKIPPED, ex.puzzle_index(), 0); persist(); } });
  $('tutor-ask').addEventListener('click', askTutor);
}

function selectPuzzle(p) {
  stopRun();
  now();
  ex.puzzle_select(p);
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
  buildRegs();
  renderAll();
  persist();
}

function renderAll() {
  renderBoard(); renderPuzzles(); renderBrief(); renderSets(); renderProg(); updateDebug();
}

// ---------- header / board ----------
function allSolved() { for (let i = 0; i < ex.puzzle_count(); i++) if (!(ex.stars_get(i) & RES_WORKS)) return false; return true; }
function renderBoard() {
  const ol = $('board'); ol.replaceChildren();
  const fixed = allSolved();
  PARTS.forEach((name, i) => {
    const li = h('li', 'part', name);
    if (i === 0) li.classList.add(fixed ? 'fixed' : 'active');
    li.title = i === 0 ? 'Registers' : 'Burnt out';
    ol.append(li);
    if (i === 0) bloom.steady('part0', li, fixed ? ACID : CYBER, fixed ? 0.9 : 0.5);
  });
}
function starText(m, hasBonus) { return (m & 1 ? '★' : '☆') + (m & 2 ? '★' : '☆') + (m & 4 ? '★' : '☆') + (hasBonus ? (m & 8 ? '◆' : '◇') : ''); }
function renderPuzzles() {
  const nav = $('puzzles'); nav.replaceChildren();
  const cur = ex.puzzle_index();
  for (let i = 0; i < ex.puzzle_count(); i++) {
    const chip = tpl('tpl-chip');
    const m = ex.stars_get(i);
    chip.querySelector('.cn').textContent = String(i + 1);
    chip.querySelector('.ct').textContent = C.s('puzzle_title', i);
    chip.querySelector('.cs').textContent = starText(m, i === ex.puzzle_count() - 1);
    chip.classList.toggle('on', i === cur);
    chip.classList.toggle('solved', !!(m & RES_WORKS));
    chip.setAttribute('aria-current', i === cur ? 'true' : 'false');
    chip.addEventListener('click', () => { if (i !== ex.puzzle_index()) selectPuzzle(i); });
    nav.append(chip);
    if (i === cur) requestAnimationFrame(() => { nav.scrollLeft = Math.max(0, chip.offsetLeft - nav.offsetLeft - 40); });
  }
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
    row.querySelector('.rtag').textContent = r === 0 ? 'zero' : (role === 3 ? 'in·out' : role === 1 ? 'in' : role === 2 ? 'out' : '');
    if (r === 0) row.classList.add('zero');
    if (role) row.classList.add('io');
    box.append(row);
    regEls.push({ row, dec: row.querySelector('.rdec'), hex: row.querySelector('.rhex'), bin: row.querySelector('.rbin'), want: row.querySelector('.rwant'), role });
  }
}
function updateRegs(changed) {
  const n = regEls.length;
  for (let r = 0; r < n; r++) {
    const e = regEls[r], v = ex.reg_value(r);
    e.dec.textContent = sdec(v);
    e.hex.textContent = hex(v);
    e.bin.textContent = bin(v);
    e.row.classList.toggle('hot', !!(changed & (1 << r)));
    if (e.role & 2) {
      const w = ex.reg_want(r);
      const ok = (w >>> 0) === (v >>> 0);
      e.want.textContent = (ok ? '✓ ' : 'want ') + sdec(w);
      e.want.classList.toggle('ok', ok);
    } else e.want.textContent = '';
  }
}

// ---------- program ----------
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
      if (ex.pal_kind(op, k) === OPK_REG) {
        b.textContent = C.s('reg_name', v);
        b.style.setProperty('--c', css(regRgb(v, nregs)));
        b.addEventListener('click', () => openRegPicker(i, k));
      } else {
        b.textContent = String(v);
        b.classList.add('imm');
        b.addEventListener('click', () => openKeypad(i, k));
      }
      args.append(b);
    }
    const text = C.s('line_text', i), real = C.s('line_real', i);
    li.querySelector('.real').textContent = (real !== text ? '= ' + real + '   ' : '') + hex(ex.line_word(i));
    ol.append(li); lineEls.push(li);
  }
  endEl = h('li', 'line end mono', '— end of program —');
  ol.append(endEl);
  $('add').disabled = n >= ex.prog_max();
}
function edited(focusLine = -1) {
  stopRun();
  renderProg();
  updateDebug();
  if (focusLine >= 0 && lineEls[focusLine]) bloom.pulse(lineEls[focusLine], CYBER, { amp: 0.9 });
  persist();
}

// ---------- debugger ----------
function setStatus(text, kind = '') { const s = $('status'); s.textContent = text; s.className = 'status' + (kind ? ' ' + kind : ''); }
function updateDebug(changed = 0) {
  updateRegs(changed);
  const pc = ex.dbg_pc(), st = ex.dbg_status();
  lineEls.forEach((li, i) => li.classList.toggle('cur', i === pc && st === RUN_READY));
  if (endEl) endEl.classList.toggle('cur', st === RUN_DONE);
  const curEl = st === RUN_READY ? lineEls[pc] : null;
  bloom.steady('pc', curEl, CYBER, 0.45);
  $('pcinfo').textContent = 'pc ' + hex(pc * ex.insn_bytes()).replace(/^0x0+(?=.)/, '0x') + ' · cycle ' + ex.dbg_cycles();
  $('b-run').classList.toggle('on', running);
  $('b-run').querySelector('span').textContent = running ? 'Pause' : 'Run';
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
    setStatus(msg, 'good');
    bloom.pulse($('brief'), ACID, { amp: 1.2, dur: 1100 });
    bloom.pulse($('progcard'), ramp('rainbow', 0.84), { amp: 0.9, dur: 1100 });
  } else {
    setStatus(msg, 'bad');
    flicker($('progcard')); flicker($('regcard'));
    if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
  }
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
  const p = ex.puzzle_index(), last = p === ex.puzzle_count() - 1;
  if (ok && allSolved() && last) nodes.push(h('p', 'result-msg', 'Register file repaired. Next burnt-out part: the program counter (chapter 2, coming soon).'));
  if (ok && !last) {
    const next = h('button', 'btn wide', 'Next puzzle →');
    next.addEventListener('click', () => { closeSheet(); selectPuzzle(p + 1); });
    nodes.push(next);
  }
  openSheet(ok ? 'Test passed' : 'Test failed', nodes, ok ? 'Keep tinkering' : 'Back to the bench');
  requestAnimationFrame(() => stars.forEach(([bit, el], i) => {
    if (!(r & bit)) return;
    const fresh = !(before & bit);
    setTimeout(() => bloom.pulse(el, bit === RES_BONUS ? HOTPINK : GOLD, { amp: fresh ? 2.0 : 1.0, dur: 900 }), 120 * i);
  }));
}

// ---------- sheets ----------
let sheetOpen = false;
function openSheet(title, nodes, closeLabel = 'Close') {
  $('sheet-title').textContent = title;
  $('sheet-body').replaceChildren(...nodes);
  $('sheet-close').textContent = closeLabel;
  $('sheet').hidden = false; sheetOpen = true;
  bloom.kick();
}
function closeSheet() { if (!sheetOpen) return; $('sheet').hidden = true; sheetOpen = false; bloom.kick(); }

function openPalette(title, onPick, current = -1) {
  const nodes = [];
  for (let op = 0; op < ex.pal_count(); op++) {
    const b = tpl('tpl-op');
    const allowed = !!ex.pal_allowed(op);
    b.style.setProperty('--c', css(classRgb(ex.pal_class(op))));
    b.querySelector('.opn').textContent = C.s('pal_name', op);
    b.querySelector('.opf').textContent = C.s('pal_form', op) + (op === current ? '   (current)' : '');
    b.querySelector('.opd').textContent = allowed ? C.s('pal_note', op) : 'Burnt out. Not available in this puzzle.';
    if (!allowed) { b.classList.add('burnt'); b.disabled = true; }
    b.addEventListener('click', () => { closeSheet(); onPick(op); });
    nodes.push(b);
  }
  openSheet(title, nodes, 'Cancel');
}
function openLineMenu(i) {
  const n = ex.prog_len();
  const mk = (label, fn, cls = 'btn ghost wide', disabled = false) => { const b = h('button', cls, label); b.disabled = disabled; b.addEventListener('click', fn); return b; };
  const nodes = [
    h('p', 'mono', C.s('line_text', i) + '   →   ' + C.s('line_real', i) + '   ' + hex(ex.line_word(i))),
    mk('Change instruction', () => openPalette('Change line ' + (i + 1), (op) => { now(); ex.prog_set_op(i, op); edited(i); }, ex.prog_op(i)), 'btn wide'),
    mk('Insert a line above', () => openPalette('Insert above line ' + (i + 1), (op) => { now(); ex.prog_insert(i, op); edited(i); }), 'btn ghost wide', n >= ex.prog_max()),
    h('div', 'row2'),
    mk('Delete line', () => { closeSheet(); now(); ex.prog_delete(i); edited(); }, 'btn danger wide'),
  ];
  nodes[3].append(
    mk('▲ Move up', () => { closeSheet(); now(); ex.prog_move(i, -1); edited(i - 1); }, 'btn ghost', i === 0),
    mk('▼ Move down', () => { closeSheet(); now(); ex.prog_move(i, 1); edited(i + 1); }, 'btn ghost', i >= n - 1));
  openSheet('Line ' + (i + 1), nodes, 'Cancel');
}
function operandName(op, k) { return (C.s('pal_form', op).split(', ')[k] || 'operand').trim(); }
function openRegPicker(i, k) {
  const op = ex.prog_op(i), name = operandName(op, k), n = ex.reg_count(), cur = ex.prog_arg(i, k);
  const grid = h('div', 'regpick');
  for (let r = 0; r < n; r++) {
    const b = h('button', r === cur ? 'on' : '', C.s('reg_name', r));
    b.style.setProperty('--c', css(regRgb(r, n)));
    b.append(h('small', null, r === 0 ? 'always 0' : sdec(ex.reg_value(r))));
    b.addEventListener('click', () => { closeSheet(); now(); ex.prog_set_arg(i, k, r); edited(i); });
    grid.append(b);
  }
  const what = k === 0 ? 'Destination: the register that gets the result.' : 'Source: a register that is only read.';
  openSheet(name + ' for line ' + (i + 1), [h('p', 'dim', what), grid], 'Cancel');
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
  for (const key of ['7', '8', '9', '4', '5', '6', '1', '2', '3', '±', '0', '⌫']) {
    const b = h('button', null, key); b.addEventListener('click', () => press(key)); keys.append(b);
  }
  const nudge = h('div', 'row2');
  for (const d of [-1, 1]) {
    const b = h('button', 'btn ghost', d < 0 ? '− 1' : '+ 1');
    b.addEventListener('click', () => { s = String(Math.min(max, Math.max(min, (Number(s) | 0) + d))); upd(); });
    nudge.append(b);
  }
  const okb = h('button', 'btn wide', 'Set');
  okb.addEventListener('click', () => {
    if (!valid()) { flicker(disp); return; }
    closeSheet(); now(); ex.prog_set_arg(i, k, Number(s)); edited(i);
  });
  upd();
  openSheet('Immediate for line ' + (i + 1), [h('p', 'dim', 'A whole number from ' + min + ' to ' + max + ', baked into the instruction itself.'), disp, keys, nudge, okb], 'Cancel');
}
function confirmRestore() {
  const b = h('button', 'btn danger wide', 'Restore starter code');
  b.addEventListener('click', () => { closeSheet(); now(); ex.prog_load_start(); edited(); setStatus('Starter code restored.'); });
  openSheet('Restore program?', [h('p', null, 'This throws away your program for this puzzle and puts back the starting code. Stars you already earned stay.'), b], 'Cancel');
}

// ---------- settings, export, local tutor ----------
function openSettings() {
  const on = h('input'); on.type = 'checkbox'; on.checked = !!save.tutor.on; on.id = 'tutor-on';
  const lab = h('label', 'check'); lab.append(on, h('span', null, 'Local tutor (llama.cpp, OpenAI-compatible). Off by default; only sends when you tap Ask tutor.'));
  const url = h('input'); url.type = 'url'; url.value = save.tutor.url; url.spellcheck = false; url.autocomplete = 'off';
  const f = h('label', 'field'); f.append(h('span', null, 'Tutor endpoint'), url);
  const apply = () => { save.tutor.on = on.checked; save.tutor.url = url.value.trim() || 'http://localhost:8080/v1/chat/completions'; persist(); renderBrief(); };
  on.addEventListener('change', apply); url.addEventListener('change', apply);
  const exp = h('button', 'btn ghost wide', 'Export session (JSON)');
  exp.addEventListener('click', exportSession);
  const note = h('p', 'dim small', 'Session data (events, skill mastery, stars) stays on this device unless you export it. Stored events: ' + save.history.length + '/' + HISTORY_CAP + '.');
  openSheet('Settings', [lab, f, exp, note], 'Done');
}
function sessionJson() {
  persist();
  const len = ex.export_json();
  const core = JSON.parse(new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ex.json_ptr(), len)));
  const names = []; for (let t = 0; t < 13; t++) names.push(C.s('ev_name', t));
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
async function askTutor() {
  const out = $('tutor-reply');
  out.className = 'tutor-reply'; out.textContent = 'Asking the tutor…';
  const names = []; for (let t = 0; t < 13; t++) names.push(C.s('ev_name', t));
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
    const res = await fetch(save.tutor.url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({
        model: 'local', temperature: 0.3, max_tokens: 300,
        messages: [
          { role: 'system', content: 'You tutor a complete beginner learning RISC-V assembly through a puzzle game. Reply in plain text, under 100 words. Give one nudge or question, never the full solution.' },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    out.textContent = typeof text === 'string' && text.trim() ? text.trim() : 'The tutor sent an empty reply.';
  } catch (e) {
    out.className = 'tutor-reply bad';
    out.textContent = 'Tutor unreachable at ' + save.tutor.url + ' (' + (e.name === 'AbortError' ? 'timed out' : (e.message || 'network error')) + '). Start a llama.cpp server there, or turn the tutor off in Settings.';
  } finally { clearTimeout(timer); }
}

main();
