/* BURNOUT: BITS CRUSH — Linux Native Desktop Port (C11 + raylib 5.5)
 * Bare-metal zero-latency Morse CW keyer, Quick Fox 12-tier 1936 Koch / 1943 TM 11-459 drills,
 * Live Rolling RF Oscilloscope + Capture Frames, Morse Code Card Pro PCB (DIT-left / DAH-right),
 * Binary, Morse TX/RX, and Bit Shift modes — directly powered by core/bits_crush.c.
 *
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include "bits_crush.h"
#include "cw_audio.h"
#include "raylib.h"

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>

static bc_machine_t g_m;
static float        g_scroll_x = 0.0f;
static int          g_scroll_init = 0;

static const char *const k_mode_names[5] = {
  "BINARY", "MORSE TX", "BIT SHIFT", "MORSE RX", "QUICK FOX"
};
static const char *const k_speed_names[3] = {
  "SLOW 8WPM", "MED 13WPM", "FAST 22WPM"
};
static const char *const k_keyer_names[4] = {
  "AUTO", "KEY", "PAD", "CARD"
};
static const char *const k_drill_titles[12] = {
  "1943 E/T WARMUP", "2-CODE WORDS", "TM 11-459 BASICS", "1936 KOCH SET",
  "RADIO DISPATCH", "1943 FIELD CQ", "SHORT SENTENCE", "HARD LETTERS",
  "QUICK FOX PANGRAM", "PANGRAM II", "PANGRAM III", "PANGRAM IV"
};

/* Standard CW dichotomic binary tree (DIT left / DAH right, 320x194 coordinate space) */
typedef struct {
  const char *code;
  const char *parent;
  char        ch;
  float       x, y, lx, ly;
  uint8_t     dah;
} pcb_node_t;

static const pcb_node_t k_pcb_nodes[26] = {
  /* Left branch (DIT = Circles) */
  { ".",    "",    'E', 132, 34,  132, 21,  0 },
  { "..",   ".",   'I', 96,  34,  96,  21,  0 },
  { "...",  "..",  'S', 60,  34,  60,  21,  0 },
  { "....", "...", 'H', 26,  34,  26,  21,  0 },
  { "...-", "...", 'V', 60,  68,  44,  71,  1 },
  { "..-",  "..",  'U', 96,  68,  113, 71,  1 },
  { "..-.", "..-", 'F', 96,  98,  82,  101, 0 },
  { ".-",   ".",   'A', 132, 120, 149, 123, 1 },
  { ".-.",  ".-",  'R', 96,  120, 96,  135, 0 },
  { ".-..", ".-.", 'L', 60,  120, 46,  123, 0 },
  { ".--",  ".-",  'W', 132, 156, 149, 159, 1 },
  { ".--.", ".--", 'P', 96,  156, 82,  159, 0 },
  { ".---", ".--", 'J', 132, 180, 115, 183, 1 },
  /* Right branch (DAH = Rectangles) */
  { "-",    "",    'T', 188, 34,  188, 21,  1 },
  { "--",   "-",   'M', 228, 34,  228, 21,  1 },
  { "---",  "--",  'O', 270, 34,  270, 21,  1 },
  { "--.",  "--",  'G', 228, 66,  214, 69,  0 },
  { "--.-", "--.", 'Q', 270, 66,  270, 81,  1 },
  { "--..", "--.", 'Z', 228, 94,  214, 97,  0 },
  { "-.",   "-",   'N', 188, 114, 174, 117, 0 },
  { "-.-",  "-.",  'K', 228, 114, 243, 105, 1 },
  { "-.--", "-.-", 'Y', 270, 114, 270, 103, 1 },
  { "-.-.", "-.-", 'C', 228, 142, 214, 145, 0 },
  { "-..",  "-.",  'D', 188, 156, 174, 159, 0 },
  { "-..-", "-..", 'X', 228, 156, 247, 159, 1 },
  { "-...", "-..", 'B', 188, 180, 205, 183, 0 },
};

static Color rgba_u32(uint32_t c, uint8_t alpha_override) {
  Color out;
  out.r = (unsigned char)((c >> 24) & 0xFFu);
  out.g = (unsigned char)((c >> 16) & 0xFFu);
  out.b = (unsigned char)((c >>  8) & 0xFFu);
  out.a = alpha_override ? alpha_override : (unsigned char)(c & 0xFFu);
  return out;
}

static void save_path(char *buf, size_t cap) {
  const char *xdg = getenv("XDG_CONFIG_HOME");
  const char *home = getenv("HOME");
  if (xdg && xdg[0]) {
    snprintf(buf, cap, "%s/bitscrush", xdg);
  } else if (home && home[0]) {
    snprintf(buf, cap, "%s/.config/bitscrush", home);
  } else {
    snprintf(buf, cap, ".");
  }
}

static void load_save(bc_machine_t *m) {
  char dir[256], path[320];
  save_path(dir, sizeof(dir));
  snprintf(path, sizeof(path), "%s/save.bin", dir);
  FILE *f = fopen(path, "rb");
  if (!f) return;
  bc_save_t tmp;
  if (fread(&tmp, sizeof(tmp), 1, f) == 1) {
    m->save = tmp;
    if (m->save.game_mode > BC_MODE_PANGRAM) m->save.game_mode = BC_MODE_PANGRAM;
    if (m->save.morse_speed > 2u) m->save.morse_speed = 2u;
    if (m->save.morse_key_mode > 3u) m->save.morse_key_mode = 2u;
  }
  fclose(f);
}

static void persist_save(const bc_machine_t *m) {
  char dir[256], path[320];
  save_path(dir, sizeof(dir));
  mkdir(dir, 0755);
  snprintf(path, sizeof(path), "%s/save.bin", dir);
  FILE *f = fopen(path, "wb");
  if (!f) return;
  fwrite(&m->save, sizeof(m->save), 1, f);
  fclose(f);
}

static int draw_pill(Rectangle r, const char *txt, Color bg, Color border, Color fg) {
  Vector2 mp = GetMousePosition();
  int hov = CheckCollisionPointRec(mp, r);
  DrawRectangleRounded(r, 0.35f, 6, hov ? ColorBrightness(bg, 0.18f) : bg);
  DrawRectangleRoundedLinesEx(r, 0.35f, 6, 1.5f, border);
  int tw = MeasureText(txt, 14);
  DrawText(txt, (int)(r.x + (r.width - tw) * 0.5f), (int)(r.y + (r.height - 14) * 0.5f), 14, fg);
  return hov && IsMouseButtonPressed(MOUSE_BUTTON_LEFT);
}

static void draw_morse_glyphs(uint32_t ch, float cx, float cy, float unit, uint32_t typed_len,
                              const uint8_t *typed_buf, Color base_col) {
  uint32_t packed = bc_morse_code_for_char(ch);
  uint32_t len = packed & 0xFFu;
  uint32_t bits = packed >> 8u;
  if (len == 0u) return;

  float dot_w = unit;
  float dah_w = unit * 2.75f;
  float gap = unit * 0.65f;
  float total = 0.0f;
  for (uint32_t k = 0; k < len; k++) {
    total += ((bits >> k) & 1u) ? dah_w : dot_w;
    if (k + 1u < len) total += gap;
  }

  float x = cx - total * 0.5f;
  for (uint32_t k = 0; k < len; k++) {
    int is_dah = (int)((bits >> k) & 1u);
    Color col = base_col;
    if (typed_buf && k < typed_len) {
      int match = (typed_buf[k] == (is_dah ? '-' : '.'));
      col = match ? (Color){ 0, 255, 110, 255 } : (Color){ 255, 55, 95, 255 };
    }
    if (is_dah) {
      Rectangle rr = { x, cy - dot_w * 0.44f, dah_w, dot_w * 0.88f };
      DrawRectangleRounded(rr, 0.5f, 4, col);
      x += dah_w + gap;
    } else {
      DrawCircle((int)(x + dot_w * 0.5f), (int)cy, dot_w * 0.5f, col);
      x += dot_w + gap;
    }
  }
}

static void draw_rf_scope(const bc_machine_t *m, Rectangle box) {
  DrawRectangleRounded(box, 0.14f, 6, (Color){ 7, 11, 24, 225 });
  DrawRectangleRoundedLinesEx(box, 0.14f, 6, 1.5f, (Color){ 0, 240, 255, 120 });

  const char *spec = m->save.itu_strict_mode ? "ITU-R M.1677-1" : "ARCADE";
  char hdr[96];
  snprintf(hdr, sizeof(hdr), "RF LIVE · %s · 600 Hz CW", spec);
  DrawText(hdr, (int)box.x + 10, (int)box.y + 6, 12, (Color){ 120, 235, 255, 210 });

  float mid_y = box.y + box.height * 0.58f;
  float amp_h = box.height * 0.30f;
  float left = box.x + 8.0f;
  float width = box.width - 16.0f;
  float span_ms = 2400.0f;

  /* Center baseline */
  DrawLine((int)left, (int)mid_y, (int)(left + width), (int)mid_y, (Color){ 0, 240, 255, 40 });

  /* Rolling RF carrier + atmospheric noise floor (oldest on right, newest on left -> flows left to right) */
  uint32_t head = m->scope_head;
  Vector2 prev = { left, mid_y };
  for (int i = 0; i < (int)BC_SCOPE_SAMPLES; i++) {
    uint32_t idx = (head + BC_SCOPE_SAMPLES - 1u - (uint32_t)i) % BC_SCOPE_SAMPLES;
    float env = (float)m->scope_env[idx] / 255.0f;
    float px = left + ((float)i / (float)(BC_SCOPE_SAMPLES - 1)) * width;
    float t_sec = (float)GetTime();
    float noise = sinf((float)i * 1.9f + t_sec * 17.0f) * 0.045f + cosf((float)i * 3.7f - t_sec * 23.0f) * 0.03f;
    float carrier = sinf((float)i * 1.35f) * env;
    float py = mid_y - (carrier + noise) * amp_h;
    Vector2 cur = { px, py };
    if (i > 0) {
      Color col = env > 0.15f ? (Color){ 0, 255, 210, 255 } : (Color){ 65, 190, 225, 140 };
      DrawLineEx(prev, cur, env > 0.15f ? 2.2f : 1.2f, col);
    }
    prev = cur;
  }

  /* Dynamic rolling capture frames */
  for (int f = 0; f < (int)BC_MAX_SCOPE_FRAMES; f++) {
    const bc_scope_frame_t *fr = &m->scope_frames[f];
    if (fr->state == BC_WIN_IDLE) continue;
    float s_age = fr->start_age;
    float e_age = fr->end_age < 0.0f ? 0.0f : fr->end_age;
    if (e_age > span_ms) continue;
    float x1 = left + (e_age / span_ms) * width;
    float x2 = left + (s_age / span_ms) * width;
    if (x2 < left) continue;
    if (x1 < left) x1 = left;
    if (x2 > left + width) x2 = left + width;
    float fw = x2 - x1;
    if (fw < 4.0f) fw = 4.0f;

    Color c = (fr->state == BC_WIN_PASS) ? (Color){ 0, 255, 110, 230 }
            : (fr->state == BC_WIN_FAIL) ? (Color){ 255, 50, 90, 235 }
            : (Color){ 255, 220, 60, 230 };
    Rectangle fr_rec = { x1, box.y + 22.0f, fw, box.height - 28.0f };
    DrawRectangleRec(fr_rec, (Color){ c.r, c.g, c.b, 34 });
    DrawRectangleLinesEx(fr_rec, 2.0f, c);
  }
}

static void draw_morse_card_pcb(const bc_machine_t *m, Rectangle area) {
  DrawRectangleRounded(area, 0.06f, 8, (Color){ 242, 235, 214, 255 });
  Rectangle inner = { area.x + 8, area.y + 8, area.width - 16, area.height - 16 };
  DrawRectangleRounded(inner, 0.05f, 8, (Color){ 10, 12, 18, 255 });

  float sx = inner.width / 320.0f;
  float sy = inner.height / 194.0f;
  float ox = inner.x;
  float oy = inner.y;

  DrawText("MORSE", (int)(ox + 36 * sx), (int)(oy + 5 * sy), 12, (Color){ 235, 226, 195, 220 });
  DrawText("CODE", (int)(ox + 236 * sx), (int)(oy + 5 * sy), 12, (Color){ 235, 226, 195, 220 });
  DrawCircle((int)(ox + 304 * sx), (int)(oy + 11 * sy), 5.0f * sx, (Color){ 242, 235, 214, 255 });

  /* Center antenna */
  Vector2 a1 = { ox + 152 * sx, oy + 10 * sy };
  Vector2 a2 = { ox + 168 * sx, oy + 10 * sy };
  Vector2 a3 = { ox + 160 * sx, oy + 22 * sy };
  DrawLineEx(a1, a2, 1.8f, (Color){ 230, 220, 190, 200 });
  DrawLineEx(a1, a3, 1.8f, (Color){ 230, 220, 190, 200 });
  DrawLineEx(a2, a3, 1.8f, (Color){ 230, 220, 190, 200 });
  DrawLineEx((Vector2){ ox + 160 * sx, oy + 10 * sy }, (Vector2){ ox + 160 * sx, oy + 34 * sy }, 1.8f, (Color){ 230, 220, 190, 200 });

  /* Build current typed prefix string */
  char typed[16];
  uint32_t mlen = m->morse_len < 15u ? m->morse_len : 15u;
  for (uint32_t i = 0; i < mlen; i++) typed[i] = (char)m->morse_buf[i];
  typed[mlen] = '\0';

  uint8_t tgt_ch = 0;
  if (m->save.game_mode == BC_MODE_PANGRAM && m->pangram_pos < m->pangram_len) {
    tgt_ch = m->pangram_text[m->pangram_pos];
  } else {
    float best_y = -1.0f;
    for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
      if ((m->packets[i].flags & BC_PKT_ACTIVE) && m->packets[i].y > best_y) {
        best_y = m->packets[i].y;
        tgt_ch = (uint8_t)m->packets[i].val;
      }
    }
  }

  /* Traces */
  for (int i = 0; i < 26; i++) {
    const pcb_node_t *n = &k_pcb_nodes[i];
    float px = 160.0f, py = 34.0f;
    if (n->parent[0]) {
      for (int j = 0; j < 26; j++) {
        if (strcmp(k_pcb_nodes[j].code, n->parent) == 0) {
          px = k_pcb_nodes[j].x; py = k_pcb_nodes[j].y; break;
        }
      }
    }
    size_t clen = strlen(n->code);
    int is_lit = (clen <= mlen && strncmp(typed, n->code, clen) == 0);
    Color col = is_lit ? (n->dah ? (Color){ 255, 65, 95, 255 } : (Color){ 0, 255, 115, 255 })
                       : (Color){ 210, 202, 178, 175 };
    DrawLineEx((Vector2){ ox + px * sx, oy + py * sy }, (Vector2){ ox + n->x * sx, oy + n->y * sy }, is_lit ? 2.6f : 1.5f, col);
  }

  /* Nodes & Labels */
  for (int i = 0; i < 26; i++) {
    const pcb_node_t *n = &k_pcb_nodes[i];
    size_t clen = strlen(n->code);
    int is_lit = (clen <= mlen && strncmp(typed, n->code, clen) == 0);
    int is_tgt = (!is_lit && tgt_ch && (uint8_t)n->ch == tgt_ch);
    Color fill = (Color){ 16, 20, 30, 255 };
    Color stroke = (Color){ 235, 228, 205, 235 };
    if (is_lit) {
      fill = n->dah ? (Color){ 255, 50, 85, 255 } : (Color){ 0, 255, 115, 255 };
      stroke = WHITE;
    } else if (is_tgt) {
      fill = (Color){ 0, 240, 255, 180 };
      stroke = (Color){ 0, 255, 240, 255 };
    }
    float nx = ox + n->x * sx;
    float ny = oy + n->y * sy;
    if (n->dah) {
      Rectangle r = { nx - 8 * sx, ny - 4.5f * sy, 16 * sx, 9 * sy };
      DrawRectangleRounded(r, 0.35f, 4, fill);
      DrawRectangleRoundedLinesEx(r, 0.35f, 4, 1.5f, stroke);
    } else {
      DrawCircle((int)nx, (int)ny, 5.5f * sx, fill);
      DrawCircleLines((int)nx, (int)ny, 5.5f * sx, stroke);
    }
    char s[2] = { n->ch, '\0' };
    DrawText(s, (int)(ox + n->lx * sx - 4), (int)(oy + n->ly * sy - 6), 12,
             is_tgt ? (Color){ 0, 255, 240, 255 } : (Color){ 242, 235, 214, 240 });
  }
}

int main(void) {
  SetConfigFlags(FLAG_WINDOW_RESIZABLE | FLAG_MSAA_4X_HINT);
  InitWindow(920, 760, "BURNOUT: BITS CRUSH (Native CW)");
  SetTargetFPS(120);
  SetExitKey(KEY_NULL);

  cw_audio_init();

  bc_init(&g_m, (uint32_t)time(NULL) ^ 0xB175C905u);
  g_m.save.game_mode = BC_MODE_PANGRAM;
  g_m.save.morse_speed = 2u; /* FAST 22 WPM default */
  g_m.save.morse_key_mode = 2u; /* Paddles default */
  load_save(&g_m);
  bc_start_run(&g_m);

  int straight_down = 0;

  while (!WindowShouldClose()) {
    float dt_ms = GetFrameTime() * 1000.0f;
    if (dt_ms > 50.0f) dt_ms = 50.0f;

    /* Global hotkeys */
    if (IsKeyPressed(KEY_F11)) ToggleFullscreen();

    if (g_m.phase == BC_PHASE_PLAYING) {
      uint32_t mode = g_m.save.game_mode;

      /* Mode / Speed / Spec / Keyer / Drill hotkeys */
      if (IsKeyPressed(KEY_M)) {
        bc_set_game_mode(&g_m, (mode + 1u) % 5u);
        bc_start_run(&g_m);
        g_scroll_init = 0;
        persist_save(&g_m);
      }
      if (IsKeyPressed(KEY_S) && mode != BC_MODE_SHIFT) {
        bc_set_morse_speed(&g_m, (g_m.save.morse_speed + 1u) % 3u);
        persist_save(&g_m);
      }
      if (IsKeyPressed(KEY_I)) {
        g_m.save.itu_strict_mode = g_m.save.itu_strict_mode ? 0u : 1u;
        persist_save(&g_m);
      }
      if (IsKeyPressed(KEY_C) && (mode == BC_MODE_MORSE || mode == BC_MODE_PANGRAM)) {
        bc_toggle_morse_key_mode(&g_m);
        persist_save(&g_m);
      }
      if ((IsKeyPressed(KEY_TAB) || IsKeyPressed(KEY_N)) && mode == BC_MODE_PANGRAM) {
        bc_pangram_next(&g_m);
        g_scroll_init = 0;
      }

      /* Standard CW Keying (DIT = Left: Z / . / Left / J, DAH = Right: X / - / Right / K, Straight Key: Space) */
      if (mode == BC_MODE_MORSE || mode == BC_MODE_PANGRAM) {
        if (IsKeyPressed(KEY_Z) || IsKeyPressed(KEY_PERIOD) || IsKeyPressed(KEY_LEFT) || IsKeyPressed(KEY_J)) {
          bc_morse_tap(&g_m, 0u);
          cw_audio_drain(&g_m);
        }
        if (IsKeyPressed(KEY_X) || IsKeyPressed(KEY_MINUS) || IsKeyPressed(KEY_RIGHT) || IsKeyPressed(KEY_K)) {
          bc_morse_tap(&g_m, 1u);
          cw_audio_drain(&g_m);
        }
        if (IsKeyPressed(KEY_SPACE)) {
          if (bc_morse_is_straight_key(&g_m)) {
            straight_down = 1;
            bc_morse_key_down(&g_m); cw_audio_set_key_down(1);
          } else {
            bc_morse_commit(&g_m);
          }
          cw_audio_drain(&g_m);
        }
        if (straight_down && IsKeyReleased(KEY_SPACE)) {
          straight_down = 0;
          bc_morse_key_up(&g_m); cw_audio_set_key_down(0);
          cw_audio_drain(&g_m);
        }
        if (IsKeyPressed(KEY_ENTER)) {
          bc_morse_commit(&g_m);
          cw_audio_drain(&g_m);
        }
        if (IsKeyPressed(KEY_BACKSPACE)) {
          bc_clear_reg(&g_m);
        }
      } else if (mode == BC_MODE_BINARY) {
        if (IsKeyPressed(KEY_ZERO) || IsKeyPressed(KEY_KP_0)) bc_type_bit(&g_m, 0u);
        if (IsKeyPressed(KEY_ONE)  || IsKeyPressed(KEY_KP_1)) bc_type_bit(&g_m, 1u);
        if (IsKeyPressed(KEY_BACKSPACE)) bc_backspace(&g_m);
        if (IsKeyPressed(KEY_ENTER)) bc_submit_encoder(&g_m);
      } else if (mode == BC_MODE_SHIFT) {
        if (IsKeyPressed(KEY_LEFT)  || IsKeyPressed(KEY_A)) bc_shift_slide(&g_m, g_m.shift_sel, -1);
        if (IsKeyPressed(KEY_RIGHT) || IsKeyPressed(KEY_D)) bc_shift_slide(&g_m, g_m.shift_sel,  1);
        if (IsKeyPressed(KEY_UP)    || IsKeyPressed(KEY_W)) bc_shift_select(&g_m, (g_m.shift_sel + g_m.shift_row_count - 1u) % (g_m.shift_row_count ? g_m.shift_row_count : 1u));
        if (IsKeyPressed(KEY_DOWN)  || IsKeyPressed(KEY_S)) bc_shift_select(&g_m, (g_m.shift_sel + 1u) % (g_m.shift_row_count ? g_m.shift_row_count : 1u));
        if (IsKeyPressed(KEY_SPACE) || IsKeyPressed(KEY_ENTER)) bc_shift_fuse(&g_m);
      } else if (mode == BC_MODE_MORSE_RX) {
        if (IsKeyPressed(KEY_SPACE)) bc_morse_rx_replay(&g_m);
        for (uint32_t i = 0; i < g_m.rx_choice_count && i < 4u; i++) {
          if (IsKeyPressed(KEY_ONE + (int)i)) bc_morse_rx_guess(&g_m, g_m.rx_choices[i]);
        }
      }
    } else if (IsKeyPressed(KEY_ENTER) || IsKeyPressed(KEY_SPACE)) {
      bc_start_run(&g_m);
      g_scroll_init = 0;
    }

    bc_step(&g_m, dt_ms);
    cw_audio_drain(&g_m);

    /* ---------- RENDER ---------- */
    int W = GetScreenWidth();
    int H = GetScreenHeight();
    int is_card = ((g_m.save.game_mode == BC_MODE_MORSE || g_m.save.game_mode == BC_MODE_PANGRAM) && g_m.save.morse_key_mode == 3u);
    float top_h = 52.0f;
    float dock_h = is_card ? 290.0f : 148.0f;
    float scope_h = (g_m.save.game_mode == BC_MODE_MORSE || g_m.save.game_mode == BC_MODE_MORSE_RX || g_m.save.game_mode == BC_MODE_PANGRAM) ? 88.0f : 0.0f;
    float field_y = top_h;
    float field_h = (float)H - top_h - dock_h - scope_h - 12.0f;
    if (field_h < 180.0f) field_h = 180.0f;
    float sx = (float)W / BC_FIELD_W;
    float sy = field_h / g_m.field_h;

    float shx = 0.0f, shy = 0.0f;
    if (g_m.shake_ms > 0.0f) {
      shx = ((float)(rand() % 100) / 50.0f - 1.0f) * g_m.shake_mag;
      shy = ((float)(rand() % 100) / 50.0f - 1.0f) * g_m.shake_mag;
    }

    BeginDrawing();
    ClearBackground((Color){ 8, 6, 20, 255 });

    /* Synthwave perspective grid */
    Color grid_col = g_m.fever_ms > 0.0f ? (Color){ 255, 80, 210, 42 } : (Color){ 55, 95, 220, 38 };
    for (int gx = 0; gx <= 12; gx++) {
      float tx = (float)gx / 12.0f;
      DrawLine((int)(tx * W), (int)field_y, (int)(tx * W), (int)(field_y + field_h), grid_col);
    }
    for (int gy = 0; gy <= 8; gy++) {
      float ty = field_y + ((float)gy / 8.0f) * field_h;
      DrawLine(0, (int)ty, W, (int)ty, grid_col);
    }

    /* Top HUD Bar */
    DrawRectangle(0, 0, W, (int)top_h, (Color){ 14, 11, 32, 245 });
    DrawLine(0, (int)top_h, W, (int)top_h, (Color){ 0, 240, 255, 70 });

    float px = 12.0f;
    if (draw_pill((Rectangle){ px, 10, 118, 32 }, k_mode_names[g_m.save.game_mode % 5u],
                  (Color){ 28, 22, 62, 255 }, (Color){ 0, 240, 255, 200 }, WHITE)) {
      bc_set_game_mode(&g_m, (g_m.save.game_mode + 1u) % 5u);
      bc_start_run(&g_m);
      g_scroll_init = 0;
      persist_save(&g_m);
    }
    px += 126.0f;

    if (draw_pill((Rectangle){ px, 10, 108, 32 }, k_speed_names[g_m.save.morse_speed % 3u],
                  (Color){ 22, 42, 54, 255 }, (Color){ 0, 255, 160, 200 }, (Color){ 180, 255, 230, 255 })) {
      bc_set_morse_speed(&g_m, (g_m.save.morse_speed + 1u) % 3u);
      persist_save(&g_m);
    }
    px += 116.0f;

    if (draw_pill((Rectangle){ px, 10, 82, 32 }, k_keyer_names[g_m.save.morse_key_mode % 4u],
                  (Color){ 48, 36, 18, 255 }, (Color){ 255, 210, 75, 210 }, (Color){ 255, 230, 140, 255 })) {
      bc_toggle_morse_key_mode(&g_m);
      persist_save(&g_m);
    }
    px += 90.0f;

    if (draw_pill((Rectangle){ px, 10, 102, 32 }, g_m.save.itu_strict_mode ? "ITU-R" : "ARCADE",
                  (Color){ 42, 18, 54, 255 }, (Color){ 255, 90, 220, 200 }, (Color){ 255, 190, 245, 255 })) {
      g_m.save.itu_strict_mode = g_m.save.itu_strict_mode ? 0u : 1u;
      persist_save(&g_m);
    }
    px += 110.0f;

    if (g_m.save.game_mode == BC_MODE_PANGRAM) {
      char dbtn[32];
      snprintf(dbtn, sizeof(dbtn), "DRILL %u/12 >", (g_m.pangram_idx % 12u) + 1u);
      if (draw_pill((Rectangle){ px, 10, 114, 32 }, dbtn,
                    (Color){ 32, 24, 52, 255 }, (Color){ 255, 220, 90, 220 }, (Color){ 255, 235, 140, 255 })) {
        bc_pangram_next(&g_m);
        g_scroll_init = 0;
      }
      px += 122.0f;
    }

    /* Right HUD: Shields + Score */
    char stat[64];
    snprintf(stat, sizeof(stat), "HP:%u/%u  COMBO:%ux  SCORE:%u", g_m.shields, g_m.max_shields, g_m.combo, g_m.score);
    int sw = MeasureText(stat, 16);
    DrawText(stat, W - sw - 16, 18, 16, (Color){ 235, 245, 255, 255 });

    /* ---------- PLAYFIELD ---------- */
    /* Shockwave rings */
    for (uint32_t i = 0; i < BC_MAX_RINGS; i++) {
      if (!g_m.rings[i].active || g_m.rings[i].life_ms <= 0.0f || g_m.rings[i].max_ms <= 0.0f) continue;
      float t = 1.0f - g_m.rings[i].life_ms / g_m.rings[i].max_ms;
      float rad = g_m.rings[i].max_r * t * sx;
      Color c = rgba_u32(g_m.rings[i].color_rgba, (uint8_t)((1.0f - t) * 210.0f));
      DrawCircleLines((int)(g_m.rings[i].x * sx + shx), (int)(field_y + g_m.rings[i].y * sy + shy), rad, c);
    }

    /* Laser zap beams */
    for (uint32_t i = 0; i < BC_MAX_LASERS; i++) {
      if (!g_m.lasers[i].active || g_m.lasers[i].life_ms <= 0.0f || g_m.lasers[i].max_ms <= 0.0f) continue;
      float t = g_m.lasers[i].life_ms / g_m.lasers[i].max_ms;
      Color c = rgba_u32(g_m.lasers[i].color_rgba, (uint8_t)(t * 255.0f));
      Vector2 p1 = { g_m.lasers[i].x1 * sx + shx, field_y + g_m.lasers[i].y1 * sy + shy };
      Vector2 p2 = { g_m.lasers[i].x2 * sx + shx, field_y + g_m.lasers[i].y2 * sy + shy };
      DrawLineEx(p1, p2, 3.0f + 5.0f * t, c);
    }

    /* Particles */
    for (uint32_t i = 0; i < BC_MAX_PARTICLES; i++) {
      if (!g_m.particles[i].active || g_m.particles[i].life_ms <= 0.0f || g_m.particles[i].max_ms <= 0.0f) continue;
      float t = g_m.particles[i].life_ms / g_m.particles[i].max_ms;
      Color c = rgba_u32(g_m.particles[i].color_rgba, (uint8_t)(t * 255.0f));
      DrawCircle((int)(g_m.particles[i].x * sx + shx), (int)(field_y + g_m.particles[i].y * sy + shy),
                 g_m.particles[i].r * t, c);
    }

    /* Quick Fox Scrolling Ticker Ribbon */
    if (g_m.save.game_mode == BC_MODE_PANGRAM && g_m.pangram_len > 0u) {
      uint32_t dIdx = g_m.pangram_idx % 12u;
      char banner[96];
      snprintf(banner, sizeof(banner), "DRILL %u/12 · %s · %u LIVES", dIdx + 1u, k_drill_titles[dIdx], g_m.shields);
      int bw = MeasureText(banner, 18);
      DrawText(banner, (W - bw) / 2, (int)(field_y + 18), 18, (Color){ 255, 226, 122, 255 });

      float cell_w = 72.0f;
      float space_w = 34.0f;
      float char_x[64];
      float cur = 0.0f;
      for (uint32_t i = 0; i < g_m.pangram_len && i < 64u; i++) {
        float step = (g_m.pangram_text[i] == ' ') ? space_w : cell_w;
        char_x[i] = cur + step * 0.5f;
        cur += step;
      }
      float tgt_scroll = (g_m.pangram_pos < g_m.pangram_len) ? char_x[g_m.pangram_pos] : cur;
      if (!g_scroll_init) { g_scroll_x = tgt_scroll; g_scroll_init = 1; }
      else g_scroll_x += (tgt_scroll - g_scroll_x) * 0.22f;

      float focus_x = (float)W * 0.34f;
      float rib_y = field_y + field_h * 0.50f;
      DrawRectangle(0, (int)(rib_y - 54), W, 108, (Color){ 10, 6, 26, 195 });
      DrawLine(0, (int)(rib_y - 54), W, (int)(rib_y - 54), (Color){ 0, 240, 255, 70 });
      DrawLine(0, (int)(rib_y + 54), W, (int)(rib_y + 54), (Color){ 0, 240, 255, 70 });

      for (uint32_t i = 0; i < g_m.pangram_len; i++) {
        uint8_t ch = g_m.pangram_text[i];
        if (ch == ' ') continue;
        float x = focus_x + (char_x[i] - g_scroll_x) + shx;
        if (x < -80.0f || x > (float)W + 80.0f) continue;
        int is_cur = (i == g_m.pangram_pos);
        int is_done = (i < g_m.pangram_pos);

        if (is_cur) {
          Rectangle box = { x - 33, rib_y - 46, 66, 92 };
          DrawRectangleRounded(box, 0.20f, 6, (Color){ 0, 240, 255, 42 });
          DrawRectangleRoundedLinesEx(box, 0.20f, 6, 2.5f, (Color){ 0, 255, 240, 255 });
        }
        char s[2] = { (char)ch, '\0' };
        int fs = is_cur ? 40 : 30;
        int tw = MeasureText(s, fs);
        Color tc = is_done ? (Color){ 0, 255, 110, 145 } : (is_cur ? WHITE : (Color){ 195, 210, 240, 215 });
        DrawText(s, (int)(x - tw * 0.5f), (int)(rib_y - 36), fs, tc);

        draw_morse_glyphs(ch, x, rib_y + 24, is_cur ? 7.5f : 5.5f,
                          is_cur ? g_m.morse_len : 0u,
                          is_cur ? g_m.morse_buf : NULL,
                          is_done ? (Color){ 0, 255, 110, 120 } : (is_cur ? (Color){ 255, 225, 95, 255 } : (Color){ 120, 210, 255, 170 }));
      }
    } else if (g_m.save.game_mode == BC_MODE_SHIFT) {
      /* Bit Shift Register Rows */
      char tgt_txt[64];
      snprintf(tgt_txt, sizeof(tgt_txt), "TARGET OR MASK: 0x%02X (%u)", g_m.shift_target, g_m.shift_target);
      DrawText(tgt_txt, (W - MeasureText(tgt_txt, 20)) / 2, (int)(field_y + 16), 20, (Color){ 0, 255, 230, 255 });
      for (uint32_t r = 0; r < g_m.shift_row_count; r++) {
        float ry = field_y + 64.0f + (float)r * 62.0f;
        int sel = (r == g_m.shift_sel);
        Rectangle rr = { (float)W * 0.14f, ry, (float)W * 0.72f, 48.0f };
        DrawRectangleRounded(rr, 0.2f, 6, sel ? (Color){ 32, 26, 68, 240 } : (Color){ 18, 15, 42, 220 });
        DrawRectangleRoundedLinesEx(rr, 0.2f, 6, sel ? 2.5f : 1.2f,
                                    sel ? (Color){ 0, 255, 230, 255 } : (Color){ 90, 110, 170, 130 });
        char lbl[16];
        snprintf(lbl, sizeof(lbl), "x%u", r + 1u);
        DrawText(lbl, (int)rr.x + 14, (int)rr.y + 15, 18, WHITE);
        for (int b = 7; b >= 0; b--) {
          int bit = (int)((g_m.shift_rows[r].value >> b) & 1u);
          int tbit = (int)((g_m.shift_rows[r].target_mask >> b) & 1u);
          float bx = rr.x + 70.0f + (float)(7 - b) * ((rr.width - 90.0f) / 8.0f);
          Rectangle br = { bx, rr.y + 8.0f, 38.0f, 32.0f };
          DrawRectangleRounded(br, 0.25f, 4, bit ? rgba_u32(g_m.shift_rows[r].color_rgba, 220) : (Color){ 20, 24, 40, 255 });
          if (tbit) DrawRectangleRoundedLinesEx(br, 0.25f, 4, 2.0f, (Color){ 255, 225, 80, 240 });
          DrawText(bit ? "1" : "0", (int)br.x + 14, (int)br.y + 8, 16, WHITE);
        }
      }
    } else {
      /* Falling Packets (Binary / Morse TX / Morse RX) */
      uint32_t active_tgt = bc_active_target_id(&g_m);
      for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
        const bc_packet_t *p = &g_m.packets[i];
        if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
        float lane_x = ((float)p->lane + 0.5f) * (BC_FIELD_W / (float)BC_LANES);
        float px_c = lane_x * sx + shx;
        float py_c = field_y + p->y * sy + shy;
        float pw = 86.0f * (sx > 1.2f ? 1.2f : sx);
        float ph = 54.0f;
        Rectangle pr = { px_c - pw * 0.5f, py_c - ph * 0.5f, pw, ph };
        int is_tgt = (p->id == active_tgt);
        Color col = is_tgt ? (Color){ 0, 255, 240, 255 } : (Color){ 255, 200, 70, 255 };
        DrawRectangleRounded(pr, 0.22f, 6, is_tgt ? (Color){ 16, 42, 62, 245 } : (Color){ 24, 22, 46, 235 });
        DrawRectangleRoundedLinesEx(pr, 0.22f, 6, is_tgt ? 2.8f : 1.8f, col);

        if (g_m.save.game_mode == BC_MODE_MORSE) {
          char chs[2] = { (char)p->val, '\0' };
          int tw = MeasureText(chs, 26);
          DrawText(chs, (int)(px_c - tw * 0.5f), (int)(py_c - 22), 26, WHITE);
          draw_morse_glyphs(p->val, px_c, py_c + 14, 5.0f, 0u, NULL, col);
        } else if (g_m.save.game_mode == BC_MODE_MORSE_RX) {
          DrawText("?", (int)px_c - 8, (int)py_c - 14, 28, col);
        } else {
          char vs[24];
          snprintf(vs, sizeof(vs), "%u", p->val);
          int tw = MeasureText(vs, 24);
          DrawText(vs, (int)(px_c - tw * 0.5f), (int)(py_c - 12), 24, WHITE);
        }
      }
    }

    /* Floating callouts */
    for (uint32_t i = 0; i < BC_MAX_FLOATERS; i++) {
      const bc_floater_t *fl = &g_m.floaters[i];
      if (!fl->active || fl->life_ms <= 0.0f || fl->max_ms <= 0.0f) continue;
      float t = fl->life_ms / fl->max_ms;
      Color c = rgba_u32(fl->color_rgba, (uint8_t)(t * 255.0f));
      char msg[48] = "";
      if (fl->code == BC_CALL_PTS) snprintf(msg, sizeof(msg), "+%u", fl->arg0);
      else if (fl->code == BC_CALL_MEGA_ZAP) snprintf(msg, sizeof(msg), fl->arg0 >= 5u ? "HYPER ZAP!" : "MEGA ZAP!");
      else if (fl->code == BC_CALL_RESTART) {
        if (fl->arg0 > 0u) snprintf(msg, sizeof(msg), "%u LIVES LEFT!", fl->arg0);
        else snprintf(msg, sizeof(msg), "0 LIVES - RESTART!");
      } else if (fl->code == BC_CALL_WIN_MISS) snprintf(msg, sizeof(msg), "WINDOW MISSED!");
      else if (fl->code == BC_CALL_SPAM) snprintf(msg, sizeof(msg), "NO SPAMMING!");
      else if (fl->code == BC_CALL_LEVEL_UP) snprintf(msg, sizeof(msg), "LEVEL %u!", fl->arg0);
      if (msg[0]) {
        int tw = MeasureText(msg, 20);
        DrawText(msg, (int)(fl->x * sx - tw * 0.5f), (int)(field_y + fl->y * sy), 20, c);
      }
    }

    /* Live Rolling RF Oscilloscope */
    if (scope_h > 0.0f) {
      draw_rf_scope(&g_m, (Rectangle){ 12.0f, field_y + field_h + 6.0f, (float)W - 24.0f, scope_h });
    }

    /* ---------- BOTTOM DOCK ---------- */
    float dy = (float)H - dock_h;
    DrawRectangle(0, (int)dy, W, (int)dock_h, (Color){ 12, 10, 26, 250 });
    DrawLine(0, (int)dy, W, (int)dy, (Color){ 0, 240, 255, 65 });

    if (g_m.save.game_mode == BC_MODE_MORSE || g_m.save.game_mode == BC_MODE_PANGRAM) {
      float pad_y = dy + 10.0f;
      if (is_card) {
        draw_morse_card_pcb(&g_m, (Rectangle){ (float)W * 0.5f - 210.0f, dy + 8.0f, 420.0f, 210.0f });
        pad_y = dy + 226.0f;
      }

      if (bc_morse_is_straight_key(&g_m) && !is_card) {
        Rectangle skr = { 24.0f, pad_y + 10.0f, (float)W - 48.0f, dock_h - 44.0f };
        int hov = CheckCollisionPointRec(GetMousePosition(), skr);
        DrawRectangleRounded(skr, 0.2f, 8, (straight_down || (hov && IsMouseButtonDown(MOUSE_BUTTON_LEFT)))
                             ? (Color){ 255, 190, 40, 255 } : (Color){ 48, 36, 18, 255 });
        DrawRectangleRoundedLinesEx(skr, 0.2f, 8, 2.5f, (Color){ 255, 210, 75, 255 });
        const char *sk_lbl = "STRAIGHT KEY  [HOLD SPACE]   (SHORT = DIT · LONG = DAH)";
        DrawText(sk_lbl, (W - MeasureText(sk_lbl, 18)) / 2, (int)(skr.y + skr.height * 0.5f - 9), 18, WHITE);
        if (hov && IsMouseButtonPressed(MOUSE_BUTTON_LEFT)) { straight_down = 1; bc_morse_key_down(&g_m); cw_audio_set_key_down(1); cw_audio_drain(&g_m); }
        if (straight_down && IsMouseButtonReleased(MOUSE_BUTTON_LEFT)) { straight_down = 0; bc_morse_key_up(&g_m); cw_audio_set_key_down(0); cw_audio_drain(&g_m); }
      } else {
        float ph = is_card ? 52.0f : (dock_h - 46.0f);
        float pw = ((float)W - 60.0f) * 0.5f;
        /* Standard CW: DIT on LEFT, DAH on RIGHT */
        if (draw_pill((Rectangle){ 20.0f, pad_y, pw, ph }, "●  DIT   [Z / . / LEFT / J]",
                      (Color){ 10, 78, 128, 255 }, (Color){ 0, 240, 255, 255 }, WHITE)) {
          bc_morse_tap(&g_m, 0u);
          cw_audio_drain(&g_m);
        }
        if (draw_pill((Rectangle){ 40.0f + pw, pad_y, pw, ph }, "▬  DAH   [X / - / RIGHT / K]",
                      (Color){ 128, 18, 92, 255 }, (Color){ 255, 70, 215, 255 }, WHITE)) {
          bc_morse_tap(&g_m, 1u);
          cw_audio_drain(&g_m);
        }
      }

      if (!is_card) {
        const char *hint = "KEYS:  Z / . / LEFT / J = DIT   |   X / - / RIGHT / K = DAH   |   SPACE = KEY   |   M:MODE  S:SPEED  C:CARD  I:ITU  TAB:DRILL  F11:FULL";
        DrawText(hint, (W - MeasureText(hint, 11)) / 2, H - 18, 11, (Color){ 145, 165, 210, 200 });
      }
    } else if (g_m.save.game_mode == BC_MODE_SHIFT) {
      float pw = ((float)W - 72.0f) / 3.0f;
      if (draw_pill((Rectangle){ 20, dy + 22, pw, 84 }, "< ROL / SHL  [LEFT]", (Color){ 10, 78, 128, 255 }, (Color){ 0, 240, 255, 255 }, WHITE))
        bc_shift_slide(&g_m, g_m.shift_sel, -1);
      if (draw_pill((Rectangle){ 36 + pw, dy + 22, pw, 84 }, "FUSE (OR)  [SPACE]", (Color){ 95, 75, 16, 255 }, (Color){ 255, 225, 75, 255 }, WHITE))
        bc_shift_fuse(&g_m);
      if (draw_pill((Rectangle){ 52 + pw * 2, dy + 22, pw, 84 }, "ROR / SHR >  [RIGHT]", (Color){ 128, 18, 92, 255 }, (Color){ 255, 70, 215, 255 }, WHITE))
        bc_shift_slide(&g_m, g_m.shift_sel, 1);
    } else if (g_m.save.game_mode == BC_MODE_MORSE_RX) {
      float cw = ((float)W - 84.0f) / 4.0f;
      for (uint32_t i = 0; i < g_m.rx_choice_count && i < 4u; i++) {
        char btxt[16];
        snprintf(btxt, sizeof(btxt), "[%u]  %c", i + 1u, (char)g_m.rx_choices[i]);
        if (draw_pill((Rectangle){ 20 + i * (cw + 14), dy + 22, cw, 84 }, btxt,
                      (Color){ 24, 34, 68, 255 }, (Color){ 0, 240, 255, 220 }, WHITE)) {
          bc_morse_rx_guess(&g_m, g_m.rx_choices[i]);
        }
      }
    } else {
      float pw = ((float)W - 60.0f) * 0.5f;
      if (draw_pill((Rectangle){ 20, dy + 22, pw, 84 }, "0  [KEY 0]", (Color){ 24, 34, 68, 255 }, (Color){ 0, 240, 255, 220 }, WHITE))
        bc_type_bit(&g_m, 0u);
      if (draw_pill((Rectangle){ 40 + pw, dy + 22, pw, 84 }, "1  [KEY 1]", (Color){ 88, 24, 98, 255 }, (Color){ 255, 80, 220, 220 }, WHITE))
        bc_type_bit(&g_m, 1u);
    }

    EndDrawing();
  }

  persist_save(&g_m);
  cw_audio_shutdown();
  CloseWindow();
  return 0;
}
