/* BURNOUT: PIANO HERO — Realistic Guitar-Hero Style Piano & Sight-Reading Trainer.
   - 2-Octave Realistic Keybed (C4..C6, MIDI 60..84) aligned 1:1 under falling note highway
   - Live Treble Staff Notation (shows upcoming notes so you learn to read real music)
   - Wait Mode (pauses on strike bar until played) + Guitar Hero Rhythm Mode (tempo/combo)
   - Kawai CL25R ready: Live Mic Pitch Detection (YIN autocorrelation) + Web MIDI + Touch/QWERTY
   Strict CSP compliant (zero innerHTML, zero inline styles).
   Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

(() => {
  'use strict';

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const WHITE_SEMITONES = new Set([0, 2, 4, 5, 7, 9, 11]);
  const MIN_MIDI = 60; // C4 (Middle C)
  const MAX_MIDI = 84; // C6

  // QWERTY mapping (C4..E5)
  const QWERTY_MAP = {
    KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64,
    KeyF: 65, KeyT: 66, KeyG: 67, KeyY: 68, KeyH: 69,
    KeyU: 70, KeyJ: 71, KeyK: 72, KeyO: 73, KeyL: 74,
    KeyP: 75, Semicolon: 76,
  };
  const MIDI_TO_QWERTY = {};
  Object.entries(QWERTY_MAP).forEach(([code, m]) => {
    MIDI_TO_QWERTY[m] = code.replace('Key', '').replace('Semicolon', ';');
  });

  function midiToName(midi) {
    const n = NOTE_NAMES[((midi % 12) + 12) % 12];
    const oct = Math.floor(midi / 12) - 1;
    return `${n}${oct}`;
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function isBlackKey(midi) {
    return !WHITE_SEMITONES.has(((midi % 12) + 12) % 12);
  }

  // Convert MIDI to diatonic staff step relative to C4 (Middle C = 0, D4 = 1, E4 = 2, ...)
  const SEMI_TO_DIATONIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
  function midiToStaffStep(midi) {
    const oct = Math.floor(midi / 12) - 1;
    const semi = ((midi % 12) + 12) % 12;
    return (oct - 4) * 7 + SEMI_TO_DIATONIC[semi];
  }

  // Song Setlist: [noteName, beats] (or ['R', beats] for rest)
  function parseNote(str) {
    const m = /^([A-G])(#?)(\d)$/.exec(str);
    if (!m) return null;
    const base = NOTE_NAMES.indexOf(m[1] + m[2]);
    return (Number(m[3]) + 1) * 12 + base;
  }

  function buildTrack(bpm, seq) {
    const secPerBeat = 60 / bpm;
    let t = 2.0; // 2s lead-in so first note glides down the highway cleanly
    const notes = [];
    for (const [sym, beats] of seq) {
      const dur = beats * secPerBeat;
      if (sym !== 'R') {
        const midi = parseNote(sym);
        if (midi !== null) {
          notes.push({ midi, time: t, dur: Math.max(0.18, dur * 0.88), state: 'pending' });
        }
      }
      t += dur;
    }
    return { bpm, duration: t + 1.5, notes };
  }

  const SONGS = [
    {
      id: 'hot_cross',
      title: '1. Hot Cross Buns (3 Notes)',
      bpm: 96,
      seq: [
        ['E4', 1], ['D4', 1], ['C4', 2],
        ['E4', 1], ['D4', 1], ['C4', 2],
        ['C4', 0.5], ['C4', 0.5], ['C4', 0.5], ['C4', 0.5],
        ['D4', 0.5], ['D4', 0.5], ['D4', 0.5], ['D4', 0.5],
        ['E4', 1], ['D4', 1], ['C4', 2],
      ],
    },
    {
      id: 'mary_lamb',
      title: '2. Mary Had a Little Lamb',
      bpm: 108,
      seq: [
        ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1],
        ['E4', 1], ['E4', 1], ['E4', 2],
        ['D4', 1], ['D4', 1], ['D4', 2],
        ['E4', 1], ['G4', 1], ['G4', 2],
        ['E4', 1], ['D4', 1], ['C4', 1], ['D4', 1],
        ['E4', 1], ['E4', 1], ['E4', 1], ['E4', 1],
        ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 1],
        ['C4', 4],
      ],
    },
    {
      id: 'twinkle',
      title: '3. Twinkle Twinkle Little Star',
      bpm: 104,
      seq: [
        ['C4', 1], ['C4', 1], ['G4', 1], ['G4', 1], ['A4', 1], ['A4', 1], ['G4', 2],
        ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1], ['D4', 1], ['D4', 1], ['C4', 2],
        ['G4', 1], ['G4', 1], ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1], ['D4', 2],
        ['G4', 1], ['G4', 1], ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1], ['D4', 2],
        ['C4', 1], ['C4', 1], ['G4', 1], ['G4', 1], ['A4', 1], ['A4', 1], ['G4', 2],
        ['F4', 1], ['F4', 1], ['E4', 1], ['E4', 1], ['D4', 1], ['D4', 1], ['C4', 2],
      ],
    },
    {
      id: 'ode_joy',
      title: '4. Ode to Joy (Beethoven)',
      bpm: 112,
      seq: [
        ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
        ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
        ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
        ['E4', 1.5], ['D4', 0.5], ['D4', 2],
        ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
        ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
        ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
        ['D4', 1.5], ['C4', 0.5], ['C4', 2],
      ],
    },
    {
      id: 'jingle_bells',
      title: '5. Jingle Bells (Chorus)',
      bpm: 116,
      seq: [
        ['E4', 1], ['E4', 1], ['E4', 2],
        ['E4', 1], ['E4', 1], ['E4', 2],
        ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
        ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5],
        ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
        ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 2], ['G4', 2],
      ],
    },
    {
      id: 'happy_bday',
      title: '6. Happy Birthday',
      bpm: 100,
      seq: [
        ['G4', 0.75], ['G4', 0.25], ['A4', 1], ['G4', 1], ['C5', 1], ['B4', 2],
        ['G4', 0.75], ['G4', 0.25], ['A4', 1], ['G4', 1], ['D5', 1], ['C5', 2],
        ['G4', 0.75], ['G4', 0.25], ['G5', 1], ['E5', 1], ['C5', 1], ['B4', 1], ['A4', 2],
        ['F5', 0.75], ['F5', 0.25], ['E5', 1], ['C5', 1], ['D5', 1], ['C5', 2],
      ],
    },
    {
      id: 'fur_elise',
      title: '7. Für Elise (Intro · Black Keys)',
      bpm: 108,
      seq: [
        ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['B4', 0.5], ['D5', 0.5], ['C5', 0.5], ['A4', 1.5],
        ['C4', 0.5], ['E4', 0.5], ['A4', 0.5], ['B4', 1.5],
        ['E4', 0.5], ['G#4', 0.5], ['B4', 0.5], ['C5', 1.5],
        ['E4', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['B4', 0.5], ['D5', 0.5], ['C5', 0.5], ['A4', 2],
      ],
    },
    {
      id: 'sight_drill',
      title: '8. Sight-Read Drill (C4–C5)',
      bpm: 92,
      isDrill: true,
      seq: [],
    },
  ];

  // Warm Acoustic Piano Web Audio Synthesizer (for touch/QWERTY/preview)
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function playPianoTone(midi, velocity = 0.7) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freq = midiToFreq(midi);
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.28 * velocity, now + 0.008);
    master.gain.exponentialRampToValueAtTime(0.09 * velocity, now + 0.25);
    master.gain.exponentialRampToValueAtTime(0.0008, now + 1.55);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5500, freq * 7.5), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(600, freq * 2.1), now + 0.65);

    // Fundamental + warm 2nd & 3rd piano harmonics
    [
      { type: 'triangle', mult: 1, gain: 0.75 },
      { type: 'sine', mult: 2, gain: 0.25 },
      { type: 'sine', mult: 3, gain: 0.1 },
    ].forEach((h) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = h.type;
      osc.frequency.setValueAtTime(freq * h.mult, now);
      g.gain.setValueAtTime(h.gain, now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + 1.6);
    });

    filter.connect(master);
    master.connect(ctx.destination);
  }

  // DOM References
  const songSelect = document.getElementById('ph-song-select');
  const modeBtn = document.getElementById('ph-mode-btn');
  const tempoBtn = document.getElementById('ph-tempo-btn');
  const labelsBtn = document.getElementById('ph-labels-btn');
  const micBtn = document.getElementById('ph-mic-btn');
  const midiBtn = document.getElementById('ph-midi-btn');
  const playBtn = document.getElementById('ph-play-btn');
  const restartBtn = document.getElementById('ph-restart-btn');
  const scoreValEl = document.getElementById('ph-score-val');
  const streakValEl = document.getElementById('ph-streak-val');
  const accValEl = document.getElementById('ph-acc-val');
  const heardValEl = document.getElementById('ph-heard-val');
  const judgeBanner = document.getElementById('ph-judge-banner');
  const overlayEl = document.getElementById('ph-overlay');
  const ovTitleEl = document.getElementById('ph-ov-title');
  const ovSubEl = document.getElementById('ph-ov-sub');
  const ovMicStartBtn = document.getElementById('ph-ov-mic-start');
  const ovStartBtn = document.getElementById('ph-ov-start');
  const highwayCanvas = document.getElementById('ph-highway-canvas');
  const staffCanvas = document.getElementById('ph-staff-canvas');
  const keyboardEl = document.getElementById('ph-keyboard');
  const hCtx = highwayCanvas.getContext('2d');
  const sCtx = staffCanvas.getContext('2d');

  // State
  const TEMPOS = [0.5, 0.75, 1.0, 1.25];
  let tempoIdx = 2;
  let waitMode = true; // true = Wait-for-Note Learn Mode; false = Guitar Hero Rhythm Mode
  let showLabels = true;
  let playing = false;
  let songTime = 0;
  let track = null;
  let curSong = SONGS[1]; // Default: Mary Had a Little Lamb
  let score = 0;
  let streak = 0;
  let hits = 0;
  let misses = 0;
  let judgeTimer = 0;
  let particles = [];
  const keyEls = new Map();
  const keyRects = new Map(); // midi -> { x, w, isBlack }
  const activeKeys = new Set();

  // Populate Song Select
  SONGS.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.title;
    if (s.id === curSong.id) opt.selected = true;
    songSelect.appendChild(opt);
  });

  // Build Realistic 2-Octave Keyboard (C4..C6 = 15 white keys, 10 black keys)
  function buildKeyboard() {
    keyboardEl.replaceChildren();
    keyEls.clear();
    const whiteMidis = [];
    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      if (!isBlackKey(m)) whiteMidis.push(m);
    }
    const whiteCount = whiteMidis.length; // 15

    // White keys
    whiteMidis.forEach((m) => {
      const btn = document.createElement('div');
      btn.className = 'ph-key-white';
      btn.dataset.midi = String(m);
      const lbl = document.createElement('span');
      lbl.className = 'ph-key-lbl';
      lbl.textContent = midiToName(m);
      btn.appendChild(lbl);
      if (MIDI_TO_QWERTY[m]) {
        const sub = document.createElement('span');
        sub.className = 'ph-key-sub';
        sub.textContent = MIDI_TO_QWERTY[m];
        btn.appendChild(sub);
      }
      bindKeyPointer(btn, m);
      keyboardEl.appendChild(btn);
      keyEls.set(m, btn);
    });

    // Black keys positioned cleanly between white keys
    let wIdx = 0;
    for (let m = MIN_MIDI; m <= MAX_MIDI; m++) {
      if (!isBlackKey(m)) {
        wIdx++;
      } else {
        const btn = document.createElement('div');
        btn.className = 'ph-key-black';
        btn.dataset.midi = String(m);
        const wPct = (100 / whiteCount) * 0.62;
        const leftPct = (wIdx * 100) / whiteCount - wPct / 2;
        btn.style.left = `${leftPct.toFixed(3)}%`;
        btn.style.width = `${wPct.toFixed(3)}%`;
        const lbl = document.createElement('span');
        lbl.className = 'ph-key-lbl';
        lbl.textContent = NOTE_NAMES[m % 12];
        btn.appendChild(lbl);
        bindKeyPointer(btn, m);
        keyboardEl.appendChild(btn);
        keyEls.set(m, btn);
      }
    }
    measureKeyRects();
  }

  function bindKeyPointer(el, midi) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      triggerNoteInput(midi, 'touch');
    });
    el.addEventListener('pointerup', () => releaseKeyVisual(midi));
    el.addEventListener('pointerleave', () => releaseKeyVisual(midi));
  }

  function measureKeyRects() {
    const kbRect = keyboardEl.getBoundingClientRect();
    if (!kbRect.width) return;
    keyRects.clear();
    keyEls.forEach((el, midi) => {
      const r = el.getBoundingClientRect();
      keyRects.set(midi, {
        x: r.left - kbRect.left,
        w: r.width,
        isBlack: isBlackKey(midi),
      });
    });
  }

  function resizeCanvases() {
    const wrap = highwayCanvas.parentElement;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    highwayCanvas.width = Math.max(300, Math.round(wrap.clientWidth * dpr));
    highwayCanvas.height = Math.max(150, Math.round(wrap.clientHeight * dpr));
    hCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sWrap = staffCanvas.parentElement;
    staffCanvas.width = Math.max(260, Math.round((sWrap.clientWidth - 16) * dpr));
    staffCanvas.height = Math.max(70, Math.round(staffCanvas.clientHeight * dpr));
    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    measureKeyRects();
  }

  function generateDrillSeq() {
    const pool = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'];
    const seq = [];
    let prev = 'C4';
    for (let i = 0; i < 32; i++) {
      let pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick === prev) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
      seq.push([pick, 1.25]);
      prev = pick;
    }
    return seq;
  }

  function loadSong(song, showStartOverlay = true) {
    curSong = song;
    const seq = song.isDrill ? generateDrillSeq() : song.seq;
    track = buildTrack(song.bpm, seq);
    songTime = 0;
    score = 0;
    streak = 0;
    hits = 0;
    misses = 0;
    particles = [];
    playing = false;
    playBtn.textContent = '▶ Play';
    updateStatsHUD();
    if (showStartOverlay) {
      ovTitleEl.textContent = song.title.replace(/^\d+\.\s*/, '');
      ovSubEl.textContent = waitMode
        ? 'Wait Mode is ON: notes glide down and wait on the gold strike bar until you play the matching key on your Kawai CL25R (via Mic or MIDI).'
        : 'Guitar Hero Mode: hit each note on-beat as it reaches the gold strike bar to build your streak multiplier!';
      overlayEl.hidden = false;
    }
  }

  function updateStatsHUD() {
    const mult = streak >= 20 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1;
    scoreValEl.textContent = score.toLocaleString();
    streakValEl.textContent = `${streak} · ${mult}×`;
    const total = hits + misses;
    accValEl.textContent = total ? `${Math.round((hits / total) * 100)}%` : '100%';
  }

  function showJudge(text, cls) {
    judgeBanner.textContent = text;
    judgeBanner.className = `ph-judge-banner is-show ${cls}`;
    judgeTimer = 0.65;
  }

  function spawnHitSparks(midi, color) {
    const kr = keyRects.get(midi);
    if (!kr) return;
    const wrap = highwayCanvas.parentElement;
    const cx = kr.x + kr.w / 2;
    const cy = wrap.clientHeight - 10;
    for (let i = 0; i < 16; i++) {
      const ang = -Math.PI * (0.1 + Math.random() * 0.8);
      const spd = 70 + Math.random() * 190;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        size: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  function flashKey(midi, cls) {
    const el = keyEls.get(midi);
    if (!el) return;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 220);
  }

  function releaseKeyVisual(midi) {
    activeKeys.delete(midi);
    const el = keyEls.get(midi);
    if (el) el.classList.remove('is-pressed');
  }

  // Handle note press from Mic, Web MIDI, Touch, or QWERTY
  function triggerNoteInput(midi, source) {
    if (midi < MIN_MIDI || midi > MAX_MIDI) {
      // Fold out-of-range octave gently onto C4..C5 for beginners if using mic
      if (source === 'mic') {
        while (midi < MIN_MIDI) midi += 12;
        while (midi > MAX_MIDI) midi -= 12;
      } else {
        return;
      }
    }
    heardValEl.textContent = midiToName(midi);
    activeKeys.add(midi);
    const el = keyEls.get(midi);
    if (el) el.classList.add('is-pressed');
    if (source !== 'mic') {
      playPianoTone(midi, 0.75);
    }

    if (!playing || !track) return;

    // Find earliest pending note matching this MIDI within hit window
    const nextPending = track.notes.find((n) => n.state === 'pending');
    if (!nextPending) return;

    if (waitMode) {
      // In Wait Mode, accept the note once it's within 0.55s of the strike bar (or paused at 0)
      const dt = nextPending.time - songTime;
      if (nextPending.midi === midi && dt <= 0.55) {
        nextPending.state = 'hit';
        hits++;
        streak++;
        const mult = streak >= 20 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1;
        score += 100 * mult;
        flashKey(midi, 'is-hit');
        spawnHitSparks(midi, '#fbbf24');
        showJudge(Math.abs(dt) < 0.14 ? 'PERFECT' : 'GOOD', Math.abs(dt) < 0.14 ? 'is-perfect' : 'is-good');
        updateStatsHUD();
      }
    } else {
      // Guitar Hero Rhythm Mode: check any pending note within +/- 0.30s
      const match = track.notes.find((n) => n.state === 'pending' && n.midi === midi && Math.abs(n.time - songTime) <= 0.32);
      if (match) {
        const err = Math.abs(match.time - songTime);
        match.state = 'hit';
        hits++;
        streak++;
        const mult = streak >= 20 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1;
        const pts = err <= 0.11 ? 150 : 90;
        score += pts * mult;
        flashKey(midi, 'is-hit');
        spawnHitSparks(midi, err <= 0.11 ? '#fbbf24' : '#4ade80');
        showJudge(err <= 0.11 ? 'PERFECT' : 'GOOD', err <= 0.11 ? 'is-perfect' : 'is-good');
        updateStatsHUD();
      }
    }
  }

  /* =========================================================================
     MICROPHONE PITCH DETECTION (YIN / Autocorrelation tuned for Kawai CL25R)
     ========================================================================= */
  let micActive = false;
  let micStream = null;
  let micAnalyser = null;
  let micBuf = null;
  let micLastMidi = -1;
  let micLastTriggerMs = 0;
  let micStableMidi = -1;
  let micStableCount = 0;

  async function toggleMic(forceOn = false) {
    if (micActive && !forceOn) {
      micActive = false;
      if (micStream) micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
      micAnalyser = null;
      micBtn.textContent = '🎙️ Mic: OFF';
      micBtn.classList.remove('is-live');
      return;
    }
    if (micActive && forceOn) return;
    try {
      const ctx = ensureAudio();
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const src = ctx.createMediaStreamSource(micStream);
      micAnalyser = ctx.createAnalyser();
      micAnalyser.fftSize = 2048;
      src.connect(micAnalyser);
      micBuf = new Float32Array(micAnalyser.fftSize);
      micActive = true;
      micBtn.textContent = '🎙️ Mic: ON';
      micBtn.classList.add('is-live');
    } catch (_err) {
      showJudge('MIC BLOCKED', 'is-miss');
    }
  }

  // YIN-style difference function pitch detector (accurate on real piano harmonics)
  function detectPitch(buf, sampleRate) {
    const n = buf.length;
    let rms = 0;
    for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / n);
    if (rms < 0.015) return -1;

    const half = n >> 1;
    const minLag = Math.floor(sampleRate / 1200); // ~D6
    const maxLag = Math.min(half - 1, Math.floor(sampleRate / 120)); // ~B2
    const diff = new Float32Array(maxLag + 1);

    for (let tau = minLag; tau <= maxLag; tau++) {
      let sum = 0;
      for (let i = 0; i < half; i++) {
        const d = buf[i] - buf[i + tau];
        sum += d * d;
      }
      diff[tau] = sum;
    }

    // Cumulative mean normalized difference
    let running = 0;
    let bestTau = -1;
    let bestVal = 1;
    for (let tau = minLag; tau <= maxLag; tau++) {
      running += diff[tau];
      const cmnd = running > 0 ? (diff[tau] * (tau - minLag + 1)) / running : 1;
      if (cmnd < 0.14) {
        while (tau + 1 <= maxLag && diff[tau + 1] < diff[tau]) tau++;
        bestTau = tau;
        break;
      }
      if (cmnd < bestVal) {
        bestVal = cmnd;
        bestTau = tau;
      }
    }
    if (bestTau <= 0 || bestVal > 0.22) return -1;
    return sampleRate / bestTau;
  }

  function pollMic() {
    if (!micActive || !micAnalyser || !audioCtx) return;
    micAnalyser.getFloatTimeDomainData(micBuf);
    const freq = detectPitch(micBuf, audioCtx.sampleRate);
    if (freq > 0) {
      const midi = Math.round(69 + 12 * Math.log2(freq / 440));
      if (midi === micStableMidi) {
        micStableCount++;
      } else {
        micStableMidi = midi;
        micStableCount = 1;
      }
      if (micStableCount >= 2) {
        const now = performance.now();
        if (midi !== micLastMidi || now - micLastTriggerMs > 280) {
          micLastMidi = midi;
          micLastTriggerMs = now;
          triggerNoteInput(midi, 'mic');
          setTimeout(() => releaseKeyVisual(midi), 220);
        }
      }
    } else {
      micStableCount = 0;
      micLastMidi = -1;
    }
  }

  /* =========================================================================
     WEB MIDI SUPPORT (for 5-pin MIDI-to-USB cable on Kawai CL25R)
     ========================================================================= */
  async function connectMIDI() {
    if (!navigator.requestMIDIAccess) {
      showJudge('NO WEB MIDI', 'is-miss');
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      let count = 0;
      const bindInput = (inp) => {
        count++;
        inp.onmidimessage = (msg) => {
          const [status, note, vel] = msg.data;
          const cmd = status & 0xf0;
          if (cmd === 0x90 && vel > 0) {
            triggerNoteInput(note, 'midi');
          } else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) {
            releaseKeyVisual(note);
          }
        };
      };
      access.inputs.forEach(bindInput);
      midiBtn.textContent = count > 0 ? `🔌 MIDI (${count})` : '🔌 MIDI: 0';
      midiBtn.classList.toggle('is-on', count > 0);
    } catch (_err) {
      showJudge('MIDI DENIED', 'is-miss');
    }
  }

  /* =========================================================================
     RENDERING: REALISTIC GUITAR-HERO HIGHWAY & TREBLE SHEET MUSIC STAFF
     ========================================================================= */
  const LOOKAHEAD_SEC = 2.6;

  function drawHighway() {
    const wrap = highwayCanvas.parentElement;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    hCtx.clearRect(0, 0, W, H);

    // Dark rosewood/ebony highway lanes aligned with the actual piano keys
    keyRects.forEach((kr) => {
      if (!kr.isBlack) {
        hCtx.fillStyle = 'rgba(255, 248, 235, 0.025)';
        hCtx.fillRect(kr.x, 0, kr.w, H);
        hCtx.strokeStyle = 'rgba(212, 166, 86, 0.12)';
        hCtx.lineWidth = 1;
        hCtx.beginPath();
        hCtx.moveTo(kr.x, 0);
        hCtx.lineTo(kr.x, H);
        hCtx.stroke();
      } else {
        hCtx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        hCtx.fillRect(kr.x, 0, kr.w, H);
      }
    });

    // Subtle beat grid lines scrolling down
    if (track) {
      const secPerBeat = 60 / track.bpm;
      const firstBeat = Math.floor(songTime / secPerBeat);
      for (let b = firstBeat; b < firstBeat + 12; b++) {
        const bt = b * secPerBeat;
        const dt = bt - songTime;
        if (dt < 0 || dt > LOOKAHEAD_SEC) continue;
        const y = H - (dt / LOOKAHEAD_SEC) * H;
        hCtx.strokeStyle = b % 4 === 0 ? 'rgba(212, 166, 86, 0.22)' : 'rgba(255, 255, 255, 0.06)';
        hCtx.lineWidth = b % 4 === 0 ? 1.5 : 1;
        hCtx.beginPath();
        hCtx.moveTo(0, y);
        hCtx.lineTo(W, y);
        hCtx.stroke();
      }
    }

    // Gold Guitar-Hero Strike Bar right above the piano keys
    const strikeY = H - 8;
    const barGrad = hCtx.createLinearGradient(0, strikeY - 6, 0, H);
    barGrad.addColorStop(0, 'rgba(212, 166, 86, 0)');
    barGrad.addColorStop(0.5, 'rgba(212, 166, 86, 0.55)');
    barGrad.addColorStop(1, 'rgba(251, 191, 36, 0.9)');
    hCtx.fillStyle = barGrad;
    hCtx.fillRect(0, strikeY - 6, W, 14);

    // Highlight target key on keyboard
    keyEls.forEach((el) => el.classList.remove('is-target'));
    const nextPending = track ? track.notes.find((n) => n.state === 'pending') : null;
    if (nextPending && nextPending.time - songTime <= 1.2) {
      const tel = keyEls.get(nextPending.midi);
      if (tel) tel.classList.add('is-target');
    }

    // Falling Note Bars
    if (track) {
      for (const n of track.notes) {
        if (n.state === 'hit') continue;
        const dt = n.time - songTime;
        if (dt > LOOKAHEAD_SEC + 0.5 || dt + n.dur < -0.5) continue;
        const kr = keyRects.get(n.midi);
        if (!kr) continue;

        const botY = strikeY - (dt / LOOKAHEAD_SEC) * strikeY;
        const barH = Math.max(22, (n.dur / LOOKAHEAD_SEC) * strikeY);
        const topY = botY - barH;
        const pad = kr.isBlack ? 1 : 3;
        const bx = kr.x + pad;
        const bw = Math.max(10, kr.w - pad * 2);

        const isNext = n === nextPending;
        const grad = hCtx.createLinearGradient(bx, topY, bx, botY);
        if (n.state === 'missed') {
          grad.addColorStop(0, '#7f1d1d');
          grad.addColorStop(1, '#ef4444');
        } else if (kr.isBlack) {
          grad.addColorStop(0, isNext ? '#fbbf24' : '#d97706');
          grad.addColorStop(1, isNext ? '#f59e0b' : '#92400e');
        } else {
          grad.addColorStop(0, isNext ? '#fef08a' : '#d4a656');
          grad.addColorStop(1, isNext ? '#f59e0b' : '#855817');
        }

        hCtx.save();
        hCtx.fillStyle = grad;
        hCtx.strokeStyle = isNext ? '#fffbeb' : 'rgba(255, 245, 225, 0.45)';
        hCtx.lineWidth = isNext ? 2 : 1;
        roundRect(hCtx, bx, topY, bw, barH, 6);
        hCtx.fill();
        hCtx.stroke();

        if (showLabels && barH >= 20) {
          hCtx.fillStyle = '#18110e';
          hCtx.font = `800 ${kr.isBlack ? 10 : 12}px -apple-system, sans-serif`;
          hCtx.textAlign = 'center';
          hCtx.textBaseline = 'middle';
          hCtx.fillText(NOTE_NAMES[n.midi % 12], bx + bw / 2, botY - Math.min(13, barH / 2));
        }
        hCtx.restore();
      }
    }

    // Hit Spark Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      hCtx.globalAlpha = Math.max(0, p.life / p.maxLife);
      hCtx.fillStyle = p.color;
      hCtx.beginPath();
      hCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      hCtx.fill();
    }
    hCtx.globalAlpha = 1;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  // Live Real Sheet Music Treble Staff (C4 ledger line up to C6)
  function drawStaff() {
    const W = staffCanvas.clientWidth;
    const H = staffCanvas.clientHeight;
    sCtx.clearRect(0, 0, W, H);

    const lineGap = Math.max(9, Math.min(12, H * 0.125));
    const bottomLineY = H * 0.68; // E4 = step 2

    // 5 Staff Lines (E4, G4, B4, D5, F5 -> steps 2, 4, 6, 8, 10)
    sCtx.strokeStyle = '#3b2b22';
    sCtx.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) {
      const y = bottomLineY - i * lineGap;
      sCtx.beginPath();
      sCtx.moveTo(14, y);
      sCtx.lineTo(W - 14, y);
      sCtx.stroke();
    }

    // Treble Clef glyph
    sCtx.fillStyle = '#241812';
    sCtx.font = `400 ${Math.round(lineGap * 4.9)}px Georgia, serif`;
    sCtx.textBaseline = 'middle';
    sCtx.textAlign = 'left';
    sCtx.fillText('𝄞', 16, bottomLineY - lineGap * 1.9);

    if (!track) return;
    const upcoming = track.notes.filter((n) => n.state === 'pending').slice(0, 8);
    const startX = 68;
    const stepX = Math.max(36, (W - startX - 24) / 8);

    upcoming.forEach((n, idx) => {
      const x = startX + idx * stepX;
      const step = midiToStaffStep(n.midi); // E4=2, C4=0
      const y = bottomLineY - (step - 2) * (lineGap / 2);
      const isNext = idx === 0;

      // Ledger lines (Middle C = step 0, A5 = step 12, C6 = step 14)
      sCtx.strokeStyle = '#3b2b22';
      sCtx.lineWidth = 1.3;
      if (step <= 0) {
        for (let s = 0; s >= step; s -= 2) {
          const ly = bottomLineY - (s - 2) * (lineGap / 2);
          sCtx.beginPath();
          sCtx.moveTo(x - 11, ly);
          sCtx.lineTo(x + 11, ly);
          sCtx.stroke();
        }
      }
      if (step >= 12) {
        for (let s = 12; s <= step; s += 2) {
          const ly = bottomLineY - (s - 2) * (lineGap / 2);
          sCtx.beginPath();
          sCtx.moveTo(x - 11, ly);
          sCtx.lineTo(x + 11, ly);
          sCtx.stroke();
        }
      }

      // Sharp accidental (#)
      if (isBlackKey(n.midi)) {
        sCtx.fillStyle = isNext ? '#b45309' : '#241812';
        sCtx.font = `700 ${Math.round(lineGap * 1.5)}px Georgia, serif`;
        sCtx.textAlign = 'right';
        sCtx.fillText('♯', x - 8, y + 1);
      }

      // Note head
      sCtx.save();
      sCtx.translate(x, y);
      sCtx.rotate(-0.28);
      sCtx.fillStyle = isNext ? '#d97706' : '#1c1410';
      sCtx.beginPath();
      sCtx.ellipse(0, 0, lineGap * 0.56, lineGap * 0.41, 0, 0, Math.PI * 2);
      sCtx.fill();
      sCtx.restore();

      // Note stem
      sCtx.strokeStyle = isNext ? '#b45309' : '#1c1410';
      sCtx.lineWidth = 1.6;
      const stemUp = step < 6;
      sCtx.beginPath();
      if (stemUp) {
        sCtx.moveTo(x + lineGap * 0.5, y);
        sCtx.lineTo(x + lineGap * 0.5, y - lineGap * 2.6);
      } else {
        sCtx.moveTo(x - lineGap * 0.5, y);
        sCtx.lineTo(x - lineGap * 0.5, y + lineGap * 2.6);
      }
      sCtx.stroke();

      // Optional letter hint beneath the active note
      if (showLabels && isNext) {
        sCtx.fillStyle = '#92400e';
        sCtx.font = '800 11px -apple-system, sans-serif';
        sCtx.textAlign = 'center';
        sCtx.fillText(midiToName(n.midi), x, H - 8);
      }
    });
  }

  /* =========================================================================
     MAIN 60 FPS GAME LOOP
     ========================================================================= */
  let lastTs = performance.now();
  function tick(ts) {
    const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    pollMic();

    if (judgeTimer > 0) {
      judgeTimer -= rawDt;
      if (judgeTimer <= 0) judgeBanner.classList.remove('is-show');
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
      p.vy += 320 * rawDt;
      p.life -= rawDt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (playing && track) {
      const speed = TEMPOS[tempoIdx];
      const nextPending = track.notes.find((n) => n.state === 'pending');

      if (waitMode) {
        if (nextPending && songTime + rawDt * speed >= nextPending.time) {
          songTime = nextPending.time; // Pause smoothly right on the gold strike bar!
        } else {
          songTime += rawDt * speed;
        }
      } else {
        songTime += rawDt * speed;
        for (const n of track.notes) {
          if (n.state === 'pending' && songTime - n.time > 0.32) {
            n.state = 'missed';
            misses++;
            streak = 0;
            showJudge('MISS', 'is-miss');
            updateStatsHUD();
          }
        }
      }

      // Song Complete!
      if (!track.notes.some((n) => n.state === 'pending') && songTime >= track.duration - 0.8) {
        playing = false;
        playBtn.textContent = '▶ Play';
        const total = hits + misses;
        const pct = total ? Math.round((hits / total) * 100) : 100;
        ovTitleEl.textContent = `🎉 Song Complete · ${pct}%`;
        ovSubEl.textContent = `Score: ${score.toLocaleString()} · Hits: ${hits}/${total}. Try turning ABC: OFF to read straight off the treble staff, or switch to Guitar Hero Rhythm Mode!`;
        overlayEl.hidden = false;
      }
    }

    drawHighway();
    drawStaff();
    requestAnimationFrame(tick);
  }

  // UI Event Bindings
  songSelect.addEventListener('change', () => {
    const found = SONGS.find((s) => s.id === songSelect.value) || SONGS[0];
    loadSong(found, true);
  });

  modeBtn.addEventListener('click', () => {
    waitMode = !waitMode;
    modeBtn.textContent = waitMode ? '🎓 Wait Mode' : '🎸 Rhythm Mode';
    modeBtn.classList.toggle('ph-btn-gold', waitMode);
  });

  tempoBtn.addEventListener('click', () => {
    tempoIdx = (tempoIdx + 1) % TEMPOS.length;
    tempoBtn.textContent = `${Math.round(TEMPOS[tempoIdx] * 100)}% Tempo`;
  });

  labelsBtn.addEventListener('click', () => {
    showLabels = !showLabels;
    labelsBtn.textContent = showLabels ? 'ABC: ON' : 'ABC: OFF';
    labelsBtn.classList.toggle('is-on', showLabels);
    keyboardEl.classList.toggle('hide-labels', !showLabels);
  });

  micBtn.addEventListener('click', () => toggleMic(false));
  midiBtn.addEventListener('click', () => connectMIDI());

  function startPlaying() {
    ensureAudio();
    overlayEl.hidden = true;
    if (!track || !track.notes.some((n) => n.state === 'pending')) {
      loadSong(curSong, false);
    }
    playing = true;
    playBtn.textContent = '⏸ Pause';
  }

  playBtn.addEventListener('click', () => {
    if (playing) {
      playing = false;
      playBtn.textContent = '▶ Play';
    } else {
      startPlaying();
    }
  });

  restartBtn.addEventListener('click', () => {
    loadSong(curSong, false);
    startPlaying();
  });

  ovStartBtn.addEventListener('click', () => startPlaying());
  ovMicStartBtn.addEventListener('click', async () => {
    await toggleMic(true);
    startPlaying();
  });

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'Space') {
      e.preventDefault();
      playBtn.click();
      return;
    }
    const midi = QWERTY_MAP[e.code];
    if (midi !== undefined) {
      e.preventDefault();
      triggerNoteInput(midi, 'qwerty');
    }
  });

  window.addEventListener('keyup', (e) => {
    const midi = QWERTY_MAP[e.code];
    if (midi !== undefined) releaseKeyVisual(midi);
  });

  window.addEventListener('resize', resizeCanvases);

  buildKeyboard();
  resizeCanvases();
  loadSong(curSong, true);
  requestAnimationFrame(tick);
})();
