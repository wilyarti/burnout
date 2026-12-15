/* BURNOUT: EMP Memory Tree & One-Time Region Repair Engine (Issue #69).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, fixed arrays, compiled into web/refresh.wasm. */
#ifndef BURNOUT_MEM_TREE_H
#define BURNOUT_MEM_TREE_H
#include "util.h"

#define MT_MAX_NODES    17u
#define MT_MAX_REGIONS  11u
#define MT_MAX_WORDS   128u /* up to 128 x 32-bit words (512 B) */
#define MT_MAX_PATH      8u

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

/* Real hardware fault types (Issue #69 table) */
enum {
    FLT_FLIP   = 0, /* EMP soft error -> xor / xori with error mask */
    FLT_STUCK1 = 1, /* Stuck-at-1     -> and / andi with clear mask */
    FLT_STUCK0 = 2, /* Stuck-at-0     -> or  / ori  with set mask   */
    FLT_SHIFT  = 3, /* Misaligned     -> slli / srli                */
    FLT_LOST   = 4, /* Lost word      -> RAID XOR with parity word  */
    FLT_MIXED  = 5  /* Mixed per row  -> bad ^ good syndrome        */
};

/* Region shapes */
enum {
    RSH_ROW    = 0,
    RSH_CACHE  = 1,
    RSH_STACK  = 2,
    RSH_PAGE   = 3,
    RSH_LIST   = 4,
    RSH_FB     = 5,
    RSH_DMA    = 6,
    RSH_BOOT   = 7
};

typedef struct {
    u8          id;
    int8_t          parent;        /* -1 for root */
    u8          kind;          /* MT_* */
    u8          field_shift;   /* bit shift for srli decode */
    u32         field_mask;    /* mask for andi decode */
    u32         addr_lo;
    u32         addr_hi;
    int8_t          region_id;     /* 0..MT_MAX_REGIONS-1 or -1 for branch */
    const char *name;
    const char *payload;       /* recovered data description */
    const char *req_skill;     /* skill ID in core/skills.c, or NULL */
} MemNode;

typedef struct {
    u8          id;
    u8          node_id;
    u8          fault;         /* FLT_* */
    u8          shape;         /* RSH_* */
    u16         rows;          /* height (1..128) */
    u8          bits;          /* width in bits (1, 4, 8, 16, 32) */
    u8          par;           /* BFS par (small) or reference-solution par (big) */
    u32         bytes_reward;  /* recovered bytes currency */
    const char *title;
    const char *fix_hint;
    const char *req_insn;      /* instruction mnemonic taught/required */
    u8          lesson_puzzle; /* index.html puzzle index that teaches req_insn */
} MemRegionSpec;

typedef struct {
    u32 active_node;
    u32 active_region;
    u32 repaired_mask;         /* bit r = region r permanently repaired (one-time) */
    u32 recovered_bytes;       /* currency replacing coins */
    u32 cpu_booted;            /* 1 once ending triggered */
    u32 rowhammer_ticks;       /* deterministic scheduled breakage timer */
    u32 remap_count;           /* bad-row remaps performed */
    u32 cur_rows;
    u32 cur_bits;
    u32 bad[MT_MAX_WORDS];
    u32 good[MT_MAX_WORDS];
    u32 parity_word;           /* RAID parity for FLT_LOST */
} MemTreeState;

u32                  mt_node_count(void);
const MemNode       *mt_node_get(u32 id);
u32                  mt_region_count(void);
const MemRegionSpec *mt_region_get(u32 rid);

/* Decode a physical address into root-to-leaf node IDs; returns path length */
u32  tree_decode(u32 addr, u8 out_path[MT_MAX_PATH]);
/* Extract colored address bit-fields: ch[16], rank[15], bank[13:12], row[11:5], col[4:0] */
void tree_addr_fields(u32 addr, u32 *ch, u32 *rank, u32 *bank, u32 *row, u32 *col);

/* State & region repair operations */
void mt_init(MemTreeState *s);
u32  mt_select_region(MemTreeState *s, u32 rid);
u32  mt_broken_bits_word(const MemTreeState *s, u32 row);
u32  mt_broken_bits_total(const MemTreeState *s);
/* Apply a real RV32I-equivalent repair op to one row (or all rows when row == 0xFFFFFFFFu) */
u32  mt_apply_op(MemTreeState *s, u32 row, u32 fault_op, u32 imm);
/* Verify & commit one-time repair if all rows match good[]; returns 1 on newly repaired */
u32  mt_check_complete(MemTreeState *s);
/* BFS proof for small regions (bits <= 8, rows == 1): returns min ops to fix */
u32  mt_bfs_par(u32 bad_val, u32 good_val, u32 bits, u32 fault);
/* Trigger deterministic Rowhammer / Bad-Row Remap breakage on an unrepaired region */
u32  mt_trigger_rowhammer(MemTreeState *s, u32 row);
/* Trigger CPU Boot ending when all prerequisite regions repaired */
u32  mt_boot_cpu(MemTreeState *s);

#endif
