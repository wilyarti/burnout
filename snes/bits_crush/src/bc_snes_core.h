#ifndef BC_SNES_CORE_H
#define BC_SNES_CORE_H

/* Freestanding 16-bit integer SNES core for Bits Crush (65816 / PVSnesLib safe).
 * Zero floating point, zero malloc, supports 1P Solo and 2P Split Screen.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <stdint.h>

#define BC_SNES_MODE_BINARY   0
#define BC_SNES_MODE_MORSE    1
#define BC_SNES_MODE_QUICKFOX 2

#define BC_SNES_MAX_PACKETS   4
#define BC_SNES_MAX_MORSE_LEN 6
#define BC_SNES_FIELD_ROWS    17   /* Playable tile rows (rows 4..20) */
#define BC_SNES_ROW_SHIFT     8    /* 8.8 fixed-point Y coordinate */

/* SFX trigger bits returned in player->sfx_flags each frame */
#define BC_SFX_DIT    0x01
#define BC_SFX_DAH    0x02
#define BC_SFX_CRUSH  0x04
#define BC_SFX_HIT    0x08

typedef struct {
  uint8_t  active;
  uint8_t  lane;       /* 0..2 inside each split-screen half */
  uint8_t  value;      /* Binary target (1..255) or ASCII 'A'..'Z' */
  uint8_t  is_boss;    /* 1 = Gatekeeper */
  uint16_t y_fp;       /* 8.8 fixed-point row position (0 .. FIELD_ROWS<<8) */
  uint16_t speed_fp;   /* 8.8 rows per frame (60 Hz) */
} bc_snes_pkt_t;

typedef struct {
  uint8_t       mode;
  uint8_t       alive;
  uint8_t       shields;
  uint8_t       level;
  uint8_t       clears;
  uint8_t       combo;
  uint8_t       max_combo;
  uint16_t      score;
  uint16_t      rng;
  uint16_t      spawn_cd;
  uint16_t      morse_cd;     /* Auto-commit countdown in frames */

  /* Binary input register */
  uint8_t       reg_val;
  uint8_t       typed_len;

  /* Morse input buffer ('.' or '-') */
  char          morse_buf[BC_SNES_MAX_MORSE_LEN + 1];
  uint8_t       morse_len;

  /* Quick Fox pangram cursor */
  uint8_t       fox_pos;
  uint8_t       fox_loops;

  /* Per-frame SFX trigger bitmask (cleared by caller after playing) */
  uint8_t       sfx_flags;
  uint8_t       last_fx_lane;
  uint8_t       last_fx_row;

  bc_snes_pkt_t pkts[BC_SNES_MAX_PACKETS];
} bc_snes_player_t;

void        bc_snes_player_init(bc_snes_player_t *p, uint8_t mode, uint16_t seed);
void        bc_snes_player_step(bc_snes_player_t *p);
void        bc_snes_input_dit_or_0(bc_snes_player_t *p);
void        bc_snes_input_dah_or_1(bc_snes_player_t *p);
void        bc_snes_input_submit(bc_snes_player_t *p);
void        bc_snes_input_clear(bc_snes_player_t *p);
const char *bc_snes_morse_for_char(char ch);
void        bc_snes_morse_copy(char ch, char *out);
char        bc_snes_decode_morse(const char *buf, uint8_t len);
char        bc_snes_quickfox_char(uint8_t pos);
uint8_t     bc_snes_quickfox_len(void);

#endif /* BC_SNES_CORE_H */
