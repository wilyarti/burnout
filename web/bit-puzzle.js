// BURNOUT: RISC-V Bit Puzzle — Standalone DOM view over deterministic C99/WASM core.
// Zero innerHTML, zero inline styles (strict CSP).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { loadCore } from './core.js?v=20261217.118';
import {
  earnSharedBytes, recordMastery, recordGameSession, mountSharedStatusPill, reportCloudGameResult, reportAsmPuzzleSolved,
} from './hub_economy.js?v=20261226.302';
import {
  recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.302';

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const STORAGE_KEY = 'burnout_bit_puzzle_v1';
const REG_NAMES = ['a0', 'a1', 'a2', 'a3'];
const OP_NAMES = {
  1: 'xori', 2: 'slli', 3: 'andi', 4: 'add',
  5: 'xor', 6: 'swap', 7: 'vadd.u2', 8: 'srli', 9: 'ori',
};

const STAGES = [
  {
    name: 'Mask Low Nibble',
    hint: 'Use andi a0, a0, 0x0F to clear the upper 4 bits of 0x55 → 0x05.',
    defaultMask: 0x01,
  },
  {
    name: 'Mask & Shift Left',
    hint: 'Clear the upper nibble with andi (0x55 → 0x05), then slli left by 1 (0x05 → 0x0A).',
    defaultMask: 0x01,
  },
  {
    name: 'Bit Flip / XOR',
    hint: 'Click "Use Diff" in the Bit Inspector (mask 0x05) and press xori, OR just press xor a0, a1 (0x0F ^ 0x05 = 0x0A).',
    defaultMask: 0x05,
  },
  {
    name: 'Shift Right',
    hint: 'Press srli twice to shift 0xA0 right by 2 bits (0xA0 → 0x50 → 0x28).',
    defaultMask: 0x01,
  },
  {
    name: 'Register Add',
    hint: 'a0 is 0x12 and a1 is 0x24 — press add a0, a1 to sum them into 0x36.',
    defaultMask: 0x01,
  },
  {
    name: 'Register XOR',
    hint: 'Press xor a0, a1 to XOR 0x5A with 0x3C → 0x66.',
    defaultMask: 0x3C,
  },
  {
    name: 'Isolate & Shift',
    hint: 'Use andi 0x0F (0xC3 → 0x03), then slli twice (0x03 → 0x06 → 0x0C).',
    defaultMask: 0x01,
  },
  {
    name: 'SIMD 4×2-bit Lanes',
    hint: 'Press ⚡ vadd.u2 a0, a1 to add all four 2-bit lanes in parallel (saturating at 3): 0x55 +sat 0x6A = 0xBF.',
    defaultMask: 0x01,
  },
];

let core = null;
let stage = 0;
let selected = 0;
let bitMask = 0x01;
let savedMask = 0;
let bestScore = 0;
let hintOpen = false;
let lastNote = '';

const hex8 = (n) => '0x' + ((n >>> 0) & 0xFF).toString(16).toUpperCase().padStart(2, '0');
const bin8 = (n) => ((n >>> 0) & 0xFF).toString(2).padStart(8, '0');

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (typeof data.completedMask === 'number') savedMask = data.completedMask >>> 0;
    if (typeof data.bestScore === 'number') bestScore = data.bestScore >>> 0;
  } catch {}
}

function saveProgress() {
  try {
    const e = core.ex;
    const prevMask = savedMask >>> 0;
    savedMask = (savedMask | (e.bp_completed_mask() >>> 0)) >>> 0;
    bestScore = Math.max(bestScore, e.bp_score() >>> 0);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      completedMask: savedMask,
      bestScore,
    }));
    const rewardBytes = 25 + stage * 10;
    const res = earnSharedBytes(rewardBytes, 'bit_puzzle', {
      idempotencyKey: `bit_puzzle:stage_${stage}`,
      clear: true,
      label: `Bit Puzzle Stage ${stage + 1}: ${STAGES[stage].name} (+${rewardBytes} B)`,
    });
    const domain = stage >= 6 ? 'simd_vector' : (stage === 4 || stage === 5 ? 'registers_alu' : 'bitwise_ops');
    recordMastery(domain, 22, {
      gameId: 'bit_puzzle',
      subskill: `stage_${stage + 1}`,
      clear: ((prevMask >>> stage) & 1) === 0,
      label: `Bit Puzzle Stage ${stage + 1} cleared`,
    });
    reportAsmPuzzleSolved('bit_puzzle', `stage_${stage}`, { stage: stage + 1 });
    reportCloudGameResult({ gameId: 'bit_puzzle', boardKey: 'stages', score: bestScore, level: stage + 1, completed: true });
    recordLevelUnlock('bit_puzzle', stage + 1, `Bit Puzzle S${stage + 1}: ${STAGES[stage].name}`);
    const fullMask = (1 << STAGES.length) - 1;
    if ((savedMask & fullMask) === fullMask) {
      markGameCompleted('bit_puzzle', {
        score: bestScore,
        level: STAGES.length,
        stage: 1,
        meta: { stages: STAGES.length },
      });
    }
    if (res.awarded > 0) {
      lastNote = `Stage ${stage + 1} cleared! +${res.awarded} Shared Bytes earned (Bank: ${res.total} B).`;
    }
  } catch {}
}

function completedCount() {
  const m = (savedMask | (core ? (core.ex.bp_completed_mask() >>> 0) : 0)) >>> 0;
  let c = 0;
  for (let i = 0; i < STAGES.length; i++) if ((m >>> i) & 1) c++;
  return c;
}

function partnerReg(regIdx) {
  return regIdx === 1 ? 0 : 1;
}

function startStage(idx) {
  stage = ((idx % STAGES.length) + STAGES.length) % STAGES.length;
  selected = 0;
  bitMask = STAGES[stage].defaultMask;
  hintOpen = false;
  lastNote = '';
  core.ex.bp_init(stage, 0xB17B17 + stage * 131);
  render();
}

function applyOp(op) {
  const e = core.ex;
  if (e.bp_done() === 1) return;
  const p = partnerReg(selected);
  let ok = 0;
  if (op === 1) ok = e.bp_op(1, selected, selected, 0, bitMask);
  else if (op === 9) ok = e.bp_op(9, selected, selected, 0, bitMask);
  else if (op === 3) ok = e.bp_op(3, selected, selected, 0, 0x0F);
  else if (op === 2) ok = e.bp_op(2, selected, selected, 0, 1);
  else if (op === 8) ok = e.bp_op(8, selected, selected, 0, 1);
  else if (op === 4) ok = e.bp_op(4, selected, selected, p, 0);
  else if (op === 5) ok = e.bp_op(5, selected, selected, p, 0);
  else if (op === 6) ok = e.bp_op(6, selected, selected, p, 0);
  else if (op === 7) ok = e.bp_op(7, selected, selected, p, 0);

  if (ok) {
    const opLabel = OP_NAMES[op] || 'op';
    const domain = op === 6 ? 'simd_vector' : (op === 4 || op === 5 ? 'registers_alu' : 'bitwise_ops');
    recordMastery(domain, op === 6 ? 6 : 3, {
      gameId: 'bit_puzzle',
      subskill: opLabel.toLowerCase().replace(/[^a-z0-9_.]/g, '_'),
    });
    lastNote = `Executed ${opLabel} on ${REG_NAMES[selected]} → ${hex8(e.bp_reg(selected))}.`;
    if (e.bp_done() === 1) saveProgress();
    render();
  }
}

function renderStagePills() {
  const wrap = $('stage-pills');
  wrap.replaceChildren();
  const mask = (savedMask | (core.ex.bp_completed_mask() >>> 0)) >>> 0;
  for (let i = 0; i < STAGES.length; i++) {
    const done = ((mask >>> i) & 1) === 1;
    const cls = 'stage-pill' + (done ? ' is-done' : '') + (i === stage ? ' is-cur' : '');
    const btn = h('button', cls, done ? `✓${i + 1}` : String(i + 1));
    btn.type = 'button';
    btn.title = `Stage ${i + 1}: ${STAGES[i].name}`;
    btn.addEventListener('click', () => startStage(i));
    wrap.append(btn);
  }
}

function renderOps() {
  const e = core.ex;
  const done = e.bp_done() === 1;
  const r = REG_NAMES[selected];
  const p = REG_NAMES[partnerReg(selected)];
  const mHex = hex8(bitMask);

  $('mask-pill').textContent = `mask ${mHex}`;
  const defs = [
    { op: 1, tone: 't-purple', ic: '⊕', code: `xori ${r}, ${r}, ${mHex}`, desc: 'Flip bits selected in MASK' },
    { op: 9, tone: 't-purple', ic: '∨', code: `ori ${r}, ${r}, ${mHex}`,  desc: 'Set bits selected in MASK' },
    { op: 3, tone: 't-gold',   ic: '∧', code: `andi ${r}, ${r}, 0x0F`,    desc: 'Keep low 4 bits (clear high nibble)' },
    { op: 2, tone: 't-mint',   ic: '≪', code: `slli ${r}, ${r}, 1`,       desc: 'Shift left by 1 bit (×2)' },
    { op: 8, tone: 't-mint',   ic: '≫', code: `srli ${r}, ${r}, 1`,       desc: 'Shift right by 1 bit (÷2)' },
    { op: 4, tone: 't-peach',  ic: '+', code: `add ${r}, ${r}, ${p}`,     desc: `Add ${p} into ${r}` },
    { op: 5, tone: 't-blue',   ic: '^', code: `xor ${r}, ${r}, ${p}`,     desc: `Bitwise XOR ${r} with ${p}` },
    { op: 6, tone: 't-blue',   ic: '⇄', code: `swap ${r}, ${p}`,          desc: `Swap ${r} and ${p}` },
    { op: 7, tone: 't-simd',   ic: '⚡', code: `vadd.u2 ${r}, ${r}, ${p}`, desc: 'SIMD: add four 2-bit lanes (sat 3)' },
  ];

  const list = $('op-list');
  list.replaceChildren();
  for (const d of defs) {
    const btn = h('button', `op ${d.tone}`);
    btn.type = 'button';
    btn.disabled = done;
    btn.dataset.op = String(d.op);
    const body = h('span', 'op-body');
    body.append(h('strong', 'op-code mono', d.code), h('small', 'op-desc', d.desc));
    btn.append(h('span', 'op-ic', d.ic), body);
    btn.addEventListener('click', () => applyOp(d.op));
    list.append(btn);
  }
}

function renderBoard() {
  const e = core.ex;
  const dim = e.bp_grid_dim();
  const n = e.bp_grid_count();
  const home = e.bp_home_count();
  const boardSolved = e.bp_board_solved() === 1;

  $('board-dim').textContent = `(${dim}×${dim})`;
  const bStat = $('board-status');
  bStat.textContent = boardSolved ? `✓ Sorted (${n - 1}/${n - 1})` : `${home}/${n - 1} placed`;
  bStat.classList.toggle('is-ok', boardSolved);

  const board = $('board');
  board.className = `board dim-${dim}`;
  board.replaceChildren();

  for (let i = 0; i < n; i++) {
    const v = e.bp_cell(i);
    const movable = e.bp_can_move(i) === 1;
    const isHome = v > 0 && v === i + 1;
    const cls = 'tile' + (!v ? ' empty' : '') + (isHome ? ' is-home' : '') + (movable ? ' is-movable' : '');
    const btn = h('button', cls);
    btn.type = 'button';
    btn.disabled = !movable;
    btn.setAttribute('aria-label', v ? `Tile ${v}${isHome ? ' (in place)' : ''}${movable ? ', clickable' : ''}` : 'Empty slot');
    if (v) {
      btn.append(
        h('span', 'tile-num mono', String(v)),
        h('span', 'tile-home-tag mono', isHome ? '✓' : `#${i + 1}`)
      );
      if (movable) {
        btn.addEventListener('click', () => {
          if (e.bp_move(i)) {
            lastNote = e.bp_board_solved() === 1
              ? 'Sliding board sorted!'
              : `Slid tile ${v} toward the empty slot.`;
            if (e.bp_done() === 1) saveProgress();
            render();
          }
        });
      }
    }
    board.append(btn);
  }
}

function renderInspector() {
  const e = core.ex;
  const val = e.bp_reg(selected) & 0xFF;
  const tgt = e.bp_target(selected) & 0xFF;
  const diff = (val ^ tgt) & 0xFF;
  const isTargetReg = selected === 0;

  const selPill = $('selected-pill');
  selPill.textContent = isTargetReg
    ? `${REG_NAMES[selected]} · ${hex8(val)} → ${hex8(tgt)}`
    : `${REG_NAMES[selected]} · ${hex8(val)}`;
  selPill.classList.toggle('is-ok', isTargetReg && val === tgt);

  const grid = $('bit-grid');
  grid.replaceChildren();

  // Header row: b7..b0
  const hdrRow = h('div', 'bit-row');
  hdrRow.append(h('span', 'bit-row-lbl', 'BIT'));
  for (let b = 7; b >= 0; b--) hdrRow.append(h('span', 'bit-hdr', `b${b}`));
  hdrRow.append(h('span', 'bit-row-hex', 'HEX'));
  grid.append(hdrRow);

  // Target row (for a0, or reference value for other regs)
  const tgtRow = h('div', 'bit-row');
  tgtRow.append(h('span', 'bit-row-lbl', isTargetReg ? 'GOOD' : 'INIT'));
  for (let b = 7; b >= 0; b--) {
    tgtRow.append(h('span', 'bit-cell', String((tgt >>> b) & 1)));
  }
  tgtRow.append(h('span', 'bit-row-hex', hex8(tgt)));
  grid.append(tgtRow);

  // Current value row with GOOD / DIFF highlights
  const curRow = h('div', 'bit-row');
  curRow.append(h('span', 'bit-row-lbl', 'OUT'));
  for (let b = 7; b >= 0; b--) {
    const bit = (val >>> b) & 1;
    const gBit = (tgt >>> b) & 1;
    const cls = 'bit-cell' + (isTargetReg ? (bit === gBit ? ' is-ok' : ' is-bad') : '');
    curRow.append(h('span', cls, String(bit)));
  }
  curRow.append(h('span', 'bit-row-hex', hex8(val)));
  grid.append(curRow);

  // Diff row
  if (isTargetReg) {
    const diffRow = h('div', 'bit-row');
    diffRow.append(h('span', 'bit-row-lbl', 'XOR'));
    for (let b = 7; b >= 0; b--) {
      const d = (diff >>> b) & 1;
      diffRow.append(h('span', 'bit-cell' + (d ? ' is-diff' : ''), d ? '^' : '·'));
    }
    diffRow.append(h('span', 'bit-row-hex', hex8(diff)));
    grid.append(diffRow);
  }

  // Interactive mask row
  const maskRow = h('div', 'bit-row');
  maskRow.append(h('span', 'bit-row-lbl', 'MASK'));
  for (let b = 7; b >= 0; b--) {
    const on = ((bitMask >>> b) & 1) === 1;
    const btn = h('button', 'bit-mask-btn' + (on ? ' is-on' : ''), on ? '1' : '0');
    btn.type = 'button';
    btn.title = `Toggle mask bit b${b} (value ${1 << b})`;
    btn.addEventListener('click', () => {
      bitMask = (bitMask ^ (1 << b)) & 0xFF;
      renderOps();
      renderInspector();
    });
    maskRow.append(btn);
  }
  maskRow.append(h('span', 'bit-row-hex', hex8(bitMask)));
  grid.append(maskRow);

  // Register list
  const regs = $('registers');
  regs.replaceChildren();
  for (let i = 0; i < 4; i++) {
    const rv = e.bp_reg(i) & 0xFF;
    const rt = e.bp_target(i) & 0xFF;
    const isGood = i === 0 && rv === rt;
    const cls = 'register' + (i === selected ? ' is-sel' : '') + (isGood ? ' is-good' : '');
    const btn = h('button', cls);
    btn.type = 'button';
    const note = i === 0
      ? (isGood ? `✓ ${hex8(rt)}` : `target ${hex8(rt)}`)
      : `0b${bin8(rv)}`;
    btn.append(
      h('span', 'reg-name mono', REG_NAMES[i]),
      h('span', 'reg-val mono', hex8(rv)),
      h('span', 'reg-tgt mono', note),
    );
    btn.addEventListener('click', () => {
      selected = i;
      renderOps();
      renderInspector();
    });
    regs.append(btn);
  }
}

function renderTraceAndObjectives() {
  const e = core.ex;
  const ops = e.bp_ops_used();
  const moves = e.bp_moves_used();
  const par = e.bp_par();
  $('ops-stat').textContent = `${ops} op${ops === 1 ? '' : 's'} (par ${par}) · ${moves} slide${moves === 1 ? '' : 's'}`;

  const trace = $('trace');
  trace.replaceChildren();
  const start = h('div', 'step mono');
  start.append(h('span', 'step-op', '0 · Start'), h('span', 'step-diff', `a0 = ${hex8(e.bp_trace_count() ? e.bp_trace_before(0) : e.bp_reg(0))}`));
  trace.append(start);

  const cnt = e.bp_trace_count();
  for (let i = 0; i < cnt; i++) {
    const op = e.bp_trace_op(i);
    const rd = REG_NAMES[e.bp_trace_rd(i)] || 'a0';
    const imm = e.bp_trace_imm(i);
    const opName = OP_NAMES[op] || 'op';
    let argStr = hex8(imm);
    if (op === 4 || op === 5 || op === 6 || op === 7) argStr = REG_NAMES[imm] || 'a1';
    else if (op === 2 || op === 8) argStr = String(imm);

    const card = h('div', 'step mono');
    card.append(
      h('span', 'step-op', `${i + 1} · ${opName} ${rd}, ${argStr}`),
      h('span', 'step-diff', `${hex8(e.bp_trace_before(i))} → ${hex8(e.bp_trace_after(i))}`)
    );
    trace.append(card);
  }
  trace.scrollLeft = trace.scrollWidth;

  const regSolved = e.bp_reg_solved() === 1;
  const boardSolved = e.bp_board_solved() === 1;
  const dim = e.bp_grid_dim();
  const totalTiles = e.bp_grid_count() - 1;
  const home = e.bp_home_count();
  const parOk = regSolved && ops <= par;

  const objList = $('obj-list');
  objList.replaceChildren();
  const items = [
    { ok: regSolved,   text: `Match a0 to ${hex8(e.bp_target(0))} (currently ${hex8(e.bp_reg(0))})` },
    { ok: boardSolved, text: `Sort ${dim}×${dim} board (${home}/${totalTiles} tiles placed)` },
    { ok: parOk,       text: `Par bonus: reach target in ≤ ${par} op${par === 1 ? '' : 's'} (${ops}/${par})` },
  ];
  for (const it of items) {
    objList.append(h('li', 'obj-item' + (it.ok ? ' is-done' : ''), `${it.ok ? '✓' : '○'} ${it.text}`));
  }
}

function render() {
  const e = core.ex;
  const done = e.bp_done() === 1;
  const regSolved = e.bp_reg_solved() === 1;
  const boardSolved = e.bp_board_solved() === 1;
  const doneCount = completedCount();

  $('stage-label').textContent = `Stage ${stage + 1} of ${STAGES.length} · ${STAGES[stage].name}`;
  $('progress').value = doneCount;
  $('progress-label').textContent = `${doneCount} / ${STAGES.length} stages complete`;
  $('score').textContent = String(Math.max(bestScore, e.bp_score()));

  const nextBtn = $('next');
  nextBtn.disabled = !done;
  nextBtn.classList.toggle('is-ready', done);
  nextBtn.textContent = done
    ? (stage + 1 < STAGES.length ? '✓ Next Stage →' : '✓ Replay Stage 1 →')
    : 'Next Stage →';

  $('undo').disabled = e.bp_undo_count() === 0 || done;
  $('hint-box').hidden = !hintOpen;
  $('hint-box').textContent = `💡 ${STAGES[stage].hint}`;
  $('hint-btn').setAttribute('aria-expanded', hintOpen ? 'true' : 'false');

  $('goal-text').textContent = `Set a0 to ${hex8(e.bp_target(0))} (currently ${hex8(e.bp_reg(0))}) and sort the ${e.bp_grid_dim()}×${e.bp_grid_dim()} sliding board.`;

  const msgEl = $('message');
  if (done) {
    msgEl.textContent = `✓ Stage ${stage + 1} cleared! Click "Next Stage →" to continue.`;
    msgEl.className = 'message is-ok';
  } else if (regSolved && !boardSolved) {
    msgEl.textContent = lastNote
      ? `${lastNote} — Register a0 matched! Finish sorting the sliding board.`
      : 'Register a0 matched! Finish sorting the sliding board.';
    msgEl.className = 'message';
  } else if (!regSolved && boardSolved) {
    msgEl.textContent = lastNote
      ? `${lastNote} — Board sorted! Now match a0 to ${hex8(e.bp_target(0))}.`
      : `Board sorted! Now match a0 to ${hex8(e.bp_target(0))}.`;
    msgEl.className = 'message';
  } else {
    msgEl.textContent = lastNote || `Match a0 → ${hex8(e.bp_target(0))} using RV32I ops and sort the board.`;
    msgEl.className = 'message';
  }

  renderStagePills();
  renderOps();
  renderBoard();
  renderInspector();
  renderTraceAndObjectives();
}

/* 1:1 JS mirror of core/bit_puzzle.c so the game is playable even before `make web/bit_puzzle.wasm` is run. */
function createFallbackCore() {
  const DEFS = [
    { dim: 3, shuffles: 4,  par: 1, reg: [0x55, 0x0F, 0x33, 0xAA], target0: 0x05 },
    { dim: 3, shuffles: 6,  par: 2, reg: [0x55, 0x0F, 0x33, 0xAA], target0: 0x0A },
    { dim: 4, shuffles: 6,  par: 2, reg: [0x0F, 0x05, 0x33, 0xAA], target0: 0x0A },
    { dim: 4, shuffles: 8,  par: 2, reg: [0xA0, 0x0F, 0x14, 0x55], target0: 0x28 },
    { dim: 4, shuffles: 8,  par: 2, reg: [0x12, 0x24, 0x0F, 0xAA], target0: 0x36 },
    { dim: 5, shuffles: 10, par: 2, reg: [0x5A, 0x3C, 0x0F, 0xAA], target0: 0x66 },
    { dim: 5, shuffles: 10, par: 3, reg: [0xC3, 0x0F, 0x30, 0xAA], target0: 0x0C },
    { dim: 6, shuffles: 12, par: 2, reg: [0x55, 0x6A, 0x0F, 0xAA], target0: 0xBF },
  ];
  const g = {
    board: new Uint32Array(36), dim: 3, n: 9, blank: 8,
    reg: new Uint32Array(4), target: new Uint32Array(4),
    stage: 0, seed: 0, score: 0, ops: 0, moves: 0, done: 0, completedMask: 0, rng: 0,
    trace: [], undo: [],
  };
  const rnd = () => {
    let x = (g.rng || 0x9e3779b9) >>> 0;
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    g.rng = x;
    return x;
  };
  const isBoardSolved = () => {
    for (let i = 0; i < g.n; i++) {
      if (g.board[i] !== (i + 1 === g.n ? 0 : i + 1)) return 0;
    }
    return 1;
  };
  const pushUndo = () => {
    if (g.undo.length >= 64) g.undo.shift();
    g.undo.push({
      reg: Uint32Array.from(g.reg),
      board: Uint32Array.from(g.board),
      blank: g.blank, ops: g.ops, moves: g.moves, traceLen: g.trace.length,
    });
  };
  const checkWin = () => {
    if (g.done) return;
    if (g.reg[0] === g.target[0] && isBoardSolved()) {
      if (((g.completedMask >>> g.stage) & 1) === 0) {
        const def = DEFS[g.stage];
        let bonus = 100 + g.stage * 25;
        if (g.ops <= def.par) bonus += 50;
        if (g.moves <= g.n) bonus += 25;
        g.score += bonus;
        g.completedMask = (g.completedMask | (1 << g.stage)) >>> 0;
      }
      g.done = 1;
    }
  };
  const ex = {
    bp_init(st, seed) {
      g.stage = ((st >>> 0) % DEFS.length);
      const def = DEFS[g.stage];
      g.dim = def.dim; g.n = def.dim * def.dim;
      g.seed = (seed >>> 0) || ((0xB17B17 + g.stage * 131) >>> 0);
      g.rng = g.seed; g.ops = 0; g.moves = 0; g.done = 0;
      g.trace = []; g.undo = [];
      g.board.fill(0);
      for (let i = 0; i < g.n; i++) g.board[i] = (i + 1 === g.n) ? 0 : i + 1;
      g.blank = g.n - 1;
      let prev = 99;
      for (let k = 0; k < def.shuffles; k++) {
        const opts = [];
        const p = g.blank, r = Math.floor(p / g.dim), c = p % g.dim;
        if (r > 0 && p - g.dim !== prev) opts.push(p - g.dim);
        if (r + 1 < g.dim && p + g.dim !== prev) opts.push(p + g.dim);
        if (c > 0 && p - 1 !== prev) opts.push(p - 1);
        if (c + 1 < g.dim && p + 1 !== prev) opts.push(p + 1);
        if (opts.length) {
          const q = opts[rnd() % opts.length];
          g.board[p] = g.board[q]; g.board[q] = 0; prev = p; g.blank = q;
        }
      }
      if (isBoardSolved() && g.blank > 0) {
        const q = g.blank - 1;
        g.board[g.blank] = g.board[q]; g.board[q] = 0; g.blank = q;
      }
      for (let i = 0; i < 4; i++) { g.reg[i] = def.reg[i]; g.target[i] = def.reg[i]; }
      g.target[0] = def.target0;
    },
    bp_can_move(cell) {
      if (cell < 0 || cell >= g.n || cell === g.blank || g.done) return 0;
      return (Math.floor(cell / g.dim) === Math.floor(g.blank / g.dim) || (cell % g.dim) === (g.blank % g.dim)) ? 1 : 0;
    },
    bp_move(cell) {
      if (!ex.bp_can_move(cell)) return 0;
      pushUndo();
      const cr = Math.floor(cell / g.dim), cc = cell % g.dim;
      const br = Math.floor(g.blank / g.dim), bc = g.blank % g.dim;
      if (cr === br) {
        if (cc < bc) for (let c = bc; c > cc; c--) g.board[br * g.dim + c] = g.board[br * g.dim + c - 1];
        else for (let c = bc; c < cc; c++) g.board[br * g.dim + c] = g.board[br * g.dim + c + 1];
      } else {
        if (cr < br) for (let r = br; r > cr; r--) g.board[r * g.dim + bc] = g.board[(r - 1) * g.dim + bc];
        else for (let r = br; r < cr; r++) g.board[r * g.dim + bc] = g.board[(r + 1) * g.dim + bc];
      }
      g.board[cell] = 0; g.blank = cell; g.moves++;
      checkWin();
      return 1;
    },
    bp_move_dir(dir) {
      if (g.done || !g.dim) return 0;
      const br = Math.floor(g.blank / g.dim), bc = g.blank % g.dim;
      let tr = br, tc = bc;
      if (dir === 0) { if (br + 1 >= g.dim) return 0; tr = br + 1; }
      else if (dir === 1) { if (bc === 0) return 0; tc = bc - 1; }
      else if (dir === 2) { if (br === 0) return 0; tr = br - 1; }
      else if (dir === 3) { if (bc + 1 >= g.dim) return 0; tc = bc + 1; }
      else return 0;
      return ex.bp_move(tr * g.dim + tc);
    },
    bp_op(op, rd, rs1, rs2, imm) {
      if (rd >= 4 || rs1 >= 4 || rs2 >= 4 || g.done) return 0;
      const a = g.reg[rs1], b = g.reg[rs2], oldRd = g.reg[rd];
      if (op === 6) {
        if (rd === rs2) return 0;
        pushUndo();
        g.trace.push({ op, rd, imm: rs2, before: oldRd, after: b });
        if (g.trace.length > 24) g.trace.shift();
        g.reg[rd] = b; g.reg[rs2] = oldRd; g.ops++;
        checkWin();
        return 1;
      }
      let v = a;
      if (op === 1) v = a ^ (imm & 0xFF);
      else if (op === 2) v = a << (imm & 7);
      else if (op === 3) v = a & (imm & 0xFF);
      else if (op === 4) v = a + b;
      else if (op === 5) v = a ^ b;
      else if (op === 7) {
        v = 0;
        for (let lane = 0; lane < 4; lane++) {
          const z = Math.min(3, ((a >>> (lane * 2)) & 3) + ((b >>> (lane * 2)) & 3));
          v |= z << (lane * 2);
        }
      } else if (op === 8) v = (a & 0xFF) >>> (imm & 7);
      else if (op === 9) v = a | (imm & 0xFF);
      else return 0;
      v &= 0xFF;
      pushUndo();
      g.trace.push({
        op, rd, imm: (op === 4 || op === 5 || op === 7) ? rs2 : (imm & 0xFF),
        before: oldRd, after: v,
      });
      if (g.trace.length > 24) g.trace.shift();
      g.reg[rd] = v; g.ops++;
      checkWin();
      return 1;
    },
    bp_undo() {
      if (!g.undo.length || g.done) return 0;
      const s = g.undo.pop();
      g.reg.set(s.reg); g.board.set(s.board);
      g.blank = s.blank; g.ops = s.ops; g.moves = s.moves;
      g.trace.length = Math.min(g.trace.length, s.traceLen);
      return 1;
    },
    bp_reset() { ex.bp_init(g.stage, g.seed); return 1; },
    bp_grid_dim: () => g.dim,
    bp_grid_count: () => g.n,
    bp_cell: (i) => (i < g.n ? g.board[i] : 0),
    bp_blank: () => g.blank,
    bp_home_count() {
      let c = 0;
      for (let i = 0; i + 1 < g.n; i++) if (g.board[i] === i + 1) c++;
      return c;
    },
    bp_board_solved: () => isBoardSolved(),
    bp_reg_solved: () => (g.reg[0] === g.target[0] ? 1 : 0),
    bp_reg: (i) => (i < 4 ? g.reg[i] : 0),
    bp_target: (i) => (i < 4 ? g.target[i] : 0),
    bp_stage: () => g.stage,
    bp_stage_count: () => DEFS.length,
    bp_par: () => DEFS[g.stage].par,
    bp_score: () => g.score,
    bp_ops_used: () => g.ops,
    bp_moves_used: () => g.moves,
    bp_undo_count: () => g.undo.length,
    bp_done: () => g.done,
    bp_completed_mask: () => g.completedMask,
    bp_trace_count: () => g.trace.length,
    bp_trace_op: (i) => (g.trace[i] ? g.trace[i].op : 0),
    bp_trace_rd: (i) => (g.trace[i] ? g.trace[i].rd : 0),
    bp_trace_imm: (i) => (g.trace[i] ? g.trace[i].imm : 0),
    bp_trace_before: (i) => (g.trace[i] ? g.trace[i].before : 0),
    bp_trace_after: (i) => (g.trace[i] ? g.trace[i].after : 0),
  };
  return { ex };
}

async function boot() {
  loadSaved();
  mountSharedStatusPill(document.querySelector('.top'), { className: 'back', compact: true });
  mountBayesStatusPill(document.querySelector('.top'), 'bit_puzzle', { className: 'back' });
  recordGameSession('bit_puzzle');
  try {
    core = await loadCore('bit_puzzle.wasm?v=20261217.118');
  } catch {
    core = createFallbackCore();
  }

  $('undo').addEventListener('click', () => {
    if (core.ex.bp_undo()) {
      lastNote = 'Undid last action.';
      render();
    }
  });
  $('reset').addEventListener('click', () => {
    core.ex.bp_reset();
    selected = 0;
    bitMask = STAGES[stage].defaultMask;
    lastNote = 'Stage reset.';
    render();
  });
  $('hint-btn').addEventListener('click', () => {
    hintOpen = !hintOpen;
    render();
  });
  $('next').addEventListener('click', () => {
    if (core.ex.bp_done() === 1) startStage((stage + 1) % STAGES.length);
  });
  $('mask-diff').addEventListener('click', () => {
    const e = core.ex;
    bitMask = ((e.bp_reg(0) ^ e.bp_target(0)) & 0xFF) || 0x01;
    renderOps();
    renderInspector();
  });
  $('mask-clear').addEventListener('click', () => {
    bitMask = 0;
    renderOps();
    renderInspector();
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (core.ex.bp_undo()) { lastNote = 'Undid last action.'; render(); }
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key;
    let dir = -1;
    if (k === 'ArrowUp' || k === 'w' || k === 'W') dir = 0;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') dir = 1;
    else if (k === 'ArrowDown' || k === 's' || k === 'S') dir = 2;
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') dir = 3;
    else if (k === 'u' || k === 'U' || k === 'z' || k === 'Z') {
      if (core.ex.bp_undo()) { lastNote = 'Undid last action.'; render(); }
      return;
    } else if (k === 'r' || k === 'R') {
      core.ex.bp_reset();
      lastNote = 'Stage reset.';
      render();
      return;
    }
    if (dir >= 0) {
      ev.preventDefault();
      if (core.ex.bp_move_dir(dir)) {
        lastNote = core.ex.bp_board_solved() === 1 ? 'Sliding board sorted!' : '';
        if (core.ex.bp_done() === 1) saveProgress();
        render();
      }
    }
  });

  startStage(0);
}

boot().catch((err) => {
  $('message').textContent = 'Could not load RISC-V Bit Puzzle core: ' + err.message;
});
