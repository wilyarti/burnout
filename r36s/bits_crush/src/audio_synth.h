#ifndef AUDIO_SYNTH_H
#define AUDIO_SYNTH_H

/* Real-time 44.1 kHz stereo synthwave soundtrack + 600 Hz CW tone & arcade SFX engine.
 * Zero powf() in the audio callback (precomputed MIDI LUT) + pthread mutex sync
 * for glitch-free audio on Linux (PulseAudio/PipeWire/ALSA) and R36S RK3326. */

#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <string.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define AUDIO_SR 44100.0f
#define MAX_VOICES 12
#define SCOPE_SAMPLES 128

enum {
  VOICE_CW_TONE = 1,
  VOICE_CRUSH   = 2,
  VOICE_HIT     = 3,
  VOICE_FEVER   = 4
};

typedef struct {
  int active;
  int type;
  float phase;
  float freq;
  float dur;
  float t;
  float pan;   /* -1.0 left .. +1.0 right */
  float gain;
  uint32_t rng;
} synth_voice_t;

typedef struct {
  int music_on;
  float music_time;
  float lead_phase;
  float bass_phase;
  float pad_phase[3];
  float beat_pulse;   /* 0..1 visual pulse exported to renderer */
  uint32_t hat_rng;
  synth_voice_t voices[MAX_VOICES];
  float scope[SCOPE_SAMPLES];
  int scope_pos;

  /* Exact-ratio 600 Hz ITU CW sequencer for MORSE RX audio copy */
  char rx_seq[8];
  int rx_len;
  int rx_idx;
  int rx_in_gap;
  float rx_unit;
  float rx_timer;
  float rx_phase;
  int rx_playing;
} audio_engine_t;

static audio_engine_t g_audio;
static float g_midi_hz[128];
static pthread_mutex_t g_audio_mu = PTHREAD_MUTEX_INITIALIZER;

static void audio_init_state(void) {
  pthread_mutex_lock(&g_audio_mu);
  memset(&g_audio, 0, sizeof(g_audio));
  g_audio.music_on = 1;
  g_audio.hat_rng = 0xCAFEBABEu;
  for (int m = 0; m < 128; m++) {
    g_midi_hz[m] = 440.0f * powf(2.0f, (float)(m - 69) / 12.0f);
  }
  pthread_mutex_unlock(&g_audio_mu);
}

static void audio_trigger_voice(int type, float freq, float dur, float pan, float gain) {
  pthread_mutex_lock(&g_audio_mu);
  int slot = 0;
  for (int i = 0; i < MAX_VOICES; i++) {
    if (!g_audio.voices[i].active) { slot = i; break; }
    if (g_audio.voices[i].t > g_audio.voices[slot].t) slot = i;
  }
  synth_voice_t *v = &g_audio.voices[slot];
  v->active = 1;
  v->type = type;
  v->phase = 0.0f;
  v->freq = freq;
  v->dur = dur;
  v->t = 0.0f;
  v->pan = pan;
  v->gain = gain;
  v->rng = 0x1337u + (uint32_t)(slot * 997);
  pthread_mutex_unlock(&g_audio_mu);
}

static void audio_play_cw_dur(float dur, float pan) {
  if (dur < 0.035f) dur = 0.035f;
  if (dur > 0.55f) dur = 0.55f;
  audio_trigger_voice(VOICE_CW_TONE, 600.0f, dur, pan, 0.42f);
}

static void audio_play_dit(float pan)   { audio_trigger_voice(VOICE_CW_TONE, 600.0f, 0.075f, pan, 0.42f); }
static inline void audio_play_dah(float pan)   { audio_trigger_voice(VOICE_CW_TONE, 600.0f, 0.210f, pan, 0.42f); }
static void audio_play_crush(float pan, int combo) {
  int c = combo > 8 ? 8 : (combo < 0 ? 0 : combo);
  static const float k_comb_mult[9] = {
    1.000f, 1.060f, 1.124f, 1.191f, 1.262f, 1.338f, 1.419f, 1.504f, 1.594f
  };
  audio_trigger_voice(VOICE_CRUSH, 523.25f * k_comb_mult[c], 0.22f, pan, 0.34f);
}
static void audio_play_hit(float pan)   { audio_trigger_voice(VOICE_HIT, 130.0f, 0.26f, pan, 0.45f); }
static void audio_play_fever(void)      { audio_trigger_voice(VOICE_FEVER, 330.0f, 0.55f, 0.0f, 0.40f); }

static void audio_play_morse_code(const char *code, float unit_s) {
  if (!code || !code[0]) return;
  pthread_mutex_lock(&g_audio_mu);
  g_audio.rx_playing = 0;
  int len = (int)strlen(code);
  if (len > 7) len = 7;
  memcpy(g_audio.rx_seq, code, (size_t)len);
  g_audio.rx_seq[len] = '\0';
  g_audio.rx_len = len;
  g_audio.rx_idx = 0;
  g_audio.rx_in_gap = 0;
  g_audio.rx_unit = (unit_s < 0.045f) ? 0.045f : (unit_s > 0.18f ? 0.18f : unit_s);
  g_audio.rx_timer = 0.0f;
  g_audio.rx_phase = 0.0f;
  g_audio.rx_playing = 1;
  pthread_mutex_unlock(&g_audio_mu);
}

static void audio_stop_morse_rx(void) {
  pthread_mutex_lock(&g_audio_mu);
  g_audio.rx_playing = 0;
  pthread_mutex_unlock(&g_audio_mu);
}

static void audio_sdl_callback(void *userdata, uint8_t *stream, int len) {
  (void)userdata;
  float *out = (float *)stream;
  int frames = len / (int)(sizeof(float) * 2);
  const float dt = 1.0f / AUDIO_SR;

  /* 64-step synthwave progression (Am - F - C - G) @ 128 BPM (16th note = 0.1171875s) */
  static const int lead_notes[32] = {
    69, 0, 72, 0, 76, 0, 72, 71,  69, 0, 64, 0, 69, 0, 72, 0,
    72, 0, 76, 0, 79, 0, 76, 72,  76, 0, 79, 0, 81, 0, 79, 0
  };
  static const int bass_roots[4] = { 45, 41, 48, 43 }; /* A2, F2, C3, G2 */
  static const int chords[4][3] = {
    { 57, 60, 64 }, /* Am */
    { 53, 57, 60 }, /* F */
    { 60, 64, 67 }, /* C */
    { 55, 59, 62 }  /* G */
  };

  pthread_mutex_lock(&g_audio_mu);
  for (int i = 0; i < frames; i++) {
    float L = 0.0f, R = 0.0f;
    float cw_sig = 0.0f;

    if (g_audio.music_on) {
      g_audio.music_time += dt;
      /* Keep music_time wrapped cleanly every 64 steps (7.5s) to avoid float precision drift */
      if (g_audio.music_time >= 7.5f) g_audio.music_time -= 7.5f;
      float step_f = g_audio.music_time * 8.5333333f; /* 1 / 0.1171875 */
      int step = ((int)step_f) & 63;
      float step_frac = step_f - floorf(step_f);
      int bar = (step >> 4) & 3;

      float mduck = g_audio.rx_playing ? 0.35f : 1.0f;

      int qstep = step & 3;
      float kick = 0.0f;
      if (qstep == 0 && step_frac < 0.85f) {
        float kt = step_frac * 0.1171875f;
        float kenv = expf(-kt * 16.0f);
        float kf = 135.0f * kenv * kenv + 42.0f;
        kick = sinf(6.2831853f * kf * kt) * kenv * 0.24f;
        g_audio.beat_pulse = kenv;
      } else {
        g_audio.beat_pulse *= 0.9994f;
      }

      float hat = 0.0f;
      if ((step & 1) == 1 && step_frac < 0.25f) {
        g_audio.hat_rng = g_audio.hat_rng * 1664525u + 1013904223u;
        float n = ((float)((int32_t)(g_audio.hat_rng >> 16) & 0x7FFF) / 16384.0f) - 1.0f;
        hat = n * (1.0f - step_frac * 4.0f) * 0.035f;
      }

      int bnote = bass_roots[bar] + ((qstep == 2) ? 12 : 0);
      float bf = g_midi_hz[bnote];
      g_audio.bass_phase += bf * dt;
      if (g_audio.bass_phase >= 1.0f) g_audio.bass_phase -= 1.0f;
      float bass_env = 1.0f - step_frac;
      bass_env *= bass_env;
      float saw = (2.0f * g_audio.bass_phase - 1.0f);
      float sub = sinf(6.2831853f * g_audio.bass_phase);
      float bass = (saw * 0.55f + sub * 0.45f) * bass_env * 0.14f;

      float padL = 0.0f, padR = 0.0f;
      for (int c = 0; c < 3; c++) {
        float pf = g_midi_hz[chords[bar][c]];
        g_audio.pad_phase[c] += pf * dt;
        if (g_audio.pad_phase[c] >= 1.0f) g_audio.pad_phase[c] -= 1.0f;
        float tri = 4.0f * fabsf(g_audio.pad_phase[c] - 0.5f) - 1.0f;
        if (c == 0) { padL += tri * 0.032f; padR += tri * 0.022f; }
        else if (c == 1) { padL += tri * 0.026f; padR += tri * 0.026f; }
        else { padL += tri * 0.022f; padR += tri * 0.032f; }
      }

      int ln = lead_notes[step & 31];
      float lead = 0.0f;
      if (ln > 0) {
        float lf = g_midi_hz[ln];
        g_audio.lead_phase += lf * dt;
        if (g_audio.lead_phase >= 1.0f) g_audio.lead_phase -= 1.0f;
        float pulse = (g_audio.lead_phase < 0.25f) ? 1.0f : -1.0f;
        float lenv = (1.0f - step_frac);
        lenv *= lenv * lenv;
        lead = pulse * lenv * 0.055f;
      }

      L += (kick + hat + bass + padL + lead * 0.9f) * mduck;
      R += (kick + hat + bass + padR + lead * 1.1f) * mduck;
    } else {
      g_audio.beat_pulse *= 0.999f;
    }

    /* MORSE RX ITU-R 1:3:1 audio sequencer */
    if (g_audio.rx_playing && g_audio.rx_idx < g_audio.rx_len) {
      char sym = g_audio.rx_seq[g_audio.rx_idx];
      float dur = g_audio.rx_in_gap ? g_audio.rx_unit : (sym == '-' ? g_audio.rx_unit * 3.0f : g_audio.rx_unit);
      g_audio.rx_timer += dt;
      if (!g_audio.rx_in_gap) {
        float ramp = 0.005f;
        float env = 1.0f;
        if (g_audio.rx_timer < ramp) env = g_audio.rx_timer / ramp;
        else if (g_audio.rx_timer > dur - ramp) env = (dur - g_audio.rx_timer) / ramp;
        if (env < 0.0f) env = 0.0f;
        g_audio.rx_phase += 650.0f * dt;
        if (g_audio.rx_phase >= 1.0f) g_audio.rx_phase -= 1.0f;
        float s = sinf(6.2831853f * g_audio.rx_phase) * env * 0.48f;
        L += s;
        R += s;
        cw_sig += s;
      }
      if (g_audio.rx_timer >= dur) {
        g_audio.rx_timer = 0.0f;
        if (g_audio.rx_in_gap) {
          g_audio.rx_in_gap = 0;
          g_audio.rx_idx++;
          if (g_audio.rx_idx >= g_audio.rx_len) g_audio.rx_playing = 0;
        } else {
          if (g_audio.rx_idx + 1 < g_audio.rx_len) {
            g_audio.rx_in_gap = 1;
          } else {
            g_audio.rx_playing = 0;
          }
        }
      }
    }

    /* Mix active SFX + 600 Hz CW tones */
    for (int v = 0; v < MAX_VOICES; v++) {
      synth_voice_t *vc = &g_audio.voices[v];
      if (!vc->active) continue;
      vc->t += dt;
      if (vc->t >= vc->dur) { vc->active = 0; continue; }

      float s = 0.0f;
      if (vc->type == VOICE_CW_TONE) {
        float ramp = 0.005f;
        float env = 1.0f;
        if (vc->t < ramp) env = vc->t / ramp;
        else if (vc->t > vc->dur - ramp) env = (vc->dur - vc->t) / ramp;
        if (env < 0.0f) env = 0.0f;
        vc->phase += vc->freq * dt;
        if (vc->phase >= 1.0f) vc->phase -= 1.0f;
        s = sinf(6.2831853f * vc->phase) * env * vc->gain;
        cw_sig += s;
      } else if (vc->type == VOICE_CRUSH) {
        static const float mults[4] = { 1.0f, 1.25f, 1.5f, 2.0f };
        int idx = (int)(vc->t / (vc->dur * 0.25f));
        if (idx > 3) idx = 3;
        float f = vc->freq * mults[idx];
        vc->phase += f * dt;
        if (vc->phase >= 1.0f) vc->phase -= 1.0f;
        float sq = (vc->phase < 0.3f) ? 1.0f : -1.0f;
        float env = (1.0f - vc->t / vc->dur);
        s = (sq * 0.5f + sinf(6.2831853f * vc->phase) * 0.5f) * env * vc->gain;
      } else if (vc->type == VOICE_HIT) {
        vc->rng = vc->rng * 1664525u + 1013904223u;
        float n = ((float)((int32_t)(vc->rng >> 16) & 0x7FFF) / 16384.0f) - 1.0f;
        float prog = vc->t / vc->dur;
        float f = vc->freq * (1.0f - 0.65f * prog);
        vc->phase += f * dt;
        if (vc->phase >= 1.0f) vc->phase -= 1.0f;
        float env = (1.0f - prog) * (1.0f - prog);
        s = (sinf(6.2831853f * vc->phase) * 0.65f + n * 0.35f) * env * vc->gain;
      } else if (vc->type == VOICE_FEVER) {
        float prog = vc->t / vc->dur;
        float f = vc->freq + 900.0f * prog;
        vc->phase += f * dt;
        if (vc->phase >= 1.0f) vc->phase -= 1.0f;
        float env = sinf(3.14159265f * prog);
        s = sinf(6.2831853f * vc->phase) * env * vc->gain;
      }

      float gL = (vc->pan <= 0.0f) ? 1.0f : (1.0f - vc->pan * 0.5f);
      float gR = (vc->pan >= 0.0f) ? 1.0f : (1.0f + vc->pan * 0.5f);
      L += s * gL;
      R += s * gR;
    }

    if (L > 0.95f) L = 0.95f; else if (L < -0.95f) L = -0.95f;
    if (R > 0.95f) R = 0.95f; else if (R < -0.95f) R = -0.95f;
    out[i * 2 + 0] = L;
    out[i * 2 + 1] = R;

    if ((i & 7) == 0) {
      g_audio.scope[g_audio.scope_pos] = cw_sig * 2.2f + (L + R) * 0.25f;
      g_audio.scope_pos = (g_audio.scope_pos + 1) & (SCOPE_SAMPLES - 1);
    }
  }
  pthread_mutex_unlock(&g_audio_mu);
}

#endif /* AUDIO_SYNTH_H */
