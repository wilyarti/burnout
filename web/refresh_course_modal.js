// BURNOUT: Full Interactive In-Game Course Modal + Live Code Executioner Sandbox inside Refresh.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Reuses web/core.wasm C puzzle VM, debugger, registers, palette & test checker directly (zero copies, strict CSP).
import { loadCore } from './core.js?v=20261215.37';
import { makeOpIcon } from './op_icons.js?v=20261217.104';

const LEARNED_PUZ_KEY = 'burnout_learned_puzzles_v1';
const CHAPTERS_DONE_KEY = 'burnout_chapters_done_v1';
const RUN_READY = 0;
const RUN_DONE = 1;
const RUN_ERROR = 2;
const MAX_SANDBOX_STEPS = 64;

const CHAPTER_NAMES = [
  'Ch 0 · Boot Camp (li, addi, add)',
  'Ch 1 · Registers & Wiring',
  'Ch 2 · Branches, Loops & XOR (bne, blt, jal, xor)',
  'Ch 3 · Decoder & Constants (lui, auipc)',
  'Ch 4 · Bit, Nibble & Byte Ops (xori, andi, ori, srli)',
  'Ch 5 · 32-bit Words, Memory & Functions',
  'Ch 6 · SIMD Vector Ops',
  'Ch 7 · Cache & Memory Hierarchy',
  'Ch 8 · Interrupts & System Calls',
  'Ch 9 · Final Mainframe Integration',
];

// Core 32-bit Word ALU puzzles (Clear low bits -16, Times ten, Is negative?, Signed vs unsigned)
// are taught in Ch 5 alongside 32-bit Words & RAM so Ch 4 stays strictly Bit / Nibble / Byte.
const WORD_ALU_CORE_IDS = new Set([36, 37, 38, 39]);

const SVG_NS = 'http://www.w3.org/2000/svg';

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function makeSvgIcon(cls, viewBox, shapes) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

function fmtHex(v, minDigits = 2) {
  const u = (v >>> 0).toString(16).toUpperCase().padStart(minDigits, '0');
  return `0x${u}`;
}

function readCoreStr(cx, fnName, ...args) {
  if (!cx || typeof cx[fnName] !== 'function') return '';
  const n = cx[fnName](...args);
  if (!n) return '';
  return new TextDecoder().decode(new Uint8Array(cx.memory.buffer, cx.text_ptr(), n));
}

export function loadDoneChapters() {
  try {
    const raw = localStorage.getItem(CHAPTERS_DONE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function loadLearnedPuzzles() {
  try {
    const raw = localStorage.getItem(LEARNED_PUZ_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveSolvedPuzzle(ch, pIdx, allSolvedInChapter, chapterPuzzles) {
  try {
    const pSet = loadLearnedPuzzles();
    pSet.add(pIdx);
    localStorage.setItem(LEARNED_PUZ_KEY, JSON.stringify(Array.from(pSet)));
    if (allSolvedInChapter) {
      const chSet = loadDoneChapters();
      chSet.add(ch);
      localStorage.setItem(CHAPTERS_DONE_KEY, JSON.stringify(Array.from(chSet)));
      for (const p of chapterPuzzles) pSet.add(p);
      localStorage.setItem(LEARNED_PUZ_KEY, JSON.stringify(Array.from(pSet)));
    }
  } catch {}
}

/**
 * Runs the real core.wasm C RV32I VM step-by-step on a given input test set
 * and captures initial inputs, expected outputs, every step delta, and pass/fail status.
 */
function simulateCourseTrace(cx, setIdx) {
  const mute = typeof cx.log_mute === 'function';
  if (mute) cx.log_mute(1);

  const regCount = Math.min(8, typeof cx.reg_count === 'function' ? cx.reg_count() : 4);
  const plen = typeof cx.prog_len === 'function' ? cx.prog_len() : 0;

  if (typeof cx.dbg_reset === 'function') cx.dbg_reset(setIdx);

  const regNames = [];
  const roles = [];
  const initRegs = [];
  const wantRegs = [];
  for (let r = 0; r < regCount; r++) {
    regNames.push(readCoreStr(cx, 'reg_name', r) || `x${r}`);
    roles.push(cx.reg_role(r) | 0);
    initRegs.push(cx.reg_value(r) | 0);
    wantRegs.push(cx.reg_want(r) | 0);
  }

  const trace = [];
  let status = typeof cx.dbg_status === 'function' ? cx.dbg_status() : RUN_DONE;
  let totalCycles = 0;
  let discardedAny = false;
  let loopCapHit = false;

  if (plen > 0 && typeof cx.dbg_step === 'function') {
    let prevRegs = initRegs.slice();
    for (let s = 0; s < MAX_SANDBOX_STEPS; s++) {
      if (status !== RUN_READY) break;
      const pc = cx.dbg_pc() | 0;
      const op = pc < plen ? cx.prog_op(pc) : -1;
      const opName = op >= 0 ? readCoreStr(cx, 'pal_name', op).toLowerCase() : '';
      let imm = null;
      if (op >= 0) {
        const nargs = cx.pal_nargs(op);
        if (nargs > 0 && cx.pal_kind(op, nargs - 1) === 2) {
          imm = cx.prog_arg(pc, nargs - 1) | 0;
        }
      }
      const asm = readCoreStr(cx, 'line_text', pc) || opName || 'nop';
      status = cx.dbg_step() | 0;
      const changedMask = typeof cx.reg_changed === 'function' ? (cx.reg_changed() | 0) : 0;
      const discardedMask = typeof cx.reg_discarded === 'function' ? (cx.reg_discarded() | 0) : 0;
      if (discardedMask & 1) discardedAny = true;
      totalCycles = typeof cx.dbg_cycles === 'function' ? (cx.dbg_cycles() | 0) : (s + 1);
      const afterRegs = [];
      const deltas = [];
      for (let r = 0; r < regCount; r++) {
        const v = cx.reg_value(r) | 0;
        afterRegs.push(v);
        if ((changedMask & (1 << r)) || v !== prevRegs[r]) {
          deltas.push({ r, name: regNames[r], before: prevRegs[r], after: v });
        }
      }
      trace.push({
        step: s + 1,
        pc,
        opName,
        imm,
        asm,
        regs: afterRegs,
        changedMask,
        discardedMask,
        cycles: totalCycles,
        status,
        deltas,
      });
      prevRegs = afterRegs;
    }
    if (status === RUN_READY && trace.length >= MAX_SANDBOX_STEPS) {
      loopCapHit = true;
    }
  }

  const finalRegs = trace.length ? trace[trace.length - 1].regs : initRegs.slice();
  let outputsMatch = true;
  let hasOutputs = false;
  for (let r = 0; r < regCount; r++) {
    if (roles[r] & 2) {
      hasOutputs = true;
      if ((finalRegs[r] | 0) !== (wantRegs[r] | 0)) outputsMatch = false;
    }
  }
  const passed = hasOutputs && outputsMatch && !loopCapHit && status !== RUN_ERROR && (plen > 0 || outputsMatch);

  if (mute) cx.log_mute(0);

  return {
    setIdx,
    regCount,
    regNames,
    roles,
    initRegs,
    wantRegs,
    finalRegs,
    trace,
    status,
    cycles: totalCycles,
    discardedAny,
    loopCapHit,
    outputsMatch,
    passed,
  };
}

const WARMUP_OP_SPEC = {
  andi: { kind: 'imm', min: -16, max: 255, note: 'Bitwise AND with immediate mask (keeps bits where both are 1)' },
  ori:  { kind: 'imm', min: -16, max: 255, note: 'Bitwise OR with immediate mask (sets bits where mask is 1)' },
  xori: { kind: 'imm', min: -16, max: 255, note: 'Bitwise XOR with immediate mask (flips bits where mask is 1)' },
  srli: { kind: 'imm', min: 0,   max: 31,  note: 'Shift bits right logically (fills 0s on the left)' },
  slli: { kind: 'imm', min: 0,   max: 31,  note: 'Shift bits left logically (fills 0s on the right)' },
  srai: { kind: 'imm', min: 0,   max: 31,  note: 'Shift bits right arithmetically (keeps sign bit)' },
  addi: { kind: 'imm', min: -16, max: 255, note: 'Add immediate integer' },
  and:  { kind: 'reg', note: 'Bitwise AND of two registers' },
  or:   { kind: 'reg', note: 'Bitwise OR of two registers' },
  xor:  { kind: 'reg', note: 'Bitwise XOR of two registers' },
  add:  { kind: 'reg', note: 'Add two registers' },
  sub:  { kind: 'reg', note: 'Subtract rs2 from rs1' },
};

const WARMUP_BY_CHAPTER = {
  4: [
    {
      id: 'w_ch4_bit_xor',
      focusOp: 'xori',
      bitWidth: 1,
      regCount: 2,
      parLines: 1,
      title: '1-Bit Flip (1-bit · xori)',
      intro: 'Start with a single bit (0 or 1). Bitwise XOR (xori) flips any bit where the mask is 1.',
      goal: 'Flip the 1-bit cell in x1 in-place (0 → 1, 1 → 0).',
      hint: 'xori x1, x1, 1   (flips bit 0: 0^1 = 1 and 1^1 = 0)',
      focusOps: ['xori', 'andi', 'ori'],
      otherOps: ['xor', 'and', 'or'],
      inReg: 1,
      outReg: 1,
      sets: [
        { in1: 0, want2: 1 },
        { in1: 1, want2: 0 },
      ],
    },
    {
      id: 'w_ch4_nibble_and',
      focusOp: 'andi',
      bitWidth: 4,
      regCount: 2,
      parLines: 1,
      title: 'Nibble Mask (4-bit · andi)',
      intro: 'A nibble is 4 bits (0000–1111, 0–15). Bitwise AND (andi) keeps a bit only where BOTH the nibble and mask have a 1.',
      goal: 'Mask 4-bit nibble x1 in-place with 5 (0101) to clear stuck-at-1 bits.',
      hint: 'andi x1, x1, 5   (5 in binary is 0101 — clears b3 and b1, keeps b2 and b0)',
      focusOps: ['andi', 'ori', 'xori'],
      otherOps: ['and', 'or', 'xor'],
      inReg: 1,
      outReg: 1,
      sets: [
        { in1: 0b1111, want2: 0b0101 },
        { in1: 0b0111, want2: 0b0101 },
        { in1: 0b1101, want2: 0b0101 },
        { in1: 0b1010, want2: 0b0000 },
      ],
    },
    {
      id: 'w_ch4_nibble_clear_low',
      focusOp: 'andi_clear',
      bitWidth: 4,
      regCount: 2,
      parLines: 1,
      title: 'Clear Low Bits (4-bit · andi)',
      intro: 'To clear the lowest 2 bits of a 4-bit nibble, AND it with mask 12 (1100 in binary).',
      goal: 'Clear the bottom 2 bits of nibble x1 in-place (keep top 2 bits).',
      hint: 'andi x1, x1, 12   (12 in binary is 1100 — keeps b3, b2 and clears b1, b0)',
      focusOps: ['andi', 'ori', 'xori'],
      otherOps: ['and', 'or', 'xor'],
      inReg: 1,
      outReg: 1,
      sets: [
        { in1: 0b1111, want2: 0b1100 },
        { in1: 0b1011, want2: 0b1000 },
        { in1: 0b0111, want2: 0b0100 },
        { in1: 0b0011, want2: 0b0000 },
      ],
    },
    {
      id: 'w_ch4_byte_or',
      focusOp: 'ori',
      bitWidth: 8,
      regCount: 2,
      parLines: 1,
      title: 'Byte Bit Set (8-bit · ori)',
      intro: 'An 8-bit byte is two 4-bit nibbles side by side. Bitwise OR (ori) turns on any bit that is 1 in the mask without erasing upper bits.',
      goal: 'Turn on low-nibble bits 5 (0000 0101) inside byte x1 in-place without erasing the upper nibble.',
      hint: 'ori x1, x1, 5   (sets bits b2 and b0 to 1 while leaving bits b7..b4 untouched)',
      focusOps: ['ori', 'andi', 'xori'],
      otherOps: ['or', 'and', 'xor'],
      inReg: 1,
      outReg: 1,
      sets: [
        { in1: 0xA0, want2: 0xA5 },
        { in1: 0x00, want2: 0x05 },
        { in1: 0xF0, want2: 0xF5 },
        { in1: 0x52, want2: 0x57 },
      ],
    },
    {
      id: 'w_ch4_shift_srli',
      focusOp: 'srli',
      bitWidth: 8,
      regCount: 2,
      parLines: 1,
      title: 'Shift Bits Right (8-bit · srli)',
      intro: 'Logical shift right (srli) slides every bit right by a fixed count, filling zeros on the left. Shifting right by 2 divides by 4.',
      goal: 'Shift byte x1 right by 2 bit positions in-place.',
      hint: 'srli x1, x1, 2   (slides every bit 2 places right; e.g. 0000 1100 → 0000 0011)',
      focusOps: ['srli', 'slli', 'srai'],
      otherOps: ['andi', 'ori', 'xori'],
      inReg: 1,
      outReg: 1,
      sets: [
        { in1: 0b00001100, want2: 0b00000011 },
        { in1: 0b00101000, want2: 0b00001010 },
        { in1: 0b11110000, want2: 0b00111100 },
        { in1: 0b01000000, want2: 0b00010000 },
      ],
    },
  ],
};

function fmtBin(v, bits) {
  let s = '';
  for (let b = bits - 1; b >= 0; b--) s += ((v >>> b) & 1) ? '1' : '0';
  return s;
}

function fmtWarmupAsm(ins) {
  const spec = WARMUP_OP_SPEC[ins.op] || { kind: 'imm' };
  if (spec.kind === 'reg') return `${ins.op} x${ins.rd}, x${ins.rs1}, x${ins.rs2}`;
  return `${ins.op} x${ins.rd}, x${ins.rs1}, ${ins.imm}`;
}

function simulateWarmupTrace(w, prog, setIdx) {
  const regCount = w.regCount || 4;
  const regNames = Array.from({ length: regCount }, (_, r) => `x${r}`);
  const roles = new Array(regCount).fill(0);
  roles[w.inReg] |= 1;
  roles[w.outReg] |= 2;

  const set = w.sets[setIdx] || w.sets[0];
  const initRegs = new Array(regCount).fill(0);
  const wantRegs = new Array(regCount).fill(0);
  initRegs[w.inReg] = set.in1 | 0;
  wantRegs[w.outReg] = set.want2 | 0;

  const regs = initRegs.slice();
  const trace = [];
  let discardedAny = false;

  for (let i = 0; i < prog.length; i++) {
    const ins = prog[i];
    const spec = WARMUP_OP_SPEC[ins.op] || { kind: 'imm' };
    const v1 = regs[ins.rs1] | 0;
    const v2 = regs[ins.rs2] | 0;
    const imm = ins.imm | 0;
    let res = 0;
    switch (ins.op) {
      case 'andi': res = (v1 & imm) | 0; break;
      case 'ori':  res = (v1 | imm) | 0; break;
      case 'xori': res = (v1 ^ imm) | 0; break;
      case 'srli': res = ((v1 >>> 0) >>> (imm & 31)) | 0; break;
      case 'slli': res = (v1 << (imm & 31)) | 0; break;
      case 'srai': res = (v1 >> (imm & 31)) | 0; break;
      case 'addi': res = (v1 + imm) | 0; break;
      case 'and':  res = (v1 & v2) | 0; break;
      case 'or':   res = (v1 | v2) | 0; break;
      case 'xor':  res = (v1 ^ v2) | 0; break;
      case 'add':  res = (v1 + v2) | 0; break;
      case 'sub':  res = (v1 - v2) | 0; break;
      default:     res = v1; break;
    }

    let changedMask = 0;
    let discardedMask = 0;
    const deltas = [];
    if (ins.rd === 0) {
      discardedMask = 1;
      discardedAny = true;
    } else if (ins.rd > 0 && ins.rd < regCount) {
      const before = regs[ins.rd] | 0;
      regs[ins.rd] = res | 0;
      changedMask = 1 << ins.rd;
      deltas.push({ r: ins.rd, name: regNames[ins.rd], before, after: regs[ins.rd] });
    }

    trace.push({
      step: i + 1,
      pc: i,
      opName: ins.op,
      imm: spec.kind === 'imm' ? imm : null,
      asm: fmtWarmupAsm(ins),
      regs: regs.slice(),
      changedMask,
      discardedMask,
      cycles: i + 1,
      status: i === prog.length - 1 ? RUN_DONE : RUN_READY,
      deltas,
    });
  }

  const finalRegs = trace.length ? trace[trace.length - 1].regs : initRegs.slice();
  const outputsMatch = (finalRegs[w.outReg] | 0) === (wantRegs[w.outReg] | 0);
  const passed = prog.length > 0 && outputsMatch;

  return {
    setIdx,
    regCount,
    regNames,
    roles,
    initRegs,
    wantRegs,
    finalRegs,
    trace,
    status: RUN_DONE,
    cycles: trace.length,
    discardedAny,
    loopCapHit: false,
    outputsMatch,
    passed,
  };
}

function chooseBitWidth(values, fixedWidth = 0) {
  if (fixedWidth > 0) return fixedWidth;
  let maxU = 0;
  for (const v of values) {
    const u = v >>> 0;
    if (u > maxU) maxU = u;
  }
  if (maxU <= 0xFF) return 8;
  if (maxU <= 0xFFFF) return 16;
  return 32;
}

export function createCourseModal({ rfEx, telemetry, onChapterCompleted, onVisibilityChange }) {
  const emit = (kind, data) => { if (telemetry) telemetry.emit(kind, data); };
  const modal = document.getElementById('rf-course-modal');
  const titleEl = document.getElementById('rf-course-title');
  const dotsEl = document.getElementById('rf-course-dots');
  const tbEl = document.getElementById('rf-course-tb');
  const bodyEl = document.getElementById('rf-course-body');
  const closeBtn = document.getElementById('rf-course-close');
  const skipBtn = document.getElementById('rf-course-skip');

  let core = null;
  let curChapter = 0;
  let chapterItems = [];
  let curPos = 0;
  let warmupProg = [];
  let solvedInModal = loadLearnedPuzzles();
  let lastCheckMsg = '';
  let lastCheckOk = false;
  let showHint = false;
  let activeSetIdx = 0;
  // -1 = final execution state, -2 = initial inputs before step 1, >=0 = index in trace
  let sandboxStepIdx = -1;
  const invalidCourseInputs = new Map(); // key -> { raw, badge, msg }

  async function ensureCore() {
    if (core) return core;
    core = await loadCore('./core.wasm?v=20261215.37');
    if (core && core.ex && typeof core.ex.init === 'function') {
      core.ex.init();
    }
    return core;
  }

  function close() {
    if (modal && !modal.hidden) {
      if (onVisibilityChange) onVisibilityChange(false); else modal.hidden = true;
      const curItem = chapterItems[curPos];
      emit('course_close', { chapter: curChapter, puzzle: curItem ? curItem.id : -1 });
    }
  }

  if (closeBtn) closeBtn.addEventListener('click', close);
  if (skipBtn) skipBtn.addEventListener('click', () => {
    if (rfEx && typeof rfEx.mt_w_complete_chapter === 'function') rfEx.mt_w_complete_chapter(curChapter);
    if (rfEx && typeof rfEx.mt_w_pass_chapter_quiz === 'function') rfEx.mt_w_pass_chapter_quiz(curChapter);
    if (onChapterCompleted) onChapterCompleted(curChapter);
    emit('course_skip_unlock', { chapter: curChapter });
    close();
  });

  function selectCurrentPuzzle() {
    if (!core || !chapterItems.length) return;
    const item = chapterItems[curPos];
    warmupProg = [];
    if (item.type === 'core') {
      const cx = core.ex;
      cx.puzzle_select(item.pIdx);
      if (typeof cx.prog_load_start === 'function') cx.prog_load_start();
    }
    lastCheckMsg = '';
    lastCheckOk = false;
    showHint = false;
    activeSetIdx = 0;
    sandboxStepIdx = -1;
    invalidCourseInputs.clear();
  }

  function runCheckAction() {
    if (!core || !chapterItems.length) return;
    if (invalidCourseInputs.size > 0) {
      const firstErr = invalidCourseInputs.values().next().value;
      lastCheckOk = false;
      lastCheckMsg = firstErr ? firstErr.msg : 'Fix highlighted out-of-range value before checking.';
      renderUI();
      return;
    }
    const item = chapterItems[curPos];
    let passed = false;
    let msg = '';
    let failSet = 0;
    let nSets = 1;

    if (item.type === 'warmup') {
      const w = item.warmup;
      nSets = w.sets.length;
      if (warmupProg.length === 0) {
        passed = false;
        msg = 'Add at least one RV32I instruction first.';
      } else {
        const sims = w.sets.map((_, s) => simulateWarmupTrace(w, warmupProg, s));
        const firstFail = sims.findIndex((s) => !s.passed);
        if (firstFail === -1) {
          passed = true;
          msg = `All ${nSets}/${nSets} ${w.bitWidth}-bit test sets pass!`;
        } else {
          passed = false;
          failSet = firstFail;
          msg = `Set ${firstFail + 1}/${nSets} does not match target yet.`;
        }
      }
    } else {
      const cx = core.ex;
      const res = cx.check();
      passed = res > 0;
      msg = readCoreStr(cx, 'check_msg');
      nSets = typeof cx.puzzle_nsets === 'function' ? Math.max(1, cx.puzzle_nsets()) : 1;
      failSet = typeof cx.check_fail_set === 'function' ? (cx.check_fail_set() | 0) : 0;
    }

    emit('course_check', { chapter: curChapter, puzzle: item.id, passed, msg: (msg || '').slice(0, 80) });
    if (passed) {
      lastCheckOk = true;
      solvedInModal.add(item.id);
      const allIds = chapterItems.map((it) => it.id);
      const solvedCount = allIds.filter((id) => solvedInModal.has(id)).length;
      const quizTarget = 1;
      const quizPassed = solvedCount >= quizTarget || solvedCount === chapterItems.length;
      if (rfEx && typeof rfEx.mt_w_complete_chapter === 'function') {
        rfEx.mt_w_complete_chapter(curChapter);
      }
      saveSolvedPuzzle(curChapter, item.id, quizPassed, allIds);
      if (quizPassed) {
        lastCheckMsg = `✅ ${msg || 'All tests pass!'} Chapter lesson + quiz passed (${solvedCount}/${quizTarget}) — instructions unlocked!`;
        emit('course_complete', { chapter: curChapter, solvedCount, quizPassed: true });
        if (rfEx && typeof rfEx.mt_w_pass_chapter_quiz === 'function') {
          rfEx.mt_w_pass_chapter_quiz(curChapter);
        }
        if (onChapterCompleted) onChapterCompleted(curChapter);
      } else {
        lastCheckMsg = `✅ ${msg || 'Passed!'} Lesson step done — solve ${quizTarget - solvedCount} more quiz question(s) to unlock chapter instructions.`;
        if (onChapterCompleted) onChapterCompleted(curChapter);
      }
      sandboxStepIdx = -1;
    } else {
      lastCheckOk = false;
      if (failSet >= 0 && failSet < nSets) activeSetIdx = failSet;
      sandboxStepIdx = -1;
      lastCheckMsg = `✕ ${msg || 'Not yet — check the Code Executioner on the right to see inputs & outputs.'}`;
    }
    renderUI();
  }

  function renderUI() {
    if (!core || !bodyEl || !dotsEl || !chapterItems.length) return;
    const cx = core.ex;
    const item = chapterItems[curPos];
    const isWarmup = item.type === 'warmup';
    const w = isWarmup ? item.warmup : null;
    const pIdx = isWarmup ? -1 : item.pIdx;
    const pKind = isWarmup ? 0 : (typeof cx.puzzle_kind === 'function' ? cx.puzzle_kind(pIdx) : 0);
    const firstCore = chapterItems.find((it) => it.type === 'core');
    const benchPIdx = isWarmup ? (firstCore ? firstCore.pIdx : 0) : pIdx;

    if (titleEl) titleEl.textContent = CHAPTER_NAMES[curChapter] || `Chapter ${curChapter}`;

    // Progress dots across warmups + core puzzles in this chapter
    dotsEl.replaceChildren();
    chapterItems.forEach((it, idx) => {
      const dot = h(
        'button',
        'mt-course-dot' +
          (idx === curPos ? ' is-cur' : '') +
          (solvedInModal.has(it.id) ? ' is-done' : ''),
        String(idx + 1)
      );
      dot.type = 'button';
      if (idx === curPos) dot.setAttribute('aria-current', 'step');
      const dotTitle = it.type === 'warmup'
        ? it.warmup.title
        : (readCoreStr(cx, 'puzzle_title', it.pIdx) || `Puzzle ${it.pIdx + 1}`);
      dot.title = `${idx + 1}. ${dotTitle}`;
      dot.addEventListener('click', () => {
        curPos = idx;
        selectCurrentPuzzle();
        renderUI();
      });
      dotsEl.appendChild(dot);
    });

    const pTitle = isWarmup ? w.title : (readCoreStr(cx, 'puzzle_title', pIdx) || `Puzzle ${pIdx + 1}`);
    const pIntro = isWarmup ? w.intro : readCoreStr(cx, 'puzzle_intro');
    const pGoal = isWarmup ? w.goal : readCoreStr(cx, 'puzzle_goal');
    const pLine0 = isWarmup ? '' : readCoreStr(cx, 'puzzle_line', 0);
    const pHint = isWarmup ? w.hint : readCoreStr(cx, 'puzzle_hint', 0);
    const parLines = isWarmup ? w.parLines : (typeof cx.puzzle_par_lines === 'function' ? cx.puzzle_par_lines() : 0);
    const isSolved = solvedInModal.has(item.id);
    const fixedBitWidth = isWarmup ? (w.bitWidth || 0) : 0;

    // Special interactive puzzles (Decoder/Gates/Cache: kind !== 0) -> open in Full Bench
    if (pKind !== 0) {
      if (tbEl) {
        tbEl.replaceChildren();
        tbEl.hidden = true;
      }
      bodyEl.replaceChildren();
      const singleCol = h('div', 'rf-hw-modal-col');
      const kindLabel = pKind === 4 ? 'Logic Gate Bench'
        : pKind === 5 ? 'Cache Controller Bench'
        : 'Interactive Decoder / Encoder Bench';
      singleCol.append(
        h('strong', 'mt-course-ptitle', `${curPos + 1}/${chapterItems.length} · ${pTitle}${parLines ? ` (par ${parLines} ${pKind === 4 ? 'gates' : 'L'})` : ''}`)
      );
      if (pIntro) singleCol.append(h('p', 'mt-course-brief', pIntro));
      if (pGoal) singleCol.append(h('p', 'mt-course-goal', `Goal: ${pGoal}`));
      if (pHint) singleCol.append(h('div', 'mt-course-hint', `💡 ${pHint}`));
      singleCol.append(
        h('div', 'mt-course-status', `This hardware lab uses the ${kindLabel} (not RV32I assembly code). Open it in the Full Bench to wire and test it.`)
      );
      const actions = h('div', 'mt-course-actions');
      const fullLink = h('a', 'rf-btn rf-primary', `Open ${kindLabel} ↗`);
      fullLink.href = `index.html?v=20261217.125#p=${benchPIdx}&return=${encodeURIComponent('refresh.html')}`;
      actions.append(fullLink);
      singleCol.append(actions);
      bodyEl.appendChild(singleCol);
      return;
    }

    // Run live VM trace across all input test sets
    const nSets = isWarmup ? w.sets.length : (typeof cx.puzzle_nsets === 'function' ? Math.max(1, cx.puzzle_nsets()) : 1);
    if (activeSetIdx >= nSets || activeSetIdx < 0) activeSetIdx = 0;

    const simSet = (s) => (isWarmup ? simulateWarmupTrace(w, warmupProg, s) : simulateCourseTrace(cx, s));
    const allSims = [];
    for (let s = 0; s < nSets; s++) allSims.push(simSet(s));
    const sim = allSims[activeSetIdx];
    const plen = isWarmup ? warmupProg.length : cx.prog_len();
    const pmax = isWarmup ? 8 : cx.prog_max();
    const regCount = sim.regCount;

    if (sandboxStepIdx >= sim.trace.length) {
      sandboxStepIdx = sim.trace.length ? sim.trace.length - 1 : -1;
    }
    const isInitialView = sandboxStepIdx === -2 || sim.trace.length === 0;
    const inspected = (sandboxStepIdx >= 0 && sim.trace[sandboxStepIdx]) ? sim.trace[sandboxStepIdx] : null;
    const activePcLine = isInitialView ? (plen > 0 ? 0 : -1) : (inspected ? inspected.pc : -1);

    // Top Transport Bar (Run & Check, Step, Reset, Next Lesson, Hint, Clear, Full Bench)
    if (tbEl) {
      tbEl.hidden = false;
      tbEl.replaceChildren();

      const runBtn = h('button', 'rf-btn rf-primary rf-tb-run');
      runBtn.type = 'button';
      runBtn.title = 'Run & check across all input sets';
      runBtn.append(
        makeSvgIcon('nk-ic', '0 0 24 24', [['polygon', { points: '6,4 20,12 6,20', fill: 'currentColor' }]]),
        h('span', '', 'Run & Check')
      );
      runBtn.addEventListener('click', runCheckAction);
      tbEl.appendChild(runBtn);

      const stepGrp = h('div', 'rf-tb-group');
      const stepBtn = h('button', 'rf-btn rf-tb-btn');
      stepBtn.type = 'button';
      stepBtn.title = 'Step one instruction in Code Executioner';
      stepBtn.disabled = sim.trace.length === 0;
      stepBtn.append(
        makeSvgIcon('nk-ic', '0 0 24 24', [
          ['polygon', { points: '5,5 15,12 5,19', fill: 'currentColor' }],
          ['rect', { x: '17', y: '5', width: '2.4', height: '14', fill: 'currentColor' }],
        ]),
        h('span', 'rf-tb-lbl', 'Step')
      );
      stepBtn.addEventListener('click', () => {
        if (sim.trace.length === 0) return;
        if (sandboxStepIdx < 0 || sandboxStepIdx >= sim.trace.length - 1) {
          sandboxStepIdx = 0;
        } else {
          sandboxStepIdx++;
        }
        renderUI();
      });

      const resetBtn = h('button', 'rf-btn rf-tb-btn');
      resetBtn.type = 'button';
      resetBtn.title = 'Reset to initial inputs (before step 1)';
      resetBtn.append(
        makeSvgIcon('nk-ic', '0 0 24 24', [
          ['path', { d: 'M4 12a8 8 0 1 0 2.3-5.6L4 8.5M4 4v4.5h4.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'square' }],
        ])
      );
      resetBtn.addEventListener('click', () => {
        sandboxStepIdx = sandboxStepIdx === -2 ? -1 : -2;
        renderUI();
      });
      stepGrp.append(stepBtn, resetBtn);
      tbEl.appendChild(stepGrp);

      if (isSolved && curPos + 1 < chapterItems.length) {
        const nextBtn = h('button', 'rf-btn rf-accent', 'Next Lesson →');
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', () => {
          curPos++;
          selectCurrentPuzzle();
          emit('course_puzzle_select', { chapter: curChapter, puzzle: chapterItems[curPos].id });
          renderUI();
        });
        tbEl.appendChild(nextBtn);
      }

      tbEl.appendChild(h('span', 'mt-course-tb-spacer'));

      if (pHint || pLine0) {
        const hintBtn = h('button', 'rf-btn rf-tb-btn', showHint ? 'Hide Hint' : '💡 Hint');
        hintBtn.type = 'button';
        hintBtn.addEventListener('click', () => {
          showHint = !showHint;
          if (showHint) emit('course_hint', { chapter: curChapter, puzzle: item.id });
          renderUI();
        });
        tbEl.appendChild(hintBtn);
      }

      const clrBtn = h('button', 'rf-btn rf-tb-btn', 'Clear');
      clrBtn.type = 'button';
      clrBtn.addEventListener('click', () => {
        if (isWarmup) warmupProg = [];
        else cx.prog_clear();
        invalidCourseInputs.clear();
        lastCheckMsg = '';
        lastCheckOk = false;
        sandboxStepIdx = -1;
        renderUI();
      });
      tbEl.appendChild(clrBtn);

      const fullLink = h('a', 'rf-btn rf-tb-btn mt-cfull', 'Full Bench ↗');
      fullLink.href = `index.html?v=20261215.37#p=${benchPIdx}&return=${encodeURIComponent('refresh.html')}`;
      tbEl.appendChild(fullLink);
    }

    // Build 2-column split body: Left = Lesson Editor, Right = Code Executioner Sandbox
    bodyEl.replaceChildren();
    const leftCol = h('div', 'rf-hw-modal-col');
    const rightCol = h('aside', 'rf-hw-modal-col rf-hw-sandbox');
    rightCol.setAttribute('aria-label', 'Code Executioner sandbox showing inputs, outputs, registers and trace');

    // --- LEFT COLUMN: Lesson Prompt, RV32I Program Editor, Palette ---
    leftCol.append(
      h('strong', 'mt-course-ptitle', `${curPos + 1}/${chapterItems.length} · ${pTitle}${parLines ? ` (par ${parLines}L)` : ''}`)
    );
    if (pIntro) leftCol.append(h('p', 'mt-course-brief', pIntro));
    if (pGoal) leftCol.append(h('p', 'mt-course-goal', `Goal: ${pGoal}`));
    if (!pIntro && !pGoal && pLine0) leftCol.append(h('p', 'mt-course-brief', pLine0));

    const unitNameForBits = (bw) => (bw === 1 ? 'bit' : bw === 4 ? 'nibble' : bw === 8 ? 'byte' : 'word');
    const regOptionLabel = (r, simObj, isSingle, unitName) => {
      const rn = simObj.regNames[r] || `x${r}`;
      if (r === 0) return `${rn} (always 0)`;
      const role = simObj.roles[r] | 0;
      if (role === 3) return `${rn} (${isSingle ? unitName : 'IN/OUT'})`;
      if (role & 2) return `${rn} (OUT)`;
      if (role & 1) return `${rn} (IN)`;
      return `${rn} (temp)`;
    };

    // Editable RV32I Program Lines
    const progWrap = h('div', 'mt-cprog');
    if (plen === 0) {
      progWrap.append(h('div', 'mt-cprog-empty', 'Tap an instruction below to add your first line of RV32I code.'));
    } else if (isWarmup) {
      const wUnit = unitNameForBits(w.bitWidth || 8);
      for (let i = 0; i < warmupProg.length; i++) {
        const ins = warmupProg[i];
        const spec = WARMUP_OP_SPEC[ins.op] || { kind: 'imm', min: -16, max: 255 };
        const row = h('div', 'mt-cprog-row mono' + (i === activePcLine ? ' is-pc' : ''));
        row.append(
          h('span', 'mt-cprog-idx', `${i + 1}.`),
          h('span', 'mt-cprog-op', ins.op)
        );
        const singleInPlace = (w.inReg === w.outReg) && spec.kind !== 'reg' && ins.rd === w.outReg && ins.rs1 === w.inReg;
        const makeRegSel = (field, label) => {
          const sel = document.createElement('select');
          sel.className = 'mt-cinput mono';
          sel.setAttribute('aria-label', `${ins.op} ${label}`);
          for (let r = 0; r < regCount; r++) {
            const opt = document.createElement('option');
            opt.value = String(r);
            opt.textContent = regOptionLabel(r, sim, w.inReg === w.outReg, wUnit);
            if (r === ins[field]) opt.selected = true;
            sel.appendChild(opt);
          }
          sel.addEventListener('change', () => {
            ins[field] = Number(sel.value) | 0;
            lastCheckMsg = '';
            sandboxStepIdx = -1;
            renderUI();
          });
          return sel;
        };
        if (singleInPlace) {
          const regName = sim.regNames[w.inReg] || `x${w.inReg}`;
          const pill = h('span', 'mt-prog-reg-pill', `${regName} (${wUnit})`);
          pill.title = `${regName} holds the active ${wUnit} (input & output)`;
          const argLblTxt = (ins.op === 'srli' || ins.op === 'slli' || ins.op === 'srai') ? 'shift:' : (ins.op === 'addi' ? 'add:' : 'mask:');
          row.append(pill, h('span', 'mt-prog-arg-lbl', argLblTxt));
        } else {
          row.append(makeRegSel('rd', 'rd'), makeRegSel('rs1', 'rs1'));
        }
        if (spec.kind === 'reg') {
          row.append(makeRegSel('rs2', 'rs2'));
        } else {
          const bw = w.bitWidth || 8;
          const uMax = bw === 1 ? 1 : bw === 4 ? 15 : bw === 8 ? 255 : 2047;
          const isShift = ins.op === 'slli' || ins.op === 'srli' || ins.op === 'srai';
          const minV = isShift ? 0 : (ins.op === 'addi' ? -uMax : 0);
          const maxV = isShift ? Math.max(0, bw - 1) : uMax;
          const rangeLbl = `${minV}–${maxV}`;
          const key = `w_${i}`;
          const prevBad = invalidCourseInputs.get(key);

          const inp = document.createElement('input');
          inp.type = 'number';
          inp.className = 'mt-cinput is-num mono' + (prevBad ? ' is-invalid' : '');
          inp.value = prevBad ? prevBad.raw : String(ins.imm);
          inp.min = String(minV);
          inp.max = String(maxV);
          inp.placeholder = rangeLbl;
          inp.title = `Valid range for ${bw}-bit ${wUnit}: ${rangeLbl}`;
          inp.setAttribute('aria-label', `${ins.op} immediate (${rangeLbl})`);
          const errEl = h('span', 'mt-prog-err mono', prevBad ? prevBad.badge : '');
          errEl.hidden = !prevBad;

          const validateNum = (raw, allowPartial) => {
            const s = String(raw).trim();
            if (allowPartial && (s === '' || s === '-' || s === '+')) {
              inp.classList.remove('is-invalid');
              errEl.hidden = true;
              invalidCourseInputs.set(key, { raw, badge: rangeLbl, msg: `Line ${i + 1}: enter a value in ${rangeLbl}.` });
              return { ok: false };
            }
            const parsed = Number(s);
            if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
              const msg = `Line ${i + 1}: "${s || '(empty)'}" must be a whole number (${rangeLbl}).`;
              inp.classList.add('is-invalid');
              errEl.textContent = 'invalid';
              errEl.hidden = false;
              invalidCourseInputs.set(key, { raw, badge: 'invalid', msg });
              return { ok: false, msg };
            }
            if (parsed < minV || parsed > maxV) {
              const badge = `${rangeLbl} only`;
              const msg = `Line ${i + 1}: ${s} is out of range for ${bw}-bit ${wUnit} (${ins.op}) — valid range is ${rangeLbl}.`;
              inp.classList.add('is-invalid');
              errEl.textContent = badge;
              errEl.hidden = false;
              invalidCourseInputs.set(key, { raw, badge, msg });
              return { ok: false, msg };
            }
            inp.classList.remove('is-invalid');
            errEl.hidden = true;
            invalidCourseInputs.delete(key);
            return { ok: true, value: parsed };
          };
          const applyLiveNum = (raw, fullRedraw) => {
            const chk = validateNum(raw, !fullRedraw);
            if (!chk.ok) return;
            ins.imm = chk.value;
            lastCheckMsg = '';
            sandboxStepIdx = -1;
            if (fullRedraw) renderUI();
            else renderRightSandbox();
          };
          inp.addEventListener('input', () => applyLiveNum(inp.value, false));
          inp.addEventListener('change', () => applyLiveNum(inp.value, true));
          inp.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              const chk = validateNum(inp.value, false);
              if (!chk.ok) {
                lastCheckOk = false;
                lastCheckMsg = chk.msg || `Line ${i + 1}: enter a value in ${rangeLbl}.`;
                renderUI();
                return;
              }
              ins.imm = chk.value;
              runCheckAction();
            }
          });
          row.append(inp, errEl);
        }
        const del = h('button', 'rf-sbtn is-del mt-cdel', '✕');
        del.type = 'button';
        del.setAttribute('aria-label', `Delete line ${i + 1}`);
        del.addEventListener('click', () => {
          warmupProg.splice(i, 1);
          invalidCourseInputs.clear();
          lastCheckMsg = '';
          sandboxStepIdx = -1;
          renderUI();
        });
        row.appendChild(del);
        progWrap.appendChild(row);
      }
    } else {
      for (let i = 0; i < plen; i++) {
        const op = cx.prog_op(i);
        const opName = readCoreStr(cx, 'pal_name', op);
        const nargs = cx.pal_nargs(op);
        const row = h('div', 'mt-cprog-row mono' + (i === activePcLine ? ' is-pc' : ''));
        row.append(
          h('span', 'mt-cprog-idx', `${i + 1}.`),
          h('span', 'mt-cprog-op', opName)
        );
        for (let a = 0; a < nargs; a++) {
          const kind = cx.pal_kind(op, a); // 1=reg, 2=imm, 3=line
          const curVal = cx.prog_arg(i, a) | 0;
          if (kind === 1) {
            const sel = document.createElement('select');
            sel.className = 'mt-cinput mono';
            sel.setAttribute('aria-label', `${opName} register ${a + 1}`);
            for (let r = 0; r < regCount; r++) {
              const opt = document.createElement('option');
              opt.value = String(r);
              opt.textContent = regOptionLabel(r, sim, false, 'word');
              if (r === curVal) opt.selected = true;
              sel.appendChild(opt);
            }
            sel.addEventListener('change', () => {
              cx.prog_set_arg(i, a, Number(sel.value) | 0);
              lastCheckMsg = '';
              sandboxStepIdx = -1;
              renderUI();
            });
            row.appendChild(sel);
          } else {
            const minV = kind === 2 ? cx.pal_imm_min(op) : 0;
            const maxV = kind === 2 ? cx.pal_imm_max(op) : pmax;
            const rangeLbl = `${minV}..${maxV}`;
            const key = `c_${i}_${a}`;
            const prevBad = invalidCourseInputs.get(key);
            const inp = document.createElement('input');
            inp.type = 'number';
            inp.className = 'mt-cinput is-num mono' + (prevBad ? ' is-invalid' : '');
            inp.value = prevBad ? prevBad.raw : String(curVal);
            inp.min = String(minV);
            inp.max = String(maxV);
            inp.placeholder = rangeLbl;
            inp.title = `Valid range: ${rangeLbl}`;
            inp.setAttribute('aria-label', `${opName} arg ${a + 1} (${rangeLbl})`);
            const errEl = h('span', 'mt-prog-err mono', prevBad ? prevBad.badge : '');
            errEl.hidden = !prevBad;
            const validateNum = (raw, allowPartial) => {
              const s = String(raw).trim();
              if (allowPartial && (s === '' || s === '-' || s === '+')) {
                inp.classList.remove('is-invalid');
                errEl.hidden = true;
                invalidCourseInputs.set(key, { raw, badge: rangeLbl, msg: `Line ${i + 1}: enter a value in ${rangeLbl}.` });
                return { ok: false };
              }
              const parsed = Number(s);
              if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
                const msg = `Line ${i + 1}: "${s || '(empty)'}" must be a whole number (${rangeLbl}).`;
                inp.classList.add('is-invalid');
                errEl.textContent = 'invalid';
                errEl.hidden = false;
                invalidCourseInputs.set(key, { raw, badge: 'invalid', msg });
                return { ok: false, msg };
              }
              if (parsed < minV || parsed > maxV) {
                const badge = `${rangeLbl} only`;
                const msg = `Line ${i + 1}: ${s} is out of range for ${opName} (${rangeLbl}).`;
                inp.classList.add('is-invalid');
                errEl.textContent = badge;
                errEl.hidden = false;
                invalidCourseInputs.set(key, { raw, badge, msg });
                return { ok: false, msg };
              }
              inp.classList.remove('is-invalid');
              errEl.hidden = true;
              invalidCourseInputs.delete(key);
              return { ok: true, value: parsed };
            };
            const applyLiveNum = (raw, fullRedraw) => {
              const chk = validateNum(raw, !fullRedraw);
              if (!chk.ok) return;
              cx.prog_set_arg(i, a, chk.value);
              lastCheckMsg = '';
              sandboxStepIdx = -1;
              if (fullRedraw) renderUI();
              else renderRightSandbox();
            };
            inp.addEventListener('input', () => applyLiveNum(inp.value, false));
            inp.addEventListener('change', () => applyLiveNum(inp.value, true));
            inp.addEventListener('keydown', (ev) => {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                const chk = validateNum(inp.value, false);
                if (!chk.ok) {
                  lastCheckOk = false;
                  lastCheckMsg = chk.msg || `Line ${i + 1}: enter a value in ${rangeLbl}.`;
                  renderUI();
                  return;
                }
                cx.prog_set_arg(i, a, chk.value);
                runCheckAction();
              }
            });
            row.append(inp, errEl);
          }
        }
        const del = h('button', 'rf-sbtn is-del mt-cdel', '✕');
        del.type = 'button';
        del.setAttribute('aria-label', `Delete line ${i + 1}`);
        del.addEventListener('click', () => {
          cx.prog_delete(i);
          invalidCourseInputs.clear();
          lastCheckMsg = '';
          sandboxStepIdx = -1;
          renderUI();
        });
        row.appendChild(del);
        progWrap.appendChild(row);
      }
    }
    leftCol.appendChild(progWrap);

    if (showHint && (pHint || pLine0)) {
      leftCol.append(h('div', 'mt-course-hint mono', `💡 Hint: ${pHint || pLine0}`));
    }
    if (lastCheckMsg) {
      leftCol.append(h('div', 'mt-course-status mono' + (lastCheckOk ? ' is-ok' : ' is-err'), lastCheckMsg));
    } else if (isSolved) {
      leftCol.append(h('div', 'mt-course-status mono is-ok', '✅ Solved! Tap Next Lesson → or keep experimenting.'));
    }

    // Chapter-focused RV32I Instruction Palette
    if (isWarmup) {
      const makeWarmupBtn = (name, featured) => {
        const spec = WARMUP_OP_SPEC[name] || { kind: 'imm', note: name };
        const btn = h('button', 'rf-sbtn mono' + (featured ? ' is-focus-op' : ''));
        btn.type = 'button';
        btn.disabled = plen >= pmax;
        btn.title = spec.note || name;
        const ic = makeOpIcon(name, 'op-ic rf-op-ic');
        if (ic) btn.append(ic, document.createTextNode(name));
        else btn.textContent = `+ ${name}`;
        btn.addEventListener('click', () => {
          if (warmupProg.length < pmax) {
            warmupProg.push({ op: name, rd: w.outReg, rs1: w.inReg, rs2: 0, imm: 0 });
            lastCheckMsg = '';
            sandboxStepIdx = -1;
            renderUI();
          }
        });
        return btn;
      };
      const palWrap = h('div', 'mt-cpal');
      for (const opName of (w.focusOps || [])) palWrap.appendChild(makeWarmupBtn(opName, true));
      leftCol.appendChild(palWrap);
      if (w.otherOps && w.otherOps.length) {
        const more = document.createElement('details');
        more.className = 'nk-details mt-more-ops';
        more.append(h('summary', '', `Other ops (${w.otherOps.length})`));
        const morePal = h('div', 'mt-cpal');
        for (const opName of w.otherOps) morePal.appendChild(makeWarmupBtn(opName, false));
        more.appendChild(morePal);
        leftCol.appendChild(more);
      }
    } else {
      const FOCUS_BY_CH = {
        0: new Set(['li', 'mv', 'addi', 'add', 'sub']),
        1: new Set(['li', 'mv', 'addi', 'add', 'sub']),
        2: new Set(['beq', 'bne', 'blt', 'bge', 'j', 'jal', 'ret']),
        4: new Set(['andi', 'ori', 'xori', 'slli', 'srli', 'srai', 'and', 'or', 'xor']),
        5: new Set(['andi', 'ori', 'xori', 'slli', 'srli', 'srai', 'slt', 'sltu', 'lw', 'sw', 'lb', 'lbu', 'sb', 'jal', 'jalr']),
      };
      const focusSet = FOCUS_BY_CH[curChapter] || null;
      const makeOpBtn = (o, featured) => {
        const name = readCoreStr(cx, 'pal_name', o);
        const btn = h('button', 'rf-sbtn mono' + (featured ? ' is-focus-op' : ''));
        btn.type = 'button';
        btn.disabled = plen >= pmax;
        btn.title = readCoreStr(cx, 'pal_note', o) || name;
        const ic = makeOpIcon(name, 'op-ic rf-op-ic');
        if (ic) btn.append(ic, document.createTextNode(name));
        else btn.textContent = `+ ${name}`;
        btn.addEventListener('click', () => {
          if (cx.prog_len() < cx.prog_max()) {
            const idx = cx.prog_len();
            cx.prog_insert(idx, o);
            let outReg = 1;
            let inReg = 1;
            for (let r = 0; r < regCount; r++) {
              if (sim.roles[r] & 2) { outReg = r; break; }
            }
            for (let r = 0; r < regCount; r++) {
              if (sim.roles[r] & 1) { inReg = r; break; }
            }
            if (cx.pal_nargs(o) >= 1 && cx.pal_kind(o, 0) === 1) cx.prog_set_arg(idx, 0, outReg);
            if (cx.pal_nargs(o) >= 2 && cx.pal_kind(o, 1) === 1) cx.prog_set_arg(idx, 1, inReg);
            lastCheckMsg = '';
            sandboxStepIdx = -1;
            renderUI();
          }
        });
        return btn;
      };
      const primaryOps = [];
      const otherOps = [];
      const pCount = cx.pal_count();
      for (let o = 0; o < pCount; o++) {
        if (!cx.pal_allowed(o)) continue;
        const name = readCoreStr(cx, 'pal_name', o).toLowerCase();
        if (!focusSet || focusSet.has(name)) primaryOps.push(o);
        else otherOps.push(o);
      }
      const palWrap = h('div', 'mt-cpal');
      for (const o of (primaryOps.length ? primaryOps : otherOps)) {
        palWrap.appendChild(makeOpBtn(o, primaryOps.length > 0));
      }
      leftCol.appendChild(palWrap);
      if (primaryOps.length && otherOps.length) {
        const more = document.createElement('details');
        more.className = 'nk-details mt-more-ops';
        more.append(h('summary', '', `Other ops (${otherOps.length})`));
        const morePal = h('div', 'mt-cpal');
        for (const o of otherOps) morePal.appendChild(makeOpBtn(o, false));
        more.appendChild(morePal);
        leftCol.appendChild(more);
      }
    }

    // --- RIGHT COLUMN: Live Code Executioner Sandbox (re-renders live while typing without losing focus) ---
    function renderRightSandbox() {
      rightCol.replaceChildren();
      const curPlen = isWarmup ? warmupProg.length : cx.prog_len();
      const curSims = [];
      for (let s = 0; s < nSets; s++) curSims.push(simSet(s));
      const curSim = curSims[activeSetIdx] || curSims[0];
      const curStepIdx = sandboxStepIdx >= curSim.trace.length
        ? (curSim.trace.length ? curSim.trace.length - 1 : -1)
        : sandboxStepIdx;
      const curInitView = curStepIdx === -2 || curSim.trace.length === 0;
      const curInsp = (curStepIdx >= 0 && curSim.trace[curStepIdx]) ? curSim.trace[curStepIdx] : null;
      const curLiveRegs = curInitView ? curSim.initRegs : (curInsp ? curInsp.regs : curSim.finalRegs);
      const curPassingSets = curSims.filter((s) => s.passed).length;

      const sbHead = h('div', 'hw-sb-head');
      const sbChip = h('div', 'hw-sb-chip mt-csb-chip');
      sbChip.appendChild(makeSvgIcon('rf-hw-svg', '0 0 24 24', [
        ['rect', { x: '6', y: '6', width: '12', height: '12', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' }],
        ['path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' }],
        ['polygon', { points: '10,9.5 15,12 10,14.5', fill: 'currentColor' }],
      ]));
      const sbHeadTxt = h('div', 'hw-sb-head-txt');
      sbHeadTxt.append(
        h('strong', '', `${pTitle} · Code Executioner`),
        h('span', 'mono', `Set ${activeSetIdx + 1}/${nSets} · ${curPlen}/${pmax} ops · ${curInsp ? curInsp.cycles : (curInitView ? 0 : curSim.cycles)} cyc · ${curPassingSets}/${nSets} pass`)
      );
      sbHead.append(sbChip, sbHeadTxt);
      rightCol.appendChild(sbHead);

      // Input Test Set Selector (inspect every test case's inputs & outputs)
      if (nSets > 1) {
        const setSec = h('div', 'hw-sb-section');
        const setKick = h('div', 'hw-sb-kicker');
        setKick.append(
          h('span', '', 'Input Test Sets'),
          h('span', 'mono', `${curPassingSets}/${nSets} passing`)
        );
        setSec.appendChild(setKick);
        const setRow = h('div', 'mt-csets');
        for (let s = 0; s < nSets; s++) {
          const sSim = curSims[s];
          const statusMark = curPlen > 0 ? (sSim.passed ? '✓ ' : '✕ ') : '';
          const btn = h(
            'button',
            'mt-cset-btn mono' +
              (s === activeSetIdx ? ' is-cur' : '') +
              (curPlen > 0 ? (sSim.passed ? ' is-pass' : ' is-fail') : ''),
            `${statusMark}Set ${s + 1}`
          );
          btn.type = 'button';
          btn.addEventListener('click', () => {
            activeSetIdx = s;
            sandboxStepIdx = -1;
            renderUI();
          });
          setRow.appendChild(btn);
        }
        setSec.appendChild(setRow);
        rightCol.appendChild(setSec);
      }

      // 1. Diagnostic Verdict ("Why Output Fails" / Pass Readout)
      const outRegs = [];
      const inRegs = [];
      const sampleVals = [];
      for (let r = 0; r < curSim.regCount; r++) {
        if (curSim.roles[r] & 1) {
          inRegs.push(r);
          sampleVals.push(curSim.initRegs[r]);
        }
        if (curSim.roles[r] & 2) {
          outRegs.push(r);
          sampleVals.push(curLiveRegs[r], curSim.wantRegs[r]);
        }
      }
      const bitWidth = chooseBitWidth(sampleVals, fixedBitWidth);
      const hexDigits = Math.max(1, Math.ceil(bitWidth / 4));
      const widthMask = bitWidth >= 32 ? 0xFFFFFFFF : ((1 << bitWidth) - 1);
      const widthLabel = bitWidth === 1
        ? '1 Bit · 1-bit'
        : (bitWidth === 4 ? '1 Nibble · 4-bit' : (bitWidth === 8 ? '1 Byte · 8-bit' : `${bitWidth}-bit Word`));
      const fmtValDesc = (v) => bitWidth === 1 ? `${(v >>> 0) & 1}` : `${v} (${fmtHex(v, hexDigits)})`;

      const mismatches = [];
      for (const r of outRegs) {
        const got = curLiveRegs[r] | 0;
        const want = curSim.wantRegs[r] | 0;
        if (got !== want) {
          const diff = (got ^ want) >>> 0;
          let diffCnt = 0;
          for (let b = 0; b < bitWidth; b++) if ((diff >>> b) & 1) diffCnt++;
          mismatches.push({ r, name: curSim.regNames[r], got, want, diff, diffCnt });
        }
      }

      const reasons = [];
      let verdictTone = 'is-warn';
      let verdictTitle = 'Ready to Test';

      if (curPlen === 0) {
        verdictTone = 'is-warn';
        verdictTitle = 'No Instructions Yet — Initial Inputs & Target Outputs';
        for (const m of mismatches) {
          reasons.push(`${m.name} starts at ${fmtValDesc(m.got)} — want ${fmtValDesc(m.want)}, ${m.diffCnt} bit${m.diffCnt === 1 ? '' : 's'} off.`);
        }
        if (!reasons.length) reasons.push('Add an RV32I instruction on the left to watch inputs transform into outputs.');
      } else if (curSim.status === RUN_ERROR) {
        verdictTone = 'is-err';
        verdictTitle = 'Failed: Illegal Instruction / Fault';
        reasons.push('The RV32I core hit an illegal instruction or invalid operand. Edit or delete the faulty line.');
      } else if (curSim.loopCapHit) {
        verdictTone = 'is-err';
        verdictTitle = `Failed: Loop Exceeded ${MAX_SANDBOX_STEPS}-Step Sandbox Cap`;
        reasons.push('Your branch jumped backward without terminating. Check your loop counter and branch condition.');
      } else if (mismatches.length > 0) {
        verdictTone = curInitView ? 'is-warn' : 'is-err';
        verdictTitle = curInitView
          ? `Initial State (Before Step 1) · Set ${activeSetIdx + 1}/${nSets}`
          : (curInsp
            ? `Step ${curInsp.step}/${curSim.trace.length} · ${mismatches.length} Output${mismatches.length === 1 ? '' : 's'} Not Ready Yet`
            : `Failed on Set ${activeSetIdx + 1}/${nSets}: Output Mismatch`);
        for (const m of mismatches) {
          reasons.push(`${m.name} = ${fmtValDesc(m.got)}, expected ${fmtValDesc(m.want)} · ${m.diffCnt} ${m.diffCnt === 1 ? 'bit' : 'bits'} off.`);
        }
        if (curSim.discardedAny) {
          reasons.push('Note: a write to x0 was discarded because x0 is hardwired to 0.');
        }
      } else if (curPassingSets < nSets) {
        const firstFail = curSims.findIndex((s) => !s.passed);
        verdictTone = 'is-warn';
        verdictTitle = `✓ Set ${activeSetIdx + 1}/${nSets} Matches, But Set ${firstFail + 1} Fails`;
        reasons.push(`Your code works on Set ${activeSetIdx + 1}, but only ${curPassingSets}/${nSets} input sets pass.`);
        reasons.push(`Click "✕ Set ${firstFail + 1}" above to inspect the failing inputs & outputs.`);
      } else {
        verdictTone = 'is-ok';
        verdictTitle = isSolved
          ? `✓ Verified & Solved (${curPassingSets}/${nSets} Sets Pass)`
          : (curInsp
            ? `✓ Output Matches at Step ${curInsp.step}!`
            : `✓ All ${nSets}/${nSets} Input Sets Match — Click Run & Check`);
        for (const r of outRegs) {
          const v = curLiveRegs[r] | 0;
          reasons.push(`${curSim.regNames[r]} = ${fmtValDesc(v)} matches target (${curPlen} op${curPlen === 1 ? '' : 's'}, ${curSim.cycles} cyc).`);
        }
      }

      const vBox = h('div', 'hw-sb-verdict ' + verdictTone);
      vBox.appendChild(h('div', 'hw-sb-verdict-title', verdictTitle));
      const vList = h('ul', 'hw-sb-verdict-list');
      for (const rTxt of reasons) vList.appendChild(h('li', '', rTxt));
      vBox.appendChild(vList);
      rightCol.appendChild(vBox);

      // 2. Inputs & Outputs Inspector (bit / nibble / byte / word width-matched + active mask preview)
      const ioSec = h('div', 'hw-sb-section');
      const ioKick = h('div', 'hw-sb-kicker');
      ioKick.append(
        h('span', '', `Inputs & Outputs (${widthLabel})`),
        h('span', 'mono', mismatches.length === 0 ? '✓ Match' : `${mismatches.length} mismatch`)
      );
      ioSec.appendChild(ioKick);

      const renderBitRow = (lbl, val, wantVal, mode, decOverride = null) => {
        const row = h('div', 'hw-sb-bit-row');
        row.appendChild(h('span', 'hw-sb-bit-lbl', lbl));
        const cells = h('div', 'hw-sb-bits');
        if (bitWidth <= 16) {
          for (let b = bitWidth - 1; b >= 0; b--) {
            const bit = (val >>> b) & 1;
            const gBit = (wantVal >>> b) & 1;
            let cls = 'hw-sb-bit';
            let txt = String(bit);
            if (mode === 'out') cls += bit === gBit ? ' is-match' : ' is-mismatch';
            else if (mode === 'diff') {
              cls += bit ? ' is-flip' : '';
              txt = bit ? '^' : '·';
            } else if (mode === 'mask' && bit === 1) {
              cls += ' is-mask1';
            }
            if (bitWidth > 4 && b > 0 && b % 4 === 0) cls += ' is-nib-gap';
            const cell = h('span', cls, txt);
            cell.title = `Bit ${b}: ${bit}`;
            cells.appendChild(cell);
          }
        } else {
          for (let nib = 7; nib >= 0; nib--) {
            const shift = nib * 4;
            const nv = (val >>> shift) & 0xF;
            const gv = (wantVal >>> shift) & 0xF;
            let cls = 'hw-sb-bit';
            if (mode === 'out') cls += nv === gv ? ' is-match' : ' is-mismatch';
            else if (mode === 'diff' && nv !== 0) cls += ' is-flip';
            const cell = h('span', cls, nv.toString(16).toUpperCase());
            cell.title = `Bits [${shift + 3}:${shift}] = 0x${nv.toString(16).toUpperCase()}`;
            cells.appendChild(cell);
          }
        }
        const maskedVal = (val >>> 0) & widthMask;
        const maskedHex = bitWidth === 1 ? String(maskedVal & 1) : fmtHex(maskedVal, hexDigits);
        const rightVal = mode === 'diff'
          ? h('span', 'hw-sb-hex', maskedHex)
          : h('span', 'mt-csb-dec', decOverride != null ? String(decOverride) : `${bitWidth === 1 ? (maskedVal & 1) : (val | 0)}`);
        row.append(cells, rightVal);
        if (mode !== 'diff' && bitWidth > 1) {
          row.appendChild(h('span', 'hw-sb-hex', maskedHex));
        }
        return row;
      };

      const activeStep = curInsp || (curSim.trace.length ? curSim.trace[curSim.trace.length - 1] : null);
      const maskOpSym = activeStep && activeStep.imm != null
        ? (activeStep.opName === 'andi' ? '&' : activeStep.opName === 'ori' ? '|' : activeStep.opName === 'xori' ? '^' : null)
        : null;

      const renderBitHeaderRows = () => {
        const frag = document.createDocumentFragment();
        const posRow = h('div', 'hw-sb-bit-row is-hdr');
        posRow.appendChild(h('span', 'hw-sb-bit-lbl', 'BITS'));
        const posCells = h('div', 'hw-sb-bits');
        if (bitWidth <= 16) {
          for (let b = bitWidth - 1; b >= 0; b--) {
            let cls = 'hw-sb-bit-hdr';
            if (bitWidth > 4 && b > 0 && b % 4 === 0) cls += ' is-nib-gap';
            const c = h('span', cls, `b${b}`);
            c.title = `Bit ${b} (value ${1 << b})`;
            posCells.appendChild(c);
          }
        } else {
          for (let nib = 7; nib >= 0; nib--) {
            const c = h('span', 'hw-sb-bit-hdr', `n${nib}`);
            c.title = `Hex nibble ${nib} (bits [${nib * 4 + 3}:${nib * 4}])`;
            posCells.appendChild(c);
          }
        }
        posRow.append(posCells, h('span', 'mt-csb-dec', 'DEC'));
        if (bitWidth > 1) posRow.appendChild(h('span', 'hw-sb-hex', 'HEX'));
        frag.appendChild(posRow);

        if (bitWidth <= 8) {
          const wtRow = h('div', 'hw-sb-bit-row is-hdr');
          wtRow.appendChild(h('span', 'hw-sb-bit-lbl', 'VAL'));
          const wtCells = h('div', 'hw-sb-bits');
          for (let b = bitWidth - 1; b >= 0; b--) {
            let cls = 'hw-sb-bit-hdr';
            if (bitWidth > 4 && b > 0 && b % 4 === 0) cls += ' is-nib-gap';
            wtCells.appendChild(h('span', cls, String(1 << b)));
          }
          wtRow.append(wtCells, h('span', 'mt-csb-dec', ''));
          if (bitWidth > 1) wtRow.appendChild(h('span', 'hw-sb-hex', ''));
          frag.appendChild(wtRow);
        }
        return frag;
      };

      const bitTable = h('div', 'hw-sb-bit-table mono');
      bitTable.appendChild(renderBitHeaderRows());
      if (inRegs.length > 0 || maskOpSym) {
        const inGrp = h('div', 'mt-csb-group');
        inGrp.appendChild(h('div', 'mt-csb-sublbl', maskOpSym ? 'Inputs & Bitmask' : 'Inputs'));
        for (const r of inRegs) {
          inGrp.appendChild(renderBitRow(`${curSim.regNames[r]} IN`, curSim.initRegs[r], curSim.initRegs[r], 'raw'));
        }
        if (maskOpSym) {
          inGrp.appendChild(renderBitRow(`MASK ${maskOpSym}`, activeStep.imm, 0, 'mask', activeStep.imm));
        }
        bitTable.appendChild(inGrp);
      }
      if (outRegs.length > 0) {
        const outGrp = h('div', 'mt-csb-group');
        outGrp.appendChild(h('div', 'mt-csb-sublbl', 'Outputs vs Expected'));
        for (const r of outRegs) {
          const curVal = curLiveRegs[r] | 0;
          const wantVal = curSim.wantRegs[r] | 0;
          const diffVal = (curVal ^ wantVal) >>> 0;
          const outLbl = curInsp ? `S${curInsp.step} ${curSim.regNames[r]}` : `${curSim.regNames[r]} OUT`;
          outGrp.append(
            renderBitRow(outLbl, curVal, wantVal, 'out'),
            renderBitRow('WANT', wantVal, wantVal, 'raw'),
            renderBitRow('XOR', diffVal, 0, 'diff')
          );
        }
        bitTable.appendChild(outGrp);
      }
      ioSec.appendChild(bitTable);
      rightCol.appendChild(ioSec);

      // 3. Live Sandbox Registers — show ONLY registers used by this puzzle or current program
      const usedRegs = new Set();
      for (let r = 0; r < curSim.regCount; r++) {
        if (curSim.roles[r] !== 0) usedRegs.add(r);
      }
      if (isWarmup) {
        for (const ins of warmupProg) {
          const spec = WARMUP_OP_SPEC[ins.op] || { kind: 'imm' };
          if (ins.rd >= 0 && ins.rd < curSim.regCount) usedRegs.add(ins.rd);
          if (ins.rs1 >= 0 && ins.rs1 < curSim.regCount) usedRegs.add(ins.rs1);
          if (spec.kind === 'reg' && ins.rs2 >= 0 && ins.rs2 < curSim.regCount) usedRegs.add(ins.rs2);
        }
      } else {
        for (let i = 0; i < curPlen; i++) {
          const op = cx.prog_op(i);
          const nargs = cx.pal_nargs(op);
          for (let a = 0; a < nargs; a++) {
            if (cx.pal_kind(op, a) === 1) {
              const r = cx.prog_arg(i, a) | 0;
              if (r >= 0 && r < curSim.regCount) usedRegs.add(r);
            }
          }
        }
      }
      for (const st of curSim.trace) {
        for (let r = 0; r < curSim.regCount; r++) {
          if (st.changedMask & (1 << r)) usedRegs.add(r);
        }
      }
      if (curSim.discardedAny) usedRegs.add(0);
      if (usedRegs.size === 0 && curSim.regCount > 1) usedRegs.add(1);
      const visibleRegs = Array.from(usedRegs).sort((a, b) => a - b);

      const regSec = h('div', 'hw-sb-section');
      const regKick = h('div', 'hw-sb-kicker');
      regKick.append(
        h('span', '', `${visibleRegs.length === 1 ? 'Active Register' : 'Sandbox Registers'} (${bitWidth}-bit)`),
        h('span', 'mono', curInitView
          ? 'Initial'
          : (curInsp
            ? `After step ${curInsp.step} (line ${curInsp.pc + 1})`
            : `Final (${curSim.trace.length} step${curSim.trace.length === 1 ? '' : 's'})`))
      );
      regSec.appendChild(regKick);

      const regGrid = h('div', 'hw-sb-regs mono' + (visibleRegs.length === 1 ? ' is-single' : ''));
      for (const r of visibleRegs) {
        const role = curSim.roles[r];
        const val = curLiveRegs[r] | 0;
        const want = curSim.wantRegs[r] | 0;
        const isOut = (role & 2) !== 0;
        const isIn = (role & 1) !== 0;
        const match = isOut && val === want;
        const changed = curInsp && ((curInsp.changedMask & (1 << r)) !== 0);
        const cell = h(
          'div',
          'hw-sb-reg mt-csb-reg' +
            (changed ? ' is-changed' : '') +
            (isOut ? (match ? ' is-ok' : ' is-out') : (isIn ? ' is-in' : ''))
        );
        const masked = (val >>> 0) & widthMask;
        let mainValTxt;
        let subVal;
        if (bitWidth === 1) {
          mainValTxt = String(masked & 1);
          subVal = '1-bit';
        } else if (bitWidth === 4) {
          mainValTxt = fmtBin(masked, 4);
          subVal = `${fmtHex(masked, 1)} · ${masked}`;
        } else if (bitWidth === 8 && isWarmup) {
          const b8 = fmtBin(masked, 8);
          mainValTxt = `${b8.slice(0, 4)} ${b8.slice(4)}`;
          subVal = `${fmtHex(masked, 2)} · ${masked}`;
        } else {
          mainValTxt = String(val);
          subVal = fmtHex(masked, hexDigits);
        }
        const top = h('div', 'mt-csb-reg-top');
        const regRoleLbl = regOptionLabel(r, curSim, visibleRegs.length === 1, unitNameForBits(bitWidth));
        top.append(
          h('span', 'hw-sb-reg-name', regRoleLbl),
          h('strong', '', mainValTxt)
        );
        const sub = h('div', 'mt-csb-reg-sub');
        const roleTxt = r === 0 ? 'always 0' : (role === 3 ? (match ? '✓ MATCH' : `→${want}`) : isOut ? (match ? '✓ MATCH' : `→${want}`) : isIn ? 'input' : 'temp');
        sub.append(
          h('span', '', subVal),
          h('span', '', roleTxt)
        );
        cell.append(top, sub);
        cell.title = `${curSim.regNames[r]} = ${val} (${bitWidth === 1 ? (masked & 1) : fmtHex(masked, hexDigits)})${isOut ? ` · target ${want}` : ''}`;
        regGrid.appendChild(cell);
      }
      regSec.appendChild(regGrid);
      rightCol.appendChild(regSec);

      // 4. Step-by-Step Execution Trace
      const traceSec = h('div', 'hw-sb-section');
      const traceKick = h('div', 'hw-sb-kicker');
      traceKick.append(
        h('span', '', 'Step-by-Step Execution Trace'),
        h('span', 'mono', `${curSim.trace.length} step${curSim.trace.length === 1 ? '' : 's'}`)
      );
      traceSec.appendChild(traceKick);

      const traceList = h('div', 'hw-sb-trace mono');
      if (curSim.trace.length === 0) {
        traceList.appendChild(h('div', 'hw-sb-empty', 'Add instructions on the left, then click Step or any trace line to inspect exact register & bit changes.'));
      } else {
        curSim.trace.forEach((st, idx) => {
          const isCur = !curInitView && (curInsp ? idx === curStepIdx : idx === curSim.trace.length - 1);
          const row = h('button', 'hw-sb-step' + (isCur ? ' is-cur' : ''));
          row.type = 'button';
          let deltaTxt = 'no change';
          if (st.discardedMask & 1) {
            deltaTxt = 'x0 write ignored';
          } else if (st.deltas.length > 0) {
            deltaTxt = st.deltas.map((d) => `${d.name}: ${d.before}→${d.after}`).join(', ');
          }
          row.append(
            h('span', 'hw-sb-step-idx', `#${st.step}`),
            h('span', 'hw-sb-step-asm', `[${String(st.pc + 1).padStart(2, '0')}] ${st.asm}`),
            h('span', 'hw-sb-step-delta', deltaTxt)
          );
          row.addEventListener('click', () => {
            sandboxStepIdx = idx;
            renderUI();
          });
          traceList.appendChild(row);
        });
      }
      traceSec.appendChild(traceList);
      rightCol.appendChild(traceSec);
    }

    renderRightSandbox();
    bodyEl.append(leftCol, rightCol);
  }

  async function openChapter(ch, startPuzzle = -1, focusOp = '') {
    if (!modal) return;
    curChapter = Math.max(0, Math.min(9, ch | 0));
    if (onVisibilityChange) onVisibilityChange(true); else modal.hidden = false;
    if (tbEl) {
      tbEl.replaceChildren();
      tbEl.hidden = true;
    }
    if (bodyEl) bodyEl.replaceChildren(h('div', 'mt-fb-hint', 'Loading interactive RV32I course bench…'));
    await ensureCore();
    const cx = core.ex;
    const total = cx.puzzle_count();
    chapterItems = [];
    const warmups = WARMUP_BY_CHAPTER[curChapter] || [];
    for (const w of warmups) {
      chapterItems.push({ type: 'warmup', id: w.id, warmup: w });
    }
    if (curChapter === 5) {
      // Include 32-bit Word ALU puzzles (36..39) here alongside 32-bit RAM/Word ops
      for (const id of WORD_ALU_CORE_IDS) {
        if (id < total) chapterItems.push({ type: 'core', id, pIdx: id });
      }
    }
    for (let i = 0; i < total; i++) {
      if (curChapter === 4 && WORD_ALU_CORE_IDS.has(i)) continue;
      if (cx.puzzle_chapter(i) === curChapter) {
        chapterItems.push({ type: 'core', id: i, pIdx: i });
      }
    }
    if (!chapterItems.length) chapterItems = [{ type: 'core', id: 0, pIdx: 0 }];

    const normOp = String(focusOp || '').trim().toLowerCase();
    let targetPos = -1;
    if (normOp) {
      targetPos = chapterItems.findIndex((it) => it.type === 'warmup' && it.warmup.focusOp === normOp);
      if (targetPos < 0 && normOp === 'slli') {
        targetPos = chapterItems.findIndex((it) => it.type === 'warmup' && it.warmup.focusOp === 'srli');
      }
    }
    if (targetPos < 0 && curChapter === 4 && warmups.length > 0) {
      if (startPuzzle === 37) {
        targetPos = chapterItems.findIndex((it) => it.type === 'warmup' && it.warmup.focusOp === 'srli');
      } else if (startPuzzle === 36) {
        targetPos = chapterItems.findIndex((it) => it.type === 'warmup' && it.warmup.focusOp === 'andi');
      } else if (startPuzzle < 0) {
        targetPos = 0;
      }
    }
    if (targetPos < 0 && startPuzzle >= 0) {
      targetPos = chapterItems.findIndex((it) => it.type === 'core' && it.pIdx === startPuzzle);
    }
    curPos = targetPos >= 0 ? targetPos : 0;
    selectCurrentPuzzle();
    emit('course_open', { chapter: curChapter, puzzle: chapterItems[curPos].id, focusOp: normOp });
    renderUI();
  }

  function getState() {
    if (!modal || modal.hidden || !core || !chapterItems.length) return { open: false };
    const item = chapterItems[curPos];
    if (item.type === 'warmup') {
      return {
        open: true,
        chapter: curChapter,
        puzzle: item.id,
        title: item.warmup.title,
        goal: item.warmup.goal,
        program: warmupProg.map(fmtWarmupAsm),
        activeSetIdx,
        sandboxStepIdx,
        lastCheckMsg,
        lastCheckOk,
      };
    }
    const cx = core.ex;
    const pIdx = item.pIdx;
    const lines = [];
    const n = cx.prog_len();
    for (let i = 0; i < n; i++) lines.push(readCoreStr(cx, 'line_text', i));
    return {
      open: true,
      chapter: curChapter,
      puzzle: pIdx,
      title: readCoreStr(cx, 'puzzle_title', pIdx),
      goal: readCoreStr(cx, 'puzzle_goal'),
      program: lines,
      activeSetIdx,
      sandboxStepIdx,
      lastCheckMsg,
      lastCheckOk,
    };
  }

  return {
    openChapter,
    close,
    getState,
    getChapterName: (ch) => CHAPTER_NAMES[ch] || `Chapter ${ch}`,
  };
}
