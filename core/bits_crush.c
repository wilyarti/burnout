/* BURNOUT: BITS CRUSH — Pure Freestanding C99 Core (Zero malloc, Zero libc, Single g_machine).
 * Compiles to standalone WASM32 (-nostdlib -ffreestanding) and native Android NDK ARM64.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include "bits_crush.h"
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif

#if defined(__wasm__)
#define BC_EXPORT __attribute__((visibility("default")))
#else
#define BC_EXPORT
#endif

/* Single Mega-Struct holding 100% of Bits Crush state (zero heap allocation) */
static bc_machine_t g_machine;

/* Fixed rainbow place-value colors (0xRRGGBBAA): bit 0 (1)=Blue .. bit 7 (128)=Red */
static const uint32_t k_bit_colors[8] = {
  0x3D5AFEFFu, /* 1   Blue   */
  0x0094FFFFu, /* 2   Sky    */
  0x00FFE6FFu, /* 4   Aqua   */
  0x00FF59FFu, /* 8   Green  */
  0x4AFF00FFu, /* 16  Lime   */
  0xE6FF00FFu, /* 32  Yellow */
  0xFF9C00FFu, /* 64  Orange */
  0xFF2929FFu, /* 128 Red    */
};

typedef struct {
  uint32_t bits;
  uint32_t max_val;
  uint32_t clears;
  float    speed;
  float    spawn_ms;
  uint32_t boss_bits;
  uint32_t boss_min;
  uint32_t boss_max;
} bc_level_def_t;

static const bc_level_def_t k_levels[8] = {
  { 3u,   7u, 22u, 20.0f, 1450.0f, 5u,  16u,  31u },
  { 4u,  15u, 26u, 23.0f, 1420.0f, 6u,  33u,  63u },
  { 5u,  23u, 30u, 27.0f, 1480.0f, 7u,  65u, 127u },
  { 5u,  31u, 35u, 31.0f, 1500.0f, 7u,  70u, 127u },
  { 6u,  63u, 40u, 34.0f, 1520.0f, 8u, 130u, 255u },
  { 6u,  63u, 45u, 37.0f, 1500.0f, 8u, 140u, 255u },
  { 7u, 127u, 50u, 40.0f, 1460.0f, 8u, 165u, 255u },
  { 8u, 255u, 56u, 43.0f, 1420.0f, 8u, 175u, 255u },
};

static const uint32_t k_easy_lv1[10] = { 1u, 2u, 3u, 4u, 5u, 6u, 7u, 3u, 5u, 6u };
static const uint32_t k_easy_lv2[12] = { 1u, 2u, 4u, 8u, 3u, 5u, 6u, 9u, 10u, 12u, 7u, 15u };

/* ---------- ITU International Morse Table & Koch Unlock Order (Zero malloc) ---------- */
typedef struct {
  uint8_t ch;
  uint8_t len;
  uint8_t bits; /* MSB-first: 0 = dit '.', 1 = dah '-' */
} bc_morse_entry_t;

static const bc_morse_entry_t k_morse_table[36] = {
  {'A', 2, 0x01u}, {'B', 4, 0x08u}, {'C', 4, 0x0Au}, {'D', 3, 0x04u},
  {'E', 1, 0x00u}, {'F', 4, 0x02u}, {'G', 3, 0x06u}, {'H', 4, 0x00u},
  {'I', 2, 0x00u}, {'J', 4, 0x07u}, {'K', 3, 0x05u}, {'L', 4, 0x04u},
  {'M', 2, 0x03u}, {'N', 2, 0x02u}, {'O', 3, 0x07u}, {'P', 4, 0x06u},
  {'Q', 4, 0x0Du}, {'R', 3, 0x02u}, {'S', 3, 0x00u}, {'T', 1, 0x01u},
  {'U', 3, 0x01u}, {'V', 4, 0x01u}, {'W', 3, 0x03u}, {'X', 4, 0x09u},
  {'Y', 4, 0x0Bu}, {'Z', 4, 0x0Cu},
  {'0', 5, 0x1Fu}, {'1', 5, 0x0Fu}, {'2', 5, 0x07u}, {'3', 5, 0x03u},
  {'4', 5, 0x01u}, {'5', 5, 0x00u}, {'6', 5, 0x10u}, {'7', 5, 0x18u},
  {'8', 5, 0x1Cu}, {'9', 5, 0x1Eu}
};

static const uint8_t k_koch_order[36] = {
  'E','T','A','N', 'I','M','S','O', 'R','K','D','U', 'G','W','L','F','C',
  'P','H','B','V','Y', 'Q','J','X','Z', '5','0','1','9','2','8','3','7','4','6'
};

static const uint32_t k_shift_row_colors[4] = {
  0xFF2929FFu, 0x00FF59FFu, 0x00FFE6FFu, 0xFFD43BFFu
};

#define BC_PANGRAM_STAGE_SIZE 16u
#define BC_PANGRAM_STAGES     3u
#define BC_PANGRAM_COUNT      48u
/* 3-Stage Progressive Quick Fox CW Curriculum (48 Levels -> Entry-Level CW Operator Test):
 *   Stage 1 (0..15):  Foundation & Pangrams (Koch + TM 11-459 -> Quick Fox -> Exquisite)
 *   Stage 2 (16..31): Field Traffic, Callsigns, Numerals & Q-Codes (RST, QTH, QRM, 73, AR)
 *   Stage 3 (32..47): Entry-Level Amateur Radio CW License Exam (realistic QSO & exam copy) */
static const char *const k_pangrams[BC_PANGRAM_COUNT] = {
  /* --- STAGE 1: FOUNDATION & PANGRAMS (Levels 1..16) --- */
  "EE TT ET TE ETE TET",
  "EAT TEA MAN TEN ANT AIM",
  "SEND TEST TIME SITE MEAN",
  "MARK STAR MASK RUST ARM",
  "CODE WIRE ECHO SIGNAL RADIO",
  "CQ CQ DE W1AW OVER AR",
  "THE CAT SAT ON THE MAT",
  "FIVE QUICK JUMPS OVER BOX",
  "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG",
  "PACK MY BOX WITH FIVE DOZEN LIQUOR JUGS",
  "SPHINX OF BLACK QUARTZ JUDGE MY VOW",
  "JACKDAWS LOVE MY BIG SPHINX OF QUARTZ",
  "QUARTZ VEXES JAZZY SPHINX",
  "WALTZ NYMPH FOR QUICK JIGS VEX",
  "ZEPPELIN JAZZ FIXTURE QUARTZ",
  "EXQUISITE JAZZ PHOBIA QUARTZ VEX",

  /* --- STAGE 2: FIELD TRAFFIC, CALLSIGNS & Q-CODES (Levels 17..32) --- */
  "CQ CQ CQ DE K1ABC K",
  "RST 599 599 NAME BOB",
  "QTH SYDNEY WX SUNNY 24C",
  "RIG 5W QRP ANT DIPOLE",
  "TU FER CALL UR RST 579",
  "QRM HEAVY PSE QRS K",
  "QSB FADING ON 40M BAND",
  "CQ DX DE VK2XYZ VK2XYZ K",
  "73 ES GUD DX DE W1AW SK",
  "TEST 5NN ZONE 30 BK",
  "GRID QF56 PWR 10 WATTS",
  "TEMP 18C WIND NW 12 KTS",
  "MSG NR 04 CHECK 12 AR",
  "FREQ 7030 KHZ CALLING CQ",
  "QRZ DE G3PQR PSE AGN K",
  "ROGER RRR FB QSO 73 SK",

  /* --- STAGE 3: ENTRY-LEVEL CW OPERATOR TEST (Levels 33..48) --- */
  "EXAM 01 DE W1AW RST 599",
  "VVV TEST DE VK2TST 5W QRP",
  "MY NAME IS SAM QTH PERTH",
  "ANT IS HALF WAVE DIPOLE",
  "RIG IS HOMEBREW 40M TXRX",
  "WX CLEAR TEMP 21C BARO 1015",
  "COPY SOLID ZERO QRN HERE",
  "PSE QSL VIA BURO TNX OM",
  "NET CHECK IN VK3ABC QRV K",
  "EMERG DRILL BATTERY PWR OK",
  "ALL STATIONS STAND BY QRX",
  "THE QUICK BROWN FOX 01234",
  "JUMPS OVER LAZY DOG 56789",
  "CQ EXAM DE K2CW UR 599 AR",
  "OP PASSING 13 WPM TEST FB",
  "ENTRY CW LICENSE EXAM PASS 73 SK"
};

static uint32_t bc_compute_strictness(const bc_machine_t *m) {
  if (m->save.game_mode == BC_MODE_PANGRAM) {
    uint32_t stage = (m->pangram_idx % BC_PANGRAM_COUNT) / BC_PANGRAM_STAGE_SIZE;
    uint32_t in_st = (m->pangram_idx % BC_PANGRAM_STAGE_SIZE) / 5u;
    uint32_t s = stage + (in_st > 1u ? 1u : 0u);
    return s > 3u ? 3u : s;
  }
  if (m->level <= 2u) return 0u; /* RELAXED */
  if (m->level <= 4u) return 1u; /* STANDARD */
  if (m->level <= 6u) return 2u; /* STRICT */
  return 3u;                     /* PRO CW */
}

uint32_t bc_morse_is_straight_key(const bc_machine_t *m) {
  if (m->save.morse_key_mode == 1u) return 1u;
  if (m->save.morse_key_mode == 2u || m->save.morse_key_mode == 3u) return 0u;
  if (m->save.game_mode == BC_MODE_PANGRAM) return (m->pangram_idx % BC_PANGRAM_COUNT) >= 32u ? 1u : 0u;
  return m->level >= 6u ? 1u : 0u;
}

void bc_toggle_morse_key_mode(bc_machine_t *m) {
  uint32_t cur = m->save.morse_key_mode;
  if (cur == 0u) cur = bc_morse_is_straight_key(m) ? 1u : 2u;
  /* Cycle: Paddles (2) -> Straight Key (1) -> Morse Card Pro PCB (3) -> Paddles (2) */
  if (cur == 2u) m->save.morse_key_mode = 1u;
  else if (cur == 1u) m->save.morse_key_mode = 3u;
  else m->save.morse_key_mode = 2u;
  m->straight_key_down = 0u;
  m->straight_key_hold_ms = 0.0f;
}

static void bc_zero(void *dst, uint32_t bytes);
static const bc_morse_entry_t *bc_morse_lookup(uint32_t ch);
static uint32_t bc_morse_zap_powerup(bc_machine_t *m, uint32_t ch, float tx, float ty, uint32_t col, int allow_emp_splash);

static float bc_morse_unit_ms(const bc_machine_t *m) {
  uint32_t sp = m->save.morse_speed % 3u;
  return (sp == BC_MORSE_SLOW) ? 150.0f : (sp == BC_MORSE_FAST ? 55.0f : 92.0f);
}

static uint32_t bc_letter_itu_units(uint32_t ch) {
  const bc_morse_entry_t *e = bc_morse_lookup(ch);
  uint32_t u = 0u;
  for (uint32_t i = 0u; i < (uint32_t)e->len; i++) {
    u += (((uint32_t)e->bits >> (e->len - 1u - i)) & 1u) ? 3u : 1u;
    if (i + 1u < (uint32_t)e->len) u += 1u;
  }
  return u > 0u ? u : 3u;
}

static uint32_t bc_target_itu_units(const bc_machine_t *m) {
  if (m->save.game_mode == BC_MODE_PANGRAM) {
    if (m->pangram_pos < m->pangram_len) {
      return bc_letter_itu_units((uint32_t)m->pangram_text[m->pangram_pos]);
    }
    return 5u;
  }
  if (m->save.target_mode == 1u) {
    uint32_t sid = bc_active_target_id(m);
    for (uint32_t i = 0u; i < BC_MAX_PACKETS; i++) {
      if ((m->packets[i].flags & BC_PKT_ACTIVE) && m->packets[i].id == sid) {
        return bc_letter_itu_units(m->packets[i].val);
      }
    }
  }
  uint32_t max_u = 5u;
  for (uint32_t i = 0u; i < BC_MAX_PACKETS; i++) {
    if ((m->packets[i].flags & BC_PKT_ACTIVE) == 0u) continue;
    uint32_t u = bc_letter_itu_units(m->packets[i].val);
    if (u > max_u) max_u = u;
  }
  return max_u;
}

static float bc_scope_window_dur_ms(const bc_machine_t *m) {
  float unit = bc_morse_unit_ms(m);
  float itu_ms = (float)bc_target_itu_units(m) * unit;
  uint32_t strict = bc_compute_strictness(m);
  float dur;
  if (m->save.itu_strict_mode) {
    float mult = (strict == 0u) ? 1.45f : (strict == 1u ? 1.30f : (strict == 2u ? 1.18f : 1.10f));
    dur = itu_ms * mult + unit * 1.5f;
    if (dur < 220.0f) dur = 220.0f;
  } else {
    float mult = (strict == 0u) ? 1.95f : (strict == 1u ? 1.75f : (strict == 2u ? 1.55f : 1.38f));
    dur = itu_ms * mult + unit * 3.0f;
    if (dur < 520.0f) dur = 520.0f;
  }
  if (dur > BC_SCOPE_SPAN_MS - 120.0f) dur = BC_SCOPE_SPAN_MS - 120.0f;
  return dur;
}

static void bc_scope_win_open(bc_machine_t *m) {
  uint32_t slot = 0u;
  float oldest = -1.0f;
  for (uint32_t i = 0u; i < BC_MAX_SCOPE_FRAMES; i++) {
    if (m->scope_frames[i].state == BC_WIN_IDLE) { slot = i; break; }
    if (m->scope_frames[i].start_age > oldest) { oldest = m->scope_frames[i].start_age; slot = i; }
  }
  float dur = bc_scope_window_dur_ms(m);
  m->scope_frames[slot].state = BC_WIN_OPEN;
  m->scope_frames[slot].start_age = 0.0f;
  m->scope_frames[slot].end_age = 0.0f;
  m->scope_frames[slot].dur_ms = dur;
  m->scope_win_cursor = slot;
  m->scope_win_state = BC_WIN_OPEN;
  m->scope_win_elapsed_ms = 0.0f;
  m->scope_win_dur_ms = dur;
  m->morse_gap_ms = 0.0f;
}

static float bc_scope_remaining_ms(const bc_machine_t *m) {
  float rem = m->scope_pulse_ms + m->scope_gap_ms;
  float unit = bc_morse_unit_ms(m);
  float gap = unit * 0.85f;
  uint32_t h = m->scope_q_head;
  while (h != m->scope_q_tail) {
    rem += (m->scope_q_is_dah[h & 7u] ? (unit * 3.0f) : unit);
    h = (h + 1u) & 7u;
    if (h != m->scope_q_tail) rem += gap;
  }
  return rem;
}

static void bc_scope_win_close(bc_machine_t *m, uint32_t result_state, uint32_t is_dah_hint) {
  (void)is_dah_hint;
  uint32_t slot = m->scope_win_cursor % BC_MAX_SCOPE_FRAMES;
  if (m->scope_frames[slot].state == BC_WIN_OPEN) {
    m->scope_frames[slot].state = result_state;
    float rem = bc_scope_remaining_ms(m);
    m->scope_frames[slot].end_age = (rem > 0.0f) ? -rem : 0.0f;
  }
  m->scope_win_state = result_state;
  m->morse_gap_ms = 0.0f;
}

static void bc_pangram_load(bc_machine_t *m, uint32_t idx) {
  m->pangram_idx = idx % BC_PANGRAM_COUNT;
  const char *src = k_pangrams[m->pangram_idx];
  uint32_t n = 0u;
  while (src[n] != 0 && n < 63u) {
    uint8_t c = (uint8_t)src[n];
    if (c >= (uint8_t)'a' && c <= (uint8_t)'z') c = (uint8_t)(c - 32u);
    m->pangram_text[n] = c;
    n++;
  }
  m->pangram_text[n] = 0u;
  m->pangram_len = n;
  m->pangram_pos = 0u;
  while (m->pangram_pos < m->pangram_len && m->pangram_text[m->pangram_pos] == (uint8_t)' ') {
    m->pangram_pos++;
  }
  m->pangram_pacer_pos = (float)m->pangram_pos;
  m->shields = m->max_shields > 0u ? m->max_shields : 3u;
  m->level_clears = 0u;
  m->morse_len = 0u;
  m->morse_timeout_ms = 0.0f;
  m->morse_timeout_max_ms = 0.0f;
  m->form_strictness = bc_compute_strictness(m);
}

static const bc_morse_entry_t *bc_morse_lookup(uint32_t ch) {
  for (uint32_t i = 0; i < 36u; i++) {
    if (k_morse_table[i].ch == (uint8_t)ch) return &k_morse_table[i];
  }
  return &k_morse_table[4];
}

uint32_t bc_morse_code_for_char(uint32_t ch) {
  const bc_morse_entry_t *e = bc_morse_lookup(ch);
  return ((uint32_t)e->len << 8) | (uint32_t)e->bits;
}

static uint32_t bc_koch_pool_size(uint32_t lv) {
  static const uint32_t k_sizes[6] = { 4u, 8u, 12u, 17u, 22u, 26u };
  if (lv == 0u) return 4u;
  return lv <= 6u ? k_sizes[lv - 1u] : 26u;
}

static uint32_t bc_morse_match_buf(const bc_machine_t *m, uint32_t ch) {
  const bc_morse_entry_t *e = bc_morse_lookup(ch);
  if (m->morse_len != (uint32_t)e->len) return 0u;
  for (uint32_t i = 0; i < m->morse_len; i++) {
    uint32_t bit = (e->bits >> (e->len - 1u - i)) & 1u;
    uint8_t want = bit ? (uint8_t)'-' : (uint8_t)'.';
    if (m->morse_buf[i] != want) return 0u;
  }
  return 1u;
}

static uint32_t bc_morse_is_strict_prefix(const bc_machine_t *m, uint32_t ch) {
  const bc_morse_entry_t *e = bc_morse_lookup(ch);
  if (m->morse_len >= (uint32_t)e->len) return 0u;
  for (uint32_t i = 0; i < m->morse_len; i++) {
    uint32_t bit = (e->bits >> (e->len - 1u - i)) & 1u;
    uint8_t want = bit ? (uint8_t)'-' : (uint8_t)'.';
    if (m->morse_buf[i] != want) return 0u;
  }
  return 1u;
}

static uint32_t bc_rol8(uint32_t v, uint32_t n) {
  n &= 7u; v &= 0xFFu;
  return ((v << n) | (v >> ((8u - n) & 7u))) & 0xFFu;
}

static uint32_t bc_ror8(uint32_t v, uint32_t n) {
  n &= 7u; v &= 0xFFu;
  return ((v >> n) | (v << ((8u - n) & 7u))) & 0xFFu;
}

static void bc_spawn_shift_puzzle(bc_machine_t *m, int is_boss);


/* ---------- Freestanding Math & Zero-Alloc Helpers ---------- */
static void bc_zero(void *dst, uint32_t bytes) {
  uint8_t *p = (uint8_t *)dst;
  for (uint32_t i = 0; i < bytes; i++) p[i] = 0;
}

static float bc_clampf(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static float bc_sinf(float x) {
  const float pi = 3.14159265f;
  const float two_pi = 6.28318531f;
  while (x > pi) x -= two_pi;
  while (x < -pi) x += two_pi;
  /* Bhaskara / parabolic-refined fast sine */
  float y = (1.27323954f * x) - (0.405284735f * x * (x < 0.0f ? -x : x));
  return 0.225f * (y * (y < 0.0f ? -y : y) - y) + y;
}

static float bc_cosf(float x) {
  return bc_sinf(x + 1.57079633f);
}

static float bc_sqrtf(float x) {
  if (x <= 0.0f) return 0.0f;
  float r = x;
  for (int i = 0; i < 6; i++) r = 0.5f * (r + x / r);
  return r;
}

static float bc_atan2f(float y, float x) {
  const float pi = 3.14159265f;
  const float half_pi = 1.57079633f;
  if (x == 0.0f) return y > 0.0f ? half_pi : (y < 0.0f ? -half_pi : 0.0f);
  float ax = x < 0.0f ? -x : x;
  float ay = y < 0.0f ? -y : y;
  float a = (ax < ay ? ax / ay : ay / ax);
  float s = a * a;
  float r = ((-0.0464964749f * s + 0.15931422f) * s - 0.327622764f) * s * a + a;
  if (ay > ax) r = half_pi - r;
  if (x < 0.0f) r = pi - r;
  if (y < 0.0f) r = -r;
  return r;
}

/* PCG32-XSH-RR PRNG (64-bit state, zero malloc, statistically uniform low & high bits) */
static uint32_t bc_rng_u32(bc_machine_t *m) {
  uint64_t oldstate = m->rng_state;
  m->rng_state = oldstate * 6364136223846793005ULL + 1442695040888963407ULL;
  uint32_t xorshifted = (uint32_t)(((oldstate >> 18u) ^ oldstate) >> 27u);
  uint32_t rot = (uint32_t)(oldstate >> 59u);
  return (xorshifted >> rot) | (xorshifted << ((0u - rot) & 31u));
}

static void bc_rng_seed(bc_machine_t *m, uint32_t seed) {
  uint64_t z = ((uint64_t)seed << 32) ^ (uint64_t)(seed * 2654435761u) ^ 0x9E3779B97F4A7C15ULL;
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
  m->rng_state = (z ^ (z >> 31)) | 1ULL;
  (void)bc_rng_u32(m);
  (void)bc_rng_u32(m);
}

static float bc_rng_f01(bc_machine_t *m) {
  return (float)(bc_rng_u32(m) & 0x00FFFFFFu) / 16777216.0f;
}

static uint32_t bc_popcount(uint32_t v) {
  uint32_t c = 0;
  while (v) { c += v & 1u; v >>= 1; }
  return c;
}

static uint32_t bc_top_bit_color(uint32_t val) {
  for (int b = 7; b >= 0; b--) {
    if ((val >> (uint32_t)b) & 1u) return k_bit_colors[b];
  }
  return k_bit_colors[0];
}

static float bc_lane_x(uint32_t lane) {
  const float pad = 56.0f;
  const float span = BC_FIELD_W - pad * 2.0f;
  return pad + (span * (float)lane) / (float)(BC_LANES - 1u);
}

static bc_level_def_t bc_get_level_def(uint32_t lv) {
  if (lv == 0u) lv = 1u;
  if (lv <= 8u) return k_levels[lv - 1u];
  uint32_t extra = lv - 8u;
  bc_level_def_t d;
  d.bits = 8u;
  d.max_val = 255u;
  d.clears = 56u + extra * 8u;
  d.speed = 43.0f + (float)extra * 2.5f;
  if (d.speed > 62.0f) d.speed = 62.0f;
  d.spawn_ms = 1420.0f - (float)extra * 45.0f;
  if (d.spawn_ms < 980.0f) d.spawn_ms = 980.0f;
  d.boss_bits = 8u;
  d.boss_min = 180u;
  d.boss_max = 255u;
  return d;
}

static int bc_has_passive(const bc_machine_t *m, uint32_t mask) {
  return (m->save.passives_mask & mask) != 0u;
}

/* ---------- Event Queues (SFX + Haptics & Google Play Games v2) ---------- */
static void bc_emit_sfx(bc_machine_t *m, uint32_t type, uint32_t arg0, uint32_t arg1) {
  if (m->sfx_count < BC_MAX_SFX_EVENTS) {
    bc_sfx_event_t *e = &m->sfx_queue[m->sfx_count++];
    e->type = type;
    e->arg0 = arg0;
    e->arg1 = arg1;
  }
}

static void bc_emit_pgs(bc_machine_t *m, uint32_t type, uint32_t id, uint32_t value) {
  if (m->pgs_count < BC_MAX_PGS_EVENTS) {
    bc_pgs_event_t *e = &m->pgs_queue[m->pgs_count++];
    e->type = type;
    e->id = id;
    e->value = value;
  }
}

/* ---------- Visual FX Emitters (Zero-Alloc Fixed Pools) ---------- */
static void bc_add_ring(bc_machine_t *m, float x, float y, uint32_t rgba, float max_r) {
  for (uint32_t i = 0; i < BC_MAX_RINGS; i++) {
    if (!m->rings[i].active) {
      bc_ring_t *r = &m->rings[i];
      r->active = 1u;
      r->color_rgba = rgba;
      r->x = x; r->y = y;
      r->r = 8.0f; r->max_r = max_r;
      r->life_ms = 0.0f; r->max_ms = 380.0f;
      return;
    }
  }
}

static void bc_add_laser(bc_machine_t *m, float x1, float y1, float x2, float y2, uint32_t rgba) {
  for (uint32_t i = 0; i < BC_MAX_LASERS; i++) {
    if (!m->lasers[i].active) {
      bc_laser_t *l = &m->lasers[i];
      l->active = 1u;
      l->color_rgba = rgba;
      l->x1 = x1; l->y1 = y1; l->x2 = x2; l->y2 = y2;
      l->life_ms = 0.0f; l->max_ms = 260.0f;
      return;
    }
  }
}

static void bc_add_floater(bc_machine_t *m, float x, float y, uint32_t code,
                           uint32_t arg0, uint32_t arg1, uint32_t rgba) {
  for (uint32_t i = 0; i < BC_MAX_FLOATERS; i++) {
    if (!m->floaters[i].active) {
      bc_floater_t *f = &m->floaters[i];
      f->active = 1u;
      f->code = code;
      f->arg0 = arg0;
      f->arg1 = arg1;
      f->color_rgba = rgba;
      f->x = x; f->y = y;
      f->life_ms = 0.0f; f->max_ms = 960.0f;
      return;
    }
  }
}

static void bc_trigger_shockwave(bc_machine_t *m, float x, float y, float dur_ms, float chroma_ms) {
  m->shock_x = bc_clampf(x / BC_FIELD_W, 0.05f, 0.95f);
  m->shock_y = bc_clampf(y / m->field_h, 0.05f, 0.95f);
  m->shock_ms = dur_ms;
  m->shock_max_ms = dur_ms;
  if (chroma_ms > m->chroma_ms) m->chroma_ms = chroma_ms;
}

static void bc_burst_particles(bc_machine_t *m, float x, float y, uint32_t rgba,
                               uint32_t count, int rainbow, uint32_t coins_count) {
  if (bc_has_passive(m, BC_PASSIVE_PRISM_FX)) {
    count = (count * 14u) / 10u;
    rainbow = 1;
  }
  uint32_t spawned = 0;
  for (uint32_t i = 0; i < BC_MAX_PARTICLES && spawned < count; i++) {
    if (!m->particles[i].active) {
      bc_particle_t *pt = &m->particles[i];
      float ang = (6.28318531f * (float)spawned) / (float)(count > 0u ? count : 1u)
                  + (bc_rng_f01(m) - 0.5f) * 0.6f;
      float spd = 95.0f + bc_rng_f01(m) * 280.0f;
      pt->active = 1u;
      pt->kind = (bc_rng_f01(m) < 0.48f) ? BC_PT_STAR : BC_PT_SHARD;
      pt->color_rgba = rainbow ? k_bit_colors[bc_rng_u32(m) & 7u] : rgba;
      pt->x = x; pt->y = y;
      pt->vx = bc_cosf(ang) * spd;
      pt->vy = bc_sinf(ang) * spd - 55.0f;
      pt->r = 4.0f + bc_rng_f01(m) * 6.5f;
      pt->rot = bc_rng_f01(m) * 6.28318531f;
      pt->vrot = (bc_rng_f01(m) - 0.5f) * 14.0f;
      pt->life_ms = 0.0f;
      pt->max_ms = 460.0f + bc_rng_f01(m) * 380.0f;
      spawned++;
    }
  }
  /* Magnetic gold coins curving up toward the top coin counter! */
  uint32_t c_spawned = 0;
  for (uint32_t i = 0; i < BC_MAX_PARTICLES && c_spawned < coins_count; i++) {
    if (!m->particles[i].active) {
      bc_particle_t *pt = &m->particles[i];
      pt->active = 1u;
      pt->kind = BC_PT_COIN;
      pt->color_rgba = 0xFFD43BFFu;
      pt->x = x + (bc_rng_f01(m) - 0.5f) * 28.0f;
      pt->y = y + (bc_rng_f01(m) - 0.5f) * 18.0f;
      pt->vx = (bc_rng_f01(m) - 0.5f) * 180.0f;
      pt->vy = -90.0f - bc_rng_f01(m) * 120.0f;
      pt->r = 8.5f;
      pt->rot = bc_rng_f01(m) * 6.28318531f;
      pt->vrot = 12.0f;
      pt->life_ms = 0.0f;
      pt->max_ms = 680.0f + (float)c_spawned * 45.0f;
      c_spawned++;
    }
  }
}

/* ---------- Queries ---------- */
uint32_t bc_enabled_bits(const bc_machine_t *m) {
  bc_level_def_t def = bc_get_level_def(m->level);
  uint32_t needed = def.bits;
  if (m->gatekeeper_active) {
    uint32_t bbits = def.boss_bits;
    for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
      if ((m->packets[i].flags & (BC_PKT_ACTIVE | BC_PKT_BOSS)) == (BC_PKT_ACTIVE | BC_PKT_BOSS)) {
        bbits = m->packets[i].boss_bits;
        break;
      }
    }
    if (bbits > needed) needed = bbits;
  }
  return needed > 4u ? 8u : 4u;
}

uint32_t bc_level_clears_target(uint32_t lv) {
  return bc_get_level_def(lv).clears;
}

uint32_t bc_level_bits(uint32_t lv) {
  return bc_get_level_def(lv).bits;
}

float bc_current_bpm(const bc_machine_t *m) {
  float bpm = 114.0f + (float)(m->level > 0u ? m->level - 1u : 0u) * 7.0f;
  if (bpm > 168.0f) bpm = 168.0f;
  if (m->fever_ms > 0.0f) bpm += 12.0f;
  if (m->gatekeeper_active) bpm += 8.0f;
  if (m->freeze_ms > 0.0f) bpm *= 0.68f;
  return bpm;
}

static int bc_active_target_idx(const bc_machine_t *m) {
  int best = -1;
  float best_y = -1e9f;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if ((m->packets[i].flags & BC_PKT_ACTIVE) && m->packets[i].y > best_y) {
      best_y = m->packets[i].y;
      best = (int)i;
    }
  }
  return best;
}

uint32_t bc_active_target_id(const bc_machine_t *m) {
  int idx = bc_active_target_idx(m);
  return idx >= 0 ? m->packets[idx].id : 0u;
}

static uint32_t bc_active_packet_count(const bc_machine_t *m) {
  uint32_t c = 0;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if (m->packets[i].flags & BC_PKT_ACTIVE) c++;
  }
  return c;
}

/* ---------- Spawning & Gatekeeper ---------- */
static uint32_t bc_pick_free_lane(bc_machine_t *m) {
  uint32_t occ = 0;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if ((m->packets[i].flags & BC_PKT_ACTIVE) && m->packets[i].y < 92.0f) {
      occ |= (1u << m->packets[i].lane);
    }
  }
  uint32_t free_lanes[BC_LANES];
  uint32_t fn = 0;
  for (uint32_t l = 0; l < BC_LANES; l++) {
    if (((occ >> l) & 1u) == 0u) free_lanes[fn++] = l;
  }
  if (fn > 0u) return free_lanes[bc_rng_u32(m) % fn];
  return bc_rng_u32(m) % BC_LANES;
}

uint32_t bc_mastered_letter_count(const bc_machine_t *m) {
  uint32_t cnt = 0u;
  for (uint32_t i = 0u; i < 26u; i++) {
    if (m->save.letter_mastery[i] >= 80u) cnt++;
  }
  return cnt;
}

static float bc_speed_tier_weight(const bc_machine_t *m) {
  /* Accuracy mastery ceiling scaled by selected ITU WPM speed tier */
  if (m->save.morse_speed == BC_MORSE_SLOW) return 0.80f; /* 8 WPM  */
  if (m->save.morse_speed == BC_MORSE_MED)  return 0.92f; /* 13 WPM */
  return 1.00f;                                           /* 22 WPM */
}

void bc_analyzer_recompute_simd(bc_machine_t *m) {
  float tier_cap = bc_speed_tier_weight(m);
#ifdef __wasm_simd128__
  /* 8 x f32x4 WASM128 SIMD vectorized pass across all 26 letters (padded to 32 lanes):
     w[i]    = clamp(0.55*acc[i] + 0.30*pace[i] + 0.15*form[i], 0, 1) * tier_cap
     prio[i] = (1.05 - w[i]) * (1.0 + 0.04 * itu_units[i]) */
  v128_t v_w_acc  = wasm_f32x4_splat(0.55f);
  v128_t v_w_pace = wasm_f32x4_splat(0.30f);
  v128_t v_w_form = wasm_f32x4_splat(0.15f);
  v128_t v_cap    = wasm_f32x4_splat(tier_cap);
  v128_t v_zero   = wasm_f32x4_splat(0.0f);
  v128_t v_one    = wasm_f32x4_splat(1.0f);
  v128_t v_105    = wasm_f32x4_splat(1.05f);
  v128_t v_004    = wasm_f32x4_splat(0.04f);

  for (uint32_t i = 0u; i < 32u; i += 4u) {
    v128_t acc  = wasm_v128_load(&m->stat_acc_ewma[i]);
    v128_t pace = wasm_v128_load(&m->stat_pace_ewma[i]);
    v128_t form = wasm_v128_load(&m->stat_form_ewma[i]);
    v128_t itu  = wasm_v128_load(&m->stat_itu_units[i]);

    v128_t raw = wasm_f32x4_add(
      wasm_f32x4_add(wasm_f32x4_mul(acc, v_w_acc), wasm_f32x4_mul(pace, v_w_pace)),
      wasm_f32x4_mul(form, v_w_form)
    );
    v128_t clamped = wasm_f32x4_min(v_one, wasm_f32x4_max(v_zero, raw));
    v128_t w = wasm_f32x4_mul(clamped, v_cap);
    wasm_v128_store(&m->stat_weight[i], w);

    v128_t inv  = wasm_f32x4_sub(v_105, w);
    v128_t mult = wasm_f32x4_add(v_one, wasm_f32x4_mul(itu, v_004));
    v128_t prio = wasm_f32x4_mul(inv, mult);
    wasm_v128_store(&m->stat_priority[i], prio);
  }
#else
  for (uint32_t i = 0u; i < 32u; i++) {
    float raw = 0.55f * m->stat_acc_ewma[i] + 0.30f * m->stat_pace_ewma[i] + 0.15f * m->stat_form_ewma[i];
    float w = bc_clampf(raw, 0.0f, 1.0f) * tier_cap;
    m->stat_weight[i] = w;
    m->stat_priority[i] = (1.05f - w) * (1.0f + 0.04f * m->stat_itu_units[i]);
  }
#endif
  /* Quantize computed weights (0..1 -> 0..100) for compact persistent storage on pause/finish */
  for (uint32_t i = 0u; i < 26u; i++) {
    if (m->stat_samples[i] > 0u) {
      int q = (int)(m->stat_weight[i] * 100.0f + 0.5f);
      if (q < 0) q = 0;
      if (q > 100) q = 100;
      m->save.letter_mastery[i] = (uint8_t)q;
    }
  }
}

void bc_analyzer_hydrate_weights(bc_machine_t *m) {
  for (uint32_t i = 0u; i < 32u; i++) {
    if (i < 26u) {
      float w = (float)m->save.letter_mastery[i] * 0.01f;
      m->stat_acc_ewma[i]  = w;
      m->stat_pace_ewma[i] = w;
      m->stat_form_ewma[i] = w;
      m->stat_itu_units[i] = bc_letter_itu_units('A' + i);
      m->stat_weight[i]    = w;
      m->stat_samples[i]   = 0u;
    } else {
      m->stat_acc_ewma[i]  = 0.0f;
      m->stat_pace_ewma[i] = 0.0f;
      m->stat_form_ewma[i] = 0.0f;
      m->stat_itu_units[i] = 1.0f;
      m->stat_weight[i]    = 0.0f;
      m->stat_samples[i]   = 0u;
    }
  }
  bc_analyzer_recompute_simd(m);
}

static void bc_push_morse_obs(bc_machine_t *m, uint32_t ch, uint32_t hit) {
  if (ch < 'A' || ch > 'Z') return;
  if (m->obs_count < 32u) {
    m->obs_queue[m->obs_count++] = (uint16_t)(((hit ? 1u : 0u) << 8) | (ch & 0xFFu));
  }
}

static void bc_record_letter_hit(bc_machine_t *m, uint32_t ch, float pace_acc, float form_acc) {
  if (ch < 'A' || ch > 'Z') return;
  uint32_t idx = ch - 'A';
  float alpha = 0.28f; /* Bayesian/EWMA learning rate */
  m->stat_acc_ewma[idx]  = (1.0f - alpha) * m->stat_acc_ewma[idx]  + alpha * 1.0f;
  m->stat_pace_ewma[idx] = (1.0f - alpha) * m->stat_pace_ewma[idx] + alpha * bc_clampf(pace_acc, 0.0f, 1.0f);
  m->stat_form_ewma[idx] = (1.0f - alpha) * m->stat_form_ewma[idx] + alpha * bc_clampf(form_acc, 0.0f, 1.0f);
  m->stat_samples[idx]++;
  bc_push_morse_obs(m, ch, 1u);
  bc_analyzer_recompute_simd(m);
}

static void bc_record_letter_miss(bc_machine_t *m, uint32_t ch) {
  if (ch < 'A' || ch > 'Z') return;
  uint32_t idx = ch - 'A';
  float alpha = 0.26f;
  m->stat_acc_ewma[idx]  = (1.0f - alpha) * m->stat_acc_ewma[idx];
  m->stat_pace_ewma[idx] = 0.85f * m->stat_pace_ewma[idx];
  m->stat_samples[idx]++;
  bc_push_morse_obs(m, ch, 0u);
  bc_analyzer_recompute_simd(m);
}

static void bc_pangram_load(bc_machine_t *m, uint32_t idx);
static void bc_trigger_fever(bc_machine_t *m);

uint32_t bc_trigger_laser_burst(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return 0u;
  if (m->save.game_mode == BC_MODE_PANGRAM) return 0u; /* Laser power-up disabled in Quick Fox */
  if (m->laser_charge < 100.0f) return 0u;
  m->laser_charge = 0.0f;
  m->laser_overdrive_ms = 6500.0f;
  m->laser_bursts_fired++;
  m->combo += 4u;
  if (m->combo > m->max_combo) m->max_combo = m->combo;
  m->combo_ms = m->combo_max_ms;

  float dock_x = BC_FIELD_W * 0.5f;
  float dock_y = m->field_h - 14.0f;
  uint32_t cleared = 0u;

  if (m->save.game_mode == BC_MODE_PANGRAM) {
    /* Sweep neon laser fan across the Quick Fox ribbon and auto-blast up to 3 letters */
    for (uint32_t b = 0u; b < 5u; b++) {
      float tx = 80.0f + (float)b * 100.0f;
      float ty = m->field_h * 0.45f;
      uint32_t col = (b & 1u) ? 0x00FFE6FFu : 0xFF3DB4FFu;
      bc_add_laser(m, dock_x, dock_y, tx, ty, col);
      bc_burst_particles(m, tx, ty, col, 24u, 1, 2u);
    }
    for (uint32_t step = 0u; step < 3u && m->pangram_pos < m->pangram_len; step++) {
      uint8_t ch = m->pangram_text[m->pangram_pos];
      if (ch != (uint8_t)' ') {
        cleared++;
        m->total_clears++;
        m->score += 220u + m->combo * 20u;
        m->save.coins += 4u;
        m->run_coins += 4u;
      }
      m->pangram_pos++;
      while (m->pangram_pos < m->pangram_len && m->pangram_text[m->pangram_pos] == (uint8_t)' ') {
        m->pangram_pos++;
      }
    }
    m->level_clears = m->pangram_pos;
    if (m->pangram_pacer_pos < (float)m->pangram_pos) m->pangram_pacer_pos = (float)m->pangram_pos;
    if (m->shields < m->max_shields) m->shields++;
    if (m->pangram_pos >= m->pangram_len) {
      m->level++;
      if (m->level > m->save.best_level) m->save.best_level = m->level;
      m->save.crates++;
      m->save.spins++;
      bc_emit_sfx(m, BC_SFX_LEVEL_UP, m->level, 0u);
      bc_pangram_load(m, m->pangram_idx + 1u);
    }
  } else {
    /* Clear all active falling packets on screen with converging laser beams */
    for (uint32_t i = 0u; i < BC_MAX_PACKETS; i++) {
      bc_packet_t *p = &m->packets[i];
      if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
      float px = bc_lane_x(p->lane);
      float py = p->y;
      uint32_t col = (p->flags & BC_PKT_BOSS) ? 0xFFD43BFFu : 0x00FFE6FFu;
      bc_add_laser(m, dock_x - 24.0f, dock_y, px, py, col);
      bc_add_laser(m, dock_x + 24.0f, dock_y, px, py, 0xFF3DB4FFu);
      bc_burst_particles(m, px, py, col, 48u, 1, 4u);
      bc_add_ring(m, px, py, 0xFFD43BFFu, 160.0f);
      if (p->flags & BC_PKT_BOSS) {
        m->gatekeeper_active = 0u;
        m->gatekeepers_beaten++;
      }
      p->flags = 0u;
      cleared++;
      m->total_clears++;
      m->level_clears++;
    }
    uint32_t bonus_pts = (350u + cleared * 240u) * (1u + m->combo / 3u);
    m->score += bonus_pts;
    m->save.coins += 12u + cleared * 4u;
    m->run_coins += 12u + cleared * 4u;
    if (m->save.game_mode == BC_MODE_MORSE_RX) {
      m->rx_last_pkt_id = 0u;
    }
  }

  if (m->score > m->save.best_score) m->save.best_score = m->score;
  if (m->fever_ms <= 0.0f) {
    m->fever += 28.0f;
    if (m->fever >= 100.0f) bc_trigger_fever(m);
  }
  bc_trigger_shockwave(m, dock_x, m->field_h * 0.5f, 440.0f, 190.0f);
  bc_add_ring(m, dock_x, dock_y - 20.0f, 0x00FFE6FFu, 360.0f);
  bc_add_ring(m, dock_x, dock_y - 20.0f, 0xFFD43BFFu, 240.0f);
  m->shake_ms = 340.0f;
  m->shake_mag = 12.0f;
  m->chroma_ms = 260.0f;
  m->flash_ms = 140.0f;
  bc_emit_sfx(m, BC_SFX_FEVER, cleared, m->combo);
  bc_add_floater(m, dock_x, m->field_h * 0.36f, BC_CALL_LASER_BURST, cleared, m->combo, 0x00FFE6FFu);
  return 1u;
}

static void bc_laser_on_hit(bc_machine_t *m, uint32_t ch, float clear_ms) {
  m->laser_hits_run++;
  /* I. Perfect Timing (0..100) */
  uint32_t timing = (m->last_form_grade == 1u || m->last_form_grade == 0u) ? 100u : (m->last_form_grade == 2u ? 65u : 25u);
  if (m->save.game_mode == BC_MODE_MORSE || m->save.game_mode == BC_MODE_PANGRAM) {
    timing = (timing * 2u + m->form_score_pct) / 3u;
  }
  m->laser_timing_pct = (m->laser_timing_pct * 2u + timing) / 3u;

  /* II. Encode Pace Accuracy (0..100) scaled by exact ITU-R M.1677-1 per-letter dot-unit length & active WPM */
  float unit = bc_morse_unit_ms(m);
  float letter_units = (ch >= 'A' && ch <= 'Z') ? m->stat_itu_units[ch - 'A'] : 5.0f;
  if (letter_units < 1.0f) letter_units = bc_letter_itu_units(ch);
  /* Exact ITU character duration = (element dot-units + 3u inter-char gap) * unit_ms */
  float itu_target_ms = (letter_units + 3.0f) * unit;
  float fast_ref = itu_target_ms * 1.45f;
  float slow_ref = itu_target_ms * 3.80f;
  float sp_f = 100.0f;
  if (clear_ms > fast_ref) {
    sp_f = 100.0f - ((clear_ms - fast_ref) / (slow_ref - fast_ref)) * 70.0f;
  }
  uint32_t speed = (uint32_t)bc_clampf(sp_f, 25.0f, 100.0f);
  m->laser_speed_pct = (m->laser_speed_pct * 2u + speed) / 3u;

  /* III. Error Rate -> Accuracy (0..100) */
  uint32_t tot = m->laser_hits_run + m->laser_miss_run;
  m->laser_acc_pct = tot > 0u ? (m->laser_hits_run * 100u) / tot : 100u;

  /* Feed SIMD-vectorized Bayesian/EWMA mastery analyzer (accuracy at selected SLOW/MED/FAST WPM) */
  bc_record_letter_hit(m, ch, (float)speed * 0.01f, (float)timing * 0.01f);

  /* Laser Burst power-up is disabled in Quick Fox (BC_MODE_PANGRAM) */
  if (m->save.game_mode == BC_MODE_PANGRAM) {
    m->laser_charge = 0.0f;
    m->laser_overdrive_ms = 0.0f;
    return;
  }

  /* Charge Laser Burst reactor from weighted Timing (40%) + Speed (35%) + Accuracy (25%) */
  float composite = 0.40f * (float)timing + 0.35f * (float)speed + 0.25f * (float)m->laser_acc_pct;
  float gain = composite * 0.21f; /* ~5 clean fast accurate clears = 100% burst */
  m->laser_charge = bc_clampf(m->laser_charge + gain, 0.0f, 100.0f);
  if (m->laser_charge >= 100.0f) {
    bc_trigger_laser_burst(m);
  }
}

static void bc_laser_on_miss(bc_machine_t *m, uint32_t ch) {
  m->laser_miss_run++;
  uint32_t tot = m->laser_hits_run + m->laser_miss_run;
  m->laser_acc_pct = tot > 0u ? (m->laser_hits_run * 100u) / tot : 100u;
  m->laser_charge = (m->save.game_mode == BC_MODE_PANGRAM) ? 0.0f : bc_clampf(m->laser_charge - 10.0f, 0.0f, 100.0f);
  bc_record_letter_miss(m, ch);
}

void bc_toggle_laser_bar_mode(bc_machine_t *m) {
  if (m->save.game_mode == BC_MODE_PANGRAM) {
    m->save.laser_bar_mode = 0u;
    return;
  }
  m->save.laser_bar_mode = m->save.laser_bar_mode ? 0u : 1u;
}

static void bc_spawn_packet(bc_machine_t *m) {
  if (m->gatekeeper_active || m->save.game_mode == BC_MODE_SHIFT) return;
  bc_level_def_t def = bc_get_level_def(m->level);
  uint32_t max_on = m->level <= 2u ? 5u : 6u;
  if (bc_active_packet_count(m) >= max_on) return;

  int slot = -1;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if ((m->packets[i].flags & BC_PKT_ACTIVE) == 0u) { slot = (int)i; break; }
  }
  if (slot < 0) return;

  uint32_t val = 1u;
  if (m->save.game_mode == BC_MODE_MORSE || m->save.game_mode == BC_MODE_MORSE_RX) {
    uint32_t mastered = bc_mastered_letter_count(m);
    uint32_t pool = bc_koch_pool_size(m->level);
    if (mastered + 4u > pool) {
      pool = mastered + 4u;
      if (pool > 26u) pool = 26u;
    }
    uint32_t best_val = (uint32_t)k_koch_order[bc_rng_u32(m) % pool];
    uint32_t best_score = 0u;
    for (int tries = 0; tries < 8; tries++) {
      uint32_t cand = (uint32_t)k_koch_order[bc_rng_u32(m) % pool];
      if (cand == m->last_spawn_val) continue;
      float prio = (cand >= 'A' && cand <= 'Z') ? m->stat_priority[cand - 'A'] : 0.75f;
      uint32_t w = (uint32_t)(prio * 100.0f) + (bc_rng_u32(m) % 35u);
      if (w > best_score) { best_score = w; best_val = cand; }
    }
    val = best_val;
  } else {
    for (int tries = 0; tries < 8; tries++) {
      if (m->level == 1u) {
        val = k_easy_lv1[bc_rng_u32(m) % 10u];
      } else if (m->level == 2u && bc_rng_f01(m) < 0.65f) {
        val = k_easy_lv2[bc_rng_u32(m) % 12u];
      } else {
        val = 1u + (bc_rng_u32(m) % def.max_val);
      }
      if (val != m->last_spawn_val && val != m->reg) break;
    }
  }

  /* In Random mode only, 16% chance to echo an existing packet for multi-crush chains */
  uint32_t cnt = bc_active_packet_count(m);
  if (m->save.target_mode == 0u && cnt > 0u && bc_rng_f01(m) < 0.16f) {
    uint32_t pick = bc_rng_u32(m) % cnt;
    uint32_t seen = 0;
    for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
      if (m->packets[i].flags & BC_PKT_ACTIVE) {
        if (seen == pick && m->packets[i].val != m->last_spawn_val) {
          val = m->packets[i].val;
          break;
        }
        seen++;
      }
    }
  }
  if (val == m->reg && val > 1u) val = (val ^ 1u) ? (val ^ 1u) : 1u;
  m->last_spawn_val = val;

  float gold_odds = (m->fever_ms > 0.0f ? 0.34f : 0.12f)
                    * (bc_has_passive(m, BC_PASSIVE_GOLD_MAGNET) ? 1.9f : 1.0f);
  uint32_t flags = BC_PKT_ACTIVE;
  if (m->save.hex_mode) flags |= BC_PKT_HEX;
  if (bc_rng_f01(m) < gold_odds) flags |= BC_PKT_GOLDEN;

  bc_packet_t *p = &m->packets[slot];
  p->id = m->next_id++;
  p->flags = flags;
  p->lane = bc_pick_free_lane(m);
  p->val = val;
  p->boss_bits = def.bits;
  p->y = -26.0f;
  p->speed = def.speed * (0.9f + bc_rng_f01(m) * 0.24f);
  p->born_ms = m->now_ms;
  p->scale = 1.0f;
  if (m->save.game_mode == BC_MODE_MORSE_RX) {
    p->speed *= 0.72f;
  }
}

static void bc_spawn_gatekeeper(bc_machine_t *m) {
  bc_level_def_t def = bc_get_level_def(m->level);
  m->gatekeeper_active = 1u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if (m->packets[i].flags & BC_PKT_ACTIVE) {
      bc_burst_particles(m, bc_lane_x(m->packets[i].lane), m->packets[i].y, 0xFFD43BFFu, 12u, 1, 0u);
      m->packets[i].flags = 0u;
    }
  }
  m->reg = 0u;
  m->typed_len = 0u;

  if (m->save.game_mode == BC_MODE_SHIFT) {
    bc_spawn_shift_puzzle(m, 1);
    m->shake_ms = 320.0f; m->shake_mag = 8.0f;
    bc_trigger_shockwave(m, BC_FIELD_W * 0.5f, 70.0f, 440.0f, 180.0f);
    bc_emit_sfx(m, BC_SFX_BOSS_SPAWN, 4u, m->level + 1u);
    return;
  }
  uint32_t val;
  if (m->save.game_mode == BC_MODE_MORSE || m->save.game_mode == BC_MODE_MORSE_RX) {
    uint32_t lo = bc_koch_pool_size(m->level);
    uint32_t hi = bc_koch_pool_size(m->level + 1u);
    if (hi <= lo) lo = 0u;
    val = (uint32_t)k_koch_order[lo + (bc_rng_u32(m) % (hi - lo))];
  } else {
    uint32_t span = def.boss_max >= def.boss_min ? (def.boss_max - def.boss_min + 1u) : 1u;
    val = def.boss_min + (bc_rng_u32(m) % span);
    for (int tries = 0; tries < 10; tries++) {
      uint32_t cand = def.boss_min + (bc_rng_u32(m) % span);
      if (bc_popcount(cand) >= 3u) { val = cand; break; }
    }
  }

  bc_packet_t *p = &m->packets[0];
  p->id = m->next_id++;
  p->flags = BC_PKT_ACTIVE | BC_PKT_BOSS | (m->save.hex_mode ? BC_PKT_HEX : 0u);
  p->lane = 2u;
  p->val = val;
  p->boss_bits = def.boss_bits;
  p->y = -28.0f;
  p->speed = def.speed * 0.62f;
  if (p->speed < 18.0f) p->speed = 18.0f;
  p->born_ms = m->now_ms;
  p->scale = 1.25f;

  m->shake_ms = 320.0f;
  m->shake_mag = 7.0f;
  bc_trigger_shockwave(m, BC_FIELD_W * 0.5f, 40.0f, 420.0f, 160.0f);
  bc_emit_sfx(m, BC_SFX_BOSS_SPAWN, def.boss_bits, m->level + 1u);
}

static void bc_trigger_fever(bc_machine_t *m) {
  m->fever = 100.0f;
  m->fever_ms = 8500.0f;
  m->shake_ms = 360.0f;
  m->shake_mag = 8.0f;
  m->flash_ms = 240.0f;
  bc_trigger_shockwave(m, BC_FIELD_W * 0.5f, m->field_h * 0.5f, 520.0f, 220.0f);
  bc_add_ring(m, BC_FIELD_W * 0.5f, m->field_h * 0.5f, 0xFF3DB4FFu, 280.0f);
  bc_burst_particles(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, 0xFFD43BFFu, 48u, 1, 0u);
  bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.35f, BC_CALL_FEVER, 0u, 0u, 0xFFD43BFFu);
  bc_emit_sfx(m, BC_SFX_FEVER, 0u, 0u);
  bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_SUGAR_FEVER, 1u);
}

static void bc_on_level_up(bc_machine_t *m) {
  m->gatekeeper_active = 0u;
  m->gatekeepers_beaten++;
  m->level++;
  m->level_clears = 0u;
  if (m->level > m->save.best_level) m->save.best_level = m->level;

  m->save.crates += 1u;
  m->save.spins += 1u;
  uint32_t bonus_coins = 80u + m->level * 20u;
  m->save.coins += bonus_coins;
  m->run_coins += bonus_coins;

  m->flash_ms = 320.0f;
  m->shake_ms = 380.0f;
  m->shake_mag = 8.0f;
  bc_trigger_shockwave(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, 560.0f, 240.0f);
  bc_burst_particles(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, 0xFFD43BFFu, 72u, 1, 10u);
  bc_add_ring(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, 0xFFD43BFFu, 280.0f);
  bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.36f, BC_CALL_LEVEL_UP, m->level, bonus_coins, 0xFFD43BFFu);
  bc_emit_sfx(m, BC_SFX_LEVEL_UP, m->level, bonus_coins);

  bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_FIRST_BOSS, 1u);
  if (m->gatekeepers_beaten >= 5u) bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_BOSS_5, 1u);
  if (m->level >= 8u) bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_BYTE_MASTER, 1u);
  if (m->level > 8u) m->run_completed = 1u;
  bc_emit_pgs(m, BC_PGS_CLOUD_SAVE, 0u, 0u);
  m->spawn_timer_ms = 900.0f;
}

static void bc_game_over(bc_machine_t *m) {
  m->phase = BC_PHASE_OVER;
  m->gatekeeper_active = 0u;
  if (m->score > m->save.best_score) m->save.best_score = m->score;
  bc_emit_pgs(m, BC_PGS_SUBMIT_SCORE, m->save.hex_mode * 2u + m->save.target_mode, m->score);
  bc_emit_pgs(m, BC_PGS_CLOUD_SAVE, 0u, 0u);
}

static void bc_on_packet_breach(bc_machine_t *m, const bc_packet_t *p) {
  bc_emit_sfx(m, BC_SFX_DAMAGE, (p->flags & BC_PKT_BOSS) ? 1u : 0u, 0u);
  m->shake_ms = 340.0f;
  m->shake_mag = 9.0f;
  m->chroma_ms = 220.0f;
  m->combo = 0u;
  m->combo_ms = 0.0f;
  bc_burst_particles(m, bc_lane_x(p->lane), m->danger_y, 0xFF3B5CFFu, 32u, 0, 0u);

  if (p->flags & BC_PKT_BOSS) {
    m->gatekeeper_active = 0u;
    m->level_clears = m->level_clears > 3u ? (m->level_clears - 3u) : 0u;
    bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, BC_CALL_BOSS_ESCAPED, 3u, 0u, 0xFF3B5CFFu);
  } else {
    bc_add_floater(m, bc_lane_x(p->lane), m->danger_y - 24.0f, BC_CALL_SHIELD_HIT, 0u, 0u, 0xFF3B5CFFu);
  }
  if (m->shields > 0u) m->shields--;
  if (m->shields == 0u) bc_game_over(m);
}

/* ---------- Core Matching Logic ---------- */
static void bc_spam_cool_on_hit(bc_machine_t *m) {
  m->consec_misses = 0u;
  m->spam_heat -= 28.0f;
  if (m->spam_heat < 0.0f) m->spam_heat = 0.0f;
}

static void bc_spam_trigger_lock(bc_machine_t *m, float lock_ms) {
  m->spam_lock_ms = lock_ms;
  m->spam_heat = 45.0f;
  m->reg = 0u;
  m->typed_len = 0u;
  m->morse_len = 0u;
  m->morse_timeout_ms = 0.0f;
  m->morse_timeout_max_ms = 0.0f;
  m->straight_key_down = 0u;
  m->straight_key_hold_ms = 0.0f;
  m->combo = 0u;
  m->combo_ms = 0.0f;
  m->shake_ms = 220.0f;
  m->shake_mag = 7.0f;
  bc_emit_sfx(m, BC_SFX_WRONG, 0u, 0u);
  bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 34.0f, BC_CALL_SPAM, 0u, 0u, 0xFF2958FFu);
}

/* Returns 1 if input is blocked by anti-spam lockout */
static int bc_spam_check_tap(bc_machine_t *m, float min_gap_ms) {
  if (m->spam_lock_ms > 0.0f) return 1;
  if (m->now_ms <= 0.0f) return 0;
  float gap = m->now_ms - m->last_input_ms;
  m->last_input_ms = m->now_ms;
  if (gap >= 0.0f && gap < min_gap_ms) {
    m->spam_heat += 18.0f;
    if (m->spam_heat >= 100.0f) {
      bc_spam_trigger_lock(m, 1300.0f);
      return 1;
    }
  }
  return 0;
}

static void bc_spam_record_miss(bc_machine_t *m, int is_rx) {
  m->consec_misses++;
  m->spam_heat += (m->consec_misses >= 2u) ? 42.0f : 26.0f;
  if (m->spam_heat >= 100.0f || m->consec_misses >= (is_rx ? 3u : 4u)) {
    bc_spam_trigger_lock(m, is_rx ? 1500.0f : 1200.0f);
  } else if (is_rx && m->consec_misses >= 2u) {
    m->spam_lock_ms = 450.0f;
  }
}

static uint32_t bc_check_matches_internal(bc_machine_t *m, int forced_idx) {
  if (m->phase != BC_PHASE_PLAYING) return 0u;
  int hit_indices[BC_MAX_PACKETS];
  uint32_t hit_count = 0u;

  if (forced_idx >= 0 && (m->packets[forced_idx].flags & BC_PKT_ACTIVE)) {
    hit_indices[hit_count++] = forced_idx;
  } else if (m->save.target_mode == 1u) {
    int act = bc_active_target_idx(m);
    if (act >= 0 && m->packets[act].val == m->reg) {
      hit_indices[hit_count++] = act;
    }
  } else {
    for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
      if ((m->packets[i].flags & BC_PKT_ACTIVE) && m->packets[i].val == m->reg) {
        hit_indices[hit_count++] = (int)i;
      }
    }
  }
  if (hit_count == 0u) return 0u;
  bc_spam_cool_on_hit(m);

  int cleared_boss = 0;
  float last_px = BC_FIELD_W * 0.5f;
  float last_py = m->field_h * 0.5f;

  for (uint32_t hi = 0; hi < hit_count; hi++) {
    bc_packet_t *p = &m->packets[hit_indices[hi]];
    float px = bc_lane_x(p->lane);
    float py = p->y;
    last_px = px; last_py = py;
    int is_boss = (p->flags & BC_PKT_BOSS) != 0u;
    int is_gold = (p->flags & BC_PKT_GOLDEN) != 0u;
    uint32_t col = is_boss ? 0xFFD43BFFu : (is_gold ? 0xFFE44DFFu : bc_top_bit_color(p->val));

    if (m->save.game_mode == BC_MODE_MORSE && !is_boss) {
      uint32_t zlen = bc_morse_zap_powerup(m, p->val, px, py, col, 1);
      if (zlen >= 3u) m->score += (zlen == 3u ? 80u : (zlen == 4u ? 240u : 420u));
    } else {
      bc_add_laser(m, BC_FIELD_W * 0.5f, m->field_h - 8.0f, px, py, col);
      uint32_t coin_fx = is_boss ? 16u : (is_gold ? 10u : (hit_count > 1u ? 6u : 3u));
      bc_burst_particles(m, px, py, col, is_boss ? 120u : (hit_count > 1u ? 72u : 52u), is_boss || hit_count > 1u || m->fever_ms > 0.0f, coin_fx);
      bc_add_ring(m, px, py, col, is_boss ? 240.0f : 135.0f);
      bc_add_ring(m, px, py, 0xFFFFFFFFu, is_boss ? 150.0f : 78.0f);
    }

    float elapsed = m->now_ms - p->born_ms;
    float since_last = m->now_ms - m->last_kill_ms;
    if (since_last < elapsed) elapsed = since_last;
    if (elapsed < 150.0f) elapsed = 150.0f;
    if (elapsed < m->fastest_ms) m->fastest_ms = elapsed;

    float timing_mult = 1.0f;
    uint32_t timing_tier = 0u;
    if (elapsed < 1100.0f) {
      timing_mult = bc_has_passive(m, BC_PASSIVE_FAST_BONUS) ? 3.5f : 3.0f;
      timing_tier = 3u;
    } else if (elapsed < 2000.0f) {
      timing_mult = bc_has_passive(m, BC_PASSIVE_FAST_BONUS) ? 2.3f : 2.0f;
      timing_tier = 2u;
    } else if (elapsed < 3200.0f) {
      timing_mult = 1.5f;
      timing_tier = 1u;
    }

    m->combo++;
    if (m->combo > m->max_combo) m->max_combo = m->combo;
    m->combo_ms = m->combo_max_ms;
    m->total_clears++;

    uint32_t combo_mult = 1u + (m->combo / 2u);
    if (combo_mult > 20u) combo_mult = 20u;
    uint32_t fever_mult = (m->fever_ms > 0.0f ? 2u : 1u) * (m->laser_overdrive_ms > 0.0f ? 2u : 1u);
    float prism_mult = bc_has_passive(m, BC_PASSIVE_PRISM_FX) ? 1.1f : 1.0f;
    uint32_t boss_mult = is_boss ? 5u : 1u;
    float base_pts = (float)((60u + m->level * 25u) * boss_mult);
    uint32_t pts = (uint32_t)(base_pts * (float)combo_mult * timing_mult * (float)fever_mult
                              * prism_mult * (float)(hit_count > 1u ? hit_count : 1u));
    m->score += pts;

    uint32_t coins = (is_gold ? 18u : 4u) * fever_mult + (timing_tier >= 2u ? 4u : 0u) + (is_boss ? 50u : 0u);
    if (hit_count > 1u) coins += 12u * hit_count;
    m->save.coins += coins;
    m->run_coins += coins;
    if (is_gold) bc_emit_sfx(m, BC_SFX_COIN, coins, 0u);

    if (m->fever_ms <= 0.0f) {
      float f_gain = (float)(9u + timing_tier * 3u + (hit_count > 1u ? 10u : 0u))
                     * (bc_has_passive(m, BC_PASSIVE_FEVER_FAST) ? 1.28f : 1.0f);
      m->fever += f_gain;
      if (m->fever >= 100.0f) bc_trigger_fever(m);
    }
    bc_laser_on_hit(m, p->val, elapsed);

    if (m->combo > 0u && (m->combo % 10u) == 0u) {
      m->save.spins++;
      bc_add_floater(m, BC_FIELD_W * 0.5f, 76.0f, BC_CALL_FREE_SPIN, m->combo, 0u, 0xFF79D1FFu);
      bc_emit_sfx(m, BC_SFX_COIN, m->combo, 1u);
    }

    uint32_t call_code = BC_CALL_PTS;
    if (is_boss) call_code = BC_CALL_BOSS_CRUSHED;
    else if (hit_count > 1u) call_code = BC_CALL_MULTI;
    else if (m->combo >= 4u) {
      uint32_t ci = m->combo / 3u;
      if (ci > 6u) ci = 6u;
      call_code = BC_CALL_SWEET + ci;
    }
    bc_add_floater(m, px, py - 10.0f, call_code, hit_count > 1u ? hit_count : pts, timing_tier, col);

    if (m->total_clears == 1u) bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_FIRST_CRUSH, 1u);
    if (m->combo == 10u) bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_CHAIN_10, 1u);
    if (m->combo == 25u) bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_CHAIN_25, 1u);

    if (is_boss) cleared_boss = 1;
    else m->level_clears++;

    uint32_t sfx_arg1 = (m->save.game_mode == BC_MODE_MORSE) ? (10u + (uint32_t)bc_morse_lookup(p->val)->len) : timing_tier;
    bc_emit_sfx(m, BC_SFX_MATCH, m->combo, sfx_arg1);
    p->flags = 0u;
  }

  /* Over-the-top impact juice: hit-stop + shockwave + chromatic aberration */
  if (hit_count > 1u || cleared_boss) {
    bc_emit_sfx(m, BC_SFX_MULTI_KILL, hit_count, 0u);
    m->hitstop_ms = cleared_boss ? 65.0f : 34.0f;
    m->shake_ms = cleared_boss ? 420.0f : 290.0f;
    m->shake_mag = cleared_boss ? 14.0f : 9.0f;
    m->flash_ms = cleared_boss ? 280.0f : 160.0f;
    bc_trigger_shockwave(m, last_px, last_py, 540.0f, 260.0f);
  } else {
    m->shake_ms = 140.0f;
    m->shake_mag = 4.5f;
    m->flash_ms = 75.0f;
    bc_trigger_shockwave(m, last_px, last_py, 360.0f, 145.0f);
  }

  m->reg = 0u;
  m->typed_len = 0u;
  m->last_kill_ms = m->now_ms;

  if (cleared_boss) {
    bc_on_level_up(m);
  } else {
    bc_level_def_t def = bc_get_level_def(m->level);
    if (!m->gatekeeper_active && m->level_clears >= def.clears - 1u) {
      bc_spawn_gatekeeper(m);
    }
  }
  if (m->score > m->save.best_score) m->save.best_score = m->score;
  return hit_count;
}

/* ---------- Public Pure C99 API ---------- */
void bc_init(bc_machine_t *m, uint32_t seed) {
  bc_zero(m, (uint32_t)sizeof(*m));
  bc_rng_seed(m, seed ? seed : 0x51F15EEDu);
  m->phase = BC_PHASE_TITLE;
  m->level = 1u;
  m->shields = 3u;
  m->max_shields = 3u;
  m->combo_max_ms = 4200.0f;
  m->fastest_ms = 999999.0f;
  m->field_h = 330.0f;
  m->danger_y = 288.0f;
  m->next_id = 1u;
  m->pwr[BC_PWR_EMP] = 2u;
  m->pwr[BC_PWR_FREEZE] = 1u;
  m->pwr[BC_PWR_ZAP] = 1u;
  m->pwr[BC_PWR_FEVER] = 1u;
  m->save.best_level = 1u;
  m->save.coins = 60u;
  m->save.spins = 1u;
  m->save.crates = 1u;
  m->save.sound_on = 1u;
  m->save.music_on = 1u;
  m->save.hex_mode = 0u;
  m->save.target_mode = 0u;
  m->save.morse_speed = BC_MORSE_MED;
  m->save.morse_key_mode = 0u;
  m->form_score_pct = 100u;
  m->difficulty_mult = 1.0f;
  m->run_completed = 0u;
  m->obs_count = 0u;
  bc_analyzer_hydrate_weights(m);
  bc_pangram_load(m, 0u);
}

void bc_start_run(bc_machine_t *m) {
  m->phase = BC_PHASE_PLAYING;
  m->run_completed = 0u;
  m->obs_count = 0u;
  if (m->difficulty_mult < 0.85f || m->difficulty_mult > 2.2f) m->difficulty_mult = 1.0f;
  m->reg = 0u;
  m->typed_len = 0u;
  m->score = 0u;
  m->run_coins = 0u;
  {
    uint32_t mastered = bc_mastered_letter_count(m);
    uint32_t start_lv = 1u;
    if (m->save.game_mode == BC_MODE_MORSE || m->save.game_mode == BC_MODE_MORSE_RX) {
      start_lv = 1u + (mastered / 4u);
      if (start_lv > 8u) start_lv = 8u;
    }
    m->level = start_lv;
  }
  m->level_clears = 0u;
  m->laser_charge = 0.0f;
  m->laser_overdrive_ms = 0.0f;
  m->laser_timing_pct = 100u;
  m->laser_speed_pct = 100u;
  m->laser_acc_pct = 100u;
  m->laser_hits_run = 0u;
  m->laser_miss_run = 0u;
  m->laser_bursts_fired = 0u;
  m->gatekeeper_active = 0u;
  m->gatekeepers_beaten = 0u;
  m->max_shields = bc_has_passive(m, BC_PASSIVE_SHIELD_PLUS) ? 4u : 3u;
  m->shields = m->max_shields;
  m->combo = 0u;
  m->max_combo = 0u;
  m->combo_ms = 0.0f;
  m->combo_max_ms = bc_has_passive(m, BC_PASSIVE_COMBO_EXT) ? 5600.0f : 4200.0f;
  m->fever = 0.0f;
  m->fever_ms = 0.0f;
  m->freeze_ms = 0.0f;
  m->last_kill_ms = m->now_ms;
  m->fastest_ms = 999999.0f;
  m->total_clears = 0u;
  m->spawn_timer_ms = 450.0f;
  m->shake_ms = 0.0f;
  m->hitstop_ms = 0.0f;
  m->chroma_ms = 0.0f;
  m->flash_ms = 0.0f;
  m->shock_ms = 0.0f;

  m->pwr[BC_PWR_EMP] = 2u;
  m->pwr[BC_PWR_FREEZE] = bc_has_passive(m, BC_PASSIVE_FROST_CAP) ? 2u : 1u;
  m->pwr[BC_PWR_ZAP] = 1u;
  m->pwr[BC_PWR_FEVER] = 1u;

  m->morse_len = 0u;
  m->morse_timeout_ms = 0.0f;
  m->morse_timeout_max_ms = 0.0f;
  m->straight_key_down = 0u;
  m->straight_key_hold_ms = 0.0f;
  m->scope_pulse_ms = 0.0f;
  m->scope_pulse_grade = 1u;
  m->form_score_pct = 100u;
  m->last_form_grade = 0u;
  m->spam_heat = 0.0f;
  m->spam_lock_ms = 0.0f;
  m->last_input_ms = -1000.0f;
  m->consec_misses = 0u;
  bc_zero(m->scope_env, (uint32_t)sizeof(m->scope_env));
  bc_zero(m->scope_grade, (uint32_t)sizeof(m->scope_grade));
  m->scope_head = 0u;
  m->scope_win_state = BC_WIN_IDLE;
  m->scope_win_elapsed_ms = 0.0f;
  m->scope_win_dur_ms = bc_scope_window_dur_ms(m);
  m->scope_win_hold_ms = 0.0f;
  m->scope_win_cursor = 0u;
  m->scope_sample_accum_ms = 0.0f;
  m->morse_gap_ms = 0.0f;
  m->scope_gap_ms = 0.0f;
  m->scope_q_head = 0u;
  m->scope_q_tail = 0u;
  bc_zero(m->scope_frames, (uint32_t)sizeof(m->scope_frames));
  bc_zero(m->morse_buf, (uint32_t)sizeof(m->morse_buf));
  bc_zero(m->rx_choices, (uint32_t)sizeof(m->rx_choices));
  m->rx_choice_count = 0u;
  m->rx_last_pkt_id = 0u;
  m->rx_replay_ms = 0.0f;
  bc_zero(m->shift_rows, (uint32_t)sizeof(m->shift_rows));
  m->shift_row_count = 0u;
  m->shift_sel = 0u;
  m->shift_target = 0u;
  m->shift_ms = 0.0f;
  m->shift_max_ms = 14000.0f;

  bc_zero(m->packets, (uint32_t)sizeof(m->packets));
  bc_zero(m->lasers, (uint32_t)sizeof(m->lasers));
  bc_zero(m->particles, (uint32_t)sizeof(m->particles));
  bc_zero(m->rings, (uint32_t)sizeof(m->rings));
  bc_zero(m->floaters, (uint32_t)sizeof(m->floaters));

  if (m->save.game_mode == BC_MODE_SHIFT) {
    bc_spawn_shift_puzzle(m, 0);
  } else if (m->save.game_mode == BC_MODE_PANGRAM) {
    {
      uint32_t mastered = bc_mastered_letter_count(m);
      uint32_t start_drill = mastered / 2u;
      if (start_drill >= BC_PANGRAM_COUNT) start_drill = BC_PANGRAM_COUNT - 1u;
      bc_pangram_load(m, start_drill);
    }
  } else {
    bc_spawn_packet(m);
    bc_spawn_packet(m);
  }
  m->form_strictness = bc_compute_strictness(m);
  bc_build_gpu_frame(m);
}

void bc_set_field_height(bc_machine_t *m, float field_h) {
  float h = bc_clampf(field_h, 280.0f, 760.0f);
  m->field_h = h;
  m->danger_y = h - 42.0f;
}

static void bc_reparse_typed(bc_machine_t *m) {
  uint32_t w = bc_enabled_bits(m);
  uint32_t val = 0u;
  for (uint32_t i = 0; i < w; i++) {
    uint32_t bit = (i < m->typed_len && m->typed_bits[i] == (uint8_t)'1') ? 1u : 0u;
    val = (val << 1) | bit;
  }
  m->reg = val & ((1u << w) - 1u);
}

void bc_flip_bit(bc_machine_t *m, uint32_t bit) {
  if (m->phase != BC_PHASE_PLAYING) return;
  if (bit >= bc_enabled_bits(m)) return;
  if (bc_spam_check_tap(m, 95.0f)) return;
  m->typed_len = 0u;
  m->reg ^= (1u << bit);
  uint32_t is_on = (m->reg >> bit) & 1u;
  bc_emit_sfx(m, is_on ? BC_SFX_BIT_ON : BC_SFX_BIT_OFF, bit, is_on);
  bc_check_matches_internal(m, -1);
}

void bc_type_bit(bc_machine_t *m, uint32_t bit_val) {
  if (m->phase != BC_PHASE_PLAYING) return;
  if (bc_spam_check_tap(m, 28.0f)) return;
  uint32_t w = bc_enabled_bits(m);
  if (m->typed_len >= w) return;
  m->typed_bits[m->typed_len++] = bit_val ? (uint8_t)'1' : (uint8_t)'0';
  bc_reparse_typed(m);
  bc_emit_sfx(m, BC_SFX_TYPE_KEY, m->reg, m->typed_len);
}

void bc_backspace(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return;
  if (m->typed_len > 0u) {
    m->typed_len--;
    bc_reparse_typed(m);
    bc_emit_sfx(m, BC_SFX_CLEAR, 1u, 0u);
  } else if (m->reg != 0u) {
    bc_clear_reg(m);
  }
}

void bc_tab_nibble(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return;
  uint32_t w = bc_enabled_bits(m);
  if (w == 8u) {
    if (m->typed_len < 4u) {
      while (m->typed_len < 4u) m->typed_bits[m->typed_len++] = (uint8_t)'0';
      bc_reparse_typed(m);
    } else if (m->typed_len > 4u && m->typed_len < 8u) {
      while (m->typed_len < 8u) m->typed_bits[m->typed_len++] = (uint8_t)'0';
      bc_reparse_typed(m);
    }
  } else if (m->typed_len > 0u && m->typed_len < 4u) {
    while (m->typed_len < 4u) m->typed_bits[m->typed_len++] = (uint8_t)'0';
    bc_reparse_typed(m);
  }
  bc_emit_sfx(m, BC_SFX_TAB_HOP, m->typed_len, w);
}

void bc_esc_delete_nibble(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return;
  if (m->typed_len > 4u) {
    m->typed_len = 4u;
    bc_reparse_typed(m);
    bc_emit_sfx(m, BC_SFX_CLEAR, 2u, 0u);
  } else if (m->typed_len > 0u) {
    m->typed_len = 0u;
    m->reg = 0u;
    bc_emit_sfx(m, BC_SFX_CLEAR, 0u, 0u);
  } else if (m->reg != 0u) {
    if (bc_enabled_bits(m) == 8u && (m->reg & 0x0Fu) != 0u && (m->reg & 0xF0u) != 0u) {
      m->reg &= 0xF0u;
      bc_emit_sfx(m, BC_SFX_CLEAR, 2u, 0u);
    } else {
      bc_clear_reg(m);
    }
  }
}

void bc_clear_reg(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return;
  m->reg = 0u;
  m->typed_len = 0u;
  m->morse_len = 0u;
  m->morse_timeout_ms = 0.0f;
  m->morse_timeout_max_ms = 0.0f;
  bc_emit_sfx(m, BC_SFX_CLEAR, 0u, 0u);
}

uint32_t bc_submit_encoder(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return 0u;
  if (m->typed_len == 0u && m->reg == 0u) return 0u;
  uint32_t hits = bc_check_matches_internal(m, -1);
  if (hits > 0u) return hits;

  /* Wrong! */
  uint32_t wrong_val = m->reg;
  m->combo = 0u;
  m->combo_ms = 0.0f;
  m->shake_ms = 180.0f;
  m->shake_mag = 5.0f;
  m->chroma_ms = 140.0f;
  bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 26.0f, BC_CALL_MISS, wrong_val, 0u, 0xFF3B5CFFu);
  bc_emit_sfx(m, BC_SFX_WRONG, wrong_val, 0u);
  m->typed_len = 0u;
  m->reg = 0u;
  return 0u;
}

uint32_t bc_use_powerup(bc_machine_t *m, uint32_t kind) {
  if (m->phase != BC_PHASE_PLAYING || kind >= 4u) return 0u;
  if (m->pwr[kind] == 0u) return 0u;

  if (kind == BC_PWR_EMP) {
    m->pwr[BC_PWR_EMP]--;
    bc_emit_sfx(m, BC_SFX_PWR_EMP, 0u, 0u);
    m->shake_ms = 300.0f;
    m->shake_mag = 8.0f;
    bc_trigger_shockwave(m, BC_FIELD_W * 0.5f, m->danger_y, 460.0f, 180.0f);
    bc_add_ring(m, BC_FIELD_W * 0.5f, m->danger_y, 0xFFD43BFFu, 300.0f);
    int lowest = bc_active_target_idx(m);
    for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
      if (m->packets[i].flags & BC_PKT_ACTIVE) {
        m->packets[i].y -= 95.0f;
        if (m->packets[i].y < -10.0f) m->packets[i].y = -10.0f;
      }
    }
    if (lowest >= 0) {
      if ((m->packets[lowest].flags & BC_PKT_BOSS) == 0u) {
        bc_check_matches_internal(m, lowest);
      } else {
        bc_add_floater(m, bc_lane_x(m->packets[lowest].lane), m->packets[lowest].y,
                       BC_CALL_EMP_PUSH, 0u, 0u, 0xFFD43BFFu);
      }
    }
  } else if (kind == BC_PWR_FREEZE) {
    m->pwr[BC_PWR_FREEZE]--;
    m->freeze_ms = 6000.0f;
    bc_emit_sfx(m, BC_SFX_PWR_FREEZE, 0u, 0u);
    bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.42f, BC_CALL_FREEZE, 0u, 0u, 0x18E6FFFFu);
  } else if (kind == BC_PWR_ZAP) {
    int lowest = bc_active_target_idx(m);
    if (lowest < 0) return 0u;
    m->pwr[BC_PWR_ZAP]--;
    bc_emit_sfx(m, BC_SFX_PWR_ZAP, 0u, 0u);
    m->reg = m->packets[lowest].val;
    bc_check_matches_internal(m, lowest);
  } else if (kind == BC_PWR_FEVER) {
    m->pwr[BC_PWR_FEVER]--;
    bc_trigger_fever(m);
  }
  return 1u;
}

void bc_toggle_hex_mode(bc_machine_t *m) {
  m->save.hex_mode = m->save.hex_mode ? 0u : 1u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    if (m->packets[i].flags & BC_PKT_ACTIVE) {
      if (m->save.hex_mode) m->packets[i].flags |= BC_PKT_HEX;
      else m->packets[i].flags &= ~BC_PKT_HEX;
    }
  }
}

void bc_toggle_target_mode(bc_machine_t *m) {
  m->save.target_mode = m->save.target_mode ? 0u : 1u;
}

void bc_set_paused(bc_machine_t *m, uint32_t paused) {
  if (paused && m->phase == BC_PHASE_PLAYING) { bc_analyzer_recompute_simd(m); m->phase = BC_PHASE_PAUSED; }
  else if (!paused && m->phase == BC_PHASE_PAUSED) m->phase = BC_PHASE_PLAYING;
}

/* ---------- 3-Reel Slot Machine & Crackable Loot Crates ---------- */
uint32_t bc_spin_slots(bc_machine_t *m, uint32_t use_coins) {
  if (use_coins) {
    if (m->save.coins < 60u) return 0u;
    m->save.coins -= 60u;
  } else {
    if (m->save.spins == 0u) return 0u;
    m->save.spins--;
  }
  float luck = bc_has_passive(m, BC_PASSIVE_SLOT_LUCK) ? 0.20f : 0.0f;
  float roll = bc_rng_f01(m);
  uint32_t a, b, c;
  if (roll < 0.24f + luck) {
    a = bc_rng_u32(m) % 6u; b = a; c = a;
    m->last_slot_tier = 2u;
    bc_emit_sfx(m, BC_SFX_JACKPOT, a, 0u);
    if (a == 0u) {
      m->save.crates += 2u; m->save.coins += 500u;
      bc_emit_pgs(m, BC_PGS_UNLOCK_ACH, BC_ACH_MYTHIC_JACKPOT, 1u);
    } else if (a == 1u) { m->save.crates += 2u; }
    else if (a == 2u) { m->pwr[BC_PWR_EMP] += 3u; m->pwr[BC_PWR_ZAP] += 2u; }
    else if (a == 3u) { m->pwr[BC_PWR_FREEZE] += 3u; m->pwr[BC_PWR_FEVER] += 2u; }
    else if (a == 4u) { m->save.coins += 250u; if (m->shields < m->max_shields) m->shields++; }
    else { m->pwr[BC_PWR_FEVER] += 3u; m->save.coins += 200u; }
  } else if (roll < 0.72f + luck * 0.5f) {
    a = bc_rng_u32(m) % 6u; b = a;
    c = (a + 1u + (bc_rng_u32(m) % 5u)) % 6u;
    m->last_slot_tier = 1u;
    bc_emit_sfx(m, BC_SFX_SLOT_WIN, a, 0u);
    if (a == 0u || a == 1u) m->save.crates += 1u;
    else if (a == 2u) { m->pwr[BC_PWR_EMP] += 1u; m->pwr[BC_PWR_ZAP] += 1u; }
    else if (a == 3u) m->pwr[BC_PWR_FREEZE] += 1u;
    else if (a == 5u) m->pwr[BC_PWR_FEVER] += 1u;
    else m->save.coins += 90u;
  } else {
    a = 4u; b = 2u; c = 3u;
    m->last_slot_tier = 0u;
    m->save.coins += 25u;
    bc_emit_sfx(m, BC_SFX_COIN, 25u, 0u);
  }
  m->last_slot_syms[0] = a;
  m->last_slot_syms[1] = b;
  m->last_slot_syms[2] = c;
  bc_emit_pgs(m, BC_PGS_CLOUD_SAVE, 0u, 0u);
  return 1u;
}

uint32_t bc_tap_crate(bc_machine_t *m) {
  if (m->save.crates == 0u) return 0u;
  m->crate_taps++;
  if (m->crate_taps < 3u) {
    bc_emit_sfx(m, BC_SFX_CRATE_TAP, m->crate_taps, 0u);
    return m->crate_taps;
  }
  m->crate_taps = 0u;
  m->save.crates--;
  m->save.total_crates_opened++;
  bc_emit_sfx(m, BC_SFX_CRATE_OPEN, 0u, 0u);

  uint32_t locked[8];
  uint32_t ln = 0u;
  for (uint32_t i = 0; i < 8u; i++) {
    if (((m->save.passives_mask >> i) & 1u) == 0u) locked[ln++] = i;
  }
  if (ln > 0u && bc_rng_f01(m) < 0.72f) {
    uint32_t pick = locked[bc_rng_u32(m) % ln];
    m->save.passives_mask |= (1u << pick);
    m->last_crate_passive = pick;
    if (pick == 0u) { m->max_shields = 4u; if (m->shields < 4u) m->shields++; }
    if (pick == 1u) m->combo_max_ms = 5600.0f;
  } else {
    m->last_crate_passive = 255u;
    m->pwr[BC_PWR_EMP] += 2u;
    m->pwr[BC_PWR_FREEZE] += 1u;
    m->pwr[BC_PWR_ZAP] += 1u;
    m->pwr[BC_PWR_FEVER] += 1u;
    m->save.coins += 140u;
    m->save.spins += 1u;
  }
  bc_emit_pgs(m, BC_PGS_CLOUD_SAVE, 0u, 0u);
  return 3u;
}

uint32_t bc_buy_crate(bc_machine_t *m) {
  if (m->save.coins < 120u) return 0u;
  m->save.coins -= 120u;
  m->save.crates++;
  bc_emit_sfx(m, BC_SFX_COIN, 120u, 0u);
  bc_emit_pgs(m, BC_PGS_CLOUD_SAVE, 0u, 0u);
  return 1u;
}


/* ---------- Mode Switching, Morse Crush & Shift Crush (Assembler) ---------- */
void bc_set_game_mode(bc_machine_t *m, uint32_t mode) {
  if (mode > BC_MODE_PANGRAM) mode = BC_MODE_BINARY;
  m->save.game_mode = mode;
  m->morse_len = 0u;
  m->typed_len = 0u;
  m->reg = 0u;
  if (m->phase == BC_PHASE_PLAYING) {
    bc_start_run(m);
  } else {
    bc_build_gpu_frame(m);
  }
}

static float bc_morse_group_timeout_ms(const bc_machine_t *m) {
  if (m->save.itu_strict_mode) return bc_morse_unit_ms(m) * 3.0f;
  float base = (m->save.morse_speed == BC_MORSE_SLOW) ? 950.0f
             : (m->save.morse_speed == BC_MORSE_FAST ? 480.0f : 680.0f);
  if (m->form_strictness >= 3u) base *= 0.82f;
  else if (m->form_strictness == 2u) base *= 0.90f;
  return base;
}

static uint32_t bc_pangram_target_char(const bc_machine_t *m) {
  if (m->pangram_pos >= m->pangram_len) return 0u;
  return (uint32_t)m->pangram_text[m->pangram_pos];
}

static void bc_pangram_mistake(bc_machine_t *m) {
  bc_scope_win_close(m, BC_WIN_FAIL, 0u);
  m->morse_len = 0u;
  m->morse_timeout_ms = 0.0f;
  m->morse_timeout_max_ms = 0.0f;
  m->combo = 0u;
  m->combo_ms = 0.0f;
  if (m->shields > 0u) m->shields--;
  if (m->shields == 0u) {
    /* All 3 shields spent: restart current drill with 3 fresh shields */
    m->pangram_pos = 0u;
    while (m->pangram_pos < m->pangram_len && m->pangram_text[m->pangram_pos] == (uint8_t)' ') {
      m->pangram_pos++;
    }
    m->level_clears = 0u;
    m->shields = m->max_shields > 0u ? m->max_shields : 3u;
    m->shake_ms = 260.0f;
    m->shake_mag = 10.0f;
    bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.32f, BC_CALL_RESTART, 0u, 0u, 0xFF2958FFu);
  } else {
    /* Stay on current letter and show remaining lives */
    m->shake_ms = 170.0f;
    m->shake_mag = 6.5f;
    bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.32f, BC_CALL_RESTART, m->shields, 0u, 0xFF9F1CFFu);
  }
  bc_laser_on_miss(m, bc_pangram_target_char(m));
  m->pangram_pacer_pos = (float)m->pangram_pos;
  bc_emit_sfx(m, BC_SFX_WRONG, 0u, 0u);
  bc_spam_record_miss(m, 0);
}

/* Morse Charge-Up Zap Power-Up: scales beam count, explosion, fever, shake, splash push & score by code length (1..5) */
static uint32_t bc_morse_zap_powerup(bc_machine_t *m, uint32_t ch, float tx, float ty, uint32_t col, int allow_emp_splash) {
  uint32_t len = (uint32_t)bc_morse_lookup(ch)->len;
  if (len < 1u) len = 1u;
  if (len > 5u) len = 5u;

  float dock_x = BC_FIELD_W * 0.5f;
  float dock_y = m->field_h - 8.0f;

  if (len == 1u) {
    /* Little zap (E, T) */
    bc_add_laser(m, dock_x, dock_y, tx, ty, col);
    bc_burst_particles(m, tx, ty, col, 14u, 0, 1u);
    bc_add_ring(m, tx, ty, col, 56.0f);
  } else if (len == 2u) {
    /* Dual spark (A, I, M, N) */
    bc_add_laser(m, dock_x, dock_y, tx, ty, col);
    bc_burst_particles(m, tx, ty, col, 28u, 0, 2u);
    bc_add_ring(m, tx, ty, col, 96.0f);
    bc_trigger_shockwave(m, tx, ty, 120.0f, 55.0f);
    if (m->shake_mag < 2.5f) { m->shake_ms = 90.0f; m->shake_mag = 2.5f; }
  } else if (len == 3u) {
    /* Super zap (K, S, O, R, D, G, U, W) */
    bc_add_laser(m, dock_x - 14.0f, dock_y, tx, ty, col);
    bc_add_laser(m, dock_x + 14.0f, dock_y, tx, ty, 0xFFFFFFFFu);
    bc_burst_particles(m, tx, ty, col, 50u, 1, 3u);
    bc_add_ring(m, tx, ty, col, 150.0f);
    bc_add_ring(m, tx, ty, 0xFFFFFFFFu, 80.0f);
    bc_trigger_shockwave(m, tx, ty, 220.0f, 95.0f);
    if (m->shake_mag < 5.5f) { m->shake_ms = 140.0f; m->shake_mag = 5.5f; }
  } else {
    /* Massive 4+ code Mega-Zap Power-Up (Y, Q, H, X, Z, V, F, L, P, J, B, C, digits) */
    uint32_t extra = (len >= 5u) ? 1u : 0u;
    bc_add_laser(m, dock_x - 30.0f, dock_y, tx, ty, 0xFFD43BFFu);
    bc_add_laser(m, dock_x,         dock_y, tx, ty, 0xFFFFFFFFu);
    bc_add_laser(m, dock_x + 30.0f, dock_y, tx, ty, col);
    if (extra) bc_add_laser(m, dock_x - 52.0f, dock_y, tx, ty, 0x00FFE6FFu);
    bc_burst_particles(m, tx, ty, col, 82u + extra * 22u, 1, 5u + extra * 2u);
    bc_add_ring(m, tx, ty, 0xFFD43BFFu, 220.0f + (float)extra * 40.0f);
    bc_add_ring(m, tx, ty, 0xFFFFFFFFu, 124.0f);
    bc_trigger_shockwave(m, tx, ty, 340.0f + (float)extra * 60.0f, 155.0f);
    m->shake_ms = 230.0f;
    m->shake_mag = 9.5f + (float)extra * 2.5f;
    m->chroma_ms = 190.0f;
    m->flash_ms = 115.0f;
    bc_add_floater(m, tx, ty - 42.0f, BC_CALL_MEGA_ZAP, len, 0u, 0xFFD43BFFu);
  }

  float fever_add = (len == 1u) ? 2.0f : (len == 2u ? 5.0f : (len == 3u ? 9.0f : (len == 4u ? 16.0f : 22.0f)));
  if (m->fever_ms <= 0.0f) {
    m->fever += fever_add;
    if (m->fever >= 100.0f) bc_trigger_fever(m);
  }

  if (allow_emp_splash && len >= 3u) {
    float push = (len == 3u) ? 24.0f : (len == 4u ? 52.0f : 74.0f);
    for (uint32_t i = 0u; i < BC_MAX_PACKETS; i++) {
      if ((m->packets[i].flags & BC_PKT_ACTIVE) == 0u) continue;
      m->packets[i].y -= push;
      if (m->packets[i].y < 24.0f) m->packets[i].y = 24.0f;
    }
  }

  return len;
}

static void bc_pangram_hit(bc_machine_t *m, uint32_t ch) {
  bc_spam_cool_on_hit(m);
  float cx = BC_FIELD_W * 0.32f;
  float cy = m->field_h * 0.45f;
  uint32_t col = bc_top_bit_color(ch);
  m->combo++;
  if (m->combo > m->max_combo) m->max_combo = m->combo;
  m->combo_ms = m->combo_max_ms;
  m->total_clears++;
  uint32_t zlen = bc_morse_zap_powerup(m, ch, cx, cy, col, 0);
  uint32_t len_mult = (zlen == 1u) ? 100u : (zlen == 2u ? 120u : (zlen == 3u ? 150u : (zlen == 4u ? 200u : 250u)));
  uint32_t pts = ((120u + m->combo * 15u) * len_mult) / 100u;
  if (m->fever_ms > 0.0f) pts *= 2u;
  if (m->laser_overdrive_ms > 0.0f) pts *= 2u;
  if (m->last_form_grade == 1u) pts = (pts * 5u) / 4u;
  m->score += pts;
  m->save.coins += (zlen >= 4u) ? 4u : 2u;
  m->run_coins += (zlen >= 4u) ? 4u : 2u;
  if (m->score > m->save.best_score) m->save.best_score = m->score;
  bc_emit_sfx(m, BC_SFX_MATCH, m->combo, 10u + zlen);
  bc_add_floater(m, cx, cy - 22.0f, BC_CALL_PTS, pts, zlen, col);
  {
    float el = m->now_ms - m->last_kill_ms;
    if (el < 120.0f) el = 120.0f;
    m->last_kill_ms = m->now_ms;
    bc_laser_on_hit(m, ch, el);
  }

  m->pangram_pos++;
  while (m->pangram_pos < m->pangram_len && m->pangram_text[m->pangram_pos] == (uint8_t)' ') {
    m->pangram_pos++;
  }
  m->level_clears = m->pangram_pos;
  if (m->pangram_pos >= m->pangram_len) {
    uint32_t cur_stage = m->pangram_idx / BC_PANGRAM_STAGE_SIZE;
    uint32_t in_stage = m->pangram_idx % BC_PANGRAM_STAGE_SIZE;
    m->level++;
    if (m->level > m->save.best_level) m->save.best_level = m->level;
    m->save.crates++;
    m->save.spins++;
    bc_trigger_fever(m);
    bc_emit_sfx(m, BC_SFX_LEVEL_UP, m->level, 0u);
    bc_add_floater(m, cx, cy - 38.0f, BC_CALL_LEVEL_UP, m->level, 0u, 0xFFD43BFFu);
    if (in_stage == BC_PANGRAM_STAGE_SIZE - 1u) {
      m->pangram_stage_mask |= (1u << cur_stage);
    }
    if (m->pangram_idx + 1u >= BC_PANGRAM_COUNT) {
      /* All 3 Stages (48/48) cleared — Entry-Level CW Operator Test PASSED! */
      m->run_completed = 1u;
      m->phase = BC_PHASE_COMPLETED;
      bc_trigger_shockwave(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, 640.0f, 280.0f);
      bc_burst_particles(m, BC_FIELD_W * 0.5f, m->field_h * 0.42f, 0x00FF59FFu, 96u, 1, 14u);
      bc_emit_pgs(m, BC_PGS_SUBMIT_SCORE, 0u, m->score);
      bc_emit_pgs(m, BC_PGS_CLOUD_SAVE, 0u, 0u);
    } else {
      bc_pangram_load(m, m->pangram_idx + 1u);
    }
  }
}

static void bc_morse_submit_elem(bc_machine_t *m, uint32_t is_dah, int emit_audio) {
  if (m->phase != BC_PHASE_PLAYING) return;
  if (m->save.game_mode != BC_MODE_MORSE && m->save.game_mode != BC_MODE_PANGRAM) return;
  if (m->spam_lock_ms > 0.0f) return; /* never punish fast CW keying; only block during miss-spam lockout */
  if (m->morse_len >= 6u) m->morse_len = 0u;
  if (m->scope_win_state != BC_WIN_OPEN) {
    bc_scope_win_open(m);
  } else if (m->save.itu_strict_mode && m->morse_len > 0u && emit_audio) {
    float unit = bc_morse_unit_ms(m);
    float max_gap = (bc_compute_strictness(m) >= 2u) ? (unit * 1.85f) : (unit * 2.40f);
    if (m->morse_gap_ms > max_gap) {
      if (m->save.game_mode == BC_MODE_PANGRAM) {
        bc_pangram_mistake(m);
      } else {
        bc_scope_win_close(m, BC_WIN_FAIL, 0u);
        m->morse_len = 0u;
        m->combo = 0u;
        m->combo_ms = 0.0f;
        bc_emit_sfx(m, BC_SFX_WRONG, 0u, 0u);
        bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 26.0f, BC_CALL_WIN_MISS, 0u, 0u, 0xFF2958FFu);
      }
      return;
    }
  }
  m->morse_gap_ms = 0.0f;
  m->morse_buf[m->morse_len++] = is_dah ? (uint8_t)'-' : (uint8_t)'.';
  {
    uint32_t ch_col = (m->morse_len >= 4u) ? 0xFFD43BFFu : (m->morse_len == 3u ? 0xFF3DB4FFu : 0x00FFE6FFu);
    bc_burst_particles(m, BC_FIELD_W * 0.5f, m->field_h - 12.0f, ch_col, 4u + m->morse_len * 4u, m->morse_len >= 3u, 0u);
  }
  if (emit_audio) {
    float unit = bc_morse_unit_ms(m);
    bc_emit_sfx(m, is_dah ? BC_SFX_MORSE_DAH : BC_SFX_MORSE_DIT, m->morse_len, 0u);
    if (m->scope_pulse_ms <= 0.0f && m->scope_gap_ms <= 0.0f) {
      m->scope_pulse_ms = is_dah ? (unit * 3.0f) : unit;
      m->scope_pulse_grade = 1u;
    } else if (((m->scope_q_tail + 1u) & 7u) != m->scope_q_head) {
      m->scope_q_is_dah[m->scope_q_tail & 7u] = (uint8_t)(is_dah ? 1u : 0u);
      m->scope_q_tail = (m->scope_q_tail + 1u) & 7u;
    }
  }

  if (m->save.game_mode == BC_MODE_PANGRAM) {
    uint32_t tgt = bc_pangram_target_char(m);
    if (tgt != 0u && bc_morse_match_buf(m, tgt)) {
      m->morse_len = 0u;
      m->morse_timeout_ms = 0.0f;
      m->morse_timeout_max_ms = 0.0f;
      bc_scope_win_close(m, BC_WIN_PASS, is_dah);
      bc_pangram_hit(m, tgt);
    } else if (tgt != 0u && bc_morse_is_strict_prefix(m, tgt)) {
      /* Capture window sweep IS the deadline for completing the letter */
      m->morse_timeout_ms = 0.0f;
      m->morse_timeout_max_ms = 0.0f;
    } else {
      bc_morse_commit(m);
    }
    return;
  }

  int match_idx = -1;
  int has_longer_prefix = 0;
  uint32_t seq_id = (m->save.target_mode == 1u) ? bc_active_target_id(m) : 0u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    const bc_packet_t *p = &m->packets[i];
    if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
    if (seq_id != 0u && p->id != seq_id) continue;
    if (bc_morse_match_buf(m, p->val)) match_idx = (int)i;
    if (bc_morse_is_strict_prefix(m, p->val)) has_longer_prefix = 1;
  }

  if (match_idx >= 0 && !has_longer_prefix) {
    m->reg = m->packets[match_idx].val;
    bc_check_matches_internal(m, -1);
    m->morse_len = 0u;
    m->morse_timeout_ms = 0.0f;
    m->morse_timeout_max_ms = 0.0f;
    bc_scope_win_close(m, BC_WIN_PASS, is_dah);
  } else if (match_idx < 0 && !has_longer_prefix) {
    bc_morse_commit(m);
  } else if (match_idx >= 0) {
    /* Ambiguous prefix (matches a short letter AND a longer letter): auto-commit after group gap */
    float to = bc_morse_group_timeout_ms(m);
    m->morse_timeout_ms = to;
    m->morse_timeout_max_ms = to;
  } else {
    /* Pure prefix (waiting for more dits/dahs): capture window sweep IS the deadline */
    m->morse_timeout_ms = 0.0f;
    m->morse_timeout_max_ms = 0.0f;
  }
}

void bc_morse_tap(bc_machine_t *m, uint32_t is_dah) {
  m->last_form_grade = 1u;
  bc_morse_submit_elem(m, is_dah, 1);
}

void bc_morse_key_down(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return;
  if (m->save.game_mode != BC_MODE_MORSE && m->save.game_mode != BC_MODE_PANGRAM) return;
  if (m->spam_lock_ms > 0.0f) return;
  if (m->scope_win_state != BC_WIN_OPEN) {
    bc_scope_win_open(m);
  } else if (m->save.itu_strict_mode && m->morse_len > 0u) {
    float unit = bc_morse_unit_ms(m);
    float max_gap = (bc_compute_strictness(m) >= 2u) ? (unit * 1.85f) : (unit * 2.40f);
    if (m->morse_gap_ms > max_gap) {
      if (m->save.game_mode == BC_MODE_PANGRAM) bc_pangram_mistake(m);
      else {
        bc_scope_win_close(m, BC_WIN_FAIL, 0u);
        m->morse_len = 0u;
        m->combo = 0u;
        m->combo_ms = 0.0f;
        bc_emit_sfx(m, BC_SFX_WRONG, 0u, 0u);
        bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 26.0f, BC_CALL_WIN_MISS, 0u, 0u, 0xFF2958FFu);
      }
      return;
    }
  }
  m->morse_gap_ms = 0.0f;
  m->straight_key_down = 1u;
  m->straight_key_hold_ms = 0.0f;
}

void bc_morse_key_up(bc_machine_t *m) {
  if (!m->straight_key_down) return;
  m->straight_key_down = 0u;
  float hold = m->straight_key_hold_ms;
  m->straight_key_hold_ms = 0.0f;
  if (hold < 12.0f) return;

  float unit = bc_morse_unit_ms(m);
  uint32_t is_dah = (hold >= unit * 2.0f) ? 1u : 0u;
  float ideal = is_dah ? (unit * 3.0f) : unit;
  float diff = hold > ideal ? (hold - ideal) : (ideal - hold);
  float err = diff / ideal;

  uint32_t strict = bc_compute_strictness(m);
  m->form_strictness = strict;
  uint32_t grade = 1u;
  int reject = 0;

  if (m->save.itu_strict_mode) {
    float max_err = (strict == 0u) ? 0.55f : (strict == 1u ? 0.42f : (strict == 2u ? 0.32f : 0.24f));
    if (err > max_err) { grade = 3u; reject = 1; }
    else grade = (err < max_err * 0.65f) ? 1u : 2u;
  } else if (strict == 0u) {
    grade = (err < 0.55f) ? 1u : 2u;
  } else if (strict == 1u) {
    grade = (err < 0.40f) ? 1u : 2u;
  } else if (strict == 2u) {
    if ((hold >= unit * 1.60f && hold <= unit * 2.35f) || err > 0.72f) { grade = 3u; reject = 1; }
    else grade = (err < 0.34f) ? 1u : 2u;
  } else {
    if ((!is_dah && (hold < unit * 0.45f || hold > unit * 1.55f)) || (is_dah && (hold < unit * 2.25f || hold > unit * 4.25f))) {
      grade = 3u; reject = 1;
    } else {
      grade = (err < 0.28f) ? 1u : 2u;
    }
  }

  m->last_form_grade = grade;
  m->scope_pulse_grade = grade;
  uint32_t target_pct = (grade == 1u) ? 100u : (grade == 2u ? 72u : 25u);
  m->form_score_pct = (m->form_score_pct * 3u + target_pct) / 4u;

  if (reject) {
    if (m->save.game_mode == BC_MODE_PANGRAM) {
      bc_pangram_mistake(m);
      return;
    }
    bc_scope_win_close(m, BC_WIN_FAIL, 0u);
    m->morse_len = 0u;
    m->morse_timeout_ms = 0.0f;
    m->morse_timeout_max_ms = 0.0f;
    m->combo = 0u;
    m->combo_ms = 0.0f;
    bc_emit_sfx(m, BC_SFX_WRONG, 0u, 0u);
    bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 26.0f, BC_CALL_MISS, 0u, 0u, 0xFF2958FFu);
    return;
  }

  bc_morse_submit_elem(m, is_dah, 0);
}

uint32_t bc_morse_commit(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING) return 0u;
  if (m->save.game_mode != BC_MODE_MORSE && m->save.game_mode != BC_MODE_PANGRAM) return 0u;
  if (m->morse_len == 0u) return 0u;
  if (m->save.game_mode == BC_MODE_PANGRAM) {
    uint32_t tgt = bc_pangram_target_char(m);
    int ok = (tgt != 0u && bc_morse_match_buf(m, tgt)) ? 1 : 0;
    m->morse_len = 0u;
    m->morse_timeout_ms = 0.0f;
    m->morse_timeout_max_ms = 0.0f;
    if (ok) { bc_pangram_hit(m, tgt); return 1u; }
    bc_pangram_mistake(m);
    return 0u;
  }
  int match_idx = -1;
  uint32_t seq_id = (m->save.target_mode == 1u) ? bc_active_target_id(m) : 0u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    const bc_packet_t *p = &m->packets[i];
    if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
    if (seq_id != 0u && p->id != seq_id) continue;
    if (bc_morse_match_buf(m, p->val)) { match_idx = (int)i; break; }
  }
  m->morse_len = 0u;
  m->morse_timeout_ms = 0.0f;
  m->morse_timeout_max_ms = 0.0f;
  if (match_idx >= 0) {
    bc_scope_win_close(m, BC_WIN_PASS, 0u);
    m->reg = m->packets[match_idx].val;
    return bc_check_matches_internal(m, -1);
  }
  bc_scope_win_close(m, BC_WIN_FAIL, 0u);
  bc_emit_sfx(m, BC_SFX_WRONG, 0u, 0u);
  bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 26.0f, BC_CALL_MISS, 0u, 0u, 0xFF5A7AFFu);
  bc_spam_record_miss(m, 0);
  bc_laser_on_miss(m, 0u);
  return 0u;
}


static void bc_refresh_rx_choices(bc_machine_t *m, uint32_t target_ch) {
  uint32_t pool = bc_koch_pool_size(m->level + (m->gatekeeper_active ? 1u : 0u));
  if (pool < 4u) pool = 4u;
  uint32_t want = pool <= 4u ? 4u : 8u;
  uint8_t list[8];
  uint32_t n = 0u;
  list[n++] = (uint8_t)target_ch;

  /* Pick distinct decoys from the active Koch pool */
  for (int tries = 0; tries < 96 && n < want; tries++) {
    uint8_t cand = k_koch_order[bc_rng_u32(m) % pool];
    int dup = 0;
    for (uint32_t i = 0; i < n; i++) if (list[i] == cand) { dup = 1; break; }
    if (!dup) list[n++] = cand;
  }
  /* Sort alphabetically for fast mobile scanning */
  for (uint32_t i = 0; i < n; i++) {
    for (uint32_t j = i + 1u; j < n; j++) {
      if (list[j] < list[i]) { uint8_t tmp = list[i]; list[i] = list[j]; list[j] = tmp; }
    }
  }
  for (uint32_t i = 0; i < n; i++) m->rx_choices[i] = list[i];
  m->rx_choice_count = n;
}

static float bc_rx_replay_interval_ms(const bc_machine_t *m) {
  if (m->save.morse_speed == BC_MORSE_SLOW) return 3800.0f;
  if (m->save.morse_speed == BC_MORSE_FAST) return 1800.0f;
  return 2500.0f;
}

void bc_set_morse_speed(bc_machine_t *m, uint32_t speed) {
  m->save.morse_speed = speed % 3u;
  if (m->save.game_mode == BC_MODE_MORSE_RX && m->phase == BC_PHASE_PLAYING) {
    bc_morse_rx_replay(m);
  }
}

static void bc_sync_morse_rx_target(bc_machine_t *m, float dt_ms) {
  if (m->save.game_mode != BC_MODE_MORSE_RX || m->phase != BC_PHASE_PLAYING) return;
  int idx = bc_active_target_idx(m);
  if (idx < 0) return;
  const bc_packet_t *p = &m->packets[idx];
  if (p->id != m->rx_last_pkt_id) {
    m->rx_last_pkt_id = p->id;
    bc_refresh_rx_choices(m, p->val);
    bc_emit_sfx(m, BC_SFX_MORSE_PLAY, p->val, bc_morse_code_for_char(p->val));
    m->rx_replay_ms = bc_rx_replay_interval_ms(m);
  } else {
    m->rx_replay_ms -= dt_ms;
    if (m->rx_replay_ms <= 0.0f) {
      bc_emit_sfx(m, BC_SFX_MORSE_PLAY, p->val, bc_morse_code_for_char(p->val));
      m->rx_replay_ms = bc_rx_replay_interval_ms(m);
    }
  }
}

void bc_morse_rx_replay(bc_machine_t *m) {
  if (m->save.game_mode != BC_MODE_MORSE_RX || m->phase != BC_PHASE_PLAYING) return;
  int idx = bc_active_target_idx(m);
  if (idx < 0) return;
  const bc_packet_t *p = &m->packets[idx];
  bc_emit_sfx(m, BC_SFX_MORSE_PLAY, p->val, bc_morse_code_for_char(p->val));
  m->rx_replay_ms = bc_rx_replay_interval_ms(m);
}

uint32_t bc_morse_rx_guess(bc_machine_t *m, uint32_t ch) {
  if (m->save.game_mode != BC_MODE_MORSE_RX || m->phase != BC_PHASE_PLAYING) return 0u;
  if (bc_spam_check_tap(m, 140.0f)) return 0u;
  int idx = bc_active_target_idx(m);
  if (idx < 0) return 0u;
  if (m->packets[idx].val == ch) {
    m->reg = ch;
    uint32_t killed = bc_check_matches_internal(m, idx);
    m->rx_last_pkt_id = 0u;
    bc_sync_morse_rx_target(m, 0.0f);
    return killed;
  }
  /* Wrong guess: buzz, break combo, feed anti-spam filter, replay CW so ear learns it! */
  m->combo = 0u;
  m->combo_ms = 0.0f;
  m->shake_ms = 140.0f; m->shake_mag = 5.0f;
  bc_emit_sfx(m, BC_SFX_WRONG, ch, 0u);
  bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 26.0f, BC_CALL_MISS, ch, 0u, 0xFF5A7AFFu);
  bc_laser_on_miss(m, m->packets[idx].val);
  bc_spam_record_miss(m, 1);
  bc_morse_rx_replay(m);
  return 0u;
}

static void bc_update_shift_reg(bc_machine_t *m) {
  uint32_t acc = 0u;
  for (uint32_t i = 0; i < m->shift_row_count; i++) acc |= (m->shift_rows[i].value & 0xFFu);
  m->reg = acc;
}

static void bc_spawn_shift_puzzle(bc_machine_t *m, int is_boss) {
  uint32_t rows = (is_boss || m->level >= 3u) ? 4u : 3u;
  m->shift_row_count = rows;
  m->shift_sel = 0u;
  bc_zero(m->shift_rows, (uint32_t)sizeof(m->shift_rows));

  static const uint32_t k_masks_3[3] = { 0xE0u, 0x1Cu, 0x03u };
  static const uint32_t k_masks_4[4] = { 0xC0u, 0x30u, 0x0Cu, 0x03u };
  uint32_t layout_rot = bc_rng_u32(m) & 7u;
  uint32_t target = 0u;

  for (uint32_t i = 0; i < rows; i++) {
    uint32_t base_mask = (rows == 4u) ? k_masks_4[i] : k_masks_3[i];
    uint32_t pat = base_mask;
    if (m->level >= 2u && (bc_rng_u32(m) & 1u) == 0u) {
      uint32_t masked = base_mask & (0x55u + (bc_rng_u32(m) & 0xAAu));
      if (masked != 0u) pat = masked;
    }
    uint32_t tmask = bc_rol8(pat, layout_rot);
    uint32_t scramble = 1u + (bc_rng_u32(m) % 7u);
    uint32_t val = bc_rol8(tmask, scramble);
    if (val == tmask) val = bc_rol8(tmask, 1u);

    m->shift_rows[i].target_mask = tmask;
    m->shift_rows[i].value = val;
    m->shift_rows[i].color_rgba = k_shift_row_colors[i & 3u];
    m->shift_rows[i].shift_delta = 0;
    target |= tmask;
  }
  m->shift_target = target;
  float base_t = is_boss ? 18000.0f : (15500.0f - (float)(m->level - 1u) * 850.0f);
  if (base_t < 8500.0f) base_t = 8500.0f;
  m->shift_max_ms = base_t;
  m->shift_ms = base_t;
  bc_update_shift_reg(m);
}

static int bc_shift_is_aligned(const bc_machine_t *m) {
  if (m->shift_row_count == 0u) return 0;
  for (uint32_t i = 0; i < m->shift_row_count; i++) {
    if (m->shift_rows[i].value != m->shift_rows[i].target_mask) return 0;
  }
  return 1;
}

void bc_shift_select(bc_machine_t *m, uint32_t row) {
  if (m->save.game_mode != BC_MODE_SHIFT || m->shift_row_count == 0u) return;
  m->shift_sel = row % m->shift_row_count;
  bc_emit_sfx(m, BC_SFX_TAB_HOP, m->shift_sel, 0u);
}

void bc_shift_slide(bc_machine_t *m, uint32_t row, int32_t dir) {
  if (m->phase != BC_PHASE_PLAYING || m->save.game_mode != BC_MODE_SHIFT) return;
  if (row >= m->shift_row_count) row = m->shift_sel;
  if (row >= m->shift_row_count) return;
  m->shift_sel = row;
  bc_shift_row_t *r = &m->shift_rows[row];
  if (dir < 0) {
    r->value = bc_rol8(r->value, 1u);
    r->shift_delta--;
  } else {
    r->value = bc_ror8(r->value, 1u);
    r->shift_delta++;
  }
  bc_update_shift_reg(m);
  bc_emit_sfx(m, BC_SFX_SHIFT_SLIDE, row, dir < 0 ? 0u : 1u);

  if (r->value == r->target_mask) {
    bc_emit_sfx(m, BC_SFX_BIT_ON, row + 4u, 0u);
    if (bc_shift_is_aligned(m)) {
      bc_shift_fuse(m);
      return;
    }
    for (uint32_t k = 1u; k < m->shift_row_count; k++) {
      uint32_t nxt = (row + k) % m->shift_row_count;
      if (m->shift_rows[nxt].value != m->shift_rows[nxt].target_mask) {
        m->shift_sel = nxt;
        break;
      }
    }
  }
}

uint32_t bc_shift_fuse(bc_machine_t *m) {
  if (m->phase != BC_PHASE_PLAYING || m->save.game_mode != BC_MODE_SHIFT) return 0u;
  if (!bc_shift_is_aligned(m)) {
    bc_emit_sfx(m, BC_SFX_WRONG, 0u, 0u);
    m->shake_ms = 140.0f; m->shake_mag = 5.0f;
    bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, BC_CALL_MISS, m->reg, 0u, 0xFF5A7AFFu);
    return 0u;
  }

  int is_boss = m->gatekeeper_active != 0u;
  float cy = m->field_h * 0.48f;
  for (uint32_t i = 0; i < m->shift_row_count; i++) {
    float ry = 108.0f + (float)i * 58.0f;
    bc_add_laser(m, 40.0f, ry, BC_FIELD_W - 40.0f, ry, m->shift_rows[i].color_rgba);
    bc_burst_particles(m, BC_FIELD_W * 0.5f, ry, m->shift_rows[i].color_rgba, is_boss ? 36u : 22u, 1, 2u);
  }
  bc_add_ring(m, BC_FIELD_W * 0.5f, cy, 0x00FFE6FFu, 220.0f);
  bc_add_ring(m, BC_FIELD_W * 0.5f, cy, 0xFFD43BFFu, 140.0f);
  m->hitstop_ms = is_boss ? 65.0f : 32.0f;
  m->shake_ms = is_boss ? 420.0f : 260.0f;
  m->shake_mag = is_boss ? 13.0f : 8.0f;
  m->flash_ms = is_boss ? 280.0f : 150.0f;
  bc_trigger_shockwave(m, BC_FIELD_W * 0.5f, cy, 520.0f, 240.0f);
  bc_emit_sfx(m, BC_SFX_SHIFT_FUSE, m->combo + 1u, is_boss ? 1u : 0u);

  m->combo++;
  if (m->combo > m->max_combo) m->max_combo = m->combo;
  m->combo_ms = m->combo_max_ms;
  m->total_clears++;

  float ratio = m->shift_max_ms > 0.0f ? (m->shift_ms / m->shift_max_ms) : 0.5f;
  uint32_t timing_tier = ratio > 0.65f ? 3u : (ratio > 0.4f ? 2u : 1u);
  uint32_t combo_mult = 1u + (m->combo / 2u);
  if (combo_mult > 20u) combo_mult = 20u;
  uint32_t mult = combo_mult * (m->fever_ms > 0.0f ? 2u : 1u);
  uint32_t pts = (180u + m->level * 60u) * mult * (is_boss ? 4u : 1u);
  m->score += pts;
  uint32_t coins = (12u + timing_tier * 4u + (is_boss ? 50u : 0u)) * (m->fever_ms > 0.0f ? 2u : 1u);
  m->save.coins += coins;
  m->run_coins += coins;
  if (m->score > m->save.best_score) m->save.best_score = m->score;

  if (m->fever_ms <= 0.0f) {
    m->fever += 20.0f * (bc_has_passive(m, BC_PASSIVE_FEVER_FAST) ? 1.28f : 1.0f);
    if (m->fever >= 100.0f) bc_trigger_fever(m);
  }
  bc_add_floater(m, BC_FIELD_W * 0.5f, cy - 20.0f, is_boss ? BC_CALL_BOSS_CRUSHED : BC_CALL_PTS, pts, coins, 0x00FFE6FFu);

  if (is_boss) {
    bc_on_level_up(m);
    bc_spawn_shift_puzzle(m, 0);
  } else {
    m->level_clears++;
    if (m->level_clears >= bc_level_clears_target(m->level) / 2u) {
      bc_spawn_gatekeeper(m);
    } else {
      bc_spawn_shift_puzzle(m, 0);
    }
  }
  bc_emit_pgs(m, BC_PGS_SUBMIT_SCORE, 0u, m->score);
  return 1u;
}

/* ---------- Main Fixed-Step Tick + GPU Instance Quad Builder ---------- */
void bc_step(bc_machine_t *m, float dt_ms) {
  if (dt_ms < 0.0f) dt_ms = 0.0f;
  if (dt_ms > 50.0f) dt_ms = 50.0f;
  m->now_ms += dt_ms;

  /* Beat-synced pulse oscillator locked to current soundtrack BPM */
  float bps = bc_current_bpm(m) / 60.0f;
  m->beat_phase += (dt_ms * 0.001f) * bps;
  while (m->beat_phase >= 1.0f) m->beat_phase -= 1.0f;

  if (m->shake_ms > 0.0f) { m->shake_ms -= dt_ms; if (m->shake_ms < 0.0f) m->shake_ms = 0.0f; }
  if (m->chroma_ms > 0.0f) { m->chroma_ms -= dt_ms; if (m->chroma_ms < 0.0f) m->chroma_ms = 0.0f; }
  if (m->flash_ms > 0.0f) { m->flash_ms -= dt_ms; if (m->flash_ms < 0.0f) m->flash_ms = 0.0f; }
  if (m->shock_ms > 0.0f) { m->shock_ms -= dt_ms; if (m->shock_ms < 0.0f) m->shock_ms = 0.0f; }

  float sim_dt = dt_ms;
  if (m->hitstop_ms > 0.0f) {
    m->hitstop_ms -= dt_ms;
    if (m->hitstop_ms < 0.0f) m->hitstop_ms = 0.0f;
    sim_dt = dt_ms * 0.12f; /* juicy slow-mo micro hit-stop */
  }

  if (m->phase == BC_PHASE_PLAYING) {
    if (m->freeze_ms > 0.0f) { m->freeze_ms -= sim_dt; if (m->freeze_ms < 0.0f) m->freeze_ms = 0.0f; }
    if (m->laser_overdrive_ms > 0.0f) {
      m->laser_overdrive_ms -= sim_dt;
      if (m->laser_overdrive_ms < 0.0f) m->laser_overdrive_ms = 0.0f;
    }
    if (m->fever_ms > 0.0f) {
      m->fever_ms -= sim_dt;
      if (m->fever_ms <= 0.0f) { m->fever_ms = 0.0f; m->fever = 0.0f; }
    }
    if (m->combo > 0u) {
      m->combo_ms -= sim_dt;
      if (m->combo_ms <= 0.0f) { m->combo = 0u; m->combo_ms = 0.0f; }
    }

    if (m->save.game_mode == BC_MODE_PANGRAM && m->save.pangram_pacer && m->pangram_len > 0u) {
      if (m->pangram_pacer_pos < (float)m->pangram_pos) {
        m->pangram_pacer_pos = (float)m->pangram_pos;
      }
      /* Start scrolling once the player keys the first element */
      if (m->pangram_pos > 0u || m->morse_len > 0u || m->pangram_pacer_pos > 0.01f) {
        uint32_t pidx = (uint32_t)m->pangram_pacer_pos;
        uint8_t pch = (pidx < m->pangram_len) ? m->pangram_text[pidx] : (uint8_t)'E';
        float itu_u = (pch == (uint8_t)' ') ? 4.0f : ((float)bc_letter_itu_units((uint32_t)pch) + 3.0f);
        float dmult = (m->difficulty_mult >= 0.85f && m->difficulty_mult <= 2.2f) ? m->difficulty_mult : 1.0f;
        float char_ms = (itu_u * bc_morse_unit_ms(m)) / dmult;
        if (char_ms < 68.0f) char_ms = 68.0f;
        m->pangram_pacer_pos += sim_dt / char_ms;
        if (m->pangram_pacer_pos > (float)m->pangram_len) {
          m->pangram_pacer_pos = (float)m->pangram_len;
        }
        /* Falling > 2.5 chars behind the ITU-R WPM pacer costs 1 shield and resyncs */
        if (m->pangram_pacer_pos - (float)m->pangram_pos > 2.5f) {
          bc_pangram_mistake(m);
        }
      }
    }

    if (m->save.game_mode == BC_MODE_SHIFT) {
      if (m->freeze_ms <= 0.0f && m->shift_ms > 0.0f) {
        m->shift_ms -= sim_dt * (m->fever_ms > 0.0f ? 0.55f : 1.0f);
        if (m->shift_ms <= 0.0f) {
          m->shift_ms = 0.0f;
          m->combo = 0u;
          m->combo_ms = 0.0f;
          if (m->shields > 0u) m->shields--;
          bc_emit_sfx(m, BC_SFX_DAMAGE, m->shields, 0u);
          m->shake_ms = 320.0f; m->shake_mag = 10.0f; m->chroma_ms = 200.0f;
          bc_add_floater(m, BC_FIELD_W * 0.5f, m->field_h * 0.45f, BC_CALL_SHIELD_HIT, 0u, 0u, 0xFF3D77FFu);
          if (m->shields == 0u) {
            m->phase = BC_PHASE_OVER;
            if (m->score > m->save.best_score) m->save.best_score = m->score;
            bc_emit_pgs(m, BC_PGS_SUBMIT_SCORE, 0u, m->score);
            bc_emit_pgs(m, BC_PGS_CLOUD_SAVE, 0u, 0u);
          } else {
            bc_spawn_shift_puzzle(m, m->gatekeeper_active != 0u);
          }
        }
      }
    }
    bc_level_def_t def = bc_get_level_def(m->level);
    if (m->save.game_mode != BC_MODE_SHIFT && m->save.game_mode != BC_MODE_PANGRAM && !m->gatekeeper_active && m->freeze_ms <= 0.0f) {
      m->spawn_timer_ms -= sim_dt;
      if (m->spawn_timer_ms <= 0.0f) {
        bc_spawn_packet(m);
        m->spawn_timer_ms = def.spawn_ms * (m->fever_ms > 0.0f ? 0.85f : 1.0f);
      }
    }

    if (m->spam_lock_ms > 0.0f) {
      m->spam_lock_ms -= dt_ms;
      if (m->spam_lock_ms < 0.0f) m->spam_lock_ms = 0.0f;
    }
    if (m->spam_heat > 0.0f) {
      m->spam_heat -= dt_ms * 0.022f;
      if (m->spam_heat < 0.0f) m->spam_heat = 0.0f;
    }
    m->form_strictness = bc_compute_strictness(m);
    if (m->straight_key_down) {
      m->straight_key_hold_ms += dt_ms;
    }
    if (m->scope_pulse_ms > 0.0f) {
      m->scope_pulse_ms -= dt_ms;
      if (m->scope_pulse_ms <= 0.0f) {
        m->scope_pulse_ms = 0.0f;
        if (m->scope_q_head != m->scope_q_tail) {
          float g = bc_morse_unit_ms(m) * 0.85f;
          m->scope_gap_ms = g > 24.0f ? g : 24.0f;
        }
      }
    } else if (m->scope_gap_ms > 0.0f) {
      m->scope_gap_ms -= dt_ms;
      if (m->scope_gap_ms <= 0.0f) {
        m->scope_gap_ms = 0.0f;
        if (m->scope_q_head != m->scope_q_tail) {
          uint32_t q_dah = (uint32_t)m->scope_q_is_dah[m->scope_q_head & 7u];
          m->scope_q_head = (m->scope_q_head + 1u) & 7u;
          float unit = bc_morse_unit_ms(m);
          m->scope_pulse_ms = q_dah ? (unit * 3.0f) : unit;
          m->scope_pulse_grade = 1u;
        }
      }
    }
    {
      /* Continuous rolling RF waveform (exact 2400ms / 256 = 9.375ms per sample) */
      uint32_t keyed = (m->straight_key_down != 0u || m->scope_pulse_ms > 0.0f) ? 1u : 0u;
      if (!keyed && m->scope_win_state == BC_WIN_OPEN && m->morse_len > 0u) {
        m->morse_gap_ms += dt_ms;
      }
      uint8_t env_val = keyed ? 255u : 0u;
      float unit = bc_morse_unit_ms(m);
      uint8_t grd_val = keyed ? (uint8_t)(m->straight_key_down ? (m->straight_key_hold_ms > unit * 4.2f ? 2u : 1u) : m->scope_pulse_grade) : 0u;
      const float ms_per_sample = BC_SCOPE_SPAN_MS / (float)BC_SCOPE_SAMPLES;
      m->scope_sample_accum_ms += dt_ms;
      while (m->scope_sample_accum_ms >= ms_per_sample) {
        m->scope_sample_accum_ms -= ms_per_sample;
        m->scope_head = (m->scope_head + 1u) % BC_SCOPE_SAMPLES;
        m->scope_env[m->scope_head] = env_val;
        m->scope_grade[m->scope_head] = grd_val;
      }

      /* Advance all rolling capture frames left -> right WITH the waveform */
      if (m->save.game_mode == BC_MODE_MORSE || m->save.game_mode == BC_MODE_PANGRAM) {
        for (uint32_t fi = 0u; fi < BC_MAX_SCOPE_FRAMES; fi++) {
          bc_scope_frame_t *fr = &m->scope_frames[fi];
          if (fr->state == BC_WIN_IDLE) continue;
          fr->start_age += dt_ms;
          if (fr->state == BC_WIN_OPEN) {
            fr->end_age = 0.0f;
            m->scope_win_elapsed_ms = fr->start_age;
            if (fr->start_age >= fr->dur_ms) {
              m->straight_key_down = 0u;
              m->straight_key_hold_ms = 0.0f;
              if (m->save.game_mode == BC_MODE_PANGRAM) {
                bc_pangram_mistake(m);
              } else {
                uint32_t hit = bc_morse_commit(m);
                if (!hit) {
                  bc_scope_win_close(m, BC_WIN_FAIL, 0u);
                  m->combo = 0u;
                  m->combo_ms = 0.0f;
                  m->shake_ms = 220.0f;
                  m->shake_mag = 8.0f;
                  bc_add_floater(m, BC_FIELD_W * 0.5f, m->danger_y - 44.0f, BC_CALL_WIN_MISS, 0u, 0u, 0xFF2958FFu);
                }
              }
            }
          } else {
            fr->end_age += dt_ms;
            if (fr->end_age > BC_SCOPE_SPAN_MS) {
              fr->state = BC_WIN_IDLE;
              fr->start_age = 0.0f;
              fr->end_age = 0.0f;
            }
          }
        }
      }
    }
    if ((m->save.game_mode == BC_MODE_MORSE || m->save.game_mode == BC_MODE_PANGRAM)
        && !m->straight_key_down && m->morse_len > 0u && m->morse_timeout_ms > 0.0f) {
      m->morse_timeout_ms -= dt_ms;
      if (m->morse_timeout_ms <= 0.0f) {
        m->morse_timeout_ms = 0.0f;
        bc_morse_commit(m);
      }
    }
    bc_sync_morse_rx_target(m, sim_dt);
    float dmult = (m->difficulty_mult >= 0.85f && m->difficulty_mult <= 2.2f) ? m->difficulty_mult : 1.0f;
    float speed_scale = m->freeze_ms > 0.0f ? 0.0f : ((m->fever_ms > 0.0f ? 0.55f : 1.0f) * dmult);
    float height_scale = m->field_h / 330.0f;
    for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
      bc_packet_t *p = &m->packets[i];
      if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
      p->y += (p->speed * height_scale * speed_scale * sim_dt) / 1000.0f;
      if (p->y >= m->danger_y) {
        bc_packet_t copy = *p;
        p->flags = 0u;
        bc_on_packet_breach(m, &copy);
      }
    }
  }

  /* Update lasers, rings, particles (including magnetic coins!), floaters */
  for (uint32_t i = 0; i < BC_MAX_LASERS; i++) {
    if (!m->lasers[i].active) continue;
    m->lasers[i].life_ms += dt_ms;
    if (m->lasers[i].life_ms >= m->lasers[i].max_ms) m->lasers[i].active = 0u;
  }
  for (uint32_t i = 0; i < BC_MAX_RINGS; i++) {
    if (!m->rings[i].active) continue;
    m->rings[i].life_ms += dt_ms;
    if (m->rings[i].life_ms >= m->rings[i].max_ms) m->rings[i].active = 0u;
  }
  for (uint32_t i = 0; i < BC_MAX_PARTICLES; i++) {
    bc_particle_t *pt = &m->particles[i];
    if (!pt->active) continue;
    pt->life_ms += dt_ms;
    if (pt->life_ms >= pt->max_ms) { pt->active = 0u; continue; }
    float s = dt_ms * 0.001f;
    if (pt->kind == BC_PT_COIN) {
      /* Curve magnetically toward top-left coin counter */
      float tx = BC_FIELD_W * 0.36f;
      float ty = -18.0f;
      float t = pt->life_ms / pt->max_ms;
      float pull = 6.0f + t * 24.0f;
      pt->vx += (tx - pt->x) * pull * s;
      pt->vy += (ty - pt->y) * pull * s;
      pt->vx *= 0.94f;
      pt->vy *= 0.94f;
    } else {
      pt->vy += 320.0f * s;
    }
    pt->x += pt->vx * s;
    pt->y += pt->vy * s;
    pt->rot += pt->vrot * s;
  }
  for (uint32_t i = 0; i < BC_MAX_FLOATERS; i++) {
    if (!m->floaters[i].active) continue;
    m->floaters[i].life_ms += dt_ms;
    if (m->floaters[i].life_ms >= m->floaters[i].max_ms) m->floaters[i].active = 0u;
  }

  bc_build_gpu_frame(m);
}

static void bc_push_quad(bc_machine_t *m, float x, float y, float w, float h,
                         uint32_t rgba, float alpha_mul, uint32_t kind,
                         float rot, float p0, float p1) {
  if (m->quad_count >= BC_MAX_QUADS) return;
  bc_quad_t *q = &m->quads[m->quad_count++];
  q->x = x; q->y = y; q->w = w; q->h = h;
  q->r = (float)((rgba >> 24) & 0xFFu) / 255.0f;
  q->g = (float)((rgba >> 16) & 0xFFu) / 255.0f;
  q->b = (float)((rgba >>  8) & 0xFFu) / 255.0f;
  q->a = ((float)(rgba & 0xFFu) / 255.0f) * alpha_mul;
  q->kind = (float)kind;
  q->rot = rot;
  q->p0 = p0;
  q->p1 = p1;
}

void bc_build_gpu_frame(bc_machine_t *m) {
  m->quad_count = 0u;
  float now_s = m->now_ms * 0.001f;

  /* 1. Post-FX uniform block */
  bc_postfx_t *fx = &m->postfx;
  fx->time_sec = now_s;
  fx->field_w = BC_FIELD_W;
  fx->field_h = m->field_h;
  fx->danger_y = m->danger_y;
  if (m->shake_ms > 0.0f) {
    fx->shake_x = (bc_rng_f01(m) - 0.5f) * m->shake_mag * 2.0f;
    fx->shake_y = (bc_rng_f01(m) - 0.5f) * m->shake_mag * 2.0f;
  } else {
    fx->shake_x = 0.0f;
    fx->shake_y = 0.0f;
  }
  fx->chroma_amt = bc_clampf(m->chroma_ms / 220.0f, 0.0f, 1.0f);
  fx->fever_amt = m->fever_ms > 0.0f ? 1.0f : bc_clampf(m->fever / 100.0f, 0.0f, 0.35f);
  fx->freeze_amt = bc_clampf(m->freeze_ms / 1500.0f, 0.0f, 1.0f);
  /* Sharp kick-drum thump curve (1.0 on beat, exponential decay) */
  float bp = 1.0f - m->beat_phase;
  fx->beat_pulse = (m->phase == BC_PHASE_PLAYING) ? (bp * bp * bp) : 0.15f;
  fx->shock_x = m->shock_x;
  fx->shock_y = m->shock_y;
  fx->shock_t = (m->shock_ms > 0.0f && m->shock_max_ms > 0.0f)
                ? (1.0f - m->shock_ms / m->shock_max_ms) : 0.0f;
  fx->boss_amt = m->gatekeeper_active ? 1.0f : 0.0f;
  fx->flash_amt = bc_clampf(m->flash_ms / 260.0f, 0.0f, 1.0f);
  fx->hitstop_amt = bc_clampf(m->hitstop_ms / 50.0f, 0.0f, 1.0f);

  /* 2. Shift Crush (Assembler) glowing bit-register rows + Target Mask bar */
  if (m->save.game_mode == BC_MODE_SHIFT && m->shift_row_count > 0u) {
    float cell_w = 52.0f;
    float cell_h = 38.0f;
    float start_x = 104.0f;
    float gap_x = 58.0f;
    for (uint32_t b = 0; b < 8u; b++) {
      uint32_t bit = 7u - b;
      float cx = start_x + (float)b * gap_x;
      uint32_t col = 0x2A1A4AFFu;
      float p1 = 0.0f;
      for (uint32_t r = 0; r < m->shift_row_count; r++) {
        if ((m->shift_rows[r].target_mask >> bit) & 1u) {
          col = m->shift_rows[r].color_rgba;
          p1 = 1.0f;
          break;
        }
      }
      bc_push_quad(m, cx, 48.0f, cell_w, 30.0f, col, p1 > 0.5f ? 0.92f : 0.35f, BC_QUAD_PACKET, 0.0f, fx->beat_pulse, p1);
    }
    for (uint32_t r = 0; r < m->shift_row_count; r++) {
      const bc_shift_row_t *sr = &m->shift_rows[r];
      float ry = 108.0f + (float)r * 58.0f;
      int locked = (sr->value == sr->target_mask);
      for (uint32_t b = 0; b < 8u; b++) {
        uint32_t bit = 7u - b;
        float cx = start_x + (float)b * gap_x;
        int is_on = ((sr->value >> bit) & 1u) != 0u;
        uint32_t col = is_on ? sr->color_rgba : 0x1E1038FFu;
        bc_push_quad(m, cx, ry, cell_w, cell_h, col, is_on ? 1.0f : 0.42f, BC_QUAD_PACKET, 0.0f, fx->beat_pulse, locked ? 2.0f : (is_on ? 1.0f : 0.0f));
      }
    }
  }

  /* 2b. Falling glossy candy-neon packets FIRST (alpha-blended) */
  uint32_t seq_active_id = (m->save.target_mode == 1u || m->save.game_mode == BC_MODE_MORSE_RX) ? bc_active_target_id(m) : 0u;
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    const bc_packet_t *p = &m->packets[i];
    if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
    int is_boss = (p->flags & BC_PKT_BOSS) != 0u;
    int is_gold = (p->flags & BC_PKT_GOLDEN) != 0u;
    int is_seq_active = (seq_active_id != 0u && p->id == seq_active_id);
    int is_seq_wait = (seq_active_id != 0u && p->id != seq_active_id);

    float px = bc_lane_x(p->lane);
    float py = p->y;
    float pulse = 1.0f + bc_sinf(now_s * (is_seq_active ? 13.0f : 7.0f) + (float)p->id) * (is_seq_active ? 0.08f : 0.045f);
    float w = (is_boss ? 134.0f : 84.0f) * pulse;
    float h = (is_boss ? 58.0f : 44.0f) * pulse;
    uint32_t col = is_seq_active ? 0x00FFE6FFu
                                 : (is_boss ? 0xFFD43BFFu : (is_gold ? 0xFFE44DFFu : bc_top_bit_color(p->val)));
    float p1 = is_boss ? 2.0f : (is_gold ? 1.0f : 0.0f);
    bc_push_quad(m, px, py, w, h, col, is_seq_wait ? 0.55f : 1.0f, BC_QUAD_PACKET, 0.0f, fx->beat_pulse, p1);
  }
  m->opaque_quad_count = m->quad_count;

  /* 3. ALL ADDITIVE HDR ENERGY QUADS BELOW (rendered with gl.SRC_ALPHA, gl.ONE!) */
  if (m->save.game_mode == BC_MODE_SHIFT && m->shift_sel < m->shift_row_count) {
    float ry = 108.0f + (float)m->shift_sel * 58.0f;
    bc_push_quad(m, 307.0f, ry, 476.0f, 54.0f, m->shift_rows[m->shift_sel].color_rgba, 0.95f, BC_QUAD_HALO, 0.0f, now_s, 1.0f);
  }
  for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
    const bc_packet_t *p = &m->packets[i];
    if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
    if (seq_active_id != 0u && p->id == seq_active_id) {
      int is_boss = (p->flags & BC_PKT_BOSS) != 0u;
      bc_push_quad(m, bc_lane_x(p->lane), p->y, is_boss ? 172.0f : 122.0f, is_boss ? 94.0f : 82.0f,
                   0x00FFE6FFu, 1.0f, BC_QUAD_HALO, 0.0f, now_s, 1.0f);
    }
  }

  /* Bottom plasma emitter core */
  float em_sz = 58.0f + fx->beat_pulse * 22.0f;
  bc_push_quad(m, BC_FIELD_W * 0.5f, m->field_h - 4.0f, em_sz, em_sz,
               m->fever_ms > 0.0f ? 0xFFD43BFFu : 0xFF3DB4FFu, 1.0f, BC_QUAD_EMITTER, 0.0f, fx->beat_pulse, 0.0f);

  /* Expanding energy shockwave rings */
  for (uint32_t i = 0; i < BC_MAX_RINGS; i++) {
    const bc_ring_t *r = &m->rings[i];
    if (!r->active) continue;
    float t = r->life_ms / r->max_ms;
    float rad = r->r + (r->max_r - r->r) * t;
    bc_push_quad(m, r->x, r->y, rad * 2.0f, rad * 2.0f, r->color_rgba, 1.0f - t, BC_QUAD_RING, 0.0f, t, 0.0f);
  }

  /* Blazing thick plasma laser beams */
  for (uint32_t i = 0; i < BC_MAX_LASERS; i++) {
    const bc_laser_t *l = &m->lasers[i];
    if (!l->active) continue;
    float a = 1.0f - l->life_ms / l->max_ms;
    float dx = l->x2 - l->x1;
    float dy = l->y2 - l->y1;
    float len = bc_sqrtf(dx * dx + dy * dy);
    float ang = bc_atan2f(dy, dx);
    bc_push_quad(m, (l->x1 + l->x2) * 0.5f, (l->y1 + l->y2) * 0.5f,
                 len, 34.0f * a + 8.0f, l->color_rgba, a, BC_QUAD_LASER, ang, a, 0.0f);
  }

  /* 6. GPU Shards, Star Confetti & Magnetic Gold Coins */
  for (uint32_t i = 0; i < BC_MAX_PARTICLES; i++) {
    const bc_particle_t *pt = &m->particles[i];
    if (!pt->active) continue;
    float a = 1.0f - pt->life_ms / pt->max_ms;
    uint32_t qk = pt->kind == BC_PT_COIN ? BC_QUAD_COIN
                : (pt->kind == BC_PT_STAR ? BC_QUAD_STAR : BC_QUAD_SHARD);
    float sz = pt->kind == BC_PT_COIN ? (pt->r * 2.2f) : (pt->r * 2.4f * (0.4f + 0.6f * a));
    bc_push_quad(m, pt->x, pt->y, sz, sz, pt->color_rgba, a, qk, pt->rot, a, 0.0f);
  }
}

/* ---------- Exported WASM / NDK Single-Instance g_machine Shims ---------- */
BC_EXPORT void     bcw_init(uint32_t seed)              { bc_init(&g_machine, seed); }
BC_EXPORT void     bcw_start_run(void)                  { bc_start_run(&g_machine); }
BC_EXPORT void     bcw_set_field_height(float h)        { bc_set_field_height(&g_machine, h); }
BC_EXPORT void     bcw_step(float dt_ms)                { bc_step(&g_machine, dt_ms); }
BC_EXPORT void     bcw_flip_bit(uint32_t bit)           { bc_flip_bit(&g_machine, bit); }
BC_EXPORT void     bcw_type_bit(uint32_t b)             { bc_type_bit(&g_machine, b); }
BC_EXPORT void     bcw_backspace(void)                  { bc_backspace(&g_machine); }
BC_EXPORT void     bcw_tab_nibble(void)                 { bc_tab_nibble(&g_machine); }
BC_EXPORT void     bcw_esc_delete_nibble(void)          { bc_esc_delete_nibble(&g_machine); }
BC_EXPORT void     bcw_clear_reg(void)                  { bc_clear_reg(&g_machine); }
BC_EXPORT uint32_t bcw_submit_encoder(void)             { return bc_submit_encoder(&g_machine); }
BC_EXPORT uint32_t bcw_use_powerup(uint32_t kind)       { return bc_use_powerup(&g_machine, kind); }
BC_EXPORT void     bcw_toggle_hex_mode(void)            { bc_toggle_hex_mode(&g_machine); }
BC_EXPORT void     bcw_toggle_target_mode(void)         { bc_toggle_target_mode(&g_machine); }
BC_EXPORT void     bcw_set_paused(uint32_t p)           { bc_set_paused(&g_machine, p); }
BC_EXPORT uint32_t bcw_spin_slots(uint32_t use_coins)   { return bc_spin_slots(&g_machine, use_coins); }
BC_EXPORT uint32_t bcw_tap_crate(void)                  { return bc_tap_crate(&g_machine); }
BC_EXPORT uint32_t bcw_buy_crate(void)                  { return bc_buy_crate(&g_machine); }

/* Zero-copy pointers into g_machine for WebGL2 / GLES3 / UI / Audio / Play Games */
BC_EXPORT bc_machine_t   *bcw_machine_ptr(void)         { return &g_machine; }
BC_EXPORT bc_quad_t      *bcw_quads_ptr(void)           { return g_machine.quads; }
BC_EXPORT uint32_t        bcw_quad_count(void)          { return g_machine.quad_count; }
BC_EXPORT uint32_t        bcw_opaque_quad_count(void)   { return g_machine.opaque_quad_count; }
BC_EXPORT bc_postfx_t    *bcw_postfx_ptr(void)          { return &g_machine.postfx; }
BC_EXPORT bc_packet_t    *bcw_packets_ptr(void)         { return g_machine.packets; }
BC_EXPORT bc_floater_t   *bcw_floaters_ptr(void)        { return g_machine.floaters; }
BC_EXPORT bc_sfx_event_t *bcw_sfx_ptr(void)             { return g_machine.sfx_queue; }
BC_EXPORT uint32_t        bcw_sfx_count(void)           { return g_machine.sfx_count; }
BC_EXPORT void            bcw_sfx_clear(void)           { g_machine.sfx_count = 0u; }
BC_EXPORT bc_pgs_event_t *bcw_pgs_ptr(void)             { return g_machine.pgs_queue; }
BC_EXPORT uint32_t        bcw_pgs_count(void)           { return g_machine.pgs_count; }
BC_EXPORT void            bcw_pgs_clear(void)           { g_machine.pgs_count = 0u; }
BC_EXPORT bc_save_t      *bcw_save_ptr(void)            { return &g_machine.save; }

/* Scalar HUD getters for thin JS/Kotlin bindings */
BC_EXPORT uint32_t bcw_phase(void)               { return g_machine.phase; }
BC_EXPORT uint32_t bcw_reg(void)                 { return g_machine.reg; }
BC_EXPORT uint32_t bcw_typed_len(void)           { return g_machine.typed_len; }
BC_EXPORT uint8_t *bcw_typed_ptr(void)           { return g_machine.typed_bits; }
BC_EXPORT uint32_t bcw_score(void)               { return g_machine.score; }
BC_EXPORT uint32_t bcw_run_coins(void)           { return g_machine.run_coins; }
BC_EXPORT uint32_t bcw_level(void)               { return g_machine.level; }
BC_EXPORT uint32_t bcw_level_clears(void)        { return g_machine.level_clears; }
BC_EXPORT uint32_t bcw_level_target(void)        { return (g_machine.save.game_mode == BC_MODE_PANGRAM && g_machine.pangram_len > 0u) ? g_machine.pangram_len : bc_level_clears_target(g_machine.level); }
BC_EXPORT uint32_t bcw_level_bits(void)          { return bc_level_bits(g_machine.level); }
BC_EXPORT uint32_t bcw_enabled_bits(void)        { return bc_enabled_bits(&g_machine); }
BC_EXPORT uint32_t bcw_gatekeeper_active(void)   { return g_machine.gatekeeper_active; }
BC_EXPORT uint32_t bcw_gatekeepers_beaten(void)  { return g_machine.gatekeepers_beaten; }
BC_EXPORT uint32_t bcw_shields(void)             { return g_machine.shields; }
BC_EXPORT uint32_t bcw_max_shields(void)         { return g_machine.max_shields; }
BC_EXPORT uint32_t bcw_combo(void)               { return g_machine.combo; }
BC_EXPORT uint32_t bcw_max_combo(void)           { return g_machine.max_combo; }
BC_EXPORT float    bcw_combo_ratio(void)         { return g_machine.combo_max_ms > 0.0f ? (g_machine.combo_ms / g_machine.combo_max_ms) : 0.0f; }
BC_EXPORT float    bcw_fever(void)               { return g_machine.fever; }
BC_EXPORT float    bcw_fever_ms(void)            { return g_machine.fever_ms; }
BC_EXPORT float    bcw_freeze_ms(void)           { return g_machine.freeze_ms; }
BC_EXPORT float    bcw_fastest_ms(void)          { return g_machine.fastest_ms; }
BC_EXPORT float    bcw_current_bpm(void)         { return bc_current_bpm(&g_machine); }
BC_EXPORT uint32_t bcw_pwr(uint32_t k)           { return k < 4u ? g_machine.pwr[k] : 0u; }
BC_EXPORT uint32_t bcw_crate_taps(void)          { return g_machine.crate_taps; }
BC_EXPORT uint32_t bcw_last_crate_passive(void)  { return g_machine.last_crate_passive; }
BC_EXPORT uint32_t bcw_last_slot_sym(uint32_t i) { return i < 3u ? g_machine.last_slot_syms[i] : 0u; }
BC_EXPORT uint32_t bcw_last_slot_tier(void)      { return g_machine.last_slot_tier; }
BC_EXPORT uint32_t bcw_active_target_id(void)    { return bc_active_target_id(&g_machine); }

/* Mode switching, Morse Crush & Shift Crush exports */
BC_EXPORT void            bcw_set_game_mode(uint32_t mode)               { bc_set_game_mode(&g_machine, mode); }
BC_EXPORT uint32_t        bcw_game_mode(void)                            { return g_machine.save.game_mode; }
BC_EXPORT void            bcw_set_morse_speed(uint32_t speed)            { bc_set_morse_speed(&g_machine, speed); }
BC_EXPORT uint32_t        bcw_morse_speed(void)                          { return g_machine.save.morse_speed; }
BC_EXPORT void            bcw_morse_tap(uint32_t is_dah)                 { bc_morse_tap(&g_machine, is_dah); }
BC_EXPORT uint32_t        bcw_morse_commit(void)                         { return bc_morse_commit(&g_machine); }
BC_EXPORT uint32_t        bcw_morse_len(void)                            { return g_machine.morse_len; }
BC_EXPORT float           bcw_morse_timeout_ratio(void)                  {
  if (g_machine.scope_win_state == BC_WIN_OPEN && g_machine.scope_win_dur_ms > 0.0f) {
    float r = 1.0f - (g_machine.scope_win_elapsed_ms / g_machine.scope_win_dur_ms);
    return r > 0.0f ? r : 0.0f;
  }
  return g_machine.morse_timeout_max_ms > 0.0f ? (g_machine.morse_timeout_ms / g_machine.morse_timeout_max_ms) : 0.0f;
}
BC_EXPORT uint8_t        *bcw_morse_ptr(void)                            { return g_machine.morse_buf; }
BC_EXPORT uint32_t        bcw_morse_code_for_char(uint32_t ch)           { return bc_morse_code_for_char(ch); }
BC_EXPORT void            bcw_shift_select(uint32_t row)                 { bc_shift_select(&g_machine, row); }
BC_EXPORT void            bcw_shift_slide(uint32_t row, int32_t dir)     { bc_shift_slide(&g_machine, row, dir); }
BC_EXPORT uint32_t        bcw_shift_fuse(void)                           { return bc_shift_fuse(&g_machine); }
BC_EXPORT bc_shift_row_t *bcw_shift_rows_ptr(void)                       { return g_machine.shift_rows; }
BC_EXPORT uint32_t        bcw_shift_row_count(void)                      { return g_machine.shift_row_count; }
BC_EXPORT uint32_t        bcw_shift_sel(void)                            { return g_machine.shift_sel; }
BC_EXPORT uint32_t        bcw_shift_target(void)                         { return g_machine.shift_target; }
BC_EXPORT float           bcw_shift_ratio(void)                          { return g_machine.shift_max_ms > 0.0f ? (g_machine.shift_ms / g_machine.shift_max_ms) : 0.0f; }

BC_EXPORT uint32_t        bcw_morse_rx_guess(uint32_t ch)                { return bc_morse_rx_guess(&g_machine, ch); }
BC_EXPORT void            bcw_morse_rx_replay(void)                      { bc_morse_rx_replay(&g_machine); }
BC_EXPORT uint8_t        *bcw_rx_choices_ptr(void)                       { return g_machine.rx_choices; }
BC_EXPORT uint32_t        bcw_rx_choice_count(void)                      { return g_machine.rx_choice_count; }

BC_EXPORT uint8_t        *bcw_scope_env_ptr(void)                        { return g_machine.scope_env; }
BC_EXPORT uint8_t        *bcw_scope_grade_ptr(void)                      { return g_machine.scope_grade; }
BC_EXPORT uint32_t        bcw_scope_head(void)                           { return g_machine.scope_head; }
BC_EXPORT uint32_t        bcw_scope_win_state(void)                      { return g_machine.scope_win_state; }
BC_EXPORT float           bcw_scope_win_ratio(void)                      { return g_machine.scope_win_dur_ms > 0.0f ? (g_machine.scope_win_elapsed_ms / g_machine.scope_win_dur_ms) : 0.0f; }
BC_EXPORT float           bcw_scope_win_dur_ms(void)                     { return g_machine.scope_win_dur_ms > 0.0f ? g_machine.scope_win_dur_ms : bc_scope_window_dur_ms(&g_machine); }
BC_EXPORT bc_scope_frame_t *bcw_scope_frames_ptr(void)                   { return g_machine.scope_frames; }
BC_EXPORT void            bcw_set_itu_strict(uint32_t on)                { g_machine.save.itu_strict_mode = on ? 1u : 0u; }
BC_EXPORT uint32_t        bcw_itu_strict(void)                           { return g_machine.save.itu_strict_mode; }
BC_EXPORT uint32_t        bcw_morse_key_mode(void)                       { return g_machine.save.morse_key_mode; }
BC_EXPORT void            bcw_morse_key_down(void)                       { bc_morse_key_down(&g_machine); }
BC_EXPORT void            bcw_morse_key_up(void)                         { bc_morse_key_up(&g_machine); }
BC_EXPORT uint32_t        bcw_morse_is_straight_key(void)                { return bc_morse_is_straight_key(&g_machine); }
BC_EXPORT void            bcw_toggle_morse_key_mode(void)                { bc_toggle_morse_key_mode(&g_machine); }
BC_EXPORT float           bcw_straight_key_hold_ms(void)                 { return g_machine.straight_key_down ? g_machine.straight_key_hold_ms : 0.0f; }
BC_EXPORT uint32_t        bcw_form_strictness(void)                      { return g_machine.form_strictness; }
BC_EXPORT uint32_t        bcw_form_score_pct(void)                       { return g_machine.form_score_pct; }
BC_EXPORT uint32_t        bcw_last_form_grade(void)                      { return g_machine.last_form_grade; }
BC_EXPORT uint8_t        *bcw_pangram_ptr(void)                          { return g_machine.pangram_text; }
BC_EXPORT uint32_t        bcw_pangram_len(void)                          { return g_machine.pangram_len; }
BC_EXPORT uint32_t        bcw_pangram_pos(void)                          { return g_machine.pangram_pos; }
BC_EXPORT uint32_t        bcw_pangram_idx(void)                          { return g_machine.pangram_idx; }
BC_EXPORT uint32_t        bcw_pangram_count(void)                        { return BC_PANGRAM_COUNT; }
BC_EXPORT uint32_t        bcw_pangram_stage(void)                        { return (g_machine.pangram_idx / BC_PANGRAM_STAGE_SIZE) + 1u; }
BC_EXPORT uint32_t        bcw_pangram_stages(void)                       { return BC_PANGRAM_STAGES; }
BC_EXPORT uint32_t        bcw_pangram_level_in_stage(void)               { return (g_machine.pangram_idx % BC_PANGRAM_STAGE_SIZE) + 1u; }
BC_EXPORT uint32_t        bcw_pangram_stage_mask(void)                   { return g_machine.pangram_stage_mask; }
BC_EXPORT void            bcw_pangram_set_stage(uint32_t stage_idx)      {
  uint32_t s = stage_idx % BC_PANGRAM_STAGES;
  bc_pangram_load(&g_machine, s * BC_PANGRAM_STAGE_SIZE);
}
BC_EXPORT uint32_t        bcw_run_completed(void)                        { return g_machine.run_completed; }
BC_EXPORT void            bcw_set_difficulty_mult(float mult)            {
  g_machine.difficulty_mult = bc_clampf(mult, 0.85f, 2.0f);
}
BC_EXPORT float           bcw_difficulty_mult(void)                      { return g_machine.difficulty_mult; }
BC_EXPORT uint32_t        bcw_obs_count(void)                            { return g_machine.obs_count; }
BC_EXPORT uint32_t        bcw_pop_morse_obs(void)                        {
  if (g_machine.obs_count == 0u) return 0u;
  uint32_t v = (uint32_t)g_machine.obs_queue[0];
  for (uint32_t i = 1u; i < g_machine.obs_count; i++) g_machine.obs_queue[i - 1u] = g_machine.obs_queue[i];
  g_machine.obs_count--;
  return v;
}
void bc_pangram_next(bc_machine_t *m) { bc_pangram_load(m, m->pangram_idx + 1u); }
void bc_toggle_pangram_pacer(bc_machine_t *m) {
  m->save.pangram_pacer = m->save.pangram_pacer ? 0u : 1u;
  m->pangram_pacer_pos = (float)m->pangram_pos;
}
BC_EXPORT void            bcw_pangram_next(void)                         { bc_pangram_next(&g_machine); }
BC_EXPORT void            bcw_toggle_pangram_pacer(void)                 { bc_toggle_pangram_pacer(&g_machine); }
BC_EXPORT uint32_t        bcw_pangram_pacer(void)                        { return g_machine.save.pangram_pacer; }
BC_EXPORT float           bcw_pangram_pacer_pos(void)                    { return g_machine.pangram_pacer_pos; }
BC_EXPORT void            bcw_toggle_laser_bar_mode(void)                { bc_toggle_laser_bar_mode(&g_machine); }
BC_EXPORT uint32_t        bcw_laser_bar_mode(void)                       { return g_machine.save.laser_bar_mode; }
BC_EXPORT uint32_t        bcw_trigger_laser_burst(void)                  { return bc_trigger_laser_burst(&g_machine); }
BC_EXPORT float           bcw_laser_charge(void)                         { return g_machine.laser_charge; }
BC_EXPORT float           bcw_laser_overdrive_ms(void)                   { return g_machine.laser_overdrive_ms; }
BC_EXPORT uint32_t        bcw_laser_timing_pct(void)                     { return g_machine.laser_timing_pct; }
BC_EXPORT uint32_t        bcw_laser_speed_pct(void)                      { return g_machine.laser_speed_pct; }
BC_EXPORT uint32_t        bcw_laser_acc_pct(void)                        { return g_machine.laser_acc_pct; }
BC_EXPORT uint8_t        *bcw_letter_mastery_ptr(void)                   { return g_machine.save.letter_mastery; }
BC_EXPORT uint32_t        bcw_mastered_count(void)                       { return bc_mastered_letter_count(&g_machine); }
BC_EXPORT void            bcw_hydrate_weights(void)                      { bc_analyzer_hydrate_weights(&g_machine); }
BC_EXPORT void            bcw_finalize_weights(void)                     { bc_analyzer_recompute_simd(&g_machine); }
BC_EXPORT uint32_t        bcw_simd_enabled(void)                         {
#ifdef __wasm_simd128__
  return 1u;
#else
  return 0u;
#endif
}
BC_EXPORT void            bcw_reset_letter_mastery(void)                 {
  bc_zero(g_machine.save.letter_mastery, 26u);
  bc_analyzer_hydrate_weights(&g_machine);
}
BC_EXPORT float           bcw_spam_lock_ms(void)                         { return g_machine.spam_lock_ms; }
