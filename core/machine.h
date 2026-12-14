/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Exported game API (called by the JS shell through WASM, and by native tests).
 * Functions returning "len" write a UTF-8 string into the text scratch buffer
 * (text_ptr) and return its length. */
#ifndef BURNOUT_MACHINE_H
#define BURNOUT_MACHINE_H
#include "isa.h"
#include "mini_bits.h"
#include <stdint.h>

#define EXPORT __attribute__((visibility("default")))

enum { RUN_READY = 0, RUN_DONE = 1, RUN_ERROR = 2 };
enum { RES_WORKS = 1, RES_LINES = 2, RES_CYCLES = 4, RES_BONUS = 8 };
enum { ROLE_IN = 1, ROLE_OUT = 2 };

EXPORT void      init(void);
EXPORT uintptr_t text_ptr(void);
const char      *text_str(void);  /* native tests */

/* ISA / palette */
EXPORT u32 isa_len(void);
EXPORT u32 insn_bytes(void);
EXPORT u32 pal_count(void);
EXPORT u32 pal_name(u32 i);
EXPORT u32 pal_form(u32 i);
EXPORT u32 pal_note(u32 i);
EXPORT u32 pal_nargs(u32 i);
EXPORT u32 pal_kind(u32 i, u32 k);
EXPORT u32 pal_class(u32 i);
EXPORT u32 pal_allowed(u32 i);
EXPORT i32 pal_imm_min(u32 i);
EXPORT i32 pal_imm_max(u32 i);

/* Puzzles */
EXPORT u32 puzzle_count(void);
EXPORT u32 puzzle_index(void);
EXPORT void puzzle_select(u32 i);
EXPORT u32 puzzle_title(u32 i);
EXPORT u32 puzzle_chapter(u32 i);   /* 0 = boot camp, 1 = registers */
EXPORT u32 puzzle_lesson(u32 i);    /* boot camp lesson number, 0-based */
EXPORT u32 puzzle_round(u32 i);     /* boot camp: 0 = watch, 1 = copy, 2 = do */
EXPORT u32 puzzle_line(void);       /* one short line (<= 8 words) */
EXPORT u32 puzzle_nsol(void);       /* lines in the reference solution (0 = none) */
EXPORT u32 puzzle_intro(void);
EXPORT u32 puzzle_goal(void);
EXPORT u32 puzzle_hint(void);
EXPORT u32 puzzle_bonus(void);
EXPORT u32 puzzle_nsets(void);
EXPORT u32 puzzle_par_lines(void);
EXPORT u32 puzzle_par_cycles(void);
EXPORT u32 stars_get(u32 i);
EXPORT void stars_set(u32 i, u32 mask);

/* Program editing */
EXPORT u32 prog_len(void);
EXPORT u32 prog_max(void);
EXPORT u32 prog_op(u32 i);
EXPORT i32 prog_arg(u32 i, u32 k);
EXPORT u32 prog_insert(u32 at, u32 op);
EXPORT u32 prog_set_op(u32 i, u32 op);
EXPORT u32 prog_set_arg(u32 i, u32 k, i32 v);
EXPORT u32 prog_delete(u32 i);
EXPORT u32 prog_move(u32 i, i32 dir);
EXPORT void prog_clear(void);
EXPORT void prog_load_start(void);
EXPORT u32 line_text(u32 i);
EXPORT u32 line_real(u32 i);
EXPORT u32 line_word(u32 i);

/* Tap guide: the next edit that moves the program toward the reference solution. */
enum { GD_NONE = 0, GD_ADD, GD_OP, GD_ARG, GD_DELETE, GD_DONE };
EXPORT u32 guide_next(void);        /* GD_*; a/b/c below describe it */
EXPORT i32 guide_a(void);           /* GD_ADD: line, GD_OP: line, GD_ARG: line, GD_DELETE: line */
EXPORT i32 guide_b(void);           /* GD_ADD/GD_OP: palette op, GD_ARG: operand index */
EXPORT i32 guide_c(void);           /* GD_ARG: operand value */
EXPORT u32 hint_use(void);          /* bumps the hint level, logs EV_HINT_USED, returns the new level */
EXPORT u32 hint_level(void);

/* Debugger */
EXPORT u32 reg_count(void);
EXPORT u32 reg_name(u32 r);
EXPORT u32 reg_value(u32 r);
EXPORT u32 reg_role(u32 r);
EXPORT u32 reg_want(u32 r);
EXPORT u32 reg_changed(void);
EXPORT u32 reg_discarded(void);
EXPORT void dbg_reset(u32 set);
EXPORT u32 dbg_step(void);
EXPORT u32 dbg_status(void);
EXPORT u32 dbg_set(void);
EXPORT u32 dbg_pc(void);
EXPORT u32 dbg_cycles(void);

/* Learning telemetry: event ring + per-skill mastery (Bayesian Knowledge Tracing) */
enum {
    EV_PUZZLE_OPEN = 1, EV_EDIT_ADD, EV_EDIT_CHANGE, EV_EDIT_DELETE, EV_STEP, EV_RUN, EV_RESET,
    EV_CHECK_PASS, EV_CHECK_FAIL, EV_HINT_USED, EV_STAR_EARNED, EV_INTRO_SKIPPED, EV_DEMO_DONE, EV_COUNT
};
enum {
    SK_REG_WRITE, SK_IMMEDIATE, SK_ADD, SK_OPERAND_ORDER, SK_X0_ZERO, SK_ADD_AS_MULTIPLY, SK_TEMP_REGISTER, SK_MOVE, SK_COUNT
};
#define LOG_CAP 256
typedef struct { u32 t_ms; u8 type; u8 puzzle; uint16_t skill; i32 a; i32 b; } Event;

EXPORT void  set_now(u32 ms);                 /* JS passes wall-clock ms before calls */
EXPORT void  log_mute(u32 on);                /* suppress events (e.g. restoring a saved program) */
EXPORT void  log_event(u32 type, i32 a, i32 b);
EXPORT u32   log_total(void);                 /* events ever logged (ring index = seq % LOG_CAP) */
EXPORT u32   log_cap(void);
EXPORT i32   log_field(u32 seq, u32 field);   /* 0 t_ms, 1 type, 2 puzzle, 3 skill, 4 a, 5 b */
EXPORT u32   ev_name(u32 type);
EXPORT u32   skill_count(void);
EXPORT u32   skill_name(u32 s);
EXPORT u32   puzzle_skills(void);
EXPORT float mastery_get(u32 s);
EXPORT void  mastery_set(u32 s, float p);
EXPORT uintptr_t json_ptr(void);
EXPORT u32   export_json(void);
const char  *json_str(void);                  /* native tests */
float        bkt_update(float p, u32 correct);

/* Look: Soft (default: pastel, rounded, friendly), Focus (calm dark, flat) or Neon (RING palette + bloom).
 * One setting, kept in g_machine, plus the "Show details" switch (binary/hex/pc/cycles/machine code). */
enum { THEME_SOFT = 0, THEME_FOCUS = 1, THEME_NEON = 2, THEME_COUNT };
EXPORT u32  theme_get(void);
EXPORT void theme_set(u32 t);   /* unknown values select Soft */
EXPORT u32  details_get(void);
EXPORT void details_set(u32 on);

/* Bonus round "Bits" (core/mini_bits.c). bits_event() pops one event (MBE_*); bits_ev_a/b describe it. */
EXPORT void bits_start(u32 mode, u32 seed);
EXPORT void bits_tick(u32 dt_ms);
EXPORT u32  bits_toggle(u32 bit);
EXPORT void bits_resume(void);
EXPORT u32  bits_event(void);
EXPORT u32  bits_ev_a(void);
EXPORT u32  bits_ev_b(void);
EXPORT u32  bits_reg(void);
EXPORT u32  bits_mask(void);
EXPORT u32  bits_score(void);
EXPORT u32  bits_mode(void);
EXPORT u32  bits_running(void);
EXPORT u32  bits_over(void);
EXPORT u32  bits_paused(void);
EXPORT u32  bits_speed(void);
EXPORT u32  bits_level(void);
EXPORT u32  bits_range(void);
EXPORT u32  bits_pkt_state(u32 i);
EXPORT u32  bits_pkt_value(u32 i);
EXPORT i32  bits_pkt_y(u32 i);
EXPORT u32  bits_pkt_timer(u32 i);
EXPORT u32  bits_needed(u32 max);

/* Grading */
EXPORT u32 check(void);
EXPORT u32 check_msg(void);
EXPORT u32 check_cycles(void);
EXPORT u32 check_fail_set(void);   /* input set that failed the last check() */
#endif
