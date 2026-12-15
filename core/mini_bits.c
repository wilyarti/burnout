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

/* Fresh value unique among live packets, fresh height unique among live packets (calm: fixed lane heights). */
static void spawn(MiniBits *m, u32 i, i32 force_y_m) {
    u32 mod = mb_range(m->score), v = 0;
    for (u32 t = 0; t < 64 && !v; ++t) { u32 c = mb_rand(m) % mod; if (c && !value_taken(m, i, c)) v = c; }
    for (u32 c = 1; c < mod && !v; ++c) if (!value_taken(m, i, c)) v = c;   /* mod >= 8 > 4 live others: always one */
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
    p->state = MBP_FALLING; p->value = v; p->y_m = y; p->timer_ms = 0;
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

static void lock_visible_match(MiniBits *m) {
    if (!m->reg) return;
    if (m->closest_only) {
        i32 t = mb_target_idx(m);
        if (t >= 0 && m->p[t].value == m->reg) {
            m->p[t].state = MBP_LOCKED; m->p[t].timer_ms = MB_MISSILE_MS;
            push(m, MBE_FIRE, (u32)t, m->reg);
            m->reg = 0;
        }
        return;
    }
    for (u32 i = 0; i < MB_PACKETS; ++i) {
        MbPacket *p = &m->p[i];
        if (p->state == MBP_FALLING && p->y_m >= 0 && p->value == m->reg) {   /* only packets on screen can be hit */
            p->state = MBP_LOCKED; p->timer_ms = MB_MISSILE_MS;
            push(m, MBE_FIRE, i, m->reg);
            m->reg = 0;                                /* bits reset the moment the missile leaves */
            return;
        }
    }
}

u32 mb_toggle(MiniBits *m, u32 bit) {
    if (bit >= MB_BITS || !m->running || m->over || m->paused) return 0;
    if (!((mb_enabled_mask(m) >> bit) & 1u)) { push(m, MBE_REJECT, bit, 0); return 0; }
    m->reg ^= 1u << bit;
    push(m, MBE_FLIP, bit, (m->reg >> bit) & 1u);
    lock_visible_match(m);
    return 1;
}
u32 mb_op(MiniBits *m, u32 op) {
    if (!m->running || m->over || m->paused || op < MBOP_SLLI || op > MBOP_CLR) return 0;
    switch (op) {
    case MBOP_SLLI: m->reg = (m->reg << 1u) & 0xFFu; break;
    case MBOP_SRLI: m->reg = (m->reg >> 1u) & 0xFFu; break;
    case MBOP_XORI: m->reg = (m->reg ^ 1u) & 0xFFu; break;
    case MBOP_ORI:  m->reg = (m->reg | 1u) & 0xFFu; break;
    case MBOP_ANDI: m->reg = (m->reg & 0xFEu) & 0xFFu; break;
    case MBOP_NOT:  m->reg = (~m->reg) & 0xFFu; break;
    case MBOP_ADDI: m->reg = (m->reg + 1u) & 0xFFu; break;
    case MBOP_CLR:  m->reg = 0u; break;
    default: return 0;
    }
    push(m, MBE_FLIP, 0u, m->reg ? 1u : 0u);
    lock_visible_match(m);
    return 1;
}

void mb_resume(MiniBits *m) { m->paused = 0; }

void mb_tick(MiniBits *m, u32 dt_ms) {
    if (!m->running || m->over || m->paused) return;
    if (dt_ms > MB_MAX_DT_MS) dt_ms = MB_MAX_DT_MS;
    m->elapsed_ms += dt_ms;
    const u32 speed = m->mode == MB_CALM ? 0u : mb_speed(m->score);
    for (u32 i = 0; i < MB_PACKETS; ++i) {
        MbPacket *p = &m->p[i];
        if (p->state == MBP_FALLING) {
            p->y_m += (i32)(speed * dt_ms);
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
                if (m->teach_left) { --m->teach_left; m->paused = 1; }
            }
        } else {
            if (p->timer_ms > dt_ms) p->timer_ms -= dt_ms;
            else spawn(m, i, -1);
        }
    }
    lock_visible_match(m);                             /* a held register fires at a packet that just came into view */
}
