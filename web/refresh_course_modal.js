// BURNOUT: Full Interactive In-Game Course Modal + Live Code Executioner Sandbox inside Refresh.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Reuses web/core.wasm C puzzle VM, debugger, registers, palette & test checker directly (zero copies, strict CSP).
import { loadCore } from './core.js?v=20261215.37';
import { makeOpIcon } from './op_icons.js?v=20261216.99';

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
  'Ch 4 · Bit Masks & Shifts (andi, ori, slli, srli)',
  'Ch 5 · Memory & Functions (lw, sw, jalr)',
  'Ch 6 · SIMD Vector Ops',
  'Ch 7 · Cache & Memory Hierarchy',
  'Ch 8 · Interrupts & System Calls',
  'Ch 9 · Final Mainframe Integration',
];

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
      const asm = readCoreStr(cx, 'line_text', pc) || (pc < plen ? readCoreStr(cx, 'pal_name', cx.prog_op(pc)) : 'nop');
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

function chooseBitWidth(values) {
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
  let chapterPuzzles = [];
  let curPos = 0;
  let solvedInModal = loadLearnedPuzzles();
  let lastCheckMsg = '';
  let lastCheckOk = false;
  let showHint = false;
  let activeSetIdx = 0;
  // -1 = final execution state, -2 = initial inputs before step 1, >=0 = index in trace
  let sandboxStepIdx = -1;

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
      emit('course_close', { chapter: curChapter, puzzle: chapterPuzzles[curPos] ?? -1 });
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
    if (!core || !chapterPuzzles.length) return;
    const cx = core.ex;
    const pIdx = chapterPuzzles[curPos];
    cx.puzzle_select(pIdx);
    if (typeof cx.prog_load_start === 'function') cx.prog_load_start();
    lastCheckMsg = '';
    lastCheckOk = false;
    showHint = false;
    activeSetIdx = 0;
    sandboxStepIdx = -1;
  }

  function runCheckAction() {
    if (!core || !chapterPuzzles.length) return;
    const cx = core.ex;
    const pIdx = chapterPuzzles[curPos];
    const res = cx.check();
    const msg = readCoreStr(cx, 'check_msg');
    emit('course_check', { chapter: curChapter, puzzle: pIdx, passed: res > 0, msg: (msg || '').slice(0, 80) });
    if (res > 0) {
      lastCheckOk = true;
      solvedInModal.add(pIdx);
      const solvedCount = chapterPuzzles.filter((p) => solvedInModal.has(p)).length;
      const quizTarget = 1;
      const quizPassed = solvedCount >= quizTarget || solvedCount === chapterPuzzles.length;
      if (rfEx && typeof rfEx.mt_w_complete_chapter === 'function') {
        rfEx.mt_w_complete_chapter(curChapter);
      }
      saveSolvedPuzzle(curChapter, pIdx, quizPassed, chapterPuzzles);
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
      const nSets = typeof cx.puzzle_nsets === 'function' ? Math.max(1, cx.puzzle_nsets()) : 1;
      const failSet = typeof cx.check_fail_set === 'function' ? (cx.check_fail_set() | 0) : 0;
      if (failSet >= 0 && failSet < nSets) activeSetIdx = failSet;
      sandboxStepIdx = -1;
      lastCheckMsg = `✕ ${msg || 'Not yet — check the Code Executioner on the right to see inputs & outputs.'}`;
    }
    renderUI();
  }

  function renderUI() {
    if (!core || !bodyEl || !dotsEl || !chapterPuzzles.length) return;
    const cx = core.ex;
    const pIdx = chapterPuzzles[curPos];
    const pKind = typeof cx.puzzle_kind === 'function' ? cx.puzzle_kind() : 0;

    if (titleEl) titleEl.textContent = CHAPTER_NAMES[curChapter] || `Chapter ${curChapter}`;

    // Progress dots across puzzles in this chapter
    dotsEl.replaceChildren();
    chapterPuzzles.forEach((p, idx) => {
      const dot = h(
        'button',
        'mt-course-dot' +
          (idx === curPos ? ' is-cur' : '') +
          (solvedInModal.has(p) ? ' is-done' : ''),
        String(idx + 1)
      );
      dot.type = 'button';
      dot.addEventListener('click', () => {
        curPos = idx;
        selectCurrentPuzzle();
        renderUI();
      });
      dotsEl.appendChild(dot);
    });

    const pTitle = readCoreStr(cx, 'puzzle_title', pIdx) || `Puzzle ${pIdx + 1}`;
    const pIntro = readCoreStr(cx, 'puzzle_intro');
    const pGoal = readCoreStr(cx, 'puzzle_goal');
    const pLine0 = readCoreStr(cx, 'puzzle_line', 0);
    const pHint = readCoreStr(cx, 'puzzle_hint', 0);
    const parLines = typeof cx.puzzle_par_lines === 'function' ? cx.puzzle_par_lines() : 0;
    const isSolved = solvedInModal.has(pIdx);

    // Special interactive puzzles (Decoder/Gates/Cache: kind !== 0) -> open in Full Bench
    if (pKind !== 0) {
      if (tbEl) {
        tbEl.replaceChildren();
        tbEl.hidden = true;
      }
      bodyEl.replaceChildren();
      const singleCol = h('div', 'rf-hw-modal-col');
      singleCol.append(
        h('strong', 'mt-course-ptitle', `${curPos + 1}/${chapterPuzzles.length} · ${pTitle}${parLines ? ` (par ${parLines}L)` : ''}`)
      );
      if (pIntro) singleCol.append(h('p', 'mt-course-brief', pIntro));
      if (pGoal) singleCol.append(h('p', 'mt-course-goal', `Goal: ${pGoal}`));
      singleCol.append(
        h('div', 'mt-course-status', 'This hardware lab uses the interactive circuit/decoder bench.')
      );
      const actions = h('div', 'mt-course-actions');
      const fullLink = h('a', 'rf-btn rf-primary', 'Open Hardware Lab ↗');
      fullLink.href = `index.html?v=20261215.37#p=${pIdx}&return=${encodeURIComponent('refresh.html')}`;
      actions.append(fullLink);
      singleCol.append(actions);
      bodyEl.appendChild(singleCol);
      return;
    }

    // Run live C VM trace across all input test sets
    const nSets = typeof cx.puzzle_nsets === 'function' ? Math.max(1, cx.puzzle_nsets()) : 1;
    if (activeSetIdx >= nSets || activeSetIdx < 0) activeSetIdx = 0;

    const allSims = [];
    for (let s = 0; s < nSets; s++) {
      allSims.push(simulateCourseTrace(cx, s));
    }
    const sim = allSims[activeSetIdx];
    const plen = cx.prog_len();
    const pmax = cx.prog_max();
    const regCount = sim.regCount;

    if (sandboxStepIdx >= sim.trace.length) {
      sandboxStepIdx = sim.trace.length ? sim.trace.length - 1 : -1;
    }
    const isInitialView = sandboxStepIdx === -2 || sim.trace.length === 0;
    const inspected = (sandboxStepIdx >= 0 && sim.trace[sandboxStepIdx]) ? sim.trace[sandboxStepIdx] : null;
    const liveRegs = isInitialView ? sim.initRegs : (inspected ? inspected.regs : sim.finalRegs);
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

      if (isSolved && curPos + 1 < chapterPuzzles.length) {
        const nextBtn = h('button', 'rf-btn rf-accent', 'Next Lesson →');
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', () => {
          curPos++;
          selectCurrentPuzzle();
          emit('course_puzzle_select', { chapter: curChapter, puzzle: chapterPuzzles[curPos] });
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
          if (showHint) emit('course_hint', { chapter: curChapter, puzzle: pIdx });
          renderUI();
        });
        tbEl.appendChild(hintBtn);
      }

      const clrBtn = h('button', 'rf-btn rf-tb-btn', 'Clear');
      clrBtn.type = 'button';
      clrBtn.addEventListener('click', () => {
        cx.prog_clear();
        lastCheckMsg = '';
        lastCheckOk = false;
        sandboxStepIdx = -1;
        renderUI();
      });
      tbEl.appendChild(clrBtn);

      const fullLink = h('a', 'rf-btn rf-tb-btn mt-cfull', 'Full Bench ↗');
      fullLink.href = `index.html?v=20261215.37#p=${pIdx}&return=${encodeURIComponent('refresh.html')}`;
      tbEl.appendChild(fullLink);
    }

    // Build 2-column split body: Left = Lesson Editor, Right = Code Executioner Sandbox
    bodyEl.replaceChildren();
    const leftCol = h('div', 'rf-hw-modal-col');
    const rightCol = h('aside', 'rf-hw-modal-col rf-hw-sandbox');
    rightCol.setAttribute('aria-label', 'Code Executioner sandbox showing inputs, outputs, registers and trace');

    // --- LEFT COLUMN: Lesson Prompt, RV32I Program Editor, Palette ---
    leftCol.append(
      h('strong', 'mt-course-ptitle', `${curPos + 1}/${chapterPuzzles.length} · ${pTitle}${parLines ? ` (par ${parLines}L)` : ''}`)
    );
    if (pIntro) leftCol.append(h('p', 'mt-course-brief', pIntro));
    if (pGoal) leftCol.append(h('p', 'mt-course-goal', `Goal: ${pGoal}`));
    if (!pIntro && !pGoal && pLine0) leftCol.append(h('p', 'mt-course-brief', pLine0));

    // Editable RV32I Program Lines
    const progWrap = h('div', 'mt-cprog');
    if (plen === 0) {
      progWrap.append(h('div', 'mt-cprog-empty', 'Tap an instruction below to add your first line of RV32I code.'));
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
              opt.textContent = sim.regNames[r] || `x${r}`;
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
            const inp = document.createElement('input');
            inp.type = 'number';
            inp.className = 'mt-cinput is-num mono';
            inp.value = String(curVal);
            if (kind === 2) {
              inp.min = String(cx.pal_imm_min(op));
              inp.max = String(cx.pal_imm_max(op));
            } else {
              inp.min = '0';
              inp.max = String(pmax);
            }
            inp.setAttribute('aria-label', `${opName} arg ${a + 1}`);
            inp.addEventListener('change', () => {
              cx.prog_set_arg(i, a, Number(inp.value) | 0);
              lastCheckMsg = '';
              sandboxStepIdx = -1;
              renderUI();
            });
            row.appendChild(inp);
          }
        }
        const del = h('button', 'rf-sbtn is-del mt-cdel', '✕');
        del.type = 'button';
        del.setAttribute('aria-label', `Delete line ${i + 1}`);
        del.addEventListener('click', () => {
          cx.prog_delete(i);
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
    const FOCUS_BY_CH = {
      0: new Set(['li', 'mv', 'addi', 'add', 'sub']),
      1: new Set(['li', 'mv', 'addi', 'add', 'sub']),
      2: new Set(['beq', 'bne', 'blt', 'bge', 'j', 'jal', 'ret']),
      4: new Set(['andi', 'ori', 'xori', 'slli', 'srli', 'srai', 'and', 'or', 'xor']),
      5: new Set(['lw', 'sw', 'lb', 'lbu', 'sb']),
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

    // --- RIGHT COLUMN: Live Code Executioner Sandbox ---
    const sbHead = h('div', 'hw-sb-head');
    const sbChip = h('div', 'hw-sb-chip mt-csb-chip');
    sbChip.appendChild(makeSvgIcon('rf-hw-svg', '0 0 24 24', [
      ['rect', { x: '6', y: '6', width: '12', height: '12', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' }],
      ['path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' }],
      ['polygon', { points: '10,9.5 15,12 10,14.5', fill: 'currentColor' }],
    ]));
    const sbHeadTxt = h('div', 'hw-sb-head-txt');
    const passingSets = allSims.filter((s) => s.passed).length;
    sbHeadTxt.append(
      h('strong', '', `${pTitle} · Code Executioner`),
      h('span', 'mono', `Set ${activeSetIdx + 1}/${nSets} · ${plen}/${pmax} ops · ${inspected ? inspected.cycles : (isInitialView ? 0 : sim.cycles)} cyc · ${passingSets}/${nSets} pass`)
    );
    sbHead.append(sbChip, sbHeadTxt);
    rightCol.appendChild(sbHead);

    // Input Test Set Selector (inspect every test case's inputs & outputs)
    if (nSets > 1) {
      const setSec = h('div', 'hw-sb-section');
      const setKick = h('div', 'hw-sb-kicker');
      setKick.append(
        h('span', '', 'Input Test Sets'),
        h('span', 'mono', `${passingSets}/${nSets} passing`)
      );
      setSec.appendChild(setKick);
      const setRow = h('div', 'mt-csets');
      for (let s = 0; s < nSets; s++) {
        const sSim = allSims[s];
        const statusMark = plen > 0 ? (sSim.passed ? '✓ ' : '✕ ') : '';
        const btn = h(
          'button',
          'mt-cset-btn mono' +
            (s === activeSetIdx ? ' is-cur' : '') +
            (plen > 0 ? (sSim.passed ? ' is-pass' : ' is-fail') : ''),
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
    for (let r = 0; r < regCount; r++) {
      if (sim.roles[r] & 1) {
        inRegs.push(r);
        sampleVals.push(sim.initRegs[r]);
      }
      if (sim.roles[r] & 2) {
        outRegs.push(r);
        sampleVals.push(liveRegs[r], sim.wantRegs[r]);
      }
    }
    const bitWidth = chooseBitWidth(sampleVals);
    const hexDigits = Math.max(2, bitWidth / 4);

    const mismatches = [];
    for (const r of outRegs) {
      const got = liveRegs[r] | 0;
      const want = sim.wantRegs[r] | 0;
      if (got !== want) {
        const diff = (got ^ want) >>> 0;
        let diffCnt = 0;
        for (let b = 0; b < bitWidth; b++) if ((diff >>> b) & 1) diffCnt++;
        mismatches.push({ r, name: sim.regNames[r], got, want, diff, diffCnt });
      }
    }

    const reasons = [];
    let verdictTone = 'is-warn';
    let verdictTitle = 'Ready to Test';

    if (plen === 0) {
      verdictTone = 'is-warn';
      verdictTitle = 'No Instructions Yet — Initial Inputs & Target Outputs';
      for (const m of mismatches) {
        reasons.push(`${m.name} starts at ${m.got} (${fmtHex(m.got, hexDigits)}) — want ${m.want} (${fmtHex(m.want, hexDigits)}), ${m.diffCnt} bit${m.diffCnt === 1 ? '' : 's'} off.`);
      }
      if (!reasons.length) reasons.push('Add an RV32I instruction on the left to watch inputs transform into outputs.');
    } else if (sim.status === RUN_ERROR) {
      verdictTone = 'is-err';
      verdictTitle = 'Failed: Illegal Instruction / Fault';
      reasons.push('The RV32I core hit an illegal instruction or invalid operand. Edit or delete the faulty line.');
    } else if (sim.loopCapHit) {
      verdictTone = 'is-err';
      verdictTitle = `Failed: Loop Exceeded ${MAX_SANDBOX_STEPS}-Step Sandbox Cap`;
      reasons.push('Your branch jumped backward without terminating. Check your loop counter and branch condition.');
    } else if (mismatches.length > 0) {
      verdictTone = isInitialView ? 'is-warn' : 'is-err';
      verdictTitle = isInitialView
        ? `Initial State (Before Step 1) · Set ${activeSetIdx + 1}/${nSets}`
        : (inspected
          ? `Step ${inspected.step}/${sim.trace.length} · ${mismatches.length} Output${mismatches.length === 1 ? '' : 's'} Not Ready Yet`
          : `Failed on Set ${activeSetIdx + 1}/${nSets}: Output Mismatch`);
      for (const m of mismatches) {
        reasons.push(`${m.name} = ${m.got} (${fmtHex(m.got, hexDigits)}), expected ${m.want} (${fmtHex(m.want, hexDigits)}) · XOR ${fmtHex(m.diff, hexDigits)} (${m.diffCnt}b off).`);
      }
      if (sim.discardedAny) {
        reasons.push('Note: a write to x0 was discarded because x0 is hardwired to 0.');
      }
    } else if (passingSets < nSets) {
      const firstFail = allSims.findIndex((s) => !s.passed);
      verdictTone = 'is-warn';
      verdictTitle = `✓ Set ${activeSetIdx + 1}/${nSets} Matches, But Set ${firstFail + 1} Fails`;
      reasons.push(`Your code works on Set ${activeSetIdx + 1}, but only ${passingSets}/${nSets} input sets pass.`);
      reasons.push(`Click "✕ Set ${firstFail + 1}" above to inspect the failing inputs & outputs.`);
    } else {
      verdictTone = 'is-ok';
      verdictTitle = isSolved
        ? `✓ Verified & Solved (${passingSets}/${nSets} Sets Pass)`
        : (inspected
          ? `✓ Output Matches at Step ${inspected.step}!`
          : `✓ All ${nSets}/${nSets} Input Sets Match — Click Run & Check`);
      for (const r of outRegs) {
        const v = liveRegs[r] | 0;
        reasons.push(`${sim.regNames[r]} = ${v} (${fmtHex(v, hexDigits)}) matches target (${plen} op${plen === 1 ? '' : 's'}, ${sim.cycles} cyc).`);
      }
    }

    const vBox = h('div', 'hw-sb-verdict ' + verdictTone);
    vBox.appendChild(h('div', 'hw-sb-verdict-title', verdictTitle));
    const vList = h('ul', 'hw-sb-verdict-list');
    for (const rTxt of reasons) vList.appendChild(h('li', '', rTxt));
    vBox.appendChild(vList);
    rightCol.appendChild(vBox);

    // 2. Inputs & Outputs Inspector (Bit-by-bit IN, OUT, WANT, XOR)
    const ioSec = h('div', 'hw-sb-section');
    const ioKick = h('div', 'hw-sb-kicker');
    ioKick.append(
      h('span', '', `Inputs & Outputs (${bitWidth}-bit)`),
      h('span', 'mono', mismatches.length === 0 ? '✓ Match' : `${mismatches.length} mismatch`)
    );
    ioSec.appendChild(ioKick);

    const renderBitRow = (lbl, val, wantVal, mode) => {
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
          }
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
      const rightVal = mode === 'diff'
        ? h('span', 'hw-sb-hex', fmtHex(val, hexDigits))
        : h('span', 'mt-csb-dec', `${val | 0}`);
      row.append(cells, rightVal);
      if (mode !== 'diff') {
        row.appendChild(h('span', 'hw-sb-hex', fmtHex(val, hexDigits)));
      }
      return row;
    };

    const bitTable = h('div', 'hw-sb-bit-table mono');
    if (inRegs.length > 0) {
      const inGrp = h('div', 'mt-csb-group');
      inGrp.appendChild(h('div', 'mt-csb-sublbl', 'Inputs'));
      for (const r of inRegs) {
        inGrp.appendChild(renderBitRow(`${sim.regNames[r]} IN`, sim.initRegs[r], sim.initRegs[r], 'raw'));
      }
      bitTable.appendChild(inGrp);
    }
    if (outRegs.length > 0) {
      const outGrp = h('div', 'mt-csb-group');
      outGrp.appendChild(h('div', 'mt-csb-sublbl', 'Outputs vs Expected'));
      for (const r of outRegs) {
        const curVal = liveRegs[r] | 0;
        const wantVal = sim.wantRegs[r] | 0;
        const diffVal = (curVal ^ wantVal) >>> 0;
        const outLbl = inspected ? `S${inspected.step} ${sim.regNames[r]}` : `${sim.regNames[r]} OUT`;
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

    // 3. Live Sandbox Registers (x0..x7)
    const regSec = h('div', 'hw-sb-section');
    const regKick = h('div', 'hw-sb-kicker');
    regKick.append(
      h('span', '', 'Sandbox Registers'),
      h('span', 'mono', isInitialView
        ? 'Initial'
        : (inspected
          ? `After step ${inspected.step} (line ${inspected.pc + 1})`
          : `Final (${sim.trace.length} step${sim.trace.length === 1 ? '' : 's'})`))
    );
    regSec.appendChild(regKick);

    const regGrid = h('div', 'hw-sb-regs mono');
    for (let r = 0; r < regCount; r++) {
      const role = sim.roles[r];
      const val = liveRegs[r] | 0;
      const want = sim.wantRegs[r] | 0;
      const isOut = (role & 2) !== 0;
      const isIn = (role & 1) !== 0;
      const match = isOut && val === want;
      const changed = inspected && ((inspected.changedMask & (1 << r)) !== 0);
      const cell = h(
        'div',
        'hw-sb-reg mt-csb-reg' +
          (changed ? ' is-changed' : '') +
          (isOut ? (match ? ' is-ok' : ' is-out') : (isIn ? ' is-in' : ''))
      );
      const top = h('div', 'mt-csb-reg-top');
      top.append(
        h('span', 'hw-sb-reg-name', sim.regNames[r]),
        h('strong', '', String(val))
      );
      const sub = h('div', 'mt-csb-reg-sub');
      const roleTxt = r === 0 ? 'zero' : (role === 3 ? `IN→${want}` : isOut ? `→${want}` : isIn ? 'IN' : '');
      sub.append(
        h('span', '', fmtHex(val, hexDigits)),
        h('span', '', roleTxt)
      );
      cell.append(top, sub);
      cell.title = `${sim.regNames[r]} = ${val} (${fmtHex(val, 8)})${isOut ? ` · target ${want}` : ''}`;
      regGrid.appendChild(cell);
    }
    regSec.appendChild(regGrid);
    rightCol.appendChild(regSec);

    // 4. Step-by-Step Execution Trace
    const traceSec = h('div', 'hw-sb-section');
    const traceKick = h('div', 'hw-sb-kicker');
    traceKick.append(
      h('span', '', 'Step-by-Step Execution Trace'),
      h('span', 'mono', `${sim.trace.length} step${sim.trace.length === 1 ? '' : 's'}`)
    );
    traceSec.appendChild(traceKick);

    const traceList = h('div', 'hw-sb-trace mono');
    if (sim.trace.length === 0) {
      traceList.appendChild(h('div', 'hw-sb-empty', 'Add instructions on the left, then click Step or any trace line to inspect exact register & bit changes.'));
    } else {
      sim.trace.forEach((st, idx) => {
        const isCur = !isInitialView && (inspected ? idx === sandboxStepIdx : idx === sim.trace.length - 1);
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

    bodyEl.append(leftCol, rightCol);
  }

  async function openChapter(ch, startPuzzle = -1) {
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
    chapterPuzzles = [];
    for (let i = 0; i < total; i++) {
      if (cx.puzzle_chapter(i) === curChapter) chapterPuzzles.push(i);
    }
    if (!chapterPuzzles.length) chapterPuzzles = [0];
    const idx = startPuzzle >= 0 ? chapterPuzzles.indexOf(startPuzzle) : 0;
    curPos = idx >= 0 ? idx : 0;
    selectCurrentPuzzle();
    emit('course_open', { chapter: curChapter, puzzle: chapterPuzzles[curPos] });
    renderUI();
  }

  function getState() {
    if (!modal || modal.hidden || !core || !chapterPuzzles.length) return { open: false };
    const cx = core.ex;
    const pIdx = chapterPuzzles[curPos];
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
