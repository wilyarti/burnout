/* BURNOUT: Refresh — DRAM refresh control-loop mining game (Issues #30, #33, #36).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single static RefreshState, zero heap allocation, real 32-bit RV32I VM.
 * 10-tier unlock tree, ROWMASK bitmask sense, tick-driven bloom/fade, save/load blob. */
#include "refresh.h"

#ifdef __wasm__
#define RF_EXPORT __attribute__((visibility("default")))
#else
#define RF_EXPORT
#endif

static RefreshState g_rf;
static char g_rf_text[256];
static u32 g_rf_blob[REF_SAVE_WORDS];

static const char *const k_reg_abi[32] = {
    "x0","ra","sp","gp","tp","t0","t1","t2",
    "s0","s1","a0","a1","a2","a3","a4","a5",
    "a6","a7","s2","s3","s4","s5","s6","s7",
    "s8","s9","s10","s11","t3","t4","t5","t6"
};

static const char *const k_dirs[4] = { "NORTH", "EAST", "SOUTH", "WEST" };

static i32 sext(u32 v, u32 bits) {
    u32 m = 1u << (bits - 1u);
    return (i32)((v ^ m) - m);
}

/* --- Real 32-bit RV32I encoder --- */
u32 ref_encode_word(const RefInstr *in) {
    u32 rd  = (u32)(in->rd  & 31u);
    u32 rs1 = (u32)(in->rs1 & 31u);
    u32 rs2 = (u32)(in->rs2 & 31u);
    u32 imm = (u32)(i32)in->imm;
    switch (in->op) {
    case ROP_LI:
        return ((imm & 0xFFFu) << 20) | (0u << 15) | (0u << 12) | (rd << 7) | 0x13u;
    case ROP_ADDI:
        return ((imm & 0xFFFu) << 20) | (rs1 << 15) | (0u << 12) | (rd << 7) | 0x13u;
    case ROP_ANDI:
        return ((imm & 0xFFFu) << 20) | (rs1 << 15) | (7u << 12) | (rd << 7) | 0x13u;
    case ROP_SLLI:
        return ((imm & 0x1Fu) << 20) | (rs1 << 15) | (1u << 12) | (rd << 7) | 0x13u;
    case ROP_SRLI:
        return ((imm & 0x1Fu) << 20) | (rs1 << 15) | (5u << 12) | (rd << 7) | 0x13u;
    case ROP_ADD:
        return (0x00u << 25) | (rs2 << 20) | (rs1 << 15) | (0u << 12) | (rd << 7) | 0x33u;
    case ROP_SUB:
        return (0x20u << 25) | (rs2 << 20) | (rs1 << 15) | (0u << 12) | (rd << 7) | 0x33u;
    case ROP_XOR:
        return (0x00u << 25) | (rs2 << 20) | (rs1 << 15) | (4u << 12) | (rd << 7) | 0x33u;
    case ROP_OR:
        return (0x00u << 25) | (rs2 << 20) | (rs1 << 15) | (6u << 12) | (rd << 7) | 0x33u;
    case ROP_LW:
        return ((imm & 0xFFFu) << 20) | (rs1 << 15) | (2u << 12) | (rd << 7) | 0x03u;
    case ROP_SW:
        return (((imm >> 5) & 0x7Fu) << 25) | (rs2 << 20) | (rs1 << 15)
             | (2u << 12) | ((imm & 0x1Fu) << 7) | 0x23u;
    case ROP_BEQ:
    case ROP_BNE:
    case ROP_BLT:
    case ROP_BGE: {
        u32 f3 = (in->op == ROP_BEQ) ? 0u : (in->op == ROP_BNE) ? 1u
               : (in->op == ROP_BLT) ? 4u : 5u;
        u32 b12   = (imm >> 12) & 1u;
        u32 b10_5 = (imm >> 5)  & 0x3Fu;
        u32 b4_1  = (imm >> 1)  & 0xFu;
        u32 b11   = (imm >> 11) & 1u;
        return (b12 << 31) | (b10_5 << 25) | (rs2 << 20) | (rs1 << 15)
             | (f3 << 12) | (b4_1 << 8) | (b11 << 7) | 0x63u;
    }
    case ROP_JAL:
    case ROP_J: {
        u32 jrd = (in->op == ROP_J) ? 0u : rd;
        u32 j20    = (imm >> 20) & 1u;
        u32 j10_1  = (imm >> 1)  & 0x3FFu;
        u32 j11    = (imm >> 11) & 1u;
        u32 j19_12 = (imm >> 12) & 0xFFu;
        return (j20 << 31) | (j10_1 << 21) | (j11 << 20) | (j19_12 << 12)
             | (jrd << 7) | 0x6Fu;
    }
    case ROP_JALR:
        return ((imm & 0xFFFu) << 20) | (rs1 << 15) | (0u << 12) | (rd << 7) | 0x67u;
    default:
        return 0x00000013u;
    }
}

/* --- 10-Tier unlock tree definitions & reference solutions --- */
typedef struct {
    u32 w, h, decay_ticks, line_cap, goal_cells, goal_ticks, goal_power, par, power_div;
    i32 start_power;
    u32 unlock_cost;
    u32 prelit_row0;
    u32 lowlit_row0; /* cells pre-lit with low charge (8 ticks) for Tier 8 TICKS/bge */
    u32 sol_len;
    const RefInstr *sol;
} RefTierDef;

#define R_X0 0
#define R_RA 1
#define R_GP 3
#define R_T0 5
#define R_T1 6
#define R_T2 7
#define R_T3 28

/* Tier 0: MINE only (1x1, 3-line cap, par 1) */
static const RefInstr k_sol0[] = {
    { ROP_SW, 0, R_GP, R_X0, REF_OFF_MINE },
};

/* Tier 1: MOVE + li directions (4x1, 8-line cap, par 8) */
static const RefInstr k_sol1[] = {
    { ROP_LI, R_T0, 0,    0,    1 }, /* EAST */
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
};

/* Tier 2: j start forever loop (4x1, par 4) */
static const RefInstr k_sol2[] = {
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_J,  0,    0,    0,   -8 },
};

/* Tier 3: Grid 4x4 (2 rows by hand before counted loop, par 17) */
static const RefInstr k_sol3[] = {
    { ROP_LI, R_T0, 0,    0,    1 }, /* EAST */
    { ROP_LI, R_T1, 0,    0,    2 }, /* SOUTH */
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T1, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
};

/* Tier 4: addi + bne counted loop across 4x4 torus (par 9) */
static const RefInstr k_sol4[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_LI,   R_T1, 0,    0,    2 },
    { ROP_LI,   R_T2, 0,    0,    4 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -12 },
    { ROP_SW,   0,    R_GP, R_T1, REF_OFF_MOVE },
    { ROP_J,    0,    0,    0,   -24 },
};

/* Tier 5: lw SENSE + beq/bne (skip live bits to save power, par 8) */
static const RefInstr k_sol5[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_LI,   R_T2, 0,    0,    4 },
    { ROP_LW,   R_T1, R_GP, 0,    REF_OFF_SENSE },
    { ROP_BNE,  0,    R_T1, R_X0, 8 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -20 },
};

/* Tier 6: Bitmask sense ROWMASK + andi + srli (par 10) */
static const RefInstr k_sol6[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_LI,   R_T2, 0,    0,    4 },
    { ROP_LW,   R_T1, R_GP, 0,    REF_OFF_ROWMASK },
    { ROP_ANDI, R_T3, R_T1, 0,    1 },
    { ROP_BNE,  0,    R_T3, R_X0, 8 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SRLI, R_T1, R_T1, 0,    1 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -24 },
};

/* Tier 7: 8x8 torus + nested loops (par 9) */
static const RefInstr k_sol7[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_LI,   R_T1, 0,    0,    2 },
    { ROP_LI,   R_T2, 0,    0,    8 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -12 },
    { ROP_SW,   0,    R_GP, R_T1, REF_OFF_MOVE },
    { ROP_J,    0,    0,    0,   -24 },
};

/* Tier 8: blt/bge + lw TICKS (re-mine only low-charge bits < 20 ticks, par 9) */
static const RefInstr k_sol8[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_LI,   R_T2, 0,    0,    4 },
    { ROP_LI,   R_T3, 0,    0,    20 },
    { ROP_LW,   R_T1, R_GP, 0,    REF_OFF_TICKS },
    { ROP_BGE,  0,    R_T1, R_T3, 8 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -20 },
};

/* Tier 9: jal / jalr function "do_row" on 4x4 torus (par 11) */
static const RefInstr k_sol9[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_LI,   R_T1, 0,    0,    2 },
    { ROP_JAL,  R_RA, 0,    0,    12 }, /* call do_row (idx 5) */
    { ROP_SW,   0,    R_GP, R_T1, REF_OFF_MOVE },
    { ROP_J,    0,    0,    0,   -8 },
    /* do_row: */
    { ROP_LI,   R_T2, 0,    0,    4 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -12 },
    { ROP_JALR, R_X0, R_RA, 0,    0 },  /* ret */
};

static const RefTierDef k_tiers[REF_TIERS] = {
    /* w h decay cap gCell gTick gPow par pDiv startP cost pre0 low0 */
    {  1,1,  12,  3,   1,    0,    0,  1,  1,   12,   0,  0x00u, 0x00u, 1,  k_sol0 },
    {  4,1,  24,  8,   4,    0,    0,  8,  1,   30,   5,  0x00u, 0x00u, 8,  k_sol1 },
    {  4,1,  28,  6,   4,   16,    0,  4,  1,   24,  15,  0x00u, 0x00u, 4,  k_sol2 },
    {  4,4,  64, 18,   8,    0,    0, 17,  1,   40,  25,  0x00u, 0x00u, 17, k_sol3 },
    {  4,4,  88, 12,  16,   32,    0,  9,  4,   80,  40,  0x00u, 0x00u, 9,  k_sol4 },
    {  4,4,  80, 12,   4,    0,   42,  8,  1,   18,  55,  0x05u, 0x00u, 8,  k_sol5 },
    {  4,4,  80, 12,   4,    0,   42, 10,  1,   18,  70,  0x05u, 0x00u, 10, k_sol6 },
    {  8,8, 300, 14,  64,   70,    0,  9, 32,  320,  90,  0x00u, 0x00u, 9,  k_sol7 },
    {  4,4,  64, 14,   4,    0,   50,  9,  1,   18, 120,  0x05u, 0x0Au, 9,  k_sol8 },
    {  4,4,  96, 14,  16,   32,    0, 11,  4,   90, 150,  0x00u, 0x00u, 11, k_sol9 },
};

/* --- Unlock gating --- */
u32 ref_tier_unlock_cost(u32 tier) {
    return tier < REF_TIERS ? k_tiers[tier].unlock_cost : 0u;
}

u32 ref_upgrade_cost(const RefreshState *s, u32 kind) {
    u32 cur = (kind == RUPG_SPEED) ? s->upg_speed : (kind == RUPG_FADE) ? s->upg_fade : s->upg_cap;
    if (cur >= 3u) return 0u;
    return 15u * (cur + 1u);
}

/* Returns 1 if (op, rs1, imm) is unlocked at the current tier (or unlocked_tier) */
u32 ref_op_unlocked(const RefreshState *s, u32 op, u32 rs1, i32 imm) {
    u32 t = s->level > s->unlocked_tier ? s->level : s->unlocked_tier;
    switch (op) {
    case ROP_SW:
        if (rs1 == R_GP && imm == REF_OFF_MINE) return 1u;          /* Tier 0+ */
        if (rs1 == R_GP && imm == REF_OFF_MOVE) return t >= 1u;     /* Tier 1+ */
        return t >= 1u;
    case ROP_LI:
        return t >= 1u;
    case ROP_J:
        return t >= 2u;
    case ROP_ADDI:
    case ROP_ADD:
    case ROP_SUB:
    case ROP_BNE:
        return t >= 4u;
    case ROP_LW:
        if (rs1 == R_GP && imm == REF_OFF_ROWMASK) return t >= 6u;
        if (rs1 == R_GP && imm == REF_OFF_TICKS)   return t >= 8u;
        return t >= 5u;
    case ROP_BEQ:
        return t >= 5u;
    case ROP_ANDI:
    case ROP_SLLI:
    case ROP_SRLI:
    case ROP_OR:
    case ROP_XOR:
        return t >= 6u;
    case ROP_BLT:
    case ROP_BGE:
        return t >= 8u;
    case ROP_JAL:
    case ROP_JALR:
        return t >= 9u;
    default:
        return 0u;
    }
}

u32 ref_unlock_next(RefreshState *s) {
    if (s->unlocked_tier + 1u >= REF_TIERS) return 0u;
    u32 next = s->unlocked_tier + 1u;
    u32 cost = k_tiers[next].unlock_cost;
    if (s->bank_power < cost) return 0u;
    s->bank_power -= cost;
    s->unlocked_tier = next;
    return 1u;
}

u32 ref_buy_upgrade(RefreshState *s, u32 kind) {
    if (kind >= RUPG_COUNT) return 0u;
    u32 cost = ref_upgrade_cost(s, kind);
    if (!cost || s->bank_power < cost) return 0u;
    s->bank_power -= cost;
    if (kind == RUPG_SPEED)      s->upg_speed++;
    else if (kind == RUPG_FADE)  s->upg_fade++;
    else if (kind == RUPG_CAP)   s->upg_cap++;
    ref_reset_run(s);
    return 1u;
}

/* --- Tick-driven bloom/fade (computed in C from ttl / decay_ticks) --- */
u32 ref_cell_bloom_alpha(const RefreshState *s, u32 idx) {
    if (idx >= REF_CELLS) return 0u;
    u32 ttl = s->ttl[idx];
    if (!ttl) return 0u;
    u32 d = s->decay_ticks ? s->decay_ticks : 1u;
    u32 base = (ttl * 210u) / d;
    if (base > 210u) base = 210u;
    u32 flash_boost = s->flash[idx] ? (u32)s->flash[idx] * 18u : 0u;
    u32 out = base + flash_boost;
    return out > 255u ? 255u : out;
}

u32 ref_cell_bloom_radius(const RefreshState *s, u32 idx) {
    if (idx >= REF_CELLS) return 0u;
    u32 ttl = s->ttl[idx];
    if (!ttl) return 0u;
    u32 d = s->decay_ticks ? s->decay_ticks : 1u;
    u32 r = 70u + (ttl * 155u) / d;
    if (s->flash[idx]) r += (u32)s->flash[idx] * 12u;
    return r > 255u ? 255u : r;
}

/* Gentle warning pulse in last ~20% of cell lifetime, driven strictly by CPU tick count */
u32 ref_cell_pulse(const RefreshState *s, u32 idx) {
    if (idx >= REF_CELLS) return 0u;
    u32 ttl = s->ttl[idx];
    u32 d = s->decay_ticks ? s->decay_ticks : 1u;
    if (!ttl || ttl * 5u > d) return 0u;
    /* Triangle wave 0..255 over 4 CPU ticks */
    u32 ph = s->ticks & 3u;
    return ph == 0u ? 80u : ph == 1u ? 180u : ph == 2u ? 255u : 150u;
}

/* --- Save / load versioned blob --- */
void ref_save_blob(const RefreshState *s, u32 out[REF_SAVE_WORDS]) {
    out[0] = REF_SAVE_VER;
    out[1] = s->unlocked_tier;
    out[2] = s->cleared_mask;
    out[3] = s->bank_power;
    out[4] = s->upg_speed;
    out[5] = s->upg_fade;
    out[6] = s->upg_cap;
    out[7] = s->neon_mode;
}

u32 ref_load_blob(RefreshState *s, const u32 in[REF_SAVE_WORDS]) {
    if (in[0] != REF_SAVE_VER) return 0u;
    s->unlocked_tier = in[1] < REF_TIERS ? in[1] : REF_TIERS - 1u;
    s->cleared_mask  = in[2] & ((1u << REF_TIERS) - 1u);
    s->bank_power    = in[3];
    s->upg_speed     = in[4] <= 3u ? in[4] : 3u;
    s->upg_fade      = in[5] <= 3u ? in[5] : 3u;
    s->upg_cap       = in[6] <= 3u ? in[6] : 3u;
    s->neon_mode     = in[7] ? 1u : 0u;
    return 1u;
}

u32 ref_sol_len(u32 level) {
    if (level >= REF_TIERS) level = REF_TIERS - 1u;
    return k_tiers[level].sol_len;
}

RefInstr ref_sol_instr(u32 level, u32 idx) {
    if (level >= REF_TIERS) level = REF_TIERS - 1u;
    if (idx >= k_tiers[level].sol_len) {
        RefInstr z = { 0, 0, 0, 0, 0 };
        return z;
    }
    return k_tiers[level].sol[idx];
}

static void sync_words(RefreshState *s) {
    for (u32 i = 0; i < s->prog_len; i++) s->words[i] = ref_encode_word(&s->prog[i]);
}

void ref_init_fresh(RefreshState *s) {
    RefreshState z = { 0 };
    *s = z;
    ref_load_level(s, 0);
}

void ref_reset_run(RefreshState *s) {
    u32 lv = s->level < REF_TIERS ? s->level : REF_TIERS - 1u;
    const RefTierDef *d = &k_tiers[lv];
    s->w           = d->w;
    s->h           = d->h;
    s->decay_ticks = d->decay_ticks + (d->decay_ticks * s->upg_fade) / 5u;
    s->line_cap    = d->line_cap + s->upg_cap * 4u;
    if (s->line_cap > REF_MAX_PROG) s->line_cap = REF_MAX_PROG;
    s->goal_cells  = d->goal_cells;
    s->goal_ticks  = d->goal_ticks;
    s->goal_power  = d->goal_power;
    s->par         = d->par;
    s->power_div   = d->power_div;
    s->start_power = d->start_power;
    s->power       = d->start_power;
    s->net_last    = 0;
    s->drone_x     = 0;
    s->drone_y     = 0;
    s->drone_dir   = 1;
    s->last_wrap   = 0;
    s->ticks       = 0;
    s->sustain_ticks = 0;
    s->status      = RSTAT_READY;
    s->pc          = 0;
    for (u32 i = 0; i < 32; i++) s->regs[i] = 0;
    s->regs[R_GP] = REF_MMIO_BASE;
    for (u32 i = 0; i < REF_CELLS; i++) { s->ttl[i] = 0; s->flash[i] = 0; }
    for (u32 i = 0; i < d->w; i++) {
        if ((d->prelit_row0 >> i) & 1u) s->ttl[i] = (u16)s->decay_ticks;
        if ((d->lowlit_row0 >> i) & 1u) s->ttl[i] = 8u;
    }
    sync_words(s);
}

void ref_load_level(RefreshState *s, u32 level) {
    if (level >= REF_TIERS) level = REF_TIERS - 1u;
    s->level = level;
    s->prog_len = 0;
    ref_reset_run(s);
}

void ref_prog_clear(RefreshState *s) {
    s->prog_len = 0;
    ref_reset_run(s);
}

u32 ref_prog_insert(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (op >= ROP_COUNT) return 0u;
    if (!ref_op_unlocked(s, op, rs1, imm)) return 0u;
    u32 cap = s->line_cap ? s->line_cap : REF_MAX_PROG;
    if (s->prog_len >= cap || s->prog_len >= REF_MAX_PROG) return 0u;
    if (idx > s->prog_len) idx = s->prog_len;
    for (u32 i = s->prog_len; i > idx; i--) s->prog[i] = s->prog[i - 1u];
    s->prog[idx].op  = (u8)op;
    s->prog[idx].rd  = (u8)(rd  & 31u);
    s->prog[idx].rs1 = (u8)(rs1 & 31u);
    s->prog[idx].rs2 = (u8)(rs2 & 31u);
    s->prog[idx].imm = (i16)imm;
    s->prog_len++;
    sync_words(s);
    return 1u;
}

u32 ref_prog_set(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (idx >= s->prog_len || op >= ROP_COUNT) return 0u;
    if (!ref_op_unlocked(s, op, rs1, imm)) return 0u;
    s->prog[idx].op  = (u8)op;
    s->prog[idx].rd  = (u8)(rd  & 31u);
    s->prog[idx].rs1 = (u8)(rs1 & 31u);
    s->prog[idx].rs2 = (u8)(rs2 & 31u);
    s->prog[idx].imm = (i16)imm;
    s->words[idx] = ref_encode_word(&s->prog[idx]);
    return 1u;
}

u32 ref_prog_delete(RefreshState *s, u32 idx) {
    if (idx >= s->prog_len) return 0u;
    for (u32 i = idx; i + 1u < s->prog_len; i++) s->prog[i] = s->prog[i + 1u];
    s->prog_len--;
    sync_words(s);
    return 1u;
}

void ref_load_solution(RefreshState *s, u32 level) {
    if (level >= REF_TIERS) level = REF_TIERS - 1u;
    const RefTierDef *d = &k_tiers[level];
    s->level = level;
    s->prog_len = d->sol_len;
    for (u32 i = 0; i < d->sol_len; i++) s->prog[i] = d->sol[i];
    ref_reset_run(s);
}

u32 ref_alive_count(const RefreshState *s) {
    u32 n = s->w * s->h, c = 0;
    for (u32 i = 0; i < n; i++) if (s->ttl[i] > 0) c++;
    return c;
}

u32 ref_row_mask(const RefreshState *s, u32 y) {
    if (y >= s->h) return 0u;
    u32 mask = 0u;
    for (u32 x = 0; x < s->w; x++) {
        if (s->ttl[y * s->w + x] > 0u) mask |= (1u << x);
    }
    return mask;
}

/* Execute 1 real 32-bit RV32I instruction = 1 CPU tick */
u32 ref_step(RefreshState *s) {
    if (s->status == RSTAT_WON || s->status == RSTAT_POWER) return s->status;
    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= s->prog_len) {
        s->status = RSTAT_HALT;
        return s->status;
    }

    s->last_wrap = 0u;
    li_reset(&s->lockin);
    u32 w = s->words[s->pc >> 2];
    u32 opcode = w & 0x7Fu;
    u32 rd     = (w >> 7)  & 0x1Fu;
    u32 funct3 = (w >> 12) & 0x7u;
    u32 rs1    = (w >> 15) & 0x1Fu;
    u32 rs2    = (w >> 20) & 0x1Fu;
    u32 funct7 = (w >> 25) & 0x7Fu;
    u32 next_pc = s->pc + 4u;
    u32 mined = 0u;
    u32 cell = s->drone_y * s->w + s->drone_x;

    switch (opcode) {
    case 0x13u: { /* ADDI / ANDI / SLLI / SRLI */
        i32 imm = sext(w >> 20, 12);
        u32 shamt = (w >> 20) & 0x1Fu;
        if (funct3 == 0u)      s->regs[rd] = s->regs[rs1] + (u32)imm;
        else if (funct3 == 7u) s->regs[rd] = s->regs[rs1] & (u32)imm;
        else if (funct3 == 1u) s->regs[rd] = s->regs[rs1] << shamt;
        else if (funct3 == 5u) s->regs[rd] = s->regs[rs1] >> shamt;
        break;
    }
    case 0x33u: { /* ADD / SUB / XOR / OR */
        if (funct3 == 0u) {
            if (funct7 == 0x20u) s->regs[rd] = s->regs[rs1] - s->regs[rs2];
            else                 s->regs[rd] = s->regs[rs1] + s->regs[rs2];
        } else if (funct3 == 4u) {
            s->regs[rd] = s->regs[rs1] ^ s->regs[rs2];
        } else if (funct3 == 6u) {
            s->regs[rd] = s->regs[rs1] | s->regs[rs2];
        }
        break;
    }
    case 0x03u: { /* LW (MMIO read) */
        i32 imm = sext(w >> 20, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val = 0u;
        if (funct3 == 2u && addr >= REF_MMIO_BASE && addr <= REF_MMIO_BASE + REF_OFF_ROWMASK && (addr & 3u) == 0u) {
            u32 off = addr - REF_MMIO_BASE;
            if (off == REF_OFF_SENSE)        val = (s->ttl[cell] > 0u) ? 1u : 0u;
            else if (off == REF_OFF_TICKS)   val = (u32)s->ttl[cell];
            else if (off == REF_OFF_POSX)    val = s->drone_x;
            else if (off == REF_OFF_ROWMASK) val = ref_row_mask(s, s->drone_y);
        }
        s->regs[rd] = val;
        break;
    }
    case 0x23u: { /* SW (MMIO write) */
        u32 imm_u = ((w >> 7) & 0x1Fu) | (((w >> 25) & 0x7Fu) << 5);
        i32 imm = sext(imm_u, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val  = s->regs[rs2];
        if (funct3 == 2u && addr >= REF_MMIO_BASE && addr <= REF_MMIO_BASE + REF_OFF_ROWMASK && (addr & 3u) == 0u) {
            u32 off = addr - REF_MMIO_BASE;
            if (off == REF_OFF_MOVE) {
                u32 dir = val & 3u;
                u32 ox = s->drone_x, oy = s->drone_y;
                u32 wm = s->w - 1u, hm = s->h - 1u; /* w, h are powers of 2 (1, 4, 8) */
                s->drone_dir = dir;
                if (dir == 0u)      s->drone_y = (oy + hm) & hm;
                else if (dir == 1u) s->drone_x = (ox + 1u) & wm;
                else if (dir == 2u) s->drone_y = (oy + 1u) & hm;
                else                s->drone_x = (ox + wm) & wm;
                if ((dir == 1u && s->w > 1u && ox == wm) || (dir == 3u && s->w > 1u && ox == 0u) ||
                    (dir == 2u && s->h > 1u && oy == hm) || (dir == 0u && s->h > 1u && oy == 0u)) {
                    s->last_wrap = dir + 1u;
                }
            } else if (off == REF_OFF_MINE) {
                s->ttl[cell] = (u16)(s->decay_ticks + 1u);
                s->flash[cell] = 4u;
                mined = 1u;
                /* Mining always banks power so the player can never get soft-locked! */
                s->bank_power += 2u;
            } else if (off == REF_OFF_TICKS) {
                s->drone_dir ^= 2u;
            }
        }
        break;
    }
    case 0x63u: { /* BEQ / BNE / BLT / BGE */
        u32 imm_u = (((w >> 8) & 0xFu) << 1)
                  | (((w >> 25) & 0x3Fu) << 5)
                  | (((w >> 7) & 1u) << 11)
                  | (((w >> 31) & 1u) << 12);
        i32 imm = sext(imm_u, 13);
        u32 a = s->regs[rs1], b = s->regs[rs2];
        int take = 0;
        if (funct3 == 0u)      take = (a == b);
        else if (funct3 == 1u) take = (a != b);
        else if (funct3 == 4u) take = ((i32)a <  (i32)b);
        else if (funct3 == 5u) take = ((i32)a >= (i32)b);
        if (take) next_pc = (u32)((i32)s->pc + imm);
        break;
    }
    case 0x6Fu: { /* JAL */
        u32 imm_u = (((w >> 21) & 0x3FFu) << 1)
                  | (((w >> 20) & 1u) << 11)
                  | (((w >> 12) & 0xFFu) << 12)
                  | (((w >> 31) & 1u) << 20);
        i32 imm = sext(imm_u, 21);
        s->regs[rd] = s->pc + 4u;
        next_pc = (u32)((i32)s->pc + imm);
        break;
    }
    case 0x67u: { /* JALR */
        i32 imm = sext(w >> 20, 12);
        u32 target = (s->regs[rs1] + (u32)imm) & ~1u;
        s->regs[rd] = s->pc + 4u;
        next_pc = target;
        break;
    }
    default:
        break;
    }

    s->regs[0] = 0u;
    s->pc = next_pc;

    /* Power & tick-driven DRAM decay */
    u32 alive = ref_alive_count(s);
    u32 pdiv = s->power_div ? s->power_div : 1u;
    i32 gen  = (i32)(alive / pdiv);
    i32 cost = 1 + (mined ? 2 : 0);
    i32 delta = gen - cost;
    s->net_last = delta;
    s->power += delta;
    s->ticks++;

    u32 total = s->w * s->h;
    for (u32 i = 0; i < total; i++) {
        if (s->ttl[i] > 0u) s->ttl[i]--;
        if (s->flash[i] > 0u) s->flash[i]--;
    }

    if (s->power <= 0) {
        s->power = 0;
        s->status = RSTAT_POWER;
        return s->status;
    }

    u32 alive_after = ref_alive_count(s);
    if (s->goal_ticks == 0u) {
        if (alive_after >= s->goal_cells && s->power >= (i32)s->goal_power) {
            s->status = RSTAT_WON;
            s->cleared_mask |= (1u << s->level);
            li_trigger(&s->lockin, ref_row_mask(s, s->drone_y), s->prog_len);
            s->bank_power += 10u;
            return s->status;
        }
    } else {
        if (alive_after >= s->goal_cells) s->sustain_ticks++;
        else                              s->sustain_ticks = 0u;
        if (s->sustain_ticks >= s->goal_ticks && s->power >= (i32)s->goal_power) {
            s->status = RSTAT_WON;
            s->cleared_mask |= (1u << s->level);
            li_trigger(&s->lockin, ref_row_mask(s, s->drone_y), s->prog_len);
            s->bank_power += 15u;
            return s->status;
        }
    }

    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= s->prog_len) {
        s->status = RSTAT_HALT;
    }
    return s->status;
}

/* --- Named MMIO slot helper & assembly formatter --- */
static const char *mmio_name(i32 off, int is_store) {
    if (off == REF_OFF_MOVE)    return "MOVE";
    if (off == REF_OFF_MINE)    return "MINE";
    if (off == REF_OFF_SENSE)   return "SENSE";
    if (off == REF_OFF_TICKS)   return is_store ? "TURN" : "TICKS";
    if (off == REF_OFF_POSX)    return "POSX";
    if (off == REF_OFF_ROWMASK) return "ROWMASK";
    return 0;
}

static u32 fmt_instr(char *out, u32 cap, const RefInstr *in, u32 with_real) {
    Buf b = buf_init(out, cap);
    const char *rd  = k_reg_abi[in->rd  & 31u];
    const char *rs1 = k_reg_abi[in->rs1 & 31u];
    const char *rs2 = k_reg_abi[in->rs2 & 31u];
    switch (in->op) {
    case ROP_LI:
        buf_s(&b, "li "); buf_s(&b, rd); buf_s(&b, ", ");
        if ((in->rd == R_T0 || in->rd == R_T1) && in->imm >= 0 && in->imm <= 3) buf_s(&b, k_dirs[in->imm]);
        else buf_i(&b, in->imm);
        if (with_real) { buf_s(&b, "  # addi "); buf_s(&b, rd); buf_s(&b, ", x0, "); buf_i(&b, in->imm); }
        break;
    case ROP_ADDI: case ROP_ANDI: case ROP_SLLI: case ROP_SRLI:
        buf_s(&b, in->op == ROP_ADDI ? "addi " : in->op == ROP_ANDI ? "andi " : in->op == ROP_SLLI ? "slli " : "srli ");
        buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", "); buf_i(&b, in->imm);
        break;
    case ROP_ADD: case ROP_SUB: case ROP_OR: case ROP_XOR:
        buf_s(&b, in->op == ROP_ADD ? "add " : in->op == ROP_SUB ? "sub " : in->op == ROP_OR ? "or " : "xor ");
        buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2);
        break;
    case ROP_LW: {
        const char *nm = (in->rs1 == R_GP) ? mmio_name(in->imm, 0) : 0;
        buf_s(&b, "lw "); buf_s(&b, rd); buf_s(&b, ", ");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_c(&b, '('); buf_s(&b, rs1); buf_c(&b, ')');
        break;
    }
    case ROP_SW: {
        const char *nm = (in->rs1 == R_GP) ? mmio_name(in->imm, 1) : 0;
        buf_s(&b, "sw "); buf_s(&b, rs2); buf_s(&b, ", ");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_c(&b, '('); buf_s(&b, rs1); buf_c(&b, ')');
        break;
    }
    case ROP_BEQ: case ROP_BNE: case ROP_BLT: case ROP_BGE:
        buf_s(&b, in->op == ROP_BEQ ? "beq " : in->op == ROP_BNE ? "bne " : in->op == ROP_BLT ? "blt " : "bge ");
        buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); buf_s(&b, ", "); buf_i(&b, in->imm);
        break;
    case ROP_JAL:
        buf_s(&b, "jal "); buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in->imm);
        break;
    case ROP_J:
        buf_s(&b, "j "); buf_i(&b, in->imm);
        if (with_real) { buf_s(&b, "  # jal x0, "); buf_i(&b, in->imm); }
        break;
    case ROP_JALR:
        if (in->rd == 0u && in->rs1 == R_RA && in->imm == 0) {
            buf_s(&b, "ret");
            if (with_real) buf_s(&b, "  # jalr x0, 0(ra)");
        } else {
            buf_s(&b, "jalr "); buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in->imm);
            buf_c(&b, '('); buf_s(&b, rs1); buf_c(&b, ')');
        }
        break;
    default:
        buf_s(&b, "nop");
        break;
    }
    return b.n;
}

static u32 fmt_caption(char *out, u32 cap, const RefInstr *in) {
    Buf b = buf_init(out, cap);
    const char *rd  = k_reg_abi[in->rd  & 31u];
    const char *rs1 = k_reg_abi[in->rs1 & 31u];
    const char *rs2 = k_reg_abi[in->rs2 & 31u];
    switch (in->op) {
    case ROP_LI:
        if ((in->rd == R_T0 || in->rd == R_T1) && in->imm >= 0 && in->imm <= 3) {
            buf_s(&b, "Load direction "); buf_s(&b, k_dirs[in->imm]); buf_s(&b, " into "); buf_s(&b, rd);
        } else {
            buf_s(&b, "Set "); buf_s(&b, rd); buf_s(&b, " = "); buf_i(&b, in->imm);
        }
        break;
    case ROP_SW:
        if (in->rs1 == R_GP && in->imm == REF_OFF_MINE)      buf_s(&b, "Press MINE: the bit under the robot lights up to 1!");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_MOVE) { buf_s(&b, "Write "); buf_s(&b, rs2); buf_s(&b, " to MOVE: step 1 square (wraps at edges)."); }
        else buf_s(&b, "Write to robot panel.");
        break;
    case ROP_LW:
        if (in->rs1 == R_GP && in->imm == REF_OFF_SENSE)        buf_s(&b, "Read SENSE: 1 if bit is alive, 0 if faded.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_ROWMASK) buf_s(&b, "Read ROWMASK: all bits of this row as a bitmask!");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_TICKS)   buf_s(&b, "Read TICKS: remaining charge ticks on this bit.");
        else buf_s(&b, "Read robot sensor.");
        break;
    case ROP_ANDI: buf_s(&b, "Mask bit 0 with andi: check if this column's bit is 1."); break;
    case ROP_SRLI: buf_s(&b, "Shift bitmask right (srli 1) to inspect the next column."); break;
    case ROP_ADDI: buf_s(&b, "Step counter "); buf_s(&b, rs1); buf_s(&b, " by "); buf_i(&b, in->imm); break;
    case ROP_BNE:  buf_s(&b, in->imm < 0 ? "Loop back while counter != 0." : "Skip MINE when bit is already lit — save power!"); break;
    case ROP_BGE:  buf_s(&b, "If charge ticks >= threshold, skip MINE to save power!"); break;
    case ROP_JAL:  buf_s(&b, "Call function do_row (saves return address in ra)."); break;
    case ROP_JALR: buf_s(&b, "Return from function (jump back to ra)."); break;
    case ROP_J:    buf_s(&b, "Jump back — loop forever!"); break;
    default:       buf_s(&b, "Execute RV32I instruction."); break;
    }
    return b.n;
}

/* --- WASM Exports (standalone web/refresh.wasm) --- */
#ifdef __wasm__
RF_EXPORT u32 text_ptr(void) { return (u32)(uintptr_t)g_rf_text; }
#endif

RF_EXPORT void rf_init_fresh(void)    { ref_init_fresh(&g_rf); }
RF_EXPORT void rf_init(u32 level)     { ref_load_level(&g_rf, level); }
RF_EXPORT void rf_reset(void)         { ref_reset_run(&g_rf); }
RF_EXPORT void rf_clear(void)         { ref_prog_clear(&g_rf); }
RF_EXPORT void rf_load_sol(u32 level) { ref_load_solution(&g_rf, level); }
RF_EXPORT u32  rf_step(void)          { return ref_step(&g_rf); }

RF_EXPORT u32 rf_insert(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ref_prog_insert(&g_rf, idx, op, rd, rs1, rs2, imm);
}
RF_EXPORT u32 rf_set(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ref_prog_set(&g_rf, idx, op, rd, rs1, rs2, imm);
}
RF_EXPORT u32 rf_delete(u32 idx) { return ref_prog_delete(&g_rf, idx); }

RF_EXPORT u32 rf_op_unlocked(u32 op, u32 rs1, i32 imm) { return ref_op_unlocked(&g_rf, op, rs1, imm); }
RF_EXPORT u32 rf_tier_count(void)      { return REF_TIERS; }
RF_EXPORT u32 rf_unlocked_tier(void)   { return g_rf.unlocked_tier; }
RF_EXPORT u32 rf_cleared_mask(void)    { return g_rf.cleared_mask; }
RF_EXPORT u32 rf_bank_power(void)      { return g_rf.bank_power; }
RF_EXPORT u32 rf_next_cost(void)       { return g_rf.unlocked_tier + 1u < REF_TIERS ? ref_tier_unlock_cost(g_rf.unlocked_tier + 1u) : 0u; }
RF_EXPORT u32 rf_unlock_next(void)     { return ref_unlock_next(&g_rf); }
RF_EXPORT u32 rf_upg_level(u32 kind)   { return kind == 0 ? g_rf.upg_speed : kind == 1 ? g_rf.upg_fade : g_rf.upg_cap; }
RF_EXPORT u32 rf_upg_cost(u32 kind)    { return ref_upgrade_cost(&g_rf, kind); }
RF_EXPORT u32 rf_buy_upg(u32 kind)     { return ref_buy_upgrade(&g_rf, kind); }
RF_EXPORT u32 rf_neon_get(void)        { return g_rf.neon_mode; }
RF_EXPORT void rf_neon_set(u32 v)      { g_rf.neon_mode = v ? 1u : 0u; }

RF_EXPORT u32 rf_save_word(u32 idx) {
    ref_save_blob(&g_rf, g_rf_blob);
    return idx < REF_SAVE_WORDS ? g_rf_blob[idx] : 0u;
}
RF_EXPORT void rf_load_stage(u32 idx, u32 val) {
    if (idx < REF_SAVE_WORDS) g_rf_blob[idx] = val;
}
RF_EXPORT u32 rf_load_commit(void) { return ref_load_blob(&g_rf, g_rf_blob); }

RF_EXPORT u32 rf_level(void)        { return g_rf.level; }
RF_EXPORT u32 rf_w(void)            { return g_rf.w; }
RF_EXPORT u32 rf_h(void)            { return g_rf.h; }
RF_EXPORT u32 rf_decay(void)        { return g_rf.decay_ticks; }
RF_EXPORT u32 rf_line_cap(void)     { return g_rf.line_cap; }
RF_EXPORT u32 rf_goal_cells(void)   { return g_rf.goal_cells; }
RF_EXPORT u32 rf_goal_ticks(void)   { return g_rf.goal_ticks; }
RF_EXPORT u32 rf_goal_power(void)   { return g_rf.goal_power; }
RF_EXPORT u32 rf_par(void)          { return g_rf.par; }
RF_EXPORT u32 rf_drone_x(void)      { return g_rf.drone_x; }
RF_EXPORT u32 rf_drone_y(void)      { return g_rf.drone_y; }
RF_EXPORT u32 rf_drone_dir(void)    { return g_rf.drone_dir; }
RF_EXPORT u32 rf_last_wrap(void)    { return g_rf.last_wrap; }
RF_EXPORT i32 rf_power(void)        { return g_rf.power; }
RF_EXPORT i32 rf_net_last(void)     { return g_rf.net_last; }
RF_EXPORT u32 rf_ticks(void)        { return g_rf.ticks; }
RF_EXPORT u32 rf_sustain(void)      { return g_rf.sustain_ticks; }
RF_EXPORT u32 rf_status(void)       { return g_rf.status; }
RF_EXPORT u32 rf_pc(void)           { return g_rf.pc; }
RF_EXPORT u32 rf_alive(void)        { return ref_alive_count(&g_rf); }
RF_EXPORT u32 rf_prog_len(void)     { return g_rf.prog_len; }
RF_EXPORT u32 rf_cell_ttl(u32 idx)  { return idx < REF_CELLS ? g_rf.ttl[idx] : 0u; }
RF_EXPORT u32 rf_cell_alpha(u32 idx){ return ref_cell_bloom_alpha(&g_rf, idx); }
RF_EXPORT u32 rf_cell_rad(u32 idx)  { return ref_cell_bloom_radius(&g_rf, idx); }
RF_EXPORT u32 rf_cell_pulse(u32 idx){ return ref_cell_pulse(&g_rf, idx); }
RF_EXPORT u32 rf_reg(u32 r)         { return r < 32u ? g_rf.regs[r] : 0u; }
RF_EXPORT u32 rf_word(u32 idx)      { return idx < g_rf.prog_len ? g_rf.words[idx] : 0u; }
RF_EXPORT u32 rf_instr_op(u32 idx)  { return idx < g_rf.prog_len ? g_rf.prog[idx].op : 0u; }
RF_EXPORT u32 rf_instr_rd(u32 idx)  { return idx < g_rf.prog_len ? g_rf.prog[idx].rd : 0u; }
RF_EXPORT u32 rf_instr_rs1(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].rs1 : 0u; }
RF_EXPORT u32 rf_instr_rs2(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].rs2 : 0u; }
RF_EXPORT i32 rf_instr_imm(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].imm : 0; }

RF_EXPORT u32 rf_sol_count(u32 level) { return ref_sol_len(level); }
RF_EXPORT u32 rf_fmt_instr(u32 idx, u32 with_real) {
    if (idx >= g_rf.prog_len) return 0u;
    return fmt_instr(g_rf_text, sizeof g_rf_text, &g_rf.prog[idx], with_real);
}
RF_EXPORT u32 rf_fmt_sol(u32 level, u32 idx) {
    if (idx >= ref_sol_len(level)) return 0u;
    RefInstr in = ref_sol_instr(level, idx);
    return fmt_instr(g_rf_text, sizeof g_rf_text, &in, 0u);
}
RF_EXPORT u32 rf_fmt_caption(u32 idx) {
    if (idx >= g_rf.prog_len) return 0u;
    return fmt_caption(g_rf_text, sizeof g_rf_text, &g_rf.prog[idx]);
}

/* Solution lock-in sequence (#39) */
RF_EXPORT void rf_lockin_trigger(u32 mask, u32 lines) { li_trigger(&g_rf.lockin, mask, lines); }
RF_EXPORT u32  rf_lockin_tick(u32 dt_ms) { return li_tick(&g_rf.lockin, dt_ms); }
RF_EXPORT void rf_lockin_skip(void) { li_skip(&g_rf.lockin); }
RF_EXPORT u32  rf_lockin_active(void) { return g_rf.lockin.phase != LI_IDLE ? 1u : 0u; }
RF_EXPORT u32  rf_lockin_phase(void) { return g_rf.lockin.phase; }
RF_EXPORT u32  rf_lockin_bits(void) { return g_rf.lockin.bits_lit; }
RF_EXPORT u32  rf_lockin_latch(void) { return g_rf.lockin.latch_p; }
RF_EXPORT u32  rf_lockin_scale(void) { return g_rf.lockin.scale_x1000; }
RF_EXPORT u32  rf_lockin_cool(void) { return g_rf.lockin.cool_p; }
RF_EXPORT u32  rf_lockin_trace(void) { return g_rf.lockin.trace_p; }
RF_EXPORT i32  rf_lockin_ev_bit(void) { return (i32)g_rf.lockin.ev_bit; }
RF_EXPORT u32  rf_lockin_ev_clunk(void) { return g_rf.lockin.ev_clunk; }
RF_EXPORT u32  rf_lockin_lines_done(void) { return g_rf.lockin.lines_done; }
