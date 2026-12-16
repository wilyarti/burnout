// BURNOUT: Full Interactive In-Game Course Modal inside Refresh (Issue #74 Addendum).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Reuses web/core.wasm C puzzle VM, registers, palette & test checker directly (zero copies, strict CSP).
import { loadCore } from './core.js?v=20261215.37';
import { makeOpIcon } from './op_icons.js?v=20261216.99';

const LEARNED_PUZ_KEY = 'burnout_learned_puzzles_v1';
const CHAPTERS_DONE_KEY = 'burnout_chapters_done_v1';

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

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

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

export function createCourseModal({ rfEx, telemetry, onChapterCompleted, onVisibilityChange }) {
  const emit = (kind, data) => { if (telemetry) telemetry.emit(kind, data); };
  const modal = document.getElementById('rf-course-modal');
  const titleEl = document.getElementById('rf-course-title');
  const dotsEl = document.getElementById('rf-course-dots');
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
  }

  function renderUI() {
    if (!core || !bodyEl || !dotsEl || !chapterPuzzles.length) return;
    const cx = core.ex;
    const pIdx = chapterPuzzles[curPos];
    const pKind = typeof cx.puzzle_kind === 'function' ? cx.puzzle_kind() : 0;

    if (titleEl) titleEl.textContent = CHAPTER_NAMES[curChapter] || `Chapter ${curChapter}`;

    // Compact progress dots (horizontal scroll on mobile for 21-item Boot Camp)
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

    bodyEl.replaceChildren();
    bodyEl.append(
      h('strong', 'mt-course-ptitle', `${curPos + 1}/${chapterPuzzles.length} · ${pTitle}${parLines ? ` (par ${parLines}L)` : ''}`)
    );

    if (pIntro) bodyEl.append(h('p', 'mt-course-brief', pIntro));
    if (pGoal) bodyEl.append(h('p', 'mt-course-goal', `Goal: ${pGoal}`));
    if (!pIntro && !pGoal && pLine0) bodyEl.append(h('p', 'mt-course-brief', pLine0));

    // Special interactive puzzles (Decoder/Gates/Cache: kind !== 0) -> open in Full Bench
    if (pKind !== 0) {
      bodyEl.append(
        h('div', 'mt-course-status', 'This hardware lab uses the interactive circuit/decoder bench.')
      );
      const actions = h('div', 'mt-course-actions');
      const fullLink = h('a', 'rf-btn rf-primary', 'Open Hardware Lab ↗');
      fullLink.href = `index.html?v=20261215.37#p=${pIdx}&return=${encodeURIComponent('refresh.html')}`;
      actions.append(fullLink);
      bodyEl.append(actions);
      return;
    }

    // 1. Visual IO Focus Strip (IN & OUT with contiguous 8-bit binary so bit/mask puzzles make instant sense)
    const regCount = Math.min(8, typeof cx.reg_count === 'function' ? cx.reg_count() : 4);
    const fmtByte = (n) => {
      const bWrap = h('span', 'mt-cbyte mono');
      const u = n & 0xff;
      for (let b = 7; b >= 0; b--) {
        const bit = (u >> b) & 1;
        bWrap.append(h('span', 'mt-cbit' + (bit ? ' is-1' : ''), String(bit)));
      }
      return bWrap;
    };
    const ioWrap = h('div', 'mt-cio');
    let ioCount = 0;
    for (let r = 0; r < regCount; r++) {
      const role = cx.reg_role(r);
      if (role !== 1 && role !== 2) continue;
      ioCount++;
      const val = cx.reg_value(r) | 0;
      const want = cx.reg_want(r) | 0;
      const rName = readCoreStr(cx, 'reg_name', r) || `x${r}`;
      const match = role === 2 && val === want;
      const row = h('div', 'mt-cio-row mono' + (role === 1 ? ' is-in' : match ? ' is-ok' : ' is-out'));
      row.append(
        h('span', 'mt-cio-tag', role === 1 ? `${rName} IN` : `${rName} OUT`),
        h('strong', 'mt-cio-val', String(val)),
        fmtByte(val)
      );
      if (role === 2) {
        row.append(
          h('span', 'mt-cio-arrow', '→'),
          h('strong', 'mt-cio-want', `want ${want}`),
          fmtByte(want)
        );
      }
      ioWrap.appendChild(row);
    }
    if (ioCount > 0) bodyEl.appendChild(ioWrap);

    // Compact single-line 8-register strip (all x0..x7 on one contiguous row)
    const regGrid = h('div', 'mt-cregs');
    for (let r = 0; r < regCount; r++) {
      const role = cx.reg_role(r); // 1=IN, 2=OUT
      const val = cx.reg_value(r) | 0;
      const want = cx.reg_want(r) | 0;
      const rName = readCoreStr(cx, 'reg_name', r) || `x${r}`;
      const match = role === 2 && val === want;
      const card = h(
        'div',
        'mt-creg mono' + (role === 1 ? ' is-in' : '') + (role === 2 ? (match ? ' is-ok' : ' is-out') : '')
      );
      card.append(
        h('span', 'mt-creg-name', rName),
        h('strong', 'mt-creg-val', String(val)),
        role === 2 ? h('small', 'mt-creg-want', `→${want}`) : h('small', 'mt-creg-want', role === 1 ? 'IN' : (r === 0 ? '0' : ''))
      );
      regGrid.appendChild(card);
    }
    bodyEl.appendChild(regGrid);

    // 2. Editable RV32I Program Lines
    const plen = cx.prog_len();
    const pmax = cx.prog_max();
    const progWrap = h('div', 'mt-cprog');
    if (plen === 0) {
      progWrap.append(h('div', 'mt-cprog-empty', 'Tap an instruction below to add your first line of RV32I code.'));
    } else {
      for (let i = 0; i < plen; i++) {
        const op = cx.prog_op(i);
        const opName = readCoreStr(cx, 'pal_name', op);
        const nargs = cx.pal_nargs(op);
        const row = h('div', 'mt-cprog-row mono');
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
              opt.textContent = `x${r}`;
              if (r === curVal) opt.selected = true;
              sel.appendChild(opt);
            }
            sel.addEventListener('change', () => {
              cx.prog_set_arg(i, a, Number(sel.value) | 0);
              lastCheckMsg = '';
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
          renderUI();
        });
        row.appendChild(del);
        progWrap.appendChild(row);
      }
    }
    bodyEl.appendChild(progWrap);

    // 3. Optional Hint & Result Banner (always visible right under program)
    if (showHint && (pHint || pLine0)) {
      bodyEl.append(h('div', 'mt-course-hint mono', `💡 Hint: ${pHint || pLine0}`));
    }
    if (lastCheckMsg) {
      bodyEl.append(h('div', 'mt-course-status mono' + (lastCheckOk ? ' is-ok' : ' is-err'), lastCheckMsg));
    } else if (isSolved) {
      bodyEl.append(h('div', 'mt-course-status mono is-ok', '✅ Solved! Tap Next Lesson → or keep experimenting.'));
    }

    // 4. Smart Chapter-Focused RV32I Instruction Palette (relevant ops FIRST with chip icons!)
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
          let outReg = 1, inReg = 1;
          for (let r = 0; r < regCount; r++) {
            if (cx.reg_role(r) === 2) { outReg = r; break; }
          }
          for (let r = 0; r < regCount; r++) {
            if (cx.reg_role(r) === 1) { inReg = r; break; }
          }
          if (cx.pal_nargs(o) >= 1 && cx.pal_kind(o, 0) === 1) cx.prog_set_arg(idx, 0, outReg);
          if (cx.pal_nargs(o) >= 2 && cx.pal_kind(o, 1) === 1) cx.prog_set_arg(idx, 1, inReg);
          lastCheckMsg = '';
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
    bodyEl.appendChild(palWrap);
    if (primaryOps.length && otherOps.length) {
      const more = document.createElement('details');
      more.className = 'nk-details mt-more-ops';
      more.append(h('summary', '', `Other ops (${otherOps.length})`));
      const morePal = h('div', 'mt-cpal');
      for (const o of otherOps) morePal.appendChild(makeOpBtn(o, false));
      more.appendChild(morePal);
      bodyEl.appendChild(more);
    }

    // 5. Action Buttons: real Run & Check, Hint, Clear, Next Lesson
    const actions = h('div', 'mt-course-actions');
    const runBtn = h('button', 'rf-btn rf-primary', '▶ Run & Check');
    runBtn.type = 'button';
    runBtn.addEventListener('click', () => {
      const res = cx.check();
      const msg = readCoreStr(cx, 'check_msg');
      emit('course_check', { chapter: curChapter, puzzle: pIdx, passed: res > 0, msg: (msg || '').slice(0, 80) });
      if (res > 0) {
        lastCheckOk = true;
        solvedInModal.add(pIdx);
        const solvedCount = chapterPuzzles.filter((p) => solvedInModal.has(p)).length;
        const quizTarget = 1;
        const quizPassed = solvedCount >= quizTarget || solvedCount === chapterPuzzles.length;
        // Rule 1 (#86): 1st solved puzzle marks lesson complete; passing quizTarget puzzles passes quiz & unlocks instructions!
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
      } else {
        lastCheckOk = false;
        lastCheckMsg = `✕ ${msg || 'Not yet — check the register values above and try again.'}`;
      }
      renderUI();
    });
    actions.append(runBtn);

    if (isSolved && curPos + 1 < chapterPuzzles.length) {
      const nextBtn = h('button', 'rf-btn rf-accent', 'Next Lesson →');
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', () => {
        curPos++;
        selectCurrentPuzzle();
        emit('course_puzzle_select', { chapter: curChapter, puzzle: chapterPuzzles[curPos] });
        renderUI();
      });
      actions.append(nextBtn);
    }

    if (pHint || pLine0) {
      const hintBtn = h('button', 'rf-sbtn', showHint ? 'Hide Hint' : '💡 Hint');
      hintBtn.type = 'button';
      hintBtn.addEventListener('click', () => {
        showHint = !showHint;
        if (showHint) emit('course_hint', { chapter: curChapter, puzzle: pIdx });
        renderUI();
      });
      actions.append(hintBtn);
    }

    const clrBtn = h('button', 'rf-sbtn', 'Clear');
    clrBtn.type = 'button';
    clrBtn.addEventListener('click', () => {
      cx.prog_clear();
      lastCheckMsg = '';
      lastCheckOk = false;
      renderUI();
    });
    actions.append(clrBtn);

    const fullLink = h('a', 'rf-sbtn mt-cfull', 'Full Bench ↗');
    fullLink.href = `index.html?v=20261215.37#p=${pIdx}&return=${encodeURIComponent('refresh.html')}`;
    actions.append(fullLink);

    bodyEl.appendChild(actions);
  }

  async function openChapter(ch, startPuzzle = -1) {
    if (!modal) return;
    curChapter = Math.max(0, Math.min(9, ch | 0));
    if (onVisibilityChange) onVisibilityChange(true); else modal.hidden = false;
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
