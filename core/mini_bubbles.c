/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Bubble Rows (match-3 register grid). See mini_bubbles.h. */
#include "mini_bubbles.h"

u32 bb_rand(MiniBub *m) {
    u32 x = m->rng ? m->rng : 0x9E3779B9u;
    x ^= x << 13; x ^= x >> 17; x ^= x << 5;
    return m->rng = x;
}
static u32 rnd(MiniBub *m, u32 n) { return bb_rand(m) % n; }

static void push(MiniBub *m, u32 type, u32 a, u32 b) {
    if (m->q_n == BB_EVQ) { m->q_head = (m->q_head + 1) % BB_EVQ; --m->q_n; }   /* drop the oldest */
    BbEvent *e = &m->q_ev[(m->q_head + m->q_n++) % BB_EVQ];
    e->type = type; e->a = a; e->b = b;
}
u32 bb_event(MiniBub *m, BbEvent *out) {
    if (!m->q_n) return 0;
    *out = m->q_ev[m->q_head];
    m->q_head = (m->q_head + 1) % BB_EVQ; --m->q_n;
    return out->type;
}

u32 bb_row(const MiniBub *m) { return m->reg[BB_PTR] & 3u; }
u32 bb_row_mask(const MiniBub *m) {
    if ((m->palette & (1u << BBO_ADDI)) || m->level >= BB_LEVELS) return 0xFu;
    u32 rm = 1u << bb_row(m);
    for (u32 c = 0; c < BB_CELLS; ++c) {
        if (c == 0 || c == BB_PTR) continue;
        if (m->reg[c] || ((m->locked >> c) & 1u)) rm |= 1u << (c / BB_COLS);
    }
    for (u32 i = 0; i < m->nsol; ++i) {
        const BbIns *s = &m->sol[i];
        rm |= 1u << (s->rd / BB_COLS);
        if (s->op != BBO_LI) rm |= 1u << (s->rs1 / BB_COLS);
        if (s->op == BBO_ADD || s->op == BBO_XOR || s->op == BBO_OR || s->op == BBO_AND || s->op == BBO_SUB) rm |= 1u << (s->rs2 / BB_COLS);
    }
    return rm;
}
u32 bb_stars_for(u32 n, u32 par) { return n <= par ? 3u : n <= par + 2u ? 2u : 1u; }
static u32 is_locked(const MiniBub *m, u32 c) { return (m->locked >> c) & 1u; }
static u32 is_binop(u32 op) {
    return op == BBO_ADD || op == BBO_XOR || op == BBO_OR || op == BBO_AND || op == BBO_SUB;
}
static u32 is_shift(u32 op) { return op == BBO_SLLI || op == BBO_SRLI; }

/* ---------- the deck ---------- */
static u32 draw(MiniBub *m) {
    u32 v;
    if (m->script_n) v = m->script[m->deck_pos % m->script_n];
    else v = m->mix[rnd(m, m->mix_n)];
    ++m->deck_pos;
    return v;
}
static void fill_deck(MiniBub *m) { for (u32 k = 0; k < BB_NEXT; ++k) m->q[k] = draw(m); }
static u32 take_card(MiniBub *m) {
    u32 v = m->q[0];
    for (u32 k = 0; k + 1 < BB_NEXT; ++k) m->q[k] = m->q[k + 1];
    m->q[BB_NEXT - 1] = draw(m);
    return v;
}

/* ---------- popping: three or more equal values in a line; 255 matches anything ---------- */
static u32 playable(const MiniBub *m, u32 c) { return !is_locked(m, c) && m->reg[c] != 0; }
/* Scans one line of len cells. Marks runs of 3+ in *mask; returns how many runs of goal_value (or any) were on the target line. */
static u32 scan_line(const MiniBub *m, const u32 *cell, u32 len, u32 *mask, u32 count_it) {
    u32 found = 0, i = 0;
    while (i < len) {
        if (!playable(m, cell[i])) { ++i; continue; }
        u32 base = 0, j = i;
        while (j < len && playable(m, cell[j])) {
            u32 v = m->reg[cell[j]];
            if (v != BB_WILD) { if (!base) base = v; else if (v != base) break; }
            ++j;
        }
        if (j - i >= 3u) {
            for (u32 k = i; k < j; ++k) *mask |= 1u << cell[k];
            u32 value = base ? base : BB_WILD;
            if (count_it && m->goal_n && (m->goal_value == 0 || m->goal_value == value)) ++found;
            i = j;
        } else ++i;
    }
    return found;
}
/* Pops everything that lines up. Returns the cleared mask; *counted = lines that count toward the goal. */
static u32 settle(MiniBub *m, u32 *counted) {
    u32 mask = 0, cell[BB_COLS], hits = 0, trow = bb_row(m);
    for (u32 r = 0; r < BB_ROWS; ++r) {
        for (u32 c = 0; c < BB_COLS; ++c) cell[c] = r * BB_COLS + c;
        hits += scan_line(m, cell, BB_COLS, &mask, r == trow);
    }
    for (u32 c = 0; c < BB_COLS; ++c) {
        for (u32 r = 0; r < BB_ROWS; ++r) cell[r] = r * BB_COLS + c;
        scan_line(m, cell, BB_ROWS, &mask, 0);              /* columns clear too but never count */
    }
    for (u32 c = 0; c < BB_CELLS; ++c) if ((mask >> c) & 1u) m->reg[c] = 0;
    *counted = hits;
    return mask;
}
static u32 after_change_full(MiniBub *m);
static u32 after_change(MiniBub *m) {
    if (m->full_board) return after_change_full(m);
    u32 hits = 0, mask = settle(m, &hits);
    if (mask) { m->goal_count += hits; push(m, BBE_POP, mask, hits); }
    if (!m->won && m->goal_n && m->goal_count >= m->goal_n && m->n > 0) {
        m->won = 1; m->stars = bb_stars_for(m->n, m->par); ++m->clears;
        push(m, BBE_MATCH, m->stars, m->n);
    }
    return hits;
}

/* ---------- executing an instruction ---------- */
u32 bb_exec(MiniBub *m, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    u32 why = BBR_NONE, bad = 0;
    if (m->won) why = BBR_WON;
    else if (op < BBO_LI || op > BBO_MAX || !((m->palette >> op) & 1u)) why = BBR_OP;
    else if (m->n >= BB_MAX_PROG) why = BBR_FULL;
    else {
        u32 need = is_binop(op) ? 3u : (op == BBO_MV || is_shift(op)) ? 2u : 1u;
        u32 c[3] = { rd, rs1, rs2 };
        if (op == BBO_ADDI) {
            if (rd != BB_PTR || rs1 != BB_PTR || (imm != 1 && imm != -1)) { why = BBR_ARGS; bad = rd; }
        } else {
            if (is_shift(op) && imm != 1) { why = BBR_ARGS; bad = rd; }
            for (u32 k = 0; k < need && !why; ++k) {
                if (c[k] >= BB_CELLS) { why = BBR_ARGS; bad = c[k]; }
                else if (is_locked(m, c[k])) { why = BBR_LOCKED; bad = c[k]; }
            }
        }
    }
    if (why) { push(m, BBE_REJECT, why, bad); return 0; }
    BbSnap *sn = &m->snap[m->n];
    for (u32 i = 0; i < BB_CELLS; ++i) sn->reg[i] = m->reg[i];
    for (u32 k = 0; k < BB_NEXT; ++k) sn->q[k] = m->q[k];
    sn->deck_pos = m->deck_pos; sn->rng = m->rng; sn->count = m->goal_count; sn->deals = m->deals;
    BbIns *s = &m->prog[m->n];
    s->op = (u8)op; s->rd = (u8)rd;
    s->rs1 = (u8)(op == BBO_LI ? 0u : rs1);
    s->rs2 = (u8)(is_binop(op) ? rs2 : 0u);
    s->imm = 0;
    u32 lost_bit = 99u;
    switch (op) {
    case BBO_LI:   s->imm = (i32)take_card(m); m->reg[rd] = (u32)s->imm; break;
    case BBO_MV:   m->reg[rd] = m->reg[rs1]; break;
    case BBO_ADD:  m->reg[rd] = m->reg[rs1] + m->reg[rs2]; break;
    case BBO_XOR:  m->reg[rd] = m->reg[rs1] ^ m->reg[rs2]; break;
    case BBO_OR:   m->reg[rd] = m->reg[rs1] | m->reg[rs2]; break;
    case BBO_AND:  m->reg[rd] = m->reg[rs1] & m->reg[rs2]; break;
    case BBO_SUB:  m->reg[rd] = m->reg[rs1] - m->reg[rs2]; break;
    case BBO_SLLI:
        s->imm = 1;
        if (m->reg[rs1] & 0x80u) lost_bit = 7u;
        m->reg[rd] = m->reg[rs1] << 1u;
        break;
    case BBO_SRLI:
        s->imm = 1;
        if (m->reg[rs1] & 1u) lost_bit = 0u;
        m->reg[rd] = m->reg[rs1] >> 1u;
        break;
    default:       s->imm = imm; m->reg[BB_PTR] += (u32)imm; break;
    }
    ++m->n;
    push(m, BBE_EXEC, m->n - 1u, rd);
    if (lost_bit != 99u) push(m, BBE_SHIFT_LOSS, rd, lost_bit);
    after_change(m);
    return 1;
}
u32 bb_undo(MiniBub *m) {
    if (!m->n || m->won) return 0;
    --m->n;
    const BbSnap *sn = &m->snap[m->n];
    for (u32 i = 0; i < BB_CELLS; ++i) m->reg[i] = sn->reg[i];
    if (m->deals == sn->deals) {
        for (u32 k = 0; k < BB_NEXT; ++k) m->q[k] = sn->q[k];
        m->deck_pos = sn->deck_pos; m->rng = sn->rng;
    }
    m->goal_count = sn->count;
    push(m, BBE_UNDO, m->n, 0);
    return 1;
}

u32 bb_hint(const MiniBub *m, BbIns *out) {
    if (m->won) return BBH_NONE;
    for (u32 i = 0; i < m->n; ++i) {
        if (i >= m->nsol) return BBH_OFFPATH;
        const BbIns *p = &m->prog[i], *s = &m->sol[i];
        if (p->op != s->op || p->rd != s->rd || p->rs1 != s->rs1 || p->rs2 != s->rs2 ||
            ((p->op == BBO_ADDI || is_shift(p->op)) && p->imm != s->imm)) return BBH_OFFPATH;
    }
    if (m->n >= m->nsol) return BBH_OFFPATH;
    *out = m->sol[m->n];
    return BBH_NEXT;
}

/* ---------- building a level ---------- */
static void zero_bytes(void *p, u32 n) { u8 *b = (u8 *)p; for (u32 i = 0; i < n; ++i) b[i] = 0; }
static void reset_row(MiniBub *m, u32 ptr, u32 palette) {
    u32 rng = m->rng, level = m->level, kind = m->last_kind, clears = m->clears, timed = m->timed, deals = m->deals;
    zero_bytes(m, (u32)sizeof *m);
    m->rng = rng; m->level = level; m->last_kind = kind; m->clears = clears; m->timed = timed; m->deals = deals;
    m->locked = 1u | (1u << BB_PTR);
    m->reg[BB_PTR] = ptr; m->palette = palette;
    m->goal_n = 1;
}
#define PAL(o) (1u << (o))
static void sol_add(MiniBub *m, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    BbIns *s = &m->sol[m->nsol++];
    s->op = (u8)op; s->rd = (u8)rd; s->rs1 = (u8)rs1; s->rs2 = (u8)rs2; s->imm = imm;
}
static void script(MiniBub *m, u32 a, u32 b, u32 c) {
    m->script[0] = a; m->script[1] = b; m->script[2] = c; m->script_n = 3;
    fill_deck(m);
}
static void grey(MiniBub *m, u32 c) { m->locked |= 1u << c; }
#define CELL(r, c) ((r) * BB_COLS + (c))

static void level_fixed(MiniBub *m, u32 lv) {
    const u32 p_base = PAL(BBO_LI) | PAL(BBO_MV) | PAL(BBO_ADD) | PAL(BBO_ADDI);
    const u32 p_math = PAL(BBO_LI) | PAL(BBO_MV) | PAL(BBO_ADD);
    switch (lv) {
    case 0:  /* li draws the top card; two 4s wait in the target row, the third completes the line */
        reset_row(m, 1, PAL(BBO_LI));
        m->script[0] = 4; m->script_n = 1; fill_deck(m);
        m->reg[CELL(1, 1)] = 4; m->reg[CELL(1, 2)] = 4;
        sol_add(m, BBO_LI, CELL(1, 3), 0, 0, 4);
        break;
    case 1:  /* the cards differ, so one li and two mv copies is the way */
        reset_row(m, 1, PAL(BBO_LI) | PAL(BBO_MV));
        script(m, 2, 4, 8);
        sol_add(m, BBO_LI, CELL(1, 1), 0, 0, 2); sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0); sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
        break;
    case 2:  /* two lines of blue; popping leaves empty cells, so the second line is prepared first */
        reset_row(m, 2, PAL(BBO_LI) | PAL(BBO_MV));
        script(m, 2, 4, 8); m->goal_value = 2; m->goal_n = 2;
        sol_add(m, BBO_LI, CELL(2, 0), 0, 0, 2); sol_add(m, BBO_MV, CELL(2, 1), CELL(2, 0), 0, 0);
        sol_add(m, BBO_MV, CELL(2, 4), CELL(2, 0), 0, 0); sol_add(m, BBO_MV, CELL(2, 5), CELL(2, 0), 0, 0);
        sol_add(m, BBO_MV, CELL(2, 2), CELL(2, 0), 0, 0); sol_add(m, BBO_MV, CELL(2, 6), CELL(2, 4), 0, 0);
        break;
    case 3:  /* add changes the colour: 1 + 2 = 3, a two-stripe bubble */
        reset_row(m, 1, PAL(BBO_LI) | PAL(BBO_MV) | PAL(BBO_ADD));
        script(m, 1, 2, 4); m->goal_value = 3;
        sol_add(m, BBO_LI, CELL(1, 1), 0, 0, 1); sol_add(m, BBO_LI, CELL(1, 2), 0, 0, 2); sol_add(m, BBO_ADD, CELL(1, 3), CELL(1, 1), CELL(1, 2), 0);
        sol_add(m, BBO_MV, CELL(1, 4), CELL(1, 3), 0, 0); sol_add(m, BBO_MV, CELL(1, 5), CELL(1, 3), 0, 0);
        break;
    case 4:  /* grey cells are reserved registers: they block lines and cannot be touched */
        reset_row(m, 1, PAL(BBO_LI) | PAL(BBO_MV) | PAL(BBO_ADD));
        script(m, 8, 16, 32); grey(m, CELL(1, 2)); grey(m, CELL(1, 3));
        sol_add(m, BBO_LI, CELL(1, 4), 0, 0, 8); sol_add(m, BBO_MV, CELL(1, 5), CELL(1, 4), 0, 0); sol_add(m, BBO_MV, CELL(1, 6), CELL(1, 4), 0, 0);
        break;
    case 5:  /* the target line starts on row 0, which a grey cell makes too short; addi x5 moves it */
        reset_row(m, 0, p_base);
        script(m, 16, 8, 4); grey(m, 2);
        sol_add(m, BBO_ADDI, BB_PTR, BB_PTR, 0, 1);
        sol_add(m, BBO_LI, CELL(1, 1), 0, 0, 16); sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0); sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
        break;
    case 6:  /* xor: matching stripes cancel (3 ^ 1 = 2); equal bubbles cancel to 0 */
        reset_row(m, 1, p_math | PAL(BBO_XOR));
        script(m, 1, 2, 4); m->goal_value = 2;
        m->reg[CELL(1, 1)] = 2; m->reg[CELL(1, 2)] = 2; m->reg[CELL(1, 3)] = 3;
        sol_add(m, BBO_LI, CELL(2, 1), 0, 0, 1);
        sol_add(m, BBO_XOR, CELL(1, 3), CELL(1, 3), CELL(2, 1), 0);
        break;
    case 7:  /* or: union of stripes with no carry (3 | 6 = 7, whereas 3 + 6 = 9) */
        reset_row(m, 1, p_math | PAL(BBO_XOR) | PAL(BBO_OR));
        script(m, 2, 4, 8); m->goal_value = 7;
        m->reg[CELL(2, 1)] = 3; m->reg[CELL(2, 2)] = 6;
        sol_add(m, BBO_OR, CELL(1, 1), CELL(2, 1), CELL(2, 2), 0);
        sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0);
        sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
        break;
    case 8:  /* and: keep only shared stripes (6 & 12 = 4) */
        reset_row(m, 1, p_math | PAL(BBO_XOR) | PAL(BBO_OR) | PAL(BBO_AND));
        script(m, 1, 2, 4); m->goal_value = 4;
        m->reg[CELL(2, 1)] = 6; m->reg[CELL(2, 2)] = 12;
        sol_add(m, BBO_AND, CELL(1, 1), CELL(2, 1), CELL(2, 2), 0);
        sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0);
        sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
        break;
    case 9:  /* slli: shift bits left by 1 (x2, one colour up); bits past 128 are lost */
        reset_row(m, 1, p_math | PAL(BBO_XOR) | PAL(BBO_OR) | PAL(BBO_AND) | PAL(BBO_SLLI));
        script(m, 4, 1, 2); m->goal_value = 8;
        sol_add(m, BBO_LI, CELL(2, 1), 0, 0, 4);
        sol_add(m, BBO_SLLI, CELL(1, 1), CELL(2, 1), 0, 1);
        sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0);
        sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
        break;
    case 10: /* srli: shift bits right by 1 (/2, one colour down); bit 0 falls off (17 >> 1 = 8) */
        reset_row(m, 1, p_math | PAL(BBO_XOR) | PAL(BBO_OR) | PAL(BBO_AND) | PAL(BBO_SLLI) | PAL(BBO_SRLI));
        script(m, 16, 32, 64); m->goal_value = 8;
        m->reg[CELL(2, 1)] = 17;
        sol_add(m, BBO_SRLI, CELL(1, 1), CELL(2, 1), 0, 1);
        sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0);
        sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
        break;
    default: /* sub: subtract second cell from first (8 - 2 = 6) */
        reset_row(m, 1, p_base | PAL(BBO_XOR) | PAL(BBO_OR) | PAL(BBO_AND) | PAL(BBO_SLLI) | PAL(BBO_SRLI) | PAL(BBO_SUB));
        script(m, 8, 2, 4); m->goal_value = 6;
        sol_add(m, BBO_LI, CELL(2, 1), 0, 0, 8);
        sol_add(m, BBO_LI, CELL(2, 2), 0, 0, 2);
        sol_add(m, BBO_SUB, CELL(1, 1), CELL(2, 1), CELL(2, 2), 0);
        sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0);
        sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
        break;
    }
    m->par = m->nsol;
}

/* Generated levels: pick a recipe, write its solution from the cards that are actually waiting in the deck, then play
 * that solution on a scratch copy. A recipe is only kept if the copy wins on the very last step. */
enum { K_LINE = 0, K_TWO, K_SUM, K_DOUBLE, K_PTR, K_XOR, K_OR, K_AND, K_SLLI, K_SRLI, K_SUB, K_KINDS };
static MiniBub g_sim;

static u32 pick_run(MiniBub *m, u32 row, u32 used) {          /* a random start column with 3 free cells, or 99 */
    u32 starts[6], n = 0;
    for (u32 c = 0; c + 2 < BB_COLS; ++c) {
        u32 ok = 1;
        for (u32 k = 0; k < 3; ++k) { u32 cell = CELL(row, c + k); if (is_locked(m, cell) || ((used >> cell) & 1u)) ok = 0; }
        if (ok) starts[n++] = c;
    }
    return n ? starts[rnd(m, n)] : 99u;
}
static u32 pick_cell(MiniBub *m, u32 used, u32 not_row) {
    for (u32 t = 0; t < 64; ++t) {
        u32 c = rnd(m, BB_CELLS);
        if (!is_locked(m, c) && !((used >> c) & 1u) && c / BB_COLS != not_row) return c;
    }
    return 99u;
}
static void add_greys(MiniBub *m, u32 used, u32 count) {
    for (u32 k = 0; k < count; ++k) { u32 c = pick_cell(m, used, 99u); if (c < 99u) grey(m, c); }
}
static u32 verify(const MiniBub *m) {
    g_sim = *m;
    for (u32 i = 0; i < m->nsol; ++i) {
        const BbIns *s = &m->sol[i];
        if (!bb_exec(&g_sim, s->op, s->rd, s->rs1, s->rs2, s->imm)) return 0;
        if (g_sim.won && i + 1u < m->nsol) return 0;           /* it must not win early either */
    }
    return g_sim.won && g_sim.stars == 3u && g_sim.n == m->par;
}
static u32 try_kind(MiniBub *m, u32 kind, u32 extra) {
    u32 p0 = rnd(m, BB_ROWS), used = 0, st = 99u, r = p0;
    u32 pal = PAL(BBO_LI) | PAL(BBO_MV) | PAL(BBO_ADD) | PAL(BBO_XOR) | PAL(BBO_OR) |
              PAL(BBO_AND) | PAL(BBO_SLLI) | PAL(BBO_SRLI) | PAL(BBO_SUB) |
              (kind == K_PTR ? PAL(BBO_ADDI) : 0u);
    reset_row(m, p0, pal);
    m->mix_n = 2u + rnd(m, 3);
    u32 taken = 0;
    for (u32 k = 0; k < m->mix_n; ++k) {                       /* distinct powers of two, 1..64 */
        u32 e = rnd(m, 7);
        while ((taken >> e) & 1u) e = (e + 1u) % 7u;
        taken |= 1u << e; m->mix[k] = 1u << e;
    }
    fill_deck(m);
    u32 c0 = m->q[0], c1 = m->q[1];
    if (kind == K_TWO) {
        r = 1u + rnd(m, 3); m->reg[BB_PTR] = r;
        m->goal_value = c0; m->goal_n = 2;
        sol_add(m, BBO_LI, CELL(r, 0), 0, 0, (i32)c0); sol_add(m, BBO_MV, CELL(r, 1), CELL(r, 0), 0, 0);
        sol_add(m, BBO_MV, CELL(r, 4), CELL(r, 0), 0, 0); sol_add(m, BBO_MV, CELL(r, 5), CELL(r, 0), 0, 0);
        sol_add(m, BBO_MV, CELL(r, 2), CELL(r, 0), 0, 0); sol_add(m, BBO_MV, CELL(r, 6), CELL(r, 4), 0, 0);
        used = 0x77u << (r * BB_COLS);
    } else {
        i32 d = 0;
        if (kind == K_PTR) {
            d = rnd(m, 2) ? 1 : -1;
            r = (p0 + (u32)d) & 3u;
            if (p0 == 0) grey(m, 2); else { grey(m, CELL(p0, 2)); grey(m, CELL(p0, 5)); }   /* row p0 cannot hold three in a line */
        }
        st = pick_run(m, r, 0);
        if (st == 99u) return 0;
        u32 a = CELL(r, st), b = a + 1u, c = a + 2u;
        used = (1u << a) | (1u << b) | (1u << c);
        if (kind == K_LINE || kind == K_PTR) {
            if (kind == K_PTR) sol_add(m, BBO_ADDI, BB_PTR, BB_PTR, 0, d);
            m->goal_value = c0;
            sol_add(m, BBO_LI, a, 0, 0, (i32)c0);
        } else {
            u32 s1 = pick_cell(m, used, r);
            if (s1 == 99u) return 0;
            used |= 1u << s1;
            sol_add(m, BBO_LI, s1, 0, 0, (i32)c0);
            if (kind == K_SUM || kind == K_XOR || kind == K_OR || kind == K_SUB || kind == K_AND) {
                if (c0 == c1) return 0;
                u32 s2 = pick_cell(m, used, r);
                if (s2 == 99u) return 0;
                used |= 1u << s2;
                sol_add(m, BBO_LI, s2, 0, 0, (i32)c1);
                if (kind == K_SUM) {
                    sol_add(m, BBO_ADD, a, s1, s2, 0);
                    m->goal_value = c0 + c1;
                } else if (kind == K_XOR) {
                    sol_add(m, BBO_XOR, a, s1, s2, 0);
                    m->goal_value = c0 ^ c1;
                } else if (kind == K_OR) {
                    sol_add(m, BBO_OR, a, s1, s2, 0);
                    m->goal_value = c0 | c1;
                } else if (kind == K_SUB) {
                    u32 hi = c0 > c1 ? s1 : s2, lo = c0 > c1 ? s2 : s1;
                    sol_add(m, BBO_SUB, a, hi, lo, 0);
                    m->goal_value = c0 > c1 ? (c0 - c1) : (c1 - c0);
                } else {
                    u32 s3 = pick_cell(m, used, r);
                    if (s3 == 99u) return 0;
                    used |= 1u << s3;
                    sol_add(m, BBO_OR, s3, s1, s2, 0);
                    sol_add(m, BBO_AND, a, s3, s1, 0);
                    m->goal_value = c0;
                }
            } else if (kind == K_DOUBLE) {
                sol_add(m, BBO_ADD, a, s1, s1, 0);
                m->goal_value = c0 * 2u;
            } else if (kind == K_SLLI) {
                if (c0 > 64u) return 0;
                sol_add(m, BBO_SLLI, a, s1, 0, 1);
                m->goal_value = c0 << 1u;
            } else { /* K_SRLI */
                if (c0 < 2u) return 0;
                sol_add(m, BBO_SRLI, a, s1, 0, 1);
                m->goal_value = c0 >> 1u;
            }
        }
        sol_add(m, BBO_MV, b, a, 0, 0); sol_add(m, BBO_MV, c, a, 0, 0);
    }
    add_greys(m, used, extra);
    m->par = m->nsol;
    return verify(m);
}
static void level_generated(MiniBub *m) {
    u32 kind = rnd(m, K_KINDS);
    if (kind == m->last_kind) kind = (kind + 1u) % K_KINDS;
    u32 extra = 1u + rnd(m, 3) + (m->level - BB_LEVELS) / 6u;
    if (extra > 6u) extra = 6u;
    for (u32 t = 0; t < 36u; ++t) {
        if (try_kind(m, kind, t < 12u ? extra : 0u)) { m->last_kind = kind; return; }
        kind = (kind + 1u) % K_KINDS;
    }
    reset_row(m, 1, PAL(BBO_LI) | PAL(BBO_MV));               /* safe recipe: always verifies */
    script(m, 1, 2, 4);
    sol_add(m, BBO_LI, CELL(1, 1), 0, 0, 1); sol_add(m, BBO_MV, CELL(1, 2), CELL(1, 1), 0, 0); sol_add(m, BBO_MV, CELL(1, 3), CELL(1, 1), 0, 0);
    m->goal_value = 1; m->par = m->nsol; m->last_kind = K_LINE;
}

static void setup(MiniBub *m) {
    if (m->level < BB_LEVELS) level_fixed(m, m->level);
    else level_generated(m);
}
void bb_start(MiniBub *m, u32 level, u32 seed) {
    zero_bytes(m, (u32)sizeof *m);
    m->rng = seed ? seed : 0x9E3779B9u;
    m->last_kind = K_KINDS;
    m->level = level;
    setup(m);
}
void bb_next(MiniBub *m) {
    ++m->level;
    setup(m);
    push(m, BBE_NEXT, m->level, 0);
}

/* ---------- optional timed mode ---------- */
void bb_set_timed(MiniBub *m, u32 on) { m->timed = on ? 1u : 0u; m->deal_ms = 0; }
u32 bb_deal_pct(const MiniBub *m) { return m->deal_ms * 100u / BB_DEAL_MS; }
void bb_tick(MiniBub *m, u32 dt_ms) {
    if (!m->timed || m->won) return;
    if (dt_ms > BB_MAX_DT_MS) dt_ms = BB_MAX_DT_MS;
    m->deal_ms += dt_ms;
    if (m->deal_ms < BB_DEAL_MS) return;
    m->deal_ms = 0;
    u32 empty[BB_CELLS], n = 0;
    u32 rm = bb_row_mask(m);
    for (u32 c = 0; c < BB_CELLS; ++c) if (((rm >> (c / BB_COLS)) & 1u) && !is_locked(m, c) && m->reg[c] == 0) empty[n++] = c;
    if (!n) return;
    u32 c = empty[rnd(m, n)], v = take_card(m);
    m->reg[c] = v; ++m->deals;
    /* Preserve timed deals in earlier player snapshots so undo only reverts player instructions. */
    for (u32 s = 0; s < m->n; ++s) if (m->snap[s].reg[c] == 0) m->snap[s].reg[c] = v;
    push(m, BBE_DEAL, c, v);
    u32 hits = after_change(m);
    if (hits) for (u32 s = 0; s < m->n; ++s) m->snap[s].count += hits;
}

/* ---------- text ---------- */
static void reg(Buf *b, u32 r) { buf_c(b, 'x'); buf_i(b, (i32)r); }
void bb_fmt(Buf *b, const BbIns *s, u32 real) {
    switch (s->op) {
    case BBO_LI:
        if (real) { buf_s(b, "addi "); reg(b, s->rd); buf_s(b, ", x0, "); }
        else { buf_s(b, "li "); reg(b, s->rd); buf_s(b, ", "); }
        buf_i(b, s->imm);
        break;
    case BBO_MV:
        if (real) { buf_s(b, "addi "); reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", 0"); }
        else { buf_s(b, "mv "); reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); }
        break;
    case BBO_ADD:  buf_s(b, "add ");  reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); reg(b, s->rs2); break;
    case BBO_XOR:  buf_s(b, "xor ");  reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); reg(b, s->rs2); break;
    case BBO_OR:   buf_s(b, "or ");   reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); reg(b, s->rs2); break;
    case BBO_AND:  buf_s(b, "and ");  reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); reg(b, s->rs2); break;
    case BBO_SUB:  buf_s(b, "sub ");  reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); reg(b, s->rs2); break;
    case BBO_SLLI: buf_s(b, "slli "); reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); buf_i(b, s->imm); break;
    case BBO_SRLI: buf_s(b, "srli "); reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); buf_i(b, s->imm); break;
    case BBO_ADDI: buf_s(b, "addi "); reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); buf_i(b, s->imm); break;
    case BBO_LW:   buf_s(b, "lw ");   reg(b, s->rd); buf_s(b, ", 0(x5)"); break;
    case BBO_ANDI: buf_s(b, "andi "); reg(b, s->rd); buf_s(b, ", "); reg(b, s->rs1); buf_s(b, ", "); buf_i(b, s->imm); break;
    default: break;
    }
}

/* ---------- Issues #63, #88 & #89: Register Crush (C core, real RV32I strip, solver & replay) ---------- */
u32 bb_popcount8(u32 v) {
    v &= 0xFFu;
    u32 n = 0u;
    while (v) { n += v & 1u; v >>= 1u; }
    return n;
}

u32 bb_xor_word(u32 rd, u32 rs1, u32 rs2) {
    return ((rs2 & 31u) << 20) | ((rs1 & 31u) << 15) | (4u << 12) | ((rd & 31u) << 7) | 0x33u;
}

static u32 enc_r(u32 f7, u32 rs2, u32 rs1, u32 f3, u32 rd, u32 op) {
    return ((f7 & 0x7Fu) << 25) | ((rs2 & 31u) << 20) | ((rs1 & 31u) << 15)
         | ((f3 & 7u) << 12) | ((rd & 31u) << 7) | (op & 0x7Fu);
}
static u32 enc_i(i32 imm, u32 rs1, u32 f3, u32 rd, u32 op) {
    return (((u32)imm & 0xFFFu) << 20) | ((rs1 & 31u) << 15)
         | ((f3 & 7u) << 12) | ((rd & 31u) << 7) | (op & 0x7Fu);
}

u32 bb_encode_ins(const BbIns *s) {
    if (!s) return 0u;
    switch (s->op) {
    case BBO_ADD:  return enc_r(0x00u, s->rs2, s->rs1, 0u, s->rd, 0x33u);
    case BBO_SUB:  return enc_r(0x20u, s->rs2, s->rs1, 0u, s->rd, 0x33u);
    case BBO_XOR:  return enc_r(0x00u, s->rs2, s->rs1, 4u, s->rd, 0x33u);
    case BBO_OR:   return enc_r(0x00u, s->rs2, s->rs1, 6u, s->rd, 0x33u);
    case BBO_AND:  return enc_r(0x00u, s->rs2, s->rs1, 7u, s->rd, 0x33u);
    case BBO_LI:   return enc_i(s->imm, 0u, 0u, s->rd, 0x13u);
    case BBO_MV:   return enc_i(0, s->rs1, 0u, s->rd, 0x13u);
    case BBO_ADDI: return enc_i(s->imm, s->rs1, 0u, s->rd, 0x13u);
    case BBO_ANDI: return enc_i(s->imm, s->rs1, 7u, s->rd, 0x13u);
    case BBO_SLLI: return enc_r(0x00u, (u32)s->imm & 31u, s->rs1, 1u, s->rd, 0x13u);
    case BBO_SRLI: return enc_r(0x00u, (u32)s->imm & 31u, s->rs1, 5u, s->rd, 0x13u);
    case BBO_LW:   return enc_i(0, BB_PTR, 2u, s->rd, 0x03u);
    default:       return 0u;
    }
}

static void m3_emit(MiniBub *m, u8 op, u8 rd, u8 rs1, u8 rs2, i32 imm) {
    BbIns ins;
    ins.op = op; ins.rd = rd; ins.rs1 = rs1; ins.rs2 = rs2; ins.imm = imm;
    if (m->m3_strip_n < BB_M3_MAX_PROG) m->m3_strip[m->m3_strip_n++] = ins;
    if (m->n < BB_MAX_PROG) m->prog[m->n] = ins;
    m->n++;
}

static u32 m3_playable(const MiniBub *m, u32 c) {
    if (c == 0u || c >= BB_CELLS) return 0u;
    if ((m->locked >> c) & 1u) return 0u;
    if ((m->junk_mask >> c) & 1u) return 0u;
    return m->reg[c] != 0u;
}

static u32 m3_adjacent(u32 a, u32 b) {
    u32 ra = a / BB_COLS, ca = a % BB_COLS, rb = b / BB_COLS, cb = b % BB_COLS;
    u32 dr = ra > rb ? ra - rb : rb - ra;
    u32 dc = ca > cb ? ca - cb : cb - ca;
    return (dr + dc) == 1u;
}

/* Deterministic deck draw: from stage 6+, deals 2-bit striped values starting at 10%, rising slowly */
static u32 m3_deal_card(MiniBub *m) {
    static const u32 single_vals[6] = { 1u, 2u, 4u, 8u, 16u, 32u };
    static const u32 stripe_vals[6] = { 3u, 5u, 6u, 9u, 10u, 12u };
    u32 r = bb_rand(m);
    if (m->stage >= 6u) {
        u32 pct = 10u + (m->stage - 6u) * 2u;
        if (pct > 34u) pct = 34u;
        if ((r % 100u) < pct) return stripe_vals[(r >> 8) % 6u];
    }
    return single_vals[(r >> 4) % 6u];
}

static u32 m3_take_card(MiniBub *m) {
    u32 card = m->q[0];
    m->q[0] = m->q[1];
    m->q[1] = m->q[2];
    m->q[2] = m3_deal_card(m);
    m->deck_pos++;
    return card ? card : 1u;
}

static u32 m3_budget_for(u32 par, u32 diff) {
    if (par < 1u) par = 1u;
    /* #86 tolerances: Easy 4.0x, Normal 2.5x, Hard 1.2x */
    u32 b;
    if (diff == BBD_HARD)        b = (par * 12u + 9u) / 10u;
    else if (diff == BBD_NORMAL) b = (par * 25u + 9u) / 10u;
    else                         b = par * 4u;
    if (b < par + 1u) b = par + 1u;
    return b;
}

void bb_set_difficulty(MiniBub *m, u32 diff) {
    m->difficulty = diff <= BBD_HARD ? diff : BBD_NORMAL;
    if (m->full_board) {
        m->budget = m3_budget_for(m->par, m->difficulty);
        m->over_budget = (!m->won && !m->endless && m->moves >= m->budget) ? 1u : 0u;
    }
}

void bb_set_endless(MiniBub *m, u32 on) {
    m->endless = on ? 1u : 0u;
    if (m->endless) m->over_budget = 0u;
}

static u32 m3_scan_matches(const MiniBub *m, u32 *out_hmask, u32 *out_vmask,
                           u32 *out_runs, u32 *spawn_cell, u8 *spawn_pwr) {
    u32 hm = 0u, vm = 0u, runs = 0u;
    *spawn_cell = 0u; *spawn_pwr = BBP_NONE;

    /* Horizontal runs */
    for (u32 r = 0u; r < BB_ROWS; ++r) {
        u32 c = 0u;
        while (c < BB_COLS) {
            u32 idx = r * BB_COLS + c;
            if (!m3_playable(m, idx)) { ++c; continue; }
            u32 base = 0u, j = c;
            while (j < BB_COLS && m3_playable(m, r * BB_COLS + j)) {
                u32 v = m->reg[r * BB_COLS + j] & 0xFFu;
                if (v != BB_WILD) { if (!base) base = v; else if (v != base) break; }
                ++j;
            }
            u32 len = j - c;
            if (len >= 3u) {
                runs++;
                for (u32 k = c; k < j; ++k) hm |= (1u << (r * BB_COLS + k));
                if (len >= 5u && *spawn_pwr < BBP_RAINBOW) {
                    *spawn_cell = r * BB_COLS + c + len / 2u;
                    *spawn_pwr = BBP_RAINBOW;
                } else if (len == 4u && *spawn_pwr == BBP_NONE) {
                    *spawn_cell = r * BB_COLS + c + 1u;
                    *spawn_pwr = BBP_SHIFT;
                }
                c = j;
            } else ++c;
        }
    }

    /* Vertical runs */
    for (u32 c = 0u; c < BB_COLS; ++c) {
        u32 r = 0u;
        while (r < BB_ROWS) {
            u32 idx = r * BB_COLS + c;
            if (!m3_playable(m, idx)) { ++r; continue; }
            u32 base = 0u, j = r;
            while (j < BB_ROWS && m3_playable(m, j * BB_COLS + c)) {
                u32 v = m->reg[j * BB_COLS + c] & 0xFFu;
                if (v != BB_WILD) { if (!base) base = v; else if (v != base) break; }
                ++j;
            }
            u32 len = j - r;
            if (len >= 3u) {
                runs++;
                for (u32 k = r; k < j; ++k) vm |= (1u << (k * BB_COLS + c));
                if (len == 4u && *spawn_pwr == BBP_NONE) {
                    *spawn_cell = (r + 1u) * BB_COLS + c;
                    *spawn_pwr = BBP_SHIFT;
                }
                r = j;
            } else ++r;
        }
    }

    /* L/T shape intersection -> Mask Bomb (andi stripping one colour bit in 3x3) */
    u32 inter = hm & vm;
    if (inter) {
        for (u32 c = 1u; c < BB_CELLS; ++c) {
            if ((inter >> c) & 1u) { *spawn_cell = c; *spawn_pwr = BBP_MASK; break; }
        }
    }

    *out_hmask = hm;
    *out_vmask = vm;
    *out_runs = runs;
    return hm | vm;
}

static u32 m3_alu_result(u32 op, u32 dst_val, u32 src_val) {
    u32 a = dst_val & 0xFFu, b = src_val & 0xFFu;
    switch (op) {
    case BBO_XOR: return (a ^ b) & 0xFFu;
    case BBO_OR:  return (a | b) & 0xFFu;
    case BBO_AND: return (a & b) & 0xFFu;
    case BBO_ADD: return (a + b) & 0xFFu;
    case BBO_SUB: return (a - b) & 0xFFu;
    default:      return a;
    }
}

u32 bb_preview_op(const MiniBub *m, u32 op, u32 src_a, u32 dst_b) {
    if (!m || !m->full_board) return 0xFFFFFFFFu;
    if (!m3_playable(m, src_a) || !m3_playable(m, dst_b) || !m3_adjacent(src_a, dst_b)) return 0xFFFFFFFFu;
    if (!is_binop(op) || !((m->palette >> op) & 1u)) return 0xFFFFFFFFu;
    return m3_alu_result(op, m->reg[dst_b], m->reg[src_a]);
}

u32 bb_has_legal_move(const MiniBub *m) {
    if (!m->full_board) return 1u;
    u32 hm, vm, runs, sc; u8 sp;
    for (u32 c = 1u; c < BB_CELLS; ++c) {
        if (!m3_playable(m, c)) continue;
        u32 r = c / BB_COLS, col = c % BB_COLS;
        u32 nbrs[2], nn = 0u;
        if (col + 1u < BB_COLS) nbrs[nn++] = c + 1u;
        if (r + 1u < BB_ROWS)   nbrs[nn++] = c + BB_COLS;
        for (u32 k = 0u; k < nn; ++k) {
            u32 b = nbrs[k];
            if (!m3_playable(m, b)) continue;
            if (m->pwr[c] && m->pwr[b]) return 1u;
            if (m->reg[c] == BB_WILD || m->reg[b] == BB_WILD) return 1u;
            MiniBub tmp = *m;
            u32 t = tmp.reg[c]; tmp.reg[c] = tmp.reg[b]; tmp.reg[b] = t;
            if (m3_scan_matches(&tmp, &hm, &vm, &runs, &sc, &sp)) return 1u;
        }
    }
    return 0u;
}

u32 bb_near_miss_mask(const MiniBub *m) {
    if (!m || !m->full_board) return 0u;
    static const u32 ops[5] = { BBO_XOR, BBO_OR, BBO_AND, BBO_ADD, BBO_SUB };
    u32 glow = 0u;
    u32 hm, vm, runs, sc; u8 sp;
    MiniBub tmp = *m;
    for (u32 c = 1u; c < BB_CELLS; ++c) {
        if (!m3_playable(m, c)) continue;
        u32 r = c / BB_COLS, col = c % BB_COLS;
        u32 nbrs[4], nn = 0u;
        if (col + 1u < BB_COLS) nbrs[nn++] = c + 1u;
        if (col > 0u)           nbrs[nn++] = c - 1u;
        if (r + 1u < BB_ROWS)   nbrs[nn++] = c + BB_COLS;
        if (r > 0u)             nbrs[nn++] = c - BB_COLS;
        for (u32 k = 0u; k < nn; ++k) {
            u32 b = nbrs[k];
            if (!m3_playable(m, b)) continue;
            /* Swap check (only once per unordered pair) */
            if (c < b) {
                u32 tc = tmp.reg[c], tb = tmp.reg[b];
                tmp.reg[c] = tb; tmp.reg[b] = tc;
                if (m3_scan_matches(&tmp, &hm, &vm, &runs, &sc, &sp)) glow |= (1u << c) | (1u << b);
                tmp.reg[c] = tc; tmp.reg[b] = tb;
            }
            /* Op-drag check: drag c onto b */
            u32 orig_b = tmp.reg[b];
            for (u32 oi = 0u; oi < 5u; ++oi) {
                u32 op = ops[oi];
                if (!((m->palette >> op) & 1u)) continue;
                u32 nv = m3_alu_result(op, orig_b, tmp.reg[c]);
                if (nv == 0u || nv == orig_b) continue;
                tmp.reg[b] = nv;
                if (m3_scan_matches(&tmp, &hm, &vm, &runs, &sc, &sp)) glow |= (1u << c) | (1u << b);
                tmp.reg[b] = orig_b;
            }
        }
    }
    return glow;
}

static void m3_fill_board_no_matches(MiniBub *m, u32 emit_strip) {
    for (u32 c = 1u; c < BB_CELLS; ++c) {
        if (((m->locked >> c) & 1u) || ((m->junk_mask >> c) & 1u)) {
            m->reg[c] = 0u;
            m->pwr[c] = BBP_NONE;
            continue;
        }
        u32 r = c / BB_COLS, col = c % BB_COLS;
        u32 pick = m3_deal_card(m);
        static const u32 fallbacks[6] = { 1u, 2u, 4u, 8u, 16u, 32u };
        for (u32 tries = 0u; tries < 6u; ++tries) {
            u32 bad = 0u;
            if (col >= 2u && m->reg[c - 1u] == pick && m->reg[c - 2u] == pick) bad = 1u;
            if (r >= 2u && m->reg[c - BB_COLS] == pick && m->reg[c - 2u * BB_COLS] == pick) bad = 1u;
            if (!bad) break;
            pick = fallbacks[(tries + 1u) % 6u];
        }
        if ((m->stuck_mask >> c) & 1u) pick |= 0x80u;
        m->reg[c] = pick;
        m->pwr[c] = BBP_NONE;
        if (emit_strip) m3_emit(m, BBO_LI, (u8)c, 0u, 0u, (i32)pick);
    }
    m->reg[0] = 0u;
    /* Guarantee at least one legal swap exists */
    if (!bb_has_legal_move(m)) {
        if (m3_playable(m, 9u) && m3_playable(m, 10u) && m3_playable(m, 11u) && m3_playable(m, 12u)) {
            u32 v = m->reg[9] & 0x7Fu;
            if (!v) v = 1u;
            m->reg[9]  = v;
            m->reg[10] = v;
            m->reg[11] = (v == 1u) ? 2u : 1u;
            m->reg[12] = v;
            if (emit_strip) {
                m3_emit(m, BBO_LI, 9u, 0u, 0u, (i32)m->reg[9]);
                m3_emit(m, BBO_LI, 10u, 0u, 0u, (i32)m->reg[10]);
                m3_emit(m, BBO_LI, 11u, 0u, 0u, (i32)m->reg[11]);
                m3_emit(m, BBO_LI, 12u, 0u, 0u, (i32)m->reg[12]);
            }
        }
    }
}

static void m3_check_win(MiniBub *m) {
    if (m->won || m->endless) return;
    u32 ok = 0u;
    if (m->goal_kind == BBG_LINES || m->goal_kind == BBG_FEWEST) {
        ok = (m->goal_count >= m->goal_n && m->n > 0u);
    } else if (m->goal_kind == BBG_JUNK) {
        ok = (m->junk_mask == 0u && m->stuck_mask == 0u && m->n > 0u);
    } else if (m->goal_kind == BBG_TARGET_REG) {
        ok = (m->goal_reg < BB_CELLS && m->reg[m->goal_reg] == m->goal_value);
    } else if (m->goal_kind == BBG_BUILD_VAL) {
        ok = (m->build_count >= m->goal_n && m->n > 0u);
    } else if (m->goal_kind == BBG_SCORE) {
        ok = (m->score >= m->goal_n && m->n > 0u);
    }
    if (ok) {
        m->won = 1u;
        m->over_budget = 0u;
        m->stars = bb_stars_for(m->moves ? m->moves : m->n, m->par ? m->par : 1u);
        ++m->clears;
        push(m, BBE_MATCH, m->stars, m->moves);
    } else if (m->budget && m->moves >= m->budget) {
        m->over_budget = 1u;
    }
}

static void m3_refill_lw(MiniBub *m, u32 mask) {
    u32 cnt = 0u;
    for (u32 c = 1u; c < BB_CELLS; ++c) {
        if (!((mask >> c) & 1u)) continue;
        if (((m->locked >> c) & 1u) || ((m->junk_mask >> c) & 1u)) continue;
        if (m->reg[c] == 0u) {
            u32 card = m3_take_card(m);
            m->reg[c] = card;
            m3_emit(m, BBO_LW, (u8)c, BB_PTR, 0u, (i32)card);
            cnt++;
        }
    }
    if (cnt) {
        m->refill_mask = mask;
        push(m, BBE_REFILL, mask, cnt);
    }
}

/* Execute a single special power-up at cell c, emitting its real RV32I instructions */
static void m3_trigger_special(MiniBub *m, u32 c, u8 pwr, u32 *extra_clear) {
    if (pwr == BBP_SHIFT) {
        /* Match-4 special: slli xk, xk, 1 across the whole row */
        u32 row = c / BB_COLS;
        for (u32 col = 0u; col < BB_COLS; ++col) {
            u32 k = row * BB_COLS + col;
            if (m3_playable(m, k) && k != c) {
                u32 nv = (m->reg[k] << 1u) & 0xFFu;
                m->reg[k] = nv;
                m3_emit(m, BBO_SLLI, (u8)k, (u8)k, 0u, 1);
                if (nv == 0u) *extra_clear |= (1u << k);
            }
        }
    } else if (pwr == BBP_MASK) {
        /* L/T special: andi mask stripping one colour bit (lowest set bit) from 3x3 area */
        u32 row = c / BB_COLS, col = c % BB_COLS;
        u32 v = m->reg[c] & 0xFFu;
        u32 strip_bit = v ? (v & (0u - v)) : 1u;
        u32 imm_mask = (~strip_bit) & 0xFFu;
        /* Also strip stuck bit 0x80 if any 3x3 cell has stuck_mask */
        for (i32 dr = -1; dr <= 1; ++dr) {
            for (i32 dc = -1; dc <= 1; ++dc) {
                i32 nr = (i32)row + dr, nc = (i32)col + dc;
                if (nr < 0 || nr >= (i32)BB_ROWS || nc < 0 || nc >= (i32)BB_COLS) continue;
                u32 k = (u32)nr * BB_COLS + (u32)nc;
                if ((m->stuck_mask >> k) & 1u) {
                    m->stuck_mask &= ~(1u << k);
                    imm_mask &= 0x7Fu;
                    push(m, BBE_STUCK_CLEAR, k, 0u);
                }
            }
        }
        for (i32 dr = -1; dr <= 1; ++dr) {
            for (i32 dc = -1; dc <= 1; ++dc) {
                i32 nr = (i32)row + dr, nc = (i32)col + dc;
                if (nr < 0 || nr >= (i32)BB_ROWS || nc < 0 || nc >= (i32)BB_COLS) continue;
                u32 k = (u32)nr * BB_COLS + (u32)nc;
                if (!m3_playable(m, k)) continue;
                u32 nv = m->reg[k] & imm_mask;
                m->reg[k] = nv;
                m3_emit(m, BBO_ANDI, (u8)k, (u8)k, 0u, (i32)imm_mask);
                if (nv == 0u) *extra_clear |= (1u << k);
            }
        }
    }
}

static u32 after_change_full(MiniBub *m) {
    u32 total_hits = 0u;
    m->cascade_depth = 0u;

    for (u32 depth = 0u; depth < BB_MAX_CASCADE; ++depth) {
        u32 hm = 0u, vm = 0u, runs = 0u, sc = 0u;
        u8 sp = BBP_NONE;
        u32 mask = m3_scan_matches(m, &hm, &vm, &runs, &sc, &sp);
        if (!mask) break;

        /* Trigger any power-ups included in mask */
        u32 extra_clear = 0u;
        for (u32 c = 1u; c < BB_CELLS; ++c) {
            if (!((mask >> c) & 1u)) continue;
            if (m->pwr[c] != BBP_NONE) {
                u8 pw = m->pwr[c];
                m->pwr[c] = BBP_NONE;
                m3_trigger_special(m, c, pw, &extra_clear);
            }
        }
        mask |= (extra_clear & ~m->locked & ~1u);

        /* Clear corrupted junk cells orthogonally adjacent to any popped cell */
        u32 junk_cleared = 0u;
        for (u32 c = 1u; c < BB_CELLS; ++c) {
            if (!((m->junk_mask >> c) & 1u)) continue;
            u32 r = c / BB_COLS, col = c % BB_COLS;
            if ((col > 0u && ((mask >> (c - 1u)) & 1u)) ||
                (col + 1u < BB_COLS && ((mask >> (c + 1u)) & 1u)) ||
                (r > 0u && ((mask >> (c - BB_COLS)) & 1u)) ||
                (r + 1u < BB_ROWS && ((mask >> (c + BB_COLS)) & 1u))) {
                junk_cleared |= (1u << c);
            }
        }
        m->junk_mask &= ~junk_cleared;

        /* Score popped cells (striped bubbles pay popcount times single-bubble score!) */
        u32 step_pts = 0u;
        for (u32 c = 1u; c < BB_CELLS; ++c) {
            if ((mask >> c) & 1u) {
                u32 v = m->reg[c] & 0xFFu;
                u32 pc = bb_popcount8(v);
                if (pc < 1u) pc = 1u;
                step_pts += pc * 100u * (depth + 1u);
                if (m->goal_kind == BBG_BUILD_VAL && v == m->goal_value) m->build_count++;
                if ((m->stuck_mask >> c) & 1u) {
                    m->stuck_mask &= ~(1u << c);
                    push(m, BBE_STUCK_CLEAR, c, 0u);
                }
                if (m->reg[c] != 0u) {
                    m->reg[c] = 0u;
                    m3_emit(m, BBO_LI, (u8)c, 0u, 0u, 0);
                }
                m->pwr[c] = BBP_NONE;
            }
        }
        m->score += step_pts;

        /* Spawn earned special instruction at center/intersection */
        if (sp != BBP_NONE && sc > 0u && sc < BB_CELLS) {
            m->pwr[sc] = sp;
            u32 sv = (sp == BBP_RAINBOW) ? BB_WILD : 4u;
            m->reg[sc] = sv;
            m3_emit(m, BBO_LI, (u8)sc, 0u, 0u, (i32)sv);
            push(m, BBE_POWERUP, sc, sp);
        }

        m->goal_count += runs;
        total_hits += runs;
        m->cascade_depth = depth + 1u;
        if (m->cascade_depth >= 2u && m->row_charges < 3u) m->row_charges++;
        if (m->cascade_depth >= 2u && m->op_charges < 4u) m->op_charges++;
        push(m, depth == 0u ? BBE_POP : BBE_CASCADE, mask, depth == 0u ? runs : m->cascade_depth);
        m3_refill_lw(m, mask | junk_cleared);
    }

    m3_check_win(m);

    /* Free stall reshuffle if no legal move remains */
    if (!m->won && !bb_has_legal_move(m)) {
        m3_fill_board_no_matches(m, 1u);
        m->reshuffles++;
        push(m, BBE_RESHUFFLE, m->reshuffles, 0u);
    }
    return total_hits;
}

static void m3_init_board(MiniBub *m, u32 stage, u32 seed) {
    u32 keep_diff = m->difficulty <= BBD_HARD ? m->difficulty : BBD_NORMAL;
    u32 keep_endless = m->endless ? 1u : 0u;
    zero_bytes(m, (u32)sizeof *m);
    m->difficulty = keep_diff;
    m->endless = keep_endless;
    m->stage = stage;
    m->seed0 = seed ? seed : 0x9E3779B9u;
    m->rng = m->seed0;
    m->level = BB_LEVELS + stage;
    m->full_board = 1u;
    m->locked = 1u; /* x0 is always grounded to 0 */
    m->row_charges = 1u;
    m->op_charges = 3u;

    /* Progressive op unlocks every ~4 stages, with xor + swap + slli from stage 0 */
    m->palette = (1u << BBO_SWAP) | (1u << BBO_XOR) | (1u << BBO_SLLI) | (1u << BBO_LW);
    if (stage >= 1u || (stage % 4u) == 1u) m->palette |= (1u << BBO_AND) | (1u << BBO_ANDI);
    if (stage >= 4u)  m->palette |= (1u << BBO_OR);
    if (stage >= 8u)  m->palette |= (1u << BBO_ADD) | (1u << BBO_SRLI);
    if (stage >= 12u) m->palette |= (1u << BBO_SUB);
    if (stage >= 16u) m->palette |= (1u << BBO_MV) | (1u << BBO_ADDI);

    /* Deterministic next-3 lw deck */
    m->q[0] = m3_deal_card(m);
    m->q[1] = m3_deal_card(m);
    m->q[2] = m3_deal_card(m);

    /* Rotating goals across stages */
    u32 kind = stage % 4u;
    if (kind == 0u) {
        m->goal_kind = BBG_LINES;
        m->goal_n = 2u + (stage / 16u);
        if (m->goal_n > 5u) m->goal_n = 5u;
        m->goal_value = 0u;
        m->par = m->goal_n * 2u;
    } else if (kind == 1u) {
        m->goal_kind = BBG_JUNK;
        m->junk_mask = (1u << 10u) | (1u << 13u);
        if (stage >= 5u) m->stuck_mask = (1u << 18u) | (1u << 21u);
        else             m->junk_mask |= (1u << 18u) | (1u << 21u);
        m->goal_n = 4u;
        m->par = 6u;
    } else if (kind == 2u) {
        static const u32 bvals[4] = { 3u, 6u, 5u, 12u };
        m->goal_kind = BBG_BUILD_VAL;
        m->goal_value = bvals[(stage / 4u) % 4u];
        m->goal_n = 2u;
        m->par = 4u;
    } else {
        m->goal_kind = BBG_SCORE;
        m->goal_n = 700u + (stage / 4u) * 200u;
        if (m->goal_n > 2500u) m->goal_n = 2500u;
        m->goal_value = 0u;
        m->par = 4u;
    }

    m3_fill_board_no_matches(m, 0u);
    m->budget = m3_budget_for(m->par, m->difficulty);
}

/* Compact snapshot for 0-stack C solver */
typedef struct {
    u32 reg[BB_CELLS];
    u8  pwr[BB_CELLS];
    u32 q[BB_NEXT];
    u32 rng, deck_pos, junk_mask, stuck_mask, goal_count, build_count, score, row_charges, op_charges, moves, won;
} M3Compact;

static void m3_save_compact(const MiniBub *m, M3Compact *s) {
    for (u32 i = 0u; i < BB_CELLS; ++i) { s->reg[i] = m->reg[i]; s->pwr[i] = m->pwr[i]; }
    for (u32 i = 0u; i < BB_NEXT; ++i) s->q[i] = m->q[i];
    s->rng = m->rng; s->deck_pos = m->deck_pos;
    s->junk_mask = m->junk_mask; s->stuck_mask = m->stuck_mask;
    s->goal_count = m->goal_count; s->build_count = m->build_count;
    s->score = m->score; s->row_charges = m->row_charges; s->op_charges = m->op_charges;
    s->moves = m->moves; s->won = m->won;
}

static void m3_load_compact(MiniBub *m, const M3Compact *s) {
    for (u32 i = 0u; i < BB_CELLS; ++i) { m->reg[i] = s->reg[i]; m->pwr[i] = s->pwr[i]; }
    for (u32 i = 0u; i < BB_NEXT; ++i) m->q[i] = s->q[i];
    m->rng = s->rng; m->deck_pos = s->deck_pos;
    m->junk_mask = s->junk_mask; m->stuck_mask = s->stuck_mask;
    m->goal_count = s->goal_count; m->build_count = s->build_count;
    m->score = s->score; m->row_charges = s->row_charges; m->op_charges = s->op_charges;
    m->moves = s->moves; m->won = s->won;
    m->q_head = 0u; m->q_n = 0u; m->m3_strip_n = 0u; m->n = 0u; m->over_budget = 0u;
}

static i32 m3_eval_state(const MiniBub *m) {
    if (m->won) return 1000000 - (i32)m->moves * 100;
    i32 sc = (i32)m->score / 10;
    if (m->goal_kind == BBG_LINES || m->goal_kind == BBG_FEWEST) {
        sc += (i32)m->goal_count * 4000;
    } else if (m->goal_kind == BBG_JUNK) {
        u32 rem = bb_popcount8(m->junk_mask & 0xFFu) + bb_popcount8((m->junk_mask >> 8) & 0xFFu)
                + bb_popcount8((m->junk_mask >> 16) & 0xFFu) + bb_popcount8((m->junk_mask >> 24) & 0xFFu)
                + bb_popcount8(m->stuck_mask & 0xFFu) + bb_popcount8((m->stuck_mask >> 8) & 0xFFu)
                + bb_popcount8((m->stuck_mask >> 16) & 0xFFu) + bb_popcount8((m->stuck_mask >> 24) & 0xFFu);
        sc += (i32)(16u - rem) * 4000;
    } else if (m->goal_kind == BBG_BUILD_VAL) {
        u32 on_board = 0u;
        for (u32 c = 1u; c < BB_CELLS; ++c) if (m->reg[c] == m->goal_value) on_board++;
        sc += (i32)m->build_count * 8000 + (i32)on_board * 1200;
    } else if (m->goal_kind == BBG_SCORE) {
        sc += (i32)m->score * 4;
    }
    return sc;
}

static u32 pack_move(u32 kind, u32 op, u32 a, u32 b) {
    return ((kind & 3u) << 16) | ((op & 15u) << 12) | ((a & 63u) << 6) | (b & 63u);
}

static MiniBub g_sol_sim;

static u32 m3_best_single_move(const MiniBub *src, M3Compact *out_next, u32 *out_won) {
    M3Compact base;
    m3_save_compact(src, &base);
    g_sol_sim = *src;
    g_sol_sim.endless = 0u;
    g_sol_sim.budget = 0u;

    i32 best_sc = -10000000;
    u32 best_mv = 0u;
    M3Compact best_st = base;
    u32 won_flag = 0u;
    static const u32 ops[5] = { BBO_XOR, BBO_OR, BBO_AND, BBO_ADD, BBO_SUB };

    /* 1. Try all adjacent swaps */
    for (u32 c = 1u; c < BB_CELLS; ++c) {
        if (!m3_playable(src, c)) continue;
        u32 r = c / BB_COLS, col = c % BB_COLS;
        u32 nbrs[2], nn = 0u;
        if (col + 1u < BB_COLS) nbrs[nn++] = c + 1u;
        if (r + 1u < BB_ROWS)   nbrs[nn++] = c + BB_COLS;
        for (u32 k = 0u; k < nn; ++k) {
            u32 b = nbrs[k];
            if (!m3_playable(src, b)) continue;
            m3_load_compact(&g_sol_sim, &base);
            if (bb_exec_swap(&g_sol_sim, c, b)) {
                i32 sc = m3_eval_state(&g_sol_sim);
                if (sc > best_sc) {
                    best_sc = sc;
                    best_mv = pack_move(0u, BBO_SWAP, c, b);
                    m3_save_compact(&g_sol_sim, &best_st);
                    won_flag = g_sol_sim.won;
                    if (won_flag) goto done;
                }
            }
        }
    }

    /* 2. Try unlocked op-drags on adjacent pairs */
    for (u32 c = 1u; c < BB_CELLS; ++c) {
        if (!m3_playable(src, c)) continue;
        u32 r = c / BB_COLS, col = c % BB_COLS;
        u32 nbrs[4], nn = 0u;
        if (col + 1u < BB_COLS) nbrs[nn++] = c + 1u;
        if (col > 0u)           nbrs[nn++] = c - 1u;
        if (r + 1u < BB_ROWS)   nbrs[nn++] = c + BB_COLS;
        if (r > 0u)             nbrs[nn++] = c - BB_COLS;
        for (u32 k = 0u; k < nn; ++k) {
            u32 b = nbrs[k];
            if (!m3_playable(src, b)) continue;
            for (u32 oi = 0u; oi < 5u; ++oi) {
                u32 op = ops[oi];
                if (!((src->palette >> op) & 1u)) continue;
                u32 nv = m3_alu_result(op, src->reg[b], src->reg[c]);
                if (nv == src->reg[b]) continue;
                /* Filter to useful op-drags: clears stuck bit, builds goal_value, or creates match */
                u32 useful = ((op == BBO_AND) && ((src->stuck_mask >> b) & 1u))
                          || (src->goal_kind == BBG_BUILD_VAL && nv == src->goal_value);
                if (!useful) {
                    m3_load_compact(&g_sol_sim, &base);
                    g_sol_sim.reg[b] = nv;
                    u32 hm, vm, runs, sc_c; u8 sp;
                    if (nv && m3_scan_matches(&g_sol_sim, &hm, &vm, &runs, &sc_c, &sp)) useful = 1u;
                }
                if (!useful) continue;
                m3_load_compact(&g_sol_sim, &base);
                if (bb_exec_op_drag(&g_sol_sim, op, c, b)) {
                    i32 sc = m3_eval_state(&g_sol_sim);
                    if (sc > best_sc) {
                        best_sc = sc;
                        best_mv = pack_move(1u, op, c, b);
                        m3_save_compact(&g_sol_sim, &best_st);
                        won_flag = g_sol_sim.won;
                        if (won_flag) goto done;
                    }
                }
            }
        }
    }

    /* 3. Try row ops if charge available */
    if (src->row_charges > 0u) {
        for (u32 row = 0u; row < BB_ROWS; ++row) {
            for (u32 sr = 0u; sr < 2u; ++sr) {
                if (sr == 1u && !((src->palette >> BBO_SRLI) & 1u)) continue;
                m3_load_compact(&g_sol_sim, &base);
                if (bb_exec_row_op(&g_sol_sim, row, sr)) {
                    i32 sc = m3_eval_state(&g_sol_sim);
                    if (sc > best_sc) {
                        best_sc = sc;
                        best_mv = pack_move(2u, sr ? BBO_SRLI : BBO_SLLI, row, 0u);
                        m3_save_compact(&g_sol_sim, &best_st);
                        won_flag = g_sol_sim.won;
                        if (won_flag) goto done;
                    }
                }
            }
        }
    }

done:
    if (out_next) *out_next = best_st;
    if (out_won) *out_won = won_flag;
    return best_mv;
}

u32 bb_solve_match3(MiniBub *m) {
    if (!m || !m->full_board) return 0u;
    MiniBub work = *m;
    work.endless = 0u;
    work.budget = 0u;
    m->m3_sol_n = 0u;

    for (u32 step = 0u; step < BB_M3_MAX_SOL; ++step) {
        M3Compact nxt;
        u32 won = 0u;
        u32 mv = m3_best_single_move(&work, &nxt, &won);
        if (!mv) break;
        m->m3_sol_move[m->m3_sol_n++] = mv;
        m3_load_compact(&work, &nxt);
        if (won) {
            m->par = m->m3_sol_n;
            m->budget = m3_budget_for(m->par, m->difficulty);
            return 1u;
        }
    }
    return 0u;
}

u32 bb_crush_hint(const MiniBub *m) {
    if (!m || !m->full_board || m->won) return 0u;
    if (m->moves < m->m3_sol_n && m->moves == 0u) return m->m3_sol_move[0];
    return m3_best_single_move(m, 0, 0);
}

void bb_start_match3(MiniBub *m, u32 stage, u32 seed) {
    m3_init_board(m, stage, seed);
    /* Run bounded solver to prove par <= budget at Hard; if a rare seed needs >16 moves, adjust goal_n to solved progress */
    if (!bb_solve_match3(m)) {
        m->par = m->m3_sol_n ? m->m3_sol_n : 6u;
        m->budget = m3_budget_for(m->par, m->difficulty);
    }
}

u32 bb_exec_swap(MiniBub *m, u32 a, u32 b) {
    if (!m->full_board || m->won) { push(m, BBE_REJECT, BBR_WON, a); return 0u; }
    if (!m3_playable(m, a) || !m3_playable(m, b) || a == b) { push(m, BBE_REJECT, BBR_LOCKED, a); return 0u; }
    if (!m3_adjacent(a, b)) { push(m, BBE_REJECT, BBR_ARGS, b); return 0u; }

    /* Real RV32I xor-swap: xor a,a,b; xor b,a,b; xor a,a,b */
    m->reg[a] ^= m->reg[b];
    m->reg[b] ^= m->reg[a];
    m->reg[a] ^= m->reg[b];
    u8 tp = m->pwr[a]; m->pwr[a] = m->pwr[b]; m->pwr[b] = tp;

    m3_emit(m, BBO_XOR, (u8)a, (u8)a, (u8)b, 0);
    m3_emit(m, BBO_XOR, (u8)b, (u8)a, (u8)b, 0);
    m3_emit(m, BBO_XOR, (u8)a, (u8)a, (u8)b, 0);
    m->moves++;
    push(m, BBE_EXEC, BBO_SWAP, a | (b << 8));

    /* Special + Special combo or Rainbow wildcard swap */
    if ((m->pwr[a] != BBP_NONE && m->pwr[b] != BBP_NONE) ||
        m->reg[a] == BB_WILD || m->reg[b] == BB_WILD) {
        u8 pa = m->pwr[a], pb = m->pwr[b];
        u32 clr = 0u;
        if (pa != BBP_NONE && pb != BBP_NONE) {
            /* Run BOTH special instructions! */
            m->pwr[a] = BBP_NONE; m->pwr[b] = BBP_NONE;
            m3_trigger_special(m, a, pa, &clr);
            m3_trigger_special(m, b, pb, &clr);
            clr |= (1u << a) | (1u << b);
        }
        if (m->reg[a] == BB_WILD || m->reg[b] == BB_WILD) {
            u32 target_val = (m->reg[a] == BB_WILD) ? m->reg[b] : m->reg[a];
            clr |= (1u << a) | (1u << b);
            for (u32 c = 1u; c < BB_CELLS; ++c) {
                if (m3_playable(m, c) && (target_val == BB_WILD || m->reg[c] == target_val)) {
                    clr |= (1u << c);
                }
            }
        }
        if (clr) {
            u32 pts = 0u;
            for (u32 c = 1u; c < BB_CELLS; ++c) {
                if ((clr >> c) & 1u) {
                    u32 v = m->reg[c] & 0xFFu;
                    pts += (bb_popcount8(v) ? bb_popcount8(v) : 1u) * 100u;
                    if (m->goal_kind == BBG_BUILD_VAL && v == m->goal_value) m->build_count++;
                    if (m->reg[c] != 0u) {
                        m->reg[c] = 0u;
                        m3_emit(m, BBO_LI, (u8)c, 0u, 0u, 0);
                    }
                    m->pwr[c] = BBP_NONE;
                }
            }
            m->score += pts;
            m->goal_count++;
            push(m, BBE_POP, clr, 1u);
            m3_refill_lw(m, clr);
        }
    }

    after_change_full(m);
    return 1u;
}

u32 bb_exec_op_drag(MiniBub *m, u32 op, u32 src_a, u32 dst_b) {
    if (!m->full_board || m->won) { push(m, BBE_REJECT, BBR_WON, dst_b); return 0u; }
    if (!is_binop(op) || !((m->palette >> op) & 1u)) { push(m, BBE_REJECT, BBR_OP, op); return 0u; }
    if (m->op_charges == 0u) { push(m, BBE_REJECT, BBR_NO_CHARGE, dst_b); return 0u; }
    if (!m3_playable(m, src_a) || !m3_playable(m, dst_b) || !m3_adjacent(src_a, dst_b)) {
        push(m, BBE_REJECT, BBR_ARGS, dst_b);
        return 0u;
    }

    m->op_charges--;
    u32 nv = m3_alu_result(op, m->reg[dst_b], m->reg[src_a]);
    m->reg[dst_b] = nv;
    m3_emit(m, (u8)op, (u8)dst_b, (u8)dst_b, (u8)src_a, 0);
    m->moves++;
    push(m, BBE_EXEC, op, src_a | (dst_b << 8));

    /* Stuck-at-1 bit cleared when AND strips bit 7 (0x80) */
    if (op == BBO_AND && ((m->stuck_mask >> dst_b) & 1u) && ((nv & 0x80u) == 0u)) {
        m->stuck_mask &= ~(1u << dst_b);
        push(m, BBE_STUCK_CLEAR, dst_b, 0u);
    }

    /* Count built target value immediately if it matches */
    if (m->goal_kind == BBG_BUILD_VAL && nv == m->goal_value) m->build_count++;

    if (nv == 0u) {
        m->pwr[dst_b] = BBP_NONE;
        m3_refill_lw(m, 1u << dst_b);
    }

    after_change_full(m);
    return 1u;
}

u32 bb_exec_row_op(MiniBub *m, u32 row, u32 is_srli) {
    if (!m->full_board || m->won) { push(m, BBE_REJECT, BBR_WON, row); return 0u; }
    if (row >= BB_ROWS) { push(m, BBE_REJECT, BBR_ARGS, row); return 0u; }
    u32 op = is_srli ? BBO_SRLI : BBO_SLLI;
    if (!((m->palette >> op) & 1u)) { push(m, BBE_REJECT, BBR_OP, op); return 0u; }
    if (m->row_charges == 0u) { push(m, BBE_REJECT, BBR_NO_CHARGE, row); return 0u; }

    m->row_charges--;
    m->moves++;
    u32 refill = 0u;
    for (u32 col = 0u; col < BB_COLS; ++col) {
        u32 k = row * BB_COLS + col;
        if (!m3_playable(m, k)) continue;
        u32 nv = is_srli ? ((m->reg[k] & 0xFFu) >> 1u) : ((m->reg[k] << 1u) & 0xFFu);
        m->reg[k] = nv;
        m3_emit(m, (u8)op, (u8)k, (u8)k, 0u, 1);
        if (m->goal_kind == BBG_BUILD_VAL && nv == m->goal_value) m->build_count++;
        if (nv == 0u) {
            m->pwr[k] = BBP_NONE;
            refill |= (1u << k);
        }
    }
    push(m, BBE_ROW_OP, row, op);
    if (refill) m3_refill_lw(m, refill);
    after_change_full(m);
    return 1u;
}


u32 bb_exec_cell_shift(MiniBub *m, u32 cell, u32 is_srli) {
    if (!m->full_board || m->won) { push(m, BBE_REJECT, BBR_WON, cell); return 0u; }
    if (!m3_playable(m, cell)) { push(m, BBE_REJECT, BBR_LOCKED, cell); return 0u; }
    u32 op = is_srli ? BBO_SRLI : BBO_SLLI;
    if (!((m->palette >> op) & 1u)) { push(m, BBE_REJECT, BBR_OP, op); return 0u; }
    if (m->op_charges == 0u) { push(m, BBE_REJECT, BBR_NO_CHARGE, cell); return 0u; }

    m->op_charges--;
    m->moves++;
    u32 nv = is_srli ? ((m->reg[cell] & 0xFFu) >> 1u) : ((m->reg[cell] << 1u) & 0xFFu);
    m->reg[cell] = nv;
    m3_emit(m, (u8)op, (u8)cell, (u8)cell, 0u, 1);
    push(m, BBE_EXEC, op, cell);
    if (m->goal_kind == BBG_BUILD_VAL && nv == m->goal_value) m->build_count++;
    if (nv == 0u) {
        m->pwr[cell] = BBP_NONE;
        m3_refill_lw(m, 1u << cell);
    }
    after_change_full(m);
    return 1u;
}

/* Replay a recorded RV32I program strip on a fresh board from (stage, seed) and verify identical reg[0..31] */
u32 bb_replay_verify(u32 stage, u32 seed, const BbIns *strip, u32 n, const u32 *expected_reg) {
    if (!strip || !expected_reg) return 0u;
    MiniBub r;
    zero_bytes(&r, (u32)sizeof r);
    m3_init_board(&r, stage, seed);
    for (u32 i = 0u; i < n; ++i) {
        const BbIns *s = &strip[i];
        u32 rd = s->rd & 31u, rs1 = s->rs1 & 31u, rs2 = s->rs2 & 31u;
        u32 res = 0u;
        switch (s->op) {
        case BBO_XOR:  res = (r.reg[rs1] ^ r.reg[rs2]) & 0xFFu; break;
        case BBO_OR:   res = (r.reg[rs1] | r.reg[rs2]) & 0xFFu; break;
        case BBO_AND:  res = (r.reg[rs1] & r.reg[rs2]) & 0xFFu; break;
        case BBO_ADD:  res = (r.reg[rs1] + r.reg[rs2]) & 0xFFu; break;
        case BBO_SUB:  res = (r.reg[rs1] - r.reg[rs2]) & 0xFFu; break;
        case BBO_LI:   res = (u32)s->imm & 0xFFu; break;
        case BBO_MV:   res = r.reg[rs1] & 0xFFu; break;
        case BBO_ADDI: res = (r.reg[rs1] + (u32)s->imm) & 0xFFu; break;
        case BBO_ANDI: res = (r.reg[rs1] & (u32)s->imm) & 0xFFu; break;
        case BBO_SLLI: res = (r.reg[rs1] << ((u32)s->imm & 31u)) & 0xFFu; break;
        case BBO_SRLI: res = ((r.reg[rs1] & 0xFFu) >> ((u32)s->imm & 31u)) & 0xFFu; break;
        case BBO_LW:   res = m3_take_card(&r); break;
        default:       continue;
        }
        if (rd != 0u) r.reg[rd] = res;
        r.reg[0] = 0u;
    }
    for (u32 c = 0u; c < BB_CELLS; ++c) {
        if (r.reg[c] != expected_reg[c]) return 0u;
    }
    return 1u;
}
