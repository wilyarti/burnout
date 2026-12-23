/* ==========================================================================
   BURNOUT: BITS CRUSH — Live Audio CW Encoder (Mic / Bluetooth / Line-In)
   Decodes live CW tones (sidetone, radio line-in, practice oscillator, whistle)
   or broadband audio level (taps/voice) into Straight-Key key-down / key-up
   events for Quick Fox, Morse TX, and Sky Strike.
   Zero external dependencies, CSP-clean.
   Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
   ========================================================================== */

const MIC_CFG_STORAGE_KEY = 'burnout_cw_mic_cfg_v1';

const DEFAULT_CFG = {
  deviceId: '',
  mode: 'tone',        // 'tone' (300-1450 Hz SNR tracker) | 'level' (broadband RMS)
  threshold: 0.38,     // 0.08 .. 0.90
  muteSidetone: true,  // Mute game CW sidetone while mic active to prevent feedback
};

function loadConfig() {
  try {
    const raw = localStorage.getItem(MIC_CFG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CFG };
    const parsed = JSON.parse(raw);
    return {
      deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : '',
      mode: parsed.mode === 'level' ? 'level' : 'tone',
      threshold: Math.max(0.08, Math.min(0.90, Number(parsed.threshold) || DEFAULT_CFG.threshold)),
      muteSidetone: parsed.muteSidetone !== false,
    };
  } catch {
    return { ...DEFAULT_CFG };
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(MIC_CFG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {}
}

export function createCwMicEncoder({
  onKeyDown = () => {},
  onKeyUp = () => {},
  onMeter = () => {},
  onDevices = () => {},
  onStateChange = () => {},
  onError = () => {},
} = {}) {
  const cfg = loadConfig();

  let active = false;
  let audioCtx = null;
  let stream = null;
  let sourceNode = null;
  let analyser = null;
  let freqBuf = null;
  let timeBuf = null;
  let rafId = 0;

  // Schmitt-trigger + debounce state
  let keyDown = false;
  let keyDownAt = 0;
  let aboveSince = 0;
  let belowSince = 0;
  let lastPeakHz = 0;

  const ON_DEBOUNCE_MS = 16;
  const OFF_DEBOUNCE_MS = 14;
  const HYSTERESIS = 0.65;

  async function refreshDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      onDevices([]);
      return [];
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Audio Input ${idx + 1}`,
        }));
      onDevices(inputs);
      return inputs;
    } catch {
      onDevices([]);
      return [];
    }
  }

  function handleDeviceChange() {
    refreshDevices();
  }

  function releaseKeyIfHeld(now) {
    if (keyDown) {
      keyDown = false;
      const holdMs = Math.max(0, now - keyDownAt);
      keyDownAt = 0;
      onKeyUp(holdMs);
    }
    aboveSince = 0;
    belowSince = 0;
  }

  function stopStreamOnly() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    releaseKeyIfHeld(performance.now());
    try { if (sourceNode) sourceNode.disconnect(); } catch {}
    sourceNode = null;
    analyser = null;
    if (stream) {
      for (const tr of stream.getTracks()) {
        try { tr.stop(); } catch {}
      }
      stream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
    }
  }

  function measureSignal() {
    if (!analyser || !audioCtx) return { level: 0, peakHz: 0 };

    if (cfg.mode === 'level') {
      analyser.getFloatTimeDomainData(timeBuf);
      let sumSq = 0;
      for (let i = 0; i < timeBuf.length; i++) {
        const v = timeBuf[i];
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / timeBuf.length);
      const db = 20 * Math.log10(Math.max(1e-6, rms));
      // Map -56 dB .. -8 dB -> 0 .. 1
      const level = Math.max(0, Math.min(1, (db + 56) / 48));
      return { level, peakHz: 0 };
    }

    // 'tone' mode: narrowband CW carrier / whistle SNR detector (300..1450 Hz)
    analyser.getFloatFrequencyData(freqBuf);
    const sr = audioCtx.sampleRate || 48000;
    const binHz = sr / analyser.fftSize;
    const minBin = Math.max(1, Math.floor(300 / binHz));
    const maxBin = Math.min(freqBuf.length - 1, Math.ceil(1450 / binHz));

    let peakDb = -160;
    let peakBin = minBin;
    let sumDb = 0;
    let count = 0;

    for (let i = minBin; i <= maxBin; i++) {
      const db = freqBuf[i];
      if (!Number.isFinite(db)) continue;
      sumDb += db;
      count++;
      if (db > peakDb) {
        peakDb = db;
        peakBin = i;
      }
    }

    if (count === 0) return { level: 0, peakHz: 0 };
    const meanDb = sumDb / count;
    const snrDb = Math.max(0, peakDb - meanDb);
    // Require a minimum absolute floor (-72 dB) so digital silence doesn't spike SNR
    const absGate = Math.max(0, Math.min(1, (peakDb + 78) / 22));
    // Map 4 dB .. 34 dB SNR above band mean -> 0 .. 1
    const snrNorm = Math.max(0, Math.min(1, (snrDb - 4) / 30));
    const level = snrNorm * absGate;
    const peakHz = Math.round(peakBin * binHz);
    return { level, peakHz };
  }

  function tick() {
    if (!active) return;
    const now = performance.now();
    const { level, peakHz } = measureSignal();
    lastPeakHz = peakHz;

    const hi = cfg.threshold;
    const lo = cfg.threshold * HYSTERESIS;

    if (!keyDown) {
      if (level >= hi) {
        if (!aboveSince) aboveSince = now;
        if (now - aboveSince >= ON_DEBOUNCE_MS) {
          keyDown = true;
          keyDownAt = now;
          belowSince = 0;
          onKeyDown(peakHz);
        }
      } else {
        aboveSince = 0;
      }
    } else {
      if (level <= lo) {
        if (!belowSince) belowSince = now;
        if (now - belowSince >= OFF_DEBOUNCE_MS) {
          releaseKeyIfHeld(now);
        }
      } else {
        belowSince = 0;
      }
    }

    onMeter({ level, peakHz, keyDown, active: true });
    rafId = requestAnimationFrame(tick);
  }

  async function start(overrideDeviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'Microphone API unavailable (requires HTTPS or localhost).';
      onError(msg);
      return false;
    }

    if (typeof overrideDeviceId === 'string') {
      cfg.deviceId = overrideDeviceId;
      saveConfig(cfg);
    }

    stopStreamOnly();
    onError('');

    // Disable browser voice-call DSP so pure CW tones & line-in audio aren't suppressed
    const rawConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    };
    if (cfg.deviceId) {
      rawConstraints.deviceId = { ideal: cfg.deviceId };
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: rawConstraints });
    } catch (err) {
      // Fallback for strict Bluetooth HFP/HSP drivers that reject raw constraints
      try {
        const fallback = cfg.deviceId ? { deviceId: { ideal: cfg.deviceId } } : true;
        stream = await navigator.mediaDevices.getUserMedia({ audio: fallback });
      } catch (err2) {
        const msg = err2?.name === 'NotAllowedError'
          ? 'Mic permission denied — allow microphone access to use CW Audio-In.'
          : `Audio input error: ${err2?.message || err2?.name || 'unavailable'}`;
        active = false;
        onStateChange(false);
        onError(msg);
        return false;
      }
    }

    // Track actual active deviceId if browser picked default
    try {
      const tr = stream.getAudioTracks()[0];
      const settings = tr && tr.getSettings ? tr.getSettings() : null;
      if (settings && settings.deviceId && !cfg.deviceId) {
        cfg.deviceId = settings.deviceId;
        saveConfig(cfg);
      }
    } catch {}

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      try { await audioCtx.resume(); } catch {}
    }

    sourceNode = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.12;
    sourceNode.connect(analyser);

    freqBuf = new Float32Array(analyser.frequencyBinCount);
    timeBuf = new Float32Array(analyser.fftSize);

    active = true;
    aboveSince = 0;
    belowSince = 0;

    if (navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }

    await refreshDevices();
    onStateChange(true);
    rafId = requestAnimationFrame(tick);
    return true;
  }

  function stop() {
    active = false;
    stopStreamOnly();
    if (navigator.mediaDevices && navigator.mediaDevices.removeEventListener) {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    }
    onMeter({ level: 0, peakHz: 0, keyDown: false, active: false });
    onStateChange(false);
  }

  async function setDevice(deviceId) {
    cfg.deviceId = typeof deviceId === 'string' ? deviceId : '';
    saveConfig(cfg);
    if (active) {
      return start(cfg.deviceId);
    }
    return true;
  }

  function setMode(mode) {
    cfg.mode = mode === 'level' ? 'level' : 'tone';
    saveConfig(cfg);
  }

  function setThreshold(val) {
    const num = Number(val);
    if (Number.isFinite(num)) {
      cfg.threshold = Math.max(0.08, Math.min(0.90, num));
      saveConfig(cfg);
    }
  }

  function setMuteSidetone(flag) {
    cfg.muteSidetone = !!flag;
    saveConfig(cfg);
  }

  return {
    start,
    stop,
    refreshDevices,
    setDevice,
    setMode,
    setThreshold,
    setMuteSidetone,
    isActive: () => active,
    isKeyDown: () => keyDown,
    getPeakHz: () => lastPeakHz,
    getConfig: () => ({ ...cfg }),
  };
}
