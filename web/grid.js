// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Grid 8x8 — thin ES6 view over core/mini_grid.c (flat C99 + BFS solvability proof).
// Pure DOM built with createElement/textContent (no innerHTML, strict CSP).
import { SFX_TAP, SFX_OK, SFX_POP, SFX_UNLOCK } from './sfx.js?v=20261215.23';
import { addRobotCalm, recordMastery } from './hub_economy.js?v=20261217.118';

const ROWS = 8, COLS = 8;
const MGOP_SLLI = 1, MGOP_SRLI = 2, MGOP_XORI = 4, MGOP_ORI = 8, MGOP_ANDI = 16, MGOP_NOT = 32, MGOP_ADDI = 64, MGOP_CLR = 128;

// Radio Browser core/vis/vis_core.c RING p_rainbow neon palette across bits 0..7
const NEON_BITS = ['#9D00FF', '#00A8FF', '#00FFFF', '#39FF14', '#FFEE00', '#FF5500', '#FF0055', '#FF00CC'];

// Honest RV32I labels: real mnemonic as main label, nickname underneath
const OPS = [
  { bit: MGOP_SLLI, mn: 'slli 1',  sub: 'shift left',     asm: 'slli x5, x5, 1',  col: '#00FFFF' },
  { bit: MGOP_SRLI, mn: 'srli 1',  sub: 'shift right',    asm: 'srli x5, x5, 1',  col: '#00A8FF' },
  { bit: MGOP_XORI, mn: 'xori 1',  sub: 'flip bit 0',     asm: 'xori x5, x5, 1',  col: '#39FF14' },
  { bit: MGOP_ORI,  mn: 'ori 1',   sub: 'set bit 0',      asm: 'ori x5, x5, 1',   col: '#FFEE00' },
  { bit: MGOP_ANDI, mn: 'andi -2', sub: 'clear last bit', asm: 'andi x5, x5, -2', col: '#FF5500' },
  { bit: MGOP_NOT,  mn: 'xori -1', sub: 'not (~x5)',      asm: 'xori x5, x5, -1', col: '#FF00CC' },
  { bit: MGOP_ADDI, mn: 'addi 1',  sub: '+ 1',            asm: 'addi x5, x5, 1',  col: '#9D00FF' },
  { bit: MGOP_CLR,  mn: 'xor 0',   sub: 'clr (x5^x5)',    asm: 'xor x5, x5, x5',  col: '#FF0055' },
];

const LEVEL_TAGS = [
  '4-bit · xori 1 + slli',
  '5-bit · ori 1 + slli',
  '6-bit · xori 1 + slli + not',
  '6-bit · not + slli (sandwich)',
  '8-bit · xori 1 + slli + not',
  '8-bit · not + slli (sandwich)',
  '8-bit · not + srli (top-in)',
];

const highestBit = (n) => ((n & 0xFF) ? (31 - Math.clz32(n & 0xFF)) : 0);
const addStressRelief = (pts) => {
  addRobotCalm(pts, 'in_grid');
  recordMastery('memory_ptrs', Math.max(6, Math.round(pts)), { gameId: 'in_grid', subskill: 'grid_8x8_addr', clear: true });
};
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

export function createGrid({ ex, root, store, persist, sfx, lockin }) {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const details = () => !!ex.details_get();

  let active = false, started = false, busy = false;
  let lv = 0, seedBump = 0, hexMode = false, focusCol = -1, hintOn = false;
  let codeLog = [], msgTimer = 0;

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

  const clkWrap = h('div', 'ng-clk mono');
  const clkLabel = h('span', 'ng-clk-lbl', 'CLK 0/32');
  const clkTrack = h('div', 'ng-clk-track');
  const clkFill = h('div', 'ng-clk-fill');
  clkTrack.append(clkFill);
  clkWrap.append(clkLabel, clkTrack);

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
      if (r === ROWS - 1) {
        btn.addEventListener('click', () => {
          if (busy || ex.grid_won() || !ex.grid_cell(56 + c)) return;
          focusCol = focusCol === c ? -1 : c;
          sfx.play(SFX_TAP);
          render();
        });
      }
      cells[r][c] = btn;
      gridEl.append(btn);
    }
  }
  const lineTag = h('div', 'ng-linetag mono', '▲ CLOSEST LINE · Tap to focus or encode bottom row');
  stage.append(gridEl, lineTag);

  const consoleBox = h('div', 'ng-console');
  const regBar = h('div', 'ng-regbar mono');
  const regVal = h('span', 'ng-regval', 'x5 = 0');
  const regHex = h('span', 'ng-reghex', '0x00');
  const opsPill = h('span', 'ng-opspill', '0 ops');
  regBar.append(regVal, regHex, opsPill);

  const codeStrip = h('div', 'bcol-code mono');

  const ledRow = h('div', 'ng-leds');
  const ledEls = [];
  for (let b = 7; b >= 0; b--) {
    const col = h('div', 'ng-ledcol');
    col.style.setProperty('--nc', NEON_BITS[b]);
    const wLab = h('span', 'ng-ledw mono', String(1 << b));
    const led = h('div', 'ng-led');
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
    b.addEventListener('click', () => applyOp(op));
    opBtns[op.bit] = b;
    keypad.append(b);
  }
  const bHint = h('button', 'ng-op hint mono');
  bHint.type = 'button';
  bHint.style.setProperty('--nc', '#FFEE00');
  bHint.append(h('b', null, '💡 Hint'), h('small', null, 'next op'));
  bHint.addEventListener('click', () => {
    if (busy || ex.grid_won()) return;
    hintOn = !hintOn;
    sfx.play(SFX_TAP);
    render();
  });
  keypad.append(bHint);
  consoleBox.append(regBar, codeStrip, ledRow, keypad);

  const msg = h('p', 'ng-msg mono');
  msg.setAttribute('aria-live', 'polite');

  const ctl = h('div', 'ng-ctl');
  const bNew = h('button', 'btn ghost small', '↻ New Grid');
  const bFmt = h('button', 'btn ghost small', 'Dec');
  const bAdvance = h('button', 'btn small ng-nextlvl', 'Next Level ▸');
  bAdvance.hidden = true;
  for (const b of [bNew, bFmt, bAdvance]) b.type = 'button';
  ctl.append(bNew, bFmt, bAdvance);

  root.replaceChildren(hud, ruleBar, clkWrap, stage, consoleBox, msg, ctl);

  // ---------- helpers ----------
  const fmt = (n) => (hexMode ? '0x' + (n & 0xFF).toString(16).toUpperCase().padStart(2, '0') : String(n & 0xFF));

  function activeTarget() {
    if (focusCol >= 0) {
      const v = ex.grid_cell(56 + focusCol);
      if (v) return v;
    }
    for (let c = 0; c < COLS; c++) {
      const v = ex.grid_cell(56 + c);
      if (v) return v;
    }
    return 0;
  }

  function renderCodeStrip() {
    codeStrip.replaceChildren();
    if (!codeLog.length) {
      codeStrip.append(h('span', 'bcol-empty', 'Executed RV32I instructions appear here'));
      return;
    }
    for (const ln of codeLog) codeStrip.append(h('span', 'bcol-chip', ln));
    codeStrip.scrollLeft = codeStrip.scrollWidth;
  }

  function say(text, ms = 0) {
    clearTimeout(msgTimer);
    msg.textContent = text;
    if (ms > 0) msgTimer = setTimeout(() => { msg.textContent = defaultMsg(); }, ms);
  }

  function defaultMsg() {
    if (ex.grid_won()) return 'Grid cleared! ' + starText(calcStars()) + ' · Tap Next Level ▸';
    const tgt = activeTarget();
    if (tgt) {
      const p = ex.grid_par(tgt);
      const bitsStr = details() ? ' (' + tgt.toString(2).padStart(ex.grid_bits(), '0') + ')' : '';
      return 'Target ' + fmt(tgt) + bitsStr + ' · par ' + p + ' ops';
    }
    return 'Encode any square on the bottom line with RV32I bit ops.';
  }

  function calcStars() {
    const tot = ex.grid_total_clears() || 1, hits = ex.grid_par_hits();
    const ratio = hits / tot;
    if (ratio >= 0.75) return 3;
    if (ratio >= 0.4) return 2;
    return 1;
  }

  function startLevel(levelIdx, bump = false) {
    if (bump) seedBump++;
    lv = Math.max(0, levelIdx);
    busy = false; focusCol = -1; hintOn = false; codeLog = [];
    const seed = (((lv + 1) * 2654435761) ^ (seedBump * 1597334677) ^ 0x51A7BEEF) >>> 0;
    ex.grid_start(lv, seed || 1);
    bAdvance.hidden = true;
    renderCodeStrip();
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
      p.style.left = cx + 'px'; p.style.top = cy + 'px';
      root.append(p);
      const ang = (i / 8) * Math.PI * 2 + 0.25, dist = 18 + (i % 3) * 10;
      p.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: 'translate(' + Math.cos(ang) * dist + 'px,' + Math.sin(ang) * dist + 'px) scale(.2)', opacity: 0 },
      ], { duration: 420, easing: 'ease-out', fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove());
    }
  }

  function handleClockFlags(res) {
    if (res & 0x800) {
      say('Board full — top rows cleared, keep going! No penalty.', 2400);
      return;
    }
    if (res & 0x400) {
      const dr = ex.grid_last_drop_row();
      say('⏱ Clock tick: new row dropped down! Encode closer to par to keep up.', 1800);
      if (!reduced() && dr >= 0 && dr < ROWS) {
        render();
        for (let c = 0; c < COLS; c++) {
          if (ex.grid_cell(dr * COLS + c)) {
            cells[dr][c].animate(
              [{ transform: 'translateY(-180%)', opacity: 0.4 }, { transform: 'translateY(0)', opacity: 1 }],
              { duration: 260, easing: 'cubic-bezier(.2,.85,.35,1)' }
            );
          }
        }
      }
    }
  }

  async function applyOp(op) {
    if (!active || busy || ex.grid_won()) return;
    if (!(ex.grid_ops() & op.bit)) return;

    if (op.bit === MGOP_CLR) {
      const cres = ex.grid_step(MGOP_CLR);
      codeLog = [op.asm];
      renderCodeStrip();
      sfx.play(SFX_TAP);
      handleClockFlags(cres);
      render();
      return;
    }

    // Snapshot matched value & row before C mutates/drops
    const prevVals = [];
    for (let c = 0; c < COLS; c++) prevVals[c] = ex.grid_cell(56 + c);
    codeLog.push(op.asm);
    if (codeLog.length > 16) codeLog.shift();
    renderCodeStrip();
    sfx.play(SFX_TAP);

    const res = ex.grid_step(op.bit);
    const hitCols = res & 0xFF;
    const lineBoom = (res & 0x100) !== 0;
    const justWon = (res & 0x200) !== 0;

    if (hitCols) {
      busy = true;
      let hitVal = 0, hitCount = 0;
      for (let c = 0; c < COLS; c++) {
        if ((hitCols >> c) & 1) {
          hitVal = prevVals[c]; hitCount++;
          const el = cells[ROWS - 1][c];
          el.classList.add('pop');
          burstSquare(el, NEON_BITS[highestBit(hitVal)]);
          if (focusCol === c) focusCol = -1;
        }
      }
      if (lockin) lockin.trigger(hitVal, codeLog.length, { squashEl: consoleBox, regEl: ledRow, bitEls: ledEls, codeEl: codeStrip });
      else { sfx.play(SFX_POP); addStressRelief(20); }
      await sleep(reduced() ? 60 : 210);
      for (let c = 0; c < COLS; c++) cells[ROWS - 1][c].classList.remove('pop');
      hintOn = false;
      say((hitCount > 1 ? '💥 ' + hitCount + '× ' : '💥 ') + fmt(hitVal) + ' cleared', 2200);
      codeLog = [];
      renderCodeStrip();

      if (lineBoom) {
        sfx.play(SFX_OK);
        gridEl.classList.add('line-boom');
        await sleep(reduced() ? 60 : 220);
        gridEl.classList.remove('line-boom');
        render();
        if (!reduced()) {
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              if (ex.grid_cell(r * COLS + c)) {
                cells[r][c].animate([{ transform: 'translateY(-115%)' }, { transform: 'translateY(0)' }], { duration: 240, easing: 'cubic-bezier(.2,.85,.35,1)' });
              }
            }
          }
        }
        if (justWon) {
          const stars = calcStars(), st = store();
          st.stars[lv] = Math.max(st.stars[lv] | 0, stars);
          if (lv + 1 > (st.level | 0)) st.level = lv + 1;
          st.clears = (st.clears | 0) + 1;
          persist();
          sfx.play(SFX_UNLOCK);
          bAdvance.hidden = false;
          say('🎉 Grid cleared! ' + starText(stars) + ' · Tap Next Level ▸');
        } else {
          say('⚡ Line ' + ex.grid_lines() + '/8 cleared! Next line dropped down.', 2000);
        }
      }
      busy = false;
    }
    handleClockFlags(res);
    render();
  }

  function render() {
    if (!started) return;
    const st = store(), bits = ex.grid_bits(), ops = ex.grid_ops(), reg = ex.grid_reg(), won = !!ex.grid_won();
    hTitle.textContent = 'Grid Lv ' + (lv + 1);
    hStars.textContent = starText(st.stars[lv] | 0);
    hProg.textContent = 'Lines ' + ex.grid_lines() + '/8';
    bPrev.disabled = lv === 0 || busy;
    bNext.disabled = lv >= (st.level | 0) || busy;

    ruleTag.textContent = LEVEL_TAGS[Math.min(lv, LEVEL_TAGS.length - 1)];
    ruleLeft.textContent = ex.grid_remaining() + ' blocks';
    const clk = ex.grid_clock(), dp = Math.max(1, ex.grid_drop_period());
    const pct = Math.min(100, Math.round((clk / dp) * 100));
    clkLabel.textContent = 'CLK ' + clk + '/' + dp + ' (drop in ' + Math.max(0, dp - clk) + ' ops)';
    clkFill.style.width = pct + '%';
    clkWrap.classList.toggle('warn', pct >= 75);

    for (let r = 0; r < ROWS; r++) {
      const isBottom = r === ROWS - 1;
      for (let c = 0; c < COLS; c++) {
        const el = cells[r][c], v = ex.grid_cell(r * COLS + c);
        el.classList.toggle('closest', isBottom);
        el.classList.toggle('empty', v === 0);
        el.classList.toggle('focus', isBottom && focusCol === c && v !== 0);
        if (v === 0) {
          el.textContent = ''; el.style.removeProperty('--nc'); el.disabled = true;
        } else {
          el.style.setProperty('--nc', NEON_BITS[highestBit(v)]);
          el.textContent = fmt(v);
          el.classList.toggle('long', el.textContent.length >= 3);
          el.disabled = !isBottom;
          el.setAttribute('aria-label', 'Row ' + (r + 1) + ' col ' + (c + 1) + ', value ' + v + (isBottom ? ', active closest line' : ''));
        }
      }
    }

    const tgt = activeTarget();
    const par = tgt ? ex.grid_par(tgt) : 0;
    const hintOp = (hintOn && tgt && !won) ? ex.grid_hint_op(tgt) : 0;
    regVal.textContent = 'x5 = ' + reg;
    regHex.textContent = '0x' + reg.toString(16).toUpperCase().padStart(2, '0');
    opsPill.textContent = ex.grid_ops_used() + (par ? (' / par ' + par) : ' ops');

    for (let b = 7; b >= 0; b--) {
      const on = ((reg >> b) & 1) === 1;
      ledEls[b].classList.toggle('on', on);
      ledEls[b].setAttribute('aria-label', (1 << b) + (on ? ' on' : ' off'));
      ledEls[b].parentElement.classList.toggle('lit', on);
      ledEls[b].parentElement.classList.toggle('dim', b >= bits);
    }

    // Show allowed buttons only (per BFS ladder spec)
    for (const op of OPS) {
      const btn = opBtns[op.bit];
      const allowed = (ops & op.bit) !== 0;
      btn.hidden = !allowed;
      btn.disabled = !allowed || won;
      btn.classList.toggle('hint-op', hintOp === op.bit);
    }
    bHint.classList.toggle('on', hintOn);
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
      if (!started) { started = true; startLevel(store().level | 0); }
      else render();
      sfx.play(SFX_TAP);
    },
    hide() { active = false; clearTimeout(msgTimer); },
    restyle() { if (active) render(); },
    resize() {},
  };
}
