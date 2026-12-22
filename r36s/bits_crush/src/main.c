/* BURNOUT: BITS CRUSH - Native R36S Linux PortMaster Edition (640x480 60FPS)
 * Single-player MORSE TX (Koch progression with persistent Morse pills) & QUICK FOX
 * (16-drill scrolling pangram ribbon), real-time quarter-res Gaussian bloom, expanding
 * neon shockwave rings, chromatic aberration impacts, CRT scanlines, live RF oscilloscope,
 * manual L/R Specials & Power-Ups, full raw-joystick Button Setup wizard (controls.cfg),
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

#define MODE_MORSE    0
#define MODE_QUICKFOX 1
#define MODE_COUNT    2

#define MAX_PKTS      6
#define MAX_PARTS     144
#define MAX_LASERS    8
#define MAX_RINGS     16
#define MAX_POPUPS    12

#define PANGRAM_COUNT 16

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
  "DIT / BACK",
  "DAH / CONFIRM",
  "FIRE / SUBMIT",
  "CLEAR INPUT",
  "LASER BURST (L)",
  "EMP + SHIELD (R)",
  "START",
  "SELECT / MUSIC"
};

/* Default R36S raw joystick layout (Nintendo B/A orientation; fully remappable in Setup) */
static bind_t g_binds[ACT_COUNT] = {
  { BIND_BTN, 0 },   /* DIT     / B */
  { BIND_BTN, 1 },   /* DAH     / A */
  { BIND_BTN, 2 },   /* SUBMIT  / X */
  { BIND_BTN, 3 },   /* CLEAR   / Y */
  { BIND_BTN, 4 },   /* LASER   / L1 */
  { BIND_BTN, 5 },   /* EMP     / R1 */
  { BIND_BTN, 13 },  /* START */
  { BIND_BTN, 12 }   /* SELECT */
};

/* ITU International Morse Table: A-Z (0..25) and 0-9 (26..35) */
static const char *const k_morse_az[26] = {
  ".-",   "-...", "-.-.", "-..",  ".",    "..-.", "--.",  "....", "..",
  ".---", "-.-",  ".-..", "--",   "-.",   "---",  ".--.", "--.-", ".-.",
  "...",  "-",    "..-",  "...-", ".--",  "-..-", "-.--", "--.."
};

static const char *const k_morse_09[10] = {
  "-----", ".----", "..---", "...--", "....-",
  ".....", "-....", "--...", "---..", "----."
};

/* Exact 1936 Koch unlock order & pool sizes from core/bits_crush.c */
static const char k_koch_order[26] = {
  'E','T','A','N', 'I','M','S','O', 'R','K','D','U',
  'G','W','L','F','C', 'P','H','B','V','Y', 'Q','J','X','Z'
};

static int koch_pool_size(int lv) {
  static const int k_sizes[6] = { 4, 8, 12, 17, 22, 26 };
  if (lv <= 1) return 4;
  return lv <= 6 ? k_sizes[lv - 1] : 26;
}

/* Exact 16-drill progressive CW curriculum from core/bits_crush.c & web/bits_crush.js */
static const char *const k_pangrams[PANGRAM_COUNT] = {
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
  "EXQUISITE JAZZ PHOBIA QUARTZ VEX"
};

static const char *const k_pangram_titles[PANGRAM_COUNT] = {
  "1943 E/T WARMUP",
  "2-CODE WORDS",
  "TM 11-459 BASICS",
  "1936 KOCH SET",
  "RADIO DISPATCH",
  "1943 FIELD CQ",
  "SHORT SENTENCE",
  "HARD LETTERS",
  "QUICK FOX PANGRAM",
  "PANGRAM II",
  "PANGRAM III",
  "PANGRAM IV",
  "MASTERED: QUARTZ",
  "MASTERED: WALTZ",
  "MASTERED: ZEPPELIN",
  "MASTERED: EXQUISITE"
};

static const char *const k_mode_names[MODE_COUNT] = { "MORSE TX", "QUICK FOX" };

typedef struct {
  int active;
  int lane;       /* 0..2 */
  int value;      /* 'A'..'Z' */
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
  float rad, max_rad;
  float life, max_life;
  uint8_t r, g, b;
} ring_t;

typedef struct {
  int active;
  float x, y;
  float life;
  char text[22];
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
  float chroma;       /* 0..1 chromatic aberration burst */
  float hit_flash;
  float dit_glow;
  float dah_glow;

  uint32_t rng;
  int last_spawn_val;
  float spawn_cd;
  float morse_cd;

  char morse_buf[8];
  int morse_len;

  /* Quick Fox 16-drill scrolling ribbon state */
  int fox_drill;
  int fox_pos;
  int fox_len;
  int fox_loops;
  float fox_scroll_x;
  int fox_scroll_init;

  pkt_t pkts[MAX_PKTS];
  particle_t parts[MAX_PARTS];
  laser_t lasers[MAX_LASERS];
  ring_t rings[MAX_RINGS];
  popup_t popups[MAX_POPUPS];
} player_t;

static player_t g_p;
static int g_state = 0;       /* 0 = Title, 1 = Playing, 2 = Game Over, 3 = Button Setup */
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

static const char *morse_for_char(char ch) {
  if (ch >= 'A' && ch <= 'Z') return k_morse_az[ch - 'A'];
  if (ch >= '0' && ch <= '9') return k_morse_09[ch - '0'];
  return NULL;
}

static char decode_morse(const char *buf, int len) {
  if (len <= 0 || len > 5) return 0;
  for (int i = 0; i < 26; i++) {
    if ((int)strlen(k_morse_az[i]) == len && memcmp(k_morse_az[i], buf, (size_t)len) == 0) {
      return (char)('A' + i);
    }
  }
  for (int i = 0; i < 10; i++) {
    if ((int)strlen(k_morse_09[i]) == len && memcmp(k_morse_09[i], buf, (size_t)len) == 0) {
      return (char)('0' + i);
    }
  }
  return 0;
}

static void spawn_explosion(player_t *p, float x, float y, uint8_t r, uint8_t g, uint8_t b, int count) {
  int spawned = 0;
  for (int i = 0; i < MAX_PARTS && spawned < count; i++) {
    if (!p->parts[i].active) {
      float ang = ((float)(rng_next(p) % 360)) * ((float)M_PI / 180.0f);
      float spd = 60.0f + (float)(rng_next(p) % 210);
      p->parts[i].active = 1;
      p->parts[i].x = x;
      p->parts[i].y = y;
      p->parts[i].vx = cosf(ang) * spd;
      p->parts[i].vy = sinf(ang) * spd - 38.0f;
      p->parts[i].max_life = 0.35f + (float)(rng_next(p) % 38) * 0.01f;
      p->parts[i].life = p->parts[i].max_life;
      p->parts[i].r = (spawned % 3 == 0) ? 255 : r;
      p->parts[i].g = (spawned % 3 == 0) ? 250 : g;
      p->parts[i].b = (spawned % 3 == 0) ? 205 : b;
      p->parts[i].size = (spawned % 4 == 0) ? 3.2f : 1.9f;
      spawned++;
    }
  }
}

static void spawn_ring(player_t *p, float x, float y, float max_rad, float dur, uint8_t r, uint8_t g, uint8_t b) {
  for (int i = 0; i < MAX_RINGS; i++) {
    if (!p->rings[i].active) {
      p->rings[i].active = 1;
      p->rings[i].x = x;
      p->rings[i].y = y;
      p->rings[i].rad = 8.0f;
      p->rings[i].max_rad = max_rad;
      p->rings[i].max_life = dur;
      p->rings[i].life = dur;
      p->rings[i].r = r;
      p->rings[i].g = g;
      p->rings[i].b = b;
      return;
    }
  }
}

static void spawn_laser(player_t *p, float x0, float y0, float x1, float y1, uint8_t r, uint8_t g, uint8_t b) {
  for (int i = 0; i < MAX_LASERS; i++) {
    if (!p->lasers[i].active) {
      p->lasers[i].active = 1;
      p->lasers[i].x0 = x0; p->lasers[i].y0 = y0;
      p->lasers[i].x1 = x1; p->lasers[i].y1 = y1;
      p->lasers[i].life = 0.24f;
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
      p->popups[i].life = 0.90f;
      snprintf(p->popups[i].text, sizeof(p->popups[i].text), "%s", txt);
      p->popups[i].r = r; p->popups[i].g = g; p->popups[i].b = b;
      return;
    }
  }
}

static void quickfox_load_drill(player_t *p, int drill_idx) {
  p->fox_drill = drill_idx % PANGRAM_COUNT;
  const char *txt = k_pangrams[p->fox_drill];
  p->fox_len = (int)strlen(txt);
  p->fox_pos = 0;
  while (p->fox_pos < p->fox_len && txt[p->fox_pos] == ' ') p->fox_pos++;
  p->fox_scroll_init = 0;
  p->shields = 3;
  p->morse_len = 0;
  p->morse_buf[0] = '\0';
  p->morse_cd = 0.0f;
}

static void player_init(player_t *p, int mode, uint32_t seed) {
  memset(p, 0, sizeof(*p));
  p->mode = mode;
  p->alive = 1;
  p->shields = 3;
  p->level = 1;
  p->rng = seed ? seed : 0x5EED1234u;
  p->spawn_cd = 0.25f;
  if (mode == MODE_QUICKFOX) {
    quickfox_load_drill(p, 0);
  }
}

static float board_lane_x(int lane) {
  return ((float)lane + 0.5f) * ((float)FB_W / 3.0f);
}

static void spawn_packet(player_t *p) {
  int slot = -1;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (!p->pkts[i].active) { slot = i; break; }
  }
  if (slot < 0) return;

  int lane = (int)(rng_next(p) % 3);
  int boss = (p->clears > 0 && (p->clears % 8) == 7);

  /* Exact Koch pool progression from core/bits_crush.c */
  int val;
  if (boss) {
    int lo = koch_pool_size(p->level);
    int hi = koch_pool_size(p->level + 1);
    if (hi <= lo) lo = 0;
    val = (int)k_koch_order[lo + (int)(rng_next(p) % (uint32_t)(hi - lo))];
  } else {
    int pool = koch_pool_size(p->level);
    val = (int)k_koch_order[rng_next(p) % (uint32_t)pool];
    for (int tries = 0; tries < 6 && val == p->last_spawn_val; tries++) {
      val = (int)k_koch_order[rng_next(p) % (uint32_t)pool];
    }
  }
  p->last_spawn_val = val;

  pkt_t *pk = &p->pkts[slot];
  pk->active = 1;
  pk->lane = lane;
  pk->value = val;
  pk->is_boss = boss;
  pk->x = board_lane_x(lane);
  pk->y = 58.0f;
  pk->speed = (30.0f + (float)p->level * 6.0f) * (boss ? 0.72f : 1.0f);
  pk->spawn_t = g_time;
}

static void award_clear(player_t *p, float fx, float fy, int is_boss) {
  float prev_fever = p->fever;
  p->clears++;
  p->combo++;
  if (p->combo > p->max_combo) p->max_combo = p->combo;
  int mult = 1 + p->combo / 4;
  int pts = (is_boss ? 250 : 100) * mult;
  p->score += pts;
  p->fever += is_boss ? 34.0f : 22.0f;
  if (p->fever > 100.0f) p->fever = 100.0f;

  if (p->mode == MODE_MORSE) {
    int next_lv = 1 + p->clears / 7;
    if (next_lv > p->level) {
      p->level = next_lv;
      p->fever_flash = 0.45f;
      p->chroma = 0.65f;
      spawn_ring(p, (float)(FB_W / 2), 180.0f, 180.0f, 0.55f, 255, 225, 80);
      char lvbuf[22];
      snprintf(lvbuf, sizeof(lvbuf), "LEVEL %d!", p->level);
      spawn_popup(p, (float)(FB_W / 2), 130.0f, lvbuf, 255, 235, 95);
    }
  }

  audio_play_crush(0.0f, p->combo);
  spawn_laser(p, (float)(FB_W / 2), 348.0f, fx, fy, 40, 235, 255);
  spawn_explosion(p, fx, fy, is_boss ? 255 : 255, is_boss ? 65 : 210, is_boss ? 160 : 50, is_boss ? 44 : 26);
  spawn_ring(p, fx, fy, is_boss ? 125.0f : 72.0f, is_boss ? 0.48f : 0.34f,
             is_boss ? 255 : 60, is_boss ? 70 : 240, is_boss ? 195 : 255);
  if (is_boss) {
    p->shake = fmaxf(p->shake, 6.0f);
    p->chroma = fmaxf(p->chroma, 0.75f);
  }

  char buf[22];
  snprintf(buf, sizeof(buf), "+%d", pts);
  spawn_popup(p, fx, fy - 14.0f, buf, 255, 235, 95);

  if (prev_fever < 50.0f && p->fever >= 50.0f) {
    spawn_popup(p, (float)(FB_W / 2), 156.0f, "L/R READY!", 80, 245, 255);
  }
}

/* L Special: LASER BURST - wipes all active packets (or blasts next 3 Quick Fox chars; costs 50% charge) */
static void player_fire_laser_burst(player_t *p) {
  if (!p->alive) return;
  if (p->fever < 50.0f) {
    spawn_popup(p, (float)(FB_W / 2), 312.0f, "NEED 50% CHG", 255, 110, 145);
    return;
  }
  p->fever -= 50.0f;
  p->fever_flash = 0.70f;
  p->shake = 8.0f;
  p->chroma = 0.95f;
  audio_play_fever();

  if (p->mode == MODE_QUICKFOX) {
    const char *txt = k_pangrams[p->fox_drill];
    float fx = 205.0f, fy = 192.0f;
    spawn_laser(p, (float)(FB_W / 2), 348.0f, fx, fy, 255, 70, 200);
    spawn_explosion(p, fx, fy, 80, 245, 255, 38);
    spawn_ring(p, fx, fy, 150.0f, 0.50f, 255, 70, 200);
    for (int step = 0; step < 3 && p->fox_pos < p->fox_len; step++) {
      if (txt[p->fox_pos] != ' ') {
        p->score += 220;
        p->clears++;
      }
      p->fox_pos++;
      while (p->fox_pos < p->fox_len && txt[p->fox_pos] == ' ') p->fox_pos++;
    }
    if (p->fox_pos >= p->fox_len) {
      p->level++;
      if (p->fox_drill + 1 >= PANGRAM_COUNT) p->fox_loops++;
      quickfox_load_drill(p, p->fox_drill + 1);
      spawn_popup(p, (float)(FB_W / 2), 140.0f, "DRILL CLEAR!", 110, 255, 190);
    } else {
      spawn_popup(p, fx, 142.0f, "LASER BURST!", 80, 245, 255);
    }
    return;
  }

  int wiped = 0;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (p->pkts[i].active) {
      spawn_laser(p, (float)(FB_W / 2), 348.0f, p->pkts[i].x, p->pkts[i].y, 255, 70, 200);
      spawn_explosion(p, p->pkts[i].x, p->pkts[i].y, 80, 245, 255, 28);
      spawn_ring(p, p->pkts[i].x, p->pkts[i].y, 95.0f, 0.42f, 255, 70, 200);
      p->score += p->pkts[i].is_boss ? 200 : 120;
      p->pkts[i].active = 0;
      p->clears++;
      wiped++;
    }
  }
  if (wiped == 0) {
    spawn_laser(p, (float)(FB_W / 2), 348.0f, 160.0f, 90.0f, 255, 70, 200);
    spawn_laser(p, (float)(FB_W / 2), 348.0f, 480.0f, 90.0f, 80, 245, 255);
    p->score += 100;
  }
  spawn_ring(p, (float)(FB_W / 2), 240.0f, 220.0f, 0.55f, 80, 245, 255);
  spawn_popup(p, (float)(FB_W / 2), 178.0f, "LASER BURST!", 80, 245, 255);
}

/* R Power-Up: EMP SLOW + SHIELD BOOST (costs 50% charge) */
static void player_fire_emp_powerup(player_t *p) {
  if (!p->alive) return;
  if (p->fever < 50.0f) {
    spawn_popup(p, (float)(FB_W / 2), 312.0f, "NEED 50% CHG", 255, 110, 145);
    return;
  }
  p->fever -= 50.0f;
  p->emp_timer = 5.5f;
  p->fever_flash = 0.48f;
  p->shake = 4.5f;
  p->chroma = 0.70f;
  audio_play_fever();
  spawn_explosion(p, (float)(FB_W / 2), 250.0f, 70, 210, 255, 34);
  spawn_ring(p, (float)(FB_W / 2), 250.0f, 240.0f, 0.60f, 70, 235, 255);

  if (p->shields < 3) {
    p->shields++;
    spawn_popup(p, (float)(FB_W / 2), 178.0f, "EMP + SHIELD!", 110, 255, 190);
  } else {
    p->score += 300;
    spawn_popup(p, (float)(FB_W / 2), 178.0f, "EMP SLOW +300!", 110, 235, 255);
  }
}

static int try_crush(player_t *p, int val) {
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
    award_clear(p, fx, fy, boss);
    return 1;
  }
  return 0;
}

static void player_submit(player_t *p) {
  if (!p->alive || p->morse_len == 0) return;
  char ch = decode_morse(p->morse_buf, p->morse_len);
  p->morse_len = 0;
  p->morse_buf[0] = '\0';
  p->morse_cd = 0.0f;

  if (p->mode == MODE_MORSE) {
    if (!ch || !try_crush(p, (int)ch)) {
      p->combo = 0;
    }
  } else {
    const char *txt = k_pangrams[p->fox_drill];
    char expected = (p->fox_pos < p->fox_len) ? txt[p->fox_pos] : 'E';
    if (ch == expected) {
      p->fox_pos++;
      while (p->fox_pos < p->fox_len && txt[p->fox_pos] == ' ') p->fox_pos++;
      int finished = (p->fox_pos >= p->fox_len);
      award_clear(p, 205.0f, 192.0f, finished);
      if (finished) {
        p->level++;
        if (p->fox_drill + 1 >= PANGRAM_COUNT) p->fox_loops++;
        quickfox_load_drill(p, p->fox_drill + 1);
        p->fever_flash = 0.55f;
        p->chroma = 0.75f;
        spawn_ring(p, 320.0f, 192.0f, 220.0f, 0.58f, 100, 255, 175);
        spawn_popup(p, 320.0f, 138.0f, "DRILL CLEAR!", 110, 255, 190);
      }
    } else {
      p->combo = 0;
      p->hit_flash = 0.35f;
      p->shake = 5.0f;
      p->chroma = 0.55f;
      audio_play_hit(0.0f);
    }
  }
}

static void player_input_dit(player_t *p) {
  if (!p->alive) return;
  p->dit_glow = 1.0f;
  audio_play_dit(0.0f);
  spawn_ring(p, (float)(FB_W / 4), 442.0f, 52.0f, 0.24f, 40, 235, 255);
  if (p->morse_len < 5) {
    p->morse_buf[p->morse_len++] = '.';
    p->morse_buf[p->morse_len] = '\0';
    p->morse_cd = 0.42f;
  }
}

static void player_input_dah(player_t *p) {
  if (!p->alive) return;
  p->dah_glow = 1.0f;
  audio_play_dah(0.0f);
  spawn_ring(p, (float)((FB_W * 3) / 4), 442.0f, 52.0f, 0.24f, 255, 56, 175);
  if (p->morse_len < 5) {
    p->morse_buf[p->morse_len++] = '-';
    p->morse_buf[p->morse_len] = '\0';
    p->morse_cd = 0.42f;
  }
}

static void player_clear(player_t *p) {
  p->morse_len = 0;
  p->morse_buf[0] = '\0';
  p->morse_cd = 0.0f;
}

/* Compute cumulative character X positions along Quick Fox scrolling ribbon */
static float quickfox_char_x(const char *txt, int idx) {
  const float cell_w = 68.0f;
  const float space_w = 30.0f;
  float cursor = 0.0f;
  for (int i = 0; i < idx; i++) {
    cursor += (txt[i] == ' ') ? space_w : cell_w;
  }
  float step = (txt[idx] == ' ') ? space_w : cell_w;
  return cursor + step * 0.5f;
}

static void player_update(player_t *p, float dt) {
  if (p->dit_glow > 0.0f) p->dit_glow = fmaxf(0.0f, p->dit_glow - dt * 5.0f);
  if (p->dah_glow > 0.0f) p->dah_glow = fmaxf(0.0f, p->dah_glow - dt * 3.5f);
  if (p->shake > 0.0f) p->shake = fmaxf(0.0f, p->shake - dt * 24.0f);
  if (p->chroma > 0.0f) p->chroma = fmaxf(0.0f, p->chroma - dt * 2.8f);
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
  for (int i = 0; i < MAX_RINGS; i++) {
    if (!p->rings[i].active) continue;
    p->rings[i].life -= dt;
    if (p->rings[i].life <= 0.0f) { p->rings[i].active = 0; continue; }
    float t = 1.0f - (p->rings[i].life / p->rings[i].max_life);
    float ease = 1.0f - (1.0f - t) * (1.0f - t);
    p->rings[i].rad = 8.0f + ease * p->rings[i].max_rad;
  }
  for (int i = 0; i < MAX_POPUPS; i++) {
    if (!p->popups[i].active) continue;
    p->popups[i].life -= dt;
    if (p->popups[i].life <= 0.0f) { p->popups[i].active = 0; continue; }
    p->popups[i].y -= 36.0f * dt;
  }

  if (!p->alive) return;

  if (p->morse_len > 0 && p->morse_cd > 0.0f) {
    p->morse_cd -= dt;
    if (p->morse_cd <= 0.0f) player_submit(p);
  }

  if (p->mode == MODE_QUICKFOX) {
    const char *txt = k_pangrams[p->fox_drill];
    int target_idx = (p->fox_pos < p->fox_len) ? p->fox_pos : (p->fox_len - 1);
    float target_x = quickfox_char_x(txt, target_idx);
    if (!p->fox_scroll_init) {
      p->fox_scroll_x = target_x;
      p->fox_scroll_init = 1;
    } else {
      float diff = target_x - p->fox_scroll_x;
      if (fabsf(diff) < 0.5f) p->fox_scroll_x = target_x;
      else p->fox_scroll_x += diff * fminf(1.0f, dt * 12.0f);
    }
  } else {
    float spd_mult = (p->emp_timer > 0.0f) ? 0.35f : 1.0f;
    p->spawn_cd -= dt * spd_mult;
    if (p->spawn_cd <= 0.0f) {
      spawn_packet(p);
      float cd = 2.05f - (float)p->level * 0.14f;
      if (cd < 0.75f) cd = 0.75f;
      p->spawn_cd = cd;
    }

    for (int i = 0; i < MAX_PKTS; i++) {
      if (!p->pkts[i].active) continue;
      p->pkts[i].y += p->pkts[i].speed * spd_mult * dt;
      if (p->pkts[i].y >= 332.0f) {
        spawn_explosion(p, p->pkts[i].x, 336.0f, 255, 50, 70, 30);
        spawn_ring(p, p->pkts[i].x, 336.0f, 110.0f, 0.45f, 255, 50, 85);
        p->pkts[i].active = 0;
        p->combo = 0;
        p->hit_flash = 0.55f;
        p->shake = 9.0f;
        p->chroma = 0.90f;
        audio_play_hit(0.0f);
        if (p->shields > 0) p->shields--;
        if (p->shields == 0) p->alive = 0;
      }
    }
  }
}

/* Draw Morse code pills; tint_mode: 0=standard cyan/magenta, 1=completed green, 2=active (highlights matched prefix) */
static void draw_morse_pills_styled(float cx, float cy, const char *code, int tint_mode, int matched_len, float alpha_scale) {
  if (!code) return;
  int len = (int)strlen(code);
  if (len == 0) return;
  float total_w = 0.0f;
  for (int i = 0; i < len; i++) {
    total_w += (code[i] == '-') ? 14.0f : 6.5f;
    if (i + 1 < len) total_w += 4.5f;
  }
  float x = cx - total_w * 0.5f;
  for (int i = 0; i < len; i++) {
    int is_dah = (code[i] == '-');
    float hw = is_dah ? 7.0f : 3.25f;
    uint8_t br, bg, bb, ir, ig, ib;
    if (tint_mode == 1) {
      br = 60;  bg = 240; bb = 130;
      ir = 24;  ig = 155; ib = 78;
    } else if (tint_mode == 2 && i < matched_len) {
      br = 255; bg = 232; bb = 85;
      ir = 255; ig = 245; ib = 170;
    } else if (is_dah) {
      br = 255; bg = 56;  bb = 175;
      ir = 255; ig = 130; ib = 215;
    } else {
      br = 40;  bg = 235; bb = 255;
      ir = 160; ig = 250; ib = 255;
    }
    draw_neon_card(x + hw, cy, hw, 3.1f, 2.8f, br, bg, bb, ir, ig, ib, 5.0f, 0.55f * alpha_scale);
    x += (is_dah ? 18.5f : 11.0f);
  }
}

static void draw_morse_pills(float cx, float cy, const char *code) {
  draw_morse_pills_styled(cx, cy, code, 0, 0, 1.0f);
}

static void render_quickfox_ribbon(player_t *p, int ox, int oy) {
  const char *txt = k_pangrams[p->fox_drill];
  const char *title = k_pangram_titles[p->fox_drill];

  /* Top Drill Header Pill + Progress Bar */
  draw_neon_card(320.0f, 74.0f, 258.0f, 19.0f, 10.0f, 55, 225, 255, 12, 8, 34, 10.0f, 0.50f);
  char hdr[64];
  snprintf(hdr, sizeof(hdr), "DRILL %d/%d - %s", p->fox_drill + 1, PANGRAM_COUNT, title);
  draw_text_centered(320, 61, hdr, 1, 255, 228, 118, 255);

  int bar_x = 80, bar_w = 480;
  draw_rect_alpha(bar_x, 82, bar_w, 4, 40, 45, 85, 190);
  int fill_w = (p->fox_len > 0) ? (bar_w * p->fox_pos) / p->fox_len : 0;
  if (fill_w > 0) {
    draw_rect_alpha(bar_x, 82, fill_w, 4, 40, 255, 130, 240);
  }

  /* Scrolling Ticker Track Band */
  float tape_y = 192.0f + (float)oy;
  float tape_h = 122.0f;
  int ty0 = (int)(tape_y - tape_h * 0.5f);
  draw_rect_alpha(0, ty0, FB_W, (int)tape_h, 8, 4, 22, 215);
  draw_neon_line(0.0f, (float)ty0, (float)FB_W, (float)ty0, 48, 235, 255, 0.70f, 2);
  draw_neon_line(0.0f, (float)(ty0 + (int)tape_h), (float)FB_W, (float)(ty0 + (int)tape_h), 48, 235, 255, 0.70f, 2);

  /* Active Target Focus Reticle (slightly left of center so upcoming letters scroll in from right) */
  float focus_x = 205.0f + (float)ox;
  draw_neon_card(focus_x, tape_y, 38.0f, 52.0f, 12.0f, 48, 245, 255, 14, 42, 64, 16.0f, 0.72f);
  draw_caret_down((int)focus_x, ty0 - 14, 9, 9, 255, 218, 68);

  /* Check how many typed symbols match the active character's Morse prefix */
  int active_matched = 0;
  if (p->fox_pos < p->fox_len && p->morse_len > 0) {
    const char *acode = morse_for_char(txt[p->fox_pos]);
    if (acode) {
      int alen = (int)strlen(acode);
      int match_ok = 1;
      for (int k = 0; k < p->morse_len && k < alen; k++) {
        if (p->morse_buf[k] != acode[k]) { match_ok = 0; break; }
      }
      if (match_ok) active_matched = p->morse_len;
    }
  }

  /* Draw scrolling characters + Morse code pills directly underneath each letter */
  float letter_y = tape_y - 26.0f;
  float morse_y = tape_y + 26.0f;
  const float cell_w = 68.0f;
  const float space_w = 30.0f;

  float cursor = 0.0f;
  for (int i = 0; i < p->fox_len; i++) {
    char ch = txt[i];
    float step = (ch == ' ') ? space_w : cell_w;
    float cx_ribbon = cursor + step * 0.5f;
    cursor += step;

    float sx = focus_x + (cx_ribbon - p->fox_scroll_x);
    if (sx < -42.0f || sx > (float)FB_W + 42.0f) continue;

    float edge = fminf(sx + 20.0f, (float)FB_W + 20.0f - sx);
    float edge_a = edge / 75.0f;
    if (edge_a < 0.18f) edge_a = 0.18f;
    if (edge_a > 1.0f) edge_a = 1.0f;

    if (ch == ' ') {
      draw_neon_line(sx, tape_y - 28.0f, sx, tape_y + 28.0f, 150, 170, 225, 0.25f * edge_a, 1);
      continue;
    }

    int is_done = (i < p->fox_pos);
    int is_active = (i == p->fox_pos);
    char cs[2] = { ch, '\0' };
    uint8_t a8 = (uint8_t)(edge_a * 255.0f);

    if (is_active) {
      draw_text_centered((int)sx, (int)letter_y - 8, cs, 5, 255, 254, 240, 255);
      draw_morse_pills_styled(sx, morse_y, morse_for_char(ch), 2, active_matched, 1.0f);
    } else if (is_done) {
      draw_text_centered((int)sx, (int)letter_y, cs, 3, 55, 255, 130, a8);
      draw_morse_pills_styled(sx, morse_y, morse_for_char(ch), 1, 0, edge_a * 0.65f);
    } else {
      draw_text_centered((int)sx, (int)letter_y, cs, 3, 228, 222, 255, a8);
      draw_morse_pills_styled(sx, morse_y, morse_for_char(ch), 0, 0, edge_a * 0.85f);
    }
  }

  /* Subtle footer hint under ribbon */
  char foot[48];
  snprintf(foot, sizeof(foot), "CHAR %d/%d   LOOPS: %d", p->fox_pos + 1, p->fox_len, p->fox_loops);
  draw_text_centered(320, 274, foot, 2, 255, 175, 235, 230);
}

static void render_board(player_t *p) {
  int ox = 0, oy = 0;
  if (p->shake > 0.2f) {
    ox = (int)(sinf(g_time * 90.0f) * p->shake);
    oy = (int)(cosf(g_time * 75.0f) * p->shake);
  }

  draw_synthwave_bg(g_time, g_audio.beat_pulse, p->fever_flash + p->fever * 0.003f, 0, FB_W);

  if (p->emp_timer > 0.01f) {
    draw_rect_alpha(0, 44, FB_W, 300, 20, 145, 255, 36);
  }

  /* Top HUD Glass Bar */
  draw_rect_alpha(0, 0, FB_W, 44, 10, 6, 28, 215);
  draw_neon_line(0.0f, 44.0f, (float)FB_W, 44.0f, 80, 180, 255, 0.70f, 2);

  for (int i = 0; i < 3; i++) {
    draw_shield_icon(20 + i * 24, 22, i < p->shields);
  }

  char hud[40];
  if (p->mode == MODE_QUICKFOX) {
    snprintf(hud, sizeof(hud), "QUICK FOX %d/%d", p->fox_drill + 1, PANGRAM_COUNT);
    draw_text_centered(FB_W / 2, 10, hud, 2, 175, 235, 255, 255);
  } else {
    snprintf(hud, sizeof(hud), "LV %d  (%d/26)", p->level, koch_pool_size(p->level));
    draw_text_centered(FB_W / 2, 10, hud, 2, 175, 235, 255, 255);
  }
  snprintf(hud, sizeof(hud), "%dX COMBO", p->combo > 0 ? p->combo : 1);
  draw_text_centered(FB_W / 2, 29, hud, 1, 255, 120, 220, 255);

  snprintf(hud, sizeof(hud), "%d", p->score);
  draw_text(FB_W - 14 - (int)strlen(hud) * 12, 14, hud, 2, 255, 228, 96, 255);

  /* Main Playfield: Quick Fox Scrolling Ribbon OR Morse TX Falling Cards */
  if (p->mode == MODE_QUICKFOX && p->alive) {
    render_quickfox_ribbon(p, ox, oy);
  } else {
    float card_hw = 56.0f;
    float card_hh = 25.0f;
    for (int i = 0; i < MAX_PKTS; i++) {
      if (!p->pkts[i].active) continue;
      pkt_t *pk = &p->pkts[i];
      float cx = pk->x + (float)ox;
      float cy = pk->y + (float)oy;

      uint8_t br = 255, bg = 205, bb = 56;
      uint8_t ir = 52,  ig = 36,  ib = 18;
      if (pk->is_boss) {
        br = 255; bg = 64; bb = 136;
        ir = 64;  ig = 14; ib = 38;
      }

      draw_neon_card(cx, cy, card_hw, card_hh, 11.0f, br, bg, bb, ir, ig, ib, 14.0f, 0.65f);

      char ch = (char)pk->value;
      char cs[2] = { ch, '\0' };
      /* ALWAYS show Morse encoding pills at EVERY stage/level */
      draw_text_centered((int)cx, (int)cy - 19, cs, 3, 255, 252, 232, 255);
      draw_morse_pills(cx, cy + 12.0f, morse_for_char(ch));
    }
  }

  /* Expanding Neon Shockwave Rings */
  for (int i = 0; i < MAX_RINGS; i++) {
    if (!p->rings[i].active) continue;
    float a = p->rings[i].life / p->rings[i].max_life;
    draw_neon_ring(p->rings[i].x, p->rings[i].y, p->rings[i].rad, 3.0f,
                   p->rings[i].r, p->rings[i].g, p->rings[i].b, a * 0.90f);
  }

  /* Plasma Laser Beams & Particle Explosions */
  for (int i = 0; i < MAX_LASERS; i++) {
    if (!p->lasers[i].active) continue;
    float a = p->lasers[i].life / 0.24f;
    draw_neon_line(p->lasers[i].x0, p->lasers[i].y0, p->lasers[i].x1, p->lasers[i].y1,
                   p->lasers[i].r, p->lasers[i].g, p->lasers[i].b, a, 3);
  }
  for (int i = 0; i < MAX_PARTS; i++) {
    if (!p->parts[i].active) continue;
    float a = p->parts[i].life / p->parts[i].max_life;
    draw_glow_disc(p->parts[i].x, p->parts[i].y, p->parts[i].size, p->parts[i].size * 3.2f,
                   p->parts[i].r, p->parts[i].g, p->parts[i].b, a);
  }
  for (int i = 0; i < MAX_POPUPS; i++) {
    if (!p->popups[i].active) continue;
    uint8_t a = (uint8_t)fminf(255.0f, (p->popups[i].life / 0.90f) * 255.0f);
    draw_text_centered((int)p->popups[i].x, (int)p->popups[i].y, p->popups[i].text, 2,
                       p->popups[i].r, p->popups[i].g, p->popups[i].b, a);
  }

  /* Live RF Oscilloscope & Special Charge Deck */
  int sp_ready = (p->fever >= 50.0f);
  draw_neon_card((float)(FB_W / 2), 372.0f, (float)(FB_W / 2 - 10), 28.0f, 9.0f,
                 sp_ready ? 255 : 48, sp_ready ? 80 : 210, sp_ready ? 215 : 255,
                 10, 12, 34, sp_ready ? 12.0f : 8.0f, sp_ready ? 0.58f : 0.42f);

  int sc_x0 = 18, sc_w = FB_W - 36;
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

  int bar_max = FB_W - 28;
  int fbw = (int)((float)bar_max * (p->fever / 100.0f));
  draw_rect_alpha(14, 348, bar_max, 5, 35, 30, 75, 170);
  if (fbw > 2) {
    draw_rect_alpha(14, 348, fbw, 5, sp_ready ? 255 : 80, sp_ready ? 70 : 185, sp_ready ? 210 : 255, 235);
    draw_rect_alpha(14, 348, fbw, 2, 180, 252, 255, 225);
  }
  draw_rect_alpha(14 + bar_max / 2, 347, 2, 7, 255, 255, 255, 220);

  if (p->morse_len > 0) {
    draw_morse_pills((float)(FB_W / 2), 374.0f, p->morse_buf);
  } else if (p->emp_timer > 0.01f) {
    snprintf(hud, sizeof(hud), "EMP SLOW %.1fS", p->emp_timer);
    draw_text_centered(FB_W / 2, 367, hud, 1, 110, 255, 210, 240);
  } else if (sp_ready) {
    draw_text_centered(FB_W / 2, 367, "L:LASER BURST   R:EMP+SHIELD", 1, 255, 215, 120, 240);
  } else {
    draw_text_centered(FB_W / 2, 367, "RF LIVE - KEY CW", 1, 130, 200, 240, 190);
  }

  /* Huge Glowing DIT (Cyan) & DAH (Hot Magenta) Arcade Pads */
  float pad_hw = (float)(FB_W / 4 - 12);
  float dit_cx = (float)(FB_W / 4);
  float dah_cx = (float)((FB_W * 3) / 4);
  float pad_cy = 442.0f;

  draw_neon_card(dit_cx, pad_cy - p->dit_glow * 3.0f, pad_hw, 24.0f, 10.0f,
                 30, 225, 255,
                 (uint8_t)(12 + p->dit_glow * 70),
                 (uint8_t)(95 + p->dit_glow * 120),
                 (uint8_t)(145 + p->dit_glow * 100),
                 10.0f + p->dit_glow * 10.0f, 0.55f + p->dit_glow * 0.45f);
  draw_text_centered((int)dit_cx, (int)(pad_cy - 8 - p->dit_glow * 3.0f),
                     "DIT (B)", 2, 240, 255, 255, 255);

  draw_neon_card(dah_cx, pad_cy - p->dah_glow * 3.0f, pad_hw, 24.0f, 10.0f,
                 255, 42, 168,
                 (uint8_t)(125 + p->dah_glow * 100),
                 (uint8_t)(16 + p->dah_glow * 60),
                 (uint8_t)(88 + p->dah_glow * 100),
                 10.0f + p->dah_glow * 10.0f, 0.55f + p->dah_glow * 0.45f);
  draw_text_centered((int)dah_cx, (int)(pad_cy - 8 - p->dah_glow * 3.0f),
                     "DAH (A)", 2, 255, 240, 250, 255);

  if (p->hit_flash > 0.01f) {
    draw_rect_alpha(0, 0, FB_W, FB_H, 255, 25, 55, (uint8_t)(p->hit_flash * 140.0f));
  }
  if (p->fever_flash > 0.01f) {
    draw_rect_alpha(0, 0, FB_W, FB_H, 80, 245, 255, (uint8_t)(p->fever_flash * 105.0f));
  }

  if (!p->alive) {
    draw_rect_alpha(0, 0, FB_W, FB_H, 6, 4, 18, 165);
    draw_neon_card((float)(FB_W / 2), 210.0f, 220.0f, 68.0f, 14.0f,
                   255, 70, 140, 24, 10, 42, 16.0f, 0.65f);
    draw_text_centered(FB_W / 2, 168, "SIGNAL LOST", 3, 255, 95, 155, 255);
    snprintf(hud, sizeof(hud), "SCORE: %d", p->score);
    draw_text_centered(FB_W / 2, 206, hud, 2, 255, 232, 110, 255);
    snprintf(hud, sizeof(hud), "MAX COMBO: %dX", p->max_combo);
    draw_text_centered(FB_W / 2, 234, hud, 2, 110, 235, 255, 255);
    draw_text_centered(FB_W / 2, 304, "A/START:RETRY   B:TITLE", 2, 220, 235, 255, 255);
  }

  float bloom = 0.62f + g_audio.beat_pulse * 0.22f + p->fever_flash * 0.35f;
  apply_post_fx(bloom, p->chroma, 1);
}

static void render_title(void) {
  draw_synthwave_bg(g_time, g_audio.beat_pulse, 0.08f, 0, FB_W);

  /* Hero Neon Logo Card */
  draw_neon_card(320.0f, 68.0f, 250.0f, 40.0f, 16.0f, 48, 224, 255, 16, 10, 44, 18.0f, 0.72f);
  draw_text_centered(320, 42, "BITS CRUSH", 4, 255, 235, 110, 255);
  draw_text_centered(320, 82, "R36S MORSE TX + QUICK FOX", 2, 120, 242, 255, 255);

  const char *labels[5] = {
    "PLAY GAME", "MODE", "SOUNDTRACK", "SETUP BUTTONS", "EXIT GAME"
  };
  char vals[5][24];
  snprintf(vals[0], sizeof(vals[0]), "PRESS A / B");
  snprintf(vals[1], sizeof(vals[1]), "%s", k_mode_names[g_mode]);
  snprintf(vals[2], sizeof(vals[2]), "%s", g_audio.music_on ? "SYNTHWAVE ON" : "OFF");
  snprintf(vals[3], sizeof(vals[3]), "MAP ALL KEYS");
  snprintf(vals[4], sizeof(vals[4]), "QUIT");

  for (int i = 0; i < 5; i++) {
    float cy = 152.0f + (float)i * 46.0f;
    int sel = (g_menu_row == i);
    uint8_t br = sel ? 255 : 85;
    uint8_t bg = sel ? (i == 0 ? 64 : 208) : 70;
    uint8_t bb = sel ? (i == 0 ? 180 : 64) : 185;
    draw_neon_card(320.0f, cy, 228.0f, 17.0f, 9.0f,
                   br, bg, bb,
                   sel ? 52 : 16, sel ? 22 : 12, sel ? 38 : 44,
                   sel ? 14.0f : 5.0f, sel ? 0.72f : 0.28f);
    draw_text(114, (int)cy - 7, labels[i], 2, sel ? 255 : 175, sel ? 242 : 185, sel ? 190 : 230, 255);
    draw_text(348, (int)cy - 7, vals[i], 2, sel ? 95 : 190, sel ? 250 : 210, 255, 255);
  }

  if (g_cfg_saved_flash > 0.01f) {
    draw_text_centered(320, 392, "BUTTONS SAVED TO controls.cfg!", 2, 110, 255, 190, 255);
  } else {
    draw_text_centered(320, 394, "DPAD:NAV  A/B:SELECT  L:LASER  R:EMP", 2, 130, 235, 255, 235);
  }
  draw_text_centered(320, 426, "RAW PAD INPUT - ALL BUTTONS DETECTABLE IN SETUP", 1, 185, 185, 240, 220);
  draw_text_centered(320, 446, "IN-GAME: SELECT + START (OR SELECT + DIT) TO EXIT", 1, 160, 165, 220, 195);

  apply_post_fx(0.65f + g_audio.beat_pulse * 0.20f, 0.0f, 1);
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

  apply_post_fx(0.55f, 0.0f, 1);
}

static void start_match(void) {
  uint32_t seed = (uint32_t)(g_time * 10000.0f) ^ 0xA5A55A5Au;
  player_init(&g_p, g_mode, seed);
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
    g_mode = MODE_MORSE;
    start_match();
    g_p.score = 12450;
    g_p.combo = 8;
    g_p.fever = 72.0f;
    g_p.level = 7; /* High level to verify Morse pills remain visible! */
    spawn_packet(&g_p); g_p.pkts[0].lane = 1; g_p.pkts[0].x = board_lane_x(1); g_p.pkts[0].y = 112.0f; g_p.pkts[0].value = 'W';
    spawn_packet(&g_p); g_p.pkts[1].lane = 0; g_p.pkts[1].x = board_lane_x(0); g_p.pkts[1].y = 198.0f; g_p.pkts[1].value = 'Q';
    spawn_packet(&g_p); g_p.pkts[2].lane = 2; g_p.pkts[2].x = board_lane_x(2); g_p.pkts[2].y = 248.0f; g_p.pkts[2].value = 'Z'; g_p.pkts[2].is_boss = 1;
    strcpy(g_p.morse_buf, ".-."); g_p.morse_len = 3;
    g_p.dit_glow = 0.85f;
    spawn_laser(&g_p, 320.0f, 348.0f, board_lane_x(1), 112.0f, 40, 235, 255);
    spawn_explosion(&g_p, board_lane_x(1), 112.0f, 255, 210, 50, 32);
    spawn_ring(&g_p, board_lane_x(1), 112.0f, 90.0f, 0.40f, 60, 240, 255);
    g_p.rings[0].rad = 48.0f;
    spawn_popup(&g_p, board_lane_x(1), 86.0f, "+300", 255, 235, 95);
    for (int i = 0; i < SCOPE_SAMPLES; i++) g_audio.scope[i] = sinf((float)i * 0.45f) * 0.7f;
    g_audio.beat_pulse = 0.65f;
    g_time = 2.4f;
    render_board(&g_p);
    write_ppm(argv[2]);
    return 0;
  }

  if (argc >= 3 && strcmp(argv[1], "--screenshot-qf") == 0) {
    g_mode = MODE_QUICKFOX;
    start_match();
    quickfox_load_drill(&g_p, 8); /* Drill 9: THE QUICK BROWN FOX... */
    g_p.fox_pos = 10;             /* 'B' in BROWN */
    g_p.fox_scroll_x = quickfox_char_x(k_pangrams[8], 10);
    g_p.fox_scroll_init = 1;
    g_p.score = 6820;
    g_p.combo = 10;
    g_p.fever = 64.0f;
    strcpy(g_p.morse_buf, "-."); g_p.morse_len = 2; /* Partial match for B (-...) */
    g_p.dit_glow = 0.7f;
    spawn_ring(&g_p, 205.0f, 192.0f, 88.0f, 0.40f, 60, 240, 255);
    g_p.rings[0].rad = 42.0f;
    for (int i = 0; i < SCOPE_SAMPLES; i++) g_audio.scope[i] = sinf((float)i * 0.45f) * 0.65f;
    g_audio.beat_pulse = 0.55f;
    g_time = 3.1f;
    render_board(&g_p);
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

  /* Open available raw joysticks (single-player R36S built-in or external pad) */
  int8_t axis_state[16];
  memset(axis_state, 0, sizeof(axis_state));
  int npads = S.NumJoysticks();
  fprintf(stderr, "Bits Crush: detected %d raw joystick(s)\n", npads);
  for (int i = 0; i < npads && i < 2; i++) {
    SDL_Joystick *j = S.JoystickOpen(i);
    if (j) {
      fprintf(stderr, "  pad %d: opened raw Joystick (id=%d)\n", i, S.JoystickInstanceID(j));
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
          int ax = (int)ev.jaxis.axis;
          if (ax < 16) {
            int dir = (ev.jaxis.value > 18000) ? 1 : (ev.jaxis.value < -18000 ? -1 : 0);
            int prev = axis_state[ax];
            axis_state[ax] = (int8_t)dir;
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
        int ax = (int)ev.jaxis.axis;
        if (ax < 16) {
          int dir = (ev.jaxis.value > 18000) ? 1 : (ev.jaxis.value < -18000 ? -1 : 0);
          int prev = axis_state[ax];
          axis_state[ax] = (int8_t)dir;
          if (dir != 0 && prev == 0) {
            if (ax == 0 && dir < 0) { act_lt = 1; act_dit = 1; }
            if (ax == 0 && dir > 0) { act_rt = 1; act_dah = 1; }
            if (ax == 1 && dir < 0) act_up = 1;
            if (ax == 1 && dir > 0) act_dn = 1;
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
        if (ev.jhat.value & SDL_HAT_UP) act_up = 1;
        if (ev.jhat.value & SDL_HAT_DOWN) act_dn = 1;
        if (ev.jhat.value & SDL_HAT_LEFT) { act_lt = 1; act_dit = 1; }
        if (ev.jhat.value & SDL_HAT_RIGHT) { act_rt = 1; act_dah = 1; }
      }

      if (act_sel) {
        g_audio.music_on = !g_audio.music_on;
      }

      if (g_state == 0) {
        if (act_up) g_menu_row = (g_menu_row + 4) % 5;
        if (act_dn) g_menu_row = (g_menu_row + 1) % 5;
        if (act_start) {
          start_match();
        } else if (act_lt || act_rt) {
          if (g_menu_row == 1) g_mode = (g_mode + 1) % MODE_COUNT;
          else if (g_menu_row == 2) g_audio.music_on = !g_audio.music_on;
        } else if (act_dah || act_dit) {
          if (g_menu_row == 0) start_match();
          else if (g_menu_row == 1) g_mode = (g_mode + 1) % MODE_COUNT;
          else if (g_menu_row == 2) g_audio.music_on = !g_audio.music_on;
          else if (g_menu_row == 3) start_config_wizard();
          else if (g_menu_row == 4) { running = 0; break; }
        }
      } else if (g_state == 1) {
        if (act_dit) player_input_dit(&g_p);
        if (act_dah) player_input_dah(&g_p);
        if (act_sub) player_submit(&g_p);
        if (act_clr) player_clear(&g_p);
        if (act_laser) player_fire_laser_burst(&g_p);
        if (act_emp) player_fire_emp_powerup(&g_p);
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
      player_update(&g_p, dt);
      render_board(&g_p);
      if (g_state == 1 && !g_p.alive) {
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
