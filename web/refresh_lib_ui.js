// BURNOUT Refresh: Library (Player Functions & Macros), Test Bench, Calling-Convention Coach (#61)
// and Single-Source Module Data Sheets with Procedural SVG Pinout & Timing Diagrams (#60).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero innerHTML, zero inline styles, CSP-safe DOM + SVG creation only.

const LIB_STORE_KEY = 'burnout.lib.v1';
const SVG_NS = 'http://www.w3.org/2000/svg';
const IDENT_RE = /^[a-z_][a-z0-9_]{0,15}$/;

// Must match core/refresh.h ROP_* & core/ref_lib.h constants
const ROP_LI = 0, ROP_ADDI = 1, ROP_ADD = 2, ROP_SUB = 3, ROP_LW = 4, ROP_SW = 5;
const ROP_BEQ = 6, ROP_BNE = 7, ROP_BLT = 8, ROP_BGE = 9, ROP_JAL = 10, ROP_J = 11;
const ROP_ANDI = 12, ROP_SLLI = 13, ROP_SRLI = 14, ROP_OR = 15, ROP_XOR = 16, ROP_JALR = 17;
const RFUNC_FUNC = 1, RFUNC_MACRO = 2;
const REF_USER_CALL_BASE = 1024;
const GP_SLOT_NAMES = {
  0: 'MOVE', 4: 'REPAIR', 8: 'SENSE', 12: 'TICKS', 16: 'POSX', 20: 'ROWMASK',
  24: 'CELL', 28: 'VAL', 32: 'GPIO', 36: 'SPI', 40: 'UART', 44: 'BANK',
  48: 'MOVED', 52: 'SCAN', 56: 'STRESS',
};

const REG_NAMES = [
  'x0','ra','sp','gp','tp','t0','t1','t2','s0','s1','a0','a1','a2','a3','a4','a5',
  'a6','a7','s2','s3','s4','s5','s6','s7','s8','s9','s10','s11','t3','t4','t5','t6'
];

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function svgEl(tag, attrs) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  return n;
}

/** Build a procedural SVG chip/pinout block diagram from comma-separated pin names. */
function buildPinoutSvg(title, bus, pinsCsv) {
  const pins = (pinsCsv || 'VCC,GND,CLK,DATA').split(',').map((s) => s.trim()).filter(Boolean);
  const half = Math.ceil(pins.length / 2);
  const h = Math.max(96, 36 + half * 22);
  const svg = svgEl('svg', { viewBox: '0 0 320 ' + h, class: 'ds-svg', role: 'img', 'aria-label': title + ' pinout' });

  // Chip body
  svg.appendChild(svgEl('rect', { x: 90, y: 12, width: 140, height: h - 24, rx: 10, class: 'ds-chip' }));
  // Pin-1 notch
  svg.appendChild(svgEl('circle', { cx: 104, cy: 24, r: 4, class: 'ds-notch' }));

  const t1 = svgEl('text', { x: 160, y: Math.floor(h / 2) - 4, 'text-anchor': 'middle', class: 'ds-chip-title' });
  t1.textContent = title.slice(0, 18);
  svg.appendChild(t1);
  const t2 = svgEl('text', { x: 160, y: Math.floor(h / 2) + 12, 'text-anchor': 'middle', class: 'ds-chip-bus' });
  t2.textContent = bus + ' BUS';
  svg.appendChild(t2);

  pins.forEach((pin, idx) => {
    const left = idx < half;
    const row = left ? idx : idx - half;
    const y = 30 + row * 22;
    if (left) {
      svg.appendChild(svgEl('line', { x1: 62, y1: y, x2: 90, y2: y, class: 'ds-wire' }));
      svg.appendChild(svgEl('circle', { cx: 60, cy: y, r: 3, class: 'ds-pad' }));
      const lbl = svgEl('text', { x: 54, y: y + 4, 'text-anchor': 'end', class: 'ds-pin-lbl' });
      lbl.textContent = pin;
      svg.appendChild(lbl);
    } else {
      svg.appendChild(svgEl('line', { x1: 230, y1: y, x2: 258, y2: y, class: 'ds-wire' }));
      svg.appendChild(svgEl('circle', { cx: 260, cy: y, r: 3, class: 'ds-pad' }));
      const lbl = svgEl('text', { x: 266, y: y + 4, 'text-anchor': 'start', class: 'ds-pin-lbl' });
      lbl.textContent = pin;
      svg.appendChild(lbl);
    }
  });
  return svg;
}

/** Build a procedural SVG timing waveform diagram from "SIG:010101;SIG2:001100". */
function buildTimingSvg(timingSpec) {
  const lanes = (timingSpec || 'CLK:01010101').split(';').map((s) => {
    const [name, bits] = s.split(':');
    return { name: (name || 'SIG').trim(), bits: (bits || '0101').trim() };
  }).filter((l) => l.bits.length > 0);

  const rowH = 26;
  const h = Math.max(48, 16 + lanes.length * rowH);
  const svg = svgEl('svg', { viewBox: '0 0 320 ' + h, class: 'ds-svg', role: 'img', 'aria-label': 'Timing diagram' });

  lanes.forEach((lane, idx) => {
    const yBase = 10 + idx * rowH;
    const yHi = yBase + 4;
    const yLo = yBase + 18;
    const lbl = svgEl('text', { x: 4, y: yBase + 15, class: 'ds-pin-lbl' });
    lbl.textContent = lane.name;
    svg.appendChild(lbl);

    const x0 = 56;
    const step = Math.floor(252 / Math.max(1, lane.bits.length));
    let d = '';
    let prev = null;
    for (let i = 0; i < lane.bits.length; i++) {
      const bit = lane.bits[i] === '1' ? 1 : 0;
      const x = x0 + i * step;
      const y = bit ? yHi : yLo;
      if (i === 0) d += 'M ' + x + ' ' + y;
      else {
        if (bit !== prev) d += ' L ' + x + ' ' + y;
      }
      d += ' L ' + (x + step) + ' ' + y;
      prev = bit;
    }
    svg.appendChild(svgEl('path', { d, class: 'ds-wave ' + (idx === 0 ? 'clk' : 'sig') }));
  });
  return svg;
}

/** Migrate & load burnout.lib.v1 from localStorage. */
export function loadUserLibrary() {
  try {
    const raw = localStorage.getItem(LIB_STORE_KEY);
    if (!raw) return { version: 1, entries: [], tests: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { version: 1, entries: [], tests: {} };
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    const tests = (parsed.tests && typeof parsed.tests === 'object') ? parsed.tests : {};
    return { version: 1, entries, tests };
  } catch {
    return { version: 1, entries: [], tests: {} };
  }
}

export function saveUserLibrary(lib) {
  try {
    localStorage.setItem(LIB_STORE_KEY, JSON.stringify({
      version: 1,
      entries: lib.entries || [],
      tests: lib.tests || {},
    }));
  } catch {}
}

/** Export library entries as plain .s assembly text for sharing. */
export function exportLibraryAsm(entries) {
  const lines = ['# BURNOUT Refresh Library (.s)', ''];
  for (const e of entries) {
    const kind = e.kind === RFUNC_MACRO ? 'macro' : 'func';
    const args = (e.argNames || []).slice(0, e.nargs || 0).map((a, i) => 'a' + i + '=' + a).join(', ');
    lines.push(`# ${kind} ${e.name}(${args})${e.ret ? ' -> a0' : ''}`);
    lines.push(`${e.name}:`);
    for (const op of (e.ops || [])) {
      lines.push('  ' + formatOpText(op));
    }
    lines.push('');
  }
  return lines.join('\n');
}

function formatOpText(op) {
  const r = (i) => REG_NAMES[i] || ('x' + i);
  const slot = (rs1, imm) => (rs1 === 3 && GP_SLOT_NAMES[imm] ? `${GP_SLOT_NAMES[imm]}(gp)` : `${imm}(${r(rs1)})`);
  switch (op.op) {
    case ROP_LI:   return `li ${r(op.rd)}, ${op.imm}`;
    case ROP_ADDI: return (op.rd === 0 && op.rs1 === 0 && op.imm === 0) ? 'nop' : `addi ${r(op.rd)}, ${r(op.rs1)}, ${op.imm}`;
    case ROP_ADD:  return `add ${r(op.rd)}, ${r(op.rs1)}, ${r(op.rs2)}`;
    case ROP_SUB:  return `sub ${r(op.rd)}, ${r(op.rs1)}, ${r(op.rs2)}`;
    case ROP_LW:   return `lw ${r(op.rd)}, ${slot(op.rs1, op.imm)}`;
    case ROP_SW:   return `sw ${r(op.rs2)}, ${slot(op.rs1, op.imm)}`;
    case ROP_BEQ:  return `beq ${r(op.rs1)}, ${r(op.rs2)}, ${op.imm}`;
    case ROP_BNE:  return `bne ${r(op.rs1)}, ${r(op.rs2)}, ${op.imm}`;
    case ROP_BLT:  return `blt ${r(op.rs1)}, ${r(op.rs2)}, ${op.imm}`;
    case ROP_BGE:  return `bge ${r(op.rs1)}, ${r(op.rs2)}, ${op.imm}`;
    case ROP_JAL:  return `jal ${r(op.rd)}, ${op.imm}`;
    case ROP_J:    return `j ${op.imm}`;
    case ROP_ANDI: return `andi ${r(op.rd)}, ${r(op.rs1)}, ${op.imm}`;
    case ROP_SLLI: return `slli ${r(op.rd)}, ${r(op.rs1)}, ${op.imm}`;
    case ROP_SRLI: return `srli ${r(op.rd)}, ${r(op.rs1)}, ${op.imm}`;
    case ROP_OR:   return `or ${r(op.rd)}, ${r(op.rs1)}, ${r(op.rs2)}`;
    case ROP_XOR:  return `xor ${r(op.rd)}, ${r(op.rs1)}, ${r(op.rs2)}`;
    case ROP_JALR: return (op.rd === 0 && op.rs1 === 1 && op.imm === 0) ? 'ret' : `jalr ${r(op.rd)}, ${op.imm}(${r(op.rs1)})`;
    default:       return 'nop';
  }
}

/** Parse plain .s text back into library entries (simple, fault-tolerant). */
export function importLibraryAsm(text) {
  const entries = [];
  let cur = null;
  const regId = (s) => {
    const idx = REG_NAMES.indexOf((s || '').trim());
    return idx >= 0 ? idx : 0;
  };
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = line.match(/^#\s*(func|macro)\s+([a-z_][a-z0-9_]{0,15})\(([^)]*)\)(\s*->\s*a0)?/i);
      if (m) {
        const argParts = m[3].trim() ? m[3].split(',').map((p) => p.split('=').pop().trim()) : [];
        cur = {
          name: m[2],
          kind: m[1].toLowerCase() === 'macro' ? RFUNC_MACRO : RFUNC_FUNC,
          nargs: Math.min(4, argParts.length),
          argNames: argParts.slice(0, 4),
          ret: m[4] ? 1 : 0,
          ops: [],
        };
        entries.push(cur);
      }
      continue;
    }
    if (line.endsWith(':')) {
      const nm = line.slice(0, -1).trim();
      if (!cur || cur.name !== nm) {
        if (IDENT_RE.test(nm)) {
          cur = { name: nm, kind: RFUNC_FUNC, nargs: 1, argNames: ['a0'], ret: 1, ops: [] };
          entries.push(cur);
        }
      }
      continue;
    }
    if (!cur) continue;
    const tok = line.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
    const mn = tok[0];
    if (mn === 'ret') cur.ops.push({ op: ROP_JALR, rd: 0, rs1: 1, rs2: 0, imm: 0 });
    else if (mn === 'li' && tok.length >= 3) cur.ops.push({ op: ROP_LI, rd: regId(tok[1]), rs1: 0, rs2: 0, imm: parseInt(tok[2], 10) || 0 });
    else if (mn === 'addi' && tok.length >= 4) cur.ops.push({ op: ROP_ADDI, rd: regId(tok[1]), rs1: regId(tok[2]), rs2: 0, imm: parseInt(tok[3], 10) || 0 });
    else if (mn === 'add' && tok.length >= 4) cur.ops.push({ op: ROP_ADD, rd: regId(tok[1]), rs1: regId(tok[2]), rs2: regId(tok[3]), imm: 0 });
    else if (mn === 'sub' && tok.length >= 4) cur.ops.push({ op: ROP_SUB, rd: regId(tok[1]), rs1: regId(tok[2]), rs2: regId(tok[3]), imm: 0 });
    else if ((mn === 'lw' || mn === 'sw') && tok.length >= 3) {
      const m = tok[2].match(/^(-?\d+)\(([^)]+)\)$/);
      if (m) {
        const imm = parseInt(m[1], 10) || 0, base = regId(m[2]);
        if (mn === 'lw') cur.ops.push({ op: ROP_LW, rd: regId(tok[1]), rs1: base, rs2: 0, imm });
        else cur.ops.push({ op: ROP_SW, rd: 0, rs1: base, rs2: regId(tok[1]), imm });
      }
    }
  }
  return entries;
}

/** Sync JS user library entries into the C core (g_rf_ulib) via WASM exports. */
export function syncLibraryToWasm(ex, mem, entries) {
  const memory = mem || (ex && ex.memory);
  if (!ex || !ex.rf_ulib_init || !memory) return [];
  ex.rf_ulib_init();
  const ptr = ex.rf_ulib_name_ptr();
  const buf = new Uint8Array(memory.buffer);
  const enc = new TextEncoder();
  const writeStr = (s, maxLen) => {
    const bytes = enc.encode(String(s || '').slice(0, maxLen));
    for (let i = 0; i < bytes.length; i++) buf[ptr + i] = bytes[i];
    buf[ptr + bytes.length] = 0;
  };
  const slotMap = [];
  for (const e of entries) {
    writeStr(e.name, 15);
    const slot = ex.rf_ulib_create(e.kind || RFUNC_FUNC, e.nargs || 0, e.ret ? 1 : 0);
    if (slot < 0) continue;
    for (let a = 0; a < (e.nargs || 0) && a < 4; a++) {
      writeStr((e.argNames && e.argNames[a]) || ('a' + a), 11);
      ex.rf_ulib_set_arg_name(slot, a);
    }
    for (const op of (e.ops || [])) {
      ex.rf_ulib_push_op(slot, op.op, op.rd || 0, op.rs1 || 0, op.rs2 || 0, op.imm || 0);
    }
    slotMap.push({ slot, entry: e });
  }
  return slotMap;
}

/** Create & mount the Library + Test Bench + Module Data-Sheet modal controller. */
export function createRefreshLibraryUI({
  ex, mem, str, onInsertCall, onLibraryChanged, onCoachNote, getCurrentProgramText, parseProgramText,
}) {
  const modal = document.getElementById('rf-lib-modal');
  const body = document.getElementById('rf-lib-body');
  const closeBtn = document.getElementById('rf-lib-close');
  const tabLib = document.getElementById('rf-lib-tab-lib');
  const tabBench = document.getElementById('rf-lib-tab-bench');
  const tabSheets = document.getElementById('rf-lib-tab-sheets');

  let state = loadUserLibrary();
  // Seed one helpful Watch-Copy-Do starter function if library is empty
  if (!state.entries.length) {
    state.entries.push({
      name: 'double_a0',
      kind: RFUNC_FUNC,
      nargs: 1,
      argNames: ['val'],
      ret: 1,
      ops: [
        { op: ROP_ADD, rd: 10, rs1: 10, rs2: 10, imm: 0 },
        { op: ROP_JALR, rd: 0, rs1: 1, rs2: 0, imm: 0 },
      ],
    });
    state.tests.double_a0 = [{ a0: 5, a1: 0, a2: 0, a3: 0, expect: 10 }];
    saveUserLibrary(state);
  }

  let activeTab = 'lib';
  let benchSlotIdx = 0;
  let sheetTier = 7; // Default to I2C Drill data sheet

  const sync = () => syncLibraryToWasm(ex, mem, state.entries);
  sync();

  function setTabs() {
    [tabLib, tabBench, tabSheets].forEach((b) => b && b.classList.remove('on'));
    if (activeTab === 'lib' && tabLib) tabLib.classList.add('on');
    if (activeTab === 'bench' && tabBench) tabBench.classList.add('on');
    if (activeTab === 'sheets' && tabSheets) tabSheets.classList.add('on');
  }

  function render() {
    if (!body) return;
    setTabs();
    while (body.firstChild) body.removeChild(body.firstChild);
    if (activeTab === 'lib') renderLibTab();
    else if (activeTab === 'bench') renderBenchTab();
    else renderSheetsTab();
  }

  let editingIdx = -1;

  function renderLibTab() {
    const intro = el('p', 'ds-note',
      'Macros insert as collapsible Scratch-style blocks and expand inline at 0 call cost before running in WASM. Functions exist once and cost jal + ret (2 cycles per call).');
    body.appendChild(intro);

    // Quick creator form with full source code textarea + "Load Current Code" shortcut
    const form = el('div', 'lib-form');
    const row1 = el('div', 'lib-row');
    const nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.className = 'lib-input';
    nameIn.placeholder = 'macro name (e.g. sweep_east)';
    nameIn.maxLength = 16;

    const kindSel = document.createElement('select');
    kindSel.className = 'lib-select';
    const oM = el('option', '', 'Macro (inline source)'); oM.value = String(RFUNC_MACRO);
    const oF = el('option', '', 'Function (jal/ret)');    oF.value = String(RFUNC_FUNC);
    kindSel.appendChild(oM); kindSel.appendChild(oF);

    const argsSel = document.createElement('select');
    argsSel.className = 'lib-select';
    for (let i = 0; i <= 4; i++) {
      const o = el('option', '', i + ' arg' + (i === 1 ? '' : 's'));
      o.value = String(i);
      argsSel.appendChild(o);
    }
    argsSel.value = '0';

    const retChk = document.createElement('input');
    retChk.type = 'checkbox'; retChk.checked = false;
    const retLbl = el('label', 'lib-chk');
    retLbl.appendChild(retChk);
    retLbl.appendChild(document.createTextNode(' returns a0'));

    const loadCurBtn = el('button', 'rf-btn', '📋 Use Current Code');
    loadCurBtn.type = 'button';
    const addBtn = el('button', 'rf-btn primary', '+ Save Macro/Func');
    addBtn.type = 'button';

    row1.appendChild(nameIn);
    row1.appendChild(kindSel);
    row1.appendChild(argsSel);
    row1.appendChild(retLbl);
    form.appendChild(row1);

    const srcTa = document.createElement('textarea');
    srcTa.className = 'lib-textarea mono';
    srcTa.rows = 4;
    srcTa.spellcheck = false;
    srcTa.placeholder = 'Type or paste source code for this macro/function (supports labels & # comments):\nsw x0, REPAIR(gp)\nsw t0, MOVE(gp)';
    form.appendChild(srcTa);

    const row2 = el('div', 'lib-row');
    row2.appendChild(loadCurBtn);
    row2.appendChild(addBtn);
    form.appendChild(row2);

    const errP = el('p', 'ds-err', '');
    form.appendChild(errP);

    loadCurBtn.addEventListener('click', () => {
      if (typeof getCurrentProgramText === 'function') {
        const cur = getCurrentProgramText();
        srcTa.value = cur || '';
        if (!nameIn.value.trim()) nameIn.value = 'my_macro';
        errP.textContent = cur ? 'Loaded current Code window source — give it a name and click Save!' : 'Code window is empty.';
      }
    });

    addBtn.addEventListener('click', () => {
      const nm = nameIn.value.trim().toLowerCase();
      if (!IDENT_RE.test(nm)) {
        errP.textContent = 'Use lowercase letters, digits, or _ starting with a letter or _ (max 16 chars).';
        return;
      }
      const kind = Number(kindSel.value);
      const nargs = Number(argsSel.value);
      const argNames = Array.from({ length: nargs }, (_, i) => 'a' + i);
      let ops = [];
      const rawSrc = srcTa.value.trim();
      if (rawSrc && typeof parseProgramText === 'function') {
        const res = parseProgramText(rawSrc);
        if (res.error) { errP.textContent = res.error; return; }
        ops = res.insns || [];
      } else if (rawSrc) {
        const parsed = importLibraryAsm(`# macro ${nm}()\n${nm}:\n${rawSrc}`);
        ops = (parsed[0] && parsed[0].ops) || [];
      } else {
        ops = kind === RFUNC_FUNC
          ? [{ op: ROP_ADDI, rd: 10, rs1: 10, rs2: 0, imm: 1 }, { op: ROP_JALR, rd: 0, rs1: 1, rs2: 0, imm: 0 }]
          : [{ op: ROP_SW, rd: 0, rs1: 3, rs2: 0, imm: 4 }];
      }
      if (!ops.length) {
        errP.textContent = 'Enter at least one valid instruction.';
        return;
      }
      const existing = state.entries.findIndex((x) => x.name === nm);
      const entryObj = { name: nm, kind, nargs, argNames, ret: retChk.checked ? 1 : 0, ops };
      if (existing >= 0) state.entries[existing] = entryObj;
      else state.entries.push(entryObj);
      saveUserLibrary(state);
      sync();
      if (typeof onLibraryChanged === 'function') onLibraryChanged();
      render();
    });
    body.appendChild(form);

    // List of player entries
    const list = el('div', 'lib-list');
    state.entries.forEach((e, idx) => {
      const card = el('div', 'lib-card');
      const head = el('div', 'lib-card-head');
      head.appendChild(el('span', 'lib-badge ' + (e.kind === RFUNC_MACRO ? 'macro' : 'func'),
        e.kind === RFUNC_MACRO ? 'MACRO' : 'FUNC'));
      const sigArgs = (e.argNames || []).slice(0, e.nargs || 0).map((a, i) => 'a' + i + '=' + a).join(', ');
      head.appendChild(el('strong', 'lib-sig', `${e.name}(${sigArgs})${e.ret ? ' -> a0' : ''}`));
      head.appendChild(el('span', 'lib-meta',
        e.kind === RFUNC_MACRO ? `${e.ops.length} lines · 0c call` : `${e.ops.length} lines · 2c call`));
      card.appendChild(head);

      if (editingIdx === idx) {
        const edTa = document.createElement('textarea');
        edTa.className = 'lib-textarea mono';
        edTa.rows = Math.max(3, Math.min(10, (e.ops || []).length + 1));
        edTa.spellcheck = false;
        edTa.value = (e.ops || []).map(formatOpText).join('\n');
        const edErr = el('p', 'ds-err', '');
        const edRow = el('div', 'lib-acts');
        const saveEd = el('button', 'rf-btn primary', '✓ Save Source');
        saveEd.type = 'button';
        const cancelEd = el('button', 'rf-btn', 'Cancel');
        cancelEd.type = 'button';
        saveEd.addEventListener('click', () => {
          if (typeof parseProgramText === 'function') {
            const res = parseProgramText(edTa.value);
            if (res.error) { edErr.textContent = res.error; return; }
            if (!res.insns || !res.insns.length) { edErr.textContent = 'Enter at least one instruction.'; return; }
            e.ops = res.insns;
          }
          editingIdx = -1;
          saveUserLibrary(state); sync(); if (typeof onLibraryChanged === 'function') onLibraryChanged(); render();
        });
        cancelEd.addEventListener('click', () => { editingIdx = -1; render(); });
        edRow.appendChild(saveEd);
        edRow.appendChild(cancelEd);
        card.appendChild(edTa);
        card.appendChild(edErr);
        card.appendChild(edRow);
      } else {
        const pre = el('pre', 'ds-code', e.ops.map(formatOpText).join('\n') || '(empty)');
        card.appendChild(pre);
      }

      const acts = el('div', 'lib-acts');
      const insBtn = el('button', 'rf-btn primary', e.kind === RFUNC_MACRO ? '↳ Insert Block' : '↳ Insert Call');
      insBtn.type = 'button';
      insBtn.addEventListener('click', () => {
        const slotMap = sync();
        const found = slotMap.find((m) => m.entry.name === e.name);
        if (found && typeof onInsertCall === 'function') {
          onInsertCall({ slot: found.slot, entry: e, callImm: REF_USER_CALL_BASE + found.slot });
        }
        if (modal) modal.hidden = true;
      });
      acts.appendChild(insBtn);

      const editBtn = el('button', 'rf-btn', '✏️ Edit Source');
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => {
        editingIdx = (editingIdx === idx) ? -1 : idx;
        render();
      });
      acts.appendChild(editBtn);

      if (e.kind === RFUNC_FUNC) {
        const bBtn = el('button', 'rf-btn', 'Test Bench');
        bBtn.type = 'button';
        bBtn.addEventListener('click', () => { benchSlotIdx = idx; activeTab = 'bench'; render(); });
        acts.appendChild(bBtn);
      }

      const delBtn = el('button', 'rf-btn', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        if (editingIdx === idx) editingIdx = -1;
        state.entries.splice(idx, 1);
        saveUserLibrary(state); sync(); render();
      });
      acts.appendChild(delBtn);
      card.appendChild(acts);
      list.appendChild(card);
    });
    body.appendChild(list);

    // Export / Import .s
    const ioRow = el('div', 'lib-io');
    const expBtn = el('button', 'rf-btn', 'Export .s');
    const impBtn = el('button', 'rf-btn', 'Import .s');
    const ioArea = document.createElement('textarea');
    ioArea.className = 'lib-textarea';
    ioArea.rows = 4;
    ioArea.placeholder = 'Paste .s functions/macros here to import, or tap Export .s';
    expBtn.addEventListener('click', () => {
      ioArea.value = exportLibraryAsm(state.entries);
      ioArea.select();
    });
    impBtn.addEventListener('click', () => {
      const parsed = importLibraryAsm(ioArea.value);
      if (parsed.length) {
        for (const pe of parsed) {
          const i = state.entries.findIndex((x) => x.name === pe.name);
          if (i >= 0) state.entries[i] = pe; else state.entries.push(pe);
        }
        saveUserLibrary(state); sync(); render();
      }
    });
    ioRow.appendChild(expBtn);
    ioRow.appendChild(impBtn);
    body.appendChild(ioRow);
    body.appendChild(ioArea);
  }

  function renderBenchTab() {
    const funcs = state.entries.filter((e) => e.kind === RFUNC_FUNC);
    if (!funcs.length) {
      body.appendChild(el('p', 'ds-note', 'Create a Function in the Library tab first to run it on the Test Bench.'));
      return;
    }
    const sel = document.createElement('select');
    sel.className = 'lib-select';
    funcs.forEach((f, i) => {
      const o = el('option', '', f.name);
      o.value = String(i);
      sel.appendChild(o);
    });
    if (benchSlotIdx >= funcs.length) benchSlotIdx = 0;
    sel.value = String(benchSlotIdx);
    sel.addEventListener('change', () => { benchSlotIdx = Number(sel.value); render(); });
    body.appendChild(sel);

    const fn = funcs[benchSlotIdx];
    const inputs = [];
    const argRow = el('div', 'lib-row');
    for (let a = 0; a < 4; a++) {
      const wrap = el('label', 'bench-arg');
      wrap.appendChild(el('span', '', 'a' + a + ':'));
      const inp = document.createElement('input');
      inp.type = 'number'; inp.className = 'lib-num'; inp.value = a === 0 ? '5' : '0';
      inputs.push(inp);
      wrap.appendChild(inp);
      argRow.appendChild(wrap);
    }
    body.appendChild(argRow);

    const runBtn = el('button', 'rf-btn primary', '▶ Run Function');
    const saveCaseBtn = el('button', 'rf-btn', '+ Save Test Case');
    const runAllBtn = el('button', 'rf-btn', '✓ Run All Saved');
    const btnRow = el('div', 'lib-acts');
    btnRow.appendChild(runBtn); btnRow.appendChild(saveCaseBtn); btnRow.appendChild(runAllBtn);
    body.appendChild(btnRow);

    const outBox = el('div', 'bench-out');
    const coachBox = el('div', 'coach-note');
    coachBox.hidden = true;
    body.appendChild(outBox);
    body.appendChild(coachBox);

    const runOnce = (a0, a1, a2, a3) => {
      const map = sync();
      const hit = map.find((m) => m.entry.name === fn.name);
      if (!hit) return null;
      const ok = ex.rf_ulib_bench_run(hit.slot, a0 >>> 0, a1 >>> 0, a2 >>> 0, a3 >>> 0);
      const retA0 = ex.rf_ulib_bench_a0() | 0;
      const cycles = ex.rf_ulib_bench_cycles();
      const chMask = ex.rf_ulib_bench_changed();
      const cFlags = ex.rf_ulib_coach_flags();
      const cMsg = str('rf_ulib_coach_msg');
      const changed = [];
      for (let r = 1; r < 32; r++) if (chMask & (1 << r)) changed.push(REG_NAMES[r]);
      return { ok, retA0, cycles, changed, cFlags, cMsg };
    };

    runBtn.addEventListener('click', () => {
      const vals = inputs.map((i) => parseInt(i.value, 10) || 0);
      const r = runOnce(vals[0], vals[1], vals[2], vals[3]);
      if (!r) return;
      outBox.textContent = `a0 = ${r.retA0}  ·  ${r.cycles} cycles  ·  changed: ${r.changed.join(', ') || 'none'}`;
      if (r.cFlags && r.cMsg) {
        coachBox.hidden = false;
        coachBox.textContent = 'Coach: ' + r.cMsg;
        if (typeof onCoachNote === 'function') onCoachNote(r.cMsg);
      } else {
        coachBox.hidden = true;
      }
    });

    const casesWrap = el('div', 'bench-cases');
    const renderCases = (results) => {
      while (casesWrap.firstChild) casesWrap.removeChild(casesWrap.firstChild);
      const list = state.tests[fn.name] || [];
      list.forEach((tc, i) => {
        const row = el('div', 'bench-case');
        const res = results && results[i];
        const mark = res ? (res.pass ? '✅ ' : '🟡 ') : '• ';
        row.textContent = `${mark}f(${tc.a0}, ${tc.a1}, ${tc.a2}, ${tc.a3}) == ${tc.expect}` +
          (res ? ` (got ${res.got}, ${res.cycles}c)` : '');
        casesWrap.appendChild(row);
      });
    };

    saveCaseBtn.addEventListener('click', () => {
      const vals = inputs.map((i) => parseInt(i.value, 10) || 0);
      const r = runOnce(vals[0], vals[1], vals[2], vals[3]);
      if (!r) return;
      state.tests[fn.name] = state.tests[fn.name] || [];
      state.tests[fn.name].push({ a0: vals[0], a1: vals[1], a2: vals[2], a3: vals[3], expect: r.retA0 });
      saveUserLibrary(state);
      renderCases(null);
    });

    runAllBtn.addEventListener('click', () => {
      const list = state.tests[fn.name] || [];
      const results = list.map((tc) => {
        const r = runOnce(tc.a0, tc.a1, tc.a2, tc.a3);
        return { pass: r && r.ok && r.retA0 === tc.expect, got: r ? r.retA0 : 0, cycles: r ? r.cycles : 0 };
      });
      renderCases(results);
    });

    renderCases(null);
    body.appendChild(casesWrap);
  }

  function renderSheetsTab() {
    const count = ex.rf_mod_count ? ex.rf_mod_count() : 20;
    const sel = document.createElement('select');
    sel.className = 'lib-select';
    for (let t = 1; t <= count; t++) {
      const o = el('option', '', `Tier ${t} · ${str('rf_mod_name', t)}`);
      o.value = String(t);
      sel.appendChild(o);
    }
    sel.value = String(sheetTier);
    sel.addEventListener('change', () => { sheetTier = Number(sel.value); render(); });
    body.appendChild(sel);

    const name = str('rf_mod_name', sheetTier);
    const bus = str('rf_mod_bus', sheetTier);
    const skill = str('rf_mod_skill', sheetTier);
    const purpose = str('rf_mod_purpose', sheetTier);
    const flags = str('rf_mod_status_flags', sheetTier);
    const elec = str('rf_mod_electrical', sheetTier);
    const tech = str('rf_mod_tech', sheetTier);
    const api = str('rf_mod_api_sig', sheetTier);
    const callEx = str('rf_mod_call_ex', sheetTier);
    const drv = str('rf_mod_driver', sheetTier);
    const pins = str('rf_mod_svg_pins', sheetTier);
    const timing = str('rf_mod_svg_timing', sheetTier);

    const card = el('div', 'ds-card');
    card.appendChild(el('h4', 'ds-title', `${name} (${bus})`));
    card.appendChild(el('p', 'ds-skill', 'Skill: ' + skill));
    card.appendChild(el('p', 'ds-purpose', purpose));

    // Procedural SVGs (Pinout + Timing)
    const svgs = el('div', 'ds-svgs');
    svgs.appendChild(buildPinoutSvg(name, bus, pins));
    svgs.appendChild(buildTimingSvg(timing));
    card.appendChild(svgs);

    // Breakage info (if tier introduces one)
    if (ex.rf_mod_has_breakage && ex.rf_mod_has_breakage(sheetTier)) {
      const brk = el('div', 'ds-breakage');
      brk.appendChild(el('strong', '', 'Known Fault: ' + str('rf_mod_breakage_name', sheetTier)));
      brk.appendChild(el('p', '', str('rf_mod_breakage_desc', sheetTier)));
      brk.appendChild(el('p', 'ds-fix', 'Fix: ' + str('rf_mod_breakage_fix', sheetTier)));
      card.appendChild(brk);
    }

    // MMIO Register Map table
    const nregs = ex.rf_mod_nregs ? ex.rf_mod_nregs(sheetTier) : 0;
    if (nregs > 0) {
      card.appendChild(el('h5', 'ds-sub', 'MMIO Register Map'));
      const tbl = el('table', 'ds-table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['Offset', 'Name', 'R/W', 'Bits', 'Description'].forEach((c) => hr.appendChild(el('th', '', c)));
      thead.appendChild(hr); tbl.appendChild(thead);
      const tbody = document.createElement('tbody');
      for (let r = 0; r < nregs; r++) {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', 'mono', '0x' + ex.rf_mod_reg_offset(sheetTier, r).toString(16).padStart(2, '0')));
        tr.appendChild(el('td', 'mono', str('rf_mod_reg_name', sheetTier, r)));
        tr.appendChild(el('td', '', str('rf_mod_reg_rw', sheetTier, r)));
        tr.appendChild(el('td', 'mono', str('rf_mod_reg_bits', sheetTier, r)));
        tr.appendChild(el('td', '', str('rf_mod_reg_desc', sheetTier, r)));
        tbody.appendChild(tr);
      }
      tbl.appendChild(tbody);
      card.appendChild(tbl);
    }

    card.appendChild(el('p', 'ds-flags', flags));
    card.appendChild(el('p', 'ds-note', elec));

    // Technical details toggle
    const techBtn = el('button', 'rf-btn', 'Show technical details');
    const techBox = el('p', 'ds-tech', tech);
    techBox.hidden = true;
    techBtn.addEventListener('click', () => {
      techBox.hidden = !techBox.hidden;
      techBtn.textContent = techBox.hidden ? 'Show technical details' : 'Hide technical details';
    });
    card.appendChild(techBtn);
    card.appendChild(techBox);

    // Calling-convention Interface section
    card.appendChild(el('h5', 'ds-sub', 'Driver Interface (RISC-V Calling Convention)'));
    card.appendChild(el('p', 'mono ds-api', api));
    card.appendChild(el('p', 'ds-note', 'Args in a0–a7 · return in a0 · ra = return address · s0–s11 callee-saved · t0–t6 scratch.'));
    card.appendChild(el('pre', 'ds-code', callEx));
    card.appendChild(el('pre', 'ds-code', drv));

    body.appendChild(card);
  }

  if (tabLib)    tabLib.addEventListener('click', () => { activeTab = 'lib'; render(); });
  if (tabBench)  tabBench.addEventListener('click', () => { activeTab = 'bench'; render(); });
  if (tabSheets) tabSheets.addEventListener('click', () => { activeTab = 'sheets'; render(); });
  if (closeBtn)  closeBtn.addEventListener('click', () => { if (modal) modal.hidden = true; });

  return {
    open(tab = 'lib', tier = null) {
      activeTab = tab;
      if (tier != null) sheetTier = tier;
      render();
      if (modal) modal.hidden = false;
    },
    getEntries() {
      return state.entries.slice();
    },
    createMacro(name, ops) {
      const clean = String(name || '').trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_]/g, '');
      if (!clean || !/^[A-Za-z_]/.test(clean)) return { ok: false, error: 'Macro name must start with a letter or _.' };
      if (!Array.isArray(ops) || ops.length === 0) return { ok: false, error: 'Select at least one instruction.' };
      const normalizedOps = ops.map((o) => ({
        op: (o.op | 0),
        rd: (o.rd || 0) | 0,
        rs1: (o.rs1 || 0) | 0,
        rs2: (o.rs2 || 0) | 0,
        imm: (o.imm || 0) | 0,
      }));
      const existing = state.entries.findIndex((x) => x.name === clean);
      const entryObj = { name: clean, kind: RFUNC_MACRO, nargs: 0, argNames: [], ret: 0, ops: normalizedOps };
      if (existing >= 0) state.entries[existing] = entryObj;
      else state.entries.push(entryObj);
      saveUserLibrary(state);
      sync();
      if (typeof onLibraryChanged === 'function') onLibraryChanged();
      return { ok: true, name: clean, replaced: existing >= 0, len: normalizedOps.length };
    },
    insertByName(name, insertAt = -1) {
      const slotMap = sync();
      const found = slotMap.find((m) => m.entry.name === name);
      if (found && typeof onInsertCall === 'function') {
        onInsertCall({ slot: found.slot, entry: found.entry, callImm: REF_USER_CALL_BASE + found.slot, insertAt });
        return true;
      }
      return false;
    },
    sync,
  };
}
