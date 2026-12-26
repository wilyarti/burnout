// BURNOUT: Chains — Visual Linked-List Assembly Game with Candy Crush-style DDA Pointer Faults.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
import { loadCore } from './core.js?v=20261217.118';
import { drawRobot } from './world.js?v=20261215.23';
import {
  earnSharedBytes, addRobotCalm, recordMastery, recordGameSession, mountSharedStatusPill, reportCloudGameResult, reportAsmPuzzleSolved,
} from './hub_economy.js?v=20261226.302';
import {
  getCrossGameDifficulty, recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.302';

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const STAGES = [
  { name: '1 · Pointer Hop',    goal: 'Follow next (offset +4) twice and load tail val (42) into t2/x2.', hint: 'Each node is [val at +0, next at +4]. Use lw t0, 4(t0) twice, then lw t2, 0(t0).' },
  { name: '2 · Walk & Sum',     goal: 'Loop until cur == 0 (NULL) and sum every node val (50) into t2/x2.', hint: 'Check beq t0, x0, +16 at top of loop, add val to t2, advance t0 = 4(t0), jump back j -16.' },
  { name: '3 · Find Key',       goal: 'Walk the chain until val == a0 (77) and stop with cur pointing to it.', hint: 'Load val with lw t1, 0(t0), branch out when beq t1, a0, +12, else hop t0 = 4(t0).' },
  { name: '4 · Push Front',     goal: 'Link new node (a0) to old head (a1), then update head = a0.', hint: 'Store head into new->next (sw a1, 4(a0)), then mv a1, a0.' },
  { name: '5 · Unlink Corrupt', goal: 'Bypass the red corrupt node: copy cur->next into prev->next.', hint: 'Load t1 = 4(t0) (node after corrupt), then store sw t1, 4(t3) to rewire prev->next!' },
  { name: '6 · Reverse List',   goal: 'Flip every next pointer backward in-place until head points to 0x118.', hint: 'Save tmp=4(cur), write 4(cur)=prev, prev=cur, cur=tmp, repeat, then head=prev.' },
];

const PRESETS_RV = [
  { label: 'lw t0, 4(t0) [hop]',     op: 0, rd: 1, rs1: 1, rs2: 0, imm: 4 },
  { label: 'lw t1, 0(t0) [val]',     op: 0, rd: 2, rs1: 1, rs2: 0, imm: 0 },
  { label: 'lw t2, 0(t0) [acc=val]', op: 0, rd: 3, rs1: 1, rs2: 0, imm: 0 },
  { label: 'lw t1, 4(t0) [next]',    op: 0, rd: 2, rs1: 1, rs2: 0, imm: 4 },
  { label: 'lw a2, 4(t0) [save]',    op: 0, rd: 7, rs1: 1, rs2: 0, imm: 4 },
  { label: 'sw a1, 4(a0) [push]',    op: 1, rd: 0, rs1: 5, rs2: 6, imm: 4 },
  { label: 'sw t1, 4(t3) [unlink]',  op: 1, rd: 0, rs1: 4, rs2: 2, imm: 4 },
  { label: 'sw t3, 4(t0) [flip]',    op: 1, rd: 0, rs1: 1, rs2: 4, imm: 4 },
  { label: 'add t2, t2, t1',         op: 4, rd: 3, rs1: 3, rs2: 2, imm: 0 },
  { label: 'mv a1, a0 [head=new]',   op: 2, rd: 6, rs1: 5, rs2: 0, imm: 0 },
  { label: 'mv t3, t0 [prev=cur]',   op: 2, rd: 4, rs1: 1, rs2: 0, imm: 0 },
  { label: 'mv t0, a2 [cur=tmp]',    op: 2, rd: 1, rs1: 7, rs2: 0, imm: 0 },
  { label: 'mv a1, t3 [head=prev]',  op: 2, rd: 6, rs1: 4, rs2: 0, imm: 0 },
  { label: 'beq t0, x0, +16',        op: 6, rd: 0, rs1: 1, rs2: 0, imm: 16 },
  { label: 'beq t0, x0, +20',        op: 6, rd: 0, rs1: 1, rs2: 0, imm: 20 },
  { label: 'beq t0, x0, +24',        op: 6, rd: 0, rs1: 1, rs2: 0, imm: 24 },
  { label: 'beq t1, a0, +12',        op: 6, rd: 0, rs1: 2, rs2: 5, imm: 12 },
  { label: 'j -16',                  op: 8, rd: 0, rs1: 0, rs2: 0, imm: -16 },
  { label: 'j -20',                  op: 8, rd: 0, rs1: 0, rs2: 0, imm: -20 },
];

let core = null;
let ex = null;
let runTimer = 0;

function hex(a) {
  return a === 0 ? 'NULL' : '0x' + (a >>> 0).toString(16).toUpperCase();
}

function showBanner(msg, isWin) {
  const b = $('ch-banner');
  b.textContent = msg;
  b.className = 'rf-banner' + (isWin ? ' is-win' : '');
  b.hidden = !msg;
}

function stopRun() {
  if (runTimer) { clearInterval(runTimer); runTimer = 0; }
  $('ch-run').textContent = '▶ Run';
}

function renderCanvas() {
  const canvas = $('ch-canvas');
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const cw = Math.max(260, Math.round(rect.width || 320));
  const ch = Math.max(160, Math.round(rect.height || 200));
  const bw = Math.min(3840, Math.round(cw * dpr));
  const bh = Math.min(2160, Math.round(ch * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(bw / cw, bh / ch);
  ctx.fillStyle = '#05060B';
  ctx.fillRect(0, 0, cw, ch);

  const cols = 4, rows = 3;
  const padX = 12, padY = 12;
  const cardW = Math.floor((cw - padX * 2 - 12 * (cols - 1)) / cols);
  const cardH = Math.floor((ch - padY * 2 - 12 * (rows - 1)) / rows);

  const posOf = (idx) => {
    const xs = ex.ch_w_node_xs(idx), ys = ex.ch_w_node_ys(idx);
    const x = padX + xs * (cardW + 12);
    const y = padY + ys * (cardH + 12);
    return { x, y, cx: x + cardW / 2, cy: y + cardH / 2 };
  };

  const addrMap = new Map();
  for (let i = 0; i < 12; i++) {
    if (ex.ch_w_node_active(i)) addrMap.set(ex.ch_w_node_addr(i), i);
  }

  // Draw pointer arrows first
  for (let i = 0; i < 12; i++) {
    if (!ex.ch_w_node_active(i)) continue;
    const nxt = ex.ch_w_node_next(i);
    if (!nxt) continue;
    const from = posOf(i);
    const isDead = (nxt === 0xDEAD);
    ctx.save();
    if (isDead) {
      ctx.strokeStyle = '#FB7185';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(from.x + cardW - 4, from.cy);
      ctx.lineTo(from.x + cardW + 14, from.cy - 14);
      ctx.stroke();
      ctx.fillStyle = '#FB7185';
      ctx.font = '800 9px ui-monospace, monospace';
      ctx.fillText('⚡0xDEAD', from.x + cardW - 6, from.cy - 18);
    } else if (addrMap.has(nxt)) {
      const to = posOf(addrMap.get(nxt));
      const rewired = (ex.ch_w_rewire_from() === i);
      ctx.strokeStyle = rewired ? '#39FF14' : '#11E3FF';
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = rewired ? 12 : 6;
      ctx.lineWidth = rewired ? 2.8 : 2;
      const midX = (from.cx + to.cx) / 2;
      const midY = (from.cy + to.cy) / 2 - 14;
      ctx.beginPath();
      ctx.moveTo(from.cx, from.cy);
      ctx.quadraticCurveTo(midX, midY, to.cx, to.cy);
      ctx.stroke();
      // Arrowhead near target
      const ang = Math.atan2(to.cy - midY, to.cx - midX);
      const ax = to.cx - Math.cos(ang) * (cardW * 0.34);
      const ay = to.cy - Math.sin(ang) * (cardH * 0.34);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - 7 * Math.cos(ang - 0.5), ay - 7 * Math.sin(ang - 0.5));
      ctx.lineTo(ax - 7 * Math.cos(ang + 0.5), ay - 7 * Math.sin(ang + 0.5));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  const curAddr = ex.ch_w_reg(1) >>> 0;
  const headAddr = ex.ch_w_reg(6) >>> 0;

  // Draw node cards
  for (let i = 0; i < 12; i++) {
    if (!ex.ch_w_node_active(i)) continue;
    const p = posOf(i);
    const addr = ex.ch_w_node_addr(i);
    const val = ex.ch_w_node_val(i);
    const nxt = ex.ch_w_node_next(i);
    const corrupt = !!ex.ch_w_node_corrupt(i);
    const visited = !!ex.ch_w_node_visited(i);
    const isCur = (addr === curAddr);
    const isHead = (addr === headAddr);

    ctx.save();
    ctx.fillStyle = corrupt ? '#2A0C16' : (isCur ? '#0C2D3E' : (visited ? '#111A2E' : '#0D101B'));
    ctx.strokeStyle = corrupt ? '#F43F5E' : (isCur ? '#11E3FF' : (isHead ? '#FACC15' : '#334155'));
    ctx.lineWidth = (isCur || corrupt) ? 2.2 : 1.4;
    if (isCur || corrupt) {
      ctx.shadowColor = corrupt ? '#F43F5E' : '#11E3FF';
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, cardW, cardH, 9);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillStyle = isHead ? '#FACC15' : '#94A3B8';
    ctx.textAlign = 'left';
    ctx.fillText((isHead ? 'H:' : '') + hex(addr), p.x + 5, p.y + 11);

    ctx.font = '800 13px ui-monospace, monospace';
    ctx.fillStyle = corrupt ? '#FDA4AF' : '#E2E8F0';
    ctx.fillText(corrupt ? '✕ ERR' : `v:${val}`, p.x + 5, p.y + Math.floor(cardH * 0.56));

    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = nxt === 0xDEAD ? '#FB7185' : (nxt ? '#38BDF8' : '#64748B');
    ctx.fillText('→' + hex(nxt), p.x + 5, p.y + cardH - 5);

    if (isCur) {
      const mood = ex.ch_w_status() === 3 ? 'sad' : 'idle';
      drawRobot(ctx, p.x + cardW - 14, p.y + 16, 0.28, mood, ex.ch_w_ticks() * 0.4, 'neon');
    }
  }
  ctx.restore();
}

function renderAll() {
  const st = ex.ch_w_stage();
  const status = ex.ch_w_status();
  const sMeta = STAGES[st];
  $('ch-stage-title').textContent = sMeta.name;
  $('ch-goal').textContent = sMeta.goal;
  $('ch-arch-btn').textContent = ex.ch_w_arch() ? 'ARM64' : 'RV32I';
  $('ch-dda-btn').setAttribute('aria-pressed', String(!!ex.ch_w_dda()));

  $('ch-score').textContent = String(ex.ch_w_score());
  $('ch-clutch').textContent = `Clutch ${ex.ch_w_clutch_saves()}`;
  $('ch-streak').textContent = String(ex.ch_w_win_streak());
  const tens = ex.ch_w_dda_tension();
  $('ch-dda-lbl').textContent = ex.ch_w_fail_streak() > 0 ? 'Mercy' : (tens >= 70 ? 'Near-Miss!' : (tens >= 40 ? 'Heating' : 'Calm'));
  $('ch-head').textContent = hex(ex.ch_w_reg(6) >>> 0);
  $('ch-cur').textContent = 'cur ' + hex(ex.ch_w_reg(1) >>> 0);
  $('ch-acc').textContent = String(ex.ch_w_reg(3));
  $('ch-val').textContent = 'val ' + ex.ch_w_reg(2);

  const isFault = (status === 3);
  $('ch-patch-btn').hidden = !isFault;
  $('ch-add-btn').hidden = isFault;

  const stWrap = $('ch-stages');
  stWrap.replaceChildren();
  const mask = ex.ch_w_cleared_mask();
  STAGES.forEach((_, idx) => {
    const done = ((mask >> idx) & 1) !== 0;
    const b = h('button', 'rf-mini-btn' + (idx === st ? ' is-arch is-arm64' : ''), (done ? '✓' : '') + String(idx + 1));
    b.type = 'button';
    b.addEventListener('click', () => { stopRun(); ex.ch_w_load_stage(idx); showBanner('', false); renderAll(); });
    stWrap.append(b);
  });

  const list = $('ch-prog');
  list.replaceChildren();
  const n = ex.ch_w_prog_len();
  const pcIdx = ex.ch_w_pc() >> 2;
  if (n === 0) {
    list.append(h('li', 'rf-empty', 'Tap "+ Op" to build your linked-list loop, or tap "▶ Watch Sol" to see it work.'));
  } else {
    for (let i = 0; i < n; i++) {
      const li = h('li', 'rf-row' + (i === pcIdx ? ' is-pc' : ''));
      li.append(h('span', 'rf-pc-num mono', String(i * 4).padStart(2, '0')), h('span', 'rf-asm mono', core.s('ch_w_fmt_instr', i)));
      li.addEventListener('click', () => { stopRun(); ex.ch_w_delete(i); ex.ch_w_reset(); renderAll(); });
      list.append(li);
    }
  }
  renderCanvas();
}

function handleStatus(st) {
  if (st === 1) {
    stopRun();
    const sIdx = ex.ch_w_stage();
    const rewardBytes = 30 + sIdx * 10;
    const res = earnSharedBytes(rewardBytes, 'chains', {
      idempotencyKey: `chains:stage_${sIdx}`,
      clear: true,
      label: `Chains ${STAGES[sIdx].name} (+${rewardBytes} B)`,
    });
    recordMastery('memory_ptrs', 22, { gameId: 'chains', subskill: `linked_list_s${sIdx + 1}`, clear: true });
    recordMastery('control_flow', 12, { gameId: 'chains', subskill: 'ptr_loop' });
    reportAsmPuzzleSolved('chains', `stage_${sIdx}`, { stage: sIdx + 1 });
    reportCloudGameResult({ gameId: 'chains', boardKey: 'stages', score: (sIdx + 1) * 100, level: sIdx + 1, bestCombo: ex.ch_w_win_streak(), completed: true });
    recordLevelUnlock('chains', sIdx + 1, `Chains ${STAGES[sIdx].name}`);
    const fullMask = (1 << STAGES.length) - 1;
    if ((ex.ch_w_cleared_mask() & fullMask) === fullMask) {
      markGameCompleted('chains', {
        score: ex.ch_w_score(),
        level: STAGES.length,
        stage: 1,
        meta: { stages: STAGES.length, streak: ex.ch_w_win_streak() },
      });
    }
    const bTxt = res.awarded > 0 ? ` · +${res.awarded} B` : '';
    showBanner(`★ Cleared ${STAGES[sIdx].name}! (+100 pts${bTxt} · Streak ${ex.ch_w_win_streak()})`, true);
  } else if (st === 3) {
    stopRun();
    const fNode = ex.ch_w_fault_node();
    const fAddr = hex(ex.ch_w_node_addr(fNode));
    const orig = hex(ex.ch_w_fault_saved());
    showBanner(`⚡ POINTER FAULT near level-up! Node ${fAddr}->next flipped to 0xDEAD (was ${orig}). Tap 🔧 Patch Pointer for a +50 Clutch Save, or Reset for DDA Mercy!`, false);
  } else if (st === 2) {
    stopRun();
    showBanner('Program halted before completing the goal. Check your pointer offsets (+0 val, +4 next) or tap Hint.', false);
  }
}

function stepOnce() {
  if (ex.ch_w_status() === 1 || ex.ch_w_status() === 2) ex.ch_w_reset();
  const st = ex.ch_w_step();
  renderAll();
  if (st !== 0) handleStatus(st);
}

function startRun() {
  if (ex.ch_w_prog_len() === 0) { showBanner('Add instructions (+ Op) or tap ▶ Watch Sol first.', false); return; }
  if (ex.ch_w_status() === 1 || ex.ch_w_status() === 2) ex.ch_w_reset();
  stopRun();
  $('ch-run').textContent = '⏸ Pause';
  runTimer = setInterval(stepOnce, 420);
}

function openSheet() {
  const wrap = $('ch-presets');
  wrap.replaceChildren();
  for (const p of PRESETS_RV) {
    const b = h('button', 'rf-chip is-preset mono', p.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      ex.ch_w_insert(ex.ch_w_prog_len(), p.op, p.rd, p.rs1, p.rs2, p.imm);
      ex.ch_w_reset();
      $('ch-sheet').hidden = true;
      renderAll();
    });
    wrap.append(b);
  }
  $('ch-sheet').hidden = false;
}

async function boot() {
  core = await loadCore('./chains.wasm?v=20261215.23');
  ex = core.ex;
  ex.ch_w_init((Date.now() & 0xFFFFFFFF) >>> 0);
  ex.ch_w_load_sol(0); // Start with Stage 1 loaded so player can immediately Run or inspect

  $('ch-arch-btn').addEventListener('click', () => { ex.ch_w_set_arch(ex.ch_w_arch() ? 0 : 1); renderAll(); });
  $('ch-dda-btn').addEventListener('click', () => {
    ex.ch_w_set_dda(ex.ch_w_dda() ? 0 : 1);
    showBanner(ex.ch_w_dda() ? 'DDA Near-Miss Pointer Faults ON.' : 'DDA Faults OFF (pure sandbox).', false);
    renderAll();
  });
  $('ch-sol-btn').addEventListener('click', () => {
    stopRun();
    ex.ch_w_load_sol(ex.ch_w_stage());
    showBanner('Loaded reference linked-list program — tap ▶ Run or Step!', false);
    renderAll();
  });
  $('ch-hint-btn').addEventListener('click', () => showBanner('Hint: ' + STAGES[ex.ch_w_stage()].hint, false));
  $('ch-patch-btn').addEventListener('click', () => {
    if (ex.ch_w_patch_fault()) {
      const sIdx = ex.ch_w_stage();
      const res = earnSharedBytes(15, 'chains', {
        idempotencyKey: `chains:clutch_${sIdx}`,
        label: `Chains Clutch Pointer Patch (+15 B)`,
      });
      recordMastery('memory_ptrs', 14, { gameId: 'chains', subskill: 'sw_ptr_patch' });
      addRobotCalm(5, 'chains');
      const bTxt = res.awarded > 0 ? ` · +${res.awarded} B` : '';
      showBanner(`🔧 Clutch Patch applied! Pointer repaired (+50 bonus${bTxt}) — resuming run!`, true);
      renderAll();
      startRun();
    }
  });
  $('ch-add-btn').addEventListener('click', openSheet);
  $('ch-sheet-close').addEventListener('click', () => { $('ch-sheet').hidden = true; });
  $('ch-sheet').addEventListener('click', (e) => { if (e.target === $('ch-sheet')) $('ch-sheet').hidden = true; });

  $('ch-run').addEventListener('click', () => (runTimer ? stopRun() : startRun()));
  $('ch-step').addEventListener('click', () => { stopRun(); stepOnce(); });
  $('ch-next').addEventListener('click', () => { stopRun(); ex.ch_w_load_stage((ex.ch_w_stage() + 1) % STAGES.length); showBanner('', false); renderAll(); });
  $('ch-reset').addEventListener('click', () => { stopRun(); ex.ch_w_reset(); showBanner('Heap reset — DDA Mercy active if you just hit a fault!', false); renderAll(); });
  $('ch-clear').addEventListener('click', () => { stopRun(); ex.ch_w_clear(); ex.ch_w_reset(); showBanner('Program cleared.', false); renderAll(); });

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(renderCanvas).observe($('ch-canvas'));
  else window.addEventListener('resize', renderCanvas);
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'Enter') { e.preventDefault(); $('ch-run').click(); }
    else if (e.key === ' ') { e.preventDefault(); $('ch-step').click(); }
    else if (e.key >= '1' && e.key <= '6') { stopRun(); ex.ch_w_load_stage(Number(e.key) - 1); showBanner('', false); renderAll(); }
  });
  mountSharedStatusPill(document.querySelector('.rf-bar'), { className: 'rf-btn rf-pill', compact: true });
  mountBayesStatusPill(document.querySelector('.rf-bar'), 'chains', { className: 'rf-btn rf-pill' });
  if (getCrossGameDifficulty('chains').pressure >= 0.25 && !ex.ch_w_dda()) ex.ch_w_set_dda(1);
  recordGameSession('chains');
  renderAll();
}

boot().catch((e) => showBanner('Failed to load Chains core: ' + e.message, false));
