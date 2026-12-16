/* BURNOUT: Bubble Crush — Standalone Candy-Crush-style Match-3 Engine.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * 13 Levels (0–12) × 8 Stages each = 104 stages; every 8 stages unlocks the next RV32I command booster. */

export const GRID = 8;
export const COLORS = 6;
export const STAGES_PER_LEVEL = 8;

export const SP_NONE = 0;
export const SP_HSTRIPE = 1;
export const SP_VSTRIPE = 2;
export const SP_BOMB = 3;
export const SP_RAINBOW = 4;
export const SP_ROCK = 5; /* unmovable blocker (hp in cell.rockHp: 1 or 2) */

/* 6 distinct glossy candy-bit bubbles (colour + shape + bit power of 2) */
export const BUBBLE_META = [
  { id: 0, bit: 1,  name: 'Cyan',   fill: '#00D4FF', dark: '#0082B3', light: '#B8F6FF', shape: 'circle' },
  { id: 1, bit: 2,  name: 'Ruby',   fill: '#FF3B7F', dark: '#A8124B', light: '#FFC2D9', shape: 'heart' },
  { id: 2, bit: 4,  name: 'Amber',  fill: '#FF8C1A', dark: '#B35300', light: '#FFE0B8', shape: 'diamond' },
  { id: 3, bit: 8,  name: 'Lime',   fill: '#2EDB56', dark: '#148530', light: '#C4FFD1', shape: 'hex' },
  { id: 4, bit: 16, name: 'Grape',  fill: '#9B5CFF', dark: '#5B21B6', light: '#E3D1FF', shape: 'pill' },
  { id: 5, bit: 32, name: 'Gold',   fill: '#FFD41C', dark: '#B58400', light: '#FFF4B8', shape: 'square' },
];

/* Exact 13 Levels (0–12) mirrored from core/mini_bubbles.c; clearing 8 stages levels up & unlocks the command */
export const LEVELS = [
  { level: 0, reg: 'x0',  cmd: 'li',     icon: '🎯', title: 'Load Immediate',   desc: 'Pick a bit colour, then tap any bubble to paint it', accent: '#00B4D8' },
  { level: 1, reg: 'x1',  cmd: 'mv',     icon: '📋', title: 'Move / Copy',      desc: 'Copy a bubble colour onto an adjacent cell',        accent: '#EC4899' },
  { level: 2, reg: 'x2',  cmd: 'swap',   icon: '🔀', title: 'Free Swap',        desc: 'Swap any two adjacent bubbles without a match',     accent: '#F59E0B' },
  { level: 3, reg: 'x3',  cmd: 'add',    icon: '➕', title: 'Add Upgrade',      desc: 'Power up a bubble into a Striped Laser',            accent: '#22C55E' },
  { level: 4, reg: 'x4',  cmd: 'unlock', icon: '🔨', title: 'Locker Breaker',   desc: 'Smash frosting/jelly and pop any single bubble',    accent: '#8B5CF6' },
  { level: 5, reg: 'x5',  cmd: 'addi',   icon: '➡️', title: 'Row Pointer +1',   desc: 'Blast an entire horizontal row in one shot',        accent: '#06B6D4' },
  { level: 6, reg: 'x6',  cmd: 'xor',    icon: '⚡', title: 'XOR Cancel',       desc: 'Zap a bubble and all matching neighbours in 3×3',   accent: '#F43F5E' },
  { level: 7, reg: 'x7',  cmd: 'or',     icon: '✨', title: 'OR Striped',       desc: 'Turn any bubble into a Vertical Striped Laser',     accent: '#10B981' },
  { level: 8, reg: 'x8',  cmd: 'and',    icon: '🧲', title: 'AND Mask 3×3',     desc: 'Strip all frosting/jelly in a 3×3 mask',            accent: '#6366F1' },
  { level: 9, reg: 'x9',  cmd: 'slli',   icon: '⏪', title: 'Shift Left Beam',  desc: 'Fire a double-wide horizontal beam across 2 rows',  accent: '#EAB308' },
  { level: 10, reg: 'x10', cmd: 'srli',   icon: '⏬', title: 'Shift Right Beam', desc: 'Fire a double-wide vertical beam down 2 columns',   accent: '#14B8A6' },
  { level: 11, reg: 'x11', cmd: 'sub',    icon: '💣', title: 'SUB Wrapped Bomb', desc: 'Drop a pulsing 3×3 Wrapped Bomb on any tile',       accent: '#F97316' },
  { level: 12, reg: 'x12', cmd: 'lw',     icon: '🌈', title: 'LW Rainbow Core',  desc: 'Spawn a Color Bomb that zaps an entire colour',     accent: '#A855F7' },
];

export const TOTAL_STAGES = LEVELS.length * STAGES_PER_LEVEL; /* 104 stages */

export const COMBO_CALLOUTS = [
  '', '', 'SWEET!', 'TASTY!', 'DELICIOUS!', 'DIVINE!', 'BIT-CRUSH!',
];

export function levelForStage(stageIdx) {
  return Math.max(0, Math.min(LEVELS.length - 1, Math.floor(stageIdx / STAGES_PER_LEVEL)));
}

export function unlockedLevelCount(clearedStagesSet) {
  let cleared = 0;
  if (clearedStagesSet instanceof Set) cleared = clearedStagesSet.size;
  else if (typeof clearedStagesSet === 'number') cleared = clearedStagesSet;
  return Math.min(LEVELS.length, 1 + Math.floor(cleared / STAGES_PER_LEVEL));
}

/* Deterministic PRNG (xorshift32) */
export function makeRng(seed) {
  let s = (seed >>> 0) || 0x13579BDF;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17; s >>>= 0;
    s ^= s << 5; s >>>= 0;
    return s;
  };
}

/* Deterministic Candy-Crush stage spec for any stage 0..103 (or endless) */
export function getStageSpec(stageIdx) {
  const idx = Math.max(0, stageIdx | 0);
  const lv = levelForStage(idx);
  const sub = idx % STAGES_PER_LEVEL; /* 0..7 within the level */
  const colors = idx < 4 ? 4 : (idx < 12 ? 5 : 6);
  const moves = Math.max(16, 26 - Math.floor(lv / 2) + (sub === 7 ? 4 : 0));

  /* Rotate goal types Shameless Candy Crush style: Score, Jelly, Collect, Boss (sub === 7) */
  let goalKind = 'score';
  if (sub === 1 || sub === 3 || sub === 5 || sub === 7) goalKind = 'jelly';
  else if (sub === 2 || sub === 4 || sub === 6) goalKind = 'collect';

  const targetScore = 1400 + idx * 240 + (sub === 7 ? 800 : 0);
  const star1 = targetScore;
  const star2 = Math.round(targetScore * 1.65);
  const star3 = Math.round(targetScore * 2.4);

  const jellyMask = [];
  if (goalKind === 'jelly') {
    const count = Math.min(28, 6 + lv * 2 + sub);
    const pattern = sub % 4;
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        let on = false;
        if (pattern === 1) on = r >= 2 && r <= 5 && c >= 2 && c <= 5;
        else if (pattern === 3) on = (r + c) % 2 === 0 && r >= 1 && r <= 6 && c >= 1 && c <= 6;
        else if (pattern === 2) on = r === 3 || r === 4 || c === 3 || c === 4;
        else on = r >= 1 && r <= 6 && c >= 1 && c <= 6 && (r === 1 || r === 6 || c === 1 || c === 6 || (r >= 3 && r <= 4 && c >= 3 && c <= 4));
        if (on && jellyMask.length < count) {
          const layers = (lv >= 4 && (r + c) % 3 === 0) ? 2 : 1;
          jellyMask.push({ r, c, layers });
        }
      }
    }
  }

  const collect = [];
  if (goalKind === 'collect') {
    const cA = (lv + sub) % colors;
    const cB = (cA + 2) % colors;
    const base = 12 + lv * 2 + sub * 2;
    collect.push({ color: cA, target: base });
    if (lv >= 2 || sub >= 4) collect.push({ color: cB, target: Math.max(10, base - 2) });
  }

  /* Unmovable rocks / stone blockers (appear from stage 3+ and boss stages) */
  const rockMask = [];
  if (idx >= 3) {
    const rockCount = Math.min(10, 2 + Math.floor(lv / 2) + (sub === 7 ? 3 : 0));
    const candidates = [
      [3, 3], [3, 4], [4, 3], [4, 4],
      [2, 2], [2, 5], [5, 2], [5, 5],
      [1, 3], [6, 4],
    ];
    for (let i = 0; i < Math.min(rockCount, candidates.length); i++) {
      const [rr, cc] = candidates[(i + sub) % candidates.length];
      rockMask.push({ r: rr, c: cc, hp: (lv >= 5 && i % 2 === 0) ? 2 : 1 });
    }
  }

  return {
    stageIdx: idx,
    level: lv,
    subStage: sub,
    levelInfo: LEVELS[lv],
    title: `Lv ${lv} · Stage ${sub + 1}/8`,
    colors,
    moves,
    goalKind,
    targetScore,
    stars: [star1, star2, star3],
    jellyMask,
    rockMask,
    collect,
    isBoss: sub === 7,
  };
}

let nextCellUid = 1;
function makeCell(color, special = SP_NONE, jelly = 0, rockHp = 0) {
  return { id: nextCellUid++, color, special, jelly, rockHp };
}

export function createGameState(stageIdx, seed = Date.now(), endless = false, winStreak = 0) {
  const spec = getStageSpec(stageIdx);
  const rng = makeRng(seed ^ ((stageIdx + 1) * 0x9E3779B9));
  const grid = Array.from({ length: GRID }, () => Array(GRID).fill(null));

  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      let col = rng() % spec.colors;
      /* Prevent initial 3-in-a-row */
      let guard = 0;
      while (
        guard++ < 20 &&
        ((c >= 2 && grid[r][c - 1].color === col && grid[r][c - 2].color === col) ||
         (r >= 2 && grid[r - 1][c].color === col && grid[r - 2][c].color === col))
      ) {
        col = (col + 1) % spec.colors;
      }
      grid[r][c] = makeCell(col, SP_NONE, 0);
    }
  }

  let jellyTotal = 0;
  if (!endless) {
    for (const j of spec.jellyMask) {
      grid[j.r][j.c].jelly = j.layers;
      jellyTotal += j.layers;
    }
    for (const rk of (spec.rockMask || [])) {
      /* If target slot has jelly, shift rock to nearest non-jelly cell */
      let rr = rk.r, cc = rk.c;
      if (grid[rr][cc].jelly > 0) {
        let placed = false;
        for (let r = 1; r < GRID - 1 && !placed; r++) {
          for (let c = 1; c < GRID - 1 && !placed; c++) {
            if (grid[r][c].jelly === 0 && grid[r][c].special !== SP_ROCK) {
              rr = r; cc = c; placed = true;
            }
          }
        }
      }
      if (grid[rr][cc].jelly === 0) {
        grid[rr][cc] = makeCell(-1, SP_ROCK, 0, rk.hp);
      }
    }
  }

  const streak = Math.max(0, winStreak | 0);
  const state = {
    spec,
    endless: Boolean(endless),
    rng,
    grid,
    score: 0,
    movesLeft: endless ? 999 : spec.moves,
    jellyLeft: jellyTotal,
    collected: Array(COLORS).fill(0),
    comboMax: 0,
    totalPopped: 0,
    won: false,
    lost: false,
    boosterCharges: streak >= 3 ? 3 : 2, /* +1 extra charge on 3+ win streak, +1 on every 2x+ cascade */
    fever: 0,           /* 0..100 Overclock Fever meter */
    feverTurns: 0,      /* active 2x score + super-refill turns */
    dryStreak: 0,       /* smart refill DDA: gently boosts juicy setups after quiet turns */
    winStreak: streak,
    streakGifts: [],
    turnCascadeMax: 0,
    turnEffects: 0,
  };

  /* Win Streak Super-Charger: drop free opening specials onto the board! */
  if (streak >= 1) {
    const giftTypes = [];
    giftTypes.push((rng() % 2 === 0) ? SP_HSTRIPE : SP_VSTRIPE);
    if (streak >= 2) giftTypes.push(SP_BOMB);
    if (streak >= 3) giftTypes.push(SP_RAINBOW);
    for (const sp of giftTypes) {
      for (let tries = 0; tries < 32; tries++) {
        const rr = 1 + (rng() % (GRID - 2));
        const cc = 1 + (rng() % (GRID - 2));
        const cell = state.grid[rr][cc];
        if (cell && cell.special === SP_NONE) {
          cell.special = sp;
          state.streakGifts.push({ r: rr, c: cc, special: sp });
          break;
        }
      }
    }
  }

  /* Ensure at least one valid move on start */
  if (findValidMoves(state.grid).length === 0) {
    shuffleBoard(state);
  }
  return state;
}

export function inBounds(r, c) {
  return r >= 0 && r < GRID && c >= 0 && c < GRID;
}

/* Find all horizontal & vertical runs >= 3, grouping intersecting runs (for L/T Bomb detection!) */
export function findMatchGroups(grid) {
  const hRuns = [];
  const vRuns = [];

  for (let r = 0; r < GRID; r++) {
    let c = 0;
    while (c < GRID) {
      const cell = grid[r][c];
      if (!cell || cell.special === SP_RAINBOW || cell.special === SP_ROCK) { c++; continue; }
      let e = c + 1;
      while (e < GRID && grid[r][e] && grid[r][e].special !== SP_RAINBOW && grid[r][e].special !== SP_ROCK && grid[r][e].color === cell.color) e++;
      if (e - c >= 3) {
        const cells = [];
        for (let k = c; k < e; k++) cells.push({ r, c: k });
        hRuns.push({ dir: 'h', color: cell.color, cells });
      }
      c = e;
    }
  }

  for (let c = 0; c < GRID; c++) {
    let r = 0;
    while (r < GRID) {
      const cell = grid[r][c];
      if (!cell || cell.special === SP_RAINBOW || cell.special === SP_ROCK) { r++; continue; }
      let e = r + 1;
      while (e < GRID && grid[e][c] && grid[e][c].special !== SP_RAINBOW && grid[e][c].special !== SP_ROCK && grid[e][c].color === cell.color) e++;
      if (e - r >= 3) {
        const cells = [];
        for (let k = r; k < e; k++) cells.push({ r: k, c });
        vRuns.push({ dir: 'v', color: cell.color, cells });
      }
      r = e;
    }
  }

  /* Merge overlapping same-colour runs into groups */
  const all = [...hRuns, ...vRuns];
  const used = new Array(all.length).fill(false);
  const groups = [];

  for (let i = 0; i < all.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const queue = [all[i]];
    const cellMap = new Map();
    let hasH = all[i].dir === 'h';
    let hasV = all[i].dir === 'v';
    let maxRun = all[i].cells.length;
    for (const pt of all[i].cells) cellMap.set(`${pt.r},${pt.c}`, pt);

    while (queue.length) {
      const cur = queue.shift();
      for (let j = 0; j < all.length; j++) {
        if (used[j] || all[j].color !== cur.color) continue;
        const overlaps = all[j].cells.some((pt) => cellMap.has(`${pt.r},${pt.c}`));
        if (overlaps) {
          used[j] = true;
          queue.push(all[j]);
          if (all[j].dir === 'h') hasH = true;
          if (all[j].dir === 'v') hasV = true;
          if (all[j].cells.length > maxRun) maxRun = all[j].cells.length;
          for (const pt of all[j].cells) cellMap.set(`${pt.r},${pt.c}`, pt);
        }
      }
    }

    let spawnSpecial = SP_NONE;
    if (maxRun >= 5) spawnSpecial = SP_RAINBOW;
    else if (hasH && hasV) spawnSpecial = SP_BOMB;
    else if (maxRun === 4) spawnSpecial = hasH ? SP_VSTRIPE : SP_HSTRIPE;

    groups.push({
      color: all[i].color,
      cells: Array.from(cellMap.values()),
      spawnSpecial,
    });
  }

  return groups;
}

export function findValidMoves(grid) {
  const moves = [];
  const dirs = [[0, 1], [1, 0]];
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const a = grid[r][c];
      if (!a || a.special === SP_ROCK) continue;
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (!inBounds(nr, nc) || !grid[nr][nc] || grid[nr][nc].special === SP_ROCK) continue;
        const b = grid[nr][nc];
        /* Special + Special or Rainbow + anything is always valid! */
        if (
          a.special === SP_RAINBOW || b.special === SP_RAINBOW ||
          (a.special !== SP_NONE && b.special !== SP_NONE)
        ) {
          moves.push({ r1: r, c1: c, r2: nr, c2: nc, score: 100 });
          continue;
        }
        if (a.color === b.color) continue;
        grid[r][c] = b; grid[nr][nc] = a;
        const g = findMatchGroups(grid);
        grid[r][c] = a; grid[nr][nc] = b;
        if (g.length > 0) {
          const score = g.reduce((acc, x) => acc + x.cells.length + (x.spawnSpecial ? 5 : 0), 0);
          moves.push({ r1: r, c1: c, r2: nr, c2: nc, score });
        }
      }
    }
  }
  moves.sort((x, y) => y.score - x.score);
  return moves;
}

export function shuffleBoard(state) {
  const flat = [];
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (state.grid[r][c] && state.grid[r][c].special !== SP_ROCK) flat.push(state.grid[r][c]);
    }
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    for (let i = flat.length - 1; i > 0; i--) {
      const j = state.rng() % (i + 1);
      const tmp = flat[i]; flat[i] = flat[j]; flat[j] = tmp;
    }
    let k = 0;
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if (state.grid[r][c] && state.grid[r][c].special === SP_ROCK) continue;
        const oldJelly = state.grid[r][c] ? state.grid[r][c].jelly : 0;
        const cell = flat[k++];
        cell.jelly = oldJelly;
        state.grid[r][c] = cell;
      }
    }
    if (findMatchGroups(state.grid).length === 0 && findValidMoves(state.grid).length > 0) {
      return true;
    }
  }
  /* Guarantee a playable swap at (0,0)-(0,1) if unlucky */
  const col = state.grid[0][0].color;
  state.grid[0][1].color = (col + 1) % state.spec.colors;
  state.grid[0][2].color = col;
  state.grid[0][3].color = col;
  return true;
}

/* Helper: recursively expand special triggers (Striped beams, 3x3 Bombs, Rainbow zaps) */
function triggerCellClear(state, toClear, effects, seedColor = -1) {
  const visited = new Set();
  const queue = Array.from(toClear.values());

  const enqueue = (r, c) => {
    if (!inBounds(r, c) || !state.grid[r][c]) return;
    const key = `${r},${c}`;
    if (!toClear.has(key)) {
      const pt = { r, c };
      toClear.set(key, pt);
      queue.push(pt);
    }
  };

  while (queue.length) {
    const { r, c } = queue.shift();
    const key = `${r},${c}`;
    if (visited.has(key)) continue;
    visited.add(key);
    const cell = state.grid[r][c];
    if (!cell) continue;

    if (cell.special === SP_HSTRIPE) {
      effects.push({ type: 'beam', dir: 'h', r, c, color: cell.color });
      for (let cc = 0; cc < GRID; cc++) enqueue(r, cc);
    } else if (cell.special === SP_VSTRIPE) {
      effects.push({ type: 'beam', dir: 'v', r, c, color: cell.color });
      for (let rr = 0; rr < GRID; rr++) enqueue(rr, c);
    } else if (cell.special === SP_BOMB) {
      effects.push({ type: 'explode', r, c, radius: 1, color: cell.color });
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) enqueue(r + dr, c + dc);
      }
    } else if (cell.special === SP_RAINBOW) {
      const targetCol = seedColor >= 0 ? seedColor : (state.rng() % state.spec.colors);
      effects.push({ type: 'lightning', r, c, targetColor: targetCol });
      for (let rr = 0; rr < GRID; rr++) {
        for (let cc = 0; cc < GRID; cc++) {
          if (state.grid[rr][cc] && state.grid[rr][cc].color === targetCol) enqueue(rr, cc);
        }
      }
    }
  }
}

function applyClearAndGravity(state, toClear, spawns, cascade, effects, steps) {
  const popped = [];
  for (const { r, c } of toClear.values()) {
    const cell = state.grid[r][c];
    if (!cell) continue;
    let jellyHit = false;
    if (cell.jelly > 0) {
      cell.jelly--;
      state.jellyLeft = Math.max(0, state.jellyLeft - 1);
      jellyHit = true;
    }
    state.collected[cell.color]++;
    state.totalPopped++;
    popped.push({ r, c, color: cell.color, special: cell.special, id: cell.id, jellyHit });
    state.grid[r][c] = null;
  }

  /* Place newly forged special bubbles (keeping underlying jelly count if any) */
  for (const sp of spawns) {
    const prevJelly = 0;
    const cell = makeCell(sp.color, sp.special, prevJelly);
    state.grid[sp.r][sp.c] = cell;
  }

  const pts = popped.length * 40 * cascade + (effects.length * 120 * cascade);
  state.score += pts;
  if (cascade > state.comboMax) state.comboMax = cascade;
  if (cascade >= 3) state.boosterCharges = Math.min(5, state.boosterCharges + 1);

  /* Preserve jelly map across gravity drops (jelly lives on the board tile!) */
  const jellyGrid = Array.from({ length: GRID }, (_, r) =>
    Array.from({ length: GRID }, (_, c) => {
      /* If popped, jelly was already decremented above; read from remaining cells or 0 */
      return state.grid[r][c] ? state.grid[r][c].jelly : 0;
    })
  );
  /* Wait: if a cell with jelly=2 was popped once, its remaining jelly=1 needs to stay on the tile! */
  for (const p of popped) {
    /* Recompute remaining jelly from before pop? Handled cleanly below: */
    if (p.jellyHit) {
      /* We need exact remaining jelly; tracked separately in step below */
    }
  }

  steps.push({
    type: 'clear',
    cascade,
    callout: COMBO_CALLOUTS[Math.min(COMBO_CALLOUTS.length - 1, cascade)] || 'BIT-CRUSH!',
    popped,
    spawns: spawns.map((s) => ({ ...s, id: state.grid[s.r][s.c]?.id })),
    effects,
    points: pts,
    score: state.score,
  });

  /* Gravity drop + top refill */
  const drops = [];
  for (let c = 0; c < GRID; c++) {
    let writeR = GRID - 1;
    for (let r = GRID - 1; r >= 0; r--) {
      if (state.grid[r][c]) {
        const cell = state.grid[r][c];
        if (writeR !== r) {
          state.grid[writeR][c] = cell;
          state.grid[r][c] = null;
          drops.push({ id: cell.id, fromR: r, toR: writeR, c, color: cell.color, special: cell.special });
        }
        writeR--;
      }
    }
    let spawnOffset = 1;
    for (let r = writeR; r >= 0; r--) {
      const col = state.rng() % state.spec.colors;
      const cell = makeCell(col, SP_NONE, 0);
      state.grid[r][c] = cell;
      drops.push({ id: cell.id, fromR: -spawnOffset, toR: r, c, color: cell.color, special: cell.special, isNew: true });
      spawnOffset++;
    }
  }

  /* Re-attach tile jelly cleanly (handled via board-level jelly array in patch below) */
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (state.grid[r][c]) state.grid[r][c].jelly = jellyGrid[r][c];
    }
  }

  steps.push({ type: 'drop', drops });
}

/* Store tile jelly on state.jelly[r][c] so gravity never shifts frosting! */
export function ensureJellyBoard(state) {
  if (!state.jelly) {
    state.jelly = Array.from({ length: GRID }, (_, r) =>
      Array.from({ length: GRID }, (_, c) => (state.grid[r][c] ? state.grid[r][c].jelly : 0))
    );
  }
}

/* Smart Refill Director (Juicy Cascade & Clutch Comeback DDA):
 * Gently clusters neighbour colours & goal colours so dry spells turn into 4-matches, bombs, and cascades! */
function pickSmartRefillColor(state, r, c) {
  const nColors = state.spec.colors;
  const biasPct = Math.min(
    58,
    22 + (state.dryStreak || 0) * 10 + ((state.feverTurns || 0) > 0 ? 18 : 0) + (!state.endless && state.movesLeft <= 5 ? 12 : 0),
  );
  if ((state.rng() % 100) < biasPct) {
    /* Clutch comeback on final 5 moves for Collect stages */
    if (!state.endless && state.movesLeft <= 5 && state.spec.goalKind === 'collect' && (state.rng() % 100) < 55) {
      const needed = state.spec.collect.filter((it) => state.collected[it.color] < it.target);
      if (needed.length) return needed[state.rng() % needed.length].color;
    }
    /* Cluster with adjacent / diagonal candy colours to seed juicy 4-matches, L/T bombs & cascades */
    const cand = [];
    const offsets = [[1, 0], [0, -1], [0, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of offsets) {
      const nr = r + dr, nc = c + dc;
      const nb = inBounds(nr, nc) ? state.grid[nr][nc] : null;
      if (nb && nb.special !== SP_ROCK && nb.special !== SP_RAINBOW && nb.color >= 0 && nb.color < nColors) {
        cand.push(nb.color);
      }
    }
    if (cand.length) return cand[state.rng() % cand.length];
  }
  return state.rng() % nColors;
}

function resolveClearWithBoardJelly(state, toClear, spawns, cascade, effects, steps) {
  ensureJellyBoard(state);
  const popped = [];
  const rockDamaged = new Set();
  for (const { r, c } of toClear.values()) {
    const cell = state.grid[r][c];
    if (!cell) continue;
    if (cell.special === SP_ROCK) {
      /* Direct hit from Striped/Bomb/Booster damages rock */
      rockDamaged.add(`${r},${c}`);
      continue;
    }
    let jellyHit = false;
    if (state.jelly[r][c] > 0) {
      state.jelly[r][c]--;
      state.jellyLeft = Math.max(0, state.jellyLeft - 1);
      jellyHit = true;
    }
    if (cell.color >= 0 && cell.color < COLORS) state.collected[cell.color]++;
    state.totalPopped++;
    popped.push({ r, c, color: cell.color, special: cell.special, id: cell.id, jellyHit });
    state.grid[r][c] = null;
    /* Splash damage to orthogonally adjacent rocks */
    for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc) && state.grid[nr][nc]?.special === SP_ROCK) {
        rockDamaged.add(`${nr},${nc}`);
      }
    }
  }
  for (const key of rockDamaged) {
    const [rr, cc] = key.split(',').map(Number);
    const rk = state.grid[rr][cc];
    if (!rk || rk.special !== SP_ROCK) continue;
    rk.rockHp = (rk.rockHp || 1) - 1;
    if (rk.rockHp <= 0) {
      popped.push({ r: rr, c: cc, color: -1, special: SP_ROCK, id: rk.id, rockBroken: true });
      state.grid[rr][cc] = null;
    } else {
      effects.push({ type: 'rock_crack', r: rr, c: cc });
    }
  }

  for (const sp of spawns) {
    state.grid[sp.r][sp.c] = makeCell(sp.color, sp.special, state.jelly[sp.r][sp.c]);
  }

  const feverMult = (state.feverTurns || 0) > 0 ? 2 : 1;
  const pts = (popped.length * 40 * cascade + (effects.length * 120 * cascade)) * feverMult;
  state.score += pts;
  if (cascade > state.comboMax) state.comboMax = cascade;
  if (cascade > (state.turnCascadeMax || 0)) state.turnCascadeMax = cascade;
  state.turnEffects = (state.turnEffects || 0) + effects.length + spawns.length;
  if (cascade >= 2) state.boosterCharges = Math.min(6, state.boosterCharges + 1);

  /* Charge Overclock Fever meter (0..100%) */
  if ((state.feverTurns || 0) === 0) {
    const gain = (cascade === 1 ? 12 : (cascade === 2 ? 24 : 34))
      + Math.min(30, effects.length * 12) + spawns.length * 14;
    state.fever = Math.min(100, (state.fever || 0) + gain);
  }

  steps.push({
    type: 'clear',
    cascade,
    feverMult,
    callout: COMBO_CALLOUTS[Math.min(COMBO_CALLOUTS.length - 1, cascade)] || 'BIT-CRUSH!',
    popped,
    spawns: spawns.map((s) => ({ ...s, id: state.grid[s.r][s.c]?.id })),
    effects,
    points: pts,
    score: state.score,
  });

  const drops = [];
  for (let c = 0; c < GRID; c++) {
    /* Pull non-rock cells down into empty non-rock slots (rocks stay anchored) */
    for (let writeR = GRID - 1; writeR >= 0; writeR--) {
      if (state.grid[writeR][c]) continue;
      let srcR = writeR - 1;
      while (srcR >= 0 && (!state.grid[srcR][c] || state.grid[srcR][c].special === SP_ROCK)) srcR--;
      if (srcR >= 0) {
        const cell = state.grid[srcR][c];
        state.grid[writeR][c] = cell;
        state.grid[srcR][c] = null;
        drops.push({ id: cell.id, fromR: srcR, toR: writeR, c, color: cell.color, special: cell.special });
      }
    }
    /* Smart Refill remaining empty slots from top */
    let spawnOffset = 1;
    for (let r = GRID - 1; r >= 0; r--) {
      if (!state.grid[r][c]) {
        const col = pickSmartRefillColor(state, r, c);
        const cell = makeCell(col, SP_NONE, state.jelly[r][c]);
        state.grid[r][c] = cell;
        drops.push({ id: cell.id, fromR: -spawnOffset, toR: r, c, color: cell.color, special: cell.special, isNew: true });
        spawnOffset++;
      }
    }
  }
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      if (state.grid[r][c]) state.grid[r][c].jelly = state.jelly[r][c];
    }
  }
  steps.push({ type: 'drop', drops });
}

function runCascades(state, steps, startCascade = 1, pivotA = null, pivotB = null) {
  let cascade = startCascade;
  for (let guard = 0; guard < 24; guard++) {
    const groups = findMatchGroups(state.grid);
    if (groups.length === 0) break;

    const toClear = new Map();
    const spawns = [];
    const effects = [];

    for (const g of groups) {
      for (const pt of g.cells) toClear.set(`${pt.r},${pt.c}`, pt);
      if (g.spawnSpecial !== SP_NONE) {
        let target = g.cells[Math.floor(g.cells.length / 2)];
        if (pivotA && g.cells.some((p) => p.r === pivotA.r && p.c === pivotA.c)) target = pivotA;
        else if (pivotB && g.cells.some((p) => p.r === pivotB.r && p.c === pivotB.c)) target = pivotB;
        spawns.push({ r: target.r, c: target.c, color: g.color, special: g.spawnSpecial });
      }
    }

    triggerCellClear(state, toClear, effects);
    resolveClearWithBoardJelly(state, toClear, spawns, cascade, effects, steps);
    pivotA = null; pivotB = null;
    cascade++;
  }
}

export function checkGoalMet(state) {
  if (state.endless) return false;
  const s = state.spec;
  if (s.goalKind === 'jelly') return state.jellyLeft === 0;
  if (s.goalKind === 'collect') {
    return s.collect.every((item) => state.collected[item.color] >= item.target);
  }
  return state.score >= s.targetScore;
}

export function computeStars(state) {
  const [s1, s2, s3] = state.spec.stars;
  if (state.score >= s3) return 3;
  if (state.score >= s2) return 2;
  if (state.score >= s1 || checkGoalMet(state)) return 1;
  return 0;
}

function finishTurn(state, steps) {
  /* Update Smart Refill dry-streak counter */
  if ((state.turnCascadeMax || 0) >= 2 || (state.turnEffects || 0) > 0) {
    state.dryStreak = 0;
  } else {
    state.dryStreak = Math.min(4, (state.dryStreak || 0) + 1);
  }

  /* Overclock Fever lifecycle (3 turns of 2x score + free candy powerup gifts!) */
  if ((state.feverTurns || 0) > 0) {
    state.feverTurns--;
    if (state.feverTurns === 0) state.fever = 0;
  } else if ((state.fever || 0) >= 100 && !checkGoalMet(state) && !state.won) {
    state.feverTurns = 3;
    state.fever = 100;
    state.boosterCharges = Math.min(6, state.boosterCharges + 1);
    const gifts = [];
    const want = [((state.rng() % 2 === 0) ? SP_HSTRIPE : SP_VSTRIPE), SP_BOMB];
    for (const sp of want) {
      for (let tries = 0; tries < 28; tries++) {
        const rr = state.rng() % GRID;
        const cc = state.rng() % GRID;
        const cell = state.grid[rr][cc];
        if (cell && cell.special === SP_NONE) {
          cell.special = sp;
          gifts.push({ r: rr, c: cc, special: sp, color: cell.color });
          break;
        }
      }
    }
    steps.push({ type: 'fever_trigger', gifts, feverTurns: state.feverTurns });
  }

  if (checkGoalMet(state) && !state.won) {
    state.won = true;
    /* Shameless Candy Crush "Sugar Crush" finale: convert remaining moves into Striped bursts! */
    const bonusMoves = Math.min(8, state.movesLeft);
    if (bonusMoves > 0) {
      const bonusClear = new Map();
      const effects = [];
      for (let i = 0; i < bonusMoves; i++) {
        const rr = state.rng() % GRID;
        const cc = state.rng() % GRID;
        const dir = (i % 2 === 0) ? 'h' : 'v';
        effects.push({ type: 'beam', dir, r: rr, c: cc, color: i % COLORS });
        if (dir === 'h') for (let k = 0; k < GRID; k++) bonusClear.set(`${rr},${k}`, { r: rr, c: k });
        else for (let k = 0; k < GRID; k++) bonusClear.set(`${k},${cc}`, { r: k, c: cc });
      }
      state.score += bonusMoves * 350;
      steps.push({ type: 'sugar_crush', bonusMoves, effects, bonusPoints: bonusMoves * 350, score: state.score });
      resolveClearWithBoardJelly(state, bonusClear, [], 3, effects, steps);
      runCascades(state, steps, 4);
    }
    steps.push({ type: 'win', stars: computeStars(state), score: state.score });
    return;
  }

  if (!state.endless && state.movesLeft <= 0 && !state.won) {
    state.lost = true;
    steps.push({ type: 'lose', score: state.score });
    return;
  }

  if (findValidMoves(state.grid).length === 0) {
    shuffleBoard(state);
    steps.push({ type: 'shuffle' });
  }
}

/* Primary move API: swap (r1,c1) with adjacent (r2,c2) */
export function trySwap(state, r1, c1, r2, c2, { freeSwap = false } = {}) {
  ensureJellyBoard(state);
  if (state.won || state.lost) return { valid: false, steps: [] };
  if (!inBounds(r1, c1) || !inBounds(r2, c2)) return { valid: false, steps: [] };
  if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return { valid: false, steps: [] };
  state.turnCascadeMax = 0;
  state.turnEffects = 0;

  const a = state.grid[r1][c1];
  const b = state.grid[r2][c2];
  if (!a || !b || a.special === SP_ROCK || b.special === SP_ROCK) return { valid: false, steps: [] };

  const steps = [{ type: 'swap', r1, c1, r2, c2, idA: a.id, idB: b.id }];
  state.grid[r1][c1] = b;
  state.grid[r2][c2] = a;

  const isSpecialCombo =
    a.special === SP_RAINBOW || b.special === SP_RAINBOW ||
    (a.special !== SP_NONE && b.special !== SP_NONE);

  if (isSpecialCombo) {
    if (!state.endless) state.movesLeft--;
    const toClear = new Map();
    const effects = [];
    toClear.set(`${r1},${c1}`, { r: r1, c: c1 });
    toClear.set(`${r2},${c2}`, { r: r2, c: c2 });

    if (a.special === SP_RAINBOW && b.special === SP_RAINBOW) {
      /* Rainbow + Rainbow = SUPERNOVA BOARD WIPE */
      effects.push({ type: 'supernova', r: r2, c: c2 });
      for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) toClear.set(`${r},${c}`, { r, c });
    } else if (a.special === SP_RAINBOW || b.special === SP_RAINBOW) {
      const rbPos = a.special === SP_RAINBOW ? { r: r2, c: c2 } : { r: r1, c: c1 };
      const other = a.special === SP_RAINBOW ? b : a;
      effects.push({ type: 'lightning', r: rbPos.r, c: rbPos.c, targetColor: other.color });
      for (let r = 0; r < GRID; r++) {
        for (let c = 0; c < GRID; c++) {
          const cell = state.grid[r][c];
          if (cell && cell.color === other.color) {
            if (other.special === SP_HSTRIPE || other.special === SP_VSTRIPE) {
              cell.special = ((r + c) % 2 === 0) ? SP_HSTRIPE : SP_VSTRIPE;
            } else if (other.special === SP_BOMB) {
              cell.special = SP_BOMB;
            }
            toClear.set(`${r},${c}`, { r, c });
          }
        }
      }
      triggerCellClear(state, toClear, effects, other.color);
    } else if (
      (a.special === SP_BOMB && (b.special === SP_HSTRIPE || b.special === SP_VSTRIPE)) ||
      (b.special === SP_BOMB && (a.special === SP_HSTRIPE || a.special === SP_VSTRIPE))
    ) {
      /* Striped + Bomb = 3-row x 3-col MEGA CROSS! */
      for (let d = -1; d <= 1; d++) {
        if (inBounds(r2 + d, 0)) {
          effects.push({ type: 'beam', dir: 'h', r: r2 + d, c: c2, color: b.color });
          for (let cc = 0; cc < GRID; cc++) toClear.set(`${r2 + d},${cc}`, { r: r2 + d, c: cc });
        }
        if (inBounds(0, c2 + d)) {
          effects.push({ type: 'beam', dir: 'v', r: r2, c: c2 + d, color: a.color });
          for (let rr = 0; rr < GRID; rr++) toClear.set(`${rr},${c2 + d}`, { r: rr, c: c2 + d });
        }
      }
      triggerCellClear(state, toClear, effects);
    } else if (a.special === SP_BOMB && b.special === SP_BOMB) {
      /* Bomb + Bomb = Giant 5x5 Mega Blast */
      effects.push({ type: 'explode', r: r2, c: c2, radius: 2, color: a.color });
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (inBounds(r2 + dr, c2 + dc)) toClear.set(`${r2 + dr},${c2 + dc}`, { r: r2 + dr, c: c2 + dc });
        }
      }
      triggerCellClear(state, toClear, effects);
    } else {
      /* Striped + Striped = Cross Laser */
      effects.push({ type: 'beam', dir: 'h', r: r2, c: c2, color: a.color });
      effects.push({ type: 'beam', dir: 'v', r: r2, c: c2, color: b.color });
      for (let k = 0; k < GRID; k++) {
        toClear.set(`${r2},${k}`, { r: r2, c: k });
        toClear.set(`${k},${c2}`, { r: k, c: c2 });
      }
      triggerCellClear(state, toClear, effects);
    }

    resolveClearWithBoardJelly(state, toClear, [], 2, effects, steps);
    runCascades(state, steps, 3);
    finishTurn(state, steps);
    return { valid: true, steps };
  }

  const groups = findMatchGroups(state.grid);
  if (groups.length === 0 && !freeSwap) {
    /* Invalid swap: bounce back! */
    state.grid[r1][c1] = a;
    state.grid[r2][c2] = b;
    return { valid: false, steps: [{ type: 'invalid', r1, c1, r2, c2, idA: a.id, idB: b.id }] };
  }

  if (!state.endless) state.movesLeft--;
  if (groups.length > 0) {
    runCascades(state, steps, 1, { r: r2, c: c2 }, { r: r1, c: c1 });
  }
  finishTurn(state, steps);
  return { valid: true, steps };
}

/* Cast an unlocked RV32I Command Booster (Levels 0–12) on tile (r, c) */
export function useCommandBooster(state, cmd, r, c, opts = {}) {
  ensureJellyBoard(state);
  if (state.won || state.lost || !inBounds(r, c) || !state.grid[r][c]) {
    return { valid: false, steps: [] };
  }
  if (state.boosterCharges <= 0) return { valid: false, steps: [] };
  state.turnCascadeMax = 0;
  state.turnEffects = 0;

  const steps = [];
  const toClear = new Map();
  const effects = [];
  const cell = state.grid[r][c];

  /* Don't waste paint/upgrade boosters on an unmovable rock */
  if (cell.special === SP_ROCK && (cmd === 'li' || cmd === 'mv' || cmd === 'add' || cmd === 'or' || cmd === 'sub' || cmd === 'lw')) {
    return { valid: false, steps: [] };
  }

  state.boosterCharges--;

  if (cmd === 'li') {
    if (opts && Number.isInteger(opts.color) && opts.color >= 0 && opts.color < state.spec.colors) {
      cell.color = opts.color;
    } else {
      const nbrs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (const [dr, dc] of nbrs) {
        const nb = inBounds(r + dr, c + dc) ? state.grid[r + dr][c + dc] : null;
        if (nb && nb.special !== SP_ROCK && nb.color >= 0) {
          cell.color = nb.color;
          break;
        }
      }
    }
    steps.push({ type: 'transform', r, c, color: cell.color, special: cell.special, cmd });
    runCascades(state, steps, 1, { r, c });
  } else if (cmd === 'mv') {
    /* Copy the neighbour colour that forms a match if possible, else first non-rock neighbour */
    const nbrs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const origColor = cell.color;
    let chosen = origColor;
    let firstValid = -1;
    for (const [dr, dc] of nbrs) {
      const nb = inBounds(r + dr, c + dc) ? state.grid[r + dr][c + dc] : null;
      if (!nb || nb.special === SP_ROCK || nb.color < 0) continue;
      if (firstValid < 0) firstValid = nb.color;
      cell.color = nb.color;
      if (findMatchGroups(state.grid).length > 0) { chosen = nb.color; break; }
    }
    cell.color = chosen !== origColor ? chosen : (firstValid >= 0 ? firstValid : origColor);
    steps.push({ type: 'transform', r, c, color: cell.color, special: cell.special, cmd });
    runCascades(state, steps, 1, { r, c });
  } else if (cmd === 'add') {
    cell.special = SP_HSTRIPE;
    steps.push({ type: 'transform', r, c, color: cell.color, special: cell.special, cmd });
  } else if (cmd === 'or') {
    cell.special = SP_VSTRIPE;
    steps.push({ type: 'transform', r, c, color: cell.color, special: cell.special, cmd });
  } else if (cmd === 'sub') {
    cell.special = SP_BOMB;
    steps.push({ type: 'transform', r, c, color: cell.color, special: cell.special, cmd });
  } else if (cmd === 'lw') {
    cell.special = SP_RAINBOW;
    steps.push({ type: 'transform', r, c, color: cell.color, special: cell.special, cmd });
  } else if (cmd === 'unlock') {
    toClear.set(`${r},${c}`, { r, c });
    effects.push({ type: 'explode', r, c, radius: 0, color: cell.color });
    triggerCellClear(state, toClear, effects);
    resolveClearWithBoardJelly(state, toClear, [], 1, effects, steps);
    runCascades(state, steps, 2);
  } else if (cmd === 'addi') {
    effects.push({ type: 'beam', dir: 'h', r, c, color: cell.color });
    for (let cc = 0; cc < GRID; cc++) toClear.set(`${r},${cc}`, { r, c: cc });
    triggerCellClear(state, toClear, effects);
    resolveClearWithBoardJelly(state, toClear, [], 1, effects, steps);
    runCascades(state, steps, 2);
  } else if (cmd === 'xor') {
    effects.push({ type: 'explode', r, c, radius: 1, color: cell.color });
    toClear.set(`${r},${c}`, { r, c });
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (inBounds(r + dr, c + dc) && state.grid[r + dr][c + dc]?.color === cell.color) {
          toClear.set(`${r + dr},${c + dc}`, { r: r + dr, c: c + dc });
        }
      }
    }
    triggerCellClear(state, toClear, effects);
    resolveClearWithBoardJelly(state, toClear, [], 1, effects, steps);
    runCascades(state, steps, 2);
  } else if (cmd === 'and') {
    effects.push({ type: 'explode', r, c, radius: 1, color: cell.color });
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (inBounds(r + dr, c + dc) && state.jelly[r + dr][c + dc] > 0) {
          state.jelly[r + dr][c + dc] = 0;
          state.grid[r + dr][c + dc].jelly = 0;
        }
      }
    }
    state.jellyLeft = state.jelly.flat().reduce((a, b) => a + b, 0);
    steps.push({ type: 'clear', cascade: 1, callout: 'MASKED!', popped: [], spawns: [], effects, points: 200, score: state.score + 200 });
    state.score += 200;
  } else if (cmd === 'slli') {
    for (const rr of [r, Math.min(GRID - 1, r + 1)]) {
      effects.push({ type: 'beam', dir: 'h', r: rr, c, color: cell.color });
      for (let cc = 0; cc < GRID; cc++) toClear.set(`${rr},${cc}`, { r: rr, c: cc });
    }
    triggerCellClear(state, toClear, effects);
    resolveClearWithBoardJelly(state, toClear, [], 2, effects, steps);
    runCascades(state, steps, 3);
  } else if (cmd === 'srli') {
    for (const cc of [c, Math.min(GRID - 1, c + 1)]) {
      effects.push({ type: 'beam', dir: 'v', r, c: cc, color: cell.color });
      for (let rr = 0; rr < GRID; rr++) toClear.set(`${rr},${cc}`, { r: rr, c: cc });
    }
    triggerCellClear(state, toClear, effects);
    resolveClearWithBoardJelly(state, toClear, [], 2, effects, steps);
    runCascades(state, steps, 3);
  } else {
    /* Fallback: pop cell */
    toClear.set(`${r},${c}`, { r, c });
    triggerCellClear(state, toClear, effects);
    resolveClearWithBoardJelly(state, toClear, [], 1, effects, steps);
    runCascades(state, steps, 2);
  }

  finishTurn(state, steps);
  return { valid: true, steps };
}
