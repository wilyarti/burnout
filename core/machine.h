/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Exported game API (called by the JS shell through WASM, and by native tests).
 * Functions returning "len" write a UTF-8 string into the text scratch buffer
 * (text_ptr) and return its length. */
#ifndef BURNOUT_MACHINE_H
#define BURNOUT_MACHINE_H
#include "isa.h"
#include "mini_bits.h"
#include "mini_grid.h"
#include "mini_bubbles.h"
#include "mini_games.h"
#include "lockin.h"
#include <stdint.h>

#define EXPORT __attribute__((visibility("default")))

enum { RUN_READY = 0, RUN_DONE = 1, RUN_ERROR = 2 };
enum { RES_WORKS = 1, RES_LINES = 2, RES_CYCLES = 4, RES_BONUS = 8 };
enum { ROLE_IN = 1, ROLE_OUT = 2 };
enum { PK_CODE = 0, PK_ENCODE = 1, PK_DECODE = 2, PK_ILLEGAL = 3, PK_GATES = 4, PK_CACHE = 5 };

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
EXPORT u32 csr_name(u32 idx);

/* Puzzles */
EXPORT u32 puzzle_count(void);
EXPORT u32 puzzle_index(void);
EXPORT void puzzle_select(u32 i);
EXPORT u32 puzzle_title(u32 i);
EXPORT u32 puzzle_chapter(u32 i);   /* 0 = boot camp, 1..10 = chapters */
EXPORT u32 puzzle_kind(u32 i);      /* PK_* */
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
EXPORT u32 guide_next(void);
EXPORT i32 guide_a(void);
EXPORT i32 guide_b(void);
EXPORT i32 guide_c(void);
EXPORT u32 hint_use(void);
EXPORT u32 hint_level(void);

/* Debugger & extended CPU views (RAM, SIMD, MMIO, CSR) */
EXPORT u32 reg_count(void);
EXPORT u32 reg_name(u32 r);
EXPORT u32 reg_value(u32 r);
EXPORT u32 reg_role(u32 r);
EXPORT u32 reg_want(u32 r);
EXPORT u32 reg_changed(void);
EXPORT u32 reg_discarded(void);
EXPORT u32 abi_names_get(void);
EXPORT void abi_names_set(u32 on);
EXPORT void dbg_reset(u32 set);
EXPORT u32 dbg_step(void);
EXPORT u32 dbg_status(void);
EXPORT u32 dbg_set(void);
EXPORT u32 dbg_pc(void);
EXPORT u32 dbg_cycles(void);
EXPORT u32 dbg_branched(void);
EXPORT u32 dbg_irq_fired(void);
EXPORT u32 dbg_passed(void);
EXPORT u32 mem_byte(u32 addr);
EXPORT u32 mem_changed_addr(void);
EXPORT u32 mem_changed_len(void);
EXPORT i32 vreg_lane(u32 vr, u32 lane);
EXPORT u32 vreg_changed(void);
EXPORT u32 mmio_gpio_out(void);
EXPORT u32 mmio_gpio_in(void);
EXPORT u32 mmio_timer_cnt(void);
EXPORT u32 mmio_uart_tx_len(void);
EXPORT u32 mmio_uart_tx_byte(u32 i);
EXPORT u32 mmio_dac_len(void);
EXPORT i32 mmio_dac_sample(u32 i);
EXPORT u32 csr_val(u32 idx);

/* Chapter 3 (encode/decode/illegal), Chapter 4 (gates), Chapter 7 (cache) interactive inputs */
EXPORT void dec_set_word(u32 w);
EXPORT u32  dec_get_word(void);
EXPORT void dec_set_choice(u32 idx, u32 val);
EXPORT u32  dec_get_choice(u32 idx);
EXPORT u32  dec_prompt_word(u32 idx);

EXPORT void gate_ui_reset(void);
EXPORT u32  gate_ui_add(u32 kind, u32 in1, u32 in2);
EXPORT void gate_ui_set_out(u32 sum_w, u32 cout_w);
EXPORT u32  gate_ui_count(void);
EXPORT u32  gate_ui_eval(void);
EXPORT u32  gate_ui_challenge(void);

EXPORT void cache_ui_reset(void);
EXPORT void cache_ui_set(u32 ways, u32 line_bytes, u32 policy, u32 write_pol, u32 prefetch, u32 transpose_order);
EXPORT void cache_ui_manual(u32 step, u32 slot);
EXPORT u32  cache_ui_run(void);
EXPORT u32  cache_ui_stat(u32 which); /* 0 hits, 1 misses, 2 evictions, 3 cycles */

/* Learning telemetry: event ring + per-skill mastery (Bayesian Knowledge Tracing) */
enum {
    EV_PUZZLE_OPEN = 1, EV_EDIT_ADD, EV_EDIT_CHANGE, EV_EDIT_DELETE, EV_STEP, EV_RUN, EV_RESET,
    EV_CHECK_PASS, EV_CHECK_FAIL, EV_HINT_USED, EV_STAR_EARNED, EV_INTRO_SKIPPED, EV_DEMO_DONE, EV_COUNT
};
enum {
    /* Ch 0 & 1 (0..7) */
    SK_REG_WRITE, SK_IMMEDIATE, SK_ADD, SK_OPERAND_ORDER, SK_X0_ZERO, SK_ADD_AS_MULTIPLY, SK_TEMP_REGISTER, SK_MOVE,
    /* Ch 2 (8..10) */
    SK_BRANCH_COND, SK_LOOP_COUNTER, SK_BRANCH_TARGET,
    /* Ch 3 (11..13) */
    SK_FIELD_LAYOUT, SK_SIGN_EXTEND, SK_LUI_ADDI,
    /* Ch 4 (14..17) */
    SK_BIT_MASK, SK_SHIFT_MUL, SK_TWOS_COMP, SK_LOGIC_GATES,
    /* Ch 5 (18..20) */
    SK_LOAD_STORE, SK_ALIGNMENT, SK_STACK_FRAME,
    /* Ch 6 (21..23) */
    SK_SIMD_LANES, SK_SATURATION, SK_SIMD_REDUCE,
    /* Ch 7 (24..26) */
    SK_CACHE_LOCALITY, SK_CACHE_POLICY, SK_CACHE_LAYOUT,
    /* Ch 8 (27..29) */
    SK_MMIO, SK_ISR_CONTEXT, SK_SHARED_STATE,
    /* Ch 9 (30..31) */
    SK_MEMORY_MAP, SK_DSP_PIPELINE,
    SK_COUNT
};
#define LOG_CAP 256
typedef struct { u32 t_ms; u8 type; u8 puzzle; uint16_t skill; i32 a; i32 b; } Event;

EXPORT void  set_now(u32 ms);
EXPORT void  log_mute(u32 on);
EXPORT void  log_event(u32 type, i32 a, i32 b);
EXPORT u32   log_total(void);
EXPORT u32   log_cap(void);
EXPORT i32   log_field(u32 seq, u32 field);
EXPORT u32   ev_name(u32 type);
EXPORT u32   skill_count(void);
EXPORT u32   skill_name(u32 s);
EXPORT u32   puzzle_skills(void);
EXPORT float mastery_get(u32 s);
EXPORT void  mastery_set(u32 s, float p);
EXPORT uintptr_t json_ptr(void);
EXPORT u32   export_json(void);
const char  *json_str(void);
float        bkt_update(float p, u32 correct);

/* Look & SFX (#16), Difficulty Settings (#86) & Overworld (#9) */
enum { THEME_SOFT = 0, THEME_FOCUS = 1, THEME_NEON = 2, THEME_COUNT };
EXPORT u32  theme_get(void);
EXPORT void theme_set(u32 t);
EXPORT u32  details_get(void);
EXPORT void details_set(u32 on);
EXPORT u32  settings_tolerance_get(void);
EXPORT u32  settings_tolerance_set(u32 tol);
EXPORT u32  sfx_next(void);
EXPORT void sfx_emit(u32 id);
EXPORT u32  world_area(void);
EXPORT void world_select(u32 area);
EXPORT u32  world_unlocked(void);

/* Bonus round "Bits" (#10 hex mode added) */
EXPORT void bits_start(u32 mode, u32 seed);
EXPORT void bits_tick(u32 dt_ms);
EXPORT u32  bits_toggle(u32 bit);
EXPORT u32  bits_op(u32 op);
EXPORT void bits_resume(void);
EXPORT u32  bits_event(void);
EXPORT u32  bits_ev_a(void);
EXPORT u32  bits_ev_b(void);
EXPORT u32  bits_reg(void);
EXPORT u32  bits_mask(void);
EXPORT u32  bits_score(void);
EXPORT u32  bits_mode(void);
EXPORT void bits_set_format(u32 fmt);
EXPORT u32  bits_format(void);
EXPORT void bits_set_closest(u32 on);
EXPORT void bits_set_clock_mode(u32 on);
EXPORT u32  bits_clk_ops(void);
EXPORT u32  bits_clk_period(void);
EXPORT u32  bits_streak(void);
EXPORT u32  bits_col_wmask(void);
EXPORT u32  bits_closest(void);
EXPORT i32  bits_target(void);
EXPORT u32  bits_nibble(u32 value, u32 hi);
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
EXPORT void bits_start_col(u32 mode, u32 stage, u32 seed);
EXPORT u32  bits_col_mode(void);
EXPORT u32  bits_stage(void);
EXPORT u32  bits_seed_reg(void);
EXPORT u32  bits_mask_reg(void);
EXPORT u32  bits_x5_live(void);
EXPORT u32  bits_allowed_ops(void);
EXPORT u32  bits_par(void);
EXPORT u32  bits_ops_used(void);
EXPORT u32  bits_mask_toggle(u32 bit);
EXPORT u32  bits_col_op(u32 op_bit);
EXPORT void bits_col_reset(void);
EXPORT u32  bits_min_ops(u32 stage, u32 seed, u32 target);
EXPORT u32  bits_col_hint_op(void);
EXPORT u32  bits_col_hint_mask(void);
EXPORT void grid_start(u32 level, u32 seed);
EXPORT u32  grid_step(u32 op_bit);
EXPORT u32  grid_cell(u32 idx);
EXPORT u32  grid_reg(void);
EXPORT u32  grid_bits(void);
EXPORT u32  grid_ops(void);
EXPORT u32  grid_ops_used(void);
EXPORT u32  grid_lines(void);
EXPORT u32  grid_remaining(void);
EXPORT u32  grid_won(void);
EXPORT u32  grid_par(u32 value);
EXPORT u32  grid_hint_op(u32 target);
EXPORT u32  grid_par_hits(void);
EXPORT u32  grid_total_clears(void);
EXPORT u32  grid_clock(void);
EXPORT u32  grid_drop_period(void);
EXPORT u32  grid_overflow(void);
EXPORT u32  grid_last_drop_row(void);

/* Mini game: Bubble Rows (8 x 4 register grid). Ops: 1 li, 2 mv, 3 add, 4 addi. Fields k: 0 op, 1 rd, 2 rs1, 3 rs2, 4 imm. */
EXPORT void bub_start(u32 level, u32 seed);
EXPORT void bub_next(void);
EXPORT u32  bub_exec(u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm);
EXPORT u32  bub_undo(void);
EXPORT void bub_tick(u32 dt_ms);
EXPORT u32  bub_event(void);
EXPORT u32  bub_ev_a(void);
EXPORT u32  bub_ev_b(void);
EXPORT u32  bub_level(void);
EXPORT u32  bub_palette(void);
EXPORT u32  bub_locked(void);
EXPORT u32  bub_reg(u32 i);
EXPORT u32  bub_card(u32 i);
EXPORT u32  bub_row(void);
EXPORT u32  bub_row_mask(void);
EXPORT u32  bub_goal_value(void);
EXPORT u32  bub_goal_n(void);
EXPORT u32  bub_goal_count(void);
EXPORT u32  bub_par(void);
EXPORT u32  bub_won(void);
EXPORT u32  bub_stars(void);
EXPORT u32  bub_clears(void);
EXPORT u32  bub_stars_for(u32 n, u32 par);
EXPORT u32  bub_prog_len(void);
EXPORT u32  bub_sol_len(void);
EXPORT u32  bub_prog_field(u32 i, u32 k);
EXPORT u32  bub_sol_field(u32 i, u32 k);
EXPORT u32  bub_prog_text(u32 i, u32 real);
EXPORT u32  bub_hint(void);
EXPORT u32  bub_hint_field(u32 k);
EXPORT void bub_set_timed(u32 on);
EXPORT u32  bub_timed(void);
EXPORT u32  bub_deal_pct(void);
EXPORT u32  bub_deals(void);
EXPORT void bub_start_match3(u32 stage, u32 seed);
EXPORT u32  bub_swap(u32 a, u32 b);
EXPORT u32  bub_full_board(void);
EXPORT u32  bub_pwr(u32 c);
EXPORT u32  bub_junk_mask(void);
EXPORT u32  bub_goal_kind(void);
EXPORT u32  bub_goal_reg(void);
EXPORT u32  bub_cascade_depth(void);
EXPORT u32  bub_reshuffles(void);
EXPORT u32  bub_op_drag(u32 op, u32 src_a, u32 dst_b);
EXPORT u32  bub_preview_op(u32 op, u32 src_a, u32 dst_b);
EXPORT u32  bub_row_op(u32 row, u32 is_srli);
EXPORT u32  bub_near_miss(void);
EXPORT u32  bub_stuck_mask(void);
EXPORT u32  bub_score(void);
EXPORT u32  bub_moves(void);
EXPORT u32  bub_budget(void);
EXPORT u32  bub_over_budget(void);
EXPORT u32  bub_row_charges(void);
EXPORT u32  bub_op_charges(void);
EXPORT u32  bub_cell_shift(u32 cell, u32 is_srli);
EXPORT u32  bub_build_count(void);
EXPORT u32  bub_strip_len(void);
EXPORT u32  bub_prog_word(u32 i);
EXPORT u32  bub_crush_hint(void);
EXPORT void bub_set_difficulty(u32 diff);
EXPORT void bub_set_endless(u32 on);
EXPORT u32  bub_replay_ok(void);
EXPORT u32  bits_needed(u32 max);

/* Bonus mini games (#11-#15) */
EXPORT void odo_start(u32 challenge);
EXPORT u32  odo_add(i32 delta);
EXPORT i32  odo_signed(void);
EXPORT u32  odo_toggle(u32 bit);
EXPORT u32  odo_value(void);
EXPORT u32  odo_target(void);
EXPORT u32  odo_mode(void);
EXPORT u32  odo_done(void);

EXPORT void shift_start(u32 challenge);
EXPORT void shift_step(i32 dir);
EXPORT void shift_add_start(void);
EXPORT u32  shift_value(void);
EXPORT u32  shift_target(void);
EXPORT u32  shift_slides(void);
EXPORT u32  shift_par(void);
EXPORT u32  shift_lost(void);
EXPORT u32  shift_done(void);

EXPORT void fde_start(u32 puzzle);
EXPORT u32  fde_tap(u32 phase);
EXPORT u32  fde_pc(void);
EXPORT u32  fde_phase(void);
EXPORT u32  fde_steps(void);
EXPORT u32  fde_done(void);
EXPORT u32  fde_nlines(void);
EXPORT u32  fde_line_text(u32 i);
EXPORT u32  fde_reg(u32 r);
EXPORT u32  fde_visited_len(void);
EXPORT u32  fde_visited(u32 i);

EXPORT void shelf_start(u32 challenge);
EXPORT u32  shelf_sw(u32 r, u32 slot);
EXPORT u32  shelf_lw(u32 r, u32 slot);
EXPORT u32  shelf_mv(u32 rd, u32 rs);
EXPORT u32  shelf_add(u32 rd, u32 r1, u32 r2);
EXPORT u32  shelf_reg(u32 r);
EXPORT u32  shelf_mem(u32 slot);
EXPORT u32  shelf_cost(void);
EXPORT u32  shelf_done(void);

EXPORT void mc_start(u32 challenge);
EXPORT u32  mc_set(u32 field, u32 value);
EXPORT u32  mc_word(void);
EXPORT u32  mc_target(void);
EXPORT u32  mc_done(void);
EXPORT u32  mc_reverse(void);
EXPORT u32  mc_is_r_type(void);

/* Solution lock-in sequence (#39) */
EXPORT void lockin_trigger(u32 target_mask, u32 n_lines);
EXPORT u32  lockin_tick(u32 dt_ms);
EXPORT void lockin_skip(void);
EXPORT u32  lockin_active(void);
EXPORT u32  lockin_phase(void);
EXPORT u32  lockin_bits(void);
EXPORT u32  lockin_latch(void);
EXPORT u32  lockin_scale(void);
EXPORT u32  lockin_cool(void);
EXPORT u32  lockin_trace(void);
EXPORT i32  lockin_ev_bit(void);
EXPORT u32  lockin_ev_clunk(void);
EXPORT u32  lockin_lines_done(void);

/* Grading */
EXPORT u32 check(void);
EXPORT u32 check_msg(void);
EXPORT u32 check_cycles(void);
EXPORT u32 check_fail_set(void);

/* Deterministic replay verification (#58, native & WASM) */
u32 verify_replay_words(u32 puzzle_idx, const u32 *words, u32 nwords, u32 *out_cycles, u32 *out_size);
#endif
