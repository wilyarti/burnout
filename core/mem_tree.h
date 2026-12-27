/* BURNOUT: EMP Memory Tree, Real RV32I Region VM, Size Budgets & Data-Driven Levels (Issues #69, #74, #86).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, fixed arrays, compiled into web/refresh.wasm. */
#ifndef BURNOUT_MEM_TREE_H
#define BURNOUT_MEM_TREE_H
#include "util.h"

#define MT_MAX_NODES       20u
#define MT_MAX_REGIONS     14u
#define MT_BOOT_REGION     13u
#define MT_BOOT_MASK       0x1FFFu /* bits 0..12: all 13 repairable regions */
#define MT_MAX_WORDS      128u /* up to 128 x 32-bit words (512 B) */
#define MT_MAX_PATH         8u
#define MT_MAX_PROG       128u /* supports long unrolled attempts so Easy budget cleanly rejects them */
#define MT_MAX_UPGRADES     8u /* earnings-only Byte upgrades (never gate progress/budgets/insns) */
#define MT_MAX_UNLOCKS     MT_MAX_UPGRADES
#define MT_MAX_INSN_GROUPS  8u /* lesson+quiz instruction unlock groups 0..7 */

/* Rule 3: Difficulty tolerance (fixed-point x100, range 120..400) */
#define MT_TOL_MIN     120u
#define MT_TOL_HARD    120u /* perfect + 20%  (2.0x bounty) */
#define MT_TOL_NORMAL  150u /* perfect + 50%  (1.5x bounty) */
#define MT_TOL_RELAXED 200u /* perfect + 100% (1.2x bounty) */
#define MT_TOL_EASY    400u /* perfect + 300% (1.0x bounty) */
#define MT_TOL_MAX     400u

/* Rule 5: Real virtual memory map preloaded into a0/a1/a4/a5 for big data-driven regions */
#define MT_MEM_WORDS_BASE 0x80000000u /* a0: region words bad[0..rows-1] (4 B each) */
#define MT_MEM_DMG_BASE   0x80000400u /* a1: damage table dmg[0..rows-1] (1 B/row: 0..5) */
#define MT_MEM_GOOD_BASE  0x80000800u /* a4: good/mask words good[0..rows-1] (4 B each) */
#define MT_MEM_ADDR_BASE  0x80000C00u /* a5: remap physical word address table (4 B each) */

/* Rule 5: Per-row damage table byte codes at a1 = MT_MEM_DMG_BASE */
enum {
    MTDMG_OK     = 0, /* intact row or hole to skip */
    MTDMG_FLIP   = 1, /* flipped bits -> xor */
    MTDMG_STUCK1 = 2, /* stuck-at-1   -> and */
    MTDMG_STUCK0 = 3, /* stuck-at-0   -> or  */
    MTDMG_SHIFT  = 4, /* shifted bits -> srli */
    MTDMG_LOST   = 5  /* lost word    -> RAID parity xor */
};

/* Rule 1: Instruction groups unlocked ONLY by lesson completion + passing quiz */
enum {
    MT_IG_STARTER = 0, /* li, addi, xori (always unlocked from start) */
    MT_IG_AND     = 1, /* andi, and      (Ch 4 lesson + quiz) */
    MT_IG_OR      = 2, /* ori, or        (Ch 4 lesson + quiz) */
    MT_IG_SHIFT   = 3, /* srli, slli     (Ch 4 lesson + quiz) */
    MT_IG_BRANCH  = 4, /* beq, bne, blt, bge (Ch 2 lesson + quiz) */
    MT_IG_MEM     = 5, /* lw, sw, lbu    (Ch 5 lesson + quiz) */
    MT_IG_ALU     = 6, /* xor, add, sub  (Ch 2 lesson + quiz) */
    MT_IG_FUNC    = 7  /* jal, jalr      (Ch 5 lesson + quiz) */
};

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
    FLT_MIXED  = 5  /* Mixed per row  -> damage table / syndrome    */
};

/* Region geometric / addressing shapes (Issues #74, #86) */
enum {
    RSH_ROW    = 0, /* 1xN contiguous strip */
    RSH_LSHAPE = 1, /* L-shape: 4x32B (12 words), first loop rung */
    RSH_RING   = 2, /* Ring: 16-word perimeter wrap with andi + bounds check */
    RSH_HOLES  = 3, /* Holes: 16x32 skip OK holes via damage table branch */
    RSH_REMAP  = 4, /* Non-contiguous: 32x32 spare-row address table + jal fix_word */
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
    MTOP_LW   = 12, /* lw   rd, imm(rs1) */
    MTOP_SW   = 13, /* sw   rs2, imm(rs1) */
    MTOP_BEQ  = 14, /* beq  rs1, rs2, imm (instruction offset) */
    MTOP_BNE  = 15, /* bne  rs1, rs2, imm */
    MTOP_BLT  = 16, /* blt  rs1, rs2, imm */
    MTOP_BGE  = 17, /* bge  rs1, rs2, imm */
    MTOP_JAL  = 18, /* jal  rd, imm (instruction offset) */
    MTOP_JALR = 19, /* jalr rd, 0(rs1) (ret = jalr x0, 0(ra)) */
    MTOP_LBU  = 20, /* lbu  rd, imm(rs1) (damage table byte read) */
    MTOP_COUNT = 21
};

/* Legacy MMIO offsets from gp (still supported alongside real memory a0/a1/a4/a5) */
enum {
    MT_MMIO_BAD    = 0,
    MT_MMIO_GOOD   = 4,
    MT_MMIO_ROW    = 8,
    MT_MMIO_ROWS   = 12,
    MT_MMIO_PARITY = 16,
    MT_MMIO_HOLE   = 20,
    MT_MMIO_REMAP  = 24,
    MT_MMIO_STRIDE = 28
};

/* Run outcome codes */
enum {
    MT_RES_INCOMPLETE  = 0, /* program finished but broken bits remain */
    MT_RES_OVER_BUDGET = 1, /* size > budget_size OR steps > 16*par_steps: "not yet", free retry */
    MT_RES_OK          = 2, /* region quiz completed within size budget: bounty paid + auto-advance */
    MT_RES_PAR         = 3, /* region quiz completed at size <= par_size: star badge + bounty */
    MT_RES_LOCKED      = 4, /* prior hardware not repaired yet OR uses instruction not yet unlocked by lesson+quiz */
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
    u32 outcome;            /* MT_RES_* */
    u32 prog_size;          /* static instruction count (Rule 2 primary metric) */
    u32 budget_size;        /* ceil(par_size * tolerance / 100) */
    u32 par_size;           /* reference solution static instruction count */
    u32 used_ticks;         /* executed steps (Rule 2 secondary metric) */
    u32 par_steps;          /* reference solution executed steps */
    u32 step_cap;           /* runaway-loop hard cap = max(16, 16 * par_steps) */
    u32 budget;             /* alias of budget_size for HUD/legacy callers */
    u32 par;                /* alias of par_size for HUD/legacy callers */
    u32 bounty_paid;        /* bytes awarded on this run (0 on repeat) */
    u32 eff_x1000;          /* clamped efficiency multiplier x1000 (0..1500) */
    u32 is_star;            /* 1 if cleared with prog_size <= par_size */
    u32 too_long_loop_hint; /* 1 if needs_loops region rejected for size > budget_size */
    u32 broken_left;        /* remaining broken bits after run */
    u32 next_region;        /* auto-advanced region ID (or same if not cleared) */
    u32 used_op_mask;       /* bitmask of MTOP_* executed during run */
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
    u8          fault;              /* FLT_* */
    u8          shape;              /* RSH_* */
    u16         rows;               /* word count (1..128) */
    u8          bits;               /* word width in bits (1, 4, 8, 16, 32) */
    u8          needs_loops;        /* 1 from 4x32 rung onward (unrolled_size > 4.0 * par_size) */
    u16         par_size;           /* static instruction count of reference solution */
    u16         par_steps;          /* executed steps of reference solution */
    u16         unrolled_size;      /* mechanical straight-line no-branch program size */
    u16         par;                /* alias of par_size */
    u32         bytes_reward;       /* base_bytes(region_bits) */
    u16         req_insn_group_mask;/* bitmask of MT_IG_* recommended/used by reference */
    u8          has_mem_tables;     /* 1: preloads a0/a1/a2/a3/a4 real memory */
    u8          has_addr_table;     /* 1: preloads a5 remap physical address table */
    const char *title;
    const char *fix_hint;
    const char *req_insn;           /* primary instruction mnemonic taught/needed */
    u8          lesson_puzzle;      /* index.html puzzle index teaching req_insn */
    u8          chapter;            /* index.html chapter 0..10 */
    u32         hole_mask;          /* bit r = 1 means row r is an intact hole (RSH_HOLES) */
} MemRegionSpec;

/* Rule 1: Lesson + Quiz instruction group spec */
typedef struct {
    u8          id;            /* MT_IG_* */
    u8          chapter;       /* course chapter 0..10 */
    u8          lesson_puzzle; /* course puzzle index 0..66 */
    u32         op_mask;       /* bitmask of MTOP_* unlocked once lesson AND quiz pass */
    const char *skill_id;      /* matching ID in core/skills.c */
    const char *name;          /* e.g. "andi / and" */
    const char *mnemonic;      /* e.g. "andi" */
} MtInsnGroup;

/* Rule 4: Earnings-only Byte upgrade spec (NEVER affects budget, unlocks, power, or boot) */
typedef struct {
    u8          id;
    int8_t      parent;        /* -1 for root upgrade */
    u8          max_level;
    u8          kind;          /* 0=bounty_pct, 1=lesson_flat, 2=quiz_streak_pct, 3=par_star_pct, 4=cosmetic_pct */
    u16         bonus_val;     /* e.g. +15 (% or flat B) per level */
    u32         cost_bytes;    /* base Byte cost per level */
    const char *icon;
    const char *name;
    const char *desc;
} MtUpgradeNode;

/* Rule 3: Settings struct (mirrors g_machine.settings.tolerance) */
typedef struct {
    u32 tolerance;             /* fixed-point x100, range 120..400, default 150 */
} MtSettings;

typedef struct {
    MtSettings settings;
    u32 active_node;
    u32 active_region;
    u32 repaired_mask;                      /* bit r = region r permanently repaired (once!) */
    u32 powered_mask;                       /* bit r = hardware unlocked (auto-advances) */
    u32 star_mask;                          /* bit r = cleared with prog_size <= par_size */
    u32 recovered_bytes;                    /* spendable Bytes (for earnings upgrades only) */
    u32 total_bytes_earned;                 /* lifetime earned Bytes */
    u32 cpu_booted;                         /* 1 once ending triggered (repaired_mask == MT_BOOT_MASK only) */
    u32 rowhammer_ticks;
    u32 remap_count;
    u32 cur_rows;
    u32 cur_bits;
    u32 bad[MT_MAX_WORDS];
    u32 orig_bad[MT_MAX_WORDS];
    u32 good[MT_MAX_WORDS];
    u8  dmg_table[MT_MAX_WORDS];            /* Rule 5: 1 byte/row damage codes at a1 */
    u32 addr_table[MT_MAX_WORDS];           /* Rule 5: remap physical addresses at a5 */
    u32 parity_word;
    u16 best_size[MT_MAX_REGIONS];          /* per-region best static program size */
    u16 best_steps[MT_MAX_REGIONS];         /* per-region best executed steps */
    u16 best_ticks[MT_MAX_REGIONS];         /* alias of best_steps */
    u32 best_bounty[MT_MAX_REGIONS];
    u8  over_budget_streak[MT_MAX_REGIONS];
    u8  quiz_step[MT_MAX_REGIONS];          /* passed quiz variants 0..quiz_total */
    u16 quiz_mistakes[MT_MAX_REGIONS];      /* non-penalizing mistakes */
    u32 lesson_done_mask;                   /* bit g = MT_IG_g lesson completed */
    u32 quiz_passed_mask;                   /* bit g = MT_IG_g quiz passed */
    u32 chapter_done_mask;                  /* bit ch = course chapter ch completed */
    u8  upgrade_lvl[MT_MAX_UPGRADES];       /* earnings-only upgrades (NEVER read by budget/unlock) */
    MtInstr prog[MT_MAX_PROG];
    u32 prog_len;
    MtRunResult last_run;
    u32 last_out[MT_MAX_WORDS];
    u32 last_out_a0;
    u32 last_out_valid;
    u32 last_out_region;
} MemTreeState;

u32                  mt_node_count(void);
const MemNode       *mt_node_get(u32 id);
u32                  mt_region_count(void);
const MemRegionSpec *mt_region_get(u32 rid);
u32                  mt_region_quiz_total(u32 rid);

/* Rule 2 & 3: Size budget & difficulty tolerance (pure functions; NEVER read upgrades) */
u32  mt_clamp_tolerance(u32 tol);
void mt_set_tolerance(MemTreeState *s, u32 tol);
u32  mt_get_tolerance(const MemTreeState *s);
u32  mt_diff_mult_x100(u32 tol);                       /* 120->200, 150->150, 200->120, 400->100 */
u32  mt_region_budget_size(u32 rid, u32 tol);          /* ceil(par_size * tol / 100) */
u32  mt_region_budget(u32 rid);                        /* budget_size at Normal (150) */
u32  mt_region_step_cap(u32 rid);                      /* max(16, 16 * par_steps) */
u32  mt_region_unrolled_size(u32 rid);                 /* mechanical straight-line unrolled size */
u32  mt_base_bytes_for_bits(u32 total_bits);           /* base_bytes(region_bits) */
u32  mt_calc_eff_x1000(u32 par_size, u32 size, u32 par_steps, u32 steps);
u32  mt_calc_bounty(u32 base, u32 size, u32 par_size, u32 steps, u32 par_steps, u32 tol, u32 upg_mult_x100);

/* Rule 1: Lesson + Quiz instruction unlocks (NEVER read upgrades) */
u32                 mt_insn_group_count(void);
const MtInsnGroup  *mt_insn_group_get(u32 g);
u32                 mt_complete_lesson(MemTreeState *s, u32 group_id);
u32                 mt_pass_quiz(MemTreeState *s, u32 group_id);
u32                 mt_insn_group_unlocked(const MemTreeState *s, u32 group_id);
u32                 mt_op_unlocked(const MemTreeState *s, u32 op);
u32                 mt_region_missing_insn_group(const MemTreeState *s, u32 rid); /* returns group or 0 if all unlocked */
u32                 mt_complete_chapter(MemTreeState *s, u32 ch);
u32                 mt_pass_chapter_quiz(MemTreeState *s, u32 ch);
u32                 mt_can_power_region(const MemTreeState *s, u32 rid, u32 drone_tier);
u32                 mt_power_region(MemTreeState *s, u32 rid, u32 drone_tier);

/* Rule 4: Earnings-only Byte upgrades (ONLY affect Byte earnings) */
u32                  mt_upgrade_count(void);
const MtUpgradeNode *mt_upgrade_get(u32 uid);
u32                  mt_can_buy_upgrade(const MemTreeState *s, u32 uid);
u32                  mt_buy_upgrade(MemTreeState *s, u32 uid);
u32                  mt_upgrade_bounty_mult_x100(const MemTreeState *s);
u32                  mt_upgrade_lesson_bonus(const MemTreeState *s);
u32                  mt_upgrade_quiz_streak_pct(const MemTreeState *s);
u32                  mt_upgrade_par_star_pct(const MemTreeState *s);

/* Rule 5: Read-only preload header formatting for UI & MCP */
u32  mt_fmt_preload_header(const MemTreeState *s, u32 rid, char *out, u32 cap);

/* Decode a physical address into root-to-leaf node IDs; returns path length */
u32  tree_decode(u32 addr, u8 out_path[MT_MAX_PATH]);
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
u32  mt_boot_cpu(MemTreeState *s); /* Rule 1: strictly requires repaired_mask == MT_BOOT_MASK ONLY */

/* Reference RV32I solutions & VM execution */
const MtInstr *mt_ref_prog(u32 rid, u32 *out_len);
const MtInstr *mt_ref_prog_step(u32 rid, u32 step, u32 *out_len);
void           mt_load_ref_prog(MemTreeState *s, u32 rid);
u32            mt_run_program(MemTreeState *s, const MtInstr *prog, u32 len, MtRunResult *out);
u32            mt_fmt_instr(char *out, u32 cap, const MtInstr *in);

#endif
