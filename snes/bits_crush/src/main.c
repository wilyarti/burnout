/* BURNOUT: BITS CRUSH - Native 16-Bit SNES Port (PVSnesLib / LoROM .sfc)
 * Supports 1P Solo & 2P Split Screen (Retroad 5+ Ultra P1 & P2 wireless pads),
 * Binary / Morse TX / Quick Fox modes, SPC700 chiptune soundtrack, and 600 Hz CW tones.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <snes.h>
#include "bc_snes_core.h"
#include "assets/soundbank.h"

extern char snesfont, snespal;
extern char SOUNDBANK__;

static bc_snes_player_t g_p[2];
static u16 g_prev_pad[2] = {0, 0};

static u8  g_state = 0;      /* 0 = Title, 1 = Playing, 2 = Game Over */
static u8  g_two_player = 1; /* Default to 2P Split Screen */
static u8  g_mode = BC_SNES_MODE_MORSE;
static u8  g_music_on = 1;
static u8  g_menu_row = 0;
static u16 g_frame_seed = 0x1337;

static const char *k_mode_names[3] = {
  "BINARY   ",
  "MORSE TX ",
  "QUICK FOX"
};

static u16 read_pad_down(u8 idx) {
  u16 cur = padsCurrent(idx);
  u16 down = (u16)(cur & (u16)(~g_prev_pad[idx]));
  g_prev_pad[idx] = cur;
  return down;
}

static void load_audio_and_sfx(void) {
  u8 j;
  spcStop();
  spcLoad(MOD_SOUNDTRACK);
  for (j = 0; j < 4; j++) {
    spcLoadEffect(j);
  }
  if (g_music_on) {
    spcPlay(0);
    spcSetModuleVolume(150);
  }
}

static void play_player_sfx(u8 idx) {
  bc_snes_player_t *p = &g_p[idx];
  u8 f = p->sfx_flags;
  u8 pan = g_two_player ? (idx == 0 ? 4 : 12) : 8;
  u8 volpan = (u8)((15 << 4) | pan);
  p->sfx_flags = 0;
  if (!f) return;
  /* pitch=4 => 16 kHz native playback rate */
  if (f & BC_SFX_DIT)   spcEffect(4, 0, volpan);
  if (f & BC_SFX_DAH)   spcEffect(4, 1, volpan);
  if (f & BC_SFX_CRUSH) spcEffect(4, 2, volpan);
  if (f & BC_SFX_HIT)   spcEffect(4, 3, volpan);
}

static void clear_screen(void) {
  u8 y;
  for (y = 0; y < 28; y++) {
    consoleDrawText(0, y, "                                ");
  }
}

static void draw_title(void) {
  consoleDrawText(4, 3,  "BURNOUT: BITS CRUSH 16B");
  consoleDrawText(5, 5,  "SNES / RETROAD EDITION");

  consoleDrawText(5, 9,  g_menu_row == 0 ? "> PLAYERS: " : "  PLAYERS: ");
  consoleDrawText(16, 9, g_two_player ? "2P SPLIT" : "1P SOLO ");

  consoleDrawText(5, 11, g_menu_row == 1 ? "> MODE:    " : "  MODE:    ");
  consoleDrawText(16, 11, (char *)k_mode_names[g_mode]);

  consoleDrawText(5, 13, g_menu_row == 2 ? "> MUSIC:   " : "  MUSIC:   ");
  consoleDrawText(16, 13, g_music_on ? "ON      " : "OFF     ");

  consoleDrawText(5, 17, "PRESS START TO CRUSH!");
  consoleDrawText(2, 20, "B/LEFT=DIT(0) A/RIGHT=DAH(1)");
  consoleDrawText(2, 22, "X/R=SUBMIT    Y/L=CLEAR");
  consoleDrawText(2, 24, "SELECT=TOGGLE SOUNDTRACK");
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
  u8 y, i, row, col;
  char ch;
  const char *hint;

  consoleDrawText(x0, 1, "P%d LV%d S:%u   ", (int)(idx + 1), (int)p->level, (unsigned)p->score);
  consoleDrawText(x0, 2, "SH:%d CB:%dX   ", (int)p->shields, (int)p->combo);
  consoleDrawText(x0, 3, "---------------");

  for (y = 4; y < 21; y++) {
    consoleDrawText(x0, y, "               ");
  }

  if (!p->alive) {
    consoleDrawText(x0 + 3, 11, "GAME OVER");
    consoleDrawText(x0 + 2, 13, "SCORE:%u", (unsigned)p->score);
    return;
  }

  if (p->mode == BC_SNES_MODE_QUICKFOX) {
    ch = bc_snes_quickfox_char(p->fox_pos);
    hint = bc_snes_morse_for_char(ch);
    consoleDrawText(x0 + 1, 7,  "QUICK FOX %d/%d", (int)(p->fox_pos + 1), (int)bc_snes_quickfox_len());
    consoleDrawText(x0 + 5, 10, "[ %c ]", ch);
    consoleDrawText(x0 + 4, 12, "CW: %s    ", hint);
    consoleDrawText(x0 + 2, 15, "LOOPS: %d", (int)p->fox_loops);
  } else {
    for (i = 0; i < BC_SNES_MAX_PACKETS; i++) {
      if (!p->pkts[i].active) continue;
      row = (u8)(4 + (p->pkts[i].y_fp >> BC_SNES_ROW_SHIFT));
      col = (u8)(x0 + 1 + p->pkts[i].lane * 5);
      if (row >= 4 && row < 21) {
        if (p->mode == BC_SNES_MODE_BINARY) {
          consoleDrawText(col, row, "%3d", (int)p->pkts[i].value);
        } else {
          ch = (char)p->pkts[i].value;
          if (p->level <= 3) {
            consoleDrawText(col, row, "%c%s", ch, bc_snes_morse_for_char(ch));
          } else {
            consoleDrawText(col, row, "[%c]", ch);
          }
        }
      }
    }
  }

  consoleDrawText(x0, 21, "---------------");
  if (p->mode == BC_SNES_MODE_BINARY) {
    consoleDrawText(x0, 22, "IN:%3d (%db)   ", (int)p->reg_val, (int)p->typed_len);
  } else {
    consoleDrawText(x0, 22, "CW:%-6s      ", p->morse_len ? p->morse_buf : "...");
  }
}

static void handle_pad_input(u8 idx, u16 down) {
  bc_snes_player_t *p = &g_p[idx];
  if (!down || !p->alive) return;

  if (down & (KEY_B | KEY_LEFT))  bc_snes_input_dit_or_0(p);
  if (down & (KEY_A | KEY_RIGHT)) bc_snes_input_dah_or_1(p);
  if (down & (KEY_X | KEY_R))     bc_snes_input_submit(p);
  if (down & (KEY_Y | KEY_L))     bc_snes_input_clear(p);
}

int main(void) {
  u8 y;
  u16 p1_down, p2_down;

  /* Boot SPC700 audio driver first */
  spcBoot();

  /* Initialize text console */
  consoleSetTextVramBGAdr(0x6800);
  consoleSetTextVramAdr(0x3000);
  consoleSetTextOffset(0x0100);
  consoleInitText(0, 16 * 2, &snesfont, &snespal);

  /* Load soundbank + soundtrack + 4 SFX (DIT, DAH, CRUSH, HIT) */
  spcSetBank(&SOUNDBANK__);
  load_audio_and_sfx();

  bgSetGfxPtr(0, 0x2000);
  bgSetMapPtr(0, 0x6800, SC_32x32);
  setMode(BG_MODE1, 0);
  bgSetDisable(1);
  bgSetDisable(2);

  clear_screen();
  draw_title();
  setScreenOn();

  while (1) {
    p1_down = read_pad_down(0);
    p2_down = read_pad_down(1);
    g_frame_seed++;

    if (p1_down & KEY_SELECT) {
      g_music_on = g_music_on ? 0 : 1;
      if (g_music_on) {
        spcPlay(0);
        spcSetModuleVolume(150);
      } else {
        spcStop();
      }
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
          if (g_music_on) { spcPlay(0); spcSetModuleVolume(150); }
          else { spcStop(); }
        }
        draw_title();
      } else if (p1_down & KEY_START) {
        start_match();
      }
    } else if (g_state == 1) {
      handle_pad_input(0, p1_down);
      bc_snes_player_step(&g_p[0]);
      play_player_sfx(0);

      if (g_two_player) {
        handle_pad_input(1, p2_down);
        bc_snes_player_step(&g_p[1]);
        play_player_sfx(1);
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
