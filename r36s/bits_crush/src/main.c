/* BURNOUT: BITS CRUSH - Native R36S Linux PortMaster Edition (640x480 60FPS)
 * Full Web-Parity Gameflow:
 *   - Multi-User Operator Callsign Profiles & Switcher (profiles.cfg)
 *   - Bayesian/EWMA Adaptive Character Mastery (exact core/bits_crush.c math)
 *   - Military Training Modes: MORSE TX (Koch), MORSE RX (Audio CW Copy),
 *     QUICK FOX CW (16 drills + ITU-R WPM Pacer), MILITARY 5-GRP (NATO 5-char groups)
 *   - ARCADE vs ITU-R M.1677-1 Military Standard + SLOW 8WPM / MED 13WPM / FAST 22WPM
 *   - Power-Ups (ZAP, CRYO FREEZE, EMP+SHIELD, SUGAR FEVER) + Laser Burst Reactor
 *     (Timing 40% + Speed 35% + Accuracy 25% -> 2x Overdrive) + Jackpot Slots & Crates
 *   - Real-time quarter-res Gaussian bloom, shockwaves, CRT scanlines, live RF scope,
 *     44.1 kHz stereo synthwave + 600 Hz CW synth, raw-joystick Button Setup wizard.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "sdl2_dyn.h"
#include "audio_synth.h"
#include "gfx_neon.h"
#include "profiles_bayes.h"

#define MAX_PKTS      6
#define MAX_PARTS     144
#define MAX_LASERS    8
#define MAX_RINGS     16
#define MAX_POPUPS    12

#define PANGRAM_COUNT 16

enum {
  STATE_TITLE    = 0,
  STATE_PLAYING  = 1,
  STATE_GAMEOVER = 2,
  STATE_CONFIG   = 3,
  STATE_USERS    = 4,
  STATE_SLOTS    = 5
};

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

/* Exact 16-drill progressive CW curriculum from core/bits_crush.c */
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
  "GIBLY VEXING DWARFS JUMP QUICK",
  "HOW VEXINGLY QUICK DAFT ZEBRAS JUMP"
};

static const char *const k_pangram_titles[PANGRAM_COUNT] = {
  "DRILL 1: KOCH CORE E-T",
  "DRILL 2: FIRST WORDS",
  "DRILL 3: 8-LETTER RHYTHM",
  "DRILL 4: 12-LETTER FLOW",
  "DRILL 5: RADIO TRAFFIC",
  "DRILL 6: ON-AIR CQ CALL",
  "DRILL 7: SHORT SENTENCE",
  "DRILL 8: WARMUP PANGRAM",
  "DRILL 9: CLASSIC QUICK FOX",
  "DRILL 10: LIQUOR JUGS",
  "DRILL 11: BLACK QUARTZ",
  "DRILL 12: JACKDAWS SPHINX",
  "DRILL 13: JAZZY SPHINX",
  "DRILL 14: WALTZ NYMPH",
  "DRILL 15: GIBLY DWARFS",
  "DRILL 16: DAFT ZEBRAS"
};

typedef struct {
  int active;
  int lane;
  int value;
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
  char text[28];
  uint8_t r, g, b;
} popup_t;

typedef struct {
  int mode;
  int standard;       /* STD_ARCADE / STD_ITU_MIL */
  int speed;          /* SPEED_SLOW / MED / FAST */
  int pacer;          /* 0 = free, 1 = ITU WPM pacer */
  int alive;
  int shields;
  int level;
  int clears;
  int bosses_beaten;
  int combo;
  int max_combo;
  int score;
  int run_coins;
  float fastest_s;

  /* Power-ups & Gamification */
  float fever;            /* 0..100 */
  float fever_ms;         /* >0 when Sugar Fever 2x active */
  float fever_flash;
  float freeze_timer;     /* >0 when Cryo Freeze active */
  float emp_timer;        /* >0 when EMP Slow active */

  /* Laser Burst Reactor (exact core/bits_crush.c formula) */
  float laser_charge;     /* 0..100; auto-bursts at 100 */
  float laser_overdrive;  /* >0 when 2x Overdrive active */
  int laser_timing_pct;
  int laser_speed_pct;
  int laser_acc_pct;
  int laser_hits;
  int laser_misses;
  int last_form_grade;    /* 0=none, 1=CLEAN, 2=SLOPPY, 3=OUT OF SPEC */

  float shake;
  float chroma;
  float hit_flash;
  float dit_glow;
  float dah_glow;

  uint32_t rng;
  int last_spawn_val;
  float spawn_cd;
  float morse_cd;
  float char_start_t;     /* timestamp of first dit/dah for form grading */

  char morse_buf[8];
  int morse_len;

  /* Quick Fox & Military 5-GRP ribbon state */
  int fox_drill;
  int fox_pos;
  int fox_len;
  int fox_loops;
  float fox_scroll_x;
  int fox_scroll_init;
  float pacer_pos;
  char mil_buf[36];       /* e.g. "K7M2Q V9X4B R3N8T E5W1A" */
  int mil_group_num;

  /* MORSE RX (Audio-first CW copy) state */
  char rx_choices[4];
  int rx_target_pkt;
  float rx_replay_cd;

  pkt_t pkts[MAX_PKTS];
  particle_t parts[MAX_PARTS];
  laser_t lasers[MAX_LASERS];
  ring_t rings[MAX_RINGS];
  popup_t popups[MAX_POPUPS];
} player_t;

static player_t g_p;
static int g_state = STATE_TITLE;
static int g_menu_row = 0;
static int g_over_row = 0;
static float g_time = 0.0f;

/* Button Setup wizard state */
static int g_cfg_step = 0;
static float g_cfg_cooldown = 0.0f;
static float g_cfg_skip_timer = 8.0f;
static float g_cfg_saved_flash = 0.0f;
static char g_last_raw[32] = "PRESS ANY BUTTON";

/* User Switcher & Arcade Callsign Editor state */
static int g_user_sel = 0;
static int g_user_editing = 0;   /* 0=list, 1=new user, 2=rename active */
static char g_edit_buf[16] = "";
static int g_edit_len = 0;
static int g_kb_idx = 0;
static const char k_kb_chars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_";
#define KB_CHAR_COUNT 38

/* Jackpot Slots state */
static int g_slot_syms[3] = { 0, 1, 2 };
static float g_slot_spin_t = 0.0f;
static char g_slot_msg[48] = "50 COINS PER SPIN (OR FREE CRATE)";
static const char *const k_slot_names[5] = { "EMP", "CRYO", "ZAP", "FEVER", "150C" };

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
}

static void controls_save(void) {
  FILE *f = fopen("controls.cfg", "w");
  if (!f) return;
  for (int i = 0; i < ACT_COUNT; i++) {
    fprintf(f, "%s %d %d\n", k_act_keys[i], g_binds[i].type, g_binds[i].code);
  }
  fclose(f);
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
  return p->rng;
}

static char decode_morse(const char *buf, int len) {
  char tmp[8];
  if (len <= 0 || len > 5) return 0;
  memcpy(tmp, buf, (size_t)len);
  tmp[len] = '\0';
  for (int i = 0; i < 26; i++) {
    if (strcmp(tmp, k_morse_az[i]) == 0) return (char)('A' + i);
  }
  for (int i = 0; i < 10; i++) {
    if (strcmp(tmp, k_morse_09[i]) == 0) return (char)('0' + i);
  }
  return 0;
}

static void spawn_explosion(player_t *p, float x, float y, uint8_t r, uint8_t g, uint8_t b, int count) {
  int spawned = 0;
  for (int i = 0; i < MAX_PARTS && spawned < count; i++) {
    if (!p->parts[i].active) {
      particle_t *pt = &p->parts[i];
      pt->active = 1;
      pt->x = x;
      pt->y = y;
      float ang = ((float)(rng_next(p) & 1023u) / 1024.0f) * 6.283185f;
      float spd = 55.0f + ((float)((rng_next(p) >> 10) & 255u) / 255.0f) * 230.0f;
      pt->vx = cosf(ang) * spd;
      pt->vy = sinf(ang) * spd - 24.0f;
      pt->max_life = 0.28f + ((float)(rng_next(p) & 255u) / 255.0f) * 0.40f;
      pt->life = pt->max_life;
      pt->r = r; pt->g = g; pt->b = b;
      pt->size = 2.2f + (float)(rng_next(p) & 3u) * 1.15f;
      spawned++;
    }
  }
}

static void spawn_ring(player_t *p, float x, float y, float max_rad, float dur, uint8_t r, uint8_t g, uint8_t b) {
  for (int i = 0; i < MAX_RINGS; i++) {
    if (!p->rings[i].active) {
      ring_t *rg = &p->rings[i];
      rg->active = 1;
      rg->x = x; rg->y = y;
      rg->rad = 8.0f;
      rg->max_rad = max_rad;
      rg->life = dur;
      rg->max_life = dur;
      rg->r = r; rg->g = g; rg->b = b;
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
      p->popups[i].x = x; p->popups[i].y = y;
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
  p->pacer_pos = 0.0f;
  while (p->fox_pos < p->fox_len && txt[p->fox_pos] == ' ') p->fox_pos++;
  p->fox_scroll_init = 0;
}

static void military_generate_groups(player_t *p) {
  /* Generate 4 NATO/Military 5-character code groups (A-Z weighted by Bayesian + 0-9) */
  int pool = koch_pool_size(p->level);
  int o = 0;
  for (int g = 0; g < 4; g++) {
    if (g > 0) p->mil_buf[o++] = ' ';
    for (int c = 0; c < 5; c++) {
      if ((rng_next(p) % 5u) == 0u) {
        p->mil_buf[o++] = (char)('0' + (rng_next(p) % 10u));
      } else {
        p->mil_buf[o++] = bayes_pick_weighted_letter(pool, &p->rng, 0);
      }
    }
  }
  p->mil_buf[o] = '\0';
  p->fox_len = o;
  p->fox_pos = 0;
  p->pacer_pos = 0.0f;
  p->fox_scroll_init = 0;
}

static const char *active_ribbon_text(const player_t *p) {
  return (p->mode == MODE_MIL_5GRP) ? p->mil_buf : k_pangrams[p->fox_drill];
}

static float board_lane_x(int lane) {
  return 116.0f + (float)lane * 204.0f;
}

static int find_lowest_pkt(const player_t *p) {
  int best = -1;
  float best_y = -1e9f;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (p->pkts[i].active && p->pkts[i].y > best_y) {
      best_y = p->pkts[i].y;
      best = i;
    }
  }
  return best;
}

static void refresh_rx_choices(player_t *p) {
  int tidx = find_lowest_pkt(p);
  p->rx_target_pkt = tidx;
  if (tidx < 0) return;
  char target = (char)p->pkts[tidx].value;
  int pool = koch_pool_size(p->level);
  if (pool < 4) pool = 4;

  int correct_slot = (int)(rng_next(p) % 4u);
  p->rx_choices[correct_slot] = target;
  for (int s = 0; s < 4; s++) {
    if (s == correct_slot) continue;
    char pick = k_koch_order[rng_next(p) % (uint32_t)pool];
    for (int tries = 0; tries < 24; tries++) {
      int dup = (pick == target);
      for (int k = 0; k < s; k++) {
        if (k != correct_slot && p->rx_choices[k] == pick) dup = 1;
      }
      if (!dup) break;
      pick = k_koch_order[rng_next(p) % (uint32_t)pool];
    }
    p->rx_choices[s] = pick;
  }
  audio_play_morse_code(morse_for_char(target), itu_unit_s(p->speed));
  p->rx_replay_cd = 1.65f;
}

static void player_init(player_t *p, const profile_t *prof, uint32_t seed) {
  memset(p, 0, sizeof(*p));
  p->mode     = prof->mode;
  p->standard = prof->standard;
  p->speed    = prof->speed;
  p->pacer    = prof->pacer;
  p->alive    = 1;
  p->shields  = 3;
  p->level    = (p->mode == MODE_MORSE_TX || p->mode == MODE_MORSE_RX || p->mode == MODE_MIL_5GRP)
                  ? bayes_starting_level(prof) : 1;
  p->rng      = seed ? seed : 0x1337BEEFu;
  p->spawn_cd = 0.25f;
  p->fastest_s = 99.0f;
  p->laser_timing_pct = 100;
  p->laser_speed_pct  = 100;
  p->laser_acc_pct    = 100;
  p->rx_target_pkt    = -1;
  p->mil_group_num    = 1;
  audio_stop_morse_rx();
  if (p->mode == MODE_QUICKFOX) {
    quickfox_load_drill(p, 0);
  } else if (p->mode == MODE_MIL_5GRP) {
    military_generate_groups(p);
  }
}

static void spawn_packet(player_t *p) {
  if (p->mode == MODE_QUICKFOX || p->mode == MODE_MIL_5GRP) return;
  int slot = -1;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (!p->pkts[i].active) { slot = i; break; }
  }
  if (slot < 0) return;

  int pool = koch_pool_size(p->level);
  int val = (int)bayes_pick_weighted_letter(pool, &p->rng, p->last_spawn_val);
  p->last_spawn_val = val;

  int lane = (int)(rng_next(p) % 3u);
  for (int i = 0; i < MAX_PKTS; i++) {
    if (p->pkts[i].active && p->pkts[i].lane == lane && p->pkts[i].y < 128.0f) {
      lane = (lane + 1) % 3;
      break;
    }
  }

  pkt_t *pk = &p->pkts[slot];
  pk->active  = 1;
  pk->lane    = lane;
  pk->value   = val;
  pk->is_boss = (p->clears > 0 && (p->clears % 10) == 9) ? 1 : 0;
  pk->x       = board_lane_x(lane);
  pk->y       = 56.0f;
  float spd_mult = (p->speed == SPEED_SLOW) ? 0.78f : (p->speed == SPEED_FAST ? 1.24f : 1.0f);
  if (p->mode == MODE_MORSE_RX) spd_mult *= 0.72f; /* Extra listening time for audio copy */
  pk->speed   = (24.0f + (float)(p->level - 1) * 4.2f) * spd_mult;
  if (pk->is_boss) pk->speed *= 0.78f;
  pk->spawn_t = g_time;

  if (p->mode == MODE_MORSE_RX && p->rx_target_pkt < 0) {
    refresh_rx_choices(p);
  }
}

static void trigger_laser_overdrive_burst(player_t *p) {
  if (!p->alive) return;
  if (p->mode == MODE_QUICKFOX) return;
  p->laser_charge = 0.0f;
  p->laser_overdrive = 6.5f;
  p->combo += 4;
  if (p->combo > p->max_combo) p->max_combo = p->combo;
  p->fever_flash = 0.95f;
  p->shake = 12.0f;
  p->chroma = 1.0f;
  audio_play_fever();
  spawn_ring(p, 320.0f, 344.0f, 240.0f, 0.55f, 40, 240, 255);
  spawn_popup(p, 320.0f, 152.0f, "LASER OVERDRIVE 2X!", 110, 255, 255);

  int hits = 0;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (!p->pkts[i].active) continue;
    pkt_t *pk = &p->pkts[i];
    spawn_laser(p, 300.0f, 344.0f, pk->x, pk->y, 40, 240, 255);
    spawn_laser(p, 340.0f, 344.0f, pk->x, pk->y, 255, 70, 220);
    spawn_explosion(p, pk->x, pk->y, 110, 245, 255, 22);
    spawn_ring(p, pk->x, pk->y, 76.0f, 0.36f, 255, 220, 80);
    pk->active = 0;
    hits++;
    p->clears++;
    p->score += 220;
    p->run_coins += 2;
  }
  if (hits > 0 && p->mode == MODE_MORSE_RX) {
    p->rx_target_pkt = -1;
    audio_stop_morse_rx();
  }
}

static void record_laser_and_bayes_hit(player_t *p, char ch, float clear_dur_s) {
  float unit = itu_unit_s(p->speed);
  float ideal_s = itu_letter_units(ch) * unit;
  float ratio = (ideal_s > 0.01f) ? (clear_dur_s / ideal_s) : 1.0f;

  int timing_pct = 100;
  if (p->standard == STD_ITU_MIL) {
    float err = fabsf(ratio - 1.0f);
    timing_pct = (int)(100.0f - err * 65.0f);
    if (err <= 0.25f) p->last_form_grade = 1;      /* CLEAN */
    else if (err <= 0.55f) p->last_form_grade = 2; /* SLOPPY */
    else p->last_form_grade = 3;                   /* OUT OF SPEC */
  } else {
    timing_pct = (int)(100.0f - fabsf(ratio - 1.0f) * 32.0f);
    p->last_form_grade = (timing_pct >= 72) ? 1 : 2;
  }
  if (timing_pct < 20) timing_pct = 20;
  if (timing_pct > 100) timing_pct = 100;

  int speed_pct = (int)(100.0f - fmaxf(0.0f, clear_dur_s - 0.65f) * 28.0f);
  if (speed_pct < 25) speed_pct = 25;
  if (speed_pct > 100) speed_pct = 100;

  p->laser_hits++;
  int tot = p->laser_hits + p->laser_misses;
  p->laser_acc_pct    = tot > 0 ? (p->laser_hits * 100) / tot : 100;
  p->laser_timing_pct = (p->laser_timing_pct * 3 + timing_pct) / 4;
  p->laser_speed_pct  = (p->laser_speed_pct  * 3 + speed_pct)  / 4;

  /* Feed Bayesian/EWMA mastery engine */
  bayes_record_hit(active_profile(), ch, (float)speed_pct * 0.01f, (float)timing_pct * 0.01f);

  if (p->mode == MODE_QUICKFOX) {
    p->laser_charge = 0.0f;
    return;
  }

  /* Exact core/bits_crush.c Laser Burst Reactor formula: 40% timing + 35% speed + 25% accuracy */
  float composite = 0.40f * (float)timing_pct + 0.35f * (float)speed_pct + 0.25f * (float)p->laser_acc_pct;
  p->laser_charge += composite * 0.21f;
  if (p->laser_charge >= 100.0f) {
    trigger_laser_overdrive_burst(p);
  }
}

static void record_laser_and_bayes_miss(player_t *p, char ch) {
  p->laser_misses++;
  int tot = p->laser_hits + p->laser_misses;
  p->laser_acc_pct = tot > 0 ? (p->laser_hits * 100) / tot : 100;
  p->laser_charge  = fmaxf(0.0f, p->laser_charge - 10.0f);
  p->last_form_grade = 3;
  bayes_record_miss(active_profile(), ch);
}

static void award_clear(player_t *p, float fx, float fy, int is_boss, char ch, float clear_dur_s) {
  p->combo++;
  if (p->combo > p->max_combo) p->max_combo = p->combo;
  p->clears++;
  if (is_boss) p->bosses_beaten++;
  if (clear_dur_s > 0.05f && clear_dur_s < p->fastest_s) p->fastest_s = clear_dur_s;

  int mult = (p->fever_ms > 0.01f || p->laser_overdrive > 0.01f) ? 2 : 1;
  int pts = (100 + p->combo * 25 + (is_boss ? 280 : 0)) * mult;
  p->score += pts;
  int cgain = (1 + (p->combo >= 5 ? 1 : 0) + (is_boss ? 5 : 0)) * mult;
  p->run_coins += cgain;
  p->fever = fminf(100.0f, p->fever + (is_boss ? 22.0f : 11.0f));
  p->shake = fmaxf(p->shake, is_boss ? 9.5f : 4.2f);
  p->chroma = fmaxf(p->chroma, is_boss ? 0.85f : 0.30f);

  uint8_t cr = is_boss ? 255 : 40;
  uint8_t cg = is_boss ? 80  : 235;
  uint8_t cb = is_boss ? 210 : 255;

  spawn_laser(p, 320.0f, 344.0f, fx, fy, cr, cg, cb);
  spawn_explosion(p, fx, fy, is_boss ? 255 : 255, is_boss ? 70 : 210, is_boss ? 190 : 50, is_boss ? 36 : 20);
  spawn_ring(p, fx, fy, is_boss ? 115.0f : 72.0f, is_boss ? 0.45f : 0.32f, cr, cg, cb);

  char pop[24];
  snprintf(pop, sizeof(pop), "+%d", pts);
  spawn_popup(p, fx, fy - 14.0f, pop, 255, 235, 95);
  audio_play_crush(0.0f, p->combo);

  record_laser_and_bayes_hit(p, ch, clear_dur_s);

  if (p->mode != MODE_QUICKFOX) {
    int new_lv = 1 + p->clears / 10;
    if (new_lv > p->level) {
      p->level = new_lv;
      char lvp[24];
      snprintf(lvp, sizeof(lvp), "LEVEL %d!", p->level);
      spawn_popup(p, 320.0f, 150.0f, lvp, 110, 255, 200);
      audio_play_fever();
      if ((p->level % 2) == 0) {
        active_profile()->crates++;
      }
    }
  }
}

/* ---------- 4 Web Power-Ups + Manual L/R Specials ---------- */
static void use_powerup_zap(player_t *p) {
  if (!p->alive || p->mode == MODE_QUICKFOX) return;
  profile_t *prof = active_profile();
  if (prof->pwr[PWR_ZAP] <= 0) {
    spawn_popup(p, 320.0f, 290.0f, "NO ZAP LEFT", 255, 120, 140);
    return;
  }
  int tidx = find_lowest_pkt(p);
  if (tidx < 0) return;
  prof->pwr[PWR_ZAP]--;
  pkt_t *pk = &p->pkts[tidx];
  float px = pk->x, py = pk->y;
  int boss = pk->is_boss;
  char ch = (char)pk->value;
  pk->active = 0;
  spawn_laser(p, 320.0f, 344.0f, px, py, 255, 230, 70);
  spawn_explosion(p, px, py, 255, 230, 80, 28);
  spawn_ring(p, px, py, 95.0f, 0.38f, 255, 230, 80);
  spawn_popup(p, px, py - 24.0f, "ZAP!", 255, 240, 100);
  award_clear(p, px, py, boss, ch, 0.35f);
  if (p->mode == MODE_MORSE_RX) {
    p->rx_target_pkt = -1;
    audio_stop_morse_rx();
  }
}

static void use_powerup_freeze(player_t *p) {
  if (!p->alive) return;
  profile_t *prof = active_profile();
  if (prof->pwr[PWR_FREEZE] <= 0) {
    spawn_popup(p, 320.0f, 290.0f, "NO CRYO LEFT", 255, 120, 140);
    return;
  }
  prof->pwr[PWR_FREEZE]--;
  p->freeze_timer = 6.0f;
  p->fever_flash = 0.55f;
  audio_play_fever();
  spawn_ring(p, 320.0f, 200.0f, 240.0f, 0.55f, 80, 225, 255);
  spawn_popup(p, 320.0f, 168.0f, "CRYO FREEZE 6S!", 120, 245, 255);
}

static void use_powerup_emp(player_t *p) {
  if (!p->alive) return;
  profile_t *prof = active_profile();
  int used_energy = 0;
  if (prof->pwr[PWR_EMP] > 0) {
    prof->pwr[PWR_EMP]--;
  } else if (p->fever >= 50.0f) {
    p->fever -= 50.0f;
    used_energy = 1;
  } else {
    spawn_popup(p, 320.0f, 290.0f, "NEED EMP OR 50% FVR", 255, 120, 140);
    return;
  }
  (void)used_energy;
  p->emp_timer = 5.5f;
  p->fever_flash = 0.70f;
  p->shake = 9.0f;
  p->chroma = 0.70f;
  audio_play_fever();
  spawn_ring(p, 320.0f, 200.0f, 260.0f, 0.55f, 60, 255, 180);
  if (p->shields < 3) {
    p->shields++;
    spawn_popup(p, 320.0f, 152.0f, "EMP + SHIELD!", 110, 255, 190);
  } else {
    spawn_popup(p, 320.0f, 152.0f, "EMP BLAST!", 110, 255, 190);
  }
  for (int i = 0; i < MAX_PKTS; i++) {
    if (p->pkts[i].active) {
      spawn_explosion(p, p->pkts[i].x, p->pkts[i].y, 90, 255, 195, 18);
      p->pkts[i].active = 0;
      p->score += 150;
      p->clears++;
    }
  }
  if (p->mode == MODE_MORSE_RX) {
    p->rx_target_pkt = -1;
    audio_stop_morse_rx();
  }
}

static void use_powerup_fever(player_t *p) {
  if (!p->alive) return;
  profile_t *prof = active_profile();
  if (prof->pwr[PWR_FEVER] > 0) {
    prof->pwr[PWR_FEVER]--;
  } else if (p->fever >= 100.0f) {
    p->fever = 0.0f;
  } else {
    spawn_popup(p, 320.0f, 290.0f, "NO FEVER LEFT", 255, 120, 140);
    return;
  }
  p->fever_ms = 7.0f;
  p->fever_flash = 0.90f;
  p->shake = 8.0f;
  p->chroma = 0.85f;
  audio_play_fever();
  spawn_ring(p, 320.0f, 200.0f, 250.0f, 0.50f, 255, 70, 210);
  spawn_popup(p, 320.0f, 165.0f, "SUGAR FEVER 2X!", 255, 140, 240);
}

static void player_fire_laser_special(player_t *p) {
  if (!p->alive) return;
  if (p->mode == MODE_MORSE_RX) {
    /* In MORSE RX, L1 replays the CW audio immediately (or fires Laser if >= 50%) */
    if (p->rx_target_pkt >= 0 && p->pkts[p->rx_target_pkt].active) {
      audio_play_morse_code(morse_for_char((char)p->pkts[p->rx_target_pkt].value), itu_unit_s(p->speed));
      spawn_popup(p, 320.0f, 285.0f, "REPLAY CW", 120, 245, 255);
      return;
    }
  }
  if (p->laser_charge >= 50.0f && p->mode != MODE_QUICKFOX) {
    trigger_laser_overdrive_burst(p);
  } else if (p->fever >= 50.0f) {
    p->fever -= 50.0f;
    trigger_laser_overdrive_burst(p);
  } else {
    use_powerup_zap(p);
  }
}

static int try_crush(player_t *p, int val, float clear_dur_s) {
  int best = -1;
  float best_y = -1e9f;
  for (int i = 0; i < MAX_PKTS; i++) {
    if (p->pkts[i].active && p->pkts[i].value == val && p->pkts[i].y > best_y) {
      best_y = p->pkts[i].y;
      best = i;
    }
  }
  if (best < 0) return 0;
  pkt_t *pk = &p->pkts[best];
  float px = pk->x, py = pk->y;
  int boss = pk->is_boss;
  pk->active = 0;
  award_clear(p, px, py, boss, (char)val, clear_dur_s);
  return 1;
}

static void finish_run_and_save(player_t *p) {
  p->alive = 0;
  audio_stop_morse_rx();
  profile_t *prof = active_profile();
  prof->coins += p->run_coins;
  prof->total_runs++;
  if (p->score > prof->high_score) prof->high_score = p->score;
  bayes_recompute(prof);
  profiles_save();
  g_state = STATE_GAMEOVER;
  g_over_row = 0;
}

static void player_submit(player_t *p) {
  if (!p->alive || p->morse_len <= 0) return;
  char decoded = decode_morse(p->morse_buf, p->morse_len);
  float dur_s = g_time - p->char_start_t;
  p->morse_len = 0;
  p->morse_buf[0] = '\0';
  p->morse_cd = 0.0f;

  if (p->mode == MODE_QUICKFOX || p->mode == MODE_MIL_5GRP) {
    const char *txt = active_ribbon_text(p);
    char expected = (p->fox_pos < p->fox_len) ? txt[p->fox_pos] : 0;
    if (decoded && decoded == expected) {
      award_clear(p, 205.0f, 188.0f, 0, expected, dur_s);
      p->fox_pos++;
      while (p->fox_pos < p->fox_len && txt[p->fox_pos] == ' ') p->fox_pos++;
      if (p->fox_pos >= p->fox_len) {
        p->score += 450;
        p->run_coins += 8;
        p->fever_flash = 0.85f;
        audio_play_fever();
        if (p->mode == MODE_MIL_5GRP) {
          p->mil_group_num++;
          spawn_popup(p, 320.0f, 130.0f, "5-GRP COPIED! +450", 110, 255, 190);
          military_generate_groups(p);
        } else {
          spawn_popup(p, 320.0f, 130.0f, "DRILL CLEAR! +450", 110, 255, 190);
          p->fox_drill++;
          if (p->fox_drill >= PANGRAM_COUNT) {
            p->fox_drill = 0;
            p->fox_loops++;
          }
          quickfox_load_drill(p, p->fox_drill);
        }
      }
    } else {
      p->combo = 0;
      p->shake = 5.0f;
      p->hit_flash = 0.35f;
      record_laser_and_bayes_miss(p, expected);
      audio_play_hit(0.0f);
      char pop[24];
      snprintf(pop, sizeof(pop), "NEED %c (%s)", expected, morse_for_char(expected));
      spawn_popup(p, 210.0f, 240.0f, pop, 255, 110, 145);
    }
    return;
  }

  if (decoded && try_crush(p, (int)decoded, dur_s)) return;
  p->combo = 0;
  p->shake = 4.0f;
  int tidx = find_lowest_pkt(p);
  if (tidx >= 0) record_laser_and_bayes_miss(p, (char)p->pkts[tidx].value);
  audio_play_hit(0.0f);
  spawn_popup(p, 320.0f, 316.0f, "MISS", 255, 90, 120);
}

static void player_rx_pick(player_t *p, int slot) {
  if (!p->alive || p->mode != MODE_MORSE_RX) return;
  if (slot < 0 || slot >= 4) return;
  int tidx = p->rx_target_pkt;
  if (tidx < 0 || !p->pkts[tidx].active) {
    tidx = find_lowest_pkt(p);
    p->rx_target_pkt = tidx;
  }
  if (tidx < 0) return;

  pkt_t *pk = &p->pkts[tidx];
  char picked = p->rx_choices[slot];
  char target = (char)pk->value;
  if (picked == target) {
    float px = pk->x, py = pk->y;
    int boss = pk->is_boss;
    float dur = g_time - pk->spawn_t;
    pk->active = 0;
    p->rx_target_pkt = -1;
    audio_stop_morse_rx();
    award_clear(p, px, py, boss, target, dur * 0.5f);
    refresh_rx_choices(p);
  } else {
    p->combo = 0;
    p->shake = 5.0f;
    p->hit_flash = 0.40f;
    record_laser_and_bayes_miss(p, target);
    audio_play_hit(0.0f);
    spawn_popup(p, 320.0f, 290.0f, "WRONG COPY!", 255, 95, 130);
    audio_play_morse_code(morse_for_char(target), itu_unit_s(p->speed));
  }
}

static void player_input_dit(player_t *p) {
  if (!p->alive || p->mode == MODE_MORSE_RX) return;
  if (p->morse_len == 0) p->char_start_t = g_time;
  if (p->morse_len < 5) {
    p->morse_buf[p->morse_len++] = '.';
    p->morse_buf[p->morse_len] = '\0';
  }
  p->morse_cd = itu_group_timeout_s(p->speed, p->standard);
  p->dit_glow = 1.0f;
  audio_play_cw_dur(itu_unit_s(p->speed), -0.35f);
}

static void player_input_dah(player_t *p) {
  if (!p->alive || p->mode == MODE_MORSE_RX) return;
  if (p->morse_len == 0) p->char_start_t = g_time;
  if (p->morse_len < 5) {
    p->morse_buf[p->morse_len++] = '-';
    p->morse_buf[p->morse_len] = '\0';
  }
  p->morse_cd = itu_group_timeout_s(p->speed, p->standard);
  p->dah_glow = 1.0f;
  audio_play_cw_dur(itu_unit_s(p->speed) * 3.0f, 0.35f);
}

static void player_clear(player_t *p) {
  p->morse_len = 0;
  p->morse_buf[0] = '\0';
  p->morse_cd = 0.0f;
}

static float quickfox_char_x(const char *txt, int idx) {
  float x = 0.0f;
  for (int i = 0; i < idx && txt[i]; i++) {
    x += (txt[i] == ' ') ? 34.0f : 62.0f;
  }
  return x;
}

static void player_update(player_t *p, float dt) {
  p->shake           = fmaxf(0.0f, p->shake - dt * 26.0f);
  p->chroma          = fmaxf(0.0f, p->chroma - dt * 3.4f);
  p->hit_flash       = fmaxf(0.0f, p->hit_flash - dt * 2.8f);
  p->fever_flash     = fmaxf(0.0f, p->fever_flash - dt * 2.2f);
  p->dit_glow        = fmaxf(0.0f, p->dit_glow - dt * 4.5f);
  p->dah_glow        = fmaxf(0.0f, p->dah_glow - dt * 4.5f);
  p->emp_timer       = fmaxf(0.0f, p->emp_timer - dt);
  p->freeze_timer    = fmaxf(0.0f, p->freeze_timer - dt);
  p->fever_ms        = fmaxf(0.0f, p->fever_ms - dt);
  p->laser_overdrive = fmaxf(0.0f, p->laser_overdrive - dt);

  for (int i = 0; i < MAX_PARTS; i++) {
    if (!p->parts[i].active) continue;
    p->parts[i].x += p->parts[i].vx * dt;
    p->parts[i].y += p->parts[i].vy * dt;
    p->parts[i].vy += 260.0f * dt;
    p->parts[i].life -= dt;
    if (p->parts[i].life <= 0.0f) p->parts[i].active = 0;
  }
  for (int i = 0; i < MAX_LASERS; i++) {
    if (!p->lasers[i].active) continue;
    p->lasers[i].life -= dt;
    if (p->lasers[i].life <= 0.0f) p->lasers[i].active = 0;
  }
  for (int i = 0; i < MAX_RINGS; i++) {
    if (!p->rings[i].active) continue;
    p->rings[i].life -= dt;
    if (p->rings[i].life <= 0.0f) {
      p->rings[i].active = 0;
    } else {
      float prog = 1.0f - (p->rings[i].life / p->rings[i].max_life);
      p->rings[i].rad = 8.0f + prog * (p->rings[i].max_rad - 8.0f);
    }
  }
  for (int i = 0; i < MAX_POPUPS; i++) {
    if (!p->popups[i].active) continue;
    p->popups[i].y -= 42.0f * dt;
    p->popups[i].life -= dt;
    if (p->popups[i].life <= 0.0f) p->popups[i].active = 0;
  }

  if (!p->alive) return;

  if (p->morse_len > 0) {
    p->morse_cd -= dt;
    if (p->morse_cd <= 0.0f) player_submit(p);
  }

  /* Quick Fox & Military 5-GRP smooth ribbon camera + optional ITU-R WPM pacer */
  if (p->mode == MODE_QUICKFOX || p->mode == MODE_MIL_5GRP) {
    const char *txt = active_ribbon_text(p);
    float target_x = quickfox_char_x(txt, p->fox_pos);
    if (!p->fox_scroll_init) {
      p->fox_scroll_x = target_x;
      p->fox_scroll_init = 1;
    } else {
      p->fox_scroll_x += (target_x - p->fox_scroll_x) * fminf(1.0f, dt * 11.0f);
    }
    if (p->pacer && p->freeze_timer <= 0.01f) {
      /* Advance pacer at selected WPM (~chars per second = WPM * 5 / 60) */
      float wpm = (p->speed == SPEED_SLOW) ? 8.0f : (p->speed == SPEED_FAST ? 22.0f : 13.0f);
      float cps = (wpm * 5.0f) / 60.0f;
      p->pacer_pos += cps * dt;
      if (p->pacer_pos > (float)p->fox_len) p->pacer_pos = (float)p->fox_len;
    }
    return;
  }

  /* MORSE TX & MORSE RX falling packets */
  p->spawn_cd -= dt;
  int active_cnt = 0;
  for (int i = 0; i < MAX_PKTS; i++) if (p->pkts[i].active) active_cnt++;
  int max_on_screen = (p->mode == MODE_MORSE_RX) ? 2 : 5;
  if (p->spawn_cd <= 0.0f && active_cnt < max_on_screen) {
    spawn_packet(p);
    float base = 2.05f - (float)(p->level - 1) * 0.10f;
    if (p->mode == MODE_MORSE_RX) base += 0.65f;
    if (base < 0.72f) base = 0.72f;
    p->spawn_cd = base;
  }

  /* Auto-replay CW audio in MORSE RX */
  if (p->mode == MODE_MORSE_RX) {
    if (p->rx_target_pkt < 0 || !p->pkts[p->rx_target_pkt].active) {
      refresh_rx_choices(p);
    } else {
      p->rx_replay_cd -= dt;
      if (p->rx_replay_cd <= 0.0f && !g_audio.rx_playing) {
        audio_play_morse_code(morse_for_char((char)p->pkts[p->rx_target_pkt].value), itu_unit_s(p->speed));
        p->rx_replay_cd = 1.80f;
      }
    }
  }

  float speed_scale = (p->freeze_timer > 0.01f) ? 0.0f : ((p->emp_timer > 0.01f) ? 0.35f : 1.0f);
  for (int i = 0; i < MAX_PKTS; i++) {
    if (!p->pkts[i].active) continue;
    pkt_t *pk = &p->pkts[i];
    pk->y += pk->speed * speed_scale * dt;
    if (pk->y >= 294.0f) {
      char missed_ch = (char)pk->value;
      pk->active = 0;
      if (p->mode == MODE_MORSE_RX && p->rx_target_pkt == i) {
        p->rx_target_pkt = -1;
        audio_stop_morse_rx();
      }
      p->shields--;
      p->combo = 0;
      p->shake = 11.0f;
      p->chroma = 0.90f;
      p->hit_flash = 0.85f;
      record_laser_and_bayes_miss(p, missed_ch);
      spawn_explosion(p, pk->x, 294.0f, 255, 45, 90, 26);
      spawn_ring(p, pk->x, 294.0f, 90.0f, 0.42f, 255, 45, 90);
      audio_play_hit(0.0f);
      if (p->shields <= 0) {
        finish_run_and_save(p);
        return;
      }
    }
  }
}

/* ---------- Neon Morse Pill Drawing ---------- */
static void draw_morse_pills_styled(float cx, float cy, const char *code, int tint_mode, int matched_len, float alpha_scale) {
  int n = (int)strlen(code);
  float total_w = 0.0f;
  for (int i = 0; i < n; i++) total_w += (code[i] == '-') ? 16.0f : 7.0f;
  total_w += (float)(n - 1) * 5.0f;
  float x = cx - total_w * 0.5f;
  for (int i = 0; i < n; i++) {
    float pw = (code[i] == '-') ? 16.0f : 7.0f;
    uint8_t r = 36, g = 235, b = 255;
    if (tint_mode == 1) {
      r = 75; g = 245; b = 155;
    } else if (tint_mode == 2) {
      if (i < matched_len) { r = 255; g = 235; b = 80; }
      else { r = (code[i] == '-') ? 255 : 48; g = (code[i] == '-') ? 75 : 235; b = (code[i] == '-') ? 185 : 255; }
    } else if (tint_mode == 3) {
      r = 120; g = 145; b = 195;
    }
    uint8_t a_glow = (uint8_t)(85.0f * alpha_scale);
    uint8_t a_core = (uint8_t)(245.0f * alpha_scale);
    uint8_t a_hi   = (uint8_t)(220.0f * alpha_scale);
    draw_rect_alpha((int)x - 1, (int)cy - 3, (int)pw + 2, 7, r, g, b, a_glow);
    draw_rect_alpha((int)x, (int)cy - 2, (int)pw, 5, r, g, b, a_core);
    draw_rect_alpha((int)x + 1, (int)cy - 1, (int)pw - 2, 2, 235, 255, 255, a_hi);
    x += pw + 5.0f;
  }
}

static void draw_morse_pills(float cx, float cy, const char *code) {
  draw_morse_pills_styled(cx, cy, code, 0, 0, 1.0f);
}

static void render_ribbon_mode(player_t *p, int ox, int oy) {
  const char *txt = active_ribbon_text(p);
  float anchor_x = 205.0f;
  float ribbon_cy = 180.0f;
  int is_mil = (p->mode == MODE_MIL_5GRP);

  /* Banner Card */
  draw_neon_card(320.0f, 76.0f, 296.0f, 20.0f, 10.0f,
                 is_mil ? 255 : 48, is_mil ? 195 : 224, is_mil ? 60 : 255,
                 14, 12, 38, 10.0f, 0.55f);
  char banner[64];
  if (is_mil) {
    snprintf(banner, sizeof(banner), "MILITARY 5-GRP #%d  (%s / %s)",
             p->mil_group_num, k_std_names[p->standard], k_speed_names[p->speed]);
  } else {
    snprintf(banner, sizeof(banner), "%s", k_pangram_titles[p->fox_drill]);
  }
  draw_text_centered(320, 62, banner, 2, is_mil ? 255 : 130, is_mil ? 225 : 245, is_mil ? 110 : 255, 255);
  snprintf(banner, sizeof(banner), "%d/%d CHARS | %s",
           p->fox_pos, p->fox_len, p->pacer ? "ITU WPM PACER ON" : "FREE PACE");
  draw_text_centered(320, 82, banner, 1, 255, 225, 130, 235);

  /* Ribbon Track */
  draw_rect_alpha(12, 118, FB_W - 24, 126, 8, 6, 26, 175);
  draw_neon_line(12.0f, 118.0f, (float)(FB_W - 12), 118.0f, 80, 195, 255, 0.55f, 2);
  draw_neon_line(12.0f, 244.0f, (float)(FB_W - 12), 244.0f, 80, 195, 255, 0.55f, 2);

  /* Target Reticle */
  draw_caret_down((int)anchor_x, 120, 8, 9, 255, 230, 85);
  draw_neon_line(anchor_x, 228.0f, anchor_x, 244.0f, 255, 230, 85, 0.90f, 2);

  /* ITU-R WPM Pacer Cursor */
  if (p->pacer) {
    int pi = (int)p->pacer_pos;
    float frac = p->pacer_pos - (float)pi;
    float px0 = quickfox_char_x(txt, pi);
    float px1 = (pi + 1 < p->fox_len) ? quickfox_char_x(txt, pi + 1) : px0 + 62.0f;
    float pace_screen_x = anchor_x + (px0 + (px1 - px0) * frac) - p->fox_scroll_x;
    if (pace_screen_x >= 16.0f && pace_screen_x <= (float)(FB_W - 16)) {
      draw_neon_line(pace_screen_x, 120.0f, pace_screen_x, 242.0f, 60, 255, 220, 0.90f, 3);
      draw_text_centered((int)pace_screen_x, 108, "WPM", 1, 80, 255, 220, 255);
    }
  }

  profile_t *prof = active_profile();
  for (int i = 0; i < p->fox_len; i++) {
    char ch = txt[i];
    if (ch == ' ') continue;
    float sx = anchor_x + quickfox_char_x(txt, i) - p->fox_scroll_x + (float)ox;
    float sy = ribbon_cy + (float)oy;
    if (sx < -42.0f || sx > (float)(FB_W + 42)) continue;

    int is_done = (i < p->fox_pos);
    int is_cur  = (i == p->fox_pos);
    float hw = is_cur ? 27.0f : 23.0f;
    float hh = is_cur ? 35.0f : 28.0f;

    uint8_t br, bg, bb, ir, ig, ib;
    float glow_r, glow_a;
    if (is_cur) {
      br = 255; bg = 225; bb = 72; ir = 64; ig = 42; ib = 16;
      glow_r = 16.0f; glow_a = 0.85f;
    } else if (is_done) {
      br = 60; bg = 235; bb = 150; ir = 14; ig = 44; ib = 30;
      glow_r = 7.0f; glow_a = 0.35f;
    } else {
      br = 85; bg = 135; bb = 210; ir = 18; ig = 18; ib = 46;
      glow_r = 5.0f; glow_a = 0.25f;
    }

    draw_neon_card(sx, sy, hw, hh, 9.0f, br, bg, bb, ir, ig, ib, glow_r, glow_a);
    char cs[2] = { ch, '\0' };
    draw_text_centered((int)sx, (int)sy - (is_cur ? 23 : 19), cs, is_cur ? 3 : 2,
                       is_done ? 130 : 255, is_done ? 255 : 252, is_done ? 195 : 235,
                       is_done ? 210 : 255);

    /* In ITU-R MIL standard, hide hints on mastered A-Z letters (mastery >= 80) */
    int hide_hint = (p->standard == STD_ITU_MIL && ch >= 'A' && ch <= 'Z' && prof->letter_mastery[ch - 'A'] >= 80u);
    if (!hide_hint) {
      const char *code = morse_for_char(ch);
      int matched = 0;
      if (is_cur && p->morse_len > 0) {
        while (matched < p->morse_len && code[matched] && p->morse_buf[matched] == code[matched]) matched++;
      }
      draw_morse_pills_styled(sx, sy + (is_cur ? 18.0f : 13.0f), code,
                              is_done ? 1 : (is_cur ? 2 : 3), matched,
                              is_cur ? 1.0f : (is_done ? 0.65f : 0.75f));
    } else {
      draw_text_centered((int)sx, (int)sy + 14, "MIL", 1, 255, 190, 90, 175);
    }
  }

  /* Drill Progress Bar */
  float prog = (p->fox_len > 0) ? ((float)p->fox_pos / (float)p->fox_len) : 0.0f;
  int pb_w = FB_W - 60;
  draw_rect_alpha(30, 260, pb_w, 7, 25, 22, 60, 190);
  if (prog > 0.005f) draw_rect_alpha(30, 260, (int)((float)pb_w * prog), 7, 50, 240, 215, 240);
}

static void render_board(player_t *p) {
  profile_t *prof = active_profile();
  int ox = 0, oy = 0;
  if (p->shake > 0.2f) {
    ox = (int)(sinf(g_time * 90.0f) * p->shake);
    oy = (int)(cosf(g_time * 75.0f) * p->shake);
  }

  float bg_boost = p->fever_flash + p->fever * 0.003f + (p->fever_ms > 0.01f ? 0.35f : 0.0f);
  draw_synthwave_bg(g_time, g_audio.beat_pulse, bg_boost, 0, FB_W);

  if (p->freeze_timer > 0.01f) {
    draw_rect_alpha(0, 44, FB_W, 270, 50, 200, 255, 42);
  } else if (p->emp_timer > 0.01f) {
    draw_rect_alpha(0, 44, FB_W, 270, 20, 235, 165, 32);
  } else if (p->laser_overdrive > 0.01f) {
    draw_rect_alpha(0, 44, FB_W, 270, 255, 65, 210, 24);
  }

  /* Top HUD Glass Bar (0..44) */
  draw_rect_alpha(0, 0, FB_W, 44, 10, 6, 28, 225);
  draw_neon_line(0.0f, 44.0f, (float)FB_W, 44.0f, 80, 180, 255, 0.70f, 2);

  for (int i = 0; i < 3; i++) draw_shield_icon(18 + i * 22, 16, i < p->shields);
  char hud[56];
  snprintf(hud, sizeof(hud), "%s %s", k_std_names[p->standard],
           p->speed == SPEED_SLOW ? "8W" : (p->speed == SPEED_FAST ? "22W" : "13W"));
  draw_text(10, 31, hud, 1, p->standard == STD_ITU_MIL ? 255 : 120,
            p->standard == STD_ITU_MIL ? 205 : 235, 155, 240);

  if (p->mode == MODE_QUICKFOX) {
    snprintf(hud, sizeof(hud), "QUICK FOX %d/%d", p->fox_drill + 1, PANGRAM_COUNT);
  } else if (p->mode == MODE_MIL_5GRP) {
    snprintf(hud, sizeof(hud), "MIL 5-GRP #%d", p->mil_group_num);
  } else if (p->mode == MODE_MORSE_RX) {
    snprintf(hud, sizeof(hud), "RX COPY LV%d (%d/26)", p->level, bayes_mastered_count(prof));
  } else {
    snprintf(hud, sizeof(hud), "LV%d  BAYES %d/26", p->level, bayes_mastered_count(prof));
  }
  draw_text_centered(FB_W / 2, 7, hud, 2, 175, 235, 255, 255);

  if (p->laser_overdrive > 0.01f) {
    snprintf(hud, sizeof(hud), "OVERDRIVE 2X!  %dX COMBO", p->combo > 0 ? p->combo : 1);
    draw_text_centered(FB_W / 2, 28, hud, 1, 110, 255, 255, 255);
  } else if (p->fever_ms > 0.01f) {
    snprintf(hud, sizeof(hud), "SUGAR FEVER 2X!  %dX", p->combo > 0 ? p->combo : 1);
    draw_text_centered(FB_W / 2, 28, hud, 1, 255, 130, 240, 255);
  } else {
    snprintf(hud, sizeof(hud), "%dX COMBO | OP:%.12s", p->combo > 0 ? p->combo : 1, prof->name);
    draw_text_centered(FB_W / 2, 28, hud, 1, 255, 150, 225, 255);
  }

  snprintf(hud, sizeof(hud), "%d", p->score);
  draw_text(FB_W - 12 - (int)strlen(hud) * 12, 8, hud, 2, 255, 228, 96, 255);
  snprintf(hud, sizeof(hud), "+%dC", p->run_coins);
  draw_text(FB_W - 12 - (int)strlen(hud) * 6, 30, hud, 1, 120, 255, 185, 240);

  /* Main Playfield */
  if ((p->mode == MODE_QUICKFOX || p->mode == MODE_MIL_5GRP) && p->alive) {
    render_ribbon_mode(p, ox, oy);
  } else {
    float card_hw = 56.0f;
    float card_hh = 24.0f;
    for (int i = 0; i < MAX_PKTS; i++) {
      if (!p->pkts[i].active) continue;
      pkt_t *pk = &p->pkts[i];
      float cx = pk->x + (float)ox;
      float cy = pk->y + (float)oy;
      int is_rx_target = (p->mode == MODE_MORSE_RX && i == p->rx_target_pkt);

      uint8_t br = is_rx_target ? 60 : 255;
      uint8_t bg = is_rx_target ? 245 : 205;
      uint8_t bb = is_rx_target ? 255 : 56;
      uint8_t ir = is_rx_target ? 14 : 52;
      uint8_t ig = is_rx_target ? 48 : 36;
      uint8_t ib = is_rx_target ? 64 : 18;
      if (pk->is_boss) {
        br = 255; bg = 64; bb = 136;
        ir = 64;  ig = 14; ib = 38;
      }

      draw_neon_card(cx, cy, card_hw, card_hh, 11.0f, br, bg, bb, ir, ig, ib, 13.0f, 0.65f);

      if (p->mode == MODE_MORSE_RX) {
        draw_text_centered((int)cx, (int)cy - 14, is_rx_target ? "RX ?" : "WAIT", 2, 220, 255, 255, 255);
        draw_text_centered((int)cx, (int)cy + 7, is_rx_target ? "LISTEN CW" : "QUEUED", 1, 120, 235, 255, 220);
      } else {
        char ch = (char)pk->value;
        char cs[2] = { ch, '\0' };
        draw_text_centered((int)cx, (int)cy - 18, cs, 3, 255, 252, 232, 255);
        int mastered = (ch >= 'A' && ch <= 'Z' && prof->letter_mastery[ch - 'A'] >= 80u);
        if (p->standard == STD_ITU_MIL && mastered) {
          draw_text_centered((int)cx, (int)cy + 10, "ITU MIL", 1, 255, 200, 95, 210);
        } else {
          draw_morse_pills(cx, cy + 12.0f, morse_for_char(ch));
        }
      }
    }
  }

  /* Rings, Lasers, Particles, Popups */
  for (int i = 0; i < MAX_RINGS; i++) {
    if (!p->rings[i].active) continue;
    float a = p->rings[i].life / p->rings[i].max_life;
    draw_neon_ring(p->rings[i].x, p->rings[i].y, p->rings[i].rad, 3.0f,
                   p->rings[i].r, p->rings[i].g, p->rings[i].b, a * 0.90f);
  }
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

  /* 4-Slot Web Power-Up Strip (y=316..340) */
  const char *p_lbl[4] = { "L:ZAP", "U:CRYO", "R:EMP", "D:FEVER" };
  int p_idx[4] = { PWR_ZAP, PWR_FREEZE, PWR_EMP, PWR_FEVER };
  uint8_t pr[4] = { 255, 80, 70, 255 };
  uint8_t pg[4] = { 225, 225, 255, 95 };
  uint8_t pb[4] = { 70, 255, 175, 215 };
  for (int i = 0; i < 4; i++) {
    float cx = 86.0f + (float)i * 156.0f;
    int cnt = prof->pwr[p_idx[i]];
    draw_neon_card(cx, 327.0f, 70.0f, 11.0f, 6.0f,
                   cnt > 0 ? pr[i] : 75, cnt > 0 ? pg[i] : 75, cnt > 0 ? pb[i] : 115,
                   14, 10, 32, cnt > 0 ? 6.0f : 2.0f, cnt > 0 ? 0.50f : 0.18f);
    snprintf(hud, sizeof(hud), "%s:%d", p_lbl[i], cnt);
    draw_text_centered((int)cx, 323, hud, 1, cnt > 0 ? 250 : 125, cnt > 0 ? 250 : 130, 255, 255);
  }

  /* Live RF Oscilloscope & Laser Burst Reactor Deck (y=344..404) */
  int lsr_ready = (p->laser_charge >= 50.0f || p->laser_overdrive > 0.01f);
  draw_neon_card((float)(FB_W / 2), 374.0f, (float)(FB_W / 2 - 10), 27.0f, 9.0f,
                 lsr_ready ? 60 : 48, lsr_ready ? 255 : 210, lsr_ready ? 235 : 255,
                 10, 12, 34, lsr_ready ? 12.0f : 7.0f, lsr_ready ? 0.58f : 0.40f);

  int sc_x0 = 18, sc_w = FB_W - 36;
  float prev_x = (float)sc_x0, prev_y = 378.0f;
  for (int i = 0; i < 64; i++) {
    float sx = (float)sc_x0 + ((float)i / 63.0f) * (float)sc_w;
    int sidx = (g_audio.scope_pos + i * 2) & (SCOPE_SAMPLES - 1);
    float sy = 378.0f - g_audio.scope[sidx] * 16.0f;
    if (sy < 356.0f) sy = 356.0f;
    if (sy > 396.0f) sy = 396.0f;
    if (i > 0) draw_neon_line(prev_x, prev_y, sx, sy, 60, 240, 255, 0.80f, 2);
    prev_x = sx; prev_y = sy;
  }

  /* Laser Burst Reactor Charge Bar */
  int bar_max = FB_W - 28;
  float lsr_frac = (p->laser_overdrive > 0.01f) ? (p->laser_overdrive / 6.5f) : (p->laser_charge / 100.0f);
  if (lsr_frac < 0.0f) lsr_frac = 0.0f; else if (lsr_frac > 1.0f) lsr_frac = 1.0f;
  draw_rect_alpha(14, 351, bar_max, 5, 30, 28, 70, 185);
  int lfw = (int)((float)bar_max * lsr_frac);
  if (lfw > 2) {
    draw_rect_alpha(14, 351, lfw, 5,
                    p->laser_overdrive > 0.01f ? 255 : 40,
                    p->laser_overdrive > 0.01f ? 90 : 235,
                    255, 240);
  }

  if (p->morse_len > 0) {
    draw_morse_pills((float)(FB_W / 2), 378.0f, p->morse_buf);
  } else {
    const char *grade = (p->last_form_grade == 1) ? "CLEAN" : (p->last_form_grade == 2 ? "SLOPPY" : (p->last_form_grade == 3 ? "OOS" : "READY"));
    if (p->mode == MODE_MORSE_RX) {
      snprintf(hud, sizeof(hud), "MORSE RX | L1:REPLAY CW | LASER %d%%", (int)p->laser_charge);
    } else {
      snprintf(hud, sizeof(hud), "LASER %d%%  T:%d S:%d A:%d  [%s]",
               (int)p->laser_charge, p->laser_timing_pct, p->laser_speed_pct, p->laser_acc_pct, grade);
    }
    draw_text_centered(FB_W / 2, 372, hud, 1, 165, 240, 255, 235);
  }

  /* Bottom Control Deck (y=414..472) */
  if (p->mode == MODE_MORSE_RX) {
    const char *dirs[4] = { "UP", "RIGHT", "DOWN", "LEFT" };
    for (int i = 0; i < 4; i++) {
      float cx = 86.0f + (float)i * 156.0f;
      draw_neon_card(cx, 442.0f, 68.0f, 24.0f, 10.0f, 45, 225, 255, 16, 42, 72, 9.0f, 0.55f);
      char cstr[2] = { p->rx_choices[i] ? p->rx_choices[i] : '?', '\0' };
      draw_text_centered((int)cx, 424, cstr, 3, 255, 245, 150, 255);
      draw_text_centered((int)cx, 452, dirs[i], 1, 140, 235, 255, 235);
    }
  } else {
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
  }

  if (p->hit_flash > 0.01f) {
    draw_rect_alpha(0, 0, FB_W, FB_H, 255, 25, 55, (uint8_t)(p->hit_flash * 140.0f));
  }
  if (p->fever_flash > 0.01f) {
    draw_rect_alpha(0, 0, FB_W, FB_H, 80, 245, 255, (uint8_t)(p->fever_flash * 95.0f));
  }

  /* Web-Parity Run Complete Overlay */
  if (g_state == STATE_GAMEOVER) {
    draw_rect_alpha(0, 0, FB_W, FB_H, 6, 4, 18, 185);
    draw_neon_card(320.0f, 236.0f, 256.0f, 174.0f, 16.0f, 255, 85, 165, 22, 10, 44, 18.0f, 0.72f);
    draw_text_centered(320, 82, "RUN COMPLETE", 1, 255, 170, 225, 255);
    draw_text_centered(320, 100, (p->score >= prof->high_score && p->score > 0) ? "NEW HIGH SCORE!" : "SHIELDS DOWN!",
                       3, 255, 232, 110, 255);

    /* 6-Stat Web Grid */
    char s1[24], s2[24], s3[24], s4[24], s5[24], s6[24];
    snprintf(s1, sizeof(s1), "%d", p->score);
    snprintf(s2, sizeof(s2), "LV %d", p->level);
    snprintf(s3, sizeof(s3), "%dX", p->max_combo);
    if (p->fastest_s < 90.0f) snprintf(s4, sizeof(s4), "%.2fS", p->fastest_s);
    else snprintf(s4, sizeof(s4), "--");
    snprintf(s5, sizeof(s5), "%d", p->bosses_beaten);
    snprintf(s6, sizeof(s6), "+%dC", p->run_coins);

    const char *sk[6] = { "SCORE", "LEVEL", "COMBO", "FASTEST", "BOSSES", "COINS" };
    const char *sv[6] = { s1, s2, s3, s4, s5, s6 };
    for (int i = 0; i < 6; i++) {
      int col = i % 3;
      int row = i / 3;
      float bx = 166.0f + (float)col * 154.0f;
      float by = 162.0f + (float)row * 56.0f;
      draw_neon_card(bx, by, 68.0f, 22.0f, 8.0f, 85, 170, 255, 16, 14, 42, 6.0f, 0.35f);
      draw_text_centered((int)bx, (int)by - 14, sk[i], 1, 165, 185, 235, 235);
      draw_text_centered((int)bx, (int)by + 1, sv[i], 2, 255, 240, 130, 255);
    }

    snprintf(hud, sizeof(hud), "OP:%.12s | BAYES: %d/26 | BANK:%dC",
             prof->name, bayes_mastered_count(prof), prof->coins);
    draw_text_centered(320, 260, hud, 1, 130, 245, 215, 245);

    const char *opts[3] = { "PLAY AGAIN", "SLOTS / SHOP", "TITLE / MODE" };
    for (int i = 0; i < 3; i++) {
      float bx = 162.0f + (float)i * 158.0f;
      int sel = (g_over_row == i);
      draw_neon_card(bx, 316.0f, 72.0f, 18.0f, 9.0f,
                     sel ? 255 : 90, sel ? 215 : 120, sel ? 80 : 195,
                     sel ? 60 : 18, sel ? 26 : 14, sel ? 42 : 42,
                     sel ? 12.0f : 4.0f, sel ? 0.72f : 0.30f);
      draw_text_centered((int)bx, 310, opts[i], 1, sel ? 255 : 190, sel ? 245 : 205, 255, 255);
    }
    draw_text_centered(320, 366, "DPAD LEFT/RIGHT + A/B TO SELECT", 1, 160, 210, 245, 220);
  }

  float bloom = 0.62f + g_audio.beat_pulse * 0.20f + p->fever_flash * 0.35f;
  apply_post_fx(bloom, p->chroma, 1);
}

#define TITLE_ROWS 9

static void render_title(void) {
  profile_t *prof = active_profile();
  draw_synthwave_bg(g_time, g_audio.beat_pulse, 0.08f, 0, FB_W);

  /* Hero Header + Operator Callsign Strip */
  draw_neon_card(320.0f, 48.0f, 294.0f, 36.0f, 14.0f, 48, 224, 255, 16, 10, 44, 16.0f, 0.70f);
  draw_text_centered(320, 20, "BITS CRUSH", 3, 255, 235, 110, 255);
  char sub[72];
  snprintf(sub, sizeof(sub), "OP:%.12s | BAYES %d/26 | %dC | BEST %d",
           prof->name, bayes_mastered_count(prof), prof->coins, prof->high_score);
  draw_text_centered(320, 56, sub, 1, 130, 248, 235, 255);

  const char *labels[TITLE_ROWS] = {
    "START CRUSHING",
    "TRAINING MODE",
    "STANDARD",
    "PACING / WPM",
    "RIBBON PACER",
    "OPERATOR / USER",
    "SLOTS + CRATES",
    "SOUNDTRACK",
    "SETUP BUTTONS / EXIT"
  };
  char vals[TITLE_ROWS][28];
  snprintf(vals[0], sizeof(vals[0]), "PRESS A / B");
  snprintf(vals[1], sizeof(vals[1]), "%s", k_mode_names[prof->mode]);
  snprintf(vals[2], sizeof(vals[2]), "%s", k_std_names[prof->standard]);
  snprintf(vals[3], sizeof(vals[3]), "%s", k_speed_names[prof->speed]);
  snprintf(vals[4], sizeof(vals[4]), "%s", prof->pacer ? "ITU WPM PACER" : "FREE PACE");
  snprintf(vals[5], sizeof(vals[5]), "%.12s (SWITCH)", prof->name);
  snprintf(vals[6], sizeof(vals[6]), "%dC / %d CRATE", prof->coins, prof->crates);
  snprintf(vals[7], sizeof(vals[7]), "%s", prof->music_on ? "SYNTHWAVE ON" : "OFF");
  snprintf(vals[8], sizeof(vals[8]), "A:KEYS  L/R:QUIT");

  for (int i = 0; i < TITLE_ROWS; i++) {
    float cy = 108.0f + (float)i * 35.0f;
    int sel = (g_menu_row == i);
    uint8_t br = sel ? 255 : 85;
    uint8_t bg = sel ? (i == 0 ? 64 : 208) : 70;
    uint8_t bb = sel ? (i == 0 ? 180 : 64) : 185;
    draw_neon_card(320.0f, cy, 274.0f, 14.0f, 8.0f,
                   br, bg, bb,
                   sel ? 52 : 16, sel ? 22 : 12, sel ? 38 : 44,
                   sel ? 12.0f : 4.0f, sel ? 0.72f : 0.26f);
    draw_text(64, (int)cy - 6, labels[i], 2, sel ? 255 : 175, sel ? 242 : 185, sel ? 190 : 230, 255);
    draw_text(348, (int)cy - 6, vals[i], 2, sel ? 95 : 190, sel ? 250 : 210, 255, 255);
  }

  if (g_cfg_saved_flash > 0.01f) {
    draw_text_centered(320, 428, "SAVED!", 2, 110, 255, 190, 255);
  } else {
    draw_text_centered(320, 428, "DPAD:NAV/CHANGE   A/B:SELECT   L/R:SPECIALS", 1, 130, 235, 255, 235);
  }
  draw_text_centered(320, 448, "IN-GAME: DPAD=POWER-UPS (ZAP/CRYO/EMP/FEVER)  SELECT+START:EXIT", 1, 175, 180, 230, 210);

  apply_post_fx(0.65f + g_audio.beat_pulse * 0.20f, 0.0f, 1);
}

static void render_users(void) {
  draw_synthwave_bg(g_time, g_audio.beat_pulse, 0.12f, 0, FB_W);
  draw_neon_card(320.0f, 42.0f, 274.0f, 24.0f, 12.0f, 48, 224, 255, 16, 10, 44, 14.0f, 0.65f);
  draw_text_centered(320, 26, g_user_editing ? "OPERATOR CALLSIGN EDITOR" : "SWITCH OPERATOR / USER", 2, 255, 235, 110, 255);
  draw_text_centered(320, 48, "BAYESIAN MASTERY & COINS SAVED PER CALLSIGN", 1, 140, 240, 255, 230);

  if (g_user_editing) {
    draw_neon_card(320.0f, 112.0f, 220.0f, 26.0f, 10.0f, 255, 215, 70, 28, 16, 46, 12.0f, 0.68f);
    char disp[24];
    snprintf(disp, sizeof(disp), "%s_", g_edit_buf);
    draw_text_centered(320, 100, disp, 3, 255, 245, 155, 255);

    /* On-screen arcade keyboard (10 cols x 4 rows) */
    for (int i = 0; i < KB_CHAR_COUNT + 2; i++) {
      int col = i % 10;
      int row = i / 10;
      float cx = 86.0f + (float)col * 52.0f;
      float cy = 186.0f + (float)row * 48.0f;
      int sel = (g_kb_idx == i);
      draw_neon_card(cx, cy, 22.0f, 18.0f, 6.0f,
                     sel ? 255 : 85, sel ? 215 : 130, sel ? 70 : 210,
                     sel ? 58 : 16, sel ? 26 : 12, sel ? 38 : 40,
                     sel ? 10.0f : 3.0f, sel ? 0.72f : 0.25f);
      if (i < KB_CHAR_COUNT) {
        char cs[2] = { k_kb_chars[i], '\0' };
        draw_text_centered((int)cx, (int)cy - 7, cs, 2, 255, 250, 235, 255);
      } else if (i == KB_CHAR_COUNT) {
        draw_text_centered((int)cx, (int)cy - 4, "DEL", 1, 255, 120, 145, 255);
      } else {
        draw_text_centered((int)cx, (int)cy - 4, "OK", 1, 110, 255, 180, 255);
      }
    }
    draw_text_centered(320, 412, "DPAD:MOVE  A/B:TYPE  Y:DEL  START:SAVE  ESC:CANCEL", 1, 140, 235, 255, 235);
  } else {
    int total_rows = g_profile_count + 2; /* profiles + NEW + RENAME */
    int start_idx = g_user_sel > 5 ? g_user_sel - 5 : 0;
    for (int row = 0; row < 8 && (start_idx + row) < total_rows; row++) {
      int idx = start_idx + row;
      float cy = 104.0f + (float)row * 38.0f;
      int sel = (g_user_sel == idx);
      draw_neon_card(320.0f, cy, 266.0f, 15.0f, 8.0f,
                     sel ? 255 : 85, sel ? 210 : 90, sel ? 75 : 185,
                     sel ? 54 : 16, sel ? 24 : 12, sel ? 38 : 42,
                     sel ? 12.0f : 4.0f, sel ? 0.72f : 0.25f);
      if (idx < g_profile_count) {
        profile_t *pr = &g_profiles[idx];
        char left[32], right[40];
        snprintf(left, sizeof(left), "%s%.12s", (idx == g_active_profile) ? "* " : "  ", pr->name);
        snprintf(right, sizeof(right), "%d/26  %dC  BEST:%d", bayes_mastered_count(pr), pr->coins, pr->high_score);
        draw_text(72, (int)cy - 6, left, 2, sel ? 255 : 195, sel ? 245 : 215, 255, 255);
        draw_text(318, (int)cy - 4, right, 1, 120, 245, 225, 255);
      } else if (idx == g_profile_count) {
        draw_text_centered(320, (int)cy - 6, "+ NEW OPERATOR CALLSIGN", 2, 110, 255, 190, 255);
      } else {
        draw_text_centered(320, (int)cy - 6, "RENAME ACTIVE CALLSIGN", 2, 255, 225, 110, 255);
      }
    }
    draw_text_centered(320, 430, "DPAD:PICK  A/B:SELECT  Y/BACK:TITLE", 1, 140, 235, 255, 235);
  }
  apply_post_fx(0.55f, 0.0f, 1);
}

static void spin_jackpot_slots(void) {
  profile_t *prof = active_profile();
  if (prof->crates > 0) {
    prof->crates--;
  } else if (prof->coins >= 50) {
    prof->coins -= 50;
  } else {
    snprintf(g_slot_msg, sizeof(g_slot_msg), "NEED 50 COINS OR A CRATE!");
    audio_play_hit(0.0f);
    return;
  }
  g_slot_spin_t = 0.65f;
  uint32_t r = (uint32_t)(g_time * 99991.0f) ^ 0x51A7BEEFu;
  for (int i = 0; i < 3; i++) {
    r = r * 1664525u + 1013904223u;
    g_slot_syms[i] = (int)((r >> 16) % 5u);
  }
  int a = g_slot_syms[0], b = g_slot_syms[1], c = g_slot_syms[2];
  int win_sym = a;
  int qty = 1;
  if (a == b && b == c) {
    qty = 3;
    snprintf(g_slot_msg, sizeof(g_slot_msg), "TRIPLE JACKPOT! +3 %s!", k_slot_names[win_sym]);
    audio_play_fever();
  } else if (a == b || b == c || a == c) {
    win_sym = (a == b) ? a : (b == c ? b : a);
    qty = 2;
    snprintf(g_slot_msg, sizeof(g_slot_msg), "PAIR WIN! +2 %s!", k_slot_names[win_sym]);
    audio_play_crush(0.0f, 5);
  } else {
    win_sym = c;
    qty = 1;
    snprintf(g_slot_msg, sizeof(g_slot_msg), "CONSOLATION: +1 %s!", k_slot_names[win_sym]);
    audio_play_crush(0.0f, 1);
  }
  if (win_sym == 4) prof->coins += 50 * qty;
  else prof->pwr[win_sym] += qty;
  profiles_save();
}

static void render_slots(void) {
  profile_t *prof = active_profile();
  draw_synthwave_bg(g_time, g_audio.beat_pulse, 0.14f, 0, FB_W);
  draw_neon_card(320.0f, 46.0f, 274.0f, 26.0f, 12.0f, 255, 215, 70, 24, 12, 42, 14.0f, 0.68f);
  draw_text_centered(320, 28, "JACKPOT SLOTS & POWER-UPS", 2, 255, 235, 110, 255);
  char hdr[64];
  snprintf(hdr, sizeof(hdr), "OP:%.12s | COINS:%d | CRATES:%d", prof->name, prof->coins, prof->crates);
  draw_text_centered(320, 52, hdr, 1, 130, 248, 225, 255);

  /* 3 Animated Neon Reels */
  for (int i = 0; i < 3; i++) {
    float cx = 176.0f + (float)i * 144.0f;
    int sym = (g_slot_spin_t > 0.01f) ? (((int)(g_time * 24.0f) + i * 2) % 5) : g_slot_syms[i];
    draw_neon_card(cx, 176.0f, 60.0f, 56.0f, 12.0f, 60, 235, 255, 18, 12, 44, 14.0f, 0.65f);
    draw_text_centered((int)cx, 166, k_slot_names[sym], 2, 255, 235, 120, 255);
  }

  draw_neon_card(320.0f, 278.0f, 258.0f, 24.0f, 10.0f, 255, 75, 195, 24, 10, 44, 12.0f, 0.55f);
  draw_text_centered(320, 271, g_slot_msg, 2, 120, 255, 210, 255);

  /* Current Power-Up Inventory */
  snprintf(hdr, sizeof(hdr), "EMP:%d   CRYO:%d   ZAP:%d   FEVER:%d",
           prof->pwr[PWR_EMP], prof->pwr[PWR_FREEZE], prof->pwr[PWR_ZAP], prof->pwr[PWR_FEVER]);
  draw_text_centered(320, 336, hdr, 2, 175, 235, 255, 255);

  draw_neon_card(320.0f, 392.0f, 160.0f, 20.0f, 10.0f, 255, 215, 70, 56, 28, 22, 12.0f, 0.72f);
  draw_text_centered(320, 385, prof->crates > 0 ? "A/B: OPEN FREE CRATE" : "A/B: SPIN (50 COINS)", 2, 255, 248, 180, 255);
  draw_text_centered(320, 436, "Y / START / ESC: BACK TO TITLE", 1, 155, 215, 250, 230);
  apply_post_fx(0.60f, 0.0f, 1);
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
    if (active) snprintf(btxt, sizeof(btxt), "PRESS NOW...");
    else bind_format(&g_binds[i], btxt, sizeof(btxt));
    draw_text(388, (int)cy - 7, btxt, 2, active ? 255 : 120, active ? 110 : 235, active ? 210 : 255, 255);
  }

  draw_neon_card(320.0f, 412.0f, 256.0f, 34.0f, 11.0f, 255, 64, 175, 24, 10, 44, 12.0f, 0.55f);
  char msg[64];
  snprintf(msg, sizeof(msg), "DETECTED: %s", g_last_raw);
  draw_text_centered(320, 392, msg, 2, 110, 250, 255, 255);
  snprintf(msg, sizeof(msg), "DPAD RIGHT TO SKIP  (AUTO-SKIP IN %dS)", (int)ceilf(g_cfg_skip_timer));
  draw_text_centered(320, 422, msg, 1, 255, 215, 130, 235);

  apply_post_fx(0.55f, 0.0f, 1);
}

static void start_match(void) {
  profile_t *prof = active_profile();
  g_audio.music_on = prof->music_on;
  bayes_hydrate(prof);
  uint32_t seed = (uint32_t)(g_time * 10000.0f) ^ 0xA5A55A5Au;
  player_init(&g_p, prof, seed);
  g_state = STATE_PLAYING;
}

static void start_config_wizard(void) {
  g_state = STATE_CONFIG;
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
  audio_play_dit(0.0f);
  g_cfg_step++;
  g_cfg_cooldown = 0.28f;
  g_cfg_skip_timer = 8.0f;
  if (g_cfg_step >= ACT_COUNT) {
    controls_save();
    audio_play_fever();
    g_cfg_saved_flash = 3.5f;
    g_state = STATE_TITLE;
    g_menu_row = 0;
  }
}

static void title_adjust(int dir, int *running_out) {
  profile_t *prof = active_profile();
  if (g_menu_row == 0) {
    start_match();
  } else if (g_menu_row == 1) {
    prof->mode = (prof->mode + (dir < 0 ? MODE_COUNT - 1 : 1)) % MODE_COUNT;
    profiles_save();
  } else if (g_menu_row == 2) {
    prof->standard = (prof->standard == STD_ARCADE) ? STD_ITU_MIL : STD_ARCADE;
    profiles_save();
  } else if (g_menu_row == 3) {
    prof->speed = (prof->speed + (dir < 0 ? 2 : 1)) % 3;
    bayes_recompute(prof);
    profiles_save();
  } else if (g_menu_row == 4) {
    prof->pacer = !prof->pacer;
    profiles_save();
  } else if (g_menu_row == 5) {
    g_state = STATE_USERS;
    g_user_sel = g_active_profile;
    g_user_editing = 0;
  } else if (g_menu_row == 6) {
    g_state = STATE_SLOTS;
    snprintf(g_slot_msg, sizeof(g_slot_msg), "50 COINS PER SPIN (OR FREE CRATE)");
  } else if (g_menu_row == 7) {
    prof->music_on = !prof->music_on;
    g_audio.music_on = prof->music_on;
    profiles_save();
  } else if (g_menu_row == 8) {
    if (dir != 0) *running_out = 0;
    else start_config_wizard();
  }
  audio_play_dit(0.0f);
}

static void users_confirm_edit(void) {
  if (g_edit_len == 0) { g_user_editing = 0; return; }
  if (g_user_editing == 1) {
    profiles_add_user(g_edit_buf);
  } else if (g_user_editing == 2) {
    sanitize_callsign(active_profile()->name, sizeof(active_profile()->name), g_edit_buf);
    profiles_save();
  }
  g_audio.music_on = active_profile()->music_on;
  g_user_editing = 0;
  g_user_sel = g_active_profile;
  audio_play_fever();
}

static void handle_nav(int dx, int dy, int confirm, int back, int *running_out) {
  if (g_state == STATE_TITLE) {
    if (dy != 0) {
      g_menu_row = (g_menu_row + (dy > 0 ? 1 : TITLE_ROWS - 1)) % TITLE_ROWS;
      audio_play_dit(0.0f);
    } else if (dx != 0) {
      if (g_menu_row == 1 || g_menu_row == 2 || g_menu_row == 3 || g_menu_row == 4 || g_menu_row == 7 || g_menu_row == 8) {
        title_adjust(dx, running_out);
      }
    } else if (confirm) {
      title_adjust(0, running_out);
    }
  } else if (g_state == STATE_GAMEOVER) {
    if (dx != 0 || dy != 0) {
      int step = (dx != 0) ? dx : dy;
      g_over_row = (g_over_row + (step > 0 ? 1 : 2)) % 3;
      audio_play_dit(0.0f);
    } else if (confirm) {
      if (g_over_row == 0) start_match();
      else if (g_over_row == 1) { g_state = STATE_SLOTS; audio_play_dit(0.0f); }
      else { g_state = STATE_TITLE; audio_play_dit(0.0f); }
    } else if (back) {
      g_state = STATE_TITLE;
    }
  } else if (g_state == STATE_SLOTS) {
    if (confirm) spin_jackpot_slots();
    else if (back) g_state = STATE_TITLE;
  } else if (g_state == STATE_USERS) {
    if (g_user_editing) {
      if (dx != 0) g_kb_idx = (g_kb_idx + (dx > 0 ? 1 : (KB_CHAR_COUNT + 1))) % (KB_CHAR_COUNT + 2);
      if (dy != 0) {
        int nxt = g_kb_idx + dy * 10;
        if (nxt >= 0 && nxt < KB_CHAR_COUNT + 2) g_kb_idx = nxt;
      }
      if (confirm) {
        if (g_kb_idx < KB_CHAR_COUNT) {
          if (g_edit_len < 12) {
            g_edit_buf[g_edit_len++] = k_kb_chars[g_kb_idx];
            g_edit_buf[g_edit_len] = '\0';
            audio_play_dit(0.0f);
          }
        } else if (g_kb_idx == KB_CHAR_COUNT) {
          if (g_edit_len > 0) g_edit_buf[--g_edit_len] = '\0';
        } else {
          users_confirm_edit();
        }
      } else if (back) {
        if (g_edit_len > 0) g_edit_buf[--g_edit_len] = '\0';
        else g_user_editing = 0;
      }
    } else {
      int total = g_profile_count + 2;
      if (dy != 0) {
        g_user_sel = (g_user_sel + (dy > 0 ? 1 : total - 1)) % total;
        audio_play_dit(0.0f);
      } else if (confirm) {
        if (g_user_sel < g_profile_count) {
          g_active_profile = g_user_sel;
          bayes_hydrate(active_profile());
          g_audio.music_on = active_profile()->music_on;
          profiles_save();
          g_state = STATE_TITLE;
          audio_play_fever();
        } else if (g_user_sel == g_profile_count) {
          g_user_editing = 1;
          g_edit_buf[0] = '\0';
          g_edit_len = 0;
          g_kb_idx = 0;
        } else {
          g_user_editing = 2;
          memcpy(g_edit_buf, active_profile()->name, sizeof(g_edit_buf)); g_edit_buf[15] = '\0';
          g_edit_len = (int)strlen(g_edit_buf);
          g_kb_idx = 0;
        }
      } else if (back) {
        g_state = STATE_TITLE;
      }
    }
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
  profiles_load();
  g_audio.music_on = active_profile()->music_on;

  /* Headless screenshot verification hooks */
  if (argc >= 3 && strcmp(argv[1], "--screenshot") == 0) {
    profile_t *pr = active_profile();
    snprintf(pr->name, sizeof(pr->name), "WILYARTI");
    pr->mode = MODE_MORSE_TX;
    pr->standard = STD_ITU_MIL;
    pr->speed = SPEED_MED;
    pr->letter_mastery['E' - 'A'] = 95;
    pr->letter_mastery['T' - 'A'] = 90;
    pr->letter_mastery['A' - 'A'] = 85;
    pr->letter_mastery['N' - 'A'] = 82;
    start_match();
    g_p.score = 12450; g_p.combo = 8; g_p.run_coins = 42;
    g_p.laser_charge = 78.0f; g_p.last_form_grade = 1;
    g_p.level = 5;
    spawn_packet(&g_p); g_p.pkts[0].lane = 1; g_p.pkts[0].x = board_lane_x(1); g_p.pkts[0].y = 112.0f; g_p.pkts[0].value = 'W';
    spawn_packet(&g_p); g_p.pkts[1].lane = 0; g_p.pkts[1].x = board_lane_x(0); g_p.pkts[1].y = 186.0f; g_p.pkts[1].value = 'E';
    spawn_packet(&g_p); g_p.pkts[2].lane = 2; g_p.pkts[2].x = board_lane_x(2); g_p.pkts[2].y = 228.0f; g_p.pkts[2].value = 'Z'; g_p.pkts[2].is_boss = 1;
    strcpy(g_p.morse_buf, ".-."); g_p.morse_len = 3;
    g_p.dit_glow = 0.85f;
    spawn_laser(&g_p, 320.0f, 344.0f, board_lane_x(1), 112.0f, 40, 235, 255);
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

  if (argc >= 3 && strcmp(argv[1], "--screenshot-title") == 0) {
    snprintf(active_profile()->name, sizeof(active_profile()->name), "WILYARTI");
    active_profile()->coins = 340;
    active_profile()->high_score = 18450;
    g_time = 1.5f;
    g_audio.beat_pulse = 0.45f;
    render_title();
    write_ppm(argv[2]);
    return 0;
  }

  if (argc >= 3 && strcmp(argv[1], "--screenshot-rx") == 0) {
    active_profile()->mode = MODE_MORSE_RX;
    active_profile()->standard = STD_ITU_MIL;
    start_match();
    spawn_packet(&g_p); g_p.pkts[0].lane = 1; g_p.pkts[0].x = board_lane_x(1); g_p.pkts[0].y = 148.0f; g_p.pkts[0].value = 'K';
    refresh_rx_choices(&g_p);
    for (int i = 0; i < SCOPE_SAMPLES; i++) g_audio.scope[i] = sinf((float)i * 0.55f) * 0.8f;
    g_time = 1.8f;
    render_board(&g_p);
    write_ppm(argv[2]);
    return 0;
  }

  if (!sdl2_load()) return 1;
  S.SetHint("SDL_RENDER_SCALE_QUALITY", "1");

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
  want.samples = 1024;
  want.callback = audio_sdl_callback;
  SDL_AudioDeviceID adev = S.OpenAudioDevice(NULL, 0, &want, &have, 0);
  if (adev) S.PauseAudioDevice(adev, 0);

  int8_t axis_state[16];
  memset(axis_state, 0, sizeof(axis_state));
  int npads = S.NumJoysticks();
  for (int i = 0; i < npads && i < 2; i++) S.JoystickOpen(i);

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
    if (g_slot_spin_t > 0.0f) g_slot_spin_t = fmaxf(0.0f, g_slot_spin_t - dt);
    if (g_state == STATE_CONFIG) {
      if (g_cfg_cooldown > 0.0f) g_cfg_cooldown = fmaxf(0.0f, g_cfg_cooldown - dt);
      g_cfg_skip_timer -= dt;
      if (g_cfg_skip_timer <= 0.0f) {
        g_cfg_step++;
        g_cfg_skip_timer = 8.0f;
        if (g_cfg_step >= ACT_COUNT) {
          controls_save();
          g_cfg_saved_flash = 3.5f;
          g_state = STATE_TITLE;
          g_menu_row = 0;
        }
      }
    }

    SDL_Event ev;
    while (S.PollEvent(&ev)) {
      if (ev.type == SDL_QUIT) { running = 0; break; }

      if (g_state == STATE_CONFIG) {
        if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
          if (ev.key.keysym.sym == SDLK_ESCAPE) { g_state = STATE_TITLE; continue; }
          if (ev.key.keysym.sym == SDLK_RIGHT) {
            g_cfg_step++; g_cfg_skip_timer = 8.0f;
            if (g_cfg_step >= ACT_COUNT) { controls_save(); g_cfg_saved_flash = 3.5f; g_state = STATE_TITLE; }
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
        } else if (ev.type == SDL_JOYHATMOTION && (ev.jhat.value & SDL_HAT_RIGHT)) {
          g_cfg_step++; g_cfg_skip_timer = 8.0f;
          if (g_cfg_step >= ACT_COUNT) { controls_save(); g_cfg_saved_flash = 3.5f; g_state = STATE_TITLE; }
          continue;
        }
        continue;
      }

      /* Keyboard input */
      if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
        int32_t k = ev.key.keysym.sym;
        if (g_state == STATE_USERS && g_user_editing) {
          if (k == SDLK_ESCAPE) { g_user_editing = 0; continue; }
          if (k == SDLK_RETURN) { users_confirm_edit(); continue; }
          if (k == SDLK_BACKSPACE) { if (g_edit_len > 0) g_edit_buf[--g_edit_len] = '\0'; continue; }
          if ((k >= 'a' && k <= 'z') || (k >= '0' && k <= '9') || k == '-') {
            if (g_edit_len < 12) {
              char c = (k >= 'a' && k <= 'z') ? (char)('A' + (k - 'a')) : (char)k;
              g_edit_buf[g_edit_len++] = c;
              g_edit_buf[g_edit_len] = '\0';
              audio_play_dit(0.0f);
            }
            continue;
          }
        }
        if (g_state != STATE_PLAYING) {
          if (k == SDLK_UP)         handle_nav(0, -1, 0, 0, &running);
          else if (k == SDLK_DOWN)  handle_nav(0,  1, 0, 0, &running);
          else if (k == SDLK_LEFT)  handle_nav(-1, 0, 0, 0, &running);
          else if (k == SDLK_RIGHT) handle_nav( 1, 0, 0, 0, &running);
          else if (k == SDLK_RETURN || k == SDLK_SPACE || k == SDLK_z || k == SDLK_x) handle_nav(0, 0, 1, 0, &running);
          else if (k == SDLK_ESCAPE || k == SDLK_BACKSPACE) {
            if (g_state == STATE_TITLE) running = 0;
            else handle_nav(0, 0, 0, 1, &running);
          }
        } else {
          if (k == SDLK_ESCAPE) { finish_run_and_save(&g_p); g_state = STATE_TITLE; }
          else if (g_p.mode == MODE_MORSE_RX) {
            if (k == SDLK_UP)    player_rx_pick(&g_p, 0);
            else if (k == SDLK_RIGHT) player_rx_pick(&g_p, 1);
            else if (k == SDLK_DOWN)  player_rx_pick(&g_p, 2);
            else if (k == SDLK_LEFT)  player_rx_pick(&g_p, 3);
            else if (k == SDLK_q || k == SDLK_SPACE) player_fire_laser_special(&g_p);
            else if (k == SDLK_e) use_powerup_emp(&g_p);
          } else {
            if (k == SDLK_z || k == '.') player_input_dit(&g_p);
            else if (k == SDLK_x || k == '-') player_input_dah(&g_p);
            else if (k == SDLK_SPACE || k == SDLK_RETURN) player_submit(&g_p);
            else if (k == SDLK_BACKSPACE) player_clear(&g_p);
            else if (k == SDLK_LEFT)  use_powerup_zap(&g_p);
            else if (k == SDLK_UP)    use_powerup_freeze(&g_p);
            else if (k == SDLK_RIGHT) use_powerup_emp(&g_p);
            else if (k == SDLK_DOWN)  use_powerup_fever(&g_p);
            else if (k == SDLK_q)     player_fire_laser_special(&g_p);
            else if (k == SDLK_e)     use_powerup_emp(&g_p);
          }
          if (k == SDLK_m) {
            active_profile()->music_on = !active_profile()->music_on;
            g_audio.music_on = active_profile()->music_on;
          }
        }
      }

      /* Raw Joystick Hat (D-Pad) */
      else if (ev.type == SDL_JOYHATMOTION) {
        uint8_t v = ev.jhat.value;
        int dx = (v & SDL_HAT_RIGHT) ? 1 : ((v & SDL_HAT_LEFT) ? -1 : 0);
        int dy = (v & SDL_HAT_DOWN)  ? 1 : ((v & SDL_HAT_UP)   ? -1 : 0);
        if (g_state != STATE_PLAYING) {
          if (dx || dy) handle_nav(dx, dy, 0, 0, &running);
        } else if (g_p.mode == MODE_MORSE_RX) {
          if (v & SDL_HAT_UP)    player_rx_pick(&g_p, 0);
          else if (v & SDL_HAT_RIGHT) player_rx_pick(&g_p, 1);
          else if (v & SDL_HAT_DOWN)  player_rx_pick(&g_p, 2);
          else if (v & SDL_HAT_LEFT)  player_rx_pick(&g_p, 3);
        } else {
          if (v & SDL_HAT_LEFT)  use_powerup_zap(&g_p);
          else if (v & SDL_HAT_UP)    use_powerup_freeze(&g_p);
          else if (v & SDL_HAT_RIGHT) use_powerup_emp(&g_p);
          else if (v & SDL_HAT_DOWN)  use_powerup_fever(&g_p);
        }
      }

      /* Raw Joystick Analog Sticks & Triggers */
      else if (ev.type == SDL_JOYAXISMOTION) {
        int ax = (int)ev.jaxis.axis;
        if (ax < 16) {
          int dir = (ev.jaxis.value > 18000) ? 1 : (ev.jaxis.value < -18000 ? -1 : 0);
          int prev = axis_state[ax];
          axis_state[ax] = (int8_t)dir;
          if (dir != 0 && prev == 0) {
            if (g_state == STATE_PLAYING) {
              if (bind_matches_axis(ACT_LASER, ax, dir)) player_fire_laser_special(&g_p);
              else if (bind_matches_axis(ACT_EMP, ax, dir)) use_powerup_emp(&g_p);
            } else {
              if (ax == 0) handle_nav(dir, 0, 0, 0, &running);
              else if (ax == 1) handle_nav(0, dir, 0, 0, &running);
            }
          }
        }
      }

      /* Raw Joystick Buttons */
      else if (ev.type == SDL_JOYBUTTONUP) {
        if (bind_matches_btn(ACT_SEL, (int)ev.jbutton.button)) sel_held = 0;
      }
      else if (ev.type == SDL_JOYBUTTONDOWN) {
        int b = (int)ev.jbutton.button;
        if (bind_matches_btn(ACT_SEL, b)) {
          sel_held = 1;
          if (g_state == STATE_PLAYING) {
            active_profile()->music_on = !active_profile()->music_on;
            g_audio.music_on = active_profile()->music_on;
          }
          continue;
        }
        if (sel_held && (bind_matches_btn(ACT_START, b) || bind_matches_btn(ACT_DIT, b))) {
          if (g_state == STATE_PLAYING) {
            finish_run_and_save(&g_p);
            g_state = STATE_TITLE;
          } else {
            running = 0;
          }
          continue;
        }

        if (g_state != STATE_PLAYING) {
          if (g_state == STATE_USERS && g_user_editing && bind_matches_btn(ACT_START, b)) {
            users_confirm_edit();
          } else if (bind_matches_btn(ACT_DAH, b) || bind_matches_btn(ACT_START, b) || bind_matches_btn(ACT_DIT, b)) {
            handle_nav(0, 0, 1, 0, &running);
          } else if (bind_matches_btn(ACT_CLR, b) || bind_matches_btn(ACT_SUB, b)) {
            handle_nav(0, 0, 0, 1, &running);
          }
        } else {
          if (bind_matches_btn(ACT_DIT, b)) {
            if (g_p.mode == MODE_MORSE_RX) player_rx_pick(&g_p, 3);
            else player_input_dit(&g_p);
          } else if (bind_matches_btn(ACT_DAH, b)) {
            if (g_p.mode == MODE_MORSE_RX) player_rx_pick(&g_p, 1);
            else player_input_dah(&g_p);
          } else if (bind_matches_btn(ACT_SUB, b)) {
            if (g_p.mode == MODE_MORSE_RX) player_rx_pick(&g_p, 0);
            else player_submit(&g_p);
          } else if (bind_matches_btn(ACT_CLR, b)) {
            if (g_p.mode == MODE_MORSE_RX) player_rx_pick(&g_p, 2);
            else player_clear(&g_p);
          } else if (bind_matches_btn(ACT_LASER, b)) {
            player_fire_laser_special(&g_p);
          } else if (bind_matches_btn(ACT_EMP, b)) {
            use_powerup_emp(&g_p);
          } else if (bind_matches_btn(ACT_START, b)) {
            finish_run_and_save(&g_p);
            g_state = STATE_TITLE;
          }
        }
      }
    }

    if (g_state == STATE_TITLE) {
      render_title();
    } else if (g_state == STATE_CONFIG) {
      render_config();
    } else if (g_state == STATE_USERS) {
      render_users();
    } else if (g_state == STATE_SLOTS) {
      render_slots();
    } else {
      if (g_state == STATE_PLAYING) player_update(&g_p, dt);
      render_board(&g_p);
    }

    S.UpdateTexture(tex, NULL, g_fb, FB_W * (int)sizeof(uint32_t));
    S.RenderClear(ren);
    S.RenderCopy(ren, tex, NULL, NULL);
    S.RenderPresent(ren);
    uint32_t frame_ms = S.GetTicks() - now;
    if (frame_ms < 15u) S.Delay(15u - frame_ms);
  }

  profiles_save();
  if (adev) S.CloseAudioDevice(adev);
  S.DestroyTexture(tex);
  S.DestroyRenderer(ren);
  S.DestroyWindow(win);
  S.Quit();
  return 0;
}
