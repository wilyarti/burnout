/* ============================================================================
   BITCRUSH / BIT FACTORY — Self-Hosted Sentry Envelope & In-Game Bug Reporter
   - Zero external CDN dependencies (100% strict CSP compliant)
   - Captures live WebGL screenshot (screenshot.jpg) + full game_state.json
   - Sends directly to Sentry Envelope API v7 with attachments
   - Exposes window.BitCrushSentry and window.reportBug(message, opts)
   ============================================================================ */
(function () {
  'use strict';

  const DEFAULT_DSN = 'https://6b4558d280bfc27cb12f16f419643d55@o813514.ingest.us.sentry.io/4512701539090432';
  const PROJECT_ISSUES_URL = 'https://zero-ultra-pty-ltd.sentry.io/issues/';

  const cfg = {
    dsn: DEFAULT_DSN,
    game: 'bitcrush',
    release: 'bitcrush@web',
    environment: (window.location && window.location.hostname === 'localhost') ? 'development' : 'production',
  };

  let stateProvider = null;
  let screenshotProvider = null;
  let initialized = false;
  const breadcrumbs = [];
  const consoleLogTail = [];
  const MAX_BREADCRUMBS = 50;
  const MAX_CONSOLE_TAIL = 40;

  function parseDsn(dsn) {
    const u = new URL(dsn);
    const key = u.username;
    const projectId = u.pathname.replace(/^\/+/, '').split('/')[0];
    const origin = `${u.protocol}//${u.host}`;
    const envelopeUrl = `${origin}/api/${projectId}/envelope/?sentry_key=${encodeURIComponent(key)}&sentry_version=7`;
    return { key, projectId, origin, envelopeUrl };
  }

  function uuid32() {
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let out = '';
    for (let i = 0; i < 16; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }

  function safeJsonStringify(obj, space) {
    const seen = new WeakSet();
    return JSON.stringify(obj, function (_k, val) {
      if (typeof val === 'bigint') return val.toString();
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      return val;
    }, space);
  }

  function dataUrlToBytes(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function addBreadcrumb(category, message, data, level) {
    breadcrumbs.push({
      timestamp: Date.now() / 1000,
      category: String(category || 'game'),
      message: String(message || ''),
      level: level || 'info',
      data: data && typeof data === 'object' ? data : undefined,
    });
    if (breadcrumbs.length > MAX_BREADCRUMBS) breadcrumbs.shift();
  }

  function captureDefaultCanvasScreenshot() {
    const c = document.querySelector('canvas');
    if (!c || !c.width || !c.height) return null;
    try {
      const maxW = 1280;
      const scale = Math.min(1, maxW / c.width);
      const outW = Math.max(1, Math.round(c.width * scale));
      const outH = Math.max(1, Math.round(c.height * scale));
      const off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;
      const ctx = off.getContext('2d');
      ctx.drawImage(c, 0, 0, outW, outH);
      const dataUrl = off.toDataURL('image/jpeg', 0.8);
      const bytes = dataUrlToBytes(dataUrl);
      if (!bytes || bytes.length < 100) return null;
      return { dataUrl, bytes, mime: 'image/jpeg', filename: 'screenshot.jpg' };
    } catch (_) {
      return null;
    }
  }

  async function collectScreenshot() {
    if (typeof screenshotProvider === 'function') {
      try {
        const res = await screenshotProvider();
        if (res && (res.bytes || res.dataUrl)) {
          const bytes = res.bytes || dataUrlToBytes(res.dataUrl);
          if (bytes && bytes.length > 0) {
            return {
              dataUrl: res.dataUrl || null,
              bytes,
              mime: res.mime || 'image/jpeg',
              filename: res.filename || 'screenshot.jpg',
            };
          }
        }
      } catch (err) {
        addBreadcrumb('sentry', 'screenshotProvider failed', { error: String(err) }, 'warning');
      }
    }
    return captureDefaultCanvasScreenshot();
  }

  function collectState() {
    let custom = null;
    if (typeof stateProvider === 'function') {
      try {
        custom = stateProvider();
      } catch (err) {
        custom = { stateProviderError: String(err) };
      }
    }
    return {
      capturedAt: new Date().toISOString(),
      game: cfg.game,
      release: cfg.release,
      url: window.location ? window.location.href : '',
      viewport: {
        width: window.innerWidth || 0,
        height: window.innerHeight || 0,
        dpr: window.devicePixelRatio || 1,
      },
      userAgent: navigator.userAgent || '',
      consoleTail: consoleLogTail.slice(-MAX_CONSOLE_TAIL),
      gameState: custom,
    };
  }

  function buildEnvelopeBytes(eventPayload, attachments) {
    const enc = new TextEncoder();
    const nl = new Uint8Array([10]); // '\n'
    const chunks = [];

    const envHeader = enc.encode(JSON.stringify({
      event_id: eventPayload.event_id,
      sent_at: new Date().toISOString(),
      dsn: cfg.dsn,
      sdk: { name: 'bitcrush.sentry.envelope', version: '1.0.0' },
    }));
    chunks.push(envHeader, nl);

    const eventBytes = enc.encode(safeJsonStringify(eventPayload));
    const eventItemHeader = enc.encode(JSON.stringify({
      type: 'event',
      length: eventBytes.length,
    }));
    chunks.push(eventItemHeader, nl, eventBytes, nl);

    (attachments || []).forEach((att) => {
      if (!att || !att.bytes || !att.bytes.length) return;
      const attHeader = enc.encode(JSON.stringify({
        type: 'attachment',
        length: att.bytes.length,
        filename: att.filename || 'attachment.bin',
        content_type: att.contentType || 'application/octet-stream',
      }));
      chunks.push(attHeader, nl, att.bytes, nl);
    });

    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].length;
    }
    return out;
  }

  async function reportIssue(message, opts) {
    const o = opts || {};
    const title = String(message || 'In-game bug report').trim() || 'In-game bug report';
    const category = String(o.category || 'player_report');
    const level = o.level || 'error';
    const eventId = uuid32();

    const stateDump = collectState();
    const shot = o.screenshot !== undefined ? o.screenshot : (o.skipScreenshot ? null : await collectScreenshot());

    const gs = stateDump.gameState || {};
    const tags = Object.assign({
      game: cfg.game,
      report_source: o.source || 'in_game_report',
      report_category: category,
    }, o.tags || {});
    if (gs.currentLevel != null) tags.game_level = String(gs.currentLevel);
    if (gs.currentSector != null) tags.game_sector = String(gs.currentSector);
    if (gs.character != null) tags.character = String(gs.character);
    if (gs.activeModal) tags.active_modal = String(gs.activeModal);

    const eventPayload = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: 'javascript',
      level,
      logger: `${cfg.game}.reporter`,
      release: cfg.release,
      environment: cfg.environment,
      message: { formatted: `[${cfg.game}] ${title}` },
      fingerprint: o.fingerprint || [cfg.game, category, title],
      tags,
      request: {
        url: window.location ? window.location.href : '',
        headers: { 'User-Agent': navigator.userAgent || '' },
      },
      breadcrumbs: { values: breadcrumbs.slice(-MAX_BREADCRUMBS) },
      contexts: {
        game_summary: {
          currentLevel: gs.currentLevel,
          currentLevelName: gs.currentLevelName,
          currentSector: gs.currentSector,
          cash: gs.cash,
          character: gs.character,
          activeModal: gs.activeModal,
          brokenMachines: gs.brokenMachinesCount,
        },
        viewport: stateDump.viewport,
      },
      extra: {
        description: o.details || title,
        attachmentsIncluded: shot ? ['game_state.json', shot.filename] : ['game_state.json'],
      },
    };

    if (o.exception) {
      eventPayload.exception = {
        values: [{
          type: o.exception.name || 'Error',
          value: o.exception.message || title,
          stacktrace: o.exception.stack ? {
            frames: String(o.exception.stack).split('\n').slice(0, 18).reverse().map((line) => ({
              filename: line.trim(),
              function: 'frame',
            })),
          } : undefined,
        }],
      };
    }

    const enc = new TextEncoder();
    const stateBytes = enc.encode(safeJsonStringify(stateDump, 2));
    const attachments = [
      { filename: 'game_state.json', contentType: 'application/json', bytes: stateBytes },
    ];
    if (shot && shot.bytes && shot.bytes.length > 0) {
      attachments.push({
        filename: shot.filename || 'screenshot.jpg',
        contentType: shot.mime || 'image/jpeg',
        bytes: shot.bytes,
      });
    }

    const parsed = parseDsn(cfg.dsn);
    const body = buildEnvelopeBytes(eventPayload, attachments);
    const tunnelUrl = cfg.tunnelUrl || '/api/sentry-tunnel';

    async function sendTo(url, mode) {
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body,
        mode,
        keepalive: body.length < 60000,
      });
    }

    try {
      let resp = null;
      let via = 'tunnel';
      if (window.location && /^https?:$/i.test(window.location.protocol)) {
        try {
          resp = await sendTo(tunnelUrl, 'same-origin');
        } catch (_) {
          resp = null;
        }
      }
      if (!resp || resp.status === 404 || resp.status === 405) {
        via = 'direct';
        resp = await sendTo(parsed.envelopeUrl, 'cors');
      }
      const ok = resp.ok || resp.status === 200;
      addBreadcrumb('sentry', `Reported issue ${eventId} via ${via} (HTTP ${resp.status})`, { title, ok, via });
      return {
        ok,
        via,
        status: resp.status,
        eventId,
        issueSearchUrl: `${PROJECT_ISSUES_URL}?query=${encodeURIComponent(eventId)}`,
        sentryProjectUrl: PROJECT_ISSUES_URL,
        hasScreenshot: Boolean(shot && shot.bytes),
        stateBytes: stateBytes.length,
        screenshotBytes: shot && shot.bytes ? shot.bytes.length : 0,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        eventId,
        error: String(err),
      };
    }
  }

  let modalPendingShot = null;

  async function openBugModal() {
    const backdrop = document.getElementById('sentry-bug-backdrop');
    if (!backdrop) {
      const msg = window.prompt('Describe the bug to send to Sentry (with screenshot + game state):');
      if (msg && msg.trim()) {
        const res = await reportIssue(msg.trim(), { category: 'player_report' });
        window.alert(res.ok ? `Sent to Sentry! Event ID: ${res.eventId}` : `Sentry report failed: ${res.error || res.status}`);
      }
      return;
    }

    // Snap screenshot BEFORE opening the modal overlay so the 3D scene isn't covered!
    modalPendingShot = await collectScreenshot();
    const previewImg = document.getElementById('sentry-shot-preview');
    const previewNote = document.getElementById('sentry-shot-note');
    const statusEl = document.getElementById('sentry-bug-status');
    const descEl = document.getElementById('sentry-bug-desc');
    const sendBtn = document.getElementById('btn-sentry-send');

    if (previewImg && modalPendingShot && modalPendingShot.dataUrl) {
      previewImg.src = modalPendingShot.dataUrl;
      previewImg.hidden = false;
      if (previewNote) {
        previewNote.textContent = `Live screenshot captured (${Math.round(modalPendingShot.bytes.length / 1024)} KB) + full game_state.json ready.`;
      }
    } else {
      if (previewImg) previewImg.hidden = true;
      if (previewNote) previewNote.textContent = 'Screenshot unavailable; full game_state.json will still attach.';
    }

    if (statusEl) { statusEl.textContent = ''; statusEl.className = 'sentry-bug-status'; }
    if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = '🚀 Send Issue to Sentry'; }
    backdrop.classList.add('open');
    if (descEl) { descEl.value = ''; descEl.focus(); }
  }

  function wireBugModalUI() {
    const backdrop = document.getElementById('sentry-bug-backdrop');
    const btnOpen = document.getElementById('btn-report-bug');
    const btnClose = document.getElementById('btn-close-sentry-bug');
    const btnSend = document.getElementById('btn-sentry-send');
    const descEl = document.getElementById('sentry-bug-desc');
    const catEl = document.getElementById('sentry-bug-cat');
    const statusEl = document.getElementById('sentry-bug-status');

    if (btnOpen) btnOpen.addEventListener('click', () => { openBugModal(); });
    if (btnClose && backdrop) btnClose.addEventListener('click', () => backdrop.classList.remove('open'));
    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    }

    if (btnSend) {
      btnSend.addEventListener('click', async () => {
        const text = (descEl ? descEl.value : '').trim();
        if (!text) {
          if (statusEl) {
            statusEl.textContent = 'Please enter a short description of the issue first.';
            statusEl.className = 'sentry-bug-status is-err';
          }
          if (descEl) descEl.focus();
          return;
        }
        btnSend.disabled = true;
        btnSend.textContent = '⏳ Uploading screenshot & state...';
        if (statusEl) { statusEl.textContent = ''; statusEl.className = 'sentry-bug-status'; }

        const res = await reportIssue(text, {
          category: catEl ? catEl.value : 'player_report',
          details: text,
          screenshot: modalPendingShot,
          source: 'in_game_modal',
        });

        if (res.ok) {
          btnSend.textContent = '✓ Sent to Sentry!';
          if (statusEl) {
            statusEl.textContent = `Issue sent! Event ID: ${res.eventId} (${Math.round(res.stateBytes / 1024)} KB state + ${Math.round(res.screenshotBytes / 1024)} KB screenshot). Tell Gemini "check Sentry" to inspect & fix it.`;
            statusEl.className = 'sentry-bug-status is-ok';
          }
        } else {
          btnSend.disabled = false;
          btnSend.textContent = '🚀 Retry Send to Sentry';
          if (statusEl) {
            statusEl.textContent = `Upload failed (HTTP ${res.status || 'network error'}): ${res.error || 'check connection'}`;
            statusEl.className = 'sentry-bug-status is-err';
          }
        }
      });
    }

    // Keyboard shortcut: F9 opens Bug Reporter anywhere
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F9') {
        e.preventDefault();
        openBugModal();
      }
    });
  }

  function init(options) {
    if (options) {
      if (options.dsn) cfg.dsn = options.dsn;
      if (options.game) cfg.game = options.game;
      if (options.release) cfg.release = options.release;
      if (options.environment) cfg.environment = options.environment;
    }
    if (initialized) return;
    initialized = true;

    // Intercept console.error and console.warn into rolling tail
    const origErr = console.error.bind(console);
    const origWarn = console.warn.bind(console);
    console.error = function (...args) {
      consoleLogTail.push({ t: Date.now(), lvl: 'error', msg: args.map(String).join(' ').slice(0, 500) });
      if (consoleLogTail.length > MAX_CONSOLE_TAIL) consoleLogTail.shift();
      return origErr(...args);
    };
    console.warn = function (...args) {
      consoleLogTail.push({ t: Date.now(), lvl: 'warn', msg: args.map(String).join(' ').slice(0, 500) });
      if (consoleLogTail.length > MAX_CONSOLE_TAIL) consoleLogTail.shift();
      return origWarn(...args);
    };

    // Auto-capture unhandled errors & promise rejections
    let autoErrorCount = 0;
    window.addEventListener('error', (ev) => {
      if (autoErrorCount >= 5) return;
      autoErrorCount++;
      const errObj = ev.error || { name: 'Error', message: ev.message || 'Unhandled window error' };
      reportIssue(errObj.message || 'Unhandled window error', {
        category: 'unhandled_error',
        source: 'window.onerror',
        level: 'error',
        exception: errObj,
      });
    });

    window.addEventListener('unhandledrejection', (ev) => {
      if (autoErrorCount >= 5) return;
      autoErrorCount++;
      const reason = ev.reason;
      const errObj = reason instanceof Error ? reason : { name: 'UnhandledRejection', message: String(reason || 'Promise rejected') };
      reportIssue(errObj.message, {
        category: 'unhandled_rejection',
        source: 'unhandledrejection',
        level: 'error',
        exception: errObj,
      });
    });

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', wireBugModalUI);
    } else {
      wireBugModalUI();
    }
  }

  window.BitCrushSentry = {
    init,
    registerStateProvider(fn) { stateProvider = fn; },
    registerScreenshotProvider(fn) { screenshotProvider = fn; },
    addBreadcrumb,
    reportIssue,
    openBugModal,
    getConfig() { return Object.assign({}, cfg); },
  };

  // Global console command for quick programmatic issue submission
  window.reportBug = function (message, opts) {
    return reportIssue(message, Object.assign({ source: 'console_command', category: 'console_report' }, opts || {}));
  };
})();
