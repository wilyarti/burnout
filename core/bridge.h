/* BURNOUT: Bridge (Act II — Socket 0: The Scorched Co-Processor).
 * CISC->RISC translation, hardware failure workarounds, pipeline hazards,
 * watchdog timing, and dead-FPU software floating-point puzzles in flat C99.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#ifndef BURNOUT_BRIDGE_H
#define BURNOUT_BRIDGE_H

#include "util.h"

#define BR_MAX_PROG   32u
#define BR_MAX_MEM    64u   /* 64 bytes of scratchpad SRAM at 0x100..0x13F */
#define BR_MEM_BASE   0x100u
#define BR_REGS       10u   /* x0, sp, a0, a1, a2, a3, t0, t1, t2, s0 */
#define BR_PUZZLES    14u
#define BR_WINGS      4u
#define BR_MAX_CASES  3u

/* Register indices (mapped to canonical RV32I ABI names) */
enum {
    BRR_ZERO = 0, /* x0 */
    BRR_SP   = 1, /* sp */
    BRR_A0   = 2, /* a0 */
    BRR_A1   = 3, /* a1 */
    BRR_A2   = 4, /* a2 */
    BRR_A3   = 5, /* a3 */
    BRR_T0   = 6, /* t0 */
    BRR_T1   = 7, /* t1 */
    BRR_T2   = 8, /* t2 */
    BRR_S0   = 9  /* s0 */
};

/* RV32I Instruction opcodes supported by The Bridge VM */
enum {
    BROP_LI = 0,   /* li rd, imm */
    BROP_MV,       /* mv rd, rs1 */
    BROP_ADD,      /* add rd, rs1, rs2 */
    BROP_SUB,      /* sub rd, rs1, rs2 */
    BROP_ADDI,     /* addi rd, rs1, imm */
    BROP_AND,      /* and rd, rs1, rs2 */
    BROP_ANDI,     /* andi rd, rs1, imm */
    BROP_OR,       /* or rd, rs1, rs2 */
    BROP_ORI,      /* ori rd, rs1, imm */
    BROP_XOR,      /* xor rd, rs1, rs2 */
    BROP_SLLI,     /* slli rd, rs1, imm */
    BROP_SRLI,     /* srli rd, rs1, imm */
    BROP_SRL,      /* srl rd, rs1, rs2 */
    BROP_LUI,      /* lui rd, imm (rd = imm << 12) */
    BROP_LB,       /* lb rd, imm(rs1) */
    BROP_SB,       /* sb rs2, imm(rs1) */
    BROP_LW,       /* lw rd, imm(rs1) */
    BROP_SW,       /* sw rs2, imm(rs1) */
    BROP_BNE,      /* bne rs1, rs2, imm (PC-relative instruction delta) */
    BROP_BEQ,      /* beq rs1, rs2, imm (PC-relative instruction delta) */
    BROP_NOP,      /* nop */
    BROP_COUNT
};

/* Active hardware failure flags on Socket 0 */
enum {
    BRF_CISC_DEC   = 1u << 0, /* Melted CISC->uop decoder */
    BRF_NO_MUL     = 1u << 1, /* Dead hardware multiplier */
    BRF_NO_FORWARD = 1u << 2, /* Broken forwarding paths (RAW hazard penalty) */
    BRF_LOAD_USE   = 1u << 3, /* Load-use +2 cycle stall */
    BRF_THERMAL    = 1u << 4, /* Strict heat/energy ceiling */
    BRF_WATCHDOG   = 1u << 5, /* Fixed-cycle watchdog deadline */
    BRF_NO_FPU     = 1u << 6  /* Dead x87 FPU: IEEE-754 in integer regs */
};

/* Run result codes */
enum {
    BR_RES_IDLE     = 0,
    BR_RES_PASS     = 1,
    BR_RES_WRONG    = 2,
    BR_RES_WATCHDOG = 3,
    BR_RES_OVERHEAT = 4,
    BR_RES_HAZARD   = 5,
    BR_RES_MEMFAULT = 6,
    BR_RES_TIMEOUT  = 7
};

typedef struct {
    u8  op, rd, rs1, rs2;
    i32 imm;
} BrInstr;

#endif
