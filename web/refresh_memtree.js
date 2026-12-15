// BURNOUT: EMP Memory Tree Overworld, Address Decode & One-Time Region Repair (Issue #69).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles (strict CSP). All state & verification live in core/mem_tree.c (WASM).

const MT_SAVE_KEY = 'burnout_memtree_v1';
const LEARNED_PUZ_KEY = 'burnout_learned_puzzles_v1';
const SCRIPTS_KEY = 'burnout_rf_scripts_v1';

const FAULT_NAMES = [
  'Flipped bits → xori / xor',
  'Stuck-at-1 → andi / and',
  'Stuck-at-0 → ori / or',
  'Shifted bits → srli / slli',
  'Lost word → RAID XOR parity',
  'Mixed per row → bad ^ good syndrome',
];

const FAULT_BTN = [
  'xori (flip mask)',
  'andi (clear stuck-1)',
  'ori (set stuck-0)',
  'srli 2 (realign)',
  'xor (RAID parity)',
  'xor (syndrome)',
];

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function readStr(ex, len) {
  if (!len || !ex.mt_text_ptr) return '';
  const bytes = new Uint8Array(ex.memory.buffer, ex.mt_text_ptr(), len);
  return new TextDecoder().decode(bytes);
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

function loadSavedScripts() {
  try {
    const raw = localStorage.getItem(SCRIPTS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.scripts)) return parsed.scripts;
  } catch {}
  return [];
}

export function createMemTreeController({ ex, onBytesChanged, onRegionRepaired }) {
  const win = document.getElementById('rf-win-memtree');
  const treeListEl = document.getElementById('rf-mt-tree');
  const addrInputEl = document.getElementById('rf-mt-addr');
  const addrFieldsEl = document.getElementById('rf-mt-fields');
  const decodeStripEl = document.getElementById('rf-mt-decode-strip');
  const regionBoxEl = document.getElementById('rf-mt-region');
  const bytesBadgeEl = document.getElementById('rf-mt-bytes');
  const decodeAnimBtn = document.getElementById('rf-mt-anim-btn');

  if (!win || !ex || typeof ex.mt_w_init !== 'function') {
    return { render() {}, selectNode() {}, getRecoveredBytes: () => 0 };
  }

  ex.mt_w_init();

  // Restore persisted repaired regions & bytes
  let state = { repairedMask: 0, recoveredBytes: 0, cpuBooted: 0, selectedRegion: 0 };
  let zoomedRow = -1; // For 128x32 semantic zoom
  let decodeStep = -1;
  let decodeTimer = null;
  let currentAddr = 0x00000000;
  let practiceBypass = new Set();

  function loadSave() {
    try {
      const raw = localStorage.getItem(MT_SAVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved.repairedMask === 'number') {
        state.repairedMask = saved.repairedMask >>> 0;
        // Replay repairs into WASM state so C engine matches saved progress
        const n = ex.mt_w_region_count();
        for (let r = 0; r < n; r++) {
          if ((state.repairedMask >>> r) & 1) {
            ex.mt_w_select_region(r);
            const flt = ex.mt_w_reg_fault(r);
            const rows = ex.mt_w_cur_rows();
            for (let row = 0; row < rows; row++) {
              const bad = ex.mt_w_bad(row) >>> 0;
              const good = ex.mt_w_good(row) >>> 0;
              if (bad === good) continue;
              if (flt === 0 || flt === 5) ex.mt_w_apply_op(row, flt, (bad ^ good) >>> 0);
              else if (flt === 1) ex.mt_w_apply_op(row, flt, good >>> 0);
              else if (flt === 2) ex.mt_w_apply_op(row, flt, good >>> 0);
              else if (flt === 3) ex.mt_w_apply_op(row, flt, 2);
              else if (flt === 4) ex.mt_w_apply_op(row, flt, ex.mt_w_parity_word() >>> 0);
            }
          }
        }
        state.cpuBooted = saved.cpuBooted ? 1 : 0;
        if (state.cpuBooted) ex.mt_w_boot_cpu();
      }
      if (typeof saved.selectedRegion === 'number') {
        state.selectedRegion = saved.selectedRegion;
      }
    } catch {}
    ex.mt_w_select_region(state.selectedRegion);
  }

  function saveState() {
    try {
      localStorage.setItem(MT_SAVE_KEY, JSON.stringify({
        repairedMask: ex.mt_w_repaired_mask() >>> 0,
        recoveredBytes: ex.mt_w_recovered_bytes() >>> 0,
        cpuBooted: ex.mt_w_cpu_booted() ? 1 : 0,
        selectedRegion: ex.mt_w_active_region() >>> 0,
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
      const line = decodeStep >= 0 && decodeStep < ops.length
        ? ops[decodeStep]
        : `Path: ${names.join(' → ')}`;
      decodeStripEl.appendChild(h('span', 'mono', line));
    }
  }

  function runDecodeAnimation() {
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

    // Build depth map from parent pointers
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

      const row = h(
        'button',
        'mt-node-row' +
          (rid >= 0 ? ' is-region' : ' is-branch') +
          (isActive ? ' is-active' : '') +
          (isRepaired ? ' is-repaired' : '')
      );
      row.type = 'button';
      row.dataset.depth = String(Math.min(depth[i], 6));

      const indent = '· '.repeat(Math.min(depth[i], 5));
      const icon = rid < 0 ? '📂' : (isRepaired ? '✅' : (rid === 10 ? '⚡' : '🔧'));
      row.append(
        h('span', 'mt-node-name', `${indent}${icon} ${name}`),
        h('span', 'mt-node-meta mono', rid >= 0 ? (isRepaired ? 'Fixed' : payload) : payload)
      );

      row.addEventListener('click', () => {
        const baseAddr = (i * 0x1040) & 0x1FFFF;
        renderAddressDecode(baseAddr);
        if (rid >= 0) {
          zoomedRow = -1;
          ex.mt_w_select_region(rid);
          saveState();
          render();
        }
      });
      treeListEl.appendChild(row);
    }
  }

  function applySingleRowFix(rid, rowIdx) {
    const flt = ex.mt_w_reg_fault(rid);
    const bad = ex.mt_w_bad(rowIdx) >>> 0;
    const good = ex.mt_w_good(rowIdx) >>> 0;
    if (bad === good) return;
    let imm = 0;
    if (flt === 0 || flt === 5) imm = (bad ^ good) >>> 0;
    else if (flt === 1) imm = good >>> 0;
    else if (flt === 2) imm = good >>> 0;
    else if (flt === 3) imm = 2;
    else if (flt === 4) imm = ex.mt_w_parity_word() >>> 0;

    const wasRepaired = ex.mt_w_is_repaired(rid);
    ex.mt_w_apply_op(rowIdx, flt, imm);
    const nowRepaired = ex.mt_w_is_repaired(rid);
    saveState();
    if (!wasRepaired && nowRepaired) {
      if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
      if (onRegionRepaired) onRegionRepaired(rid, ex.mt_w_reg_bytes(rid));
    }
    render();
  }

  function applyBatchFix(rid) {
    const rows = ex.mt_w_cur_rows();
    const flt = ex.mt_w_reg_fault(rid);
    const wasRepaired = ex.mt_w_is_repaired(rid);
    for (let r = 0; r < rows; r++) {
      const bad = ex.mt_w_bad(r) >>> 0;
      const good = ex.mt_w_good(r) >>> 0;
      if (bad === good) continue;
      let imm = 0;
      if (flt === 0 || flt === 5) imm = (bad ^ good) >>> 0;
      else if (flt === 1) imm = good >>> 0;
      else if (flt === 2) imm = good >>> 0;
      else if (flt === 3) imm = 2;
      else if (flt === 4) imm = ex.mt_w_parity_word() >>> 0;
      ex.mt_w_apply_op(r, flt, imm);
    }
    const nowRepaired = ex.mt_w_is_repaired(rid);
    saveState();
    if (!wasRepaired && nowRepaired) {
      if (onBytesChanged) onBytesChanged(ex.mt_w_recovered_bytes());
      if (onRegionRepaired) onRegionRepaired(rid, ex.mt_w_reg_bytes(rid));
    }
    render();
  }

  function renderFramebufferCanvas(rid) {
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
          if (b === g) {
            ctx.fillStyle = g ? '#10B981' : '#1E293B';
          } else {
            ctx.fillStyle = '#EF4444';
          }
          ctx.fillRect(x * 10 + 1, y * 10 + 1, 8, 8);
        }
      }
    }
    cv.addEventListener('click', (e) => {
      const rect = cv.getBoundingClientRect();
      const row = Math.floor(((e.clientY - rect.top) / rect.height) * 16);
      if (row >= 0 && row < 16) applySingleRowFix(rid, row);
    });
    wrap.append(cv, h('div', 'mt-fb-hint', 'Tap any red row on the 16×16 Framebuffer to repair its bits and reveal the emblem live.'));
    return wrap;
  }

  function renderSemanticZoomHeatmap(rid) {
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
      const fixBtn = h('button', 'rf-btn rf-primary', `Repair Word #${zoomedRow} (xor syndrome)`);
      fixBtn.type = 'button';
      fixBtn.disabled = diff === 0;
      fixBtn.addEventListener('click', () => applySingleRowFix(rid, zoomedRow));
      wrap.append(card, fixBtn);
      return wrap;
    }

    wrap.appendChild(h('div', 'mt-fb-hint', '128×32 (512 B) Semantic Zoom: each tile is one 32-bit word. Tap a hot word to zoom into its 32 bits.'));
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

  function renderCpuBootEnding(rid) {
    const box = h('div', 'mt-boot-box');
    const booted = ex.mt_w_cpu_booted() === 1;
    const scripts = loadSavedScripts();
    if (booted) {
      box.append(
        h('strong', 'mt-boot-title', '🚀 Mainframe CPU Booted!'),
        h('p', '', 'All EMP memory regions restored. Your saved Library & scripts are now running on the mainframe core:')
      );
      const list = h('ul', 'mt-boot-list mono');
      if (scripts.length) {
        scripts.forEach((sc) => {
          list.appendChild(h('li', '', `▶ ${sc.name || 'main.s'} (${(sc.lines || []).length} insns) — ONLINE`));
        });
      } else {
        list.appendChild(h('li', '', '▶ main.s (RV32I repair kernel) — ONLINE'));
      }
      box.appendChild(list);
      return box;
    }

    const repMask = ex.mt_w_repaired_mask() >>> 0;
    let fixed = 0;
    for (let r = 0; r < 10; r++) if ((repMask >>> r) & 1) fixed++;
    box.append(
      h('strong', '', `CPU Boot Core (${fixed}/10 regions repaired)`),
      h('p', '', 'Repair all 10 memory regions from the dead DRAM bank up to Main RAM to boot the CPU with your saved Library functions.')
    );
    const bootBtn = h('button', 'rf-btn rf-primary', fixed >= 10 ? '⚡ Boot Mainframe CPU' : `Need ${10 - fixed} more regions`);
    bootBtn.type = 'button';
    bootBtn.disabled = fixed < 10;
    bootBtn.addEventListener('click', () => {
      if (ex.mt_w_boot_cpu()) {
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
    const reqInsn = readStr(ex, ex.mt_w_reg_insn(rid));
    const lessonPuz = ex.mt_w_reg_lesson(rid);
    const flt = ex.mt_w_reg_fault(rid);
    const shape = ex.mt_w_reg_shape(rid);
    const rows = ex.mt_w_cur_rows();
    const bits = ex.mt_w_cur_bits();
    const par = ex.mt_w_reg_par(rid);
    const reward = ex.mt_w_reg_bytes(rid);
    const brokenTotal = ex.mt_w_broken_total();
    const isRepaired = ex.mt_w_is_repaired(rid) === 1;

    const head = h('div', 'mt-reg-head');
    head.append(
      h('strong', '', `${title} (${rows}×${bits})`),
      h('span', 'mt-reg-badge mono' + (isRepaired ? ' is-done' : ''), isRepaired ? `✓ Fixed (+${reward} B)` : `${brokenTotal} broken · Par ${par} · +${reward} B`)
    );
    regionBoxEl.appendChild(head);
    regionBoxEl.appendChild(h('div', 'mt-reg-fault', `${FAULT_NAMES[flt] || ''} — ${hint}`));

    // Lesson-gated skill chip (calm, never blocks forever)
    const learned = loadLearnedPuzzles();
    const isStarter = rid === 0;
    const skillKnown = isStarter || learned.has(lessonPuz) || practiceBypass.has(rid) || isRepaired;
    if (!skillKnown && reqInsn) {
      const chip = h('div', 'mt-lesson-chip');
      const retUrl = encodeURIComponent(`refresh.html#node=${rid}`);
      const link = h('a', 'rf-btn rf-primary rf-pill', `🔒 Needs ${reqInsn} — learn it (~2 min)`);
      link.href = `index.html#p=${lessonPuz}&return=${retUrl}`;
      const skip = h('button', 'rf-sbtn', 'Try anyway');
      skip.type = 'button';
      skip.addEventListener('click', () => { practiceBypass.add(rid); render(); });
      chip.append(link, skip);
      regionBoxEl.appendChild(chip);
    }

    if (shape === 7) {
      regionBoxEl.appendChild(renderCpuBootEnding(rid));
      return;
    }

    if (shape === 5) {
      regionBoxEl.appendChild(renderFramebufferCanvas(rid));
    } else if (shape === 6) {
      regionBoxEl.appendChild(renderSemanticZoomHeatmap(rid));
    } else {
      // Standard row/bit inspector (1x1 .. 32x32)
      const list = h('div', 'mt-rows-list');
      const showRows = Math.min(rows, 16);
      for (let r = 0; r < showRows; r++) {
        const bad = ex.mt_w_bad(r) >>> 0;
        const good = ex.mt_w_good(r) >>> 0;
        const broken = ex.mt_w_broken_word(r);
        const rowEl = h('div', 'mt-bit-row' + (broken === 0 ? ' is-clean' : ''));
        const dispBits = Math.min(bits, 16);
        const badTxt = bits <= 8 ? binStr(bad, bits) : hex32(bad, Math.ceil(bits / 4));
        const goodTxt = bits <= 8 ? binStr(good, bits) : hex32(good, Math.ceil(bits / 4));
        rowEl.append(
          h('span', 'mono mt-row-idx', `R${r}`),
          h('span', 'mono mt-row-bad', `BAD ${badTxt}`),
          h('span', 'mono mt-row-good', `GOOD ${goodTxt}`)
        );
        if (broken > 0) {
          const btn = h('button', 'rf-sbtn is-save', FAULT_BTN[flt] || 'Repair');
          btn.type = 'button';
          btn.addEventListener('click', () => applySingleRowFix(rid, r));
          rowEl.appendChild(btn);
        } else {
          rowEl.appendChild(h('span', 'mt-row-ok mono', '✓'));
        }
        list.appendChild(rowEl);
      }
      if (rows > showRows) {
        list.appendChild(h('div', 'mt-fb-hint', `Showing first ${showRows} of ${rows} rows. Use Repair All to run your loop across all ${rows} rows.`));
      }
      regionBoxEl.appendChild(list);
    }

    if (!isRepaired) {
      const actions = h('div', 'mt-reg-actions');
      const allBtn = h('button', 'rf-btn rf-primary', `⚡ Run ${FAULT_BTN[flt] || 'Repair'} (All Rows)`);
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => applyBatchFix(rid));
      actions.appendChild(allBtn);
      regionBoxEl.appendChild(actions);
    }
  }

  function render() {
    if (bytesBadgeEl) {
      bytesBadgeEl.textContent = `${ex.mt_w_recovered_bytes()} B recovered`;
    }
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
  if (decodeAnimBtn) {
    decodeAnimBtn.addEventListener('click', runDecodeAnimation);
  }

  loadSave();

  // Support deep-link return: refresh.html#node=<region_id>
  try {
    const m = location.hash.match(/node=(\d+)/);
    if (m) {
      const rid = Math.max(0, Math.min(ex.mt_w_region_count() - 1, Number(m[1])));
      ex.mt_w_select_region(rid);
      win.hidden = false;
    }
  } catch {}

  render();

  return {
    render,
    selectNode(rid) {
      ex.mt_w_select_region(rid);
      zoomedRow = -1;
      saveState();
      render();
    },
    getRecoveredBytes: () => ex.mt_w_recovered_bytes() >>> 0,
  };
}
