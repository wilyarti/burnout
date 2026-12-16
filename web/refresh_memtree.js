// BURNOUT: EMP Memory Tree, Real RV32I Region Runner, Next-Goal Strip & Unlock Tree (Issues #69, #74).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles (strict CSP). All state, VM execution & verification live in core/mem_tree.c.
import { createCourseModal, loadDoneChapters } from './refresh_course_modal.js?v=20261216.39';

const MT_SAVE_KEY = 'burnout_memtree_v2';
const SCRIPTS_KEY = 'burnout_rf_scripts_v1';

const SHAPE_NAMES = [
  '1×N Strip', 'L-Shape (2 Strides)', 'Ring (Wrap)', 'Holes (Bitmap)',
  'Spare-Row Remap', '16×16 Framebuffer', '128×32 (512 B)', 'CPU Boot',
];

const FAULT_NAMES = [
  'Flipped bits → xori / xor',
  'Stuck-at-1 → andi / and',
  'Stuck-at-0 → ori / or',
  'Shifted bits → srli / slli',
  'Lost word → RAID XOR parity',
  'Mixed per row → bad ^ good syndrome',
];

const PALETTE_OPS = [
  { op: 4,  label: 'xori a0,a0,1',   rd: 10, rs1: 10, rs2: 0,  imm: 1,    unlockId: 0 },
  { op: 5,  label: 'andi a0,a0,5',   rd: 10, rs1: 10, rs2: 0,  imm: 5,    unlockId: 1 },
  { op: 6,  label: 'ori a0,a0,0xA5', rd: 10, rs1: 10, rs2: 0,  imm: 0xA5, unlockId: 2 },
  { op: 8,  label: 'srli a0,a0,2',   rd: 10, rs1: 10, rs2: 0,  imm: 2,    unlockId: 3 },
  { op: 15, label: 'bne t0,t3,-8',   rd: 0,  rs1: 5,  rs2: 28, imm: -8,   unlockId: 4 },
  { op: 9,  label: 'xor a0,a0,a1',   rd: 10, rs1: 10, rs2: 11, imm: 0,    unlockId: 5 },
  { op: 12, label: 'lw a0,BAD(gp)',  rd: 10, rs1: 3,  rs2: 0,  imm: 0,    unlockId: 6 },
  { op: 13, label: 'sw a0,BAD(gp)',  rd: 0,  rs1: 3,  rs2: 10, imm: 0,    unlockId: 6 },
  { op: 18, label: 'jal ra,4',       rd: 1,  rs1: 0,  rs2: 0,  imm: 4,    unlockId: 7 },
  { op: 1,  label: 'nop (addi +0)',  rd: 0,  rs1: 0,  rs2: 0,  imm: 0,    unlockId: 0 },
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

export function createMemTreeController({ ex, telemetry, onBytesChanged, onRegionRepaired }) {
  const emit = (kind, data) => { if (telemetry) telemetry.emit(kind, data); };
  const win = document.getElementById('rf-win-memtree');
  const treeListEl = document.getElementById('rf-mt-tree');
  const addrInputEl = document.getElementById('rf-mt-addr');
  const addrFieldsEl = document.getElementById('rf-mt-fields');
  const decodeStripEl = document.getElementById('rf-mt-decode-strip');
  const regionBoxEl = document.getElementById('rf-mt-region');
  const bytesBadgeEl = document.getElementById('rf-mt-bytes');
  const decodeAnimBtn = document.getElementById('rf-mt-anim-btn');
  const addrDetailsEl = document.getElementById('rf-mt-addr-details');
  const addrPreviewEl = document.getElementById('rf-mt-addr-preview');

  // Always-visible Next-Goal Strip & Resource Counters (Issue #74)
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

  // TFWR-style Unlock Tree Panel
  const unlocksGridEl = document.getElementById('rf-unlocks-grid');
  const unlocksBytesEl = document.getElementById('rf-unlocks-bytes');

  // Course Suggestion Card (Issue #74 Addendum)
  const suggestEl = document.getElementById('rf-course-suggest');

  if (!win || !ex || typeof ex.mt_w_init !== 'function') {
    return { render() {}, selectNode() {}, getRecoveredBytes: () => 0 };
  }

  ex.mt_w_init();

  const courseModal = createCourseModal({
    rfEx: ex,
    telemetry,
    onChapterCompleted: () => {
      dismissedSuggest.clear();
      render();
    },
  });

  // Sync previously completed chapters from shared localStorage
  for (const ch of loadDoneChapters()) {
    ex.mt_w_complete_chapter(ch);
  }

  let zoomedRow = -1;
  let decodeStep = -1;
  let decodeTimer = null;
  let currentAddr = 0x00000000;
  let lastRunMsg = '';
  let lastRunTone = '';
  let dismissedSuggest = new Set();
  let freshBootPromptDismissed = false;

  function loadSave() {
    try {
      const raw = localStorage.getItem(MT_SAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.repairedMask === 'number' && typeof saved.recoveredBytes === 'number') {
        ex.mt_w_set_state(saved.repairedMask >>> 0, saved.recoveredBytes >>> 0);
      }
      if (Array.isArray(saved.unlocks)) {
        // Replay unlock purchases up to saved levels
        for (let u = 1; u < saved.unlocks.length; u++) {
          const target = saved.unlocks[u] | 0;
          for (let k = 0; k < target; k++) {
            const curB = ex.mt_w_recovered_bytes();
            const cost = ex.mt_w_unlock_cost(u);
            if (curB < cost) ex.mt_w_set_state(ex.mt_w_repaired_mask(), cost);
            ex.mt_w_buy_unlock(u);
            if (curB < cost) ex.mt_w_set_state(ex.mt_w_repaired_mask(), curB);
          }
        }
      }
      if (typeof saved.selectedRegion === 'number') {
        ex.mt_w_select_region(saved.selectedRegion);
        if (saved.selectedRegion < 10) ex.mt_w_prog_load_ref(saved.selectedRegion);
      }
      if (saved.repairedMask > 0) freshBootPromptDismissed = true;
    } catch {}
  }

  function saveState() {
    try {
      const unlocks = [];
      for (let u = 0; u < ex.mt_w_unlock_count(); u++) unlocks.push(ex.mt_w_unlock_lvl(u));
      localStorage.setItem(MT_SAVE_KEY, JSON.stringify({
        repairedMask: ex.mt_w_repaired_mask() >>> 0,
        recoveredBytes: ex.mt_w_recovered_bytes() >>> 0,
        selectedRegion: ex.mt_w_active_region() >>> 0,
        unlocks,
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

  function findNextUnlock() {
    const n = ex.mt_w_unlock_count();
    for (let u = 0; u < n; u++) {
      if (ex.mt_w_unlock_lvl(u) < ex.mt_w_unlock_max(u)) {
        const p = ex.mt_w_unlock_parent(u);
        if (p < 0 || ex.mt_w_unlock_lvl(p) > 0) return u;
      }
    }
    return -1;
  }

  function renderNextGoalStrip() {
    const rid = ex.mt_w_active_region();
    const title = readStr(ex, ex.mt_w_reg_title(rid));
    const budget = ex.mt_w_reg_budget(rid);
    const par = ex.mt_w_reg_par(rid);
    const baseBounty = ex.mt_w_reg_bytes(rid);
    const bytes = ex.mt_w_recovered_bytes();
    const fixed = countRepaired10();
    const used = ex.mt_w_last_used();

    if (ngTitleEl) {
      ngTitleEl.textContent = rid < 10
        ? `Next: ${title}`
        : `Final: CPU Boot (${fixed}/10)`;
    }
    if (ngRegionBtn) {
      ngRegionBtn.title = rid < 10
        ? `Next: ${title} · budget ${budget} · par ${par} · bounty ~${baseBounty} B — click to open Memory Tree`
        : `Final: CPU Boot Core (${fixed}/10 regions repaired)`;
    }
    if (ngBudgetEl) {
      ngBudgetEl.textContent = `${used}/${budget} · par ${par}`;
    }
    if (ngBudgetProg) {
      ngBudgetProg.max = Math.max(1, budget);
      ngBudgetProg.value = Math.min(used, budget);
    }

    const nextU = findNextUnlock();
    if (nextU >= 0) {
      const cost = ex.mt_w_unlock_cost(nextU);
      const uName = readStr(ex, ex.mt_w_unlock_name(nextU));
      const isReady = bytes >= cost;
      if (ngUnlockEl) {
        ngUnlockEl.textContent = isReady
          ? `★ ${uName} (${bytes}/${cost} B)`
          : `${uName} · ${bytes}/${cost} B`;
      }
      if (ngUnlockBtn) {
        ngUnlockBtn.classList.toggle('is-ready', isReady);
        ngUnlockBtn.title = isReady
          ? `Ready! Click to unlock ${uName} for ${cost} B`
          : `${bytes}/${cost} B toward unlocking ${uName}`;
      }
      document.getElementById('rf-dock-unlocks')?.classList.toggle('has-ready', isReady);
      if (ngUnlockProg) {
        ngUnlockProg.max = Math.max(1, cost);
        ngUnlockProg.value = Math.min(bytes, cost);
      }
    } else {
      if (ngUnlockEl) ngUnlockEl.textContent = 'All unlocks maxed!';
      if (ngUnlockBtn) ngUnlockBtn.classList.remove('is-ready');
      if (ngUnlockProg) { ngUnlockProg.max = 1; ngUnlockProg.value = 1; }
    }

    // Sync top resource counters (single currency: Bytes)
    if (hudBytesEl) hudBytesEl.textContent = `${bytes} B`;
    if (hudUpgBtn) hudUpgBtn.textContent = `${bytes} B`;
    if (hudRegionsEl) hudRegionsEl.textContent = `${fixed}/10`;
    if (hudParEl) {
      const best = ex.mt_w_best_ticks(rid);
      hudParEl.textContent = best ? `${best}/${par}` : `0/${budget}`;
    }
    if (bytesBadgeEl) bytesBadgeEl.textContent = `${bytes} B · ${fixed}/10`;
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
    const chDone = ex.mt_w_chapter_done(ch) === 1;
    const isFresh = countRepaired10() === 0 && !freshBootPromptDismissed;

    const showAfter3 = streak >= 3;
    const showFirstNeed = !chDone && !dismissedSuggest.has(`r${rid}`);

    if (!isFresh && !showAfter3 && !showFirstNeed) {
      suggestEl.hidden = true;
      return;
    }

    suggestEl.hidden = false;
    suggestEl.replaceChildren();
    let msg = '';
    let targetCh = ch;
    let targetPuz = puz;
    if (showAfter3) {
      msg = `Stuck over budget (${streak} runs)? The 3-min ${courseModal.getChapterName(ch)} lesson walks through ${insn}.`;
    } else if (isFresh && !ex.mt_w_chapter_done(0)) {
      msg = 'New here? Take the quick 2-min Boot Camp (Ch 0) before your first repair, or jump straight in.';
      targetCh = 0;
      targetPuz = 5;
    } else {
      msg = `This region uses ${insn} — the 3-min lesson (${courseModal.getChapterName(ch)}) shows how.`;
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

    suggestEl.append(txt, h('div', 'mt-suggest-btns'));
    suggestEl.lastChild.append(takeBtn, skipBtn);
  }

  function renderUnlockTree() {
    if (!unlocksGridEl) return;
    unlocksGridEl.replaceChildren();
    const n = ex.mt_w_unlock_count();
    const bytes = ex.mt_w_recovered_bytes();

    for (let u = 0; u < n; u++) {
      const parent = ex.mt_w_unlock_parent(u);
      const lvl = ex.mt_w_unlock_lvl(u);
      const maxLvl = ex.mt_w_unlock_max(u);
      const cost = ex.mt_w_unlock_cost(u);
      const ch = ex.mt_w_unlock_chapter(u);
      const puz = ex.mt_w_unlock_lesson(u);
      const icon = readStr(ex, ex.mt_w_unlock_icon(u));
      const name = readStr(ex, ex.mt_w_unlock_name(u));
      const desc = readStr(ex, ex.mt_w_unlock_desc(u));
      const parentMet = parent < 0 || ex.mt_w_unlock_lvl(parent) > 0;
      const canBuy = ex.mt_w_can_buy_unlock(u) === 1;
      const maxed = lvl >= maxLvl;

      const card = h(
        'div',
        'mt-ul-card' +
          (maxed ? ' is-maxed' : '') +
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
        const pName = readStr(ex, ex.mt_w_unlock_name(parent));
        foot.append(h('span', 'mt-ul-need', `Needs ${pName}`));
      } else if (maxed) {
        foot.append(h('span', 'mt-ul-done mono', '✓ Unlocked'));
      } else {
        const buyBtn = h('button', 'rf-btn rf-pill' + (canBuy ? ' rf-primary' : ''), `${cost} B`);
        buyBtn.type = 'button';
        buyBtn.disabled = !canBuy;
        buyBtn.title = canBuy ? `Unlock ${name} for ${cost} B` : `Need ${cost - bytes} more B`;
        buyBtn.addEventListener('click', () => {
          if (ex.mt_w_buy_unlock(u)) {
            emit('unlock_buy', { id: u, name, cost, bytesLeft: ex.mt_w_recovered_bytes() });
            saveState();
            if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
            render();
          }
        });
        foot.append(buyBtn);
      }

      const lessonBtn = h('button', 'rf-sbtn', `📖 Ch ${ch}`);
      lessonBtn.type = 'button';
      lessonBtn.title = `Open ${courseModal.getChapterName(ch)} modal`;
      lessonBtn.addEventListener('click', () => courseModal.openChapter(ch, puz));
      foot.append(lessonBtn);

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
      const isActive = rid >= 0 && rid === activeReg;

      const d = Math.min(depth[i], 5);
      const row = h(
        'button',
        'mt-node-row' +
          (rid >= 0 ? ' is-region' : ` is-branch mt-d${d}`) +
          (isActive ? ' is-active' : '') +
          (isRepaired ? ' is-repaired' : '')
      );
      row.type = 'button';
      row.title = payload ? `${name} — ${payload}` : name;
      const icon = rid < 0 ? '📂' : (isRepaired ? '✅' : (rid === 10 ? '⚡' : '🔧'));
      row.append(h('span', 'mt-node-name', `${icon} ${name}`));
      if (rid >= 0) {
        const badgeTxt = isRepaired ? 'Fixed' : (rid === 10 ? 'CPU' : `#${rid + 1}`);
        row.append(h('span', 'mt-node-meta mono', badgeTxt));
      }

      row.addEventListener('click', () => {
        renderAddressDecode(ex.mt_w_node_addr_lo(i));
        if (rid >= 0) {
          zoomedRow = -1;
          lastRunMsg = '';
          ex.mt_w_select_region(rid);
          if (rid < 10) ex.mt_w_prog_load_ref(rid);
          emit('region_select', { rid, name });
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
    const ridBefore = ex.mt_w_active_region();
    const progLines = [];
    const pLenBefore = ex.mt_w_prog_len();
    for (let i = 0; i < pLenBefore; i++) progLines.push(readStr(ex, ex.mt_w_prog_fmt(i)));
    const outcome = ex.mt_w_run_prog();
    const used = ex.mt_w_last_used();
    const budget = ex.mt_w_last_budget();
    const bounty = ex.mt_w_last_bounty();
    const nextR = ex.mt_w_last_next();
    const outcomeNames = ['incomplete', 'over_budget', 'ok', 'par'];
    emit('region_run', {
      rid: ridBefore,
      outcome: outcomeNames[outcome] || String(outcome),
      used,
      budget,
      par: ex.mt_w_reg_par(ridBefore),
      bounty,
      nextRid: nextR,
      lines: progLines.length,
      prog: progLines.slice(0, 12),
    });

    if (outcome === 2 || outcome === 3) {
      lastRunTone = 'is-ok';
      lastRunMsg = outcome === 3
        ? `★ Par clear! Used ${used}/${budget} ticks · +${bounty} B (incl. +50% par bonus).`
        : `✅ Repaired! Used ${used}/${budget} ticks · +${bounty} B.`;
      if (nextR !== ridBefore) {
        lastRunMsg += ` Auto-advanced to Region ${nextR}.`;
        emit('region_select', { rid: nextR, auto: true });
      }
      emit('region_repaired', { rid: ridBefore, bounty, isPar: outcome === 3, used, budget });
      saveState();
      if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
      if (onRegionRepaired) {
        const fromName = readStr(ex, ex.mt_w_reg_title(ridBefore));
        const toName = readStr(ex, ex.mt_w_reg_title(nextR));
        const toBud = ex.mt_w_reg_budget(nextR);
        const toRew = ex.mt_w_reg_bytes(nextR);
        const toShape = SHAPE_NAMES[ex.mt_w_reg_shape(nextR)] || '';
        const toMeta = nextR >= 10
          ? 'All 10 memory regions restored — ready to boot the Mainframe CPU!'
          : `Next: ${toName} (${toShape}) · budget ${toBud} · bounty ~${toRew} B`;
        onRegionRepaired(ridBefore, bounty, {
          fromRid: ridBefore,
          toRid: nextR,
          fromName,
          toName,
          toMeta,
          isPar: outcome === 3,
          used,
          budget,
        });
      }
    } else if (outcome === 1) {
      lastRunTone = 'is-warn';
      const hint = readStr(ex, ex.mt_w_reg_hint(ridBefore));
      lastRunMsg = `Not stable yet: used ${used} / budget ${budget} ticks. No penalty — edit & rerun. Hint: ${hint}`;
    } else {
      lastRunTone = 'is-warn';
      const hint = readStr(ex, ex.mt_w_reg_hint(ridBefore));
      lastRunMsg = `Not repaired yet (${used}/${budget} ticks). Hint: ${hint}`;
    }
    render();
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
    wrap.append(cv, h('div', 'mt-fb-hint', 'Run your RV32I loop to repair all 16 rows and reveal the emblem live.'));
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

    wrap.appendChild(h('div', 'mt-fb-hint', '128×32 (512 B) Semantic Zoom: tap any word to inspect its 32 bits, then run your RV32I loop.'));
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
    box.append(
      h('strong', '', `CPU Boot Core (${fixed}/10 regions repaired)`),
      h('p', '', 'Repair all 10 memory regions within their step budgets to boot the CPU.')
    );
    const bootBtn = h('button', 'rf-btn rf-primary', fixed >= 10 ? '⚡ Boot Mainframe CPU' : `Need ${10 - fixed} more regions`);
    bootBtn.type = 'button';
    bootBtn.disabled = fixed < 10;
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
    const par = ex.mt_w_reg_par(rid);
    const budget = ex.mt_w_reg_budget(rid);
    const reward = ex.mt_w_reg_bytes(rid);
    const isRepaired = ex.mt_w_is_repaired(rid) === 1;

    const head = h('div', 'mt-reg-head');
    head.append(
      h('strong', '', `${title} · ${SHAPE_NAMES[shape] || ''}`),
      h('span', 'mt-reg-badge mono' + (isRepaired ? ' is-done' : ''), isRepaired ? `✓ Fixed` : `Budget ${budget} · Par ${par} · ~${reward} B`)
    );
    regionBoxEl.appendChild(head);
    regionBoxEl.appendChild(h('div', 'mt-reg-fault', `${FAULT_NAMES[flt] || ''} — ${hint}`));

    if (shape === 7) {
      regionBoxEl.appendChild(renderCpuBootEnding());
      return;
    }

    if (lastRunMsg) {
      regionBoxEl.appendChild(h('div', 'mt-run-msg ' + lastRunTone, lastRunMsg));
    }

    if (shape === 5) {
      regionBoxEl.appendChild(renderFramebufferCanvas());
    } else if (shape === 6) {
      regionBoxEl.appendChild(renderSemanticZoomHeatmap());
    } else {
      // Compact BAD vs GOOD data preview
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
      }
      if (rows > showRows) {
        list.appendChild(h('div', 'mt-fb-hint', `+ ${rows - showRows} more rows in this ${SHAPE_NAMES[shape] || 'region'}.`));
      }
      regionBoxEl.appendChild(list);
    }

    // Real RV32I Program Editor & Runner (zero click-through!)
    const progWrap = h('div', 'mt-prog-box');
    const progHead = h('div', 'mt-prog-head');
    const pLen = ex.mt_w_prog_len();
    progHead.append(h('strong', '', `RV32I Program (${pLen})`));
    const watchBtn = h('button', 'rf-sbtn', '👁 Example');
    watchBtn.type = 'button';
    watchBtn.title = 'Load reference RV32I example';
    watchBtn.addEventListener('click', () => {
      ex.mt_w_prog_load_ref(rid);
      emit('region_example_load', { rid });
      lastRunMsg = 'Loaded reference RV32I example — inspect each line and tap ▶ Run Program.';
      lastRunTone = '';
      render();
    });
    const clrBtn = h('button', 'rf-sbtn is-del', 'Clear');
    clrBtn.type = 'button';
    clrBtn.addEventListener('click', () => {
      ex.mt_w_prog_clear();
      emit('region_prog_clear', { rid });
      render();
    });
    progHead.append(watchBtn, clrBtn);
    progWrap.appendChild(progHead);

    const ol = h('ol', 'mt-prog-list mono');
    for (let i = 0; i < pLen; i++) {
      ol.appendChild(h('li', '', readStr(ex, ex.mt_w_prog_fmt(i))));
    }
    progWrap.appendChild(ol);

    // Instruction Palette (respects Unlock Tree; locked ops explain & offer Lesson modal!)
    const pal = h('div', 'mt-pal');
    for (const item of PALETTE_OPS) {
      const unlocked = ex.mt_w_op_unlocked(item.op) === 1;
      const btn = h('button', 'rf-sbtn' + (unlocked ? '' : ' is-locked'), (unlocked ? '+ ' : '🔒 ') + item.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (!unlocked) {
          const uName = readStr(ex, ex.mt_w_unlock_name(item.unlockId));
          const uCost = ex.mt_w_unlock_cost(item.unlockId);
          const uCh = ex.mt_w_unlock_chapter(item.unlockId);
          const uPuz = ex.mt_w_unlock_lesson(item.unlockId);
          emit('region_op_locked_click', { rid, op: item.label, unlock: uName, cost: uCost });
          lastRunTone = 'is-warn';
          lastRunMsg = `${item.label} unlocks via ${uName} (${uCost} B) in 🌳 Unlocks — or take the Ch ${uCh} lesson now.`;
          courseModal.openChapter(uCh, uPuz);
          render();
          return;
        }
        ex.mt_w_prog_push(item.op, item.rd, item.rs1, item.rs2, item.imm);
        emit('region_op_add', { rid, op: item.label });
        render();
      });
      pal.appendChild(btn);
    }
    progWrap.appendChild(pal);

    const runRow = h('div', 'mt-reg-actions');
    const runBtn = h('button', 'rf-btn rf-primary', '▶ Run Program');
    runBtn.type = 'button';
    runBtn.id = 'rf-mt-run-btn';
    runBtn.addEventListener('click', runCurrentProgram);
    runRow.appendChild(runBtn);
    progWrap.appendChild(runRow);

    regionBoxEl.appendChild(progWrap);
  }

  function render() {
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
      if (rid < 10) ex.mt_w_prog_load_ref(rid);
      win.hidden = false;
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
        repairedMask: ex.mt_w_repaired_mask() >>> 0,
        bytes: ex.mt_w_recovered_bytes() >>> 0,
        budget: ex.mt_w_reg_budget(rid),
        par: ex.mt_w_reg_par(rid),
        lastUsedTicks: ex.mt_w_last_used(),
        overStreak: ex.mt_w_over_streak(rid),
        cpuBooted: ex.mt_w_cpu_booted() === 1,
        sampleRows,
        program,
        lastRunMsg,
      };
    });
    telemetry.registerStateProvider('unlocks', () => {
      const list = [];
      const n = ex.mt_w_unlock_count();
      for (let u = 0; u < n; u++) {
        list.push({
          id: u,
          name: readStr(ex, ex.mt_w_unlock_name(u)),
          lvl: ex.mt_w_unlock_lvl(u),
          max: ex.mt_w_unlock_max(u),
          cost: ex.mt_w_unlock_cost(u),
          canBuy: ex.mt_w_can_buy_unlock(u) === 1,
        });
      }
      return list;
    });
    telemetry.registerStateProvider('course', () => courseModal.getState());
  }

  return {
    render,
    runCurrentProgram,
    openCourseChapter: (ch, puz) => courseModal.openChapter(ch, puz),
    selectNode(rid) {
      ex.mt_w_select_region(rid);
      if (rid < 10) ex.mt_w_prog_load_ref(rid);
      zoomedRow = -1;
      emit('region_select', { rid });
      saveState();
      render();
    },
    getRecoveredBytes: () => ex.mt_w_recovered_bytes() >>> 0,
  };
}
