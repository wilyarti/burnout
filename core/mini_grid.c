/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Grid 8x8 + exhaustive BFS encoder solver + instruction-clock block drops. See mini_grid.h. */
#include "mini_grid.h"

typedef struct { u32 bits, ops, clk_pct; } GridLvl;
/* Grok's proven-reachable ladder (Issue #28) + BFS-derived clock pressure (% of avg row par):
 * 0: xori 1 + slli (4-bit)             -> 145% of avg row par
 * 1: ori 1 + slli (5-bit)              -> 135%
 * 2: xori 1 + slli + not (6-bit)       -> 128%
 * 3: not + slli (6-bit, sandwich)      -> 122%
 * 4: xori 1 + slli + not (8-bit)       -> 118%
 * 5: not + slli (8-bit, sandwich)      -> 112%
 * 6: not + srli (8-bit, top-in)        -> 108% */
static const GridLvl k_lvls[MG_LEVELS] = {
    { 4u, MGOP_XORI | MGOP_SLLI | MGOP_CLR,            145u },
    { 5u, MGOP_ORI  | MGOP_SLLI | MGOP_CLR,            135u },
    { 6u, MGOP_XORI | MGOP_SLLI | MGOP_NOT | MGOP_CLR, 128u },
    { 6u, MGOP_NOT  | MGOP_SLLI | MGOP_CLR,            122u },
    { 8u, MGOP_XORI | MGOP_SLLI | MGOP_NOT | MGOP_CLR, 118u },
    { 8u, MGOP_NOT  | MGOP_SLLI | MGOP_CLR,            112u },
    { 8u, MGOP_NOT  | MGOP_SRLI | MGOP_CLR,            108u },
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

/* Fill a single row using BFS distance-ramped difficulty (tier 0 = easier, tier 2 = harder) */
static void mg_fill_row(MiniGrid *g, u32 row, u32 tier) {
    u8 pool[256];
    u32 npool = 0u;
    u32 lo = 1u, hi = g->max_dist ? g->max_dist : 1u;
    if (tier == 0u && hi > 3u)      hi = (hi * 2u) / 3u;
    else if (tier >= 2u && hi > 3u) lo = hi / 2u;

    for (u32 v = 1u; v <= g->wmask; ++v) {
        u32 d = g->dist[v];
        if (d != 255u && d >= lo && d <= hi) pool[npool++] = (u8)v;
    }
    if (!npool) {
        for (u32 v = 1u; v <= g->wmask; ++v) {
            if (g->dist[v] != 255u) pool[npool++] = (u8)v;
        }
    }
    if (!npool) return;
    for (u32 c = 0; c < MG_COLS; ++c) {
        g->board[row * MG_COLS + c] = pool[mg_rand(g) % npool];
    }
}

static int row_has_blocks(const MiniGrid *g, u32 r) {
    for (u32 c = 0; c < MG_COLS; ++c) if (g->board[r * MG_COLS + c]) return 1;
    return 0;
}

/* Drop a fresh row from the top onto the highest empty row above the stack.
 * Returns 1 if dropped, 0 if board was full (soft clear of top rows, never a fail state). */
static u32 mg_drop_new_row(MiniGrid *g) {
    if (row_has_blocks(g, 0u)) {
        /* STYLE.md: never fail — clear the top 4 rows cleanly with zero score/star penalty */
        for (u32 r = 0u; r < 4u; ++r) {
            for (u32 c = 0u; c < MG_COLS; ++c) g->board[r * MG_COLS + c] = 0u;
        }
        g->clock_ticks = 0u;
        g->overflow = 0u;
        return 0u;
    }
    /* Find lowest empty row from top down (sits directly on top of stack) */
    u32 target_r = MG_ROWS - 1u;
    for (u32 r = 0u; r < MG_ROWS; ++r) {
        if (row_has_blocks(g, r)) {
            target_r = r - 1u;
            break;
        }
    }
    u32 tier = g->lines_cleared < 2u ? 0u : (g->lines_cleared < 5u ? 1u : 2u);
    mg_fill_row(g, target_r, tier);
    g->last_drop_row = target_r;
    return 1u;
}

void mg_start(MiniGrid *g, u32 level, u32 seed) {
    MiniGrid z = {0};
    *g = z;
    u32 lv = level < MG_LEVELS ? level : MG_LEVELS - 1u;
    g->rng = seed ? seed : 0x51A7BEEFu;
    g->level = lv;
    g->bits = k_lvls[lv].bits;
    g->wmask = (1u << g->bits) - 1u;
    g->allowed_ops = k_lvls[lv].ops;
    mg_bfs(g->bits, g->allowed_ops, g->dist);

    u32 md = 0u, sum_d = 0u, nreach = 0u;
    for (u32 v = 1u; v <= g->wmask; ++v) {
        if (g->dist[v] != 255u) {
            if (g->dist[v] > md) md = g->dist[v];
            sum_d += g->dist[v];
            nreach++;
        }
    }
    g->max_dist = md;
    /* Calibrate clock drop period directly from exact BFS average par per row (~7 unique cells) */
    u32 row_par = nreach ? ((sum_d * 7u + nreach / 2u) / nreach) : 28u;
    g->drop_period = (row_par * k_lvls[lv].clk_pct) / 100u;
    if (g->drop_period < 20u) g->drop_period = 20u;

    /* Start with bottom 4 rows populated (rows 4..7) and 4 rows of headroom (rows 0..3)
     * so instruction-clock drops have visible room to fall onto the stack. */
    for (u32 r = 4u; r < MG_ROWS; ++r) {
        u32 tier = (r >= 6u) ? 0u : 1u;
        mg_fill_row(g, r, tier);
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
    if (g->won || g->overflow || !(g->allowed_ops & op_bit)) return 0u;
    u32 hit_mask = 0u;

    /* Every encoder instruction ticks the CPU clock (even CLR — sloppy resets cost cycles!) */
    g->clock_ticks++;

    if (op_bit == MGOP_CLR) {
        g->reg = 0u;
        g->ops_used = 0u;
    } else {
        g->reg = mg_apply_op(g->reg, op_bit, g->wmask);
        ++g->ops_used;
        if (g->reg != 0u) {
            /* Closest line is row 7 (indices 56..63) */
            const u32 base = (MG_ROWS - 1u) * MG_COLS;
            u32 hits = 0u;
            for (u32 c = 0; c < MG_COLS; ++c) {
                if (g->board[base + c] == (u8)g->reg) {
                    g->board[base + c] = 0u;
                    hit_mask |= (1u << c);
                    ++hits;
                }
            }
            if (hits) {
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

                    /* Ramp clock speed slightly as lines are cleared */
                    if (g->drop_period > 18u && (g->lines_cleared & 1u) == 0u) {
                        g->drop_period--;
                    }
                    if (g->lines_cleared >= MG_ROWS) {
                        g->won = 1u;
                        hit_mask |= (1u << 9);
                        return hit_mask;
                    }
                    /* If the board was completely cleared before 8 lines, drop a fresh row immediately */
                    if (!row_has_blocks(g, MG_ROWS - 1u)) {
                        mg_drop_new_row(g);
                        hit_mask |= (1u << 10);
                    }
                }
            }
        }
    }

    /* Check instruction-driven clock drop */
    if (!g->won && g->clock_ticks >= g->drop_period) {
        g->clock_ticks = 0u;
        if (mg_drop_new_row(g)) hit_mask |= (1u << 10);
        else                    hit_mask |= (1u << 11);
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
