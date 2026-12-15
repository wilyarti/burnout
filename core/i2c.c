/* BURNOUT: Refresh — Hardware Bus Driver Side Puzzles (I2C, SPI, UART) & Logic Analyser.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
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

/* --- Real I2C, SPI, and UART Bus State Machines --- */
void i2c_bus_init(I2cBus *b) {
    I2cBus z = { 0 };
    *b = z;
    b->sda = 1u;
    b->scl = 1u;
    b->spi_cs = 1u;
    b->uart_tx = 1u;
}

void i2c_bus_write(I2cBus *b, u32 gpio_val) {
    u8 nsda = (u8)(gpio_val & 1u);
    u8 nscl = (u8)((gpio_val >> 1) & 1u);

    if (b->scl == 1u && nscl == 1u && b->sda == 1u && nsda == 0u) {
        b->started = 1u; b->stopped = 0u; b->ack_phase = 0u; b->slave_ack = 0u;
        b->bit_cnt = 0u; b->shift_reg = 0u; b->rx_len = 0u;
    } else if (b->scl == 1u && nscl == 1u && b->sda == 0u && nsda == 1u) {
        if (b->started) {
            b->stopped = 1u;
            if (b->rx_len >= 3u &&
                b->rx_bytes[0] == I2C_DRILL_W &&
                b->rx_bytes[1] == 0x00u &&
                b->rx_bytes[2] == 0x01u) {
                b->tx_ok = 1u;
            }
        }
    } else if (b->scl == 0u && nscl == 1u) {
        if (b->ack_phase == 0u) {
            b->shift_reg = (u8)((b->shift_reg << 1) | nsda);
            b->bit_cnt++;
            if (b->bit_cnt == 8u) {
                if (b->rx_len < 8u) b->rx_bytes[b->rx_len++] = b->shift_reg;
                b->ack_phase = 1u;
                if ((b->rx_len == 1u && b->rx_bytes[0] == I2C_DRILL_W) ||
                    (b->rx_len == 2u && b->rx_bytes[0] == I2C_DRILL_W && b->rx_bytes[1] == 0x00u) ||
                    (b->rx_len == 3u && b->rx_bytes[0] == I2C_DRILL_W && b->rx_bytes[1] == 0x00u && b->rx_bytes[2] == 0x01u)) {
                    b->slave_ack = 1u;
                } else {
                    b->slave_ack = 0u;
                }
            }
        } else if (b->ack_phase == 1u) {
            b->ack_phase = 2u;
        }
    } else if (b->scl == 1u && nscl == 0u) {
        if (b->ack_phase == 2u) {
            b->ack_phase = 0u; b->slave_ack = 0u; b->bit_cnt = 0u; b->shift_reg = 0u;
        }
    }
    b->sda = nsda;
    b->scl = nscl;
}

u32 i2c_bus_read(I2cBus *b) {
    if (b->ack_phase && b->slave_ack) {
        b->ack_reads++;
        return 0u;
    }
    return (u32)b->sda;
}

/* SPI Mode 0: bit0=CS (active low), bit1=SCLK, bit2=MOSI; MISO returns miso_byte MSB-first */
void spi_bus_write(I2cBus *b, u32 spi_val, u8 miso_byte) {
    u8 ncs   = (u8)(spi_val & 1u);
    u8 nsclk = (u8)((spi_val >> 1) & 1u);
    u8 nmosi = (u8)((spi_val >> 2) & 1u);
    if (b->spi_cs == 1u && ncs == 0u) {
        b->spi_bits = 0u; b->spi_rx = 0u; b->spi_ok = 0u;
        b->spi_miso = (u8)((miso_byte >> 7) & 1u);
    } else if (ncs == 0u && b->spi_sclk == 0u && nsclk == 1u) {
        b->spi_rx = (u8)((b->spi_rx << 1) | nmosi);
        b->spi_bits++;
        u32 next_bit = b->spi_bits < 8u ? (7u - b->spi_bits) : 0u;
        b->spi_miso = (u8)((miso_byte >> next_bit) & 1u);
    } else if (b->spi_cs == 0u && ncs == 1u) {
        if (b->spi_bits >= 8u && b->spi_rx == SPI_SCAN_CMD) b->spi_ok = 1u;
    }
    b->spi_cs = ncs;
    b->spi_sclk = nsclk;
    b->spi_mosi = nmosi;
}

u32 spi_bus_read(const I2cBus *b) {
    return (u32)b->spi_miso;
}

/* UART 8N1 TX: bit0=TX. Idle=1, Start=0, 8 data bits LSB-first, Stop=1 */
void uart_bus_write(I2cBus *b, u32 uart_val) {
    u8 ntx = (u8)(uart_val & 1u);
    if (!b->uart_active) {
        if (b->uart_tx == 1u && ntx == 0u) {
            b->uart_active = 1u;
            b->uart_bits = 0u;
            b->uart_shift = 0u;
        }
    } else if (b->uart_bits < 8u) {
        b->uart_shift |= (u8)(ntx << b->uart_bits);
        b->uart_bits++;
    } else {
        /* Stop bit must be 1 */
        if (ntx == 1u && b->uart_shift == UART_SYNC_BYTE) b->uart_ok = 1u;
        b->uart_active = 0u;
    }
    b->uart_tx = ntx;
}

/* --- Reference RV32I drivers --- */
static const RefInstr k_i2c_sol0[] = {
    { ROP_LI, R_T0, 0,    0,    3 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI, R_T0, 0,    0,    2 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
};
static const RefInstr k_i2c_sol1[] = {
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI, R_T0, 0,    0,    3 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI, R_T0, 0,    0,    1 },
    { ROP_SW, 0,    R_GP, R_T0, REF_OFF_GPIO },
};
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
static const RefInstr k_i2c_sol4[] = {
    { ROP_LI,   R_T0, 0,    0,    3 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI,   R_T0, 0,    0,    2 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI,   R_A0, 0,    0,    I2C_DRILL_W },
    { ROP_JAL,  R_T3, 0,    0,    40 },
    { ROP_LI,   R_A0, 0,    0,    0 },
    { ROP_JAL,  R_T3, 0,    0,    32 },
    { ROP_LI,   R_A0, 0,    0,    1 },
    { ROP_JAL,  R_T3, 0,    0,    24 },
    { ROP_LI,   R_T0, 0,    0,    2 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LI,   R_T0, 0,    0,    3 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_JALR, R_X0, R_RA, 0,    0 },
    /* send_byte: */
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
    { ROP_LI,   R_T0, 0,    0,    3 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_LW,   R_T1, R_GP, 0,    REF_OFF_GPIO },
    { ROP_LI,   R_T0, 0,    0,    1 },
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_GPIO },
    { ROP_JALR, R_X0, R_T3, 0,    0 },
};

/* Step 5: SPI 4-wire Scanner (CS=0, shift out 0x05 MSB-first, shift in MISO -> a0, CS=1, ret) */
static const RefInstr k_spi_sol5[] = {
    { ROP_LI,   R_T0, 0,    0,    0 },            /* CS=0, SCLK=0, MOSI=0 */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_SPI },
    { ROP_LI,   R_T1, 0,    0,    SPI_SCAN_CMD }, /* 0x05 */
    { ROP_LI,   R_A0, 0,    0,    0 },            /* MISO accumulator */
    { ROP_LI,   R_T2, 0,    0,    8 },
    /* loop (pc=20): */
    { ROP_SRLI, R_T0, R_T1, 0,    7 },            /* MSB -> bit0 */
    { ROP_ANDI, R_T0, R_T0, 0,    1 },
    { ROP_SLLI, R_T0, R_T0, 0,    2 },            /* MOSI = bit2, CS=0, SCLK=0 */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_SPI },
    { ROP_LW,   R_T3, R_GP, 0,    REF_OFF_SPI },  /* read MISO */
    { ROP_SLLI, R_A0, R_A0, 0,    1 },
    { ROP_OR,   R_A0, R_A0, R_T3, 0 },
    { ROP_ADDI, R_T0, R_T0, 0,    2 },            /* SCLK=1 */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_SPI },
    { ROP_ADDI, R_T0, R_T0, 0,   -2 },            /* SCLK=0 */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_SPI },
    { ROP_SLLI, R_T1, R_T1, 0,    1 },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -52 },          /* back 13 instrs -> pc=20 */
    { ROP_LI,   R_T0, 0,    0,    1 },            /* CS=1 (end frame) */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_SPI },
    { ROP_JALR, R_X0, R_RA, 0,    0 },            /* ret */
};

/* Step 6: UART 8N1 Beacon TX (Start=0, 8 bits LSB-first of 0xA5, Stop=1, ret) */
static const RefInstr k_uart_sol6[] = {
    { ROP_LI,   R_T0, 0,    0,    1 },            /* idle TX=1 */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_UART },
    { ROP_LI,   R_T0, 0,    0,    0 },            /* START bit = 0 */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_UART },
    { ROP_LI,   R_A0, 0,    0,    UART_SYNC_BYTE }, /* 0xA5 */
    { ROP_LI,   R_T2, 0,    0,    8 },
    /* loop (pc=24): */
    { ROP_ANDI, R_T0, R_A0, 0,    1 },            /* LSB -> TX */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_UART },
    { ROP_SRLI, R_A0, R_A0, 0,    1 },
    { ROP_ADDI, R_T2, R_T2, 0,   -1 },
    { ROP_BNE,  0,    R_T2, R_X0, -16 },          /* back 4 instrs -> pc=24 */
    { ROP_LI,   R_T0, 0,    0,    1 },            /* STOP bit = 1 */
    { ROP_SW,   0,    R_GP, R_T0, REF_OFF_UART },
    { ROP_JALR, R_X0, R_RA, 0,    0 },            /* ret */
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
    { 22u, k_spi_sol5 },
    { 14u, k_uart_sol6 },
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
    if (s->trace_len >= I2C_WAVE_CAP) return;
    if (s->step_idx == 5u) {
        s->trace_sda[s->trace_len] = s->bus.spi_mosi;
        s->trace_scl[s->trace_len] = s->bus.spi_sclk;
    } else if (s->step_idx == 6u) {
        s->trace_sda[s->trace_len] = s->bus.uart_tx;
        s->trace_scl[s->trace_len] = s->bus.uart_active;
    } else {
        s->trace_sda[s->trace_len] = (s->bus.ack_phase && s->bus.slave_ack) ? 0u : s->bus.sda;
        s->trace_scl[s->trace_len] = s->bus.scl;
    }
    s->trace_len++;
}

static void i2c_setup_bus_for_step(I2cState *s) {
    i2c_bus_init(&s->bus);
    if (s->step_idx == 1u || s->step_idx == 2u) {
        s->bus.started = 1u; s->bus.scl = 0u; s->bus.sda = 0u;
    } else if (s->step_idx == 3u) {
        s->bus.started = 1u; s->bus.scl = 0u; s->bus.sda = 1u;
        s->bus.bit_cnt = 8u; s->bus.rx_bytes[0] = I2C_DRILL_W; s->bus.rx_len = 1u;
        s->bus.ack_phase = 1u; s->bus.slave_ack = 1u;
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
    case 5u: return s->bus.spi_ok == 1u;
    case 6u: return s->bus.uart_ok == 1u;
    default: return 0u;
    }
}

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
    s->regs[R_RA] = 0xFFFF0000u;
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
    case 0x03u: {
        i32 imm = i2c_sext(w >> 20, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        u32 val = 0u;
        if (funct3 == 2u && addr == REF_MMIO_BASE + REF_OFF_GPIO)     val = i2c_bus_read(&s->bus);
        else if (funct3 == 2u && addr == REF_MMIO_BASE + REF_OFF_SPI) val = spi_bus_read(&s->bus);
        s->regs[rd] = val;
        break;
    }
    case 0x23u: {
        u32 imm_u = ((w >> 7) & 0x1Fu) | (((w >> 25) & 0x7Fu) << 5);
        i32 imm = i2c_sext(imm_u, 12);
        u32 addr = s->regs[rs1] + (u32)imm;
        if (funct3 == 2u && addr == REF_MMIO_BASE + REF_OFF_GPIO) {
            i2c_bus_write(&s->bus, s->regs[rs2]);
            i2c_record_sample(s);
        } else if (funct3 == 2u && addr == REF_MMIO_BASE + REF_OFF_SPI) {
            spi_bus_write(&s->bus, s->regs[rs2], 0x5Au);
            i2c_record_sample(s);
        } else if (funct3 == 2u && addr == REF_MMIO_BASE + REF_OFF_UART) {
            uart_bus_write(&s->bus, s->regs[rs2]);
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
        } else if (s->step_idx == 5u) {
            s->spi_unlocked = 1u;
            ref_set_spi_lib(ref_global_state(), s->prog, s->prog_len);
        } else if (s->step_idx == 6u) {
            s->uart_unlocked = 1u;
            ref_set_uart_lib(ref_global_state(), s->prog, s->prog_len);
        }
        return s->status;
    }

    if ((s->pc & 3u) != 0u || (s->pc >> 2) >= s->prog_len) {
        s->status = RSTAT_HALT;
    }
    return s->status;
}

/* --- WASM Exports --- */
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
