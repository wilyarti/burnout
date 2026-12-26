/* ==========================================================================
   BURNOUT: BITS CRUSH — 🎵 ECHO CW (Sound-First Rhythm Mode)
   Copy words purely by ear (never shown beforehand!).
   As you key each letter, it appears rendered with live rhythm diagnostics:
     - Too-wide intra-character gaps LITERALLY TEAR the letter apart at the
       exact dit/dah join fraction (e.g. dih......dah-dih-dah slices the front
       quarter off 'F' and pulls the pieces apart with jagged glowing edges!).
     - Tight ITU-R 1:3:1 letters glow & bloom with additive halos + sparkles
       for a 2x Perfect Rhythm score bonus.
     - Toggleable metronome TICK-TOCK locks to the current WPM spacing speed.
   Works with Straight Key, Paddles, Keyboard, AND Mic/Line-In CW Encoder.
   Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
   ========================================================================== */

const ECHO_WORDS = [
  'IT', 'AT', 'ON', 'ME', 'NO', 'HI',
  'CQ', 'SOS', 'CAT', 'SUN', 'RED',
  'ECHO', 'CODE', 'SEND', 'TIME', 'WAVE',
  'RADIO', 'MORSE', 'PULSE', 'QUICK',
  'SIGNAL', 'QUARTZ', 'SPHINX', 'RHYTHM',
  'WALTZ', 'ZEPPELIN', 'EXQUISITE',
];

import {
  recordMorseObservation, getCrossGameDifficulty,
  recordLevelUnlock, markGameCompleted,
} from './bayes_engine.js?v=20261226.300';

const ITU_CODE = {
  A: '.-',   B: '-...', C: '-.-.', D: '-..',  E: '.',    F: '..-.',
  G: '--.',  H: '....', I: '..',   J: '.---', K: '-.-',  L: '.-..',
  M: '--',   N: '-.',   O: '---',  P: '.--.', Q: '--.-', R: '.-.',
  S: '...',  T: '-',    U: '..-',  V: '...-', W: '.--',  X: '-..-',
  Y: '-.--', Z: '--..',
};

const REVERSE_ITU = Object.fromEntries(
  Object.entries(ITU_CODE).map(([ch, code]) => [code, ch])
);

const WPM_BY_SPEED = [8, 13, 22];

export function createEchoCwEngine({
  getAudioCtx = () => null,
  isSoundOn = () => true,
  onGameOver = () => {},
} = {}) {
  const state = {
    phase: 0, // 0=title, 1=playing, 2=paused, 3=over
    w: 560,
    h: 520,
    speedIdx: 1, // 0=8 WPM, 1=13 WPM, 2=22 WPM
    wordIdx: 0,
    targetWord: 'IT',
    charIdx: 0,
    score: 0,
    level: 1,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    tornCount: 0,
    metronomeOn: true,
    beatIndex: 0,
    beatPulse: 0, // 0..1 visual pulse
    beatAccumMs: 0,
    listening: false, // true while target word audio is playing
    listenProgress: 0,
    listenStartedAt: 0,
    listenTotalMs: 0,
    autoPlayPending: false,
    autoPlayAt: 0,
    banner: '',
    bannerColor: '#38bdf8',
    bannerUntil: 0,
    shakeMs: 0,
    shakeMag: 0,

    // Current keyed letter capture
    keyDown: false,
    keyDownAt: 0,
    lastKeyUpAt: 0,
    elemBuf: '',      // e.g. '..-.'
    elemGaps: [],     // gap ratios (gapMs / unitMs) BEFORE element i (length = elemBuf.length - 1)
    commitTimerMs: 0, // auto-commit after inter-char gap

    // Rendered letters for the current word (appear ONLY after keyed!)
    rendered: [],     // [{ ch, expected, match, perfect, slices, gapPx, bloom, bornAt, tears }]
    particles: [],
    floaters: [],
    wavePhase: 0,
  };

  let cwNodes = [];
  let cwTimers = [];

  function unitMs() {
    const diff = getCrossGameDifficulty('echo_cw');
    const base = 1200 / (WPM_BY_SPEED[state.speedIdx % 3] || 13);
    return Math.max(36, base / Math.min(1.55, diff.speedMult));
  }

  function clearCwAudio() {
    while (cwNodes.length) {
      const n = cwNodes.pop();
      try { n.stop(); n.disconnect(); } catch {}
    }
    while (cwTimers.length) {
      clearTimeout(cwTimers.pop());
    }
    state.listening = false;
  }

  function setBanner(text, color = '#38bdf8', durMs = 1500) {
    state.banner = text;
    state.bannerColor = color;
    state.bannerUntil = performance.now() + durMs;
  }

  function spawnParticles(x, y, color, count = 18) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 45 + Math.random() * 140;
      state.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        life: 0,
        maxLife: 450 + Math.random() * 350,
        size: 2.2 + Math.random() * 3.8,
        color,
      });
    }
  }

  function spawnFloater(x, y, text, color) {
    state.floaters.push({ x, y, text, color, life: 0, maxLife: 950 });
  }

  function playMetronomeClick(strong, force = false) {
    if (!isSoundOn() || (!force && (!state.metronomeOn || state.phase !== 1))) return;
    const ac = getAudioCtx();
    if (!ac) return;
    if (ac.state === 'suspended') {
      try { ac.resume(); } catch {}
    }
    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(strong ? 1280 : 880, t0);
    osc.frequency.exponentialRampToValueAtTime(strong ? 480 : 360, t0 + 0.038);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(strong ? 0.38 : 0.24, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + 0.06);
  }

  function playTargetWord() {
    clearCwAudio();
    const word = state.targetWord;
    if (!word) return;
    const uSec = unitMs() / 1000;
    const ramp = 0.003;
    const ac = isSoundOn() ? getAudioCtx() : null;

    let totalSec = 0.08;
    const schedule = [];
    for (let ci = 0; ci < word.length; ci++) {
      const code = ITU_CODE[word[ci]] || '';
      for (let ei = 0; ei < code.length; ei++) {
        const dur = code[ei] === '-' ? uSec * 3 : uSec;
        schedule.push({ start: totalSec, dur });
        totalSec += dur + (ei + 1 < code.length ? uSec : 0);
      }
      if (ci + 1 < word.length) totalSec += uSec * 3;
    }

    state.listening = true;
    state.listenStartedAt = performance.now();
    state.listenTotalMs = Math.max(200, Math.round(totalSec * 1000));
    state.listenProgress = 0;

    if (ac) {
      const base = ac.currentTime;
      for (const s of schedule) {
        const t0 = base + s.start;
        const holdEnd = Math.max(t0 + ramp + 0.005, t0 + s.dur - ramp);
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.32, t0 + ramp);
        g.gain.setValueAtTime(0.32, holdEnd);
        g.gain.linearRampToValueAtTime(0.0001, holdEnd + ramp);
        osc.connect(g);
        g.connect(ac.destination);
        osc.start(t0);
        osc.stop(holdEnd + ramp + 0.006);
        cwNodes.push(osc);
      }
    }

    const doneTimer = setTimeout(() => {
      state.listening = false;
      state.listenProgress = 1;
    }, state.listenTotalMs + 40);
    cwTimers.push(doneTimer);
  }

  function loadWord(idx, delayPlayMs = 280) {
    state.wordIdx = ((idx % ECHO_WORDS.length) + ECHO_WORDS.length) % ECHO_WORDS.length;
    state.targetWord = ECHO_WORDS[state.wordIdx];
    state.level = state.wordIdx + 1;
    state.charIdx = 0;
    state.rendered = [];
    resetCurrentChar();
    state.autoPlayPending = true;
    state.autoPlayAt = performance.now() + delayPlayMs;
  }

  function resetCurrentChar() {
    state.elemBuf = '';
    state.elemGaps = [];
    state.commitTimerMs = 0;
    state.keyDown = false;
    state.keyDownAt = 0;
    state.lastKeyUpAt = 0;
  }

  function startRun(speedIdx = 1) {
    clearCwAudio();
    state.phase = 1;
    state.speedIdx = speedIdx % 3;
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.perfectCount = 0;
    state.tornCount = 0;
    state.particles = [];
    state.floaters = [];
    state.beatAccumMs = 0;
    state.beatIndex = 0;
    loadWord(0, 260);
    setBanner('🎧 LISTEN & ECHO — NO TEXT SHOWN!', '#38bdf8', 1800);
  }

  function buildLetterSlices(elemCode, elemGaps) {
    const n = Math.max(1, elemCode.length);
    // Compute horizontal tear gaps after each element where gapRatio > 1.65 dit-units
    const tears = [];
    let totalTearPx = 0;
    for (let i = 0; i < n - 1; i++) {
      const ratio = elemGaps[i] || 1.0;
      const excess = ratio > 1.65 ? Math.min(28, (ratio - 1.55) * 11.5) : 0;
      tears.push({ frac: (i + 1) / n, ratio, px: excess });
      totalTearPx += excess;
    }
    return { tears, totalTearPx };
  }

  function commitCurrentChar() {
    if (!state.elemBuf || state.phase !== 1) return;
    const keyedCode = state.elemBuf;
    const gaps = state.elemGaps.slice();
    state.elemBuf = '';
    state.elemGaps = [];
    state.commitTimerMs = 0;

    const keyedCh = REVERSE_ITU[keyedCode] || '?';
    const expectedCh = state.targetWord[state.charIdx] || '';
    const match = keyedCh === expectedCh;
    const { tears, totalTearPx } = buildLetterSlices(keyedCode, gaps);
    const hasTear = tears.some((t) => t.px > 1.5);
    const perfect = match && !hasTear;

    const slotCount = state.targetWord.length;
    const slotSpacing = Math.min(96, (state.w - 64) / Math.max(1, slotCount));
    const sx = state.w * 0.5 + (state.charIdx - (slotCount - 1) * 0.5) * slotSpacing;
    const sy = state.h * 0.50;

    state.rendered.push({
      ch: keyedCh,
      expected: expectedCh,
      code: keyedCode,
      match,
      perfect,
      hasTear,
      tears,
      totalTearPx,
      bornAt: performance.now(),
    });

    if (expectedCh) {
      recordMorseObservation(expectedCh, match, {
        gameId: 'echo_cw',
        formGrade: perfect ? 1 : (match ? 2 : 3),
      });
    }

    if (perfect) {
      state.combo++;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      state.perfectCount++;
      const pts = 200 + state.combo * 25;
      state.score += pts;
      spawnParticles(sx, sy, '#fde047', 22);
      spawnParticles(sx, sy, '#38bdf8', 14);
      spawnFloater(sx, sy - 46, `✨ PERFECT +${pts}`, '#fde047');
    } else if (match && hasTear) {
      state.combo = Math.max(0, state.combo);
      state.tornCount++;
      const pts = 90;
      state.score += pts;
      spawnParticles(sx, sy, '#fb923c', 12);
      spawnFloater(sx, sy - 46, `TORN GAP +${pts}`, '#fb923c');
      state.shakeMs = 120;
      state.shakeMag = 3.5;
    } else {
      state.combo = 0;
      state.shakeMs = 180;
      state.shakeMag = 6.0;
      spawnParticles(sx, sy, '#fb7185', 14);
      spawnFloater(sx, sy - 46, `MISS (${keyedCh})`, '#fb7185');
    }

    state.charIdx++;
    if (state.charIdx >= state.targetWord.length) {
      const allPerfect = state.rendered.every((r) => r.perfect);
      const allPassable = state.rendered.every((r) => r.match);
      if (allPerfect || allPassable) {
        if (allPerfect) {
          state.score += 300;
          setBanner(`🌟 ${state.targetWord} — PERFECT BLOOM! +300`, '#fde047', 1350);
        } else {
          setBanner(`${state.targetWord} — PASSED! NEXT WORD`, '#38bdf8', 1200);
        }
        const clearedLevel = state.wordIdx + 1;
        state.level = Math.max(state.level, clearedLevel);
        recordLevelUnlock('echo_cw', clearedLevel, `Echo CW Lv.${clearedLevel} (${state.targetWord})`);
        if (clearedLevel >= ECHO_WORDS.length) {
          state.phase = 4; // completed
          markGameCompleted('echo_cw', {
            score: state.score,
            level: clearedLevel,
            stage: 1,
            meta: { perfectCount: state.perfectCount, maxCombo: state.maxCombo },
          });
          return;
        }
        const nextIdx = state.wordIdx + 1;
        const tId = setTimeout(() => {
          if (state.phase === 1) loadWord(nextIdx, 220);
        }, 1150);
        cwTimers.push(tId);
      } else {
        // Hold on this word until every letter is at least passable (no red misses)
        setBanner(`RETRY ${state.targetWord} — CHECK RED HINTS`, '#fb7185', 1650);
        const retryIdx = state.wordIdx;
        const tId = setTimeout(() => {
          if (state.phase === 1) loadWord(retryIdx, 260);
        }, 1650);
        cwTimers.push(tId);
      }
    }
  }

  function recordGapBeforeElement(now) {
    if (state.elemBuf.length > 0 && state.lastKeyUpAt > 0) {
      const gapMs = Math.max(0, now - state.lastKeyUpAt);
      const ratio = gapMs / Math.max(25, unitMs());
      state.elemGaps.push(ratio);
    }
  }

  function onKeyDown() {
    if (state.phase !== 1) return;
    if (state.listening) clearCwAudio();
    const now = performance.now();
    // If gap exceeds ~4.2 units, previous letter is already finished
    if (state.elemBuf.length > 0 && state.lastKeyUpAt > 0 && (now - state.lastKeyUpAt) > unitMs() * 6.5) {
      commitCurrentChar();
    }
    recordGapBeforeElement(now);
    state.keyDown = true;
    state.keyDownAt = now;
    state.commitTimerMs = 0;
  }

  function onKeyUp() {
    if (!state.keyDown || state.phase !== 1) {
      state.keyDown = false;
      return;
    }
    const now = performance.now();
    const hold = now - state.keyDownAt;
    state.keyDown = false;
    state.lastKeyUpAt = now;
    if (hold < 14) return;
    const isDah = hold >= unitMs() * 2.0;
    state.elemBuf += isDah ? '-' : '.';
    state.commitTimerMs = unitMs() * 4.6;
    if (state.elemBuf.length >= 6) commitCurrentChar();
  }

  function tapMorse(isDah) {
    if (state.phase !== 1) return;
    if (state.listening) clearCwAudio();
    const now = performance.now();
    if (state.elemBuf.length > 0 && state.lastKeyUpAt > 0 && (now - state.lastKeyUpAt) > unitMs() * 6.5) {
      commitCurrentChar();
    }
    recordGapBeforeElement(now);
    state.elemBuf += isDah ? '-' : '.';
    state.lastKeyUpAt = now;
    state.commitTimerMs = unitMs() * 4.8;
    if (state.elemBuf.length >= 6) commitCurrentChar();
  }

  function clearBuffer() {
    resetCurrentChar();
  }

  function toggleMetronome() {
    state.metronomeOn = !state.metronomeOn;
    if (state.metronomeOn) {
      state.beatAccumMs = 0;
      state.beatPulse = 1.0;
      playMetronomeClick(true, true);
    }
    return state.metronomeOn;
  }

  function step(dtMs) {
    if (state.phase !== 1) return;
    const now = performance.now();
    state.wavePhase += dtMs * 0.008;

    if (state.autoPlayPending && now >= state.autoPlayAt) {
      state.autoPlayPending = false;
      playTargetWord();
    }

    if (state.listening) {
      state.listenProgress = Math.min(1, (now - state.listenStartedAt) / Math.max(1, state.listenTotalMs));
    }

    // Metronome Tick-Tock locked to dit-unit * 2
    const beatMs = unitMs() * 4;
    state.beatAccumMs += dtMs;
    if (state.beatAccumMs >= beatMs) {
      state.beatAccumMs -= beatMs;
      const strong = (state.beatIndex % 4) === 0;
      state.beatIndex++;
      state.beatPulse = strong ? 1.0 : 0.65;
      playMetronomeClick(strong);
    }
    state.beatPulse = Math.max(0, state.beatPulse - dtMs * 0.0045);

    // Auto-commit current letter after inter-character silence
    if (!state.keyDown && state.elemBuf.length > 0 && state.commitTimerMs > 0) {
      state.commitTimerMs -= dtMs;
      if (state.commitTimerMs <= 0) {
        commitCurrentChar();
      }
    }

    if (state.shakeMs > 0) state.shakeMs = Math.max(0, state.shakeMs - dtMs);

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life += dtMs;
      p.x += p.vx * (dtMs / 1000);
      p.y += p.vy * (dtMs / 1000);
      p.vy += 120 * (dtMs / 1000);
      if (p.life >= p.maxLife) state.particles.splice(i, 1);
    }
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.life += dtMs;
      f.y -= 36 * (dtMs / 1000);
      if (f.life >= f.maxLife) state.floaters.splice(i, 1);
    }
  }

  function render(ctx, dpr) {
    const w = state.w;
    const h = state.h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Screen shake offset
    if (state.shakeMs > 0) {
      const sx = (Math.random() - 0.5) * state.shakeMag * 2;
      const sy = (Math.random() - 0.5) * state.shakeMag * 2;
      ctx.translate(sx, sy);
    }

    // Background studio gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#090418');
    bg.addColorStop(0.55, '#130b2c');
    bg.addColorStop(1, '#080c1f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle beat-reactive radial pulse
    if (state.beatPulse > 0.02 && state.metronomeOn) {
      const rg = ctx.createRadialGradient(w * 0.5, h * 0.24, 10, w * 0.5, h * 0.24, w * 0.45);
      rg.addColorStop(0, `rgba(56, 189, 248, ${(state.beatPulse * 0.16).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }

    // 1. Top Soundwave Visualizer (mystery audio — word is NOT displayed!)
    const barCount = 24;
    const barW = Math.min(8, (w * 0.62) / barCount);
    const totalWaveW = barCount * (barW + 4);
    const wx0 = (w - totalWaveW) * 0.5;
    const wy = h * 0.24;
    for (let i = 0; i < barCount; i++) {
      const dist = Math.abs(i - (barCount - 1) * 0.5) / (barCount * 0.5);
      const activeAmp = state.listening
        ? (0.28 + 0.72 * Math.abs(Math.sin(state.wavePhase * 1.9 + i * 0.55)) * (1 - dist * 0.45))
        : (0.08 + 0.06 * Math.abs(Math.sin(state.wavePhase * 0.45 + i * 0.4)));
      const bh = Math.max(4, activeAmp * 54);
      ctx.fillStyle = state.listening
        ? `rgba(56, 189, 248, ${(0.55 + activeAmp * 0.45).toFixed(2)})`
        : 'rgba(148, 163, 184, 0.28)';
      ctx.fillRect(wx0 + i * (barW + 4), wy - bh * 0.5, barW, bh);
    }

    ctx.textAlign = 'center';
    ctx.font = '800 12px ui-monospace, monospace';
    ctx.fillStyle = state.listening ? '#7dd3fc' : 'rgba(148, 163, 184, 0.85)';
    const wpm = WPM_BY_SPEED[state.speedIdx % 3];
    ctx.fillText(
      state.listening
        ? `🎧 LISTENING (${wpm} WPM · ${state.targetWord.length} LETTERS)`
        : `WORD ${state.level} · ${wpm} WPM · COPY BY EAR`,
      w * 0.5,
      wy + 46
    );

    // 2. Mystery Letter Slots & Gap-Torn / Glowing Bloom Typography
    const nSlots = state.targetWord.length;
    const slotSpacing = Math.min(98, (w - 64) / Math.max(1, nSlots));
    const fontSize = Math.max(42, Math.min(82, Math.round(slotSpacing * 0.92)));
    const cy = h * 0.52;

    for (let i = 0; i < nSlots; i++) {
      const cx = w * 0.5 + (i - (nSlots - 1) * 0.5) * slotSpacing;
      const item = state.rendered[i];

      // Slot underline
      ctx.fillStyle = i === state.charIdx
        ? '#38bdf8'
        : (item ? (item.perfect ? '#fde047' : (item.match ? '#fb923c' : '#fb7185')) : 'rgba(148, 163, 184, 0.32)');
      ctx.fillRect(cx - slotSpacing * 0.34, cy + fontSize * 0.48, slotSpacing * 0.68, i === state.charIdx ? 4 : 2);

      if (!item) continue;

      ctx.save();
      ctx.font = `900 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const metrics = ctx.measureText(item.ch);
      const glyphW = Math.max(fontSize * 0.62, metrics.width + 8);
      const glyphH = fontSize * 1.15;

      if (item.perfect) {
        // Multi-pass additive BLOOM halo!
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = 32;
        ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
        ctx.fillText(item.ch, cx, cy);
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 18;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.68)';
        ctx.fillText(item.ch, cx, cy);
        ctx.restore();
        ctx.fillStyle = '#fef9c3';
        ctx.fillText(item.ch, cx, cy);
      } else if (item.match && item.hasTear) {
        // LITERALLY TEAR the letter apart vertically at each wide dit/dah join!
        const nSlices = item.tears.length + 1;
        const totalOff = item.totalTearPx;
        let cumTear = 0;
        let prevFrac = 0;
        for (let s = 0; s < nSlices; s++) {
          const nextFrac = s < item.tears.length ? item.tears[s].frac : 1.0;
          const x0 = cx - glyphW * 0.5 + prevFrac * glyphW;
          const sw = (nextFrac - prevFrac) * glyphW;
          const shiftX = cumTear - totalOff * 0.5;
          const tiltY = (s % 2 === 0 ? -1 : 1) * (item.totalTearPx > 6 ? 2.5 : 0);

          ctx.save();
          ctx.beginPath();
          ctx.rect(x0 + shiftX - 1, cy - glyphH * 0.6 + tiltY, sw + 2, glyphH * 1.2);
          ctx.clip();
          ctx.fillStyle = '#fed7aa';
          ctx.shadowColor = '#f97316';
          ctx.shadowBlur = 10;
          ctx.fillText(item.ch, cx + shiftX, cy + tiltY);
          ctx.restore();

          // Glowing orange tear-seam crack line where join stretched apart
          if (s < item.tears.length && item.tears[s].px > 1.5) {
            const seamX = x0 + sw + shiftX + item.tears[s].px * 0.5;
            ctx.strokeStyle = 'rgba(251, 146, 60, 0.9)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(seamX, cy - fontSize * 0.48);
            ctx.lineTo(seamX, cy + fontSize * 0.48);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          if (s < item.tears.length) cumTear += item.tears[s].px;
          prevFrac = nextFrac;
        }
      } else {
        // Missed letter (cracked coral) + show expected target & Morse glyphs below
        ctx.fillStyle = '#fb7185';
        ctx.shadowColor = '#f43f5e';
        ctx.shadowBlur = 12;
        ctx.fillText(item.ch, cx, cy);
        const expCode = (ITU_CODE[item.expected] || '').replaceAll('.', '●').replaceAll('-', '▬');
        ctx.shadowBlur = 0;
        ctx.font = '800 12px ui-monospace, monospace';
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(`→ ${item.expected} ${expCode}`, cx, cy + fontSize * 0.66);
      }

      ctx.restore();
    }

    // 3. Live Element Buffer dots/dashes while keying
    if (state.elemBuf.length > 0) {
      const eTxt = state.elemBuf.replaceAll('.', '●').replaceAll('-', '▬');
      ctx.font = '800 20px ui-monospace, monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.fillText(eTxt, w * 0.5, cy + fontSize * 0.92);
    }

    // 4. Particles & Floaters
    for (const p of state.particles) {
      const a = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floaters) {
      const a = 1 - f.life / f.maxLife;
      ctx.globalAlpha = Math.max(0, a);
      ctx.font = '800 13px ui-monospace, monospace';
      ctx.fillStyle = f.color;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // 5. Top Banner
    if (state.banner && performance.now() < state.bannerUntil) {
      ctx.font = '800 13px ui-monospace, monospace';
      ctx.fillStyle = state.bannerColor;
      ctx.textAlign = 'center';
      ctx.fillText(state.banner, w * 0.5, 34);
    }

    // 6. Metronome Beat Dot (bottom left) & Score Stats (bottom right)
    const dotR = 5 + state.beatPulse * 5;
    ctx.beginPath();
    ctx.arc(20, h - 18, dotR, 0, Math.PI * 2);
    ctx.fillStyle = state.metronomeOn
      ? (state.beatPulse > 0.7 ? '#fde047' : '#38bdf8')
      : 'rgba(148, 163, 184, 0.35)';
    ctx.fill();
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.fillText(state.metronomeOn ? `TICK ${wpm} WPM` : 'TICK OFF', 34, h - 14);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`✨${state.perfectCount}  ·  ⚡${state.tornCount} TORN  ·  ${state.score}`, w - 14, h - 14);
  }

  return {
    state,
    startRun,
    step,
    render,
    onKeyDown,
    onKeyUp,
    tapMorse,
    clearBuffer,
    commitCurrentChar,
    playTargetWord,
    toggleMetronome,
    setPaused(flag) {
      if (flag && state.phase === 1) { state.phase = 2; clearCwAudio(); }
      else if (!flag && state.phase === 2) { state.phase = 1; }
    },
    setSpeedIdx(idx) {
      state.speedIdx = idx % 3;
      state.beatAccumMs = 0;
    },
    resize(w, h) {
      state.w = Math.max(240, w);
      state.h = Math.max(220, h);
    },
    getSnapshot() {
      return {
        phase: state.phase,
        score: state.score,
        level: state.level,
        combo: state.combo,
        perfectCount: state.perfectCount,
        tornCount: state.tornCount,
        metronomeOn: state.metronomeOn,
      };
    },
  };
}
