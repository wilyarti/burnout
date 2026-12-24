/* BURNOUT Protocol Net v1 (BPN1) — Browser JS / WASM Binary Wire Codec.
 * Byte-for-byte match with core/bpn_proto.h and server/bits_crush_srv/bpn_proto.go.
 * Zero dependencies, strict CSP clean, little-endian DataView.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

export const BPN_MAGIC_0 = 0x42; // 'B'
export const BPN_MAGIC_1 = 0x50; // 'P'
export const BPN_VERSION = 1;
export const BPN_HEADER_LEN = 16;
export const BPN_TAG_BYTES = 8;

export const BPN_FLAG_TAGGED    = 0x01;
export const BPN_FLAG_HMAC_AUTH = 0x02;
export const BPN_FLAG_RELIABLE  = 0x04;
export const BPN_FLAG_HOST      = 0x08;

export const BPN_GAME = Object.freeze({
  SYSTEM: 0,
  BITS_CRUSH: 1,
  SKY_STRIKE: 2,
  ECHO_CW: 3,
  MORSE_RX: 4,
  BITS_BLITZ: 5,
  BUBBLE_CRUSH: 6,
  BIT_PUZZLE: 7,
  CHAINS: 8,
  BRIDGE: 9,
  REFRESH: 10,
  CAMPAIGN: 11,
  ASM_BENCH: 12,
});

export const BPN_OP = Object.freeze({
  PING: 0x01,
  PONG: 0x02,
  HELLO: 0x03,
  USER_STATS: 0x10,
  INPUT: 0x20,
  EVENT: 0x22,
  SKY_WING: 0x30,
  SKY_WORLD: 0x31,
  SKY_SHOT: 0x32,
  SKY_BREVITY: 0x33,
});

export function bpnQ16Norm(v) {
  if (v <= 0) return 0;
  if (v >= 1) return 65535;
  return (v * 65535 + 0.5) | 0;
}

export function bpnDeq16Norm(q) {
  return q / 65535;
}

export function bpnSeqNewer(incoming, last) {
  return ((incoming - last) | 0) > 0;
}

export function bpnCrc32(bytes, len = bytes.length) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < len; i++) {
    crc ^= bytes[i];
    for (let b = 0; b < 8; b++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xEDB88320 & mask);
    }
  }
  return (~crc) >>> 0;
}

export function bpnEncodeFrame({ gameId, opcode, flags = 0, slotId = 255, sessionId = 0, seq = 0, payload = null, addCrcTag = false }) {
  const pLen = payload ? payload.byteLength : 0;
  const tagLen = addCrcTag ? BPN_TAG_BYTES : 0;
  const buf = new ArrayBuffer(BPN_HEADER_LEN + pLen + tagLen);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  dv.setUint8(0, BPN_MAGIC_0);
  dv.setUint8(1, BPN_MAGIC_1);
  dv.setUint8(2, BPN_VERSION);
  dv.setUint8(3, gameId & 0xff);
  dv.setUint8(4, opcode & 0xff);
  dv.setUint8(5, (addCrcTag ? (flags | BPN_FLAG_TAGGED) : flags) & 0xff);
  dv.setUint8(6, slotId & 0xff);
  dv.setUint8(7, 0);
  dv.setUint32(8, sessionId >>> 0, true);
  dv.setUint32(12, seq >>> 0, true);
  if (payload && pLen > 0) {
    u8.set(payload instanceof Uint8Array ? payload : new Uint8Array(payload), BPN_HEADER_LEN);
  }
  if (addCrcTag) {
    const crc = bpnCrc32(u8, BPN_HEADER_LEN + pLen);
    dv.setUint32(BPN_HEADER_LEN + pLen, crc, true);
    dv.setUint32(BPN_HEADER_LEN + pLen + 4, 0, true);
  }
  return buf;
}

export function bpnDecodeFrame(arrayBuffer) {
  if (!arrayBuffer || arrayBuffer.byteLength < BPN_HEADER_LEN) return null;
  const dv = new DataView(arrayBuffer);
  const u8 = new Uint8Array(arrayBuffer);
  if (dv.getUint8(0) !== BPN_MAGIC_0 || dv.getUint8(1) !== BPN_MAGIC_1 || dv.getUint8(2) !== BPN_VERSION) {
    return null;
  }
  const flags = dv.getUint8(5);
  let end = arrayBuffer.byteLength;
  if (flags & BPN_FLAG_TAGGED) {
    if (end < BPN_HEADER_LEN + BPN_TAG_BYTES) return null;
    end -= BPN_TAG_BYTES;
    if (!(flags & BPN_FLAG_HMAC_AUTH)) {
      const got = dv.getUint32(end, true);
      const exp = bpnCrc32(u8, end);
      if (got !== exp) return null;
    }
  }
  return {
    gameId: dv.getUint8(3),
    opcode: dv.getUint8(4),
    flags,
    slotId: dv.getUint8(6),
    sessionId: dv.getUint32(8, true),
    seq: dv.getUint32(12, true),
    payload: new DataView(arrayBuffer, BPN_HEADER_LEN, end - BPN_HEADER_LEN),
  };
}

export function bpnEncodeSkyWing(w) {
  const buf = new Uint8Array(20);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, bpnQ16Norm(w.x), true);
  dv.setUint16(2, bpnQ16Norm(w.y), true);
  dv.setInt16(4, Math.max(-32768, Math.min(32767, Math.round((w.vx || 0) * 10000))), true);
  dv.setInt16(6, Math.max(-32768, Math.min(32767, Math.round((w.vy || 0) * 10000))), true);
  dv.setInt8(8, Math.max(-127, Math.min(127, Math.round((w.bank || 0) * 127))));
  dv.setUint8(9, (w.shields || 0) & 0xff);
  dv.setUint8(10, (w.maxShields || 3) & 0xff);
  const packed = ((w.weaponTier || 1) & 0x07) | (w.alive !== false ? 0x08 : 0) | (w.fever ? 0x10 : 0);
  dv.setUint8(11, packed);
  const m = String(w.morseBuf || '').slice(0, 7);
  dv.setUint8(12, m.length);
  for (let i = 0; i < m.length; i++) dv.setUint8(13 + i, m.charCodeAt(i));
  return buf;
}

export function bpnDecodeSkyWing(dv) {
  if (!dv || dv.byteLength < 20) return null;
  const packed = dv.getUint8(11);
  const mLen = Math.min(7, dv.getUint8(12));
  let morse = '';
  for (let i = 0; i < mLen; i++) morse += String.fromCharCode(dv.getUint8(13 + i));
  return {
    x: bpnDeq16Norm(dv.getUint16(0, true)),
    y: bpnDeq16Norm(dv.getUint16(2, true)),
    vx: dv.getInt16(4, true) / 10000,
    vy: dv.getInt16(6, true) / 10000,
    bank: dv.getInt8(8) / 127,
    shields: dv.getUint8(9),
    maxShields: dv.getUint8(10),
    weaponTier: packed & 0x07,
    alive: (packed & 0x08) !== 0,
    fever: (packed & 0x10) !== 0,
    morseBuf: morse,
  };
}
