// BURNOUT: Bridge (Act II — Socket 0: The Scorched Co-Processor).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles/scripts (strict CSP). All execution & grading in web/bridge.wasm.

import {
  earnSharedBytes, recordMastery, recordGameSession, mountSharedStatusPill, reportCloudGameResult, reportAsmPuzzleSolved,
} from './hub_economy.js?v=20261225.284';
import {
  recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.300';

const SAVE_KEY = 'burnout_bridge_v1';
const REGS = ['x0', 'sp', 'a0', 'a1', 'a2', 'a3', 't0', 't1', 't2', 's0'];
const REG_MAP = Object.fromEntries(REGS.map((r, i) => [r, i]));

const OP_IDS = {
  li: 0, mv: 1, add: 2, sub: 3, addi: 4, and: 5, andi: 6, or: 7, ori: 8,
  xor: 9, slli: 10, srli: 11, srl: 12, lui: 13, lb: 14, sb: 15, lw: 16,
  sw: 17, bne: 18, beq: 19, nop: 20,
};

const FAULT_LABELS = [
  [1 << 0, 'Melted CISC Decoder'],
  [1 << 1, 'Dead Multiplier'],
  [1 << 2, 'Broken Forwarding (0 RAW)'],
  [1 << 3, 'Load-Use +2c Stall'],
  [1 << 4, 'Thermal Limit'],
  [1 << 5, 'Watchdog Deadline'],
  [1 << 6, 'Dead x87 FPU (Soft-FP)'],
];

const QUICK_PALETTE = [
  'lb t0, 0(a0)', 'sb t0, 0(a1)', 'lw t0, 0(a0)', 'sw t0, 0(a0)',
  'addi a0, a0, 1', 'add a0, a0, a1', 'slli t0, a0, 3', 'srli a1, a0, 23',
  'andi a1, a1, 0xFF', 'lui t0, 0x800', 'or a0, a0, t2', 'srl a0, a0, t1', 'nop',
];

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

const td = new TextDecoder();
let ex = null;
let curWing = 0;

function readStr(fn, ...args) {
  const n = ex[fn](...args);
  if (!n) return '';
  return td.decode(new Uint8Array(ex.memory.buffer, ex.br_text_ptr(), n));
}

function parseImm(tok) {
  const s = String(tok || '').trim();
  if (!s) return NaN;
  return Number(s);
}

function parseMem(tok) {
  const m = /^(-?(?:0x[0-9a-f]+|\d+))\(([a-z0-9]+)\)$/i.exec(tok.trim());
  if (!m) return null;
  const reg = REG_MAP[m[2].toLowerCase()];
  if (reg === undefined) return null;
  return { imm: parseImm(m[1]), reg };
}

function parseAsmLine(raw) {
  const clean = raw.replace(/#.*$/, '').trim();
  if (!clean) return { empty: true };
  const parts = clean.split(/[\s,]+/).filter(Boolean);
  const mn = parts[0].toLowerCase();
  if (!(mn in OP_IDS)) return { error: `Unknown op "${mn}".` };
  const op = OP_IDS[mn];
  if (mn === 'nop') return { op, rd: 0, rs1: 0, rs2: 0, imm: 0 };

  if (mn === 'li' || mn === 'lui') {
    const rd = REG_MAP[parts[1]?.toLowerCase()];
    const imm = parseImm(parts[2]);
    if (rd === undefined || !Number.isFinite(imm)) return { error: `Usage: ${mn} rd, imm` };
    return { op, rd, rs1: 0, rs2: 0, imm: imm | 0 };
  }
  if (mn === 'mv') {
    const rd = REG_MAP[parts[1]?.toLowerCase()];
    const rs1 = REG_MAP[parts[2]?.toLowerCase()];
    if (rd === undefined || rs1 === undefined) return { error: 'Usage: mv rd, rs1' };
    return { op, rd, rs1, rs2: 0, imm: 0 };
  }
  if (mn === 'lb' || mn === 'lw') {
    const rd = REG_MAP[parts[1]?.toLowerCase()];
    const mem = parseMem(parts[2] || '');
    if (rd === undefined || !mem) return { error: `Usage: ${mn} rd, offset(rs1)` };
    return { op, rd, rs1: mem.reg, rs2: 0, imm: mem.imm | 0 };
  }
  if (mn === 'sb' || mn === 'sw') {
    const rs2 = REG_MAP[parts[1]?.toLowerCase()];
    const mem = parseMem(parts[2] || '');
    if (rs2 === undefined || !mem) return { error: `Usage: ${mn} rs2, offset(rs1)` };
    return { op, rd: 0, rs1: mem.reg, rs2, imm: mem.imm | 0 };
  }
  if (mn === 'bne' || mn === 'beq') {
    const rs1 = REG_MAP[parts[1]?.toLowerCase()];
    const rs2 = REG_MAP[parts[2]?.toLowerCase()];
    const imm = parseImm(parts[3]);
    if (rs1 === undefined || rs2 === undefined || !Number.isFinite(imm)) return { error: `Usage: ${mn} rs1, rs2, delta` };
    return { op, rd: 0, rs1, rs2, imm: imm | 0 };
  }
  if (mn === 'addi' || mn === 'andi' || mn === 'ori' || mn === 'slli' || mn === 'srli') {
    const rd = REG_MAP[parts[1]?.toLowerCase()];
    const rs1 = REG_MAP[parts[2]?.toLowerCase()];
    const imm = parseImm(parts[3]);
    if (rd === undefined || rs1 === undefined || !Number.isFinite(imm)) return { error: `Usage: ${mn} rd, rs1, imm` };
    return { op, rd, rs1, rs2: 0, imm: imm | 0 };
  }
  const rd = REG_MAP[parts[1]?.toLowerCase()];
  const rs1 = REG_MAP[parts[2]?.toLowerCase()];
  const rs2 = REG_MAP[parts[3]?.toLowerCase()];
  if (rd === undefined || rs1 === undefined || rs2 === undefined) return { error: `Usage: ${mn} rd, rs1, rs2` };
  return { op, rd, rs1, rs2, imm: 0 };
}

function bitsToFloatStr(u) {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setUint32(0, u >>> 0, false);
  const f = new DataView(buf).getFloat32(0, false);
  if (Object.is(f, -0)) return '-0.0';
  return Number.isFinite(f) ? String(f) : String(f);
}

function saveSolved() {
  try {
    const mask = ex.br_solved_mask() >>> 0;
    const puz = ex.br_active_puzzle();
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      solvedMask: mask,
      puzzle: puz,
      theme: document.documentElement.dataset.theme || 'pastel',
    }));
    if (((mask >>> puz) & 1) === 1) {
      const rewardBytes = 40 + puz * 10;
      earnSharedBytes(rewardBytes, 'bridge', {
        idempotencyKey: `bridge:puz_${puz}`,
        clear: true,
        label: `Bridge Puzzle #${puz + 1} (+${rewardBytes} B)`,
      });
      recordMastery('pipeline_hw', 24, { gameId: 'bridge', subskill: `bridge_p${puz + 1}`, clear: true });
      recordMastery('control_flow', 10, { gameId: 'bridge', subskill: 'cisc_lower' });
      recordMastery('memory_ptrs', 10, { gameId: 'bridge', subskill: 'sram_patch' });
      reportAsmPuzzleSolved('bridge', `puz_${puz}`, { puzzle: puz + 1 });
      reportCloudGameResult({ gameId: 'bridge', boardKey: 'puzzles', score: (puz + 1) * 100, level: puz + 1, completed: true });
      recordLevelUnlock('bridge', puz + 1, `Socket 0 Bridge #${puz + 1}`);
      const nPuz = ex.br_puzzle_count();
      const allMask = nPuz < 31 ? ((1 << nPuz) - 1) >>> 0 : 0xFFFFFFFF;
      if ((mask & allMask) === allMask) {
        markGameCompleted('bridge', {
          score: nPuz * 100,
          level: nPuz,
          stage: ex.br_wing_count(),
          meta: { puzzles: nPuz },
        });
      }
    }
  } catch {}
}

function render() {
  const pid = ex.br_active_puzzle();
  const nPuz = ex.br_puzzle_count();
  const mask = ex.br_solved_mask();
  let solvedCount = 0;
  for (let i = 0; i < nPuz; i++) if ((mask >>> i) & 1) solvedCount++;
  $('br-progress').textContent = `${solvedCount}/${nPuz} patched`;

  // Wings
  const wingTabs = $('br-wing-tabs');
  wingTabs.replaceChildren();
  for (let w = 0; w < ex.br_wing_count(); w++) {
    const b = h('button', 'br-btn' + (w === curWing ? ' is-on' : ''), `Wing ${w + 1}`);
    b.type = 'button';
    b.addEventListener('click', () => {
      curWing = w;
      for (let i = 0; i < nPuz; i++) {
        if (ex.br_puzzle_wing(i) === w) { ex.br_select_puzzle(i); break; }
      }
      $('br-hint-box').hidden = true;
      render();
    });
    wingTabs.append(b);
  }

  $('br-wing-title').textContent = readStr('br_wing_name', curWing);
  $('br-wing-story').textContent = readStr('br_wing_story', curWing);

  // Puzzles in active wing
  const pList = $('br-puz-list');
  pList.replaceChildren();
  for (let i = 0; i < nPuz; i++) {
    if (ex.br_puzzle_wing(i) !== curWing) continue;
    const done = ((mask >>> i) & 1) === 1;
    const cls = 'br-btn' + (i === pid ? ' is-on' : (done ? ' is-ok' : ''));
    const b = h('button', cls, (done ? '✓ ' : '') + readStr('br_puzzle_cisc', i));
    b.type = 'button';
    b.addEventListener('click', () => {
      ex.br_select_puzzle(i);
      $('br-hint-box').hidden = true;
      render();
    });
    pList.append(b);
  }

  // Active puzzle details
  $('br-cisc-badge').textContent = readStr('br_puzzle_cisc', pid);
  $('br-puz-title').textContent = `${pid + 1}. ${readStr('br_puzzle_title', pid)}`;
  $('br-puz-par').textContent = `Par ${ex.br_puzzle_par(pid)} · Max ${ex.br_puzzle_max_cyc(pid)}c`;
  $('br-puz-story').textContent = readStr('br_puzzle_story', pid);
  $('br-puz-goal').textContent = 'Goal: ' + readStr('br_puzzle_goal', pid);

  const faults = ex.br_puzzle_faults(pid);
  const fWrap = $('br-faults');
  fWrap.replaceChildren();
  for (const [bit, lbl] of FAULT_LABELS) {
    if (faults & bit) {
      fWrap.append(h('span', 'br-badge' + (bit === (1 << 6) ? ' is-fpu' : ''), lbl));
    }
  }

  const res = ex.br_last_res();
  const stEl = $('br-status');
  stEl.textContent = readStr('br_msg_str');
  stEl.className = 'br-status' + (res === 1 ? ' is-pass' : (res >= 2 ? ' is-fail' : ''));

  // Program list
  const progEl = $('br-prog');
  progEl.replaceChildren();
  const pLen = ex.br_prog_len();
  if (pLen === 0) {
    progEl.append(h('li', '', '# Empty patch — type an RV32I op or tap a quick op below'));
  } else {
    for (let i = 0; i < pLen; i++) {
      const li = h('li', '');
      li.append(h('span', '', `${String(i).padStart(2, '0')}  ${readStr('br_prog_fmt', i)}`));
      const del = h('button', 'br-btn is-del', '×');
      del.type = 'button';
      del.addEventListener('click', () => { ex.br_prog_del(i); render(); });
      li.append(del);
      progEl.append(li);
    }
  }

  // Telemetry metrics
  $('br-m-cyc').textContent = `${ex.br_cycles()}/${ex.br_puzzle_max_cyc(pid)}`;
  $('br-m-heat').textContent = `${ex.br_heat()}/${ex.br_puzzle_max_heat(pid)}`;
  $('br-m-haz').textContent = String(ex.br_hazards());
  $('br-m-len').textContent = `${pLen}/${ex.br_puzzle_par(pid)}`;

  // IEEE-754 Float Bit Inspector for Wing 4 (Dead x87 FPU)
  const fpuBox = $('br-fpu-box');
  if (faults & (1 << 6)) {
    const u = ex.br_reg(2) >>> 0;
    const s = (u >>> 31) & 1;
    const e = (u >>> 23) & 0xFF;
    const m = u & 0x7FFFFF;
    fpuBox.hidden = false;
    fpuBox.replaceChildren(
      h('strong', '', `IEEE-754 Inspector (a0 = 0x${u.toString(16).padStart(8, '0')})`),
      h('span', '', `Float value: ${bitsToFloatStr(u)} · Sign=${s} · Exp=${e} (unbiased ${e - 127}) · Mant=0x${m.toString(16).padStart(6, '0')}`)
    );
  } else {
    fpuBox.hidden = true;
  }

  // Registers
  const regsEl = $('br-regs');
  regsEl.replaceChildren();
  for (let r = 0; r < REGS.length; r++) {
    const v = ex.br_reg(r) >>> 0;
    const cell = h('div', 'br-reg');
    cell.append(h('strong', '', REGS[r]), h('span', '', `${v} (0x${v.toString(16)})`));
    regsEl.append(cell);
  }

  // First 32 bytes of scratchpad SRAM
  const bytes = [];
  for (let off = 0; off < 32; off++) {
    bytes.push(ex.br_mem_byte(off).toString(16).padStart(2, '0'));
  }
  $('br-mem').textContent = `0x100: ${bytes.slice(0, 16).join(' ')}\n0x110: ${bytes.slice(16, 32).join(' ')}`;
}

async function boot() {
  const resp = await fetch('bridge.wasm?v=20261216.93');
  if (!resp.ok) throw new Error(`HTTP ${resp.status} loading bridge.wasm`);
  const { instance } = await WebAssembly.instantiate(await resp.arrayBuffer(), {});
  ex = instance.exports;
  ex.br_init();
  mountSharedStatusPill(document.querySelector('.br-bar'), { className: 'br-btn', compact: true });
  mountBayesStatusPill(document.querySelector('.br-bar'), 'bridge', { className: 'br-btn' });
  recordGameSession('bridge');

  const palEl = $('br-pal');
  for (const snippet of QUICK_PALETTE) {
    const b = h('button', 'br-btn mono', '+ ' + snippet);
    b.type = 'button';
    b.addEventListener('click', () => {
      const parsed = parseAsmLine(snippet);
      if (!parsed.error && !parsed.empty) {
        ex.br_prog_push(parsed.op, parsed.rd, parsed.rs1, parsed.rs2, parsed.imm);
        render();
      }
    });
    palEl.append(b);
  }

  const addLine = () => {
    const inp = $('br-asm-in');
    const parsed = parseAsmLine(inp.value);
    if (parsed.empty) return;
    if (parsed.error) {
      $('br-status').textContent = parsed.error;
      $('br-status').className = 'br-status is-fail';
      return;
    }
    ex.br_prog_push(parsed.op, parsed.rd, parsed.rs1, parsed.rs2, parsed.imm);
    inp.value = '';
    render();
  };

  $('br-asm-add').addEventListener('click', addLine);
  $('br-asm-in').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addLine(); }
  });
  $('br-run').addEventListener('click', () => { ex.br_run(); saveSolved(); render(); });
  $('br-clear').addEventListener('click', () => { ex.br_prog_clear(); render(); });
  $('br-hint-btn').addEventListener('click', () => {
    const hb = $('br-hint-box');
    hb.textContent = 'Patch Hint: ' + readStr('br_puzzle_hint', ex.br_active_puzzle());
    hb.hidden = !hb.hidden;
  });
  $('br-sol-btn').addEventListener('click', () => {
    ex.br_load_solution(ex.br_active_puzzle());
    render();
  });

  render();
}

boot().catch((err) => {
  $('br-status').textContent = 'Failed to load Socket 0 Bridge: ' + err.message;
  $('br-status').className = 'br-status is-fail';
});
