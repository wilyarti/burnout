// BURNOUT: Solution lock-in sequence presentation driver (Issue #39).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Timing and phase state live in C (core/lockin.c). This thin JS driver renders
// the hit-stop, bit 0->7 cascade, sliding latch bar, squash-and-settle, single shockwave,
// code strip check-off, power trace pulse, rising clicks + latch clunk, and haptic.
// Stops requestAnimationFrame immediately when idle or skipped.

export const LATCH_DETAIL = 'The circuit that holds a bit is literally called a latch.';

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function vibrateLatch() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([15, 30, 40]);
    }
  } catch (_) { /* ignore unsupported environments */ }
}

// Standalone minimal WebAudio fallback for pages without createSfx (e.g. refresh.html)
function makeStandaloneAudio(isSoundOn) {
  let ctx = null, master = null;
  const ensure = () => {
    if (!isSoundOn()) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.24;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (_) {} }
    return ctx;
  };
  const tone = (type, f0, f1, dur, vol, delay = 0) => {
    const c = ensure(); if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  };
  return {
    lockinClick(bit) {
      const f = 360 * Math.pow(1.122, bit & 7);
      tone('sine', f, f * 1.06, 0.036, 0.22);
    },
    lockinClunk() {
      tone('sine', 523.25, 523.25, 0.11, 0.24, 0);
      tone('sine', 659.25, 659.25, 0.12, 0.26, 0.045);
      tone('sine', 783.99, 783.99, 0.16, 0.28, 0.09);
      tone('sine', 155, 52, 0.11, 0.40, 0.02);
    },
  };
}

export function createLockin({ ex, prefix = 'lockin_', sfx = null, isSoundOn = null, onFrame = null, onDone = null }) {
  const audio = sfx || makeStandaloneAudio(isSoundOn || (() => false));
  const fn = (name) => ex[prefix + name];
  let rafId = 0;
  let lastTs = 0;
  let curOpts = null;
  let ringEl = null;
  let barEl = null;
  let traceEl = null;

  function cleanupDom() {
    if (!curOpts) return;
    const { squashEl, regEl, bitEls, codeEl } = curOpts;
    if (squashEl) {
      squashEl.style.removeProperty('transform');
      squashEl.classList.remove('li-active', 'li-hitstop', 'li-cool');
    }
    if (regEl) regEl.classList.remove('li-reg-pulse', 'li-cool');
    if (bitEls) {
      for (let b = 0; b < bitEls.length; b++) {
        if (bitEls[b]) bitEls[b].classList.remove('li-bit-hit', 'li-bit-cool');
      }
    }
    if (codeEl) {
      codeEl.classList.remove('li-code-block');
      for (const ch of codeEl.children) ch.classList.remove('li-line-ok');
    }
    if (barEl && barEl.parentNode) barEl.parentNode.removeChild(barEl);
    if (ringEl && ringEl.parentNode) ringEl.parentNode.removeChild(ringEl);
    if (traceEl && traceEl.parentNode) traceEl.parentNode.removeChild(traceEl);
    barEl = ringEl = traceEl = null;
  }

  function applyVisuals() {
    const phase = fn('phase')();
    const bits = fn('bits')();
    const latch = fn('latch')();
    const scale = fn('scale')();
    const cool = fn('cool')();
    const trace = fn('trace')();
    const linesDone = fn('lines_done')();
    const rm = reducedMotion();

    if (curOpts) {
      const { squashEl, regEl, bitEls, codeEl } = curOpts;
      if (squashEl) {
        squashEl.classList.toggle('li-active', phase > 0);
        squashEl.classList.toggle('li-hitstop', phase === 1);
        squashEl.classList.toggle('li-cool', cool > 80);
        if (!rm && phase === 3) {
          const cellAmp = Math.max(0.5, Math.min(1.5, ((curOpts.cellPx || 48) / 48)));
          const delta = ((scale - 1000) / 1000) * cellAmp;
          const sx = (1 + delta).toFixed(4);
          const sy = (1 - delta).toFixed(4);
          squashEl.style.transform = `scale(${sx}, ${sy})`;
        } else {
          squashEl.style.removeProperty('transform');
        }
      }
      if (bitEls) {
        for (let b = 0; b < bitEls.length; b++) {
          const el = bitEls[b];
          if (!el) continue;
          const hit = ((bits >> b) & 1) !== 0;
          el.classList.toggle('li-bit-hit', hit && phase >= 2);
          el.classList.toggle('li-bit-cool', cool > 60);
        }
      }
      if (codeEl) {
        const ch = codeEl.children;
        for (let i = 0; i < ch.length; i++) {
          ch[i].classList.toggle('li-line-ok', i < linesDone);
        }
        codeEl.classList.toggle('li-code-block', phase === 3);
      }
      if (regEl) {
        regEl.classList.toggle('li-reg-pulse', phase === 3 && cool < 120);
        regEl.classList.toggle('li-cool', cool > 80);
        if (!barEl && phase >= 2) {
          barEl = document.createElement('div');
          barEl.className = 'li-latch-bar';
          regEl.appendChild(barEl);
        }
        if (barEl) {
          barEl.style.setProperty('--p', (latch / 255).toFixed(3));
          barEl.classList.toggle('on', phase === 3);
        }
        if (!rm && !ringEl && phase >= 2) {
          ringEl = document.createElement('div');
          ringEl.className = 'li-ring';
          regEl.appendChild(ringEl);
        }
        if (!traceEl && codeEl && phase === 2) {
          traceEl = document.createElement('div');
          traceEl.className = 'li-trace';
          regEl.appendChild(traceEl);
        }
        if (traceEl) {
          traceEl.style.setProperty('--p', (trace / 255).toFixed(3));
          traceEl.style.opacity = phase === 2 ? '1' : '0';
        }
      }
    }
    if (onFrame) onFrame({ phase, bits, latch, scale, cool, trace, linesDone });
  }

  function stepFrame(ts) {
    if (!rafId) return;
    const dt = lastTs ? Math.min(64, Math.max(8, Math.round(ts - lastTs))) : 16;
    lastTs = ts;
    const alive = fn('tick')(dt);
    const evBit = fn('ev_bit')();
    if (evBit >= 0 && audio && audio.lockinClick) audio.lockinClick(evBit);
    if (fn('ev_clunk')() && audio && audio.lockinClunk) {
      audio.lockinClunk();
      vibrateLatch();
    }
    applyVisuals();
    if (!alive) {
      rafId = 0;
      const doneCb = onDone;
      const opts = curOpts;
      cleanupDom();
      curOpts = null;
      if (opts && opts.onDone) opts.onDone();
      if (doneCb) doneCb();
      return;
    }
    rafId = requestAnimationFrame(stepFrame);
  }

  function trigger(targetMask = 0xFF, nLines = 0, opts = null) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    cleanupDom();
    curOpts = opts;
    fn('trigger')(targetMask & 0xFF, nLines | 0);
    lastTs = 0;
    applyVisuals();
    rafId = requestAnimationFrame(stepFrame);
  }

  function skip() {
    if (!fn('active')() && !rafId) return;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    fn('skip')();
    const opts = curOpts;
    cleanupDom();
    curOpts = null;
    if (opts && opts.onDone) opts.onDone();
    if (onDone) onDone();
  }

  return {
    trigger,
    skip,
    get active() { return !!fn('active')(); },
    get running() { return rafId !== 0; },
    get hitstop() { return fn('phase')() === 1; },
    DETAIL: LATCH_DETAIL,
  };
}
