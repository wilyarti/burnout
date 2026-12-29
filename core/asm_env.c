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

/* Classic 192-step neon rainbow from radio-browser-mono (0=red, 32=yellow, 63=green, 95=cyan, 127=blue, 159=magenta) */
static u32 rainbow_color_rgba(i32 spectrum) {
    spectrum = ((spectrum % 192) + 192) % 192;
    u32 r = 0u, g_ch = 0u, b = 0u;
    u32 sector = (u32)(spectrum >> 5);
    u32 amp = (u32)(spectrum & 0x1F);
    switch (sector) {
    case 0u: r = 31u;       g_ch = amp;      b = 0u;        break; /* red -> yellow */
    case 1u: r = 31u - amp; g_ch = 31u;      b = 0u;        break; /* yellow -> green */
    case 2u: r = 0u;        g_ch = 31u;      b = amp;       break; /* green -> cyan */
    case 3u: r = 0u;        g_ch = 31u - amp; b = 31u;      break; /* cyan -> blue */
    case 4u: r = amp;       g_ch = 0u;       b = 31u;       break; /* blue -> magenta */
    default: r = 31u;       g_ch = 0u;       b = 31u - amp; break; /* magenta -> red */
    }
    u32 rr = (r * 255u) / 31u;
    u32 gg = (g_ch * 255u) / 31u;
    u32 bb = (b * 255u) / 31u;
    return (rr << 24) | (gg << 16) | (bb << 8) | 0xFFu;
}

/* Fixed rainbow colour per bit place-value (1=blue, 2=sky, 4=cyan, 8=green, 16=lime, 32=yellow, 64=orange, 128=red, 256+=magenta) */
static u32 bit_pos_rainbow_rgba(u32 bpos) {
    i32 spec = 127 - (i32)((bpos * 18u) % 192u);
    return rainbow_color_rgba(spec);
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
    "slli","srli","lw","sw","lbu","lb","sb","beq","bne","blt","bge","j","jal","jalr","ret"
};

static int op_has_imm_operand(u8 op) {
    return op == ASM_OP_ANDI || op == ASM_OP_ORI || op == ASM_OP_XORI ||
           op == ASM_OP_ADDI || op == ASM_OP_LI  || op == ASM_OP_SLLI ||
           op == ASM_OP_SRLI;
}

static const char *op_imm_row_label(u8 op) {
    if (op == ASM_OP_ANDI) return "ANDI";
    if (op == ASM_OP_ORI)  return "ORI";
    if (op == ASM_OP_XORI) return "XORI";
    if (op == ASM_OP_ADDI) return "ADDI";
    if (op == ASM_OP_SLLI) return "SLLI";
    if (op == ASM_OP_SRLI) return "SRLI";
    return "IMM";
}

typedef struct { const char *name; i32 val; } AsmSymDef;
static const AsmSymDef k_syms[] = {
    { "NORTH",   0 }, { "EAST",    1 }, { "SOUTH",   2 }, { "WEST",    3 },
    { "MOVE",    0 }, { "REPAIR",  4 }, { "MINE",    4 }, { "SENSE",   8 },
    { "TICKS",  12 }, { "POSX",   16 }, { "ROWMASK",20 }, { "CELL",   24 },
    { "VAL",    28 }, { "GPIO",   32 }, { "SPI",    36 }, { "UART",   40 },
    { "BANK",   44 }, { "MOVED",  48 }, { "SCAN",   52 }, { "STRESS", 56 },
    { "RECON",  60 }, { "WALLS",  64 }, { "ORE",    24 }, { "TURN",   12 },
    { "DRILL_INIT", 256 }, { "SCANNER_READ", 512 }, { "BEACON_TX", 768 }, { "HAS_MOVED", 1024 },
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
    if (streq_ci(s, len, "xzr") || streq_ci(s, len, "wzr")) { *out_id = 0u; return 1; }
    if (streq_ci(s, len, "lr")) { *out_id = 1u; return 1; }
    if (len >= 2u && (s[0] == 'v' || s[0] == 'V') && ch_is_digit(s[1])) { *out_id = 0u; return 1; }
    for (u32 i = 0u; i < 32u; i++) {
        if (streq_ci(s, len, k_abi_regs[i])) { *out_id = (u8)i; return 1; }
    }
    return 0;
}

static int lookup_op(const char *s, u32 len, u8 *out_op) {
    for (u32 i = 0u; i < ASM_OP_COUNT; i++) {
        if (streq_ci(s, len, k_op_names[i])) { *out_op = (u8)i; return 1; }
    }
    /* ARM64 / AArch64 + NEON mnemonic aliases for Regs lexer */
    if (streq_ci(s, len, "mov"))  { *out_op = ASM_OP_LI;   return 1; }
    if (streq_ci(s, len, "adds") || streq_ci(s, len, "subs")) { *out_op = ASM_OP_ADDI; return 1; }
    if (streq_ci(s, len, "ldr"))  { *out_op = ASM_OP_LW;   return 1; }
    if (streq_ci(s, len, "str"))  { *out_op = ASM_OP_SW;   return 1; }
    if (streq_ci(s, len, "cbz")  || streq_ci(s, len, "b.eq")) { *out_op = ASM_OP_BEQ;  return 1; }
    if (streq_ci(s, len, "cbnz") || streq_ci(s, len, "b.ne")) { *out_op = ASM_OP_BNE;  return 1; }
    if (streq_ci(s, len, "b.lt")) { *out_op = ASM_OP_BLT;  return 1; }
    if (streq_ci(s, len, "b.ge")) { *out_op = ASM_OP_BGE;  return 1; }
    if (streq_ci(s, len, "b"))    { *out_op = ASM_OP_J;    return 1; }
    if (streq_ci(s, len, "bl"))   { *out_op = ASM_OP_JAL;  return 1; }
    if (streq_ci(s, len, "lsl"))  { *out_op = ASM_OP_SLLI; return 1; }
    if (streq_ci(s, len, "lsr"))  { *out_op = ASM_OP_SRLI; return 1; }
    if (streq_ci(s, len, "orr"))  { *out_op = ASM_OP_OR;   return 1; }
    if (streq_ci(s, len, "eor"))  { *out_op = ASM_OP_XOR;  return 1; }
    if (streq_ci(s, len, "stp") || streq_ci(s, len, "st1") ||
        streq_ci(s, len, "st1m") || streq_ci(s, len, "ctz")) {
        *out_op = ASM_OP_NOP; return 1;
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
    u32           init_reg_mask;
    u32           init_mem_addr[ASM_MEM_WORDS];
    u32           init_mem_val[ASM_MEM_WORDS];
    u32           init_mem_good[ASM_MEM_WORDS];
    u8            init_mem_has_good[ASM_MEM_WORDS];
    u32           init_mem_count;

    /* Live execution state */
    u32           regs[32];
    u32           mem_addr[ASM_MEM_WORDS];
    u32           mem_val[ASM_MEM_WORDS];
    u32           mem_good[ASM_MEM_WORDS];
    u8            mem_has_good[ASM_MEM_WORDS];
    u8            mem_flags[ASM_MEM_WORDS]; /* 1=init, 2=read, 4=written */
    u32           mem_count;
    u32           pc;
    u32           status;
    AsmTraceFrame trace[ASM_MAX_TRACE];
    u32           trace_count;
    i32           selected_trace; /* -1 = latest/live */
    u32           live_steps;
    u8            has_live_state;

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
    /* Fallback for 1-based line labels emitted by core.wasm (L1 -> pc 0, L5 -> pc 4 / halt) */
    if (len >= 2u && (s[0] == 'L' || s[0] == 'l') && ch_is_digit(s[1])) {
        u32 v = 0u;
        int ok = 1;
        for (u32 k = 1u; k < len; k++) {
            if (!ch_is_digit(s[k])) { ok = 0; break; }
            v = v * 10u + (u32)(s[k] - '0');
        }
        if (ok && v >= 1u && v <= 1024u) {
            *out_pc = (u16)(v - 1u);
            return 1;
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

            /* Comment: //, ;, or # at start-of-line or followed by whitespace/EOL (preserve ARM64 #EAST/#4 immediates) */
            int is_hash_comment = (c == '#' && (tstart == lstart || p + 1u >= end || ch_is_space(g.src[p + 1u])));
            if (is_hash_comment || c == ';' || (c == '/' && p + 1u < end && g.src[p + 1u] == '/')) {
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

            /* Punctuation (RV32I + ARM64 brackets, braces, and # immediate prefix) */
            if (c == ',' || c == '(' || c == ')' || c == '[' || c == ']' || c == '{' || c == '}' || c == '#') {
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
                   g.src[p] != '(' && g.src[p] != ')' && g.src[p] != '[' &&
                   g.src[p] != ']' && g.src[p] != '{' && g.src[p] != '}' &&
                   g.src[p] != '#' && g.src[p] != ';') {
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
            } else if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                ops[1]->kind == ASM_TOK_REG && (ops[2]->kind == ASM_TOK_IMM || ops[2]->kind == ASM_TOK_SYM)) {
                ins.op = (op == ASM_OP_AND) ? ASM_OP_ANDI : (op == ASM_OP_OR) ? ASM_OP_ORI :
                         (op == ASM_OP_XOR) ? ASM_OP_XORI : ASM_OP_ADDI;
                ins.rd = ops[0]->reg_id;
                ins.rs1 = ops[1]->reg_id;
                ins.imm = (op == ASM_OP_SUB) ? -ops[2]->num_val : ops[2]->num_val;
            } else { ok = 0; set_err(ln, "Usage: op rd, rs1, rs2"); }
            break;

        case ASM_OP_LW: case ASM_OP_LBU: case ASM_OP_LB:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                (ops[1]->kind == ASM_TOK_IMM || ops[1]->kind == ASM_TOK_SYM) &&
                ops[2]->kind == ASM_TOK_REG) {
                ins.rd = ops[0]->reg_id;
                ins.imm = ops[1]->num_val;
                ins.rs1 = ops[2]->reg_id;
            } else if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                ops[1]->kind == ASM_TOK_REG &&
                (ops[2]->kind == ASM_TOK_IMM || ops[2]->kind == ASM_TOK_SYM)) {
                ins.rd = ops[0]->reg_id;
                ins.rs1 = ops[1]->reg_id;
                ins.imm = ops[2]->num_val;
            } else { ok = 0; set_err(ln, "Usage: lw rd, off(rs1) or lw rd, rs1, imm"); }
            break;

        case ASM_OP_SW: case ASM_OP_SB:
            if (nops == 3u && ops[0]->kind == ASM_TOK_REG &&
                (ops[1]->kind == ASM_TOK_IMM || ops[1]->kind == ASM_TOK_SYM) &&
                ops[2]->kind == ASM_TOK_REG) {
                ins.rs2 = ops[0]->reg_id;
                ins.imm = ops[1]->num_val;
                ins.rs1 = ops[2]->reg_id;
            } else if ((nops == 3u || nops == 4u) && ops[0]->kind == ASM_TOK_REG &&
                ops[1]->kind == ASM_TOK_REG &&
                (ops[2]->kind == ASM_TOK_IMM || ops[2]->kind == ASM_TOK_SYM)) {
                ins.rs2 = ops[0]->reg_id;
                ins.rs1 = ops[1]->reg_id;
                ins.imm = ops[2]->num_val;
            } else { ok = 0; set_err(ln, "Usage: sw rs2, off(rs1) or sw rs2, rs1, imm"); }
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
            } else if (nops == 2u && ops[0]->kind == ASM_TOK_REG &&
                       (op == ASM_OP_BEQ || op == ASM_OP_BNE)) {
                /* ARM64 cbz/cbnz rs1, target */
                ins.rs1 = ops[0]->reg_id;
                ins.rs2 = 0u;
                if (ops[1]->kind == ASM_TOK_IMM) ins.imm = ops[1]->num_val;
                else if (ops[1]->kind == ASM_TOK_LABEL) {
                    u16 tpc = 0u;
                    if (find_label(g.src + ops[1]->offset, ops[1]->len, &tpc)) {
                        ins.imm = ((i32)tpc - (i32)cur_pc) * 4;
                    } else { ok = 0; ops[1]->kind = ASM_TOK_ERROR; set_err(ln, "Unknown branch label"); }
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
                } else if (nops == 1u) {
                /* ARM64 bl target */
                ins.rd = 1u;
                if (ops[0]->kind == ASM_TOK_IMM || ops[0]->kind == ASM_TOK_SYM) ins.imm = ops[0]->num_val;
                else if (ops[0]->kind == ASM_TOK_LABEL) {
                    u16 tpc = 0u;
                    if (find_label(g.src + ops[0]->offset, ops[0]->len, &tpc)) {
                        ins.imm = ((i32)tpc - (i32)cur_pc) * 4;
                    } else { ok = 0; ops[0]->kind = ASM_TOK_ERROR; set_err(ln, "Unknown bl label"); }
                } else { ok = 0; set_err(ln, "Usage: bl offset/label"); }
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
static i32 mem_find_or_alloc(u32 aligned_addr) {
    for (u32 i = 0u; i < g.mem_count; i++) {
        if (g.mem_addr[i] == aligned_addr) return (i32)i;
    }
    if (g.mem_count >= ASM_MEM_WORDS) return -1;
    u32 idx = g.mem_count++;
    g.mem_addr[idx] = aligned_addr;
    g.mem_val[idx] = 0u;
    g.mem_good[idx] = 0u;
    g.mem_has_good[idx] = 0u;
    g.mem_flags[idx] = 0u;
    return (i32)idx;
}

ASM_EXPORT void asm_env_reset(void) {
    for (u32 i = 0u; i < 32u; i++) g.regs[i] = g.init_regs[i];
    g.regs[0] = 0u;
    g.mem_count = g.init_mem_count;
    for (u32 i = 0u; i < g.init_mem_count; i++) {
        g.mem_addr[i] = g.init_mem_addr[i];
        g.mem_val[i] = g.init_mem_val[i];
        g.mem_good[i] = g.init_mem_good[i];
        g.mem_has_good[i] = g.init_mem_has_good[i];
        g.mem_flags[i] = 1u; /* seeded */
    }
    g.pc = 0u;
    g.trace_count = 0u;
    g.selected_trace = -1;
    g.live_steps = 0u;
    g.has_live_state = 0u;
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
    g.init_mem_count = 0u;
    g.mem_count = 0u;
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
    for (u32 i = 0u; i < 32u; i++) g.init_regs[i] = 0u;
    g.init_reg_mask = 0u;
    g.init_mem_count = 0u;
    for (u32 i = 0u; i < ASM_MEM_WORDS; i++) {
        g.init_mem_good[i] = 0u;
        g.init_mem_has_good[i] = 0u;
    }
    g.init_regs[g.target_reg] = g.bad_val;
    asm_env_reset();
}

ASM_EXPORT void asm_env_set_init_reg(u32 reg, u32 val) {
    if (reg > 0u && reg < 32u) {
        g.init_regs[reg] = val;
        g.init_reg_mask |= (1u << reg);
    }
    asm_env_reset();
}

ASM_EXPORT void asm_env_set_init_mem_addr(u32 byte_addr, u32 val) {
    u32 aligned = byte_addr & ~3u;
    for (u32 i = 0u; i < g.init_mem_count; i++) {
        if (g.init_mem_addr[i] == aligned) {
            g.init_mem_val[i] = val;
            asm_env_reset();
            return;
        }
    }
    if (g.init_mem_count < ASM_MEM_WORDS) {
        g.init_mem_addr[g.init_mem_count] = aligned;
        g.init_mem_val[g.init_mem_count] = val;
        g.init_mem_good[g.init_mem_count] = 0u;
        g.init_mem_has_good[g.init_mem_count] = 0u;
        g.init_mem_count++;
    }
    asm_env_reset();
}

ASM_EXPORT void asm_env_set_init_mem_addr_good(u32 byte_addr, u32 good_val) {
    u32 aligned = byte_addr & ~3u;
    for (u32 i = 0u; i < g.init_mem_count; i++) {
        if (g.init_mem_addr[i] == aligned) {
            g.init_mem_good[i] = good_val;
            g.init_mem_has_good[i] = 1u;
            asm_env_reset();
            return;
        }
    }
    if (g.init_mem_count < ASM_MEM_WORDS) {
        g.init_mem_addr[g.init_mem_count] = aligned;
        g.init_mem_val[g.init_mem_count] = 0u;
        g.init_mem_good[g.init_mem_count] = good_val;
        g.init_mem_has_good[g.init_mem_count] = 1u;
        g.init_mem_count++;
    }
    asm_env_reset();
}

ASM_EXPORT void asm_env_set_init_mem(u32 word_idx, u32 val) {
    if (word_idx < ASM_MEM_WORDS) {
        asm_env_set_init_mem_addr(word_idx * 4u, val);
    }
}

ASM_EXPORT void asm_env_set_init_mem_good(u32 word_idx, u32 good_val) {
    if (word_idx < ASM_MEM_WORDS) {
        asm_env_set_init_mem_addr_good(word_idx * 4u, good_val);
    }
}

ASM_EXPORT u32 asm_env_mem_count(void) { return g.mem_count; }
ASM_EXPORT u32 asm_env_mem_addr(u32 idx) { return idx < g.mem_count ? g.mem_addr[idx] : 0u; }
ASM_EXPORT u32 asm_env_mem_val(u32 idx) { return idx < g.mem_count ? g.mem_val[idx] : 0u; }

ASM_EXPORT void asm_env_set_live_state(u32 pc_bytes, u32 step_count) {
    g.pc = pc_bytes / 4u;
    g.live_steps = step_count;
    g.has_live_state = 1u;
    g.status = ASM_STAT_READY;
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
        i32 slot = mem_find_or_alloc(mem_addr & ~3u);
        if (slot >= 0) {
            g.mem_flags[slot] |= 2u;
            if (in->rd) g.regs[in->rd] = g.mem_val[slot];
        } else if (in->rd) {
            g.regs[in->rd] = 0u;
        }
        break;
    }
    case ASM_OP_LBU:
    case ASM_OP_LB: {
        mem_addr = g.regs[in->rs1] + (u32)in->imm;
        i32 slot = mem_find_or_alloc(mem_addr & ~3u);
        u32 shift = (mem_addr & 3u) * 8u;
        u32 bv = 0u;
        if (slot >= 0) {
            g.mem_flags[slot] |= 2u;
            bv = (g.mem_val[slot] >> shift) & 0xFFu;
        }
        if (in->rd) {
            g.regs[in->rd] = (in->op == ASM_OP_LB && (bv & 0x80u)) ? (bv | 0xFFFFFF00u) : bv;
        }
        break;
    }
    case ASM_OP_SW: {
        mem_addr = g.regs[in->rs1] + (u32)in->imm;
        i32 slot = mem_find_or_alloc(mem_addr & ~3u);
        if (slot >= 0) {
            g.mem_val[slot] = g.regs[in->rs2];
            g.mem_flags[slot] |= 4u;
        }
        is_store = 1u;
        break;
    }
    case ASM_OP_SB: {
        mem_addr = g.regs[in->rs1] + (u32)in->imm;
        i32 slot = mem_find_or_alloc(mem_addr & ~3u);
        if (slot >= 0) {
            u32 shift = (mem_addr & 3u) * 8u;
            g.mem_val[slot] = (g.mem_val[slot] & ~(0xFFu << shift)) | ((g.regs[in->rs2] & 0xFFu) << shift);
            g.mem_flags[slot] |= 4u;
        }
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
    tf->after_val = is_store ? (in->op == ASM_OP_SB ? (g.regs[in->rs2] & 0xFFu) : g.regs[in->rs2]) : g.regs[in->rd];
    tf->out_val = outv;
    tf->diff_mask = diff;
    tf->mem_addr = mem_addr;
    tf->branch_taken = branch_taken;
    tf->is_store = is_store;
    for (u32 ri = 0u; ri < 32u; ri++) tf->regs_snap[ri] = g.regs[ri];
    for (u32 mi = 0u; mi < 8u; mi++) tf->mem_snap[mi] = (mi < g.mem_count) ? g.mem_val[mi] : 0u;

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

static u32 fmt_addr_hex(char *buf, u32 addr) {
    u32 digs = addr > 0xFFFFu ? 8u : (addr > 0xFFFu ? 4u : (addr > 0xFFu ? 3u : 2u));
    return fmt_hex(buf, addr, digs);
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

static void emit_led(i32 cx, i32 cy, i32 r10, i32 lit, u32 color) {
    if (g.cmd_count >= ASM_MAX_CMDS) return;
    AsmDrawCmd *c = &g.cmds[g.cmd_count++];
    c->kind = ASM_CMD_LED_DISC; c->x = cx; c->y = cy; c->w = r10; c->h = lit;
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

static void add_active_reg(u8 *list, u32 *cnt, u32 cap, u8 r) {
    if (r == 0u || r >= 32u || *cnt >= cap) return;
    for (u32 i = 0u; i < *cnt; i++) {
        if (list[i] == r) return;
    }
    list[(*cnt)++] = r;
}

ASM_EXPORT u32 asm_env_build_frame(u32 width_px, u32 flags) {
    if (width_px < 280u) width_px = 280u;
    if (width_px > 1200u) width_px = 1200u;
    i32 W = (i32)width_px;

    (void)(flags & 1u); /* Front-panel LED bank always uses high-contrast instrument black */
    int show_lexer    = (flags & 2u) != 0u || g.error_count > 0u;
    int hide_bits     = (flags & 4u) != 0u;
    int target_is_mem = (flags & 8u) != 0u && g.mem_count > 0u;

    g.cmd_count = 0u;
    g.text_used = 0u;
    g.hit_count = 0u;

    /* MTMC-16 Neon Front-Panel Palette (0xRRGGBBAA) */
    u32 c_bg       = 0x070A10FFu;
    u32 c_surf2    = 0x101624FFu;
    u32 c_border   = 0x243044FFu;
    u32 c_text     = 0xE6EDF7FFu;
    u32 c_dim      = 0x8B98AEFFu;
    u32 c_accent   = 0x2E6CE6FFu;
    u32 c_ok       = 0x39FF14FFu; /* radioactive lime (neon-acid) */
    u32 c_ok_bg    = 0x0A2E14FFu; /* matched target row tint */
    u32 c_err      = 0xFF1E3CFFu; /* MTMC-16 neon crimson */
    u32 c_err_bg   = 0x3D0A14FFu;
    u32 c_warn     = 0xFFE600FFu; /* laser gold (neon-plasma) */
    u32 c_warn_bg  = 0x2B2105FFu;
    u32 c_cyan     = 0x00FFF5FFu; /* electric cyan (neon-cyber) */
    u32 c_orange   = 0xFF5500FFu; /* neon tangerine (neon-rainbow) */
    u32 c_sym      = 0xC084FCFFu;
    u32 c_reg      = 0x2DD4BFFFu;
    u32 c_led_off  = 0x380E18FFu; /* classic unlit dark-ruby LED lens */

    /* Full-bleed instrument black background (height updated at end) */
    emit_rect(ASM_CMD_RECT_FILL, 0, 0, W, 300, c_bg);

    i32 pad = 8;
    i32 y = 0;

    /* --- SECTION 1: SLIM STATUS BAR (26px) --- */
    i32 hdr_h = 26;
    emit_rect(ASM_CMD_RECT_FILL, 0, y, W, hdr_h, c_surf2);

    const char *uname = asm_unit_name(g.unit);
    i32 pill_w = 80;
    emit_rect(ASM_CMD_RECT_FILL, pad, y + 4, pill_w, 18, c_accent);
    emit_text(pad + pill_w / 2, y + hdr_h / 2, uname, 0xFFFFFFFFu, 10, TF_BOLD | TF_CENTER);

    const AsmTraceFrame *sel_tf = (g.selected_trace >= 0 && (u32)g.selected_trace < g.trace_count)
        ? &g.trace[g.selected_trace] : 0;
    const u32 *view_regs = sel_tf ? sel_tf->regs_snap : g.regs;
    u32 view_pc = sel_tf ? ((u32)sel_tf->pc + 1u) : g.pc;
    u32 view_mem0 = (sel_tf && g.mem_count > 0u) ? sel_tf->mem_snap[0] : (g.mem_count > 0u ? g.mem_val[0] : 0u);

    u32 umask = asm_unit_mask(g.unit);
    u32 outv = target_is_mem ? (view_mem0 & umask) : (view_regs[g.target_reg] & umask);
    u32 diff = (outv ^ g.good_val) & umask;
    u32 bits_off = popcnt32(diff);

    char st_buf[24];
    u32 st_n = 0u;
    u32 st_col = c_dim;
    if (g.error_count > 0u) {
        const char *s = "SYNTAX ERR";
        while (s[st_n]) { st_buf[st_n] = s[st_n]; st_n++; }
        st_col = c_err;
    } else if (hide_bits) {
        int is_live = (g.trace_count > 0u || g.has_live_state);
        const char *s = is_live ? "LIVE WASM" : "READY";
        while (s[st_n]) { st_buf[st_n] = s[st_n]; st_n++; }
        st_col = is_live ? c_ok : c_dim;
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
    sn += fmt_u32_dec(stat_buf + sn, g.has_live_state ? g.live_steps : g.trace_count);
    emit_text_n(W - pad, y + hdr_h / 2, stat_buf, sn, c_dim, 10, TF_RIGHT);

    y += hdr_h;
    emit_line(0, y, W, y, c_border);

    u32 hex_digs = g.unit <= 4u ? 1u : (g.unit <= 8u ? 2u : (g.unit <= 16u ? 4u : 8u));

    /* --- SECTION 2: MTMC-16 ACTIVE REGISTERS NEON LED FRONT PANEL --- */
    u32 used_mask = 0u;
    for (u32 i = 0u; i < g.insn_count; i++) {
        if (g.insns[i].rd  > 0u && g.insns[i].rd  < 32u) used_mask |= (1u << g.insns[i].rd);
        if (g.insns[i].rs1 > 0u && g.insns[i].rs1 < 32u) used_mask |= (1u << g.insns[i].rs1);
        if (g.insns[i].rs2 > 0u && g.insns[i].rs2 < 32u) used_mask |= (1u << g.insns[i].rs2);
    }

    u8 active_regs[8];
    u32 n_active = 0u;
    if (!hide_bits && !target_is_mem && g.target_reg > 0u && g.target_reg < 32u) {
        add_active_reg(active_regs, &n_active, 8u, g.target_reg);
    }
    for (u32 i = 0u; i < g.insn_count; i++) {
        add_active_reg(active_regs, &n_active, 8u, g.insns[i].rd);
        add_active_reg(active_regs, &n_active, 8u, g.insns[i].rs1);
        add_active_reg(active_regs, &n_active, 8u, g.insns[i].rs2);
    }
    for (u32 r = 1u; r < 32u; r++) {
        int seeded = ((g.init_reg_mask >> r) & 1u) != 0u;
        if (seeded || g.init_regs[r] != 0u || g.regs[r] != 0u) {
            if (r == 2u && ((used_mask >> 2u) & 1u) == 0u && g.regs[2] == g.init_regs[2]) {
                continue;
            }
            add_active_reg(active_regs, &n_active, 8u, (u8)r);
        }
    }
    if (n_active == 0u && g.mem_count == 0u) {
        add_active_reg(active_regs, &n_active, 8u, g.target_reg > 0u ? g.target_reg : 10u);
    }

    i32 lbl_w  = g.mem_count > 0u ? 56 : 50;
    i32 show_dec = (W >= 340) ? 1 : 0;
    i32 dec_w  = show_dec ? (g.unit > 16u ? 46 : 36) : 0;
    i32 hex_w  = (hex_digs <= 2u) ? 38 : (hex_digs <= 4u ? 52 : 76);
    i32 right_w = hex_w + dec_w + (show_dec ? 6 : 0);
    i32 track_x = pad + lbl_w;
    i32 track_w = W - pad * 2 - lbl_w - right_w - 6;
    if (track_w < 80) track_w = 80;

    u32 led_bits = g.unit;
    if (led_bits > 16u) {
        led_bits = (track_w >= 268) ? 32u : 16u;
    }
    u32 ngaps  = (led_bits > 4u) ? ((led_bits - 1u) / 4u) : 0u;
    i32 gap_px = (led_bits >= 32u) ? 4 : 6;
    i32 pitch  = (track_w - (i32)ngaps * gap_px) / (i32)led_bits;
    if (pitch > 22) pitch = 22;
    if (pitch < 7)  pitch = 7;
    i32 r10 = (pitch * 36) / 10;
    if (r10 > 54) r10 = 54;
    if (r10 < 24) r10 = 24;

    i32 hex_x = W - pad - (show_dec ? (dec_w + 6) : 0);
    i32 dec_x = W - pad;

    /* Column header row (REG | bits | HEX | DEC) */
    i32 by = y + 11;
    emit_text(pad, by, "REG", c_dim, 9, TF_BOLD);
    if (led_bits <= 8u) {
        for (u32 i = 0u; i < led_bits; i++) {
            u32 bpos = led_bits - 1u - i;
            u32 gcount = i / 4u;
            i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
            char wb[8];
            u32 wn = fmt_u32_dec(wb, 1u << bpos);
            emit_text_n(cx, by, wb, wn, c_dim, 8, TF_CENTER);
        }
    } else {
        /* Compact nibble MSB bit labels (15, 11, 7, 3...) */
        for (u32 i = 0u; i < led_bits; i += 4u) {
            u32 bpos = led_bits - 1u - i;
            u32 gcount = i / 4u;
            i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
            char wb[8];
            wb[0] = 'b';
            u32 wn = 1u + fmt_u32_dec(wb + 1, bpos);
            emit_text_n(cx, by, wb, wn, c_dim, 8, TF_CENTER);
        }
    }
    emit_text(hex_x, by, "HEX", c_dim, 9, TF_BOLD | TF_RIGHT);
    if (show_dec) emit_text(dec_x, by, "DEC", c_dim, 9, TF_BOLD | TF_RIGHT);
    by += 12;

    i32 led_row_h = 19;

    u32 c_unused_txt = 0x475569FFu;
    u32 c_unused_led = 0x1A2230FFu;

    /* Truth-table comparison block at top for register stages (RAM stages show GOOD paired inside RAM) */
    if (!hide_bits && !(target_is_mem && g.mem_count > 0u)) {
        u32 good_masked = g.good_val & umask;
        u32 bad_masked  = g.bad_val  & umask;

        /* GOOD target reference LED row */
        {
            i32 mid_y = by + led_row_h / 2;
            emit_text(pad, mid_y, "GOOD", c_cyan, 10, TF_BOLD);
            for (u32 i = 0u; i < led_bits; i++) {
                u32 bpos = led_bits - 1u - i;
                u32 gcount = i / 4u;
                i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
                u32 bit = (good_masked >> bpos) & 1u;
                emit_led(cx, mid_y, r10, (i32)bit, bit ? c_cyan : c_led_off);
            }
            char hbuf[16];
            u32 hn = fmt_hex(hbuf, good_masked, hex_digs);
            emit_text_n(hex_x, mid_y, hbuf, hn, c_cyan, 10, TF_RIGHT);
            if (show_dec) {
                char dbuf[16];
                u32 dn = fmt_u32_dec(dbuf, good_masked);
                emit_text_n(dec_x, mid_y, dbuf, dn, c_dim, 10, TF_RIGHT);
            }
            by += led_row_h;
        }

        /* BAD starting input LED row (always visible so bitwise ops compare directly against BAD) */
        {
            i32 mid_y = by + led_row_h / 2;
            emit_text(pad, mid_y, "BAD", c_err, 10, TF_BOLD);
            for (u32 i = 0u; i < led_bits; i++) {
                u32 bpos = led_bits - 1u - i;
                u32 gcount = i / 4u;
                i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
                u32 bit  = (bad_masked  >> bpos) & 1u;
                u32 gbit = (good_masked >> bpos) & 1u;
                u32 lcol = c_led_off;
                i32 led_mode = (i32)bit;
                if (bit) {
                    lcol = (bit == gbit) ? c_ok : c_err;
                }
                emit_led(cx, mid_y, r10, led_mode, lcol);
            }
            char hbuf[16];
            u32 hn = fmt_hex(hbuf, bad_masked, hex_digs);
            emit_text_n(hex_x, mid_y, hbuf, hn, c_text, 10, TF_RIGHT);
            if (show_dec) {
                char dbuf[16];
                u32 dn = fmt_u32_dec(dbuf, bad_masked);
                emit_text_n(dec_x, mid_y, dbuf, dn, c_dim, 10, TF_RIGHT);
            }
            by += led_row_h;
        }
    }

    /* Active-step interaction tracking (two-row neon bloom + '->' nudge on selected trace step) */
    u32 active_reg_mask = 0u;
    int has_active_mem = 0;
    u32 active_mem_addr = 0u;
    u32 c_bloom_bg   = 0x082633FFu;
    u32 c_bloom_line = 0x00FFF5AAu;
    u32 c_bloom_bar  = c_cyan;
    if (sel_tf && sel_tf->pc < g.insn_count) {
        const AsmInstr *sins = &g.insns[sel_tf->pc];
        u8 sop = sins->op;
        if (sop == ASM_OP_LW || sop == ASM_OP_LBU || sop == ASM_OP_LB) {
            if (sins->rd > 0u && sins->rd < 32u) active_reg_mask |= (1u << sins->rd);
            has_active_mem = 1;
            active_mem_addr = sel_tf->mem_addr & ~3u;
        } else if (sop == ASM_OP_SW || sop == ASM_OP_SB) {
            if (sins->rs2 > 0u && sins->rs2 < 32u) active_reg_mask |= (1u << sins->rs2);
            has_active_mem = 1;
            active_mem_addr = sel_tf->mem_addr & ~3u;
        } else if (sop == ASM_OP_BEQ || sop == ASM_OP_BNE || sop == ASM_OP_BLT || sop == ASM_OP_BGE) {
            if (sins->rs1 > 0u && sins->rs1 < 32u) active_reg_mask |= (1u << sins->rs1);
            if (sins->rs2 > 0u && sins->rs2 < 32u) active_reg_mask |= (1u << sins->rs2);
        } else {
            if (sins->rd > 0u && sins->rd < 32u) active_reg_mask |= (1u << sins->rd);
            if (sop == ASM_OP_ADD || sop == ASM_OP_SUB || sop == ASM_OP_AND ||
                sop == ASM_OP_OR  || sop == ASM_OP_XOR) {
                if (sins->rs1 > 0u && sins->rs1 < 32u) active_reg_mask |= (1u << sins->rs1);
                if (sins->rs2 > 0u && sins->rs2 < 32u) active_reg_mask |= (1u << sins->rs2);
            }
        }
        if (op_has_imm_operand(sop)) {
            c_bloom_bg   = c_warn_bg;
            c_bloom_line = 0xFFE600AAu;
            c_bloom_bar  = c_warn;
        }
    }

    /* Live Immediate / Mask LED rows (stacked directly under GOOD & BAD for vertical bitwise math) */
    {
        u32 imm_idxs[4];
        u32 imm_n = 0u;
        if (sel_tf) {
            if (sel_tf->pc < g.insn_count && op_has_imm_operand(g.insns[sel_tf->pc].op)) {
                imm_idxs[imm_n++] = (u32)sel_tf->pc;
            }
        } else {
            for (u32 ii = 0u; ii < g.insn_count && imm_n < 4u; ii++) {
                if (op_has_imm_operand(g.insns[ii].op)) {
                    imm_idxs[imm_n++] = ii;
                }
            }
        }
        for (u32 k = 0u; k < imm_n; k++) {
            const AsmInstr *iins = &g.insns[imm_idxs[k]];
            u32 ival = ((u32)iins->imm) & umask;
            i32 mid_y = by + led_row_h / 2;
            emit_rect(ASM_CMD_RECT_FILL, 0, by, W, led_row_h, c_warn_bg);
            emit_rect(ASM_CMD_RECT_FILL, 0, by, 3, led_row_h, c_warn);
            if (sel_tf) {
                emit_line(0, by, W, by, c_bloom_line);
                emit_line(0, by + led_row_h - 1, W, by + led_row_h - 1, c_bloom_line);
                emit_text(pad, mid_y, "->", c_warn, 9, TF_BOLD);
                emit_text(pad + 14, mid_y, op_imm_row_label(iins->op), c_warn, 9, TF_BOLD);
            } else {
                emit_text(pad, mid_y, op_imm_row_label(iins->op), c_warn, 10, TF_BOLD);
            }
            for (u32 i = 0u; i < led_bits; i++) {
                u32 bpos = led_bits - 1u - i;
                u32 gcount = i / 4u;
                i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
                u32 bit = (ival >> bpos) & 1u;
                emit_led(cx, mid_y, r10, (i32)bit, bit ? c_warn : c_led_off);
            }
            char hbuf[16];
            u32 hn = fmt_hex(hbuf, ival, hex_digs);
            emit_text_n(hex_x, mid_y, hbuf, hn, c_warn, 10, TF_RIGHT | TF_BOLD);
            if (show_dec) {
                char dbuf[16];
                u32 dn = fmt_u32_dec(dbuf, ival);
                emit_text_n(dec_x, mid_y, dbuf, dn, c_warn, 10, TF_RIGHT);
            }
            by += led_row_h;
        }
    }

    /* Separator between GOOD/BAD/MASK truth table and live CPU register outputs */
    if (!hide_bits) {
        by += 3;
        emit_line(pad, by, W - pad, by, c_border);
        by += 5;
    }

    /* Emit each register row (greyed out when not actively referenced by the program) */
    for (u32 ri = 0u; ri < n_active; ri++) {
        u8 reg_id = active_regs[ri];
        int is_tgt = (!hide_bits && !target_is_mem && reg_id == g.target_reg);
        int is_used = ((used_mask >> reg_id) & 1u) != 0u || ((g.init_reg_mask >> reg_id) & 1u) != 0u || is_tgt;
        u32 rval = is_tgt ? outv : view_regs[reg_id];
        i32 mid_y = by + led_row_h / 2;

        int is_act_reg = ((active_reg_mask >> reg_id) & 1u) != 0u;
        if (is_tgt) {
            u32 row_bg  = (diff == 0u) ? c_ok_bg : c_err_bg;
            u32 bar_col = (diff == 0u) ? c_ok : c_err;
            emit_rect(ASM_CMD_RECT_FILL, 0, by, W, led_row_h, row_bg);
            emit_rect(ASM_CMD_RECT_FILL, 0, by, 3, led_row_h, bar_col);
        } else if (is_act_reg) {
            emit_rect(ASM_CMD_RECT_FILL, 0, by, W, led_row_h, c_bloom_bg);
            emit_rect(ASM_CMD_RECT_FILL, 0, by, 3, led_row_h, c_bloom_bar);
        }
        if (is_act_reg) {
            emit_line(0, by, W, by, c_bloom_line);
            emit_line(0, by + led_row_h - 1, W, by + led_row_h - 1, c_bloom_line);
        }

        const char *rname = k_abi_regs[reg_id & 31u];
        u32 name_col = is_act_reg ? c_bloom_bar : (!is_used ? c_unused_txt : (is_tgt ? ((diff == 0u) ? c_ok : c_warn) : c_text));
        if (is_act_reg) {
            emit_text(pad, mid_y, "->", name_col, 9, TF_BOLD);
            emit_text(pad + 14, mid_y, rname, name_col, 10, TF_BOLD);
        } else if (is_tgt) {
            char tlbl[12];
            u32 tn = 0u;
            tlbl[tn++] = '>';
            for (u32 k = 0u; rname[k] && tn < 11u; k++) tlbl[tn++] = rname[k];
            emit_text_n(pad, mid_y, tlbl, tn, name_col, 10, TF_BOLD);
        } else {
            emit_text(pad, mid_y, rname, name_col, 10, is_used ? TF_BOLD : 0u);
        }

        for (u32 i = 0u; i < led_bits; i++) {
            u32 bpos = led_bits - 1u - i;
            u32 gcount = i / 4u;
            i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
            u32 bit = (rval >> bpos) & 1u;
            if (!is_used) {
                emit_led(cx, mid_y, r10, 0, bit ? c_unused_txt : c_unused_led);
            } else {
                u32 lcol = c_led_off;
                i32 led_mode = (i32)bit;
                if (bit) {
                    if (is_tgt) {
                        u32 gbit = (g.good_val >> bpos) & 1u;
                        lcol = (bit == gbit) ? c_ok : c_err;
                    } else {
                        lcol = bit_pos_rainbow_rgba(bpos);
                    }
                }
                emit_led(cx, mid_y, r10, led_mode, lcol);
            }
        }

        u32 val_col = !is_used ? c_unused_txt : (is_tgt ? c_text : c_dim);
        char hbuf[16];
        u32 hn = fmt_hex(hbuf, rval & umask, hex_digs);
        emit_text_n(hex_x, mid_y, hbuf, hn, val_col, 10, TF_RIGHT);
        if (show_dec) {
            char dbuf[16];
            u32 dn = fmt_u32_dec(dbuf, rval & umask);
            emit_text_n(dec_x, mid_y, dbuf, dn, val_col, 10, TF_RIGHT);
        }
        by += led_row_h;
    }

    /* PC (Instruction Pointer) LED row */
    {
        i32 mid_y = by + led_row_h / 2;
        u32 pc_bytes = view_pc * 4u;
        emit_text(pad, mid_y, "PC", c_orange, 10, TF_BOLD);
        for (u32 i = 0u; i < led_bits; i++) {
            u32 bpos = led_bits - 1u - i;
            u32 gcount = i / 4u;
            i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
            u32 bit = (pc_bytes >> bpos) & 1u;
            emit_led(cx, mid_y, r10, (i32)bit, bit ? c_orange : c_led_off);
        }
        char hbuf[16];
        u32 hn = fmt_hex(hbuf, pc_bytes, hex_digs);
        emit_text_n(hex_x, mid_y, hbuf, hn, c_dim, 10, TF_RIGHT);
        if (show_dec) {
            char dbuf[16];
            u32 dn = fmt_u32_dec(dbuf, pc_bytes);
            emit_text_n(dec_x, mid_y, dbuf, dn, c_dim, 10, TF_RIGHT);
        }
        by += led_row_h;
    }

    /* --- SECTION 2b: LIVE RAM MEMORY REGION (when seeded or accessed by lw/sw/lbu/lb/sb) --- */
    if (g.mem_count > 0u) {
        by += 3;
        emit_line(pad, by, W - pad, by, c_border);
        by += 11;
        emit_text(pad, by, "RAM", c_dim, 9, TF_BOLD);
        emit_text(hex_x, by, "HEX", c_dim, 9, TF_BOLD | TF_RIGHT);
        if (show_dec) emit_text(dec_x, by, "DEC", c_dim, 9, TF_BOLD | TF_RIGHT);
        by += 10;

        u32 max_mem = (!hide_bits && target_is_mem) ? 4u : 8u;
        u32 show_mem = g.mem_count < max_mem ? g.mem_count : max_mem;
        for (u32 mi = 0u; mi < show_mem; mi++) {
            u32 maddr = g.mem_addr[mi];
            u32 mval  = (sel_tf && mi < 8u) ? sel_tf->mem_snap[mi] : g.mem_val[mi];
            u8  mflg  = g.mem_flags[mi];
            int is_written = (mflg & 4u) != 0u;
            int is_read    = (mflg & 2u) != 0u;
            int has_good   = (!hide_bits && target_is_mem && (g.mem_has_good[mi] || mi == 0u));
            u32 row_good   = g.mem_has_good[mi] ? (g.mem_good[mi] & umask) : (g.good_val & umask);
            u32 row_diff   = has_good ? ((mval ^ row_good) & umask) : 0u;

            if (has_good) {
                i32 gmid_y = by + led_row_h / 2;
                emit_text(pad, gmid_y, "GOOD", c_cyan, 9, TF_BOLD);
                for (u32 i = 0u; i < led_bits; i++) {
                    u32 bpos = led_bits - 1u - i;
                    u32 gcount = i / 4u;
                    i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
                    u32 gbit = (row_good >> bpos) & 1u;
                    emit_led(cx, gmid_y, r10, (i32)gbit, gbit ? c_cyan : c_led_off);
                }
                char ghbuf[16];
                u32 ghn = fmt_hex(ghbuf, row_good, hex_digs);
                emit_text_n(hex_x, gmid_y, ghbuf, ghn, c_cyan, 10, TF_RIGHT);
                if (show_dec) {
                    char gdbuf[16];
                    u32 gdn = fmt_u32_dec(gdbuf, row_good);
                    emit_text_n(dec_x, gmid_y, gdbuf, gdn, c_dim, 10, TF_RIGHT);
                }
                by += led_row_h;
            }

            i32 mid_y = by + led_row_h / 2;
            int is_act_mem = (has_active_mem && maddr == active_mem_addr);
            if (has_good) {
                u32 row_bg  = (row_diff == 0u) ? c_ok_bg : c_err_bg;
                u32 bar_col = is_act_mem ? c_bloom_bar : ((row_diff == 0u) ? c_ok : c_err);
                emit_rect(ASM_CMD_RECT_FILL, 0, by, W, led_row_h, row_bg);
                emit_rect(ASM_CMD_RECT_FILL, 0, by, 3, led_row_h, bar_col);
            } else if (is_act_mem) {
                emit_rect(ASM_CMD_RECT_FILL, 0, by, W, led_row_h, c_bloom_bg);
                emit_rect(ASM_CMD_RECT_FILL, 0, by, 3, led_row_h, c_bloom_bar);
            }
            if (is_act_mem) {
                emit_line(0, by, W, by, c_bloom_line);
                emit_line(0, by + led_row_h - 1, W, by + led_row_h - 1, c_bloom_line);
            }

            char abuf[16];
            u32 an = fmt_addr_hex(abuf, maddr);
            u32 acol = is_act_mem ? c_bloom_bar : (has_good ? ((row_diff == 0u) ? c_ok : c_warn) : (is_written ? c_ok : (is_read ? c_cyan : c_text)));
            if (is_act_mem) emit_text(pad, mid_y, "->", c_bloom_bar, 9, TF_BOLD);
            emit_text_n(is_act_mem ? (pad + 14) : pad, mid_y, abuf, an, acol, 9, TF_BOLD);

            for (u32 i = 0u; i < led_bits; i++) {
                u32 bpos = led_bits - 1u - i;
                u32 gcount = i / 4u;
                i32 cx = track_x + (i32)i * pitch + (i32)gcount * gap_px + pitch / 2;
                u32 bit = (mval >> bpos) & 1u;
                u32 lcol = c_led_off;
                i32 led_mode = (i32)bit;
                if (bit) {
                    if (has_good) {
                        u32 gbit = (row_good >> bpos) & 1u;
                        lcol = (bit == gbit) ? c_ok : c_err;
                    } else {
                        lcol = is_written ? c_ok : bit_pos_rainbow_rgba(bpos);
                    }
                }
                emit_led(cx, mid_y, r10, led_mode, lcol);
            }

            u32 vcol = has_good ? c_text : (is_written ? c_ok : (is_read ? c_text : c_dim));
            char hbuf[16];
            u32 hn = fmt_hex(hbuf, mval & umask, hex_digs);
            emit_text_n(hex_x, mid_y, hbuf, hn, vcol, 10, is_written ? (TF_RIGHT | TF_BOLD) : TF_RIGHT);
            if (show_dec) {
                char dbuf[16];
                u32 dn = fmt_u32_dec(dbuf, mval & umask);
                emit_text_n(dec_x, mid_y, dbuf, dn, vcol, 10, TF_RIGHT);
            }
            by += led_row_h;
        }
    }

    y = by + 4;

    /* --- SECTION 3: LEXED CODE VIEW (Standalone workbench or on syntax error) --- */
    if (show_lexer) {
        emit_line(pad, y, W - pad, y, c_border);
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
                if (tk->kind == ASM_TOK_MNEM)         { col = c_cyan;   flg = TF_BOLD; }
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
    }

    /* --- SECTION 4: COMPACT CLICKABLE TRACE (TAP ROW TO SCRUB) --- */
    emit_line(pad, y, W - pad, y, c_border);
    u32 show_tr = g.trace_count < 6u ? g.trace_count : 6u;
    emit_text(pad, y + 11, "TRACE (TAP TO SCRUB)", c_dim, 9, TF_BOLD);
    i32 ty = y + 20;

    if (show_tr == 0u) {
        if (g.has_live_state) {
            emit_text(pad, ty + 10, "Live drone CPU registers synced to current PC.", c_dim, 10, 0u);
        } else {
            emit_text(pad, ty + 10, "Edit an op or value to run instantly in WASM.", c_dim, 10, 0u);
        }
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
                if (tf->pc < g.insn_count && op_has_imm_operand(g.insns[tf->pc].op)) {
                    row[rn++] = ','; row[rn++] = ' ';
                    rn += fmt_hex(row + rn, ((u32)g.insns[tf->pc].imm) & umask, hex_digs);
                }
                row[rn++] = ':'; row[rn++] = ' ';
                rn += fmt_hex(row + rn, tf->before_val & umask, hex_digs);
                row[rn++] = ' '; row[rn++] = '-'; row[rn++] = '>'; row[rn++] = ' ';
                rn += fmt_hex(row + rn, tf->after_val & umask, hex_digs);
            } else if (tf->is_store) {
                const char *st = "MEM[";
                for (u32 m = 0u; st[m]; m++) row[rn++] = st[m];
                rn += fmt_addr_hex(row + rn, tf->mem_addr);
                row[rn++] = ']';
                row[rn++] = ' '; row[rn++] = '='; row[rn++] = ' ';
                rn += fmt_hex(row + rn, tf->after_val & umask, hex_digs);
            } else if (tf->branch_taken) {
                const char *br = "BRANCH";
                for (u32 m = 0u; br[m]; m++) row[rn++] = br[m];
            }
            emit_text_n(pad, ty + row_h / 2, row, rn, is_sel ? c_text : c_dim, 11, is_sel ? TF_BOLD : 0u);

            if (!hide_bits) {
                u32 st_out = target_is_mem ? (tf->mem_snap[0] & umask) : (tf->out_val & umask);
                u32 st_diff = (st_out ^ g.good_val) & umask;
                u32 bo = popcnt32(st_diff);
                if (bo == 0u) {
                    emit_text(W - pad, ty + row_h / 2, "MATCH", c_ok, 10, TF_BOLD | TF_RIGHT);
                } else {
                    char eb[32];
                    u32 en = fmt_u32_dec(eb, bo);
                    const char *es = " off";
                    for (u32 m = 0u; es[m]; m++) eb[en++] = es[m];
                    if (bo <= 3u && W >= 320) {
                        eb[en++] = ' '; eb[en++] = '(';
                        u32 added = 0u;
                        for (i32 b = (i32)g.unit - 1; b >= 0; b--) {
                            if ((st_diff >> (u32)b) & 1u) {
                                if (added > 0u) eb[en++] = ',';
                                if (g.unit <= 8u) {
                                    en += fmt_u32_dec(eb + en, 1u << (u32)b);
                                } else {
                                    eb[en++] = 'b';
                                    en += fmt_u32_dec(eb + en, (u32)b);
                                }
                                added++;
                            }
                        }
                        eb[en++] = ')';
                    }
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
