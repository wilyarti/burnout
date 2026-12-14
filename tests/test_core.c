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

int main(void) {
    init();
    test_encodings();
    test_exec();
    test_puzzles();
    test_editor();
    test_telemetry();
    printf("%d passed, %d failed\n", g_pass, g_fail);
    return g_fail ? 1 : 0;
}
