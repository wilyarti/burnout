// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Chapter 0 view: registers drawn as slots holding a number token, and the token flights that show what an
// instruction does (sources fly into the destination; a write to x0 fizzles). Pure presentation: values come from C.
import { css, regRgb, GOLD, ACID, FAULT } from './palette.js?v=20261215.22';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

export function createBoxes(root, bloom, look = () => 2) {   // look(): 0 Soft (hop), 1 Focus (quick), 2 Neon (original)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, reduced ? Math.min(ms, 30) : ms));
  let els = [], count = 0;

  function build(n, names, roles) {
    root.replaceChildren(); els = []; count = n;
    for (let r = 0; r < n; r++) {
      const box = h('div', 'box' + (r === 0 ? ' zero' : ''));
      box.style.setProperty('--c', css(regRgb(r, n)));
      const tok = h('span', 'btok', '0');
      const ghost = h('span', 'bghost');
      box.append(h('span', 'bname', names[r]), tok, ghost);
      const role = roles ? roles[r] : 0;
      if (role) box.append(h('span', 'brole', role === 3 ? 'IN·OUT' : role === 1 ? 'IN' : 'OUT'));
      if (r === 0) box.append(h('span', 'bnote', 'always 0'));
      root.append(box);
      els.push({ box, tok, ghost, want: null, ok: false });
    }
  }
  const box = (r) => els[r].box;
  function setVal(r, v, pop) {
    const e = els[r];
    e.tok.textContent = String(v | 0);
    e.tok.classList.toggle('nil', (v | 0) === 0);
    if (pop) restart(e.tok, 'pop');
  }
  function setAll(vals) { for (let r = 0; r < count; r++) setVal(r, vals[r], false); }
  function setGoal(r, want) {
    const e = els[r];
    e.want = want; e.ok = false;
    e.box.classList.toggle('goal', want != null);
    e.box.classList.remove('ok', 'bad');
    e.ghost.textContent = want == null ? '' : 'target ' + (want | 0);
  }
  // state: 'ok' (value matches target), 'bad' (mismatch, shake), '' (neutral)
  function mark(r, state) {
    const e = els[r];
    if (e.want == null) return;
    const was = e.ok;
    e.ok = state === 'ok';
    e.box.classList.toggle('ok', e.ok);
    e.box.classList.toggle('bad', state === 'bad');
    e.ghost.textContent = (state === 'ok' ? '✓ ' : 'target ') + (e.want | 0);
    if (state === 'bad') restart(e.box, 'shake');
    if (e.ok && !was) { restart(e.box, 'snap'); bloom.pulse(e.box, ACID, { amp: 1.4, dur: 700, ok: true }); }
  }
  function clearTokens() { document.querySelectorAll('.flytok, .spark').forEach((t) => t.remove()); }

  const dur = (o) => (look() === 0 ? 520 : look() === 1 ? 250 : (o.dur || 640));
  const arc = () => (look() === 0 ? 62 : look() === 1 ? 14 : 46);
  // arrival: Soft lands with a small squash (a hop); into x0 the pebble shrinks away like water down a drain
  const end = (dx, dy, drain) => {
    const at = 'translate(' + dx + 'px,' + dy + 'px) ';
    if (look() !== 0) return [{ transform: at + 'scale(.92)', opacity: 1, offset: 1 }];
    if (drain) return [{ transform: at + 'scale(1)', opacity: 1, offset: 0.8 }, { transform: at + 'scale(.05)', opacity: 0, offset: 1 }];
    return [{ transform: at + 'scale(1)', opacity: 1, offset: 0.8 }, { transform: at + 'scale(1.14,.86)', opacity: 1, offset: 0.9 }, { transform: at + 'scale(1)', opacity: 1, offset: 1 }];
  };
  async function fly(fromEl, toEl, text, color, o = {}) {
    const a = centre(fromEl), b = centre(toEl), dx0 = o.dx || 0;
    const t = h('div', 'flytok', text);
    t.style.setProperty('--c', css(color));
    t.style.left = (a.x - 23 + dx0) + 'px'; t.style.top = (a.y - 23) + 'px';
    document.body.append(t);
    const dx = b.x - a.x - dx0, dy = b.y - a.y;
    const anim = t.animate([
      { transform: 'translate(0,0) scale(.5)', opacity: 0, offset: 0 },
      { transform: 'translate(0,0) scale(1)', opacity: 1, offset: 0.14 },
      { transform: 'translate(' + dx / 2 + 'px,' + (dy / 2 - arc()) + 'px) scale(' + (look() === 2 ? 1.12 : 1) + ')', opacity: 1, offset: 0.58 },
      ...end(dx, dy, o.drain),
    ], { duration: reduced ? 20 : dur(o), delay: reduced ? 0 : look() === 2 ? (o.delay || 0) : (o.delay || 0) / 2, easing: 'cubic-bezier(.35,.1,.25,1)', fill: 'both' });
    try { await anim.finished; } catch (e) { /* cancelled */ }
    return t;
  }
  function fizzle(r) {
    const e = els[r], c = centre(e.box);
    restart(e.box, 'fizzle');
    if (look() === 0) return;   // Soft: the pebble already shrank into the drain
    for (let k = 0; k < 7; k++) {
      const s = h('div', 'spark');
      s.style.left = c.x + 'px'; s.style.top = c.y + 'px';
      s.style.setProperty('--c', css(FAULT));
      document.body.append(s);
      const ang = (k / 7) * Math.PI * 2, d = 34 + (k % 3) * 10;
      const an = s.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + Math.cos(ang) * d + 'px,' + Math.sin(ang) * d + 'px) scale(.2)', opacity: 0 }], { duration: reduced ? 20 : 520, easing: 'ease-out', fill: 'forwards' });
      an.finished.then(() => s.remove(), () => s.remove());
    }
    if (navigator.vibrate) navigator.vibrate(30);
  }

  // info: { rd, srcs: [{ el, val, text, color }], result, discarded }  (all sources fly in; the destination updates on arrival)
  async function play(info, alive) {
    const dest = box(info.rd), many = info.srcs.length > 1;
    const flights = info.srcs.map((s, i) => fly(s.el, dest, s.text != null ? s.text : String(s.val | 0), s.color, { delay: i * 120, dx: many ? (i ? 14 : -14) : 0, drain: info.discarded }));
    const toks = await Promise.all(flights);
    toks.forEach((t) => t.remove());
    if (!alive()) return;
    if (many) restart(dest, 'merge');
    if (info.discarded) { fizzle(info.rd); await sleep(620); return; }
    setVal(info.rd, info.result, true);
    bloom.pulse(dest, regRgb(info.rd, count), { amp: 1.6, dur: 700 });
    await sleep(360);
  }
  return { build, box, setVal, setAll, setGoal, mark, play, clearTokens, sleep, GOLD, fizzle };
}
