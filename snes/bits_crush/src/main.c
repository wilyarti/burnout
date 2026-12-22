/* BURNOUT: BITS CRUSH - Native 16-Bit SNES Port (PVSnesLib / LoROM .sfc)
 * Vertical Scrolling Plane Shooter Edition (CC0 Kenney Pixel Shmup graphics):
 * - Mode 1: Scrolling 16-color Pacific Archipelago (ocean, islands, villages, trees on BG1)
 *   + outlined high-contrast 16-bit arcade HUD (BG0)
 * - OBJ_SIZE16_L32 hardware OAM sprites:
 *   - 32x32 P1 Cyan & P2 Red fighter jets tracking active target lanes
 *   - 32x32 descending enemy bombers/strikers carrying Morse/Binary targets
 *   - 16x16 twin plasma lasers, 4-frame fiery explosions + smoke, lock-on reticle, shields,
 *     DIT/DAH missile pods, 2P radar divider rail, and hardware screen shake
 * - SPC700 chiptune soundtrack + stereo-panned 600 Hz CW tones.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <snes.h>
#include "bc_snes_core.h"
#include "assets/soundbank.h"

extern char snesfont, snespal;
extern char bg_grid_tiles, bg_grid_tiles_end;
extern char bg_grid_pal, bg_grid_pal_end;
extern char bg_grid_map, bg_grid_map_end;
extern char spr_tiles, spr_tiles_end;
extern char spr_pal, spr_pal_end;
extern char SOUNDBANK__;

/* 32x32 OBJ_LARGE aircraft tile IDs (128x128 linear 8x8 sheet: row_32*64 + col_32*4) */
#define SPR_P1_JET       0
#define SPR_P2_JET       4
#define SPR_ENEMY_GREEN  8
#define SPR_ENEMY_GOLD   12
#define SPR_ENEMY_RED    64
#define SPR_ENEMY_CYAN   68
#define SPR_ENEMY_SCOUT  72
#define SPR_BOSS_STEEL   76

/* 16x16 OBJ_SMALL FX & HUD tile IDs (row y=64 -> 128..142, row y=80 -> 160..174) */
#define SPR_LASER_1      128
#define SPR_LASER_2      130
#define SPR_EXP1         132
#define SPR_EXP2         134
#define SPR_EXP3         136
#define SPR_EXP4         138
#define SPR_SMOKE        140
#define SPR_SHIELD       142

#define SPR_SHIELD_0     160
#define SPR_DIT_PAD      162
#define SPR_DAH_PAD      164
#define SPR_RETICLE      166
#define SPR_MEDKIT       168
#define SPR_POWER_P      170
#define SPR_DIVIDER      172
#define SPR_CURSOR       174

typedef struct {
  u8 active;
  u8 timer;
  u8 kind;   /* 0 = enemy explosion + rising laser, 1 = player shield hit smoke */
  u8 x;
  u8 y;
} bc_fx_t;

typedef struct {
  u8 active;
  u8 x;
  u8 y;
  u8 twin;
} bc_shot_t;

static bc_snes_player_t g_p[2];
static bc_fx_t   g_fx[6];
static bc_shot_t g_shots[6];
static u16 g_prev_pad[2] = {0, 0};
static u8  g_dit_flash[2] = {0, 0};
static u8  g_dah_flash[2] = {0, 0};
static u8  g_ship_x[2] = {44, 178};
static u8  g_shake = 0;

static u8  g_state = 0;      /* 0 = Title, 1 = Playing, 2 = Game Over */
static u8  g_two_player = 1; /* Default to 2P Split Screen */
static u8  g_mode = BC_SNES_MODE_MORSE;
static u8  g_music_on = 1;
static u8  g_menu_row = 0;
static u16 g_frame = 0;
static u16 g_scroll_y = 0;
static u8  g_oam_idx = 0;

static const char *k_mode_names[3] = {
  "BINARY   ",
  "MORSE TX ",
  "QUICK FOX"
};

static const u16 k_enemy_planes[6] = {
  SPR_ENEMY_GREEN,
  SPR_ENEMY_RED,
  SPR_ENEMY_GOLD,
  SPR_ENEMY_CYAN,
  SPR_ENEMY_SCOUT,
  SPR_BOSS_STEEL
};

static u16 read_pad_down(u8 idx) {
  u16 cur = padsCurrent(idx);
  u16 down = (u16)(cur & (u16)(~g_prev_pad[idx]));
  g_prev_pad[idx] = cur;
  return down;
}

static void oam_reset_frame(void) {
  g_oam_idx = 0;
}

static void oam_put16(u8 x, u8 y, u8 prio, u16 tile) {
  u16 id;
  if (g_oam_idx >= 120) return;
  id = (u16)(g_oam_idx * 4);
  oamSet(id, x, y, prio, 0, 0, tile, 0);
  oamSetEx(id, OBJ_SMALL, OBJ_SHOW);
  g_oam_idx++;
}

static void oam_put32(u8 x, u8 y, u8 prio, u16 tile) {
  u16 id;
  if (g_oam_idx >= 120) return;
  id = (u16)(g_oam_idx * 4);
  oamSet(id, x, y, prio, 0, 0, tile, 0);
  oamSetEx(id, OBJ_LARGE, OBJ_SHOW);
  g_oam_idx++;
}

static void oam_finish_frame(void) {
  u8 i;
  for (i = g_oam_idx; i < 120; i++) {
    oamSetVisible((u16)(i * 4), OBJ_HIDE);
  }
}

static void spawn_fx(u8 kind, u8 x, u8 y) {
  u8 i;
  for (i = 0; i < 6; i++) {
    if (!g_fx[i].active) {
      g_fx[i].active = 1;
      g_fx[i].timer = 20;
      g_fx[i].kind = kind;
      g_fx[i].x = x;
      g_fx[i].y = y;
      return;
    }
  }
  g_fx[0].active = 1;
  g_fx[0].timer = 20;
  g_fx[0].kind = kind;
  g_fx[0].x = x;
  g_fx[0].y = y;
}

static void spawn_shot(u8 x, u8 y, u8 twin) {
  u8 i;
  for (i = 0; i < 6; i++) {
    if (!g_shots[i].active) {
      g_shots[i].active = 1;
      g_shots[i].x = x;
      g_shots[i].y = y;
      g_shots[i].twin = twin;
      return;
    }
  }
  g_shots[0].active = 1;
  g_shots[0].x = x;
  g_shots[0].y = y;
  g_shots[0].twin = twin;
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

static void play_player_sfx(u8 idx, u8 x0) {
  bc_snes_player_t *p = &g_p[idx];
  u8 f = p->sfx_flags;
  u8 pan = g_two_player ? (idx == 0 ? 4 : 12) : 8;
  u8 volpan = (u8)((15 << 4) | pan);
  u8 fx_x, fx_y;
  p->sfx_flags = 0;
  if (!f) return;

  if (f & BC_SFX_DIT) {
    spcEffect(4, 0, volpan);
    g_dit_flash[idx] = 8;
    spawn_shot((u8)(g_ship_x[idx] + 8), 140, 0);
  }
  if (f & BC_SFX_DAH) {
    spcEffect(4, 1, volpan);
    g_dah_flash[idx] = 12;
    spawn_shot((u8)(g_ship_x[idx] + 8), 140, 1);
  }
  if (f & BC_SFX_CRUSH) {
    spcEffect(4, 2, volpan);
    if (p->mode == BC_SNES_MODE_QUICKFOX) {
      fx_x = (u8)((x0 + 6) * 8);
      fx_y = 76;
    } else {
      fx_x = (u8)((x0 + 1 + p->last_fx_lane * 5) * 8 + 4);
      fx_y = (u8)(28 + p->last_fx_row * 8);
    }
    spawn_fx(0, fx_x, fx_y);
    g_shake = 6;
  }
  if (f & BC_SFX_HIT) {
    spcEffect(4, 3, volpan);
    spawn_fx(1, (u8)(g_ship_x[idx] + 8), 152);
    g_shake = 10;
  }
}

static void clear_screen(void) {
  u8 y;
  for (y = 0; y < 28; y++) {
    consoleDrawText(0, y, "                                ");
  }
}

static void draw_title_text(void) {
  consoleDrawText(5, 2,  "BURNOUT: BITS CRUSH");
  consoleDrawText(6, 4,  "16-BIT AIR STRIKE!");

  consoleDrawText(8, 10, "PLAYERS: ");
  consoleDrawText(17, 10, g_two_player ? "2P SPLIT" : "1P SOLO ");

  consoleDrawText(8, 12, "MODE:    ");
  consoleDrawText(17, 12, (char *)k_mode_names[g_mode]);

  consoleDrawText(8, 14, "MUSIC:   ");
  consoleDrawText(17, 14, g_music_on ? "ON      " : "OFF     ");

  consoleDrawText(6, 18, "PRESS START TO FLY");
  consoleDrawText(3, 22, "B/LT:DIT(0)  A/RT:DAH(1)");
  consoleDrawText(3, 24, "X/R:FIRE     Y/L:CLEAR");
  consoleDrawText(4, 26, "SELECT:TOGGLE MUSIC");
}

static void draw_title_sprites(void) {
  u8 cy = (u8)((10 + g_menu_row * 2) * 8 - 4);
  u8 bob = (u8)((g_frame >> 4) & 3);
  u8 sway = (u8)((g_frame >> 3) & 7);
  if (bob == 3) bob = 1;
  if (sway > 3) sway = (u8)(7 - sway);

  /* Flame cursor chevron next to selected menu option */
  oam_put16((u8)(44 + bob), cy, 3, SPR_CURSOR);

  /* Live V-formation squadron flying over the scrolling archipelago! */
  oam_put32((u8)(112 + sway), 46, 2, SPR_P1_JET);
  oam_put32((u8)(68 + sway),  58, 2, SPR_P2_JET);
  oam_put32((u8)(156 + sway), 58, 2, SPR_P2_JET);

  /* Enemy bombers patrolling the upper corners */
  oam_put32(14, (u8)(18 + bob), 2, SPR_ENEMY_GREEN);
  oam_put32(210, (u8)(18 + bob), 2, SPR_ENEMY_GOLD);

  /* Twin laser & missile pod accents next to PRESS START */
  oam_put16(24, 140, 3, SPR_DIT_PAD);
  oam_put16(216, 140, 3, SPR_DAH_PAD);
}

static void start_match(void) {
  u8 i;
  u16 seed = g_frame ? g_frame : 0x5EED;
  clear_screen();
  for (i = 0; i < 6; i++) {
    g_fx[i].active = 0;
    g_shots[i].active = 0;
  }
  g_dit_flash[0] = g_dit_flash[1] = 0;
  g_dah_flash[0] = g_dah_flash[1] = 0;
  g_shake = 0;
  g_ship_x[0] = g_two_player ? 44 : 108;
  g_ship_x[1] = 180;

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
  u8 y, i, row, col, px, py;
  u8 target_x;
  u16 max_yfp = 0;
  u8 lock_x = 0, lock_y = 0, has_lock = 0;
  char ch;
  char hint[6];

  /* Top HUD text */
  consoleDrawText(x0, 1, "P%d L%d %5u ", (int)(idx + 1), (int)p->level, (unsigned)p->score);
  consoleDrawText((u8)(x0 + 7), 2, "CB:%dX  ", (int)p->combo);

  /* Hardware Shield sprites in HUD */
  for (i = 0; i < 3; i++) {
    oam_put16((u8)(x0 * 8 + i * 16), 14, 3, (i < p->shields) ? SPR_SHIELD : SPR_SHIELD_0);
  }
  if (p->combo >= 3) {
    oam_put16((u8)((x0 + 13) * 8), 14, 3, SPR_POWER_P);
  }

  /* Clear playfield text rows 4..20 */
  for (y = 4; y < 21; y++) {
    consoleDrawText(x0, y, "               ");
  }

  if (!p->alive) {
    consoleDrawText((u8)(x0 + 3), 11, "SHOT DOWN");
    consoleDrawText((u8)(x0 + 2), 13, "SCORE:%u", (unsigned)p->score);
    return;
  }

  target_x = (u8)((x0 + 5) * 8);

  if (p->mode == BC_SNES_MODE_QUICKFOX) {
    ch = bc_snes_quickfox_char(p->fox_pos);
    bc_snes_morse_copy(ch, hint);
    consoleDrawText((u8)(x0 + 1), 6,  "QUICK FOX %d/%d", (int)(p->fox_pos + 1), (int)bc_snes_quickfox_len());
    consoleDrawText((u8)(x0 + 6), 12, "%c", ch);
    consoleDrawText((u8)(x0 + 4), 14, "CW:%-5s", hint);
    consoleDrawText((u8)(x0 + 2), 16, "LOOPS: %d", (int)p->fox_loops);
    /* Boss fortress bomber hovering in center of airspace */
    px = (u8)((x0 + 5) * 8);
    py = (u8)(62 + ((g_frame >> 4) & 3));
    oam_put32(px, py, 2, SPR_BOSS_STEEL);
    oam_put16((u8)(px + 8), (u8)(py + 8), 3, SPR_RETICLE);
  } else {
    for (i = 0; i < BC_SNES_MAX_PACKETS; i++) {
      if (!p->pkts[i].active) continue;
      row = (u8)(4 + (p->pkts[i].y_fp >> BC_SNES_ROW_SHIFT));
      col = (u8)(x0 + p->pkts[i].lane * 5);
      /* Sub-pixel smooth descent for 32x32 enemy plane! */
      py = (u8)(26 + (p->pkts[i].y_fp >> 5));
      px = (u8)(col * 8 + 4);

      if (row >= 4 && row < 20) {
        u16 enemy_tile = k_enemy_planes[(p->pkts[i].lane + p->level + i) % 6];
        oam_put32(px, py, 2, enemy_tile);

        if (p->pkts[i].y_fp >= max_yfp) {
          max_yfp = p->pkts[i].y_fp;
          target_x = px;
          lock_x = (u8)(px + 8);
          lock_y = (u8)(py + 8);
          has_lock = 1;
        }

        if (p->mode == BC_SNES_MODE_BINARY) {
          consoleDrawText((u8)(col + 1), row, "%3d", (int)p->pkts[i].value);
        } else {
          ch = (char)p->pkts[i].value;
          if (p->level <= 3) {
            bc_snes_morse_copy(ch, hint);
            consoleDrawText(col, row, "%c%s", ch, hint);
          } else {
            consoleDrawText((u8)(col + 1), row, " %c ", ch);
          }
        }
      }
    }
    /* Pulsing lock-on reticle over lowest threat */
    if (has_lock && ((g_frame >> 3) & 1)) {
      oam_put16(lock_x, lock_y, 3, SPR_RETICLE);
    }
  }

  /* Smoothly glide player fighter jet toward the active target lane */
  if (g_ship_x[idx] + 2 < target_x) g_ship_x[idx] = (u8)(g_ship_x[idx] + 2);
  else if (g_ship_x[idx] > target_x + 2) g_ship_x[idx] = (u8)(g_ship_x[idx] - 2);
  else g_ship_x[idx] = target_x;

  /* 32x32 Player Fighter Jet at bottom of airspace with fire recoil */
  py = (u8)(148 + ((g_dit_flash[idx] || g_dah_flash[idx]) ? 2 : ((g_frame >> 4) & 1)));
  oam_put32(g_ship_x[idx], py, 3, (idx == 0) ? SPR_P1_JET : SPR_P2_JET);

  /* Bottom Input Console + DIT/DAH Missile Pod Indicators */
  if (p->mode == BC_SNES_MODE_BINARY) {
    consoleDrawText((u8)(x0 + 3), 24, "IN:%3d (%d)", (int)p->reg_val, (int)p->typed_len);
  } else {
    consoleDrawText((u8)(x0 + 3), 24, "CW:%-6s ", p->morse_len ? p->morse_buf : "...");
  }

  py = (u8)(186 - (g_dit_flash[idx] ? 3 : 0));
  oam_put16((u8)(x0 * 8 + 2), py, 3, SPR_DIT_PAD);
  py = (u8)(186 - (g_dah_flash[idx] ? 3 : 0));
  oam_put16((u8)((x0 + 13) * 8 - 2), py, 3, SPR_DAH_PAD);

  if (g_dit_flash[idx]) g_dit_flash[idx]--;
  if (g_dah_flash[idx]) g_dah_flash[idx]--;
}

static void draw_active_fx(void) {
  u8 i;
  u16 tile;

  /* Rising player laser shots */
  for (i = 0; i < 6; i++) {
    if (!g_shots[i].active) continue;
    oam_put16(g_shots[i].x, g_shots[i].y, 3, g_shots[i].twin ? SPR_LASER_2 : SPR_LASER_1);
    if (g_shots[i].y <= 12) {
      g_shots[i].active = 0;
    } else {
      g_shots[i].y = (u8)(g_shots[i].y - 8);
    }
  }

  /* 4-frame fiery explosions + smoke + twin beam */
  for (i = 0; i < 6; i++) {
    if (!g_fx[i].active) continue;
    if (g_fx[i].kind == 0) {
      if (g_fx[i].timer > 15) {
        tile = SPR_EXP1;
        if (g_fx[i].y < 148) {
          oam_put16(g_fx[i].x, (u8)(g_fx[i].y + 18), 3, SPR_LASER_2);
        }
      } else if (g_fx[i].timer > 10) {
        tile = SPR_EXP2;
      } else if (g_fx[i].timer > 5) {
        tile = SPR_EXP3;
      } else if (g_fx[i].timer > 2) {
        tile = SPR_EXP4;
      } else {
        tile = SPR_SMOKE;
      }
      oam_put16(g_fx[i].x, g_fx[i].y, 3, tile);
    } else {
      tile = (g_fx[i].timer > 10) ? SPR_EXP2 : SPR_SMOKE;
      oam_put16(g_fx[i].x, g_fx[i].y, 3, tile);
    }
    g_fx[i].timer--;
    if (g_fx[i].timer == 0) g_fx[i].active = 0;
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
  u16 sx, sy;

  /* 1. Boot SPC700 audio driver */
  spcBoot();

  /* 2. Init BG0 outlined arcade text console (palette 1 -> colors 16..31) */
  consoleSetTextVramBGAdr(0x6800);
  consoleSetTextVramAdr(0x3000);
  consoleSetTextOffset(0x0100);
  consoleInitText(1, 16 * 2, &snesfont, &snespal);

  /* 3. Init BG1 scrolling 16-color Pacific Archipelago (palette 0 -> colors 0..15) */
  bgInitTileSet(1, &bg_grid_tiles, &bg_grid_pal, 0,
                (&bg_grid_tiles_end - &bg_grid_tiles), 16 * 2, BG_16COLORS, 0x4000);
  bgInitMapSet(1, &bg_grid_map, (&bg_grid_map_end - &bg_grid_map), SC_32x32, 0x1000);

  /* 4. Init 128x128 Hardware OAM Sprites (VRAM 0x0000, OBJ_SIZE16_L32: 16x16 + 32x32 planes) */
  oamInitGfxSet(&spr_tiles, (&spr_tiles_end - &spr_tiles),
                &spr_pal, (&spr_pal_end - &spr_pal), 0, 0x0000, OBJ_SIZE16_L32);

  /* 5. Load SPC700 soundbank + soundtrack + 4 SFX */
  spcSetBank(&SOUNDBANK__);
  load_audio_and_sfx();

  /* 6. Configure Mode 1 layers */
  bgSetGfxPtr(0, 0x2000);
  bgSetMapPtr(0, 0x6800, SC_32x32);
  setMode(BG_MODE1, 0);
  bgSetDisable(2);

  clear_screen();
  draw_title_text();
  setScreenOn();

  while (1) {
    p1_down = read_pad_down(0);
    p2_down = read_pad_down(1);
    g_frame++;

    /* Smooth 60fps vertical scrolling Pacific Archipelago + hit screen shake */
    g_scroll_y--;
    sx = 0;
    sy = g_scroll_y;
    if (g_shake) {
      sx = (g_shake & 1) ? 3 : (u16)(256 - 3);
      sy = (u16)(g_scroll_y + ((g_shake & 2) ? 2 : 0));
      g_shake--;
    }
    bgSetScroll(1, sx, sy);

    if (p1_down & KEY_SELECT) {
      g_music_on = g_music_on ? 0 : 1;
      if (g_music_on) {
        spcPlay(0);
        spcSetModuleVolume(150);
      } else {
        spcStop();
      }
      if (g_state == 0) draw_title_text();
    }

    oam_reset_frame();

    if (g_state == 0) {
      if (p1_down & KEY_UP) {
        g_menu_row = (g_menu_row == 0) ? 2 : (u8)(g_menu_row - 1);
        draw_title_text();
      } else if (p1_down & KEY_DOWN) {
        g_menu_row = (u8)((g_menu_row + 1) % 3);
        draw_title_text();
      } else if (p1_down & (KEY_LEFT | KEY_RIGHT | KEY_A)) {
        if (g_menu_row == 0) g_two_player = g_two_player ? 0 : 1;
        else if (g_menu_row == 1) g_mode = (u8)((g_mode + 1) % 3);
        else {
          g_music_on = g_music_on ? 0 : 1;
          if (g_music_on) { spcPlay(0); spcSetModuleVolume(150); }
          else { spcStop(); }
        }
        draw_title_text();
      } else if (p1_down & KEY_START) {
        start_match();
      }
      draw_title_sprites();
    } else if (g_state == 1) {
      handle_pad_input(0, p1_down);
      bc_snes_player_step(&g_p[0]);
      play_player_sfx(0, g_two_player ? 0 : 8);

      if (g_two_player) {
        handle_pad_input(1, p2_down);
        bc_snes_player_step(&g_p[1]);
        play_player_sfx(1, 17);
        draw_player_board(0, 0);
        draw_player_board(1, 17);
        /* Shaded steel & amber radar divider rail down the center */
        for (y = 0; y < 14; y++) {
          oam_put16(120, (u8)(y * 16), 2, SPR_DIVIDER);
        }
      } else {
        draw_player_board(0, 8);
      }

      draw_active_fx();

      if (!g_p[0].alive && (!g_two_player || !g_p[1].alive)) {
        g_state = 2;
        consoleDrawText(6, 26, "START:RETRY  B:TITLE");
      }
    } else {
      draw_active_fx();
      if (p1_down & KEY_START) {
        start_match();
      } else if (p1_down & KEY_B) {
        g_state = 0;
        clear_screen();
        draw_title_text();
      }
    }

    oam_finish_frame();
    spcProcess();
    WaitForVBlank();
  }
  return 0;
}
