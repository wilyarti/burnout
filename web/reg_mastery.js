// BURNOUT: Per-Register Usage Statistics & Facet Mastery Tracker.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles (strict CSP). Works in both browser and Node.js (MCP).

export const REG_MASTERY_KEY = 'burnout_reg_mastery_v1';

export const TRACKED_REGS = [
  {
    id: 0, name: 'x0', alias: 'zero', role: 'Hardwired Zero',
    facets: [
      { key: 'store_zero',  label: 'sw zero',  weight: 35, tip: 'Store x0 to trigger MMIO strobes or zero memory' },
      { key: 'branch_zero', label: 'cmp zero', weight: 35, tip: 'Compare against x0 in beq/bne/blt/bge' },
      { key: 'arith_zero',  label: 'math/nop', weight: 30, tip: 'Use x0 in addi/add/sub/bitwise operations' },
    ],
  },
  {
    id: 1, name: 'ra', alias: 'x1', role: 'Return Address',
    facets: [
      { key: 'call_link',   label: 'jal ra',   weight: 50, tip: 'Call a subroutine or Bus ROM with jal ra' },
      { key: 'return_jump', label: 'ret/jalr', weight: 50, tip: 'Return from a subroutine via ret (jalr x0, 0(ra))' },
    ],
  },
  {
    id: 2, name: 'sp', alias: 'x2', role: 'Stack / RAM Ptr',
    facets: [
      { key: 'stack_mem',  label: 'lw/sw (sp)', weight: 60, tip: 'Read or write scratchpad RAM via sp' },
      { key: 'stack_math', label: 'addi sp',    weight: 40, tip: 'Adjust stack pointer with addi/add/sub' },
    ],
  },
  {
    id: 3, name: 'gp', alias: 'x3', role: 'MMIO Base Ptr',
    facets: [
      { key: 'mmio_write',   label: 'sw (gp)',    weight: 30, tip: 'Write a hardware MMIO register via gp' },
      { key: 'mmio_read',    label: 'lw (gp)',    weight: 35, tip: 'Read a sensor or MMIO status word via gp' },
      { key: 'mmio_variety', label: '3+ slots',   weight: 35, tip: 'Address at least 3 distinct MMIO slots via gp' },
    ],
  },
  {
    id: 5, name: 't0', alias: 'x5', role: 'Temp 0',
    facets: [
      { key: 'imm_load', label: 'li',     weight: 15, tip: 'Load immediate constant (starter use)' },
      { key: 'arith',    label: 'arith',  weight: 25, tip: 'Counter or offset math (addi/add/sub)' },
      { key: 'bitwise',  label: 'bit/sh', weight: 20, tip: 'Bitmask or shift (andi/ori/xori/slli/srli)' },
      { key: 'branch',   label: 'branch', weight: 20, tip: 'Loop or branch comparison (beq/bne/blt/bge)' },
      { key: 'mem_mmio', label: 'lw/sw',  weight: 20, tip: 'Transfer values to/from memory or MMIO' },
    ],
  },
  {
    id: 6, name: 't1', alias: 'x6', role: 'Temp 1',
    facets: [
      { key: 'imm_load', label: 'li',     weight: 15, tip: 'Load immediate constant (starter use)' },
      { key: 'arith',    label: 'arith',  weight: 25, tip: 'Counter or offset math (addi/add/sub)' },
      { key: 'bitwise',  label: 'bit/sh', weight: 20, tip: 'Bitmask or shift (andi/ori/xori/slli/srli)' },
      { key: 'branch',   label: 'branch', weight: 20, tip: 'Loop or branch comparison (beq/bne/blt/bge)' },
      { key: 'mem_mmio', label: 'lw/sw',  weight: 20, tip: 'Transfer values to/from memory or MMIO' },
    ],
  },
  {
    id: 7, name: 't2', alias: 'x7', role: 'Temp 2',
    facets: [
      { key: 'imm_load', label: 'li',     weight: 15, tip: 'Load immediate constant (starter use)' },
      { key: 'arith',    label: 'arith',  weight: 25, tip: 'Counter or offset math (addi/add/sub)' },
      { key: 'bitwise',  label: 'bit/sh', weight: 20, tip: 'Bitmask or shift (andi/ori/xori/slli/srli)' },
      { key: 'branch',   label: 'branch', weight: 20, tip: 'Loop or branch comparison (beq/bne/blt/bge)' },
      { key: 'mem_mmio', label: 'lw/sw',  weight: 20, tip: 'Transfer values to/from memory or MMIO' },
    ],
  },
  {
    id: 28, name: 't3', alias: 'x28', role: 'Temp 3',
    facets: [
      { key: 'imm_load', label: 'li',     weight: 15, tip: 'Load immediate constant (starter use)' },
      { key: 'arith',    label: 'arith',  weight: 25, tip: 'Counter or offset math (addi/add/sub)' },
      { key: 'bitwise',  label: 'bit/sh', weight: 20, tip: 'Bitmask or shift (andi/ori/xori/slli/srli)' },
      { key: 'branch',   label: 'branch', weight: 20, tip: 'Loop or branch comparison (beq/bne/blt/bge)' },
      { key: 'mem_mmio', label: 'lw/sw',  weight: 20, tip: 'Transfer values to/from memory or MMIO' },
    ],
  },
  {
    id: 10, name: 'a0', alias: 'x10', role: 'Arg / Data 0',
    facets: [
      { key: 'imm_load', label: 'li',     weight: 15, tip: 'Load immediate constant (starter use)' },
      { key: 'bitwise',  label: 'bit/sh', weight: 30, tip: 'Bitwise repair & shifts (xori/andi/ori/xor/srli)' },
      { key: 'arith',    label: 'arith',  weight: 20, tip: 'Data arithmetic (addi/add/sub)' },
      { key: 'mem_mmio', label: 'lw/sw',  weight: 20, tip: 'Load or store data word via lw/sw' },
      { key: 'branch',   label: 'branch', weight: 15, tip: 'Branch on data value (beq/bne/blt/bge)' },
    ],
  },
  {
    id: 11, name: 'a1', alias: 'x11', role: 'Arg / Data 1',
    facets: [
      { key: 'imm_load', label: 'li',     weight: 15, tip: 'Load immediate constant (starter use)' },
      { key: 'bitwise',  label: 'bit/sh', weight: 30, tip: 'Bitwise mask/syndrome with a1' },
      { key: 'arith',    label: 'arith',  weight: 20, tip: 'Data arithmetic (addi/add/sub)' },
      { key: 'mem_mmio', label: 'lw/sw',  weight: 20, tip: 'Load reference/data word into a1' },
      { key: 'branch',   label: 'branch', weight: 15, tip: 'Compare a1 in branch instruction' },
    ],
  },
];

const SPEC_BY_ID = new Map(TRACKED_REGS.map((r) => [r.id, r]));

function makeEmptyStore() {
  const regs = {};
  for (const r of TRACKED_REGS) {
    regs[r.name] = { uses: 0, facets: {}, gpSlots: [] };
  }
  return { version: 1, regs };
}

export function createRegisterMastery({ storage = null, onChange = null } = {}) {
  let state = makeEmptyStore();

  function load() {
    if (!storage) return;
    try {
      const raw = storage.getItem(REG_MASTERY_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.regs && typeof parsed.regs === 'object') {
        for (const r of TRACKED_REGS) {
          const src = parsed.regs[r.name];
          if (src && typeof src === 'object') {
            state.regs[r.name] = {
              uses: Number(src.uses) || 0,
              facets: (src.facets && typeof src.facets === 'object') ? { ...src.facets } : {},
              gpSlots: Array.isArray(src.gpSlots) ? src.gpSlots.slice(0, 32) : [],
            };
          }
        }
      }
    } catch {}
  }

  function save() {
    if (!storage) return;
    try {
      storage.setItem(REG_MASTERY_KEY, JSON.stringify(state));
    } catch {}
  }

  load();

  function hit(regId, facetKey, extraSlot = null) {
    const spec = SPEC_BY_ID.get(regId & 31);
    if (!spec) return;
    const entry = state.regs[spec.name];
    entry.uses++;
    if (facetKey && spec.facets.some((f) => f.key === facetKey)) {
      entry.facets[facetKey] = (entry.facets[facetKey] || 0) + 1;
    }
    if (spec.id === 3 && extraSlot !== null && extraSlot !== undefined) {
      const slotKey = String(extraSlot);
      if (!entry.gpSlots.includes(slotKey)) entry.gpSlots.push(slotKey);
      if (entry.gpSlots.length >= 3) {
        entry.facets.mmio_variety = entry.gpSlots.length;
      }
    }
  }

  function recordGenericOp(kind, rd, rs1, rs2, imm) {
    const touchData = (regId, facet) => {
      if (regId === 0) {
        if (facet === 'branch') hit(0, 'branch_zero');
        else if (facet === 'mem_store_val') hit(0, 'store_zero');
        else if (facet === 'arith' || facet === 'bitwise') hit(0, 'arith_zero');
        return;
      }
      if (regId === 2) {
        if (facet === 'arith') hit(2, 'stack_math');
        return;
      }
      if (facet === 'mem_store_val') hit(regId, 'mem_mmio');
      else hit(regId, facet);
    };

    if (kind === 'li') {
      if (rd !== 0) hit(rd, 'imm_load');
    } else if (kind === 'arith_i') {
      if (rd !== 0) touchData(rd, 'arith');
      touchData(rs1, 'arith');
    } else if (kind === 'arith_r') {
      if (rd !== 0) touchData(rd, 'arith');
      touchData(rs1, 'arith');
      if (rs2 !== rs1) touchData(rs2, 'arith');
    } else if (kind === 'bit_i') {
      if (rd !== 0) touchData(rd, 'bitwise');
      if (rs1 !== rd) touchData(rs1, 'bitwise');
    } else if (kind === 'bit_r') {
      if (rd !== 0) touchData(rd, 'bitwise');
      if (rs1 !== rd) touchData(rs1, 'bitwise');
      if (rs2 !== rd && rs2 !== rs1) touchData(rs2, 'bitwise');
    } else if (kind === 'lw') {
      if (rs1 === 3) hit(3, 'mmio_read', `r:${imm}`);
      else if (rs1 === 2) hit(2, 'stack_mem');
      else touchData(rs1, 'mem_mmio');
      if (rd !== 0) hit(rd, 'mem_mmio');
    } else if (kind === 'sw') {
      if (rs1 === 3) hit(3, 'mmio_write', `w:${imm}`);
      else if (rs1 === 2) hit(2, 'stack_mem');
      else touchData(rs1, 'mem_mmio');
      touchData(rs2, 'mem_store_val');
    } else if (kind === 'branch') {
      touchData(rs1, 'branch');
      if (rs2 !== rs1) touchData(rs2, 'branch');
    } else if (kind === 'jal') {
      if (rd === 1) hit(1, 'call_link');
    } else if (kind === 'jalr') {
      if (rs1 === 1) hit(1, 'return_jump');
      if (rd === 1) hit(1, 'call_link');
    }
  }

  /* Record instructions from Refresh Drone VM (ROP_* opcodes 0..20) */
  function recordDroneOps(ops) {
    if (!Array.isArray(ops) || ops.length === 0) return;
    for (const ins of ops) {
      const op = ins.op | 0;
      const rd = ins.rd | 0;
      const rs1 = ins.rs1 | 0;
      const rs2 = ins.rs2 | 0;
      const imm = ins.imm | 0;
      if (op === 0) recordGenericOp('li', rd, rs1, rs2, imm);
      else if (op === 1) recordGenericOp('arith_i', rd, rs1, rs2, imm);
      else if (op === 2 || op === 3) recordGenericOp('arith_r', rd, rs1, rs2, imm);
      else if (op === 4) recordGenericOp('lw', rd, rs1, rs2, imm);
      else if (op === 5 || op === 18 || op === 19 || op === 20) recordGenericOp('sw', rd, rs1, rs2, imm);
      else if (op >= 6 && op <= 9) recordGenericOp('branch', rd, rs1, rs2, imm);
      else if (op === 10) recordGenericOp('jal', rd, rs1, rs2, imm);
      else if (op >= 12 && op <= 14) recordGenericOp('bit_i', rd, rs1, rs2, imm);
      else if (op === 15 || op === 16) recordGenericOp('bit_r', rd, rs1, rs2, imm);
      else if (op === 17) recordGenericOp('jalr', rd, rs1, rs2, imm);
    }
    save();
    if (onChange) onChange(getSummary());
  }

  /* Record instructions from Memory Tree VM (MTOP_* opcodes 0..19) */
  function recordMemTreeOps(ops) {
    if (!Array.isArray(ops) || ops.length === 0) return;
    for (const ins of ops) {
      const op = ins.op | 0;
      const rd = ins.rd | 0;
      const rs1 = ins.rs1 | 0;
      const rs2 = ins.rs2 | 0;
      const imm = ins.imm | 0;
      if (op === 0) recordGenericOp('li', rd, rs1, rs2, imm);
      else if (op === 1) recordGenericOp('arith_i', rd, rs1, rs2, imm);
      else if (op === 2 || op === 3) recordGenericOp('arith_r', rd, rs1, rs2, imm);
      else if (op >= 4 && op <= 8) recordGenericOp('bit_i', rd, rs1, rs2, imm);
      else if (op >= 9 && op <= 11) recordGenericOp('bit_r', rd, rs1, rs2, imm);
      else if (op === 12) recordGenericOp('lw', rd, rs1, rs2, imm);
      else if (op === 13) recordGenericOp('sw', rd, rs1, rs2, imm);
      else if (op >= 14 && op <= 17) recordGenericOp('branch', rd, rs1, rs2, imm);
      else if (op === 18) recordGenericOp('jal', rd, rs1, rs2, imm);
      else if (op === 19) recordGenericOp('jalr', rd, rs1, rs2, imm);
    }
    save();
    if (onChange) onChange(getSummary());
  }

  function getSummary() {
    let totalPct = 0;
    let masteredCount = 0;
    let totalUses = 0;
    const registers = TRACKED_REGS.map((spec) => {
      const st = state.regs[spec.name] || { uses: 0, facets: {}, gpSlots: [] };
      let earnedWeight = 0;
      let totalWeight = 0;
      const facets = spec.facets.map((f) => {
        totalWeight += f.weight;
        const count = Number(st.facets[f.key]) || 0;
        const unlocked = count > 0;
        if (unlocked) earnedWeight += f.weight;
        return {
          key: f.key,
          label: f.label,
          weight: f.weight,
          tip: f.tip,
          count,
          unlocked,
        };
      });
      const masteryPct = totalWeight > 0 ? Math.round((earnedWeight * 100) / totalWeight) : 0;
      const mastered = masteryPct >= 100;
      if (mastered) masteredCount++;
      totalPct += masteryPct;
      totalUses += st.uses || 0;
      return {
        id: spec.id,
        name: spec.name,
        alias: spec.alias,
        role: spec.role,
        uses: st.uses || 0,
        masteryPct,
        mastered,
        facets,
      };
    });
    const overallPct = registers.length > 0 ? Math.round(totalPct / registers.length) : 0;
    return {
      overallPct,
      masteredCount,
      totalRegisters: registers.length,
      totalUses,
      registers,
    };
  }

  function reset() {
    state = makeEmptyStore();
    save();
    if (onChange) onChange(getSummary());
  }

  function recordNamedOp(opName, rd = 0, rs1 = 0, rs2 = 0, imm = 0) {
    const mn = String(opName || '').toLowerCase();
    if (mn === 'li') recordGenericOp('li', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'addi') recordGenericOp('arith_i', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'add' || mn === 'sub') recordGenericOp('arith_r', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'xori' || mn === 'andi' || mn === 'ori' || mn === 'slli' || mn === 'srli') recordGenericOp('bit_i', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'xor' || mn === 'and' || mn === 'or') recordGenericOp('bit_r', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'lw' || mn === 'lbu' || mn === 'lb') recordGenericOp('lw', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'sw' || mn === 'sb') recordGenericOp('sw', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'beq' || mn === 'bne' || mn === 'blt' || mn === 'bge') recordGenericOp('branch', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'jal') recordGenericOp('jal', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else if (mn === 'jalr' || mn === 'ret') recordGenericOp('jalr', rd | 0, rs1 | 0, rs2 | 0, imm | 0);
    else return;
    save();
    if (onChange) onChange(getSummary());
  }

  return {
    recordDroneOps,
    recordMemTreeOps,
    recordNamedOp,
    getSummary,
    reset,
  };
}

export function renderRegisterMasteryPanel(container, statusBadgeEl, tracker) {
  if (!container || !tracker) return;
  const h = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  const sum = tracker.getSummary();
  if (statusBadgeEl) {
    statusBadgeEl.textContent = `${sum.overallPct}% · ${sum.masteredCount}/${sum.totalRegisters}`;
  }

  container.replaceChildren();

  const summaryBox = h('div', 'rm-summary');
  const sumHead = h('div', 'rm-summary-head');
  sumHead.append(
    h('span', '', `Overall Register Mastery: ${sum.overallPct}%`),
    h('span', 'mono', `${sum.masteredCount}/${sum.totalRegisters} mastered · ${sum.totalUses} uses`)
  );
  const overallProg = document.createElement('progress');
  overallProg.className = 'rm-prog';
  overallProg.max = 100;
  overallProg.value = sum.overallPct;
  overallProg.setAttribute('aria-label', 'Overall register mastery percentage');
  summaryBox.append(
    sumHead,
    overallProg,
    h('div', 'rm-summary-sub', 'Master each register by using it across all its valid architectural roles — basic ops like li only grant partial mastery.')
  );
  container.appendChild(summaryBox);

  const grid = h('div', 'rm-grid');
  for (const reg of sum.registers) {
    const card = h('div', 'rm-card' + (reg.mastered ? ' is-mastered' : ''));
    const head = h('div', 'rm-card-head');
    const titleWrap = h('div', '');
    titleWrap.append(
      h('span', 'rm-reg-name mono', `${reg.name} `),
      h('span', 'rm-reg-role', reg.role)
    );
    head.append(
      titleWrap,
      h('span', 'rm-reg-pct mono', reg.mastered ? '★ 100%' : `${reg.masteryPct}%`)
    );

    const prog = document.createElement('progress');
    prog.className = 'rm-prog';
    prog.max = 100;
    prog.value = reg.masteryPct;
    prog.setAttribute('aria-label', `${reg.name} mastery`);

    const facetsRow = h('div', 'rm-facets');
    for (const f of reg.facets) {
      const chip = h('span', 'rm-facet mono' + (f.unlocked ? ' is-hit' : ''), `${f.unlocked ? '✓' : '○'} ${f.label}`);
      chip.title = `${f.tip} (+${f.weight}% mastery · used ${f.count}×)`;
      facetsRow.appendChild(chip);
    }

    const usesEl = h('div', 'rm-uses mono', `${reg.uses} use${reg.uses === 1 ? '' : 's'}`);
    card.append(head, prog, facetsRow, usesEl);
    grid.appendChild(card);
  }
  container.appendChild(grid);
}
