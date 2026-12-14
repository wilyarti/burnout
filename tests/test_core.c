/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Native tests: same C as the WASM build, compiled with the host cc. */
#include "../core/machine.h"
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
    CHECK(puzzle_count() == 26, "puzzle count %u", puzzle_count());
    for (u32 i = 0; i < 5; ++i) CHECK(puzzle_chapter(i) == 1, "puzzle %u is chapter 1", i);
    u32 lessons = 0, ch0 = 0;
    for (u32 i = 5; i < puzzle_count(); ++i) {
        CHECK(puzzle_chapter(i) == 0, "puzzle %u is chapter 0", i);
        CHECK(puzzle_lesson(i) == (i - 5) / 3 && puzzle_round(i) == (i - 5) % 3, "lesson/round of %u", i);
        if (puzzle_round(i) == 0) lessons++;
        ch0++;
    }
    CHECK(lessons == 7 && ch0 == 21, "7 lessons x 3 rounds (%u, %u)", lessons, ch0);
    /* every round: fails as shipped, then the guide walks the program to a perfect solve */
    for (u32 i = 5; i < puzzle_count(); ++i) {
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

int main(void) {
    init();
    test_encodings();
    test_exec();
    test_puzzles();
    test_editor();
    test_telemetry();
    test_bootcamp();
    test_times_four();
    test_bits_math();
    test_bits_play();
    test_bits_modes();
    test_theme();
    printf("%d passed, %d failed\n", g_pass, g_fail);
    return g_fail ? 1 : 0;
}
