/* BURNOUT: Refresh — Persistent DRAM refresh control-loop mining game (Issues #30, #33, #36, #45, #48+).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
/* Flat C99, single RefreshState struct, zero heap allocation, 128 KiB WASM, zero imports.
 * Persistent 2-bank DRAM field (up to 128 cells), 7 ore types, 5-branch skill tree (RV32I + ARM64),
 * real I2C/SPI/UART Library ROM drivers (jal/bl), scratchpad RAM, dynamic surge events, Dual-Core drone,
 * per-line execution heat & 16-tick sandbox dry-run. */
#ifndef BURNOUT_REFRESH_H
#define BURNOUT_REFRESH_H
#include "util.h"
#include "lockin.h"

#define REF_MAX_PROG    64u
#define REF_MAX_W       32u
#define REF_MAX_H       32u
#define REF_CELLS       (REF_MAX_W * REF_MAX_H)
#define REF_BANKS       2u
#define REF_TOTAL_CELLS (REF_BANKS * REF_CELLS)
#define REF_TIERS       12u
#define REF_ARM64_TIERS 8u
#define REF_FIELD_TIERS 11u
#define REF_QUESTS      10u
#define REF_MMIO_BASE   0x10000000u
#define REF_RAM_BASE    0x10000100u
#define REF_RAM_WORDS   128u
#define REF_SAVE_VER    2u
#define REF_SAVE_WORDS  12u
#define REF_LIB_BASE    256u /* byte PC base of I2C drill_init */
#define REF_LIB_SPI     512u /* byte PC base of SPI scanner_read */
#define REF_LIB_UART    768u /* byte PC base of UART beacon_tx */
#define REF_LIB_GYRO   1024u /* built-in Gyro sensor call: has_moved() -> a0 */
#define REF_LIB_MAX     48u

/* Architecture modes */
enum {
    RARCH_RV32I = 0,
    RARCH_ARM64 = 1,
};

/* MMIO offsets from gp (x3 in RV32I / x28 in ARM64) */
enum {
    REF_OFF_MOVE    = 0,   /* move N=0, E=1, S=2, W=3 (wraps mod w/h) */
    REF_OFF_MINE    = 4,   /* repair cell under bot (alias REF_OFF_REPAIR) */
    REF_OFF_REPAIR  = 4,
    REF_OFF_SENSE   = 8,   /* 1 if alive, 0 if dead, -1 if dud */
    REF_OFF_TICKS   = 12,  /* ticks left; store flips dir */
    REF_OFF_POSX    = 16,  /* drone x column */
    REF_OFF_ROWMASK = 20,  /* 8-bit alive bitmask of current row */
    REF_OFF_ORE     = 24,  /* ore type 0..6 at drone cell */
    REF_OFF_VAL     = 28,  /* 8-bit vein value (for Rich ore) */
    REF_OFF_GPIO    = 32,  /* I2C bit0=SDA, bit1=SCL */
    REF_OFF_SPI     = 36,  /* SPI bit0=CS, bit1=SCLK, bit2=MOSI; read=MISO */
    REF_OFF_UART    = 40,  /* UART bit0=TX (start0 + 8LSB + stop1) */
    REF_OFF_BANK    = 44,  /* active DRAM bank 0 or 1 */
    REF_OFF_MOVED   = 48,  /* Gyro IMU: 1 if last MOVE succeeded, 0 if blocked by glitch */
    REF_OFF_SCAN    = 52,  /* LiDAR: 4-bit obstacle mask (b0=N, b1=E, b2=S, b3=W) */
    REF_OFF_STRESS  = 56,  /* Thermal/Stress sensor: 0..100 robot stress */
    REF_OFF_RECON   = 60,  /* Recon Matrix: 32-bit REPAIR_MASK for current row */
    REF_OFF_WALLS   = 64,  /* Recon Matrix: 32-bit WALL_MASK for current row */
};

/* 7 Ore types */
enum {
    ORE_PLAIN    = 0, /* mine once, fades; +1/t */
    ORE_TOUGH    = 1, /* needs 2 MINEs in a row to light; +2/t */
    ORE_UNSTABLE = 2, /* fades 3x faster; +3/t */
    ORE_LINKED   = 3, /* pays +3/t only if left+right neighbours lit */
    ORE_PARITY   = 4, /* MINE toggles on <-> off; +2/t */
    ORE_RICH     = 5, /* instant popcount(val) bonus + 2/t */
    ORE_DUD      = 6, /* costs -4 power to mine, never lights */
    ORE_COUNT    = 7
};

/* Dynamic field events */
enum {
    REV_NONE     = 0,
    REV_SURGE    = 1, /* Surge Vein: 2x yield on event_row */
    REV_BROWNOUT = 2, /* Solar Brownout: 2x decay, +50% yield bonus */
};

/* Allowed instruction ops for tap editor (RV32I + ARM64 extensions) */
enum {
    ROP_LI = 0,
    ROP_ADDI,
    ROP_ADD,
    ROP_SUB,
    ROP_LW,
    ROP_SW,
    ROP_BEQ,
    ROP_BNE,
    ROP_BLT,
    ROP_BGE,
    ROP_JAL,
    ROP_J,
    ROP_ANDI,
    ROP_SLLI,
    ROP_SRLI,
    ROP_OR,
    ROP_XOR,
    ROP_JALR,
    /* ARM64-exclusive super-ops */
    ROP_ARM_POST_MINE, /* str xzr, [x28, #MINE], #dir  (mine + step in 1 tick) */
    ROP_ARM_STP_MINE,  /* stp x0, x1, [x28, #MINE]     (dual-cell burst mine) */
    ROP_ARM_NEON_ROW,  /* st1 {v0.4s}, [x28, #MINE]    (NEON 4-cell row sweep) */
    ROP_ARM_NEON_MASK, /* st1m {v0.4s}, x2             (Predicated 4-lane NEON sweep) */
    ROP_CTZ,           /* ctz rd, rs1                  (Count trailing zeros 0..32) */
    ROP_COUNT
};

/* Side upgrade indices */
enum {
    RUPG_SPEED  = 0,
    RUPG_FADE   = 1,
    RUPG_CAP    = 2,
    RUPG_GYRO   = 3,
    RUPG_LIDAR  = 4,
    RUPG_COOLER = 5,
    RUPG_COUNT  = 6
};

enum {
    RSTAT_READY = 0,
    RSTAT_WON   = 1,
    RSTAT_HALT  = 2,
    RSTAT_POWER = 3,
};

/* Issue #53: CPU-clock procedural music event ring (64 entries, zero malloc) */
#define REF_MUS_CAP 64u
enum {
    RMUS_NONE  = 0,
    RMUS_TICK  = 1, /* metronome click; arg = tick & 3 (0 = accented 4th) */
    RMUS_MOVE  = 2, /* sw to MOVE; arg = direction */
    RMUS_MINE  = 3, /* sw to MINE; arg = cell index */
    RMUS_CLEAR = 4, /* cell newly lit / ore cleared; arg = cell index */
    RMUS_LOOP  = 5, /* backward branch taken; arg = loop iteration count */
    RMUS_SENSE = 6, /* SENSE/ORE/ROWMASK/TICKS read; arg = mmio slot */
    RMUS_LIB   = 7  /* jal into library driver; arg = driver tick cost */
};

typedef struct {
    u32 tick;
    u8  kind;
    u8  arg;
    u16 pad;
} RefMusEv;

typedef struct {
    u8  op;
    u8  rd;
    u8  rs1;
    u8  rs2;
    i16 imm;
} RefInstr;

typedef struct {
    u32 level, unlocked_tier;         /* legacy tier 0..9, unlocked RV32I tier 0..11 */
    u32 cleared_mask;                 /* bitmask of cleared tiers */
    u32 bank_power;                   /* persistent mined power */
    u32 upg_speed, upg_fade, upg_cap; /* side upgrades 0..5 */
    u32 upg_gyro, upg_lidar, upg_cooler; /* sensor add-ins 0..3 */
    u32 last_moved, glitch_bumps, glitch_cd;
    u32 stress, stress_acc;           /* 0..100 robot stress from continuous mining */
    u32 neon_mode;

    /* ARM64 (AArch64) Architecture Upgrade & Skill Tree */
    u32 arm64_unlocked;               /* 1 once user buys ARM64 architecture */
    u32 arch_mode;                    /* 0 = RV32I, 1 = ARM64 */
    u32 arm64_tier;                   /* 0..7 ARM64 skill tree tier */

    /* Persistent farm state */
    u32 farm_mode;
    u32 field_tier;                   /* 0..6 -> 1x1, 2x1, 4x1, 4x2, 4x4, 8x4, 8x8 */
    u32 ore_mask;                     /* bitmask of unlocked ore types */
    u32 quest_mask;                   /* bitmask of completed quests (bits 0..9) */
    u32 quest_sustain;
    u32 last_quest_done;
    u32 dud_hits, tough_lit, linked_paid;
    u32 cycle_num, cycle_ticks, cycle_duds, cycle_wasted, cycle_bonus;
    u32 last_cycle_payout, last_cycle_eff, last_cycle_ticks, cycle_clear_flash, cycle_clear_pending;
    u32 rate_x10, best_rate_x10;
    i16 rate_ring[32];
    u32 rate_idx;

    /* Telemetry & floating popup event */
    u32 total_mines, wasted_mines, rich_harvests;
    u32 line_hits[REF_MAX_PROG];
    u32 ev_cell, ev_kind;             /* 1=Rich, 2=Dud, 3=Linked, 4=Beacon, 5=Core1, 6=NEON */
    i32 ev_val;

    /* Dynamic Vein Events & Hardware IRQ */
    u32 event_kind, event_ticks, event_row, event_cd;
    u32 irq_flash;                    /* ticks remaining on Unstable low-charge IRQ alert */

    /* Multi-bank DRAM (Bank 0 + Bank 1) */
    u32 bank_unlocked, active_bank;
    u32 seed_nonce;

    /* Core 1 Autonomous Co-Processor Drone */
    u32 core1_unlocked, core1_mode;   /* mode 0=Hunter, 1=Sweeper */
    u32 c1_x, c1_y, c1_dir, c1_cd;

    u32 w, h, decay_ticks, line_cap, goal_cells, goal_ticks, goal_power, par, power_div;
    u32 drone_x, drone_y, drone_dir, last_wrap;
    i32 power, start_power, net_last;
    u32 ticks, sustain_ticks, status;
    u32 pc;
    u32 regs[32];
    u32 ram[REF_RAM_WORDS];           /* 64-byte scratchpad RAM */

    /* 2 DRAM banks (active_bank * 64 + idx) */
    u16 ttl[REF_TOTAL_CELLS];
    u8  flash[REF_TOTAL_CELLS];
    u8  ore[REF_TOTAL_CELLS];
    u8  ore_val[REF_TOTAL_CELLS];
    u8  tough_hits[REF_TOTAL_CELLS];
    u8  glitch[REF_TOTAL_CELLS];      /* 1 = impassable glitch fault cell */

    /* Draft program */
    u32 prog_len;
    RefInstr prog[REF_MAX_PROG];
    u32 words[REF_MAX_PROG];

    /* Live executing program */
    u32 run_len;
    RefInstr run_prog[REF_MAX_PROG];
    u32 run_words[REF_MAX_PROG];

    /* Saved Peripheral Library ROMs (I2C Drill, SPI Scanner, UART Beacon) */
    u32 drill_unlocked, drill_active;
    u32 spi_unlocked, spi_boost_ticks;
    u32 uart_unlocked, beacon_ticks;
    u32 lib_len;
    RefInstr lib_prog[REF_LIB_MAX];
    u32 lib_words[REF_LIB_MAX];
    u32 spi_lib_len;
    RefInstr spi_lib_prog[24];
    u32 spi_lib_words[24];
    u32 uart_lib_len;
    RefInstr uart_lib_prog[24];
    u32 uart_lib_words[24];

    /* Inline I2C / SPI / UART peripheral state for main VM */
    u8  gpio_sda, gpio_scl, gpio_started, gpio_stopped;
    u8  gpio_ack_phase, gpio_slave_ack, gpio_bit_cnt, gpio_shift;
    u8  gpio_rx[8], gpio_rx_len;
    u8  spi_cs, spi_sclk, spi_bits, spi_tx, spi_rx;
    u8  uart_tx, uart_bits, uart_shift, uart_active;

    /* Dedicated Hovering Recon Drone State Machine (SPI Scanner -> Bitboard Matrix) */
    struct {
        u32 phase;   /* 0=IDLE, 1=SCANNING, 2=READY */
        u32 x, y;    /* current hovering recon cell */
        u32 scanned; /* cells scanned so far */
        u32 total;   /* total cells in current grid */
        u32 locked;  /* 1 = board & walls locked for active run */
        u32 seed;    /* seed_nonce captured for this matrix */
        u8  grid[REF_CELLS]; /* 0..6 ore class, 0x80 glitch wall, 0xFF unscanned */
    } recon;

    /* Issue #53: Procedural music event ring */
    RefMusEv mus_ring[REF_MUS_CAP];
    u32 mus_head, mus_tail, mus_count, mus_dropped, mus_loop_count;

    Lockin lockin;
} RefreshState;

/* Real 32-bit instruction encoders (RV32I & AArch64) */
u32  ref_encode_word(const RefInstr *in);
u32  ref_encode_arm64_word(const RefInstr *in);

/* Unlock tree, 5-branch shop (RV32I + ARM64) & gating */
u32  ref_op_unlocked(const RefreshState *s, u32 op, u32 rs1, i32 imm);
u32  ref_tier_unlock_cost(u32 tier);
u32  ref_arm64_tier_cost(u32 tier);
u32  ref_field_cost(u32 next_field_tier);
u32  ref_ore_cost(u32 ore_type);
u32  ref_upgrade_cost(const RefreshState *s, u32 kind);
u32  ref_unlock_next(RefreshState *s);
/* Joined Memory-Tree progression gates (single source of truth in C core):
 *   - Drone Tier t (1..9) requires Hardware Region (t - 1) repaired.
 *   - Field Tier f (0..4) requires [0, 1, 2, 4, 7] Hardware Regions repaired. */
i32  ref_tier_req_region(u32 next_tier);
u32  ref_tier_gate_met(u32 next_tier, u32 repaired_mask);
u32  ref_unlock_next_gated(RefreshState *s, u32 repaired_mask);
u32  ref_field_req_regions(u32 next_field_tier);
u32  ref_field_gate_met(u32 next_field_tier, u32 repaired_mask);
u32  ref_buy_field_gated(RefreshState *s, u32 repaired_mask);
u32  ref_buy_arm64(RefreshState *s);
u32  ref_unlock_arm64_next(RefreshState *s);
u32  ref_set_arch(RefreshState *s, u32 arch);
u32  ref_buy_field(RefreshState *s);
u32  ref_buy_ore(RefreshState *s, u32 ore_type);
u32  ref_buy_upgrade(RefreshState *s, u32 kind);
u32  ref_buy_bank(RefreshState *s);
u32  ref_buy_core1(RefreshState *s);
u32  ref_buy_reroll(RefreshState *s);

/* Tick-driven bloom/fade calculations */
u32  ref_cell_bloom_alpha(const RefreshState *s, u32 idx);
u32  ref_cell_bloom_radius(const RefreshState *s, u32 idx);
u32  ref_cell_pulse(const RefreshState *s, u32 idx);

/* Save / load versioned blob */
void ref_save_blob(const RefreshState *s, u32 out[REF_SAVE_WORDS]);
u32  ref_load_blob(RefreshState *s, const u32 in[REF_SAVE_WORDS]);

/* Persistent farm & core VM */
void ref_init_fresh(RefreshState *s);
void ref_farm_init(RefreshState *s);
void ref_farm_apply_prog(RefreshState *s);
void ref_farm_populate_ores(RefreshState *s);
void ref_load_level(RefreshState *s, u32 level);
void ref_reset_run(RefreshState *s);
void ref_prog_clear(RefreshState *s);
u32  ref_prog_insert(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ref_prog_set(RefreshState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ref_prog_delete(RefreshState *s, u32 idx);
u32  ref_prog_move(RefreshState *s, u32 idx, i32 delta);
void ref_load_solution(RefreshState *s, u32 level);
u32  ref_step(RefreshState *s);
u32  ref_exec_immediate(RefreshState *s, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ref_alive_count(const RefreshState *s);
u32  ref_row_mask(const RefreshState *s, u32 y);
u32  ref_sol_len(u32 level);
RefInstr ref_sol_instr(u32 level, u32 idx);
u32  ref_popcount8(u32 v);
void ref_set_drill_lib(RefreshState *s, const RefInstr *prog, u32 len);
void ref_set_spi_lib(RefreshState *s, const RefInstr *prog, u32 len);
void ref_set_uart_lib(RefreshState *s, const RefInstr *prog, u32 len);
u32  ref_dry_run_16(const RefreshState *s, u32 *out_rate_x10, u32 *out_wasted, u32 *out_halted);
/* Issue #53: Music ring helpers */
u32  ref_mus_pop(RefreshState *s, RefMusEv *out);
u32  ref_mus_health_pct(const RefreshState *s);
u32  ref_scan_mask(const RefreshState *s);
void ref_relax(RefreshState *s, u32 amount);

u32  ref_recon_start(RefreshState *s);
u32  ref_recon_step(RefreshState *s, u32 cells_per_tick);
void ref_rescramble(RefreshState *s);

#endif
