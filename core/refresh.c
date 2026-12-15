/* BURNOUT: Refresh — DRAM refresh control-loop mining game (Issues #30, #33, #36, #45).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single static RefreshState, zero heap allocation, real 32-bit RV32I VM.
 * Persistent field (1x1 -> 8x8), 7 ore types, live-edit while running, unlock shop,
 * ROWMASK/ORE/VAL MMIO, tick-driven bloom/fade, v2 save/load blob. */
#include "refresh.h"
#include "i2c.h"

#ifdef __wasm__
#define RF_EXPORT __attribute__((visibility("default")))
#else
#define RF_EXPORT
#endif

static RefreshState g_rf;
static char g_rf_text[256];
static u32 g_rf_blob[REF_SAVE_WORDS];
RefreshState *ref_global_state(void) { return &g_rf; }
char *ref_global_text(void) { return g_rf_text; }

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

u32 ref_popcount8(u32 v) {
    u32 c = 0u;
    v &= 0xFFu;
    while (v) { c += v & 1u; v >>= 1u; }
    return c;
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
    u32 lowlit_row0;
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

static const RefInstr k_sol0[] = {
    { ROP_SW, 0, R_GP, R_X0, REF_OFF_MINE },
};
static const RefInstr k_sol1[] = {
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
};
static const RefInstr k_sol2[] = {
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_J,  0,    0,    0,   -8 },
};
static const RefInstr k_sol3[] = {
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_LI, R_T1, 0,    0,    2 },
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
static const RefInstr k_sol9[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_LI,   R_T1, 0,    0,    2 },
    { ROP_JAL,  R_RA, 0,    0,    12 },
    { ROP_SW,   0,    R_GP, R_T1, REF_OFF_MOVE },
    { ROP_J,    0,    0,    0,   -8 },
    { ROP_LI,   R_T2, 0,    0,    4 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -12 },
    { ROP_JALR, R_X0, R_RA, 0,    0 },
};

static const RefTierDef k_tiers[REF_TIERS] = {
    {  1,1,  12,  3,   1,    0,    0,  1,  1,   12,   0,  0x00u, 0x00u, 1,  k_sol0 },
    {  4,1,  24,  8,   4,    0,    0,  8,  1,   30,  12,  0x00u, 0x00u, 8,  k_sol1 },
    {  4,1,  28,  6,   4,   16,    0,  4,  1,   24,  25,  0x00u, 0x00u, 4,  k_sol2 },
    {  4,4,  64, 18,   8,    0,    0, 17,  1,   40,  40,  0x00u, 0x00u, 17, k_sol3 },
    {  4,4,  88, 12,  16,   32,    0,  9,  4,   80,  60,  0x00u, 0x00u, 9,  k_sol4 },
    {  4,4,  80, 12,   4,    0,   42,  8,  1,   18,  90,  0x05u, 0x00u, 8,  k_sol5 },
    {  4,4,  80, 12,   4,    0,   42, 10,  1,   18, 130,  0x05u, 0x00u, 10, k_sol6 },
    {  8,8, 300, 14,  64,   70,    0,  9, 32,  320, 180,  0x00u, 0x00u, 9,  k_sol7 },
    {  4,4,  64, 14,   4,    0,   50,  9,  1,   18, 240,  0x05u, 0x0Au, 9,  k_sol8 },
    {  4,4,  96, 14,  16,   32,    0, 11,  4,   90, 320,  0x00u, 0x00u, 11, k_sol9 },
};

/* --- Persistent field tiers (1x1 -> 2x1 -> 4x1 -> 4x4 -> 8x8) --- */
typedef struct {
    u32 w, h, decay_ticks, line_cap, cost;
} RefFieldDef;

static const RefFieldDef k_fields[REF_FIELD_TIERS] = {
    { 1, 1,  28,  6,   0 },
    { 2, 1,  36, 10,  35 },
    { 4, 1,  52, 14,  90 },
    { 4, 4, 110, 20, 240 },
    { 8, 8, 260, 28, 600 },
};

/* Ore unlock costs (index 0 = Plain is free) */
static const u32 k_ore_costs[ORE_COUNT] = {
    0u,    /* ORE_PLAIN    */
    60u,   /* ORE_TOUGH    */
    110u,  /* ORE_UNSTABLE */
    170u,  /* ORE_LINKED   */
    220u,  /* ORE_PARITY   */
    280u,  /* ORE_RICH     */
    140u,  /* ORE_DUD      */
};

/* Quest power rewards */
static const u32 k_quest_rewards[REF_QUESTS] = {
    15u, 30u, 50u, 60u, 90u, 100u, 120u, 140u, 200u, 400u
};

/* --- Unlock gating & shop --- */
u32 ref_tier_unlock_cost(u32 tier) {
    return tier < REF_TIERS ? k_tiers[tier].unlock_cost : 0u;
}

u32 ref_field_cost(u32 next_field_tier) {
    return next_field_tier < REF_FIELD_TIERS ? k_fields[next_field_tier].cost : 0u;
}

u32 ref_ore_cost(u32 ore_type) {
    return ore_type < ORE_COUNT ? k_ore_costs[ore_type] : 0u;
}

u32 ref_upgrade_cost(const RefreshState *s, u32 kind) {
    u32 cur = (kind == RUPG_SPEED) ? s->upg_speed : (kind == RUPG_FADE) ? s->upg_fade : s->upg_cap;
    if (cur >= 3u) return 0u;
    return 25u * (cur + 1u) * (cur + 1u); /* 25, 100, 225 */
}

u32 ref_op_unlocked(const RefreshState *s, u32 op, u32 rs1, i32 imm) {
    u32 t = s->farm_mode ? s->unlocked_tier
                         : (s->level > s->unlocked_tier ? s->level : s->unlocked_tier);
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
        if (rs1 == R_GP && imm == REF_OFF_ORE)     return t >= 5u;
        if (rs1 == R_GP && imm == REF_OFF_VAL)     return t >= 6u;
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
        if (imm == (i32)REF_LIB_BASE && s->drill_unlocked) return 1u;
        return t >= 9u;
    case ROP_JALR:
        return t >= 9u;
    default:
        return 0u;
    }
}

static void refresh_farm_params(RefreshState *s) {
    u32 ft = s->field_tier < REF_FIELD_TIERS ? s->field_tier : REF_FIELD_TIERS - 1u;
    const RefFieldDef *fd = &k_fields[ft];
    s->w = fd->w;
    s->h = fd->h;
    s->decay_ticks = fd->decay_ticks + (fd->decay_ticks * s->upg_fade) / 4u;
    s->line_cap = fd->line_cap + s->upg_cap * 4u;
    if (s->line_cap > REF_MAX_PROG) s->line_cap = REF_MAX_PROG;
    s->start_power = 24;
    s->power_div = 1u;
}

void ref_farm_populate_ores(RefreshState *s) {
    u32 n = s->w * s->h;
    u32 mask = s->ore_mask | 1u;
    /* Collect unlocked non-plain ores in deterministic order */
    u8 pool[ORE_COUNT];
    u32 pn = 0u;
    for (u32 o = 1u; o < ORE_COUNT; o++) {
        if ((mask >> o) & 1u) pool[pn++] = (u8)o;
    }
    for (u32 i = 0; i < REF_CELLS; i++) {
        s->ore[i] = ORE_PLAIN;
        s->ore_val[i] = 0u;
    }
    if (pn == 0u || n <= 1u) return;
    /* Place unlocked ores in a clean, readable repeating pattern; keep cell 0 Plain */
    static const u8 k_rich_vals[8] = { 0x35u, 0x5Bu, 0x77u, 0xBDu, 0x6Du, 0xE3u, 0x9Fu, 0x57u };
    for (u32 i = 1u; i < n; i++) {
        /* Guarantee every unlocked ore appears early, then interleave with Plain (~40% plain) */
        u8 ot = ORE_PLAIN;
        if (i <= pn) {
            ot = pool[i - 1u];
        } else if ((i % 3u) != 0u) {
            ot = pool[(i * 5u + (i / s->w) * 3u) % pn];
        }
        /* Avoid putting DUD directly adjacent to LINKED on small strips if possible */
        if (ot == ORE_DUD && (i % s->w) == 0u && s->w >= 4u) ot = ORE_PLAIN;
        s->ore[i] = ot;
        if (ot == ORE_RICH) s->ore_val[i] = k_rich_vals[i & 7u];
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

u32 ref_buy_field(RefreshState *s) {
    if (s->field_tier + 1u >= REF_FIELD_TIERS) return 0u;
    u32 next = s->field_tier + 1u;
    u32 cost = k_fields[next].cost;
    if (s->bank_power < cost) return 0u;
    u32 old_w = s->w, old_h = s->h;
    u16 old_ttl[REF_CELLS];
    u8  old_flash[REF_CELLS];
    u8  old_tough[REF_CELLS];
    for (u32 i = 0; i < REF_CELLS; i++) {
        old_ttl[i]   = s->ttl[i];
        old_flash[i] = s->flash[i];
        old_tough[i] = s->tough_hits[i];
        s->ttl[i] = 0u; s->flash[i] = 0u; s->tough_hits[i] = 0u;
    }
    s->bank_power -= cost;
    s->field_tier = next;
    refresh_farm_params(s);
    /* Preserve existing cell charge at (x, y) across expansion */
    for (u32 y = 0; y < old_h && y < s->h; y++) {
        for (u32 x = 0; x < old_w && x < s->w; x++) {
            u32 oi = y * old_w + x;
            u32 ni = y * s->w + x;
            s->ttl[ni]        = old_ttl[oi];
            s->flash[ni]      = old_flash[oi];
            s->tough_hits[ni] = old_tough[oi];
        }
    }
    ref_farm_populate_ores(s);
    return 1u;
}

u32 ref_buy_ore(RefreshState *s, u32 ore_type) {
    if (ore_type == 0u || ore_type >= ORE_COUNT) return 0u;
    if ((s->ore_mask >> ore_type) & 1u) return 0u;
    u32 cost = k_ore_costs[ore_type];
    if (s->bank_power < cost) return 0u;
    s->bank_power -= cost;
    s->ore_mask |= (1u << ore_type);
    if (s->farm_mode) ref_farm_populate_ores(s);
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
    if (s->farm_mode) refresh_farm_params(s);
    else              ref_reset_run(s);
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

u32 ref_cell_pulse(const RefreshState *s, u32 idx) {
    if (idx >= REF_CELLS) return 0u;
    u32 ttl = s->ttl[idx];
    u32 d = s->decay_ticks ? s->decay_ticks : 1u;
    if (!ttl || ttl * 5u > d) return 0u;
    u32 ph = s->ticks & 3u;
    return ph == 0u ? 80u : ph == 1u ? 180u : ph == 2u ? 255u : 150u;
}

/* --- Save / load versioned blob (v2, 12 words) --- */
void ref_save_blob(const RefreshState *s, u32 out[REF_SAVE_WORDS]) {
    out[0]  = REF_SAVE_VER;
    out[1]  = s->unlocked_tier;
    out[2]  = (s->cleared_mask & 0x3FFu) | (s->drill_unlocked ? (1u << 16) : 0u);
    out[3]  = s->bank_power;
    out[4]  = s->upg_speed;
    out[5]  = s->upg_fade;
    out[6]  = s->upg_cap;
    out[7]  = s->neon_mode;
    out[8]  = s->field_tier;
    out[9]  = s->ore_mask | 1u;
    out[10] = s->quest_mask;
    out[11] = s->best_rate_x10;
}

u32 ref_load_blob(RefreshState *s, const u32 in[REF_SAVE_WORDS]) {
    if (in[0] != REF_SAVE_VER) return 0u;
    s->unlocked_tier = in[1] < REF_TIERS ? in[1] : REF_TIERS - 1u;
    s->cleared_mask  = in[2] & ((1u << REF_TIERS) - 1u);
    s->drill_unlocked = (in[2] >> 16) & 1u;
    if (s->drill_unlocked && s->lib_len == 0u) {
        u32 n = i2c_sol_len(4u);
        RefInstr tmp[I2C_MAX_PROG];
        for (u32 i = 0; i < n; i++) tmp[i] = i2c_sol_instr(4u, i);
        ref_set_drill_lib(s, tmp, n);
    }
    s->bank_power    = in[3];
    s->upg_speed     = in[4] <= 3u ? in[4] : 3u;
    s->upg_fade      = in[5] <= 3u ? in[5] : 3u;
    s->upg_cap       = in[6] <= 3u ? in[6] : 3u;
    s->neon_mode     = in[7] ? 1u : 0u;
    s->field_tier    = in[8] < REF_FIELD_TIERS ? in[8] : REF_FIELD_TIERS - 1u;
    s->ore_mask      = (in[9] & ((1u << ORE_COUNT) - 1u)) | 1u;
    s->quest_mask    = in[10] & ((1u << REF_QUESTS) - 1u);
    s->best_rate_x10 = in[11];
    if (s->farm_mode) {
        refresh_farm_params(s);
        ref_farm_populate_ores(s);
    }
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

static u32 encode_at_pc(const RefInstr *in, u32 pc_bytes) {
    if (in->op == ROP_JAL && in->rd == R_RA && in->imm == (i16)REF_LIB_BASE) {
        RefInstr adj = *in;
        adj.imm = (i16)((i32)REF_LIB_BASE - (i32)pc_bytes);
        return ref_encode_word(&adj);
    }
    return ref_encode_word(in);
}

static void sync_words(RefreshState *s) {
    for (u32 i = 0; i < s->prog_len; i++) s->words[i] = encode_at_pc(&s->prog[i], i * 4u);
}

void ref_set_drill_lib(RefreshState *s, const RefInstr *prog, u32 len) {
    if (len > 48u) len = 48u;
    s->drill_unlocked = 1u;
    s->lib_len = len;
    for (u32 i = 0; i < len; i++) {
        s->lib_prog[i]  = prog[i];
        s->lib_words[i] = ref_encode_word(&prog[i]);
    }
}

void ref_init_fresh(RefreshState *s) {
    RefreshState z = { 0 };
    *s = z;
    s->ore_mask = 1u;
    ref_load_level(s, 0);
}

void ref_farm_apply_prog(RefreshState *s) {
    s->run_len = s->prog_len;
    for (u32 i = 0; i < s->prog_len; i++) {
        s->run_prog[i]  = s->prog[i];
        s->run_words[i] = s->words[i];
    }
    s->pc = 0u;
    for (u32 i = 0; i < 32u; i++) s->regs[i] = 0u;
    s->regs[R_GP] = REF_MMIO_BASE;
    if (s->power < s->start_power) s->power = s->start_power;
    s->drill_active = 0u;
    s->gpio_sda = 1u; s->gpio_scl = 1u; s->gpio_started = 0u; s->gpio_stopped = 0u;
    s->gpio_ack_phase = 0u; s->gpio_slave_ack = 0u; s->gpio_bit_cnt = 0u; s->gpio_shift = 0u; s->gpio_rx_len = 0u;
    s->status = RSTAT_READY;
}

void ref_farm_init(RefreshState *s) {
    s->farm_mode = 1u;
    s->ore_mask |= 1u;
    refresh_farm_params(s);
    s->power = s->start_power;
    s->net_last = 0;
    s->drone_x = 0u;
    s->drone_y = 0u;
    s->drone_dir = 1u;
    s->last_wrap = 0u;
    s->ticks = 0u;
    s->sustain_ticks = 0u;
    s->quest_sustain = 0u;
    s->last_quest_done = 0u;
    s->dud_hits = 0u;
    s->tough_lit = 0u;
    s->linked_paid = 0u;
    s->rate_x10 = 0u;
    s->rate_idx = 0u;
    for (u32 i = 0; i < 32u; i++) s->rate_ring[i] = 0;
    for (u32 i = 0; i < REF_CELLS; i++) {
        s->ttl[i] = 0u;
        s->flash[i] = 0u;
        s->tough_hits[i] = 0u;
    }
    ref_farm_populate_ores(s);
    if (s->prog_len == 0u) {
        s->prog[0].op = ROP_SW; s->prog[0].rd = 0; s->prog[0].rs1 = R_GP; s->prog[0].rs2 = R_X0; s->prog[0].imm = REF_OFF_MINE;
        s->prog_len = 1u;
        sync_words(s);
    }
    ref_farm_apply_prog(s);
}

void ref_reset_run(RefreshState *s) {
    if (s->farm_mode) {
        /* In farm mode, reset restarts the drone/PC & capacitor without wiping bank_power or unlocks */
        s->drone_x = 0u; s->drone_y = 0u; s->drone_dir = 1u; s->last_wrap = 0u;
        s->power = s->start_power;
        s->net_last = 0;
        s->quest_sustain = 0u;
        ref_farm_apply_prog(s);
        return;
    }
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
    for (u32 i = 0; i < REF_CELLS; i++) {
        s->ttl[i] = 0; s->flash[i] = 0; s->ore[i] = ORE_PLAIN;
        s->ore_val[i] = 0; s->tough_hits[i] = 0;
    }
    for (u32 i = 0; i < d->w; i++) {
        if ((d->prelit_row0 >> i) & 1u) s->ttl[i] = (u16)s->decay_ticks;
        if ((d->lowlit_row0 >> i) & 1u) s->ttl[i] = 8u;
    }
    sync_words(s);
}

void ref_load_level(RefreshState *s, u32 level) {
    if (level >= REF_TIERS) level = REF_TIERS - 1u;
    s->farm_mode = 0u;
    s->level = level;
    s->prog_len = 0;
    ref_reset_run(s);
}

void ref_prog_clear(RefreshState *s) {
    s->prog_len = 0;
    if (!s->farm_mode) ref_reset_run(s);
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
    s->words[idx] = encode_at_pc(&s->prog[idx], idx * 4u);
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
    s->farm_mode = 0u;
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

/* Check active persistent-field quests and award power on completion */
static void check_farm_quests(RefreshState *s, u32 alive_after, u32 dud_hit_this_tick) {
    /* Find lowest incomplete quest */
    u32 q = 0u;
    while (q < REF_QUESTS && ((s->quest_mask >> q) & 1u)) q++;
    if (q >= REF_QUESTS) return;

    u32 done = 0u;
    switch (q) {
    case 0u: /* Light 1 cell */
        done = (alive_after >= 1u);
        break;
    case 1u: /* Sustain +2.0/t for 20 ticks */
        if (s->rate_x10 >= 20u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 20u);
        break;
    case 2u: /* Keep 4 cells alive for 30 ticks */
        if (alive_after >= 4u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 30u);
        break;
    case 3u: /* Light a Tough ore cell (2 MINEs in a row) */
        done = (s->tough_lit >= 1u);
        break;
    case 4u: /* Reach +10.0/t power rate */
        done = (s->rate_x10 >= 100u);
        break;
    case 5u: { /* Keep an Unstable ore cell lit for 25 ticks */
        u32 has_u = 0u, n = s->w * s->h;
        for (u32 i = 0; i < n; i++) if (s->ore[i] == ORE_UNSTABLE && s->ttl[i] > 0u) { has_u = 1u; break; }
        if (has_u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 25u);
        break;
    }
    case 6u: /* Harvest Linked ore with both neighbours lit 20 times */
        done = (s->linked_paid >= 20u);
        break;
    case 7u: { /* Run 40 ticks on a field with Duds without hitting one */
        u32 has_dud = 0u, n = s->w * s->h;
        for (u32 i = 0; i < n; i++) if (s->ore[i] == ORE_DUD) { has_dud = 1u; break; }
        if (has_dud && !dud_hit_this_tick && alive_after >= 1u) s->quest_sustain++;
        else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 40u);
        break;
    }
    case 8u: /* Keep 16 cells alive for 80 ticks */
        if (alive_after >= 16u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 80u);
        break;
    case 9u: /* Reach +30.0/t power rate */
        done = (s->rate_x10 >= 300u);
        break;
    default:
        break;
    }
    if (done) {
        s->quest_mask |= (1u << q);
        s->quest_sustain = 0u;
        s->last_quest_done = q + 1u;
        s->bank_power += k_quest_rewards[q];
        li_trigger(&s->lockin, ref_row_mask(s, s->drone_y), s->run_len ? s->run_len : s->prog_len);
    }
}

/* Execute 1 real 32-bit RV32I instruction = 1 CPU tick */
u32 ref_step(RefreshState *s) {
    if (s->status == RSTAT_WON || s->status == RSTAT_POWER) return s->status;
    u32 exec_len = s->farm_mode ? s->run_len : s->prog_len;
    const u32 *exec_words = s->farm_mode ? s->run_words : s->words;
    u32 in_lib = (s->pc >= REF_LIB_BASE && ((s->pc - REF_LIB_BASE) >> 2) < s->lib_len);
    if ((s->pc & 3u) != 0u || (!in_lib && (s->pc >> 2) >= exec_len)) {
        s->status = RSTAT_HALT;
        return s->status;
    }

    s->last_wrap = 0u;
    s->last_quest_done = 0u;
    li_reset(&s->lockin);
    u32 w = in_lib ? s->lib_words[(s->pc - REF_LIB_BASE) >> 2] : exec_words[s->pc >> 2];
    u32 opcode = w & 0x7Fu;
    u32 rd     = (w >> 7)  & 0x1Fu;
    u32 funct3 = (w >> 12) & 0x7u;
    u32 rs1    = (w >> 15) & 0x1Fu;
    u32 rs2    = (w >> 20) & 0x1Fu;
    u32 funct7 = (w >> 25) & 0x7Fu;
    u32 next_pc = s->pc + 4u;
    u32 mined = 0u;
    u32 dud_hit = 0u;
    u32 rich_bonus = 0u;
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
        if (funct3 == 2u && addr >= REF_MMIO_BASE && addr <= REF_MMIO_BASE + REF_OFF_GPIO && (addr & 3u) == 0u) {
            u32 off = addr - REF_MMIO_BASE;
            if (off == REF_OFF_SENSE) {
                val = (s->ore[cell] == ORE_DUD) ? 0xFFFFFFFFu : ((s->ttl[cell] > 0u) ? 1u : 0u);
            } else if (off == REF_OFF_TICKS)   val = (u32)s->ttl[cell];
            else if (off == REF_OFF_POSX)      val = s->drone_x;
            else if (off == REF_OFF_ROWMASK)   val = ref_row_mask(s, s->drone_y);
            else if (off == REF_OFF_ORE)       val = (u32)s->ore[cell];
            else if (off == REF_OFF_VAL)       val = (u32)s->ore_val[cell];
            else if (off == REF_OFF_GPIO) {
                I2cBus b = { s->gpio_sda, s->gpio_scl, s->gpio_started, s->gpio_stopped, s->gpio_ack_phase, s->gpio_slave_ack, s->gpio_bit_cnt, s->gpio_shift, {0}, s->gpio_rx_len, 0, 0 };
                for (u32 bi = 0; bi < 8u; bi++) b.rx_bytes[bi] = s->gpio_rx[bi];
                val = i2c_bus_read(&b);
            }
        }
        s->regs[rd] = val;
        break;
    }
    case 0x23u: { /* SW (MMIO write) */
        u32 imm_u = ((w >> 7) & 0x1Fu) | (((w >> 25) & 0x7Fu) << 5);
        i32 imm = sext(imm_u, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val  = s->regs[rs2];
        if (funct3 == 2u && addr >= REF_MMIO_BASE && addr <= REF_MMIO_BASE + REF_OFF_GPIO && (addr & 3u) == 0u) {
            u32 off = addr - REF_MMIO_BASE;
            if (off == REF_OFF_MOVE) {
                /* Moving off an unlit Tough cell resets partial hit count */
                if (s->ore[cell] == ORE_TOUGH && s->ttl[cell] == 0u) s->tough_hits[cell] = 0u;
                u32 dir = val & 3u;
                u32 ox = s->drone_x, oy = s->drone_y;
                u32 wm = s->w - 1u, hm = s->h - 1u; /* w, h are powers of 2 (1, 2, 4, 8) */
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
                mined = 1u;
                u8 ot = s->ore[cell];
                if (ot == ORE_DUD) {
                    dud_hit = 1u;
                    s->dud_hits++;
                    s->ttl[cell] = 0u;
                    s->flash[cell] = 3u;
                } else if (ot == ORE_TOUGH) {
                    s->flash[cell] = 4u;
                    if (s->ttl[cell] > 0u) {
                        s->ttl[cell] = (u16)(s->decay_ticks + 1u);
                    } else {
                        s->tough_hits[cell]++;
                        if (s->tough_hits[cell] >= 2u) {
                            s->tough_hits[cell] = 0u;
                            s->ttl[cell] = (u16)(s->decay_ticks + 1u);
                            s->tough_lit++;
                        }
                    }
                } else if (ot == ORE_PARITY) {
                    s->flash[cell] = 4u;
                    if (s->ttl[cell] > 0u) s->ttl[cell] = 0u;
                    else                   s->ttl[cell] = (u16)(s->decay_ticks + 1u);
                } else if (ot == ORE_RICH) {
                    u32 was_dead = (s->ttl[cell] == 0u);
                    s->ttl[cell] = (u16)(s->decay_ticks + 1u);
                    s->flash[cell] = 4u;
                    if (was_dead) {
                        rich_bonus = ref_popcount8(s->ore_val[cell]);
                        /* Rotate vein value for next harvest */
                        u8 nv = (u8)((s->ore_val[cell] * 5u + 13u) & 0xFFu);
                        s->ore_val[cell] = nv ? nv : 0x5Au;
                    }
                } else {
                    /* ORE_PLAIN, ORE_UNSTABLE, ORE_LINKED */
                    s->ttl[cell] = (u16)(s->decay_ticks + 1u);
                    s->flash[cell] = 4u;
                }
                if (s->drill_active && s->w * s->h > 1u) {
                    u32 wm = s->w - 1u, hm = s->h - 1u;
                    u32 nx = s->drone_x, ny = s->drone_y;
                    if (s->drone_dir == 0u)      ny = (ny + hm) & hm;
                    else if (s->drone_dir == 1u) nx = (nx + 1u) & wm;
                    else if (s->drone_dir == 2u) ny = (ny + 1u) & hm;
                    else                         nx = (nx + wm) & wm;
                    u32 nc = ny * s->w + nx;
                    if (nc != cell && s->ore[nc] != ORE_DUD && s->ore[nc] != ORE_PARITY) {
                        s->ttl[nc] = (u16)(s->decay_ticks + 1u);
                        s->flash[nc] = 4u;
                    }
                    rich_bonus += 1u;
                }
                if (!s->farm_mode) s->bank_power += 2u;
            } else if (off == REF_OFF_TICKS) {
                s->drone_dir ^= 2u;
            } else if (off == REF_OFF_GPIO) {
                I2cBus b = { s->gpio_sda, s->gpio_scl, s->gpio_started, s->gpio_stopped, s->gpio_ack_phase, s->gpio_slave_ack, s->gpio_bit_cnt, s->gpio_shift, {0}, s->gpio_rx_len, 0, 0 };
                for (u32 bi = 0; bi < 8u; bi++) b.rx_bytes[bi] = s->gpio_rx[bi];
                i2c_bus_write(&b, val);
                s->gpio_sda = b.sda; s->gpio_scl = b.scl; s->gpio_started = b.started; s->gpio_stopped = b.stopped;
                s->gpio_ack_phase = b.ack_phase; s->gpio_slave_ack = b.slave_ack; s->gpio_bit_cnt = b.bit_cnt;
                s->gpio_shift = b.shift_reg; s->gpio_rx_len = b.rx_len;
                for (u32 bi = 0; bi < 8u; bi++) s->gpio_rx[bi] = b.rx_bytes[bi];
                if (b.tx_ok) s->drill_active = 1u;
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
    u32 total = s->w * s->h;
    i32 delta = 0;
    if (s->farm_mode) {
        i32 gen = 0;
        for (u32 i = 0; i < total; i++) {
            if (s->ttl[i] == 0u) continue;
            u8 ot = s->ore[i];
            if (ot == ORE_PLAIN)         gen += 1;
            else if (ot == ORE_TOUGH)    gen += 2;
            else if (ot == ORE_UNSTABLE) gen += 3;
            else if (ot == ORE_PARITY)   gen += 2;
            else if (ot == ORE_RICH)     gen += 2;
            else if (ot == ORE_LINKED) {
                if (s->w >= 2u) {
                    u32 y = i / s->w, x = i % s->w;
                    u32 lx = (x + s->w - 1u) & (s->w - 1u);
                    u32 rx = (x + 1u) & (s->w - 1u);
                    if (s->ttl[y * s->w + lx] > 0u && s->ttl[y * s->w + rx] > 0u) {
                        gen += 3;
                        s->linked_paid++;
                    }
                } else {
                    gen += 1;
                }
            }
        }
        i32 cost = (mined ? 1 : 0) + (dud_hit ? 4 : 0);
        delta = gen + (i32)rich_bonus - cost;
        s->net_last = delta;
        s->power += delta;
        if (delta > 0) s->bank_power += (u32)delta;
        s->ticks++;

        /* Rolling 32-tick power rate * 10 */
        s->rate_ring[s->rate_idx & 31u] = (i16)(delta > 0 ? delta : 0);
        s->rate_idx++;
        u32 win = s->ticks < 32u ? s->ticks : 32u;
        i32 sum = 0;
        for (u32 i = 0; i < win; i++) sum += s->rate_ring[i];
        s->rate_x10 = win ? (u32)((sum * 10) / (i32)win) : 0u;
        if (s->rate_x10 > s->best_rate_x10) s->best_rate_x10 = s->rate_x10;
    } else {
        u32 alive = ref_alive_count(s);
        u32 pdiv = s->power_div ? s->power_div : 1u;
        i32 gen  = (i32)(alive / pdiv);
        i32 cost = 1 + (mined ? 2 : 0) + (dud_hit ? 4 : 0);
        delta = gen + (i32)rich_bonus - cost;
        s->net_last = delta;
        s->power += delta;
        s->ticks++;
    }

    /* Per-tick decay (Unstable fades 3x faster!) */
    for (u32 i = 0; i < total; i++) {
        if (s->ttl[i] > 0u) {
            u16 dec = (s->ore[i] == ORE_UNSTABLE) ? 3u : 1u;
            s->ttl[i] = (s->ttl[i] > dec) ? (u16)(s->ttl[i] - dec) : 0u;
        }
        if (s->flash[i] > 0u) s->flash[i]--;
    }

    if (s->power <= 0) {
        s->power = 0;
        s->status = RSTAT_POWER;
        return s->status;
    }

    u32 alive_after = ref_alive_count(s);
    if (s->farm_mode) {
        check_farm_quests(s, alive_after, dud_hit);
        u32 next_in_lib = (s->pc >= REF_LIB_BASE && ((s->pc - REF_LIB_BASE) >> 2) < s->lib_len);
        if ((s->pc & 3u) != 0u || (!next_in_lib && (s->pc >> 2) >= exec_len)) {
            s->status = RSTAT_HALT;
        }
        return s->status;
    }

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

    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= exec_len) {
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
    if (off == REF_OFF_ORE)     return "ORE";
    if (off == REF_OFF_VAL)     return "VAL";
    if (off == REF_OFF_GPIO)    return "GPIO";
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
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_BASE) { buf_s(&b, "jal ra, drill_init"); break; }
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

u32 ref_fmt_one(char *out, u32 cap, const RefInstr *in, u32 with_real) { return fmt_instr(out, cap, in, with_real); }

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
        if (in->rs1 == R_GP && in->imm == REF_OFF_MINE)      buf_s(&b, "Press MINE: refresh the ore cell under the drone.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_MOVE) { buf_s(&b, "Write "); buf_s(&b, rs2); buf_s(&b, " to MOVE: step 1 square (wraps at edges)."); }
        else buf_s(&b, "Write to robot panel.");
        break;
    case ROP_LW:
        if (in->rs1 == R_GP && in->imm == REF_OFF_SENSE)        buf_s(&b, "Read SENSE: 1 if lit, 0 if dark, -1 if Dud.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_ROWMASK) buf_s(&b, "Read ROWMASK: all lit cells in this row as a bitmask.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_TICKS)   buf_s(&b, "Read TICKS: remaining charge ticks on this cell.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_ORE)     buf_s(&b, "Read ORE: ore type 0..6 (0=Plain, 1=Tough, 6=Dud).");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_VAL)     buf_s(&b, "Read VAL: 8-bit vein value on Rich ore.");
        else buf_s(&b, "Read robot sensor.");
        break;
    case ROP_ANDI: buf_s(&b, "Mask bits with andi to test a single bit."); break;
    case ROP_SRLI: buf_s(&b, "Shift right (srli) to inspect the next bit."); break;
    case ROP_ADDI: buf_s(&b, "Step counter "); buf_s(&b, rs1); buf_s(&b, " by "); buf_i(&b, in->imm); break;
    case ROP_BNE:  buf_s(&b, in->imm < 0 ? "Loop back while registers differ." : "Branch forward when registers differ."); break;
    case ROP_BEQ:  buf_s(&b, "Branch when registers are equal."); break;
    case ROP_BLT:  buf_s(&b, "Branch when first register < second."); break;
    case ROP_BGE:  buf_s(&b, "Branch when first register >= second."); break;
    case ROP_JAL:  buf_s(&b, "Call subroutine (saves return PC in ra)."); break;
    case ROP_JALR: buf_s(&b, "Return from subroutine (jump back to ra)."); break;
    case ROP_J:    buf_s(&b, "Jump unconditionally — repeat your loop."); break;
    default:       buf_s(&b, "Execute RV32I instruction."); break;
    }
    return b.n;
}

/* --- WASM Exports (standalone web/refresh.wasm) --- */
#ifdef __wasm__
RF_EXPORT u32 text_ptr(void) { return (u32)(uintptr_t)g_rf_text; }
#endif

RF_EXPORT void rf_init_fresh(void)    { ref_init_fresh(&g_rf); }
RF_EXPORT void rf_farm_init(void)     { ref_farm_init(&g_rf); }
RF_EXPORT void rf_farm_apply(void)    { ref_farm_apply_prog(&g_rf); }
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
RF_EXPORT u32 rf_field_tier(void)      { return g_rf.field_tier; }
RF_EXPORT u32 rf_field_cost(void)      { return g_rf.field_tier + 1u < REF_FIELD_TIERS ? ref_field_cost(g_rf.field_tier + 1u) : 0u; }
RF_EXPORT u32 rf_buy_field(void)       { return ref_buy_field(&g_rf); }
RF_EXPORT u32 rf_ore_mask(void)        { return g_rf.ore_mask; }
RF_EXPORT u32 rf_ore_cost(u32 o)       { return ref_ore_cost(o); }
RF_EXPORT u32 rf_buy_ore(u32 o)        { return ref_buy_ore(&g_rf, o); }
RF_EXPORT u32 rf_quest_mask(void)      { return g_rf.quest_mask; }
RF_EXPORT u32 rf_quest_sustain(void)   { return g_rf.quest_sustain; }
RF_EXPORT u32 rf_last_quest_done(void) { return g_rf.last_quest_done; }
RF_EXPORT u32 rf_rate_x10(void)        { return g_rf.rate_x10; }
RF_EXPORT u32 rf_best_rate_x10(void)   { return g_rf.best_rate_x10; }
RF_EXPORT u32 rf_farm_mode(void)       { return g_rf.farm_mode; }
RF_EXPORT u32 rf_upg_level(u32 kind)   { return kind == 0 ? g_rf.upg_speed : kind == 1 ? g_rf.upg_fade : g_rf.upg_cap; }
RF_EXPORT u32 rf_upg_cost(u32 kind)    { return ref_upgrade_cost(&g_rf, kind); }
RF_EXPORT u32 rf_buy_upg(u32 kind)     { return ref_buy_upgrade(&g_rf, kind); }
RF_EXPORT u32 rf_neon_get(void)        { return g_rf.neon_mode; }
RF_EXPORT void rf_neon_set(u32 v)      { g_rf.neon_mode = v ? 1u : 0u; }

RF_EXPORT u32 rf_save_words_count(void){ return REF_SAVE_WORDS; }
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
RF_EXPORT u32 rf_run_len(void)      { return g_rf.run_len; }
RF_EXPORT u32 rf_cell_ttl(u32 idx)  { return idx < REF_CELLS ? g_rf.ttl[idx] : 0u; }
RF_EXPORT u32 rf_cell_ore(u32 idx)  { return idx < REF_CELLS ? g_rf.ore[idx] : 0u; }
RF_EXPORT u32 rf_cell_val(u32 idx)  { return idx < REF_CELLS ? g_rf.ore_val[idx] : 0u; }
RF_EXPORT u32 rf_cell_hits(u32 idx) { return idx < REF_CELLS ? g_rf.tough_hits[idx] : 0u; }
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

/* I2C Drill Library status exports (Issue #48) */
RF_EXPORT u32 rf_drill_unlocked(void) { return g_rf.drill_unlocked; }
RF_EXPORT u32 rf_drill_active(void)   { return g_rf.drill_active; }
RF_EXPORT u32 rf_lib_len(void)        { return g_rf.lib_len; }
RF_EXPORT u32 rf_fmt_lib(u32 idx) {
    if (idx >= g_rf.lib_len) return 0u;
    return fmt_instr(g_rf_text, sizeof g_rf_text, &g_rf.lib_prog[idx], 0u);
}
