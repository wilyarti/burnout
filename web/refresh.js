// BURNOUT: Refresh — DRAM refresh control-loop mining game (Issues #30 & #33).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { loadCore } from './core.js?v=20261215.6';
import { drawRobot } from './world.js?v=20261215.6';

const OPS = ['li', 'addi', 'add', 'sub', 'lw', 'sw', 'beq', 'bne', 'blt', 'bge', 'jal', 'j'];
const DIRS = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
const MMIO_SLOTS = { 0: 'MOVE', 4: 'MINE', 8: 'SENSE', 12: 'TICKS', 16: 'POSX' };
const REGS = [
  { id: 0, name: 'x0' }, { id: 5, name: 't0' }, { id: 6, name: 't1' },
  { id: 7, name: 't2' }, { id: 28, name: 't3' }, { id: 3, name: 'gp' },
  { id: 10, name: 'a0' }, { id: 1, name: 'ra' },
];
const REG_NAME = Object.fromEntries(REGS.map((r) => [r.id, r.name]));

const LESSONS = [
  {
    title: '1 · Row of 8 (straight line)',
    goal: 'Mine all 8 ore bits on row 0 before they leak back to 0. Real memory chips leak too — that is DRAM refresh.',
    hint: 'Load li t0, EAST, then repeat sw x0, MINE(gp) and sw t0, MOVE(gp) across row 0.',
  },
  {
    title: '2 · Counted loop',
    goal: 'Light all 8 bits on row 0 in just 6 instructions using a countdown register and bne.',
    hint: 'li t0, EAST · li t2, 8 · loop: sw x0, MINE(gp) · sw t0, MOVE(gp) · addi t2, t2, -1 · bne t2, x0, -12.',
  },
  {
    title: '3 · Sense + if',
    goal: '4 bits are already lit! Read SENSE(gp) to skip lit bits and finish with ≥ 190 power.',
    hint: 'lw t1, SENSE(gp), then bne t1, x0, 8 to jump over sw x0, MINE(gp) when the bit is already 1.',
  },
  {
    title: '4 · 8×8 Torus refresh loop',
    goal: 'Keep all 64 leaking bits alive! Inner loop wraps EAST across 8 columns; outer step moves SOUTH.',
    hint: 'li t0, EAST · li t1, SOUTH · outer: li t2, 8 · inner: MINE, MOVE t0, addi t2,-1, bne -12 · MOVE t1 · j -24.',
  },
  {
    title: '5 · Power tuning (8×8)',
    goal: 'Sustain all 64 bits for 120 ticks and reach ≥ 200 power! Unroll 2 mines per loop to save ticks.',
    hint: 'Set li t2, 4 and put two (MINE, MOVE t0) pairs inside the inner loop (bne -20, j -32).',
  },
];

const PRESETS = [
  { label: 'sw MINE',    op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 },
  { label: 'sw MOVE t0', op: 5, rd: 0, rs1: 3, rs2: 5, imm: 0 },
  { label: 'sw MOVE t1', op: 5, rd: 0, rs1: 3, rs2: 6, imm: 0 },
  { label: 'lw SENSE',   op: 4, rd: 6, rs1: 3, rs2: 0, imm: 8 },
  { label: 'li EAST',    op: 0, rd: 5, rs1: 0, rs2: 0, imm: 1 },
  { label: 'li SOUTH',   op: 0, rd: 6, rs1: 0, rs2: 0, imm: 2 },
  { label: 't2 -= 1',    op: 1, rd: 7, rs1: 7, rs2: 0, imm: -1 },
  { label: 'bne -12',    op: 7, rd: 0, rs1: 7, rs2: 0, imm: -12 },
  { label: 'j -24',      op: 11, rd: 0, rs1: 0, rs2: 0, imm: -24 },
];

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

let core = null;
let ex = null;
let mode = 'watch';
let running = false;
let fast = false;
let rafId = 0;
let lastStepAt = 0;
let showDetails = false;
let hintOpen = false;
let fsTried = false;
let wrapAnim = null; /* { dir, startTs } for brief torus wrap slide */
const doneLevels = new Set();

let editIdx = -1;
let draft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };

function tryFullscreenOnce() {
  if (fsTried) return;
  fsTried = true;
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen) return;
  el.requestFullscreen().catch(() => {});
}

function toggleFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement) {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
  } else if (el.requestFullscreen) {
    el.requestFullscreen().catch(() => {});
  }
}

function stopRun() {
  running = false;
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  $('rf-run').textContent = '▶ Run';
}

function startRun() {
  if (ex.rf_prog_len() === 0) {
    showBanner('Tap "+ Op" to add instructions, or tap Watch / Copy.', false);
    return;
  }
  if (ex.rf_status() !== 0) ex.rf_reset();
  running = true;
  lastStepAt = 0;
  $('rf-run').textContent = '⏸ Pause';
  rafId = requestAnimationFrame(runLoop);
}

function runLoop(ts) {
  if (!running) { rafId = 0; return; }
  const lv = ex.rf_level();
  const baseMs = lv >= 3 ? (mode === 'watch' ? 110 : 75) : (mode === 'watch' ? 420 : 220);
  const interval = fast ? Math.max(18, Math.floor(baseMs / 4)) : baseMs;
  if (!lastStepAt || ts - lastStepAt >= interval) {
    lastStepAt = ts;
    const st = ex.rf_step();
    const wdir = ex.rf_last_wrap();
    if (wdir) wrapAnim = { dir: wdir, startTs: ts };
    renderAll(ts);
    if (st !== 0) {
      stopRun();
      handleStopStatus(st);
      return;
    }
  } else if (wrapAnim) {
    renderCanvas(ts);
  }
  rafId = requestAnimationFrame(runLoop);
}

function handleStopStatus(st) {
  const lv = ex.rf_level();
  if (st === 1) {
    if (mode === 'watch') {
      showBanner('Watch complete! Tap "Copy" to build it with guided slots, or "Do" to try from scratch.', true);
      return;
    }
    doneLevels.add(lv);
    const len = ex.rf_prog_len(), par = ex.rf_par();
    const stars = len <= par ? '★★★' : len <= par + 2 ? '★★☆' : '★☆☆';
    const nextTxt = lv + 1 < LESSONS.length ? ' Tap the next lesson above!' : ' All 5 lessons cleared!';
    showBanner(`${stars} Refresh stable! ${len} instrs (par ${par}), power ${ex.rf_power()}.${nextTxt}`, true);
    renderLevels();
  } else if (st === 3) {
    showBanner('Power reached 0 — paused (never fail!). Try skipping lit bits with SENSE or tightening the loop.', false);
  } else if (st === 2) {
    showBanner('Program reached the end. Add a loop branch (bne / j) or more moves, then tap Reset & Run.', false);
  }
}

function showBanner(msg, isWin) {
  const b = $('rf-banner');
  b.textContent = msg;
  b.className = 'rf-banner' + (isWin ? ' is-win' : '');
  b.hidden = !msg;
}

function enterLevel(idx) {
  stopRun();
  hintOpen = false;
  wrapAnim = null;
  /* Issue #33: every new level opens on Watch automatically with step-by-step plain-words caption */
  mode = 'watch';
  syncModePills();
  ex.rf_load_sol(idx);
  showBanner('Watching Lesson ' + (idx + 1) + ' — tap Copy or Do anytime to build your own.', false);
  renderAll();
  startRun();
}

function renderLevels() {
  const wrap = $('rf-levels');
  wrap.replaceChildren();
  const cur = ex.rf_level();
  for (let i = 0; i < LESSONS.length; i++) {
    const btn = h('button', 'rf-lvl-btn' + (i === cur ? ' is-on' : '') + (doneLevels.has(i) ? ' is-done' : ''), String(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-label', LESSONS[i].title);
    btn.addEventListener('click', () => {
      tryFullscreenOnce();
      enterLevel(i);
    });
    wrap.append(btn);
  }
}

function syncModePills() {
  for (const btn of $('rf-modes').querySelectorAll('button')) {
    btn.classList.toggle('is-on', btn.dataset.mode === mode);
  }
}

function renderCanvas(nowTs = performance.now()) {
  const canvas = $('rf-canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(296, Math.round(rect.width));
  const ch = Math.max(260, Math.round(rect.height));
  if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cw, ch);

  const w = ex.rf_w(), hh = ex.rf_h(), decay = Math.max(1, ex.rf_decay());
  const gap = 2;
  const pad = 4;
  const cellW = Math.max(36, Math.floor((cw - pad * 2 - gap * (w - 1)) / w));
  const cellH = Math.max(30, Math.floor((ch - pad * 2 - gap * (hh - 1)) / hh));
  const gridW = cellW * w + gap * (w - 1);
  const gridH = cellH * hh + gap * (hh - 1);
  const startX = Math.floor((cw - gridW) / 2);
  const startY = Math.floor((ch - gridH) / 2);
  const gCells = ex.rf_goal_cells();

  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const ttl = ex.rf_cell_ttl(idx);
      const frac = Math.min(1, ttl / decay);
      const cx = startX + x * (cellW + gap);
      const cy = startY + y * (cellH + gap);
      const inFocus = (gCells <= 8) ? (y === 0) : true;

      ctx.fillStyle = ttl > 0
        ? (frac > 0.35 ? '#BBF7D0' : '#FDE68A')
        : (inFocus ? '#F6EFE5' : '#FAF5EE');
      ctx.strokeStyle = ttl > 0
        ? (frac > 0.35 ? '#16A34A' : '#D97706')
        : (inFocus ? '#D8CEBC' : '#EFE7DB');
      ctx.lineWidth = inFocus ? 1.5 : 1;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cellW, cellH, 6);
      ctx.fill();
      ctx.stroke();

      /* Decay fill bar at bottom of cell */
      if (ttl > 0) {
        const bw = Math.max(2, Math.round((cellW - 6) * frac));
        ctx.fillStyle = frac > 0.35 ? '#16A34A' : '#D97706';
        ctx.fillRect(cx + 3, cy + cellH - 5, bw, 3);
      }

      /* Bit value */
      ctx.fillStyle = ttl > 0 ? '#14532D' : (inFocus ? '#8A94A6' : '#C5BDB0');
      ctx.font = '700 13px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ttl > 0 ? '1' : '0', cx + cellW / 2, cy + Math.floor(cellH * 0.62));
    }
  }

  /* Drone position + optional brief torus wrap-around slide animation */
  const dx = ex.rf_drone_x(), dy = ex.rf_drone_y();
  let droneCx = startX + dx * (cellW + gap) + cellW / 2;
  let droneCy = startY + dy * (cellH + gap) + cellH / 2;

  if (wrapAnim) {
    const t = (nowTs - wrapAnim.startTs) / 140;
    if (t >= 1) {
      wrapAnim = null;
    } else {
      const off = (1 - t) * cellW * 0.75;
      if (wrapAnim.dir === 2) droneCx -= off;      /* wrapped EAST -> enters from left */
      else if (wrapAnim.dir === 4) droneCx += off; /* wrapped WEST -> enters from right */
      else if (wrapAnim.dir === 3) droneCy -= off; /* wrapped SOUTH -> enters from top */
      else if (wrapAnim.dir === 1) droneCy += off; /* wrapped NORTH -> enters from bottom */
    }
  }

  const mood = ex.rf_status() === 1 ? 'happy' : ex.rf_status() === 3 ? 'sad' : 'idle';
  drawRobot(ctx, droneCx, droneCy - 2, 0.34, mood, ex.rf_ticks() * 0.25, 'soft');
  ctx.restore();
}

function renderHud() {
  const lv = ex.rf_level();
  const alive = ex.rf_alive(), gCells = ex.rf_goal_cells();
  $('rf-power').textContent = String(ex.rf_power());
  const net = ex.rf_net_last();
  const netEl = $('rf-net');
  netEl.textContent = ex.rf_ticks() ? (net >= 0 ? `+${net}/t` : `${net}/t`) : '';
  netEl.className = 'mono ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : '');
  $('rf-alive').textContent = `${alive}/${gCells}`;
  const gt = ex.rf_goal_ticks();
  $('rf-tick').textContent = gt ? `${ex.rf_sustain()}/${gt}` : String(ex.rf_ticks());
  $('rf-par').textContent = `${ex.rf_prog_len()}/${ex.rf_par()}`;

  const pcIdx = ex.rf_pc() >> 2;
  const n = ex.rf_prog_len();
  const capEl = $('rf-caption');
  if (n > 0 && pcIdx < n) {
    capEl.textContent = core.s('rf_fmt_caption', pcIdx);
  } else {
    capEl.textContent = LESSONS[lv].title + ' — ' + LESSONS[lv].goal;
  }

  if (showDetails) {
    $('rf-regs').textContent = [5, 6, 7, 28, 10, 1]
      .map((r) => `${REG_NAME[r]}=${ex.rf_reg(r)}`)
      .join('  ');
  }
}

function renderProgram() {
  const list = $('rf-prog');
  list.replaceChildren();
  const n = ex.rf_prog_len();
  const pcIdx = ex.rf_pc() >> 2;
  const lv = ex.rf_level();

  if (n === 0 && mode !== 'copy') {
    list.append(h('li', 'rf-empty', 'Tap "+ Op" to add your first RV32I instruction, or tap Watch / Copy.'));
    return;
  }

  for (let i = 0; i < n; i++) {
    const li = h('li', 'rf-row' + (i === pcIdx ? ' is-pc' : ''));
    const pc = h('span', 'rf-pc-num mono', String(i * 4).padStart(2, '0'));
    const asm = h('span', 'rf-asm mono', core.s('rf_fmt_instr', i, showDetails ? 1 : 0));
    li.append(pc, asm);
    if (showDetails) {
      const hex = '0x' + (ex.rf_word(i) >>> 0).toString(16).padStart(8, '0');
      li.append(h('span', 'rf-hex mono', hex));
    }
    li.addEventListener('click', () => {
      tryFullscreenOnce();
      stopRun();
      if (mode === 'watch') { mode = 'do'; syncModePills(); }
      openSheet(i);
    });
    list.append(li);
  }

  if (mode === 'copy') {
    const solN = ex.rf_sol_count(lv);
    for (let i = n; i < solN; i++) {
      const li = h('li', 'rf-row is-ghost');
      li.append(
        h('span', 'rf-pc-num mono', '+'),
        h('span', 'rf-asm mono', core.s('rf_fmt_sol', lv, i))
      );
      li.addEventListener('click', () => {
        tryFullscreenOnce();
        stopRun();
        copySolStep(lv, i);
      });
      list.append(li);
    }
  }
}

function copySolStep(lv, idx) {
  const n = ex.rf_prog_len();
  const saved = [];
  for (let i = 0; i < n; i++) {
    saved.push([ex.rf_instr_op(i), ex.rf_instr_rd(i), ex.rf_instr_rs1(i), ex.rf_instr_rs2(i), ex.rf_instr_imm(i)]);
  }
  ex.rf_load_sol(lv);
  const target = [ex.rf_instr_op(idx), ex.rf_instr_rd(idx), ex.rf_instr_rs1(idx), ex.rf_instr_rs2(idx), ex.rf_instr_imm(idx)];
  ex.rf_clear();
  for (const ins of saved) ex.rf_insert(ex.rf_prog_len(), ...ins);
  ex.rf_insert(ex.rf_prog_len(), ...target);
  ex.rf_reset();
  renderAll();
}

function renderAll(nowTs) {
  renderLevels();
  renderHud();
  renderCanvas(nowTs);
  renderProgram();
}

/* --- Tap-only instruction editor bottom sheet --- */
function opFields(op) {
  if (op === 0) return ['rd', 'imm'];
  if (op === 1) return ['rd', 'rs1', 'imm'];
  if (op === 2 || op === 3) return ['rd', 'rs1', 'rs2'];
  if (op === 4) return ['rd', 'rs1', 'imm'];
  if (op === 5) return ['rs2', 'rs1', 'imm'];
  if (op >= 6 && op <= 9) return ['rs1', 'rs2', 'imm'];
  if (op === 10) return ['rd', 'imm'];
  return ['imm'];
}

function cycleReg(cur, delta) {
  const idx = Math.max(0, REGS.findIndex((r) => r.id === cur));
  return REGS[(idx + delta + REGS.length) % REGS.length].id;
}

function slotLabel(off, isStore) {
  if (off === 12 && isStore) return 'TURN';
  return MMIO_SLOTS[off] || String(off);
}

function fmtDraft() {
  const rn = (r) => REG_NAME[r] || ('x' + r);
  const d = draft;
  switch (d.op) {
    case 0: {
      const val = ((d.rd === 5 || d.rd === 6) && d.imm >= 0 && d.imm <= 3) ? DIRS[d.imm] : String(d.imm);
      return `li ${rn(d.rd)}, ${val}  # addi ${rn(d.rd)}, x0, ${d.imm}`;
    }
    case 1:  return `addi ${rn(d.rd)}, ${rn(d.rs1)}, ${d.imm}`;
    case 2:  return `add ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
    case 3:  return `sub ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
    case 4:  return `lw ${rn(d.rd)}, ${d.rs1 === 3 ? slotLabel(d.imm, false) : d.imm}(${rn(d.rs1)})`;
    case 5:  return `sw ${rn(d.rs2)}, ${d.rs1 === 3 ? slotLabel(d.imm, true) : d.imm}(${rn(d.rs1)})`;
    case 6:  return `beq ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 7:  return `bne ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 8:  return `blt ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 9:  return `bge ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 10: return `jal ${rn(d.rd)}, ${d.imm}`;
    default: return `j ${d.imm}  # jal x0, ${d.imm}`;
  }
}

function renderSheet() {
  $('rf-sheet-title').textContent = editIdx < 0 ? 'Add instruction' : `Edit line ${editIdx * 4}`;
  $('rf-sheet-save').textContent = editIdx < 0 ? 'Insert' : 'Save';
  $('rf-sheet-del').hidden = editIdx < 0;

  const pWrap = $('rf-presets');
  pWrap.replaceChildren();
  for (const p of PRESETS) {
    const b = h('button', 'rf-chip is-preset mono', p.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      draft = { op: p.op, rd: p.rd, rs1: p.rs1, rs2: p.rs2, imm: p.imm };
      renderSheet();
    });
    pWrap.append(b);
  }

  const oWrap = $('rf-ops');
  oWrap.replaceChildren();
  OPS.forEach((name, idx) => {
    const b = h('button', 'rf-chip mono' + (draft.op === idx ? ' is-on' : ''), name);
    b.type = 'button';
    b.addEventListener('click', () => {
      draft.op = idx;
      if (idx === 4 || idx === 5) draft.rs1 = 3;
      renderSheet();
    });
    oWrap.append(b);
  });

  const fWrap = $('rf-fields');
  fWrap.replaceChildren();
  for (const key of opFields(draft.op)) {
    const row = h('div', 'rf-field');
    const lbl = key === 'imm' ? (draft.op >= 6 ? 'offset' : (draft.op === 4 || draft.op === 5 ? 'slot' : 'val')) : key;
    row.append(h('span', 'rf-field-label mono', lbl));
    const st = h('div', 'rf-stepper');
    if (key === 'imm') {
      const step = draft.op >= 4 ? 4 : 1;
      for (const delta of [-step * 4, -step, step, step * 4]) {
        const b = h('button', 'rf-btn rf-pill mono', delta > 0 ? `+${delta}` : String(delta));
        b.type = 'button';
        b.addEventListener('click', () => {
          draft.imm = Math.max(-256, Math.min(256, draft.imm + delta));
          renderSheet();
        });
        st.append(b);
      }
      let displayVal = String(draft.imm);
      if ((draft.op === 4 || draft.op === 5) && draft.rs1 === 3) displayVal = slotLabel(draft.imm, draft.op === 5);
      else if (draft.op === 0 && (draft.rd === 5 || draft.rd === 6) && draft.imm >= 0 && draft.imm <= 3) displayVal = DIRS[draft.imm];
      st.insertBefore(h('strong', 'mono', displayVal), st.children[2]);
    } else {
      const prev = h('button', 'rf-btn rf-pill', '◀');
      prev.type = 'button';
      prev.addEventListener('click', () => { draft[key] = cycleReg(draft[key], -1); renderSheet(); });
      const val = h('strong', 'mono', REG_NAME[draft[key]] || ('x' + draft[key]));
      const next = h('button', 'rf-btn rf-pill', '▶');
      next.type = 'button';
      next.addEventListener('click', () => { draft[key] = cycleReg(draft[key], 1); renderSheet(); });
      st.append(prev, val, next);
    }
    row.append(st);
    fWrap.append(row);
  }
  $('rf-preview').textContent = fmtDraft();
}

function openSheet(idx) {
  editIdx = idx;
  if (idx >= 0) {
    draft = {
      op: ex.rf_instr_op(idx),
      rd: ex.rf_instr_rd(idx),
      rs1: ex.rf_instr_rs1(idx),
      rs2: ex.rf_instr_rs2(idx),
      imm: ex.rf_instr_imm(idx),
    };
  } else {
    draft = { op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 };
  }
  renderSheet();
  $('rf-sheet').hidden = false;
}

function closeSheet() { $('rf-sheet').hidden = true; }

async function boot() {
  core = await loadCore('./refresh.wasm?v=20261215.6');
  ex = core.ex;

  $('rf-fs-btn').addEventListener('click', toggleFullscreen);
  $('rf-details-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    showDetails = !showDetails;
    $('rf-details-btn').setAttribute('aria-pressed', String(showDetails));
    $('rf-details').hidden = !showDetails;
    renderAll();
  });

  for (const btn of $('rf-modes').querySelectorAll('button')) {
    btn.addEventListener('click', () => {
      tryFullscreenOnce();
      stopRun();
      mode = btn.dataset.mode;
      syncModePills();
      if (mode === 'watch') {
        ex.rf_load_sol(ex.rf_level());
        showBanner('Watching reference solution — tap Pause anytime, or switch to Copy / Do.', false);
        renderAll();
        startRun();
      } else if (mode === 'copy') {
        ex.rf_clear();
        showBanner('Copy mode: tap each dashed line below to build the loop, then tap Run.', false);
        renderAll();
      } else {
        ex.rf_clear();
        showBanner('Do mode: build your own loop with "+ Op", then tap Run!', false);
        renderAll();
      }
    });
  }

  $('rf-hint-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    hintOpen = !hintOpen;
    showBanner(hintOpen ? 'Hint: ' + LESSONS[ex.rf_level()].hint : '', false);
  });

  $('rf-add-btn').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    if (mode === 'watch') { mode = 'do'; syncModePills(); }
    openSheet(-1);
  });

  $('rf-run').addEventListener('click', () => {
    tryFullscreenOnce();
    if (running) stopRun(); else startRun();
  });

  $('rf-step').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    if (ex.rf_prog_len() === 0) {
      showBanner('Add an instruction (+ Op) first.', false);
      return;
    }
    if (ex.rf_status() !== 0) ex.rf_reset();
    const st = ex.rf_step();
    const wdir = ex.rf_last_wrap();
    if (wdir) wrapAnim = { dir: wdir, startTs: performance.now() };
    renderAll();
    if (st !== 0) handleStopStatus(st);
  });

  $('rf-fast').addEventListener('click', () => {
    tryFullscreenOnce();
    fast = !fast;
    $('rf-fast').setAttribute('aria-pressed', String(fast));
  });

  $('rf-reset').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    ex.rf_reset();
    showBanner('', false);
    renderAll();
  });

  $('rf-clear').addEventListener('click', () => {
    tryFullscreenOnce();
    stopRun();
    if (mode === 'watch') { mode = 'do'; syncModePills(); }
    ex.rf_clear();
    showBanner('', false);
    renderAll();
  });

  $('rf-sheet-close').addEventListener('click', closeSheet);
  $('rf-sheet').addEventListener('click', (e) => { if (e.target === $('rf-sheet')) closeSheet(); });
  $('rf-sheet-del').addEventListener('click', () => {
    if (editIdx >= 0) {
      ex.rf_delete(editIdx);
      ex.rf_reset();
    }
    closeSheet();
    renderAll();
  });
  $('rf-sheet-save').addEventListener('click', () => {
    const { op, rd, rs1, rs2, imm } = draft;
    if (editIdx < 0) ex.rf_insert(ex.rf_prog_len(), op, rd, rs1, rs2, imm);
    else ex.rf_set(editIdx, op, rd, rs1, rs2, imm);
    ex.rf_reset();
    closeSheet();
    renderAll();
  });

  window.addEventListener('resize', () => renderCanvas());
  /* Auto-start Lesson 1 in Watch mode per Issue #33 */
  enterLevel(0);
}

boot().catch((err) => {
  showBanner('Failed to load Refresh core: ' + err.message, false);
});
