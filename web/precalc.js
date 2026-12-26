/* BURNOUT: Pre-Calculus & Y9-11 Exact-Math Trainer (C99 WASM + Native 2D MathML)
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

import { earnSharedBytes, reportCloudGameResult, reportAsmPuzzleSolved } from './hub_economy.js?v=20261225.298';

const STORAGE_KEY = 'burnout_precalc_v1';
const MASTERY_TARGET = 5;
const MATHML_NS = 'http://www.w3.org/1998/Math/MathML';

const TOPICS = [
  {
    id: 0, slug: 'basics', code: 'MOD 01', name: 'Algebra Basics',
    desc: 'Signed numbers, number lines, powers/roots & QLD BIMDAS',
    refs: [
      { label: 'Sign Rules', expr: '(-)(-) = +    (+)(-) = -    a - (-b) = a + b' },
      { label: 'Powers & Roots', expr: 'a^{m} \\cdot a^{n} = a^{m + n}    \\sqrt{a^{2}} = a' },
      { label: 'Opposites', expr: '+ \\leftrightarrow -    \\times \\leftrightarrow \\div    x^{2} \\leftrightarrow \\sqrt{x}' },
      { label: 'QLD BIMDAS', expr: 'B \\to I \\to M/D \\to A/S' },
    ],
  },
  {
    id: 1, slug: 'linear', code: 'MOD 02', name: 'Linear Equations',
    desc: 'Variables both sides, brackets & exact rationals',
    refs: [
      { label: 'Balance', expr: 'ax + b = cx + d  \\to  x = \\frac{d - b}{a - c}' },
      { label: 'Expand',  expr: 'a(bx + c) = abx + ac' },
    ],
  },
  {
    id: 2, slug: 'quadratic', code: 'MOD 03', name: 'Quadratics',
    desc: 'Monic & non-monic factoring, exact root pairs',
    refs: [
      { label: 'Null Factor', expr: '(x - r_{1})(x - r_{2}) = 0  \\to  x = r_{1}, r_{2}' },
      { label: 'Quadratic',   expr: 'x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}' },
    ],
  },
  {
    id: 3, slug: 'coord_geom', code: 'MOD 04', name: 'Coordinate Lines',
    desc: 'Exact gradient m & y-intercept c on a grid',
    refs: [
      { label: 'Gradient',  expr: 'm = \\frac{y_{2} - y_{1}}{x_{2} - x_{1}}' },
      { label: 'Intercept', expr: 'y = mx + c  \\to  c = y_{1} - mx_{1}' },
    ],
  },
  {
    id: 4, slug: 'indices', code: 'MOD 05', name: 'Index Laws',
    desc: 'Exponent rules & base-2/4/8 equations',
    refs: [
      { label: 'Product',  expr: 'x^{m} \\cdot x^{n} = x^{m + n}' },
      { label: 'Quotient', expr: '\\frac{x^{m}}{x^{n}} = x^{m - n}' },
      { label: 'Power',    expr: '(a^{m})^{n} = a^{mn}' },
    ],
  },
  {
    id: 5, slug: 'simultaneous', code: 'MOD 06', name: 'Simultaneous 2×2',
    desc: 'Exact line intersections & elimination',
    refs: [
      { label: 'System', expr: '\\cases{a_{1}x + b_{1}y = c_{1}; a_{2}x + b_{2}y = c_{2}}' },
      { label: 'Check',  expr: 'a_{1}x + b_{1}y = c_{1}' },
    ],
  },
  {
    id: 6, slug: 'trig_pythag', code: 'MOD 07', name: 'Pythagoras & Trig',
    desc: 'Right triangles & exact sin/cos/tan ratios',
    refs: [
      { label: 'Pythagoras', expr: 'h = \\sqrt{a^{2} + b^{2}}' },
      { label: 'Sine',       expr: '\\sin(\\theta) = \\frac{a}{h}' },
      { label: 'Cosine',     expr: '\\cos(\\theta) = \\frac{b}{h}' },
      { label: 'Tangent',    expr: '\\tan(\\theta) = \\frac{a}{b}' },
    ],
  },
];

/* ---- Safe Zero-Dependency Native MathML Builder (strict CSP, zero innerHTML) ---- */
function mEl(tag, text) {
  const el = document.createElementNS(MATHML_NS, tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

function readBraced(src, pos) {
  if (src[pos] !== '{') return { content: '', next: pos };
  let depth = 0;
  let i = pos;
  while (i < src.length) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return { content: src.slice(pos + 1, i), next: i + 1 };
    }
    i++;
  }
  return { content: src.slice(pos + 1), next: src.length };
}

function parseMathToNodes(src) {
  const nodes = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    // Collapse multiple spaces into subtle MathML spacing when intentional
    if (ch === ' ') {
      let j = i;
      while (j < src.length && src[j] === ' ') j++;
      if (j - i >= 2) {
        const sp = mEl('mspace');
        sp.setAttribute('width', '0.9em');
        nodes.push(sp);
      }
      i = j;
      continue;
    }

    // Backslash commands
    if (ch === '\\') {
      let j = i + 1;
      while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
      const cmd = src.slice(i + 1, j);
      i = j;

      if (cmd === 'frac') {
        const num = readBraced(src, i);
        i = num.next;
        const den = readBraced(src, i);
        i = den.next;
        const mf = mEl('mfrac');
        const rn = mEl('mrow');
        for (const n of parseMathToNodes(num.content)) rn.appendChild(n);
        const rd = mEl('mrow');
        for (const n of parseMathToNodes(den.content)) rd.appendChild(n);
        mf.append(rn, rd);
        nodes.push(mf);
        continue;
      }

      if (cmd === 'sqrt') {
        const inner = readBraced(src, i);
        i = inner.next;
        const ms = mEl('msqrt');
        const rw = mEl('mrow');
        for (const n of parseMathToNodes(inner.content)) rw.appendChild(n);
        ms.appendChild(rw);
        nodes.push(ms);
        continue;
      }

      if (cmd === 'cases') {
        const inner = readBraced(src, i);
        i = inner.next;
        const rows = inner.content.split(';').map((s) => s.trim()).filter(Boolean);
        const outer = mEl('mrow');
        const brace = mEl('mo', '{');
        brace.setAttribute('stretchy', 'true');
        brace.setAttribute('symmetric', 'true');
        const tbl = mEl('mtable');
        tbl.setAttribute('columnalign', 'left');
        for (const rowExpr of rows) {
          const mtr = mEl('mtr');
          const mtd = mEl('mtd');
          const rw = mEl('mrow');
          for (const n of parseMathToNodes(rowExpr)) rw.appendChild(n);
          mtd.appendChild(rw);
          mtr.appendChild(mtd);
          tbl.appendChild(mtr);
        }
        outer.append(brace, tbl);
        nodes.push(outer);
        continue;
      }

      if (cmd === 'cdot')  { nodes.push(mEl('mo', '·')); continue; }
      if (cmd === 'pm')    { nodes.push(mEl('mo', '±')); continue; }
      if (cmd === 'to')             { nodes.push(mEl('mo', '⇒')); continue; }
      if (cmd === 'leftrightarrow') { nodes.push(mEl('mo', '↔')); continue; }
      if (cmd === 'times')          { nodes.push(mEl('mo', '×')); continue; }
      if (cmd === 'div')            { nodes.push(mEl('mo', '÷')); continue; }
      if (cmd === 'theta') { nodes.push(mEl('mi', 'θ')); continue; }
      if (cmd === 'sin' || cmd === 'cos' || cmd === 'tan') {
        const fn = mEl('mi', cmd);
        fn.setAttribute('mathvariant', 'normal');
        nodes.push(fn);
        continue;
      }
      nodes.push(mEl('mi', cmd));
      continue;
    }

    // Superscript ^ or Subscript _
    if ((ch === '^' || ch === '_') && nodes.length > 0) {
      const base = nodes.pop();
      i++;
      let subNodes;
      if (src[i] === '{') {
        const g = readBraced(src, i);
        i = g.next;
        subNodes = parseMathToNodes(g.content);
      } else {
        subNodes = parseMathToNodes(src[i] || '');
        i++;
      }
      const script = mEl('mrow');
      for (const n of subNodes) script.appendChild(n);
      const wrap = mEl(ch === '^' ? 'msup' : 'msub');
      wrap.append(base, script);
      nodes.push(wrap);
      continue;
    }

    // Number literal
    if (ch >= '0' && ch <= '9') {
      let j = i;
      while (j < src.length && ((src[j] >= '0' && src[j] <= '9') || src[j] === '.')) j++;
      nodes.push(mEl('mn', src.slice(i, j)));
      i = j;
      continue;
    }

    // Variable identifier
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      nodes.push(mEl('mi', ch));
      i++;
      continue;
    }

    // Operators & punctuation (convert ASCII hyphen '-' to true math minus '−')
    if (ch === '-') {
      nodes.push(mEl('mo', '−'));
      i++;
      continue;
    }

    nodes.push(mEl('mo', ch));
    i++;
  }

  return nodes;
}

function createMathElement(expr, displayBlock = false) {
  const math = mEl('math');
  math.setAttribute('display', displayBlock ? 'block' : 'inline');
  const row = mEl('mrow');
  for (const n of parseMathToNodes(expr)) row.appendChild(n);
  math.appendChild(row);
  return math;
}

/* Convert user's raw ASCII input (e.g. "-3/4" or "2/5, -8") into stacked math markup */
function userInputToMathMarkup(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const parts = trimmed.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
  const converted = [];
  for (const part of parts) {
    const fracMatch = part.match(/^([+-]?)\s*(\d+)\s*\/\s*([+-]?)\s*(\d+)$/);
    if (fracMatch) {
      const sign = (fracMatch[1] === '-') !== (fracMatch[3] === '-') ? '-' : '';
      converted.push(`${sign}\\frac{${fracMatch[2]}}{${fracMatch[4]}}`);
    } else if (/^[+-]?\d+(?:\.\d+)?$/.test(part)) {
      converted.push(part);
    } else {
      return '';
    }
  }
  return converted.join(',  ');
}


const STEP_PLACEHOLDERS = [
  'Write next working line (e.g. = -7 - 5, 2^(3+4) = 2^7, or 4x = 8) and click ∴',
  'Write next step (e.g. -8x - 8 = -48, then -8x = -40, then x = 5) and click ∴',
  'Write factored or branch step (e.g. (x+1)(x-4) = 0) and click ∴',
  'Write gradient/intercept step (e.g. m = (2-5)/(4-2)) and click ∴',
  'Write exponent step (e.g. p = 2 + 5 - 3 or 5x - 7 = -8) and click ∴',
  'Write elimination/substitution step (e.g. 10y = 20 or y = 2) and click ∴',
  'Write Pythagoras/trig step (e.g. h^2 = 10^2 + 24^2 or cos(theta) = 10/26)',
];

function stepAsciiToMathMarkup(raw) {
  let s = raw.trim();
  s = s.replace(/\bsqrt\(([^()]+)\)/gi, '\\sqrt{$1}');
  s = s.replace(/\b(sin|cos|tan)\s*\(\s*(theta|θ)?\s*\)/gi, (_, fn) => `\\${fn.toLowerCase()}(\\theta)`);
  s = s.replace(/(\b[a-zA-Z0-9)]+)\^\(([^()]+)\)/g, '$1^{$2}');
  s = s.replace(/(\b[a-zA-Z0-9)]+)\^(-?\d+|[a-zA-Z])/g, '$1^{$2}');
  s = s.replace(/\b([a-zA-Z0-9]+)\s*\/\s*([a-zA-Z0-9]+)\b/g, '\\frac{$1}{$2}');
  s = s.replace(/\*/g, ' \\cdot ');
  return s;
}

const td = new TextDecoder();
const te = new TextEncoder();

let wasm = null;
let memU8 = null;

const state = {
  topic: 0,
  level: 0,
  seed: 1,
  solvedThisProblem: false,
  revealedHint: false,
  showRefs: false,
  streak: 0,
  sessionSolved: 0,
  sessionAttempts: 0,
  counts: { basics: 0, linear: 0, quadratic: 0, coord_geom: 0, indices: 0, simultaneous: 0, trig_pythag: 0 },
  mastered: {},
};

const els = {
  topics: document.getElementById('pc-topics'),
  masteryPill: document.getElementById('pc-mastery-pill'),
  banner: document.getElementById('pc-banner'),
  activeTag: document.getElementById('pc-active-tag'),
  seedTag: document.getElementById('pc-seed-tag'),
  refBtn: document.getElementById('pc-ref-btn'),
  refBox: document.getElementById('pc-ref-box'),
  refList: document.getElementById('pc-ref-list'),
  prompt: document.getElementById('pc-prompt'),
  formula: document.getElementById('pc-formula'),
  proofGate: document.getElementById('pc-proof-gate'),
  proofTrail: document.getElementById('pc-proof-trail'),
  stepInput: document.getElementById('pc-step-input'),
  stepBtn: document.getElementById('pc-step-btn'),
  stepFeedback: document.getElementById('pc-step-feedback'),
  input: document.getElementById('pc-input'),
  previewRow: document.getElementById('pc-preview-row'),
  previewMath: document.getElementById('pc-preview-math'),
  checkBtn: document.getElementById('pc-check-btn'),
  hintBtn: document.getElementById('pc-hint-btn'),
  nextBtn: document.getElementById('pc-next-btn'),
  feedback: document.getElementById('pc-feedback'),
  hintBox: document.getElementById('pc-hint-box'),
  hintSteps: document.getElementById('pc-hint-steps'),
  modProg: document.getElementById('pc-mod-prog'),
  streak: document.getElementById('pc-streak'),
  session: document.getElementById('pc-session'),
  workspace: document.querySelector('.pc-workspace'),
  vizPanel: document.getElementById('pc-viz-panel'),
  vizTitle: document.getElementById('pc-viz-title'),
  vizNote: document.getElementById('pc-viz-note'),
  canvas: document.getElementById('pc-canvas'),
  levelBtns: Array.from(document.querySelectorAll('.pc-lvl')),
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved && typeof saved === 'object') {
      if (saved.counts && typeof saved.counts === 'object') {
        for (const t of TOPICS) {
          const v = Number(saved.counts[t.slug]);
          if (Number.isFinite(v) && v >= 0) state.counts[t.slug] = Math.floor(v);
        }
      }
      if (saved.mastered && typeof saved.mastered === 'object') {
        state.mastered = { ...saved.mastered };
      }
      if (Number.isInteger(saved.topic) && saved.topic >= 0 && saved.topic < TOPICS.length) {
        state.topic = saved.topic;
      }
      if (Number.isInteger(saved.level) && saved.level >= 0 && saved.level <= 2) {
        state.level = saved.level;
      }
    }
  } catch (_) {}
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      topic: state.topic,
      level: state.level,
      counts: state.counts,
      mastered: state.mastered,
    }));
  } catch (_) {}
}

function readCStr(ptr) {
  let end = ptr;
  while (memU8[end] !== 0) end++;
  return td.decode(memU8.subarray(ptr, end));
}

function nextSeed() {
  if (window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return (arr[0] || 0x51F15EED) >>> 0;
  }
  return ((Date.now() ^ (Math.random() * 0xFFFFFFFF)) >>> 0) || 1;
}

function showBanner(msg, isWarn = false) {
  els.banner.textContent = msg;
  els.banner.classList.toggle('is-warn', isWarn);
  els.banner.hidden = false;
}

function renderRefSheet() {
  const t = TOPICS[state.topic];
  els.refList.textContent = '';
  for (const r of t.refs) {
    const item = document.createElement('div');
    item.className = 'pc-ref-item';
    const lbl = document.createElement('span');
    lbl.className = 'pc-ref-name';
    lbl.textContent = r.label;
    item.append(lbl, createMathElement(r.expr, false));
    els.refList.appendChild(item);
  }
}

function renderHintSteps(rawHint) {
  els.hintSteps.textContent = '';
  const lines = rawHint.split('\n').filter(Boolean);
  for (const line of lines) {
    const row = document.createElement('div');
    row.className = 'pc-hint-step';
    const barIdx = line.indexOf('|');
    if (barIdx !== -1) {
      const lbl = document.createElement('span');
      lbl.className = 'pc-hint-step-lbl';
      lbl.textContent = line.slice(0, barIdx).trim();
      const expr = line.slice(barIdx + 1).trim();
      row.append(lbl, createMathElement(expr, false));
    } else {
      row.appendChild(createMathElement(line.trim(), false));
    }
    els.hintSteps.appendChild(row);
  }
}

function updateInputPreview() {
  const markup = userInputToMathMarkup(els.input.value);
  if (!markup || !els.input.value.includes('/')) {
    els.previewRow.hidden = true;
    els.previewMath.textContent = '';
    return;
  }
  els.previewMath.textContent = '';
  els.previewMath.appendChild(createMathElement(markup, false));
  els.previewRow.hidden = false;
}

function renderTopics() {
  els.topics.textContent = '';
  let masteredCount = 0;

  for (const t of TOPICS) {
    const cnt = state.counts[t.slug] || 0;
    const isMastered = Boolean(state.mastered[t.slug]) || cnt >= MASTERY_TARGET;
    if (isMastered) masteredCount++;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pc-topic-card'
      + (state.topic === t.id ? ' is-active' : '')
      + (isMastered ? ' is-mastered' : '');

    const top = document.createElement('div');
    top.className = 'pc-topic-top mono';
    const code = document.createElement('span');
    code.textContent = t.code;
    const count = document.createElement('span');
    count.className = 'pc-topic-count';
    count.textContent = isMastered ? 'MASTERED' : `${Math.min(cnt, MASTERY_TARGET)}/${MASTERY_TARGET}`;
    top.append(code, count);

    const name = document.createElement('div');
    name.className = 'pc-topic-name';
    name.textContent = t.name;

    const desc = document.createElement('div');
    desc.className = 'pc-topic-desc';
    desc.textContent = t.desc;

    btn.append(top, name, desc);
    btn.addEventListener('click', () => {
      state.topic = t.id;
      saveState();
      generateProblem();
    });
    els.topics.appendChild(btn);
  }

  els.masteryPill.textContent = `${masteredCount} / ${TOPICS.length} Topics Mastered`;
}

function updateStats() {
  const t = TOPICS[state.topic];
  const cnt = state.counts[t.slug] || 0;
  els.modProg.textContent = `${Math.min(cnt, MASTERY_TARGET)} / ${MASTERY_TARGET}`;
  els.streak.textContent = String(state.streak);
  els.session.textContent = `${state.sessionSolved} / ${state.sessionAttempts}`;
}

function getCssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function drawPlot() {
  if (!wasm) return;
  const kind = wasm.pc_graph_kind();
  if (kind === 0) {
    els.vizPanel.hidden = true;
    els.workspace.classList.remove('has-viz');
    return;
  }

  els.vizPanel.hidden = false;
  els.workspace.classList.add('has-viz');

  const canvas = els.canvas;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  const bg = getCssVar('--nk-stage-bg', getCssVar('--nk-input', '#181d26'));
  const grid = getCssVar('--nk-stage-grid', getCssVar('--nk-border', '#2d3645'));
  const ink = getCssVar('--nk-stage-ink', getCssVar('--nk-text', '#e6edf3'));
  const dim = getCssVar('--nk-stage-ink-dim', getCssVar('--nk-text-dim', '#8b949e'));
  const accent = getCssVar('--nk-accent', '#2f81f7');
  const ok = getCssVar('--nk-ok', '#3fb950');
  const warn = getCssVar('--nk-warn', '#d29922');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (kind === 1 || kind === 2) {
    const pad = 28;
    const minV = -8;
    const maxV = 8;
    const toX = (x) => pad + ((x - minV) / (maxV - minV)) * (W - 2 * pad);
    const toY = (y) => H - pad - ((y - minV) / (maxV - minV)) * (H - 2 * pad);

    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    for (let v = minV; v <= maxV; v++) {
      const gx = Math.round(toX(v)) + 0.5;
      const gy = Math.round(toY(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(gx, pad); ctx.lineTo(gx, H - pad); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, gy); ctx.lineTo(W - pad, gy); ctx.stroke();
    }

    ctx.strokeStyle = dim;
    ctx.lineWidth = 1.5;
    const ox = toX(0);
    const oy = toY(0);
    ctx.beginPath(); ctx.moveTo(pad, oy); ctx.lineTo(W - pad, oy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox, pad); ctx.lineTo(ox, H - pad); ctx.stroke();

    ctx.fillStyle = dim;
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillText('x', W - pad + 6, oy + 4);
    ctx.fillText('y', ox - 4, pad - 8);
    for (let v = -6; v <= 6; v += 2) {
      if (v === 0) continue;
      ctx.fillText(String(v), toX(v) - 6, oy + 13);
      ctx.fillText(String(v), ox + 4, toY(v) + 4);
    }

    if (kind === 1) {
      els.vizTitle.textContent = 'CARTESIAN LINE';
      const x1 = wasm.pc_graph_param(0);
      const y1 = wasm.pc_graph_param(1);
      const x2 = wasm.pc_graph_param(2);
      const y2 = wasm.pc_graph_param(3);
      els.vizNote.textContent = `P1(${x1}, ${y1}) → P2(${x2}, ${y2})`;

      const m = (y2 - y1) / (x2 - x1);
      const c = y1 - m * x1;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(toX(minV), toY(m * minV + c));
      ctx.lineTo(toX(maxV), toY(m * maxV + c));
      ctx.stroke();

      for (const [px, py] of [[x1, y1], [x2, y2]]) {
        ctx.fillStyle = ok;
        ctx.beginPath();
        ctx.arc(toX(px), toY(py), 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.fillText(`(${px},${py})`, toX(px) + 7, toY(py) - 6);
      }
    } else {
      els.vizTitle.textContent = 'SIMULTANEOUS SYSTEM';
      const a1 = wasm.pc_graph_param(0), b1 = wasm.pc_graph_param(1), c1 = wasm.pc_graph_param(2);
      const a2 = wasm.pc_graph_param(3), b2 = wasm.pc_graph_param(4), c2 = wasm.pc_graph_param(5);
      const ix = wasm.pc_graph_param(6), iy = wasm.pc_graph_param(7);
      els.vizNote.textContent = state.solvedThisProblem || state.revealedHint
        ? `Intersection (${ix}, ${iy})`
        : 'Find intersection (x, y)';

      const drawStdLine = (a, b, c, color, label) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        if (b !== 0) {
          const yL = (c - a * minV) / b;
          const yR = (c - a * maxV) / b;
          ctx.moveTo(toX(minV), toY(yL));
          ctx.lineTo(toX(maxV), toY(yR));
        } else {
          const xv = c / a;
          ctx.moveTo(toX(xv), toY(minV));
          ctx.lineTo(toX(xv), toY(maxV));
        }
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.fillText(label, pad + 6, label === '(1)' ? pad + 14 : pad + 30);
      };

      drawStdLine(a1, b1, c1, accent, '(1)');
      drawStdLine(a2, b2, c2, warn, '(2)');

      if (state.solvedThisProblem || state.revealedHint) {
        ctx.fillStyle = ok;
        ctx.beginPath();
        ctx.arc(toX(ix), toY(iy), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.fillText(`(${ix},${iy})`, toX(ix) + 7, toY(iy) - 6);
      }
    }
    return;
  }

  if (kind === 3) {
    const opp = wasm.pc_graph_param(0);
    const adj = wasm.pc_graph_param(1);
    const hyp = wasm.pc_graph_param(2);
    const showTrig = wasm.pc_graph_param(3) === 1;

    els.vizTitle.textContent = showTrig ? 'RIGHT TRIANGLE · TRIG' : 'RIGHT TRIANGLE · PYTHAGORAS';
    els.vizNote.textContent = 'Exact triple (not to scale)';

    const xA = 74, yA = H - 56;
    const xB = W - 74, yB = H - 56;
    const xC = W - 74, yC = 56;

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(xA, yA);
    ctx.lineTo(xB, yB);
    ctx.lineTo(xC, yC);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = dim;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(xB - 16, yB - 16, 16, 16);

    if (showTrig) {
      ctx.strokeStyle = warn;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(xA, yA, 34, -Math.atan2(yA - yC, xB - xA), 0);
      ctx.stroke();
      ctx.fillStyle = warn;
      ctx.font = 'bold 14px ui-monospace, monospace';
      ctx.fillText('θ', xA + 40, yA - 8);
    }

    ctx.fillStyle = ink;
    ctx.font = 'bold 14px ui-monospace, monospace';
    ctx.fillText(`b = ${adj}`, (xA + xB) / 2 - 26, yA + 24);
    ctx.fillText(`a = ${opp}`, xB + 8, (yB + yC) / 2 + 4);

    const hypText = (state.solvedThisProblem || state.revealedHint) ? `h = ${hyp}` : 'h = ?';
    ctx.fillStyle = (state.solvedThisProblem || state.revealedHint) ? ok : dim;
    ctx.fillText(hypText, (xA + xC) / 2 - 48, (yA + yC) / 2 - 12);
    return;
  }

  if (kind === 4) {
    const start = wasm.pc_graph_param(0);
    const delta = wasm.pc_graph_param(1);
    const end = wasm.pc_graph_param(2);
    const reveal = state.solvedThisProblem || state.revealedHint;

    els.vizTitle.textContent = 'NUMBER LINE';
    const dirWord = delta >= 0 ? `right +${delta}` : `left ${delta}`;
    els.vizNote.textContent = reveal
      ? `Start ${start}, move ${dirWord} → ${end}`
      : `Start at ${start}, move ${dirWord}`;

    const pad = 34;
    const minV = Math.min(start, end, 0) - 2;
    const maxV = Math.max(start, end, 0) + 2;
    const span = Math.max(8, maxV - minV);
    const toX = (v) => pad + ((v - minV) / span) * (W - 2 * pad);
    const axisY = Math.round(H * 0.58) + 0.5;

    // Main axis line + arrowheads
    ctx.strokeStyle = dim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad - 10, axisY);
    ctx.lineTo(W - pad + 10, axisY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pad - 14, axisY);
    ctx.lineTo(pad - 6, axisY - 5);
    ctx.lineTo(pad - 6, axisY + 5);
    ctx.closePath();
    ctx.fillStyle = dim;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(W - pad + 14, axisY);
    ctx.lineTo(W - pad + 6, axisY - 5);
    ctx.lineTo(W - pad + 6, axisY + 5);
    ctx.closePath();
    ctx.fill();

    // Integer ticks & labels
    const labelStep = span > 18 ? 2 : 1;
    ctx.font = '11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (let v = minV; v <= maxV; v++) {
      const tx = Math.round(toX(v)) + 0.5;
      const isZero = v === 0;
      ctx.strokeStyle = isZero ? ink : grid;
      ctx.lineWidth = isZero ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(tx, axisY - (isZero ? 11 : 6));
      ctx.lineTo(tx, axisY + (isZero ? 11 : 6));
      ctx.stroke();

      if (isZero || v % labelStep === 0) {
        ctx.fillStyle = isZero ? ink : dim;
        ctx.fillText(String(v), tx, axisY + 24);
      }
    }

    // Start marker
    const sx = toX(start);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(sx, axisY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.fillText(`start (${start})`, sx, axisY + 42);

    // Curved jump arc (full landing on reveal, directional preview before)
    const ex = toX(end);
    const arcX = reveal ? ex : sx + (ex - sx) * 0.72;
    const midX = (sx + arcX) / 2;
    const arcPeakY = axisY - 58;
    const jumpColor = delta >= 0 ? ok : warn;

    ctx.strokeStyle = jumpColor;
    ctx.lineWidth = 2.4;
    if (!reveal) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(sx, axisY - 8);
    ctx.quadraticCurveTo(midX, arcPeakY, arcX, axisY - 10);
    ctx.stroke();
    ctx.setLineDash([]);

    // Jump arrowhead
    const dir = delta >= 0 ? 1 : -1;
    ctx.fillStyle = jumpColor;
    ctx.beginPath();
    ctx.moveTo(arcX, axisY - 8);
    ctx.lineTo(arcX - dir * 8, axisY - 16);
    ctx.lineTo(arcX - dir * 2, axisY - 20);
    ctx.closePath();
    ctx.fill();

    // Jump label
    ctx.font = 'bold 13px ui-monospace, monospace';
    ctx.fillStyle = jumpColor;
    ctx.fillText(delta >= 0 ? `+${delta}` : `−${Math.abs(delta)}`, midX, arcPeakY + 12);

    // Landing point (only revealed after solve or hint)
    if (reveal) {
      ctx.fillStyle = ok;
      ctx.beginPath();
      ctx.arc(ex, axisY, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.font = 'bold 13px ui-monospace, monospace';
      ctx.fillText(`= ${end}`, ex, axisY - 18);
    } else {
      ctx.fillStyle = dim;
      ctx.font = 'bold 13px ui-monospace, monospace';
      ctx.fillText('?', arcX, axisY - 22);
    }
    ctx.textAlign = 'start';
  }
}

async function syncMasteryToCloud(slug, attempts) {
  const data = await reportAsmPuzzleSolved('precalc', `topic_${slug}`, {
    level: state.level,
    attempts: Math.max(1, attempts),
  });
  if (data) {
    const awarded = Number(data.coins_award || 0);
    if (awarded > 0) {
      showBanner(`⚡ Module mastered! +${awarded} Bytes credited to your account.`);
    } else {
      showBanner('Module mastered and synced to your account.');
    }
  }
}

function updateProofGate() {
  const n = wasm ? wasm.pc_steps_verified() : 0;
  const minSteps = wasm ? wasm.pc_min_steps() : 1;
  const needsSolved = wasm ? wasm.pc_needs_solved_line() === 1 : false;
  const unlocked = wasm ? wasm.pc_answer_unlocked() === 1 : false;
  els.input.disabled = !unlocked;
  els.checkBtn.disabled = !unlocked;
  if (unlocked) {
    els.proofGate.className = 'pc-gate mono is-unlocked';
    els.proofGate.textContent = `🔓 ${n} verified ∴ ${n === 1 ? 'step' : 'steps'} — final answer unlocked`;
    els.input.placeholder = 'Exact integer, fraction (-3/4), decimal (-0.75), or roots (-2, 5)';
  } else {
    els.proofGate.className = 'pc-gate mono is-locked';
    if (needsSolved) {
      els.proofGate.textContent = `🔒 ${n} / ${minSteps}+ steps — prove every line down to x = ... to unlock`;
      els.input.placeholder = 'Final answer (unlocks once every line is proved down to x = ...)';
    } else {
      els.proofGate.textContent = `🔒 ${n} / ${minSteps} steps — prove every working line with ∴ to unlock`;
      els.input.placeholder = `Final answer (unlocks after ${minSteps} verified ∴ ${minSteps === 1 ? 'step' : 'steps'})`;
    }
  }
}

function submitProofStep() {
  if (!wasm) return;
  const raw = els.stepInput.value.trim();
  if (!raw) {
    els.stepInput.focus();
    return;
  }
  const ptr = wasm.pc_step_in_ptr();
  const bytes = te.encode(raw);
  const len = Math.min(bytes.length, 255);
  memU8.set(bytes.subarray(0, len), ptr);
  const ok = wasm.pc_verify_step(len) === 1;
  const msg = readCStr(wasm.pc_step_msg_ptr());

  if (ok) {
    const row = document.createElement('div');
    row.className = 'pc-proof-row';
    const lhs = document.createElement('div');
    lhs.className = 'pc-proof-lhs';
    const sym = document.createElement('span');
    sym.className = 'pc-therefore-sym';
    sym.textContent = '∴';
    lhs.append(sym, createMathElement(stepAsciiToMathMarkup(raw), false));
    const badge = document.createElement('span');
    badge.className = 'pc-proof-ok mono';
    badge.textContent = '✓ BALANCED';
    row.append(lhs, badge);
    els.proofTrail.appendChild(row);
    els.proofTrail.hidden = false;

    els.stepInput.value = '';
    els.stepFeedback.hidden = true;
    updateProofGate();
    els.stepInput.focus();
  } else {
    els.stepFeedback.className = 'pc-feedback is-err';
    els.stepFeedback.textContent = msg || 'Step could not be verified.';
    els.stepFeedback.hidden = false;
  }
}

function generateProblem() {
  if (!wasm) return;
  state.seed = nextSeed();
  state.solvedThisProblem = false;
  state.revealedHint = false;

  wasm.pc_generate(state.topic, state.level, state.seed);
  const t = TOPICS[state.topic];

  els.activeTag.textContent = `${t.code} · ${t.name.toUpperCase()}`;
  els.seedTag.textContent = `SEED #${(state.seed >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
  els.prompt.textContent = readCStr(wasm.pc_prompt_ptr());

  els.formula.textContent = '';
  els.formula.appendChild(createMathElement(readCStr(wasm.pc_formula_ptr()), true));

  renderHintSteps(readCStr(wasm.pc_hint_ptr()));
  renderRefSheet();

  els.proofTrail.textContent = '';
  els.proofTrail.hidden = true;
  els.stepInput.value = '';
  els.stepInput.placeholder = STEP_PLACEHOLDERS[state.topic] || STEP_PLACEHOLDERS[0];
  els.stepFeedback.hidden = true;
  updateProofGate();

  els.hintBox.hidden = true;
  els.feedback.hidden = true;
  els.input.value = '';
  updateInputPreview();
  els.stepInput.focus();

  for (const b of els.levelBtns) {
    b.classList.toggle('is-on', Number(b.dataset.level) === state.level);
  }

  renderTopics();
  updateStats();
  drawPlot();
}

function checkAnswer() {
  if (!wasm) return;
  const raw = els.input.value.trim();
  if (!raw) {
    els.input.focus();
    return;
  }

  const ptr = wasm.pc_input_ptr();
  const bytes = te.encode(raw);
  const len = Math.min(bytes.length, 127);
  memU8.set(bytes.subarray(0, len), ptr);
  const res = wasm.pc_check_input(len);
  if (res === -1) {
    els.feedback.className = 'pc-feedback is-err';
    els.feedback.textContent = 'Prove every working line with ∴ down to the final line before submitting your answer.';
    els.feedback.hidden = false;
    els.stepInput.focus();
    return;
  }
  const ok = res === 1;

  state.sessionAttempts++;
  if (ok) {
    els.feedback.className = 'pc-feedback is-ok';
    els.feedback.textContent = '';
    const msg = document.createElement('span');
    msg.textContent = 'Exact match:';
    const ansPlain = readCStr(wasm.pc_answer_ptr());
    const ansMarkup = userInputToMathMarkup(ansPlain) || ansPlain;
    els.feedback.append(msg, createMathElement(ansMarkup, false));
    els.feedback.hidden = false;

    if (!state.solvedThisProblem) {
      state.solvedThisProblem = true;
      state.streak++;
      state.sessionSolved++;

      const t = TOPICS[state.topic];
      state.counts[t.slug] = (state.counts[t.slug] || 0) + 1;

      const byteReward = state.level === 0 ? 6 : (state.level === 1 ? 10 : 15);
      earnSharedBytes(byteReward, 'precalc', {
        clear: true,
        label: `Pre-Calc ${t.name} (+${byteReward} B)`,
      });

      if (state.counts[t.slug] >= MASTERY_TARGET && !state.mastered[t.slug]) {
        state.mastered[t.slug] = true;
        saveState();
        syncMasteryToCloud(t.slug, state.sessionAttempts);
      } else {
        saveState();
      }
      const totalSolved = Object.values(state.counts).reduce((a, b) => a + (Number(b) || 0), 0);
      const masteredCnt = Object.values(state.mastered).filter(Boolean).length;
      reportCloudGameResult({
        gameId: 'precalc',
        boardKey: 'mastery',
        score: totalSolved * 100 + masteredCnt * 250,
        level: state.level + 1,
        bestCombo: state.streak,
        completed: masteredCnt >= TOPICS.length,
        meta: { topic: t.slug, totalSolved, mastered: masteredCnt },
      });
      renderTopics();
    }
    drawPlot();
  } else {
    state.streak = 0;
    els.feedback.className = 'pc-feedback is-err';
    els.feedback.textContent = 'Not quite — check your sign, reduction, or click Worked Steps.';
    els.feedback.hidden = false;
  }
  updateStats();
}

function bindEvents() {
  els.stepBtn.addEventListener('click', submitProofStep);
  els.stepInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitProofStep();
    }
  });
  els.checkBtn.addEventListener('click', checkAnswer);
  els.input.addEventListener('input', updateInputPreview);
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (state.solvedThisProblem) generateProblem();
      else checkAnswer();
    }
  });
  els.hintBtn.addEventListener('click', () => {
    state.revealedHint = !state.revealedHint;
    els.hintBox.hidden = !state.revealedHint;
    drawPlot();
  });
  els.refBtn.addEventListener('click', () => {
    state.showRefs = !state.showRefs;
    els.refBox.hidden = !state.showRefs;
    els.refBtn.classList.toggle('is-on', state.showRefs);
    els.refBtn.setAttribute('aria-expanded', String(state.showRefs));
  });
  els.nextBtn.addEventListener('click', generateProblem);

  for (const b of els.levelBtns) {
    b.addEventListener('click', () => {
      state.level = Number(b.dataset.level) || 0;
      saveState();
      generateProblem();
    });
  }

  const obs = new MutationObserver(() => drawPlot());
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

async function init() {
  loadState();
  bindEvents();
  try {
    const resp = await fetch('precalc.wasm?v=20261226.301');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const bytes = await resp.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    wasm = instance.exports;
    memU8 = new Uint8Array(wasm.memory.buffer);
    generateProblem();
  } catch (err) {
    els.prompt.textContent = `Failed to load precalc.wasm: ${err.message}`;
    showBanner('Could not initialize C99 WASM math engine.', true);
  }
}

init();
