/* BURNOUT: EMP Memory Tree, Real RV32I Region VM, Step Budget & Unlock Tree (Issues #69, #74).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, fixed arrays, compiled into web/refresh.wasm. */
#include "mem_tree.h"

#ifdef __wasm__
#define MT_EXPORT __attribute__((visibility("default")))
#else
#define MT_EXPORT
#endif

static u32 popcnt32(u32 v) {
    u32 c = 0u;
    while (v) { c += v & 1u; v >>= 1u; }
    return c;
}

/* 17-node DRAM-to-CPU hierarchy */
static const MemNode k_nodes[MT_MAX_NODES] = {
    /* 0 */ {  0, -1, MT_CTRL,  0u, 0u,    0x00000000u, 0x0003FFFFu, -1, "Memory Controller", "System address router", 0 },
    /* 1 */ {  1,  0, MT_CHAN, 16u, 1u,    0x00000000u, 0x0000FFFFu, -1, "Channel 0",         "Primary DRAM channel", 0 },
    /* 2 */ {  2,  1, MT_DIMM, 15u, 1u,    0x00000000u, 0x00007FFFu, -1, "DIMM 0",            "Slot A 512 MiB module", 0 },
    /* 3 */ {  3,  2, MT_RANK, 14u, 1u,    0x00000000u, 0x00003FFFu, -1, "Rank 0",            "Front die rank", 0 },
    /* 4 */ {  4,  3, MT_CHIP, 13u, 1u,    0x00000000u, 0x00001FFFu, -1, "Chip 0",            "DRAM die U0", 0 },
    /* 5 */ {  5,  4, MT_BG,   12u, 1u,    0x00000000u, 0x00000FFFu, -1, "Bank Group 0",      "Fast local bank group", 0 },
    /* 6 */ {  6,  5, MT_BANK,  8u, 3u,    0x00000000u, 0x000000FFu,  0, "Bank 0 · Single Bit",   "1-bit boot latch", "rv_xori" },
    /* 7 */ {  7,  5, MT_BANK,  8u, 3u,    0x00000100u, 0x000001FFu,  1, "Bank 0 · Nibble Row",   "4-bit bus mask", "rv_andi" },
    /* 8 */ {  8,  5, MT_BANK,  8u, 3u,    0x00000200u, 0x000002FFu,  2, "Bank 0 · Byte Row",     "8-bit control byte", "rv_ori" },
    /* 9 */ {  9,  5, MT_BANK,  8u, 3u,    0x00000300u, 0x000003FFu,  3, "Bank 0 · Word 0",       "32-bit aligned word", "rv_srli" },
    /*10 */ { 10,  4, MT_BANK, 12u, 3u,    0x00001000u, 0x000010FFu,  4, "Bank 1 · L-Shape Cache","4×32 two-stride L-line", "rv_bne" },
    /*11 */ { 11,  3, MT_BANK, 12u, 3u,    0x00002000u, 0x000020FFu,  5, "Bank 2 · Ring Buffer",  "8×32 wrap perimeter", "rv_andi" },
    /*12 */ { 12,  2, MT_L2,   14u, 3u,    0x00004000u, 0x00004FFFu,  6, "L2 Cache · Hole Page",  "16×32 bitmap skip", "rv_bne" },
    /*13 */ { 13,  1, MT_L2,   15u, 3u,    0x00008000u, 0x00008FFFu,  7, "L2 Heap · Spare Remap", "32×32 remapped rows", "rv_jal" },
    /*14 */ { 14,  0, MT_L1_FB,16u, 3u,    0x00010000u, 0x0001FFFFu,  8, "L1 Framebuffer",        "16×16 live pixel emblem", "rv_xor" },
    /*15 */ { 15,  0, MT_REGS, 16u, 3u,    0x00020000u, 0x0002FFFFu,  9, "Main RAM Page (512 B)", "128×32 semantic zoom", "rv_lw" },
    /*16 */ { 16,  0, MT_CPU,  17u, 1u,    0x00030000u, 0x0003FFFFu, 10, "CPU Boot Core",         "Runs saved Library", "rv_ecall" }
};

/* 11-region size ladder with exponential power-up costs, joined Drone tier & Unlock Tree gates.
 * Note: Region 7 (rv_jal) maps to puzzle 26 (Ch2), matching core/skills.c. */
static const MemRegionSpec k_regions[MT_MAX_REGIONS] = {
    {  0,  6, FLT_FLIP,   RSH_ROW,     1u,  1u,    1u,    30u,     0u, 0u, (1u<<0),         "Single Bit (1×1)",         "Flip bit 0 with xori a0, a0, 1 (works for 0→1 and 1→0).", "xori", 5u,  0u, 0u },
    {  1,  7, FLT_STUCK1, RSH_ROW,     1u,  4u,    1u,    60u,    80u, 1u, (1u<<1),         "Nibble Strip (1×4)",       "Clear stuck-at-1 bits with andi a0, a0, <GOOD mask>.",     "andi", 36u, 4u, 0u },
    {  2,  8, FLT_STUCK0, RSH_ROW,     1u,  8u,    1u,   120u,   200u, 2u, (1u<<2),         "Byte Strip (1×8)",         "Restore stuck-at-0 bits with ori a0, a0, <GOOD mask>.",    "ori",  36u, 4u, 0u },
    {  3,  9, FLT_SHIFT,  RSH_ROW,     1u, 32u,    1u,   250u,   500u, 3u, (1u<<3),         "Aligned Word (1×32)",      "Realign shifted bits with srli a0, a0, <shift amount>.",   "srli", 37u, 4u, 0u },
    {  4, 10, FLT_STUCK1, RSH_LSHAPE,  4u, 32u,   34u,   550u,  1200u, 4u, (1u<<4)|(1u<<5), "L-Shape Cache (4×32)",     "Walk 4 words with lw/sw + and + slli + bne.",              "bne",  27u, 2u, 0u },
    {  5, 11, FLT_STUCK1, RSH_RING,    8u, 32u,   66u,  1100u,  2800u, 5u, (1u<<5),         "Ring Buffer (8×32)",       "Wrap perimeter with andi 7 + lw/sw + blt.",                "lw",   41u, 5u, 0u },
    {  6, 12, FLT_MIXED,  RSH_HOLES,  16u, 32u,  153u,  2400u,  6500u, 6u, (1u<<6),         "Hole Page (16×32)",        "Read HOLE(gp), skip holes with bne, fix with xor.",        "xor",  30u, 2u, 0x2492u },
    {  7, 13, FLT_MIXED,  RSH_REMAP,  32u, 32u,  419u,  5000u, 15000u, 7u, (1u<<7),         "Spare-Row Remap (32×32)",  "Read REMAP(gp), wrap with andi 31, call jal helper.",      "jal",  26u, 2u, 0u },
    {  8, 14, FLT_FLIP,   RSH_FB,     16u, 16u,  130u, 11000u, 35000u, 8u, (1u<<8),         "L1 Framebuffer (16×16)",   "Loop 16 rows with xor syndrome to reveal emblem.",         "xor",  30u, 2u, 0u },
    {  9, 15, FLT_MIXED,  RSH_DMA,   128u, 32u, 1154u, 24000u, 80000u, 9u, (1u<<9),         "Main RAM Block (128×32)",  "Sweep 128 words (512 B) with lw/sw + xor + blt.",          "lw",   41u, 5u, 0u },
    { 10, 16, FLT_MIXED,  RSH_BOOT,    1u, 32u,    1u, 50000u,     0u, 9u, (1u<<9),         "CPU Boot Core",            "Repair all 10 memory regions to boot the CPU.",            "ecall",57u, 8u, 0u }
};

/* Unified Unlock Tree (TFWR-style n/n cards, exponential byte costs, single currency: recovered_bytes) */
static const MtUnlockNode k_unlocks[MT_MAX_UNLOCKS] = {
    { 0, -1, 1u, 0u,  5u,     0u, (1u<<MTOP_XORI)|(1u<<MTOP_LI)|(1u<<MTOP_ADDI), "rv_xori",  "⚡", "xori / li",    "Starter: adds xori, li, addi to palette" },
    { 1,  0, 1u, 4u, 36u,    50u, (1u<<MTOP_ANDI)|(1u<<MTOP_AND),                "rv_andi",  "🎭", "andi / and",   "adds andi & and (clear stuck-1 & masks)" },
    { 2,  1, 1u, 4u, 36u,   140u, (1u<<MTOP_ORI)|(1u<<MTOP_OR),                  "rv_ori",   "🔧", "ori / or",     "adds ori & or (restore stuck-0 bits)" },
    { 3,  2, 1u, 4u, 37u,   360u, (1u<<MTOP_SRLI)|(1u<<MTOP_SLLI),               "rv_srli",  "⇄",  "srli / slli",  "adds srli & slli (shifts & stride math)" },
    { 4,  3, 1u, 2u, 27u,   900u, (1u<<MTOP_BNE)|(1u<<MTOP_BLT)|(1u<<MTOP_BEQ)|(1u<<MTOP_BGE), "rv_bne", "🔁", "bne / blt", "adds branch loops & bounds checks" },
    { 5,  4, 1u, 5u, 41u,  1800u, (1u<<MTOP_LW)|(1u<<MTOP_SW),                   "rv_lw",    "💾", "lw / sw",      "adds memory load/store MMIO access" },
    { 6,  5, 1u, 2u, 30u,  4200u, (1u<<MTOP_XOR)|(1u<<MTOP_ADD)|(1u<<MTOP_SUB),  "rv_xor",   "⊕",  "xor / add",    "adds xor syndrome & register arithmetic" },
    { 7,  6, 1u, 2u, 26u,  9500u, (1u<<MTOP_JAL)|(1u<<MTOP_JALR),                "rv_jal",   "📞", "jal / ret",    "adds callable functions & Library calls" },
    { 8,  7, 2u, 6u, 46u, 22000u, 0u,                                             "ext_v",    "🚀", "SIMD Buffer",  "+10% step budget headroom per level" },
    { 9,  8, 1u, 9u, 62u, 50000u, 0u,                                             "ref_t20",  "🖥️", "DMA Boot Bus", "arms mainframe CPU boot sequence" }
};

/* 16x16 Framebuffer emblem (Burnout PCB spider-core icon) */
static const u16 k_fb_art[16] = {
    0x0000u, 0x0FF0u, 0x1FF8u, 0x3C3Cu,
    0x781Eu, 0x73CEu, 0x67E6u, 0x67E6u,
    0x67E6u, 0x67E6u, 0x73CEu, 0x781Eu,
    0x3C3Cu, 0x1FF8u, 0x0FF0u, 0x0000u
};

/* Register constants for reference programs */
#define R_X0 0u
#define R_RA 1u
#define R_GP 3u
#define R_T0 5u
#define R_T1 6u
#define R_T2 7u
#define R_T3 28u
#define R_A0 10u
#define R_A1 11u

/* Verified real RV32I reference programs for Regions 0..9 (including quiz step variants for R1..R3) */
static const MtInstr k_ref0[]   = { { MTOP_XORI, R_A0, R_A0, 0, 1 } };
static const MtInstr k_ref1[]   = { { MTOP_ANDI, R_A0, R_A0, 0, 5 } };
static const MtInstr k_ref1_1[] = { { MTOP_ANDI, R_A0, R_A0, 0, 10 } };
static const MtInstr k_ref1_2[] = { { MTOP_ANDI, R_A0, R_A0, 0, 3 } };
static const MtInstr k_ref2[]   = { { MTOP_ORI,  R_A0, R_A0, 0, 0xA5 } };
static const MtInstr k_ref2_1[] = { { MTOP_ORI,  R_A0, R_A0, 0, 0x5A } };
static const MtInstr k_ref2_2[] = { { MTOP_ORI,  R_A0, R_A0, 0, 0xC3 } };
static const MtInstr k_ref3[]   = { { MTOP_SRLI, R_A0, R_A0, 0, 2 } };
static const MtInstr k_ref3_1[] = { { MTOP_SRLI, R_A0, R_A0, 0, 1 } };
static const MtInstr k_ref3_2[] = { { MTOP_SRLI, R_A0, R_A0, 0, 3 } };

static const MtInstr k_ref4[] = {
    { MTOP_LI,   R_T0, 0,    0,    0 },
    { MTOP_LW,   R_T3, R_GP, 0,    MT_MMIO_ROWS },
    { MTOP_SW,   0,    R_GP, R_T0, MT_MMIO_ROW },
    { MTOP_LW,   R_A0, R_GP, 0,    MT_MMIO_BAD },
    { MTOP_LW,   R_A1, R_GP, 0,    MT_MMIO_GOOD },
    { MTOP_AND,  R_A0, R_A0, R_A1, 0 },
    { MTOP_SW,   0,    R_GP, R_A0, MT_MMIO_BAD },
    { MTOP_SLLI, R_T2, R_T0, 0,    0 },
    { MTOP_ADDI, R_T0, R_T0, 0,    1 },
    { MTOP_BNE,  0,    R_T0, R_T3, -7 }
};

static const MtInstr k_ref5[] = {
    { MTOP_LI,   R_T0, 0,    0,    0 },
    { MTOP_LW,   R_T3, R_GP, 0,    MT_MMIO_ROWS },
    { MTOP_ANDI, R_T1, R_T0, 0,    7 },
    { MTOP_SW,   0,    R_GP, R_T1, MT_MMIO_ROW },
    { MTOP_LW,   R_A0, R_GP, 0,    MT_MMIO_BAD },
    { MTOP_LW,   R_A1, R_GP, 0,    MT_MMIO_GOOD },
    { MTOP_AND,  R_A0, R_A0, R_A1, 0 },
    { MTOP_SW,   0,    R_GP, R_A0, MT_MMIO_BAD },
    { MTOP_ADDI, R_T0, R_T0, 0,    1 },
    { MTOP_BLT,  0,    R_T0, R_T3, -7 }
};

static const MtInstr k_ref6[] = {
    { MTOP_LI,   R_T0, 0,    0,    0 },
    { MTOP_LW,   R_T3, R_GP, 0,    MT_MMIO_ROWS },
    { MTOP_SW,   0,    R_GP, R_T0, MT_MMIO_ROW },
    { MTOP_LW,   R_T1, R_GP, 0,    MT_MMIO_HOLE },
    { MTOP_ANDI, R_T1, R_T1, 0,    1 },
    { MTOP_BNE,  0,    R_T1, R_X0, 6 },
    { MTOP_LW,   R_A0, R_GP, 0,    MT_MMIO_BAD },
    { MTOP_LW,   R_A1, R_GP, 0,    MT_MMIO_GOOD },
    { MTOP_XOR,  R_T2, R_A0, R_A1, 0 },
    { MTOP_XOR,  R_A0, R_A0, R_T2, 0 },
    { MTOP_SW,   0,    R_GP, R_A0, MT_MMIO_BAD },
    { MTOP_ADDI, R_T0, R_T0, 0,    1 },
    { MTOP_BLT,  0,    R_T0, R_T3, -10 }
};

static const MtInstr k_ref7[] = {
    { MTOP_LI,   R_T0, 0,    0,    0 },
    { MTOP_LW,   R_T3, R_GP, 0,    MT_MMIO_ROWS },
    { MTOP_SW,   0,    R_GP, R_T0, MT_MMIO_ROW },
    { MTOP_LW,   R_T1, R_GP, 0,    MT_MMIO_REMAP },
    { MTOP_ANDI, R_T1, R_T1, 0,    31 },
    { MTOP_SW,   0,    R_GP, R_T1, MT_MMIO_ROW },
    { MTOP_JAL,  R_RA, 0,    0,    4 },  /* call helper at PC=10 */
    { MTOP_ADDI, R_T0, R_T0, 0,    1 },
    { MTOP_BNE,  0,    R_T0, R_T3, -6 }, /* loop to PC=2 */
    { MTOP_JAL,  R_X0, 0,    0,    7 },  /* jump to PC=16 (done) */
    /* helper @ PC=10 */
    { MTOP_LW,   R_A0, R_GP, 0,    MT_MMIO_BAD },
    { MTOP_LW,   R_A1, R_GP, 0,    MT_MMIO_GOOD },
    { MTOP_XOR,  R_T2, R_A0, R_A1, 0 },
    { MTOP_XOR,  R_A0, R_A0, R_T2, 0 },
    { MTOP_SW,   0,    R_GP, R_A0, MT_MMIO_BAD },
    { MTOP_JALR, R_X0, R_RA, 0,    0 }
};

static const MtInstr k_ref8[] = {
    { MTOP_LI,   R_T0, 0,    0,    0 },
    { MTOP_LW,   R_T3, R_GP, 0,    MT_MMIO_ROWS },
    { MTOP_SW,   0,    R_GP, R_T0, MT_MMIO_ROW },
    { MTOP_LW,   R_A0, R_GP, 0,    MT_MMIO_BAD },
    { MTOP_LW,   R_A1, R_GP, 0,    MT_MMIO_GOOD },
    { MTOP_XOR,  R_T2, R_A0, R_A1, 0 },
    { MTOP_XOR,  R_A0, R_A0, R_T2, 0 },
    { MTOP_SW,   0,    R_GP, R_A0, MT_MMIO_BAD },
    { MTOP_ADDI, R_T0, R_T0, 0,    1 },
    { MTOP_BNE,  0,    R_T0, R_T3, -7 }
};

static const MtInstr k_ref9[] = {
    { MTOP_LI,   R_T0, 0,    0,    0 },
    { MTOP_LW,   R_T3, R_GP, 0,    MT_MMIO_ROWS },
    { MTOP_SLLI, R_T1, R_T0, 0,    0 },
    { MTOP_SW,   0,    R_GP, R_T1, MT_MMIO_ROW },
    { MTOP_LW,   R_A0, R_GP, 0,    MT_MMIO_BAD },
    { MTOP_LW,   R_A1, R_GP, 0,    MT_MMIO_GOOD },
    { MTOP_XOR,  R_T2, R_A0, R_A1, 0 },
    { MTOP_XOR,  R_A0, R_A0, R_T2, 0 },
    { MTOP_SW,   0,    R_GP, R_A0, MT_MMIO_BAD },
    { MTOP_ADDI, R_T0, R_T0, 0,    1 },
    { MTOP_BLT,  0,    R_T0, R_T3, -8 }
};

const MtInstr *mt_ref_prog(u32 rid, u32 *out_len) {
    static const MtInstr *const tbl[10] = {
        k_ref0, k_ref1, k_ref2, k_ref3, k_ref4,
        k_ref5, k_ref6, k_ref7, k_ref8, k_ref9
    };
    static const u32 lens[10] = {
        (u32)(sizeof k_ref0 / sizeof k_ref0[0]),
        (u32)(sizeof k_ref1 / sizeof k_ref1[0]),
        (u32)(sizeof k_ref2 / sizeof k_ref2[0]),
        (u32)(sizeof k_ref3 / sizeof k_ref3[0]),
        (u32)(sizeof k_ref4 / sizeof k_ref4[0]),
        (u32)(sizeof k_ref5 / sizeof k_ref5[0]),
        (u32)(sizeof k_ref6 / sizeof k_ref6[0]),
        (u32)(sizeof k_ref7 / sizeof k_ref7[0]),
        (u32)(sizeof k_ref8 / sizeof k_ref8[0]),
        (u32)(sizeof k_ref9 / sizeof k_ref9[0])
    };
    if (rid >= 10u) {
        if (out_len) *out_len = 0u;
        return 0;
    }
    if (out_len) *out_len = lens[rid];
    return tbl[rid];
}

const MtInstr *mt_ref_prog_step(u32 rid, u32 step, u32 *out_len) {
    if (rid == 1u) {
        if (out_len) *out_len = 1u;
        if (step == 1u) return k_ref1_1;
        if (step >= 2u) return k_ref1_2;
        return k_ref1;
    }
    if (rid == 2u) {
        if (out_len) *out_len = 1u;
        if (step == 1u) return k_ref2_1;
        if (step >= 2u) return k_ref2_2;
        return k_ref2;
    }
    if (rid == 3u) {
        if (out_len) *out_len = 1u;
        if (step == 1u) return k_ref3_1;
        if (step >= 2u) return k_ref3_2;
        return k_ref3;
    }
    return mt_ref_prog(rid, out_len);
}

u32 mt_node_count(void) { return MT_MAX_NODES; }
const MemNode *mt_node_get(u32 id) { return (id < MT_MAX_NODES) ? &k_nodes[id] : &k_nodes[0]; }
u32 mt_region_count(void) { return MT_MAX_REGIONS; }
const MemRegionSpec *mt_region_get(u32 rid) { return (rid < MT_MAX_REGIONS) ? &k_regions[rid] : &k_regions[0]; }

u32 mt_region_quiz_total(u32 rid) {
    if (rid < 4u) return 3u;
    if (rid < 10u) return 2u;
    return 1u;
}

u32 mt_region_budget(u32 rid) {
    u32 par = mt_region_get(rid)->par;
    u32 slack = (par + 3u) / 4u;
    if (slack < 2u) slack = 2u;
    return par + slack;
}

u32 mt_calc_bounty(u32 base, u32 used, u32 budget, u32 par) {
    if (!budget || used > budget) return 0u;
    u32 bounty = base + (base * (budget - used)) / budget;
    if (used <= par) bounty = (bounty * 3u) / 2u; /* +50% par bonus */
    return bounty;
}

u32 mt_unlock_count(void) { return MT_MAX_UNLOCKS; }
const MtUnlockNode *mt_unlock_get(u32 uid) { return (uid < MT_MAX_UNLOCKS) ? &k_unlocks[uid] : &k_unlocks[0]; }

u32 mt_can_buy_unlock(const MemTreeState *s, u32 uid) {
    if (!s || uid >= MT_MAX_UNLOCKS) return 0u;
    const MtUnlockNode *u = &k_unlocks[uid];
    if (s->unlock_lvl[uid] >= u->max_level) return 0u;
    if (u->parent >= 0 && s->unlock_lvl[(u32)u->parent] == 0u) return 0u;
    return s->recovered_bytes >= u->cost_bytes ? 1u : 0u;
}

u32 mt_buy_unlock(MemTreeState *s, u32 uid) {
    if (!mt_can_buy_unlock(s, uid)) return 0u;
    const MtUnlockNode *u = &k_unlocks[uid];
    s->recovered_bytes -= u->cost_bytes;
    s->unlock_lvl[uid]++;
    return 1u;
}

u32 mt_op_unlocked(const MemTreeState *s, u32 op) {
    if (!s || op >= MTOP_COUNT) return 0u;
    u32 mask = 0u;
    for (u32 i = 0u; i < MT_MAX_UNLOCKS; i++) {
        if (s->unlock_lvl[i] > 0u) mask |= k_unlocks[i].op_mask;
    }
    return (mask >> op) & 1u;
}

u32 mt_can_power_region(const MemTreeState *s, u32 rid, u32 drone_tier) {
    if (!s || rid >= 10u) return 0u;
    if ((s->powered_mask >> rid) & 1u) return 0u;
    if (rid > 0u && (((s->repaired_mask >> (rid - 1u)) & 1u) == 0u)) return 0u;
    const MemRegionSpec *sp = &k_regions[rid];
    if (drone_tier < sp->req_drone_tier) return 0u;
    for (u32 u = 0u; u < MT_MAX_UNLOCKS; u++) {
        if (((sp->req_unlock_mask >> u) & 1u) && s->unlock_lvl[u] == 0u) return 0u;
    }
    return s->recovered_bytes >= sp->power_cost ? 1u : 0u;
}

u32 mt_power_region(MemTreeState *s, u32 rid, u32 drone_tier) {
    if (!mt_can_power_region(s, rid, drone_tier)) return 0u;
    const MemRegionSpec *sp = &k_regions[rid];
    s->recovered_bytes -= sp->power_cost;
    s->powered_mask |= (1u << rid);
    return 1u;
}

u32 mt_complete_chapter(MemTreeState *s, u32 ch) {
    if (!s || ch >= 10u) return 0u;
    s->chapter_done_mask |= (1u << ch);
    return 1u;
}

void tree_addr_fields(u32 addr, u32 *ch, u32 *rank, u32 *bank, u32 *row, u32 *col) {
    if (ch)   *ch   = (addr >> 16) & 1u;
    if (rank) *rank = (addr >> 15) & 1u;
    if (bank) *bank = (addr >> 12) & 3u;
    if (row)  *row  = (addr >> 5)  & 0x7Fu;
    if (col)  *col  = addr & 0x1Fu;
}

u32 tree_decode(u32 addr, u8 out_path[MT_MAX_PATH]) {
    u32 leaf = 0u;
    u32 best_span = 0xFFFFFFFFu;
    for (u32 i = 0u; i < MT_MAX_NODES; i++) {
        if (addr >= k_nodes[i].addr_lo && addr <= k_nodes[i].addr_hi) {
            u32 span = k_nodes[i].addr_hi - k_nodes[i].addr_lo;
            if (span <= best_span) {
                best_span = span;
                leaf = i;
            }
        }
    }
    u8 rev[MT_MAX_PATH];
    u32 len = 0u;
    i32 cur = (i32)leaf;
    while (cur >= 0 && len < MT_MAX_PATH) {
        rev[len++] = (u8)cur;
        cur = k_nodes[cur].parent;
    }
    for (u32 i = 0u; i < len; i++) {
        out_path[i] = rev[len - 1u - i];
    }
    return len;
}

static u32 width_mask(u32 bits) {
    if (bits >= 32u) return 0xFFFFFFFFu;
    return (1u << bits) - 1u;
}

static u32 is_hole_row(u32 rid, u32 row) {
    if (rid >= MT_MAX_REGIONS || row >= 32u) return 0u;
    return (k_regions[rid].hole_mask >> row) & 1u;
}

/* Deterministic spare-row permutation for RSH_REMAP (bijection on 0..31) */
static u32 remap_row(u32 rid, u32 row, u32 rows) {
    if (rid >= MT_MAX_REGIONS || k_regions[rid].shape != RSH_REMAP || rows == 0u) return row;
    return (row ^ 5u) & (rows - 1u);
}

u32 mt_select_region(MemTreeState *s, u32 rid) {
    if (!s || rid >= MT_MAX_REGIONS) return 0u;
    const MemRegionSpec *sp = &k_regions[rid];
    s->active_region = rid;
    s->active_node = sp->node_id;
    s->cur_rows = sp->rows;
    s->cur_bits = sp->bits;
    s->parity_word = 0u;

    u32 mask = width_mask(sp->bits);
    u32 already = (s->repaired_mask >> rid) & 1u;
    u32 qstep = (rid < MT_MAX_REGIONS) ? (u32)s->quiz_step[rid] : 0u;
    u32 qtot = mt_region_quiz_total(rid);
    if (qstep >= qtot) qstep = qtot - 1u;

    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) {
        u32 g = 0u;
        if (rid == 0u)      g = (qstep & 1u) ? 0u : 1u;
        else if (rid == 1u) g = (qstep == 0u) ? 0x5u : (qstep == 1u ? 0xAu : 0x3u);
        else if (rid == 2u) g = (qstep == 0u) ? 0xA5u : (qstep == 1u ? 0x5Au : 0xC3u);
        else if (rid == 3u) g = (qstep == 0u) ? 0x12345678u : (qstep == 1u ? 0x0A5A3C1Eu : 0x013579BDu);
        else if (rid == 8u) g = (u32)k_fb_art[r & 15u];
        else                g = ((0xA55A1357u ^ (r * 0x01010101u) ^ (rid * 0x11111111u) ^ (qstep * 0x07070707u)) & mask);
        s->good[r] = g;
        if (already || is_hole_row(rid, r)) {
            s->bad[r] = g;
            continue;
        }
        if (rid == 0u) {
            s->bad[r] = g ^ 1u;
        } else if (rid == 1u) {
            s->bad[r] = 0xFu; /* stuck-at-1 bits; clear to match GOOD via andi */
        } else if (rid == 2u) {
            s->bad[r] = (qstep == 0u) ? 0x00u : (qstep == 1u ? 0x02u : 0x81u); /* stuck-at-0; restore via ori */
        } else if (sp->fault == FLT_STUCK1) {
            u32 stuck = (qstep == 0u) ? 0x3Cu : 0xC30u;
            s->bad[r] = (g | stuck) & mask;
        } else if (sp->fault == FLT_STUCK0) {
            u32 stuck = (qstep == 0u) ? 0x3Cu : 0xC30u;
            s->bad[r] = g & ~stuck;
        } else if (sp->fault == FLT_SHIFT) {
            u32 sh = (qstep == 0u) ? 2u : (qstep == 1u ? 1u : 3u);
            s->bad[r] = (g << sh) & mask;
        } else if (rid == 8u) {
            u32 pat = (qstep == 0u) ? ((r & 1u) ? 0x5555u : 0xAAAAu) : ((r & 1u) ? 0x3333u : 0xCCCCu);
            s->bad[r] = g ^ (pat & mask);
        } else {
            u32 syn = ((qstep == 0u ? 0x0F0F00F0u : 0x333300CCu) ^ (r * 0x00130029u)) & mask;
            if (!syn) syn = 1u;
            s->bad[r] = g ^ syn;
        }
    }
    return 1u;
}

void mt_load_ref_prog(MemTreeState *s, u32 rid) {
    if (!s) return;
    u32 n = 0u;
    u32 step = (rid < MT_MAX_REGIONS) ? (u32)s->quiz_step[rid] : 0u;
    const MtInstr *p = mt_ref_prog_step(rid, step, &n);
    if (!p || n > MT_MAX_PROG) { s->prog_len = 0u; return; }
    for (u32 i = 0u; i < n; i++) s->prog[i] = p[i];
    s->prog_len = n;
}

void mt_init(MemTreeState *s) {
    if (!s) return;
    { u8 *p = (u8 *)s; for (u32 i = 0u; i < (u32)sizeof *s; i++) p[i] = 0u; }
    s->unlock_lvl[0] = 1u; /* Starter: xori / li / addi unlocked from start */
    s->powered_mask = 1u;  /* Region 0 (Single Bit) is powered from start; R1..R9 require joined unlocks + bytes */
    s->prog_len = 0u;      /* Start empty — player writes their own RV32I solution */
    mt_select_region(s, 0u);
}

void mt_credit_drone_bytes(MemTreeState *s, u32 delta) {
    if (!s || delta == 0u) return;
    s->recovered_bytes += delta;
    s->total_bytes_earned += delta;
}

u32 mt_broken_bits_word(const MemTreeState *s, u32 row) {
    if (!s || row >= s->cur_rows || row >= MT_MAX_WORDS) return 0u;
    u32 mask = width_mask(s->cur_bits);
    return popcnt32((s->bad[row] ^ s->good[row]) & mask);
}

u32 mt_broken_bits_total(const MemTreeState *s) {
    if (!s) return 0u;
    u32 sum = 0u;
    for (u32 r = 0u; r < s->cur_rows && r < MT_MAX_WORDS; r++) {
        sum += mt_broken_bits_word(s, r);
    }
    return sum;
}

/* Execute a real RV32I program against the active region with unlock, power-up & budget enforcement */
u32 mt_run_program(MemTreeState *s, const MtInstr *prog, u32 len, MtRunResult *out) {
    MtRunResult res = { 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u };
    if (!s || !prog || len == 0u || len > MT_MAX_PROG || s->active_region >= 10u) {
        if (out) *out = res;
        return MT_RES_INCOMPLETE;
    }
    u32 rid = s->active_region;
    const MemRegionSpec *sp = &k_regions[rid];
    u32 mask = width_mask(sp->bits);
    u32 par = sp->par;
    u32 budget = mt_region_budget(rid);
    /* SIMD unlock grants +10% budget headroom per level */
    if (s->unlock_lvl[8] > 0u) {
        budget += (budget * s->unlock_lvl[8]) / 10u;
    }
    res.par = par;
    res.budget = budget;
    res.next_region = rid;

    /* Enforce both region power-up and per-opcode Unlock Tree gating */
    if (((s->powered_mask >> rid) & 1u) == 0u) {
        res.outcome = MT_RES_LOCKED;
        res.broken_left = mt_broken_bits_total(s);
        s->last_run = res;
        if (out) *out = res;
        return MT_RES_LOCKED;
    }
    for (u32 i = 0u; i < len; i++) {
        if (!mt_op_unlocked(s, prog[i].op)) {
            res.outcome = MT_RES_LOCKED;
            res.broken_left = mt_broken_bits_total(s);
            s->last_run = res;
            if (out) *out = res;
            return MT_RES_LOCKED;
        }
    }

    /* Run on a fresh working copy of the region's damaged words so replays & over-budget runs are clean */
    u32 work_bad[MT_MAX_WORDS];
    u32 saved_mask = s->repaired_mask;
    s->repaired_mask &= ~(1u << rid);
    mt_select_region(s, rid);
    s->repaired_mask = saved_mask;
    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) work_bad[r] = s->bad[r];

    u32 regs[32] = { 0u };
    regs[R_A0] = work_bad[0];
    regs[R_A1] = s->good[0];

    u32 cur_row = 0u;
    u32 pc = 0u;
    u32 used = 0u;
    u32 wrote_bad = 0u;
    u32 max_steps = budget + 64u; /* allow running slightly past budget so we can measure used > budget */

    while (pc < len && used < max_steps) {
        const MtInstr *in = &prog[pc];
        u32 next_pc = pc + 1u;
        u32 rd = in->rd & 31u, rs1 = in->rs1 & 31u, rs2 = in->rs2 & 31u;
        if (in->op < MTOP_COUNT) res.used_op_mask |= (1u << in->op);
        used++;

        switch (in->op) {
        case MTOP_LI:   regs[rd] = (u32)in->imm; break;
        case MTOP_ADDI: regs[rd] = regs[rs1] + (u32)in->imm; break;
        case MTOP_ADD:  regs[rd] = regs[rs1] + regs[rs2]; break;
        case MTOP_SUB:  regs[rd] = regs[rs1] - regs[rs2]; break;
        case MTOP_XORI: regs[rd] = regs[rs1] ^ (u32)in->imm; break;
        case MTOP_ANDI: regs[rd] = regs[rs1] & (u32)in->imm; break;
        case MTOP_ORI:  regs[rd] = regs[rs1] | (u32)in->imm; break;
        case MTOP_SLLI: regs[rd] = regs[rs1] << ((u32)in->imm & 31u); break;
        case MTOP_SRLI: regs[rd] = regs[rs1] >> ((u32)in->imm & 31u); break;
        case MTOP_XOR:  regs[rd] = regs[rs1] ^ regs[rs2]; break;
        case MTOP_AND:  regs[rd] = regs[rs1] & regs[rs2]; break;
        case MTOP_OR:   regs[rd] = regs[rs1] | regs[rs2]; break;
        case MTOP_LW:
            if (in->imm == MT_MMIO_BAD)         regs[rd] = cur_row < sp->rows ? work_bad[cur_row] : 0u;
            else if (in->imm == MT_MMIO_GOOD)   regs[rd] = cur_row < sp->rows ? s->good[cur_row] : 0u;
            else if (in->imm == MT_MMIO_ROW)    regs[rd] = cur_row;
            else if (in->imm == MT_MMIO_ROWS)   regs[rd] = sp->rows;
            else if (in->imm == MT_MMIO_PARITY) regs[rd] = s->parity_word;
            else if (in->imm == MT_MMIO_HOLE)   regs[rd] = is_hole_row(rid, cur_row);
            else if (in->imm == MT_MMIO_REMAP)  regs[rd] = remap_row(rid, cur_row, sp->rows);
            else if (in->imm == MT_MMIO_STRIDE) regs[rd] = (sp->shape == RSH_LSHAPE && cur_row >= (sp->rows / 2u)) ? 2u : 1u;
            break;
        case MTOP_SW:
            if (in->imm == MT_MMIO_BAD && cur_row < sp->rows) {
                work_bad[cur_row] = regs[rs2] & mask;
                wrote_bad = 1u;
            } else if (in->imm == MT_MMIO_ROW) {
                cur_row = sp->rows ? (regs[rs2] % sp->rows) : 0u;
            }
            break;
        case MTOP_BEQ:  if (regs[rs1] == regs[rs2]) next_pc = (u32)((i32)pc + in->imm); break;
        case MTOP_BNE:  if (regs[rs1] != regs[rs2]) next_pc = (u32)((i32)pc + in->imm); break;
        case MTOP_BLT:  if ((i32)regs[rs1] <  (i32)regs[rs2]) next_pc = (u32)((i32)pc + in->imm); break;
        case MTOP_BGE:  if ((i32)regs[rs1] >= (i32)regs[rs2]) next_pc = (u32)((i32)pc + in->imm); break;
        case MTOP_JAL:
            if (rd != 0u) regs[rd] = pc + 1u;
            next_pc = (u32)((i32)pc + in->imm);
            break;
        case MTOP_JALR: {
            u32 target = regs[rs1] + (u32)in->imm;
            if (rd != 0u) regs[rd] = pc + 1u;
            next_pc = target;
            break;
        }
        default: break;
        }
        regs[0] = 0u;
        pc = next_pc;
    }

    /* Single-word strip convenience: committing a0 allows 1-instruction par=1 solutions */
    if (sp->rows == 1u && !wrote_bad) {
        work_bad[0] = regs[R_A0] & mask;
    }

    /* Record exact program bitcode output for live UI feedback even on failure */
    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) s->last_out[r] = work_bad[r] & mask;
    s->last_out_a0 = regs[R_A0] & mask;
    s->last_out_valid = 1u;
    s->last_out_region = rid;

    u32 broken = 0u;
    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) {
        broken += popcnt32((work_bad[r] ^ s->good[r]) & mask);
    }
    res.used_ticks = used;
    res.broken_left = broken;

    if (broken > 0u) {
        res.outcome = (used > budget) ? MT_RES_OVER_BUDGET : MT_RES_INCOMPLETE;
        if (s->quiz_mistakes[rid] < 65535u) s->quiz_mistakes[rid]++;
        if (res.outcome == MT_RES_OVER_BUDGET && s->over_budget_streak[rid] < 255u) {
            s->over_budget_streak[rid]++;
        }
        /* Restore original state (no partial commit on failure) */
        mt_select_region(s, rid);
        s->last_run = res;
        if (out) *out = res;
        return res.outcome;
    }

    if (used > budget) {
        /* Over budget -> "not yet": no state change, no bytes, increments streak */
        res.outcome = MT_RES_OVER_BUDGET;
        if (s->quiz_mistakes[rid] < 65535u) s->quiz_mistakes[rid]++;
        if (s->over_budget_streak[rid] < 255u) s->over_budget_streak[rid]++;
        mt_select_region(s, rid);
        s->last_run = res;
        if (out) *out = res;
        return res.outcome;
    }

    /* Success within budget! Check multi-question quiz progress before final repair */
    s->over_budget_streak[rid] = 0u;
    u32 was_repaired = (s->repaired_mask >> rid) & 1u;
    u32 qtot = mt_region_quiz_total(rid);

    if (!was_repaired && (u32)s->quiz_step[rid] + 1u < qtot) {
        s->quiz_step[rid]++;
        mt_select_region(s, rid); /* Load next fault variant of same type; keep editor code intact */
        s->last_out_valid = 0u;   /* Clear stale output diff for the newly loaded question */
        res.outcome = MT_RES_STEP_OK;
        res.bounty_paid = 0u;
        res.next_region = rid;
        s->last_run = res;
        if (out) *out = res;
        return res.outcome;
    }

    /* Final question passed (or replay on already repaired region) -> permanently repair & pay bounty */
    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) s->bad[r] = work_bad[r];
    u32 bounty = mt_calc_bounty(sp->bytes_reward, used, budget, par);

    if (!was_repaired) {
        s->quiz_step[rid] = (u8)qtot;
        s->repaired_mask |= (1u << rid);
        s->best_ticks[rid] = (u16)used;
        s->best_bounty[rid] = bounty;
        s->recovered_bytes += bounty;
        s->total_bytes_earned += bounty;
        res.bounty_paid = bounty;
    } else if (bounty > s->best_bounty[rid]) {
        /* Replay improvement pays ONLY the delta to prevent farming */
        u32 delta = bounty - s->best_bounty[rid];
        s->best_ticks[rid] = (u16)used;
        s->best_bounty[rid] = bounty;
        s->recovered_bytes += delta;
        s->total_bytes_earned += delta;
        res.bounty_paid = delta;
    } else {
        res.bounty_paid = 0u;
    }

    res.outcome = (used <= par) ? MT_RES_PAR : MT_RES_OK;

    /* Auto-advance to next unrepaired region (or CPU Boot Core 10 when all 10 are fixed) */
    u32 next_r = rid;
    if (!was_repaired) {
        next_r = 10u;
        for (u32 k = 0u; k < 10u; k++) {
            u32 cand = (rid + 1u + k) % 10u;
            if (((s->repaired_mask >> cand) & 1u) == 0u) { next_r = cand; break; }
        }
        mt_select_region(s, next_r);
        s->prog_len = 0u; /* Clear editor for next region — never pre-fill answer */
    }
    res.next_region = next_r;
    s->last_run = res;
    if (out) *out = res;
    return res.outcome;
}

u32 mt_apply_op(MemTreeState *s, u32 row, u32 fault_op, u32 imm) {
    if (!s || s->active_region >= MT_MAX_REGIONS) return 0u;
    if ((s->repaired_mask >> s->active_region) & 1u) return 0u;
    u32 mask = width_mask(s->cur_bits);
    u32 r0 = (row == 0xFFFFFFFFu) ? 0u : row;
    u32 r1 = (row == 0xFFFFFFFFu) ? s->cur_rows : (row + 1u);
    if (r0 >= s->cur_rows) return 0u;
    if (r1 > s->cur_rows) r1 = s->cur_rows;

    for (u32 r = r0; r < r1; r++) {
        u32 v = s->bad[r];
        if (fault_op == FLT_FLIP)        v = (v ^ imm) & mask;
        else if (fault_op == FLT_STUCK1) v = (v & imm) & mask;
        else if (fault_op == FLT_STUCK0) v = (v | imm) & mask;
        else if (fault_op == FLT_SHIFT)  v = (imm & 0x80000000u) ? ((v << (imm & 31u)) & mask) : (v >> (imm & 31u));
        else if (fault_op == FLT_LOST) {
            u32 reb = s->parity_word;
            for (u32 k = 0u; k < s->cur_rows; k++) if (k != r) reb ^= s->bad[k];
            v = reb & mask;
        } else {
            u32 syn = (s->bad[r] ^ s->good[r]) & mask;
            v = (v ^ syn) & mask;
        }
        s->bad[r] = v;
    }
    return mt_check_complete(s);
}

u32 mt_check_complete(MemTreeState *s) {
    if (!s || s->active_region >= MT_MAX_REGIONS) return 0u;
    if ((s->repaired_mask >> s->active_region) & 1u) return 0u;
    if (mt_broken_bits_total(s) != 0u) return 0u;
    s->repaired_mask |= (1u << s->active_region);
    s->recovered_bytes += k_regions[s->active_region].bytes_reward;
    s->total_bytes_earned += k_regions[s->active_region].bytes_reward;
    if (s->active_region == 10u) s->cpu_booted = 1u;
    return 1u;
}

u32 mt_bfs_par(u32 bad_val, u32 good_val, u32 bits, u32 fault) {
    u32 mask = width_mask(bits);
    bad_val &= mask;
    good_val &= mask;
    if (bad_val == good_val) return 0u;
    if (fault == FLT_FLIP) return 1u;
    if (fault == FLT_STUCK1) {
        u32 missing = (~bad_val) & good_val & mask;
        u32 extra = bad_val & (~good_val) & mask;
        return (missing && extra) ? 2u : 1u;
    }
    if (fault == FLT_STUCK0) {
        u32 extra = bad_val & (~good_val) & mask;
        return extra ? 2u : 1u;
    }
    return 1u;
}

u32 mt_trigger_rowhammer(MemTreeState *s, u32 row) {
    if (!s || row >= s->cur_rows || s->cur_rows < 2u) return 0u;
    if ((s->repaired_mask >> s->active_region) & 1u) return 0u;
    u32 victim = (row + 1u < s->cur_rows) ? (row + 1u) : (row - 1u);
    s->bad[victim] ^= 1u;
    s->remap_count++;
    return victim;
}

/* Strictly require all 10 memory regions (0x3FF) and DMA Boot Bus (U9) before CPU Boot succeeds */
u32 mt_boot_cpu(MemTreeState *s) {
    if (!s) return 0u;
    if ((s->repaired_mask & 0x3FFu) != 0x3FFu) return 0u;
    if (s->unlock_lvl[9] == 0u) return 0u;
    if (((s->repaired_mask >> 10u) & 1u) == 0u) {
        s->repaired_mask |= (1u << 10u);
        s->recovered_bytes += k_regions[10].bytes_reward;
        s->total_bytes_earned += k_regions[10].bytes_reward;
    }
    s->cpu_booted = 1u;
    return 1u;
}

static const char *const k_mt_regs[32] = {
    "x0","ra","sp","gp","tp","t0","t1","t2","s0","s1","a0","a1","a2","a3","a4","a5",
    "a6","a7","s2","s3","s4","s5","s6","s7","s8","s9","s10","s11","t3","t4","t5","t6"
};

static const char *mt_mmio_name(i32 imm) {
    if (imm == MT_MMIO_BAD)    return "BAD";
    if (imm == MT_MMIO_GOOD)   return "GOOD";
    if (imm == MT_MMIO_ROW)    return "ROW";
    if (imm == MT_MMIO_ROWS)   return "ROWS";
    if (imm == MT_MMIO_PARITY) return "PARITY";
    if (imm == MT_MMIO_HOLE)   return "HOLE";
    if (imm == MT_MMIO_REMAP)  return "REMAP";
    if (imm == MT_MMIO_STRIDE) return "STRIDE";
    return 0;
}

u32 mt_fmt_instr(char *out, u32 cap, const MtInstr *in) {
    Buf b = buf_init(out, cap);
    if (!in) return 0u;
    const char *rd = k_mt_regs[in->rd & 31u];
    const char *r1 = k_mt_regs[in->rs1 & 31u];
    const char *r2 = k_mt_regs[in->rs2 & 31u];
    switch (in->op) {
    case MTOP_LI:   buf_s(&b, "li ");   buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_ADDI: buf_s(&b, "addi "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_ADD:  buf_s(&b, "add ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case MTOP_SUB:  buf_s(&b, "sub ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case MTOP_XORI: buf_s(&b, "xori "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_ANDI: buf_s(&b, "andi "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_ORI:  buf_s(&b, "ori ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_SLLI: buf_s(&b, "slli "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_SRLI: buf_s(&b, "srli "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_XOR:  buf_s(&b, "xor ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case MTOP_AND:  buf_s(&b, "and ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case MTOP_OR:   buf_s(&b, "or ");   buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case MTOP_LW: {
        const char *nm = mt_mmio_name(in->imm);
        buf_s(&b, "lw "); buf_s(&b, rd); buf_s(&b, ", ");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_s(&b, "("); buf_s(&b, r1); buf_s(&b, ")");
        break;
    }
    case MTOP_SW: {
        const char *nm = mt_mmio_name(in->imm);
        buf_s(&b, "sw "); buf_s(&b, r2); buf_s(&b, ", ");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_s(&b, "("); buf_s(&b, r1); buf_s(&b, ")");
        break;
    }
    case MTOP_BEQ:  buf_s(&b, "beq ");  buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_BNE:  buf_s(&b, "bne ");  buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_BLT:  buf_s(&b, "blt ");  buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_BGE:  buf_s(&b, "bge ");  buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_JAL:  buf_s(&b, "jal ");  buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in->imm); break;
    case MTOP_JALR: buf_s(&b, (in->rd == 0u && in->rs1 == R_RA && in->imm == 0) ? "ret" : "jalr"); break;
    default:        buf_s(&b, "nop"); break;
    }
    return b.n;
}

/* --- WASM Exports (compiled into web/refresh.wasm) --- */
#ifdef __wasm__
static MemTreeState g_mt;
MemTreeState *mt_global_state(void) { return &g_mt; }
static char g_mt_text[256];

static u32 mt_put(const char *str) {
    Buf b = buf_init(g_mt_text, sizeof g_mt_text);
    if (str) buf_s(&b, str);
    return b.n;
}

MT_EXPORT u32 mt_text_ptr(void)              { return (u32)(uintptr_t)g_mt_text; }
MT_EXPORT void mt_w_init(void)               { mt_init(&g_mt); }
MT_EXPORT u32 mt_w_node_count(void)          { return mt_node_count(); }
MT_EXPORT u32 mt_w_region_count(void)        { return mt_region_count(); }
MT_EXPORT u32 mt_w_active_node(void)         { return g_mt.active_node; }
MT_EXPORT u32 mt_w_active_region(void)       { return g_mt.active_region; }
MT_EXPORT u32 mt_w_repaired_mask(void)       { return g_mt.repaired_mask; }
MT_EXPORT u32 mt_w_powered_mask(void)        { return g_mt.powered_mask; }
MT_EXPORT u32 mt_w_is_powered(u32 r)         { return (r < MT_MAX_REGIONS) ? ((g_mt.powered_mask >> r) & 1u) : 0u; }
MT_EXPORT void mt_w_set_powered_mask(u32 m)  { g_mt.powered_mask = (m | 1u); }
MT_EXPORT u32 mt_w_recovered_bytes(void)     { return g_mt.recovered_bytes; }
MT_EXPORT u32 mt_w_total_bytes(void)         { return g_mt.total_bytes_earned; }
MT_EXPORT u32 mt_w_cpu_booted(void)          { return g_mt.cpu_booted; }
MT_EXPORT u32 mt_w_select_region(u32 rid)    { return mt_select_region(&g_mt, rid); }
MT_EXPORT u32 mt_w_apply_op(u32 row, u32 op, u32 imm) { return mt_apply_op(&g_mt, row, op, imm); }
MT_EXPORT u32 mt_w_cur_rows(void)            { return g_mt.cur_rows; }
MT_EXPORT u32 mt_w_cur_bits(void)            { return g_mt.cur_bits; }
MT_EXPORT u32 mt_w_bad(u32 row)              { return row < MT_MAX_WORDS ? g_mt.bad[row] : 0u; }
MT_EXPORT u32 mt_w_good(u32 row)             { return row < MT_MAX_WORDS ? g_mt.good[row] : 0u; }
MT_EXPORT u32 mt_w_broken_word(u32 row)      { return mt_broken_bits_word(&g_mt, row); }
MT_EXPORT u32 mt_w_broken_total(void)        { return mt_broken_bits_total(&g_mt); }
MT_EXPORT u32 mt_w_boot_cpu(void)            { return mt_boot_cpu(&g_mt); }
MT_EXPORT u32 mt_w_parity_word(void)         { return g_mt.parity_word; }
MT_EXPORT u32 mt_w_is_repaired(u32 r)        { return (r < MT_MAX_REGIONS) ? ((g_mt.repaired_mask >> r) & 1u) : 0u; }
MT_EXPORT u32 mt_w_over_streak(u32 r)        { return (r < MT_MAX_REGIONS) ? g_mt.over_budget_streak[r] : 0u; }
MT_EXPORT u32 mt_w_best_ticks(u32 r)         { return (r < MT_MAX_REGIONS) ? g_mt.best_ticks[r] : 0u; }
MT_EXPORT u32 mt_w_quiz_step(u32 r)          { return (r < MT_MAX_REGIONS) ? (u32)g_mt.quiz_step[r] : 0u; }
MT_EXPORT u32 mt_w_quiz_total(u32 r)         { return mt_region_quiz_total(r); }
MT_EXPORT u32 mt_w_quiz_mistakes(u32 r)      { return (r < MT_MAX_REGIONS) ? (u32)g_mt.quiz_mistakes[r] : 0u; }
MT_EXPORT void mt_w_set_quiz_step(u32 r, u32 step) {
    if (r < MT_MAX_REGIONS) {
        u32 tot = mt_region_quiz_total(r);
        g_mt.quiz_step[r] = (u8)(step > tot ? tot : step);
        if (r == g_mt.active_region) mt_select_region(&g_mt, r);
    }
}

/* Region program editor & real RV32I execution exports */
MT_EXPORT void mt_w_prog_clear(void)         { g_mt.prog_len = 0u; }
MT_EXPORT u32  mt_w_prog_len(void)           { return g_mt.prog_len; }
MT_EXPORT void mt_w_prog_load_ref(u32 rid)   { mt_load_ref_prog(&g_mt, rid); }
MT_EXPORT u32  mt_w_prog_push(u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (g_mt.prog_len >= MT_MAX_PROG) return 0u;
    if (!mt_op_unlocked(&g_mt, op)) return 0u;
    g_mt.prog[g_mt.prog_len++] = (MtInstr){ (u8)op, (u8)rd, (u8)rs1, (u8)rs2, imm };
    return g_mt.prog_len;
}
MT_EXPORT u32  mt_w_prog_insert(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (g_mt.prog_len >= MT_MAX_PROG) return 0u;
    if (!mt_op_unlocked(&g_mt, op)) return 0u;
    if (idx > g_mt.prog_len) idx = g_mt.prog_len;
    for (u32 i = g_mt.prog_len; i > idx; i--) g_mt.prog[i] = g_mt.prog[i - 1u];
    g_mt.prog[idx] = (MtInstr){ (u8)op, (u8)rd, (u8)rs1, (u8)rs2, imm };
    g_mt.prog_len++;
    return g_mt.prog_len;
}
MT_EXPORT u32  mt_w_prog_move(u32 idx, i32 delta) {
    if (idx >= g_mt.prog_len || delta == 0) return 0u;
    i32 dst = (i32)idx + delta;
    if (dst < 0 || (u32)dst >= g_mt.prog_len) return 0u;
    MtInstr tmp = g_mt.prog[idx];
    g_mt.prog[idx] = g_mt.prog[(u32)dst];
    g_mt.prog[(u32)dst] = tmp;
    return 1u;
}
MT_EXPORT u32  mt_w_prog_del(u32 idx) {
    if (idx >= g_mt.prog_len) return 0u;
    for (u32 i = idx + 1u; i < g_mt.prog_len; i++) g_mt.prog[i - 1u] = g_mt.prog[i];
    g_mt.prog_len--;
    return g_mt.prog_len;
}
MT_EXPORT u32 mt_w_prog_fmt(u32 idx) {
    if (idx >= g_mt.prog_len) return 0u;
    return mt_fmt_instr(g_mt_text, sizeof g_mt_text, &g_mt.prog[idx]);
}
MT_EXPORT u32 mt_w_prog_get_op(u32 idx)      { return idx < g_mt.prog_len ? (u32)g_mt.prog[idx].op : 0u; }
MT_EXPORT u32 mt_w_prog_get_rd(u32 idx)      { return idx < g_mt.prog_len ? (u32)g_mt.prog[idx].rd : 0u; }
MT_EXPORT u32 mt_w_prog_get_rs1(u32 idx)     { return idx < g_mt.prog_len ? (u32)g_mt.prog[idx].rs1 : 0u; }
MT_EXPORT u32 mt_w_prog_get_rs2(u32 idx)     { return idx < g_mt.prog_len ? (u32)g_mt.prog[idx].rs2 : 0u; }
MT_EXPORT i32 mt_w_prog_get_imm(u32 idx)     { return idx < g_mt.prog_len ? g_mt.prog[idx].imm : 0; }
MT_EXPORT u32 mt_w_run_prog(void) {
    return mt_run_program(&g_mt, g_mt.prog, g_mt.prog_len, 0);
}
MT_EXPORT u32 mt_w_last_outcome(void)        { return g_mt.last_run.outcome; }
MT_EXPORT u32 mt_w_last_used(void)           { return g_mt.last_run.used_ticks; }
MT_EXPORT u32 mt_w_last_budget(void)         { return g_mt.last_run.budget; }
MT_EXPORT u32 mt_w_last_bounty(void)         { return g_mt.last_run.bounty_paid; }
MT_EXPORT u32 mt_w_last_next(void)           { return g_mt.last_run.next_region; }
MT_EXPORT u32 mt_w_last_out(u32 row)         { return row < MT_MAX_WORDS ? g_mt.last_out[row] : 0u; }
MT_EXPORT u32 mt_w_last_out_a0(void)         { return g_mt.last_out_a0; }
MT_EXPORT u32 mt_w_last_out_valid(void)      { return g_mt.last_out_valid; }
MT_EXPORT u32 mt_w_last_out_region(void)     { return g_mt.last_out_region; }

/* Unlock tree & joined region power-up exports */
MT_EXPORT u32 mt_w_unlock_count(void)        { return mt_unlock_count(); }
MT_EXPORT i32 mt_w_unlock_parent(u32 u)      { return (i32)mt_unlock_get(u)->parent; }
MT_EXPORT u32 mt_w_unlock_lvl(u32 u)         { return u < MT_MAX_UNLOCKS ? g_mt.unlock_lvl[u] : 0u; }
MT_EXPORT u32 mt_w_unlock_max(u32 u)         { return mt_unlock_get(u)->max_level; }
MT_EXPORT u32 mt_w_unlock_cost(u32 u)        { return mt_unlock_get(u)->cost_bytes; }
MT_EXPORT u32 mt_w_unlock_chapter(u32 u)     { return mt_unlock_get(u)->chapter; }
MT_EXPORT u32 mt_w_unlock_lesson(u32 u)      { return mt_unlock_get(u)->lesson_puzzle; }
MT_EXPORT u32 mt_w_unlock_icon(u32 u)        { return mt_put(mt_unlock_get(u)->icon); }
MT_EXPORT u32 mt_w_unlock_name(u32 u)        { return mt_put(mt_unlock_get(u)->name); }
MT_EXPORT u32 mt_w_unlock_desc(u32 u)        { return mt_put(mt_unlock_get(u)->unlocks_text); }
MT_EXPORT u32 mt_w_unlock_skill_id(u32 u)    { return mt_put(mt_unlock_get(u)->skill_id); }
MT_EXPORT u32 mt_w_can_buy_unlock(u32 u)     { return mt_can_buy_unlock(&g_mt, u); }
MT_EXPORT u32 mt_w_buy_unlock(u32 u)         { return mt_buy_unlock(&g_mt, u); }
MT_EXPORT u32 mt_w_op_unlocked(u32 op)       { return mt_op_unlocked(&g_mt, op); }
MT_EXPORT u32 mt_w_can_power_region(u32 r, u32 dt) { return mt_can_power_region(&g_mt, r, dt); }
MT_EXPORT u32 mt_w_power_region(u32 r, u32 dt)     { return mt_power_region(&g_mt, r, dt); }
MT_EXPORT u32 mt_w_complete_chapter(u32 ch)  { return mt_complete_chapter(&g_mt, ch); }
MT_EXPORT u32 mt_w_chapter_done(u32 ch)      { return (ch < 10u) ? ((g_mt.chapter_done_mask >> ch) & 1u) : 0u; }

/* Currency-only WASM exports: never touch repaired_mask, powered_mask, quiz_step, or cpu_booted. */
MT_EXPORT void mt_w_set_bytes(u32 bytes) {
    if (bytes > g_mt.recovered_bytes) {
        g_mt.total_bytes_earned += (bytes - g_mt.recovered_bytes);
    }
    g_mt.recovered_bytes = bytes;
}
MT_EXPORT void mt_w_add_bytes(u32 delta) {
    mt_credit_drone_bytes(&g_mt, delta);
}

MT_EXPORT void mt_w_set_state(u32 mask, u32 bytes) {
    g_mt.repaired_mask = mask;
    g_mt.powered_mask |= (mask | 1u);
    g_mt.recovered_bytes = bytes;
    for (u32 r = 0u; r < MT_MAX_REGIONS; r++) {
        if ((mask >> r) & 1u) g_mt.quiz_step[r] = (u8)mt_region_quiz_total(r);
    }
    if ((mask >> 10u) & 1u) g_mt.cpu_booted = 1u;
    mt_select_region(&g_mt, g_mt.active_region);
}

MT_EXPORT i32 mt_w_node_parent(u32 i)        { return (i32)mt_node_get(i)->parent; }
MT_EXPORT u32 mt_w_node_kind(u32 i)          { return (u32)mt_node_get(i)->kind; }
MT_EXPORT u32 mt_w_node_addr_lo(u32 i)       { return mt_node_get(i)->addr_lo; }
MT_EXPORT i32 mt_w_node_region(u32 i)        { return (i32)mt_node_get(i)->region_id; }
MT_EXPORT u32 mt_w_node_name(u32 i)          { return mt_put(mt_node_get(i)->name); }
MT_EXPORT u32 mt_w_node_payload(u32 i)       { return mt_put(mt_node_get(i)->payload); }
MT_EXPORT u32 mt_w_node_req_skill(u32 i)     { return mt_put(mt_node_get(i)->req_skill); }

MT_EXPORT u32 mt_w_reg_fault(u32 r)          { return (u32)mt_region_get(r)->fault; }
MT_EXPORT u32 mt_w_reg_shape(u32 r)          { return (u32)mt_region_get(r)->shape; }
MT_EXPORT u32 mt_w_reg_rows(u32 r)           { return (u32)mt_region_get(r)->rows; }
MT_EXPORT u32 mt_w_reg_bits(u32 r)           { return (u32)mt_region_get(r)->bits; }
MT_EXPORT u32 mt_w_reg_par(u32 r)            { return (u32)mt_region_get(r)->par; }
MT_EXPORT u32 mt_w_reg_budget(u32 r)         { return mt_region_budget(r); }
MT_EXPORT u32 mt_w_reg_bytes(u32 r)          { return mt_region_get(r)->bytes_reward; }
MT_EXPORT u32 mt_w_reg_power_cost(u32 r)     { return mt_region_get(r)->power_cost; }
MT_EXPORT u32 mt_w_reg_req_drone_tier(u32 r) { return (u32)mt_region_get(r)->req_drone_tier; }
MT_EXPORT u32 mt_w_reg_req_unlock_mask(u32 r){ return (u32)mt_region_get(r)->req_unlock_mask; }
MT_EXPORT u32 mt_w_reg_lesson(u32 r)         { return (u32)mt_region_get(r)->lesson_puzzle; }
MT_EXPORT u32 mt_w_reg_chapter(u32 r)        { return (u32)mt_region_get(r)->chapter; }
MT_EXPORT u32 mt_w_reg_title(u32 r)          { return mt_put(mt_region_get(r)->title); }
MT_EXPORT u32 mt_w_reg_hint(u32 r)           { return mt_put(mt_region_get(r)->fix_hint); }
MT_EXPORT u32 mt_w_reg_insn(u32 r)           { return mt_put(mt_region_get(r)->req_insn); }

MT_EXPORT u32 mt_w_decode_path(u32 addr) {
    u8 path[MT_MAX_PATH];
    u32 n = tree_decode(addr, path);
    Buf b = buf_init(g_mt_text, sizeof g_mt_text);
    for (u32 i = 0u; i < n; i++) {
        if (i) buf_s(&b, ",");
        buf_i(&b, (i32)path[i]);
    }
    return b.n;
}
MT_EXPORT u32 mt_w_addr_field(u32 addr, u32 field) {
    u32 ch = 0, rank = 0, bank = 0, row = 0, col = 0;
    tree_addr_fields(addr, &ch, &rank, &bank, &row, &col);
    if (field == 0u) return ch;
    if (field == 1u) return rank;
    if (field == 2u) return bank;
    if (field == 3u) return row;
    return col;
}
#else
u32 mt_w_repaired_mask(void) { return 0u; }
#endif
