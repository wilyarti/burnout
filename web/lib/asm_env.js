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
const CMD_LED_DISC    = 5;
const CMD_STRIDE_I32  = 8; /* 32 bytes per AsmDrawCmd */

const FONT_STACK = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

const DEFAULT_WASM_URL = new URL('../asm_env.wasm?v=20261227.317', import.meta.url).href;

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


/* ---------- Neon Bloom Disc Renderer & Palettes (from radio-browser-mono core/vis/vis_core.c) ---------- */
const DISC_LUT_N = 256;
const gDiscSqrt = new Float32Array(DISC_LUT_N);
const gDiscHot  = new Uint16Array(DISC_LUT_N);
const gDiscGlow = new Uint16Array(DISC_LUT_N);
let gDiscLutReady = false;

function initDiscLut() {
  if (gDiscLutReady) return;
  const invGlowRatio = 1.0 / 2.15;
  const coreRatio    = 0.62 * invGlowRatio;
  const invCoreRatio = 1.0 / coreRatio;
  const invOuterSpan = 1.0 / (1.0 - invGlowRatio);

  for (let i = 0; i < DISC_LUT_N; i++) {
    const dn = Math.sqrt(i / (DISC_LUT_N - 1));
    gDiscSqrt[i] = dn;

    if (dn < coreRatio) {
      const u = 1.0 - dn * invCoreRatio;
      const h = Math.round(u * u * 0.42 * 256.0);
      gDiscHot[i] = h < 0 ? 0 : (h > 256 ? 256 : h);
    } else {
      gDiscHot[i] = 0;
    }

    if (dn >= invGlowRatio) {
      const u = Math.max(0.0, 1.0 - (dn - invGlowRatio) * invOuterSpan);
      const g = Math.round(u * u * 0.44 * 256.0);
      gDiscGlow[i] = g < 0 ? 0 : (g > 256 ? 256 : g);
    } else {
      gDiscGlow[i] = 0;
    }
  }
  gDiscLutReady = true;
}

function fillDiscAA(rgba32, w, h, cx, cy, r, cr, cg, cb) {
  if (r <= 0.1) return;
  if (!gDiscLutReady) initDiscLut();

  const rGlow  = r * 2.15;
  const rGlow2 = rGlow * rGlow;
  let x0 = Math.floor(cx - rGlow - 1.0);
  let y0 = Math.floor(cy - rGlow - 1.0);
  let x1 = Math.ceil(cx + rGlow + 1.0);
  let y1 = Math.ceil(cy + rGlow + 1.0);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 >= w) x1 = w - 1;
  if (y1 >= h) y1 = h - 1;

  const rIn  = Math.max(0.0, r - 0.65);
  const rOut = r + 0.65;
  const rIn2  = rIn * rIn;
  const rOut2 = rOut * rOut;
  const invRGlow2Lut = (DISC_LUT_N - 1) / rGlow2;
  const invAA256 = 256.0 / Math.max(1e-4, rOut - rIn);

  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5) - cy;
    const dy2 = dy * dy;
    const rowOff = y * w;

    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) - cx;
      const d2 = dx * dx + dy2;
      if (d2 >= rGlow2) continue;

      let idx = (d2 * invRGlow2Lut) | 0;
      if (idx >= DISC_LUT_N) idx = DISC_LUT_N - 1;

      if (d2 <= rIn2) {
        let sr = cr, sg = cg, sb = cb;
        const hot = gDiscHot[idx];
        if (hot > 0) {
          sr += ((255 - sr) * hot) >> 8;
          sg += ((255 - sg) * hot) >> 8;
          sb += ((255 - sb) * hot) >> 8;
        }
        rgba32[rowOff + x] = (0xFF000000 | ((sb > 255 ? 255 : sb) << 16) | ((sg > 255 ? 255 : sg) << 8) | (sr > 255 ? 255 : sr)) >>> 0;
      } else if (d2 <= rOut2) {
        let sr = cr, sg = cg, sb = cb;
        const hot = gDiscHot[idx];
        if (hot > 0) {
          sr += ((255 - sr) * hot) >> 8;
          sg += ((255 - sg) * hot) >> 8;
          sb += ((255 - sb) * hot) >> 8;
        }
        const d = rGlow * gDiscSqrt[idx];
        let alpha = ((rOut - d) * invAA256) | 0;
        if (alpha < 0) alpha = 0;
        else if (alpha > 256) alpha = 256;
        const dst = rgba32[rowOff + x];
        const dr = dst & 0xFF;
        const dg = (dst >>> 8) & 0xFF;
        const db = (dst >>> 16) & 0xFF;
        const nr = dr + (((sr - dr) * alpha) >> 8);
        const ng = dg + (((sg - dg) * alpha) >> 8);
        const nb = db + (((sb - db) * alpha) >> 8);
        rgba32[rowOff + x] = (0xFF000000 | ((nb < 0 ? 0 : nb > 255 ? 255 : nb) << 16) | ((ng < 0 ? 0 : ng > 255 ? 255 : ng) << 8) | (nr < 0 ? 0 : nr > 255 ? 255 : nr)) >>> 0;
      } else {
        const glow = gDiscGlow[idx];
        if (glow > 0) {
          const dst = rgba32[rowOff + x];
          let dr = (dst & 0xFF) + ((cr * glow) >> 8);
          let dg = ((dst >>> 8) & 0xFF) + ((cg * glow) >> 8);
          let db = ((dst >>> 16) & 0xFF) + ((cb * glow) >> 8);
          if (dr > 255) dr = 255;
          if (dg > 255) dg = 255;
          if (db > 255) db = 255;
          rgba32[rowOff + x] = (0xFF000000 | (db << 16) | (dg << 8) | dr) >>> 0;
        }
      }
    }
  }
}

export const VIS_PAL_NAMES = Object.freeze([
  'neon-rainbow', 'neon-cyber', 'neon-acid', 'neon-plasma', 'neon-sunset',
]);

function rgbaString(c) {
  const r = (c >>> 24) & 0xff;
  const g = (c >>> 16) & 0xff;
  const b = (c >>> 8)  & 0xff;
  const a = (c & 0xff) / 255;
  return a >= 0.996 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

/* Map core/asm_env.c fixed RGBA constants onto the active BURNOUT theme palette */
const ASM_THEME_PALETTES = Object.freeze({
  dracula: {
    light: false,
    0x070A10FF: 0x282A36FF, /* bg */
    0x101624FF: 0x21222CFF, /* header / surf2 */
    0x243044FF: 0x44475AFF, /* border */
    0xE6EDF7FF: 0xF8F8F2FF, /* text */
    0x8B98AEFF: 0x9AA7D6FF, /* dim */
    0x2E6CE6FF: 0xBD93F9FF, /* accent pill */
    0xFFFFFFFF: 0x1E1F29FF, /* pill text */
    0x39FF14FF: 0x50FA7BFF, /* ok / green */
    0x0A2E14FF: 0x1F3A2BFF, /* ok bg */
    0xFF1E3CFF: 0xFF5555FF, /* err / red */
    0x3D0A14FF: 0x44222BFF, /* err bg */
    0xFFE600FF: 0xF1FA8CFF, /* warn / yellow */
    0x2B2105FF: 0x3D3725FF, /* warn bg */
    0x00FFF5FF: 0x8BE9FDFF, /* cyan */
    0xFF5500FF: 0xFFB86CFF, /* orange / PC */
    0xC084FCFF: 0xBD93F9FF, /* sym */
    0x2DD4BFFF: 0xFF79C6FF, /* reg */
    0x380E18FF: 0x343746FF, /* unlit LED */
    0x475569FF: 0x6272A4FF, /* unused row txt */
    0x1A2230FF: 0x2E303EFF, /* unused row LED */
  },
  synthwave: {
    light: false,
    0x070A10FF: 0x241B2FFF,
    0x101624FF: 0x171520FF,
    0x243044FF: 0x463465FF,
    0xE6EDF7FF: 0xF4EEE4FF,
    0x8B98AEFF: 0xB6B1B1FF,
    0x2E6CE6FF: 0xFF7EDBFF,
    0xFFFFFFFF: 0x171520FF,
    0x39FF14FF: 0x72F1B8FF,
    0x0A2E14FF: 0x1B3834FF,
    0xFF1E3CFF: 0xFE4450FF,
    0x3D0A14FF: 0x441928FF,
    0xFFE600FF: 0xFEDE5DFF,
    0x2B2105FF: 0x3B2E1CFF,
    0x00FFF5FF: 0x36F9F6FF,
    0xFF5500FF: 0xF97E72FF,
    0xC084FCFF: 0xFF7EDBFF,
    0x2DD4BFFF: 0x36F9F6FF,
    0x380E18FF: 0x34294FFF,
    0x475569FF: 0x848BBDFF,
    0x1A2230FF: 0x2A2139FF,
  },
  nuklear: {
    light: false,
    0x070A10FF: 0x1F2327FF,
    0x101624FF: 0x2C3136FF,
    0x243044FF: 0x3E454DFF,
    0xE6EDF7FF: 0xD6DCE2FF,
    0x8B98AEFF: 0x909AA4FF,
    0x2E6CE6FF: 0x2E5D84FF,
    0xFFFFFFFF: 0xF2F6FAFF,
    0x39FF14FF: 0x58C98AFF,
    0x0A2E14FF: 0x1B3328FF,
    0xFF1E3CFF: 0xE86B7AFF,
    0x3D0A14FF: 0x3A1D22FF,
    0xFFE600FF: 0xE2A94BFF,
    0x2B2105FF: 0x3B2D18FF,
    0x00FFF5FF: 0x54D8EDFF,
    0xFF5500FF: 0xE2A94BFF,
    0xC084FCFF: 0x9FB8F5FF,
    0x2DD4BFFF: 0x7DB8F0FF,
    0x380E18FF: 0x2C3136FF,
    0x475569FF: 0x6C757DFF,
    0x1A2230FF: 0x282D32FF,
  },
  simple: {
    light: true,
    0x070A10FF: 0xFFFFFFFF,
    0x101624FF: 0xF8FAFCFF,
    0x243044FF: 0xD8E0EAFF,
    0xE6EDF7FF: 0x111827FF,
    0x8B98AEFF: 0x64748BFF,
    0x2E6CE6FF: 0x2563EBFF,
    0xFFFFFFFF: 0xFFFFFFFF,
    0x39FF14FF: 0x16A34AFF,
    0x0A2E14FF: 0xDCFCE7FF,
    0xFF1E3CFF: 0xDC2626FF,
    0x3D0A14FF: 0xFEE2E2FF,
    0xFFE600FF: 0xD97706FF,
    0x2B2105FF: 0xFEF9C3FF,
    0x00FFF5FF: 0x0284C7FF,
    0xFF5500FF: 0xEA580CFF,
    0xC084FCFF: 0x4F46E5FF,
    0x2DD4BFFF: 0x2563EBFF,
    0x380E18FF: 0xE2E8F0FF,
    0x475569FF: 0x94A3B8FF,
    0x1A2230FF: 0xE2E8F0FF,
  },
  pastel: {
    light: true,
    0x070A10FF: 0xF7F4EEFF,
    0x101624FF: 0xEBE6DEFF,
    0x243044FF: 0xC9C0B2FF,
    0xE6EDF7FF: 0x1E2430FF,
    0x8B98AEFF: 0x5A6270FF,
    0x2E6CE6FF: 0x2E66B8FF,
    0xFFFFFFFF: 0xFFFFFFFF,
    0x39FF14FF: 0x1D7A46FF,
    0x0A2E14FF: 0xDCEFE3FF,
    0xFF1E3CFF: 0xC83E4DFF,
    0x3D0A14FF: 0xFCE8EAFF,
    0xFFE600FF: 0xB4690EFF,
    0x2B2105FF: 0xFCF2DCFF,
    0x00FFF5FF: 0x0F7485FF,
    0xFF5500FF: 0xC25B1AFF,
    0xC084FCFF: 0x5A4399FF,
    0x2DD4BFFF: 0x2E66B8FF,
    0x380E18FF: 0xDDD6C9FF,
    0x475569FF: 0x8E8578FF,
    0x1A2230FF: 0xE5DFD3FF,
  },
});

function activeAsmPalette() {
  if (typeof document === 'undefined') return null;
  const el = document.documentElement;
  const key = (el.dataset.burnoutTheme || el.dataset.theme || '').toLowerCase();
  return ASM_THEME_PALETTES[key] || null;
}

function mapThemeColor(col, pal) {
  if (!pal) return col >>> 0;
  const mapped = pal[col >>> 0];
  return mapped !== undefined ? mapped : (col >>> 0);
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

  configure({ unitBits = ASM_UNIT.BYTE, targetReg = 10, badVal = 0, goodVal = 0, initRegs = null, initMem = null, initMemGood = null, initMemAddr = null } = {}) {
    this.ex.asm_env_configure(unitBits | 0, targetReg | 0, badVal >>> 0, goodVal >>> 0);
    if (Array.isArray(initRegs)) {
      for (const [r, v] of initRegs) this.ex.asm_env_set_init_reg(r | 0, v >>> 0);
    }
    if (Array.isArray(initMem)) {
      for (const [idx, v] of initMem) this.ex.asm_env_set_init_mem(idx | 0, v >>> 0);
    }
    if (Array.isArray(initMemGood) && typeof this.ex.asm_env_set_init_mem_good === 'function') {
      for (const [idx, v] of initMemGood) this.ex.asm_env_set_init_mem_good(idx | 0, v >>> 0);
    }
    if (Array.isArray(initMemAddr) && typeof this.ex.asm_env_set_init_mem_addr === 'function') {
      for (const [addr, v] of initMemAddr) this.ex.asm_env_set_init_mem_addr(addr >>> 0, v >>> 0);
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
  setLiveState(pcBytes, stepCount = 0) {
    if (typeof this.ex.asm_env_set_live_state === 'function') {
      this.ex.asm_env_set_live_state(pcBytes >>> 0, stepCount >>> 0);
    }
  }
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

    const pal = activeAsmPalette();
    const isLight = Boolean(pal && pal.light);
    const litLeds = [];
    let bandMinY = backingH;
    let bandMaxY = 0;

    /* Pass 1: Background rects, borders, lines, and unlit recessed LED lenses */
    for (let i = 0; i < cmdCount; i++) {
      const base = i * CMD_STRIDE_I32;
      const kind = i32[base];
      const x    = i32[base + 1];
      const y    = i32[base + 2];
      const w    = i32[base + 3];
      const h    = i32[base + 4];
      const col  = mapThemeColor(u32[base + 5], pal);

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
      } else if (kind === CMD_LED_DISC) {
        const r = Math.max(1.5, w * 0.1);
        if (h === 0) {
          ctx.fillStyle = rgbaString(col);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (h === 2) {
          /* Missing 1-bit indicator: unlit core + crisp red ring showing bit needs to be turned ON */
          const offCol = mapThemeColor(0x380E18FF, pal);
          ctx.fillStyle = rgbaString(offCol);
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.2, r - 0.8), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = rgbaString(col);
          ctx.lineWidth = Math.max(1.5, r * 0.34);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (isLight) {
          /* Crisp high-contrast LED pip on light paper surfaces */
          ctx.save();
          ctx.fillStyle = rgbaString(col);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.beginPath();
          ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.34, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          const pcx = x * dpr;
          const pcy = y * dpr;
          const pr  = r * dpr;
          const halo = Math.ceil(pr * 2.15 + 2);
          if (pcy - halo < bandMinY) bandMinY = Math.max(0, Math.floor(pcy - halo));
          if (pcy + halo > bandMaxY) bandMaxY = Math.min(backingH, Math.ceil(pcy + halo));
          litLeds.push(pcx, pcy, pr, (col >>> 24) & 0xFF, (col >>> 16) & 0xFF, (col >>> 8) & 0xFF);
        }
      }
    }

    /* Pass 2: Exact 3-zone LUT neon bloom shader (white-hot core + AA rim + additive outer halo) */
    if (litLeds.length > 0 && bandMaxY > bandMinY) {
      const bandH = bandMaxY - bandMinY;
      const imgData = ctx.getImageData(0, bandMinY, backingW, bandH);
      const rgba32 = new Uint32Array(imgData.data.buffer);
      for (let j = 0; j < litLeds.length; j += 6) {
        fillDiscAA(
          rgba32, backingW, bandH,
          litLeds[j], litLeds[j + 1] - bandMinY, litLeds[j + 2],
          litLeds[j + 3], litLeds[j + 4], litLeds[j + 5]
        );
      }
      ctx.putImageData(imgData, 0, bandMinY);
    }

    /* Pass 3: Razor-sharp monospace text over the front panel */
    for (let i = 0; i < cmdCount; i++) {
      const base = i * CMD_STRIDE_I32;
      if (i32[base] !== CMD_TEXT) continue;
      const x    = i32[base + 1];
      const y    = i32[base + 2];
      const col  = mapThemeColor(u32[base + 5], pal);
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

/**
 * Attach a standardised WASM execution environment to an existing <canvas>.
 */
export async function createAsmCanvasEnv(canvasEl, opts = {}) {
  const env = await AsmEnv.create(opts.wasmUrl || DEFAULT_WASM_URL);
  let darkOverride = typeof opts.darkMode === 'boolean' ? opts.darkMode : null;
  let showLexer = opts.showLexer !== undefined ? Boolean(opts.showLexer) : true;
  let hideBits = Boolean(opts.hideBits);
  let targetIsMem = Boolean(opts.targetIsMem);
  const onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : null;
  const onTraceSelect = typeof opts.onTraceSelect === 'function' ? opts.onTraceSelect : null;

  function resolveDark() {
    return darkOverride !== null ? darkOverride : isDarkTheme();
  }

  function notify() {
    if (onStateChange) onStateChange(env.getTelemetry());
  }

  function render() {
    const flags = (resolveDark() ? 1 : 0) | (showLexer ? 2 : 0) | (hideBits ? 4 : 0) | (targetIsMem ? 8 : 0);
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
    targetIsMem = Boolean(spec.targetIsMem);
    env.configure({
      unitBits:  spec.unitBits  ?? ASM_UNIT.BYTE,
      targetReg: spec.targetReg ?? 10,
      badVal:    spec.badVal    ?? 0,
      goodVal:   spec.goodVal   ?? 0,
      initRegs:    spec.initRegs    ?? null,
      initMem:     spec.initMem     ?? null,
      initMemGood: spec.initMemGood ?? null,
      initMemAddr: spec.initMemAddr ?? null,
    });
    if (spec.source !== undefined) env.setSource(spec.source);
    if (typeof spec.runSteps === 'number' && spec.runSteps > 0) {
      env.run(spec.runSteps);
    } else if (typeof spec.livePc === 'number') {
      env.setLiveState(spec.livePc, spec.liveSteps ?? 0);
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
      render();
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
