/* BURNOUT: Refresh — DRAM refresh control-loop mining game (Issue #30).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single RefreshState struct, zero heap allocation.
 * Executes real 32-bit RV32I machine words with memory-mapped drone I/O at gp = 0x10000000. */
#ifndef BURNOUT_REFRESH_H
#define BURNOUT_REFRESH_H
#include "util.h"

#define REF_MAX_PROG   64u
#define REF_MAX_W      16u
#define REF_MAX_H      8u
#define REF_MAX_CELLS  (REF_MAX_W * REF_MAX_H)
#define REF_LEVELS     5u
#define REF_MMIO_BASE  0x10000000u

/* MMIO offsets from gp (x3) */
enum {
    REF_OFF_MOVE  = 0,   /* sw rs, 0(gp): move N=0, E=1, S=2, W=3 */
    REF_OFF_MINE  = 4,   /* sw x0, 4(gp): mine cell under drone -> bit=1, ttl=decay */
    REF_OFF_SENSE = 8,   /* lw rd, 8(gp): 1 if cell alive, 0 if dead */
    REF_OFF_TICKS = 12,  /* lw rd, 12(gp): ticks left (SENSE+4); sw x0, 12(gp): TURN */
    REF_OFF_POSX  = 16,  /* lw rd, 16(gp): drone x column */
};

/* Allowed instruction ops for tap editor (encoded to real 32-bit RV32I words) */
enum {
    ROP_LI = 0,   /* addi rd, x0, imm     */
    ROP_ADDI,     /* addi rd, rs1, imm    */
    ROP_ADD,      /* add  rd, rs1, rs2    */
    ROP_SUB,      /* sub  rd, rs1, rs2    */
    ROP_LW,       /* lw   rd, imm(rs1)    */
    ROP_SW,       /* sw   rs2, imm(rs1)   */
    ROP_BEQ,      /* beq  rs1, rs2, off   */
    ROP_BNE,      /* bne  rs1, rs2, off   */
    ROP_BLT,      /* blt  rs1, rs2, off   */
    ROP_BGE,      /* bge  rs1, rs2, off   */
    ROP_JAL,      /* jal  rd, off         */
    ROP_J,        /* jal  x0, off         */
    ROP_COUNT
};

enum {
    RSTAT_READY = 0,
    RSTAT_WON   = 1,
    RSTAT_HALT  = 2,   /* reached end of program */
    RSTAT_POWER = 3,   /* power reached 0 -> paused, never fail */
};

typedef struct {
    u8  op;
    u8  rd;   /* or rs2 for SW/branches */
    u8  rs1;
    u8  rs2;
    i16 imm;  /* signed immediate or byte branch offset */
} RefInstr;

typedef struct {
    u32 level, w, h, decay_ticks, goal_ticks, goal_power, par;
    u32 drone_x, drone_y, drone_dir;
    i32 power, start_power, net_last;
    u32 ticks, sustain_ticks, status;
    u32 pc;                 /* byte PC (0, 4, 8, ...) */
    u32 regs[32];           /* RV32I x0..x31 (x0 always 0, x3/gp = REF_MMIO_BASE) */
    u8  ttl[REF_MAX_CELLS]; /* remaining glow ticks per cell (0 = faded/dead) */
    u32 prog_len;
    RefInstr prog[REF_MAX_PROG];
    u32 words[REF_MAX_PROG];
} RefreshState;

/* Real RV32I 32-bit instruction encoder */
u32  ref_encode_word(const RefInstr *in);

/* Core VM & level management */
void ref_load_level(RefreshState *s, u32 level);
void ref_reset_run(RefreshState *s);
void ref_prog_clear(RefreshState *s);
u32  ref_prog_insert(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ref_prog_set(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ref_prog_delete(RefreshState *s, u32 idx);
void ref_load_solution(RefreshState *s, u32 level);
u32  ref_step(RefreshState *s);       /* executes 1 real 32-bit RV32I instruction = 1 tick; returns status */
u32  ref_alive_count(const RefreshState *s);
u32  ref_sol_len(u32 level);
RefInstr ref_sol_instr(u32 level, u32 idx);
#endif
