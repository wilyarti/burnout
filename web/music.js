// BURNOUT Refresh: Procedural WebAudio music synced to the CPU clock (Issue #53).
// Zero recorded assets, lookahead scheduling (25ms / 100ms), calm by default.
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // Major pentatonic (2 octaves)
const CHORD_ROOTS_HZ = [130.81, 110.00, 87.31, 98.00];           // I (C3), vi (A2), IV (F2), V (G2)

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function createRefreshMusic(initialPrefs = {}) {
  let ctx = null;
  let masterGain = null;
  let masterFilter = null;
  let droneOsc = null;
  let droneGain = null;
  let noiseBuf = null;

  let mode = initialPrefs.mode || 'music';         // 'off' | 'music' | 'metronome'
  let volume = typeof initialPrefs.volume === 'number' ? initialPrefs.volume : 0.22;
  let reduceAudio = !!initialPrefs.reduceAudio;    // drops metronome tick clicks
  let started = false;
  let running = false;
  let healthPct = 60;
  let tickRateHz = 4.2;                            // current ticks/sec from Refresh loop
  let chordIdx = 0;

  const queue = [];                                // drained C events waiting for lookahead
  let schedTimer = 0;
  let lastAudioCursor = 0;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 1800;
    masterFilter.Q.value = 0.8;

    masterGain = ctx.createGain();
    masterGain.gain.value = mode === 'off' ? 0 : volume;

    masterFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Persistent soft drone (fades in gently when paused/halted, never stops abruptly)
    droneOsc = ctx.createOscillator();
    droneOsc.type = 'triangle';
    droneOsc.frequency.value = CHORD_ROOTS_HZ[0];
    droneGain = ctx.createGain();
    droneGain.gain.value = 0.0001;
    droneOsc.connect(droneGain);
    droneGain.connect(masterFilter);
    droneOsc.start();

    // Pre-bake 60ms white noise buffer for SENSE hi-hat voice
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.06));
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

    started = true;
    startScheduler();
    return ctx;
  }

  function updateFilterAndDrone() {
    if (!ctx || !masterFilter || !droneGain || !masterGain) return;
    const now = ctx.currentTime;
    const targetVol = mode === 'off' ? 0 : Math.max(0, Math.min(1, volume));
    masterGain.gain.setTargetAtTime(targetVol, now, 0.06);

    // Field bloom/power health drives master low-pass cutoff (dying = muffled, healthy = bright)
    const cutoff = 380 + (Math.max(0, Math.min(100, healthPct)) / 100) * 3800;
    masterFilter.frequency.setTargetAtTime(cutoff, now, 0.12);

    // Silence background drone completely when paused/not running (no idle hum)
    const targetDrone = (mode === 'music' && running) ? 0.032 : 0.0;
    droneGain.gain.setTargetAtTime(targetDrone, now, running ? 0.18 : 0.03);
    if (droneOsc) {
      droneOsc.frequency.setTargetAtTime(CHORD_ROOTS_HZ[chordIdx & 3], now, 0.18);
    }
  }

  /* Clock divider k so effective 16th-note tempo stays 70..140 BPM */
  function stepDivider() {
    let eff = tickRateHz;
    let div = 1;
    // 140 BPM in 16th notes = 140 * 4 / 60 = 9.33 steps/sec
    while (eff > 9.33 && div < 16) {
      eff *= 0.5;
      div <<= 1;
    }
    return div;
  }

  function playClick(t, accented) {
    if (reduceAudio) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accented ? 1280 : 880, t);
    g.gain.setValueAtTime(accented ? 0.06 : 0.028, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
    osc.connect(g);
    g.connect(masterFilter);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  function playMove(t) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.09);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(g);
    g.connect(masterFilter);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  function playMine(t, cellIdx) {
    const deg = PENTATONIC_SEMITONES[cellIdx % PENTATONIC_SEMITONES.length];
    const rootMidi = [60, 57, 53, 55][chordIdx & 3]; // C4, A3, F3, G3
    const freq = midiToHz(rootMidi + deg);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g);
    g.connect(masterFilter);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  function playClear(t, cellIdx) {
    const deg = PENTATONIC_SEMITONES[cellIdx % PENTATONIC_SEMITONES.length];
    const freq = midiToHz(72 + deg); // one octave up chime
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g);
    g.connect(masterFilter);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  function playLoop(t, loopIter) {
    // Move chord root every 4 loop iterations: I - vi - IV - V
    chordIdx = Math.floor(loopIter / 4) & 3;
    const freq = CHORD_ROOTS_HZ[chordIdx];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(g);
    g.connect(masterFilter);
    osc.start(t);
    osc.stop(t + 0.30);
  }

  function playSense(t) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(5200, t);
    bp.Q.value = 2.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(bp);
    bp.connect(g);
    g.connect(masterFilter);
    src.start(t);
    src.stop(t + 0.045);
  }

  function playLibArp(t, cost) {
    const notes = Math.max(3, Math.min(6, Math.round(cost / 2)));
    for (let i = 0; i < notes; i++) {
      const nt = t + i * 0.055;
      const deg = PENTATONIC_SEMITONES[i % PENTATONIC_SEMITONES.length];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToHz(64 + deg), nt);
      g.gain.setValueAtTime(0.10, nt);
      g.gain.exponentialRampToValueAtTime(0.0001, nt + 0.10);
      osc.connect(g);
      g.connect(masterFilter);
      osc.start(nt);
      osc.stop(nt + 0.11);
    }
  }

  /* 25ms lookahead scheduler (100ms lookahead window via audioCtx.currentTime) */
  function schedulerTick() {
    if (!ctx || ctx.state !== 'running' || mode === 'off') return;
    updateFilterAndDrone();
    const now = ctx.currentTime;
    const horizon = now + 0.10;
    const div = stepDivider();
    const stepSec = Math.max(0.05, div / Math.max(1, tickRateHz));

    if (lastAudioCursor < now + 0.01) lastAudioCursor = now + 0.015;

    let scheduled = 0;
    while (queue.length > 0 && lastAudioCursor <= horizon && scheduled < 16) {
      const ev = queue.shift();
      const t = lastAudioCursor;
      if (ev.kind === 1) {
        // RMUS_TICK: obey divider k
        if ((ev.tick % div) === 0) {
          playClick(t, ev.arg === 0);
          lastAudioCursor += Math.min(0.04, stepSec * 0.25);
        }
      } else if (mode === 'music') {
        if (ev.kind === 2) playMove(t);
        else if (ev.kind === 3) playMine(t, ev.arg);
        else if (ev.kind === 4) playClear(t, ev.arg);
        else if (ev.kind === 5) playLoop(t, ev.arg);
        else if (ev.kind === 6) playSense(t);
        else if (ev.kind === 7) playLibArp(t, ev.arg);
        lastAudioCursor += Math.min(0.035, stepSec * 0.2);
      }
      scheduled++;
    }
    if (queue.length > 64) queue.splice(0, queue.length - 64);
  }

  function startScheduler() {
    if (schedTimer) return;
    schedTimer = setInterval(schedulerTick, 25);
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (mode !== 'off') ctx.resume().catch(() => {});
  });

  return {
    unlockOnGesture() {
      if (mode === 'off') return;
      ensureContext();
      updateFilterAndDrone();
    },
    drainFromWasm(ex, isRunning, curTickRateHz) {
      running = !!isRunning;
      tickRateHz = Math.max(1, curTickRateHz || 4);
      healthPct = ex.rf_mus_health_pct ? ex.rf_mus_health_pct() : 60;
      while (ex.rf_mus_next && ex.rf_mus_next()) {
        if (started && mode !== 'off') {
          queue.push({
            tick: ex.rf_mus_ev_tick(),
            kind: ex.rf_mus_ev_kind(),
            arg: ex.rf_mus_ev_arg(),
          });
        }
      }
      if (started) updateFilterAndDrone();
    },
    setRunning(isRunning) {
      running = !!isRunning;
      if (started) updateFilterAndDrone();
    },
    setMode(m) {
      mode = (m === 'off' || m === 'metronome') ? m : 'music';
      if (mode !== 'off') ensureContext();
      updateFilterAndDrone();
    },
    setVolume(v) {
      volume = Math.max(0, Math.min(1, Number(v) || 0));
      updateFilterAndDrone();
    },
    setReduceAudio(flag) {
      reduceAudio = !!flag;
    },
    getPrefs() {
      return { mode, volume, reduceAudio };
    },
  };
}
