/* BURNOUT: Solution lock-in sequence (Issue #39).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#include "lockin.h"

void li_reset(Lockin *li) {
    u8 *p = (u8 *)li;
    for (u32 i = 0; i < (u32)sizeof(*li); i++) p[i] = 0;
    li->ev_bit = -1;
    li->scale_x1000 = 1000u;
}

void li_trigger(Lockin *li, u32 target_mask, u32 n_lines) {
    li_reset(li);
    li->phase = LI_HITSTOP;
    li->target_mask = (u8)(target_mask & 0xFFu);
    li->n_lines = (u8)(n_lines > 64u ? 64u : n_lines);
}

void li_skip(Lockin *li) {
    u32 was_active = (li->phase != LI_IDLE);
    li_reset(li);
    if (was_active) li->ev_done = 1u;
}

u32 li_tick(Lockin *li, u32 dt_ms) {
    li->ev_bit = -1;
    li->ev_clunk = 0u;
    li->ev_done = 0u;
    if (li->phase == LI_IDLE) return 0u;

    if (dt_ms == 0u) dt_ms = 16u;
    if (dt_ms > 120u) dt_ms = 120u;
    u32 t = (u32)li->elapsed_ms + dt_ms;
    li->elapsed_ms = (u16)(t > 65000u ? 65000u : t);

    if (t < LI_HITSTOP_MS) {
        li->phase = LI_HITSTOP;
        li->scale_x1000 = 1000u;
        return 1u;
    }

    if (t < LI_CASCADE_END) {
        li->phase = LI_CASCADE;
        u32 dt = t - LI_HITSTOP_MS;
        u32 b_now = dt / LI_BIT_MS;
        if (b_now > 7u) b_now = 7u;
        u8 prev = li->bits_lit;
        for (u32 b = 0; b <= b_now; b++) {
            u8 m = (u8)(1u << b);
            if (!(prev & m)) {
                li->bits_lit |= m;
                li->ev_bit = (int8_t)b;
            }
        }
        li->trace_p = (u8)((dt * 255u) / (LI_CASCADE_END - LI_HITSTOP_MS));
        if (li->n_lines > 0u) {
            u32 done = ((dt * (u32)li->n_lines) / (LI_CASCADE_END - LI_HITSTOP_MS)) + 1u;
            if (done > li->n_lines) done = li->n_lines;
            li->lines_done = (u8)done;
        }
        li->scale_x1000 = 1000u;
        return 1u;
    }

    /* Ensure all 8 bits + lines are marked complete once we reach LI_LATCH */
    if (li->bits_lit != 0xFFu) {
        for (u32 b = 0; b < 8u; b++) {
            if (!(li->bits_lit & (u8)(1u << b))) {
                li->bits_lit |= (u8)(1u << b);
                li->ev_bit = (int8_t)b;
            }
        }
    }
    li->trace_p = 255u;
    li->lines_done = li->n_lines;

    if (t < LI_TOTAL_MS) {
        li->phase = LI_LATCH;
        u32 lt = t - LI_CASCADE_END; /* 0..89 ms */
        /* Latch bar sweeps across 0..255 in first 45 ms */
        li->latch_p = (lt >= 45u) ? 255u : (u8)((lt * 255u) / 45u);
        if (t >= LI_CLUNK_MS && !li->clunked) {
            li->clunked = 1u;
            li->ev_clunk = 1u;
        }
        /* Squash-and-settle: 270..300 ramp up to 1060 (+6%), 300..330 spring to 985, 330..360 settle to 1000 */
        if (lt < 30u) {
            li->scale_x1000 = (u16)(1000u + (lt * 60u) / 30u);
        } else if (lt < 60u) {
            li->scale_x1000 = (u16)(1060u - ((lt - 30u) * 75u) / 30u);
        } else {
            li->scale_x1000 = (u16)(985u + ((lt - 60u) * 15u) / 30u);
        }
        /* Cool-down color 300..360 ms */
        li->cool_p = (t <= LI_CLUNK_MS) ? 0u : (u8)(((t - LI_CLUNK_MS) * 255u) / (LI_TOTAL_MS - LI_CLUNK_MS));
        return 1u;
    }

    /* Finished cleanly -> return to idle */
    li_reset(li);
    li->ev_done = 1u;
    return 0u;
}
