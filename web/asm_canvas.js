/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause
 *
 * Thin, zero-logic HiDPI Canvas2D blitter for core/asm_env.c (web/asm_env.wasm).
 * All lexing, unit-type masking, RV32I execution, trace recording, layout,
 * and hit-testing live in strongly-typed freestanding C99/WASM. */

const CMD_RECT_FILL   = 1;
const CMD_RECT_STROKE = 2;
const CMD_LINE        = 3;
const CMD_TEXT        = 4;
const CMD_STRIDE_I32  = 8; /* 32 bytes per AsmDrawCmd */

const FONT_STACK = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function rgbaString(c) {
  const r = (c >>> 24) & 0xff;
  const g = (c >>> 16) & 0xff;
  const b = (c >>> 8)  & 0xff;
  const a = (c & 0xff) / 255;
  return a >= 0.996 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

async function loadAsmEnvModule(wasmUrl) {
  const resp = await fetch(wasmUrl, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`Failed to fetch ${wasmUrl}: ${resp.status}`);
  if (typeof WebAssembly.instantiateStreaming === 'function') {
    try {
      const res = await WebAssembly.instantiateStreaming(resp.clone());
      return res.instance;
    } catch (_) {
      /* Fallback when dev server omits application/wasm MIME type */
    }
  }
  const bytes = await resp.arrayBuffer();
  const res = await WebAssembly.instantiate(bytes);
  return res.instance;
}

export async function createAsmCanvasEnv(canvasEl, opts = {}) {
  const wasmUrl = opts.wasmUrl || 'asm_env.wasm?v=20261218.131';
  const instance = await loadAsmEnvModule(wasmUrl);
  const ex = instance.exports;
  const mem = ex.memory;

  ex.asm_env_init();

  let darkMode = Boolean(opts.darkMode);
  let onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : null;

  function notify() {
    if (onStateChange) onStateChange(getTelemetry());
  }

  function getTelemetry() {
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

  function render() {
    const cssWidth = Math.max(300, Math.floor(canvasEl.clientWidth || canvasEl.parentElement?.clientWidth || 360));
    const cmdCount = ex.asm_env_build_frame(cssWidth, darkMode ? 1 : 0);
    const cssHeight = Math.max(120, ex.asm_env_frame_height());
    const dpr = Math.min(3, window.devicePixelRatio || 1);

    const backingW = Math.round(cssWidth * dpr);
    const backingH = Math.round(cssHeight * dpr);
    if (canvasEl.width !== backingW || canvasEl.height !== backingH) {
      canvasEl.width = backingW;
      canvasEl.height = backingH;
    }
    canvasEl.style.width = `${cssWidth}px`;
    canvasEl.style.height = `${cssHeight}px`;

    const ctx = canvasEl.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = 'top';

    const cmdPtr = ex.asm_env_cmd_ptr() >>> 0;
    const txtPtr = ex.asm_env_text_ptr() >>> 0;
    const i32 = new Int32Array(mem.buffer, cmdPtr, cmdCount * CMD_STRIDE_I32);
    const u32 = new Uint32Array(mem.buffer, cmdPtr, cmdCount * CMD_STRIDE_I32);
    const bytes = new Uint8Array(mem.buffer);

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

  function setConfig(cfg = {}) {
    const unitBits  = cfg.unitBits  ?? 8;
    const targetReg = cfg.targetReg ?? 10;
    const badVal    = (cfg.badVal   ?? 0) >>> 0;
    const goodVal   = (cfg.goodVal  ?? 0) >>> 0;
    ex.asm_env_configure(unitBits, targetReg, badVal, goodVal);
    if (Array.isArray(cfg.initRegs)) {
      for (const [r, v] of cfg.initRegs) ex.asm_env_set_init_reg(r | 0, v >>> 0);
    }
    if (Array.isArray(cfg.initMem)) {
      for (const [idx, v] of cfg.initMem) ex.asm_env_set_init_mem(idx | 0, v >>> 0);
    }
    ex.asm_env_reset();
    render();
    notify();
  }

  function setSource(text) {
    const encoded = textEncoder.encode(String(text || ''));
    const cap = ex.asm_env_src_cap() >>> 0;
    const len = Math.min(encoded.length, cap - 1);
    const ptr = ex.asm_env_src_ptr() >>> 0;
    new Uint8Array(mem.buffer, ptr, len).set(encoded.subarray(0, len));
    ex.asm_env_set_source(len);
    render();
    notify();
  }

  function step() {
    ex.asm_env_step();
    render();
    notify();
  }

  function run(maxSteps = 64) {
    ex.asm_env_run(maxSteps | 0);
    render();
    notify();
  }

  function reset() {
    ex.asm_env_reset();
    render();
    notify();
  }

  function selectTrace(idx) {
    ex.asm_env_select_trace(idx | 0);
    render();
    notify();
  }

  function setDarkMode(isDark) {
    darkMode = Boolean(isDark);
    render();
  }

  function handleCanvasClick(ev) {
    const rect = canvasEl.getBoundingClientRect();
    const x = Math.round(ev.clientX - rect.left);
    const y = Math.round(ev.clientY - rect.top);
    const hit = ex.asm_env_hit_test(x, y);
    if (hit >= 0) {
      ex.asm_env_select_trace(hit);
      render();
      notify();
    }
  }

  canvasEl.addEventListener('click', handleCanvasClick);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => render()) : null;
  if (ro) ro.observe(canvasEl.parentElement || canvasEl);

  function destroy() {
    canvasEl.removeEventListener('click', handleCanvasClick);
    if (ro) ro.disconnect();
  }

  return {
    setConfig,
    setSource,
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
