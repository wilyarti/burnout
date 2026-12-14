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
enum { OPK_NONE = 0, OPK_REG = 1, OPK_IMM = 2, OPK_LABEL = 3, OPK_VREG = 4, OPK_CSR = 5 };

/* ISA-neutral operation classes. Puzzles allow/deny palette entries by class,
 * so a puzzle never names an ISA-specific mnemonic. */
enum {
    OPC_LOADIMM   = 1u << 0,   /* rd = imm               (rv32: li)               */
    OPC_ADDIMM    = 1u << 1,   /* rd = rs + imm          (rv32: addi)             */
    OPC_ADD       = 1u << 2,   /* rd = rs1 + rs2         (rv32: add)              */
    OPC_SUB       = 1u << 3,   /* rd = rs1 - rs2         (rv32: sub)              */
    OPC_MOVE      = 1u << 4,   /* rd = rs                (rv32: mv)               */
    OPC_BRANCH_EQ = 1u << 5,   /* beq / bne                                       */
    OPC_BRANCH_LT = 1u << 6,   /* blt / bge                                       */
    OPC_JUMP      = 1u << 7,   /* j / jal / jalr                                  */
    OPC_LUI       = 1u << 8,   /* lui rd, imm20                                   */
    OPC_LOGIC     = 1u << 9,   /* and / or / xor                                  */
    OPC_LOGICIMM  = 1u << 10,  /* andi / ori / xori                               */
    OPC_SHIFT     = 1u << 11,  /* sll / srl / sra                                 */
    OPC_SHIFTIMM  = 1u << 12,  /* slli / srli / srai                              */
    OPC_CMP       = 1u << 13,  /* slt / sltu / slti / sltiu                       */
    OPC_LOAD      = 1u << 14,  /* lw / lh / lb / lbu                              */
    OPC_STORE     = 1u << 15,  /* sw / sh / sb                                    */
    OPC_CALL      = 1u << 16,  /* call / ret                                      */
    OPC_SIMD_MEM  = 1u << 17,  /* vld / vst                                       */
    OPC_SIMD_ALU  = 1u << 18,  /* vadd / vqadd / vmask / vsel / vhsum / vdeint / vmac */
    OPC_CSR       = 1u << 19   /* csrrw / csrrs / mret                            */
};
#define OPC_CH1 (OPC_LOADIMM | OPC_ADDIMM | OPC_ADD | OPC_SUB | OPC_MOVE)
#define OPC_ALL 0xffffffffu

#define MAX_ARGS 3
#define MAX_REGS 32
#define MAX_VREGS 4
#define MAX_VLANE 4
#define CPU_RAM_SIZE 1024
#define FIFO_CAP 16

/* One source line as built by taps: palette index + operands. */
typedef struct { u32 op; i32 arg[MAX_ARGS]; } Line;

/* Memory-mapped peripherals (Chapters 8 & 9, ESP32-P4-like simplified map). */
typedef struct {
    u32 gpio_out;
    u32 gpio_in;
    u8  btn_seq[16];     /* deterministic button sample sequence per read */
    u32 btn_len, btn_pos;
    u32 timer_cnt;
    u32 timer_cmp;
    u32 timer_irq;
    u8  uart_tx[FIFO_CAP];
    u32 uart_tx_n;
    u8  uart_rx[FIFO_CAP];
    u32 uart_rx_pos, uart_rx_n;
    i16 dac_fifo[FIFO_CAP];
    u32 dac_n;
} Mmio;

/* Control & Status Registers for Chapter 8 interrupts. */
typedef struct {
    u32 mtvec;           /* trap handler byte address */
    u32 mstatus;         /* bit 3 = MIE */
    u32 mie;             /* bit 7 = MTIE */
    u32 mcause;          /* 0x80000007 = machine timer interrupt */
    u32 mepc;            /* saved PC byte address */
    u32 in_irq;          /* 1 while inside ISR */
    u32 irq_count;       /* number of interrupts delivered */
} Csr;

/* Architectural state shared by every ISA. pc is an instruction index. */
typedef struct {
    u32 x[MAX_REGS];
    i16 v[MAX_VREGS][MAX_VLANE];  /* Chapter 6: 4x i16 SIMD vector regs */
    u8  ram[CPU_RAM_SIZE];        /* Chapter 5+: 1 KiB little-endian RAM */
    Mmio mmio;                    /* Chapter 8-9: GPIO, timer, UART, DAC */
    Csr  csr;                     /* Chapter 8-9: interrupt CSRs */
    u32 pc;
    u32 cycles;
    u32 changed;         /* regs written by the last step (for the glow)        */
    u32 discarded;       /* regs whose write was thrown away (x0) on last step  */
    u32 written;         /* every reg written since reset (bonus checks)        */
    u32 vchanged;        /* vector regs written by the last step (bits 0..3)    */
    u32 branched;        /* 1 if last step took a branch or jump                */
    u32 mem_addr;        /* last RAM address written (for highlight)            */
    u32 mem_len;         /* bytes written on last step (0 if none)              */
    u32 irq_just_fired;  /* 1 if an interrupt triggered at end of last step     */
    u32 min_sp;          /* lowest sp seen (for stack-usage bonus checks)       */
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

enum { EXEC_OK = 0, EXEC_ILLEGAL = 1, EXEC_MISALIGNED = 2, EXEC_FAULT = 3 };

const char  *isa_name(u32 isa);
u32          isa_reg_count(u32 isa);
const char  *isa_reg_name(u32 isa, u32 r);
const char  *isa_reg_abi(u32 isa, u32 r);
u32          isa_insn_bytes(u32 isa);            /* bytes per instruction word */
u32          isa_op_count(u32 isa);
const IsaOp *isa_op(u32 isa, u32 op);            /* never NULL */
u32          isa_encode(u32 isa, const Line *ln);
u32          isa_encode_at(u32 isa, const Line *ln, u32 pc_line);
u32          isa_execute(u32 isa, Cpu *c, u32 word);
void         isa_disasm(u32 isa, u32 word, Buf *out);
const char  *isa_csr_name(u32 isa, u32 idx);

/* RV32I + teaching SIMD + Zicsr: isa_rv32.c */
const char  *rv32_reg_name(u32 r);
const char  *rv32_reg_abi(u32 r);
const char  *rv32_csr_name(u32 idx);
u32          rv32_op_count(void);
const IsaOp *rv32_op(u32 op);
u32          rv32_encode_at(const Line *ln, u32 pc_line);
u32          rv32_execute(Cpu *c, u32 word);
void         rv32_disasm(u32 word, Buf *out);
#endif
