/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Grid 8x8 + exhaustive BFS encoder solver. See mini_grid.h. */
#include "mini_grid.h"

typedef struct { u32 bits, ops; } GridLvl;
/* Grok's proven-reachable ladder (Issue #28 comment):
 * 0: xori 1 + slli (4-bit)
 * 1: ori 1 + slli (5-bit)
 * 2: xori 1 + slli + not (6-bit)
 * 3: not + slli (6-bit, discover not;slli;not)
 * 4: xori 1 + slli + not (8-bit)
 * 5: not + slli (8-bit)
 * 6: not + srli (8-bit, bits enter at bit 7) */
static const GridLvl k_lvls[MG_LEVELS] = {
    { 4u, MGOP_XORI | MGOP_SLLI | MGOP_CLR },
    { 5u, MGOP_ORI  | MGOP_SLLI | MGOP_CLR },
    { 6u, MGOP_XORI | MGOP_SLLI | MGOP_NOT | MGOP_CLR },
    { 6u, MGOP_NOT  | MGOP_SLLI | MGOP_CLR },
    { 8u, MGOP_XORI | MGOP_SLLI | MGOP_NOT | MGOP_CLR },
    { 8u, MGOP_NOT  | MGOP_SLLI | MGOP_CLR },
    { 8u, MGOP_NOT  | MGOP_SRLI | MGOP_CLR },
};

static const u32 k_all_ops[] = {
    MGOP_SLLI, MGOP_SRLI, MGOP_XORI, MGOP_ORI, MGOP_ANDI, MGOP_NOT, MGOP_ADDI
};
#define N_ALL_OPS ((u32)(sizeof k_all_ops / sizeof k_all_ops[0]))

u32 mg_level_bits(u32 level) { return k_lvls[level < MG_LEVELS ? level : MG_LEVELS - 1u].bits; }
u32 mg_level_ops(u32 level)  { return k_lvls[level < MG_LEVELS ? level : MG_LEVELS - 1u].ops; }

u32 mg_apply_op(u32 v, u32 op_bit, u32 wmask) {
    v &= wmask;
    switch (op_bit) {
    case MGOP_SLLI: return (v << 1u) & wmask;
    case MGOP_SRLI: return (v >> 1u) & wmask;
    case MGOP_XORI: return (v ^ 1u) & wmask;
    case MGOP_ORI:  return (v | 1u) & wmask;
    case MGOP_ANDI: return (v & ~1u) & wmask;
    case MGOP_NOT:  return (~v) & wmask;
    case MGOP_ADDI: return (v + 1u) & wmask;
    case MGOP_CLR:  return 0u;
    default:        return v;
    }
}

void mg_bfs(u32 bits, u32 allowed_ops, u8 dist_out[256]) {
    if (bits < 1u) bits = 1u;
    if (bits > 8u) bits = 8u;
    const u32 nstates = 1u << bits;
    const u32 wmask = nstates - 1u;
    for (u32 i = 0; i < 256u; ++i) dist_out[i] = 255u;

    u8 q[256];
    u32 head = 0u, tail = 0u;
    dist_out[0] = 0u;
    q[tail++] = 0u;

    while (head < tail) {
        const u32 cur = q[head++];
        const u32 d = (u32)dist_out[cur] + 1u;
        for (u32 k = 0; k < N_ALL_OPS; ++k) {
            const u32 op = k_all_ops[k];
            if (!(allowed_ops & op)) continue;
            const u32 nxt = mg_apply_op(cur, op, wmask);
            if (dist_out[nxt] == 255u) {
                dist_out[nxt] = (u8)d;
                q[tail++] = (u8)nxt;
            }
        }
    }
}

static u32 mg_rand(MiniGrid *g) {
    u32 x = g->rng ? g->rng : 0x51A7BEEFu;
    x ^= x << 13; x ^= x >> 17; x ^= x << 5;
    return g->rng = x;
}

void mg_start(MiniGrid *g, u32 level, u32 seed) {
    MiniGrid z = {0};
    *g = z;
    g->rng = seed ? seed : 0x51A7BEEFu;
    g->level = level;
    g->bits = mg_level_bits(level);
    g->wmask = (1u << g->bits) - 1u;
    g->allowed_ops = mg_level_ops(level);
    mg_bfs(g->bits, g->allowed_ops, g->dist);

    /* Collect all reachable non-zero targets */
    u8 reach[256];
    u32 nreach = 0u;
    for (u32 v = 1u; v <= g->wmask; ++v) {
        if (g->dist[v] != 255u) reach[nreach++] = (u8)v;
    }
    if (!nreach) return;

    /* Fill 64 cells from reachable pool, then Fisher-Yates scramble */
    for (u32 i = 0; i < MG_CELLS; ++i) {
        g->board[i] = reach[mg_rand(g) % nreach];
    }
    for (u32 i = MG_CELLS - 1u; i > 0u; --i) {
        u32 j = mg_rand(g) % (i + 1u);
        u8 tmp = g->board[i]; g->board[i] = g->board[j]; g->board[j] = tmp;
    }
}

u32 mg_remaining(const MiniGrid *g) {
    u32 n = 0u;
    for (u32 i = 0; i < MG_CELLS; ++i) if (g->board[i]) ++n;
    return n;
}

u32 mg_par(const MiniGrid *g, u32 value) {
    value &= 0xFFu;
    return g->dist[value] == 255u ? 0u : (u32)g->dist[value];
}

u32 mg_step(MiniGrid *g, u32 op_bit) {
    if (g->won || !(g->allowed_ops & op_bit)) return 0u;
    if (op_bit == MGOP_CLR) {
        g->reg = 0u;
        g->ops_used = 0u;
        return 0u;
    }
    g->reg = mg_apply_op(g->reg, op_bit, g->wmask);
    ++g->ops_used;
    if (g->reg == 0u) return 0u;

    /* Closest line is row 7 (indices 56..63) */
    const u32 base = (MG_ROWS - 1u) * MG_COLS;
    u32 hit_mask = 0u, hits = 0u;
    for (u32 c = 0; c < MG_COLS; ++c) {
        if (g->board[base + c] == (u8)g->reg) {
            g->board[base + c] = 0u;
            hit_mask |= (1u << c);
            ++hits;
        }
    }
    if (!hits) return 0u;

    const u32 p = mg_par(g, g->reg);
    if (p && g->ops_used <= p) ++g->par_hits;
    ++g->total_clears;
    g->total_pops += hits;
    g->reg = 0u;
    g->ops_used = 0u;

    /* Check if bottom row is completely cleared -> explode line & drop down */
    u32 empty = 1u;
    for (u32 c = 0; c < MG_COLS; ++c) if (g->board[base + c]) { empty = 0u; break; }
    if (empty) {
        hit_mask |= (1u << 8);
        ++g->lines_cleared;
        for (u32 r = MG_ROWS - 1u; r > 0u; --r) {
            for (u32 c = 0; c < MG_COLS; ++c) {
                g->board[r * MG_COLS + c] = g->board[(r - 1u) * MG_COLS + c];
            }
        }
        for (u32 c = 0; c < MG_COLS; ++c) g->board[c] = 0u;
        if (g->lines_cleared >= MG_ROWS || mg_remaining(g) == 0u) {
            g->won = 1u;
            hit_mask |= (1u << 9);
        }
    }
    return hit_mask;
}

/* Exact shortest-path first op from g->reg to target using BFS on <= 256 states. */
u32 mg_hint_op(const MiniGrid *g, u32 target) {
    target &= g->wmask;
    if (!target || g->dist[target] == 255u || g->reg == target) return 0u;

    u8 d[256], first_op[256], q[256];
    for (u32 i = 0; i < 256u; ++i) { d[i] = 255u; first_op[i] = 0u; }
    u32 head = 0u, tail = 0u;
    d[g->reg] = 0u;
    q[tail++] = (u8)g->reg;

    /* Include CLR in hint search if allowed, so over-shot states can reset cleanly */
    while (head < tail) {
        const u32 cur = q[head++];
        if (cur == target) return (u32)first_op[cur];
        const u32 nd = (u32)d[cur] + 1u;
        for (u32 k = 0; k <= N_ALL_OPS; ++k) {
            const u32 op = (k < N_ALL_OPS) ? k_all_ops[k] : MGOP_CLR;
            if (!(g->allowed_ops & op)) continue;
            const u32 nxt = mg_apply_op(cur, op, g->wmask);
            if (d[nxt] == 255u) {
                d[nxt] = (u8)nd;
                first_op[nxt] = (cur == g->reg) ? (u8)op : first_op[cur];
                q[tail++] = (u8)nxt;
            }
        }
    }
    return 0u;
}
