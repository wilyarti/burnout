/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause
 *
 * Freestanding C99/WASM Standardised Code Execution Environment:
 *   1. Lexer / Tokenizer (RV32I + ABI regs + hex/bin/dec + MMIO symbols + labels)
 *   2. Strongly-typed Hardware Units (bit, crumb, nibble, byte, half, word)
 *   3. RV32I Execution Engine + Step-by-Step Trace Recorder
 *   4. WASM Display-List Renderer (guaranteed single-line bit rows, hit-tested trace) */
#include "asm_env.h"

/* --- Freestanding helpers --- */
static int ch_is_space(char c) { return c == ' ' || c == '\t' || c == '\r'; }
static int ch_is_digit(char c) { return c >= '0' && c <= '9'; }
static int ch_is_alpha(char c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_'; }
static char ch_lower(char c)   { return (c >= 'A' && c <= 'Z') ? (char)(c + 32) : c; }

static int streq_ci(const char *a, u32 alen, const char *b) {
    u32 i = 0u;
    while (i < alen && b[i] != '\0') {
        if (ch_lower(a[i]) != ch_lower(b[i])) return 0;
        i++;
    }
    return i == alen && b[i] == '\0';
}

static u32 popcnt32(u32 x) {
    u32 c = 0u;
    while (x) { x &= (x - 1u); c++; }
    return c;
}

/* --- Unit Types --- */
u32 asm_unit_mask(u32 unit) {
    if (unit <= 1u)  return 0x1u;
    if (unit <= 2u)  return 0x3u;
    if (unit <= 4u)  return 0xFu;
    if (unit <= 8u)  return 0xFFu;
    if (unit <= 16u) return 0xFFFFu;
    return 0xFFFFFFFFu;
}

const char *asm_unit_name(u32 unit) {
    if (unit <= 1u)  return "BIT (1b)";
    if (unit <= 2u)  return "CRUMB (2b)";
    if (unit <= 4u)  return "NIBBLE (4b)";
    if (unit <= 8u)  return "BYTE (8b)";
    if (unit <= 16u) return "HALF (16b)";
    return "WORD (32b)";
}

static u32 normalize_unit(u32 bits) {
    if (bits <= 1u)  return ASM_UNIT_BIT;
    if (bits <= 2u)  return ASM_UNIT_CRUMB;
    if (bits <= 4u)  return ASM_UNIT_NIBBLE;
    if (bits <= 8u)  return ASM_UNIT_BYTE;
    if (bits <= 16u) return ASM_UNIT_HALF;
    return ASM_UNIT_WORD;
}

/* --- Register, Opcode, and Symbol Tables --- */
static const char *const k_abi_regs[32] = {
    "zero","ra","sp","gp","tp","t0","t1","t2","s0","s1","a0","a1","a2","a3","a4","a5",
    "a6","a7","s2","s3","s4","s5","s6","s7","s8","s9","s10","s11","t3","t4","t5","t6"
};

static const char *const k_op_names[ASM_OP_COUNT] = {
    "nop","li","mv","addi","add","sub","xori","andi","ori","xor","and","or",
    "slli","srli","lw","sw","lbu","beq","bne","blt","bge","j","jal","jalr","ret"
};

typedef struct { const char *name; i32 val; } AsmSymDef;
static const AsmSymDef k_syms[] = {
    { "NORTH",   0 }, { "EAST",    1 }, { "SOUTH",   2 }, { "WEST",    3 },
    { "MOVE",    0 }, { "REPAIR",  4 }, { "MINE",    4 }, { "SENSE",   8 },
    { "TICKS",  12 }, { "POSX",   16 }, { "ROWMASK",20 }, { "CELL",   24 },
    { "VAL",    28 }, { "GPIO",   32 }, { "SPI",    36 }, { "UART",   40 },
    { "BANK",   44 }, { "MOVED",  48 }, { "SCAN",   52 }, { "STRESS", 56 },
    { "BAD",     0 }, { "GOOD",    4 }, { "ROW",     8 }, { "ROWS",   12 }
};

static int lookup_reg(const char *s, u32 len, u8 *out_id) {
    if (len >= 2u && (s[0] == 'x' || s[0] == 'X') && ch_is_digit(s[1])) {
        u32 v = 0u;
        for (u32 i = 1u; i < len; i++) {
            if (!ch_is_digit(s[i])) return 0;
            v = v * 10u + (u32)(s[i] - '0');
        }
        if (v < 32u) { *out_id = (u8)v; return 1; }
        return 0;
    }
    if (streq_ci(s, len, "fp")) { *out_id = 8u; return 1; }
    for (u32 i = 0u; i < 32u; i++) {
        if (streq_ci(s, len, k_abi_regs[i])) { *out_id = (u8)i; return 1; }
    }
    return 0;
}

static int lookup_op(const char *s, u32 len, u8 *out_op) {
    for (u32 i = 0u; i < ASM_OP_COUNT; i++) {
        if (streq_ci(s, len, k_op_names[i])) { *out_op = (u8)i; return 1; }
    }
    return 0;
}

static int lookup_sym(const char *s, u32 len, i32 *out_val) {
    u32 n = (u32)(sizeof(k_syms) / sizeof(k_syms[0]));
    for (u32 i = 0u; i < n; i++) {
        if (streq_ci(s, len, k_syms[i].name)) { *out_val = k_syms[i].val; return 1; }
    }
    return 0;
}

static int parse_imm(const char *s, u32 len, i32 *out_val) {
    if (len == 0u) return 0;
    u32 i = 0u;
    int neg = 0;
    if (s[0] == '-') { neg = 1; i = 1u; }
    else if (s[0] == '+') { i = 1u; }
    if (i >= len) return 0;

    u32 base = 10u;
    if (i + 2u <= len && s[i] == '0' && (s[i + 1u] == 'x' || s[i + 1u] == 'X')) {
        base = 16u; i += 2u;
    } else if (i + 2u <= len && s[i] == '0' && (s[i + 1u] == 'b' || s[i + 1u] == 'B')) {
        base = 2u; i += 2u;
    }
    if (i >= len) return 0;

    u32 val = 0u;
    u32 digits = 0u;
    for (; i < len; i++) {
        char c = s[i];
        if (c == '_') continue;
        u32 d = 99u;
        if (c >= '0' && c <= '9') d = (u32)(c - '0');
        else if (c >= 'a' && c <= 'f') d = 10u + (u32)(c - 'a');
        else if (c >= 'A' && c <= 'F') d = 10u + (u32)(c - 'A');
        if (d >= base) return 0;
        val = val * base + d;
        digits++;
    }
    if (digits == 0u) return 0;
    *out_val = neg ? -(i32)val : (i32)val;
    return 1;
}

/* --- Global Static Environment State (Zero Heap Allocation) --- */
typedef struct {
    u16 name_off;
    u16 name_len;
    u16 insn_pc;
} AsmLabel;

typedef struct {
    i32 y0;
    i32 y1;
    i32 trace_idx;
} TraceHitBox;

static struct {
    char          src[ASM_SRC_CAP];
    u32           src_len;
    u16           line_off[ASM_MAX_LINES];
    u16           line_len[ASM_MAX_LINES];
    u32           line_count;

    AsmToken      toks[ASM_MAX_TOKENS];
    u32           tok_count;
    AsmLabel      labels[ASM_MAX_LABELS];
    u32           label_count;
    AsmInstr      insns[ASM_MAX_INSNS];
    u32           insn_count;

    u32           error_count;
    u32           error_line;
    char          error_msg[96];

    /* Hardware unit & test configuration */
    u32           unit;
    u8            target_reg;
    u32           bad_val;
    u32           good_val;
    u32           init_regs[32];
    u32           init_mem[ASM_MEM_WORDS];

    /* Live execution state */
    u32           regs[32];
    u32           mem[ASM_MEM_WORDS];
    u32           pc;
    u32           status;
    AsmTraceFrame trace[ASM_MAX_TRACE];
    u32           trace_count;
    i32           selected_trace; /* -1 = latest/live */

    /* WASM Display-List output */
    AsmDrawCmd    cmds[ASM_MAX_CMDS];
    u32           cmd_count;
    char          text_pool[ASM_TEXT_POOL];
    u32           text_used;
    u32           frame_height;
    TraceHitBox   hit_boxes[ASM_MAX_TRACE];
    u32           hit_count;
} g;

static void set_err(u32 line, const char *msg) {
    if (g.error_count == 0u) {
        g.error_line = line;
        u32 i = 0u;
        while (msg[i] && i + 1u < sizeof(g.error_msg)) { g.error_msg[i] = msg[i]; i++; }
        g.error_msg[i] = '\0';
    }
    g.error_count++;
}

static int find_label(const char *s, u32 len, u16 *out_pc) {
    for (u32 i = 0u; i < g.label_count; i++) {
        if (g.labels[i].name_len == len) {
            int ok = 1;
            for (u32 k = 0u; k < len; k++) {
                if (ch_lower(s[k]) != ch_lower(g.src[g.labels[i].name_off + k])) { ok = 0; break; }
            }
            if (ok) { *out_pc = g.labels[i].insn_pc; return 1; }
        }
    }
    return 0;
}

/* --- 1. Lexer / Tokenizer --- */
static void lex_source(void) {
    g.line_count = 0u;
    g.tok_count = 0u;
    g.label_count = 0u;
    g.insn_count = 0u;
    g.error_count = 0u;
    g.error_line = 0u;
    g.error_msg[0] = '\0';

    u32 pos = 0u;
    u32 line = 0u;
    while (pos <= g.src_len && line < ASM_MAX_LINES) {
        u32 lstart = pos;
        while (pos < g.src_len && g.src[pos] != '\n') pos++;
        u32 llen = pos - lstart;
        if (llen > 0u && g.src[lstart + llen - 1u] == '\r') llen--;
        g.line_off[line] = (u16)lstart;
        g.line_len[line] = (u16)llen;

        /* Tokenize this line */
        u32 p = lstart;
        u32 end = lstart + llen;
        while (p < end && g.tok_count < ASM_MAX_TOKENS) {
            while (p < end && ch_is_space(g.src[p])) p++;
            if (p >= end) break;

            u32 tstart = p;
            char c = g.src[p];

            /* Comment: # or // */
            if (c == '#' || (c == '/' && p + 1u < end && g.src[p + 1u] == '/')) {
                AsmToken *t = &g.toks[g.tok_count++];
                t->offset = (u16)tstart;
                t->len = (u16)(end - tstart);
                t->line = (u16)line;
                t->col = (u16)(tstart - lstart);
                t->kind = ASM_TOK_COMMENT;
                t->reg_id = 0u;
                t->num_val = 0;
                break;
            }

            /* Punctuation */
            if (c == ',' || c == '(' || c == ')') {
                AsmToken *t = &g.toks[g.tok_count++];
                t->offset = (u16)tstart;
                t->len = 1u;
                t->line = (u16)line;
                t->col = (u16)(tstart - lstart);
                t->kind = ASM_TOK_PUNCT;
                t->reg_id = 0u;
                t->num_val = (i32)c;
                p++;
                continue;
            }

            /* Word / number / label */
            while (p < end && !ch_is_space(g.src[p]) && g.src[p] != ',' &&
                   g.src[p] != '(' && g.src[p] != ')' && g.src[p] != '#') {
                if (g.src[p] == '/' && p + 1u < end && g.src[p + 1u] == '/') break;
                p++;
            }
            u32 tlen = p - tstart;
            AsmToken *t = &g.toks[g.tok_count++];
            t->offset = (u16)tstart;
            t->len = (u16)tlen;
            t->line = (u16)line;
            t->col = (u16)(tstart - lstart);
            t->reg_id = 0u;
            t->num_val = 0;

            u8 op_id = 0u, reg_id = 0u;
            i32 val = 0;
            if (tlen > 1u && g.src[tstart + tlen - 1u] == ':') {
                t->kind = ASM_TOK_LABEL;
            } else if (lookup_op(g.src + tstart, tlen, &op_id)) {
                t->kind = ASM_TOK_MNEM;
                t->num_val = (i32)op_id;
            } else if (lookup_reg(g.src + tstart, tlen, &reg_id)) {
                t->kind = ASM_TOK_REG;
                t->reg_id = reg_id;
            } else if (lookup_sym(g.src + tstart, tlen, &val)) {
                t->kind = ASM_TOK_SYM;
                t->num_val = val;
            } else if (parse_imm(g.src + tstart, tlen, &val)) {
                t->kind = ASM_TOK_IMM;
                t->num_val = val;
            } else if (ch_is_alpha(g.src[tstart])) {
                /* Candidate label reference (resolved in pass 2) */
                t->kind = ASM_TOK_LABEL;
            } else {
                t->kind = ASM_TOK_ERROR;
                set_err(line, "Unrecognized token");
            }
        }

        line++;
        if (pos >= g.src_len) break;
        pos++; /* skip '\n' */
    }
    g.line_count = line;
}

/* --- 2. Two-Pass Strongly-Typed Parser --- */
static void parse_tokens(void) {
    /* Pass 1: collect label definitions and map them to instruction PCs */
    u16 pc_sim = 0u;
    u32 ti = 0u;
    for (u32 ln = 0u; ln < g.line_count; ln++) {
        u32 start = ti;
        while (ti < g.tok_count && g.toks[ti].line == ln) ti++;
        u32 end = ti;
        u32 p = start;
        if (p < end && g.toks[p].kind == ASM_TOK_LABEL &&
            g.src[g.toks[p].offset + g.toks[p].len - 1u] == ':') {
            if (g.label_count < ASM_MAX_LABELS) {
                g.labels[g.label_count].name_off = g.toks[p].offset;
                g.labels[g.label_count].name_len = (u16)(g.toks[p].len - 1u);
                g.labels[g.label_count].insn_pc = pc_sim;
                g.label_count++;
            }
            p++;
        }
        if (p < end && g.toks[p].kind != ASM_TOK_COMMENT) {
            pc_sim++;
        }
    }

    /* Pass 2: parse each line's tokens into AsmInstr */
    ti = 0u;
    for (u32 ln = 0u; ln < g.line_count; ln++) {
        u32 start = ti;
        while (ti < g.tok_count && g.toks[ti].line == ln) ti++;
        u32 end = ti;
        u32 p = start;

        /* Skip leading label: */
        if (p < end && g.toks[p].kind == ASM_TOK_LABEL &&
            g.src[g.toks[p].offset + g.toks[p].len - 1u] == ':') {
            p++;
        }
        if (p >= end || g.toks[p].kind == ASM_TOK_COMMENT) continue;

        if (g.toks[p].kind != ASM_TOK_MNEM) {
            g.toks[p].kind = ASM_TOK_ERROR;
            set_err(ln, "Expected RV32I opcode mnemonic");
            continue;
        }
        if (g.insn_count >= ASM_MAX_INSNS) {
            set_err(ln, "Program exceeds 64-instruction limit");
            break;
        }

        u8 op = (u8)g.toks[p].num_val;
        u32 tok_start = p;
        p++;

        /* Collect non-punctuation, non-comment operand tokens on this line */
        AsmToken *ops[6];
        u32 nops = 0u;
        for (u32 k = p; k < end; k++) {
            if (g.toks[k].kind == ASM_TOK_COMMENT) break;
            if (g.toks[k].kind == ASM_TOK_PUNCT) continue;
            if (nops < 6u) ops[nops++] = &g.toks[k];
        }

        AsmInstr ins;
        ins.op = op; ins.rd = 0u; ins.rs1 = 0u; ins.rs2 = 0u; ins.imm = 0;
        ins.line_idx = (u16)ln;
        ins.tok_start = (u16)tok_start;
        u16 cur_pc = (u16)g.insn_count;

        int ok = 1;
        switch (op) {
        case ASM_OP_NOP:
        case ASM_OP_RET:
            break;

        case ASM_OP_LI:
            if (nops == 2u && ops[0]->kind == ASM_TOK_REG &&
                (ops[1]->kind == ASM_TOK_IMM || ops[1]->kind == ASM_TOK_SYM)) {
                ins.rd = ops[0]->reg_id;
                ins.imm = ops[1]->num_val;
            } else { ok = 0; set_err(ln, "Usage: li rd, imm"); }
            break;

        case ASM_OP_MV:
            if (nops == 2u && ops[0]->kind == ASM_TOK_REG && ops[1]->kind == ASM_TOK_REG) {
                ins.rd = ops[0]->reg_id;
                ins.rs1 = ops[1]->reg_id;
            } else { ok = 0; set_err(ln, "Usage: mv rd, rs1"); }
            break;

        case ASM_OP_ADDI: case ASM_OP_XORI: case ASM_OP_ANDI:
        case ASM_OP_ORI:  case ASM_OP_SLLI: case ASM_OP_SRLI:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG && ops[1]->kind == ASM_TOK_REG &&
                (ops[2]->kind == ASM_TOK_IMM || ops[2]->kind == ASM_TOK_SYM)) {
                ins.rd = ops[0]->reg_id;
                ins.rs1 = ops[1]->reg_id;
                ins.imm = ops[2]->num_val;
            } else { ok = 0; set_err(ln, "Usage: op rd, rs1, imm"); }
            break;

        case ASM_OP_ADD: case ASM_OP_SUB: case ASM_OP_XOR:
        case ASM_OP_AND: case ASM_OP_OR:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                ops[1]->kind == ASM_TOK_REG && ops[2]->kind == ASM_TOK_REG) {
                ins.rd = ops[0]->reg_id;
                ins.rs1 = ops[1]->reg_id;
                ins.rs2 = ops[2]->reg_id;
            } else { ok = 0; set_err(ln, "Usage: op rd, rs1, rs2"); }
            break;

        case ASM_OP_LW: case ASM_OP_LBU:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                (ops[1]->kind == ASM_TOK_IMM || ops[1]->kind == ASM_TOK_SYM) &&
                ops[2]->kind == ASM_TOK_REG) {
                ins.rd = ops[0]->reg_id;
                ins.imm = ops[1]->num_val;
                ins.rs1 = ops[2]->reg_id;
            } else { ok = 0; set_err(ln, "Usage: lw rd, off(rs1)"); }
            break;

        case ASM_OP_SW:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                (ops[1]->kind == ASM_TOK_IMM || ops[1]->kind == ASM_TOK_SYM) &&
                ops[2]->kind == ASM_TOK_REG) {
                ins.rs2 = ops[0]->reg_id;
                ins.imm = ops[1]->num_val;
                ins.rs1 = ops[2]->reg_id;
            } else { ok = 0; set_err(ln, "Usage: sw rs2, off(rs1)"); }
            break;

        case ASM_OP_BEQ: case ASM_OP_BNE: case ASM_OP_BLT: case ASM_OP_BGE:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG && ops[1]->kind == ASM_TOK_REG) {
                ins.rs1 = ops[0]->reg_id;
                ins.rs2 = ops[1]->reg_id;
                if (ops[2]->kind == ASM_TOK_IMM) {
                    ins.imm = ops[2]->num_val;
                } else if (ops[2]->kind == ASM_TOK_LABEL) {
                    u16 tpc = 0u;
                    if (find_label(g.src + ops[2]->offset, ops[2]->len, &tpc)) {
                        ins.imm = ((i32)tpc - (i32)cur_pc) * 4;
                    } else { ok = 0; ops[2]->kind = ASM_TOK_ERROR; set_err(ln, "Unknown branch label"); }
                } else { ok = 0; set_err(ln, "Branch target must be offset or label"); }
            } else { ok = 0; set_err(ln, "Usage: bne rs1, rs2, off/label"); }
            break;

        case ASM_OP_J:
            if (nops == 1u) {
                if (ops[0]->kind == ASM_TOK_IMM) {
                    ins.imm = ops[0]->num_val;
                } else if (ops[0]->kind == ASM_TOK_LABEL) {
                    u16 tpc = 0u;
                    if (find_label(g.src + ops[0]->offset, ops[0]->len, &tpc)) {
                        ins.imm = ((i32)tpc - (i32)cur_pc) * 4;
                    } else { ok = 0; ops[0]->kind = ASM_TOK_ERROR; set_err(ln, "Unknown jump label"); }
                } else { ok = 0; set_err(ln, "Usage: j offset/label"); }
            } else { ok = 0; set_err(ln, "Usage: j offset/label"); }
            break;

        case ASM_OP_JAL:
            if (nops == 2u && ops[0]->kind == ASM_TOK_REG) {
                ins.rd = ops[0]->reg_id;
                if (ops[1]->kind == ASM_TOK_IMM) ins.imm = ops[1]->num_val;
                else if (ops[1]->kind == ASM_TOK_LABEL) {
                    u16 tpc = 0u;
                    if (find_label(g.src + ops[1]->offset, ops[1]->len, &tpc)) {
                        ins.imm = ((i32)tpc - (i32)cur_pc) * 4;
                    } else { ok = 0; ops[1]->kind = ASM_TOK_ERROR; set_err(ln, "Unknown jal label"); }
                } else { ok = 0; set_err(ln, "Usage: jal rd, offset/label"); }
            } else { ok = 0; set_err(ln, "Usage: jal rd, offset/label"); }
            break;

        case ASM_OP_JALR:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                ops[1]->kind == ASM_TOK_IMM && ops[2]->kind == ASM_TOK_REG) {
                ins.rd = ops[0]->reg_id;
                ins.imm = ops[1]->num_val;
                ins.rs1 = ops[2]->reg_id;
            } else { ok = 0; set_err(ln, "Usage: jalr rd, off(rs1)"); }
            break;

        default:
            ok = 0;
            set_err(ln, "Unsupported opcode");
            break;
        }

        if (ok) g.insns[g.insn_count++] = ins;
    }
}

/* --- 3. Execution Engine & Trace Recorder --- */
ASM_EXPORT void asm_env_reset(void) {
    for (u32 i = 0u; i < 32u; i++) g.regs[i] = g.init_regs[i];
    g.regs[0] = 0u;
    for (u32 i = 0u; i < ASM_MEM_WORDS; i++) g.mem[i] = g.init_mem[i];
    g.pc = 0u;
    g.trace_count = 0u;
    g.selected_trace = -1;
    g.status = g.error_count > 0u ? ASM_STAT_PARSE_ERR : ASM_STAT_READY;
}

ASM_EXPORT void asm_env_init(void) {
    g.src_len = 0u;
    g.src[0] = '\0';
    g.line_count = 0u;
    g.tok_count = 0u;
    g.insn_count = 0u;
    g.error_count = 0u;
    g.unit = ASM_UNIT_BYTE;
    g.target_reg = 10u; /* a0 */
    g.bad_val = 0xA0u;
    g.good_val = 0xA5u;
    for (u32 i = 0u; i < 32u; i++) g.init_regs[i] = 0u;
    for (u32 i = 0u; i < ASM_MEM_WORDS; i++) g.init_mem[i] = 0u;
    g.init_regs[10] = g.bad_val;
    asm_env_reset();
}

ASM_EXPORT uintptr_t asm_env_src_ptr(void) { return (uintptr_t)g.src; }
ASM_EXPORT u32       asm_env_src_cap(void) { return ASM_SRC_CAP - 1u; }

ASM_EXPORT u32 asm_env_set_source(u32 len) {
    if (len >= ASM_SRC_CAP) len = ASM_SRC_CAP - 1u;
    g.src_len = len;
    g.src[len] = '\0';
    lex_source();
    parse_tokens();
    asm_env_reset();
    return g.error_count == 0u ? 1u : 0u;
}

ASM_EXPORT void asm_env_configure(u32 unit_bits, u32 target_reg, u32 bad_val, u32 good_val) {
    g.unit = normalize_unit(unit_bits);
    g.target_reg = (u8)(target_reg & 31u);
    u32 m = asm_unit_mask(g.unit);
    g.bad_val = bad_val & m;
    g.good_val = good_val & m;
    g.init_regs[g.target_reg] = g.bad_val;
    asm_env_reset();
}

ASM_EXPORT void asm_env_set_init_reg(u32 reg, u32 val) {
    if (reg > 0u && reg < 32u) g.init_regs[reg] = val;
    asm_env_reset();
}

ASM_EXPORT void asm_env_set_init_mem(u32 word_idx, u32 val) {
    if (word_idx < ASM_MEM_WORDS) g.init_mem[word_idx] = val;
    asm_env_reset();
}

static u32 current_out_val(void) {
    u32 m = asm_unit_mask(g.unit);
    if (g.selected_trace >= 0 && (u32)g.selected_trace < g.trace_count) {
        return g.trace[g.selected_trace].out_val & m;
    }
    return g.regs[g.target_reg] & m;
}

ASM_EXPORT u32 asm_env_step(void) {
    if (g.error_count > 0u) { g.status = ASM_STAT_PARSE_ERR; return g.status; }
    if (g.pc >= g.insn_count) {
        u32 diff = (g.regs[g.target_reg] ^ g.good_val) & asm_unit_mask(g.unit);
        g.status = (diff == 0u && g.insn_count > 0u) ? ASM_STAT_MATCH : ASM_STAT_HALTED;
        return g.status;
    }
    if (g.trace_count >= ASM_MAX_TRACE) {
        g.status = ASM_STAT_STEP_CAP;
        return g.status;
    }

    const AsmInstr *in = &g.insns[g.pc];
    u32 before = g.regs[in->rd];
    u32 next_pc = g.pc + 1u;
    u8 branch_taken = 0u;
    u8 is_store = 0u;
    u32 mem_addr = 0u;

    switch (in->op) {
    case ASM_OP_NOP: break;
    case ASM_OP_LI:   if (in->rd) g.regs[in->rd] = (u32)in->imm; break;
    case ASM_OP_MV:   if (in->rd) g.regs[in->rd] = g.regs[in->rs1]; break;
    case ASM_OP_ADDI: if (in->rd) g.regs[in->rd] = g.regs[in->rs1] + (u32)in->imm; break;
    case ASM_OP_ADD:  if (in->rd) g.regs[in->rd] = g.regs[in->rs1] + g.regs[in->rs2]; break;
    case ASM_OP_SUB:  if (in->rd) g.regs[in->rd] = g.regs[in->rs1] - g.regs[in->rs2]; break;
    case ASM_OP_XORI: if (in->rd) g.regs[in->rd] = g.regs[in->rs1] ^ (u32)in->imm; break;
    case ASM_OP_ANDI: if (in->rd) g.regs[in->rd] = g.regs[in->rs1] & (u32)in->imm; break;
    case ASM_OP_ORI:  if (in->rd) g.regs[in->rd] = g.regs[in->rs1] | (u32)in->imm; break;
    case ASM_OP_XOR:  if (in->rd) g.regs[in->rd] = g.regs[in->rs1] ^ g.regs[in->rs2]; break;
    case ASM_OP_AND:  if (in->rd) g.regs[in->rd] = g.regs[in->rs1] & g.regs[in->rs2]; break;
    case ASM_OP_OR:   if (in->rd) g.regs[in->rd] = g.regs[in->rs1] | g.regs[in->rs2]; break;
    case ASM_OP_SLLI: if (in->rd) g.regs[in->rd] = g.regs[in->rs1] << ((u32)in->imm & 31u); break;
    case ASM_OP_SRLI: if (in->rd) g.regs[in->rd] = g.regs[in->rs1] >> ((u32)in->imm & 31u); break;
    case ASM_OP_LW: {
        mem_addr = g.regs[in->rs1] + (u32)in->imm;
        u32 idx = (mem_addr >> 2) & (ASM_MEM_WORDS - 1u);
        if (in->rd) g.regs[in->rd] = g.mem[idx];
        break;
    }
    case ASM_OP_LBU: {
        mem_addr = g.regs[in->rs1] + (u32)in->imm;
        u32 idx = (mem_addr >> 2) & (ASM_MEM_WORDS - 1u);
        u32 shift = (mem_addr & 3u) * 8u;
        if (in->rd) g.regs[in->rd] = (g.mem[idx] >> shift) & 0xFFu;
        break;
    }
    case ASM_OP_SW: {
        mem_addr = g.regs[in->rs1] + (u32)in->imm;
        u32 idx = (mem_addr >> 2) & (ASM_MEM_WORDS - 1u);
        g.mem[idx] = g.regs[in->rs2];
        is_store = 1u;
        break;
    }
    case ASM_OP_BEQ:
        if (g.regs[in->rs1] == g.regs[in->rs2]) { next_pc = (u32)((i32)g.pc + in->imm / 4); branch_taken = 1u; }
        break;
    case ASM_OP_BNE:
        if (g.regs[in->rs1] != g.regs[in->rs2]) { next_pc = (u32)((i32)g.pc + in->imm / 4); branch_taken = 1u; }
        break;
    case ASM_OP_BLT:
        if ((i32)g.regs[in->rs1] < (i32)g.regs[in->rs2]) { next_pc = (u32)((i32)g.pc + in->imm / 4); branch_taken = 1u; }
        break;
    case ASM_OP_BGE:
        if ((i32)g.regs[in->rs1] >= (i32)g.regs[in->rs2]) { next_pc = (u32)((i32)g.pc + in->imm / 4); branch_taken = 1u; }
        break;
    case ASM_OP_J:
        next_pc = (u32)((i32)g.pc + in->imm / 4);
        branch_taken = 1u;
        break;
    case ASM_OP_JAL:
        if (in->rd) g.regs[in->rd] = (g.pc + 1u) * 4u;
        next_pc = (u32)((i32)g.pc + in->imm / 4);
        branch_taken = 1u;
        break;
    case ASM_OP_JALR: {
        u32 target = (g.regs[in->rs1] + (u32)in->imm) >> 2;
        if (in->rd) g.regs[in->rd] = (g.pc + 1u) * 4u;
        next_pc = target;
        branch_taken = 1u;
        break;
    }
    case ASM_OP_RET:
        next_pc = g.regs[1] >> 2;
        branch_taken = 1u;
        break;
    default: break;
    }
    g.regs[0] = 0u;

    u32 mask = asm_unit_mask(g.unit);
    u32 outv = g.regs[g.target_reg] & mask;
    u32 diff = (outv ^ g.good_val) & mask;

    AsmTraceFrame *tf = &g.trace[g.trace_count++];
    tf->step = (u16)g.trace_count;
    tf->pc = (u16)g.pc;
    tf->line_idx = in->line_idx;
    tf->op = in->op;
    tf->rd = in->rd;
    tf->before_val = before;
    tf->after_val = g.regs[in->rd];
    tf->out_val = outv;
    tf->diff_mask = diff;
    tf->mem_addr = mem_addr;
    tf->branch_taken = branch_taken;
    tf->is_store = is_store;

    g.pc = next_pc;
    g.selected_trace = (i32)(g.trace_count - 1u);

    if (g.pc >= g.insn_count) {
        g.status = (diff == 0u) ? ASM_STAT_MATCH : ASM_STAT_MISMATCH;
    } else {
        g.status = ASM_STAT_RUNNING;
    }
    return g.status;
}

ASM_EXPORT u32 asm_env_run(u32 max_steps) {
    asm_env_reset();
    if (g.error_count > 0u) return ASM_STAT_PARSE_ERR;
    if (max_steps == 0u || max_steps > ASM_MAX_TRACE) max_steps = ASM_MAX_TRACE;
    for (u32 i = 0u; i < max_steps; i++) {
        u32 st = asm_env_step();
        if (st == ASM_STAT_MATCH || st == ASM_STAT_MISMATCH || st == ASM_STAT_HALTED || st == ASM_STAT_STEP_CAP) {
            return st;
        }
    }
    return g.status;
}

ASM_EXPORT void asm_env_select_trace(i32 idx) {
    if (idx < 0 || (u32)idx >= g.trace_count) g.selected_trace = -1;
    else g.selected_trace = idx;
}

/* --- Getters --- */
ASM_EXPORT u32 asm_env_status(void)         { return g.status; }
ASM_EXPORT u32 asm_env_unit(void)           { return g.unit; }
ASM_EXPORT u32 asm_env_pc(void)             { return g.pc; }
ASM_EXPORT u32 asm_env_token_count(void)    { return g.tok_count; }
ASM_EXPORT u32 asm_env_insn_count(void)     { return g.insn_count; }
ASM_EXPORT u32 asm_env_error_count(void)    { return g.error_count; }
ASM_EXPORT u32 asm_env_error_line(void)     { return g.error_line; }
ASM_EXPORT u32 asm_env_trace_count(void)    { return g.trace_count; }
ASM_EXPORT i32 asm_env_selected_trace(void) { return g.selected_trace; }
ASM_EXPORT u32 asm_env_reg(u32 r)           { return g.regs[r & 31u]; }
ASM_EXPORT u32 asm_env_out_val(void)        { return current_out_val(); }
ASM_EXPORT u32 asm_env_diff_mask(void)      { return (current_out_val() ^ g.good_val) & asm_unit_mask(g.unit); }

/* --- 4. WASM Display-List Renderer (100% Typed Layout in C99) --- */
static u32 pool_push_n(const char *s, u32 len) {
    u32 off = g.text_used;
    for (u32 i = 0u; i < len && g.text_used < ASM_TEXT_POOL; i++) {
        g.text_pool[g.text_used++] = s[i];
    }
    return off;
}


static u32 fmt_u32_dec(char *buf, u32 v) {
    char tmp[16];
    u32 n = 0u;
    if (v == 0u) { buf[0] = '0'; return 1u; }
    while (v > 0u) { tmp[n++] = (char)('0' + (v % 10u)); v /= 10u; }
    for (u32 i = 0u; i < n; i++) buf[i] = tmp[n - 1u - i];
    return n;
}

static u32 fmt_hex(char *buf, u32 v, u32 digits) {
    static const char hx[] = "0123456789ABCDEF";
    buf[0] = '0'; buf[1] = 'x';
    for (u32 i = 0u; i < digits; i++) {
        buf[2u + digits - 1u - i] = hx[(v >> (i * 4u)) & 0xFu];
    }
    return 2u + digits;
}

static void emit_rect(i32 kind, i32 x, i32 y, i32 w, i32 h, u32 color) {
    if (g.cmd_count >= ASM_MAX_CMDS) return;
    AsmDrawCmd *c = &g.cmds[g.cmd_count++];
    c->kind = kind; c->x = x; c->y = y; c->w = w; c->h = h;
    c->color = color; c->text_off = 0u; c->text_len = 0u;
}

static void emit_line(i32 x1, i32 y1, i32 x2, i32 y2, u32 color) {
    if (g.cmd_count >= ASM_MAX_CMDS) return;
    AsmDrawCmd *c = &g.cmds[g.cmd_count++];
    c->kind = ASM_CMD_LINE; c->x = x1; c->y = y1; c->w = x2; c->h = y2;
    c->color = color; c->text_off = 0u; c->text_len = 0u;
}

/* flags: bit 16 = bold, bit 17 = center, bit 18 = right, bits 20..27 = font_px */
static void emit_text_n(i32 x, i32 y, const char *s, u32 len, u32 color, u32 font_px, u32 align_bold) {
    if (g.cmd_count >= ASM_MAX_CMDS || len == 0u) return;
    u32 off = pool_push_n(s, len);
    AsmDrawCmd *c = &g.cmds[g.cmd_count++];
    c->kind = ASM_CMD_TEXT; c->x = x; c->y = y; c->w = 0; c->h = 0;
    c->color = color;
    c->text_off = off;
    c->text_len = (len & 0xFFFFu) | align_bold | ((font_px & 0xFFu) << 20);
}

static void emit_text(i32 x, i32 y, const char *s, u32 color, u32 font_px, u32 align_bold) {
    u32 len = 0u;
    while (s[len]) len++;
    emit_text_n(x, y, s, len, color, font_px, align_bold);
}

enum {
    TF_BOLD   = 1u << 16,
    TF_CENTER = 1u << 17,
    TF_RIGHT  = 1u << 18
};

ASM_EXPORT u32 asm_env_build_frame(u32 width_px, u32 flags) {
    if (width_px < 280u) width_px = 280u;
    if (width_px > 1200u) width_px = 1200u;
    i32 W = (i32)width_px;

    int dark_mode  = (flags & 1u) != 0u;
    int show_lexer = (flags & 2u) != 0u || g.error_count > 0u;
    int hide_bits  = (flags & 4u) != 0u;

    g.cmd_count = 0u;
    g.text_used = 0u;
    g.hit_count = 0u;

    /* Theme palette (0xRRGGBBAA) — flat, clean, zero nested card frames */
    u32 c_bg      = dark_mode ? 0x111620FFu : 0xFAF9F6FFu;
    u32 c_surf2   = dark_mode ? 0x1A2230FFu : 0xEFECE6FFu;
    u32 c_border  = dark_mode ? 0x2E3B4EFFu : 0xD2CCC0FFu;
    u32 c_text    = dark_mode ? 0xE6EDF7FFu : 0x1A1D24FFu;
    u32 c_dim     = dark_mode ? 0x94A3B8FFu : 0x5B616EFFu;
    u32 c_accent  = dark_mode ? 0x4F8EF7FFu : 0x2E5EA8FFu;
    u32 c_ok      = dark_mode ? 0x4ADE80FFu : 0x15803DFFu;
    u32 c_ok_bg   = dark_mode ? 0x052E16FFu : 0xDCFCE7FFu;
    u32 c_err     = dark_mode ? 0xF87171FFu : 0xB91C1CFFu;
    u32 c_err_bg  = dark_mode ? 0x450A0AFFu : 0xFEE2E2FFu;
    u32 c_warn    = dark_mode ? 0xFBBF24FFu : 0xB45309FFu;
    u32 c_warn_bg = dark_mode ? 0x451A03FFu : 0xFEF3C7FFu;
    u32 c_sym     = dark_mode ? 0xC084FCFFu : 0x7C3AEDFFu;
    u32 c_reg     = dark_mode ? 0x2DD4BFFFu : 0x0F766EFFu;

    /* Full-bleed background (height updated at end) */
    emit_rect(ASM_CMD_RECT_FILL, 0, 0, W, 300, c_bg);

    i32 pad = 6;
    i32 y = 0;

    /* --- SECTION 1: SLIM FULL-BLEED STATUS BAR (28px, vertically centered) --- */
    i32 hdr_h = 28;
    emit_rect(ASM_CMD_RECT_FILL, 0, y, W, hdr_h, c_surf2);

    const char *uname = asm_unit_name(g.unit);
    i32 pill_w = 82;
    emit_rect(ASM_CMD_RECT_FILL, pad, y + 4, pill_w, 20, c_accent);
    emit_text(pad + pill_w / 2, y + hdr_h / 2, uname, 0xFFFFFFFFu, 10, TF_BOLD | TF_CENTER);

    u32 outv = current_out_val();
    u32 diff = (outv ^ g.good_val) & asm_unit_mask(g.unit);
    u32 bits_off = popcnt32(diff);

    char st_buf[24];
    u32 st_n = 0u;
    u32 st_col = c_dim;
    if (g.error_count > 0u) {
        const char *s = "SYNTAX ERR";
        while (s[st_n]) { st_buf[st_n] = s[st_n]; st_n++; }
        st_col = c_err;
    } else if (hide_bits) {
        const char *s = g.trace_count > 0u ? "LIVE WASM" : "READY";
        while (s[st_n]) { st_buf[st_n] = s[st_n]; st_n++; }
        st_col = g.trace_count > 0u ? c_ok : c_dim;
    } else if (diff == 0u && g.trace_count > 0u) {
        const char *s = "MATCH OK";
        while (s[st_n]) { st_buf[st_n] = s[st_n]; st_n++; }
        st_col = c_ok;
    } else if (bits_off > 0u) {
        st_n = fmt_u32_dec(st_buf, bits_off);
        const char *s = bits_off == 1u ? " BIT OFF" : " BITS OFF";
        for (u32 k = 0u; s[k]; k++) st_buf[st_n++] = s[k];
        st_col = c_err;
    } else {
        const char *s = "READY";
        while (s[st_n]) { st_buf[st_n] = s[st_n]; st_n++; }
    }
    emit_text_n(pad + pill_w + 8, y + hdr_h / 2, st_buf, st_n, st_col, 11, TF_BOLD);

    char stat_buf[24];
    u32 sn = 0u;
    stat_buf[sn++] = 'S'; stat_buf[sn++] = 'T'; stat_buf[sn++] = 'E'; stat_buf[sn++] = 'P'; stat_buf[sn++] = ' ';
    sn += fmt_u32_dec(stat_buf + sn, g.trace_count);
    emit_text_n(W - pad, y + hdr_h / 2, stat_buf, sn, c_dim, 10, TF_RIGHT);

    y += hdr_h;
    emit_line(0, y, W, y, c_border);

    u32 hex_digs = g.unit <= 4u ? 1u : (g.unit <= 8u ? 2u : (g.unit <= 16u ? 4u : 8u));

    /* --- SECTION 2: SINGLE-LINE TYPED BIT-UNIT INSPECTOR (ZERO CLIPPING) --- */
    if (!hide_bits) {
        u32 show_bits = g.unit <= 8u ? g.unit : 8u;
        int hex_mode = g.unit > 8u;
        u32 cols = hex_mode ? (g.unit / 4u) : show_bits;

        i32 lbl_w = W < 360 ? 34 : 42;
        i32 val_w = W < 360 ? 58 : 74;
        i32 gap   = W < 360 ? 2 : 4;
        i32 grid_w = W - pad * 2 - lbl_w - val_w;
        i32 cell_w = (grid_w - (i32)(cols - 1u) * gap) / (i32)cols;
        if (cell_w > 32) cell_w = 32;
        if (cell_w < 16) cell_w = 16;
        i32 cell_h = 22;

        i32 by = y + 12;
        emit_text(pad, by, "VAL", c_dim, 9, TF_BOLD);
        for (u32 i = 0u; i < cols; i++) {
            u32 bit_pos = cols - 1u - i;
            i32 cx = pad + lbl_w + (i32)i * (cell_w + gap);
            char wbuf[8];
            u32 wn = 0u;
            if (hex_mode) { wbuf[wn++] = 'n'; wn += fmt_u32_dec(wbuf + wn, bit_pos); }
            else          { wn = fmt_u32_dec(wbuf, 1u << bit_pos); }
            emit_text_n(cx + cell_w / 2, by, wbuf, wn, c_dim, 9, TF_CENTER);
        }
        emit_text(W - pad, by, "DEC/HEX", c_dim, 9, TF_RIGHT);
        by += 10;

        const char *row_lbls[4] = { "BAD", "OUT", "GOOD", "XOR" };
        u32 row_vals[4] = { g.bad_val, outv, g.good_val, diff };

        for (u32 r = 0u; r < 4u; r++) {
            i32 mid_y = by + cell_h / 2;
            emit_text(pad, mid_y, row_lbls[r], r == 1u ? c_text : c_dim, 10, TF_BOLD);
            for (u32 i = 0u; i < cols; i++) {
                u32 pos = cols - 1u - i;
                i32 cx = pad + lbl_w + (i32)i * (cell_w + gap);
                u32 v = hex_mode ? ((row_vals[r] >> (pos * 4u)) & 0xFu) : ((row_vals[r] >> pos) & 1u);
                u32 gv = hex_mode ? ((g.good_val >> (pos * 4u)) & 0xFu) : ((g.good_val >> pos) & 1u);

                u32 bg = c_surf2, bd = c_border, tc = c_text;
                if (r == 1u) {
                    if (v == gv) { bg = c_ok_bg; bd = c_ok; tc = c_ok; }
                    else         { bg = c_err_bg; bd = c_err; tc = c_err; }
                } else if (r == 3u && v != 0u) {
                    bg = c_warn_bg; bd = c_warn; tc = c_warn;
                }
                emit_rect(ASM_CMD_RECT_FILL, cx, by, cell_w, cell_h, bg);
                emit_rect(ASM_CMD_RECT_STROKE, cx, by, cell_w, cell_h, bd);

                char ch[2];
                if (r == 3u && !hex_mode) ch[0] = v ? '^' : '.';
                else ch[0] = "0123456789ABCDEF"[v & 0xFu];
                emit_text_n(cx + cell_w / 2, mid_y, ch, 1u, tc, 12, TF_BOLD | TF_CENTER);
            }
            char vbuf[24];
            u32 vn = 0u;
            if (r != 3u && g.unit <= 16u) {
                vn += fmt_u32_dec(vbuf + vn, row_vals[r]);
                vbuf[vn++] = ' ';
            }
            vn += fmt_hex(vbuf + vn, row_vals[r], hex_digs);
            emit_text_n(W - pad, mid_y, vbuf, vn, r == 1u ? c_text : c_dim, 10, TF_RIGHT);
            by += cell_h + 4;
        }
        y = by + 4;
        emit_line(0, y, W, y, c_border);
    }

    /* --- SECTION 3: LEXED CODE VIEW (Standalone workbench or on syntax error) --- */
    if (show_lexer) {
        u32 vis_lines = g.line_count > 0u ? g.line_count : 1u;
        if (vis_lines > 12u) vis_lines = 12u;
        i32 line_h = 20;

        emit_text(pad, y + 11, "LEXER TOKENS", c_dim, 9, TF_BOLD);
        char tcnt[24];
        u32 tn = fmt_u32_dec(tcnt, g.tok_count);
        const char *tsuf = " TOK";
        for (u32 k = 0u; tsuf[k]; k++) tcnt[tn++] = tsuf[k];
        emit_text_n(W - pad, y + 11, tcnt, tn, c_dim, 9, TF_RIGHT);

        i32 cy = y + 20;
        i32 active_ln = -1;
        if (g.selected_trace >= 0 && (u32)g.selected_trace < g.trace_count) {
            active_ln = (i32)g.trace[g.selected_trace].line_idx;
        } else if (g.pc < g.insn_count) {
            active_ln = (i32)g.insns[g.pc].line_idx;
        }

        u32 ti = 0u;
        for (u32 ln = 0u; ln < vis_lines; ln++) {
            i32 mid_y = cy + line_h / 2;
            if ((i32)ln == active_ln) {
                emit_rect(ASM_CMD_RECT_FILL, 0, cy, W, line_h, c_warn_bg);
            }
            char lnb[6];
            u32 lnn = fmt_u32_dec(lnb, ln + 1u);
            emit_text_n(pad + 16, mid_y, lnb, lnn, c_dim, 10, TF_RIGHT);
            emit_line(pad + 22, cy, pad + 22, cy + line_h, c_border);

            while (ti < g.tok_count && g.toks[ti].line < ln) ti++;
            i32 tx = pad + 28;
            while (ti < g.tok_count && g.toks[ti].line == ln) {
                const AsmToken *tk = &g.toks[ti++];
                u32 col = c_text;
                u32 flg = 0u;
                if (tk->kind == ASM_TOK_MNEM)         { col = c_accent; flg = TF_BOLD; }
                else if (tk->kind == ASM_TOK_REG)     { col = c_reg;    flg = TF_BOLD; }
                else if (tk->kind == ASM_TOK_IMM)     { col = c_warn;   }
                else if (tk->kind == ASM_TOK_SYM)     { col = c_sym;    flg = TF_BOLD; }
                else if (tk->kind == ASM_TOK_LABEL)   { col = c_ok;     flg = TF_BOLD; }
                else if (tk->kind == ASM_TOK_COMMENT) { col = c_dim;    }
                else if (tk->kind == ASM_TOK_ERROR)   { col = c_err;    flg = TF_BOLD; }

                i32 tok_x = pad + 28 + (i32)tk->col * 7;
                if (tok_x < tx) tok_x = tx;
                emit_text_n(tok_x, mid_y, g.src + tk->offset, tk->len, col, 11, flg);
                tx = tok_x + (i32)tk->len * 7 + 4;
            }
            cy += line_h;
        }
        if (g.error_count > 0u) {
            emit_rect(ASM_CMD_RECT_FILL, 0, cy, W, 20, c_err_bg);
            emit_text(pad, cy + 10, g.error_msg, c_err, 10, TF_BOLD);
            cy += 20;
        }
        y = cy + 4;
        emit_line(0, y, W, y, c_border);
    }

    /* --- SECTION 4: COMPACT CLICKABLE TRACE (TAP ROW TO SCRUB) --- */
    u32 show_tr = g.trace_count < 6u ? g.trace_count : 6u;
    emit_text(pad, y + 11, "TRACE (TAP TO SCRUB)", c_dim, 9, TF_BOLD);
    i32 ty = y + 20;

    if (show_tr == 0u) {
        emit_text(pad, ty + 10, "Edit an op or value to run instantly in WASM.", c_dim, 10, 0u);
        ty += 22;
    } else {
        u32 start_t = g.trace_count > show_tr ? (g.trace_count - show_tr) : 0u;
        for (u32 k = 0u; k < show_tr; k++) {
            u32 tidx = start_t + k;
            const AsmTraceFrame *tf = &g.trace[tidx];
            int is_sel = (g.selected_trace == (i32)tidx);
            i32 row_h = 20;
            if (is_sel) {
                emit_rect(ASM_CMD_RECT_FILL, 0, ty, W, row_h, c_warn_bg);
            }
            if (g.hit_count < ASM_MAX_TRACE) {
                g.hit_boxes[g.hit_count].y0 = ty;
                g.hit_boxes[g.hit_count].y1 = ty + row_h;
                g.hit_boxes[g.hit_count].trace_idx = (i32)tidx;
                g.hit_count++;
            }

            char row[80];
            u32 rn = 0u;
            row[rn++] = '#'; rn += fmt_u32_dec(row + rn, tf->step);
            row[rn++] = ' ';
            const char *oname = k_op_names[tf->op < ASM_OP_COUNT ? tf->op : 0u];
            for (u32 m = 0u; oname[m]; m++) row[rn++] = oname[m];
            row[rn++] = ' ';
            if (tf->rd > 0u) {
                const char *rname = k_abi_regs[tf->rd & 31u];
                for (u32 m = 0u; rname[m]; m++) row[rn++] = rname[m];
                row[rn++] = ':'; row[rn++] = ' ';
                rn += fmt_hex(row + rn, tf->before_val & asm_unit_mask(g.unit), hex_digs);
                row[rn++] = ' '; row[rn++] = '-'; row[rn++] = '>'; row[rn++] = ' ';
                rn += fmt_hex(row + rn, tf->after_val & asm_unit_mask(g.unit), hex_digs);
            } else if (tf->is_store) {
                const char *st = "MEM[";
                for (u32 m = 0u; st[m]; m++) row[rn++] = st[m];
                rn += fmt_hex(row + rn, tf->mem_addr, 2u);
                row[rn++] = ']';
            } else if (tf->branch_taken) {
                const char *br = "BRANCH";
                for (u32 m = 0u; br[m]; m++) row[rn++] = br[m];
            }
            emit_text_n(pad, ty + row_h / 2, row, rn, is_sel ? c_text : c_dim, 11, is_sel ? TF_BOLD : 0u);

            if (!hide_bits) {
                u32 bo = popcnt32(tf->diff_mask);
                if (bo == 0u) {
                    emit_text(W - pad, ty + row_h / 2, "MATCH", c_ok, 10, TF_BOLD | TF_RIGHT);
                } else {
                    char eb[16];
                    u32 en = fmt_u32_dec(eb, bo);
                    const char *es = " off";
                    for (u32 m = 0u; es[m]; m++) eb[en++] = es[m];
                    emit_text_n(W - pad, ty + row_h / 2, eb, en, c_err, 10, TF_RIGHT);
                }
            }
            ty += row_h + 1;
        }
    }
    y = ty + 4;

    g.frame_height = (u32)y;
    g.cmds[0].h = y;
    return g.cmd_count;
}

ASM_EXPORT u32       asm_env_frame_height(void) { return g.frame_height; }
ASM_EXPORT u32       asm_env_cmd_count(void)    { return g.cmd_count; }
ASM_EXPORT uintptr_t asm_env_cmd_ptr(void)      { return (uintptr_t)g.cmds; }
ASM_EXPORT uintptr_t asm_env_text_ptr(void)     { return (uintptr_t)g.text_pool; }

ASM_EXPORT i32 asm_env_hit_test(i32 x, i32 y) {
    (void)x;
    for (u32 i = 0u; i < g.hit_count; i++) {
        if (y >= g.hit_boxes[i].y0 && y <= g.hit_boxes[i].y1) {
            return g.hit_boxes[i].trace_idx;
        }
    }
    return -1;
}
