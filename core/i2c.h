/* BURNOUT: Refresh — Hardware Bus Driver Side Puzzles (I2C, SPI, UART) & Logic Analyser.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, fixed-size waveform ring buffer, zero heap allocation, real 32-bit RV32I VM. */
#ifndef BURNOUT_I2C_H
#define BURNOUT_I2C_H
#include "refresh.h"

#define I2C_STEPS      7u  /* 0..4 = I2C Drill, 5 = SPI Scanner, 6 = UART Beacon */
#define I2C_WAVE_CAP   128u
#define I2C_MAX_PROG   48u
#define I2C_DRILL_ADDR 0x2Au
#define I2C_DRILL_W    0x54u /* (0x2A << 1) | 0 */
#define SPI_SCAN_CMD   0x05u
#define UART_SYNC_BYTE 0xA5u

typedef struct {
    u8 sda, scl;
    u8 started, stopped;
    u8 ack_phase, slave_ack;
    u8 bit_cnt, shift_reg;
    u8 rx_bytes[8];
    u8 rx_len;
    u8 ack_reads;
    u8 tx_ok;
    /* SPI 4-wire state */
    u8 spi_cs, spi_sclk, spi_mosi, spi_miso;
    u8 spi_bits, spi_rx, spi_ok;
    /* UART TX state */
    u8 uart_tx, uart_active, uart_bits, uart_shift, uart_ok;
} I2cBus;

typedef struct {
    u32 step_idx;                  /* 0..4 I2C, 5 SPI, 6 UART */
    u32 done_mask;                 /* bitmask of completed steps (bits 0..6) */
    u32 drill_unlocked;
    u32 spi_unlocked;
    u32 uart_unlocked;
    u32 status;
    u32 ticks;
    u32 pc;
    u32 regs[32];
    I2cBus bus;

    /* Player waveform trace (ch0=SDA/MOSI/TX, ch1=SCL/SCLK/CS) */
    u8  trace_sda[I2C_WAVE_CAP];
    u8  trace_scl[I2C_WAVE_CAP];
    u32 trace_len;

    /* Target waveform trace */
    u8  tgt_sda[I2C_WAVE_CAP];
    u8  tgt_scl[I2C_WAVE_CAP];
    u32 tgt_len;

    u32 prog_len;
    RefInstr prog[I2C_MAX_PROG];
    u32 words[I2C_MAX_PROG];

    u32 lib_len;
    RefInstr lib_prog[I2C_MAX_PROG];
    u32 lib_words[I2C_MAX_PROG];

    Lockin lockin;
} I2cState;

/* Bus state machines (shared with Refresh main VM) */
void i2c_bus_init(I2cBus *b);
void i2c_bus_write(I2cBus *b, u32 gpio_val);
u32  i2c_bus_read(I2cBus *b);
void spi_bus_write(I2cBus *b, u32 spi_val, u8 miso_byte);
u32  spi_bus_read(const I2cBus *b);
void uart_bus_write(I2cBus *b, u32 uart_val);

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
