/* BURNOUT: Refresh Library (Player Functions & Macros), Test Bench & Calling-Convention Coach (Issue #61).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, fixed 256-byte stack, real RV32I J-type jal / I-type jalr. */
#include "ref_lib.h"

#define R_X0  0u
#define R_RA  1u
#define R_SP  2u
#define R_GP  3u
#define R_A0  10u
#define R_A1  11u
#define R_A2  12u
#define R_A3  13u

#define SENTINEL_RA  0xFFFFFFFCu
#define MAX_FRAMES   32u

static const u8 k_sregs[12] = { 8, 9, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27 };

static void str_copy(char *dst, u32 cap, const char *src) {
    u32 i = 0;
    if (!cap) return;
    if (src) {
        while (i + 1u < cap && src[i]) { dst[i] = src[i]; i++; }
    }
    dst[i] = '\0';
}

static int str_eq(const char *a, const char *b) {
    while (*a && *b) { if (*a != *b) return 0; a++; b++; }
    return *a == *b;
}

static int valid_ident(const char *s) {
    if (!s || !s[0]) return 0;
    if (!((s[0] >= 'a' && s[0] <= 'z') || s[0] == '_')) return 0;
    u32 n = 0;
    for (; s[n]; n++) {
        char c = s[n];
        if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_')) return 0;
        if (n >= 15u) return 0;
    }
    return 1;
}

void ref_lib_init(RefLib *lib) {
    RefLib z = { 0 };
    *lib = z;
}

i32 ref_lib_find(const RefLib *lib, const char *name) {
    if (!name || !name[0]) return -1;
    for (u32 i = 0; i < REF_MAX_FUNCS; i++) {
        if (lib->funcs[i].kind != RFUNC_NONE && str_eq(lib->funcs[i].name, name)) return (i32)i;
    }
    return -1;
}

i32 ref_lib_create(RefLib *lib, const char *name, u8 kind, u8 nargs, u8 ret) {
    if ((kind != RFUNC_FUNC && kind != RFUNC_MACRO) || !valid_ident(name)) return -1;
    if (nargs > 4u) nargs = 4u;
    i32 existing = ref_lib_find(lib, name);
    u32 slot = REF_MAX_FUNCS;
    if (existing >= 0) {
        slot = (u32)existing;
    } else {
        for (u32 i = 0; i < REF_MAX_FUNCS; i++) {
            if (lib->funcs[i].kind == RFUNC_NONE) { slot = i; break; }
        }
    }
    if (slot >= REF_MAX_FUNCS) return -1;
    RFunc z = { 0 };
    lib->funcs[slot] = z;
    str_copy(lib->funcs[slot].name, sizeof lib->funcs[slot].name, name);
    lib->funcs[slot].kind = kind;
    lib->funcs[slot].nargs = nargs;
    lib->funcs[slot].ret = ret ? 1u : 0u;
    for (u32 a = 0; a < nargs; a++) {
        lib->funcs[slot].arg_names[a][0] = 'a';
        lib->funcs[slot].arg_names[a][1] = (char)('0' + a);
        lib->funcs[slot].arg_names[a][2] = '\0';
    }
    u32 cnt = 0;
    for (u32 i = 0; i < REF_MAX_FUNCS; i++) if (lib->funcs[i].kind != RFUNC_NONE) cnt++;
    lib->func_count = cnt;
    return (i32)slot;
}

u32 ref_lib_set_arg_name(RefLib *lib, u32 slot, u32 arg_idx, const char *aname) {
    if (slot >= REF_MAX_FUNCS || lib->funcs[slot].kind == RFUNC_NONE || arg_idx >= 4u) return 0u;
    str_copy(lib->funcs[slot].arg_names[arg_idx], sizeof lib->funcs[slot].arg_names[arg_idx], aname);
    return 1u;
}

u32 ref_lib_set_ops(RefLib *lib, u32 slot, const RefInstr *ops, u32 len) {
    if (slot >= REF_MAX_FUNCS || lib->funcs[slot].kind == RFUNC_NONE) return 0u;
    if (len > REF_FUNC_MAX_OPS) len = REF_FUNC_MAX_OPS;
    lib->funcs[slot].len = (u8)len;
    for (u32 i = 0; i < len; i++) {
        lib->funcs[slot].ops[i] = ops[i];
        lib->funcs[slot].words[i] = ref_encode_word(&ops[i]);
    }
    return 1u;
}

u32 ref_lib_delete(RefLib *lib, u32 slot) {
    if (slot >= REF_MAX_FUNCS || lib->funcs[slot].kind == RFUNC_NONE) return 0u;
    RFunc z = { 0 };
    lib->funcs[slot] = z;
    u32 cnt = 0;
    for (u32 i = 0; i < REF_MAX_FUNCS; i++) if (lib->funcs[i].kind != RFUNC_NONE) cnt++;
    lib->func_count = cnt;
    return 1u;
}

/* Recursive macro expander (max depth 4, detects cycles cleanly) */
static u32 expand_stream(RefLib *lib, const RefInstr *in_ops, u32 in_len,
                         u32 depth, u32 active_mask) {
    for (u32 i = 0; i < in_len; i++) {
        RefInstr ins = in_ops[i];
        if (ins.op == ROP_JAL && ins.imm >= REF_USER_CALL_BASE &&
            ins.imm < REF_USER_CALL_BASE + (i32)REF_MAX_FUNCS) {
            u32 slot = (u32)(ins.imm - REF_USER_CALL_BASE);
            if (lib->funcs[slot].kind == RFUNC_MACRO) {
                if (active_mask & (1u << slot)) {
                    lib->coach_flags |= RCOACH_MACRO_REC;
                    Buf b = buf_init(lib->coach_msg, sizeof lib->coach_msg);
                    buf_s(&b, "Recursive macro detected: ");
                    buf_s(&b, lib->funcs[slot].name);
                    buf_s(&b, " (use a Function with stack for recursion).");
                    return 0u;
                }
                if (depth >= REF_MACRO_MAX_DEP) {
                    lib->coach_flags |= RCOACH_MACRO_DEP;
                    Buf b = buf_init(lib->coach_msg, sizeof lib->coach_msg);
                    buf_s(&b, "Macro depth limit (4) exceeded while expanding ");
                    buf_s(&b, lib->funcs[slot].name);
                    buf_c(&b, '.');
                    return 0u;
                }
                if (!expand_stream(lib, lib->funcs[slot].ops, lib->funcs[slot].len,
                                   depth + 1u, active_mask | (1u << slot))) {
                    return 0u;
                }
                continue;
            }
        }
        if (lib->linked_len >= REF_LINKED_MAX) return 0u;
        lib->linked_ops[lib->linked_len++] = ins;
    }
    return 1u;
}

/* Assemble & link: main at address 0, macros expanded inline, functions packed after main,
 * all jal offsets resolved into real RV32I J-type encodings. */
u32 ref_lib_link(RefLib *lib, const RefInstr *main_ops, u32 main_len) {
    lib->linked_len = 0u;
    lib->main_expanded_len = 0u;
    lib->coach_flags = RCOACH_NONE;
    lib->coach_msg[0] = '\0';
    for (u32 i = 0; i < REF_MAX_FUNCS; i++) lib->func_addr[i] = 0u;

    /* 1. Expand main at PC = 0 */
    if (main_ops && main_len > 0u) {
        if (!expand_stream(lib, main_ops, main_len, 0u, 0u)) return 0u;
    }
    lib->main_expanded_len = lib->linked_len;

    /* 2. Pack all player functions after main */
    for (u32 s = 0; s < REF_MAX_FUNCS; s++) {
        if (lib->funcs[s].kind != RFUNC_FUNC) continue;
        lib->func_addr[s] = lib->linked_len * 4u;
        if (!expand_stream(lib, lib->funcs[s].ops, lib->funcs[s].len, 0u, 0u)) return 0u;
    }

    /* 3. Resolve all JAL targets to PC-relative byte offsets & encode real RV32I words */
    for (u32 i = 0; i < lib->linked_len; i++) {
        RefInstr ins = lib->linked_ops[i];
        u32 pc = i * 4u;
        if (ins.op == ROP_JAL && ins.imm >= REF_USER_CALL_BASE &&
            ins.imm < REF_USER_CALL_BASE + (i32)REF_MAX_FUNCS) {
            u32 slot = (u32)(ins.imm - REF_USER_CALL_BASE);
            if (lib->funcs[slot].kind == RFUNC_FUNC) {
                i32 rel = (i32)lib->func_addr[slot] - (i32)pc;
                ins.imm = (i16)rel;
                lib->linked_ops[i] = ins;
            }
        }
        lib->linked_words[i] = ref_encode_word(&ins);
    }
    return 1u;
}

typedef struct {
    u32 ret_pc;
    u32 saved_sp;
    u32 saved_s[12];
    i32 func_slot;
    u8  nested_jal;
} CallFrame;

static i32 func_slot_at_pc(const RefLib *lib, u32 pc) {
    for (u32 s = 0; s < REF_MAX_FUNCS; s++) {
        if (lib->funcs[s].kind == RFUNC_FUNC && lib->func_addr[s] == pc) return (i32)s;
    }
    return -1;
}

static void exec_linked_from(RefLib *lib, u32 start_pc, i32 entry_slot,
                             u32 a0, u32 a1, u32 a2, u32 a3,
                             u32 max_cycles, RefBenchResult *out) {
    RefBenchResult res = { 0 };
    u32 regs[32] = { 0 };
    u32 init_regs[32] = { 0 };
    for (u32 i = 0; i < REF_STACK_BYTES; i++) lib->stack[i] = 0u;

    regs[R_SP] = REF_STACK_BYTES;
    regs[R_RA] = SENTINEL_RA;
    regs[R_A0] = a0;
    regs[R_A1] = a1;
    regs[R_A2] = a2;
    regs[R_A3] = a3;
    /* Seed s0-s11 with known non-zero sentinels so clobber detection is exact */
    for (u32 k = 0; k < 12u; k++) regs[k_sregs[k]] = 0x5000u + k;
    for (u32 i = 0; i < 32u; i++) init_regs[i] = regs[i];

    CallFrame frames[MAX_FRAMES];
    u32 fsp = 0u;
    if (entry_slot >= 0) {
        frames[0].ret_pc = SENTINEL_RA;
        frames[0].saved_sp = regs[R_SP];
        for (u32 k = 0; k < 12u; k++) frames[0].saved_s[k] = regs[k_sregs[k]];
        frames[0].func_slot = entry_slot;
        frames[0].nested_jal = 0u;
        fsp = 1u;
    }

    u32 pc = start_pc;
    u32 end_pc = (entry_slot < 0) ? (lib->main_expanded_len * 4u) : (lib->linked_len * 4u);
    u32 cyc = 0u;
    u32 coach = lib->coach_flags;
    char cmsg[160];
    str_copy(cmsg, sizeof cmsg, lib->coach_msg);

    if (max_cycles == 0u) max_cycles = 2000u;

    while (cyc < max_cycles) {
        if (pc == SENTINEL_RA) { res.ok = 1u; break; }
        if (entry_slot < 0 && fsp == 0u && pc >= end_pc) { res.ok = 1u; break; }
        if ((pc & 3u) != 0u || (pc >> 2) >= lib->linked_len) { res.ok = 0u; break; }

        const RefInstr *in = &lib->linked_ops[pc >> 2];
        u32 next_pc = pc + 4u;
        cyc++;

        switch (in->op) {
        case ROP_LI:
            regs[in->rd] = (u32)(i32)in->imm;
            break;
        case ROP_ADDI: {
            i32 val = (i32)regs[in->rs1] + (i32)in->imm;
            if (in->rd == R_SP && (val < 0 || val > (i32)REF_STACK_BYTES)) {
                coach |= RCOACH_STACK_OVF;
                Buf b = buf_init(cmsg, sizeof cmsg);
                buf_s(&b, "Stack overflow (256-byte limit) — paused safely. Check recursion base case.");
                res.ok = 0u;
                goto done;
            }
            regs[in->rd] = (u32)val;
            break;
        }
        case ROP_ANDI: regs[in->rd] = regs[in->rs1] & (u32)(i32)in->imm; break;
        case ROP_SLLI: regs[in->rd] = regs[in->rs1] << ((u32)in->imm & 31u); break;
        case ROP_SRLI: regs[in->rd] = regs[in->rs1] >> ((u32)in->imm & 31u); break;
        case ROP_ADD:  regs[in->rd] = regs[in->rs1] + regs[in->rs2]; break;
        case ROP_SUB:  regs[in->rd] = regs[in->rs1] - regs[in->rs2]; break;
        case ROP_OR:   regs[in->rd] = regs[in->rs1] | regs[in->rs2]; break;
        case ROP_XOR:  regs[in->rd] = regs[in->rs1] ^ regs[in->rs2]; break;
        case ROP_LW: {
            i32 addr = (i32)regs[in->rs1] + (i32)in->imm;
            if (addr < 0 || addr + 4 > (i32)REF_STACK_BYTES || (addr & 3) != 0) {
                coach |= RCOACH_STACK_OVF;
                Buf b = buf_init(cmsg, sizeof cmsg);
                buf_s(&b, "Stack read out of bounds (0..252) — paused safely.");
                res.ok = 0u;
                goto done;
            }
            u32 a = (u32)addr;
            regs[in->rd] = (u32)lib->stack[a]
                         | ((u32)lib->stack[a + 1u] << 8)
                         | ((u32)lib->stack[a + 2u] << 16)
                         | ((u32)lib->stack[a + 3u] << 24);
            break;
        }
        case ROP_SW: {
            i32 addr = (i32)regs[in->rs1] + (i32)in->imm;
            if (addr < 0 || addr + 4 > (i32)REF_STACK_BYTES || (addr & 3) != 0) {
                coach |= RCOACH_STACK_OVF;
                Buf b = buf_init(cmsg, sizeof cmsg);
                buf_s(&b, "Stack write out of bounds (0..252) — paused safely.");
                res.ok = 0u;
                goto done;
            }
            u32 a = (u32)addr, v = regs[in->rs2];
            lib->stack[a]      = (u8)(v & 0xFFu);
            lib->stack[a + 1u] = (u8)((v >> 8) & 0xFFu);
            lib->stack[a + 2u] = (u8)((v >> 16) & 0xFFu);
            lib->stack[a + 3u] = (u8)((v >> 24) & 0xFFu);
            break;
        }
        case ROP_BEQ: if (regs[in->rs1] == regs[in->rs2]) next_pc = (u32)((i32)pc + (i32)in->imm); break;
        case ROP_BNE: if (regs[in->rs1] != regs[in->rs2]) next_pc = (u32)((i32)pc + (i32)in->imm); break;
        case ROP_BLT: if ((i32)regs[in->rs1] <  (i32)regs[in->rs2]) next_pc = (u32)((i32)pc + (i32)in->imm); break;
        case ROP_BGE: if ((i32)regs[in->rs1] >= (i32)regs[in->rs2]) next_pc = (u32)((i32)pc + (i32)in->imm); break;
        case ROP_J:   next_pc = (u32)((i32)pc + (i32)in->imm); break;
        case ROP_JAL: {
            u32 target = (u32)((i32)pc + (i32)in->imm);
            if (in->rd != 0u) regs[in->rd] = pc + 4u;
            if (fsp > 0u) frames[fsp - 1u].nested_jal = 1u;
            if (fsp >= MAX_FRAMES) {
                coach |= RCOACH_STACK_OVF;
                Buf b = buf_init(cmsg, sizeof cmsg);
                buf_s(&b, "Call depth limit (32) reached — paused safely. Check recursion base case.");
                res.ok = 0u;
                goto done;
            }
            frames[fsp].ret_pc = pc + 4u;
            frames[fsp].saved_sp = regs[R_SP];
            for (u32 k = 0; k < 12u; k++) frames[fsp].saved_s[k] = regs[k_sregs[k]];
            frames[fsp].func_slot = func_slot_at_pc(lib, target);
            frames[fsp].nested_jal = 0u;
            fsp++;
            next_pc = target;
            break;
        }
        case ROP_JALR: {
            u32 target = (u32)((i32)regs[in->rs1] + (i32)in->imm) & ~1u;
            if (in->rd != 0u) regs[in->rd] = pc + 4u;
            /* Calling-convention coach check on ret (jalr x0, 0(ra)) */
            if (in->rd == 0u && in->rs1 == R_RA && in->imm == 0 && fsp > 0u) {
                CallFrame *fr = &frames[--fsp];
                const char *fn = (fr->func_slot >= 0) ? lib->funcs[fr->func_slot].name : "function";
                if (target != fr->ret_pc) {
                    coach |= RCOACH_RA_CLOBBER;
                    Buf b = buf_init(cmsg, sizeof cmsg);
                    buf_s(&b, "ra clobbered inside "); buf_s(&b, fn);
                    buf_s(&b, " by a nested jal — fix: addi sp,sp,-4; sw ra,0(sp) ... lw ra,0(sp); addi sp,sp,4");
                    res.ok = 0u;
                    goto done;
                }
                if (regs[R_SP] != fr->saved_sp) {
                    coach |= RCOACH_SREG_DIRTY;
                    Buf b = buf_init(cmsg, sizeof cmsg);
                    buf_s(&b, "sp changed inside "); buf_s(&b, fn);
                    buf_s(&b, "; callers expect sp restored before ret.");
                } else {
                    for (u32 k = 0; k < 12u; k++) {
                        if (regs[k_sregs[k]] != fr->saved_s[k]) {
                            coach |= RCOACH_SREG_DIRTY;
                            Buf b = buf_init(cmsg, sizeof cmsg);
                            buf_c(&b, 's'); buf_i(&b, (i32)k);
                            buf_s(&b, " changed inside "); buf_s(&b, fn);
                            buf_s(&b, "; callers expect s registers back.");
                            break;
                        }
                    }
                }
            }
            next_pc = target;
            break;
        }
        default: break;
        }
        regs[R_X0] = 0u;
        pc = next_pc;
    }

done:
    res.ret_a0 = regs[R_A0];
    res.cycles = cyc;
    u32 cmask = 0u;
    for (u32 i = 1u; i < 32u; i++) {
        if (regs[i] != init_regs[i]) cmask |= (1u << i);
    }
    res.changed_mask = cmask;
    res.coach_flags = coach;
    str_copy(res.coach_msg, sizeof res.coach_msg, cmsg);
    lib->coach_flags = coach;
    str_copy(lib->coach_msg, sizeof lib->coach_msg, cmsg);
    if (out) *out = res;
}

void ref_lib_bench_run(RefLib *lib, u32 slot, u32 a0, u32 a1, u32 a2, u32 a3,
                       u32 max_cycles, RefBenchResult *out) {
    RefBenchResult empty = { 0 };
    if (slot >= REF_MAX_FUNCS || lib->funcs[slot].kind != RFUNC_FUNC) {
        if (out) *out = empty;
        return;
    }
    if (!ref_lib_link(lib, 0, 0)) {
        empty.coach_flags = lib->coach_flags;
        str_copy(empty.coach_msg, sizeof empty.coach_msg, lib->coach_msg);
        if (out) *out = empty;
        return;
    }
    exec_linked_from(lib, lib->func_addr[slot], (i32)slot, a0, a1, a2, a3, max_cycles, out);
}

void ref_lib_exec_main(RefLib *lib, u32 a0, u32 a1, u32 a2, u32 a3,
                       u32 max_cycles, RefBenchResult *out) {
    exec_linked_from(lib, 0u, -1, a0, a1, a2, a3, max_cycles, out);
}

/* Deterministic binary serialization (version 1) for round-trip & #58 replay packing */
static u32 wr_u8(u8 *b, u32 pos, u32 cap, u8 v) {
    if (pos < cap) b[pos] = v;
    return pos + 1u;
}
static u32 wr_u16(u8 *b, u32 pos, u32 cap, u16 v) {
    pos = wr_u8(b, pos, cap, (u8)(v & 0xFFu));
    return wr_u8(b, pos, cap, (u8)((v >> 8) & 0xFFu));
}

u32 ref_lib_serialize(const RefLib *lib, u8 *buf, u32 cap) {
    u32 pos = 0u;
    pos = wr_u8(buf, pos, cap, 'L');
    pos = wr_u8(buf, pos, cap, 1u);
    u8 active = 0u;
    for (u32 i = 0; i < REF_MAX_FUNCS; i++) if (lib->funcs[i].kind != RFUNC_NONE) active++;
    pos = wr_u8(buf, pos, cap, active);
    pos = wr_u8(buf, pos, cap, 0u);
    for (u32 i = 0; i < REF_MAX_FUNCS; i++) {
        const RFunc *f = &lib->funcs[i];
        if (f->kind == RFUNC_NONE) continue;
        pos = wr_u8(buf, pos, cap, (u8)i);
        pos = wr_u8(buf, pos, cap, f->kind);
        pos = wr_u8(buf, pos, cap, f->nargs);
        pos = wr_u8(buf, pos, cap, f->ret);
        pos = wr_u8(buf, pos, cap, f->len);
        for (u32 c = 0; c < 16u; c++) pos = wr_u8(buf, pos, cap, (u8)f->name[c]);
        for (u32 a = 0; a < 4u; a++)
            for (u32 c = 0; c < 12u; c++) pos = wr_u8(buf, pos, cap, (u8)f->arg_names[a][c]);
        for (u32 k = 0; k < f->len; k++) {
            pos = wr_u8(buf, pos, cap, f->ops[k].op);
            pos = wr_u8(buf, pos, cap, f->ops[k].rd);
            pos = wr_u8(buf, pos, cap, f->ops[k].rs1);
            pos = wr_u8(buf, pos, cap, f->ops[k].rs2);
            pos = wr_u16(buf, pos, cap, (u16)f->ops[k].imm);
        }
    }
    return pos <= cap ? pos : 0u;
}

u32 ref_lib_deserialize(RefLib *lib, const u8 *buf, u32 len) {
    if (!buf || len < 4u || buf[0] != 'L' || buf[1] != 1u) return 0u;
    ref_lib_init(lib);
    u32 active = buf[2];
    u32 pos = 4u;
    for (u32 n = 0; n < active; n++) {
        if (pos + 5u + 16u + 48u > len) return 0u;
        u32 slot = buf[pos++];
        u8 kind  = buf[pos++];
        u8 nargs = buf[pos++];
        u8 ret   = buf[pos++];
        u8 olen  = buf[pos++];
        if (slot >= REF_MAX_FUNCS || olen > REF_FUNC_MAX_OPS) return 0u;
        RFunc *f = &lib->funcs[slot];
        f->kind = kind;
        f->nargs = nargs > 4u ? 4u : nargs;
        f->ret = ret ? 1u : 0u;
        f->len = olen;
        for (u32 c = 0; c < 16u; c++) f->name[c] = (char)buf[pos++];
        f->name[15] = '\0';
        for (u32 a = 0; a < 4u; a++) {
            for (u32 c = 0; c < 12u; c++) f->arg_names[a][c] = (char)buf[pos++];
            f->arg_names[a][11] = '\0';
        }
        if (pos + (u32)olen * 6u > len) return 0u;
        for (u32 k = 0; k < olen; k++) {
            f->ops[k].op  = buf[pos++];
            f->ops[k].rd  = buf[pos++];
            f->ops[k].rs1 = buf[pos++];
            f->ops[k].rs2 = buf[pos++];
            u16 im = (u16)((u16)buf[pos] | ((u16)buf[pos + 1u] << 8));
            pos += 2u;
            f->ops[k].imm = (i16)im;
            f->words[k] = ref_encode_word(&f->ops[k]);
        }
    }
    u32 cnt = 0;
    for (u32 i = 0; i < REF_MAX_FUNCS; i++) if (lib->funcs[i].kind != RFUNC_NONE) cnt++;
    lib->func_count = cnt;
    return 1u;
}
