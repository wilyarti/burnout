/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* RV32I subset for chapter 1: addi, add, sub (+ pseudo-ops li, mv).
 * Real 32-bit RV32I encodings so later chapters can show the bits. */
#include "isa.h"

static const char *const k_regs[32] = {
    "x0","x1","x2","x3","x4","x5","x6","x7","x8","x9","x10","x11","x12","x13","x14","x15",
    "x16","x17","x18","x19","x20","x21","x22","x23","x24","x25","x26","x27","x28","x29","x30","x31"
};

enum { RV_LI, RV_ADDI, RV_ADD, RV_SUB, RV_MV, RV_OPS };
#define R OPK_REG
#define I OPK_IMM
static const IsaOp k_ops[RV_OPS] = {
    { "li",   "rd, imm",      "load immediate. Pseudo-op, really: addi rd, x0, imm", 2, {R, I, 0}, OPC_LOADIMM, -2048, 2047 },
    { "addi", "rd, rs1, imm", "rd = rs1 + imm (imm is 12 bits: -2048..2047)",        3, {R, R, I}, OPC_ADDIMM,  -2048, 2047 },
    { "add",  "rd, rs1, rs2", "rd = rs1 + rs2",                                       3, {R, R, R}, OPC_ADD,     0, 0 },
    { "sub",  "rd, rs1, rs2", "rd = rs1 - rs2",                                       3, {R, R, R}, OPC_SUB,     0, 0 },
    { "mv",   "rd, rs1",      "copy. Pseudo-op, really: addi rd, rs1, 0",             2, {R, R, 0}, OPC_MOVE,    0, 0 },
};
#undef R
#undef I

const char *rv32_reg_name(u32 r) { return k_regs[r & 31u]; }
u32 rv32_op_count(void) { return RV_OPS; }
const IsaOp *rv32_op(u32 op) { return &k_ops[op]; }

/* I-type: imm[11:0] rs1 funct3 rd opcode.  R-type: funct7 rs2 rs1 funct3 rd opcode. */
static u32 enc_i(u32 rd, u32 rs1, i32 imm) {
    return (((u32)imm & 0xfffu) << 20) | ((rs1 & 31u) << 15) | (0u << 12) | ((rd & 31u) << 7) | 0x13u;
}
static u32 enc_r(u32 f7, u32 rd, u32 rs1, u32 rs2) {
    return (f7 << 25) | ((rs2 & 31u) << 20) | ((rs1 & 31u) << 15) | (0u << 12) | ((rd & 31u) << 7) | 0x33u;
}

u32 rv32_encode(const Line *l) {
    u32 a0 = (u32)l->arg[0], a1 = (u32)l->arg[1], a2 = (u32)l->arg[2];
    switch (l->op) {
    case RV_LI:   return enc_i(a0, 0, l->arg[1]);
    case RV_ADDI: return enc_i(a0, a1, l->arg[2]);
    case RV_ADD:  return enc_r(0x00, a0, a1, a2);
    case RV_SUB:  return enc_r(0x20, a0, a1, a2);
    case RV_MV:   return enc_i(a0, a1, 0);
    default:      return 0; /* all-zero word is an illegal instruction in RISC-V */
    }
}

typedef struct { u32 opcode, rd, f3, rs1, rs2, f7; i32 imm_i; } RvDec;
static RvDec decode(u32 w) {
    RvDec d;
    d.opcode = w & 0x7fu;
    d.rd  = (w >> 7) & 31u;
    d.f3  = (w >> 12) & 7u;
    d.rs1 = (w >> 15) & 31u;
    d.rs2 = (w >> 20) & 31u;
    d.f7  = w >> 25;
    d.imm_i = (i32)w >> 20; /* arithmetic shift sign-extends imm[11:0] */
    return d;
}
enum { K_ADDI, K_ADD, K_SUB, K_BAD };
static u32 classify(RvDec d) {
    if (d.opcode == 0x13u && d.f3 == 0) return K_ADDI;
    if (d.opcode == 0x33u && d.f3 == 0 && d.f7 == 0x00u) return K_ADD;
    if (d.opcode == 0x33u && d.f3 == 0 && d.f7 == 0x20u) return K_SUB;
    return K_BAD;
}

u32 rv32_execute(Cpu *c, u32 w) {
    RvDec d = decode(w);
    u32 v;
    switch (classify(d)) {
    case K_ADDI: v = c->x[d.rs1] + (u32)d.imm_i; break;
    case K_ADD:  v = c->x[d.rs1] + c->x[d.rs2]; break;
    case K_SUB:  v = c->x[d.rs1] - c->x[d.rs2]; break;
    default:     return EXEC_ILLEGAL;
    }
    /* x0 is hard-wired to zero: mask the write instead of branching. */
    u32 keep = 0u - (u32)(d.rd != 0);
    u32 bit = 1u << d.rd;
    c->x[d.rd] = v & keep;
    c->changed   = bit & keep;
    c->discarded = bit & ~keep;
    c->written  |= bit & keep;
    c->pc += 1;
    c->cycles += 1;
    return EXEC_OK;
}

void rv32_disasm(u32 w, Buf *b) {
    RvDec d = decode(w);
    switch (classify(d)) {
    case K_ADDI:
        buf_s(b, "addi "); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, k_regs[d.rs1]);
        buf_s(b, ", "); buf_i(b, d.imm_i); break;
    case K_ADD: case K_SUB:
        buf_s(b, classify(d) == K_ADD ? "add " : "sub ");
        buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, k_regs[d.rs1]); buf_s(b, ", "); buf_s(b, k_regs[d.rs2]); break;
    default:
        buf_s(b, ".word "); buf_hex(b, w, 8); break;
    }
}
