/* BURNOUT: BITS CRUSH — Zero-Latency Native CW Audio Engine (miniaudio via raylib AudioStream)
 * Lock-free 48 kHz / 256-sample (~5.3 ms) real-time VCA 600 Hz sine carrier + brass contact click
 * + polyphonic arcade SFX synthesizer. Zero malloc.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include "cw_audio.h"
#include "raylib.h"

#include <math.h>
#include <stdatomic.h>
#include <stdint.h>
#include <string.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define CW_SR         48000u
#define CW_BUF_FRAMES 256u
#define CW_Q_CAP      32u
#define SFX_MAX_VOICES 16u

typedef struct {
  uint32_t on_samples;
  uint32_t gap_samples;
  float    freq;
  uint8_t  with_click;
  uint8_t  preempt; /* 1 = live TX tap: snap-cut long previous tail so DAH bursts never lag */
} cw_pulse_t;

typedef struct {
  float freq0;
  float freq1;
  float gain;
  float phase;
  uint32_t delay;
  uint32_t elapsed;
  uint32_t dur;
  uint8_t  wave;   /* 0=sine, 1=tri, 2=saw, 3=square */
  uint8_t  active;
} sfx_voice_t;

typedef struct {
  float    freq0;
  float    freq1;
  float    gain;
  uint32_t delay;
  uint32_t dur;
  uint8_t  wave;
} sfx_cmd_t;

static AudioStream g_stream;
static int         g_ready = 0;

/* Lock-free CW pulse ring */
static cw_pulse_t      g_cw_q[CW_Q_CAP];
static _Atomic uint32_t g_cw_head = 0;
static _Atomic uint32_t g_cw_tail = 0;
static _Atomic int      g_key_down = 0;
static _Atomic int      g_click_trig = 0;
static _Atomic int      g_sound_on = 1;

/* Lock-free SFX voice command ring */
static sfx_cmd_t       g_sfx_q[64];
static _Atomic uint32_t g_sfx_head = 0;
static _Atomic uint32_t g_sfx_tail = 0;

/* Audio-thread-only DSP state */
static double      g_cw_phase = 0.0;
static float       g_cw_env   = 0.0f;
static float       g_cw_freq  = 600.0f;
static uint32_t    g_cw_on_rem  = 0;
static uint32_t    g_cw_gap_rem = 0;
static float       g_click_env  = 0.0f;
static double      g_click_ph   = 0.0;
static sfx_voice_t g_voices[SFX_MAX_VOICES];

static void push_cw_pulse(float dur_sec, float gap_sec, float freq, uint8_t with_click, uint8_t preempt) {
  uint32_t h = atomic_load_explicit(&g_cw_head, memory_order_relaxed);
  uint32_t t = atomic_load_explicit(&g_cw_tail, memory_order_acquire);
  /* For live TX keyer taps, keep queue ultra-shallow (max 2) so DAH bursts never pile up */
  uint32_t max_q = preempt ? 2u : 12u;
  if ((h - t) >= max_q) return;
  cw_pulse_t *p = &g_cw_q[h & (CW_Q_CAP - 1u)];
  p->on_samples  = (uint32_t)(dur_sec * (float)CW_SR);
  p->gap_samples = (uint32_t)(gap_sec * (float)CW_SR);
  p->freq        = freq;
  p->with_click  = with_click;
  p->preempt     = preempt;
  atomic_store_explicit(&g_cw_head, h + 1u, memory_order_release);
}

static void push_sfx(float f0, float f1, float dur_sec, float gain, uint8_t wave, float delay_sec) {
  uint32_t h = atomic_load_explicit(&g_sfx_head, memory_order_relaxed);
  uint32_t t = atomic_load_explicit(&g_sfx_tail, memory_order_acquire);
  if ((h - t) >= 63u) return;
  sfx_cmd_t *c = &g_sfx_q[h & 63u];
  c->freq0 = f0;
  c->freq1 = f1 > 0.0f ? f1 : f0;
  c->gain  = gain;
  c->delay = (uint32_t)(delay_sec * (float)CW_SR);
  c->dur   = (uint32_t)(dur_sec * (float)CW_SR);
  if (c->dur < 1u) c->dur = 1u;
  c->wave  = wave;
  atomic_store_explicit(&g_sfx_head, h + 1u, memory_order_release);
}

static void cw_audio_callback(void *buffer, unsigned int frames) {
  int16_t *out = (int16_t *)buffer;
  int sound_on = atomic_load_explicit(&g_sound_on, memory_order_relaxed);
  if (!sound_on) {
    memset(out, 0, frames * sizeof(int16_t));
    return;
  }

  /* Drain pending SFX commands into voice pool */
  uint32_t st = atomic_load_explicit(&g_sfx_tail, memory_order_relaxed);
  uint32_t sh = atomic_load_explicit(&g_sfx_head, memory_order_acquire);
  while (st != sh) {
    const sfx_cmd_t *c = &g_sfx_q[st & 63u];
    for (uint32_t v = 0; v < SFX_MAX_VOICES; v++) {
      if (!g_voices[v].active) {
        g_voices[v].freq0   = c->freq0;
        g_voices[v].freq1   = c->freq1;
        g_voices[v].gain    = c->gain;
        g_voices[v].phase   = 0.0f;
        g_voices[v].delay   = c->delay;
        g_voices[v].elapsed = 0;
        g_voices[v].dur     = c->dur;
        g_voices[v].wave    = c->wave;
        g_voices[v].active  = 1;
        break;
      }
    }
    st++;
  }
  atomic_store_explicit(&g_sfx_tail, st, memory_order_release);

  /* 2 ms attack / 2.5 ms release VCA slew rates */
  const float atk_step = 1.0f / (0.0020f * (float)CW_SR);
  const float rel_step = 1.0f / (0.0025f * (float)CW_SR);
  const float click_decay = 0.965f;
  const double two_pi_sr = (2.0 * M_PI) / (double)CW_SR;

  if (atomic_exchange_explicit(&g_click_trig, 0, memory_order_acquire)) {
    g_click_env = 0.22f;
    g_click_ph = 0.0;
  }

  int key_held = atomic_load_explicit(&g_key_down, memory_order_relaxed);

  for (unsigned int i = 0; i < frames; i++) {
    /* Advance queued CW pulses if straight key is not currently held */
    if (!key_held) {
      uint32_t ct = atomic_load_explicit(&g_cw_tail, memory_order_relaxed);
      uint32_t ch = atomic_load_explicit(&g_cw_head, memory_order_acquire);
      if (ct != ch) {
        const cw_pulse_t *p = &g_cw_q[ct & (CW_Q_CAP - 1u)];
        /* If a live TX tap arrives while a long DAH tail is still playing, snap-cut cleanly
         * with a crisp 16 ms silence gap so audio never lags behind fast fingers (zero mush). */
        if (p->preempt && (g_cw_on_rem > 0u || g_cw_gap_rem > (CW_SR * 16u / 1000u))) {
          uint32_t snap_gap = CW_SR * 16u / 1000u; /* 16 ms clean separation */
          g_cw_on_rem = 0u;
          if (g_cw_gap_rem == 0u || g_cw_gap_rem > snap_gap) {
            g_cw_gap_rem = snap_gap;
          }
        }
        if (g_cw_on_rem == 0u && g_cw_gap_rem == 0u) {
          g_cw_on_rem  = p->on_samples;
          g_cw_gap_rem = p->gap_samples;
          g_cw_freq    = p->freq;
          if (p->with_click) {
            g_click_env = 0.20f;
            g_click_ph = 0.0;
          }
          atomic_store_explicit(&g_cw_tail, ct + 1u, memory_order_release);
        }
      }
    }

    int gate = 0;
    if (key_held) {
      gate = 1;
      g_cw_freq = 600.0f;
    } else if (g_cw_on_rem > 0u) {
      gate = 1;
      g_cw_on_rem--;
    } else if (g_cw_gap_rem > 0u) {
      gate = 0;
      g_cw_gap_rem--;
    }

    if (gate) {
      g_cw_env += atk_step;
      if (g_cw_env > 1.0f) g_cw_env = 1.0f;
    } else {
      g_cw_env -= rel_step;
      if (g_cw_env < 0.0f) g_cw_env = 0.0f;
    }

    /* Phase-continuous pure 600 Hz CW carrier */
    float sample = 0.0f;
    if (g_cw_env > 0.0001f) {
      sample += (float)sin(g_cw_phase) * g_cw_env * 0.48f;
    }
    g_cw_phase += two_pi_sr * (double)g_cw_freq;
    if (g_cw_phase > 2.0 * M_PI) g_cw_phase -= 2.0 * M_PI;

    /* 1.8 ms tactile brass-contact click */
    if (g_click_env > 0.001f) {
      sample += (float)sin(g_click_ph) * g_click_env;
      g_click_ph += two_pi_sr * 3200.0;
      g_click_env *= click_decay;
    }

    /* Mix polyphonic arcade SFX voices */
    for (uint32_t v = 0; v < SFX_MAX_VOICES; v++) {
      sfx_voice_t *vc = &g_voices[v];
      if (!vc->active) continue;
      if (vc->delay > 0u) { vc->delay--; continue; }
      float t = (float)vc->elapsed / (float)vc->dur;
      if (t >= 1.0f) { vc->active = 0; continue; }
      float env = (1.0f - t) * (1.0f - t);
      if (vc->elapsed < 96u) env *= ((float)vc->elapsed / 96.0f);
      float f = vc->freq0 + (vc->freq1 - vc->freq0) * t;
      vc->phase += (float)(two_pi_sr * (double)f);
      if (vc->phase > (float)(2.0 * M_PI)) vc->phase -= (float)(2.0 * M_PI);
      float w = 0.0f;
      if (vc->wave == 0) {
        w = sinf(vc->phase);
      } else if (vc->wave == 1) {
        float p = vc->phase / (float)(2.0 * M_PI);
        w = 4.0f * fabsf(p - 0.5f) - 1.0f;
      } else if (vc->wave == 2) {
        w = (vc->phase / (float)M_PI) - 1.0f;
      } else {
        w = vc->phase < (float)M_PI ? 0.7f : -0.7f;
      }
      sample += w * env * vc->gain;
      vc->elapsed++;
    }

    /* Soft clip */
    if (sample > 0.95f) sample = 0.95f;
    else if (sample < -0.95f) sample = -0.95f;
    out[i] = (int16_t)(sample * 32000.0f);
  }
}

void cw_audio_init(void) {
  InitAudioDevice();
  if (!IsAudioDeviceReady()) return;
  SetAudioStreamBufferSizeDefault(CW_BUF_FRAMES);
  g_stream = LoadAudioStream(CW_SR, 16, 1);
  SetAudioStreamCallback(g_stream, cw_audio_callback);
  PlayAudioStream(g_stream);
  g_ready = 1;
}

void cw_audio_shutdown(void) {
  if (!g_ready) return;
  StopAudioStream(g_stream);
  UnloadAudioStream(g_stream);
  CloseAudioDevice();
  g_ready = 0;
}

static float cw_unit_sec(uint32_t speed) {
  if (speed == 0u) return 0.150f; /* SLOW 8 WPM */
  if (speed == 2u) return 0.055f; /* FAST 22 WPM */
  return 0.092f;                  /* MED 13 WPM */
}

void cw_audio_drain(bc_machine_t *m) {
  if (!g_ready || !m) return;
  atomic_store_explicit(&g_sound_on, m->save.sound_on ? 1 : 0, memory_order_relaxed);
  if (m->sfx_count == 0u) return;

  static const float k_pent[10] = {
    261.63f, 293.66f, 329.63f, 392.00f, 440.00f,
    523.25f, 587.33f, 659.25f, 783.99f, 880.00f
  };
  static const float k_bit[8] = {
    261.63f, 293.66f, 329.63f, 392.00f, 440.00f, 523.25f, 587.33f, 659.25f
  };

  float u = cw_unit_sec(m->save.morse_speed);
  float gap = u * 0.85f;
  if (gap < 0.024f) gap = 0.024f;

  for (uint32_t i = 0; i < m->sfx_count; i++) {
    uint32_t type = m->sfx_queue[i].type;
    uint32_t a0   = m->sfx_queue[i].arg0;
    uint32_t a1   = m->sfx_queue[i].arg1;

    switch (type) {
      case BC_SFX_BIT_ON:
      case BC_SFX_BIT_OFF: {
        float f = k_bit[a0 & 7u];
        int on = (type == BC_SFX_BIT_ON);
        push_sfx(on ? f * 1.5f : f * 0.9f, on ? f * 2.0f : f * 0.65f, 0.075f, on ? 0.22f : 0.14f, on ? 1 : 0, 0.0f);
        break;
      }
      case BC_SFX_TYPE_KEY: {
        float f = 330.0f + (float)(a0 % 8u) * 55.0f;
        push_sfx(f, f * 1.02f, 0.065f, 0.16f, 1, 0.0f);
        break;
      }
      case BC_SFX_MATCH: {
        uint32_t idx = a0 > 0u ? (a0 - 1u) : 0u;
        if (idx > 9u) idx = 9u;
        float f = k_pent[idx];
        if (a1 >= 11u) {
          uint32_t zlen = a1 - 10u;
          if (zlen > 5u) zlen = 5u;
          if (zlen == 1u) {
            push_sfx(f * 1.25f, f * 1.5f, 0.09f, 0.18f, 1, 0.0f);
          } else if (zlen == 2u) {
            push_sfx(f, f * 1.5f, 0.14f, 0.22f, 1, 0.0f);
            push_sfx(f * 1.5f, f * 2.0f, 0.13f, 0.16f, 0, 0.04f);
          } else if (zlen == 3u) {
            push_sfx(f, f * 1.5f, 0.18f, 0.25f, 1, 0.0f);
            push_sfx(f * 1.5f, f * 2.0f, 0.18f, 0.22f, 2, 0.04f);
            push_sfx(f * 2.0f, f * 2.5f, 0.16f, 0.15f, 0, 0.08f);
          } else {
            /* 4-code Mega-Zap / 5-code Hyper-Zap */
            push_sfx(110.0f, 44.0f, 0.30f, 0.30f, 0, 0.0f);
            push_sfx(f, f * 2.0f, 0.24f, 0.26f, 2, 0.0f);
            push_sfx(f * 1.5f, f * 2.5f, 0.22f, 0.22f, 1, 0.045f);
            push_sfx(f * 2.0f, f * 3.0f, 0.24f, 0.20f, 0, 0.09f);
          }
        } else {
          push_sfx(f, f * 1.5f, 0.15f, 0.22f, 1, 0.0f);
          push_sfx(f * 1.5f, f * 2.0f, 0.14f, 0.16f, 0, 0.045f);
        }
        break;
      }
      case BC_SFX_WRONG:
        push_sfx(175.0f, 92.0f, 0.20f, 0.26f, 2, 0.0f);
        break;
      case BC_SFX_LEVEL_UP:
      case BC_SFX_FEVER:
        push_sfx(523.25f, 523.25f, 0.14f, 0.20f, 1, 0.00f);
        push_sfx(659.25f, 659.25f, 0.14f, 0.20f, 1, 0.06f);
        push_sfx(783.99f, 783.99f, 0.18f, 0.22f, 1, 0.12f);
        push_sfx(1046.5f, 1046.5f, 0.24f, 0.24f, 0, 0.18f);
        break;
      case BC_SFX_MORSE_DIT:
        push_cw_pulse(u, gap, 600.0f, 1, 1);
        break;
      case BC_SFX_MORSE_DAH:
        push_cw_pulse(u * 3.0f, gap, 600.0f, 1, 1);
        break;

      case BC_SFX_MORSE_PLAY: {
        /* Play full CW character for RX listen mode */
        uint32_t packed = bc_morse_code_for_char(a0);
        uint32_t len = (packed >> 8u) & 0xFFu;
        uint32_t bits = packed & 0xFFu;
        for (uint32_t k = 0; k < len; k++) {
          int is_dah = (int)((bits >> (len - 1u - k)) & 1u);
          push_cw_pulse(is_dah ? u * 3.0f : u, u, 600.0f, 0, 0);
        }
        break;
      }
      case BC_SFX_SHIFT_SLIDE:
        push_sfx(a1 ? 460.0f : 380.0f, a1 ? 540.0f : 310.0f, 0.06f, 0.16f, 1, 0.0f);
        break;
      case BC_SFX_SHIFT_FUSE:
        push_sfx(392.0f, 784.0f, 0.18f, 0.24f, 1, 0.0f);
        push_sfx(523.25f, 1046.5f, 0.22f, 0.20f, 0, 0.05f);
        break;
      default:
        break;
    }
  }
  m->sfx_count = 0u;
}

void cw_audio_set_key_down(int down) {
  atomic_store_explicit(&g_key_down, down ? 1 : 0, memory_order_release);
  if (down) atomic_store_explicit(&g_click_trig, 1, memory_order_release);
}
