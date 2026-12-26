// BURNOUT: All Games Hub Controller — Grouped Launcher, Shared Bytes, Robot Calm & Mastery Map.
// Strict CSP compliant (zero innerHTML, zero outerHTML, zero inline style mutations).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

import { initPersistentStorage, resetAllBurnoutProgress } from './storage.js?v=20261217.121';
import {
  GAME_CATALOG, LEARNING_DOMAINS,
  getSharedBytes, getPendingBytes, getCalmStatus, getMasterySummary,
} from './hub_economy.js?v=20261226.302';
import {
  GAME_ENDPOINTS, getGameCompletion, getCrossGameDifficulty, pullServerBayesWeights,
} from './bayes_engine.js?v=20261226.302';

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const DOMAIN_SHORT = new Map(LEARNING_DOMAINS.map((d) => [d.id, `${d.icon} ${d.name.split(' ')[0]}`]));

const GROUPS = [
  {
    id: 'campaign',
    title: 'Core Campaigns & Hardware Puzzles',
    badgeClass: 'gh-badge-bytes',
    badgeText: '+Shared Bytes · +Mastery',
    sub: 'Substantive RV32I, ARM64, pointer, SIMD, and pipeline puzzles that directly fund your Shared Bytes vault in Refresh.',
  },
  {
    id: 'arcade',
    title: 'Arcade, Bit-Bashing & Calm Games',
    badgeClass: 'gh-badge-calm',
    badgeText: '😌 Robot Calm · +Mastery',
    sub: 'Basic bit-bashing & arcade drills add Robot Calm (cooling Refresh Drone Thermal Stress) and map full learning Mastery. Bits Blitz RV32I / Col modes also earn Shared Bytes!',
  },
  {
    id: 'ports',
    title: 'Native & Console Ports (BPN1 Binary Net)',
    badgeClass: 'gh-badge-meta',
    badgeText: 'UDP · WASM · Shared Header',
    sub: 'Standalone native ports sharing core/bpn_proto.h so R36S over Wi-Fi, browser WASM, and Go server all speak one packed binary frame.',
  },
  {
    id: 'micro',
    title: 'In-Game Micro-Drills',
    badgeClass: 'gh-badge-hybrid',
    badgeText: 'Basic: Calm · Hardware: +Bytes',
    sub: '1-click deep links straight into every embedded mini-game inside the main workbench (Odometer, Shifting, F·D·E, lw/sw Shelf, 32-Bit Word Builder).',
  },
];

let activeFilter = 'all';

function badgeClassForReward(kind) {
  if (kind === 'bytes') return 'gh-badge gh-badge-bytes';
  if (kind === 'calm') return 'gh-badge gh-badge-calm';
  if (kind === 'hybrid') return 'gh-badge gh-badge-hybrid';
  return 'gh-badge gh-badge-meta';
}

function renderKpis(mastery) {
  const totalBytes = getSharedBytes();
  const pendingBytes = getPendingBytes();
  const calm = getCalmStatus();

  $('gh-bytes-val').textContent = `${totalBytes} B`;
  const pendEl = $('gh-bytes-pending');
  if (pendingBytes > 0) {
    pendEl.hidden = false;
    pendEl.textContent = `+${pendingBytes} B waiting for Refresh`;
  } else {
    pendEl.hidden = true;
  }

  $('gh-calm-val').textContent = calm.pending > 0 ? `😌 +${calm.pending} ready` : `😌 ${calm.total} total`;
  const stressEl = $('gh-stress-pill');
  if (calm.lastDroneStress != null) {
    stressEl.textContent = `Drone Stress ${calm.lastDroneStress}%`;
  } else {
    stressEl.textContent = 'Drone Calm';
  }
  $('gh-calm-sub').textContent = calm.pending > 0
    ? `Open Refresh to apply −${calm.pending}% thermal stress (${calm.total} lifetime Calm).`
    : `Basic arcade & bit-bashing drills cool the Refresh drone (${calm.total} lifetime Calm).`;

  $('gh-mastery-val').textContent = `${mastery.overallPct}%`;
  $('gh-mastery-prog').value = mastery.overallPct;
  $('gh-reg-pill').textContent = `${mastery.regSummary.masteredCount}/${mastery.regSummary.totalRegs} regs`;
  $('gh-mastery-sub').textContent = `${mastery.totalXp} XP across 8 domains · ${mastery.regSummary.totalOps} tracked RV32I ops.`;

  const bb = mastery.bitBash || {};
  $('gh-bits-val').textContent = `${bb.pops || 0} pops · ${bb.flips || 0} flips`;
  const weights = $('gh-bit-weights');
  weights.replaceChildren();
  const mask = (bb.bitMaskSeen | 0) & 0xff;
  for (let b = 7; b >= 0; b--) {
    const practiced = ((mask >> b) & 1) === 1;
    const cell = h('span', 'gh-bit-cell' + (practiced ? ' is-on' : ''), String(1 << b));
    cell.title = `Bit ${b} (value ${1 << b}): ${practiced ? 'practiced' : 'not flipped yet'}`;
    weights.append(cell);
  }
  $('gh-bits-sub').textContent = `Hex: ${bb.hexPops || 0} · Clean: ${bb.cleanPops || 0} · RV32I/Col ops: ${(bb.rvOps || 0) + (bb.colOps || 0)}`;
}

function renderGameGroups(mastery) {
  const host = $('gh-groups');
  host.replaceChildren();

  const showMasteryOnly = activeFilter === 'mastery';
  host.hidden = showMasteryOnly;
  $('gh-mastery-sec').hidden = activeFilter !== 'all' && activeFilter !== 'mastery';
  if (showMasteryOnly) return;

  for (const grp of GROUPS) {
    if (activeFilter !== 'all' && activeFilter !== grp.id) continue;
    const games = GAME_CATALOG.filter((g) => g.group === grp.id);
    const sec = h('section', 'gh-panel');
    sec.setAttribute('aria-label', grp.title);

    const head = h('div', 'gh-panel-head');
    const titleBox = h('div');
    titleBox.append(h('h2', '', grp.title), h('p', 'gh-panel-sub', grp.sub));
    head.append(titleBox, h('span', `gh-badge ${grp.badgeClass}`, grp.badgeText));
    sec.append(head);

    const grid = h('div', 'gh-card-grid');
    for (const game of games) {
      const stats = (mastery.games && mastery.games[game.id]) || {};
      const card = h('article', 'gh-card');

      const top = h('div', 'gh-card-top');
      top.append(
        h('h3', 'gh-card-title', game.title),
        h('div', 'gh-tags', ''),
      );
      const rewardRow = top.lastElementChild;
      rewardRow.append(h('span', badgeClassForReward(game.rewardKind), game.rewardLabel));
      const comp = getGameCompletion(game.id);
      const ep = GAME_ENDPOINTS[game.id];
      const diff = getCrossGameDifficulty(game.id);
      if (comp && comp.status === 'completed') {
        const doneBadge = h('span', 'gh-badge gh-badge-bytes mono', `🏆 COMPLETED · ${comp.code}`);
        doneBadge.title = `Unique completion unlock code for ${game.title}`;
        rewardRow.append(doneBadge);
      } else if (ep) {
        const prBadge = h('span', 'gh-badge mono', `🧠 ${diff.speedMult}× ${diff.tierLabel}`);
        prBadge.title = `Endpoint: ${ep.endpointDesc}`;
        rewardRow.append(prBadge);
      }
      top.append(h('p', 'gh-card-desc', game.desc));

      const domTags = h('div', 'gh-tags');
      for (const dId of game.domains) {
        domTags.append(h('span', 'gh-tag mono', DOMAIN_SHORT.get(dId) || dId));
      }
      top.append(domTags);

      const foot = h('div', 'gh-card-foot');
      const parts = [];
      if (stats.bytesEarned) parts.push(`+${stats.bytesEarned} B`);
      if (stats.calmAdded) parts.push(`😌+${stats.calmAdded}`);
      if (stats.xpEarned) parts.push(`${stats.xpEarned} XP`);
      if (stats.clears) parts.push(`${stats.clears} clears`);
      const statTxt = parts.length ? parts.join(' · ') : 'Ready to play';
      const playLink = h('a', 'gh-play-btn', 'Play →');
      playLink.href = game.href;
      foot.append(h('span', 'gh-card-stats mono', statTxt), playLink);

      card.append(top, foot);
      grid.append(card);
    }

    sec.append(grid);
    host.append(sec);
  }
}

function renderMasteryDomains(mastery) {
  const grid = $('gh-domain-grid');
  grid.replaceChildren();
  for (const dom of mastery.domains) {
    const card = h('article', 'gh-dom');

    const head = h('div', 'gh-dom-head');
    const title = h('div', 'gh-dom-title');
    title.append(h('span', 'gh-dom-ic mono', dom.icon), h('span', '', dom.name));
    head.append(title, h('span', 'gh-badge mono', `${dom.rank} · ${dom.pct}%`));
    card.append(head);

    card.append(h('p', 'gh-dom-desc', dom.desc));

    const prog = h('progress', 'gh-prog');
    prog.max = 100;
    prog.value = dom.pct;
    prog.setAttribute('aria-label', `${dom.name} mastery ${dom.pct}%`);
    card.append(prog);

    const meta = h('div', 'gh-dom-meta mono');
    meta.append(
      h('span', '', `${dom.xp} / ${dom.masterXp} XP`),
      h('span', '', `${dom.actions} reps`),
    );
    card.append(meta);

    if (dom.subskills.length) {
      const skTags = h('div', 'gh-tags');
      for (const sk of dom.subskills) {
        skTags.append(h('span', 'gh-tag mono', `${sk.id} ×${sk.count}`));
      }
      card.append(skTags);
    }

    if (dom.sources.length) {
      const srcTags = h('div', 'gh-tags');
      for (const src of dom.sources) {
        srcTags.append(h('span', 'gh-badge mono', `${src.title} +${src.xp} XP`));
      }
      card.append(srcTags);
    }

    grid.append(card);
  }
}

function renderActivityLog(mastery) {
  const list = $('gh-log');
  list.replaceChildren();
  const items = (mastery.recentLog || []).slice(0, 10);
  if (!items.length) {
    list.append(h('li', 'gh-log-empty', 'Play any game — including Bits Blitz bit-bashing — to populate your unified Bytes, Calm, and Mastery ledger.'));
    return;
  }
  for (const item of items) {
    const li = h('li', 'gh-log-item');
    const left = h('span', '', item.label || `${item.gameId}: +${item.amount}`);
    const badgeCls = item.kind === 'bytes' ? 'gh-badge gh-badge-bytes mono'
      : item.kind === 'calm' ? 'gh-badge gh-badge-calm mono'
        : 'gh-badge mono';
    const tagTxt = item.kind === 'bytes' ? `+${item.amount} B`
      : item.kind === 'calm' ? `😌 +${item.amount}`
        : `+${item.amount} XP`;
    li.append(left, h('span', badgeCls, tagTxt));
    list.append(li);
  }
}

function syncFilterCounts() {
  const counts = { all: GAME_CATALOG.length };
  for (const g of GAME_CATALOG) counts[g.group] = (counts[g.group] || 0) + 1;
  for (const btn of document.querySelectorAll('#gh-filters .gh-tab')) {
    const f = btn.dataset.filter;
    if (f === 'all') btn.textContent = `All Games (${counts.all || 0})`;
    else if (f === 'campaign') btn.textContent = `Core & Bytes (${counts.campaign || 0})`;
    else if (f === 'arcade') btn.textContent = `Arcade & CW (${counts.arcade || 0})`;
    else if (f === 'ports') btn.textContent = `Native Ports (${counts.ports || 0})`;
    else if (f === 'micro') btn.textContent = `Micro-Drills (${counts.micro || 0})`;
  }
}

function renderAll() {
  syncFilterCounts();
  const mastery = getMasterySummary();
  renderKpis(mastery);
  renderGameGroups(mastery);
  renderMasteryDomains(mastery);
  renderActivityLog(mastery);
}

async function boot() {
  await initPersistentStorage();

  $('gh-reset-btn')?.addEventListener('click', async () => {
    if (!confirm('Delete ALL saved BURNOUT progress across every game (Campaign, Refresh, Shared Bytes, Robot Calm, Mastery, Bits Blitz, Bubble Crush, Bit Puzzle, Chains, Bridge)? This cannot be undone.')) return;
    await resetAllBurnoutProgress();
    location.reload();
  });

  for (const btn of document.querySelectorAll('#gh-filters .gh-tab')) {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.filter || 'all';
      for (const b of document.querySelectorAll('#gh-filters .gh-tab')) {
        b.classList.toggle('is-on', b === btn);
      }
      renderAll();
    });
  }

  window.addEventListener('burnout:hub-update', renderAll);
  window.addEventListener('storage', renderAll);
  window.addEventListener('focus', renderAll);
  renderAll();
}

boot();
