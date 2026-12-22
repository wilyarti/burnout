#include "bc_snes_core.h"

/* ITU Morse table A-Z (indexed 0..25) */
static const char *const k_morse[26] = {
  ".-",   "-...", "-.-.", "-..",  ".",    "..-.", "--.",  "....", "..",   ".---",
  "-.-",  ".-..", "--",   "-.",   "---",  ".--.", "--.-", ".-.",  "...",  "-",
  "..-",  "...-", ".--",  "-..-", "-.--", "--.."
};

static const char k_quickfox[] = "THEQUICKBROWNFOXJUMPSOVERTHELAZYDOG";
#define QUICKFOX_LEN 35

static uint16_t next_rng(bc_snes_player_t *p) {
  uint16_t x = p->rng;
  if (x == 0) x = 0x5EED;
  x ^= (uint16_t)(x << 7);
  x ^= (uint16_t)(x >> 9);
  x ^= (uint16_t)(x << 8);
  p->rng = x;
  return x;
}

const char *bc_snes_morse_for_char(char ch) {
  if (ch >= 'A' && ch <= 'Z') return k_morse[ch - 'A'];
  return "";
}

void bc_snes_morse_copy(char ch, char *out) {
  const char *s = bc_snes_morse_for_char(ch);
  uint8_t i = 0;
  while (s[i] && i < 5) { out[i] = s[i]; i++; }
  out[i] = '\0';
}

char bc_snes_decode_morse(const char *buf, uint8_t len) {
  uint8_t i, j;
  if (len == 0 || len > BC_SNES_MAX_MORSE_LEN) return 0;
  for (i = 0; i < 26; i++) {
    const char *m = k_morse[i];
    uint8_t ok = 1;
    for (j = 0; j < len; j++) {
      if (m[j] != buf[j]) { ok = 0; break; }
    }
    if (ok && m[len] == '\0') return (char)('A' + i);
  }
  return 0;
}

char bc_snes_quickfox_char(uint8_t pos) {
  return k_quickfox[pos % QUICKFOX_LEN];
}

uint8_t bc_snes_quickfox_len(void) {
  return QUICKFOX_LEN;
}

static uint8_t level_bits(uint8_t lv) {
  if (lv <= 1) return 3;
  if (lv == 2) return 4;
  if (lv <= 4) return 5;
  if (lv <= 6) return 6;
  if (lv == 7) return 7;
  return 8;
}

static void spawn_packet(bc_snes_player_t *p) {
  uint8_t i;
  for (i = 0; i < BC_SNES_MAX_PACKETS; i++) {
    if (!p->pkts[i].active) {
      bc_snes_pkt_t *pk = &p->pkts[i];
      uint16_t r = next_rng(p);
      pk->active = 1;
      pk->lane = (uint8_t)(r % 3);
      pk->y_fp = 0;
      pk->is_boss = (p->clears == 11) ? 1 : 0;
      pk->speed_fp = (uint16_t)(10 + p->level * 2);
      if (pk->is_boss && pk->speed_fp > 8) pk->speed_fp = (uint16_t)(pk->speed_fp - 3);

      if (p->mode == BC_SNES_MODE_BINARY) {
        uint8_t bits = level_bits(pk->is_boss ? (uint8_t)(p->level + 1) : p->level);
        uint16_t mask = (uint16_t)((1u << bits) - 1u);
        uint8_t v = (uint8_t)((r >> 3) & mask);
        if (v == 0) v = 1;
        pk->value = v;
      } else {
        /* Koch-style progressive letter unlock by level */
        uint8_t pool = (uint8_t)(4 + p->level * 3);
        if (pool > 26) pool = 26;
        pk->value = (uint8_t)('A' + ((r >> 4) % pool));
      }
      return;
    }
  }
}

void bc_snes_player_init(bc_snes_player_t *p, uint8_t mode, uint16_t seed) {
  uint8_t i;
  p->mode = mode;
  p->alive = 1;
  p->shields = 3;
  p->level = 1;
  p->clears = 0;
  p->combo = 0;
  p->max_combo = 0;
  p->score = 0;
  p->rng = seed ? seed : 0x5EED;
  p->spawn_cd = 20;
  p->morse_cd = 0;
  p->reg_val = 0;
  p->typed_len = 0;
  p->morse_len = 0;
  p->morse_buf[0] = '\0';
  p->fox_pos = 0;
  p->fox_loops = 0;
  p->sfx_flags = 0;
  for (i = 0; i < BC_SNES_MAX_PACKETS; i++) {
    p->pkts[i].active = 0;
  }
  if (mode != BC_SNES_MODE_QUICKFOX) {
    spawn_packet(p);
  }
}

static void award_clear(bc_snes_player_t *p, uint8_t is_boss) {
  uint16_t pts;
  p->combo++;
  if (p->combo > p->max_combo) p->max_combo = p->combo;
  pts = (uint16_t)(10 + p->combo * 5 + (is_boss ? 50 : 0));
  if (p->score < 65000u) p->score = (uint16_t)(p->score + pts);
  else p->score = 65535u;

  p->clears++;
  if (p->clears >= 12) {
    p->clears = 0;
    if (p->level < 8) p->level++;
  }
  p->sfx_flags |= BC_SFX_CRUSH;
}

static uint8_t try_crush_value(bc_snes_player_t *p, uint8_t target) {
  uint8_t i;
  int8_t best = -1;
  uint16_t best_y = 0;
  for (i = 0; i < BC_SNES_MAX_PACKETS; i++) {
    if (p->pkts[i].active && p->pkts[i].value == target) {
      if (best < 0 || p->pkts[i].y_fp > best_y) {
        best = (int8_t)i;
        best_y = p->pkts[i].y_fp;
      }
    }
  }
  if (best >= 0) {
    uint8_t was_boss = p->pkts[best].is_boss;
    p->last_fx_lane = p->pkts[best].lane;
    p->last_fx_row = (uint8_t)(p->pkts[best].y_fp >> BC_SNES_ROW_SHIFT);
    p->pkts[best].active = 0;
    award_clear(p, was_boss);
    return 1;
  }
  return 0;
}

void bc_snes_input_clear(bc_snes_player_t *p) {
  if (!p->alive) return;
  p->reg_val = 0;
  p->typed_len = 0;
  p->morse_len = 0;
  p->morse_buf[0] = '\0';
  p->morse_cd = 0;
}

void bc_snes_input_submit(bc_snes_player_t *p) {
  if (!p->alive) return;
  if (p->mode == BC_SNES_MODE_BINARY) {
    if (p->typed_len == 0) return;
    if (!try_crush_value(p, p->reg_val)) {
      p->combo = 0;
    }
    p->reg_val = 0;
    p->typed_len = 0;
  } else if (p->mode == BC_SNES_MODE_MORSE) {
    char decoded = bc_snes_decode_morse(p->morse_buf, p->morse_len);
    p->morse_len = 0;
    p->morse_buf[0] = '\0';
    p->morse_cd = 0;
    if (decoded) {
      if (!try_crush_value(p, (uint8_t)decoded)) {
        p->combo = 0;
      }
    } else {
      p->combo = 0;
    }
  } else {
    /* Quick Fox pangram */
    char decoded = bc_snes_decode_morse(p->morse_buf, p->morse_len);
    char expected = k_quickfox[p->fox_pos % QUICKFOX_LEN];
    p->morse_len = 0;
    p->morse_buf[0] = '\0';
    p->morse_cd = 0;
    if (decoded == expected) {
      p->fox_pos++;
      if (p->fox_pos >= QUICKFOX_LEN) {
        p->fox_pos = 0;
        p->fox_loops++;
      }
      award_clear(p, (p->fox_pos == 0) ? 1 : 0);
    } else {
      p->combo = 0;
      p->sfx_flags |= BC_SFX_HIT;
    }
  }
}

void bc_snes_input_dit_or_0(bc_snes_player_t *p) {
  if (!p->alive) return;
  p->sfx_flags |= BC_SFX_DIT;
  if (p->mode == BC_SNES_MODE_BINARY) {
    if (p->typed_len < 8) {
      p->reg_val = (uint8_t)((p->reg_val << 1) | 0u);
      p->typed_len++;
      if (try_crush_value(p, p->reg_val)) {
        p->reg_val = 0;
        p->typed_len = 0;
      }
    }
  } else {
    if (p->morse_len < BC_SNES_MAX_MORSE_LEN) {
      p->morse_buf[p->morse_len++] = '.';
      p->morse_buf[p->morse_len] = '\0';
      p->morse_cd = 26; /* ~430ms at 60Hz */
    }
  }
}

void bc_snes_input_dah_or_1(bc_snes_player_t *p) {
  if (!p->alive) return;
  p->sfx_flags |= BC_SFX_DAH;
  if (p->mode == BC_SNES_MODE_BINARY) {
    if (p->typed_len < 8) {
      p->reg_val = (uint8_t)((p->reg_val << 1) | 1u);
      p->typed_len++;
      if (try_crush_value(p, p->reg_val)) {
        p->reg_val = 0;
        p->typed_len = 0;
      }
    }
  } else {
    if (p->morse_len < BC_SNES_MAX_MORSE_LEN) {
      p->morse_buf[p->morse_len++] = '-';
      p->morse_buf[p->morse_len] = '\0';
      p->morse_cd = 26;
    }
  }
}

void bc_snes_player_step(bc_snes_player_t *p) {
  uint8_t i;
  uint8_t active_cnt = 0;
  if (!p->alive) return;

  /* Auto-commit Morse buffer on inter-character pause */
  if (p->morse_cd > 0) {
    p->morse_cd--;
    if (p->morse_cd == 0 && p->morse_len > 0) {
      bc_snes_input_submit(p);
    }
  }

  if (p->mode == BC_SNES_MODE_QUICKFOX) {
    return; /* Free-paced pangram mode */
  }

  for (i = 0; i < BC_SNES_MAX_PACKETS; i++) {
    if (!p->pkts[i].active) continue;
    active_cnt++;
    p->pkts[i].y_fp = (uint16_t)(p->pkts[i].y_fp + p->pkts[i].speed_fp);
    if ((p->pkts[i].y_fp >> BC_SNES_ROW_SHIFT) >= BC_SNES_FIELD_ROWS) {
      p->pkts[i].active = 0;
      p->combo = 0;
      p->sfx_flags |= BC_SFX_HIT;
      if (p->shields > 0) p->shields--;
      if (p->shields == 0) {
        p->alive = 0;
        return;
      }
    }
  }

  if (p->spawn_cd > 0) {
    p->spawn_cd--;
  } else {
    uint8_t cap = (p->level < 3) ? 2 : 3;
    if (active_cnt < cap) {
      spawn_packet(p);
      p->spawn_cd = (uint16_t)(110 - p->level * 8);
    }
  }
}
