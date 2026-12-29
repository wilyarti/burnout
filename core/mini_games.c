/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Flat C99 implementations for mini games (#11-#15), SFX queue (#16),
 * Chapter 4 gate simulator, and Chapter 7 cache controller simulator. */
#include "mini_games.h"

/* ---------- #16: SFX queue ---------- */
void sfx_push(SfxQ *q, u32 id) {
    if (!id) return;
    if (q->n == SFX_CAP) { q->head = (q->head + 1u) % SFX_CAP; q->n--; }
    q->q[(q->head + q->n++) % SFX_CAP] = (u8)id;
}
u32 sfx_pop(SfxQ *q) {
    if (!q->n) return SFX_NONE;
    u32 id = q->q[q->head];
    q->head = (q->head + 1u) % SFX_CAP;
    q->n--;
    return id;
}

/* ---------- #11: Odometer ---------- */
static u32 odo_mask(u32 width) { return width >= 32u ? 0xffffffffu : ((1u << width) - 1u); }

void mb_odo_start(MiniOdo *m, u32 challenge) {
    MiniOdo z = {0};
    *m = z;
    m->width = 8u;
    m->challenge = challenge % ODO_CHALLENGES;
    if (m->challenge == 0u) {
        /* Watch/Copy: reach 0 from 250 by adding */
        m->value = 250u; m->mode = ODO_UNSIGNED; m->target = 0u;
    } else if (m->challenge == 1u) {
        /* Make -5 in 8-bit two's complement (0xFB = 251) */
        m->value = 0u; m->mode = ODO_SIGNED; m->target = 251u;
    } else {
        /* Make largest positive signed 8-bit number (127 = 0x7F) */
        m->value = 0u; m->mode = ODO_SIGNED; m->target = 127u;
    }
}

u32 mb_odo_add(MiniOdo *m, i32 delta) {
    u32 mask = odo_mask(m->width);
    u32 old = m->value & mask;
    u32 wrap = 0;
    u32 next;
    if (delta >= 0) {
        u32 d = (u32)delta;
        if (m->width >= 32u) {
            next = old + d;
            wrap = next < old;
        } else {
            u32 sum = old + d;
            wrap = sum > mask;
            next = sum & mask;
        }
    } else {
        u32 d = (u32)(-delta);
        wrap = d > old;
        next = (old - d) & mask;
    }
    m->value = next;
    m->wrapped = wrap;
    if (m->value == m->target) m->done = 1u;
    return wrap;
}

i32 mb_odo_signed(const MiniOdo *m) {
    u32 mask = odo_mask(m->width);
    u32 v = m->value & mask;
    if (m->width >= 32u) return (i32)v;
    u32 sign = 1u << (m->width - 1u);
    return (i32)((v ^ sign) - sign);
}

u32 mb_odo_toggle(MiniOdo *m, u32 bit) {
    if (bit >= m->width) return 0;
    m->value ^= (1u << bit);
    m->value &= odo_mask(m->width);
    m->wrapped = 0;
    if (m->value == m->target) m->done = 1u;
    return 1u;
}

/* ---------- #12: Shifting ---------- */
typedef struct { u32 start, target, par; } ShiftChal;
static const ShiftChal k_shift[SHIFT_CHALLENGES] = {
    { 5u,   40u,  3u }, /* 5 << 3 = 40 */
    { 5u,   10u,  1u }, /* 5 << 1 = 10 */
    { 40u,  10u,  2u }, /* 40 >> 2 = 10 */
    { 255u, 254u, 1u }, /* 255 << 1 in 8 bits = 254 (top bit falls off) */
};

void mb_shift_start(MiniShift *m, u32 challenge) {
    MiniShift z = {0};
    *m = z;
    m->width = 8u;
    m->challenge = challenge % SHIFT_CHALLENGES;
    m->start_val = k_shift[m->challenge].start;
    m->value = m->start_val;
    m->target = k_shift[m->challenge].target;
    m->par = k_shift[m->challenge].par;
}

void mb_shift(MiniShift *m, i32 dir) {
    u32 mask = (1u << m->width) - 1u;
    if (dir > 0) {
        m->lost = (m->value >> (m->width - 1u)) & 1u;
        m->value = (m->value << 1u) & mask;
    } else if (dir < 0) {
        m->lost = m->value & 1u;
        m->value = (m->value >> 1u) & mask;
    }
    m->slides++;
}

void mb_shift_add_start(MiniShift *m) {
    u32 mask = (1u << m->width) - 1u;
    m->value = (m->value + m->start_val) & mask;
    m->slides++;
}

u32 mb_shift_done(const MiniShift *m) { return m->value == m->target ? 1u : 0u; }

/* ---------- #13: Fetch / Decode / Execute conveyor ---------- */
static u32 find_op_by_cls(u32 isa, u32 cls, u32 idx_in_cls) {
    u32 seen = 0;
    for (u32 i = 0; i < isa_op_count(isa); ++i) {
        if (isa_op(isa, i)->cls == cls) {
            if (seen == idx_in_cls) return i;
            seen++;
        }
    }
    return 0;
}

void mb_fde_start(MiniFde *m, u32 puzzle) {
    MiniFde z = {0};
    *m = z;
    m->puzzle = puzzle % FDE_PUZZLES;
    m->isa = ISA_RV32;
    u32 op_li   = find_op_by_cls(m->isa, OPC_LOADIMM, 0);
    u32 op_addi = find_op_by_cls(m->isa, OPC_ADDIMM, 0);
    u32 op_add  = find_op_by_cls(m->isa, OPC_ADD, 0);
    u32 op_beq  = find_op_by_cls(m->isa, OPC_BRANCH_EQ, 0);
    if (m->puzzle == 0u) {
        /* 3-instruction straight program: 9 taps total */
        m->nlines = 3u;
        m->prog[0] = (Line){ op_li,   {1, 3, 0} };
        m->prog[1] = (Line){ op_addi, {2, 1, 4} };
        m->prog[2] = (Line){ op_add,  {3, 1, 2} };
    } else if (m->puzzle == 1u) {
        /* 4-instruction program */
        m->nlines = 4u;
        m->prog[0] = (Line){ op_li,   {1, 5, 0} };
        m->prog[1] = (Line){ op_li,   {2, 6, 0} };
        m->prog[2] = (Line){ op_add,  {3, 1, 2} };
        m->prog[3] = (Line){ op_addi, {3, 3, 1} };
    } else {
        /* Branch program: skips line 2! */
        m->nlines = 4u;
        m->prog[0] = (Line){ op_li,   {1, 4, 0} };
        m->prog[1] = (Line){ op_beq,  {1, 1, 3} }; /* jumps from line 1 -> line 3 */
        m->prog[2] = (Line){ op_li,   {2, 99, 0} }; /* skipped */
        m->prog[3] = (Line){ op_addi, {2, 1, 2} }; /* x2 = 6 */
    }
    for (u32 i = 0; i < m->nlines; ++i)
        m->words[i] = isa_encode_at(m->isa, &m->prog[i], i);
}

u32 mb_fde_tap(MiniFde *m, u32 phase) {
    if (m->done) return 0;
    if (phase != m->phase) { m->last_ok = 0; return 0; }
    m->last_ok = 1;
    m->steps++;
    if (phase == FDE_FETCH) {
        if (m->nvisited < FDE_MAX_VISIT) m->visited[m->nvisited++] = m->pc;
        m->phase = FDE_DECODE;
    } else if (phase == FDE_DECODE) {
        m->phase = FDE_EXEC;
    } else {
        isa_execute(m->isa, &m->cpu, m->words[m->pc]);
        m->pc = m->cpu.pc;
        m->phase = FDE_FETCH;
        if (m->pc >= m->nlines) m->done = 1u;
    }
    return 1u;
}

u32 mb_fde_pc(const MiniFde *m) { return m->pc * 4u; }

/* ---------- #14: Registers vs Memory (lw/sw shelf) ---------- */
static void shelf_check(MiniShelf *m) {
    if (m->challenge == 0u) {
        /* Store x1 (7) to slot 3 and load it into x2 */
        m->target_ok = (m->mem[3] == 7u && m->reg[2] == 7u) ? 1u : 0u;
    } else if (m->challenge == 1u) {
        /* Swap shelf slot 0 (10) and slot 1 (20) */
        m->target_ok = (m->mem[0] == 20u && m->mem[1] == 10u) ? 1u : 0u;
    } else {
        /* Sum slots 0..3 (3+5+7+9 = 24) into reg[1] */
        m->target_ok = (m->reg[1] == 24u) ? 1u : 0u;
    }
}

void mb_shelf_start(MiniShelf *m, u32 challenge) {
    MiniShelf z = {0};
    *m = z;
    m->challenge = challenge % SHELF_CHALLENGES;
    if (m->challenge == 0u) {
        m->reg[1] = 7u;
    } else if (m->challenge == 1u) {
        m->mem[0] = 10u; m->mem[1] = 20u;
    } else {
        m->mem[0] = 3u; m->mem[1] = 5u; m->mem[2] = 7u; m->mem[3] = 9u;
    }
    shelf_check(m);
}

u32 mb_shelf_sw(MiniShelf *m, u32 r, u32 slot) {
    if (r >= SHELF_REGS || slot >= SHELF_SLOTS) return 0;
    m->mem[slot] = r == 0 ? 0u : m->reg[r];
    m->cost += 5u;
    shelf_check(m);
    return 1u;
}

u32 mb_shelf_lw(MiniShelf *m, u32 r, u32 slot) {
    if (r >= SHELF_REGS || slot >= SHELF_SLOTS) return 0;
    if (r != 0) m->reg[r] = m->mem[slot];
    m->cost += 5u;
    shelf_check(m);
    return 1u;
}

u32 mb_shelf_mv(MiniShelf *m, u32 rd, u32 rs) {
    if (rd >= SHELF_REGS || rs >= SHELF_REGS) return 0;
    if (rd != 0) m->reg[rd] = rs == 0 ? 0u : m->reg[rs];
    m->cost += 1u;
    shelf_check(m);
    return 1u;
}

u32 mb_shelf_add(MiniShelf *m, u32 rd, u32 r1, u32 r2) {
    if (rd >= SHELF_REGS || r1 >= SHELF_REGS || r2 >= SHELF_REGS) return 0;
    u32 a = r1 == 0 ? 0u : m->reg[r1];
    u32 b = r2 == 0 ? 0u : m->reg[r2];
    if (rd != 0) m->reg[rd] = a + b;
    m->cost += 1u;
    shelf_check(m);
    return 1u;
}

u32 mb_shelf_done(const MiniShelf *m) { return m->target_ok; }

/* ---------- #15: Machine-code builder ---------- */
u32 mb_mc_encode_field(u32 word, u32 field, u32 value) {
    switch (field) {
    case MCF_OPCODE: return (word & ~0x7fu)        | (value & 0x7fu);
    case MCF_RD:     return (word & ~(31u << 7))   | ((value & 31u) << 7);
    case MCF_F3:     return (word & ~(7u << 12))   | ((value & 7u) << 12);
    case MCF_RS1:    return (word & ~(31u << 15))  | ((value & 31u) << 15);
    case MCF_RS2:    return (word & ~(31u << 20))  | ((value & 31u) << 20);
    case MCF_F7:     return (word & ~(0x7fu << 25))| ((value & 0x7fu) << 25);
    case MCF_IMM:    return (word & ~(0xfffu << 20)) | ((value & 0xfffu) << 20);
    default:         return word;
    }
}

void mb_mc_start(MiniMc *m, u32 challenge) {
    MiniMc z = {0};
    *m = z;
    m->challenge = challenge % MC_CHALLENGES;
    m->isa = ISA_RV32;
    Line ln = {0};
    if (m->challenge == 0u) {
        /* Watch: addi x1, x0, 5 = 0x00500093 */
        ln.op = find_op_by_cls(m->isa, OPC_ADDIMM, 0);
        ln.arg[0] = 1; ln.arg[1] = 0; ln.arg[2] = 5;
        m->is_r_type = 0;
    } else if (m->challenge == 1u) {
        /* Copy: add x3, x1, x2 = 0x002081B3 */
        ln.op = find_op_by_cls(m->isa, OPC_ADD, 0);
        ln.arg[0] = 3; ln.arg[1] = 1; ln.arg[2] = 2;
        m->is_r_type = 1;
    } else if (m->challenge == 2u) {
        /* Do: addi x2, x1, 7 */
        ln.op = find_op_by_cls(m->isa, OPC_ADDIMM, 0);
        ln.arg[0] = 2; ln.arg[1] = 1; ln.arg[2] = 7;
        m->is_r_type = 0;
    } else {
        /* Reverse round: given 0x002081B3, tap fields to read it */
        ln.op = find_op_by_cls(m->isa, OPC_ADD, 0);
        ln.arg[0] = 3; ln.arg[1] = 1; ln.arg[2] = 2;
        m->is_r_type = 1;
        m->reverse = 1;
    }
    m->target = isa_encode(m->isa, &ln);
    m->ans_op = ln.op; m->ans_rd = (u32)ln.arg[0]; m->ans_rs1 = (u32)ln.arg[1]; m->ans_arg2 = (u32)ln.arg[2];
    if (m->reverse) m->word = m->target;
}

u32 mb_mc_set(MiniMc *m, u32 field, u32 value) {
    if (field > MCF_IMM) return 0;
    if (m->reverse) {
        /* In reverse mode, tapping each field with its decoded value marks it read */
        u32 expect = 0;
        switch (field) {
        case MCF_OPCODE: expect = m->target & 0x7fu; break;
        case MCF_RD:     expect = (m->target >> 7) & 31u; break;
        case MCF_F3:     expect = (m->target >> 12) & 7u; break;
        case MCF_RS1:    expect = (m->target >> 15) & 31u; break;
        case MCF_RS2:    expect = (m->target >> 20) & 31u; break;
        case MCF_F7:     expect = (m->target >> 25) & 0x7fu; break;
        case MCF_IMM:    expect = (m->target >> 20) & 0xfffu; break;
        }
        if (value == expect) m->fields_set |= (1u << field);
        u32 need = m->is_r_type ? 0x3fu : 0x4fu;
        if ((m->fields_set & need) == need) m->decoded_ok = 1u;
        return value == expect ? 1u : 0u;
    }
    m->word = mb_mc_encode_field(m->word, field, value);
    m->fields_set |= (1u << field);
    return 1u;
}

u32 mb_mc_done(const MiniMc *m) {
    if (m->reverse) return m->decoded_ok;
    return m->word == m->target ? 1u : 0u;
}

/* ---------- Chapter 4: 1-bit full adder gate simulator ---------- */
void gate_reset(GateSim *s) { GateSim z = {0}; *s = z; }
u32 gate_add(GateSim *s, u32 kind, u32 in1, u32 in2) {
    if (s->ngates >= MAX_GATES || kind < GATE_XOR || kind > GATE_NOR) return 0;
    u32 max_w = 3u + s->ngates;
    if (kind == GATE_NOT) in2 = in1;
    if (in1 >= max_w || in2 >= max_w) return 0;
    s->g[s->ngates].kind = (u8)kind;
    s->g[s->ngates].in1 = (u8)in1;
    s->g[s->ngates].in2 = (u8)in2;
    s->ngates++;
    return 1u;
}
void gate_set_out(GateSim *s, u32 sum_w, u32 cout_w) {
    s->out_sum = (u8)sum_w;
    s->out_cout = (u8)cout_w;
}
u32 gate_chal_nrows(u32 chal) {
    if (chal == GATE_CHAL_NOT) return 2u;
    if (chal <= GATE_CHAL_NOR || chal == GATE_CHAL_BIT_CLEAR || chal == GATE_CHAL_XNOR || chal == GATE_CHAL_HALF_ADDER) return 4u;
    return 8u;
}
u32 gate_eval_challenge(const GateSim *s, u32 chal) {
    u32 max_w = 3u + s->ngates;
    u32 two_out = (chal == GATE_CHAL_HALF_ADDER || chal == GATE_CHAL_FULL_ADDER) ? 1u : 0u;
    u32 nrows = gate_chal_nrows(chal);
    if (s->out_sum >= max_w) return 0u;
    if (two_out && s->out_cout >= max_w) return 0u;
    for (u32 m = 0; m < nrows; ++m) {
        u8 w[3 + MAX_GATES];
        w[0] = (u8)(m & 1u);
        w[1] = (u8)(nrows >= 4u ? ((m >> 1) & 1u) : 0u);
        w[2] = (u8)(nrows == 8u ? ((m >> 2) & 1u) : 0u);
        for (u32 i = 0; i < s->ngates; ++i) {
            u8 a = w[s->g[i].in1], b = w[s->g[i].in2];
            u8 o = 0;
            if (s->g[i].kind == GATE_XOR)       o = (u8)(a ^ b);
            else if (s->g[i].kind == GATE_AND)  o = (u8)(a & b);
            else if (s->g[i].kind == GATE_OR)   o = (u8)(a | b);
            else if (s->g[i].kind == GATE_NOT)  o = (u8)(a ^ 1u);
            else if (s->g[i].kind == GATE_NAND) o = (u8)((a & b) ^ 1u);
            else if (s->g[i].kind == GATE_NOR)  o = (u8)((a | b) ^ 1u);
            w[3u + i] = o;
        }
        u8 a = w[0], b = w[1], cin = w[2];
        u8 want1 = 0u, want2 = 0u;
        switch (chal) {
        case GATE_CHAL_AND:        want1 = (u8)(a & b); break;
        case GATE_CHAL_OR:         want1 = (u8)(a | b); break;
        case GATE_CHAL_XOR:        want1 = (u8)(a ^ b); break;
        case GATE_CHAL_NOT:        want1 = (u8)(a ^ 1u); break;
        case GATE_CHAL_NAND:       want1 = (u8)((a & b) ^ 1u); break;
        case GATE_CHAL_NOR:        want1 = (u8)((a | b) ^ 1u); break;
        case GATE_CHAL_AND3:       want1 = (u8)(a & b & cin); break;
        case GATE_CHAL_OR3:        want1 = (u8)(a | b | cin); break;
        case GATE_CHAL_SUM3:       want1 = (u8)((a + b + cin) & 1u); break;
        case GATE_CHAL_BIT_CLEAR:  want1 = (u8)(a & (b ^ 1u)); break;
        case GATE_CHAL_XNOR:       want1 = (u8)((a ^ b) ^ 1u); break;
        case GATE_CHAL_ZERO3:      want1 = (u8)((a | b | cin) ^ 1u); break;
        case GATE_CHAL_HALF_ADDER: want1 = (u8)(a ^ b); want2 = (u8)(a & b); break;
        case GATE_CHAL_ENABLE:     want1 = (u8)(a & (b | cin)); break;
        case GATE_CHAL_OVERRIDE:   want1 = (u8)((a & b) | cin); break;
        case GATE_CHAL_CARRY_PART: want1 = (u8)(cin & (a ^ b)); break;
        case GATE_CHAL_TWO_PAIR:   want1 = (u8)((a & b) | (b & cin)); break;
        case GATE_CHAL_CARRY3:     want1 = (u8)(((a + b + cin) >> 1) & 1u); break;
        default:                   want1 = (u8)((a + b + cin) & 1u); want2 = (u8)(((a + b + cin) >> 1) & 1u); break;
        }
        if (w[s->out_sum] != want1) return 0u;
        if (two_out && w[s->out_cout] != want2) return 0u;
    }
    return 1u;
}
u32 gate_eval_full_adder(const GateSim *s) {
    return gate_eval_challenge(s, GATE_CHAL_FULL_ADDER);
}

/* ---------- Chapter 7: Cache controller simulator ---------- */
typedef struct { u16 addr; u8 is_write; } MemOp;

static const MemOp k_tr0[6]  = { {0,0},{4,0},{0,0},{4,0},{8,0},{4,0} }; /* 2-line manual */
static const MemOp k_tr1[8]  = { {0,0},{16,0},{0,0},{16,0},{0,0},{16,0},{0,0},{16,0} }; /* direct-mapped thrash */
static const MemOp k_tr2[10] = { {0,0},{4,0},{8,0},{0,0},{4,0},{12,0},{0,0},{4,0},{8,0},{0,0} }; /* looping trace */
static const MemOp k_tr3[8]  = { {0,1},{0,1},{0,1},{0,1},{4,1},{4,1},{4,1},{4,1} }; /* write-back vs write-through */
/* 4x4 matrix (row stride = 16 bytes): col-major vs row-major */
static const MemOp k_tr4_col[16] = {
    {0,0},{16,0},{32,0},{48,0},{4,0},{20,0},{36,0},{52,0},
    {8,0},{24,0},{40,0},{56,0},{12,0},{28,0},{44,0},{60,0}
};
static const MemOp k_tr4_row[16] = {
    {0,0},{4,0},{8,0},{12,0},{16,0},{20,0},{24,0},{28,0},
    {32,0},{36,0},{40,0},{44,0},{48,0},{52,0},{56,0},{60,0}
};

void cache_reset(CacheSim *c) {
    CacheSim z = {0};
    *c = z;
    c->ways = 1u;
    c->line_bytes = 4u;
    c->policy = CACHE_FIFO;
    c->write_pol = CACHE_WT;
    c->manual_len = 6u;
}

u32 cache_run_trace(CacheSim *c, u32 trace_id) {
    const MemOp *tr = k_tr0;
    u32 n = 6u;
    if (trace_id == 1u) { tr = k_tr1; n = 8u; }
    else if (trace_id == 2u) { tr = k_tr2; n = 10u; }
    else if (trace_id == 3u) { tr = k_tr3; n = 8u; }
    else if (trace_id == 4u) { tr = c->transpose_order ? k_tr4_row : k_tr4_col; n = 16u; }

    u32 line_b = c->line_bytes == 16u ? 16u : c->line_bytes == 8u ? 8u : 4u;
    u32 ways = c->ways == 4u ? 4u : c->ways == 2u ? 2u : 1u;
    u32 total_lines = (trace_id == 0u) ? 2u : (trace_id == 2u ? 3u : 4u);
    u32 sets = total_lines / ways;
    if (!sets) { sets = 1u; ways = total_lines; }

    u32 valid[CACHE_MAX_LINES] = {0}, tag[CACHE_MAX_LINES] = {0}, dirty[CACHE_MAX_LINES] = {0};
    u32 used[CACHE_MAX_LINES] = {0}, inserted[CACHE_MAX_LINES] = {0};
    u32 hits = 0, misses = 0, evicts = 0, cycles = 0, rng = 0x12345678u;

    for (u32 step = 0; step < n; ++step) {
        u32 blk = tr[step].addr / line_b;
        u32 set = blk % sets;
        u32 t = blk / sets;
        u32 base = set * ways;
        u32 hit = 0, slot = base;
        for (u32 w = 0; w < ways; ++w) {
            if (valid[base + w] && tag[base + w] == t) { hit = 1; slot = base + w; break; }
        }
        if (hit) {
            hits++;
            cycles += 1u;
            used[slot] = step + 1u;
            if (tr[step].is_write) {
                if (c->write_pol == CACHE_WB) dirty[slot] = 1u;
                else cycles += 49u; /* write-through stalls to RAM */
            }
        } else {
            misses++;
            cycles += 50u;
            if (trace_id == 0u && step < c->manual_len) {
                slot = c->manual_slot[step] % total_lines;
            } else {
                u32 found_empty = 0;
                for (u32 w = 0; w < ways; ++w) {
                    if (!valid[base + w]) { slot = base + w; found_empty = 1; break; }
                }
                if (!found_empty) {
                    evicts++;
                    if (c->policy == CACHE_RAND) {
                        rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5;
                        slot = base + (rng % ways);
                    } else {
                        u32 best = base;
                        for (u32 w = 1; w < ways; ++w) {
                            u32 a = (c->policy == CACHE_FIFO) ? inserted[base + w] : used[base + w];
                            u32 b = (c->policy == CACHE_FIFO) ? inserted[best]     : used[best];
                            if (a < b) best = base + w;
                        }
                        slot = best;
                    }
                    if (dirty[slot]) cycles += 50u;
                }
            }
            valid[slot] = 1u; tag[slot] = t; dirty[slot] = (tr[step].is_write && c->write_pol == CACHE_WB) ? 1u : 0u;
            used[slot] = step + 1u; inserted[slot] = step + 1u;
            if (tr[step].is_write && c->write_pol == CACHE_WT) cycles += 49u;
            /* Optional next-line prefetch on miss */
            if (c->prefetch && sets > 1u) {
                u32 pblk = blk + 1u, pset = pblk % sets, pt = pblk / sets, pbase = pset * ways;
                u32 phit = 0;
                for (u32 w = 0; w < ways; ++w) if (valid[pbase + w] && tag[pbase + w] == pt) phit = 1;
                if (!phit) {
                    valid[pbase] = 1u; tag[pbase] = pt; dirty[pbase] = 0;
                    used[pbase] = step + 1u; inserted[pbase] = step + 1u;
                }
            }
        }
    }
    /* Flush dirty lines at end for write-back */
    if (c->write_pol == CACHE_WB) {
        for (u32 i = 0; i < total_lines; ++i) if (valid[i] && dirty[i]) cycles += 50u;
    }
    c->hits = hits; c->misses = misses; c->evictions = evicts; c->cycles = cycles;
    return cycles;
}
