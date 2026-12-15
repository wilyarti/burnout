/* BURNOUT: Refresh Library (Player Functions & Macros), Test Bench & Calling-Convention Coach (Issue #61).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, fixed 256-byte stack, real RV32I J-type jal / I-type jalr encodings. */
#ifndef BURNOUT_REF_LIB_H
#define BURNOUT_REF_LIB_H
#include "refresh.h"

#define REF_MAX_FUNCS      32u
#define REF_FUNC_MAX_OPS   64u
#define REF_STACK_BYTES    256u
#define REF_MACRO_MAX_DEP  4u
#define REF_LINKED_MAX     512u
#define REF_USER_CALL_BASE 1024 /* imm = 1024 + slot in ROP_JAL to call user func/macro */

enum {
    RFUNC_NONE  = 0,
    RFUNC_FUNC  = 1,
    RFUNC_MACRO = 2
};

enum {
    RCOACH_NONE       = 0u,
    RCOACH_SREG_DIRTY = 1u,  /* s0-s11 or sp not restored on return */
    RCOACH_RA_CLOBBER = 2u,  /* ra overwritten by nested jal without stack save */
    RCOACH_STACK_OVF  = 4u,  /* 256-byte stack limit exceeded */
    RCOACH_MACRO_REC  = 8u,  /* recursive macro expansion detected */
    RCOACH_MACRO_DEP  = 16u  /* macro expansion depth > 4 */
};

typedef struct {
    char     name[16];
    u8       kind;          /* RFUNC_NONE, RFUNC_FUNC, RFUNC_MACRO */
    u8       nargs;         /* 0..4 (mapped to a0..a3) */
    u8       ret;           /* 1 = returns a0, 0 = void */
    u8       len;           /* 0..64 instructions */
    char     arg_names[4][12];
    RefInstr ops[REF_FUNC_MAX_OPS];
    u32      words[REF_FUNC_MAX_OPS]; /* real RV32I 32-bit encodings */
} RFunc;

typedef struct {
    u32  ok;
    u32  ret_a0;
    u32  cycles;
    u32  changed_mask;      /* bitmask of modified registers x1..x31 */
    u32  coach_flags;       /* RCOACH_* bitmask */
    char coach_msg[160];
} RefBenchResult;

typedef struct {
    RFunc    funcs[REF_MAX_FUNCS];
    u32      func_count;

    /* Linked image: main at byte addr 0, followed by packed functions */
    u32      linked_len;
    u32      main_expanded_len; /* main len after macro expansion (strip honesty) */
    u32      func_addr[REF_MAX_FUNCS]; /* byte PC of each linked function */
    RefInstr linked_ops[REF_LINKED_MAX];
    u32      linked_words[REF_LINKED_MAX]; /* resolved real RV32I words */

    /* Fixed 256-byte call stack & coach diagnostics */
    u8       stack[REF_STACK_BYTES];
    u32      coach_flags;
    char     coach_msg[160];
} RefLib;

/* Init & CRUD */
void ref_lib_init(RefLib *lib);
i32  ref_lib_find(const RefLib *lib, const char *name);
i32  ref_lib_create(RefLib *lib, const char *name, u8 kind, u8 nargs, u8 ret);
u32  ref_lib_set_arg_name(RefLib *lib, u32 slot, u32 arg_idx, const char *aname);
u32  ref_lib_set_ops(RefLib *lib, u32 slot, const RefInstr *ops, u32 len);
u32  ref_lib_delete(RefLib *lib, u32 slot);

/* Assembler / linker: expands macros (max depth 4, no recursion), packs functions, resolves jal */
u32  ref_lib_link(RefLib *lib, const RefInstr *main_ops, u32 main_len);

/* Execute linked program (or single function via Test Bench) with 256-byte stack & Coach */
void ref_lib_bench_run(RefLib *lib, u32 slot, u32 a0, u32 a1, u32 a2, u32 a3,
                       u32 max_cycles, RefBenchResult *out);

/* Execute linked main program from PC=0 (for determinism & normal-run parity tests) */
void ref_lib_exec_main(RefLib *lib, u32 a0, u32 a1, u32 a2, u32 a3,
                       u32 max_cycles, RefBenchResult *out);

/* Deterministic binary serialization (for round-trip & #58 replay packing) */
u32  ref_lib_serialize(const RefLib *lib, u8 *buf, u32 cap);
u32  ref_lib_deserialize(RefLib *lib, const u8 *buf, u32 len);

#endif
