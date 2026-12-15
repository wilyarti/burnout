// BURNOUT: Refresh — DRAM refresh control-loop mining game (Issue #30).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { loadCore } from './core.js?v=20261215.5';
import { drawRobot } from './world.js?v=20261215.5';

const OPS = ['li', 'addi', 'add', 'sub', 'lw', 'sw', 'beq', 'bne', 'blt', 'bge', 'jal', 'j'];
const REGS = [
  { id: 0, name: 'x0' }, { id: 5, name: 't0' }, { id: 6, name: 't1' },
  { id: 7, name: 't2' }, { id: 28, name: 't3' }, { id: 3, name: 'gp' },
  { id: 10, name: 'a0' }, { id: 1, name: 'ra' },
];
const REG_NAME = Object.fromEntries(REGS.map((r) => [r.id, r.name]));

const LESSONS = [
  {
    title: '1 · Straight line',
    goal: 'Mine all 4 ore bits before they fade back to 0. Real memory chips leak too — a controller rewrites every bit (DRAM refresh).',
    hint: 'Load East (li t0, 1), then repeat Mine (sw x0, 4(gp)) and Move (sw t0, 0(gp)) across all 4 cells.',
  },
  {
    title: '2 · Counted loop',
    goal: 'Light all 6 bits in 6 instructions using a countdown register and bne.',
    hint: 'Set li t0, 1 and li t2, 6. Loop: Mine, Move, addi t2, t2, -1, then bne t2, x0, -12.',
  },
  {
    title: '3 · Sense + if',
    goal: '3 bits are already lit! Use SENSE (8(gp)) to skip lit cells and finish with ≥ 100 power.',
    hint: 'Inside your loop: lw t1, 8(gp), then bne t1, x0, 8 to jump over sw x0, 4(gp) when alive.',
  },
  {
    title: '4 · Refresh loop',
    goal: 'Keep all 4 leaking bits alive for 48 ticks! Turn at both ends so the loop runs forever.',
    hint: 'Use li t3, 4 and sub t0, t3, t0 to flip direction (1 ↔ 3) at each end, then j -28 back to li t2, 3.',
  },
  {
    title: '5 · Power tuning',
    goal: 'Sustain all 5 bits for 60 ticks and finish with ≥ 200 power. Beat par for 3 stars!',
    hint: 'Same ping-pong refresh loop with li t2, 4 (4 moves across 5 cells) keeps every bit glowing and power climbing.',
  },
];

const PRESETS = [
  { label: 'Mine',      op: 5, rd: 0, rs1: 3, rs2: 0, imm: 4 },
  { label: 'Move t0',   op: 5, rd: 0, rs1: 3, rs2: 5, imm: 0 },
  { label: 'Sense→t1',  op: 4, rd: 6, rs1: 3, rs2: 0, imm: 8 },
  { label: 'li t0, 1',  op: 0, rd: 5, rs1: 0, rs2: 0, imm: 1 },
  { label: 't2 -= 1',   op: 1, rd: 7, rs1: 7, rs2: 0, imm: -1 },
  { label: 'bne -12',   op: 7, rd: 0, rs1: 7, rs2: 0, imm: -12 },
  { label: 'Flip dir',  op: 3, rd: 5, rs1: 28, rs2: 5, imm: 0 },
  { label: 'j -28',     op: 11, rd: 0, rs1: 0, rs2: 0, imm: -28 },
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
let mode = 'do';
let running = false;
let fast = false;
let rafId = 0;
let lastStepAt = 0;
let showDetails = false;
let hintOpen = false;
let fsTried = false;
const doneLevels = new Set();

/* Sheet editor state */
let editIdx = -1; /* -1 = append new */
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
    showBanner('Add at least one instruction (+ Op) or tap Watch to see a working loop.', false);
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
  const interval = fast ? 75 : 260;
  if (!lastStepAt || ts - lastStepAt >= interval) {
    lastStepAt = ts;
    const st = ex.rf_step();
    renderAll();
    if (st !== 0) {
      stopRun();
      handleStopStatus(st);
      return;
    }
  }
  rafId = requestAnimationFrame(runLoop);
}

function handleStopStatus(st) {
  const lv = ex.rf_level();
  if (st === 1) {
    doneLevels.add(lv);
    const len = ex.rf_prog_len(), par = ex.rf_par();
    const stars = len <= par ? '★★★' : len <= par + 2 ? '★★☆' : '★☆☆';
    const nextTxt = lv + 1 < LESSONS.length ? ' Tap the next lesson above!' : ' All 5 lessons cleared!';
    showBanner(`${stars} Refresh stable! ${len} instrs (par ${par}), power ${ex.rf_power()}.${nextTxt}`, true);
    renderLevels();
  } else if (st === 3) {
    showBanner('Power reached 0 — paused (no fail!). Try mining fewer lit bits with SENSE or looping faster.', false);
  } else if (st === 2) {
    showBanner('Program reached the end. Add a branch (bne / j) or more moves, then tap Reset & Run.', false);
  }
}

function showBanner(msg, isWin) {
  const b = $('rf-banner');
  b.textContent = msg;
  b.className = 'rf-banner' + (isWin ? ' is-win' : '');
  b.hidden = !msg;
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
      stopRun();
      hintOpen = false;
      mode = 'do';
      syncModePills();
      ex.rf_init(i);
      showBanner('', false);
      renderAll();
    });
    wrap.append(btn);
  }
}

function syncModePills() {
  for (const btn of $('rf-modes').querySelectorAll('button')) {
    btn.classList.toggle('is-on', btn.dataset.mode === mode);
  }
}

function renderCanvas() {
  const canvas = $('rf-canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(280, Math.round(rect.width));
  const ch = Math.max(100, Math.round(rect.height));
  if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cw, ch);

  const w = ex.rf_w(), decay = Math.max(1, ex.rf_decay());
  const pad = 12;
  const gap = 8;
  const cellW = Math.min(72, Math.floor((cw - pad * 2 - gap * (w - 1)) / w));
  const cellH = 68;
  const startX = Math.floor((cw - (cellW * w + gap * (w - 1))) / 2);
  const cellY = ch - cellH - 10;

  /* Soft circuit rail behind cells */
  ctx.strokeStyle = '#E8DEC9';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(startX + cellW / 2, cellY + cellH / 2);
  ctx.lineTo(startX + (w - 1) * (cellW + gap) + cellW / 2, cellY + cellH / 2);
  ctx.stroke();

  for (let x = 0; x < w; x++) {
    const ttl = ex.rf_cell_ttl(x);
    const frac = Math.min(1, ttl / decay);
    const cx = startX + x * (cellW + gap);

    /* Cell card */
    ctx.fillStyle = ttl > 0
      ? (frac > 0.35 ? '#DCFCE7' : '#FEF3C7')
      : '#F6EFE5';
    ctx.strokeStyle = ttl > 0
      ? (frac > 0.35 ? '#16A34A' : '#D97706')
      : '#D8CEBC';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx, cellY, cellW, cellH, 12);
    ctx.fill();
    ctx.stroke();

    /* Bit value (1 / 0) */
    ctx.fillStyle = ttl > 0 ? '#14532D' : '#8A94A6';
    ctx.font = '700 22px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ttl > 0 ? '1' : '0', cx + cellW / 2, cellY + 30);

    /* Decay bar */
    const barW = cellW - 14;
    ctx.fillStyle = '#E5DDD0';
    ctx.fillRect(cx + 7, cellY + 42, barW, 6);
    if (ttl > 0) {
      ctx.fillStyle = frac > 0.35 ? '#22C55E' : '#F59E0B';
      ctx.fillRect(cx + 7, cellY + 42, Math.round(barW * frac), 6);
    }

    /* Remaining ticks label */
    ctx.fillStyle = '#6A7689';
    ctx.font = '600 10px ui-monospace, Menlo, monospace';
    ctx.fillText(ttl > 0 ? `${ttl}t` : 'faded', cx + cellW / 2, cellY + 61);
  }

  /* Drone sprite above current cell */
  const dx = ex.rf_drone_x();
  const droneCx = startX + dx * (cellW + gap) + cellW / 2;
  const droneCy = Math.max(22, cellY - 16);
  const dir = ex.rf_drone_dir();
  const mood = ex.rf_status() === 1 ? 'happy' : ex.rf_status() === 3 ? 'sad' : 'idle';
  drawRobot(ctx, droneCx, droneCy, 0.58, mood, ex.rf_ticks() * 0.25, 'soft');

  /* Direction badge next to drone */
  ctx.fillStyle = '#3B82F6';
  ctx.font = '700 11px sans-serif';
  ctx.textAlign = 'center';
  const arrow = dir === 0 ? '↑' : dir === 1 ? '→' : dir === 2 ? '↓' : '←';
  ctx.fillText(arrow, droneCx + 22, droneCy + 4);

  ctx.restore();
}

function renderHud() {
  const lv = ex.rf_level();
  const w = ex.rf_w(), hCells = ex.rf_h();
  const alive = ex.rf_alive(), total = w * hCells;
  $('rf-power').textContent = String(ex.rf_power());
  const net = ex.rf_net_last();
  const netEl = $('rf-net');
  netEl.textContent = ex.rf_ticks() ? (net >= 0 ? `+${net}/t` : `${net}/t`) : '';
  netEl.className = 'mono ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : '');
  $('rf-alive').textContent = `${alive}/${total}`;
  const gt = ex.rf_goal_ticks();
  $('rf-tick').textContent = gt ? `${ex.rf_sustain()}/${gt}` : String(ex.rf_ticks());
  $('rf-par').textContent = `${ex.rf_prog_len()}/${ex.rf_par()}`;
  $('rf-goal').textContent = LESSONS[lv].title + ' — ' + LESSONS[lv].goal;

  if (showDetails) {
    const regsEl = $('rf-regs');
    regsEl.textContent = [5, 6, 7, 28, 10, 1]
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
    list.append(h('li', 'rf-empty', 'Tap "+ Op" to add your first RV32I instruction, or tap "Watch" / "Copy".'));
    return;
  }

  for (let i = 0; i < n; i++) {
    const li = h('li', 'rf-row' + (i === pcIdx ? ' is-pc' : ''));
    const pc = h('span', 'rf-pc-num mono', String(i * 4).padStart(2, '0'));
    const asm = h('span', 'rf-asm mono', core.s('rf_fmt_instr', i));
    li.append(pc, asm);
    if (showDetails) {
      const hex = '0x' + (ex.rf_word(i) >>> 0).toString(16).padStart(8, '0');
      li.append(h('span', 'rf-hex mono', hex));
    }
    li.addEventListener('click', () => {
      tryFullscreenOnce();
      stopRun();
      openSheet(i);
    });
    list.append(li);
  }

  /* Copy mode: show ghost rows for remaining reference instructions */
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
        /* Load solution up to i+1 by copying the i-th reference instruction via temp load?
           Better: read fields from reference solution via a tiny helper in JS? Wait: we can insert it directly! */
        copySolStep(lv, i);
      });
      list.append(li);
    }
  }
}

/* Copy-mode helper: insert the exact i-th reference instruction into the user's program */
function copySolStep(lv, idx) {
  /* Snapshot current program, read target from sol, restore + append */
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

function renderAll() {
  renderLevels();
  renderHud();
  renderCanvas();
  renderProgram();
}

/* --- Tap-only instruction editor bottom sheet --- */
function opFields(op) {
  if (op === 0) return ['rd', 'imm'];              /* li */
  if (op === 1) return ['rd', 'rs1', 'imm'];       /* addi */
  if (op === 2 || op === 3) return ['rd', 'rs1', 'rs2']; /* add, sub */
  if (op === 4) return ['rd', 'rs1', 'imm'];       /* lw */
  if (op === 5) return ['rs2', 'rs1', 'imm'];      /* sw */
  if (op >= 6 && op <= 9) return ['rs1', 'rs2', 'imm']; /* beq/bne/blt/bge */
  if (op === 10) return ['rd', 'imm'];             /* jal */
  return ['imm'];                                  /* j */
}

function cycleReg(cur, delta) {
  const idx = Math.max(0, REGS.findIndex((r) => r.id === cur));
  return REGS[(idx + delta + REGS.length) % REGS.length].id;
}

function fmtDraft() {
  const rn = (r) => REG_NAME[r] || ('x' + r);
  const d = draft;
  switch (d.op) {
    case 0:  return `li ${rn(d.rd)}, ${d.imm}  (addi ${rn(d.rd)}, x0, ${d.imm})`;
    case 1:  return `addi ${rn(d.rd)}, ${rn(d.rs1)}, ${d.imm}`;
    case 2:  return `add ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
    case 3:  return `sub ${rn(d.rd)}, ${rn(d.rs1)}, ${rn(d.rs2)}`;
    case 4:  return `lw ${rn(d.rd)}, ${d.imm}(${rn(d.rs1)})`;
    case 5:  return `sw ${rn(d.rs2)}, ${d.imm}(${rn(d.rs1)})`;
    case 6:  return `beq ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 7:  return `bne ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 8:  return `blt ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 9:  return `bge ${rn(d.rs1)}, ${rn(d.rs2)}, ${d.imm}`;
    case 10: return `jal ${rn(d.rd)}, ${d.imm}`;
    default: return `j ${d.imm}  (jal x0, ${d.imm})`;
  }
}

function renderSheet() {
  $('rf-sheet-title').textContent = editIdx < 0 ? 'Add instruction' : `Edit line ${editIdx * 4}`;
  $('rf-sheet-save').textContent = editIdx < 0 ? 'Insert' : 'Save';
  $('rf-sheet-del').hidden = editIdx < 0;

  const pWrap = $('rf-presets');
  pWrap.replaceChildren();
  for (const p of PRESETS) {
    const b = h('button', 'rf-chip is-preset', p.label);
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
      if (idx === 4 || idx === 5) draft.rs1 = 3; /* gp */
      renderSheet();
    });
    oWrap.append(b);
  });

  const fWrap = $('rf-fields');
  fWrap.replaceChildren();
  for (const key of opFields(draft.op)) {
    const row = h('div', 'rf-field');
    const lbl = key === 'imm' ? (draft.op >= 6 ? 'offset' : (draft.op === 4 || draft.op === 5 ? 'mmio' : 'imm')) : key;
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
      st.insertBefore(h('strong', 'mono', String(draft.imm)), st.children[2]);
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
  core = await loadCore('./refresh.wasm?v=20261215.5');
  ex = core.ex;
  ex.rf_init(0);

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
        showBanner('Watching reference solution — tap Pause anytime, or switch to Copy/Do.', false);
        renderAll();
        startRun();
      } else {
        showBanner(mode === 'copy' ? 'Copy mode: tap any dashed line below to insert it.' : '', false);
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
  renderAll();
}

boot().catch((err) => {
  showBanner('Failed to load Refresh core: ' + err.message, false);
});
