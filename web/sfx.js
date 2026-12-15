// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Procedural WebAudio sound effects for all UI interactions, mini games, and repairs.
// Muted by default until the player enables sound in the header, Settings, or Bits. Zero audio files.

// Exact match to enum in core/mini_games.h
export const SFX_NONE = 0;
export const SFX_TAP = 1;
export const SFX_HOP = 2;
export const SFX_DRAIN = 3;
export const SFX_OK = 4;
export const SFX_MISMATCH = 5;
export const SFX_POP = 6;
export const SFX_UNLOCK = 7;

export function createSfx({ ex, look, store, persist, onChange }) {
  let ctx = null, master = null, noise = null, on = !!store().sound;

  const ensure = () => {
    if (!on) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.28;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
      const d = noise.getChannelData(0);
      let x = 1;
      for (let i = 0; i < d.length; i++) {
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        d[i] = ((x >>> 0) / 4294967296) * 2 - 1;
      }
    }
    if (ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) { /* ignore autoplay restriction */ }
    }
    return ctx;
  };

  // Unlock AudioContext on any user gesture if sound is already enabled
  const unlock = () => { if (on) ensure(); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });

  const tone = (type, f0, f1, dur, vol, delay = 0) => {
    const c = ensure(); if (!c) return;
    const go = () => {
      const t = c.currentTime + delay;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.02);
    };
    if (c.state === 'suspended') c.resume().then(go).catch(() => {});
    else go();
  };

  const hiss = (dur, f, vol) => {
    const c = ensure(); if (!c) return;
    const go = () => {
      const t = c.currentTime;
      const s = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
      s.buffer = noise; flt.type = 'bandpass';
      flt.frequency.setValueAtTime(f, t);
      flt.frequency.exponentialRampToValueAtTime(Math.max(80, f / 6), t + dur);
      flt.Q.value = 0.9;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(flt); flt.connect(g); g.connect(master);
      s.start(t); s.stop(t + dur + 0.02);
    };
    if (c.state === 'suspended') c.resume().then(go).catch(() => {});
    else go();
  };

  function play(id) {
    if (!on || !id) return;
    const soft = look() === 0;
    const w = soft ? 'sine' : 'square';
    const w2 = soft ? 'triangle' : 'sawtooth';
    switch (id) {
      case SFX_TAP:
        tone(w, soft ? 540 : 880, soft ? 610 : 960, 0.06, 0.35);
        break;
      case SFX_HOP:
        tone(w, soft ? 440 : 660, soft ? 587 : 784, 0.075, 0.32);
        break;
      case SFX_DRAIN:
        tone(w2, soft ? 340 : 280, soft ? 150 : 110, 0.16, 0.35);
        break;
      case SFX_MISMATCH:
        tone(w2, soft ? 240 : 180, soft ? 185 : 110, 0.16, 0.34);
        break;
      case SFX_POP:
        if (soft) {
          tone('sine', 784, 784, 0.22, 0.4);
          tone('sine', 988, 988, 0.26, 0.35, 0.06);
          tone('sine', 1319, 1319, 0.32, 0.3, 0.12);
          hiss(0.1, 3800, 0.14);
        } else {
          hiss(0.28, 3000, 0.65);
          tone('sine', 190, 48, 0.24, 0.55);
          tone('triangle', 660, 990, 0.12, 0.28, 0.05);
        }
        break;
      case SFX_OK:
        tone(w, 523, 523, 0.16, 0.35);
        tone(w, 659, 659, 0.19, 0.35, 0.08);
        tone(w, 784, 784, 0.26, 0.38, 0.16);
        break;
      case SFX_UNLOCK:
        [523, 659, 784, 1047].forEach((f, i) => tone(w, f, f, 0.24, 0.35, i * 0.08));
        break;
      default:
        break;
    }
  }

  function drain() {
    if (!ex || !ex.sfx_next) return;
    let id, guard = 0;
    while ((id = ex.sfx_next()) !== 0 && guard++ < 16) play(id);
  }

  // Issue #39: rising bit-cascade click (bit 0..7) + rising 3-note chime & low latch clunk
  function lockinClick(bit) {
    if (!on) return;
    const soft = look() === 0;
    const f = 360 * Math.pow(1.122, bit & 7); // gentle semitone-ish climb
    tone(soft ? 'sine' : 'triangle', f, f * 1.06, 0.036, 0.22);
  }
  function lockinClunk() {
    if (!on) return;
    const soft = look() === 0;
    const w = soft ? 'sine' : 'triangle';
    // Rising 3-note chime
    tone(w, 523.25, 523.25, 0.11, 0.26, 0);
    tone(w, 659.25, 659.25, 0.12, 0.28, 0.045);
    tone(w, 783.99, 783.99, 0.16, 0.30, 0.09);
    // Low mechanical latch thud (jsfxr-style pitch drop + short filtered click)
    tone('sine', 155, 52, 0.11, 0.42, 0.02);
    hiss(0.045, 1100, 0.16);
  }

  return {
    get on() { return on; },
    set(v, silent = false) {
      on = !!v;
      store().sound = on;
      persist();
      if (on) { ensure(); if (!silent) play(SFX_OK); }
      if (onChange) onChange(on);
    },
    play,
    drain,
    lockinClick,
    lockinClunk,
  };
}
