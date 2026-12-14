// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Theme-aware wrapper around the WebGL bloom and the "it worked" effect.
//   Neon:  everything goes to the bloom.
//   Focus: no bloom (the GL context is never created); a success is one ~300 ms outline flash.
//   Soft:  no bloom; a success is a happy wiggle and a small, calm confetti puff (~600 ms).
// Only pulses the caller marks { ok: true } show anything outside Neon. Steady glows are remembered so Neon restores them.
const CONFETTI = ['#BDEBD3', '#FFD3B6', '#D9CCF5', '#BFE0FF', '#FFF0A8', '#FFC9D9'];
export function createFx(canvas, createBloom, look) {
  let raw = null;
  const steadies = new Map();
  const get = () => (raw || (raw = createBloom(canvas)));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function confetti(el) {
    if (reduced()) return;
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < 12; i++) {
      const d = document.createElement('div'); d.className = 'confetti';
      d.style.left = cx + 'px'; d.style.top = cy + 'px'; d.style.background = CONFETTI[i % CONFETTI.length];
      d.style.borderRadius = i % 3 ? '50%' : '3px';
      document.body.append(d);
      const ang = (i / 12) * Math.PI * 2 + 0.3, dist = 34 + (i % 4) * 12;
      const an = d.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: 'translate(' + Math.cos(ang) * dist + 'px,' + (Math.sin(ang) * dist - 10) + 'px) scale(1) rotate(160deg)', opacity: 1, offset: 0.55 }, { transform: 'translate(' + Math.cos(ang) * dist * 1.2 + 'px,' + (Math.sin(ang) * dist + 14) + 'px) scale(.8)', opacity: 0 }], { duration: 650, easing: 'ease-out', fill: 'forwards' });
      an.finished.then(() => d.remove(), () => d.remove());
    }
  }
  return {
    pulse(el, rgb, opt = {}) {
      if (!el) return;
      const t = look();
      if (t === 2) { get().pulse(el, rgb, opt); return; }
      if (!opt.ok) return;
      if (t === 1) {
        el.style.setProperty('--g', 'rgb(' + rgb.join(',') + ')');
        el.classList.remove('fxok'); void el.offsetWidth; el.classList.add('fxok');
        setTimeout(() => el.classList.remove('fxok'), 340);
      } else {
        el.classList.remove('wiggle'); void el.offsetWidth; el.classList.add('wiggle');
        setTimeout(() => el.classList.remove('wiggle'), 480);
        if (opt.confetti !== false) confetti(el);
      }
    },
    steady(key, el, rgb, amp) {
      if (el) steadies.set(key, [el, rgb, amp]); else steadies.delete(key);
      if (look() === 2) get().steady(key, el, rgb, amp);
      else if (raw) raw.steady(key, null, rgb, amp);
    },
    kick() { if (look() === 2) get().kick(); },
    apply() {   // after the theme changed
      if (look() === 2) { const b = get(); for (const [k, v] of steadies) b.steady(k, v[0], v[1], v[2]); b.kick(); }
      else if (raw) for (const k of steadies.keys()) raw.steady(k, null, [0, 0, 0], 0);
    },
  };
}
