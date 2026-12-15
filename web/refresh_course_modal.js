// BURNOUT: In-Game Course Modal inside Refresh (Issue #74 Addendum).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Reuses web/core.wasm C puzzle data directly (zero copies, zero innerHTML, strict CSP).
import { loadCore } from './core.js?v=20261215.34';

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

function saveDoneChapter(ch, puzzleIds) {
  try {
    const chSet = loadDoneChapters();
    chSet.add(ch);
    localStorage.setItem(CHAPTERS_DONE_KEY, JSON.stringify(Array.from(chSet)));
    const rawP = localStorage.getItem(LEARNED_PUZ_KEY);
    const parsedP = rawP ? JSON.parse(rawP) : [];
    const pSet = new Set(Array.isArray(parsedP) ? parsedP : []);
    for (const p of puzzleIds) pSet.add(p);
    localStorage.setItem(LEARNED_PUZ_KEY, JSON.stringify(Array.from(pSet)));
  } catch {}
}

export function createCourseModal({ rfEx, onChapterCompleted }) {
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
  let solvedInModal = new Set();
  let lastRunNote = '';

  async function ensureCore() {
    if (core) return core;
    core = await loadCore('./core.wasm?v=20261215.34');
    if (core && core.ex && typeof core.ex.init === 'function') {
      core.ex.init();
    }
    return core;
  }

  function close() {
    if (modal) modal.hidden = true;
  }

  if (closeBtn) closeBtn.addEventListener('click', close);
  if (skipBtn) skipBtn.addEventListener('click', close);

  function markChapterComplete() {
    saveDoneChapter(curChapter, chapterPuzzles);
    if (rfEx && typeof rfEx.mt_w_complete_chapter === 'function') {
      rfEx.mt_w_complete_chapter(curChapter);
    }
    if (onChapterCompleted) onChapterCompleted(curChapter);
  }

  function renderPuzzle() {
    if (!core || !bodyEl || !dotsEl || !chapterPuzzles.length) return;
    const cx = core.ex;
    const pIdx = chapterPuzzles[curPos];
    cx.puzzle_select(pIdx);
    if (typeof cx.prog_load_start === 'function') cx.prog_load_start();

    if (titleEl) titleEl.textContent = CHAPTER_NAMES[curChapter] || `Chapter ${curChapter}`;

    // Progress dots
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
        lastRunNote = '';
        renderPuzzle();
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

    // Show real starter lines or hint example from core.wasm
    const codeLines = [];
    const plen = typeof cx.prog_len === 'function' ? cx.prog_len() : 0;
    for (let i = 0; i < plen; i++) {
      const lt = readCoreStr(cx, 'line_text', i);
      if (lt) codeLines.push(`${i + 1}. ${lt}`);
    }
    if (codeLines.length) {
      bodyEl.append(h('pre', 'rf-preview mono mt-course-code', codeLines.join('\n')));
    } else if (pHint) {
      bodyEl.append(h('div', 'mt-course-hint mono', `Example: ${pHint}`));
    }

    const statusMsg = isSolved
      ? (lastRunNote || '✅ Example verified in core.wasm! Ready for the next lesson.')
      : 'Click "▶ Run Example" below to verify this lesson in core.wasm, or open it in the Full Bench.';
    bodyEl.append(h('div', 'mt-course-status mono' + (isSolved ? ' is-ok' : ''), statusMsg));

    const actions = h('div', 'mt-course-actions');
    const btnLabel = isSolved
      ? (curPos + 1 < chapterPuzzles.length ? 'Next Lesson →' : 'Finish Chapter ✓')
      : '▶ Run Example';
    const runBtn = h('button', 'rf-btn rf-primary', btnLabel);
    runBtn.type = 'button';
    runBtn.addEventListener('click', () => {
      if (!isSolved) {
        if (typeof cx.check === 'function') cx.check();
        const chkMsg = readCoreStr(cx, 'check_msg');
        lastRunNote = chkMsg
          ? `✅ Verified (${pTitle}): ${chkMsg}`
          : `✅ Lesson "${pTitle}" checked in core.wasm!`;
        solvedInModal.add(pIdx);
        if (solvedInModal.size >= Math.min(3, chapterPuzzles.length) || curPos === chapterPuzzles.length - 1) {
          markChapterComplete();
        }
        renderPuzzle();
      } else if (curPos + 1 < chapterPuzzles.length) {
        curPos++;
        lastRunNote = '';
        renderPuzzle();
      } else {
        markChapterComplete();
        close();
      }
    });

    const fullLink = h('a', 'rf-btn', 'Open in Full Bench ↗');
    fullLink.href = `index.html?v=20261215.34#p=${pIdx}&return=${encodeURIComponent('refresh.html')}`;
    actions.append(runBtn, fullLink);
    bodyEl.appendChild(actions);
  }

  async function openChapter(ch, startPuzzle = -1) {
    if (!modal) return;
    curChapter = Math.max(0, Math.min(9, ch | 0));
    lastRunNote = '';
    modal.hidden = false;
    if (bodyEl) bodyEl.replaceChildren(h('div', 'mt-fb-hint', 'Loading C course module…'));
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
    renderPuzzle();
  }

  return {
    openChapter,
    close,
    getChapterName: (ch) => CHAPTER_NAMES[ch] || `Chapter ${ch}`,
  };
}
