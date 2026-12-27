// BURNOUT: Full Runtime Telemetry, Interaction Hooks & Local AI/Llama Bridge.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Zero external dependencies, zero innerHTML, zero inline styles (strict CSP).

const TELEMETRY_KEY = 'burnout_telemetry_v1';
const AI_CFG_KEY = 'burnout_ai_cfg_v1';
const DEFAULT_MAX_EVENTS = 2000;

export const AI_PRESETS = [
  { id: 'llamacpp', label: 'llama.cpp', url: 'http://localhost:8080/v1/chat/completions', model: 'local' },
  { id: 'ollama',   label: 'Ollama',    url: 'http://localhost:11434/v1/chat/completions', model: 'llama3.2' },
  { id: 'lmstudio', label: 'LM Studio', url: 'http://localhost:1234/v1/chat/completions', model: 'local-model' },
];

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function isLocalUrl(raw) {
  try {
    const u = new URL(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]');
  } catch {
    return false;
  }
}

function normalizeChatUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return AI_PRESETS[0].url;
  try {
    const u = new URL(s);
    const p = u.pathname.replace(/\/+$/, '');
    if (!p || p === '') {
      u.pathname = '/v1/chat/completions';
    } else if (p === '/v1') {
      u.pathname = '/v1/chat/completions';
    }
    return u.toString();
  } catch {
    return s;
  }
}

function swapLoopback(raw) {
  try {
    const u = new URL(raw);
    if (u.hostname === 'localhost') u.hostname = '127.0.0.1';
    else if (u.hostname === '127.0.0.1') u.hostname = 'localhost';
    else return '';
    return u.toString();
  } catch {
    return '';
  }
}

function cleanLabel(el) {
  if (!el) return '';
  const aria = el.getAttribute?.('aria-label');
  if (aria) return aria.trim().slice(0, 64);
  const title = el.getAttribute?.('title');
  const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
  return (txt || title || el.id || el.tagName || '').slice(0, 64);
}

function closestPanelId(el) {
  const win = el?.closest?.('.rf-win, .rf-sheet, .rf-top-stack, .rf-dock, .rf-zoom-ctl');
  if (!win) return 'board';
  return win.id || win.className.split(/\s+/)[0] || 'ui';
}

export function createTelemetryRuntime({ page = 'refresh', maxEvents = DEFAULT_MAX_EVENTS } = {}) {
  const sessionId = 's_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  const startedAt = Date.now();
  const listeners = new Set();
  const stateProviders = new Map();

  let events = [];
  let seq = 0;
  let persistTimer = 0;
  let hiddenAt = 0;

  // Derived gameplay & UX friction metrics
  const metrics = {
    clicks: 0,
    rageClicks: 0,
    lockedOpClicks: 0,
    regionRuns: 0,
    regionClears: 0,
    overBudgetRuns: 0,
    exampleLoads: 0,
    courseOpens: 0,
    courseChecks: 0,
    coursePasses: 0,
    unlockBuys: 0,
    sandboxEdits: 0,
    errors: 0,
    idleMs: 0,
    panelOpens: {},
    regionStats: {}, // rid -> { visits, runs, overBudget, clears, dwellMs, lastEnter }
    activeRegion: null,
  };

  let lastClickKey = '';
  let lastClickTimes = [];

  try {
    const saved = JSON.parse(localStorage.getItem(TELEMETRY_KEY) || 'null');
    if (saved && Array.isArray(saved.events)) {
      events = saved.events.slice(-maxEvents);
      seq = Number(saved.seq || events.length);
    }
  } catch {}

  function schedulePersist() {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = 0;
      try {
        localStorage.setItem(TELEMETRY_KEY, JSON.stringify({
          seq,
          events: events.slice(-maxEvents),
        }));
      } catch {}
    }, 600);
  }

  function touchRegion(rid) {
    if (rid == null || Number.isNaN(Number(rid))) return null;
    const key = String(rid);
    if (!metrics.regionStats[key]) {
      metrics.regionStats[key] = { visits: 0, runs: 0, overBudget: 0, clears: 0, dwellMs: 0, lastEnter: 0 };
    }
    return metrics.regionStats[key];
  }

  function switchRegionDwell(nextRid, nowMs) {
    if (metrics.activeRegion !== null && metrics.activeRegion !== nextRid) {
      const prev = touchRegion(metrics.activeRegion);
      if (prev && prev.lastEnter > 0) {
        prev.dwellMs += Math.max(0, nowMs - prev.lastEnter);
        prev.lastEnter = 0;
      }
    }
    metrics.activeRegion = nextRid;
    const cur = touchRegion(nextRid);
    if (cur) {
      cur.visits++;
      cur.lastEnter = nowMs;
    }
  }

  function updateMetrics(ev) {
    const d = ev.data || {};
    switch (ev.kind) {
      case 'ui_click':
        metrics.clicks++;
        break;
      case 'ux_rage_click':
        metrics.rageClicks++;
        break;
      case 'panel_toggle':
        if (d.open && d.panel) {
          metrics.panelOpens[d.panel] = (metrics.panelOpens[d.panel] || 0) + 1;
        }
        break;
      case 'region_select':
        switchRegionDwell(d.rid, ev.t_ms);
        break;
      case 'region_op_locked_click':
        metrics.lockedOpClicks++;
        break;
      case 'region_example_load':
        metrics.exampleLoads++;
        break;
      case 'region_run': {
        metrics.regionRuns++;
        const rs = touchRegion(d.rid);
        if (rs) rs.runs++;
        if (d.outcome === 'over_budget') {
          metrics.overBudgetRuns++;
          if (rs) rs.overBudget++;
        } else if (d.outcome === 'ok' || d.outcome === 'par') {
          metrics.regionClears++;
          if (rs) rs.clears++;
        }
        break;
      }
      case 'unlock_buy':
        metrics.unlockBuys++;
        break;
      case 'course_open':
        metrics.courseOpens++;
        break;
      case 'course_check':
        metrics.courseChecks++;
        if (d.passed) metrics.coursePasses++;
        break;
      case 'sandbox_op_insert':
      case 'sandbox_op_edit':
      case 'sandbox_op_delete':
        metrics.sandboxEdits++;
        break;
      case 'runtime_error':
        metrics.errors++;
        break;
      case 'tab_return':
        metrics.idleMs += Number(d.awayMs || 0);
        break;
      default:
        break;
    }
  }

  function emit(kind, data = {}) {
    const now = Date.now();
    const ev = {
      seq: ++seq,
      t_ms: now - startedAt,
      ts: new Date(now).toISOString(),
      sid: sessionId,
      page,
      kind,
      data,
    };
    events.push(ev);
    if (events.length > maxEvents) events.splice(0, events.length - maxEvents);
    updateMetrics(ev);
    schedulePersist();
    for (const fn of listeners) {
      try { fn(ev); } catch {}
    }
    return ev;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function registerStateProvider(name, fn) {
    if (typeof fn === 'function') stateProviders.set(name, fn);
  }

  function computeFriction(runtimeState) {
    const flags = [];
    const mt = runtimeState.memtree;
    if (mt && mt.overStreak >= 2) {
      flags.push(`over_budget_streak:${mt.overStreak} on region ${mt.activeRegion}`);
    }
    if (metrics.lockedOpClicks >= 2) {
      flags.push(`locked_op_attempts:${metrics.lockedOpClicks}`);
    }
    if (metrics.rageClicks >= 1) {
      flags.push(`rage_clicks:${metrics.rageClicks}`);
    }
    if (metrics.errors >= 1) {
      flags.push(`runtime_errors:${metrics.errors}`);
    }
    if (mt && mt.activeRegion != null) {
      const rs = metrics.regionStats[String(mt.activeRegion)];
      if (rs && rs.runs >= 3 && rs.clears === 0) {
        flags.push(`repeated_fails_region_${mt.activeRegion}:${rs.runs}`);
      }
    }
    return flags;
  }

  function getSnapshot() {
    const nowMs = Date.now() - startedAt;
    const runtime = {};
    for (const [name, fn] of stateProviders.entries()) {
      try { runtime[name] = fn(); } catch (err) { runtime[name] = { error: String(err?.message || err) }; }
    }
    // Snapshot live dwell time for active region without mutating lastEnter
    const regionStatsSnap = {};
    for (const [k, rs] of Object.entries(metrics.regionStats)) {
      const extra = (metrics.activeRegion !== null && String(metrics.activeRegion) === k && rs.lastEnter > 0)
        ? Math.max(0, nowMs - rs.lastEnter)
        : 0;
      regionStatsSnap[k] = {
        visits: rs.visits,
        runs: rs.runs,
        overBudget: rs.overBudget,
        clears: rs.clears,
        dwellMs: rs.dwellMs + extra,
      };
    }
    const friction = computeFriction(runtime);
    return {
      session: {
        id: sessionId,
        page,
        uptimeMs: nowMs,
        viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 },
      },
      runtime,
      metrics: {
        clicks: metrics.clicks,
        rageClicks: metrics.rageClicks,
        lockedOpClicks: metrics.lockedOpClicks,
        regionRuns: metrics.regionRuns,
        regionClears: metrics.regionClears,
        overBudgetRuns: metrics.overBudgetRuns,
        exampleLoads: metrics.exampleLoads,
        courseOpens: metrics.courseOpens,
        courseChecks: metrics.courseChecks,
        coursePasses: metrics.coursePasses,
        unlockBuys: metrics.unlockBuys,
        sandboxEdits: metrics.sandboxEdits,
        errors: metrics.errors,
        idleMs: metrics.idleMs,
        panelOpens: { ...metrics.panelOpens },
        regionStats: regionStatsSnap,
        friction,
      },
    };
  }

  function getEvents(limit = 50) {
    return limit > 0 ? events.slice(-limit) : events.slice();
  }

  function exportBundle(maxEv = maxEvents) {
    const snap = getSnapshot();
    const evs = getEvents(maxEv);
    return {
      schema: 'burnout.telemetry.v1',
      exported_at: new Date().toISOString(),
      ...snap,
      events_total: seq,
      events_included: evs.length,
      events: evs,
    };
  }

  function clear() {
    events = [];
    metrics.clicks = 0;
    metrics.rageClicks = 0;
    metrics.lockedOpClicks = 0;
    metrics.regionRuns = 0;
    metrics.regionClears = 0;
    metrics.overBudgetRuns = 0;
    metrics.exampleLoads = 0;
    metrics.courseOpens = 0;
    metrics.courseChecks = 0;
    metrics.coursePasses = 0;
    metrics.unlockBuys = 0;
    metrics.sandboxEdits = 0;
    metrics.errors = 0;
    metrics.idleMs = 0;
    metrics.panelOpens = {};
    metrics.regionStats = {};
    try { localStorage.removeItem(TELEMETRY_KEY); } catch {}
    emit('telemetry_cleared', {});
  }

  let domInstalled = false;
  function installDomHooks(root = document) {
    if (domInstalled) return;
    domInstalled = true;

    root.addEventListener('click', (e) => {
      const target = e.target?.closest?.('button, a, summary, input, select, canvas, [role="button"]');
      if (!target) return;
      if (target.closest?.('#rf-win-ai')) return; // avoid self-noise from AI drawer clicks
      const id = target.id || '';
      const panel = closestPanelId(target);
      const label = cleanLabel(target);
      const now = Date.now();
      const key = `${panel}:${id || label}`;
      if (key === lastClickKey) {
        lastClickTimes = lastClickTimes.filter((t) => now - t < 1200);
        lastClickTimes.push(now);
      } else {
        lastClickKey = key;
        lastClickTimes = [now];
      }
      emit('ui_click', {
        id,
        tag: target.tagName.toLowerCase(),
        panel,
        label,
        x: Math.round(e.clientX),
        y: Math.round(e.clientY),
      });
      if (lastClickTimes.length === 3) {
        emit('ux_rage_click', { id, panel, label, count: lastClickTimes.length });
      }
    }, true);

    root.addEventListener('change', (e) => {
      const target = e.target;
      if (!target || target.type === 'file' || target.closest?.('#rf-win-ai')) return;
      const val = target.type === 'checkbox' ? !!target.checked : String(target.value || '').slice(0, 64);
      emit('ui_change', {
        id: target.id || '',
        panel: closestPanelId(target),
        val,
      });
    }, true);

    window.addEventListener('keydown', (e) => {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (['Enter', ' ', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        emit('ui_key', { key: e.key === ' ' ? 'Space' : e.key });
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        emit('tab_leave', {});
      } else if (hiddenAt) {
        const awayMs = Date.now() - hiddenAt;
        hiddenAt = 0;
        emit('tab_return', { awayMs });
      }
    });

    window.addEventListener('error', (e) => {
      emit('runtime_error', {
        msg: String(e.message || 'error').slice(0, 160),
        file: String(e.filename || '').split('/').pop(),
        line: e.lineno || 0,
      });
    });

    window.addEventListener('unhandledrejection', (e) => {
      emit('runtime_error', {
        msg: String(e.reason?.message || e.reason || 'rejection').slice(0, 160),
        kind: 'promise',
      });
    });
  }

  const api = {
    sessionId,
    emit,
    subscribe,
    registerStateProvider,
    getSnapshot,
    getEvents,
    exportBundle,
    clear,
    installDomHooks,
  };

  window.__burnoutTelemetry = api;
  emit('session_start', {
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: window.devicePixelRatio || 1,
  });

  return api;
}

export function createAiBridge({ telemetry }) {
  let cfg = {
    url: AI_PRESETS[0].url,
    model: AI_PRESETS[0].model,
    mode: 'student', // 'student' | 'dev'
    devStreamOn: false,
    devStreamUrl: 'http://127.0.0.1:8787/telemetry',
  };

  try {
    const saved = JSON.parse(localStorage.getItem(AI_CFG_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      cfg = Object.assign(cfg, saved);
    }
  } catch {}

  function saveCfg() {
    try { localStorage.setItem(AI_CFG_KEY, JSON.stringify(cfg)); } catch {}
  }

  function setCfg(patch) {
    cfg = Object.assign(cfg, patch);
    saveCfg();
  }

  function getCfg() {
    return { ...cfg };
  }

  // Optional Live Dev Stream: batches telemetry events to a local dev collector
  let streamQueue = [];
  let streamTimer = 0;
  let streamFailCount = 0;

  async function flushStream() {
    streamTimer = 0;
    if (!cfg.devStreamOn || !streamQueue.length || !isLocalUrl(cfg.devStreamUrl)) {
      streamQueue = [];
      return;
    }
    const batch = streamQueue.splice(0, 50);
    try {
      const res = await fetch(cfg.devStreamUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schema: 'burnout.telemetry.batch.v1',
          sent_at: new Date().toISOString(),
          snapshot: telemetry.getSnapshot(),
          events: batch,
        }),
      });
      if (res.ok) streamFailCount = 0;
      else streamFailCount++;
    } catch {
      streamFailCount++;
    }
  }

  telemetry.subscribe((ev) => {
    if (!cfg.devStreamOn || !isLocalUrl(cfg.devStreamUrl) || streamFailCount >= 5) return;
    streamQueue.push(ev);
    if (!streamTimer) streamTimer = setTimeout(flushStream, 2000);
  });

  function buildPayload({ mode = cfg.mode, userQuestion = '' } = {}) {
    const snap = telemetry.getSnapshot();
    const isDev = mode === 'dev';

    if (isDev) {
      const recent = telemetry.getEvents(60).map((e) => ({
        t_ms: e.t_ms,
        kind: e.kind,
        data: e.data,
      }));
      const devContext = {
        session: snap.session,
        metrics: snap.metrics,
        runtime: snap.runtime,
        recent_events: recent,
      };
      const sys = [
        'You are a gameplay & UX telemetry analyst helping a developer improve BURNOUT (a RISC-V assembly repair game).',
        'Analyze the live runtime state, progression funnel, dwell times, click patterns, and friction flags.',
        'Identify the top 2-3 gameplay, UX, pacing, or progression issues evidenced by the telemetry and suggest concrete, actionable improvements.',
        'Be concise and structured in plain text (under 220 words).',
      ].join(' ');
      const usr = (userQuestion ? `Developer focus: ${userQuestion}\n\n` : '') +
        'LIVE GAME TELEMETRY JSON:\n' + JSON.stringify(devContext);
      return { system: sys, user: usr, maxTokens: 420, temperature: 0.3 };
    }

    // Student Tutor mode — compact, precomputed plain-English state card so small local models (3B-8B) stay strictly grounded
    const mt = snap.runtime.memtree || null;
    const fmtVal = (v, bits) => {
      const n = (v >>> 0);
      const digs = bits <= 4 ? 1 : (bits <= 8 ? 2 : (bits <= 16 ? 4 : 8));
      const hx = '0x' + n.toString(16).toUpperCase().padStart(digs, '0');
      const bn = bits <= 8 ? `, bin 0b${n.toString(2).padStart(bits, '0')}` : '';
      return `${hx} (dec ${n}${bn})`;
    };
    const stateLines = [];
    if (mt) {
      const b = mt.bits || 8;
      stateLines.push(`Stage: ${mt.title || 'Hardware Stage'} (${b}-bit, ${mt.usesMem ? 'RAM at 0(a0) — must lw into t0, edit t0, sw back to 0(a0)' : 'CPU register a0 directly'})`);
      if (mt.recommendedOp) stateLines.push(`Recommended op: ${mt.recommendedOp}`);
      stateLines.push(`BAD (starting value): ${fmtVal(mt.bad0Val, b)}`);
      stateLines.push(`GOOD (target value):  ${fmtVal(mt.good0Val, b)}`);
      stateLines.push(`XOR diff (BAD ^ GOOD): ${fmtVal(mt.badGoodXorVal, b)}`);
      stateLines.push(`Current OUT after student's code: ${fmtVal(mt.out0Val, b)} — ${mt.matchesGood ? 'MATCH! Output ALREADY matches GOOD (student can click Run & Verify).' : `OFF by XOR ${fmtVal(mt.outGoodXorVal, b)}`}`);
      const prog = Array.isArray(mt.program) ? mt.program : [];
      stateLines.push(`Student's current program (${prog.length}/${mt.budgetSize || 5} ops, par ${mt.parSize || 3}):`);
      if (prog.length === 0) stateLines.push('  (empty)');
      else prog.forEach((line, idx) => stateLines.push(`  ${String(idx).padStart(2, '0')}: ${line}`));
      if (Array.isArray(mt.traceSummary) && mt.traceSummary.length > 0) {
        stateLines.push('Verified WASM CPU execution trace (GROUND TRUTH):');
        for (const tr of mt.traceSummary) {
          stateLines.push(`  #${tr.step}: ${tr.text} => OUT=${fmtVal(tr.out0, b)}`);
        }
      }
      // Precompute exact column-by-column bitwise breakdown so small LLMs never attempt mental binary math
      if (b <= 8 && typeof mt.bad0Val === 'number' && typeof mt.good0Val === 'number') {
        const mask = (1 << b) - 1;
        const a = mt.bad0Val & mask;
        const m = mt.badGoodXorVal & mask;
        const cols = [];
        for (let bit = b - 1; bit >= 0; bit--) {
          const w = 1 << bit;
          const ab = (a >> bit) & 1;
          const mb = (m >> bit) & 1;
          if (mb) {
            const rb = ab ^ mb;
            cols.push(`col ${w}: ${ab}^1=${rb} (${rb ? '+' + w : '-' + w})`);
          }
        }
        if (cols.length > 0) {
          stateLines.push(`Exact bit-by-bit XOR proof: ${a} ^ ${m} = ${(a ^ m) & mask} (${cols.join(', ')}). Note: addition ${a} + ${m} = ${a + m} differs because addition carries 1+1 into the next column, whereas XOR never carries.`);
        }
      }
      if (mt.hint) stateLines.push(`Stage hint: ${mt.hint}`);
    } else {
      stateLines.push('No active hardware stage loaded.');
    }
    const sys = [
      'You are a concise RISC-V (RV32I) tutor inside BURNOUT Refresh.',
      'Trust the verified LIVE STAGE STATE and CPU trace below as exact ground truth.',
      'If the student guesses a number that differs from the trace, state the trace result clearly and explain the bit-by-bit reason (remember: XOR flips bits with NO carry, so 1^1=0 unlike addition).',
      'Reply in 2-4 plain sentences (under 85 words). Do not repeat yourself.',
      '',
      'LIVE STAGE STATE:',
      ...stateLines,
    ].join('\n');
    const usr = userQuestion || 'Help me figure out my next step.';
    return { system: sys, user: usr, maxTokens: 180, temperature: 0.35 };
  }

  function getProxyUrls() {
    const urls = [];
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      urls.push(`${location.origin}/ai-proxy`);
    }
    if (cfg.devStreamUrl && isLocalUrl(cfg.devStreamUrl)) {
      try {
        const origin = new URL(cfg.devStreamUrl).origin;
        const p = `${origin}/ai-proxy`;
        if (!urls.includes(p)) urls.push(p);
      } catch {}
    }
    return urls;
  }

  async function localFetch(targetUrl, { method = 'GET', body = null, timeoutMs = 15000 } = {}) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const opts = { method, signal: ctl.signal };
      if (method === 'POST') {
        opts.headers = { 'Content-Type': 'application/json' };
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(targetUrl, opts);
      const data = await res.json().catch(() => null);
      return { ok: res.ok, status: res.status, data, viaProxy: false, url: targetUrl, error: res.ok ? '' : `HTTP ${res.status}` };
    } catch (directErr) {
      if (directErr?.name === 'AbortError') {
        return { ok: false, status: 0, data: null, viaProxy: false, url: targetUrl, error: `timed out (${Math.round(timeoutMs / 1000)}s)` };
      }
      // 1) Try same-origin / collector /ai-proxy (bypasses browser CORS & IPv4/IPv6 loopback mismatches)
      for (const proxyUrl of getProxyUrls()) {
        try {
          const pRes = await fetch(proxyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctl.signal,
            body: JSON.stringify({ url: targetUrl, method, body }),
          });
          if (pRes.status === 404 || pRes.status === 405) continue;
          const pj = await pRes.json().catch(() => null);
          if (pj && typeof pj === 'object' && 'ok' in pj) {
            return {
              ok: !!pj.ok,
              status: pj.status || 0,
              data: pj.data ?? null,
              viaProxy: true,
              url: pj.url || targetUrl,
              error: pj.error || '',
            };
          }
        } catch {
          // Collector proxy not running on this origin; try next fallback
        }
      }
      // 2) Fallback: try swapping localhost <-> 127.0.0.1 directly
      const altUrl = swapLoopback(targetUrl);
      if (altUrl) {
        try {
          const opts = { method, signal: ctl.signal };
          if (method === 'POST') {
            opts.headers = { 'Content-Type': 'application/json' };
            opts.body = JSON.stringify(body);
          }
          const res2 = await fetch(altUrl, opts);
          const data2 = await res2.json().catch(() => null);
          return { ok: res2.ok, status: res2.status, data: data2, viaProxy: false, url: altUrl, error: res2.ok ? '' : `HTTP ${res2.status}` };
        } catch {}
      }
      return {
        ok: false,
        status: 0,
        data: null,
        viaProxy: false,
        url: targetUrl,
        error: `unreachable or blocked by CORS (${directErr?.message || 'network error'}). Restart \`make telemetry\` for auto CORS proxy, or verify the model server is running.`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function ask({ mode = cfg.mode, userQuestion = '', history = [] } = {}) {
    const endpoint = normalizeChatUrl(cfg.url);
    if (!isLocalUrl(endpoint)) {
      throw new Error('CSP only permits localhost / 127.0.0.1 AI endpoints.');
    }
    const { system, user, maxTokens, temperature } = buildPayload({ mode, userQuestion });
    telemetry.emit('ai_request', { mode, hasQuestion: !!userQuestion, model: cfg.model });

    const messages = [{ role: 'system', content: system }];
    if (Array.isArray(history)) {
      for (const m of history) {
        if (m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string') {
          messages.push({ role: m.role, content: m.content });
        }
      }
    }
    messages.push({ role: 'user', content: user });

    const r = await localFetch(endpoint, {
      method: 'POST',
      timeoutMs: 45000,
      body: {
        model: cfg.model || 'local',
        temperature,
        frequency_penalty: 0.6,
        presence_penalty: 0.3,
        max_tokens: maxTokens,
        messages,
      },
    });
    if (!r.ok) {
      const msg = r.error || `HTTP ${r.status}`;
      telemetry.emit('ai_error', { mode, msg });
      throw new Error(`Model error at ${r.url}: ${msg}`);
    }
    const text = r.data?.choices?.[0]?.message?.content;
    const clean = typeof text === 'string' && text.trim() ? text.trim() : 'The model returned an empty reply.';
    telemetry.emit('ai_response', { mode, chars: clean.length, viaProxy: r.viaProxy });
    return clean;
  }

  async function testConnection() {
    const endpoint = normalizeChatUrl(cfg.url);
    if (!isLocalUrl(endpoint)) {
      return { ok: false, text: 'Endpoint must be http://localhost:* or http://127.0.0.1:* (strict CSP).' };
    }
    const modelsUrl = endpoint.replace(/\/chat\/completions\/?$/, '/models');
    const r = await localFetch(modelsUrl, { method: 'GET', timeoutMs: 8000 });
    const via = r.viaProxy ? ' (via local CORS proxy)' : '';
    if (r.ok) {
      const firstModel = r.data?.data?.[0]?.id;
      return {
        ok: true,
        text: firstModel ? `Connected${via}! Detected model: ${firstModel}` : `Connected to ${r.url}${via}`,
        detectedModel: firstModel || '',
      };
    }
    if (r.status === 404 || r.status === 405) {
      return {
        ok: true,
        text: `Reachable at ${r.url}${via} (no /v1/models list; try Ask AI Tutor).`,
        detectedModel: '',
      };
    }
    return {
      ok: false,
      text: r.error || `No local model at ${modelsUrl} (unreachable).`,
    };
  }

  return { getCfg, setCfg, buildPayload, ask, testConnection, flushStream };
}

export function mountAiPanel({ telemetry, aiBridge }) {
  const modeBtns = document.querySelectorAll('#rf-ai-modes [data-aimode]');
  const askBtn = document.getElementById('rf-ai-ask');
  const qInput = document.getElementById('rf-ai-question');
  const replyEl = document.getElementById('rf-ai-reply');
  const statusEl = document.getElementById('rf-ai-status');
  const urlInput = document.getElementById('rf-ai-url');
  const modelInput = document.getElementById('rf-ai-model');
  const presetWrap = document.getElementById('rf-ai-presets');
  const testBtn = document.getElementById('rf-ai-test');
  const testOut = document.getElementById('rf-ai-test-out');
  const streamChk = document.getElementById('rf-ai-stream-on');
  const streamUrl = document.getElementById('rf-ai-stream-url');
  const frictionEl = document.getElementById('rf-ai-friction');
  const feedEl = document.getElementById('rf-ai-feed');
  const copyBtn = document.getElementById('rf-ai-copy');
  const dlBtn = document.getElementById('rf-ai-dl');
  const clrBtn = document.getElementById('rf-ai-clear');

  if (!askBtn || !replyEl) return;

  function syncUi() {
    const c = aiBridge.getCfg();
    for (const b of modeBtns) {
      b.classList.toggle('is-on', b.dataset.aimode === c.mode);
    }
    askBtn.textContent = c.mode === 'dev' ? '🛠 Analyze Gameplay' : '🎓 Ask AI Tutor';
    if (qInput) {
      qInput.placeholder = c.mode === 'dev'
        ? 'Optional dev focus (e.g. pacing, UI friction, budget balance)…'
        : 'Optional question (e.g. why did andi fail on bit 3?)…';
    }
    if (urlInput && document.activeElement !== urlInput) urlInput.value = c.url;
    if (modelInput && document.activeElement !== modelInput) modelInput.value = c.model;
    if (streamChk) streamChk.checked = !!c.devStreamOn;
    if (streamUrl && document.activeElement !== streamUrl) streamUrl.value = c.devStreamUrl;
    renderLiveStats();
  }

  function renderLiveStats() {
    const snap = telemetry.getSnapshot();
    const total = telemetry.getEvents(0).length;
    if (statusEl) {
      const fCount = snap.metrics.friction.length;
      statusEl.textContent = fCount > 0 ? `${total} ev · ${fCount} friction` : `${total} ev`;
    }
    if (frictionEl) {
      frictionEl.replaceChildren();
      if (snap.metrics.friction.length === 0) {
        frictionEl.appendChild(h('span', 'rf-ai-pill is-ok mono', 'Smooth flow · no friction flags'));
      } else {
        for (const f of snap.metrics.friction) {
          frictionEl.appendChild(h('span', 'rf-ai-pill is-warn mono', f));
        }
      }
    }
    if (feedEl) {
      const recent = telemetry.getEvents(8).reverse();
      feedEl.replaceChildren();
      for (const ev of recent) {
        const sec = (ev.t_ms / 1000).toFixed(1) + 's';
        const dStr = ev.data && Object.keys(ev.data).length
          ? ' ' + JSON.stringify(ev.data).slice(0, 58)
          : '';
        feedEl.appendChild(h('li', 'mono', `${sec} ${ev.kind}${dStr}`));
      }
    }
  }

  if (presetWrap) {
    presetWrap.replaceChildren();
    for (const p of AI_PRESETS) {
      const b = h('button', 'rf-sbtn', p.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        aiBridge.setCfg({ url: p.url, model: p.model });
        syncUi();
      });
      presetWrap.appendChild(b);
    }
  }

  for (const b of modeBtns) {
    b.addEventListener('click', () => {
      aiBridge.setCfg({ mode: b.dataset.aimode });
      syncUi();
    });
  }

  function commitInputs() {
    const patch = {};
    if (urlInput && urlInput.value.trim()) patch.url = normalizeChatUrl(urlInput.value.trim());
    if (modelInput && modelInput.value.trim()) patch.model = modelInput.value.trim();
    if (Object.keys(patch).length) aiBridge.setCfg(patch);
  }

  urlInput?.addEventListener('change', () => {
    const u = normalizeChatUrl(urlInput.value.trim() || AI_PRESETS[0].url);
    aiBridge.setCfg({ url: u });
    urlInput.value = u;
  });
  modelInput?.addEventListener('change', () => aiBridge.setCfg({ model: modelInput.value.trim() || 'local' }));
  streamChk?.addEventListener('change', () => aiBridge.setCfg({ devStreamOn: !!streamChk.checked }));
  streamUrl?.addEventListener('change', () => aiBridge.setCfg({ devStreamUrl: streamUrl.value.trim() }));

  testBtn?.addEventListener('click', async () => {
    commitInputs();
    if (testOut) testOut.textContent = 'Testing local endpoint…';
    const r = await aiBridge.testConnection();
    if (testOut) {
      testOut.textContent = r.text;
      testOut.className = 'rf-ai-test-out mono ' + (r.ok ? 'is-ok' : 'is-err');
    }
    if (r.ok && r.detectedModel && modelInput) {
      aiBridge.setCfg({ model: r.detectedModel });
      syncUi();
    }
  });

  async function runAsk() {
    commitInputs();
    const c = aiBridge.getCfg();
    askBtn.disabled = true;
    replyEl.className = 'rf-ai-reply';
    replyEl.textContent = c.mode === 'dev' ? 'Analyzing live gameplay telemetry…' : 'Thinking of a hint…';
    try {
      const text = await aiBridge.ask({ mode: c.mode, userQuestion: qInput ? qInput.value.trim() : '' });
      replyEl.textContent = text;
    } catch (err) {
      replyEl.className = 'rf-ai-reply is-err';
      replyEl.textContent = err.message;
    } finally {
      askBtn.disabled = false;
      renderLiveStats();
    }
  }

  askBtn.addEventListener('click', runAsk);
  qInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runAsk(); }
  });

  copyBtn?.addEventListener('click', async () => {
    const text = JSON.stringify(telemetry.exportBundle(), null, 2);
    try {
      await navigator.clipboard.writeText(text);
      replyEl.className = 'rf-ai-reply';
      replyEl.textContent = `Copied full telemetry bundle (${text.length} chars) to clipboard.`;
    } catch {
      replyEl.className = 'rf-ai-reply is-err';
      replyEl.textContent = 'Clipboard blocked — use ⬇ JSON instead.';
    }
  });

  dlBtn?.addEventListener('click', () => {
    const text = JSON.stringify(telemetry.exportBundle(), null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = `burnout-refresh-telemetry-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    replyEl.className = 'rf-ai-reply';
    replyEl.textContent = `Downloaded telemetry JSON (${telemetry.getEvents(0).length} events).`;
  });

  clrBtn?.addEventListener('click', () => {
    telemetry.clear();
    renderLiveStats();
  });

  let feedTimer = 0;
  telemetry.subscribe(() => {
    if (feedTimer) return;
    feedTimer = setTimeout(() => {
      feedTimer = 0;
      renderLiveStats();
    }, 250);
  });

  syncUi();
}
