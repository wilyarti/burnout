/* BURNOUT: Refresh — I2C Driver Side Puzzle & Logic Analyser (Issue #48).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, fixed-size waveform ring buffer, zero heap allocation, real 32-bit RV32I VM. */
#include "i2c.h"

#ifdef __wasm__
#define I2C_EXPORT __attribute__((visibility("default")))
#else
#define I2C_EXPORT
#endif

extern RefreshState *ref_global_state(void);
extern char *ref_global_text(void);
extern u32 ref_fmt_one(char *out, u32 cap, const RefInstr *in, u32 with_real);

static I2cState g_i2c;

#define R_X0 0
#define R_RA 1
#define R_GP 3
#define R_T0 5
#define R_T1 6
#define R_T2 7
#define R_A0 10
#define R_T3 28

static i32 i2c_sext(u32 v, u32 bits) {
    u32 m = 1u << (bits - 1u);
    return (i32)((v ^ m) - m);
}

/* --- Real I2C Bus State Machine (simplified: no clock stretching or multi-master) --- */
void i2c_bus_init(I2cBus *b) {
    I2cBus z = { 0 };
    *b = z;
    b->sda = 1u;
    b->scl = 1u;
}

void i2c_bus_write(I2cBus *b, u32 gpio_val) {
    u8 nsda = (u8)(gpio_val & 1u);
    u8 nscl = (u8)((gpio_val >> 1) & 1u);

    /* START: SDA falls while SCL is high */
    if (b->scl == 1u && nscl == 1u && b->sda == 1u && nsda == 0u) {
        b->started = 1u;
        b->stopped = 0u;
        b->ack_phase = 0u;
        b->slave_ack = 0u;
        b->bit_cnt = 0u;
        b->shift_reg = 0u;
        b->rx_len = 0u;
    }
    /* STOP: SDA rises while SCL is high */
    else if (b->scl == 1u && nscl == 1u && b->sda == 0u && nsda == 1u) {
        if (b->started) {
            b->stopped = 1u;
            if (b->rx_len >= 3u &&
                b->rx_bytes[0] == I2C_DRILL_W &&
                b->rx_bytes[1] == 0x00u &&
                b->rx_bytes[2] == 0x01u) {
                b->tx_ok = 1u;
            }
        }
    }
    /* SCL rising edge: sample data bit (MSB first), or latch 9th ACK clock */
    else if (b->scl == 0u && nscl == 1u) {
        if (b->ack_phase == 0u) {
            b->shift_reg = (u8)((b->shift_reg << 1) | nsda);
            b->bit_cnt++;
            if (b->bit_cnt == 8u) {
                if (b->rx_len < 8u) b->rx_bytes[b->rx_len++] = b->shift_reg;
                b->ack_phase = 1u;
                /* Drill at 0x2A (write byte 0x54) ACKs valid addr, reg 0x00, and val 0x01 */
                if ((b->rx_len == 1u && b->rx_bytes[0] == I2C_DRILL_W) ||
                    (b->rx_len == 2u && b->rx_bytes[0] == I2C_DRILL_W && b->rx_bytes[1] == 0x00u) ||
                    (b->rx_len == 3u && b->rx_bytes[0] == I2C_DRILL_W && b->rx_bytes[1] == 0x00u && b->rx_bytes[2] == 0x01u)) {
                    b->slave_ack = 1u;
                } else {
                    b->slave_ack = 0u;
                }
            }
        } else if (b->ack_phase == 1u) {
            b->ack_phase = 2u; /* 9th clock high: slave holds ACK on SDA */
        }
    }
    /* SCL falling edge after 9th ACK clock: release ACK and prepare next byte */
    else if (b->scl == 1u && nscl == 0u) {
        if (b->ack_phase == 2u) {
            b->ack_phase = 0u;
            b->slave_ack = 0u;
            b->bit_cnt = 0u;
            b->shift_reg = 0u;
        }
    }

    b->sda = nsda;
    b->scl = nscl;
}

u32 i2c_bus_read(I2cBus *b) {
    if (b->ack_phase && b->slave_ack) {
        b->ack_reads++;
        return 0u; /* Slave pulls SDA low for ACK */
    }
    return (u32)b->sda;
}

/* --- 5-step reference RV32I drivers --- */
/* Step 0: START (SDA falls while SCL is high) */
static const RefInstr k_i2c_sol0[] = {
    { ROP_LI, R_T0, 0,    0,    3 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI, R_T0, 0,    0,    2 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
};

/* Step 1: Send one bit (1): set SDA=1, pulse SCL 0 -> 1 -> 0 */
static const RefInstr k_i2c_sol1[] = {
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI, R_T0, 0,    0,    3 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
};

/* Step 2: Send a byte (0x54 = Drill addr 0x2A + W) MSB-first */
static const RefInstr k_i2c_sol2[] = {
    { ROP_LI,   R_A0, 0,    0,    I2C_DRILL_W },
    { ROP_LI,   R_T2, 0,    0,    8 },
    { ROP_SRLI, R_T0, R_A0, 0,    7 },
    { ROP_ANDI, R_T0, R_T0, 0,    1 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_ADDI, R_T0, R_T0, 0,    2 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_ADDI, R_T0, R_T0, 0,   -2 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_SLLI, R_A0, R_A0, 0,    1 },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -36 },
};

/* Step 3: ACK check (release SDA, pulse SCL, lw GPIO -> 0, bne retry) */
static const RefInstr k_i2c_sol3[] = {
    { ROP_LI,  R_T0, 0,    0,    1 },
    { ROP_SW,  0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI,  R_T0, 0,    0,    3 },
    { ROP_SW,  0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LW,  R_T1, R_GP, 0,    REF_OFF_GPIO },
    { ROP_LI,  R_T0, 0,    0,    1 },
    { ROP_SW,  0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_BNE, 0,    R_T1, R_X0, -24 },
};

/* Step 4: Full Drill Write: START -> 0x54 (addr+W) -> 0x00 (reg) -> 0x01 (spin up) -> STOP -> ret */
static const RefInstr k_i2c_sol4[] = {
    /* 00 */ { ROP_LI,   R_T0, 0,    0,    3 },
    /* 04 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /* 08 */ { ROP_LI,   R_T0, 0,    0,    2 },             /* START */
    /* 12 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /* 16 */ { ROP_LI,   R_A0, 0,    0,    I2C_DRILL_W },   /* 0x54 = 0x2A<<1 | W */
    /* 20 */ { ROP_JAL,  R_T3, 0,    0,    40 },            /* call send_byte (pc=60) */
    /* 24 */ { ROP_LI,   R_A0, 0,    0,    0 },             /* reg 0x00 */
    /* 28 */ { ROP_JAL,  R_T3, 0,    0,    32 },            /* call send_byte (pc=60) */
    /* 32 */ { ROP_LI,   R_A0, 0,    0,    1 },             /* val 0x01 */
    /* 36 */ { ROP_JAL,  R_T3, 0,    0,    24 },            /* call send_byte (pc=60) */
    /* 40 */ { ROP_LI,   R_T0, 0,    0,    2 },             /* STOP prep: SDA=0, SCL=1 */
    /* 44 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /* 48 */ { ROP_LI,   R_T0, 0,    0,    3 },             /* STOP: SDA=1, SCL=1 */
    /* 52 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /* 56 */ { ROP_JALR, R_X0, R_RA, 0,    0 },             /* ret to caller */
    /* 60 send_byte: */
    /* 60 */ { ROP_LI,   R_T2, 0,    0,    8 },
    /* 64 */ { ROP_SRLI, R_T0, R_A0, 0,    7 },
    /* 68 */ { ROP_ANDI, R_T0, R_T0, 0,    1 },
    /* 72 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /* 76 */ { ROP_ADDI, R_T0, R_T0, 0,    2 },
    /* 80 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /* 84 */ { ROP_ADDI, R_T0, R_T0, 0,   -2 },
    /* 88 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /* 92 */ { ROP_SLLI, R_A0, R_A0, 0,    1 },
    /* 96 */ { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    /*100 */ { ROP_BNE,  0,    R_T2, R_X0, -36 },
    /*104 */ { ROP_LI,   R_T0, 0,    0,    3 },             /* ACK clock */
    /*108 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /*112 */ { ROP_LW,   R_T1, R_GP, 0,    REF_OFF_GPIO },
    /*116 */ { ROP_LI,   R_T0, 0,    0,    1 },
    /*120 */ { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    /*124 */ { ROP_JALR, R_X0, R_T3, 0,    0 },             /* return to drill_init */
};

typedef struct {
    u32 sol_len;
    const RefInstr *sol;
} I2cStepDef;

static const I2cStepDef k_i2c_steps[I2C_STEPS] = {
    { 4u,  k_i2c_sol0 },
    { 6u,  k_i2c_sol1 },
    { 12u, k_i2c_sol2 },
    { 8u,  k_i2c_sol3 },
    { 32u, k_i2c_sol4 },
};

u32 i2c_sol_len(u32 step_idx) {
    if (step_idx >= I2C_STEPS) step_idx = I2C_STEPS - 1u;
    return k_i2c_steps[step_idx].sol_len;
}

RefInstr i2c_sol_instr(u32 step_idx, u32 idx) {
    if (step_idx >= I2C_STEPS) step_idx = I2C_STEPS - 1u;
    if (idx >= k_i2c_steps[step_idx].sol_len) {
        RefInstr z = { 0, 0, 0, 0, 0 };
        return z;
    }
    return k_i2c_steps[step_idx].sol[idx];
}

static void i2c_sync_words(I2cState *s) {
    for (u32 i = 0; i < s->prog_len; i++) s->words[i] = ref_encode_word(&s->prog[i]);
}

static void i2c_record_sample(I2cState *s) {
    if (s->trace_len < I2C_WAVE_CAP) {
        s->trace_sda[s->trace_len] = (s->bus.ack_phase && s->bus.slave_ack) ? 0u : s->bus.sda;
        s->trace_scl[s->trace_len] = s->bus.scl;
        s->trace_len++;
    }
}

static void i2c_setup_bus_for_step(I2cState *s) {
    i2c_bus_init(&s->bus);
    if (s->step_idx == 1u || s->step_idx == 2u) {
        s->bus.started = 1u;
        s->bus.scl = 0u;
        s->bus.sda = 0u;
    } else if (s->step_idx == 3u) {
        /* Pre-armed right after 8th bit of 0x54 so slave holds ACK=0 on 9th clock */
        s->bus.started = 1u;
        s->bus.scl = 0u;
        s->bus.sda = 1u;
        s->bus.bit_cnt = 8u;
        s->bus.rx_bytes[0] = I2C_DRILL_W;
        s->bus.rx_len = 1u;
        s->bus.ack_phase = 1u;
        s->bus.slave_ack = 1u;
    }
    s->trace_len = 0u;
    i2c_record_sample(s);
}

static u32 i2c_check_goal(const I2cState *s) {
    switch (s->step_idx) {
    case 0u: return s->bus.started == 1u;
    case 1u: return s->bus.bit_cnt >= 1u && (s->bus.shift_reg & 1u) == 1u && s->bus.scl == 0u;
    case 2u: return s->bus.rx_len >= 1u && s->bus.rx_bytes[0] == I2C_DRILL_W;
    case 3u: return s->bus.ack_reads >= 1u && s->regs[R_T1] == 0u && s->bus.ack_phase == 0u;
    case 4u: return s->bus.tx_ok == 1u;
    default: return 0u;
    }
}

/* Precompute target waveform by running the step's reference driver on a scratch state */
static void i2c_compute_target_wave(I2cState *s) {
    I2cState tmp;
    I2cState z = { 0 };
    tmp = z;
    tmp.step_idx = s->step_idx;
    const I2cStepDef *d = &k_i2c_steps[s->step_idx];
    tmp.prog_len = d->sol_len;
    for (u32 i = 0; i < d->sol_len; i++) tmp.prog[i] = d->sol[i];
    i2c_reset_run(&tmp);
    u32 guard = 0u;
    while (tmp.status == RSTAT_READY && guard++ < 500u) i2c_step(&tmp);
    s->tgt_len = tmp.trace_len;
    for (u32 i = 0; i < tmp.trace_len; i++) {
        s->tgt_sda[i] = tmp.trace_sda[i];
        s->tgt_scl[i] = tmp.trace_scl[i];
    }
}

void i2c_init_fresh(I2cState *s) {
    I2cState z = { 0 };
    *s = z;
    i2c_load_step(s, 0u);
}

void i2c_reset_run(I2cState *s) {
    s->status = RSTAT_READY;
    s->ticks = 0u;
    s->pc = 0u;
    for (u32 i = 0; i < 32u; i++) s->regs[i] = 0u;
    s->regs[R_GP] = REF_MMIO_BASE;
    s->regs[R_RA] = 0xFFFF0000u; /* sentinel return address so `ret` halts cleanly in side puzzle */
    i2c_setup_bus_for_step(s);
    i2c_sync_words(s);
}

void i2c_load_step(I2cState *s, u32 step_idx) {
    if (step_idx >= I2C_STEPS) step_idx = I2C_STEPS - 1u;
    s->step_idx = step_idx;
    s->prog_len = 0u;
    i2c_compute_target_wave(s);
    i2c_reset_run(s);
}

void i2c_prog_clear(I2cState *s) {
    s->prog_len = 0u;
    i2c_reset_run(s);
}

u32 i2c_prog_insert(I2cState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (op >= ROP_COUNT || s->prog_len >= I2C_MAX_PROG) return 0u;
    if (idx > s->prog_len) idx = s->prog_len;
    for (u32 i = s->prog_len; i > idx; i--) s->prog[i] = s->prog[i - 1u];
    s->prog[idx].op  = (u8)op;
    s->prog[idx].rd  = (u8)(rd  & 31u);
    s->prog[idx].rs1 = (u8)(rs1 & 31u);
    s->prog[idx].rs2 = (u8)(rs2 & 31u);
    s->prog[idx].imm = (i16)imm;
    s->prog_len++;
    i2c_sync_words(s);
    return 1u;
}

u32 i2c_prog_set(I2cState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (idx >= s->prog_len || op >= ROP_COUNT) return 0u;
    s->prog[idx].op  = (u8)op;
    s->prog[idx].rd  = (u8)(rd  & 31u);
    s->prog[idx].rs1 = (u8)(rs1 & 31u);
    s->prog[idx].rs2 = (u8)(rs2 & 31u);
    s->prog[idx].imm = (i16)imm;
    s->words[idx] = ref_encode_word(&s->prog[idx]);
    return 1u;
}

u32 i2c_prog_delete(I2cState *s, u32 idx) {
    if (idx >= s->prog_len) return 0u;
    for (u32 i = idx; i + 1u < s->prog_len; i++) s->prog[i] = s->prog[i + 1u];
    s->prog_len--;
    i2c_sync_words(s);
    return 1u;
}

void i2c_load_solution(I2cState *s, u32 step_idx) {
    if (step_idx >= I2C_STEPS) step_idx = I2C_STEPS - 1u;
    const I2cStepDef *d = &k_i2c_steps[step_idx];
    s->step_idx = step_idx;
    s->prog_len = d->sol_len;
    for (u32 i = 0; i < d->sol_len; i++) s->prog[i] = d->sol[i];
    i2c_compute_target_wave(s);
    i2c_reset_run(s);
}

/* Execute 1 real 32-bit RV32I instruction on the I2C side puzzle */
u32 i2c_step(I2cState *s) {
    if (s->status == RSTAT_WON) return s->status;
    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= s->prog_len) {
        s->status = RSTAT_HALT;
        return s->status;
    }

    li_reset(&s->lockin);
    u32 w = s->words[s->pc >> 2];
    u32 opcode = w & 0x7Fu;
    u32 rd     = (w >> 7)  & 0x1Fu;
    u32 funct3 = (w >> 12) & 0x7u;
    u32 rs1    = (w >> 15) & 0x1Fu;
    u32 rs2    = (w >> 20) & 0x1Fu;
    u32 funct7 = (w >> 25) & 0x7Fu;
    u32 next_pc = s->pc + 4u;

    switch (opcode) {
    case 0x13u: {
        i32 imm = i2c_sext(w >> 20, 12);
        u32 shamt = (w >> 20) & 0x1Fu;
        if (funct3 == 0u)      s->regs[rd] = s->regs[rs1] + (u32)imm;
        else if (funct3 == 7u) s->regs[rd] = s->regs[rs1] & (u32)imm;
        else if (funct3 == 1u) s->regs[rd] = s->regs[rs1] << shamt;
        else if (funct3 == 5u) s->regs[rd] = s->regs[rs1] >> shamt;
        break;
    }
    case 0x33u: {
        if (funct3 == 0u) {
            if (funct7 == 0x20u) s->regs[rd] = s->regs[rs1] - s->regs[rs2];
            else                 s->regs[rd] = s->regs[rs1] + s->regs[rs2];
        } else if (funct3 == 4u) s->regs[rd] = s->regs[rs1] ^ s->regs[rs2];
        else if (funct3 == 6u)   s->regs[rd] = s->regs[rs1] | s->regs[rs2];
        break;
    }
    case 0x03u: { /* LW GPIO(gp) */
        i32 imm = i2c_sext(w >> 20, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val = 0u;
        if (funct3 == 2u && addr == REF_MMIO_BASE + REF_OFF_GPIO) {
            val = i2c_bus_read(&s->bus);
        }
        s->regs[rd] = val;
        break;
    }
    case 0x23u: { /* SW GPIO(gp) */
        u32 imm_u = ((w >> 7) & 0x1Fu) | (((w >> 25) & 0x7Fu) << 5);
        i32 imm = i2c_sext(imm_u, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        if (funct3 == 2u && addr == REF_MMIO_BASE + REF_OFF_GPIO) {
            i2c_bus_write(&s->bus, s->regs[rs2]);
            i2c_record_sample(s);
        }
        break;
    }
    case 0x63u: {
        u32 imm_u = (((w >> 8) & 0xFu) << 1)
                  | (((w >> 25) & 0x3Fu) << 5)
                  | (((w >> 7) & 1u) << 11)
                  | (((w >> 31) & 1u) << 12);
        i32 imm = i2c_sext(imm_u, 13);
        u32 a = s->regs[rs1], b = s->regs[rs2];
        int take = 0;
        if (funct3 == 0u)      take = (a == b);
        else if (funct3 == 1u) take = (a != b);
        else if (funct3 == 4u) take = ((i32)a <  (i32)b);
        else if (funct3 == 5u) take = ((i32)a >= (i32)b);
        if (take) next_pc = (u32)((i32)s->pc + imm);
        break;
    }
    case 0x6Fu: {
        u32 imm_u = (((w >> 21) & 0x3FFu) << 1)
                  | (((w >> 20) & 1u) << 11)
                  | (((w >> 12) & 0xFFu) << 12)
                  | (((w >> 31) & 1u) << 20);
        i32 imm = i2c_sext(imm_u, 21);
        s->regs[rd] = s->pc + 4u;
        next_pc = (u32)((i32)s->pc + imm);
        break;
    }
    case 0x67u: {
        i32 imm = i2c_sext(w >> 20, 12);
        u32 target = (s->regs[rs1] + (u32)imm) & ~1u;
        s->regs[rd] = s->pc + 4u;
        next_pc = target;
        break;
    }
    default:
        break;
    }

    s->regs[0] = 0u;
    s->pc = next_pc;
    s->ticks++;

    if (i2c_check_goal(s)) {
        s->status = RSTAT_WON;
        s->done_mask |= (1u << s->step_idx);
        li_trigger(&s->lockin, 0xFFu, s->prog_len);
        if (s->step_idx == 4u) {
            s->drill_unlocked = 1u;
            s->lib_len = s->prog_len;
            for (u32 i = 0; i < s->prog_len; i++) {
                s->lib_prog[i]  = s->prog[i];
                s->lib_words[i] = s->words[i];
            }
            ref_set_drill_lib(ref_global_state(), s->lib_prog, s->lib_len);
        }
        return s->status;
    }

    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= s->prog_len) {
        s->status = RSTAT_HALT;
    }
    return s->status;
}

/* --- WASM Exports for I2C Side Puzzle --- */
I2C_EXPORT void i2c_w_init(void)         { i2c_init_fresh(&g_i2c); }
I2C_EXPORT void i2c_w_load(u32 step)     { i2c_load_step(&g_i2c, step); }
I2C_EXPORT void i2c_w_reset(void)        { i2c_reset_run(&g_i2c); }
I2C_EXPORT void i2c_w_clear(void)        { i2c_prog_clear(&g_i2c); }
I2C_EXPORT void i2c_w_load_sol(u32 step) { i2c_load_solution(&g_i2c, step); }
I2C_EXPORT u32  i2c_w_step(void)         { return i2c_step(&g_i2c); }
I2C_EXPORT u32  i2c_w_insert(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return i2c_prog_insert(&g_i2c, idx, op, rd, rs1, rs2, imm);
}
I2C_EXPORT u32  i2c_w_set(u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    return i2c_prog_set(&g_i2c, idx, op, rd, rs1, rs2, imm);
}
I2C_EXPORT u32  i2c_w_delete(u32 idx)    { return i2c_prog_delete(&g_i2c, idx); }
I2C_EXPORT u32  i2c_w_step_idx(void)     { return g_i2c.step_idx; }
I2C_EXPORT u32  i2c_w_done_mask(void)    { return g_i2c.done_mask; }
I2C_EXPORT u32  i2c_w_drill_ok(void)     { return g_i2c.drill_unlocked; }
I2C_EXPORT u32  i2c_w_status(void)       { return g_i2c.status; }
I2C_EXPORT u32  i2c_w_pc(void)           { return g_i2c.pc; }
I2C_EXPORT u32  i2c_w_prog_len(void)     { return g_i2c.prog_len; }
I2C_EXPORT u32  i2c_w_lib_len(void)      { return g_i2c.lib_len; }
I2C_EXPORT u32  i2c_w_trace_len(void)    { return g_i2c.trace_len; }
I2C_EXPORT u32  i2c_w_trace_sda(u32 i)   { return i < g_i2c.trace_len ? g_i2c.trace_sda[i] : 1u; }
I2C_EXPORT u32  i2c_w_trace_scl(u32 i)   { return i < g_i2c.trace_len ? g_i2c.trace_scl[i] : 1u; }
I2C_EXPORT u32  i2c_w_tgt_len(void)      { return g_i2c.tgt_len; }
I2C_EXPORT u32  i2c_w_tgt_sda(u32 i)     { return i < g_i2c.tgt_len ? g_i2c.tgt_sda[i] : 1u; }
I2C_EXPORT u32  i2c_w_tgt_scl(u32 i)     { return i < g_i2c.tgt_len ? g_i2c.tgt_scl[i] : 1u; }
I2C_EXPORT u32  i2c_w_rx_len(void)       { return g_i2c.bus.rx_len; }
I2C_EXPORT u32  i2c_w_rx_byte(u32 i)     { return i < g_i2c.bus.rx_len ? g_i2c.bus.rx_bytes[i] : 0u; }
I2C_EXPORT u32  i2c_w_sol_count(u32 st)  { return i2c_sol_len(st); }
I2C_EXPORT u32  i2c_w_fmt_instr(u32 idx) {
    if (idx >= g_i2c.prog_len) return 0u;
    return ref_fmt_one(ref_global_text(), 256u, &g_i2c.prog[idx], 0u);
}
I2C_EXPORT u32  i2c_w_fmt_sol(u32 st, u32 idx) {
    if (idx >= i2c_sol_len(st)) return 0u;
    RefInstr in = i2c_sol_instr(st, idx);
    return ref_fmt_one(ref_global_text(), 256u, &in, 0u);
}
I2C_EXPORT u32  i2c_w_fmt_lib(u32 idx) {
    if (idx >= g_i2c.lib_len) return 0u;
    return ref_fmt_one(ref_global_text(), 256u, &g_i2c.lib_prog[idx], 0u);
}
I2C_EXPORT u32  i2c_w_sol_op(u32 st, u32 idx)  { return i2c_sol_instr(st, idx).op; }
I2C_EXPORT u32  i2c_w_sol_rd(u32 st, u32 idx)  { return i2c_sol_instr(st, idx).rd; }
I2C_EXPORT u32  i2c_w_sol_rs1(u32 st, u32 idx) { return i2c_sol_instr(st, idx).rs1; }
I2C_EXPORT u32  i2c_w_sol_rs2(u32 st, u32 idx) { return i2c_sol_instr(st, idx).rs2; }
I2C_EXPORT i32  i2c_w_sol_imm(u32 st, u32 idx) { return i2c_sol_instr(st, idx).imm; }
