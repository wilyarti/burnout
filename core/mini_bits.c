/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Bits bonus round. Mini game logic based on Hexa by Wilyarti Howard. See mini_bits.h. */
#include "mini_bits.h"

typedef struct { u32 from, speed; } Row;
/* Speed by score. Same thresholds as Hexa; units per second (field = 1000 units), gentle start.
 * Scanned from the highest threshold down (Hexa tested >= 10 first, so it never got past level 1). */
static const Row k_speed[] = { {0, 28}, {10, 35}, {50, 47}, {100, 70}, {250, 140}, {500, 168} };
#define NSPEED ((u32)(sizeof k_speed / sizeof k_speed[0]))

u32 mb_bits_needed(u32 max) { u32 n = 0; while (max) { ++n; max >>= 1; } return n ? n : 1; }
u32 mb_range(u32 score) { u32 r = 8u + score * 5u; return score > 51u || r > 256u ? 256u : r; }
u32 mb_level(u32 score) { u32 i = NSPEED; while (--i > 0) if (score >= k_speed[i].from) return i; return 0; }
u32 mb_speed(u32 score) { return k_speed[mb_level(score)].speed; }
u32 mb_nibble(u32 value, u32 hi) { return hi ? ((value >> 4) & 15u) : (value & 15u); }
void mb_set_format(MiniBits *m, u32 fmt) { m->fmt = fmt == MBF_HEX ? MBF_HEX : MBF_DEC; }
void mb_set_closest(MiniBits *m, u32 on) { m->closest_only = on ? 1u : 0u; }
u32 mb_clk_period(u32 score) {
    if (score < 5u)  return 14u;
    if (score < 12u) return 12u;
    if (score < 25u) return 10u;
    if (score < 40u) return 8u;
    return 6u;
}
void mb_set_clock_mode(MiniBits *m, u32 on) {
    m->clock_mode = on ? 1u : 0u;
    m->clk_period = mb_clk_period(m->score);
    if (m->clk_ops >= m->clk_period) m->clk_ops = 0u;
}
static void push(MiniBits *m, u32 type, u32 a, u32 b);
static void mb_clock_step(MiniBits *m) {
    if (!m->clock_mode) return;
    m->clk_period = mb_clk_period(m->score);
    ++m->clk_ops;
    if (m->clk_ops < m->clk_period) return;
    m->clk_ops = 0u;
    for (u32 i = 0; i < MB_PACKETS; ++i) {
        MbPacket *p = &m->p[i];
        if (p->state != MBP_FALLING) continue;
        p->y_m += 115000;
        if (m->mode == MB_TIMED && p->y_m >= (i32)(MB_FIELD * 1000u)) {
            m->over = 1u; m->running = 0u; m->streak = 0u;
            push(m, MBE_OVER, i, m->score);
            return;
        }
        if (m->mode == MB_CALM && p->y_m > 820000) p->y_m = 820000;
    }
}


static u32 popcnt8(u32 x) {
    u32 c = 0; x &= 0xFFu;
    while (x) { x &= x - 1u; ++c; }
    return c;
}

u32 mb_stage_ops(u32 stage) {
    switch (stage) {
    case MBS_AND:   return MBO_AND;
    case MBS_OR:    return MBO_OR;
    case MBS_XOR:   return MBO_XOR;
    case MBS_MIXED: return MBO_AND | MBO_OR;
    case MBS_SHIFT: return MBO_SLLI | MBO_SRLI | MBO_OR;
    default:        return MBO_AND | MBO_OR | MBO_XOR;
    }
}

/* Exact minimum ALU/shift op count to reach target from seed under stage's allowed ops.
 * Returns 0 if unreachable. */
u32 mb_min_ops(u32 stage, u32 seed, u32 target) {
    seed &= 0xFFu; target &= 0xFFu;
    if (target == 0u || target == seed) return 0u;
    switch (stage) {
    case MBS_AND:
        return (target & seed) == target ? 1u : 0u;
    case MBS_OR:
        return (seed & target) == seed ? 1u : 0u;
    case MBS_XOR:
        return 1u;
    case MBS_MIXED:
        if ((target & seed) == target || (seed & target) == seed) return 1u;
        return 2u; /* clear unwanted bits with AND, then set missing bits with OR */
    case MBS_SHIFT: {
        if ((seed & target) != seed) return 0u;
        u32 diff = target & ~seed;
        if (!diff || (diff & (diff - 1u)) != 0u) return 0u; /* must be a single bit */
        u32 k = 0; while ((diff >> k) > 1u) ++k;
        return k + 1u; /* k left shifts of x7=1, then or x5, x6, x7 */
    }
    default:
        return 0u;
    }
}

i32 mb_target_idx(const MiniBits *m) {
    i32 best = -1, best_y = -1;
    for (u32 i = 0; i < MB_PACKETS; ++i) {
        const MbPacket *p = &m->p[i];
        if (p->state == MBP_FALLING && p->y_m >= 0 && (best < 0 || p->y_m > best_y)) {
            best = (i32)i; best_y = p->y_m;
        }
    }
    return best;
}

u32 mb_rand(MiniBits *m) {
    u32 x = m->rng ? m->rng : 0x9E3779B9u;
    x ^= x << 13; x ^= x >> 17; x ^= x << 5;
    return m->rng = x;
}

static void push(MiniBits *m, u32 type, u32 a, u32 b) {
    if (m->q_n == MB_EVQ) { m->q_head = (m->q_head + 1) % MB_EVQ; --m->q_n; }   /* drop the oldest */
    MbEvent *e = &m->q[(m->q_head + m->q_n++) % MB_EVQ];
    e->type = type; e->a = a; e->b = b;
}
u32 mb_event(MiniBits *m, MbEvent *out) {
    if (!m->q_n) return 0;
    *out = m->q[m->q_head];
    m->q_head = (m->q_head + 1) % MB_EVQ; --m->q_n;
    return out->type;
}

static u32 live(const MbPacket *p) { return p->state != MBP_DEAD; }

u32 mb_enabled_mask(const MiniBits *m) {
    if (m->col_mode) return 0xFFu;
    u32 max = 0;
    for (u32 i = 0; i < MB_PACKETS; ++i) if (live(&m->p[i]) && m->p[i].value > max) max = m->p[i].value;
    if (!max) return 0xFFu;
    return (1u << mb_bits_needed(max)) - 1u;
}

static u32 value_taken(const MiniBits *m, u32 skip, u32 v) {
    for (u32 j = 0; j < MB_PACKETS; ++j) if (j != skip && live(&m->p[j]) && m->p[j].value == v) return 1;
    return 0;
}
static u32 height_free(const MiniBits *m, u32 skip, i32 y_m) {
    for (u32 j = 0; j < MB_PACKETS; ++j) {
        if (j == skip || !live(&m->p[j])) continue;
        i32 d = m->p[j].y_m - y_m;
        if (d < 0) d = -d;
        if (d < 100000) return 0;    /* closer than 100 units */
    }
    return 1;
}

u32 mb_col_wmask(const MiniBits *m) {
    u32 bits = m->score < 4u ? 4u : (m->score < 10u ? 6u : 8u);
    return (1u << bits) - 1u;
}

/* Compute exact reachability & shortest op distance (0 = unreachable, >0 = par) from seed
 * within wmask for the given stage's allowed ops. */
void mb_col_bfs(u32 stage, u32 seed, u32 wmask, u8 dist_out[256]) {
    for (u32 i = 0; i < 256u; ++i) dist_out[i] = 0u;
    seed &= wmask;
    if (stage == MBS_AND) {
        for (u32 t = 1u; t <= wmask; ++t) {
            if (t != seed && (t & ~seed) == 0u) dist_out[t] = 1u;
        }
        return;
    }
    if (stage == MBS_OR) {
        for (u32 t = 1u; t <= wmask; ++t) {
            if (t != seed && (seed & ~t) == 0u) dist_out[t] = 1u;
        }
        return;
    }
    if (stage == MBS_XOR) {
        for (u32 t = 1u; t <= wmask; ++t) {
            if (t != seed) dist_out[t] = 1u;
        }
        return;
    }
    if (stage == MBS_MIXED) {
        /* Allowed: AND with any mask (1 op -> any subset), OR with any mask (1 op -> any superset) */
        for (u32 t = 1u; t <= wmask; ++t) {
            if (t == seed) continue;
            if ((t & ~seed) == 0u || (seed & ~t) == 0u) dist_out[t] = 1u;
            else dist_out[t] = 2u;
        }
        return;
    }
    if (stage == MBS_SHIFT) {
        /* Allowed: slli/srli on x7 (starts at 1) + or x5, x6, x7.
         * Exact BFS over single-bit masks 1<<k (k = 0..7) applied via OR onto seed. */
        for (u32 k = 1u; k < 8u; ++k) {
            u32 bit = 1u << k;
            if (!(bit & wmask)) continue;
            if (seed & bit) continue;
            u32 t = (seed | bit) & wmask;
            if (t && t != seed) dist_out[t] = (u8)(k + 1u);
        }
        return;
    }
}

static u32 pick_col_seed(MiniBits *m) {
    u32 wmask = mb_col_wmask(m);
    u8 dist[256];
    for (u32 attempt = 0; attempt < 96u; ++attempt) {
        u32 s = mb_rand(m) & wmask;
        if (m->stage == MBS_AND && popcnt8(s) < 3u) continue;
        if (m->stage == MBS_OR && popcnt8(wmask & ~s) < 3u) continue;
        if (m->stage == MBS_SHIFT && popcnt8(wmask & ~s) < 3u) continue;
        if (m->stage == MBS_MIXED && (popcnt8(s) < 2u || popcnt8(wmask & ~s) < 2u)) continue;
        mb_col_bfs(m->stage, s, wmask, dist);
        u32 cnt = 0u;
        for (u32 t = 1u; t <= wmask; ++t) if (dist[t]) ++cnt;
        u32 need = (m->stage == MBS_SHIFT) ? 3u : MB_PACKETS;
        if (cnt >= need) return s;
    }
    /* Deterministic fallbacks with >= 5 reachable targets within wmask */
    if (m->stage == MBS_AND)   return wmask;               /* 0x0F -> 14 subsets */
    if (m->stage == MBS_OR)    return 0x01u & wmask;       /* 0x01 -> 7 supersets */
    if (m->stage == MBS_SHIFT) return 0x00u;               /* 0x00 -> all single bits */
    return 0x05u & wmask;
}

/* Deal a target guaranteed reachable from the CURRENT seed_reg within wmask. */
static void gen_col_pair(MiniBits *m, u32 skip, u32 *out_seed, u32 *out_val) {
    u32 wmask = mb_col_wmask(m);
    u8 dist[256];
    u32 s = m->seed_reg & wmask;
    mb_col_bfs(m->stage, s, wmask, dist);
    u32 pool[256], npool = 0u;
    for (u32 t = 1u; t <= wmask; ++t) {
        if (dist[t] && !value_taken(m, skip, t)) {
            if (m->stage == MBS_MIXED && dist[t] < 2u) continue;
            pool[npool++] = t;
        }
    }
    if (!npool) {
        for (u32 t = 1u; t <= wmask; ++t) {
            if (dist[t] && !value_taken(m, skip, t)) pool[npool++] = t;
        }
    }
    if (!npool) {
        for (u32 t = 1u; t <= wmask; ++t) {
            if (dist[t]) pool[npool++] = t;
        }
    }
    *out_seed = s;
    *out_val = npool ? pool[mb_rand(m) % npool] : (s ? s : 1u);
}

static void sync_col_target(MiniBits *m) {
    if (!m->col_mode) return;
    i32 t = mb_target_idx(m);
    if (t >= 0) {
        u8 dist[256];
        u32 wmask = mb_col_wmask(m);
        m->seed_reg = m->p[t].seed_val & wmask;
        mb_col_bfs(m->stage, m->seed_reg, wmask, dist);
        m->par = dist[m->p[t].value & 0xFFu];
    } else {
        m->par = 0u;
    }
    m->mask_reg = (m->stage == MBS_SHIFT) ? 1u : 0u;
    m->reg = 0u;
    m->x5_live = 0u;
    m->ops_used = 0u;
}

/* Fresh value unique among live packets, fresh height unique among live packets (calm: fixed lane heights). */
static void spawn(MiniBits *m, u32 i, i32 force_y_m) {
    u32 v = 0, s_val = 0;
    if (m->col_mode) {
        gen_col_pair(m, i, &s_val, &v);
    } else {
        u32 mod = mb_range(m->score);
        for (u32 t = 0; t < 64 && !v; ++t) { u32 c = mb_rand(m) % mod; if (c && !value_taken(m, i, c)) v = c; }
        for (u32 c = 1; c < mod && !v; ++c) if (!value_taken(m, i, c)) v = c;   /* mod >= 8 > 4 live others: always one */
    }
    i32 y;
    if (m->mode == MB_CALM) {
        if (m->score == 0) y = (i32)(((i * 3u) % MB_PACKETS) * 130u + 60u) * 1000;
        else {
            i32 top = 190000; u32 any = 0;
            for (u32 j = 0; j < MB_PACKETS; ++j) if (j != i && live(&m->p[j]) && (!any || m->p[j].y_m < top)) { top = m->p[j].y_m; any = 1; }
            y = (any && top > 130000) ? (top - 130000) : 60000;
            if (y < 60000) y = 60000;
        }
    }
    else if (force_y_m >= 0) y = force_y_m;
    else {
        i32 lowest = 0; u32 any = 0, ok = 0;
        for (u32 j = 0; j < MB_PACKETS; ++j) if (j != i && live(&m->p[j]) && (!any || m->p[j].y_m < lowest)) { lowest = m->p[j].y_m; any = 1; }
        y = 0;
        for (u32 t = 0; t < 32 && !ok; ++t) {          /* somewhere in the band -300..60, 100+ units from every live packet */
            y = (60 - (i32)(mb_rand(m) % 360u)) * 1000;
            ok = height_free(m, i, y);
        }
        if (!ok) y = lowest - 160000;                  /* directly above the highest packet */
    }
    MbPacket *p = &m->p[i];
    p->state = MBP_FALLING; p->value = v; p->seed_val = s_val; p->y_m = y; p->timer_ms = 0;
    push(m, MBE_SPAWN, i, v);
}

void mb_start(MiniBits *m, u32 mode, u32 seed) {
    MiniBits z = {0};
    *m = z;
    m->rng = seed ? seed : 0x9E3779B9u;
    m->mode = mode < MB_MODES ? mode : MB_TIMED;
    m->running = 1;
    m->teach_left = m->mode == MB_TIMED ? MB_TEACH_POPS : 0;
    spawn(m, 0, 40000);                                /* the first packet is already in view */
    for (u32 i = 1; i < MB_PACKETS; ++i) spawn(m, i, -1);
}

void mb_start_col(MiniBits *m, u32 mode, u32 stage, u32 seed) {
    MiniBits z = {0};
    *m = z;
    m->rng = seed ? seed : 0x9E3779B9u;
    m->mode = mode < MB_MODES ? mode : MB_CALM;
    m->col_mode = 1u;
    m->closest_only = 1u;
    m->stage = stage < MBS_COUNT ? stage : MBS_AND;
    m->allowed_ops = mb_stage_ops(m->stage);
    m->running = 1u;
    m->teach_left = 0u;                                /* manual-only tutor: never auto-pause */
    m->seed_reg = pick_col_seed(m);
    spawn(m, 0, 40000);
    for (u32 i = 1; i < MB_PACKETS; ++i) spawn(m, i, -1);
    sync_col_target(m);
}

static u32 lock_visible_match(MiniBits *m) {
    if (!m->reg) return 0u;
    if (m->closest_only) {
        i32 t = mb_target_idx(m);
        if (t >= 0 && m->p[t].value == m->reg) {
            m->p[t].state = MBP_LOCKED; m->p[t].timer_ms = MB_MISSILE_MS;
            m->clk_ops = 0u; ++m->streak;
            push(m, MBE_FIRE, (u32)t, m->reg);
            if (!m->col_mode) m->reg = 0;
            return 1u;
        }
        return 0u;
    }
    for (u32 i = 0; i < MB_PACKETS; ++i) {
        MbPacket *p = &m->p[i];
        if (p->state == MBP_FALLING && p->y_m >= 0 && p->value == m->reg) {   /* only packets on screen can be hit */
            p->state = MBP_LOCKED; p->timer_ms = MB_MISSILE_MS;
            m->clk_ops = 0u; ++m->streak;
            push(m, MBE_FIRE, i, m->reg);
            m->reg = 0;                                /* bits reset the moment the missile leaves */
            return 1u;
        }
    }
    return 0u;
}

u32 mb_mask_toggle(MiniBits *m, u32 bit) {
    if (!m->col_mode || bit >= MB_BITS || !m->running || m->over || m->paused) return 0u;
    if (m->stage == MBS_SHIFT) { push(m, MBE_REJECT, bit, 0u); return 0u; }
    m->mask_reg = (m->mask_reg ^ (1u << bit)) & 0xFFu;
    push(m, MBE_FLIP, bit, (m->mask_reg >> bit) & 1u);
    return 1u;
}

u32 mb_col_op(MiniBits *m, u32 op_bit) {
    if (!m->col_mode || !m->running || m->over || m->paused) return 0u;
    if (!(m->allowed_ops & op_bit)) { push(m, MBE_REJECT, op_bit, 0u); return 0u; }
    if (op_bit == MBO_SLLI) {
        m->mask_reg = (m->mask_reg << 1u) & 0xFFu;
        ++m->ops_used;
        push(m, MBE_FLIP, 0u, m->mask_reg ? 1u : 0u);
        mb_clock_step(m);
        return 1u;
    }
    if (op_bit == MBO_SRLI) {
        m->mask_reg = (m->mask_reg >> 1u) & 0xFFu;
        ++m->ops_used;
        push(m, MBE_FLIP, 0u, m->mask_reg ? 1u : 0u);
        mb_clock_step(m);
        return 1u;
    }
    u32 src = m->x5_live ? m->reg : m->seed_reg;
    if (op_bit == MBO_AND)      m->reg = (src & m->mask_reg) & 0xFFu;
    else if (op_bit == MBO_OR)  m->reg = (src | m->mask_reg) & 0xFFu;
    else if (op_bit == MBO_XOR) m->reg = (src ^ m->mask_reg) & 0xFFu;
    else return 0u;
    m->x5_live = 1u;
    ++m->ops_used;
    push(m, MBE_FLIP, 0u, m->reg ? 1u : 0u);
    if (!lock_visible_match(m)) mb_clock_step(m);
    return 1u;
}

void mb_col_reset(MiniBits *m) {
    if (!m->col_mode) return;
    m->reg = 0u;
    m->x5_live = 0u;
    m->ops_used = 0u;
    m->mask_reg = (m->stage == MBS_SHIFT) ? 1u : 0u;
}

u32 mb_col_hint_op(const MiniBits *m) {
    if (!m->col_mode) return 0u;
    i32 t = mb_target_idx(m);
    if (t < 0) return 0u;
    u32 target = m->p[t].value & 0xFFu;
    u32 src = m->x5_live ? m->reg : m->seed_reg;
    if (m->stage == MBS_AND) return MBO_AND;
    if (m->stage == MBS_OR)  return MBO_OR;
    if (m->stage == MBS_XOR) return MBO_XOR;
    if (m->stage == MBS_MIXED) {
        if (src & ~target) return MBO_AND;
        return MBO_OR;
    }
    if (m->stage == MBS_SHIFT) {
        u32 want = target & ~m->seed_reg;
        if (m->mask_reg == want) return MBO_OR;
        if (m->mask_reg == 0u) return 0u; /* caller should reset */
        return m->mask_reg < want ? MBO_SLLI : MBO_SRLI;
    }
    return 0u;
}

u32 mb_col_hint_mask(const MiniBits *m) {
    if (!m->col_mode) return 0u;
    i32 t = mb_target_idx(m);
    if (t < 0) return 0u;
    u32 target = m->p[t].value & 0xFFu;
    u32 src = m->x5_live ? m->reg : m->seed_reg;
    if (m->stage == MBS_AND)   return target;
    if (m->stage == MBS_OR)    return target & ~src;
    if (m->stage == MBS_XOR)   return src ^ target;
    if (m->stage == MBS_MIXED) return (src & ~target) ? target : (target & ~src);
    if (m->stage == MBS_SHIFT) return target & ~m->seed_reg;
    return 0u;
}

u32 mb_toggle(MiniBits *m, u32 bit) {
    if (bit >= MB_BITS || !m->running || m->over || m->paused) return 0;
    if (!((mb_enabled_mask(m) >> bit) & 1u)) { push(m, MBE_REJECT, bit, 0); return 0; }
    m->reg ^= 1u << bit;
    push(m, MBE_FLIP, bit, (m->reg >> bit) & 1u);
    if (!lock_visible_match(m)) mb_clock_step(m);
    return 1;
}
u32 mb_op(MiniBits *m, u32 op) {
    if (!m->running || m->over || m->paused || op < MBOP_SLLI || op > MBOP_CLR) return 0;
    const u32 wmask = mb_enabled_mask(m);
    switch (op) {
    case MBOP_SLLI: m->reg = (m->reg << 1u) & wmask; break;
    case MBOP_SRLI: m->reg = (m->reg >> 1u) & wmask; break;
    case MBOP_XORI: m->reg = (m->reg ^ 1u) & wmask; break;
    case MBOP_ORI:  m->reg = (m->reg | 1u) & wmask; break;
    case MBOP_ANDI: m->reg = (m->reg & ~1u) & wmask; break;
    case MBOP_NOT:  m->reg = (~m->reg) & wmask; break;
    case MBOP_ADDI: m->reg = (m->reg + 1u) & wmask; break;
    case MBOP_CLR:  m->reg = 0u; break;
    default: return 0;
    }
    push(m, MBE_FLIP, 0u, m->reg ? 1u : 0u);
    if (!lock_visible_match(m)) mb_clock_step(m);
    return 1;
}

void mb_resume(MiniBits *m) { m->paused = 0; }

void mb_tick(MiniBits *m, u32 dt_ms) {
    if (!m->running || m->over || m->paused) return;
    if (dt_ms > MB_MAX_DT_MS) dt_ms = MB_MAX_DT_MS;
    m->elapsed_ms += dt_ms;
    const u32 speed = (m->mode == MB_CALM || m->clock_mode) ? 0u : mb_speed(m->score);
    u32 need_sync = 0u;
    for (u32 i = 0; i < MB_PACKETS; ++i) {
        MbPacket *p = &m->p[i];
        if (p->state == MBP_FALLING) {
            i32 prev_y = p->y_m;
            p->y_m += (i32)(speed * dt_ms);
            if (prev_y < 0 && p->y_m >= 0 && m->col_mode && m->par == 0u) need_sync = 1u;
            if (m->mode == MB_TIMED && p->y_m >= (i32)(MB_FIELD * 1000u)) {
                m->over = 1; m->running = 0; push(m, MBE_OVER, i, m->score);
                return;
            }
        } else if (p->state == MBP_LOCKED) {
            if (p->timer_ms > dt_ms) p->timer_ms -= dt_ms;
            else {
                p->state = MBP_DEAD; p->timer_ms = MB_RESPAWN_MS;
                ++m->score;
                if (m->mode == MB_CALM) {
                    i32 max_y = 0; u32 any = 0;
                    for (u32 j = 0; j < MB_PACKETS; ++j) if (m->p[j].state == MBP_FALLING && (!any || m->p[j].y_m > max_y)) { max_y = m->p[j].y_m; any = 1; }
                    if (any && max_y < 580000) {
                        i32 step = 580000 - max_y;
                        if (step > 130000) step = 130000;
                        for (u32 j = 0; j < MB_PACKETS; ++j) if (m->p[j].state == MBP_FALLING) m->p[j].y_m += step;
                    }
                }
                push(m, MBE_POP, i, p->value);
                if (m->col_mode) need_sync = 1u;
                if (m->teach_left) { --m->teach_left; m->paused = 1; }
            }
        } else {
            if (p->timer_ms > dt_ms) p->timer_ms -= dt_ms;
            else {
                spawn(m, i, -1);
                if (m->col_mode && m->par == 0u) need_sync = 1u;
            }
        }
    }
    if (need_sync) sync_col_target(m);
    if (!m->col_mode) lock_visible_match(m); /* a held register fires at a packet that just came into view */
}
