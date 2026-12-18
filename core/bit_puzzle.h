/* BURNOUT: RISC-V Bit Puzzle — Standalone C99/WASM Core.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#ifndef BURNOUT_BIT_PUZZLE_H
#define BURNOUT_BIT_PUZZLE_H

#include "util.h"

#define BP_EXPORT __attribute__((visibility("default")))

#define BP_STAGES 8u
#define BP_MAX_N  36u

enum {
    BP_OP_XORI = 1u,
    BP_OP_SLLI = 2u,
    BP_OP_ANDI = 3u,
    BP_OP_ADD  = 4u,
    BP_OP_XOR  = 5u,
    BP_OP_SWAP = 6u,
    BP_OP_SIMD = 7u,
    BP_OP_SRLI = 8u,
    BP_OP_ORI  = 9u
};

BP_EXPORT void bp_init(u32 stage, u32 seed);
BP_EXPORT u32 bp_move(u32 cell);
BP_EXPORT u32 bp_move_dir(u32 dir);
BP_EXPORT u32 bp_can_move(u32 cell);
BP_EXPORT u32 bp_op(u32 op, u32 rd, u32 rs1, u32 rs2, u32 imm);
BP_EXPORT u32 bp_undo(void);
BP_EXPORT u32 bp_reset(void);

BP_EXPORT u32 bp_grid_dim(void);
BP_EXPORT u32 bp_grid_count(void);
BP_EXPORT u32 bp_cell(u32 i);
BP_EXPORT u32 bp_blank(void);
BP_EXPORT u32 bp_home_count(void);
BP_EXPORT u32 bp_board_solved(void);
BP_EXPORT u32 bp_reg_solved(void);

BP_EXPORT u32 bp_reg(u32 i);
BP_EXPORT u32 bp_target(u32 i);
BP_EXPORT u32 bp_stage(void);
BP_EXPORT u32 bp_stage_count(void);
BP_EXPORT u32 bp_par(void);
BP_EXPORT u32 bp_score(void);
BP_EXPORT u32 bp_ops_used(void);
BP_EXPORT u32 bp_moves_used(void);
BP_EXPORT u32 bp_undo_count(void);
BP_EXPORT u32 bp_done(void);
BP_EXPORT u32 bp_completed_mask(void);

BP_EXPORT u32 bp_trace_count(void);
BP_EXPORT u32 bp_trace_op(u32 i);
BP_EXPORT u32 bp_trace_rd(u32 i);
BP_EXPORT u32 bp_trace_imm(u32 i);
BP_EXPORT u32 bp_trace_before(u32 i);
BP_EXPORT u32 bp_trace_after(u32 i);

#endif
