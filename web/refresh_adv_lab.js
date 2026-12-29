/* BURNOUT: Refresh — Advanced Pointer & Assembler Lab (P1–P9, A1–A10).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 *
 * Self-contained RV32I + ARM64/NEON assembler, step-bounded VM, multi-vector
 * verifiers, step debugger, and CSP-safe UI modal for the 19 advanced pointer & hardware idiom
 * exercises in refresh.html. */

const ADV_SAVE_KEY = 'burnout_adv_lab_v1';
let _activeTraceCfg = null;

const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const u32 = (v) => (v >>> 0);
const s32 = (v) => (v | 0);
const hex32 = (v) => '0x' + u32(v).toString(16).toUpperCase().padStart(8, '0');

/* ---------- Virtual Memory Bus (DRAM + Stack + MMIO + Fault Injection) ---------- */
export class AdvMemBus {
  constructor(opts = {}) {
    this.bytes = new Map();
    this.onMmioRead = opts.onMmioRead || null;
    this.onMmioWrite = opts.onMmioWrite || null;
    this.onBusRead = opts.onBusRead || null;
    this.onBusWrite = opts.onBusWrite || null;
    this.nullFault = false;
    this.allowNull = Boolean(opts.allowNull);
    this.writeLog = null;
  }
  snapshotWords(addrs) {
    const out = {};
    for (const rawA of addrs) {
      const a = u32(rawA);
      const b0 = this.bytes.get(a) || 0;
      const b1 = this.bytes.get(u32(a + 1)) || 0;
      const b2 = this.bytes.get(u32(a + 2)) || 0;
      const b3 = this.bytes.get(u32(a + 3)) || 0;
      out[a] = u32(b0 | (b1 << 8) | (b2 << 16) | (b3 << 24));
    }
    return out;
  }
  _checkAddr(addr) {
    const a = u32(addr);
    if (!this.allowNull && a < 0x1000) {
      this.nullFault = true;
      throw new Error(`NULL pointer fault at ${hex32(a)}`);
    }
    return a;
  }
  loadU8(addr) {
    const a = this._checkAddr(addr);
    if (a >= 0x10000000 && a < 0x10000040 && this.onMmioRead) return this.onMmioRead(a - 0x10000000) & 0xFF;
    return this.bytes.get(a) || 0;
  }
  loadS8(addr) {
    const v = this.loadU8(addr);
    return (v & 0x80) ? (v | 0xFFFFFF00) : v;
  }
  loadU16(addr) {
    const a = this._checkAddr(addr);
    return this.loadU8(a) | (this.loadU8(a + 1) << 8);
  }
  loadU32(addr) {
    const a = this._checkAddr(addr);
    if (a >= 0x10000000 && a < 0x10000040 && this.onMmioRead) return u32(this.onMmioRead(a - 0x10000000));
    if (this.onBusRead) {
      const ov = this.onBusRead(a, this);
      if (ov !== undefined) return u32(ov);
    }
    return u32(
      this.loadU8(a)
      | (this.loadU8(a + 1) << 8)
      | (this.loadU8(a + 2) << 16)
      | (this.loadU8(a + 3) << 24)
    );
  }
  storeU8(addr, val) {
    const a = this._checkAddr(addr);
    if (a >= 0x10000000 && a < 0x10000040 && this.onMmioWrite) { this.onMmioWrite(a - 0x10000000, val & 0xFF); return; }
    this.bytes.set(a, val & 0xFF);
    if (this.writeLog) this.writeLog.push({ addr: a, size: 1, val: val & 0xFF });
  }
  storeU16(addr, val) {
    const a = this._checkAddr(addr);
    this.storeU8(a, val & 0xFF);
    this.storeU8(a + 1, (val >>> 8) & 0xFF);
  }
  storeU32(addr, val) {
    const a = this._checkAddr(addr);
    const v = u32(val);
    if (a >= 0x10000000 && a < 0x10000040 && this.onMmioWrite) {
      this.onMmioWrite(a - 0x10000000, v);
      if (this.writeLog) this.writeLog.push({ addr: a, size: 4, val: v });
      return;
    }
    if (this.onBusWrite && this.onBusWrite(a, v, this) === true) return;
    this.storeU8(a, v & 0xFF);
    this.storeU8(a + 1, (v >>> 8) & 0xFF);
    this.storeU8(a + 2, (v >>> 16) & 0xFF);
    this.storeU8(a + 3, (v >>> 24) & 0xFF);
  }
}

/* ---------- RV32I Register Map & Parser ---------- */
const RV_REGS = {
  zero: 0, ra: 1, sp: 2, gp: 3, tp: 4,
  t0: 5, t1: 6, t2: 7, s0: 8, fp: 8, s1: 9,
  a0: 10, a1: 11, a2: 12, a3: 13, a4: 14, a5: 15, a6: 16, a7: 17,
  s2: 18, s3: 19, s4: 20, s5: 21, s6: 22, s7: 23, s8: 24, s9: 25, s10: 26, s11: 27,
  t3: 28, t4: 29, t5: 30, t6: 31,
};
for (let i = 0; i < 32; i++) RV_REGS['x' + i] = i;

const RV_MMIO_SYMS = {
  UART: 0x10,
  STATUS: 0x14,
  READY: 0x14,
  IRQ: 0x18,
  GPIO: 0x08,
};

function parseNum(tok) {
  const s = String(tok || '').trim().replace(/^#/, '').replace(/_/g, '');
  if (!s) return NaN;
  if (/^-?0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
  if (/^-?0b[01]+$/i.test(s)) {
    const neg = s.startsWith('-');
    const v = parseInt(s.replace(/^-?0b/i, ''), 2);
    return neg ? -v : v;
  }
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  return NaN;
}

function parseRvReg(tok) {
  const k = String(tok || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(RV_REGS, k)) return RV_REGS[k];
  throw new Error(`Unknown RV32I register "${tok}"`);
}

function parseRvMemOp(tok) {
  const m = String(tok || '').trim().match(/^([^()]+)\(([^()]+)\)$/);
  if (!m) throw new Error(`Expected imm(reg) memory operand, got "${tok}"`);
  const rawOff = m[1].trim();
  const off = Object.prototype.hasOwnProperty.call(RV_MMIO_SYMS, rawOff.toUpperCase())
    ? RV_MMIO_SYMS[rawOff.toUpperCase()]
    : parseNum(rawOff);
  if (!Number.isFinite(off)) throw new Error(`Invalid offset "${rawOff}"`);
  return { off, base: parseRvReg(m[2]) };
}

export function assembleRv32(src) {
  const lines = String(src || '').split(/\r?\n/);
  const labels = new Map();
  const rawInsns = [];
  for (let ln = 0; ln < lines.length; ln++) {
    let text = lines[ln].replace(/#.*$/, '').replace(/\/\/.*$/, '').trim();
    if (!text) continue;
    while (/^[A-Za-z0-9_.$]+:/.test(text)) {
      const m = text.match(/^([A-Za-z0-9_.$]+):\s*(.*)$/);
      labels.set(m[1], rawInsns.length);
      text = m[2].trim();
    }
    if (!text) continue;
    const m = text.match(/^([A-Za-z0-9_.]+)(?:\s+(.*))?$/);
    if (!m) throw new Error(`Line ${ln + 1}: syntax error "${text}"`);
    const op = m[1].toLowerCase();
    const args = m[2] ? m[2].split(',').map((a) => a.trim()).filter(Boolean) : [];
    rawInsns.push({ op, args, line: ln + 1, raw: text });
  }
  return { insns: rawInsns, labels };
}

export function runRv32(src, {
  regsInit = {},
  mem = new AdvMemBus(),
  maxSteps = 2000,
  onPreRun = null,
  allowBranches = true,
  mepc = 0xFFFFFFFC,
  recordTrace = false,
  maxTrace = 256,
  watchAddrs = null,
} = {}) {
  const { insns, labels } = assembleRv32(src);
  if (onPreRun) onPreRun({ insns, labels, mem, regsInit });

  const regs = new Uint32Array(32);
  let csrMepc = u32(mepc);
  let mretExecuted = false;
  const effTrace = recordTrace || Boolean(_activeTraceCfg && !_activeTraceCfg.captured);
  const effWatch = watchAddrs || (_activeTraceCfg ? _activeTraceCfg.watchAddrs : null);
  const trace = effTrace ? [] : null;
  const initMem = effTrace && Array.isArray(effWatch) ? mem.snapshotWords(effWatch) : null;
  if (effTrace && _activeTraceCfg) _activeTraceCfg.captured = true;
  for (const [k, v] of Object.entries(regsInit)) {
    const idx = typeof k === 'number' ? k : RV_REGS[k.toLowerCase()];
    if (idx !== undefined && idx !== 0) regs[idx] = u32(v);
  }
  const setReg = (r, v) => { if (r !== 0) regs[r] = u32(v); };

  const resolveTarget = (tok, pc) => {
    const t = String(tok || '').trim();
    if (labels.has(t)) return labels.get(t);
    const n = parseNum(t);
    if (Number.isFinite(n)) return pc + n;
    throw new Error(`Unknown branch/jump target "${tok}"`);
  };

  let pc = 0;
  let steps = 0;
  let branchCount = 0;
  const BRANCH_OPS = new Set(['beq', 'bne', 'blt', 'bge', 'bltu', 'bgeu']);

  while (pc >= 0 && pc < insns.length) {
    if (steps >= maxSteps) throw new Error(`Step limit exceeded (${maxSteps} steps — check for infinite loop)`);
    const { op, args, line, raw } = insns[pc];
    steps++;
    let nextPc = pc + 1;
    const stepWrites = trace && trace.length < maxTrace ? [] : null;
    if (stepWrites) mem.writeLog = stepWrites;

    try {
      if (BRANCH_OPS.has(op)) {
        branchCount++;
        if (!allowBranches) throw new Error(`Branch "${op}" is not allowed in this branchless exercise`);
      }
      switch (op) {
        case 'nop': break;
        case 'li': setReg(parseRvReg(args[0]), parseNum(args[1])); break;
        case 'mv': setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])]); break;
        case 'lui': {
          const imm = parseNum(args[1]);
          if (!Number.isFinite(imm)) throw new Error(`Invalid lui immediate "${args[1]}"`);
          setReg(parseRvReg(args[0]), (imm & 0xFFFFF) << 12);
          break;
        }
        case 'addi': setReg(parseRvReg(args[0]), s32(regs[parseRvReg(args[1])]) + parseNum(args[2])); break;
        case 'add':  setReg(parseRvReg(args[0]), s32(regs[parseRvReg(args[1])]) + s32(regs[parseRvReg(args[2])])); break;
        case 'sub':  setReg(parseRvReg(args[0]), s32(regs[parseRvReg(args[1])]) - s32(regs[parseRvReg(args[2])])); break;
        case 'xori': setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] ^ parseNum(args[2])); break;
        case 'andi': setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] & parseNum(args[2])); break;
        case 'ori':  setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] | parseNum(args[2])); break;
        case 'xor':  setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] ^ regs[parseRvReg(args[2])]); break;
        case 'and':  setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] & regs[parseRvReg(args[2])]); break;
        case 'or':   setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] | regs[parseRvReg(args[2])]); break;
        case 'slli': setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] << (parseNum(args[2]) & 31)); break;
        case 'srli': setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] >>> (parseNum(args[2]) & 31)); break;
        case 'srai': setReg(parseRvReg(args[0]), s32(regs[parseRvReg(args[1])]) >> (parseNum(args[2]) & 31)); break;
        case 'sll':  setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] << (regs[parseRvReg(args[2])] & 31)); break;
        case 'srl':  setReg(parseRvReg(args[0]), regs[parseRvReg(args[1])] >>> (regs[parseRvReg(args[2])] & 31)); break;
        case 'sra':  setReg(parseRvReg(args[0]), s32(regs[parseRvReg(args[1])]) >> (regs[parseRvReg(args[2])] & 31)); break;
        case 'slt':  setReg(parseRvReg(args[0]), s32(regs[parseRvReg(args[1])]) < s32(regs[parseRvReg(args[2])]) ? 1 : 0); break;
        case 'sltu': setReg(parseRvReg(args[0]), u32(regs[parseRvReg(args[1])]) < u32(regs[parseRvReg(args[2])]) ? 1 : 0); break;
        case 'slti': setReg(parseRvReg(args[0]), s32(regs[parseRvReg(args[1])]) < parseNum(args[2]) ? 1 : 0); break;
        case 'sltiu': setReg(parseRvReg(args[0]), u32(regs[parseRvReg(args[1])]) < u32(parseNum(args[2])) ? 1 : 0); break;
        case 'lw': {
          const { off, base } = parseRvMemOp(args[1]);
          setReg(parseRvReg(args[0]), mem.loadU32(u32(regs[base] + off)));
          break;
        }
        case 'lbu': {
          const { off, base } = parseRvMemOp(args[1]);
          setReg(parseRvReg(args[0]), mem.loadU8(u32(regs[base] + off)));
          break;
        }
        case 'lb': {
          const { off, base } = parseRvMemOp(args[1]);
          setReg(parseRvReg(args[0]), mem.loadS8(u32(regs[base] + off)));
          break;
        }
        case 'lhu': {
          const { off, base } = parseRvMemOp(args[1]);
          setReg(parseRvReg(args[0]), mem.loadU16(u32(regs[base] + off)));
          break;
        }
        case 'sw': {
          const { off, base } = parseRvMemOp(args[1]);
          mem.storeU32(u32(regs[base] + off), regs[parseRvReg(args[0])]);
          break;
        }
        case 'sb': {
          const { off, base } = parseRvMemOp(args[1]);
          mem.storeU8(u32(regs[base] + off), regs[parseRvReg(args[0])]);
          break;
        }
        case 'sh': {
          const { off, base } = parseRvMemOp(args[1]);
          mem.storeU16(u32(regs[base] + off), regs[parseRvReg(args[0])]);
          break;
        }
        case 'beq':  if (regs[parseRvReg(args[0])] === regs[parseRvReg(args[1])]) nextPc = resolveTarget(args[2], pc); break;
        case 'bne':  if (regs[parseRvReg(args[0])] !== regs[parseRvReg(args[1])]) nextPc = resolveTarget(args[2], pc); break;
        case 'blt':  if (s32(regs[parseRvReg(args[0])]) < s32(regs[parseRvReg(args[1])])) nextPc = resolveTarget(args[2], pc); break;
        case 'bge':  if (s32(regs[parseRvReg(args[0])]) >= s32(regs[parseRvReg(args[1])])) nextPc = resolveTarget(args[2], pc); break;
        case 'bltu': if (u32(regs[parseRvReg(args[0])]) < u32(regs[parseRvReg(args[1])])) nextPc = resolveTarget(args[2], pc); break;
        case 'bgeu': if (u32(regs[parseRvReg(args[0])]) >= u32(regs[parseRvReg(args[1])])) nextPc = resolveTarget(args[2], pc); break;
        case 'j': nextPc = resolveTarget(args[0], pc); break;
        case 'jal': {
          if (args.length === 1) {
            setReg(1, (pc + 1) * 4);
            nextPc = resolveTarget(args[0], pc);
          } else {
            setReg(parseRvReg(args[0]), (pc + 1) * 4);
            nextPc = resolveTarget(args[1], pc);
          }
          break;
        }
        case 'jalr': {
          const rd = parseRvReg(args[0]);
          const { off, base } = parseRvMemOp(args[1]);
          const targetByte = u32(regs[base] + off);
          setReg(rd, (pc + 1) * 4);
          if (targetByte === 0xFFFFFFFC) { nextPc = insns.length; break; }
          nextPc = Math.floor(targetByte / 4);
          break;
        }
        case 'ret': {
          const targetByte = regs[1];
          if (targetByte === 0xFFFFFFFC || targetByte === 0) { nextPc = insns.length; break; }
          nextPc = Math.floor(targetByte / 4);
          break;
        }
        case 'mret': {
          mretExecuted = true;
          if (csrMepc === 0xFFFFFFFC || csrMepc === 0) { nextPc = insns.length; break; }
          nextPc = Math.floor(csrMepc / 4);
          break;
        }
        case 'csrr': {
          const csr = String(args[1] || '').trim().toLowerCase();
          if (csr !== 'mepc') throw new Error(`Unsupported CSR "${args[1]}"`);
          setReg(parseRvReg(args[0]), csrMepc);
          break;
        }
        case 'csrw': {
          const csr = String(args[0] || '').trim().toLowerCase();
          if (csr !== 'mepc') throw new Error(`Unsupported CSR "${args[0]}"`);
          csrMepc = regs[parseRvReg(args[1])];
          break;
        }
        default:
          throw new Error(`Unsupported RV32I op "${op}"`);
      }
    } catch (err) {
      mem.writeLog = null;
      throw new Error(`Line ${line}: ${err.message}`);
    }
    mem.writeLog = null;
    if (stepWrites) {
      const memSnap = Array.isArray(effWatch) ? mem.snapshotWords(effWatch) : null;
      trace.push({ step: steps, pc, line, raw, regs: new Uint32Array(regs), memWrites: stepWrites, memSnap });
    }
    pc = nextPc;
  }
  const out = { regs, steps, insnCount: insns.length, branchCount, mem, labels, mretExecuted, mepc: csrMepc, trace, initMem };
  if (effTrace && _activeTraceCfg && !_activeTraceCfg.result) _activeTraceCfg.result = out;
  return out;
}

/* ---------- ARM64 + NEON Assembler & VM (for A5, A6) ---------- */
function parseArmReg(tok) {
  const s = String(tok || '').trim().toLowerCase();
  if (s === 'xzr' || s === 'wzr') return { idx: 31, is32: s.startsWith('w'), zero: true };
  if (s === 'sp') return { idx: 31, is32: false, zero: false };
  const m = s.match(/^([xw])(\d+)$/);
  if (!m) throw new Error(`Unknown ARM64 register "${tok}"`);
  const idx = parseInt(m[2], 10);
  if (idx < 0 || idx > 30) throw new Error(`Register out of range "${tok}"`);
  return { idx, is32: m[1] === 'w', zero: false };
}

function parseArmVec(tok) {
  const m = String(tok || '').trim().toLowerCase().match(/^\{?\s*v(\d+)(?:\.(4s|16b))?\s*\}?$/);
  if (!m) throw new Error(`Unknown NEON vector "${tok}"`);
  return parseInt(m[1], 10);
}

function splitArmArgs(str) {
  const out = [];
  let cur = '';
  let depth = 0;
  for (const ch of str) {
    if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseArmAddr(args, startIdx) {
  const tok = args[startIdx];
  const m = tok.match(/^\[([^\]]+)\]$/);
  if (!m) throw new Error(`Expected [xN] address, got "${tok}"`);
  const inner = m[1].split(',').map((s) => s.trim());
  const base = parseArmReg(inner[0]);
  const off = inner[1] ? parseNum(inner[1]) : 0;
  const postInc = args[startIdx + 1] ? parseNum(args[startIdx + 1]) : 0;
  return { base, off, postInc };
}

export function runArm64(src, { regsInit = {}, mem = new AdvMemBus(), maxSteps = 2000, recordTrace = false, maxTrace = 256, watchAddrs = null } = {}) {
  const lines = String(src || '').split(/\r?\n/);
  const labels = new Map();
  const insns = [];
  for (let ln = 0; ln < lines.length; ln++) {
    let text = lines[ln].replace(/\/\/.*$/, '').replace(/;.*$/, '').trim();
    if (text.startsWith('#')) continue;
    if (!text) continue;
    while (/^[A-Za-z0-9_.$]+:/.test(text)) {
      const m = text.match(/^([A-Za-z0-9_.$]+):\s*(.*)$/);
      labels.set(m[1], insns.length);
      text = m[2].trim();
    }
    if (!text) continue;
    const m = text.match(/^([A-Za-z0-9_.]+)(?:\s+(.*))?$/);
    if (!m) throw new Error(`Line ${ln + 1}: syntax error "${text}"`);
    insns.push({ op: m[1].toLowerCase(), args: m[2] ? splitArmArgs(m[2]) : [], line: ln + 1, raw: text });
  }

  const regs = new Uint32Array(32);
  const vecs = Array.from({ length: 32 }, () => new Uint32Array(4));
  let flagZ = false, flagN = false;

  for (const [k, v] of Object.entries(regsInit)) {
    const r = parseArmReg(k);
    if (!r.zero) regs[r.idx] = u32(v);
  }
  const getR = (r) => (r.zero ? 0 : regs[r.idx]);
  const setR = (r, v) => { if (!r.zero) regs[r.idx] = u32(v); };

  const resolveTgt = (tok, pc) => {
    if (labels.has(tok)) return labels.get(tok);
    const n = parseNum(tok);
    if (Number.isFinite(n)) return pc + n;
    throw new Error(`Unknown ARM64 branch target "${tok}"`);
  };

  const effTrace = recordTrace || Boolean(_activeTraceCfg && !_activeTraceCfg.captured);
  const effWatch = watchAddrs || (_activeTraceCfg ? _activeTraceCfg.watchAddrs : null);
  const trace = effTrace ? [] : null;
  const initMem = effTrace && Array.isArray(effWatch) ? mem.snapshotWords(effWatch) : null;
  if (effTrace && _activeTraceCfg) _activeTraceCfg.captured = true;
  let pc = 0;
  let steps = 0;
  while (pc >= 0 && pc < insns.length) {
    if (steps >= maxSteps) throw new Error(`Step limit exceeded (${maxSteps} steps)`);
    const { op, args, line, raw } = insns[pc];
    steps++;
    let nextPc = pc + 1;
    const stepWrites = trace && trace.length < maxTrace ? [] : null;
    if (stepWrites) mem.writeLog = stepWrites;

    try {
      switch (op) {
        case 'nop': break;
        case 'mov': {
          const d = parseArmReg(args[0]);
          const n = parseNum(args[1]);
          setR(d, Number.isFinite(n) ? n : getR(parseArmReg(args[1])));
          break;
        }
        case 'add': case 'sub': case 'subs': case 'and': case 'orr': case 'eor': case 'lsr': case 'lsl': {
          if (op === 'eor' && /^v\d+/i.test(args[0] || '')) {
            const vd = parseArmVec(args[0]), va = parseArmVec(args[1]), vb = parseArmVec(args[2]);
            for (let lane = 0; lane < 4; lane++) vecs[vd][lane] = u32(vecs[va][lane] ^ vecs[vb][lane]);
            break;
          }
          const d = parseArmReg(args[0]);
          const a = getR(parseArmReg(args[1]));
          const n = parseNum(args[2]);
          const b = Number.isFinite(n) ? n : getR(parseArmReg(args[2]));
          let res = 0;
          if (op === 'add') res = a + b;
          else if (op === 'sub' || op === 'subs') res = a - b;
          else if (op === 'and') res = a & b;
          else if (op === 'orr') res = a | b;
          else if (op === 'eor') res = a ^ b;
          else if (op === 'lsr') res = a >>> (b & 31);
          else if (op === 'lsl') res = a << (b & 31);
          setR(d, res);
          if (op === 'subs') { flagZ = u32(res) === 0; flagN = s32(res) < 0; }
          break;
        }
        case 'cmp': {
          const a = getR(parseArmReg(args[0]));
          const n = parseNum(args[1]);
          const b = Number.isFinite(n) ? n : getR(parseArmReg(args[1]));
          const res = s32(a) - s32(b);
          flagZ = res === 0;
          flagN = res < 0;
          break;
        }
        case 'ldr': {
          const d = parseArmReg(args[0]);
          const { base, off, postInc } = parseArmAddr(args, 1);
          const addr = u32(getR(base) + off);
          setR(d, mem.loadU32(addr));
          if (postInc) setR(base, u32(getR(base) + postInc));
          break;
        }
        case 'str': {
          const s = parseArmReg(args[0]);
          const { base, off, postInc } = parseArmAddr(args, 1);
          const addr = u32(getR(base) + off);
          mem.storeU32(addr, getR(s));
          if (postInc) setR(base, u32(getR(base) + postInc));
          break;
        }
        case 'ldp': {
          const d1 = parseArmReg(args[0]), d2 = parseArmReg(args[1]);
          const { base, off, postInc } = parseArmAddr(args, 2);
          const addr = u32(getR(base) + off);
          setR(d1, mem.loadU32(addr));
          setR(d2, mem.loadU32(addr + 4));
          if (postInc) setR(base, u32(getR(base) + postInc));
          break;
        }
        case 'stp': {
          const s1 = parseArmReg(args[0]), s2 = parseArmReg(args[1]);
          const { base, off, postInc } = parseArmAddr(args, 2);
          const addr = u32(getR(base) + off);
          mem.storeU32(addr, getR(s1));
          mem.storeU32(addr + 4, getR(s2));
          if (postInc) setR(base, u32(getR(base) + postInc));
          break;
        }
        case 'ld1': {
          const vd = parseArmVec(args[0]);
          const { base, off, postInc } = parseArmAddr(args, 1);
          const addr = u32(getR(base) + off);
          for (let lane = 0; lane < 4; lane++) vecs[vd][lane] = mem.loadU32(addr + lane * 4);
          if (postInc) setR(base, u32(getR(base) + postInc));
          break;
        }
        case 'st1': {
          const vs = parseArmVec(args[0]);
          const { base, off, postInc } = parseArmAddr(args, 1);
          const addr = u32(getR(base) + off);
          for (let lane = 0; lane < 4; lane++) mem.storeU32(addr + lane * 4, vecs[vs][lane]);
          if (postInc) setR(base, u32(getR(base) + postInc));
          break;
        }
        case 'eor.v':
        case 'veor': {
          const vd = parseArmVec(args[0]), va = parseArmVec(args[1]), vb = parseArmVec(args[2]);
          for (let lane = 0; lane < 4; lane++) vecs[vd][lane] = u32(vecs[va][lane] ^ vecs[vb][lane]);
          break;
        }
        case 'cbz':  if (getR(parseArmReg(args[0])) === 0) nextPc = resolveTgt(args[1], pc); break;
        case 'cbnz': if (getR(parseArmReg(args[0])) !== 0) nextPc = resolveTgt(args[1], pc); break;
        case 'b':    nextPc = resolveTgt(args[0], pc); break;
        case 'b.eq': if (flagZ) nextPc = resolveTgt(args[0], pc); break;
        case 'b.ne': if (!flagZ) nextPc = resolveTgt(args[0], pc); break;
        case 'b.lt': if (flagN) nextPc = resolveTgt(args[0], pc); break;
        case 'b.ge': if (!flagN) nextPc = resolveTgt(args[0], pc); break;
        case 'ret':  nextPc = insns.length; break;
        default: {
          // Handle NEON `eor v0.16b, v0.16b, v1.16b`
          if (op === 'eor' && /^v\d+/i.test(args[0] || '')) {
            const vd = parseArmVec(args[0]), va = parseArmVec(args[1]), vb = parseArmVec(args[2]);
            for (let lane = 0; lane < 4; lane++) vecs[vd][lane] = u32(vecs[va][lane] ^ vecs[vb][lane]);
            break;
          }
          throw new Error(`Unsupported ARM64 op "${op}"`);
        }
      }
    } catch (err) {
      mem.writeLog = null;
      throw new Error(`Line ${line}: ${err.message}`);
    }
    mem.writeLog = null;
    if (stepWrites) {
      const memSnap = Array.isArray(effWatch) ? mem.snapshotWords(effWatch) : null;
      trace.push({ step: steps, pc, line, raw, regs: new Uint32Array(regs), memWrites: stepWrites, memSnap });
    }
    pc = nextPc;
  }
  const out = { regs, vecs, steps, insnCount: insns.length, mem, labels, trace, initMem };
  if (effTrace && _activeTraceCfg && !_activeTraceCfg.result) _activeTraceCfg.result = out;
  return out;
}

/* ---------- 15 Advanced Exercises (Suggested Progression Ladder) ---------- */
export const ADV_EXERCISES = [
  {
    id: 'A2',
    track: 'Bitfields',
    arch: 'RV32I',
    title: 'A2 · Packed MMIO Bit-Field Splice',
    parSize: 5,
    summary: 'Replace bits [7:4] (ECC mode) in a0 with the low 4 bits of a1 without disturbing the other 28 bits.',
    preload: 'a0 = packed 32-bit DRAM_CFG · a1 = new 4-bit ECC mode (dirty upper bits)',
    ops: ['andi', 'slli', 'or', 'xori'],
    hint: 'Mask a1 to 4 bits (andi a1, a1, 0xF), shift left 4 (slli a1, a1, 4), clear bits [7:4] of a0 (andi a0, a0, -241  # ~0xF0), then or a0, a0, a1.',
    starter: '# a0 = DRAM_CFG [31:16 timer | 15:8 bank | 7:4 ECC | 3:0 rail]\n# a1 = new 4-bit ECC mode (may have dirty upper bits)\n# Splice a1[3:0] into a0[7:4]\n',
    solution: 'andi a1, a1, 0xF\nslli a1, a1, 4\nandi a0, a0, -241\nor a0, a0, a1',
    verify(src) {
      const cases = [
        [0x1234AB57, 0xF0000009],
        [0xDEADBEEF, 0x00000000],
        [0x00000005, 0x1234567F],
      ];
      let lastRes = null;
      for (const [cfg, ecc] of cases) {
        const res = runRv32(src, { regsInit: { a0: cfg, a1: ecc } });
        lastRes = res;
        const want = u32((cfg & ~0xF0) | ((ecc & 0xF) << 4));
        if (res.regs[10] !== want) {
          return { ok: false, msg: `Case cfg=${hex32(cfg)}, ecc=${hex32(ecc)}: got a0=${hex32(res.regs[10])}, want ${hex32(want)}`, res };
        }
      }
      return { ok: true, msg: `All 3 packed MMIO vectors matched (${lastRes.insnCount} ops).`, res: lastRes };
    },
  },
  {
    id: 'A3',
    track: 'Bitfields',
    arch: 'RV32I',
    title: 'A3 · Sparse Bit-Counting (v &= v - 1)',
    parSize: 6,
    summary: 'Count set bits in a0 into a1 using Brian Kernighan’s x & (x - 1) loop (step cap: 30).',
    preload: 'a0 = 32-bit sparse ROWMASK (≤ 5 bits set) · a1 = 0',
    ops: ['beq', 'addi', 'and', 'bne'],
    hint: 'beq a0, x0, done; loop: addi t0, a0, -1; and a0, a0, t0; addi a1, a1, 1; bne a0, x0, loop; done:',
    starter: '# Count 1-bits in a0 -> a1 in <= 30 steps\n# Hint: x & (x - 1) clears the lowest set bit\n',
    solution: 'beq a0, x0, done\nloop:\naddi t0, a0, -1\nand a0, a0, t0\naddi a1, a1, 1\nbne a0, x0, loop\ndone:',
    verify(src) {
      const cases = [
        [0x00000000, 0],
        [0x80000000, 1],
        [0x80402011, 5],
      ];
      let lastRes = null;
      for (const [mask, want] of cases) {
        const res = runRv32(src, { regsInit: { a0: mask, a1: 0 }, maxSteps: 30 });
        lastRes = res;
        if (res.regs[11] !== want) {
          return { ok: false, msg: `Mask ${hex32(mask)}: got a1=${res.regs[11]}, want ${want}`, res };
        }
      }
      return { ok: true, msg: `All 3 sparse vectors counted within 30-step cap (${lastRes.steps} steps on 5 bits).`, res: lastRes };
    },
  },
  {
    id: 'P3',
    track: 'Pointers',
    arch: 'RV32I',
    title: 'P3 · Converging Two-Pointer Bank Mirror',
    parSize: 11,
    summary: 'Compute tail = a0 + ((a2 - 1) << 2) and reverse 16 words in place while a0 < tail.',
    preload: 'a0 = 0x80000000 (16 words) · a2 = 16',
    ops: ['addi', 'slli', 'add', 'lw', 'sw', 'bltu'],
    hint: 'addi t2, a2, -1; slli t2, t2, 2; add a1, a0, t2; loop: lw t0, 0(a0); lw t1, 0(a1); sw t1, 0(a0); sw t0, 0(a1); addi a0, a0, 4; addi a1, a1, -4; bltu a0, a1, loop',
    starter: '# a0 = 0x80000000 (start ptr), a2 = 16 (word count)\n# Reverse mem[0..15] in place using start/tail pointers\n# Note: Always compare pointers unsigned (bltu) — 0x80000000 is negative in signed 32-bit!\n',
    solution: 'addi t2, a2, -1\nslli t2, t2, 2\nadd a1, a0, t2\nloop:\nlw t0, 0(a0)\nlw t1, 0(a1)\nsw t1, 0(a0)\nsw t0, 0(a1)\naddi a0, a0, 4\naddi a1, a1, -4\nbltu a0, a1, loop',
    verify(src) {
      const mem = new AdvMemBus();
      const orig = Array.from({ length: 16 }, (_, i) => u32(0x1000 + i * 0x111));
      orig.forEach((v, i) => mem.storeU32(0x80000000 + i * 4, v));
      const res = runRv32(src, { regsInit: { a0: 0x80000000, a2: 16 }, mem });
      for (let i = 0; i < 16; i++) {
        const got = mem.loadU32(0x80000000 + i * 4);
        const want = orig[15 - i];
        if (got !== want) return { ok: false, msg: `mem[${i}] = ${hex32(got)}, want ${hex32(want)}`, res };
      }
      return { ok: true, msg: `All 16 words mirrored in place in ${res.steps} steps (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'P4',
    track: 'Pointers',
    arch: 'RV32I',
    title: 'P4 · Intrusive Fault Linked-List Chasing',
    parSize: 6,
    summary: 'Walk a non-contiguous linked list (0(node)=word, 4(node)=next) until NULL, XORing each payload with a3.',
    preload: 'a0 = head node ptr · a3 = 0x5A (XOR mask)',
    ops: ['beq', 'lw', 'xor', 'sw', 'bne'],
    hint: 'beq a0, x0, done; loop: lw t0, 0(a0); xor t0, t0, a3; sw t0, 0(a0); lw a0, 4(a0); bne a0, x0, loop; done:',
    starter: '# Node layout: 0(a0) = corrupted word, 4(a0) = next ptr (0 = NULL)\n# a0 = head, a3 = XOR repair mask\n',
    solution: 'beq a0, x0, done\nloop:\nlw t0, 0(a0)\nxor t0, t0, a3\nsw t0, 0(a0)\nlw a0, 4(a0)\nbne a0, x0, loop\ndone:',
    verify(src) {
      const mem = new AdvMemBus();
      const mask = 0x5A;
      // 4 linked nodes scattered + 1 unlinked canary node
      const nodes = [
        { addr: 0x80000040, val: 0x1010105A, next: 0x80000120 },
        { addr: 0x80000120, val: 0x20202000, next: 0x80000008 },
        { addr: 0x80000008, val: 0x303030FF, next: 0x80000280 },
        { addr: 0x80000280, val: 0x404040A5, next: 0 },
      ];
      nodes.forEach((n) => { mem.storeU32(n.addr, n.val); mem.storeU32(n.addr + 4, n.next); });
      mem.storeU32(0x80000080, 0xCAFEBABE); // unlinked canary
      const res = runRv32(src, { regsInit: { a0: nodes[0].addr, a3: mask }, mem });
      for (const n of nodes) {
        const got = mem.loadU32(n.addr);
        const want = u32(n.val ^ mask);
        if (got !== want) return { ok: false, msg: `Node ${hex32(n.addr)}: got ${hex32(got)}, want ${hex32(want)}`, res };
      }
      if (mem.loadU32(0x80000080) !== 0xCAFEBABE) {
        return { ok: false, msg: 'Unlinked memory at 0x80000080 was modified!', res };
      }
      return { ok: true, msg: `All 4 linked nodes repaired & unlinked memory untouched (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'P5',
    track: 'Pointers',
    arch: 'RV32I',
    title: 'P5 · Double-Indirect Table (**ppr_table)',
    parSize: 13,
    summary: 'Walk 8 slots at a5; skip NULL (0) slots, otherwise dereference {cell_ptr, mask_ptr} twice to XOR-repair *cell_ptr.',
    preload: 'a5 = 0x80000C00 (table of descriptor ptrs / 0) · a2 = 8',
    ops: ['lw', 'beq', 'xor', 'sw', 'addi', 'bne'],
    hint: 'Load desc = 0(a5); beq desc, x0, skip; load cell_ptr = 0(desc), mask_ptr = 4(desc); load *cell_ptr and *mask_ptr; xor and store back to 0(cell_ptr).',
    starter: '# a5 = 0x80000C00 (a2 = 8 entries: 0 = skip, else ptr to {cell_ptr, mask_ptr})\n# Dereferencing 0 triggers a NULL pointer fault!\n',
    solution: 'loop:\nlw t0, 0(a5)\nbeq t0, x0, skip\nlw t1, 0(t0)\nlw t2, 4(t0)\nlw t3, 0(t1)\nlw t4, 0(t2)\nxor t3, t3, t4\nsw t3, 0(t1)\nskip:\naddi a5, a5, 4\naddi a2, a2, -1\nbne a2, x0, loop',
    verify(src) {
      const mem = new AdvMemBus();
      const targets = [
        { slot: 0, desc: 0x80000800, cell: 0x80000000, mask: 0x80000900, val: 0xAA00, mval: 0x00FF },
        { slot: 2, desc: 0x80000810, cell: 0x80000010, mask: 0x80000904, val: 0x1234, mval: 0x0F0F },
        { slot: 5, desc: 0x80000820, cell: 0x80000024, mask: 0x80000908, val: 0xF00D, mval: 0xFFFF },
        { slot: 7, desc: 0x80000830, cell: 0x80000038, mask: 0x8000090C, val: 0x5555, mval: 0xAAAA },
      ];
      for (let i = 0; i < 8; i++) mem.storeU32(0x80000C00 + i * 4, 0);
      for (const t of targets) {
        mem.storeU32(0x80000C00 + t.slot * 4, t.desc);
        mem.storeU32(t.desc, t.cell);
        mem.storeU32(t.desc + 4, t.mask);
        mem.storeU32(t.cell, t.val);
        mem.storeU32(t.mask, t.mval);
      }
      const res = runRv32(src, { regsInit: { a5: 0x80000C00, a2: 8 }, mem });
      for (const t of targets) {
        const got = mem.loadU32(t.cell);
        const want = u32(t.val ^ t.mval);
        if (got !== want) return { ok: false, msg: `Slot ${t.slot} cell ${hex32(t.cell)}: got ${hex32(got)}, want ${hex32(want)}`, res };
      }
      return { ok: true, msg: `All 4 double-indirect targets repaired with zero NULL faults (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'P1',
    track: 'Pointers',
    arch: 'RV32I',
    title: 'P1 · Synthesize a 32-Bit Pointer (lui + addi)',
    parSize: 5,
    summary: 'Materialize 0x80000C00 in a0 from scratch (compensating for 12-bit signed extension), flip its low byte with xori 0xFF, and store back.',
    preload: 'a0 = 0 · a1 = 0 · sentinel word at 0x80000C00',
    ops: ['lui', 'addi', 'lw', 'xori', 'sw'],
    hint: '0xC00 = -1024 signed, so load upper 0x80001 with lui a0, 0x80001, then addi a0, a0, -1024 -> 0x80000C00.',
    starter: '# No base register preloaded! Synthesize a0 = 0x80000C00\n# Load 0(a0), flip low byte (xori 0xFF), store back\n',
    solution: 'lui a0, 0x80001\naddi a0, a0, -1024\nlw t0, 0(a0)\nxori t0, t0, 0xFF\nsw t0, 0(a0)',
    verify(src) {
      const mem = new AdvMemBus();
      mem.storeU32(0x80000C00, 0x123456A5);
      const res = runRv32(src, { regsInit: { a0: 0, a1: 0 }, mem });
      const got = mem.loadU32(0x80000C00);
      if (res.regs[10] !== 0x80000C00) {
        return { ok: false, msg: `Expected a0 = 0x80000C00, got ${hex32(res.regs[10])}`, res };
      }
      if (got !== 0x1234565A) {
        return { ok: false, msg: `mem[0x80000C00] = ${hex32(got)}, want 0x1234565A`, res };
      }
      return { ok: true, msg: `Pointer 0x80000C00 synthesized & low byte flipped (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'P2',
    track: 'Pointers',
    arch: 'RV32I',
    title: 'P2 · Struct-Field Pointer Walking (+8B Stride)',
    parSize: 12,
    summary: 'Walk 8 packed 8-byte structs at a0 (+4=u16 ttl, +6=u8 fault, +7=u8 flags). If fault!=0 and ttl<a3, set bit 0 of flags via sb.',
    preload: 'a0 = 0x80000000 (8×8B structs) · a2 = 8 · a3 = 16 (TTL threshold)',
    ops: ['lbu', 'lhu', 'beq', 'bge', 'ori', 'sb', 'addi', 'bne'],
    hint: 'lbu t0, 6(a0); beq t0, x0, next; lhu t1, 4(a0); bge t1, a3, next; lbu t2, 7(a0); ori t2, t2, 1; sb t2, 7(a0); next: addi a0, a0, 8; addi a2, a2, -1; bne a2, x0, loop',
    starter: '# Struct (8 bytes): +0 u32 word, +4 u16 ttl, +6 u8 fault, +7 u8 flags\n# If fault != 0 && ttl < a3, set bit 0 of flags\n',
    solution: 'loop:\nlbu t0, 6(a0)\nbeq t0, x0, next\nlhu t1, 4(a0)\nbge t1, a3, next\nlbu t2, 7(a0)\nori t2, t2, 1\nsb t2, 7(a0)\nnext:\naddi a0, a0, 8\naddi a2, a2, -1\nbne a2, x0, loop',
    verify(src) {
      const mem = new AdvMemBus();
      const recs = [
        { w: 0x1111, ttl: 10, flt: 2, flg: 0x00, want: 0x01 },
        { w: 0x2222, ttl: 5,  flt: 0, flg: 0x04, want: 0x04 },
        { w: 0x3333, ttl: 20, flt: 3, flg: 0x02, want: 0x02 },
        { w: 0x4444, ttl: 15, flt: 1, flg: 0x08, want: 0x09 },
        { w: 0x5555, ttl: 16, flt: 4, flg: 0x00, want: 0x00 },
        { w: 0x6666, ttl: 0,  flt: 6, flg: 0x10, want: 0x11 },
        { w: 0x7777, ttl: 99, flt: 0, flg: 0x00, want: 0x00 },
        { w: 0x8888, ttl: 1,  flt: 5, flg: 0x01, want: 0x01 },
      ];
      recs.forEach((r, i) => {
        const base = 0x80000000 + i * 8;
        mem.storeU32(base, r.w);
        mem.storeU16(base + 4, r.ttl);
        mem.storeU8(base + 6, r.flt);
        mem.storeU8(base + 7, r.flg);
      });
      const res = runRv32(src, { regsInit: { a0: 0x80000000, a2: 8, a3: 16 }, mem });
      for (let i = 0; i < 8; i++) {
        const base = 0x80000000 + i * 8;
        const gotFlg = mem.loadU8(base + 7);
        if (gotFlg !== recs[i].want) return { ok: false, msg: `Record ${i} flags = 0x${gotFlg.toString(16)}, want 0x${recs[i].want.toString(16)}`, res };
        if (mem.loadU32(base) !== recs[i].w || mem.loadU16(base + 4) !== recs[i].ttl || mem.loadU8(base + 6) !== recs[i].flt) {
          return { ok: false, msg: `Record ${i} bytes +0..+6 were corrupted!`, res };
        }
      }
      return { ok: true, msg: `All 8 mixed-width structs updated cleanly (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'A1',
    track: 'Idioms',
    arch: 'RV32I',
    title: 'A1 · Signed lb, srai & Branchless Abs',
    parSize: 11,
    summary: 'Load 12 signed bytes from a0 (lb), arithmetic shift right by 1 (srai), compute branchless abs, and store words to a4.',
    preload: 'a0 = 0x80000000 (12×int8) · a4 = 0x80000800 (12×u32 out) · a2 = 12',
    ops: ['lb', 'srai', 'xor', 'sub', 'sw', 'addi', 'bne'],
    hint: 'lb t0, 0(a0); srai t0, t0, 1; srai t1, t0, 31; xor t0, t0, t1; sub t0, t0, t1; sw t0, 0(a4); step a0 +1, a4 +4, a2 -1.',
    starter: '# a0 = 12 signed int8 deltas, a4 = 12 u32 outputs, a2 = 12\n# Store abs(delta >> 1) for each byte\n',
    solution: 'loop:\nlb t0, 0(a0)\nsrai t0, t0, 1\nsrai t1, t0, 31\nxor t0, t0, t1\nsub t0, t0, t1\nsw t0, 0(a4)\naddi a0, a0, 1\naddi a4, a4, 4\naddi a2, a2, -1\nbne a2, x0, loop',
    verify(src) {
      const mem = new AdvMemBus();
      const deltas = [-128, -65, -2, -1, 0, 1, 2, 17, -40, 127, -100, 64];
      deltas.forEach((d, i) => mem.storeU8(0x80000000 + i, d & 0xFF));
      const res = runRv32(src, { regsInit: { a0: 0x80000000, a4: 0x80000800, a2: 12 }, mem });
      for (let i = 0; i < 12; i++) {
        const want = Math.abs(deltas[i] >> 1);
        const got = mem.loadU32(0x80000800 + i * 4);
        if (got !== want) return { ok: false, msg: `delta[${i}]=${deltas[i]}: got ${got}, want ${want}`, res };
      }
      return { ok: true, msg: `All 12 signed deltas scaled & abs-converted (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'P6',
    track: 'Pointers',
    arch: 'RV32I',
    title: 'P6 · Manual Stack Frame & Nested Call',
    parSize: 17,
    summary: 'Save ra & s0 on sp stack, loop 8 words in s0 calling a leaf repair_word subroutine via jal, then restore s0/ra/sp and ret.',
    preload: 'a0 = 0x80000000 · a2 = 8 · sp = 0x10000140 · s0 = 0xCAFE1234 · ra = return sentinel',
    ops: ['addi', 'sw', 'lw', 'mv', 'jal', 'xori', 'bne', 'ret'],
    hint: 'Prologue: addi sp, sp, -8; sw ra, 4(sp); sw s0, 0(sp); mv s0, a0. Loop calling jal ra, repair_word. Epilogue: lw s0, 0(sp); lw ra, 4(sp); addi sp, sp, 8; ret.',
    starter: '# Non-leaf routine: preserve s0 & ra on sp (0x10000140)!\n# Call leaf repair_word(a0) which flips low byte (xori 0xFF)\n',
    solution: 'addi sp, sp, -8\nsw ra, 4(sp)\nsw s0, 0(sp)\nmv s0, a0\nloop:\nmv a0, s0\njal ra, repair_word\naddi s0, s0, 4\naddi a2, a2, -1\nbne a2, x0, loop\nlw s0, 0(sp)\nlw ra, 4(sp)\naddi sp, sp, 8\nret\nrepair_word:\nlw t0, 0(a0)\nxori t0, t0, 0xFF\nsw t0, 0(a0)\nret',
    verify(src) {
      const mem = new AdvMemBus();
      for (let i = 0; i < 8; i++) mem.storeU32(0x80000000 + i * 4, u32(0x1000 + i));
      const res = runRv32(src, {
        regsInit: { a0: 0x80000000, a2: 8, sp: 0x10000140, s0: 0xCAFE1234, ra: 0xFFFFFFFC },
        mem,
      });
      for (let i = 0; i < 8; i++) {
        const want = u32((0x1000 + i) ^ 0xFF);
        const got = mem.loadU32(0x80000000 + i * 4);
        if (got !== want) return { ok: false, msg: `mem[${i}] = ${hex32(got)}, want ${hex32(want)}`, res };
      }
      if (res.regs[2] !== 0x10000140) return { ok: false, msg: `sp not restored: ${hex32(res.regs[2])} != 0x10000140`, res };
      if (res.regs[8] !== 0xCAFE1234) return { ok: false, msg: `Callee-saved s0 clobbered: ${hex32(res.regs[8])}`, res };
      if (res.regs[1] !== 0xFFFFFFFC) return { ok: false, msg: `ra not restored before ret: ${hex32(res.regs[1])}`, res };
      return { ok: true, msg: `All 8 words repaired; sp, s0, and ra restored cleanly (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'P7',
    track: 'Pointers',
    arch: 'RV32I',
    title: 'P7 · Function-Pointer Jump Table (jalr)',
    parSize: 27,
    summary: 'Dispatch 8 mixed-fault rows using jump table a5[fault] (preloaded with your h_ok/h_flip/h_stuck1/h_stuck0 labels) via jalr.',
    preload: 'a0=words · a1=fault bytes (0..3) · a4=masks · a5=0x80000C00 (jump table) · a2=8',
    ops: ['lbu', 'slli', 'add', 'lw', 'jalr', 'xor', 'and', 'or', 'sw', 'ret', 'addi', 'bne'],
    hint: 'Define labels h_ok:, h_flip:, h_stuck1:, h_stuck0: (each ends with ret). In the loop: lbu t0, 0(a1); slli t0, t0, 2; add t0, a5, t0; lw t1, 0(t0); jalr ra, 0(t1).',
    starter: '# a5[0..3] auto-loads byte PCs of labels: h_ok, h_flip, h_stuck1, h_stuck0\n# Dispatch each row via jalr ra, 0(t1)\n',
    solution: 'loop:\nlbu t0, 0(a1)\nslli t0, t0, 2\nadd t0, a5, t0\nlw t1, 0(t0)\njalr ra, 0(t1)\naddi a0, a0, 4\naddi a1, a1, 1\naddi a4, a4, 4\naddi a2, a2, -1\nbne a2, x0, loop\nj done\nh_ok:\nret\nh_flip:\nlw t0, 0(a0)\nlw t1, 0(a4)\nxor t0, t0, t1\nsw t0, 0(a0)\nret\nh_stuck1:\nlw t0, 0(a0)\nlw t1, 0(a4)\nand t0, t0, t1\nsw t0, 0(a0)\nret\nh_stuck0:\nlw t0, 0(a0)\nlw t1, 0(a4)\nor t0, t0, t1\nsw t0, 0(a0)\nret\ndone:',
    verify(src) {
      const mem = new AdvMemBus();
      const rows = [
        { w: 0xAAAA, f: 0, m: 0x00FF, want: 0xAAAA },
        { w: 0x1234, f: 1, m: 0x00FF, want: 0x12CB },
        { w: 0xFFFF, f: 2, m: 0x0F0F, want: 0x0F0F },
        { w: 0x0000, f: 3, m: 0xA5A5, want: 0xA5A5 },
        { w: 0x5555, f: 1, m: 0xFFFF, want: 0xAAAA },
        { w: 0xBEEF, f: 0, m: 0xFFFF, want: 0xBEEF },
        { w: 0xFF00, f: 2, m: 0x0FF0, want: 0x0F00 },
        { w: 0x00F0, f: 3, m: 0x000F, want: 0x00FF },
      ];
      rows.forEach((r, i) => {
        mem.storeU32(0x80000000 + i * 4, r.w);
        mem.storeU8(0x80000400 + i, r.f);
        mem.storeU32(0x80000800 + i * 4, r.m);
      });
      const res = runRv32(src, {
        regsInit: { a0: 0x80000000, a1: 0x80000400, a4: 0x80000800, a5: 0x80000C00, a2: 8 },
        mem,
        onPreRun({ labels }) {
          const need = ['h_ok', 'h_flip', 'h_stuck1', 'h_stuck0'];
          need.forEach((nm, idx) => {
            if (!labels.has(nm)) throw new Error(`Missing handler label "${nm}:" for jump table slot ${idx}`);
            mem.storeU32(0x80000C00 + idx * 4, labels.get(nm) * 4);
          });
        },
      });
      for (let i = 0; i < 8; i++) {
        const got = mem.loadU32(0x80000000 + i * 4);
        if (got !== rows[i].want) return { ok: false, msg: `Row ${i} (fault ${rows[i].f}): got ${hex32(got)}, want ${hex32(rows[i].want)}`, res };
      }
      return { ok: true, msg: `All 8 rows dispatched via jalr jump table (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'A4',
    track: 'Idioms',
    arch: 'RV32I',
    title: 'A4 · Branchless Conditional Select (sltu)',
    parSize: 6,
    summary: 'Set a0 = (a0 < a1) ? a2 : a3 using ZERO branch instructions (beq/bne/blt/bge disabled).',
    preload: 'a0 = TICKS · a1 = threshold · a2 = urgent_dir (2) · a3 = patrol_dir (1)',
    ops: ['sltu', 'sub', 'and', 'xori', 'or'],
    hint: 'sltu t0, a0, a1; sub t0, x0, t0 (0 or -1 mask); and t1, a2, t0; xori t2, t0, -1; and t2, a3, t2; or a0, t1, t2.',
    starter: '# Set a0 = (a0 < a1) ? a2 : a3 with ZERO branches!\n',
    solution: 'sltu t0, a0, a1\nsub t0, x0, t0\nand t1, a2, t0\nxori t2, t0, -1\nand t2, a3, t2\nor a0, t1, t2',
    verify(src) {
      const cases = [
        [3, 10, 2, 1, 2],
        [10, 10, 2, 1, 1],
        [25, 10, 2, 1, 1],
        [0, 1, 4, 3, 4],
      ];
      let stepsSeen = null;
      let lastRes = null;
      for (const [ticks, thr, urg, pat, want] of cases) {
        const res = runRv32(src, { regsInit: { a0: ticks, a1: thr, a2: urg, a3: pat }, allowBranches: false });
        lastRes = res;
        if (res.regs[10] !== want) return { ok: false, msg: `TICKS=${ticks}, thr=${thr}: got a0=${res.regs[10]}, want ${want}`, res };
        if (stepsSeen === null) stepsSeen = res.steps;
        else if (stepsSeen !== res.steps) return { ok: false, msg: 'Step count varied between branches — must be constant-time!', res };
      }
      return { ok: true, msg: `All 4 cases passed branch-free in constant ${stepsSeen} steps (${lastRes.insnCount} ops).`, res: lastRes };
    },
  },
  {
    id: 'A7',
    track: 'Hardware',
    arch: 'RV32I',
    title: 'A7 · Memory Bus Diagnostics (Walking-1s & Alias)',
    parSize: 24,
    summary: 'Run walking-1s data test on 0(a0) then power-of-2 address alias probe (base + 4..128). Return failing bitmask/offset in a0, or 0 if healthy.',
    preload: 'a0 = 0x80000000 (bank base) · tested on healthy, stuck-data, and shorted-address banks',
    ops: ['li', 'sw', 'lw', 'bne', 'slli', 'add', 'j'],
    hint: 'Phase 1: walk t0=1 (slli 1 until 0), sw/lw 0(a0); if mismatch return t0 in a0. Phase 2: write 0x55 to base+(4,8,16,32,64,128), write 0xAA to 0(a0), re-read each; if ==0xAA return offset in a0, else 0.',
    starter: '# Phase 1: Walking-1s on 0(a0) -> if read != t0, return t0 in a0\n# Phase 2: Write 0x55 at base+(4,8,16,32,64,128), 0xAA at base+0,\n#          if any power-of-2 slot reads 0xAA, return that offset in a0 (else 0)\n',
    solution: 'li t0, 1\ndloop:\nsw t0, 0(a0)\nlw t1, 0(a0)\nbne t1, t0, dfail\nslli t0, t0, 1\nbne t0, x0, dloop\nli t2, 0x55\nli t0, 4\nli t3, 256\nawrite:\nadd t1, a0, t0\nsw t2, 0(t1)\nslli t0, t0, 1\nbne t0, t3, awrite\nli t2, 0xAA\nsw t2, 0(a0)\nli t0, 4\naread:\nadd t1, a0, t0\nlw t4, 0(t1)\nbeq t4, t2, dfail\nslli t0, t0, 1\nbne t0, t3, aread\nli a0, 0\nj done\ndfail:\nmv a0, t0\ndone:',
    verify(src) {
      const scenarios = [
        { name: 'Healthy bank', want: 0, opts: {} },
        {
          name: 'Stuck data bit 5 (0x20)',
          want: 0x20,
          opts: {
            onBusWrite(addr, val, bus) {
              const masked = u32(val & ~0x20);
              bus.storeU8(addr, masked & 0xFF);
              bus.storeU8(addr + 1, (masked >>> 8) & 0xFF);
              bus.storeU8(addr + 2, (masked >>> 16) & 0xFF);
              bus.storeU8(addr + 3, (masked >>> 24) & 0xFF);
              return true;
            },
          },
        },
        {
          name: 'Shorted address line A4 (offset 16)',
          want: 16,
          opts: {
            onBusWrite(addr, val, bus) {
              const a = u32(addr & ~16);
              bus.storeU8(a, val & 0xFF);
              bus.storeU8(a + 1, (val >>> 8) & 0xFF);
              bus.storeU8(a + 2, (val >>> 16) & 0xFF);
              bus.storeU8(a + 3, (val >>> 24) & 0xFF);
              return true;
            },
            onBusRead(addr, bus) {
              const a = u32(addr & ~16);
              return u32(bus.loadU8(a) | (bus.loadU8(a + 1) << 8) | (bus.loadU8(a + 2) << 16) | (bus.loadU8(a + 3) << 24));
            },
          },
        },
      ];
      let lastRes = null;
      for (const sc of scenarios) {
        const mem = new AdvMemBus(sc.opts);
        const res = runRv32(src, { regsInit: { a0: 0x80000000, a2: 64 }, mem });
        lastRes = res;
        if (res.regs[10] !== sc.want) {
          return { ok: false, msg: `${sc.name}: got a0=${hex32(res.regs[10])}, want ${hex32(sc.want)}`, res };
        }
      }
      return { ok: true, msg: `All 3 bus fault diagnostics passed (${lastRes.insnCount} ops).`, res: lastRes };
    },
  },
  {
    id: 'A8',
    track: 'Hardware',
    arch: 'RV32I',
    title: 'A8 · Parameterized Bit-Banged UART Driver',
    parSize: 18,
    summary: 'Write uart_tx_byte(a0): poll READY(gp) bit 0, emit start 0, 8 LSB-first bits to UART(gp), stop 1, ret. Transmit a1 then a2.',
    preload: 'gp = 0x10000000 (UART=0x10(gp), READY=0x14(gp)) · a1 = byte1 · a2 = byte2',
    ops: ['mv', 'jal', 'lw', 'andi', 'beq', 'sw', 'li', 'srli', 'addi', 'bne', 'ret'],
    hint: 'Poll READY(gp) until bit 0 is 1; sw x0, UART(gp); loop 8x: andi t0, a0, 1; sw t0, UART(gp); srli a0, a0, 1; then sw 1, UART(gp); ret. Call twice for a1 & a2.',
    starter: '# gp = 0x10000000 · UART(gp) = TX pin · READY(gp) = bit 0 ready flag\n# Call uart_tx_byte for a1, then for a2 (max 20 static ops)\n',
    solution: 'mv a0, a1\njal ra, uart_tx\nmv a0, a2\njal ra, uart_tx\nj done\nuart_tx:\npoll:\nlw t0, READY(gp)\nandi t0, t0, 1\nbeq t0, x0, poll\nsw x0, UART(gp)\nli t2, 8\nbitloop:\nandi t0, a0, 1\nsw t0, UART(gp)\nsrli a0, a0, 1\naddi t2, t2, -1\nbne t2, x0, bitloop\nli t0, 1\nsw t0, UART(gp)\nret\ndone:',
    verify(src) {
      const pairs = [[0x5A, 0xC3], [0xA1, 0x0F]];
      let lastRes = null;
      for (const [b1, b2] of pairs) {
        const txBits = [];
        let readyPolls = 0;
        const mem = new AdvMemBus({
          onMmioRead(off) {
            if (off === 0x14) { readyPolls++; return (readyPolls % 3 === 0) ? 1 : 0; }
            return 0;
          },
          onMmioWrite(off, val) {
            if (off === 0x10) txBits.push(val & 1);
          },
        });
        const res = runRv32(src, { regsInit: { gp: 0x10000000, a1: b1, a2: b2 }, mem });
        lastRes = res;
        if (res.insnCount > 24) return { ok: false, msg: `Static size ${res.insnCount} > 24 — use a subroutine + loop instead of unrolling.`, res };
        if (readyPolls < 2) return { ok: false, msg: 'Did not poll READY(gp) before transmitting!', res };
        const decode8n1 = (bits) => {
          if (bits.length !== 10 || bits[0] !== 0 || bits[9] !== 1) return -1;
          let v = 0;
          for (let i = 0; i < 8; i++) v |= (bits[1 + i] << i);
          return v;
        };
        if (txBits.length !== 20) return { ok: false, msg: `Expected 20 UART bits (2× 8N1 frames), got ${txBits.length}`, res };
        const d1 = decode8n1(txBits.slice(0, 10));
        const d2 = decode8n1(txBits.slice(10, 20));
        if (d1 !== b1 || d2 !== b2) return { ok: false, msg: `Decoded [0x${d1.toString(16)}, 0x${d2.toString(16)}], want [0x${b1.toString(16)}, 0x${b2.toString(16)}]`, res };
      }
      return { ok: true, msg: `Both 8N1 UART frames decoded cleanly with READY handshaking (${lastRes.insnCount} ops).`, res: lastRes };
    },
  },
  {
    id: 'A5',
    track: 'ARM64',
    arch: 'ARM64',
    title: 'A5 · ARM64 Post-Index Pair Scrub (ldp/stp)',
    parSize: 7,
    summary: 'Scrub 16 words in pairs (8 iterations) using ARM64 post-indexed ldp/stp, eor, subs, and cbnz (step cap: 70).',
    preload: 'x0 = 0x80000000 (16 words) · x1 = 0x80000800 (16 masks) · x2 = 8 (pairs)',
    ops: ['ldp', 'eor', 'stp', 'subs', 'cbnz'],
    hint: 'loop: ldp w3, w4, [x0]; ldp w5, w6, [x1], #8; eor w3, w3, w5; eor w4, w4, w6; stp w3, w4, [x0], #8; subs x2, x2, #1; cbnz x2, loop',
    starter: '// ARM64 mode: x0 = 16 words, x1 = 16 syndromes, x2 = 8 pairs\n// Scrub 2 words/iter within 70 steps using ldp/stp post-index\n',
    solution: 'loop:\nldp w3, w4, [x0]\nldp w5, w6, [x1], #8\neor w3, w3, w5\neor w4, w4, w6\nstp w3, w4, [x0], #8\nsubs x2, x2, #1\ncbnz x2, loop',
    verify(src) {
      const mem = new AdvMemBus();
      const orig = [], syn = [];
      for (let i = 0; i < 16; i++) {
        orig.push(u32(0xAA000000 + i * 0x13));
        syn.push(u32(0x00FF00FF ^ (i << 8)));
        mem.storeU32(0x80000000 + i * 4, orig[i]);
        mem.storeU32(0x80000800 + i * 4, syn[i]);
      }
      const res = runArm64(src, { regsInit: { x0: 0x80000000, x1: 0x80000800, x2: 8 }, mem, maxSteps: 70 });
      for (let i = 0; i < 16; i++) {
        const want = u32(orig[i] ^ syn[i]);
        const got = mem.loadU32(0x80000000 + i * 4);
        if (got !== want) return { ok: false, msg: `mem[${i}] = ${hex32(got)}, want ${hex32(want)}`, res };
      }
      return { ok: true, msg: `16 words pair-scrubbed in ${res.steps} ARM64 steps (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'A6',
    track: 'ARM64',
    arch: 'ARM64',
    title: 'A6 · ARM64 NEON 4-Lane Scrub + Scalar Tail',
    parSize: 16,
    summary: 'Scrub 19 words (not a multiple of 4!) with a 4-lane NEON ld1/eor/st1 loop (+16B) plus a scalar tail (+4B) without touching canary mem[19].',
    preload: 'x0 = 0x80000000 · x1 = 0x80000800 · x2 = 19 · canary at mem[19] · step cap: 95',
    ops: ['lsr', 'and', 'ld1', 'eor', 'st1', 'ldr', 'str', 'subs', 'cbz', 'cbnz'],
    hint: 'lsr x3, x2, #2 (4 chunks); and x4, x2, #3 (3 tail). Loop x3: ld1 {v0.4s}, [x0]; ld1 {v1.4s}, [x1], #16; eor v0.16b, v0.16b, v1.16b; st1 {v0.4s}, [x0], #16; subs/cbnz. Then scalar tail loop on x4.',
    starter: '// ARM64 NEON: x0 = words, x1 = masks, x2 = 19\n// Bulk 4-lane NEON loop (+16B) + scalar tail (+4B); leave mem[19] untouched!\n',
    solution: 'lsr x3, x2, #2\nand x4, x2, #3\ncbz x3, tail\nvloop:\nld1 {v0.4s}, [x0]\nld1 {v1.4s}, [x1], #16\neor v0.16b, v0.16b, v1.16b\nst1 {v0.4s}, [x0], #16\nsubs x3, x3, #1\ncbnz x3, vloop\ntail:\ncbz x4, done\nsloop:\nldr w5, [x0]\nldr w6, [x1], #4\neor w5, w5, w6\nstr w5, [x0], #4\nsubs x4, x4, #1\ncbnz x4, sloop\ndone:',
    verify(src) {
      const mem = new AdvMemBus();
      const orig = [], syn = [];
      for (let i = 0; i < 19; i++) {
        orig.push(u32(0x55000000 + i * 0x29));
        syn.push(u32(0x0F0F0F0F + i));
        mem.storeU32(0x80000000 + i * 4, orig[i]);
        mem.storeU32(0x80000800 + i * 4, syn[i]);
      }
      mem.storeU32(0x80000000 + 19 * 4, 0xDEADC0DE); // canary!
      const res = runArm64(src, { regsInit: { x0: 0x80000000, x1: 0x80000800, x2: 19 }, mem, maxSteps: 95 });
      for (let i = 0; i < 19; i++) {
        const want = u32(orig[i] ^ syn[i]);
        const got = mem.loadU32(0x80000000 + i * 4);
        if (got !== want) return { ok: false, msg: `mem[${i}] = ${hex32(got)}, want ${hex32(want)}`, res };
      }
      if (mem.loadU32(0x80000000 + 19 * 4) !== 0xDEADC0DE) {
        return { ok: false, msg: 'Canary word at mem[19] was overwritten! (Buffer overrun)', res };
      }
      return { ok: true, msg: `19 words scrubbed (NEON + tail) in ${res.steps} steps; canary intact.`, res };
    },
  },
  {
    id: 'P8',
    track: 'Capstone',
    arch: 'RV32I',
    title: 'P8 · Unsigned Pointer Bounds (bltu/bgeu)',
    parSize: 6,
    summary: 'Check whether pointer a0 lies inside [a1, a2) across the 0x7FFFFFFF -> 0x80000000 sign boundary. Set a0 = 1 if in bounds, else 0.',
    preload: 'a0 = probe ptr · a1 = 0x7FFFFFF0 (lo) · a2 = 0x80000010 (hi)',
    ops: ['bltu', 'bgeu', 'li', 'j'],
    hint: 'bltu a0, a1, oob; bgeu a0, a2, oob; li a0, 1; j done; oob: li a0, 0; done:',
    starter: '# Check a1 <= a0 < a2 (unsigned! Interval crosses 0x80000000 sign boundary)\n# Return a0 = 1 if inside [a1, a2), else a0 = 0\n',
    solution: 'bltu a0, a1, oob\nbgeu a0, a2, oob\nli a0, 1\nj done\noob:\nli a0, 0\ndone:',
    verify(src, runOpts = {}) {
      const lo = 0x7FFFFFF0, hi = 0x80000010;
      const cases = [
        [0x7FFFFFF0, 1],
        [0x7FFFFFFC, 1],
        [0x80000000, 1],
        [0x8000000C, 1],
        [0x80000010, 0],
        [0x7FFFFFEC, 0],
        [0x00001000, 0],
      ];
      let lastRes = null;
      for (let i = 0; i < cases.length; i++) {
        const [ptr, want] = cases[i];
        const res = runRv32(src, { regsInit: { a0: ptr, a1: lo, a2: hi }, ...(i === 0 ? runOpts : {}) });
        lastRes = res;
        if (res.regs[10] !== want) {
          return { ok: false, msg: `ptr=${hex32(ptr)} in [${hex32(lo)}, ${hex32(hi)}): got a0=${res.regs[10]}, want ${want}`, res };
        }
      }
      return { ok: true, msg: `All 7 sign-boundary pointer checks passed unsigned (${lastRes.insnCount} ops).`, res: lastRes };
    },
  },
  {
    id: 'P9',
    track: 'Capstone',
    arch: 'RV32I',
    title: 'P9 · Recursive Stack Walk (sp + ra Tree XOR)',
    parSize: 19,
    summary: 'Recursively walk a binary fault tree { +0: word, +4: left_ptr, +8: right_ptr } from root a0, returning the XOR of all words in a0 while preserving sp/s0/s1/ra.',
    preload: 'a0 = root node (0x80000000) · sp = 0x10000180 · s0/s1/ra must be restored',
    ops: ['beq', 'addi', 'sw', 'lw', 'mv', 'jal', 'xor', 'ret'],
    hint: 'Base case: beq a0, x0, ret0. Push 12B frame (ra, s0, s1), save node in s0, recurse left 4(s0) -> s1, recurse right 8(s0) -> a0, XOR with s1 and 0(s0), pop frame & ret.',
    starter: '# Binary fault tree node: 0(n)=word, 4(n)=left_ptr, 8(n)=right_ptr (0=NULL)\n# Return XOR checksum of all reachable node words in a0; preserve sp, s0, s1, ra\n',
    solution: 'walk:\nbeq a0, x0, base\naddi sp, sp, -12\nsw ra, 8(sp)\nsw s0, 4(sp)\nsw s1, 0(sp)\nmv s0, a0\nlw a0, 4(s0)\njal ra, walk\nmv s1, a0\nlw a0, 8(s0)\njal ra, walk\nxor a0, a0, s1\nlw t0, 0(s0)\nxor a0, a0, t0\nlw s1, 0(sp)\nlw s0, 4(sp)\nlw ra, 8(sp)\naddi sp, sp, 12\nbase:\nret',
    watchAddrs: [0x80000000, 0x80000010, 0x80000020, 0x10000168, 0x1000016C, 0x10000170, 0x10000174, 0x10000178, 0x1000017C],
    verify(src, runOpts = {}) {
      const mem = new AdvMemBus();
      // 5-node binary tree: root -> (L -> LL, R -> RR)
      const nodes = [
        { a: 0x80000000, w: 0x12340001, l: 0x80000010, r: 0x80000020 },
        { a: 0x80000010, w: 0x00FF0010, l: 0x80000030, r: 0 },
        { a: 0x80000020, w: 0xAA000100, l: 0, r: 0x80000040 },
        { a: 0x80000030, w: 0x00005500, l: 0, r: 0 },
        { a: 0x80000040, w: 0x55550000, l: 0, r: 0 },
      ];
      let want = 0;
      for (const n of nodes) {
        mem.storeU32(n.a, n.w);
        mem.storeU32(n.a + 4, n.l);
        mem.storeU32(n.a + 8, n.r);
        want = u32(want ^ n.w);
      }
      const res = runRv32(src, {
        regsInit: { a0: 0x80000000, sp: 0x10000180, s0: 0x11112222, s1: 0x33334444, ra: 0xFFFFFFFC },
        mem,
        ...runOpts,
      });
      if (res.regs[10] !== want) return { ok: false, msg: `Tree XOR a0=${hex32(res.regs[10])}, want ${hex32(want)}`, res };
      if (res.regs[2] !== 0x10000180) return { ok: false, msg: `sp not restored: ${hex32(res.regs[2])}`, res };
      if (res.regs[8] !== 0x11112222 || res.regs[9] !== 0x33334444) return { ok: false, msg: `Callee-saved s0/s1 clobbered!`, res };
      if (res.regs[1] !== 0xFFFFFFFC) return { ok: false, msg: `ra not restored: ${hex32(res.regs[1])}`, res };
      return { ok: true, msg: `5-node recursive tree XOR=${hex32(want)}; sp/s0/s1/ra preserved (${res.insnCount} ops).`, res };
    },
  },
  {
    id: 'A9',
    track: 'Capstone',
    arch: 'RV32I',
    title: 'A9 · 64-Bit Add-With-Carry & Shift-Add Multiply',
    parSize: 15,
    summary: 'Compute 64-bit sum (a0:lo, a1:hi) += (a2:lo, a3:hi) using sltu carry detection, AND compute 8-bit product a2 = a4 * a5 via shift-and-add (no mul).',
    preload: '(a0,a1) + (a2,a3) -> (a0:lo, a1:hi) · a4 * a5 -> a2',
    ops: ['add', 'sltu', 'mv', 'li', 'andi', 'beq', 'slli', 'srli', 'bne'],
    hint: 'Carry: add t0, a0, a2; sltu t1, t0, a0; add a1, a1, a3; add a1, a1, t1; mv a0, t0. Multiply: li a2, 0; loop while a5!=0: if (a5&1) a2+=a4; a4<<=1; a5>>=1.',
    starter: '# Part 1: 64-bit add (a0:lo, a1:hi) += (a2:lo, a3:hi) using sltu carry\n# Part 2: 8-bit unsigned multiply a2 = a4 * a5 via shift-and-add loop\n',
    solution: 'add t0, a0, a2\nsltu t1, t0, a0\nadd a1, a1, a3\nadd a1, a1, t1\nmv a0, t0\nli a2, 0\nbeq a5, x0, done\nmloop:\nandi t2, a5, 1\nbeq t2, x0, skip\nadd a2, a2, a4\nskip:\nslli a4, a4, 1\nsrli a5, a5, 1\nbne a5, x0, mloop\ndone:',
    verify(src, runOpts = {}) {
      const cases = [
        { lo1: 0xFFFFFFFF, hi1: 0x00000001, lo2: 0x00000002, hi2: 0x00000003, m1: 13, m2: 19 },
        { lo1: 0x80000000, hi1: 0x00000000, lo2: 0x80000000, hi2: 0x00000000, m1: 255, m2: 255 },
        { lo1: 0x12345678, hi1: 0x00000005, lo2: 0x11111111, hi2: 0x00000002, m1: 42, m2: 0 },
      ];
      let lastRes = null;
      for (let i = 0; i < cases.length; i++) {
        const c = cases[i];
        const res = runRv32(src, {
          regsInit: { a0: c.lo1, a1: c.hi1, a2: c.lo2, a3: c.hi2, a4: c.m1, a5: c.m2 },
          ...(i === 0 ? runOpts : {}),
        });
        lastRes = res;
        const sumLo = u32(c.lo1 + c.lo2);
        const carry = (sumLo < u32(c.lo1)) ? 1 : 0;
        const sumHi = u32(c.hi1 + c.hi2 + carry);
        const prod = u32(c.m1 * c.m2);
        if (res.regs[10] !== sumLo || res.regs[11] !== sumHi) {
          return { ok: false, msg: `64-bit sum got (${hex32(res.regs[10])}, ${hex32(res.regs[11])}), want (${hex32(sumLo)}, ${hex32(sumHi)})`, res };
        }
        if (res.regs[12] !== prod) {
          return { ok: false, msg: `${c.m1} * ${c.m2}: got a2=${res.regs[12]}, want ${prod}`, res };
        }
      }
      return { ok: true, msg: `All 3 64-bit carry-add & shift-add multiply vectors matched (${lastRes.insnCount} ops).`, res: lastRes };
    },
  },
  {
    id: 'A10',
    track: 'Capstone',
    arch: 'RV32I',
    title: 'A10 · Trap / ISR Context Save (mepc + mret)',
    parSize: 16,
    summary: 'Save clobbered t0–t2 onto sp, read & acknowledge MMIO IRQ(gp) by writing 1, increment counter at 0(a0), restore t0–t2 & sp identically, and return via mret.',
    preload: 'gp = 0x10000000 (IRQ=0x18(gp)) · a0 = 0x80000000 (irq_count) · sp = 0x10000140 · live t0–t2',
    ops: ['addi', 'sw', 'lw', 'li', 'mret'],
    hint: 'Push t0,t1,t2 on sp (-12); lw t0, IRQ(gp); li t1, 1; sw t1, IRQ(gp); lw t2, 0(a0); addi t2, t2, 1; sw t2, 0(a0); restore t0,t1,t2 & sp (+12); mret.',
    starter: '# Hardware IRQ arrived mid-loop! Foreground holds live data in t0, t1, t2.\n# 1. Push t0..t2 onto sp   2. Ack IRQ(gp) by writing 1\n# 3. Increment word at 0(a0)   4. Restore t0..t2 & sp   5. mret\n',
    solution: 'addi sp, sp, -12\nsw t0, 0(sp)\nsw t1, 4(sp)\nsw t2, 8(sp)\nlw t0, IRQ(gp)\nli t1, 1\nsw t1, IRQ(gp)\nlw t2, 0(a0)\naddi t2, t2, 1\nsw t2, 0(a0)\nlw t0, 0(sp)\nlw t1, 4(sp)\nlw t2, 8(sp)\naddi sp, sp, 12\nmret',
    watchAddrs: [0x80000000, 0x10000134, 0x10000138, 0x1000013C],
    verify(src, runOpts = {}) {
      let irqPending = 1;
      let irqCleared = false;
      const mem = new AdvMemBus({
        onMmioRead(off) {
          if (off === 0x18) return irqPending;
          return 0;
        },
        onMmioWrite(off, val) {
          if (off === 0x18 && (val & 1)) { irqPending = 0; irqCleared = true; }
        },
      });
      mem.storeU32(0x80000000, 7);
      const res = runRv32(src, {
        regsInit: {
          gp: 0x10000000, a0: 0x80000000, sp: 0x10000140,
          t0: 0xDEAD0001, t1: 0xBEEF0002, t2: 0xCAFE0003,
        },
        mem,
        mepc: 0xFFFFFFFC,
        ...runOpts,
      });
      if (!res.mretExecuted) return { ok: false, msg: 'ISR must return via mret (not ret or fallthrough)!', res };
      if (!irqCleared || irqPending !== 0) return { ok: false, msg: 'MMIO IRQ(gp) bit 0 was not cleared!', res };
      if (mem.loadU32(0x80000000) !== 8) return { ok: false, msg: `irq_count = ${mem.loadU32(0x80000000)}, want 8`, res };
      if (res.regs[2] !== 0x10000140) return { ok: false, msg: `sp not restored: ${hex32(res.regs[2])}`, res };
      if (res.regs[5] !== 0xDEAD0001 || res.regs[6] !== 0xBEEF0002 || res.regs[7] !== 0xCAFE0003) {
        return { ok: false, msg: 'Foreground t0/t1/t2 registers were clobbered by ISR!', res };
      }
      return { ok: true, msg: `IRQ acknowledged, counter=8, t0–t2 & sp preserved, returned via mret (${res.insnCount} ops).`, res };
    },
  },
];

/* ---------- UI Controller (CSP-safe modal inside refresh.html) ---------- */
function getWatchAddrsFor(ex) {
  if (Array.isArray(ex.watchAddrs) && ex.watchAddrs.length) return ex.watchAddrs;
  if (ex.id === 'P6') return [0x80000000, 0x80000004, 0x80000008, 0x8000000C, 0x10000138, 0x1000013C];
  if (ex.id === 'P1') return [0x80000C00];
  if (ex.id === 'P5') return [0x80000C00, 0x80000000, 0x80000010, 0x80000024, 0x80000038];
  if (ex.id === 'P4') return [0x80000040, 0x80000120, 0x80000008, 0x80000280, 0x80000080];
  if (ex.id === 'A1') return [0x80000000, 0x80000800, 0x80000804, 0x80000808, 0x8000080C];
  return [0x80000000, 0x80000004, 0x80000008, 0x8000000C, 0x80000010, 0x80000014, 0x80000018, 0x8000001C];
}

export function createAdvLabController({ onRewardBytes, onClose, onOpen, onCloudSave } = {}) {
  const $ = (id) => document.getElementById(id);
  let state = { solved: {}, code: {} };
  try {
    const raw = localStorage.getItem(ADV_SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        state.solved = p.solved && typeof p.solved === 'object' ? p.solved : {};
        state.code = p.code && typeof p.code === 'object' ? p.code : {};
      }
    }
  } catch {}

  let activeIdx = 0;
  let lastReport = null;
  let showHint = false;
  let traceState = null; // { code, exId, trace, initMem, watchAddrs, idx, err }

  const persist = (syncCloud = false) => {
    try { localStorage.setItem(ADV_SAVE_KEY, JSON.stringify(state)); } catch {}
    if (syncCloud && onCloudSave) onCloudSave();
  };

  const resetTrace = () => { traceState = null; };

  const stepTrace = (code) => {
    const ex = ADV_EXERCISES[activeIdx];
    if (!traceState || traceState.exId !== ex.id || traceState.code !== code) {
      const watchAddrs = getWatchAddrsFor(ex);
      _activeTraceCfg = { captured: false, watchAddrs, result: null };
      let err = null;
      try {
        ex.verify(code);
      } catch (e) {
        err = e.message || String(e);
      } finally {
        const res = _activeTraceCfg.result;
        _activeTraceCfg = null;
        traceState = {
          code,
          exId: ex.id,
          trace: res && Array.isArray(res.trace) ? res.trace : [],
          initMem: res ? res.initMem : null,
          watchAddrs,
          idx: 0,
          err,
        };
      }
    } else if (traceState.idx < traceState.trace.length - 1) {
      traceState.idx++;
    }
    render();
  };

  const solvedCount = () => ADV_EXERCISES.filter((ex) => state.solved[ex.id]).length;

  const syncBadge = () => {
    const b = $('rf-adv-lab-count');
    if (b) b.textContent = `${solvedCount()}/${ADV_EXERCISES.length} CLEARED`;
  };

  const render = () => {
    syncBadge();
    const nav = $('rf-adv-nav');
    const body = $('rf-adv-body');
    if (!nav || !body) return;

    nav.replaceChildren();
    ADV_EXERCISES.forEach((ex, idx) => {
      const done = state.solved[ex.id];
      const btn = h('button', 'rf-sbtn mono rf-adv-nav-btn' + (idx === activeIdx ? ' is-on' : '') + (done ? ' is-done' : ''));
      btn.type = 'button';
      btn.textContent = `${done ? '✓ ' : ''}${ex.id} · ${ex.arch}`;
      btn.title = ex.title;
      btn.addEventListener('click', () => {
        activeIdx = idx;
        lastReport = null;
        showHint = false;
        resetTrace();
        render();
      });
      nav.appendChild(btn);
    });

    const ex = ADV_EXERCISES[activeIdx];
    const done = state.solved[ex.id];
    const curCode = state.code[ex.id] ?? ex.starter;

    body.replaceChildren();

    const head = h('div', 'rf-adv-ex-head');
    head.append(
      h('strong', null, ex.title),
      h('span', 'rf-tab-pill mono', `${ex.arch} · Par ${ex.parSize}${done ? (done.par ? ' · ⭐ PAR' : ' · ✓ CLEARED') : ''}`),
    );
    body.appendChild(head);

    body.appendChild(h('p', 'rf-adv-desc', ex.summary));
    body.appendChild(h('div', 'rf-adv-preload mono', `Preload: ${ex.preload}`));

    const opsRow = h('div', 'rf-adv-ops mono');
    opsRow.appendChild(h('span', 'muted', 'Key ops: '));
    for (const op of ex.ops) opsRow.appendChild(h('code', 'rf-adv-op-chip', op));
    body.appendChild(opsRow);

    const ta = document.createElement('textarea');
    ta.className = 'rf-adv-editor mono';
    ta.spellcheck = false;
    ta.rows = 11;
    ta.value = curCode;
    ta.setAttribute('aria-label', `${ex.title} assembly editor`);
    ta.addEventListener('input', () => {
      state.code[ex.id] = ta.value;
      resetTrace();
      persist();
    });
    ta.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runVerify(ta.value);
      }
    });
    body.appendChild(ta);

    const acts = h('div', 'rf-adv-acts');
    const runBtn = h('button', 'rf-btn rf-primary', '▶ Run & Verify (Ctrl+Enter)');
    runBtn.type = 'button';
    runBtn.addEventListener('click', () => runVerify(ta.value));

    const stepBtn = h('button', 'rf-btn', '⏭ Step');
    stepBtn.type = 'button';
    stepBtn.title = 'Single-step through instruction trace & memory watch';
    stepBtn.addEventListener('click', () => stepTrace(ta.value));

    const rstTraceBtn = h('button', 'rf-btn', '⏮ Reset Trace');
    rstTraceBtn.type = 'button';
    rstTraceBtn.disabled = !traceState;
    rstTraceBtn.addEventListener('click', () => { resetTrace(); render(); });

    const hintBtn = h('button', 'rf-btn', showHint ? 'Hide Hint' : '💡 Hint');
    hintBtn.type = 'button';
    hintBtn.addEventListener('click', () => { showHint = !showHint; render(); });

    const resetBtn = h('button', 'rf-btn', '↻ Reset');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      state.code[ex.id] = ex.starter;
      lastReport = null;
      resetTrace();
      persist();
      render();
    });

    const solBtn = h('button', 'rf-btn', '📋 Solution');
    solBtn.type = 'button';
    solBtn.addEventListener('click', () => {
      state.code[ex.id] = ex.solution;
      lastReport = null;
      resetTrace();
      persist();
      render();
    });

    acts.append(runBtn, stepBtn, rstTraceBtn, hintBtn, resetBtn, solBtn);
    body.appendChild(acts);

    if (showHint) {
      body.appendChild(h('div', 'rf-adv-hint mono', `💡 ${ex.hint}`));
    }

    if (lastReport) {
      const rep = h('div', 'rf-adv-report mono ' + (lastReport.ok ? 'is-ok' : 'is-err'));
      rep.appendChild(h('div', null, (lastReport.ok ? '✓ PASS · ' : '✗ FAIL · ') + lastReport.msg));
      if (lastReport.res && lastReport.res.regs) {
        const r = lastReport.res.regs;
        const regLine = ex.arch === 'ARM64'
          ? `x0=${hex32(r[0])}  x1=${hex32(r[1])}  x2=${hex32(r[2])}  x3=${hex32(r[3])}  x4=${hex32(r[4])}`
          : `a0=${hex32(r[10])}  a1=${hex32(r[11])}  a2=${hex32(r[12])}  t0=${hex32(r[5])}  sp=${hex32(r[2])}`;
        rep.appendChild(h('div', 'rf-adv-regs', regLine));
      }
      body.appendChild(rep);
    }

    if (traceState && traceState.exId === ex.id) {
      const dbg = h('div', 'rf-adv-dbg mono');
      if (traceState.err && traceState.trace.length === 0) {
        dbg.appendChild(h('div', 'rf-adv-dbg-head is-err', `Trace error: ${traceState.err}`));
      } else if (traceState.trace.length > 0) {
        const frame = traceState.trace[traceState.idx];
        const prevFrame = traceState.idx > 0 ? traceState.trace[traceState.idx - 1] : null;
        const headRow = h('div', 'rf-adv-dbg-head');
        headRow.append(
          h('strong', null, `Step ${frame.step} / ${traceState.trace.length}`),
          h('span', 'rf-adv-dbg-insn', `L${frame.line}: ${frame.raw}`),
        );
        dbg.appendChild(headRow);

        const r = frame.regs;
        const regStr = ex.arch === 'ARM64'
          ? `x0=${hex32(r[0])} x1=${hex32(r[1])} x2=${hex32(r[2])} x3=${hex32(r[3])} x4=${hex32(r[4])} w5=${hex32(r[5])}`
          : `a0=${hex32(r[10])} a1=${hex32(r[11])} a2=${hex32(r[12])} t0=${hex32(r[5])} t1=${hex32(r[6])} s0=${hex32(r[8])} sp=${hex32(r[2])}`;
        dbg.appendChild(h('div', 'rf-adv-regs', regStr));

        if (frame.memSnap && traceState.watchAddrs.length) {
          const prevSnap = prevFrame ? prevFrame.memSnap : traceState.initMem;
          const tbl = h('div', 'rf-adv-mem');
          tbl.appendChild(h('div', 'rf-adv-mem-title', 'LIVE MEMORY WATCH'));
          const grid = h('div', 'rf-adv-mem-grid');
          for (const rawA of traceState.watchAddrs) {
            const a = u32(rawA);
            const curVal = frame.memSnap[a] ?? 0;
            const oldVal = prevSnap ? (prevSnap[a] ?? 0) : curVal;
            const changed = curVal !== oldVal;
            const cell = h('div', 'rf-adv-mem-cell' + (changed ? ' is-changed' : ''));
            cell.append(
              h('span', 'rf-adv-mem-addr', hex32(a)),
              h('span', 'rf-adv-mem-val', hex32(curVal)),
            );
            grid.appendChild(cell);
          }
          tbl.appendChild(grid);
          dbg.appendChild(tbl);
        }
      } else {
        dbg.appendChild(h('div', 'rf-adv-dbg-head', '0 instructions executed.'));
      }
      body.appendChild(dbg);
    }

    const foot = $('rf-adv-page');
    if (foot) foot.textContent = `${activeIdx + 1} / ${ADV_EXERCISES.length}`;
  };

  const runVerify = (code) => {
    const ex = ADV_EXERCISES[activeIdx];
    try {
      const out = ex.verify(code);
      lastReport = out;
      if (out.ok) {
        const isFirst = !state.solved[ex.id];
        const hitPar = out.res && out.res.insnCount <= ex.parSize;
        state.solved[ex.id] = {
          par: Boolean(hitPar || state.solved[ex.id]?.par),
          insns: out.res?.insnCount || 0,
          steps: out.res?.steps || 0,
          ts: Date.now(),
        };
        persist(true);
        if (isFirst && onRewardBytes) {
          onRewardBytes(250, `${ex.id} Advanced Lab Clear`);
          lastReport.msg += ' · +250 B!';
        }
      }
    } catch (err) {
      lastReport = { ok: false, msg: err.message || String(err) };
    }
    render();
  };

  $('rf-adv-close')?.addEventListener('click', () => { if (onClose) onClose(); });
  $('rf-adv-lab')?.addEventListener('click', (e) => { if (e.target === $('rf-adv-lab') && onClose) onClose(); });
  $('rf-adv-prev')?.addEventListener('click', () => {
    activeIdx = (activeIdx + ADV_EXERCISES.length - 1) % ADV_EXERCISES.length;
    lastReport = null; showHint = false; resetTrace(); render();
  });
  $('rf-adv-next')?.addEventListener('click', () => {
    activeIdx = (activeIdx + 1) % ADV_EXERCISES.length;
    lastReport = null; showHint = false; resetTrace(); render();
  });

  syncBadge();
  return {
    open(idx) {
      if (typeof idx === 'number' && idx >= 0 && idx < ADV_EXERCISES.length) activeIdx = idx;
      lastReport = null;
      showHint = false;
      resetTrace();
      render();
      if (onOpen) onOpen();
    },
    syncBadge,
  };
}
