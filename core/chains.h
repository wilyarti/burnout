/* BURNOUT: Chains — Visual Linked-List Assembly Game with DDA Near-Miss Pointer Faults.
 * Flat C99, zero heap allocation, 128 KiB fixed WASM memory, zero imports.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */
#ifndef BURNOUT_CHAINS_H
#define BURNOUT_CHAINS_H

#include "util.h"

#define CH_MAX_NODES   12u
#define CH_MAX_PROG    24u
#define CH_ADDR_BASE   0x100u
#define CH_NODE_STRIDE 8u
#define CH_ADDR_DEAD   0xDEADu
#define CH_STAGES      6u

/* Instruction opcodes */
enum {
    CHOP_LW = 0,   /* lw rd, imm(rs1)        (imm = 0 for val, 4 for next) */
    CHOP_SW,       /* sw rs2, imm(rs1)       (store rs2 into node[rs1]+imm) */
    CHOP_MV,       /* mv rd, rs1             */
    CHOP_LI,       /* li rd, imm             */
    CHOP_ADD,      /* add rd, rs1, rs2       */
    CHOP_ADDI,     /* addi rd, rs1, imm      */
    CHOP_BEQ,      /* beq rs1, rs2, imm      (PC-relative byte offset) */
    CHOP_BNE,      /* bne rs1, rs2, imm      */
    CHOP_J,        /* j imm                  */
    CHOP_COUNT
};

/* Run status */
enum {
    CH_ST_RUN   = 0,
    CH_ST_WIN   = 1,
    CH_ST_HALT  = 2,
    CH_ST_FAULT = 3  /* DDA near-miss pointer fault / crash */
};

/* Architecture syntax mode */
enum {
    CH_ARCH_RV32I = 0,
    CH_ARCH_ARM64 = 1
};

/* Register indices (0..7) */
enum {
    CHR_ZERO = 0, /* x0 / xzr */
    CHR_CUR  = 1, /* t0 / x0  (drone pointer) */
    CHR_VAL  = 2, /* t1 / x1  */
    CHR_ACC  = 3, /* t2 / x2  */
    CHR_PREV = 4, /* t3 / x3  */
    CHR_ARG  = 5, /* a0 / x4  */
    CHR_HEAD = 6, /* a1 / x5  */
    CHR_TMP  = 7  /* a2 / x6  */
};

typedef struct {
    u8  op, rd, rs1, rs2;
    i16 imm;
} ChInstr;

typedef struct {
    u32 addr;       /* 0x100 + idx*8 */
    i32 val;        /* node payload at +0 */
    u32 next;       /* next node addr at +4 (0=NULL, 0xDEAD=corrupted) */
    u8  active;     /* 1 if node exists in heap */
    u8  corrupt;    /* 1 if Dud / corrupted by DDA fault */
    u8  visited;    /* 1 if drone visited this node */
    u8  x_slot;     /* visual layout column 0..3 */
    u8  y_slot;     /* visual layout row 0..2 */
} ChNode;

typedef struct {
    u32 stage;              /* 0..5 */
    u32 arch;               /* 0=RV32I, 1=ARM64 */
    u32 status;             /* CH_ST_* */
    u32 pc;                 /* byte PC */
    u32 ticks;
    u32 hops;               /* pointer dereferences performed */
    u32 score;
    u32 clutch_saves;
    u32 stage_cleared_mask; /* bitmask of cleared stages */

    /* Candy Crush-style DDA state */
    u32 rng;
    u32 win_streak;
    u32 fail_streak;
    u32 dda_enabled;        /* 1 by default */
    u32 dda_tension;        /* 0..100 visual meter */
    u32 fault_armed;        /* 1 if a near-miss fault is scheduled this run */
    u32 fault_triggered;    /* 1 if fault fired this run */
    u32 fault_node_idx;     /* index of node corrupted by DDA */
    u32 fault_saved_next;   /* original valid next pointer for 1-tap hotfix */
    u32 last_rewire_from;   /* animation cue: node idx whose next changed */
    u32 last_rewire_to;     /* animation cue: target addr */

    /* Stage goal expectations */
    i32 target_val;         /* expected sum / key / tail val */
    u32 target_addr;        /* expected address (Find / Push / Reverse) */
    u32 target_head;        /* expected final head */
    u32 expected_hops;      /* approx hops to clear (for 80-95% near-miss timing) */

    i32 reg[8];
    ChNode nodes[CH_MAX_NODES];
    ChInstr prog[CH_MAX_PROG];
    u32 prog_len;
} ChainsState;

void ch_init(ChainsState *s, u32 seed);
void ch_load_stage(ChainsState *s, u32 stage);
void ch_reset_run(ChainsState *s);
void ch_clear_prog(ChainsState *s);
u32  ch_insert_instr(ChainsState *s, u32 idx, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
u32  ch_delete_instr(ChainsState *s, u32 idx);
void ch_load_solution(ChainsState *s, u32 stage);
u32  ch_step(ChainsState *s);
u32  ch_patch_fault(ChainsState *s);
u32  ch_fmt_instr(char *dst, u32 cap, const ChInstr *in, u32 arch);

#endif
