/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause
 *
 * Interactive workbench wiring for web/asm_bench.html using web/lib/asm_env.js. */
import { createAsmCanvasEnv, ASM_STATUS_NAMES } from './lib/asm_env.js?v=20261221.211';
import {
  recordLevelUnlock, markGameCompleted, mountBayesStatusPill,
} from './bayes_engine.js?v=20261226.300';

const BENCH_SAVE_KEY = 'burnout_asm_bench_v1';

const UNITS = [
  { bits: 1,  label: 'BIT (1b)' },
  { bits: 2,  label: 'CRUMB (2b)' },
  { bits: 4,  label: 'NIBBLE (4b)' },
  { bits: 8,  label: 'BYTE (8b)' },
  { bits: 16, label: 'HALF (16b)' },
  { bits: 32, label: 'WORD (32b)' },
];

const PRESETS = [
  {
    id: 'pwr_en',
    label: 'PWR_EN (1b)',
    unitBits: 1,
    targetReg: 10,
    badVal: 0x0,
    goodVal: 0x1,
    code: '# Stage 1: Toggle PMIC PWR_EN bit\nxori a0, a0, 1\n',
  },
  {
    id: 'fault_clr',
    label: 'FAULT_CLR (4b)',
    unitBits: 4,
    targetReg: 10,
    badVal: 0xF,
    goodVal: 0x3,
    code: '# Stage 2: Mask stuck-at-1 fault rails\nandi a0, a0, 0x3\n',
  },
  {
    id: 'periph_8b',
    label: 'PERIPH_EN (8b)',
    unitBits: 8,
    targetReg: 1,
    badVal: 0xA0,
    goodVal: 0xA5,
    code: '# Ch 4: Set bits 2 and 0 in x1 (0xA0 -> 0xA5)\nori x1, x1, 0b0000_0101\n',
  },
  {
    id: 'dram_loop',
    label: 'DRAM Loop (32b)',
    unitBits: 32,
    targetReg: 10,
    badVal: 0,
    goodVal: 15,
    initMem: [[0, 5]],
    code: '# Sum 5..1 using lw, bne loop, and sw\nlw t0, 0(x0)\nli a0, 0\nloop:\nadd a0, a0, t0\naddi t0, t0, -1\nbne t0, x0, loop\nsw a0, 4(x0)\n',
  },
  {
    id: 'subroutine',
    label: 'Subroutine (16b)',
    unitBits: 16,
    targetReg: 10,
    badVal: 0x0010,
    goodVal: 0x0020,
    code: '# Call double_it via jal / ret\njal ra, double_it\nj done\ndouble_it:\nslli a0, a0, 1\nret\ndone:\nnop\n',
  },
];

async function boot() {
  const canvas = document.getElementById('ab-canvas');
  const srcEl = document.getElementById('ab-src');
  const telEl = document.getElementById('ab-telemetry');
  const presetsEl = document.getElementById('ab-presets');
  const unitsEl = document.getElementById('ab-units');
  const themeBtn = document.getElementById('ab-theme-btn');

  let dark = false;
  let activePreset = PRESETS[2];
  let activeUnit = activePreset.unitBits;
  let passedPresets = {};
  try { passedPresets = JSON.parse(localStorage.getItem(BENCH_SAVE_KEY) || '{}') || {}; } catch {}

  const env = await createAsmCanvasEnv(canvas, {
    darkMode: dark,
    onStateChange(t) {
      const stName = ASM_STATUS_NAMES[t.status] || String(t.status);
      const err = t.errorCount > 0 ? ` · ERR line ${t.errorLine + 1}` : '';
      telEl.textContent = `${stName} · ${t.tokenCount} tok · ${t.insnCount} ops · trace ${t.traceCount} · out 0x${t.outVal.toString(16).toUpperCase()} · diff 0x${t.diffMask.toString(16).toUpperCase()}${err}`;
      if (t.insnCount > 0 && t.errorCount === 0 && t.diffMask === 0 && t.traceCount > 0 && !passedPresets[activePreset.id]) {
        passedPresets[activePreset.id] = true;
        try { localStorage.setItem(BENCH_SAVE_KEY, JSON.stringify(passedPresets)); } catch {}
        const cnt = PRESETS.filter((p) => passedPresets[p.id]).length;
        recordLevelUnlock('asm_bench', cnt, `ASM Bench: ${activePreset.label}`);
        if (cnt >= PRESETS.length) {
          markGameCompleted('asm_bench', {
            score: cnt * 500,
            level: cnt,
            stage: 1,
            meta: { presets: cnt },
          });
        }
        renderButtons();
      }
    },
  });
  const bar = document.querySelector('.ab-bar');
  if (bar) mountBayesStatusPill(bar, 'asm_bench', { className: 'ab-btn' });

  function renderButtons() {
    presetsEl.replaceChildren();
    for (const p of PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = p.id === activePreset.id ? 'ab-btn ab-btn-active' : 'ab-btn';
      b.textContent = p.label;
      b.addEventListener('click', () => loadPreset(p));
      presetsEl.appendChild(b);
    }
    unitsEl.replaceChildren();
    for (const u of UNITS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = u.bits === activeUnit ? 'ab-btn ab-btn-active' : 'ab-btn';
      b.textContent = u.label;
      b.addEventListener('click', () => {
        activeUnit = u.bits;
        env.setConfig({
          unitBits: activeUnit,
          targetReg: activePreset.targetReg,
          badVal: activePreset.badVal,
          goodVal: activePreset.goodVal,
          initMem: activePreset.initMem,
        });
        env.setSource(srcEl.value);
        renderButtons();
      });
      unitsEl.appendChild(b);
    }
  }

  function loadPreset(p) {
    activePreset = p;
    activeUnit = p.unitBits;
    srcEl.value = p.code;
    env.setConfig({
      unitBits: p.unitBits,
      targetReg: p.targetReg,
      badVal: p.badVal,
      goodVal: p.goodVal,
      initMem: p.initMem,
    });
    env.setSource(p.code);
    renderButtons();
  }

  srcEl.addEventListener('input', () => env.setSource(srcEl.value));
  document.getElementById('ab-run').addEventListener('click', () => env.run(64));
  document.getElementById('ab-step').addEventListener('click', () => env.step());
  document.getElementById('ab-reset').addEventListener('click', () => env.reset());
  themeBtn.addEventListener('click', () => {
    dark = !dark;
    env.setDarkMode(dark);
    themeBtn.textContent = dark ? 'Light Canvas' : 'Dark Canvas';
  });

  loadPreset(activePreset);
}

boot().catch((err) => {
  const telEl = document.getElementById('ab-telemetry');
  if (telEl) telEl.textContent = `WASM init failed: ${err.message}`;
});
