/* BURNOUT: BITS CRUSH — Linux Native Desktop Port (C11 + raylib 5.5 + OpenGL 3.3 HDR Bloom)
 * Full 5-pass GPU pipeline matching web/bits_crush_gl.js:
 *   (1) Gravity-Warped Synthwave Grid + 2-Layer Starfield + Plasma Horizon Wave + Key-Press HDR Flare
 *   (2) Glossy Candy-Neon Packets + Additive Multi-Pass Lasers + 5-Point Spark Shards + Shockwave Rings
 *   (3) Half-Res Bright Extract -> (4) 2-Pass Separable 9-Tap Gaussian HDR Bloom
 *   (5) Post-FX Composite: Beat-Thump Zoom + Radial Shockwave Warp + RGB Chromatic Aberration
 *       + Additive HDR Bloom + ACES Filmic Tone-Mapping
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
static Font         g_font;
static int          g_has_font = 0;
static float        g_key_pulse = 0.0f;
static float        g_key_pulse_x = 0.5f;
static float        g_key_pulse_hue = 0.52f;
static float        g_dit_flash = 0.0f;
static float        g_dah_flash = 0.0f;

/* ---------- OpenGL 3.3 GLSL Shaders (5-Pass HDR Bloom Pipeline) ---------- */
static const char *const FS_BG_330 =
"#version 330\n"
"in vec2 fragTexCoord;\n"
"in vec4 fragColor;\n"
"out vec4 finalColor;\n"
"uniform vec2  u_res;\n"
"uniform float u_time;\n"
"uniform float u_fever;\n"
"uniform float u_freeze;\n"
"uniform float u_beat;\n"
"uniform float u_boss;\n"
"uniform vec3  u_key_pulse; /* x_norm, intensity, hue */\n"
"vec3 hsv2rgb(vec3 c) {\n"
"  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0);\n"
"  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);\n"
"}\n"
"float hash21(vec2 p) {\n"
"  p = fract(p * vec2(123.34, 456.21));\n"
"  p += dot(p, p + 45.32);\n"
"  return fract(p.x * p.y);\n"
"}\n"
"void main() {\n"
"  vec2 uv = gl_FragCoord.xy / max(u_res, vec2(1.0));\n"
"  float kp = u_key_pulse.y;\n"
"  /* 1. Deep Pitch-Obsidian Void */\n"
"  vec3 col = mix(vec3(0.042, 0.014, 0.105), vec3(0.010, 0.005, 0.030), smoothstep(0.0, 0.85, uv.y));\n"
"  /* 2. Gravity-Warped Neon Synthwave Grid */\n"
"  vec2 gc = uv - vec2(0.5, 0.46);\n"
"  float gd = length(gc);\n"
"  float grav = 1.0 + (0.16 + kp * 0.24 + u_fever * 0.28) / (0.26 + gd * gd * 3.1);\n"
"  vec2 gUv = vec2(0.5, 0.46) + gc * grav;\n"
"  float gx = (gUv.x - 0.5) * 11.0;\n"
"  float gy = gUv.y * 9.5 - u_time * (0.85 + u_fever * 2.2);\n"
"  float lx = smoothstep(0.040, 0.0, abs(fract(gx) - 0.5));\n"
"  float ly = smoothstep(0.040, 0.0, abs(fract(gy) - 0.5));\n"
"  float grid = max(lx, ly) * smoothstep(0.99, 0.08, uv.y) * 0.46;\n"
"  vec3 gridCol = mix(vec3(0.28, 0.18, 0.88), vec3(0.0, 0.92, 1.0), u_fever * 0.65 + kp * 0.55);\n"
"  gridCol = mix(gridCol, vec3(1.0, 0.18, 0.55), u_boss * 0.65);\n"
"  col += gridCol * grid * (0.85 + u_beat * 0.48);\n"
"  /* 3. Deep-Space 2-Layer Twinkling Starfield */\n"
"  for (int layer = 0; layer < 2; layer++) {\n"
"    float fl = float(layer + 1);\n"
"    vec2 suv = uv * vec2(18.0 + fl * 11.0, 20.0 + fl * 10.0);\n"
"    suv.y += u_time * (0.42 + fl * 0.52) * (1.0 + u_fever * 2.4);\n"
"    vec2 id = floor(suv);\n"
"    vec2 gv = fract(suv) - 0.5;\n"
"    float rnd = hash21(id + fl * 19.7);\n"
"    if (rnd > 0.79) {\n"
"      vec2 off = vec2(hash21(id + 3.1) - 0.5, hash21(id + 9.7) - 0.5) * 0.5;\n"
"      float star = exp(-length(gv - off) * 15.0) * (0.45 + 0.55 * sin(u_time * 5.2 + rnd * 20.0));\n"
"      col += vec3(0.70, 0.90, 1.0) * star * 0.85;\n"
"    }\n"
"  }\n"
"  /* 4. Glowing Dual-Tone Plasma Horizon Wave + Electric Danger Line */\n"
"  float oscAmp = 0.020 + u_beat * 0.026 + kp * 0.055 + u_fever * 0.032;\n"
"  float oscWave = sin(uv.x * 24.0 + u_time * 12.0) * cos(uv.x * 8.0 - u_time * 5.5) * oscAmp;\n"
"  float oscDist = abs(uv.y - (0.068 + oscWave));\n"
"  float oscTrace = exp(-oscDist * 135.0) * 1.45 + exp(-oscDist * 22.0) * 0.36;\n"
"  vec3 oscCol = mix(vec3(0.0, 0.94, 1.0), vec3(1.0, 0.22, 0.82), 0.5 + 0.5 * sin(uv.x * 4.5 + u_time * 1.8));\n"
"  col += oscCol * oscTrace;\n"
"  float dash = step(0.32, fract(uv.x * 26.0 + u_time * 0.65));\n"
"  float dDist = abs(uv.y - 0.068);\n"
"  col += mix(vec3(1.0, 0.16, 0.60), vec3(1.0, 0.85, 0.15), u_boss) * exp(-dDist * 145.0) * (0.55 + 0.45 * dash);\n"
"  /* 5. Key-Press HDR Neon Bloom Flare rising from pressed pad */\n"
"  if (kp > 0.01) {\n"
"    vec3 kCol = hsv2rgb(vec3(u_key_pulse.z, 0.88, 1.0));\n"
"    vec2 kd = vec2((uv.x - u_key_pulse.x) * 1.6, uv.y * 1.35);\n"
"    float kGlow = exp(-length(kd) * 4.2);\n"
"    float kBeam = exp(-abs(uv.x - u_key_pulse.x) * 16.0) * exp(-uv.y * 3.4);\n"
"    float kRing = exp(-pow((length(kd) - (1.0 - kp) * 0.65) * 18.0, 2.0));\n"
"    col += kCol * (kGlow * 0.80 + kBeam * 0.60 + kRing * 0.70) * kp * 1.35;\n"
"  }\n"
"  /* Central reactor bloom orb */\n"
"  vec2 orbUv = (uv - vec2(0.5, 0.015)) * vec2(1.7, 1.0);\n"
"  float orb = exp(-length(orbUv) * (10.5 - kp * 3.5));\n"
"  col += mix(vec3(0.75, 0.55, 1.0), vec3(1.0, 0.96, 1.0), orb) * orb * (0.75 + u_beat * 0.35 + kp * 0.85);\n"
"  /* Boss / Freeze edge vignettes */\n"
"  if (u_boss > 0.01) {\n"
"    float edge = smoothstep(0.38, 0.98, length((uv - 0.5) * vec2(1.42, 1.18)));\n"
"    col += vec3(0.95, 0.08, 0.28) * edge * u_boss * (0.45 + 0.35 * sin(u_time * 10.0));\n"
"  }\n"
"  if (u_freeze > 0.01) {\n"
"    float edge = smoothstep(0.32, 0.96, length((uv - 0.5) * vec2(1.45, 1.15)));\n"
"    col += vec3(0.15, 0.85, 1.0) * edge * u_freeze * 0.55;\n"
"  }\n"
"  finalColor = vec4(col, 1.0);\n"
"}\n";

static const char *const FS_BRIGHT_330 =
"#version 330\n"
"in vec2 fragTexCoord;\n"
"out vec4 finalColor;\n"
"uniform sampler2D texture0;\n"
"void main() {\n"
"  vec3 c = texture(texture0, fragTexCoord).rgb;\n"
"  float lum = max(c.r, max(c.g, c.b));\n"
"  float soft = smoothstep(0.42, 0.92, lum);\n"
"  finalColor = vec4(c * soft * 1.15, 1.0);\n"
"}\n";

static const char *const FS_BLUR_330 =
"#version 330\n"
"in vec2 fragTexCoord;\n"
"out vec4 finalColor;\n"
"uniform sampler2D texture0;\n"
"uniform vec2 u_dir;\n"
"void main() {\n"
"  /* 9-tap separable Gaussian blur */\n"
"  const float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);\n"
"  vec3 sum = texture(texture0, fragTexCoord).rgb * w[0];\n"
"  for (int i = 1; i < 5; i++) {\n"
"    vec2 off = u_dir * float(i) * 1.65;\n"
"    sum += texture(texture0, fragTexCoord + off).rgb * w[i];\n"
"    sum += texture(texture0, fragTexCoord - off).rgb * w[i];\n"
"  }\n"
"  finalColor = vec4(sum, 1.0);\n"
"}\n";

static const char *const FS_POST_330 =
"#version 330\n"
"in vec2 fragTexCoord;\n"
"in vec4 fragColor;\n"
"out vec4 finalColor;\n"
"uniform sampler2D texture0; /* full-res scene */\n"
"uniform sampler2D texture1; /* half-res Gaussian HDR bloom */\n"
"uniform vec2  u_shock_pos;\n"
"uniform float u_shock_t;\n"
"uniform float u_chroma;\n"
"uniform float u_flash;\n"
"uniform float u_fever;\n"
"uniform float u_beat;\n"
"vec3 aces(vec3 x) {\n"
"  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;\n"
"  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);\n"
"}\n"
"void main() {\n"
"  /* Subtle Beat-Thump Zoom */\n"
"  float zoom = 1.0 - (u_beat * 0.006 + u_fever * 0.008);\n"
"  vec2 uv = (fragTexCoord - 0.5) * zoom + 0.5;\n"
"  /* Radial Shockwave Screen-Warp */\n"
"  if (u_shock_t > 0.001 && u_shock_t < 0.999) {\n"
"    vec2 d = uv - u_shock_pos;\n"
"    float dist = length(d);\n"
"    float ring = exp(-pow((dist - u_shock_t * 0.85) * 15.0, 2.0));\n"
"    float strength = ring * (1.0 - u_shock_t) * 0.032;\n"
"    uv += normalize(d + vec2(0.0001)) * strength;\n"
"  }\n"
"  /* RGB Chromatic Aberration */\n"
"  float ca = u_chroma * 0.0095 + u_fever * 0.0022;\n"
"  vec3 col;\n"
"  if (ca > 0.0003) {\n"
"    vec2 dir = (uv - 0.5) * ca;\n"
"    col.r = texture(texture0, uv + dir).r;\n"
"    col.g = texture(texture0, uv).g;\n"
"    col.b = texture(texture0, uv - dir).b;\n"
"  } else {\n"
"    col = texture(texture0, uv).rgb;\n"
"  }\n"
"  /* Real GPU Dual-Pass Gaussian HDR Bloom */\n"
"  vec3 bloom = texture(texture1, uv).rgb;\n"
"  col += bloom * (1.05 + u_fever * 0.35 + u_beat * 0.18);\n"
"  /* Impact Flash */\n"
"  col += vec3(1.0, 0.94, 0.78) * u_flash * 0.38;\n"
"  /* Fever Neon Edge Vignette */\n"
"  if (u_fever > 0.01) {\n"
"    float edge = smoothstep(0.32, 0.76, length(uv - 0.5));\n"
"    col += vec3(1.0, 0.15, 0.75) * edge * u_fever * 0.28;\n"
"  }\n"
"  /* ACES Filmic Tone-Map for crisp neon highlights */\n"
"  col = aces(col * 1.08);\n"
"  finalColor = vec4(col, 1.0);\n"
"}\n";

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

static void load_ui_font(void) {
  static const char *const k_font_paths[] = {
    "/usr/share/fonts/truetype/ubuntu/Ubuntu-B.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/google-noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/liberation-sans/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    "/usr/share/fonts/gnu-free/FreeSansBold.ttf",
    "/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Bold.ttf",
    "/usr/share/fonts/cantarell/Cantarell-Bold.otf",
    NULL
  };
  for (int i = 0; k_font_paths[i] != NULL; i++) {
    if (FileExists(k_font_paths[i])) {
      g_font = LoadFontEx(k_font_paths[i], 56, NULL, 95);
      if (g_font.texture.id > 0) {
        SetTextureFilter(g_font.texture, TEXTURE_FILTER_BILINEAR);
        g_has_font = 1;
        return;
      }
    }
  }
  g_font = GetFontDefault();
  g_has_font = 0;
}

static float ui_measure(const char *txt, float size) {
  if (!g_has_font) return (float)MeasureText(txt, (int)size);
  return MeasureTextEx(g_font, txt, size, 1.0f).x;
}

static void ui_text(const char *txt, float x, float y, float size, Color col) {
  if (!g_has_font) { DrawText(txt, (int)x, (int)y, (int)size, col); return; }
  DrawTextEx(g_font, txt, (Vector2){ x, y }, size, 1.0f, col);
}

static void ui_text_centered(const char *txt, float cx, float cy, float size, Color col) {
  float w = ui_measure(txt, size);
  ui_text(txt, cx - w * 0.5f, cy - size * 0.5f, size, col);
}

static void ui_text_outlined(const char *txt, float cx, float cy, float size, Color fill, Color outline) {
  float w = ui_measure(txt, size);
  float x = cx - w * 0.5f;
  float y = cy - size * 0.5f;
  static const float ox[8] = { -1.8f, 1.8f, 0.0f, 0.0f, -1.3f, 1.3f, -1.3f, 1.3f };
  static const float oy[8] = { 0.0f, 0.0f, -1.8f, 1.8f, -1.3f, -1.3f, 1.3f, 1.3f };
  for (int i = 0; i < 8; i++) ui_text(txt, x + ox[i], y + oy[i], size, outline);
  ui_text(txt, x, y, size, fill);
}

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
  if (xdg && xdg[0]) snprintf(buf, cap, "%s/bitscrush", xdg);
  else if (home && home[0]) snprintf(buf, cap, "%s/.config/bitscrush", home);
  else snprintf(buf, cap, ".");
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

static void draw_shield_icon(float cx, float cy, int active) {
  Vector2 pts[5] = {
    { cx, cy - 10.0f },
    { cx + 8.5f, cy - 6.0f },
    { cx + 7.0f, cy + 3.5f },
    { cx, cy + 10.5f },
    { cx - 7.0f, cy + 3.5f }
  };
  Color fill = active ? (Color){ 235, 45, 95, 255 } : (Color){ 42, 36, 62, 180 };
  Color rim  = active ? (Color){ 240, 245, 255, 255 } : (Color){ 95, 90, 120, 180 };
  DrawTriangle(pts[0], pts[4], pts[1], fill);
  DrawTriangle(pts[1], pts[4], pts[2], fill);
  DrawTriangle(pts[2], pts[4], pts[3], fill);
  DrawLineEx(pts[0], pts[1], 1.6f, rim);
  DrawLineEx(pts[1], pts[2], 1.6f, rim);
  DrawLineEx(pts[2], pts[3], 1.6f, rim);
  DrawLineEx(pts[3], pts[4], 1.6f, rim);
  DrawLineEx(pts[4], pts[0], 1.6f, rim);
}

static void draw_star_spark(float cx, float cy, float rad, float rot, Color c) {
  Vector2 p0 = { cx + cosf(rot) * rad, cy + sinf(rot) * rad };
  Vector2 p1 = { cx - cosf(rot) * rad, cy - sinf(rot) * rad };
  Vector2 p2 = { cx + cosf(rot + 1.5708f) * rad, cy + sinf(rot + 1.5708f) * rad };
  Vector2 p3 = { cx - cosf(rot + 1.5708f) * rad, cy - sinf(rot + 1.5708f) * rad };
  DrawLineEx(p0, p1, rad * 0.34f, c);
  DrawLineEx(p2, p3, rad * 0.34f, c);
  DrawCircle((int)cx, (int)cy, rad * 0.42f, WHITE);
}

static int draw_pill(Rectangle r, const char *txt, Color bg, Color border, Color fg, float font_sz) {
  Vector2 mp = GetMousePosition();
  int hov = CheckCollisionPointRec(mp, r);
  DrawRectangleRounded(r, 0.42f, 8, hov ? ColorBrightness(bg, 0.22f) : bg);
  DrawRectangleRoundedLinesEx(r, 0.42f, 8, 1.6f, border);
  ui_text_centered(txt, r.x + r.width * 0.5f, r.y + r.height * 0.5f, font_sz, fg);
  return hov && IsMouseButtonPressed(MOUSE_BUTTON_LEFT);
}

static void draw_morse_glyphs(uint32_t ch, float cx, float cy, float unit, uint32_t typed_len,
                              const uint8_t *typed_buf, Color base_col, int glow) {
  uint32_t packed = bc_morse_code_for_char(ch);
  uint32_t len = (packed >> 8u) & 0xFFu;
  uint32_t bits = packed & 0xFFu;
  if (len == 0u) return;

  float dot_w = unit;
  float dah_w = unit * 2.85f;
  float gap = unit * 0.72f;
  float total = 0.0f;
  for (uint32_t k = 0; k < len; k++) {
    total += ((bits >> (len - 1u - k)) & 1u) ? dah_w : dot_w;
    if (k + 1u < len) total += gap;
  }

  float x = cx - total * 0.5f;
  for (uint32_t k = 0; k < len; k++) {
    int is_dah = (int)((bits >> (len - 1u - k)) & 1u);
    Color col = base_col;
    if (typed_buf && k < typed_len) {
      int match = (typed_buf[k] == (is_dah ? '-' : '.'));
      col = match ? (Color){ 0, 255, 115, 255 } : (Color){ 255, 55, 95, 255 };
    }
    if (is_dah) {
      Rectangle rr = { x, cy - dot_w * 0.42f, dah_w, dot_w * 0.84f };
      if (glow) {
        BeginBlendMode(BLEND_ADDITIVE);
        Rectangle gr = { rr.x - 2, rr.y - 2, rr.width + 4, rr.height + 4 };
        DrawRectangleRounded(gr, 0.5f, 4, (Color){ col.r, col.g, col.b, 95 });
        EndBlendMode();
      }
      DrawRectangleRounded((Rectangle){ rr.x - 1.2f, rr.y - 1.2f, rr.width + 2.4f, rr.height + 2.4f }, 0.5f, 6, (Color){ 8, 10, 22, 225 });
      DrawRectangleRounded(rr, 0.5f, 6, col);
      x += dah_w + gap;
    } else {
      float gx = x + dot_w * 0.5f;
      if (glow) {
        BeginBlendMode(BLEND_ADDITIVE);
        DrawCircle((int)gx, (int)cy, dot_w * 0.88f, (Color){ col.r, col.g, col.b, 95 });
        EndBlendMode();
      }
      DrawCircle((int)gx, (int)cy, dot_w * 0.5f + 1.3f, (Color){ 8, 10, 22, 225 });
      DrawCircle((int)gx, (int)cy, dot_w * 0.5f, col);
      x += dot_w + gap;
    }
  }
}

static void draw_rf_scope(const bc_machine_t *m, Rectangle box) {
  DrawRectangleRounded(box, 0.14f, 8, (Color){ 6, 10, 24, 232 });
  DrawRectangleRoundedLinesEx(box, 0.14f, 8, 1.5f, (Color){ 0, 240, 255, 145 });

  const char *spec = m->save.itu_strict_mode ? "ITU-R M.1677-1" : "ARCADE";
  char hdr[96];
  snprintf(hdr, sizeof(hdr), "RF LIVE  |  %s  |  600 Hz CW", spec);
  ui_text(hdr, box.x + 12, box.y + 6, 13, (Color){ 115, 235, 255, 225 });

  float mid_y = box.y + box.height * 0.58f;
  float amp_h = box.height * 0.31f;
  float left = box.x + 10.0f;
  float width = box.width - 20.0f;
  float span_ms = 2400.0f;

  DrawLine((int)left, (int)mid_y, (int)(left + width), (int)mid_y, (Color){ 0, 240, 255, 38 });

  uint32_t head = m->scope_head;
  Vector2 prev = { left, mid_y };
  BeginBlendMode(BLEND_ADDITIVE);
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
      if (env > 0.15f) {
        DrawLineEx(prev, cur, 6.5f, (Color){ 0, 240, 255, 80 });
        DrawLineEx(prev, cur, 2.4f, (Color){ 150, 255, 240, 255 });
      } else {
        DrawLineEx(prev, cur, 1.4f, (Color){ 60, 200, 235, 135 });
      }
    }
    prev = cur;
  }
  EndBlendMode();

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
    if (fw < 5.0f) fw = 5.0f;

    Color c = (fr->state == BC_WIN_PASS) ? (Color){ 0, 255, 115, 245 }
            : (fr->state == BC_WIN_FAIL) ? (Color){ 255, 50, 90, 245 }
            : (Color){ 255, 220, 60, 245 };
    Rectangle fr_rec = { x1, box.y + 22.0f, fw, box.height - 28.0f };
    DrawRectangleRounded(fr_rec, 0.18f, 4, (Color){ c.r, c.g, c.b, 42 });
    DrawRectangleRoundedLinesEx(fr_rec, 0.18f, 4, 2.4f, c);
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

  ui_text("MORSE", ox + 36 * sx, oy + 4 * sy, 13, (Color){ 235, 226, 195, 225 });
  ui_text("CODE", ox + 236 * sx, oy + 4 * sy, 13, (Color){ 235, 226, 195, 225 });
  DrawCircle((int)(ox + 304 * sx), (int)(oy + 11 * sy), 5.0f * sx, (Color){ 242, 235, 214, 255 });

  Vector2 a1 = { ox + 152 * sx, oy + 10 * sy };
  Vector2 a2 = { ox + 168 * sx, oy + 10 * sy };
  Vector2 a3 = { ox + 160 * sx, oy + 22 * sy };
  DrawLineEx(a1, a2, 1.8f, (Color){ 230, 220, 190, 200 });
  DrawLineEx(a1, a3, 1.8f, (Color){ 230, 220, 190, 200 });
  DrawLineEx(a2, a3, 1.8f, (Color){ 230, 220, 190, 200 });
  DrawLineEx((Vector2){ ox + 160 * sx, oy + 10 * sy }, (Vector2){ ox + 160 * sx, oy + 34 * sy }, 1.8f, (Color){ 230, 220, 190, 200 });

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
    DrawLineEx((Vector2){ ox + px * sx, oy + py * sy }, (Vector2){ ox + n->x * sx, oy + n->y * sy }, is_lit ? 2.8f : 1.5f, col);
  }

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
      fill = (Color){ 0, 240, 255, 200 };
      stroke = (Color){ 0, 255, 240, 255 };
    }
    float nx = ox + n->x * sx;
    float ny = oy + n->y * sy;
    if (is_lit || is_tgt) {
      BeginBlendMode(BLEND_ADDITIVE);
      DrawCircle((int)nx, (int)ny, 14.0f * sx, (Color){ fill.r, fill.g, fill.b, 125 });
      EndBlendMode();
    }
    if (n->dah) {
      Rectangle r = { nx - 8 * sx, ny - 4.5f * sy, 16 * sx, 9 * sy };
      DrawRectangleRounded(r, 0.35f, 4, fill);
      DrawRectangleRoundedLinesEx(r, 0.35f, 4, 1.5f, stroke);
    } else {
      DrawCircle((int)nx, (int)ny, 5.5f * sx, fill);
      DrawCircleLines((int)nx, (int)ny, 5.5f * sx, stroke);
    }
    char s[2] = { n->ch, '\0' };
    ui_text_centered(s, ox + n->lx * sx, oy + n->ly * sy, 13,
                     is_tgt ? (Color){ 0, 255, 240, 255 } : (Color){ 242, 235, 214, 245 });
  }
}

static int draw_cw_paddle(Rectangle r, int is_dah, const char *label, const char *keys_txt, float flash) {
  Vector2 mp = GetMousePosition();
  int hov = CheckCollisionPointRec(mp, r);
  int pressed = hov && IsMouseButtonDown(MOUSE_BUTTON_LEFT);
  float glow = flash + (pressed ? 0.85f : (hov ? 0.25f : 0.0f));
  if (glow > 1.0f) glow = 1.0f;

  Color dark_c = is_dah ? (Color){ 46, 12, 48, 255 } : (Color){ 8, 36, 58, 255 };
  Color lit_c  = is_dah ? (Color){ 165, 28, 138, 255 } : (Color){ 0, 148, 215, 255 };
  Color hi_c   = is_dah ? (Color){ 255, 72, 210, 255 } : (Color){ 0, 240, 255, 255 };
  Color fill_c = {
    (unsigned char)(dark_c.r + (lit_c.r - dark_c.r) * glow),
    (unsigned char)(dark_c.g + (lit_c.g - dark_c.g) * glow),
    (unsigned char)(dark_c.b + (lit_c.b - dark_c.b) * glow),
    255
  };

  if (glow > 0.02f) {
    BeginBlendMode(BLEND_ADDITIVE);
    Rectangle gr = { r.x - 6, r.y - 6, r.width + 12, r.height + 12 };
    DrawRectangleRounded(gr, 0.24f, 12, (Color){ hi_c.r, hi_c.g, hi_c.b, (uint8_t)(glow * 120.0f) });
    EndBlendMode();
  }

  Rectangle dr = pressed ? (Rectangle){ r.x, r.y + 2, r.width, r.height - 2 } : r;
  DrawRectangleRounded(dr, 0.22f, 12, fill_c);
  /* Subtle recessed top specular rim (thin glass edge, not a giant flat bar) */
  DrawRectangleRounded((Rectangle){ dr.x + 12, dr.y + 4, dr.width - 24, 3.0f },
                       0.5f, 4, (Color){ hi_c.r, hi_c.g, hi_c.b, (uint8_t)(85 + glow * 140) });
  DrawRectangleRoundedLinesEx(dr, 0.22f, 12, 2.4f, hi_c);

  float cx = dr.x + dr.width * 0.5f;
  float cy = dr.y + dr.height * 0.36f;
  if (is_dah) {
    DrawRectangleRounded((Rectangle){ cx - 24, cy - 6, 48, 12 }, 0.5f, 6, WHITE);
  } else {
    DrawCircle((int)cx, (int)cy, 9.5f, WHITE);
  }
  ui_text_centered(label, cx, dr.y + dr.height * 0.66f, 19, WHITE);
  ui_text_centered(keys_txt, cx, dr.y + dr.height * 0.85f, 12, (Color){ 232, 245, 255, 215 });
  return hov && IsMouseButtonPressed(MOUSE_BUTTON_LEFT);
}

int main(void) {
  SetConfigFlags(FLAG_WINDOW_RESIZABLE | FLAG_MSAA_4X_HINT);
  InitWindow(980, 820, "BURNOUT: BITS CRUSH (Native CW)");
  SetTargetFPS(120);
  SetExitKey(KEY_NULL);

  load_ui_font();
  cw_audio_init();

  Shader sh_bg     = LoadShaderFromMemory(NULL, FS_BG_330);
  Shader sh_bright = LoadShaderFromMemory(NULL, FS_BRIGHT_330);
  Shader sh_blur   = LoadShaderFromMemory(NULL, FS_BLUR_330);
  Shader sh_post   = LoadShaderFromMemory(NULL, FS_POST_330);

  int loc_bg_res    = GetShaderLocation(sh_bg, "u_res");
  int loc_bg_time   = GetShaderLocation(sh_bg, "u_time");
  int loc_bg_fever  = GetShaderLocation(sh_bg, "u_fever");
  int loc_bg_freeze = GetShaderLocation(sh_bg, "u_freeze");
  int loc_bg_beat   = GetShaderLocation(sh_bg, "u_beat");
  int loc_bg_boss   = GetShaderLocation(sh_bg, "u_boss");
  int loc_bg_kp     = GetShaderLocation(sh_bg, "u_key_pulse");

  int loc_blur_dir  = GetShaderLocation(sh_blur, "u_dir");

  int loc_pf_bloom  = GetShaderLocation(sh_post, "texture1");
  int loc_pf_spos   = GetShaderLocation(sh_post, "u_shock_pos");
  int loc_pf_st     = GetShaderLocation(sh_post, "u_shock_t");
  int loc_pf_chroma = GetShaderLocation(sh_post, "u_chroma");
  int loc_pf_flash  = GetShaderLocation(sh_post, "u_flash");
  int loc_pf_fever  = GetShaderLocation(sh_post, "u_fever");
  int loc_pf_beat   = GetShaderLocation(sh_post, "u_beat");

  int rt_w = 980, rt_h = 520;
  RenderTexture2D field_rt = LoadRenderTexture(rt_w, rt_h);
  RenderTexture2D bloom_a  = LoadRenderTexture(rt_w / 2, rt_h / 2);
  RenderTexture2D bloom_b  = LoadRenderTexture(rt_w / 2, rt_h / 2);
  SetTextureFilter(bloom_a.texture, TEXTURE_FILTER_BILINEAR);
  SetTextureFilter(bloom_b.texture, TEXTURE_FILTER_BILINEAR);

  bc_init(&g_m, (uint32_t)time(NULL) ^ 0xB175C905u);
  g_m.save.game_mode = BC_MODE_PANGRAM;
  g_m.save.morse_speed = 2u;
  g_m.save.morse_key_mode = 2u;
  load_save(&g_m);
  bc_start_run(&g_m);

  int straight_down = 0;

  while (!WindowShouldClose()) {
    float dt_sec = GetFrameTime();
    float dt_ms = dt_sec * 1000.0f;
    if (dt_ms > 50.0f) dt_ms = 50.0f;

    g_key_pulse *= expf(-dt_sec * 6.0f);
    g_dit_flash *= expf(-dt_sec * 8.5f);
    g_dah_flash *= expf(-dt_sec * 8.5f);

    if (IsKeyPressed(KEY_F11)) ToggleFullscreen();

    if (g_m.phase == BC_PHASE_PLAYING) {
      uint32_t mode = g_m.save.game_mode;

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
      if (IsKeyPressed(KEY_P) && mode == BC_MODE_PANGRAM) {
        bc_toggle_pangram_pacer(&g_m);
        persist_save(&g_m);
      }

      if (mode == BC_MODE_MORSE || mode == BC_MODE_PANGRAM) {
        if (IsKeyPressed(KEY_Z) || IsKeyPressed(KEY_PERIOD) || IsKeyPressed(KEY_LEFT) || IsKeyPressed(KEY_J)) {
          g_key_pulse = 1.0f; g_key_pulse_x = 0.25f; g_key_pulse_hue = 0.52f; g_dit_flash = 1.0f;
          bc_morse_tap(&g_m, 0u);
          cw_audio_drain(&g_m);
        }
        if (IsKeyPressed(KEY_X) || IsKeyPressed(KEY_MINUS) || IsKeyPressed(KEY_RIGHT) || IsKeyPressed(KEY_K)) {
          g_key_pulse = 1.0f; g_key_pulse_x = 0.75f; g_key_pulse_hue = 0.86f; g_dah_flash = 1.0f;
          bc_morse_tap(&g_m, 1u);
          cw_audio_drain(&g_m);
        }
        if (IsKeyPressed(KEY_SPACE)) {
          g_key_pulse = 1.0f; g_key_pulse_x = 0.50f; g_key_pulse_hue = 0.13f;
          if (bc_morse_is_straight_key(&g_m)) {
            straight_down = 1;
            bc_morse_key_down(&g_m);
            cw_audio_set_key_down(1);
          } else {
            bc_morse_commit(&g_m);
          }
          cw_audio_drain(&g_m);
        }
        if (straight_down && IsKeyReleased(KEY_SPACE)) {
          straight_down = 0;
          bc_morse_key_up(&g_m);
          cw_audio_set_key_down(0);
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
        if (IsKeyPressed(KEY_ZERO) || IsKeyPressed(KEY_KP_0)) { g_key_pulse = 0.8f; g_key_pulse_x = 0.30f; g_key_pulse_hue = 0.52f; bc_type_bit(&g_m, 0u); }
        if (IsKeyPressed(KEY_ONE)  || IsKeyPressed(KEY_KP_1)) { g_key_pulse = 0.8f; g_key_pulse_x = 0.70f; g_key_pulse_hue = 0.86f; bc_type_bit(&g_m, 1u); }
        if (IsKeyPressed(KEY_BACKSPACE)) bc_backspace(&g_m);
        if (IsKeyPressed(KEY_ENTER)) bc_submit_encoder(&g_m);
      } else if (mode == BC_MODE_SHIFT) {
        if (IsKeyPressed(KEY_LEFT)  || IsKeyPressed(KEY_A)) { g_key_pulse = 0.7f; bc_shift_slide(&g_m, g_m.shift_sel, -1); }
        if (IsKeyPressed(KEY_RIGHT) || IsKeyPressed(KEY_D)) { g_key_pulse = 0.7f; bc_shift_slide(&g_m, g_m.shift_sel,  1); }
        if (IsKeyPressed(KEY_UP)    || IsKeyPressed(KEY_W)) bc_shift_select(&g_m, (g_m.shift_sel + g_m.shift_row_count - 1u) % (g_m.shift_row_count ? g_m.shift_row_count : 1u));
        if (IsKeyPressed(KEY_DOWN)  || IsKeyPressed(KEY_S)) bc_shift_select(&g_m, (g_m.shift_sel + 1u) % (g_m.shift_row_count ? g_m.shift_row_count : 1u));
        if (IsKeyPressed(KEY_SPACE) || IsKeyPressed(KEY_ENTER)) { g_key_pulse = 1.0f; bc_shift_fuse(&g_m); }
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
    bc_build_gpu_frame(&g_m);
    cw_audio_drain(&g_m);

    /* ---------- LAYOUT ---------- */
    int W = GetScreenWidth();
    int H = GetScreenHeight();
    int is_card = ((g_m.save.game_mode == BC_MODE_MORSE || g_m.save.game_mode == BC_MODE_PANGRAM) && g_m.save.morse_key_mode == 3u);
    float top_h = 74.0f; /* 52px bar + 22px Fever strip */
    float dock_h = is_card ? 302.0f : 158.0f;
    float scope_h = (g_m.save.game_mode == BC_MODE_MORSE || g_m.save.game_mode == BC_MODE_MORSE_RX || g_m.save.game_mode == BC_MODE_PANGRAM) ? 92.0f : 0.0f;
    float field_y = top_h;
    float field_h = (float)H - top_h - dock_h - scope_h - 10.0f;
    if (field_h < 200.0f) field_h = 200.0f;
    int fw_i = W > 64 ? W : 64;
    int fh_i = (int)field_h > 64 ? (int)field_h : 64;
    if (fw_i != rt_w || fh_i != rt_h) {
      UnloadRenderTexture(field_rt);
      UnloadRenderTexture(bloom_a);
      UnloadRenderTexture(bloom_b);
      field_rt = LoadRenderTexture(fw_i, fh_i);
      bloom_a  = LoadRenderTexture(fw_i / 2, fh_i / 2);
      bloom_b  = LoadRenderTexture(fw_i / 2, fh_i / 2);
      SetTextureFilter(bloom_a.texture, TEXTURE_FILTER_BILINEAR);
      SetTextureFilter(bloom_b.texture, TEXTURE_FILTER_BILINEAR);
      rt_w = fw_i;
      rt_h = fh_i;
    }

    float sx = (float)fw_i / BC_FIELD_W;
    float sy = (float)fh_i / g_m.field_h;
    float shx = 0.0f, shy = 0.0f;
    if (g_m.shake_ms > 0.0f) {
      shx = ((float)(rand() % 100) / 50.0f - 1.0f) * g_m.shake_mag;
      shy = ((float)(rand() % 100) / 50.0f - 1.0f) * g_m.shake_mag;
    }

    float u_time = (float)GetTime();
    float u_fever = g_m.postfx.fever_amt;
    float u_freeze = g_m.postfx.freeze_amt;
    float u_beat = g_m.postfx.beat_pulse;
    float u_boss = g_m.postfx.boss_amt;
    float kp_vec[3] = { g_key_pulse_x, g_key_pulse, g_key_pulse_hue };
    float bg_res[2] = { (float)fw_i, (float)fh_i };
    SetShaderValue(sh_bg, loc_bg_res,    bg_res,    SHADER_UNIFORM_VEC2);
    SetShaderValue(sh_bg, loc_bg_time,   &u_time,   SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_bg, loc_bg_fever,  &u_fever,  SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_bg, loc_bg_freeze, &u_freeze, SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_bg, loc_bg_beat,   &u_beat,   SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_bg, loc_bg_boss,   &u_boss,   SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_bg, loc_bg_kp,     kp_vec,    SHADER_UNIFORM_VEC3);

    /* ---------- PASS 1: SCENE INTO FULL-RES field_rt ---------- */
    BeginTextureMode(field_rt);
    ClearBackground((Color){ 6, 4, 18, 255 });

    BeginShaderMode(sh_bg);
    DrawRectangle(0, 0, fw_i, fh_i, WHITE);
    EndShaderMode();

    /* Additive HDR Shockwave Rings, Multi-Pass Lasers & Star-Spark Particles */
    BeginBlendMode(BLEND_ADDITIVE);
    for (uint32_t i = 0; i < BC_MAX_RINGS; i++) {
      if (!g_m.rings[i].active || g_m.rings[i].life_ms <= 0.0f || g_m.rings[i].max_ms <= 0.0f) continue;
      float t = 1.0f - g_m.rings[i].life_ms / g_m.rings[i].max_ms;
      float rad = g_m.rings[i].max_r * t * sx;
      float rx = g_m.rings[i].x * sx + shx;
      float ry = g_m.rings[i].y * sy + shy;
      Color c_outer = rgba_u32(g_m.rings[i].color_rgba, (uint8_t)((1.0f - t) * 155.0f));
      Color c_core  = rgba_u32(g_m.rings[i].color_rgba, (uint8_t)((1.0f - t) * 255.0f));
      DrawRing((Vector2){ rx, ry }, rad - 8.0f, rad + 8.0f, 0, 360, 48, c_outer);
      DrawRing((Vector2){ rx, ry }, rad - 2.0f, rad + 2.0f, 0, 360, 48, c_core);
    }

    for (uint32_t i = 0; i < BC_MAX_LASERS; i++) {
      if (!g_m.lasers[i].active || g_m.lasers[i].life_ms <= 0.0f || g_m.lasers[i].max_ms <= 0.0f) continue;
      float t = g_m.lasers[i].life_ms / g_m.lasers[i].max_ms;
      Vector2 p1 = { g_m.lasers[i].x1 * sx + shx, g_m.lasers[i].y1 * sy + shy };
      Vector2 p2 = { g_m.lasers[i].x2 * sx + shx, g_m.lasers[i].y2 * sy + shy };
      Color c_halo = rgba_u32(g_m.lasers[i].color_rgba, (uint8_t)(t * 115.0f));
      Color c_mid  = rgba_u32(g_m.lasers[i].color_rgba, (uint8_t)(t * 240.0f));
      Color c_hot  = { 255, 255, 255, (uint8_t)(t * 255.0f) };
      DrawLineEx(p1, p2, 20.0f * t + 5.0f, c_halo);
      DrawLineEx(p1, p2,  8.0f * t + 2.5f, c_mid);
      DrawLineEx(p1, p2,  3.0f * t + 1.2f, c_hot);
      DrawCircle((int)p2.x, (int)p2.y, 16.0f * t + 4.0f, c_halo);
      DrawCircle((int)p2.x, (int)p2.y,  6.0f * t + 2.0f, c_hot);
    }

    for (uint32_t i = 0; i < BC_MAX_PARTICLES; i++) {
      const bc_particle_t *pt = &g_m.particles[i];
      if (!pt->active || pt->life_ms <= 0.0f || pt->max_ms <= 0.0f) continue;
      float t = pt->life_ms / pt->max_ms;
      float px_c = pt->x * sx + shx;
      float py_c = pt->y * sy + shy;
      float rad = pt->r * t * 1.45f;
      Color c_halo = rgba_u32(pt->color_rgba, (uint8_t)(t * 120.0f));
      Color c_core = rgba_u32(pt->color_rgba, (uint8_t)(t * 255.0f));
      DrawCircle((int)px_c, (int)py_c, rad * 2.6f, c_halo);
      draw_star_spark(px_c, py_c, rad * 1.4f, pt->rot, c_core);
      DrawLineEx((Vector2){ px_c, py_c }, (Vector2){ px_c - pt->vx * 0.028f, py_c - pt->vy * 0.028f }, rad * 0.85f, c_core);
    }
    EndBlendMode();

    /* Quick Fox Scrolling Ticker Ribbon */
    if (g_m.save.game_mode == BC_MODE_PANGRAM && g_m.pangram_len > 0u) {
      uint32_t dIdx = g_m.pangram_idx % 12u;
      char banner[96];
      const char *wpm_lbl = (g_m.save.morse_speed == 0u) ? "8 WPM" : (g_m.save.morse_speed == 2u ? "22 WPM" : "13 WPM");
      if (g_m.save.pangram_pacer) snprintf(banner, sizeof(banner), "DRILL %u/12  |  PACER %s  |  %u LIVES", dIdx + 1u, wpm_lbl, g_m.shields);
      else snprintf(banner, sizeof(banner), "DRILL %u/12  |  %s  |  %u LIVES", dIdx + 1u, k_drill_titles[dIdx], g_m.shields);
      Rectangle pill = { (float)fw_i * 0.5f - 220.0f, 14.0f, 440.0f, 36.0f };
      DrawRectangleRounded(pill, 0.45f, 8, (Color){ 10, 6, 26, 225 });
      DrawRectangleRoundedLinesEx(pill, 0.45f, 8, 1.8f, (Color){ 0, 240, 255, 155 });
      ui_text_centered(banner, pill.x + pill.width * 0.5f, pill.y + 14.0f, 15, (Color){ 255, 228, 125, 255 });
      float prog = (float)g_m.pangram_pos / (float)(g_m.pangram_len > 0u ? g_m.pangram_len : 1u);
      DrawRectangle((int)(pill.x + 18), (int)(pill.y + pill.height - 6), (int)(pill.width - 36), 3, (Color){ 255, 255, 255, 40 });
      DrawRectangle((int)(pill.x + 18), (int)(pill.y + pill.height - 6), (int)((pill.width - 36) * prog), 3, (Color){ 0, 255, 115, 255 });

      float cell_w = 78.0f;
      float space_w = 36.0f;
      float char_x[64];
      float cur = 0.0f;
      for (uint32_t i = 0; i < g_m.pangram_len && i < 64u; i++) {
        float step = (g_m.pangram_text[i] == ' ') ? space_w : cell_w;
        char_x[i] = cur + step * 0.5f;
        cur += step;
      }
      float pacer_px = cur;
      if (g_m.pangram_len > 0u) {
        float pp = g_m.pangram_pacer_pos;
        if (pp < 0.0f) pp = 0.0f;
        if (pp > (float)g_m.pangram_len) pp = (float)g_m.pangram_len;
        uint32_t pi = (uint32_t)pp;
        if (pi >= g_m.pangram_len) pi = g_m.pangram_len - 1u;
        float pf = pp - (float)pi;
        float x0 = char_x[pi];
        float x1 = (pi + 1u < g_m.pangram_len) ? char_x[pi + 1u] : cur;
        pacer_px = x0 + (x1 - x0) * pf;
      }
      float cur_px = (g_m.pangram_pos < g_m.pangram_len) ? char_x[g_m.pangram_pos] : cur;
      float tgt_scroll = (g_m.save.pangram_pacer && pacer_px > cur_px) ? pacer_px : cur_px;
      if (!g_scroll_init) { g_scroll_x = tgt_scroll; g_scroll_init = 1; }
      else g_scroll_x += (tgt_scroll - g_scroll_x) * (g_m.save.pangram_pacer ? 0.34f : 0.22f);

      float focus_x = (float)fw_i * 0.34f;
      float rib_y = (float)fh_i * 0.48f;
      DrawRectangle(0, (int)(rib_y - 60), fw_i, 120, (Color){ 8, 5, 24, 185 });
      DrawLine(0, (int)(rib_y - 60), fw_i, (int)(rib_y - 60), (Color){ 0, 240, 255, 95 });
      DrawLine(0, (int)(rib_y + 60), fw_i, (int)(rib_y + 60), (Color){ 0, 240, 255, 95 });

      for (uint32_t i = 0; i < g_m.pangram_len; i++) {
        uint8_t ch = g_m.pangram_text[i];
        if (ch == ' ') continue;
        float x = focus_x + (char_x[i] - g_scroll_x) + shx;
        if (x < -90.0f || x > (float)fw_i + 90.0f) continue;
        int is_cur = (i == g_m.pangram_pos);
        int is_done = (i < g_m.pangram_pos);

        if (is_cur) {
          BeginBlendMode(BLEND_ADDITIVE);
          DrawRectangleRounded((Rectangle){ x - 44, rib_y - 56, 88, 112 }, 0.24f, 8, (Color){ 0, 240, 255, 72 });
          EndBlendMode();
          Rectangle box = { x - 36, rib_y - 50, 72, 100 };
          DrawRectangleRounded(box, 0.22f, 8, (Color){ 10, 52, 78, 195 });
          DrawRectangleRounded((Rectangle){ box.x + 6, box.y + 4, box.width - 12, 18 }, 0.5f, 4, (Color){ 255, 255, 255, 38 });
          DrawRectangleRoundedLinesEx(box, 0.22f, 8, 2.8f, (Color){ 0, 255, 245, 255 });
        }
        char s[2] = { (char)ch, '\0' };
        float fs = is_cur ? 42.0f : 32.0f;
        Color tc = is_done ? (Color){ 0, 255, 115, 155 } : (is_cur ? WHITE : (Color){ 200, 215, 245, 220 });
        ui_text_centered(s, x, rib_y - 16.0f, fs, tc);

        draw_morse_glyphs(ch, x, rib_y + 28.0f, is_cur ? 8.2f : 6.0f,
                          is_cur ? g_m.morse_len : 0u,
                          is_cur ? g_m.morse_buf : NULL,
                          is_done ? (Color){ 0, 255, 115, 130 } : (is_cur ? (Color){ 255, 225, 95, 255 } : (Color){ 115, 220, 255, 190 }),
                          is_cur);
      }
      if (g_m.save.pangram_pacer) {
        float px_bar = focus_x + (pacer_px - g_scroll_x) + shx;
        BeginBlendMode(BLEND_ADDITIVE);
        DrawLineEx((Vector2){ px_bar, rib_y - 60.0f }, (Vector2){ px_bar, rib_y + 60.0f }, 8.0f, (Color){ 255, 55, 175, 130 });
        EndBlendMode();
        DrawLineEx((Vector2){ px_bar, rib_y - 60.0f }, (Vector2){ px_bar, rib_y + 60.0f }, 2.6f, (Color){ 255, 230, 110, 255 });
        ui_text_centered("ITU PACER", px_bar, rib_y - 72.0f, 12, (Color){ 255, 230, 110, 255 });
      }
    } else if (g_m.save.game_mode == BC_MODE_SHIFT) {
      char tgt_txt[64];
      snprintf(tgt_txt, sizeof(tgt_txt), "TARGET OR MASK: 0x%02X (%u)", g_m.shift_target, g_m.shift_target);
      ui_text_centered(tgt_txt, (float)fw_i * 0.5f, 24.0f, 20, (Color){ 0, 255, 230, 255 });
      for (uint32_t r = 0; r < g_m.shift_row_count; r++) {
        float ry = 60.0f + (float)r * 64.0f;
        int sel = (r == g_m.shift_sel);
        Rectangle rr = { (float)fw_i * 0.12f, ry, (float)fw_i * 0.76f, 50.0f };
        DrawRectangleRounded(rr, 0.22f, 6, sel ? (Color){ 32, 26, 72, 235 } : (Color){ 16, 14, 42, 210 });
        DrawRectangleRoundedLinesEx(rr, 0.22f, 6, sel ? 2.5f : 1.2f,
                                    sel ? (Color){ 0, 255, 235, 255 } : (Color){ 90, 110, 175, 130 });
        char lbl[16];
        snprintf(lbl, sizeof(lbl), "x%u", r + 1u);
        ui_text_centered(lbl, rr.x + 30.0f, rr.y + 25.0f, 18, WHITE);
        for (int b = 7; b >= 0; b--) {
          int bit = (int)((g_m.shift_rows[r].value >> b) & 1u);
          int tbit = (int)((g_m.shift_rows[r].target_mask >> b) & 1u);
          float bx = rr.x + 68.0f + (float)(7 - b) * ((rr.width - 86.0f) / 8.0f);
          Rectangle br = { bx, rr.y + 8.0f, 42.0f, 34.0f };
          DrawRectangleRounded(br, 0.25f, 4, bit ? rgba_u32(g_m.shift_rows[r].color_rgba, 230) : (Color){ 18, 22, 40, 255 });
          if (tbit) DrawRectangleRoundedLinesEx(br, 0.25f, 4, 2.2f, (Color){ 255, 225, 80, 250 });
          ui_text_centered(bit ? "1" : "0", br.x + br.width * 0.5f, br.y + br.height * 0.5f, 17, WHITE);
        }
      }
    } else {
      /* Glossy Candy-Neon Packets with Lock-On Brackets */
      uint32_t active_tgt = bc_active_target_id(&g_m);
      for (uint32_t i = 0; i < BC_MAX_PACKETS; i++) {
        const bc_packet_t *p = &g_m.packets[i];
        if ((p->flags & BC_PKT_ACTIVE) == 0u) continue;
        float lane_x = ((float)p->lane + 0.5f) * (BC_FIELD_W / (float)BC_LANES);
        float px_c = lane_x * sx + shx;
        float py_c = p->y * sy + shy;
        float pw = 108.0f;
        float ph = 64.0f;
        Rectangle pr = { px_c - pw * 0.5f, py_c - ph * 0.5f, pw, ph };
        int is_tgt = (p->id == active_tgt);
        Color col = is_tgt ? (Color){ 0, 255, 245, 255 } : (Color){ 255, 208, 72, 255 };
        Color body = is_tgt ? (Color){ 16, 175, 205, 238 } : (Color){ 152, 110, 28, 236 };
        Color inner_b = is_tgt ? (Color){ 10, 118, 152, 245 } : (Color){ 112, 78, 18, 242 };

        /* Tight layered neon outer rim glow (feeds GPU HDR bloom without muddy halo box) */
        BeginBlendMode(BLEND_ADDITIVE);
        DrawRectangleRoundedLinesEx((Rectangle){ pr.x - 4, pr.y - 4, pr.width + 8, pr.height + 8 },
                                    0.32f, 10, is_tgt ? 7.0f : 4.5f,
                                    (Color){ col.r, col.g, col.b, is_tgt ? 95 : 52 });
        if (is_tgt) {
          DrawRectangleRoundedLinesEx((Rectangle){ pr.x - 9, pr.y - 9, pr.width + 18, pr.height + 18 },
                                      0.36f, 10, 4.0f, (Color){ 0, 245, 255, 55 });
        }
        EndBlendMode();

        /* Candy-neon pill body + subtle inner depth */
        DrawRectangleRounded(pr, 0.30f, 10, body);
        DrawRectangleRounded((Rectangle){ pr.x + 3, pr.y + ph * 0.42f, pr.width - 6, ph * 0.52f }, 0.28f, 8, inner_b);
        /* Thin crisp top glass specular edge (never washes out the letter) */
        DrawRectangleRounded((Rectangle){ pr.x + 12, pr.y + 3, pr.width - 24, 3.5f }, 0.5f, 4, (Color){ 255, 255, 255, 115 });
        DrawRectangleRoundedLinesEx(pr, 0.30f, 10, is_tgt ? 3.2f : 2.4f, col);

        /* Corner lock-on brackets for active target */
        if (is_tgt) {
          float b = 13.0f, pad = 7.0f;
          Color lc = { 120, 255, 255, 255 };
          DrawLineEx((Vector2){ pr.x - pad, pr.y - pad }, (Vector2){ pr.x - pad + b, pr.y - pad }, 3.0f, lc);
          DrawLineEx((Vector2){ pr.x - pad, pr.y - pad }, (Vector2){ pr.x - pad, pr.y - pad + b }, 3.0f, lc);
          DrawLineEx((Vector2){ pr.x + pr.width + pad, pr.y - pad }, (Vector2){ pr.x + pr.width + pad - b, pr.y - pad }, 3.0f, lc);
          DrawLineEx((Vector2){ pr.x + pr.width + pad, pr.y - pad }, (Vector2){ pr.x + pr.width + pad, pr.y - pad + b }, 3.0f, lc);
          DrawLineEx((Vector2){ pr.x - pad, pr.y + pr.height + pad }, (Vector2){ pr.x - pad + b, pr.y + pr.height + pad }, 3.0f, lc);
          DrawLineEx((Vector2){ pr.x - pad, pr.y + pr.height + pad }, (Vector2){ pr.x - pad, pr.y + pr.height + pad - b }, 3.0f, lc);
          DrawLineEx((Vector2){ pr.x + pr.width + pad, pr.y + pr.height + pad }, (Vector2){ pr.x + pr.width + pad - b, pr.y + pr.height + pad }, 3.0f, lc);
          DrawLineEx((Vector2){ pr.x + pr.width + pad, pr.y + pr.height + pad }, (Vector2){ pr.x + pr.width + pad, pr.y + pr.height + pad - b }, 3.0f, lc);
        }

        if (g_m.save.game_mode == BC_MODE_MORSE) {
          char chs[2] = { (char)p->val, '\0' };
          ui_text_outlined(chs, px_c, py_c - 10.0f, 32, WHITE, (Color){ 10, 8, 22, 245 });
          draw_morse_glyphs(p->val, px_c, py_c + 17.0f, 7.2f,
                            is_tgt ? g_m.morse_len : 0u, is_tgt ? g_m.morse_buf : NULL,
                            (Color){ 0, 245, 255, 255 }, is_tgt);
        } else if (g_m.save.game_mode == BC_MODE_MORSE_RX) {
          ui_text_outlined("?", px_c, py_c, 34, col, (Color){ 10, 8, 22, 245 });
        } else {
          char vs[24];
          snprintf(vs, sizeof(vs), "%u", p->val);
          ui_text_outlined(vs, px_c, py_c, 30, WHITE, (Color){ 10, 8, 22, 245 });
        }
      }
    }

    /* Floating Callouts */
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
        float fx = fl->x * sx;
        float fy = fl->y * sy;
        ui_text_centered(msg, fx + 2, fy + 2, 25, (Color){ 0, 0, 0, (uint8_t)(t * 200.0f) });
        ui_text_centered(msg, fx, fy, 25, c);
      }
    }
    EndTextureMode();

    /* ---------- PASS 2: BRIGHT EXTRACT -> HALF-RES bloom_a ---------- */
    int bw = bloom_a.texture.width;
    int bh = bloom_a.texture.height;
    BeginTextureMode(bloom_a);
    ClearBackground(BLACK);
    BeginShaderMode(sh_bright);
    DrawTexturePro(field_rt.texture,
                   (Rectangle){ 0, 0, (float)rt_w, -(float)rt_h },
                   (Rectangle){ 0, 0, (float)bw, (float)bh },
                   (Vector2){ 0, 0 }, 0.0f, WHITE);
    EndShaderMode();
    EndTextureMode();

    /* ---------- PASS 3: HORIZONTAL 9-TAP GAUSSIAN BLUR -> bloom_b ---------- */
    float dir_h[2] = { 1.0f / (float)bw, 0.0f };
    SetShaderValue(sh_blur, loc_blur_dir, dir_h, SHADER_UNIFORM_VEC2);
    BeginTextureMode(bloom_b);
    ClearBackground(BLACK);
    BeginShaderMode(sh_blur);
    DrawTextureRec(bloom_a.texture, (Rectangle){ 0, 0, (float)bw, -(float)bh }, (Vector2){ 0, 0 }, WHITE);
    EndShaderMode();
    EndTextureMode();

    /* ---------- PASS 4: VERTICAL 9-TAP GAUSSIAN BLUR -> bloom_a ---------- */
    float dir_v[2] = { 0.0f, 1.0f / (float)bh };
    SetShaderValue(sh_blur, loc_blur_dir, dir_v, SHADER_UNIFORM_VEC2);
    BeginTextureMode(bloom_a);
    ClearBackground(BLACK);
    BeginShaderMode(sh_blur);
    DrawTextureRec(bloom_b.texture, (Rectangle){ 0, 0, (float)bw, -(float)bh }, (Vector2){ 0, 0 }, WHITE);
    EndShaderMode();
    EndTextureMode();

    /* ---------- PASS 5: FINAL COMPOSITE (ACES + BLOOM + SHOCKWAVE + CHROMA) ---------- */
    BeginDrawing();
    ClearBackground((Color){ 8, 6, 20, 255 });

    float pf_spos[2] = { g_m.postfx.shock_x, 1.0f - g_m.postfx.shock_y };
    float pf_st = g_m.postfx.shock_t;
    float pf_ch = g_m.postfx.chroma_amt;
    float pf_fl = g_m.postfx.flash_amt;
    SetShaderValue(sh_post, loc_pf_spos,   pf_spos,  SHADER_UNIFORM_VEC2);
    SetShaderValue(sh_post, loc_pf_st,     &pf_st,   SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_post, loc_pf_chroma, &pf_ch,   SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_post, loc_pf_flash,  &pf_fl,   SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_post, loc_pf_fever,  &u_fever, SHADER_UNIFORM_FLOAT);
    SetShaderValue(sh_post, loc_pf_beat,   &u_beat,  SHADER_UNIFORM_FLOAT);

    BeginShaderMode(sh_post);
    SetShaderValueTexture(sh_post, loc_pf_bloom, bloom_a.texture);
    DrawTextureRec(field_rt.texture, (Rectangle){ 0, 0, (float)rt_w, -(float)rt_h }, (Vector2){ 0, field_y }, WHITE);
    EndShaderMode();

    /* ---------- TOP HUD BAR + FEVER STRIP ---------- */
    DrawRectangle(0, 0, W, (int)top_h, (Color){ 14, 10, 32, 250 });
    DrawLine(0, 52, W, 52, (Color){ 255, 255, 255, 22 });
    DrawLine(0, (int)top_h, W, (int)top_h, (Color){ 0, 240, 255, 85 });

    float px = 12.0f;
    if (draw_pill((Rectangle){ px, 9, 114, 34 }, k_mode_names[g_m.save.game_mode % 5u],
                  (Color){ 28, 20, 66, 255 }, (Color){ 0, 240, 255, 225 }, WHITE, 14)) {
      bc_set_game_mode(&g_m, (g_m.save.game_mode + 1u) % 5u);
      bc_start_run(&g_m);
      g_scroll_init = 0;
      persist_save(&g_m);
    }
    px += 122.0f;

    if (draw_pill((Rectangle){ px, 9, 108, 34 }, k_speed_names[g_m.save.morse_speed % 3u],
                  (Color){ 16, 46, 56, 255 }, (Color){ 0, 255, 165, 225 }, (Color){ 190, 255, 235, 255 }, 14)) {
      bc_set_morse_speed(&g_m, (g_m.save.morse_speed + 1u) % 3u);
      persist_save(&g_m);
    }
    px += 116.0f;

    if (draw_pill((Rectangle){ px, 9, 78, 34 }, k_keyer_names[g_m.save.morse_key_mode % 4u],
                  (Color){ 54, 38, 16, 255 }, (Color){ 255, 212, 75, 235 }, (Color){ 255, 235, 150, 255 }, 14)) {
      bc_toggle_morse_key_mode(&g_m);
      persist_save(&g_m);
    }
    px += 86.0f;

    if (draw_pill((Rectangle){ px, 9, 96, 34 }, g_m.save.itu_strict_mode ? "ITU-R" : "ARCADE",
                  (Color){ 48, 16, 60, 255 }, (Color){ 255, 90, 225, 225 }, (Color){ 255, 195, 245, 255 }, 14)) {
      g_m.save.itu_strict_mode = g_m.save.itu_strict_mode ? 0u : 1u;
      persist_save(&g_m);
    }
    px += 104.0f;

    if (g_m.save.game_mode == BC_MODE_PANGRAM) {
      char dbtn[32];
      snprintf(dbtn, sizeof(dbtn), "DRILL %u/12 >", (g_m.pangram_idx % 12u) + 1u);
      if (draw_pill((Rectangle){ px, 9, 112, 34 }, dbtn,
                    (Color){ 36, 24, 58, 255 }, (Color){ 255, 220, 90, 235 }, (Color){ 255, 238, 145, 255 }, 13)) {
        bc_pangram_next(&g_m);
        g_scroll_init = 0;
      }
      px += 118.0f;
      if (draw_pill((Rectangle){ px, 9, 102, 34 }, g_m.save.pangram_pacer ? "PACER ON" : "PACER OFF",
                    g_m.save.pangram_pacer ? (Color){ 78, 16, 62, 255 } : (Color){ 24, 22, 52, 255 },
                    g_m.save.pangram_pacer ? (Color){ 255, 85, 200, 240 } : (Color){ 115, 130, 190, 180 }, WHITE, 13)) {
        bc_toggle_pangram_pacer(&g_m);
        persist_save(&g_m);
      }
    }

    /* Right HUD: Vector Shields + Combo + Score */
    char stat[64];
    snprintf(stat, sizeof(stat), "%ux   SCORE %u", g_m.combo, g_m.score);
    float sw = ui_measure(stat, 18);
    ui_text(stat, (float)W - sw - 16.0f, 17.0f, 18, (Color){ 240, 248, 255, 255 });
    for (uint32_t s = 0; s < g_m.max_shields && s < 5u; s++) {
      draw_shield_icon((float)W - sw - 36.0f - (float)(g_m.max_shields - 1u - s) * 22.0f, 26.0f, s < g_m.shields);
    }

    /* Fever Strip */
    float f_pct = g_m.fever_ms > 0.0f ? 1.0f : (g_m.fever / 100.0f);
    if (f_pct > 1.0f) f_pct = 1.0f;
    DrawRectangle(0, 53, (int)((float)W * f_pct), 20,
                  g_m.fever_ms > 0.0f ? (Color){ 255, 55, 165, 120 } : (Color){ 255, 145, 35, 65 });
    char ft[64];
    if (g_m.fever_ms > 0.0f) snprintf(ft, sizeof(ft), "SUGAR FEVER ACTIVE  |  2x SCORE!  (%.1fs)", g_m.fever_ms / 1000.0f);
    else snprintf(ft, sizeof(ft), "FEVER %u%%", (unsigned)g_m.fever);
    ui_text_centered(ft, (float)W * 0.5f, 63.0f, 12,
                     g_m.fever_ms > 0.0f ? (Color){ 255, 235, 130, 255 } : (Color){ 220, 210, 245, 215 });

    /* Live Rolling RF Oscilloscope */
    if (scope_h > 0.0f) {
      draw_rf_scope(&g_m, (Rectangle){ 12.0f, field_y + field_h + 5.0f, (float)W - 24.0f, scope_h });
    }

    /* Bottom Dock */
    float dy = (float)H - dock_h;
    DrawRectangle(0, (int)dy, W, (int)dock_h, (Color){ 11, 9, 26, 252 });
    DrawLine(0, (int)dy, W, (int)dy, (Color){ 0, 240, 255, 70 });

    if (g_m.save.game_mode == BC_MODE_MORSE || g_m.save.game_mode == BC_MODE_PANGRAM) {
      float pad_y = dy + 12.0f;
      if (is_card) {
        draw_morse_card_pcb(&g_m, (Rectangle){ (float)W * 0.5f - 215.0f, dy + 8.0f, 430.0f, 212.0f });
        pad_y = dy + 228.0f;
      }

      if (bc_morse_is_straight_key(&g_m) && !is_card) {
        Rectangle skr = { 24.0f, pad_y + 6.0f, (float)W - 48.0f, dock_h - 44.0f };
        int hov = CheckCollisionPointRec(GetMousePosition(), skr);
        int held = straight_down || (hov && IsMouseButtonDown(MOUSE_BUTTON_LEFT));
        DrawRectangleRounded(skr, 0.24f, 12, held ? (Color){ 245, 180, 35, 255 } : (Color){ 54, 38, 18, 255 });
        DrawRectangleRoundedLinesEx(skr, 0.24f, 12, 2.6f, (Color){ 255, 218, 85, 255 });
        ui_text_centered("STRAIGHT KEY   [HOLD SPACE]", skr.x + skr.width * 0.5f, skr.y + skr.height * 0.42f, 20, WHITE);
        ui_text_centered("SHORT TAP = DIT   |   LONG HOLD = DAH", skr.x + skr.width * 0.5f, skr.y + skr.height * 0.68f, 13, (Color){ 255, 235, 175, 220 });
        if (hov && IsMouseButtonPressed(MOUSE_BUTTON_LEFT)) { straight_down = 1; g_key_pulse = 1.0f; g_key_pulse_x = 0.5f; g_key_pulse_hue = 0.13f; bc_morse_key_down(&g_m); cw_audio_set_key_down(1); cw_audio_drain(&g_m); }
        if (straight_down && IsMouseButtonReleased(MOUSE_BUTTON_LEFT)) { straight_down = 0; bc_morse_key_up(&g_m); cw_audio_set_key_down(0); cw_audio_drain(&g_m); }
      } else {
        float ph = is_card ? 58.0f : (dock_h - 44.0f);
        float pw = ((float)W - 60.0f) * 0.5f;
        if (draw_cw_paddle((Rectangle){ 20.0f, pad_y, pw, ph }, 0, "DIT", "Z  /  .  /  LEFT  /  J", g_dit_flash)) {
          g_key_pulse = 1.0f; g_key_pulse_x = 0.25f; g_key_pulse_hue = 0.52f; g_dit_flash = 1.0f;
          bc_morse_tap(&g_m, 0u);
          cw_audio_drain(&g_m);
        }
        if (draw_cw_paddle((Rectangle){ 40.0f + pw, pad_y, pw, ph }, 1, "DAH", "X  /  -  /  RIGHT  /  K", g_dah_flash)) {
          g_key_pulse = 1.0f; g_key_pulse_x = 0.75f; g_key_pulse_hue = 0.86f; g_dah_flash = 1.0f;
          bc_morse_tap(&g_m, 1u);
          cw_audio_drain(&g_m);
        }
      }

      if (!is_card) {
        ui_text_centered("M: MODE   |   S: SPEED   |   C: PAD/KEY/CARD   |   I: ITU-R   |   TAB: SKIP DRILL   |   F11: FULLSCREEN",
                         (float)W * 0.5f, (float)H - 14.0f, 12, (Color){ 145, 170, 220, 210 });
      }
    } else if (g_m.save.game_mode == BC_MODE_SHIFT) {
      float pw = ((float)W - 72.0f) / 3.0f;
      if (draw_pill((Rectangle){ 20, dy + 24, pw, 92 }, "< ROL / SHL  [LEFT]", (Color){ 10, 78, 138, 255 }, (Color){ 0, 240, 255, 255 }, WHITE, 16))
        bc_shift_slide(&g_m, g_m.shift_sel, -1);
      if (draw_pill((Rectangle){ 36 + pw, dy + 24, pw, 92 }, "FUSE (OR)  [SPACE]", (Color){ 105, 82, 16, 255 }, (Color){ 255, 225, 75, 255 }, WHITE, 16))
        bc_shift_fuse(&g_m);
      if (draw_pill((Rectangle){ 52 + pw * 2, dy + 24, pw, 92 }, "ROR / SHR >  [RIGHT]", (Color){ 135, 18, 98, 255 }, (Color){ 255, 70, 215, 255 }, WHITE, 16))
        bc_shift_slide(&g_m, g_m.shift_sel, 1);
    } else if (g_m.save.game_mode == BC_MODE_MORSE_RX) {
      float cw = ((float)W - 84.0f) / 4.0f;
      for (uint32_t i = 0; i < g_m.rx_choice_count && i < 4u; i++) {
        char btxt[16];
        snprintf(btxt, sizeof(btxt), "[%u]   %c", i + 1u, (char)g_m.rx_choices[i]);
        if (draw_pill((Rectangle){ 20 + i * (cw + 14), dy + 24, cw, 92 }, btxt,
                      (Color){ 24, 36, 74, 255 }, (Color){ 0, 240, 255, 230 }, WHITE, 20)) {
          bc_morse_rx_guess(&g_m, g_m.rx_choices[i]);
        }
      }
    } else {
      float pw = ((float)W - 60.0f) * 0.5f;
      if (draw_pill((Rectangle){ 20, dy + 24, pw, 92 }, "0   [KEY 0]", (Color){ 20, 42, 84, 255 }, (Color){ 0, 240, 255, 230 }, WHITE, 22))
        bc_type_bit(&g_m, 0u);
      if (draw_pill((Rectangle){ 40 + pw, dy + 24, pw, 92 }, "1   [KEY 1]", (Color){ 95, 24, 108, 255 }, (Color){ 255, 80, 225, 230 }, WHITE, 22))
        bc_type_bit(&g_m, 1u);
    }

    EndDrawing();
  }

  persist_save(&g_m);
  UnloadRenderTexture(field_rt);
  UnloadRenderTexture(bloom_a);
  UnloadRenderTexture(bloom_b);
  UnloadShader(sh_bg);
  UnloadShader(sh_bright);
  UnloadShader(sh_blur);
  UnloadShader(sh_post);
  if (g_has_font) UnloadFont(g_font);
  cw_audio_shutdown();
  CloseWindow();
  return 0;
}
