/* BURNOUT: BITS CRUSH — WebGL2 MAXIMUM OVER-THE-TOP GPU JUICE RENDERER.
 * Zero-copy Float32Array upload directly from C99 g_machine.quads + g_machine.postfx.
 * Passes:
 *   (1) 3D Synthwave Horizon Grid + 28-Bar Reactive EQ Spectrum + Hyperspace Starfield
 *       + Alpha-blended Glossy Candy-Neon Packets + ADDITIVE HDR Plasma/Stars/Shards/Coins
 *   (2) Dual-Radius Half-Res HDR Bloom (Bright Extract + 2x Separable 9-tap Gaussian Blur)
 *   (3) Post-FX Composite: Beat-Thump Zoom + Heavy Radial Shockwave Screen-Warp
 *       + RGB Chromatic Aberration + Additive HDR Bloom + ACES Filmic Tone-Map
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

const QUAD_FLOATS = 12;
const MAX_QUADS = 1024;

const VS_FULLSCREEN = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FS_BG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform float u_time;
uniform vec2  u_field;     /* field_w, field_h */
uniform float u_danger_y;
uniform vec2  u_shake;
uniform float u_fever;
uniform float u_freeze;
uniform float u_beat;
uniform float u_boss;
uniform vec4  u_key_pulse; /* x_norm, intensity (0..1), hue (0..1), unused */

vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = v_uv;
  vec2 fp = vec2(uv.x * u_field.x, (1.0 - uv.y) * u_field.y) - u_shake;

  /* 1. WEIRD Liquid Domain-Warped Acid-Plasma Ocean */
  float kp = u_key_pulse.y;
  vec2 wp = uv * 2.0 - 1.0;
  float t = u_time * (0.85 + u_fever * 0.9);
  vec2 q = wp + 0.28 * vec2(sin(wp.y * 3.8 + t * 1.7), cos(wp.x * 3.4 - t * 1.4));
  vec2 r = q  + 0.22 * vec2(cos(q.y * 5.2 - t * 2.1 + kp * 2.0), sin(q.x * 4.8 + t * 1.9));
  float plasma = sin(r.x * 4.2 + t) + cos(r.y * 4.2 - t * 1.3) + sin((r.x + r.y) * 3.1 + t * 0.9);
  float oilHue = fract(0.66 + plasma * 0.16 + u_time * 0.07 + u_fever * 0.35);
  vec3 col = hsv2rgb(vec3(oilHue, 0.82, 0.14 + 0.09 * sin(plasma * 2.2) + u_beat * 0.08));

  /* 1b. 6-Fold Hypnotic Kaleidoscopic Sacred-Geometry Vortex */
  vec2 kc = uv - vec2(0.5, 0.52);
  float kr = length(kc);
  float ka = atan(kc.y, kc.x) + u_time * (0.32 + u_fever * 0.9) + kr * (2.6 + kp * 2.4);
  float sector = 3.14159265 / 3.0;
  ka = abs(mod(ka, sector) - sector * 0.5);
  vec2 kp2 = vec2(cos(ka), sin(ka)) * kr;
  float mandala = sin(kp2.x * 26.0 - u_time * 3.2) * cos(kp2.y * 26.0 + u_time * 2.7);
  float rings = smoothstep(0.65, 0.98, abs(mandala)) * smoothstep(0.95, 0.08, kr);
  vec3 mandCol = hsv2rgb(vec3(fract(kr * 1.4 - u_time * 0.28 + 0.45), 0.95, 1.0));
  col += mandCol * rings * (0.22 + u_beat * 0.34 + kp * 0.38 + u_fever * 0.45);

  /* 2. Key-Press HDR Neon Bloom Plume rising from the exact pressed key! */
  if (kp > 0.01) {
    vec3 kCol = hsv2rgb(vec3(u_key_pulse.z, 0.92, 1.0));
    vec2 kd = vec2((uv.x - u_key_pulse.x) * 1.45, uv.y * 1.15);
    float kOrb = exp(-length(kd) * 3.6);
    float kBeam = exp(-abs(uv.x - u_key_pulse.x) * 10.0) * exp(-uv.y * 2.6);
    float kRing = exp(-pow((length(kd) - (1.0 - kp) * 0.85) * 14.0, 2.0));
    col += (kCol * 2.4 + vec3(0.85)) * (kOrb * 0.85 + kBeam * 0.65 + kRing * 0.75) * kp;
  }

  /* 3. Melting / Warped 3D Perspective Psychedelic Grid */
  float melt = sin(uv.y * 10.0 - u_time * 3.4) * (0.045 + kp * 0.06 + u_fever * 0.05);
  float persp = 1.0 / (0.16 + uv.y * 1.42);
  float gx = (uv.x - 0.5 + melt) * persp * 6.0;
  float gy = persp * 2.6 - u_time * (2.1 + u_fever * 4.8) + cos(uv.x * 9.0 + u_time * 2.8) * 0.35;
  float lineX = smoothstep(0.08, 0.0, abs(fract(gx) - 0.5));
  float lineY = smoothstep(0.09, 0.0, abs(fract(gy) - 0.5));
  float grid = max(lineX, lineY) * smoothstep(0.96, 0.04, uv.y);
  vec3 gridCol = hsv2rgb(vec3(fract(0.82 - uv.y * 0.45 + u_time * 0.14 + u_fever * 0.35), 0.96, 1.0));
  col += gridCol * grid * (0.48 + u_beat * 0.65 + kp * 0.45);

  /* 4. 3-Layer Parallax Hyperspace Starfield (streaks faster during Fever!) */
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer + 1);
    vec2 suv = uv * vec2(14.0 + fl * 9.0, 18.0 + fl * 8.0);
    suv.y += u_time * (0.9 + fl * 0.85) * (1.0 + u_fever * 3.2);
    vec2 id = floor(suv);
    vec2 gv = fract(suv) - 0.5;
    float rnd = hash21(id + fl * 17.3);
    if (rnd > 0.74) {
      vec2 off = vec2(hash21(id + 3.1) - 0.5, hash21(id + 9.7) - 0.5) * 0.55;
      vec2 d = gv - off;
      d.y /= (1.0 + u_fever * 4.5 + fl * 0.4); /* warp stretch! */
      float star = exp(-length(d) * 14.0) * (0.55 + 0.45 * sin(u_time * 6.0 + rnd * 20.0));
      vec3 sCol = hsv2rgb(vec3(fract(rnd + u_time * 0.12), 0.55 + u_fever * 0.4, 1.0));
      col += sCol * star * (0.65 + u_fever * 0.9);
    }
  }

  /* 5. 28-Bar Audio-Reactive Neon EQ Spectrum Visualizer along the bottom shield */
  float bars = 28.0;
  float bx = uv.x * bars;
  float bIdx = floor(bx);
  float bIn = abs(fract(bx) - 0.5);
  float barMask = smoothstep(0.42, 0.28, bIn);
  float wave = 0.5 + 0.5 * sin(bIdx * 0.55 + u_time * 7.5) * cos(bIdx * 0.28 - u_time * 4.2);
  float centerBias = 1.0 - abs(uv.x - 0.5) * 1.1;
  float barH = (0.045 + wave * 0.11 * centerBias) * (0.75 + u_beat * 1.45 + u_fever * 0.65);
  float eq = barMask * smoothstep(barH, barH - 0.015, uv.y) * smoothstep(0.0, 0.02, uv.y);
  vec3 eqCol = hsv2rgb(vec3(fract(bIdx / bars * 0.75 + 0.55 + u_time * 0.15 * u_fever), 0.9, 1.0));
  col += eqCol * eq * (0.55 + u_beat * 0.65);

  /* 6. 5 subtle lane neon rails */
  float laneW = u_field.x / 5.0;
  float laneDist = abs(mod(fp.x + laneW * 0.5, laneW) - laneW * 0.5);
  float laneLine = smoothstep(1.5, 0.0, laneDist) * step(laneW * 0.5, fp.x) * step(fp.x, u_field.x - laneW * 0.5);
  col += vec3(0.55, 0.28, 1.0) * laneLine * (0.14 + u_beat * 0.14);

  /* 7. Sugar Fever Full-Screen Rainbow Light-Speed Warp Tunnel */
  if (u_fever > 0.08) {
    vec2 c = uv - vec2(0.5, 0.44);
    float ang = atan(c.y, c.x);
    float rad = length(c);
    float streak = pow(max(0.0, sin(ang * 32.0 + u_time * 8.0)), 4.0);
    float move = fract(rad * 4.5 - u_time * 4.4);
    float beam = streak * smoothstep(0.0, 0.3, move) * smoothstep(1.0, 0.45, move) * smoothstep(0.06, 0.45, rad);
    vec3 rCol = hsv2rgb(vec3(fract(ang / 6.283185 + u_time * 0.55), 0.95, 1.0));
    col += rCol * beam * u_fever * 1.25;
  }

  /* 8. Animated Electric Plasma Danger Shield Line at danger_y */
  float jitter = sin(fp.x * 0.09 + u_time * 24.0) * 1.8 * (0.5 + u_beat);
  float dDanger = abs(fp.y - (u_danger_y + jitter));
  float dash = step(0.28, fract((fp.x + u_time * 75.0) / 20.0));
  float dangerCore = exp(-dDanger * 0.52) * (0.65 + 0.35 * dash);
  float dangerHalo = exp(-dDanger * 0.08) * 0.45;
  vec3 dangerCol = mix(vec3(1.0, 0.18, 0.62), vec3(1.0, 0.88, 0.15), u_boss * (0.5 + 0.5 * sin(u_time * 14.0)));
  col += dangerCol * (dangerCore * 1.9 + dangerHalo) * (1.0 + u_beat * 0.65);

  /* 9. Gatekeeper Boss Crimson/Gold Edge Danger Pulse */
  if (u_boss > 0.01) {
    float edge = smoothstep(0.28, 0.96, length((uv - 0.5) * vec2(1.42, 1.18)));
    float bPulse = 0.55 + 0.45 * sin(u_time * 11.0);
    col += vec3(1.0, 0.12, 0.35) * edge * u_boss * bPulse * 0.72;
  }

  /* 10. Time Freeze Icy Crystalline Frost Vignette */
  if (u_freeze > 0.01) {
    float edge = smoothstep(0.22, 0.92, length((uv - 0.5) * vec2(1.45, 1.15)));
    float crystal = 0.5 + 0.5 * sin(uv.x * 54.0 + u_time * 2.5) * cos(uv.y * 54.0 - u_time * 2.0);
    col = mix(col, vec3(0.02, 0.25, 0.48), u_freeze * 0.35);
    col += vec3(0.25, 0.92, 1.0) * edge * (0.55 + 0.35 * crystal) * u_freeze;
  }

  fragColor = vec4(col, 1.0);
}`;

const VS_QUAD = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_corner; /* -0.5 .. +0.5 */
layout(location = 1) in vec4 i_rect;   /* x, y, w, h */
layout(location = 2) in vec4 i_color;  /* r, g, b, a */
layout(location = 3) in vec4 i_meta;   /* kind, rot, p0, p1 */

uniform vec2 u_field;
uniform vec2 u_shake;

out vec2  v_local;
out vec4  v_color;
out vec4  v_meta;
out vec2  v_size;

void main() {
  float c = cos(i_meta.y);
  float s = sin(i_meta.y);
  vec2 scaled = a_corner * i_rect.zw;
  vec2 rotated = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
  vec2 fp = i_rect.xy + rotated + u_shake;

  vec2 ndc = vec2(
    (fp.x / u_field.x) * 2.0 - 1.0,
    1.0 - (fp.y / u_field.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_local = a_corner * 2.0; /* -1 .. +1 */
  v_color = i_color;
  v_meta  = i_meta;
  v_size  = i_rect.zw;
}`;

const FS_QUAD = `#version 300 es
precision highp float;

in vec2  v_local;
in vec4  v_color;
in vec4  v_meta;
in vec2  v_size;
out vec4 fragColor;

uniform float u_time;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

float sdStar5(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

void main() {
  int kind = int(v_meta.x + 0.5);
  float p0 = v_meta.z;
  float p1 = v_meta.w;
  vec3 base = v_color.rgb;
  float alpha = v_color.a;

  if (kind == 0) {
    /* BC_QUAD_PACKET: Glossy HDR candy-neon capsule with electric rim + specular sweep */
    vec2 px = v_local * (v_size * 0.5);
    vec2 halfSz = v_size * 0.5 - vec2(3.0);
    float rad = min(14.0, halfSz.y * 0.7);
    float d = sdRoundBox(px, halfSz, rad);
    if (d > 6.0) discard;

    float bodyMask = 1.0 - smoothstep(-1.2, 1.2, d);
    float border = smoothstep(2.8, 0.0, abs(d));
    float outerGlow = exp(-max(d, 0.0) * 0.42) * 0.95;

    float grad = clamp(0.5 - v_local.y * 0.5, 0.0, 1.0);
    vec3 darkCore = mix(vec3(0.06, 0.02, 0.16), base * 0.55, grad);
    float gloss = smoothstep(0.12, 0.88, -v_local.y) * smoothstep(0.95, 0.58, abs(v_local.x)) * 0.58;
    float sweep = fract(v_local.x * 0.55 - u_time * (p1 > 0.5 ? 1.8 : 0.7));
    float shimmer = smoothstep(0.14, 0.0, abs(sweep - 0.5)) * (p1 > 0.5 ? 0.85 : 0.25);

    vec3 col = darkCore + base * (0.38 + p0 * 0.35) + vec3(1.0) * (gloss + shimmer);
    col += (base * 2.2 + vec3(0.55)) * border * (1.25 + p0 * 0.55);
    vec3 outCol = col * bodyMask + base * 1.9 * outerGlow * (1.0 - bodyMask);
    float outA = max(bodyMask, outerGlow * 0.92) * alpha;
    fragColor = vec4(outCol, outA);
    return;
  }

  if (kind == 1) {
    /* BC_QUAD_LASER (Additive): Blazing incandescent plasma beam with electric crackle */
    float wave = sin(v_local.x * 28.0 - u_time * 55.0) * 0.12;
    float dy = abs(v_local.y + wave);
    float core = exp(-dy * dy * 18.0);
    float halo = exp(-dy * 2.4);
    float endFade = smoothstep(1.0, 0.85, abs(v_local.x));
    vec3 col = (base * 2.4 * halo + vec3(1.8) * core);
    fragColor = vec4(col, clamp((halo + core) * endFade * alpha, 0.0, 1.0));
    return;
  }

  if (kind == 2) {
    /* BC_QUAD_RING (Additive): Blazing shockwave energy ring */
    float r = length(v_local);
    float band = exp(-pow((r - 0.84) * 9.5, 2.0));
    float inner = exp(-pow((r - 0.72) * 16.0, 2.0)) * 0.45;
    if (band + inner < 0.01) discard;
    vec3 col = base * 2.4 + vec3(0.85) * band;
    fragColor = vec4(col, (band + inner) * alpha);
    return;
  }

  if (kind == 3) {
    /* BC_QUAD_SHARD (Additive): Incandescent spinning diamond shard */
    float d = abs(v_local.x) * 1.15 + abs(v_local.y) * 0.78;
    if (d > 1.0) discard;
    float edge = 1.0 - smoothstep(0.6, 1.0, d);
    float core = 1.0 - smoothstep(0.0, 0.45, d);
    vec3 col = base * 2.1 + vec3(1.1) * core;
    fragColor = vec4(col, edge * alpha);
    return;
  }

  if (kind == 4) {
    /* BC_QUAD_STAR (Additive): Glowing 5-point HDR neon star confetti */
    float d = sdStar5(v_local, 0.85, 0.42);
    if (d > 0.22) discard;
    float mask = 1.0 - smoothstep(-0.05, 0.12, d);
    float core = exp(-length(v_local) * 2.8);
    vec3 col = base * 2.2 + vec3(1.3) * core;
    fragColor = vec4(col, mask * alpha);
    return;
  }

  if (kind == 5) {
    /* BC_QUAD_COIN (Additive): Blazing spinning 3D gold coin */
    float spin = max(0.24, abs(cos(u_time * 16.0 + p0 * 9.0)));
    vec2 cp = vec2(v_local.x / spin, v_local.y);
    float r = length(cp);
    if (r > 1.0) discard;
    float edge = 1.0 - smoothstep(0.78, 1.0, r);
    float gleam = smoothstep(0.5, 0.0, length(cp - vec2(-0.25, -0.3)));
    vec3 gold = vec3(1.0, 0.82, 0.12) * 1.9 + vec3(1.2, 1.1, 0.7) * gleam;
    fragColor = vec4(gold, edge * alpha);
    return;
  }

  if (kind == 6) {
    /* BC_QUAD_HALO (Additive): Rotating electric lock-on target halo */
    vec2 px = v_local * (v_size * 0.5);
    vec2 halfSz = v_size * 0.5 - vec2(6.0);
    float d = sdRoundBox(px, halfSz, 18.0);
    float ring = exp(-abs(d) * 0.38);
    float ang = atan(v_local.y, v_local.x);
    float dashes = 0.5 + 0.5 * sin(ang * 8.0 + u_time * 10.0);
    if (ring < 0.02) discard;
    vec3 col = mix(vec3(0.0, 1.0, 0.95), vec3(1.0, 0.92, 0.18), 0.5 + 0.5 * sin(u_time * 8.0));
    fragColor = vec4(col * 2.3, ring * dashes * alpha);
    return;
  }

  /* BC_QUAD_EMITTER (7) (Additive): Pulsing plasma cannon core */
  float r = length(v_local);
  if (r > 1.0) discard;
  float core = exp(-r * r * 4.5);
  float glow = exp(-r * 2.0);
  vec3 col = base * 2.2 * glow + vec3(1.6) * core;
  fragColor = vec4(col, glow * alpha);
}`;

const FS_BRIGHT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_tex;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = smoothstep(0.28, 0.85, lum);
  fragColor = vec4(c * knee * 1.45, 1.0);
}`;

const FS_BLUR = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_tex;
uniform vec2 u_dir;
void main() {
  vec3 sum = texture(u_tex, v_uv).rgb * 0.227027;
  sum += texture(u_tex, v_uv + u_dir * 1.384615).rgb * 0.316216;
  sum += texture(u_tex, v_uv - u_dir * 1.384615).rgb * 0.316216;
  sum += texture(u_tex, v_uv + u_dir * 3.230769).rgb * 0.070270;
  sum += texture(u_tex, v_uv - u_dir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}`;

const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform float u_time;
uniform float u_chroma;
uniform float u_fever;
uniform float u_beat;
uniform vec3  u_shock;     /* shock_x, shock_y (top-left norm), shock_t (0..1) */
uniform float u_flash;
uniform vec4  u_key_pulse; /* x_norm, intensity, hue, 0 */

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 hueShift(vec3 col, float angle) {
  const vec3 k = vec3(0.57735, 0.57735, 0.57735);
  float cosA = cos(angle);
  return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
}

void main() {
  float kp = u_key_pulse.y;

  /* 1. Breathing psychedelic zoom + liquid lens wobble */
  float zoom = 1.0 - (u_beat * 0.018 + u_fever * 0.024 + kp * 0.018);
  vec2 uv = (v_uv - 0.5) * zoom + 0.5;
  float liquidAmt = 0.0032 + u_fever * 0.0085 + kp * 0.0065 + u_chroma * 0.012;
  uv.x += sin(uv.y * 13.0 + u_time * 4.6) * liquidAmt;
  uv.y += cos(uv.x * 11.0 - u_time * 3.9) * liquidAmt * 0.8;

  /* 1b. Weird cyber-VHS horizontal glitch slice tear on impacts & key presses */
  float glitchPower = u_chroma * 0.85 + u_flash * 0.65 + kp * 0.22;
  if (glitchPower > 0.04) {
    float bandY = floor(uv.y * 22.0 + floor(u_time * 24.0));
    float rnd = fract(sin(bandY * 91.73) * 43758.5453);
    if (rnd > 0.72) {
      uv.x += (rnd - 0.86) * 0.12 * glitchPower;
    }
  }

  /* 2. Heavy Radial Shockwave Screen-Warp distortion */
  if (u_shock.z > 0.001 && u_shock.z < 0.999) {
    vec2 center = vec2(u_shock.x, 1.0 - u_shock.y);
    vec2 delta = uv - center;
    float dist = length(delta);
    float radius = u_shock.z * 0.95;
    float band = exp(-pow((dist - radius) * 10.0, 2.0));
    float strength = (1.0 - u_shock.z) * 0.095 * band;
    uv += normalize(delta + vec2(0.0001)) * strength;
  }

  /* 3. Trippy RGB Prism Chromatic Split (hits + Fever + Beat + Key Press) */
  float ca = u_chroma * 0.042 + u_fever * 0.012 + u_beat * 0.005 + kp * 0.011;
  vec2 caDir = (uv - 0.5) * ca + vec2(sin(u_time * 9.0) * ca * 0.35, 0.0);
  vec3 scene;
  scene.r = texture(u_scene, uv + caDir).r;
  scene.g = texture(u_scene, uv).g;
  scene.b = texture(u_scene, uv - caDir).b;

  vec3 bloom = texture(u_bloom, uv).rgb;
  vec3 col = scene + bloom * (1.55 + u_fever * 0.85 + u_beat * 0.45 + kp * 1.45);

  /* 3b. Weird subtle iridescent hue-twist on Fever / impacts / key blooms */
  float twist = u_fever * sin(u_time * 3.5 + uv.y * 4.0) * 0.48 + u_chroma * 0.42 + kp * 0.16;
  if (abs(twist) > 0.01) {
    col = mix(col, hueShift(col, twist), clamp(u_fever * 0.65 + u_chroma * 0.6 + kp * 0.25, 0.0, 0.75));
  }

  /* 4. Impact psychedelic-gold flash */
  col += vec3(1.0, 0.88, 0.96) * u_flash * 0.48;

  /* 5. Filmic ACES tone-mapping + phosphor CRT scanlines */
  col = aces(col);
  float scan = 0.94 + 0.06 * sin(uv.y * 480.0 + u_time * 8.0);
  col *= scan;

  fragColor = vec4(col, 1.0);
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn("BitsCrushGL shader error:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("BitsCrushGL link error:", gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function createTarget(gl, w, h, internalFmt, fmt, type) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, fmt, type, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, w, h };
}

export function createBitsCrushGL(canvas) {
  if (!canvas) return null;
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const hasHalfFloat = !!gl.getExtension("EXT_color_buffer_float");
  const texIntFmt = hasHalfFloat ? gl.RGBA16F : gl.RGBA8;
  const texType = hasHalfFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

  const progBg = linkProgram(gl, VS_FULLSCREEN, FS_BG);
  const progQuad = linkProgram(gl, VS_QUAD, FS_QUAD);
  const progBright = linkProgram(gl, VS_FULLSCREEN, FS_BRIGHT);
  const progBlur = linkProgram(gl, VS_FULLSCREEN, FS_BLUR);
  const progComp = linkProgram(gl, VS_FULLSCREEN, FS_COMPOSITE);
  if (!progBg || !progQuad || !progBright || !progBlur || !progComp) return null;

  const fsVao = gl.createVertexArray();
  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);

  const cornerBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -0.5, -0.5,  0.5, -0.5, -0.5,  0.5,
     0.5, -0.5,  0.5,  0.5, -0.5,  0.5,
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_QUADS * QUAD_FLOATS * 4, gl.DYNAMIC_DRAW);
  const stride = QUAD_FLOATS * 4;
  for (let loc = 1; loc <= 3; loc++) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride, (loc - 1) * 16);
    gl.vertexAttribDivisor(loc, 1);
  }
  gl.bindVertexArray(null);

  const uBg = {
    time: gl.getUniformLocation(progBg, "u_time"),
    field: gl.getUniformLocation(progBg, "u_field"),
    dangerY: gl.getUniformLocation(progBg, "u_danger_y"),
    shake: gl.getUniformLocation(progBg, "u_shake"),
    fever: gl.getUniformLocation(progBg, "u_fever"),
    freeze: gl.getUniformLocation(progBg, "u_freeze"),
    beat: gl.getUniformLocation(progBg, "u_beat"),
    boss: gl.getUniformLocation(progBg, "u_boss"),
    keyPulse: gl.getUniformLocation(progBg, "u_key_pulse"),
  };
  const uQuad = {
    field: gl.getUniformLocation(progQuad, "u_field"),
    shake: gl.getUniformLocation(progQuad, "u_shake"),
    time: gl.getUniformLocation(progQuad, "u_time"),
  };
  const uBright = { tex: gl.getUniformLocation(progBright, "u_tex") };
  const uBlur = {
    tex: gl.getUniformLocation(progBlur, "u_tex"),
    dir: gl.getUniformLocation(progBlur, "u_dir"),
  };
  const uComp = {
    scene: gl.getUniformLocation(progComp, "u_scene"),
    bloom: gl.getUniformLocation(progComp, "u_bloom"),
    time: gl.getUniformLocation(progComp, "u_time"),
    chroma: gl.getUniformLocation(progComp, "u_chroma"),
    fever: gl.getUniformLocation(progComp, "u_fever"),
    beat: gl.getUniformLocation(progComp, "u_beat"),
    shock: gl.getUniformLocation(progComp, "u_shock"),
    flash: gl.getUniformLocation(progComp, "u_flash"),
    keyPulse: gl.getUniformLocation(progComp, "u_key_pulse"),
  };

  let rtScene = null;
  let rtBloomA = null;
  let rtBloomB = null;
  let curW = 0;
  let curH = 0;

  function ensureTargets(w, h) {
    if (w === curW && h === curH && rtScene) return;
    curW = Math.max(64, w | 0);
    curH = Math.max(64, h | 0);
    for (const rt of [rtScene, rtBloomA, rtBloomB]) {
      if (rt) { gl.deleteFramebuffer(rt.fbo); gl.deleteTexture(rt.tex); }
    }
    const bw = Math.max(32, curW >> 1);
    const bh = Math.max(32, curH >> 1);
    rtScene = createTarget(gl, curW, curH, texIntFmt, gl.RGBA, texType);
    rtBloomA = createTarget(gl, bw, bh, texIntFmt, gl.RGBA, texType);
    rtBloomB = createTarget(gl, bw, bh, texIntFmt, gl.RGBA, texType);
  }

  function resize(pixelW, pixelH) {
    const w = Math.max(64, pixelW | 0);
    const h = Math.max(64, pixelH | 0);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ensureTargets(w, h);
  }

  function render(quadsView, quadCount, opaqueCount, fx, keyPulse) {
    const kpX   = keyPulse ? keyPulse[0] : 0.5;
    const kpInt = keyPulse ? keyPulse[1] : 0.0;
    const kpHue = keyPulse ? keyPulse[2] : 0.55;
    if (!rtScene) ensureTargets(canvas.width || 560, canvas.height || 330);

    const timeSec = fx[0];
    const fieldW  = fx[1];
    const fieldH  = fx[2];
    const dangerY = fx[3];
    const shakeX  = fx[4];
    const shakeY  = fx[5];
    const chroma  = fx[6];
    const fever   = fx[7];
    const freeze  = fx[8];
    const beat    = fx[9];
    const shockX  = fx[10];
    const shockY  = fx[11];
    const shockT  = fx[12];
    const boss    = fx[13];
    const flash   = fx[14];

    /* Pass 1: Scene FBO (Synthwave BG + EQ + Starfield + Opaque Packets + Additive HDR FX) */
    gl.bindFramebuffer(gl.FRAMEBUFFER, rtScene.fbo);
    gl.viewport(0, 0, rtScene.w, rtScene.h);
    gl.disable(gl.BLEND);
    gl.useProgram(progBg);
    gl.uniform1f(uBg.time, timeSec);
    gl.uniform2f(uBg.field, fieldW, fieldH);
    gl.uniform1f(uBg.dangerY, dangerY);
    gl.uniform2f(uBg.shake, shakeX, shakeY);
    gl.uniform1f(uBg.fever, fever);
    gl.uniform1f(uBg.freeze, freeze);
    gl.uniform1f(uBg.beat, beat);
    gl.uniform1f(uBg.boss, boss);
    gl.uniform4f(uBg.keyPulse, kpX, kpInt, kpHue, 0.0);
    gl.bindVertexArray(fsVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (quadCount > 0) {
      const n = Math.min(quadCount, MAX_QUADS);
      const nOpaque = Math.min(opaqueCount | 0, n);
      const nAdditive = n - nOpaque;

      gl.enable(gl.BLEND);
      gl.useProgram(progQuad);
      gl.uniform2f(uQuad.field, fieldW, fieldH);
      gl.uniform2f(uQuad.shake, shakeX, shakeY);
      gl.uniform1f(uQuad.time, timeSec);
      gl.bindVertexArray(quadVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);

      /* 1a. Alpha-blended glossy candy-neon packets */
      if (nOpaque > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, quadsView.subarray(0, nOpaque * QUAD_FLOATS));
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nOpaque);
      }

      /* 1b. TRUE ADDITIVE BLENDING (SRC_ALPHA, ONE) for incandescent lasers, rings, stars, shards, coins! */
      if (nAdditive > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, quadsView.subarray(nOpaque * QUAD_FLOATS, n * QUAD_FLOATS));
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nAdditive);
      }
      gl.disable(gl.BLEND);
    }

    /* Pass 2: Dual-Radius Half-Res HDR Bloom (Bright Extract + 2x H/V Separable Gaussian Blur) */
    gl.bindFramebuffer(gl.FRAMEBUFFER, rtBloomA.fbo);
    gl.viewport(0, 0, rtBloomA.w, rtBloomA.h);
    gl.useProgram(progBright);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rtScene.tex);
    gl.uniform1i(uBright.tex, 0);
    gl.bindVertexArray(fsVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(progBlur);
    gl.uniform1i(uBlur.tex, 0);

    // Tight bloom pass (1.8x spread)
    gl.bindFramebuffer(gl.FRAMEBUFFER, rtBloomB.fbo);
    gl.bindTexture(gl.TEXTURE_2D, rtBloomA.tex);
    gl.uniform2f(uBlur.dir, 1.8 / rtBloomA.w, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, rtBloomA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, rtBloomB.tex);
    gl.uniform2f(uBlur.dir, 0.0, 1.8 / rtBloomA.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Wide atmospheric bloom pass (3.8x spread)
    gl.bindFramebuffer(gl.FRAMEBUFFER, rtBloomB.fbo);
    gl.bindTexture(gl.TEXTURE_2D, rtBloomA.tex);
    gl.uniform2f(uBlur.dir, 3.8 / rtBloomA.w, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, rtBloomA.fbo);
    gl.bindTexture(gl.TEXTURE_2D, rtBloomB.tex);
    gl.uniform2f(uBlur.dir, 0.0, 3.8 / rtBloomA.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* Pass 3: Final Composite to Screen (Beat Zoom + Heavy Shockwave Warp + RGB Split + Bloom + Flash) */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, curW, curH);
    gl.useProgram(progComp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rtScene.tex);
    gl.uniform1i(uComp.scene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, rtBloomA.tex);
    gl.uniform1i(uComp.bloom, 1);
    gl.uniform1f(uComp.time, timeSec);
    gl.uniform1f(uComp.chroma, chroma);
    gl.uniform1f(uComp.fever, fever);
    gl.uniform1f(uComp.beat, beat);
    gl.uniform3f(uComp.shock, shockX, shockY, shockT);
    gl.uniform1f(uComp.flash, flash);
    gl.uniform4f(uComp.keyPulse, kpX, kpInt, kpHue, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { resize, render };
}
