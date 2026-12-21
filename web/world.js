// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Procedural repair robot, Mario-style Overworld chapter map, and Soft-theme platformer register shelf (#9).
// Procedural canvas/DOM only; zero external images or innerHTML; respects prefers-reduced-motion.

import { PASTELS } from './palette.js?v=20261215.23';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const AREAS = [
  { ch: 1,  code: 'GATES', name: 'Logic Gates', x: 0.11, y: 0.84 },
  { ch: 2,  code: 'REG',   name: 'Registers',   x: 0.32, y: 0.78 },
  { ch: 3,  code: 'PC',    name: 'Branches',    x: 0.56, y: 0.74 },
  { ch: 4,  code: 'DEC',   name: 'Decoder',     x: 0.80, y: 0.72 },
  { ch: 5,  code: 'ALU',   name: 'ALU & Bits',  x: 0.86, y: 0.50 },
  { ch: 6,  code: 'RAM',   name: 'Memory',      x: 0.64, y: 0.44 },
  { ch: 7,  code: 'SIMD',  name: 'Vectors',     x: 0.40, y: 0.46 },
  { ch: 8,  code: 'CACHE', name: 'Cache',       x: 0.18, y: 0.38 },
  { ch: 9,  code: 'IRQ',   name: 'Interrupts',  x: 0.36, y: 0.18 },
  { ch: 10, code: 'BOOT',  name: 'Final Boot',  x: 0.72, y: 0.16 },
];

// Reusable cute procedural repair robot (pastel rounded body, blinking eyes, waving arm, antenna).
export function drawRobot(c, x, y, s = 1, pose = 'idle', t = 0) {
  const rm = reducedMotion();
  const bob = rm ? 0 : Math.sin(t * 4) * 2 * s;
  const squishX = pose === 'squish' && !rm ? 1.18 : 1;
  const squishY = pose === 'squish' && !rm ? 0.84 : 1;
  c.save();
  c.translate(x, y + bob);
  c.scale(s * squishX, s * squishY);

  // shadow
  c.fillStyle = 'rgba(46,52,64,0.14)';
  c.beginPath(); c.ellipse(0, 18, 13, 4, 0, 0, Math.PI * 2); c.fill();

  // feet
  const stride = pose === 'walk' && !rm ? Math.sin(t * 14) * 4 : 0;
  c.fillStyle = '#4A5568';
  c.beginPath(); c.roundRect(-9, 10 + stride * 0.4, 7, 7, 3); c.fill();
  c.beginPath(); c.roundRect(2, 10 - stride * 0.4, 7, 7, 3); c.fill();

  // antenna
  c.strokeStyle = '#6B7280'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, -13); c.lineTo(0, -21); c.stroke();
  c.fillStyle = pose === 'happy' ? '#FFD84D' : '#FF8FA3';
  c.beginPath(); c.arc(0, -22, 3.5, 0, Math.PI * 2); c.fill();

  // body
  c.fillStyle = '#FFFFFF';
  c.strokeStyle = '#2E3440'; c.lineWidth = 2;
  c.beginPath(); c.roundRect(-13, -13, 26, 24, 9); c.fill(); c.stroke();

  // pastel chest stripe
  c.fillStyle = '#BFE0FF';
  c.beginPath(); c.roundRect(-9, 2, 18, 6, 3); c.fill();

  // visor
  c.fillStyle = '#2E3440';
  c.beginPath(); c.roundRect(-9, -9, 18, 9, 4); c.fill();

  // eyes (blink occasionally unless reduced motion)
  const blink = !rm && (Math.floor(t * 2) % 9 === 0) && ((t * 2) % 1 < 0.14);
  c.fillStyle = pose === 'happy' ? '#7CE8A8' : '#7EE8FA';
  if (blink) {
    c.fillRect(-6, -5, 4, 1.5); c.fillRect(2, -5, 4, 1.5);
  } else {
    c.beginPath(); c.arc(-4, -4.5, 2.1, 0, Math.PI * 2); c.arc(4, -4.5, 2.1, 0, Math.PI * 2); c.fill();
  }

  // waving / carrying arm
  c.strokeStyle = '#2E3440'; c.lineWidth = 2.4; c.lineCap = 'round';
  const wave = pose === 'wave' && !rm ? Math.sin(t * 10) * 0.6 : pose === 'happy' && !rm ? -0.8 : 0.25;
  c.beginPath(); c.moveTo(13, -2); c.lineTo(19, -5 + Math.sin(wave) * 7); c.stroke();
  c.beginPath(); c.moveTo(-13, -2); c.lineTo(-18, 4); c.stroke();

  c.restore();
}

// ---------- Mario-style Overworld Chapter Map ----------
export function createWorld({ ex, root, onSelectChapter, onSelectBoot, look }) {
  const wrap = h('div', 'world-wrap');
  const head = h('div', 'cardhead');
  head.append(h('h2', null, 'Circuit Overworld'), h('span', 'dim small', 'Tap any unlocked part to repair it'));
  const stage = h('div', 'world-stage');
  const canvas = h('canvas', 'world-canvas'); canvas.setAttribute('aria-hidden', 'true');
  const pins = h('div', 'world-pins');
  stage.append(canvas, pins);
  const foot = h('div', 'world-foot');
  const bootBtn = h('button', 'btn ghost small', '0 · Boot camp (tutorial)');
  bootBtn.type = 'button';
  bootBtn.addEventListener('click', () => onSelectBoot());
  const progress = h('span', 'dim small mono');
  const rfLink = h('a', 'btn ghost small', '⚡ Refresh (DRAM)');
  rfLink.href = 'refresh.html?v=20261215.23';
  foot.append(bootBtn, rfLink, progress);
  wrap.append(head, stage, foot);
  root.replaceChildren(wrap);

  const ctx = canvas.getContext('2d');
  let active = false, raf = 0, W = 340, H = 290, dpr = 1;
  const pinEls = [];

  for (let i = 0; i < AREAS.length; i++) {
    const a = AREAS[i];
    const b = h('button', 'wpin');
    b.type = 'button';
    b.dataset.area = String(i);
    b.append(h('span', 'wcode mono', a.code), h('span', 'wstars mono', ''));
    b.setAttribute('aria-label', 'Chapter ' + a.ch + ': ' + a.name);
    b.addEventListener('click', () => {
      ex.world_select(i);
      onSelectChapter(a.ch);
    });
    pins.append(b);
    pinEls.push(b);
  }

  function chapterStats(ch) {
    let total = 0, solved = 0;
    for (let p = 0; p < ex.puzzle_count(); p++) {
      if (ex.puzzle_chapter(p) === ch) {
        total++;
        if (ex.stars_get(p) & 1) solved++;
      }
    }
    return { total, solved, fixed: total > 0 && solved === total };
  }

  function resize() {
    const r = stage.getBoundingClientRect();
    if (!r.width) return;
    W = Math.round(r.width); H = 290;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + 'px';
    AREAS.forEach((a, i) => {
      pinEls[i].style.left = Math.round(a.x * 100) + '%';
      pinEls[i].style.top = Math.round(a.y * 100) + '%';
    });
  }

  function syncPins() {
    const cur = ex.world_area();
    const unlocked = ex.world_unlocked();
    let totalSolved = 0, totalPuz = 0;
    AREAS.forEach((a, i) => {
      const st = chapterStats(a.ch);
      totalSolved += st.solved; totalPuz += st.total;
      const isOpen = i < unlocked || st.solved > 0;
      const el = pinEls[i];
      el.classList.toggle('cur', i === cur);
      el.classList.toggle('fixed', st.fixed);
      el.classList.toggle('locked', !isOpen);
      el.querySelector('.wstars').textContent = st.fixed ? '★' : (st.solved + '/' + st.total);
    });
    progress.textContent = totalSolved + '/' + totalPuz + ' repaired';
  }

  function draw(now) {
    const t = now / 1000;
    const L = look();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // pastel sky & rolling hills (Soft) or dark circuit board (Focus/Neon)
    if (L === 0) {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#EBF6FF'); sky.addColorStop(0.65, '#FFF8EF'); sky.addColorStop(1, '#E6F7E8');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      // soft hills
      ctx.fillStyle = '#D9F2DF';
      ctx.beginPath(); ctx.moveTo(0, H); ctx.quadraticCurveTo(W * 0.25, H * 0.55, W * 0.55, H * 0.72);
      ctx.quadraticCurveTo(W * 0.85, H * 0.88, W, H * 0.62); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#CBEAD3';
      ctx.beginPath(); ctx.moveTo(0, H); ctx.quadraticCurveTo(W * 0.3, H * 0.78, W * 0.7, H * 0.85);
      ctx.quadraticCurveTo(W * 0.9, H * 0.9, W, H * 0.78); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      // clouds
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const drift = reducedMotion() ? 0 : (t * 6) % (W + 80);
      for (let k = 0; k < 2; k++) {
        const cx = ((k * 180 + drift) % (W + 80)) - 40, cy = 32 + k * 28;
        ctx.beginPath(); ctx.arc(cx, cy, 14, 0, 7); ctx.arc(cx + 14, cy - 4, 16, 0, 7); ctx.arc(cx + 28, cy, 12, 0, 7); ctx.fill();
      }
    } else {
      ctx.fillStyle = L === 1 ? '#141822' : '#05060B';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = L === 1 ? 'rgba(136,146,165,0.12)' : 'rgba(0,255,245,0.12)';
      ctx.lineWidth = 1;
      for (let gx = 20; gx < W; gx += 28) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      for (let gy = 20; gy < H; gy += 28) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
    }

    // winding path connecting the 9 areas
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    AREAS.forEach((a, i) => {
      const px = a.x * W, py = a.y * H;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = L === 0 ? '#E3D4BC' : (L === 1 ? '#2A3346' : 'rgba(0,255,245,0.35)');
    ctx.lineWidth = 10; ctx.stroke();
    ctx.strokeStyle = L === 0 ? '#FFFDF8' : (L === 1 ? '#4E5B74' : '#00FFF5');
    ctx.lineWidth = 3; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();

    // robot waving next to current area
    const cur = AREAS[ex.world_area()] || AREAS[0];
    drawRobot(ctx, cur.x * W + 24, cur.y * H - 14, 0.85, 'wave', t);
  }

  function frame(now) {
    raf = 0;
    if (!active) return;
    draw(now);
    if (!reducedMotion()) raf = requestAnimationFrame(frame);
  }

  return {
    show() {
      active = true; resize(); syncPins();
      if (!raf) raf = requestAnimationFrame(frame);
    },
    hide() {
      active = false; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    refresh() { if (active) { syncPins(); draw(performance.now()); } },
    resize() { if (active) { resize(); draw(performance.now()); } },
  };
}

// ---------- Soft-theme Platformer Stage (sits above registers in Soft theme) ----------
export function createPlatformer(canvas, look) {
  const ctx = canvas.getContext('2d');
  let W = 320, H = 64, dpr = 1, raf = 0;
  let rx = 40, tx = 40, pose = 'idle', poseUntil = 0, label = '';
  const conf = [];

  function resize() {
    const r = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : { width: 320 };
    if (!r.width) return;
    W = Math.max(200, Math.round(r.width - 4));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + 'px';
  }

  function kick() {
    if (!raf && look() === 0) raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    raf = 0;
    if (look() !== 0) return;
    const t = now / 1000;
    const dx = tx - rx;
    if (Math.abs(dx) > 1.5 && !reducedMotion()) {
      rx += dx * 0.18;
      if (now > poseUntil) pose = 'walk';
    } else {
      rx = tx;
      if (now > poseUntil) pose = 'idle';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // sky strip + grass platform
    ctx.fillStyle = '#F2F9FF'; ctx.fillRect(0, 0, W, H - 14);
    ctx.fillStyle = '#C9ECCF'; ctx.fillRect(0, H - 14, W, 14);
    ctx.fillStyle = '#9ED8A8'; ctx.fillRect(0, H - 14, W, 3);
    // x0 drain grate on the far left
    ctx.fillStyle = '#CBD5E1'; ctx.fillRect(10, H - 14, 24, 5);
    // confetti puffs
    for (let i = conf.length - 1; i >= 0; i--) {
      const p = conf[i]; p.life += 0.03; p.x += p.vx; p.y += p.vy; p.vy += 0.18;
      if (p.life >= 1) { conf.splice(i, 1); continue; }
      ctx.fillStyle = 'rgb(' + p.c[0] + ',' + p.c[1] + ',' + p.c[2] + ')';
      ctx.fillRect(p.x, p.y, 4, 4);
    }
    drawRobot(ctx, Math.max(22, Math.min(W - 22, rx)), H - 28, 0.78, pose, t);
    if (label) {
      ctx.fillStyle = '#2E3440'; ctx.font = '700 11px Nunito, system-ui, sans-serif';
      ctx.fillText(label, Math.max(46, Math.min(W - 90, rx + 18)), 16);
    }
    if (!reducedMotion() && (Math.abs(tx - rx) > 1.5 || conf.length > 0 || now < poseUntil)) {
      raf = requestAnimationFrame(frame);
    }
  }

  return {
    resize() { resize(); kick(); },
    moveTo(regIdx, nRegs, action = 'walk', text = '') {
      if (look() !== 0) return;
      resize();
      tx = 24 + ((regIdx / Math.max(1, nRegs - 1)) * (W - 48));
      pose = action;
      poseUntil = performance.now() + 700;
      label = text;
      if (action === 'happy' && !reducedMotion()) {
        for (let i = 0; i < 16; i++) {
          conf.push({ x: tx, y: H - 34, vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 3 - 1, life: 0, c: PASTELS[i % PASTELS.length] });
        }
      }
      kick();
    },
  };
}
