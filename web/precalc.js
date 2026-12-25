/* BURNOUT: Pre-Calculus & Y9-11 Exact-Math Trainer (C99 WASM client)
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

const STORAGE_KEY = 'burnout_precalc_v1';
const MASTERY_TARGET = 5;

const TOPICS = [
  { id: 0, slug: 'linear',       code: 'MOD 01', name: 'Linear Equations',   desc: 'Variables both sides, brackets & exact rationals' },
  { id: 1, slug: 'quadratic',    code: 'MOD 02', name: 'Quadratics',         desc: 'Monic & non-monic factoring, exact root pairs' },
  { id: 2, slug: 'coord_geom',   code: 'MOD 03', name: 'Coordinate Lines',   desc: 'Exact gradient m & y-intercept c on a grid' },
  { id: 3, slug: 'indices',      code: 'MOD 04', name: 'Index Laws',         desc: 'Exponent rules & base-2/4/8 equations' },
  { id: 4, slug: 'simultaneous', code: 'MOD 05', name: 'Simultaneous 2×2',   desc: 'Exact line intersections & elimination' },
  { id: 5, slug: 'trig_pythag',  code: 'MOD 06', name: 'Pythagoras & Trig',  desc: 'Right triangles & exact sin/cos/tan ratios' },
];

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
  streak: 0,
  sessionSolved: 0,
  sessionAttempts: 0,
  counts: { linear: 0, quadratic: 0, coord_geom: 0, indices: 0, simultaneous: 0, trig_pythag: 0 },
  mastered: {},
};

const els = {
  topics: document.getElementById('pc-topics'),
  masteryPill: document.getElementById('pc-mastery-pill'),
  banner: document.getElementById('pc-banner'),
  activeTag: document.getElementById('pc-active-tag'),
  seedTag: document.getElementById('pc-seed-tag'),
  prompt: document.getElementById('pc-prompt'),
  input: document.getElementById('pc-input'),
  checkBtn: document.getElementById('pc-check-btn'),
  hintBtn: document.getElementById('pc-hint-btn'),
  nextBtn: document.getElementById('pc-next-btn'),
  feedback: document.getElementById('pc-feedback'),
  hintBox: document.getElementById('pc-hint-box'),
  hint: document.getElementById('pc-hint'),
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
    // Cartesian plane [-8, 8] x [-8, 8]
    const pad = 28;
    const minV = -8;
    const maxV = 8;
    const toX = (x) => pad + ((x - minV) / (maxV - minV)) * (W - 2 * pad);
    const toY = (y) => H - pad - ((y - minV) / (maxV - minV)) * (H - 2 * pad);

    // Grid lines
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    for (let v = minV; v <= maxV; v++) {
      const gx = Math.round(toX(v)) + 0.5;
      const gy = Math.round(toY(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(gx, pad); ctx.lineTo(gx, H - pad); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, gy); ctx.lineTo(W - pad, gy); ctx.stroke();
    }

    // Axes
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
      els.vizNote.textContent = `(${x1}, ${y1}) → (${x2}, ${y2})`;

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
    // Right triangle visualizer
    const opp = wasm.pc_graph_param(0);
    const adj = wasm.pc_graph_param(1);
    const hyp = wasm.pc_graph_param(2);
    const showTrig = wasm.pc_graph_param(3) === 1;

    els.vizTitle.textContent = showTrig ? 'RIGHT TRIANGLE · TRIG' : 'RIGHT TRIANGLE · PYTHAGORAS';
    els.vizNote.textContent = `Exact triple (not to scale)`;

    const xA = 74, yA = H - 56;
    const xB = W - 74, yB = H - 56;
    const xC = W - 74, yC = 56;

    // Triangle outline
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(xA, yA);
    ctx.lineTo(xB, yB);
    ctx.lineTo(xC, yC);
    ctx.closePath();
    ctx.stroke();

    // Right-angle square at B
    ctx.strokeStyle = dim;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(xB - 16, yB - 16, 16, 16);

    // Theta arc at A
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

    // Side labels
    ctx.fillStyle = ink;
    ctx.font = 'bold 14px ui-monospace, monospace';
    ctx.fillText(`adj = ${adj}`, (xA + xB) / 2 - 34, yA + 24);
    ctx.fillText(`opp = ${opp}`, xB + 8, (yB + yC) / 2 + 4);

    const hypText = (state.solvedThisProblem || state.revealedHint) ? `h = ${hyp}` : 'h = ?';
    ctx.fillStyle = (state.solvedThisProblem || state.revealedHint) ? ok : dim;
    ctx.fillText(hypText, (xA + xC) / 2 - 48, (yA + yC) / 2 - 12);
  }
}

async function syncMasteryToCloud(slug, attempts) {
  try {
    const resp = await fetch('/api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        items: [{
          game_id: 'precalc',
          item_id: `topic_${slug}`,
          status: 'solved',
          attempts: Math.max(1, attempts),
        }],
      }),
    });
    if (resp.ok) {
      const data = await resp.json().catch(() => ({}));
      const awarded = Number(data.coins_awarded || 0);
      if (awarded > 0) {
        showBanner(`Module mastered! +${awarded} Wi-Fi Exchange coins awarded.`);
      } else {
        showBanner('Module mastered and synced to your account.');
      }
    }
  } catch (_) {
    // Offline or unauthenticated — local mastery still saved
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
  els.hint.textContent = readCStr(wasm.pc_hint_ptr());
  els.hintBox.hidden = true;
  els.feedback.hidden = true;
  els.input.value = '';
  els.input.focus();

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
  const ok = wasm.pc_check_input(len) === 1;

  state.sessionAttempts++;
  if (ok) {
    els.feedback.className = 'pc-feedback is-ok';
    els.feedback.textContent = `Exact match! (${readCStr(wasm.pc_answer_ptr())})`;
    els.feedback.hidden = false;

    if (!state.solvedThisProblem) {
      state.solvedThisProblem = true;
      state.streak++;
      state.sessionSolved++;

      const t = TOPICS[state.topic];
      state.counts[t.slug] = (state.counts[t.slug] || 0) + 1;

      if (state.counts[t.slug] >= MASTERY_TARGET && !state.mastered[t.slug]) {
        state.mastered[t.slug] = true;
        saveState();
        syncMasteryToCloud(t.slug, state.sessionAttempts);
      } else {
        saveState();
      }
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
  els.checkBtn.addEventListener('click', checkAnswer);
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
  els.nextBtn.addEventListener('click', generateProblem);

  for (const b of els.levelBtns) {
    b.addEventListener('click', () => {
      state.level = Number(b.dataset.level) || 0;
      saveState();
      generateProblem();
    });
  }

  // Re-render canvas when user cycles theme
  const obs = new MutationObserver(() => drawPlot());
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

async function init() {
  loadState();
  bindEvents();
  try {
    const resp = await fetch('precalc.wasm?v=20261225.291');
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
