/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Switch dispatch over the isa enum. Add a case per new ISA file. */
#include "isa.h"

static const IsaOp k_no_op = { "?", "", "", 0, {0, 0, 0}, 0, 0, 0 };

const char *isa_name(u32 isa) { switch (isa) { case ISA_RV32: return "RV32I"; default: return "?"; } }
u32 isa_reg_count(u32 isa) { switch (isa) { case ISA_RV32: return 32; default: return 0; } }
const char *isa_reg_name(u32 isa, u32 r) { switch (isa) { case ISA_RV32: return rv32_reg_name(r); default: return "?"; } }
const char *isa_reg_abi(u32 isa, u32 r) { switch (isa) { case ISA_RV32: return rv32_reg_abi(r); default: return "?"; } }
const char *isa_csr_name(u32 isa, u32 idx) { switch (isa) { case ISA_RV32: return rv32_csr_name(idx); default: return "?"; } }
u32 isa_insn_bytes(u32 isa) { switch (isa) { case ISA_RV32: return 4; default: return 4; } }
u32 isa_op_count(u32 isa) { switch (isa) { case ISA_RV32: return rv32_op_count(); default: return 0; } }
const IsaOp *isa_op(u32 isa, u32 op) {
    switch (isa) {
    case ISA_RV32: return op < rv32_op_count() ? rv32_op(op) : &k_no_op;
    default: return &k_no_op;
    }
}
u32 isa_encode(u32 isa, const Line *ln) { return isa_encode_at(isa, ln, 0); }
u32 isa_encode_at(u32 isa, const Line *ln, u32 pc_line) {
    switch (isa) { case ISA_RV32: return rv32_encode_at(ln, pc_line); default: return 0; }
}
u32 isa_execute(u32 isa, Cpu *c, u32 w) { switch (isa) { case ISA_RV32: return rv32_execute(c, w); default: return EXEC_ILLEGAL; } }
void isa_disasm(u32 isa, u32 w, Buf *out) {
    switch (isa) { case ISA_RV32: rv32_disasm(w, out); break; default: buf_s(out, "?"); break; }
}
