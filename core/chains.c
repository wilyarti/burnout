/* BURNOUT: Chains — Visual Linked-List Assembly Game with DDA Near-Miss Pointer Faults.
 * Flat C99, zero heap allocation, 128 KiB fixed WASM memory, zero imports.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#include "chains.h"

#if defined(__wasm__)
#define CH_EXPORT __attribute__((visibility("default")))
#else
#define CH_EXPORT
#endif

static ChainsState g_ch;
static char g_ch_text[96];

static u32 ch_rand(ChainsState *s) {
    u32 x = s->rng ? s->rng : 0x6D2B79F5u;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    s->rng = x;
    return x;
}

static i32 find_node_by_addr(const ChainsState *s, u32 addr) {
    if (addr < CH_ADDR_BASE) return -1;
    u32 off = addr - CH_ADDR_BASE;
    if ((off % CH_NODE_STRIDE) != 0u) return -1;
    u32 idx = off / CH_NODE_STRIDE;
    if (idx >= CH_MAX_NODES || !s->nodes[idx].active) return -1;
    return (i32)idx;
}

static void set_node(ChainsState *s, u32 idx, i32 val, u32 next, u8 corrupt, u8 xs, u8 ys) {
    if (idx >= CH_MAX_NODES) return;
    s->nodes[idx].addr = CH_ADDR_BASE + idx * CH_NODE_STRIDE;
    s->nodes[idx].val = val;
    s->nodes[idx].next = next;
    s->nodes[idx].active = 1u;
    s->nodes[idx].corrupt = corrupt;
    s->nodes[idx].visited = 0u;
    s->nodes[idx].x_slot = xs;
    s->nodes[idx].y_slot = ys;
}

static void setup_stage_heap(ChainsState *s) {
    for (u32 i = 0; i < CH_MAX_NODES; ++i) {
        s->nodes[i].addr = CH_ADDR_BASE + i * CH_NODE_STRIDE;
        s->nodes[i].val = 0;
        s->nodes[i].next = 0u;
        s->nodes[i].active = 0u;
        s->nodes[i].corrupt = 0u;
        s->nodes[i].visited = 0u;
        s->nodes[i].x_slot = (u8)(i % 4u);
        s->nodes[i].y_slot = (u8)(i / 4u);
    }
    for (u32 i = 0; i < 8u; ++i) s->reg[i] = 0;

    s->pc = 0u;
    s->ticks = 0u;
    s->hops = 0u;
    s->status = CH_ST_RUN;
    s->fault_triggered = 0u;
    s->fault_node_idx = 0u;
    s->fault_saved_next = 0u;
    s->last_rewire_from = 99u;
    s->last_rewire_to = 0u;

    /* Candy Crush-style DDA: arm near-miss fault based on streak & mercy cooldown */
    if (!s->dda_enabled || s->fail_streak > 0u) {
        s->fault_armed = 0u;
        s->dda_tension = s->fail_streak > 0u ? 12u : 0u;
    } else {
        u32 pct = 30u + s->win_streak * 20u;
        if (pct > 85u) pct = 85u;
        s->dda_tension = pct;
        s->fault_armed = ((ch_rand(s) % 100u) < pct) ? 1u : 0u;
    }

    switch (s->stage) {
    case 0: /* Hop: 3-node scattered chain 0x100 -> 0x110 -> 0x120 -> NULL */
        set_node(s, 0, 14, CH_ADDR_BASE + 2u * 8u, 0, 0, 0);
        set_node(s, 2, 27, CH_ADDR_BASE + 4u * 8u, 0, 2, 1);
        set_node(s, 4, 42, 0u,                     0, 3, 0);
        s->reg[CHR_CUR]  = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->reg[CHR_HEAD] = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->target_val = 42;
        s->target_addr = CH_ADDR_BASE + 4u * 8u;
        s->expected_hops = 2u;
        break;

    case 1: /* Walk & Sum: 4-node list (10 + 20 + 15 + 5 = 50) */
        set_node(s, 0, 10, CH_ADDR_BASE + 3u * 8u, 0, 0, 0);
        set_node(s, 3, 20, CH_ADDR_BASE + 1u * 8u, 0, 2, 0);
        set_node(s, 1, 15, CH_ADDR_BASE + 5u * 8u, 0, 1, 1);
        set_node(s, 5,  5, 0u,                     0, 3, 1);
        s->reg[CHR_CUR]  = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->reg[CHR_HEAD] = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->target_val = 50;
        s->expected_hops = 4u;
        break;

    case 2: /* Find Key: search for val == 77 at 0x130 */
        set_node(s, 0, 12, CH_ADDR_BASE + 2u * 8u, 0, 0, 0);
        set_node(s, 2, 33, CH_ADDR_BASE + 4u * 8u, 0, 1, 1);
        set_node(s, 4, 51, CH_ADDR_BASE + 6u * 8u, 0, 2, 0);
        set_node(s, 6, 77, CH_ADDR_BASE + 7u * 8u, 0, 3, 1);
        set_node(s, 7, 99, 0u,                     0, 2, 2);
        s->reg[CHR_CUR]  = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->reg[CHR_HEAD] = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->reg[CHR_ARG]  = 77;
        s->target_val = 77;
        s->target_addr = CH_ADDR_BASE + 6u * 8u;
        s->expected_hops = 3u;
        break;

    case 3: /* Push Front: splice detached node 0x128 (val=99) in front of head 0x100 */
        set_node(s, 0, 11, CH_ADDR_BASE + 1u * 8u, 0, 1, 1);
        set_node(s, 1, 22, CH_ADDR_BASE + 2u * 8u, 0, 2, 1);
        set_node(s, 2, 33, 0u,                     0, 3, 1);
        set_node(s, 5, 99, 0u,                     0, 0, 0); /* new node */
        s->reg[CHR_CUR]  = (i32)(CH_ADDR_BASE + 5u * 8u);
        s->reg[CHR_ARG]  = (i32)(CH_ADDR_BASE + 5u * 8u);
        s->reg[CHR_HEAD] = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->target_head = CH_ADDR_BASE + 5u * 8u;
        s->target_addr = CH_ADDR_BASE + 0u * 8u; /* new->next must be old head */
        s->expected_hops = 1u;
        break;

    case 4: /* Unlink Corrupt Node: bypass red node 0x110 (prev=0x100, cur=0x110, next=0x120) */
        set_node(s, 0, 10, CH_ADDR_BASE + 2u * 8u, 0, 0, 1);
        set_node(s, 2, -1, CH_ADDR_BASE + 4u * 8u, 1, 1, 0); /* corrupt node */
        set_node(s, 4, 30, CH_ADDR_BASE + 6u * 8u, 0, 2, 1);
        set_node(s, 6, 40, 0u,                     0, 3, 1);
        s->reg[CHR_PREV] = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->reg[CHR_CUR]  = (i32)(CH_ADDR_BASE + 2u * 8u);
        s->reg[CHR_HEAD] = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->target_addr = CH_ADDR_BASE + 4u * 8u; /* node[0].next must become 0x120 */
        s->expected_hops = 1u;
        break;

    default: /* Stage 5: Reverse In-Place (0x100 -> 0x108 -> 0x110 -> 0x118 -> NULL) */
        set_node(s, 0, 1, CH_ADDR_BASE + 1u * 8u, 0, 0, 1);
        set_node(s, 1, 2, CH_ADDR_BASE + 2u * 8u, 0, 1, 1);
        set_node(s, 2, 3, CH_ADDR_BASE + 3u * 8u, 0, 2, 1);
        set_node(s, 3, 4, 0u,                    0, 3, 1);
        s->reg[CHR_CUR]  = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->reg[CHR_PREV] = 0;
        s->reg[CHR_HEAD] = (i32)(CH_ADDR_BASE + 0u * 8u);
        s->target_head = CH_ADDR_BASE + 3u * 8u;
        s->expected_hops = 4u;
        break;
    }

    i32 start_idx = find_node_by_addr(s, (u32)s->reg[CHR_CUR]);
    if (start_idx >= 0) s->nodes[start_idx].visited = 1u;
}

void ch_init(ChainsState *s, u32 seed) {
    u8 *p = (u8 *)s;
    for (u32 i = 0; i < sizeof(*s); ++i) p[i] = 0u;
    s->rng = seed ? seed : 0x13579BDFu;
    s->dda_enabled = 1u;
    ch_load_stage(s, 0u);
}

void ch_load_stage(ChainsState *s, u32 stage) {
    s->stage = stage % CH_STAGES;
    ch_clear_prog(s);
    setup_stage_heap(s);
}

void ch_reset_run(ChainsState *s) {
    setup_stage_heap(s);
}

void ch_clear_prog(ChainsState *s) {
    s->prog_len = 0u;
    s->pc = 0u;
}

u32 ch_insert_instr(ChainsState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (s->prog_len >= CH_MAX_PROG || op >= CHOP_COUNT) return 0u;
    if (idx > s->prog_len) idx = s->prog_len;
    for (u32 i = s->prog_len; i > idx; --i) s->prog[i] = s->prog[i - 1u];
    s->prog[idx].op = (u8)op;
    s->prog[idx].rd = (u8)(rd & 7u);
    s->prog[idx].rs1 = (u8)(rs1 & 7u);
    s->prog[idx].rs2 = (u8)(rs2 & 7u);
    s->prog[idx].imm = (i16)imm;
    s->prog_len++;
    return 1u;
}

u32 ch_delete_instr(ChainsState *s, u32 idx) {
    if (idx >= s->prog_len) return 0u;
    for (u32 i = idx; i + 1u < s->prog_len; ++i) s->prog[i] = s->prog[i + 1u];
    s->prog_len--;
    return 1u;
}

void ch_load_solution(ChainsState *s, u32 stage) {
    ch_load_stage(s, stage);
    switch (s->stage) {
    case 0: /* Hop twice and read val into t2 */
        ch_insert_instr(s, 0, CHOP_LW, CHR_CUR, CHR_CUR, 0, 4);
        ch_insert_instr(s, 1, CHOP_LW, CHR_CUR, CHR_CUR, 0, 4);
        ch_insert_instr(s, 2, CHOP_LW, CHR_ACC, CHR_CUR, 0, 0);
        break;
    case 1: /* Walk & Sum until cur == 0 */
        ch_insert_instr(s, 0, CHOP_BEQ, 0, CHR_CUR, CHR_ZERO, 16);
        ch_insert_instr(s, 1, CHOP_LW,  CHR_VAL, CHR_CUR, 0, 0);
        ch_insert_instr(s, 2, CHOP_ADD, CHR_ACC, CHR_ACC, CHR_VAL, 0);
        ch_insert_instr(s, 3, CHOP_LW,  CHR_CUR, CHR_CUR, 0, 4);
        ch_insert_instr(s, 4, CHOP_J,   0, 0, 0, -16);
        break;
    case 2: /* Find Key (val == a0) */
        ch_insert_instr(s, 0, CHOP_BEQ, 0, CHR_CUR, CHR_ZERO, 20);
        ch_insert_instr(s, 1, CHOP_LW,  CHR_VAL, CHR_CUR, 0, 0);
        ch_insert_instr(s, 2, CHOP_BEQ, 0, CHR_VAL, CHR_ARG, 12);
        ch_insert_instr(s, 3, CHOP_LW,  CHR_CUR, CHR_CUR, 0, 4);
        ch_insert_instr(s, 4, CHOP_J,   0, 0, 0, -16);
        break;
    case 3: /* Push Front: new->next = head; head = new */
        ch_insert_instr(s, 0, CHOP_SW, 0, CHR_ARG, CHR_HEAD, 4);
        ch_insert_instr(s, 1, CHOP_MV, CHR_HEAD, CHR_ARG, 0, 0);
        break;
    case 4: /* Unlink Corrupt Node: tmp = cur->next; prev->next = tmp */
        ch_insert_instr(s, 0, CHOP_LW, CHR_VAL, CHR_CUR, 0, 4);
        ch_insert_instr(s, 1, CHOP_SW, 0, CHR_PREV, CHR_VAL, 4);
        break;
    default: /* Stage 5: Reverse In-Place */
        ch_insert_instr(s, 0, CHOP_BEQ, 0, CHR_CUR, CHR_ZERO, 24);
        ch_insert_instr(s, 1, CHOP_LW,  CHR_TMP, CHR_CUR, 0, 4);
        ch_insert_instr(s, 2, CHOP_SW,  0, CHR_CUR, CHR_PREV, 4);
        ch_insert_instr(s, 3, CHOP_MV,  CHR_PREV, CHR_CUR, 0, 0);
        ch_insert_instr(s, 4, CHOP_MV,  CHR_CUR, CHR_TMP, 0, 0);
        ch_insert_instr(s, 5, CHOP_J,   0, 0, 0, -20);
        ch_insert_instr(s, 6, CHOP_MV,  CHR_HEAD, CHR_PREV, 0, 0);
        break;
    }
}

static u32 check_stage_win(const ChainsState *s) {
    switch (s->stage) {
    case 0:
        return (u32)s->reg[CHR_CUR] == s->target_addr && s->reg[CHR_ACC] == s->target_val;
    case 1:
        return s->reg[CHR_CUR] == 0 && s->reg[CHR_ACC] == s->target_val;
    case 2:
        return (u32)s->reg[CHR_CUR] == s->target_addr && s->reg[CHR_VAL] == s->target_val;
    case 3:
        return (u32)s->reg[CHR_HEAD] == s->target_head && s->nodes[5].next == s->target_addr;
    case 4:
        return s->nodes[0].next == s->target_addr;
    default: /* Stage 5: 3 -> 2 -> 1 -> 0 -> NULL and head == 0x118 */
        return (u32)s->reg[CHR_HEAD] == s->target_head &&
               s->nodes[3].next == CH_ADDR_BASE + 2u * 8u &&
               s->nodes[2].next == CH_ADDR_BASE + 1u * 8u &&
               s->nodes[1].next == CH_ADDR_BASE + 0u * 8u &&
               s->nodes[0].next == 0u;
    }
}

/* Trigger Candy Crush-style near-miss fault right before level-up */
static u32 maybe_trigger_dda_fault(ChainsState *s, i32 cur_idx) {
    if (!s->fault_armed || s->fault_triggered || cur_idx < 0) return 0u;
    /* Fire right when the drone is ~1 step away from finishing */
    u32 near_done = (s->hops + 2u >= s->expected_hops) ||
                    (s->stage >= 3u && s->ticks >= 1u);
    if (!near_done) return 0u;
    u32 orig = s->nodes[cur_idx].next;
    if (orig == 0u && s->stage < 3u) return 0u; /* don't corrupt NULL terminator on final read */
    s->fault_triggered = 1u;
    s->fault_armed = 0u;
    s->fault_node_idx = (u32)cur_idx;
    s->fault_saved_next = orig;
    s->nodes[cur_idx].next = CH_ADDR_DEAD;
    s->nodes[cur_idx].corrupt = 1u;
    s->status = CH_ST_FAULT;
    s->fail_streak++;
    s->win_streak = 0u;
    s->dda_tension = 100u;
    return 1u;
}

u32 ch_patch_fault(ChainsState *s) {
    if (s->status != CH_ST_FAULT || !s->fault_triggered) return 0u;
    u32 idx = s->fault_node_idx;
    if (idx >= CH_MAX_NODES) return 0u;
    s->nodes[idx].next = s->fault_saved_next;
    s->nodes[idx].corrupt = 0u;
    s->last_rewire_from = idx;
    s->last_rewire_to = s->fault_saved_next;
    s->status = CH_ST_RUN;
    s->clutch_saves++;
    s->score += 50u;
    s->dda_tension = 15u;
    return 1u;
}

u32 ch_step(ChainsState *s) {
    if (s->status != CH_ST_RUN) return s->status;
    s->last_rewire_from = 99u;
    s->last_rewire_to = 0u;

    u32 idx = s->pc >> 2;
    if (idx >= s->prog_len) {
        if (check_stage_win(s)) {
            s->status = CH_ST_WIN;
            s->stage_cleared_mask |= (1u << s->stage);
            s->win_streak++;
            s->fail_streak = 0u;
            s->score += 100u;
        } else {
            s->status = CH_ST_HALT;
        }
        return s->status;
    }

    const ChInstr *in = &s->prog[idx];
    u32 next_pc = s->pc + 4u;
    s->ticks++;

    switch (in->op) {
    case CHOP_LW: {
        u32 addr = (u32)s->reg[in->rs1];
        if (addr == CH_ADDR_DEAD) {
            s->status = CH_ST_FAULT;
            return s->status;
        }
        i32 ni = find_node_by_addr(s, addr);
        if (ni < 0) {
            s->status = CH_ST_FAULT;
            return s->status;
        }
        /* Check near-miss DDA fault right as drone reads next pointer near level-up */
        if (in->imm == 4 && maybe_trigger_dda_fault(s, ni)) {
            return s->status; /* PC stays on this instruction so Patch resumes seamlessly */
        }
        i32 val = (in->imm == 4) ? (i32)s->nodes[ni].next : s->nodes[ni].val;
        if (in->rd != CHR_ZERO) s->reg[in->rd] = val;
        if (in->imm == 4) {
            s->hops++;
            i32 dst_i = find_node_by_addr(s, (u32)val);
            if (dst_i >= 0) s->nodes[dst_i].visited = 1u;
        }
        break;
    }
    case CHOP_SW: {
        u32 addr = (u32)s->reg[in->rs1];
        i32 ni = find_node_by_addr(s, addr);
        if (ni < 0) {
            s->status = CH_ST_FAULT;
            return s->status;
        }
        if (in->imm == 4 && maybe_trigger_dda_fault(s, ni)) {
            return s->status;
        }
        if (in->imm == 4) {
            s->nodes[ni].next = (u32)s->reg[in->rs2];
            s->last_rewire_from = (u32)ni;
            s->last_rewire_to = s->nodes[ni].next;
            s->hops++;
        } else {
            s->nodes[ni].val = s->reg[in->rs2];
        }
        break;
    }
    case CHOP_MV:
        if (in->rd != CHR_ZERO) s->reg[in->rd] = s->reg[in->rs1];
        break;
    case CHOP_LI:
        if (in->rd != CHR_ZERO) s->reg[in->rd] = (i32)in->imm;
        break;
    case CHOP_ADD:
        if (in->rd != CHR_ZERO) s->reg[in->rd] = s->reg[in->rs1] + s->reg[in->rs2];
        break;
    case CHOP_ADDI:
        if (in->rd != CHR_ZERO) s->reg[in->rd] = s->reg[in->rs1] + (i32)in->imm;
        break;
    case CHOP_BEQ:
        if (s->reg[in->rs1] == s->reg[in->rs2]) next_pc = (u32)((i32)s->pc + (i32)in->imm);
        break;
    case CHOP_BNE:
        if (s->reg[in->rs1] != s->reg[in->rs2]) next_pc = (u32)((i32)s->pc + (i32)in->imm);
        break;
    case CHOP_J:
        next_pc = (u32)((i32)s->pc + (i32)in->imm);
        break;
    default:
        break;
    }

    s->reg[CHR_ZERO] = 0;
    s->pc = next_pc;

    /* Check immediate win (e.g. Find / Push / Unlink / Hop) or program end */
    if (check_stage_win(s)) {
        s->status = CH_ST_WIN;
        s->stage_cleared_mask |= (1u << s->stage);
        s->win_streak++;
        s->fail_streak = 0u;
        s->score += 100u;
    } else if (s->ticks >= 96u) {
        s->status = CH_ST_HALT;
    }
    return s->status;
}

static const char *k_rv_regs[8]  = { "x0", "t0", "t1", "t2", "t3", "a0", "a1", "a2" };
static const char *k_arm_regs[8] = { "xzr", "x0", "x1", "x2", "x3", "x4", "x5", "x6" };

u32 ch_fmt_instr(char *dst, u32 cap, const ChInstr *in, u32 arch) {
    Buf b = buf_init(dst, cap);
    const char **rn = (arch == CH_ARCH_ARM64) ? k_arm_regs : k_rv_regs;
    const char *fld = (in->imm == 4) ? "4 /*next*/" : "0 /*val*/";
    if (arch == CH_ARCH_ARM64) {
        switch (in->op) {
        case CHOP_LW:
            buf_s(&b, "ldr "); buf_s(&b, rn[in->rd]); buf_s(&b, ", [");
            buf_s(&b, rn[in->rs1]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            buf_s(&b, in->imm == 4 ? "] // next" : "] // val");
            break;
        case CHOP_SW:
            buf_s(&b, "str "); buf_s(&b, rn[in->rs2]); buf_s(&b, ", [");
            buf_s(&b, rn[in->rs1]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            buf_s(&b, in->imm == 4 ? "] // next" : "] // val");
            break;
        case CHOP_MV:
            buf_s(&b, "mov "); buf_s(&b, rn[in->rd]); buf_s(&b, ", "); buf_s(&b, rn[in->rs1]);
            break;
        case CHOP_LI:
            buf_s(&b, "mov "); buf_s(&b, rn[in->rd]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            break;
        case CHOP_ADD:
            buf_s(&b, "add "); buf_s(&b, rn[in->rd]); buf_s(&b, ", ");
            buf_s(&b, rn[in->rs1]); buf_s(&b, ", "); buf_s(&b, rn[in->rs2]);
            break;
        case CHOP_ADDI:
            buf_s(&b, "add "); buf_s(&b, rn[in->rd]); buf_s(&b, ", ");
            buf_s(&b, rn[in->rs1]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            break;
        case CHOP_BEQ:
            if (in->rs2 == CHR_ZERO) {
                buf_s(&b, "cbz "); buf_s(&b, rn[in->rs1]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            } else {
                buf_s(&b, "b.eq "); buf_s(&b, rn[in->rs1]); buf_s(&b, ", ");
                buf_s(&b, rn[in->rs2]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            }
            break;
        case CHOP_BNE:
            if (in->rs2 == CHR_ZERO) {
                buf_s(&b, "cbnz "); buf_s(&b, rn[in->rs1]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            } else {
                buf_s(&b, "b.ne "); buf_s(&b, rn[in->rs1]); buf_s(&b, ", ");
                buf_s(&b, rn[in->rs2]); buf_s(&b, ", #"); buf_i(&b, in->imm);
            }
            break;
        default:
            buf_s(&b, "b #"); buf_i(&b, in->imm);
            break;
        }
    } else {
        switch (in->op) {
        case CHOP_LW:
            buf_s(&b, "lw "); buf_s(&b, rn[in->rd]); buf_s(&b, ", ");
            buf_i(&b, in->imm); buf_s(&b, "("); buf_s(&b, rn[in->rs1]);
            buf_s(&b, in->imm == 4 ? ") # next" : ") # val");
            break;
        case CHOP_SW:
            buf_s(&b, "sw "); buf_s(&b, rn[in->rs2]); buf_s(&b, ", ");
            buf_i(&b, in->imm); buf_s(&b, "("); buf_s(&b, rn[in->rs1]);
            buf_s(&b, in->imm == 4 ? ") # next" : ") # val");
            break;
        case CHOP_MV:
            buf_s(&b, "mv "); buf_s(&b, rn[in->rd]); buf_s(&b, ", "); buf_s(&b, rn[in->rs1]);
            break;
        case CHOP_LI:
            buf_s(&b, "li "); buf_s(&b, rn[in->rd]); buf_s(&b, ", "); buf_i(&b, in->imm);
            break;
        case CHOP_ADD:
            buf_s(&b, "add "); buf_s(&b, rn[in->rd]); buf_s(&b, ", ");
            buf_s(&b, rn[in->rs1]); buf_s(&b, ", "); buf_s(&b, rn[in->rs2]);
            break;
        case CHOP_ADDI:
            buf_s(&b, "addi "); buf_s(&b, rn[in->rd]); buf_s(&b, ", ");
            buf_s(&b, rn[in->rs1]); buf_s(&b, ", "); buf_i(&b, in->imm);
            break;
        case CHOP_BEQ:
            buf_s(&b, "beq "); buf_s(&b, rn[in->rs1]); buf_s(&b, ", ");
            buf_s(&b, rn[in->rs2]); buf_s(&b, ", "); buf_i(&b, in->imm);
            break;
        case CHOP_BNE:
            buf_s(&b, "bne "); buf_s(&b, rn[in->rs1]); buf_s(&b, ", ");
            buf_s(&b, rn[in->rs2]); buf_s(&b, ", "); buf_i(&b, in->imm);
            break;
        default:
            buf_s(&b, "j "); buf_i(&b, in->imm);
            break;
        }
    }
    (void)fld;
    return b.n;
}

/* ==================== WASM Exports ==================== */
#if defined(__wasm__)
CH_EXPORT const char *text_ptr(void) { return g_ch_text; }
#endif
CH_EXPORT void ch_w_init(u32 seed) { ch_init(&g_ch, seed); }
CH_EXPORT void ch_w_load_stage(u32 st) { ch_load_stage(&g_ch, st); }
CH_EXPORT void ch_w_reset(void) { ch_reset_run(&g_ch); }
CH_EXPORT void ch_w_clear(void) { ch_clear_prog(&g_ch); }
CH_EXPORT void ch_w_load_sol(u32 st) { ch_load_solution(&g_ch, st); }
CH_EXPORT u32  ch_w_insert(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ch_insert_instr(&g_ch, idx, op, rd, rs1, rs2, imm);
}
CH_EXPORT u32  ch_w_delete(u32 idx) { return ch_delete_instr(&g_ch, idx); }
CH_EXPORT u32  ch_w_step(void) { return ch_step(&g_ch); }
CH_EXPORT u32  ch_w_patch_fault(void) { return ch_patch_fault(&g_ch); }
CH_EXPORT void ch_w_set_arch(u32 a) { g_ch.arch = a ? CH_ARCH_ARM64 : CH_ARCH_RV32I; }
CH_EXPORT u32  ch_w_arch(void) { return g_ch.arch; }
CH_EXPORT void ch_w_set_dda(u32 on) { g_ch.dda_enabled = on ? 1u : 0u; }
CH_EXPORT u32  ch_w_dda(void) { return g_ch.dda_enabled; }
CH_EXPORT u32  ch_w_stage(void) { return g_ch.stage; }
CH_EXPORT u32  ch_w_status(void) { return g_ch.status; }
CH_EXPORT u32  ch_w_pc(void) { return g_ch.pc; }
CH_EXPORT u32  ch_w_ticks(void) { return g_ch.ticks; }
CH_EXPORT u32  ch_w_score(void) { return g_ch.score; }
CH_EXPORT u32  ch_w_cleared_mask(void) { return g_ch.stage_cleared_mask; }
CH_EXPORT u32  ch_w_win_streak(void) { return g_ch.win_streak; }
CH_EXPORT u32  ch_w_fail_streak(void) { return g_ch.fail_streak; }
CH_EXPORT u32  ch_w_dda_tension(void) { return g_ch.dda_tension; }
CH_EXPORT u32  ch_w_fault_node(void) { return g_ch.fault_node_idx; }
CH_EXPORT u32  ch_w_fault_saved(void) { return g_ch.fault_saved_next; }
CH_EXPORT u32  ch_w_clutch_saves(void) { return g_ch.clutch_saves; }
CH_EXPORT u32  ch_w_rewire_from(void) { return g_ch.last_rewire_from; }
CH_EXPORT u32  ch_w_rewire_to(void) { return g_ch.last_rewire_to; }
CH_EXPORT i32  ch_w_reg(u32 r) { return r < 8u ? g_ch.reg[r] : 0; }
CH_EXPORT u32  ch_w_prog_len(void) { return g_ch.prog_len; }
CH_EXPORT u32  ch_w_fmt_instr(u32 i) {
    if (i >= g_ch.prog_len) return 0u;
    return ch_fmt_instr(g_ch_text, sizeof g_ch_text, &g_ch.prog[i], g_ch.arch);
}
CH_EXPORT u32  ch_w_node_active(u32 i)  { return i < CH_MAX_NODES ? g_ch.nodes[i].active : 0u; }
CH_EXPORT u32  ch_w_node_addr(u32 i)    { return i < CH_MAX_NODES ? g_ch.nodes[i].addr : 0u; }
CH_EXPORT i32  ch_w_node_val(u32 i)     { return i < CH_MAX_NODES ? g_ch.nodes[i].val : 0; }
CH_EXPORT u32  ch_w_node_next(u32 i)    { return i < CH_MAX_NODES ? g_ch.nodes[i].next : 0u; }
CH_EXPORT u32  ch_w_node_corrupt(u32 i) { return i < CH_MAX_NODES ? g_ch.nodes[i].corrupt : 0u; }
CH_EXPORT u32  ch_w_node_visited(u32 i) { return i < CH_MAX_NODES ? g_ch.nodes[i].visited : 0u; }
CH_EXPORT u32  ch_w_node_xs(u32 i)      { return i < CH_MAX_NODES ? g_ch.nodes[i].x_slot : 0u; }
CH_EXPORT u32  ch_w_node_ys(u32 i)      { return i < CH_MAX_NODES ? g_ch.nodes[i].y_slot : 0u; }
