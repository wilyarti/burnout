/* BURNOUT: Unified Skill Tree DAG across all games (Issues #62, #69).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Single-source table: all 40 RV32I instructions + extensions (M/A/V/Zicsr/mret/wfi),
 * Bits/Grid/Bubbles/Chains/Refresh levels, U1..U14 hardware upgrades, power-ups,
 * Library unlocks, and #60 deterministic fault fixes, with lesson_lo..lesson_hi mapping. */
#include "skills.h"

#ifdef __wasm__
#define SK_EXPORT __attribute__((visibility("default")))
#else
#define SK_EXPORT
#endif

#define NL SKILL_NO_LESSON

static const SkillNode k_skills[] = {
    /* Root */
    { "root", SK_KIND_ROOT, SK_GAME_CORE, 0, 0, 0, NL, NL, NL,
      "Burnout Core", "EMP repair bench: start here to bring every subsystem back online.", "RV32I",
      {0,0,0,0}, "Unlocked from start", "index.html" },

    /* --- All 40 RV32I Base Instructions (each appears exactly once, is_rv32i = 1) --- */
    /* Unified lockstep tiers:
     *   T1 (Bit/Nibble/Byte, 1x1..4x1 Soft): addi, xori, andi, ori
     *   T2 (Single Cell R/W, 4x1 Soft):      lw, sw
     *   T3 (4x4 Loop + Deep, Framebuffer):   bne, add, sub, xor, and, or
     *   T4 (8x8 Holes + Short/Toggle + Mac): lbu, beq, blt, bge, lui, auipc
     *   T5 (Shifts + Ring + Leaky/Dense):    srli, slli, srai, sll, srl, sra, bltu, bgeu, slti, sltiu, slt, sltu
     *   T6 (Subwords + Functions + Coupled): lh, lb, lhu, sh, sb, jal, jalr
     *   T7-8 (Multi-Core, Traps & Boot):     fence, ecall, ebreak */
    { "rv_addi",  SK_KIND_INSN, SK_GAME_CORE, 1, 1, 1,  5,  8, 0, "addi",  "Add immediate (also li / mv / nop).", "I-type 0x13 f3=0", {"root",0,0,0}, "R0 · Single Bit / Boot Camp", "index.html#p=5" },
    { "rv_xori",  SK_KIND_INSN, SK_GAME_CORE, 1, 1, 1,  5,  8, 0, "xori",  "Bitwise XOR immediate (flip bits, xori -1 = NOT).", "I-type 0x13 f3=4", {"root",0,0,0}, "R0 · Single Bit (1×1)", "index.html#p=5" },
    { "rv_andi",  SK_KIND_INSN, SK_GAME_CORE, 1, 1, 2, 36, 36, 5, "andi",  "Bitwise AND immediate (clear stuck-at-1 & wrap masks).", "I-type 0x13 f3=7", {"rv_xori",0,0,0}, "R1 · Nibble Strip (1×4)", "index.html#p=36" },
    { "rv_ori",   SK_KIND_INSN, SK_GAME_CORE, 1, 1, 3, 36, 37, 5, "ori",   "Bitwise OR immediate (set stuck-at-0 bits).", "I-type 0x13 f3=6", {"rv_andi",0,0,0}, "R2 · Byte Strip (1×8)", "index.html#p=36" },

    { "rv_lw",    SK_KIND_INSN, SK_GAME_CORE, 2, 1, 4, 41, 42, 6, "lw",    "Load 32-bit word from memory/MMIO.", "I-type 0x03 f3=2", {"rv_ori",0,0,0}, "R3 · Single Cell R/W (1×8)", "index.html#p=41" },
    { "rv_sw",    SK_KIND_INSN, SK_GAME_CORE, 2, 1, 4, 41, 42, 6, "sw",    "Store 32-bit word to memory/MMIO.", "S-type 0x23 f3=2", {"rv_lw",0,0,0}, "R3 · Single Cell R/W (1×8)", "index.html#p=41" },

    { "rv_bne",   SK_KIND_INSN, SK_GAME_CORE, 3, 1, 5, 27, 28, 3, "bne",   "Branch if not equal (first counted loop).", "B-type 0x63 f3=1", {"rv_sw","rv_addi",0,0}, "R4 · 4×4 Row Loop + Deep", "index.html#p=27" },
    { "rv_add",   SK_KIND_INSN, SK_GAME_CORE, 3, 1, 6,  9, 12, 0, "add",   "Add two registers (pointer + offset).", "R-type 0x33 f3=0 f7=0x00", {"rv_addi","rv_bne",0,0}, "R5 · Framebuffer / Boot Camp", "index.html#p=9" },
    { "rv_sub",   SK_KIND_INSN, SK_GAME_CORE, 3, 1, 6, 13, 15, 0, "sub",   "Subtract two registers.", "R-type 0x33 f3=0 f7=0x20", {"rv_add",0,0,0}, "R5 · Framebuffer / Ch2", "index.html#p=13" },
    { "rv_xor",   SK_KIND_INSN, SK_GAME_CORE, 3, 1, 6, 30, 30, 3, "xor",   "Bitwise XOR (2-pointer syndrome & RAID parity).", "R-type 0x33 f3=4", {"rv_xori","rv_bne",0,0}, "R5 · L1 Framebuffer (16×16)", "index.html#p=30" },
    { "rv_and",   SK_KIND_INSN, SK_GAME_CORE, 3, 1, 6, 36, 36, 5, "and",   "Bitwise AND between two registers.", "R-type 0x33 f3=7", {"rv_andi","rv_add",0,0}, "Ch4 / Ring Buffer", "index.html#p=36" },
    { "rv_or",    SK_KIND_INSN, SK_GAME_CORE, 3, 1, 6, 36, 37, 5, "or",    "Bitwise OR between two registers.", "R-type 0x33 f3=6", {"rv_ori","rv_add",0,0}, "Ch4 / Bits", "index.html#p=36" },

    { "rv_lbu",   SK_KIND_INSN, SK_GAME_CORE, 4, 1, 7, 42, 43, 6, "lbu",   "Load unsigned 8-bit byte (damage flags).", "I-type 0x03 f3=4", {"rv_lw","rv_bne",0,0}, "R6 · 8×8 Hole Page", "index.html#p=42" },
    { "rv_beq",   SK_KIND_INSN, SK_GAME_CORE, 4, 1, 7, 26, 27, 3, "beq",   "Branch if equal (skip intact/shorted cells).", "B-type 0x63 f3=0", {"rv_bne","rv_lbu",0,0}, "R6 · 8×8 Holes + Short/Toggle", "index.html#p=26" },
    { "rv_blt",   SK_KIND_INSN, SK_GAME_CORE, 4, 1, 9, 28, 29, 3, "blt",   "Branch if less than (signed loop bound).", "B-type 0x63 f3=4", {"rv_beq",0,0,0}, "R8 · Ring Buffer / Ch2", "index.html#p=28" },
    { "rv_bge",   SK_KIND_INSN, SK_GAME_CORE, 4, 1, 9, 29, 29, 3, "bge",   "Branch if greater or equal (signed).", "B-type 0x63 f3=5", {"rv_blt",0,0,0}, "Chapter 2", "index.html#p=29" },
    { "rv_lui",   SK_KIND_INSN, SK_GAME_CORE, 4, 1, 0, 35, 35, 4, "lui",   "Load upper 20-bit immediate.", "U-type 0x37", {"rv_addi",0,0,0}, "Chapter 3", "index.html#p=35" },
    { "rv_auipc", SK_KIND_INSN, SK_GAME_CORE, 4, 1, 0, 34, 35, 4, "auipc", "Add upper immediate to PC.", "U-type 0x17", {"rv_lui",0,0,0}, "Chapter 3", "index.html#p=34" },

    { "rv_srli",  SK_KIND_INSN, SK_GAME_CORE, 5, 1, 8, 37, 38, 5, "srli",  "Shift right logical immediate (8-bit shift array).", "I-type 0x13 f3=5 f7=0x00", {"rv_beq",0,0,0}, "R7 · Byte Shift + Leaky/Dense", "index.html#p=37" },
    { "rv_slli",  SK_KIND_INSN, SK_GAME_CORE, 5, 1, 9, 37, 38, 5, "slli",  "Shift left logical immediate (×4 word stride).", "I-type 0x13 f3=1", {"rv_srli",0,0,0}, "R8 · Ring Buffer (16×32)", "index.html#p=37" },
    { "rv_srai",  SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 38, 39, 5, "srai",  "Shift right arithmetic immediate (sign-keep).", "I-type 0x13 f3=5 f7=0x20", {"rv_srli",0,0,0}, "Chapter 4", "index.html#p=38" },
    { "rv_sll",   SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 37, 38, 5, "sll",   "Shift left logical by register.", "R-type 0x33 f3=1", {"rv_slli",0,0,0}, "Chapter 4", "index.html#p=37" },
    { "rv_srl",   SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 37, 38, 5, "srl",   "Shift right logical by register.", "R-type 0x33 f3=5 f7=0x00", {"rv_srli",0,0,0}, "Chapter 4", "index.html#p=37" },
    { "rv_sra",   SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 38, 39, 5, "sra",   "Shift right arithmetic by register.", "R-type 0x33 f3=5 f7=0x20", {"rv_srai",0,0,0}, "Chapter 4", "index.html#p=38" },
    { "rv_bltu",  SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 38, 39, 5, "bltu",  "Branch if less than (unsigned).", "B-type 0x63 f3=6", {"rv_blt",0,0,0}, "Chapter 4", "index.html#p=38" },
    { "rv_bgeu",  SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 38, 39, 5, "bgeu",  "Branch if greater or equal (unsigned).", "B-type 0x63 f3=7", {"rv_bge",0,0,0}, "Chapter 4", "index.html#p=38" },
    { "rv_slti",  SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 39, 40, 5, "slti",  "Set less than immediate (signed).", "I-type 0x13 f3=2", {"rv_blt",0,0,0}, "Chapter 4", "index.html#p=39" },
    { "rv_sltiu", SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 39, 40, 5, "sltiu", "Set less than immediate (unsigned).", "I-type 0x13 f3=3", {"rv_slti",0,0,0}, "Chapter 4", "index.html#p=39" },
    { "rv_slt",   SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 39, 40, 5, "slt",   "Set less than (signed).", "R-type 0x33 f3=2", {"rv_slti",0,0,0}, "Chapter 4", "index.html#p=39" },
    { "rv_sltu",  SK_KIND_INSN, SK_GAME_CORE, 5, 1, 0, 39, 40, 5, "sltu",  "Set less than (unsigned).", "R-type 0x33 f3=3", {"rv_slt",0,0,0}, "Chapter 4", "index.html#p=39" },

    { "rv_lh",    SK_KIND_INSN, SK_GAME_CORE, 6, 1, 0, 42, 43, 6, "lh",    "Load signed 16-bit halfword.", "I-type 0x03 f3=1", {"rv_lbu",0,0,0}, "Chapter 5", "index.html#p=42" },
    { "rv_lb",    SK_KIND_INSN, SK_GAME_CORE, 6, 1, 0, 42, 43, 6, "lb",    "Load signed 8-bit byte.", "I-type 0x03 f3=0", {"rv_lh",0,0,0}, "Chapter 5", "index.html#p=42" },
    { "rv_lhu",   SK_KIND_INSN, SK_GAME_CORE, 6, 1, 0, 42, 43, 6, "lhu",   "Load unsigned 16-bit halfword.", "I-type 0x03 f3=5", {"rv_lh",0,0,0}, "Chapter 5", "index.html#p=42" },
    { "rv_sh",    SK_KIND_INSN, SK_GAME_CORE, 6, 1, 0, 42, 43, 6, "sh",    "Store 16-bit halfword.", "S-type 0x23 f3=1", {"rv_sw",0,0,0}, "Chapter 5", "index.html#p=42" },
    { "rv_sb",    SK_KIND_INSN, SK_GAME_CORE, 6, 1, 0, 42, 43, 6, "sb",    "Store 8-bit byte.", "S-type 0x23 f3=0", {"rv_sh",0,0,0}, "Chapter 5", "index.html#p=42" },
    { "rv_jal",   SK_KIND_INSN, SK_GAME_CORE, 6, 1, 10, 44, 45, 6, "jal",   "Jump and link (call subroutine).", "J-type 0x6F", {"rv_slli","rv_beq",0,0}, "R9 · Spare-Row Remap + Functions", "index.html#p=44" },
    { "rv_jalr",  SK_KIND_INSN, SK_GAME_CORE, 6, 1, 10, 44, 45, 6, "jalr",  "Jump and link register (ret = jalr x0, 0(ra)).", "I-type 0x67 f3=0", {"rv_jal",0,0,0}, "R9 · Spare-Row Remap + Functions", "index.html#p=44" },

    { "rv_fence", SK_KIND_INSN, SK_GAME_CORE, 7, 1, 16, 57, 61, 9, "fence", "Memory ordering barrier for multi-core.", "I-type 0x0F f3=0", {"rv_sw","rv_lw",0,0}, "Chapter 8 / Refresh T16", "index.html#p=57" },
    { "rv_ecall", SK_KIND_INSN, SK_GAME_CORE, 8, 1, 15, 57, 61, 9, "ecall", "Environment call (trap to supervisor/OS).", "I-type 0x73 imm=0", {"rv_jalr",0,0,0}, "R10 · CPU Boot / Ch8", "index.html#p=57" },
    { "rv_ebreak",SK_KIND_INSN, SK_GAME_CORE, 8, 1, 15, 57, 61, 9, "ebreak","Debugger breakpoint trap.", "I-type 0x73 imm=1", {"rv_ecall",0,0,0}, "Chapter 8", "index.html#p=57" },

    /* --- Extensions taught (M, A, V, Zicsr, mret/wfi) --- */
    { "ext_m",     SK_KIND_INSN, SK_GAME_CORE, 7, 0, 17, 62, 66, 10, "mul (M)",        "32-bit hardware multiply for PWM & DSP.", "R-type 0x33 f7=0x01", {"rv_add",0,0,0}, "Refresh T17", "refresh.html" },
    { "ext_a",     SK_KIND_INSN, SK_GAME_CORE, 7, 0, 16, 57, 61, 9, "amoadd.w (A)",   "Atomic read-modify-write for Dual-Core.", "AMO 0x2F", {"rv_fence",0,0,0}, "Chapter 8 / Refresh T16", "index.html#p=57" },
    { "ext_v",     SK_KIND_INSN, SK_GAME_CORE, 8, 0, 18, 46, 51, 7, "vadd.vv (V)",    "4-lane SIMD vector parallel arithmetic.", "OP-V 0x57", {"rv_add","rv_slli",0,0}, "Chapter 6 / Refresh T18", "index.html#p=46" },
    { "ext_zicsr", SK_KIND_INSN, SK_GAME_CORE, 8, 0, 15, 57, 61, 9, "csrrs (Zicsr)",  "Control & Status Register read/set.", "SYSTEM 0x73 f3=2", {"rv_ecall",0,0,0}, "Chapter 8", "index.html#p=57" },
    { "ext_mret",  SK_KIND_INSN, SK_GAME_CORE, 8, 0, 15, 57, 61, 9, "mret / wfi",     "Return from interrupt & wait-for-IRQ.", "0x30200073 / 0x10500073", {"ext_zicsr",0,0,0}, "Chapter 8 / Refresh T15", "index.html#p=57" },

    /* --- Mini-Game Levels (Bits, Grid, Bubbles, Chains) --- */
    { "lvl_gates",  SK_KIND_LEVEL, SK_GAME_CORE,    1, 0, 0, 67, 85, 1, "Ch 1 · Logic Gates", "19-step logic gates ladder: AND/OR/XOR/NOT/NAND/NOR, solo chains, BIC/Equal/Zero flag, Carry & Full Adder.", "A⊕B, ~A, A·B", {"root",0,0,0}, "Chapter 1 · Gates", "index.html#p=67" },
    { "lvl_bits",   SK_KIND_LEVEL, SK_GAME_BITS,    1, 0, 0, NL, NL, NL, "Bits ⚡",          "Binary & bitwise logic puzzles (OR, AND, XOR, shifts).", "", {"root",0,0,0}, "Always playable", "index.html#bits" },
    { "lvl_grid",   SK_KIND_LEVEL, SK_GAME_BITS,    2, 0, 0, NL, NL, NL, "Grid ◼",          "2D memory & path-routing logic grid.", "", {"lvl_bits",0,0,0}, "Always playable", "index.html#grid" },
    { "lvl_bub",    SK_KIND_LEVEL, SK_GAME_BUBBLES, 1, 0, 0, NL, NL, NL, "Bubbles L1–L12",  "Register file lessons: li, mv, add, shifts, bit ops.", "", {"root",0,0,0}, "Always playable", "index.html#bub" },
    { "lvl_bub_m3", SK_KIND_LEVEL, SK_GAME_BUBBLES, 3, 0, 0, NL, NL, NL, "Bubbles Full-32", "Full-board 32-register match-3 with xor-swap & lw cascades.", "xor a,a,b (x3)", {"lvl_bub","rv_xor",0,0}, "Complete Bubbles L12 or jump in", "index.html#bub" },
    { "lvl_chains", SK_KIND_LEVEL, SK_GAME_CHAINS,  5, 0, 14,NL, NL, NL, "Chains 🔗",       "6-stage linked-list pointer assembly (RV32I + ARM64).", "lw a0, 4(a0)", {"rv_lw","rv_beq",0,0}, "Always playable", "chains.html" },

    /* --- Bubbles Power-ups (#63) --- */
    { "pw_shift",   SK_KIND_POWERUP, SK_GAME_BUBBLES, 5, 0, 0, NL, NL, NL, "Shift Bomb (slli)", "Match 4: doubles every register in its row.", "slli rd, rs1, 1", {"lvl_bub_m3","rv_slli",0,0}, "Match 4 in Bubbles", "index.html#bub" },
    { "pw_rainbow", SK_KIND_POWERUP, SK_GAME_BUBBLES, 4, 0, 0, NL, NL, NL, "Rainbow (255)",     "Match 5: wildcard matching any register value.", "0xFF", {"lvl_bub_m3",0,0,0}, "Match 5 in Bubbles", "index.html#bub" },
    { "pw_mask",    SK_KIND_POWERUP, SK_GAME_BUBBLES, 4, 0, 0, NL, NL, NL, "Mask Bomb (andi 0)","L/T match: clears its full row and column.", "andi rd, rs1, 0", {"lvl_bub_m3","rv_andi",0,0}, "L/T match in Bubbles", "index.html#bub" },

    /* --- Refresh Unified Lockstep Stages R0..R9 + Advanced Hardware T11..T20 --- */
    { "ref_t01", SK_KIND_LEVEL, SK_GAME_REFRESH, 1, 0, 1,   5,  8, 0, "R0 · Single Bit (1×1)",    "1×1 Soft cell · Flip 1 bit with xori.", "xori a0, a0, 1", {"rv_xori",0,0,0}, "Stage 1 · 1×1 Soft", "refresh.html" },
    { "ref_t02", SK_KIND_LEVEL, SK_GAME_REFRESH, 1, 0, 2, 36, 36, 5, "R1 · Nibble Strip (1×4)",  "2×1 Soft board · Clear stuck-at-1 nibble with andi.", "andi a0, a0, <mask>", {"ref_t01","rv_andi",0,0}, "Stage 2 · 2×1 Soft", "refresh.html" },
    { "ref_t03", SK_KIND_LEVEL, SK_GAME_REFRESH, 1, 0, 3, 36, 37, 5, "R2 · Byte Strip (1×8)",    "4×1 Soft board · Set stuck-at-0 byte with ori.", "ori a0, a0, <mask>", {"ref_t02","rv_ori",0,0}, "Stage 3 · 4×1 Soft", "refresh.html" },
    { "ref_t04", SK_KIND_LEVEL, SK_GAME_REFRESH, 2, 0, 4, 41, 42, 6, "R3 · Single Cell R/W",     "4×1 Soft board · First lw/xori/sw memory round-trip.", "lw/xori/sw 0(a0)", {"ref_t03","rv_lw","rv_sw",0}, "Stage 4 · 4×1 lw/sw", "refresh.html" },
    { "ref_t05", SK_KIND_LEVEL, SK_GAME_REFRESH, 3, 0, 5, 27, 28, 3, "R4 · 4×4 Loop + Deep",     "4×4 board + ◆ Deep (2-hit) · First counted bne loop.", "bne a2, x0, -5", {"ref_t04","rv_bne",0,0}, "Stage 5 · 4×4 + Deep", "refresh.html" },
    { "ref_t06", SK_KIND_LEVEL, SK_GAME_REFRESH, 3, 0, 6, 30, 30, 3, "R5 · L1 Framebuffer",      "4×4 board · Dual-pointer (a0+a4) xor emblem repair.", "xor t0, t0, t1", {"ref_t05","rv_xor",0,0}, "Stage 6 · 16×16 FB", "refresh.html" },
    { "ref_t07", SK_KIND_LEVEL, SK_GAME_REFRESH, 4, 0, 7, 26, 27, 3, "R6 · 8×8 Holes + Macros",  "8×8 board + ✕ Short & ⇄ Toggle · lbu + beq skip + Macros.", "beq t0, x0, +5", {"ref_t06","rv_lbu","rv_beq",0}, "Stage 7 · 8×8 + Short/Toggle", "refresh.html" },
    { "ref_t08", SK_KIND_LEVEL, SK_GAME_REFRESH, 5, 0, 8, 37, 38, 5, "R7 · Shift Array + Leaky", "8×8 + ⚡ Leaky & ★ Dense · 8-bit binary srli loop.", "srli t0, t0, <sh>", {"ref_t07","rv_srli",0,0}, "Stage 8 · Leaky/Dense", "refresh.html" },
    { "ref_t09", SK_KIND_LEVEL, SK_GAME_REFRESH, 5, 0, 9, 37, 38, 5, "R8 · Ring Buffer (16×32)", "8×8 + TICKS/blt · andi 15 wrap + slli 2 stride.", "slli t1, t1, 2", {"ref_t08","rv_slli","rv_blt",0}, "Stage 9 · Ring Wrap", "refresh.html" },
    { "ref_t10", SK_KIND_LEVEL, SK_GAME_REFRESH, 6, 0, 10, 44, 45, 6, "R9 · Remap + Functions",   "Dual-Bank + ∞ Coupled · Indirect a5 + jal/ret functions.", "jal ra, fix_word", {"ref_t09","rv_jal","rv_jalr",0}, "Stage 10 · Coupled + Funcs", "refresh.html" },
    { "ref_t11", SK_KIND_LEVEL, SK_GAME_REFRESH, 6, 0, 11, 30, 30, 3, "T11 · UART Telemetry",     "8N1 diagnostic beacon with XOR checksum.", "sw t1, UART(gp)", {"ref_t10","rv_xor",0,0}, "Solve UART Bus puzzle", "refresh.html" },
    { "ref_t12", SK_KIND_LEVEL, SK_GAME_REFRESH, 6, 0, 12, 36, 36, 5, "T12 · RX Ring Buffer",     "16-word circular buffer with andi 15 wrap.", "andi t1, t1, 15", {"ref_t11","rv_andi",0,0}, "Recover T12 bytes", "refresh.html" },
    { "ref_t13", SK_KIND_LEVEL, SK_GAME_REFRESH, 7, 0, 13, 44, 45, 6, "T13 · Call Stack Frame",   "Nested calls, 256B stack & calling-convention coach.", "jal ra, fn; ret", {"ref_t12","rv_jalr",0,0}, "Recover T13 bytes", "refresh.html" },
    { "ref_t14", SK_KIND_LEVEL, SK_GAME_REFRESH, 7, 0, 14, 41, 45, 6, "T14 · Free-List Map",      "Dynamic memory block linked-list in RAM.", "lw a0, 4(a0)", {"ref_t13","lvl_chains",0,0}, "Recover T14 bytes", "refresh.html" },
    { "ref_t15", SK_KIND_LEVEL, SK_GAME_REFRESH, 8, 0, 15, 57, 61, 9, "T15 · Timer IRQ",          "Periodic timer interrupt with register save/restore.", "", {"ref_t14","ext_mret",0,0}, "Recover T15 bytes", "refresh.html" },
    { "ref_t16", SK_KIND_LEVEL, SK_GAME_REFRESH, 8, 0, 16, 57, 61, 9, "T16 · Dual-Core AMO",      "Second repair bot + atomic shared counter.", "amoadd.w", {"ref_t15","ext_a",0,0}, "Recover T16 bytes", "refresh.html" },
    { "ref_t17", SK_KIND_LEVEL, SK_GAME_REFRESH, 9, 0, 17, 62, 66, 10, "T17 · mul + Fan PWM",      "Hardware multiplier closed-loop cooling.", "mul", {"ref_t16","ext_m",0,0}, "Recover T17 bytes", "refresh.html" },
    { "ref_t18", SK_KIND_LEVEL, SK_GAME_REFRESH, 9, 0, 18, 46, 51, 7, "T18 · SIMD Vector",        "4-lane parallel repair sweep (SWAR / RVV).", "vadd.vv", {"ref_t17","ext_v",0,0}, "Recover T18 bytes", "refresh.html" },
    { "ref_t19", SK_KIND_LEVEL, SK_GAME_REFRESH, 10,0, 19, 62, 66, 10, "T19 · ECC + Flash",        "Hamming parity repair & erase-before-write Flash.", "", {"ref_t18",0,0,0}, "Recover T19 bytes", "refresh.html" },
    { "ref_t20", SK_KIND_LEVEL, SK_GAME_REFRESH, 10,0, 20, 62, 66, 10, "T20 · CPU Boot DMA",       "DMA burst engine + CPU boot: restore mainframe.", "", {"ref_t19",0,0,0}, "Final Refresh Tier", "refresh.html" },

    /* --- Hardware Upgrades U1..U14 (#49) with Data Sheet links --- */
    { "upg_u01", SK_KIND_UPGRADE, SK_GAME_REFRESH, 4, 0, 7,  NL, NL, NL, "U1 · I2C Dual Probe",    "2-cell repair via I2C ROM driver.", "", {"ref_t07",0,0,0}, "Unlock T07", "refresh.html" },
    { "upg_u02", SK_KIND_UPGRADE, SK_GAME_REFRESH, 5, 0, 10, NL, NL, NL, "U2 · SPI Heatmap",       "Live fault telemetry display.", "", {"ref_t10",0,0,0}, "Unlock T10", "refresh.html" },
    { "upg_u03", SK_KIND_UPGRADE, SK_GAME_REFRESH, 6, 0, 11, NL, NL, NL, "U3 · UART Relay",        "Diagnostic boost radio beacon.", "", {"ref_t11",0,0,0}, "Unlock T11", "refresh.html" },
    { "upg_u04", SK_KIND_UPGRADE, SK_GAME_REFRESH, 6, 0, 12, NL, NL, NL, "U4 · RX Ring DMA",       "Zero-drop circular packet buffer.", "", {"ref_t12",0,0,0}, "Unlock T12", "refresh.html" },
    { "upg_u05", SK_KIND_UPGRADE, SK_GAME_REFRESH, 7, 0, 13, NL, NL, NL, "U5 · Call Stack RAM",    "256-byte dedicated hardware stack.", "", {"ref_t13",0,0,0}, "Unlock T13", "refresh.html" },
    { "upg_u06", SK_KIND_UPGRADE, SK_GAME_REFRESH, 7, 0, 14, NL, NL, NL, "U6 · Block Indexer",     "Linked-list page allocator.", "", {"ref_t14",0,0,0}, "Unlock T14", "refresh.html" },
    { "upg_u07", SK_KIND_UPGRADE, SK_GAME_REFRESH, 8, 0, 15, NL, NL, NL, "U7 · Timer NVIC",        "Hardware interrupt controller.", "", {"ref_t15",0,0,0}, "Unlock T15", "refresh.html" },
    { "upg_u08", SK_KIND_UPGRADE, SK_GAME_REFRESH, 8, 0, 16, NL, NL, NL, "U8 · Core 1 Bot",        "Autonomous second repair bot + bus lock.", "", {"ref_t16",0,0,0}, "Unlock T16", "refresh.html" },
    { "upg_u09", SK_KIND_UPGRADE, SK_GAME_REFRESH, 9, 0, 17, NL, NL, NL, "U9 · PWM Fan Array",     "Thermal headroom for overclocking.", "", {"ref_t17",0,0,0}, "Unlock T17", "refresh.html" },
    { "upg_u10", SK_KIND_UPGRADE, SK_GAME_REFRESH, 9, 0, 18, NL, NL, NL, "U10 · SIMD 4-Lane",      "Parallel vector repair unit.", "", {"ref_t18",0,0,0}, "Unlock T18", "refresh.html" },
    { "upg_u11", SK_KIND_UPGRADE, SK_GAME_REFRESH, 10,0, 19, NL, NL, NL, "U11 · ECC Scrubber",     "Single-bit EMP error correction.", "", {"ref_t19",0,0,0}, "Unlock T19", "refresh.html" },
    { "upg_u12", SK_KIND_UPGRADE, SK_GAME_REFRESH, 10,0, 19, NL, NL, NL, "U12 · Flash Vault",      "Non-volatile memory map storage.", "", {"ref_t19",0,0,0}, "Unlock T19", "refresh.html" },
    { "upg_u13", SK_KIND_UPGRADE, SK_GAME_REFRESH, 10,0, 20, NL, NL, NL, "U13 · DMA Burst Bus",    "Autonomous memory refresh engine.", "", {"ref_t20",0,0,0}, "Unlock T20", "refresh.html" },
    { "upg_u14", SK_KIND_UPGRADE, SK_GAME_REFRESH, 10,0, 20, NL, NL, NL, "U14 · ARM64 Core",       "Dual-issue AArch64 ISA & NEON sweep.", "", {"ref_t09",0,0,0}, "Unlock ARM64 in Refresh", "refresh.html" },

    /* --- Side Upgrades & Library Unlocks (#36, #61) --- */
    { "side_speed", SK_KIND_POWERUP, SK_GAME_REFRESH, 2, 0, 0, NL, NL, NL, "Clock Speed",     "Raises Refresh CPU tick rate.", "", {"ref_t02",0,0,0}, "Refresh Bench", "refresh.html" },
    { "side_fade",  SK_KIND_POWERUP, SK_GAME_REFRESH, 2, 0, 0, NL, NL, NL, "Capacitor Fade",  "Extends DRAM cell retention TTL.", "", {"ref_t02",0,0,0}, "Refresh Bench", "refresh.html" },
    { "side_cap",   SK_KIND_POWERUP, SK_GAME_REFRESH, 3, 0, 0, NL, NL, NL, "Line Cap",        "Expands max instructions per program.", "", {"ref_t04",0,0,0}, "Refresh Bench", "refresh.html" },
    { "lib_macros", SK_KIND_POWERUP, SK_GAME_REFRESH, 4, 0, 7, NL, NL, NL, "Library: Macros", "Write reusable inline macros (unlocks with 8×8 Holes).", "", {"ref_t07",0,0,0}, "R6 · 8×8 Holes + Short/Toggle", "refresh.html" },
    { "lib_funcs",  SK_KIND_POWERUP, SK_GAME_REFRESH, 6, 0, 10,NL, NL, NL, "Library: Functions","Write callable functions with Test Bench & Coach (unlocks at Remap).", "jal ra, fn", {"ref_t10","lib_macros",0,0}, "R9 · Remap + Coupled", "refresh.html" },

    /* --- Breakage Fix Achievement Nodes (#60) --- */
    { "brk_drill",   SK_KIND_BREAKAGE, SK_GAME_REFRESH, 4, 0, 7,  NL, NL, NL, "Fix: Probe Jam",       "Poll STATUS.BUSY with timeout retry.", "", {"ref_t07",0,0,0}, "Fix T07 fault", "refresh.html" },
    { "brk_rowinv",  SK_KIND_BREAKAGE, SK_GAME_REFRESH, 4, 0, 8,  NL, NL, NL, "Fix: Inverted Row",    "Flip ROWMASK polarity with xori -1.", "", {"ref_t08",0,0,0}, "Fix T08 fault", "refresh.html" },
    { "brk_spiord",  SK_KIND_BREAKAGE, SK_GAME_REFRESH, 5, 0, 10, NL, NL, NL, "Fix: SPI Bit Order",   "Shift MSB-first into framebuffer.", "", {"ref_t10",0,0,0}, "Fix T10 fault", "refresh.html" },
    { "brk_uartchk", SK_KIND_BREAKAGE, SK_GAME_REFRESH, 6, 0, 11, NL, NL, NL, "Fix: UART Noise",      "Verify XOR checksum and resend.", "", {"ref_t11",0,0,0}, "Fix T11 fault", "refresh.html" },
    { "brk_ringovf", SK_KIND_BREAKAGE, SK_GAME_REFRESH, 6, 0, 12, NL, NL, NL, "Fix: Ring Overflow",   "Wrap head/tail pointers with andi 15.", "", {"ref_t12",0,0,0}, "Fix T12 fault", "refresh.html" },
    { "brk_raclob",  SK_KIND_BREAKAGE, SK_GAME_REFRESH, 7, 0, 13, NL, NL, NL, "Fix: Clobbered ra",    "Save/restore ra in function prologue.", "", {"ref_t13",0,0,0}, "Fix T13 fault", "refresh.html" },
    { "brk_llcycle", SK_KIND_BREAKAGE, SK_GAME_REFRESH, 7, 0, 14, NL, NL, NL, "Fix: Corrupted next",  "Walk with null check and patch link.", "", {"ref_t14",0,0,0}, "Fix T14 fault", "refresh.html" },
    { "brk_irqsave", SK_KIND_BREAKAGE, SK_GAME_REFRESH, 8, 0, 15, NL, NL, NL, "Fix: ISR Context",     "Preserve modified registers on stack.", "", {"ref_t15",0,0,0}, "Fix T15 fault", "refresh.html" },
    { "brk_race",    SK_KIND_BREAKAGE, SK_GAME_REFRESH, 8, 0, 16, NL, NL, NL, "Fix: Counter Race",    "Guard shared byte count with atomics.", "", {"ref_t16",0,0,0}, "Fix T16 fault", "refresh.html" },
    { "brk_therm",   SK_KIND_BREAKAGE, SK_GAME_REFRESH, 9, 0, 17, NL, NL, NL, "Fix: Thermal Throttle","Set fan PWM duty using mul.", "", {"ref_t17",0,0,0}, "Fix T17 fault", "refresh.html" },
    { "brk_simdovf", SK_KIND_BREAKAGE, SK_GAME_REFRESH, 9, 0, 18, NL, NL, NL, "Fix: Lane Overload",   "Pack 4 lanes with SWAR/SIMD.", "", {"ref_t18",0,0,0}, "Fix T18 fault", "refresh.html" },
    { "brk_eccfl",   SK_KIND_BREAKAGE, SK_GAME_REFRESH, 10,0, 19, NL, NL, NL, "Fix: EMP & Flash",     "Repair parity flip & erase before write.", "", {"ref_t19",0,0,0}, "Fix T19 fault", "refresh.html" },
    { "brk_dma",     SK_KIND_BREAKAGE, SK_GAME_REFRESH, 10,0, 20, NL, NL, NL, "Fix: Main Bus Desync", "Sync DMA burst with motor feedback.", "", {"ref_t20",0,0,0}, "Fix T20 fault", "refresh.html" }
};

#define SKILL_TOTAL ((u32)(sizeof k_skills / sizeof k_skills[0]))

static int sk_streq(const char *a, const char *b) {
    if (!a || !b) return 0;
    while (*a && *b) { if (*a != *b) return 0; a++; b++; }
    return *a == *b;
}

u32 skills_count(void) { return SKILL_TOTAL; }

const SkillNode *skills_get(u32 idx) {
    return idx < SKILL_TOTAL ? &k_skills[idx] : &k_skills[0];
}

i32 skills_find(const char *id) {
    for (u32 i = 0u; i < SKILL_TOTAL; i++) {
        if (sk_streq(k_skills[i].id, id)) return (i32)i;
    }
    return -1;
}

u32 skills_rv32i_count(void) {
    u32 n = 0u;
    for (u32 i = 0u; i < SKILL_TOTAL; i++) if (k_skills[i].is_rv32i) n++;
    return n;
}

/* Validates: (1) unique IDs, (2) every requires[] exists, (3) acyclic DAG,
 * (4) every node reachable from "root", (5) exactly 40 RV32I base instructions. */
u32 skills_validate_dag(void) {
    if (skills_rv32i_count() != 40u) return 0u;

    /* Unique IDs + valid requires */
    for (u32 i = 0u; i < SKILL_TOTAL; i++) {
        for (u32 j = i + 1u; j < SKILL_TOTAL; j++) {
            if (sk_streq(k_skills[i].id, k_skills[j].id)) return 0u;
        }
        for (u32 r = 0u; r < SKILL_MAX_REQ; r++) {
            if (k_skills[i].requires[r] && skills_find(k_skills[i].requires[r]) < 0) return 0u;
        }
    }

    /* Cycle detection via Kahn topological pass (zero recursion, zero malloc) */
    u8 done[256] = { 0 };
    if (SKILL_TOTAL > 256u) return 0u;
    u32 resolved = 0u;
    for (u32 pass = 0u; pass < SKILL_TOTAL; pass++) {
        u32 progress = 0u;
        for (u32 i = 0u; i < SKILL_TOTAL; i++) {
            if (done[i]) continue;
            u32 ready = 1u;
            for (u32 r = 0u; r < SKILL_MAX_REQ; r++) {
                if (!k_skills[i].requires[r]) continue;
                i32 dep = skills_find(k_skills[i].requires[r]);
                if (dep < 0 || !done[dep]) { ready = 0u; break; }
            }
            if (ready) { done[i] = 1u; resolved++; progress = 1u; }
        }
        if (!progress) break;
    }
    if (resolved != SKILL_TOTAL) return 0u; /* cycle exists */

    /* Reachability from root (index 0) */
    u8 reach[256] = { 0 };
    reach[0] = 1u;
    for (u32 pass = 0u; pass < SKILL_TOTAL; pass++) {
        u32 changed = 0u;
        for (u32 i = 1u; i < SKILL_TOTAL; i++) {
            if (reach[i]) continue;
            for (u32 r = 0u; r < SKILL_MAX_REQ; r++) {
                if (!k_skills[i].requires[r]) continue;
                i32 dep = skills_find(k_skills[i].requires[r]);
                if (dep >= 0 && reach[dep]) { reach[i] = 1u; changed = 1u; break; }
            }
        }
        if (!changed) break;
    }
    for (u32 i = 0u; i < SKILL_TOTAL; i++) if (!reach[i]) return 0u;
    return 1u;
}

/* Issue #69: Verify every RV32I instruction (and every Refresh-required instruction)
 * maps to a valid existing puzzle in index.html (0..SKILL_MAX_PUZ). */
u8 skills_puzzle_chapter(u8 p) {
    if (p >= 5u && p <= 25u) return 0u;
    if (p >= 67u && p <= 73u) return 1u;
    if (p <= 4u)             return 2u;
    if (p >= 26u && p <= 30u) return 3u;
    if (p >= 31u && p <= 35u) return 4u;
    if (p >= 36u && p <= 40u) return 5u;
    if (p >= 41u && p <= 45u) return 6u;
    if (p >= 46u && p <= 51u) return 7u;
    if (p >= 52u && p <= 56u) return 8u;
    if (p >= 57u && p <= 61u) return 9u;
    if (p >= 62u && p <= 66u) return 10u;
    return SKILL_NO_LESSON;
}

u32 skills_validate_lessons(void) {
    static const char *const k_refresh_req[] = {
        "rv_sw", "rv_addi", "rv_jal", "rv_bne", "rv_lw", "rv_beq",
        "rv_andi", "rv_ori", "rv_xori", "rv_slli", "rv_srli",
        "rv_xor", "rv_and", "rv_or", "rv_jalr", "rv_fence", "rv_ecall"
    };
    for (u32 i = 0u; i < SKILL_TOTAL; i++) {
        if (k_skills[i].is_rv32i) {
            if (k_skills[i].lesson_lo > SKILL_MAX_PUZ ||
                k_skills[i].lesson_hi > SKILL_MAX_PUZ ||
                k_skills[i].lesson_lo > k_skills[i].lesson_hi) {
                return 0u;
            }
        }
    }
    for (u32 k = 0u; k < (u32)(sizeof k_refresh_req / sizeof k_refresh_req[0]); k++) {
        i32 idx = skills_find(k_refresh_req[k]);
        if (idx < 0) return 0u;
        const SkillNode *n = &k_skills[idx];
        if (n->lesson_lo > SKILL_MAX_PUZ || n->lesson_hi > SKILL_MAX_PUZ ||
            n->lesson_lo > n->lesson_hi) return 0u;
    }
    return 1u;
}

/* Rule 1 (Issue #86): Map RV32I skill IDs to instruction unlock groups (0..7).
 * Groups unlock ONLY when both lesson_done_mask and quiz_passed_mask bits are set. */
i32 skills_insn_group(const char *id) {
    if (!id) return -1;
    if (sk_streq(id, "rv_xori") || sk_streq(id, "rv_addi")) return 0;
    if (sk_streq(id, "rv_andi") || sk_streq(id, "rv_and"))  return 1;
    if (sk_streq(id, "rv_ori")  || sk_streq(id, "rv_or"))   return 2;
    if (sk_streq(id, "rv_srli") || sk_streq(id, "rv_slli")) return 3;
    if (sk_streq(id, "rv_beq")  || sk_streq(id, "rv_bne") ||
        sk_streq(id, "rv_blt")  || sk_streq(id, "rv_bge"))  return 4;
    if (sk_streq(id, "rv_lw")   || sk_streq(id, "rv_sw") ||
        sk_streq(id, "rv_lbu"))                             return 5;
    if (sk_streq(id, "rv_xor")  || sk_streq(id, "rv_add") ||
        sk_streq(id, "rv_sub"))                             return 6;
    if (sk_streq(id, "rv_jal")  || sk_streq(id, "rv_jalr")) return 7;
    return -1;
}

u32 skills_insn_unlocked(const char *id, u32 lesson_done_mask, u32 quiz_passed_mask) {
    i32 g = skills_insn_group(id);
    if (g < 0) return 1u;
    return (((lesson_done_mask & quiz_passed_mask) >> (u32)g) & 1u);
}

/* --- Standalone WASM exports (web/skills.wasm) --- */
#ifdef __wasm__
static char g_sk_text[256];
static u32 sk_put(const char *s) {
    Buf b = buf_init(g_sk_text, sizeof g_sk_text);
    if (s) buf_s(&b, s);
    return b.n;
}

SK_EXPORT u32 text_ptr(void) { return (u32)(uintptr_t)g_sk_text; }
SK_EXPORT u32 sk_count(void) { return skills_count(); }
SK_EXPORT u32 sk_rv32i_count(void) { return skills_rv32i_count(); }
SK_EXPORT u32 sk_validate(void) { return skills_validate_dag(); }
SK_EXPORT u32 sk_validate_lessons(void) { return skills_validate_lessons(); }
SK_EXPORT u32 sk_kind(u32 i) { return skills_get(i)->kind; }
SK_EXPORT u32 sk_game(u32 i) { return skills_get(i)->game; }
SK_EXPORT u32 sk_tier(u32 i) { return skills_get(i)->tier; }
SK_EXPORT u32 sk_is_rv32i(u32 i) { return skills_get(i)->is_rv32i; }
SK_EXPORT u32 sk_datasheet(u32 i) { return skills_get(i)->datasheet_tier; }
SK_EXPORT u32 sk_lesson_lo(u32 i) { return skills_get(i)->lesson_lo; }
SK_EXPORT u32 sk_lesson_hi(u32 i) { return skills_get(i)->lesson_hi; }
SK_EXPORT u32 sk_chapter(u32 i) { return skills_get(i)->chapter; }
SK_EXPORT u32 sk_id(u32 i) { return sk_put(skills_get(i)->id); }
SK_EXPORT u32 sk_name(u32 i) { return sk_put(skills_get(i)->name); }
SK_EXPORT u32 sk_desc(u32 i) { return sk_put(skills_get(i)->desc); }
SK_EXPORT u32 sk_encoding(u32 i) { return sk_put(skills_get(i)->encoding); }
SK_EXPORT u32 sk_unlock(u32 i) { return sk_put(skills_get(i)->unlock_text); }
SK_EXPORT u32 sk_deeplink(u32 i) { return sk_put(skills_get(i)->deeplink); }
SK_EXPORT u32 sk_req(u32 i, u32 r) {
    if (r >= SKILL_MAX_REQ) return 0u;
    return sk_put(skills_get(i)->requires[r]);
}
#endif
