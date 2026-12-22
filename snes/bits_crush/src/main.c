/* BURNOUT: BITS CRUSH — Native 16-Bit SNES Port (PVSnesLib / LoROM .sfc)
 * Supports 1P Solo & 2P Split Screen (Retroad 5+ Ultra P1 & P2 wireless pads),
 * Binary / Morse TX / Quick Fox modes, SPC700 chiptune soundtrack, and 600 Hz CW tones.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <snes.h>
#include "bc_snes_core.h"
#include "soundbank.h"

extern char tilfont, palfont;
extern char SOUNDBANK__;
extern char sfx_dit_brr, sfx_dit_brr_end;
extern char sfx_dah_brr, sfx_dah_brr_end;
extern char sfx_crush_brr, sfx_crush_brr_end;
extern char sfx_hit_brr, sfx_hit_brr_end;

static brrsamples brr_dit, brr_dah, brr_crush, brr_hit;
static bc_snes_player_t g_p[2];

static u8  g_state = 0;      /* 0 = Title, 1 = Playing, 2 = Game Over */
static u8  g_two_player = 1; /* Default to 2P Split Screen */
static u8  g_mode = BC_SNES_MODE_MORSE;
static u8  g_music_on = 1;
static u8  g_menu_row = 0;
static u16 g_frame_seed = 0x1337;

static const char *const k_mode_names[3] = {
  "BINARY   ",
  "MORSE TX ",
  "QUICK FOX"
};

static void init_audio(void) {
  spcBoot();
  spcSetBank(&SOUNDBANK__);
  spcAllocateSoundRegion(39);
  spcLoad(MOD_SOUNDTRACK);

  /* Load 600 Hz CW DIT/DAH tones and arcade SFX BRR samples (16 kHz = pitch 4) */
  spcSetSoundEntry(15, 8, 4, (u16)(&sfx_dit_brr_end - &sfx_dit_brr), &sfx_dit_brr, &brr_dit);
  spcSetSoundEntry(15, 8, 4, (u16)(&sfx_dah_brr_end - &sfx_dah_brr), &sfx_dah_brr, &brr_dah);
  spcSetSoundEntry(15, 8, 4, (u16)(&sfx_crush_brr_end - &sfx_crush_brr), &sfx_crush_brr, &brr_crush);
  spcSetSoundEntry(15, 8, 4, (u16)(&sfx_hit_brr_end - &sfx_hit_brr), &sfx_hit_brr, &brr_hit);

  if (g_music_on) {
    spcPlay(0);
    spcSetModuleVolume(160);
  }
}

static void play_player_sfx(bc_snes_player_t *p) {
  u8 f = p->sfx_flags;
  p->sfx_flags = 0;
  if (!f) return;
  if (f & BC_SFX_DIT)   spcPlaySound(0);
  if (f & BC_SFX_DAH)   spcPlaySound(1);
  if (f & BC_SFX_CRUSH) spcPlaySound(2);
  if (f & BC_SFX_HIT)   spcPlaySound(3);
}

static void clear_screen(void) {
  u8 y;
  for (y = 0; y < 28; y++) {
    consoleDrawText(0, y, "                                ");
  }
}

static void draw_title(void) {
  consoleDrawText(5, 3,  "BURNOUT: BITS CRUSH 16B");
  consoleDrawText(6, 5,  "SNES / RETROAD EDITION");

  consoleDrawText(6, 9,  g_menu_row == 0 ? "> PLAYERS: " : "  PLAYERS: ");
  consoleDrawText(17, 9, g_two_player ? "2P SPLIT" : "1P SOLO ");

  consoleDrawText(6, 11, g_menu_row == 1 ? "> MODE:    " : "  MODE:    ");
  consoleDrawText(17, 11, (char *)k_mode_names[g_mode]);

  consoleDrawText(6, 13, g_menu_row == 2 ? "> MUSIC:   " : "  MUSIC:   ");
  consoleDrawText(17, 13, g_music_on ? "ON      " : "OFF     ");

  consoleDrawText(5, 17, "PRESS START TO CRUSH!");
  consoleDrawText(3, 20, "B/LEFT=DIT(0)  A/RIGHT=DAH(1)");
  consoleDrawText(3, 22, "X/R=SUBMIT     Y/L=CLEAR");
  consoleDrawText(3, 24, "SELECT=TOGGLE SOUNDTRACK");
}

static void start_match(void) {
  u16 seed = g_frame_seed ? g_frame_seed : 0x5EED;
  clear_screen();
  bc_snes_player_init(&g_p[0], g_mode, seed);
  if (g_two_player) {
    bc_snes_player_init(&g_p[1], g_mode, seed);
  } else {
    g_p[1].alive = 0;
  }
  g_state = 1;
}

static void draw_player_board(u8 idx, u8 x0) {
  bc_snes_player_t *p = &g_p[idx];
  u8 y, i;

  /* Header HUD (2 rows) */
  consoleDrawText(x0, 1, "P%d LV%d S:%u   ", (int)(idx + 1), (int)p->level, (unsigned)p->score);
  consoleDrawText(x0, 2, "SH:%d CB:%dX   ", (int)p->shields, (int)p->combo);
  consoleDrawText(x0, 3, "---------------");

  /* Clear playfield rows 4..20 */
  for (y = 4; y < 21; y++) {
    consoleDrawText(x0, y, "               ");
  }

  if (!p->alive) {
    consoleDrawText(x0 + 3, 11, "GAME OVER");
    consoleDrawText(x0 + 2, 13, "SCORE:%u", (unsigned)p->score);
    return;
  }

  if (p->mode == BC_SNES_MODE_QUICKFOX) {
    char target = bc_snes_quickfox_char(p->fox_pos);
    const char *hint = bc_snes_morse_for_char(target);
    consoleDrawText(x0 + 1, 7,  "QUICK FOX %d/%d", (int)(p->fox_pos + 1), (int)bc_snes_quickfox_len());
    consoleDrawText(x0 + 5, 10, "[ %c ]", target);
    consoleDrawText(x0 + 4, 12, "CW: %s    ", hint);
    consoleDrawText(x0 + 2, 15, "LOOPS: %d", (int)p->fox_loops);
  } else {
    /* Draw falling packets */
    for (i = 0; i < BC_SNES_MAX_PACKETS; i++) {
      if (!p->pkts[i].active) continue;
      u8 row = (u8)(4 + (p->pkts[i].y_fp >> BC_SNES_ROW_SHIFT));
      u8 col = (u8)(x0 + 1 + p->pkts[i].lane * 5);
      if (row >= 4 && row < 21) {
        if (p->mode == BC_SNES_MODE_BINARY) {
          consoleDrawText(col, row, "%3d", (int)p->pkts[i].value);
        } else {
          char ch = (char)p->pkts[i].value;
          if (p->level <= 3) {
            consoleDrawText(col, row, "%c%s", ch, bc_snes_morse_for_char(ch));
          } else {
            consoleDrawText(col, row, "[%c]", ch);
          }
        }
      }
    }
  }

  /* Bottom input register / Morse buffer */
  consoleDrawText(x0, 21, "---------------");
  if (p->mode == BC_SNES_MODE_BINARY) {
    consoleDrawText(x0, 22, "IN:%3d (%db)   ", (int)p->reg_val, (int)p->typed_len);
  } else {
    consoleDrawText(x0, 22, "CW:%-6s      ", p->morse_len ? p->morse_buf : "...");
  }
}

static void handle_pad_input(u8 idx) {
  u16 down = padsDown(idx);
  bc_snes_player_t *p = &g_p[idx];
  if (!down || !p->alive) return;

  if (down & (KEY_B | KEY_LEFT))  bc_snes_input_dit_or_0(p);
  if (down & (KEY_A | KEY_RIGHT)) bc_snes_input_dah_or_1(p);
  if (down & (KEY_X | KEY_R))     bc_snes_input_submit(p);
  if (down & (KEY_Y | KEY_L))     bc_snes_input_clear(p);
}

int main(void) {
  u8 y;
  consoleInit();
  init_audio();

  consoleSetTextMapPtr(0x6800);
  consoleSetTextGfxPtr(0x3000);
  consoleSetTextOffset(0x0100);
  consoleInitText(0, 16 * 2, &tilfont, &palfont);

  bgSetGfxPtr(0, 0x2000);
  bgSetMapPtr(0, 0x6800, SC_32x32);
  setMode(BG_MODE1, 0);
  bgSetDisable(1);
  bgSetDisable(2);
  setScreenOn();

  clear_screen();
  draw_title();

  while (1) {
    u16 p1_down = padsDown(0);
    g_frame_seed++;

    if (p1_down & KEY_SELECT) {
      g_music_on = g_music_on ? 0 : 1;
      if (g_music_on) { spcPlay(0); spcSetModuleVolume(160); }
      else { spcStop(); }
      if (g_state == 0) draw_title();
    }

    if (g_state == 0) {
      if (p1_down & KEY_UP) {
        g_menu_row = (g_menu_row == 0) ? 2 : (u8)(g_menu_row - 1);
        draw_title();
      } else if (p1_down & KEY_DOWN) {
        g_menu_row = (u8)((g_menu_row + 1) % 3);
        draw_title();
      } else if (p1_down & (KEY_LEFT | KEY_RIGHT | KEY_A)) {
        if (g_menu_row == 0) g_two_player = g_two_player ? 0 : 1;
        else if (g_menu_row == 1) g_mode = (u8)((g_mode + 1) % 3);
        else {
          g_music_on = g_music_on ? 0 : 1;
          if (g_music_on) { spcPlay(0); spcSetModuleVolume(160); }
          else { spcStop(); }
        }
        draw_title();
      } else if (p1_down & KEY_START) {
        start_match();
      }
    } else if (g_state == 1) {
      handle_pad_input(0);
      bc_snes_player_step(&g_p[0]);
      play_player_sfx(&g_p[0]);

      if (g_two_player) {
        handle_pad_input(1);
        bc_snes_player_step(&g_p[1]);
        play_player_sfx(&g_p[1]);
        draw_player_board(0, 0);
        for (y = 1; y < 24; y++) consoleDrawText(15, y, "|");
        draw_player_board(1, 17);
      } else {
        draw_player_board(0, 8);
      }

      if (!g_p[0].alive && (!g_two_player || !g_p[1].alive)) {
        g_state = 2;
        consoleDrawText(6, 25, "START=RETRY  B=TITLE");
      }
    } else {
      if (p1_down & KEY_START) {
        start_match();
      } else if (p1_down & KEY_B) {
        g_state = 0;
        clear_screen();
        draw_title();
      }
    }

    spcProcess();
    WaitForVBlank();
  }
  return 0;
}
