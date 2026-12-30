// BURNOUT Live Leaderboard & Historical Climb Tracker
const $ = (id) => document.getElementById(id);

const DEFAULT_BOARDS = [
  { key: 'bits_crush|sky_strike', label: '✈️ Sky Strike',         href: 'bits_crush.html' },
  { key: 'bits_crush|classic',    label: '💎 Bits Crush Classic', href: 'bits_crush.html' },
  { key: 'bits_crush|morse_rx',   label: '📻 Morse RX',           href: 'bits_crush.html' },
  { key: 'bits_crush|morse_tx',   label: '📡 Morse TX',           href: 'bits_crush.html' },
  { key: 'bits_crush|pangram',    label: '🦊 Quick Fox CW',       href: 'bits_crush.html' },
  { key: 'bits_crush|shift',      label: '⚙️ Shift Crush',        href: 'bits_crush.html' },
  { key: 'bits_crush|echo_cw',    label: '🔊 Echo CW',            href: 'bits_crush.html' },
  { key: 'bits_blitz|blitz',      label: '⚡ Bits Blitz',         href: 'bits.html' },
  { key: 'times_blitz|blitz',     label: '✖ Times Blitz',         href: 'times.html' },
  { key: 'times_blitz|rush',      label: '⏱ Times 60s Rush',      href: 'times.html' },
  { key: 'abacus_jusan|blitz',    label: '🧮 Jusan Abacus',       href: 'abacus.html' },
  { key: 'abacus_jusan|anzan',    label: '⚡ Flash Anzan',        href: 'abacus.html' },
  { key: 'bubble_crush|stages',   label: '🫧 Bubble Crush',       href: 'bubbles.html' },
  { key: 'chains|stages',         label: '🔗 Chains',             href: 'chains.html' },
  { key: 'bridge|puzzles',        label: '🌉 Bridge',             href: 'bridge.html' },
  { key: 'bit_puzzle|stages',     label: '🧩 Bit Puzzle',         href: 'bit-puzzle.html' },
  { key: 'refresh|memtree',       label: '🔋 Refresh Campaign',   href: 'refresh.html' },
  { key: 'burnout|campaign',      label: '🗺 BURNOUT Campaign',   href: 'index.html' },
  { key: 'systems_c|nodes',       label: '⚙️ Systems C11',        href: 'systems_c.html' },
  { key: 'precalc|mastery',       label: '📐 Pre-Calculus',       href: 'precalc.html' },
];

const BOARD_LABELS = Object.fromEntries(DEFAULT_BOARDS.map((b) => [b.key, b.label]));
const BOARD_HREFS = Object.fromEntries(DEFAULT_BOARDS.map((b) => [b.key, b.href]));

const PALETTE = ['#38bdf8', '#facc15', '#4ade80', '#f472b6', '#fb923c', '#c084fc', '#2dd4bf', '#f87171'];

let latestData = null;
let selectedBoardKey = 'bits_crush|sky_strike';
let refreshTimer = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString();
}

function fmtAgo(unixSec) {
  if (!unixSec) return '—';
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function boardLabel(gid, bkey) {
  const k = `${gid}|${bkey}`;
  if (BOARD_LABELS[k]) return BOARD_LABELS[k];
  return `${gid.replace(/_/g, ' ')} · ${bkey.replace(/_/g, ' ')}`;
}

function getAllBoards(data) {
  const byKey = new Map();
  for (const def of DEFAULT_BOARDS) {
    const [gid, bkey] = def.key.split('|');
    byKey.set(def.key, { key: def.key, gid, bkey, label: def.label, href: def.href, entries: [] });
  }
  const games = (data && data.games) || {};
  for (const [gid, boards] of Object.entries(games)) {
    for (const [bkey, entries] of Object.entries(boards || {})) {
      const k = `${gid}|${bkey}`;
      if (byKey.has(k)) {
        byKey.get(k).entries = entries || [];
      } else {
        byKey.set(k, { key: k, gid, bkey, label: boardLabel(gid, bkey), href: 'games.html', entries: entries || [] });
      }
    }
  }
  return [...byKey.values()];
}

function renderTabs(boards) {
  const wrap = $('lb-board-tabs');
  if (!wrap) return;
  if (boards.length === 0) {
    wrap.innerHTML = '';
    return;
  }
  if (!boards.some((b) => b.key === selectedBoardKey)) {
    selectedBoardKey = boards[0].key;
  }
  wrap.innerHTML = boards.map((b) => (
    `<button type="button" class="lb-tab${b.key === selectedBoardKey ? ' is-active' : ''}" data-board="${esc(b.key)}">${esc(b.label)} (${b.entries.length})</button>`
  )).join('');
  wrap.querySelectorAll('.lb-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedBoardKey = btn.dataset.board;
      renderAll();
    });
  });
}

function renderBoardTable(boards) {
  const body = $('lb-board-body');
  const title = $('lb-board-title');
  const board = boards.find((b) => b.key === selectedBoardKey);
  if (!board || board.entries.length === 0) {
    if (title) title.textContent = board ? `${board.label} Rankings` : 'Rankings';
    const playHref = (board && board.href) || 'games.html';
    if (body) {
      body.innerHTML = `<tr><td colspan="7" class="lb-empty">No scores recorded on this board yet — <a class="lb-btn" href="${esc(playHref)}">Play now →</a></td></tr>`;
    }
    return;
  }
  if (title) title.textContent = `${board.label} Rankings`;
  body.innerHTML = board.entries.map((e) => {
    const medal = e.rank === 1 ? '🥇 1' : e.rank === 2 ? '🥈 2' : e.rank === 3 ? '🥉 3' : String(e.rank);
    const rankCls = e.rank <= 3 ? `lb-rank-${e.rank}` : '';
    let climbHtml = '<span class="lb-badge lb-flat">—</span>';
    if (e.prev_rank === 0) {
      climbHtml = '<span class="lb-badge lb-new">★ NEW</span>';
    } else if (e.rank_delta > 0) {
      climbHtml = `<span class="lb-badge lb-up">▲ +${e.rank_delta}</span>`;
    } else if (e.rank_delta < 0) {
      climbHtml = `<span class="lb-badge lb-down">▼ ${e.rank_delta}</span>`;
    }
    const pbHtml = e.pb_gain > 0
      ? `<span class="lb-badge lb-pb">+${fmtNum(e.pb_gain)}</span>`
      : '<span class="lb-meta">—</span>';
    const verHtml = e.verified ? ' ✅' : '';
    return `<tr>
      <td class="${rankCls}">${medal}</td>
      <td><strong>${esc(e.username)}</strong>${verHtml}</td>
      <td>${climbHtml}</td>
      <td class="num"><strong>${fmtNum(e.best_score)}</strong></td>
      <td class="num">${pbHtml}</td>
      <td class="num">${fmtNum(e.runs)}</td>
      <td class="lb-meta">${fmtAgo(e.last_at)}</td>
    </tr>`;
  }).join('');
}

function renderClimbChart(data) {
  const canvas = $('lb-climb-canvas');
  const legend = $('lb-chart-legend');
  if (!canvas || !data) return;
  const [gid, bkey] = selectedBoardKey.split('|');
  const pts = (data.history || []).filter((p) => p.game_id === gid && p.board_key === bkey);

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(320, Math.floor(rect.width || 860));
  const h = 260;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  if (pts.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Play a few runs to see personal-best climb trajectories here.', w / 2, h / 2);
    if (legend) legend.innerHTML = '';
    return;
  }

  // Group PB climb points per player
  const byUser = new Map();
  let minT = Infinity;
  let maxT = -Infinity;
  let maxScore = 100;
  for (const p of pts) {
    if (!byUser.has(p.username)) byUser.set(p.username, []);
    byUser.get(p.username).push(p);
    if (p.created_at < minT) minT = p.created_at;
    if (p.created_at > maxT) maxT = p.created_at;
    if (p.score > maxScore) maxScore = p.score;
  }
  if (minT === maxT) {
    minT -= 60;
    maxT += 60;
  }
  const padL = 62;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xFor = (t) => padL + ((t - minT) / (maxT - minT)) * plotW;
  const yFor = (s) => padT + plotH - (s / (maxScore * 1.08)) * plotH;

  // Horizontal grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = Math.round((maxScore * 1.08 * i) / 4);
    const y = yFor(val);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(fmtNum(val), padL - 8, y + 4);
  }

  // Time labels
  ctx.textAlign = 'left';
  ctx.fillText(fmtAgo(minT), padL, h - 8);
  ctx.textAlign = 'right';
  ctx.fillText(fmtAgo(maxT), w - padR, h - 8);

  // Draw step/climb lines per player
  const users = [...byUser.keys()];
  const legendItems = [];
  users.forEach((uname, idx) => {
    const col = PALETTE[idx % PALETTE.length];
    const series = byUser.get(uname);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    series.forEach((p, i) => {
      const x = xFor(p.created_at);
      const y = yFor(p.score);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    // Extend flat line to latest timestamp so current standing is clear
    const last = series[series.length - 1];
    ctx.lineTo(xFor(maxT), yFor(last.score));
    ctx.stroke();

    // Dots on each PB jump
    ctx.fillStyle = col;
    for (const p of series) {
      ctx.beginPath();
      ctx.arc(xFor(p.created_at), yFor(p.score), 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    legendItems.push(
      `<span class="lb-legend-item"><span class="lb-legend-swatch" style="background:${col}"></span>${esc(uname)} (${fmtNum(last.score)})</span>`
    );
  });

  if (legend) {
    // Avoid inline style attribute under strict style-src 'self' by using text dot or data class?
    // Wait: style-src 'self' blocks style="..."! Let's render clean plain legend without inline style!
    legend.innerHTML = users.map((uname, idx) => {
      const last = byUser.get(uname)[byUser.get(uname).length - 1];
      return `<span class="lb-legend-item lb-c-${idx % PALETTE.length}">● ${esc(uname)} (${fmtNum(last.score)})</span>`;
    }).join('');
  }
}

function renderRecentFeed(data) {
  const ul = $('lb-recent-feed');
  if (!ul) return;
  const runs = (data && data.recent_runs) || [];
  if (runs.length === 0) {
    ul.innerHTML = '<li class="lb-empty">No recent runs yet.</li>';
    return;
  }
  ul.innerHTML = runs.map((r) => {
    const pbTag = r.is_pb
      ? ` <span class="lb-badge lb-pb">🔥 PB${r.pb_gain > 0 ? ' +' + fmtNum(r.pb_gain) : ''}</span>`
      : '';
    return `<li>
      <div class="lb-feed-left">
        <div><strong>${esc(r.username)}</strong>${pbTag}</div>
        <span class="lb-feed-sub">${esc(boardLabel(r.game_id, r.board_key))} · ${fmtAgo(r.created_at)}</span>
      </div>
      <div class="lb-feed-right">${fmtNum(r.score)}</div>
    </li>`;
  }).join('');
}

function renderPlayers(data) {
  const body = $('lb-players-body');
  if (!body) return;
  const players = (data && data.players) || [];
  if (players.length === 0) {
    body.innerHTML = '<tr><td colspan="5" class="lb-empty">No players yet.</td></tr>';
    return;
  }
  body.innerHTML = players.map((p) => `<tr>
    <td><strong>${esc(p.username)}</strong></td>
    <td class="num">${fmtNum(p.top_score)}</td>
    <td class="num">${fmtNum(p.coins)}</td>
    <td class="num">${p.passives_count}/8</td>
    <td class="num">${fmtNum(p.crates_opened)}</td>
  </tr>`).join('');
}

function renderAll() {
  if (!latestData) return;
  const boards = getAllBoards(latestData);
  renderTabs(boards);
  renderBoardTable(boards);
  renderClimbChart(latestData);
  renderRecentFeed(latestData);
  renderPlayers(latestData);
}

async function fetchOverview() {
  const status = $('lb-status');
  try {
    const res = await fetch('/api/leaderboard/overview', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    latestData = await res.json();
    if (status) {
      const t = new Date().toLocaleTimeString();
      status.textContent = `Updated ${t} · ${(latestData.players || []).length} players · auto-refreshing every 15s`;
    }
    renderAll();
  } catch (err) {
    if (status) status.textContent = `Could not load leaderboard (${err.message})`;
  }
}

window.addEventListener('resize', () => {
  if (latestData) renderClimbChart(latestData);
});

const refreshBtn = $('lb-refresh-btn');
if (refreshBtn) refreshBtn.addEventListener('click', fetchOverview);

fetchOverview();
refreshTimer = setInterval(fetchOverview, 15000);
