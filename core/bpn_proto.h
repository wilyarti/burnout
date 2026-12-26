/* BURNOUT Protocol Net v1 (BPN1) — Shared C99/C11 Binary Wire Format Header.
 * Mirrors the exact CH40 UDP crypto/auth pattern (Monocypher 4.0.3 keyed BLAKE2b-64
 * outer tag, constant-time compare, 64-packet sliding replay window, C99 layout checks).
 *
 * Wire order: LITTLE-ENDIAN, packed, zero pointers, zero bool/int/long.
 * Carrier:
 *   - Native (R36S / desktop): UDP datagram = [BpnHeader | payload | BpnTag8]
 *   - Browser (WASM / JS):     WebSocket BinaryMessage = [BpnHeader | payload]
 *                              (or full frame including BpnTag8 when desired)
 *
 * Optional Monocypher mode: define BPN_USE_MONOCYPHER and compile
 * core/third_party/monocypher/monocypher.c to enable real CH40 keyed BLAKE2b-64
 * auth tags using the 32-byte hop_key minted by ch-auth.
 *
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#ifndef BPN_PROTO_H
#define BPN_PROTO_H

#include <stdint.h>
#include <stddef.h>
#include <string.h>

#ifdef BPN_USE_MONOCYPHER
#  include "third_party/monocypher/monocypher.h"
#endif

#ifdef __cplusplus
extern "C" {
#endif

#define BPN_MAGIC_0       'B'
#define BPN_MAGIC_1       'P'
#define BPN_VERSION       1
#define BPN_MAX_MTU       1200   /* Safe Wi-Fi/Ethernet UDP payload ceiling */
#define BPN_TAG_BYTES     8      /* Trailing keyed BLAKE2b-64 (or CRC32) tag */
#define BPN_KEY_BYTES     32     /* 32-byte hop_key issued by ch-auth */

#if defined(__GNUC__) || defined(__clang__)
#  define BPN_PACKED __attribute__((packed))
#else
#  define BPN_PACKED
#endif

/* --- Game IDs (1 byte) --- */
typedef enum BpnGameId {
  BPN_GAME_SYSTEM       = 0,
  BPN_GAME_BITS_CRUSH   = 1,
  BPN_GAME_SKY_STRIKE   = 2,
  BPN_GAME_ECHO_CW      = 3,
  BPN_GAME_MORSE_RX     = 4,
  BPN_GAME_BITS_BLITZ   = 5,
  BPN_GAME_BUBBLE_CRUSH = 6,
  BPN_GAME_BIT_PUZZLE   = 7,
  BPN_GAME_CHAINS       = 8,
  BPN_GAME_BRIDGE       = 9,
  BPN_GAME_REFRESH      = 10,
  BPN_GAME_CAMPAIGN     = 11,
  BPN_GAME_ASM_BENCH    = 12,
  BPN_GAME_QUICK_FOX    = 13,
  BPN_GAME_SYSTEMS_C    = 14,
  BPN_GAME_MORSE_TX     = 15
} BpnGameId;

/* --- Common Opcodes (1 byte) --- */
typedef enum BpnOpcode {
  BPN_OP_PING          = 0x01,
  BPN_OP_PONG          = 0x02,
  BPN_OP_HELLO         = 0x03, /* Auth/session handshake metadata */
  BPN_OP_USER_STATS    = 0x10, /* Intermittent profile/score/XP/calm/bytes sync */
  BPN_OP_BAYES_WEIGHTS = 0x14, /* Cross-game Bayesian difficulty & A-Z Morse weights (128B) */
  BPN_OP_GAME_COMPLETE = 0x15, /* Game completed end-state + unique unlock code (48B) */
  BPN_OP_INPUT         = 0x20, /* Generic controller/key input */
  BPN_OP_EVENT         = 0x22, /* Discrete game event (kill, clear, miss, unlock) */

  /* Sky Strike hot-path opcodes */
  BPN_OP_SKY_WING      = 0x30, /* 30-40 Hz local player fighter state */
  BPN_OP_SKY_WORLD     = 0x31, /* 15-30 Hz host world snapshot header + entries */
  BPN_OP_SKY_SHOT      = 0x32, /* Fired homing bolt / bomb */
  BPN_OP_SKY_BREVITY   = 0x33  /* SOS / EMP / FOX radio call-in */
} BpnOpcode;

/* --- Header flags bitmask --- */
#define BPN_FLAG_TAGGED      0x01 /* Trailing 8-byte auth/integrity tag present */
#define BPN_FLAG_HMAC_AUTH   0x02 /* Tag is keyed BLAKE2b-64 (CH40-style), else CRC32 */
#define BPN_FLAG_RELIABLE    0x04 /* Client requests ACK/echo for rare state msgs */
#define BPN_FLAG_HOST        0x08 /* Originated from lobby host */

/* --- Fixed 16-byte wire header --- */
typedef struct BPN_PACKED BpnHeader {
  uint8_t  magic[2];     /* 'B', 'P' */
  uint8_t  version;      /* BPN_VERSION (1) */
  uint8_t  game_id;      /* BpnGameId */
  uint8_t  opcode;       /* BpnOpcode */
  uint8_t  flags;        /* BPN_FLAG_* */
  uint8_t  slot_id;      /* Lobby slot (0..254), 255 = unassigned */
  uint8_t  reserved;     /* 0 */
  uint32_t session_id;   /* Assigned by ch-auth / server handshake */
  uint32_t seq;          /* Monotonic packet sequence number */
} BpnHeader;

/* --- Intermittent User Stats / Progress Snapshot (28 bytes) --- */
typedef struct BPN_PACKED BpnUserStats {
  uint32_t score;        /* Current or best run score */
  uint32_t total_xp;     /* Cumulative mastery XP for this game */
  uint32_t bytes_earned; /* Shared Bytes earned delta/total */
  uint16_t calm_added;   /* Robot Calm earned delta/total */
  uint16_t level;        /* Current level / wave / stage */
  uint16_t combo_best;   /* Best combo / streak */
  uint16_t clears;       /* Stage/word/wave clears */
  uint16_t flags;        /* Game-specific status bits */
  uint16_t reserved;     /* 0 */
  uint32_t client_ms;    /* Milliseconds since run start */
} BpnUserStats;

/* --- Sky Strike: Player Fighter State (20 bytes, 30-40 Hz) --- */
typedef struct BPN_PACKED BpnSkyWing {
  uint16_t x;            /* Normalized [0..65535] -> [0.0..1.0] */
  uint16_t y;            /* Normalized [0..65535] -> [0.0..1.0] */
  int16_t  vx;           /* Velocity scaled by 10000 */
  int16_t  vy;           /* Velocity scaled by 10000 */
  int8_t   bank;         /* [-127..127] visual roll */
  uint8_t  shields;      /* Current shields (0..15) */
  uint8_t  max_shields;  /* Max shields (0..15) */
  uint8_t  packed_state; /* bits 0..2: weapon_tier, bit 3: alive, bit 4: fever */
  uint8_t  morse_len;    /* 0..7 active symbols */
  uint8_t  morse[7];     /* '.' or '-' ASCII bytes */
} BpnSkyWing;

/* --- Sky Strike: Shot Event (16 bytes) --- */
typedef struct BPN_PACKED BpnSkyShot {
  uint16_t fx, fy;       /* Origin normalized [0..65535] */
  uint16_t tx, ty;       /* Target normalized [0..65535] */
  uint16_t target_id;    /* Enemy ID (0 = none / boss part) */
  uint8_t  ch;           /* Matched ASCII char ('A'..'Z') */
  uint8_t  flags;        /* bit 0: is_bomb, bit 1: is_boss_part */
  uint32_t color_rgba;   /* Optional bolt tint (0xRRGGBBAA) */
} BpnSkyShot;

/* --- Sky Strike: World Snapshot Header (16 bytes + enemy/bullet arrays) --- */
typedef struct BPN_PACKED BpnSkyWorldHead {
  uint32_t scroll_y;     /* Terrain scroll in px */
  uint16_t wave;         /* Current wave */
  uint16_t wave_clears;  /* Kills in wave */
  uint16_t wave_target;  /* Kills needed */
  uint16_t freeze_ms;    /* Remaining cryo freeze ms */
  uint8_t  enemy_count;  /* Followed by enemy_count * BpnSkyEnemy */
  uint8_t  bullet_count; /* Followed by bullet_count * BpnSkyBullet */
  uint8_t  boss_alive;   /* 0 or 1 */
  uint8_t  flags;        /* Reserved */
} BpnSkyWorldHead;

/* --- Sky Strike: Packed Enemy Entry (12 bytes) --- */
typedef struct BPN_PACKED BpnSkyEnemy {
  uint16_t id;
  uint16_t x;            /* Normalized [0..65535] */
  uint16_t y;            /* Normalized [0..65535] */
  uint8_t  kind_hp;      /* bit 7: ground(1)/air(0), bit 6: ace, bits 0..5: hp */
  uint8_t  matched;      /* Matched chars for ground callsign */
  uint8_t  code[4];      /* Up to 4 ASCII chars (zero-padded) */
} BpnSkyEnemy;

/* --- Sky Strike: Packed Enemy Bullet Entry (8 bytes) --- */
typedef struct BPN_PACKED BpnSkyBullet {
  uint16_t x;            /* Normalized [0..65535] */
  uint16_t y;            /* Normalized [0..65535] */
  int16_t  vx;           /* Velocity scaled by 10000 */
  int16_t  vy;           /* Velocity scaled by 10000 */
} BpnSkyBullet;

/* --- Sky Strike: Radio Brevity Call-in (4 bytes) --- */
typedef struct BPN_PACKED BpnSkyBrevity {
  uint8_t code[3];       /* 'S','O','S' / 'E','M','P' / 'F','O','X' */
  uint8_t flags;         /* Reserved */
} BpnSkyBrevity;

/* --- Cross-Game Bayesian Weights & A-Z Morse Posteriors (128 bytes) --- */
typedef struct BPN_PACKED BpnBayesWeights {
  uint8_t  version;            /* 1 */
  uint8_t  flags;              /* bit 0: is_delta, bit 1: cross_pressure_on */
  uint8_t  morse_unlocked;     /* Active Koch letter count (2..26) */
  uint8_t  global_tier;        /* Composite cross-game skill tier (0..255) */
  uint32_t updated_at;         /* Unix seconds */
  uint16_t morse_p_know[26];   /* Q16 [0..65535] -> [0.0..1.0] per A..Z */
  uint8_t  morse_samples[26];  /* Saturated observation count (0..255) per A..Z */
  uint16_t game_skill[16];     /* Q16 [0..65535] -> [0.0..1.0] per BpnGameId 0..15 */
  uint32_t completed_mask;     /* Bitmask of completed games (1 << BpnGameId) */
  uint16_t cross_pressure_q16; /* Computed cross-game difficulty pressure [0..65535] */
  uint16_t unlock_count;       /* Total Skill Tree level/capstone unlocks */
  uint16_t reserved;           /* 0 */
} BpnBayesWeights;

/* --- Game Completed End-State & Unique Unlock Code (48 bytes) --- */
typedef struct BPN_PACKED BpnGameComplete {
  uint8_t  game_id;            /* BpnGameId */
  uint8_t  stage;              /* Final stage (e.g. 3 for Quick Fox) */
  uint16_t level;              /* Final level cleared (e.g. 48 for Quick Fox) */
  uint32_t score;              /* Final / best score */
  uint32_t completed_at;       /* Unix seconds */
  uint8_t  code_len;           /* Length of ASCII completion code (<= 31) */
  uint8_t  reserved[3];        /* 0 */
  uint8_t  code[32];           /* Unique completion unlock code (zero-padded) */
} BpnGameComplete;

/* C99-portable compile-time layout checks (matches CH40 proto.h negative-array trick). */
typedef char bpn_chk_header[(sizeof(BpnHeader) == 16) ? 1 : -1];
typedef char bpn_chk_stats[(sizeof(BpnUserStats) == 28) ? 1 : -1];
typedef char bpn_chk_bayes[(sizeof(BpnBayesWeights) == 128) ? 1 : -1];
typedef char bpn_chk_complete[(sizeof(BpnGameComplete) == 48) ? 1 : -1];
typedef char bpn_chk_sky_wing[(sizeof(BpnSkyWing) == 20) ? 1 : -1];
typedef char bpn_chk_sky_shot[(sizeof(BpnSkyShot) == 16) ? 1 : -1];
typedef char bpn_chk_sky_whead[(sizeof(BpnSkyWorldHead) == 16) ? 1 : -1];
typedef char bpn_chk_sky_enemy[(sizeof(BpnSkyEnemy) == 12) ? 1 : -1];
typedef char bpn_chk_sky_bullet[(sizeof(BpnSkyBullet) == 8) ? 1 : -1];
typedef char bpn_chk_sky_brev[(sizeof(BpnSkyBrevity) == 4) ? 1 : -1];

/* --- Helpers --- */
static inline uint16_t bpn_q16_norm(float v) {
  if (v <= 0.0f) return 0;
  if (v >= 1.0f) return 65535;
  return (uint16_t)(v * 65535.0f + 0.5f);
}

static inline float bpn_deq16_norm(uint16_t q) {
  return (float)q / 65535.0f;
}

/* Constant-time byte comparison (mirrors CH40 mn_ct_eq). Returns 1 if equal, 0 else. */
static inline int bpn_ct_eq(const uint8_t *a, const uint8_t *b, size_t len) {
  uint8_t diff = 0;
  size_t i;
  for (i = 0; i < len; i++) diff |= (uint8_t)(a[i] ^ b[i]);
  return diff == 0;
}

/* 64-packet sliding replay window (mirrors CH40 mn_replay_accept).
 * Call ONLY after the packet tag has been verified in constant time.
 * Returns 1 = accept, 0 = duplicate or too old. */
static inline int bpn_replay_accept(uint64_t *win, uint32_t *hi, uint32_t seq) {
  int32_t d = (int32_t)(seq - *hi);
  if (d > 0) {
    *win = (d >= 64) ? 1ULL : ((*win << (uint32_t)d) | 1ULL);
    *hi  = seq;
    return 1;
  }
  {
    uint32_t back = (uint32_t)(-d);
    if (back >= 64u || ((*win >> back) & 1ULL)) return 0;
    *win |= 1ULL << back;
    return 1;
  }
}

/* Standard IEEE CRC32 (LAN/dev fallback when no session key is bound). */
static inline uint32_t bpn_crc32(const uint8_t *data, size_t len) {
  uint32_t crc = 0xFFFFFFFFu;
  size_t i;
  int b;
  for (i = 0; i < len; i++) {
    crc ^= data[i];
    for (b = 0; b < 8; b++) {
      uint32_t mask = (uint32_t)(-(int32_t)(crc & 1u));
      crc = (crc >> 1) ^ (0xEDB88320u & mask);
    }
  }
  return ~crc;
}

/* Compute an 8-byte keyed BLAKE2b tag over frame[0..len) when BPN_USE_MONOCYPHER is defined. */
#ifdef BPN_USE_MONOCYPHER
static inline void bpn_compute_mac8(uint8_t out[BPN_TAG_BYTES],
                                    const uint8_t hop_key[BPN_KEY_BYTES],
                                    const uint8_t *frame, size_t len) {
  crypto_blake2b_keyed(out, BPN_TAG_BYTES, hop_key, BPN_KEY_BYTES, frame, len);
}
#endif

/* Encode a frame into `out`.
 * - If `hop_key != NULL` (and BPN_USE_MONOCYPHER defined): appends CH40-style 8B keyed BLAKE2b tag.
 * - Else if `add_crc_tag != 0`: appends 4B CRC32 + 4B zero. */
static inline size_t bpn_encode_frame(
    uint8_t *out, size_t out_cap,
    uint8_t game_id, uint8_t opcode, uint8_t flags, uint8_t slot_id,
    uint32_t session_id, uint32_t seq,
    const void *payload, size_t payload_len,
    int add_crc_tag,
    const uint8_t *hop_key) {
  int use_mac = (hop_key != NULL);
  size_t tag_len = (use_mac || add_crc_tag) ? BPN_TAG_BYTES : 0;
  size_t total = sizeof(BpnHeader) + payload_len + tag_len;
  BpnHeader hdr;

#ifndef BPN_USE_MONOCYPHER
  if (use_mac) return 0; /* Compile with -DBPN_USE_MONOCYPHER for keyed MAC tags */
#endif
  if (!out || total > out_cap || total > BPN_MAX_MTU) return 0;

  hdr.magic[0]   = BPN_MAGIC_0;
  hdr.magic[1]   = BPN_MAGIC_1;
  hdr.version    = BPN_VERSION;
  hdr.game_id    = game_id;
  hdr.opcode     = opcode;
  hdr.flags      = flags;
  if (use_mac)          hdr.flags = (uint8_t)(hdr.flags | BPN_FLAG_TAGGED | BPN_FLAG_HMAC_AUTH);
  else if (add_crc_tag) hdr.flags = (uint8_t)(hdr.flags | BPN_FLAG_TAGGED);
  hdr.slot_id    = slot_id;
  hdr.reserved   = 0;
  hdr.session_id = session_id;
  hdr.seq        = seq;

  memcpy(out, &hdr, sizeof(hdr));
  if (payload && payload_len > 0) {
    memcpy(out + sizeof(hdr), payload, payload_len);
  }
  if (use_mac) {
#ifdef BPN_USE_MONOCYPHER
    bpn_compute_mac8(out + sizeof(hdr) + payload_len, hop_key, out, sizeof(hdr) + payload_len);
#endif
  } else if (add_crc_tag) {
    uint32_t crc = bpn_crc32(out, sizeof(hdr) + payload_len);
    uint32_t zero = 0;
    memcpy(out + sizeof(hdr) + payload_len, &crc, 4);
    memcpy(out + sizeof(hdr) + payload_len + 4, &zero, 4);
  }
  return total;
}

/* CH40 drop order: format/magic/version -> constant-time tag verify -> caller runs bpn_replay_accept.
 * Returns payload pointer & length on success, NULL on failure. */
static inline const uint8_t *bpn_decode_frame(
    const uint8_t *buf, size_t len,
    const uint8_t *hop_key,
    BpnHeader *out_hdr, size_t *out_payload_len) {
  size_t body_len;
  if (!buf || !out_hdr || len < sizeof(BpnHeader)) return NULL;
  memcpy(out_hdr, buf, sizeof(BpnHeader));
  if (out_hdr->magic[0] != BPN_MAGIC_0 || out_hdr->magic[1] != BPN_MAGIC_1) return NULL;
  if (out_hdr->version != BPN_VERSION) return NULL;

  body_len = len - sizeof(BpnHeader);
  if (out_hdr->flags & BPN_FLAG_TAGGED) {
    if (body_len < BPN_TAG_BYTES) return NULL;
    body_len -= BPN_TAG_BYTES;
    if (out_hdr->flags & BPN_FLAG_HMAC_AUTH) {
#ifdef BPN_USE_MONOCYPHER
      uint8_t exp_tag[BPN_TAG_BYTES];
      if (!hop_key) return NULL;
      bpn_compute_mac8(exp_tag, hop_key, buf, sizeof(BpnHeader) + body_len);
      if (!bpn_ct_eq(exp_tag, buf + sizeof(BpnHeader) + body_len, BPN_TAG_BYTES)) return NULL;
#else
      (void)hop_key;
      return NULL;
#endif
    } else {
      uint32_t got_crc = 0;
      uint32_t exp_crc;
      memcpy(&got_crc, buf + sizeof(BpnHeader) + body_len, 4);
      exp_crc = bpn_crc32(buf, sizeof(BpnHeader) + body_len);
      if (got_crc != exp_crc) return NULL;
    }
  }
  if (out_payload_len) *out_payload_len = body_len;
  return buf + sizeof(BpnHeader);
}

#ifdef __cplusplus
}
#endif

#endif /* BPN_PROTO_H */
