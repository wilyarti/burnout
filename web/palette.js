// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// Neon stops from Radio Map's RING visualiser (core/vis/vis_core.c, ring_ramp).
export const BG = [5, 6, 11];
export const DIM = [130, 140, 165];
export const RAMPS = {
  rainbow: [[255, 0, 204, 0], [255, 0, 85, 0.18], [255, 85, 0, 0.36], [255, 238, 0, 0.52], [57, 255, 20, 0.68], [0, 255, 255, 0.84], [157, 0, 255, 1]],
  cyber:   [[0, 255, 245, 0], [0, 119, 255, 0.35], [180, 0, 255, 0.70], [255, 0, 200, 1]],
  acid:    [[57, 255, 20, 0], [0, 255, 168, 0.38], [0, 238, 255, 0.72], [46, 91, 255, 1]],
  plasma:  [[138, 0, 255, 0], [255, 0, 153, 0.35], [255, 77, 0, 0.70], [255, 230, 0, 1]],
  sunset:  [[255, 0, 128, 0], [255, 30, 66, 0.38], [255, 115, 0, 0.72], [255, 240, 31, 1]],
};
export function ramp(name, t) {
  const s = RAMPS[name];
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < s.length; i++) {
    if (t <= s[i][3]) {
      const a = s[i - 1], b = s[i], u = (t - a[3]) / (b[3] - a[3] || 1);
      return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * u));
    }
  }
  return s[s.length - 1].slice(0, 3);
}
export const css = (c) => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
export const CYBER = RAMPS.cyber[0].slice(0, 3);
export const ACID = RAMPS.acid[0].slice(0, 3);
export const HOTPINK = RAMPS.cyber[3].slice(0, 3);
export const GOLD = RAMPS.sunset[3].slice(0, 3);
export const FAULT = RAMPS.sunset[1].slice(0, 3);
// ISA-neutral op classes (OPC_* in core/isa.h) -> colour.
const CLASS = { 1: RAMPS.cyber[0], 2: RAMPS.acid[0], 4: RAMPS.plasma[1], 8: RAMPS.sunset[2], 16: RAMPS.cyber[2] };
export const classRgb = (cls) => (look === 0 ? SOFT_CLASS[cls] || PASTEL[3] : CLASS[cls] || RAMPS.cyber[1]).slice(0, 3);
// Look: 0 Soft (pastel), 1 Focus (dark, flat), 2 Neon. Soft swaps the rainbow for pastel fills; Focus/Neon keep the ramps.
let look = 0;
export const setLook = (v) => { look = v; };
const PASTEL = [[189, 235, 211], [255, 211, 182], [217, 204, 245], [191, 224, 255], [255, 240, 168], [255, 201, 217], [189, 239, 239], [221, 240, 176]];
const SOFT_CLASS = { 1: [191, 224, 255], 2: [189, 235, 211], 4: [217, 204, 245], 8: [255, 211, 182], 16: [255, 240, 168] };
export const regRgb = (r, n) => (look === 0 ? (r === 0 ? [222, 225, 231] : PASTEL[(r - 1) % PASTEL.length]) : r === 0 ? DIM : ramp('rainbow', (r - 1) / Math.max(1, n - 2)));
export const PASTELS = PASTEL;
