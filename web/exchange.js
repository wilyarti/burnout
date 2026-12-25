/* BURNOUT: Wi-Fi Minutes Exchange UI (strict CSP, zero inline styles) */

const els = {
  ratePill: document.getElementById('ex-rate-pill'),
  rateDetail: document.getElementById('ex-rate-detail'),
  loginCard: document.getElementById('ex-login-card'),
  authedView: document.getElementById('ex-authed-view'),
  coins: document.getElementById('ex-coins'),
  userLbl: document.getElementById('ex-user-lbl'),
  totalMins: document.getElementById('ex-total-mins'),
  todayMins: document.getElementById('ex-today-mins'),
  dailyProg: document.getElementById('ex-daily-prog'),
  banner: document.getElementById('ex-banner'),
  packages: document.getElementById('ex-packages'),
  historyBody: document.getElementById('ex-history-body'),
  refreshBtn: document.getElementById('ex-refresh-btn'),
};

let currentState = null;
let busy = false;

function fmtNum(n) {
  return Number(n || 0).toLocaleString();
}

function fmtTime(unixSec) {
  if (!unixSec) return '';
  const d = new Date(unixSec * 1000);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function showBanner(msg, isError) {
  if (!els.banner) return;
  if (!msg) {
    els.banner.hidden = true;
    els.banner.textContent = '';
    els.banner.className = 'ex-banner';
    return;
  }
  els.banner.hidden = false;
  els.banner.textContent = msg;
  els.banner.className = 'ex-banner ' + (isError ? 'is-err' : 'is-ok');
}

function render(data) {
  currentState = data;
  const cfg = data.config || {
    coins_per_block: 500,
    minutes_per_block: 15,
    daily_max_minutes: 60,
    max_blocks_per_purchase: 4,
  };

  const rateText = `${fmtNum(cfg.coins_per_block)} coins = ${cfg.minutes_per_block} min`;
  if (els.ratePill) els.ratePill.textContent = rateText;
  if (els.rateDetail) {
    const capText = cfg.daily_max_minutes > 0
      ? ` · Daily cap ${cfg.daily_max_minutes} min`
      : ' · No daily cap';
    els.rateDetail.textContent = rateText + capText;
  }

  if (!data.authenticated) {
    if (els.loginCard) els.loginCard.hidden = false;
    if (els.authedView) els.authedView.hidden = true;
    return;
  }

  if (els.loginCard) els.loginCard.hidden = true;
  if (els.authedView) els.authedView.hidden = false;

  const coins = Number(data.coins || 0);
  const totalMins = Number(data.total_minutes || 0);
  const todayMins = Number(data.today_minutes || 0);
  const dailyMax = Number(cfg.daily_max_minutes || 0);

  if (els.coins) els.coins.textContent = `🪙 ${fmtNum(coins)}`;
  if (els.userLbl && data.user) {
    els.userLbl.textContent = `Signed in as ${data.user.username}`;
  }
  if (els.totalMins) els.totalMins.textContent = `${fmtNum(totalMins)} min`;

  if (els.todayMins) {
    els.todayMins.textContent = dailyMax > 0
      ? `${fmtNum(todayMins)} / ${fmtNum(dailyMax)} min`
      : `${fmtNum(todayMins)} min today`;
  }
  if (els.dailyProg) {
    if (dailyMax > 0) {
      els.dailyProg.hidden = false;
      els.dailyProg.max = dailyMax;
      els.dailyProg.value = Math.min(todayMins, dailyMax);
    } else {
      els.dailyProg.hidden = true;
    }
  }

  renderPackages(coins, todayMins, cfg);
  renderHistory(data.recent_purchases || []);
}

function renderPackages(coins, todayMins, cfg) {
  if (!els.packages) return;
  els.packages.replaceChildren();

  const maxBlocks = Math.max(1, Math.min(Number(cfg.max_blocks_per_purchase || 4), 6));
  const dailyMax = Number(cfg.daily_max_minutes || 0);

  for (let b = 1; b <= maxBlocks; b++) {
    const mins = b * Number(cfg.minutes_per_block || 15);
    const cost = b * Number(cfg.coins_per_block || 500);
    const overCap = dailyMax > 0 && (todayMins + mins > dailyMax);
    const shortCoins = coins < cost;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ex-pack';
    btn.disabled = busy || overCap || shortCoins;

    const minsEl = document.createElement('span');
    minsEl.className = 'ex-pack-mins';
    minsEl.textContent = `+${mins} min`;

    const costEl = document.createElement('span');
    costEl.className = 'ex-pack-cost';
    costEl.textContent = `🪙 ${fmtNum(cost)} coins`;

    const noteEl = document.createElement('span');
    noteEl.className = 'ex-pack-note';
    if (overCap) {
      noteEl.textContent = 'Exceeds today’s cap';
    } else if (shortCoins) {
      noteEl.textContent = `Need ${fmtNum(cost - coins)} more coins`;
    } else {
      noteEl.textContent = 'Instant counter update';
    }

    btn.append(minsEl, costEl, noteEl);
    btn.addEventListener('click', () => buyBlocks(b, mins, cost));
    els.packages.appendChild(btn);
  }
}

function renderHistory(rows) {
  if (!els.historyBody) return;
  els.historyBody.replaceChildren();
  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 3;
    td.className = 'ex-empty';
    td.textContent = 'No Wi-Fi purchases yet.';
    tr.appendChild(td);
    els.historyBody.appendChild(tr);
    return;
  }
  for (const r of rows) {
    const tr = document.createElement('tr');
    const tdTime = document.createElement('td');
    tdTime.textContent = fmtTime(r.created_at);
    const tdMins = document.createElement('td');
    tdMins.className = 'num ex-cyan';
    tdMins.textContent = `+${fmtNum(r.minutes_added)} min`;
    const tdCoins = document.createElement('td');
    tdCoins.className = 'num ex-gold';
    tdCoins.textContent = `-${fmtNum(r.coins_spent)}`;
    tr.append(tdTime, tdMins, tdCoins);
    els.historyBody.appendChild(tr);
  }
}

async function loadStatus() {
  try {
    const res = await fetch('/api/wifi/status', { credentials: 'include' });
    const data = await res.json();
    if (!res.ok) {
      showBanner(data.error || 'Could not load Wi-Fi exchange status.', true);
      return;
    }
    render(data);
  } catch {
    showBanner('Network error contacting server.', true);
  }
}

async function buyBlocks(blocks, mins, cost) {
  if (busy) return;
  busy = true;
  showBanner(`Purchasing +${mins} min for ${fmtNum(cost)} coins…`, false);
  if (currentState) render(currentState);

  try {
    const res = await fetch('/api/wifi/purchase', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blocks }),
    });
    const data = await res.json();
    busy = false;
    if (!res.ok) {
      showBanner(data.error || 'Purchase failed.', true);
      await loadStatus();
      return;
    }
    showBanner(
      `Added +${data.minutes_added} min (spent ${fmtNum(data.coins_spent)} coins). Router will sync within 30s!`,
      false,
    );
    render({
      ...currentState,
      authenticated: true,
      coins: data.coins,
      total_minutes: data.total_minutes,
      today_minutes: data.today_minutes,
      remaining_daily_minutes: data.remaining_daily_minutes,
      config: data.config,
      recent_purchases: data.recent_purchases || currentState?.recent_purchases || [],
    });
  } catch {
    busy = false;
    showBanner('Network error during purchase.', true);
    if (currentState) render(currentState);
  }
}

if (els.refreshBtn) {
  els.refreshBtn.addEventListener('click', () => {
    showBanner('', false);
    loadStatus();
  });
}

loadStatus();
