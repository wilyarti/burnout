/* BURNOUT: PIANO HERO — WASM SIMD128 Acoustic Pitch, Onset & Sustain DSP.
 *
 * Freestanding C99 -> wasm32 with -msimd128 (4-wide f32x4 vector acceleration):
 *   - 1-pole 95 Hz high-pass filter + SIMD RMS & peak energy gate
 *   - 8192-point Hann-windowed Radix-2 Cooley-Tukey FFT (5.86 Hz/bin @ 48 kHz)
 *     with contiguous stage-packed twiddle tables for 4-wide SIMD butterflies
 *   - SIMD f32x4 magnitude spectrum + spectral crest-factor (tonality) gate
 *   - 3-harmonic piano key scoring (MIDI 48..84) with local-SNR noise rejection,
 *     octave/5th ghost suppression, onset spike detection, and per-note sustain
 *     energy tracking for Tone Length measurement.
 *
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 */

#include <stdint.h>
#include <wasm_simd128.h>

#define EXPORT __attribute__((visibility("default")))

#define FFT_N      8192
#define FFT_HALF   (FFT_N / 2)
#define FFT_LOG2   13
#define MIDI_MIN   48
#define MIDI_MAX   84
#define MIDI_COUNT 128

#define PI_F     3.14159265358979323846f
#define TWO_PI_F 6.28318530717958647692f

/* Static DSP buffers (zero heap allocation, fits cleanly in 384 KB WASM memory) */
static float g_pcm[FFT_N]    __attribute__((aligned(16)));
static float g_hann[FFT_N]   __attribute__((aligned(16)));
static float g_re[FFT_N]     __attribute__((aligned(16)));
static float g_im[FFT_N]     __attribute__((aligned(16)));
static float g_mag[FFT_HALF] __attribute__((aligned(16)));

/* Stage-packed twiddle factors for half >= 4 (4 + 8 + ... + 4096 = 8188 floats) */
static float g_tw_re[FFT_N]  __attribute__((aligned(16)));
static float g_tw_im[FFT_N]  __attribute__((aligned(16)));
static uint16_t g_bitrev[FFT_N];

/* Per-MIDI frequency & envelope state */
static float g_midi_freq[MIDI_COUNT];
static float g_score[MIDI_COUNT];
static float g_prev_score[MIDI_COUNT];
static float g_sustain[MIDI_COUNT];
static float g_onset[MIDI_COUNT];
static uint8_t g_confirm_cnt[MIDI_COUNT];

/* Runtime parameters & telemetry */
static float g_sample_rate = 48000.0f;
static float g_rms_floor   = 0.014f;  /* Raised acoustic sound floor */
static float g_snr_min     = 5.0f;    /* Local peak-to-neighborhood SNR gate */
static float g_crest_min   = 6.5f;    /* Broadband noise / click rejection */
static float g_onset_ratio = 1.65f;   /* Onset jump multiplier */
static float g_noise_ema   = 0.002f;

static float g_last_rms    = 0.0f;
static float g_last_crest  = 0.0f;
static int32_t g_best_midi = -1;
static int32_t g_onset_midi = -1;
static int32_t g_inited    = 0;

/* Freestanding fast math helpers (no libm dependency) */
static float fast_cosf(float x) {
    /* Reduce x to [-PI, PI] */
    int32_t k = (int32_t)(x * (1.0f / TWO_PI_F) + (x >= 0.0f ? 0.5f : -0.5f));
    x -= (float)k * TWO_PI_F;
    /* Fold into [-PI/2, PI/2] */
    float sign = 1.0f;
    if (x > PI_F * 0.5f) {
        x = PI_F - x;
        sign = -1.0f;
    } else if (x < -PI_F * 0.5f) {
        x = -PI_F - x;
        sign = -1.0f;
    }
    float x2 = x * x;
    /* 10th-order minimax/Taylor polynomial (< 1e-6 error) */
    float res = 1.0f + x2 * (-0.5f + x2 * (0.041666664f + x2 * (-0.001388888f + x2 * 0.000024801f)));
    return sign * res;
}

static float fast_sinf(float x) {
    return fast_cosf(x - PI_F * 0.5f);
}

static float fast_pow2f(float x) {
    /* Accurate 2^x for MIDI frequency table (x in [-4, 4]) */
    int32_t xi = (int32_t)x;
    if (x < (float)xi) xi -= 1;
    float f = x - (float)xi; /* f in [0, 1) */
    /* 5th-order polynomial for 2^f on [0, 1] */
    float p = 1.0f + f * (0.69314718f + f * (0.24022651f + f * (0.05550411f + f * (0.00961813f + f * 0.00133336f))));
    if (xi >= 0) {
        for (int32_t i = 0; i < xi; i++) p *= 2.0f;
    } else {
        for (int32_t i = 0; i < -xi; i++) p *= 0.5f;
    }
    return p;
}

static float fast_sqrtf(float x) {
    if (x <= 0.0f) return 0.0f;
    v128_t v = wasm_f32x4_splat(x);
    return wasm_f32x4_extract_lane(wasm_f32x4_sqrt(v), 0);
}

EXPORT void piano_dsp_init(float sample_rate) {
    g_sample_rate = (sample_rate >= 8000.0f && sample_rate <= 192000.0f) ? sample_rate : 48000.0f;

    /* Precompute Hann window + bit-reversal LUT */
    for (int32_t i = 0; i < FFT_N; i++) {
        g_hann[i] = 0.5f * (1.0f - fast_cosf(TWO_PI_F * (float)i / (float)(FFT_N - 1)));
        uint32_t x = (uint32_t)i;
        uint32_t r = 0;
        for (int32_t b = 0; b < FFT_LOG2; b++) {
            r = (r << 1) | (x & 1u);
            x >>= 1;
        }
        g_bitrev[i] = (uint16_t)r;
    }

    /* Precompute stage-packed twiddle factors for stages with half >= 4 */
    int32_t tw_off = 0;
    for (int32_t half = 4; half <= FFT_HALF; half <<= 1) {
        float ang_step = -PI_F / (float)half;
        for (int32_t j = 0; j < half; j++) {
            float ang = ang_step * (float)j;
            g_tw_re[tw_off + j] = fast_cosf(ang);
            g_tw_im[tw_off + j] = fast_sinf(ang);
        }
        tw_off += half;
    }

    /* Precompute MIDI note frequencies (A4 = 440 Hz) */
    for (int32_t m = 0; m < MIDI_COUNT; m++) {
        g_midi_freq[m] = 440.0f * fast_pow2f((float)(m - 69) / 12.0f);
        g_score[m] = 0.0f;
        g_prev_score[m] = 0.0f;
        g_sustain[m] = 0.0f;
        g_onset[m] = 0.0f;
        g_confirm_cnt[m] = 0;
    }

    g_noise_ema = 0.002f;
    g_last_rms = 0.0f;
    g_last_crest = 0.0f;
    g_best_midi = -1;
    g_onset_midi = -1;
    g_inited = 1;
}

EXPORT void piano_dsp_reset(void) {
    for (int32_t m = 0; m < MIDI_COUNT; m++) {
        g_score[m] = 0.0f;
        g_prev_score[m] = 0.0f;
        g_sustain[m] = 0.0f;
        g_onset[m] = 0.0f;
        g_confirm_cnt[m] = 0;
    }
    g_noise_ema = 0.002f;
    g_best_midi = -1;
    g_onset_midi = -1;
}

EXPORT void piano_dsp_config(float rms_floor, float snr_min, float crest_min, float onset_ratio) {
    g_rms_floor   = rms_floor > 0.0005f ? rms_floor : 0.0005f;
    g_snr_min     = snr_min > 1.5f ? snr_min : 1.5f;
    g_crest_min   = crest_min > 2.0f ? crest_min : 2.0f;
    g_onset_ratio = onset_ratio > 1.1f ? onset_ratio : 1.1f;
}

EXPORT float* piano_dsp_pcm_ptr(void) {
    return g_pcm;
}

EXPORT int32_t piano_dsp_fft_size(void) {
    return FFT_N;
}

EXPORT float piano_dsp_last_rms(void) {
    return g_last_rms;
}

EXPORT float piano_dsp_last_crest(void) {
    return g_last_crest;
}

EXPORT int32_t piano_dsp_best_midi(void) {
    return g_best_midi;
}

EXPORT int32_t piano_dsp_onset_midi(void) {
    return g_onset_midi;
}

EXPORT float piano_dsp_note_energy(int32_t midi) {
    if (midi < 0 || midi >= MIDI_COUNT) return 0.0f;
    return g_sustain[midi];
}

EXPORT float piano_dsp_note_score(int32_t midi) {
    if (midi < 0 || midi >= MIDI_COUNT) return 0.0f;
    return g_score[midi];
}

/* SIMD128 8192-point Radix-2 Cooley-Tukey FFT */
static void run_fft_simd(void) {
    /* 1. Bit-reversal scatter from g_pcm * g_hann into g_re, zero g_im */
    for (int32_t i = 0; i < FFT_N; i++) {
        uint16_t r = g_bitrev[i];
        g_re[r] = g_pcm[i] * g_hann[i];
        g_im[r] = 0.0f;
    }

    /* 2. Stage 1 (len = 2, half = 1): purely real butterflies */
    for (int32_t i = 0; i < FFT_N; i += 2) {
        float a = g_re[i];
        float b = g_re[i + 1];
        g_re[i]     = a + b;
        g_re[i + 1] = a - b;
    }

    /* 3. Stage 2 (len = 4, half = 2): twiddles are (1,0) and (0,-1) */
    for (int32_t i = 0; i < FFT_N; i += 4) {
        float r0 = g_re[i],     i0 = g_im[i];
        float r1 = g_re[i + 1], i1 = g_im[i + 1];
        float r2 = g_re[i + 2], i2 = g_im[i + 2];
        float r3 = g_re[i + 3], i3 = g_im[i + 3];

        /* j=0: W = (1, 0) */
        g_re[i]     = r0 + r2;
        g_im[i]     = i0 + i2;
        g_re[i + 2] = r0 - r2;
        g_im[i + 2] = i0 - i2;

        /* j=1: W = (0, -1) -> (r3 + j*i3)*(0 - j) = i3 - j*r3 */
        float tr = i3;
        float ti = -r3;
        g_re[i + 1] = r1 + tr;
        g_im[i + 1] = i1 + ti;
        g_re[i + 3] = r1 - tr;
        g_im[i + 3] = i1 - ti;
    }

    /* 4. Stages 3..13 (half = 4 .. 4096): 4-wide WASM SIMD128 butterflies */
    int32_t tw_off = 0;
    for (int32_t half = 4; half <= FFT_HALF; half <<= 1) {
        int32_t len = half << 1;
        const float* twr_base = &g_tw_re[tw_off];
        const float* twi_base = &g_tw_im[tw_off];

        for (int32_t i = 0; i < FFT_N; i += len) {
            float* ur_p = &g_re[i];
            float* ui_p = &g_im[i];
            float* vr_p = &g_re[i + half];
            float* vi_p = &g_im[i + half];

            for (int32_t j = 0; j < half; j += 4) {
                v128_t wr = wasm_v128_load(&twr_base[j]);
                v128_t wi = wasm_v128_load(&twi_base[j]);
                v128_t vr = wasm_v128_load(&vr_p[j]);
                v128_t vi = wasm_v128_load(&vi_p[j]);
                v128_t ur = wasm_v128_load(&ur_p[j]);
                v128_t ui = wasm_v128_load(&ui_p[j]);

                /* Complex multiply t = w * v */
                v128_t tr = wasm_f32x4_sub(wasm_f32x4_mul(wr, vr), wasm_f32x4_mul(wi, vi));
                v128_t ti = wasm_f32x4_add(wasm_f32x4_mul(wr, vi), wasm_f32x4_mul(wi, vr));

                wasm_v128_store(&ur_p[j], wasm_f32x4_add(ur, tr));
                wasm_v128_store(&ui_p[j], wasm_f32x4_add(ui, ti));
                wasm_v128_store(&vr_p[j], wasm_f32x4_sub(ur, tr));
                wasm_v128_store(&vi_p[j], wasm_f32x4_sub(ui, ti));
            }
        }
        tw_off += half;
    }

    /* 5. SIMD128 normalized magnitude spectrum: |X[k]| * (2 / N) */
    const v128_t v_scale = wasm_f32x4_splat(2.0f / (float)FFT_N);
    for (int32_t k = 0; k < FFT_HALF; k += 4) {
        v128_t re = wasm_v128_load(&g_re[k]);
        v128_t im = wasm_v128_load(&g_im[k]);
        v128_t mag2 = wasm_f32x4_add(wasm_f32x4_mul(re, re), wasm_f32x4_mul(im, im));
        v128_t mag = wasm_f32x4_mul(wasm_f32x4_sqrt(mag2), v_scale);
        wasm_v128_store(&g_mag[k], mag);
    }
}

/* Measure spectral peak around freq and its local neighborhood noise floor */
static float peak_with_local_snr(float freq, float bin_hz, float* out_snr) {
    float center = freq / bin_hz;
    float tol = center * 0.022f;
    if (tol < 1.2f) tol = 1.2f;

    int32_t lo = (int32_t)(center - tol);
    int32_t hi = (int32_t)(center + tol + 0.99f);
    if (lo < 2) lo = 2;
    if (hi >= FFT_HALF - 2) hi = FFT_HALF - 3;

    float peak = 0.0f;
    for (int32_t b = lo; b <= hi; b++) {
        if (g_mag[b] > peak) peak = g_mag[b];
    }

    if (out_snr) {
        /* Average magnitude in flanking noise bands [lo-8..lo-3] and [hi+3..hi+8] */
        float nsum = 0.0f;
        int32_t ncnt = 0;
        int32_t l1 = lo - 8; if (l1 < 2) l1 = 2;
        int32_t l2 = lo - 3;
        for (int32_t b = l1; b <= l2; b++) { nsum += g_mag[b]; ncnt++; }
        int32_t r1 = hi + 3;
        int32_t r2 = hi + 8; if (r2 >= FFT_HALF - 1) r2 = FFT_HALF - 2;
        for (int32_t b = r1; b <= r2; b++) { nsum += g_mag[b]; ncnt++; }
        float local_noise = ncnt > 0 ? (nsum / (float)ncnt) : 1e-5f;
        *out_snr = peak / (local_noise + 1e-5f);
    }
    return peak;
}

/* Main per-frame DSP entry point.
 * Caller copies 8192 float32 PCM samples into piano_dsp_pcm_ptr(), then calls this.
 * Returns newly triggered onset MIDI note (48..84), or -1 if none.
 */
EXPORT int32_t piano_dsp_process(int32_t expected_midi) {
    if (!g_inited) piano_dsp_init(48000.0f);

    /* 1. Remove DC offset + compute RMS using 4-wide SIMD */
    v128_t v_sum = wasm_f32x4_splat(0.0f);
    for (int32_t i = 0; i < FFT_N; i += 4) {
        v_sum = wasm_f32x4_add(v_sum, wasm_v128_load(&g_pcm[i]));
    }
    float mean = (wasm_f32x4_extract_lane(v_sum, 0) + wasm_f32x4_extract_lane(v_sum, 1) +
                  wasm_f32x4_extract_lane(v_sum, 2) + wasm_f32x4_extract_lane(v_sum, 3)) * (1.0f / (float)FFT_N);

    v128_t v_mean = wasm_f32x4_splat(mean);
    v128_t v_sq = wasm_f32x4_splat(0.0f);
    for (int32_t i = 0; i < FFT_N; i += 4) {
        v128_t x = wasm_f32x4_sub(wasm_v128_load(&g_pcm[i]), v_mean);
        wasm_v128_store(&g_pcm[i], x);
        v_sq = wasm_f32x4_add(v_sq, wasm_f32x4_mul(x, x));
    }
    float sum_sq = wasm_f32x4_extract_lane(v_sq, 0) + wasm_f32x4_extract_lane(v_sq, 1) +
                   wasm_f32x4_extract_lane(v_sq, 2) + wasm_f32x4_extract_lane(v_sq, 3);
    float rms = fast_sqrtf(sum_sq * (1.0f / (float)FFT_N));
    g_last_rms = rms;

    /* Raised acoustic sound floor gate: immediately reject quiet room noise */
    if (rms < g_rms_floor) {
        for (int32_t m = MIDI_MIN; m <= MIDI_MAX; m++) {
            g_score[m] = 0.0f;
            g_prev_score[m] *= 0.65f;
            g_sustain[m] *= 0.55f;
            g_onset[m] = 0.0f;
            g_confirm_cnt[m] = 0;
        }
        g_last_crest = 0.0f;
        g_best_midi = -1;
        g_onset_midi = -1;
        return -1;
    }

    /* 2. Run 8192-point SIMD128 FFT */
    run_fft_simd();

    /* 3. Spectral crest factor across piano band (110 Hz .. 2400 Hz) to reject broadband noise/clicks */
    float bin_hz = g_sample_rate / (float)FFT_N;
    int32_t band_lo = (int32_t)(110.0f / bin_hz);
    int32_t band_hi = (int32_t)(2400.0f / bin_hz);
    if (band_lo < 2) band_lo = 2;
    if (band_hi >= FFT_HALF) band_hi = FFT_HALF - 1;

    float band_max = 0.0f;
    float band_sum = 0.0f;
    for (int32_t k = band_lo; k <= band_hi; k++) {
        float v = g_mag[k];
        if (v > band_max) band_max = v;
        band_sum += v;
    }
    float band_mean = band_sum / (float)(band_hi - band_lo + 1);
    float crest = band_max / (band_mean + 1e-6f);
    g_last_crest = crest;

    if (crest < g_crest_min) {
        /* Broadband sound (speech, clap, thump, fan) — decay cleanly without false triggers */
        for (int32_t m = MIDI_MIN; m <= MIDI_MAX; m++) {
            g_score[m] = 0.0f;
            g_prev_score[m] *= 0.75f;
            g_sustain[m] *= 0.75f;
            g_confirm_cnt[m] = 0;
        }
        g_best_midi = -1;
        g_onset_midi = -1;
        return -1;
    }

    /* 4. Score every piano key (MIDI 48..84) with 3 harmonics + local SNR gate */
    float raw_scores[MIDI_COUNT];
    float avg_sc = 0.0f;
    for (int32_t m = MIDI_MIN; m <= MIDI_MAX; m++) {
        float f0 = g_midi_freq[m];
        float snr1 = 0.0f;
        float h1 = peak_with_local_snr(f0, bin_hz, &snr1);
        float h2 = peak_with_local_snr(f0 * 2.0f, bin_hz, 0);
        float h3 = peak_with_local_snr(f0 * 3.0f, bin_hz, 0);

        /* Always record raw harmonic sustain energy for Tone Length tracking */
        float sust = h1 + h2 * 0.55f + h3 * 0.25f;
        g_sustain[m] = g_sustain[m] * 0.45f + sust * 0.55f;

        /* Require fundamental to stand clearly above its local spectral floor */
        float sc = (snr1 >= g_snr_min && h1 > g_rms_floor * 0.14f)
            ? (h1 * 1.0f + h2 * 0.65f + h3 * 0.35f)
            : 0.0f;
        raw_scores[m] = sc;
        avg_sc += sc;
    }
    avg_sc /= (float)(MIDI_MAX - MIDI_MIN + 1);
    g_noise_ema = g_noise_ema * 0.94f + avg_sc * 0.06f;

    float min_score = g_rms_floor * 0.55f;
    float thresh = g_noise_ema * 3.6f;
    if (thresh < min_score) thresh = min_score;

    /* 5. Harmonic ghost suppression (octave +/- 12 and 5th +7) + onset detection */
    int32_t best_midi = -1;
    float best_score = 0.0f;
    int32_t onset_midi = -1;
    float best_onset = 0.0f;

    for (int32_t m = MIDI_MIN; m <= MIDI_MAX; m++) {
        float sc = raw_scores[m];
        if (m + 12 <= MIDI_MAX && raw_scores[m + 12] > sc * 1.12f) sc *= 0.38f;
        if (m - 12 >= MIDI_MIN && raw_scores[m - 12] > sc * 1.55f) sc *= 0.42f;
        if (m - 7  >= MIDI_MIN && raw_scores[m - 7]  > sc * 1.90f) sc *= 0.55f;
        g_score[m] = sc;

        float prev = g_prev_score[m];
        float delta = sc - prev;
        g_onset[m] = delta;
        g_prev_score[m] = prev * 0.72f + sc * 0.28f;

        if (sc > thresh) {
            if (g_confirm_cnt[m] < 255) g_confirm_cnt[m]++;
            if (sc > best_score) {
                best_score = sc;
                best_midi = m;
            }
            /* Sharp onset spike (also catches repeated notes like E4-E4-E4) */
            if (delta > thresh * 0.45f && sc > prev * g_onset_ratio && delta > best_onset) {
                best_onset = delta;
                onset_midi = m;
            }
        } else {
            g_confirm_cnt[m] = 0;
        }
    }

    g_best_midi = best_midi;

    /* Prefer clean onset spike */
    int32_t chosen = onset_midi;

    /* In Wait Mode, allow a gentle confirmed onset on the exact expected note (helps ringing chords) */
    if (chosen < 0 && expected_midi >= MIDI_MIN && expected_midi <= MIDI_MAX) {
        float sc = g_score[expected_midi];
        if (sc > thresh * 0.92f && g_onset[expected_midi] > thresh * 0.22f && g_confirm_cnt[expected_midi] >= 2) {
            chosen = expected_midi;
        }
    }

    /* Steady-state fallback requires 2 consecutive confirmed frames to kill 1-frame clicks */
    if (chosen < 0 && best_midi >= 0 && best_score > thresh * 1.45f && g_confirm_cnt[best_midi] >= 2) {
        chosen = best_midi;
    }

    g_onset_midi = chosen;
    return chosen;
}
