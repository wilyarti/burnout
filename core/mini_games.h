/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Bonus mini games (#11-#15), SFX queue (#16), Overworld (#9), plus Chapter 4
 * gate simulator and Chapter 7 cache simulator. All structs live inside g_machine. */
#ifndef BURNOUT_MINI_GAMES_H
#define BURNOUT_MINI_GAMES_H
#include "isa.h"

/* ---------- #16: SFX event queue (FIFO, bounded) ---------- */
enum {
    SFX_NONE = 0, SFX_TAP = 1, SFX_HOP = 2, SFX_DRAIN = 3,
    SFX_OK = 4, SFX_MISMATCH = 5, SFX_POP = 6, SFX_UNLOCK = 7
};
#define SFX_CAP 16u
typedef struct { u8 q[SFX_CAP]; u32 head, n; } SfxQ;
void sfx_push(SfxQ *q, u32 id);
u32  sfx_pop(SfxQ *q);

/* ---------- #9: Overworld chapter map ---------- */
#define WORLD_AREAS 10u
typedef struct { u32 area; u32 unlocked_mask; } Overworld;

/* ---------- #11: Odometer (overflow & two's complement) ---------- */
enum { ODO_UNSIGNED = 0, ODO_SIGNED = 1 };
#define ODO_CHALLENGES 3u
typedef struct {
    u32 width;      /* 8 or 32 */
    u32 value;      /* unsigned bit pattern masked to width */
    u32 mode;       /* ODO_UNSIGNED or ODO_SIGNED */
    u32 target;     /* target bit pattern */
    u32 done;
    u32 challenge;
    u32 wrapped;    /* 1 if last add wrapped */
} MiniOdo;
void mb_odo_start(MiniOdo *m, u32 challenge);
u32  mb_odo_add(MiniOdo *m, i32 delta);    /* wraps at width bits; returns 1 if wrapped */
i32  mb_odo_signed(const MiniOdo *m);      /* two's complement signed view */
u32  mb_odo_toggle(MiniOdo *m, u32 bit);

/* ---------- #12: Shifting (slli doubles) ---------- */
#define SHIFT_CHALLENGES 4u
typedef struct {
    u32 width;      /* 8 */
    u32 value;
    u32 target;
    u32 slides;
    u32 challenge;
    u32 start_val;
    u32 par;
    u32 lost;       /* 1 if last shift dropped a 1 bit */
} MiniShift;
void mb_shift_start(MiniShift *m, u32 challenge);
void mb_shift(MiniShift *m, i32 dir);      /* +1 left, -1 right (logical) */
void mb_shift_add_start(MiniShift *m);     /* optional add-original helper for 5->20 style */
u32  mb_shift_done(const MiniShift *m);

/* ---------- #13: Fetch / Decode / Execute conveyor ---------- */
enum { FDE_FETCH = 0, FDE_DECODE = 1, FDE_EXEC = 2 };
#define FDE_PUZZLES 3u
#define FDE_MAX_LINES 6u
#define FDE_MAX_VISIT 16u
typedef struct {
    u32  pc, phase, steps, puzzle, nlines, done, last_ok, isa;
    Line prog[FDE_MAX_LINES];
    u32  words[FDE_MAX_LINES];
    Cpu  cpu;
    u32  visited[FDE_MAX_VISIT];
    u32  nvisited;
} MiniFde;
void mb_fde_start(MiniFde *m, u32 puzzle);
u32  mb_fde_tap(MiniFde *m, u32 phase);    /* returns 1 if phase is the expected next one */
u32  mb_fde_pc(const MiniFde *m);

/* ---------- #14: Registers vs memory (lw/sw shelf) ---------- */
#define SHELF_CHALLENGES 3u
#define SHELF_REGS 4u
#define SHELF_SLOTS 16u
typedef struct {
    u32 reg[SHELF_REGS];
    u32 mem[SHELF_SLOTS];
    u32 target_ok;
    u32 cost;
    u32 challenge;
} MiniShelf;
void mb_shelf_start(MiniShelf *m, u32 challenge);
u32  mb_shelf_sw(MiniShelf *m, u32 r, u32 slot);    /* cost 5 */
u32  mb_shelf_lw(MiniShelf *m, u32 r, u32 slot);    /* cost 5 */
u32  mb_shelf_mv(MiniShelf *m, u32 rd, u32 rs);     /* cost 1 */
u32  mb_shelf_add(MiniShelf *m, u32 rd, u32 r1, u32 r2); /* cost 1 */
u32  mb_shelf_done(const MiniShelf *m);

/* ---------- #15: Machine-code builder ---------- */
enum { MCF_OPCODE = 0, MCF_RD = 1, MCF_F3 = 2, MCF_RS1 = 3, MCF_RS2 = 4, MCF_F7 = 5, MCF_IMM = 6 };
#define MC_CHALLENGES 4u
typedef struct {
    u32 word, target, fields_set, challenge, isa, reverse, decoded_ok;
    u32 is_r_type;
    u32 ans_op, ans_rd, ans_rs1, ans_arg2;
} MiniMc;
u32  mb_mc_encode_field(u32 word, u32 field, u32 value);
void mb_mc_start(MiniMc *m, u32 challenge);
u32  mb_mc_set(MiniMc *m, u32 field, u32 value);
u32  mb_mc_done(const MiniMc *m);

/* ---------- Chapter 1 (Logic Gates) & Chapter 5 (Full Adder) gate simulator ---------- */
enum { GATE_NONE = 0, GATE_XOR = 1, GATE_AND = 2, GATE_OR = 3, GATE_NOT = 4, GATE_NAND = 5, GATE_NOR = 6 };
enum {
    GATE_CHAL_AND        = 0u,  /* 2-in (A,B),     1-out: Out = A & B */
    GATE_CHAL_OR         = 1u,  /* 2-in (A,B),     1-out: Out = A | B */
    GATE_CHAL_XOR        = 2u,  /* 2-in (A,B),     1-out: Out = A ^ B */
    GATE_CHAL_NOT        = 3u,  /* 1-in (A),       1-out: Out = ~A */
    GATE_CHAL_NAND       = 4u,  /* 2-in (A,B),     1-out: Out = ~(A & B) */
    GATE_CHAL_NOR        = 5u,  /* 2-in (A,B),     1-out: Out = ~(A | B) */
    GATE_CHAL_AND3       = 6u,  /* 3-in (A,B,Cin), 1-out: Out = A & B & Cin */
    GATE_CHAL_OR3        = 7u,  /* 3-in (A,B,Cin), 1-out: Out = A | B | Cin */
    GATE_CHAL_SUM3       = 8u,  /* 3-in (A,B,Cin), 1-out: Sum = A ^ B ^ Cin */
    GATE_CHAL_BIT_CLEAR  = 9u,  /* 2-in (A,B),     1-out: Out = A & ~B (BIC/ANDN) */
    GATE_CHAL_XNOR       = 10u, /* 2-in (A,B),     1-out: Out = ~(A ^ B) (Equal check) */
    GATE_CHAL_ZERO3      = 11u, /* 3-in (A,B,Cin), 1-out: Out = ~(A | B | Cin) (Zero flag) */
    GATE_CHAL_HALF_ADDER = 12u, /* 2-in (A,B),     2-out: Sum = A^B, Cout = A&B */
    GATE_CHAL_ENABLE     = 13u, /* 3-in (A,B,Cin), 1-out: Out = A & (B | Cin) */
    GATE_CHAL_OVERRIDE   = 14u, /* 3-in (A,B,Cin), 1-out: Out = (A & B) | Cin */
    GATE_CHAL_CARRY_PART = 15u, /* 3-in (A,B,Cin), 1-out: Out = Cin & (A ^ B) */
    GATE_CHAL_TWO_PAIR   = 16u, /* 3-in (A,B,Cin), 1-out: Out = (A & B) | (B & Cin) */
    GATE_CHAL_CARRY3     = 17u, /* 3-in (A,B,Cin), 1-out: Cout = (A&B)|(Cin&(A^B)) */
    GATE_CHAL_FULL_ADDER = 18u  /* 3-in (A,B,Cin), 2-out: Sum & Cout */
};
#define MAX_GATES 8u
typedef struct { u8 kind, in1, in2; } Gate; /* inputs: 0=A, 1=B, 2=Cin, 3..10 = gate 0..7 */
typedef struct {
    u32  ngates;
    Gate g[MAX_GATES];
    u8   out_sum;   /* wire index for primary output (Out / Sum / Cout) */
    u8   out_cout;  /* wire index for secondary output (Cout on 2-out challenges) */
} GateSim;
void gate_reset(GateSim *s);
u32  gate_add(GateSim *s, u32 kind, u32 in1, u32 in2);
void gate_set_out(GateSim *s, u32 sum_w, u32 cout_w);
u32  gate_chal_nrows(u32 chal);
u32  gate_eval_challenge(const GateSim *s, u32 chal); /* returns 1 if all truth-table rows match */
u32  gate_eval_full_adder(const GateSim *s); /* returns 1 if all 8 truth-table rows match */

/* ---------- Chapter 7: Cache controller simulator ---------- */
enum { CACHE_LRU = 0, CACHE_FIFO = 1, CACHE_RAND = 2 };
enum { CACHE_WT = 0, CACHE_WB = 1 };
#define CACHE_MAX_LINES 16u
#define CACHE_MAX_TRACE 24u
typedef struct {
    u32 ways;        /* 1, 2, or 4 */
    u32 line_bytes;  /* 4, 8, or 16 */
    u32 policy;      /* CACHE_LRU / FIFO / RAND */
    u32 write_pol;   /* CACHE_WT / CACHE_WB */
    u32 prefetch;    /* 0 or 1 */
    u32 transpose_order; /* 0 = col-major (bad), 1 = row-major (good) */
    u32 manual_slot[8];  /* manual placement slot choices for puzzle 1 */
    u32 manual_len;
    u32 hits, misses, evictions, cycles;
} CacheSim;
void cache_reset(CacheSim *c);
u32  cache_run_trace(CacheSim *c, u32 trace_id); /* returns total cycles */
#endif
