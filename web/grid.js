// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Grid 8x8 — neon square RISC-V bit-op clearing game (closest line first).
// Pure DOM built with createElement/textContent (no innerHTML, strict CSP).
import { SFX_TAP, SFX_OK, SFX_MISMATCH, SFX_POP, SFX_UNLOCK } from './sfx.js?v=20261215.3';

const ROWS = 8, COLS = 8;

// Radio Browser core/vis/vis_core.c RING p_rainbow neon palette across 8 bits (bit 0 .. bit 7)
const NEON_BITS = [
  '#9D00FF', // bit 0 (1)   violet
  '#00A8FF', // bit 1 (2)   electric blue
  '#00FFFF', // bit 2 (4)   cyber cyan
  '#39FF14', // bit 3 (8)   acid green
  '#FFEE00', // bit 4 (16)  laser yellow
  '#FF5500', // bit 5 (32)  plasma orange
  '#FF0055', // bit 6 (64)  neon crimson
  '#FF00CC', // bit 7 (128) hot magenta
];

// Full RV32I bit-op encoder set (id, label, sub, asm, neon colour, applyFn)
const OPS = [
  { id: 'slli', mn: 'slli', sub: '<< 1',  asm: 'slli x5, x5, 1',  col: '#00FFFF', fn: (v) => (v << 1) & 0xFF },
  { id: 'srli', mn: 'srli', sub: '>> 1',  asm: 'srli x5, x5, 1',  col: '#00A8FF', fn: (v) => (v >>> 1) & 0xFF },
  { id: 'xori', mn: 'xori', sub: '^ 1',   asm: 'xori x5, x5, 1',  col: '#39FF14', fn: (v) => (v ^ 1) & 0xFF },
  { id: 'ori',  mn: 'ori',  sub: '| 1',   asm: 'ori x5, x5, 1',   col: '#FFEE00', fn: (v) => (v | 1) & 0xFF },
  { id: 'andi', mn: 'andi -2', sub: 'clear last bit', asm: 'andi x5, x5, -2', col: '#FF5500', fn: (v) => (v & 0xFE) & 0xFF },
  { id: 'not',  mn: 'xori -1', sub: 'not (~x)',       asm: 'xori x5, x5, -1', col: '#FF00CC', fn: (v) => (~v) & 0xFF },
  { id: 'addi', mn: 'addi 1',  sub: '+ 1',            asm: 'addi x5, x5, 1',  col: '#9D00FF', fn: (v) => (v + 1) & 0xFF },
  { id: 'clr',  mn: 'xor 0',   sub: 'clr (x5^x5)',    asm: 'xor x5, x5, x5',  col: '#FF0055', fn: () => 0, isReset: true },
];

// Progressive difficulty: easier encoders removed, bit width grows, combination limit tightens.
const LEVEL_CFG = [
  { bits: 4, max: 15,  ops: ['slli', 'srli', 'xori', 'ori', 'andi', 'not', 'addi', 'clr'], slack: -1, tag: '4-bit · All 8 ops · ∞ limit' },
  { bits: 5, max: 31,  ops: ['slli', 'srli', 'xori', 'ori', 'andi', 'not', 'clr'],         slack: 6,  tag: '5-bit · No addi · +6 slack' },
  { bits: 6, max: 63,  ops: ['slli', 'srli', 'xori', 'ori', 'not', 'clr'],                 slack: 5,  tag: '6-bit · No addi/andi · +5 slack' },
  { bits: 7, max: 127, ops: ['slli', 'srli', 'xori', 'not', 'clr'],                        slack: 4,  tag: '7-bit · No addi/andi/ori · +4 slack' },
  { bits: 8, max: 255, ops: ['slli', 'xori', 'not', 'clr'],                                slack: 3,  tag: '8-bit · slli/xori/not only · +3 slack' },
  { bits: 8, max: 255, ops: ['slli', 'xori', 'clr'],                                       slack: 3,  tag: '8-bit · Pure slli + xori · +3 slack' },
  { bits: 8, max: 255, ops: ['slli', 'xori', 'clr'],                                       slack: 2,  tag: '8-bit · Pure slli + xori · +2 slack' },
  { bits: 8, max: 255, ops: ['slli', 'xori', 'clr'],                                       slack: 1,  tag: '8-bit · Pure slli + xori · +1 slack' },
  { bits: 8, max: 255, ops: ['slli', 'xori', 'clr'],                                       slack: 0,  tag: '8-bit · Pure slli + xori · Exact optimal' },
];

function cfgFor(lv) {
  return LEVEL_CFG[Math.min(lv, LEVEL_CFG.length - 1)];
}

function popcount8(n) {
  let c = 0, x = n & 0xFF;
  while (x) { x &= x - 1; c++; }
  return c;
}

// Minimum {slli 1, xori 1} ops from 0x00 to reach n (1..255).
function minRiscOps(n) {
  const x = n & 0xFF;
  if (x === 0) return 0;
  return (31 - Math.clz32(x)) + popcount8(x);
}

function highestBit(n) {
  const x = n & 0xFF;
  if (!x) return 0;
  return 31 - Math.clz32(x);
}

function xorshift32(seed) {
  let s = (seed >>> 0) || 0xA5A51234;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17; s >>>= 0;
    s ^= s << 5; s >>>= 0;
    return s;
  };
}

const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

export function createGrid({ ex, root, store, persist, sfx }) {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const details = () => !!ex.details_get();

  let active = false, started = false, busy = false;
  let lv = 0, seedBump = 0, hexMode = false;
  let board = [];          // ROWS x COLS of 0..255
  let reg = 0;             // current x5 (0..255)
  let opsUsed = 0;         // ops spent on current tile
  let opLimit = 0;         // 0 = unlimited
  let opTrail = [];        // recent op labels for combo readout
  let linesCleared = 0;    // 0..8
  let totalPops = 0;
  let overheats = 0;
  let won = false;
  let focusCol = -1;       // optional highlighted column on bottom row
  let msgTimer = 0;

  // ---------- DOM ----------
  const hud = h('div', 'ng-hud');
  const bPrev = h('button', 'btn ghost small ng-nav', '‹');
  const bNext = h('button', 'btn ghost small ng-nav', '›');
  const hTitle = h('span', 'ng-title');
  const hStars = h('span', 'ng-stars');
  const hProg = h('span', 'ng-prog mono');
  for (const b of [bPrev, bNext]) b.type = 'button';
  bPrev.setAttribute('aria-label', 'Previous level');
  bNext.setAttribute('aria-label', 'Next level');
  hud.append(bPrev, hTitle, bNext, hStars, hProg);

  const ruleBar = h('div', 'ng-rules mono');
  const ruleTag = h('span', 'ng-ruletag');
  const ruleLeft = h('span', 'ng-left');
  ruleBar.append(ruleTag, ruleLeft);

  const stage = h('div', 'ng-stage');
  const gridEl = h('div', 'ng-grid');
  gridEl.setAttribute('role', 'grid');
  gridEl.setAttribute('aria-label', '8 by 8 neon number grid');
  const cells = [];
  for (let r = 0; r < ROWS; r++) {
    cells[r] = [];
    for (let c = 0; c < COLS; c++) {
      const btn = h('button', 'ng-sq mono');
      btn.type = 'button';
      btn.dataset.r = String(r);
      btn.dataset.c = String(c);
      if (r === ROWS - 1) {
        btn.addEventListener('click', () => {
          if (busy || won || !board[ROWS - 1][c]) return;
          focusCol = focusCol === c ? -1 : c;
          sfx.play(SFX_TAP);
          render();
        });
      }
      cells[r][c] = btn;
      gridEl.append(btn);
    }
  }
  const lineTag = h('div', 'ng-linetag mono', '▲ CLOSEST LINE · Encode any glowing square on the bottom row');
  stage.append(gridEl, lineTag);

  // Live register x5 + op budget + 8 RING neon bit LEDs
  const consoleBox = h('div', 'ng-console');
  const regBar = h('div', 'ng-regbar mono');
  const regVal = h('span', 'ng-regval', 'x5 = 0');
  const regHex = h('span', 'ng-reghex', '0x00');
  const opsPill = h('span', 'ng-opspill', 'OPS 0 / ∞');
  regBar.append(regVal, regHex, opsPill);

  const ledRow = h('div', 'ng-leds');
  const ledEls = [];
  for (let b = 7; b >= 0; b--) {
    const col = h('div', 'ng-ledcol');
    col.style.setProperty('--nc', NEON_BITS[b]);
    const wLab = h('span', 'ng-ledw mono', String(1 << b));
    const led = h('div', 'ng-led mono', '0');
    ledEls[b] = led;
    col.append(wLab, led);
    ledRow.append(col);
  }

  const keypad = h('div', 'ng-keypad');
  const opBtns = {};
  for (const op of OPS) {
    const b = h('button', 'ng-op mono');
    b.type = 'button';
    b.style.setProperty('--nc', op.col);
    b.setAttribute('aria-label', op.asm);
    b.append(h('b', null, op.mn), h('small', null, op.sub));
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); applyOp(op); });
    b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); applyOp(op); } });
    opBtns[op.id] = b;
    keypad.append(b);
  }
  consoleBox.append(regBar, ledRow, keypad);

  const msg = h('p', 'ng-msg mono');
  msg.setAttribute('aria-live', 'polite');

  const ctl = h('div', 'ng-ctl');
  const bNew = h('button', 'btn ghost small', '↻ New Grid');
  const bFmt = h('button', 'btn ghost small', 'Dec');
  const bAdvance = h('button', 'btn small ng-nextlvl', 'Next Level ▸');
  bAdvance.hidden = true;
  for (const b of [bNew, bFmt, bAdvance]) b.type = 'button';
  ctl.append(bNew, bFmt, bAdvance);

  root.replaceChildren(hud, ruleBar, stage, consoleBox, msg, ctl);

  // ---------- helpers ----------
  const fmt = (n) => (hexMode ? '0x' + (n & 0xFF).toString(16).toUpperCase().padStart(2, '0') : String(n & 0xFF));

  function say(text, ms = 0) {
    clearTimeout(msgTimer);
    msg.textContent = text;
    if (ms > 0) msgTimer = setTimeout(() => { msg.textContent = defaultMsg(); }, ms);
  }

  function defaultMsg() {
    if (won) return 'Grid cleared! ' + starText(calcStars()) + ' · Tap Next Level ▸';
    if (focusCol >= 0 && board[ROWS - 1][focusCol]) {
      const v = board[ROWS - 1][focusCol];
      const bitsStr = details() ? ' (' + v.toString(2).padStart(cfgFor(lv).bits, '0') + ')' : '';
      return 'Focus target: ' + fmt(v) + bitsStr + ' · min ' + minRiscOps(v) + ' ops';
    }
    return 'Encode any square on the bottom line with RISC bit ops.';
  }

  function calcStars() {
    if (overheats === 0) return 3;
    if (overheats <= 2) return 2;
    return 1;
  }

  function computeLimit() {
    const cfg = cfgFor(lv);
    if (cfg.slack < 0) return 0; // unlimited
    const row = board[ROWS - 1];
    let worst = 0;
    if (focusCol >= 0 && row[focusCol]) {
      worst = minRiscOps(row[focusCol]);
    } else {
      for (let c = 0; c < COLS; c++) if (row[c]) worst = Math.max(worst, minRiscOps(row[c]));
    }
    return worst ? worst + cfg.slack : 0;
  }

  function generateBoard(levelIdx) {
    const cfg = cfgFor(levelIdx);
    const rng = xorshift32((levelIdx + 1) * 2654435761 ^ (seedBump * 1597334677) ^ 0x51A7BEEF);
    // Build a scrambled pool of 64 numbers in 1..cfg.max, making sure numbers are well-varied
    const pool = [];
    for (let i = 0; i < ROWS * COLS; i++) {
      // Bias higher levels slightly toward richer bit patterns while keeping full 1..cfg.max coverage
      let v = (rng() % cfg.max) + 1;
      if (cfg.bits >= 7 && (i % 3 !== 0) && v < 16) v = ((rng() % (cfg.max - 15)) + 16);
      pool.push(v);
    }
    // Fisher-Yates scramble
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rng() % (i + 1);
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    board = [];
    for (let r = 0; r < ROWS; r++) {
      board[r] = pool.slice(r * COLS, (r + 1) * COLS);
    }
  }

  function startLevel(levelIdx, bump = false) {
    if (bump) seedBump++;
    lv = Math.max(0, levelIdx);
    busy = false; won = false; reg = 0; opsUsed = 0; opTrail = [];
    linesCleared = 0; totalPops = 0; overheats = 0; focusCol = -1;
    generateBoard(lv);
    opLimit = computeLimit();
    bAdvance.hidden = true;
    say(defaultMsg());
    render();
  }

  function burstSquare(el, color) {
    if (reduced() || !el) return;
    const rr = root.getBoundingClientRect(), r = el.getBoundingClientRect();
    const cx = r.left - rr.left + r.width / 2, cy = r.top - rr.top + r.height / 2;
    for (let i = 0; i < 8; i++) {
      const p = h('i', 'ng-spark');
      p.style.background = color;
      p.style.boxShadow = '0 0 8px ' + color;
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      root.append(p);
      const ang = (i / 8) * Math.PI * 2 + 0.25, dist = 18 + (i % 3) * 10;
      p.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: 'translate(' + Math.cos(ang) * dist + 'px,' + Math.sin(ang) * dist + 'px) scale(.2)', opacity: 0 },
      ], { duration: 420, easing: 'ease-out', fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove());
    }
  }

  function remainingCount() {
    let n = 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (board[r][c]) n++;
    return n;
  }

  async function applyOp(op) {
    if (!active || busy || won) return;
    const cfg = cfgFor(lv);
    if (!cfg.ops.includes(op.id)) return;

    if (op.isReset) {
      reg = 0; opsUsed = 0; opTrail = [];
      sfx.play(SFX_TAP);
      render();
      return;
    }

    reg = op.fn(reg);
    opsUsed++;
    opTrail.push(op.asm);
    if (opTrail.length > 10) opTrail.shift();
    sfx.play(SFX_TAP);

    // Check closest line (bottom row, ROWS - 1) for matches!
    const bottom = board[ROWS - 1];
    const hits = [];
    if (reg > 0) {
      for (let c = 0; c < COLS; c++) {
        if (bottom[c] === reg) hits.push(c);
      }
    }

    if (hits.length > 0) {
      busy = true;
      const matchedVal = reg;
      const trailStr = opTrail.join(' → ');
      const col = NEON_BITS[highestBit(matchedVal)];
      sfx.play(SFX_POP);
      for (const c of hits) {
        const el = cells[ROWS - 1][c];
        el.classList.add('pop');
        burstSquare(el, col);
      }
      render();
      await sleep(reduced() ? 80 : 230);
      for (const c of hits) {
        board[ROWS - 1][c] = 0;
        cells[ROWS - 1][c].classList.remove('pop');
        if (focusCol === c) focusCol = -1;
      }
      totalPops += hits.length;
      reg = 0; opsUsed = 0; opTrail = [];
      say((hits.length > 1 ? '💥 ' + hits.length + '× ' : '💥 ') + fmt(matchedVal) + ' cleared · ' + trailStr, 2600);

      // Check if entire bottom line is cleared -> explode line & drop everything down!
      const lineEmpty = bottom.every((v) => v === 0);
      if (lineEmpty) {
        linesCleared++;
        sfx.play(SFX_OK);
        gridEl.classList.add('line-boom');
        await sleep(reduced() ? 80 : 260);
        gridEl.classList.remove('line-boom');

        // Shift rows down by 1; top row becomes empty
        for (let r = ROWS - 1; r > 0; r--) board[r] = board[r - 1].slice();
        board[0] = new Array(COLS).fill(0);

        render();
        if (!reduced()) {
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              if (board[r][c]) {
                cells[r][c].animate([
                  { transform: 'translateY(-115%)' },
                  { transform: 'translateY(0)' },
                ], { duration: 260, easing: 'cubic-bezier(.2,.85,.35,1)' });
              }
            }
          }
        }

        if (linesCleared >= ROWS || remainingCount() === 0) {
          won = true;
          const stars = calcStars();
          const st = store();
          st.stars[lv] = Math.max(st.stars[lv] | 0, stars);
          if (lv + 1 > (st.level | 0)) st.level = lv + 1;
          st.clears = (st.clears | 0) + 1;
          persist();
          sfx.play(SFX_UNLOCK);
          bAdvance.hidden = false;
          say('🎉 Grid cleared! ' + starText(stars) + ' · Tap Next Level ▸');
        } else {
          say('⚡ Line ' + linesCleared + '/8 exploded! Next line dropped down.', 2200);
        }
      }

      opLimit = computeLimit();
      busy = false;
      render();
      return;
    }

    // No match yet: check combination limit overheat
    if (opLimit > 0 && opsUsed >= opLimit) {
      overheats++;
      sfx.play(SFX_MISMATCH);
      consoleBox.classList.add('overheat');
      say('🔥 Op limit (' + opLimit + ') reached — x5 reset to 0!', 2200);
      reg = 0; opsUsed = 0; opTrail = [];
      render();
      setTimeout(() => consoleBox.classList.remove('overheat'), 320);
      return;
    }

    render();
  }

  function render() {
    if (!started) return;
    const cfg = cfgFor(lv);
    const st = store();
    hTitle.textContent = 'Grid Lv ' + (lv + 1);
    hStars.textContent = starText(st.stars[lv] | 0);
    hProg.textContent = 'Lines ' + linesCleared + '/8';
    bPrev.disabled = lv === 0 || busy;
    bNext.disabled = lv >= (st.level | 0) || busy;

    ruleTag.textContent = cfg.tag;
    ruleLeft.textContent = remainingCount() + ' left';

    // Render 8x8 neon square grid
    for (let r = 0; r < ROWS; r++) {
      const isBottom = r === ROWS - 1;
      for (let c = 0; c < COLS; c++) {
        const el = cells[r][c];
        const v = board[r][c];
        el.classList.toggle('closest', isBottom);
        el.classList.toggle('empty', v === 0);
        el.classList.toggle('focus', isBottom && focusCol === c && v !== 0);
        el.classList.toggle('match', isBottom && v !== 0 && v === reg);
        if (v === 0) {
          el.textContent = '';
          el.style.removeProperty('--nc');
          el.disabled = true;
        } else {
          const nc = NEON_BITS[highestBit(v)];
          el.style.setProperty('--nc', nc);
          el.textContent = fmt(v);
          el.classList.toggle('long', el.textContent.length >= 3);
          el.disabled = !isBottom;
          el.setAttribute('aria-label', 'Row ' + (r + 1) + ' col ' + (c + 1) + ', value ' + v + (isBottom ? ', active closest line' : ''));
        }
      }
    }

    // Render x5 register + op budget + 8 RING neon LEDs
    regVal.textContent = 'x5 = ' + reg;
    regHex.textContent = '0x' + reg.toString(16).toUpperCase().padStart(2, '0');
    const limTxt = opLimit > 0 ? String(opLimit) : '∞';
    opsPill.textContent = 'OPS ' + opsUsed + ' / ' + limTxt;
    opsPill.classList.toggle('warn', opLimit > 0 && opsUsed >= opLimit - 2);

    for (let b = 7; b >= 0; b--) {
      const on = ((reg >> b) & 1) === 1;
      const used = b < cfg.bits;
      ledEls[b].textContent = on ? '1' : '0';
      ledEls[b].classList.toggle('on', on);
      ledEls[b].parentElement.classList.toggle('dim', !used && !on);
    }

    // Render RISC keypad (locked/removed ops shown dimmed with 🔒)
    for (const op of OPS) {
      const btn = opBtns[op.id];
      const allowed = cfg.ops.includes(op.id);
      btn.disabled = !allowed || won;
      btn.classList.toggle('locked', !allowed);
      btn.querySelector('small').textContent = allowed ? op.sub : '🔒 locked';
    }

    bFmt.textContent = hexMode ? 'Hex' : 'Dec';
  }

  // ---------- controls ----------
  bPrev.addEventListener('click', () => { if (!busy && lv > 0) { sfx.play(SFX_TAP); startLevel(lv - 1); } });
  bNext.addEventListener('click', () => { if (!busy && lv < (store().level | 0)) { sfx.play(SFX_TAP); startLevel(lv + 1); } });
  bNew.addEventListener('click', () => { if (!busy) { sfx.play(SFX_TAP); startLevel(lv, true); } });
  bFmt.addEventListener('click', () => { hexMode = !hexMode; sfx.play(SFX_TAP); render(); });
  bAdvance.addEventListener('click', () => { sfx.play(SFX_TAP); startLevel(lv + 1); });

  return {
    show() {
      active = true;
      if (!started) {
        started = true;
        startLevel(store().level | 0);
      } else {
        render();
      }
      sfx.play(SFX_TAP);
    },
    hide() { active = false; clearTimeout(msgTimer); },
    restyle() { if (active) render(); },
    resize() {},
  };
}
