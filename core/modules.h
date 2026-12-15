/* BURNOUT: Single-source Module Data Sheets & 20-Tier Economy Table (Issue #60).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation. Both the game core and module data-sheet UI
 * read directly from this table so they can never disagree. */
#ifndef BURNOUT_MODULES_H
#define BURNOUT_MODULES_H
#include "util.h"

#define MOD_COUNT     20u
#define MOD_MAX_REGS  4u

typedef struct {
    u16         offset;
    const char *name;
    const char *rw;
    const char *bits;
    const char *desc;
} ModReg;

typedef struct {
    u8          tier;            /* 1..20 */
    const char *slug;            /* e.g. "drill", "display", "linkedlist" */
    const char *name;            /* Display title */
    const char *skill;           /* Skill / instruction introduced */
    const char *bus;             /* MMIO / I2C / SPI / UART / IRQ / SIMD / DMA */
    u8          has_breakage;    /* 1 if tier introduces a deterministic breakage */
    const char *breakage_name;
    const char *breakage_desc;
    const char *breakage_fix;
    const char *purpose;
    u8          nregs;
    ModReg      regs[MOD_MAX_REGS];
    const char *status_flags;
    const char *electrical_notes;
    const char *tech_details;
    const char *api_sig;
    const char *call_example;
    const char *expanded_driver;
    const char *svg_pins;        /* comma-separated pin names for procedural SVG */
    const char *svg_timing;      /* semicolon-separated signal:waveform pairs */
    u32         field_w;         /* active field width unlocked at this tier */
    u32         field_h;         /* active field height unlocked at this tier */
    u32         line_cap;        /* program line cap at this tier */
    double      tier_yield_mult; /* hardware multiplier enabled by mastering tier k */
} ModSheet;

const ModSheet *mod_get(u32 tier_1based);
u32             mod_count(void);
u32             mod_breakage_due(u32 tier_1based, u32 ticks, u32 seed);
double          mod_target_minutes(u32 tier_1based);

#endif
