/* BURNOUT: Refresh — DRAM refresh control-loop mining game (Issues #30, #33, #36).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single RefreshState struct, zero heap allocation.
 * 10-tier unlock tree, tick-driven bloom/fade, bitmask ROWMASK, real 32-bit RV32I VM. */
#ifndef BURNOUT_REFRESH_H
#define BURNOUT_REFRESH_H
#include "util.h"
#include "lockin.h"

#define REF_MAX_PROG   64u
#define REF_MAX_W      8u
#define REF_MAX_H      8u
#define REF_CELLS      (REF_MAX_W * REF_MAX_H)
#define REF_TIERS      10u
#define REF_MMIO_BASE  0x10000000u
#define REF_SAVE_VER   1u
#define REF_SAVE_WORDS 8u

/* MMIO offsets from gp (x3) */
enum {
    REF_OFF_MOVE    = 0,   /* sw rs, MOVE(gp):     move N=0, E=1, S=2, W=3 (wraps mod w/h) */
    REF_OFF_MINE    = 4,   /* sw x0, MINE(gp):     mine cell under drone -> bit=1, ttl=decay */
    REF_OFF_SENSE   = 8,   /* lw rd, SENSE(gp):    1 if cell alive, 0 if dead */
    REF_OFF_TICKS   = 12,  /* lw rd, TICKS(gp):    ticks left; sw x0, TURN(gp): flip dir */
    REF_OFF_POSX    = 16,  /* lw rd, POSX(gp):     drone x column */
    REF_OFF_ROWMASK = 20,  /* lw rd, ROWMASK(gp):  8-bit alive bitmask of current row */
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
    ROP_ANDI,     /* andi rd, rs1, imm    */
    ROP_SLLI,     /* slli rd, rs1, shamt  */
    ROP_SRLI,     /* srli rd, rs1, shamt  */
    ROP_OR,       /* or   rd, rs1, rs2    */
    ROP_XOR,      /* xor  rd, rs1, rs2    */
    ROP_JALR,     /* jalr rd, imm(rs1)    */
    ROP_COUNT
};

/* Side upgrade indices */
enum {
    RUPG_SPEED = 0,
    RUPG_FADE  = 1,
    RUPG_CAP   = 2,
    RUPG_COUNT = 3
};

enum {
    RSTAT_READY = 0,
    RSTAT_WON   = 1,
    RSTAT_HALT  = 2,
    RSTAT_POWER = 3,
};

typedef struct {
    u8  op;
    u8  rd;
    u8  rs1;
    u8  rs2;
    i16 imm;
} RefInstr;

typedef struct {
    u32 level, unlocked_tier;       /* current tier 0..9, highest unlocked tier 0..9 */
    u32 cleared_mask;               /* bitmask of cleared tiers (bits 0..9) */
    u32 bank_power;                 /* persistent mined power spent on unlocks & side upgrades */
    u32 upg_speed, upg_fade, upg_cap; /* side upgrades 0..3 */
    u32 neon_mode;                  /* 0 = Soft pastel bloom (default), 1 = Neon bloom */

    u32 w, h, decay_ticks, line_cap, goal_cells, goal_ticks, goal_power, par, power_div;
    u32 drone_x, drone_y, drone_dir, last_wrap;
    i32 power, start_power, net_last;
    u32 ticks, sustain_ticks, status;
    u32 pc;
    u32 regs[32];
    u16 ttl[REF_CELLS];
    u8  flash[REF_CELLS];           /* bright mine flash ticks remaining (decays per CPU tick) */
    u32 prog_len;
    RefInstr prog[REF_MAX_PROG];
    u32 words[REF_MAX_PROG];
    Lockin lockin;
} RefreshState;

/* Real RV32I 32-bit instruction encoder */
u32  ref_encode_word(const RefInstr *in);

/* Unlock tree & gating */
u32  ref_op_unlocked(const RefreshState *s, u32 op, u32 rs1, i32 imm);
u32  ref_tier_unlock_cost(u32 tier);
u32  ref_upgrade_cost(const RefreshState *s, u32 kind);
u32  ref_unlock_next(RefreshState *s);
u32  ref_buy_upgrade(RefreshState *s, u32 kind);

/* Tick-driven bloom/fade calculations (computed in C from charge/decay_ticks) */
u32  ref_cell_bloom_alpha(const RefreshState *s, u32 idx);  /* 0..255 */
u32  ref_cell_bloom_radius(const RefreshState *s, u32 idx); /* 0..255 (maps to 0..2.15x cell) */
u32  ref_cell_pulse(const RefreshState *s, u32 idx);        /* 0..255 gentle low-charge warning */

/* Save / load versioned blob */
void ref_save_blob(const RefreshState *s, u32 out[REF_SAVE_WORDS]);
u32  ref_load_blob(RefreshState *s, const u32 in[REF_SAVE_WORDS]);

/* Core VM & tier management */
void ref_init_fresh(RefreshState *s);
void ref_load_level(RefreshState *s, u32 level);
void ref_reset_run(RefreshState *s);
void ref_prog_clear(RefreshState *s);
u32  ref_prog_insert(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ref_prog_set(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ref_prog_delete(RefreshState *s, u32 idx);
void ref_load_solution(RefreshState *s, u32 level);
u32  ref_step(RefreshState *s);
u32  ref_alive_count(const RefreshState *s);
u32  ref_row_mask(const RefreshState *s, u32 y);
u32  ref_sol_len(u32 level);
RefInstr ref_sol_instr(u32 level, u32 idx);
#endif
