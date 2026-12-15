/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Bonus round "Bits": corrupted values fall toward the CPU. Build the matching value in a register, bit by bit,
 * or via column-aligned RV32I bitwise + shift operations (x6 seed, x7 mask, x5 result).
 * Mini game logic based on Hexa by Wilyarti Howard (logic only; no assets). Flat C99, fixed arrays, no heap.
 * The whole game is one MiniBits struct, owned by g_machine in machine.c. The caller supplies the seed and the
 * time step; this file never reads a clock or a global RNG, so a run is reproducible from (mode, seed, taps). */
#ifndef BURNOUT_MINI_BITS_H
#define BURNOUT_MINI_BITS_H
#include "util.h"

#define MB_PACKETS    5
#define MB_BITS       8
#define MB_FIELD      1000u     /* field height in units; a falling packet reaching it ends the game */
#define MB_RESPAWN_MS 1000u
#define MB_MISSILE_MS 220u
#define MB_MAX_DT_MS  100u      /* a stalled tab must not drop packets onto the CPU */
#define MB_TEACH_POPS 3u        /* timed mode pauses on the column sums for this many pops */
#define MB_EVQ        16u

enum { MB_TIMED = 0, MB_CALM = 1, MB_MODES };
enum { MBF_DEC = 0, MBF_HEX = 1 };                 /* number format: decimal or hex nibble pairs */
enum { MBP_DEAD = 0, MBP_FALLING = 1, MBP_LOCKED = 2 };
enum { MBE_NONE = 0, MBE_FLIP, MBE_REJECT, MBE_FIRE, MBE_POP, MBE_SPAWN, MBE_OVER };
enum { MBOP_SLLI = 1, MBOP_SRLI = 2, MBOP_XORI = 3, MBOP_ORI = 4, MBOP_ANDI = 5, MBOP_NOT = 6, MBOP_ADDI = 7, MBOP_CLR = 8 };

/* Column-aligned RV32I bitwise + shift stages (Issue #28) */
enum { MBS_AND = 0, MBS_OR = 1, MBS_XOR = 2, MBS_MIXED = 3, MBS_SHIFT = 4, MBS_COUNT = 5 };
enum {
    MBO_AND  = 1u << 0,
    MBO_OR   = 1u << 1,
    MBO_XOR  = 1u << 2,
    MBO_SLLI = 1u << 3,
    MBO_SRLI = 1u << 4,
};

typedef struct { u32 state, value, seed_val; i32 y_m; u32 timer_ms; } MbPacket;   /* y in 1/1000 units */
typedef struct { u32 type, a, b; } MbEvent;

typedef struct {
    u32 rng;                    /* xorshift32 state */
    u32 mode, fmt, closest_only, running, over, paused;
    u32 score, teach_left, reg, elapsed_ms;
    /* Column-aligned x6 (seed) + x7 (mask) -> x5 (result) state */
    u32 col_mode, stage, seed_reg, mask_reg, x5_live, allowed_ops, par, ops_used;
    u32 clock_mode, clk_ops, clk_period, streak;
    MbPacket p[MB_PACKETS];
    MbEvent  q[MB_EVQ];
    u32 q_head, q_n;
} MiniBits;

u32  mb_bits_needed(u32 max);            /* bits to write max: floor(log2(max)) + 1; 1 for max = 0 */
u32  mb_range(u32 score);                /* spawn modulus: 8 + 5 * score, capped at 256 */
u32  mb_speed(u32 score);                /* units per second, from a table walked highest score first */
u32  mb_level(u32 score);                /* index of that table row */
u32  mb_nibble(u32 value, u32 hi);       /* hi=1: upper nibble (0..15), hi=0: lower nibble (0..15) */
void mb_set_format(MiniBits *m, u32 fmt);
void mb_set_closest(MiniBits *m, u32 on);
void mb_set_clock_mode(MiniBits *m, u32 on);
u32  mb_clk_period(u32 score);
i32  mb_target_idx(const MiniBits *m);
u32  mb_rand(MiniBits *m);
void mb_start(MiniBits *m, u32 mode, u32 seed);
void mb_start_col(MiniBits *m, u32 mode, u32 stage, u32 seed);
u32  mb_stage_ops(u32 stage);
u32  mb_min_ops(u32 stage, u32 seed, u32 target);
u32  mb_col_wmask(const MiniBits *m);
void mb_col_bfs(u32 stage, u32 seed, u32 wmask, u8 dist_out[256]);
u32  mb_mask_toggle(MiniBits *m, u32 bit);
u32  mb_col_op(MiniBits *m, u32 op_bit);
void mb_col_reset(MiniBits *m);
u32  mb_col_hint_op(const MiniBits *m);
u32  mb_col_hint_mask(const MiniBits *m);
u32  mb_enabled_mask(const MiniBits *m); /* bit i set = switch of weight 1 << i is usable */
u32  mb_toggle(MiniBits *m, u32 bit);    /* 1 if the switch flipped */
u32  mb_op(MiniBits *m, u32 op);         /* RV32I bit op on x5 (8-bit register) */
void mb_resume(MiniBits *m);
void mb_tick(MiniBits *m, u32 dt_ms);
u32  mb_event(MiniBits *m, MbEvent *out);/* pops one queued event, 0 when empty */
#endif
