// BURNOUT: Reusable opcode microchip SVG icon helper (strict CSP: DOM createElementNS, zero innerHTML).
// Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

const SVG_NS = 'http://www.w3.org/2000/svg';
const SPRITE_URL = 'assets/op_icons.svg?v=20261216.99';

const MNEMONIC_TO_SYMBOL = {
  // User's 6 original icons
  li: 'op-li',
  mov: 'op-li',
  mv: 'op-mv',
  add: 'op-add',
  addi: 'op-addi',
  adds: 'op-addi',
  slli: 'op-slli',
  sll: 'op-slli',
  lsl: 'op-slli',
  srli: 'op-srli',
  srl: 'op-srli',
  srai: 'op-srli',
  sra: 'op-srli',
  lsr: 'op-srli',

  // Arithmetic & bitwise logic
  sub: 'op-sub',
  subi: 'op-sub',
  subs: 'op-sub',
  mul: 'op-mul',
  and: 'op-and',
  andi: 'op-and',
  or: 'op-or',
  ori: 'op-or',
  orr: 'op-or',
  xor: 'op-xor',
  xori: 'op-xor',
  eor: 'op-xor',
  not: 'op-not',
  neg: 'op-not',

  // Memory load & store
  lw: 'op-lw',
  lb: 'op-lw',
  lh: 'op-lw',
  lbu: 'op-lw',
  lhu: 'op-lw',
  ldr: 'op-lw',
  sw: 'op-sw',
  sb: 'op-sw',
  sh: 'op-sw',
  str: 'op-sw',
  'str+': 'op-sw',
  'str+,dir': 'op-sw',
  stp: 'op-sw',
  'st1': 'op-sw',
  'st1.4s': 'op-sw',

  // Branches & control flow
  beq: 'op-beq',
  beqz: 'op-beq',
  cbz: 'op-beq',
  bne: 'op-bne',
  bnez: 'op-bne',
  cbnz: 'op-bne',
  blt: 'op-blt',
  'b.lt': 'op-blt',
  slt: 'op-blt',
  slti: 'op-blt',
  bge: 'op-bge',
  'b.ge': 'op-bge',
  j: 'op-j',
  b: 'op-j',
  jal: 'op-jal',
  bl: 'op-jal',
  call: 'op-jal',
  ret: 'op-ret',
  jalr: 'op-ret',
  nop: 'op-nop',
};

/** Resolve an opcode mnemonic or full assembly string (e.g. "addi x5, x5, 1") to a sprite symbol id, or null. */
export function opIconId(raw) {
  if (!raw) return null;
  const tok = String(raw).trim().split(/[\s,]+/)[0].toLowerCase();
  return MNEMONIC_TO_SYMBOL[tok] || null;
}

/** Create a CSP-safe <svg><use href="assets/op_icons.svg#op-..."></use></svg> element, or null if unmapped. */
export function makeOpIcon(raw, cls = 'op-ic') {
  const sym = opIconId(raw);
  if (!sym) return null;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('viewBox', '0 0 128 128');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `${SPRITE_URL}#${sym}`);
  svg.appendChild(use);
  return svg;
}
