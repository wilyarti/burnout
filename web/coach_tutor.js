/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE)
 * Issue #78: Progression coach controller, throttled pointer sampler,
 * opt-in grounded LLM tutor bridge (Off by default), and .jsonl session logger.
 * Strict CSP: zero inline styles/scripts, zero innerHTML. */

export const TUTOR_RATE_LIMIT_MS = 20000;
export const PTR_THROTTLE_MS = 250;
export const OLLAMA_DEFAULT_URL = 'http://localhost:11434/api/chat';
export const OLLAMA_DEFAULT_MODEL = 'llama3.2:3b';
export const OLLAMA_CORS_CMD = 'OLLAMA_ORIGINS=https://wilyarti.github.io ollama serve';

const CFG_KEY = 'burnout.coach.tutor.v1';
const PKNOW_KEY = 'burnout.coach.pknow.v1';
const LOG_KEY = 'burnout.coach.log.v1';

export const PANEL_IDS = {
  board: 1,
  memtree: 2,
  unlocks: 3,
  code: 4,
  course: 5,
  hud: 6,
};

export function defaultTutorConfig() {
  return {
    mode: 'off', /* 'off' | 'ollama' | 'custom' — Off by default */
    url: OLLAMA_DEFAULT_URL,
    model: OLLAMA_DEFAULT_MODEL,
  };
}

export function loadTutorConfig(storage = globalThis.localStorage) {
  const def = defaultTutorConfig();
  try {
    const raw = storage?.getItem(CFG_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    const mode = (parsed.mode === 'ollama' || parsed.mode === 'custom') ? parsed.mode : 'off';
    return {
      mode,
      url: typeof parsed.url === 'string' && parsed.url.trim() ? parsed.url.trim() : def.url,
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : def.model,
    };
  } catch (_) {
    return def;
  }
}

export function saveTutorConfig(cfg, storage = globalThis.localStorage) {
  const clean = {
    mode: (cfg.mode === 'ollama' || cfg.mode === 'custom') ? cfg.mode : 'off',
    url: String(cfg.url || OLLAMA_DEFAULT_URL).trim(),
    model: String(cfg.model || OLLAMA_DEFAULT_MODEL).trim(),
  };
  try { storage?.setItem(CFG_KEY, JSON.stringify(clean)); } catch (_) {}
  return clean;
}

export function extractGroundingOp(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return '';
  const g = snapshot.grounding_op || snapshot.next_insn || '';
  return String(g).trim();
}

export function buildTutorPayload(snapshot, groundingOp, cannedHint, cfg) {
  const op = String(groundingOp || extractGroundingOp(snapshot) || '').trim();
  const snapJson = typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot || {});
  const groundingLine = op
    ? `The correct next step is ${op}. Explain why in 1-2 short, encouraging sentences as a friendly spider-bot without giving away later steps or shaming the player.`
    : `Give 1-2 short, encouraging sentences as a friendly spider-bot based on this state without shaming the player.`;
  const userMsg = `${groundingLine}\n\nFallback hint: ${cannedHint || ''}\n\nState snapshot:\n${snapJson}`;
  const model = (cfg && cfg.model) ? cfg.model : OLLAMA_DEFAULT_MODEL;
  return {
    model,
    stream: false,
    messages: [
      {
        role: 'system',
        content: 'You are the BURNOUT spider-mech repair coach. Be concise, warm, and strictly faithful to the exact next step provided. Never invent instructions or shame the player.',
      },
      {
        role: 'user',
        content: userMsg,
      },
    ],
  };
}

export function verifyTutorReply(replyText, groundingOp, cannedHint) {
  const text = String(replyText || '').trim();
  const fallback = String(cannedHint || 'Try the next highlighted step in the Memory Tree.');
  if (!text) return { ok: false, fallback: true, text: fallback, reason: 'empty' };
  const op = String(groundingOp || '').trim();
  if (!op) return { ok: true, fallback: false, text, reason: 'no_op_constraint' };

  /* Extract primary opcode token (e.g. "xori" from "xori a0, a0, 1") */
  const primary = op.split(/[\s,]+/)[0].toLowerCase();
  const low = text.toLowerCase();
  /* Check exact opcode word boundary match */
  const re = new RegExp(`\\b${primary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  if (re.test(low)) {
    return { ok: true, fallback: false, text, reason: 'grounded' };
  }
  return { ok: false, fallback: true, text: fallback, reason: 'mismatch' };
}

export function createTutorClient({ fetchFn = globalThis.fetch, nowFn = () => Date.now(), storage = globalThis.localStorage } = {}) {
  let lastReqMs = -TUTOR_RATE_LIMIT_MS;

  function getConfig() { return loadTutorConfig(storage); }
  function setConfig(cfg) { return saveTutorConfig(cfg, storage); }

  async function ask({ snapshot, groundingOp, cannedHint, cfgOverride = null }) {
    const cfg = cfgOverride ? { ...defaultTutorConfig(), ...cfgOverride } : getConfig();
    const fallback = String(cannedHint || '');
    if (cfg.mode === 'off') {
      return { ok: false, fallback: true, text: fallback, reason: 'disabled', payload: null };
    }
    const now = nowFn();
    const elapsed = now - lastReqMs;
    if (elapsed < TUTOR_RATE_LIMIT_MS) {
      const waitSec = Math.ceil((TUTOR_RATE_LIMIT_MS - elapsed) / 1000);
      return { ok: false, fallback: true, text: fallback, reason: 'rate_limited', waitSec, payload: null };
    }
    const url = cfg.mode === 'ollama' ? (cfg.url || OLLAMA_DEFAULT_URL) : cfg.url;
    if (!url || !/^https?:\/\//i.test(url)) {
      return { ok: false, fallback: true, text: fallback, reason: 'bad_url', payload: null };
    }
    const payload = buildTutorPayload(snapshot, groundingOp, fallback, cfg);
    lastReqMs = now;
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res || !res.ok) {
        return { ok: false, fallback: true, text: fallback, reason: 'http_error', payload };
      }
      const data = await res.json();
      const rawReply =
        data?.message?.content ??
        data?.choices?.[0]?.message?.content ??
        data?.response ??
        '';
      const verified = verifyTutorReply(rawReply, groundingOp, fallback);
      return { ...verified, payload, rawReply };
    } catch (_) {
      return { ok: false, fallback: true, text: fallback, reason: 'network_error', payload };
    }
  }

  return { getConfig, setConfig, ask };
}

/* Quantised pointer sampler: <= 1/250ms only while moving, records (panel, cell) never raw pixels */
export function createPointerSampler({ onSample, nowFn = () => Date.now(), throttleMs = PTR_THROTTLE_MS }) {
  let lastT = -throttleMs;
  let lastPanel = 0;
  let lastCell = -1;
  let count = 0;

  function record(kind, panelId, cellId, tMs = nowFn()) {
    const p = Number(panelId) | 0;
    const c = Number(cellId) | 0;
    if (p <= 0) return false;
    /* Move events (kind 1) are throttled and deduplicated when still */
    if (kind === 1) {
      if ((tMs - lastT) < throttleMs) return false;
      if (p === lastPanel && c === lastCell) return false;
    }
    lastT = tMs;
    lastPanel = p;
    lastCell = c;
    count++;
    if (onSample) onSample({ t_ms: tMs | 0, kind: kind | 0, panel: p, cell: c });
    return true;
  }

  function quantiseTarget(el) {
    if (!el || typeof el.closest !== 'function') return { panel: 0, cell: 0 };
    const panelEl = el.closest('[data-coach-panel]');
    if (!panelEl) return { panel: 0, cell: 0 };
    const pName = panelEl.getAttribute('data-coach-panel');
    const panel = PANEL_IDS[pName] || (parseInt(pName, 10) | 0);
    const cellEl = el.closest('[data-coach-cell]');
    const cell = cellEl ? (parseInt(cellEl.getAttribute('data-coach-cell'), 10) | 0) : 0;
    return { panel, cell };
  }

  function attach(doc) {
    if (!doc || typeof doc.addEventListener !== 'function') return () => {};
    const onMove = (e) => {
      const q = quantiseTarget(e.target);
      if (q.panel > 0) record(1, q.panel, q.cell);
    };
    const onDown = (e) => {
      const q = quantiseTarget(e.target);
      if (q.panel > 0) record(2, q.panel, q.cell);
    };
    doc.addEventListener('pointermove', onMove, { passive: true });
    doc.addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      doc.removeEventListener('pointermove', onMove);
      doc.removeEventListener('pointerdown', onDown);
    };
  }

  return { record, quantiseTarget, attach, getCount: () => count };
}

/* Session JSONL log helpers */
export function formatSessionJsonl(records) {
  return (records || []).map((r) => JSON.stringify(r)).join('\n') + ((records && records.length) ? '\n' : '');
}

export function parseSessionJsonl(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim();
    if (!s) continue;
    try { out.push(JSON.parse(s)); } catch (_) {}
  }
  return out;
}

export function savePKnow(ex, storage = globalThis.localStorage) {
  if (!ex || typeof ex.coach_w_pknow_pct !== 'function') return;
  const arr = [];
  for (let i = 0; i < 64; i++) arr.push(ex.coach_w_pknow_pct(i) | 0);
  try { storage?.setItem(PKNOW_KEY, JSON.stringify(arr)); } catch (_) {}
}

export function loadPKnow(ex, storage = globalThis.localStorage) {
  if (!ex || typeof ex.coach_w_set_pknow_pct !== 'function') return false;
  try {
    const raw = storage?.getItem(PKNOW_KEY);
    if (!raw) return false;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return false;
    for (let i = 0; i < Math.min(arr.length, 64); i++) {
      ex.coach_w_set_pknow_pct(i, arr[i] | 0);
    }
    return true;
  } catch (_) {
    return false;
  }
}

/* Full Refresh UI controller for Issue #78 */
export function initCoachUI({ ex, mem, onNavigateNode }) {
  const t0 = Date.now();
  const relMs = () => (Date.now() - t0) >>> 0;
  const td = new TextDecoder();
  const readStr = (ptr, len) => td.decode(new Uint8Array(mem.buffer, ptr, len));

  if (typeof ex.coach_w_init === 'function') {
    ex.coach_w_init();
    loadPKnow(ex);
  }

  let sessionLog = [];
  try {
    const saved = localStorage.getItem(LOG_KEY);
    if (saved) sessionLog = parseSessionJsonl(saved).slice(-500);
  } catch (_) {}

  function appendLog(rec) {
    sessionLog.push({ ts: Date.now(), t_ms: relMs(), ...rec });
    if (sessionLog.length > 500) sessionLog = sessionLog.slice(-500);
    try { localStorage.setItem(LOG_KEY, formatSessionJsonl(sessionLog)); } catch (_) {}
  }

  function getSnapshot() {
    if (typeof ex.coach_w_snapshot !== 'function') return null;
    const len = ex.coach_w_snapshot();
    const raw = readStr(ex.coach_w_json_ptr(), len);
    try { return JSON.parse(raw); } catch (_) { return { raw }; }
  }

  function getHintText(level) {
    if (typeof ex.coach_w_get_hint !== 'function') return '';
    const len = ex.coach_w_get_hint(relMs(), level);
    return readStr(ex.coach_w_hint_ptr(), len);
  }

  const tutor = createTutorClient();
  let curHintLevel = 0;
  let lastActionMs = Date.now();

  /* Attach quantised pointer sampler (never records raw pixels) */
  const sampler = createPointerSampler({
    onSample: ({ t_ms, kind, panel, cell }) => {
      lastActionMs = Date.now();
      if (typeof ex.coach_ptr === 'function') {
        ex.coach_ptr(t_ms >>> 0, kind >>> 0, panel >>> 0, cell >>> 0);
      }
    },
  });
  sampler.attach(document);

  /* Event-driven idle check (every 10s, never per frame) */
  const idleTimer = setInterval(() => {
    const idleSec = Math.floor((Date.now() - lastActionMs) / 1000);
    if (idleSec >= 15 && typeof ex.coach_w_on_idle === 'function') {
      ex.coach_w_on_idle(relMs(), idleSec);
      renderCoachStrip();
    }
  }, 10000);

  /* DOM refs */
  const bubbleEl = document.getElementById('coach-bubble');
  const bubbleTxt = document.getElementById('coach-bubble-txt');
  const hintBtn = document.getElementById('coach-hint-btn');
  const askBtn = document.getElementById('coach-ask-btn');
  const nextBtn = document.getElementById('coach-next-btn');
  const monBadge = document.getElementById('coach-mon-badge');

  /* Settings DOM refs */
  const modeSel = document.getElementById('coach-tutor-mode');
  const urlInp = document.getElementById('coach-tutor-url');
  const modelInp = document.getElementById('coach-tutor-model');
  const saveCfgBtn = document.getElementById('coach-tutor-save');
  const payloadPre = document.getElementById('coach-payload-preview');
  const exportBtn = document.getElementById('coach-log-export');
  const importInp = document.getElementById('coach-log-import');
  const cfgStatus = document.getElementById('coach-tutor-status');

  function syncSettingsUI() {
    const cfg = tutor.getConfig();
    if (modeSel) modeSel.value = cfg.mode;
    if (urlInp) urlInp.value = cfg.url;
    if (modelInp) modelInp.value = cfg.model;
    if (askBtn) askBtn.textContent = cfg.mode === 'off' ? '🤖 Bot Hint' : '🤖 Ask Bot (AI)';
  }

  function showBubble(msg, isAi = false) {
    if (!bubbleEl || !bubbleTxt) return;
    bubbleEl.hidden = false;
    bubbleEl.classList.toggle('is-ai', Boolean(isAi));
    bubbleTxt.textContent = msg;
  }

  function renderCoachStrip() {
    const snap = getSnapshot();
    if (!snap) return;
    const mons = snap.monitors || 0;
    if (monBadge) {
      const tags = [];
      if (mons & 1) tags.push('Need a nudge?');
      if (mons & 2) tags.push('Try a smaller step');
      if (mons & 4) tags.push('On a roll!');
      if (mons & 8) tags.push('Save check');
      monBadge.textContent = tags.join(' · ');
      monBadge.hidden = tags.length === 0;
    }
    if (nextBtn) {
      const nm = snap.next_move;
      if (nm && nm.label) {
        nextBtn.textContent = `Next: ${nm.label} →`;
        nextBtn.dataset.nodeId = String(nm.id);
        nextBtn.dataset.nodeKind = String(nm.kind || '');
        nextBtn.dataset.nodeRef = String(nm.ref_id ?? '');
        nextBtn.hidden = false;
      } else {
        nextBtn.hidden = true;
      }
    }
    if (hintBtn) {
      const nextLv = Math.min(4, curHintLevel + 1);
      hintBtn.textContent = `💡 Hint ${nextLv}/4`;
    }
  }

  if (hintBtn) {
    hintBtn.addEventListener('click', () => {
      lastActionMs = Date.now();
      curHintLevel = curHintLevel >= 4 ? 1 : curHintLevel + 1;
      const text = getHintText(curHintLevel);
      showBubble(`Hint ${curHintLevel}/4: ${text}`, false);
      appendLog({ event: 'hint', level: curHintLevel, text });
      renderCoachStrip();
    });
  }

  if (askBtn) {
    askBtn.addEventListener('click', async () => {
      lastActionMs = Date.now();
      const lv = Math.max(1, Math.min(4, curHintLevel || 1));
      const canned = getHintText(lv);
      const snap = getSnapshot();
      const op = extractGroundingOp(snap);
      const cfg = tutor.getConfig();
      if (cfg.mode === 'off') {
        showBubble(`🤖 ${canned}`, false);
        appendLog({ event: 'ask_canned', level: lv });
        return;
      }
      const preview = buildTutorPayload(snap, op, canned, cfg);
      if (payloadPre) payloadPre.textContent = JSON.stringify(preview, null, 2);
      showBubble('🤖 Thinking…', true);
      const res = await tutor.ask({ snapshot: snap, groundingOp: op, cannedHint: canned });
      if (res.reason === 'rate_limited') {
        showBubble(`🤖 ${canned} (AI cooldown ${res.waitSec}s)`, false);
      } else {
        showBubble(`🤖 ${res.text}`, !res.fallback);
      }
      appendLog({ event: 'ask_llm', fallback: Boolean(res.fallback), reason: res.reason });
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      lastActionMs = Date.now();
      const snap = getSnapshot();
      if (snap && snap.next_move && typeof onNavigateNode === 'function') {
        onNavigateNode(snap.next_move);
      }
    });
  }

  if (saveCfgBtn) {
    saveCfgBtn.addEventListener('click', () => {
      const cfg = tutor.setConfig({
        mode: modeSel ? modeSel.value : 'off',
        url: urlInp ? urlInp.value : OLLAMA_DEFAULT_URL,
        model: modelInp ? modelInp.value : OLLAMA_DEFAULT_MODEL,
      });
      syncSettingsUI();
      if (cfgStatus) {
        cfgStatus.textContent = cfg.mode === 'off'
          ? 'Tutor disabled (100% offline).'
          : `Saved (${cfg.mode}: ${cfg.model}).`;
      }
      const snap = getSnapshot();
      if (payloadPre && snap) {
        const canned = getHintText(1);
        payloadPre.textContent = JSON.stringify(
          buildTutorPayload(snap, extractGroundingOp(snap), canned, cfg),
          null,
          2
        );
      }
    });
  }

  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const snap = getSnapshot();
      if (snap) appendLog({ event: 'snapshot', snapshot: snap });
      const blob = new Blob([formatSessionJsonl(sessionLog)], { type: 'application/x-ndjson' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `burnout-coach-${Date.now()}.jsonl`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  if (importInp) {
    importInp.addEventListener('change', async () => {
      const file = importInp.files?.[0];
      if (!file) return;
      const text = await file.text();
      const parsed = parseSessionJsonl(text);
      sessionLog = parsed.slice(-500);
      try { localStorage.setItem(LOG_KEY, formatSessionJsonl(sessionLog)); } catch (_) {}
      if (cfgStatus) cfgStatus.textContent = `Imported ${parsed.length} session log entries.`;
    });
  }

  syncSettingsUI();
  renderCoachStrip();

  return {
    onRun() {
      lastActionMs = Date.now();
      if (typeof ex.coach_w_on_run === 'function') ex.coach_w_on_run(relMs());
      savePKnow(ex);
      const snap = getSnapshot();
      appendLog({ event: 'run', region: snap?.cur_region, d: snap?.d, monitors: snap?.monitors });
      renderCoachStrip();
    },
    onPurchase(uid, cost) {
      lastActionMs = Date.now();
      if (typeof ex.coach_w_on_purchase === 'function') ex.coach_w_on_purchase(relMs(), uid >>> 0, cost >>> 0);
      savePKnow(ex);
      appendLog({ event: 'purchase', uid, cost });
      renderCoachStrip();
    },
    onLessonDone(ch) {
      lastActionMs = Date.now();
      if (typeof ex.coach_w_on_lesson === 'function') ex.coach_w_on_lesson(relMs(), ch >>> 0);
      savePKnow(ex);
      appendLog({ event: 'lesson', chapter: ch });
      renderCoachStrip();
    },
    onRegionChanged() {
      curHintLevel = 0;
      if (bubbleEl) bubbleEl.hidden = true;
      renderCoachStrip();
    },
    sync() {
      if (typeof ex.coach_w_sync === 'function') ex.coach_w_sync(0);
      renderCoachStrip();
    },
    getSnapshot,
    destroy() { clearInterval(idleTimer); },
  };
}
