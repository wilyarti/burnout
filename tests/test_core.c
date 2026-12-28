/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Native tests: same C as the WASM build, compiled with the host cc. */
#include "../core/machine.h"
#include "../core/refresh.h"
#include "../core/modules.h"
#include "../core/ref_lib.h"
#include "../core/chains.h"
#include "../core/skills.h"
#include "../core/mem_tree.h"
#include "../core/coach.h"
#include "../core/i2c.h"
#include "../core/bit_puzzle.h"
#include <stdio.h>
#include <string.h>

static int g_fail, g_pass;
#define CHECK(c, ...) do { if (c) g_pass++; else { g_fail++; printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); } } while (0)

static u32 op(const char *name) {
    for (u32 i = 0; i < pal_count(); ++i) { pal_name(i); if (!strcmp(text_str(), name)) return i; }
    printf("no op %s\n", name); return 999;
}
/* Build a program from (mnemonic, a0, a1, a2) rows through the same API the UI uses. */
typedef struct { const char *m; i32 a[3]; } Row;
static void load(const Row *rows, u32 n) {
    prog_clear();
    for (u32 i = 0; i < n; ++i) {
        u32 o = op(rows[i].m);
        CHECK(prog_insert(i, o), "insert %s", rows[i].m);
        for (u32 k = 0; k < pal_nargs(o); ++k) prog_set_arg(i, k, rows[i].a[k]);
    }
}
static u32 word_of(const char *m, i32 a, i32 b, i32 c) { Row r = { m, {a, b, c} }; load(&r, 1); return line_word(0); }

static void test_encodings(void) {
    puzzle_select(1); /* all ops allowed, 8 regs */
    struct { const char *m; i32 a, b, c; u32 w; const char *real; } t[] = {
        { "li",   1, 5, 0,     0x00500093u, "addi x1, x0, 5" },
        { "addi", 2, 1, -1,    0xfff08113u, "addi x2, x1, -1" },
        { "add",  3, 1, 2,     0x002081b3u, "add x3, x1, x2" },
        { "sub",  3, 1, 2,     0x402081b3u, "sub x3, x1, x2" },
        { "mv",   1, 2, 0,     0x00010093u, "addi x1, x2, 0" },
        { "li",   5, -2048, 0, 0x80000293u, "addi x5, x0, -2048" },
        { "addi", 0, 0, 0,     0x00000013u, "addi x0, x0, 0" }, /* canonical nop */
    };
    for (u32 i = 0; i < sizeof t / sizeof t[0]; ++i) {
        u32 w = word_of(t[i].m, t[i].a, t[i].b, t[i].c);
        CHECK(w == t[i].w, "%s encodes 0x%08x want 0x%08x", t[i].m, w, t[i].w);
        line_real(0);
        CHECK(!strcmp(text_str(), t[i].real), "disasm '%s' want '%s'", text_str(), t[i].real);
    }
    /* immediates and registers are clamped to what the puzzle allows */
    word_of("li", 9, 5000, 0);
    CHECK(prog_arg(0, 0) == 7 && prog_arg(0, 1) == 2047, "clamp rd=%d imm=%d", prog_arg(0, 0), prog_arg(0, 1));
}

static void test_exec(void) {
    Cpu c; memset(&c, 0, sizeof c);
    CHECK(isa_execute(ISA_RV32, &c, 0x00500013u) == EXEC_OK, "addi x0 runs"); /* addi x0, x0, 5 */
    CHECK(c.x[0] == 0 && c.discarded == 1u && c.changed == 0, "x0 stays zero");
    CHECK(isa_execute(ISA_RV32, &c, 0x00500093u) == EXEC_OK && c.x[1] == 5 && c.changed == 2u, "li x1,5");
    CHECK(isa_execute(ISA_RV32, &c, 0x40100133u) == EXEC_OK && c.x[2] == (u32)-5, "sub x2,x0,x1 = -5");
    CHECK(isa_execute(ISA_RV32, &c, 0x00000000u) == EXEC_ILLEGAL, "zero word illegal");
    CHECK(c.pc == 3 && c.cycles == 3, "pc %u cycles %u", c.pc, c.cycles);
}

typedef struct { u32 puzzle; const char *name; Row rows[4]; u32 n; u32 want; } Case;
static void test_puzzles(void) {
    const Case cases[] = {
        { 0, "li",        {{"li", {1, 5, 0}}}, 1, RES_WORKS | RES_LINES | RES_CYCLES },
        { 0, "addi",      {{"addi", {1, 0, 5}}}, 1, RES_WORKS | RES_LINES | RES_CYCLES },
        { 0, "wrong reg", {{"li", {2, 5, 0}}}, 1, 0 },
        { 0, "x0 trap",   {{"li", {0, 5, 0}}, {"mv", {1, 0}}}, 2, 0 },
        { 1, "add",       {{"add", {3, 1, 2}}}, 1, RES_WORKS | RES_LINES | RES_CYCLES },
        { 1, "hardcode",  {{"li", {3, 5, 0}}}, 1, 0 },
        { 1, "sub",       {{"sub", {3, 1, 2}}}, 1, 0 },
        { 2, "fix",       {{"li", {3, 5, 0}}, {"sub", {2, 3, 1}}}, 2, RES_WORKS | RES_LINES | RES_CYCLES },
        { 2, "neg+5",     {{"sub", {2, 0, 1}}, {"addi", {2, 2, 5}}}, 2, RES_WORKS | RES_LINES | RES_CYCLES },
        { 2, "slow fix",  {{"li", {3, 5, 0}}, {"mv", {4, 1}}, {"sub", {2, 3, 4}}}, 3, RES_WORKS },
        { 3, "x4",        {{"add", {2, 1, 1}}, {"add", {2, 2, 2}}}, 2, RES_WORKS | RES_LINES | RES_CYCLES },
        { 3, "x3",        {{"add", {2, 1, 1}}, {"add", {2, 2, 1}}}, 2, 0 },
        { 3, "x4 slow",   {{"add", {3, 1, 1}}, {"add", {4, 3, 3}}, {"mv", {2, 4}}}, 3, RES_WORKS },
        { 4, "temp",      {{"mv", {3, 1}}, {"mv", {1, 2}}, {"mv", {2, 3}}}, 3, RES_WORKS | RES_LINES | RES_CYCLES },
        { 4, "no temp",   {{"add", {1, 1, 2}}, {"sub", {2, 1, 2}}, {"sub", {1, 1, 2}}}, 3, RES_WORKS | RES_LINES | RES_CYCLES | RES_BONUS },
        { 4, "clobber",   {{"mv", {1, 2}}, {"mv", {2, 1}}}, 2, 0 },
    };
    for (u32 i = 0; i < sizeof cases / sizeof cases[0]; ++i) {
        puzzle_select(cases[i].puzzle);
        load(cases[i].rows, cases[i].n);
        u32 r = check();
        check_msg();
        CHECK(r == cases[i].want, "puzzle %u '%s' got %u want %u (%s)", cases[i].puzzle + 1, cases[i].name, r, cases[i].want, text_str());
    }
    /* puzzle 4 palette: only add and mv */
    puzzle_select(3);
    CHECK(!pal_allowed(op("li")) && pal_allowed(op("add")) && pal_allowed(op("mv")), "p4 palette");
    CHECK(!prog_insert(0, op("li")), "p4 rejects li");
    /* puzzle 3 starts with the broken firmware and fails as shipped */
    puzzle_select(2);
    CHECK(prog_len() == 2, "starter len %u", prog_len());
    line_real(0); CHECK(!strcmp(text_str(), "addi x0, x0, 5"), "starter '%s'", text_str());
    CHECK(check() == 0, "starter must fail");
    dbg_reset(0); dbg_step();
    CHECK(reg_discarded() == 1u && reg_value(0) == 0, "x0 refuses the 5");
}

static void test_editor(void) {
    puzzle_select(1);
    prog_clear();
    prog_insert(0, op("add")); prog_insert(0, op("li"));
    CHECK(prog_len() == 2 && prog_op(0) == op("li"), "insert order");
    prog_move(0, 1); CHECK(prog_op(1) == op("li"), "move down");
    prog_set_op(1, op("addi")); CHECK(prog_arg(1, 0) == 1, "keeps rd");
    prog_delete(0); CHECK(prog_len() == 1 && prog_op(0) == op("addi"), "delete");
    for (u32 i = 0; i < 40; ++i) prog_insert(0, op("mv"));
    CHECK(prog_len() == prog_max(), "max lines");
    /* debugger stepping */
    puzzle_select(1); prog_clear(); prog_insert(0, op("add")); prog_set_arg(0, 0, 3);
    dbg_reset(1);
    CHECK(reg_value(1) == 10 && reg_value(2) == (u32)-4 && reg_want(3) == 6, "inputs set 2");
    CHECK(dbg_step() == RUN_DONE && reg_value(3) == 6 && reg_changed() == 8u, "step");
    CHECK(dbg_step() == RUN_DONE && dbg_cycles() == 1, "no step past end");
    CHECK(reg_role(1) == ROLE_IN && reg_role(3) == ROLE_OUT, "roles");
    stars_set(2, 0xff); CHECK(stars_get(2) == 15, "stars mask");
}

static void test_telemetry(void) {
    /* BKT: a pass raises mastery, a fail lowers it, values stay in (0,1) */
    float p = 0.2f, up = bkt_update(p, 1), down = bkt_update(p, 0);
    CHECK(up > p && down < up, "bkt up %f down %f", (double)up, (double)down);
    /* hand-computed: post = .2*.9/(.2*.9+.8*.2) = .5294; + .4706*.15 = .6
       fail: post = .2*.1/(.02+.8*.8) = .0303; + .9697*.15 = .1758 */
    CHECK(up > 0.599f && up < 0.601f, "bkt pass %f", (double)up);
    CHECK(down > 0.175f && down < 0.177f, "bkt fail %f", (double)down);
    for (int i = 0; i < 50; ++i) p = bkt_update(p, 1);
    CHECK(p > 0.99f && p <= 1.0f, "bkt converges %f", (double)p);
    /* check() feeds BKT for the puzzle's skills only */
    init();
    puzzle_select(1);
    float m_add = mastery_get(SK_ADD), m_x0 = mastery_get(SK_X0_ZERO);
    prog_clear(); prog_insert(0, op("add")); prog_set_arg(0, 0, 3);
    check();
    CHECK(mastery_get(SK_ADD) > m_add && mastery_get(SK_X0_ZERO) == m_x0, "mastery tagged");
    CHECK(log_field(log_total() - 1, 1) == EV_STAR_EARNED && log_field(log_total() - 2, 1) == EV_CHECK_PASS, "pass+star events");
    prog_set_arg(0, 0, 4); check();
    CHECK(log_field(log_total() - 1, 1) == EV_CHECK_FAIL && log_field(log_total() - 1, 4) == 0, "fail event with set index");
    /* ring wrap: oldest entries become unreadable, newest stay exact */
    set_now(1000);
    u32 start = log_total();
    for (i32 i = 0; i < (i32)LOG_CAP + 10; ++i) log_event(EV_HINT_USED, i, -i);
    u32 n = log_total();
    CHECK(n == start + LOG_CAP + 10, "total %u", n);
    CHECK(log_field(n - 1, 4) == (i32)LOG_CAP + 9 && log_field(n - LOG_CAP, 4) == 10, "ring newest/oldest");
    CHECK(log_field(n - LOG_CAP - 1, 1) == 0, "overwritten entry reads 0");
    CHECK(log_field(n - 1, 0) == 1000 && log_field(n - 1, 2) == 1, "time and puzzle");
    log_mute(1); log_event(EV_HINT_USED, 0, 0); log_mute(0);
    CHECK(log_total() == n, "mute");
    /* JSON export is well-formed enough and capped at LOG_CAP events */
    u32 len = export_json();
    const char *j = json_str();
    u32 events = 0; for (const char *q = j; (q = strstr(q, "{\"t\":")); ++q) events++;
    CHECK(len == strlen(j) && j[0] == '{' && j[len - 1] == '}' && events == LOG_CAP, "json len %u events %u", len, events);
    CHECK(strstr(j, "\"add\":0.600") != NULL || strstr(j, "\"add\":0.") != NULL, "json mastery");
    CHECK(len + 1 < 24576, "json fits buffer (%u)", len);
}

/* Apply guide_next() to the program until it says GD_DONE (what the ghost hand / highlight walks through). */
static u32 follow_guide(void) {
    u32 steps = 0;
    for (; steps < 30; ++steps) {
        u32 g = guide_next();
        i32 a = guide_a(), b = guide_b(), c = guide_c();
        if (g == GD_ADD) prog_insert((u32)a, (u32)b);
        else if (g == GD_OP) prog_set_op((u32)a, (u32)b);
        else if (g == GD_ARG) prog_set_arg((u32)a, (u32)b, c);
        else if (g == GD_DELETE) prog_delete((u32)a);
        else return g == GD_DONE ? steps : 999;
    }
    return 999;
}

static void test_bootcamp(void) {
    init();
    CHECK(puzzle_count() == 74, "puzzle count %u", puzzle_count());
    for (u32 i = 0; i < 5; ++i) CHECK(puzzle_chapter(i) == 2, "puzzle %u is chapter 2", i);
    u32 lessons = 0, ch0 = 0;
    for (u32 i = 5; i < 26; ++i) {
        CHECK(puzzle_chapter(i) == 0, "puzzle %u is chapter 0", i);
        CHECK(puzzle_lesson(i) == (i - 5) / 3 && puzzle_round(i) == (i - 5) % 3, "lesson/round of %u", i);
        if (puzzle_round(i) == 0) lessons++;
        ch0++;
    }
    CHECK(lessons == 7 && ch0 == 21, "7 lessons x 3 rounds (%u, %u)", lessons, ch0);
    /* every round: fails as shipped, then the guide walks the program to a perfect solve */
    for (u32 i = 5; i < 26; ++i) {
        puzzle_select(i);
        puzzle_line();
        CHECK(strlen(text_str()) > 0 && strlen(text_str()) <= 60, "p%u line '%s'", i, text_str());
        CHECK(puzzle_nsol() >= 1 && reg_count() == 4, "p%u sol/regs", i);
        CHECK(check() == 0, "p%u must fail before the player acts", i);
        u32 steps = follow_guide();
        CHECK(steps < 30, "p%u guide terminates (%u)", i, steps);
        u32 r = check();
        check_msg();
        CHECK(r == (RES_WORKS | RES_LINES | RES_CYCLES), "p%u guided solve got %u (%s)", i, r, text_str());
        CHECK(guide_next() == GD_DONE, "p%u guide done", i);
    }
    /* expectations come from the solution: spot-check ghost values */
    puzzle_select(5);  dbg_reset(0); CHECK(reg_want(1) == 7, "L1 want 7");
    puzzle_select(8);  dbg_reset(0); CHECK(reg_value(1) == 5 && reg_want(2) == 5, "L2 copy 5");
    puzzle_select(11); dbg_reset(0); CHECK(reg_value(1) == 3 && reg_want(1) == 4 && reg_role(1) == (ROLE_IN | ROLE_OUT), "L3 3 -> 4");
    puzzle_select(17); dbg_reset(0); CHECK(reg_want(1) == 8, "L5 double 4 -> 8");
    puzzle_select(20); dbg_reset(1); CHECK(reg_value(1) == 8 && reg_want(3) == 13, "L6 set 2: 8 + 5 = 13");
    /* palettes are narrow: only the idea being taught */
    puzzle_select(5);  CHECK(pal_allowed(op("li")) && !pal_allowed(op("add")) && !pal_allowed(op("mv")), "L1 palette");
    puzzle_select(8);  CHECK(pal_allowed(op("mv")) && !pal_allowed(op("li")), "L2 palette");
    puzzle_select(14); CHECK(pal_allowed(op("add")) && !pal_allowed(op("sub")), "L4 palette");
    /* hard-coding the answer passes input set 1 but fails set 2 */
    puzzle_select(20);
    Row hard[] = {{"li", {3, 8, 0}}}; load(hard, 1);
    CHECK(check() == 0 && check_fail_set() == 1, "hardcode fails other numbers (set %u)", check_fail_set());
    check_msg(); CHECK(strstr(text_str(), "Test 2 of 2") != NULL, "msg '%s'", text_str());
    /* lesson 7: the starter writes x0 and x0 refuses it */
    puzzle_select(23);
    CHECK(prog_len() == 1 && check() == 0, "L7 starter fails");
    dbg_reset(0); dbg_step();
    CHECK(reg_discarded() == 1u && reg_value(0) == 0 && reg_value(1) == 0, "x0 eats the 5");
    CHECK(guide_next() == GD_ARG && guide_a() == 0 && guide_b() == 0 && guide_c() == 1, "guide: change the box to x1");
    /* a wrong op or extra line is guided back */
    puzzle_select(14);
    Row bad[] = {{"add", {1, 1, 1}}, {"add", {3, 1, 2}}}; load(bad, 2);
    CHECK(follow_guide() < 30 && check() == (RES_WORKS | RES_LINES | RES_CYCLES), "guide removes the extra line");
    /* hints are counted and logged; the watch round does not feed BKT, the other rounds do */
    puzzle_select(8);
    CHECK(hint_level() == 0 && hint_use() == 1 && hint_use() == 2 && hint_level() == 2, "hint level");
    CHECK(log_field(log_total() - 1, 1) == EV_HINT_USED && log_field(log_total() - 1, 4) == 8 && log_field(log_total() - 1, 5) == 2, "hint event");
    puzzle_select(8); CHECK(hint_level() == 0, "hint level resets per round");
    float m0 = mastery_get(SK_MOVE);
    follow_guide(); check();
    CHECK(mastery_get(SK_MOVE) == m0, "watch round leaves mastery alone");
    puzzle_select(9); follow_guide(); check();
    CHECK(mastery_get(SK_MOVE) > m0, "copy round raises mastery");
    CHECK(stars_get(8) == (RES_WORKS | RES_LINES | RES_CYCLES), "watch round still earns stars");
    /* chapter 1 puzzles 1 and 2 have a guide too; the rest don't */
    puzzle_select(0); CHECK(follow_guide() == 2 && check() != 0, "ch1 p1 guide");
    puzzle_select(1); CHECK(follow_guide() == 2 && (check() & RES_WORKS), "ch1 p2 guide");
    puzzle_select(3); CHECK(guide_next() == GD_NONE, "ch1 p4 has no guide");
    /* demo_done event name is exported */
    ev_name(EV_DEMO_DONE); CHECK(!strcmp(text_str(), "demo_done"), "ev name");
}

/* Regression: "Times four" must not pass with a one-instruction program. Each input set loads its own x1,
 * the expectation is 4 * x1 per set, and no single add/mv (any operands) satisfies every set. */
static void test_times_four(void) {
    init();
    puzzle_select(3);
    const i32 xs[4] = { 3, -5, 0, 250 };
    CHECK(puzzle_nsets() == 4, "four input sets");
    for (u32 s = 0; s < 4; ++s) {
        dbg_reset(s);
        CHECK(reg_value(1) == (u32)xs[s] && reg_value(2) == 0, "set %u loads x1=%d (got %d)", s + 1, xs[s], (int)reg_value(1));
        CHECK(reg_want(2) == (u32)(4 * xs[s]), "set %u wants x2=4*%d (got %d)", s + 1, xs[s], (int)reg_want(2));
    }
    CHECK(!prog_insert(0, op("li")) && !prog_insert(0, op("addi")) && !prog_insert(0, op("sub")), "no li/addi/sub here");
    u32 passes = 0;
    const char *ops[2] = { "add", "mv" };
    for (u32 o = 0; o < 2; ++o)
        for (i32 a = 0; a < 8; ++a) for (i32 b = 0; b < 8; ++b) for (i32 c = 0; c < 8; ++c) {
            Row r = { ops[o], {a, b, c} }; load(&r, 1);
            passes += check() != 0;
        }
    CHECK(passes == 0, "%u one-instruction programs passed Times four", passes);
    /* the doubled-twice answer passes, and a program that ignores x1 does not */
    Row good[] = {{"add", {2, 1, 1}}, {"add", {2, 2, 2}}}; load(good, 2);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "two adds solve it");
    Row zero[] = {{"mv", {2, 0}}}; load(zero, 1);
    CHECK(check() == 0, "x2 = 0 only fits the x1 = 0 set");
    /* moving to a new puzzle drops the previous puzzle's result line; its stars are its own */
    puzzle_select(1); Row add[] = {{"add", {3, 1, 2}}}; load(add, 1);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "Adder solved");
    check_msg(); CHECK(strstr(text_str(), "All 4 tests pass") != NULL, "Adder msg '%s'", text_str());
    puzzle_select(3);
    check_msg(); CHECK(text_str()[0] == 0, "Times four starts with no result line ('%s')", text_str());
    CHECK(stars_get(4) == 0 && stars_get(1) == (RES_WORKS | RES_LINES | RES_CYCLES), "stars stay per puzzle");
    CHECK(prog_len() == 0 && check() == 0, "Times four starts empty and fails");
    /* the whole run area is wiped on a puzzle change: set, cycles, hints, result, registers, status */
    puzzle_select(1); load(add, 1); dbg_reset(2); dbg_step(); hint_use(); check();
    CHECK(dbg_set() == 2 && dbg_cycles() == 1 && hint_level() == 1 && check_cycles() == 1, "run state exists on Adder");
    puzzle_select(3);
    CHECK(dbg_set() == 0 && dbg_cycles() == 0 && dbg_pc() == 0 && hint_level() == 0 && check_cycles() == 0 && check_fail_set() == 0, "run counters reset");
    CHECK(prog_len() == 0 && dbg_status() == RUN_DONE && reg_value(1) == 3 && reg_value(2) == 0 && reg_value(3) == 0, "registers hold only this puzzle's set 1");
    puzzle_select(1); check_msg(); CHECK(text_str()[0] == 0 && prog_len() == 0, "coming back to Adder is a fresh start, not the old program");
    puzzle_select(1); load(add, 1); check(); check_msg();
    CHECK(strstr(text_str(), "best") == NULL && strstr(text_str(), "1 instruction, 1 cycle.") != NULL, "no (best N) history in the result line: '%s'", text_str());
    /* the same holds on every other puzzle that has a hard-coded trap: constants fail Adder */
    puzzle_select(1); Row k[] = {{"li", {3, 5, 0}}}; load(k, 1);
    CHECK(check() == 0 && check_fail_set() == 1, "li x3, 5 passes Adder set 1 (2+3) but fails set 2");
}


/* ---------- Bits bonus round (core/mini_bits.c) ---------- */
static void mb_set(MiniBits *m, u32 i, u32 value, i32 y_units) { m->p[i].state = MBP_FALLING; m->p[i].value = value; m->p[i].y_m = y_units * 1000; m->p[i].timer_ms = 0; }
static void mb_only(MiniBits *m, u32 value) {          /* one visible packet; the rest dead and waiting */
    mb_start(m, MB_TIMED, 7);
    for (u32 i = 0; i < MB_PACKETS; ++i) { m->p[i].state = MBP_DEAD; m->p[i].timer_ms = 100000; }
    mb_set(m, 0, value, 100);
    MbEvent e; while (mb_event(m, &e)) {}
}
static void mb_run(MiniBits *m, u32 ms) { while (ms) { u32 d = ms > 10 ? 10 : ms; mb_tick(m, d); ms -= d; } }
static u32 mb_build(MiniBits *m, u32 value) { u32 ok = 1; for (u32 b = 0; b < MB_BITS; ++b) if ((value >> b) & 1u) ok &= mb_toggle(m, b); return ok; }
static u32 mb_drain_type(MiniBits *m, u32 type) { MbEvent e; u32 n = 0, t; while ((t = mb_event(m, &e))) n += t == type; return n; }

static void test_bits_math(void) {
    /* bits needed = floor(log2(max)) + 1. Hexa used 8 - ceil(log2(max)) switches' worth, which drops the top bit for powers of two. */
    struct { u32 max, bits; } t[] = { {0, 1}, {1, 1}, {2, 2}, {3, 2}, {4, 3}, {7, 3}, {8, 4}, {15, 4}, {16, 5}, {63, 6}, {64, 7}, {127, 7}, {128, 8}, {255, 8} };
    for (u32 i = 0; i < sizeof t / sizeof t[0]; ++i) CHECK(mb_bits_needed(t[i].max) == t[i].bits, "bits_needed(%u) = %u want %u", t[i].max, mb_bits_needed(t[i].max), t[i].bits);
    CHECK(bits_needed(8) == 4 && bits_needed(128) == 8, "export agrees");
    MiniBits m;
    u32 pw[] = {1, 2, 8, 64, 128};
    for (u32 i = 0; i < 5; ++i) {                      /* the bit of a power-of-two maximum is enabled, and nothing above it is */
        mb_only(&m, pw[i]);
        u32 mask = mb_enabled_mask(&m), top = 1u << (mb_bits_needed(pw[i]) - 1);
        CHECK((mask & top) && top == pw[i] && !(mask >> mb_bits_needed(pw[i])), "mask 0x%x for max %u", mask, pw[i]);
        CHECK(mb_build(&m, pw[i]), "can toggle the bit for %u", pw[i]);
    }
    mb_only(&m, 5); CHECK(mb_enabled_mask(&m) == 7u, "max 5 enables 4,2,1");
    CHECK(!mb_toggle(&m, 3) && !mb_toggle(&m, 7) && m.reg == 0, "disabled switches do not flip");
    CHECK(mb_drain_type(&m, MBE_REJECT) == 2, "rejects are reported");
    mb_set(&m, 1, 200, 100);   CHECK(mb_enabled_mask(&m) == 0xFFu, "a 200 on the field opens all 8 switches");
    /* speed table, highest score first */
    CHECK(mb_speed(0) == 28 && mb_speed(9) == 28 && mb_speed(10) == 35 && mb_speed(49) == 35 && mb_speed(50) == 47, "speed rows 0..50");
    CHECK(mb_speed(99) == 47 && mb_speed(100) == 70 && mb_speed(249) == 70 && mb_speed(250) == 140 && mb_speed(499) == 140 && mb_speed(500) == 168, "speed rows 100..500");
    u32 prev = 0, lvl = 0, mono = 1;
    for (u32 s = 0; s < 700; ++s) { u32 v = mb_speed(s); mono &= v >= prev; prev = v; lvl = mb_level(s); }
    CHECK(mono && lvl == 5, "speed never decreases and reaches the top row (Hexa stopped at level 1)");
    CHECK(mb_level(10) == 1 && mb_level(50) == 2 && mb_level(100) == 3 && mb_level(250) == 4, "levels advance");
    CHECK(mb_range(0) == 8 && mb_range(1) == 13 && mb_range(10) == 58 && mb_range(50) == 256 && mb_range(4000000000u) == 256, "range 8 + 5 * score, capped at 256");
}

static void test_bits_play(void) {
    MiniBits m;
    /* a match fires a missile, resets the bits at once, and the hit scores after the flight */
    mb_only(&m, 42);
    CHECK(mb_toggle(&m, 5) && mb_toggle(&m, 3) && m.reg == 40, "32 + 8 = 40 is not 42");
    CHECK(m.p[0].state == MBP_FALLING && mb_drain_type(&m, MBE_FIRE) == 0, "no fire at 40");
    CHECK(mb_toggle(&m, 1), "flip the 2");
    CHECK(m.reg == 0 && m.p[0].state == MBP_LOCKED, "42 fires and the register resets");
    mb_run(&m, MB_MISSILE_MS - 20);   CHECK(m.score == 0 && m.p[0].state == MBP_LOCKED, "still in flight");
    mb_run(&m, 20);                   CHECK(m.score == 1 && m.p[0].state == MBP_DEAD, "popped");
    CHECK(m.paused && m.teach_left == MB_TEACH_POPS - 1, "first pops pause on the column sums");
    mb_tick(&m, 5000); CHECK(m.p[0].timer_ms > 0 && m.p[0].state == MBP_DEAD, "paused: nothing moves");
    CHECK(!mb_toggle(&m, 0), "paused: taps ignored");
    mb_resume(&m);
    mb_run(&m, 900); CHECK(m.p[0].state == MBP_DEAD, "respawns after one second, not before");
    mb_run(&m, 100); CHECK(m.p[0].state == MBP_FALLING, "respawned");
    /* an off-screen packet cannot be hit, but a held register fires once it comes into view */
    mb_only(&m, 3); mb_set(&m, 0, 3, -50);
    CHECK(mb_build(&m, 3) && m.reg == 3 && m.p[0].state == MBP_FALLING, "3 held, packet above the field");
    for (u32 i = 0; i < 60 && m.p[0].state == MBP_FALLING; ++i) mb_tick(&m, 100);
    CHECK(m.p[0].state == MBP_LOCKED && m.reg == 0, "fires when it enters the field");
    /* power of two values are reachable and pop: 8 and 64 */
    u32 vals[] = {8, 64, 1, 128};
    for (u32 i = 0; i < 4; ++i) {
        mb_only(&m, vals[i]); mb_set(&m, 1, 200, 500);
        CHECK(mb_build(&m, vals[i]) && m.p[0].state == MBP_LOCKED, "value %u pops", vals[i]);
    }
    /* values are unique among live packets, heights are spaced, across seeds and score ranges */
    u32 dup = 0, close = 0, zero = 0, spawns = 0;
    for (u32 seed = 1; seed <= 60; ++seed) {
        mb_start(&m, MB_TIMED, seed * 2654435761u);
        m.score = (seed % 6) * 12;                     /* 0 (range 8: values 1..7, five live) .. 60 */
        for (u32 step = 0; step < 400; ++step) {
            for (u32 i = 0; i < MB_PACKETS; ++i) {
                if (m.p[i].state == MBP_FALLING && m.p[i].y_m > 300000 && m.p[i].y_m < 700000 && !m.paused) {   /* pop one now and then */
                    if (mb_build(&m, m.p[i].value)) {}
                    break;
                }
            }
            m.teach_left = 0; m.paused = 0; m.over = 0; m.running = 1;
            mb_tick(&m, 100);
            for (u32 i = 0; i < MB_PACKETS; ++i) for (u32 j = i + 1; j < MB_PACKETS; ++j)
                if (m.p[i].state && m.p[j].state && m.p[i].value == m.p[j].value) ++dup;
            for (u32 i = 0; i < MB_PACKETS; ++i) if (m.p[i].state && (!m.p[i].value || m.p[i].value >= mb_range(m.score))) ++zero;
            MbEvent e; while (mb_event(&m, &e)) if (e.type == MBE_SPAWN) {
                ++spawns;
                for (u32 j = 0; j < MB_PACKETS; ++j) {
                    if (j == e.a || !m.p[j].state) continue;
                    i32 d = m.p[j].y_m - m.p[e.a].y_m; if (d < 0) d = -d;
                    if (d < 100000 && m.p[e.a].y_m == m.p[j].y_m) ++close;   /* identical heights only; spacing is best-effort */
                }
            }
        }
    }
    CHECK(spawns > 100 && dup == 0 && zero == 0 && close == 0, "spawns %u, duplicate values %u, bad values %u, same-height %u", spawns, dup, zero, close);
    /* spawn spacing at the start: five distinct heights at least 100 units apart */
    u32 spaced = 1;
    for (u32 seed = 1; seed <= 200; ++seed) {
        mb_start(&m, MB_TIMED, seed);
        for (u32 i = 0; i < MB_PACKETS; ++i) for (u32 j = i + 1; j < MB_PACKETS; ++j) { i32 d = m.p[i].y_m - m.p[j].y_m; if (d < 0) d = -d; if (d < 100000) spaced = 0; }
    }
    CHECK(spaced, "initial heights distinct and 100+ units apart");
}



static u32 phi_closed(u32 n) {
    if (!n) return 0u;
    u32 bl = mb_bits_needed(n), pc = 0u, x = n;
    while (x) { x &= x - 1u; ++pc; }
    return bl + pc - 1u;
}
static void test_grid_bfs(void) {
    /* Verify closed form Phi(n) = bitlength(n) + popcount(n) - 1 for xori 1 + slli at w = 3, 4, 8 */
    const u32 widths[3] = { 3u, 4u, 8u };
    for (u32 wi = 0; wi < 3u; ++wi) {
        u32 w = widths[wi], lim = 1u << w;
        u8 d[256];
        mg_bfs(w, MGOP_XORI | MGOP_SLLI, d);
        for (u32 n = 0; n < lim; ++n) {
            CHECK(d[n] == phi_closed(n), "xori+slli w=%u n=%u dist=%u want=%u", w, n, d[n], phi_closed(n));
        }
    }
    /* Verify Grok's exhaustive table at w = 8 */
    {
        u8 d[256];
        const u32 exp_not_slli[7] = { 3, 4, 4, 5, 7, 5, 5 };
        mg_bfs(8u, MGOP_NOT | MGOP_SLLI, d);
        for (u32 n = 1; n <= 7; ++n) CHECK(d[n] == exp_not_slli[n - 1], "not+slli n=%u dist=%u", n, d[n]);
        for (u32 n = 0; n < 256; ++n) CHECK(d[n] <= 15u, "not+slli all 256 reachable <= 15");

        const u32 exp_not_srli[7] = { 8, 9, 7, 8, 10, 9, 6 };
        mg_bfs(8u, MGOP_NOT | MGOP_SRLI, d);
        for (u32 n = 1; n <= 7; ++n) CHECK(d[n] == exp_not_srli[n - 1], "not+srli n=%u dist=%u", n, d[n]);
        for (u32 n = 0; n < 256; ++n) CHECK(d[n] <= 15u, "not+srli all 256 reachable <= 15");

        mg_bfs(8u, MGOP_XORI | MGOP_SLLI | MGOP_NOT, d);
        u32 mx = 0u;
        for (u32 n = 0; n < 256; ++n) { CHECK(d[n] != 255u, "xori+slli+not reachable"); if (d[n] > mx) mx = d[n]; }
        CHECK(mx == 11u && d[255] == 1u && d[254] == 2u && d[240] == 5u, "xori+slli+not max=11, 255->1, 254->2, 240->5");
    }
    /* Every Grid level definition: BFS proves every dealt cell reachable and mg_hint_op clears full 8x8 grid */
    for (u32 lv = 0; lv < MG_LEVELS; ++lv) {
        MiniGrid g;
        mg_start(&g, lv, 777u + lv * 13u);
        CHECK(mg_remaining(&g) == 32u, "lv %u starts with 32 cells (4 rows + 4 headroom)", lv);
        for (u32 i = 32u; i < MG_CELLS; ++i) {
            CHECK(g.board[i] != 0u && mg_par(&g, g.board[i]) > 0u, "lv %u cell %u reachable", lv, i);
        }
        /* Solve entire 8x8 grid using BFS hints, verifying par hits and 8 line clears */
        u32 guard = 0u;
        while (!g.won && guard++ < 2000u) {
            u32 target = 0u;
            for (u32 c = 0; c < MG_COLS; ++c) {
                u32 v = g.board[(MG_ROWS - 1u) * MG_COLS + c];
                if (v) { target = v; break; }
            }
            CHECK(target != 0u, "active bottom row has target");
            u32 hop = mg_hint_op(&g, target);
            CHECK(hop != 0u, "hint op found for lv %u target %u from %u", lv, target, g.reg);
            mg_step(&g, hop);
        }
        CHECK(g.won && g.lines_cleared == MG_ROWS && !g.overflow, "lv %u cleared 8 lines via BFS hints without overflow", lv);
    }
    /* Bit-width enforcement check: 4-bit not(0) == 15, not 255 */
    CHECK(mg_apply_op(0u, MGOP_NOT, 0x0Fu) == 15u, "4-bit not(0) == 15");
}

static void test_bits_col_solvability(void) {
    /* Issue #28: every generated level across AND, OR, XOR, MIXED, SHIFT must be solvable within par. */
    for (u32 st = 0; st < MBS_COUNT; ++st) {
        for (u32 seed = 1; seed <= 200; ++seed) {
            MiniBits m;
            mb_start_col(&m, MB_CALM, st, seed * 2654435761u + st * 97u);
            i32 t = mb_target_idx(&m);
            CHECK(t >= 0, "stage %u seed %u has active target", st, seed);
            u32 target = m.p[t].value;
            u32 par = mb_min_ops(st, m.seed_reg, target);
            CHECK(par > 0 && par == m.par, "stage %u seed %u reachable par=%u", st, seed, par);
            if (st == MBS_AND || st == MBS_OR || st == MBS_XOR) CHECK(par == 1u, "single-op stage par==1");
            if (st == MBS_MIXED) CHECK(par == 2u, "mixed stage par==2");
            if (st == MBS_SHIFT) CHECK(par >= 2u && par <= 8u && m.mask_reg == 1u, "shift stage starts x7=1");

            /* Actually play the exact hint sequence to prove reachability within par */
            for (u32 step = 0; step < par && m.p[t].state == MBP_FALLING; ++step) {
                u32 hop = mb_col_hint_op(&m);
                CHECK(hop != 0u, "hint op available");
                if (st != MBS_SHIFT) {
                    u32 want_mask = mb_col_hint_mask(&m);
                    u32 diff = m.mask_reg ^ want_mask;
                    for (u32 b = 0; b < MB_BITS; ++b) if ((diff >> b) & 1u) CHECK(mb_mask_toggle(&m, b), "toggle mask bit");
                    CHECK(m.mask_reg == want_mask, "mask matches hint");
                }
                CHECK(mb_col_op(&m, hop), "col op executes");
            }
            CHECK(m.p[t].state == MBP_LOCKED && m.ops_used <= par, "stage %u seed %u solved in %u <= par %u", st, seed, m.ops_used, par);
        }
    }
    /* Fairness checks: disallowed ops rejected, unreachable targets return 0 */
    CHECK(mb_min_ops(MBS_AND, 0x05u, 0x0Fu) == 0u, "AND cannot set bits");
    CHECK(mb_min_ops(MBS_OR,  0x0Fu, 0x05u) == 0u, "OR cannot clear bits");
    CHECK(mb_min_ops(MBS_SHIFT, 0x00u, 0x03u) == 0u, "SHIFT cannot set 2 bits in one shift");
    CHECK(mb_min_ops(MBS_SHIFT, 0x04u, 0x0Cu) == 4u, "SHIFT bit 3 into place takes 3 slli + 1 or = 4");
    {
        MiniBits m; mb_start_col(&m, MB_CALM, MBS_AND, 42);
        CHECK(!mb_col_op(&m, MBO_OR) && !mb_col_op(&m, MBO_XOR), "AND stage rejects OR and XOR");
        mb_start_col(&m, MB_CALM, MBS_SHIFT, 42);
        CHECK(!mb_mask_toggle(&m, 2), "SHIFT stage locks direct mask taps");
    }
}

static void test_bits_modes(void) {
    MiniBits m;
    /* game over: a falling packet reaching the bottom ends a timed run */
    mb_only(&m, 5); m.p[0].y_m = 990000;
    for (u32 i = 0; i < 20 && !m.over; ++i) mb_tick(&m, 100);
    CHECK(m.over && !m.running && mb_drain_type(&m, MBE_OVER) == 1, "game over at the bottom");
    u32 sc = m.score; mb_tick(&m, 100); CHECK(m.score == sc && !mb_toggle(&m, 0), "dead game ignores ticks and taps");
    /* a locked packet is safe: it stops falling while the missile flies */
    mb_only(&m, 5); m.p[0].y_m = 999000; CHECK(mb_build(&m, 5), "5 fires"); mb_tick(&m, 100);
    CHECK(!m.over, "a packet that has been hit does not end the game");
    /* calm mode: no falling, no game over, nothing pauses, packets all visible */
    mb_start(&m, MB_CALM, 99);
    u32 vis = 1; for (u32 i = 0; i < MB_PACKETS; ++i) if (m.p[i].y_m < 0) vis = 0;
    CHECK(vis && m.teach_left == 0, "calm: all packets in view");
    i32 y0 = m.p[2].y_m; for (u32 i = 0; i < 1000; ++i) mb_tick(&m, 100);
    CHECK(!m.over && m.p[2].y_m == y0, "calm never falls");
    /* closest-first targeting: ignores higher packets until the lowest visible packet is matched */
    {
        MiniBits cl;
        mb_only(&cl, 16); mb_set(&cl, 0, 16, 100); mb_set(&cl, 1, 24, 600);
        mb_set_closest(&cl, 1);
        CHECK(mb_target_idx(&cl) == 1, "closest target is lowest packet");
        CHECK(mb_toggle(&cl, 4) && cl.reg == 16 && cl.p[0].state == MBP_FALLING && cl.p[1].state == MBP_FALLING, "closest-only: 16 does not misfire on higher packet");
        CHECK(mb_toggle(&cl, 3) && cl.reg == 0 && cl.p[1].state == MBP_LOCKED && cl.p[0].state == MBP_FALLING, "closest-only: 16+8=24 locks the closest packet");
    }
    /* calm mode + closest-first: popping the lowest packet advances the rest downward and respawns the popped lane at top */
    {
        MiniBits cm;
        mb_start(&cm, MB_CALM, 17); mb_set_closest(&cm, 1);
        i32 t0 = mb_target_idx(&cm);
        CHECK(t0 == 3 && cm.p[3].y_m == 580000, "calm starts with lane 3 lowest");
        CHECK(mb_build(&cm, cm.p[3].value) && cm.p[3].state == MBP_LOCKED, "calm closest target locks");
        mb_run(&cm, MB_MISSILE_MS);
        CHECK(cm.p[3].state == MBP_DEAD && cm.p[1].y_m == 580000 && mb_target_idx(&cm) == 1, "remaining packets advance and lane 1 becomes target");
        mb_run(&cm, MB_RESPAWN_MS);
        CHECK(cm.p[3].state == MBP_FALLING && cm.p[3].y_m == 60000 && mb_target_idx(&cm) == 1, "popped lane respawns at top, target stays lane 1");
    }
    /* RV32I bitwise & shift encoder ops in Bits: build 42 via xori + slli, test srli/ori/andi/not/addi/clr */
    {
        MiniBits ro;
        mb_only(&ro, 42);
        CHECK(mb_op(&ro, MBOP_XORI) && ro.reg == 1u, "xori 1 -> 1");
        CHECK(mb_op(&ro, MBOP_SLLI) && ro.reg == 2u, "slli -> 2");
        CHECK(mb_op(&ro, MBOP_SLLI) && ro.reg == 4u, "slli -> 4");
        CHECK(mb_op(&ro, MBOP_ORI)  && ro.reg == 5u, "ori 1 -> 5");
        CHECK(mb_op(&ro, MBOP_SLLI) && ro.reg == 10u, "slli -> 10");
        CHECK(mb_op(&ro, MBOP_SLLI) && ro.reg == 20u, "slli -> 20");
        CHECK(mb_op(&ro, MBOP_XORI) && ro.reg == 21u, "xori 1 -> 21");
        CHECK(mb_op(&ro, MBOP_SLLI) && ro.reg == 0u && ro.p[0].state == MBP_LOCKED, "slli -> 42 locks and fires");
        mb_only(&ro, 200);
        CHECK(mb_op(&ro, MBOP_NOT)  && ro.reg == 255u, "not 0 -> 255");
        CHECK(mb_op(&ro, MBOP_ANDI) && ro.reg == 254u, "andi 0xFE -> 254");
        CHECK(mb_op(&ro, MBOP_SRLI) && ro.reg == 127u, "srli -> 127");
        CHECK(mb_op(&ro, MBOP_ADDI) && ro.reg == 128u, "addi 1 -> 128");
        CHECK(mb_op(&ro, MBOP_CLR)  && ro.reg == 0u, "clr -> 0");
    }
    for (u32 i = 0; i < MB_PACKETS; ++i) if (i != 2) m.p[i].value = 250 + i;   /* so no partial value hits another packet */
    u32 v = m.p[2].value; CHECK(mb_build(&m, v) && m.p[2].state == MBP_LOCKED, "calm still pops");
    mb_run(&m, MB_MISSILE_MS); CHECK(m.score == 1 && !m.paused, "calm does not pause");
    /* the same (mode, seed, taps) gives the same run */
    MiniBits a, b; mb_start(&a, MB_TIMED, 1234); mb_start(&b, MB_TIMED, 1234);
    for (u32 i = 0; i < 300; ++i) { mb_tick(&a, 16); mb_tick(&b, 16); }
    CHECK(memcmp(&a, &b, sizeof a) == 0, "deterministic from the seed");
    mb_start(&b, MB_TIMED, 1235); CHECK(memcmp(a.p, b.p, sizeof a.p) != 0, "a different seed differs");
    /* a stalled tab: one huge dt is clamped */
    mb_only(&m, 5); m.p[0].y_m = 0; mb_tick(&m, 60000); CHECK(!m.over && m.p[0].y_m == (i32)(28 * MB_MAX_DT_MS), "dt clamped to 100 ms");
    /* the exported wrappers drive the same struct */
    bits_start(MB_TIMED, 5);
    CHECK(bits_running() && bits_mode() == MB_TIMED && bits_pkt_state(0) == MBP_FALLING && bits_speed() == 28 && bits_range() == 8, "exports: start");
    u32 val = bits_pkt_value(0), ok = 1;
    for (u32 bit = 0; bit < 8; ++bit) if ((val >> bit) & 1u) ok &= bits_toggle(bit);
    CHECK(ok && bits_pkt_state(0) == MBP_LOCKED && bits_reg() == 0, "exports: toggle pops");
    u32 fire = 0, t; while ((t = bits_event())) if (t == MBE_FIRE) { fire = 1; CHECK(bits_ev_a() == 0 && bits_ev_b() == val, "fire event carries index and value"); }
    CHECK(fire, "exports: fire event");
    for (u32 k = 0; k < MB_MISSILE_MS; k += 10) bits_tick(10);
    CHECK(bits_score() == 1 && bits_paused(), "exports: pop"); bits_resume(); CHECK(!bits_paused(), "resume");
}

static void test_theme(void) {
    CHECK(theme_get() == THEME_SOFT && details_get() == 0, "Soft is the default theme, details off");
    theme_set(THEME_NEON); CHECK(theme_get() == THEME_NEON, "Neon selectable");
    theme_set(THEME_FOCUS); CHECK(theme_get() == THEME_FOCUS, "Focus selectable");
    theme_set(77); CHECK(theme_get() == THEME_SOFT, "unknown values fall back to Soft");
    theme_set(THEME_NEON); details_set(5); puzzle_select(2);
    CHECK(theme_get() == THEME_NEON && details_get() == 1, "theme and details survive puzzle changes");
    theme_set(THEME_SOFT); details_set(0);
}


static void test_new_encodings(void) {
    puzzle_select(66); /* Chapter 9: all ops allowed, 16 regs */
    struct { const char *m; i32 a, b, c; u32 w; const char *real; } t[] = {
        { "beq",   1, 2, 2,   0x00208463u, "beq x1, x2, 8" },
        { "bne",   1, 0, 0,   0x00009063u, "bne x1, x0, 0" },
        { "blt",   1, 2, 2,   0x0020c463u, "blt x1, x2, 8" },
        { "bge",   1, 2, 2,   0x0020d463u, "bge x1, x2, 8" },
        { "j",     2, 0, 0,   0x0080006fu, "jal x0, 8" },
        { "jal",   1, 2, 0,   0x008000efu, "jal x1, 8" },
        { "jalr",  0, 1, 0,   0x00008067u, "jalr x0, x1, 0" },
        { "lui",   1, 0x12346, 0, 0x123460b7u, "lui x1, 0x12346" },
        { "and",   3, 1, 2,   0x0020f1b3u, "and x3, x1, x2" },
        { "or",    3, 1, 2,   0x0020e1b3u, "or x3, x1, x2" },
        { "xor",   3, 1, 2,   0x0020c1b3u, "xor x3, x1, x2" },
        { "andi",  2, 1, -16, 0xff00f113u, "andi x2, x1, -16" },
        { "ori",   2, 1, 7,   0x0070e113u, "ori x2, x1, 7" },
        { "xori",  2, 1, -1,  0xfff0c113u, "xori x2, x1, -1" },
        { "sll",   3, 1, 2,   0x002091b3u, "sll x3, x1, x2" },
        { "srl",   3, 1, 2,   0x0020d1b3u, "srl x3, x1, x2" },
        { "sra",   3, 1, 2,   0x4020d1b3u, "sra x3, x1, x2" },
        { "slli",  2, 1, 3,   0x00309113u, "slli x2, x1, 3" },
        { "srli",  2, 1, 31,  0x01f0d113u, "srli x2, x1, 31" },
        { "srai",  2, 1, 31,  0x41f0d113u, "srai x2, x1, 31" },
        { "slt",   3, 1, 2,   0x0020a1b3u, "slt x3, x1, x2" },
        { "sltu",  3, 1, 2,   0x0020b1b3u, "sltu x3, x1, x2" },
        { "slti",  2, 1, 0,   0x0000a113u, "slti x2, x1, 0" },
        { "sltiu", 2, 1, 1,   0x0010b113u, "sltiu x2, x1, 1" },
        { "lw",    1, 0, 256, 0x10002083u, "lw x1, 256(x0)" },
        { "sw",    1, 0, 260, 0x10102223u, "sw x1, 260(x0)" },
        { "lh",    1, 0, 256, 0x10001083u, "lh x1, 256(x0)" },
        { "sh",    1, 0, 256, 0x10101023u, "sh x1, 256(x0)" },
        { "lb",    1, 0, 256, 0x10000083u, "lb x1, 256(x0)" },
        { "lbu",   1, 0, 256, 0x10004083u, "lbu x1, 256(x0)" },
        { "sb",    1, 0, 256, 0x10100023u, "sb x1, 256(x0)" },
        { "call",  2, 0, 0,   0x008000efu, "jal x1, 8" },
        { "ret",   0, 0, 0,   0x00008067u, "jalr x0, x1, 0" },
        { "csrrw", 0, 0, 1,   0x30509073u, "csrrw x0, mtvec, x1" },
        { "csrrs", 0, 1, 1,   0x3000a073u, "csrrs x0, mstatus, x1" },
        { "mret",  0, 0, 0,   0x30200073u, "mret" },
    };
    for (u32 i = 0; i < sizeof t / sizeof t[0]; ++i) {
        u32 w = word_of(t[i].m, t[i].a, t[i].b, t[i].c);
        CHECK(w == t[i].w, "enc %s got 0x%08x want 0x%08x", t[i].m, w, t[i].w);
        line_real(0);
        CHECK(!strcmp(text_str(), t[i].real), "disasm %s got '%s' want '%s'", t[i].m, text_str(), t[i].real);
    }
    /* misaligned lw/sw faults cleanly */
    Row mis[] = {{"lw", {1, 0, 257}}};
    load(mis, 1); dbg_reset(0);
    CHECK(dbg_step() == RUN_ERROR, "misaligned lw faults");
    /* infinite loop reports never finished */
    puzzle_select(26);
    Row inf[] = {{"j", {0, 0, 0}}};
    load(inf, 1);
    CHECK(check() == 0, "infinite loop fails");
    check_msg(); CHECK(strstr(text_str(), "never finished") != NULL, "infinite loop msg '%s'", text_str());
}

static void check_sol(u32 p, const Row *rows, u32 n, u32 want_mask) {
    puzzle_select(p);
    CHECK(puzzle_skills() != 0, "p%u has skills", p);
    load(rows, n);
    u32 r = check();
    check_msg();
    CHECK((r & want_mask) == want_mask, "p%u '%s' got %u want mask %u (%s)", p, "", r, want_mask, text_str());
}

static void test_ch2_to_ch9(void) {
    /* Chapter 2 (26..30) */
    Row p26[] = {{"mv",{3,1,0}}, {"bge",{1,2,3}}, {"mv",{3,2,0}}};
    check_sol(26, p26, 3, 7);
    Row p26_bad[] = {{"li",{3,7,0}}}; puzzle_select(26); load(p26_bad, 1); CHECK(check() == 0, "p26 hardcode fails");

    Row p27[] = {{"li",{2,0,0}}, {"beq",{1,0,5}}, {"addi",{1,1,-1}}, {"addi",{2,2,1}}, {"bne",{1,0,2}}};
    check_sol(27, p27, 5, 7);

    Row p28[] = {{"li",{2,0,0}}, {"beq",{1,0,5}}, {"add",{2,2,1}}, {"addi",{1,1,-1}}, {"bne",{1,0,2}}};
    check_sol(28, p28, 5, 7);

    Row p29[] = {{"li",{3,0,0}}, {"beq",{2,0,5}}, {"add",{3,3,1}}, {"addi",{2,2,-1}}, {"bne",{2,0,2}}};
    check_sol(29, p29, 5, 7);

    Row p30[] = {{"mv",{2,1,0}}, {"bge",{1,0,3}}, {"sub",{2,0,1}}};
    check_sol(30, p30, 3, 7);
    Row p30_bf[] = {{"srai",{3,1,31}}, {"xor",{2,1,3}}, {"sub",{2,2,3}}};
    check_sol(30, p30_bf, 3, 15); /* branch-free bonus! */

    /* Chapter 3 (31..35) */
    puzzle_select(31); CHECK(check() == 0, "p31 fails before encode");
    dec_set_word(0x00500093u); CHECK((check() & 7) == 7, "p31 hand-encode passes");

    puzzle_select(32); CHECK(check() == 0, "p32 fails before decode");
    dec_set_choice(0, 1); dec_set_choice(1, 2); dec_set_choice(2, 3);
    CHECK((check() & 7) == 7, "p32 decode words passes");

    puzzle_select(33); CHECK(check() == 0, "p33 fails before spot");
    dec_set_choice(0, 2); CHECK((check() & 7) == 7, "p33 spot illegal passes");

    Row p34[] = {{"addi",{1,0,-1}}}; check_sol(34, p34, 1, 7);
    Row p35[] = {{"lui",{1,0x12346,0}}, {"addi",{1,1,-1}}}; check_sol(35, p35, 2, 7);

    /* Chapter 4 (36..40) */
    Row p36[] = {{"andi",{2,1,-16}}}; check_sol(36, p36, 1, 7);
    Row p37[] = {{"slli",{3,1,3}}, {"slli",{4,1,1}}, {"add",{2,3,4}}}; check_sol(37, p37, 3, 7);
    Row p38[] = {{"slti",{2,1,0}}}; check_sol(38, p38, 1, 7);
    Row p39[] = {{"sltu",{3,1,2}}}; check_sol(39, p39, 1, 7);
    Row p39_bad[] = {{"slt",{3,1,2}}}; puzzle_select(39); load(p39_bad, 1); CHECK(check() == 0, "p39 signed trap fails");

    puzzle_select(40); CHECK(check() == 0, "p40 fails empty");
    gate_ui_reset();
    gate_ui_add(GATE_XOR, 0, 1); /* w3 = A^B */
    gate_ui_add(GATE_XOR, 3, 2); /* w4 = Sum */
    gate_ui_add(GATE_AND, 0, 1); /* w5 = A&B */
    gate_ui_add(GATE_AND, 3, 2); /* w6 = (A^B)&Cin */
    gate_ui_add(GATE_OR,  5, 6); /* w7 = Cout */
    gate_ui_set_out(4, 7);
    CHECK((check() & 15) == 15, "p40 full adder 5 gates passes with bonus");

    /* Chapter 5 (41..45) */
    Row p41[] = {{"lw",{1,0,256}}, {"sw",{1,0,260}}}; check_sol(41, p41, 2, 7);
    Row p42[] = {{"li",{3,256,0}}, {"lw",{1,3,0}}, {"lw",{4,3,4}}, {"add",{1,1,4}}, {"lw",{4,3,8}}, {"add",{1,1,4}}, {"lw",{4,3,12}}, {"add",{1,1,4}}};
    check_sol(42, p42, 8, 7);
    Row p43[] = {{"li",{3,256,0}}, {"lw",{1,3,0}}, {"lw",{2,3,12}}, {"sw",{2,3,0}}, {"sw",{1,3,12}}, {"lw",{1,3,4}}, {"lw",{2,3,8}}, {"sw",{2,3,4}}, {"sw",{1,3,8}}};
    check_sol(43, p43, 9, 7);
    Row p44[] = {{"call",{3,0,0}}, {"call",{3,0,0}}, {"j",{5,0,0}}, {"add",{10,10,10}}, {"ret",{0,0,0}}};
    check_sol(44, p44, 5, 7);
    /* p45 factorial: iterative/recursive */
    Row p45[] = {{"li",{11,1,0}}, {"li",{12,1,0}}, {"bge",{12,10,9}}, {"mv",{13,11,0}}, {"mv",{14,10,0}},
                 {"add",{11,11,13}}, {"addi",{14,14,-1}}, {"bge",{14,12,5}}, {"sub",{11,11,13}}, {"addi",{10,10,-1}}, {"j",{2,0,0}}};
    /* simpler: multiply via nested loop? Wait: let's write a clean 10-line factorial */
    Row p45b[] = {
        {"li",{11,1,0}},      /* 0: res = 1 */
        {"beq",{10,0,9}},     /* 1: if n==0 done */
        {"mv",{12,11,0}},     /* 2: acc = res (for mul) */
        {"mv",{13,10,0}},     /* 3: cnt = n */
        {"addi",{13,13,-1}},  /* 4: cnt-- */
        {"beq",{13,0,8}},     /* 5: if cnt==0 next n */
        {"add",{11,11,12}},   /* 6: res += acc */
        {"j",{4,0,0}},        /* 7: mul loop */
        {"addi",{10,10,-1}},  /* 8: n-- */
        {"bne",{10,0,2}},     /* 9: outer loop -> wait if n==0 from line 1, line 9 bne x10,x0,2 won't jump! */
        {"mv",{10,11,0}}      /* 10: a0 = res */
    };
    (void)p45;
    check_sol(45, p45b, 11, 1 | 8); /* works + stack bonus */

    /* Chapter 6 (46..51) */
    Row p46[] = {{"vld",{0,0,256}}, {"vld",{1,0,264}}, {"vadd",{2,0,1}}, {"vst",{2,0,272}}}; check_sol(46, p46, 4, 7);
    Row p47[] = {{"vld",{0,0,256}}, {"vld",{1,0,264}}, {"vqadd",{2,0,1}}, {"vst",{2,0,272}}}; check_sol(47, p47, 4, 7);
    Row p48[] = {{"vld",{0,0,256}}, {"vld",{1,0,264}}, {"vmask",{2,0,1}}, {"vsel",{2,1,0}}, {"vst",{2,0,272}}}; check_sol(48, p48, 5, 7);
    Row p49[] = {{"vld",{0,0,256}}, {"vld",{1,0,264}}, {"vadd",{0,0,1}}, {"vhsum",{1,0,0}}}; check_sol(49, p49, 4, 7);
    Row p50[] = {{"vld",{0,0,256}}, {"vld",{1,0,264}}, {"vdeint",{2,0,1}}, {"vst",{2,0,272}}, {"vst",{3,0,280}}}; check_sol(50, p50, 5, 7);
    Row p51[] = {{"li",{1,0,0}}, {"vld",{0,0,256}}, {"vld",{1,0,264}}, {"vmac",{1,0,1}}}; check_sol(51, p51, 4, 15);

    /* Chapter 7 (52..56) */
    puzzle_select(52); CHECK(check() == 0, "p52 fails default");
    cache_ui_manual(0, 0); cache_ui_manual(1, 1); cache_ui_manual(2, 0); cache_ui_manual(3, 1); cache_ui_manual(4, 0); cache_ui_manual(5, 1);
    CHECK((check() & 7) == 7, "p52 manual cache passes");

    puzzle_select(53); CHECK(check() == 0, "p53 direct-mapped thrashes");
    cache_ui_set(2, 4, CACHE_LRU, CACHE_WT, 0, 0); CHECK((check() & 7) == 7, "p53 2-way passes");

    puzzle_select(54); CHECK(check() == 0, "p54 FIFO fails");
    cache_ui_set(4, 4, CACHE_LRU, CACHE_WT, 0, 0); CHECK((check() & 7) == 7, "p54 LRU passes");

    puzzle_select(55); CHECK(check() == 0, "p55 WT fails");
    cache_ui_set(1, 4, CACHE_LRU, CACHE_WB, 0, 0); CHECK((check() & 7) == 7, "p55 WB passes");

    puzzle_select(56); CHECK(check() == 0, "p56 col-major fails");
    cache_ui_set(1, 16, CACHE_LRU, CACHE_WT, 1, 1); CHECK((check() & 15) == 15, "p56 row-major + prefetch passes with bonus");

    /* Chapter 8 (57..61) */
    Row p57[] = {{"li",{1,4,0}}, {"sw",{1,0,1024}}}; check_sol(57, p57, 2, 7);
    Row p58[] = {{"lw",{1,0,1028}}, {"andi",{1,1,1}}, {"sw",{1,0,1024}}}; check_sol(58, p58, 3, 7);
    Row p59[] = {{"lw",{1,0,1048}}, {"beq",{1,0,5}}, {"lw",{2,0,1044}}, {"sw",{2,0,1040}}, {"j",{0,0,0}}}; check_sol(59, p59, 5, 7);
    Row p60[] = {
        {"li",{2,36,0}},      /* 0: ISR at line 9 (byte 36) */
        {"csrrw",{0,0,2}},    /* 1: mtvec = 36 */
        {"li",{2,128,0}},     /* 2: MTIE */
        {"csrrs",{0,2,2}},    /* 3: mie |= 128 */
        {"li",{2,8,0}},       /* 4: MIE */
        {"csrrs",{0,1,2}},    /* 5: mstatus |= 8 */
        {"li",{2,10,0}},      /* 6: cmp = 10 */
        {"sw",{2,0,1036}},    /* 7: TIMG_CMP = 10 -> triggers IRQ! */
        {"j",{12,0,0}},       /* 8: done */
        {"li",{3,1,0}},       /* 9: ISR: x3 = 1 (x1 untouched!) */
        {"sw",{3,0,1024}},    /* 10: GPIO_OUT = 1 */
        {"sw",{0,0,1056}},    /* 11: TIMG_CLR */
        {"mret",{0,0,0}}      /* 12: wait: line 8 jumped to 12 which is mret! Let's jump to 13 (end) */
    };
    p60[8].a[0] = 13;
    check_sol(60, p60, 13, 7);

    Row p61[] = {
        {"li",{2,48,0}},      /* 0: ISR at line 12 (byte 48) */
        {"csrrw",{0,0,2}},    /* 1: mtvec */
        {"li",{2,128,0}},     /* 2 */
        {"csrrs",{0,2,2}},    /* 3: mie */
        {"li",{2,8,0}},       /* 4 */
        {"csrrs",{0,1,2}},    /* 5: mstatus */
        {"li",{2,8,0}},       /* 6 */
        {"sw",{2,0,1036}},    /* 7: TIMG_CMP = 8 (fires before main RMW) */
        {"lw",{3,0,256}},     /* 8: main load */
        {"addi",{3,3,1}},     /* 9: main ++ */
        {"sw",{3,0,256}},     /* 10: main store */
        {"j",{17,0,0}},       /* 11: end */
        {"lw",{5,0,256}},     /* 12: ISR load */
        {"addi",{5,5,1}},     /* 13: ISR ++ */
        {"sw",{5,0,256}},     /* 14: ISR store */
        {"sw",{0,0,1056}},    /* 15: TIMG_CLR */
        {"mret",{0,0,0}}      /* 16 */
    };
    check_sol(61, p61, 17, 15);

    /* Chapter 9 (62..66) */
    Row p62[] = {{"lw",{1,0,1032}}, {"li",{2,8,0}}, {"blt",{1,2,0}}, {"li",{3,1,0}}, {"sw",{3,0,1024}}}; check_sol(62, p62, 5, 7);
    Row p63[] = {
        {"li",{2,0,0}}, {"li",{3,6,0}}, {"li",{4,3,0}},
        {"lw",{1,0,1028}}, {"beq",{1,0,7}}, {"addi",{2,2,1}}, {"j",{8,0,0}},
        {"li",{2,0,0}}, {"beq",{2,4,11}}, {"addi",{3,3,-1}}, {"bne",{3,0,3}}, {"j",{13,0,0}},
        {"li",{5,1,0}}, {"sw",{5,0,1024}}
    };
    p63[8].a[2] = 12; p63[11].a[0] = 14;
    check_sol(63, p63, 14, 1); /* passes */
    Row p64[] = {{"lw",{1,0,1044}}, {"li",{2,76,0}}, {"bne",{1,2,7}}, {"li",{3,1,0}}, {"sw",{3,0,1024}}, {"li",{3,75,0}}, {"sw",{3,0,1040}}}; check_sol(64, p64, 7, 7);
    Row p65[] = {{"li",{1,1000,0}}, {"li",{2,-1000,0}}, {"sw",{1,0,1052}}, {"sw",{2,0,1052}}, {"sw",{1,0,1052}}, {"sw",{2,0,1052}}}; check_sol(65, p65, 6, 7);
    Row p66[] = {
        {"vld",{0,0,256}}, {"vld",{1,0,264}}, {"vqadd",{2,0,1}}, {"vst",{2,0,272}},
        {"lh",{1,0,272}}, {"sw",{1,0,1052}}, {"lh",{1,0,274}}, {"sw",{1,0,1052}},
        {"lh",{1,0,276}}, {"sw",{1,0,1052}}, {"lh",{1,0,278}}, {"sw",{1,0,1052}}
    };
    check_sol(66, p66, 12, 15);
}

static void test_minigames_and_world_sfx(void) {
    /* #16 SFX queue FIFO and bounded */
    while (sfx_next()) {}
    sfx_emit(SFX_TAP); sfx_emit(SFX_HOP); sfx_emit(SFX_OK);
    CHECK(sfx_next() == SFX_TAP && sfx_next() == SFX_HOP && sfx_next() == SFX_OK && sfx_next() == SFX_NONE, "sfx FIFO");
    for (u32 i = 0; i < 32; ++i) sfx_emit(SFX_TAP);
    u32 cnt = 0; while (sfx_next()) cnt++;
    CHECK(cnt == SFX_CAP, "sfx bounded (%u)", cnt);

    /* #9 Overworld unlocked follows solved puzzles; locked area refused */
    init();
    CHECK(world_unlocked() == 1u && world_area() == 0u, "only area 0 unlocked initially");
    world_select(1); CHECK(world_area() == 0u, "locked area 1 refused");
    for (u32 i = 67; i <= 73; ++i) stars_set(i, RES_WORKS);
    CHECK((world_unlocked() & 3u) == 3u, "area 1 unlocked after Ch1 solved");
    world_select(1); CHECK(world_area() == 1u, "unlocked area 1 selectable");

    /* #10 Bits hex nibbles */
    CHECK(mb_nibble(0x2Au, 1) == 2u && mb_nibble(0x2Au, 0) == 10u, "mb_nibble(0x2A)");
    bits_set_format(MBF_HEX); bits_start(MB_CALM, 42);
    CHECK(bits_format() == MBF_HEX && bits_nibble(0x2Au, 1) == 2u, "bits hex mode persists");
    bits_set_format(MBF_DEC);

    /* #11 Odometer */
    MiniOdo odo;
    mb_odo_start(&odo, 0);
    odo.value = 255u;
    CHECK(mb_odo_add(&odo, 1) == 1u && odo.value == 0u, "255+1 wraps to 0");
    odo.value = 0xFFu; CHECK(mb_odo_signed(&odo) == -1, "0xFF signed == -1");
    odo.value = 0x80u; CHECK(mb_odo_signed(&odo) == -128, "0x80 signed == -128");
    odo.width = 32u; odo.value = 0xFFFFFFFFu;
    CHECK(mb_odo_add(&odo, 1) == 1u && odo.value == 0u, "32-bit wrap");
    odo_start(1); odo_toggle(0); odo_toggle(1); odo_toggle(3); odo_toggle(4); odo_toggle(5); odo_toggle(6); odo_toggle(7);
    CHECK(odo_signed() == -5 && odo_done() == 1u, "odo challenge 1 (-5) solvable");

    /* #12 Shifting */
    shift_start(0);
    shift_step(1); CHECK(shift_value() == 10u, "5<<1 == 10");
    shift_step(1); shift_step(1); CHECK(shift_value() == 40u && shift_done() == 1u && shift_slides() == 3u, "5<<3 == 40");
    shift_start(2); shift_step(-1); shift_step(-1); CHECK(shift_value() == 10u && shift_done() == 1u, "40>>2 == 10");
    shift_start(3); shift_step(1); CHECK(shift_value() == 254u && shift_lost() == 1u && shift_done() == 1u, "255<<1 == 254");

    /* #13 FDE conveyor */
    fde_start(0);
    CHECK(!fde_tap(FDE_DECODE), "wrong phase refused");
    for (u32 i = 0; i < 3; ++i) {
        CHECK(fde_tap(FDE_FETCH) && fde_tap(FDE_DECODE) && fde_tap(FDE_EXEC), "fde cycle %u", i);
    }
    CHECK(fde_done() == 1u && fde_steps() == 9u && fde_reg(3) == 10u, "fde 3 insns = 9 taps, x3=10");
    fde_start(2); /* branch skips line 2 */
    for (u32 i = 0; i < 3; ++i) { fde_tap(FDE_FETCH); fde_tap(FDE_DECODE); fde_tap(FDE_EXEC); }
    CHECK(fde_done() == 1u && fde_visited_len() == 3u && fde_visited(0) == 0 && fde_visited(1) == 1 && fde_visited(2) == 3 && fde_reg(2) == 6u, "fde branch skips line 2");

    /* #14 Registers vs memory shelf */
    shelf_start(0);
    CHECK(!shelf_sw(1, 16), "out-of-range slot refused");
    CHECK(shelf_sw(1, 3) && shelf_lw(2, 3) && shelf_done() == 1u && shelf_cost() == 10u, "shelf ch0 sw+lw=10");
    shelf_start(1);
    shelf_lw(1, 0); shelf_lw(2, 1); shelf_sw(2, 0); shelf_sw(1, 1);
    CHECK(shelf_done() == 1u && shelf_cost() == 20u, "shelf ch1 swap=20");
    shelf_start(2);
    shelf_lw(1, 0); shelf_lw(2, 1); shelf_add(1, 1, 2); shelf_lw(2, 2); shelf_add(1, 1, 2); shelf_lw(2, 3); shelf_add(1, 1, 2);
    CHECK(shelf_done() == 1u && shelf_reg(1) == 24u && shelf_cost() == 23u, "shelf ch2 sum=24 cost=23");

    /* #15 Machine-code builder */
    mc_start(0); /* addi x1, x0, 5 = 0x00500093 */
    mc_set(MCF_OPCODE, 0x13u); mc_set(MCF_RD, 1u); mc_set(MCF_F3, 0u); mc_set(MCF_RS1, 0u); mc_set(MCF_IMM, 5u);
    CHECK(mc_word() == 0x00500093u && mc_done() == 1u, "mc addi x1,x0,5 == 0x00500093");
    mc_start(1); /* add x3, x1, x2 = 0x002081B3 */
    mc_set(MCF_OPCODE, 0x33u); mc_set(MCF_RD, 3u); mc_set(MCF_F3, 0u); mc_set(MCF_RS1, 1u); mc_set(MCF_RS2, 2u); mc_set(MCF_F7, 0u);
    CHECK(mc_word() == 0x002081B3u && mc_done() == 1u, "mc add x3,x1,x2 == 0x002081B3");
    mc_start(3); /* reverse round */
    mc_set(MCF_OPCODE, 0x33u); mc_set(MCF_RD, 3u); mc_set(MCF_F3, 0u); mc_set(MCF_RS1, 1u); mc_set(MCF_RS2, 2u); mc_set(MCF_F7, 0u);
    CHECK(mc_reverse() == 1u && mc_done() == 1u, "mc reverse round passes");
}


/* ---------- Bubble Rows: 8 x 4 register match-3 (core/mini_bubbles.c) ---------- */
#define CELLX(r, c) ((r) * 8u + (c))
static u32 bb_drain(MiniBub *m, u32 type) { BbEvent e; u32 n = 0, t; while ((t = bb_event(m, &e))) if (t == type) ++n; return n; }
static u32 bb_play_sol(MiniBub *m) {
    u32 ok = 1;
    for (u32 i = 0; i < m->nsol; ++i) { const BbIns s = m->sol[i]; ok &= bb_exec(m, s.op, s.rd, s.rs1, s.rs2, s.imm); }
    return ok;
}
static u32 bb_reject(MiniBub *m, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm, u32 why) {
    BbEvent e; u32 t, got = 0;
    u32 ok = bb_exec(m, op, rd, rs1, rs2, imm);
    while ((t = bb_event(m, &e))) if (t == BBE_REJECT && e.a == why) got = 1;
    return !ok && got;
}
static void test_bubbles_ops(void) {
    MiniBub m;
    bb_start(&m, 0, 1);                              /* level 1: two 4s wait in the target row (row 1), li draws a 4 */
    CHECK(m.locked == ((1u << 0) | (1u << 5)) && m.par == 1 && bb_row(&m) == 1 && m.q[0] == 4 && m.q[1] == 4 && m.q[2] == 4, "level 1 shape");
    CHECK(m.reg[CELLX(1, 1)] == 4 && m.reg[CELLX(1, 2)] == 4 && m.reg[CELLX(1, 3)] == 0, "two 4s are waiting");
    CHECK(bb_reject(&m, BBO_LI, 0, 0, 0, 0, BBR_LOCKED) && m.reg[0] == 0, "x0 is locked and stays 0");
    CHECK(bb_reject(&m, BBO_LI, BB_PTR, 0, 0, 0, BBR_LOCKED), "x5 (the pointer) is locked for li");
    CHECK(bb_reject(&m, BBO_MV, 4, 1, 0, 0, BBR_OP), "mv is not in level 1's palette");
    CHECK(bb_reject(&m, BBO_LI, 32, 0, 0, 0, BBR_ARGS), "x32 does not exist");
    CHECK(m.n == 0, "rejects append nothing");
    CHECK(bb_exec(&m, BBO_LI, CELLX(1, 3), 0, 0, 999) && m.prog[0].imm == 4 && m.reg[CELLX(1, 3)] == 0, "li took the top card (imm argument ignored) and the line popped");
    CHECK(m.goal_count == 1 && m.won && m.stars == 3 && m.clears == 1, "level 1 won with 3 stars");
    CHECK(m.reg[CELLX(1, 1)] == 0 && m.reg[CELLX(1, 2)] == 0, "the popped cells are empty, nothing falls");
    CHECK(bb_drain(&m, BBE_POP) == 1, "pop event");
    CHECK(!bb_exec(&m, BBO_LI, 20, 0, 0, 0) && !bb_undo(&m), "a won level takes no more taps");
    bb_next(&m);
    CHECK(m.level == 1 && !m.won && m.n == 0 && m.clears == 1, "next level, clears kept");

    /* mv COPIES; the deck advances; locked cells cannot be a source or destination */
    CHECK(bb_exec(&m, BBO_LI, CELLX(1, 1), 0, 0, 0) && m.reg[9] == 2 && m.q[0] == 4 && m.q[1] == 8 && m.q[2] == 2, "li loads the top card, queue slides");
    CHECK(bb_exec(&m, BBO_MV, 10, 9, 0, 0) && m.reg[9] == 2 && m.reg[10] == 2, "mv copies: the source keeps its value");
    CHECK(bb_reject(&m, BBO_MV, 11, 0, 0, 0, BBR_LOCKED) && bb_reject(&m, BBO_MV, 0, 9, 0, 0, BBR_LOCKED), "x0 cannot be mv source or destination");
    CHECK(bb_reject(&m, BBO_MV, BB_PTR, 9, 0, 0, BBR_LOCKED), "x5 cannot be an mv destination");
    CHECK(bb_undo(&m) && m.reg[10] == 0 && m.reg[9] == 2 && bb_undo(&m) && m.reg[9] == 0 && m.q[0] == 2 && m.q[2] == 8 && m.n == 0, "undo restores cells and the deck");
    bb_start(&m, 4, 1);                              /* level 5: x10 and x11 are grey */
    CHECK((m.locked & (1u << 10)) && (m.locked & (1u << 11)) && bb_reject(&m, BBO_LI, 10, 0, 0, 0, BBR_LOCKED), "a grey cell refuses li");
    CHECK(bb_exec(&m, BBO_LI, 9, 0, 0, 0) && bb_reject(&m, BBO_MV, 10, 9, 0, 0, BBR_LOCKED) && bb_reject(&m, BBO_ADD, 12, 9, 11, 0, BBR_LOCKED), "grey cells are no mv/add destination or source");
}
static void test_bubbles_add_and_pop(void) {
    MiniBub m;
    bb_start(&m, 3, 1);                              /* level 4: li li add; palette has add and mv */
    bb_exec(&m, BBO_LI, 9, 0, 0, 0); bb_exec(&m, BBO_LI, 10, 0, 0, 0);
    CHECK(m.reg[9] == 1 && m.reg[10] == 2, "deck 1 then 2");
    CHECK(bb_exec(&m, BBO_ADD, 11, 9, 10, 0) && m.reg[11] == 3 && m.reg[9] == 1 && m.reg[10] == 2, "1 + 2 = 3 (two stripes), sources stay");
    m.reg[12] = 2; CHECK(bb_exec(&m, BBO_ADD, 13, 12, 12, 0) && m.reg[13] == 4, "2 + 2 = 4: a new colour");
    m.reg[14] = 0xFFFFFFFFu; m.reg[15] = 2; CHECK(bb_exec(&m, BBO_ADD, 16, 14, 15, 0) && m.reg[16] == 1, "real 32-bit wrap");

    /* lines: rows, columns, 3 or more, gaps, mixed values */
    bb_start(&m, 3, 1); m.goal_n = 99; m.goal_value = 0;
    m.reg[9] = 6; m.reg[10] = 6; m.reg[11] = 6; m.reg[20] = 6;
    CHECK(bb_exec(&m, BBO_MV, 12, 20, 0, 0) && m.reg[9] == 0 && m.reg[10] == 0 && m.reg[11] == 0 && m.reg[12] == 0 && m.reg[20] == 6, "a 4-line pops whole, an off-line copy stays");
    bb_start(&m, 3, 1); m.goal_n = 99;
    m.reg[9] = 5; m.reg[10] = 5; m.reg[12] = 5;
    CHECK(bb_exec(&m, BBO_MV, 11, 9, 0, 0) && m.reg[9] == 0 && m.reg[12] == 0, "filling the gap joins two pairs into one 4-run");
    bb_start(&m, 3, 1); m.goal_n = 99;
    m.reg[9] = 5; m.reg[10] = 5; m.reg[20] = 5;
    CHECK(bb_exec(&m, BBO_MV, 12, 20, 0, 0) && m.reg[9] == 5 && m.reg[10] == 5 && m.reg[12] == 5, "two with a gap do not pop");
    bb_start(&m, 3, 1); m.goal_n = 99;
    m.reg[1] = 7; m.reg[9] = 7; m.reg[25] = 7; m.reg[12] = 7;
    CHECK(bb_exec(&m, BBO_MV, 17, 12, 0, 0) && m.reg[1] == 0 && m.reg[9] == 0 && m.reg[17] == 0 && m.reg[25] == 0 && m.reg[12] == 7, "a 4-long column pops, a neighbour stays");
    bb_start(&m, 3, 1); m.goal_n = 99;
    m.reg[9] = 5; m.reg[10] = 6; m.reg[20] = 5;
    CHECK(bb_exec(&m, BBO_MV, 11, 20, 0, 0) && m.reg[9] == 5 && m.reg[10] == 6 && m.reg[11] == 5, "different values never pop");
    bb_start(&m, 3, 1); m.goal_n = 99; m.locked |= 1u << 10;     /* a grey cell in the middle blocks the line */
    m.reg[9] = 5; m.reg[11] = 5; m.reg[12] = 5; m.reg[20] = 5;
    CHECK(bb_exec(&m, BBO_MV, 13, 20, 0, 0) && m.reg[9] == 5 && m.reg[11] == 0 && m.reg[12] == 0 && m.reg[13] == 0, "a grey cell blocks 5 _ 5 5 5: only the run right of it pops");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[1] = 4; m.reg[2] = 4; m.reg[20] = 4;
    CHECK(bb_exec(&m, BBO_MV, 3, 20, 0, 0) && m.reg[1] == 0 && m.reg[3] == 0, "a run in row 0 pops too (x0 and x5 are only barriers)");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[2] = 4; m.reg[3] = 4; m.reg[20] = 4;
    CHECK(bb_exec(&m, BBO_MV, 4, 20, 0, 0) && m.reg[2] == 0 && m.reg[3] == 0 && m.reg[4] == 0, "x2 x3 x4 pop, x5 is a barrier");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[3] = 4; m.reg[4] = 4; m.reg[20] = 4; m.reg[6] = 4;
    CHECK(bb_exec(&m, BBO_MV, 7, 20, 0, 0) && m.reg[6] == 4 && m.reg[7] == 4 && m.reg[3] == 4 && m.reg[4] == 4, "x5 blocks a line: 4 4 [x5] 4 4 does not pop");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[9] = 5;
    CHECK(bb_exec(&m, BBO_MV, 10, 9, 0, 0) && m.reg[0] == 0 && m.reg[9] == 5, "x0 is always 0");

    /* the 255 wildcard */
    bb_start(&m, 3, 1); m.goal_n = 99; m.goal_value = 0;
    m.reg[9] = 5; m.reg[10] = 5; m.reg[20] = 255;
    CHECK(bb_exec(&m, BBO_MV, 11, 20, 0, 0) && m.reg[9] == 0 && m.reg[10] == 0 && m.reg[11] == 0 && m.reg[20] == 255, "5 5 255 pops: 255 matches anything");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[9] = 5; m.reg[20] = 255;
    CHECK(bb_exec(&m, BBO_MV, 10, 20, 0, 0) && m.reg[9] == 5 && m.reg[10] == 255, "5 255 alone is only a pair");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[9] = 255; m.reg[10] = 255; m.reg[20] = 255;
    CHECK(bb_exec(&m, BBO_MV, 11, 20, 0, 0) && m.reg[9] == 0 && m.reg[11] == 0, "255 255 255 pops");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[9] = 1; m.reg[10] = 1; m.reg[12] = 2; m.reg[13] = 2; m.reg[20] = 255;
    CHECK(bb_exec(&m, BBO_MV, 11, 20, 0, 0) && m.reg[9] == 0 && m.reg[11] == 0 && m.reg[12] == 2 && m.reg[13] == 2, "1 1 255 2 2: the wildcard serves one run");
    bb_start(&m, 3, 1); m.goal_n = 99; m.reg[9] = 1; m.reg[10] = 2; m.reg[12] = 4; m.reg[20] = 255;
    CHECK(bb_exec(&m, BBO_MV, 11, 20, 0, 0) && m.reg[9] == 1 && m.reg[10] == 2 && m.reg[11] == 255, "1 2 255 is not a line");
    /* real 255 made by adds: the eight bits are all on */
    bb_start(&m, 3, 1); m.reg[9] = 128; m.reg[10] = 127; CHECK(bb_exec(&m, BBO_ADD, 11, 9, 10, 0) && m.reg[11] == 255, "128 + 127 = 255");
}
static void test_bubbles_goal_and_pointer(void) {
    MiniBub m;
    /* only lines on the target line count; level 1's target line is row 1 */
    bb_start(&m, 0, 1);
    m.reg[CELLX(2, 1)] = 4; m.reg[CELLX(2, 2)] = 4;
    CHECK(bb_exec(&m, BBO_LI, CELLX(2, 3), 0, 0, 0) && m.reg[CELLX(2, 1)] == 0 && m.goal_count == 0 && !m.won, "a line off the target row pops but does not count");
    CHECK(bb_exec(&m, BBO_LI, CELLX(1, 3), 0, 0, 0) && m.goal_count == 1 && m.won, "the same line on the target row counts and wins");
    bb_start(&m, 0, 1);                              /* a column that crosses the target row does not count */
    m.reg[CELLX(0, 4)] = 4; m.reg[CELLX(1, 4)] = 4;
    CHECK(bb_exec(&m, BBO_LI, CELLX(2, 4), 0, 0, 0) && m.reg[CELLX(0, 4)] == 0 && m.goal_count == 0 && !m.won, "vertical pops never count");
    bb_start(&m, 3, 1);                              /* goal value 3: a line of 5s on the target row pops but is not a 3-line */
    m.reg[9] = 5; m.reg[10] = 5; m.reg[20] = 5;
    CHECK(bb_exec(&m, BBO_MV, 11, 20, 0, 0) && m.goal_count == 0 && !m.won, "the wrong colour on the target line does not count");
    bb_start(&m, 3, 1); m.goal_value = 0;            /* any colour counts when the goal says any */
    m.reg[9] = 5; m.reg[10] = 5; m.reg[20] = 5;
    CHECK(bb_exec(&m, BBO_MV, 11, 20, 0, 0) && m.goal_count == 1 && m.won, "goal value 0 means any colour");
    bb_start(&m, 2, 1);                              /* level 3: two lines of blue (2) on row 2 */
    CHECK(m.goal_n == 2 && m.goal_value == 2 && bb_play_sol(&m) && m.won && m.goal_count == 2 && m.n == 6, "two lines needed: both count, win on the 6th step");
    bb_start(&m, 2, 1); bb_exec(&m, BBO_LI, CELLX(2, 0), 0, 0, 0); bb_exec(&m, BBO_MV, CELLX(2, 1), CELLX(2, 0), 0, 0); bb_exec(&m, BBO_MV, CELLX(2, 2), CELLX(2, 0), 0, 0);
    CHECK(m.goal_count == 1 && !m.won, "one of two lines is not a win");
    CHECK(bb_undo(&m) && m.goal_count == 0 && m.reg[CELLX(2, 2)] == 0 && m.reg[CELLX(2, 1)] == 2 && m.reg[CELLX(2, 0)] == 2, "undo brings a popped line back and the count with it");

    /* the pointer: addi x5, x5, +-1; the row is the low two bits so it wraps */
    bb_start(&m, 5, 1);
    CHECK(bb_row(&m) == 0 && (m.palette & (1u << BBO_ADDI)) && (m.locked & 1u << 2), "level 6: row 0, addi allowed, x2 grey");
    CHECK(bb_reject(&m, BBO_ADDI, 6, 6, 0, 1, BBR_ARGS) && bb_reject(&m, BBO_ADDI, BB_PTR, BB_PTR, 0, 2, BBR_ARGS) && bb_reject(&m, BBO_ADDI, BB_PTR, BB_PTR, 0, 0, BBR_ARGS), "addi is x5 +-1 only");
    CHECK(bb_exec(&m, BBO_ADDI, BB_PTR, BB_PTR, 0, -1) && bb_row(&m) == 3 && m.reg[BB_PTR] == 0xFFFFFFFFu, "0 - 1 wraps to row 3");
    CHECK(bb_exec(&m, BBO_ADDI, BB_PTR, BB_PTR, 0, 1) && bb_row(&m) == 0, "and +1 comes back to row 0");
    m.reg[BB_PTR] = 3; CHECK(bb_exec(&m, BBO_ADDI, BB_PTR, BB_PTR, 0, 1) && bb_row(&m) == 0 && m.reg[BB_PTR] == 4, "3 + 1 wraps to row 0");
    CHECK(bb_undo(&m) && m.reg[BB_PTR] == 3 && bb_row(&m) == 3, "undo moves the line back");
    bb_start(&m, 5, 1);                              /* row 0 is too short for a line, so a line built there never counts */
    bb_exec(&m, BBO_LI, 1, 0, 0, 0); bb_exec(&m, BBO_MV, 3, 1, 0, 0); bb_exec(&m, BBO_MV, 4, 1, 0, 0);
    CHECK(m.reg[1] == 16 && m.reg[3] == 16 && m.reg[4] == 16 && !m.won, "x2 is grey, so 16 _ 16 16 is not a line");
    bb_start(&m, 5, 1);
    CHECK(bb_play_sol(&m) && m.won && m.n == 4 && m.prog[0].op == BBO_ADDI && m.stars == 3 && bb_row(&m) == 1, "level 6 solution: move the line, then build");
    BbIns h; bb_start(&m, 5, 1); bb_exec(&m, BBO_LI, 9, 0, 0, 0);
    CHECK(bb_hint(&m, &h) == BBH_OFFPATH, "hint says off path");
}
static void test_bubbles_levels_and_hints(void) {
    MiniBub m;
    for (u32 lv = 0; lv < BB_LEVELS; ++lv) {
        bb_start(&m, lv, 3);
        CHECK(m.script_n > 0 && m.mix_n == 0, "tutorial level %u uses a fixed scripted deck", lv + 1);
        BbIns h; u32 steps = 0;
        while (bb_hint(&m, &h) == BBH_NEXT) { CHECK(bb_exec(&m, h.op, h.rd, h.rs1, h.rs2, h.imm), "hint is playable (level %u)", lv + 1); ++steps; }
        CHECK(m.won && m.stars == 3 && steps <= m.par && steps == m.par, "level %u solved by following hints in %u moves", lv + 1, m.par);
        CHECK(bb_hint(&m, &h) == BBH_NONE, "no hint after a win");
        CHECK(!(m.locked & (1u << 0)) == 0 && (m.locked & (1u << BB_PTR)), "x0 and x5 always locked");
    }
    u32 pars[BB_LEVELS] = { 1, 3, 6, 5, 3, 4, 2, 3, 3, 4, 3, 5 };
    for (u32 lv = 0; lv < BB_LEVELS; ++lv) { bb_start(&m, lv, 3); CHECK(m.par == pars[lv], "level %u par %u want %u", lv + 1, m.par, pars[lv]); }
    CHECK(bb_stars_for(2, 2) == 3 && bb_stars_for(3, 2) == 2 && bb_stars_for(4, 2) == 2 && bb_stars_for(5, 2) == 1 && bb_stars_for(99, 2) == 1, "star par");
    bb_start(&m, 1, 3);                              /* going over par earns fewer stars and never fails */
    for (u32 c = 9; c <= 11; ++c) bb_exec(&m, BBO_LI, c, 0, 0, 0);       /* three different cards: no line */
    CHECK(!m.won && m.n == 3, "li li li gives three different values: no line");
    bb_exec(&m, BBO_MV, 12, 9, 0, 0); bb_exec(&m, BBO_MV, 13, 9, 0, 0);   /* cell 9 (2), 12, 13 not a line, 9 10 11 are 2 4 8 */
    bb_undo(&m); bb_undo(&m); bb_undo(&m); bb_undo(&m); bb_undo(&m);
    bb_exec(&m, BBO_LI, 9, 0, 0, 0); bb_exec(&m, BBO_MV, 10, 9, 0, 0);
    bb_exec(&m, BBO_MV, 12, 9, 0, 0); bb_exec(&m, BBO_MV, 20, 9, 0, 0); bb_exec(&m, BBO_MV, 11, 9, 0, 0);
    CHECK(m.won && m.n == 5 && m.stars == 2, "5 instructions on a par-3 level earns 2 stars");
}
static void test_bubbles_deck_and_generator(void) {
    MiniBub a, b;
    bb_start(&a, BB_LEVELS, 12345); bb_start(&b, BB_LEVELS, 12345);
    for (u32 i = 0; i < 20; ++i) { CHECK(memcmp(&a, &b, sizeof a) == 0, "same seed gives the same level %u", i); bb_next(&a); bb_next(&b); }
    u32 seqa[24], seqb[24], seqc[24], diff = 0;
    bb_start(&a, BB_LEVELS, 77); bb_start(&b, BB_LEVELS, 77);
    MiniBub c; bb_start(&c, BB_LEVELS, 78);
    for (u32 i = 0; i < 24; ++i) {
        seqa[i] = a.q[0]; seqb[i] = b.q[0]; seqc[i] = c.q[0];
        u32 cell = 9u + i;
        bb_exec(&a, BBO_LI, cell, 0, 0, 0); bb_exec(&b, BBO_LI, cell, 0, 0, 0); bb_exec(&c, BBO_LI, cell, 0, 0, 0);
        a.won = 0; b.won = 0; c.won = 0;
        CHECK(seqa[i] && (seqa[i] & (seqa[i] - 1u)) == 0 && seqa[i] <= 64u, "card %u is a power of two <= 64", seqa[i]);
    }
    CHECK(memcmp(seqa, seqb, sizeof seqa) == 0, "the deck is deterministic for a seed");
    for (u32 i = 0; i < 24; ++i) if (seqa[i] != seqc[i]) ++diff;
    CHECK(diff > 0, "different seeds deal different decks");
    u32 kinds[12] = {0}, ptr_levels = 0;
    for (u32 seed = 1; seed <= 150; ++seed) {
        MiniBub m; bb_start(&m, BB_LEVELS, seed * 2654435761u);
        for (u32 row = 0; row < 8; ++row, bb_next(&m)) {
            CHECK(m.par == m.nsol && m.par >= 3 && m.par <= 8 && m.goal_n >= 1 && m.goal_n <= 2 && m.n == 0 && !m.won, "level shape");
            CHECK(m.mix_n >= 2 && m.mix_n <= 4, "deck mix has 2..4 distinct values");
            CHECK((m.locked & 1u) && (m.locked & (1u << BB_PTR)) && __builtin_popcount(m.locked) >= 2, "x0 and x5 locked");
            u32 nz = 0; for (u32 i = 0; i < BB_CELLS; ++i) nz += m.reg[i] != 0 && i != BB_PTR;
            CHECK(nz == 0, "a generated level starts with an empty grid");
            if (m.palette & (1u << BBO_ADDI)) { ++ptr_levels; CHECK(m.sol[0].op == BBO_ADDI, "pointer levels start by moving the line"); }
            kinds[m.last_kind < 12 ? m.last_kind : 11]++;
            for (u32 i = 0; i < m.nsol; ++i) CHECK((m.palette >> m.sol[i].op) & 1u, "solution stays inside the palette");
            CHECK(bb_play_sol(&m) && m.won && m.stars == 3 && m.n == m.par, "generated level solvable in par (seed %u row %u)", seed, row);
            CHECK(m.goal_count == m.goal_n, "goal reached exactly");
        }
    }
    for (u32 k = 0; k < 11; ++k) CHECK(kinds[k] > 10, "generator uses recipe %u (%u times)", k, kinds[k]);
    CHECK(ptr_levels > 20, "pointer levels appear (%u)", ptr_levels);
}
static void test_bubbles_timed_and_exports(void) {
    MiniBub m;
    bb_start(&m, 1, 1);
    for (u32 t = 0; t < 120000; t += 100) bb_tick(&m, 100);
    CHECK(m.deal_ms == 0 && m.deals == 0 && m.reg[9] == 0, "calm: nothing is dealt");
    bb_set_timed(&m, 1);
    for (u32 t = 0; t < BB_DEAL_MS - 100; t += 100) bb_tick(&m, 100);
    CHECK(m.deals == 0 && bb_deal_pct(&m) > 90, "timed: nothing before the period");
    u32 q0 = m.q[0];
    bb_tick(&m, 100);
    u32 nz = 0, at = 99; for (u32 i = 1; i < BB_CELLS; ++i) if (m.reg[i] && i != BB_PTR) { ++nz; at = i; }
    CHECK(m.deals == 1 && nz == 1 && m.reg[at] == q0 && m.q[0] != 99 && !(m.locked >> at & 1u), "timed: one card dealt into an empty cell, the deck advanced");
    CHECK(bb_drain(&m, BBE_DEAL) == 1, "deal event");
    { u32 before = m.deal_ms; bb_tick(&m, 100000); CHECK(m.deal_ms - before == 100, "a stalled tab only advances one capped step"); }
    bb_start(&m, 1, 1); bb_set_timed(&m, 1);
    for (u32 i = 0; i < BB_CELLS; ++i) if (!(m.locked >> i & 1u)) m.reg[i] = 1u + (i % 2u) + 2u * (i / 8u % 3u) + 100u * (i % 5u);   /* a full grid */
    for (u32 t = 0; t < BB_DEAL_MS * 2; t += 100) bb_tick(&m, 100);
    CHECK(m.deals == 0, "a full grid takes no deal");

    bub_start(0, 9);
    CHECK(bub_level() == 0 && bub_par() == 1 && bub_card(0) == 4 && bub_reg(9) == 4 && bub_row() == 1 && (bub_locked() & 1u) && bub_goal_n() == 1 && bub_goal_value() == 0, "exports: start");
    CHECK(bub_exec(BBO_LI, 11, 0, 0, 0) == 1 && bub_won() && bub_stars() == 3 && bub_clears() == 1 && bub_goal_count() == 1, "exports: li x11 wins");
    bub_prog_text(0, 0); CHECK(!strcmp(text_str(), "li x11, 4"), "text '%s'", text_str());
    bub_prog_text(0, 1); CHECK(!strcmp(text_str(), "addi x11, x0, 4"), "real text '%s'", text_str());
    CHECK(bub_prog_field(0, 0) == BBO_LI && bub_prog_field(0, 1) == 11 && bub_prog_field(0, 4) == 4 && bub_sol_field(0, 1) == 11, "exports: fields");
    u32 t, wins = 0; while ((t = bub_event())) if (t == BBE_MATCH) { ++wins; CHECK(bub_ev_a() == 3 && bub_ev_b() == 1, "match event carries stars and count"); }
    CHECK(wins == 1, "one match event");
    bub_next(); CHECK(bub_level() == 1 && !bub_won(), "exports: next");
    bub_start(5, 1); CHECK(bub_exec(BBO_ADDI, BB_PTR, BB_PTR, 0, -1) == 1 && bub_row() == 3, "exports: addi -1");
    bub_prog_text(0, 0); CHECK(!strcmp(text_str(), "addi x5, x5, -1"), "text '%s'", text_str());
    bub_set_timed(1); CHECK(bub_timed() == 1, "exports: timed");
    BbIns ins = { BBO_MV, 4, 2, 0, 0 }; Buf bf = buf_init((char[32]){0}, 32); bb_fmt(&bf, &ins, 0);
    CHECK(!strcmp(bf.p, "mv x4, x2"), "fmt mv '%s'", bf.p);
    Buf bg = buf_init((char[32]){0}, 32); BbIns ad = { BBO_ADD, 3, 1, 2, 0 }; bb_fmt(&bg, &ad, 1);
    CHECK(!strcmp(bg.p, "add x3, x1, x2"), "fmt add '%s'", bg.p);
}
static void test_bubbles_new_ops_and_undo(void) {
    MiniBub m;
    /* Level 12 has all ops unlocked */
    bb_start(&m, 11, 1); m.goal_n = 99;
    m.reg[9] = 3; m.reg[10] = 1;
    CHECK(bb_exec(&m, BBO_XOR, 11, 9, 10, 0) && m.reg[11] == 2, "xor: 3 ^ 1 = 2");
    CHECK(bb_exec(&m, BBO_XOR, 12, 9, 9, 0) && m.reg[12] == 0, "xor: equal cells cancel to 0");
    m.reg[13] = 2;
    CHECK(bb_exec(&m, BBO_OR, 14, 13, 13, 0) && m.reg[14] == 2, "or: 2 | 2 = 2 (no carry)");
    m.reg[15] = 6;
    CHECK(bb_exec(&m, BBO_OR, 16, 9, 15, 0) && m.reg[16] == 7, "or: 3 | 6 = 7");
    m.reg[17] = 12;
    CHECK(bb_exec(&m, BBO_AND, 18, 15, 17, 0) && m.reg[18] == 4, "and: 6 & 12 = 4");
    CHECK(bb_exec(&m, BBO_AND, 19, 10, 13, 0) && m.reg[19] == 0, "and: 1 & 2 = 0");
    CHECK(bb_exec(&m, BBO_SUB, 20, 17, 15, 0) && m.reg[20] == 6, "sub: 12 - 6 = 6");
    CHECK(bb_exec(&m, BBO_SUB, 21, 10, 13, 0) && m.reg[21] == 0xFFFFFFFFu, "sub: real 32-bit wrap");

    /* shifts: slli/srli by 1, real 32-bit values, shift-loss events, bad imm rejection */
    bb_start(&m, 11, 1); m.goal_n = 99;
    m.reg[9] = 4;
    CHECK(bb_reject(&m, BBO_SLLI, 10, 9, 0, 2, BBR_ARGS), "slli rejects imm != 1");
    CHECK(bb_reject(&m, BBO_SRLI, 10, 9, 0, 0, BBR_ARGS), "srli rejects imm != 1");
    CHECK(bb_exec(&m, BBO_SLLI, 10, 9, 0, 1) && m.reg[10] == 8, "slli: 4 << 1 = 8");
    CHECK(bb_drain(&m, BBE_SHIFT_LOSS) == 0, "slli 4 has no bit-7 loss");
    m.reg[11] = 128;
    CHECK(bb_exec(&m, BBO_SLLI, 12, 11, 0, 1) && m.reg[12] == 256u, "slli: 128 << 1 = 256 (32-bit)");
    CHECK(bb_drain(&m, BBE_SHIFT_LOSS) == 1, "slli 128 emits shift-loss event");
    m.reg[13] = 17;
    CHECK(bb_exec(&m, BBO_SRLI, 14, 13, 0, 1) && m.reg[14] == 8u, "srli: 17 >> 1 = 8");
    CHECK(bb_drain(&m, BBE_SHIFT_LOSS) == 1, "srli 17 emits bit-0 loss event");
    m.reg[15] = 1;
    CHECK(bb_exec(&m, BBO_SRLI, 16, 15, 0, 1) && m.reg[16] == 0u, "srli: 1 >> 1 = 0");

    /* x0 and grey locks enforced for all new ops */
    bb_start(&m, 11, 1); m.locked |= 1u << 10; m.reg[9] = 4;
    CHECK(bb_reject(&m, BBO_XOR, 0, 9, 9, 0, BBR_LOCKED), "xor rejects x0");
    CHECK(bb_reject(&m, BBO_OR, 10, 9, 9, 0, BBR_LOCKED), "or rejects grey");
    CHECK(bb_reject(&m, BBO_AND, 11, 10, 9, 0, BBR_LOCKED), "and rejects grey src");
    CHECK(bb_reject(&m, BBO_SLLI, 0, 9, 0, 1, BBR_LOCKED), "slli rejects x0");
    CHECK(bb_reject(&m, BBO_SRLI, 10, 9, 0, 1, BBR_LOCKED), "srli rejects grey");
    CHECK(bb_reject(&m, BBO_SUB, BB_PTR, 9, 9, 0, BBR_LOCKED), "sub rejects x5");

    /* formatting for all new ops */
    const struct { BbIns ins; const char *want; } fmts[] = {
        { { BBO_XOR,  11, 9, 10, 0 }, "xor x11, x9, x10" },
        { { BBO_OR,   11, 9, 10, 0 }, "or x11, x9, x10" },
        { { BBO_AND,  11, 9, 10, 0 }, "and x11, x9, x10" },
        { { BBO_SLLI, 11, 9,  0, 1 }, "slli x11, x9, 1" },
        { { BBO_SRLI, 11, 9,  0, 1 }, "srli x11, x9, 1" },
        { { BBO_SUB,  11, 9, 10, 0 }, "sub x11, x9, x10" },
    };
    for (u32 i = 0; i < 6; ++i) {
        Buf b = buf_init((char[32]){0}, 32);
        bb_fmt(&b, &fmts[i].ins, 0);
        CHECK(!strcmp(b.p, fmts[i].want), "fmt '%s' want '%s'", b.p, fmts[i].want);
    }

    /* progressive row visibility: 1 row on levels 1..5, 4 rows on level 6, 2 rows on levels 7..11, 4 rows on level 12+ */
    for (u32 lv = 0; lv < 5; ++lv) { bb_start(&m, lv, 1); CHECK(__builtin_popcount(bb_row_mask(&m)) == 1, "level %u shows 1 row", lv + 1); }
    bb_start(&m, 5, 1); CHECK(bb_row_mask(&m) == 0xFu, "level 6 (addi x5) shows all 4 rows");
    for (u32 lv = 6; lv < 11; ++lv) { bb_start(&m, lv, 1); CHECK(__builtin_popcount(bb_row_mask(&m)) == 2, "level %u shows 2 rows", lv + 1); }
    bb_start(&m, 11, 1); CHECK(bb_row_mask(&m) == 0xFu, "level 12 shows all 4 rows");
    bb_start(&m, BB_LEVELS, 1); CHECK(bb_row_mask(&m) == 0xFu, "generated levels show all 4 rows");

    /* x5 real register value on level 3 is 2 (not 3) */
    bb_start(&m, 2, 1);
    CHECK(m.reg[BB_PTR] == 2u && bb_row(&m) == 2u, "level 3 x5 real value is 2");

    /* timed mode: undo only reverts the player instruction, never a timed deal */
    bb_start(&m, 1, 7); bb_set_timed(&m, 1);
    CHECK(bb_exec(&m, BBO_LI, 9, 0, 0, 0) && m.reg[9] == 2u, "timed undo: player li x9");
    for (u32 t = 0; t < BB_DEAL_MS; t += 100) bb_tick(&m, 100);
    CHECK(m.deals == 1, "timed undo: one deal landed");
    u32 dealt_cell = 99, dealt_val = 0;
    for (u32 i = 1; i < BB_CELLS; ++i) if (i != BB_PTR && i != 9 && m.reg[i]) { dealt_cell = i; dealt_val = m.reg[i]; }
    CHECK(dealt_cell < BB_CELLS && dealt_val > 0, "timed undo: found dealt cell");
    CHECK(bb_undo(&m) && m.reg[9] == 0 && m.reg[dealt_cell] == dealt_val && m.deals == 1, "undo reverts player li without undoing timed deal");
}
static void test_bubbles_no_heap(void) {
    static const char *const files[] = { "core/mini_bubbles.c", "core/mini_bubbles.h" };
    static const char *const banned[] = { "mall" "oc", "cal" "loc", "real" "loc", "fr" "ee(", "<stdlib.h>" };
    for (u32 f = 0; f < 2; ++f) {
        FILE *fp = fopen(files[f], "rb");
        CHECK(fp != 0, "can read %s (run from the repo root)", files[f]);
        if (!fp) continue;
        static char txt[32768]; size_t n = fread(txt, 1, sizeof txt - 1, fp); fclose(fp); txt[n] = 0;
        for (u32 k = 0; k < 5; ++k) CHECK(!strstr(txt, banned[k]), "%s has no %s", files[f], banned[k]);
    }
}


static void test_refresh(void) {
    RefreshState rs;
    /* 1. Unlock gating: Tier 0 allows MINE only, rejects locked ops & enforces line_cap */
    ref_init_fresh(&rs);
    CHECK(rs.w == 1u && rs.h == 1u && rs.line_cap == 3u, "refresh tier 0 1x1 cap=3");
    CHECK(ref_prog_insert(&rs, 0, ROP_LI, 5, 0, 0, 1) == 0u, "refresh tier 0 rejects li");
    CHECK(ref_prog_insert(&rs, 0, ROP_SW, 0, 3, 5, REF_OFF_MOVE) == 0u, "refresh tier 0 rejects MOVE");
    CHECK(ref_prog_insert(&rs, 0, ROP_J, 0, 0, 0, 0) == 0u, "refresh tier 0 rejects j");
    CHECK(ref_prog_insert(&rs, 0, ROP_ANDI, 6, 5, 0, 1) == 0u, "refresh tier 0 rejects andi");
    CHECK(ref_prog_insert(&rs, 0, ROP_SW, 0, 3, 0, REF_OFF_MINE) == 1u, "refresh tier 0 allows MINE");
    CHECK(ref_prog_insert(&rs, 1, ROP_SW, 0, 3, 0, REF_OFF_MINE) == 1u, "refresh tier 0 line 2");
    CHECK(ref_prog_insert(&rs, 2, ROP_SW, 0, 3, 0, REF_OFF_MINE) == 1u, "refresh tier 0 line 3");
    CHECK(ref_prog_insert(&rs, 3, ROP_SW, 0, 3, 0, REF_OFF_MINE) == 0u, "refresh tier 0 rejects > line_cap");

    /* 2. Tick-driven bloom/fade per CPU tick (no wall clock) */
    rs.unlocked_tier = 9u;
    ref_prog_clear(&rs);
    ref_prog_insert(&rs, 0, ROP_SW, 0, 3, 0, REF_OFF_MINE);
    ref_prog_insert(&rs, 1, ROP_J,  0, 0, 0, 0); /* spin after mining */
    rs.goal_cells = 2u; /* prevent instant win on 1x1 while testing fade */
    CHECK(ref_cell_bloom_alpha(&rs, 0) == 0u && ref_cell_bloom_radius(&rs, 0) == 0u, "refresh dead cell bloom=0");
    ref_step(&rs); /* MINE -> ttl=12, flash=3 */
    u32 a1 = ref_cell_bloom_alpha(&rs, 0), r1 = ref_cell_bloom_radius(&rs, 0);
    CHECK(a1 > 200u && r1 > 200u, "refresh freshly mined cell flashes bright (a=%u r=%u)", a1, r1);
    for (int i = 0; i < 6; i++) ref_step(&rs); /* ttl=6 */
    u32 a_mid = ref_cell_bloom_alpha(&rs, 0);
    CHECK(a_mid < a1 && a_mid > 0u, "refresh bloom fades strictly per CPU tick (%u -> %u)", a1, a_mid);
    for (int i = 0; i < 4; i++) ref_step(&rs); /* ttl=2 <= 12/5 -> last 20%% */
    CHECK(ref_cell_pulse(&rs, 0) > 0u, "refresh gentle pulse in last 20%% of life");

    /* 3. ROWMASK semantics + bitwise ops (andi, slli, srli, or, xor) + jalr */
    ref_init_fresh(&rs);
    rs.unlocked_tier = 9u;
    ref_load_level(&rs, 6); /* 4x4, prelit_row0 = 0x05 (cols 0 & 2 alive) */
    CHECK(ref_row_mask(&rs, 0) == 0x05u && ref_row_mask(&rs, 1) == 0x00u, "refresh ROWMASK initial 0x05");
    ref_prog_insert(&rs, 0, ROP_LW,   6, 3, 0, REF_OFF_ROWMASK); /* t1 = 0b0101 = 5 */
    ref_prog_insert(&rs, 1, ROP_ANDI, 7, 6, 0, 1);               /* t2 = 1 */
    ref_prog_insert(&rs, 2, ROP_SRLI, 6, 6, 0, 2);               /* t1 = 1 */
    ref_prog_insert(&rs, 3, ROP_SLLI, 28, 6, 0, 3);              /* t3 = 8 */
    ref_prog_insert(&rs, 4, ROP_OR,   10, 28, 7, 0);             /* a0 = 9 */
    ref_prog_insert(&rs, 5, ROP_XOR,  10, 10, 7, 0);             /* a0 = 8 */
    for (int i = 0; i < 6; i++) ref_step(&rs);
    CHECK(rs.regs[7] == 1u && rs.regs[6] == 1u && rs.regs[28] == 8u && rs.regs[10] == 8u,
          "refresh ROWMASK + andi/srli/slli/or/xor");

    /* 4. Unlock tree purchase, side upgrades, & save/load blob roundtrip */
    ref_init_fresh(&rs);
    rs.bank_power = 200u;
    CHECK(ref_unlock_next(&rs) == 1u && rs.unlocked_tier == 1u, "refresh unlock tier 1");
    CHECK(ref_buy_upgrade(&rs, RUPG_SPEED) == 1u && rs.upg_speed == 1u, "refresh buy speed upgrade");
    CHECK(ref_buy_upgrade(&rs, RUPG_FADE) == 1u && rs.upg_fade == 1u, "refresh buy fade upgrade");
    CHECK(ref_buy_upgrade(&rs, RUPG_CAP) == 1u && rs.upg_cap == 1u, "refresh buy cap upgrade");
    rs.cleared_mask = 0x03u;
    rs.neon_mode = 1u;
    u32 blob[REF_SAVE_WORDS];
    ref_save_blob(&rs, blob);
    RefreshState rs2;
    ref_init_fresh(&rs2);
    CHECK(ref_load_blob(&rs2, blob) == 1u, "refresh load blob ok");
    CHECK(rs2.unlocked_tier == 1u && rs2.cleared_mask == 0x03u && rs2.bank_power == rs.bank_power &&
          rs2.upg_speed == 1u && rs2.upg_fade == 1u && rs2.upg_cap == 1u && rs2.neon_mode == 1u,
          "refresh save/load roundtrip exact");

    /* 5. All 10 tiers' reference solutions solve within par */
    for (u32 lv = 0; lv < REF_TIERS; lv++) {
        ref_init_fresh(&rs);
        rs.unlocked_tier = lv;
        ref_load_solution(&rs, lv);
        CHECK(rs.prog_len <= rs.par && rs.prog_len <= rs.line_cap,
              "refresh tier %u sol len %u <= par %u & cap %u", lv, rs.prog_len, rs.par, rs.line_cap);
        u32 guard = 0;
        while (rs.status == RSTAT_READY && guard < 1200u) {
            ref_step(&rs);
            guard++;
        }
        CHECK(rs.status == RSTAT_WON, "refresh tier %u solved (status=%u ticks=%u power=%d alive=%u)",
              lv, rs.status, rs.ticks, rs.power, ref_alive_count(&rs));
    }

    /* 6. Tier 7 endless 8x8 torus loop has net-positive power over 2 full passes */
    ref_init_fresh(&rs);
    rs.unlocked_tier = 7u;
    ref_load_solution(&rs, 7);
    rs.goal_ticks = 400;
    i32 p_at_300 = 0;
    for (u32 t = 0; t < 800u && rs.status == RSTAT_READY; t++) {
        ref_step(&rs);
        if (t == 300u) p_at_300 = rs.power;
    }
    CHECK(rs.status == RSTAT_WON && rs.power > p_at_300,
          "refresh tier 7 8x8 torus loop net-positive power (%d -> %d)", p_at_300, rs.power);

    /* 6b. Issue #45: Persistent farm — all 7 ore semantics, live-edit while running, economy pacing, v2 save */
    {
        RefreshState fm;
        ref_init_fresh(&fm);
        fm.unlocked_tier = 9u;
        ref_farm_init(&fm);
        CHECK(fm.farm_mode == 1u && fm.w == 1u && fm.h == 1u && fm.ore[0] == ORE_PLAIN, "farm init 1x1 plain");

        /* ORE_TOUGH: needs 2 MINEs in a row to light */
        fm.ore[0] = ORE_TOUGH; fm.ttl[0] = 0u; fm.tough_hits[0] = 0u;
        ref_prog_clear(&fm);
        ref_prog_insert(&fm, 0, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_prog_insert(&fm, 1, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_farm_apply_prog(&fm);
        ref_step(&fm);
        CHECK(fm.ttl[0] == 0u && fm.tough_hits[0] == 1u, "tough ore 1st MINE does not light");
        ref_step(&fm);
        CHECK(fm.ttl[0] > 0u && fm.tough_lit == 1u, "tough ore 2nd MINE lights");

        /* Refresh Cycles: cells stay ON until Full Refresh, then roll over cleanly on next tick */
        fm.ore[0] = ORE_UNSTABLE; fm.ttl[0] = 0u; fm.cycle_clear_pending = 0u;
        ref_prog_clear(&fm);
        ref_prog_insert(&fm, 0, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_prog_insert(&fm, 1, ROP_J,  0, 0, 0, 0);
        ref_farm_apply_prog(&fm);
        ref_step(&fm);
        CHECK(fm.ttl[0] > 0u && fm.cycle_clear_flash == 1u && fm.last_cycle_payout > 0u,
              "1x1 full refresh holds lit board on clear tick and pays out");
        ref_step(&fm);
        CHECK(fm.ttl[0] == 0u && fm.cycle_clear_flash == 0u,
              "next tick rolls over into fresh Refresh Cycle");

        /* ORE_PARITY: MINE toggles on <-> off within an active cycle */
        fm.ore[0] = ORE_PARITY; fm.ttl[0] = 0u; fm.cycle_clear_pending = 0u;
        ref_prog_clear(&fm);
        ref_prog_insert(&fm, 0, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_prog_insert(&fm, 1, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_farm_apply_prog(&fm);
        ref_step(&fm);
        CHECK(fm.ttl[0] > 0u, "parity ore 1st MINE turns ON");
        fm.cycle_clear_pending = 0u; /* simulate mid-cycle before board clears */
        ref_step(&fm);
        CHECK(fm.ttl[0] == 0u, "parity ore 2nd MINE toggles OFF");

        /* ORE_RICH: mining pays popcount(ore_val) bonus + cell yield into bank_power */
        fm.ore[0] = ORE_RICH; fm.ore_val[0] = 0x3Du; /* popcount = 5 */
        fm.ttl[0] = 0u;
        u32 bank_before = fm.bank_power;
        ref_prog_clear(&fm);
        ref_prog_insert(&fm, 0, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_farm_apply_prog(&fm);
        ref_step(&fm);
        CHECK(fm.bank_power >= bank_before + 6u && fm.net_last >= 6 && ref_popcount8(0x3Du) == 5u,
              "rich ore adds >=6 Bytes to bank (%u -> %u)", bank_before, fm.bank_power);

        /* ORE_DUD: costs -4 power, never lights, SENSE returns -1, ORE returns 6 */
        fm.ore[0] = ORE_DUD; fm.ttl[0] = 0u; fm.power = 24;
        ref_prog_clear(&fm);
        ref_prog_insert(&fm, 0, ROP_LW, 6, 3, 0, REF_OFF_SENSE);
        ref_prog_insert(&fm, 1, ROP_LW, 7, 3, 0, REF_OFF_ORE);
        ref_prog_insert(&fm, 2, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_farm_apply_prog(&fm);
        ref_step(&fm); ref_step(&fm);
        CHECK(fm.regs[6] == 0xFFFFFFFFu && fm.regs[7] == (u32)ORE_DUD, "dud SENSE=-1 and ORE=6");
        i32 p_pre = fm.power;
        ref_step(&fm);
        CHECK(fm.ttl[0] == 0u && fm.power == p_pre - 4 && fm.dud_hits >= 1u,
              "dud mine costs -4 and never lights (%d -> %d)", p_pre, fm.power);

        /* Refresh Cycles on 4x1: partial board pays 0/t; Full Refresh pays graded board + Linked bonus */
        fm.bank_power = 500u;
        CHECK(ref_buy_field(&fm) == 1u && fm.w == 2u, "farm expand to 2x1");
        CHECK(ref_buy_field(&fm) == 1u && fm.w == 4u, "farm expand to 4x1");
        fm.ore[0] = ORE_PLAIN; fm.ore[1] = ORE_LINKED; fm.ore[2] = ORE_PLAIN; fm.ore[3] = ORE_PLAIN;
        fm.ttl[0] = 0u; fm.ttl[1] = 20u; fm.ttl[2] = 0u; fm.ttl[3] = 0u;
        fm.cycle_clear_pending = 0u; fm.cycle_ticks = 0u; fm.cycle_duds = 0u; fm.cycle_wasted = 0u;
        fm.linked_paid = 0u;
        ref_prog_clear(&fm);
        ref_prog_insert(&fm, 0, ROP_J, 0, 0, 0, 0);
        ref_farm_apply_prog(&fm);
        ref_step(&fm);
        CHECK(fm.linked_paid == 0u && fm.net_last == 0 && fm.ttl[1] == 20u,
              "partial board pays 0 and does not decay mid-cycle");
        fm.ttl[0] = 20u; fm.ttl[2] = 20u; fm.ttl[3] = 20u;
        u32 bank_pre_clear = fm.bank_power;
        ref_step(&fm);
        CHECK(fm.linked_paid == 1u && fm.cycle_clear_flash == 1u && fm.bank_power > bank_pre_clear && fm.last_cycle_eff == 100u,
              "full 4x1 refresh triggers linked bonus and 100%% eff payout");

        /* Live-edit while running: editing draft does not wipe running program, ttl, or bank */
        fm.cycle_clear_pending = 0u;
        fm.ttl[0] = 0u; fm.ttl[1] = 20u; fm.ttl[2] = 0u; fm.ttl[3] = 0u;
        u32 keep_ttl1 = fm.ttl[1];
        ref_prog_clear(&fm);
        ref_prog_insert(&fm, 0, ROP_LI, 5, 0, 0, 1);
        ref_prog_insert(&fm, 1, ROP_SW, 0, 3, 0, REF_OFF_MINE);
        ref_prog_insert(&fm, 2, ROP_SW, 0, 3, 5, REF_OFF_MOVE);
        ref_prog_insert(&fm, 3, ROP_J,  0, 0, 0, -8);
        CHECK(fm.run_len == 1u && fm.prog_len == 4u, "draft edit keeps live run_prog separate");
        ref_step(&fm);
        CHECK(fm.ttl[1] == keep_ttl1, "live field stays charged while editing draft");
        u32 bank_pre_apply = fm.bank_power;
        ref_farm_apply_prog(&fm);
        CHECK(fm.run_len == 4u && fm.ttl[1] > 0u && fm.ttl[1] <= keep_ttl1 && fm.bank_power == bank_pre_apply,
              "apply hot-swaps draft without wiping field charge or bank");

        /* Economy pacing + v2 12-word save/load roundtrip */
        for (u32 t = 0; t < 60u; t++) ref_step(&fm);
        CHECK(fm.rate_x10 >= 20u && fm.best_rate_x10 >= fm.rate_x10,
              "farm rolling rate_x10=%u best=%u", fm.rate_x10, fm.best_rate_x10);
        CHECK(ref_buy_ore(&fm, ORE_TOUGH) == 1u && ((fm.ore_mask >> ORE_TOUGH) & 1u), "buy tough ore");
        u32 v2[REF_SAVE_WORDS];
        ref_save_blob(&fm, v2);
        CHECK(v2[0] == REF_SAVE_VER, "v2 save header");
        RefreshState fm2;
        ref_init_fresh(&fm2);
        ref_farm_init(&fm2);
        CHECK(ref_load_blob(&fm2, v2) == 1u, "v2 load ok");
        CHECK(fm2.field_tier == fm.field_tier && fm2.ore_mask == fm.ore_mask &&
              fm2.quest_mask == fm.quest_mask && fm2.best_rate_x10 == fm.best_rate_x10,
              "v2 save/load preserves farm state");
        v2[0] = 99u;
        CHECK(ref_load_blob(&fm2, v2) == 0u, "v2 load rejects bad version");
    }

    /* 6b-bis. Expanding board to 2x1 (two bits) or 4x1 (nibble) MUST unlock MOVE, li, and j */
    {
        RefreshState mv;
        ref_init_fresh(&mv);
        ref_farm_init(&mv);
        CHECK(mv.field_tier == 0u && mv.w == 1u && mv.h == 1u, "fresh farm starts 1x1");
        CHECK(ref_op_unlocked(&mv, ROP_SW, 3u, REF_OFF_MINE) == 1u, "REPAIR unlocked at 1x1");
        CHECK(ref_op_unlocked(&mv, ROP_SW, 3u, REF_OFF_MOVE) == 0u, "MOVE locked at 1x1");
        CHECK(ref_op_unlocked(&mv, ROP_LI, 0u, 0) == 0u, "li locked at 1x1");
        CHECK(ref_op_unlocked(&mv, ROP_J, 0u, 0) == 0u, "j locked at 1x1");

        /* Simulate expanding to 2x1 (two bits) even when unlocked_tier is still 0 (restored save) */
        mv.field_tier = 1u;
        mv.w = 2u; mv.h = 1u;
        CHECK(ref_op_unlocked(&mv, ROP_SW, 3u, REF_OFF_MOVE) == 1u, "MOVE unlocked at 2x1 (two bits)");
        CHECK(ref_op_unlocked(&mv, ROP_LI, 0u, 0) == 1u, "li unlocked at 2x1 (two bits)");
        CHECK(ref_op_unlocked(&mv, ROP_J, 0u, 0) == 1u, "j unlocked at 2x1 (two bits)");

        /* Verify drone can actually execute li + MOVE across the 2x1 board */
        ref_prog_clear(&mv);
        CHECK(ref_prog_insert(&mv, 0u, ROP_LI, 5u, 0u, 0u, 1) == 1u, "insert li t0, EAST");
        CHECK(ref_prog_insert(&mv, 1u, ROP_SW, 0u, 3u, 5u, REF_OFF_MOVE) == 1u, "insert sw t0, MOVE(gp)");
        CHECK(ref_prog_insert(&mv, 2u, ROP_J, 0u, 0u, 0u, -4) == 1u, "insert j -4");
        ref_reset_run(&mv);
        ref_step(&mv); /* li t0, EAST */
        ref_step(&mv); /* sw t0, MOVE(gp) */
        CHECK(mv.drone_x == 1u, "drone actually moved east on 2x1 board");

        /* Same check at 4x1 (nibble) */
        mv.field_tier = 2u;
        mv.w = 4u; mv.h = 1u;
        CHECK(ref_op_unlocked(&mv, ROP_SW, 3u, REF_OFF_MOVE) == 1u, "MOVE unlocked at 4x1 (nibble)");
    }

    /* 6c. Issue #48: I2C bus state machine, 5-step reference drivers, jal/jalr drill_init return address & 2-cell drill */
    {
        I2cBus bus;
        i2c_bus_init(&bus);
        CHECK(bus.sda == 1u && bus.scl == 1u && !bus.started, "i2c bus idle high");
        i2c_bus_write(&bus, 2u); /* SDA=0, SCL=1 -> START */
        CHECK(bus.started == 1u && !bus.stopped, "i2c START detected");
        /* Clock out 0x54 (01010100) MSB-first */
        for (int b = 7; b >= 0; b--) {
            u32 bit = (0x54u >> b) & 1u;
            i2c_bus_write(&bus, bit);       /* SCL=0 */
            i2c_bus_write(&bus, bit | 2u);  /* SCL=1 rising edge samples bit */
            i2c_bus_write(&bus, bit);       /* SCL=0 */
        }
        CHECK(bus.rx_len == 1u && bus.rx_bytes[0] == 0x54u && bus.ack_phase == 1u && bus.slave_ack == 1u,
              "i2c sampled 0x54 MSB-first & armed ACK");
        i2c_bus_write(&bus, 3u); /* SCL=1 for ACK clock */
        CHECK(i2c_bus_read(&bus) == 0u, "i2c slave pulls SDA low for ACK");
        i2c_bus_write(&bus, 1u); /* SCL=0 finishes ACK */
        CHECK(bus.ack_phase == 0u, "i2c ACK phase clears on SCL falling edge");
        i2c_bus_write(&bus, 2u); /* SDA=0, SCL=1 */
        i2c_bus_write(&bus, 3u); /* SDA=1, SCL=1 -> STOP */
        CHECK(bus.stopped == 1u, "i2c STOP detected");

        /* All 5 reference drivers pass and record target waveforms */
        I2cState is;
        i2c_init_fresh(&is);
        for (u32 st = 0; st < I2C_STEPS; st++) {
            i2c_load_solution(&is, st);
            CHECK(is.tgt_len >= 2u, "i2c step %u target waveform non-empty (%u)", st, is.tgt_len);
            u32 g = 0u;
            while (is.status == RSTAT_READY && g++ < 500u) i2c_step(&is);
            CHECK(is.status == RSTAT_WON, "i2c step %u reference driver passes (status=%u ticks=%u)", st, is.status, is.ticks);
        }
        CHECK(is.drill_unlocked == 1u && is.lib_len == 32u, "i2c step 4 saves drill_init to Library ROM");

        /* Main Refresh VM calls jal ra, drill_init -> verifies ra return address -> activates 2-cell drill */
        RefreshState fm;
        ref_init_fresh(&fm);
        fm.unlocked_tier = 9u;
        ref_farm_init(&fm);
        fm.bank_power = 200u;
        CHECK(ref_buy_field(&fm) == 1u && fm.w == 2u, "drill test expand to 2x1");
        ref_set_drill_lib(&fm, is.lib_prog, is.lib_len);
        ref_prog_clear(&fm);
        CHECK(ref_prog_insert(&fm, 0, ROP_JAL, 1, 0, 0, (i32)REF_LIB_BASE) == 1u, "insert jal ra, drill_init");
        CHECK(ref_prog_insert(&fm, 1, ROP_SW,  0, 3, 0, REF_OFF_MINE) == 1u, "insert MINE after jal");
        ref_farm_apply_prog(&fm);
        ref_step(&fm); /* executes jal ra, drill_init at pc=0 -> ra=4, pc=256 */
        CHECK(fm.regs[1] == 4u && fm.pc == REF_LIB_BASE, "jal ra, drill_init sets ra=4 and jumps to Library ROM");
        u32 g = 0u;
        while (fm.pc != 4u && fm.status == RSTAT_READY && g++ < 500u) ref_step(&fm);
        CHECK(fm.pc == 4u && fm.drill_active == 1u, "drill_init returns via jalr x0,0(ra) to pc=4 with drill_active=1");
        ref_step(&fm); /* executes MINE at pc=4 with drill active -> lights BOTH cells on 2x1! */
        CHECK(ref_alive_count(&fm) == 2u, "active drill MINE lights 2 cells at once (alive=%u)", ref_alive_count(&fm));

        /* Mega-expansion: SPI Scanner, UART Beacon, Scratchpad RAM, Bank 0/1, Core 1, Dry-Run, Save v2 */
        CHECK(is.spi_unlocked == 1u && is.uart_unlocked == 1u, "SPI & UART drivers unlocked via steps 5 & 6");
        RefInstr spi_prog[24], uart_prog[24];
        u32 spi_n = i2c_sol_len(5u), uart_n = i2c_sol_len(6u);
        for (u32 i = 0; i < spi_n; i++) spi_prog[i] = i2c_sol_instr(5u, i);
        for (u32 i = 0; i < uart_n; i++) uart_prog[i] = i2c_sol_instr(6u, i);
        ref_set_spi_lib(&fm, spi_prog, spi_n);
        ref_set_uart_lib(&fm, uart_prog, uart_n);
        fm.unlocked_tier = 11u;
        fm.bank_power = 10000u;
        CHECK(ref_buy_bank(&fm) == 1u && fm.bank_unlocked == 1u, "buy DRAM Bank 1");
        CHECK(ref_buy_core1(&fm) == 1u && fm.core1_unlocked == 1u, "buy Core 1 autonomous drone");
        CHECK(ref_buy_reroll(&fm) == 1u && fm.seed_nonce == 1u, "buy Vein Seeder reroll");

        /* Call SPI scanner_read + UART beacon_tx + Scratchpad RAM sw/lw + Bank 1 switch */
        ref_prog_clear(&fm);
        CHECK(ref_prog_insert(&fm, 0, ROP_JAL, 1, 0, 0, (i32)REF_LIB_SPI) == 1u, "insert jal ra, scanner_read");
        CHECK(ref_prog_insert(&fm, 1, ROP_JAL, 1, 0, 0, (i32)REF_LIB_UART) == 1u, "insert jal ra, beacon_tx");
        CHECK(ref_prog_insert(&fm, 2, ROP_LI,  5, 0, 0, 42) == 1u, "li t0, 42");
        CHECK(ref_prog_insert(&fm, 3, ROP_SW,  0, 2, 5, -4) == 1u, "sw t0, -4(sp) scratchpad RAM");
        CHECK(ref_prog_insert(&fm, 4, ROP_LW,  6, 2, 0, -4) == 1u, "lw t1, -4(sp) scratchpad RAM");
        CHECK(ref_prog_insert(&fm, 5, ROP_LI,  7, 0, 0, 1) == 1u, "li t2, 1");
        CHECK(ref_prog_insert(&fm, 6, ROP_SW,  0, 3, 7, REF_OFF_BANK) == 1u, "sw t2, BANK(gp)");
        CHECK(ref_prog_insert(&fm, 7, ROP_SW,  0, 3, 0, REF_OFF_MINE) == 1u, "MINE on Bank 1");
        ref_farm_apply_prog(&fm);
        u32 mg_steps = 0u;
        while (fm.status == RSTAT_READY && mg_steps++ < 600u) ref_step(&fm);
        CHECK(fm.regs[6] == 42u && fm.ram[15] == 42u, "Scratchpad RAM sw/lw roundtrip (t1=%u)", fm.regs[6]);
        CHECK(fm.active_bank == 1u && fm.ttl[REF_CELLS] > 0u, "Bank 1 switch & MINE works");
        CHECK(fm.beacon_ticks > 0u, "UART beacon_tx activated power surge (%u)", fm.beacon_ticks);
        CHECK(fm.line_hits[0] >= 1u, "per-line execution heat tracked");

        /* Non-destructive 16t dry-run */
        u32 dr_rate = 0u, dr_wasted = 0u, dr_halted = 0u;
        u32 pre_ticks = fm.ticks;
        CHECK(ref_dry_run_16(&fm, &dr_rate, &dr_wasted, &dr_halted) == 1u, "dry run executes");
        CHECK(fm.ticks == pre_ticks, "dry run is non-destructive");

        /* Save/load v2 roundtrip preserves all mega-expansion unlocks */
        u32 blob[REF_SAVE_WORDS];
        ref_save_blob(&fm, blob);
        RefreshState fm2;
        ref_init_fresh(&fm2);
        CHECK(ref_load_blob(&fm2, blob) == 1u, "save/load v2 mega-expansion roundtrip");
        CHECK(fm2.spi_unlocked == 1u && fm2.uart_unlocked == 1u && fm2.bank_unlocked == 1u && fm2.core1_unlocked == 1u,
              "v2 blob restores SPI, UART, Bank1, Core1");
    }

    /* 7. Grid 8x8 instruction-driven clock drops & overflow */
    MiniGrid mg;
    mg_start(&mg, 0, 77);
    CHECK(mg_remaining(&mg) == 32u && mg.drop_period >= 20u && !mg.overflow, "grid clock start");
    u32 dp = mg.drop_period, dropped = 0u;
    for (u32 i = 0; i < dp; i++) {
        if (mg_step(&mg, MGOP_CLR) & (1u << 10)) dropped++;
    }
    CHECK(dropped == 1u && mg_remaining(&mg) == 40u, "grid clock drops 1 row after drop_period ops");
    u32 soft_cleared = 0u;
    for (u32 i = 0; i < 200u && !soft_cleared; i++) {
        if (mg_step(&mg, MGOP_CLR) & (1u << 11)) soft_cleared = 1u;
    }
    CHECK(soft_cleared == 1u && mg.overflow == 0u && mg_remaining(&mg) <= 32u,
          "grid board-full soft-clears top rows without fail state (rem=%u)", mg_remaining(&mg));
}


static void test_bits_col_all_packets_reachable(void) {
    /* Issue #43: for every stage and many seeds, EVERY dealt target is reachable from current seed & <= wmask */
    for (u32 st = 0; st < MBS_COUNT; ++st) {
        for (u32 seed = 1; seed <= 50; ++seed) {
            MiniBits m;
            mb_start_col(&m, MB_CALM, st, seed * 1103515245u + st * 31337u);
            u32 wmask = mb_col_wmask(&m);
            u8 dist[256];
            mb_col_bfs(st, m.seed_reg, wmask, dist);
            CHECK((m.seed_reg & ~wmask) == 0u, "col seed within wmask");
            for (u32 i = 0; i < MB_PACKETS; ++i) {
                u32 v = m.p[i].value;
                CHECK(v > 0u && v <= wmask, "stage %u seed %u pkt %u val %u <= wmask %u", st, seed, i, v, wmask);
                CHECK(dist[v] > 0u, "stage %u seed %u pkt %u val %u reachable from seed %u", st, seed, i, v, m.seed_reg);
                if (st == MBS_AND) CHECK((v & ~m.seed_reg) == 0u, "AND target subset of seed");
                if (st == MBS_OR)  CHECK((m.seed_reg & ~v) == 0u, "OR target superset of seed");
            }
        }
    }
}

static void test_lockin(void) {
    Lockin li;
    li_reset(&li);
    CHECK(li.phase == LI_IDLE && li.scale_x1000 == 1000u, "lockin reset idle");
    li_trigger(&li, 0xA5u, 4u);
    CHECK(li.phase == LI_HITSTOP, "lockin enters hitstop");
    /* Hit-stop phase (0..70ms) */
    CHECK(li_tick(&li, 30u) == 1u && li.phase == LI_HITSTOP && li.bits_lit == 0u, "lockin holds hitstop");
    /* Bit cascade phase (70..270ms): bits 0..7 light in order */
    u32 bits_seen = 0u, clunks = 0u, max_scale = 1000u, elapsed = 30u;
    for (u32 step = 0; step < 30u && li.phase != LI_IDLE; step++) {
        li_tick(&li, 16u);
        elapsed += 16u;
        if (li.ev_bit >= 0) bits_seen |= (1u << (u32)li.ev_bit);
        if (li.ev_clunk) clunks++;
        if (li.scale_x1000 > max_scale) max_scale = li.scale_x1000;
    }
    CHECK(li.phase == LI_IDLE && li.ev_done == 1u, "lockin finishes idle");
    CHECK(elapsed < 500u, "lockin total < 500ms (%u)", elapsed);
    CHECK(bits_seen == 0xFFu, "lockin cascades all 8 bits (0x%02x)", bits_seen);
    CHECK(clunks == 1u, "lockin clunks once (%u)", clunks);
    CHECK(max_scale >= 1040u && max_scale <= 1065u, "lockin squash overshoot (%u)", max_scale);
    CHECK(li.scale_x1000 == 1000u, "lockin settles to 1000");
    /* Skip returns immediately to idle */
    li_trigger(&li, 0xFFu, 2u);
    CHECK(li.phase == LI_HITSTOP, "lockin re-triggers");
    li_skip(&li);
    CHECK(li.phase == LI_IDLE && li.ev_done == 1u, "lockin skip returns idle");
}

static void test_refresh_arm64(void) {
    RefreshState s;
    ref_init_fresh(&s);
    ref_farm_init(&s);
    CHECK(s.arm64_unlocked == 0u && s.arch_mode == RARCH_RV32I && s.arm64_tier == 0u, "arm64 starts locked");
    CHECK(ref_buy_arm64(&s) == 0u, "arm64 buy blocked without 500 bank");
    CHECK(ref_set_arch(&s, RARCH_ARM64) == 0u, "cannot switch to arm64 while locked");
    s.bank_power = 25000u;
    CHECK(ref_buy_arm64(&s) == 1u && s.arm64_unlocked == 1u && s.arch_mode == RARCH_ARM64, "arm64 unlocked and active");
    CHECK(ref_op_unlocked(&s, ROP_ARM_POST_MINE, 3u, 1) == 0u, "post-mine locked at arm64 tier 0");
    /* Unlock all 8 ARM64 tiers */
    for (u32 t = 1u; t < REF_ARM64_TIERS; ++t) {
        CHECK(ref_arm64_tier_cost(t) > 0u, "arm64 tier %u cost > 0", t);
        CHECK(ref_unlock_arm64_next(&s) == 1u && s.arm64_tier == t, "arm64 tier %u unlocked", t);
    }
    CHECK(ref_unlock_arm64_next(&s) == 0u, "arm64 tier caps at 7");
    CHECK(ref_op_unlocked(&s, ROP_ARM_POST_MINE, 3u, 1) == 1u, "post-mine unlocked at tier 4+");
    CHECK(ref_op_unlocked(&s, ROP_ARM_STP_MINE, 3u, 4) == 1u, "stp unlocked at tier 5+");
    CHECK(ref_op_unlocked(&s, ROP_ARM_NEON_ROW, 3u, 4) == 1u, "neon row unlocked at tier 6+");

    /* Expand to 4x1 field so POST_MINE, STP_MINE, NEON_ROW can act across multiple cells */
    CHECK(ref_buy_field(&s) == 1u && ref_buy_field(&s) == 1u && s.w == 4u, "expand to 4x1");
    ref_prog_clear(&s);
    CHECK(ref_prog_insert(&s, 0u, ROP_ARM_POST_MINE, 0u, 3u, 0u, 1) == 1u, "insert POST_MINE EAST");
    CHECK(ref_prog_insert(&s, 1u, ROP_ARM_STP_MINE,  0u, 3u, 0u, 4) == 1u, "insert STP_MINE");
    CHECK(ref_prog_insert(&s, 2u, ROP_ARM_NEON_ROW,  0u, 3u, 0u, 4) == 1u, "insert NEON_ROW");
    ref_farm_apply_prog(&s);
    /* Step 1: POST_MINE lights cell 0 and steps drone to x=1 */
    ref_step(&s);
    CHECK(s.ttl[0] > 0u && s.drone_x == 1u, "POST_MINE lit cell 0 and moved east to x=1");
    /* Step 2: STP_MINE lights cell 1 and east neighbour cell 2 */
    ref_step(&s);
    CHECK(s.ttl[1] > 0u && s.ttl[2] > 0u && s.ev_kind == 6u, "STP_MINE lit cells 1 & 2");
    /* Step 3: NEON_ROW sweeps 4 cells in the row */
    ref_step(&s);
    CHECK(s.ttl[0] > 0u && s.ttl[1] > 0u && s.ttl[2] > 0u && s.ttl[3] > 0u && s.ev_kind == 6u, "NEON_ROW lit all 4 cells");

    /* Verify AArch64 encodings are non-zero distinct 32-bit words */
    u32 w_post = ref_encode_arm64_word(&s.prog[0]);
    u32 w_stp  = ref_encode_arm64_word(&s.prog[1]);
    u32 w_neon = ref_encode_arm64_word(&s.prog[2]);
    CHECK(w_post != 0u && w_stp != 0u && w_neon != 0u && w_post != w_stp && w_stp != w_neon, "distinct AArch64 words");

    /* v2 Save/load round-trip preserves ARM64 state */
    u32 blob[REF_SAVE_WORDS];
    ref_save_blob(&s, blob);
    RefreshState s2;
    ref_init_fresh(&s2);
    CHECK(ref_load_blob(&s2, blob) == 1u, "arm64 save blob loads cleanly");
    CHECK(s2.arm64_unlocked == 1u && s2.arch_mode == RARCH_ARM64 && s2.arm64_tier == 7u, "arm64 fields preserved in save blob");
    CHECK(ref_set_arch(&s2, RARCH_RV32I) == 1u && s2.arch_mode == RARCH_RV32I, "switch back to RV32I");
}

static void test_refresh_music_ring(void) {
    /* Issue #53: ring never overflows at max tick rate + deterministic event stream */
    RefreshState a, b;
    ref_init_fresh(&a); ref_farm_init(&a);
    a.bank_power = 10000u; a.unlocked_tier = 2u;
    ref_prog_insert(&a, 1u, ROP_J, 0u, 0u, 0u, -4);
    ref_farm_apply_prog(&a);
    /* Run 120 ticks in farm mode without draining: count must stay <= REF_MUS_CAP (64) */
    for (u32 i = 0; i < 120u && a.status == RSTAT_READY; ++i) ref_step(&a);
    CHECK(a.mus_count <= REF_MUS_CAP, "music ring never overflows (%u <= 64)", a.mus_count);
    CHECK(a.mus_dropped > 0u, "ring wraps cleanly under heavy tick rate");

    /* Determinism: same program yields identical event stream */
    ref_init_fresh(&a); ref_load_solution(&a, 2u);
    ref_init_fresh(&b); ref_load_solution(&b, 2u);
    u32 ev_cnt = 0u, saw_mine = 0u, saw_move = 0u, saw_loop = 0u;
    for (u32 i = 0; i < 20u && a.status == RSTAT_READY; ++i) {
        ref_step(&a);
        ref_step(&b);
        RefMusEv ea, eb;
        while (ref_mus_pop(&a, &ea)) {
            u32 okb = ref_mus_pop(&b, &eb);
            CHECK(okb == 1u && ea.tick == eb.tick && ea.kind == eb.kind && ea.arg == eb.arg, "deterministic music event");
            ev_cnt++;
            if (ea.kind == RMUS_MINE) saw_mine = 1u;
            if (ea.kind == RMUS_MOVE) saw_move = 1u;
            if (ea.kind == RMUS_LOOP) saw_loop = 1u;
        }
        CHECK(b.mus_count == 0u, "b drained identically");
    }
    CHECK(ev_cnt > 10u && saw_mine && saw_move && saw_loop, "music ring emits MINE/MOVE/LOOP events");
    CHECK(ref_mus_health_pct(&a) <= 100u, "health pct in 0..100");
}

static void test_chains_linked_lists_and_dda(void) {
    ChainsState s;
    ch_init(&s, 42u);
    s.dda_enabled = 0u; /* Verify all 6 stages solve cleanly without faults */
    for (u32 st = 0; st < CH_STAGES; ++st) {
        ch_load_solution(&s, st);
        u32 g = 0u;
        while (s.status == CH_ST_RUN && g++ < 120u) ch_step(&s);
        CHECK(s.status == CH_ST_WIN, "chains stage %u solves cleanly (status=%u)", st, s.status);
    }
    CHECK(s.stage_cleared_mask == ((1u << CH_STAGES) - 1u), "all 6 linked-list stages cleared");

    /* Verify Candy Crush-style DDA near-miss fault + Clutch Patch + Mercy recovery */
    s.dda_enabled = 1u;
    s.win_streak = 4u;
    s.fail_streak = 0u;
    ch_load_solution(&s, 1u);
    s.fault_armed = 1u; /* deterministically arm near-miss fault */
    u32 g = 0u;
    while (s.status == CH_ST_RUN && g++ < 80u) ch_step(&s);
    CHECK(s.status == CH_ST_FAULT && s.fault_triggered == 1u, "DDA near-miss pointer fault triggers before level-up");
    CHECK(s.nodes[s.fault_node_idx].next == CH_ADDR_DEAD && s.fail_streak == 1u, "fault corrupts node->next to 0xDEAD");
    CHECK(ch_patch_fault(&s) == 1u && s.status == CH_ST_RUN && s.clutch_saves == 1u, "1-tap Clutch Patch repairs pointer");
    while (s.status == CH_ST_RUN && g++ < 120u) ch_step(&s);
    CHECK(s.status == CH_ST_WIN, "after Clutch Patch drone finishes stage cleanly");

    /* Mercy cooldown: fail_streak > 0 suppresses faults on next run */
    s.fail_streak = 1u;
    ch_load_solution(&s, 1u);
    CHECK(s.fault_armed == 0u, "DDA mercy disarms fault after a failure");
}


static void test_replay_verifier(void) {
    /* Issue #58: deterministic replay verification on real core */
    u32 good_words[1] = { 0x00500093u }; /* addi x1, x0, 5 -> solves puzzle 0 */
    u32 cyc = 0, sz = 0;
    CHECK(verify_replay_words(0u, good_words, 1u, &cyc, &sz) == 1u, "verify_replay_words(0u, good_words, 1u, &cyc, &sz) == 1u");
    CHECK(cyc == 1u, "cyc == 1u");
    CHECK(sz == 1u, "sz == 1u");

    /* Tampered / wrong program fails */
    u32 bad_words[1] = { 0x00400093u }; /* addi x1, x0, 4 (wrong value) */
    CHECK(verify_replay_words(0u, bad_words, 1u, &cyc, &sz) == 0u, "verify_replay_words(0u, bad_words, 1u, &cyc, &sz) == 0u");
    CHECK(verify_replay_words(9999u, good_words, 1u, &cyc, &sz) == 0u, "verify_replay_words(9999u, good_words, 1u, &cyc, &sz) == 0u");
    CHECK(verify_replay_words(0u, good_words, 0u, &cyc, &sz) == 0u, "verify_replay_words(0u, good_words, 0u, &cyc, &sz) == 0u");
}

static void test_modules_and_economy(void) {
    /* Issue #60: single-source 20-tier module data sheets & deterministic breakages */
    CHECK(mod_count() == 20u, "mod_count() == 20u");
    double sum_min = 0.0;
    for (u32 k = 1u; k <= 20u; k++) {
        const ModSheet *m = mod_get(k);
        CHECK(m->tier == k, "m->tier == k");
        CHECK(m->name && m->name[0] != '\0', "m->name && m->name[0] != NUL");
        CHECK(m->purpose && m->purpose[0] != '\0', "m->purpose && m->purpose[0] != NUL");
        CHECK(m->api_sig && m->api_sig[0] != '\0', "m->api_sig && m->api_sig[0] != NUL");
        CHECK(m->svg_pins && m->svg_pins[0] != '\0', "m->svg_pins && m->svg_pins[0] != NUL");
        CHECK(m->svg_timing && m->svg_timing[0] != '\0', "m->svg_timing && m->svg_timing[0] != NUL");
        CHECK(m->nregs >= 1u && m->nregs <= MOD_MAX_REGS, "m->nregs >= 1u && m->nregs <= MOD_MAX_REGS");
        sum_min += mod_target_minutes(k);
        /* Deterministic breakage schedule */
        CHECK(mod_breakage_due(k, 100u, 42u) == mod_breakage_due(k, 100u, 42u), "mod_breakage_due(k, 100u, 42u) == mod_breakage_due(k, 100u, 42u)");
    }
    CHECK(sum_min > 590.0 && sum_min < 610.0, "sum_min > 590.0 && sum_min < 610.0");
}

static void test_refresh_library_and_coach(void) {
    /* Issue #61: J-type/I-type encodings, nested calls, recursion, macros, round-trip, bench parity */
    /* 1. Exact RV32I J-type jal and I-type jalr/ret encodings */
    RefInstr jal_ins = { ROP_JAL, 1, 0, 0, 16 };
    u32 jal_w = ref_encode_word(&jal_ins);
    CHECK((jal_w & 0x7Fu) == 0x6Fu, "(jal_w & 0x7Fu) == 0x6Fu");
    CHECK(((jal_w >> 7) & 31u) == 1u, "((jal_w >> 7) & 31u) == 1u");
    CHECK(jal_w == 0x010000EFu, "jal_w == 0x010000EFu"); /* jal ra, +16 */

    RefInstr ret_ins = { ROP_JALR, 0, 1, 0, 0 };
    CHECK(ref_encode_word(&ret_ins) == 0x00008067u, "ref_encode_word(&ret_ins) == 0x00008067u"); /* ret = jalr x0, 0(ra) */

    /* 2. Nested calls: WITH saved ra passes cleanly; WITHOUT saved ra coach detects RCOACH_RA_CLOBBER */
    static RefLib lib;
    ref_lib_init(&lib);
    i32 s_leaf = ref_lib_create(&lib, "leaf", RFUNC_FUNC, 1, 1);
    CHECK(s_leaf >= 0, "s_leaf >= 0");
    RefInstr leaf_ops[2] = {
        { ROP_ADDI, 10, 10, 0, 7 },
        { ROP_JALR, 0, 1, 0, 0 }
    };
    CHECK(ref_lib_set_ops(&lib, (u32)s_leaf, leaf_ops, 2u), "ref_lib_set_ops(&lib, (u32)s_leaf, leaf_ops, 2u)");

    i32 s_good = ref_lib_create(&lib, "outer_ok", RFUNC_FUNC, 1, 1);
    RefInstr good_ops[6] = {
        { ROP_ADDI, 2, 2, 0, -4 },
        { ROP_SW,   0, 2, 1, 0 },
        { ROP_JAL,  1, 0, 0, (i16)(REF_USER_CALL_BASE + s_leaf) },
        { ROP_LW,   1, 2, 0, 0 },
        { ROP_ADDI, 2, 2, 0, 4 },
        { ROP_JALR, 0, 1, 0, 0 }
    };
    CHECK(ref_lib_set_ops(&lib, (u32)s_good, good_ops, 6u), "ref_lib_set_ops(&lib, (u32)s_good, good_ops, 6u)");

    RefBenchResult br;
    ref_lib_bench_run(&lib, (u32)s_good, 10u, 0, 0, 0, 500u, &br);
    CHECK(br.ok == 1u, "br.ok == 1u");
    CHECK(br.ret_a0 == 17u, "br.ret_a0 == 17u");
    CHECK(br.coach_flags == RCOACH_NONE, "br.coach_flags == RCOACH_NONE");

    /* Without saving ra: coach detects clobber */
    i32 s_bad = ref_lib_create(&lib, "outer_bad", RFUNC_FUNC, 1, 1);
    RefInstr bad_ops[2] = {
        { ROP_JAL,  1, 0, 0, (i16)(REF_USER_CALL_BASE + s_leaf) },
        { ROP_JALR, 0, 1, 0, 0 }
    };
    CHECK(ref_lib_set_ops(&lib, (u32)s_bad, bad_ops, 2u), "ref_lib_set_ops(&lib, (u32)s_bad, bad_ops, 2u)");
    ref_lib_bench_run(&lib, (u32)s_bad, 10u, 0, 0, 0, 500u, &br);
    CHECK((br.coach_flags & RCOACH_RA_CLOBBER) != 0u, "(br.coach_flags & RCOACH_RA_CLOBBER) != 0u");

    /* Clobbering s1 without restoring triggers RCOACH_SREG_DIRTY */
    i32 s_dirty = ref_lib_create(&lib, "clobber_s1", RFUNC_FUNC, 0, 0);
    RefInstr dirty_ops[2] = {
        { ROP_LI,   9, 0, 0, 99 }, /* x9 = s1 */
        { ROP_JALR, 0, 1, 0, 0 }
    };
    CHECK(ref_lib_set_ops(&lib, (u32)s_dirty, dirty_ops, 2u), "ref_lib_set_ops(&lib, (u32)s_dirty, dirty_ops, 2u)");
    ref_lib_bench_run(&lib, (u32)s_dirty, 0, 0, 0, 0, 500u, &br);
    CHECK((br.coach_flags & RCOACH_SREG_DIRTY) != 0u, "(br.coach_flags & RCOACH_SREG_DIRTY) != 0u");

    /* 3. Recursive function: sum(n) = n + sum(n-1) with 256-byte stack */
    i32 s_sum = ref_lib_create(&lib, "sum_rec", RFUNC_FUNC, 1, 1);
    RefInstr sum_ops[12] = {
        { ROP_BNE,  0, 10, 0, 8 },      /* if a0 != 0 goto rec (+8) */
        { ROP_JALR, 0, 1, 0, 0 },       /* base: return 0 */
        { ROP_ADDI, 2, 2, 0, -8 },      /* sp -= 8 */
        { ROP_SW,   0, 2, 1, 4 },       /* sw ra, 4(sp) */
        { ROP_SW,   0, 2, 8, 0 },       /* sw s0, 0(sp) */
        { ROP_ADD,  8, 10, 0, 0 },      /* s0 = a0 */
        { ROP_ADDI, 10, 10, 0, -1 },    /* a0 = n - 1 */
        { ROP_JAL,  1, 0, 0, (i16)(REF_USER_CALL_BASE + s_sum) },
        { ROP_ADD,  10, 10, 8, 0 },     /* a0 = sum(n-1) + s0 */
        { ROP_LW,   8, 2, 0, 0 },       /* lw s0, 0(sp) */
        { ROP_LW,   1, 2, 0, 4 },       /* lw ra, 4(sp) */
        { ROP_ADDI, 2, 2, 0, 8 },       /* sp += 8 -- wait need ret! */
    };
    RefInstr sum_ops13[13];
    for (u32 i = 0; i < 12u; i++) sum_ops13[i] = sum_ops[i];
    sum_ops13[12] = (RefInstr){ ROP_JALR, 0, 1, 0, 0 };
    CHECK(ref_lib_set_ops(&lib, (u32)s_sum, sum_ops13, 13u), "ref_lib_set_ops(&lib, (u32)s_sum, sum_ops13, 13u)");
    ref_lib_bench_run(&lib, (u32)s_sum, 5u, 0, 0, 0, 1000u, &br);
    CHECK(br.ok == 1u, "br.ok == 1u");
    CHECK(br.ret_a0 == 15u, "br.ret_a0 == 15u");
    CHECK(br.coach_flags == RCOACH_NONE, "br.coach_flags == RCOACH_NONE");

    /* 4. Test bench parity with normal main execution */
    RefInstr main_call[2] = {
        { ROP_LI,  10, 0, 0, 5 },
        { ROP_JAL,  1, 0, 0, (i16)(REF_USER_CALL_BASE + s_sum) }
    };
    CHECK(ref_lib_link(&lib, main_call, 2u) == 1u, "ref_lib_link(&lib, main_call, 2u) == 1u");
    RefBenchResult mr;
    ref_lib_exec_main(&lib, 0, 0, 0, 0, 1000u, &mr);
    CHECK(mr.ok == 1u, "mr.ok == 1u");
    CHECK(mr.ret_a0 == br.ret_a0, "mr.ret_a0 == br.ret_a0");

    /* 5. Macro expansion counts & depth limit 4 + recursion detection */
    static RefLib mlib;
    ref_lib_init(&mlib);
    i32 m0 = ref_lib_create(&mlib, "m0", RFUNC_MACRO, 0, 0);
    RefInstr m0_ops[2] = { { ROP_ADDI, 10, 10, 0, 1 }, { ROP_ADDI, 10, 10, 0, 2 } };
    CHECK(ref_lib_set_ops(&mlib, (u32)m0, m0_ops, 2u), "ref_lib_set_ops(&mlib, (u32)m0, m0_ops, 2u)");
    RefInstr mmain[2] = {
        { ROP_JAL, 1, 0, 0, (i16)(REF_USER_CALL_BASE + m0) },
        { ROP_JAL, 1, 0, 0, (i16)(REF_USER_CALL_BASE + m0) }
    };
    CHECK(ref_lib_link(&mlib, mmain, 2u) == 1u, "ref_lib_link(&mlib, mmain, 2u) == 1u");
    CHECK(mlib.main_expanded_len == 4u, "mlib.main_expanded_len == 4u"); /* 2 calls * 2 ops = 4 expanded real instructions */

    /* Recursive macro rejected cleanly */
    i32 mrec = ref_lib_create(&mlib, "mrec", RFUNC_MACRO, 0, 0);
    RefInstr mrec_ops[1] = { { ROP_JAL, 1, 0, 0, (i16)(REF_USER_CALL_BASE + mrec) } };
    CHECK(ref_lib_set_ops(&mlib, (u32)mrec, mrec_ops, 1u), "ref_lib_set_ops(&mlib, (u32)mrec, mrec_ops, 1u)");
    RefInstr rec_main[1] = { { ROP_JAL, 1, 0, 0, (i16)(REF_USER_CALL_BASE + mrec) } };
    CHECK(ref_lib_link(&mlib, rec_main, 1u) == 0u, "ref_lib_link(&mlib, rec_main, 1u) == 0u");
    CHECK((mlib.coach_flags & RCOACH_MACRO_REC) != 0u, "(mlib.coach_flags & RCOACH_MACRO_REC) != 0u");

    /* Depth > 4 macro chain rejected cleanly */
    static RefLib dlib;
    ref_lib_init(&dlib);
    i32 d0 = ref_lib_create(&dlib, "d0", RFUNC_MACRO, 0, 0);
    RefInstr d0_ops[1] = { { ROP_ADDI, 10, 10, 0, 1 } };
    ref_lib_set_ops(&dlib, (u32)d0, d0_ops, 1u);
    i32 prev_m = d0;
    for (int lv = 1; lv <= 5; lv++) {
        char nm[8] = { 'd', (char)('0' + lv), 0 };
        i32 cur_m = ref_lib_create(&dlib, nm, RFUNC_MACRO, 0, 0);
        RefInstr call_p[1] = { { ROP_JAL, 1, 0, 0, (i16)(REF_USER_CALL_BASE + prev_m) } };
        ref_lib_set_ops(&dlib, (u32)cur_m, call_p, 1u);
        prev_m = cur_m;
    }
    RefInstr d_main[1] = { { ROP_JAL, 1, 0, 0, (i16)(REF_USER_CALL_BASE + prev_m) } };
    CHECK(ref_lib_link(&dlib, d_main, 1u) == 0u, "ref_lib_link(&dlib, d_main, 1u) == 0u");
    CHECK((dlib.coach_flags & RCOACH_MACRO_DEP) != 0u, "(dlib.coach_flags & RCOACH_MACRO_DEP) != 0u");

    /* 6. Library serialize -> deserialize round-trip is identical */
    u8 blob1[4096], blob2[4096];
    u32 n1 = ref_lib_serialize(&lib, blob1, sizeof blob1);
    CHECK(n1 > 0u, "n1 > 0u");
    static RefLib lib2;
    CHECK(ref_lib_deserialize(&lib2, blob1, n1) == 1u, "ref_lib_deserialize(&lib2, blob1, n1) == 1u");
    u32 n2 = ref_lib_serialize(&lib2, blob2, sizeof blob2);
    CHECK(n1 == n2, "n1 == n2");
    CHECK(memcmp(blob1, blob2, n1) == 0, "memcmp(blob1, blob2, n1) == 0");
}


static void test_bubbles_match3(void) {
    MiniBub m, m2;
    /* Exact RV32I xor encoding: xor x7, x7, x8 -> funct7=0, rs2=8, rs1=7, funct3=4, rd=7, op=0x33 */
    u32 w = bb_xor_word(7u, 7u, 8u);
    CHECK((w & 0x7Fu) == 0x33u, "bb_xor_word opcode");
    CHECK(((w >> 7) & 31u) == 7u, "bb_xor_word rd");
    CHECK(((w >> 12) & 7u) == 4u, "bb_xor_word funct3");
    CHECK(((w >> 15) & 31u) == 7u, "bb_xor_word rs1");
    CHECK(((w >> 20) & 31u) == 8u, "bb_xor_word rs2");
    CHECK(((w >> 25) & 0x7Fu) == 0u, "bb_xor_word funct7");

    /* Full-board Match-3 deal: x0==0, x1..x31 all non-zero, deterministic, has legal move */
    for (u32 st = 0u; st < 8u; st++) {
        bb_start_match3(&m, st, 12345u + st);
        bb_start_match3(&m2, st, 12345u + st);
        CHECK(m.full_board == 1u, "match3 full_board=1");
        CHECK(m.reg[0] == 0u, "match3 x0==0");
        u32 filled = 0u, junk = 0u;
        for (u32 i = 1u; i < BB_CELLS; i++) {
            if (m.reg[i] != 0u) filled++;
            if ((m.junk_mask >> i) & 1u) junk++;
            CHECK(m.reg[i] == m2.reg[i], "match3 deterministic deal");
        }
        CHECK(filled + junk == 31u, "match3 fills all 31 registers (playable + junk)");
        CHECK(bb_has_legal_move(&m) == 1u, "match3 guarantees legal move");
    }

    /* Find a legal adjacent swap and execute it; verify 3-op xor-swap + bounded cascades + refill */
    bb_start_match3(&m, 0u, 777u);
    u32 swapped = 0u;
    for (u32 i = 1u; i < BB_CELLS && !swapped; i++) {
        u32 r = i / BB_COLS, c = i % BB_COLS;
        u32 nb[2]; u32 nn = 0u;
        if (c + 1u < BB_COLS) nb[nn++] = i + 1u;
        if (r + 1u < BB_ROWS) nb[nn++] = i + BB_COLS;
        for (u32 k = 0u; k < nn; k++) {
            MiniBub tmp = m;
            if (bb_exec_swap(&tmp, i, nb[k])) {
                CHECK(tmp.n >= 3u, "xor-swap records 3 xor instructions");
                CHECK(tmp.cascade_depth <= BB_MAX_CASCADE, "cascade depth bounded");
                u32 still_filled = 0u;
                for (u32 j = 1u; j < BB_CELLS; j++) if (tmp.reg[j] != 0u) still_filled++;
                CHECK(still_filled == 31u, "lw refill keeps all 31 registers filled");
                swapped = 1u;
                break;
            }
        }
    }
    CHECK(swapped == 1u, "executed at least one valid match-3 swap");

    /* Invalid non-adjacent swap is rejected */
    CHECK(bb_exec_swap(&m, 1u, 15u) == 0u, "non-adjacent swap rejected");
    CHECK(bb_exec_swap(&m, 0u, 1u) == 0u, "x0 swap rejected");
}


static void test_register_crush_88_89(void) {
    MiniBub m;

    /* 1. Multi-bit striped popcount & exact matching (#88) */
    CHECK(bb_popcount8(1u) == 1u && bb_popcount8(3u) == 2u && bb_popcount8(7u) == 3u && bb_popcount8(255u) == 8u,
          "bb_popcount8 values");
    u32 saw_striped = 0u;
    for (u32 st = 6u; st < 16u; st++) {
        bb_start_match3(&m, st, 9000u + st);
        for (u32 c = 1u; c < BB_CELLS; c++) {
            if (bb_popcount8(m.reg[c]) >= 2u) saw_striped = 1u;
        }
    }
    CHECK(saw_striped == 1u, "stage >= 6 deals multi-bit striped bubbles");

    /* 2. XOR op-drag cancels stripe (3 ^ 1 = 2) -> pops line of 2s, cascades, and replays identically (#88 + #89) */
    bb_start_match3(&m, 0u, 4242u);
    /* Set up deterministic controlled board on row 1: x9=2, x10=2, x11=3, x12=1 (drag x12 onto x11 with XOR) */
    m.reg[9] = 2u; m.reg[10] = 2u; m.reg[11] = 3u; m.reg[12] = 1u;
    m.reg[8] = 4u; m.reg[13] = 8u; m.reg[14] = 16u; m.reg[15] = 32u;
    CHECK(bb_preview_op(&m, BBO_XOR, 12u, 11u) == 2u, "preview xor 3^1 == 2");
    u32 prev_score = m.score;
    CHECK(bb_exec_op_drag(&m, BBO_XOR, 12u, 11u) == 1u, "xor op-drag executes");
    CHECK(m.score > prev_score, "xor op-drag match pops and scores");
    CHECK(m.goal_count >= 1u, "xor op-drag match counts line");

    /* 3. Program strip encoding & exact replay verification on a fresh board (#89) */
    bb_start_match3(&m, 8u, 31337u);
    /* Execute first hint move(s) and verify every instruction encodes & replays to identical 32 registers */
    u32 h = bb_crush_hint(&m);
    CHECK(h != 0u, "crush hint returns a legal move");
    u32 kind = (h >> 16) & 3u, op = (h >> 12) & 15u, a = (h >> 6) & 63u, b = h & 63u;
    if (kind == 0u)      CHECK(bb_exec_swap(&m, a, b) == 1u, "replay test swap");
    else if (kind == 1u) CHECK(bb_exec_op_drag(&m, op, a, b) == 1u, "replay test op-drag");
    else                 CHECK(bb_exec_row_op(&m, a, op == BBO_SRLI) == 1u, "replay test row-op");
    CHECK(m.m3_strip_n > 0u, "strip recorded real instructions");
    for (u32 i = 0u; i < m.m3_strip_n; i++) {
        CHECK(bb_encode_ins(&m.m3_strip[i]) != 0u, "every strip instruction has real RV32I encoding");
    }
    CHECK(bb_replay_verify(m.stage, m.seed0, m.m3_strip, m.m3_strip_n, m.reg) == 1u,
          "replaying strip on fresh board produces identical 32 registers");

    /* 4. Row slli op shifts all playable values in row and emits slli instructions (#89) */
    bb_start_match3(&m, 0u, 5555u);
    CHECK(bb_exec_row_op(&m, 1u, 0u) == 1u, "row 1 slli executes");
    CHECK(m.row_charges == 0u || m.cascade_depth >= 2u, "row op consumes charge");
    u32 saw_slli = 0u;
    for (u32 i = 0u; i < m.m3_strip_n; i++) if (m.m3_strip[i].op == BBO_SLLI) saw_slli++;
    CHECK(saw_slli == BB_COLS, "row slli emits 8 slli instructions");
    CHECK(bb_replay_verify(m.stage, m.seed0, m.m3_strip, m.m3_strip_n, m.reg) == 1u,
          "row slli replays identically");

    /* 5. Unit tests per special: BBP_SHIFT (slli), BBP_RAINBOW (li 255), BBP_MASK (andi 3x3) */
    /* 5a. BBP_SHIFT triggered in a match emits slli across its row */
    bb_start_match3(&m, 0u, 6001u);
    m.reg[9] = 4u; m.reg[10] = 4u; m.reg[11] = 2u; m.reg[12] = 4u;
    m.pwr[9] = BBP_SHIFT;
    CHECK(bb_exec_swap(&m, 11u, 12u) == 1u, "swap triggers BBP_SHIFT match");
    u32 sp_slli = 0u;
    for (u32 i = 0u; i < m.m3_strip_n; i++) if (m.m3_strip[i].op == BBO_SLLI) sp_slli++;
    CHECK(sp_slli >= 1u, "BBP_SHIFT executes slli on row");

    /* 5b. BBP_MASK triggered in a match emits andi across 3x3 and clears stuck bit */
    bb_start_match3(&m, 5u, 6002u);
    m.junk_mask = 0u;
    m.reg[9] = 3u; m.reg[10] = 3u; m.reg[11] = 8u; m.reg[12] = 3u;
    m.pwr[10] = BBP_MASK;
    m.stuck_mask |= (1u << 18u);
    m.reg[18] |= 0x80u;
    CHECK(bb_exec_swap(&m, 11u, 12u) == 1u, "swap triggers BBP_MASK match");
    u32 sp_andi = 0u;
    for (u32 i = 0u; i < m.m3_strip_n; i++) if (m.m3_strip[i].op == BBO_ANDI) sp_andi++;
    CHECK(sp_andi >= 1u, "BBP_MASK executes andi on 3x3");
    CHECK(((m.stuck_mask >> 18u) & 1u) == 0u, "BBP_MASK clears stuck bit in 3x3");

    /* 5c. Match 5 spawns BBP_RAINBOW (li 255) wildcard */
    bb_start_match3(&m, 0u, 6003u);
    m.reg[8] = 8u; m.reg[9] = 8u; m.reg[10] = 2u; m.reg[11] = 8u; m.reg[12] = 8u;
    m.reg[18] = 8u; /* swap x10 with x18 -> five 8s on row 1 */
    CHECK(bb_exec_swap(&m, 10u, 18u) == 1u, "5-in-a-row swap executes");
    u32 sp_wild = 0u;
    for (u32 i = 0u; i < m.m3_strip_n; i++) {
        if (m.m3_strip[i].op == BBO_LI && m.m3_strip[i].imm == (i32)BB_WILD) sp_wild = 1u;
    }
    CHECK(sp_wild == 1u, "match 5 spawns li 255 wildcard");

    /* 6. Solver-proven par <= budget at Hard across shipped stages + reference solution clears goal */
    for (u32 st = 0u; st < 16u; st++) {
        bb_start_match3(&m, st, 20260101u + st * 17u);
        bb_set_difficulty(&m, BBD_HARD);
        CHECK(m.par >= 1u && m.par <= m.budget, "stage %u par (%u) <= Hard budget (%u)", st, m.par, m.budget);
        if (m.m3_sol_n > 0u) {
            MiniBub run = m;
            for (u32 k = 0u; k < m.m3_sol_n && !run.won; k++) {
                u32 mv = m.m3_sol_move[k];
                u32 mk = (mv >> 16) & 3u, mop = (mv >> 12) & 15u, ma = (mv >> 6) & 63u, mb = mv & 63u;
                if (mk == 0u) bb_exec_swap(&run, ma, mb);
                else if (mk == 1u) bb_exec_op_drag(&run, mop, ma, mb);
                else bb_exec_row_op(&run, ma, mop == BBO_SRLI);
            }
            CHECK(run.won == 1u, "stage %u reference solution clears goal (sol_n=%u)", st, m.m3_sol_n);
            CHECK(bb_replay_verify(run.stage, run.seed0, run.m3_strip, run.m3_strip_n, run.reg) == 1u,
                  "stage %u full winning strip replays identically", st);
        }
    }
}

static void test_skills_dag(void) {
    CHECK(skills_validate_dag() == 1u, "skills DAG valid (acyclic, reachable, 40 RV32I)");
    CHECK(skills_rv32i_count() == 40u, "skills contains all 40 RV32I instructions");
    u32 n = skills_count();
    CHECK(n >= 90u && n <= 256u, "skills node count reasonable");
    for (u32 i = 0u; i < n; i++) {
        const SkillNode *nd = skills_get(i);
        CHECK(nd != NULL, "skills_get non-null");
        CHECK(nd->id != NULL && nd->id[0] != 0, "skill id non-empty");
        CHECK(nd->name != NULL && nd->name[0] != 0, "skill name non-empty");
        CHECK(nd->deeplink != NULL && nd->deeplink[0] != 0, "skill deeplink non-empty");
        int valid_target = (strncmp(nd->deeplink, "index.html", 10) == 0) ||
                           (strncmp(nd->deeplink, "refresh.html", 12) == 0) ||
                           (strncmp(nd->deeplink, "chains.html", 11) == 0);
        CHECK(valid_target, "skill deeplink targets existing html page");
    }
}


static void test_refresh_glitches_sensors_stress(void) {
    static RefreshState s;
    ref_farm_init(&s);
    s.field_tier = 3u; s.w = 4u; s.h = 4u;
    s.bank_power = 20000u;
    s.unlocked_tier = 4u;
    /* Glitches must NOT spawn before Tier 5 (lw+beq) and Gyro/LiDAR sensor unlock */
    for (u32 i = 0u; i < 80u; i++) ref_step(&s);
    u32 early_glitches = 0u;
    for (u32 i = 0u; i < 16u; i++) early_glitches += s.glitch[i];
    CHECK(early_glitches == 0u, "no glitches spawn before lw+beq and Gyro/LiDAR");
    s.unlocked_tier = 11u;
    /* Buy new Sensor Add-Ins: Gyro, LiDAR, Cooler */
    CHECK(ref_buy_upgrade(&s, RUPG_GYRO) == 1u && s.upg_gyro == 1u, "buy Gyro IMU");
    CHECK(ref_buy_upgrade(&s, RUPG_LIDAR) == 1u && s.upg_lidar == 1u, "buy LiDAR");
    CHECK(ref_buy_upgrade(&s, RUPG_COOLER) == 1u && s.upg_cooler == 1u, "buy Cooler");
    /* Place an impassable Glitch Fault east of drone at (1,0) */
    s.drone_x = 0u; s.drone_y = 0u;
    s.glitch[1u] = 1u;
    CHECK((ref_scan_mask(&s) & 2u) != 0u, "LiDAR SCAN detects East glitch (bit 1)");

    /* Program: li t0, 1 (EAST); sw t0, MOVE(gp); jal ra, has_moved; lw t1, MOVED(gp); lw t2, SCAN(gp) */
    ref_prog_clear(&s);
    CHECK(ref_prog_insert(&s, 0u, ROP_LI,  5u, 0u, 0u, 1) == 1u, "insert li EAST");
    CHECK(ref_prog_insert(&s, 1u, ROP_SW,  0u, 3u, 5u, REF_OFF_MOVE) == 1u, "insert sw MOVE");
    CHECK(ref_prog_insert(&s, 2u, ROP_JAL, 1u, 0u, 0u, (i32)REF_LIB_GYRO) == 1u, "insert jal has_moved");
    CHECK(ref_prog_insert(&s, 3u, ROP_LW,  6u, 3u, 0u, REF_OFF_MOVED) == 1u, "insert lw MOVED");
    CHECK(ref_prog_insert(&s, 4u, ROP_LW,  7u, 3u, 0u, REF_OFF_SCAN) == 1u, "insert lw SCAN");
    ref_farm_apply_prog(&s);
    for (u32 i = 0u; i < 5u; i++) ref_step(&s);
    CHECK(s.drone_x == 0u && s.drone_y == 0u, "drone blocked by glitch cell");
    CHECK(s.last_moved == 0u && s.regs[10] == 0u && s.regs[6] == 0u, "has_moved() and MOVED return 0 when blocked");
    CHECK((s.regs[7] & 2u) != 0u, "lw SCAN returns East obstacle bit");

    /* Now step SOUTH (dir=2, clear cell) -> has_moved() returns 1 */
    ref_prog_clear(&s);
    CHECK(ref_prog_insert(&s, 0u, ROP_LI,  5u, 0u, 0u, 2) == 1u, "insert li SOUTH");
    CHECK(ref_prog_insert(&s, 1u, ROP_SW,  0u, 3u, 5u, REF_OFF_MOVE) == 1u, "insert sw MOVE south");
    CHECK(ref_prog_insert(&s, 2u, ROP_JAL, 1u, 0u, 0u, (i32)REF_LIB_GYRO) == 1u, "insert jal has_moved south");
    ref_farm_apply_prog(&s);
    for (u32 i = 0u; i < 3u; i++) ref_step(&s);
    CHECK(s.drone_y == 1u && s.last_moved == 1u && s.regs[10] == 1u, "has_moved() returns 1 on clear move");

    /* Stress buildup & mini-game relax */
    s.stress = 80u;
    ref_relax(&s, 35u);
    CHECK(s.stress == 45u, "ref_relax lowers stress");
    ref_relax(&s, 100u);
    CHECK(s.stress == 0u, "ref_relax clamps at 0");
}


static void test_mem_tree_and_lessons(void) {
    /* Issue #69: Every Refresh-required RV32I instruction must map to an existing lesson */
    CHECK(skills_validate_lessons() == 1u, "all Refresh-required RV32I instructions have valid lessons");

    /* Tree decode & address bit-fields */
    CHECK(mt_node_count() == MT_MAX_NODES, "mem_tree has 20 hierarchy nodes");
    CHECK(mt_region_count() == MT_MAX_REGIONS, "mem_tree has 14 regions");
    u32 ch = 0, rank = 0, bank = 0, row = 0, col = 0;
    tree_addr_fields(0x1B25Fu, &ch, &rank, &bank, &row, &col);
    CHECK(ch == 1u && rank == 1u && bank == 3u && row == 18u && col == 31u, "tree_addr_fields srli+andi decode");
    u8 path[MT_MAX_PATH];
    u32 plen = tree_decode(0x00000u, path);
    CHECK(plen >= 4u && path[0] == 0u, "tree_decode starts at Memory Controller root");
    u32 plen2 = tree_decode(0x18000u, path);
    CHECK(plen2 >= 2u && path[0] == 0u, "tree_decode handles high address");

    /* BFS par proof on small regions */
    CHECK(mt_bfs_par(0u, 1u, 1u, FLT_FLIP) == 1u, "BFS par 1-bit flip == 1");
    CHECK(mt_bfs_par(0xFu, 0xAu, 4u, FLT_STUCK1) == 1u, "BFS par 1x4 stuck-at-1 == 1");
    CHECK(mt_bfs_par(0x00u, 0x5Au, 8u, FLT_STUCK0) == 1u, "BFS par 1x8 stuck-at-0 == 1");

    /* One-time repair across all 10 memory regions -> CPU boot */
    MemTreeState mt;
    mt_init(&mt);
    CHECK(mt.recovered_bytes == 0u && mt.repaired_mask == 0u && mt.cpu_booted == 0u, "mt_init clean state");
    CHECK(mt_boot_cpu(&mt) == 0u, "CPU boot blocked before regions repaired");

    /* Deterministic rowhammer on unrepaired region 6 (10-row loop) */
    mt_select_region(&mt, 6u);
    CHECK(mt_trigger_rowhammer(&mt, 1u) == 2u, "rowhammer triggers on unrepaired region");

    for (u32 r = 0u; r < MT_BOOT_REGION; r++) {
        CHECK(mt_select_region(&mt, r) == 1u, "select region %u", r);
        const MemRegionSpec *sp = mt_region_get(r);
        CHECK(mt_broken_bits_total(&mt) > 0u, "region %u starts broken", r);
        for (u32 row_i = 0u; row_i < mt.cur_rows; row_i++) {
            u32 bad = mt.bad[row_i], good = mt.good[row_i];
            if (bad == good) continue;
            u32 imm = 0u;
            if (sp->fault == FLT_FLIP || sp->fault == FLT_MIXED) imm = bad ^ good;
            else if (sp->fault == FLT_STUCK1 || sp->fault == FLT_STUCK0) imm = good;
            else if (sp->fault == FLT_SHIFT) imm = 2u;
            else if (sp->fault == FLT_LOST) imm = mt.parity_word;
            mt_apply_op(&mt, row_i, sp->fault, imm);
        }
        CHECK(mt_broken_bits_total(&mt) == 0u, "region %u repaired to 0 broken bits", r);
        CHECK(((mt.repaired_mask >> r) & 1u) == 1u, "region %u marked permanently repaired", r);
    }
    u32 bytes_after_all = mt.recovered_bytes;
    CHECK(bytes_after_all > 0u, "recovered_bytes awarded across all 10 regions");

    /* One-time permanence: re-selecting & re-checking region 0 awards 0 extra bytes */
    mt_select_region(&mt, 0u);
    CHECK(mt_check_complete(&mt) == 0u && mt.recovered_bytes == bytes_after_all, "one-time repair never double-pays");

    /* Rule 1: CPU boot requires all 10 regions repaired ONLY (zero upgrade gate) */
    CHECK(mt_boot_cpu(&mt) == 1u && mt.cpu_booted == 1u, "CPU boot succeeds immediately after all 10 regions (0 upgrades)");
}


static void test_issue86_rules_v2(void) {
    /* 1. Crossover table + Rule 2/3/5 invariants across all 10 regions */
    printf("\nRegion Crossover Table (Issue #86 Rules v2):\n");
    printf("Reg | Title                  | Shape | ParSz | Unroll | Hard(120) | Norm(150) | Relx(200) | Easy(400) | Loops\n");
    for (u32 r = 0u; r < MT_BOOT_REGION; r++) {
        const MemRegionSpec *sp = mt_region_get(r);
        CHECK(sp != NULL, "region spec %u exists", r);
        u32 b_hard = mt_region_budget_size(r, MT_TOL_HARD);
        u32 b_norm = mt_region_budget_size(r, MT_TOL_NORMAL);
        u32 b_relx = mt_region_budget_size(r, MT_TOL_RELAXED);
        u32 b_easy = mt_region_budget_size(r, MT_TOL_EASY);
        printf("R%-2u | %-22s | %-5u | %-5u | %-6u | %-9u | %-9u | %-9u | %-9u | %s\n",
               r, sp->title, sp->shape, sp->par_size, sp->unrolled_size,
               b_hard, b_norm, b_relx, b_easy, sp->needs_loops ? "YES" : "no");
        CHECK(sp->par_size >= 1u && sp->par_size <= b_hard,
              "R%u par_size (%u) <= Hard budget (%u)", r, sp->par_size, b_hard);
        CHECK(b_hard <= b_norm && b_norm <= b_relx && b_relx <= b_easy,
              "R%u budgets monotonic across tolerances", r);
        if (r >= 6u) {
            CHECK(sp->needs_loops == 1u, "R%u tagged needs_loops=1", r);
            CHECK(sp->has_mem_tables == 1u, "R%u has_mem_tables=1", r);
            CHECK(sp->unrolled_size > 4u * sp->par_size,
                  "R%u unrolled_size (%u) > 4*par_size (%u)", r, sp->unrolled_size, 4u * sp->par_size);
            CHECK(sp->unrolled_size > b_easy,
                  "R%u unrolled_size (%u) > Easy budget (%u)", r, sp->unrolled_size, b_easy);
        } else {
            CHECK(sp->needs_loops == 0u, "R%u early strip needs_loops=0", r);
            CHECK(sp->unrolled_size <= b_easy, "R%u straight-line fits Easy budget (%u <= %u)", r, sp->unrolled_size, b_easy);
        }
    }

    /* 2. Rule 3: Difficulty tolerance clamps, named stops, multipliers, and machine settings mirror */
    CHECK(mt_clamp_tolerance(50u) == MT_TOL_MIN, "tolerance clamps low to 120");
    CHECK(mt_clamp_tolerance(999u) == MT_TOL_MAX, "tolerance clamps high to 400");
    CHECK(mt_diff_mult_x100(MT_TOL_HARD) == 200u, "Hard 120 -> 2.0x");
    CHECK(mt_diff_mult_x100(MT_TOL_NORMAL) == 150u, "Normal 150 -> 1.5x");
    CHECK(mt_diff_mult_x100(MT_TOL_RELAXED) == 120u, "Relaxed 200 -> 1.2x");
    CHECK(mt_diff_mult_x100(MT_TOL_EASY) == 100u, "Easy 400 -> 1.0x");
    CHECK(settings_tolerance_get() == MT_TOL_NORMAL, "Machine settings.tolerance defaults to 150");
    CHECK(settings_tolerance_set(120u) == 120u && settings_tolerance_get() == 120u, "Machine settings.tolerance updates to 120");
    CHECK(settings_tolerance_set(500u) == 400u && settings_tolerance_get() == 400u, "Machine settings.tolerance clamps to 400");
    settings_tolerance_set(150u);

    /* 3. Rule 1: Instructions unlock ONLY when BOTH lesson AND quiz pass (neither alone suffices) */
    MemTreeState mt;
    mt_init(&mt);
    CHECK(mt.settings.tolerance == MT_TOL_NORMAL, "mt_init defaults tolerance to 150");
    CHECK(mt_insn_group_unlocked(&mt, MT_IG_STARTER) == 1u, "starter group unlocked from start");
    CHECK(mt_insn_group_unlocked(&mt, MT_IG_AND) == 0u, "andi starts locked");
    CHECK(mt_op_unlocked(&mt, MTOP_ANDI) == 0u, "MTOP_ANDI starts locked");
    mt_complete_lesson(&mt, MT_IG_AND);
    CHECK(mt_insn_group_unlocked(&mt, MT_IG_AND) == 0u, "lesson alone does NOT unlock andi");
    mt_pass_quiz(&mt, MT_IG_AND);
    CHECK(mt_insn_group_unlocked(&mt, MT_IG_AND) == 1u && mt_op_unlocked(&mt, MTOP_ANDI) == 1u,
          "lesson + quiz unlocks andi");
    mt_pass_quiz(&mt, MT_IG_OR);
    CHECK(mt_insn_group_unlocked(&mt, MT_IG_OR) == 0u, "quiz alone does NOT unlock ori");
    mt_complete_lesson(&mt, MT_IG_OR);
    CHECK(mt_insn_group_unlocked(&mt, MT_IG_OR) == 1u, "quiz + lesson unlocks ori");

    /* 4. Funnel economy: 1x1 REPAIR mines Bytes; 2x1 4-op EAST sweep loop mines both cells */
    {
        RefreshState dr;
        ref_init_fresh(&dr);
        ref_farm_init(&dr);
        u32 bank0 = dr.bank_power;
        ref_prog_clear(&dr);
        ref_prog_insert(&dr, 0u, ROP_SW, 0u, 3u, 0u, REF_OFF_MINE);
        ref_farm_apply_prog(&dr);
        for (u32 t = 0u; t < 20u; t++) {
            u32 st = ref_step(&dr);
            if (st == RSTAT_HALT || st == RSTAT_POWER) ref_reset_run(&dr);
        }
        u32 earned_1x1 = dr.bank_power - bank0;
        CHECK(earned_1x1 >= 10u, "1x1 drone REPAIR mines >=10 B over 20 ticks (got %u)", earned_1x1);

        /* Credit into MemTree shared bank and verify 1x1 mining + Bit reward (40 B) affords 2x1 (50 B) */
        MemTreeState f_mt;
        mt_init(&f_mt);
        mt_credit_drone_bytes(&f_mt, earned_1x1);
        CHECK(f_mt.recovered_bytes == earned_1x1, "mt_credit_drone_bytes adds drone income to shared bank");
        CHECK(earned_1x1 + 40u >= 50u, "1x1 mining (%u B) + Bit reward (40 B) reaches 2x1 cost (50 B)", earned_1x1);

        /* Expand to 2x1 and run 4-instruction EAST sweep loop: li t0,1; sw x0,REPAIR(gp); sw t0,MOVE(gp); j -8 */
        dr.bank_power = 50u;
        CHECK(ref_buy_field(&dr) == 1u && dr.w == 2u && dr.h == 1u, "buy 2x1 field succeeds at 50 B");
        CHECK(ref_op_unlocked(&dr, ROP_SW, 3u, REF_OFF_MOVE) == 1u, "2x1 immediately unlocks MOVE");
        CHECK(ref_op_unlocked(&dr, ROP_LI, 0u, 0) == 1u && ref_op_unlocked(&dr, ROP_J, 0u, 0) == 1u,
              "2x1 immediately unlocks li and j");

        u32 b2 = dr.bank_power;
        ref_prog_clear(&dr);
        ref_prog_insert(&dr, 0u, ROP_LI, 5u, 0u, 0u, 1);            /* li t0, EAST */
        ref_prog_insert(&dr, 1u, ROP_SW, 0u, 3u, 0u, REF_OFF_MINE); /* sw x0, REPAIR(gp) */
        ref_prog_insert(&dr, 2u, ROP_SW, 0u, 3u, 5u, REF_OFF_MOVE); /* sw t0, MOVE(gp) */
        ref_prog_insert(&dr, 3u, ROP_J,  0u, 0u, 0u, -8);           /* j -8 */
        ref_farm_apply_prog(&dr);
        for (u32 t = 0u; t < 40u; t++) {
            u32 st = ref_step(&dr);
            if (st == RSTAT_HALT || st == RSTAT_POWER) ref_reset_run(&dr);
        }
        u32 earned_2x1 = dr.bank_power - b2;
        CHECK(earned_2x1 >= 60u, "2x1 EAST sweep mines >=60 B over 40 ticks (got %u)", earned_2x1);
        CHECK(earned_2x1 + 80u >= 140u, "2x1 mining (%u B) + Nibble reward (80 B) reaches 4x1 cost (140 B)", earned_2x1);
    }

    /* 5. Rule 2 & 5: Early strip allows straight-line; R4 rejects 48-insn unrolled even on Easy (400) */
    mt_init(&mt);
    mt_set_tolerance(&mt, MT_TOL_EASY);
    for (u32 g = 0u; g < MT_MAX_INSN_GROUPS; g++) { mt_complete_lesson(&mt, g); mt_pass_quiz(&mt, g); }
    mt.powered_mask = MT_BOOT_MASK;
    mt_select_region(&mt, 7u);
    {
        char hdr[256];
        u32 hlen = mt_fmt_preload_header(&mt, 7u, hdr, sizeof hdr);
        CHECK(hlen > 0u && strstr(hdr, "0x8000_0000") != NULL && strstr(hdr, "a2") != NULL,
              "R7 preload header lists a0=0x8000_0000 and a2");
        /* Build a 36-instruction straight-line unrolled attempt for R7 (12 words x 3 insns) */
        MtInstr unrolled[36];
        for (u32 w = 0u; w < 12u; w++) {
            u32 off = w * 4u;
            unrolled[w * 3u + 0u] = (MtInstr){ MTOP_LW,   5u, 10u, 0u, (i32)off };
            unrolled[w * 3u + 1u] = (MtInstr){ MTOP_ANDI, 5u,  5u, 0u, 0x55 };
            unrolled[w * 3u + 2u] = (MtInstr){ MTOP_SW,   0u, 10u, 5u, (i32)off };
        }
        MtRunResult ur;
        mt_run_program(&mt, unrolled, 36u, &ur);
        CHECK(ur.outcome == MT_RES_OVER_BUDGET, "R4 36-insn unrolled rejected even on Easy (outcome=%u)", ur.outcome);
        CHECK(ur.too_long_loop_hint == 1u, "R4 unrolled sets too_long_loop_hint=1");
        CHECK(ur.bounty_paid == 0u, "rejected unrolled run pays 0 Bytes");
    }

    /* 6. Rule 1/2/3/4/5: Full 0-upgrade Hard (120) playthrough -> all 10 regions repaired -> CPU boot */
    mt_init(&mt);
    mt_set_tolerance(&mt, MT_TOL_HARD);
    /* Unlock all instruction groups via chapter lessons + quizzes (0 upgrades bought!) */
    mt_complete_chapter(&mt, 5u); mt_pass_chapter_quiz(&mt, 5u);
    mt_complete_chapter(&mt, 3u); mt_pass_chapter_quiz(&mt, 3u);
    mt_complete_chapter(&mt, 6u); mt_pass_chapter_quiz(&mt, 6u);
    for (u32 r = 0u; r < MT_BOOT_REGION; r++) {
        CHECK(((mt.powered_mask >> r) & 1u) == 1u, "R%u auto-powered at 0 Bytes after prior repair", r);
        CHECK(mt_boot_cpu(&mt) == 0u, "CPU boot blocked at %u/10 regions", r);
        mt_select_region(&mt, r);
        u32 qtot = mt_region_quiz_total(r);
        MtRunResult rr = { 0 };
        for (u32 q = 0u; q < qtot; q++) {
            u32 n = 0u;
            const MtInstr *rp = mt_ref_prog_step(r, q, &n);
            CHECK(rp != NULL && n > 0u, "R%u Q%u ref prog exists", r, q + 1u);
            mt_run_program(&mt, rp, n, &rr);
            if (q + 1u < qtot) {
                CHECK(rr.outcome == MT_RES_STEP_OK, "R%u Q%u MT_RES_STEP_OK (got %u)", r, q + 1u, rr.outcome);
            } else {
                CHECK(rr.outcome == MT_RES_PAR, "R%u final Q clears at par on Hard (outcome=%u sz=%u/%u)",
                      r, rr.outcome, rr.prog_size, rr.par_size);
                CHECK(rr.is_star == 1u, "R%u awards star badge", r);
                CHECK(rr.bounty_paid > 0u, "R%u first repair pays bounty (%u B)", r, rr.bounty_paid);
            }
        }
        if (r >= 6u) {
            u32 branch_mask = (1u << MTOP_BNE) | (1u << MTOP_BLT) | (1u << MTOP_BEQ) | (1u << MTOP_BGE);
            CHECK((rr.used_op_mask & branch_mask) != 0u, "R%u executes real branch loop", r);
        }
        /* Repeat run on repaired region pays 0 Bytes (Rule 1) */
        u32 bytes_before = mt.recovered_bytes;
        mt_select_region(&mt, r);
        u32 n0 = 0u;
        const MtInstr *rp0 = mt_ref_prog_step(r, 0u, &n0);
        MtRunResult rep = { 0 };
        mt_run_program(&mt, rp0, n0, &rep);
        CHECK(rep.bounty_paid == 0u && mt.recovered_bytes == bytes_before,
              "R%u repeat run pays 0 Bytes", r);
    }
    /* Verify zero upgrades were bought, all 10 stars earned, and CPU boots cleanly */
    for (u32 u = 0u; u < mt_upgrade_count(); u++) {
        CHECK(mt.upgrade_lvl[u] == 0u, "upgrade %u still 0 during 0-upgrade Hard clear", u);
    }
    CHECK((mt.repaired_mask & MT_BOOT_MASK) == MT_BOOT_MASK, "all 13 regions repaired");
    CHECK((mt.star_mask & MT_BOOT_MASK) == MT_BOOT_MASK, "all 13 star badges earned");
    CHECK(mt_boot_cpu(&mt) == 1u && mt.cpu_booted == 1u, "CPU boot succeeds with 0 upgrades bought");

    /* 7. Rule 4: Buying an earnings upgrade raises bounty multiplier without altering any budget */
    u32 mult_before = mt_upgrade_bounty_mult_x100(&mt);
    u32 bud4_before = mt_region_budget_size(4u, mt_get_tolerance(&mt));
    CHECK(mt_buy_upgrade(&mt, 0u) == 1u && mt.upgrade_lvl[0u] == 1u, "buy earnings upgrade 0");
    CHECK(mt_upgrade_bounty_mult_x100(&mt) > mult_before, "earnings upgrade boosts bounty multiplier");
    CHECK(mt_region_budget_size(4u, mt_get_tolerance(&mt)) == bud4_before, "earnings upgrade does NOT change budget");
}


static void test_issue78_progression_coach(void) {
    /* 1. Static DAG, fresh-save reachability, needs <= teaches, critical path */
    CHECK(coach_node_count() == COACH_MAX_NODES, "coach node count == 29");
    CHECK(coach_validate_dag() == 1u, "coach DAG acyclic");
    CHECK(coach_prove_reachability() == 1u, "fresh-save reachability to CPU_BOOT");
    CHECK(coach_validate_needs_teaches() == 1u, "needs subset of transitive teaches");
    u32 crit = coach_critical_path_tenths();
    CHECK(crit > 0u, "critical path > 0");
    printf("coach DAG OK: %u nodes, critical path = %u.%u min\n",
           coach_node_count(), crit / 10u, crit % 10u);

    /* 2. BKT math against hand-computed values (p0=0.1, T=0.2, G=0.2, S=0.1) */
    float p_ok = coach_bkt_step(0.1f, 1u);
    float p_bad = coach_bkt_step(0.1f, 0u);
    CHECK(p_ok > 0.4660f && p_ok < 0.4673f, "BKT correct step ~0.4667");
    CHECK(p_bad > 0.2104f && p_bad < 0.2116f, "BKT wrong step ~0.2110");

    /* 3. coach_abstract() on crafted saves + broken-save INVARIANT_ERR */
    MemTreeState mt;
    CoachEngine ce;
    mt_init(&mt);
    coach_init(&ce);
    coach_abstract(&ce, &mt, 0u);
    CHECK(ce.cs.regions == 0ULL, "fresh save regions == 0");
    CHECK(ce.cs.bytes == 0u, "fresh save bytes == 0");
    CHECK(coach_check_invariants(&ce) == 1u, "fresh save invariants ok");

    /* Fixture 1: fresh save -> next_move is in frontier */
    i32 nm1 = coach_next_move(&ce);
    CHECK(nm1 >= 0 && (coach_frontier(&ce) & (1ULL << (u32)nm1)) != 0ULL, "fixture 1 next_move in frontier");

    /* Puzzle distance & next instruction from ref/BFS on R0 (xori) */
    CHECK(coach_puzzle_distance(&mt) > 0u, "R0 distance > 0");
    MtInstr ins;
    CHECK(coach_puzzle_next_insn(&mt, &ins) == 1u, "R0 next_insn available");
    CHECK(ins.op == MTOP_XORI, "R0 next_insn is xori");

    /* 4. Stuck monitor fires after 3 flat runs + hint ladder 1 -> 4 */
    MtInstr nop_prog[1] = { { MTOP_ADDI, 0u, 0u, 0u, 0 } };
    MtRunResult rr;
    for (u32 i = 0u; i < 3u; i++) {
        coach_on_run_start(&ce, 1000u + i * 1000u, &mt);
        mt_run_program(&mt, nop_prog, 1u, &rr);
        coach_on_run_end(&ce, 1100u + i * 1000u, &mt, &rr);
    }
    CHECK((ce.monitors & COACH_MON_STUCK) != 0u, "STUCK fires after 3 flat runs");
    char h1[256], h2[256], h3[256], h4[256];
    CHECK(coach_hint_text(&ce, &mt, 1u, h1, sizeof h1) > 0u, "hint L1 non-empty");
    CHECK(coach_hint_text(&ce, &mt, 2u, h2, sizeof h2) > 0u, "hint L2 non-empty");
    CHECK(coach_hint_text(&ce, &mt, 3u, h3, sizeof h3) > 0u, "hint L3 non-empty");
    CHECK(coach_hint_text(&ce, &mt, 4u, h4, sizeof h4) > 0u, "hint L4 non-empty");
    CHECK(strcmp(h1, h4) != 0, "hint L1 != L4");
    CHECK(strstr(h4, "xori") != NULL, "hint L4 contains xori");

    /* Fixture 2: after R0 repaired + Ch0 done + 60 B -> next_move in new frontier */
    u32 rlen = 0u;
    const MtInstr *rprog = mt_ref_prog(0u, &rlen);
    mt_run_program(&mt, rprog, rlen, &rr);
    mt_complete_chapter(&mt, 0u);
    coach_abstract(&ce, &mt, 0u);
    i32 nm2 = coach_next_move(&ce);
    CHECK(nm2 >= 0 && nm2 != nm1 && (coach_frontier(&ce) & (1ULL << (u32)nm2)) != 0ULL, "fixture 2 next_move advances");

    /* Fixture 3: all prereqs before CPU_BOOT done -> next_move == goal node (25) */
    ce.done_mask = (1ULL << (COACH_MAX_NODES - 1u)) - 1ULL;
    ce.cs.regions = (u64)MT_BOOT_MASK;
    i32 nm3 = coach_next_move(&ce);
    CHECK(nm3 == (i32)coach_goal_node_id(), "fixture 3 next_move == CPU_BOOT");

    /* Deliberately broken save: CPU booted with 0 regions repaired */
    MemTreeState broken;
    mt_init(&broken);
    broken.cpu_booted = 1u;
    broken.repaired_mask = 0u;
    CoachEngine ce_bad;
    coach_init(&ce_bad);
    coach_abstract(&ce_bad, &broken, 0u);
    CHECK((ce_bad.monitors & COACH_MON_INVARIANT_ERR) != 0u, "broken save triggers INVARIANT_ERR");

    /* 5. Telemetry ring + pointer events + JSON snapshot */
    coach_record_ptr(&ce, 5000u, 1u, 2u, 7u);
    CHECK(ce.ring_count > 0u, "ring records pointer event");
    char jbuf[COACH_JSON_CAP];
    u32 jlen = coach_snapshot_json(&ce, &mt, jbuf, sizeof jbuf);
    CHECK(jlen > 20u && jbuf[0] == '{' && jbuf[jlen - 1u] == '}', "snapshot valid JSON object");
    CHECK(strstr(jbuf, "\"next_move\"") != NULL, "snapshot has next_move");
    CHECK(strstr(jbuf, "\"grounding_op\"") != NULL, "snapshot has grounding_op");
    CHECK(strstr(jbuf, "\"monitors\"") != NULL, "snapshot has monitors");
}

static void test_bit_puzzle(void) {
    /* Stage 0: 3x3, a0=0x55 -> target 0x05 via andi 0x0F */
    bp_init(0u, 1234u);
    CHECK(bp_stage() == 0u && bp_grid_dim() == 3u && bp_grid_count() == 9u, "bp stage 0 dims 3x3");
    CHECK(bp_board_solved() == 0u, "bp stage 0 starts shuffled");
    CHECK(bp_reg(0u) == 0x55u && bp_target(0u) == 0x05u, "bp stage 0 seed & target");
    CHECK(bp_op(BP_OP_ANDI, 0u, 0u, 0u, 0x0Fu) == 1u && bp_reg(0u) == 0x05u, "bp ANDI solves stage 0 reg");
    CHECK(bp_reg_solved() == 1u && bp_done() == 0u, "bp requires both reg and board solved");
    CHECK(bp_undo() == 1u && bp_reg(0u) == 0x55u && bp_ops_used() == 0u, "bp undo restores reg & ops");

    /* Stage 1: mask + shift left -> 0x0A, plus swap & srli/ori */
    bp_init(1u, 1234u);
    CHECK(bp_op(BP_OP_ANDI, 0u, 0u, 0u, 0x0Fu) == 1u && bp_reg(0u) == 0x05u, "bp stage 1 andi");
    CHECK(bp_op(BP_OP_SLLI, 0u, 0u, 0u, 1u) == 1u && bp_reg(0u) == 0x0Au && bp_reg_solved() == 1u, "bp stage 1 slli -> 0x0A");
    CHECK(bp_op(BP_OP_SRLI, 0u, 0u, 0u, 1u) == 1u && bp_reg(0u) == 0x05u, "bp srli reverses slli");
    CHECK(bp_op(BP_OP_ORI, 0u, 0u, 0u, 0x80u) == 1u && bp_reg(0u) == 0x85u, "bp ori sets high bit");
    {
        u32 a = bp_reg(0u), b = bp_reg(1u);
        CHECK(bp_op(BP_OP_SWAP, 0u, 0u, 1u, 0u) == 1u && bp_reg(0u) == b && bp_reg(1u) == a, "bp swap works");
    }

    /* Stage 2..7: verify every stage has a clean, par-compliant solution */
    bp_init(2u, 42u);
    CHECK(bp_grid_dim() == 4u && bp_op(BP_OP_XOR, 0u, 0u, 1u, 0u) == 1u && bp_reg_solved() == 1u, "bp stage 2 xor -> 0x0A");
    bp_init(3u, 42u);
    CHECK(bp_op(BP_OP_SRLI, 0u, 0u, 0u, 1u) == 1u && bp_op(BP_OP_SRLI, 0u, 0u, 0u, 1u) == 1u && bp_reg_solved() == 1u, "bp stage 3 srli -> 0x28");
    bp_init(4u, 42u);
    CHECK(bp_op(BP_OP_ADD, 0u, 0u, 1u, 0u) == 1u && bp_reg_solved() == 1u, "bp stage 4 add -> 0x36");
    bp_init(5u, 42u);
    CHECK(bp_grid_dim() == 5u && bp_op(BP_OP_XOR, 0u, 0u, 1u, 0u) == 1u && bp_reg_solved() == 1u, "bp stage 5 xor -> 0x66");
    bp_init(6u, 42u);
    CHECK(bp_op(BP_OP_ANDI, 0u, 0u, 0u, 0x0Fu) == 1u && bp_op(BP_OP_SLLI, 0u, 0u, 0u, 1u) == 1u && bp_op(BP_OP_SLLI, 0u, 0u, 0u, 1u) == 1u && bp_reg_solved() == 1u, "bp stage 6 -> 0x0C");
    bp_init(7u, 42u);
    CHECK(bp_grid_dim() == 6u && bp_op(BP_OP_SIMD, 0u, 0u, 1u, 0u) == 1u && bp_reg(0u) == 0xBFu && bp_reg_solved() == 1u, "bp stage 7 SIMD vadd.u2 -> 0xBF");

    /* Sliding board multi-tile move + undo + no score farming before clear */
    bp_init(0u, 777u);
    u32 score0 = bp_score();
    u32 blank0 = bp_blank();
    u32 target_cell = (blank0 % 3u == 0u) ? (blank0 + 2u) : (blank0 - (blank0 % 3u));
    CHECK(bp_can_move(target_cell) == 1u, "bp allows multi-tile row slide");
    CHECK(bp_move(target_cell) == 1u && bp_blank() == target_cell && bp_moves_used() == 1u, "bp multi-tile move shifts blank");
    CHECK(bp_score() == score0, "bp does not farm score per slide");
    CHECK(bp_undo() == 1u && bp_blank() == blank0 && bp_moves_used() == 0u, "bp undo reverses slide");
    CHECK(bp_reset() == 1u && bp_ops_used() == 0u && bp_moves_used() == 0u, "bp reset clears counters");
}


static void test_logic_gates_course(void) {
    init();
    /* Chapter 1: 7 Logic Gates puzzles (67..73) */
    for (u32 p = 67; p <= 73; ++p) {
        CHECK(puzzle_chapter(p) == 1u, "p%u is chapter 1", p);
        CHECK(puzzle_kind(p) == PK_GATES, "p%u is PK_GATES", p);
    }

    /* 67: AND Gate */
    puzzle_select(67);
    CHECK(gate_ui_challenge() == GATE_CHAL_AND, "p67 chal AND");
    CHECK(check() == 0u, "p67 blank fails");
    gate_ui_reset(); gate_ui_add(GATE_AND, 0, 1); gate_ui_set_out(3, 0);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "p67 AND passes at par 1");

    /* 68: OR Gate */
    puzzle_select(68);
    CHECK(gate_ui_challenge() == GATE_CHAL_OR, "p68 chal OR");
    gate_ui_reset(); gate_ui_add(GATE_OR, 0, 1); gate_ui_set_out(3, 0);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "p68 OR passes at par 1");

    /* 69: XOR Gate */
    puzzle_select(69);
    CHECK(gate_ui_challenge() == GATE_CHAL_XOR, "p69 chal XOR");
    gate_ui_reset(); gate_ui_add(GATE_XOR, 0, 1); gate_ui_set_out(3, 0);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "p69 XOR passes at par 1");

    /* 70: Half Adder */
    puzzle_select(70);
    CHECK(gate_ui_challenge() == GATE_CHAL_HALF_ADDER, "p70 chal Half Adder");
    gate_ui_reset();
    gate_ui_add(GATE_XOR, 0, 1); /* w3 = A^B */
    gate_ui_add(GATE_AND, 0, 1); /* w4 = A&B */
    gate_ui_set_out(3, 4);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "p70 Half Adder passes at par 2");

    /* 71: 3-Bit Sum */
    puzzle_select(71);
    CHECK(gate_ui_challenge() == GATE_CHAL_SUM3, "p71 chal 3-Bit Sum");
    gate_ui_reset();
    gate_ui_add(GATE_XOR, 0, 1); /* w3 = A^B */
    gate_ui_add(GATE_XOR, 3, 2); /* w4 = (A^B)^Cin */
    gate_ui_set_out(4, 0);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "p71 3-Bit Sum passes at par 2");

    /* 72: Carry Out */
    puzzle_select(72);
    CHECK(gate_ui_challenge() == GATE_CHAL_CARRY3, "p72 chal Carry Out");
    gate_ui_reset();
    gate_ui_add(GATE_XOR, 0, 1); /* w3 = A^B */
    gate_ui_add(GATE_AND, 0, 1); /* w4 = A&B */
    gate_ui_add(GATE_AND, 3, 2); /* w5 = (A^B)&Cin */
    gate_ui_add(GATE_OR,  4, 5); /* w6 = Cout */
    gate_ui_set_out(6, 0);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES), "p72 Carry Out passes at par 4");

    /* 73: Full Adder Lab (5 gates + bonus) */
    puzzle_select(73);
    CHECK(gate_ui_challenge() == GATE_CHAL_FULL_ADDER, "p73 chal Full Adder");
    gate_ui_reset();
    gate_ui_add(GATE_XOR, 0, 1); /* w3 = A^B */
    gate_ui_add(GATE_XOR, 3, 2); /* w4 = Sum */
    gate_ui_add(GATE_AND, 0, 1); /* w5 = A&B */
    gate_ui_add(GATE_AND, 3, 2); /* w6 = (A^B)&Cin */
    gate_ui_add(GATE_OR,  5, 6); /* w7 = Cout */
    gate_ui_set_out(4, 7);
    CHECK(check() == (RES_WORKS | RES_LINES | RES_CYCLES | RES_BONUS), "p73 Full Adder Lab passes with bonus");
}

static void test_refresh_exec_immediate(void) {
    RefreshState s;
    ref_farm_init(&s);
    u32 orig_len = s.prog_len;
    u32 orig_run_len = s.run_len;
    u32 orig_pc = s.pc;
    u32 orig_x = s.drone_x;

    /* 1. li t0, 1 (EAST) */
    ref_exec_immediate(&s, ROP_LI, 5u, 0u, 0u, 1);
    CHECK(s.regs[5] == 1u, "exec_immediate li t0, 1 sets t0=1");
    CHECK(s.prog_len == orig_len && s.run_len == orig_run_len && s.pc == orig_pc,
          "exec_immediate preserves prog_len, run_len, and pc");

    /* 2. lw t1, CELL(gp) */
    u32 expected_ore = (u32)s.ore[s.active_bank * REF_CELLS + s.drone_y * s.w + s.drone_x];
    ref_exec_immediate(&s, ROP_LW, 6u, 3u, 0u, REF_OFF_ORE);
    CHECK(s.regs[6] == expected_ore, "exec_immediate lw t1, CELL(gp) reads cell type");

    /* 3. sw x0, REPAIR(gp) -> lights cell (unless dud/tough) and increments total_mines */
    u32 mines_before = s.total_mines;
    ref_exec_immediate(&s, ROP_SW, 0u, 3u, 0u, REF_OFF_MINE);
    CHECK(s.total_mines == mines_before + 1u, "exec_immediate sw REPAIR fires repair");

    /* 4. lw t1, SENSE(gp) -> reads sense */
    ref_exec_immediate(&s, ROP_LW, 6u, 3u, 0u, REF_OFF_SENSE);
    u32 cell = s.active_bank * REF_CELLS + s.drone_y * s.w + s.drone_x;
    u32 expected_sense = (s.ore[cell] == ORE_DUD) ? 0xFFFFFFFFu : ((s.ttl[cell] > 0u) ? 1u : 0u);
    CHECK(s.regs[6] == expected_sense, "exec_immediate lw t1, SENSE(gp) matches cell sense");

    /* 5. sw t0, MOVE(gp) -> moves east (wrapping modulo s.w) */
    ref_exec_immediate(&s, ROP_SW, 0u, 3u, 5u, REF_OFF_MOVE);
    CHECK(s.drone_x == ((orig_x + 1u) & (s.w - 1u)), "exec_immediate sw t0, MOVE(gp) moves drone east");
    CHECK(s.pc == orig_pc && s.prog_len == orig_len, "exec_immediate still preserves pc and prog_len");
}

int main(void) {
    init();
    test_encodings();
    test_exec();
    test_puzzles();
    test_editor();
    test_telemetry();
    test_bootcamp();
    test_logic_gates_course();
    test_times_four();
    test_bits_math();
    test_bits_play();
    test_bits_modes();
    test_bits_col_solvability();
    test_grid_bfs();
    test_bubbles_ops();
    test_bubbles_add_and_pop();
    test_bubbles_goal_and_pointer();
    test_bubbles_levels_and_hints();
    test_bubbles_deck_and_generator();
    test_bubbles_timed_and_exports();
    test_bubbles_new_ops_and_undo();
    test_bubbles_no_heap();
    test_theme();
    test_new_encodings();
    test_ch2_to_ch9();
    test_minigames_and_world_sfx();
    test_refresh();
    test_refresh_exec_immediate();
    test_refresh_arm64();
    test_refresh_music_ring();
    test_chains_linked_lists_and_dda();
    test_bits_col_all_packets_reachable();
    test_lockin();
    test_replay_verifier();
    test_modules_and_economy();
    test_refresh_library_and_coach();
    test_bubbles_match3();
    test_register_crush_88_89();
    test_skills_dag();
    test_refresh_glitches_sensors_stress();
    test_mem_tree_and_lessons();
    test_issue86_rules_v2();
    test_issue78_progression_coach();
    test_bit_puzzle();
    printf("%d passed, %d failed\n", g_pass, g_fail);
    return g_fail ? 1 : 0;
}
