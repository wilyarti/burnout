/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Game state, puzzle table (Chapters 0-9), editor, debugger, grading,
 * telemetry, Overworld, SFX queue, and bonus mini-game wrappers.
 * All logical state lives in the single static g_machine struct. No heap. */
#include "machine.h"
#include "mini_bits.h"
#include "mini_grid.h"
#include "mini_games.h"

#define MAX_LINES   32
#define MAX_PUZZLES 96
#define MAX_SETS    4
#define MAX_IO      3
#define MAX_START   4
#define STEP_LIMIT  512

typedef struct { u32 cls; i32 arg[MAX_ARGS]; } Tpl;   /* a program line by ISA-neutral op class */

typedef struct {
    const char *title, *intro, *goal, *hint, *bonus;
    u32 skills;                /* bit per SK_* this puzzle exercises */
    u32 allow;                 /* OPC_* mask */
    u32 nregs;                 /* registers shown/usable: x0..x(nregs-1) */
    u32 nin, nout, nsets;
    u32 in_reg[MAX_IO], out_reg[MAX_IO];
    i32 in[MAX_SETS][MAX_IO];
    u32 par_lines, par_cycles;
    u32 bonus_mask;            /* bonus: only these regs may ever be written (0 = no bonus) */
    u32 nstart;                /* starter program, by ISA-neutral op class */
    Tpl start[MAX_START];
    u32 chapter;               /* 0 = boot camp, 1..9 = chapters */
    u32 kind;                  /* PK_* */
    u32 lesson, round;         /* boot camp: lesson 0..6, round 0 watch, 1 copy, 2 do */
    const char *line;          /* one short line shown on the lesson card */
    u32 nsol;                  /* reference solution; boot camp expectations come from it */
    Tpl sol[MAX_START];
} Puzzle;

#define SK(s) (1u << (s))
#define CH2_OPS (OPC_CH1 | OPC_BRANCH_EQ | OPC_BRANCH_LT | OPC_JUMP)
#define CH3_OPS (CH2_OPS | OPC_LUI)
#define CH4_OPS (CH3_OPS | OPC_LOGIC | OPC_LOGICIMM | OPC_SHIFT | OPC_SHIFTIMM | OPC_CMP)
#define CH5_OPS (CH4_OPS | OPC_LOAD | OPC_STORE | OPC_CALL)
#define CH6_OPS (CH5_OPS | OPC_SIMD_MEM | OPC_SIMD_ALU)
#define CH8_OPS (CH6_OPS | OPC_CSR)

static const Puzzle k_puzzles[] = {
    /* ===== Chapter 1: Registers (indices 0..4 — keep stable!) ===== */
    { "Power on",
      "The EMP wiped the register file. A register is a tiny box inside the CPU that holds one 32-bit number, and instructions are the only way to change it.",
      "Put 5 in x1.",
      "Tap + add instruction, pick li, set the box to x1 and the number to 5. Stuck? Tap Show me the taps.",
      "",
      SK(SK_REG_WRITE) | SK(SK_IMMEDIATE),
      OPC_CH1, 8, 0, 1, 1, {0}, {1}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 2, .nsol = 1, .sol = {{OPC_LOADIMM, {1, 5, 0}}} },
    { "Adder",
      "Sensors now feed numbers into x1 and x2. add reads two registers and writes their sum into a third.",
      "Make x3 = x1 + x2. It's tested with 4 different inputs, so a fixed number won't pass.",
      "Tap + add instruction, pick add. Set the first box to x3, then x1 and x2. Stuck? Tap Show me the taps.",
      "",
      SK(SK_REG_WRITE) | SK(SK_ADD) | SK(SK_OPERAND_ORDER),
      OPC_CH1, 8, 2, 1, 4, {1, 2}, {3}, {{2, 3}, {10, -4}, {100, 23}, {-7, -8}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 2, .nsol = 1, .sol = {{OPC_ADD, {3, 1, 2}}} },
    { "Ground wire",
      "x0 is soldered to ground: it always reads 0, and anything written to it is thrown away. The old firmware forgot that. Step through it and watch x0 refuse the 5.",
      "Fix it so x2 = 5 - x1.",
      "Park the 5 in a real register (like x3), then sub x2, x3, x1.",
      "",
      SK(SK_X0_ZERO) | SK(SK_OPERAND_ORDER) | SK(SK_IMMEDIATE),
      OPC_CH1, 8, 1, 1, 4, {1}, {2}, {{1}, {5}, {9}, {-3}}, 2, 2, 0,
      2, {{OPC_ADDIMM, {0, 0, 5}}, {OPC_SUB, {2, 0, 1}}}, .chapter = 2, .nsol = 0 },
    { "Times four",
      "The multiplier is fried. All you have left is add and mv. Adding a number to itself doubles it.",
      "Make x2 = 4 x x1, using only add and mv.",
      "Double, then double again.",
      "",
      SK(SK_ADD) | SK(SK_ADD_AS_MULTIPLY),
      OPC_ADD | OPC_MOVE, 8, 1, 1, 4, {1}, {2}, {{3}, {-5}, {0}, {250}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 2, .nsol = 0 },
    { "Crossed wires",
      "x1 and x2 got swapped. A register forgets its old value the moment you write to it, so park one value somewhere safe first.",
      "Swap x1 and x2.",
      "mv x3, x1 saves x1 before you overwrite it.",
      "Bonus: swap without touching any other register. add and sub can undo each other.",
      SK(SK_REG_WRITE) | SK(SK_TEMP_REGISTER) | SK(SK_OPERAND_ORDER),
      OPC_CH1, 8, 2, 2, 4, {1, 2}, {1, 2}, {{1, 2}, {7, -3}, {0, 42}, {-100, 100}}, 3, 3,
      (1u << 1) | (1u << 2), 0, {{0, {0}}}, .chapter = 2, .nsol = 0 },

    /* ===== Chapter 0: Boot camp (indices 5..25 — keep stable!) ===== */
#define BC(les, rnd, ttl, ln, alw, sk) .chapter = 0, .lesson = les, .round = rnd, .title = ttl, .line = ln, .allow = alw, .skills = sk, .nregs = 4
    { BC(0, 0, "li", "li (load immediate): write a constant into a register", OPC_LOADIMM, SK(SK_REG_WRITE) | SK(SK_IMMEDIATE)),
      .nout = 1, .out_reg = {1}, .nsets = 1, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_LOADIMM, {1, 7, 0}}} },
    { BC(0, 1, "li", "li (load immediate): write a constant into a register", OPC_LOADIMM, SK(SK_REG_WRITE) | SK(SK_IMMEDIATE)),
      .nout = 1, .out_reg = {2}, .nsets = 1, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_LOADIMM, {2, 4, 0}}} },
    { BC(0, 2, "li", "li (load immediate): write a constant into a register", OPC_LOADIMM, SK(SK_REG_WRITE) | SK(SK_IMMEDIATE)),
      .nout = 1, .out_reg = {3}, .nsets = 1, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_LOADIMM, {3, 9, 0}}} },

    { BC(1, 0, "mv", "mv: copy one register into another", OPC_MOVE, SK(SK_MOVE) | SK(SK_REG_WRITE)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{5}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_MOVE, {2, 1, 0}}} },
    { BC(1, 1, "mv", "mv: copy one register into another", OPC_MOVE, SK(SK_MOVE) | SK(SK_REG_WRITE)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{8}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_MOVE, {3, 2, 0}}} },
    { BC(1, 2, "mv", "mv: copy one register into another", OPC_MOVE, SK(SK_MOVE) | SK(SK_REG_WRITE)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{3}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_MOVE, {3, 1, 0}}} },

    { BC(2, 0, "addi", "addi: add an immediate to a register", OPC_ADDIMM, SK(SK_IMMEDIATE) | SK(SK_ADD)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {1}, .nsets = 1, .in = {{3}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADDIMM, {1, 1, 1}}} },
    { BC(2, 1, "addi", "addi: add an immediate to a register", OPC_ADDIMM, SK(SK_IMMEDIATE) | SK(SK_ADD)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{6}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADDIMM, {2, 2, 1}}} },
    { BC(2, 2, "addi", "addi: add an immediate to a register", OPC_ADDIMM, SK(SK_IMMEDIATE) | SK(SK_ADD)),
      .nin = 1, .in_reg = {3}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{9}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADDIMM, {3, 3, 2}}} },

    { BC(3, 0, "add", "add: sum two registers into a third", OPC_ADD, SK(SK_ADD) | SK(SK_OPERAND_ORDER)),
      .nin = 2, .in_reg = {1, 2}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{3, 4}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {3, 1, 2}}} },
    { BC(3, 1, "add", "add: sum two registers into a third", OPC_ADD, SK(SK_ADD) | SK(SK_OPERAND_ORDER)),
      .nin = 2, .in_reg = {2, 3}, .nout = 1, .out_reg = {1}, .nsets = 1, .in = {{5, 2}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {1, 2, 3}}} },
    { BC(3, 2, "add", "add: sum two registers into a third", OPC_ADD, SK(SK_ADD) | SK(SK_OPERAND_ORDER)),
      .nin = 2, .in_reg = {1, 3}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{4, 7}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {2, 1, 3}}} },

    { BC(4, 0, "double", "add with one register as both sources doubles it", OPC_ADD, SK(SK_ADD) | SK(SK_ADD_AS_MULTIPLY)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {1}, .nsets = 1, .in = {{4}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {1, 1, 1}}} },
    { BC(4, 1, "double", "add with one register as both sources doubles it", OPC_ADD, SK(SK_ADD) | SK(SK_ADD_AS_MULTIPLY)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{3}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {2, 2, 2}}} },
    { BC(4, 2, "double", "add with one register as both sources doubles it", OPC_ADD, SK(SK_ADD) | SK(SK_ADD_AS_MULTIPLY)),
      .nin = 1, .in_reg = {3}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{5}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {3, 3, 3}}} },

    { BC(5, 0, "li + add", "Load a constant, then add it", OPC_LOADIMM | OPC_ADD, SK(SK_IMMEDIATE) | SK(SK_ADD) | SK(SK_TEMP_REGISTER)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {3}, .nsets = 2, .in = {{3}, {8}}, .par_lines = 2, .par_cycles = 2,
      .nsol = 2, .sol = {{OPC_LOADIMM, {2, 5, 0}}, {OPC_ADD, {3, 1, 2}}} },
    { BC(5, 1, "li + add", "Load a constant, then add it", OPC_LOADIMM | OPC_ADD, SK(SK_IMMEDIATE) | SK(SK_ADD) | SK(SK_TEMP_REGISTER)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {3}, .nsets = 2, .in = {{2}, {6}}, .par_lines = 2, .par_cycles = 2,
      .nsol = 2, .sol = {{OPC_LOADIMM, {2, 4, 0}}, {OPC_ADD, {3, 1, 2}}} },
    { BC(5, 2, "li + add", "Load a constant, then add it", OPC_LOADIMM | OPC_ADD, SK(SK_IMMEDIATE) | SK(SK_ADD) | SK(SK_TEMP_REGISTER)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {3}, .nsets = 2, .in = {{1}, {9}}, .par_lines = 2, .par_cycles = 2,
      .nsol = 2, .sol = {{OPC_LOADIMM, {1, 6, 0}}, {OPC_ADD, {3, 2, 1}}} },

    { BC(6, 0, "x0", "x0 is hardwired to 0: writes are discarded", OPC_LOADIMM | OPC_MOVE, SK(SK_X0_ZERO)),
      .nout = 1, .out_reg = {1}, .nsets = 1, .par_lines = 1, .par_cycles = 1,
      .nstart = 1, .start = {{OPC_LOADIMM, {0, 5, 0}}}, .nsol = 1, .sol = {{OPC_LOADIMM, {1, 5, 0}}} },
    { BC(6, 1, "x0", "x0 is hardwired to 0: writes are discarded", OPC_LOADIMM | OPC_MOVE, SK(SK_X0_ZERO)),
      .nout = 1, .out_reg = {2}, .nsets = 1, .par_lines = 1, .par_cycles = 1,
      .nstart = 1, .start = {{OPC_LOADIMM, {0, 6, 0}}}, .nsol = 1, .sol = {{OPC_LOADIMM, {2, 6, 0}}} },
    { BC(6, 2, "x0", "x0 is hardwired to 0: writes are discarded", OPC_LOADIMM | OPC_MOVE, SK(SK_X0_ZERO)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{9}}, .par_lines = 1, .par_cycles = 1,
      .nstart = 1, .start = {{OPC_MOVE, {0, 1, 0}}}, .nsol = 1, .sol = {{OPC_MOVE, {2, 1, 0}}} },
#undef BC

    /* ===== Chapter 2: Program counter & branches (indices 26..30) ===== */
    { "Max of two",
      "The program counter (PC) points to the next instruction. A branch (bge, blt, beq, bne) lets PC jump to another line instead of stepping by 4 bytes. A taken branch costs 2 cycles.",
      "Put the larger of x1 and x2 into x3.",
      "Copy x1 into x3, then use bge x1, x2 to skip over mv x3, x2.",
      "",
      SK(SK_BRANCH_COND) | SK(SK_BRANCH_TARGET),
      CH2_OPS, 8, 2, 1, 4, {1, 2}, {3}, {{3, 7}, {9, 2}, {-5, -1}, {4, 4}}, 3, 4, 0, 0, {{0, {0}}},
      .chapter = 3 },
    { "Countdown",
      "Jumping backward creates a loop. Each time around, subtract 1 from the counter until it hits zero.",
      "Loop x1 down to 0 and count how many steps it took in x2.",
      "Start x2 at 0. If x1 == 0, jump to the end. Otherwise addi x1, x1, -1; addi x2, x2, 1; bne x1, x0, loop.",
      "",
      SK(SK_LOOP_COUNTER) | SK(SK_BRANCH_COND) | SK(SK_BRANCH_TARGET),
      CH2_OPS, 8, 1, 1, 4, {1}, {2}, {{0}, {1}, {4}, {7}}, 5, 30, 0, 0, {{0, {0}}},
      .chapter = 3 },
    { "Sum 1..n",
      "A loop can build a running total. Add the current counter into an accumulator before counting down.",
      "Put 1 + 2 + ... + x1 into x2 (for x1 >= 0).",
      "Clear x2. While x1 > 0: add x2, x2, x1; addi x1, x1, -1; bne x1, x0, loop.",
      "",
      SK(SK_LOOP_COUNTER) | SK(SK_ADD) | SK(SK_BRANCH_TARGET),
      CH2_OPS, 8, 1, 1, 4, {1}, {2}, {{0}, {1}, {4}, {6}}, 5, 27, 0, 0, {{0, {0}}},
      .chapter = 3 },
    { "Multiply",
      "Without a hardware multiplier, repeated addition computes x1 * x2. Watch out when x2 is 0.",
      "Put x1 * x2 into x3 (x2 >= 0).",
      "Start x3 at 0. If x2 == 0, branch to the end. Loop: add x3, x3, x1; addi x2, x2, -1; bne x2, x0, loop.",
      "",
      SK(SK_LOOP_COUNTER) | SK(SK_BRANCH_COND) | SK(SK_ADD),
      CH2_OPS, 8, 2, 1, 4, {1, 2}, {3}, {{3, 4}, {-2, 5}, {7, 0}, {6, 3}}, 5, 24, 0, 0, {{0, {0}}},
      .chapter = 3 },
    { "Absolute value",
      "Negative numbers need flipping: 0 - x1 turns -5 into 5. Positive numbers stay as they are.",
      "Put |x1| into x2.",
      "Copy x1 to x2, then bge x1, x0 to skip sub x2, x0, x1.",
      "Bonus: branch-free using srai/xor/sub (no branches taken).",
      SK(SK_BRANCH_COND) | SK(SK_TWOS_COMP),
      CH4_OPS, 8, 1, 1, 4, {1}, {2}, {{5}, {-5}, {0}, {-42}}, 3, 4, 1u, 0, {{0, {0}}},
      .chapter = 3 },

    /* ===== Chapter 3: Decoder & encoding (indices 31..35) ===== */
    { "Hand-encode",
      "Every RISC-V instruction is one 32-bit number split into colour-coded fields: opcode (bits 6:0), rd (11:7), funct3 (14:12), rs1 (19:15), and imm (31:20).",
      "Tap the fields to build addi x1, x0, 5 (0x00500093).",
      "opcode = 0x13 (I-type ALU), rd = x1 (1), funct3 = 0, rs1 = x0 (0), imm = 5.",
      "",
      SK(SK_FIELD_LAYOUT),
      CH3_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 4, .kind = PK_ENCODE },
    { "Decode words",
      "The decoder reads the opcode, funct3, and funct7 bits to know which operation a 32-bit word means.",
      "Pick the matching instruction for all three 32-bit words.",
      "Opcode 0x13 is addi; opcode 0x33 with funct7 0x00 is add, and with funct7 0x20 is sub.",
      "",
      SK(SK_FIELD_LAYOUT),
      CH3_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 4, .kind = PK_DECODE },
    { "Spot illegal",
      "Not every 32-bit pattern is a valid RISC-V instruction. All-zero (0x00000000) is reserved as illegal so uninitialised memory traps cleanly.",
      "Tap the illegal machine word among the four candidates.",
      "Look at the lowest 7 bits (the opcode). Three words have valid opcodes (0x13 or 0x33); one is 0x00000000.",
      "",
      SK(SK_FIELD_LAYOUT),
      CH3_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 4, .kind = PK_ILLEGAL },
    { "Sign extension",
      "The 12-bit immediate in addi is sign-extended to 32 bits: 0xFFF has top bit 1, so it becomes -1 (0xFFFFFFFF).",
      "Put -1 (0xFFFFFFFF) into x1 using one instruction.",
      "addi x1, x0, -1 (or li x1, -1) encodes 0xFFF in bits 31:20.",
      "",
      SK(SK_SIGN_EXTEND) | SK(SK_IMMEDIATE),
      CH3_OPS, 8, 0, 1, 1, {0}, {1}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 4 },
    { "Big constant",
      "lui loads the top 20 bits of a register. Because addi sign-extends its 12-bit immediate, adding -1 (0xFFF) subtracts 1 from the upper half!",
      "Load 0x12345FFF into x1 using lui and addi.",
      "Load 0x12346 (74566) with lui, then addi x1, x1, -1. The +1 compensates for the negative sign extension.",
      "",
      SK(SK_LUI_ADDI) | SK(SK_SIGN_EXTEND),
      CH3_OPS, 8, 0, 1, 1, {0}, {1}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 4 },

    /* ===== Chapter 4: ALU, binary & flags (indices 36..40) ===== */
    { "Clear low bits",
      "Bitwise AND keeps a bit only where both inputs are 1. A mask of -16 (0xFFFFFFF0) clears the bottom 4 bits.",
      "Make x2 = x1 with its lowest 4 bits cleared to 0.",
      "Use andi x2, x1, -16.",
      "",
      SK(SK_BIT_MASK),
      CH4_OPS, 8, 1, 1, 4, {1}, {2}, {{0x2f}, {0x10}, {0xff}, {0x1234}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 5 },
    { "Times ten",
      "Shifting left by k multiplies by 2^k. Ten is 8 + 2, so (x1 << 3) + (x1 << 1) multiplies by 10 without a loop.",
      "Make x2 = x1 * 10 using shifts and adds.",
      "slli x3, x1, 3 gives 8*x1; slli x4, x1, 1 gives 2*x1; add them into x2.",
      "",
      SK(SK_SHIFT_MUL) | SK(SK_ADD),
      OPC_SHIFTIMM | OPC_ADD | OPC_MOVE, 8, 1, 1, 4, {1}, {2}, {{3}, {-4}, {0}, {25}}, 3, 3, 0, 0, {{0, {0}}},
      .chapter = 5 },
    { "Is negative?",
      "RISC-V has no status flags register (unlike Arm NZCV). Instead, slti sets a register to 1 or 0 directly, or srli by 31 reads the sign bit.",
      "Set x2 = 1 if x1 < 0, else 0 — without any branches.",
      "slti x2, x1, 0 (or srli x2, x1, 31) does it in 1 instruction.",
      "",
      SK(SK_TWOS_COMP) | SK(SK_BIT_MASK),
      OPC_CMP | OPC_SHIFTIMM | OPC_LOGICIMM, 8, 1, 1, 4, {1}, {2}, {{-1}, {0}, {42}, {-1000}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 5 },
    { "Signed vs unsigned",
      "In two's complement, -1 is 0xFFFFFFFF: tiny as a signed number, huge as an unsigned number. slt compares signed; sltu compares unsigned.",
      "Set x3 = 1 if unsigned x1 < unsigned x2, else 0.",
      "Use sltu x3, x1, x2. Watch what happens when x1 = -1 and x2 = 5!",
      "",
      SK(SK_TWOS_COMP),
      OPC_CMP, 8, 2, 1, 4, {1, 2}, {3}, {{2, 5}, {-1, 5}, {5, -1}, {7, 7}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 5 },
    { "Full adder",
      "Inside the ALU, addition is built from logic gates. A 1-bit full adder takes A, B, and Cin and produces Sum and Cout.",
      "Wire XOR, AND, and OR gates so Sum and Cout match all 8 rows of the truth table.",
      "Sum = (A xor B) xor Cin. Cout = (A and B) or ((A xor B) and Cin). Need a step-by-step walkthrough? Try Ch 1 · Logic Gates!",
      "Bonus: build it using at most 5 gates.",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 5, 5, 1u, 0, {{0, {0}}},
      .chapter = 5, .kind = PK_GATES },

    /* ===== Chapter 5: RAM, stack & calls (indices 41..45) ===== */
    { "Copy word",
      "RAM is a big shelf of bytes addressed by number. lw reads a 4-byte word (3 cycles); sw writes one. Word addresses must be multiples of 4.",
      "Copy the 32-bit word at RAM 0x100 into RAM 0x104.",
      "lw x1, x0, 256 loads from 0x100; sw x1, x0, 260 stores to 0x104.",
      "",
      SK(SK_LOAD_STORE) | SK(SK_ALIGNMENT),
      CH5_OPS, 16, 0, 0, 4, {0}, {0}, {{42}, {-7}, {0}, {12345}}, 2, 6, 0, 0, {{0, {0}}},
      .chapter = 6 },
    { "Array sum",
      "An array of words sits in consecutive 4-byte slots: 0x100, 0x104, 0x108, 0x10C. Step a pointer by 4 each loop, or load each offset.",
      "Sum the 4 words at RAM 0x100..0x10C into x1.",
      "Load base 256 into x3, load 4 words with offsets 0, 4, 8, 12, and add them into x1.",
      "",
      SK(SK_LOAD_STORE) | SK(SK_LOOP_COUNTER),
      CH5_OPS, 16, 0, 1, 4, {0}, {1}, {{1, 2, 3}, {10, -5, 4}, {0, 0, 0}, {100, 200, -50}}, 8, 16, 0, 0, {{0, {0}}},
      .chapter = 6 },
    { "Reverse array",
      "Reversing an array in place swaps slot 0 with slot 3, and slot 1 with slot 2, without needing a second array.",
      "Reverse the 4 words at RAM 0x100..0x10C in place.",
      "Load 0x100 and 0x10C into x1 and x2, store them swapped, then do the same for 0x104 and 0x108.",
      "",
      SK(SK_LOAD_STORE) | SK(SK_TEMP_REGISTER),
      CH5_OPS, 16, 0, 0, 3, {0}, {0}, {{1, 2, 3}, {10, 20, 30}, {-1, 0, 5}}, 9, 25, 0, 0, {{0, {0}}},
      .chapter = 6 },
    { "Double twice",
      "call jumps to a function and saves the return address in ra (x1). ret jumps back to ra. Use the stack (sp = x2) if a function calls another.",
      "Write a function that doubles a0 (x10), and call it twice so a0 = 4 * a0.",
      "call L3; call L3; j end; L3: add x10, x10, x10; ret.",
      "",
      SK(SK_STACK_FRAME) | SK(SK_BRANCH_TARGET),
      CH5_OPS, 16, 1, 1, 4, {10}, {10}, {{3}, {7}, {-5}, {0}}, 5, 14, 0, 0, {{0, {0}}},
      .chapter = 6 },
    { "Factorial",
      "A recursive function calls itself, so it must save ra (x1) and its argument on the stack (sp = x2) before each call, and restore them before ret.",
      "Compute factorial(a0) in a0 (x10) for small a0 (0..5).",
      "Check base case a0 <= 1 -> return 1. Or loop with stack frame saving ra. Bonus: use <= 32 stack bytes.",
      "Bonus: use at most 32 bytes of stack.",
      SK(SK_STACK_FRAME) | SK(SK_LOOP_COUNTER),
      CH5_OPS, 16, 1, 1, 4, {10}, {10}, {{0}, {1}, {4}, {5}}, 10, 50, 1u, 0, {{0, {0}}},
      .chapter = 6 },

    /* ===== Chapter 6: SIMD vector unit (indices 46..51) ===== */
    { "Vector add",
      "SIMD (Single Instruction, Multiple Data) runs one instruction across 4 16-bit lanes at once in v0..v3 — just like ESP32-P4 PIE, Arm NEON, RVV, and WASM SIMD128.",
      "Add the two 4-sample blocks at 0x100 and 0x108, storing the result at 0x110.",
      "vld v0, x0, 256; vld v1, x0, 264; vadd v2, v0, v1; vst v2, x0, 272.",
      "",
      SK(SK_SIMD_LANES) | SK(SK_LOAD_STORE),
      CH6_OPS, 16, 0, 0, 3, {0}, {0}, {{10, 20, 30}, {-5, 100, 50}, {1, 2, 3}}, 4, 10, 0, 0, {{0, {0}}},
      .chapter = 7 },
    { "Audio mix",
      "Normal addition wraps on overflow (a loud pop in audio!). Saturating add (vqadd) clips smoothly at +32767 and -32768.",
      "Mix two 4-sample audio buffers at 0x100 and 0x108 with saturating add into 0x110.",
      "Use vld, vld, vqadd v2, v0, v1, vst.",
      "",
      SK(SK_SATURATION) | SK(SK_SIMD_LANES),
      CH6_OPS, 16, 0, 0, 3, {0}, {0}, {{20000, 20000, -25000}, {1000, 2000, 3000}, {32000, -32000, 500}}, 4, 10, 0, 0, {{0, {0}}},
      .chapter = 7 },
    { "Branchless clamp",
      "Vector lanes cannot branch individually. Instead, vmask builds a per-lane mask and vsel picks values without a single branch.",
      "Clamp the 4 samples at 0x100 so no lane exceeds the limit in 0x108; store at 0x110.",
      "vld v0 (samples), vld v1 (limit); vmask v2, v0, v1; vsel v2, v1, v0; vst v2, x0, 272.",
      "",
      SK(SK_SIMD_LANES) | SK(SK_BIT_MASK),
      CH6_OPS, 16, 0, 0, 3, {0}, {0}, {{50, 120, 80}, {10, 20, 30}, {200, -5, 100}}, 5, 11, 0, 0, {{0, {0}}},
      .chapter = 7 },
    { "Horizontal sum",
      "A horizontal reduction collapses all 4 vector lanes into one scalar register. Adding vectors first keeps the reduction to one vhsum.",
      "Sum all 8 16-bit samples at 0x100..0x10F into x1.",
      "vld v0, x0, 256; vld v1, x0, 264; vadd v0, v0, v1; vhsum x1, v0.",
      "",
      SK(SK_SIMD_REDUCE) | SK(SK_SIMD_LANES),
      CH6_OPS, 16, 0, 1, 3, {0}, {1}, {{1, 2, 3}, {10, -5, 20}, {100, 50, -25}}, 4, 8, 0, 0, {{0, {0}}},
      .chapter = 7 },
    { "Stereo de-interleave",
      "Audio often arrives interleaved (L0, R0, L1, R1 — AoS). Splitting into separate L and R arrays (SoA) lets SIMD process each channel cleanly.",
      "De-interleave 8 stereo samples at 0x100..0x10F into L (0x110) and R (0x118).",
      "vld v0, x0, 256; vld v1, x0, 264; vdeint v2, v0, v1; vst v2, x0, 272; vst v3, x0, 280.",
      "",
      SK(SK_SIMD_LANES) | SK(SK_LOAD_STORE),
      CH6_OPS, 16, 0, 0, 3, {0}, {0}, {{1, 2, 3}, {10, 20, 30}, {-5, 5, 15}}, 5, 13, 0, 0, {{0, {0}}},
      .chapter = 7 },
    { "4-tap FIR",
      "A 4-tap FIR filter multiplies 4 audio samples by 4 filter weights and sums the products. vmac does all 4 multiply-accumulates in 1 cycle!",
      "Compute the 4-tap FIR dot product of samples (0x100) and taps (0x108) into x1.",
      "li x1, 0; vld v0, x0, 256; vld v1, x0, 264; vmac x1, v0, v1.",
      "Bonus: complete in at most 8 cycles.",
      SK(SK_SIMD_REDUCE) | SK(SK_DSP_PIPELINE),
      CH6_OPS, 16, 0, 1, 3, {0}, {1}, {{1, 2, 3}, {10, 20, 30}, {-2, 4, -6}}, 4, 8, 1u, 0, {{0, {0}}},
      .chapter = 7 },

    /* ===== Chapter 7: Cache (indices 52..56) ===== */
    { "Manual cache",
      "A cache is a tiny fast desk next to the CPU (1 cycle on hit, 50 cycles on RAM miss). Choose which of 2 slots holds each incoming address.",
      "Place lines for the 6-access trace (0, 4, 0, 4, 8, 4) to get at least 3 hits.",
      "Put address 0 in slot 0 and address 4 in slot 1. When 8 arrives, evict slot 0 so 4 stays cached!",
      "",
      SK(SK_CACHE_LOCALITY),
      CH6_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 153, 0, 0, {{0, {0}}},
      .chapter = 8, .kind = PK_CACHE },
    { "Conflict thrash",
      "In a direct-mapped cache, two addresses that map to the same slot kick each other out on every access (thrashing).",
      "Eliminate the conflict misses on trace 0, 16, 0, 16... by choosing set associativity.",
      "Switch from 1-way (direct-mapped) to 2-way set-associative.",
      "",
      SK(SK_CACHE_POLICY) | SK(SK_CACHE_LOCALITY),
      CH6_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 106, 0, 0, {{0, {0}}},
      .chapter = 8, .kind = PK_CACHE },
    { "Loop replacement",
      "When a set is full, the replacement policy chooses which line to evict. LRU keeps recently used lines; FIFO evicts the oldest loaded.",
      "Configure the cache policy so the looping trace finishes in at most 255 cycles.",
      "Pick 4-way (or 3-line fully associative) with LRU replacement.",
      "",
      SK(SK_CACHE_POLICY),
      CH6_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 255, 0, 0, {{0, {0}}},
      .chapter = 8, .kind = PK_CACHE },
    { "Write policy",
      "Write-through sends every store straight to slow RAM. Write-back marks the cache line dirty and writes RAM only once on eviction.",
      "Cut the cycle count of repeated writes to addresses 0 and 4 below 220 cycles.",
      "Switch write policy from write-through to write-back.",
      "",
      SK(SK_CACHE_POLICY),
      CH6_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 210, 0, 0, {{0, {0}}},
      .chapter = 8, .kind = PK_CACHE },
    { "Matrix transpose",
      "Walking memory in row-major order reads neighbours sitting in the same cache line (spatial locality). Column-major jumps across lines.",
      "Use 16-byte lines and row-major order to finish the 16-access matrix sweep in <= 220 cycles.",
      "Set line size to 16 bytes and switch order to Row-major. Bonus: turn on next-line prefetch!",
      "Bonus: enable next-line prefetch for <= 120 cycles.",
      SK(SK_CACHE_LAYOUT) | SK(SK_CACHE_LOCALITY),
      CH6_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 212, 1u, 0, {{0, {0}}},
      .chapter = 8, .kind = PK_CACHE },

    /* ===== Chapter 8: Interrupts & peripherals (indices 57..61) ===== */
    { "LED on",
      "Peripherals live at special memory addresses (MMIO). Writing to GPIO_OUT (address 0x400 = 1024) lights up the LEDs on the board.",
      "Turn on LED 2 (bit 2, value 4) by writing to GPIO_OUT (0x400).",
      "li x1, 4; sw x1, x0, 1024.",
      "",
      SK(SK_MMIO) | SK(SK_LOAD_STORE),
      CH8_OPS, 16, 0, 0, 1, {0}, {0}, {{0}}, 2, 4, 0, 0, {{0, {0}}},
      .chapter = 9 },
    { "Button mirror",
      "Reading GPIO_IN (0x404 = 1028) samples the board's button. Polling reads it and copies the state to GPIO_OUT (0x400 = 1024).",
      "Read GPIO_IN (1028) and mirror bit 0 onto GPIO_OUT (1024).",
      "lw x1, x0, 1028; andi x1, x1, 1; sw x1, x0, 1024.",
      "",
      SK(SK_MMIO) | SK(SK_BIT_MASK),
      CH8_OPS, 16, 0, 0, 3, {0}, {0}, {{0}, {1}, {3}}, 3, 7, 0, 0, {{0, {0}}},
      .chapter = 9 },
    { "UART echo",
      "A UART sends and receives serial bytes. Check UART_STAT (1048): while bit 0 is 1, read UART_RX (1044) and write it to UART_TX (1040).",
      "Echo every waiting byte from UART_RX to UART_TX.",
      "Loop: lw x1, x0, 1048; beq x1, x0, end; lw x2, x0, 1044; sw x2, x0, 1040; j loop.",
      "",
      SK(SK_MMIO) | SK(SK_LOOP_COUNTER),
      CH8_OPS, 16, 0, 0, 3, {0}, {0}, {{1}, {2}, {3}}, 5, 45, 0, 0, {{0, {0}}},
      .chapter = 9 },
    { "Timer ISR",
      "Instead of polling, an interrupt pauses main code, jumps to mtvec, runs your handler, and mret resumes where it left off. Save any register you touch!",
      "Configure a timer interrupt that sets LED 0 (GPIO_OUT = 1) while keeping x1 = 42 intact.",
      "Set mtvec to the ISR byte address, enable mie (128) & mstatus (8), set TIMG_CMP (1036) = 10, wait, and in ISR set GPIO_OUT, clear TIMG_CLR (1056), mret.",
      "",
      SK(SK_ISR_CONTEXT) | SK(SK_MMIO),
      CH8_OPS, 16, 0, 1, 1, {0}, {1}, {{0}}, 14, 40, 0, 0, {{0, {0}}},
      .chapter = 9 },
    { "Shared counter",
      "When both main code and an ISR increment a shared counter at RAM 0x100, the ISR must save/restore its scratch register so main's work isn't corrupted.",
      "Increment RAM[0x100] once in main and once in the timer ISR so RAM[0x100] == 2.",
      "Enable timer IRQ (cmp=12). Main loads, adds 1, stores to 0x100, waits for IRQ. ISR uses x5 (or saves/restores) to add 1 to 0x100, clears timer, mret.",
      "Bonus: low interrupt latency (total <= 50 cycles).",
      SK(SK_SHARED_STATE) | SK(SK_ISR_CONTEXT),
      CH8_OPS, 16, 0, 0, 1, {0}, {0}, {{0}}, 18, 55, 1u, 0, {{0, {0}}},
      .chapter = 9 },

    /* ===== Chapter 9: Final repair — ESP32-P4-like memory map (indices 62..66) ===== */
    { "Timer blink",
      "The computer is almost whole! This simplified ESP32-P4 HP-core map puts GPIO at 0x400 (mirrors GPIO_OUT_REG 0x60004000), Timer at 0x408, UART at 0x410, and DAC FIFO at 0x41C.",
      "Wait until TIMG_CNT (1032) reaches at least 8, then turn on LED 0 (GPIO_OUT = 1).",
      "Loop: lw x1, x0, 1032; li x2, 8; blt x1, x2, loop; li x3, 1; sw x3, x0, 1024.",
      "",
      SK(SK_MEMORY_MAP) | SK(SK_MMIO),
      CH8_OPS, 16, 0, 0, 1, {0}, {0}, {{0}}, 5, 25, 0, 0, {{0, {0}}},
      .chapter = 10 },
    { "Debounce button",
      "Real buttons bounce between 0 and 1 before settling. Only accept a press when 3 consecutive reads of GPIO_IN (1028) are 1.",
      "Read GPIO_IN until 3 reads in a row are 1 (or stop after 6 reads); set GPIO_OUT = 1 only if debounced.",
      "Track consecutive 1s in x2. On 0, reset x2 = 0. On 1, addi x2, x2, 1; when x2 == 3, write 1 to GPIO_OUT.",
      "",
      SK(SK_MEMORY_MAP) | SK(SK_LOOP_COUNTER),
      CH8_OPS, 16, 0, 0, 3, {0}, {0}, {{0}, {1}, {2}}, 10, 65, 0, 0, {{0, {0}}},
      .chapter = 10 },
    { "UART command",
      "Tiny serial parsers power real firmware. Read one command byte from UART_RX (1044): if it equals 'L' (76), turn on LED 0 and reply 'K' (75) to UART_TX (1040).",
      "Parse UART_RX: on 'L' (76), set GPIO_OUT = 1 and echo 'K' (75); otherwise leave GPIO_OUT = 0.",
      "lw x1, x0, 1044; li x2, 76; bne x1, x2, end; li x3, 1; sw x3, x0, 1024; li x3, 75; sw x3, x0, 1040.",
      "",
      SK(SK_MEMORY_MAP) | SK(SK_BRANCH_COND),
      CH8_OPS, 16, 0, 0, 3, {0}, {0}, {{76}, {65}, {0}}, 7, 16, 0, 0, {{0, {0}}},
      .chapter = 10 },
    { "Square wave",
      "An I2S/DAC FIFO plays audio by consuming signed 16-bit samples written to DAC_FIFO (1052). Alternating +1000 and -1000 creates a clean square wave.",
      "Push 4 samples (+1000, -1000, +1000, -1000) into DAC_FIFO (1052).",
      "li x1, 1000; li x2, -1000; sw x1, x0, 1052; sw x2, x0, 1052; repeat once.",
      "",
      SK(SK_DSP_PIPELINE) | SK(SK_MEMORY_MAP),
      CH8_OPS, 16, 0, 0, 1, {0}, {0}, {{0}}, 6, 16, 0, 0, {{0, {0}}},
      .chapter = 10 },
    { "DSP audio mixer",
      "Final repair! Combine SIMD vector mixing with the DAC FIFO: mix two 4-sample audio streams with saturating add and stream all 4 mixed samples to DAC_FIFO (1052).",
      "Mix 0x100 and 0x108 with vqadd, then push all 4 16-bit samples to DAC_FIFO (1052).",
      "vld v0, x0, 256; vld v1, x0, 264; vqadd v2, v0, v1; vst v2, x0, 272; then lh each of the 4 halfwords and sw to 1052.",
      "Bonus: complete in at most 42 cycles.",
      SK(SK_DSP_PIPELINE) | SK(SK_SATURATION) | SK(SK_MEMORY_MAP),
      CH8_OPS, 16, 0, 0, 3, {0}, {0}, {{1000, 2000, 3000}, {25000, 20000, -30000}, {-500, 500, 0}}, 12, 42, 1u, 0, {{0, {0}}},
      .chapter = 10 },

    /* ===== Chapter 1: Logic Gates (indices 67..85, 19-step progressive ladder) ===== */
    /* Stage 1 · Single Gate (67..72): 1 gate of one type (AND, OR, XOR, NOT, NAND, NOR) */
    { "AND Gate",
      "An AND gate outputs 1 only when BOTH inputs A and B are 1. In RISC-V assembly this is the and / andi instruction.",
      "Wire 1 AND gate so Out = 1 only when BOTH A and B are 1.",
      "Click + AND to add w3 (already wired to A and B), then connect Out to w3.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "OR Gate",
      "An OR gate outputs 1 when EITHER input A or B (or both) is 1. In RISC-V assembly this is the or / ori instruction.",
      "Wire 1 OR gate so Out = 1 when A or B (or both) is 1.",
      "Click + OR to add w3 (wired to A and B), then connect Out to w3.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "XOR Gate",
      "An XOR (exclusive OR) gate outputs 1 only when A and B are DIFFERENT. In RISC-V assembly this is xor / xori.",
      "Wire 1 XOR gate so Out = 1 only when A and B are different.",
      "Click + XOR to add w3 (wired to A and B), then connect Out to w3.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "NOT Gate",
      "A NOT gate (inverter) flips 0 to 1 and 1 to 0. Essential in assembly: RISC-V's not pseudo-instruction is xori rd, rs, -1.",
      "Wire 1 NOT gate so Out is the opposite of A (~A).",
      "Click + NOT to add w3 (wired to A), then connect Out to w3.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "NAND Gate",
      "NAND (NOT-AND) outputs 0 only when BOTH inputs are 1. Real CMOS silicon is built primarily from NAND gates (4 transistors vs 6 for AND).",
      "Wire 1 NAND gate so Out = 0 only when BOTH A and B are 1.",
      "Click + NAND to add w3 (wired to A and B), then connect Out to w3.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "NOR Gate",
      "NOR (NOT-OR) outputs 1 only when BOTH inputs are 0 — a hardware zero-detector!",
      "Wire 1 NOR gate so Out = 1 only when A and B are BOTH 0.",
      "Click + NOR to add w3 (wired to A and B), then connect Out to w3.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    /* Stage 2 · Solo Gate Chains (73..75): 2 gates of the SAME type */
    { "3-Way AND Chain",
      "You can feed one gate's output wire into the next gate! Chain two AND gates to check all three inputs at once.",
      "Chain 2 AND gates so Out = 1 only when ALL THREE inputs (A, B, Cin) are 1.",
      "Add AND(A, B) -> w3. Add a 2nd AND -> w4, drag w3 into its top pin and Cin into its bottom pin. Wire w4 to Out.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "3-Way OR Chain",
      "Chaining works the same way with OR gates: first check A OR B, then OR that wire with Cin.",
      "Chain 2 OR gates so Out = 1 when ANY of A, B, or Cin is 1.",
      "Add OR(A, B) -> w3. Add a 2nd OR -> w4 wired to w3 and Cin. Connect Out to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "3-Way XOR Chain",
      "Chaining two XOR gates counts odd parity — and gives the 1-bit sum of three bits A + B + Cin!",
      "Chain 2 XOR gates so Sum = 1 when an ODD number of inputs (1 or 3) are 1.",
      "Add XOR(A, B) -> w3. Add a 2nd XOR -> w4 wired to w3 and Cin. Connect Sum to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    /* Stage 3 · Mixed Gates — 2 Types (76..83): 2-3 gates, 2 gate types */
    { "Bit Clear (BIC)",
      "In assembly, clearing a bit with a mask is A AND (NOT B) — known as BIC on ARM64 and ANDN on RISC-V Zbb. Whenever mask B is 1, bit A is forced to 0.",
      "Chain NOT + AND: Out = 1 only when A is 1 AND B is 0 (A · ~B).",
      "w3 = NOT(B). Then w4 = AND(A, w3). Connect Out to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Equal Check",
      "How does a CPU check if two bits are equal (beq)? XOR finds differences, so NOT(A XOR B) outputs 1 whenever A and B match!",
      "Chain XOR into NOT: Out = 1 when A and B are the SAME (~(A ⊕ B)).",
      "w3 = XOR(A, B). Then w4 = NOT(w3). Connect Out to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Zero Flag (Z)",
      "A CPU's Zero flag lights up only when EVERY bit of a result is 0. Combine OR and NOR to detect all-zeros across 3 bits!",
      "Chain OR into NOR: Out = 1 only when A, B, and Cin are ALL 0 (~(A + B + Cin)).",
      "w3 = OR(A, B). Then w4 = NOR(w3, Cin). Connect Out to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Half Adder",
      "Now mix two different gate types side by side! Adding A + B gives Sum (XOR) and Carry (AND).",
      "Wire 1 XOR for Sum and 1 AND for Cout (2 gates, 2 outputs).",
      "Add XOR(A, B) -> w3 and AND(A, B) -> w4. Wire Sum = w3 and Cout = w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Enable Switch",
      "Use OR to check if B or Cin is on, then feed that wire into AND with A as a master enable switch.",
      "Chain OR into AND: Out = 1 when A is 1 AND at least one of B or Cin is 1.",
      "w3 = OR(B, Cin). Then w4 = AND(A, w3). Connect Out to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Override Switch",
      "Now flip the order: feed AND into OR. Either A and B are both on, OR Cin forces the output to 1.",
      "Chain AND into OR: Out = 1 when (A and B are both 1) OR Cin is 1.",
      "w3 = AND(A, B). Then w4 = OR(w3, Cin). Connect Out to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Carry Helper",
      "Chain XOR into AND! This 2-gate block checks if A and B differ AND Cin is 1 — it is the second half of a Carry Out circuit.",
      "Chain XOR into AND: Out = 1 when Cin is 1 AND (A and B are different).",
      "w3 = XOR(A, B). Then w4 = AND(w3, Cin). Connect Out to w4.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 2, 2, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Dual Pair OR",
      "Practice combining two separate AND checks with an OR gate at the end (3 gates, 2 types).",
      "Wire 2 AND gates into 1 OR gate: Out = 1 when (A & B are 1) OR (B & Cin are 1).",
      "w3 = AND(A, B), w4 = AND(B, Cin), w5 = OR(w3, w4). Connect Out to w5.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 3, 3, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    /* Stage 4 · Mixed Gates — 3 Types (84..85): 4-5 gates combining everything */
    { "Carry Out",
      "Put AND(A,B) and Carry Helper together using the Dual Pair OR pattern! Carry Out is 1 when at least 2 inputs are 1.",
      "Combine A·B and Cin·(A⊕B) with an OR gate so Cout = 1 whenever 2+ inputs are 1.",
      "w3 = AND(A, B), w4 = XOR(A, B), w5 = AND(w4, Cin), w6 = OR(w3, w5). Connect Cout to w6.",
      "",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 4, 4, 0, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
    { "Full Adder Lab",
      "Final gate build! Reuse w3 = A XOR B for BOTH Sum (XOR with Cin) and Carry (AND with Cin) to build a complete 1-bit Full Adder in 5 gates.",
      "Wire XOR, AND, and OR gates so both Sum and Cout match all 8 rows.",
      "w3 = XOR(A,B), w4 = XOR(w3,Cin) [Sum], w5 = AND(A,B), w6 = AND(w3,Cin), w7 = OR(w5,w6) [Cout].",
      "Bonus: build it using at most 5 gates.",
      SK(SK_LOGIC_GATES),
      CH4_OPS, 8, 0, 0, 1, {0}, {0}, {{0}}, 5, 5, 1u, 0, {{0, {0}}},
      .chapter = 1, .kind = PK_GATES },
};
#undef SK
#define NPUZ ((u32)(sizeof k_puzzles / sizeof k_puzzles[0]))

/* Chapter 3 prompt words for PK_DECODE and PK_ILLEGAL */
static const u32 k_ch3_decode_words[3] = { 0x00500093u, 0x002081b3u, 0x402081b3u }; /* addi, add, sub */
static const u32 k_ch3_decode_ans[3]   = { 1u, 2u, 3u }; /* 1=addi, 2=add, 3=sub */
static const u32 k_ch3_illegal_words[4]= { 0x00500093u, 0x002081b3u, 0x00000000u, 0x402081b3u };
static const u32 k_ch3_illegal_ans     = 2u;

/* Everything the code-running area shows for the CURRENT puzzle only. */
typedef struct {
    u32  set;
    u32  status;
    u32  nlines;
    Line line[MAX_LINES];
    u32  word[MAX_LINES];
    Cpu  cpu;
    u32  last_result, last_cycles;
    char msg[160];
    u32  hint_level, fail_set;
    i32  guide[3];
    /* Interactive non-code puzzle state (Ch3 encode/decode, Ch4 gates, Ch7 cache) */
    u32  dec_word;
    u32  dec_choice[4];
    GateSim  gates;
    CacheSim cache;
} Run;

typedef struct {
    u32  isa;
    u32  puzzle;
    Run  run;
    u32  stars[MAX_PUZZLES];
    /* telemetry */
    u32   now_ms, log_n, log_muted;
    Event log[LOG_CAP];
    float mastery[SK_COUNT];
    /* look, audio, difficulty settings (#86), overworld */
    u32  theme;
    u32  details;
    u32  abi_names;
    struct {
        u32 tolerance; /* 120..400 (Hard=120, Normal=150, Relaxed=200, Easy=400) */
    } settings;
    SfxQ sfx;
    Overworld world;
    /* bonus mini games (#10-#15) */
    MiniBits  mb;
    MiniGrid  grid;
    MiniBub   bub;
    MiniOdo   odo;
    MiniShift shift;
    MiniFde   fde;
    MiniShelf shelf;
    MiniMc    mc;
    Lockin    lockin;
} Machine;

static Machine g_machine;
static char g_text[512];
static char g_json[20480];

static const char *const k_skill_names[SK_COUNT] = {
    "reg_write", "immediate", "add", "operand_order", "x0_zero", "add_as_multiply", "temp_register", "move",
    "branch_condition", "loop_counter", "branch_target",
    "field_layout", "sign_extend", "lui_addi",
    "bit_mask", "shift_multiply", "twos_complement", "logic_gates",
    "load_store", "alignment", "stack_frame",
    "simd_lanes", "saturation", "simd_reduce",
    "cache_locality", "cache_policy", "cache_layout",
    "mmio", "isr_context", "shared_state",
    "memory_map", "dsp_pipeline"
};
static const char *const k_ev_names[EV_COUNT] = {
    "none", "puzzle_open", "edit_add", "edit_change", "edit_delete", "step", "run", "reset",
    "check_pass", "check_fail", "hint_used", "star_earned", "intro_skipped", "demo_done"
};

#define BKT_INIT  0.20f
#define BKT_LEARN 0.15f
#define BKT_SLIP  0.10f
#define BKT_GUESS 0.20f

static const Puzzle *cur(void) { return &k_puzzles[g_machine.puzzle]; }
static const IsaOp *op_info(u32 op) { return isa_op(g_machine.isa, op); }
static Buf tbuf(void) { return buf_init(g_text, sizeof g_text); }
static u32 tstr(const char *s) { Buf b = tbuf(); buf_s(&b, s ? s : ""); return b.n; }

uintptr_t text_ptr(void) { return (uintptr_t)g_text; }
const char *text_str(void) { return g_text; }

static void ram_w32(Cpu *c, u32 addr, u32 v) {
    if (addr + 4u > CPU_RAM_SIZE) return;
    c->ram[addr] = (u8)(v & 0xffu); c->ram[addr + 1] = (u8)((v >> 8) & 0xffu);
    c->ram[addr + 2] = (u8)((v >> 16) & 0xffu); c->ram[addr + 3] = (u8)((v >> 24) & 0xffu);
}
static u32 ram_r32(const Cpu *c, u32 addr) {
    if (addr + 4u > CPU_RAM_SIZE) return 0;
    return (u32)c->ram[addr] | ((u32)c->ram[addr + 1] << 8) | ((u32)c->ram[addr + 2] << 16) | ((u32)c->ram[addr + 3] << 24);
}
static void ram_w16(Cpu *c, u32 addr, i16 v) {
    if (addr + 2u > CPU_RAM_SIZE) return;
    u16 u = (u16)v;
    c->ram[addr] = (u8)(u & 0xffu); c->ram[addr + 1] = (u8)(u >> 8);
}
static i16 ram_r16(const Cpu *c, u32 addr) {
    if (addr + 2u > CPU_RAM_SIZE) return 0;
    return (i16)((u16)c->ram[addr] | ((u16)c->ram[addr + 1] << 8));
}

void init(void) {
    Machine z = {0};
    g_machine = z;
    g_machine.isa = ISA_RV32;
    g_machine.settings.tolerance = 150u;
    for (u32 s = 0; s < SK_COUNT; ++s) g_machine.mastery[s] = BKT_INIT;
    g_machine.world.unlocked_mask = 1u;
    puzzle_select(0);
}

u32 settings_tolerance_get(void) {
    u32 t = g_machine.settings.tolerance;
    if (t < 120u || t > 400u) t = 150u;
    return t;
}

u32 settings_tolerance_set(u32 tol) {
    if (tol < 120u) tol = 120u;
    if (tol > 400u) tol = 400u;
    g_machine.settings.tolerance = tol;
    return tol;
}

/* ---------- ISA / palette ---------- */
u32 isa_len(void) { return tstr(isa_name(g_machine.isa)); }
u32 insn_bytes(void) { return isa_insn_bytes(g_machine.isa); }
u32 pal_count(void) { return isa_op_count(g_machine.isa); }
u32 pal_name(u32 i) { return tstr(op_info(i)->name); }
u32 pal_form(u32 i) { return tstr(op_info(i)->form); }
u32 pal_note(u32 i) { return tstr(op_info(i)->note); }
u32 pal_nargs(u32 i) { return op_info(i)->nargs; }
u32 pal_kind(u32 i, u32 k) { return k < MAX_ARGS ? op_info(i)->kind[k] : OPK_NONE; }
u32 pal_class(u32 i) { return op_info(i)->cls; }
u32 pal_allowed(u32 i) { return i < pal_count() && (op_info(i)->cls & cur()->allow) != 0; }
i32 pal_imm_min(u32 i) { return op_info(i)->imm_min; }
i32 pal_imm_max(u32 i) { return op_info(i)->imm_max; }
u32 csr_name(u32 idx) { return tstr(isa_csr_name(g_machine.isa, idx)); }

/* ---------- puzzles ---------- */
u32 puzzle_count(void) { return NPUZ; }
u32 puzzle_index(void) { return g_machine.puzzle; }
static void run_reset(void) {
    Run fresh = {0};
    g_machine.run = fresh;
    gate_reset(&g_machine.run.gates);
    cache_reset(&g_machine.run.cache);
    if (g_machine.puzzle == 54u) g_machine.run.cache.ways = 4u;
    prog_load_start();
}
void puzzle_select(u32 i) {
    g_machine.puzzle = i < NPUZ ? i : 0;
    run_reset();
    log_event(EV_PUZZLE_OPEN, (i32)g_machine.puzzle, 0);
}
u32 puzzle_title(u32 i) { return tstr(k_puzzles[i < NPUZ ? i : 0].title); }
u32 puzzle_chapter(u32 i) { return k_puzzles[i < NPUZ ? i : 0].chapter; }
u32 puzzle_kind(u32 i) { return k_puzzles[i < NPUZ ? i : 0].kind; }
u32 puzzle_lesson(u32 i) { return k_puzzles[i < NPUZ ? i : 0].lesson; }
u32 puzzle_round(u32 i) { return k_puzzles[i < NPUZ ? i : 0].round; }
u32 puzzle_line(void) { return tstr(cur()->line); }
u32 puzzle_nsol(void) { return cur()->nsol; }
u32 puzzle_intro(void) { return tstr(cur()->intro); }
u32 puzzle_goal(void) { return tstr(cur()->goal); }
u32 puzzle_hint(void) { return tstr(cur()->hint); }
u32 puzzle_bonus(void) { return tstr(cur()->bonus); }
u32 puzzle_nsets(void) { return cur()->nsets; }
u32 puzzle_par_lines(void) { return cur()->par_lines; }
u32 puzzle_par_cycles(void) { return cur()->par_cycles; }
u32 stars_get(u32 i) { return i < MAX_PUZZLES ? g_machine.stars[i] : 0; }
void stars_set(u32 i, u32 m) { if (i < MAX_PUZZLES) g_machine.stars[i] = m & 15u; }

static i32 clampi(i32 v, i32 lo, i32 hi) { return v < lo ? lo : v > hi ? hi : v; }
static void encode_all(void);
static i32 clamp_arg(u32 op, u32 k, i32 v);
static void line_defaults(Line *l, u32 op);

static u32 tpl_line(const Tpl *t, Line *l) {
    for (u32 op = 0; op < pal_count(); ++op) {
        if (op_info(op)->cls != t->cls) continue;
        line_defaults(l, op);
        for (u32 k = 0; k < MAX_ARGS; ++k) l->arg[k] = clamp_arg(op, k, t->arg[k]);
        return 1;
    }
    return 0;
}

static void expect_from_sol(const Puzzle *p, const i32 *in, u32 *out) {
    Cpu c; Line l;
    Cpu z = {0}; c = z;
    for (u32 k = 0; k < p->nin; ++k) c.x[p->in_reg[k]] = (u32)in[k];
    for (u32 s = 0; s < p->nsol; ++s)
        if (tpl_line(&p->sol[s], &l)) isa_execute(g_machine.isa, &c, isa_encode_at(g_machine.isa, &l, s));
    for (u32 k = 0; k < p->nout; ++k) out[k] = c.x[p->out_reg[k]];
}

static u32 fact_u(u32 n) { u32 r = 1u; for (u32 i = 2u; i <= n; ++i) r *= i; return r; }

/* Expected scalar register outputs for a given input set. */
static void puzzle_expect(u32 p, const i32 *in, u32 *out) {
    if (k_puzzles[p].chapter == 0) { expect_from_sol(&k_puzzles[p], in, out); return; }
    switch (p) {
    case 0: out[0] = 5u; break;
    case 1: out[0] = (u32)in[0] + (u32)in[1]; break;
    case 2: out[0] = 5u - (u32)in[0]; break;
    case 3: out[0] = (u32)in[0] * 4u; break;
    case 4: out[0] = (u32)in[1]; out[1] = (u32)in[0]; break;
    /* Ch 2 */
    case 26: out[0] = (u32)(in[0] >= in[1] ? in[0] : in[1]); break;
    case 27: out[0] = (u32)(in[0] > 0 ? in[0] : 0); break;
    case 28: { i32 n = in[0]; out[0] = (u32)(n > 0 ? (n * (n + 1)) / 2 : 0); break; }
    case 29: out[0] = (u32)(in[0] * in[1]); break;
    case 30: out[0] = (u32)(in[0] < 0 ? -in[0] : in[0]); break;
    /* Ch 3 */
    case 34: out[0] = 0xffffffffu; break;
    case 35: out[0] = 0x12345fffu; break;
    /* Ch 4 */
    case 36: out[0] = (u32)in[0] & ~0xfu; break;
    case 37: out[0] = (u32)(in[0] * 10); break;
    case 38: out[0] = in[0] < 0 ? 1u : 0u; break;
    case 39: out[0] = ((u32)in[0] < (u32)in[1]) ? 1u : 0u; break;
    /* Ch 5 */
    case 42: out[0] = (u32)(in[0] + in[1] + in[2] + (in[0] + 1)); break;
    case 44: out[0] = (u32)(in[0] * 4); break;
    case 45: out[0] = fact_u((u32)in[0]); break;
    /* Ch 6 */
    case 49: out[0] = (u32)((in[0] + in[1] + in[2] + 4) + (in[0] + 1 + in[1] + 2 + in[2] + 3 + 5)); break;
    case 51: out[0] = (u32)(in[0] * 1 + in[1] * 2 + in[2] * 3 + 4 * 4); break;
    /* Ch 8 */
    case 60: out[0] = 42u; break;
    default: break;
    }
}

/* ---------- program editing ---------- */
static void encode_all(void) {
    for (u32 i = 0; i < g_machine.run.nlines; ++i)
        g_machine.run.word[i] = isa_encode_at(g_machine.isa, &g_machine.run.line[i], i);
}

static i32 clamp_arg(u32 op, u32 k, i32 v) {
    const IsaOp *o = op_info(op);
    if (k >= o->nargs) return 0;
    if (o->kind[k] == OPK_REG)   return clampi(v, 0, (i32)cur()->nregs - 1);
    if (o->kind[k] == OPK_IMM)   return clampi(v, o->imm_min, o->imm_max);
    if (o->kind[k] == OPK_LABEL) return clampi(v, 0, MAX_LINES);
    if (o->kind[k] == OPK_VREG)  return clampi(v, 0, MAX_VREGS - 1);
    if (o->kind[k] == OPK_CSR)   return clampi(v, 0, 4);
    return 0;
}

static void line_defaults(Line *l, u32 op) {
    const IsaOp *o = op_info(op);
    l->op = op;
    for (u32 k = 0; k < MAX_ARGS; ++k) {
        i32 v = 0;
        if (k < o->nargs) {
            if (o->kind[k] == OPK_REG) v = k == 0 ? 1 : (i32)k;
            else if (o->kind[k] == OPK_VREG) v = (i32)k;
            else if (o->kind[k] == OPK_LABEL) v = 0;
        }
        l->arg[k] = clamp_arg(op, k, v);
    }
}

static void edited(void) { encode_all(); dbg_reset(g_machine.run.set); }

u32 prog_len(void) { return g_machine.run.nlines; }
u32 prog_max(void) { return MAX_LINES; }
u32 prog_op(u32 i) { return i < g_machine.run.nlines ? g_machine.run.line[i].op : 0; }
i32 prog_arg(u32 i, u32 k) { return (i < g_machine.run.nlines && k < MAX_ARGS) ? g_machine.run.line[i].arg[k] : 0; }

u32 prog_insert(u32 at, u32 op) {
    if (g_machine.run.nlines >= MAX_LINES || !pal_allowed(op)) return 0;
    if (at > g_machine.run.nlines) at = g_machine.run.nlines;
    for (u32 i = g_machine.run.nlines; i > at; --i) g_machine.run.line[i] = g_machine.run.line[i - 1];
    line_defaults(&g_machine.run.line[at], op);
    g_machine.run.nlines++;
    edited();
    sfx_push(&g_machine.sfx, SFX_TAP);
    log_event(EV_EDIT_ADD, (i32)at, (i32)op);
    return 1;
}

u32 prog_set_op(u32 i, u32 op) {
    if (i >= g_machine.run.nlines || !pal_allowed(op)) return 0;
    Line old = g_machine.run.line[i];
    const IsaOp *a = op_info(old.op), *b = op_info(op);
    Line *l = &g_machine.run.line[i];
    line_defaults(l, op);
    for (u32 k = 0; k < b->nargs && k < a->nargs; ++k)
        if (a->kind[k] == b->kind[k]) l->arg[k] = clamp_arg(op, k, old.arg[k]);
    edited();
    sfx_push(&g_machine.sfx, SFX_TAP);
    log_event(EV_EDIT_CHANGE, (i32)i, (i32)op);
    return 1;
}

u32 prog_set_arg(u32 i, u32 k, i32 v) {
    if (i >= g_machine.run.nlines || k >= op_info(g_machine.run.line[i].op)->nargs) return 0;
    g_machine.run.line[i].arg[k] = clamp_arg(g_machine.run.line[i].op, k, v);
    edited();
    sfx_push(&g_machine.sfx, SFX_TAP);
    log_event(EV_EDIT_CHANGE, (i32)i, -1 - (i32)k);
    return 1;
}

u32 prog_delete(u32 i) {
    if (i >= g_machine.run.nlines) return 0;
    for (u32 j = i; j + 1 < g_machine.run.nlines; ++j) g_machine.run.line[j] = g_machine.run.line[j + 1];
    g_machine.run.nlines--;
    edited();
    sfx_push(&g_machine.sfx, SFX_TAP);
    log_event(EV_EDIT_DELETE, (i32)i, 0);
    return 1;
}

u32 prog_move(u32 i, i32 dir) {
    u32 j = (u32)((i32)i + (dir < 0 ? -1 : 1));
    if (i >= g_machine.run.nlines || j >= g_machine.run.nlines) return 0;
    Line t = g_machine.run.line[i]; g_machine.run.line[i] = g_machine.run.line[j]; g_machine.run.line[j] = t;
    edited();
    log_event(EV_EDIT_CHANGE, (i32)i, dir < 0 ? -10 : -11);
    return 1;
}

void prog_clear(void) { g_machine.run.nlines = 0; edited(); }

void prog_load_start(void) {
    const Puzzle *p = cur();
    g_machine.run.nlines = 0;
    for (u32 s = 0; s < p->nstart; ++s) {
        Line *l = &g_machine.run.line[g_machine.run.nlines];
        if (!tpl_line(&p->start[s], l)) continue;
        g_machine.run.nlines++;
    }
    g_machine.run.set = 0;
    edited();
}

/* ---------- tap guide ---------- */
static u32 guide_set(u32 kind, i32 a, i32 b, i32 c) {
    g_machine.run.guide[0] = a; g_machine.run.guide[1] = b; g_machine.run.guide[2] = c;
    return kind;
}
u32 guide_next(void) {
    const Puzzle *p = cur();
    if (!p->nsol) return guide_set(GD_NONE, 0, 0, 0);
    for (u32 i = 0; i < p->nsol; ++i) {
        Line sl;
        if (!tpl_line(&p->sol[i], &sl)) continue;
        if (i >= g_machine.run.nlines) return guide_set(GD_ADD, (i32)i, (i32)sl.op, 0);
        const Line *l = &g_machine.run.line[i];
        if (l->op != sl.op) return guide_set(GD_OP, (i32)i, (i32)sl.op, 0);
        for (u32 k = 0; k < op_info(sl.op)->nargs; ++k)
            if (l->arg[k] != sl.arg[k]) return guide_set(GD_ARG, (i32)i, (i32)k, sl.arg[k]);
    }
    if (g_machine.run.nlines > p->nsol) return guide_set(GD_DELETE, (i32)p->nsol, 0, 0);
    return guide_set(GD_DONE, 0, 0, 0);
}
i32 guide_a(void) { return g_machine.run.guide[0]; }
i32 guide_b(void) { return g_machine.run.guide[1]; }
i32 guide_c(void) { return g_machine.run.guide[2]; }
u32 hint_use(void) {
    g_machine.run.hint_level++;
    log_event(EV_HINT_USED, (i32)g_machine.puzzle, (i32)g_machine.run.hint_level);
    return g_machine.run.hint_level;
}
u32 hint_level(void) { return g_machine.run.hint_level; }

static const char *reg_label(u32 r) {
    return g_machine.abi_names ? isa_reg_abi(g_machine.isa, r) : isa_reg_name(g_machine.isa, r);
}

u32 line_text(u32 i) {
    Buf b = tbuf();
    if (i >= g_machine.run.nlines) return 0;
    const Line *l = &g_machine.run.line[i];
    const IsaOp *o = op_info(l->op);
    buf_s(&b, o->name);
    for (u32 k = 0; k < o->nargs; ++k) {
        buf_s(&b, k ? ", " : " ");
        if (o->kind[k] == OPK_REG) buf_s(&b, reg_label((u32)l->arg[k]));
        else if (o->kind[k] == OPK_LABEL) { buf_c(&b, 'L'); buf_i(&b, l->arg[k]); }
        else if (o->kind[k] == OPK_VREG) { buf_c(&b, 'v'); buf_i(&b, l->arg[k] & 3); }
        else if (o->kind[k] == OPK_CSR) buf_s(&b, isa_csr_name(g_machine.isa, (u32)l->arg[k]));
        else buf_i(&b, l->arg[k]);
    }
    return b.n;
}
u32 line_real(u32 i) {
    Buf b = tbuf();
    if (i >= g_machine.run.nlines) return 0;
    isa_disasm(g_machine.isa, g_machine.run.word[i], &b);
    return b.n;
}
u32 line_word(u32 i) { return i < g_machine.run.nlines ? g_machine.run.word[i] : 0; }

/* ---------- debugger & per-puzzle RAM/MMIO setup ---------- */
static i16 sat16_m(i32 v) { return v > 32767 ? 32767 : v < -32768 ? -32768 : (i16)v; }

static void cpu_load(u32 set) {
    const Puzzle *p = cur();
    Cpu *c = &g_machine.run.cpu;
    Cpu z = {0}; *c = z;
    if (p->chapter >= 5) { c->x[2] = 0x3f0u; c->min_sp = 0x3f0u; } /* initial stack pointer */
    const i32 *in = (set < p->nsets) ? p->in[set] : p->in[0];
    for (u32 k = 0; k < p->nin; ++k) c->x[p->in_reg[k]] = (u32)in[k];

    u32 idx = g_machine.puzzle;
    /* Chapter 5 RAM inputs */
    if (idx == 41) { ram_w32(c, 0x100u, (u32)in[0]); }
    else if (idx == 42 || idx == 43) {
        ram_w32(c, 0x100u, (u32)in[0]); ram_w32(c, 0x104u, (u32)in[1]);
        ram_w32(c, 0x108u, (u32)in[2]); ram_w32(c, 0x10cu, (u32)(in[0] + 1));
    }
    /* Chapter 6 SIMD RAM inputs */
    else if (idx == 46 || idx == 47 || idx == 66) {
        i16 a[4] = { (i16)in[0], (i16)in[1], (i16)in[2], (i16)(in[0] / 2) };
        i16 b[4] = { (i16)in[1], (i16)in[0], (i16)in[2], (i16)1000 };
        for (u32 i = 0; i < 4u; ++i) { ram_w16(c, 0x100u + i * 2u, a[i]); ram_w16(c, 0x108u + i * 2u, b[i]); }
    } else if (idx == 48) { /* clamp: samples at 0x100, limit=100 at 0x108 */
        i16 a[4] = { (i16)in[0], (i16)in[1], (i16)in[2], 150 };
        for (u32 i = 0; i < 4u; ++i) { ram_w16(c, 0x100u + i * 2u, a[i]); ram_w16(c, 0x108u + i * 2u, 100); }
    } else if (idx == 49) { /* 8 samples */
        i16 a[4] = { (i16)in[0], (i16)in[1], (i16)in[2], 4 };
        i16 b[4] = { (i16)(in[0] + 1), (i16)(in[1] + 2), (i16)(in[2] + 3), 5 };
        for (u32 i = 0; i < 4u; ++i) { ram_w16(c, 0x100u + i * 2u, a[i]); ram_w16(c, 0x108u + i * 2u, b[i]); }
    } else if (idx == 50) { /* stereo L0,R0,L1,R1, L2,R2,L3,R3 */
        i16 a[4] = { (i16)in[0], (i16)(in[0] + 10), (i16)in[1], (i16)(in[1] + 10) };
        i16 b[4] = { (i16)in[2], (i16)(in[2] + 10), (i16)(in[2] + 1), (i16)(in[2] + 11) };
        for (u32 i = 0; i < 4u; ++i) { ram_w16(c, 0x100u + i * 2u, a[i]); ram_w16(c, 0x108u + i * 2u, b[i]); }
    } else if (idx == 51) { /* 4-tap FIR */
        i16 s[4] = { (i16)in[0], (i16)in[1], (i16)in[2], 4 };
        i16 t[4] = { 1, 2, 3, 4 };
        for (u32 i = 0; i < 4u; ++i) { ram_w16(c, 0x100u + i * 2u, s[i]); ram_w16(c, 0x108u + i * 2u, t[i]); }
    }
    /* Chapter 8 & 9 MMIO inputs */
    else if (idx == 58) { c->mmio.gpio_in = (u32)in[0]; }
    else if (idx == 59) {
        static const char *const k_u[3] = { "A", "HI", "OK!" };
        const char *str = k_u[set % 3u];
        u32 n = 0; while (str[n]) { c->mmio.uart_rx[n] = (u8)str[n]; n++; }
        c->mmio.uart_rx_n = n;
    } else if (idx == 60) { c->x[1] = 42u; }
    else if (idx == 63) { /* debounce button sequences */
        static const u8 k_b[3][6] = {
            { 1, 0, 1, 1, 1, 1 }, /* bounces then 3x 1 -> pressed (1) */
            { 1, 0, 1, 0, 1, 0 }, /* never 3 in a row -> not pressed (0) */
            { 0, 1, 1, 1, 0, 0 }  /* 3x 1 -> pressed (1) */
        };
        for (u32 i = 0; i < 6u; ++i) c->mmio.btn_seq[i] = k_b[set % 3u][i];
        c->mmio.btn_len = 6u;
    } else if (idx == 64) {
        if (in[0]) { c->mmio.uart_rx[0] = (u8)in[0]; c->mmio.uart_rx_n = 1u; }
    }
}

static u32 cpu_step(void) {
    Cpu *c = &g_machine.run.cpu;
    if (c->pc >= g_machine.run.nlines) return RUN_DONE;
    u32 rc = isa_execute(g_machine.isa, c, g_machine.run.word[c->pc]);
    if (rc != EXEC_OK) return RUN_ERROR;
    return c->pc >= g_machine.run.nlines ? RUN_DONE : RUN_READY;
}

u32 reg_count(void) { return cur()->nregs; }
u32 reg_name(u32 r) { return tstr(reg_label(r)); }
u32 reg_value(u32 r) { return r < MAX_REGS ? g_machine.run.cpu.x[r] : 0; }
u32 reg_role(u32 r) {
    const Puzzle *p = cur(); u32 role = 0;
    for (u32 k = 0; k < p->nin; ++k) role |= (u32)(p->in_reg[k] == r) * ROLE_IN;
    for (u32 k = 0; k < p->nout; ++k) role |= (u32)(p->out_reg[k] == r) * ROLE_OUT;
    return role;
}
u32 reg_want(u32 r) {
    const Puzzle *p = cur();
    u32 want[MAX_IO] = {0};
    i32 none[MAX_IO] = {0};
    puzzle_expect(g_machine.puzzle, g_machine.run.set < p->nsets ? p->in[g_machine.run.set] : none, want);
    for (u32 k = 0; k < p->nout; ++k) if (p->out_reg[k] == r) return want[k];
    return 0;
}
u32 reg_changed(void) { return g_machine.run.cpu.changed; }
u32 reg_discarded(void) { return g_machine.run.cpu.discarded; }
u32 abi_names_get(void) { return g_machine.abi_names; }
void abi_names_set(u32 on) { g_machine.abi_names = on ? 1u : 0u; }

void dbg_reset(u32 set) {
    g_machine.run.set = set < cur()->nsets ? set : 0;
    cpu_load(g_machine.run.set);
    g_machine.run.status = g_machine.run.nlines ? RUN_READY : RUN_DONE;
}
u32 dbg_step(void) {
    if (g_machine.run.status == RUN_READY) {
        u32 pc = g_machine.run.cpu.pc;
        g_machine.run.status = cpu_step();
        if (g_machine.run.cpu.discarded & 1u) sfx_push(&g_machine.sfx, SFX_DRAIN);
        else if (g_machine.run.cpu.changed) sfx_push(&g_machine.sfx, SFX_HOP);
        log_event(EV_STEP, (i32)pc, (i32)g_machine.run.status);
    }
    return g_machine.run.status;
}
u32 dbg_status(void) { return g_machine.run.status; }
u32 dbg_set(void) { return g_machine.run.set; }
u32 dbg_pc(void) { return g_machine.run.cpu.pc; }
u32 dbg_cycles(void) { return g_machine.run.cpu.cycles; }
u32 dbg_branched(void) { return g_machine.run.cpu.branched; }
u32 dbg_irq_fired(void) { return g_machine.run.cpu.irq_just_fired; }
u32 mem_byte(u32 addr) { return addr < CPU_RAM_SIZE ? g_machine.run.cpu.ram[addr] : 0; }
u32 mem_changed_addr(void) { return g_machine.run.cpu.mem_addr; }
u32 mem_changed_len(void) { return g_machine.run.cpu.mem_len; }
i32 vreg_lane(u32 vr, u32 lane) { return (vr < MAX_VREGS && lane < MAX_VLANE) ? g_machine.run.cpu.v[vr][lane] : 0; }
u32 vreg_changed(void) { return g_machine.run.cpu.vchanged; }
u32 mmio_gpio_out(void) { return g_machine.run.cpu.mmio.gpio_out; }
u32 mmio_gpio_in(void) { return g_machine.run.cpu.mmio.gpio_in; }
u32 mmio_timer_cnt(void) { return g_machine.run.cpu.mmio.timer_cnt; }
u32 mmio_uart_tx_len(void) { return g_machine.run.cpu.mmio.uart_tx_n; }
u32 mmio_uart_tx_byte(u32 i) { return i < g_machine.run.cpu.mmio.uart_tx_n ? g_machine.run.cpu.mmio.uart_tx[i] : 0; }
u32 mmio_dac_len(void) { return g_machine.run.cpu.mmio.dac_n; }
i32 mmio_dac_sample(u32 i) { return i < g_machine.run.cpu.mmio.dac_n ? g_machine.run.cpu.mmio.dac_fifo[i] : 0; }
u32 csr_val(u32 idx) {
    const Csr *cs = &g_machine.run.cpu.csr;
    switch (idx) {
    case 0: return cs->mtvec; case 1: return cs->mstatus; case 2: return cs->mie;
    case 3: return cs->mcause; case 4: return cs->mepc; default: return 0;
    }
}

/* ---------- Interactive puzzle controls (Ch3, Ch4, Ch7) ---------- */
void dec_set_word(u32 w) { g_machine.run.dec_word = w; sfx_push(&g_machine.sfx, SFX_TAP); }
u32  dec_get_word(void) { return g_machine.run.dec_word; }
void dec_set_choice(u32 idx, u32 val) { if (idx < 4u) { g_machine.run.dec_choice[idx] = val; sfx_push(&g_machine.sfx, SFX_TAP); } }
u32  dec_get_choice(u32 idx) { return idx < 4u ? g_machine.run.dec_choice[idx] : 0; }
u32  dec_prompt_word(u32 idx) {
    if (cur()->kind == PK_DECODE) return idx < 3u ? k_ch3_decode_words[idx] : 0;
    if (cur()->kind == PK_ILLEGAL) return idx < 4u ? k_ch3_illegal_words[idx] : 0;
    return 0x00500093u;
}

void gate_ui_reset(void) { gate_reset(&g_machine.run.gates); }
u32  gate_ui_add(u32 kind, u32 in1, u32 in2) { sfx_push(&g_machine.sfx, SFX_TAP); return gate_add(&g_machine.run.gates, kind, in1, in2); }
void gate_ui_set_out(u32 sum_w, u32 cout_w) { gate_set_out(&g_machine.run.gates, sum_w, cout_w); }
u32  gate_ui_count(void) { return g_machine.run.gates.ngates; }
u32  gate_ui_challenge(void) {
    u32 p = g_machine.puzzle;
    if (p >= 67u && p <= 85u) return p - 67u;
    return GATE_CHAL_FULL_ADDER;
}
u32  gate_ui_eval(void) { return gate_eval_challenge(&g_machine.run.gates, gate_ui_challenge()); }

void cache_ui_reset(void) { cache_reset(&g_machine.run.cache); }
void cache_ui_set(u32 ways, u32 line_bytes, u32 policy, u32 write_pol, u32 prefetch, u32 transpose_order) {
    CacheSim *c = &g_machine.run.cache;
    c->ways = ways; c->line_bytes = line_bytes; c->policy = policy;
    c->write_pol = write_pol; c->prefetch = prefetch; c->transpose_order = transpose_order;
    sfx_push(&g_machine.sfx, SFX_TAP);
}
void cache_ui_manual(u32 step, u32 slot) {
    if (step < 8u) {
        g_machine.run.cache.manual_slot[step] = slot;
        if (step + 1u > g_machine.run.cache.manual_len) g_machine.run.cache.manual_len = step + 1u;
        sfx_push(&g_machine.sfx, SFX_TAP);
    }
}
u32 cache_ui_run(void) {
    u32 trace_id = g_machine.puzzle >= 52u ? g_machine.puzzle - 52u : 0u;
    return cache_run_trace(&g_machine.run.cache, trace_id);
}
u32 cache_ui_stat(u32 which) {
    const CacheSim *c = &g_machine.run.cache;
    switch (which) {
    case 0: return c->hits; case 1: return c->misses; case 2: return c->evictions; case 3: return c->cycles; default: return 0;
    }
}

/* ---------- grading ---------- */
static u32 check_extra_state(u32 idx, u32 s, const Cpu *c, const i32 *in, Buf *m) {
    if (idx == 41) { /* Copy word: RAM[0x104] == in[0] */
        u32 got = ram_r32(c, 0x104u), want = (u32)in[0];
        if (got != want) { buf_s(m, "RAM[0x104] should be "); buf_i(m, (i32)want); buf_s(m, " but is "); buf_i(m, (i32)got); buf_c(m, '.'); return 0; }
    } else if (idx == 43) { /* Reverse array */
        u32 want[4] = { (u32)(in[0] + 1), (u32)in[2], (u32)in[1], (u32)in[0] };
        for (u32 i = 0; i < 4u; ++i) {
            if (ram_r32(c, 0x100u + i * 4u) != want[i]) { buf_s(m, "Array not reversed at slot "); buf_i(m, (i32)i); buf_c(m, '.'); return 0; }
        }
    } else if (idx == 46 || idx == 47) { /* SIMD add / saturating mix */
        i16 a[4] = { (i16)in[0], (i16)in[1], (i16)in[2], (i16)(in[0] / 2) };
        i16 b[4] = { (i16)in[1], (i16)in[0], (i16)in[2], 1000 };
        for (u32 i = 0; i < 4u; ++i) {
            i32 sum = (i32)a[i] + (i32)b[i];
            i16 want = idx == 47 ? sat16_m(sum) : (i16)(sum & 0xffff);
            i16 got = ram_r16(c, 0x110u + i * 2u);
            if (got != want) { buf_s(m, "Lane "); buf_i(m, (i32)i); buf_s(m, " should be "); buf_i(m, want); buf_s(m, " but is "); buf_i(m, got); buf_c(m, '.'); return 0; }
        }
    } else if (idx == 48) { /* Branchless clamp */
        i16 a[4] = { (i16)in[0], (i16)in[1], (i16)in[2], 150 };
        for (u32 i = 0; i < 4u; ++i) {
            i16 want = a[i] > 100 ? 100 : a[i];
            if (ram_r16(c, 0x110u + i * 2u) != want) { buf_s(m, "Lane "); buf_i(m, (i32)i); buf_s(m, " not clamped."); return 0; }
        }
    } else if (idx == 50) { /* Stereo de-interleave */
        i16 wL[4] = { (i16)in[0], (i16)in[1], (i16)in[2], (i16)(in[2] + 1) };
        i16 wR[4] = { (i16)(in[0] + 10), (i16)(in[1] + 10), (i16)(in[2] + 10), (i16)(in[2] + 11) };
        for (u32 i = 0; i < 4u; ++i) {
            if (ram_r16(c, 0x110u + i * 2u) != wL[i] || ram_r16(c, 0x118u + i * 2u) != wR[i]) { buf_s(m, "Stereo channels mismatch."); return 0; }
        }
    } else if (idx == 57) { /* LED 2 on */
        if (c->mmio.gpio_out != 4u) { buf_s(m, "GPIO_OUT should be 4 (LED 2)."); return 0; }
    } else if (idx == 58) { /* Button mirror */
        if (c->mmio.gpio_out != ((u32)in[0] & 1u)) { buf_s(m, "LED does not match button bit 0."); return 0; }
    } else if (idx == 59) { /* UART echo */
        if (c->mmio.uart_tx_n != c->mmio.uart_rx_n) { buf_s(m, "UART TX count does not match RX."); return 0; }
        for (u32 i = 0; i < c->mmio.uart_rx_n; ++i)
            if (c->mmio.uart_tx[i] != c->mmio.uart_rx[i]) { buf_s(m, "UART echoed wrong byte."); return 0; }
    } else if (idx == 60) { /* Timer ISR */
        if (c->csr.irq_count == 0) { buf_s(m, "Timer interrupt never fired."); return 0; }
        if (c->mmio.gpio_out != 1u) { buf_s(m, "ISR did not turn on LED 0."); return 0; }
    } else if (idx == 61) { /* Shared counter */
        if (c->csr.irq_count == 0) { buf_s(m, "Timer interrupt never fired."); return 0; }
        if (ram_r32(c, 0x100u) != 2u) { buf_s(m, "Shared counter RAM[0x100] should be 2."); return 0; }
    } else if (idx == 62) { /* Timer blink */
        if (c->mmio.timer_cnt < 8u || c->mmio.gpio_out != 1u) { buf_s(m, "Wait for timer >= 8, then set GPIO_OUT = 1."); return 0; }
    } else if (idx == 63) { /* Debounce */
        u32 want = (s == 1u) ? 0u : 1u;
        if (c->mmio.gpio_out != want) { buf_s(m, "Debounce output mismatch."); return 0; }
    } else if (idx == 64) { /* UART command */
        if (in[0] == 76) {
            if (c->mmio.gpio_out != 1u || c->mmio.uart_tx_n != 1u || c->mmio.uart_tx[0] != 75u) { buf_s(m, "On 'L', set LED 0 and echo 'K'."); return 0; }
        } else {
            if (c->mmio.gpio_out != 0u || c->mmio.uart_tx_n != 0u) { buf_s(m, "Ignore commands other than 'L'."); return 0; }
        }
    } else if (idx == 65) { /* Square wave */
        static const i16 w[4] = { 1000, -1000, 1000, -1000 };
        if (c->mmio.dac_n < 4u) { buf_s(m, "Write 4 samples to DAC_FIFO."); return 0; }
        for (u32 i = 0; i < 4u; ++i) if (c->mmio.dac_fifo[i] != w[i]) { buf_s(m, "DAC sample mismatch."); return 0; }
    } else if (idx == 66) { /* DSP audio mixer */
        if (c->mmio.dac_n < 4u) { buf_s(m, "Push all 4 mixed samples to DAC_FIFO."); return 0; }
        i16 a[4] = { (i16)in[0], (i16)in[1], (i16)in[2], (i16)(in[0] / 2) };
        i16 b[4] = { (i16)in[1], (i16)in[0], (i16)in[2], 1000 };
        for (u32 i = 0; i < 4u; ++i) {
            i16 want = sat16_m((i32)a[i] + (i32)b[i]);
            if (c->mmio.dac_fifo[i] != want) { buf_s(m, "Mixed DAC sample mismatch."); return 0; }
        }
    }
    return 1u;
}

u32 dbg_passed(void) {
    const Puzzle *p = cur();
    u32 s = g_machine.run.set;
    if (g_machine.run.status != RUN_DONE || s >= p->nsets) return 0u;
    u32 want[MAX_IO] = {0};
    puzzle_expect(g_machine.puzzle, p->in[s], want);
    for (u32 k = 0; k < p->nout; ++k) {
        if (g_machine.run.cpu.x[p->out_reg[k]] != want[k]) return 0u;
    }
    char tmp[128];
    Buf m = buf_init(tmp, sizeof tmp);
    return check_extra_state(g_machine.puzzle, s, &g_machine.run.cpu, p->in[s], &m);
}

static u32 finish_check(u32 ok, u32 res, u32 maxc, u32 fail_set) {
    const Puzzle *p = cur();
    g_machine.run.fail_set = ok ? 0 : fail_set;
    u32 earned = res & ~g_machine.stars[g_machine.puzzle];
    if (ok) { log_event(EV_CHECK_PASS, (i32)res, (i32)g_machine.run.nlines); sfx_push(&g_machine.sfx, SFX_OK); }
    else    { log_event(EV_CHECK_FAIL, (i32)fail_set, (i32)g_machine.run.nlines); sfx_push(&g_machine.sfx, SFX_MISMATCH); }
    if (earned) log_event(EV_STAR_EARNED, (i32)earned, (i32)res);
    for (u32 s = 0; s < SK_COUNT; ++s)
        if ((p->skills & (1u << s)) && !(p->chapter == 0 && p->round == 0)) g_machine.mastery[s] = bkt_update(g_machine.mastery[s], ok);
    g_machine.stars[g_machine.puzzle] |= res;
    g_machine.run.last_result = res;
    g_machine.run.last_cycles = maxc;
    return res;
}

u32 check(void) {
    const Puzzle *p = cur();
    Buf m = buf_init(g_machine.run.msg, sizeof g_machine.run.msg);

    /* Non-code interactive puzzles (Ch 3 encode/decode/illegal, Ch 4 gates, Ch 7 cache) */
    if (p->kind == PK_ENCODE) {
        u32 ok = g_machine.run.dec_word == 0x00500093u;
        if (ok) buf_s(&m, "Encoded 0x00500093 (addi x1, x0, 5)!");
        else { buf_s(&m, "Got "); buf_hex(&m, g_machine.run.dec_word, 8); buf_s(&m, ", want 0x00500093."); }
        return finish_check(ok, ok ? (RES_WORKS | RES_LINES | RES_CYCLES) : 0u, 1u, 0u);
    }
    if (p->kind == PK_DECODE) {
        u32 ok = 1u;
        for (u32 i = 0; i < 3u; ++i) if (g_machine.run.dec_choice[i] != k_ch3_decode_ans[i]) ok = 0;
        buf_s(&m, ok ? "All 3 words decoded!" : "Check the opcode and funct7 bits on each word.");
        return finish_check(ok, ok ? (RES_WORKS | RES_LINES | RES_CYCLES) : 0u, 1u, 0u);
    }
    if (p->kind == PK_ILLEGAL) {
        u32 ok = g_machine.run.dec_choice[0] == k_ch3_illegal_ans;
        buf_s(&m, ok ? "Spotted the illegal 0x00000000 word!" : "That word is a valid RV32I instruction.");
        return finish_check(ok, ok ? (RES_WORKS | RES_LINES | RES_CYCLES) : 0u, 1u, 0u);
    }
    if (p->kind == PK_GATES) {
        u32 chal = gate_ui_challenge();
        u32 ok = gate_eval_challenge(&g_machine.run.gates, chal);
        u32 n = g_machine.run.gates.ngates;
        u32 nrows = gate_chal_nrows(chal);
        u32 res = 0;
        if (ok) {
            res = RES_WORKS | (n <= p->par_lines ? (RES_LINES | RES_CYCLES) : 0u)
                | ((p->bonus_mask && n <= 5u) ? RES_BONUS : 0u);
            buf_s(&m, "All "); buf_i(&m, (i32)nrows); buf_s(&m, " truth-table rows pass! ");
            buf_i(&m, (i32)n); buf_s(&m, n == 1u ? " gate." : " gates.");
        } else buf_s(&m, "Truth table mismatch. Check your gates and output wire(s).");
        return finish_check(ok, res, n, 0u);
    }
    if (p->kind == PK_CACHE) {
        u32 cyc = cache_ui_run();
        u32 ok = cyc <= p->par_cycles;
        u32 res = 0;
        if (ok) {
            res = RES_WORKS | RES_LINES | RES_CYCLES;
            if (p->bonus_mask && g_machine.run.cache.prefetch && cyc <= 120u) res |= RES_BONUS;
            buf_s(&m, "Cache target met! "); buf_i(&m, (i32)g_machine.run.cache.hits); buf_s(&m, " hits, ");
            buf_i(&m, (i32)cyc); buf_s(&m, " cycles.");
        } else {
            buf_s(&m, "Took "); buf_i(&m, (i32)cyc); buf_s(&m, " cycles (need <= "); buf_i(&m, (i32)p->par_cycles); buf_s(&m, ").");
        }
        return finish_check(ok, res, cyc, 0u);
    }

    /* Code puzzles */
    Cpu saved = g_machine.run.cpu;
    u32 ok = 1, maxc = 0, written = 0, fail_set = 0, any_branch = 0, min_sp = 0x3f0u;
    for (u32 s = 0; s < p->nsets && ok; ++s) {
        cpu_load(s);
        u32 st = RUN_READY, n = 0;
        while (st == RUN_READY && n++ < STEP_LIMIT) {
            st = cpu_step();
            if (g_machine.run.cpu.branched) any_branch = 1u;
        }
        if (st != RUN_DONE) {
            ok = 0;
            fail_set = s;
            buf_s(&m, "Test "); buf_i(&m, (i32)s + 1);
            buf_s(&m, n >= STEP_LIMIT ? ": never finished (infinite loop)." : ": the program crashed.");
            break;
        }
        u32 want[MAX_IO] = {0};
        puzzle_expect(g_machine.puzzle, p->in[s], want);
        for (u32 k = 0; k < p->nout; ++k) {
            u32 r = p->out_reg[k], got = g_machine.run.cpu.x[r];
            if (got == want[k]) continue;
            ok = 0;
            fail_set = s;
            buf_s(&m, "Test "); buf_i(&m, (i32)s + 1); buf_s(&m, " of "); buf_i(&m, (i32)p->nsets);
            buf_s(&m, ": "); buf_s(&m, reg_label(r)); buf_s(&m, " should be ");
            buf_i(&m, (i32)want[k]); buf_s(&m, " but is "); buf_i(&m, (i32)got); buf_s(&m, ".");
            break;
        }
        if (ok && !check_extra_state(g_machine.puzzle, s, &g_machine.run.cpu, p->in[s], &m)) {
            ok = 0; fail_set = s;
        }
        if (g_machine.run.cpu.cycles > maxc) maxc = g_machine.run.cpu.cycles;
        written |= g_machine.run.cpu.written;
        if (g_machine.run.cpu.min_sp < min_sp) min_sp = g_machine.run.cpu.min_sp;
    }
    u32 res = 0;
    if (ok) {
        res = RES_WORKS;
        res |= (g_machine.run.nlines <= p->par_lines) ? RES_LINES : 0;
        res |= (maxc <= p->par_cycles) ? RES_CYCLES : 0;
        if (p->bonus_mask) {
            if (g_machine.puzzle == 4) res |= ((written & ~p->bonus_mask) == 0) ? RES_BONUS : 0;
            else if (g_machine.puzzle == 30) res |= (!any_branch) ? RES_BONUS : 0;
            else if (g_machine.puzzle == 45) res |= ((0x3f0u - min_sp) <= 32u) ? RES_BONUS : 0;
            else if (g_machine.puzzle == 51) res |= (maxc <= 8u) ? RES_BONUS : 0;
            else if (g_machine.puzzle == 61) res |= (maxc <= 50u) ? RES_BONUS : 0;
            else if (g_machine.puzzle == 66) res |= (maxc <= 42u) ? RES_BONUS : 0;
        }
        if (p->nsets == 1) buf_s(&m, "Test passes. ");
        else { buf_s(&m, "All "); buf_i(&m, (i32)p->nsets); buf_s(&m, " tests pass. "); }
        buf_i(&m, (i32)g_machine.run.nlines); buf_s(&m, g_machine.run.nlines == 1 ? " instruction" : " instructions");
        buf_s(&m, ", ");
        buf_i(&m, (i32)maxc); buf_s(&m, maxc == 1 ? " cycle." : " cycles.");
    }
    g_machine.run.cpu = saved;
    return finish_check(ok, res, maxc, fail_set);
}
u32 check_msg(void) { return tstr(g_machine.run.msg); }
u32 check_cycles(void) { return g_machine.run.last_cycles; }
u32 check_fail_set(void) { return g_machine.run.fail_set; }

/* ---------- learning telemetry ---------- */
void set_now(u32 ms) { g_machine.now_ms = ms; }
void log_mute(u32 on) { g_machine.log_muted = on != 0; }
void log_event(u32 type, i32 a, i32 b) {
    if (g_machine.log_muted || type == 0 || type >= EV_COUNT) return;
    Event *e = &g_machine.log[g_machine.log_n % LOG_CAP];
    e->t_ms = g_machine.now_ms;
    e->type = (u8)type;
    e->puzzle = (u8)g_machine.puzzle;
    e->skill = (uint16_t)(cur()->skills & 0xffffu);
    e->a = a;
    e->b = b;
    g_machine.log_n++;
}
u32 log_total(void) { return g_machine.log_n; }
u32 log_cap(void) { return LOG_CAP; }
i32 log_field(u32 seq, u32 field) {
    if (seq >= g_machine.log_n || g_machine.log_n - seq > LOG_CAP) return 0;
    const Event *e = &g_machine.log[seq % LOG_CAP];
    switch (field) {
    case 0: return (i32)e->t_ms; case 1: return e->type; case 2: return e->puzzle;
    case 3: return e->skill; case 4: return e->a; case 5: return e->b; default: return 0;
    }
}
u32 ev_name(u32 type) { return tstr(type < EV_COUNT ? k_ev_names[type] : "?"); }
u32 skill_count(void) { return SK_COUNT; }
u32 skill_name(u32 s) { return tstr(s < SK_COUNT ? k_skill_names[s] : "?"); }
u32 puzzle_skills(void) { return cur()->skills; }
float mastery_get(u32 s) { return s < SK_COUNT ? g_machine.mastery[s] : 0.0f; }
void mastery_set(u32 s, float p) {
    if (s < SK_COUNT && p == p) g_machine.mastery[s] = p < 0.001f ? 0.001f : p > 0.999f ? 0.999f : p;
}
float bkt_update(float p, u32 correct) {
    float post = correct
        ? p * (1.0f - BKT_SLIP) / (p * (1.0f - BKT_SLIP) + (1.0f - p) * BKT_GUESS)
        : p * BKT_SLIP / (p * BKT_SLIP + (1.0f - p) * (1.0f - BKT_GUESS));
    return post + (1.0f - post) * BKT_LEARN;
}
static void buf_prob(Buf *b, float p) {
    i32 pm = (i32)(p * 1000.0f + 0.5f);
    if (pm >= 1000) { buf_s(b, "1.000"); return; }
    if (pm < 0) pm = 0;
    buf_s(b, "0."); buf_c(b, (char)('0' + pm / 100)); buf_c(b, (char)('0' + pm / 10 % 10)); buf_c(b, (char)('0' + pm % 10));
}
uintptr_t json_ptr(void) { return (uintptr_t)g_json; }
const char *json_str(void) { return g_json; }
u32 export_json(void) {
    Buf b = buf_init(g_json, sizeof g_json);
    buf_s(&b, "{\"version\":1,\"isa\":\""); buf_s(&b, isa_name(g_machine.isa));
    buf_s(&b, "\",\"puzzle\":"); buf_i(&b, (i32)g_machine.puzzle);
    buf_s(&b, ",\"events_total\":"); buf_i(&b, (i32)g_machine.log_n);
    buf_s(&b, ",\"stars\":[");
    for (u32 i = 0; i < NPUZ; ++i) { if (i) buf_c(&b, ','); buf_i(&b, (i32)g_machine.stars[i]); }
    buf_s(&b, "],\"mastery\":{");
    for (u32 s = 0; s < SK_COUNT; ++s) {
        if (s) buf_c(&b, ',');
        buf_c(&b, '"'); buf_s(&b, k_skill_names[s]); buf_s(&b, "\":"); buf_prob(&b, g_machine.mastery[s]);
    }
    buf_s(&b, "},\"events\":[");
    u32 first = g_machine.log_n > LOG_CAP ? g_machine.log_n - LOG_CAP : 0;
    for (u32 q = first; q < g_machine.log_n; ++q) {
        const Event *e = &g_machine.log[q % LOG_CAP];
        if (q != first) buf_c(&b, ',');
        buf_s(&b, "{\"t\":"); buf_i(&b, (i32)e->t_ms);
        buf_s(&b, ",\"type\":\""); buf_s(&b, k_ev_names[e->type]);
        buf_s(&b, "\",\"puzzle\":"); buf_i(&b, e->puzzle);
        buf_s(&b, ",\"skill\":"); buf_i(&b, e->skill);
        buf_s(&b, ",\"a\":"); buf_i(&b, e->a);
        buf_s(&b, ",\"b\":"); buf_i(&b, e->b); buf_c(&b, '}');
    }
    buf_s(&b, "]}");
    return b.n;
}

/* ---------- Look, SFX (#16), Overworld (#9) ---------- */
u32  theme_get(void) { return g_machine.theme; }
void theme_set(u32 t) { g_machine.theme = t < THEME_COUNT ? t : THEME_SOFT; }
u32  details_get(void) { return g_machine.details; }
void details_set(u32 on) { g_machine.details = on ? 1u : 0u; }
u32  sfx_next(void) { return sfx_pop(&g_machine.sfx); }
void sfx_emit(u32 id) { sfx_push(&g_machine.sfx, id); }

static u32 chapter_solved(u32 ch) {
    u32 any = 0;
    for (u32 i = 0; i < NPUZ; ++i) {
        if (k_puzzles[i].chapter != ch) continue;
        any = 1u;
        if (!(g_machine.stars[i] & RES_WORKS)) return 0u;
    }
    return any;
}
u32 world_unlocked(void) {
    u32 mask = 1u; /* area 0 (REG / Ch 1) is always unlocked */
    for (u32 a = 1u; a < WORLD_AREAS; ++a) {
        if (chapter_solved(a)) mask |= (1u << a);
    }
    g_machine.world.unlocked_mask = mask;
    return mask;
}
u32 world_area(void) { return g_machine.world.area; }
void world_select(u32 area) {
    if (area >= WORLD_AREAS) return;
    if (!((world_unlocked() >> area) & 1u)) return;
    g_machine.world.area = area;
}

/* ---------- Bonus round: Bits (#10 hex mode) ---------- */
static MbEvent g_mbe;
void bits_start(u32 mode, u32 seed) { u32 fmt = g_machine.mb.fmt, cl = g_machine.mb.closest_only; mb_start(&g_machine.mb, mode, seed); g_machine.mb.fmt = fmt; g_machine.mb.closest_only = cl; }
void bits_tick(u32 dt_ms) { mb_tick(&g_machine.mb, dt_ms); }
u32  bits_toggle(u32 bit) { return mb_toggle(&g_machine.mb, bit); }
u32  bits_op(u32 op) { return mb_op(&g_machine.mb, op); }
void bits_resume(void) { mb_resume(&g_machine.mb); }
u32  bits_event(void) { return mb_event(&g_machine.mb, &g_mbe); }
u32  bits_ev_a(void) { return g_mbe.a; }
u32  bits_ev_b(void) { return g_mbe.b; }
u32  bits_reg(void) { return g_machine.mb.reg; }
u32  bits_mask(void) { return mb_enabled_mask(&g_machine.mb); }
u32  bits_score(void) { return g_machine.mb.score; }
u32  bits_mode(void) { return g_machine.mb.mode; }
void bits_set_format(u32 fmt) { mb_set_format(&g_machine.mb, fmt); }
u32  bits_format(void) { return g_machine.mb.fmt; }
void bits_set_closest(u32 on) { mb_set_closest(&g_machine.mb, on); }
void bits_set_clock_mode(u32 on) { mb_set_clock_mode(&g_machine.mb, on); }
u32  bits_clk_ops(void) { return g_machine.mb.clk_ops; }
u32  bits_clk_period(void) { return g_machine.mb.clk_period ? g_machine.mb.clk_period : mb_clk_period(g_machine.mb.score); }
u32  bits_streak(void) { return g_machine.mb.streak; }
u32  bits_col_wmask(void) { return mb_col_wmask(&g_machine.mb); }
u32  bits_closest(void) { return g_machine.mb.closest_only; }
i32  bits_target(void) { return mb_target_idx(&g_machine.mb); }
u32  bits_nibble(u32 value, u32 hi) { return mb_nibble(value, hi); }
u32  bits_running(void) { return g_machine.mb.running; }
u32  bits_over(void) { return g_machine.mb.over; }
u32  bits_paused(void) { return g_machine.mb.paused; }
u32  bits_speed(void) { return g_machine.mb.mode == MB_CALM ? 0u : mb_speed(g_machine.mb.score); }
u32  bits_level(void) { return mb_level(g_machine.mb.score); }
u32  bits_range(void) { return mb_range(g_machine.mb.score); }
u32  bits_pkt_state(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].state : 0; }
u32  bits_pkt_value(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].value : 0; }
i32  bits_pkt_y(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].y_m : 0; }
u32  bits_pkt_timer(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].timer_ms : 0; }
u32  bits_needed(u32 max) { return mb_bits_needed(max); }
void bits_start_col(u32 mode, u32 stage, u32 seed) { u32 fmt = g_machine.mb.fmt; mb_start_col(&g_machine.mb, mode, stage, seed); g_machine.mb.fmt = fmt; }
u32  bits_col_mode(void) { return g_machine.mb.col_mode; }
u32  bits_stage(void) { return g_machine.mb.stage; }
u32  bits_seed_reg(void) { return g_machine.mb.seed_reg; }
u32  bits_mask_reg(void) { return g_machine.mb.mask_reg; }
u32  bits_x5_live(void) { return g_machine.mb.x5_live; }
u32  bits_allowed_ops(void) { return g_machine.mb.allowed_ops; }
u32  bits_par(void) { return g_machine.mb.par; }
u32  bits_ops_used(void) { return g_machine.mb.ops_used; }
u32  bits_mask_toggle(u32 bit) { return mb_mask_toggle(&g_machine.mb, bit); }
u32  bits_col_op(u32 op_bit) { return mb_col_op(&g_machine.mb, op_bit); }
void bits_col_reset(void) { mb_col_reset(&g_machine.mb); }
u32  bits_min_ops(u32 stage, u32 seed, u32 target) { return mb_min_ops(stage, seed, target); }
u32  bits_col_hint_op(void) { return mb_col_hint_op(&g_machine.mb); }
u32  bits_col_hint_mask(void) { return mb_col_hint_mask(&g_machine.mb); }
void grid_start(u32 level, u32 seed) { mg_start(&g_machine.grid, level, seed); }
u32  grid_step(u32 op_bit) { return mg_step(&g_machine.grid, op_bit); }
u32  grid_cell(u32 idx) { return idx < MG_CELLS ? (u32)g_machine.grid.board[idx] : 0u; }
u32  grid_reg(void) { return g_machine.grid.reg; }
u32  grid_bits(void) { return g_machine.grid.bits; }
u32  grid_ops(void) { return g_machine.grid.allowed_ops; }
u32  grid_ops_used(void) { return g_machine.grid.ops_used; }
u32  grid_lines(void) { return g_machine.grid.lines_cleared; }
u32  grid_remaining(void) { return mg_remaining(&g_machine.grid); }
u32  grid_won(void) { return g_machine.grid.won; }
u32  grid_par(u32 value) { return mg_par(&g_machine.grid, value); }
u32  grid_hint_op(u32 target) { return mg_hint_op(&g_machine.grid, target); }
u32  grid_par_hits(void) { return g_machine.grid.par_hits; }
u32  grid_total_clears(void) { return g_machine.grid.total_clears; }
u32  grid_clock(void) { return g_machine.grid.clock_ticks; }
u32  grid_drop_period(void) { return g_machine.grid.drop_period; }
u32  grid_overflow(void) { return g_machine.grid.overflow; }
u32  grid_last_drop_row(void) { return g_machine.grid.last_drop_row; }

/* ---------- Bonus mini games (#11-#15) ---------- */
void odo_start(u32 challenge) { mb_odo_start(&g_machine.odo, challenge); }
u32  odo_add(i32 delta) { u32 w = mb_odo_add(&g_machine.odo, delta); sfx_push(&g_machine.sfx, g_machine.odo.done ? SFX_OK : SFX_TAP); return w; }
i32  odo_signed(void) { return mb_odo_signed(&g_machine.odo); }
u32  odo_toggle(u32 bit) { u32 ok = mb_odo_toggle(&g_machine.odo, bit); sfx_push(&g_machine.sfx, g_machine.odo.done ? SFX_OK : SFX_TAP); return ok; }
u32  odo_value(void) { return g_machine.odo.value; }
u32  odo_target(void) { return g_machine.odo.target; }
u32  odo_mode(void) { return g_machine.odo.mode; }
u32  odo_done(void) { return g_machine.odo.done; }

void shift_start(u32 challenge) { mb_shift_start(&g_machine.shift, challenge); }
void shift_step(i32 dir) { mb_shift(&g_machine.shift, dir); sfx_push(&g_machine.sfx, mb_shift_done(&g_machine.shift) ? SFX_OK : SFX_HOP); }
void shift_add_start(void) { mb_shift_add_start(&g_machine.shift); sfx_push(&g_machine.sfx, mb_shift_done(&g_machine.shift) ? SFX_OK : SFX_HOP); }
u32  shift_value(void) { return g_machine.shift.value; }
u32  shift_target(void) { return g_machine.shift.target; }
u32  shift_slides(void) { return g_machine.shift.slides; }
u32  shift_par(void) { return g_machine.shift.par; }
u32  shift_lost(void) { return g_machine.shift.lost; }
u32  shift_done(void) { return mb_shift_done(&g_machine.shift); }

void fde_start(u32 puzzle) { mb_fde_start(&g_machine.fde, puzzle); g_machine.fde.isa = g_machine.isa; }
u32  fde_tap(u32 phase) { u32 ok = mb_fde_tap(&g_machine.fde, phase); sfx_push(&g_machine.sfx, ok ? (g_machine.fde.done ? SFX_OK : SFX_HOP) : SFX_MISMATCH); return ok; }
u32  fde_pc(void) { return mb_fde_pc(&g_machine.fde); }
u32  fde_phase(void) { return g_machine.fde.phase; }
u32  fde_steps(void) { return g_machine.fde.steps; }
u32  fde_done(void) { return g_machine.fde.done; }
u32  fde_nlines(void) { return g_machine.fde.nlines; }
u32  fde_line_text(u32 i) {
    Buf b = tbuf();
    if (i < g_machine.fde.nlines) isa_disasm(g_machine.isa, g_machine.fde.words[i], &b);
    return b.n;
}
u32  fde_reg(u32 r) { return r < MAX_REGS ? g_machine.fde.cpu.x[r] : 0; }
u32  fde_visited_len(void) { return g_machine.fde.nvisited; }
u32  fde_visited(u32 i) { return i < g_machine.fde.nvisited ? g_machine.fde.visited[i] : 0; }

void shelf_start(u32 challenge) { mb_shelf_start(&g_machine.shelf, challenge); }
u32  shelf_sw(u32 r, u32 slot) { u32 ok = mb_shelf_sw(&g_machine.shelf, r, slot); sfx_push(&g_machine.sfx, ok ? (mb_shelf_done(&g_machine.shelf) ? SFX_OK : SFX_HOP) : SFX_MISMATCH); return ok; }
u32  shelf_lw(u32 r, u32 slot) { u32 ok = mb_shelf_lw(&g_machine.shelf, r, slot); sfx_push(&g_machine.sfx, ok ? (mb_shelf_done(&g_machine.shelf) ? SFX_OK : SFX_HOP) : SFX_MISMATCH); return ok; }
u32  shelf_mv(u32 rd, u32 rs) { u32 ok = mb_shelf_mv(&g_machine.shelf, rd, rs); sfx_push(&g_machine.sfx, ok ? SFX_TAP : SFX_MISMATCH); return ok; }
u32  shelf_add(u32 rd, u32 r1, u32 r2) { u32 ok = mb_shelf_add(&g_machine.shelf, rd, r1, r2); sfx_push(&g_machine.sfx, ok ? (mb_shelf_done(&g_machine.shelf) ? SFX_OK : SFX_HOP) : SFX_MISMATCH); return ok; }
u32  shelf_reg(u32 r) { return r < SHELF_REGS ? g_machine.shelf.reg[r] : 0; }
u32  shelf_mem(u32 slot) { return slot < SHELF_SLOTS ? g_machine.shelf.mem[slot] : 0; }
u32  shelf_cost(void) { return g_machine.shelf.cost; }
u32  shelf_done(void) { return mb_shelf_done(&g_machine.shelf); }

void mc_start(u32 challenge) { g_machine.mc.isa = g_machine.isa; mb_mc_start(&g_machine.mc, challenge); }
u32  mc_set(u32 field, u32 value) { u32 ok = mb_mc_set(&g_machine.mc, field, value); sfx_push(&g_machine.sfx, mb_mc_done(&g_machine.mc) ? SFX_OK : (ok ? SFX_TAP : SFX_MISMATCH)); return ok; }
u32  mc_word(void) { return g_machine.mc.word; }
u32  mc_target(void) { return g_machine.mc.target; }
u32  mc_done(void) { return mb_mc_done(&g_machine.mc); }
u32  mc_reverse(void) { return g_machine.mc.reverse; }
u32  mc_is_r_type(void) { return g_machine.mc.is_r_type; }

/* ---------- Mini game: Bubble Rows (core/mini_bubbles.c) ---------- */
static BbEvent g_bbe;
static BbIns g_bbi;
static const BbIns *bb_ins(u32 sol, u32 i) {
    const MiniBub *m = &g_machine.bub;
    if (sol) return i < m->nsol ? &m->sol[i] : 0;
    if (m->full_board) return i < m->m3_strip_n ? &m->m3_strip[i] : 0;
    return i < m->n ? &m->prog[i] : 0;
}
static u32 bb_field(const BbIns *s, u32 k) {
    if (!s) return 0;
    switch (k) { case 0: return s->op; case 1: return s->rd; case 2: return s->rs1; case 3: return s->rs2; default: return (u32)s->imm; }
}
void bub_start(u32 level, u32 seed) { u32 t = g_machine.bub.timed; bb_start(&g_machine.bub, level, seed); g_machine.bub.timed = t; }
void bub_next(void) { bb_next(&g_machine.bub); }
u32  bub_exec(u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) { return bb_exec(&g_machine.bub, op, rd, rs1, rs2, imm); }
u32  bub_undo(void) { return bb_undo(&g_machine.bub); }
void bub_tick(u32 dt_ms) { bb_tick(&g_machine.bub, dt_ms); }
u32  bub_event(void) { return bb_event(&g_machine.bub, &g_bbe); }
u32  bub_ev_a(void) { return g_bbe.a; }
u32  bub_ev_b(void) { return g_bbe.b; }
u32  bub_level(void) { return g_machine.bub.level; }
u32  bub_palette(void) { return g_machine.bub.palette; }
u32  bub_locked(void) { return g_machine.bub.locked; }
u32  bub_reg(u32 i) { return i < BB_CELLS ? g_machine.bub.reg[i] : 0; }
u32  bub_card(u32 i) { return i < BB_NEXT ? g_machine.bub.q[i] : 0; }
u32  bub_row(void) { return bb_row(&g_machine.bub); }
u32  bub_row_mask(void) { return bb_row_mask(&g_machine.bub); }
u32  bub_goal_value(void) { return g_machine.bub.goal_value; }
u32  bub_goal_n(void) { return g_machine.bub.goal_n; }
u32  bub_goal_count(void) { return g_machine.bub.goal_count; }
u32  bub_par(void) { return g_machine.bub.par; }
u32  bub_won(void) { return g_machine.bub.won; }
u32  bub_stars(void) { return g_machine.bub.stars; }
u32  bub_clears(void) { return g_machine.bub.clears; }
u32  bub_stars_for(u32 n, u32 par) { return bb_stars_for(n, par); }
u32  bub_prog_len(void) { return g_machine.bub.n; }
u32  bub_sol_len(void) { return g_machine.bub.nsol; }
u32  bub_prog_field(u32 i, u32 k) { return bb_field(bb_ins(0, i), k); }
u32  bub_sol_field(u32 i, u32 k) { return bb_field(bb_ins(1, i), k); }
u32  bub_prog_text(u32 i, u32 real) { Buf b = tbuf(); const BbIns *s = bb_ins(0, i); if (s) bb_fmt(&b, s, real); return b.n; }
u32  bub_hint(void) { return bb_hint(&g_machine.bub, &g_bbi); }
u32  bub_hint_field(u32 k) { return bb_field(&g_bbi, k); }
void bub_set_timed(u32 on) { bb_set_timed(&g_machine.bub, on); }
u32  bub_timed(void) { return g_machine.bub.timed; }
u32  bub_deal_pct(void) { return bb_deal_pct(&g_machine.bub); }
u32  bub_deals(void) { return g_machine.bub.deals; }
void bub_start_match3(u32 stage, u32 seed) { bb_start_match3(&g_machine.bub, stage, seed); }
u32  bub_swap(u32 a, u32 b) { return bb_exec_swap(&g_machine.bub, a, b); }
u32  bub_full_board(void) { return g_machine.bub.full_board; }
u32  bub_pwr(u32 c) { return c < BB_CELLS ? g_machine.bub.pwr[c] : 0u; }
u32  bub_junk_mask(void) { return g_machine.bub.junk_mask; }
u32  bub_goal_kind(void) { return g_machine.bub.goal_kind; }
u32  bub_goal_reg(void) { return g_machine.bub.goal_reg; }
u32  bub_cascade_depth(void) { return g_machine.bub.cascade_depth; }
u32  bub_reshuffles(void) { return g_machine.bub.reshuffles; }
u32  bub_op_drag(u32 op, u32 src_a, u32 dst_b) { return bb_exec_op_drag(&g_machine.bub, op, src_a, dst_b); }
u32  bub_preview_op(u32 op, u32 src_a, u32 dst_b) { return bb_preview_op(&g_machine.bub, op, src_a, dst_b); }
u32  bub_row_op(u32 row, u32 is_srli) { return bb_exec_row_op(&g_machine.bub, row, is_srli); }
u32  bub_near_miss(void) { return bb_near_miss_mask(&g_machine.bub); }
u32  bub_stuck_mask(void) { return g_machine.bub.stuck_mask; }
u32  bub_score(void) { return g_machine.bub.score; }
u32  bub_moves(void) { return g_machine.bub.moves; }
u32  bub_budget(void) { return g_machine.bub.budget; }
u32  bub_over_budget(void) { return g_machine.bub.over_budget; }
u32  bub_row_charges(void) { return g_machine.bub.row_charges; }
u32  bub_op_charges(void) { return g_machine.bub.op_charges; }
u32  bub_cell_shift(u32 cell, u32 is_srli) { return bb_exec_cell_shift(&g_machine.bub, cell, is_srli); }
u32  bub_build_count(void) { return g_machine.bub.build_count; }
u32  bub_strip_len(void) { return g_machine.bub.full_board ? g_machine.bub.m3_strip_n : g_machine.bub.n; }
u32  bub_prog_word(u32 i) { return bb_encode_ins(bb_ins(0, i)); }
u32  bub_crush_hint(void) { return bb_crush_hint(&g_machine.bub); }
void bub_set_difficulty(u32 diff) { bb_set_difficulty(&g_machine.bub, diff); }
void bub_set_endless(u32 on) { bb_set_endless(&g_machine.bub, on); }
u32  bub_replay_ok(void) {
    const MiniBub *m = &g_machine.bub;
    return bb_replay_verify(m->stage, m->seed0, m->m3_strip, m->m3_strip_n, m->reg);
}

/* Solution lock-in sequence (#39) */
void lockin_trigger(u32 target_mask, u32 n_lines) { li_trigger(&g_machine.lockin, target_mask, n_lines); }
u32  lockin_tick(u32 dt_ms) { return li_tick(&g_machine.lockin, dt_ms); }
void lockin_skip(void) { li_skip(&g_machine.lockin); }
u32  lockin_active(void) { return g_machine.lockin.phase != LI_IDLE ? 1u : 0u; }
u32  lockin_phase(void) { return g_machine.lockin.phase; }
u32  lockin_bits(void) { return g_machine.lockin.bits_lit; }
u32  lockin_latch(void) { return g_machine.lockin.latch_p; }
u32  lockin_scale(void) { return g_machine.lockin.scale_x1000; }
u32  lockin_cool(void) { return g_machine.lockin.cool_p; }
u32  lockin_trace(void) { return g_machine.lockin.trace_p; }
i32  lockin_ev_bit(void) { return (i32)g_machine.lockin.ev_bit; }
u32  lockin_ev_clunk(void) { return g_machine.lockin.ev_clunk; }
u32  lockin_lines_done(void) { return g_machine.lockin.lines_done; }

/* Deterministic replay verification (#58): runs raw RV32I words on the real core. */
u32 verify_replay_words(u32 puzzle_idx, const u32 *words, u32 nwords, u32 *out_cycles, u32 *out_size) {
    if (!words || nwords == 0 || nwords > MAX_LINES || puzzle_idx >= puzzle_count()) return 0u;
    init();
    log_mute(1u);
    puzzle_select(puzzle_idx);
    if (cur()->kind != PK_CODE) return 0u;
    for (u32 i = 0; i < nwords; ++i) g_machine.run.word[i] = words[i];
    g_machine.run.nlines = nwords;
    u32 res = check();
    if (out_cycles) *out_cycles = g_machine.run.last_cycles;
    if (out_size) *out_size = nwords;
    return (res & RES_WORKS) ? 1u : 0u;
}
