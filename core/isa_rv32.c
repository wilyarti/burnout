/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* RV32I + teaching SIMD (custom-0 0x0B) + Zicsr (0x73) + simplified MMIO.
 * Real 32-bit encodings throughout so Chapter 3 and the machine-code builder
 * inspect and build actual RISC-V machine words. */
#include "isa.h"

static const char *const k_regs[32] = {
    "x0","x1","x2","x3","x4","x5","x6","x7","x8","x9","x10","x11","x12","x13","x14","x15",
    "x16","x17","x18","x19","x20","x21","x22","x23","x24","x25","x26","x27","x28","x29","x30","x31"
};
static const char *const k_abi[32] = {
    "zero","ra","sp","gp","tp","t0","t1","t2","s0","s1","a0","a1","a2","a3","a4","a5",
    "a6","a7","s2","s3","s4","s5","s6","s7","s8","s9","s10","s11","t3","t4","t5","t6"
};
static const char *const k_vregs[MAX_VREGS] = { "v0", "v1", "v2", "v3" };
static const char *const k_csrs[5] = { "mtvec", "mstatus", "mie", "mcause", "mepc" };
static const u32 k_csr_addr[5] = { 0x305u, 0x300u, 0x304u, 0x342u, 0x341u };

enum {
    /* Chapter 1 (keep indices 0..4 stable for saved programs) */
    RV_LI, RV_ADDI, RV_ADD, RV_SUB, RV_MV,
    /* Chapter 2: branches & jumps */
    RV_BEQ, RV_BNE, RV_BLT, RV_BGE, RV_J, RV_JAL, RV_JALR,
    /* Chapter 3: upper immediate */
    RV_LUI,
    /* Chapter 4: ALU logic, shifts, compares */
    RV_AND, RV_OR, RV_XOR, RV_ANDI, RV_ORI, RV_XORI,
    RV_SLL, RV_SRL, RV_SRA, RV_SLLI, RV_SRLI, RV_SRAI,
    RV_SLT, RV_SLTU, RV_SLTI, RV_SLTIU,
    /* Chapter 5: RAM, stack & calls */
    RV_LW, RV_SW, RV_LH, RV_SH, RV_LB, RV_LBU, RV_SB, RV_CALL, RV_RET,
    /* Chapter 6: teaching SIMD (custom-0 opcode 0x0B, 4x i16 lanes) */
    RV_VLD, RV_VST, RV_VADD, RV_VQADD, RV_VMASK, RV_VSEL, RV_VHSUM, RV_VDEINT, RV_VMAC,
    /* Chapter 8: CSRs & interrupt return */
    RV_CSRRW, RV_CSRRS, RV_MRET,
    RV_OPS
};

#define R OPK_REG
#define I OPK_IMM
#define L OPK_LABEL
#define V OPK_VREG
#define C OPK_CSR

static const IsaOp k_ops[RV_OPS] = {
    /* Ch 1 */
    { "li",     "rd, imm",      "load immediate. Pseudo-op, really: addi rd, x0, imm", 2, {R, I, 0}, OPC_LOADIMM, -2048, 2047 },
    { "addi",   "rd, rs1, imm", "rd = rs1 + imm (imm is 12 bits: -2048..2047)",        3, {R, R, I}, OPC_ADDIMM,  -2048, 2047 },
    { "add",    "rd, rs1, rs2", "rd = rs1 + rs2",                                       3, {R, R, R}, OPC_ADD,     0, 0 },
    { "sub",    "rd, rs1, rs2", "rd = rs1 - rs2",                                       3, {R, R, R}, OPC_SUB,     0, 0 },
    { "mv",     "rd, rs1",      "copy. Pseudo-op, really: addi rd, rs1, 0",             2, {R, R, 0}, OPC_MOVE,    0, 0 },
    /* Ch 2 */
    { "beq",    "rs1, rs2, lbl","branch if rs1 == rs2 (taken = 2 cycles)",              3, {R, R, L}, OPC_BRANCH_EQ, 0, 0 },
    { "bne",    "rs1, rs2, lbl","branch if rs1 != rs2 (taken = 2 cycles)",              3, {R, R, L}, OPC_BRANCH_EQ, 0, 0 },
    { "blt",    "rs1, rs2, lbl","branch if rs1 < rs2 (signed, taken = 2 cycles)",       3, {R, R, L}, OPC_BRANCH_LT, 0, 0 },
    { "bge",    "rs1, rs2, lbl","branch if rs1 >= rs2 (signed, taken = 2 cycles)",      3, {R, R, L}, OPC_BRANCH_LT, 0, 0 },
    { "j",      "lbl",          "jump to label. Pseudo-op: jal x0, offset (2 cycles)",  1, {L, 0, 0}, OPC_JUMP,    0, 0 },
    { "jal",    "rd, lbl",      "jump and save return address in rd (2 cycles)",        2, {R, L, 0}, OPC_JUMP,    0, 0 },
    { "jalr",   "rd, rs1, imm", "jump to rs1 + imm, save return in rd (2 cycles)",      3, {R, R, I}, OPC_JUMP,    -2048, 2047 },
    /* Ch 3 */
    { "lui",    "rd, imm",      "load upper 20 bits: rd = imm << 12",                   2, {R, I, 0}, OPC_LUI,     0, 1048575 },
    /* Ch 4 */
    { "and",    "rd, rs1, rs2", "bitwise AND: rd = rs1 & rs2",                          3, {R, R, R}, OPC_LOGIC,   0, 0 },
    { "or",     "rd, rs1, rs2", "bitwise OR: rd = rs1 | rs2",                           3, {R, R, R}, OPC_LOGIC,   0, 0 },
    { "xor",    "rd, rs1, rs2", "bitwise XOR: rd = rs1 ^ rs2",                          3, {R, R, R}, OPC_LOGIC,   0, 0 },
    { "andi",   "rd, rs1, imm", "bitwise AND with 12-bit immediate",                    3, {R, R, I}, OPC_LOGICIMM,-2048, 2047 },
    { "ori",    "rd, rs1, imm", "bitwise OR with 12-bit immediate",                     3, {R, R, I}, OPC_LOGICIMM,-2048, 2047 },
    { "xori",   "rd, rs1, imm", "bitwise XOR with 12-bit immediate",                    3, {R, R, I}, OPC_LOGICIMM,-2048, 2047 },
    { "sll",    "rd, rs1, rs2", "shift left logical by rs2[4:0]",                       3, {R, R, R}, OPC_SHIFT,   0, 0 },
    { "srl",    "rd, rs1, rs2", "shift right logical (0-fill) by rs2[4:0]",             3, {R, R, R}, OPC_SHIFT,   0, 0 },
    { "sra",    "rd, rs1, rs2", "shift right arithmetic (sign-fill) by rs2[4:0]",       3, {R, R, R}, OPC_SHIFT,   0, 0 },
    { "slli",   "rd, rs1, imm", "shift left by imm (doubles per step)",                 3, {R, R, I}, OPC_SHIFTIMM,0, 31 },
    { "srli",   "rd, rs1, imm", "shift right logical by imm (halves unsigned)",         3, {R, R, I}, OPC_SHIFTIMM,0, 31 },
    { "srai",   "rd, rs1, imm", "shift right arithmetic by imm (keeps sign)",           3, {R, R, I}, OPC_SHIFTIMM,0, 31 },
    { "slt",    "rd, rs1, rs2", "rd = 1 if signed rs1 < rs2 else 0",                    3, {R, R, R}, OPC_CMP,     0, 0 },
    { "sltu",   "rd, rs1, rs2", "rd = 1 if unsigned rs1 < rs2 else 0",                  3, {R, R, R}, OPC_CMP,     0, 0 },
    { "slti",   "rd, rs1, imm", "rd = 1 if signed rs1 < imm else 0",                    3, {R, R, I}, OPC_CMP,     -2048, 2047 },
    { "sltiu",  "rd, rs1, imm", "rd = 1 if unsigned rs1 < imm else 0",                  3, {R, R, I}, OPC_CMP,     -2048, 2047 },
    /* Ch 5 */
    { "lw",     "rd, rs1, imm", "load 32-bit word from RAM[rs1 + imm] (3 cycles)",      3, {R, R, I}, OPC_LOAD,    -2048, 2047 },
    { "sw",     "rs2, rs1, imm","store 32-bit word rs2 to RAM[rs1 + imm] (3 cycles)",   3, {R, R, I}, OPC_STORE,   -2048, 2047 },
    { "lh",     "rd, rs1, imm", "load signed 16-bit halfword from RAM (3 cycles)",      3, {R, R, I}, OPC_LOAD,    -2048, 2047 },
    { "sh",     "rs2, rs1, imm","store 16-bit halfword to RAM (3 cycles)",              3, {R, R, I}, OPC_STORE,   -2048, 2047 },
    { "lb",     "rd, rs1, imm", "load signed byte from RAM[rs1 + imm] (3 cycles)",      3, {R, R, I}, OPC_LOAD,    -2048, 2047 },
    { "lbu",    "rd, rs1, imm", "load unsigned byte from RAM[rs1 + imm] (3 cycles)",    3, {R, R, I}, OPC_LOAD,    -2048, 2047 },
    { "sb",     "rs2, rs1, imm","store low byte of rs2 to RAM[rs1 + imm] (3 cycles)",   3, {R, R, I}, OPC_STORE,   -2048, 2047 },
    { "call",   "lbl",          "call function. Pseudo-op: jal x1, offset (2 cycles)",  1, {L, 0, 0}, OPC_CALL,    0, 0 },
    { "ret",    "",             "return from function. Pseudo-op: jalr x0, x1, 0",      0, {0, 0, 0}, OPC_CALL,    0, 0 },
    /* Ch 6: SIMD (custom-0 0x0B; maps to ESP32-P4 PIE / NEON / RVV / WASM SIMD128) */
    { "vld",    "vd, rs1, imm", "load 4x16-bit lanes from RAM[rs1 + imm] (3 cycles)",   3, {V, R, I}, OPC_SIMD_MEM,-2048, 2047 },
    { "vst",    "vs, rs1, imm", "store 4x16-bit lanes to RAM[rs1 + imm] (3 cycles)",    3, {V, R, I}, OPC_SIMD_MEM,-2048, 2047 },
    { "vadd",   "vd, vs1, vs2", "add 4 lanes in parallel (wraps on overflow)",          3, {V, V, V}, OPC_SIMD_ALU,0, 0 },
    { "vqadd",  "vd, vs1, vs2", "saturating add 4 lanes (clips at +/-32767 for audio)", 3, {V, V, V}, OPC_SIMD_ALU,0, 0 },
    { "vmask",  "vd, vs1, vs2", "lane mask: -1 where vs1 > vs2, else 0",                3, {V, V, V}, OPC_SIMD_ALU,0, 0 },
    { "vsel",   "vd, vs1, vs2", "select per lane: vd[i] ? vs1[i] : vs2[i]",             3, {V, V, V}, OPC_SIMD_ALU,0, 0 },
    { "vhsum",  "rd, vs1",      "horizontal sum: rd = sum of all 4 lanes of vs1",       2, {R, V, 0}, OPC_SIMD_ALU,0, 0 },
    { "vdeint", "vd, vs1, vs2", "de-interleave stereo L/R into vd (L) and vd^1 (R)",    3, {V, V, V}, OPC_SIMD_ALU,0, 0 },
    { "vmac",   "rd, vs1, vs2", "dot product: rd += sum(vs1[i] * vs2[i]) (4-tap FIR)",  3, {R, V, V}, OPC_SIMD_ALU,0, 0 },
    /* Ch 8: CSRs & interrupts */
    { "csrrw",  "rd, csr, rs1", "read CSR into rd, write rs1 into CSR",                 3, {R, C, R}, OPC_CSR,     0, 0 },
    { "csrrs",  "rd, csr, rs1", "read CSR into rd, set bits from rs1 in CSR",           3, {R, C, R}, OPC_CSR,     0, 0 },
    { "mret",   "",             "return from interrupt to mepc and re-enable MIE",      0, {0, 0, 0}, OPC_CSR,     0, 0 },
};
#undef R
#undef I
#undef L
#undef V
#undef C

const char *rv32_reg_name(u32 r) { return k_regs[r & 31u]; }
const char *rv32_reg_abi(u32 r) { return k_abi[r & 31u]; }
const char *rv32_csr_name(u32 idx) { return idx < 5u ? k_csrs[idx] : "mtvec"; }
u32 rv32_op_count(void) { return RV_OPS; }
const IsaOp *rv32_op(u32 op) { return &k_ops[op]; }

/* Portable arithmetic right shift (no implementation-defined signed shift). */
static u32 asr32(u32 v, u32 sh) {
    sh &= 31u;
    if (!sh) return v;
    u32 res = v >> sh;
    if (v & 0x80000000u) res |= (~0u) << (32u - sh);
    return res;
}
static i32 sext(u32 v, u32 bits) {
    u32 mask = 1u << (bits - 1u);
    return (i32)((v ^ mask) - mask);
}

/* Encoders */
static u32 enc_i(u32 op, u32 f3, u32 rd, u32 rs1, i32 imm) {
    return (((u32)imm & 0xfffu) << 20) | ((rs1 & 31u) << 15) | ((f3 & 7u) << 12) | ((rd & 31u) << 7) | (op & 0x7fu);
}
static u32 enc_r(u32 op, u32 f7, u32 f3, u32 rd, u32 rs1, u32 rs2) {
    return ((f7 & 0x7fu) << 25) | ((rs2 & 31u) << 20) | ((rs1 & 31u) << 15) | ((f3 & 7u) << 12) | ((rd & 31u) << 7) | (op & 0x7fu);
}
static u32 enc_s(u32 op, u32 f3, u32 rs1, u32 rs2, i32 imm) {
    u32 u = (u32)imm & 0xfffu;
    return ((u >> 5) << 25) | ((rs2 & 31u) << 20) | ((rs1 & 31u) << 15) | ((f3 & 7u) << 12) | ((u & 0x1fu) << 7) | (op & 0x7fu);
}
static u32 enc_b(u32 f3, u32 rs1, u32 rs2, i32 off) {
    u32 u = (u32)off;
    return (((u >> 12) & 1u) << 31) | (((u >> 5) & 0x3fu) << 25) | ((rs2 & 31u) << 20)
         | ((rs1 & 31u) << 15) | ((f3 & 7u) << 12) | (((u >> 1) & 0xfu) << 8) | (((u >> 11) & 1u) << 7) | 0x63u;
}
static u32 enc_u(u32 op, u32 rd, u32 imm20) {
    return ((imm20 & 0xfffffu) << 12) | ((rd & 31u) << 7) | (op & 0x7fu);
}
static u32 enc_j(u32 rd, i32 off) {
    u32 u = (u32)off;
    return (((u >> 20) & 1u) << 31) | (((u >> 1) & 0x3ffu) << 21) | (((u >> 11) & 1u) << 20)
         | (((u >> 12) & 0xffu) << 12) | ((rd & 31u) << 7) | 0x6fu;
}

u32 rv32_encode_at(const Line *l, u32 pc_line) {
    u32 a0 = (u32)l->arg[0], a1 = (u32)l->arg[1], a2 = (u32)l->arg[2];
    switch (l->op) {
    case RV_LI:     return enc_i(0x13u, 0, a0, 0, l->arg[1]);
    case RV_ADDI:   return enc_i(0x13u, 0, a0, a1, l->arg[2]);
    case RV_ADD:    return enc_r(0x33u, 0x00u, 0, a0, a1, a2);
    case RV_SUB:    return enc_r(0x33u, 0x20u, 0, a0, a1, a2);
    case RV_MV:     return enc_i(0x13u, 0, a0, a1, 0);

    case RV_BEQ:    return enc_b(0, a0, a1, (l->arg[2] - (i32)pc_line) * 4);
    case RV_BNE:    return enc_b(1, a0, a1, (l->arg[2] - (i32)pc_line) * 4);
    case RV_BLT:    return enc_b(4, a0, a1, (l->arg[2] - (i32)pc_line) * 4);
    case RV_BGE:    return enc_b(5, a0, a1, (l->arg[2] - (i32)pc_line) * 4);
    case RV_J:      return enc_j(0, (l->arg[0] - (i32)pc_line) * 4);
    case RV_JAL:    return enc_j(a0, (l->arg[1] - (i32)pc_line) * 4);
    case RV_JALR:   return enc_i(0x67u, 0, a0, a1, l->arg[2]);

    case RV_LUI:    return enc_u(0x37u, a0, a1);

    case RV_AND:    return enc_r(0x33u, 0x00u, 7, a0, a1, a2);
    case RV_OR:     return enc_r(0x33u, 0x00u, 6, a0, a1, a2);
    case RV_XOR:    return enc_r(0x33u, 0x00u, 4, a0, a1, a2);
    case RV_ANDI:   return enc_i(0x13u, 7, a0, a1, l->arg[2]);
    case RV_ORI:    return enc_i(0x13u, 6, a0, a1, l->arg[2]);
    case RV_XORI:   return enc_i(0x13u, 4, a0, a1, l->arg[2]);
    case RV_SLL:    return enc_r(0x33u, 0x00u, 1, a0, a1, a2);
    case RV_SRL:    return enc_r(0x33u, 0x00u, 5, a0, a1, a2);
    case RV_SRA:    return enc_r(0x33u, 0x20u, 5, a0, a1, a2);
    case RV_SLLI:   return enc_i(0x13u, 1, a0, a1, (i32)(a2 & 31u));
    case RV_SRLI:   return enc_i(0x13u, 5, a0, a1, (i32)(a2 & 31u));
    case RV_SRAI:   return enc_i(0x13u, 5, a0, a1, (i32)(0x400u | (a2 & 31u)));
    case RV_SLT:    return enc_r(0x33u, 0x00u, 2, a0, a1, a2);
    case RV_SLTU:   return enc_r(0x33u, 0x00u, 3, a0, a1, a2);
    case RV_SLTI:   return enc_i(0x13u, 2, a0, a1, l->arg[2]);
    case RV_SLTIU:  return enc_i(0x13u, 3, a0, a1, l->arg[2]);

    case RV_LW:     return enc_i(0x03u, 2, a0, a1, l->arg[2]);
    case RV_SW:     return enc_s(0x23u, 2, a1, a0, l->arg[2]);
    case RV_LH:     return enc_i(0x03u, 1, a0, a1, l->arg[2]);
    case RV_SH:     return enc_s(0x23u, 1, a1, a0, l->arg[2]);
    case RV_LB:     return enc_i(0x03u, 0, a0, a1, l->arg[2]);
    case RV_LBU:    return enc_i(0x03u, 4, a0, a1, l->arg[2]);
    case RV_SB:     return enc_s(0x23u, 0, a1, a0, l->arg[2]);
    case RV_CALL:   return enc_j(1, (l->arg[0] - (i32)pc_line) * 4);
    case RV_RET:    return enc_i(0x67u, 0, 0, 1, 0);

    case RV_VLD:    return enc_i(0x0bu, 0, a0 & 3u, a1, l->arg[2]);
    case RV_VST:    return enc_s(0x0bu, 1, a1, a0 & 3u, l->arg[2]);
    case RV_VADD:   return enc_r(0x0bu, 0x00u, 2, a0 & 3u, a1 & 3u, a2 & 3u);
    case RV_VQADD:  return enc_r(0x0bu, 0x01u, 2, a0 & 3u, a1 & 3u, a2 & 3u);
    case RV_VMASK:  return enc_r(0x0bu, 0x00u, 3, a0 & 3u, a1 & 3u, a2 & 3u);
    case RV_VSEL:   return enc_r(0x0bu, 0x01u, 3, a0 & 3u, a1 & 3u, a2 & 3u);
    case RV_VHSUM:  return enc_r(0x0bu, 0x00u, 4, a0, a1 & 3u, 0);
    case RV_VDEINT: return enc_r(0x0bu, 0x00u, 5, a0 & 3u, a1 & 3u, a2 & 3u);
    case RV_VMAC:   return enc_r(0x0bu, 0x00u, 6, a0, a1 & 3u, a2 & 3u);

    case RV_CSRRW:  return enc_i(0x73u, 1, a0, a2, (i32)k_csr_addr[a1 < 5u ? a1 : 0]);
    case RV_CSRRS:  return enc_i(0x73u, 2, a0, a2, (i32)k_csr_addr[a1 < 5u ? a1 : 0]);
    case RV_MRET:   return 0x30200073u;
    default:        return 0;
    }
}

/* Decoder */
typedef struct {
    u32 opcode, rd, f3, rs1, rs2, f7, csr;
    i32 imm_i, imm_s, imm_b, imm_j;
    u32 imm_u;
} RvDec;

static RvDec decode(u32 w) {
    RvDec d;
    d.opcode = w & 0x7fu;
    d.rd  = (w >> 7) & 31u;
    d.f3  = (w >> 12) & 7u;
    d.rs1 = (w >> 15) & 31u;
    d.rs2 = (w >> 20) & 31u;
    d.f7  = w >> 25;
    d.csr = w >> 20;
    d.imm_i = sext(w >> 20, 12);
    d.imm_s = sext(((w >> 25) << 5) | ((w >> 7) & 0x1fu), 12);
    d.imm_b = sext((((w >> 31) & 1u) << 12) | (((w >> 7) & 1u) << 11) | (((w >> 25) & 0x3fu) << 5) | (((w >> 8) & 0xfu) << 1), 13);
    d.imm_j = sext((((w >> 31) & 1u) << 20) | (((w >> 12) & 0xffu) << 12) | (((w >> 20) & 1u) << 11) | (((w >> 21) & 0x3ffu) << 1), 21);
    d.imm_u = w & 0xfffff000u;
    return d;
}

static void write_rd(Cpu *c, u32 rd, u32 v) {
    u32 keep = 0u - (u32)(rd != 0);
    u32 bit = 1u << rd;
    c->x[rd] = v & keep;
    c->changed   = bit & keep;
    c->discarded = bit & ~keep;
    c->written  |= bit & keep;
    if (rd == 2u && (c->min_sp == 0 || c->x[2] < c->min_sp)) c->min_sp = c->x[2];
}

/* Map ESP32-P4-like addresses (0x6000xxxx) and compact teaching addresses (0x400..0x420) to MMIO slots. */
static u32 mmio_slot(u32 addr) {
    if (addr == 0x400u || addr == 0x60004000u) return 1; /* GPIO_OUT */
    if (addr == 0x404u || addr == 0x60004004u) return 2; /* GPIO_IN */
    if (addr == 0x408u || addr == 0x60008000u) return 3; /* TIMG_CNT */
    if (addr == 0x40cu || addr == 0x60008004u) return 4; /* TIMG_CMP */
    if (addr == 0x410u || addr == 0x60000000u) return 5; /* UART_TX */
    if (addr == 0x414u || addr == 0x60000004u) return 6; /* UART_RX */
    if (addr == 0x418u || addr == 0x60000008u) return 7; /* UART_STAT */
    if (addr == 0x41cu || addr == 0x6000c000u) return 8; /* DAC_FIFO */
    if (addr == 0x420u || addr == 0x60008008u) return 9; /* TIMG_CLR */
    return 0;
}

static u32 mem_read32(Cpu *c, u32 addr, u32 *out) {
    u32 slot = mmio_slot(addr);
    if (slot) {
        Mmio *m = &c->mmio;
        switch (slot) {
        case 1: *out = m->gpio_out; return EXEC_OK;
        case 2:
            if (m->btn_len) {
                u32 idx = m->btn_pos < m->btn_len ? m->btn_pos++ : m->btn_len - 1u;
                m->gpio_in = m->btn_seq[idx];
            }
            *out = m->gpio_in; return EXEC_OK;
        case 3: *out = m->timer_cnt; return EXEC_OK;
        case 4: *out = m->timer_cmp; return EXEC_OK;
        case 6:
            if (m->uart_rx_pos < m->uart_rx_n) *out = m->uart_rx[m->uart_rx_pos++];
            else *out = 0;
            return EXEC_OK;
        case 7: *out = (m->uart_rx_pos < m->uart_rx_n) ? 1u : 0u; return EXEC_OK;
        default: *out = 0; return EXEC_OK;
        }
    }
    if (addr + 4u > CPU_RAM_SIZE) return EXEC_FAULT;
    *out = (u32)c->ram[addr] | ((u32)c->ram[addr + 1] << 8) | ((u32)c->ram[addr + 2] << 16) | ((u32)c->ram[addr + 3] << 24);
    return EXEC_OK;
}

static u32 mem_write32(Cpu *c, u32 addr, u32 v) {
    u32 slot = mmio_slot(addr);
    if (slot) {
        Mmio *m = &c->mmio;
        switch (slot) {
        case 1: m->gpio_out = v & 0xffu; return EXEC_OK;
        case 4: m->timer_cmp = v; return EXEC_OK;
        case 5: if (m->uart_tx_n < FIFO_CAP) m->uart_tx[m->uart_tx_n++] = (u8)(v & 0xffu); return EXEC_OK;
        case 8: if (m->dac_n < FIFO_CAP) m->dac_fifo[m->dac_n++] = (i16)(v & 0xffffu); return EXEC_OK;
        case 9: m->timer_cnt = 0; m->timer_irq = 0; m->timer_cmp = 0; return EXEC_OK;
        default: return EXEC_OK;
        }
    }
    if (addr + 4u > CPU_RAM_SIZE) return EXEC_FAULT;
    c->ram[addr]     = (u8)(v & 0xffu);
    c->ram[addr + 1] = (u8)((v >> 8) & 0xffu);
    c->ram[addr + 2] = (u8)((v >> 16) & 0xffu);
    c->ram[addr + 3] = (u8)((v >> 24) & 0xffu);
    c->mem_addr = addr; c->mem_len = 4;
    return EXEC_OK;
}

static u32 *csr_ptr(Cpu *c, u32 addr) {
    switch (addr) {
    case 0x305u: return &c->csr.mtvec;
    case 0x300u: return &c->csr.mstatus;
    case 0x304u: return &c->csr.mie;
    case 0x342u: return &c->csr.mcause;
    case 0x341u: return &c->csr.mepc;
    default:     return 0;
    }
}

static i16 sat16(i32 v) { return v > 32767 ? 32767 : v < -32768 ? -32768 : (i16)v; }

u32 rv32_execute(Cpu *c, u32 w) {
    RvDec d = decode(w);
    c->changed = 0; c->discarded = 0; c->vchanged = 0; c->branched = 0; c->mem_len = 0; c->irq_just_fired = 0;
    u32 add_cyc = 1u;
    u32 next_pc = c->pc + 1u;

    switch (d.opcode) {
    case 0x13u: { /* I-type ALU */
        u32 s1 = c->x[d.rs1], v = 0;
        switch (d.f3) {
        case 0: v = s1 + (u32)d.imm_i; break;
        case 2: v = ((i32)s1 < d.imm_i) ? 1u : 0u; break;
        case 3: v = (s1 < (u32)d.imm_i) ? 1u : 0u; break;
        case 4: v = s1 ^ (u32)d.imm_i; break;
        case 6: v = s1 | (u32)d.imm_i; break;
        case 7: v = s1 & (u32)d.imm_i; break;
        case 1: if (d.f7 != 0x00u) return EXEC_ILLEGAL; v = s1 << (d.rs2 & 31u); break;
        case 5:
            if (d.f7 == 0x00u) v = s1 >> (d.rs2 & 31u);
            else if (d.f7 == 0x20u) v = asr32(s1, d.rs2 & 31u);
            else return EXEC_ILLEGAL;
            break;
        default: return EXEC_ILLEGAL;
        }
        write_rd(c, d.rd, v);
        break;
    }
    case 0x33u: { /* R-type ALU */
        u32 s1 = c->x[d.rs1], s2 = c->x[d.rs2], v = 0;
        if (d.f7 == 0x00u) {
            switch (d.f3) {
            case 0: v = s1 + s2; break;
            case 1: v = s1 << (s2 & 31u); break;
            case 2: v = ((i32)s1 < (i32)s2) ? 1u : 0u; break;
            case 3: v = (s1 < s2) ? 1u : 0u; break;
            case 4: v = s1 ^ s2; break;
            case 5: v = s1 >> (s2 & 31u); break;
            case 6: v = s1 | s2; break;
            case 7: v = s1 & s2; break;
            default: return EXEC_ILLEGAL;
            }
        } else if (d.f7 == 0x20u) {
            if (d.f3 == 0) v = s1 - s2;
            else if (d.f3 == 5) v = asr32(s1, s2 & 31u);
            else return EXEC_ILLEGAL;
        } else return EXEC_ILLEGAL;
        write_rd(c, d.rd, v);
        break;
    }
    case 0x37u: /* LUI */
        write_rd(c, d.rd, d.imm_u);
        break;
    case 0x63u: { /* B-type branches */
        u32 s1 = c->x[d.rs1], s2 = c->x[d.rs2], take = 0;
        switch (d.f3) {
        case 0: take = (s1 == s2); break;
        case 1: take = (s1 != s2); break;
        case 4: take = ((i32)s1 < (i32)s2); break;
        case 5: take = ((i32)s1 >= (i32)s2); break;
        default: return EXEC_ILLEGAL;
        }
        if (take) {
            i32 tgt = (i32)c->pc + d.imm_b / 4;
            if (tgt < 0) return EXEC_FAULT;
            next_pc = (u32)tgt;
            c->branched = 1;
            add_cyc = 2u; /* documented: taken branch = 2 cycles */
        }
        break;
    }
    case 0x6fu: { /* JAL */
        write_rd(c, d.rd, (c->pc + 1u) * 4u);
        i32 tgt = (i32)c->pc + d.imm_j / 4;
        if (tgt < 0) return EXEC_FAULT;
        next_pc = (u32)tgt;
        c->branched = 1;
        add_cyc = 2u;
        break;
    }
    case 0x67u: { /* JALR */
        if (d.f3 != 0) return EXEC_ILLEGAL;
        u32 target_byte = (c->x[d.rs1] + (u32)d.imm_i) & ~1u;
        if (target_byte & 3u) return EXEC_MISALIGNED;
        write_rd(c, d.rd, (c->pc + 1u) * 4u);
        next_pc = target_byte / 4u;
        c->branched = 1;
        add_cyc = 2u;
        break;
    }
    case 0x03u: { /* Loads */
        u32 addr = c->x[d.rs1] + (u32)d.imm_i, v = 0;
        add_cyc = 3u;
        if (d.f3 == 2) {
            if (addr & 3u) return EXEC_MISALIGNED;
            u32 rc = mem_read32(c, addr, &v);
            if (rc != EXEC_OK) return rc;
        } else if (d.f3 == 1) {
            if (addr & 1u) return EXEC_MISALIGNED;
            if (addr + 2u > CPU_RAM_SIZE) return EXEC_FAULT;
            u32 raw = (u32)c->ram[addr] | ((u32)c->ram[addr + 1] << 8);
            v = (u32)sext(raw, 16);
        } else if (d.f3 == 0 || d.f3 == 4) {
            if (addr >= CPU_RAM_SIZE) return EXEC_FAULT;
            v = d.f3 == 0 ? (u32)sext(c->ram[addr], 8) : (u32)c->ram[addr];
        } else return EXEC_ILLEGAL;
        write_rd(c, d.rd, v);
        break;
    }
    case 0x23u: { /* Stores */
        u32 addr = c->x[d.rs1] + (u32)d.imm_s, v = c->x[d.rs2];
        add_cyc = 3u;
        if (d.f3 == 2) {
            if (addr & 3u) return EXEC_MISALIGNED;
            u32 rc = mem_write32(c, addr, v);
            if (rc != EXEC_OK) return rc;
        } else if (d.f3 == 1) {
            if (addr & 1u) return EXEC_MISALIGNED;
            if (addr + 2u > CPU_RAM_SIZE) return EXEC_FAULT;
            c->ram[addr] = (u8)(v & 0xffu); c->ram[addr + 1] = (u8)((v >> 8) & 0xffu);
            c->mem_addr = addr; c->mem_len = 2;
        } else if (d.f3 == 0) {
            if (addr >= CPU_RAM_SIZE) return EXEC_FAULT;
            c->ram[addr] = (u8)(v & 0xffu);
            c->mem_addr = addr; c->mem_len = 1;
        } else return EXEC_ILLEGAL;
        break;
    }
    case 0x0bu: { /* Custom-0: Chapter 6 SIMD (4x i16 lanes) */
        u32 vd = d.rd & 3u, vs1 = d.rs1 & 3u, vs2 = d.rs2 & 3u;
        switch (d.f3) {
        case 0: { /* vld vd, rs1, imm */
            u32 addr = c->x[d.rs1] + (u32)d.imm_i;
            if (addr & 1u) return EXEC_MISALIGNED;
            if (addr + 8u > CPU_RAM_SIZE) return EXEC_FAULT;
            for (u32 i = 0; i < MAX_VLANE; ++i)
                c->v[vd][i] = (i16)((u16)c->ram[addr + i * 2] | ((u16)c->ram[addr + i * 2 + 1] << 8));
            c->vchanged = 1u << vd;
            add_cyc = 3u;
            break;
        }
        case 1: { /* vst vs2, rs1, imm */
            u32 addr = c->x[d.rs1] + (u32)d.imm_s;
            if (addr & 1u) return EXEC_MISALIGNED;
            if (addr + 8u > CPU_RAM_SIZE) return EXEC_FAULT;
            for (u32 i = 0; i < MAX_VLANE; ++i) {
                u16 raw = (u16)c->v[vs2][i];
                c->ram[addr + i * 2] = (u8)(raw & 0xffu);
                c->ram[addr + i * 2 + 1] = (u8)(raw >> 8);
            }
            c->mem_addr = addr; c->mem_len = 8;
            add_cyc = 3u;
            break;
        }
        case 2: /* vadd / vqadd */
            for (u32 i = 0; i < MAX_VLANE; ++i) {
                i32 sum = (i32)c->v[vs1][i] + (i32)c->v[vs2][i];
                c->v[vd][i] = d.f7 ? sat16(sum) : (i16)(sum & 0xffff);
            }
            c->vchanged = 1u << vd;
            break;
        case 3: /* vmask / vsel */
            if (!d.f7) {
                for (u32 i = 0; i < MAX_VLANE; ++i) c->v[vd][i] = c->v[vs1][i] > c->v[vs2][i] ? -1 : 0;
            } else {
                for (u32 i = 0; i < MAX_VLANE; ++i) c->v[vd][i] = c->v[vd][i] ? c->v[vs1][i] : c->v[vs2][i];
            }
            c->vchanged = 1u << vd;
            break;
        case 4: { /* vhsum rd, vs1 */
            i32 s = 0;
            for (u32 i = 0; i < MAX_VLANE; ++i) s += c->v[vs1][i];
            write_rd(c, d.rd, (u32)s);
            break;
        }
        case 5: { /* vdeint vd, vs1, vs2 */
            i16 a[4], b[4];
            for (u32 i = 0; i < 4; ++i) { a[i] = c->v[vs1][i]; b[i] = c->v[vs2][i]; }
            u32 vd2 = vd ^ 1u;
            c->v[vd][0] = a[0]; c->v[vd][1] = a[2]; c->v[vd][2] = b[0]; c->v[vd][3] = b[2];
            c->v[vd2][0] = a[1]; c->v[vd2][1] = a[3]; c->v[vd2][2] = b[1]; c->v[vd2][3] = b[3];
            c->vchanged = (1u << vd) | (1u << vd2);
            break;
        }
        case 6: { /* vmac rd, vs1, vs2 */
            i32 acc = (i32)c->x[d.rd];
            for (u32 i = 0; i < MAX_VLANE; ++i) acc += (i32)c->v[vs1][i] * (i32)c->v[vs2][i];
            write_rd(c, d.rd, (u32)acc);
            break;
        }
        default: return EXEC_ILLEGAL;
        }
        break;
    }
    case 0x73u: { /* SYSTEM: CSRRW / CSRRS / MRET */
        if (w == 0x30200073u) { /* mret */
            next_pc = c->csr.mepc / 4u;
            c->csr.mstatus |= 8u; /* re-enable MIE */
            c->csr.in_irq = 0;
            c->branched = 1;
            add_cyc = 2u;
        } else if (d.f3 == 1 || d.f3 == 2) {
            u32 *p = csr_ptr(c, d.csr);
            if (!p) return EXEC_ILLEGAL;
            u32 old = *p, s1 = c->x[d.rs1];
            if (d.f3 == 1) *p = s1;
            else if (d.rs1) *p = old | s1;
            write_rd(c, d.rd, old);
        } else return EXEC_ILLEGAL;
        break;
    }
    default:
        return EXEC_ILLEGAL;
    }

    c->pc = next_pc;
    c->cycles += add_cyc;

    /* Advance deterministic timer and check for machine timer interrupt. */
    c->mmio.timer_cnt += add_cyc;
    if (c->mmio.timer_cmp > 0 && c->mmio.timer_cnt >= c->mmio.timer_cmp) {
        c->mmio.timer_irq = 1;
        if (!c->csr.in_irq && (c->csr.mstatus & 8u) && (c->csr.mie & 128u)) {
            c->csr.mepc = c->pc * 4u;
            c->csr.mcause = 0x80000007u;
            c->csr.mstatus &= ~8u;
            c->csr.in_irq = 1;
            c->csr.irq_count++;
            c->pc = c->csr.mtvec / 4u;
            c->irq_just_fired = 1;
        }
    }
    return EXEC_OK;
}

static const char *csr_name_by_addr(u32 addr) {
    for (u32 i = 0; i < 5u; ++i) if (k_csr_addr[i] == addr) return k_csrs[i];
    return "csr";
}

void rv32_disasm(u32 w, Buf *b) {
    RvDec d = decode(w);
    switch (d.opcode) {
    case 0x13u: {
        const char *m = 0;
        switch (d.f3) {
        case 0: m = "addi "; break;
        case 2: m = "slti "; break;
        case 3: m = "sltiu "; break;
        case 4: m = "xori "; break;
        case 6: m = "ori "; break;
        case 7: m = "andi "; break;
        case 1: if (d.f7 == 0x00u) m = "slli "; break;
        case 5: if (d.f7 == 0x00u) m = "srli "; else if (d.f7 == 0x20u) m = "srai "; break;
        }
        if (!m) break;
        buf_s(b, m); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, k_regs[d.rs1]); buf_s(b, ", ");
        buf_i(b, (d.f3 == 1 || d.f3 == 5) ? (i32)(d.rs2 & 31u) : d.imm_i);
        return;
    }
    case 0x33u: {
        const char *m = 0;
        if (d.f7 == 0x00u) {
            static const char *const k[8] = { "add ","sll ","slt ","sltu ","xor ","srl ","or ","and " };
            m = k[d.f3];
        } else if (d.f7 == 0x20u) {
            if (d.f3 == 0) m = "sub "; else if (d.f3 == 5) m = "sra ";
        }
        if (!m) break;
        buf_s(b, m); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, k_regs[d.rs1]); buf_s(b, ", "); buf_s(b, k_regs[d.rs2]);
        return;
    }
    case 0x37u:
        buf_s(b, "lui "); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_hex(b, w >> 12, 5);
        return;
    case 0x63u: {
        const char *m = d.f3 == 0 ? "beq " : d.f3 == 1 ? "bne " : d.f3 == 4 ? "blt " : d.f3 == 5 ? "bge " : 0;
        if (!m) break;
        buf_s(b, m); buf_s(b, k_regs[d.rs1]); buf_s(b, ", "); buf_s(b, k_regs[d.rs2]); buf_s(b, ", "); buf_i(b, d.imm_b);
        return;
    }
    case 0x6fu:
        buf_s(b, "jal "); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_i(b, d.imm_j);
        return;
    case 0x67u:
        if (d.f3 != 0) break;
        buf_s(b, "jalr "); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, k_regs[d.rs1]); buf_s(b, ", "); buf_i(b, d.imm_i);
        return;
    case 0x03u: {
        const char *m = d.f3 == 0 ? "lb " : d.f3 == 1 ? "lh " : d.f3 == 2 ? "lw " : d.f3 == 4 ? "lbu " : 0;
        if (!m) break;
        buf_s(b, m); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_i(b, d.imm_i); buf_c(b, '('); buf_s(b, k_regs[d.rs1]); buf_c(b, ')');
        return;
    }
    case 0x23u: {
        const char *m = d.f3 == 0 ? "sb " : d.f3 == 1 ? "sh " : d.f3 == 2 ? "sw " : 0;
        if (!m) break;
        buf_s(b, m); buf_s(b, k_regs[d.rs2]); buf_s(b, ", "); buf_i(b, d.imm_s); buf_c(b, '('); buf_s(b, k_regs[d.rs1]); buf_c(b, ')');
        return;
    }
    case 0x0bu: {
        u32 vd = d.rd & 3u, vs1 = d.rs1 & 3u, vs2 = d.rs2 & 3u;
        if (d.f3 == 0) { buf_s(b, "vld "); buf_s(b, k_vregs[vd]); buf_s(b, ", "); buf_i(b, d.imm_i); buf_c(b, '('); buf_s(b, k_regs[d.rs1]); buf_c(b, ')'); return; }
        if (d.f3 == 1) { buf_s(b, "vst "); buf_s(b, k_vregs[vs2]); buf_s(b, ", "); buf_i(b, d.imm_s); buf_c(b, '('); buf_s(b, k_regs[d.rs1]); buf_c(b, ')'); return; }
        if (d.f3 == 2) { buf_s(b, d.f7 ? "vqadd " : "vadd "); buf_s(b, k_vregs[vd]); buf_s(b, ", "); buf_s(b, k_vregs[vs1]); buf_s(b, ", "); buf_s(b, k_vregs[vs2]); return; }
        if (d.f3 == 3) { buf_s(b, d.f7 ? "vsel " : "vmask "); buf_s(b, k_vregs[vd]); buf_s(b, ", "); buf_s(b, k_vregs[vs1]); buf_s(b, ", "); buf_s(b, k_vregs[vs2]); return; }
        if (d.f3 == 4) { buf_s(b, "vhsum "); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, k_vregs[vs1]); return; }
        if (d.f3 == 5) { buf_s(b, "vdeint "); buf_s(b, k_vregs[vd]); buf_s(b, ", "); buf_s(b, k_vregs[vs1]); buf_s(b, ", "); buf_s(b, k_vregs[vs2]); return; }
        if (d.f3 == 6) { buf_s(b, "vmac "); buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, k_vregs[vs1]); buf_s(b, ", "); buf_s(b, k_vregs[vs2]); return; }
        break;
    }
    case 0x73u:
        if (w == 0x30200073u) { buf_s(b, "mret"); return; }
        if (d.f3 == 1 || d.f3 == 2) {
            buf_s(b, d.f3 == 1 ? "csrrw " : "csrrs ");
            buf_s(b, k_regs[d.rd]); buf_s(b, ", "); buf_s(b, csr_name_by_addr(d.csr)); buf_s(b, ", "); buf_s(b, k_regs[d.rs1]);
            return;
        }
        break;
    }
    buf_s(b, ".word "); buf_hex(b, w, 8);
}
