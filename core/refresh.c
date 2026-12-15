/* BURNOUT: Refresh — DRAM refresh control-loop mining game (Issues #30 & #33).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single static RefreshState, zero heap allocation, real 32-bit RV32I VM.
 * 8x8 torus ore grid: movement wraps with (x + dx) & 7 and (y + dy) & 7. */
#include "refresh.h"

#ifdef __wasm__
#define RF_EXPORT __attribute__((visibility("default")))
#else
#define RF_EXPORT
#endif

static RefreshState g_rf;
static char g_rf_text[256];

static const char *const k_reg_abi[32] = {
    "x0","ra","sp","gp","tp","t0","t1","t2",
    "s0","s1","a0","a1","a2","a3","a4","a5",
    "a6","a7","s2","s3","s4","s5","s6","s7",
    "s8","s9","s10","s11","t3","t4","t5","t6"
};

static const char *const k_dirs[4] = { "NORTH", "EAST", "SOUTH", "WEST" };

static i32 sext(u32 v, u32 bits) {
    u32 m = 1u << (bits - 1u);
    return (i32)((v ^ m) - m);
}

/* --- Real 32-bit RV32I encoder --- */
u32 ref_encode_word(const RefInstr *in) {
    u32 rd  = (u32)(in->rd  & 31u);
    u32 rs1 = (u32)(in->rs1 & 31u);
    u32 rs2 = (u32)(in->rs2 & 31u);
    u32 imm = (u32)(i32)in->imm;
    switch (in->op) {
    case ROP_LI:
        return ((imm & 0xFFFu) << 20) | (0u << 15) | (0u << 12) | (rd << 7) | 0x13u;
    case ROP_ADDI:
        return ((imm & 0xFFFu) << 20) | (rs1 << 15) | (0u << 12) | (rd << 7) | 0x13u;
    case ROP_ADD:
        return (0x00u << 25) | (rs2 << 20) | (rs1 << 15) | (0u << 12) | (rd << 7) | 0x33u;
    case ROP_SUB:
        return (0x20u << 25) | (rs2 << 20) | (rs1 << 15) | (0u << 12) | (rd << 7) | 0x33u;
    case ROP_LW:
        return ((imm & 0xFFFu) << 20) | (rs1 << 15) | (2u << 12) | (rd << 7) | 0x03u;
    case ROP_SW:
        return (((imm >> 5) & 0x7Fu) << 25) | (rs2 << 20) | (rs1 << 15)
             | (2u << 12) | ((imm & 0x1Fu) << 7) | 0x23u;
    case ROP_BEQ:
    case ROP_BNE:
    case ROP_BLT:
    case ROP_BGE: {
        u32 f3 = (in->op == ROP_BEQ) ? 0u : (in->op == ROP_BNE) ? 1u
               : (in->op == ROP_BLT) ? 4u : 5u;
        u32 b12   = (imm >> 12) & 1u;
        u32 b10_5 = (imm >> 5)  & 0x3Fu;
        u32 b4_1  = (imm >> 1)  & 0xFu;
        u32 b11   = (imm >> 11) & 1u;
        return (b12 << 31) | (b10_5 << 25) | (rs2 << 20) | (rs1 << 15)
             | (f3 << 12) | (b4_1 << 8) | (b11 << 7) | 0x63u;
    }
    case ROP_JAL:
    case ROP_J: {
        u32 jrd = (in->op == ROP_J) ? 0u : rd;
        u32 j20    = (imm >> 20) & 1u;
        u32 j10_1  = (imm >> 1)  & 0x3FFu;
        u32 j11    = (imm >> 11) & 1u;
        u32 j19_12 = (imm >> 12) & 0xFFu;
        return (j20 << 31) | (j10_1 << 21) | (j11 << 20) | (j19_12 << 12)
             | (jrd << 7) | 0x6Fu;
    }
    default:
        return 0x00000013u;
    }
}

/* --- 5-Lesson definitions on 8x8 torus --- */
typedef struct {
    u32 decay_ticks, goal_cells, goal_ticks, goal_power, par, power_div;
    i32 start_power;
    u32 prelit_row0;
    u32 sol_len;
    const RefInstr *sol;
} RefLevelDef;

#define R_X0 0
#define R_GP 3
#define R_T0 5
#define R_T1 6
#define R_T2 7
#define R_T3 28

/* Lesson 1: Straight-line row of 8 (16 instrs, par 16) */
static const RefInstr k_sol0[] = {
    { ROP_LI, R_T0, 0,    0,    1 }, /* EAST */
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW, 0,    R_GP, R_X0, REF_OFF_MINE },
};

/* Lesson 2: Counted loop along row of 8 (6 instrs, par 6) */
static const RefInstr k_sol1[] = {
    { ROP_LI,   R_T0, 0,    0,    1 }, /* EAST */
    { ROP_LI,   R_T2, 0,    0,    8 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -12 },
};

/* Lesson 3: Sense + if along row of 8 (4 pre-lit, save power, 8 instrs, par 8) */
static const RefInstr k_sol2[] = {
    { ROP_LI,   R_T0, 0,    0,    1 }, /* EAST */
    { ROP_LI,   R_T2, 0,    0,    8 },
    { ROP_LW,   R_T1, R_GP, 0,    REF_OFF_SENSE },
    { ROP_BNE,  0,    R_T1, R_X0, 8 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -20 },
};

/* Lesson 4: Endless nested 8x8 torus refresh loop (9 instrs, par 9)
 * Inner loop: 8x (MINE, MOVE EAST) wraps col 7->0; outer: MOVE SOUTH wraps row 7->0.
 * Period = 8 * 35 = 280 ticks; decay = 300 ticks; power_div = 32 -> 64 alive = +2/tick vs 1.46/tick cost. */
static const RefInstr k_sol3[] = {
    { ROP_LI,   R_T0, 0,    0,    1 }, /* EAST */
    { ROP_LI,   R_T1, 0,    0,    2 }, /* SOUTH */
    { ROP_LI,   R_T2, 0,    0,    8 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -12 },
    { ROP_SW,   0,    R_GP, R_T1, REF_OFF_MOVE },
    { ROP_J,    0,    0,    0,   -24 },
};

/* Lesson 5: Optimize power per tick on 8x8 torus (unrolled 2 cells/iter -> 27 ticks/row vs 35!)
 * 11 instrs, par 11; completes full 8x8 in 216 ticks and builds power much faster. */
static const RefInstr k_sol4[] = {
    { ROP_LI,   R_T0, 0,    0,    1 }, /* EAST */
    { ROP_LI,   R_T1, 0,    0,    2 }, /* SOUTH */
    { ROP_LI,   R_T2, 0,    0,    4 },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_SW,   0,    R_GP, R_X0, REF_OFF_MINE },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_MOVE },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -20 },
    { ROP_SW,   0,    R_GP, R_T1, REF_OFF_MOVE },
    { ROP_J,    0,    0,    0,   -32 },
};

static const RefLevelDef k_levels[REF_LEVELS] = {
    /* decay gCells gTicks gPower par pDiv startP prelit0 */
    {  40,   8,     0,     0,     16, 1,   50,    0x00u, 16, k_sol0 },
    {  50,   8,     0,     0,     6,  1,   50,    0x00u, 6,  k_sol1 },
    {  60,   8,     0,     190,   8,  1,   20,    0x55u, 8,  k_sol2 },
    {  300,  64,    70,    0,     9,  32,  320,   0x00u, 9,  k_sol3 },
    {  300,  64,    120,   200,   11, 32,  320,   0x00u, 11, k_sol4 },
};

u32 ref_sol_len(u32 level) {
    if (level >= REF_LEVELS) level = REF_LEVELS - 1u;
    return k_levels[level].sol_len;
}

RefInstr ref_sol_instr(u32 level, u32 idx) {
    if (level >= REF_LEVELS) level = REF_LEVELS - 1u;
    if (idx >= k_levels[level].sol_len) {
        RefInstr z = { 0, 0, 0, 0, 0 };
        return z;
    }
    return k_levels[level].sol[idx];
}

static void sync_words(RefreshState *s) {
    for (u32 i = 0; i < s->prog_len; i++) s->words[i] = ref_encode_word(&s->prog[i]);
}

void ref_reset_run(RefreshState *s) {
    u32 lv = s->level < REF_LEVELS ? s->level : REF_LEVELS - 1u;
    const RefLevelDef *d = &k_levels[lv];
    s->w           = REF_W;
    s->h           = REF_H;
    s->decay_ticks = d->decay_ticks;
    s->goal_cells  = d->goal_cells;
    s->goal_ticks  = d->goal_ticks;
    s->goal_power  = d->goal_power;
    s->par         = d->par;
    s->power_div   = d->power_div;
    s->start_power = d->start_power;
    s->power       = d->start_power;
    s->net_last    = 0;
    s->drone_x     = 0;
    s->drone_y     = 0;
    s->drone_dir   = 1; /* EAST */
    s->last_wrap   = 0;
    s->ticks       = 0;
    s->sustain_ticks = 0;
    s->status      = RSTAT_READY;
    s->pc          = 0;
    for (u32 i = 0; i < 32; i++) s->regs[i] = 0;
    s->regs[R_GP] = REF_MMIO_BASE;
    for (u32 i = 0; i < REF_CELLS; i++) s->ttl[i] = 0;
    for (u32 i = 0; i < REF_W; i++) {
        if ((d->prelit_row0 >> i) & 1u) s->ttl[i] = (u16)d->decay_ticks;
    }
    sync_words(s);
}

void ref_load_level(RefreshState *s, u32 level) {
    if (level >= REF_LEVELS) level = REF_LEVELS - 1u;
    s->level = level;
    s->prog_len = 0;
    ref_reset_run(s);
}

void ref_prog_clear(RefreshState *s) {
    s->prog_len = 0;
    ref_reset_run(s);
}

u32 ref_prog_insert(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (s->prog_len >= REF_MAX_PROG || op >= ROP_COUNT) return 0;
    if (idx > s->prog_len) idx = s->prog_len;
    for (u32 i = s->prog_len; i > idx; i--) s->prog[i] = s->prog[i - 1u];
    s->prog[idx].op  = (u8)op;
    s->prog[idx].rd  = (u8)(rd  & 31u);
    s->prog[idx].rs1 = (u8)(rs1 & 31u);
    s->prog[idx].rs2 = (u8)(rs2 & 31u);
    s->prog[idx].imm = (i16)imm;
    s->prog_len++;
    sync_words(s);
    return 1;
}

u32 ref_prog_set(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (idx >= s->prog_len || op >= ROP_COUNT) return 0;
    s->prog[idx].op  = (u8)op;
    s->prog[idx].rd  = (u8)(rd  & 31u);
    s->prog[idx].rs1 = (u8)(rs1 & 31u);
    s->prog[idx].rs2 = (u8)(rs2 & 31u);
    s->prog[idx].imm = (i16)imm;
    s->words[idx] = ref_encode_word(&s->prog[idx]);
    return 1;
}

u32 ref_prog_delete(RefreshState *s, u32 idx) {
    if (idx >= s->prog_len) return 0;
    for (u32 i = idx; i + 1u < s->prog_len; i++) s->prog[i] = s->prog[i + 1u];
    s->prog_len--;
    sync_words(s);
    return 1;
}

void ref_load_solution(RefreshState *s, u32 level) {
    if (level >= REF_LEVELS) level = REF_LEVELS - 1u;
    const RefLevelDef *d = &k_levels[level];
    s->level = level;
    s->prog_len = d->sol_len;
    for (u32 i = 0; i < d->sol_len; i++) s->prog[i] = d->sol[i];
    ref_reset_run(s);
}

u32 ref_alive_count(const RefreshState *s) {
    u32 c = 0;
    for (u32 i = 0; i < REF_CELLS; i++) if (s->ttl[i] > 0) c++;
    return c;
}

/* Execute 1 real 32-bit RV32I instruction = 1 tick */
u32 ref_step(RefreshState *s) {
    if (s->status == RSTAT_WON || s->status == RSTAT_POWER) return s->status;
    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= s->prog_len) {
        s->status = RSTAT_HALT;
        return s->status;
    }

    s->last_wrap = 0u;
    u32 w = s->words[s->pc >> 2];
    u32 opcode = w & 0x7Fu;
    u32 rd     = (w >> 7)  & 0x1Fu;
    u32 funct3 = (w >> 12) & 0x7u;
    u32 rs1    = (w >> 15) & 0x1Fu;
    u32 rs2    = (w >> 20) & 0x1Fu;
    u32 funct7 = (w >> 25) & 0x7Fu;
    u32 next_pc = s->pc + 4u;
    u32 mined = 0;
    u32 cell = s->drone_y * REF_W + s->drone_x;

    switch (opcode) {
    case 0x13u: { /* ADDI */
        i32 imm = sext(w >> 20, 12);
        if (funct3 == 0u) s->regs[rd] = s->regs[rs1] + (u32)imm;
        break;
    }
    case 0x33u: { /* ADD / SUB */
        if (funct3 == 0u) {
            if (funct7 == 0x20u) s->regs[rd] = s->regs[rs1] - s->regs[rs2];
            else                 s->regs[rd] = s->regs[rs1] + s->regs[rs2];
        }
        break;
    }
    case 0x03u: { /* LW (MMIO read) */
        i32 imm = sext(w >> 20, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val = 0;
        if (funct3 == 2u && addr >= REF_MMIO_BASE && addr < REF_MMIO_BASE + 20u && (addr & 3u) == 0u) {
            u32 off = addr - REF_MMIO_BASE;
            if (off == REF_OFF_SENSE)      val = (s->ttl[cell] > 0) ? 1u : 0u;
            else if (off == REF_OFF_TICKS) val = (u32)s->ttl[cell];
            else if (off == REF_OFF_POSX)  val = s->drone_x;
        }
        s->regs[rd] = val;
        break;
    }
    case 0x23u: { /* SW (MMIO write) */
        u32 imm_u = ((w >> 7) & 0x1Fu) | (((w >> 25) & 0x7Fu) << 5);
        i32 imm = sext(imm_u, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val  = s->regs[rs2];
        if (funct3 == 2u && addr >= REF_MMIO_BASE && addr < REF_MMIO_BASE + 20u && (addr & 3u) == 0u) {
            u32 off = addr - REF_MMIO_BASE;
            if (off == REF_OFF_MOVE) {
                static const u32 k_dx[4] = { 0u, 1u, 0u, 7u };
                static const u32 k_dy[4] = { 7u, 0u, 1u, 0u };
                u32 dir = val & 3u;
                u32 ox = s->drone_x, oy = s->drone_y;
                s->drone_dir = dir;
                /* Branchless torus wrap: mask low 3 bits */
                s->drone_x = (ox + k_dx[dir]) & 7u;
                s->drone_y = (oy + k_dy[dir]) & 7u;
                if ((dir == 1u && ox == 7u) || (dir == 3u && ox == 0u) ||
                    (dir == 2u && oy == 7u) || (dir == 0u && oy == 0u)) {
                    s->last_wrap = dir + 1u;
                }
            } else if (off == REF_OFF_MINE) {
                s->ttl[cell] = (u16)(s->decay_ticks + 1u);
                mined = 1u;
            } else if (off == REF_OFF_TICKS) {
                s->drone_dir ^= 2u; /* TURN */
            }
        }
        break;
    }
    case 0x63u: { /* BEQ / BNE / BLT / BGE */
        u32 imm_u = (((w >> 8) & 0xFu) << 1)
                  | (((w >> 25) & 0x3Fu) << 5)
                  | (((w >> 7) & 1u) << 11)
                  | (((w >> 31) & 1u) << 12);
        i32 imm = sext(imm_u, 13);
        u32 a = s->regs[rs1], b = s->regs[rs2];
        int take = 0;
        if (funct3 == 0u)      take = (a == b);
        else if (funct3 == 1u) take = (a != b);
        else if (funct3 == 4u) take = ((i32)a <  (i32)b);
        else if (funct3 == 5u) take = ((i32)a >= (i32)b);
        if (take) next_pc = (u32)((i32)s->pc + imm);
        break;
    }
    case 0x6Fu: { /* JAL */
        u32 imm_u = (((w >> 21) & 0x3FFu) << 1)
                  | (((w >> 20) & 1u) << 11)
                  | (((w >> 12) & 0xFFu) << 12)
                  | (((w >> 31) & 1u) << 20);
        i32 imm = sext(imm_u, 21);
        s->regs[rd] = s->pc + 4u;
        next_pc = (u32)((i32)s->pc + imm);
        break;
    }
    default:
        break;
    }

    s->regs[0] = 0u;
    s->pc = next_pc;

    /* Power & DRAM refresh decay tick */
    u32 alive = ref_alive_count(s);
    u32 pdiv = s->power_div ? s->power_div : 1u;
    i32 gen  = (i32)(alive / pdiv);
    i32 cost = 1 + (mined ? 2 : 0);
    i32 delta = gen - cost;
    s->net_last = delta;
    s->power += delta;
    s->ticks++;

    for (u32 i = 0; i < REF_CELLS; i++) {
        if (s->ttl[i] > 0u) s->ttl[i]--;
    }

    if (s->power <= 0) {
        s->power = 0;
        s->status = RSTAT_POWER;
        return s->status;
    }

    u32 alive_after = ref_alive_count(s);
    if (s->goal_ticks == 0u) {
        if (alive_after >= s->goal_cells && s->power >= (i32)s->goal_power) {
            s->status = RSTAT_WON;
            return s->status;
        }
    } else {
        if (alive_after >= s->goal_cells) s->sustain_ticks++;
        else                              s->sustain_ticks = 0u;
        if (s->sustain_ticks >= s->goal_ticks && s->power >= (i32)s->goal_power) {
            s->status = RSTAT_WON;
            return s->status;
        }
    }

    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= s->prog_len) {
        s->status = RSTAT_HALT;
    }
    return s->status;
}

/* --- Named MMIO slot helper & assembly formatter --- */
static const char *mmio_name(i32 off, int is_store) {
    if (off == REF_OFF_MOVE)  return "MOVE";
    if (off == REF_OFF_MINE)  return "MINE";
    if (off == REF_OFF_SENSE) return "SENSE";
    if (off == REF_OFF_TICKS) return is_store ? "TURN" : "TICKS";
    if (off == REF_OFF_POSX)  return "POSX";
    return 0;
}

static u32 fmt_instr(char *out, u32 cap, const RefInstr *in, u32 with_real) {
    Buf b = buf_init(out, cap);
    const char *rd  = k_reg_abi[in->rd  & 31u];
    const char *rs1 = k_reg_abi[in->rs1 & 31u];
    const char *rs2 = k_reg_abi[in->rs2 & 31u];
    switch (in->op) {
    case ROP_LI:
        buf_s(&b, "li "); buf_s(&b, rd); buf_s(&b, ", ");
        if ((in->rd == R_T0 || in->rd == R_T1) && in->imm >= 0 && in->imm <= 3) {
            buf_s(&b, k_dirs[in->imm]);
        } else {
            buf_i(&b, in->imm);
        }
        if (with_real) {
            buf_s(&b, "  # addi "); buf_s(&b, rd); buf_s(&b, ", x0, "); buf_i(&b, in->imm);
        }
        break;
    case ROP_ADDI:
        buf_s(&b, "addi "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1);
        buf_s(&b, ", "); buf_i(&b, in->imm);
        break;
    case ROP_ADD:
        buf_s(&b, "add "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1);
        buf_s(&b, ", "); buf_s(&b, rs2);
        break;
    case ROP_SUB:
        buf_s(&b, "sub "); buf_s(&b, rd); buf_s(&b, ", "); buf_s(&b, rs1);
        buf_s(&b, ", "); buf_s(&b, rs2);
        break;
    case ROP_LW: {
        const char *nm = (in->rs1 == R_GP) ? mmio_name(in->imm, 0) : 0;
        buf_s(&b, "lw "); buf_s(&b, rd); buf_s(&b, ", ");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_c(&b, '('); buf_s(&b, rs1); buf_c(&b, ')');
        break;
    }
    case ROP_SW: {
        const char *nm = (in->rs1 == R_GP) ? mmio_name(in->imm, 1) : 0;
        buf_s(&b, "sw "); buf_s(&b, rs2); buf_s(&b, ", ");
        if (nm) buf_s(&b, nm); else buf_i(&b, in->imm);
        buf_c(&b, '('); buf_s(&b, rs1); buf_c(&b, ')');
        break;
    }
    case ROP_BEQ:
    case ROP_BNE:
    case ROP_BLT:
    case ROP_BGE:
        buf_s(&b, in->op == ROP_BEQ ? "beq " : in->op == ROP_BNE ? "bne "
                : in->op == ROP_BLT ? "blt " : "bge ");
        buf_s(&b, rs1); buf_s(&b, ", "); buf_s(&b, rs2);
        buf_s(&b, ", "); buf_i(&b, in->imm);
        break;
    case ROP_JAL:
        buf_s(&b, "jal "); buf_s(&b, rd); buf_s(&b, ", "); buf_i(&b, in->imm);
        break;
    case ROP_J:
        buf_s(&b, "j "); buf_i(&b, in->imm);
        if (with_real) { buf_s(&b, "  # jal x0, "); buf_i(&b, in->imm); }
        break;
    default:
        buf_s(&b, "nop");
        break;
    }
    return b.n;
}

/* Plain-words caption for Watch / step-by-step teaching */
static u32 fmt_caption(char *out, u32 cap, const RefInstr *in) {
    Buf b = buf_init(out, cap);
    const char *rd  = k_reg_abi[in->rd  & 31u];
    const char *rs1 = k_reg_abi[in->rs1 & 31u];
    const char *rs2 = k_reg_abi[in->rs2 & 31u];
    switch (in->op) {
    case ROP_LI:
        if ((in->rd == R_T0 || in->rd == R_T1) && in->imm >= 0 && in->imm <= 3) {
            buf_s(&b, "Load direction "); buf_s(&b, k_dirs[in->imm]);
            buf_s(&b, " into "); buf_s(&b, rd);
        } else {
            buf_s(&b, "Set counter "); buf_s(&b, rd); buf_s(&b, " = "); buf_i(&b, in->imm);
        }
        break;
    case ROP_SW:
        if (in->rs1 == R_GP && in->imm == REF_OFF_MINE) {
            buf_s(&b, "Press MINE: the bit under the robot lights up to 1!");
        } else if (in->rs1 == R_GP && in->imm == REF_OFF_MOVE) {
            buf_s(&b, "Write "); buf_s(&b, rs2);
            buf_s(&b, " to MOVE: step 1 square (wraps around edges).");
        } else if (in->rs1 == R_GP && in->imm == REF_OFF_TICKS) {
            buf_s(&b, "Press TURN: flip the robot around.");
        } else {
            buf_s(&b, "Store "); buf_s(&b, rs2); buf_s(&b, " to robot panel.");
        }
        break;
    case ROP_LW:
        if (in->rs1 == R_GP && in->imm == REF_OFF_SENSE) {
            buf_s(&b, "Read SENSE into "); buf_s(&b, rd); buf_s(&b, ": 1 if bit is already lit, 0 if faded.");
        } else if (in->rs1 == R_GP && in->imm == REF_OFF_TICKS) {
            buf_s(&b, "Read TICKS into "); buf_s(&b, rd); buf_s(&b, ": ticks left before this bit fades.");
        } else {
            buf_s(&b, "Read POSX into "); buf_s(&b, rd); buf_s(&b, ": current column (0..7).");
        }
        break;
    case ROP_ADDI:
        buf_s(&b, "Add "); buf_i(&b, in->imm); buf_s(&b, " to "); buf_s(&b, rs1);
        buf_s(&b, " (countdown step).");
        break;
    case ROP_BNE:
        if (in->imm < 0) {
            buf_s(&b, "If "); buf_s(&b, rs1); buf_s(&b, " != "); buf_s(&b, rs2);
            buf_s(&b, ", jump back to repeat the loop.");
        } else {
            buf_s(&b, "If "); buf_s(&b, rs1); buf_s(&b, " != "); buf_s(&b, rs2);
            buf_s(&b, ", skip ahead (already lit — save power!).");
        }
        break;
    case ROP_J:
        buf_s(&b, "Jump back to start of loop — repeat forever!");
        break;
    default:
        buf_s(&b, "Run RV32I instruction.");
        break;
    }
    return b.n;
}

/* --- WASM Exports (standalone web/refresh.wasm) --- */
#ifdef __wasm__
RF_EXPORT u32 text_ptr(void) { return (u32)(uintptr_t)g_rf_text; }
#endif

RF_EXPORT void rf_init(u32 level)     { ref_load_level(&g_rf, level); }
RF_EXPORT void rf_reset(void)         { ref_reset_run(&g_rf); }
RF_EXPORT void rf_clear(void)         { ref_prog_clear(&g_rf); }
RF_EXPORT void rf_load_sol(u32 level) { ref_load_solution(&g_rf, level); }
RF_EXPORT u32  rf_step(void)          { return ref_step(&g_rf); }

RF_EXPORT u32 rf_insert(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ref_prog_insert(&g_rf, idx, op, rd, rs1, rs2, imm);
}
RF_EXPORT u32 rf_set(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return ref_prog_set(&g_rf, idx, op, rd, rs1, rs2, imm);
}
RF_EXPORT u32 rf_delete(u32 idx) { return ref_prog_delete(&g_rf, idx); }

RF_EXPORT u32 rf_level(void)        { return g_rf.level; }
RF_EXPORT u32 rf_w(void)            { return g_rf.w; }
RF_EXPORT u32 rf_h(void)            { return g_rf.h; }
RF_EXPORT u32 rf_decay(void)        { return g_rf.decay_ticks; }
RF_EXPORT u32 rf_goal_cells(void)   { return g_rf.goal_cells; }
RF_EXPORT u32 rf_goal_ticks(void)   { return g_rf.goal_ticks; }
RF_EXPORT u32 rf_goal_power(void)   { return g_rf.goal_power; }
RF_EXPORT u32 rf_par(void)          { return g_rf.par; }
RF_EXPORT u32 rf_power_div(void)    { return g_rf.power_div; }
RF_EXPORT u32 rf_drone_x(void)      { return g_rf.drone_x; }
RF_EXPORT u32 rf_drone_y(void)      { return g_rf.drone_y; }
RF_EXPORT u32 rf_drone_dir(void)    { return g_rf.drone_dir; }
RF_EXPORT u32 rf_last_wrap(void)    { return g_rf.last_wrap; }
RF_EXPORT i32 rf_power(void)        { return g_rf.power; }
RF_EXPORT i32 rf_net_last(void)     { return g_rf.net_last; }
RF_EXPORT u32 rf_ticks(void)        { return g_rf.ticks; }
RF_EXPORT u32 rf_sustain(void)      { return g_rf.sustain_ticks; }
RF_EXPORT u32 rf_status(void)       { return g_rf.status; }
RF_EXPORT u32 rf_pc(void)           { return g_rf.pc; }
RF_EXPORT u32 rf_alive(void)        { return ref_alive_count(&g_rf); }
RF_EXPORT u32 rf_prog_len(void)     { return g_rf.prog_len; }
RF_EXPORT u32 rf_cell_ttl(u32 idx)  { return idx < REF_CELLS ? g_rf.ttl[idx] : 0u; }
RF_EXPORT u32 rf_reg(u32 r)         { return r < 32u ? g_rf.regs[r] : 0u; }
RF_EXPORT u32 rf_word(u32 idx)      { return idx < g_rf.prog_len ? g_rf.words[idx] : 0u; }
RF_EXPORT u32 rf_instr_op(u32 idx)  { return idx < g_rf.prog_len ? g_rf.prog[idx].op : 0u; }
RF_EXPORT u32 rf_instr_rd(u32 idx)  { return idx < g_rf.prog_len ? g_rf.prog[idx].rd : 0u; }
RF_EXPORT u32 rf_instr_rs1(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].rs1 : 0u; }
RF_EXPORT u32 rf_instr_rs2(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].rs2 : 0u; }
RF_EXPORT i32 rf_instr_imm(u32 idx) { return idx < g_rf.prog_len ? g_rf.prog[idx].imm : 0; }

RF_EXPORT u32 rf_sol_count(u32 level) { return ref_sol_len(level); }
RF_EXPORT u32 rf_fmt_instr(u32 idx, u32 with_real) {
    if (idx >= g_rf.prog_len) return 0u;
    return fmt_instr(g_rf_text, sizeof g_rf_text, &g_rf.prog[idx], with_real);
}
RF_EXPORT u32 rf_fmt_sol(u32 level, u32 idx) {
    if (idx >= ref_sol_len(level)) return 0u;
    RefInstr in = ref_sol_instr(level, idx);
    return fmt_instr(g_rf_text, sizeof g_rf_text, &in, 0u);
}
RF_EXPORT u32 rf_fmt_caption(u32 idx) {
    if (idx >= g_rf.prog_len) return 0u;
    return fmt_caption(g_rf_text, sizeof g_rf_text, &g_rf.prog[idx]);
}
