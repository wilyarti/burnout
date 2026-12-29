/* R36S Interactive Button Mapper & Live Input Tester (640x480 ARM64 / x86_64)
 * Animates every button & stick direction on an R36S console diagram, captures
 * the exact SDL2 joystick button/hat/axis/key event, and writes:
 *   1. r36s_button_map.cfg  (human-readable key=value map)
 *   2. r36s_button_map.h    (drop-in C header for your next R36S project)
 */

#include <math.h>
#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "sdl2_dyn.h"
#include "../../bits_crush/src/gfx_neon.h"

typedef enum {
  BIND_NONE = 0,
  BIND_BUTTON,
  BIND_HAT,
  BIND_AXIS_POS,
  BIND_AXIS_NEG,
  BIND_KEY,
  BIND_SKIPPED
} bind_type_t;

typedef struct {
  bind_type_t type;
  int index;   /* button id, hat id, axis id, or SDL keycode */
  int value;   /* hat mask, axis raw sample, or key scancode */
  int joy_id;
} binding_t;

typedef enum {
  SHAPE_PILL = 0,
  SHAPE_CIRCLE,
  SHAPE_DPAD_ARM,
  SHAPE_STICK_DIR,
  SHAPE_STICK_CLICK
} btn_shape_t;

typedef struct {
  const char *id;       /* e.g. "DPAD_UP" */
  const char *prompt;   /* e.g. "D-PAD UP" */
  const char *short_lbl;/* label on graphic */
  float x, y;           /* center on 640x480 canvas */
  float hw, hh;         /* half-width / half-height (or radius) */
  btn_shape_t shape;
  float dir_x, dir_y;   /* stick tilt animation vector */
  int optional_sec;     /* >0 = auto-skip countdown seconds if OS intercepts */
} target_def_t;

/* Complete 27-input R36S physical map */
static const target_def_t TARGETS[] = {
  /* D-Pad (Left Upper) */
  { "DPAD_UP",      "D-PAD UP",         "U",   162, 232, 13, 17, SHAPE_DPAD_ARM, 0, -1, 0 },
  { "DPAD_DOWN",    "D-PAD DOWN",       "D",   162, 286, 13, 17, SHAPE_DPAD_ARM, 0,  1, 0 },
  { "DPAD_LEFT",    "D-PAD LEFT",       "L",   135, 259, 17, 13, SHAPE_DPAD_ARM,-1,  0, 0 },
  { "DPAD_RIGHT",   "D-PAD RIGHT",      "R",   189, 259, 17, 13, SHAPE_DPAD_ARM, 1,  0, 0 },

  /* Face Buttons (Right Upper - Nintendo/R36S layout: X top, Y left, A right, B bottom) */
  { "BTN_A",        "A BUTTON (RIGHT)", "A",   512, 259, 16, 16, SHAPE_CIRCLE,   0,  0, 0 },
  { "BTN_B",        "B BUTTON (DOWN)",  "B",   478, 291, 16, 16, SHAPE_CIRCLE,   0,  0, 0 },
  { "BTN_X",        "X BUTTON (TOP)",   "X",   478, 227, 16, 16, SHAPE_CIRCLE,   0,  0, 0 },
  { "BTN_Y",        "Y BUTTON (LEFT)",  "Y",   444, 259, 16, 16, SHAPE_CIRCLE,   0,  0, 0 },

  /* Top Shoulders / Triggers */
  { "BTN_L1",       "L1 SHOULDER",      "L1",  205,  88, 34, 13, SHAPE_PILL,     0,  0, 0 },
  { "BTN_L2",       "L2 TRIGGER",       "L2",  126,  88, 34, 13, SHAPE_PILL,     0,  0, 0 },
  { "BTN_R1",       "R1 SHOULDER",      "R1",  435,  88, 34, 13, SHAPE_PILL,     0,  0, 0 },
  { "BTN_R2",       "R2 TRIGGER",       "R2",  514,  88, 34, 13, SHAPE_PILL,     0,  0, 0 },

  /* Center System Buttons */
  { "BTN_SELECT",   "SELECT BUTTON",    "SEL", 268, 286, 26, 11, SHAPE_PILL,     0,  0, 0 },
  { "BTN_START",    "START BUTTON",     "STR", 372, 286, 26, 11, SHAPE_PILL,     0,  0, 0 },
  { "BTN_FN",       "FN BUTTON (MID)",  "FN",  320, 262, 20, 11, SHAPE_PILL,     0,  0, 6 },

  /* Left Analog Stick */
  { "LSTICK_UP",    "LEFT STICK UP",    "LU",  236, 366, 34, 34, SHAPE_STICK_DIR,   0, -1, 0 },
  { "LSTICK_DOWN",  "LEFT STICK DOWN",  "LD",  236, 366, 34, 34, SHAPE_STICK_DIR,   0,  1, 0 },
  { "LSTICK_LEFT",  "LEFT STICK LEFT",  "LL",  236, 366, 34, 34, SHAPE_STICK_DIR,  -1,  0, 0 },
  { "LSTICK_RIGHT", "LEFT STICK RIGHT", "LR",  236, 366, 34, 34, SHAPE_STICK_DIR,   1,  0, 0 },
  { "BTN_L3",       "L3 (CLICK L-STK)", "L3",  236, 366, 34, 34, SHAPE_STICK_CLICK, 0,  0, 6 },

  /* Right Analog Stick */
  { "RSTICK_UP",    "RIGHT STICK UP",   "RU",  404, 366, 34, 34, SHAPE_STICK_DIR,   0, -1, 0 },
  { "RSTICK_DOWN",  "RIGHT STICK DOWN", "RD",  404, 366, 34, 34, SHAPE_STICK_DIR,   0,  1, 0 },
  { "RSTICK_LEFT",  "RIGHT STICK LEFT", "RL",  404, 366, 34, 34, SHAPE_STICK_DIR,  -1,  0, 0 },
  { "RSTICK_RIGHT", "RIGHT STICK RIGHT","RR",  404, 366, 34, 34, SHAPE_STICK_DIR,   1,  0, 0 },
  { "BTN_R3",       "R3 (CLICK R-STK)", "R3",  404, 366, 34, 34, SHAPE_STICK_CLICK, 0,  0, 6 },

  /* Side Volume Buttons (Optional: auto-skip if OS intercepts) */
  { "BTN_VOL_UP",   "VOLUME + (OPT)",   "V+",   76, 178, 18, 15, SHAPE_PILL,     0,  0, 5 },
  { "BTN_VOL_DOWN", "VOLUME - (OPT)",   "V-",   76, 214, 18, 15, SHAPE_PILL,     0,  0, 5 },
};

#define NUM_TARGETS ((int)(sizeof(TARGETS) / sizeof(TARGETS[0])))

/* Tuned for R36S / RK3326 analog sticks (right stick clones often peak at ~11000-16000) */
#define AXIS_TRIGGER_DELTA 9500
#define AXIS_RELEASE_DELTA 4500

static binding_t g_binds[NUM_TARGETS];
static int g_live_active[NUM_TARGETS];

static SDL_Joystick *g_joys[4];
static int g_num_joys = 0;
static int16_t g_axis_rest[4][16];
static int16_t g_axis_cur[4][16];
static int g_axis_latched[4][16];

static char g_joy_name[128] = "NONE";
static int g_joy_btns = 0, g_joy_axes = 0, g_joy_hats = 0;
static char g_last_raw[96] = "WAITING FOR INPUT...";
static char g_axes_str[96] = "";

static void open_joysticks(void) {
  int n = S.NumJoysticks();
  if (n > 4) n = 4;
  for (int i = g_num_joys; i < n; i++) {
    SDL_Joystick *j = S.JoystickOpen(i);
    if (!j) continue;
    g_joys[g_num_joys] = j;
    const char *nm = S.JoystickName(j);
    int nb = S.JoystickNumButtons(j);
    int na = S.JoystickNumAxes(j);
    int nh = S.JoystickNumHats(j);
    printf("Opened joystick[%d]: '%s' buttons=%d axes=%d hats=%d\n",
           g_num_joys, nm ? nm : "UNKNOWN", nb, na, nh);
    fflush(stdout);
    if (g_num_joys == 0) {
      snprintf(g_joy_name, sizeof(g_joy_name), "%s", nm ? nm : "UNKNOWN");
      g_joy_btns = nb;
      g_joy_axes = na;
      g_joy_hats = nh;
    }
    if (na > 16) na = 16;
    for (int a = 0; a < na; a++) {
      int16_t v = S.JoystickGetAxis(j, a);
      g_axis_rest[g_num_joys][a] = v;
      g_axis_cur[g_num_joys][a] = v;
      g_axis_latched[g_num_joys][a] = 0;
    }
    g_num_joys++;
  }
}

static void recalibrate_rest_axes(void) {
  for (int s = 0; s < g_num_joys; s++) {
    if (!g_joys[s]) continue;
    int na = S.JoystickNumAxes(g_joys[s]);
    if (na > 16) na = 16;
    for (int a = 0; a < na; a++) {
      int16_t v = S.JoystickGetAxis(g_joys[s], a);
      g_axis_rest[s][a] = v;
      g_axis_cur[s][a] = v;
      g_axis_latched[s][a] = 0;
    }
  }
}

static int find_joy_slot(int32_t instance_id) {
  for (int i = 0; i < g_num_joys; i++) {
    if (g_joys[i] && S.JoystickInstanceID(g_joys[i]) == instance_id) return i;
  }
  return 0;
}

static void format_binding(const binding_t *b, char *buf, size_t sz) {
  switch (b->type) {
    case BIND_BUTTON:   snprintf(buf, sz, "button:%d", b->index); break;
    case BIND_HAT:      snprintf(buf, sz, "hat:%d:%d", b->index, b->value); break;
    case BIND_AXIS_POS: snprintf(buf, sz, "axis:%d:+", b->index); break;
    case BIND_AXIS_NEG: snprintf(buf, sz, "axis:%d:-", b->index); break;
    case BIND_KEY:      snprintf(buf, sz, "key:%d", b->index); break;
    case BIND_SKIPPED:  snprintf(buf, sz, "skipped"); break;
    default:            snprintf(buf, sz, "unmapped"); break;
  }
}

static void save_button_maps(void) {
  /* 1. Write human/parser-friendly r36s_button_map.cfg */
  FILE *f = fopen("r36s_button_map.cfg", "w");
  if (f) {
    fprintf(f, "# R36S Hardware Button Map (auto-generated by btn_mapper)\n");
    fprintf(f, "DEVICE_NAME=%s\n", g_joy_name);
    fprintf(f, "NUM_BUTTONS=%d\n", g_joy_btns);
    fprintf(f, "NUM_AXES=%d\n", g_joy_axes);
    fprintf(f, "NUM_HATS=%d\n\n", g_joy_hats);
    for (int i = 0; i < NUM_TARGETS; i++) {
      char val[48];
      format_binding(&g_binds[i], val, sizeof(val));
      fprintf(f, "%-14s = %s\n", TARGETS[i].id, val);
    }
    fclose(f);
  }

  /* 2. Write drop-in C header r36s_button_map.h */
  FILE *h = fopen("r36s_button_map.h", "w");
  if (h) {
    fprintf(h, "/* Auto-generated R36S SDL2 Button Map Header */\n");
    fprintf(h, "#ifndef R36S_BUTTON_MAP_H\n#define R36S_BUTTON_MAP_H\n\n");
    fprintf(h, "/* Device: %s (buttons=%d axes=%d hats=%d) */\n\n",
            g_joy_name, g_joy_btns, g_joy_axes, g_joy_hats);
    for (int i = 0; i < NUM_TARGETS; i++) {
      const binding_t *b = &g_binds[i];
      if (b->type == BIND_BUTTON) {
        fprintf(h, "#define R36S_%-13s_TYPE  1 /* SDL_JOYBUTTONDOWN */\n", TARGETS[i].id);
        fprintf(h, "#define R36S_%-13s_ID    %d\n", TARGETS[i].id, b->index);
      } else if (b->type == BIND_HAT) {
        fprintf(h, "#define R36S_%-13s_TYPE  2 /* SDL_JOYHATMOTION */\n", TARGETS[i].id);
        fprintf(h, "#define R36S_%-13s_ID    %d\n", TARGETS[i].id, b->index);
        fprintf(h, "#define R36S_%-13s_MASK  %d\n", TARGETS[i].id, b->value);
      } else if (b->type == BIND_AXIS_POS || b->type == BIND_AXIS_NEG) {
        fprintf(h, "#define R36S_%-13s_TYPE  3 /* SDL_JOYAXISMOTION */\n", TARGETS[i].id);
        fprintf(h, "#define R36S_%-13s_ID    %d\n", TARGETS[i].id, b->index);
        fprintf(h, "#define R36S_%-13s_SIGN  %d\n", TARGETS[i].id, b->type == BIND_AXIS_POS ? 1 : -1);
      } else if (b->type == BIND_KEY) {
        fprintf(h, "#define R36S_%-13s_TYPE  4 /* SDL_KEYDOWN */\n", TARGETS[i].id);
        fprintf(h, "#define R36S_%-13s_KEY   %d\n", TARGETS[i].id, b->index);
      } else {
        fprintf(h, "/* R36S_%s: skipped/unmapped */\n", TARGETS[i].id);
      }
    }
    fprintf(h, "\n#endif /* R36S_BUTTON_MAP_H */\n");
    fclose(h);
  }
}

static void draw_circle_filled(float cx, float cy, float rad,
                               uint8_t br, uint8_t bg, uint8_t bb,
                               uint8_t ir, uint8_t ig, uint8_t ib,
                               float glow) {
  int x0 = (int)floorf(cx - rad - glow - 2);
  int x1 = (int)ceilf(cx + rad + glow + 2);
  int y0 = (int)floorf(cy - rad - glow - 2);
  int y1 = (int)ceilf(cy + rad + glow + 2);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > FB_W) x1 = FB_W;
  if (y1 > FB_H) y1 = FB_H;
  for (int py = y0; py < y1; py++) {
    float dy = (float)py + 0.5f - cy;
    for (int px = x0; px < x1; px++) {
      float dx = (float)px + 0.5f - cx;
      float d = sqrtf(dx * dx + dy * dy) - rad;
      if (d > glow) continue;
      if (d > 0.5f) {
        float t = 1.0f - (d - 0.5f) / glow;
        add_px(px, py, br, bg, bb, (uint8_t)(t * t * 180.0f));
      } else if (d > -2.2f) {
        blend_px(px, py, br, bg, bb, 255);
      } else {
        blend_px(px, py, ir, ig, ib, 235);
      }
    }
  }
}

static void clear_bg(float time_s) {
  for (int y = 0; y < FB_H; y++) {
    uint8_t r = (uint8_t)(10 + (y * 8) / FB_H);
    uint8_t g = (uint8_t)(16 + (y * 12) / FB_H);
    uint8_t b = (uint8_t)(30 + (y * 20) / FB_H);
    uint32_t c = rgba(r, g, b, 255);
    uint32_t *row = &g_fb[y * FB_W];
    for (int x = 0; x < FB_W; x++) row[x] = c;
  }
  int scroll = ((int)(time_s * 14.0f)) % 32;
  for (int x = scroll; x < FB_W; x += 32) {
    for (int y = 0; y < FB_H; y += 2) blend_px(x, y, 40, 80, 120, 26);
  }
  for (int y = scroll; y < FB_H; y += 32) {
    for (int x = 0; x < FB_W; x += 2) blend_px(x, y, 40, 80, 120, 26);
  }
}

static void draw_stick_widget(float cx, float cy, int start_idx, int cur_idx, int done_mode, float time_s) {
  draw_circle_filled(cx, cy, 34.0f, 70, 95, 130, 14, 22, 36, 4.0f);

  float tilt_x = 0.0f, tilt_y = 0.0f;
  int active_any = 0;
  int mapped_all = 1;
  int pulse_click = 0;

  for (int k = 0; k < 5; k++) {
    int idx = start_idx + k;
    if (g_binds[idx].type == BIND_NONE) mapped_all = 0;
    if (!done_mode && idx == cur_idx) {
      active_any = 1;
      float p = 0.5f + 0.5f * sinf(time_s * 7.5f);
      if (TARGETS[idx].shape == SHAPE_STICK_DIR) {
        tilt_x = TARGETS[idx].dir_x * (12.0f + p * 7.0f);
        tilt_y = TARGETS[idx].dir_y * (12.0f + p * 7.0f);
      } else {
        pulse_click = 1;
      }
    } else if (done_mode && g_live_active[idx]) {
      active_any = 1;
      if (TARGETS[idx].shape == SHAPE_STICK_DIR) {
        tilt_x += TARGETS[idx].dir_x * 16.0f;
        tilt_y += TARGETS[idx].dir_y * 16.0f;
      } else {
        pulse_click = 1;
      }
    }
  }

  if (active_any) {
    float wave = fmodf(time_s * 1.6f, 1.0f);
    draw_neon_ring(cx + tilt_x, cy + tilt_y, 16.0f + wave * 28.0f, 2.2f, 250, 204, 21, 1.0f - wave);
  }

  uint8_t br = active_any ? 250 : (mapped_all ? 52 : 120);
  uint8_t bg = active_any ? 204 : (mapped_all ? 211 : 140);
  uint8_t bb = active_any ? 21  : (mapped_all ? 153 : 170);
  uint8_t ir = active_any ? 120 : (mapped_all ? 16 : 30);
  uint8_t ig = active_any ? 90  : (mapped_all ? 70 : 42);
  uint8_t ib = active_any ? 12  : (mapped_all ? 54 : 62);
  float cap_r = pulse_click ? (17.0f + sinf(time_s * 12.0f) * 3.0f) : 18.0f;
  draw_circle_filled(cx + tilt_x, cy + tilt_y, cap_r, br, bg, bb, ir, ig, ib, active_any ? 12.0f : 3.0f);

  const char *lbl = (start_idx < 20) ? "L-STK" : "R-STK";
  draw_text_centered((int)cx, (int)cy + 40, lbl, 1, 160, 185, 215, 220);
}

static void render_frame(int cur_idx, int done_mode, float time_s, float skip_rem) {
  clear_bg(time_s);

  /* Top Header Banner */
  draw_neon_card(320, 34, 304, 24, 10, 56, 189, 248, 12, 24, 46, 8.0f, 0.25f);
  if (!done_mode) {
    char hdr[96];
    snprintf(hdr, sizeof(hdr), "R36S MAPPER  (%d/%d)  PRESS: %s", cur_idx + 1, NUM_TARGETS, TARGETS[cur_idx].prompt);
    draw_text_centered(320, 26, hdr, 2, 250, 232, 120, 255);
  } else {
    draw_text_centered(320, 26, "SAVED! LIVE TESTER (START+SEL TO EXIT)", 2, 74, 222, 128, 255);
  }

  /* Console Shell Silhouette */
  draw_neon_card(320, 262, 222, 158, 26, 71, 85, 105, 22, 30, 48, 10.0f, 0.16f);

  /* Inner Console Screen Graphic (shows status + live axis readout) */
  draw_neon_card(320, 168, 140, 52, 8, 56, 189, 248, 8, 15, 28, 6.0f, 0.22f);
  if (!done_mode) {
    draw_text_centered(320, 128, TARGETS[cur_idx].id, 2, 56, 189, 248, 255);
    if (TARGETS[cur_idx].optional_sec > 0 && skip_rem > 0.0f) {
      char sk[48];
      snprintf(sk, sizeof(sk), "OPTIONAL: AUTO-SKIP IN %dS", (int)ceilf(skip_rem));
      draw_text_centered(320, 154, sk, 1, 251, 146, 60, 255);
    } else if (TARGETS[cur_idx].shape == SHAPE_STICK_DIR) {
      draw_text_centered(320, 154, "PUSH STICK FULLY (HOLD SEL=SKIP)", 1, 250, 204, 21, 240);
    } else {
      draw_text_centered(320, 154, "PRESS HIGHLIGHTED CONTROL", 1, 226, 232, 240, 235);
    }
    /* Live raw axis numbers so you can see every stick channel in real time */
    if (g_axes_str[0]) {
      draw_text_centered(320, 170, g_axes_str, 1, 125, 211, 252, 220);
    }
    /* Progress bar inside screen */
    int bw = 228;
    int bx = 320 - bw / 2;
    draw_rect_alpha(bx, 192, bw, 10, 30, 41, 59, 255);
    int fill = (bw * cur_idx) / NUM_TARGETS;
    draw_rect_alpha(bx, 192, fill, 10, 52, 211, 153, 255);
  } else {
    draw_text_centered(320, 134, "MAP SAVED TO DISK!", 2, 74, 222, 128, 255);
    draw_text_centered(320, 160, "R36S_BUTTON_MAP.CFG + .H", 1, 226, 232, 240, 255);
    if (g_axes_str[0]) {
      draw_text_centered(320, 180, g_axes_str, 1, 125, 211, 252, 220);
    }
  }

  /* D-Pad center hub */
  draw_rect_alpha(149, 246, 26, 26, 30, 41, 59, 255);

  /* Draw all non-stick buttons */
  for (int i = 0; i < NUM_TARGETS; i++) {
    const target_def_t *t = &TARGETS[i];
    if (t->shape == SHAPE_STICK_DIR || t->shape == SHAPE_STICK_CLICK) continue;

    int is_cur = (!done_mode && i == cur_idx);
    int is_live = (done_mode && g_live_active[i]);
    int is_mapped = (g_binds[i].type != BIND_NONE && g_binds[i].type != BIND_SKIPPED);
    int is_skip = (g_binds[i].type == BIND_SKIPPED);

    uint8_t br = 100, bg = 116, bb = 139;
    uint8_t ir = 26, ig = 36, ib = 54;
    float glow = 3.0f;

    if (is_cur || is_live) {
      float p = 0.5f + 0.5f * sinf(time_s * 8.0f);
      br = 250; bg = (uint8_t)(180 + p * 70); bb = 21;
      ir = 120; ig = 85; ib = 14;
      glow = 12.0f + p * 6.0f;
      float wave = fmodf(time_s * 1.6f, 1.0f);
      draw_neon_ring(t->x, t->y, fmaxf(t->hw, t->hh) + wave * 24.0f, 2.2f, 250, 204, 21, 1.0f - wave);
    } else if (is_mapped) {
      br = 52; bg = 211; bb = 153;
      ir = 14; ig = 62; ib = 48;
      glow = 5.0f;
    } else if (is_skip) {
      br = 71; bg = 85; bb = 105;
      ir = 18; ig = 24; ib = 34;
    }

    if (t->shape == SHAPE_CIRCLE) {
      draw_circle_filled(t->x, t->y, t->hw, br, bg, bb, ir, ig, ib, glow);
    } else {
      draw_neon_card(t->x, t->y, t->hw, t->hh, 6.0f, br, bg, bb, ir, ig, ib, glow, is_cur ? 0.55f : 0.2f);
    }
    draw_text_centered((int)t->x, (int)t->y - 4, t->short_lbl, 1, 248, 250, 252, 255);
  }

  /* Draw Left & Right Analog Stick Widgets */
  draw_stick_widget(236, 366, 15, cur_idx, done_mode, time_s);
  draw_stick_widget(404, 366, 20, cur_idx, done_mode, time_s);

  /* Bottom Raw Event & Device Telemetry Bar */
  draw_neon_card(320, 452, 304, 20, 8, 71, 85, 105, 10, 18, 34, 4.0f, 0.15f);
  char info[192];
  snprintf(info, sizeof(info), "JOY: %.22s (%dB %dA %dH) | %.46s", g_joy_name, g_joy_btns, g_joy_axes, g_joy_hats, g_last_raw);
  draw_text_centered(320, 448, info, 1, 148, 163, 184, 255);
}

static void update_live_tester(const SDL_Event *ev) {
  for (int i = 0; i < NUM_TARGETS; i++) {
    const binding_t *b = &g_binds[i];
    if (b->type == BIND_BUTTON && (ev->type == SDL_JOYBUTTONDOWN || ev->type == SDL_JOYBUTTONUP)) {
      if (ev->jbutton.button == b->index) g_live_active[i] = (ev->type == SDL_JOYBUTTONDOWN);
    } else if (b->type == BIND_HAT && ev->type == SDL_JOYHATMOTION) {
      if (ev->jhat.hat == b->index) g_live_active[i] = ((ev->jhat.value & b->value) != 0);
    } else if ((b->type == BIND_AXIS_POS || b->type == BIND_AXIS_NEG) && ev->type == SDL_JOYAXISMOTION) {
      if (ev->jaxis.axis == b->index) {
        int slot = find_joy_slot(ev->jaxis.which);
        int delta = (int)ev->jaxis.value - (int)g_axis_rest[slot][b->index];
        g_live_active[i] = (b->type == BIND_AXIS_POS) ? (delta > AXIS_TRIGGER_DELTA) : (delta < -AXIS_TRIGGER_DELTA);
      }
    } else if (b->type == BIND_KEY && (ev->type == SDL_KEYDOWN || ev->type == SDL_KEYUP)) {
      if (ev->key.keysym.sym == b->index) g_live_active[i] = (ev->type == SDL_KEYDOWN);
    }
  }
}

static void commit_binding(int *cur_idx, int *done_mode, uint32_t now, uint32_t *step_start_ms,
                           uint32_t *lockout_until_ms, const binding_t *cap) {
  g_binds[*cur_idx] = *cap;
  char val[48];
  format_binding(cap, val, sizeof(val));
  printf("Mapped %-14s -> %s (raw=%d)\n", TARGETS[*cur_idx].id, val, cap->value);
  fflush(stdout);
  (*cur_idx)++;
  *step_start_ms = now;
  *lockout_until_ms = now + 280;
  save_button_maps();
  if (*cur_idx >= NUM_TARGETS) {
    *done_mode = 1;
    printf("Saved complete R36S button map to r36s_button_map.cfg and r36s_button_map.h\n");
    fflush(stdout);
  }
}

int main(void) {
  if (!sdl2_load()) return 1;
  S.SetHint("SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", "1");
  if (S.Init(SDL_INIT_VIDEO | SDL_INIT_JOYSTICK) != 0) {
    fprintf(stderr, "SDL_Init failed: %s\n", S.GetError());
    return 1;
  }

  SDL_Window *win = S.CreateWindow("R36S Button Mapper", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED,
                                   FB_W, FB_H, SDL_WINDOW_SHOWN);
  if (!win) {
    fprintf(stderr, "CreateWindow failed: %s\n", S.GetError());
    S.Quit();
    return 1;
  }
  S.ShowCursor(0);

  SDL_Renderer *ren = S.CreateRenderer(win, -1, SDL_RENDERER_ACCELERATED | SDL_RENDERER_PRESENTVSYNC);
  if (!ren) ren = S.CreateRenderer(win, -1, 0);
  S.RenderSetLogicalSize(ren, FB_W, FB_H);
  SDL_Texture *tex = S.CreateTexture(ren, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_STREAMING, FB_W, FB_H);

  open_joysticks();
  /* Pump initial SDL events for 80ms so evdev populates resting axis baselines */
  {
    uint32_t t0 = S.GetTicks();
    SDL_Event tmp;
    while (S.GetTicks() - t0 < 80) {
      while (S.PollEvent(&tmp)) {
        if (tmp.type == SDL_JOYDEVICEADDED) open_joysticks();
      }
      S.Delay(10);
    }
    recalibrate_rest_axes();
  }

  int cur_idx = 0;
  int done_mode = 0;
  int running = 1;
  uint32_t start_ms = S.GetTicks();
  uint32_t step_start_ms = start_ms;
  uint32_t lockout_until_ms = start_ms + 300;
  uint32_t exit_hold_start = 0;
  int sel_held = 0;
  uint32_t sel_hold_start = 0;

  while (running) {
    uint32_t now = S.GetTicks();
    float time_s = (float)(now - start_ms) / 1000.0f;
    float skip_rem = 0.0f;

    if (!done_mode && TARGETS[cur_idx].optional_sec > 0) {
      float elapsed = (float)(now - step_start_ms) / 1000.0f;
      skip_rem = (float)TARGETS[cur_idx].optional_sec - elapsed;
      if (skip_rem <= 0.0f) {
        binding_t sk = { BIND_SKIPPED, 0, 0, 0 };
        snprintf(g_last_raw, sizeof(g_last_raw), "AUTO-SKIPPED %s", TARGETS[cur_idx].id);
        commit_binding(&cur_idx, &done_mode, now, &step_start_ms, &lockout_until_ms, &sk);
      }
    }

    SDL_Event ev;
    while (S.PollEvent(&ev)) {
      if (ev.type == SDL_QUIT) {
        running = 0;
        break;
      }
      if (ev.type == SDL_JOYDEVICEADDED) {
        open_joysticks();
        continue;
      }

      /* Track SELECT hold (once BTN_SELECT is mapped at index 12) for manual skip on stick steps */
      if (g_binds[12].type == BIND_BUTTON && (ev.type == SDL_JOYBUTTONDOWN || ev.type == SDL_JOYBUTTONUP)) {
        if (ev.jbutton.button == g_binds[12].index) {
          sel_held = (ev.type == SDL_JOYBUTTONDOWN);
          sel_hold_start = sel_held ? now : 0;
        }
      }

      /* Always update raw telemetry string */
      if (ev.type == SDL_JOYBUTTONDOWN) {
        snprintf(g_last_raw, sizeof(g_last_raw), "BTN %d DOWN", ev.jbutton.button);
      } else if (ev.type == SDL_JOYHATMOTION && ev.jhat.value != 0) {
        snprintf(g_last_raw, sizeof(g_last_raw), "HAT %d VAL %d", ev.jhat.hat, ev.jhat.value);
      } else if (ev.type == SDL_JOYAXISMOTION) {
        int slot = find_joy_slot(ev.jaxis.which);
        if (ev.jaxis.axis < 16) {
          g_axis_cur[slot][ev.jaxis.axis] = ev.jaxis.value;
          int delta = (int)ev.jaxis.value - (int)g_axis_rest[slot][ev.jaxis.axis];
          if (abs(delta) < AXIS_RELEASE_DELTA) g_axis_latched[slot][ev.jaxis.axis] = 0;
          if (abs(delta) > AXIS_TRIGGER_DELTA) {
            snprintf(g_last_raw, sizeof(g_last_raw), "AXIS %d %s (%d)", ev.jaxis.axis, delta > 0 ? "+" : "-", ev.jaxis.value);
          }
        }
      } else if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
        snprintf(g_last_raw, sizeof(g_last_raw), "KEY %d", ev.key.keysym.sym);
      }

      if (done_mode) {
        update_live_tester(&ev);
        if (ev.type == SDL_KEYDOWN && ev.key.keysym.sym == SDLK_ESCAPE) running = 0;
        continue;
      }

      /* Ignore events during post-capture debounce lockout */
      if (now < lockout_until_ms) continue;

      /* On stick-direction steps, ignore accidental button presses (let HOLD SELECT skip) */
      int want_stick_dir = (TARGETS[cur_idx].shape == SHAPE_STICK_DIR);

      binding_t cap = { BIND_NONE, 0, 0, 0 };
      if (ev.type == SDL_JOYBUTTONDOWN && !want_stick_dir) {
        cap.type = BIND_BUTTON;
        cap.index = ev.jbutton.button;
        cap.joy_id = ev.jbutton.which;
      } else if (ev.type == SDL_JOYHATMOTION && ev.jhat.value != 0 && !want_stick_dir) {
        int mask = ev.jhat.value;
        if (mask & SDL_HAT_UP) mask = SDL_HAT_UP;
        else if (mask & SDL_HAT_DOWN) mask = SDL_HAT_DOWN;
        else if (mask & SDL_HAT_LEFT) mask = SDL_HAT_LEFT;
        else if (mask & SDL_HAT_RIGHT) mask = SDL_HAT_RIGHT;
        cap.type = BIND_HAT;
        cap.index = ev.jhat.hat;
        cap.value = mask;
        cap.joy_id = ev.jhat.which;
      } else if (ev.type == SDL_JOYAXISMOTION && ev.jaxis.axis < 16) {
        int slot = find_joy_slot(ev.jaxis.which);
        int delta = (int)ev.jaxis.value - (int)g_axis_rest[slot][ev.jaxis.axis];
        if (!g_axis_latched[slot][ev.jaxis.axis] && abs(delta) > AXIS_TRIGGER_DELTA) {
          g_axis_latched[slot][ev.jaxis.axis] = 1;
          cap.type = (delta > 0) ? BIND_AXIS_POS : BIND_AXIS_NEG;
          cap.index = ev.jaxis.axis;
          cap.value = ev.jaxis.value;
          cap.joy_id = ev.jaxis.which;
        }
      } else if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
        if (ev.key.keysym.sym == SDLK_ESCAPE) {
          cap.type = BIND_SKIPPED;
        } else {
          cap.type = BIND_KEY;
          cap.index = ev.key.keysym.sym;
          cap.value = (int)ev.key.keysym.scancode;
        }
      }

      if (cap.type != BIND_NONE) {
        commit_binding(&cur_idx, &done_mode, now, &step_start_ms, &lockout_until_ms, &cap);
      }
    }

    /* Direct per-frame axis polling (catches R36S right-stick axes even if SDL misses a motion event) */
    g_axes_str[0] = '\0';
    for (int s = 0; s < g_num_joys; s++) {
      if (!g_joys[s]) continue;
      int na = S.JoystickNumAxes(g_joys[s]);
      if (na > 16) na = 16;
      if (s == 0 && na > 0) {
        int show = na > 6 ? 6 : na;
        size_t pos = 0;
        for (int a = 0; a < show; a++) {
          int16_t v = S.JoystickGetAxis(g_joys[s], a);
          pos += (size_t)snprintf(g_axes_str + pos, sizeof(g_axes_str) - pos, "A%d:%d ", a, v / 1000);
          if (pos >= sizeof(g_axes_str) - 1) break;
        }
      }
      for (int a = 0; a < na; a++) {
        int16_t v = S.JoystickGetAxis(g_joys[s], a);
        g_axis_cur[s][a] = v;
        int delta = (int)v - (int)g_axis_rest[s][a];
        if (abs(delta) < AXIS_RELEASE_DELTA) {
          g_axis_latched[s][a] = 0;
        } else if (!done_mode && now >= lockout_until_ms && !g_axis_latched[s][a] && abs(delta) > AXIS_TRIGGER_DELTA) {
          g_axis_latched[s][a] = 1;
          snprintf(g_last_raw, sizeof(g_last_raw), "POLL AXIS %d %s (%d)", a, delta > 0 ? "+" : "-", v);
          binding_t cap = { (delta > 0) ? BIND_AXIS_POS : BIND_AXIS_NEG, a, v, S.JoystickInstanceID(g_joys[s]) };
          commit_binding(&cur_idx, &done_mode, now, &step_start_ms, &lockout_until_ms, &cap);
          break;
        }
      }
    }

    /* Hold SELECT for 1.2s during mapping to skip an unresponsive stick/button */
    if (!done_mode && cur_idx > 12 && sel_held && sel_hold_start > 0 && (now - sel_hold_start) > 1200) {
      sel_hold_start = now + 10000;
      binding_t sk = { BIND_SKIPPED, 0, 0, 0 };
      snprintf(g_last_raw, sizeof(g_last_raw), "MANUAL SKIP %s", TARGETS[cur_idx].id);
      commit_binding(&cur_idx, &done_mode, now, &step_start_ms, &lockout_until_ms, &sk);
    }

    /* In live tester mode, hold SELECT + START for 0.6s to cleanly exit back to ArkOS */
    if (done_mode) {
      if (g_live_active[12] && g_live_active[13]) {
        if (exit_hold_start == 0) exit_hold_start = now;
        else if (now - exit_hold_start > 600) running = 0;
      } else {
        exit_hold_start = 0;
      }
    }

    render_frame(cur_idx, done_mode, time_s, skip_rem);
    S.UpdateTexture(tex, NULL, g_fb, FB_W * (int)sizeof(uint32_t));
    S.SetRenderDrawColor(ren, 0, 0, 0, 255);
    S.RenderClear(ren);
    S.RenderCopy(ren, tex, NULL, NULL);
    S.RenderPresent(ren);
    S.Delay(16);
  }

  save_button_maps();
  S.DestroyTexture(tex);
  S.DestroyRenderer(ren);
  S.DestroyWindow(win);
  S.Quit();
  return 0;
}
