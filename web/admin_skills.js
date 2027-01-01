// BURNOUT: Admin-Only User Skill Tree, Decoded Bayesian Weights & Weekly/Monthly Insights Inspector.
// Strict CSP compliant (zero innerHTML, zero outerHTML, zero inline styles).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { loadCore } from './core.js?v=20261215.23';
import { GAME_ENDPOINTS } from './bayes_engine.js?v=20261231.507';

const SVG_NS = 'http://www.w3.org/2000/svg';
const KIND_LABEL = ['Core', 'Instruction', 'Level', 'Hardware', 'Power-up', 'Breakage', 'Capstone'];

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
};
const svgEl = (tag, attrs) => {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  return n;
};

function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function fmtAgo(unixSec) {
  if (!unixSec) return 'never';
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function fmtDateShort(unixSec) {
  if (!unixSec) return '—';
  const d = new Date(unixSec * 1000);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

/** Compute Skill Tree done-set & dynamic nodes strictly from the selected user's server-side data. */
function computeUserSkillTree(baseNodes, overview) {
  const done = new Set(['root']);
  const saves = overview.skill_saves || {};
  const main = saves['burnout.v1'] || null;
  const ref = saves['burnout_refresh_v2'] || null;
  const mt = saves['burnout_memtree_v3'] || null;
  const chDone = saves['burnout_chapters_done_v1'] || null;
  const lib = saves['burnout.lib.v1'] || null;
  const savedUnlocks = saves['burnout_skill_unlocks_v1'] || {};
  const savedComps = saves['burnout_completions_v1'] || {};

  // Authoritative server completions merged with saved completions
  const compByGame = {};
  if (savedComps && typeof savedComps === 'object') {
    for (const [k, v] of Object.entries(savedComps)) compByGame[k] = v;
  }
  for (const c of (overview.completions || [])) {
    compByGame[c.game_id] = {
      gameId: c.game_id,
      status: 'completed',
      code: c.code,
      stage: c.stage,
      level: c.level,
      score: c.score,
      completedAt: c.completed_at,
    };
  }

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
    for (let t = 1; t <= Math.min(20, tier); t++) done.add('ref_t' + String(t).padStart(2, '0'));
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
    if (rm & (1 << 5)) done.add('lib_macros');
    if (rm & (1 << 8)) done.add('lib_funcs');
  }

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

  const extraNodes = [];
  if (lib && Array.isArray(lib.entries)) {
    lib.entries.forEach((e, i) => {
      const id = 'user_fn_' + i;
      done.add(id);
      extraNodes.push({
        id, kind: 4, game: 3, tier: 8, isRv32i: 0, datasheet: 13,
        name: (e.kind === 2 ? 'macro ' : 'fn ') + e.name,
        desc: 'User-written Refresh Library ' + (e.kind === 2 ? 'macro' : 'function') + '.',
        encoding: (e.ops ? e.ops.length : 0) + ' RV32I instructions',
        requires: [e.kind === 2 ? 'lib_macros' : 'lib_funcs'],
        unlockText: 'Created in Refresh Library',
        deeplink: 'refresh.html',
      });
    });
  }

  // Quick Fox 3-Stage nodes
  const qfStages = [
    { id: 'qfox_s1', tier: 2, name: '🦊 Quick Fox Stg 1', req: ['root'], lvReq: 16, desc: 'Stage 1 (Levels 1–16): Koch & TM 11-459 Foundation → Quick Fox.' },
    { id: 'qfox_s2', tier: 4, name: '🦊 Quick Fox Stg 2', req: ['qfox_s1'], lvReq: 32, desc: 'Stage 2 (Levels 17–32): Field Traffic, Callsigns & Q-Codes.' },
    { id: 'qfox_s3', tier: 6, name: '🦊 Quick Fox Stg 3 Exam', req: ['qfox_s2'], lvReq: 48, desc: 'Stage 3 (Levels 33–48): Entry-Level Amateur Radio CW License Test.' },
  ];
  for (const s of qfStages) {
    const qfComp = compByGame.quick_fox;
    const hitStage = (qfComp && qfComp.status === 'completed') || !!savedUnlocks[`lvl:quick_fox:${s.lvReq}`];
    if (hitStage) done.add(s.id);
    extraNodes.push({
      id: s.id, kind: 2, game: 1, tier: s.tier, isRv32i: 0, datasheet: 0,
      name: s.name, desc: s.desc, encoding: `Stage ${s.lvReq / 16}/3 · 16 CW Drills`,
      requires: s.req, unlockText: `Clear Quick Fox Level ${s.lvReq}/48`,
      deeplink: 'bits_crush.html#pangram', isArcade: true,
    });
  }

  // All 14 Game Completion Capstones
  let capIdx = 0;
  for (const ep of Object.values(GAME_ENDPOINTS)) {
    const rec = compByGame[ep.id];
    const maskBit = (overview.bayes?.completed_mask >>> ep.bpnId) & 1;
    const isComp = !!(rec && rec.status === 'completed') || maskBit === 1;
    if (isComp) done.add(ep.capstoneSkill);
    const parentId = ep.id === 'quick_fox' ? 'qfox_s3' : 'root';
    const code = rec?.code || (isComp ? 'VERIFIED (BPN1)' : '');
    extraNodes.push({
      id: ep.capstoneSkill,
      kind: 6,
      game: 5,
      tier: ep.id === 'quick_fox' ? 8 : (7 + (capIdx % 3)),
      isRv32i: 0,
      datasheet: 0,
      name: ep.capstoneName,
      desc: `${ep.endpointDesc} Reward: ${ep.capstonePerk}.`,
      encoding: isComp ? `COMPLETION CODE: ${code}` : `END STATE: ${ep.endpointDesc}`,
      requires: [parentId],
      unlockText: isComp ? `COMPLETED · ${code}` : `Not completed yet`,
      deeplink: ep.href,
      isCapstone: true,
      isArcade: ['quick_fox', 'bits_crush', 'sky_strike', 'echo_cw', 'morse_rx', 'bits_blitz', 'bubble_crush'].includes(ep.id),
      completionCode: code,
    });
    capIdx++;
  }

  // Dynamic per-level unlocks saved by user
  if (savedUnlocks && typeof savedUnlocks === 'object') {
    for (const u of Object.values(savedUnlocks)) {
      if (!u || u.isCapstone || !u.id) continue;
      done.add(u.id);
      const ep = GAME_ENDPOINTS[u.gameId];
      extraNodes.push({
        id: u.id, kind: 4, game: 1, tier: Math.min(10, 2 + ((u.level || 1) % 7)),
        isRv32i: 0, datasheet: 0,
        name: u.name,
        desc: `Level ${u.level} Mastery Unlock from ${ep ? ep.title : u.gameId}. ${u.perk || ''}`,
        encoding: u.perk || 'Level Clear Unlock',
        requires: ['root'],
        unlockText: `Cleared Level ${u.level} in ${ep ? ep.short : u.gameId}`,
        deeplink: ep ? ep.href : 'games.html',
        isArcade: true,
      });
    }
  }

  return { done, allNodes: baseNodes.concat(extraNodes), compByGame };
}

function renderBarChart(host, items, { getVal, getLabel, getTooltip, isOk }) {
  host.replaceChildren();
  const W = 560, H = 120, padL = 6, padR = 6, padT = 10, padB = 20;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const maxV = Math.max(1, ...items.map(getVal));
  const step = innerW / Math.max(1, items.length);
  const barW = Math.max(4, step - 3);

  const svg = svgEl('svg', { class: 'adm-chart-svg', viewBox: `0 0 ${W} ${H}`, role: 'img' });
  items.forEach((it, idx) => {
    const v = getVal(it);
    const bh = v > 0 ? Math.max(4, Math.round((v / maxV) * innerH)) : 2;
    const x = padL + idx * step + (step - barW) * 0.5;
    const y = padT + innerH - bh;
    const cls = v === 0 ? 'adm-bar is-dim' : (isOk && isOk(it) ? 'adm-bar is-ok' : 'adm-bar');
    const rect = svgEl('rect', { x: x.toFixed(1), y: y.toFixed(1), width: barW.toFixed(1), height: bh.toFixed(1), class: cls });
    const title = svgEl('title', {});
    title.textContent = getTooltip(it);
    rect.appendChild(title);
    svg.appendChild(rect);

    const lbl = getLabel(it, idx);
    if (lbl) {
      const t = svgEl('text', { x: (x + barW * 0.5).toFixed(1), y: H - 5, 'text-anchor': 'middle', class: 'adm-axis-lbl' });
      t.textContent = lbl;
      svg.appendChild(t);
    }
  });
  host.appendChild(svg);
}

async function boot() {
  // Load skills.wasm DAG once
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

  let users = [];
  let filteredUsers = [];
  let activeUserId = 0;
  let activeOverview = null;
  let activeTree = null;
  let filter = 'all';
  let vx = -20, vy = -20, vw = 1200, vh = 780;
  let svgRef = null;

  function showLocked(msg) {
    $('adm-workspace').hidden = true;
    $('adm-refresh').hidden = true;
    $('adm-locked').hidden = false;
    $('adm-locked-msg').textContent = msg;
    $('adm-status').textContent = 'Admin authorization required';
  }

  function openDetail(n, done, byId) {
    const st = done.has(n.id) ? 'done' : (n.requires.every((r) => done.has(r)) ? 'avail' : 'locked');
    $('sk-d-title').textContent = n.name;
    $('sk-d-state').textContent =
      (st === 'done' ? '✅ Unlocked by user' : st === 'avail' ? '🔵 Ready to unlock' : '🔒 Locked') +
      ' · ' + (KIND_LABEL[n.kind] || 'Node');
    $('sk-d-desc').textContent = n.desc;
    const enc = $('sk-d-enc');
    if (n.encoding) { enc.hidden = false; enc.textContent = n.encoding; } else { enc.hidden = true; }
    const reqNames = n.requires.map((r) => (byId.get(r) ? byId.get(r).name : r));
    $('sk-d-req').textContent = reqNames.length ? 'Needs: ' + reqNames.join(', ') + ' · ' + n.unlockText : n.unlockText;
    const acts = $('sk-d-actions');
    acts.replaceChildren();
    if (n.completionCode && n.completionCode.startsWith('BRN-')) {
      const cp = el('button', 'sk-btn', `📋 Copy ${n.completionCode}`);
      cp.type = 'button';
      cp.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(n.completionCode); cp.textContent = '✓ Copied!'; } catch {}
      });
      acts.appendChild(cp);
    }
    $('sk-sheet').hidden = false;
  }

  function renderSkillTree() {
    if (!activeTree) return;
    const { done, allNodes } = activeTree;
    const byId = new Map(allNodes.map((n) => [n.id, n]));
    const matchFilter = (n) => {
      if (filter === 'all') return true;
      if (filter === 'insn') return n.kind === 1 || n.kind === 0;
      if (filter === 'refresh') return n.game === 3 || n.kind === 0;
      if (filter === 'bubbles') return n.game === 2 || n.kind === 0;
      if (filter === 'bits') return n.game === 1 || n.kind === 0;
      if (filter === 'upgrade') return n.kind === 3 || n.kind === 4 || n.kind === 0;
      if (filter === 'breakage') return n.kind === 5 || n.kind === 0;
      if (filter === 'arcade') return !!n.isArcade || n.kind === 0;
      if (filter === 'completions') return !!n.isCapstone || n.kind === 0;
      return true;
    };
    const visible = allNodes.filter(matchFilter);
    const visIds = new Set(visible.map((n) => n.id));
    const nodeState = (n) => (done.has(n.id) ? 'done' : (n.requires.every((r) => done.has(r)) ? 'avail' : 'locked'));

    const rvDone = allNodes.filter((n) => n.isRv32i && done.has(n.id)).length;
    const capDone = allNodes.filter((n) => n.isCapstone && done.has(n.id)).length;
    const capTotal = allNodes.filter((n) => n.isCapstone).length;
    $('adm-sk-stats').textContent = `RV32I ${rvDone}/40 · Capstones ${capDone}/${capTotal} · Unlocked ${done.size}/${allNodes.length}`;

    // Mobile list
    const list = $('sk-list');
    list.replaceChildren();
    for (const n of visible) {
      const st = nodeState(n);
      const btn = el('button', 'sk-card ' + st);
      btn.type = 'button';
      const head = el('div', 'sk-card-head');
      head.append(el('span', 'sk-card-name', n.name), el('span', 'sk-card-tag', KIND_LABEL[n.kind] || ''));
      btn.append(head, el('span', 'sk-card-req', n.unlockText));
      btn.addEventListener('click', () => openDetail(n, done, byId));
      list.appendChild(btn);
    }

    // Desktop SVG DAG
    const host = $('sk-svg-host');
    host.replaceChildren();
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
    const svg = svgEl('svg', { class: 'sk-svg', viewBox: `${vx} ${vy} ${vw} ${vh}`, role: 'img' });
    svgRef = svg;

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
        svg.appendChild(svgEl('path', {
          d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`,
          class: 'sk-edge' + (done.has(r) && done.has(n.id) ? ' done' : ''),
        }));
      }
    }

    for (const n of visible) {
      const p = pos.get(n.id);
      if (!p) continue;
      const st = nodeState(n);
      const g = svgEl('g', { class: `sk-node ${st} g-${n.game}`, transform: `translate(${p.x},${p.y})` });
      g.appendChild(svgEl('rect', { width: nodeW, height: nodeH, class: 'sk-node-rect' }));
      const t1 = svgEl('text', { x: 10, y: 19, class: 'sk-node-lbl' });
      t1.textContent = n.name.slice(0, 20);
      const t2 = svgEl('text', { x: 10, y: 34, class: 'sk-node-sub' });
      t2.textContent = st === 'done' ? (n.completionCode ? n.completionCode.slice(0, 18) : 'Unlocked') : (st === 'avail' ? 'Ready' : 'Locked');
      g.append(t1, t2);
      g.addEventListener('click', () => openDetail(n, done, byId));
      svg.appendChild(g);
    }
    host.appendChild(svg);
  }

  function renderOverview(ov) {
    activeOverview = ov;
    activeTree = computeUserSkillTree(baseNodes, ov);

    const p = ov.profile || {};
    const ins = ov.insights || {};
    const wk = ins.weekly || {};
    const mo = ins.monthly || {};
    const bayes = ov.bayes || {};

    $('adm-user-heading').textContent = `👤 ${ov.username} (#${ov.user_id})`;
    $('adm-user-meta').textContent = `Bytes ${Number(p.bytes_bank || 0).toLocaleString()} B · Calm ${Number(p.robot_calm || 0).toLocaleString()} · Total Play ${fmtDuration(p.total_play_sec)} · Last: ${p.last_game_id || '—'}`;

    // KPI Cards (Weekly vs Monthly Insights)
    const kpis = $('adm-kpis');
    kpis.replaceChildren();
    const mkKpi = (label, badgeTxt, badgeCls, val, sub) => {
      const c = el('div', 'adm-kpi');
      const top = el('div', 'adm-kpi-top');
      top.append(el('span', '', label), el('span', badgeCls, badgeTxt));
      c.append(top, el('div', 'adm-kpi-val', val), el('div', 'adm-kpi-sub', sub));
      return c;
    };
    const wkTrend = Number(wk.trend_pct || 0);
    const moTrend = Number(mo.trend_pct || 0);
    kpis.append(
      mkKpi(
        'This Week (7d)',
        `${wkTrend >= 0 ? '▲' : '▼'} ${Math.abs(wkTrend)}% vs prev 7d`,
        wkTrend >= 0 ? 'adm-trend-up' : 'adm-trend-dn',
        `${wk.sessions || 0} runs · ${fmtDuration(wk.play_sec)}`,
        `Active ${wk.active_days || 0}/7 days · ${wk.wins || 0} wins · ${wk.puzzles_solved || 0} puzzles · ${wk.completions || 0} completed`,
      ),
      mkKpi(
        'This Month (30d)',
        `${moTrend >= 0 ? '▲' : '▼'} ${Math.abs(moTrend)}% vs prev 30d`,
        moTrend >= 0 ? 'adm-trend-up' : 'adm-trend-dn',
        `${mo.sessions || 0} runs · ${fmtDuration(mo.play_sec)}`,
        `Active ${mo.active_days || 0}/30 days · ${mo.wins || 0} wins · ${mo.puzzles_solved || 0} puzzles · ${mo.completions || 0} completed`,
      ),
      mkKpi(
        'Bayesian Morse Mastery',
        `${bayes.morse_unlocked || 2}/26 Koch`,
        'adm-badge',
        `${bayes.morse_mastered || 0} / 26 A–Z`,
        bayes.has_server_weights
          ? `Server BPN1 synced ${fmtAgo(bayes.updated_at)} · Pressure ${bayes.speed_mult || 1}×`
          : 'No binary BPN1 weights synced yet (default priors)',
      ),
      mkKpi(
        'End-State Completions',
        `${ins.solved_puzzles || 0} puzzles solved`,
        'adm-badge',
        `${(ov.completions || []).length} / ${Object.keys(GAME_ENDPOINTS).length} games`,
        `Unlock count: ${bayes.unlock_count || 0} · Global tier: ${bayes.global_tier || 0}/255`,
      ),
    );

    // 30-Day Daily Chart
    const d30 = ins.daily_30d || [];
    $('adm-chart30-meta').textContent = `${mo.sessions || 0} sessions · ${mo.active_days || 0} active days`;
    renderBarChart($('adm-chart-30d'), d30, {
      getVal: (d) => d.sessions + d.puzzles,
      getLabel: (d, i) => (i === 0 || i === 14 || i === 29 ? d.date.slice(5) : ''),
      getTooltip: (d) => `${d.date}: ${d.sessions} runs, ${d.wins} wins, ${d.puzzles} puzzles, ${fmtDuration(d.play_sec)}`,
      isOk: (d) => d.wins > 0 || d.puzzles > 0,
    });

    // 8-Week Momentum Chart
    const w8 = ins.weekly_8w || [];
    const total8w = w8.reduce((s, x) => s + x.sessions + x.puzzles, 0);
    $('adm-chart8w-meta').textContent = `${total8w} total events across 8 weeks`;
    renderBarChart($('adm-chart-8w'), w8, {
      getVal: (w) => w.sessions + w.puzzles * 2,
      getLabel: (w) => w.week_start.slice(5),
      getTooltip: (w) => `Week of ${w.week_start}: ${w.sessions} runs, ${w.wins} wins, ${w.puzzles} puzzles, ${w.completions} completions, ${fmtDuration(w.play_sec)}`,
      isOk: (w) => w.completions > 0 || w.wins > 0,
    });

    // Decoded Bayesian A-Z Morse Matrix
    $('adm-bayes-meta').textContent = bayes.has_server_weights
      ? `BPN1 v${bayes.version} · Updated ${fmtDateShort(bayes.updated_at)} UTC`
      : 'Baseline priors (awaiting first BPN1 push)';
    $('adm-morse-summary').textContent = `${bayes.morse_mastered || 0}/26 mastered · ${bayes.morse_unlocked || 4} unlocked`;
    const mGrid = $('adm-morse-grid');
    mGrid.replaceChildren();
    for (const m of (bayes.morse_letters || [])) {
      const cls = 'sk-mcell ' + (m.pct >= 80 ? 'is-hi' : (m.samples > 0 && m.pct < 45 ? 'is-lo' : (m.samples > 0 ? 'is-mid' : '')));
      const cell = el('div', cls);
      cell.title = `${m.char}: P(know)=${m.pct}% (${m.p_know}) · ${m.samples} obs`;
      cell.append(el('strong', '', m.char), el('span', '', `${m.pct}%`));
      mGrid.appendChild(cell);
    }
    const callouts = $('adm-morse-callouts');
    callouts.replaceChildren();
    if (bayes.weakest_letters && bayes.weakest_letters.length) {
      callouts.appendChild(el('span', 'adm-callout is-warn',
        'Weakest: ' + bayes.weakest_letters.map((x) => `${x.char}(${x.pct}%)`).join(' ')));
    }
    if (bayes.strongest_letters && bayes.strongest_letters.length) {
      callouts.appendChild(el('span', 'adm-callout is-ok',
        'Strongest: ' + bayes.strongest_letters.map((x) => `${x.char}(${x.pct}%)`).join(' ')));
    }

    // Per-Game Bayesian Skills
    $('adm-pressure-badge').textContent = `🧠 ${bayes.speed_mult || 1}× Pressure`;
    const gWrap = $('adm-game-skills');
    gWrap.replaceChildren();
    for (const gs of (bayes.game_skills || [])) {
      const box = el('div', 'adm-sbar');
      const hd = el('div', 'adm-sbar-head');
      hd.append(el('span', '', GAME_ENDPOINTS[gs.game_id]?.short || gs.game_id), el('span', '', `${gs.pct}%`));
      const prog = el('progress', 'adm-sbar-prog');
      prog.max = 100;
      prog.value = gs.pct;
      box.append(hd, prog);
      gWrap.appendChild(box);
    }

    // Games & Completion Unlock Codes Table
    const statByGame = new Map((ov.game_stats || []).map((g) => [g.game_id, g]));
    const tbody = $('adm-games-tbody');
    tbody.replaceChildren();
    let compCount = 0;
    for (const ep of Object.values(GAME_ENDPOINTS)) {
      const st = statByGame.get(ep.id);
      const comp = activeTree.compByGame[ep.id];
      const isComp = !!(comp && comp.status === 'completed');
      if (isComp) compCount++;
      const tr = el('tr');
      tr.appendChild(el('td', '', ep.short));
      const tdSt = el('td', 'mono');
      if (isComp && comp.code) {
        const chip = el('button', 'sk-code-chip', `🏆 ${comp.code}`);
        chip.type = 'button';
        chip.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(comp.code); chip.textContent = '✓ Copied'; } catch {}
        });
        tdSt.appendChild(chip);
      } else {
        tdSt.textContent = st ? `In Progress (Lv ${st.best_level || 1})` : '—';
      }
      tr.append(
        tdSt,
        el('td', 'mono', st ? `${st.plays} (${st.wins}W)` : '0'),
        el('td', 'mono', st ? Number(st.best_score || 0).toLocaleString() : '0'),
        el('td', 'mono', st ? fmtDuration(st.total_play_sec) : '0s'),
      );
      tbody.appendChild(tr);
    }
    $('adm-comp-count').textContent = `${compCount}/${Object.keys(GAME_ENDPOINTS).length} completed`;

    // Recent Sessions
    const sList = $('adm-sessions-list');
    sList.replaceChildren();
    const rec = ins.recent_sessions || [];
    $('adm-sess-count').textContent = `${rec.length} shown`;
    if (!rec.length) {
      sList.appendChild(el('li', 'adm-sess-item', 'No recorded sessions in the last 60 days.'));
    } else {
      for (const r of rec) {
        const li = el('li', 'adm-sess-item' + (r.completed ? ' is-win' : ''));
        li.append(
          el('span', '', `${r.game_id}${r.mode ? '/' + r.mode : ''} · Lv${r.level} · ${Number(r.score || 0).toLocaleString()} pts`),
          el('span', '', `${r.completed ? '✓ ' : ''}${fmtDuration(Math.round((r.duration_ms || 0) / 1000))} · ${fmtAgo(r.created_at)}`),
        );
        sList.appendChild(li);
      }
    }

    renderSkillTree();
  }

  let lastTimesData = null;
  let timesGridSize = 12;

  function renderTimesHeatmap(data) {
    const host = $('adm-times-heat');
    const inspect = $('adm-times-inspect');
    if (!host) return;
    host.replaceChildren();
    const facts = (data && data.state && data.state.facts) || {};
    const rows = timesGridSize === 12
      ? [1,2,3,4,5,6,7,8,9,10,11,12]
      : [13,14,15,16,17,18,19,20];
    const cols = timesGridSize === 12
      ? [1,2,3,4,5,6,7,8,9,10,11,12]
      : [2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20];

    const tbl = el('table', 'adm-theat-table');
    const thead = el('thead');
    const hr = el('tr');
    hr.appendChild(el('th', '', '×'));
    for (const c of cols) hr.appendChild(el('th', '', String(c)));
    thead.appendChild(hr);
    tbl.appendChild(thead);

    const tbody = el('tbody');
    const nowSec = Math.floor(Date.now() / 1000);
    for (const r of rows) {
      const tr = el('tr');
      tr.appendChild(el('th', '', String(r)));
      for (const c of cols) {
        const f = facts[`${r}x${c}`];
        let pct = 35;
        let cls = 'is-unseen';
        if (f && f.attempts > 0) {
          const betaMean = f.alpha / Math.max(0.01, f.alpha + f.beta);
          let raw = 0.55 * betaMean + 0.45 * (f.p_know || 0.35);
          const slowCap = (r > 12 || c > 12) ? 4600 : 3200;
          if (f.rt_ema_ms > slowCap) raw *= (1 - 0.35 * Math.min(1, (f.rt_ema_ms - slowCap) / 4500));
          if (f.last_ts > 0 && nowSec > f.last_ts) {
            const ret = Math.exp(-Math.LN2 * (nowSec - f.last_ts) / (14 * 86400));
            raw = 0.45 + (raw - 0.45) * ret;
          }
          pct = Math.round(Math.max(0.02, Math.min(0.99, raw)) * 100);
          if (pct < 50) cls = 'is-weak';
          else if (pct < 72) cls = 'is-mid';
          else if (pct < 85) cls = 'is-good';
          else cls = 'is-master';
        }
        const td = el('td', `adm-tcell ${cls}`, f && f.attempts > 0 ? `${pct}` : '·');
        const show = () => {
          if (!inspect) return;
          if (!f || !f.attempts) {
            inspect.textContent = `${r} × ${c} = ${r * c} · unseen`;
            return;
          }
          const avg = f.rt_ema_ms ? `${(f.rt_ema_ms / 1000).toFixed(2)}s avg` : '—';
          const fast = f.fast_ms ? `${(f.fast_ms / 1000).toFixed(2)}s best` : '—';
          inspect.textContent = `${r} × ${c} = ${r * c} · ${pct}% mastery · ${f.correct}/${f.attempts} hits · ${avg} · ${fast} · α=${Number(f.alpha).toFixed(2)} β=${Number(f.beta).toFixed(2)}`;
        };
        td.addEventListener('mouseenter', show);
        td.addEventListener('click', show);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    tbl.appendChild(tbody);
    host.appendChild(tbl);
  }

  function renderTimesBayes(data) {
    const meta = $('adm-times-meta');
    const stagesHost = $('adm-times-stages');
    const weaksHost = $('adm-times-weaks');
    if (!meta || !stagesHost || !weaksHost) return;

    stagesHost.replaceChildren();
    weaksHost.replaceChildren();

    if (!data || !data.state) {
      meta.textContent = 'No Times Blitz data yet (or rebuild bits_crush_srv with /api/admin/times/{id}).';
      renderTimesHeatmap(null);
      return;
    }

    const st = data.state;
    const acc = st.total_attempts > 0 ? Math.round((st.total_correct / st.total_attempts) * 100) : 0;
    meta.textContent = `${st.total_attempts || 0} attempts · ${acc}% acc · Best ${Number(st.best_score || 0).toLocaleString()} · Unlocked S${st.unlocked_stage || 1} · Updated ${fmtAgo(st.updated_at)}`;

    for (const sp of (data.stages || [])) {
      const box = el('div', 'adm-tstage' + (sp.cleared ? ' is-cleared' : ''));
      const top = el('div', 'adm-tstage-top');
      top.append(
        el('span', '', `${sp.cleared ? '✅ ' : (sp.unlocked ? '' : '🔒 ')}S${sp.stage} ${sp.name}`),
        el('span', 'mono', `${sp.mastery_pct}%`),
      );
      const rt = sp.mean_rt_ms ? ` · ${(sp.mean_rt_ms / 1000).toFixed(1)}s` : '';
      box.append(top, el('div', 'adm-tstage-sub mono', `${sp.mastered}/${sp.fact_count} mastered · ${sp.seen_count} seen${rt}`));
      stagesHost.appendChild(box);
    }

    const weaks = (data.weak_spots || []).filter((w) => w.attempts > 0).slice(0, 8);
    if (!weaks.length) {
      weaksHost.appendChild(el('span', 'adm-sub', 'No attempted facts recorded yet.'));
    } else {
      for (const w of weaks) {
        const rt = w.rt_ema_ms ? ` · ${(w.rt_ema_ms / 1000).toFixed(1)}s` : '';
        weaksHost.appendChild(el('span', 'adm-badge mono', `${w.a}×${w.b}=${w.answer} (${w.mastery_pct}%${rt})`));
      }
    }

    renderTimesHeatmap(data);
  }

  async function selectUser(uid) {
    activeUserId = uid;
    $('adm-user-select').value = String(uid);
    document.querySelectorAll('.adm-user-chip').forEach((c) => {
      c.classList.toggle('is-active', Number(c.dataset.uid) === uid);
    });
    $('adm-user-heading').textContent = `Loading user #${uid}…`;
    const [res, timesRes] = await Promise.all([
      fetch(`/api/admin/users/${uid}/overview`, { credentials: 'include' }),
      fetch(`/api/admin/times/${uid}`, { credentials: 'include' }).catch(() => null),
    ]);
    if (res.status === 401 || res.status === 403) {
      showLocked('Your session is not authorized as an administrator.');
      return;
    }
    const data = await res.json();
    if (data && data.ok && data.overview) {
      renderOverview(data.overview);
    }
    if (timesRes && timesRes.ok) {
      const tData = await timesRes.json().catch(() => null);
      if (tData && tData.ok) {
        lastTimesData = tData;
        renderTimesBayes(tData);
      } else {
        renderTimesBayes(null);
      }
    } else {
      renderTimesBayes(null);
    }
  }

  function renderUserList() {
    const q = ($('adm-user-search').value || '').trim().toLowerCase();
    filteredUsers = q
      ? users.filter((u) => u.username.toLowerCase().includes(q) || String(u.user_id).includes(q))
      : users;

    $('adm-user-count').textContent = `${filteredUsers.length} user${filteredUsers.length === 1 ? '' : 's'}`;
    const sel = $('adm-user-select');
    sel.replaceChildren();
    const roster = $('adm-roster');
    roster.replaceChildren();

    for (const u of filteredUsers) {
      const opt = el('option', '', `${u.username} (#${u.user_id}) — ${u.completed_count}/14 done · ${u.sessions_7d} runs/7d`);
      opt.value = String(u.user_id);
      sel.appendChild(opt);

      const chip = el('button', 'adm-user-chip' + (u.user_id === activeUserId ? ' is-active' : ''));
      chip.type = 'button';
      chip.dataset.uid = String(u.user_id);
      chip.append(
        el('strong', '', `${u.username} (#${u.user_id})`),
        el('span', 'mono', `🏆${u.completed_count}/14 · 📡${u.morse_mastered}/26 · 🧠${u.cross_mult}×`),
        el('span', 'mono', `7d:${u.sessions_7d} · 30d:${u.sessions_30d} · ${fmtAgo(u.last_active_at)}`),
      );
      chip.addEventListener('click', () => selectUser(u.user_id));
      roster.appendChild(chip);
    }
    if (activeUserId) sel.value = String(activeUserId);
  }

  async function loadUsers() {
    try {
      const res = await fetch('/api/admin/users', { credentials: 'include' });
      if (res.status === 401) {
        showLocked('Please sign in with an administrator account to access user skill trees & Bayesian telemetry.');
        return;
      }
      if (res.status === 403) {
        showLocked('Access denied (403): Your account does not have administrator privileges.');
        return;
      }
      const data = await res.json();
      if (!data || !data.ok) {
        showLocked('Could not load admin user directory.');
        return;
      }
      users = data.users || [];
      $('adm-locked').hidden = true;
      $('adm-workspace').hidden = false;
      $('adm-refresh').hidden = false;
      $('adm-status').textContent = `Signed in as admin: ${data.admin} · ${users.length} users tracked`;
      renderUserList();
      if (users.length > 0) {
        const keep = users.find((u) => u.user_id === activeUserId) ? activeUserId : users[0].user_id;
        await selectUser(keep);
      } else {
        $('adm-user-heading').textContent = 'No player activity recorded yet.';
      }
    } catch {
      showLocked('Admin server API unreachable. Start bits_crush_srv and sign in as admin.');
    }
  }

  // Pan & zoom for skill tree SVG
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
    renderSkillTree();
  });
  $('sk-sheet-close').addEventListener('click', () => { $('sk-sheet').hidden = true; });
  $('sk-sheet').addEventListener('click', (e) => { if (e.target === $('sk-sheet')) $('sk-sheet').hidden = true; });

  $('adm-user-search').addEventListener('input', renderUserList);
  $('adm-user-select').addEventListener('change', (e) => {
    const uid = Number(e.target.value);
    if (uid > 0) selectUser(uid);
  });
  $('adm-times-tab-12').addEventListener('click', () => {
    timesGridSize = 12;
    $('adm-times-tab-12').classList.add('is-on');
    $('adm-times-tab-20').classList.remove('is-on');
    renderTimesHeatmap(lastTimesData);
  });
  $('adm-times-tab-20').addEventListener('click', () => {
    timesGridSize = 20;
    $('adm-times-tab-20').classList.add('is-on');
    $('adm-times-tab-12').classList.remove('is-on');
    renderTimesHeatmap(lastTimesData);
  });
  $('adm-refresh').addEventListener('click', loadUsers);

  await loadUsers();
}

boot();
