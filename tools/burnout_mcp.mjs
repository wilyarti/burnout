#!/usr/bin/env node
// BURNOUT: Full MCP Server (Model Context Protocol over stdio, JSON-RPC 2.0, zero dependencies).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Instantiates the real compiled web/refresh.wasm + web/core.wasm engines so any MCP client
// can play BURNOUT Refresh & the 67-puzzle Course from a completely blank state with 100% of
// the commands and rules a human player has access to.

import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const { createRegisterMastery } = await import(
  'data:text/javascript;base64,' +
  readFileSync(new URL('../web/reg_mastery.js', import.meta.url)).toString('base64')
);

const { DEFAULT_UI, mergeUi, deriveUi, SCREENS, SHEETS, OVERLAYS, THEMES } = await import(
  'data:text/javascript;base64,' +
  readFileSync(new URL('../web/refresh_ui_state.js', import.meta.url)).toString('base64')
);

const DECODER = new TextDecoder();

function loadWasmSync(relPath) {
  const bytes = readFileSync(new URL(relPath, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  return new WebAssembly.Instance(mod, {}).exports;
}

function readStr(ex, ptrFn, fnName, ...args) {
  if (!ex || typeof ex[fnName] !== 'function') return '';
  const n = ex[fnName](...args);
  if (!n) return '';
  const ptr = ex[ptrFn]();
  return DECODER.decode(new Uint8Array(ex.memory.buffer, ptr, n));
}

// ---------- Shared constants & assembly parsers (exact mirror of web/refresh.js & refresh_memtree.js) ----------

const DRONE_REGS = {
  x0: 0, zero: 0, xzr: 0, ra: 1, x30: 1, lr: 1, sp: 2, gp: 3, x3: 3,
  t0: 5, x5: 5, t1: 6, x6: 6, t2: 7, x7: 7, a0: 10, x10: 10, t3: 28, x28: 28,
};
const DRONE_ARM_REGS = { x0: 5, x1: 6, x2: 7, x3: 28, x4: 10, x28: 3, x30: 1, xzr: 0, sp: 2 };
const DRONE_CONSTS = {
  NORTH: 0, EAST: 1, SOUTH: 2, WEST: 3,
  MOVE: 0, REPAIR: 4, MINE: 4, SENSE: 8, TICKS: 12, POSX: 16, ROWMASK: 20, CELL: 24, ORE: 24, VAL: 28,
  GPIO: 32, SPI: 36, UART: 40, BANK: 44, MOVED: 48, SCAN: 52, STRESS: 56,
  RECON: 60, WALLS: 64,
  DRILL_INIT: 256, SCANNER_READ: 512, BEACON_TX: 768, HAS_MOVED: 1024,
};

const MT_REGS = {
  x0: 0, zero: 0, ra: 1, x1: 1, sp: 2, x2: 2, gp: 3, x3: 3, tp: 4, x4: 4,
  t0: 5, x5: 5, t1: 6, x6: 6, t2: 7, x7: 7,
  s0: 8, fp: 8, x8: 8, s1: 9, x9: 9,
  a0: 10, x10: 10, a1: 11, x11: 11, a2: 12, x12: 12, a3: 13, x13: 13,
  a4: 14, x14: 14, a5: 15, x15: 15, a6: 16, x16: 16, a7: 17, x17: 17,
  s2: 18, x18: 18, s3: 19, x19: 19, s4: 20, x20: 20, s5: 21, x21: 21,
  s6: 22, x22: 22, s7: 23, x23: 23, s8: 24, x24: 24, s9: 25, x25: 25,
  s10: 26, x26: 26, s11: 27, x27: 27,
  t3: 28, x28: 28, t4: 29, x29: 29, t5: 30, x30: 30, t6: 31, x31: 31,
};
const MT_SLOTS = {
  BAD: 0, GOOD: 4, ROW: 8, ROWS: 12, PARITY: 16, HOLE: 20, REMAP: 24, STRIDE: 28,
};

const TIER_NAMES = [
  'Tier 0: sw REPAIR(gp)',
  'Tier 1: li + sw MOVE(gp)',
  'Tier 2: j (loops)',
  'Tier 3: lw SENSE(gp)',
  'Tier 4: beq / bne',
  'Tier 5: addi / add / sub / blt / bge / POSX',
  'Tier 6: jal + Bus ROMs',
  'Tier 7: andi / slli / srli / ROWMASK',
  'Tier 8: or / xor / VAL / CELL',
  'Tier 9: jalr / ret (subroutines)',
  'Tier 10: Dual Bank + Advanced',
  'Tier 11: Master Control Loop',
];

const ORE_NAMES = ['Soft', 'Deep', 'Leaky', 'Coupled', 'Toggle', 'Dense', 'Short'];
const FAULT_NAMES = ['Flipped (xori)', 'Stuck-at-1 (andi)', 'Stuck-at-0 (ori)', 'Shifted (srli/slli)', 'Lost (RAID xor)', 'Mixed (syndrome xor)'];
const MT_OUTCOME_NAMES = ['INCOMPLETE', 'OVER_BUDGET', 'OK', 'PAR', 'LOCKED', 'STEP_OK'];

function parseIntLit(tok, consts, labels, linePc, byteStep = 4) {
  if (tok == null) return NaN;
  const s = tok.trim().replace(/^#/, '');
  if (!s) return NaN;
  const up = s.toUpperCase();
  if (consts && Object.prototype.hasOwnProperty.call(consts, up)) return consts[up];
  if (labels && Object.prototype.hasOwnProperty.call(labels, s.toLowerCase())) {
    const diff = labels[s.toLowerCase()] - linePc;
    return byteStep === 1 ? diff : diff;
  }
  if (/^-?0b[01_]+$/i.test(s)) {
    const neg = s.startsWith('-');
    const v = parseInt(s.replace(/^-?0b/i, '').replace(/_/g, ''), 2);
    return neg ? -v : v;
  }
  if (/^-?0x[0-9a-f_]+$/i.test(s)) {
    const neg = s.startsWith('-');
    const v = parseInt(s.replace(/^-?0x/i, '').replace(/_/g, ''), 16);
    return neg ? -v : v;
  }
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  return NaN;
}

function parseDroneReg(tok, arm64) {
  if (!tok) return -1;
  const k = tok.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (arm64 && Object.prototype.hasOwnProperty.call(DRONE_ARM_REGS, k)) return DRONE_ARM_REGS[k];
  if (Object.prototype.hasOwnProperty.call(DRONE_REGS, k)) return DRONE_REGS[k];
  return -1;
}

function parseDroneMem(rawTokens, startIdx, arm64) {
  const joined = rawTokens.slice(startIdx).join(' ').trim();
  const mRv = joined.match(/^([^(]+)\(([^)]+)\)$/);
  if (mRv) {
    const rs1 = parseDroneReg(mRv[2], arm64);
    const imm = parseIntLit(mRv[1], DRONE_CONSTS, null, 0);
    if (rs1 >= 0 && !Number.isNaN(imm)) return { rs1, imm };
  }
  const mArm = joined.match(/^\[([^,\]]+)(?:,\s*([^\]]+))?\]$/);
  if (mArm) {
    const rs1 = parseDroneReg(mArm[1], arm64);
    const imm = mArm[2] ? parseIntLit(mArm[2], DRONE_CONSTS, null, 0) : 0;
    if (rs1 >= 0 && !Number.isNaN(imm)) return { rs1, imm };
  }
  return null;
}

function parseDroneAsmLine(rawLine, labels, linePc, arm64) {
  const cleaned = rawLine.replace(/(;|\/\/).*$/, '').replace(/(^|\s)#(?=\s|$).*$/, '').trim();
  if (!cleaned) return { empty: true };
  if (/^[A-Za-z_]\w*:$/.test(cleaned)) return { empty: true };
  const postImm = cleaned.match(/^str\s+([^,]+),\s*\[([^,\]]+),\s*([^\]]+)\]\s*,\s*(.+)$/i);
  if (postImm) {
    const dir = parseIntLit(postImm[4], DRONE_CONSTS, null, 0);
    if (Number.isNaN(dir)) return { error: `Bad post-index direction in "${cleaned}"` };
    return { op: 18, rd: 0, rs1: 3, rs2: 0, imm: dir };
  }
  if (/^st1m\b/i.test(cleaned)) {
    const toksM = cleaned.split(/[\s,]+/).filter(Boolean).slice(1);
    const regTok = toksM.find((t) => !t.startsWith('{') && !t.endsWith('}')) || 'x2';
    const rs1 = parseDroneReg(regTok, arm64);
    if (rs1 < 0) return { error: `Bad mask reg in "${cleaned}"` };
    return { op: 21, rd: 0, rs1, rs2: 0, imm: 0 };
  }
  if (/^st1\b/i.test(cleaned)) return { op: 20, rd: 0, rs1: 3, rs2: 0, imm: 4 };
  if (/^stp\b/i.test(cleaned)) return { op: 19, rd: 0, rs1: 3, rs2: 0, imm: 4 };

  const toks = cleaned.split(/[\s,]+/).filter(Boolean);
  if (!toks.length) return { empty: true };
  const mn = toks[0].toLowerCase();

  if (mn === 'nop') return { op: 1, rd: 0, rs1: 0, rs2: 0, imm: 0 };
  if (mn === 'ret') return { op: 17, rd: 0, rs1: 1, rs2: 0, imm: 0 };
  if (mn === 'li' || mn === 'mov') {
    const rd = parseDroneReg(toks[1], arm64);
    if (rd < 0) return { error: `Unknown register "${toks[1] || ''}" in "${cleaned}"` };
    const rSrc = parseDroneReg(toks[2], arm64);
    if (mn === 'mov' && rSrc >= 0) return { op: 1, rd, rs1: rSrc, rs2: 0, imm: 0 };
    const imm = parseIntLit(toks[2], DRONE_CONSTS, null, 0);
    if (Number.isNaN(imm)) return { error: `Bad immediate "${toks[2] || ''}" in "${cleaned}"` };
    return { op: 0, rd, rs1: 0, rs2: 0, imm };
  }
  if (mn === 'mv') {
    const rd = parseDroneReg(toks[1], arm64), rs1 = parseDroneReg(toks[2], arm64);
    if (rd < 0 || rs1 < 0) return { error: `Expected: mv rd, rs1 (got "${cleaned}")` };
    return { op: 1, rd, rs1, rs2: 0, imm: 0 };
  }
  if (mn === 'j' || mn === 'b') {
    const imm = parseIntLit(toks[1], DRONE_CONSTS, labels, linePc);
    if (Number.isNaN(imm)) return { error: `Bad jump target "${toks[1] || ''}" in "${cleaned}"` };
    return { op: 11, rd: 0, rs1: 0, rs2: 0, imm };
  }
  if (mn === 'jal' || mn === 'bl') {
    let rd = 1, tgtTok = toks[1];
    if (toks.length >= 3) {
      const r = parseDroneReg(toks[1], arm64);
      if (r < 0) return { error: `Bad link register "${toks[1]}" in "${cleaned}"` };
      rd = r;
      tgtTok = toks[2];
    }
    const up = (tgtTok || '').toUpperCase();
    const isRom = Object.prototype.hasOwnProperty.call(DRONE_CONSTS, up);
    const imm = isRom ? DRONE_CONSTS[up] : parseIntLit(tgtTok, DRONE_CONSTS, labels, linePc);
    if (Number.isNaN(imm)) return { error: `Bad call target "${tgtTok || ''}" in "${cleaned}"` };
    return { op: 10, rd, rs1: 0, rs2: 0, imm };
  }
  if (mn === 'jalr') {
    const rd = toks.length >= 3 ? parseDroneReg(toks[1], arm64) : 0;
    const m = parseDroneMem(toks, toks.length >= 3 ? 2 : 1, arm64);
    const rs1 = m ? m.rs1 : parseDroneReg(toks[1], arm64);
    const imm = m ? m.imm : 0;
    if (rd < 0 || rs1 < 0) return { error: `Expected: jalr x0, 0(ra) (got "${cleaned}")` };
    return { op: 17, rd, rs1, rs2: 0, imm };
  }
  if (mn === 'lw' || mn === 'ldr') {
    const rd = parseDroneReg(toks[1], arm64);
    const m = parseDroneMem(toks, 2, arm64);
    if (rd < 0 || !m) return { error: `Expected: lw rd, SLOT(gp) (got "${cleaned}")` };
    return { op: 4, rd, rs1: m.rs1, rs2: 0, imm: m.imm };
  }
  if (mn === 'sw' || mn === 'str') {
    const rs2 = parseDroneReg(toks[1], arm64);
    const m = parseDroneMem(toks, 2, arm64);
    if (rs2 < 0 || !m) return { error: `Expected: sw rs2, SLOT(gp) (got "${cleaned}")` };
    return { op: 5, rd: 0, rs1: m.rs1, rs2, imm: m.imm };
  }
  if (mn === 'ctz') {
    const rd = parseDroneReg(toks[1], arm64), rs1 = parseDroneReg(toks[2], arm64);
    if (rd < 0 || rs1 < 0) return { error: `Expected: ctz rd, rs1 (got "${cleaned}")` };
    return { op: 22, rd, rs1, rs2: 0, imm: 0 };
  }
  if (mn === 'cbz' || mn === 'cbnz') {
    const rs1 = parseDroneReg(toks[1], arm64);
    const imm = parseIntLit(toks[2], DRONE_CONSTS, labels, linePc);
    if (rs1 < 0 || Number.isNaN(imm)) return { error: `Expected: ${mn} rs1, target (got "${cleaned}")` };
    return { op: mn === 'cbz' ? 6 : 7, rd: 0, rs1, rs2: 0, imm };
  }
  if (mn === 'subs' || mn === 'adds') {
    const rd = parseDroneReg(toks[1], arm64), rs1 = parseDroneReg(toks[2], arm64);
    const imm = parseIntLit(toks[3], DRONE_CONSTS, null, 0);
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: `Expected: ${mn} rd, rs1, imm (got "${cleaned}")` };
    return { op: 1, rd, rs1, rs2: 0, imm: mn === 'subs' ? -imm : imm };
  }
  const brOps = { beq: 6, bne: 7, blt: 8, 'b.lt': 8, bge: 9, 'b.ge': 9 };
  if (Object.prototype.hasOwnProperty.call(brOps, mn)) {
    const rs1 = parseDroneReg(toks[1], arm64), rs2 = parseDroneReg(toks[2], arm64);
    const imm = parseIntLit(toks[3], DRONE_CONSTS, labels, linePc);
    if (rs1 < 0 || rs2 < 0 || Number.isNaN(imm)) return { error: `Expected: ${mn} rs1, rs2, target (got "${cleaned}")` };
    return { op: brOps[mn], rd: 0, rs1, rs2, imm };
  }
  const immOps = { addi: 1, andi: 12, slli: 13, srli: 14, lsl: 13, lsr: 14 };
  if (Object.prototype.hasOwnProperty.call(immOps, mn)) {
    const rd = parseDroneReg(toks[1], arm64), rs1 = parseDroneReg(toks[2], arm64);
    const imm = parseIntLit(toks[3], DRONE_CONSTS, null, 0);
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: `Expected: ${mn} rd, rs1, imm (got "${cleaned}")` };
    return { op: immOps[mn], rd, rs1, rs2: 0, imm };
  }
  const regOps = { add: 2, sub: 3, or: 15, orr: 15, xor: 16, eor: 16 };
  if (Object.prototype.hasOwnProperty.call(regOps, mn)) {
    const rd = parseDroneReg(toks[1], arm64), rs1 = parseDroneReg(toks[2], arm64);
    const rs2 = parseDroneReg(toks[3], arm64);
    if (rd >= 0 && rs1 >= 0 && rs2 >= 0) return { op: regOps[mn], rd, rs1, rs2, imm: 0 };
    if (mn === 'add' || mn === 'sub') {
      const imm = parseIntLit(toks[3], DRONE_CONSTS, null, 0);
      if (rd >= 0 && rs1 >= 0 && !Number.isNaN(imm)) {
        return { op: 1, rd, rs1, rs2: 0, imm: mn === 'sub' ? -imm : imm };
      }
    }
    return { error: `Expected: ${mn} rd, rs1, rs2 (got "${cleaned}")` };
  }
  return { error: `Unknown instruction "${mn}" in "${cleaned}"` };
}

function assembleDroneProgram(text, ex, checkUnlocks = true) {
  const arm64 = ex.rf_arch_mode() === 1;
  const rawLines = String(text || '').split(/\r?\n/);
  const labels = {};
  const entries = [];
  let pc = 0;
  for (let ln = 0; ln < rawLines.length; ln++) {
    let s = rawLines[ln].replace(/(?:#|\/\/).*$/, '').trim();
    if (!s) continue;
    const mLbl = s.match(/^([A-Za-z_]\w*):\s*(.*)$/);
    if (mLbl) {
      labels[mLbl[1].toLowerCase()] = pc;
      s = mLbl[2].trim();
      if (!s) continue;
    }
    entries.push({ ln: ln + 1, pc, src: s });
    pc += 4;
  }
  const cap = ex.rf_line_cap();
  if (entries.length > cap) return { error: `Too many lines (${entries.length} > line cap ${cap}).` };
  const insns = [];
  for (const e of entries) {
    const res = parseDroneAsmLine(e.src, labels, e.pc, arm64);
    if (res.empty) continue;
    if (res.error) return { error: `Line ${e.ln}: ${res.error}` };
    if (checkUnlocks && !ex.rf_op_unlocked(res.op, res.rs1, res.imm)) {
      return { error: `Line ${e.ln}: "${e.src}" is locked at current Drone Tier (${ex.rf_unlocked_tier()}).` };
    }
    insns.push(res);
  }
  return { insns };
}

function parseMtReg(tok) {
  if (!tok) return -1;
  const k = tok.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(MT_REGS, k) ? MT_REGS[k] : -1;
}

function parseMtMem(tok) {
  const m = (tok || '').trim().match(/^([^(]+)\(([^)]+)\)$/);
  if (!m) return null;
  const rs1 = parseMtReg(m[2]);
  const imm = parseIntLit(m[1], MT_SLOTS, null, 0, 1);
  if (rs1 < 0 || Number.isNaN(imm)) return null;
  return { rs1, imm };
}

function parseMtAsmLine(raw, labels, idx) {
  const cleaned = raw.replace(/(?:#|\/\/).*$/, '').trim();
  if (!cleaned) return { empty: true };
  const toks = cleaned.split(/[\s,]+/).filter(Boolean);
  if (!toks.length) return { empty: true };
  const mn = toks[0].toLowerCase();

  if (mn === 'nop') return { op: 1, rd: 0, rs1: 0, rs2: 0, imm: 0 };
  if (mn === 'ret') return { op: 19, rd: 0, rs1: 1, rs2: 0, imm: 0 };
  if (mn === 'li') {
    const rd = parseMtReg(toks[1]), imm = parseIntLit(toks[2], MT_SLOTS, null, 0, 1);
    if (rd < 0 || Number.isNaN(imm)) return { error: `Expected: li rd, imm (got "${cleaned}")` };
    return { op: 0, rd, rs1: 0, rs2: 0, imm };
  }
  if (mn === 'mv') {
    const rd = parseMtReg(toks[1]), rs1 = parseMtReg(toks[2]);
    if (rd < 0 || rs1 < 0) return { error: `Expected: mv rd, rs1 (got "${cleaned}")` };
    return { op: 1, rd, rs1, rs2: 0, imm: 0 };
  }
  const immOps = { addi: 1, xori: 4, andi: 5, ori: 6, slli: 7, srli: 8 };
  if (Object.prototype.hasOwnProperty.call(immOps, mn)) {
    const rd = parseMtReg(toks[1]), rs1 = parseMtReg(toks[2]);
    const imm = parseIntLit(toks[3], MT_SLOTS, null, 0, 1);
    if (rd < 0 || rs1 < 0 || Number.isNaN(imm)) return { error: `Expected: ${mn} rd, rs1, imm (got "${cleaned}")` };
    return { op: immOps[mn], rd, rs1, rs2: 0, imm };
  }
  const regOps = { add: 2, sub: 3, xor: 9, and: 10, or: 11 };
  if (Object.prototype.hasOwnProperty.call(regOps, mn)) {
    const rd = parseMtReg(toks[1]), rs1 = parseMtReg(toks[2]), rs2 = parseMtReg(toks[3]);
    if (rd < 0 || rs1 < 0 || rs2 < 0) return { error: `Expected: ${mn} rd, rs1, rs2 (got "${cleaned}")` };
    return { op: regOps[mn], rd, rs1, rs2, imm: 0 };
  }
  if (mn === 'lw') {
    const rd = parseMtReg(toks[1]), mem = parseMtMem(toks[2]);
    if (rd < 0 || !mem) return { error: `Expected: lw rd, 0(a0) (got "${cleaned}")` };
    return { op: 12, rd, rs1: mem.rs1, rs2: 0, imm: mem.imm };
  }
  if (mn === 'lbu') {
    const rd = parseMtReg(toks[1]), mem = parseMtMem(toks[2]);
    if (rd < 0 || !mem) return { error: `Expected: lbu rd, 0(a1) (got "${cleaned}")` };
    return { op: 20, rd, rs1: mem.rs1, rs2: 0, imm: mem.imm };
  }
  if (mn === 'sw') {
    const rs2 = parseMtReg(toks[1]), mem = parseMtMem(toks[2]);
    if (rs2 < 0 || !mem) return { error: `Expected: sw rs2, 0(a0) (got "${cleaned}")` };
    return { op: 13, rd: 0, rs1: mem.rs1, rs2, imm: mem.imm };
  }
  const brOps = { beq: 14, bne: 15, blt: 16, bge: 17 };
  if (Object.prototype.hasOwnProperty.call(brOps, mn)) {
    const rs1 = parseMtReg(toks[1]), rs2 = parseMtReg(toks[2]);
    const imm = parseIntLit(toks[3], null, labels, idx, 1);
    if (rs1 < 0 || rs2 < 0 || Number.isNaN(imm)) return { error: `Expected: ${mn} rs1, rs2, target (got "${cleaned}")` };
    return { op: brOps[mn], rd: 0, rs1, rs2, imm };
  }
  if (mn === 'j') {
    const imm = parseIntLit(toks[1], null, labels, idx, 1);
    if (Number.isNaN(imm)) return { error: `Expected: j target (got "${cleaned}")` };
    return { op: 18, rd: 0, rs1: 0, rs2: 0, imm };
  }
  if (mn === 'jal') {
    let rd = 1, offTok = toks[1];
    if (toks.length >= 3) {
      rd = parseMtReg(toks[1]);
      offTok = toks[2];
    }
    const imm = parseIntLit(offTok, null, labels, idx, 1);
    if (rd < 0 || Number.isNaN(imm)) return { error: `Expected: jal ra, target (got "${cleaned}")` };
    return { op: 18, rd, rs1: 0, rs2: 0, imm };
  }
  if (mn === 'jalr') {
    const rd = toks.length >= 3 ? parseMtReg(toks[1]) : 0;
    const mem = parseMtMem(toks[toks.length >= 3 ? 2 : 1]);
    const rs1 = mem ? mem.rs1 : parseMtReg(toks[1]);
    const imm = mem ? mem.imm : 0;
    if (rd < 0 || rs1 < 0) return { error: `Expected: jalr x0, 0(ra) (got "${cleaned}")` };
    return { op: 19, rd, rs1, rs2: 0, imm };
  }
  return { error: `Unknown RV32I op "${mn}" in "${cleaned}"` };
}

function assembleMtProgram(text, ex) {
  const rawLines = String(text || '').split(/\r?\n/);
  const labels = {};
  const entries = [];
  let idx = 0;
  for (let ln = 0; ln < rawLines.length; ln++) {
    let s = rawLines[ln].replace(/(?:#|\/\/).*$/, '').trim();
    if (!s) continue;
    const mLbl = s.match(/^([A-Za-z_]\w*):\s*(.*)$/);
    if (mLbl) {
      labels[mLbl[1].toLowerCase()] = idx;
      s = mLbl[2].trim();
      if (!s) continue;
    }
    entries.push({ ln: ln + 1, idx, src: s });
    idx++;
  }
  const insns = [];
  for (const e of entries) {
    const res = parseMtAsmLine(e.src, labels, e.idx);
    if (res.empty) continue;
    if (res.error) return { error: `Line ${e.ln}: ${res.error}` };
    if (!ex.mt_w_op_unlocked(res.op)) {
      return { error: `Line ${e.ln}: "${e.src}" is locked — complete its chapter lesson + quiz via course_run first (0 B).` };
    }
    insns.push(res);
  }
  return { insns };
}

// ---------- Game Session Engine (100% real WASM, single-currency synced) ----------

class BurnoutSession {
  constructor() {
    this.rf = loadWasmSync('../web/refresh.wasm');
    this.core = loadWasmSync('../web/core.wasm');
    this.regMastery = createRegisterMastery();
    this.resetBlank();
  }

  resetBlank() {
    this.rf.rf_init_fresh();
    this.rf.rf_farm_init();
    this.rf.rf_clear();
    this.rf.rf_farm_apply();
    this.rf.mt_w_init();
    this.rf.i2c_w_init();
    this.core.init();
    this.regMastery.reset();
    this.syncRfBankToMtBytes(0);
    return this.getFullState();
  }

  recordDroneProgMastery() {
    const ops = [];
    const n = this.rf.rf_prog_len();
    for (let i = 0; i < n; i++) {
      ops.push({
        op: this.rf.rf_instr_op(i),
        rd: this.rf.rf_instr_rd(i),
        rs1: this.rf.rf_instr_rs1(i),
        rs2: this.rf.rf_instr_rs2(i),
        imm: this.rf.rf_instr_imm(i),
      });
    }
    if (ops.length) this.regMastery.recordDroneOps(ops);
  }

  recordMemTreeProgMastery() {
    const ops = [];
    const n = this.rf.mt_w_prog_len();
    for (let i = 0; i < n; i++) {
      ops.push({
        op: this.rf.mt_w_prog_get_op(i),
        rd: this.rf.mt_w_prog_get_rd(i),
        rs1: this.rf.mt_w_prog_get_rs1(i),
        rs2: this.rf.mt_w_prog_get_rs2(i),
        imm: this.rf.mt_w_prog_get_imm(i),
      });
    }
    if (ops.length) this.regMastery.recordMemTreeOps(ops);
  }

  rfStr(fn, ...args) { return readStr(this.rf, 'text_ptr', fn, ...args); }
  mtStr(fn, ...args) { return readStr(this.rf, 'mt_text_ptr', fn, ...args); }
  coreStr(fn, ...args) { return readStr(this.core, 'text_ptr', fn, ...args); }

  syncRfBankToMtBytes(targetBytes) {
    const want = Math.max(0, targetBytes >>> 0);
    if ((this.rf.rf_bank_power() >>> 0) === want) return;
    const wc = this.rf.rf_save_words_count();
    const words = [];
    for (let i = 0; i < wc; i++) words.push(this.rf.rf_save_word(i) >>> 0);
    words[3] = want;
    for (let i = 0; i < wc; i++) this.rf.rf_load_stage(i, words[i]);
    this.rf.rf_load_commit();
  }

  syncMtBytesFromRfBank() {
    const bank = this.rf.rf_bank_power() >>> 0;
    if ((this.rf.mt_w_recovered_bytes() >>> 0) !== bank) {
      this.rf.mt_w_set_bytes(bank);
    }
  }

  countRepairedRegions() {
    const mask = this.rf.mt_w_repaired_mask() >>> 0;
    let c = 0;
    for (let r = 0; r < 13; r++) if ((mask >>> r) & 1) c++;
    return c;
  }

  droneTierGate(nextTier) {
    const reqRid = this.rf.rf_tier_req_region(nextTier);
    return { met: this.rf.rf_tier_gate_met(nextTier) === 1, reqRid };
  }

  fieldTierGate(nextFieldTier) {
    const fixed = this.countRepairedRegions();
    return {
      met: this.rf.rf_field_gate_met(nextFieldTier) === 1,
      reqFixed: this.rf.rf_field_req_regions(nextFieldTier),
      fixed,
    };
  }

  syncBoardGridFromMemTree() {
    const fixed = this.countRepairedRegions();
    const targetTier = fixed >= 7 ? 4 : fixed >= 4 ? 3 : fixed >= 2 ? 2 : fixed >= 1 ? 1 : 0;
    return this.rf.rf_sync_field_tier(targetTier) === 1;
  }

  stepDroneOnce() {
    const before = this.rf.rf_bank_power() >>> 0;
    const st = this.rf.rf_step();
    const after = this.rf.rf_bank_power() >>> 0;
    if (after > before && this.rf.mt_w_add_bytes) {
      this.rf.mt_w_add_bytes(after - before);
    }
    return st;
  }

  formatBits(val, bits) {
    const mask = bits >= 32 ? 0xFFFFFFFF : ((1 << bits) - 1);
    return ((val & mask) >>> 0).toString(2).padStart(bits, '0');
  }

  getDroneProgram() {
    const n = this.rf.rf_prog_len();
    const lines = [];
    for (let i = 0; i < n; i++) {
      lines.push({
        index: i,
        pc: String(i * 4).padStart(2, '0'),
        asm: this.rfStr('rf_fmt_instr', i, 0),
        hits: this.rf.rf_line_hits(i),
      });
    }
    return lines;
  }

  getDroneBoardAscii() {
    const w = this.rf.rf_w(), h = this.rf.rf_h();
    const dx = this.rf.rf_drone_x(), dy = this.rf.rf_drone_y();
    const rows = [];
    for (let y = 0; y < h; y++) {
      let row = '';
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const ttl = this.rf.rf_cell_ttl(idx);
        const ore = this.rf.rf_cell_ore(idx);
        const sym = ore === 6 ? 'X' : (ttl > 0 ? '#' : '.');
        row += (x === dx && y === dy) ? `[${sym}]` : ` ${sym} `;
      }
      rows.push(row);
    }
    return rows;
  }

  getMemTreeProgram() {
    const n = this.rf.mt_w_prog_len();
    const lines = [];
    for (let i = 0; i < n; i++) {
      lines.push({ index: i, asm: this.mtStr('mt_w_prog_fmt', i) });
    }
    return lines;
  }

  inspectRegion(rid) {
    const r = (rid != null && rid >= 0 && rid < this.rf.mt_w_region_count()) ? rid : this.rf.mt_w_active_region();
    const prev = this.rf.mt_w_active_region();
    if (r !== prev) this.rf.mt_w_select_region(r);

    const rows = this.rf.mt_w_cur_rows();
    const bits = this.rf.mt_w_cur_bits();
    const mask = bits >= 32 ? 0xFFFFFFFF : ((1 << bits) - 1);
    const hasOut = this.rf.mt_w_last_out_valid() === 1 && this.rf.mt_w_last_out_region() === r;
    const words = [];
    const maxShow = Math.min(rows, 16);
    for (let row = 0; row < maxShow; row++) {
      const bad = (this.rf.mt_w_bad(row) & mask) >>> 0;
      const good = (this.rf.mt_w_good(row) & mask) >>> 0;
      const entry = {
        row,
        bad_bin: this.formatBits(bad, bits),
        bad_hex: '0x' + bad.toString(16).toUpperCase(),
        good_bin: this.formatBits(good, bits),
        good_hex: '0x' + good.toString(16).toUpperCase(),
        broken_bits: this.rf.mt_w_broken_word(row),
      };
      if (hasOut) {
        const out = (this.rf.mt_w_last_out(row) & mask) >>> 0;
        const diff = (out ^ good) & mask;
        let off = 0;
        for (let b = 0; b < bits; b++) if ((diff >>> b) & 1) off++;
        entry.out_bin = this.formatBits(out, bits);
        entry.out_hex = '0x' + out.toString(16).toUpperCase();
        entry.out_bits_off = off;
      }
      words.push(entry);
    }

    const reqIgMask = this.rf.mt_w_reg_req_ig_mask(r);
    const reqInsnGroups = [];
    for (let g = 0; g < this.rf.mt_w_insn_group_count(); g++) {
      if ((reqIgMask >>> g) & 1) {
        reqInsnGroups.push({
          id: g,
          name: this.mtStr('mt_w_insn_group_name', g),
          mnemonic: this.mtStr('mt_w_insn_group_mnem', g),
          chapter: this.rf.mt_w_insn_group_chapter(g),
          unlocked: this.rf.mt_w_insn_group_unlocked(g) === 1,
        });
      }
    }

    const parSize = this.rf.mt_w_reg_par_size(r);
    const parSteps = this.rf.mt_w_reg_par_steps(r);
    const budgetSize = this.rf.mt_w_reg_budget_size(r);
    const out = {
      region_id: r,
      title: this.mtStr('mt_w_reg_title', r),
      fault: FAULT_NAMES[this.rf.mt_w_reg_fault(r)] || 'Fault',
      hint: this.mtStr('mt_w_reg_hint', r),
      required_insn: this.mtStr('mt_w_reg_insn', r),
      preload_header: this.mtStr('mt_w_reg_preload_hdr', r),
      has_mem_tables: this.rf.mt_w_reg_has_mem_tables(r) === 1,
      rows,
      bits,
      par_size: parSize,
      par_steps: parSteps,
      budget_size: budgetSize,
      unrolled_size: this.rf.mt_w_reg_unrolled_size(r),
      needs_loops: this.rf.mt_w_reg_needs_loops(r) === 1,
      tolerance: this.rf.mt_w_tolerance_get(),
      diff_mult_x100: this.rf.mt_w_diff_mult(),
      budget_ticks: budgetSize,
      par_ticks: parSize,
      bounty_bytes: this.rf.mt_w_reg_bytes(r),
      powered: this.rf.mt_w_is_powered(r) === 1,
      repaired: this.rf.mt_w_is_repaired(r) === 1,
      is_star: this.rf.mt_w_is_star(r) === 1,
      quiz_step: this.rf.mt_w_quiz_step(r),
      quiz_total: this.rf.mt_w_quiz_total(r),
      quiz_mistakes: this.rf.mt_w_quiz_mistakes(r),
      missing_insn_group: this.rf.mt_w_region_missing_insn(r),
      required_insn_groups: reqInsnGroups,
      prior_region_repaired: r === 0 || this.rf.mt_w_is_repaired(r - 1) === 1,
      bytes_available: this.rf.mt_w_recovered_bytes() >>> 0,
      parity_word_hex: '0x' + (this.rf.mt_w_parity_word() >>> 0).toString(16).toUpperCase(),
      program: this.getMemTreeProgram(),
      words,
      words_truncated: rows > maxShow ? rows - maxShow : 0,
    };
    if (hasOut) out.last_out_a0_hex = '0x' + (this.rf.mt_w_last_out_a0() >>> 0).toString(16).toUpperCase();
    if (r !== prev) this.rf.mt_w_select_region(prev);
    return out;
  }

  getFullState() {
    const bytes = this.rf.mt_w_recovered_bytes() >>> 0;
    const tier = this.rf.rf_unlocked_tier();
    const nextTier = tier + 1 < this.rf.rf_tier_count() ? tier + 1 : -1;
    const tGate = nextTier >= 0 ? this.droneTierGate(nextTier) : { met: false, reqRid: -1 };
    const ft = this.rf.rf_field_tier();
    const fGate = ft + 1 < 5 ? this.fieldTierGate(ft + 1) : { met: false, reqFixed: 0, fixed: this.countRepairedRegions() };

    const regions = [];
    for (let r = 0; r < this.rf.mt_w_region_count(); r++) {
      regions.push({
        id: r,
        title: this.mtStr('mt_w_reg_title', r),
        powered: this.rf.mt_w_is_powered(r) === 1,
        repaired: this.rf.mt_w_is_repaired(r) === 1,
        is_star: this.rf.mt_w_is_star(r) === 1,
        quiz_step: this.rf.mt_w_quiz_step(r),
        quiz_total: this.rf.mt_w_quiz_total(r),
        quiz_mistakes: this.rf.mt_w_quiz_mistakes(r),
        par_size: this.rf.mt_w_reg_par_size(r),
        budget_size: this.rf.mt_w_reg_budget_size(r),
        needs_loops: this.rf.mt_w_reg_needs_loops(r) === 1,
        bounty: this.rf.mt_w_reg_bytes(r),
        missing_insn_group: this.rf.mt_w_region_missing_insn(r),
      });
    }

    const insnGroups = [];
    for (let g = 0; g < this.rf.mt_w_insn_group_count(); g++) {
      insnGroups.push({
        id: g,
        name: this.mtStr('mt_w_insn_group_name', g),
        mnemonic: this.mtStr('mt_w_insn_group_mnem', g),
        chapter: this.rf.mt_w_insn_group_chapter(g),
        lesson_puzzle: this.rf.mt_w_insn_group_lesson(g),
        unlocked: this.rf.mt_w_insn_group_unlocked(g) === 1,
      });
    }

    const unlocks = [];
    for (let u = 0; u < this.rf.mt_w_upgrade_count(); u++) {
      unlocks.push({
        id: u,
        name: this.mtStr('mt_w_upgrade_name', u),
        desc: this.mtStr('mt_w_upgrade_desc', u),
        level: this.rf.mt_w_upgrade_lvl(u),
        max: this.rf.mt_w_upgrade_max(u),
        cost: this.rf.mt_w_upgrade_cost(u),
        can_buy: this.rf.mt_w_can_buy_upgrade(u) === 1,
      });
    }

    const chaptersDone = [];
    for (let ch = 0; ch < 10; ch++) if (this.rf.mt_w_chapter_done(ch)) chaptersDone.push(ch);

    return {
      bytes,
      total_bytes_earned: this.rf.mt_w_total_bytes() >>> 0,
      tolerance: this.rf.mt_w_tolerance_get(),
      diff_mult_x100: this.rf.mt_w_diff_mult(),
      star_mask: this.rf.mt_w_star_mask() >>> 0,
      lesson_done_mask: this.rf.mt_w_lesson_done_mask() >>> 0,
      quiz_passed_mask: this.rf.mt_w_quiz_passed_mask() >>> 0,
      cpu_booted: this.rf.mt_w_cpu_booted() === 1,
      drone: {
        arch: this.rf.rf_arch_mode() === 1 ? 'ARM64' : 'RV32I',
        arm64_unlocked: this.rf.rf_arm64_unlocked() === 1,
        tier,
        tier_name: TIER_NAMES[tier] || `Tier ${tier}`,
        next_tier: nextTier,
        next_tier_cost: this.rf.rf_next_cost(),
        next_tier_gate_met: tGate.met,
        next_tier_requires_region: tGate.reqRid,
        grid: `${this.rf.rf_w()}x${this.rf.rf_h()}`,
        field_tier: ft,
        next_field_cost: this.rf.rf_field_cost(),
        next_field_gate_met: fGate.met,
        pos: { x: this.rf.rf_drone_x(), y: this.rf.rf_drone_y(), dir: this.rf.rf_drone_dir() },
        pc: this.rf.rf_pc(),
        ticks: this.rf.rf_ticks(),
        rate_bytes_per_tick: this.rf.rf_rate_x10() / 10,
        best_rate_bytes_per_tick: this.rf.rf_best_rate_x10() / 10,
        alive_cells: this.rf.rf_alive(),
        stress: this.rf.rf_stress(),
        line_cap: this.rf.rf_line_cap(),
        regs: {
          ra: this.rf.rf_reg(1),
          t0: this.rf.rf_reg(5),
          t1: this.rf.rf_reg(6),
          t2: this.rf.rf_reg(7),
          a0: this.rf.rf_reg(10),
          t3: this.rf.rf_reg(28),
        },
        upgrades: {
          speed: { lvl: this.rf.rf_upg_level(0), cost: this.rf.rf_upg_cost(0) },
          fade: { lvl: this.rf.rf_upg_level(1), cost: this.rf.rf_upg_cost(1) },
          cap: { lvl: this.rf.rf_upg_level(2), cost: this.rf.rf_upg_cost(2) },
          gyro: { lvl: this.rf.rf_upg_level(3), cost: this.rf.rf_upg_cost(3) },
          lidar: { lvl: this.rf.rf_upg_level(4), cost: this.rf.rf_upg_cost(4) },
          cooler: { lvl: this.rf.rf_upg_level(5), cost: this.rf.rf_upg_cost(5) },
          bank_unlocked: this.rf.rf_bank_unlocked() === 1,
          core1_unlocked: this.rf.rf_core1_unlocked() === 1,
          ores_unlocked: ORE_NAMES.filter((_, i) => (this.rf.rf_ore_mask() >>> i) & 1),
        },
        buses: {
          drill_unlocked: this.rf.rf_drill_unlocked() === 1,
          spi_unlocked: this.rf.rf_spi_unlocked() === 1,
          uart_unlocked: this.rf.rf_uart_unlocked() === 1,
        },
        recon: {
          phase: this.rf.rf_recon_phase ? this.rf.rf_recon_phase() : 0,
          x: this.rf.rf_recon_x ? this.rf.rf_recon_x() : 0,
          y: this.rf.rf_recon_y ? this.rf.rf_recon_y() : 0,
          scanned: this.rf.rf_recon_scanned ? this.rf.rf_recon_scanned() : 0,
          total: this.rf.rf_recon_total ? this.rf.rf_recon_total() : 0,
          locked: this.rf.rf_recon_locked ? this.rf.rf_recon_locked() === 1 : false,
          seed: this.rf.rf_seed_nonce ? this.rf.rf_seed_nonce() : 0,
        },
        program: this.getDroneProgram(),
        board_ascii: this.getDroneBoardAscii(),
      },
      memtree: {
        active_region: this.rf.mt_w_active_region(),
        repaired_mask: this.rf.mt_w_repaired_mask() >>> 0,
        repaired_count: this.countRepairedRegions(),
        total_regions: this.rf.mt_w_region_count(),
        regions,
        insn_groups: insnGroups,
        upgrades: unlocks,
        unlocks,
      },
      course: {
        total_puzzles: this.core.puzzle_count(),
        chapters_done: chaptersDone,
      },
      register_mastery: this.regMastery.getSummary(),
    };
  }
}

// ---------- Course Assembly Helper (maps text instructions to core.wasm palette indices) ----------

function parseCourseLine(line, core, coreStr, labels) {
  const cleaned = line.replace(/(?:#|\/\/).*$/, '').trim();
  if (!cleaned) return { empty: true };
  if (/^[A-Za-z_]\w*:$/.test(cleaned)) return { empty: true };
  const toks = cleaned.split(/[\s,]+/).filter(Boolean);
  const mn = toks[0].toLowerCase();
  const nPal = core.pal_count();
  let palIdx = -1;
  for (let i = 0; i < nPal; i++) {
    if (coreStr('pal_name', i).toLowerCase() === mn) { palIdx = i; break; }
  }
  if (palIdx < 0) return { error: `Unknown course instruction "${mn}"` };
  if (!core.pal_allowed(palIdx)) return { error: `Instruction "${mn}" is not allowed on this puzzle.` };

  const nargs = core.pal_nargs(palIdx);
  const args = [];
  const regMap = {
    x0: 0, zero: 0, x1: 1, ra: 1, x2: 2, sp: 2, x3: 3, gp: 3, x4: 4, tp: 4,
    x5: 5, t0: 5, x6: 6, t1: 6, x7: 7, t2: 7, x8: 8, s0: 8, fp: 8, x9: 9, s1: 9,
    x10: 10, a0: 10, x11: 11, a1: 11, x12: 12, a2: 12, x13: 13, a3: 13,
    x14: 14, a4: 14, x15: 15, a5: 15, x16: 16, a6: 16, x17: 17, a7: 17,
    v0: 0, v1: 1, v2: 2, v3: 3,
  };
  for (let k = 0; k < nargs; k++) {
    const raw = (toks[k + 1] || '').trim();
    const low = raw.toLowerCase();
    const kind = core.pal_kind(palIdx, k); // OPK: 1=REG, 2=IMM, 3=LABEL, 4=VREG, 5=CSR
    const isReg = (kind === 1 || kind === 4);
    if (isReg && Object.prototype.hasOwnProperty.call(regMap, low)) {
      args.push(regMap[low]);
    } else if (isReg && /^x(\d+)$/.test(low)) {
      args.push(parseInt(low.slice(1), 10));
    } else if (isReg && /^v(\d+)$/.test(low)) {
      args.push(parseInt(low.slice(1), 10));
    } else if (labels && Object.prototype.hasOwnProperty.call(labels, low)) {
      args.push(labels[low]);
    } else {
      const n = parseIntLit(raw, null, null, 0, 1);
      if (Number.isNaN(n)) return { error: `Bad argument "${raw}" at position ${k + 1} in "${cleaned}"` };
      args.push(n);
    }
  }
  return { palIdx, args };
}

// ---------- Documentation Markdown for Resource & docs_lookup ----------

const DOCS_MARKDOWN = `# BURNOUT Command Reference & Control Flow Guide

## Control Flow, Loops & Conditionals (Tutorial: Course Chapter 2, puzzles 26..30)
- Unconditional loop: \`j loop\` (or byte offset \`j -8\`). Always place one-time setup (\`li\`, \`jal ra, drill_init\`) ABOVE \`loop:\`.
- Conditional branches:
  - \`beq rs1, rs2, target\` — jump if rs1 == rs2
  - \`bne rs1, rs2, target\` — jump if rs1 != rs2 (countdown / skip)
  - \`blt rs1, rs2, target\` — jump if signed rs1 < rs2 (for-loops / negative check)
  - \`bge rs1, rs2, target\` — jump if signed rs1 >= rs2 (max / bounds check)

## Drone Sandbox Commands (RV32I / ARM64)
- Data/Math: \`li rd, imm\`, \`mv rd, rs1\`, \`addi rd, rs1, imm\`, \`add rd, rs1, rs2\`, \`sub rd, rs1, rs2\`, \`nop\`
- Bitwise: \`andi\`, \`slli\`, \`srli\`, \`or\`, \`xor\`
- Flow: \`j\`, \`beq\`, \`bne\`, \`blt\`, \`bge\`, \`jal ra, target\`, \`ret\` (\`jalr x0, 0(ra)\`)
- MMIO (\`lw rd, SLOT(gp)\` / \`sw rs2, SLOT(gp)\`):
  MOVE(0: NORTH=0,EAST=1,SOUTH=2,WEST=3), REPAIR(4), SENSE(8: 1=alive,0=dead,-1=short),
  TICKS(12), POSX(16), ROWMASK(20), CELL(24), VAL(28), GPIO(32), SPI(36), UART(40),
  BANK(44), MOVED(48), SCAN(52), STRESS(56), RECON(60), WALLS(64). Supports st1m {v0.4s}, x2 and ctz rd, rs1.
- Bus ROMs: \`jal ra, drill_init\` (256), \`scanner_read\` (512), \`beacon_tx\` (768), \`has_moved\` (1024).

## Memory Tree Commands & MMIO
- Starter (1-row regions 0..3): \`a0\` starts loaded with \`BAD\` and writes back automatically on exit.
  - Region 0 (Flipped): \`xori a0, a0, 1\`
  - Region 1 (Stuck-at-1): \`andi a0, a0, 5\`
  - Region 2 (Stuck-at-0): \`ori a0, a0, 0xA5\`
  - Region 3 (Shifted): \`srli a0, a0, 2\`
- Multi-row regions (4..9): use \`li t0, 0\`, \`lw t3, ROWS(gp)\`, \`sw t0, ROW(gp)\`, \`lw a0, BAD(gp)\`,
  \`lw a1, GOOD(gp)\`, \`lw t1, HOLE(gp)\`, \`lw t1, REMAP(gp)\`, \`lw t1, STRIDE(gp)\`, \`lw a1, PARITY(gp)\`, \`sw a0, BAD(gp)\`.
- Live feedback: \`memtree_run_program\` returns \`OUT\` binary, hex, and exact \`out_bits_off\` vs \`GOOD\`.
`;

// ---------- MCP Tool Definitions ----------

const TOOLS = [
  {
    name: 'game_new_blank',
    description: 'Reset the entire BURNOUT session to a completely blank fresh state (0 Bytes, Drone Tier 0, 1x1 grid, Region 0, empty programs, fresh course).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'game_get_state',
    description: 'Inspect complete game state: Bytes, Drone position/regs/board/program/upgrades/gates, all 10 Memory Tree regions, Unlock Tree 0..9, Buses, and Course progress.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'drone_set_program',
    description: 'Write the Drone Sandbox assembly program from text (supports RV32I/ARM64, labels like loop:, # comments, 0x/0b literals, NORTH/EAST/SOUTH/WEST, MMIO slots). Strictly enforces unlocked Drone Tier ops.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Multiline assembly program text' },
        apply: { type: 'boolean', description: 'Apply immediately to live Drone field (default true)' },
      },
      required: ['code'],
    },
  },
  {
    name: 'drone_edit_line',
    description: 'Insert, replace, move up/down, delete, or clear individual lines in the Drone Code editor.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['insert', 'replace', 'move', 'delete', 'clear'] },
        index: { type: 'integer', description: '0-based line index' },
        delta: { type: 'integer', description: 'For move: -1 (up) or +1 (down)' },
        asm: { type: 'string', description: 'Single assembly instruction for insert/replace' },
        apply: { type: 'boolean', description: 'Apply to live Drone field (default true)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'drone_step',
    description: 'Step the live Drone simulation by N ticks (1..5000). Earns single-currency Bytes, updates rate/stress/board, and returns state snapshot.',
    inputSchema: {
      type: 'object',
      properties: {
        ticks: { type: 'integer', minimum: 1, maximum: 5000, description: 'Number of ticks to advance (default 32)' },
      },
    },
  },
  {
    name: 'drone_reset',
    description: 'Reset Drone to (0,0) and recharge capacitor while keeping Bytes, unlocks, and program.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'drone_unlock_tier',
    description: 'Unlock the next Drone Code Tier (enforces joined Hardware Region prerequisite + Byte cost).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'drone_buy_upgrade',
    description: 'Buy a Drone hardware/grid/sensor/cell upgrade using Bytes.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: [
            'field', 'speed', 'fade', 'cap', 'gyro', 'lidar', 'cooler',
            'ore_1', 'ore_2', 'ore_3', 'ore_4', 'ore_5', 'ore_6',
            'bank', 'core1', 'reroll', 'arm64', 'arm64_tier',
          ],
        },
      },
      required: ['kind'],
    },
  },
  {
    name: 'drone_set_mode',
    description: 'Switch Drone architecture (rv32i/arm64), active DRAM bank (0/1), Core-1 mode (0/1), or relax thermal stress.',
    inputSchema: {
      type: 'object',
      properties: {
        arch: { type: 'string', enum: ['rv32i', 'arm64'] },
        bank: { type: 'integer', enum: [0, 1] },
        core1_mode: { type: 'integer', enum: [0, 1] },
        relax: { type: 'integer', minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: 'memtree_inspect',
    description: 'Inspect a Memory Tree region (0..9): fault type, hint, budget/par, gate checklist, current program, and word-by-word BAD/GOOD/OUT bitcode diff.',
    inputSchema: {
      type: 'object',
      properties: {
        region_id: { type: 'integer', minimum: 0, maximum: 9 },
      },
    },
  },
  {
    name: 'memtree_select_region',
    description: 'Select active Memory Tree region (0..9).',
    inputSchema: {
      type: 'object',
      properties: { region_id: { type: 'integer', minimum: 0, maximum: 9 } },
      required: ['region_id'],
    },
  },
  {
    name: 'memtree_power_region',
    description: 'Pay stabilization Bytes to power up a Memory Tree region (requires prior region repaired, required Unlock Tree ops, and required Drone Code Tier).',
    inputSchema: {
      type: 'object',
      properties: { region_id: { type: 'integer', minimum: 0, maximum: 9 } },
      required: ['region_id'],
    },
  },
  {
    name: 'memtree_set_program',
    description: 'Set the active Memory Tree region RV32I program from text (supports labels, 0x/0b literals, MMIO slots BAD(gp)..STRIDE(gp)). Strictly enforces Unlock Tree op gates.',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string' } },
      required: ['code'],
    },
  },
  {
    name: 'memtree_edit_line',
    description: 'Insert, move up/down, delete, or clear individual lines in the Memory Tree program editor.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['insert', 'move', 'delete', 'clear'] },
        index: { type: 'integer' },
        delta: { type: 'integer', description: 'For move: -1 (up) or +1 (down)' },
        asm: { type: 'string', description: 'Single RV32I line for insert' },
      },
      required: ['action'],
    },
  },
  {
    name: 'memtree_run_program',
    description: 'Run the active Memory Tree program. Returns outcome (INCOMPLETE/OVER_BUDGET/OK/PAR/LOCKED), ticks, Bytes earned, board expansion, and live OUT bitcode diff vs GOOD.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'game_set_tolerance',
    description: 'Set Difficulty Tolerance (120=Hard 2.0x, 150=Normal 1.5x, 200=Relaxed 1.2x, 400=Easy 1.0x). Free to change anytime.',
    inputSchema: {
      type: 'object',
      properties: { tolerance: { type: 'integer', minimum: 120, maximum: 400 } },
      required: ['tolerance'],
    },
  },
  {
    name: 'memtree_buy_unlock',
    description: 'Buy an optional earnings-only Byte upgrade (0..7). Only boosts Byte earnings; never changes budgets, instructions, or CPU boot.',
    inputSchema: {
      type: 'object',
      properties: { unlock_id: { type: 'integer', minimum: 0, maximum: 7 } },
      required: ['unlock_id'],
    },
  },
  {
    name: 'memtree_boot_cpu',
    description: 'Attempt final Mainframe CPU Boot (requires all 10 memory regions repaired; 0 upgrades required).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'bus_state',
    description: 'Inspect Hardware Bus bit-bang puzzle state (steps 0..4 I2C Drill, 5 SPI Scanner, 6 UART Beacon, waveform trace, unlock status).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'bus_run',
    description: 'Load a Hardware Bus step (0..6), write an RV32I bit-bang program, run it up to 400 ticks, and inspect waveform match & bus unlock status.',
    inputSchema: {
      type: 'object',
      properties: {
        step: { type: 'integer', minimum: 0, maximum: 6 },
        code: { type: 'string', description: 'RV32I bit-bang program text (uses GPIO/SPI/UART(gp))' },
      },
      required: ['step', 'code'],
    },
  },
  {
    name: 'course_list',
    description: 'List interactive tutorial puzzles from core.wasm (0..66), optionally filtered by chapter (0..9, e.g. chapter=2 for Control Flow & Loops).',
    inputSchema: {
      type: 'object',
      properties: {
        chapter: { type: 'integer', minimum: 0, maximum: 9 },
      },
    },
  },
  {
    name: 'course_inspect',
    description: 'Select and inspect a Course puzzle (0..66): title, chapter, intro, goal, hint, allowed instruction palette, test inputs/outputs.',
    inputSchema: {
      type: 'object',
      properties: {
        puzzle_index: { type: 'integer', minimum: 0, maximum: 66 },
      },
      required: ['puzzle_index'],
    },
  },
  {
    name: 'course_run',
    description: 'Write a solution to a Course puzzle (0..66) as assembly lines and run the official grading checker. Marks chapter complete in Memory Tree when passed.',
    inputSchema: {
      type: 'object',
      properties: {
        puzzle_index: { type: 'integer', minimum: 0, maximum: 66 },
        lines: { type: 'array', items: { type: 'string' }, description: 'List of RV32I assembly lines' },
      },
      required: ['puzzle_index', 'lines'],
    },
  },
  {
    name: 'docs_lookup',
    description: 'Search or read the BURNOUT command reference, MMIO slot map, and Control Flow & Loops tutorial guide.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional keyword to filter lines (omit for full manual)' },
      },
    },
  },
  {
    name: 'register_mastery',
    description: 'Inspect per-register usage statistics and weighted facet mastery across x0, ra, sp, gp, t0..t3, a0, a1.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'ui_state',
    description: 'Inspect or derive the Refresh phone UI layout for a given flat view-state object (screen, sheet, overlay, regsOpen, ghost, ghostEnabled, helpStep, theme).',
    inputSchema: {
      type: 'object',
      properties: {
        screen: { type: 'string', enum: SCREENS },
        sheet: { type: 'string', enum: SHEETS },
        overlay: { type: 'string', enum: OVERLAYS },
        regsOpen: { type: 'boolean' },
        ghost: { type: 'boolean' },
        ghostEnabled: { type: 'boolean' },
        helpStep: { type: 'integer', minimum: 0, maximum: 4 },
        theme: { type: 'string', enum: THEMES },
      },
    },
  },
];

// ---------- Tool Execution Router ----------

const session = new BurnoutSession();

function callTool(name, args = {}) {
  switch (name) {
    case 'game_new_blank':
      return session.resetBlank();

    case 'game_get_state':
      return session.getFullState();

    case 'drone_set_program': {
      const res = assembleDroneProgram(args.code, session.rf, true);
      if (res.error) return { ok: false, error: res.error };
      session.rf.rf_clear();
      for (let i = 0; i < res.insns.length; i++) {
        const ins = res.insns[i];
        session.rf.rf_insert(i, ins.op, ins.rd, ins.rs1, ins.rs2, ins.imm);
      }
      if (args.apply !== false) {
        session.rf.rf_farm_apply();
        session.recordDroneProgMastery();
      }
      return { ok: true, applied: args.apply !== false, program: session.getDroneProgram() };
    }

    case 'drone_edit_line': {
      const act = args.action;
      if (act === 'clear') {
        session.rf.rf_clear();
      } else if (act === 'delete') {
        if (!session.rf.rf_delete(args.index | 0)) return { ok: false, error: 'Delete failed (index out of range).' };
      } else if (act === 'move') {
        if (!session.rf.rf_move(args.index | 0, args.delta | 0)) return { ok: false, error: 'Move failed (out of bounds).' };
      } else if (act === 'insert' || act === 'replace') {
        const idx = args.index != null ? (args.index | 0) : session.rf.rf_prog_len();
        const parsed = parseDroneAsmLine(args.asm || '', null, idx * 4, session.rf.rf_arch_mode() === 1);
        if (parsed.empty || parsed.error) return { ok: false, error: parsed.error || 'Empty instruction' };
        if (!session.rf.rf_op_unlocked(parsed.op, parsed.rs1, parsed.imm)) {
          return { ok: false, error: `"${args.asm}" is locked at Drone Tier ${session.rf.rf_unlocked_tier()}.` };
        }
        const ok = act === 'insert'
          ? session.rf.rf_insert(idx, parsed.op, parsed.rd, parsed.rs1, parsed.rs2, parsed.imm)
          : session.rf.rf_set(idx, parsed.op, parsed.rd, parsed.rs1, parsed.rs2, parsed.imm);
        if (!ok) return { ok: false, error: `${act} failed (line cap or invalid index).` };
      }
      if (args.apply !== false) {
        session.rf.rf_farm_apply();
        session.recordDroneProgMastery();
      }
      return { ok: true, applied: args.apply !== false, program: session.getDroneProgram() };
    }

    case 'drone_step': {
      const ticks = Math.max(1, Math.min(5000, Number(args.ticks) || 32));
      const startBytes = session.rf.mt_w_recovered_bytes() >>> 0;
      let lastStatus = 0;
      let ran = 0;
      for (let i = 0; i < ticks; i++) {
        lastStatus = session.stepDroneOnce();
        ran++;
        if (lastStatus === 2 || lastStatus === 3) break;
      }
      const endBytes = session.rf.mt_w_recovered_bytes() >>> 0;
      const statusNames = ['READY', 'WON', 'HALT', 'LOW_POWER'];
      return {
        ok: true,
        ticks_executed: ran,
        bytes_earned: endBytes - startBytes,
        bytes_total: endBytes,
        status: lastStatus,
        status_name: statusNames[lastStatus] || String(lastStatus),
        pc: session.rf.rf_pc(),
        pos: { x: session.rf.rf_drone_x(), y: session.rf.rf_drone_y(), dir: session.rf.rf_drone_dir() },
        rate_bytes_per_tick: session.rf.rf_rate_x10() / 10,
        alive_cells: session.rf.rf_alive(),
        stress: session.rf.rf_stress(),
        regs: {
          t0: session.rf.rf_reg(5), t1: session.rf.rf_reg(6), t2: session.rf.rf_reg(7),
          a0: session.rf.rf_reg(10), t3: session.rf.rf_reg(28),
        },
        board_ascii: session.getDroneBoardAscii(),
      };
    }

    case 'drone_reset':
      session.rf.rf_reset();
      return { ok: true, pos: { x: session.rf.rf_drone_x(), y: session.rf.rf_drone_y() }, pc: session.rf.rf_pc() };

    case 'drone_unlock_tier': {
      const next = session.rf.rf_unlocked_tier() + 1;
      if (next >= session.rf.rf_tier_count()) return { ok: false, error: 'Already at max Drone Tier.' };
      const gate = session.droneTierGate(next);
      if (!gate.met) {
        return {
          ok: false,
          error: `Joined gate: repair Hardware Region ${gate.reqRid} (${session.mtStr('mt_w_reg_title', gate.reqRid)}) before unlocking Drone Tier ${next}.`,
        };
      }
      const cost = session.rf.rf_next_cost();
      const ok = session.rf.rf_unlock_next() === 1;
      if (!ok) return { ok: false, error: `Not enough Bytes (need ${cost} B, have ${session.rf.rf_bank_power()} B).` };
      session.syncMtBytesFromRfBank();
      return {
        ok: true,
        unlocked_tier: session.rf.rf_unlocked_tier(),
        tier_name: TIER_NAMES[session.rf.rf_unlocked_tier()] || '',
        bytes_remaining: session.rf.mt_w_recovered_bytes() >>> 0,
      };
    }

    case 'drone_buy_upgrade': {
      const k = String(args.kind || '');
      let ok = false;
      if (k === 'field') {
        const nextF = session.rf.rf_field_tier() + 1;
        const gate = session.fieldTierGate(nextF);
        if (!gate.met) return { ok: false, error: `Joined gate: repair ${gate.reqFixed} Memory Regions first (currently ${gate.fixed}).` };
        ok = session.rf.rf_buy_field() === 1;
      } else if (/^ore_[1-6]$/.test(k)) {
        ok = session.rf.rf_buy_ore(parseInt(k.slice(4), 10)) === 1;
      } else if (k === 'bank') {
        ok = session.rf.rf_buy_bank() === 1;
      } else if (k === 'core1') {
        ok = session.rf.rf_buy_core1() === 1;
      } else if (k === 'reroll') {
        ok = session.rf.rf_buy_reroll() === 1;
      } else if (k === 'arm64') {
        ok = session.rf.rf_buy_arm64() === 1;
      } else if (k === 'arm64_tier') {
        ok = session.rf.rf_unlock_arm64_next() === 1;
      } else {
        const upgMap = { speed: 0, fade: 1, cap: 2, gyro: 3, lidar: 4, cooler: 5 };
        if (Object.prototype.hasOwnProperty.call(upgMap, k)) {
          ok = session.rf.rf_buy_upg(upgMap[k]) === 1;
        } else {
          return { ok: false, error: `Unknown upgrade kind "${k}".` };
        }
      }
      if (!ok) return { ok: false, error: `Cannot buy "${k}" (not enough Bytes, maxed out, or prerequisites missing).` };
      session.syncMtBytesFromRfBank();
      return { ok: true, bought: k, grid: `${session.rf.rf_w()}x${session.rf.rf_h()}`, bytes_remaining: session.rf.mt_w_recovered_bytes() >>> 0 };
    }

    case 'drone_set_mode': {
      if (args.arch) {
        const want = args.arch === 'arm64' ? 1 : 0;
        if (!session.rf.rf_set_arch(want)) return { ok: false, error: 'ARM64 not unlocked yet.' };
      }
      if (args.bank != null) session.rf.rf_set_bank(args.bank | 0);
      if (args.core1_mode != null) session.rf.rf_set_core1_mode(args.core1_mode | 0);
      if (args.relax != null) session.rf.rf_relax(args.relax | 0);
      return {
        ok: true,
        arch: session.rf.rf_arch_mode() === 1 ? 'ARM64' : 'RV32I',
        active_bank: session.rf.rf_active_bank(),
        core1_mode: session.rf.rf_core1_mode(),
        stress: session.rf.rf_stress(),
      };
    }

    case 'memtree_inspect':
      return session.inspectRegion(args.region_id);

    case 'memtree_select_region': {
      const ok = session.rf.mt_w_select_region(args.region_id | 0) === 1;
      if (!ok) return { ok: false, error: `Invalid region_id ${args.region_id}` };
      return session.inspectRegion(args.region_id | 0);
    }

    case 'memtree_power_region': {
      const r = args.region_id | 0;
      const dt = session.rf.rf_unlocked_tier();
      const ok = session.rf.mt_w_power_region(r, dt) === 1;
      if (!ok) {
        return { ok: false, error: 'Region gate or Byte requirement not met.', region: session.inspectRegion(r) };
      }
      session.syncRfBankToMtBytes(session.rf.mt_w_recovered_bytes());
      session.rf.mt_w_select_region(r);
      return { ok: true, region: session.inspectRegion(r) };
    }

    case 'memtree_set_program': {
      const res = assembleMtProgram(args.code, session.rf);
      if (res.error) return { ok: false, error: res.error };
      session.rf.mt_w_prog_clear();
      for (const ins of res.insns) {
        if (!session.rf.mt_w_prog_push(ins.op, ins.rd, ins.rs1, ins.rs2, ins.imm)) {
          return { ok: false, error: 'Program cap reached or locked op.' };
        }
      }
      return { ok: true, program: session.getMemTreeProgram() };
    }

    case 'memtree_edit_line': {
      const act = args.action;
      if (act === 'clear') {
        session.rf.mt_w_prog_clear();
      } else if (act === 'delete') {
        session.rf.mt_w_prog_del(args.index | 0);
      } else if (act === 'move') {
        if (!session.rf.mt_w_prog_move(args.index | 0, args.delta | 0)) {
          return { ok: false, error: 'Move failed (out of bounds).' };
        }
      } else if (act === 'insert') {
        const idx = args.index != null ? (args.index | 0) : session.rf.mt_w_prog_len();
        const parsed = parseMtAsmLine(args.asm || '', null, idx);
        if (parsed.empty || parsed.error) return { ok: false, error: parsed.error || 'Empty line' };
        if (!session.rf.mt_w_op_unlocked(parsed.op)) return { ok: false, error: `"${args.asm}" is locked in Unlock Tree.` };
        if (!session.rf.mt_w_prog_insert(idx, parsed.op, parsed.rd, parsed.rs1, parsed.rs2, parsed.imm)) {
          return { ok: false, error: 'Insert failed.' };
        }
      }
      return { ok: true, program: session.getMemTreeProgram() };
    }

    case 'game_set_tolerance': {
      const tol = session.rf.mt_w_tolerance_set(args.tolerance | 0);
      if (session.core.settings_tolerance_set) session.core.settings_tolerance_set(tol);
      return {
        ok: true,
        tolerance: tol,
        diff_mult_x100: session.rf.mt_w_diff_mult(),
      };
    }

    case 'memtree_run_program': {
      const rid = session.rf.mt_w_active_region();
      const progSnap = [];
      const plen = session.rf.mt_w_prog_len();
      for (let i = 0; i < plen; i++) {
        progSnap.push({
          op: session.rf.mt_w_prog_get_op(i),
          rd: session.rf.mt_w_prog_get_rd(i),
          rs1: session.rf.mt_w_prog_get_rs1(i),
          rs2: session.rf.mt_w_prog_get_rs2(i),
          imm: session.rf.mt_w_prog_get_imm(i),
        });
      }
      const outcome = session.rf.mt_w_run_prog();
      if (outcome !== 4 && progSnap.length) session.regMastery.recordMemTreeOps(progSnap);
      const progSize = session.rf.mt_w_last_prog_size();
      const budgetSize = session.rf.mt_w_last_budget_size();
      const parSize = session.rf.mt_w_last_par_size();
      const steps = session.rf.mt_w_last_used();
      const bounty = session.rf.mt_w_last_bounty();
      const effX1000 = session.rf.mt_w_last_eff_x1000();
      const isStar = session.rf.mt_w_last_is_star() === 1;
      const tooLongHint = session.rf.mt_w_last_too_long_hint() === 1;
      const nextR = session.rf.mt_w_last_next();
      let gridExpanded = false;
      if (outcome === 2 || outcome === 3) {
        session.syncRfBankToMtBytes(session.rf.mt_w_recovered_bytes());
        gridExpanded = session.syncBoardGridFromMemTree();
      }
      return {
        ok: outcome === 2 || outcome === 3 || outcome === 5,
        region_ran: rid,
        outcome: MT_OUTCOME_NAMES[outcome] || String(outcome),
        quiz_step: session.rf.mt_w_quiz_step(rid),
        quiz_total: session.rf.mt_w_quiz_total(rid),
        quiz_mistakes: session.rf.mt_w_quiz_mistakes(rid),
        prog_size: progSize,
        budget_size: budgetSize,
        par_size: parSize,
        steps,
        eff_x1000: effX1000,
        is_star: isStar,
        too_long_loop_hint: tooLongHint,
        tolerance: session.rf.mt_w_tolerance_get(),
        diff_mult_x100: session.rf.mt_w_diff_mult(),
        used_ticks: steps,
        budget_ticks: budgetSize,
        bounty_bytes: bounty,
        bytes_total: session.rf.mt_w_recovered_bytes() >>> 0,
        next_region: nextR,
        grid_expanded: gridExpanded,
        grid: `${session.rf.rf_w()}x${session.rf.rf_h()}`,
        region_feedback: session.inspectRegion(rid),
      };
    }

    case 'memtree_buy_unlock': {
      const u = args.unlock_id | 0;
      const ok = session.rf.mt_w_buy_upgrade(u) === 1;
      if (!ok) {
        return {
          ok: false,
          error: `Cannot buy earnings upgrade ${u} (${session.mtStr('mt_w_upgrade_name', u)}): need ${session.rf.mt_w_upgrade_cost(u)} B and parent upgrade.`,
          bytes: session.rf.mt_w_recovered_bytes() >>> 0,
        };
      }
      session.syncRfBankToMtBytes(session.rf.mt_w_recovered_bytes());
      return {
        ok: true,
        unlock_id: u,
        name: session.mtStr('mt_w_upgrade_name', u),
        level: session.rf.mt_w_upgrade_lvl(u),
        bytes_remaining: session.rf.mt_w_recovered_bytes() >>> 0,
      };
    }

    case 'memtree_boot_cpu': {
      const ok = session.rf.mt_w_boot_cpu() === 1;
      return {
        ok,
        cpu_booted: session.rf.mt_w_cpu_booted() === 1,
        repaired_mask: session.rf.mt_w_repaired_mask() >>> 0,
        repaired_regions: session.countRepairedRegions(),
        required_regions: 13,
      };
    }

    case 'bus_state': {
      const n = session.rf.i2c_w_prog_len();
      const prog = [];
      for (let i = 0; i < n; i++) prog.push(session.rfStr('i2c_w_fmt_instr', i));
      const tl = session.rf.i2c_w_trace_len();
      const tgt = session.rf.i2c_w_tgt_len();
      let sda = '', scl = '', tSda = '', tScl = '';
      for (let i = 0; i < Math.min(tl, 64); i++) { sda += session.rf.i2c_w_trace_sda(i); scl += session.rf.i2c_w_trace_scl(i); }
      for (let i = 0; i < Math.min(tgt, 64); i++) { tSda += session.rf.i2c_w_tgt_sda(i); tScl += session.rf.i2c_w_tgt_scl(i); }
      return {
        step_idx: session.rf.i2c_w_step_idx(),
        done_mask: session.rf.i2c_w_done_mask(),
        drill_unlocked: session.rf.i2c_w_drill_ok() === 1,
        status: session.rf.i2c_w_status(),
        program: prog,
        trace: { sda, scl },
        target: { sda: tSda, scl: tScl },
      };
    }

    case 'bus_run': {
      const st = args.step | 0;
      session.rf.i2c_w_load(st);
      session.rf.i2c_w_clear();
      const res = assembleDroneProgram(args.code, session.rf, false);
      if (res.error) return { ok: false, error: res.error };
      for (let i = 0; i < res.insns.length; i++) {
        const ins = res.insns[i];
        session.rf.i2c_w_insert(i, ins.op, ins.rd, ins.rs1, ins.rs2, ins.imm);
      }
      session.rf.i2c_w_reset();
      let guard = 0;
      while (session.rf.i2c_w_status() === 0 && guard++ < 400) session.rf.i2c_w_step();
      return {
        ok: session.rf.i2c_w_status() === 1,
        step: st,
        ticks: guard,
        done_mask: session.rf.i2c_w_done_mask(),
        drill_unlocked: session.rf.i2c_w_drill_ok() === 1,
        state: callTool('bus_state'),
      };
    }

    case 'course_list': {
      const total = session.core.puzzle_count();
      const filterCh = args.chapter != null ? (args.chapter | 0) : -1;
      const list = [];
      for (let i = 0; i < total; i++) {
        const ch = session.core.puzzle_chapter(i);
        if (filterCh >= 0 && ch !== filterCh) continue;
        list.push({
          puzzle_index: i,
          chapter: ch,
          title: session.coreStr('puzzle_title', i),
          stars: session.core.stars_get(i),
        });
      }
      return { count: list.length, puzzles: list };
    }

    case 'course_inspect': {
      const idx = args.puzzle_index | 0;
      if (idx < 0 || idx >= session.core.puzzle_count()) return { ok: false, error: 'Invalid puzzle_index' };
      session.core.puzzle_select(idx);
      const pal = [];
      for (let i = 0; i < session.core.pal_count(); i++) {
        if (session.core.pal_allowed(i)) {
          pal.push({
            name: session.coreStr('pal_name', i),
            form: session.coreStr('pal_form', i),
            note: session.coreStr('pal_note', i),
          });
        }
      }
      const sets = [];
      const nsets = session.core.puzzle_nsets();
      for (let s = 0; s < nsets; s++) {
        session.core.dbg_reset(s);
        const regs = [];
        for (let r = 0; r < session.core.reg_count(); r++) {
          const role = session.core.reg_role(r);
          if (role !== 0) {
            regs.push({
              reg: session.coreStr('reg_name', r),
              role: role === 1 ? 'IN' : role === 2 ? 'OUT' : 'IN/OUT',
              val: session.core.reg_value(r) | 0,
              want: role >= 2 ? (session.core.reg_want(r) | 0) : undefined,
            });
          }
        }
        sets.push({ set: s, regs });
      }
      return {
        puzzle_index: idx,
        chapter: session.core.puzzle_chapter(idx),
        title: session.coreStr('puzzle_title', idx),
        intro: session.coreStr('puzzle_intro'),
        goal: session.coreStr('puzzle_goal'),
        hint: session.coreStr('puzzle_hint'),
        par_lines: session.core.puzzle_par_lines(),
        par_cycles: session.core.puzzle_par_cycles(),
        allowed_instructions: pal,
        test_sets: sets,
      };
    }

    case 'course_run': {
      const idx = args.puzzle_index | 0;
      if (idx < 0 || idx >= session.core.puzzle_count()) return { ok: false, error: 'Invalid puzzle_index' };
      session.core.puzzle_select(idx);
      session.core.prog_clear();
      const lines = Array.isArray(args.lines) ? args.lines : [];
      const labels = {};
      const entries = [];
      let lineIdx = 0;
      for (let i = 0; i < lines.length; i++) {
        let s = String(lines[i] || '').replace(/(?:#|\/\/).*$/, '').trim();
        if (!s) continue;
        const mLbl = s.match(/^([A-Za-z_]\w*):\s*(.*)$/);
        if (mLbl) {
          labels[mLbl[1].toLowerCase()] = lineIdx;
          s = mLbl[2].trim();
          if (!s) continue;
        }
        entries.push({ ln: i + 1, src: s });
        lineIdx++;
      }
      for (const e of entries) {
        const parsed = parseCourseLine(e.src, session.core, (fn, ...a) => session.coreStr(fn, ...a), labels);
        if (parsed.empty) continue;
        if (parsed.error) return { ok: false, error: `Line ${e.ln}: ${parsed.error}` };
        const at = session.core.prog_len();
        if (!session.core.prog_insert(at, parsed.palIdx)) return { ok: false, error: `Insert failed at line ${e.ln}` };
        for (let k = 0; k < parsed.args.length; k++) {
          session.core.prog_set_arg(at, k, parsed.args[k]);
        }
      }
      const stars = session.core.check();
      const msg = session.coreStr('check_msg');
      const passed = (stars & 1) !== 0;
      const ch = session.core.puzzle_chapter(idx);
      let chTotal = 0, chSolved = 0;
      if (passed) {
        session.core.stars_set(idx, stars);
        session.rf.mt_w_complete_chapter(ch);
      }
      for (let p = 0; p < session.core.puzzle_count(); p++) {
        if (session.core.puzzle_chapter(p) === ch) {
          chTotal++;
          if ((session.core.stars_get(p) & 1) !== 0) chSolved++;
        }
      }
      const quizTarget = Math.min(3, Math.max(1, chTotal));
      let quizPassed = false;
      if (passed && chSolved >= quizTarget) {
        session.rf.mt_w_pass_chapter_quiz(ch);
        quizPassed = true;
      }
      return {
        ok: passed,
        puzzle_index: idx,
        chapter: ch,
        stars_mask: stars,
        cycles: session.core.check_cycles(),
        message: msg,
        chapter_marked_complete: passed,
        chapter_solved_count: chSolved,
        chapter_quiz_target: quizTarget,
        chapter_quiz_passed: quizPassed,
        lesson_done_mask: session.rf.mt_w_lesson_done_mask() >>> 0,
        quiz_passed_mask: session.rf.mt_w_quiz_passed_mask() >>> 0,
      };
    }

    case 'docs_lookup': {
      const q = (args.query || '').trim().toLowerCase();
      if (!q) return { manual: DOCS_MARKDOWN };
      const hits = DOCS_MARKDOWN.split('\n').filter((l) => l.toLowerCase().includes(q));
      return { query: q, matches: hits.length ? hits : ['No direct match; call docs_lookup with no query for the full manual.'] };
    }

    case 'register_mastery':
      return session.regMastery.getSummary();

    case 'ui_state': {
      const next = mergeUi(DEFAULT_UI, args || {});
      return { ui: next, derived: deriveUi(next) };
    }

    default:
      throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32601 });
  }
}

// ---------- JSON-RPC 2.0 MCP Server over stdio ----------

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function handleMessage(req) {
  if (!req || typeof req !== 'object') return;
  const { id, method, params } = req;

  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      const protocolVersion = (params && params.protocolVersion) || '2024-11-05';
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: 'burnout-mcp',
            version: '1.0.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params && params.name;
      const toolArgs = (params && params.arguments) || {};
      const out = callTool(toolName, toolArgs);
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
          isError: false,
        },
      });
      return;
    }

    if (method === 'resources/list') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: 'burnout://docs/commands',
              name: 'BURNOUT Command Reference & Control Flow Guide',
              description: 'Complete RV32I/ARM64 commands, MMIO slots, Bus ROMs, and Control Flow patterns.',
              mimeType: 'text/markdown',
            },
            {
              uri: 'burnout://state/summary',
              name: 'Live BURNOUT Game State',
              description: 'Current session JSON snapshot (Bytes, Drone, Memory Tree, Unlocks, Course).',
              mimeType: 'application/json',
            },
          ],
        },
      });
      return;
    }

    if (method === 'resources/read') {
      const uri = params && params.uri;
      if (uri === 'burnout://docs/commands') {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'text/markdown', text: DOCS_MARKDOWN }],
          },
        });
        return;
      }
      if (uri === 'burnout://state/summary') {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(session.getFullState(), null, 2) }],
          },
        });
        return;
      }
      send({ jsonrpc: '2.0', id, error: { code: -32002, message: `Unknown resource URI: ${uri}` } });
      return;
    }

    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (err) {
    send({
      jsonrpc: '2.0',
      id,
      error: {
        code: err.code || -32000,
        message: String(err && err.message ? err.message : err),
      },
    });
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handleMessage(JSON.parse(trimmed));
  } catch (err) {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: `Parse error: ${err.message}` } });
  }
});
