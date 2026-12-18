/* BURNOUT: RISC-V Bit Puzzle — Standalone C99/WASM Core.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#include "bit_puzzle.h"

#define BP_TRACE_CAP 24u
#define BP_UNDO_CAP  64u

typedef struct {
    u32 dim;
    u32 shuffles;
    u32 par;
    u32 init_reg[4];
    u32 target0;
} BpStageDef;

static const BpStageDef BP_STAGE_DEFS[BP_STAGES] = {
    /* 0: 3x3 — Mask low nibble: 0x55 & 0x0F = 0x05 */
    { 3u,  4u, 1u, { 0x55u, 0x0Fu, 0x33u, 0xAAu }, 0x05u },
    /* 1: 3x3 — Mask + Shift left: (0x55 & 0x0F) << 1 = 0x0A */
    { 3u,  6u, 2u, { 0x55u, 0x0Fu, 0x33u, 0xAAu }, 0x0Au },
    /* 2: 4x4 — Bit Flip / XOR: 0x0F ^ 0x05 = 0x0A */
    { 4u,  6u, 2u, { 0x0Fu, 0x05u, 0x33u, 0xAAu }, 0x0Au },
    /* 3: 4x4 — Shift right: 0xA0 >> 2 = 0x28 */
    { 4u,  8u, 2u, { 0xA0u, 0x0Fu, 0x14u, 0x55u }, 0x28u },
    /* 4: 4x4 — Register Add: 0x12 + 0x24 = 0x36 */
    { 4u,  8u, 2u, { 0x12u, 0x24u, 0x0Fu, 0xAAu }, 0x36u },
    /* 5: 5x5 — Register XOR: 0x5A ^ 0x3C = 0x66 */
    { 5u, 10u, 2u, { 0x5Au, 0x3Cu, 0x0Fu, 0xAAu }, 0x66u },
    /* 6: 5x5 — Isolate + Shift: (0xC3 & 0x0F) << 2 = 0x0C */
    { 5u, 10u, 3u, { 0xC3u, 0x0Fu, 0x30u, 0xAAu }, 0x0Cu },
    /* 7: 6x6 — SIMD 4x2-bit saturating lane add: vadd.u2(0x55, 0x6A) = 0xBF */
    { 6u, 12u, 2u, { 0x55u, 0x6Au, 0x0Fu, 0xAAu }, 0xBFu }
};

typedef struct {
    u32 op;
    u32 rd;
    u32 imm;
    u32 before;
    u32 after;
} BpTrace;

typedef struct {
    u32 kind; /* 1 = op, 2 = move */
    u32 reg[4];
    u32 board[BP_MAX_N];
    u32 blank;
    u32 ops;
    u32 moves;
    u32 tn;
} BpSnap;

static struct {
    u32 board[BP_MAX_N];
    u32 dim;
    u32 n;
    u32 blank;
    u32 reg[4];
    u32 target[4];
    u32 stage;
    u32 seed;
    u32 score;
    u32 ops;
    u32 moves;
    u32 done;
    u32 completed_mask;
    u32 rng;
    u32 tn;
    BpTrace trace[BP_TRACE_CAP];
    u32 undo_len;
    BpSnap undo[BP_UNDO_CAP];
} g;

static u32 bp_rnd(void) {
    u32 x = g.rng ? g.rng : 0x9e3779b9u;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    g.rng = x;
    return x;
}

static u32 bp_is_board_solved(void) {
    for (u32 i = 0u; i < g.n; i++) {
        u32 want = (i + 1u == g.n) ? 0u : (i + 1u);
        if (g.board[i] != want) return 0u;
    }
    return 1u;
}

static void bp_push_undo(u32 kind) {
    u32 slot = g.undo_len;
    if (slot >= BP_UNDO_CAP) {
        for (u32 i = 1u; i < BP_UNDO_CAP; i++) g.undo[i - 1u] = g.undo[i];
        slot = BP_UNDO_CAP - 1u;
    } else {
        g.undo_len++;
    }
    BpSnap *s = &g.undo[slot];
    s->kind = kind;
    for (u32 i = 0u; i < 4u; i++) s->reg[i] = g.reg[i];
    for (u32 i = 0u; i < g.n; i++) s->board[i] = g.board[i];
    s->blank = g.blank;
    s->ops = g.ops;
    s->moves = g.moves;
    s->tn = g.tn;
}

static void bp_check_win(void) {
    if (g.done) return;
    if (g.reg[0] == g.target[0] && bp_is_board_solved()) {
        if (((g.completed_mask >> g.stage) & 1u) == 0u) {
            const BpStageDef *def = &BP_STAGE_DEFS[g.stage];
            u32 bonus = 100u + g.stage * 25u;
            if (g.ops <= def->par) bonus += 50u;
            if (g.moves <= g.n) bonus += 25u;
            g.score += bonus;
            g.completed_mask |= (1u << g.stage);
        }
        g.done = 1u;
    }
}

void bp_init(u32 stage, u32 seed) {
    g.stage = stage % BP_STAGES;
    const BpStageDef *def = &BP_STAGE_DEFS[g.stage];
    g.dim = def->dim;
    g.n = def->dim * def->dim;
    g.seed = seed ? seed : (0xB17B17u + g.stage * 131u);
    g.rng = g.seed;
    g.ops = 0u;
    g.moves = 0u;
    g.done = 0u;
    g.tn = 0u;
    g.undo_len = 0u;

    for (u32 i = 0u; i < BP_MAX_N; i++) g.board[i] = 0u;
    for (u32 i = 0u; i < g.n; i++) g.board[i] = (i + 1u == g.n) ? 0u : (i + 1u);
    g.blank = g.n - 1u;

    /* Legal non-backtracking random slides guarantee every board is solvable and non-trivial. */
    u32 prev = 99u;
    for (u32 k = 0u; k < def->shuffles; k++) {
        u32 opts[4];
        u32 cnt = 0u;
        u32 p = g.blank;
        u32 r = p / g.dim;
        u32 c = p % g.dim;
        if (r > 0u && p - g.dim != prev) opts[cnt++] = p - g.dim;
        if (r + 1u < g.dim && p + g.dim != prev) opts[cnt++] = p + g.dim;
        if (c > 0u && p - 1u != prev) opts[cnt++] = p - 1u;
        if (c + 1u < g.dim && p + 1u != prev) opts[cnt++] = p + 1u;
        if (cnt > 0u) {
            u32 q = opts[bp_rnd() % cnt];
            g.board[p] = g.board[q];
            g.board[q] = 0u;
            prev = p;
            g.blank = q;
        }
    }
    /* Ensure never accidentally shuffled back into solved state */
    if (bp_is_board_solved() && g.blank > 0u) {
        u32 q = g.blank - 1u;
        g.board[g.blank] = g.board[q];
        g.board[q] = 0u;
        g.blank = q;
    }

    for (u32 i = 0u; i < 4u; i++) {
        g.reg[i] = def->init_reg[i];
        g.target[i] = def->init_reg[i];
    }
    g.target[0] = def->target0;
}

u32 bp_can_move(u32 cell) {
    if (cell >= g.n || cell == g.blank || g.done) return 0u;
    u32 cr = cell / g.dim, cc = cell % g.dim;
    u32 br = g.blank / g.dim, bc = g.blank % g.dim;
    return (cr == br || cc == bc) ? 1u : 0u;
}

u32 bp_move(u32 cell) {
    if (!bp_can_move(cell)) return 0u;
    bp_push_undo(2u);
    u32 cr = cell / g.dim, cc = cell % g.dim;
    u32 br = g.blank / g.dim, bc = g.blank % g.dim;

    if (cr == br) {
        if (cc < bc) {
            for (u32 c = bc; c > cc; c--) g.board[br * g.dim + c] = g.board[br * g.dim + c - 1u];
        } else {
            for (u32 c = bc; c < cc; c++) g.board[br * g.dim + c] = g.board[br * g.dim + c + 1u];
        }
    } else {
        if (cr < br) {
            for (u32 r = br; r > cr; r--) g.board[r * g.dim + bc] = g.board[(r - 1u) * g.dim + bc];
        } else {
            for (u32 r = br; r < cr; r++) g.board[r * g.dim + bc] = g.board[(r + 1u) * g.dim + bc];
        }
    }
    g.board[cell] = 0u;
    g.blank = cell;
    g.moves++;
    bp_check_win();
    return 1u;
}

/* dir: 0 = slide tile UP into blank (blank moves down), 1 = RIGHT, 2 = DOWN, 3 = LEFT */
u32 bp_move_dir(u32 dir) {
    if (g.done || g.dim == 0u) return 0u;
    u32 br = g.blank / g.dim, bc = g.blank % g.dim;
    u32 tr = br, tc = bc;
    if (dir == 0u) { if (br + 1u >= g.dim) return 0u; tr = br + 1u; }
    else if (dir == 1u) { if (bc == 0u) return 0u; tc = bc - 1u; }
    else if (dir == 2u) { if (br == 0u) return 0u; tr = br - 1u; }
    else if (dir == 3u) { if (bc + 1u >= g.dim) return 0u; tc = bc + 1u; }
    else return 0u;
    return bp_move(tr * g.dim + tc);
}

u32 bp_op(u32 op, u32 rd, u32 rs1, u32 rs2, u32 imm) {
    if (rd >= 4u || rs1 >= 4u || rs2 >= 4u || g.done) return 0u;
    u32 a = g.reg[rs1];
    u32 b = g.reg[rs2];
    u32 v = a;
    u32 old_rd = g.reg[rd];

    if (op == BP_OP_SWAP) {
        if (rd == rs2) return 0u;
        bp_push_undo(1u);
        BpTrace *tr = &g.trace[g.tn % BP_TRACE_CAP];
        tr->op = op;
        tr->rd = rd;
        tr->imm = rs2;
        tr->before = old_rd;
        tr->after = b;
        g.tn++;
        g.reg[rd] = b;
        g.reg[rs2] = old_rd;
        g.ops++;
        bp_check_win();
        return 1u;
    }

    switch (op) {
    case BP_OP_XORI: v = a ^ (imm & 0xFFu); break;
    case BP_OP_SLLI: v = a << (imm & 7u); break;
    case BP_OP_ANDI: v = a & (imm & 0xFFu); break;
    case BP_OP_ADD:  v = a + b; break;
    case BP_OP_XOR:  v = a ^ b; break;
    case BP_OP_SIMD: {
        v = 0u;
        for (u32 lane = 0u; lane < 4u; lane++) {
            u32 x = (a >> (lane * 2u)) & 3u;
            u32 y = (b >> (lane * 2u)) & 3u;
            u32 z = x + y;
            if (z > 3u) z = 3u;
            v |= z << (lane * 2u);
        }
        break;
    }
    case BP_OP_SRLI: v = (a & 0xFFu) >> (imm & 7u); break;
    case BP_OP_ORI:  v = a | (imm & 0xFFu); break;
    default: return 0u;
    }

    v &= 0xFFu;
    bp_push_undo(1u);
    BpTrace *tr = &g.trace[g.tn % BP_TRACE_CAP];
    tr->op = op;
    tr->rd = rd;
    tr->imm = (op == BP_OP_ADD || op == BP_OP_XOR || op == BP_OP_SIMD) ? rs2 : (imm & 0xFFu);
    tr->before = old_rd;
    tr->after = v;
    g.tn++;
    g.reg[rd] = v;
    g.ops++;
    bp_check_win();
    return 1u;
}

u32 bp_undo(void) {
    if (g.undo_len == 0u || g.done) return 0u;
    g.undo_len--;
    const BpSnap *s = &g.undo[g.undo_len];
    for (u32 i = 0u; i < 4u; i++) g.reg[i] = s->reg[i];
    for (u32 i = 0u; i < g.n; i++) g.board[i] = s->board[i];
    g.blank = s->blank;
    g.ops = s->ops;
    g.moves = s->moves;
    g.tn = s->tn;
    return 1u;
}

u32 bp_reset(void) {
    bp_init(g.stage, g.seed);
    return 1u;
}

u32 bp_grid_dim(void)   { return g.dim; }
u32 bp_grid_count(void) { return g.n; }
u32 bp_cell(u32 i)      { return i < g.n ? g.board[i] : 0u; }
u32 bp_blank(void)      { return g.blank; }
u32 bp_home_count(void) {
    u32 cnt = 0u;
    for (u32 i = 0u; i + 1u < g.n; i++) {
        if (g.board[i] == i + 1u) cnt++;
    }
    return cnt;
}
u32 bp_board_solved(void) { return bp_is_board_solved(); }
u32 bp_reg_solved(void)   { return g.reg[0] == g.target[0] ? 1u : 0u; }

u32 bp_reg(u32 i)         { return i < 4u ? g.reg[i] : 0u; }
u32 bp_target(u32 i)      { return i < 4u ? g.target[i] : 0u; }
u32 bp_stage(void)        { return g.stage; }
u32 bp_stage_count(void)  { return BP_STAGES; }
u32 bp_par(void)          { return BP_STAGE_DEFS[g.stage].par; }
u32 bp_score(void)        { return g.score; }
u32 bp_ops_used(void)     { return g.ops; }
u32 bp_moves_used(void)   { return g.moves; }
u32 bp_undo_count(void)   { return g.undo_len; }
u32 bp_done(void)         { return g.done; }
u32 bp_completed_mask(void) { return g.completed_mask; }

u32 bp_trace_count(void)  { return g.tn < BP_TRACE_CAP ? g.tn : BP_TRACE_CAP; }
static const BpTrace *bp_trace_at(u32 i) {
    u32 cnt = bp_trace_count();
    if (i >= cnt) return (const BpTrace *)0;
    return &g.trace[(g.tn - cnt + i) % BP_TRACE_CAP];
}
u32 bp_trace_op(u32 i)     { const BpTrace *t = bp_trace_at(i); return t ? t->op : 0u; }
u32 bp_trace_rd(u32 i)     { const BpTrace *t = bp_trace_at(i); return t ? t->rd : 0u; }
u32 bp_trace_imm(u32 i)    { const BpTrace *t = bp_trace_at(i); return t ? t->imm : 0u; }
u32 bp_trace_before(u32 i) { const BpTrace *t = bp_trace_at(i); return t ? t->before : 0u; }
u32 bp_trace_after(u32 i)  { const BpTrace *t = bp_trace_at(i); return t ? t->after : 0u; }
