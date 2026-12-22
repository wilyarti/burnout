#ifndef PROFILES_BAYES_H
#define PROFILES_BAYES_H

/* Multi-User Operator Profiles + Bayesian/EWMA Adaptive Mastery Engine
 * Exact mathematical parity with core/bits_crush.c (ITU-R M.1677-1 + Koch method). */

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAX_PROFILES   16

#define MODE_MORSE_TX  0
#define MODE_MORSE_RX  1
#define MODE_QUICKFOX  2
#define MODE_MIL_5GRP  3
#define MODE_COUNT     4

#define STD_ARCADE     0
#define STD_ITU_MIL    1

#define SPEED_SLOW     0   /*  8 WPM (150ms dit) */
#define SPEED_MED      1   /* 13 WPM ( 92ms dit) */
#define SPEED_FAST     2   /* 22 WPM ( 55ms dit) */

#define PWR_EMP        0
#define PWR_FREEZE     1
#define PWR_ZAP        2
#define PWR_FEVER      3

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

static const char *const k_mode_names[MODE_COUNT] = {
  "MORSE TX (KOCH)",
  "MORSE RX (COPY)",
  "QUICK FOX CW",
  "MILITARY 5-GRP"
};

static const char *const k_speed_names[3] = {
  "SLOW 8WPM",
  "MED 13WPM",
  "FAST 22WPM"
};

static const char *const k_std_names[2] = {
  "ARCADE",
  "ITU-R MIL"
};

static int koch_pool_size(int lv) {
  static const int k_sizes[6] = { 4, 8, 12, 17, 22, 26 };
  if (lv <= 1) return 4;
  return lv <= 6 ? k_sizes[lv - 1] : 26;
}

static const char *morse_for_char(char ch) {
  if (ch >= 'A' && ch <= 'Z') return k_morse_az[ch - 'A'];
  if (ch >= '0' && ch <= '9') return k_morse_09[ch - '0'];
  return ".";
}

static float itu_letter_units(char ch) {
  const char *code = morse_for_char(ch);
  float u = 0.0f;
  for (int i = 0; code[i]; i++) {
    if (i > 0) u += 1.0f;
    u += (code[i] == '-') ? 3.0f : 1.0f;
  }
  return u > 0.0f ? u : 1.0f;
}

static float itu_unit_s(int speed) {
  if (speed == SPEED_SLOW) return 0.150f; /*  8 WPM */
  if (speed == SPEED_FAST) return 0.055f; /* 22 WPM */
  return 0.092f;                          /* 13 WPM */
}

static float itu_group_timeout_s(int speed, int standard) {
  if (standard == STD_ITU_MIL) {
    /* Strict ITU-R M.1677-1: 3-unit inter-character gap */
    return itu_unit_s(speed) * 3.0f;
  }
  if (speed == SPEED_SLOW) return 0.95f;
  if (speed == SPEED_FAST) return 0.48f;
  return 0.68f;
}

typedef struct {
  char name[16];
  int high_score;
  int coins;
  int crates;
  int total_runs;
  int pwr[4];                 /* EMP, FREEZE, ZAP, FEVER */
  uint8_t letter_mastery[26]; /* 0..100 quantized Bayesian weights */
  int mode;
  int standard;               /* STD_ARCADE / STD_ITU_MIL */
  int speed;                  /* SPEED_SLOW / MED / FAST */
  int pacer;                  /* 0 = FREE PACE, 1 = ITU WPM PACER */
  int music_on;
} profile_t;

typedef struct {
  float acc_ewma[26];
  float pace_ewma[26];
  float form_ewma[26];
  float itu_units[26];
  float weight[26];
  float priority[26];
  uint32_t samples[26];
} bayes_state_t;

static profile_t g_profiles[MAX_PROFILES];
static int g_profile_count = 0;
static int g_active_profile = 0;
static bayes_state_t g_bayes;

static profile_t *active_profile(void) {
  if (g_profile_count <= 0) {
    g_profile_count = 1;
    g_active_profile = 0;
  }
  if (g_active_profile < 0 || g_active_profile >= g_profile_count) g_active_profile = 0;
  return &g_profiles[g_active_profile];
}

static void profile_init_default(profile_t *p, const char *name) {
  memset(p, 0, sizeof(*p));
  snprintf(p->name, sizeof(p->name), "%s", (name && name[0]) ? name : "OPERATOR");
  p->coins = 100;
  p->crates = 1;
  p->pwr[PWR_EMP]    = 2;
  p->pwr[PWR_FREEZE] = 1;
  p->pwr[PWR_ZAP]    = 1;
  p->pwr[PWR_FEVER]  = 1;
  p->mode     = MODE_MORSE_TX;
  p->standard = STD_ARCADE;
  p->speed    = SPEED_MED;
  p->pacer    = 0;
  p->music_on = 1;
}

static float bayes_speed_tier_cap(int speed) {
  if (speed == SPEED_SLOW) return 0.80f;
  if (speed == SPEED_MED)  return 0.92f;
  return 1.00f;
}

static void bayes_recompute(profile_t *prof) {
  float tier_cap = bayes_speed_tier_cap(prof->speed);
  for (int i = 0; i < 26; i++) {
    float raw = 0.55f * g_bayes.acc_ewma[i] + 0.30f * g_bayes.pace_ewma[i] + 0.15f * g_bayes.form_ewma[i];
    if (raw < 0.0f) raw = 0.0f;
    if (raw > 1.0f) raw = 1.0f;
    float w = raw * tier_cap;
    g_bayes.weight[i] = w;
    g_bayes.priority[i] = (1.05f - w) * (1.0f + 0.04f * g_bayes.itu_units[i]);
    if (g_bayes.samples[i] > 0u) {
      int q = (int)(w * 100.0f + 0.5f);
      if (q < 0) q = 0;
      if (q > 100) q = 100;
      prof->letter_mastery[i] = (uint8_t)q;
    }
  }
}

static void bayes_hydrate(profile_t *prof) {
  for (int i = 0; i < 26; i++) {
    float w = (float)prof->letter_mastery[i] * 0.01f;
    g_bayes.acc_ewma[i]  = w;
    g_bayes.pace_ewma[i] = w;
    g_bayes.form_ewma[i] = w;
    g_bayes.itu_units[i] = itu_letter_units((char)('A' + i));
    g_bayes.weight[i]    = w;
    g_bayes.samples[i]   = 0u;
  }
  bayes_recompute(prof);
}

static void bayes_record_hit(profile_t *prof, char ch, float pace_acc, float form_acc) {
  if (ch < 'A' || ch > 'Z') return;
  int idx = ch - 'A';
  if (pace_acc < 0.0f) pace_acc = 0.0f; else if (pace_acc > 1.0f) pace_acc = 1.0f;
  if (form_acc < 0.0f) form_acc = 0.0f; else if (form_acc > 1.0f) form_acc = 1.0f;
  const float alpha = 0.28f;
  g_bayes.acc_ewma[idx]  = (1.0f - alpha) * g_bayes.acc_ewma[idx]  + alpha * 1.0f;
  g_bayes.pace_ewma[idx] = (1.0f - alpha) * g_bayes.pace_ewma[idx] + alpha * pace_acc;
  g_bayes.form_ewma[idx] = (1.0f - alpha) * g_bayes.form_ewma[idx] + alpha * form_acc;
  g_bayes.samples[idx]++;
  bayes_recompute(prof);
}

static void bayes_record_miss(profile_t *prof, char ch) {
  if (ch < 'A' || ch > 'Z') return;
  int idx = ch - 'A';
  const float alpha = 0.26f;
  g_bayes.acc_ewma[idx]  = (1.0f - alpha) * g_bayes.acc_ewma[idx];
  g_bayes.pace_ewma[idx] = 0.85f * g_bayes.pace_ewma[idx];
  g_bayes.samples[idx]++;
  bayes_recompute(prof);
}

static int bayes_mastered_count(const profile_t *prof) {
  int cnt = 0;
  for (int i = 0; i < 26; i++) {
    if (prof->letter_mastery[i] >= 80u) cnt++;
  }
  return cnt;
}

static int bayes_starting_level(const profile_t *prof) {
  int m = bayes_mastered_count(prof);
  if (m >= 22) return 6;
  if (m >= 17) return 5;
  if (m >= 12) return 4;
  if (m >= 8)  return 3;
  if (m >= 4)  return 2;
  return 1;
}

static char bayes_pick_weighted_letter(int pool_n, uint32_t *rng, int avoid_val) {
  if (pool_n < 1) pool_n = 1;
  if (pool_n > 26) pool_n = 26;
  float total = 0.0f;
  for (int i = 0; i < pool_n; i++) {
    int idx = k_koch_order[i] - 'A';
    float w = g_bayes.priority[idx];
    if ((int)k_koch_order[i] == avoid_val && pool_n > 1) w *= 0.20f;
    total += w;
  }
  *rng = (*rng) * 1664525u + 1013904223u;
  float r = ((float)((*rng >> 8) & 0xFFFFu) / 65536.0f) * total;
  float acc = 0.0f;
  for (int i = 0; i < pool_n; i++) {
    int idx = k_koch_order[i] - 'A';
    float w = g_bayes.priority[idx];
    if ((int)k_koch_order[i] == avoid_val && pool_n > 1) w *= 0.20f;
    acc += w;
    if (r <= acc) return k_koch_order[i];
  }
  return k_koch_order[pool_n - 1];
}

static void sanitize_callsign(char *dst, size_t n, const char *src) {
  size_t o = 0;
  for (size_t i = 0; src && src[i] && o + 1 < n; i++) {
    char c = src[i];
    if (c >= 'a' && c <= 'z') c = (char)(c - 'a' + 'A');
    if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_') {
      dst[o++] = c;
    }
  }
  if (o == 0) {
    snprintf(dst, n, "OPERATOR");
  } else {
    dst[o] = '\0';
  }
}

static void profiles_save(void) {
  FILE *f = fopen("profiles.cfg", "w");
  if (!f) return;
  fprintf(f, "ACTIVE %d\n", g_active_profile);
  for (int i = 0; i < g_profile_count; i++) {
    const profile_t *p = &g_profiles[i];
    fprintf(f, "USER %s %d %d %d %d %d %d %d %d %d %d %d %d %d",
            p->name, p->high_score, p->coins, p->crates, p->total_runs,
            p->pwr[0], p->pwr[1], p->pwr[2], p->pwr[3],
            p->mode, p->standard, p->speed, p->pacer, p->music_on);
    for (int j = 0; j < 26; j++) {
      fprintf(f, " %u", (unsigned)p->letter_mastery[j]);
    }
    fprintf(f, "\n");
  }
  fclose(f);
}

static void profiles_load(void) {
  g_profile_count = 0;
  g_active_profile = 0;
  FILE *f = fopen("profiles.cfg", "r");
  if (f) {
    char line[512];
    while (fgets(line, sizeof(line), f)) {
      if (strncmp(line, "ACTIVE ", 7) == 0) {
        g_active_profile = atoi(line + 7);
      } else if (strncmp(line, "USER ", 5) == 0 && g_profile_count < MAX_PROFILES) {
        profile_t *p = &g_profiles[g_profile_count];
        profile_init_default(p, "OPERATOR");
        char raw_name[32] = "OPERATOR";
        int consumed = 0;
        if (sscanf(line + 5, "%31s %d %d %d %d %d %d %d %d %d %d %d %d %d%n",
                   raw_name, &p->high_score, &p->coins, &p->crates, &p->total_runs,
                   &p->pwr[0], &p->pwr[1], &p->pwr[2], &p->pwr[3],
                   &p->mode, &p->standard, &p->speed, &p->pacer, &p->music_on,
                   &consumed) == 14) {
          sanitize_callsign(p->name, sizeof(p->name), raw_name);
          if (p->mode < 0 || p->mode >= MODE_COUNT) p->mode = MODE_MORSE_TX;
          if (p->standard < 0 || p->standard > 1) p->standard = STD_ARCADE;
          if (p->speed < 0 || p->speed > 2) p->speed = SPEED_MED;
          if (p->pacer < 0 || p->pacer > 1) p->pacer = 0;
          const char *cur = line + 5 + consumed;
          for (int j = 0; j < 26; j++) {
            char *endp = NULL;
            long v = strtol(cur, &endp, 10);
            if (endp == cur) break;
            if (v < 0) v = 0; else if (v > 100) v = 100;
            p->letter_mastery[j] = (uint8_t)v;
            cur = endp;
          }
          g_profile_count++;
        }
      }
    }
    fclose(f);
  }
  if (g_profile_count == 0) {
    profile_init_default(&g_profiles[0], "OPERATOR");
    g_profile_count = 1;
    g_active_profile = 0;
  }
  if (g_active_profile < 0 || g_active_profile >= g_profile_count) g_active_profile = 0;
  bayes_hydrate(active_profile());
}

static int profiles_add_user(const char *raw_name) {
  char clean[16];
  sanitize_callsign(clean, sizeof(clean), raw_name);
  for (int i = 0; i < g_profile_count; i++) {
    if (strcmp(g_profiles[i].name, clean) == 0) {
      g_active_profile = i;
      bayes_hydrate(active_profile());
      profiles_save();
      return i;
    }
  }
  if (g_profile_count >= MAX_PROFILES) return g_active_profile;
  int idx = g_profile_count++;
  profile_init_default(&g_profiles[idx], clean);
  g_active_profile = idx;
  bayes_hydrate(active_profile());
  profiles_save();
  return idx;
}

#endif /* PROFILES_BAYES_H */
