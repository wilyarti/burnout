/* ==========================================================================
   BURNOUT: BITS CRUSH — Instant Character Recognition (ICR) Trainer
   Implements Glenn / CW Innovations ICR protocol inside 🎧 MORSE RX:
     1. High character speed (default 30 WPM = 40ms dit) — too fast to count
     2. "Beat the Computer" shrinking recognition window (1.0s -> 0.4s)
     3. "Miss-Fast" zero-zap / zero-stall flow (flash answer & immediately advance)
     4. Adaptive Learning Zone (BKT keeps accuracy in ~50-75% sweet spot)
     5. Koch progressive letter unlock (starts with K, M; expands as mastered)
   Zero external dependencies, CSP-clean.
   Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
   ========================================================================== */

const ICR_STORAGE_KEY = 'burnout_morse_icr_bkt_v1';

import {
  recordMorseObservation, getCrossGameDifficulty, getMorseLetterStats,
  pickBayesianMorseChar, recordLevelUnlock, markGameCompleted,
} from './bayes_engine.js?v=20261226.300';

// Classic Koch order (pure A-Z so every tile is a single keystroke on desktop)
const KOCH_LETTERS = [
  'K', 'M', 'R', 'S', 'U', 'A', 'P', 'T', 'L', 'O',
  'W', 'I', 'N', 'J', 'E', 'F', 'Y', 'V', 'G', 'Q',
  'Z', 'H', 'B', 'C', 'D', 'X',
];

const ITU_CODE = {
  A: '.-',   B: '-...', C: '-.-.', D: '-..',  E: '.',    F: '..-.',
  G: '--.',  H: '....', I: '..',   J: '.---', K: '-.-',  L: '.-..',
  M: '--',   N: '-.',   O: '---',  P: '.--.', Q: '--.-', R: '.-.',
  S: '...',  T: '-',    U: '..-',  V: '...-', W: '.--',  X: '-..-',
  Y: '-.--', Z: '--..',
};

// BKT parameters
const BKT_P0 = 0.20;
const BKT_T  = 0.20;
const BKT_S  = 0.10;
const BKT_G  = 0.18;

function loadState() {
  try {
    const raw = localStorage.getItem(ICR_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return null;
    return p;
  } catch {
    return null;
  }
}

function saveState(data) {
  try {
    localStorage.setItem(ICR_STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

export function createMorseIcrTrainer({
  getAudioCtx = () => null,
  onUi = () => {},
} = {}) {
  const saved = loadState();
  const bkt = (saved && saved.bkt && typeof saved.bkt === 'object') ? { ...saved.bkt } : {};

  let active = false;
  let running = false;
  let wpm = Math.max(18, Math.min(45, Number(saved?.wpm) || 30));
  let recogMs = Math.max(350, Math.min(2000, Number(saved?.recogMs) || 1000));
  let autoAdapt = saved?.autoAdapt !== false;
  let unlockedCount = Math.max(2, Math.min(KOCH_LETTERS.length, Number(saved?.unlockedCount) || 2));
  let toneHz = 680;

  let currentChar = '';
  let phase = 'idle'; // 'idle' | 'playing' | 'waiting' | 'reveal'
  let phaseStartMs = 0;
  let waitDurationMs = recogMs;
  let lastResult = null; // { char, guess, ok, rtMs }
  let recentHits = [];   // sliding window of last 16 outcomes (1/0)
  let totalHits = 0;
  let totalSeen = 0;
  let streak = 0;
  let timerId = 0;
  let rafId = 0;
  let oscNode = null;

  function persist() {
    saveState({ wpm, recogMs, autoAdapt, unlockedCount, bkt });
  }

  function getP(ch) {
    const v = bkt[ch];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const stats = getMorseLetterStats();
    const idx = ch.charCodeAt(0) - 65;
    if (idx >= 0 && idx < 26 && stats[idx]) return stats[idx].pKnow;
    return BKT_P0;
  }

  function updateBkt(ch, correct, rtMs = 0) {
    const pPrev = getP(ch);
    let pObs;
    if (correct) {
      pObs = (pPrev * (1 - BKT_S)) / (pPrev * (1 - BKT_S) + (1 - pPrev) * BKT_G);
    } else {
      pObs = (pPrev * BKT_S) / (pPrev * BKT_S + (1 - pPrev) * (1 - BKT_G));
    }
    const pNew = pObs + (1 - pObs) * BKT_T;
    bkt[ch] = Math.max(0.05, Math.min(0.99, pNew));
    const shared = recordMorseObservation(ch, correct, { gameId: 'morse_rx', rtMs, formGrade: okForm(rtMs) });
    if (shared && Number.isFinite(shared.p)) {
      bkt[ch] = Math.max(0.05, Math.min(0.99, bkt[ch] * 0.55 + shared.p * 0.45));
    }
  }

  function okForm(rtMs) {
    return rtMs > 0 && rtMs <= 650 ? 1 : 2;
  }

  function getActiveLetters() {
    return KOCH_LETTERS.slice(0, unlockedCount);
  }

  function pickNextChar() {
    return pickBayesianMorseChar(getActiveLetters(), currentChar, 'morse_rx');
  }

  function clearTimers() {
    if (timerId) { clearTimeout(timerId); timerId = 0; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function stopTone() {
    if (oscNode) {
      try { oscNode.stop(); oscNode.disconnect(); } catch {}
      oscNode = null;
    }
  }

  function playCharAudio(ch, onDone) {
    const code = ITU_CODE[ch];
    const ac = getAudioCtx();
    if (!code || !ac) {
      timerId = setTimeout(onDone, 180);
      return;
    }
    stopTone();
    const unitSec = 1.2 / wpm;
    const ramp = Math.min(0.004, unitSec * 0.14);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'sine';
    osc.frequency.value = toneHz;
    gain.gain.setValueAtTime(0.0001, ac.currentTime);
    osc.connect(gain);
    gain.connect(ac.destination);
    oscNode = osc;

    let t = ac.currentTime + 0.03;
    for (let i = 0; i < code.length; i++) {
      const dur = code[i] === '-' ? unitSec * 3 : unitSec;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + ramp);
      gain.gain.setValueAtTime(0.28, Math.max(t + ramp, t + dur - ramp));
      gain.gain.linearRampToValueAtTime(0.0001, t + dur);
      t += dur + unitSec;
    }
    const totalMs = Math.max(80, Math.round((t - ac.currentTime) * 1000));
    osc.start(ac.currentTime + 0.02);
    osc.stop(t + 0.02);
    osc.onended = () => { if (oscNode === osc) oscNode = null; };
    timerId = setTimeout(onDone, totalMs);
  }

  function getAccuracyPct() {
    if (recentHits.length === 0) return 0;
    const sum = recentHits.reduce((a, b) => a + b, 0);
    return Math.round((sum / recentHits.length) * 100);
  }

  function maybeAdapt() {
    if (!autoAdapt || recentHits.length < 8) return;
    const acc = recentHits.reduce((a, b) => a + b, 0) / recentHits.length;
    const pool = getActiveLetters();
    const avgP = pool.reduce((s, ch) => s + getP(ch), 0) / pool.length;

    // Unlock next Koch letter when active set is mastered
    if (avgP >= 0.76 && unlockedCount < KOCH_LETTERS.length) {
      unlockedCount++;
      recordLevelUnlock('morse_rx', unlockedCount, `Morse RX Koch #${unlockedCount} (${KOCH_LETTERS[unlockedCount - 1]})`);
      recentHits = [];
      persist();
      if (unlockedCount >= KOCH_LETTERS.length) {
        markGameCompleted('morse_rx', {
          score: totalHits * 100,
          level: unlockedCount,
          stage: 1,
          meta: { wpm, recogMs, avgBkt: Math.round(avgP * 100) },
        });
      }
      return;
    }
    // Also complete Morse RX if 12+ letters unlocked with >=80% mastery & 50+ clean hits
    if (unlockedCount >= 12 && avgP >= 0.80 && totalHits >= 50) {
      markGameCompleted('morse_rx', {
        score: totalHits * 100,
        level: unlockedCount,
        stage: 1,
        meta: { wpm, recogMs, avgBkt: Math.round(avgP * 100) },
      });
    }
    // Keep player inside the ICR "Learning Zone" (50-75% hit rate / 25-50% miss rate)
    if (acc > 0.78 && recogMs > 400) {
      recogMs = Math.max(400, recogMs - 60);
      recentHits = recentHits.slice(-6);
      persist();
    } else if (acc < 0.45 && recogMs < 1800) {
      recogMs = Math.min(1800, recogMs + 80);
      recentHits = recentHits.slice(-6);
      persist();
    }
  }

  function emitUi(progress = 0) {
    const pool = getActiveLetters();
    const avgP = pool.reduce((s, ch) => s + getP(ch), 0) / pool.length;
    onUi({
      active,
      running,
      phase,
      wpm,
      recogMs,
      autoAdapt,
      unlockedCount,
      letters: pool,
      nextLetter: unlockedCount < KOCH_LETTERS.length ? KOCH_LETTERS[unlockedCount] : null,
      bktPct: Math.round(avgP * 100),
      accPct: getAccuracyPct(),
      totalHits,
      totalSeen,
      streak,
      currentChar: phase === 'reveal' ? currentChar : '',
      lastResult,
      progress,
      masteryByChar: Object.fromEntries(pool.map((ch) => [ch, Math.round(getP(ch) * 100)])),
    });
  }

  function startRound() {
    if (!active || !running) return;
    clearTimers();
    currentChar = pickNextChar();
    phase = 'playing';
    phaseStartMs = performance.now();
    emitUi(0);

    playCharAudio(currentChar, () => {
      if (!active || !running) return;
      phase = 'waiting';
      phaseStartMs = performance.now();
      const diff = getCrossGameDifficulty('morse_rx');
      waitDurationMs = Math.max(300, Math.round(recogMs * diff.windowMult));

      const tickWait = () => {
        if (!active || !running || phase !== 'waiting') return;
        const elapsed = performance.now() - phaseStartMs;
        const ratio = Math.min(1, elapsed / Math.max(1, waitDurationMs));
        emitUi(ratio);
        if (elapsed >= waitDurationMs) {
          finishRound(null, true);
          return;
        }
        rafId = requestAnimationFrame(tickWait);
      };
      rafId = requestAnimationFrame(tickWait);
    });
  }

  function finishRound(guessChar, timedOut) {
    clearTimers();
    const ok = !timedOut && guessChar === currentChar;
    const rtMs = phase === 'waiting' ? Math.round(performance.now() - phaseStartMs) : 0;

    totalSeen++;
    if (ok) {
      totalHits++;
      streak++;
    } else {
      streak = 0;
    }
    recentHits.push(ok ? 1 : 0);
    if (recentHits.length > 16) recentHits.shift();

    updateBkt(currentChar, ok, rtMs);
    maybeAdapt();
    persist();

    lastResult = { char: currentChar, guess: timedOut ? '⏱' : guessChar, ok, rtMs };
    phase = 'reveal';
    emitUi(1);

    // Miss-Fast: zero stall, zero zap — brief reveal then immediately fire next sound
    const revealMs = ok ? 240 : 420;
    timerId = setTimeout(() => {
      if (active && running) startRound();
    }, revealMs);
  }

  function submitGuess(rawCh) {
    if (!active || !running) return false;
    if (phase !== 'waiting' && phase !== 'playing') return false;
    const ch = String(rawCh || '').toUpperCase();
    if (!ITU_CODE[ch]) return false;
    stopTone();
    finishRound(ch, false);
    return true;
  }

  function replayCurrent() {
    if (!active || !running || !currentChar) return;
    if (phase === 'waiting') {
      clearTimers();
      phase = 'playing';
      emitUi(0);
      playCharAudio(currentChar, () => {
        if (!active || !running) return;
        phase = 'waiting';
        phaseStartMs = performance.now();
        waitDurationMs = recogMs;
        const tickWait = () => {
          if (!active || !running || phase !== 'waiting') return;
          const elapsed = performance.now() - phaseStartMs;
          const ratio = Math.min(1, elapsed / Math.max(1, waitDurationMs));
          emitUi(ratio);
          if (elapsed >= waitDurationMs) { finishRound(null, true); return; }
          rafId = requestAnimationFrame(tickWait);
        };
        rafId = requestAnimationFrame(tickWait);
      });
    }
  }

  function setActive(flag) {
    active = !!flag;
    if (!active) {
      running = false;
      phase = 'idle';
      clearTimers();
      stopTone();
    }
    emitUi(0);
  }

  function start() {
    active = true;
    running = true;
    startRound();
  }

  function stop() {
    running = false;
    phase = 'idle';
    clearTimers();
    stopTone();
    emitUi(0);
  }

  function toggleRun() {
    if (running) stop();
    else start();
  }

  function setWpm(val) {
    const n = Math.round(Number(val));
    if (Number.isFinite(n)) {
      wpm = Math.max(18, Math.min(45, n));
      persist();
      emitUi(0);
    }
  }

  function setRecogMs(val) {
    const n = Math.round(Number(val));
    if (Number.isFinite(n)) {
      recogMs = Math.max(350, Math.min(2000, n));
      persist();
      emitUi(0);
    }
  }

  function toggleAutoAdapt() {
    autoAdapt = !autoAdapt;
    persist();
    emitUi(0);
  }

  function unlockNextLetter() {
    if (unlockedCount < KOCH_LETTERS.length) {
      unlockedCount++;
      recentHits = [];
      persist();
      emitUi(0);
    }
  }

  function resetProgress() {
    for (const k of Object.keys(bkt)) delete bkt[k];
    unlockedCount = 2;
    recogMs = 1000;
    wpm = 30;
    recentHits = [];
    totalHits = 0;
    totalSeen = 0;
    streak = 0;
    lastResult = null;
    persist();
    emitUi(0);
  }

  return {
    setActive,
    start,
    stop,
    toggleRun,
    submitGuess,
    replayCurrent,
    setWpm,
    setRecogMs,
    toggleAutoAdapt,
    unlockNextLetter,
    resetProgress,
    isActive: () => active,
    isRunning: () => running,
  };
}
