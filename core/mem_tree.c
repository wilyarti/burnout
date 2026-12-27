/* BURNOUT: EMP Memory Tree, Real RV32I Region VM, Size Budgets & Data-Driven Levels (Issues #69, #74, #86).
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

/* Pure integer 64-bit floor square root (no libm in freestanding WASM) */
static u64 isqrt64(u64 x) {
    if (x == 0ULL) return 0ULL;
    u64 bit = 1ULL << 62;
    while (bit > x) bit >>= 2;
    u64 res = 0ULL;
    while (bit != 0ULL) {
        if (x >= res + bit) {
            x -= res + bit;
            res = (res >> 1) + bit;
        } else {
            res >>= 1;
        }
        bit >>= 2;
    }
    return res;
}

/* 20-node DRAM-to-CPU hierarchy */
static const MemNode k_nodes[MT_MAX_NODES] = {
    /* 0 */ {  0, -1, MT_CTRL,  0u, 0u,    0x00000000u, 0x0003FFFFu, -1, "Memory Controller",     "System address router", 0 },
    /* 1 */ {  1,  0, MT_CHAN, 16u, 1u,    0x00000000u, 0x0000FFFFu, -1, "Channel 0",             "Primary DRAM channel", 0 },
    /* 2 */ {  2,  1, MT_DIMM, 15u, 1u,    0x00000000u, 0x00007FFFu, -1, "DIMM 0",                "Slot A 512 MiB module", 0 },
    /* 3 */ {  3,  2, MT_RANK, 14u, 1u,    0x00000000u, 0x00003FFFu, -1, "Rank 0",                "Front die rank", 0 },
    /* 4 */ {  4,  3, MT_CHIP, 13u, 1u,    0x00000000u, 0x00001FFFu, -1, "Chip 0",                "DRAM die U0", 0 },
    /* 5 */ {  5,  4, MT_BG,   12u, 1u,    0x00000000u, 0x00000FFFu, -1, "Bank Group 0",          "Fast local bank group", 0 },
    /* 6 */ {  6,  5, MT_BANK,  8u, 3u,    0x00000000u, 0x000000FFu,  0, "PMIC · PWR_EN Latch",   "1-bit boot latch", "rv_xori" },
    /* 7 */ {  7,  5, MT_BANK,  8u, 3u,    0x00000100u, 0x000001FFu,  1, "Bank 0 · Nibble Row",   "4-bit bus mask", "rv_andi" },
    /* 8 */ {  8,  5, MT_BANK,  8u, 3u,    0x00000200u, 0x000002FFu,  2, "Bank 0 · Byte Row",     "8-bit control byte", "rv_ori" },
    /* 9 */ {  9,  5, MT_BANK,  8u, 3u,    0x00000300u, 0x000003FFu,  3, "Bank 0 · Shift Reg",    "8-bit single-reg srli", "rv_srli" },
    /*10 */ { 10,  4, MT_BANK, 12u, 3u,    0x00000400u, 0x000004FFu,  4, "DRAM · Single Cell",    "Mem 1/4: first lw/sw", "rv_lw" },
    /*11 */ { 11,  4, MT_BANK, 12u, 3u,    0x00000800u, 0x000008FFu,  5, "DRAM · Cell Pair",      "Mem 2/4: +4 byte stride", "rv_lw" },
    /*12 */ { 12,  4, MT_BANK, 12u, 3u,    0x00000C00u, 0x00000CFFu,  6, "DRAM · Row Loop",       "Mem 3/4: first bne loop", "rv_bne" },
    /*13 */ { 13,  4, MT_BANK, 12u, 3u,    0x00001000u, 0x000010FFu,  7, "Bank 1 · DRAM Scrub",   "Mem 4/4: loop + andi mask", "rv_andi" },
    /*14 */ { 14,  3, MT_BANK, 15u, 3u,    0x00001800u, 0x000018FFu,  8, "Bank 2 · Shift Array",  "12×8 loop + srli", "rv_srli" },
    /*15 */ { 15,  3, MT_L1_FB,12u, 3u,    0x00002000u, 0x000020FFu,  9, "L1 Framebuffer",        "16×16 2-pointer emblem", "rv_xor" },
    /*16 */ { 16,  2, MT_L2,   14u, 3u,    0x00004000u, 0x00004FFFu, 10, "L2 Cache · Page Table", "16×32 damage-table skip", "rv_beq" },
    /*17 */ { 17,  1, MT_L2,   16u, 3u,    0x00010000u, 0x0001FFFFu, 11, "L2 Ring Buffer",        "16×32 wrap & stride", "rv_slli" },
    /*18 */ { 18,  0, MT_REGS, 16u, 3u,    0x00020000u, 0x0002FFFFu, 12, "Main RAM · Remap",      "32×32 remap + jal/ret", "rv_jal" },
    /*19 */ { 19,  0, MT_CPU,  17u, 1u,    0x00030000u, 0x0003FFFFu, 13, "CPU Boot Core",         "Runs saved Library", "rv_ecall" }
};

/* Rule 2 & 5: 14-region gentle lockstep ladder (strictly 1 new concept per stage).
 * - R0..R3: Pure single-register bitwise ops (xori -> andi -> ori -> srli, no RAM yet).
 * - R4..R7: 4-module Memory & Loops ramp:
 *     R4 (1x8 lw/sw at 0(a0)) -> R5 (2x8 0(a0) & 4(a0) stride, no loop) ->
 *     R6 (10x8 first bne loop with simple xori) -> R7 (12x8 loop + shared andi clear mask).
 * - R8..R12: Systems loops:
 *     R8 (12x8 srli loop) -> R9 (16x16 2-ptr OLED xor) -> R10 (16x32 lbu/beq hole skip) ->
 *     R11 (16x32 DMA ring andi/slli/blt) -> R12 (32x32 PPR remap jal/ret).
 * - R13: CPU Boot Core. */
static const MemRegionSpec k_regions[MT_MAX_REGIONS] = {
    /* id, node, fault, shape, rows, bits, needs_loops, par_size, par_steps, unrolled_size, par, bytes_reward, req_ig_mask, mem_tbl, addr_tbl, title, fix_hint, req_insn, lesson_puzzle, chapter, hole_mask */
    {  0,  6, FLT_FLIP,   RSH_ROW,     1u,  1u, 0u,  1u,    1u,   1u,  1u,    40u, (1u<<MT_IG_STARTER), 0u, 0u,
       "PWR_EN Latch (1-bit)",     "Flip bit 0 with xori a0, a0, 1 (works for 0→1 and 1→0).",                       "xori",  5u, 0u, 0u },
    {  1,  7, FLT_STUCK1, RSH_ROW,     1u,  4u, 0u,  1u,    1u,   4u,  1u,    80u, (1u<<MT_IG_AND),     0u, 0u,
       "FAULT_CLR Mask (4-bit)",   "Clear stuck-at-1 bits with andi a0, a0, <GOOD mask>.",                           "andi", 36u, 5u, 0u },
    {  2,  8, FLT_STUCK0, RSH_ROW,     1u,  8u, 0u,  1u,    1u,   4u,  1u,   160u, (1u<<MT_IG_OR),      0u, 0u,
       "PERIPH_EN Reg (8-bit)",    "Restore stuck-at-0 bits with ori a0, a0, <GOOD mask>.",                          "ori",  36u, 5u, 0u },
    {  3,  9, FLT_SHIFT,  RSH_ROW,     1u,  8u, 0u,  1u,    1u,   4u,  1u,   240u, (1u<<MT_IG_SHIFT),   0u, 0u,
       "BIT_SHIFT Reg (8-bit)",    "Slide shifted bits back right with srli a0, a0, <shift>.",                       "srli", 37u, 5u, 0u },
    {  4, 10, FLT_FLIP,   RSH_ROW,     1u,  8u, 0u,  3u,    3u,   3u,  3u,   320u, (1u<<MT_IG_MEM),     1u, 0u,
       "DRAM_CFG Reg (1×8 R/W)",   "Mem 1/4: lw t0, 0(a0) -> xori t0, t0, <mask> -> sw t0, 0(a0).",                  "lw",   41u, 6u, 0u },
    {  5, 11, FLT_FLIP,   RSH_ROW,     2u,  8u, 0u,  6u,    6u,   6u,  6u,   480u, (1u<<MT_IG_MEM),     1u, 0u,
       "DRAM_PAIR Stride (2×8)",   "Mem 2/4: Fix row 0 at 0(a0), then row 1 at 4(a0) — each RAM word is +4 bytes.",  "lw",   41u, 6u, 0u },
    {  6, 12, FLT_FLIP,   RSH_LSHAPE, 10u,  8u, 1u,  6u,   60u,  30u,  6u,   640u, (1u<<MT_IG_BRANCH)|(1u<<MT_IG_MEM), 1u, 0u,
       "DRAM_LOOP Count (10×8)",   "Mem 3/4: First bne loop! lw, xori <mask>, sw, addi a0 +4, addi a2 -1, bne -5.",  "bne",  27u, 3u, 0u },
    {  7, 13, FLT_STUCK1, RSH_LSHAPE, 12u,  8u, 1u,  6u,   72u,  36u,  6u,   800u, (1u<<MT_IG_AND)|(1u<<MT_IG_BRANCH)|(1u<<MT_IG_MEM), 1u, 0u,
       "DRAM Bank Scrub (12×8)",   "Mem 4/4: Same 6-line loop with andi t0, t0, <keep-mask> to clear stuck-1 bits.", "andi", 27u, 3u, 0u },
    {  8, 14, FLT_SHIFT,  RSH_ROW,    12u,  8u, 1u,  6u,   72u,  36u,  6u,  1200u, (1u<<MT_IG_SHIFT)|(1u<<MT_IG_BRANCH)|(1u<<MT_IG_MEM), 1u, 0u,
       "RX Bit-Slip Align (12×8)", "Same 6-line loop with srli t0, t0, <shift> to realign 12 shifted rows.",         "srli", 37u, 5u, 0u },
    {  9, 15, FLT_FLIP,   RSH_FB,     16u, 16u, 1u,  8u,  128u,  64u,  8u,  2000u, (1u<<MT_IG_BRANCH)|(1u<<MT_IG_MEM)|(1u<<MT_IG_ALU), 1u, 0u,
       "OLED Framebuffer (16×16)", "Walk 2 pointers (a0 & a4): lw both, xor t0, t0, t1, sw, step both +4, bne -7.",  "xor",  30u, 3u, 0u },
    { 10, 16, FLT_MIXED,  RSH_HOLES,  16u, 32u, 1u, 11u,  160u,  48u, 11u,  3600u, (1u<<MT_IG_BRANCH)|(1u<<MT_IG_MEM)|(1u<<MT_IG_ALU), 1u, 0u,
       "Bad-Page Table (16×32)",   "Read damage byte with lbu t0, 0(a1); skip 0 (OK) with beq; xor a4; step a1 +1.", "beq",  26u, 3u, 0x0492u },
    { 11, 17, FLT_STUCK1, RSH_RING,   16u, 32u, 1u, 11u,  161u,  64u, 11u,  6400u, (1u<<MT_IG_AND)|(1u<<MT_IG_SHIFT)|(1u<<MT_IG_BRANCH)|(1u<<MT_IG_MEM)|(1u<<MT_IG_ALU), 1u, 0u,
       "DMA Ring Buffer (16×32)",  "Wrap index with andi 15, scale by 4 with slli 2, fix a0 with a4 + blt -9.",      "slli", 37u, 5u, 0u },
    { 12, 18, FLT_MIXED,  RSH_REMAP,  32u, 32u, 1u, 13u,  385u, 128u, 13u, 12800u, (1u<<MT_IG_BRANCH)|(1u<<MT_IG_MEM)|(1u<<MT_IG_ALU)|(1u<<MT_IG_FUNC), 1u, 1u,
       "Spare-Row PPR (32×32)",    "Load remapped addr from a5, call jal fix_word helper to xor syndrome + ret.",    "jal",  44u, 6u, 0u },
    { 13, 19, FLT_MIXED,  RSH_BOOT,    1u, 32u, 0u,  1u,    1u,   1u,  1u, 25000u, 0u, 0u, 0u,
       "CPU Boot Core",            "Repair all 13 memory regions to boot the CPU.",                                  "ecall",57u, 9u, 0u }
};

/* Rule 1: Instruction groups unlocked ONLY by lesson completion + passing quiz */
static const MtInsnGroup k_insn_groups[MT_MAX_INSN_GROUPS] = {
    { MT_IG_STARTER, 0u,  5u, (1u<<MTOP_XORI)|(1u<<MTOP_LI)|(1u<<MTOP_ADDI),                    "rv_xori", "xori / li / addi", "xori" },
    { MT_IG_AND,     5u, 36u, (1u<<MTOP_ANDI)|(1u<<MTOP_AND),                                   "rv_andi", "andi / and",       "andi" },
    { MT_IG_OR,      5u, 36u, (1u<<MTOP_ORI)|(1u<<MTOP_OR),                                     "rv_ori",  "ori / or",         "ori"  },
    { MT_IG_SHIFT,   5u, 37u, (1u<<MTOP_SRLI)|(1u<<MTOP_SLLI),                                  "rv_srli", "srli / slli",      "srli" },
    { MT_IG_BRANCH,  3u, 27u, (1u<<MTOP_BEQ)|(1u<<MTOP_BNE)|(1u<<MTOP_BLT)|(1u<<MTOP_BGE),      "rv_bne",  "beq / bne / blt",  "bne"  },
    { MT_IG_MEM,     6u, 41u, (1u<<MTOP_LW)|(1u<<MTOP_SW)|(1u<<MTOP_LBU),                       "rv_lw",   "lw / sw / lbu",    "lw"   },
    { MT_IG_ALU,     3u, 30u, (1u<<MTOP_XOR)|(1u<<MTOP_ADD)|(1u<<MTOP_SUB),                     "rv_xor",  "xor / add / sub",  "xor"  },
    { MT_IG_FUNC,    6u, 44u, (1u<<MTOP_JAL)|(1u<<MTOP_JALR),                                   "rv_jal",  "jal / ret",        "jal"  }
};

/* Rule 4: Earnings-only Byte upgrades.
 * STRICT INVARIANT: No upgrade ever changes a budget, unlocks an instruction,
 * powers a region, reveals a solution, or gates CPU boot. */
static const MtUpgradeNode k_upgrades[MT_MAX_UPGRADES] = {
    { 0, -1, 3u, 0u, 15u,    80u, "⚡", "Bounty Amp I",       "+15% repair bounty Bytes per level" },
    { 1,  0, 3u, 1u, 50u,   180u, "📘", "Lesson Stipend",     "+50 B bonus when finishing a lesson" },
    { 2,  0, 3u, 2u, 10u,   320u, "🎯", "Quiz Streak Bonus",  "+10% bounty on zero-mistake region clears" },
    { 3,  1, 3u, 3u, 20u,   600u, "⭐", "Par Star Bonus",     "+20% bounty when earning a Par Star (≤ par)" },
    { 4,  2, 3u, 0u, 25u,  1200u, "💎", "Bounty Amp II",      "+25% repair bounty Bytes per level" },
    { 5,  3, 3u, 4u, 10u,  2400u, "✨", "Gold Trace Polish",  "+10% cosmetic gold-trace bounty sheen" },
    { 6,  4, 3u, 0u, 35u,  4800u, "🚀", "Bounty Amp III",     "+35% repair bounty Bytes per level" },
    { 7,  6, 2u, 4u, 50u,  9600u, "🖥️", "Mainframe Mint",     "+50% prestige Byte payout & console glow" }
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
#define R_A0 10u
#define R_A1 11u
#define R_A2 12u
#define R_A3 13u
#define R_A4 14u
#define R_A5 15u
#define R_T3 28u

/* Verified real RV32I reference programs for Regions 0..12 */
static const MtInstr k_ref0[]   = { { MTOP_XORI, R_A0, R_A0, 0, 1 } };
static const MtInstr k_ref1[]   = { { MTOP_ANDI, R_A0, R_A0, 0, 5 } };
static const MtInstr k_ref1_1[] = { { MTOP_ANDI, R_A0, R_A0, 0, 10 } };
static const MtInstr k_ref1_2[] = { { MTOP_ANDI, R_A0, R_A0, 0, 3 } };
static const MtInstr k_ref2[]   = { { MTOP_ORI,  R_A0, R_A0, 0, 0xA5 } };
static const MtInstr k_ref2_1[] = { { MTOP_ORI,  R_A0, R_A0, 0, 0x5A } };
static const MtInstr k_ref2_2[] = { { MTOP_ORI,  R_A0, R_A0, 0, 0xC3 } };

/* R3: Single-register 8-bit shift (srli a0, a0, shift — no RAM yet) */
static const MtInstr k_ref3[]   = { { MTOP_SRLI, R_A0, R_A0, 0, 2 } };
static const MtInstr k_ref3_1[] = { { MTOP_SRLI, R_A0, R_A0, 0, 1 } };
static const MtInstr k_ref3_2[] = { { MTOP_SRLI, R_A0, R_A0, 0, 3 } };

/* R4 (Mem 1/4): Single Cell R/W (1x8, first lw/sw without a loop) — par_size=3, par_steps=3 */
static const MtInstr k_ref4[] = {
    { MTOP_LW,   R_T0, R_A0, 0, 0 },
    { MTOP_XORI, R_T0, R_T0, 0, 0x0F },
    { MTOP_SW,   0,    R_A0, R_T0, 0 }
};
static const MtInstr k_ref4_1[] = {
    { MTOP_LW,   R_T0, R_A0, 0, 0 },
    { MTOP_XORI, R_T0, R_T0, 0, 0x03 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 }
};
static const MtInstr k_ref4_2[] = {
    { MTOP_LW,   R_T0, R_A0, 0, 0 },
    { MTOP_XORI, R_T0, R_T0, 0, 0x05 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 }
};

/* R5 (Mem 2/4): Cell Pair (2x8, teaches 0(a0) and 4(a0) +4 byte word stride, no loop!) — par_size=6 */
static const MtInstr k_ref5[] = {
    { MTOP_LW,   R_T0, R_A0, 0, 0 },
    { MTOP_XORI, R_T0, R_T0, 0, 0x0F },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_LW,   R_T0, R_A0, 0, 4 },
    { MTOP_XORI, R_T0, R_T0, 0, 0x0F },
    { MTOP_SW,   0,    R_A0, R_T0, 4 }
};
static const MtInstr k_ref5_1[] = {
    { MTOP_LW,   R_T0, R_A0, 0, 0 },
    { MTOP_XORI, R_T0, R_T0, 0, 0x03 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_LW,   R_T0, R_A0, 0, 4 },
    { MTOP_XORI, R_T0, R_T0, 0, 0x03 },
    { MTOP_SW,   0,    R_A0, R_T0, 4 }
};

/* R6 (Mem 3/4): First bne Loop (10x8, simple constant xori on every row — pure loop mechanics) — par_size=6, par_steps=60 */
static const MtInstr k_ref6[] = {
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_XORI, R_T0, R_T0, 0,    1 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -5 }
};
static const MtInstr k_ref6_1[] = {
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_XORI, R_T0, R_T0, 0,    0x0F },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -5 }
};

/* R7 (Mem 4/4): DRAM Bank Scrub (12x8, same loop + constant andi clear mask) — par_size=6, par_steps=72 */
static const MtInstr k_ref7[] = {
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_ANDI, R_T0, R_T0, 0,    0x55 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -5 }
};
static const MtInstr k_ref7_1[] = {
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_ANDI, R_T0, R_T0, 0,    0x0F },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -5 }
};

/* R8: Byte Shift Array (12x8, 8-bit binary srli in a 1-pointer loop) — par_size=6, par_steps=72 */
static const MtInstr k_ref8[] = {
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_SRLI, R_T0, R_T0, 0,    2 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -5 }
};
static const MtInstr k_ref8_1[] = {
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_SRLI, R_T0, R_T0, 0,    1 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -5 }
};

/* R9: L1 Framebuffer (16 words, 16-bit emblem, 2 pointers a0+a4 + xor) — par_size=8, par_steps=128 */
static const MtInstr k_ref9[] = {
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_LW,   R_T1, R_A4, 0,    0 },
    { MTOP_XOR,  R_T0, R_T0, R_T1, 0 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A4, R_A4, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -7 }
};

/* R10: Hole Page (16 words, 4 holes, lbu damage table at a1 + beq skip) — par_size=11, par_steps=160 */
static const MtInstr k_ref10[] = {
    { MTOP_LBU,  R_T0, R_A1, 0,    0 },
    { MTOP_BEQ,  0,    R_T0, R_X0, 5 },
    { MTOP_LW,   R_T0, R_A0, 0,    0 },
    { MTOP_LW,   R_T1, R_A4, 0,    0 },
    { MTOP_XOR,  R_T0, R_T0, R_T1, 0 },
    { MTOP_SW,   0,    R_A0, R_T0, 0 },
    { MTOP_ADDI, R_A0, R_A0, 0,    4 },
    { MTOP_ADDI, R_A4, R_A4, 0,    4 },
    { MTOP_ADDI, R_A1, R_A1, 0,    1 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -10 }
};

/* R11: Ring Buffer (16 words, wrap index with andi 15 + slli 2 + blt) — par_size=11, par_steps=161 */
static const MtInstr k_ref11[] = {
    { MTOP_LI,   R_T0, 0,    0,    0 },
    { MTOP_ANDI, R_T1, R_T0, 0,    15 },
    { MTOP_SLLI, R_T1, R_T1, 0,    2 },
    { MTOP_ADD,  R_T2, R_A0, R_T1, 0 },
    { MTOP_ADD,  R_T3, R_A4, R_T1, 0 },
    { MTOP_LW,   R_T1, R_T2, 0,    0 },
    { MTOP_LW,   R_T3, R_T3, 0,    0 },
    { MTOP_AND,  R_T1, R_T1, R_T3, 0 },
    { MTOP_SW,   0,    R_T2, R_T1, 0 },
    { MTOP_ADDI, R_T0, R_T0, 0,    1 },
    { MTOP_BLT,  0,    R_T0, R_A2, -9 }
};

/* R12: Spare-Row Remap (32 words, addr table at a5 + jal fix_word helper) — par_size=13, par_steps=385 */
static const MtInstr k_ref12[] = {
    { MTOP_LW,   R_T2, R_A5, 0,    0 },
    { MTOP_JAL,  R_RA, 0,    0,    5 },  /* call fix_word at PC=6 */
    { MTOP_ADDI, R_A5, R_A5, 0,    4 },
    { MTOP_ADDI, R_A2, R_A2, 0,   -1 },
    { MTOP_BNE,  0,    R_A2, R_X0, -4 }, /* loop to PC=0 */
    { MTOP_JAL,  R_X0, 0,    0,    8 },  /* exit to PC=13 */
    /* fix_word @ PC=6 */
    { MTOP_SUB,  R_T3, R_T2, R_A0, 0 },
    { MTOP_ADD,  R_T3, R_A4, R_T3, 0 },
    { MTOP_LW,   R_T0, R_T2, 0,    0 },
    { MTOP_LW,   R_T1, R_T3, 0,    0 },
    { MTOP_XOR,  R_T0, R_T0, R_T1, 0 },
    { MTOP_SW,   0,    R_T2, R_T0, 0 },
    { MTOP_JALR, R_X0, R_RA, 0,    0 }
};

const MtInstr *mt_ref_prog(u32 rid, u32 *out_len) {
    static const MtInstr *const tbl[MT_BOOT_REGION] = {
        k_ref0, k_ref1, k_ref2, k_ref3, k_ref4, k_ref5, k_ref6,
        k_ref7, k_ref8, k_ref9, k_ref10, k_ref11, k_ref12
    };
    static const u32 lens[MT_BOOT_REGION] = {
        (u32)(sizeof k_ref0  / sizeof k_ref0[0]),
        (u32)(sizeof k_ref1  / sizeof k_ref1[0]),
        (u32)(sizeof k_ref2  / sizeof k_ref2[0]),
        (u32)(sizeof k_ref3  / sizeof k_ref3[0]),
        (u32)(sizeof k_ref4  / sizeof k_ref4[0]),
        (u32)(sizeof k_ref5  / sizeof k_ref5[0]),
        (u32)(sizeof k_ref6  / sizeof k_ref6[0]),
        (u32)(sizeof k_ref7  / sizeof k_ref7[0]),
        (u32)(sizeof k_ref8  / sizeof k_ref8[0]),
        (u32)(sizeof k_ref9  / sizeof k_ref9[0]),
        (u32)(sizeof k_ref10 / sizeof k_ref10[0]),
        (u32)(sizeof k_ref11 / sizeof k_ref11[0]),
        (u32)(sizeof k_ref12 / sizeof k_ref12[0])
    };
    if (rid >= MT_BOOT_REGION) {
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
    if (rid == 4u) {
        if (out_len) *out_len = 3u;
        if (step == 1u) return k_ref4_1;
        if (step >= 2u) return k_ref4_2;
        return k_ref4;
    }
    if (rid == 5u) {
        if (out_len) *out_len = 6u;
        return (step >= 1u) ? k_ref5_1 : k_ref5;
    }
    if (rid == 6u) {
        if (out_len) *out_len = 6u;
        return (step >= 1u) ? k_ref6_1 : k_ref6;
    }
    if (rid == 7u) {
        if (out_len) *out_len = 6u;
        return (step >= 1u) ? k_ref7_1 : k_ref7;
    }
    if (rid == 8u) {
        if (out_len) *out_len = 6u;
        return (step >= 1u) ? k_ref8_1 : k_ref8;
    }
    return mt_ref_prog(rid, out_len);
}

u32 mt_node_count(void) { return MT_MAX_NODES; }
const MemNode *mt_node_get(u32 id) { return (id < MT_MAX_NODES) ? &k_nodes[id] : &k_nodes[0]; }
u32 mt_region_count(void) { return MT_MAX_REGIONS; }
const MemRegionSpec *mt_region_get(u32 rid) { return (rid < MT_MAX_REGIONS) ? &k_regions[rid] : &k_regions[0]; }

u32 mt_region_quiz_total(u32 rid) {
    if (rid < 5u) return 3u;
    if (rid < MT_BOOT_REGION) return 2u;
    return 1u;
}

/* --- Rule 2 & 3: Pure size budgets & difficulty tolerance (NEVER read upgrades) --- */

u32 mt_clamp_tolerance(u32 tol) {
    if (tol < MT_TOL_MIN) return MT_TOL_MIN;
    if (tol > MT_TOL_MAX) return MT_TOL_MAX;
    return tol;
}

void mt_set_tolerance(MemTreeState *s, u32 tol) {
    if (!s) return;
    s->settings.tolerance = mt_clamp_tolerance(tol);
}

u32 mt_get_tolerance(const MemTreeState *s) {
    if (!s || s->settings.tolerance == 0u) return MT_TOL_NORMAL;
    return mt_clamp_tolerance(s->settings.tolerance);
}

/* Piecewise linear difficulty bounty multiplier x100:
 * Hard (120) -> 200 (2.0x), Normal (150) -> 150 (1.5x),
 * Relaxed (200) -> 120 (1.2x), Easy (400) -> 100 (1.0x). */
u32 mt_diff_mult_x100(u32 tol) {
    tol = mt_clamp_tolerance(tol);
    if (tol <= MT_TOL_HARD) return 200u;
    if (tol <= MT_TOL_NORMAL) {
        return 200u - (50u * (tol - MT_TOL_HARD)) / (MT_TOL_NORMAL - MT_TOL_HARD);
    }
    if (tol <= MT_TOL_RELAXED) {
        return 150u - (30u * (tol - MT_TOL_NORMAL)) / (MT_TOL_RELAXED - MT_TOL_NORMAL);
    }
    if (tol < MT_TOL_EASY) {
        return 120u - (20u * (tol - MT_TOL_RELAXED)) / (MT_TOL_EASY - MT_TOL_RELAXED);
    }
    return 100u;
}

/* Rule 2 & 3: budget_size = ceil(par_size * tolerance / 100). Pure; never reads upgrades. */
u32 mt_region_budget_size(u32 rid, u32 tol) {
    u32 par_size = mt_region_get(rid)->par_size;
    u32 t = mt_clamp_tolerance(tol);
    return (par_size * t + 99u) / 100u;
}

u32 mt_region_budget(u32 rid) {
    return mt_region_budget_size(rid, MT_TOL_NORMAL);
}

/* Rule 2: Runaway-loop cap = max(16, 16 * par_steps). Pure; never reads upgrades. */
u32 mt_region_step_cap(u32 rid) {
    u32 ps = mt_region_get(rid)->par_steps;
    u32 cap = ps * 16u;
    return cap < 16u ? 16u : cap;
}

u32 mt_region_unrolled_size(u32 rid) {
    return mt_region_get(rid)->unrolled_size;
}

u32 mt_base_bytes_for_bits(u32 total_bits) {
    if (total_bits <= 1u)   return 40u;
    if (total_bits <= 4u)   return 80u;
    if (total_bits <= 8u)   return 160u;
    if (total_bits <= 32u)  return 320u;
    return 320u + (total_bits * 3u);
}

/* Rule 4: eff = clamp((par_size / size)^2 * sqrt(par_steps / steps), 0, 1.5), fixed-point x1000 */
u32 mt_calc_eff_x1000(u32 par_size, u32 size, u32 par_steps, u32 steps) {
    if (par_size == 0u || size == 0u || par_steps == 0u || steps == 0u) return 0u;
    u64 size_sq_1000 = ((u64)par_size * (u64)par_size * 1000ULL) / ((u64)size * (u64)size);
    if (size_sq_1000 > 4000ULL) size_sq_1000 = 4000ULL;
    u64 step_ratio_1e6 = ((u64)par_steps * 1000000ULL) / (u64)steps;
    if (step_ratio_1e6 > 16000000ULL) step_ratio_1e6 = 16000000ULL;
    u64 sqrt_steps_1000 = isqrt64(step_ratio_1e6);
    u64 eff = (size_sq_1000 * sqrt_steps_1000) / 1000ULL;
    if (eff > 1500ULL) eff = 1500ULL;
    return (u32)eff;
}

u32 mt_calc_bounty(u32 base, u32 size, u32 par_size, u32 steps, u32 par_steps, u32 tol, u32 upg_mult_x100) {
    u32 eff = mt_calc_eff_x1000(par_size, size, par_steps, steps);
    if (eff == 0u || base == 0u) return 0u;
    u32 dmult = mt_diff_mult_x100(tol);
    if (upg_mult_x100 < 100u) upg_mult_x100 = 100u;
    u64 num = (u64)base * (u64)eff * (u64)dmult * (u64)upg_mult_x100;
    u32 out = (u32)(num / 10000000ULL);
    if (out == 0u) out = 1u;
    return out;
}

/* --- Rule 1: Lesson + Quiz instruction unlocks (NEVER read upgrades) --- */

u32 mt_insn_group_count(void) { return MT_MAX_INSN_GROUPS; }
const MtInsnGroup *mt_insn_group_get(u32 g) {
    return (g < MT_MAX_INSN_GROUPS) ? &k_insn_groups[g] : &k_insn_groups[0];
}

u32 mt_insn_group_unlocked(const MemTreeState *s, u32 group_id) {
    if (!s || group_id >= MT_MAX_INSN_GROUPS) return 0u;
    u32 both = s->lesson_done_mask & s->quiz_passed_mask;
    return (both >> group_id) & 1u;
}

u32 mt_op_unlocked(const MemTreeState *s, u32 op) {
    if (!s || op >= MTOP_COUNT) return 0u;
    u32 both = s->lesson_done_mask & s->quiz_passed_mask;
    u32 mask = 0u;
    for (u32 g = 0u; g < MT_MAX_INSN_GROUPS; g++) {
        if ((both >> g) & 1u) mask |= k_insn_groups[g].op_mask;
    }
    return (mask >> op) & 1u;
}

u32 mt_region_missing_insn_group(const MemTreeState *s, u32 rid) {
    if (!s || rid >= MT_BOOT_REGION) return 0u;
    u32 req = (u32)k_regions[rid].req_insn_group_mask;
    u32 both = s->lesson_done_mask & s->quiz_passed_mask;
    u32 missing = req & (~both);
    if (missing == 0u) return 0u;
    for (u32 g = 1u; g < MT_MAX_INSN_GROUPS; g++) {
        if ((missing >> g) & 1u) return g;
    }
    return 0u;
}

u32 mt_complete_lesson(MemTreeState *s, u32 group_id) {
    if (!s || group_id >= MT_MAX_INSN_GROUPS) return 0u;
    u32 already = (s->lesson_done_mask >> group_id) & 1u;
    s->lesson_done_mask |= (1u << group_id);
    if (!already && group_id > 0u) {
        u32 bonus = mt_upgrade_lesson_bonus(s);
        if (bonus > 0u) {
            s->recovered_bytes += bonus;
            s->total_bytes_earned += bonus;
        }
    }
    return 1u;
}

u32 mt_pass_quiz(MemTreeState *s, u32 group_id) {
    if (!s || group_id >= MT_MAX_INSN_GROUPS) return 0u;
    s->quiz_passed_mask |= (1u << group_id);
    return 1u;
}

u32 mt_complete_chapter(MemTreeState *s, u32 ch) {
    if (!s || ch >= 11u) return 0u;
    s->chapter_done_mask |= (1u << ch);
    for (u32 g = 0u; g < MT_MAX_INSN_GROUPS; g++) {
        if (k_insn_groups[g].chapter == ch) {
            mt_complete_lesson(s, g);
        }
    }
    return 1u;
}

u32 mt_pass_chapter_quiz(MemTreeState *s, u32 ch) {
    if (!s || ch >= 11u) return 0u;
    for (u32 g = 0u; g < MT_MAX_INSN_GROUPS; g++) {
        if (k_insn_groups[g].chapter == ch) {
            mt_pass_quiz(s, g);
        }
    }
    return 1u;
}

/* Rule 1: Hardware auto-advances with 0 Byte cost, no drone tier, no upgrade gate */
u32 mt_can_power_region(const MemTreeState *s, u32 rid, u32 drone_tier) {
    (void)drone_tier;
    if (!s || rid >= MT_BOOT_REGION) return 0u;
    if ((s->powered_mask >> rid) & 1u) return 0u;
    if (rid > 0u && (((s->repaired_mask >> (rid - 1u)) & 1u) == 0u)) return 0u;
    return 1u;
}

u32 mt_power_region(MemTreeState *s, u32 rid, u32 drone_tier) {
    if (!mt_can_power_region(s, rid, drone_tier)) return 0u;
    s->powered_mask |= (1u << rid);
    return 1u;
}

/* --- Rule 4: Earnings-only Byte upgrades (isolated from all progression/budget/unlock logic) --- */

u32 mt_upgrade_count(void) { return MT_MAX_UPGRADES; }
const MtUpgradeNode *mt_upgrade_get(u32 uid) {
    return (uid < MT_MAX_UPGRADES) ? &k_upgrades[uid] : &k_upgrades[0];
}

static u32 mt_upgrade_next_cost(u32 uid, u32 cur_lvl) {
    const MtUpgradeNode *u = mt_upgrade_get(uid);
    u32 cost = u->cost_bytes;
    for (u32 i = 0u; i < cur_lvl; i++) cost = (cost * 3u) / 2u;
    return cost;
}

u32 mt_can_buy_upgrade(const MemTreeState *s, u32 uid) {
    if (!s || uid >= MT_MAX_UPGRADES) return 0u;
    const MtUpgradeNode *u = &k_upgrades[uid];
    if (s->upgrade_lvl[uid] >= u->max_level) return 0u;
    if (u->parent >= 0 && s->upgrade_lvl[(u32)u->parent] == 0u) return 0u;
    u32 cost = mt_upgrade_next_cost(uid, s->upgrade_lvl[uid]);
    return s->recovered_bytes >= cost ? 1u : 0u;
}

u32 mt_buy_upgrade(MemTreeState *s, u32 uid) {
    if (!mt_can_buy_upgrade(s, uid)) return 0u;
    u32 cost = mt_upgrade_next_cost(uid, s->upgrade_lvl[uid]);
    s->recovered_bytes -= cost;
    s->upgrade_lvl[uid]++;
    return 1u;
}

u32 mt_upgrade_bounty_mult_x100(const MemTreeState *s) {
    u32 mult = 100u;
    if (!s) return mult;
    for (u32 i = 0u; i < MT_MAX_UPGRADES; i++) {
        if (k_upgrades[i].kind == 0u || k_upgrades[i].kind == 4u) {
            mult += (u32)s->upgrade_lvl[i] * (u32)k_upgrades[i].bonus_val;
        }
    }
    return mult;
}

u32 mt_upgrade_lesson_bonus(const MemTreeState *s) {
    u32 bonus = 0u;
    if (!s) return bonus;
    for (u32 i = 0u; i < MT_MAX_UPGRADES; i++) {
        if (k_upgrades[i].kind == 1u) {
            bonus += (u32)s->upgrade_lvl[i] * (u32)k_upgrades[i].bonus_val;
        }
    }
    return bonus;
}

u32 mt_upgrade_quiz_streak_pct(const MemTreeState *s) {
    u32 pct = 0u;
    if (!s) return pct;
    for (u32 i = 0u; i < MT_MAX_UPGRADES; i++) {
        if (k_upgrades[i].kind == 2u) {
            pct += (u32)s->upgrade_lvl[i] * (u32)k_upgrades[i].bonus_val;
        }
    }
    return pct;
}

u32 mt_upgrade_par_star_pct(const MemTreeState *s) {
    u32 pct = 0u;
    if (!s) return pct;
    for (u32 i = 0u; i < MT_MAX_UPGRADES; i++) {
        if (k_upgrades[i].kind == 3u) {
            pct += (u32)s->upgrade_lvl[i] * (u32)k_upgrades[i].bonus_val;
        }
    }
    return pct;
}

/* --- Address decoding & geometry --- */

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

static u8 fault_to_dmg_code(u8 fault) {
    if (fault == FLT_FLIP)   return (u8)MTDMG_FLIP;
    if (fault == FLT_STUCK1) return (u8)MTDMG_STUCK1;
    if (fault == FLT_STUCK0) return (u8)MTDMG_STUCK0;
    if (fault == FLT_SHIFT)  return (u8)MTDMG_SHIFT;
    if (fault == FLT_LOST)   return (u8)MTDMG_LOST;
    return (u8)MTDMG_FLIP;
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
        else if (rid == 3u) g = (qstep == 0u) ? 0x15u : (qstep == 1u ? 0x55u : 0x15u);
        else if (rid == 4u) g = (qstep == 0u) ? 0x5Au : (qstep == 1u ? 0xA5u : 0x3Cu);
        else if (rid == 5u) {
            u32 base = (qstep == 0u) ? 0x5Au : 0x3Cu;
            g = (r == 0u) ? base : ((base ^ 0x33u) & mask);
        }
        else if (rid == 6u) {
            g = (((0x24u + r * 0x11u) ^ (qstep ? 0x42u : 0x00u)) & mask) | 0x02u;
        }
        else if (rid == 7u) {
            u32 cmask = (qstep == 0u) ? 0x55u : 0x0Fu;
            g = (((r * 0x15u) ^ 0x51u) & cmask) | (qstep == 0u ? 0x01u : 0x05u);
        }
        else if (rid == 8u) {
            if (qstep == 0u) g = (((0x15u ^ (r * 0x0Bu)) & 0x3Fu) | 0x05u);
            else             g = (((0x2Bu ^ (r * 0x13u)) & 0x7Fu) | 0x03u);
        }
        else if (rid == 9u) g = (u32)k_fb_art[r & 15u];
        else                g = ((0xA55A1357u ^ (r * 0x01010101u) ^ (rid * 0x11111111u) ^ (qstep * 0x07070707u)) & mask);
        s->good[r] = g;
        s->addr_table[r] = MT_MEM_WORDS_BASE + (remap_row(rid, r, sp->rows) << 2);

        u32 orig_b = g;
        if (!is_hole_row(rid, r)) {
            if (rid == 0u) {
                orig_b = g ^ 1u;
            } else if (rid == 1u) {
                orig_b = 0xFu; /* stuck-at-1 bits; clear to match GOOD via andi */
            } else if (rid == 2u) {
                orig_b = (qstep == 0u) ? 0x00u : (qstep == 1u ? 0x02u : 0x81u); /* stuck-at-0; restore via ori */
            } else if (rid == 3u) {
                u32 sh = (qstep == 0u) ? 2u : (qstep == 1u ? 1u : 3u);
                orig_b = (g << sh) & mask;
            } else if (rid == 4u) {
                u32 flip = (qstep == 0u) ? 0x0Fu : (qstep == 1u ? 0x03u : 0x05u);
                orig_b = (g ^ flip) & mask;
            } else if (rid == 5u) {
                u32 flip = (qstep == 0u) ? 0x0Fu : 0x03u;
                orig_b = (g ^ flip) & mask;
            } else if (rid == 6u) {
                u32 flip = (qstep == 0u) ? 0x01u : 0x0Fu;
                orig_b = (g ^ flip) & mask;
            } else if (rid == 7u) {
                u32 noise = (qstep == 0u)
                    ? (0xAAu & (((r + 1u) * 0x22u) | 0x2Au))
                    : (0xF0u & (((r + 1u) << 4) | 0x30u));
                orig_b = (g | noise) & mask;
            } else if (rid == 9u) {
                u32 pat = (qstep == 0u) ? ((r & 1u) ? 0x5555u : 0xAAAAu) : ((r & 1u) ? 0x3333u : 0xCCCCu);
                orig_b = g ^ (pat & mask);
            } else if (sp->fault == FLT_STUCK1) {
                u32 raw_stuck = (qstep == 0u) ? 0x00FF003Cu : 0x0F000C30u;
                u32 stuck = raw_stuck & (~g) & mask;
                if (!stuck) stuck = (~g) & mask;
                if (!stuck) { g &= ~1u; s->good[r] = g; stuck = 1u; }
                orig_b = (g | stuck) & mask;
            } else if (sp->fault == FLT_STUCK0) {
                u32 raw_stuck = (qstep == 0u) ? 0x00FF003Cu : 0x0F000C30u;
                u32 stuck = raw_stuck & g & mask;
                if (!stuck) stuck = g & mask;
                orig_b = g & (~stuck);
            } else if (sp->fault == FLT_SHIFT) {
                u32 sh = (qstep == 0u) ? 2u : 1u;
                orig_b = (g << sh) & mask;
            } else {
                u32 syn = ((qstep == 0u ? 0x0F0F00F0u : 0x333300CCu) ^ (r * 0x00130029u)) & mask;
                if (!syn) syn = 1u;
                orig_b = g ^ syn;
            }
        }
        s->orig_bad[r] = orig_b;
        if (already || is_hole_row(rid, r)) {
            s->bad[r] = g;
            s->dmg_table[r] = (u8)MTDMG_OK;
        } else {
            s->bad[r] = orig_b;
            s->dmg_table[r] = fault_to_dmg_code(sp->fault);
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
    s->settings.tolerance = MT_TOL_NORMAL;   /* Rule 3: default Normal = 150 */
    s->lesson_done_mask = (1u << MT_IG_STARTER);
    s->quiz_passed_mask = (1u << MT_IG_STARTER); /* Starter: xori / li / addi unlocked */
    s->powered_mask = 1u;                    /* Region 0 ready; R1..R9 auto-power on repair */
    s->prog_len = 0u;                        /* Start empty — player writes their own RV32I solution */
    mt_select_region(s, 0u);
}

/* Credit drone-mined Bytes into the shared single-currency Byte bank. */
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

/* Rule 5: Read-only preload header string shown above program strip */
u32 mt_fmt_preload_header(const MemTreeState *s, u32 rid, char *out, u32 cap) {
    Buf b = buf_init(out, cap);
    if (rid >= MT_MAX_REGIONS) return 0u;
    const MemRegionSpec *sp = &k_regions[rid];
    if (!sp->has_mem_tables) {
        buf_s(&b, "# a0 = word (bad)  a1 = target (good)  a2 = 1  a3 = ");
        if (sp->bits == 1u) buf_s(&b, "0x1");
        else if (sp->bits == 4u) buf_s(&b, "0xF");
        else if (sp->bits == 8u) buf_s(&b, "0xFF");
        else buf_s(&b, "0xFFFFFFFF");
        (void)s;
        return b.n;
    }
    if (rid == 4u) {
        buf_s(&b, "# a0 = 0x8000_0000 (RAM cell address; use 0(a0))");
    } else if (rid == 5u) {
        buf_s(&b, "# a0 = 0x8000_0000 (RAM base: Row 0 = 0(a0), Row 1 = 4(a0))");
    } else if (rid >= 6u && rid <= 8u) {
        buf_s(&b, "# a0 = 0x8000_0000 (RAM rows, +4 bytes each)  a2 = ");
        buf_i(&b, (i32)sp->rows);
        buf_s(&b, " (loop counter)");
    } else if (rid == 9u || rid == 11u) {
        buf_s(&b, "# a0 = 0x8000_0000 (words)  a2 = ");
        buf_i(&b, (i32)sp->rows);
        buf_s(&b, sp->fault == FLT_STUCK1 ? "  a4 = 0x8000_0800 (clear mask)" : "  a4 = 0x8000_0800 (syndrome)");
    } else if (rid == 10u) {
        buf_s(&b, "# a0 = 0x8000_0000 (words)  a1 = 0x8000_0400 (dmg byte)  a2 = ");
        buf_i(&b, (i32)sp->rows);
        buf_s(&b, "  a4 = 0x8000_0800 (syndrome)");
    } else {
        buf_s(&b, "# a0 = 0x8000_0000 (words)  a2 = ");
        buf_i(&b, (i32)sp->rows);
        buf_s(&b, "  a4 = 0x8000_0800 (syndrome)  a5 = 0x8000_0C00 (remap)");
    }
    (void)s;
    return b.n;
}

/* Execute a real RV32I program against the active region with Rules v2 enforcement:
 * - Primary metric: static program size <= budget_size = ceil(par_size * tolerance / 100)
 * - Secondary metric: executed steps (runaway cap = max(16, 16 * par_steps))
 * - One-time repair: repeat runs pay 0 bounty; hardware auto-advances on first clear
 * - Real virtual memory preloaded at a0/a1/a4/a5 for R4..R9 (+ legacy gp MMIO) */
u32 mt_run_program(MemTreeState *s, const MtInstr *prog, u32 len, MtRunResult *out) {
    MtRunResult res;
    { u8 *p = (u8 *)&res; for (u32 i = 0u; i < (u32)sizeof res; i++) p[i] = 0u; }
    if (!s || !prog || len == 0u || len > MT_MAX_PROG || s->active_region >= MT_BOOT_REGION) {
        if (out) *out = res;
        return MT_RES_INCOMPLETE;
    }
    u32 rid = s->active_region;
    const MemRegionSpec *sp = &k_regions[rid];
    u32 mask = width_mask(sp->bits);
    u32 tol = mt_get_tolerance(s);
    u32 par_size = sp->par_size;
    u32 par_steps = sp->par_steps;
    u32 budget_size = mt_region_budget_size(rid, tol);
    u32 step_cap = mt_region_step_cap(rid);

    res.prog_size = len;
    res.budget_size = budget_size;
    res.par_size = par_size;
    res.par_steps = par_steps;
    res.step_cap = step_cap;
    res.budget = budget_size;
    res.par = par_size;
    res.next_region = rid;

    /* Enforce hardware powered (prior region repaired) and lesson+quiz opcode unlock.
     * Note: "Try anyway" IS allowed on a powered region with already-unlocked instructions. */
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
    u32 work_aux[MT_MAX_WORDS];
    u32 saved_mask = s->repaired_mask;
    s->repaired_mask &= ~(1u << rid);
    mt_select_region(s, rid);
    s->repaired_mask = saved_mask;
    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) {
        work_bad[r] = ((s->repaired_mask >> rid) & 1u) ? s->orig_bad[r] : s->bad[r];
        if (sp->fault == FLT_STUCK1) {
            u32 stuck = (work_bad[r] & (~s->good[r])) & mask;
            work_aux[r] = (~stuck) & mask; /* clear mask: bad & aux == good */
        } else if (sp->fault == FLT_STUCK0) {
            u32 missing = ((~work_bad[r]) & s->good[r]) & mask;
            work_aux[r] = missing; /* set mask: bad | aux == good */
        } else {
            work_aux[r] = (work_bad[r] ^ s->good[r]) & mask; /* ECC syndrome: bad ^ aux == good */
        }
    }

    u32 regs[32];
    for (u32 i = 0u; i < 32u; i++) regs[i] = 0u;
    if (sp->has_mem_tables) {
        regs[R_A0] = MT_MEM_WORDS_BASE;
        regs[R_A1] = MT_MEM_DMG_BASE;
        regs[R_A2] = sp->rows;
        regs[R_A3] = mask;
        regs[R_A4] = MT_MEM_GOOD_BASE;
        if (sp->has_addr_table) regs[R_A5] = MT_MEM_ADDR_BASE;
    } else {
        regs[R_A0] = work_bad[0];
        regs[R_A1] = s->good[0];
        regs[R_A2] = sp->rows;
        regs[R_A3] = mask;
    }

    u32 cur_row = 0u;
    u32 pc = 0u;
    u32 used = 0u;
    u32 wrote_bad = 0u;
    u32 hit_step_cap = 0u;

    while (pc < len) {
        if (used >= step_cap) {
            hit_step_cap = 1u;
            break;
        }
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
        case MTOP_LW: {
            u32 addr = regs[rs1] + (u32)in->imm;
            if (addr >= MT_MEM_WORDS_BASE && addr < MT_MEM_WORDS_BASE + MT_MAX_WORDS * 4u) {
                u32 idx = (addr - MT_MEM_WORDS_BASE) >> 2;
                regs[rd] = (idx < sp->rows) ? work_bad[idx] : 0u;
            } else if (addr >= MT_MEM_GOOD_BASE && addr < MT_MEM_GOOD_BASE + MT_MAX_WORDS * 4u) {
                u32 idx = (addr - MT_MEM_GOOD_BASE) >> 2;
                regs[rd] = (idx < sp->rows) ? work_aux[idx] : 0u;
            } else if (addr >= MT_MEM_ADDR_BASE && addr < MT_MEM_ADDR_BASE + MT_MAX_WORDS * 4u) {
                u32 idx = (addr - MT_MEM_ADDR_BASE) >> 2;
                regs[rd] = (idx < sp->rows) ? s->addr_table[idx] : 0u;
            } else if (addr >= MT_MEM_DMG_BASE && addr < MT_MEM_DMG_BASE + MT_MAX_WORDS) {
                u32 idx = addr - MT_MEM_DMG_BASE;
                regs[rd] = (idx < sp->rows) ? (u32)s->dmg_table[idx] : 0u;
            } else if (rs1 == R_GP) {
                if (in->imm == MT_MMIO_BAD)         regs[rd] = cur_row < sp->rows ? work_bad[cur_row] : 0u;
                else if (in->imm == MT_MMIO_GOOD)   regs[rd] = cur_row < sp->rows ? s->good[cur_row] : 0u;
                else if (in->imm == MT_MMIO_ROW)    regs[rd] = cur_row;
                else if (in->imm == MT_MMIO_ROWS)   regs[rd] = sp->rows;
                else if (in->imm == MT_MMIO_PARITY) regs[rd] = s->parity_word;
                else if (in->imm == MT_MMIO_HOLE)   regs[rd] = is_hole_row(rid, cur_row);
                else if (in->imm == MT_MMIO_REMAP)  regs[rd] = remap_row(rid, cur_row, sp->rows);
                else if (in->imm == MT_MMIO_STRIDE) regs[rd] = (sp->shape == RSH_LSHAPE && cur_row >= (sp->rows / 2u)) ? 2u : 1u;
            } else {
                regs[rd] = 0u;
            }
            break;
        }
        case MTOP_LBU: {
            u32 addr = regs[rs1] + (u32)in->imm;
            if (addr >= MT_MEM_DMG_BASE && addr < MT_MEM_DMG_BASE + MT_MAX_WORDS) {
                u32 idx = addr - MT_MEM_DMG_BASE;
                regs[rd] = (idx < sp->rows) ? (u32)s->dmg_table[idx] : 0u;
            } else if (addr >= MT_MEM_WORDS_BASE && addr < MT_MEM_WORDS_BASE + MT_MAX_WORDS * 4u) {
                u32 off = addr - MT_MEM_WORDS_BASE;
                u32 idx = off >> 2;
                u32 sh = (off & 3u) << 3;
                regs[rd] = (idx < sp->rows) ? ((work_bad[idx] >> sh) & 0xFFu) : 0u;
            } else if (addr >= MT_MEM_GOOD_BASE && addr < MT_MEM_GOOD_BASE + MT_MAX_WORDS * 4u) {
                u32 off = addr - MT_MEM_GOOD_BASE;
                u32 idx = off >> 2;
                u32 sh = (off & 3u) << 3;
                regs[rd] = (idx < sp->rows) ? ((work_aux[idx] >> sh) & 0xFFu) : 0u;
            } else {
                regs[rd] = 0u;
            }
            break;
        }
        case MTOP_SW: {
            u32 addr = regs[rs1] + (u32)in->imm;
            if (addr >= MT_MEM_WORDS_BASE && addr < MT_MEM_WORDS_BASE + MT_MAX_WORDS * 4u) {
                u32 idx = (addr - MT_MEM_WORDS_BASE) >> 2;
                if (idx < sp->rows) {
                    work_bad[idx] = regs[rs2] & mask;
                    wrote_bad = 1u;
                }
            } else if (rs1 == R_GP) {
                if (in->imm == MT_MMIO_BAD && cur_row < sp->rows) {
                    work_bad[cur_row] = regs[rs2] & mask;
                    wrote_bad = 1u;
                } else if (in->imm == MT_MMIO_ROW) {
                    cur_row = sp->rows ? (regs[rs2] % sp->rows) : 0u;
                }
            }
            break;
        }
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

    /* Single-word register-only strip convenience: committing a0 allows 1-instruction par_size=1 solutions */
    if (sp->rows == 1u && !sp->has_mem_tables && !wrote_bad) {
        work_bad[0] = regs[R_A0] & mask;
    }

    /* Record exact program output for live UI feedback even on retry */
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

    /* Runaway loop cap -> friendly "not yet" (never crashes, free retry) */
    if (hit_step_cap) {
        res.outcome = MT_RES_OVER_BUDGET;
        if (s->quiz_mistakes[rid] < 65535u) s->quiz_mistakes[rid]++;
        if (s->over_budget_streak[rid] < 255u) s->over_budget_streak[rid]++;
        mt_select_region(s, rid);
        s->last_run = res;
        if (out) *out = res;
        return res.outcome;
    }

    /* Primary metric check: static program size > budget_size -> "not yet" (free retry) */
    if (len > budget_size) {
        res.outcome = MT_RES_OVER_BUDGET;
        res.too_long_loop_hint = sp->needs_loops ? 1u : 0u;
        if (s->quiz_mistakes[rid] < 65535u) s->quiz_mistakes[rid]++;
        if (s->over_budget_streak[rid] < 255u) s->over_budget_streak[rid]++;
        mt_select_region(s, rid);
        s->last_run = res;
        if (out) *out = res;
        return res.outcome;
    }

    if (broken > 0u) {
        res.outcome = MT_RES_INCOMPLETE;
        if (s->quiz_mistakes[rid] < 65535u) s->quiz_mistakes[rid]++;
        mt_select_region(s, rid);
        s->last_run = res;
        if (out) *out = res;
        return res.outcome;
    }

    /* Success within size budget! Check multi-question quiz progress before final repair */
    s->over_budget_streak[rid] = 0u;
    u32 was_repaired = (s->repaired_mask >> rid) & 1u;
    u32 qtot = mt_region_quiz_total(rid);
    res.eff_x1000 = mt_calc_eff_x1000(par_size, len, par_steps, used);
    res.is_star = (len <= par_size) ? 1u : 0u;

    if (!was_repaired && (u32)s->quiz_step[rid] + 1u < qtot) {
        s->quiz_step[rid]++;
        mt_select_region(s, rid); /* Load next fault variant; keep editor code intact */
        s->last_out_valid = 0u;
        res.outcome = MT_RES_STEP_OK;
        res.bounty_paid = 0u;
        res.next_region = rid;
        s->last_run = res;
        if (out) *out = res;
        return res.outcome;
    }

    /* Final question passed -> Rule 1: One-time repair! No repeat bounty farming. */
    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) s->bad[r] = work_bad[r];

    if (!was_repaired) {
        u32 upg_mult = mt_upgrade_bounty_mult_x100(s);
        if (res.is_star) upg_mult += mt_upgrade_par_star_pct(s);
        if (s->quiz_mistakes[rid] == 0u) upg_mult += mt_upgrade_quiz_streak_pct(s);
        u32 bounty = mt_calc_bounty(sp->bytes_reward, len, par_size, used, par_steps, tol, upg_mult);

        s->quiz_step[rid] = (u8)qtot;
        s->repaired_mask |= (1u << rid);
        if (res.is_star) s->star_mask |= (1u << rid);
        s->best_size[rid] = (u16)len;
        s->best_steps[rid] = (u16)used;
        s->best_ticks[rid] = (u16)used;
        s->best_bounty[rid] = bounty;
        s->recovered_bytes += bounty;
        s->total_bytes_earned += bounty;
        res.bounty_paid = bounty;

        /* Rule 1: Hardware auto-advances and powers next region with 0 Byte cost */
        if (rid + 1u < MT_MAX_REGIONS) {
            s->powered_mask |= (1u << (rid + 1u));
        }
    } else {
        /* Already repaired once: strictly 0 Bytes on repeat runs */
        res.bounty_paid = 0u;
        if (res.is_star) s->star_mask |= (1u << rid);
        if (s->best_size[rid] == 0u || len < s->best_size[rid]) s->best_size[rid] = (u16)len;
        if (s->best_steps[rid] == 0u || used < s->best_steps[rid]) {
            s->best_steps[rid] = (u16)used;
            s->best_ticks[rid] = (u16)used;
        }
    }

    res.outcome = res.is_star ? MT_RES_PAR : MT_RES_OK;

    /* Auto-advance to next unrepaired region (or CPU Boot Core 10 when all 10 are fixed) */
    u32 next_r = rid;
    if (!was_repaired) {
        next_r = MT_BOOT_REGION;
        for (u32 k = 0u; k < MT_BOOT_REGION; k++) {
            u32 cand = (rid + 1u + k) % MT_BOOT_REGION;
            if (((s->repaired_mask >> cand) & 1u) == 0u) {
                next_r = cand;
                s->powered_mask |= (1u << cand);
                break;
            }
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
    if (s->active_region + 1u < MT_MAX_REGIONS) s->powered_mask |= (1u << (s->active_region + 1u));
    s->recovered_bytes += k_regions[s->active_region].bytes_reward;
    s->total_bytes_earned += k_regions[s->active_region].bytes_reward;
    if (s->active_region == MT_BOOT_REGION) s->cpu_booted = 1u;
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

/* Rule 1: CPU boot requires all 10 memory regions repaired (0x3FF) ONLY.
 * No upgrade or Byte cost may ever gate CPU boot. */
u32 mt_boot_cpu(MemTreeState *s) {
    if (!s) return 0u;
    if ((s->repaired_mask & MT_BOOT_MASK) != MT_BOOT_MASK) return 0u;
    if (((s->repaired_mask >> MT_BOOT_REGION) & 1u) == 0u) {
        s->repaired_mask |= (1u << MT_BOOT_REGION);
        s->recovered_bytes += k_regions[MT_BOOT_REGION].bytes_reward;
        s->total_bytes_earned += k_regions[MT_BOOT_REGION].bytes_reward;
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
        const char *nm = (in->rs1 == R_GP) ? mt_mmio_name(in->imm) : 0;
        buf_s(&b, "lw "); buf_s(&b, rd); buf_s(&b, ", ");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_s(&b, "("); buf_s(&b, r1); buf_s(&b, ")");
        break;
    }
    case MTOP_LBU: {
        buf_s(&b, "lbu "); buf_s(&b, rd); buf_s(&b, ", ");
        buf_i(&b, in->imm);
        buf_s(&b, "("); buf_s(&b, r1); buf_s(&b, ")");
        break;
    }
    case MTOP_SW: {
        const char *nm = (in->rs1 == R_GP) ? mt_mmio_name(in->imm) : 0;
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
MT_EXPORT u32 mt_w_star_mask(void)           { return g_mt.star_mask; }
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
MT_EXPORT u32 mt_w_orig_bad(u32 row)         { return row < MT_MAX_WORDS ? g_mt.orig_bad[row] : 0u; }
MT_EXPORT u32 mt_w_good(u32 row)             { return row < MT_MAX_WORDS ? g_mt.good[row] : 0u; }
MT_EXPORT u32 mt_w_dmg(u32 row)              { return row < MT_MAX_WORDS ? (u32)g_mt.dmg_table[row] : 0u; }
MT_EXPORT u32 mt_w_addr_entry(u32 row)       { return row < MT_MAX_WORDS ? g_mt.addr_table[row] : 0u; }
MT_EXPORT u32 mt_w_broken_word(u32 row)      { return mt_broken_bits_word(&g_mt, row); }
MT_EXPORT u32 mt_w_broken_total(void)        { return mt_broken_bits_total(&g_mt); }
MT_EXPORT u32 mt_w_boot_cpu(void)            { return mt_boot_cpu(&g_mt); }
MT_EXPORT u32 mt_w_parity_word(void)         { return g_mt.parity_word; }
MT_EXPORT u32 mt_w_is_repaired(u32 r)        { return (r < MT_MAX_REGIONS) ? ((g_mt.repaired_mask >> r) & 1u) : 0u; }
MT_EXPORT u32 mt_w_is_star(u32 r)            { return (r < MT_MAX_REGIONS) ? ((g_mt.star_mask >> r) & 1u) : 0u; }
MT_EXPORT u32 mt_w_over_streak(u32 r)        { return (r < MT_MAX_REGIONS) ? g_mt.over_budget_streak[r] : 0u; }
MT_EXPORT u32 mt_w_best_size(u32 r)          { return (r < MT_MAX_REGIONS) ? g_mt.best_size[r] : 0u; }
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

/* Rule 3: Difficulty tolerance settings exports */
MT_EXPORT u32  mt_w_tolerance_get(void)      { return mt_get_tolerance(&g_mt); }
MT_EXPORT u32  mt_w_tolerance_set(u32 tol)   { mt_set_tolerance(&g_mt, tol); return mt_get_tolerance(&g_mt); }
MT_EXPORT u32  mt_w_diff_mult(void)          { return mt_diff_mult_x100(mt_get_tolerance(&g_mt)); }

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
MT_EXPORT u32 mt_w_last_prog_size(void)      { return g_mt.last_run.prog_size; }
MT_EXPORT u32 mt_w_last_budget_size(void)    { return g_mt.last_run.budget_size; }
MT_EXPORT u32 mt_w_last_par_size(void)       { return g_mt.last_run.par_size; }
MT_EXPORT u32 mt_w_last_used(void)           { return g_mt.last_run.used_ticks; }
MT_EXPORT u32 mt_w_last_budget(void)         { return g_mt.last_run.budget; }
MT_EXPORT u32 mt_w_last_bounty(void)         { return g_mt.last_run.bounty_paid; }
MT_EXPORT u32 mt_w_last_eff_x1000(void)      { return g_mt.last_run.eff_x1000; }
MT_EXPORT u32 mt_w_last_is_star(void)        { return g_mt.last_run.is_star; }
MT_EXPORT u32 mt_w_last_too_long_hint(void)  { return g_mt.last_run.too_long_loop_hint; }
MT_EXPORT u32 mt_w_last_next(void)           { return g_mt.last_run.next_region; }
MT_EXPORT u32 mt_w_last_out(u32 row)         { return row < MT_MAX_WORDS ? g_mt.last_out[row] : 0u; }
MT_EXPORT u32 mt_w_last_out_a0(void)         { return g_mt.last_out_a0; }
MT_EXPORT u32 mt_w_last_out_valid(void)      { return g_mt.last_out_valid; }
MT_EXPORT u32 mt_w_last_out_region(void)     { return g_mt.last_out_region; }

/* Rule 1: Lesson + Quiz instruction unlock exports */
MT_EXPORT u32 mt_w_insn_group_count(void)    { return mt_insn_group_count(); }
MT_EXPORT u32 mt_w_insn_group_chapter(u32 g) { return mt_insn_group_get(g)->chapter; }
MT_EXPORT u32 mt_w_insn_group_lesson(u32 g)  { return mt_insn_group_get(g)->lesson_puzzle; }
MT_EXPORT u32 mt_w_insn_group_name(u32 g)    { return mt_put(mt_insn_group_get(g)->name); }
MT_EXPORT u32 mt_w_insn_group_mnem(u32 g)    { return mt_put(mt_insn_group_get(g)->mnemonic); }
MT_EXPORT u32 mt_w_insn_group_unlocked(u32 g){ return mt_insn_group_unlocked(&g_mt, g); }
MT_EXPORT u32 mt_w_lesson_done_mask(void)    { return g_mt.lesson_done_mask; }
MT_EXPORT u32 mt_w_quiz_passed_mask(void)    { return g_mt.quiz_passed_mask; }
MT_EXPORT u32 mt_w_complete_lesson(u32 g)    { return mt_complete_lesson(&g_mt, g); }
MT_EXPORT u32 mt_w_pass_quiz(u32 g)          { return mt_pass_quiz(&g_mt, g); }
MT_EXPORT u32 mt_w_complete_chapter(u32 ch)  { return mt_complete_chapter(&g_mt, ch); }
MT_EXPORT u32 mt_w_pass_chapter_quiz(u32 ch) { return mt_pass_chapter_quiz(&g_mt, ch); }
MT_EXPORT u32 mt_w_chapter_done(u32 ch)      { return (ch < 11u) ? ((g_mt.chapter_done_mask >> ch) & 1u) : 0u; }
MT_EXPORT u32 mt_w_op_unlocked(u32 op)       { return mt_op_unlocked(&g_mt, op); }
MT_EXPORT u32 mt_w_region_missing_insn(u32 r){ return mt_region_missing_insn_group(&g_mt, r); }
MT_EXPORT u32 mt_w_can_power_region(u32 r, u32 dt) { return mt_can_power_region(&g_mt, r, dt); }
MT_EXPORT u32 mt_w_power_region(u32 r, u32 dt)     { return mt_power_region(&g_mt, r, dt); }

/* Rule 4: Earnings-only Byte upgrade exports (plus legacy mt_w_unlock_* aliases) */
MT_EXPORT u32 mt_w_upgrade_count(void)       { return mt_upgrade_count(); }
MT_EXPORT i32 mt_w_upgrade_parent(u32 u)     { return (i32)mt_upgrade_get(u)->parent; }
MT_EXPORT u32 mt_w_upgrade_lvl(u32 u)        { return u < MT_MAX_UPGRADES ? g_mt.upgrade_lvl[u] : 0u; }
MT_EXPORT u32 mt_w_upgrade_max(u32 u)        { return mt_upgrade_get(u)->max_level; }
MT_EXPORT u32 mt_w_upgrade_cost(u32 u)       { return u < MT_MAX_UPGRADES ? mt_upgrade_next_cost(u, g_mt.upgrade_lvl[u]) : 0u; }
MT_EXPORT u32 mt_w_upgrade_icon(u32 u)       { return mt_put(mt_upgrade_get(u)->icon); }
MT_EXPORT u32 mt_w_upgrade_name(u32 u)       { return mt_put(mt_upgrade_get(u)->name); }
MT_EXPORT u32 mt_w_upgrade_desc(u32 u)       { return mt_put(mt_upgrade_get(u)->desc); }
MT_EXPORT u32 mt_w_can_buy_upgrade(u32 u)    { return mt_can_buy_upgrade(&g_mt, u); }
MT_EXPORT u32 mt_w_buy_upgrade(u32 u)        { return mt_buy_upgrade(&g_mt, u); }
MT_EXPORT u32 mt_w_bounty_mult(void)         { return mt_upgrade_bounty_mult_x100(&g_mt); }

/* Backwards-compatible aliases for UI/tests reading mt_w_unlock_* */
MT_EXPORT u32 mt_w_unlock_count(void)        { return mt_upgrade_count(); }
MT_EXPORT i32 mt_w_unlock_parent(u32 u)      { return (i32)mt_upgrade_get(u)->parent; }
MT_EXPORT u32 mt_w_unlock_lvl(u32 u)         { return mt_w_upgrade_lvl(u); }
MT_EXPORT u32 mt_w_unlock_max(u32 u)         { return mt_upgrade_get(u)->max_level; }
MT_EXPORT u32 mt_w_unlock_cost(u32 u)        { return mt_w_upgrade_cost(u); }
MT_EXPORT u32 mt_w_unlock_icon(u32 u)        { return mt_put(mt_upgrade_get(u)->icon); }
MT_EXPORT u32 mt_w_unlock_name(u32 u)        { return mt_put(mt_upgrade_get(u)->name); }
MT_EXPORT u32 mt_w_unlock_desc(u32 u)        { return mt_put(mt_upgrade_get(u)->desc); }
MT_EXPORT u32 mt_w_can_buy_unlock(u32 u)     { return mt_can_buy_upgrade(&g_mt, u); }
MT_EXPORT u32 mt_w_buy_unlock(u32 u)         { return mt_buy_upgrade(&g_mt, u); }

/* Currency-only WASM exports */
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
        if ((mask >> r) & 1u) {
            g_mt.quiz_step[r] = (u8)mt_region_quiz_total(r);
            if (r + 1u < MT_MAX_REGIONS) g_mt.powered_mask |= (1u << (r + 1u));
        }
    }
    if ((mask >> MT_BOOT_REGION) & 1u) g_mt.cpu_booted = 1u;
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
MT_EXPORT u32 mt_w_reg_needs_loops(u32 r)    { return (u32)mt_region_get(r)->needs_loops; }
MT_EXPORT u32 mt_w_reg_par_size(u32 r)       { return (u32)mt_region_get(r)->par_size; }
MT_EXPORT u32 mt_w_reg_par_steps(u32 r)      { return (u32)mt_region_get(r)->par_steps; }
MT_EXPORT u32 mt_w_reg_unrolled_size(u32 r)  { return (u32)mt_region_get(r)->unrolled_size; }
MT_EXPORT u32 mt_w_reg_par(u32 r)            { return (u32)mt_region_get(r)->par_size; }
MT_EXPORT u32 mt_w_reg_budget_size(u32 r)    { return mt_region_budget_size(r, mt_get_tolerance(&g_mt)); }
MT_EXPORT u32 mt_w_reg_budget(u32 r)         { return mt_region_budget_size(r, mt_get_tolerance(&g_mt)); }
MT_EXPORT u32 mt_w_reg_step_cap(u32 r)       { return mt_region_step_cap(r); }
MT_EXPORT u32 mt_w_reg_bytes(u32 r)          { return mt_region_get(r)->bytes_reward; }
MT_EXPORT u32 mt_w_reg_has_mem_tables(u32 r) { return (u32)mt_region_get(r)->has_mem_tables; }
MT_EXPORT u32 mt_w_reg_has_addr_table(u32 r) { return (u32)mt_region_get(r)->has_addr_table; }
MT_EXPORT u32 mt_w_reg_preload_hdr(u32 r)    { return mt_fmt_preload_header(&g_mt, r, g_mt_text, sizeof g_mt_text); }
MT_EXPORT u32 mt_w_reg_lesson(u32 r)         { return (u32)mt_region_get(r)->lesson_puzzle; }
MT_EXPORT u32 mt_w_reg_chapter(u32 r)        { return (u32)mt_region_get(r)->chapter; }
MT_EXPORT u32 mt_w_reg_title(u32 r)          { return mt_put(mt_region_get(r)->title); }
MT_EXPORT u32 mt_w_reg_hint(u32 r)           { return mt_put(mt_region_get(r)->fix_hint); }
MT_EXPORT u32 mt_w_reg_insn(u32 r)           { return mt_put(mt_region_get(r)->req_insn); }
MT_EXPORT u32 mt_w_reg_req_ig_mask(u32 r)    { return (u32)mt_region_get(r)->req_insn_group_mask; }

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
