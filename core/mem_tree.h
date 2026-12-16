/* BURNOUT: EMP Memory Tree, Real RV32I Region VM, Step Budget & Unlock Tree (Issues #69, #74).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, fixed arrays, compiled into web/refresh.wasm. */
#ifndef BURNOUT_MEM_TREE_H
#define BURNOUT_MEM_TREE_H
#include "util.h"

#define MT_MAX_NODES    17u
#define MT_MAX_REGIONS  11u
#define MT_MAX_WORDS   128u /* up to 128 x 32-bit words (512 B) */
#define MT_MAX_PATH      8u
#define MT_MAX_PROG     32u
#define MT_MAX_UNLOCKS  10u

/* Memory hierarchy node kinds */
enum {
    MT_CTRL   = 0,
    MT_CHAN   = 1,
    MT_DIMM   = 2,
    MT_RANK   = 3,
    MT_CHIP   = 4,
    MT_BG     = 5,
    MT_BANK   = 6,
    MT_L2     = 7,
    MT_L1_FB  = 8,
    MT_REGS   = 9,
    MT_CPU    = 10
};

/* Real hardware fault types */
enum {
    FLT_FLIP   = 0, /* EMP soft error -> xor / xori with error mask */
    FLT_STUCK1 = 1, /* Stuck-at-1     -> and / andi with clear mask */
    FLT_STUCK0 = 2, /* Stuck-at-0     -> or  / ori  with set mask   */
    FLT_SHIFT  = 3, /* Misaligned     -> slli / srli                */
    FLT_LOST   = 4, /* Lost word      -> RAID XOR with parity word  */
    FLT_MIXED  = 5  /* Mixed per row  -> bad ^ good syndrome        */
};

/* Region geometric / addressing shapes (Issue #74) */
enum {
    RSH_ROW    = 0, /* 1xN contiguous strip */
    RSH_LSHAPE = 1, /* L-shape: two distinct strides */
    RSH_RING   = 2, /* Ring: perimeter wrap with andi + bounds check */
    RSH_HOLES  = 3, /* Holes: skip dead rows via bitmap branch */
    RSH_REMAP  = 4, /* Non-contiguous: spare-row remap table */
    RSH_FB     = 5, /* 16x16 Framebuffer live pixel reveal */
    RSH_DMA    = 6, /* 128x32 (512 B) semantic zoom block */
    RSH_BOOT   = 7  /* CPU Boot ending */
};

/* Real RV32I VM opcodes for Memory Tree region programs */
enum {
    MTOP_LI   = 0,  /* addi rd, x0, imm */
    MTOP_ADDI = 1,  /* addi rd, rs1, imm */
    MTOP_ADD  = 2,  /* add  rd, rs1, rs2 */
    MTOP_SUB  = 3,  /* sub  rd, rs1, rs2 */
    MTOP_XORI = 4,  /* xori rd, rs1, imm */
    MTOP_ANDI = 5,  /* andi rd, rs1, imm */
    MTOP_ORI  = 6,  /* ori  rd, rs1, imm */
    MTOP_SLLI = 7,  /* slli rd, rs1, imm */
    MTOP_SRLI = 8,  /* srli rd, rs1, imm */
    MTOP_XOR  = 9,  /* xor  rd, rs1, rs2 */
    MTOP_AND  = 10, /* and  rd, rs1, rs2 */
    MTOP_OR   = 11, /* or   rd, rs1, rs2 */
    MTOP_LW   = 12, /* lw   rd, imm(gp)  */
    MTOP_SW   = 13, /* sw   rs2, imm(gp) */
    MTOP_BEQ  = 14, /* beq  rs1, rs2, imm (instruction offset) */
    MTOP_BNE  = 15, /* bne  rs1, rs2, imm */
    MTOP_BLT  = 16, /* blt  rs1, rs2, imm */
    MTOP_BGE  = 17, /* bge  rs1, rs2, imm */
    MTOP_JAL  = 18, /* jal  rd, imm (instruction offset) */
    MTOP_JALR = 19, /* jalr rd, 0(rs1) (ret = jalr x0, 0(ra)) */
    MTOP_COUNT = 20
};

/* MMIO offsets from gp inside Memory Tree region VM */
enum {
    MT_MMIO_BAD    = 0,  /* read/write bad[cur_row] */
    MT_MMIO_GOOD   = 4,  /* read good[cur_row] (known-good reference) */
    MT_MMIO_ROW    = 8,  /* read/write active row index */
    MT_MMIO_ROWS   = 12, /* read total rows in region */
    MT_MMIO_PARITY = 16, /* read RAID parity word */
    MT_MMIO_HOLE   = 20, /* read 1 if cur_row is a hole (skip), 0 if active */
    MT_MMIO_REMAP  = 24, /* read remapped physical row index for cur_row */
    MT_MMIO_STRIDE = 28  /* read current stride for L-shape / ring */
};

/* Run outcome codes */
enum {
    MT_RES_INCOMPLETE  = 0, /* program finished but broken bits remain */
    MT_RES_OVER_BUDGET = 1, /* fixed, or ran out of ticks > budget: "not yet", no penalty */
    MT_RES_OK          = 2, /* region quiz completed within budget: bounty paid + auto-advance */
    MT_RES_PAR         = 3, /* region quiz completed at or under par: bounty + 50% par bonus */
    MT_RES_LOCKED      = 4, /* region not powered up yet or program uses a locked opcode */
    MT_RES_STEP_OK     = 5  /* quiz question passed; next variant of same fault type loaded */
};

typedef struct {
    u8  op;
    u8  rd;
    u8  rs1;
    u8  rs2;
    i32 imm;
} MtInstr;

typedef struct {
    u32 outcome;       /* MT_RES_* */
    u32 used_ticks;    /* executed instructions */
    u32 budget;        /* step budget M = par + max(2, ceil(par/4)) */
    u32 par;           /* optimal/reference ticks */
    u32 bounty_paid;   /* bytes awarded on this run (delta on replay) */
    u32 broken_left;   /* remaining broken bits after run */
    u32 next_region;   /* auto-advanced region ID (or same if not cleared) */
    u32 used_op_mask;  /* bitmask of MTOP_* executed during run */
} MtRunResult;

typedef struct {
    u8          id;
    int8_t      parent;        /* -1 for root */
    u8          kind;          /* MT_* */
    u8          field_shift;   /* bit shift for srli decode */
    u32         field_mask;    /* mask for andi decode */
    u32         addr_lo;
    u32         addr_hi;
    int8_t      region_id;     /* 0..MT_MAX_REGIONS-1 or -1 for branch */
    const char *name;
    const char *payload;       /* recovered data description */
    const char *req_skill;     /* skill ID in core/skills.c, or 0 */
} MemNode;

typedef struct {
    u8          id;
    u8          node_id;
    u8          fault;         /* FLT_* */
    u8          shape;         /* RSH_* */
    u16         rows;          /* height (1..128) */
    u8          bits;          /* width in bits (1, 4, 8, 16, 32) */
    u16         par;           /* BFS par (small) or measured ref-solution ticks (large) */
    u32         bytes_reward;  /* base bounty in recovered bytes */
    u32         power_cost;    /* exponential byte cost to power up & unlock region for repair */
    u8          req_drone_tier;/* minimum Drone Code tier required before powering up */
    u16         req_unlock_mask;/* Unlock Tree node bitmask required before powering up */
    const char *title;
    const char *fix_hint;
    const char *req_insn;      /* instruction mnemonic taught/required */
    u8          lesson_puzzle; /* index.html puzzle index that teaches req_insn */
    u8          chapter;       /* index.html chapter 0..9 */
    u32         hole_mask;     /* bit r = 1 means row r is a hole (RSH_HOLES) */
} MemRegionSpec;

typedef struct {
    u8          id;
    int8_t      parent;        /* -1 for starter */
    u8          max_level;     /* 1 or 2 for n/n TFWR display */
    u8          chapter;       /* index.html chapter 0..9 */
    u8          lesson_puzzle; /* index.html puzzle 0..66 */
    u32         cost_bytes;    /* cost per level in recovered bytes */
    u32         op_mask;       /* bitmask of MTOP_* unlocked by this node */
    const char *skill_id;      /* matching ID in core/skills.c */
    const char *icon;
    const char *name;
    const char *unlocks_text;  /* e.g. "adds andi to your palette" */
} MtUnlockNode;

typedef struct {
    u32 active_node;
    u32 active_region;
    u32 repaired_mask;         /* bit r = region r permanently repaired */
    u32 powered_mask;          /* bit r = region r powered up & unlocked for repair */
    u32 recovered_bytes;       /* single currency (available to spend) */
    u32 total_bytes_earned;    /* lifetime earned bytes */
    u32 cpu_booted;            /* 1 once ending triggered (requires 0x3FF) */
    u32 rowhammer_ticks;
    u32 remap_count;
    u32 cur_rows;
    u32 cur_bits;
    u32 bad[MT_MAX_WORDS];
    u32 good[MT_MAX_WORDS];
    u32 parity_word;
    u16 best_ticks[MT_MAX_REGIONS];
    u32 best_bounty[MT_MAX_REGIONS];
    u8  over_budget_streak[MT_MAX_REGIONS]; /* triggers course modal at >= 3 */
    u8  quiz_step[MT_MAX_REGIONS];          /* passed questions 0..quiz_total for each region */
    u16 quiz_mistakes[MT_MAX_REGIONS];      /* non-penalizing mistakes made on each region */
    u8  unlock_lvl[MT_MAX_UNLOCKS];         /* current level 0..max_level */
    u32 chapter_done_mask;                  /* bit ch = chapter ch completed */
    MtInstr prog[MT_MAX_PROG];
    u32 prog_len;
    MtRunResult last_run;
    u32 last_out[MT_MAX_WORDS];             /* output words produced by last run (even on failure) */
    u32 last_out_a0;                        /* final a0 register after last run */
    u32 last_out_valid;                     /* 1 once a run produced output */
    u32 last_out_region;                    /* region id of last_out */
} MemTreeState;

u32                  mt_node_count(void);
const MemNode       *mt_node_get(u32 id);
u32                  mt_region_count(void);
const MemRegionSpec *mt_region_get(u32 rid);
u32                  mt_region_budget(u32 rid); /* par + max(2, ceil(par / 4)) */
u32                  mt_region_quiz_total(u32 rid); /* questions required to permanently repair rid */
u32                  mt_calc_bounty(u32 base, u32 used, u32 budget, u32 par);

/* Unlock tree (single currency: recovered_bytes) */
u32                  mt_unlock_count(void);
const MtUnlockNode  *mt_unlock_get(u32 uid);
u32                  mt_can_buy_unlock(const MemTreeState *s, u32 uid);
u32                  mt_buy_unlock(MemTreeState *s, u32 uid);
u32                  mt_op_unlocked(const MemTreeState *s, u32 op);
u32                  mt_can_power_region(const MemTreeState *s, u32 rid, u32 drone_tier);
u32                  mt_power_region(MemTreeState *s, u32 rid, u32 drone_tier);
u32                  mt_complete_chapter(MemTreeState *s, u32 ch);

/* Decode a physical address into root-to-leaf node IDs; returns path length */
u32  tree_decode(u32 addr, u8 out_path[MT_MAX_PATH]);
/* Extract colored address bit-fields: ch[16], rank[15], bank[13:12], row[11:5], col[4:0] */
void tree_addr_fields(u32 addr, u32 *ch, u32 *rank, u32 *bank, u32 *row, u32 *col);

/* State & real RV32I region execution */
void mt_init(MemTreeState *s);
void mt_credit_drone_bytes(MemTreeState *s, u32 delta);
u32  mt_select_region(MemTreeState *s, u32 rid);
u32  mt_broken_bits_word(const MemTreeState *s, u32 row);
u32  mt_broken_bits_total(const MemTreeState *s);
u32  mt_apply_op(MemTreeState *s, u32 row, u32 fault_op, u32 imm);
u32  mt_check_complete(MemTreeState *s);
u32  mt_bfs_par(u32 bad_val, u32 good_val, u32 bits, u32 fault);
u32  mt_trigger_rowhammer(MemTreeState *s, u32 row);
u32  mt_boot_cpu(MemTreeState *s); /* strictly requires all 10 regions (0x3FF) */

/* Reference RV32I solutions & VM execution */
const MtInstr *mt_ref_prog(u32 rid, u32 *out_len);
const MtInstr *mt_ref_prog_step(u32 rid, u32 step, u32 *out_len);
void           mt_load_ref_prog(MemTreeState *s, u32 rid);
u32            mt_run_program(MemTreeState *s, const MtInstr *prog, u32 len, MtRunResult *out);
u32            mt_fmt_instr(char *out, u32 cap, const MtInstr *in);

#endif
