/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Mini game "Bubble Rows": a match-3 grid where every cell is a real register. 8 x 4 = 32 cells = x0..x31.
 * li loads the top card of a deck (powers of two) into a cell, mv copies a cell, add/sub/xor/or/and combine two cells,
 * slli/srli shift a cell by 1 bit, and three or more equal values in a line pop. Grey cells are locked registers
 * (x0 is always grey and 0; x5, the target-line pointer, is locked too and only addi moves it). Goals count only lines
 * popped on the target line, whose row is the low two bits of x5. Calm by default; an optional timed mode deals a card
 * into a random empty cell without being reverted by undo.
 * Flat C99, one MiniBub struct owned by g_machine, fixed arrays, no heap. The caller supplies the seed and time step;
 * a run is reproducible from (level, seed, taps). Logic returns events; it never draws. */
#ifndef BURNOUT_MINI_BUBBLES_H
#define BURNOUT_MINI_BUBBLES_H
#include "util.h"

#define BB_COLS       8u
#define BB_ROWS       4u
#define BB_CELLS      32u       /* the whole RV32I register file */
#define BB_PTR        5u        /* x5 (t0) holds the target line: row = x5 & 3 */
#define BB_NEXT       3u        /* cards shown in the deck queue */
#define BB_MAX_PROG   24u
#define BB_LEVELS     12u       /* hand-made lesson levels; everything after is generated */
#define BB_WILD       255u      /* all eight bits on: matches any value in a line */
#define BB_EVQ        16u
#define BB_DEAL_MS    6000u     /* timed mode: one card is dealt into a random empty cell this often */
#define BB_MAX_DT_MS  100u

enum {
    BBO_NONE = 0, BBO_LI = 1, BBO_MV = 2, BBO_ADD = 3, BBO_ADDI = 4,
    BBO_XOR = 5, BBO_OR = 6, BBO_AND = 7, BBO_SLLI = 8, BBO_SRLI = 9, BBO_SUB = 10,
    BBO_SWAP = 11,
    BBO_LW   = 12,
    BBO_MAX  = 12
};
enum { BBE_NONE = 0, BBE_EXEC, BBE_POP, BBE_REJECT, BBE_UNDO, BBE_MATCH, BBE_NEXT, BBE_DEAL, BBE_SHIFT_LOSS,
       BBE_CASCADE, BBE_REFILL, BBE_POWERUP, BBE_RESHUFFLE };
enum { BBP_NONE = 0, BBP_SHIFT = 1, BBP_RAINBOW = 2, BBP_MASK = 3 };
enum { BBG_LINES = 0, BBG_JUNK = 1, BBG_TARGET_REG = 2, BBG_FEWEST = 3 };
#define BB_MAX_CASCADE 12u
enum { BBR_NONE = 0, BBR_OP, BBR_LOCKED, BBR_FULL, BBR_ARGS, BBR_WON };
enum { BBH_NONE = 0, BBH_NEXT = 1, BBH_OFFPATH = 2 };

typedef struct { u8 op, rd, rs1, rs2; i32 imm; } BbIns;        /* li: imm = card loaded; addi: +1/-1; slli/srli: 1 */
typedef struct { u32 type, a, b; } BbEvent;
typedef struct { u32 reg[BB_CELLS]; u32 q[BB_NEXT]; u32 deck_pos, rng, count, deals; } BbSnap;

typedef struct {
    u32 rng;                                /* xorshift32 state: deck and generator */
    u32 level, last_kind;                   /* level >= BB_LEVELS is generated */
    u32 reg[BB_CELLS];                      /* real 32-bit register values; 0 = empty cell */
    u32 locked;                             /* bit n = x(n) is a grey, locked register (x0 and x5 always) */
    u32 palette;                            /* bit (1 << BBO_x) = op usable */
    u32 goal_value, goal_n, goal_count;     /* pop goal_n lines of goal_value (0 = any) on the target line */
    u32 q[BB_NEXT], deck_pos;               /* the deck: visible queue and a position in it */
    u32 script[8], script_n;                /* fixed decks repeat this list; 0 = random from mix */
    u32 mix[8], mix_n;
    u32 par, n, nsol, won, stars, clears;
    BbIns prog[BB_MAX_PROG], sol[BB_MAX_PROG];
    BbSnap snap[BB_MAX_PROG];               /* state before each instruction, so undo is a pop */
    u32 timed, deal_ms, deals;
    /* Issue #63: Full-board match-3, power-ups, junk cells, cascades & lw refills */
    u32 full_board, goal_kind, goal_reg;
    u32 junk_mask, cascade_depth, reshuffles, refill_mask;
    u8  pwr[BB_CELLS];
    BbEvent q_ev[BB_EVQ]; u32 q_head, q_n;
} MiniBub;

u32  bb_rand(MiniBub *m);
void bb_start(MiniBub *m, u32 level, u32 seed);   /* resets the whole game to this level */
void bb_next(MiniBub *m);                         /* the next level slides in (after a win) */
u32  bb_exec(MiniBub *m, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);   /* li ignores imm (the top card is used) */
u32  bb_undo(MiniBub *m);
u32  bb_row(const MiniBub *m);                    /* target line: x5 & 3 */
u32  bb_row_mask(const MiniBub *m);               /* bit r set = row r is active/visible on this level */
u32  bb_stars_for(u32 n, u32 par);                /* 3 at par or better, 2 within two extra, else 1 */
u32  bb_hint(const MiniBub *m, BbIns *out);       /* BBH_*; out = the next solution instruction when on the path */
void bb_set_timed(MiniBub *m, u32 on);
u32  bb_deal_pct(const MiniBub *m);               /* 0..99, how close the next timed deal is */
void bb_tick(MiniBub *m, u32 dt_ms);
u32  bb_event(MiniBub *m, BbEvent *out);
void bb_fmt(Buf *b, const BbIns *s, u32 real);    /* "mv x4, x2"; real = 1: "addi x4, x2, 0" */
/* Issue #63: Full-board match-3 API */
void bb_start_match3(MiniBub *m, u32 stage, u32 seed);
u32  bb_exec_swap(MiniBub *m, u32 a, u32 b);
u32  bb_has_legal_move(const MiniBub *m);
u32  bb_xor_word(u32 rd, u32 rs1, u32 rs2);       /* exact RV32I xor encoding */
#endif
