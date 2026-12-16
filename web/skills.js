// BURNOUT: Unified Skill Tree page (Issue #62).
// Reads single-source DAG from skills.wasm + read-only progress from each game's localStorage.
// Zero innerHTML, zero inline styles, procedural SVG with pointer pan/zoom on big screens.
import { loadCore } from './core.js?v=20261215.23';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SEEN_KEY = 'burnout_skills_seen_v1';
const KIND_LABEL = ['Core', 'Instruction', 'Level', 'Hardware', 'Power-up', 'Breakage'];

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const svgEl = (tag, attrs) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  return n;
};

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

/** Read-only progress extraction across all games' existing localStorage keys. */
function computeDoneSet(nodes) {
  const done = new Set(['root']);
  const main = readJson('burnout.v1');
  const ref  = readJson('burnout_refresh_v2');
  const mt   = readJson('burnout_memtree_v3');
  const chDone = readJson('burnout_chapters_done_v1');
  const lib  = readJson('burnout.lib.v1');

  if (main && typeof main === 'object') {
    const stars = Array.isArray(main.stars) ? main.stars : [];
    const solvedCount = stars.filter((s) => (s & 1) !== 0).length;
    if (solvedCount >= 1) done.add('rv_addi');
    if (solvedCount >= 3) done.add('rv_add');
    if (solvedCount >= 6) { done.add('rv_sub'); done.add('rv_jal'); done.add('rv_beq'); done.add('rv_bne'); }
    if (solvedCount >= 15) { done.add('rv_blt'); done.add('rv_bge'); done.add('rv_lui'); done.add('rv_auipc'); }
    if (solvedCount >= 25) { done.add('rv_slli'); done.add('rv_srli'); done.add('rv_srai'); done.add('rv_and'); done.add('rv_or'); done.add('rv_xor'); done.add('rv_andi'); done.add('rv_ori'); done.add('rv_xori'); }
    if (solvedCount >= 35) { done.add('rv_lw'); done.add('rv_sw'); done.add('rv_lh'); done.add('rv_lb'); done.add('rv_lhu'); done.add('rv_lbu'); done.add('rv_sh'); done.add('rv_sb'); done.add('rv_jalr'); }
    if (solvedCount >= 45) { done.add('ext_v'); done.add('rv_slt'); done.add('rv_sltu'); done.add('rv_slti'); done.add('rv_sltiu'); done.add('rv_sll'); done.add('rv_srl'); done.add('rv_sra'); done.add('rv_bltu'); done.add('rv_bgeu'); }
    if (solvedCount >= 55) { done.add('rv_fence'); done.add('rv_ecall'); done.add('rv_ebreak'); done.add('ext_zicsr'); done.add('ext_mret'); done.add('ext_a'); }
    if (main.bits && (main.bits.clears || 0) > 0) done.add('lvl_bits');
    if (main.grid && (main.grid.clears || 0) > 0) done.add('lvl_grid');
    if (main.bub && (main.bub.clears || 0) > 0) done.add('lvl_bub');
    if (main.bub && (main.bub.level || 0) >= 12) done.add('lvl_bub_m3');
  }

  if (ref && typeof ref === 'object') {
    const tier = Number(ref.unlockedTier || ref.tier || 0) + 1;
    for (let t = 1; t <= Math.min(20, tier); t++) {
      done.add('ref_t' + String(t).padStart(2, '0'));
    }
    if (tier >= 1) done.add('rv_sw');
    if (tier >= 2) done.add('rv_addi');
    if (tier >= 3) done.add('rv_jal');
    if (tier >= 5) done.add('rv_bne');
    if (tier >= 6) { done.add('rv_lw'); done.add('rv_beq'); }
    if (tier >= 7) { done.add('rv_andi'); done.add('upg_u01'); }
    if (tier >= 8) done.add('rv_xori');
    if (tier >= 9) done.add('lib_macros');
    if (tier >= 10) { done.add('upg_u02'); done.add('rv_slli'); }
    if (tier >= 11) { done.add('upg_u03'); done.add('rv_xor'); }
    if (tier >= 13) { done.add('lib_funcs'); done.add('rv_jalr'); done.add('upg_u05'); }
    if (ref.arm64Unlocked) done.add('upg_u14');
  }

  // Sync Refresh Hardware Progression Tree (burnout_memtree_v3)
  if (mt && typeof mt === 'object') {
    const qm = (mt.quizPassedMask >>> 0) || 0;
    const rm = (mt.repairedMask >>> 0) || 0;
    if (qm & (1 << 0)) { done.add('rv_addi'); done.add('rv_xori'); }
    if (qm & (1 << 1)) { done.add('rv_andi'); done.add('rv_and'); }
    if (qm & (1 << 2)) { done.add('rv_ori'); done.add('rv_or'); }
    if (qm & (1 << 3)) { done.add('rv_srli'); done.add('rv_slli'); }
    if (qm & (1 << 4)) { done.add('rv_beq'); done.add('rv_bne'); done.add('rv_blt'); done.add('rv_bge'); }
    if (qm & (1 << 5)) { done.add('rv_lw'); done.add('rv_sw'); done.add('rv_lbu'); }
    if (qm & (1 << 6)) { done.add('rv_xor'); done.add('rv_add'); done.add('rv_sub'); }
    if (qm & (1 << 7)) { done.add('rv_jal'); done.add('rv_jalr'); }
    for (let r = 0; r < 10; r++) {
      if (rm & (1 << r)) done.add('ref_t' + String(r + 1).padStart(2, '0'));
    }
    if (rm & (1 << 5)) done.add('lib_macros'); // entering/clearing R6 8x8 Holes
    if (rm & (1 << 8)) done.add('lib_funcs');  // entering/clearing R9 Remap + Coupled
  }

  // Sync In-Game Course Modal chapters (burnout_chapters_done_v1)
  if (Array.isArray(chDone)) {
    const chSet = new Set(chDone.map((c) => Number(c)));
    if (chSet.has(0)) { done.add('rv_addi'); done.add('rv_add'); }
    if (chSet.has(1)) { done.add('rv_sub'); }
    if (chSet.has(2)) { done.add('rv_jal'); done.add('rv_beq'); done.add('rv_bne'); done.add('rv_blt'); done.add('rv_bge'); done.add('rv_xor'); done.add('rv_xori'); }
    if (chSet.has(3)) { done.add('rv_lui'); done.add('rv_auipc'); }
    if (chSet.has(4)) { done.add('rv_andi'); done.add('rv_and'); done.add('rv_ori'); done.add('rv_or'); done.add('rv_xori'); done.add('rv_srli'); done.add('rv_slli'); }
    if (chSet.has(5)) { done.add('rv_lw'); done.add('rv_sw'); done.add('rv_lb'); done.add('rv_lbu'); done.add('rv_lh'); done.add('rv_lhu'); done.add('rv_sb'); done.add('rv_sh'); done.add('rv_jalr'); done.add('rv_srai'); done.add('rv_sll'); done.add('rv_srl'); done.add('rv_sra'); done.add('rv_slt'); done.add('rv_sltu'); done.add('rv_slti'); done.add('rv_sltiu'); done.add('rv_bltu'); done.add('rv_bgeu'); }
    if (chSet.has(6)) { done.add('ext_v'); }
    if (chSet.has(8)) { done.add('rv_fence'); done.add('rv_ecall'); done.add('rv_ebreak'); done.add('ext_zicsr'); done.add('ext_mret'); done.add('ext_a'); }
    if (chSet.has(9)) { done.add('ext_m'); }
  }

  // Player-written Library functions appear as leaves under "Functions" (#62 + #61)
  const extraNodes = [];
  if (lib && Array.isArray(lib.entries)) {
    lib.entries.forEach((e, i) => {
      const id = 'user_fn_' + i;
      done.add(id);
      extraNodes.push({
        id, kind: 4, game: 3, tier: 8, isRv32i: 0, datasheet: 13,
        name: (e.kind === 2 ? 'macro ' : 'fn ') + e.name,
        desc: 'Your own Refresh Library ' + (e.kind === 2 ? 'macro' : 'function') + '.',
        encoding: (e.ops ? e.ops.length : 0) + ' RV32I instructions',
        requires: [e.kind === 2 ? 'lib_macros' : 'lib_funcs'],
        unlockText: 'Created in Refresh Library',
        deeplink: 'refresh.html',
      });
    });
  }

  return { done, extraNodes };
}

function loadSeen() {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch { return new Set(); }
}
function saveSeen(set) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...set])); } catch {}
}

async function boot() {
  const core = await loadCore('./skills.wasm?v=20261217.112');
  const ex = core.ex;
  const count = ex.sk_count();
  const baseNodes = [];
  for (let i = 0; i < count; i++) {
    const reqs = [];
    for (let r = 0; r < 4; r++) {
      const rq = core.s('sk_req', i, r);
      if (rq) reqs.push(rq);
    }
    baseNodes.push({
      id: core.s('sk_id', i),
      kind: ex.sk_kind(i),
      game: ex.sk_game(i),
      tier: ex.sk_tier(i),
      isRv32i: ex.sk_is_rv32i(i),
      datasheet: ex.sk_datasheet(i),
      name: core.s('sk_name', i),
      desc: core.s('sk_desc', i),
      encoding: core.s('sk_encoding', i),
      requires: reqs,
      unlockText: core.s('sk_unlock', i),
      deeplink: core.s('sk_deeplink', i),
    });
  }

  const { done, extraNodes } = computeDoneSet(baseNodes);
  const allNodes = baseNodes.concat(extraNodes);
  const byId = new Map(allNodes.map((n) => [n.id, n]));

  const seen = loadSeen();
  const freshSet = new Set();
  for (const id of done) { if (!seen.has(id)) freshSet.add(id); seen.add(id); }
  saveSeen(seen);

  const nodeState = (n) => {
    if (done.has(n.id)) return 'done';
    if (n.requires.every((r) => done.has(r))) return 'avail';
    return 'locked';
  };

  // Header progress stats
  const rvDone = allNodes.filter((n) => n.isRv32i && done.has(n.id)).length;
  const lvls = allNodes.filter((n) => n.kind === 2);
  const lvlsDone = lvls.filter((n) => done.has(n.id)).length;
  const upgs = allNodes.filter((n) => n.kind === 3);
  const upgsDone = upgs.filter((n) => done.has(n.id)).length;
  const refDone = allNodes.filter((n) => n.id.startsWith('ref_t') && done.has(n.id)).length;
  const hrsLeft = Math.max(0, 10 - refDone * 0.5).toFixed(1);
  $('sk-stats').textContent =
    `RV32I ${rvDone}/40 · Levels ${lvlsDone}/${lvls.length} · Upgrades ${upgsDone}/${upgs.length} · ~${hrsLeft}h left`;

  let filter = 'all';
  const matchFilter = (n) => {
    if (filter === 'all') return true;
    if (filter === 'insn') return n.kind === 1 || n.kind === 0;
    if (filter === 'refresh') return n.game === 3 || n.kind === 0;
    if (filter === 'bubbles') return n.game === 2 || n.kind === 0;
    if (filter === 'bits') return n.game === 1 || n.kind === 0;
    if (filter === 'upgrade') return n.kind === 3 || n.kind === 4 || n.kind === 0;
    if (filter === 'breakage') return n.kind === 5 || n.kind === 0;
    return true;
  };

  // Pan & zoom state for desktop SVG
  let vx = -20, vy = -20, vw = 1200, vh = 780;
  let svgRef = null;

  function openDetail(n) {
    const st = nodeState(n);
    $('sk-d-title').textContent = n.name;
    $('sk-d-state').textContent =
      (st === 'done' ? '✅ Unlocked' : st === 'avail' ? '🔵 Ready to unlock' : '🔒 Locked') +
      ' · ' + (KIND_LABEL[n.kind] || 'Node');
    $('sk-d-desc').textContent = n.desc;
    const enc = $('sk-d-enc');
    if (n.encoding) { enc.hidden = false; enc.textContent = n.encoding; } else { enc.hidden = true; }
    const reqNames = n.requires.map((r) => (byId.get(r) ? byId.get(r).name : r));
    $('sk-d-req').textContent = reqNames.length
      ? 'Needs: ' + reqNames.join(', ') + ' · ' + n.unlockText
      : n.unlockText;

    const acts = $('sk-d-actions');
    while (acts.firstChild) acts.removeChild(acts.firstChild);
    const play = el('a', '', st === 'done' ? 'Play / Review →' : 'Play / Learn →');
    play.href = n.deeplink || 'index.html';
    acts.appendChild(play);
    if (n.datasheet > 0) {
      const ds = el('a', 'ghost', '📄 Data Sheet (T' + n.datasheet + ')');
      ds.href = 'refresh.html';
      acts.appendChild(ds);
    }
    $('sk-sheet').hidden = false;
  }

  function render() {
    const visible = allNodes.filter(matchFilter);
    const visIds = new Set(visible.map((n) => n.id));

    // 1. Phone vertical list
    const list = $('sk-list');
    while (list.firstChild) list.removeChild(list.firstChild);
    for (const n of visible) {
      const st = nodeState(n);
      const btn = el('button', 'sk-card ' + st);
      btn.type = 'button';
      const head = el('div', 'sk-card-head');
      head.appendChild(el('span', 'sk-card-name', n.name));
      head.appendChild(el('span', 'sk-card-tag', KIND_LABEL[n.kind] || ''));
      btn.appendChild(head);
      const reqs = n.requires.map((r) => (byId.get(r) ? byId.get(r).name : r)).join(', ');
      btn.appendChild(el('span', 'sk-card-req', reqs ? 'Needs: ' + reqs : n.unlockText));
      btn.addEventListener('click', () => openDetail(n));
      list.appendChild(btn);
    }

    // 2. Desktop procedural SVG layered DAG
    const host = $('sk-svg-host');
    while (host.firstChild) host.removeChild(host.firstChild);
    const cols = new Map();
    for (const n of visible) {
      const arr = cols.get(n.tier) || [];
      arr.push(n);
      cols.set(n.tier, arr);
    }
    const pos = new Map();
    const colW = 190, rowH = 62, nodeW = 152, nodeH = 44;
    for (const [tier, arr] of cols.entries()) {
      arr.forEach((n, idx) => pos.set(n.id, { x: tier * colW + 20, y: idx * rowH + 20 }));
    }

    const svg = svgEl('svg', { class: 'sk-svg', viewBox: `${vx} ${vy} ${vw} ${vh}`, role: 'img', 'aria-label': 'Burnout skill tree' });
    svgRef = svg;

    // Edges first
    for (const n of visible) {
      const dst = pos.get(n.id);
      if (!dst) continue;
      for (const r of n.requires) {
        if (!visIds.has(r)) continue;
        const src = pos.get(r);
        if (!src) continue;
        const x1 = src.x + nodeW, y1 = src.y + nodeH / 2;
        const x2 = dst.x, y2 = dst.y + nodeH / 2;
        const mx = (x1 + x2) / 2;
        const path = svgEl('path', {
          d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`,
          class: 'sk-edge' + (done.has(r) && done.has(n.id) ? ' done' : ''),
        });
        svg.appendChild(path);
      }
    }

    // Nodes
    for (const n of visible) {
      const p = pos.get(n.id);
      if (!p) continue;
      const st = nodeState(n);
      const g = svgEl('g', {
        class: `sk-node ${st} g-${n.game}${freshSet.has(n.id) ? ' fresh' : ''}`,
        transform: `translate(${p.x},${p.y})`,
      });
      g.appendChild(svgEl('rect', { width: nodeW, height: nodeH, class: 'sk-node-rect' }));
      const t1 = svgEl('text', { x: 10, y: 19, class: 'sk-node-lbl' });
      t1.textContent = n.name.slice(0, 20);
      g.appendChild(t1);
      const t2 = svgEl('text', { x: 10, y: 34, class: 'sk-node-sub' });
      t2.textContent = st === 'done' ? 'Done' : st === 'avail' ? 'Ready' : ('Needs: ' + n.requires.map((r) => (byId.get(r) ? byId.get(r).name : r)).join(', ')).slice(0, 24);
      g.appendChild(t2);
      g.addEventListener('click', () => openDetail(n));
      svg.appendChild(g);
    }

    host.appendChild(svg);
  }

  // Pointer pan & wheel zoom (zero libraries)
  const host = $('sk-svg-host');
  let drag = null;
  host.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.sk-node')) return;
    drag = { x: e.clientX, y: e.clientY, vx, vy };
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (!drag || !svgRef) return;
    const scale = vw / Math.max(1, host.clientWidth);
    vx = drag.vx - (e.clientX - drag.x) * scale;
    vy = drag.vy - (e.clientY - drag.y) * scale;
    svgRef.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
  });
  host.addEventListener('pointerup', () => { drag = null; });
  host.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    vw = Math.max(400, Math.min(3600, vw * factor));
    vh = Math.max(260, Math.min(2400, vh * factor));
    if (svgRef) svgRef.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
  }, { passive: false });

  $('sk-zoom-in').addEventListener('click', () => { vw *= 0.85; vh *= 0.85; if (svgRef) svgRef.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`); });
  $('sk-zoom-out').addEventListener('click', () => { vw *= 1.18; vh *= 1.18; if (svgRef) svgRef.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`); });
  $('sk-zoom-reset').addEventListener('click', () => { vx = -20; vy = -20; vw = 1200; vh = 780; if (svgRef) svgRef.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`); });

  $('sk-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('.sk-tab');
    if (!b) return;
    filter = b.dataset.filter || 'all';
    document.querySelectorAll('.sk-tab').forEach((t) => t.classList.toggle('on', t === b));
    render();
  });
  $('sk-theme').addEventListener('click', () => {
    const neon = document.body.classList.toggle('neon');
    $('sk-theme').textContent = neon ? '⚡ Neon' : '✨ Soft';
  });
  $('sk-sheet-close').addEventListener('click', () => { $('sk-sheet').hidden = true; });
  $('sk-sheet').addEventListener('click', (e) => { if (e.target === $('sk-sheet')) $('sk-sheet').hidden = true; });

  render();
}

boot();
