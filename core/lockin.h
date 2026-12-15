/* BURNOUT: Solution lock-in sequence (Issue #39).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, zero heap allocation, driven by dt_ms ticks (works in Run and Step modes).
 * Phases (~360 ms total):
 *   LI_HITSTOP (0..70 ms)   : freeze motion
 *   LI_CASCADE (70..270 ms) : bits 0..7 light up 25 ms apart + rising pitch click + power trace + line check-off
 *   LI_LATCH   (270..360 ms): latch bar slides across, low clunk at 300 ms, +6% squash-settle, cool-down color
 */
#ifndef BURNOUT_LOCKIN_H
#define BURNOUT_LOCKIN_H
#include "util.h"

enum {
    LI_IDLE    = 0,
    LI_HITSTOP = 1,
    LI_CASCADE = 2,
    LI_LATCH   = 3,
};

#define LI_HITSTOP_MS  70u
#define LI_BIT_MS      25u
#define LI_CASCADE_END (LI_HITSTOP_MS + 8u * LI_BIT_MS) /* 270 ms */
#define LI_CLUNK_MS    300u
#define LI_TOTAL_MS    360u

typedef struct {
    u8  phase;        /* LI_IDLE..LI_LATCH */
    u8  bits_lit;     /* bitmask of cascaded bits 0..7 */
    u8  target_mask;  /* target register bit pattern (for display emphasis) */
    u8  n_lines;      /* code strip lines to check off */
    u8  lines_done;   /* lines checked off so far */
    u8  latch_p;      /* 0..255 latch bar sweep */
    u8  cool_p;       /* 0..255 cool-down settle */
    u8  trace_p;      /* 0..255 power trace pulse code->register */
    u8  clunked;      /* 1 once clunk fired */
    u8  ev_clunk;     /* one-shot per tick: 1 on latch clunk */
    u8  ev_done;      /* one-shot per tick: 1 when returning to idle */
    int8_t  ev_bit;       /* one-shot per tick: -1 or 0..7 newly lit bit */
    u16 elapsed_ms;   /* ms since trigger */
    u16 scale_x1000;  /* 1000 = 1.0x, peak 1060 (+6%) overshoot, settles to 1000 */
} Lockin;

void li_reset(Lockin *li);
void li_trigger(Lockin *li, u32 target_mask, u32 n_lines);
u32  li_tick(Lockin *li, u32 dt_ms);
void li_skip(Lockin *li);

#endif
