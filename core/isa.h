/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* ISA-neutral interface. The game core, puzzles and UI only use this.
 * Each ISA lives in its own file (isa_rv32.c, later isa_thumb2.c, ...) and
 * isa.c dispatches on the isa enum with a switch. No function pointers. */
#ifndef BURNOUT_ISA_H
#define BURNOUT_ISA_H
#include "util.h"

enum { ISA_RV32 = 0, ISA_COUNT };

/* Operand kinds the tap editor knows how to edit. */
enum { OPK_NONE = 0, OPK_REG = 1, OPK_IMM = 2 };

/* ISA-neutral operation classes. Puzzles allow/deny palette entries by class,
 * so a puzzle never names an ISA-specific mnemonic. */
enum {
    OPC_LOADIMM = 1u << 0,  /* rd = imm            (rv32: li)   */
    OPC_ADDIMM  = 1u << 1,  /* rd = rs + imm       (rv32: addi) */
    OPC_ADD     = 1u << 2,  /* rd = rs1 + rs2      (rv32: add)  */
    OPC_SUB     = 1u << 3,  /* rd = rs1 - rs2      (rv32: sub)  */
    OPC_MOVE    = 1u << 4   /* rd = rs             (rv32: mv)   */
};
#define OPC_ALL 0xffffffffu

#define MAX_ARGS 3
#define MAX_REGS 32

/* One source line as built by taps: palette index + operands. */
typedef struct { u32 op; i32 arg[MAX_ARGS]; } Line;

/* Architectural state shared by every ISA. pc is an instruction index. */
typedef struct {
    u32 x[MAX_REGS];
    u32 pc;
    u32 cycles;
    u32 changed;    /* regs written by the last step (for the glow)        */
    u32 discarded;  /* regs whose write was thrown away (x0) on last step  */
    u32 written;    /* every reg written since reset (bonus checks)        */
} Cpu;

typedef struct {
    const char *name;   /* mnemonic in the palette                    */
    const char *form;   /* operand template, e.g. "rd, rs1, imm"      */
    const char *note;   /* plain-words teaching note / real expansion */
    u32 nargs;
    u32 kind[MAX_ARGS];
    u32 cls;            /* OPC_* */
    i32 imm_min, imm_max;
} IsaOp;

enum { EXEC_OK = 0, EXEC_ILLEGAL = 1 };

const char  *isa_name(u32 isa);
u32          isa_reg_count(u32 isa);
const char  *isa_reg_name(u32 isa, u32 r);
u32          isa_insn_bytes(u32 isa);            /* bytes per instruction word */
u32          isa_op_count(u32 isa);
const IsaOp *isa_op(u32 isa, u32 op);            /* never NULL */
u32          isa_encode(u32 isa, const Line *ln);
u32          isa_execute(u32 isa, Cpu *c, u32 word);
void         isa_disasm(u32 isa, u32 word, Buf *out);

/* RV32I subset: isa_rv32.c */
const char  *rv32_reg_name(u32 r);
u32          rv32_op_count(void);
const IsaOp *rv32_op(u32 op);
u32          rv32_encode(const Line *ln);
u32          rv32_execute(Cpu *c, u32 word);
void         rv32_disasm(u32 word, Buf *out);
#endif
