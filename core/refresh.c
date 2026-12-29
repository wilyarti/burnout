/* BURNOUT: Refresh — Persistent DRAM refresh control-loop mining game (Issues #30, #33, #36, #45, #48+).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single static RefreshState, zero heap allocation, real 32-bit RV32I VM.
 * Persistent 2-bank DRAM field (up to 128 cells), 7 ore types, 4-branch microcontroller skill tree,
 * real I2C/SPI/UART Library ROM drivers, scratchpad RAM, dynamic surge events, Core 1 drone,
 * per-line execution heat & 16-tick sandbox dry-run. */
#include "refresh.h"
#include "modules.h"
#include "ref_lib.h"
#include "econ_costs.h"
#include "i2c.h"

#ifdef __wasm__
#define RF_EXPORT __attribute__((visibility("default")))
#else
#define RF_EXPORT
#endif

static RefreshState g_rf;
static RefreshState g_rf_dry;
static char g_rf_text[256];
static u32 g_rf_blob[REF_SAVE_WORDS];
static u32 g_dry_rate_x10, g_dry_wasted, g_dry_halted;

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

static u32 bank_base(const RefreshState *s) {
    return (s->farm_mode && s->bank_unlocked && s->active_bank) ? REF_CELLS : 0u;
}

static u32 splitmix32(u32 x) {
    x += 0x9E3779B9u;
    x = (x ^ (x >> 16)) * 0x85EBCA6Bu;
    x = (x ^ (x >> 13)) * 0xC2B2AE35u;
    return x ^ (x >> 16);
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
    case ROP_CTZ:
        return (0x30u << 25) | (1u << 20) | (rs1 << 15) | (1u << 12) | (rd << 7) | 0x13u; /* Zbb ctz */
    default:
        return 0x00000013u;
    }
}

/* --- Real 32-bit AArch64 (ARM64) instruction encoder --- */
static u32 arm64_reg(u32 rv) {
    if (rv == 0u)  return 31u; /* xzr */
    if (rv == 1u)  return 30u; /* lr / x30 */
    if (rv == 2u)  return 31u; /* sp */
    if (rv == 3u)  return 28u; /* x28 = MMIO base */
    if (rv == 5u)  return 0u;  /* x0 */
    if (rv == 6u)  return 1u;  /* x1 */
    if (rv == 7u)  return 2u;  /* x2 */
    if (rv == 28u) return 3u;  /* x3 */
    if (rv == 10u) return 4u;  /* x4 */
    return rv & 31u;
}

static const char *arm64_reg_name(u32 rv) {
    if (rv == 0u)  return "xzr";
    if (rv == 1u)  return "x30";
    if (rv == 2u)  return "sp";
    if (rv == 3u)  return "x28";
    if (rv == 5u)  return "x0";
    if (rv == 6u)  return "x1";
    if (rv == 7u)  return "x2";
    if (rv == 28u) return "x3";
    if (rv == 10u) return "x4";
    return "x5";
}

u32 ref_encode_arm64_word(const RefInstr *in) {
    u32 rd  = arm64_reg(in->rd);
    u32 rn  = arm64_reg(in->rs1);
    u32 rm  = arm64_reg(in->rs2);
    i32 imm = (i32)in->imm;
    switch (in->op) {
    case ROP_LI: {
        u32 uimm = (u32)(imm < 0 ? ~imm : imm) & 0xFFFFu;
        return (imm < 0 ? 0x92800000u : 0xD2800000u) | (uimm << 5) | rd; /* MOVN / MOVZ */
    }
    case ROP_ADDI: {
        u32 uimm = (u32)(imm < 0 ? -imm : imm) & 0xFFFu;
        return (imm < 0 ? 0xF1000000u : 0x91000000u) | (uimm << 10) | (rn << 5) | rd; /* SUBS / ADD imm */
    }
    case ROP_ADD:  return 0x8B000000u | (rm << 16) | (rn << 5) | rd;
    case ROP_SUB:  return 0xCB000000u | (rm << 16) | (rn << 5) | rd;
    case ROP_OR:   return 0xAA000000u | (rm << 16) | (rn << 5) | rd; /* ORR */
    case ROP_XOR:  return 0xCA000000u | (rm << 16) | (rn << 5) | rd; /* EOR */
    case ROP_ANDI: return 0x92400000u | (((u32)imm & 0x3Fu) << 10) | (rn << 5) | rd; /* AND imm */
    case ROP_SLLI: return 0xD3400000u | (((u32)(-imm & 63)) << 16) | (rn << 5) | rd; /* LSL */
    case ROP_SRLI: return 0xD340FC00u | (((u32)imm & 63u) << 16) | (rn << 5) | rd;   /* LSR */
    case ROP_LW: {
        u32 off = ((u32)imm >> 2) & 0xFFFu;
        return 0xB9400000u | (off << 10) | (rn << 5) | rd; /* LDR Wt, [Xn, #imm] */
    }
    case ROP_SW: {
        u32 off = ((u32)imm >> 2) & 0xFFFu;
        return 0xB9000000u | (off << 10) | (rn << 5) | rm; /* STR Wt, [Xn, #imm] */
    }
    case ROP_BEQ:  return 0xB4000000u | ((((u32)(imm >> 2)) & 0x7FFFFu) << 5) | rn; /* CBZ */
    case ROP_BNE:  return 0xB5000000u | ((((u32)(imm >> 2)) & 0x7FFFFu) << 5) | rn; /* CBNZ */
    case ROP_BLT:  return 0x5400000Bu | ((((u32)(imm >> 2)) & 0x7FFFFu) << 5);      /* B.LT */
    case ROP_BGE:  return 0x5400000Au | ((((u32)(imm >> 2)) & 0x7FFFFu) << 5);      /* B.GE */
    case ROP_J:    return 0x14000000u | (((u32)(imm >> 2)) & 0x03FFFFFFu);          /* B */
    case ROP_JAL:  return 0x94000000u | (((u32)(imm >> 2)) & 0x03FFFFFFu);          /* BL */
    case ROP_JALR: return 0xD65F03C0u;                                               /* RET */
    case ROP_ARM_POST_MINE: return 0xB800479Fu | (((u32)imm & 3u) << 12);           /* STR WZR, [X28], #4 (post-idx) */
    case ROP_ARM_STP_MINE:  return 0xA9000780u;                                      /* STP X0, X1, [X28, #MINE] */
    case ROP_ARM_NEON_ROW:  return 0x4C007380u;                                      /* ST1 {V0.4S}, [X28] */
    case ROP_ARM_NEON_MASK: return 0x4C007780u | (rn << 16);                         /* ST1M {V0.4S}, Xn (predicated) */
    case ROP_CTZ:           return 0xDAC01800u | (rn << 5) | rd;                     /* CTZ Xd, Xn */
    default:       return 0xD503201Fu;                                               /* NOP */
    }
}

/* --- 12-Tier CPU ISA unlock tree definitions & reference solutions --- */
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
#define R_SP 2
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
    {  4,4,  96, 16,  16,   32,    0, 11,  4,   90, 420,  0x00u, 0x00u, 11, k_sol9 }, /* Tier 10: Scratchpad RAM */
    {  4,4,  96, 16,  16,   32,    0, 11,  4,   90, 540,  0x00u, 0x00u, 11, k_sol9 }, /* Tier 11: Hardware IRQ */
};

/* --- Persistent field tiers (1x1 -> 2x1 -> 4x1 -> 4x2 -> 4x4 -> 8x4 -> 8x8) --- */
typedef struct {
    u32 w, h, decay_ticks, line_cap, cost;
} RefFieldDef;

static const RefFieldDef k_fields[REF_FIELD_TIERS] = {
    {  1,  1,  26,  6,     0 }, /*  0:    1-bit (1 cell)     */
    {  2,  1,  34, 10,    50 }, /*  1:    2-bit (2 cells)    */
    {  4,  1,  48, 14,   140 }, /*  2:    4-bit (4 cells)    */
    {  4,  2,  64, 16,   260 }, /*  3:    8-bit (8 cells)    */
    {  4,  4,  84, 20,   420 }, /*  4:   16-bit (16 cells)   */
    {  8,  4, 128, 24,   840 }, /*  5:   32-bit (32 cells)   */
    {  8,  8, 175, 28,  1400 }, /*  6:   64-bit (64 cells)   */
    { 16,  8,  400, 32,  2400 }, /*  7:  128-bit (128 cells)  */
    { 16, 16,  600, 36,  4000 }, /*  8:  256-bit (256 cells)  */
    { 32, 16, 2600, 40,  6800 }, /*  9:  512-bit (512 cells)  */
    { 32, 32, 8000, 44, 11000 }, /* 10: 1024-bit (1024 cells) */
};

/* Ore unlock costs (index 0 = Plain is free) */
static const u32 k_ore_costs[ORE_COUNT] = {
    0u,    /* ORE_PLAIN    */
    90u,   /* ORE_TOUGH    */
    180u,  /* ORE_UNSTABLE */
    300u,  /* ORE_LINKED   */
    420u,  /* ORE_PARITY   */
    560u,  /* ORE_RICH     */
    240u,  /* ORE_DUD      */
};

/* ARM64 8-tier Skill Tree costs */
static const u32 k_arm64_costs[REF_ARM64_TIERS] = {
    0u, 240u, 380u, 560u, 820u, 1150u, 1550u, 2100u
};

/* Quest power rewards */
static const u32 k_quest_rewards[REF_QUESTS] = {
    15u, 30u, 50u, 60u, 90u, 100u, 120u, 140u, 200u, 400u
};

/* --- Unlock gating & 4-branch shop --- */
u32 ref_tier_unlock_cost(u32 tier) {
    return tier < REF_TIERS ? k_tiers[tier].unlock_cost : 0u;
}

u32 ref_arm64_tier_cost(u32 tier) {
    return tier < REF_ARM64_TIERS ? k_arm64_costs[tier] : 0u;
}

u32 ref_field_cost(u32 next_field_tier) {
    return next_field_tier < REF_FIELD_TIERS ? k_fields[next_field_tier].cost : 0u;
}

u32 ref_ore_cost(u32 ore_type) {
    return ore_type < ORE_COUNT ? k_ore_costs[ore_type] : 0u;
}

u32 ref_upgrade_cost(const RefreshState *s, u32 kind) {
    if (kind == RUPG_GYRO) {
        static const u32 k[3] = { 450u, 1200u, 2800u };
        return s->upg_gyro < 3u ? k[s->upg_gyro] : 0u;
    }
    if (kind == RUPG_LIDAR) {
        static const u32 k[3] = { 850u, 2000u, 4500u };
        return s->upg_lidar < 3u ? k[s->upg_lidar] : 0u;
    }
    if (kind == RUPG_COOLER) {
        static const u32 k[3] = { 650u, 1600u, 3600u };
        return s->upg_cooler < 3u ? k[s->upg_cooler] : 0u;
    }
    u32 cur = (kind == RUPG_SPEED) ? s->upg_speed : (kind == RUPG_FADE) ? s->upg_fade : s->upg_cap;
    static const u32 kc[5] = { 60u, 220u, 520u, 1400u, 3500u };
    return cur < 5u ? kc[cur] : 0u;
}

u32 ref_op_unlocked(const RefreshState *s, u32 op, u32 rs1, i32 imm) {
    if (s->farm_mode && s->arch_mode == RARCH_ARM64 && s->arm64_unlocked) {
        u32 at = s->arm64_tier;
        switch (op) {
        case ROP_LI:
        case ROP_J: return 1u;
        case ROP_SW:
            if (rs1 == R_GP && (imm == REF_OFF_MINE || imm == REF_OFF_MOVE)) return 1u;
            if (rs1 == R_GP && imm == REF_OFF_BANK)   return s->bank_unlocked ? 1u : 0u;
            if (rs1 == R_GP && imm == REF_OFF_MOVED)  return (s->upg_gyro > 0u || s->field_tier >= 6u) ? 1u : 0u;
            if (rs1 == R_GP && imm == REF_OFF_SCAN)   return (s->upg_lidar > 0u || s->field_tier >= 6u) ? 1u : 0u;
            if (rs1 == R_GP && imm == REF_OFF_STRESS) return (s->upg_cooler > 0u || s->field_tier >= 8u) ? 1u : 0u;
            if (rs1 == R_GP && (imm == REF_OFF_RECON || imm == REF_OFF_WALLS)) return s->spi_unlocked ? 1u : 0u;
            if (rs1 != R_GP) return (at >= 7u || s->spi_unlocked) ? 1u : 0u;
            return at >= 2u;
        case ROP_ADDI: case ROP_ADD: case ROP_SUB: case ROP_BEQ: case ROP_BNE:
            return at >= 1u;
        case ROP_LW:
            if (rs1 == R_GP && imm == REF_OFF_ROWMASK) return at >= 3u;
            if (rs1 == R_GP && imm == REF_OFF_BANK)   return s->bank_unlocked ? 1u : 0u;
            if (rs1 == R_GP && imm == REF_OFF_MOVED)  return (s->upg_gyro > 0u || s->field_tier >= 6u) ? 1u : 0u;
            if (rs1 == R_GP && imm == REF_OFF_SCAN)   return (s->upg_lidar > 0u || s->field_tier >= 6u) ? 1u : 0u;
            if (rs1 == R_GP && imm == REF_OFF_STRESS) return (s->upg_cooler > 0u || s->field_tier >= 8u) ? 1u : 0u;
            if (rs1 == R_GP && (imm == REF_OFF_RECON || imm == REF_OFF_WALLS)) return s->spi_unlocked ? 1u : 0u;
            if (rs1 != R_GP) return (at >= 7u || s->spi_unlocked) ? 1u : 0u;
            return at >= 2u;
        case ROP_BLT: case ROP_BGE: return at >= 2u;
        case ROP_ANDI: case ROP_SLLI: case ROP_SRLI: case ROP_OR: case ROP_XOR: case ROP_CTZ:
            return at >= 3u;
        case ROP_ARM_POST_MINE: return at >= 4u;
        case ROP_ARM_STP_MINE:  return at >= 5u;
        case ROP_ARM_NEON_ROW:  return at >= 6u;
        case ROP_ARM_NEON_MASK: return (at >= 6u || (s->spi_unlocked && s->field_tier >= 8u)) ? 1u : 0u;
        case ROP_JAL:
            if (imm == (i32)REF_LIB_BASE && s->drill_unlocked) return 1u;
            if (imm == (i32)REF_LIB_SPI  && s->spi_unlocked)   return 1u;
            if (imm == (i32)REF_LIB_UART && s->uart_unlocked)  return 1u;
            if (imm == (i32)REF_LIB_GYRO && s->upg_gyro > 0u)  return 1u;
            return at >= 7u;
        case ROP_JALR: return at >= 7u;
        default: return 0u;
        }
    }
    if (op >= ROP_ARM_POST_MINE && op != ROP_CTZ) return 0u;
    u32 t = s->farm_mode ? s->unlocked_tier
                         : (s->level > s->unlocked_tier ? s->level : s->unlocked_tier);
    /* Expanding board to 2x1 (two bits) or larger unlocks MOVE, li, and j */
    if (s->farm_mode && s->field_tier >= 1u && t < 2u) t = 2u;
    switch (op) {
    case ROP_SW:
        if (rs1 == R_GP && imm == REF_OFF_MINE) return 1u;
        if (rs1 == R_GP && imm == REF_OFF_MOVE) return t >= 1u;
        if (rs1 == R_GP && imm == REF_OFF_BANK) return s->bank_unlocked ? 1u : 0u;
        if (rs1 == R_GP && imm == REF_OFF_SPI)  return (s->spi_unlocked || t >= 6u) ? 1u : 0u;
        if (rs1 == R_GP && imm == REF_OFF_UART) return (s->uart_unlocked || t >= 6u) ? 1u : 0u;
        if (rs1 != R_GP) return t >= 10u; /* Scratchpad RAM */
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
        if (rs1 == R_GP && imm == REF_OFF_BANK)    return s->bank_unlocked ? 1u : 0u;
        if (rs1 == R_GP && imm == REF_OFF_MOVED)   return (s->upg_gyro > 0u || s->field_tier >= 6u) ? 1u : 0u;
        if (rs1 == R_GP && imm == REF_OFF_SCAN)    return (s->upg_lidar > 0u || s->field_tier >= 6u) ? 1u : 0u;
        if (rs1 == R_GP && imm == REF_OFF_STRESS)  return (s->upg_cooler > 0u || s->field_tier >= 8u) ? 1u : 0u;
        if (rs1 == R_GP && (imm == REF_OFF_RECON || imm == REF_OFF_WALLS)) return s->spi_unlocked ? 1u : 0u;
        if (rs1 == R_GP && imm == REF_OFF_SPI)     return (s->spi_unlocked || t >= 6u) ? 1u : 0u;
        if (rs1 == R_GP && imm == REF_OFF_UART)    return (s->uart_unlocked || t >= 6u) ? 1u : 0u;
        if (rs1 != R_GP) return (t >= 10u || s->spi_unlocked) ? 1u : 0u; /* Scratchpad RAM / Recon Matrix */
        return t >= 5u;
    case ROP_BEQ:
        return t >= 5u;
    case ROP_ANDI:
    case ROP_SLLI:
    case ROP_SRLI:
    case ROP_OR:
    case ROP_XOR:
    case ROP_CTZ:
        return t >= 6u;
    case ROP_BLT:
    case ROP_BGE:
        return t >= 8u;
    case ROP_JAL:
        if (imm == (i32)REF_LIB_BASE && s->drill_unlocked) return 1u;
        if (imm == (i32)REF_LIB_SPI  && s->spi_unlocked)   return 1u;
        if (imm == (i32)REF_LIB_UART && s->uart_unlocked)  return 1u;
        if (imm == (i32)REF_LIB_GYRO && s->upg_gyro > 0u)  return 1u;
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
    (void)fd->line_cap;
    s->line_cap = REF_MAX_PROG; /* Full 64-line sandbox buffer: allow unrolled sweeps on 4x2 / 4x4 / 8x8 */
    s->start_power = 24;
    s->power_div = 1u;
}

static u32 ref_target_glitches(u32 field_tier) {
    if (field_tier < 6u)  return 0u;
    if (field_tier == 6u) return 3u;
    if (field_tier == 7u) return 5u;
    if (field_tier == 8u) return 10u;
    if (field_tier == 9u) return 18u;
    return 32u;
}

static void ref_populate_glitches(RefreshState *s) {
    for (u32 i = 0u; i < REF_TOTAL_CELLS; i++) s->glitch[i] = 0u;
    if (!s->farm_mode || s->field_tier < 6u || s->w < 4u || s->h < 4u) return;
    u32 want = ref_target_glitches(s->field_tier);
    u32 total = s->w * s->h;
    u32 wm = s->w - 1u, hm = s->h - 1u;
    for (u32 bank = 0u; bank < REF_BANKS; bank++) {
        u32 base = bank * REF_CELLS;
        u32 placed = 0u;
        u32 seed = splitmix32((s->seed_nonce + 1u) * 0x9E3779B9u ^ (bank * 0x27D4EB2Du) ^ (s->field_tier * 0x85EBCA6Bu));
        for (u32 tries = 0u; tries < total * 4u && placed < want; tries++) {
            seed = splitmix32(seed + tries + 1u);
            u32 idx = seed % total;
            u32 gx = idx % s->w, gy = idx / s->w;
            if (idx == 0u || (gx == s->drone_x && gy == s->drone_y)) continue;
            if (gx == 0u) continue; /* Keep col-0 bus corridor clear for bitboard row alignment */
            if (s->glitch[base + idx]) continue;
            /* 8-neighbor (Moore) spacing guarantee -> every wall has open 3x3 ring so S-E-E-N / E-S-W detours never deadlock */
            u32 adj = 0u;
            for (u32 dy = 0u; dy < 3u && !adj; dy++) {
                u32 ny = (gy + hm + dy) & hm;
                for (u32 dx = 0u; dx < 3u; dx++) {
                    u32 nx = (gx + wm + dx) & wm;
                    if (s->glitch[base + ny * s->w + nx]) { adj = 1u; break; }
                }
            }
            if (adj) continue;
            s->glitch[base + idx] = 1u;
            s->ttl[base + idx] = 0u;
            placed++;
        }
    }
}

void ref_farm_populate_ores(RefreshState *s) {
    u32 n = s->w * s->h;
    u32 mask = s->ore_mask | 1u;
    u8 pool[ORE_COUNT];
    u32 pn = 0u;
    for (u32 o = 1u; o < ORE_COUNT; o++) {
        if ((mask >> o) & 1u) pool[pn++] = (u8)o;
    }
    for (u32 i = 0; i < REF_TOTAL_CELLS; i++) {
        s->ore[i] = ORE_PLAIN;
        s->ore_val[i] = 0u;
    }
    if (pn > 0u && n > 1u) {
        static const u8 k_rich_vals[8] = { 0x35u, 0x5Bu, 0x77u, 0xBDu, 0x6Du, 0xE3u, 0x9Fu, 0x57u };
        for (u32 bank = 0u; bank < REF_BANKS; bank++) {
            u32 base = bank * REF_CELLS;
            u32 bank_salt = splitmix32(((s->seed_nonce + 1u) * 0x9E3779B9u) ^ (bank * 0x27D4EB2Du) ^ (s->w * 37u + s->h * 13u));
            for (u32 i = 1u; i < n; i++) {
                u32 h = splitmix32(bank_salt ^ (i * 0x45D9F3Bu));
                u8 ot = ORE_PLAIN;
                if ((h & 7u) >= 3u) {
                    ot = pool[(h >> 3) % pn];
                }
                if (ot == ORE_DUD && (i % s->w) == 0u && s->w >= 4u) ot = ORE_PLAIN;
                s->ore[base + i] = ot;
                if (ot == ORE_RICH) s->ore_val[base + i] = k_rich_vals[(h >> 11) & 7u];
            }
        }
    }
    ref_populate_glitches(s);
}

/* --- Hovering Recon Drone State Machine & Run-Locked Rescramble --- */
u32 ref_recon_start(RefreshState *s) {
    if (!s || !s->spi_unlocked || s->w == 0u || s->h == 0u) return 0u;
    u32 total = s->w * s->h;
    s->recon.phase = 1u;
    s->recon.x = 0u;
    s->recon.y = 0u;
    s->recon.scanned = 0u;
    s->recon.total = total;
    s->recon.locked = 1u;
    s->recon.seed = s->seed_nonce;
    for (u32 i = 0u; i < REF_CELLS; i++) s->recon.grid[i] = 0xFFu;
    for (u32 i = 0u; i < 96u && i < REF_RAM_WORDS; i++) s->ram[i] = 0u;
    return 1u;
}

u32 ref_recon_step(RefreshState *s, u32 cells_per_tick) {
    if (!s || s->recon.phase != 1u) return s ? s->recon.phase : 0u;
    if (cells_per_tick == 0u) cells_per_tick = 1u;
    u32 base = bank_base(s);
    u32 total = s->recon.total;
    if (total == 0u || total > REF_CELLS) { s->recon.phase = 2u; return 2u; }
    for (u32 k = 0u; k < cells_per_tick && s->recon.scanned < total; k++) {
        u32 idx = s->recon.scanned;
        u32 cx = idx % s->w;
        u32 cy = idx / s->w;
        u32 ci = base + idx;
        s->recon.x = cx;
        s->recon.y = cy;
        if (s->glitch[ci]) {
            s->recon.grid[idx] = 0x80u;
            if (cy < 32u) s->ram[32u + cy] |= (1u << cx);
        } else {
            u8 ot = s->ore[ci];
            s->recon.grid[idx] = ot;
            if (ot != ORE_DUD && cy < 32u) s->ram[cy] |= (1u << cx);
            if (ot == ORE_TOUGH && cy < 32u) s->ram[64u + cy] |= (1u << cx);
        }
        s->recon.scanned++;
    }
    if (s->recon.scanned >= total) {
        s->recon.phase = 2u;
    }
    return s->recon.phase;
}

void ref_rescramble(RefreshState *s) {
    if (!s || !s->farm_mode) return;
    s->seed_nonce++;
    s->cycle_clear_pending = 0u;
    s->cycle_clear_flash = 0u;
    for (u32 i = 0u; i < REF_TOTAL_CELLS; i++) {
        s->ttl[i] = 0u;
        s->flash[i] = 0u;
        s->tough_hits[i] = 0u;
    }
    s->recon.phase = 0u;
    s->recon.x = 0u;
    s->recon.y = 0u;
    s->recon.scanned = 0u;
    s->recon.total = s->w * s->h;
    s->recon.locked = 0u;
    s->recon.seed = s->seed_nonce;
    for (u32 i = 0u; i < REF_CELLS; i++) s->recon.grid[i] = 0xFFu;
    for (u32 i = 0u; i < 96u && i < REF_RAM_WORDS; i++) s->ram[i] = 0u;
    ref_farm_populate_ores(s);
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

/* Rules v2 (Issue #86): Drone tiers and field tiers NEVER gate Memory Tree progression.
 * Kept as flavour-only sandbox APIs; gates always pass. */
i32 ref_tier_req_region(u32 next_tier) {
    (void)next_tier;
    return -1;
}

u32 ref_tier_gate_met(u32 next_tier, u32 repaired_mask) {
    (void)next_tier;
    (void)repaired_mask;
    return 1u;
}

u32 ref_unlock_next_gated(RefreshState *s, u32 repaired_mask) {
    (void)repaired_mask;
    if (!s || s->unlocked_tier + 1u >= REF_TIERS) return 0u;
    return ref_unlock_next(s);
}

u32 ref_field_req_regions(u32 next_field_tier) {
    (void)next_field_tier;
    return 0u;
}

u32 ref_field_gate_met(u32 next_field_tier, u32 repaired_mask) {
    (void)next_field_tier;
    (void)repaired_mask;
    return 1u;
}

u32 ref_buy_field_gated(RefreshState *s, u32 repaired_mask) {
    (void)repaired_mask;
    if (!s || s->field_tier + 1u >= REF_FIELD_TIERS) return 0u;
    return ref_buy_field(s);
}

u32 ref_buy_arm64(RefreshState *s) {
    if (s->arm64_unlocked) return 0u;
    if (s->bank_power < 1800u) return 0u;
    s->bank_power -= 1800u;
    s->arm64_unlocked = 1u;
    s->arch_mode = RARCH_ARM64;
    s->arm64_tier = 0u;
    return 1u;
}

u32 ref_unlock_arm64_next(RefreshState *s) {
    if (!s->arm64_unlocked || s->arm64_tier + 1u >= REF_ARM64_TIERS) return 0u;
    u32 next = s->arm64_tier + 1u;
    u32 cost = k_arm64_costs[next];
    if (s->bank_power < cost) return 0u;
    s->bank_power -= cost;
    s->arm64_tier = next;
    return 1u;
}

u32 ref_set_arch(RefreshState *s, u32 arch) {
    if (arch == RARCH_ARM64 && !s->arm64_unlocked) return 0u;
    s->arch_mode = arch ? RARCH_ARM64 : RARCH_RV32I;
    return 1u;
}

u32 ref_buy_field(RefreshState *s) {
    if (s->field_tier + 1u >= REF_FIELD_TIERS) return 0u;
    u32 next = s->field_tier + 1u;
    u32 cost = k_fields[next].cost;
    if (s->bank_power < cost) return 0u;
    u32 old_w = s->w, old_h = s->h;
    u16 old_ttl[REF_TOTAL_CELLS];
    u8  old_flash[REF_TOTAL_CELLS];
    u8  old_tough[REF_TOTAL_CELLS];
    for (u32 i = 0; i < REF_TOTAL_CELLS; i++) {
        old_ttl[i]   = s->ttl[i];
        old_flash[i] = s->flash[i];
        old_tough[i] = s->tough_hits[i];
        s->ttl[i] = 0u; s->flash[i] = 0u; s->tough_hits[i] = 0u;
    }
    s->bank_power -= cost;
    s->field_tier = next;
    refresh_farm_params(s);
    for (u32 bank = 0u; bank < REF_BANKS; bank++) {
        u32 base = bank * REF_CELLS;
        for (u32 y = 0; y < old_h && y < s->h; y++) {
            for (u32 x = 0; x < old_w && x < s->w; x++) {
                u32 oi = base + y * old_w + x;
                u32 ni = base + y * s->w + x;
                s->ttl[ni]        = old_ttl[oi];
                s->flash[ni]      = old_flash[oi];
                s->tough_hits[ni] = old_tough[oi];
            }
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
    if (kind == RUPG_SPEED)       s->upg_speed++;
    else if (kind == RUPG_FADE)   s->upg_fade++;
    else if (kind == RUPG_CAP)    s->upg_cap++;
    else if (kind == RUPG_GYRO)   s->upg_gyro++;
    else if (kind == RUPG_LIDAR)  s->upg_lidar++;
    else if (kind == RUPG_COOLER) s->upg_cooler++;
    if (s->farm_mode) refresh_farm_params(s);
    else              ref_reset_run(s);
    return 1u;
}

u32 ref_buy_bank(RefreshState *s) {
    if (s->bank_unlocked) return 0u;
    if (s->bank_power < 2800u) return 0u;
    s->bank_power -= 2800u;
    s->bank_unlocked = 1u;
    if (s->farm_mode) ref_farm_populate_ores(s);
    return 1u;
}

u32 ref_buy_core1(RefreshState *s) {
    if (s->core1_unlocked) return 0u;
    if (s->bank_power < 1400u) return 0u;
    s->bank_power -= 1400u;
    s->core1_unlocked = 1u;
    s->core1_mode = 0u;
    s->c1_x = s->w > 1u ? s->w - 1u : 0u;
    s->c1_y = s->h > 1u ? s->h - 1u : 0u;
    s->c1_dir = 3u;
    s->c1_cd = 0u;
    return 1u;
}

u32 ref_buy_reroll(RefreshState *s) {
    if (s->bank_power < 50u) return 0u;
    s->bank_power -= 50u;
    s->seed_nonce++;
    if (s->farm_mode) ref_farm_populate_ores(s);
    return 1u;
}

/* --- Tick-driven bloom/fade (computed in C from ttl / decay_ticks) --- */
u32 ref_cell_bloom_alpha(const RefreshState *s, u32 idx) {
    if (idx >= REF_CELLS) return 0u;
    u32 ci = bank_base(s) + idx;
    u32 ttl = s->ttl[ci];
    if (!ttl) return 0u;
    u32 d = s->decay_ticks ? s->decay_ticks : 1u;
    u32 base = (ttl * 210u) / d;
    if (base > 210u) base = 210u;
    u32 flash_boost = s->flash[ci] ? (u32)s->flash[ci] * 18u : 0u;
    u32 out = base + flash_boost;
    return out > 255u ? 255u : out;
}

u32 ref_cell_bloom_radius(const RefreshState *s, u32 idx) {
    if (idx >= REF_CELLS) return 0u;
    u32 ci = bank_base(s) + idx;
    u32 ttl = s->ttl[ci];
    if (!ttl) return 0u;
    u32 d = s->decay_ticks ? s->decay_ticks : 1u;
    u32 r = 70u + (ttl * 155u) / d;
    if (s->flash[ci]) r += (u32)s->flash[ci] * 12u;
    return r > 255u ? 255u : r;
}

u32 ref_cell_pulse(const RefreshState *s, u32 idx) {
    if (idx >= REF_CELLS) return 0u;
    u32 ci = bank_base(s) + idx;
    u32 ttl = s->ttl[ci];
    u32 d = s->decay_ticks ? s->decay_ticks : 1u;
    if (!ttl || ttl * 5u > d) return 0u;
    u32 ph = s->ticks & 3u;
    return ph == 0u ? 80u : ph == 1u ? 180u : ph == 2u ? 255u : 150u;
}

/* --- Save / load versioned blob (v2, 12 words) --- */
void ref_save_blob(const RefreshState *s, u32 out[REF_SAVE_WORDS]) {
    u32 flags = (s->cleared_mask & 0xFFFu)
              | (s->drill_unlocked ? (1u << 16) : 0u)
              | (s->spi_unlocked   ? (1u << 17) : 0u)
              | (s->uart_unlocked  ? (1u << 18) : 0u)
              | (s->bank_unlocked  ? (1u << 19) : 0u)
              | (s->core1_unlocked ? (1u << 20) : 0u)
              | (s->core1_mode     ? (1u << 21) : 0u)
              | (s->arm64_unlocked ? (1u << 22) : 0u)
              | (s->arch_mode      ? (1u << 23) : 0u)
              | ((s->arm64_tier & 0xFu) << 24);
    out[0]  = REF_SAVE_VER;
    out[1]  = s->unlocked_tier;
    out[2]  = flags;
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
    s->unlocked_tier  = in[1] < REF_TIERS ? in[1] : REF_TIERS - 1u;
    s->cleared_mask   = in[2] & ((1u << REF_TIERS) - 1u);
    s->drill_unlocked = (in[2] >> 16) & 1u;
    s->spi_unlocked   = (in[2] >> 17) & 1u;
    s->uart_unlocked  = (in[2] >> 18) & 1u;
    s->bank_unlocked  = (in[2] >> 19) & 1u;
    s->core1_unlocked = (in[2] >> 20) & 1u;
    s->core1_mode     = (in[2] >> 21) & 1u;
    s->arm64_unlocked = (in[2] >> 22) & 1u;
    s->arch_mode      = (s->arm64_unlocked && ((in[2] >> 23) & 1u)) ? RARCH_ARM64 : RARCH_RV32I;
    s->arm64_tier     = ((in[2] >> 24) & 0xFu);
    if (s->arm64_tier >= REF_ARM64_TIERS) s->arm64_tier = REF_ARM64_TIERS - 1u;
    if (s->drill_unlocked && s->lib_len == 0u) {
        u32 n = i2c_sol_len(4u);
        RefInstr tmp[I2C_MAX_PROG];
        for (u32 i = 0; i < n; i++) tmp[i] = i2c_sol_instr(4u, i);
        ref_set_drill_lib(s, tmp, n);
    }
    if (s->spi_unlocked && s->spi_lib_len == 0u) {
        u32 n = i2c_sol_len(5u);
        RefInstr tmp[24];
        if (n > 24u) n = 24u;
        for (u32 i = 0; i < n; i++) tmp[i] = i2c_sol_instr(5u, i);
        ref_set_spi_lib(s, tmp, n);
    }
    if (s->uart_unlocked && s->uart_lib_len == 0u) {
        u32 n = i2c_sol_len(6u);
        RefInstr tmp[24];
        if (n > 24u) n = 24u;
        for (u32 i = 0; i < n; i++) tmp[i] = i2c_sol_instr(6u, i);
        ref_set_uart_lib(s, tmp, n);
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
    if (in->op == ROP_JAL && in->rd == R_RA) {
        if (in->imm == (i16)REF_LIB_BASE || in->imm == (i16)REF_LIB_SPI || in->imm == (i16)REF_LIB_UART || in->imm == (i16)REF_LIB_GYRO) {
            RefInstr adj = *in;
            adj.imm = (i16)((i32)in->imm - (i32)pc_bytes);
            return ref_encode_word(&adj);
        }
    }
    return ref_encode_word(in);
}

static void sync_words(RefreshState *s) {
    for (u32 i = 0; i < s->prog_len; i++) s->words[i] = encode_at_pc(&s->prog[i], i * 4u);
}

void ref_set_drill_lib(RefreshState *s, const RefInstr *prog, u32 len) {
    if (len > REF_LIB_MAX) len = REF_LIB_MAX;
    s->drill_unlocked = 1u;
    s->lib_len = len;
    for (u32 i = 0; i < len; i++) {
        s->lib_prog[i]  = prog[i];
        s->lib_words[i] = ref_encode_word(&prog[i]);
    }
}

void ref_set_spi_lib(RefreshState *s, const RefInstr *prog, u32 len) {
    if (len > 24u) len = 24u;
    s->spi_unlocked = 1u;
    s->spi_lib_len = len;
    for (u32 i = 0; i < len; i++) {
        s->spi_lib_prog[i]  = prog[i];
        s->spi_lib_words[i] = ref_encode_word(&prog[i]);
    }
}

void ref_set_uart_lib(RefreshState *s, const RefInstr *prog, u32 len) {
    if (len > 24u) len = 24u;
    s->uart_unlocked = 1u;
    s->uart_lib_len = len;
    for (u32 i = 0; i < len; i++) {
        s->uart_lib_prog[i]  = prog[i];
        s->uart_lib_words[i] = ref_encode_word(&prog[i]);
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
    for (u32 i = 0; i < REF_MAX_PROG; i++) s->line_hits[i] = 0u;
    s->pc = 0u;
    for (u32 i = 0; i < 32u; i++) s->regs[i] = 0u;
    s->regs[R_GP] = REF_MMIO_BASE;
    s->regs[R_SP] = REF_RAM_BASE + REF_RAM_WORDS * 4u;
    if (!s->recon.locked) {
        for (u32 i = 0; i < REF_RAM_WORDS; i++) s->ram[i] = 0u;
    }
    if (s->power < s->start_power) s->power = s->start_power;
    s->drill_active = 0u;
    s->spi_boost_ticks = 0u;
    s->beacon_ticks = 0u;
    s->gpio_sda = 1u; s->gpio_scl = 1u; s->gpio_started = 0u; s->gpio_stopped = 0u;
    s->gpio_ack_phase = 0u; s->gpio_slave_ack = 0u; s->gpio_bit_cnt = 0u; s->gpio_shift = 0u; s->gpio_rx_len = 0u;
    s->spi_cs = 1u; s->spi_sclk = 0u; s->spi_bits = 0u; s->spi_tx = 0u; s->spi_rx = 0u;
    s->uart_tx = 1u; s->uart_bits = 0u; s->uart_shift = 0u; s->uart_active = 0u;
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
    s->active_bank = 0u;
    s->ticks = 0u;
    s->sustain_ticks = 0u;
    s->quest_sustain = 0u;
    s->last_quest_done = 0u;
    s->dud_hits = 0u;
    s->tough_lit = 0u;
    s->linked_paid = 0u;
    s->cycle_num = 1u;
    s->cycle_ticks = 0u;
    s->cycle_duds = 0u;
    s->cycle_wasted = 0u;
    s->cycle_bonus = 0u;
    s->last_cycle_payout = 0u;
    s->last_cycle_eff = 0u;
    s->last_cycle_ticks = 0u;
    s->cycle_clear_flash = 0u;
    s->cycle_clear_pending = 0u;
    s->total_mines = 0u;
    s->wasted_mines = 0u;
    s->rich_harvests = 0u;
    s->ev_cell = 0u; s->ev_kind = 0u; s->ev_val = 0;
    s->mus_head = s->mus_tail = s->mus_count = s->mus_dropped = s->mus_loop_count = 0u;
    s->event_kind = REV_NONE; s->event_ticks = 0u; s->event_row = 0u; s->event_cd = 90u;
    s->irq_flash = 0u;
    s->c1_x = s->w > 1u ? s->w - 1u : 0u;
    s->c1_y = s->h > 1u ? s->h - 1u : 0u;
    s->c1_dir = 3u;
    s->c1_cd = 0u;
    s->rate_x10 = 0u;
    s->rate_idx = 0u;
    for (u32 i = 0; i < 32u; i++) s->rate_ring[i] = 0;
    for (u32 i = 0; i < REF_TOTAL_CELLS; i++) {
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
        s->drone_x = 0u; s->drone_y = 0u; s->drone_dir = 1u; s->last_wrap = 0u;
        s->active_bank = 0u;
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
    s->active_bank = 0;
    s->ticks       = 0;
    s->sustain_ticks = 0;
    s->status      = RSTAT_READY;
    s->pc          = 0;
    for (u32 i = 0; i < 32; i++) s->regs[i] = 0;
    s->regs[R_GP] = REF_MMIO_BASE;
    s->regs[R_SP] = REF_RAM_BASE + REF_RAM_WORDS * 4u;
    for (u32 i = 0; i < REF_RAM_WORDS; i++) s->ram[i] = 0u;
    for (u32 i = 0; i < REF_MAX_PROG; i++) s->line_hits[i] = 0u;
    s->spi_cs = 1u; s->uart_tx = 1u;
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

u32 ref_prog_move(RefreshState *s, u32 idx, i32 delta) {
    if (idx >= s->prog_len || delta == 0) return 0u;
    i32 dst = (i32)idx + delta;
    if (dst < 0 || (u32)dst >= s->prog_len) return 0u;
    RefInstr tmp = s->prog[idx];
    s->prog[idx] = s->prog[(u32)dst];
    s->prog[(u32)dst] = tmp;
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
    u32 n = s->w * s->h, c = 0u;
    u32 banks = (s->farm_mode && s->bank_unlocked) ? REF_BANKS : 1u;
    for (u32 b = 0u; b < banks; b++) {
        u32 base = b * REF_CELLS;
        for (u32 i = 0; i < n; i++) if (s->ttl[base + i] > 0u) c++;
    }
    return c;
}

u32 ref_row_mask(const RefreshState *s, u32 y) {
    if (y >= s->h) return 0u;
    u32 base = bank_base(s);
    u32 mask = 0u;
    for (u32 x = 0; x < s->w; x++) {
        if (s->ttl[base + y * s->w + x] > 0u) mask |= (1u << x);
    }
    return mask;
}

static u8 row_ore_mask(const RefreshState *s, u32 y) {
    if (y >= s->h) return 0u;
    u32 base = bank_base(s);
    u8 mask = 0u;
    for (u32 x = 0; x < s->w && x < 8u; x++) {
        u8 ot = s->ore[base + y * s->w + x];
        if (ot != ORE_DUD) mask |= (u8)(1u << x);
    }
    return mask;
}

static u32 pc_in_lib(const RefreshState *s, u32 pc) {
    if (pc >= REF_LIB_BASE && pc < REF_LIB_SPI  && ((pc - REF_LIB_BASE) >> 2) < s->lib_len) return 1u;
    if (pc >= REF_LIB_SPI  && pc < REF_LIB_UART && ((pc - REF_LIB_SPI)  >> 2) < s->spi_lib_len) return 2u;
    if (pc >= REF_LIB_UART && ((pc - REF_LIB_UART) >> 2) < s->uart_lib_len) return 3u;
    return 0u;
}

/* Autonomous Core 1 Co-Processor Drone step (runs every 2 ticks in farm mode) */
static u32 step_core1(RefreshState *s) {
    if (!s->farm_mode || !s->core1_unlocked) return 0u;
    if (s->c1_cd > 0u) { s->c1_cd--; return 0u; }
    s->c1_cd = 2u;
    u32 base = bank_base(s);
    u32 n = s->w * s->h;
    if (n == 0u) return 0u;
    if (s->c1_x >= s->w) s->c1_x = s->w - 1u;
    if (s->c1_y >= s->h) s->c1_y = s->h - 1u;

    u32 cur_local = s->c1_y * s->w + s->c1_x;
    u32 cur = base + cur_local;
    u8 ot = s->ore[cur];

    if (s->core1_mode == 0u) {
        /* Hunter: mine if current cell is a good target, else step toward best target */
        u32 should_mine = (ot != ORE_DUD && ot != ORE_PARITY &&
                           (s->ttl[cur] == 0u || (ot == ORE_UNSTABLE && s->ttl[cur] * 3u < s->decay_ticks)));
        if (should_mine) {
            s->ttl[cur] = (u16)(s->decay_ticks + 1u);
            s->flash[cur] = 4u;
            s->total_mines++;
            u32 bonus = (ot == ORE_RICH) ? ref_popcount8(s->ore_val[cur]) : 0u;
            if (ot == ORE_RICH) {
                s->rich_harvests++;
                u8 nv = (u8)((s->ore_val[cur] * 5u + 13u) & 0xFFu);
                s->ore_val[cur] = nv ? nv : 0x5Au;
            }
            if (s->ev_kind == 0u) { s->ev_cell = cur_local; s->ev_kind = 5u; s->ev_val = (i32)(2u + bonus); }
            return 2u + bonus;
        }
        /* Pick best target cell */
        u32 best_score = 0u, tx = s->c1_x, ty = s->c1_y;
        for (u32 i = 0; i < n; i++) {
            u32 ci = base + i;
            u8 cot = s->ore[ci];
            if (cot == ORE_DUD || cot == ORE_PARITY) continue;
            u32 sc = 0u;
            if (cot == ORE_UNSTABLE && s->ttl[ci] * 3u < s->decay_ticks) sc = 50u;
            else if (cot == ORE_RICH && s->ttl[ci] == 0u) sc = 45u;
            else if (s->ttl[ci] == 0u) sc = 30u;
            else if (s->ttl[ci] * 4u < s->decay_ticks) sc = 15u;
            if (sc > best_score) { best_score = sc; tx = i % s->w; ty = i / s->w; }
        }
        if (tx != s->c1_x) {
            if (tx > s->c1_x) { s->c1_x++; s->c1_dir = 1u; }
            else              { s->c1_x--; s->c1_dir = 3u; }
        } else if (ty != s->c1_y) {
            if (ty > s->c1_y) { s->c1_y++; s->c1_dir = 2u; }
            else              { s->c1_y--; s->c1_dir = 0u; }
        }
    } else {
        /* Sweeper: mine non-dud/non-parity if unlit or low, then advance east->south */
        if (ot != ORE_DUD && ot != ORE_PARITY && s->ttl[cur] * 2u < s->decay_ticks) {
            s->ttl[cur] = (u16)(s->decay_ticks + 1u);
            s->flash[cur] = 4u;
            s->total_mines++;
            if (s->ev_kind == 0u) { s->ev_cell = cur_local; s->ev_kind = 5u; s->ev_val = 2; }
            return 2u;
        }
        s->c1_x = (s->c1_x + 1u) & (s->w - 1u);
        s->c1_dir = 1u;
        if (s->c1_x == 0u) { s->c1_y = (s->c1_y + 1u) & (s->h - 1u); s->c1_dir = 2u; }
    }
    return 0u;
}

/* Check active persistent-field quests and award power on completion */
static void check_farm_quests(RefreshState *s, u32 alive_after, u32 dud_hit_this_tick) {
    u32 q = 0u;
    while (q < REF_QUESTS && ((s->quest_mask >> q) & 1u)) q++;
    if (q >= REF_QUESTS) return;

    u32 done = 0u;
    u32 base = bank_base(s);
    switch (q) {
    case 0u:
        done = (alive_after >= 1u);
        break;
    case 1u:
        if (s->rate_x10 >= 20u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 20u);
        break;
    case 2u:
        if (alive_after >= 4u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 30u);
        break;
    case 3u:
        done = (s->tough_lit >= 1u);
        break;
    case 4u:
        done = (s->rate_x10 >= 100u);
        break;
    case 5u: {
        u32 has_u = 0u, n = s->w * s->h;
        for (u32 i = 0; i < n; i++) if (s->ore[base + i] == ORE_UNSTABLE && s->ttl[base + i] > 0u) { has_u = 1u; break; }
        if (has_u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 25u);
        break;
    }
    case 6u:
        done = (s->linked_paid >= 20u);
        break;
    case 7u: {
        u32 has_dud = 0u, n = s->w * s->h;
        for (u32 i = 0; i < n; i++) if (s->ore[base + i] == ORE_DUD) { has_dud = 1u; break; }
        if (has_dud && !dud_hit_this_tick && alive_after >= 1u) s->quest_sustain++;
        else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 40u);
        break;
    }
    case 8u:
        if (alive_after >= 16u) s->quest_sustain++; else s->quest_sustain = 0u;
        done = (s->quest_sustain >= 80u);
        break;
    case 9u:
        done = (s->rate_x10 >= 300u);
        break;
    default:
        break;
    }
    if (done) {
        s->quest_mask |= (1u << q);
        s->quest_sustain = 0u;
        s->last_quest_done = q + 1u;
        /* Rules v2 (Issue #86): drone farm quests are flavour only (no Byte income) */
        (void)k_quest_rewards[q];
        li_trigger(&s->lockin, ref_row_mask(s, s->drone_y), s->run_len ? s->run_len : s->prog_len);
    }
}

/* Execute 1 real 32-bit RV32I instruction = 1 CPU tick */
/* Issue #53: Fixed-size 64-entry ring buffer for CPU-clock procedural music */
static void mus_push(RefreshState *s, u8 kind, u8 arg) {
    if (s->mus_count >= REF_MUS_CAP) {
        /* Overwrite oldest entry so ring never overflows or stalls */
        s->mus_tail = (s->mus_tail + 1u) & (REF_MUS_CAP - 1u);
        s->mus_count = REF_MUS_CAP - 1u;
        s->mus_dropped++;
    }
    RefMusEv *e = &s->mus_ring[s->mus_head];
    e->tick = s->ticks;
    e->kind = kind;
    e->arg  = arg;
    e->pad  = 0u;
    s->mus_head = (s->mus_head + 1u) & (REF_MUS_CAP - 1u);
    s->mus_count++;
}

u32 ref_mus_pop(RefreshState *s, RefMusEv *out) {
    if (s->mus_count == 0u) return 0u;
    if (out) *out = s->mus_ring[s->mus_tail];
    s->mus_tail = (s->mus_tail + 1u) & (REF_MUS_CAP - 1u);
    s->mus_count--;
    return 1u;
}

u32 ref_mus_health_pct(const RefreshState *s) {
    u32 cells = s->w * s->h;
    if (cells == 0u || s->decay_ticks == 0u) return 50u;
    u32 base = s->active_bank * 64u;
    u32 sum = 0u;
    for (u32 i = 0; i < cells; ++i) {
        u32 t = s->ttl[base + i];
        if (t > s->decay_ticks) t = s->decay_ticks;
        sum += t;
    }
    u32 pct = (sum * 100u) / (cells * s->decay_ticks);
    return pct > 100u ? 100u : pct;
}

u32 ref_scan_mask(const RefreshState *s) {
    if (!s || !s->w || !s->h) return 0u;
    u32 base = (s->farm_mode && s->bank_unlocked) ? (s->active_bank * REF_CELLS) : 0u;
    u32 wm = s->w - 1u, hm = s->h - 1u;
    u32 ox = s->drone_x, oy = s->drone_y;
    u32 m = 0u;
    if (s->glitch[base + ((oy + hm) & hm) * s->w + ox]) m |= 1u; /* N */
    if (s->glitch[base + oy * s->w + ((ox + 1u) & wm)]) m |= 2u; /* E */
    if (s->glitch[base + ((oy + 1u) & hm) * s->w + ox]) m |= 4u; /* S */
    if (s->glitch[base + oy * s->w + ((ox + wm) & wm)]) m |= 8u; /* W */
    return m;
}

void ref_relax(RefreshState *s, u32 amount) {
    if (!s) return;
    if (amount >= s->stress) s->stress = 0u;
    else s->stress -= amount;
    s->stress_acc = 0u;
}

static void ref_maybe_spawn_glitches(RefreshState *s) {
    if (!s->farm_mode || s->w < 4u || s->h < 4u) return;
    if (s->field_tier >= 6u) {
        /* Stage 6+ uses deterministic non-adjacent Glitch walls; locked during active runs */
        return;
    }
    if (s->bank_power < 500u || s->unlocked_tier < 5u || (s->upg_gyro == 0u && s->upg_lidar == 0u)) {
        u32 base = (s->bank_unlocked ? s->active_bank : 0u) * REF_CELLS;
        u32 total = s->w * s->h;
        for (u32 i = 0u; i < total; i++) s->glitch[base + i] = 0u;
        return;
    }
    if (s->glitch_cd > 0u) { s->glitch_cd--; return; }
    s->glitch_cd = 36u;
    u32 want = 1u;
    if (s->bank_power >= 1200u) want = 2u;
    if (s->bank_power >= 3000u) want = 4u;
    if (s->bank_power >= 7000u) want = 6u;
    if (s->upg_lidar >= 2u && want > 1u) want--;
    if (s->upg_lidar >= 3u && want > 1u) want--;

    u32 base = (s->bank_unlocked ? s->active_bank : 0u) * REF_CELLS;
    u32 total = s->w * s->h;
    u32 cur = 0u;
    for (u32 i = 0u; i < total; i++) if (s->glitch[base + i]) cur++;

    /* Periodically shift one old glitch so the maze stays dynamic */
    if (cur >= want && cur > 0u) {
        u32 pick = (s->ticks * 17u + s->seed_nonce) % total;
        for (u32 k = 0u; k < total; k++) {
            u32 idx = (pick + k) % total;
            if (s->glitch[base + idx]) { s->glitch[base + idx] = 0u; cur--; break; }
        }
    }
    if (cur < want) {
        u32 seed = (s->ticks * 2654435761u) ^ (s->bank_power * 1013904223u) ^ s->seed_nonce;
        for (u32 tries = 0u; tries < total; tries++) {
            u32 idx = (seed + tries * 7u) % total;
            u32 gx = idx % s->w, gy = idx / s->w;
            if (idx == 0u || (gx == s->drone_x && gy == s->drone_y)) continue;
            if (s->glitch[base + idx]) continue;
            s->glitch[base + idx] = 1u;
            /* Ensure drone never gets boxed in (at least 2 clear neighbors) */
            u32 sm = ref_scan_mask(s);
            u32 blocked = ((sm & 1u) != 0u) + ((sm & 2u) != 0u) + ((sm & 4u) != 0u) + ((sm & 8u) != 0u);
            if (blocked >= 3u) { s->glitch[base + idx] = 0u; continue; }
            s->ttl[base + idx] = 0u;
            break;
        }
    }
}

u32 ref_step(RefreshState *s) {
    if (s->status == RSTAT_WON || s->status == RSTAT_POWER) return s->status;
    u32 exec_len = s->farm_mode ? s->run_len : s->prog_len;
    const u32 *exec_words = s->farm_mode ? s->run_words : s->words;
    u32 lib_kind = pc_in_lib(s, s->pc);
    if ((s->pc & 3u) != 0u || (!lib_kind && (s->pc >> 2) >= exec_len)) {
        s->status = RSTAT_HALT;
        return s->status;
    }

    s->last_wrap = 0u;
    s->last_quest_done = 0u;
    s->ev_cell = 0u; s->ev_kind = 0u; s->ev_val = 0;

    /* Advance hovering Recon Drone state machine in parallel when scanning */
    if (s->farm_mode && s->recon.phase == 1u) {
        u32 rate = s->w >= 16u ? s->w : 8u;
        ref_recon_step(s, rate);
    }

    /* Stage 8+ Thermal Throttling: stress >= 80 stalls odd ticks to half speed */
    if (s->farm_mode && s->field_tier >= 8u && s->stress >= 80u && (s->ticks & 1u) == 1u) {
        s->ticks++;
        s->cycle_ticks++;
        if ((s->ticks & 7u) == 1u && s->stress > 0u) s->stress--;
        return s->status;
    }
    mus_push(s, RMUS_TICK, (u8)(s->ticks & 3u));
    li_reset(&s->lockin);

    u32 w = 0u;
    if (lib_kind == 1u)      w = s->lib_words[(s->pc - REF_LIB_BASE) >> 2];
    else if (lib_kind == 2u) w = s->spi_lib_words[(s->pc - REF_LIB_SPI) >> 2];
    else if (lib_kind == 3u) w = s->uart_lib_words[(s->pc - REF_LIB_UART) >> 2];
    else {
        u32 idx = s->pc >> 2;
        w = exec_words[idx];
        if (idx < REF_MAX_PROG && s->line_hits[idx] < 0xFFFFFFu) s->line_hits[idx]++;
    }

    u32 opcode = w & 0x7Fu;
    u32 rd     = (w >> 7)  & 0x1Fu;
    u32 funct3 = (w >> 12) & 0x7u;
    u32 rs1    = (w >> 15) & 0x1Fu;
    u32 rs2    = (w >> 20) & 0x1Fu;
    u32 funct7 = (w >> 25) & 0x7Fu;
    u32 next_pc = s->pc + 4u;
    s->cycle_clear_flash = 0u;
    if (s->farm_mode && s->cycle_clear_pending) {
        u32 pbase = bank_base(s);
        u32 ptotal = s->w * s->h;
        for (u32 i = 0u; i < ptotal; i++) {
            s->ttl[pbase + i] = 0u;
            s->tough_hits[pbase + i] = 0u;
        }
        s->cycle_clear_pending = 0u;
        if (s->field_tier >= 8u) {
            ref_rescramble(s);
        }
    }
    u32 mined = 0u;
    u32 dud_hit = 0u;
    u32 rich_bonus = 0u;
    u32 base = bank_base(s);
    u32 local_cell = s->drone_y * s->w + s->drone_x;
    u32 cell = base + local_cell;

    /* ARM64-exclusive super-ops (post-index STR, STP dual-cell, NEON ST1 row sweep) */
    u32 arm_handled = 0u;
    if (!lib_kind && s->farm_mode && s->arch_mode == RARCH_ARM64 && (s->pc >> 2) < s->run_len) {
        const RefInstr *ri = &s->run_prog[s->pc >> 2];
        if (ri->op == ROP_ARM_POST_MINE) {
            mus_push(s, RMUS_MINE, (u8)(local_cell & 63u));
            mus_push(s, RMUS_MOVE, (u8)(ri->imm & 3));
            arm_handled = 1u; mined = 1u; s->total_mines++;
            u8 ot = s->ore[cell];
            if (ot == ORE_DUD) { dud_hit = 1u; s->dud_hits++; s->ttl[cell] = 0u; s->ev_cell = local_cell; s->ev_kind = 2u; s->ev_val = -4; }
            else if (ot != ORE_PARITY || s->ttl[cell] == 0u) {
                if (ot == ORE_RICH && s->ttl[cell] == 0u) {
                    rich_bonus += ref_popcount8(s->ore_val[cell]); s->rich_harvests++;
                    s->ev_cell = local_cell; s->ev_kind = 1u; s->ev_val = (i32)rich_bonus;
                }
                s->ttl[cell] = (u16)(s->decay_ticks + 1u); s->flash[cell] = 4u;
            }
            /* Post-index step in dir (imm & 3, default EAST=1) */
            u32 dir = ((u32)ri->imm) & 3u;
            u32 ox = s->drone_x, oy = s->drone_y, wm = s->w - 1u, hm = s->h - 1u;
            s->drone_dir = dir;
            if (dir == 0u)      s->drone_y = (oy + hm) & hm;
            else if (dir == 1u) s->drone_x = (ox + 1u) & wm;
            else if (dir == 2u) s->drone_y = (oy + 1u) & hm;
            else                s->drone_x = (ox + wm) & wm;
            if ((dir == 1u && s->w > 1u && ox == wm) || (dir == 3u && s->w > 1u && ox == 0u) ||
                (dir == 2u && s->h > 1u && oy == hm) || (dir == 0u && s->h > 1u && oy == 0u)) s->last_wrap = dir + 1u;
        } else if (ri->op == ROP_ARM_STP_MINE) {
            mus_push(s, RMUS_MINE, (u8)(local_cell & 63u));
            mus_push(s, RMUS_CLEAR, (u8)(local_cell & 63u));
            arm_handled = 1u; mined = 1u; s->total_mines++;
            u32 wm = s->w - 1u, hm = s->h - 1u;
            u32 nx = s->drone_x, ny = s->drone_y;
            if (s->drone_dir == 0u)      ny = (ny + hm) & hm;
            else if (s->drone_dir == 1u) nx = (nx + 1u) & wm;
            else if (s->drone_dir == 2u) ny = (ny + 1u) & hm;
            else                         nx = (nx + wm) & wm;
            u32 targets[2] = { cell, base + ny * s->w + nx };
            for (u32 ti = 0u; ti < 2u; ti++) {
                u32 tc = targets[ti];
                if (ti == 1u && tc == targets[0]) continue;
                u8 ot = s->ore[tc];
                if (ot == ORE_DUD || (ot == ORE_PARITY && s->ttl[tc] > 0u)) continue;
                if (ot == ORE_RICH && s->ttl[tc] == 0u) { rich_bonus += ref_popcount8(s->ore_val[tc]); s->rich_harvests++; }
                s->ttl[tc] = (u16)(s->decay_ticks + 1u); s->flash[tc] = 4u;
            }
            rich_bonus += 2u;
            s->ev_cell = local_cell; s->ev_kind = 6u; s->ev_val = 2;
        } else if (ri->op == ROP_ARM_NEON_ROW) {
            mus_push(s, RMUS_MINE, (u8)(local_cell & 63u));
            mus_push(s, RMUS_CLEAR, (u8)(local_cell & 63u));
            arm_handled = 1u; mined = 1u; s->total_mines++;
            u32 wm = s->w - 1u, lit_n = 0u;
            for (u32 k = 0u; k < 4u && k < s->w; k++) {
                u32 cx = (s->drone_x + k) & wm;
                u32 tc = base + s->drone_y * s->w + cx;
                u8 ot = s->ore[tc];
                if (ot == ORE_DUD || (ot == ORE_PARITY && s->ttl[tc] > 0u)) continue;
                if (ot == ORE_RICH && s->ttl[tc] == 0u) { rich_bonus += ref_popcount8(s->ore_val[tc]); s->rich_harvests++; }
                s->ttl[tc] = (u16)(s->decay_ticks + 1u); s->flash[tc] = 4u;
                lit_n++;
            }
            rich_bonus += lit_n;
            s->ev_cell = local_cell; s->ev_kind = 6u; s->ev_val = (i32)lit_n;
        } else if (ri->op == ROP_ARM_NEON_MASK) {
            /* Predicated 4-lane NEON sweep: bits 0..3 of rs1 select active lanes; zero Short/Toggle penalty; cools stress */
            mus_push(s, RMUS_MINE, (u8)(local_cell & 63u));
            mus_push(s, RMUS_CLEAR, (u8)(local_cell & 63u));
            arm_handled = 1u; mined = 1u; s->total_mines++;
            u32 mask4 = s->regs[ri->rs1 & 31u] & 0xFu;
            u32 wm = s->w - 1u, lit_n = 0u;
            for (u32 k = 0u; k < 4u && k < s->w; k++) {
                if (((mask4 >> k) & 1u) == 0u) continue;
                u32 cx = (s->drone_x + k) & wm;
                u32 tc = base + s->drone_y * s->w + cx;
                if (s->glitch[tc]) continue;
                u8 ot = s->ore[tc];
                if (ot == ORE_DUD || (ot == ORE_PARITY && s->ttl[tc] > 0u)) continue;
                if (ot == ORE_RICH && s->ttl[tc] == 0u) { rich_bonus += ref_popcount8(s->ore_val[tc]); s->rich_harvests++; }
                s->ttl[tc] = (u16)(s->decay_ticks + 1u); s->flash[tc] = 4u;
                lit_n++;
            }
            if (s->stress > 0u) s->stress--;
            rich_bonus += lit_n;
            s->ev_cell = local_cell; s->ev_kind = 6u; s->ev_val = (i32)lit_n;
        } else if (ri->op == ROP_CTZ) {
            arm_handled = 1u;
            u32 v = s->regs[ri->rs1 & 31u];
            u32 ctz = 0u;
            if (v == 0u) ctz = 32u;
            else { while ((v & 1u) == 0u) { v >>= 1u; ctz++; } }
            s->regs[ri->rd & 31u] = ctz;
        }
    }

    if (!arm_handled) switch (opcode) {
    case 0x13u: { /* ADDI / ANDI / SLLI / SRLI */
        i32 imm = sext(w >> 20, 12);
        u32 shamt = (w >> 20) & 0x1Fu;
        if (funct3 == 0u)      s->regs[rd] = s->regs[rs1] + (u32)imm;
        else if (funct3 == 7u) s->regs[rd] = s->regs[rs1] & (u32)imm;
        else if (funct3 == 1u) {
            if (((w >> 20) & 0xFFFu) == 0x601u) { /* Zbb ctz */
                u32 v = s->regs[rs1], ctz = 0u;
                if (v == 0u) ctz = 32u;
                else { while ((v & 1u) == 0u) { v >>= 1u; ctz++; } }
                s->regs[rd] = ctz;
            } else {
                s->regs[rd] = s->regs[rs1] << shamt;
            }
        }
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
    case 0x03u: { /* LW (MMIO or Scratchpad RAM read) */
        i32 imm = sext(w >> 20, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val = 0u;
        if (funct3 == 2u && (addr & 3u) == 0u) {
            if (addr >= REF_MMIO_BASE && addr <= REF_MMIO_BASE + REF_OFF_WALLS) {
                u32 off = addr - REF_MMIO_BASE;
                if (off == REF_OFF_SENSE) { mus_push(s, RMUS_SENSE, 2u);
                    val = (s->ore[cell] == ORE_DUD) ? 0xFFFFFFFFu : ((s->ttl[cell] > 0u) ? 1u : 0u);
                } else if (off == REF_OFF_TICKS)   val = (u32)s->ttl[cell];
                else if (off == REF_OFF_POSX)      val = s->drone_x;
                else if (off == REF_OFF_ROWMASK)   val = ref_row_mask(s, s->drone_y);
                else if (off == REF_OFF_ORE)       val = (u32)s->ore[cell];
                else if (off == REF_OFF_VAL)       val = (u32)s->ore_val[cell];
                else if (off == REF_OFF_GPIO) {
                    I2cBus b = { 0 };
                    b.sda = s->gpio_sda; b.scl = s->gpio_scl; b.started = s->gpio_started;
                    b.stopped = s->gpio_stopped; b.ack_phase = s->gpio_ack_phase;
                    b.slave_ack = s->gpio_slave_ack; b.bit_cnt = s->gpio_bit_cnt;
                    b.shift_reg = s->gpio_shift; b.rx_len = s->gpio_rx_len;
                    for (u32 bi = 0; bi < 8u; bi++) b.rx_bytes[bi] = s->gpio_rx[bi];
                    val = i2c_bus_read(&b);
                } else if (off == REF_OFF_SPI) {
                    val = (u32)s->spi_tx; /* current MISO bit */
                } else if (off == REF_OFF_UART) {
                    val = s->beacon_ticks;
                } else if (off == REF_OFF_BANK) {
                    val = s->active_bank;
                } else if (off == REF_OFF_MOVED) {
                    mus_push(s, RMUS_SENSE, 3u);
                    val = s->last_moved;
                } else if (off == REF_OFF_SCAN) {
                    mus_push(s, RMUS_SENSE, 4u);
                    val = ref_scan_mask(s);
                } else if (off == REF_OFF_STRESS) {
                    mus_push(s, RMUS_SENSE, 5u);
                    val = s->stress;
                } else if (off == REF_OFF_RECON) {
                    val = (s->recon.phase == 2u && s->drone_y < 32u) ? s->ram[s->drone_y] : 0u;
                } else if (off == REF_OFF_WALLS) {
                    val = (s->recon.phase == 2u && s->drone_y < 32u) ? s->ram[32u + s->drone_y] : 0u;
                }
            } else if (addr >= REF_RAM_BASE && addr < REF_RAM_BASE + REF_RAM_WORDS * 4u) {
                val = s->ram[(addr - REF_RAM_BASE) >> 2];
            }
        }
        s->regs[rd] = val;
        break;
    }
    case 0x23u: { /* SW (MMIO or Scratchpad RAM write) */
        u32 imm_u = ((w >> 7) & 0x1Fu) | (((w >> 25) & 0x7Fu) << 5);
        i32 imm = sext(imm_u, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val  = s->regs[rs2];
        if (funct3 == 2u && (addr & 3u) == 0u) {
            if (addr >= REF_MMIO_BASE && addr <= REF_MMIO_BASE + REF_OFF_STRESS) {
                u32 off = addr - REF_MMIO_BASE;
                if (off == REF_OFF_MOVE) {
                    if (s->ore[cell] == ORE_TOUGH && s->ttl[cell] == 0u) s->tough_hits[cell] = 0u;
                    u32 dir = val & 3u;
                    u32 ox = s->drone_x, oy = s->drone_y;
                    u32 wm = s->w - 1u, hm = s->h - 1u;
                    s->drone_dir = dir;
                    u32 nx = ox, ny = oy;
                    if (dir == 0u)      ny = (oy + hm) & hm;
                    else if (dir == 1u) nx = (ox + 1u) & wm;
                    else if (dir == 2u) ny = (oy + 1u) & hm;
                    else                nx = (ox + wm) & wm;
                    u32 target_cell = base + ny * s->w + nx;
                    if (s->glitch[target_cell]) {
                        /* Blocked by Glitch Fault cell — cannot cross over! */
                        s->last_moved = 0u;
                        s->glitch_bumps++;
                        s->ev_cell = ny * s->w + nx;
                        s->ev_kind = 7u;
                        s->ev_val = 0;
                        if (s->farm_mode && s->stress < 100u) {
                            s->stress = (s->stress + 3u > 100u) ? 100u : (s->stress + 3u);
                        }
                    } else {
                        s->drone_x = nx;
                        s->drone_y = ny;
                        s->last_moved = 1u;
                        mus_push(s, RMUS_MOVE, (u8)dir);
                        if ((dir == 1u && s->w > 1u && ox == wm) || (dir == 3u && s->w > 1u && ox == 0u) ||
                            (dir == 2u && s->h > 1u && oy == hm) || (dir == 0u && s->h > 1u && oy == 0u)) {
                            s->last_wrap = dir + 1u;
                        }
                    }
                } else if (off == REF_OFF_MINE) {
                    u32 mus_was_dark = (s->ttl[cell] == 0u);
                    mus_push(s, RMUS_MINE, (u8)(local_cell & 63u));
                    mined = 1u;
                    s->total_mines++;
                    u8 ot = s->ore[cell];
                    u32 was_high = (ot != ORE_TOUGH && ot != ORE_PARITY && ot != ORE_DUD &&
                                    s->ttl[cell] > (s->decay_ticks * 3u) / 4u);
                    if (was_high) { s->wasted_mines++; s->cycle_wasted++; }
                    if (ot == ORE_DUD) {
                        dud_hit = 1u;
                        s->dud_hits++;
                        s->ttl[cell] = 0u;
                        s->flash[cell] = 3u;
                        s->ev_cell = local_cell; s->ev_kind = 2u; s->ev_val = -4;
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
                            s->rich_harvests++;
                            s->ev_cell = local_cell; s->ev_kind = 1u; s->ev_val = (i32)rich_bonus;
                            u8 nv = (u8)((s->ore_val[cell] * 5u + 13u) & 0xFFu);
                            s->ore_val[cell] = nv ? nv : 0x5Au;
                        }
                    } else {
                        /* ORE_PLAIN, ORE_UNSTABLE, ORE_LINKED */
                        if (ot == ORE_UNSTABLE && s->unlocked_tier >= 11u &&
                            s->ttl[cell] > 0u && s->ttl[cell] * 5u <= s->decay_ticks) {
                            rich_bonus += 2u;
                            s->ev_cell = local_cell; s->ev_kind = 1u; s->ev_val = 2;
                        }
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
                        u32 nc = base + ny * s->w + nx;
                        if (nc != cell && s->ore[nc] != ORE_DUD && s->ore[nc] != ORE_PARITY) {
                            s->ttl[nc] = (u16)(s->decay_ticks + 1u);
                            s->flash[nc] = 4u;
                        }
                        rich_bonus += 1u;
                    }
                    if ((mus_was_dark && s->ttl[cell] > 0u) || rich_bonus > 0u) mus_push(s, RMUS_CLEAR, (u8)(local_cell & 63u));
                    /* Rules v2 (Issue #86): drone animation never pays Bytes */
                } else if (off == REF_OFF_TICKS) {
                    s->drone_dir ^= 2u;
                } else if (off == REF_OFF_GPIO) {
                    I2cBus b = { 0 };
                    b.sda = s->gpio_sda; b.scl = s->gpio_scl; b.started = s->gpio_started;
                    b.stopped = s->gpio_stopped; b.ack_phase = s->gpio_ack_phase;
                    b.slave_ack = s->gpio_slave_ack; b.bit_cnt = s->gpio_bit_cnt;
                    b.shift_reg = s->gpio_shift; b.rx_len = s->gpio_rx_len;
                    for (u32 bi = 0; bi < 8u; bi++) b.rx_bytes[bi] = s->gpio_rx[bi];
                    i2c_bus_write(&b, val);
                    s->gpio_sda = b.sda; s->gpio_scl = b.scl; s->gpio_started = b.started; s->gpio_stopped = b.stopped;
                    s->gpio_ack_phase = b.ack_phase; s->gpio_slave_ack = b.slave_ack; s->gpio_bit_cnt = b.bit_cnt;
                    s->gpio_shift = b.shift_reg; s->gpio_rx_len = b.rx_len;
                    for (u32 bi = 0; bi < 8u; bi++) s->gpio_rx[bi] = b.rx_bytes[bi];
                    if (b.tx_ok) s->drill_active = 1u;
                } else if (off == REF_OFF_SPI) {
                    I2cBus b = { 0 };
                    b.spi_cs = s->spi_cs; b.spi_sclk = s->spi_sclk; b.spi_bits = s->spi_bits;
                    b.spi_miso = s->spi_tx; b.spi_rx = s->spi_rx;
                    spi_bus_write(&b, val, row_ore_mask(s, s->drone_y));
                    s->spi_cs = b.spi_cs; s->spi_sclk = b.spi_sclk; s->spi_bits = b.spi_bits;
                    s->spi_tx = b.spi_miso; s->spi_rx = b.spi_rx;
                    if (b.spi_ok) {
                        s->spi_boost_ticks = 20u;
                        if (s->spi_unlocked && (s->recon.phase == 0u || s->recon.seed != s->seed_nonce)) {
                            ref_recon_start(s);
                        }
                    }
                } else if (off == REF_OFF_UART) {
                    I2cBus b = { 0 };
                    b.uart_tx = s->uart_tx; b.uart_active = s->uart_active;
                    b.uart_bits = s->uart_bits; b.uart_shift = s->uart_shift;
                    uart_bus_write(&b, val);
                    s->uart_tx = b.uart_tx; s->uart_active = b.uart_active;
                    s->uart_bits = b.uart_bits; s->uart_shift = b.uart_shift;
                    if (b.uart_ok) {
                        s->beacon_ticks = 60u;
                        s->ev_cell = local_cell; s->ev_kind = 4u; s->ev_val = 150;
                    }
                } else if (off == REF_OFF_BANK) {
                    if (s->bank_unlocked) s->active_bank = val & 1u;
                }
            } else if (addr >= REF_RAM_BASE && addr < REF_RAM_BASE + REF_RAM_WORDS * 4u) {
                s->ram[(addr - REF_RAM_BASE) >> 2] = val;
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
        if (take) { next_pc = (u32)((i32)s->pc + imm); if (imm < 0) { s->mus_loop_count++; mus_push(s, RMUS_LOOP, (u8)(s->mus_loop_count & 0xFFu)); } }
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
        if (imm < 0) { s->mus_loop_count++; mus_push(s, RMUS_LOOP, (u8)(s->mus_loop_count & 0xFFu)); }
        else if (next_pc == REF_LIB_BASE) mus_push(s, RMUS_LIB, (u8)(s->lib_len ? s->lib_len : 12u));
        else if (next_pc == REF_LIB_SPI) {
            mus_push(s, RMUS_LIB, (u8)(s->spi_lib_len ? s->spi_lib_len : 10u));
            if (s->spi_unlocked && (s->recon.phase == 0u || s->recon.seed != s->seed_nonce)) {
                ref_recon_start(s);
            }
        }
        else if (next_pc == REF_LIB_UART) mus_push(s, RMUS_LIB, (u8)(s->uart_lib_len ? s->uart_lib_len : 10u));
        else if (next_pc == REF_LIB_GYRO) {
            s->regs[10] = s->last_moved;
            mus_push(s, RMUS_SENSE, 3u);
            next_pc = s->pc + 4u;
        }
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

    /* Core 1 Autonomous Co-Processor Drone */
    rich_bonus += step_core1(s);

    /* Power & tick-driven DRAM decay (across both banks when Bank 1 is unlocked) */
    u32 total = s->w * s->h;
    u32 num_banks = (s->farm_mode && s->bank_unlocked) ? REF_BANKS : 1u;
    i32 delta = 0;
    if (s->farm_mode) {
        /* Dynamic Vein Events (once field_tier >= 2) */
        if (s->field_tier >= 2u) {
            if (s->event_ticks > 0u) {
                s->event_ticks--;
                if (s->event_ticks == 0u) { s->event_kind = REV_NONE; s->event_cd = 100u; }
            } else if (s->event_cd > 0u) {
                s->event_cd--;
                if (s->event_cd == 0u) {
                    if (((s->ticks >> 7) & 1u) == 0u) {
                        s->event_kind = REV_SURGE;
                        s->event_ticks = 120u;
                        s->event_row = s->h ? ((s->ticks / 13u) % s->h) : 0u;
                    } else {
                        s->event_kind = REV_BROWNOUT;
                        s->event_ticks = 80u;
                        s->event_row = 0u;
                    }
                }
            }
        }

        /* DRAM Refresh Cycles: cells stay lit until all repairable cells are ON;
           payout is awarded ONLY on a Full Refresh, scaled by speed & efficiency. */
        if (s->cycle_num == 0u) s->cycle_num = 1u;
        s->cycle_ticks++;
        if (dud_hit) s->cycle_duds++;
        if (rich_bonus > 0u) s->cycle_bonus += rich_bonus;

        if (s->spi_boost_ticks > 0u) s->spi_boost_ticks--;
        if (s->beacon_ticks > 0u)    s->beacon_ticks--;
        if (s->irq_flash > 0u)       s->irq_flash--;

        /* Robot Stress buildup from continuous mining (relieved in Bits/Bubbles/Grid) */
        if (mined) {
            u32 cool = s->upg_cooler > 3u ? 3u : s->upg_cooler;
            s->stress_acc += (4u - cool);
            if (s->stress_acc >= 12u) {
                s->stress_acc -= 12u;
                if (s->stress < 100u) s->stress++;
            }
        }
        if (dud_hit && s->stress < 100u) s->stress = (s->stress + 4u > 100u) ? 100u : (s->stress + 4u);
        ref_maybe_spawn_glitches(s);

        /* Check if active bank has completed a Full Refresh */
        u32 repairable = 0u, lit_cells = 0u, board_val = 0u;
        for (u32 i = 0u; i < total; i++) {
            u32 ci = base + i;
            u8 ot = s->ore[ci];
            if (ot == ORE_DUD || s->glitch[ci]) continue;
            repairable++;
            if (s->ttl[ci] > 0u) {
                lit_cells++;
                u32 cv = 5u;
                if (ot == ORE_TOUGH)         cv = 10u;
                else if (ot == ORE_UNSTABLE) cv = 12u;
                else if (ot == ORE_PARITY)   cv = 10u;
                else if (ot == ORE_RICH)     cv = 12u;
                else if (ot == ORE_LINKED) {
                    if (s->w >= 2u) {
                        u32 y = i / s->w, x = i % s->w;
                        u32 lx = (x + s->w - 1u) & (s->w - 1u);
                        u32 rx = (x + 1u) & (s->w - 1u);
                        if (s->ttl[base + y * s->w + lx] > 0u && s->ttl[base + y * s->w + rx] > 0u) {
                            cv = 12u;
                            s->linked_paid++;
                        }
                    }
                }
                if (s->event_kind == REV_SURGE && (i / s->w) == s->event_row) cv = (cv * 3u) / 2u;
                board_val += cv;
            }
        }

        i32 cost = (dud_hit ? 4 : 0);
        u32 cycle_payout = 0u;
        if (repairable > 0u && lit_cells >= repairable) {
            u32 base_val = board_val + s->cycle_bonus;
            if (s->bank_unlocked)              base_val = (base_val * 3u) / 2u;
            if (s->beacon_ticks > 0u)          base_val = (base_val * 3u) / 2u;
            if (s->arch_mode == RARCH_ARM64)   base_val = (base_val * 5u) / 4u;
            if (s->event_kind == REV_BROWNOUT) base_val = (base_val * 5u) / 4u;
            if (s->stress >= 75u)              base_val = (base_val + 1u) / 2u;

            /* Efficiency 5..100%: rewards tight, fast, zero-Short assembly */
            u32 par_ticks = repairable * 6u + 8u;
            u32 speed_pct = (s->cycle_ticks <= par_ticks)
                ? 100u
                : ((par_ticks * 100u) / s->cycle_ticks);
            if (speed_pct < 15u) speed_pct = 15u;
            u32 pen = s->cycle_duds * 15u + s->cycle_wasted * 3u;
            u32 eff_pct = (speed_pct > pen + 5u) ? (speed_pct - pen) : 5u;
            if (eff_pct > 100u) eff_pct = 100u;

            cycle_payout = (base_val * eff_pct) / 100u;
            if (cycle_payout == 0u && base_val > 0u) cycle_payout = 1u;

            s->last_cycle_payout = cycle_payout;
            s->last_cycle_eff    = eff_pct;
            s->last_cycle_ticks  = s->cycle_ticks;
            s->cycle_clear_flash = 1u;

            u32 c_rate = (cycle_payout * 10u) / (s->cycle_ticks ? s->cycle_ticks : 1u);
            if (c_rate == 0u && cycle_payout > 0u) c_rate = 1u;
            s->rate_x10 = c_rate;
            if (s->rate_x10 > s->best_rate_x10) s->best_rate_x10 = s->rate_x10;

            /* Hold full-lit board for this frame; clear at start of next tick */
            s->cycle_num++;
            s->cycle_ticks  = 0u;
            s->cycle_duds   = 0u;
            s->cycle_wasted = 0u;
            s->cycle_bonus  = 0u;
            s->cycle_clear_pending = 1u;
            for (u32 i = 0u; i < total; i++) {
                s->flash[base + i] = 5u;
            }
            mus_push(s, RMUS_CLEAR, 63u);
        }

        delta = (i32)cycle_payout - cost;
        s->net_last = delta;
        s->power += delta;
        if (cycle_payout > 0u) {
            s->bank_power += cycle_payout;
        }
        s->ticks++;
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

    /* Per-tick decay: legacy puzzle levels decay normally; farm_mode Refresh Cycles stay lit until Full Refresh */
    for (u32 b = 0u; b < num_banks; b++) {
        u32 bbase = b * REF_CELLS;
        for (u32 i = 0; i < total; i++) {
            u32 ci = bbase + i;
            if (s->ttl[ci] > 0u) {
                u16 dec = 0u;
                if (!s->farm_mode) {
                    dec = (s->ore[ci] == ORE_UNSTABLE) ? 3u : 1u;
                } else if (s->field_tier >= 9u) {
                    dec = (s->ore[ci] == ORE_UNSTABLE) ? 2u : 1u;
                } else if (s->field_tier >= 7u && s->ore[ci] == ORE_UNSTABLE) {
                    dec = 1u;
                }
                if (dec > 0u) {
                    s->ttl[ci] = (s->ttl[ci] > dec) ? (u16)(s->ttl[ci] - dec) : 0u;
                }
            }
            if (s->flash[ci] > 0u) s->flash[ci]--;
        }
    }

    if (s->power <= 0) {
        s->power = 0;
        s->status = RSTAT_POWER;
        return s->status;
    }

    u32 alive_after = ref_alive_count(s);
    if (s->farm_mode) {
        check_farm_quests(s, alive_after, dud_hit);
        if ((s->pc & 3u) != 0u || (!pc_in_lib(s, s->pc) && (s->pc >> 2) >= exec_len)) {
            s->status = RSTAT_HALT;
        }
        return s->status;
    }

    if (s->goal_ticks == 0u) {
        if (alive_after >= s->goal_cells && s->power >= (i32)s->goal_power) {
            s->status = RSTAT_WON;
            s->cleared_mask |= (1u << s->level);
            li_trigger(&s->lockin, ref_row_mask(s, s->drone_y), s->prog_len);
            return s->status;
        }
    } else {
        if (alive_after >= s->goal_cells) s->sustain_ticks++;
        else                              s->sustain_ticks = 0u;
        if (s->sustain_ticks >= s->goal_ticks && s->power >= (i32)s->goal_power) {
            s->status = RSTAT_WON;
            s->cleared_mask |= (1u << s->level);
            li_trigger(&s->lockin, ref_row_mask(s, s->drone_y), s->prog_len);
            return s->status;
        }
    }

    if ((s->pc & 3u) != 0u || (!pc_in_lib(s, s->pc) && (s->pc >> 2) >= exec_len)) {
        s->status = RSTAT_HALT;
    }
    return s->status;
}

/* Non-destructive 16-tick sandbox dry-run of the current draft prog[] */
u32 ref_exec_immediate(RefreshState *s, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (s->status == RSTAT_WON || s->status == RSTAT_POWER) return s->status;
    RefInstr ins = { (u8)op, (u8)rd, (u8)rs1, (u8)rs2, (i16)imm };
    u32 w = ref_encode_word(&ins);

    u32 saved_pc     = s->pc;
    u32 saved_status = s->status;
    u32 saved_hits0  = s->line_hits[0];

    if (s->farm_mode) {
        u32      saved_len  = s->run_len;
        RefInstr saved_op0  = s->run_prog[0];
        u32      saved_w0   = s->run_words[0];

        s->run_len     = 1u;
        s->run_prog[0] = ins;
        s->run_words[0]= w;
        s->pc          = 0u;
        s->status      = RSTAT_READY;

        u32 st = ref_step(s);

        s->run_len      = saved_len;
        s->run_prog[0]  = saved_op0;
        s->run_words[0] = saved_w0;
        s->line_hits[0] = saved_hits0;
        s->pc           = saved_pc;
        if (st != RSTAT_WON && st != RSTAT_POWER) s->status = saved_status;
        return s->status;
    } else {
        u32      saved_len  = s->prog_len;
        RefInstr saved_op0  = s->prog[0];
        u32      saved_w0   = s->words[0];

        s->prog_len    = 1u;
        s->prog[0]     = ins;
        s->words[0]    = w;
        s->pc          = 0u;
        s->status      = RSTAT_READY;

        u32 st = ref_step(s);

        s->prog_len     = saved_len;
        s->prog[0]      = saved_op0;
        s->words[0]     = saved_w0;
        s->line_hits[0] = saved_hits0;
        s->pc           = saved_pc;
        if (st != RSTAT_WON && st != RSTAT_POWER) s->status = saved_status;
        return s->status;
    }
}

u32 ref_dry_run_16(const RefreshState *s, u32 *out_rate_x10, u32 *out_wasted, u32 *out_halted) {
    g_rf_dry = *s;
    g_rf_dry.farm_mode = 1u;
    g_rf_dry.core1_unlocked = 0u; /* isolate player's draft program */
    g_rf_dry.event_kind = REV_NONE;
    g_rf_dry.event_ticks = 0u;
    g_rf_dry.event_cd = 999u;
    ref_farm_apply_prog(&g_rf_dry);
    u32 w0 = g_rf_dry.wasted_mines;
    i32 sum = 0;
    u32 ran = 0u;
    for (u32 t = 0u; t < 16u; t++) {
        u32 st = ref_step(&g_rf_dry);
        ran++;
        if (g_rf_dry.net_last > 0) sum += g_rf_dry.net_last;
        if (st == RSTAT_HALT || st == RSTAT_POWER) break;
    }
    u32 rate = ran ? (u32)((sum * 10) / (i32)ran) : 0u;
    u32 wasted = g_rf_dry.wasted_mines - w0;
    u32 halted = (g_rf_dry.status == RSTAT_HALT || g_rf_dry.status == RSTAT_POWER) ? 1u : 0u;
    if (out_rate_x10) *out_rate_x10 = rate;
    if (out_wasted)   *out_wasted   = wasted;
    if (out_halted)   *out_halted   = halted;
    return 1u;
}

/* --- Named MMIO slot helper & assembly formatter --- */
static const char *mmio_name(i32 off, int is_store) {
    if (off == REF_OFF_MOVE)    return "MOVE";
    if (off == REF_OFF_MINE)    return "REPAIR";
    if (off == REF_OFF_SENSE)   return "SENSE";
    if (off == REF_OFF_TICKS)   return is_store ? "TURN" : "TICKS";
    if (off == REF_OFF_POSX)    return "POSX";
    if (off == REF_OFF_ROWMASK) return "ROWMASK";
    if (off == REF_OFF_ORE)     return "ORE";
    if (off == REF_OFF_VAL)     return "VAL";
    if (off == REF_OFF_GPIO)    return "GPIO";
    if (off == REF_OFF_SPI)     return "SPI";
    if (off == REF_OFF_UART)    return "UART";
    if (off == REF_OFF_BANK)    return "BANK";
    if (off == REF_OFF_MOVED)   return "MOVED";
    if (off == REF_OFF_SCAN)    return "SCAN";
    if (off == REF_OFF_STRESS)  return "STRESS";
    if (off == REF_OFF_RECON)   return "RECON";
    if (off == REF_OFF_WALLS)   return "WALLS";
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
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_SPI)  { buf_s(&b, "jal ra, scanner_read"); break; }
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_UART) { buf_s(&b, "jal ra, beacon_tx"); break; }
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_GYRO) { buf_s(&b, "jal ra, has_moved"); break; }
        buf_s(&b, "jal "); buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in->imm);
        break;
    case ROP_J:
        buf_s(&b, "j "); buf_i(&b, in->imm);
        if (with_real) { buf_s(&b, "  # jal x0, "); buf_i(&b, in->imm); }
        break;
    case ROP_CTZ:
        buf_s(&b, "ctz "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1);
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

static u32 fmt_arm64_instr(char *out, u32 cap, const RefInstr *in, u32 with_real) {
    Buf b = buf_init(out, cap);
    const char *rd  = arm64_reg_name(in->rd);
    const char *rs1 = arm64_reg_name(in->rs1);
    const char *rs2 = arm64_reg_name(in->rs2);
    switch (in->op) {
    case ROP_LI:
        buf_s(&b, "mov "); buf_s(&b, rd); buf_s(&b, ", #");
        if ((in->rd == R_T0 || in->rd == R_T1) && in->imm >= 0 && in->imm <= 3) buf_s(&b, k_dirs[in->imm]);
        else buf_i(&b, in->imm);
        break;
    case ROP_ADDI:
        if (in->imm < 0) { buf_s(&b, "subs "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", #"); buf_i(&b, -in->imm); }
        else             { buf_s(&b, "add ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", #"); buf_i(&b, in->imm); }
        break;
    case ROP_ANDI: buf_s(&b, "and "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", #"); buf_i(&b, in->imm); break;
    case ROP_SLLI: buf_s(&b, "lsl "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", #"); buf_i(&b, in->imm); break;
    case ROP_SRLI: buf_s(&b, "lsr "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", #"); buf_i(&b, in->imm); break;
    case ROP_ADD:  buf_s(&b, "add "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); break;
    case ROP_SUB:  buf_s(&b, "sub "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); break;
    case ROP_OR:   buf_s(&b, "orr "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); break;
    case ROP_XOR:  buf_s(&b, "eor "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); break;
    case ROP_LW: {
        const char *nm = (in->rs1 == R_GP) ? mmio_name(in->imm, 0) : 0;
        buf_s(&b, "ldr "); buf_s(&b, rd); buf_s(&b, ", ["); buf_s(&b, rs1); buf_s(&b, ", #");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_c(&b, ']');
        break;
    }
    case ROP_SW: {
        const char *nm = (in->rs1 == R_GP) ? mmio_name(in->imm, 1) : 0;
        buf_s(&b, "str "); buf_s(&b, rs2); buf_s(&b, ", ["); buf_s(&b, rs1); buf_s(&b, ", #");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_c(&b, ']');
        break;
    }
    case ROP_BEQ:
        if (in->rs2 == 0u) { buf_s(&b, "cbz "); buf_s(&b, rs1); buf_s(&b, ", #"); buf_i(&b, in->imm); }
        else { buf_s(&b, "b.eq "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); buf_s(&b, ", #"); buf_i(&b, in->imm); }
        break;
    case ROP_BNE:
        if (in->rs2 == 0u) { buf_s(&b, "cbnz "); buf_s(&b, rs1); buf_s(&b, ", #"); buf_i(&b, in->imm); }
        else { buf_s(&b, "b.ne "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); buf_s(&b, ", #"); buf_i(&b, in->imm); }
        break;
    case ROP_BLT: buf_s(&b, "b.lt "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); buf_s(&b, ", #"); buf_i(&b, in->imm); break;
    case ROP_BGE: buf_s(&b, "b.ge "); buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2); buf_s(&b, ", #"); buf_i(&b, in->imm); break;
    case ROP_JAL:
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_BASE)      { buf_s(&b, "bl drill_init"); break; }
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_SPI)       { buf_s(&b, "bl scanner_read"); break; }
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_UART)      { buf_s(&b, "bl beacon_tx"); break; }
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_GYRO)      { buf_s(&b, "bl has_moved"); break; }
        buf_s(&b, "bl #"); buf_i(&b, in->imm);
        break;
    case ROP_J:    buf_s(&b, "b #"); buf_i(&b, in->imm); break;
    case ROP_JALR: buf_s(&b, "ret"); if (with_real) buf_s(&b, "  // x30"); break;
    case ROP_ARM_POST_MINE:
        buf_s(&b, "str xzr, [x28, #REPAIR], #"); buf_s(&b, k_dirs[((u32)in->imm) & 3u]);
        break;
    case ROP_ARM_STP_MINE:
        buf_s(&b, "stp x0, x1, [x28, #REPAIR]");
        break;
    case ROP_ARM_NEON_ROW:
        buf_s(&b, "st1 {v0.4s}, [x28, #REPAIR]");
        break;
    case ROP_ARM_NEON_MASK:
        buf_s(&b, "st1m {v0.4s}, "); buf_s(&b, rs1);
        break;
    case ROP_CTZ:
        buf_s(&b, "ctz "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1);
        break;
    default: buf_s(&b, "nop"); break;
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
        if (in->rs1 == R_GP && in->imm == REF_OFF_MINE)      buf_s(&b, "Pulse REPAIR: restore the DRAM cell under the repair bot.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_MOVE) { buf_s(&b, "Write "); buf_s(&b, rs2); buf_s(&b, " to MOVE: step 1 square (wraps at edges)."); }
        else if (in->rs1 == R_GP && in->imm == REF_OFF_BANK) buf_s(&b, "Switch active DRAM bank (0 or 1).");
        else if (in->rs1 == R_SP) buf_s(&b, "Store register into 64-byte scratchpad RAM.");
        else buf_s(&b, "Write to hardware peripheral bus.");
        break;
    case ROP_LW:
        if (in->rs1 == R_GP && in->imm == REF_OFF_SENSE)        buf_s(&b, "Read SENSE: 1 if intact, 0 if dead, -1 if Dead-Short.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_ROWMASK) buf_s(&b, "Read ROWMASK: all lit cells in this row as a bitmask.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_TICKS)   buf_s(&b, "Read TICKS: remaining charge ticks on this cell.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_ORE)     buf_s(&b, "Read CELL: fault class 0..6 (0=Soft, 1=Deep, 6=Dead-Short).");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_VAL)     buf_s(&b, "Read VAL: 8-bit ECC syndrome word on Dense block.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_BANK)    buf_s(&b, "Read active DRAM bank (0 or 1).");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_MOVED)   buf_s(&b, "Gyro IMU: 1 if last MOVE succeeded, 0 if blocked by a Glitch cell.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_SCAN)    buf_s(&b, "LiDAR: 4-bit blocked mask around drone (b0=N, b1=E, b2=S, b3=W).");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_STRESS)  buf_s(&b, "Thermal sensor: current robot stress (0..100). Cool down in Bits/Bubbles/Grid.");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_RECON)   buf_s(&b, "Recon Matrix: 32-bit REPAIR_MASK for current row (populated by SPI Recon Drone).");
        else if (in->rs1 == R_GP && in->imm == REF_OFF_WALLS)   buf_s(&b, "Recon Matrix: 32-bit WALL_MASK for current row (Glitch Fault wall bitboard).");
        else if (in->rs1 == R_SP) buf_s(&b, "Load word from 64-byte scratchpad RAM.");
        else buf_s(&b, "Read robot sensor.");
        break;
    case ROP_ANDI: buf_s(&b, "Mask bits with andi to test a single bit."); break;
    case ROP_SRLI: buf_s(&b, "Shift right (srli) to inspect the next bit."); break;
    case ROP_ADDI: buf_s(&b, "Step counter "); buf_s(&b, rs1); buf_s(&b, " by "); buf_i(&b, in->imm); break;
    case ROP_BNE:  buf_s(&b, in->imm < 0 ? "Loop back while registers differ." : "Branch forward when registers differ."); break;
    case ROP_BEQ:  buf_s(&b, "Branch when registers are equal."); break;
    case ROP_BLT:  buf_s(&b, "Branch when first register < second."); break;
    case ROP_BGE:  buf_s(&b, "Branch when first register >= second."); break;
    case ROP_JAL:
        if (in->rd == R_RA && in->imm == (i16)REF_LIB_BASE)      buf_s(&b, "Call I2C probe_init ROM: enables 2-cell Dual Repair Probe.");
        else if (in->rd == R_RA && in->imm == (i16)REF_LIB_SPI)  buf_s(&b, "Call SPI scanner_read ROM: reads row fault mask + 20t boost.");
        else if (in->rd == R_RA && in->imm == (i16)REF_LIB_UART) buf_s(&b, "Call UART beacon_tx ROM: triggers 60t +50% Overclock Surge.");
        else if (in->rd == R_RA && in->imm == (i16)REF_LIB_GYRO) buf_s(&b, "Gyro sensor call has_moved(): sets a0 = 1 if last move succeeded, 0 if blocked.");
        else buf_s(&b, "Call subroutine (saves return PC in ra).");
        break;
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
RF_EXPORT u32  rf_exec_immediate(u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ref_exec_immediate(&g_rf, op, rd, rs1, rs2, imm);
}

RF_EXPORT u32 rf_insert(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ref_prog_insert(&g_rf, idx, op, rd, rs1, rs2, imm);
}
RF_EXPORT u32 rf_set(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ref_prog_set(&g_rf, idx, op, rd, rs1, rs2, imm);
}
RF_EXPORT u32 rf_delete(u32 idx) { return ref_prog_delete(&g_rf, idx); }
RF_EXPORT u32 rf_move(u32 idx, i32 delta) { return ref_prog_move(&g_rf, idx, delta); }

RF_EXPORT u32 rf_op_unlocked(u32 op, u32 rs1, i32 imm) { return ref_op_unlocked(&g_rf, op, rs1, imm); }
RF_EXPORT u32 rf_tier_count(void)      { return REF_TIERS; }
RF_EXPORT u32 rf_unlocked_tier(void)   { return g_rf.unlocked_tier; }
RF_EXPORT u32 rf_cleared_mask(void)    { return g_rf.cleared_mask; }
RF_EXPORT u32 rf_bank_power(void)      { return g_rf.bank_power; }
RF_EXPORT u32 rf_next_cost(void)       { return g_rf.unlocked_tier + 1u < REF_TIERS ? ref_tier_unlock_cost(g_rf.unlocked_tier + 1u) : 0u; }
extern u32 mt_w_repaired_mask(void);

RF_EXPORT i32 rf_tier_req_region(u32 next_tier) { return ref_tier_req_region(next_tier); }
RF_EXPORT u32 rf_tier_gate_met(u32 next_tier)   { return ref_tier_gate_met(next_tier, mt_w_repaired_mask()); }
RF_EXPORT u32 rf_unlock_next(void)              { return ref_unlock_next_gated(&g_rf, mt_w_repaired_mask()); }
RF_EXPORT u32 rf_field_tier(void)               { return g_rf.field_tier; }
RF_EXPORT u32 rf_field_cost(void)               { return g_rf.field_tier + 1u < REF_FIELD_TIERS ? ref_field_cost(g_rf.field_tier + 1u) : 0u; }
RF_EXPORT u32 rf_field_req_regions(u32 next_ft) { return ref_field_req_regions(next_ft); }
RF_EXPORT u32 rf_field_gate_met(u32 next_ft)    { return ref_field_gate_met(next_ft, mt_w_repaired_mask()); }
static u32 ref_sync_field_tier(RefreshState *s, u32 min_tier) {
    if (min_tier >= REF_FIELD_TIERS) min_tier = REF_FIELD_TIERS - 1u;
    if (s->field_tier >= min_tier) return 0u;
    u32 old_w = s->w, old_h = s->h;
    u16 old_ttl[REF_TOTAL_CELLS];
    u8  old_flash[REF_TOTAL_CELLS];
    u8  old_tough[REF_TOTAL_CELLS];
    for (u32 i = 0; i < REF_TOTAL_CELLS; i++) {
        old_ttl[i]   = s->ttl[i];
        old_flash[i] = s->flash[i];
        old_tough[i] = s->tough_hits[i];
        s->ttl[i] = 0u; s->flash[i] = 0u; s->tough_hits[i] = 0u;
    }
    s->field_tier = min_tier;
    if (s->field_tier >= 1u && s->unlocked_tier < 2u) s->unlocked_tier = 2u;
    if (s->field_tier >= 3u && s->unlocked_tier < 3u) s->unlocked_tier = 3u;
    refresh_farm_params(s);
    for (u32 bank = 0u; bank < REF_BANKS; bank++) {
        u32 base = bank * REF_CELLS;
        for (u32 y = 0u; y < old_h && y < s->h; y++) {
            for (u32 x = 0u; x < old_w && x < s->w; x++) {
                u32 oi = base + y * old_w + x;
                u32 ni = base + y * s->w + x;
                s->ttl[ni]        = old_ttl[oi];
                s->flash[ni]      = old_flash[oi];
                s->tough_hits[ni] = old_tough[oi];
            }
        }
    }
    ref_farm_populate_ores(s);
    if (s->drone_x >= s->w) s->drone_x = s->w - 1u;
    if (s->drone_y >= s->h) s->drone_y = s->h - 1u;
    return 1u;
}
static u32 ref_sync_ore_mask(RefreshState *s, u32 min_mask) {
    u32 valid = (min_mask & ((1u << ORE_COUNT) - 1u)) | 1u;
    u32 next = s->ore_mask | valid;
    if (next == s->ore_mask) return 0u;
    s->ore_mask = next;
    if (s->farm_mode) ref_farm_populate_ores(s);
    return 1u;
}
static u32 ref_sync_drone_tier(RefreshState *s, u32 min_tier) {
    if (min_tier >= REF_TIERS) min_tier = REF_TIERS - 1u;
    if (s->unlocked_tier >= min_tier) return 0u;
    s->unlocked_tier = min_tier;
    return 1u;
}
static u32 ref_sync_bank_unlock(RefreshState *s, u32 unlock) {
    if (!unlock || s->bank_unlocked) return 0u;
    s->bank_unlocked = 1u;
    if (s->farm_mode) ref_farm_populate_ores(s);
    return 1u;
}
RF_EXPORT u32 rf_buy_field(void)       { return ref_buy_field_gated(&g_rf, mt_w_repaired_mask()); }
RF_EXPORT u32 rf_sync_field_tier(u32 min_tier) { return ref_sync_field_tier(&g_rf, min_tier); }
RF_EXPORT u32 rf_sync_ore_mask(u32 min_mask)   { return ref_sync_ore_mask(&g_rf, min_mask); }
RF_EXPORT u32 rf_sync_drone_tier(u32 min_tier) { return ref_sync_drone_tier(&g_rf, min_tier); }
RF_EXPORT u32 rf_sync_bank_unlock(u32 unlock)  { return ref_sync_bank_unlock(&g_rf, unlock); }
RF_EXPORT u32 rf_ore_mask(void)        { return g_rf.ore_mask; }
RF_EXPORT u32 rf_ore_cost(u32 o)       { return ref_ore_cost(o); }
RF_EXPORT u32 rf_buy_ore(u32 o)        { return ref_buy_ore(&g_rf, o); }
RF_EXPORT u32 rf_quest_mask(void)      { return g_rf.quest_mask; }
RF_EXPORT u32 rf_quest_sustain(void)   { return g_rf.quest_sustain; }
RF_EXPORT u32 rf_last_quest_done(void) { return g_rf.last_quest_done; }
RF_EXPORT u32 rf_rate_x10(void)        { return g_rf.rate_x10; }
RF_EXPORT u32 rf_best_rate_x10(void)   { return g_rf.best_rate_x10; }
RF_EXPORT u32 rf_farm_mode(void)       { return g_rf.farm_mode; }
RF_EXPORT u32 rf_upg_level(u32 kind)   {
    if (kind == 0u) return g_rf.upg_speed;
    if (kind == 1u) return g_rf.upg_fade;
    if (kind == 2u) return g_rf.upg_cap;
    if (kind == 3u) return g_rf.upg_gyro;
    if (kind == 4u) return g_rf.upg_lidar;
    if (kind == 5u) return g_rf.upg_cooler;
    return 0u;
}
RF_EXPORT u32 rf_stress(void)          { return g_rf.stress; }
RF_EXPORT void rf_relax(u32 amount)    { ref_relax(&g_rf, amount); }
RF_EXPORT u32 rf_last_moved(void)      { return g_rf.last_moved; }
RF_EXPORT u32 rf_scan_mask(void)       { return ref_scan_mask(&g_rf); }
RF_EXPORT u32 rf_glitch_bumps(void)    { return g_rf.glitch_bumps; }
RF_EXPORT u32 rf_glitch_at(u32 idx)    {
    u32 base = (g_rf.farm_mode && g_rf.bank_unlocked) ? (g_rf.active_bank * REF_CELLS) : 0u;
    return (idx < REF_CELLS) ? (u32)g_rf.glitch[base + idx] : 0u;
}
RF_EXPORT u32 rf_upg_cost(u32 kind)    { return ref_upgrade_cost(&g_rf, kind); }
RF_EXPORT u32 rf_buy_upg(u32 kind)     { return ref_buy_upgrade(&g_rf, kind); }
RF_EXPORT u32 rf_neon_get(void)        { return g_rf.neon_mode; }
RF_EXPORT void rf_neon_set(u32 v)      { g_rf.neon_mode = v ? 1u : 0u; }

/* New 4-branch skill tree, multi-bank, Core 1, telemetry, events & dry-run exports */
RF_EXPORT u32  rf_buy_bank(void)        { return ref_buy_bank(&g_rf); }
RF_EXPORT u32  rf_bank_unlocked(void)   { return g_rf.bank_unlocked; }
RF_EXPORT u32  rf_active_bank(void)     { return g_rf.active_bank; }
RF_EXPORT void rf_set_bank(u32 b)       { if (g_rf.bank_unlocked) g_rf.active_bank = b & 1u; }
RF_EXPORT u32  rf_buy_core1(void)       { return ref_buy_core1(&g_rf); }
RF_EXPORT u32  rf_core1_unlocked(void)  { return g_rf.core1_unlocked; }
RF_EXPORT u32  rf_core1_mode(void)      { return g_rf.core1_mode; }
RF_EXPORT void rf_set_core1_mode(u32 m) { g_rf.core1_mode = m & 1u; }
RF_EXPORT u32  rf_c1_x(void)            { return g_rf.c1_x; }
RF_EXPORT u32  rf_c1_y(void)            { return g_rf.c1_y; }
RF_EXPORT u32  rf_c1_dir(void)          { return g_rf.c1_dir; }
RF_EXPORT u32  rf_buy_reroll(void)      { return ref_buy_reroll(&g_rf); }

RF_EXPORT u32  rf_total_mines(void)     { return g_rf.total_mines; }
RF_EXPORT u32  rf_wasted_mines(void)    { return g_rf.wasted_mines; }
RF_EXPORT u32  rf_dud_hits(void)        { return g_rf.dud_hits; }
RF_EXPORT u32  rf_cycle_num(void)       { return g_rf.cycle_num ? g_rf.cycle_num : 1u; }
RF_EXPORT u32  rf_cycle_ticks(void)     { return g_rf.cycle_ticks; }
RF_EXPORT u32  rf_cycle_cleared(void)   { return g_rf.cycle_clear_flash; }
RF_EXPORT u32  rf_last_cycle_payout(void) { return g_rf.last_cycle_payout; }
RF_EXPORT u32  rf_last_cycle_eff(void)  { return g_rf.last_cycle_eff; }
RF_EXPORT u32  rf_last_cycle_ticks(void){ return g_rf.last_cycle_ticks; }
RF_EXPORT u32  rf_cycle_lit(void) {
    u32 base = bank_base(&g_rf), total = g_rf.w * g_rf.h, lit = 0u;
    for (u32 i = 0u; i < total; i++) {
        u32 ci = base + i;
        if (g_rf.ore[ci] != ORE_DUD && !g_rf.glitch[ci] && g_rf.ttl[ci] > 0u) lit++;
    }
    return lit;
}
RF_EXPORT u32  rf_cycle_total(void) {
    u32 base = bank_base(&g_rf), total = g_rf.w * g_rf.h, rep = 0u;
    for (u32 i = 0u; i < total; i++) {
        u32 ci = base + i;
        if (g_rf.ore[ci] != ORE_DUD && !g_rf.glitch[ci]) rep++;
    }
    return rep;
}
RF_EXPORT u32  rf_rich_harvests(void)   { return g_rf.rich_harvests; }
RF_EXPORT u32  rf_line_hits(u32 idx)    { return idx < REF_MAX_PROG ? g_rf.line_hits[idx] : 0u; }
RF_EXPORT u32  rf_ev_cell(void)         { return g_rf.ev_cell; }
RF_EXPORT u32  rf_ev_kind(void)         { return g_rf.ev_kind; }
RF_EXPORT i32  rf_ev_val(void)          { return g_rf.ev_val; }
RF_EXPORT u32  rf_event_kind(void)      { return g_rf.event_kind; }
RF_EXPORT u32  rf_event_ticks(void)     { return g_rf.event_ticks; }
RF_EXPORT u32  rf_event_row(void)       { return g_rf.event_row; }
RF_EXPORT u32  rf_irq_flash(void)       { return g_rf.irq_flash; }
RF_EXPORT u32  rf_ram_word(u32 idx)     { return idx < REF_RAM_WORDS ? g_rf.ram[idx] : 0u; }

RF_EXPORT u32 rf_dry_run(void) {
    return ref_dry_run_16(&g_rf, &g_dry_rate_x10, &g_dry_wasted, &g_dry_halted);
}
RF_EXPORT u32 rf_dry_rate_x10(void) { return g_dry_rate_x10; }
RF_EXPORT u32 rf_dry_wasted(void)   { return g_dry_wasted; }
RF_EXPORT u32 rf_dry_halted(void)   { return g_dry_halted; }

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
RF_EXPORT u32 rf_cell_ttl(u32 idx)  { return idx < REF_CELLS ? g_rf.ttl[bank_base(&g_rf) + idx] : 0u; }
RF_EXPORT u32 rf_cell_ore(u32 idx)  { return idx < REF_CELLS ? g_rf.ore[bank_base(&g_rf) + idx] : 0u; }
RF_EXPORT u32 rf_cell_val(u32 idx)  { return idx < REF_CELLS ? g_rf.ore_val[bank_base(&g_rf) + idx] : 0u; }
RF_EXPORT u32 rf_cell_hits(u32 idx) { return idx < REF_CELLS ? g_rf.tough_hits[bank_base(&g_rf) + idx] : 0u; }
RF_EXPORT u32 rf_cell_alpha(u32 idx){ return ref_cell_bloom_alpha(&g_rf, idx); }
RF_EXPORT u32 rf_cell_rad(u32 idx)  { return ref_cell_bloom_radius(&g_rf, idx); }
RF_EXPORT u32 rf_cell_pulse(u32 idx){ return ref_cell_pulse(&g_rf, idx); }
RF_EXPORT u32 rf_reg(u32 r)         { return r < 32u ? g_rf.regs[r] : 0u; }
RF_EXPORT void rf_set_reg(u32 r, u32 v) { if (r > 0u && r < 32u) g_rf.regs[r] = v; }
RF_EXPORT u32 rf_word(u32 idx)      { return idx < g_rf.prog_len ? (g_rf.arch_mode == RARCH_ARM64 ? ref_encode_arm64_word(&g_rf.prog[idx]) : g_rf.words[idx]) : 0u; }
RF_EXPORT u32 rf_instr_op(u32 idx)  { return idx < g_rf.prog_len ? g_rf.prog[idx].op : 0u; }
RF_EXPORT u32 rf_instr_rd(u32 idx)  { return idx < g_rf.prog_len ? g_rf.prog[idx].rd : 0u; }
RF_EXPORT u32 rf_instr_rs1(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].rs1 : 0u; }
RF_EXPORT u32 rf_instr_rs2(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].rs2 : 0u; }
RF_EXPORT i32 rf_instr_imm(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].imm : 0; }

RF_EXPORT u32 rf_sol_count(u32 level) { return ref_sol_len(level); }
RF_EXPORT u32 rf_fmt_instr(u32 idx, u32 with_real) {
    if (idx >= g_rf.prog_len) return 0u;
    return g_rf.arch_mode == RARCH_ARM64
        ? fmt_arm64_instr(g_rf_text, sizeof g_rf_text, &g_rf.prog[idx], with_real)
        : fmt_instr(g_rf_text, sizeof g_rf_text, &g_rf.prog[idx], with_real);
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

/* Peripheral Library ROM status exports (I2C Drill, SPI Scanner, UART Beacon) */
RF_EXPORT u32 rf_drill_unlocked(void) { return g_rf.drill_unlocked; }
RF_EXPORT u32 rf_drill_active(void)   { return g_rf.drill_active; }
RF_EXPORT u32 rf_spi_unlocked(void)   { return g_rf.spi_unlocked; }
RF_EXPORT u32 rf_spi_boost(void)      { return g_rf.spi_boost_ticks; }
RF_EXPORT u32 rf_uart_unlocked(void)  { return g_rf.uart_unlocked; }
RF_EXPORT u32 rf_beacon_ticks(void)   { return g_rf.beacon_ticks; }
RF_EXPORT u32 rf_lib_len(void)        { return g_rf.lib_len; }
RF_EXPORT u32 rf_fmt_lib(u32 idx) {
    if (idx >= g_rf.lib_len) return 0u;
    return fmt_instr(g_rf_text, sizeof g_rf_text, &g_rf.lib_prog[idx], 0u);
}

/* ARM64 (AArch64) Architecture Upgrade & Skill Tree exports */
RF_EXPORT u32 rf_arm64_unlocked(void)   { return g_rf.arm64_unlocked; }
RF_EXPORT u32 rf_arch_mode(void)        { return g_rf.arch_mode; }
RF_EXPORT u32 rf_set_arch(u32 a)        { return ref_set_arch(&g_rf, a); }
RF_EXPORT u32 rf_buy_arm64(void)        { return ref_buy_arm64(&g_rf); }
RF_EXPORT u32 rf_arm64_tier(void)       { return g_rf.arm64_tier; }
RF_EXPORT u32 rf_arm64_next_cost(void)  { return g_rf.arm64_tier + 1u < REF_ARM64_TIERS ? ref_arm64_tier_cost(g_rf.arm64_tier + 1u) : 0u; }
RF_EXPORT u32 rf_unlock_arm64_next(void){ return ref_unlock_arm64_next(&g_rf); }

/* Issue #53: Procedural music event ring WASM exports */
static RefMusEv g_rf_mus_cur;
RF_EXPORT u32 rf_mus_count(void)      { return g_rf.mus_count; }
RF_EXPORT u32 rf_mus_dropped(void)    { return g_rf.mus_dropped; }
RF_EXPORT u32 rf_mus_next(void)       { return ref_mus_pop(&g_rf, &g_rf_mus_cur); }
RF_EXPORT u32 rf_mus_ev_tick(void)    { return g_rf_mus_cur.tick; }
RF_EXPORT u32 rf_mus_ev_kind(void)    { return g_rf_mus_cur.kind; }
RF_EXPORT u32 rf_mus_ev_arg(void)     { return g_rf_mus_cur.arg; }
RF_EXPORT u32 rf_mus_health_pct(void) { return ref_mus_health_pct(&g_rf); }

/* --- Issue #60: Single-source Module Data Sheets & Economy WASM exports --- */
static u32 rf_put_str(const char *s) {
    Buf b = buf_init(g_rf_text, sizeof g_rf_text);
    if (s) buf_s(&b, s);
    return b.n;
}

RF_EXPORT u32 rf_mod_count(void) { return mod_count(); }
RF_EXPORT u32 rf_mod_slug(u32 tier) { return rf_put_str(mod_get(tier)->slug); }
RF_EXPORT u32 rf_mod_name(u32 tier) { return rf_put_str(mod_get(tier)->name); }
RF_EXPORT u32 rf_mod_skill(u32 tier) { return rf_put_str(mod_get(tier)->skill); }
RF_EXPORT u32 rf_mod_bus(u32 tier) { return rf_put_str(mod_get(tier)->bus); }
RF_EXPORT u32 rf_mod_purpose(u32 tier) { return rf_put_str(mod_get(tier)->purpose); }
RF_EXPORT u32 rf_mod_status_flags(u32 tier) { return rf_put_str(mod_get(tier)->status_flags); }
RF_EXPORT u32 rf_mod_electrical(u32 tier) { return rf_put_str(mod_get(tier)->electrical_notes); }
RF_EXPORT u32 rf_mod_tech(u32 tier) { return rf_put_str(mod_get(tier)->tech_details); }
RF_EXPORT u32 rf_mod_api_sig(u32 tier) { return rf_put_str(mod_get(tier)->api_sig); }
RF_EXPORT u32 rf_mod_call_ex(u32 tier) { return rf_put_str(mod_get(tier)->call_example); }
RF_EXPORT u32 rf_mod_driver(u32 tier) { return rf_put_str(mod_get(tier)->expanded_driver); }
RF_EXPORT u32 rf_mod_svg_pins(u32 tier) { return rf_put_str(mod_get(tier)->svg_pins); }
RF_EXPORT u32 rf_mod_svg_timing(u32 tier) { return rf_put_str(mod_get(tier)->svg_timing); }
RF_EXPORT u32 rf_mod_has_breakage(u32 tier) { return mod_get(tier)->has_breakage; }
RF_EXPORT u32 rf_mod_breakage_name(u32 tier) { return rf_put_str(mod_get(tier)->breakage_name); }
RF_EXPORT u32 rf_mod_breakage_desc(u32 tier) { return rf_put_str(mod_get(tier)->breakage_desc); }
RF_EXPORT u32 rf_mod_breakage_fix(u32 tier) { return rf_put_str(mod_get(tier)->breakage_fix); }
RF_EXPORT u32 rf_mod_breakage_due(u32 tier) { return mod_breakage_due(tier, g_rf.ticks, g_rf.seed_nonce + 0xB04107u); }
RF_EXPORT u32 rf_mod_nregs(u32 tier) { return mod_get(tier)->nregs; }
RF_EXPORT u32 rf_mod_reg_offset(u32 tier, u32 r) {
    const ModSheet *m = mod_get(tier);
    return r < m->nregs ? m->regs[r].offset : 0u;
}
RF_EXPORT u32 rf_mod_reg_name(u32 tier, u32 r) {
    const ModSheet *m = mod_get(tier);
    return r < m->nregs ? rf_put_str(m->regs[r].name) : 0u;
}
RF_EXPORT u32 rf_mod_reg_rw(u32 tier, u32 r) {
    const ModSheet *m = mod_get(tier);
    return r < m->nregs ? rf_put_str(m->regs[r].rw) : 0u;
}
RF_EXPORT u32 rf_mod_reg_bits(u32 tier, u32 r) {
    const ModSheet *m = mod_get(tier);
    return r < m->nregs ? rf_put_str(m->regs[r].bits) : 0u;
}
RF_EXPORT u32 rf_mod_reg_desc(u32 tier, u32 r) {
    const ModSheet *m = mod_get(tier);
    return r < m->nregs ? rf_put_str(m->regs[r].desc) : 0u;
}
RF_EXPORT double rf_mod_econ_cost(u32 tier) {
    if (tier < 1u || tier > MOD_COUNT) return k_econ_tier_cost[0];
    return k_econ_tier_cost[tier - 1u];
}

/* --- Issue #61: Player Functions, Macros, Test Bench & Calling-Convention Coach WASM exports --- */
static RefLib g_rf_ulib;
static RefBenchResult g_rf_bench;
static char g_rf_name_in[32];

RF_EXPORT u32 rf_ulib_name_ptr(void) { return (u32)(uintptr_t)g_rf_name_in; }
RF_EXPORT void rf_ulib_init(void) { ref_lib_init(&g_rf_ulib); }
RF_EXPORT u32 rf_ulib_count(void) { return g_rf_ulib.func_count; }
RF_EXPORT i32 rf_ulib_create(u32 kind, u32 nargs, u32 ret) {
    g_rf_name_in[15] = '\0';
    return ref_lib_create(&g_rf_ulib, g_rf_name_in, (u8)kind, (u8)nargs, (u8)ret);
}
RF_EXPORT u32 rf_ulib_delete(u32 slot) { return ref_lib_delete(&g_rf_ulib, slot); }
RF_EXPORT u32 rf_ulib_kind(u32 slot) { return slot < REF_MAX_FUNCS ? g_rf_ulib.funcs[slot].kind : 0u; }
RF_EXPORT u32 rf_ulib_nargs(u32 slot) { return slot < REF_MAX_FUNCS ? g_rf_ulib.funcs[slot].nargs : 0u; }
RF_EXPORT u32 rf_ulib_ret(u32 slot) { return slot < REF_MAX_FUNCS ? g_rf_ulib.funcs[slot].ret : 0u; }
RF_EXPORT u32 rf_ulib_len(u32 slot) { return slot < REF_MAX_FUNCS ? g_rf_ulib.funcs[slot].len : 0u; }
RF_EXPORT u32 rf_ulib_name(u32 slot) {
    return slot < REF_MAX_FUNCS ? rf_put_str(g_rf_ulib.funcs[slot].name) : 0u;
}
RF_EXPORT u32 rf_ulib_arg_name(u32 slot, u32 a) {
    return (slot < REF_MAX_FUNCS && a < 4u) ? rf_put_str(g_rf_ulib.funcs[slot].arg_names[a]) : 0u;
}
RF_EXPORT u32 rf_ulib_set_arg_name(u32 slot, u32 a) {
    g_rf_name_in[11] = '\0';
    return ref_lib_set_arg_name(&g_rf_ulib, slot, a, g_rf_name_in);
}
RF_EXPORT u32 rf_ulib_clear_ops(u32 slot) {
    if (slot >= REF_MAX_FUNCS || g_rf_ulib.funcs[slot].kind == RFUNC_NONE) return 0u;
    g_rf_ulib.funcs[slot].len = 0u;
    return 1u;
}
RF_EXPORT u32 rf_ulib_push_op(u32 slot, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (slot >= REF_MAX_FUNCS || g_rf_ulib.funcs[slot].kind == RFUNC_NONE) return 0u;
    RFunc *f = &g_rf_ulib.funcs[slot];
    if (f->len >= REF_FUNC_MAX_OPS) return 0u;
    RefInstr ins = { (u8)op, (u8)rd, (u8)rs1, (u8)rs2, (i16)imm };
    f->ops[f->len] = ins;
    f->words[f->len] = ref_encode_word(&ins);
    f->len++;
    return f->len;
}
RF_EXPORT u32 rf_ulib_word(u32 slot, u32 idx) {
    return (slot < REF_MAX_FUNCS && idx < g_rf_ulib.funcs[slot].len) ? g_rf_ulib.funcs[slot].words[idx] : 0u;
}
RF_EXPORT u32 rf_ulib_fmt_op(u32 slot, u32 idx) {
    if (slot >= REF_MAX_FUNCS || idx >= g_rf_ulib.funcs[slot].len) return 0u;
    return fmt_instr(g_rf_text, sizeof g_rf_text, &g_rf_ulib.funcs[slot].ops[idx], 0u);
}
RF_EXPORT u32 rf_ulib_link_main(void) {
    return ref_lib_link(&g_rf_ulib, g_rf.prog, g_rf.prog_len);
}
RF_EXPORT u32 rf_ulib_main_expanded_len(void) { return g_rf_ulib.main_expanded_len; }
RF_EXPORT u32 rf_ulib_linked_len(void) { return g_rf_ulib.linked_len; }
RF_EXPORT u32 rf_ulib_linked_word(u32 idx) {
    return idx < g_rf_ulib.linked_len ? g_rf_ulib.linked_words[idx] : 0u;
}
RF_EXPORT u32 rf_ulib_fmt_linked(u32 idx) {
    if (idx >= g_rf_ulib.linked_len) return 0u;
    return fmt_instr(g_rf_text, sizeof g_rf_text, &g_rf_ulib.linked_ops[idx], 0u);
}
RF_EXPORT u32 rf_ulib_bench_run(u32 slot, u32 a0, u32 a1, u32 a2, u32 a3) {
    ref_lib_bench_run(&g_rf_ulib, slot, a0, a1, a2, a3, 2000u, &g_rf_bench);
    return g_rf_bench.ok;
}
RF_EXPORT u32 rf_ulib_bench_a0(void)      { return g_rf_bench.ret_a0; }
RF_EXPORT u32 rf_ulib_bench_cycles(void)  { return g_rf_bench.cycles; }
RF_EXPORT u32 rf_ulib_bench_changed(void) { return g_rf_bench.changed_mask; }
RF_EXPORT u32 rf_ulib_coach_flags(void)   { return g_rf_ulib.coach_flags; }
RF_EXPORT u32 rf_ulib_coach_msg(void)     { return rf_put_str(g_rf_ulib.coach_msg); }

/* --- Hovering Recon Drone State Machine & Run-Locked Rescramble WASM exports --- */
RF_EXPORT u32  rf_recon_start(void)        { return ref_recon_start(&g_rf); }
RF_EXPORT u32  rf_recon_step(u32 n)        { return ref_recon_step(&g_rf, n); }
RF_EXPORT u32  rf_recon_phase(void)        { return g_rf.recon.phase; }
RF_EXPORT u32  rf_recon_x(void)            { return g_rf.recon.x; }
RF_EXPORT u32  rf_recon_y(void)            { return g_rf.recon.y; }
RF_EXPORT u32  rf_recon_scanned(void)      { return g_rf.recon.scanned; }
RF_EXPORT u32  rf_recon_total(void)        { return g_rf.recon.total; }
RF_EXPORT u32  rf_recon_locked(void)       { return g_rf.recon.locked; }
RF_EXPORT u32  rf_recon_seed(void)         { return g_rf.recon.seed; }
RF_EXPORT u32  rf_recon_cell(u32 idx)      { return idx < REF_CELLS ? (u32)g_rf.recon.grid[idx] : 0xFFu; }
RF_EXPORT void rf_rescramble(void)         { ref_rescramble(&g_rf); }
RF_EXPORT u32  rf_seed_nonce(void)         { return g_rf.seed_nonce; }
RF_EXPORT void rf_set_spi_unlocked(u32 v)  { g_rf.spi_unlocked = v ? 1u : 0u; }
