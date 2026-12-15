/* BURNOUT: Refresh — I2C Driver Side Puzzle & Logic Analyser (Issue #48).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, fixed-size waveform ring buffer, zero heap allocation, real 32-bit RV32I VM. */
#ifndef BURNOUT_I2C_H
#define BURNOUT_I2C_H
#include "refresh.h"

#define I2C_STEPS      5u
#define I2C_WAVE_CAP   128u
#define I2C_MAX_PROG   48u
#define I2C_DRILL_ADDR 0x2Au
#define I2C_DRILL_W    0x54u /* (0x2A << 1) | 0 */

typedef struct {
    u8 sda, scl;
    u8 started, stopped;
    u8 ack_phase, slave_ack;
    u8 bit_cnt, shift_reg;
    u8 rx_bytes[8];
    u8 rx_len;
    u8 ack_reads;
    u8 tx_ok;
} I2cBus;

typedef struct {
    u32 step_idx;                  /* 0..4: START, 1-bit, byte, ACK, full write */
    u32 done_mask;                 /* bitmask of completed steps (bits 0..4) */
    u32 drill_unlocked;            /* 1 once step 4 (Full Write) solved -> Library macro */
    u32 status;                    /* RSTAT_READY / RSTAT_WON / RSTAT_HALT */
    u32 ticks;
    u32 pc;
    u32 regs[32];
    I2cBus bus;

    /* Player waveform trace (recorded on each GPIO write) */
    u8  trace_sda[I2C_WAVE_CAP];
    u8  trace_scl[I2C_WAVE_CAP];
    u32 trace_len;

    /* Target waveform trace (precomputed from reference driver) */
    u8  tgt_sda[I2C_WAVE_CAP];
    u8  tgt_scl[I2C_WAVE_CAP];
    u32 tgt_len;

    /* Active puzzle program */
    u32 prog_len;
    RefInstr prog[I2C_MAX_PROG];
    u32 words[I2C_MAX_PROG];

    /* Saved Library ROM driver (copied when Step 4 completes; called via jal ra, drill_init) */
    u32 lib_len;
    RefInstr lib_prog[I2C_MAX_PROG];
    u32 lib_words[I2C_MAX_PROG];

    Lockin lockin;
} I2cState;

/* I2C bus state machine (also used by Refresh main VM when executing drill_init via jal) */
void i2c_bus_init(I2cBus *b);
void i2c_bus_write(I2cBus *b, u32 gpio_val);
u32  i2c_bus_read(I2cBus *b);

/* Side puzzle lifecycle & RV32I execution */
void i2c_init_fresh(I2cState *s);
void i2c_load_step(I2cState *s, u32 step_idx);
void i2c_reset_run(I2cState *s);
void i2c_prog_clear(I2cState *s);
u32  i2c_prog_insert(I2cState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  i2c_prog_set(I2cState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  i2c_prog_delete(I2cState *s, u32 idx);
void i2c_load_solution(I2cState *s, u32 step_idx);
u32  i2c_step(I2cState *s);
u32  i2c_sol_len(u32 step_idx);
RefInstr i2c_sol_instr(u32 step_idx, u32 idx);
#endif
