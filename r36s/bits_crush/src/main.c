/* BURNOUT: BITS CRUSH - Native R36S Linux PortMaster Edition (640x480 60FPS)
 * Maximum-graphics curved synthwave warp grid, SDF glowing packet cards with Morse pills,
 * live RF oscilloscope, plasma lasers, particle explosions, manual L/R Specials & Power-Ups,
 * full raw-joystick Button Setup wizard (controls.cfg), 1P Solo & 2P Split,
 * 44.1 kHz stereo synthwave soundtrack + phase-accurate 600 Hz CW tones.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "sdl2_dyn.h"
#include "audio_synth.h"
#include "gfx_neon.h"

#define MODE_BINARY   0
#define MODE_MORSE    1
#define MODE_QUICKFOX 2

#define MAX_PKTS      6
#define MAX_PARTS     128
#define MAX_LASERS    6
#define MAX_POPUPS    12

/* Configurable raw-joystick actions (saved to controls.cfg) */
enum {
  ACT_DIT = 0,
  ACT_DAH,
  ACT_SUB,
  ACT_CLR,
  ACT_LASER,
  ACT_EMP,
  ACT_START,
  ACT_SEL,
  ACT_COUNT
};

#define BIND_NONE 0
#define BIND_BTN  1
#define BIND_AXP  2
#define BIND_AXN  3

typedef struct {
  int type;
  int code;
} bind_t;

static const char *const k_act_keys[ACT_COUNT] = {
  "DIT", "DAH", "SUBMIT", "CLEAR", "LASER", "EMP", "START", "SELECT"
};

static const char *const k_act_labels[ACT_COUNT] = {
  "DIT (0) / BACK",
  "DAH (1) / CONFIRM",
  "FIRE / SUBMIT",
  "CLEAR INPUT",
  "LASER BURST (L)",
  "EMP + SHIELD (R)",
  "START",
  "SELECT / MUSIC"
};

/* Default R36S raw joystick layout (Nintendo B/A orientation; fully remappable in Setup) */
static bind_t g_binds[ACT_COUNT] = {
  { BIND_BTN, 0 },   /* DIT (0) / B */
  { BIND_BTN, 1 },   /* DAH (1) / A */
  { BIND_BTN, 2 },   /* SUBMIT  / X */
  { BIND_BTN, 3 },   /* CLEAR   / Y */
  { BIND_BTN, 4 },   /* LASER   / L1 */
  { BIND_BTN, 5 },   /* EMP     / R1 */
  { BIND_BTN, 13 },  /* START */
  { BIND_BTN, 12 }   /* SELECT */
};

static const char *const k_morse[26] = {
  ".-",   "-...", "-.-.", "-..",  ".",    "..-.", "--.",  "....", "..",
  ".---", "-.-",  ".-..", "--",   "-.",   "---",  ".--.", "--.-", ".-.",
  "...",  "-",    "..-",  "...-", ".--",  "-..-", "-.--", "--.."
};

static const char k_quickfox[] = "THEQUICKBROWNFOXJUMPSOVERTHELAZYDOG";
static const char *const k_mode_names[3] = { "BINARY", "MORSE TX", "QUICK FOX" };

typedef struct {
  int active;
  int lane;       /* 0..2 */
  int value;      /* 1..255 or 'A'..'Z' */
  int is_boss;
  float x, y;
  float speed;
  float spawn_t;
} pkt_t;

typedef struct {
  int active;
  float x, y, vx, vy;
  float life, max_life;
  uint8_t r, g, b;
  float size;
} particle_t;

typedef struct {
  int active;
  float x0, y0, x1, y1;
  float life;
  uint8_t r, g, b;
} laser_t;

typedef struct {
  int active;
  float x, y;
  float life;
  char text[18];
  uint8_t r, g, b;
} popup_t;

typedef struct {
  int mode;
  int alive;
  int shields;
  int level;
  int clears;
  int combo;
  int max_combo;
  int score;
  float fever;        /* 0..100 special energy (50 per L/R special) */
  float fever_flash;
  float emp_timer;    /* >0 = EMP Slow power-up active */
  float shake;
  float hit_flash;
  float dit_glow;
  float dah_glow;

  uint32_t rng;
  float spawn_cd;
  float morse_cd;

  int reg_val;
  int typed_len;
  char morse_buf[8];
  int morse_len;

  int fox_pos;
  int fox_loops;

  pkt_t pkts[MAX_PKTS];
  particle_t parts[MAX_PARTS];
  laser_t lasers[MAX_LASERS];
  popup_t popups[MAX_POPUPS];
} player_t;

static player_t g_p[2];
static int g_state = 0;       /* 0 = Title, 1 = Playing, 2 = Game Over, 3 = Button Setup */
static int g_two_player = 0;  /* Default 1P Solo on handheld R36S; toggleable to 2P Split */
static int g_mode = MODE_MORSE;
static int g_menu_row = 0;
static float g_time = 0.0f;

/* Button Setup wizard state */
static int g_cfg_step = 0;
static float g_cfg_cooldown = 0.0f;
static float g_cfg_skip_timer = 8.0f;
static float g_cfg_saved_flash = 0.0f;
static char g_last_raw[32] = "PRESS ANY BUTTON";

static void bind_format(const bind_t *b, char *out, size_t n) {
  if (b->type == BIND_BTN) snprintf(out, n, "BTN %d", b->code);
  else if (b->type == BIND_AXP) snprintf(out, n, "AXIS %d+", b->code);
  else if (b->type == BIND_AXN) snprintf(out, n, "AXIS %d-", b->code);
  else snprintf(out, n, "NONE");
}

static void controls_load(void) {
  FILE *f = fopen("controls.cfg", "r");
  if (!f) return;
  char key[32];
  int type, code;
  while (fscanf(f, "%31s %d %d", key, &type, &code) == 3) {
    for (int i = 0; i < ACT_COUNT; i++) {
      if (strcmp(key, k_act_keys[i]) == 0 && type >= BIND_NONE && type <= BIND_AXN) {
        g_binds[i].type = type;
        g_binds[i].code = code;
        break;
      }
    }
  }
  fclose(f);
  fprintf(stderr, "Bits Crush: loaded controls.cfg\n");
}

static void controls_save(void) {
  FILE *f = fopen("controls.cfg", "w");
  if (!f) {
    fprintf(stderr, "Bits Crush: failed to write controls.cfg\n");
    return;
  }
  for (int i = 0; i < ACT_COUNT; i++) {
    fprintf(f, "%s %d %d\n", k_act_keys[i], g_binds[i].type, g_binds[i].code);
  }
  fclose(f);
  fprintf(stderr, "Bits Crush: saved controls.cfg\n");
}

static int is_any_bound_btn(int btn) {
  for (int i = 0; i < ACT_COUNT; i++) {
    if (g_binds[i].type == BIND_BTN && g_binds[i].code == btn) return 1;
  }
  return 0;
}

static int bind_matches_btn(int act, int btn) {
  return g_binds[act].type == BIND_BTN && g_binds[act].code == btn;
}

static int bind_matches_axis(int act, int axis, int dir) {
  if (dir > 0) return g_binds[act].type == BIND_AXP && g_binds[act].code == axis;
  if (dir < 0) return g_binds[act].type == BIND_AXN && g_binds[act].code == axis;
  return 0;
}

static uint32_t rng_next(player_t *p) {
  p->rng = p->rng * 1664525u + 1013904223u;
  return p->rng >> 16;
}

static char decode_morse(const char *buf, int len) {
  if (len <= 0 || len > 5) return 0;
  for (int i = 0; i < 26; i++) {
    if ((int)strlen(k_morse[i]) == len && memcmp(k_morse[i], buf, (size_t)len) == 0) {
      return (char)('A' + i);
    }
  }
  return 0;
}

static void spawn_explosion(player_t *p, float x, float y, uint8_t r, uint8_t g, uint8_t b, int count) {
  int spawned = 0;
  for (int i = 0; i < MAX_PARTS && spawned < count; i++) {
    if (!p->parts[i].active) {
      float ang = ((float)(rng_next(p) % 360)) * ((float)M_PI / 180.0f);
      float spd = 55.0f + (float)(rng_next(p) % 190);
      p->parts[i].active = 1;
      p->parts[i].x = x;
      p->parts[i].y = y;
      p->parts[i].vx = cosf(ang) * spd;
      p->parts[i].vy = sinf(ang) * spd - 35.0f;
      p->parts[i].max_life = 0.35f + (float)(rng_next(p) % 35) * 0.01f;
      p->parts[i].life = p->parts[i].max_life;
      p->parts[i].r = (spawned % 3 == 0) ? 255 : r;
      p->parts[i].g = (spawned % 3 == 0) ? 250 : g;
      p->parts[i].b = (spawned % 3 == 0) ? 200 : b;
      p->parts[i].size = (spawned % 4 == 0) ? 3.0f : 1.8f;
      spawned++;
    }
  }
}

static void spawn_laser(player_t *p, float x0, float y0, float x1, float y1, uint8_t r, uint8_t g, uint8_t b) {
  for (int i = 0; i < MAX_LASERS; i++) {
    if (!p->lasers[i].active) {
      p->lasers[i].active = 1;
      p->lasers[i].x0 = x0; p->lasers[i].y0 = y0;
      p->lasers[i].x1 = x1; p->lasers[i].y1 = y1;
      p->lasers[i].life = 0.22f;
      p->lasers[i].r = r; p->lasers[i].g = g; p->lasers[i].b = b;
      return;
    }
  }
}

static void spawn_popup(player_t *p, float x, float y, const char *txt, uint8_t r, uint8_t g, uint8_t b) {
  for (int i = 0; i < MAX_POPUPS; i++) {
    if (!p->popups[i].active) {
      p->popups[i].active = 1;
      p->popups[i].x = x;
      p->popups[i].y = y;
      p->popups[i].life = 0.85f;
      snprintf(p->popups[i].text, sizeof(p->popups[i].text), "%s", txt);
      p->popups[i].r = r; p->popups[i].g = g; p->popups[i].b = b;
      return;
    }
  }
}

static void player_init(player_t *p, int mode, uint32_t seed) {
  memset(p, 0, sizeof(*p));
  p->mode = mode;
  p->alive = 1;
  p->shields = 3;
  p->level = 1;
  p->rng = seed ? seed : 0x5EED1234u;
  p->spawn_cd = 0.25f;
}

static float board_lane_x(int bx, int bw, int lane) {
  return (float)bx + ((float)lane + 0.5f) * ((float)bw / 3.0f);
}

static void spawn_packet(player_t *p, int bx, int bw) {
  int slot = -1;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (!p->pkts[i].active) { slot = i; break; }
  }
  if (slot < 0) return;

  int lane = (int)(rng_next(p) % 3);
  int boss = (p->clears > 0 && (p->clears % 8) == 7);
  int val;
  if (p->mode == MODE_BINARY) {
    int bits = 3 + (p->level > 5 ? 5 : p->level);
    int mask = (1 << bits) - 1;
    val = 1 + (int)(rng_next(p) % (uint32_t)mask);
  } else {
    static const char *const k_unlock = "ETIANMSURWDKGOHVFLPJBXCYZQ";
    int pool = 6 + p->level * 4;
    if (pool > 26) pool = 26;
    val = (int)k_unlock[rng_next(p) % (uint32_t)pool];
  }

  pkt_t *pk = &p->pkts[slot];
  pk->active = 1;
  pk->lane = lane;
  pk->value = val;
  pk->is_boss = boss;
  pk->x = board_lane_x(bx, bw, lane);
  pk->y = 58.0f;
  pk->speed = (32.0f + (float)p->level * 6.5f) * (boss ? 0.72f : 1.0f);
  pk->spawn_t = g_time;
}

static void award_clear(player_t *p, int idx, float fx, float fy, int bx, int bw, int is_boss) {
  float pan = g_two_player ? (idx == 0 ? -0.55f : 0.55f) : 0.0f;
  float prev_fever = p->fever;
  p->clears++;
  p->combo++;
  if (p->combo > p->max_combo) p->max_combo = p->combo;
  int mult = 1 + p->combo / 4;
  int pts = (is_boss ? 250 : 100) * mult;
  p->score += pts;
  p->fever += is_boss ? 34.0f : 22.0f;
  if (p->fever > 100.0f) p->fever = 100.0f;

  int next_lv = 1 + p->clears / 7;
  if (next_lv > p->level) p->level = next_lv;

  audio_play_crush(pan, p->combo);
  spawn_laser(p, (float)(bx + bw / 2), 348.0f, fx, fy, 40, 235, 255);
  spawn_explosion(p, fx, fy, is_boss ? 255 : 255, is_boss ? 65 : 210, is_boss ? 160 : 50, is_boss ? 42 : 26);

  char buf[18];
  snprintf(buf, sizeof(buf), "+%d", pts);
  spawn_popup(p, fx, fy - 12.0f, buf, 255, 235, 95);

  if (prev_fever < 50.0f && p->fever >= 50.0f) {
    spawn_popup(p, (float)(bx + bw / 2), 160.0f, "L/R READY!", 80, 245, 255);
  }
}

/* L Special: LASER BURST - wipes all active packets on screen (costs 50% charge) */
static void player_fire_laser_burst(player_t *p, int idx, int bx, int bw) {
  if (!p->alive) return;
  (void)idx;
  if (p->fever < 50.0f) {
    spawn_popup(p, (float)(bx + bw / 2), 312.0f, "NEED 50% CHG", 255, 110, 145);
    return;
  }
  p->fever -= 50.0f;
  p->fever_flash = 0.65f;
  p->shake = 7.5f;
  audio_play_fever();

  if (p->mode == MODE_QUICKFOX) {
    int qlen = (int)strlen(k_quickfox);
    p->fox_pos++;
    if (p->fox_pos >= qlen) { p->fox_pos = 0; p->fox_loops++; }
    p->score += 250;
    p->clears++;
    spawn_laser(p, (float)(bx + bw / 2), 348.0f, (float)(bx + bw / 2), 190.0f, 255, 70, 200);
    spawn_explosion(p, (float)(bx + bw / 2), 190.0f, 80, 245, 255, 36);
    spawn_popup(p, (float)(bx + bw / 2), 162.0f, "LASER BURST!", 80, 245, 255);
    return;
  }

  int wiped = 0;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (p->pkts[i].active) {
      spawn_laser(p, (float)(bx + bw / 2), 348.0f, p->pkts[i].x, p->pkts[i].y, 255, 70, 200);
      spawn_explosion(p, p->pkts[i].x, p->pkts[i].y, 80, 245, 255, 26);
      p->score += p->pkts[i].is_boss ? 200 : 120;
      p->pkts[i].active = 0;
      p->clears++;
      wiped++;
    }
  }
  if (wiped == 0) {
    spawn_laser(p, (float)(bx + bw / 2), 348.0f, (float)(bx + bw / 4), 90.0f, 255, 70, 200);
    spawn_laser(p, (float)(bx + bw / 2), 348.0f, (float)(bx + (bw * 3) / 4), 90.0f, 80, 245, 255);
    p->score += 100;
  }
  spawn_popup(p, (float)(bx + bw / 2), 178.0f, "LASER BURST!", 80, 245, 255);
}

/* R Power-Up: EMP SLOW + SHIELD BOOST (costs 50% charge) */
static void player_fire_emp_powerup(player_t *p, int idx, int bx, int bw) {
  if (!p->alive) return;
  (void)idx;
  if (p->fever < 50.0f) {
    spawn_popup(p, (float)(bx + bw / 2), 312.0f, "NEED 50% CHG", 255, 110, 145);
    return;
  }
  p->fever -= 50.0f;
  p->emp_timer = 5.5f;
  p->fever_flash = 0.45f;
  p->shake = 4.0f;
  audio_play_fever();
  spawn_explosion(p, (float)(bx + bw / 2), 260.0f, 70, 210, 255, 32);

  if (p->shields < 3) {
    p->shields++;
    spawn_popup(p, (float)(bx + bw / 2), 178.0f, "EMP + SHIELD!", 110, 255, 190);
  } else {
    p->score += 300;
    spawn_popup(p, (float)(bx + bw / 2), 178.0f, "EMP SLOW +300!", 110, 235, 255);
  }
}

static int try_crush(player_t *p, int idx, int val, int bx, int bw) {
  int best = -1;
  float best_y = -1.0f;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (p->pkts[i].active && p->pkts[i].value == val && p->pkts[i].y > best_y) {
      best = i;
      best_y = p->pkts[i].y;
    }
  }
  if (best >= 0) {
    float fx = p->pkts[best].x, fy = p->pkts[best].y;
    int boss = p->pkts[best].is_boss;
    p->pkts[best].active = 0;
    award_clear(p, idx, fx, fy, bx, bw, boss);
    return 1;
  }
  return 0;
}

static void player_submit(player_t *p, int idx, int bx, int bw) {
  if (!p->alive) return;
  float pan = g_two_player ? (idx == 0 ? -0.55f : 0.55f) : 0.0f;
  if (p->mode == MODE_BINARY) {
    if (p->typed_len == 0) return;
    if (!try_crush(p, idx, p->reg_val, bx, bw)) p->combo = 0;
    p->reg_val = 0;
    p->typed_len = 0;
  } else if (p->mode == MODE_MORSE) {
    if (p->morse_len == 0) return;
    char ch = decode_morse(p->morse_buf, p->morse_len);
    p->morse_len = 0;
    p->morse_buf[0] = '\0';
    p->morse_cd = 0.0f;
    if (!ch || !try_crush(p, idx, (int)ch, bx, bw)) {
      p->combo = 0;
    }
  } else {
    if (p->morse_len == 0) return;
    char ch = decode_morse(p->morse_buf, p->morse_len);
    int qlen = (int)strlen(k_quickfox);
    char expected = k_quickfox[p->fox_pos % qlen];
    p->morse_len = 0;
    p->morse_buf[0] = '\0';
    p->morse_cd = 0.0f;
    if (ch == expected) {
      p->fox_pos++;
      if (p->fox_pos >= qlen) { p->fox_pos = 0; p->fox_loops++; }
      award_clear(p, idx, (float)(bx + bw / 2), 190.0f, bx, bw, p->fox_pos == 0);
    } else {
      p->combo = 0;
      p->hit_flash = 0.35f;
      p->shake = 5.0f;
      audio_play_hit(pan);
    }
  }
}

static void player_input_dit(player_t *p, int idx, int bx, int bw) {
  if (!p->alive) return;
  float pan = g_two_player ? (idx == 0 ? -0.55f : 0.55f) : 0.0f;
  p->dit_glow = 1.0f;
  audio_play_dit(pan);
  if (p->mode == MODE_BINARY) {
    if (p->typed_len < 8) {
      p->reg_val = (p->reg_val << 1);
      p->typed_len++;
      if (try_crush(p, idx, p->reg_val, bx, bw)) {
        p->reg_val = 0; p->typed_len = 0;
      }
    }
  } else {
    if (p->morse_len < 5) {
      p->morse_buf[p->morse_len++] = '.';
      p->morse_buf[p->morse_len] = '\0';
      p->morse_cd = 0.42f;
    }
  }
}

static void player_input_dah(player_t *p, int idx, int bx, int bw) {
  if (!p->alive) return;
  float pan = g_two_player ? (idx == 0 ? -0.55f : 0.55f) : 0.0f;
  p->dah_glow = 1.0f;
  audio_play_dah(pan);
  if (p->mode == MODE_BINARY) {
    if (p->typed_len < 8) {
      p->reg_val = (p->reg_val << 1) | 1;
      p->typed_len++;
      if (try_crush(p, idx, p->reg_val, bx, bw)) {
        p->reg_val = 0; p->typed_len = 0;
      }
    }
  } else {
    if (p->morse_len < 5) {
      p->morse_buf[p->morse_len++] = '-';
      p->morse_buf[p->morse_len] = '\0';
      p->morse_cd = 0.42f;
    }
  }
}

static void player_clear(player_t *p) {
  p->reg_val = 0; p->typed_len = 0;
  p->morse_len = 0; p->morse_buf[0] = '\0';
  p->morse_cd = 0.0f;
}

static void player_update(player_t *p, int idx, float dt, int bx, int bw) {
  if (p->dit_glow > 0.0f) p->dit_glow = fmaxf(0.0f, p->dit_glow - dt * 5.0f);
  if (p->dah_glow > 0.0f) p->dah_glow = fmaxf(0.0f, p->dah_glow - dt * 3.5f);
  if (p->shake > 0.0f) p->shake = fmaxf(0.0f, p->shake - dt * 24.0f);
  if (p->hit_flash > 0.0f) p->hit_flash = fmaxf(0.0f, p->hit_flash - dt * 2.5f);
  if (p->fever_flash > 0.0f) p->fever_flash = fmaxf(0.0f, p->fever_flash - dt * 1.8f);
  if (p->emp_timer > 0.0f) p->emp_timer = fmaxf(0.0f, p->emp_timer - dt);

  for (int i = 0; i < MAX_PARTS; i++) {
    if (!p->parts[i].active) continue;
    p->parts[i].life -= dt;
    if (p->parts[i].life <= 0.0f) { p->parts[i].active = 0; continue; }
    p->parts[i].x += p->parts[i].vx * dt;
    p->parts[i].y += p->parts[i].vy * dt;
    p->parts[i].vy += 260.0f * dt;
  }
  for (int i = 0; i < MAX_LASERS; i++) {
    if (!p->lasers[i].active) continue;
    p->lasers[i].life -= dt;
    if (p->lasers[i].life <= 0.0f) p->lasers[i].active = 0;
  }
  for (int i = 0; i < MAX_POPUPS; i++) {
    if (!p->popups[i].active) continue;
    p->popups[i].life -= dt;
    if (p->popups[i].life <= 0.0f) { p->popups[i].active = 0; continue; }
    p->popups[i].y -= 36.0f * dt;
  }

  if (!p->alive) return;

  if (p->mode != MODE_BINARY && p->morse_len > 0 && p->morse_cd > 0.0f) {
    p->morse_cd -= dt;
    if (p->morse_cd <= 0.0f) player_submit(p, idx, bx, bw);
  }

  if (p->mode != MODE_QUICKFOX) {
    float spd_mult = (p->emp_timer > 0.0f) ? 0.35f : 1.0f;
    p->spawn_cd -= dt * spd_mult;
    if (p->spawn_cd <= 0.0f) {
      spawn_packet(p, bx, bw);
      float cd = 2.05f - (float)p->level * 0.14f;
      if (cd < 0.75f) cd = 0.75f;
      p->spawn_cd = cd;
    }

    float pan = g_two_player ? (idx == 0 ? -0.55f : 0.55f) : 0.0f;
    for (int i = 0; i < MAX_PKTS; i++) {
      if (!p->pkts[i].active) continue;
      p->pkts[i].y += p->pkts[i].speed * spd_mult * dt;
      if (p->pkts[i].y >= 332.0f) {
        spawn_explosion(p, p->pkts[i].x, 336.0f, 255, 50, 70, 28);
        p->pkts[i].active = 0;
        p->combo = 0;
        p->hit_flash = 0.55f;
        p->shake = 9.0f;
        audio_play_hit(pan);
        if (p->shields > 0) p->shields--;
        if (p->shields == 0) p->alive = 0;
      }
    }
  }
}

static void draw_morse_pills(float cx, float cy, const char *code) {
  int len = (int)strlen(code);
  if (len == 0) return;
  float total_w = 0.0f;
  for (int i = 0; i < len; i++) {
    total_w += (code[i] == '-') ? 16.0f : 7.0f;
    if (i + 1 < len) total_w += 5.0f;
  }
  float x = cx - total_w * 0.5f;
  for (int i = 0; i < len; i++) {
    if (code[i] == '-') {
      draw_neon_card(x + 8.0f, cy, 8.0f, 3.2f, 3.0f, 255, 56, 175, 255, 130, 215, 5.0f, 0.55f);
      x += 21.0f;
    } else {
      draw_neon_card(x + 3.5f, cy, 3.5f, 3.2f, 3.0f, 40, 235, 255, 160, 250, 255, 5.0f, 0.55f);
      x += 12.0f;
    }
  }
}

static void render_board(player_t *p, int idx, int bx, int bw) {
  int ox = 0, oy = 0;
  if (p->shake > 0.2f) {
    ox = (int)(sinf(g_time * 90.0f) * p->shake);
    oy = (int)(cosf(g_time * 75.0f) * p->shake);
  }

  draw_synthwave_bg(g_time, g_audio.beat_pulse, p->fever_flash + p->fever * 0.003f, bx, bx + bw);

  if (p->emp_timer > 0.01f) {
    draw_rect_alpha(bx, 44, bw, 300, 20, 145, 255, 36);
  }

  /* Top HUD Glass Bar */
  draw_rect_alpha(bx, 0, bw, 44, 10, 6, 28, 210);
  draw_neon_line((float)bx, 44.0f, (float)(bx + bw), 44.0f, 80, 180, 255, 0.65f, 2);

  for (int i = 0; i < 3; i++) {
    draw_shield_icon(bx + 20 + i * 24, 22, i < p->shields);
  }

  char hud[32];
  snprintf(hud, sizeof(hud), "LV %d", p->level);
  draw_text_centered(bx + bw / 2, 10, hud, 2, 175, 230, 255, 255);
  snprintf(hud, sizeof(hud), "%dX", p->combo > 0 ? p->combo : 1);
  draw_text_centered(bx + bw / 2, 28, hud, 1, 255, 120, 220, 255);

  snprintf(hud, sizeof(hud), "%d", p->score);
  draw_text(bx + bw - 12 - (int)strlen(hud) * 12, 14, hud, 2, 255, 228, 96, 255);

  /* Falling Glowing Packet Cards (or Quick Fox Center Stage) */
  if (p->mode == MODE_QUICKFOX && p->alive) {
    int qlen = (int)strlen(k_quickfox);
    char target = k_quickfox[p->fox_pos % qlen];
    float cx = (float)(bx + bw / 2 + ox);
    float cy = 190.0f + oy;
    draw_neon_card(cx, cy, 56.0f, 44.0f, 14.0f, 255, 208, 64, 40, 24, 18, 18.0f, 0.72f);
    char chs[2] = { target, '\0' };
    draw_text_centered((int)cx, (int)cy - 26, chs, 5, 255, 252, 230, 255);
    draw_morse_pills(cx, cy + 24.0f, k_morse[target - 'A']);

    snprintf(hud, sizeof(hud), "QUICK FOX %d/%d", p->fox_pos + 1, qlen);
    draw_text_centered(bx + bw / 2, 92, hud, 2, 110, 235, 255, 255);
    snprintf(hud, sizeof(hud), "LOOPS: %d", p->fox_loops);
    draw_text_centered(bx + bw / 2, 265, hud, 2, 255, 165, 230, 255);
  } else {
    float card_hw = (bw >= 500) ? 54.0f : 44.0f;
    float card_hh = 24.0f;
    for (int i = 0; i < MAX_PKTS; i++) {
      if (!p->pkts[i].active) continue;
      pkt_t *pk = &p->pkts[i];
      float cx = pk->x + ox;
      float cy = pk->y + oy;

      uint8_t br = 255, bg = 205, bb = 56;
      uint8_t ir = 52,  ig = 36,  ib = 18;
      if (pk->is_boss) {
        br = 255; bg = 64; bb = 136;
        ir = 64;  ig = 14; ib = 38;
      } else if (p->mode == MODE_BINARY) {
        br = 48;  bg = 228; bb = 255;
        ir = 14;  ig = 40;  ib = 68;
      }

      draw_neon_card(cx, cy, card_hw, card_hh, 11.0f, br, bg, bb, ir, ig, ib, 13.0f, 0.62f);

      if (p->mode == MODE_BINARY) {
        char nb[8];
        snprintf(nb, sizeof(nb), "%d", pk->value);
        draw_text_centered((int)cx, (int)cy - 10, nb, 3, 240, 252, 255, 255);
      } else {
        char ch = (char)pk->value;
        char cs[2] = { ch, '\0' };
        int show_hint = (p->level <= 4);
        draw_text_centered((int)cx, (int)cy - (show_hint ? 18 : 10), cs, 3, 255, 252, 232, 255);
        if (show_hint && ch >= 'A' && ch <= 'Z') {
          draw_morse_pills(cx, cy + 12.0f, k_morse[ch - 'A']);
        }
      }
    }
  }

  /* Plasma Laser Beams & Particle Explosions */
  for (int i = 0; i < MAX_LASERS; i++) {
    if (!p->lasers[i].active) continue;
    float a = p->lasers[i].life / 0.22f;
    draw_neon_line(p->lasers[i].x0, p->lasers[i].y0, p->lasers[i].x1, p->lasers[i].y1,
                   p->lasers[i].r, p->lasers[i].g, p->lasers[i].b, a, 3);
  }
  for (int i = 0; i < MAX_PARTS; i++) {
    if (!p->parts[i].active) continue;
    float a = p->parts[i].life / p->parts[i].max_life;
    draw_glow_disc(p->parts[i].x, p->parts[i].y, p->parts[i].size, p->parts[i].size * 3.0f,
                   p->parts[i].r, p->parts[i].g, p->parts[i].b, a);
  }
  for (int i = 0; i < MAX_POPUPS; i++) {
    if (!p->popups[i].active) continue;
    uint8_t a = (uint8_t)fminf(255.0f, (p->popups[i].life / 0.85f) * 255.0f);
    draw_text_centered((int)p->popups[i].x, (int)p->popups[i].y, p->popups[i].text, 2,
                       p->popups[i].r, p->popups[i].g, p->popups[i].b, a);
  }

  /* Live RF Oscilloscope & Special Charge Deck */
  int sp_ready = (p->fever >= 50.0f);
  draw_neon_card((float)(bx + bw / 2), 372.0f, (float)(bw / 2 - 10), 28.0f, 9.0f,
                 sp_ready ? 255 : 48, sp_ready ? 80 : 210, sp_ready ? 215 : 255,
                 10, 12, 34, sp_ready ? 11.0f : 8.0f, sp_ready ? 0.55f : 0.40f);

  int sc_x0 = bx + 18, sc_w = bw - 36;
  float prev_x = (float)sc_x0, prev_y = 374.0f;
  for (int i = 0; i < 64; i++) {
    float sx = (float)sc_x0 + ((float)i / 63.0f) * (float)sc_w;
    int sidx = (g_audio.scope_pos + i * 2) & (SCOPE_SAMPLES - 1);
    float sy = 374.0f - g_audio.scope[sidx] * 18.0f;
    if (sy < 350.0f) sy = 350.0f;
    if (sy > 394.0f) sy = 394.0f;
    if (i > 0) draw_neon_line(prev_x, prev_y, sx, sy, 60, 240, 255, 0.85f, 2);
    prev_x = sx; prev_y = sy;
  }

  int bar_max = bw - 28;
  int fbw = (int)((float)bar_max * (p->fever / 100.0f));
  draw_rect_alpha(bx + 14, 348, bar_max, 5, 35, 30, 75, 170);
  if (fbw > 2) {
    draw_rect_alpha(bx + 14, 348, fbw, 5, sp_ready ? 255 : 80, sp_ready ? 70 : 185, sp_ready ? 210 : 255, 235);
    draw_rect_alpha(bx + 14, 348, fbw, 2, 180, 252, 255, 225);
  }
  draw_rect_alpha(bx + 14 + bar_max / 2, 347, 2, 7, 255, 255, 255, 220);

  if (p->mode == MODE_BINARY) {
    snprintf(hud, sizeof(hud), "REG: %d (%dB)", p->reg_val, p->typed_len);
    draw_text_centered(bx + bw / 2, 366, hud, 2, 210, 250, 255, 255);
  } else {
    if (p->morse_len > 0) {
      draw_morse_pills((float)(bx + bw / 2), 374.0f, p->morse_buf);
    } else if (p->emp_timer > 0.01f) {
      snprintf(hud, sizeof(hud), "EMP SLOW %.1fS", p->emp_timer);
      draw_text_centered(bx + bw / 2, 367, hud, 1, 110, 255, 210, 240);
    } else if (sp_ready) {
      draw_text_centered(bx + bw / 2, 367, "L:LASER BURST   R:EMP+SHIELD", 1, 255, 215, 120, 240);
    } else {
      draw_text_centered(bx + bw / 2, 367, "RF LIVE - KEY CW", 1, 130, 200, 240, 190);
    }
  }

  /* Huge Glowing DIT (Cyan) & DAH (Hot Magenta) Arcade Pads */
  float pad_hw = (float)(bw / 4 - 12);
  float dit_cx = (float)(bx + bw / 4);
  float dah_cx = (float)(bx + (bw * 3) / 4);
  float pad_cy = 442.0f;

  draw_neon_card(dit_cx, pad_cy - p->dit_glow * 3.0f, pad_hw, 24.0f, 10.0f,
                 30, 225, 255,
                 (uint8_t)(12 + p->dit_glow * 70),
                 (uint8_t)(95 + p->dit_glow * 120),
                 (uint8_t)(145 + p->dit_glow * 100),
                 10.0f + p->dit_glow * 10.0f, 0.55f + p->dit_glow * 0.45f);
  draw_text_centered((int)dit_cx, (int)(pad_cy - 8 - p->dit_glow * 3.0f),
                     p->mode == MODE_BINARY ? "0 (B)" : "DIT (B)", 2, 240, 255, 255, 255);

  draw_neon_card(dah_cx, pad_cy - p->dah_glow * 3.0f, pad_hw, 24.0f, 10.0f,
                 255, 42, 168,
                 (uint8_t)(125 + p->dah_glow * 100),
                 (uint8_t)(16 + p->dah_glow * 60),
                 (uint8_t)(88 + p->dah_glow * 100),
                 10.0f + p->dah_glow * 10.0f, 0.55f + p->dah_glow * 0.45f);
  draw_text_centered((int)dah_cx, (int)(pad_cy - 8 - p->dah_glow * 3.0f),
                     p->mode == MODE_BINARY ? "1 (A)" : "DAH (A)", 2, 255, 240, 250, 255);

  if (p->hit_flash > 0.01f) {
    draw_rect_alpha(bx, 0, bw, FB_H, 255, 25, 55, (uint8_t)(p->hit_flash * 140.0f));
  }
  if (p->fever_flash > 0.01f) {
    draw_rect_alpha(bx, 0, bw, FB_H, 80, 245, 255, (uint8_t)(p->fever_flash * 110.0f));
  }

  if (!p->alive) {
    draw_rect_alpha(bx, 0, bw, FB_H, 6, 4, 18, 165);
    draw_neon_card((float)(bx + bw / 2), 210.0f, (float)(bw / 2 - 22), 68.0f, 14.0f,
                   255, 70, 140, 24, 10, 42, 16.0f, 0.65f);
    draw_text_centered(bx + bw / 2, 168, "SIGNAL LOST", 3, 255, 95, 155, 255);
    snprintf(hud, sizeof(hud), "SCORE: %d", p->score);
    draw_text_centered(bx + bw / 2, 206, hud, 2, 255, 232, 110, 255);
    snprintf(hud, sizeof(hud), "MAX COMBO: %dX", p->max_combo);
    draw_text_centered(bx + bw / 2, 234, hud, 2, 110, 235, 255, 255);
    if (idx == 0) {
      draw_text_centered(bx + bw / 2, 304, "A/START:RETRY   B:TITLE", 2, 220, 235, 255, 255);
    }
  }
}

static void render_title(void) {
  draw_synthwave_bg(g_time, g_audio.beat_pulse, 0.0f, 0, FB_W);

  /* Hero Neon Logo Card */
  draw_neon_card(320.0f, 66.0f, 250.0f, 40.0f, 16.0f, 48, 224, 255, 16, 10, 44, 18.0f, 0.68f);
  draw_text_centered(320, 40, "BITS CRUSH", 4, 255, 235, 110, 255);
  draw_text_centered(320, 80, "R36S NEON ARCADE EDITION", 2, 120, 242, 255, 255);

  const char *labels[6] = {
    "PLAY GAME", "PLAYERS", "MODE", "SOUNDTRACK", "SETUP BUTTONS", "EXIT GAME"
  };
  char vals[6][24];
  snprintf(vals[0], sizeof(vals[0]), "PRESS A / B");
  snprintf(vals[1], sizeof(vals[1]), "%s", g_two_player ? "2P SPLIT" : "1P SOLO");
  snprintf(vals[2], sizeof(vals[2]), "%s", k_mode_names[g_mode]);
  snprintf(vals[3], sizeof(vals[3]), "%s", g_audio.music_on ? "SYNTHWAVE ON" : "OFF");
  snprintf(vals[4], sizeof(vals[4]), "MAP ALL KEYS");
  snprintf(vals[5], sizeof(vals[5]), "QUIT");

  for (int i = 0; i < 6; i++) {
    float cy = 142.0f + (float)i * 42.0f;
    int sel = (g_menu_row == i);
    uint8_t br = sel ? (i == 0 ? 255 : 255) : 85;
    uint8_t bg = sel ? (i == 0 ? 64  : 208) : 70;
    uint8_t bb = sel ? (i == 0 ? 180 : 64)  : 185;
    draw_neon_card(320.0f, cy, 224.0f, 16.0f, 9.0f,
                   br, bg, bb,
                   sel ? 52 : 16, sel ? 22 : 12, sel ? 38 : 44,
                   sel ? 12.0f : 5.0f, sel ? 0.68f : 0.28f);
    draw_text(118, (int)cy - 7, labels[i], 2, sel ? 255 : 175, sel ? 242 : 185, sel ? 190 : 230, 255);
    draw_text(348, (int)cy - 7, vals[i], 2, sel ? 95 : 190, sel ? 250 : 210, 255, 255);
  }

  if (g_cfg_saved_flash > 0.01f) {
    draw_text_centered(320, 390, "BUTTONS SAVED TO controls.cfg!", 2, 110, 255, 190, 255);
  } else {
    draw_text_centered(320, 394, "DPAD:NAV  A/B:SELECT  L:LASER  R:EMP", 2, 130, 235, 255, 235);
  }
  draw_text_centered(320, 426, "RAW PAD INPUT - ALL BUTTONS DETECTABLE IN SETUP", 1, 185, 185, 240, 220);
  draw_text_centered(320, 446, "IN-GAME: SELECT + START (OR SELECT + DIT) TO EXIT", 1, 160, 165, 220, 195);
}

static void render_config(void) {
  draw_synthwave_bg(g_time, g_audio.beat_pulse, 0.15f, 0, FB_W);

  draw_neon_card(320.0f, 44.0f, 250.0f, 26.0f, 12.0f, 48, 224, 255, 16, 10, 44, 14.0f, 0.65f);
  draw_text_centered(320, 28, "BUTTON SETUP WIZARD", 2, 255, 235, 110, 255);
  draw_text_centered(320, 50, "TAP EACH BUTTON ON YOUR R36S", 1, 140, 240, 255, 230);

  for (int i = 0; i < ACT_COUNT; i++) {
    float cy = 104.0f + (float)i * 34.0f;
    int active = (i == g_cfg_step);
    int done = (i < g_cfg_step);
    uint8_t br = active ? 255 : (done ? 70 : 75);
    uint8_t bg = active ? 205 : (done ? 235 : 70);
    uint8_t bb = active ? 60  : (done ? 170 : 165);
    draw_neon_card(320.0f, cy, 248.0f, 13.0f, 8.0f,
                   br, bg, bb,
                   active ? 54 : 14, active ? 32 : 12, active ? 20 : 38,
                   active ? 12.0f : 4.0f, active ? 0.70f : 0.25f);
    draw_text(94, (int)cy - 7, k_act_labels[i], 2,
              active ? 255 : (done ? 150 : 175),
              active ? 245 : (done ? 255 : 185),
              active ? 160 : (done ? 205 : 225), 255);
    char btxt[20];
    if (active) {
      snprintf(btxt, sizeof(btxt), "PRESS NOW...");
    } else {
      bind_format(&g_binds[i], btxt, sizeof(btxt));
    }
    draw_text(388, (int)cy - 7, btxt, 2,
              active ? 255 : 120,
              active ? 110 : 235,
              active ? 210 : 255, 255);
  }

  /* Live raw hardware detector + skip countdown */
  draw_neon_card(320.0f, 412.0f, 256.0f, 34.0f, 11.0f, 255, 64, 175, 24, 10, 44, 12.0f, 0.55f);
  char msg[64];
  snprintf(msg, sizeof(msg), "DETECTED: %s", g_last_raw);
  draw_text_centered(320, 392, msg, 2, 110, 250, 255, 255);
  snprintf(msg, sizeof(msg), "DPAD RIGHT TO SKIP  (AUTO-SKIP IN %dS)", (int)ceilf(g_cfg_skip_timer));
  draw_text_centered(320, 422, msg, 1, 255, 215, 130, 235);
}

static void start_match(void) {
  uint32_t seed = (uint32_t)(g_time * 10000.0f) ^ 0xA5A55A5Au;
  player_init(&g_p[0], g_mode, seed);
  if (g_two_player) {
    player_init(&g_p[1], g_mode, seed);
  } else {
    g_p[1].alive = 0;
  }
  g_state = 1;
}

static void start_config_wizard(void) {
  g_state = 3;
  g_cfg_step = 0;
  g_cfg_cooldown = 0.35f;
  g_cfg_skip_timer = 8.0f;
  snprintf(g_last_raw, sizeof(g_last_raw), "WAITING...");
}

static void config_capture(int type, int code) {
  if (g_cfg_cooldown > 0.0f) return;
  g_binds[g_cfg_step].type = type;
  g_binds[g_cfg_step].code = code;
  bind_format(&g_binds[g_cfg_step], g_last_raw, sizeof(g_last_raw));
  fprintf(stderr, "Bits Crush Setup: %s -> %s\n", k_act_keys[g_cfg_step], g_last_raw);
  audio_play_dit(0.0f);
  g_cfg_step++;
  g_cfg_cooldown = 0.28f;
  g_cfg_skip_timer = 8.0f;
  if (g_cfg_step >= ACT_COUNT) {
    controls_save();
    audio_play_fever();
    g_cfg_saved_flash = 3.5f;
    g_state = 0;
    g_menu_row = 0;
  }
}

static void write_ppm(const char *path) {
  FILE *f = fopen(path, "wb");
  if (!f) return;
  fprintf(f, "P6\n%d %d\n255\n", FB_W, FB_H);
  for (int i = 0; i < FB_W * FB_H; i++) {
    uint32_t p = g_fb[i];
    uint8_t rgb[3] = { (uint8_t)((p >> 16) & 255), (uint8_t)((p >> 8) & 255), (uint8_t)(p & 255) };
    fwrite(rgb, 1, 3, f);
  }
  fclose(f);
}

int main(int argc, char **argv) {
  audio_init_state();
  controls_load();

  if (argc >= 3 && strcmp(argv[1], "--screenshot") == 0) {
    g_two_player = 0;
    g_mode = MODE_MORSE;
    start_match();
    g_p[0].score = 4850;
    g_p[0].combo = 6;
    g_p[0].fever = 68.0f;
    g_p[0].level = 2;
    spawn_packet(&g_p[0], 0, FB_W); g_p[0].pkts[0].lane = 1; g_p[0].pkts[0].x = board_lane_x(0, FB_W, 1); g_p[0].pkts[0].y = 112.0f; g_p[0].pkts[0].value = 'W';
    spawn_packet(&g_p[0], 0, FB_W); g_p[0].pkts[1].lane = 0; g_p[0].pkts[1].x = board_lane_x(0, FB_W, 0); g_p[0].pkts[1].y = 198.0f; g_p[0].pkts[1].value = 'J';
    spawn_packet(&g_p[0], 0, FB_W); g_p[0].pkts[2].lane = 2; g_p[0].pkts[2].x = board_lane_x(0, FB_W, 2); g_p[0].pkts[2].y = 248.0f; g_p[0].pkts[2].value = 'S'; g_p[0].pkts[2].is_boss = 1;
    strcpy(g_p[0].morse_buf, ".-."); g_p[0].morse_len = 3;
    g_p[0].dit_glow = 0.85f;
    spawn_laser(&g_p[0], 320.0f, 348.0f, board_lane_x(0, FB_W, 1), 112.0f, 40, 235, 255);
    spawn_explosion(&g_p[0], board_lane_x(0, FB_W, 1), 112.0f, 255, 210, 50, 28);
    spawn_popup(&g_p[0], board_lane_x(0, FB_W, 1), 86.0f, "+200", 255, 235, 95);
    for (int i = 0; i < SCOPE_SAMPLES; i++) g_audio.scope[i] = sinf((float)i * 0.45f) * 0.7f;
    g_audio.beat_pulse = 0.65f;
    g_time = 2.4f;
    render_board(&g_p[0], 0, 0, FB_W);
    write_ppm(argv[2]);
    return 0;
  }

  if (!sdl2_load()) return 1;
  S.SetHint("SDL_RENDER_SCALE_QUALITY", "1");

  /* Use raw SDL_INIT_JOYSTICK so EVERY physical button (including START/SELECT/FN)
   * emits unfiltered SDL_JOYBUTTONDOWN / SDL_JOYHATMOTION / SDL_JOYAXISMOTION events. */
  if (S.Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO | SDL_INIT_JOYSTICK) != 0) {
    fprintf(stderr, "SDL_Init failed: %s\n", S.GetError());
    return 1;
  }

  SDL_Window *win = S.CreateWindow("BURNOUT: BITS CRUSH",
                                   SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED,
                                   FB_W, FB_H, SDL_WINDOW_SHOWN | SDL_WINDOW_FULLSCREEN_DESKTOP);
  if (!win) {
    win = S.CreateWindow("BURNOUT: BITS CRUSH",
                         SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED,
                         FB_W, FB_H, SDL_WINDOW_SHOWN);
  }
  if (!win) { S.Quit(); return 1; }

  S.ShowCursor(0);
  SDL_Renderer *ren = S.CreateRenderer(win, -1, SDL_RENDERER_ACCELERATED | SDL_RENDERER_PRESENTVSYNC);
  if (!ren) ren = S.CreateRenderer(win, -1, 0);
  S.RenderSetLogicalSize(ren, FB_W, FB_H);
  SDL_Texture *tex = S.CreateTexture(ren, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_STREAMING, FB_W, FB_H);

  SDL_AudioSpec want, have;
  memset(&want, 0, sizeof(want));
  want.freq = 44100;
  want.format = AUDIO_F32SYS;
  want.channels = 2;
  want.samples = 512;
  want.callback = audio_sdl_callback;
  SDL_AudioDeviceID adev = S.OpenAudioDevice(NULL, 0, &want, &have, 0);
  if (adev) S.PauseAudioDevice(adev, 0);

  /* Open up to 2 raw joysticks (R36S built-in + optional USB-C OTG P2) */
  int32_t pad_ids[2] = { -1, -1 };
  int8_t axis_state[2][16];
  memset(axis_state, 0, sizeof(axis_state));
  int npads = S.NumJoysticks();
  fprintf(stderr, "Bits Crush: detected %d raw joystick(s)\n", npads);
  for (int i = 0; i < npads && i < 2; i++) {
    SDL_Joystick *j = S.JoystickOpen(i);
    if (j) {
      pad_ids[i] = S.JoystickInstanceID(j);
      fprintf(stderr, "  pad %d: opened raw Joystick (id=%d)\n", i, pad_ids[i]);
    }
  }

  int running = 1;
  int sel_held = 0;
  uint32_t last_ms = S.GetTicks();

  while (running) {
    uint32_t now = S.GetTicks();
    float dt = (float)(now - last_ms) / 1000.0f;
    if (dt > 0.05f) dt = 0.05f;
    if (dt < 0.001f) dt = 0.016f;
    last_ms = now;
    g_time += dt;

    if (g_cfg_saved_flash > 0.0f) g_cfg_saved_flash = fmaxf(0.0f, g_cfg_saved_flash - dt);
    if (g_state == 3) {
      if (g_cfg_cooldown > 0.0f) g_cfg_cooldown = fmaxf(0.0f, g_cfg_cooldown - dt);
      g_cfg_skip_timer -= dt;
      if (g_cfg_skip_timer <= 0.0f) {
        g_cfg_step++;
        g_cfg_skip_timer = 8.0f;
        if (g_cfg_step >= ACT_COUNT) {
          controls_save();
          g_cfg_saved_flash = 3.5f;
          g_state = 0;
          g_menu_row = 0;
        }
      }
    }

    SDL_Event ev;
    while (S.PollEvent(&ev)) {
      if (ev.type == SDL_QUIT) { running = 0; break; }

      /* In Button Setup Wizard, capture raw joystick button / trigger axis directly */
      if (g_state == 3) {
        if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
          if (ev.key.keysym.sym == SDLK_ESCAPE) { g_state = 0; continue; }
          if (ev.key.keysym.sym == SDLK_RIGHT) {
            g_cfg_step++;
            g_cfg_skip_timer = 8.0f;
            if (g_cfg_step >= ACT_COUNT) { controls_save(); g_cfg_saved_flash = 3.5f; g_state = 0; }
            continue;
          }
        } else if (ev.type == SDL_JOYBUTTONDOWN) {
          config_capture(BIND_BTN, (int)ev.jbutton.button);
          continue;
        } else if (ev.type == SDL_JOYAXISMOTION) {
          int pidx = (pad_ids[1] >= 0 && ev.jaxis.which == pad_ids[1]) ? 1 : 0;
          int ax = (int)ev.jaxis.axis;
          if (ax < 16) {
            int dir = (ev.jaxis.value > 18000) ? 1 : (ev.jaxis.value < -18000 ? -1 : 0);
            int prev = axis_state[pidx][ax];
            axis_state[pidx][ax] = (int8_t)dir;
            /* Capture trigger/secondary axes (axis >= 2) during setup */
            if (dir != 0 && prev == 0 && ax >= 2) {
              config_capture(dir > 0 ? BIND_AXP : BIND_AXN, ax);
            }
          }
          continue;
        } else if (ev.type == SDL_JOYHATMOTION) {
          if ((ev.jhat.value & SDL_HAT_RIGHT) && g_cfg_cooldown <= 0.0f) {
            g_cfg_step++;
            g_cfg_cooldown = 0.25f;
            g_cfg_skip_timer = 8.0f;
            if (g_cfg_step >= ACT_COUNT) {
              controls_save();
              audio_play_fever();
              g_cfg_saved_flash = 3.5f;
              g_state = 0;
              g_menu_row = 0;
            }
          }
          continue;
        }
        continue;
      }

      int pidx = 0;
      int act_dit = 0, act_dah = 0, act_sub = 0, act_clr = 0;
      int act_up = 0, act_dn = 0, act_lt = 0, act_rt = 0;
      int act_start = 0, act_sel = 0;
      int act_laser = 0, act_emp = 0;

      if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
        int sym = ev.key.keysym.sym;
        if (sym == SDLK_ESCAPE) { running = 0; break; }
        if (sym == SDLK_UP) act_up = 1;
        if (sym == SDLK_DOWN) act_dn = 1;
        if (sym == SDLK_LEFT) { act_lt = 1; act_dit = 1; }
        if (sym == SDLK_RIGHT) { act_rt = 1; act_dah = 1; }
        if (sym == SDLK_z || sym == SDLK_b) act_dit = 1;
        if (sym == SDLK_x || sym == SDLK_a) act_dah = 1;
        if (sym == SDLK_q || sym == SDLK_l) act_laser = 1;
        if (sym == SDLK_e || sym == SDLK_r) act_emp = 1;
        if (sym == SDLK_SPACE) act_sub = 1;
        if (sym == SDLK_BACKSPACE) act_clr = 1;
        if (sym == SDLK_RETURN) act_start = 1;
        if (sym == SDLK_m) act_sel = 1;
      } else if (ev.type == SDL_JOYBUTTONDOWN || ev.type == SDL_JOYBUTTONUP) {
        int down = (ev.type == SDL_JOYBUTTONDOWN);
        pidx = (pad_ids[1] >= 0 && ev.jbutton.which == pad_ids[1]) ? 1 : 0;
        int b = (int)ev.jbutton.button;
        if (bind_matches_btn(ACT_SEL, b)) sel_held = down;
        if (down) {
          if (sel_held && (bind_matches_btn(ACT_START, b) || bind_matches_btn(ACT_DIT, b))) {
            running = 0; break;
          }
          if (bind_matches_btn(ACT_DIT, b)) act_dit = 1;
          if (bind_matches_btn(ACT_DAH, b)) act_dah = 1;
          if (bind_matches_btn(ACT_SUB, b)) act_sub = 1;
          if (bind_matches_btn(ACT_CLR, b)) act_clr = 1;
          if (bind_matches_btn(ACT_LASER, b)) act_laser = 1;
          if (bind_matches_btn(ACT_EMP, b)) act_emp = 1;
          if (bind_matches_btn(ACT_START, b)) act_start = 1;
          if (bind_matches_btn(ACT_SEL, b)) act_sel = 1;
          /* R36S GO-Super Gamepad fallback: D-pad as raw buttons 8..11 when unbound */
          if (!is_any_bound_btn(b)) {
            if (b == 8) act_up = 1;
            else if (b == 9) act_dn = 1;
            else if (b == 10) { act_lt = 1; act_dit = 1; }
            else if (b == 11) { act_rt = 1; act_dah = 1; }
          }
        }
      } else if (ev.type == SDL_JOYAXISMOTION) {
        pidx = (pad_ids[1] >= 0 && ev.jaxis.which == pad_ids[1]) ? 1 : 0;
        int ax = (int)ev.jaxis.axis;
        if (ax < 16) {
          int dir = (ev.jaxis.value > 18000) ? 1 : (ev.jaxis.value < -18000 ? -1 : 0);
          int prev = axis_state[pidx][ax];
          axis_state[pidx][ax] = (int8_t)dir;
          if (dir != 0 && prev == 0) {
            /* Left analog stick navigation */
            if (ax == 0 && dir < 0) { act_lt = 1; act_dit = 1; }
            if (ax == 0 && dir > 0) { act_rt = 1; act_dah = 1; }
            if (ax == 1 && dir < 0) act_up = 1;
            if (ax == 1 && dir > 0) act_dn = 1;
            /* User-bound axis triggers (e.g. L2/R2) */
            if (bind_matches_axis(ACT_DIT, ax, dir)) act_dit = 1;
            if (bind_matches_axis(ACT_DAH, ax, dir)) act_dah = 1;
            if (bind_matches_axis(ACT_SUB, ax, dir)) act_sub = 1;
            if (bind_matches_axis(ACT_CLR, ax, dir)) act_clr = 1;
            if (bind_matches_axis(ACT_LASER, ax, dir)) act_laser = 1;
            if (bind_matches_axis(ACT_EMP, ax, dir)) act_emp = 1;
            if (bind_matches_axis(ACT_START, ax, dir)) act_start = 1;
            if (bind_matches_axis(ACT_SEL, ax, dir)) act_sel = 1;
          }
        }
      } else if (ev.type == SDL_JOYHATMOTION) {
        pidx = (pad_ids[1] >= 0 && ev.jhat.which == pad_ids[1]) ? 1 : 0;
        if (ev.jhat.value & SDL_HAT_UP) act_up = 1;
        if (ev.jhat.value & SDL_HAT_DOWN) act_dn = 1;
        if (ev.jhat.value & SDL_HAT_LEFT) { act_lt = 1; act_dit = 1; }
        if (ev.jhat.value & SDL_HAT_RIGHT) { act_rt = 1; act_dah = 1; }
      }

      if (act_sel) {
        g_audio.music_on = !g_audio.music_on;
      }

      if (g_state == 0) {
        if (act_up) g_menu_row = (g_menu_row + 5) % 6;
        if (act_dn) g_menu_row = (g_menu_row + 1) % 6;
        if (act_start) {
          start_match();
        } else if (act_lt || act_rt) {
          if (g_menu_row == 1) g_two_player = !g_two_player;
          else if (g_menu_row == 2) g_mode = (g_mode + (act_rt ? 1 : 2)) % 3;
          else if (g_menu_row == 3) g_audio.music_on = !g_audio.music_on;
        } else if (act_dah || act_dit) {
          if (g_menu_row == 0) start_match();
          else if (g_menu_row == 1) g_two_player = !g_two_player;
          else if (g_menu_row == 2) g_mode = (g_mode + 1) % 3;
          else if (g_menu_row == 3) g_audio.music_on = !g_audio.music_on;
          else if (g_menu_row == 4) start_config_wizard();
          else if (g_menu_row == 5) { running = 0; break; }
        }
      } else if (g_state == 1) {
        int bx = g_two_player ? (pidx == 0 ? 0 : 320) : 0;
        int bw = g_two_player ? 320 : 640;
        if (g_two_player || pidx == 0) {
          if (act_dit) player_input_dit(&g_p[pidx], pidx, bx, bw);
          if (act_dah) player_input_dah(&g_p[pidx], pidx, bx, bw);
          if (act_sub) player_submit(&g_p[pidx], pidx, bx, bw);
          if (act_clr) player_clear(&g_p[pidx]);
          if (act_laser) player_fire_laser_burst(&g_p[pidx], pidx, bx, bw);
          if (act_emp) player_fire_emp_powerup(&g_p[pidx], pidx, bx, bw);
        }
      } else if (g_state == 2) {
        if (act_start || act_dah) start_match();
        else if (act_dit) g_state = 0;
      }
    }

    if (g_state == 0) {
      render_title();
    } else if (g_state == 3) {
      render_config();
    } else {
      if (g_two_player) {
        player_update(&g_p[0], 0, dt, 0, 320);
        player_update(&g_p[1], 1, dt, 320, 320);
        render_board(&g_p[0], 0, 0, 320);
        render_board(&g_p[1], 1, 320, 320);
        draw_neon_line(320.0f, 0.0f, 320.0f, (float)FB_H, 80, 235, 255, 0.95f, 3);
      } else {
        player_update(&g_p[0], 0, dt, 0, 640);
        render_board(&g_p[0], 0, 0, 640);
      }
      if (g_state == 1 && !g_p[0].alive && (!g_two_player || !g_p[1].alive)) {
        g_state = 2;
      }
    }

    S.UpdateTexture(tex, NULL, g_fb, FB_W * (int)sizeof(uint32_t));
    S.SetRenderDrawColor(ren, 0, 0, 0, 255);
    S.RenderClear(ren);
    S.RenderCopy(ren, tex, NULL, NULL);
    S.RenderPresent(ren);
    S.Delay(1);
  }

  if (adev) S.CloseAudioDevice(adev);
  S.DestroyTexture(tex);
  S.DestroyRenderer(ren);
  S.DestroyWindow(win);
  S.Quit();
  return 0;
}
