/* BURNOUT: Refresh — DRAM refresh control-loop mining game (Issues #30, #33, #36, #45).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single RefreshState struct, zero heap allocation.
 * Persistent field (1x1 -> 8x8), 7 ore types, live-edit while running, unlock shop,
 * tick-driven bloom/fade, ROWMASK bitmask sense, real 32-bit RV32I VM. */
#ifndef BURNOUT_REFRESH_H
#define BURNOUT_REFRESH_H
#include "util.h"
#include "lockin.h"

#define REF_MAX_PROG    64u
#define REF_MAX_W       8u
#define REF_MAX_H       8u
#define REF_CELLS       (REF_MAX_W * REF_MAX_H)
#define REF_TIERS       10u
#define REF_FIELD_TIERS 5u
#define REF_QUESTS      10u
#define REF_MMIO_BASE   0x10000000u
#define REF_SAVE_VER    2u
#define REF_SAVE_WORDS  12u
#define REF_LIB_BASE    256u /* byte PC base of saved I2C Library ROM (drill_init) */

/* MMIO offsets from gp (x3) */
enum {
    REF_OFF_MOVE    = 0,   /* sw rs, MOVE(gp):     move N=0, E=1, S=2, W=3 (wraps mod w/h) */
    REF_OFF_MINE    = 4,   /* sw x0, MINE(gp):     mine cell under drone */
    REF_OFF_SENSE   = 8,   /* lw rd, SENSE(gp):    1 if alive, 0 if dead, -1 if dud */
    REF_OFF_TICKS   = 12,  /* lw rd, TICKS(gp):    ticks left; sw x0, TURN(gp): flip dir */
    REF_OFF_POSX    = 16,  /* lw rd, POSX(gp):     drone x column */
    REF_OFF_ROWMASK = 20,  /* lw rd, ROWMASK(gp):  8-bit alive bitmask of current row */
    REF_OFF_ORE     = 24,  /* lw rd, ORE(gp):      ore type 0..6 at drone cell */
    REF_OFF_VAL     = 28,  /* lw rd, VAL(gp):      8-bit vein value (for Rich ore) */
    REF_OFF_GPIO    = 32,  /* sw/lw GPIO(gp):      bit0=SDA, bit1=SCL (I2C driver) */
};

/* 7 Ore types (Issue #45) */
enum {
    ORE_PLAIN    = 0, /* mine once, fades; +1/t */
    ORE_TOUGH    = 1, /* needs 2 MINEs in a row to light; +2/t */
    ORE_UNSTABLE = 2, /* fades 3x faster; +3/t */
    ORE_LINKED   = 3, /* pays +3/t only if left+right neighbours lit */
    ORE_PARITY   = 4, /* MINE toggles on <-> off; +2/t */
    ORE_RICH     = 5, /* instant popcount(val) bonus + 2/t */
    ORE_DUD      = 6, /* costs -4 power to mine, never lights */
    ORE_COUNT    = 7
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
    u32 level, unlocked_tier;         /* current tier 0..9, highest unlocked instruction tier 0..9 */
    u32 cleared_mask;                 /* bitmask of cleared tiers (bits 0..9) */
    u32 bank_power;                   /* persistent mined power spent on unlocks & upgrades */
    u32 upg_speed, upg_fade, upg_cap; /* side upgrades 0..3 */
    u32 neon_mode;                    /* 0 = Soft pastel chrome (default), 1 = Neon chrome */

    /* Persistent farm state (Issue #45) */
    u32 farm_mode;                    /* 1 = persistent field farm, 0 = legacy tier test */
    u32 field_tier;                   /* 0..4 -> 1x1, 2x1, 4x1, 4x4, 8x8 */
    u32 ore_mask;                     /* bitmask of unlocked ore types (bit 0 Plain always on) */
    u32 quest_mask;                   /* bitmask of completed quests (bits 0..9) */
    u32 quest_sustain;                /* ticks sustaining active quest condition */
    u32 last_quest_done;              /* 1-based quest id just completed (0 = none) */
    u32 dud_hits, tough_lit, linked_paid;
    u32 rate_x10, best_rate_x10;      /* rolling 32-tick power rate * 10 & personal best */
    i16 rate_ring[32];
    u32 rate_idx;

    u32 w, h, decay_ticks, line_cap, goal_cells, goal_ticks, goal_power, par, power_div;
    u32 drone_x, drone_y, drone_dir, last_wrap;
    i32 power, start_power, net_last;
    u32 ticks, sustain_ticks, status;
    u32 pc;
    u32 regs[32];
    u16 ttl[REF_CELLS];
    u8  flash[REF_CELLS];             /* bright mine flash ticks remaining (decays per CPU tick) */
    u8  ore[REF_CELLS];               /* RefOre type per cell */
    u8  ore_val[REF_CELLS];           /* 8-bit vein value for ORE_RICH */
    u8  tough_hits[REF_CELLS];        /* hit counter for ORE_TOUGH */

    /* Draft program edited by player */
    u32 prog_len;
    RefInstr prog[REF_MAX_PROG];
    u32 words[REF_MAX_PROG];

    /* Live executing program on persistent field (edits apply on next Run) */
    u32 run_len;
    RefInstr run_prog[REF_MAX_PROG];
    u32 run_words[REF_MAX_PROG];

    /* Saved I2C Library ROM (Issue #48): callable via jal ra, drill_init */
    u32 drill_unlocked, drill_active;
    u32 lib_len;
    RefInstr lib_prog[48];
    u32 lib_words[48];
    u8  gpio_sda, gpio_scl, gpio_started, gpio_stopped;
    u8  gpio_ack_phase, gpio_slave_ack, gpio_bit_cnt, gpio_shift;
    u8  gpio_rx[8], gpio_rx_len;

    Lockin lockin;
} RefreshState;

/* Real RV32I 32-bit instruction encoder */
u32  ref_encode_word(const RefInstr *in);

/* Unlock tree, shop & gating */
u32  ref_op_unlocked(const RefreshState *s, u32 op, u32 rs1, i32 imm);
u32  ref_tier_unlock_cost(u32 tier);
u32  ref_field_cost(u32 next_field_tier);
u32  ref_ore_cost(u32 ore_type);
u32  ref_upgrade_cost(const RefreshState *s, u32 kind);
u32  ref_unlock_next(RefreshState *s);
u32  ref_buy_field(RefreshState *s);
u32  ref_buy_ore(RefreshState *s, u32 ore_type);
u32  ref_buy_upgrade(RefreshState *s, u32 kind);

/* Tick-driven bloom/fade calculations (computed in C from charge/decay_ticks) */
u32  ref_cell_bloom_alpha(const RefreshState *s, u32 idx);
u32  ref_cell_bloom_radius(const RefreshState *s, u32 idx);
u32  ref_cell_pulse(const RefreshState *s, u32 idx);

/* Save / load versioned blob */
void ref_save_blob(const RefreshState *s, u32 out[REF_SAVE_WORDS]);
u32  ref_load_blob(RefreshState *s, const u32 in[REF_SAVE_WORDS]);

/* Persistent farm & core VM */
void ref_init_fresh(RefreshState *s);
void ref_farm_init(RefreshState *s);
void ref_farm_apply_prog(RefreshState *s);
void ref_farm_populate_ores(RefreshState *s);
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
u32  ref_popcount8(u32 v);
void ref_set_drill_lib(RefreshState *s, const RefInstr *prog, u32 len);
#endif
