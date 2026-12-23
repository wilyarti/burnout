/* ==========================================================================
   BURNOUT: BITS CRUSH — Live Audio CW Encoder (Mic / Bluetooth / Line-In)
   DSP CW decoder combining:
     1. 2048-pt FFT narrowband peak prominence (peak vs local shoulders)
     2. Linear-power spectral concentration check (rejects broadband noise/clicks)
     3. Time-domain normalized autocorrelation at lag = sr/peakHz (waveform
        periodicity check — pure CW tones & whistles score ~0.70-0.99 while
        random room noise, breathing, and static score < 0.25)
     4. Optional Target-Hz bandpass lock (click FFT scope or set Hz)
     5. Schmitt-trigger hysteresis + debounce
   Zero external dependencies, CSP-clean.
   Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
   ========================================================================== */

const MIC_CFG_STORAGE_KEY = 'burnout_cw_mic_cfg_v1';

const DEFAULT_CFG = {
  deviceId: '',
  mode: 'tone',        // 'tone' (FFT + waveform periodicity) | 'level' (broadband RMS)
  threshold: 0.42,     // 0.08 .. 0.90
  muteSidetone: true,  // Mute game CW sidetone while mic active to prevent feedback
  lockFreq: false,     // false = auto-track 350..1350 Hz, true = lock to targetHz ±60 Hz
  targetHz: 700,       // Locked CW pitch (Hz)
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
      lockFreq: !!parsed.lockFreq,
      targetHz: Math.max(300, Math.min(1400, Math.round(Number(parsed.targetHz) || DEFAULT_CFG.targetHz))),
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
  let lastPurity = 0;
  let noiseFloorDb = -75;

  const BAND_MIN_HZ = 300;
  const BAND_MAX_HZ = 1450;
  const LOCK_HALF_BW_HZ = 60;
  const ON_DEBOUNCE_MS = 18;
  const OFF_DEBOUNCE_MS = 16;
  const HYSTERESIS = 0.62;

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

  // Normalized autocorrelation at period lag = sr / hz over the latest ~14ms window.
  // Pure CW tones / whistles yield ~0.65..0.99; random noise / clicks yield < 0.25.
  function measurePeriodicity(buf, sr, hz) {
    if (!buf || hz < 250 || hz > 1800) return 0;
    const lag = Math.round(sr / hz);
    const win = Math.min(Math.floor(sr * 0.014), buf.length - lag - 1);
    if (lag < 4 || win < 32) return 0;

    // Remove DC offset over the window
    const start = buf.length - win - lag;
    let mean = 0;
    const total = win + lag;
    for (let i = start; i < start + total; i++) mean += buf[i];
    mean /= total;

    let num = 0;
    let e0 = 0;
    let e1 = 0;
    for (let i = 0; i < win; i++) {
      const a = buf[start + i] - mean;
      const b = buf[start + i + lag] - mean;
      num += a * b;
      e0 += a * a;
      e1 += b * b;
    }
    const denom = Math.sqrt(e0 * e1);
    if (denom < 1e-7) return 0;
    return Math.max(0, Math.min(1, num / denom));
  }

  function measureSignal() {
    if (!analyser || !audioCtx) {
      return { level: 0, peakHz: 0, purity: 0, sr: 48000, fftSize: 2048, freqBuf: null, timeBuf: null };
    }

    const sr = audioCtx.sampleRate || 48000;
    const fftSize = analyser.fftSize;
    analyser.getFloatTimeDomainData(timeBuf);
    analyser.getFloatFrequencyData(freqBuf);

    if (cfg.mode === 'level') {
      let sumSq = 0;
      for (let i = 0; i < timeBuf.length; i++) {
        const v = timeBuf[i];
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / timeBuf.length);
      const db = 20 * Math.log10(Math.max(1e-6, rms));
      const level = Math.max(0, Math.min(1, (db + 54) / 46));
      return { level, peakHz: 0, purity: 1, sr, fftSize, freqBuf, timeBuf };
    }

    // 'tone' mode: FFT narrowband prominence + spectral concentration + waveform periodicity
    const binHz = sr / fftSize;
    const scanMinHz = cfg.lockFreq ? Math.max(BAND_MIN_HZ, cfg.targetHz - LOCK_HALF_BW_HZ) : BAND_MIN_HZ;
    const scanMaxHz = cfg.lockFreq ? Math.min(BAND_MAX_HZ, cfg.targetHz + LOCK_HALF_BW_HZ) : BAND_MAX_HZ;
    const minBin = Math.max(2, Math.floor(scanMinHz / binHz));
    const maxBin = Math.min(freqBuf.length - 3, Math.ceil(scanMaxHz / binHz));

    let peakDb = -160;
    let peakBin = minBin;
    for (let i = minBin; i <= maxBin; i++) {
      const db = freqBuf[i];
      if (Number.isFinite(db) && db > peakDb) {
        peakDb = db;
        peakBin = i;
      }
    }

    // Parabolic interpolation around peakBin for sub-bin Hz accuracy
    let interpOffset = 0;
    if (peakBin > 1 && peakBin < freqBuf.length - 1) {
      const a = freqBuf[peakBin - 1];
      const b = freqBuf[peakBin];
      const c = freqBuf[peakBin + 1];
      const d = (a - 2 * b + c);
      if (Number.isFinite(d) && Math.abs(d) > 1e-4) {
        interpOffset = Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d));
      }
    }
    const peakHz = Math.round((peakBin + interpOffset) * binHz);

    // 1. Local shoulder noise floor (bins 4..12 away on each side, excluding peak & skirts)
    let shSum = 0;
    let shCount = 0;
    for (let off = 4; off <= 12; off++) {
      const lo = peakBin - off;
      const hi = peakBin + off;
      if (lo >= 1 && Number.isFinite(freqBuf[lo])) { shSum += freqBuf[lo]; shCount++; }
      if (hi < freqBuf.length && Number.isFinite(freqBuf[hi])) { shSum += freqBuf[hi]; shCount++; }
    }
    const shoulderDb = shCount > 0 ? (shSum / shCount) : -100;

    // Update adaptive ambient noise floor when key is up
    if (!keyDown && Number.isFinite(shoulderDb)) {
      noiseFloorDb = noiseFloorDb * 0.96 + shoulderDb * 0.04;
    }

    // 2. Linear-power spectral concentration: 3-bin peak vs 17-bin local neighborhood
    let peakPow = 0;
    let widePow = 0;
    for (let off = -8; off <= 8; off++) {
      const idx = peakBin + off;
      if (idx < 1 || idx >= freqBuf.length) continue;
      const db = freqBuf[idx];
      if (!Number.isFinite(db)) continue;
      const p = Math.pow(10, db / 10);
      widePow += p;
      if (Math.abs(off) <= 1) peakPow += p;
    }
    const concentration = widePow > 1e-18 ? (peakPow / widePow) : 0;

    // 3. Time-domain waveform periodicity check (autocorrelation at 1 cycle of peakHz)
    const periodicity = measurePeriodicity(timeBuf, sr, peakHz);

    // Combine metrics:
    // - Peak must rise cleanly above BOTH immediate shoulders AND adaptive floor
    const promDb = Math.max(0, peakDb - Math.max(shoulderDb, noiseFloorDb));
    const promNorm = Math.max(0, Math.min(1, (promDb - 8) / 26));
    // - Must exceed absolute mic floor (-68 dB) so near-silence doesn't trigger
    const absGate = Math.max(0, Math.min(1, (peakDb + 70) / 22));
    // - Waveform periodicity gate: random noise (~0.1-0.25) is hard-crushed to 0;
    //   real CW tones / whistles (~0.60-0.98) pass cleanly
    const periodGate = Math.max(0, Math.min(1, (periodicity - 0.42) / 0.35));
    // - Spectral concentration gate: rejects broadband snaps/claps/speech
    const concGate = Math.max(0, Math.min(1, (concentration - 0.35) / 0.40));

    const purity = Math.min(periodicity, Math.sqrt(Math.max(0, concentration)));
    const level = promNorm * absGate * periodGate * concGate;

    return { level, peakHz, purity, sr, fftSize, freqBuf, timeBuf };
  }

  function tick() {
    if (!active) return;
    const now = performance.now();
    const sig = measureSignal();
    lastPeakHz = sig.peakHz;
    lastPurity = sig.purity;

    const hi = cfg.threshold;
    const lo = cfg.threshold * HYSTERESIS;

    if (!keyDown) {
      if (sig.level >= hi) {
        if (!aboveSince) aboveSince = now;
        if (now - aboveSince >= ON_DEBOUNCE_MS) {
          keyDown = true;
          keyDownAt = now;
          belowSince = 0;
          onKeyDown(sig.peakHz);
        }
      } else {
        aboveSince = 0;
      }
    } else {
      if (sig.level <= lo) {
        if (!belowSince) belowSince = now;
        if (now - belowSince >= OFF_DEBOUNCE_MS) {
          releaseKeyIfHeld(now);
        }
      } else {
        belowSince = 0;
      }
    }

    onMeter({
      level: sig.level,
      peakHz: sig.peakHz,
      purity: sig.purity,
      keyDown,
      active: true,
      sr: sig.sr,
      fftSize: sig.fftSize,
      freqBuf: sig.freqBuf,
      timeBuf: sig.timeBuf,
      bandMinHz: BAND_MIN_HZ,
      bandMaxHz: BAND_MAX_HZ,
      lockFreq: cfg.lockFreq,
      targetHz: cfg.targetHz,
      lockHalfBwHz: LOCK_HALF_BW_HZ,
      threshold: cfg.threshold,
    });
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
    } catch {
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
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.08;
    sourceNode.connect(analyser);

    freqBuf = new Float32Array(analyser.frequencyBinCount);
    timeBuf = new Float32Array(analyser.fftSize);
    noiseFloorDb = -75;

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
    onMeter({ level: 0, peakHz: 0, purity: 0, keyDown: false, active: false });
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

  function setFreqLock(locked, hz) {
    cfg.lockFreq = !!locked;
    if (Number.isFinite(Number(hz))) {
      cfg.targetHz = Math.max(BAND_MIN_HZ, Math.min(BAND_MAX_HZ, Math.round(Number(hz))));
    }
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
    setFreqLock,
    isActive: () => active,
    isKeyDown: () => keyDown,
    getPeakHz: () => lastPeakHz,
    getPurity: () => lastPurity,
    getConfig: () => ({ ...cfg }),
  };
}
