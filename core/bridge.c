/* BURNOUT: Bridge (Act II — Socket 0: The Scorched Co-Processor).
 * Flat C99 WASM engine: zero malloc, zero imports, real RV32I + fault/hazard/heat/FPU grading.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#include "bridge.h"

#ifdef __wasm__
#define BR_EXPORT __attribute__((visibility("default")))
#else
#define BR_EXPORT
#endif

static const char *const k_reg_names[BR_REGS] = {
    "x0", "sp", "a0", "a1", "a2", "a3", "t0", "t1", "t2", "s0"
};

static const char *const k_wing_names[BR_WINGS] = {
    "Wing 1 · The Melted Decoder (CISC -> RISC)",
    "Wing 2 · Shattered Execution Units",
    "Wing 3 · Watchdog, Pipeline & Stack",
    "Wing 4 · Dead x87 FPU (Software Float)"
};

static const char *const k_wing_story[BR_WINGS] = {
    "The EMP fused Socket 0's CISC-to-uop decoder. Legacy ROM still streams x86 instructions onto the bus — lower them into clean RV32I on the fly.",
    "The multiplier, forwarding buses, and thermal regulator are gone. Route around dead silicon using shifts, scheduling, and low-heat op mixes.",
    "The bus watchdog resets every few cycles and the hardware context-saver is scorched. Hoist loads and guard the stack before the timer expires.",
    "The entire x87 Floating-Point Unit is dark. Emulate IEEE-754 sign, exponent, mantissa, and float-to-int ops using pure integer RV32I registers."
};

typedef struct {
    u8   id;
    u8   wing;
    u32  faults;
    u8   par_insns;
    u16  max_cycles;
    u16  max_heat;
    u8   allow_hazards; /* 0 = strict zero RAW hazards when BRF_NO_FORWARD set */
    const char *cisc_op;
    const char *title;
    const char *story;
    const char *goal;
    const char *hint;
} BrPuzzle;

static const BrPuzzle k_puzzles[BR_PUZZLES] = {
    /* Wing 0: CISC -> RISC */
    { 0, 0, BRF_CISC_DEC, 4, 16, 40, 1, "MOVSB",
      "Byte Copy + Advance",
      "The legacy DMA ROM issued MOVSB, but the string decoder melted.",
      "Copy byte [a0] -> [a1], then increment both a0 and a1 by 1.",
      "lb t0, 0(a0) · sb t0, 0(a1) · addi a0, a0, 1 · addi a1, a1, 1" },

    { 1, 0, BRF_CISC_DEC, 3, 14, 40, 1, "ADD [a0], a1",
      "Memory-Operand Arithmetic",
      "CISC lets ALU ops touch RAM directly; RV32I is strict load/store.",
      "Load word at [a0], add a1 to it, and store the sum back to [a0].",
      "lw t0, 0(a0) · add t0, t0, a1 · sw t0, 0(a0)" },

    { 2, 0, BRF_CISC_DEC, 3, 12, 30, 1, "LEA [a0 + a1*4 + 8]",
      "Scaled Index Address",
      "The address-generation unit lost its barrel-scaled adder.",
      "Compute a0 = a0 + (a1 * 4) + 8 using shift and adds.",
      "slli t0, a1, 2 · add a0, a0, t0 · addi a0, a0, 8" },

    { 3, 0, BRF_CISC_DEC, 4, 80, 160, 1, "REP STOSB",
      "Explicit Fill Loop",
      "Hardware REP prefix logic is fused open. Expand it into a counted loop.",
      "Fill a2 bytes starting at [a0] with byte value a1, advancing a0 and decrementing a2 to 0.",
      "sb a1, 0(a0) · addi a0, a0, 1 · addi a2, a2, -1 · bne a2, x0, -3" },

    { 4, 0, BRF_CISC_DEC, 3, 14, 40, 1, "XCHG [a0], a1",
      "Register-Memory Swap",
      "The bus-lock swap microcode entry is blank.",
      "Swap the word at [a0] with register a1 using temp t0.",
      "lw t0, 0(a0) · sw a1, 0(a0) · mv a1, t0" },

    /* Wing 1: Hardware Failure Modes */
    { 5, 1, BRF_NO_MUL, 3, 12, 30, 1, "IMUL a0, 10",
      "Dead Multiplier (Strength Reduction)",
      "The 32-bit hardware multiplier died in the EMP surge. Only shifts and adds survive.",
      "Compute a0 = a0 * 10 without a multiply instruction (hint: 8x + 2x).",
      "slli t0, a0, 3 · slli t1, a0, 1 · add a0, t0, t1" },

    { 6, 1, BRF_NO_FORWARD, 3, 12, 30, 0, "RAW Hazard Free",
      "Broken Forwarding Paths",
      "ALU-to-ALU bypass wires burned out. Reading a register written on the previous cycle causes a RAW hazard!",
      "Compute a2 = a0 + 1, a3 = a1 + 2, then a0 = a2 + a3 with ZERO RAW hazards (interleave or nop).",
      "addi a2, a0, 1 · addi a3, a1, 2 · add a0, a2, a3 (a3 separates a2 write from a2 read!)" },

    { 7, 1, BRF_THERMAL, 2, 10, 2, 1, "HEAT <= 2",
      "Thermal Regulator Limit",
      "Cooling fans failed on Socket 0. Every ALU/shift costs 1 heat; loads/stores/branches cost 3 heat.",
      "Compute a0 = (a0 + a1) * 4 using at most 2 total heat.",
      "add a0, a0, a1 · slli a0, a0, 2" },

    /* Wing 2: Watchdog, Pipeline & Stack */
    { 8, 2, BRF_LOAD_USE | BRF_WATCHDOG, 3, 4, 30, 1, "WATCHDOG 4c",
      "Load-Use Delay Hoist",
      "A load-use stall costs +2 extra cycles, which will trip the 4-cycle watchdog if lw feeds add immediately.",
      "Compute a0 = [a0] + (a1 + 7) within 4 cycles by hoisting lw before addi.",
      "lw t0, 0(a0) · addi t1, a1, 7 · add a0, t0, t1 (addi fills the load-use slot!)" },

    { 9, 2, BRF_WATCHDOG, 6, 16, 40, 1, "PUSHA / POPA",
      "Exception Context Save",
      "The hardware exception frame saver is fried. Protect callee-saved s0 on the stack.",
      "Push s0 onto [sp-4], set a0 = (a0 + s0) * 2 (clobbering s0 in the middle if you like), then restore s0 and sp.",
      "addi sp, sp, -4 · sw s0, 0(sp) · add s0, a0, s0 · slli a0, s0, 1 · lw s0, 0(sp) · addi sp, sp, 4" },

    /* Wing 3: Dead x87 FPU (Software Floating-Point) */
    { 10, 3, BRF_NO_FPU, 2, 10, 20, 1, "FABS (Soft-FP)",
      "Software Float Absolute Value",
      "The x87 FPU is completely dead. IEEE-754 floats now travel inside integer register a0.",
      "Clear the sign bit (bit 31) of the 32-bit IEEE-754 float in a0 using pure integer ops.",
      "slli a0, a0, 1 · srli a0, a0, 1 (shifts out sign bit 31 and shifts 0 back in!)" },

    { 11, 3, BRF_NO_FPU, 2, 10, 20, 1, "FSCALE ×2.0",
      "Software Float Double",
      "Guidance firmware needs FSCALE (multiply by 2.0). In IEEE-754, +1 to the 8-bit exponent at bit 23 doubles a normal float!",
      "Double the positive normal IEEE-754 float in a0 by adding 0x00800000.",
      "lui t0, 0x800 · add a0, a0, t0" },

    { 12, 3, BRF_NO_FPU, 4, 14, 30, 1, "FXTRACT (Unpack)",
      "IEEE-754 Bit-Field Unpack",
      "Before software add/mul can work, the nanobot must unpack exponent and mantissa from integer register a0.",
      "Put the 8-bit biased exponent of float a0 into a1, and its 23-bit mantissa fraction into a2.",
      "srli a1, a0, 23 · andi a1, a1, 0xFF · slli a2, a0, 9 · srli a2, a2, 9" },

    { 13, 3, BRF_NO_FPU, 9, 24, 50, 1, "FISTP (Trunc)",
      "Software Float-to-Int",
      "The thruster PID controller needs integer thrust from a positive float in [1.0, 255.0], with zero FPU silicon.",
      "Truncate IEEE-754 float a0 to an integer in a0: extract exp, compute shift = 23 - (exp - 127), restore implicit 1<<23 bit, shift right.",
      "srli t0, a0, 23 · andi t0, t0, 0xFF · addi t0, t0, -127 · li t1, 23 · sub t1, t1, t0 · slli a0, a0, 9 · srli a0, a0, 9 · lui t2, 0x800 · or a0, a0, t2 · srl a0, a0, t1" }
};

typedef struct {
    u8      puzzle;
    u8      strict_mode;
    u8      prog_len;
    BrInstr prog[BR_MAX_PROG];
    u32     regs[BR_REGS];
    u8      mem[BR_MAX_MEM];
    u32     pc;
    u32     cycles;
    u32     heat;
    u32     hazards;
    u8      last_res;
    u8      solved_mask_lo;
    u8      solved_mask_hi;
    u32     fail_case;
    char    msg[160];
} BridgeState;

static BridgeState g_br;
static char g_br_text[256];

static u32 br_mem_read32(const u8 *m, u32 addr, int *ok) {
    if (addr < BR_MEM_BASE || addr + 4u > BR_MEM_BASE + BR_MAX_MEM || (addr & 3u)) {
        *ok = 0; return 0;
    }
    u32 off = addr - BR_MEM_BASE;
    return (u32)m[off] | ((u32)m[off + 1] << 8) | ((u32)m[off + 2] << 16) | ((u32)m[off + 3] << 24);
}

static void br_mem_write32(u8 *m, u32 addr, u32 v, int *ok) {
    if (addr < BR_MEM_BASE || addr + 4u > BR_MEM_BASE + BR_MAX_MEM || (addr & 3u)) {
        *ok = 0; return;
    }
    u32 off = addr - BR_MEM_BASE;
    m[off]     = (u8)(v & 0xFFu);
    m[off + 1] = (u8)((v >> 8) & 0xFFu);
    m[off + 2] = (u8)((v >> 16) & 0xFFu);
    m[off + 3] = (u8)((v >> 24) & 0xFFu);
}

static u8 br_mem_read8(const u8 *m, u32 addr, int *ok) {
    if (addr < BR_MEM_BASE || addr >= BR_MEM_BASE + BR_MAX_MEM) {
        *ok = 0; return 0;
    }
    return m[addr - BR_MEM_BASE];
}

static void br_mem_write8(u8 *m, u32 addr, u8 v, int *ok) {
    if (addr < BR_MEM_BASE || addr >= BR_MEM_BASE + BR_MAX_MEM) {
        *ok = 0; return;
    }
    m[addr - BR_MEM_BASE] = v;
}

static void br_setup_case(u8 pid, u32 tc, u32 regs[BR_REGS], u8 mem[BR_MAX_MEM]) {
    for (u32 i = 0; i < BR_REGS; i++) regs[i] = 0;
    for (u32 i = 0; i < BR_MAX_MEM; i++) mem[i] = 0;
    regs[BRR_SP] = BR_MEM_BASE + 56u;
    int ok = 1;

    switch (pid) {
    case 0: /* MOVSB */
        regs[BRR_A0] = BR_MEM_BASE + tc * 4u;
        regs[BRR_A1] = BR_MEM_BASE + 16u + tc * 4u;
        mem[regs[BRR_A0] - BR_MEM_BASE] = (u8)(0x41u + tc * 7u);
        break;
    case 1: /* ADD [a0], a1 */
        regs[BRR_A0] = BR_MEM_BASE + tc * 4u;
        regs[BRR_A1] = 15u + tc * 9u;
        br_mem_write32(mem, regs[BRR_A0], 100u + tc * 25u, &ok);
        break;
    case 2: /* LEA [a0 + a1*4 + 8] */
        regs[BRR_A0] = 0x1000u + tc * 0x40u;
        regs[BRR_A1] = 3u + tc * 5u;
        break;
    case 3: /* REP STOSB */
        regs[BRR_A0] = BR_MEM_BASE + 4u;
        regs[BRR_A1] = (u32)(0x5Au + tc);
        regs[BRR_A2] = 3u + tc * 2u;
        break;
    case 4: /* XCHG [a0], a1 */
        regs[BRR_A0] = BR_MEM_BASE + tc * 4u;
        regs[BRR_A1] = 77u + tc * 11u;
        br_mem_write32(mem, regs[BRR_A0], 200u + tc * 33u, &ok);
        break;
    case 5: /* Dead Multiplier x10 */
        regs[BRR_A0] = 7u + tc * 13u;
        break;
    case 6: /* Broken Forwarding */
        regs[BRR_A0] = 10u + tc * 4u;
        regs[BRR_A1] = 20u + tc * 5u;
        break;
    case 7: /* Thermal limit (a0+a1)*4 */
        regs[BRR_A0] = 5u + tc * 3u;
        regs[BRR_A1] = 9u + tc * 2u;
        break;
    case 8: /* Load-use delay hoist: [a0] + (a1 + 7) */
        regs[BRR_A0] = BR_MEM_BASE + tc * 4u;
        regs[BRR_A1] = 10u + tc * 6u;
        br_mem_write32(mem, regs[BRR_A0], 30u + tc * 11u, &ok);
        break;
    case 9: /* PUSHA/POPA context save */
        regs[BRR_A0] = 6u + tc * 5u;
        regs[BRR_S0] = 12u + tc * 7u;
        break;
    case 10: { /* Soft-Float FABS */
        /* -3.5f (0xC0600000), -0.0f (0x80000000), +12.25f (0x41440000) */
        static const u32 k_f[3] = { 0xC0600000u, 0x80000000u, 0x41440000u };
        regs[BRR_A0] = k_f[tc % 3u];
        break;
    }
    case 11: { /* Soft-Float FSCALE x2.0 */
        /* 1.5f (0x3FC00000 -> 3.0f 0x40400000), 3.25f (0x40500000 -> 6.5f), 10.0f (0x41200000 -> 20.0f) */
        static const u32 k_f[3] = { 0x3FC00000u, 0x40500000u, 0x41200000u };
        regs[BRR_A0] = k_f[tc % 3u];
        break;
    }
    case 12: { /* IEEE-754 Unpack */
        /* 6.75f (0x40D80000), 1.5f (0x3FC00000), 42.25f (0x42290000) */
        static const u32 k_f[3] = { 0x40D80000u, 0x3FC00000u, 0x42290000u };
        regs[BRR_A0] = k_f[tc % 3u];
        break;
    }
    case 13: { /* Soft-Float FISTP (truncate float to int) */
        /* 6.75f -> 6, 1.5f -> 1, 42.25f -> 42 */
        static const u32 k_f[3] = { 0x40D80000u, 0x3FC00000u, 0x42290000u };
        regs[BRR_A0] = k_f[tc % 3u];
        break;
    }
    default: break;
    }
}

static int br_check_case(u8 pid, u32 tc, const u32 regs[BR_REGS], const u8 mem[BR_MAX_MEM]) {
    u32 init_r[BR_REGS];
    u8  init_m[BR_MAX_MEM];
    br_setup_case(pid, tc, init_r, init_m);
    int ok = 1;

    switch (pid) {
    case 0: /* MOVSB */
        return mem[init_r[BRR_A1] - BR_MEM_BASE] == init_m[init_r[BRR_A0] - BR_MEM_BASE]
            && regs[BRR_A0] == init_r[BRR_A0] + 1u
            && regs[BRR_A1] == init_r[BRR_A1] + 1u;
    case 1: { /* ADD [a0], a1 */
        u32 orig = br_mem_read32(init_m, init_r[BRR_A0], &ok);
        u32 got  = br_mem_read32(mem, init_r[BRR_A0], &ok);
        return ok && got == orig + init_r[BRR_A1];
    }
    case 2: /* LEA */
        return regs[BRR_A0] == init_r[BRR_A0] + (init_r[BRR_A1] << 2) + 8u;
    case 3: { /* REP STOSB */
        u32 base = init_r[BRR_A0] - BR_MEM_BASE;
        u32 cnt  = init_r[BRR_A2];
        u8  val  = (u8)(init_r[BRR_A1] & 0xFFu);
        for (u32 i = 0; i < cnt; i++) {
            if (mem[base + i] != val) return 0;
        }
        return regs[BRR_A0] == init_r[BRR_A0] + cnt && regs[BRR_A2] == 0u;
    }
    case 4: { /* XCHG */
        u32 orig_m = br_mem_read32(init_m, init_r[BRR_A0], &ok);
        u32 got_m  = br_mem_read32(mem, init_r[BRR_A0], &ok);
        return ok && got_m == init_r[BRR_A1] && regs[BRR_A1] == orig_m;
    }
    case 5: /* x10 */
        return regs[BRR_A0] == init_r[BRR_A0] * 10u;
    case 6: /* Broken forwarding */
        return regs[BRR_A2] == init_r[BRR_A0] + 1u
            && regs[BRR_A3] == init_r[BRR_A1] + 2u
            && regs[BRR_A0] == (init_r[BRR_A0] + 1u) + (init_r[BRR_A1] + 2u);
    case 7: /* Thermal (a0+a1)*4 */
        return regs[BRR_A0] == (init_r[BRR_A0] + init_r[BRR_A1]) * 4u;
    case 8: { /* Load-use hoist */
        u32 orig = br_mem_read32(init_m, init_r[BRR_A0], &ok);
        return ok && regs[BRR_A0] == orig + init_r[BRR_A1] + 7u;
    }
    case 9: /* PUSHA/POPA */
        return regs[BRR_SP] == init_r[BRR_SP]
            && regs[BRR_S0] == init_r[BRR_S0]
            && regs[BRR_A0] == (init_r[BRR_A0] + init_r[BRR_S0]) * 2u;
    case 10: /* FABS */
        return regs[BRR_A0] == (init_r[BRR_A0] & 0x7FFFFFFFu);
    case 11: /* FSCALE x2.0 */
        return regs[BRR_A0] == (init_r[BRR_A0] + 0x00800000u);
    case 12: /* Unpack */
        return regs[BRR_A1] == ((init_r[BRR_A0] >> 23) & 0xFFu)
            && regs[BRR_A2] == (init_r[BRR_A0] & 0x007FFFFFu);
    case 13: { /* FISTP */
        static const u32 k_want[3] = { 6u, 1u, 42u };
        return regs[BRR_A0] == k_want[tc % 3u];
    }
    default: return 0;
    }
}

static u8 br_op_reads_rs1(u8 op) {
    return op != BROP_LI && op != BROP_LUI && op != BROP_NOP;
}

static u8 br_op_reads_rs2(u8 op) {
    return op == BROP_ADD || op == BROP_SUB || op == BROP_AND || op == BROP_OR
        || op == BROP_XOR || op == BROP_SRL || op == BROP_SB || op == BROP_SW
        || op == BROP_BNE || op == BROP_BEQ;
}

static u8 br_op_writes_rd(u8 op) {
    return op != BROP_SB && op != BROP_SW && op != BROP_BNE && op != BROP_BEQ && op != BROP_NOP;
}

static u8 br_op_is_load(u8 op) {
    return op == BROP_LB || op == BROP_LW;
}

static u32 br_op_heat(u8 op) {
    if (op == BROP_NOP) return 0u;
    if (op == BROP_LB || op == BROP_SB || op == BROP_LW || op == BROP_SW || op == BROP_BNE || op == BROP_BEQ)
        return 3u;
    return 1u;
}

static u8 br_run_one_case(u8 pid, u32 tc, u32 *out_cycles, u32 *out_heat, u32 *out_hazards) {
    const BrPuzzle *pz = &k_puzzles[pid];
    br_setup_case(pid, tc, g_br.regs, g_br.mem);

    u32 pc = 0, cycles = 0, heat = 0, hazards = 0;
    u8 prev_rd = 0, prev_was_load = 0;
    u32 step_limit = 200u;

    while (pc < g_br.prog_len && step_limit-- > 0u) {
        BrInstr ins = g_br.prog[pc];
        u8 r1 = ins.rs1 % BR_REGS;
        u8 r2 = ins.rs2 % BR_REGS;
        u8 rd = ins.rd  % BR_REGS;
        u8 uses_prev = 0;
        if (prev_rd != 0u) {
            if (br_op_reads_rs1(ins.op) && r1 == prev_rd) uses_prev = 1;
            if (br_op_reads_rs2(ins.op) && r2 == prev_rd) uses_prev = 1;
        }
        if (uses_prev) {
            if (pz->faults & BRF_NO_FORWARD) hazards++;
            if (prev_was_load && (pz->faults & BRF_LOAD_USE)) cycles += 2u;
        }

        cycles += 1u;
        heat += br_op_heat(ins.op);

        int ok = 1;
        u32 next_pc = pc + 1u;
        u32 v1 = g_br.regs[r1];
        u32 v2 = g_br.regs[r2];

        switch (ins.op) {
        case BROP_LI:   g_br.regs[rd] = (u32)ins.imm; break;
        case BROP_MV:   g_br.regs[rd] = v1; break;
        case BROP_ADD:  g_br.regs[rd] = v1 + v2; break;
        case BROP_SUB:  g_br.regs[rd] = v1 - v2; break;
        case BROP_ADDI: g_br.regs[rd] = (u32)((i32)v1 + ins.imm); break;
        case BROP_AND:  g_br.regs[rd] = v1 & v2; break;
        case BROP_ANDI: g_br.regs[rd] = v1 & (u32)ins.imm; break;
        case BROP_OR:   g_br.regs[rd] = v1 | v2; break;
        case BROP_ORI:  g_br.regs[rd] = v1 | (u32)ins.imm; break;
        case BROP_XOR:  g_br.regs[rd] = v1 ^ v2; break;
        case BROP_SLLI: g_br.regs[rd] = v1 << ((u32)ins.imm & 31u); break;
        case BROP_SRLI: g_br.regs[rd] = v1 >> ((u32)ins.imm & 31u); break;
        case BROP_SRL:  g_br.regs[rd] = v1 >> (v2 & 31u); break;
        case BROP_LUI:  g_br.regs[rd] = ((u32)ins.imm & 0xFFFFFu) << 12; break;
        case BROP_LB:   g_br.regs[rd] = (u32)br_mem_read8(g_br.mem, (u32)((i32)v1 + ins.imm), &ok); break;
        case BROP_SB:   br_mem_write8(g_br.mem, (u32)((i32)v1 + ins.imm), (u8)(v2 & 0xFFu), &ok); break;
        case BROP_LW:   g_br.regs[rd] = br_mem_read32(g_br.mem, (u32)((i32)v1 + ins.imm), &ok); break;
        case BROP_SW:   br_mem_write32(g_br.mem, (u32)((i32)v1 + ins.imm), v2, &ok); break;
        case BROP_BNE:  if (v1 != v2) next_pc = (u32)((i32)pc + ins.imm); break;
        case BROP_BEQ:  if (v1 == v2) next_pc = (u32)((i32)pc + ins.imm); break;
        case BROP_NOP:  break;
        default: break;
        }
        g_br.regs[BRR_ZERO] = 0u;
        if (!ok) return BR_RES_MEMFAULT;

        prev_rd = br_op_writes_rd(ins.op) ? rd : 0u;
        prev_was_load = br_op_is_load(ins.op);
        pc = next_pc;
    }

    *out_cycles = cycles;
    *out_heat = heat;
    *out_hazards = hazards;

    if (step_limit == 0u && pc < g_br.prog_len) return BR_RES_TIMEOUT;
    if ((pz->faults & BRF_NO_FORWARD) && !pz->allow_hazards && hazards > 0u) return BR_RES_HAZARD;
    if ((pz->faults & BRF_THERMAL) && heat > pz->max_heat) return BR_RES_OVERHEAT;
    if ((pz->faults & BRF_WATCHDOG) && cycles > pz->max_cycles) return BR_RES_WATCHDOG;
    if (!br_check_case(pid, tc, g_br.regs, g_br.mem)) return BR_RES_WRONG;
    return BR_RES_PASS;
}

static void br_set_msg(const char *s) {
    Buf b = buf_init(g_br.msg, sizeof(g_br.msg));
    buf_s(&b, s);
}

BR_EXPORT void br_init(void) {
    g_br.puzzle = 0;
    g_br.strict_mode = 0;
    g_br.prog_len = 0;
    g_br.pc = 0;
    g_br.cycles = 0;
    g_br.heat = 0;
    g_br.hazards = 0;
    g_br.last_res = BR_RES_IDLE;
    g_br.solved_mask_lo = 0;
    g_br.solved_mask_hi = 0;
    br_setup_case(0, 0, g_br.regs, g_br.mem);
    br_set_msg("Socket 0 online. Tap ops to lower the broken CISC/FPU instruction.");
}

BR_EXPORT u32 br_puzzle_count(void) { return BR_PUZZLES; }
BR_EXPORT u32 br_wing_count(void)   { return BR_WINGS; }
BR_EXPORT u32 br_active_puzzle(void){ return g_br.puzzle; }
BR_EXPORT u32 br_prog_len(void)     { return g_br.prog_len; }
BR_EXPORT u32 br_cycles(void)       { return g_br.cycles; }
BR_EXPORT u32 br_heat(void)         { return g_br.heat; }
BR_EXPORT u32 br_hazards(void)      { return g_br.hazards; }
BR_EXPORT u32 br_last_res(void)     { return g_br.last_res; }
BR_EXPORT u32 br_reg(u32 r)         { return r < BR_REGS ? g_br.regs[r] : 0u; }
BR_EXPORT u32 br_mem_byte(u32 off)  { return off < BR_MAX_MEM ? g_br.mem[off] : 0u; }
BR_EXPORT u32 br_solved_mask(void)  { return (u32)g_br.solved_mask_lo | ((u32)g_br.solved_mask_hi << 8); }
BR_EXPORT u32 br_puzzle_wing(u32 p) { return p < BR_PUZZLES ? k_puzzles[p].wing : 0u; }
BR_EXPORT u32 br_puzzle_faults(u32 p){ return p < BR_PUZZLES ? k_puzzles[p].faults : 0u; }
BR_EXPORT u32 br_puzzle_par(u32 p)  { return p < BR_PUZZLES ? k_puzzles[p].par_insns : 0u; }
BR_EXPORT u32 br_puzzle_max_cyc(u32 p){ return p < BR_PUZZLES ? k_puzzles[p].max_cycles : 0u; }
BR_EXPORT u32 br_puzzle_max_heat(u32 p){ return p < BR_PUZZLES ? k_puzzles[p].max_heat : 0u; }
BR_EXPORT const char *br_text_ptr(void) { return g_br_text; }

static u32 br_ret_str(const char *s) {
    Buf b = buf_init(g_br_text, sizeof(g_br_text));
    buf_s(&b, s ? s : "");
    return b.n;
}

BR_EXPORT u32 br_wing_name(u32 w)   { return w < BR_WINGS ? br_ret_str(k_wing_names[w]) : 0u; }
BR_EXPORT u32 br_wing_story(u32 w)  { return w < BR_WINGS ? br_ret_str(k_wing_story[w]) : 0u; }
BR_EXPORT u32 br_puzzle_cisc(u32 p) { return p < BR_PUZZLES ? br_ret_str(k_puzzles[p].cisc_op) : 0u; }
BR_EXPORT u32 br_puzzle_title(u32 p){ return p < BR_PUZZLES ? br_ret_str(k_puzzles[p].title) : 0u; }
BR_EXPORT u32 br_puzzle_story(u32 p){ return p < BR_PUZZLES ? br_ret_str(k_puzzles[p].story) : 0u; }
BR_EXPORT u32 br_puzzle_goal(u32 p) { return p < BR_PUZZLES ? br_ret_str(k_puzzles[p].goal) : 0u; }
BR_EXPORT u32 br_puzzle_hint(u32 p) { return p < BR_PUZZLES ? br_ret_str(k_puzzles[p].hint) : 0u; }
BR_EXPORT u32 br_msg_str(void)      { return br_ret_str(g_br.msg); }

BR_EXPORT void br_select_puzzle(u32 pid) {
    if (pid >= BR_PUZZLES) return;
    g_br.puzzle = (u8)pid;
    g_br.prog_len = 0;
    g_br.cycles = 0;
    g_br.heat = 0;
    g_br.hazards = 0;
    g_br.last_res = BR_RES_IDLE;
    br_setup_case(g_br.puzzle, 0, g_br.regs, g_br.mem);
    br_set_msg(k_puzzles[pid].goal);
}

BR_EXPORT void br_prog_clear(void) {
    g_br.prog_len = 0;
    g_br.cycles = 0;
    g_br.heat = 0;
    g_br.hazards = 0;
    g_br.last_res = BR_RES_IDLE;
    br_setup_case(g_br.puzzle, 0, g_br.regs, g_br.mem);
}

BR_EXPORT u32 br_prog_push(u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (g_br.prog_len >= BR_MAX_PROG || op >= BROP_COUNT) return g_br.prog_len;
    BrInstr *in = &g_br.prog[g_br.prog_len++];
    in->op  = (u8)op;
    in->rd  = (u8)(rd % BR_REGS);
    in->rs1 = (u8)(rs1 % BR_REGS);
    in->rs2 = (u8)(rs2 % BR_REGS);
    in->imm = imm;
    return g_br.prog_len;
}

BR_EXPORT u32 br_prog_del(u32 idx) {
    if (idx >= g_br.prog_len) return g_br.prog_len;
    for (u32 i = idx; i + 1u < g_br.prog_len; i++) g_br.prog[i] = g_br.prog[i + 1u];
    g_br.prog_len--;
    return g_br.prog_len;
}

BR_EXPORT u32 br_prog_fmt(u32 idx) {
    if (idx >= g_br.prog_len) return 0u;
    BrInstr in = g_br.prog[idx];
    Buf b = buf_init(g_br_text, sizeof(g_br_text));
    const char *rd = k_reg_names[in.rd % BR_REGS];
    const char *r1 = k_reg_names[in.rs1 % BR_REGS];
    const char *r2 = k_reg_names[in.rs2 % BR_REGS];
    switch (in.op) {
    case BROP_LI:   buf_s(&b, "li ");   buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in.imm); break;
    case BROP_MV:   buf_s(&b, "mv ");   buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); break;
    case BROP_ADD:  buf_s(&b, "add ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case BROP_SUB:  buf_s(&b, "sub ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case BROP_ADDI: buf_s(&b, "addi "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in.imm); break;
    case BROP_AND:  buf_s(&b, "and ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case BROP_ANDI: buf_s(&b, "andi "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", 0x"); buf_hex(&b, (u32)in.imm, 2); break;
    case BROP_OR:   buf_s(&b, "or ");   buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case BROP_ORI:  buf_s(&b, "ori ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in.imm); break;
    case BROP_XOR:  buf_s(&b, "xor ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case BROP_SLLI: buf_s(&b, "slli "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in.imm); break;
    case BROP_SRLI: buf_s(&b, "srli "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_i(&b, in.imm); break;
    case BROP_SRL:  buf_s(&b, "srl ");  buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); break;
    case BROP_LUI:  buf_s(&b, "lui ");  buf_s(&b, rd); buf_s(&b, ", 0x"); buf_hex(&b, (u32)in.imm, 3); break;
    case BROP_LB:   buf_s(&b, "lb ");   buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in.imm); buf_c(&b, '('); buf_s(&b, r1); buf_c(&b, ')'); break;
    case BROP_SB:   buf_s(&b, "sb ");   buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in.imm); buf_c(&b, '('); buf_s(&b, r1); buf_c(&b, ')'); break;
    case BROP_LW:   buf_s(&b, "lw ");   buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in.imm); buf_c(&b, '('); buf_s(&b, r1); buf_c(&b, ')'); break;
    case BROP_SW:   buf_s(&b, "sw ");   buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in.imm); buf_c(&b, '('); buf_s(&b, r1); buf_c(&b, ')'); break;
    case BROP_BNE:  buf_s(&b, "bne ");  buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in.imm); break;
    case BROP_BEQ:  buf_s(&b, "beq ");  buf_s(&b, r1); buf_s(&b, ", "); buf_s(&b, r2); buf_s(&b, ", "); buf_i(&b, in.imm); break;
    case BROP_NOP:  buf_s(&b, "nop"); break;
    default: break;
    }
    return b.n;
}

BR_EXPORT void br_load_solution(u32 pid) {
    if (pid >= BR_PUZZLES) return;
    br_select_puzzle(pid);
    switch (pid) {
    case 0: /* MOVSB */
        br_prog_push(BROP_LB, BRR_T0, BRR_A0, 0, 0);
        br_prog_push(BROP_SB, 0, BRR_A1, BRR_T0, 0);
        br_prog_push(BROP_ADDI, BRR_A0, BRR_A0, 0, 1);
        br_prog_push(BROP_ADDI, BRR_A1, BRR_A1, 0, 1);
        break;
    case 1: /* ADD [a0], a1 */
        br_prog_push(BROP_LW, BRR_T0, BRR_A0, 0, 0);
        br_prog_push(BROP_ADD, BRR_T0, BRR_T0, BRR_A1, 0);
        br_prog_push(BROP_SW, 0, BRR_A0, BRR_T0, 0);
        break;
    case 2: /* LEA [a0 + a1*4 + 8] */
        br_prog_push(BROP_SLLI, BRR_T0, BRR_A1, 0, 2);
        br_prog_push(BROP_ADD, BRR_A0, BRR_A0, BRR_T0, 0);
        br_prog_push(BROP_ADDI, BRR_A0, BRR_A0, 0, 8);
        break;
    case 3: /* REP STOSB */
        br_prog_push(BROP_SB, 0, BRR_A0, BRR_A1, 0);
        br_prog_push(BROP_ADDI, BRR_A0, BRR_A0, 0, 1);
        br_prog_push(BROP_ADDI, BRR_A2, BRR_A2, 0, -1);
        br_prog_push(BROP_BNE, 0, BRR_A2, BRR_ZERO, -3);
        break;
    case 4: /* XCHG [a0], a1 */
        br_prog_push(BROP_LW, BRR_T0, BRR_A0, 0, 0);
        br_prog_push(BROP_SW, 0, BRR_A0, BRR_A1, 0);
        br_prog_push(BROP_MV, BRR_A1, BRR_T0, 0, 0);
        break;
    case 5: /* Dead Multiplier x10 */
        br_prog_push(BROP_SLLI, BRR_T0, BRR_A0, 0, 3);
        br_prog_push(BROP_SLLI, BRR_T1, BRR_A0, 0, 1);
        br_prog_push(BROP_ADD, BRR_A0, BRR_T0, BRR_T1, 0);
        break;
    case 6: /* Broken Forwarding */
        br_prog_push(BROP_ADDI, BRR_A2, BRR_A0, 0, 1);
        br_prog_push(BROP_ADDI, BRR_A3, BRR_A1, 0, 2);
        br_prog_push(BROP_NOP, 0, 0, 0, 0);
        br_prog_push(BROP_ADD, BRR_A0, BRR_A2, BRR_A3, 0);
        break;
    case 7: /* Thermal limit (a0+a1)*4 */
        br_prog_push(BROP_ADD, BRR_A0, BRR_A0, BRR_A1, 0);
        br_prog_push(BROP_SLLI, BRR_A0, BRR_A0, 0, 2);
        break;
    case 8: /* Load-use delay hoist */
        br_prog_push(BROP_LW, BRR_T0, BRR_A0, 0, 0);
        br_prog_push(BROP_ADDI, BRR_T1, BRR_A1, 0, 7);
        br_prog_push(BROP_ADD, BRR_A0, BRR_T0, BRR_T1, 0);
        break;
    case 9: /* PUSHA/POPA context save */
        br_prog_push(BROP_ADDI, BRR_SP, BRR_SP, 0, -4);
        br_prog_push(BROP_SW, 0, BRR_SP, BRR_S0, 0);
        br_prog_push(BROP_ADD, BRR_S0, BRR_A0, BRR_S0, 0);
        br_prog_push(BROP_SLLI, BRR_A0, BRR_S0, 0, 1);
        br_prog_push(BROP_LW, BRR_S0, BRR_SP, 0, 0);
        br_prog_push(BROP_ADDI, BRR_SP, BRR_SP, 0, 4);
        break;
    case 10: /* FABS */
        br_prog_push(BROP_SLLI, BRR_A0, BRR_A0, 0, 1);
        br_prog_push(BROP_SRLI, BRR_A0, BRR_A0, 0, 1);
        break;
    case 11: /* FSCALE x2.0 */
        br_prog_push(BROP_LUI, BRR_T0, 0, 0, 0x800);
        br_prog_push(BROP_ADD, BRR_A0, BRR_A0, BRR_T0, 0);
        break;
    case 12: /* FXTRACT unpack */
        br_prog_push(BROP_SRLI, BRR_A1, BRR_A0, 0, 23);
        br_prog_push(BROP_ANDI, BRR_A1, BRR_A1, 0, 0xFF);
        br_prog_push(BROP_SLLI, BRR_A2, BRR_A0, 0, 9);
        br_prog_push(BROP_SRLI, BRR_A2, BRR_A2, 0, 9);
        break;
    case 13: /* FISTP truncate float -> int */
        br_prog_push(BROP_SRLI, BRR_T0, BRR_A0, 0, 23);
        br_prog_push(BROP_ANDI, BRR_T0, BRR_T0, 0, 0xFF);
        br_prog_push(BROP_ADDI, BRR_T0, BRR_T0, 0, -127);
        br_prog_push(BROP_LI, BRR_T1, 0, 0, 23);
        br_prog_push(BROP_SUB, BRR_T1, BRR_T1, BRR_T0, 0);
        br_prog_push(BROP_SLLI, BRR_A0, BRR_A0, 0, 9);
        br_prog_push(BROP_SRLI, BRR_A0, BRR_A0, 0, 9);
        br_prog_push(BROP_LUI, BRR_T2, 0, 0, 0x800);
        br_prog_push(BROP_OR, BRR_A0, BRR_A0, BRR_T2, 0);
        br_prog_push(BROP_SRL, BRR_A0, BRR_A0, BRR_T1, 0);
        break;
    default: break;
    }
}

BR_EXPORT u32 br_run(void) {
    u8 pid = g_br.puzzle;
    u32 tot_cyc = 0, tot_heat = 0, tot_haz = 0;
    for (u32 tc = 0; tc < BR_MAX_CASES; tc++) {
        u32 cyc = 0, heat = 0, haz = 0;
        u8 res = br_run_one_case(pid, tc, &cyc, &heat, &haz);
        tot_cyc = cyc;
        tot_heat = heat;
        tot_haz = haz;
        if (res != BR_RES_PASS) {
            g_br.cycles = cyc;
            g_br.heat = heat;
            g_br.hazards = haz;
            g_br.last_res = res;
            g_br.fail_case = tc;
            if (res == BR_RES_WATCHDOG) br_set_msg("Watchdog expired! Too many cycles (check load-use stalls).");
            else if (res == BR_RES_OVERHEAT) br_set_msg("Thermal shutdown! Exceeded heat budget.");
            else if (res == BR_RES_HAZARD) br_set_msg("RAW hazard on broken forwarding path! Reorder or insert nop.");
            else if (res == BR_RES_MEMFAULT) br_set_msg("Memory bus fault! Address out of scratchpad 0x100..0x13F or unaligned.");
            else if (res == BR_RES_TIMEOUT) br_set_msg("Loop timeout! Check your branch condition and counter.");
            else br_set_msg("Output mismatch on hidden test case — check registers and memory.");
            return res;
        }
    }
    g_br.cycles = tot_cyc;
    g_br.heat = tot_heat;
    g_br.hazards = tot_haz;
    g_br.last_res = BR_RES_PASS;
    if (pid < 8u) g_br.solved_mask_lo |= (u8)(1u << pid);
    else g_br.solved_mask_hi |= (u8)(1u << (pid - 8u));
    br_set_msg("Microcode patch verified across all 3 bus test vectors!");
    return BR_RES_PASS;
}
