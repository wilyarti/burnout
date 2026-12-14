// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Procedural WebAudio sound effects for all UI interactions, mini games, and repairs.
// Muted by default until the player enables sound in Settings or Bits. Zero audio files.

export const SFX_TAP = 1;
export const SFX_STEP = 2;
export const SFX_OK = 3;
export const SFX_ERR = 4;
export const SFX_POP = 5;
export const SFX_FLIP = 6;
export const SFX_DRAIN = 7;
export const SFX_WIN = 8;
export const SFX_WRAP = 9;
export const SFX_UNLOCK = 10;

export function createSfx({ ex, look, store, persist }) {
  let ctx = null, master = null, noise = null, on = !!store().sound;

  const ensure = () => {
    if (!on) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.18;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
      const d = noise.getChannelData(0);
      let x = 1;
      for (let i = 0; i < d.length; i++) {
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        d[i] = ((x >>> 0) / 4294967296) * 2 - 1;
      }
    }
    if (ctx.state === 'suspended') ctx.resume();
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
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  };

  const hiss = (dur, f, vol) => {
    const c = ensure(); if (!c) return;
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

  function play(id) {
    if (!on || !id) return;
    const soft = look() === 0;
    const w = soft ? 'sine' : 'square';
    const w2 = soft ? 'triangle' : 'sawtooth';
    switch (id) {
      case SFX_TAP:
        tone(w, soft ? 520 : 880, soft ? 580 : 960, 0.055, 0.25);
        break;
      case SFX_STEP:
        tone(w, soft ? 440 : 660, soft ? 480 : 720, 0.06, 0.22);
        break;
      case SFX_FLIP:
        tone(w, soft ? 660 : 1040, soft ? 700 : 1240, 0.08, 0.3);
        break;
      case SFX_DRAIN:
        tone(w2, soft ? 340 : 280, soft ? 160 : 110, 0.14, 0.28);
        break;
      case SFX_ERR:
        tone(w2, soft ? 240 : 180, soft ? 190 : 110, 0.14, 0.28);
        break;
      case SFX_WRAP:
        tone(w, soft ? 392 : 440, soft ? 784 : 880, 0.16, 0.3);
        tone(w, soft ? 523 : 660, soft ? 523 : 660, 0.14, 0.22, 0.08);
        break;
      case SFX_POP:
        if (soft) {
          tone('sine', 784, 784, 0.22, 0.35);
          tone('sine', 988, 988, 0.26, 0.3, 0.06);
          tone('sine', 1319, 1319, 0.32, 0.26, 0.12);
          hiss(0.1, 3800, 0.12);
        } else {
          hiss(0.28, 3000, 0.6);
          tone('sine', 190, 48, 0.24, 0.55);
          tone('triangle', 660, 990, 0.12, 0.25, 0.05);
        }
        break;
      case SFX_OK:
        tone(w, 523, 523, 0.15, 0.3);
        tone(w, 659, 659, 0.18, 0.3, 0.08);
        tone(w, 784, 784, 0.25, 0.32, 0.16);
        break;
      case SFX_UNLOCK:
      case SFX_WIN:
        [523, 659, 784, 1047].forEach((f, i) => tone(w, f, f, 0.24, 0.3, i * 0.08));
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

  return {
    get on() { return on; },
    set(v) {
      on = !!v;
      store().sound = on;
      persist();
      if (on) { ensure(); play(SFX_TAP); }
    },
    play,
    drain,
  };
}
