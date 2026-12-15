/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Grid 8x8: clear 8 lines of scrambled neon squares (closest line first) using restricted RV32I bit-op sets.
 * Instruction-driven CPU clock: every encoder op ticks the clock; every drop_period ops a new row drops in
 * from the top, ramped in difficulty using exact BFS shortest-path distances over all 2^w states.
 * Flat C99, one MiniGrid struct owned by g_machine, zero heap allocation. */
#ifndef BURNOUT_MINI_GRID_H
#define BURNOUT_MINI_GRID_H
#include "util.h"

#define MG_ROWS   8u
#define MG_COLS   8u
#define MG_CELLS  (MG_ROWS * MG_COLS)
#define MG_LEVELS 7u

/* Allowed op bitmask for Grid & Bits single-register BFS encoder levels */
enum {
    MGOP_SLLI = 1u << 0, /* slli x5, x5, 1   */
    MGOP_SRLI = 1u << 1, /* srli x5, x5, 1   */
    MGOP_XORI = 1u << 2, /* xori x5, x5, 1   */
    MGOP_ORI  = 1u << 3, /* ori  x5, x5, 1   */
    MGOP_ANDI = 1u << 4, /* andi x5, x5, -2  */
    MGOP_NOT  = 1u << 5, /* xori x5, x5, -1  */
    MGOP_ADDI = 1u << 6, /* addi x5, x5, 1   */
    MGOP_CLR  = 1u << 7, /* xor  x5, x5, x5  */
};

typedef struct {
    u32 rng;
    u32 level, bits, wmask, allowed_ops;
    u32 reg, ops_used, lines_cleared, total_pops, won;
    u32 par_hits, total_clears;
    u32 clock_ticks, drop_period, overflow, last_drop_row, max_dist;
    u8  board[MG_CELLS];     /* row-major 8x8; row 7 (indices 56..63) is the closest line */
    u8  dist[256];           /* BFS shortest distance from 0x00 under allowed_ops at width bits (255 = unreachable) */
} MiniGrid;

u32  mg_apply_op(u32 v, u32 op_bit, u32 wmask);
void mg_bfs(u32 bits, u32 allowed_ops, u8 dist_out[256]);
u32  mg_level_bits(u32 level);
u32  mg_level_ops(u32 level);
void mg_start(MiniGrid *g, u32 level, u32 seed);
/* Returns bitmask: bits 0..7 cleared cols on row 7 | (1<<8 line exploded) | (1<<9 won) | (1<<10 clock row dropped) | (1<<11 overflow) */
u32  mg_step(MiniGrid *g, u32 op_bit);
u32  mg_hint_op(const MiniGrid *g, u32 target); /* exact next BFS shortest-path op from g->reg to target */
u32  mg_remaining(const MiniGrid *g);
u32  mg_par(const MiniGrid *g, u32 value);
#endif
