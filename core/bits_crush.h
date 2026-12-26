/* BURNOUT: BITS CRUSH — Freestanding C99 Core (Zero malloc, Single g_machine Mega-Struct).
 * Compiles to standalone WASM32 (-nostdlib -ffreestanding) and native Android NDK ARM64.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#ifndef BURNOUT_BITS_CRUSH_H
#define BURNOUT_BITS_CRUSH_H

#include <stdint.h>

#define BC_LANES            5
#define BC_FIELD_W          560.0f
#define BC_MAX_PACKETS      16
#define BC_MAX_LASERS       16
#define BC_MAX_PARTICLES    512
#define BC_MAX_RINGS        24
#define BC_MAX_FLOATERS     24
#define BC_MAX_SFX_EVENTS   32
#define BC_MAX_PGS_EVENTS   16
#define BC_MAX_QUADS        1024

/* Game modes (all 3 playable inside the same app & g_machine) */
#define BC_MODE_BINARY      0u /* Classic Bits Crush: binary/hex arcade */
#define BC_MODE_MORSE       1u /* Morse Crush: Koch method CW rhythm arcade */
#define BC_MODE_SHIFT       2u /* Shift Crush: Assembler barrel-shifter & bitfield packer */
#define BC_MODE_MORSE_RX    3u /* Morse RX: Audio-first CW copy (hear sound, pick letter) */
#define BC_MODE_PANGRAM     4u /* Quick Fox Pangram Progression Mode (full A-Z sentences) */

#define BC_SCOPE_SAMPLES    256u
#define BC_MAX_SCOPE_FRAMES 6u
#define BC_SCOPE_SPAN_MS    2400.0f
#define BC_WIN_IDLE         0u
#define BC_WIN_OPEN         1u
#define BC_WIN_PASS         2u
#define BC_WIN_FAIL         3u

/* Morse CW speed presets (strict ITU 1:3:1 dit:dah:gap ratios) */
#define BC_MORSE_SLOW       0u /* ~8 WPM  (150ms dit, 450ms dah) */
#define BC_MORSE_MED        1u /* ~13 WPM (92ms dit,  276ms dah) */
#define BC_MORSE_FAST       2u /* ~22 WPM (55ms dit,  165ms dah) */

#define BC_SHIFT_MAX_ROWS   4u

/* Game phases */
#define BC_PHASE_TITLE      0u
#define BC_PHASE_PLAYING    1u
#define BC_PHASE_PAUSED     2u
#define BC_PHASE_OVER       3u
#define BC_PHASE_COMPLETED  4u

/* Packet flags */
#define BC_PKT_ACTIVE       (1u << 0)
#define BC_PKT_HEX          (1u << 1)
#define BC_PKT_GOLDEN       (1u << 2)
#define BC_PKT_BOSS         (1u << 3)

/* Particle kinds */
#define BC_PT_SHARD         0u
#define BC_PT_STAR          1u
#define BC_PT_COIN          2u /* magnetic coin flying to coin counter */
#define BC_PT_SPARK         3u

/* Passive bitmask flags */
#define BC_PASSIVE_SHIELD_PLUS  (1u << 0)
#define BC_PASSIVE_COMBO_EXT    (1u << 1)
#define BC_PASSIVE_FEVER_FAST   (1u << 2)
#define BC_PASSIVE_GOLD_MAGNET  (1u << 3)
#define BC_PASSIVE_SLOT_LUCK    (1u << 4)
#define BC_PASSIVE_FAST_BONUS   (1u << 5)
#define BC_PASSIVE_FROST_CAP    (1u << 6)
#define BC_PASSIVE_PRISM_FX     (1u << 7)

/* Power-up kinds */
#define BC_PWR_EMP          0u
#define BC_PWR_FREEZE       1u
#define BC_PWR_ZAP          2u
#define BC_PWR_FEVER        3u

/* SFX + Haptic event types emitted by C99 core */
#define BC_SFX_BIT_ON       1u
#define BC_SFX_BIT_OFF      2u
#define BC_SFX_TYPE_KEY     3u
#define BC_SFX_MATCH        4u
#define BC_SFX_MULTI_KILL   5u
#define BC_SFX_COIN         6u
#define BC_SFX_FEVER        7u
#define BC_SFX_BOSS_SPAWN   8u
#define BC_SFX_LEVEL_UP     9u
#define BC_SFX_DAMAGE       10u
#define BC_SFX_WRONG        11u
#define BC_SFX_PWR_EMP      12u
#define BC_SFX_PWR_FREEZE   13u
#define BC_SFX_PWR_ZAP      14u
#define BC_SFX_CLEAR        15u
#define BC_SFX_TAB_HOP      16u
#define BC_SFX_SLOT_WIN     17u
#define BC_SFX_JACKPOT      18u
#define BC_SFX_CRATE_TAP    19u
#define BC_SFX_CRATE_OPEN   20u
#define BC_SFX_MORSE_DIT    21u
#define BC_SFX_MORSE_DAH    22u
#define BC_SFX_MORSE_PLAY   23u
#define BC_SFX_SHIFT_SLIDE  24u
#define BC_SFX_SHIFT_FUSE   25u

/* Google Play Games Services v2 events emitted by C99 core */
#define BC_PGS_SUBMIT_SCORE     1u
#define BC_PGS_UNLOCK_ACH       2u
#define BC_PGS_INCREMENT_ACH    3u
#define BC_PGS_CLOUD_SAVE       4u

/* Achievement IDs */
#define BC_ACH_FIRST_CRUSH      1u
#define BC_ACH_CHAIN_10         2u
#define BC_ACH_CHAIN_25         3u
#define BC_ACH_FIRST_BOSS       4u
#define BC_ACH_BOSS_5           5u
#define BC_ACH_SUGAR_FEVER      6u
#define BC_ACH_BYTE_MASTER      7u
#define BC_ACH_MYTHIC_JACKPOT   8u

/* GPU Quad kinds for WebGL2 / GLES3 instanced renderer */
#define BC_QUAD_PACKET          0u
#define BC_QUAD_LASER           1u
#define BC_QUAD_RING            2u
#define BC_QUAD_SHARD           3u
#define BC_QUAD_STAR            4u
#define BC_QUAD_COIN            5u
#define BC_QUAD_HALO            6u
#define BC_QUAD_EMITTER         7u

/* Callout codes for crisp overlay text */
#define BC_CALL_PTS             0u
#define BC_CALL_SWEET           1u
#define BC_CALL_TASTY           2u
#define BC_CALL_DELICIOUS       3u
#define BC_CALL_DIVINE          4u
#define BC_CALL_SUGAR_CRUSH     5u
#define BC_CALL_UNSTOPPABLE     6u
#define BC_CALL_GODLIKE         7u
#define BC_CALL_MULTI           8u
#define BC_CALL_BOSS_CRUSHED    9u
#define BC_CALL_SHIELD_HIT      10u
#define BC_CALL_BOSS_ESCAPED    11u
#define BC_CALL_MISS            12u
#define BC_CALL_FEVER           13u
#define BC_CALL_FREEZE          14u
#define BC_CALL_EMP_PUSH        15u
#define BC_CALL_FREE_SPIN       16u
#define BC_CALL_LEVEL_UP        17u
#define BC_CALL_SPAM            18u
#define BC_CALL_RESTART         19u
#define BC_CALL_WIN_MISS        20u
#define BC_CALL_MEGA_ZAP        21u
#define BC_CALL_LASER_BURST     22u

typedef struct {
  uint32_t id;
  uint32_t flags;
  uint32_t lane;
  uint32_t val;
  uint32_t boss_bits;
  float    y;
  float    speed;
  float    born_ms;
  float    scale;
} bc_packet_t;

typedef struct {
  uint32_t active;
  uint32_t color_rgba;
  float    x1, y1, x2, y2;
  float    life_ms;
  float    max_ms;
} bc_laser_t;

typedef struct {
  uint32_t active;
  uint32_t kind;
  uint32_t color_rgba;
  float    x, y, vx, vy;
  float    r;
  float    rot;
  float    vrot;
  float    life_ms;
  float    max_ms;
} bc_particle_t;

typedef struct {
  uint32_t active;
  uint32_t color_rgba;
  float    x, y;
  float    r, max_r;
  float    life_ms;
  float    max_ms;
} bc_ring_t;

typedef struct {
  uint32_t active;
  uint32_t code;
  uint32_t arg0;       /* points / multi / level / wrong val */
  uint32_t arg1;       /* coins / timing tier */
  uint32_t color_rgba;
  float    x, y;
  float    life_ms;
  float    max_ms;
} bc_floater_t;

typedef struct {
  uint32_t type;
  uint32_t arg0;
  uint32_t arg1;
} bc_sfx_event_t;

typedef struct {
  uint32_t type;
  uint32_t id;
  uint32_t value;
} bc_pgs_event_t;

/* Packed 12-float GPU instance quad (48 bytes) for zero-copy WebGL2 / GLES3 upload */
typedef struct {
  float x, y, w, h;        /* center x,y and size w,h in field coords */
  float r, g, b, a;        /* linear RGBA color */
  float kind;              /* BC_QUAD_* */
  float rot;               /* radians */
  float p0;                /* extra param (glow / progress / shine) */
  float p1;                /* extra param (boss / gold / active flags) */
} bc_quad_t;

/* Packed 16-float Post-FX uniform block (64 bytes) for GPU shaders */
typedef struct {
  float time_sec;
  float field_w;
  float field_h;
  float danger_y;
  float shake_x;
  float shake_y;
  float chroma_amt;        /* 0..1 RGB chromatic aberration burst */
  float fever_amt;         /* 0..1 Sugar Fever hyper-warp */
  float freeze_amt;        /* 0..1 Time Freeze frost overlay */
  float beat_pulse;        /* 0..1 synced to soundtrack kick drum */
  float shock_x;           /* 0..1 normalized UV shockwave center X */
  float shock_y;           /* 0..1 normalized UV shockwave center Y */
  float shock_t;           /* 0..1 shockwave expansion progress (0=inactive) */
  float boss_amt;          /* 0..1 Gatekeeper red/gold tension */
  float flash_amt;         /* 0..1 white/gold screen impact flash */
  float hitstop_amt;       /* 0..1 micro freeze-frame intensity */
} bc_postfx_t;

typedef struct {
  uint32_t value;        /* current 8-bit register value */
  uint32_t target_mask;  /* target 8-bit aligned bitfield position */
  uint32_t color_rgba;   /* neon color for this register's bitfield */
  int32_t  shift_delta;  /* net shifts applied (+ right / - left) */
} bc_shift_row_t;

/* Persistent profile/save data stored inside g_machine (flat, zero-malloc) */
typedef struct {
  uint32_t best_score;
  uint32_t best_level;
  uint32_t coins;
  uint32_t spins;
  uint32_t crates;
  uint32_t passives_mask;
  uint32_t total_crates_opened;
  uint32_t hex_mode;       /* 0 = DEC, 1 = HEX (never mixed) */
  uint32_t target_mode;    /* 0 = RANDOM (any), 1 = SEQUENTIAL */
  uint32_t sound_on;       /* 0/1 */
  uint32_t music_on;       /* 0/1 */
  uint32_t game_mode;      /* BC_MODE_* (0=Binary, 1=Morse, 2=Shift, 3=MorseRX, 4=Pangram) */
  uint32_t morse_speed;    /* BC_MORSE_SLOW(0) / MED(1) / FAST(2) */
  uint32_t morse_key_mode; /* 0=Auto (Paddles Lv1-5, Straight Key Lv6+), 1=Straight Key, 2=Paddles */
  uint32_t itu_strict_mode;/* 0=Arcade (forgiving), 1=ITU-R M.1677-1 (exact WPM + 1u gaps + letter windows) */
  uint32_t pangram_pacer;  /* 0=Free pace, 1=ITU-R WPM scrolling pacer in Quick Fox */
  uint32_t laser_bar_mode; /* 0=RF Frame Encoder, 1=Laser Burst Reactor */
  uint8_t  letter_mastery[26]; /* Computed mastery weights (0..100) persisted on pause/finish only */
  uint8_t  _pad_mastery[2];
} bc_save_t;

typedef struct {
  uint32_t state;      /* BC_WIN_IDLE(0), OPEN(1), PASS(2), FAIL(3) */
  float    start_age;  /* ms elapsed since frame opened on 1st pulse press */
  float    end_age;    /* ms elapsed since frame closed (0 while OPEN) */
  float    dur_ms;     /* target window duration (ms) for this letter + spec */
} bc_scope_frame_t;

/* Single Mega-Struct holding 100% of game state (zero malloc, zero hidden static state) */
typedef struct {
  uint32_t phase;
  uint32_t reg;
  uint32_t typed_len;
  uint8_t  typed_bits[8];  /* '0' or '1' characters */

  uint32_t score;
  uint32_t run_coins;
  uint32_t level;
  uint32_t level_clears;
  uint32_t gatekeeper_active;
  uint32_t gatekeepers_beaten;
  uint32_t shields;
  uint32_t max_shields;
  uint32_t combo;
  uint32_t max_combo;
  uint32_t total_clears;
  uint32_t next_id;

  float    now_ms;
  float    last_kill_ms;
  float    fastest_ms;
  float    combo_ms;
  float    combo_max_ms;
  float    fever;          /* 0..100 */
  float    fever_ms;       /* >0 when active */
  float    freeze_ms;      /* >0 when active */
  float    spawn_timer_ms;
  float    shake_ms;
  float    shake_mag;
  float    hitstop_ms;
  float    chroma_ms;
  float    flash_ms;
  float    shock_ms;
  float    shock_max_ms;
  float    shock_x;
  float    shock_y;
  float    field_h;
  float    danger_y;
  float    beat_phase;

  uint32_t pwr[4];         /* emp, freeze, zap, fever */
  uint32_t crate_taps;
  uint32_t last_slot_syms[3];
  uint32_t last_slot_tier; /* 0=consolation, 1=pair, 2=triple */
  uint32_t last_crate_passive; /* 0..7 or 255 if power pack */
  uint64_t rng_state;
  uint32_t last_spawn_val;

  /* Morse Crush state (zero malloc) */
  uint8_t  morse_buf[8];   /* '.' or '-' characters */
  uint32_t morse_len;
  float    morse_timeout_ms;
  float    morse_timeout_max_ms;
  uint8_t  rx_choices[8];  /* Active letter choices for BC_MODE_MORSE_RX */
  uint32_t rx_choice_count;
  uint32_t rx_last_pkt_id;
  float    rx_replay_ms;

  /* Live Transient RF Waveform Scope + Manual Straight Key + Form Grading */
  uint8_t  scope_env[BC_SCOPE_SAMPLES];
  uint8_t  scope_grade[BC_SCOPE_SAMPLES];
  uint32_t scope_head;
  uint32_t straight_key_down;
  float    straight_key_hold_ms;
  float    scope_pulse_ms;
  uint32_t scope_pulse_grade;
  uint32_t scope_win_state;      /* 0=IDLE, 1=OPEN, 2=PASS, 3=FAIL (latest frame state) */
  float    scope_win_elapsed_ms; /* Active open frame elapsed (ms) */
  float    scope_win_dur_ms;     /* Active/next frame duration (ms) */
  float    scope_win_hold_ms;    /* Unused legacy pad */
  uint32_t scope_win_cursor;     /* Active open frame index in scope_frames[] */
  float    scope_sample_accum_ms;/* Sub-sample accumulator for exact 2400ms/256 rolling rate */
  float    morse_gap_ms;         /* Silence gap since previous dit/dah ended (for ITU 1u check) */
  float    scope_gap_ms;         /* Crisp 1u silence gap between queued TX pulses on RF scope */
  uint8_t  scope_q_is_dah[8];    /* Fixed 8-slot hardware keyer pulse queue for RF scope */
  uint32_t scope_q_head;
  uint32_t scope_q_tail;
  bc_scope_frame_t scope_frames[BC_MAX_SCOPE_FRAMES];
  uint32_t form_strictness; /* 0=RELAXED, 1=STANDARD, 2=STRICT, 3=PRO CW */
  uint32_t form_score_pct;  /* 0..100 rolling form accuracy */
  uint32_t last_form_grade; /* 0=none, 1=CLEAN, 2=SLOPPY, 3=OUT_OF_SPEC */

  /* Pangram Progression Mode ("THE QUICK BROWN FOX..." — 3 Stages × 16 Levels = 48) */
  uint32_t pangram_idx;
  uint32_t pangram_pos;
  uint32_t pangram_len;
  uint8_t  pangram_text[64];
  float    pangram_pacer_pos; /* Fractional char index of ITU-R WPM pacer */
  uint32_t pangram_stage_mask; /* Bits 0..2: Stage 1/2/3 cleared */
  uint32_t run_completed;      /* 1 when end state ("completed") reached */
  float    difficulty_mult;    /* Cross-game Bayesian difficulty multiplier (1.0 .. 2.0) */
  uint16_t obs_queue[32];      /* Packed (hit<<8)|ch Morse observations for JS Bayesian sync */
  uint32_t obs_count;

  /* Laser Burst Reactor (powered by Timing + Encode Speed + Error Rate) */
  float    laser_charge;       /* 0..100 charge meter; fires burst at 100 */
  float    laser_overdrive_ms; /* >0 after burst: 2x combo/score overdrive */
  uint32_t laser_timing_pct;   /* 0..100 rolling perfect-timing score */
  uint32_t laser_speed_pct;    /* 0..100 rolling encode-speed score */
  uint32_t laser_acc_pct;      /* 0..100 rolling accuracy (100 - error rate) */
  uint32_t laser_hits_run;
  uint32_t laser_miss_run;
  uint32_t laser_bursts_fired;

  /* SIMD-Vectorized Statistical Knowledge Analyser (32 lanes = 8 x f32x4, RAM-only, never persisted) */
  float    stat_acc_ewma[32];    /* Per-letter hit accuracy EWMA (0..1) */
  float    stat_pace_ewma[32];   /* Per-letter ITU-R M.1677-1 pace accuracy EWMA (0..1) */
  float    stat_form_ewma[32];   /* Per-letter keying form precision EWMA (0..1) */
  float    stat_itu_units[32];   /* Exact ITU-R M.1677-1 dot-unit length per A-Z */
  float    stat_weight[32];      /* Vectorized mastery weight (0..1) */
  float    stat_priority[32];    /* Vectorized spawn priority weight per A-Z */
  uint32_t stat_samples[32];     /* Transient session sample count per letter */

  /* Anti-Spam Filter (blocks blind button-mashing across all modes) */
  float    spam_heat;
  float    spam_lock_ms;
  float    last_input_ms;
  uint32_t consec_misses;

  /* Shift Crush (Assembler) state (zero malloc) */
  bc_shift_row_t shift_rows[BC_SHIFT_MAX_ROWS];
  uint32_t shift_row_count;
  uint32_t shift_sel;
  uint32_t shift_target;
  float    shift_ms;
  float    shift_max_ms;

  bc_save_t save;

  bc_packet_t   packets[BC_MAX_PACKETS];
  bc_laser_t    lasers[BC_MAX_LASERS];
  bc_particle_t particles[BC_MAX_PARTICLES];
  bc_ring_t     rings[BC_MAX_RINGS];
  bc_floater_t  floaters[BC_MAX_FLOATERS];

  bc_sfx_event_t sfx_queue[BC_MAX_SFX_EVENTS];
  uint32_t       sfx_count;

  bc_pgs_event_t pgs_queue[BC_MAX_PGS_EVENTS];
  uint32_t       pgs_count;

  /* Zero-copy GPU render outputs rebuilt each tick */
  bc_quad_t   quads[BC_MAX_QUADS];
  uint32_t    quad_count;
  uint32_t    opaque_quad_count;
  bc_postfx_t postfx;
} bc_machine_t;

/* Pure C99 logic API (all state passed via bc_machine_t *m) */
void     bc_init(bc_machine_t *m, uint32_t seed);
void     bc_start_run(bc_machine_t *m);
void     bc_set_field_height(bc_machine_t *m, float field_h);
void     bc_step(bc_machine_t *m, float dt_ms);

void     bc_flip_bit(bc_machine_t *m, uint32_t bit);
void     bc_type_bit(bc_machine_t *m, uint32_t bit_val);
void     bc_backspace(bc_machine_t *m);
void     bc_tab_nibble(bc_machine_t *m);
void     bc_esc_delete_nibble(bc_machine_t *m);
void     bc_clear_reg(bc_machine_t *m);
uint32_t bc_submit_encoder(bc_machine_t *m);
uint32_t bc_use_powerup(bc_machine_t *m, uint32_t kind);

void     bc_toggle_hex_mode(bc_machine_t *m);
void     bc_toggle_target_mode(bc_machine_t *m);
void     bc_set_paused(bc_machine_t *m, uint32_t paused);

uint32_t bc_spin_slots(bc_machine_t *m, uint32_t use_coins);
uint32_t bc_tap_crate(bc_machine_t *m);
uint32_t bc_buy_crate(bc_machine_t *m);

uint32_t bc_enabled_bits(const bc_machine_t *m);
uint32_t bc_level_clears_target(uint32_t lv);
uint32_t bc_level_bits(uint32_t lv);
uint32_t bc_active_target_id(const bc_machine_t *m);
float    bc_current_bpm(const bc_machine_t *m);
void     bc_set_game_mode(bc_machine_t *m, uint32_t mode);
void     bc_set_morse_speed(bc_machine_t *m, uint32_t speed);
void     bc_morse_tap(bc_machine_t *m, uint32_t is_dah);
void     bc_morse_key_down(bc_machine_t *m);
void     bc_morse_key_up(bc_machine_t *m);
uint32_t bc_morse_is_straight_key(const bc_machine_t *m);
void     bc_toggle_morse_key_mode(bc_machine_t *m);
void     bc_pangram_next(bc_machine_t *m);
void     bc_toggle_pangram_pacer(bc_machine_t *m);
void     bc_toggle_laser_bar_mode(bc_machine_t *m);
uint32_t bc_trigger_laser_burst(bc_machine_t *m);
uint32_t bc_mastered_letter_count(const bc_machine_t *m);
void     bc_analyzer_hydrate_weights(bc_machine_t *m);
void     bc_analyzer_recompute_simd(bc_machine_t *m);
uint32_t bc_morse_commit(bc_machine_t *m);
uint32_t bc_morse_rx_guess(bc_machine_t *m, uint32_t ch);
void     bc_morse_rx_replay(bc_machine_t *m);
void     bc_shift_select(bc_machine_t *m, uint32_t row);
void     bc_shift_slide(bc_machine_t *m, uint32_t row, int32_t dir);
uint32_t bc_shift_fuse(bc_machine_t *m);
uint32_t bc_morse_code_for_char(uint32_t ch);
void     bc_build_gpu_frame(bc_machine_t *m);

#endif /* BURNOUT_BITS_CRUSH_H */
