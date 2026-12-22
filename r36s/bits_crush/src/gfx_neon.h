#ifndef GFX_NEON_H
#define GFX_NEON_H

/* High-craft 640x480 ARGB8888 neon synthwave & additive bloom renderer for R36S.
 * Runs at locked 60 FPS on RK3326 (Cortex-A35) with zero external font/image dependencies. */

#include <math.h>
#include <stdint.h>
#include <string.h>

#define FB_W 640
#define FB_H 480

static uint32_t g_fb[FB_W * FB_H];

static inline uint32_t rgba(uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
  return ((uint32_t)a << 24) | ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
}

static inline void blend_px(int x, int y, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
  if ((unsigned)x >= FB_W || (unsigned)y >= FB_H || a == 0) return;
  uint32_t *dst = &g_fb[y * FB_W + x];
  if (a == 255) { *dst = rgba(r, g, b, 255); return; }
  uint32_t d = *dst;
  uint32_t dr = (d >> 16) & 255, dg = (d >> 8) & 255, db = d & 255;
  uint32_t ia = 255u - a;
  uint32_t nr = (r * a + dr * ia) >> 8;
  uint32_t ng = (g * a + dg * ia) >> 8;
  uint32_t nb = (b * a + db * ia) >> 8;
  *dst = 0xFF000000u | (nr << 16) | (ng << 8) | nb;
}

static inline void add_px(int x, int y, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
  if ((unsigned)x >= FB_W || (unsigned)y >= FB_H || a == 0) return;
  uint32_t *dst = &g_fb[y * FB_W + x];
  uint32_t d = *dst;
  uint32_t dr = ((d >> 16) & 255) + ((r * a) >> 8);
  uint32_t dg = ((d >> 8) & 255) + ((g * a) >> 8);
  uint32_t db = (d & 255) + ((b * a) >> 8);
  if (dr > 255) dr = 255;
  if (dg > 255) dg = 255;
  if (db > 255) db = 255;
  *dst = 0xFF000000u | (dr << 16) | (dg << 8) | db;
}

static void draw_rect_alpha(int x, int y, int w, int h, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
  int x0 = x < 0 ? 0 : x, y0 = y < 0 ? 0 : y;
  int x1 = x + w > FB_W ? FB_W : x + w;
  int y1 = y + h > FB_H ? FB_H : y + h;
  for (int py = y0; py < y1; py++) {
    for (int px = x0; px < x1; px++) {
      blend_px(px, py, r, g, b, a);
    }
  }
}

/* Anti-aliased SDF glowing rounded rectangle (card / button) */
static void draw_neon_card(
    float cx, float cy, float hw, float hh, float rad,
    uint8_t br, uint8_t bg, uint8_t bb,
    uint8_t ir, uint8_t ig, uint8_t ib,
    float glow_sz, float glow_strength)
{
  int x0 = (int)floorf(cx - hw - glow_sz - 2.0f);
  int x1 = (int)ceilf(cx + hw + glow_sz + 2.0f);
  int y0 = (int)floorf(cy - hh - glow_sz - 2.0f);
  int y1 = (int)ceilf(cy + hh + glow_sz + 2.0f);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > FB_W) x1 = FB_W;
  if (y1 > FB_H) y1 = FB_H;

  float bx = hw - rad;
  float by = hh - rad;
  if (bx < 0.0f) bx = 0.0f;
  if (by < 0.0f) by = 0.0f;

  for (int py = y0; py < y1; py++) {
    float dy = fabsf((float)py + 0.5f - cy) - by;
    float qy = dy > 0.0f ? dy : 0.0f;
    float norm_y = ((float)py - (cy - hh)) / (hh * 2.0f);
    if (norm_y < 0.0f) norm_y = 0.0f;
    if (norm_y > 1.0f) norm_y = 1.0f;

    for (int px = x0; px < x1; px++) {
      float dx = fabsf((float)px + 0.5f - cx) - bx;
      float qx = dx > 0.0f ? dx : 0.0f;
      float dist = sqrtf(qx * qx + qy * qy) + fminf(fmaxf(dx, dy), 0.0f) - rad;

      if (dist > glow_sz) continue;
      if (dist > 0.5f) {
        /* Smooth additive outer neon bloom */
        float t = 1.0f - (dist - 0.5f) / glow_sz;
        float ga = t * t * glow_strength * 255.0f;
        if (ga > 255.0f) ga = 255.0f;
        add_px(px, py, br, bg, bb, (uint8_t)ga);
      } else if (dist > -2.4f) {
        /* Glowing crisp rim border + anti-aliased outer edge */
        float cov = 1.0f;
        if (dist > -0.5f) cov = 0.5f - dist;
        /* Top rim is brighter cream-white specular */
        float spec = (1.0f - norm_y) * 0.45f;
        uint8_t rr = (uint8_t)fminf(255.0f, br + (255.0f - br) * spec);
        uint8_t gg = (uint8_t)fminf(255.0f, bg + (255.0f - bg) * spec);
        uint8_t bb2 = (uint8_t)fminf(255.0f, bb + (255.0f - bb) * spec);
        blend_px(px, py, rr, gg, bb2, (uint8_t)(cov * 255.0f));
      } else {
        /* Shaded interior with subtle top gloss */
        float gloss = (norm_y < 0.38f) ? (1.0f - norm_y / 0.38f) * 0.24f : 0.0f;
        uint8_t rr = (uint8_t)fminf(255.0f, ir + br * gloss);
        uint8_t gg = (uint8_t)fminf(255.0f, ig + bg * gloss);
        uint8_t bb2 = (uint8_t)fminf(255.0f, ib + bb * gloss);
        blend_px(px, py, rr, gg, bb2, 232);
      }
    }
  }
}

static void draw_glow_disc(float cx, float cy, float rad, float glow, uint8_t r, uint8_t g, uint8_t b, float alpha) {
  int x0 = (int)floorf(cx - rad - glow - 1);
  int x1 = (int)ceilf(cx + rad + glow + 1);
  int y0 = (int)floorf(cy - rad - glow - 1);
  int y1 = (int)ceilf(cy + rad + glow + 1);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > FB_W) x1 = FB_W;
  if (y1 > FB_H) y1 = FB_H;

  for (int py = y0; py < y1; py++) {
    float dy = (float)py + 0.5f - cy;
    for (int px = x0; px < x1; px++) {
      float dx = (float)px + 0.5f - cx;
      float d = sqrtf(dx * dx + dy * dy);
      if (d <= rad) {
        add_px(px, py, 255, 255, 255, (uint8_t)(alpha * 220.0f));
      } else if (d < rad + glow) {
        float t = 1.0f - (d - rad) / glow;
        add_px(px, py, r, g, b, (uint8_t)(t * t * alpha * 255.0f));
      }
    }
  }
}

static void draw_neon_line(float x0, float y0, float x1, float y1, uint8_t r, uint8_t g, uint8_t b, float alpha, int thick) {
  float dx = x1 - x0, dy = y1 - y0;
  float len = sqrtf(dx * dx + dy * dy);
  int steps = (int)ceilf(len) + 1;
  if (steps < 1) return;
  uint8_t a_core = (uint8_t)fminf(255.0f, alpha * 255.0f);
  uint8_t a_halo = (uint8_t)fminf(255.0f, alpha * 110.0f);
  for (int i = 0; i <= steps; i++) {
    float t = (float)i / (float)steps;
    int px = (int)(x0 + dx * t);
    int py = (int)(y0 + dy * t);
    add_px(px, py, r, g, b, a_core);
    if (thick >= 2) {
      add_px(px - 1, py, r, g, b, a_halo);
      add_px(px + 1, py, r, g, b, a_halo);
      add_px(px, py - 1, r, g, b, a_halo);
      add_px(px, py + 1, r, g, b, a_halo);
    }
    if (thick >= 3) {
      add_px(px, py, 255, 255, 255, a_core);
      for (int ox = -2; ox <= 2; ox++) {
        for (int oy = -2; oy <= 2; oy++) {
          if (ox * ox + oy * oy <= 5) add_px(px + ox, py + oy, r, g, b, (uint8_t)(a_halo >> 1));
        }
      }
    }
  }
}

static void draw_shield_icon(int cx, int cy, int active) {
  uint8_t r = active ? 48 : 55;
  uint8_t g = active ? 232 : 45;
  uint8_t b = active ? 255 : 95;
  for (int dy = -8; dy <= 9; dy++) {
    int hw = (dy < 1) ? 8 : (8 - (dy - 1));
    if (hw < 1) hw = 1;
    for (int dx = -hw; dx <= hw; dx++) {
      int edge = (dy == -8 || dx == -hw || dx == hw || dy == 9);
      if (edge) {
        blend_px(cx + dx, cy + dy, active ? 210 : 90, active ? 250 : 80, 255, 255);
      } else {
        uint8_t rr = (dy < -2 && dx < 0 && active) ? 140 : r;
        uint8_t gg = (dy < -2 && dx < 0 && active) ? 248 : g;
        blend_px(cx + dx, cy + dy, rr, gg, b, active ? 220 : 120);
      }
    }
  }
  if (active) draw_glow_disc((float)cx, (float)cy, 3.0f, 10.0f, 40, 220, 255, 0.35f);
}

/* Crisp 5x7 uppercase + digit + symbol arcade bitmap font, scaled with drop-shadow & glow */
static const uint8_t *glyph_5x7(char c) {
  static const uint8_t G_SPACE[7] = {0,0,0,0,0,0,0};
  static const uint8_t G_A[7] = {0x0E,0x11,0x11,0x1F,0x11,0x11,0x11};
  static const uint8_t G_B[7] = {0x1E,0x11,0x11,0x1E,0x11,0x11,0x1E};
  static const uint8_t G_C[7] = {0x0E,0x11,0x10,0x10,0x10,0x11,0x0E};
  static const uint8_t G_D[7] = {0x1E,0x11,0x11,0x11,0x11,0x11,0x1E};
  static const uint8_t G_E[7] = {0x1F,0x10,0x10,0x1E,0x10,0x10,0x1F};
  static const uint8_t G_F[7] = {0x1F,0x10,0x10,0x1E,0x10,0x10,0x10};
  static const uint8_t G_G[7] = {0x0E,0x11,0x10,0x17,0x11,0x11,0x0E};
  static const uint8_t G_H[7] = {0x11,0x11,0x11,0x1F,0x11,0x11,0x11};
  static const uint8_t G_I[7] = {0x0E,0x04,0x04,0x04,0x04,0x04,0x0E};
  static const uint8_t G_J[7] = {0x07,0x02,0x02,0x02,0x12,0x12,0x0C};
  static const uint8_t G_K[7] = {0x11,0x12,0x14,0x18,0x14,0x12,0x11};
  static const uint8_t G_L[7] = {0x10,0x10,0x10,0x10,0x10,0x10,0x1F};
  static const uint8_t G_M[7] = {0x11,0x1B,0x15,0x15,0x11,0x11,0x11};
  static const uint8_t G_N[7] = {0x11,0x19,0x15,0x13,0x11,0x11,0x11};
  static const uint8_t G_O[7] = {0x0E,0x11,0x11,0x11,0x11,0x11,0x0E};
  static const uint8_t G_P[7] = {0x1E,0x11,0x11,0x1E,0x10,0x10,0x10};
  static const uint8_t G_Q[7] = {0x0E,0x11,0x11,0x11,0x15,0x12,0x0D};
  static const uint8_t G_R[7] = {0x1E,0x11,0x11,0x1E,0x14,0x12,0x11};
  static const uint8_t G_S[7] = {0x0F,0x10,0x10,0x0E,0x01,0x01,0x1E};
  static const uint8_t G_T[7] = {0x1F,0x04,0x04,0x04,0x04,0x04,0x04};
  static const uint8_t G_U[7] = {0x11,0x11,0x11,0x11,0x11,0x11,0x0E};
  static const uint8_t G_V[7] = {0x11,0x11,0x11,0x11,0x11,0x0A,0x04};
  static const uint8_t G_W[7] = {0x11,0x11,0x11,0x15,0x15,0x1B,0x11};
  static const uint8_t G_X[7] = {0x11,0x11,0x0A,0x04,0x0A,0x11,0x11};
  static const uint8_t G_Y[7] = {0x11,0x11,0x0A,0x04,0x04,0x04,0x04};
  static const uint8_t G_Z[7] = {0x1F,0x01,0x02,0x04,0x08,0x10,0x1F};
  static const uint8_t G_0[7] = {0x0E,0x11,0x13,0x15,0x19,0x11,0x0E};
  static const uint8_t G_1[7] = {0x04,0x0C,0x04,0x04,0x04,0x04,0x0E};
  static const uint8_t G_2[7] = {0x0E,0x11,0x01,0x06,0x08,0x10,0x1F};
  static const uint8_t G_3[7] = {0x1E,0x01,0x01,0x0E,0x01,0x01,0x1E};
  static const uint8_t G_4[7] = {0x02,0x06,0x0A,0x12,0x1F,0x02,0x02};
  static const uint8_t G_5[7] = {0x1F,0x10,0x1E,0x01,0x01,0x11,0x0E};
  static const uint8_t G_6[7] = {0x0E,0x10,0x1E,0x11,0x11,0x11,0x0E};
  static const uint8_t G_7[7] = {0x1F,0x01,0x02,0x04,0x08,0x08,0x08};
  static const uint8_t G_8[7] = {0x0E,0x11,0x11,0x0E,0x11,0x11,0x0E};
  static const uint8_t G_9[7] = {0x0E,0x11,0x11,0x0F,0x01,0x02,0x0C};
  static const uint8_t G_COL[7]= {0x00,0x04,0x04,0x00,0x04,0x04,0x00};
  static const uint8_t G_DOT[7]= {0x00,0x00,0x00,0x00,0x00,0x0C,0x0C};
  static const uint8_t G_DSH[7]= {0x00,0x00,0x00,0x1F,0x00,0x00,0x00};
  static const uint8_t G_PLS[7]= {0x00,0x04,0x04,0x1F,0x04,0x04,0x00};
  static const uint8_t G_EXC[7]= {0x04,0x04,0x04,0x04,0x04,0x00,0x04};
  static const uint8_t G_PCT[7]= {0x19,0x19,0x02,0x04,0x08,0x13,0x13};
  static const uint8_t G_SLH[7]= {0x01,0x01,0x02,0x04,0x08,0x10,0x10};
  static const uint8_t G_LP[7] = {0x02,0x04,0x08,0x08,0x08,0x04,0x02};
  static const uint8_t G_RP[7] = {0x08,0x04,0x02,0x02,0x02,0x04,0x08};
  static const uint8_t G_GT[7] = {0x10,0x08,0x04,0x02,0x04,0x08,0x10};

  if (c >= 'a' && c <= 'z') c = (char)(c - 'a' + 'A');
  static const uint8_t *const letters[26] = {
    G_A,G_B,G_C,G_D,G_E,G_F,G_G,G_H,G_I,G_J,G_K,G_L,G_M,
    G_N,G_O,G_P,G_Q,G_R,G_S,G_T,G_U,G_V,G_W,G_X,G_Y,G_Z
  };
  static const uint8_t *const digits[10] = {
    G_0,G_1,G_2,G_3,G_4,G_5,G_6,G_7,G_8,G_9
  };
  if (c >= 'A' && c <= 'Z') return letters[c - 'A'];
  if (c >= '0' && c <= '9') return digits[c - '0'];
  switch (c) {
    case ':': return G_COL;
    case '.': return G_DOT;
    case '-': return G_DSH;
    case '+': return G_PLS;
    case '!': return G_EXC;
    case '%': return G_PCT;
    case '/': return G_SLH;
    case '(': return G_LP;
    case ')': return G_RP;
    case '>': return G_GT;
    default:  return G_SPACE;
  }
}

static void draw_text(int x, int y, const char *s, int scale, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
  int cx = x;
  while (*s) {
    const uint8_t *gl = glyph_5x7(*s++);
    for (int row = 0; row < 7; row++) {
      uint8_t bits = gl[row];
      for (int col = 0; col < 5; col++) {
        if (bits & (1u << (4 - col))) {
          /* Drop shadow */
          for (int sy = 0; sy < scale; sy++) {
            for (int sx = 0; sx < scale; sx++) {
              blend_px(cx + col * scale + sx + 1, y + row * scale + sy + 2, 8, 4, 22, (uint8_t)(a * 3 / 4));
            }
          }
          /* Crisp foreground */
          for (int sy = 0; sy < scale; sy++) {
            for (int sx = 0; sx < scale; sx++) {
              blend_px(cx + col * scale + sx, y + row * scale + sy, r, g, b, a);
            }
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

static void draw_text_centered(int cx, int y, const char *s, int scale, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
  int len = (int)strlen(s);
  int w = len * 6 * scale - scale;
  draw_text(cx - w / 2, y, s, scale, r, g, b, a);
}

/* Curved 3D synthwave cosmic warp grid + multi-depth starfield */
static void draw_synthwave_bg(float time_s, float beat, float fever_glow, int x0, int x1) {
  int w = x1 - x0;
  float mid_x = x0 + w * 0.5f;

  /* Deep cosmos gradient */
  for (int y = 0; y < FB_H; y++) {
    float fy = (float)y / (float)FB_H;
    float curve = fy * fy;
    uint8_t br = (uint8_t)(10 + curve * 28 + fever_glow * 24 + beat * 8);
    uint8_t bg = (uint8_t)(5 + curve * 10 + fever_glow * 8);
    uint8_t bb = (uint8_t)(28 + curve * 52 + beat * 16);
    uint32_t col = rgba(br, bg, bb, 255);
    uint32_t *row = &g_fb[y * FB_W + x0];
    for (int x = 0; x < w; x++) row[x] = col;
  }

  /* Barrel-warped perspective vertical grid lines (matches web Bits Crush look!) */
  int cols = (w >= 500) ? 10 : 6;
  for (int i = -cols; i <= cols; i++) {
    float u = (float)i / (float)cols;
    float px_prev = 0, py_prev = 0;
    for (int seg = 0; seg <= 20; seg++) {
      float fy = (float)seg / 20.0f;
      float barrel = 1.0f + 0.34f * sinf(fy * (float)M_PI);
      float px = mid_x + u * (w * 0.56f) * barrel;
      float py = fy * (float)FB_H;
      if (seg > 0 && px >= x0 && px < x1) {
        uint8_t gr = (uint8_t)(65 + fever_glow * 120 + beat * 30);
        uint8_t gg = (uint8_t)(42 + beat * 20);
        uint8_t gb = (uint8_t)(185 + beat * 50);
        draw_neon_line(px_prev, py_prev, px, py, gr, gg, gb, 0.38f + beat * 0.14f, 1);
      }
      px_prev = px;
      py_prev = py;
    }
  }

  /* Scrolling curved horizontal latitude lines */
  float scroll = fmodf(time_s * 0.65f, 1.0f);
  for (int j = 0; j < 13; j++) {
    float fy = ((float)j + scroll) / 13.0f;
    float py_base = fy * (float)FB_H;
    float alpha = 0.22f + 0.36f * sinf(fy * (float)M_PI) + beat * 0.12f;
    uint8_t gr = (uint8_t)(75 + fever_glow * 140);
    uint8_t gg = (uint8_t)(55 + fever_glow * 30);
    uint8_t gb = (uint8_t)(210);
    float px_prev = (float)x0, py_prev = py_base;
    for (int s = 1; s <= 16; s++) {
      float fx = (float)s / 16.0f;
      float px = x0 + fx * w;
      float sag = sinf(fx * (float)M_PI) * 14.0f * (fy - 0.5f);
      float py = py_base + sag;
      draw_neon_line(px_prev, py_prev, px, py, gr, gg, gb, alpha, 1);
      px_prev = px;
      py_prev = py;
    }
  }

  /* Twinkling multi-depth parallax stars */
  uint32_t rng = 0x51A7BEEFu + (uint32_t)x0;
  int nstars = (w >= 500) ? 85 : 45;
  for (int i = 0; i < nstars; i++) {
    rng = rng * 1664525u + 1013904223u;
    int sx = x0 + (int)((rng >> 16) % (uint32_t)w);
    rng = rng * 1664525u + 1013904223u;
    float speed = 12.0f + (float)((rng >> 20) % 38);
    int sy = (int)fmodf((float)((rng >> 8) % FB_H) + time_s * speed, (float)FB_H);
    float tw = 0.45f + 0.55f * sinf(time_s * 3.5f + (float)i * 1.7f);
    if ((i & 7) == 0) {
      draw_glow_disc((float)sx, (float)sy, 1.0f, 4.0f, 80, 225, 255, tw * 0.75f);
    } else if ((i & 3) == 0) {
      add_px(sx, sy, 230, 245, 255, (uint8_t)(tw * 230));
      add_px(sx + 1, sy, 120, 210, 255, (uint8_t)(tw * 120));
    } else {
      add_px(sx, sy, 150, 140, 235, (uint8_t)(tw * 180));
    }
  }
}

#endif /* GFX_NEON_H */
