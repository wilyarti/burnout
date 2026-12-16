// BURNOUT: EMP Memory Tree, Real RV32I Region Runner, Rules v2 Size Budgets & Earnings Upgrades (Issues #69, #74, #86).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles (strict CSP). All state, VM execution & verification live in core/mem_tree.c.
import { createCourseModal, loadDoneChapters } from './refresh_course_modal.js?v=20261216.91';

const MT_SAVE_KEY = 'burnout_memtree_v3';
const SCRIPTS_KEY = 'burnout_rf_scripts_v1';

const SHAPE_NAMES = [
  '1×N Strip', 'L-Shape (4×32 · 12W)', 'Ring (8×32 · 16W)', 'Holes (16×32 Bitmap)',
  'Spare-Row Remap (32×32)', '16×16 Framebuffer', '128×32 (512 B)', 'CPU Boot',
];

const FAULT_NAMES = [
  'Flipped bits → xori / xor',
  'Stuck-at-1 → andi / and',
  'Stuck-at-0 → ori / or',
  'Shifted bits → srli / slli',
  'Lost word → RAID XOR parity',
  'Mixed per row → damage table + syndrome',
];

/* Composable RV32I instruction palettes (gated ONLY by lesson + quiz via mt_w_op_unlocked, never Bytes) */
const PALETTE_SINGLE_OPS = [
  { op: 4,  label: 'xori a0,a0,1',   rd: 10, rs1: 10, rs2: 0,  imm: 1,    insnGroup: 0 },
  { op: 5,  label: 'andi a0,a0,5',   rd: 10, rs1: 10, rs2: 0,  imm: 5,    insnGroup: 1 },
  { op: 6,  label: 'ori a0,a0,0xA5', rd: 10, rs1: 10, rs2: 0,  imm: 0xA5, insnGroup: 2 },
  { op: 8,  label: 'srli a0,a0,2',   rd: 10, rs1: 10, rs2: 0,  imm: 2,    insnGroup: 3 },
  { op: 1,  label: 'nop (addi +0)',  rd: 0,  rs1: 0,  rs2: 0,  imm: 0,    insnGroup: 0 },
];

const PALETTE_LOOP_OPS = [
  { op: 12, label: 'lw t0,0(a0)',    rd: 5,  rs1: 10, rs2: 0,  imm: 0,    insnGroup: 5 },
  { op: 12, label: 'lw t1,0(a4)',    rd: 6,  rs1: 14, rs2: 0,  imm: 0,    insnGroup: 5 },
  { op: 20, label: 'lbu t0,0(a1)',   rd: 5,  rs1: 11, rs2: 0,  imm: 0,    insnGroup: 5 },
  { op: 12, label: 'lw t2,0(a5)',    rd: 7,  rs1: 15, rs2: 0,  imm: 0,    insnGroup: 5 },
  { op: 10, label: 'and t0,t0,t1',   rd: 5,  rs1: 5,  rs2: 6,  imm: 0,    insnGroup: 1 },
  { op: 9,  label: 'xor t0,t0,t1',   rd: 5,  rs1: 5,  rs2: 6,  imm: 0,    insnGroup: 6 },
  { op: 13, label: 'sw t0,0(a0)',    rd: 0,  rs1: 10, rs2: 5,  imm: 0,    insnGroup: 5 },
  { op: 13, label: 'sw t0,0(t2)',    rd: 0,  rs1: 7,  rs2: 5,  imm: 0,    insnGroup: 5 },
  { op: 1,  label: 'addi a0,a0,4',   rd: 10, rs1: 10, rs2: 0,  imm: 4,    insnGroup: 0 },
  { op: 1,  label: 'addi a4,a4,4',   rd: 14, rs1: 14, rs2: 0,  imm: 4,    insnGroup: 0 },
  { op: 1,  label: 'addi a1,a1,1',   rd: 11, rs1: 11, rs2: 0,  imm: 1,    insnGroup: 0 },
  { op: 1,  label: 'addi a5,a5,4',   rd: 15, rs1: 15, rs2: 0,  imm: 4,    insnGroup: 0 },
  { op: 1,  label: 'addi a2,a2,-1',  rd: 12, rs1: 12, rs2: 0,  imm: -1,   insnGroup: 0 },
  { op: 14, label: 'beq t0,x0,5',    rd: 0,  rs1: 5,  rs2: 0,  imm: 5,    insnGroup: 4 },
  { op: 15, label: 'bne a2,x0,-7',   rd: 0,  rs1: 12, rs2: 0,  imm: -7,   insnGroup: 4 },
  { op: 15, label: 'bne a2,x0,-10',  rd: 0,  rs1: 12, rs2: 0,  imm: -10,  insnGroup: 4 },
  { op: 0,  label: 'li t0,0',        rd: 5,  rs1: 0,  rs2: 0,  imm: 0,    insnGroup: 0 },
  { op: 5,  label: 'andi t1,t0,15',  rd: 6,  rs1: 5,  rs2: 0,  imm: 15,   insnGroup: 1 },
  { op: 7,  label: 'slli t1,t1,2',   rd: 6,  rs1: 6,  rs2: 0,  imm: 2,    insnGroup: 3 },
  { op: 2,  label: 'add t2,a0,t1',   rd: 7,  rs1: 10, rs2: 6,  imm: 0,    insnGroup: 6 },
  { op: 3,  label: 'sub t3,t2,a0',   rd: 28, rs1: 7,  rs2: 10, imm: 0,    insnGroup: 6 },
  { op: 16, label: 'blt t0,a2,-9',   rd: 0,  rs1: 5,  rs2: 12, imm: -9,   insnGroup: 4 },
  { op: 18, label: 'jal ra,5',       rd: 1,  rs1: 0,  rs2: 0,  imm: 5,    insnGroup: 7 },
  { op: 18, label: 'jal x0,8',       rd: 0,  rs1: 0,  rs2: 0,  imm: 8,    insnGroup: 7 },
  { op: 19, label: 'ret',            rd: 0,  rs1: 1,  rs2: 0,  imm: 0,    insnGroup: 7 },
];

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function readStr(ex, len) {
  if (!len || !ex.mt_text_ptr) return '';
  return new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ex.mt_text_ptr(), len));
}

function loadSavedScripts() {
  try {
    const raw = localStorage.getItem(SCRIPTS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.scripts)) return parsed.scripts;
  } catch {}
  return [];
}

function toleranceLabel(tol) {
  if (tol <= 125) return 'Hard';
  if (tol <= 170) return 'Normal';
  if (tol <= 260) return 'Relaxed';
  return 'Easy';
}

const MT_REGS = {
  x0: 0, zero: 0, ra: 1, sp: 2, gp: 3, tp: 4,
  t0: 5, t1: 6, t2: 7, s0: 8, fp: 8, s1: 9,
  a0: 10, a1: 11, a2: 12, a3: 13, a4: 14, a5: 15, a6: 16, a7: 17,
  s2: 18, s3: 19, s4: 20, s5: 21, s6: 22, s7: 23, s8: 24, s9: 25, s10: 26, s11: 27,
  t3: 28, t4: 29, t5: 30, t6: 31,
};
for (let i = 0; i < 32; i++) MT_REGS['x' + i] = i;

const MT_MMIO = {
  BAD: 0, GOOD: 4, ROW: 8, ROWS: 12, PARITY: 16, HOLE: 20, REMAP: 24, STRIDE: 28,
};

function parseIntLit(tok) {
  if (tok == null) return NaN;
  const s = tok.trim();
  if (/^-?0b[01_]+$/i.test(s)) {
    const neg = s.startsWith('-');
    const v = parseInt(s.replace(/^-?0b/i, '').replace(/_/g, ''), 2);
    return neg ? -v : v;
  }
  if (/^-?0x[0-9a-f_]+$/i.test(s)) {
    const neg = s.startsWith('-');
    const v = parseInt(s.replace(/^-?0x/i, '').replace(/_/g, ''), 16);
    return neg ? -v : v;
  }
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  return NaN;
}

function parseMtReg(tok) {
  if (!tok) return -1;
  const k = tok.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(MT_REGS, k) ? MT_REGS[k] : -1;
}

function parseMtMemArg(tok) {
  const m = tok && tok.trim().match(/^([^(]+)\(([^)]+)\)$/);
  if (!m) return null;
  const offRaw = m[1].trim();
  const base = parseMtReg(m[2]);
  if (base < 0) return null;
  const upper = offRaw.toUpperCase();
  const imm = Object.prototype.hasOwnProperty.call(MT_MMIO, upper) ? MT_MMIO[upper] : parseIntLit(offRaw);
  if (Number.isNaN(imm)) return null;
  return { base, imm };
}

function parseMtAsmLine(rawLine) {
  const clean = rawLine.replace(/[#;].*$/, '').replace(/^\s*\d+\.\s*/, '').trim();
  if (!clean) return { empty: true };
  const parts = clean.split(/[\s,]+/).filter(Boolean);
  const op = parts[0].toLowerCase();
  const a = parts.slice(1);
  if (op === 'nop') return { op: 1, rd: 0, rs1: 0, rs2: 0, imm: 0 };
  if (op === 'ret') return { op: 19, rd: 0, rs1: 1, rs2: 0, imm: 0 };
  if (op === 'li') {
    const rd = parseMtReg(a[0]), imm = parseIntLit(a[1]);
    if (rd < 0 || Number.isNaN(imm)) return { error: 'Use: li rd, imm' };
    return { op: 0, rd, rs1: 0, rs2: 0, imm };
  }
  const immOps = { addi: 1, xori: 4, andi: 5, ori: 6, slli: 7, srli: 8 };
  if (op in immOps) {
    const rd = parseMtReg(a[0]), rs1 = parseMtReg(a[1]), imm = parseIntLit(a[2]);
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} rd, rs1, imm` };
    return { op: immOps[op], rd, rs1, rs2: 0, imm };
  }
  const rOps = { add: 2, sub: 3, xor: 9, and: 10, or: 11 };
  if (op in rOps) {
    const rd = parseMtReg(a[0]), rs1 = parseMtReg(a[1]), rs2 = parseMtReg(a[2]);
    if (rd < 0 || rs1 < 0 || rs2 < 0) return { error: `Use: ${op} rd, rs1, rs2` };
    return { op: rOps[op], rd, rs1, rs2, imm: 0 };
  }
  if (op === 'lw') {
    const rd = parseMtReg(a[0]), mem = parseMtMemArg(a[1]);
    if (rd < 0 || !mem) return { error: 'Use: lw rd, 0(a0)' };
    return { op: 12, rd, rs1: mem.base, rs2: 0, imm: mem.imm };
  }
  if (op === 'lbu') {
    const rd = parseMtReg(a[0]), mem = parseMtMemArg(a[1]);
    if (rd < 0 || !mem) return { error: 'Use: lbu rd, 0(a1)' };
    return { op: 20, rd, rs1: mem.base, rs2: 0, imm: mem.imm };
  }
  if (op === 'sw') {
    const rs2 = parseMtReg(a[0]), mem = parseMtMemArg(a[1]);
    if (rs2 < 0 || !mem) return { error: 'Use: sw rs2, 0(a0)' };
    return { op: 13, rd: 0, rs1: mem.base, rs2, imm: mem.imm };
  }
  const brOps = { beq: 14, bne: 15, blt: 16, bge: 17 };
  if (op in brOps) {
    const rs1 = parseMtReg(a[0]), rs2 = parseMtReg(a[1]), imm = parseIntLit(a[2]);
    if (rs1 < 0 || rs2 < 0 || Number.isNaN(imm)) return { error: `Use: ${op} rs1, rs2, offset` };
    return { op: brOps[op], rd: 0, rs1, rs2, imm };
  }
  if (op === 'jal') {
    if (a.length === 1) {
      const imm = parseIntLit(a[0]);
      if (Number.isNaN(imm)) return { error: 'Use: jal rd, offset' };
      return { op: 18, rd: 1, rs1: 0, rs2: 0, imm };
    }
    const rd = parseMtReg(a[0]), imm = parseIntLit(a[1]);
    if (rd < 0 || Number.isNaN(imm)) return { error: 'Use: jal rd, offset' };
    return { op: 18, rd, rs1: 0, rs2: 0, imm };
  }
  if (op === 'jalr') {
    const rd = a.length >= 2 ? parseMtReg(a[0]) : 0;
    const rs1 = a.length >= 2 ? parseMtReg(a[1]) : parseMtReg(a[0]);
    const imm = a.length >= 3 ? parseIntLit(a[2]) : 0;
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: 'Use: jalr x0, ra, 0 (or ret)' };
    return { op: 19, rd, rs1, rs2: 0, imm };
  }
  return { error: `Unknown op "${parts[0]}"` };
}

export function createMemTreeController({
  ex,
  telemetry,
  onBytesChanged,
  onRegionRepaired,
  onRegionSelected,
  onQuizOpenChange,
  onRegionRunState,
  onProgramExecuted,
  onCoachRun,
  onCoachPurchase,
  onCoachRegion,
}) {
  const emit = (kind, data) => { if (telemetry) telemetry.emit(kind, data); };
  const win = document.getElementById('rf-screen-map') || document.getElementById('rf-win-memtree');
  const treeListEl = document.getElementById('rf-mt-tree');
  const addrInputEl = document.getElementById('rf-mt-addr');
  const addrFieldsEl = document.getElementById('rf-mt-fields');
  const decodeStripEl = document.getElementById('rf-mt-decode-strip');
  const regionBoxEl = document.getElementById('rf-mt-region');
  const bytesBadgeEl = document.getElementById('rf-mt-bytes');
  const decodeAnimBtn = document.getElementById('rf-mt-anim-btn');
  const addrDetailsEl = document.getElementById('rf-mt-addr-details');
  const addrPreviewEl = document.getElementById('rf-mt-addr-preview');

  // Rule 3: Difficulty Tolerance Slider
  const tolSliderEl = document.getElementById('rf-tol-slider');
  const tolValEl = document.getElementById('rf-tol-val');
  const tolStopBtns = Array.from(document.querySelectorAll('.mt-tol-stop'));

  // Always-visible Next-Goal Strip & Resource Counters
  const ngRegionBtn = document.getElementById('rf-ng-region-btn');
  const ngTitleEl = document.getElementById('rf-ng-title');
  const ngBudgetEl = document.getElementById('rf-ng-budget-txt');
  const ngBudgetProg = document.getElementById('rf-ng-budget-prog');
  const ngUnlockBtn = document.getElementById('rf-ng-unlock-btn');
  const ngUnlockEl = document.getElementById('rf-ng-unlock-txt');
  const ngUnlockProg = document.getElementById('rf-ng-unlock-prog');
  const hudBytesEl = document.getElementById('rf-bank-hud');
  const hudUpgBtn = document.getElementById('rf-upg-btn');
  const hudRegionsEl = document.getElementById('rf-alive');
  const hudParEl = document.getElementById('rf-par');

  // Earnings Upgrades Panel (Rule 4)
  const unlocksGridEl = document.getElementById('rf-unlocks-grid');
  const unlocksBytesEl = document.getElementById('rf-unlocks-bytes');

  // Course Suggestion Card
  const suggestEl = document.getElementById('rf-course-suggest');

  if ((!win && !regionBoxEl) || !ex || typeof ex.mt_w_init !== 'function') {
    return {
      render() {},
      selectNode() {},
      runCurrentProgram() {},
      clearCurrentProgram() {},
      setTolerance() {},
      openCourseChapter() {},
      syncExternalBytes() {},
      getRecoveredBytes: () => 0,
    };
  }

  ex.mt_w_init();

  const courseModal = createCourseModal({
    rfEx: ex,
    telemetry,
    onVisibilityChange: onQuizOpenChange,
    onChapterCompleted: () => {
      dismissedSuggest.clear();
      dismissedMissingInsn.clear();
      saveState();
      render();
    },
  });

  // Sync previously completed chapters from shared localStorage (both lesson + quiz)
  for (const ch of loadDoneChapters()) {
    ex.mt_w_complete_chapter(ch);
    if (ex.mt_w_pass_chapter_quiz) ex.mt_w_pass_chapter_quiz(ch);
  }

  let zoomedRow = -1;
  let decodeStep = -1;
  let decodeTimer = null;
  let currentAddr = 0x00000000;
  let lastRunMsg = '';
  let lastRunTone = '';
  let lastLoopHint = false;
  let mtInsertAt = -1;
  let activePcLine = 0;
  let pcSweepTimer = 0;

  function stopPcSweep() {
    if (pcSweepTimer) {
      clearTimeout(pcSweepTimer);
      pcSweepTimer = 0;
    }
  }

  function applyPcHighlightDom() {
    if (!regionBoxEl) return;
    const rows = regionBoxEl.querySelectorAll('.mt-prog-list > .mt-prog-line');
    rows.forEach((row, idx) => {
      row.classList.toggle('is-pc', idx === activePcLine);
    });
  }

  function sweepActivePc(lineCount) {
    stopPcSweep();
    if (lineCount <= 0) {
      activePcLine = 0;
      return;
    }
    activePcLine = 0;
    applyPcHighlightDom();
    if (lineCount === 1) return;
    let idx = 0;
    const stepNext = () => {
      idx++;
      if (idx >= lineCount) {
        pcSweepTimer = 0;
        return;
      }
      activePcLine = idx;
      applyPcHighlightDom();
      pcSweepTimer = setTimeout(stepNext, 95);
    };
    pcSweepTimer = setTimeout(stepNext, 95);
  }
  let mtTextMode = false;
  let dismissedSuggest = new Set();
  let dismissedMissingInsn = new Set();
  let freshBootPromptDismissed = false;

  function loadSave() {
    try {
      const raw = localStorage.getItem(MT_SAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.tolerance === 'number' && ex.mt_w_tolerance_set) {
        ex.mt_w_tolerance_set(saved.tolerance >>> 0);
      }
      if (typeof saved.lessonDoneMask === 'number' && ex.mt_w_complete_lesson) {
        for (let g = 0; g < 8; g++) {
          if ((saved.lessonDoneMask >>> g) & 1) ex.mt_w_complete_lesson(g);
        }
      }
      if (typeof saved.quizPassedMask === 'number' && ex.mt_w_pass_quiz) {
        for (let g = 0; g < 8; g++) {
          if ((saved.quizPassedMask >>> g) & 1) ex.mt_w_pass_quiz(g);
        }
      }
      if (typeof saved.repairedMask === 'number' && typeof saved.recoveredBytes === 'number') {
        ex.mt_w_set_state(saved.repairedMask >>> 0, saved.recoveredBytes >>> 0);
      }
      if (typeof saved.poweredMask === 'number' && ex.mt_w_set_powered_mask) {
        ex.mt_w_set_powered_mask((saved.poweredMask | (saved.repairedMask || 0) | 1) >>> 0);
      }
      const upgArr = Array.isArray(saved.upgrades) ? saved.upgrades : saved.unlocks;
      if (Array.isArray(upgArr)) {
        const cnt = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
        for (let u = 0; u < upgArr.length && u < cnt; u++) {
          const target = upgArr[u] | 0;
          for (let k = 0; k < target; k++) {
            const curB = ex.mt_w_recovered_bytes();
            const cost = ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(u) : ex.mt_w_unlock_cost(u);
            if (curB < cost) ex.mt_w_set_bytes(cost);
            if (ex.mt_w_buy_upgrade) ex.mt_w_buy_upgrade(u);
            else ex.mt_w_buy_unlock(u);
            if (curB < cost) ex.mt_w_set_bytes(curB);
          }
        }
      }
      if (Array.isArray(saved.quizSteps) && ex.mt_w_set_quiz_step) {
        for (let r = 0; r < saved.quizSteps.length && r < 11; r++) {
          ex.mt_w_set_quiz_step(r, saved.quizSteps[r] | 0);
        }
      }
      if (typeof saved.selectedRegion === 'number') {
        ex.mt_w_select_region(saved.selectedRegion);
      }
      if (saved.repairedMask > 0) freshBootPromptDismissed = true;
    } catch {}
  }

  function saveState() {
    try {
      const upgrades = [];
      const uCnt = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
      for (let u = 0; u < uCnt; u++) {
        upgrades.push(ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u));
      }
      const quizSteps = [];
      if (ex.mt_w_quiz_step) {
        for (let r = 0; r < 11; r++) quizSteps.push(ex.mt_w_quiz_step(r));
      }
      localStorage.setItem(MT_SAVE_KEY, JSON.stringify({
        tolerance: ex.mt_w_tolerance_get ? (ex.mt_w_tolerance_get() >>> 0) : 150,
        lessonDoneMask: ex.mt_w_lesson_done_mask ? (ex.mt_w_lesson_done_mask() >>> 0) : 1,
        quizPassedMask: ex.mt_w_quiz_passed_mask ? (ex.mt_w_quiz_passed_mask() >>> 0) : 1,
        repairedMask: ex.mt_w_repaired_mask() >>> 0,
        poweredMask: (ex.mt_w_powered_mask ? ex.mt_w_powered_mask() : 1) >>> 0,
        recoveredBytes: ex.mt_w_recovered_bytes() >>> 0,
        selectedRegion: ex.mt_w_active_region() >>> 0,
        upgrades,
        quizSteps,
      }));
    } catch {}
  }

  function hex32(v, digits = 8) {
    return '0x' + ((v >>> 0).toString(16).toUpperCase().padStart(digits, '0'));
  }

  function binStr(v, bits) {
    let s = '';
    for (let i = bits - 1; i >= 0; i--) s += ((v >>> i) & 1) ? '1' : '0';
    return s;
  }

  function countRepaired10() {
    const mask = ex.mt_w_repaired_mask() >>> 0;
    let c = 0;
    for (let r = 0; r < 10; r++) if ((mask >>> r) & 1) c++;
    return c;
  }

  function countStars10() {
    const mask = ex.mt_w_star_mask ? (ex.mt_w_star_mask() >>> 0) : 0;
    let c = 0;
    for (let r = 0; r < 10; r++) if ((mask >>> r) & 1) c++;
    return c;
  }

  function findNextUpgrade() {
    const n = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
    for (let u = 0; u < n; u++) {
      const lvl = ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u);
      const mx = ex.mt_w_upgrade_max ? ex.mt_w_upgrade_max(u) : ex.mt_w_unlock_max(u);
      if (lvl < mx) {
        const p = ex.mt_w_upgrade_parent ? ex.mt_w_upgrade_parent(u) : ex.mt_w_unlock_parent(u);
        const pLvl = p < 0 ? 1 : (ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(p) : ex.mt_w_unlock_lvl(p));
        if (p < 0 || pLvl > 0) return u;
      }
    }
    return -1;
  }

  function renderToleranceBar() {
    if (!ex.mt_w_tolerance_get) return;
    const tol = ex.mt_w_tolerance_get() >>> 0;
    const multX100 = ex.mt_w_diff_mult ? ex.mt_w_diff_mult() : 150;
    const multTxt = (multX100 / 100).toFixed(1);
    if (tolSliderEl && Number(tolSliderEl.value) !== tol) {
      tolSliderEl.value = String(tol);
    }
    if (tolValEl) {
      tolValEl.textContent = `${toleranceLabel(tol)} ${tol}% · ${multTxt}× B`;
    }
    for (const btn of tolStopBtns) {
      const stopVal = Number(btn.dataset.tol);
      btn.classList.toggle('is-on', stopVal === tol);
    }
  }

  function setTolerance(tol) {
    if (!ex.mt_w_tolerance_set) return;
    const clamped = ex.mt_w_tolerance_set(tol >>> 0);
    emit('tolerance_change', { tolerance: clamped, diffMultX100: ex.mt_w_diff_mult ? ex.mt_w_diff_mult() : 150 });
    saveState();
    render();
  }

  if (tolSliderEl) {
    tolSliderEl.addEventListener('input', () => setTolerance(Number(tolSliderEl.value)));
  }
  for (const btn of tolStopBtns) {
    btn.addEventListener('click', () => setTolerance(Number(btn.dataset.tol)));
  }

  function renderNextGoalStrip() {
    const rid = ex.mt_w_active_region();
    const title = readStr(ex, ex.mt_w_reg_title(rid));
    const budgetSize = ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(rid) : ex.mt_w_reg_budget(rid);
    const parSize = ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(rid) : ex.mt_w_reg_par(rid);
    const pLen = ex.mt_w_prog_len();
    const bytes = ex.mt_w_recovered_bytes();
    const fixed = countRepaired10();
    const stars = countStars10();
    const isPowered = rid >= 10 || !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1;
    const qStep = ex.mt_w_quiz_step ? ex.mt_w_quiz_step(rid) : 0;
    const qTot = ex.mt_w_quiz_total ? ex.mt_w_quiz_total(rid) : 1;
    const qTag = (rid < 10 && qTot > 1 && !ex.mt_w_is_repaired(rid)) ? ` · Q${Math.min(qStep + 1, qTot)}/${qTot}` : '';

    if (ngTitleEl) {
      ngTitleEl.textContent = rid < 10
        ? (isPowered ? `${title}${qTag}` : `Repair R${rid - 1} to power ${title}`)
        : `CPU Boot (${fixed}/10)`;
    }
    if (ngRegionBtn) {
      ngRegionBtn.title = rid < 10
        ? `${title} · size ${pLen}/${budgetSize} · par ${parSize} · ★ ${stars}/10`
        : `Final: CPU Boot Core (${fixed}/10 regions repaired)`;
    }
    if (ngBudgetEl) {
      ngBudgetEl.textContent = rid < 10
        ? `${pLen}/${budgetSize} · par ${parSize}`
        : `${fixed}/10 · ★${stars}`;
    }
    if (ngBudgetProg) {
      if (rid < 10) {
        ngBudgetProg.max = Math.max(1, budgetSize);
        ngBudgetProg.value = Math.min(pLen, budgetSize);
      } else {
        ngBudgetProg.max = 10;
        ngBudgetProg.value = fixed;
      }
    }

    const nextU = findNextUpgrade();
    if (nextU >= 0) {
      const cost = ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(nextU) : ex.mt_w_unlock_cost(nextU);
      const uName = readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(nextU) : ex.mt_w_unlock_name(nextU));
      const isReady = bytes >= cost;
      if (ngUnlockEl) {
        ngUnlockEl.textContent = isReady
          ? `Ready: ${uName} (${cost} B)`
          : `${uName} · ${bytes}/${cost} B`;
      }
      if (ngUnlockBtn) {
        ngUnlockBtn.classList.toggle('is-ready', isReady);
        ngUnlockBtn.title = isReady
          ? `Optional earnings boost ready: ${uName} (${cost} B)`
          : `Optional earnings boost: ${uName} (${bytes}/${cost} B)`;
      }
      document.getElementById('rf-dock-unlocks')?.classList.toggle('has-ready', isReady);
      if (ngUnlockProg) {
        ngUnlockProg.max = Math.max(1, cost);
        ngUnlockProg.value = Math.min(bytes, cost);
      }
    } else {
      if (ngUnlockEl) ngUnlockEl.textContent = 'All upgrades maxed';
      if (ngUnlockBtn) ngUnlockBtn.classList.remove('is-ready');
      if (ngUnlockProg) { ngUnlockProg.max = 1; ngUnlockProg.value = 1; }
    }

    if (hudBytesEl) hudBytesEl.textContent = `${bytes} B`;
    if (hudUpgBtn) hudUpgBtn.textContent = `${bytes} B`;
    if (hudRegionsEl) hudRegionsEl.textContent = `${fixed}/10`;
    if (hudParEl) {
      const bestSz = ex.mt_w_best_size ? ex.mt_w_best_size(rid) : 0;
      hudParEl.textContent = bestSz ? `${bestSz}/${parSize}★` : `${pLen}/${budgetSize}`;
    }
    if (bytesBadgeEl) bytesBadgeEl.textContent = `${bytes} B · ${fixed}/10 · ★${stars}`;
    if (unlocksBytesEl) unlocksBytesEl.textContent = `${bytes} B`;
  }

  function renderCourseSuggestion() {
    if (!suggestEl) return;
    const rid = ex.mt_w_active_region();
    if (rid >= 10) { suggestEl.hidden = true; return; }
    const streak = ex.mt_w_over_streak(rid);
    const ch = ex.mt_w_reg_chapter(rid);
    const puz = ex.mt_w_reg_lesson(rid);
    const insn = readStr(ex, ex.mt_w_reg_insn(rid));
    const isFresh = countRepaired10() === 0 && !freshBootPromptDismissed;

    const showAfter3 = streak >= 3;
    const showFresh = isFresh && !ex.mt_w_chapter_done(0);

    if (!showFresh && !showAfter3) {
      suggestEl.hidden = true;
      return;
    }

    suggestEl.hidden = false;
    suggestEl.replaceChildren();
    let msg = '';
    let targetCh = ch;
    let targetPuz = puz;
    if (showAfter3) {
      msg = `Over size budget ${streak}×? The ${courseModal.getChapterName(ch)} lesson walks through ${insn}, or adjust Difficulty Tolerance above.`;
    } else {
      msg = 'New here? Take the quick 2-min Boot Camp (Ch 0) before your first repair, or jump straight in.';
      targetCh = 0;
      targetPuz = 5;
    }

    const txt = h('span', 'mt-suggest-txt', msg);
    const takeBtn = h('button', 'rf-btn rf-primary rf-pill', '📖 Take lesson');
    takeBtn.type = 'button';
    takeBtn.addEventListener('click', () => courseModal.openChapter(targetCh, targetPuz));

    const skipBtn = h('button', 'rf-sbtn', 'Try anyway');
    skipBtn.type = 'button';
    skipBtn.addEventListener('click', () => {
      if (isFresh) freshBootPromptDismissed = true;
      dismissedSuggest.add(`r${rid}`);
      suggestEl.hidden = true;
      emit('course_suggest_dismiss', { rid, chapter: targetCh });
    });

    const btns = h('div', 'mt-suggest-btns');
    btns.append(takeBtn, skipBtn);
    suggestEl.append(txt, btns);
  }

  function renderUnlockTree() {
    if (!unlocksGridEl) return;
    unlocksGridEl.replaceChildren();
    const n = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
    const bytes = ex.mt_w_recovered_bytes();

    for (let u = 0; u < n; u++) {
      const parent = ex.mt_w_upgrade_parent ? ex.mt_w_upgrade_parent(u) : ex.mt_w_unlock_parent(u);
      const lvl = ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u);
      const maxLvl = ex.mt_w_upgrade_max ? ex.mt_w_upgrade_max(u) : ex.mt_w_unlock_max(u);
      const cost = ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(u) : ex.mt_w_unlock_cost(u);
      const icon = readStr(ex, ex.mt_w_upgrade_icon ? ex.mt_w_upgrade_icon(u) : ex.mt_w_unlock_icon(u));
      const name = readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(u) : ex.mt_w_unlock_name(u));
      const desc = readStr(ex, ex.mt_w_upgrade_desc ? ex.mt_w_upgrade_desc(u) : ex.mt_w_unlock_desc(u));
      const pLvl = parent < 0 ? 1 : (ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(parent) : ex.mt_w_unlock_lvl(parent));
      const parentMet = parent < 0 || pLvl > 0;
      const canBuy = (ex.mt_w_can_buy_upgrade ? ex.mt_w_can_buy_upgrade(u) : ex.mt_w_can_buy_unlock(u)) === 1;
      const maxed = lvl >= maxLvl;

      const card = h(
        'div',
        'mt-ul-card' +
          (maxed ? ' is-done' : '') +
          (!parentMet ? ' is-locked' : '') +
          (canBuy ? ' is-ready' : '')
      );
      const top = h('div', 'mt-ul-top');
      top.append(
        h('strong', '', `${icon} ${name}`),
        h('span', 'mt-ul-lvl mono', `${lvl}/${maxLvl}`)
      );
      card.append(top, h('div', 'mt-ul-desc', desc));

      const foot = h('div', 'mt-ul-foot');
      if (!parentMet) {
        const pName = readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(parent) : ex.mt_w_unlock_name(parent));
        foot.append(h('span', 'mt-ul-need', `Needs ${pName}`));
      } else if (maxed) {
        foot.append(h('span', 'mt-ul-done mono', '✓ Maxed'));
      } else {
        const buyBtn = h('button', 'rf-btn rf-pill' + (canBuy ? ' rf-primary' : ''), `${cost} B`);
        buyBtn.type = 'button';
        buyBtn.disabled = !canBuy;
        buyBtn.title = canBuy ? `Buy ${name} for ${cost} B (earnings boost only)` : `Need ${cost - bytes} more B`;
        buyBtn.addEventListener('click', () => {
          const ok = ex.mt_w_buy_upgrade ? ex.mt_w_buy_upgrade(u) : ex.mt_w_buy_unlock(u);
          if (ok) {
            emit('upgrade_buy', { id: u, name, cost, bytesLeft: ex.mt_w_recovered_bytes() });
            saveState();
            if (onCoachPurchase) onCoachPurchase(u, cost);
            if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
            render();
          }
        });
        foot.append(buyBtn);
      }

      card.appendChild(foot);
      unlocksGridEl.appendChild(card);
    }
  }

  function renderAddressDecode(addr) {
    currentAddr = addr >>> 0;
    if (addrInputEl && document.activeElement !== addrInputEl) {
      addrInputEl.value = hex32(currentAddr, 5);
    }
    const ch = ex.mt_w_addr_field(currentAddr, 0);
    const rank = ex.mt_w_addr_field(currentAddr, 1);
    const bank = ex.mt_w_addr_field(currentAddr, 2);
    const row = ex.mt_w_addr_field(currentAddr, 3);
    const col = ex.mt_w_addr_field(currentAddr, 4);

    if (addrPreviewEl) {
      addrPreviewEl.textContent = `${hex32(currentAddr, 5)} · CH${ch} B${bank} R${row} C${col}`;
    }

    if (addrFieldsEl) {
      addrFieldsEl.replaceChildren();
      const fields = [
        { cls: 'mt-f-ch',   lbl: 'CH[16]',     val: String(ch),  op: 'srli 16 · andi 1' },
        { cls: 'mt-f-rank', lbl: 'RANK[15]',   val: String(rank),op: 'srli 15 · andi 1' },
        { cls: 'mt-f-bank', lbl: 'BANK[13:12]',val: String(bank),op: 'srli 12 · andi 3' },
        { cls: 'mt-f-row',  lbl: 'ROW[11:5]',  val: String(row), op: 'srli 5 · andi 127' },
        { cls: 'mt-f-col',  lbl: 'COL[4:0]',   val: String(col), op: 'andi 31' },
      ];
      fields.forEach((f, idx) => {
        const pill = h('span', 'mt-field-pill ' + f.cls + (decodeStep === idx ? ' is-active' : ''));
        pill.append(h('small', '', f.lbl), h('strong', 'mono', f.val));
        pill.title = f.op;
        addrFieldsEl.appendChild(pill);
      });
    }

    if (decodeStripEl) {
      const pathStr = readStr(ex, ex.mt_w_decode_path(currentAddr));
      const ids = pathStr ? pathStr.split(',').map(Number) : [];
      const names = ids.map((id) => readStr(ex, ex.mt_w_node_name(id)));
      const ops = [
        `srli t0, a0, 16; andi t0, t0, 1  # CH=${ch}`,
        `srli t0, a0, 15; andi t0, t0, 1  # RANK=${rank}`,
        `srli t0, a0, 12; andi t0, t0, 3  # BANK=${bank}`,
        `srli t0, a0, 5;  andi t0, t0, 127 # ROW=${row}`,
        `andi t0, a0, 31                  # COL=${col}`,
      ];
      decodeStripEl.replaceChildren();
      const line = decodeStep >= 0 && decodeStep < ops.length ? ops[decodeStep] : `Path: ${names.join(' → ')}`;
      decodeStripEl.appendChild(h('span', 'mono', line));
    }
  }

  function runDecodeAnimation() {
    if (addrDetailsEl) addrDetailsEl.open = true;
    emit('addr_decode', { addr: hex32(currentAddr, 5) });
    if (decodeTimer) clearInterval(decodeTimer);
    decodeStep = 0;
    renderAddressDecode(currentAddr);
    decodeTimer = setInterval(() => {
      decodeStep++;
      if (decodeStep >= 5) {
        clearInterval(decodeTimer);
        decodeTimer = null;
        decodeStep = -1;
      }
      renderAddressDecode(currentAddr);
    }, 520);
  }

  function renderTree() {
    if (!treeListEl) return;
    treeListEl.replaceChildren();
    const nNodes = ex.mt_w_node_count();
    const activeReg = ex.mt_w_active_region();
    const repMask = ex.mt_w_repaired_mask() >>> 0;
    const starMask = ex.mt_w_star_mask ? (ex.mt_w_star_mask() >>> 0) : 0;

    const depth = new Array(nNodes).fill(0);
    for (let i = 0; i < nNodes; i++) {
      const p = ex.mt_w_node_parent(i);
      if (p >= 0 && p < nNodes) depth[i] = depth[p] + 1;
    }

    for (let i = 0; i < nNodes; i++) {
      const rid = ex.mt_w_node_region(i);
      const name = readStr(ex, ex.mt_w_node_name(i));
      const payload = readStr(ex, ex.mt_w_node_payload(i));
      const isRepaired = rid >= 0 && ((repMask >>> rid) & 1) === 1;
      const isStar = rid >= 0 && ((starMask >>> rid) & 1) === 1;
      const isPowered = rid < 0 || rid >= 10 || !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1;
      const isActive = rid >= 0 && rid === activeReg;

      const d = Math.min(depth[i], 5);
      const row = h(
        'button',
        'mt-node-row' +
          (rid >= 0 ? ' is-region' : ` is-branch mt-d${d}`) +
          (isActive ? ' is-active' : '') +
          (isRepaired ? ' is-repaired' : '') +
          (rid >= 0 && rid < 10 && !isPowered ? ' is-locked' : '')
      );
      row.type = 'button';
      row.title = payload ? `${name} — ${payload}` : name;
      const icon = rid < 0 ? '📂' : (isRepaired ? (isStar ? '★' : '✅') : (rid === 10 ? '⚡' : (isPowered ? '🔧' : '⬜')));
      row.append(h('span', 'mt-node-name', `${icon} ${name}`));
      if (rid >= 0) {
        const qStep = (rid < 10 && ex.mt_w_quiz_step) ? ex.mt_w_quiz_step(rid) : 0;
        const qTot = (rid < 10 && ex.mt_w_quiz_total) ? ex.mt_w_quiz_total(rid) : 1;
        const badgeTxt = isRepaired
          ? (isStar ? '★Par' : 'Fixed')
          : (rid === 10 ? 'CPU' : (isPowered ? `${qStep}/${qTot}` : `R${rid - 1}`));
        row.append(h('span', 'mt-node-meta mono', badgeTxt));
      }

      row.addEventListener('click', () => {
        renderAddressDecode(ex.mt_w_node_addr_lo(i));
        if (rid >= 0) {
          zoomedRow = -1;
          lastRunMsg = '';
          lastLoopHint = false;
          ex.mt_w_select_region(rid);
          ex.mt_w_prog_clear();
          if (onRegionSelected) onRegionSelected(rid);
          emit('region_select', { rid, name, powered: isPowered });
          saveState();
          render();
        } else if (addrDetailsEl) {
          addrDetailsEl.open = true;
        }
      });
      treeListEl.appendChild(row);
    }
  }

  function runCurrentProgram() {
    if (onRegionRunState) onRegionRunState(true);
    const ridBefore = ex.mt_w_active_region();
    const wasRepaired = ex.mt_w_is_repaired(ridBefore) === 1;
    const progLines = [];
    const progOps = [];
    const pLenBefore = ex.mt_w_prog_len();
    for (let i = 0; i < pLenBefore; i++) {
      progLines.push(readStr(ex, ex.mt_w_prog_fmt(i)));
      if (ex.mt_w_prog_get_op) {
        progOps.push({
          op: ex.mt_w_prog_get_op(i),
          rd: ex.mt_w_prog_get_rd(i),
          rs1: ex.mt_w_prog_get_rs1(i),
          rs2: ex.mt_w_prog_get_rs2(i),
          imm: ex.mt_w_prog_get_imm(i),
        });
      }
    }
    const outcome = ex.mt_w_run_prog();
    if (onProgramExecuted && progOps.length > 0 && outcome !== 4) {
      onProgramExecuted(progOps, { rid: ridBefore, outcome });
    }
    if (onCoachRun) onCoachRun(outcome);
    const progSize = ex.mt_w_last_prog_size ? ex.mt_w_last_prog_size() : pLenBefore;
    const budgetSize = ex.mt_w_last_budget_size ? ex.mt_w_last_budget_size() : ex.mt_w_reg_budget(ridBefore);
    const parSize = ex.mt_w_last_par_size ? ex.mt_w_last_par_size() : ex.mt_w_reg_par(ridBefore);
    const steps = ex.mt_w_last_used();
    const bounty = ex.mt_w_last_bounty();
    const effX1000 = ex.mt_w_last_eff_x1000 ? ex.mt_w_last_eff_x1000() : 1000;
    const isStar = ex.mt_w_last_is_star ? ex.mt_w_last_is_star() === 1 : outcome === 3;
    const tooLongHint = ex.mt_w_last_too_long_hint ? ex.mt_w_last_too_long_hint() === 1 : false;
    const nextR = ex.mt_w_last_next();
    const qStepNow = ex.mt_w_quiz_step ? ex.mt_w_quiz_step(ridBefore) : 0;
    const qTot = ex.mt_w_quiz_total ? ex.mt_w_quiz_total(ridBefore) : 1;
    const outcomeNames = ['incomplete', 'over_budget', 'ok', 'par', 'locked', 'step_ok'];
    lastLoopHint = false;

    emit('region_run', {
      rid: ridBefore,
      outcome: outcomeNames[outcome] || String(outcome),
      progSize,
      budgetSize,
      parSize,
      steps,
      effX1000,
      isStar,
      tooLongHint,
      bounty,
      nextRid: nextR,
      quizStep: qStepNow,
      quizTotal: qTot,
      lines: progLines.length,
      prog: progLines.slice(0, 12),
    });

    if (outcome === 4) {
      lastRunTone = 'is-warn';
      lastRunMsg = 'Not unlocked yet — repair the prior region first or complete the lesson + quiz for locked instructions.';
    } else if (outcome === 5) {
      const rem = Math.max(0, qTot - qStepNow);
      lastRunTone = 'is-ok';
      lastRunMsg = `✅ Question ${qStepNow}/${qTot} passed (size ${progSize}/${budgetSize}, ${steps} steps)! New variant loaded — ${rem} more to repair region.`;
      saveState();
    } else if (outcome === 2 || outcome === 3) {
      lastRunTone = 'is-ok';
      const effTxt = (effX1000 / 1000).toFixed(2);
      const bountyTxt = wasRepaired ? '0 B (repeat run — one-time repair)' : `+${bounty} B (${effTxt}× eff)`;
      lastRunMsg = isStar
        ? `★ Par Star! Size ${progSize}/${parSize} (${steps} steps) · ${bountyTxt}.`
        : `✅ Repaired! Size ${progSize}/${budgetSize} (${steps} steps) · ${bountyTxt}.`;
      if (nextR !== ridBefore) {
        lastRunMsg += ` Hardware auto-advanced to R${nextR} (0 B).`;
        emit('region_select', { rid: nextR, auto: true });
      }
      emit('region_repaired', { rid: ridBefore, bounty, isPar: isStar, progSize, budgetSize, steps });
      saveState();
      if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
      if (onRegionRepaired && !wasRepaired) {
        const fromName = readStr(ex, ex.mt_w_reg_title(ridBefore));
        const toName = readStr(ex, ex.mt_w_reg_title(nextR));
        const toBud = ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(nextR) : ex.mt_w_reg_budget(nextR);
        const toPar = ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(nextR) : ex.mt_w_reg_par(nextR);
        const toShape = SHAPE_NAMES[ex.mt_w_reg_shape(nextR)] || '';
        const toMeta = nextR >= 10
          ? 'All 10 memory regions restored — boot the Mainframe CPU now!'
          : `Auto-powered (0 B): ${toName} (${toShape}) · size budget ${toBud} · par ${toPar}`;
        onRegionRepaired(ridBefore, bounty, {
          fromRid: ridBefore,
          toRid: nextR,
          fromName,
          toName,
          toMeta,
          isPar: isStar,
          used: progSize,
          budget: budgetSize,
        });
      }
    } else if (outcome === 1) {
      lastRunTone = 'is-warn';
      lastLoopHint = tooLongHint;
      lastRunMsg = tooLongHint
        ? `Too long: try a loop — program size ${progSize} / budget ${budgetSize} (par ${parSize}). Free retry!`
        : `Not yet: size ${progSize} / budget ${budgetSize} (${steps} steps). Free retry — edit or adjust Difficulty Tolerance.`;
    } else {
      lastRunTone = 'is-warn';
      const hint = readStr(ex, ex.mt_w_reg_hint(ridBefore));
      lastRunMsg = pLenBefore === 0
        ? `Empty program — add RV32I instructions from the palette below. Hint: ${hint}`
        : `Not repaired yet (size ${progSize}/${budgetSize}, ${steps} steps) — check OUT diff below and retry. Hint: ${hint}`;
    }
    render();
    const pLenAfter = ex.mt_w_prog_len();
    if (pLenAfter > 0 && outcome !== 4) {
      sweepActivePc(pLenAfter);
    } else {
      stopPcSweep();
      activePcLine = 0;
    }
  }

  function renderFramebufferCanvas() {
    const wrap = h('div', 'mt-fb-wrap');
    const cv = document.createElement('canvas');
    cv.width = 160;
    cv.height = 160;
    cv.className = 'mt-fb-canvas';
    cv.setAttribute('aria-label', '16x16 Framebuffer live pixel reveal');
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, 160, 160);
      for (let y = 0; y < 16; y++) {
        const bad = ex.mt_w_bad(y) >>> 0;
        const good = ex.mt_w_good(y) >>> 0;
        for (let x = 0; x < 16; x++) {
          const bit = 15 - x;
          const b = (bad >>> bit) & 1;
          const g = (good >>> bit) & 1;
          ctx.fillStyle = b === g ? (g ? '#10B981' : '#1E293B') : '#EF4444';
          ctx.fillRect(x * 10 + 1, y * 10 + 1, 8, 8);
        }
      }
    }
    wrap.append(cv, h('div', 'mt-fb-hint', 'Run your RV32I loop over a0/a4/a2 to repair all 16 rows and reveal the emblem live.'));
    return wrap;
  }

  function renderSemanticZoomHeatmap() {
    const wrap = h('div', 'mt-heat-wrap');
    if (zoomedRow >= 0 && zoomedRow < 128) {
      const top = h('div', 'mt-heat-head');
      const backBtn = h('button', 'rf-sbtn', '← Back to 128-Word Heatmap');
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => { zoomedRow = -1; render(); });
      top.append(backBtn, h('span', 'mono', `Word #${zoomedRow} (32 bits)`));
      wrap.appendChild(top);

      const bad = ex.mt_w_bad(zoomedRow) >>> 0;
      const good = ex.mt_w_good(zoomedRow) >>> 0;
      const diff = (bad ^ good) >>> 0;
      const card = h('div', 'mt-word-detail mono');
      card.append(
        h('div', '', `BAD : ${hex32(bad)} (${binStr(bad, 32)})`),
        h('div', '', `GOOD: ${hex32(good)} (${binStr(good, 32)})`),
        h('div', 'mt-syndrome', `SYND: ${hex32(diff)} (${ex.mt_w_broken_word(zoomedRow)} broken bits)`)
      );
      wrap.appendChild(card);
      return wrap;
    }

    wrap.appendChild(h('div', 'mt-fb-hint', '128×32 (512 B) Semantic Zoom: tap any word to inspect its 32 bits, then run your RV32I loop over a0/a4/a2.'));
    const grid = h('div', 'mt-heat-grid');
    for (let r = 0; r < 128; r++) {
      const broken = ex.mt_w_broken_word(r);
      const cell = h('button', 'mt-heat-cell' + (broken === 0 ? ' is-ok' : (broken > 8 ? ' is-hot' : ' is-warm')));
      cell.type = 'button';
      cell.title = `Word ${r}: ${broken} broken bits`;
      cell.textContent = broken === 0 ? '✓' : String(broken);
      cell.addEventListener('click', () => { zoomedRow = r; render(); });
      grid.appendChild(cell);
    }
    wrap.appendChild(grid);
    return wrap;
  }

  function renderCpuBootEnding() {
    const box = h('div', 'mt-boot-box');
    const booted = ex.mt_w_cpu_booted() === 1;
    const scripts = loadSavedScripts();
    if (booted) {
      box.append(
        h('strong', 'mt-boot-title', '🚀 Mainframe CPU Booted!'),
        h('p', '', 'All 10 EMP memory regions restored. Your saved Library & scripts are now running on the mainframe core:')
      );
      const list = h('ul', 'mt-boot-list mono');
      if (scripts.length) {
        scripts.forEach((sc) => list.appendChild(h('li', '', `▶ ${sc.name || 'main.s'} (${(sc.lines || []).length} insns) — ONLINE`)));
      } else {
        list.appendChild(h('li', '', '▶ main.s (RV32I repair kernel) — ONLINE'));
      }
      box.appendChild(list);
      return box;
    }

    const fixed = countRepaired10();
    const ready = fixed >= 10;
    box.append(
      h('strong', '', `CPU Boot Core (${fixed}/10 regions repaired)`),
      h('p', '', 'Repair all 10 memory regions to boot the Mainframe CPU — zero upgrade purchases required.')
    );
    const bootBtn = h(
      'button',
      'rf-btn rf-primary',
      ready ? '⚡ Boot Mainframe CPU' : `Need ${10 - fixed} more regions`
    );
    bootBtn.type = 'button';
    bootBtn.disabled = !ready;
    bootBtn.addEventListener('click', () => {
      if (ex.mt_w_boot_cpu()) {
        emit('cpu_boot', { repaired: fixed, bytes: ex.mt_w_recovered_bytes() });
        saveState();
        if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
        render();
      }
    });
    box.appendChild(bootBtn);
    return box;
  }

  function renderRegionGateCard(rid) {
    const prevTitle = rid > 0 ? readStr(ex, ex.mt_w_reg_title(rid - 1)) : '';
    const card = h('div', 'mt-gate-card');
    card.append(
      h('strong', 'mt-gate-title', `⬜ Repair ${prevTitle} First`),
      h('p', 'mt-gate-sub', 'Hardware advances automatically at 0 B as soon as you repair the previous memory region.')
    );
    if (rid > 0) {
      const actions = h('div', 'mt-reg-actions');
      const goBtn = h('button', 'rf-btn rf-primary', `Go to R${rid - 1}: ${prevTitle}`);
      goBtn.type = 'button';
      goBtn.addEventListener('click', () => {
        ex.mt_w_select_region(rid - 1);
        ex.mt_w_prog_clear();
        lastRunMsg = '';
        lastLoopHint = false;
        saveState();
        render();
      });
      actions.appendChild(goBtn);
      card.appendChild(actions);
    }
    return card;
  }

  function renderRegion() {
    if (!regionBoxEl) return;
    regionBoxEl.replaceChildren();
    const rid = ex.mt_w_active_region();
    const title = readStr(ex, ex.mt_w_reg_title(rid));
    const hint = readStr(ex, ex.mt_w_reg_hint(rid));
    const flt = ex.mt_w_reg_fault(rid);
    const shape = ex.mt_w_reg_shape(rid);
    const rows = ex.mt_w_cur_rows();
    const bits = ex.mt_w_cur_bits();
    const parSize = ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(rid) : ex.mt_w_reg_par(rid);
    const budgetSize = ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(rid) : ex.mt_w_reg_budget(rid);
    const pLen = ex.mt_w_prog_len();
    const isRepaired = ex.mt_w_is_repaired(rid) === 1;
    const isStar = ex.mt_w_is_star ? ex.mt_w_is_star(rid) === 1 : false;

    const head = h('div', 'mt-reg-head');
    head.append(h('strong', '', `${title} · ${SHAPE_NAMES[shape] || ''}`));
    const badges = h('span', 'mt-reg-badge mono' + (isRepaired ? ' is-done' : ''),
      isRepaired ? `✓ Fixed · Par ${parSize}` : `Size ${pLen}/${budgetSize} · Par ${parSize}`);
    head.append(badges);
    if (isStar) head.append(h('span', 'mt-star-badge mono', '★ Par'));
    regionBoxEl.appendChild(head);
    regionBoxEl.appendChild(h('div', 'mt-reg-fault', `${FAULT_NAMES[flt] || ''} — ${hint}`));

    if (shape === 7) {
      regionBoxEl.appendChild(renderCpuBootEnding());
      return;
    }

    const isPowered = !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1;
    if (!isPowered) {
      regionBoxEl.appendChild(renderRegionGateCard(rid));
      return;
    }

    // Rule 1: Missing instruction prompt ("Needs <insn>: take the lesson" + "Try anyway")
    const missingIg = ex.mt_w_region_missing_insn ? ex.mt_w_region_missing_insn(rid) : 0;
    if (missingIg > 0 && !dismissedMissingInsn.has(`r${rid}_g${missingIg}`)) {
      const mnem = readStr(ex, ex.mt_w_insn_group_mnem(missingIg));
      const ch = ex.mt_w_insn_group_chapter(missingIg);
      const puz = ex.mt_w_insn_group_lesson(missingIg);
      const banner = h('div', 'mt-missing-insn');
      banner.append(h('span', '', `Needs ${mnem}: take the lesson & quiz (Ch ${ch}) to unlock`));
      const acts = h('span', 'mt-missing-insn-acts');
      const takeBtn = h('button', 'rf-btn rf-primary rf-pill', '📖 Take lesson');
      takeBtn.type = 'button';
      takeBtn.addEventListener('click', () => courseModal.openChapter(ch, puz));
      const tryBtn = h('button', 'rf-sbtn', 'Try anyway');
      tryBtn.type = 'button';
      tryBtn.addEventListener('click', () => {
        dismissedMissingInsn.add(`r${rid}_g${missingIg}`);
        emit('missing_insn_try_anyway', { rid, insnGroup: missingIg, mnem });
        render();
      });
      acts.append(takeBtn, tryBtn);
      banner.append(acts);
      regionBoxEl.appendChild(banner);
    }

    // Multi-Question Verification Quiz Progress Strip
    if (ex.mt_w_quiz_total) {
      const qTot = ex.mt_w_quiz_total(rid);
      const qStep = isRepaired ? qTot : ex.mt_w_quiz_step(rid);
      const mistakes = ex.mt_w_quiz_mistakes ? ex.mt_w_quiz_mistakes(rid) : 0;
      const qBar = h('div', 'mt-quiz-bar' + (isRepaired ? ' is-done' : ''));
      const left = h('strong', '', isRepaired
        ? `✓ Repaired (${qTot}/${qTot} · repeat runs pay 0 B)`
        : `Verification Quiz · Question ${Math.min(qStep + 1, qTot)} of ${qTot}`);
      const dots = h('div', 'mt-quiz-dots');
      for (let q = 0; q < qTot; q++) {
        const cls = q < qStep ? ' is-pass' : (q === qStep && !isRepaired ? ' is-cur' : '');
        dots.appendChild(h('span', 'mt-qdot mono' + cls, q < qStep ? '✓' : String(q + 1)));
      }
      const meta = h('span', 'mt-quiz-meta mono', `Retries: ${mistakes} (free)`);
      qBar.append(left, dots, meta);
      regionBoxEl.appendChild(qBar);
    }

    // Rule 2: "Too long: try a loop" gentle guidance with direct link to Ch 2: Loops
    if (lastLoopHint) {
      const lh = h('div', 'mt-loop-hint');
      lh.append(h('span', '', lastRunMsg));
      const loopBtn = h('button', 'rf-btn rf-primary rf-pill', '📖 Ch 2: Loops');
      loopBtn.type = 'button';
      loopBtn.addEventListener('click', () => courseModal.openChapter(2, 16));
      lh.append(loopBtn);
      regionBoxEl.appendChild(lh);
    } else if (lastRunMsg) {
      regionBoxEl.appendChild(h('div', 'mt-run-msg ' + lastRunTone, lastRunMsg));
    }

    const hasLastOut = ex.mt_w_last_out_valid && ex.mt_w_last_out_valid() === 1 && ex.mt_w_last_out_region() === rid;

    const renderBitDiff = (outVal, goodVal, bitCount) => {
      const wrap = h('span', 'mt-bit-diff mono');
      const showBits = bitCount <= 16 ? bitCount : 32;
      for (let b = showBits - 1; b >= 0; b--) {
        const ob = (outVal >>> b) & 1;
        const gb = (goodVal >>> b) & 1;
        wrap.appendChild(h('span', ob === gb ? 'mt-b-ok' : 'mt-b-err', String(ob)));
        if (showBits === 32 && b > 0 && b % 4 === 0) wrap.appendChild(h('span', 'mt-b-sep', ' '));
      }
      return wrap;
    };

    if (shape === 5) {
      regionBoxEl.appendChild(renderFramebufferCanvas());
    } else if (shape === 6) {
      regionBoxEl.appendChild(renderSemanticZoomHeatmap());
    } else {
      const list = h('div', 'mt-rows-list');
      const showRows = Math.min(rows, 4);
      for (let r = 0; r < showRows; r++) {
        const bad = ex.mt_w_bad(r) >>> 0;
        const good = ex.mt_w_good(r) >>> 0;
        const broken = ex.mt_w_broken_word(r);
        const rowEl = h('div', 'mt-bit-row' + (broken === 0 ? ' is-clean' : ''));
        const badTxt = bits <= 8 ? binStr(bad, bits) : hex32(bad, Math.ceil(bits / 4));
        const goodTxt = bits <= 8 ? binStr(good, bits) : hex32(good, Math.ceil(bits / 4));
        rowEl.append(
          h('span', 'mono mt-row-idx', `R${r}`),
          h('span', 'mono mt-row-bad', `BAD ${badTxt}`),
          h('span', 'mono mt-row-good', `GOOD ${goodTxt}`),
          h('span', 'mt-row-ok mono', broken === 0 ? '✓' : `${broken}b`)
        );
        list.appendChild(rowEl);

        if (hasLastOut) {
          const outVal = ex.mt_w_last_out(r) >>> 0;
          const diff = (outVal ^ good) >>> 0;
          let diffCnt = 0;
          for (let b = 0; b < bits; b++) if ((diff >>> b) & 1) diffCnt++;
          const outRow = h('div', 'mt-out-row' + (diffCnt === 0 ? ' is-match' : ''));
          outRow.append(
            h('span', 'mono mt-out-lbl', 'OUT'),
            renderBitDiff(outVal, good, bits),
            h('span', 'mono mt-out-hex', hex32(outVal, Math.max(2, Math.ceil(bits / 4)))),
            h('span', 'mono mt-out-diff', diffCnt === 0 ? '✓ match' : `${diffCnt}b off`)
          );
          list.appendChild(outRow);
        }
      }
      if (rows > showRows) {
        list.appendChild(h('div', 'mt-fb-hint', `+ ${rows - showRows} more rows in this ${SHAPE_NAMES[shape] || 'region'}.`));
      }
      regionBoxEl.appendChild(list);
    }

    if (hasLastOut && (shape === 5 || shape === 6)) {
      const a0 = ex.mt_w_last_out_a0() >>> 0;
      const out0 = ex.mt_w_last_out(0) >>> 0;
      const g0 = ex.mt_w_good(0) >>> 0;
      const outBox = h('div', 'mt-out-row');
      outBox.append(
        h('span', 'mono mt-out-lbl', 'R0 OUT'),
        h('span', 'mono', `${hex32(out0, Math.ceil(bits / 4))} vs ${hex32(g0, Math.ceil(bits / 4))}`),
        h('span', 'mono mt-out-hex', `a0=${hex32(a0, 8)}`)
      );
      regionBoxEl.appendChild(outBox);
    }

    // Rule 5: Read-only preloaded registers header above program strip
    if (ex.mt_w_reg_preload_hdr) {
      const hdrText = readStr(ex, ex.mt_w_reg_preload_hdr(rid));
      if (hdrText) {
        regionBoxEl.appendChild(h('div', 'mt-preload-hdr mono', hdrText));
      }
    }

    // Real RV32I Program Editor & Runner
    const progWrap = h('div', 'mt-prog-box');
    const progHead = h('div', 'mt-prog-head');
    progHead.append(h('strong', '', `RV32I Program (${pLen}/${budgetSize} · par ${parSize})`));
    const txtBtn = h('button', 'rf-sbtn' + (mtTextMode ? ' is-save' : ''), mtTextMode ? '🧱 Blocks' : '⌨ Text');
    txtBtn.type = 'button';
    txtBtn.title = 'Toggle hand-typed RV32I text editor';
    txtBtn.addEventListener('click', () => {
      mtTextMode = !mtTextMode;
      render();
    });
    const lessonBtn = h('button', 'rf-sbtn', '📖 Lesson');
    lessonBtn.type = 'button';
    lessonBtn.title = 'Open the interactive RV32I lesson & quiz for this region';
    lessonBtn.addEventListener('click', () => {
      courseModal.openChapter(ex.mt_w_reg_chapter(rid), ex.mt_w_reg_lesson(rid));
    });
    const clrBtn = h('button', 'rf-sbtn is-del', 'Clear');
    clrBtn.type = 'button';
    clrBtn.addEventListener('click', () => {
      stopPcSweep();
      activePcLine = 0;
      ex.mt_w_prog_clear();
      mtInsertAt = -1;
      lastLoopHint = false;
      emit('region_prog_clear', { rid });
      render();
    });
    progHead.append(txtBtn, lessonBtn, clrBtn);
    progWrap.appendChild(progHead);

    const pushOrInsertMt = (op, rd, rs1, rs2, imm, label) => {
      if (mtInsertAt >= 0 && mtInsertAt <= ex.mt_w_prog_len() && ex.mt_w_prog_insert) {
        ex.mt_w_prog_insert(mtInsertAt, op, rd, rs1, rs2, imm);
        mtInsertAt++;
      } else {
        ex.mt_w_prog_push(op, rd, rs1, rs2, imm);
      }
      emit('region_op_add', { rid, op: label });
    };

    if (mtTextMode) {
      const ta = h('textarea', 'mt-prog-ta mono');
      ta.rows = Math.max(5, Math.min(12, pLen + 2));
      ta.spellcheck = false;
      ta.setAttribute('aria-label', 'RV32I assembly program text');
      const lines = [];
      for (let i = 0; i < pLen; i++) lines.push(readStr(ex, ex.mt_w_prog_fmt(i)));
      ta.value = lines.join('\n');
      ta.placeholder = 'Type RV32I assembly, one instruction per line:\nori a0, a0, 0xA5';
      const applyText = (andRun) => {
        const parsed = [];
        const rawLines = ta.value.split('\n');
        for (let ln = 0; ln < rawLines.length; ln++) {
          const res = parseMtAsmLine(rawLines[ln]);
          if (res.empty) continue;
          if (res.error) {
            lastRunTone = 'is-warn';
            lastRunMsg = `Line ${ln + 1}: ${res.error}`;
            render();
            return;
          }
          if (ex.mt_w_op_unlocked(res.op) !== 1) {
            lastRunTone = 'is-warn';
            lastRunMsg = `Line ${ln + 1}: instruction locked — finish its lesson + quiz in 📖 Lesson to unlock (0 B).`;
            render();
            return;
          }
          parsed.push(res);
        }
        ex.mt_w_prog_clear();
        for (const ins of parsed) ex.mt_w_prog_push(ins.op, ins.rd, ins.rs1, ins.rs2, ins.imm);
        lastRunTone = 'is-ok';
        lastRunMsg = `Applied ${parsed.length} instruction(s).`;
        if (andRun) runCurrentProgram();
        else render();
      };
      ta.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          applyText(true);
        }
      });
      progWrap.appendChild(ta);
      const tActs = h('div', 'mt-reg-actions');
      const applyBtn = h('button', 'rf-btn', '✓ Apply Text');
      applyBtn.type = 'button';
      applyBtn.addEventListener('click', () => applyText(false));
      const runTxtBtn = h('button', 'rf-btn rf-primary', '▶ Apply & Run (Ctrl+Enter)');
      runTxtBtn.type = 'button';
      runTxtBtn.addEventListener('click', () => applyText(true));
      tActs.append(applyBtn, runTxtBtn);
      progWrap.appendChild(tActs);
    } else {
      const ol = h('ol', 'mt-prog-list mono');
      if (pLen === 0) {
        activePcLine = 0;
        ol.appendChild(h('li', 'mt-prog-empty', '# Tap unlocked RV32I ops below or type an instruction'));
      } else {
        if (activePcLine >= pLen) activePcLine = pLen - 1;
        if (activePcLine < 0) activePcLine = 0;
        for (let i = 0; i < pLen; i++) {
          const isPc = i === activePcLine;
          const li = h('li', 'mt-prog-line' + (isPc ? ' is-pc' : '') + (mtInsertAt === i ? ' is-ins-target' : ''));
          li.appendChild(h('span', 'mt-prog-num mono', String(i).padStart(2, '0')));
          li.appendChild(h('span', 'mt-prog-code', readStr(ex, ex.mt_w_prog_fmt(i))));
          li.addEventListener('click', () => {
            stopPcSweep();
            activePcLine = i;
            applyPcHighlightDom();
          });
          const ctrls = h('span', 'mt-line-ctrls');
          const insB = h('button', 'mt-lbtn', '+');
          insB.type = 'button';
          insB.title = `Insert before line ${i + 1}`;
          insB.addEventListener('click', (e) => {
            e.stopPropagation();
            mtInsertAt = (mtInsertAt === i) ? -1 : i;
            render();
          });
          const upB = h('button', 'mt-lbtn', '↑');
          upB.type = 'button';
          upB.disabled = i === 0;
          upB.title = 'Move line up';
          upB.addEventListener('click', (e) => {
            e.stopPropagation();
            if (ex.mt_w_prog_move) ex.mt_w_prog_move(i, -1);
            if (activePcLine === i) activePcLine = Math.max(0, i - 1);
            render();
          });
          const dnB = h('button', 'mt-lbtn', '↓');
          dnB.type = 'button';
          dnB.disabled = i === pLen - 1;
          dnB.title = 'Move line down';
          dnB.addEventListener('click', (e) => {
            e.stopPropagation();
            if (ex.mt_w_prog_move) ex.mt_w_prog_move(i, 1);
            if (activePcLine === i) activePcLine = Math.min(pLen - 1, i + 1);
            render();
          });
          const delB = h('button', 'mt-lbtn is-del', '×');
          delB.type = 'button';
          delB.title = 'Delete line';
          delB.addEventListener('click', (e) => {
            e.stopPropagation();
            if (ex.mt_w_prog_del) ex.mt_w_prog_del(i);
            const nextLen = ex.mt_w_prog_len();
            if (mtInsertAt > nextLen) mtInsertAt = -1;
            if (activePcLine >= nextLen) activePcLine = Math.max(0, nextLen - 1);
            emit('region_op_del', { rid, idx: i });
            render();
          });
          ctrls.append(insB, upB, dnB, delB);
          li.appendChild(ctrls);
          ol.appendChild(li);
        }
      }
      progWrap.appendChild(ol);

      // Quick single-line keyboard input (supports hex 0xA5, binary 0b10100101, real memory & MMIO)
      const qRow = h('div', 'mt-quick-row');
      const qIn = h('input', 'rf-script-name mono mt-quick-in');
      qIn.type = 'text';
      qIn.spellcheck = false;
      qIn.autocomplete = 'off';
      qIn.placeholder = mtInsertAt >= 0
        ? `Insert before line ${mtInsertAt + 1} (e.g. lw t0, 0(a0))…`
        : 'Type RV32I op & press Enter (e.g. lw t0, 0(a0))…';
      const addTyped = () => {
        const res = parseMtAsmLine(qIn.value);
        if (res.empty) return;
        if (res.error) {
          lastRunTone = 'is-warn';
          lastRunMsg = res.error;
          render();
          return;
        }
        if (ex.mt_w_op_unlocked(res.op) !== 1) {
          lastRunTone = 'is-warn';
          lastRunMsg = `"${qIn.value.trim()}" is locked — finish its lesson + quiz in 📖 Lesson to unlock (0 B).`;
          render();
          return;
        }
        pushOrInsertMt(res.op, res.rd, res.rs1, res.rs2, res.imm, qIn.value.trim());
        lastRunMsg = '';
        render();
      };
      qIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addTyped(); }
        else if (e.key === 'Escape' && mtInsertAt >= 0) { mtInsertAt = -1; render(); }
      });
      const qAdd = h('button', 'rf-sbtn is-save', mtInsertAt >= 0 ? `Insert @${mtInsertAt + 1}` : '+ Add');
      qAdd.type = 'button';
      qAdd.addEventListener('click', addTyped);
      qRow.append(qIn, qAdd);
      progWrap.appendChild(qRow);

      // Instruction Palette (locked ops open their Chapter lesson + quiz modal — zero Byte cost!)
      const pal = h('div', 'mt-pal');
      const activePalette = rid <= 3 ? PALETTE_SINGLE_OPS : PALETTE_LOOP_OPS;
      for (const item of activePalette) {
        const unlocked = ex.mt_w_op_unlocked(item.op) === 1;
        const btn = h('button', 'rf-sbtn' + (unlocked ? '' : ' is-locked'), (unlocked ? '+ ' : '📖 ') + item.label);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          if (!unlocked) {
            const g = item.insnGroup;
            const gName = readStr(ex, ex.mt_w_insn_group_name(g));
            const gCh = ex.mt_w_insn_group_chapter(g);
            const gPuz = ex.mt_w_insn_group_lesson(g);
            emit('region_op_locked_click', { rid, op: item.label, insnGroup: g, chapter: gCh });
            lastRunTone = 'is-warn';
            lastRunMsg = `${item.label} unlocks via ${gName} (Ch ${gCh} lesson + quiz, 0 B).`;
            courseModal.openChapter(gCh, gPuz);
            render();
            return;
          }
          pushOrInsertMt(item.op, item.rd, item.rs1, item.rs2, item.imm, item.label);
          render();
        });
        pal.appendChild(btn);
      }
      progWrap.appendChild(pal);

      const runRow = h('div', 'mt-reg-actions');
      const runBtn = h('button', 'rf-btn rf-primary', '▶ Run Program');
      runBtn.type = 'button';
      runBtn.id = 'rf-mt-run-btn';
      runBtn.disabled = pLen === 0;
      runBtn.addEventListener('click', runCurrentProgram);
      runRow.appendChild(runBtn);
      progWrap.appendChild(runRow);
    }

    regionBoxEl.appendChild(progWrap);
  }

  function render() {
    renderToleranceBar();
    renderNextGoalStrip();
    renderCourseSuggestion();
    renderUnlockTree();
    renderTree();
    renderAddressDecode(currentAddr);
    renderRegion();
  }

  if (addrInputEl) {
    addrInputEl.addEventListener('change', () => {
      const parsed = parseInt(addrInputEl.value.trim(), 16);
      if (!Number.isNaN(parsed)) renderAddressDecode(parsed >>> 0);
    });
  }
  if (decodeAnimBtn) decodeAnimBtn.addEventListener('click', runDecodeAnimation);

  loadSave();

  try {
    const m = location.hash.match(/node=(\d+)/);
    if (m) {
      const rid = Math.max(0, Math.min(ex.mt_w_region_count() - 1, Number(m[1])));
      ex.mt_w_select_region(rid);
      ex.mt_w_prog_clear();
      if (win) win.hidden = false;
    }
  } catch {}

  render();

  if (telemetry) {
    emit('region_select', { rid: ex.mt_w_active_region(), initial: true });
    telemetry.registerStateProvider('memtree', () => {
      const rid = ex.mt_w_active_region();
      const rows = ex.mt_w_cur_rows();
      const bits = ex.mt_w_cur_bits();
      const sampleRows = [];
      for (let r = 0; r < Math.min(rows, 4); r++) {
        const bad = ex.mt_w_bad(r) >>> 0;
        const good = ex.mt_w_good(r) >>> 0;
        sampleRows.push({
          row: r,
          bad: bits <= 8 ? binStr(bad, bits) : hex32(bad, Math.ceil(bits / 4)),
          good: bits <= 8 ? binStr(good, bits) : hex32(good, Math.ceil(bits / 4)),
          brokenBits: ex.mt_w_broken_word(r),
        });
      }
      const program = [];
      const pLen = ex.mt_w_prog_len();
      for (let i = 0; i < pLen; i++) program.push(readStr(ex, ex.mt_w_prog_fmt(i)));
      return {
        activeRegion: rid,
        title: readStr(ex, ex.mt_w_reg_title(rid)),
        shape: SHAPE_NAMES[ex.mt_w_reg_shape(rid)] || '',
        fault: FAULT_NAMES[ex.mt_w_reg_fault(rid)] || '',
        hint: readStr(ex, ex.mt_w_reg_hint(rid)),
        repairedCount: countRepaired10(),
        starCount: countStars10(),
        repairedMask: ex.mt_w_repaired_mask() >>> 0,
        starMask: ex.mt_w_star_mask ? (ex.mt_w_star_mask() >>> 0) : 0,
        poweredMask: (ex.mt_w_powered_mask ? ex.mt_w_powered_mask() : 1) >>> 0,
        isPowered: !ex.mt_w_is_powered || ex.mt_w_is_powered(rid) === 1,
        tolerance: ex.mt_w_tolerance_get ? (ex.mt_w_tolerance_get() >>> 0) : 150,
        diffMultX100: ex.mt_w_diff_mult ? (ex.mt_w_diff_mult() >>> 0) : 150,
        bytes: ex.mt_w_recovered_bytes() >>> 0,
        budgetSize: ex.mt_w_reg_budget_size ? ex.mt_w_reg_budget_size(rid) : ex.mt_w_reg_budget(rid),
        parSize: ex.mt_w_reg_par_size ? ex.mt_w_reg_par_size(rid) : ex.mt_w_reg_par(rid),
        parSteps: ex.mt_w_reg_par_steps ? ex.mt_w_reg_par_steps(rid) : 1,
        lastUsedSteps: ex.mt_w_last_used(),
        overStreak: ex.mt_w_over_streak(rid),
        cpuBooted: ex.mt_w_cpu_booted() === 1,
        sampleRows,
        program,
        lastRunMsg,
      };
    });
    telemetry.registerStateProvider('unlocks', () => {
      const list = [];
      const n = ex.mt_w_upgrade_count ? ex.mt_w_upgrade_count() : ex.mt_w_unlock_count();
      for (let u = 0; u < n; u++) {
        list.push({
          id: u,
          name: readStr(ex, ex.mt_w_upgrade_name ? ex.mt_w_upgrade_name(u) : ex.mt_w_unlock_name(u)),
          lvl: ex.mt_w_upgrade_lvl ? ex.mt_w_upgrade_lvl(u) : ex.mt_w_unlock_lvl(u),
          max: ex.mt_w_upgrade_max ? ex.mt_w_upgrade_max(u) : ex.mt_w_unlock_max(u),
          cost: ex.mt_w_upgrade_cost ? ex.mt_w_upgrade_cost(u) : ex.mt_w_unlock_cost(u),
          canBuy: (ex.mt_w_can_buy_upgrade ? ex.mt_w_can_buy_upgrade(u) : ex.mt_w_can_buy_unlock(u)) === 1,
        });
      }
      return list;
    });
    telemetry.registerStateProvider('course', () => courseModal.getState());
  }

  return {
    render,
    runCurrentProgram,
    clearCurrentProgram() {
      stopPcSweep();
      activePcLine = 0;
      ex.mt_w_prog_clear();
      mtInsertAt = -1;
      lastLoopHint = false;
      emit('region_prog_clear', { rid: ex.mt_w_active_region() });
      render();
    },
    setTolerance,
    openCourseChapter: (ch, puz) => courseModal.openChapter(ch, puz),
    selectNode(rid) {
      ex.mt_w_select_region(rid);
      ex.mt_w_prog_clear();
      if (onCoachRegion) onCoachRegion(rid);
      zoomedRow = -1;
      lastLoopHint = false;
      emit('region_select', { rid });
      saveState();
      render();
    },
    syncExternalBytes(saveNow = false) {
      if (saveNow) saveState();
      renderNextGoalStrip();
      renderUnlockTree();
    },
    getRecoveredBytes: () => ex.mt_w_recovered_bytes() >>> 0,
  };
}
