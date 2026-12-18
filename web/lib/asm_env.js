/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause
 *
 * Reusable Standardised WASM Code Execution & Canvas Rendering Library.
 * Backed by core/asm_env.c -> web/asm_env.wasm (freestanding C99, zero heap).
 *
 * Exports:
 *   - ASM_UNIT, ASM_STATUS, ASM_STATUS_NAMES
 *   - AsmEnv (headless typed WASM engine instance)
 *   - mountAsmCanvas(hostEl, opts) (reusable HiDPI Canvas2D component)
 *   - createAsmCanvasEnv(canvasEl, opts) (attach to an existing <canvas>) */

export const ASM_UNIT = Object.freeze({
  BIT:    1,
  CRUMB:  2,
  NIBBLE: 4,
  BYTE:   8,
  HALF:   16,
  WORD:   32,
});

export const ASM_STATUS = Object.freeze({
  READY:     0,
  RUNNING:   1,
  HALTED:    2,
  MATCH:     3,
  MISMATCH:  4,
  PARSE_ERR: 5,
  STEP_CAP:  6,
});

export const ASM_STATUS_NAMES = Object.freeze([
  'READY', 'RUNNING', 'HALTED', 'MATCH', 'MISMATCH', 'PARSE_ERR', 'STEP_CAP',
]);

const CMD_RECT_FILL   = 1;
const CMD_RECT_STROKE = 2;
const CMD_LINE        = 3;
const CMD_TEXT        = 4;
const CMD_STRIDE_I32  = 8; /* 32 bytes per AsmDrawCmd */

const FONT_STACK = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

const DEFAULT_WASM_URL = new URL('../asm_env.wasm?v=20261218.133', import.meta.url).href;

/* Cache compiled WebAssembly.Module per URL so every execution window
 * instantiates an isolated WASM instance in < 1 ms with zero re-fetch. */
const moduleCache = new Map();

export function loadAsmEnvModule(wasmUrl = DEFAULT_WASM_URL) {
  const key = String(wasmUrl || DEFAULT_WASM_URL);
  if (!moduleCache.has(key)) {
    const p = (async () => {
      const resp = await fetch(key, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`Failed to fetch ${key}: ${resp.status}`);
      if (typeof WebAssembly.compileStreaming === 'function') {
        try {
          return await WebAssembly.compileStreaming(resp.clone());
        } catch (_) {
          /* Fallback when server omits application/wasm MIME type */
        }
      }
      const bytes = await resp.arrayBuffer();
      return WebAssembly.compile(bytes);
    })();
    moduleCache.set(key, p);
  }
  return moduleCache.get(key);
}

export function isDarkTheme() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  const t = (el.dataset.theme || '').toLowerCase();
  const bt = (el.dataset.burnoutTheme || '').toLowerCase();
  return t === 'dark' || bt === 'dark' || bt === 'crt' || bt === 'amber' || bt === 'phosphor';
}

function rgbaString(c) {
  const r = (c >>> 24) & 0xff;
  const g = (c >>> 16) & 0xff;
  const b = (c >>> 8)  & 0xff;
  const a = (c & 0xff) / 255;
  return a >= 0.996 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

export class AsmEnv {
  constructor(instance) {
    this.instance = instance;
    this.ex = instance.exports;
    this.mem = this.ex.memory;
    this.ex.asm_env_init();
  }

  static async create(wasmUrl = DEFAULT_WASM_URL) {
    const mod = await loadAsmEnvModule(wasmUrl);
    const inst = await WebAssembly.instantiate(mod);
    return new AsmEnv(inst);
  }

  configure({ unitBits = ASM_UNIT.BYTE, targetReg = 10, badVal = 0, goodVal = 0, initRegs = null, initMem = null } = {}) {
    this.ex.asm_env_configure(unitBits | 0, targetReg | 0, badVal >>> 0, goodVal >>> 0);
    if (Array.isArray(initRegs)) {
      for (const [r, v] of initRegs) this.ex.asm_env_set_init_reg(r | 0, v >>> 0);
    }
    if (Array.isArray(initMem)) {
      for (const [idx, v] of initMem) this.ex.asm_env_set_init_mem(idx | 0, v >>> 0);
    }
    this.ex.asm_env_reset();
  }

  setSource(text) {
    const encoded = textEncoder.encode(String(text || ''));
    const cap = this.ex.asm_env_src_cap() >>> 0;
    const len = Math.min(encoded.length, cap - 1);
    const ptr = this.ex.asm_env_src_ptr() >>> 0;
    new Uint8Array(this.mem.buffer, ptr, len).set(encoded.subarray(0, len));
    return this.ex.asm_env_set_source(len);
  }

  reset() { this.ex.asm_env_reset(); }
  step() { return this.ex.asm_env_step(); }
  run(maxSteps = 64) { return this.ex.asm_env_run(maxSteps | 0); }
  selectTrace(idx) { this.ex.asm_env_select_trace(idx | 0); }
  reg(r) { return this.ex.asm_env_reg(r | 0) >>> 0; }
  hitTest(x, y) { return this.ex.asm_env_hit_test(x | 0, y | 0); }

  getTelemetry() {
    const ex = this.ex;
    return {
      status:        ex.asm_env_status(),
      unit:          ex.asm_env_unit(),
      pc:            ex.asm_env_pc(),
      tokenCount:    ex.asm_env_token_count(),
      insnCount:     ex.asm_env_insn_count(),
      errorCount:    ex.asm_env_error_count(),
      errorLine:     ex.asm_env_error_line(),
      traceCount:    ex.asm_env_trace_count(),
      selectedTrace: ex.asm_env_selected_trace(),
      outVal:        ex.asm_env_out_val() >>> 0,
      diffMask:      ex.asm_env_diff_mask() >>> 0,
    };
  }

  blitToCanvas(canvasEl, flags = 0) {
    const ex = this.ex;
    const cssWidth = Math.max(280, Math.floor(canvasEl.clientWidth || canvasEl.parentElement?.clientWidth || 360));
    const cmdCount = ex.asm_env_build_frame(cssWidth, flags | 0);
    const cssHeight = Math.max(120, ex.asm_env_frame_height());
    const dpr = Math.min(3, (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1);

    const backingW = Math.round(cssWidth * dpr);
    const backingH = Math.round(cssHeight * dpr);
    if (canvasEl.width !== backingW || canvasEl.height !== backingH) {
      canvasEl.width = backingW;
      canvasEl.height = backingH;
    }
    canvasEl.style.width = `${cssWidth}px`;
    canvasEl.style.height = `${cssHeight}px`;

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = 'middle';

    const cmdPtr = ex.asm_env_cmd_ptr() >>> 0;
    const txtPtr = ex.asm_env_text_ptr() >>> 0;
    const i32 = new Int32Array(this.mem.buffer, cmdPtr, cmdCount * CMD_STRIDE_I32);
    const u32 = new Uint32Array(this.mem.buffer, cmdPtr, cmdCount * CMD_STRIDE_I32);
    const bytes = new Uint8Array(this.mem.buffer);

    for (let i = 0; i < cmdCount; i++) {
      const base = i * CMD_STRIDE_I32;
      const kind = i32[base];
      const x    = i32[base + 1];
      const y    = i32[base + 2];
      const w    = i32[base + 3];
      const h    = i32[base + 4];
      const col  = u32[base + 5];

      if (kind === CMD_RECT_FILL) {
        ctx.fillStyle = rgbaString(col);
        ctx.fillRect(x, y, w, h);
      } else if (kind === CMD_RECT_STROKE) {
        ctx.strokeStyle = rgbaString(col);
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
      } else if (kind === CMD_LINE) {
        ctx.strokeStyle = rgbaString(col);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, y + 0.5);
        ctx.lineTo(w + 0.5, h + 0.5);
        ctx.stroke();
      } else if (kind === CMD_TEXT) {
        const off = u32[base + 6];
        const packed = u32[base + 7];
        const len = packed & 0xffff;
        const bold = (packed & (1 << 16)) !== 0;
        const center = (packed & (1 << 17)) !== 0;
        const right = (packed & (1 << 18)) !== 0;
        const fontPx = ((packed >>> 20) & 0xff) || 12;

        ctx.fillStyle = rgbaString(col);
        ctx.font = `${bold ? '700 ' : '400 '}${fontPx}px ${FONT_STACK}`;
        ctx.textAlign = center ? 'center' : (right ? 'right' : 'left');
        const str = textDecoder.decode(bytes.subarray(txtPtr + off, txtPtr + off + len));
        ctx.fillText(str, x, y);
      }
    }
  }
}

/**
 * Attach a standardised WASM execution environment to an existing <canvas>.
 */
export async function createAsmCanvasEnv(canvasEl, opts = {}) {
  const env = await AsmEnv.create(opts.wasmUrl || DEFAULT_WASM_URL);
  let darkOverride = typeof opts.darkMode === 'boolean' ? opts.darkMode : null;
  let showLexer = opts.showLexer !== undefined ? Boolean(opts.showLexer) : true;
  let hideBits = Boolean(opts.hideBits);
  const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : null;
  const onTraceSelect = typeof opts.onTraceSelect === 'function' ? opts.onTraceSelect : null;

  function resolveDark() {
    return darkOverride !== null ? darkOverride : isDarkTheme();
  }

  function notify() {
    if (onStateChange) onStateChange(env.getTelemetry());
  }

  function render() {
    const flags = (resolveDark() ? 1 : 0) | (showLexer ? 2 : 0) | (hideBits ? 4 : 0);
    env.blitToCanvas(canvasEl, flags);
  }

  function setConfig(cfg = {}) {
    env.configure(cfg);
    render();
    notify();
  }

  function setSource(text) {
    env.setSource(text);
    render();
    notify();
  }

  function sync(spec = {}) {
    if (typeof spec.darkMode === 'boolean') darkOverride = spec.darkMode;
    if (typeof spec.showLexer === 'boolean') showLexer = spec.showLexer;
    if (typeof spec.hideBits === 'boolean') hideBits = spec.hideBits;
    env.configure({
      unitBits:  spec.unitBits  ?? ASM_UNIT.BYTE,
      targetReg: spec.targetReg ?? 10,
      badVal:    spec.badVal    ?? 0,
      goodVal:   spec.goodVal   ?? 0,
      initRegs:  spec.initRegs  ?? null,
      initMem:   spec.initMem   ?? null,
    });
    if (spec.source !== undefined) env.setSource(spec.source);
    if (typeof spec.runSteps === 'number' && spec.runSteps > 0) {
      env.run(spec.runSteps);
    }
    if (typeof spec.selectedTrace === 'number') {
      env.selectTrace(spec.selectedTrace);
    }
    render();
    notify();
  }

  function step() { env.step(); render(); notify(); }
  function run(maxSteps = 64) { env.run(maxSteps); render(); notify(); }
  function reset() { env.reset(); render(); notify(); }
  function selectTrace(idx) { env.selectTrace(idx); render(); notify(); }
  function setDarkMode(isDark) { darkOverride = isDark === null ? null : Boolean(isDark); render(); }
  function getTelemetry() { return env.getTelemetry(); }

  function handleCanvasClick(ev) {
    const rect = canvasEl.getBoundingClientRect();
    const x = Math.round(ev.clientX - rect.left);
    const y = Math.round(ev.clientY - rect.top);
    const hit = env.hitTest(x, y);
    if (hit >= 0) {
      env.selectTrace(hit);
      render();
      notify();
      if (onTraceSelect) onTraceSelect(hit, env.getTelemetry());
    }
  }

  canvasEl.addEventListener('click', handleCanvasClick);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => render()) : null;
  if (ro) ro.observe(canvasEl.parentElement || canvasEl);

  let mo = null;
  if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
    mo = new MutationObserver(() => {
      if (darkOverride === null) render();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-burnout-theme'] });
  }

  function destroy() {
    canvasEl.removeEventListener('click', handleCanvasClick);
    if (ro) ro.disconnect();
    if (mo) mo.disconnect();
  }

  return {
    env,
    canvas: canvasEl,
    setConfig,
    setSource,
    sync,
    step,
    run,
    reset,
    selectTrace,
    setDarkMode,
    getTelemetry,
    render,
    destroy,
  };
}

/**
 * Mount a reusable WASM execution canvas inside any host container element.
 * Safe to call synchronously before WASM finishes compiling; calls to .sync()
 * before ready are queued and applied immediately once instantiated.
 */
export function mountAsmCanvas(hostEl, opts = {}) {
  let canvas = hostEl.querySelector('canvas.asm-env-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'asm-env-canvas';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.cursor = 'pointer';
    hostEl.replaceChildren(canvas);
  }

  let controller = null;
  let pendingSync = null;
  let destroyed = false;

  const ready = createAsmCanvasEnv(canvas, { showLexer: false, ...opts }).then((ctrl) => {
    if (destroyed) {
      ctrl.destroy();
      return null;
    }
    controller = ctrl;
    if (pendingSync) {
      controller.sync(pendingSync);
      pendingSync = null;
    }
    return controller;
  }).catch(() => null);

  return {
    canvas,
    ready,
    sync(spec) {
      if (controller) controller.sync(spec);
      else pendingSync = spec;
    },
    step() { if (controller) controller.step(); },
    run(maxSteps = 64) { if (controller) controller.run(maxSteps); },
    reset() { if (controller) controller.reset(); },
    selectTrace(idx) { if (controller) controller.selectTrace(idx); },
    setDarkMode(v) { if (controller) controller.setDarkMode(v); },
    getTelemetry() { return controller ? controller.getTelemetry() : null; },
    render() { if (controller) controller.render(); },
    destroy() {
      destroyed = true;
      if (controller) controller.destroy();
      controller = null;
    },
  };
}
