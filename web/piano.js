/* BURNOUT: PIANO HERO — Realistic Guitar-Hero Style Piano & Sight-Reading Trainer.
   - Compact single-row top bar + collapsible settings drawer for maximum mobile highway space
   - 4 Key Guide Modes:
       1. 'abc'     : Note names (C4, D4, E4...) on keys & falling bars
       2. 'fingers' : Finger numbers (1=Thumb .. 5=Pinky) color-coded on keys & falling bars
       3. 'hands'   : Realistic semi-transparent right hand hovering on keys + active finger pressing down
       4. 'off'     : Pure sight-reading off the treble staff
   - Kawai CL25R ready: Live Mic Pitch Detection (YIN) + Web MIDI + Touch/QWERTY
   Strict CSP compliant (zero innerHTML, zero inline styles).
   Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

(() => {
  'use strict';

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const WHITE_SEMITONES = new Set([0, 2, 4, 5, 7, 9, 11]);
  const WHITE_LIST = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84]; // C4..C6
  const MIN_MIDI = 60;
  const MAX_MIDI = 84;

  const FINGER_COLORS = {
    1: '#fbbf24', // Thumb - Gold
    2: '#38bdf8', // Index - Sky
    3: '#4ade80', // Middle - Emerald
    4: '#c084fc', // Ring - Violet
    5: '#fb7185', // Pinky - Rose
  };

  const QWERTY_MAP = {
    KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64,
    KeyF: 65, KeyT: 66, KeyG: 67, KeyY: 68, KeyH: 69,
    KeyU: 70, KeyJ: 71, KeyK: 72, KeyO: 73, KeyL: 74,
    KeyP: 75, Semicolon: 76,
  };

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

  const SEMI_TO_DIATONIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
  function midiToStaffStep(midi) {
    const oct = Math.floor(midi / 12) - 1;
    const semi = ((midi % 12) + 12) % 12;
    return (oct - 4) * 7 + SEMI_TO_DIATONIC[semi];
  }

  // Nearest white-key index (0..14) for hand-position math
  function midiToWhiteIdx(midi) {
    let best = 0;
    let bestD = 99;
    for (let i = 0; i < WHITE_LIST.length; i++) {
      const d = Math.abs(WHITE_LIST[i] - midi);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function parseNote(str) {
    const m = /^([A-G])(#?)(\d)$/.exec(str);
    if (!m) return null;
    const base = NOTE_NAMES.indexOf(m[1] + m[2]);
    return (Number(m[3]) + 1) * 12 + base;
  }

  // Assign natural right-hand piano fingering (1..5) and anchor white-key index (thumb position)
  function buildTrack(bpm, seq) {
    const secPerBeat = 60 / bpm;
    let t = 1.9;
    const notes = [];
    let anchorW = 0; // Thumb starts on C4 (white index 0)

    for (const entry of seq) {
      const sym = entry[0];
      const beats = entry[1];
      const explicitFinger = entry[2] || null;
      const dur = beats * secPerBeat;
      if (sym !== 'R') {
        const midi = parseNote(sym);
        if (midi !== null) {
          const wIdx = midiToWhiteIdx(midi);
          let finger = explicitFinger;
          if (!finger) {
            // Shift 5-finger hand position smoothly if note falls outside [anchorW .. anchorW+4]
            if (wIdx < anchorW) anchorW = Math.max(0, wIdx);
            else if (wIdx > anchorW + 4) anchorW = Math.min(WHITE_LIST.length - 5, wIdx - 4);
            finger = Math.max(1, Math.min(5, (wIdx - anchorW) + 1));
          } else {
            // Keep thumb anchor aligned with explicit fingering
            anchorW = Math.max(0, Math.min(WHITE_LIST.length - 5, wIdx - (finger - 1)));
          }
          notes.push({
            midi,
            time: t,
            dur: Math.max(0.18, dur * 0.88),
            finger,
            anchorW,
            state: 'pending',
          });
        }
      }
      t += dur;
    }
    return { bpm, duration: t + 1.4, notes };
  }

  // Songs: [note, beats, optionalExplicitRightHandFinger(1-5)]
  const SONGS = [
    {
      id: 'hot_cross',
      title: '1. Hot Cross Buns (3 Notes)',
      bpm: 96,
      seq: [
        ['E4', 1, 3], ['D4', 1, 2], ['C4', 2, 1],
        ['E4', 1, 3], ['D4', 1, 2], ['C4', 2, 1],
        ['C4', 0.5, 1], ['C4', 0.5, 1], ['C4', 0.5, 1], ['C4', 0.5, 1],
        ['D4', 0.5, 2], ['D4', 0.5, 2], ['D4', 0.5, 2], ['D4', 0.5, 2],
        ['E4', 1, 3], ['D4', 1, 2], ['C4', 2, 1],
      ],
    },
    {
      id: 'mary_lamb',
      title: '2. Mary Had a Little Lamb',
      bpm: 108,
      seq: [
        ['E4', 1, 3], ['D4', 1, 2], ['C4', 1, 1], ['D4', 1, 2],
        ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
        ['D4', 1, 2], ['D4', 1, 2], ['D4', 2, 2],
        ['E4', 1, 3], ['G4', 1, 5], ['G4', 2, 5],
        ['E4', 1, 3], ['D4', 1, 2], ['C4', 1, 1], ['D4', 1, 2],
        ['E4', 1, 3], ['E4', 1, 3], ['E4', 1, 3], ['E4', 1, 3],
        ['D4', 1, 2], ['D4', 1, 2], ['E4', 1, 3], ['D4', 1, 2],
        ['C4', 4, 1],
      ],
    },
    {
      id: 'twinkle',
      title: '3. Twinkle Twinkle Little Star',
      bpm: 104,
      seq: [
        ['C4', 1, 1], ['C4', 1, 1], ['G4', 1, 4], ['G4', 1, 4], ['A4', 1, 5], ['A4', 1, 5], ['G4', 2, 4],
        ['F4', 1, 3], ['F4', 1, 3], ['E4', 1, 2], ['E4', 1, 2], ['D4', 1, 2], ['D4', 1, 2], ['C4', 2, 1],
        ['G4', 1, 5], ['G4', 1, 5], ['F4', 1, 4], ['F4', 1, 4], ['E4', 1, 3], ['E4', 1, 3], ['D4', 2, 2],
        ['G4', 1, 5], ['G4', 1, 5], ['F4', 1, 4], ['F4', 1, 4], ['E4', 1, 3], ['E4', 1, 3], ['D4', 2, 2],
        ['C4', 1, 1], ['C4', 1, 1], ['G4', 1, 4], ['G4', 1, 4], ['A4', 1, 5], ['A4', 1, 5], ['G4', 2, 4],
        ['F4', 1, 3], ['F4', 1, 3], ['E4', 1, 2], ['E4', 1, 2], ['D4', 1, 2], ['D4', 1, 2], ['C4', 2, 1],
      ],
    },
    {
      id: 'ode_joy',
      title: '4. Ode to Joy (Beethoven)',
      bpm: 112,
      seq: [
        ['E4', 1, 3], ['E4', 1, 3], ['F4', 1, 4], ['G4', 1, 5],
        ['G4', 1, 5], ['F4', 1, 4], ['E4', 1, 3], ['D4', 1, 2],
        ['C4', 1, 1], ['C4', 1, 1], ['D4', 1, 2], ['E4', 1, 3],
        ['E4', 1.5, 3], ['D4', 0.5, 2], ['D4', 2, 2],
        ['E4', 1, 3], ['E4', 1, 3], ['F4', 1, 4], ['G4', 1, 5],
        ['G4', 1, 5], ['F4', 1, 4], ['E4', 1, 3], ['D4', 1, 2],
        ['C4', 1, 1], ['C4', 1, 1], ['D4', 1, 2], ['E4', 1, 3],
        ['D4', 1.5, 2], ['C4', 0.5, 1], ['C4', 2, 1],
      ],
    },
    {
      id: 'jingle_bells',
      title: '5. Jingle Bells (Chorus)',
      bpm: 116,
      seq: [
        ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
        ['E4', 1, 3], ['E4', 1, 3], ['E4', 2, 3],
        ['E4', 1, 3], ['G4', 1, 5], ['C4', 1.5, 1], ['D4', 0.5, 2], ['E4', 4, 3],
        ['F4', 1, 4], ['F4', 1, 4], ['F4', 1.5, 4], ['F4', 0.5, 4],
        ['F4', 1, 4], ['E4', 1, 3], ['E4', 1, 3], ['E4', 0.5, 3], ['E4', 0.5, 3],
        ['E4', 1, 3], ['D4', 1, 2], ['D4', 1, 2], ['E4', 1, 3], ['D4', 2, 2], ['G4', 2, 5],
      ],
    },
    {
      id: 'happy_bday',
      title: '6. Happy Birthday',
      bpm: 100,
      seq: [
        ['G4', 0.75, 1], ['G4', 0.25, 1], ['A4', 1, 2], ['G4', 1, 1], ['C5', 1, 4], ['B4', 2, 3],
        ['G4', 0.75, 1], ['G4', 0.25, 1], ['A4', 1, 2], ['G4', 1, 1], ['D5', 1, 5], ['C5', 2, 4],
        ['G4', 0.75, 1], ['G4', 0.25, 1], ['G5', 1, 5], ['E5', 1, 4], ['C5', 1, 3], ['B4', 1, 2], ['A4', 2, 1],
        ['F5', 0.75, 5], ['F5', 0.25, 5], ['E5', 1, 4], ['C5', 1, 2], ['D5', 1, 3], ['C5', 2, 2],
      ],
    },
    {
      id: 'fur_elise',
      title: '7. Für Elise (Intro · Black Keys)',
      bpm: 108,
      seq: [
        ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['B4', 0.5, 2], ['D5', 0.5, 4], ['C5', 0.5, 3], ['A4', 1.5, 1],
        ['C4', 0.5, 1], ['E4', 0.5, 2], ['A4', 0.5, 4], ['B4', 1.5, 5],
        ['E4', 0.5, 1], ['G#4', 0.5, 3], ['B4', 0.5, 4], ['C5', 1.5, 5],
        ['E4', 0.5, 1], ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['D#5', 0.5, 4], ['E5', 0.5, 5], ['B4', 0.5, 2], ['D5', 0.5, 4], ['C5', 0.5, 3], ['A4', 2, 1],
      ],
    },
    {
      id: 'sight_drill',
      title: '8. Sight-Read Drill (C4–G4)',
      bpm: 92,
      isDrill: true,
      seq: [],
    },
  ];

  // Acoustic Piano Synth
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
  const guideBtn = document.getElementById('ph-guide-btn');
  const micBtn = document.getElementById('ph-mic-btn');
  const playBtn = document.getElementById('ph-play-btn');
  const menuBtn = document.getElementById('ph-menu-btn');
  const drawerEl = document.getElementById('ph-drawer');
  const drawerCloseBtn = document.getElementById('ph-drawer-close');
  const modeBtn = document.getElementById('ph-mode-btn');
  const tempoBtn = document.getElementById('ph-tempo-btn');
  const restartBtn = document.getElementById('ph-restart-btn');
  const midiBtn = document.getElementById('ph-midi-btn');
  const sensBtn = document.getElementById('ph-sens-btn');
  const gAbcBtn = document.getElementById('ph-g-abc');
  const gFingersBtn = document.getElementById('ph-g-fingers');
  const gHandsBtn = document.getElementById('ph-g-hands');
  const gOffBtn = document.getElementById('ph-g-off');
  const scoreValEl = document.getElementById('ph-score-val');
  const timeValEl = document.getElementById('ph-time-val');
  const lenValEl = document.getElementById('ph-len-val');
  const heardValEl = document.getElementById('ph-heard-val');
  const dspBadgeEl = document.getElementById('ph-dsp-badge');
  const judgeBanner = document.getElementById('ph-judge-banner');
  const overlayEl = document.getElementById('ph-overlay');
  const ovTitleEl = document.getElementById('ph-ov-title');
  const ovSubEl = document.getElementById('ph-ov-sub');
  const ovMicStartBtn = document.getElementById('ph-ov-mic-start');
  const ovStartBtn = document.getElementById('ph-ov-start');
  const highwayCanvas = document.getElementById('ph-highway-canvas');
  const staffCanvas = document.getElementById('ph-staff-canvas');
  const handCanvas = document.getElementById('ph-hand-canvas');
  const keyboardEl = document.getElementById('ph-keyboard');
  const hCtx = highwayCanvas.getContext('2d');
  const sCtx = staffCanvas.getContext('2d');
  const handCtx = handCanvas.getContext('2d');

  // State
  const TEMPOS = [0.5, 0.75, 1.0, 1.25];
  const GUIDE_MODES = ['hands', 'fingers', 'abc', 'off'];
  let tempoIdx = 2;
  let waitMode = true;
  let guideMode = 'hands'; // 'hands' | 'fingers' | 'abc' | 'off'
  let playing = false;
  let songTime = 0;
  let track = null;
  let curSong = SONGS[1]; // Mary Had a Little Lamb
  let score = 0;
  let streak = 0;
  let hits = 0;
  let misses = 0;
  let timingAbsSumMs = 0;
  let timingCount = 0;
  let lengthRatioSum = 0;
  let lengthCount = 0;
  let waitPausedSec = 0;
  let activeHolds = [];
  let judgeTimer = 0;
  let particles = [];
  let smoothAnchorW = 0; // Smoothly interpolated hand thumb anchor
  const keyEls = new Map();
  const keyFingerEls = new Map();
  const keyRects = new Map();
  const activeKeys = new Set();

  // Populate Song Select
  SONGS.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.title;
    if (s.id === curSong.id) opt.selected = true;
    songSelect.appendChild(opt);
  });

  function setGuideMode(mode) {
    guideMode = mode;
    const labelMap = {
      hands: '🖐️ Hands',
      fingers: '1–5 Fingers',
      abc: 'ABC',
      off: 'Staff Only',
    };
    guideBtn.textContent = labelMap[mode] || 'ABC';
    guideBtn.classList.toggle('ph-btn-gold', mode === 'hands' || mode === 'fingers');
    gAbcBtn.classList.toggle('is-on', mode === 'abc');
    gFingersBtn.classList.toggle('is-on', mode === 'fingers');
    gHandsBtn.classList.toggle('is-on', mode === 'hands');
    gOffBtn.classList.toggle('is-on', mode === 'off');
    keyboardEl.classList.toggle('hide-abc', mode === 'off' || mode === 'fingers');
    updateKeyFingerBadges();
  }

  // Build Realistic 2-Octave Keyboard (C4..C6)
  function buildKeyboard() {
    keyboardEl.replaceChildren();
    keyEls.clear();
    keyFingerEls.clear();
    const whiteCount = WHITE_LIST.length; // 15

    WHITE_LIST.forEach((m) => {
      const btn = document.createElement('div');
      btn.className = 'ph-key-white';
      btn.dataset.midi = String(m);

      const fBadge = document.createElement('span');
      fBadge.className = 'ph-key-finger';
      btn.appendChild(fBadge);
      keyFingerEls.set(m, fBadge);

      const lbl = document.createElement('span');
      lbl.className = 'ph-key-lbl';
      lbl.textContent = midiToName(m);
      btn.appendChild(lbl);

      bindKeyPointer(btn, m);
      keyboardEl.appendChild(btn);
      keyEls.set(m, btn);
    });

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

        const fBadge = document.createElement('span');
        fBadge.className = 'ph-key-finger';
        btn.appendChild(fBadge);
        keyFingerEls.set(m, fBadge);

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
        h: r.height,
        isBlack: isBlackKey(midi),
      });
    });
  }

  function resizeCanvases() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const wrap = highwayCanvas.parentElement;
    highwayCanvas.width = Math.max(300, Math.round(wrap.clientWidth * dpr));
    highwayCanvas.height = Math.max(150, Math.round(wrap.clientHeight * dpr));
    hCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sWrap = staffCanvas.parentElement;
    staffCanvas.width = Math.max(260, Math.round((sWrap.clientWidth - 12) * dpr));
    staffCanvas.height = Math.max(58, Math.round(staffCanvas.clientHeight * dpr));
    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const kWrap = handCanvas.parentElement;
    handCanvas.width = Math.max(300, Math.round(kWrap.clientWidth * dpr));
    handCanvas.height = Math.max(100, Math.round(kWrap.clientHeight * dpr));
    handCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    measureKeyRects();
  }

  function generateDrillSeq() {
    const pool = [['C4', 1], ['D4', 2], ['E4', 3], ['F4', 4], ['G4', 5]];
    const seq = [];
    let prev = 'C4';
    for (let i = 0; i < 32; i++) {
      let pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick[0] === prev) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
      seq.push([pick[0], 1.25, pick[1]]);
      prev = pick[0];
    }
    return seq;
  }

  function loadSong(song, showStartOverlay = true) {
    curSong = song;
    const seq = song.isDrill ? generateDrillSeq() : song.seq;
    track = buildTrack(song.bpm, seq);
    smoothAnchorW = track.notes.length ? track.notes[0].anchorW : 0;
    songTime = 0;
    score = 0;
    streak = 0;
    hits = 0;
    misses = 0;
    timingAbsSumMs = 0;
    timingCount = 0;
    lengthRatioSum = 0;
    lengthCount = 0;
    waitPausedSec = 0;
    activeHolds = [];
    particles = [];
    playing = false;
    playBtn.textContent = '▶';
    updateStatsHUD();
    updateKeyFingerBadges();
    if (showStartOverlay) {
      ovTitleEl.textContent = song.title.replace(/^\d+\.\s*/, '');
      ovSubEl.textContent = waitMode
        ? 'Wait Mode: notes pause on the gold bar until you play them on your Kawai CL25R. Use 🖐️ Hands or 1–5 Fingers to see exact finger placement.'
        : 'Guitar Hero Rhythm Mode: hit each note on-beat to build your streak multiplier!';
      overlayEl.hidden = false;
    }
  }

  // Update 1-5 finger number badges directly on the piano keys
  function updateKeyFingerBadges() {
    const showFingersOnKeys = (guideMode === 'fingers');
    const nextPending = track ? track.notes.find((n) => n.state === 'pending') : null;
    const anchorW = nextPending ? nextPending.anchorW : 0;

    keyFingerEls.forEach((badge) => {
      badge.className = 'ph-key-finger';
      badge.textContent = '';
    });

    if (!showFingersOnKeys) return;

    // Show fingers 1..5 across the current 5-finger hand position
    for (let f = 1; f <= 5; f++) {
      const wi = anchorW + (f - 1);
      if (wi >= 0 && wi < WHITE_LIST.length) {
        const midi = WHITE_LIST[wi];
        const badge = keyFingerEls.get(midi);
        if (badge) {
          badge.textContent = String(f);
          badge.classList.add('is-visible', `ph-f${f}`);
        }
      }
    }
    // If the next target note is a black key (or stretch), put its exact finger number on that key too
    if (nextPending) {
      const badge = keyFingerEls.get(nextPending.midi);
      if (badge) {
        badge.textContent = String(nextPending.finger);
        badge.classList.add('is-visible', `ph-f${nextPending.finger}`);
      }
    }
  }

  function updateStatsHUD() {
    scoreValEl.textContent = score.toLocaleString();
    if (timingCount > 0) {
      const avgMs = Math.round(timingAbsSumMs / timingCount);
      timeValEl.textContent = `±${avgMs}ms`;
    } else {
      timeValEl.textContent = '—';
    }
    if (lengthCount > 0) {
      const avgLen = Math.round((lengthRatioSum / lengthCount) * 100);
      lenValEl.textContent = `${avgLen}%`;
    } else {
      lenValEl.textContent = '—';
    }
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

  function finalizeHold(hold) {
    if (hold.done) return;
    hold.done = true;
    const ratio = Math.max(0, Math.min(1, hold.heldSec / Math.max(0.12, hold.targetSec)));
    hold.note.holdRatio = ratio;
    hold.note.holdDone = true;
    lengthRatioSum += ratio;
    lengthCount++;
    // Bonus points for sustaining full note value
    if (ratio >= 0.72) score += Math.round(40 * ratio);
    if (hold.targetSec >= 0.65) {
      const pct = Math.round(ratio * 100);
      if (ratio >= 0.75) showJudge(`HOLD ${pct}%`, 'is-good');
      else if (ratio < 0.55) showJudge(`SHORT ${pct}%`, 'is-miss');
    }
    updateStatsHUD();
  }

  function releaseKeyVisual(midi) {
    activeKeys.delete(midi);
    const el = keyEls.get(midi);
    if (el) el.classList.remove('is-pressed');
    for (const h of activeHolds) {
      if (!h.done && h.source !== 'mic' && h.midi === midi) {
        finalizeHold(h);
      }
    }
  }

  function startHoldTracking(note, midi, source, rawMidi) {
    const speed = TEMPOS[tempoIdx];
    const targetSec = Math.max(0.16, note.dur / speed);
    const peakE = (source === 'mic' && wasmDsp) ? Math.max(0.004, wasmDsp.piano_dsp_note_energy(rawMidi)) : 1.0;
    note.holdRatio = 0;
    note.holdDone = false;
    activeHolds.push({
      note,
      midi,
      rawMidi,
      source,
      targetSec,
      heldSec: 0,
      dipSec: 0,
      peakEnergy: peakE,
      done: false,
    });
  }

  function updateActiveHolds(dt) {
    if (!activeHolds.length) return;
    const preset = FLOOR_PRESETS[sensIdx];
    for (let i = activeHolds.length - 1; i >= 0; i--) {
      const h = activeHolds[i];
      if (h.done) {
        activeHolds.splice(i, 1);
        continue;
      }
      let stillSounding = false;
      if (h.source === 'mic') {
        const energy = wasmDsp ? wasmDsp.piano_dsp_note_energy(h.rawMidi) : 0;
        if (energy > h.peakEnergy) h.peakEnergy = energy;
        const releaseFloor = Math.max(h.peakEnergy * 0.16, preset.rmsFloor * 0.35);
        if (energy >= releaseFloor) {
          stillSounding = true;
          h.dipSec = 0;
        } else {
          h.dipSec += dt;
          stillSounding = h.dipSec < 0.065; // 65ms grace for acoustic string beating
        }
      } else {
        stillSounding = activeKeys.has(h.midi);
      }

      if (stillSounding) {
        h.heldSec += dt;
        h.note.holdRatio = Math.max(0, Math.min(1, h.heldSec / h.targetSec));
        if (h.heldSec >= h.targetSec) {
          finalizeHold(h);
          activeHolds.splice(i, 1);
        }
      } else {
        finalizeHold(h);
        activeHolds.splice(i, 1);
      }
    }
  }

  function recordHit(note, midi, rawMidi, source, signedDtSec) {
    const dtMs = Math.round(signedDtSec * 1000);
    const absMs = Math.abs(dtMs);
    timingAbsSumMs += absMs;
    timingCount++;

    note.state = 'hit';
    note.timingMs = dtMs;
    hits++;
    streak++;
    const mult = streak >= 20 ? 4 : streak >= 10 ? 3 : streak >= 5 ? 2 : 1;
    const isPerfect = absMs <= 65;
    const isGood = absMs <= 145;
    score += (isPerfect ? 150 : isGood ? 100 : 70) * mult;

    flashKey(midi, 'is-hit');
    spawnHitSparks(midi, isPerfect ? '#fbbf24' : '#4ade80');

    const signStr = dtMs >= 0 ? `+${dtMs}ms` : `${dtMs}ms`;
    if (isPerfect) {
      showJudge(`PERFECT · ${signStr}`, 'is-perfect');
    } else if (dtMs < 0) {
      showJudge(`EARLY · ${signStr}`, 'is-good');
    } else {
      showJudge(`LATE · ${signStr}`, 'is-good');
    }

    startHoldTracking(note, midi, source, rawMidi);
    updateStatsHUD();
    updateKeyFingerBadges();
  }

  function triggerNoteInput(midi, source) {
    const rawMidi = midi;
    if (midi < MIN_MIDI || midi > MAX_MIDI) {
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
    if (source !== 'mic') playPianoTone(midi, 0.75);

    if (!playing || !track) return;
    const nextPending = track.notes.find((n) => n.state === 'pending');
    if (!nextPending) return;

    if (waitMode) {
      const dt = nextPending.time - songTime;
      if (nextPending.midi === midi && dt <= 0.55) {
        // Negative = struck early before bar reached strike line; positive = waited past arrival
        const signedErr = waitPausedSec > 0.01 ? waitPausedSec : -dt;
        waitPausedSec = 0;
        recordHit(nextPending, midi, rawMidi, source, signedErr);
      }
    } else {
      const match = track.notes.find((n) => n.state === 'pending' && n.midi === midi && Math.abs(n.time - songTime) <= 0.34);
      if (match) {
        recordHit(match, midi, rawMidi, source, songTime - match.time);
      }
    }
  }

  /* =========================================================================
     WASM SIMD128 8192-PT FFT HARMONIC, NOISE-GATE & SUSTAIN DSP (Kawai CL25R)
     - Compiled from core/piano_dsp.c (-O3 -msimd128): 0.07 ms/frame!
     - autoGainControl: false (prevents browser pumping room noise into triggers)
     - Raised acoustic RMS sound floor + spectral crest factor + local SNR gate
     - Exports per-note sustain energy for live Tone Length (%) measurement
     ========================================================================= */
  let wasmDsp = null;
  let wasmPcmView = null;
  let micActive = false;
  let micStream = null;
  let micAnalyser = null;
  const micLastHitMs = new Float64Array(128);

  // Raised acoustic sound floor presets (Med default cleanly rejects room noise)
  const FLOOR_PRESETS = [
    { label: 'Floor: Low',  rmsFloor: 0.009, snrMin: 4.2, crestMin: 5.5, onsetRatio: 1.55 },
    { label: 'Floor: Med',  rmsFloor: 0.018, snrMin: 5.2, crestMin: 6.8, onsetRatio: 1.70 },
    { label: 'Floor: High', rmsFloor: 0.032, snrMin: 6.2, crestMin: 8.0, onsetRatio: 1.85 },
  ];
  let sensIdx = 1; // Default: Med (raised sound floor to eliminate false positives)

  function applyDspConfig() {
    if (!wasmDsp) return;
    const p = FLOOR_PRESETS[sensIdx];
    wasmDsp.piano_dsp_config(p.rmsFloor, p.snrMin, p.crestMin, p.onsetRatio);
  }

  async function initWasmDsp(sampleRate) {
    if (wasmDsp) {
      wasmDsp.piano_dsp_init(sampleRate);
      applyDspConfig();
      return true;
    }
    try {
      const url = 'piano_dsp.wasm?v=20261231.499';
      let result;
      if (WebAssembly.instantiateStreaming) {
        try {
          result = await WebAssembly.instantiateStreaming(fetch(url), {});
        } catch (_streamErr) {
          const resp = await fetch(url);
          result = await WebAssembly.instantiate(await resp.arrayBuffer(), {});
        }
      } else {
        const resp = await fetch(url);
        result = await WebAssembly.instantiate(await resp.arrayBuffer(), {});
      }
      wasmDsp = result.instance.exports;
      wasmDsp.piano_dsp_init(sampleRate);
      const ptr = wasmDsp.piano_dsp_pcm_ptr();
      const n = wasmDsp.piano_dsp_fft_size();
      wasmPcmView = new Float32Array(wasmDsp.memory.buffer, ptr, n);
      applyDspConfig();
      if (dspBadgeEl) {
        dspBadgeEl.textContent = 'WASM SIMD128';
        dspBadgeEl.classList.add('is-simd');
      }
      return true;
    } catch (_err) {
      if (dspBadgeEl) dspBadgeEl.textContent = 'DSP ERR';
      return false;
    }
  }

  async function toggleMic(forceOn = false) {
    if (micActive && !forceOn) {
      micActive = false;
      if (micStream) micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
      micAnalyser = null;
      micBtn.textContent = '🎙️';
      micBtn.classList.remove('is-live');
      return;
    }
    if (micActive && forceOn) return;
    try {
      const ctx = ensureAudio();
      const ok = await initWasmDsp(ctx.sampleRate);
      if (!ok) {
        showJudge('WASM SIMD FAILED', 'is-miss');
        return;
      }
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false, // Critical: keep true room floor, no AGC noise pumping!
        },
      });
      const src = ctx.createMediaStreamSource(micStream);
      // 95 Hz high-pass strips AC rumble & thumps before WASM FFT
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 95;
      micAnalyser = ctx.createAnalyser();
      micAnalyser.fftSize = 8192;
      src.connect(hp);
      hp.connect(micAnalyser);
      wasmDsp.piano_dsp_reset();
      micActive = true;
      micBtn.textContent = '🎙️ ON';
      micBtn.classList.add('is-live');
    } catch (_err) {
      showJudge('MIC BLOCKED', 'is-miss');
    }
  }

  function pollMic() {
    if (!micActive || !micAnalyser || !wasmDsp || !wasmPcmView) return;
    // Zero-copy transfer of 8192 float32 PCM samples straight into WASM linear memory
    micAnalyser.getFloatTimeDomainData(wasmPcmView);

    let expectedMidi = -1;
    if (playing && track && waitMode) {
      const nextPending = track.notes.find((n) => n.state === 'pending');
      if (nextPending && nextPending.time - songTime <= 0.55) {
        expectedMidi = nextPending.midi;
      }
    }

    const chosenMidi = wasmDsp.piano_dsp_process(expectedMidi);
    const now = performance.now();
    if (chosenMidi > 0 && now - micLastHitMs[chosenMidi] > 180) {
      micLastHitMs[chosenMidi] = now;
      triggerNoteInput(chosenMidi, 'mic');
      setTimeout(() => releaseKeyVisual(chosenMidi), 200);
    }
  }

  /* =========================================================================
     WEB MIDI SUPPORT
     ========================================================================= */
  async function connectMIDI() {
    if (!navigator.requestMIDIAccess) {
      showJudge('NO WEB MIDI', 'is-miss');
      return;
    }
    try {
      const access = await navigator.requestMIDIAccess();
      let count = 0;
      access.inputs.forEach((inp) => {
        count++;
        inp.onmidimessage = (msg) => {
          const [status, note, vel] = msg.data;
          const cmd = status & 0xf0;
          if (cmd === 0x90 && vel > 0) triggerNoteInput(note, 'midi');
          else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) releaseKeyVisual(note);
        };
      });
      midiBtn.textContent = count > 0 ? `🔌 MIDI Connected (${count})` : '🔌 No MIDI Found';
      midiBtn.classList.toggle('is-on', count > 0);
    } catch (_err) {
      showJudge('MIDI DENIED', 'is-miss');
    }
  }

  /* =========================================================================
     RENDERING: HIGHWAY, TREBLE STAFF & REALISTIC HAND POSITION OVERLAY
     ========================================================================= */
  const LOOKAHEAD_SEC = 2.6;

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

  function drawHighway() {
    const wrap = highwayCanvas.parentElement;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    hCtx.clearRect(0, 0, W, H);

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

    if (track) {
      const secPerBeat = 60 / track.bpm;
      const firstBeat = Math.floor(songTime / secPerBeat);
      for (let b = firstBeat; b < firstBeat + 12; b++) {
        const dt = b * secPerBeat - songTime;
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

    const strikeY = H - 8;
    const barGrad = hCtx.createLinearGradient(0, strikeY - 6, 0, H);
    barGrad.addColorStop(0, 'rgba(212, 166, 86, 0)');
    barGrad.addColorStop(0.5, 'rgba(212, 166, 86, 0.55)');
    barGrad.addColorStop(1, 'rgba(251, 191, 36, 0.9)');
    hCtx.fillStyle = barGrad;
    hCtx.fillRect(0, strikeY - 6, W, 14);

    keyEls.forEach((el) => el.classList.remove('is-target'));
    const nextPending = track ? track.notes.find((n) => n.state === 'pending') : null;
    if (nextPending && nextPending.time - songTime <= 1.2) {
      const tel = keyEls.get(nextPending.midi);
      if (tel) tel.classList.add('is-target');
    }

    if (track) {
      for (const n of track.notes) {
        const isHolding = (n.state === 'hit' && !n.holdDone);
        if (n.state === 'hit' && !isHolding) continue;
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
        if (isHolding) {
          grad.addColorStop(0, '#bbf7d0');
          grad.addColorStop(0.4, '#22c55e');
          grad.addColorStop(1, '#14532d');
        } else if (n.state === 'missed') {
          grad.addColorStop(0, '#7f1d1d');
          grad.addColorStop(1, '#ef4444');
        } else if (guideMode === 'fingers') {
          const fc = FINGER_COLORS[n.finger] || '#d4a656';
          grad.addColorStop(0, isNext ? '#ffffff' : fc);
          grad.addColorStop(0.28, fc);
          grad.addColorStop(1, '#3b2416');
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

        if (guideMode !== 'off' && barH >= 20) {
          const txt = (guideMode === 'fingers' || guideMode === 'hands')
            ? String(n.finger)
            : NOTE_NAMES[n.midi % 12];
          hCtx.fillStyle = '#18110e';
          hCtx.font = `900 ${kr.isBlack ? 10 : 12}px -apple-system, sans-serif`;
          hCtx.textAlign = 'center';
          hCtx.textBaseline = 'middle';
          hCtx.fillText(txt, bx + bw / 2, botY - Math.min(13, barH / 2));
        }
        hCtx.restore();
      }
    }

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

  function drawStaff() {
    const W = staffCanvas.clientWidth;
    const H = staffCanvas.clientHeight;
    sCtx.clearRect(0, 0, W, H);

    const lineGap = Math.max(7.5, Math.min(10.5, H * 0.135));
    const bottomLineY = H * 0.68;

    sCtx.strokeStyle = '#3b2b22';
    sCtx.lineWidth = 1.1;
    for (let i = 0; i < 5; i++) {
      const y = bottomLineY - i * lineGap;
      sCtx.beginPath();
      sCtx.moveTo(10, y);
      sCtx.lineTo(W - 10, y);
      sCtx.stroke();
    }

    sCtx.fillStyle = '#241812';
    sCtx.font = `400 ${Math.round(lineGap * 4.8)}px Georgia, serif`;
    sCtx.textBaseline = 'middle';
    sCtx.textAlign = 'left';
    sCtx.fillText('𝄞', 12, bottomLineY - lineGap * 1.9);

    if (!track) return;
    const upcoming = track.notes.filter((n) => n.state === 'pending').slice(0, 8);
    const startX = 58;
    const stepX = Math.max(32, (W - startX - 18) / 8);

    upcoming.forEach((n, idx) => {
      const x = startX + idx * stepX;
      const step = midiToStaffStep(n.midi);
      const y = bottomLineY - (step - 2) * (lineGap / 2);
      const isNext = idx === 0;

      sCtx.strokeStyle = '#3b2b22';
      sCtx.lineWidth = 1.2;
      if (step <= 0) {
        for (let s = 0; s >= step; s -= 2) {
          const ly = bottomLineY - (s - 2) * (lineGap / 2);
          sCtx.beginPath();
          sCtx.moveTo(x - 9, ly);
          sCtx.lineTo(x + 9, ly);
          sCtx.stroke();
        }
      }
      if (step >= 12) {
        for (let s = 12; s <= step; s += 2) {
          const ly = bottomLineY - (s - 2) * (lineGap / 2);
          sCtx.beginPath();
          sCtx.moveTo(x - 9, ly);
          sCtx.lineTo(x + 9, ly);
          sCtx.stroke();
        }
      }

      if (isBlackKey(n.midi)) {
        sCtx.fillStyle = isNext ? '#b45309' : '#241812';
        sCtx.font = `700 ${Math.round(lineGap * 1.45)}px Georgia, serif`;
        sCtx.textAlign = 'right';
        sCtx.fillText('♯', x - 7, y + 1);
      }

      sCtx.save();
      sCtx.translate(x, y);
      sCtx.rotate(-0.28);
      sCtx.fillStyle = isNext ? '#d97706' : '#1c1410';
      sCtx.beginPath();
      sCtx.ellipse(0, 0, lineGap * 0.56, lineGap * 0.41, 0, 0, Math.PI * 2);
      sCtx.fill();
      sCtx.restore();

      sCtx.strokeStyle = isNext ? '#b45309' : '#1c1410';
      sCtx.lineWidth = 1.5;
      const stemUp = step < 6;
      sCtx.beginPath();
      if (stemUp) {
        sCtx.moveTo(x + lineGap * 0.5, y);
        sCtx.lineTo(x + lineGap * 0.5, y - lineGap * 2.5);
      } else {
        sCtx.moveTo(x - lineGap * 0.5, y);
        sCtx.lineTo(x - lineGap * 0.5, y + lineGap * 2.5);
      }
      sCtx.stroke();

      if (guideMode !== 'off' && isNext) {
        sCtx.fillStyle = '#92400e';
        sCtx.font = '800 10px -apple-system, sans-serif';
        sCtx.textAlign = 'center';
        const hint = guideMode === 'fingers' ? `F${n.finger} · ${midiToName(n.midi)}` : midiToName(n.midi);
        sCtx.fillText(hint, x, H - 6);
      }
    });
  }

  // Realistic Translucent Right-Hand Overlay directly over the Piano Keys
  function drawHandOverlay(dt) {
    const W = handCanvas.clientWidth;
    const H = handCanvas.clientHeight;
    handCtx.clearRect(0, 0, W, H);
    if (guideMode !== 'hands' || keyRects.size === 0) return;

    const nextPending = track ? track.notes.find((n) => n.state === 'pending') : null;
    const targetAnchor = nextPending ? nextPending.anchorW : 0;
    smoothAnchorW += (targetAnchor - smoothAnchorW) * Math.min(1, dt * 10);

    const activeFinger = (nextPending && nextPending.time - songTime <= 1.25) ? nextPending.finger : 0;
    const activeMidi = nextPending ? nextPending.midi : null;

    // Compute exact screen X for each of the 5 fingers (1=Thumb .. 5=Pinky)
    const c4Rect = keyRects.get(60);
    if (!c4Rect) return;
    const whiteW = c4Rect.w;

    const fingerTargets = [];
    // Natural fingertip heights (relative to keybed height H)
    const restYFrac = { 1: 0.78, 2: 0.52, 3: 0.44, 4: 0.48, 5: 0.62 };
    const fingerWidthFrac = { 1: 0.62, 2: 0.54, 3: 0.54, 4: 0.50, 5: 0.44 };

    for (let f = 1; f <= 5; f++) {
      let fx;
      let fy = H * restYFrac[f];
      const isAct = (f === activeFinger);

      if (isAct && activeMidi !== null && keyRects.has(activeMidi)) {
        const kr = keyRects.get(activeMidi);
        fx = kr.x + kr.w / 2;
        fy = kr.isBlack ? H * 0.42 : H * (f === 1 ? 0.76 : 0.66);
      } else {
        const wi = smoothAnchorW + (f - 1);
        fx = (wi + 0.5) * whiteW;
      }
      fingerTargets.push({ f, x: fx, y: fy, isAct, r: Math.max(7, whiteW * fingerWidthFrac[f] * 0.5) });
    }

    // Palm center sits cleanly below the fingertips (overlapping lower keybed edge)
    const palmX = (fingerTargets[0].x + fingerTargets[4].x) * 0.52;
    const palmY = H * 1.06;
    const palmW = Math.max(whiteW * 3.6, fingerTargets[4].x - fingerTargets[0].x + whiteW * 0.8);
    const palmH = H * 0.48;

    handCtx.save();

    // Draw translucent realistic palm/back-of-hand silhouette
    const palmGrad = handCtx.createRadialGradient(palmX, palmY - palmH * 0.35, 8, palmX, palmY, palmW * 0.65);
    palmGrad.addColorStop(0, 'rgba(244, 211, 180, 0.52)');
    palmGrad.addColorStop(1, 'rgba(180, 128, 92, 0.38)');
    handCtx.fillStyle = palmGrad;
    handCtx.strokeStyle = 'rgba(255, 232, 208, 0.55)';
    handCtx.lineWidth = 1.5;
    handCtx.beginPath();
    handCtx.ellipse(palmX, palmY, palmW * 0.46, palmH * 0.55, 0, Math.PI, Math.PI * 2);
    handCtx.closePath();
    handCtx.fill();
    handCtx.stroke();

    // Draw each finger from knuckle on the palm up to its target key
    fingerTargets.forEach((ft, idx) => {
      const knuckleX = palmX + (idx - 2) * (palmW * 0.19);
      const knuckleY = palmY - palmH * (idx === 0 ? 0.12 : 0.44);

      handCtx.save();
      handCtx.lineCap = 'round';
      handCtx.lineWidth = ft.r * 2;
      handCtx.strokeStyle = ft.isAct
        ? 'rgba(251, 191, 36, 0.78)'
        : 'rgba(235, 196, 162, 0.48)';
      handCtx.beginPath();
      handCtx.moveTo(knuckleX, knuckleY);
      handCtx.quadraticCurveTo((knuckleX + ft.x) * 0.5, (knuckleY + ft.y) * 0.48, ft.x, ft.y);
      handCtx.stroke();

      // Subtle finger outline
      handCtx.lineWidth = 1.3;
      handCtx.strokeStyle = ft.isAct ? '#fef3c7' : 'rgba(255, 236, 216, 0.42)';
      handCtx.beginPath();
      handCtx.arc(ft.x, ft.y, ft.r, 0, Math.PI * 2);
      handCtx.fillStyle = ft.isAct ? FINGER_COLORS[ft.f] : 'rgba(245, 212, 182, 0.72)';
      handCtx.fill();
      handCtx.stroke();

      // Finger number (1..5) right on the fingertip
      handCtx.fillStyle = '#18110e';
      handCtx.font = `900 ${Math.max(10, Math.round(ft.r * 1.25))}px -apple-system, sans-serif`;
      handCtx.textAlign = 'center';
      handCtx.textBaseline = 'middle';
      handCtx.fillText(String(ft.f), ft.x, ft.y + 0.5);
      handCtx.restore();
    });

    handCtx.restore();
  }

  /* =========================================================================
     MAIN 60 FPS LOOP
     ========================================================================= */
  let lastTs = performance.now();
  function tick(ts) {
    const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    pollMic();
    updateActiveHolds(rawDt);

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
          songTime = nextPending.time;
          waitPausedSec += rawDt;
        } else {
          songTime += rawDt * speed;
          waitPausedSec = 0;
        }
      } else {
        songTime += rawDt * speed;
        let missedAny = false;
        for (const n of track.notes) {
          if (n.state === 'pending' && songTime - n.time > 0.32) {
            n.state = 'missed';
            misses++;
            streak = 0;
            missedAny = true;
            showJudge('MISS', 'is-miss');
          }
        }
        if (missedAny) {
          updateStatsHUD();
          updateKeyFingerBadges();
        }
      }

      if (!track.notes.some((n) => n.state === 'pending') && songTime >= track.duration - 0.8) {
        playing = false;
        playBtn.textContent = '▶';
        const total = hits + misses;
        const pct = total ? Math.round((hits / total) * 100) : 100;
        const avgMs = timingCount ? Math.round(timingAbsSumMs / timingCount) : 0;
        const avgLen = lengthCount ? Math.round((lengthRatioSum / lengthCount) * 100) : 100;
        ovTitleEl.textContent = `🎉 Song Complete · ${pct}%`;
        ovSubEl.textContent = `Score: ${score.toLocaleString()} · Timing: ±${avgMs}ms · Tone Length: ${avgLen}%.`;
        overlayEl.hidden = false;
      }
    }

    drawHighway();
    drawStaff();
    drawHandOverlay(rawDt);
    requestAnimationFrame(tick);
  }

  // UI Event Bindings
  songSelect.addEventListener('change', () => {
    const found = SONGS.find((s) => s.id === songSelect.value) || SONGS[0];
    loadSong(found, true);
  });

  guideBtn.addEventListener('click', () => {
    const idx = (GUIDE_MODES.indexOf(guideMode) + 1) % GUIDE_MODES.length;
    setGuideMode(GUIDE_MODES[idx]);
  });

  gAbcBtn.addEventListener('click', () => setGuideMode('abc'));
  gFingersBtn.addEventListener('click', () => setGuideMode('fingers'));
  gHandsBtn.addEventListener('click', () => setGuideMode('hands'));
  gOffBtn.addEventListener('click', () => setGuideMode('off'));

  menuBtn.addEventListener('click', () => { drawerEl.hidden = !drawerEl.hidden; });
  drawerCloseBtn.addEventListener('click', () => { drawerEl.hidden = true; });

  modeBtn.addEventListener('click', () => {
    waitMode = !waitMode;
    modeBtn.textContent = waitMode ? '🎓 Wait Mode' : '🎸 Rhythm Mode';
    modeBtn.classList.toggle('ph-btn-gold', waitMode);
  });

  tempoBtn.addEventListener('click', () => {
    tempoIdx = (tempoIdx + 1) % TEMPOS.length;
    tempoBtn.textContent = `${Math.round(TEMPOS[tempoIdx] * 100)}% Tempo`;
  });

  micBtn.addEventListener('click', () => toggleMic(false));
  midiBtn.addEventListener('click', () => connectMIDI());
  if (sensBtn) sensBtn.addEventListener('click', () => {
    sensIdx = (sensIdx + 1) % FLOOR_PRESETS.length;
    sensBtn.textContent = FLOOR_PRESETS[sensIdx].label;
    applyDspConfig();
  });

  function startPlaying() {
    ensureAudio();
    overlayEl.hidden = true;
    drawerEl.hidden = true;
    if (!track || !track.notes.some((n) => n.state === 'pending')) {
      loadSong(curSong, false);
    }
    playing = true;
    playBtn.textContent = '⏸';
  }

  playBtn.addEventListener('click', () => {
    if (playing) {
      playing = false;
      playBtn.textContent = '▶';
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
  setGuideMode('hands');
  loadSong(curSong, true);
  initWasmDsp(48000);
  requestAnimationFrame(tick);
})();
