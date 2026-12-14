/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Game state, puzzle table, editor, debugger and grading.
 * All logical state lives in the single static g_machine struct. No heap. */
#include "machine.h"
#include "mini_bits.h"

#define MAX_LINES   24
#define MAX_PUZZLES 32
#define MAX_SETS    4
#define MAX_IO      3
#define MAX_START   4
#define STEP_LIMIT  256

typedef struct { u32 cls; i32 arg[MAX_ARGS]; } Tpl;   /* a program line by ISA-neutral op class */

typedef struct {
    const char *title, *intro, *goal, *hint, *bonus;
    u32 skills;                /* bit per SK_* this puzzle exercises */
    u32 allow;                 /* OPC_* mask */
    u32 nregs;                 /* registers shown/usable: x0..x(nregs-1) */
    u32 nin, nout, nsets;
    u32 in_reg[MAX_IO], out_reg[MAX_IO];
    i32 in[MAX_SETS][MAX_IO];
    u32 par_lines, par_cycles;
    u32 bonus_mask;            /* bonus: only these regs may ever be written (0 = no bonus) */
    u32 nstart;                /* starter program, by ISA-neutral op class */
    Tpl start[MAX_START];
    /* boot camp (chapter 0) and tap guide */
    u32 boot, lesson, round;   /* boot: chapter 0; round 0 watch, 1 copy, 2 do */
    const char *line;          /* one short line shown on the lesson card */
    u32 nsol;                  /* reference solution; boot camp expectations are computed from it */
    Tpl sol[MAX_START];
} Puzzle;

static const Puzzle k_puzzles[] = {
    { "Power on",
      "The EMP wiped the register file. A register is a tiny box inside the CPU that holds one 32-bit number, and instructions are the only way to change it.",
      "Put 5 in x1.",
      "Tap + add instruction, pick li, set the box to x1 and the number to 5. Stuck? Tap Show me the taps.",
      "",
      (1u << SK_REG_WRITE) | (1u << SK_IMMEDIATE),
      OPC_ALL, 8, 0, 1, 1, {0}, {1}, {{0}}, 1, 1, 0, 0, {{0, {0}}},
      .nsol = 1, .sol = {{OPC_LOADIMM, {1, 5, 0}}} },
    { "Adder",
      "Sensors now feed numbers into x1 and x2. add reads two registers and writes their sum into a third.",
      "Make x3 = x1 + x2. It's tested with 4 different inputs, so a fixed number won't pass.",
      "Tap + add instruction, pick add. Set the first box to x3, then x1 and x2. Stuck? Tap Show me the taps.",
      "",
      (1u << SK_REG_WRITE) | (1u << SK_ADD) | (1u << SK_OPERAND_ORDER),
      OPC_ALL, 8, 2, 1, 4, {1, 2}, {3}, {{2, 3}, {10, -4}, {100, 23}, {-7, -8}}, 1, 1, 0, 0, {{0, {0}}},
      .nsol = 1, .sol = {{OPC_ADD, {3, 1, 2}}} },
    { "Ground wire",
      "x0 is soldered to ground: it always reads 0, and anything written to it is thrown away. The old firmware forgot that. Step through it and watch x0 refuse the 5.",
      "Fix it so x2 = 5 - x1.",
      "Park the 5 in a real register (like x3), then sub x2, x3, x1.",
      "",
      (1u << SK_X0_ZERO) | (1u << SK_OPERAND_ORDER) | (1u << SK_IMMEDIATE),
      OPC_ALL, 8, 1, 1, 4, {1}, {2}, {{1}, {5}, {9}, {-3}}, 2, 2, 0,
      2, {{OPC_ADDIMM, {0, 0, 5}}, {OPC_SUB, {2, 0, 1}}}, .nsol = 0 },
    { "Times four",
      "The multiplier is fried. All you have left is add and mv. Adding a number to itself doubles it.",
      "Make x2 = 4 x x1, using only add and mv.",
      "Double, then double again.",
      "",
      (1u << SK_ADD) | (1u << SK_ADD_AS_MULTIPLY),
      OPC_ADD | OPC_MOVE, 8, 1, 1, 4, {1}, {2}, {{3}, {-5}, {0}, {250}}, 2, 2, 0, 0, {{0, {0}}}, .nsol = 0 },
    { "Crossed wires",
      "x1 and x2 got swapped. A register forgets its old value the moment you write to it, so park one value somewhere safe first.",
      "Swap x1 and x2.",
      "mv x3, x1 saves x1 before you overwrite it.",
      "Bonus: swap without touching any other register. add and sub can undo each other.",
      (1u << SK_REG_WRITE) | (1u << SK_TEMP_REGISTER) | (1u << SK_OPERAND_ORDER),
      OPC_ALL, 8, 2, 2, 4, {1, 2}, {1, 2}, {{1, 2}, {7, -3}, {0, 42}, {-100, 100}}, 3, 3,
      (1u << 1) | (1u << 2), 0, {{0, {0}}}, .nsol = 0 },

/* Chapter 0: boot camp. 7 lessons x 3 rounds (0 watch, 1 copy, 2 do). Expectations come from the reference
 * solution, so the table cannot disagree with the answer. Appended after chapter 1 so saved indices stay valid. */
#define BC(les, rnd, ttl, ln, alw, sk) .boot = 1, .lesson = les, .round = rnd, .title = ttl, .line = ln, .allow = alw, .skills = sk, .nregs = 4
#define SK_A(s) (1u << (s))
    { BC(0, 0, "li", "li (load immediate): write a constant into a register", OPC_LOADIMM, SK_A(SK_REG_WRITE) | SK_A(SK_IMMEDIATE)),
      .nout = 1, .out_reg = {1}, .nsets = 1, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_LOADIMM, {1, 7, 0}}} },
    { BC(0, 1, "li", "li (load immediate): write a constant into a register", OPC_LOADIMM, SK_A(SK_REG_WRITE) | SK_A(SK_IMMEDIATE)),
      .nout = 1, .out_reg = {2}, .nsets = 1, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_LOADIMM, {2, 4, 0}}} },
    { BC(0, 2, "li", "li (load immediate): write a constant into a register", OPC_LOADIMM, SK_A(SK_REG_WRITE) | SK_A(SK_IMMEDIATE)),
      .nout = 1, .out_reg = {3}, .nsets = 1, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_LOADIMM, {3, 9, 0}}} },

    { BC(1, 0, "mv", "mv: copy one register into another", OPC_MOVE, SK_A(SK_MOVE) | SK_A(SK_REG_WRITE)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{5}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_MOVE, {2, 1, 0}}} },
    { BC(1, 1, "mv", "mv: copy one register into another", OPC_MOVE, SK_A(SK_MOVE) | SK_A(SK_REG_WRITE)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{8}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_MOVE, {3, 2, 0}}} },
    { BC(1, 2, "mv", "mv: copy one register into another", OPC_MOVE, SK_A(SK_MOVE) | SK_A(SK_REG_WRITE)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{3}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_MOVE, {3, 1, 0}}} },

    { BC(2, 0, "addi", "addi: add an immediate to a register", OPC_ADDIMM, SK_A(SK_IMMEDIATE) | SK_A(SK_ADD)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {1}, .nsets = 1, .in = {{3}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADDIMM, {1, 1, 1}}} },
    { BC(2, 1, "addi", "addi: add an immediate to a register", OPC_ADDIMM, SK_A(SK_IMMEDIATE) | SK_A(SK_ADD)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{6}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADDIMM, {2, 2, 1}}} },
    { BC(2, 2, "addi", "addi: add an immediate to a register", OPC_ADDIMM, SK_A(SK_IMMEDIATE) | SK_A(SK_ADD)),
      .nin = 1, .in_reg = {3}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{9}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADDIMM, {3, 3, 2}}} },

    { BC(3, 0, "add", "add: sum two registers into a third", OPC_ADD, SK_A(SK_ADD) | SK_A(SK_OPERAND_ORDER)),
      .nin = 2, .in_reg = {1, 2}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{3, 4}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {3, 1, 2}}} },
    { BC(3, 1, "add", "add: sum two registers into a third", OPC_ADD, SK_A(SK_ADD) | SK_A(SK_OPERAND_ORDER)),
      .nin = 2, .in_reg = {2, 3}, .nout = 1, .out_reg = {1}, .nsets = 1, .in = {{5, 2}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {1, 2, 3}}} },
    { BC(3, 2, "add", "add: sum two registers into a third", OPC_ADD, SK_A(SK_ADD) | SK_A(SK_OPERAND_ORDER)),
      .nin = 2, .in_reg = {1, 3}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{4, 7}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {2, 1, 3}}} },

    { BC(4, 0, "double", "add with one register as both sources doubles it", OPC_ADD, SK_A(SK_ADD) | SK_A(SK_ADD_AS_MULTIPLY)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {1}, .nsets = 1, .in = {{4}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {1, 1, 1}}} },
    { BC(4, 1, "double", "add with one register as both sources doubles it", OPC_ADD, SK_A(SK_ADD) | SK_A(SK_ADD_AS_MULTIPLY)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{3}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {2, 2, 2}}} },
    { BC(4, 2, "double", "add with one register as both sources doubles it", OPC_ADD, SK_A(SK_ADD) | SK_A(SK_ADD_AS_MULTIPLY)),
      .nin = 1, .in_reg = {3}, .nout = 1, .out_reg = {3}, .nsets = 1, .in = {{5}}, .par_lines = 1, .par_cycles = 1, .nsol = 1, .sol = {{OPC_ADD, {3, 3, 3}}} },

    /* two input sets, so typing the answer in (li x3, 8) fails the other set */
    { BC(5, 0, "li + add", "Load a constant, then add it", OPC_LOADIMM | OPC_ADD, SK_A(SK_IMMEDIATE) | SK_A(SK_ADD) | SK_A(SK_TEMP_REGISTER)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {3}, .nsets = 2, .in = {{3}, {8}}, .par_lines = 2, .par_cycles = 2,
      .nsol = 2, .sol = {{OPC_LOADIMM, {2, 5, 0}}, {OPC_ADD, {3, 1, 2}}} },
    { BC(5, 1, "li + add", "Load a constant, then add it", OPC_LOADIMM | OPC_ADD, SK_A(SK_IMMEDIATE) | SK_A(SK_ADD) | SK_A(SK_TEMP_REGISTER)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {3}, .nsets = 2, .in = {{2}, {6}}, .par_lines = 2, .par_cycles = 2,
      .nsol = 2, .sol = {{OPC_LOADIMM, {2, 4, 0}}, {OPC_ADD, {3, 1, 2}}} },
    { BC(5, 2, "li + add", "Load a constant, then add it", OPC_LOADIMM | OPC_ADD, SK_A(SK_IMMEDIATE) | SK_A(SK_ADD) | SK_A(SK_TEMP_REGISTER)),
      .nin = 1, .in_reg = {2}, .nout = 1, .out_reg = {3}, .nsets = 2, .in = {{1}, {9}}, .par_lines = 2, .par_cycles = 2,
      .nsol = 2, .sol = {{OPC_LOADIMM, {1, 6, 0}}, {OPC_ADD, {3, 2, 1}}} },

    /* x0 eats numbers: the starter writes x0. Fix the box. */
    { BC(6, 0, "x0", "x0 is hardwired to 0: writes are discarded", OPC_LOADIMM | OPC_MOVE, SK_A(SK_X0_ZERO)),
      .nout = 1, .out_reg = {1}, .nsets = 1, .par_lines = 1, .par_cycles = 1,
      .nstart = 1, .start = {{OPC_LOADIMM, {0, 5, 0}}}, .nsol = 1, .sol = {{OPC_LOADIMM, {1, 5, 0}}} },
    { BC(6, 1, "x0", "x0 is hardwired to 0: writes are discarded", OPC_LOADIMM | OPC_MOVE, SK_A(SK_X0_ZERO)),
      .nout = 1, .out_reg = {2}, .nsets = 1, .par_lines = 1, .par_cycles = 1,
      .nstart = 1, .start = {{OPC_LOADIMM, {0, 6, 0}}}, .nsol = 1, .sol = {{OPC_LOADIMM, {2, 6, 0}}} },
    { BC(6, 2, "x0", "x0 is hardwired to 0: writes are discarded", OPC_LOADIMM | OPC_MOVE, SK_A(SK_X0_ZERO)),
      .nin = 1, .in_reg = {1}, .nout = 1, .out_reg = {2}, .nsets = 1, .in = {{9}}, .par_lines = 1, .par_cycles = 1,
      .nstart = 1, .start = {{OPC_MOVE, {0, 1, 0}}}, .nsol = 1, .sol = {{OPC_MOVE, {2, 1, 0}}} },
#undef SK_A
#undef BC
};
#define NPUZ ((u32)(sizeof k_puzzles / sizeof k_puzzles[0]))

/* Everything the code-running area shows (program, CPU, debugger, result line, hints) for the CURRENT puzzle only.
 * It is wiped and rebuilt in one place, run_reset(), on every puzzle change: no history crosses puzzles. */
typedef struct {
    u32  set;                 /* debugger's current input set */
    u32  status;              /* RUN_* */
    u32  nlines;
    Line line[MAX_LINES];
    u32  word[MAX_LINES];     /* encoded machine words */
    Cpu  cpu;
    u32  last_result, last_cycles;
    char msg[160];
    u32  hint_level, fail_set;
    i32  guide[3];            /* last guide_next() detail: a, b, c */
} Run;

typedef struct {
    u32  isa;
    u32  puzzle;
    Run  run;
    u32  stars[MAX_PUZZLES];  /* RES_* masks, best ever (per puzzle: the puzzle list shows them) */
    /* telemetry (internal) */
    u32   now_ms, log_n, log_muted;
    Event log[LOG_CAP];
    float mastery[SK_COUNT];
    MiniBits mb;              /* bonus round "Bits" (core/mini_bits.c) */
    u32  theme;               /* THEME_*: the one look setting; JS mirrors it onto <html data-theme> */
    u32  details;             /* 1 = show binary rows, hex, pc and cycle counters (off by default) */
} Machine;

static Machine g_machine;
static char g_text[512];      /* scratch: strings handed to JS */
static char g_json[24576];    /* scratch: export_json output */

static const char *const k_skill_names[SK_COUNT] = {
    "reg_write", "immediate", "add", "operand_order", "x0_zero", "add_as_multiply", "temp_register", "move"
};
static const char *const k_ev_names[EV_COUNT] = {
    "none", "puzzle_open", "edit_add", "edit_change", "edit_delete", "step", "run", "reset",
    "check_pass", "check_fail", "hint_used", "star_earned", "intro_skipped", "demo_done"
};
/* BKT constants (fixed for now; a difficulty system can tune them later). */
#define BKT_INIT  0.20f
#define BKT_LEARN 0.15f
#define BKT_SLIP  0.10f
#define BKT_GUESS 0.20f

static const Puzzle *cur(void) { return &k_puzzles[g_machine.puzzle]; }
static const IsaOp *op_info(u32 op) { return isa_op(g_machine.isa, op); }
static Buf tbuf(void) { return buf_init(g_text, sizeof g_text); }
static u32 tstr(const char *s) { Buf b = tbuf(); buf_s(&b, s ? s : ""); return b.n; }

uintptr_t text_ptr(void) { return (uintptr_t)g_text; }
const char *text_str(void) { return g_text; }

void init(void) {
    g_machine.isa = ISA_RV32;
    for (u32 i = 0; i < MAX_PUZZLES; ++i) g_machine.stars[i] = 0;
    for (u32 s = 0; s < SK_COUNT; ++s) g_machine.mastery[s] = BKT_INIT;
    puzzle_select(0);
}

/* ---------- ISA / palette ---------- */
u32 isa_len(void) { return tstr(isa_name(g_machine.isa)); }
u32 insn_bytes(void) { return isa_insn_bytes(g_machine.isa); }
u32 pal_count(void) { return isa_op_count(g_machine.isa); }
u32 pal_name(u32 i) { return tstr(op_info(i)->name); }
u32 pal_form(u32 i) { return tstr(op_info(i)->form); }
u32 pal_note(u32 i) { return tstr(op_info(i)->note); }
u32 pal_nargs(u32 i) { return op_info(i)->nargs; }
u32 pal_kind(u32 i, u32 k) { return k < MAX_ARGS ? op_info(i)->kind[k] : OPK_NONE; }
u32 pal_class(u32 i) { return op_info(i)->cls; }
u32 pal_allowed(u32 i) { return i < pal_count() && (op_info(i)->cls & cur()->allow) != 0; }
i32 pal_imm_min(u32 i) { return op_info(i)->imm_min; }
i32 pal_imm_max(u32 i) { return op_info(i)->imm_max; }

/* ---------- puzzles ---------- */
u32 puzzle_count(void) { return NPUZ; }
u32 puzzle_index(void) { return g_machine.puzzle; }
static void run_reset(void) {
    Run fresh = {0};
    g_machine.run = fresh;
    prog_load_start();        /* starter program, input set 0, CPU reset */
}
void puzzle_select(u32 i) {
    g_machine.puzzle = i < NPUZ ? i : 0;
    run_reset();
    log_event(EV_PUZZLE_OPEN, (i32)g_machine.puzzle, 0);
}
u32 puzzle_title(u32 i) { return tstr(k_puzzles[i < NPUZ ? i : 0].title); }
u32 puzzle_chapter(u32 i) { return k_puzzles[i < NPUZ ? i : 0].boot ? 0 : 1; }
u32 puzzle_lesson(u32 i) { return k_puzzles[i < NPUZ ? i : 0].lesson; }
u32 puzzle_round(u32 i) { return k_puzzles[i < NPUZ ? i : 0].round; }
u32 puzzle_line(void) { return tstr(cur()->line); }
u32 puzzle_nsol(void) { return cur()->nsol; }
u32 puzzle_intro(void) { return tstr(cur()->intro); }
u32 puzzle_goal(void) { return tstr(cur()->goal); }
u32 puzzle_hint(void) { return tstr(cur()->hint); }
u32 puzzle_bonus(void) { return tstr(cur()->bonus); }
u32 puzzle_nsets(void) { return cur()->nsets; }
u32 puzzle_par_lines(void) { return cur()->par_lines; }
u32 puzzle_par_cycles(void) { return cur()->par_cycles; }
u32 stars_get(u32 i) { return i < MAX_PUZZLES ? g_machine.stars[i] : 0; }
void stars_set(u32 i, u32 m) { if (i < MAX_PUZZLES) g_machine.stars[i] = m & 15u; }

static i32 clampi(i32 v, i32 lo, i32 hi) { return v < lo ? lo : v > hi ? hi : v; }
static void encode_line(u32 i);
static i32 clamp_arg(u32 op, u32 k, i32 v);
static void line_defaults(Line *l, u32 op);

/* Build a Line from an op-class template: the first palette entry of that class, operands clamped. */
static u32 tpl_line(const Tpl *t, Line *l) {
    for (u32 op = 0; op < pal_count(); ++op) {
        if (op_info(op)->cls != t->cls) continue;
        line_defaults(l, op);
        for (u32 k = 0; k < MAX_ARGS; ++k) l->arg[k] = clamp_arg(op, k, t->arg[k]);
        return 1;
    }
    return 0;
}

/* Boot camp expectations: run the reference solution on the inputs. */
static void expect_from_sol(const Puzzle *p, const i32 *in, u32 *out) {
    Cpu c; Line l;
    for (u32 r = 0; r < MAX_REGS; ++r) c.x[r] = 0;
    c.pc = c.cycles = c.changed = c.discarded = c.written = 0;
    for (u32 k = 0; k < p->nin; ++k) c.x[p->in_reg[k]] = (u32)in[k];
    for (u32 s = 0; s < p->nsol; ++s)
        if (tpl_line(&p->sol[s], &l)) isa_execute(g_machine.isa, &c, isa_encode(g_machine.isa, &l));
    for (u32 k = 0; k < p->nout; ++k) out[k] = c.x[p->out_reg[k]];
}

/* Expected output values for a given input set. ISA-neutral. */
static void puzzle_expect(u32 p, const i32 *in, u32 *out) {
    if (k_puzzles[p].boot) { expect_from_sol(&k_puzzles[p], in, out); return; }
    switch (p) {
    case 0: out[0] = 5u; break;
    case 1: out[0] = (u32)in[0] + (u32)in[1]; break;
    case 2: out[0] = 5u - (u32)in[0]; break;
    case 3: out[0] = (u32)in[0] * 4u; break;
    case 4: out[0] = (u32)in[1]; out[1] = (u32)in[0]; break;
    default: break;
    }
}

/* ---------- program editing ---------- */
static void encode_line(u32 i) { g_machine.run.word[i] = isa_encode(g_machine.isa, &g_machine.run.line[i]); }

static i32 clamp_arg(u32 op, u32 k, i32 v) {
    const IsaOp *o = op_info(op);
    if (k >= o->nargs) return 0;
    if (o->kind[k] == OPK_REG) return clampi(v, 0, (i32)cur()->nregs - 1);
    if (o->kind[k] == OPK_IMM) return clampi(v, o->imm_min, o->imm_max);
    return 0;
}

static void line_defaults(Line *l, u32 op) {
    const IsaOp *o = op_info(op);
    l->op = op;
    for (u32 k = 0; k < MAX_ARGS; ++k) {
        i32 v = 0;
        if (k < o->nargs && o->kind[k] == OPK_REG) v = k == 0 ? 1 : (i32)k; /* rd=x1, rs1=x1, rs2=x2 */
        l->arg[k] = clamp_arg(op, k, v);
    }
}

static void edited(void) { dbg_reset(g_machine.run.set); }

u32 prog_len(void) { return g_machine.run.nlines; }
u32 prog_max(void) { return MAX_LINES; }
u32 prog_op(u32 i) { return i < g_machine.run.nlines ? g_machine.run.line[i].op : 0; }
i32 prog_arg(u32 i, u32 k) { return (i < g_machine.run.nlines && k < MAX_ARGS) ? g_machine.run.line[i].arg[k] : 0; }

u32 prog_insert(u32 at, u32 op) {
    if (g_machine.run.nlines >= MAX_LINES || !pal_allowed(op)) return 0;
    if (at > g_machine.run.nlines) at = g_machine.run.nlines;
    for (u32 i = g_machine.run.nlines; i > at; --i) {
        g_machine.run.line[i] = g_machine.run.line[i - 1];
        g_machine.run.word[i] = g_machine.run.word[i - 1];
    }
    line_defaults(&g_machine.run.line[at], op);
    encode_line(at);
    g_machine.run.nlines++;
    edited();
    log_event(EV_EDIT_ADD, (i32)at, (i32)op);
    return 1;
}

u32 prog_set_op(u32 i, u32 op) {
    if (i >= g_machine.run.nlines || !pal_allowed(op)) return 0;
    Line old = g_machine.run.line[i];
    const IsaOp *a = op_info(old.op), *b = op_info(op);
    Line *l = &g_machine.run.line[i];
    line_defaults(l, op);
    /* keep operands whose position and kind still match (rd stays rd, etc.) */
    for (u32 k = 0; k < b->nargs && k < a->nargs; ++k)
        if (a->kind[k] == b->kind[k]) l->arg[k] = clamp_arg(op, k, old.arg[k]);
    encode_line(i);
    edited();
    log_event(EV_EDIT_CHANGE, (i32)i, (i32)op);
    return 1;
}

u32 prog_set_arg(u32 i, u32 k, i32 v) {
    if (i >= g_machine.run.nlines || k >= op_info(g_machine.run.line[i].op)->nargs) return 0;
    g_machine.run.line[i].arg[k] = clamp_arg(g_machine.run.line[i].op, k, v);
    encode_line(i);
    edited();
    log_event(EV_EDIT_CHANGE, (i32)i, -1 - (i32)k);
    return 1;
}

u32 prog_delete(u32 i) {
    if (i >= g_machine.run.nlines) return 0;
    for (u32 j = i; j + 1 < g_machine.run.nlines; ++j) {
        g_machine.run.line[j] = g_machine.run.line[j + 1];
        g_machine.run.word[j] = g_machine.run.word[j + 1];
    }
    g_machine.run.nlines--;
    edited();
    log_event(EV_EDIT_DELETE, (i32)i, 0);
    return 1;
}

u32 prog_move(u32 i, i32 dir) {
    u32 j = (u32)((i32)i + (dir < 0 ? -1 : 1));
    if (i >= g_machine.run.nlines || j >= g_machine.run.nlines) return 0;
    Line t = g_machine.run.line[i]; g_machine.run.line[i] = g_machine.run.line[j]; g_machine.run.line[j] = t;
    u32 w = g_machine.run.word[i]; g_machine.run.word[i] = g_machine.run.word[j]; g_machine.run.word[j] = w;
    edited();
    log_event(EV_EDIT_CHANGE, (i32)i, dir < 0 ? -10 : -11);
    return 1;
}

void prog_clear(void) { g_machine.run.nlines = 0; edited(); }

void prog_load_start(void) {
    const Puzzle *p = cur();
    g_machine.run.nlines = 0;
    for (u32 s = 0; s < p->nstart; ++s) {
        Line *l = &g_machine.run.line[g_machine.run.nlines];
        if (!tpl_line(&p->start[s], l)) continue;
        encode_line(g_machine.run.nlines);
        g_machine.run.nlines++;
    }
    g_machine.run.set = 0;
    edited();
}

/* ---------- tap guide ---------- */
static u32 guide_set(u32 kind, i32 a, i32 b, i32 c) {
    g_machine.run.guide[0] = a; g_machine.run.guide[1] = b; g_machine.run.guide[2] = c;
    return kind;
}
u32 guide_next(void) {
    const Puzzle *p = cur();
    if (!p->nsol) return guide_set(GD_NONE, 0, 0, 0);
    for (u32 i = 0; i < p->nsol; ++i) {
        Line sl;
        if (!tpl_line(&p->sol[i], &sl)) continue;
        if (i >= g_machine.run.nlines) return guide_set(GD_ADD, (i32)i, (i32)sl.op, 0);
        const Line *l = &g_machine.run.line[i];
        if (l->op != sl.op) return guide_set(GD_OP, (i32)i, (i32)sl.op, 0);
        for (u32 k = 0; k < op_info(sl.op)->nargs; ++k)
            if (l->arg[k] != sl.arg[k]) return guide_set(GD_ARG, (i32)i, (i32)k, sl.arg[k]);
    }
    if (g_machine.run.nlines > p->nsol) return guide_set(GD_DELETE, (i32)p->nsol, 0, 0);
    return guide_set(GD_DONE, 0, 0, 0);
}
i32 guide_a(void) { return g_machine.run.guide[0]; }
i32 guide_b(void) { return g_machine.run.guide[1]; }
i32 guide_c(void) { return g_machine.run.guide[2]; }
u32 hint_use(void) {
    g_machine.run.hint_level++;
    log_event(EV_HINT_USED, (i32)g_machine.puzzle, (i32)g_machine.run.hint_level);
    return g_machine.run.hint_level;
}
u32 hint_level(void) { return g_machine.run.hint_level; }

/* Source text exactly as the player built it (pseudo-ops included). */
u32 line_text(u32 i) {
    Buf b = tbuf();
    if (i >= g_machine.run.nlines) return 0;
    const Line *l = &g_machine.run.line[i];
    const IsaOp *o = op_info(l->op);
    buf_s(&b, o->name);
    for (u32 k = 0; k < o->nargs; ++k) {
        buf_s(&b, k ? ", " : " ");
        if (o->kind[k] == OPK_REG) buf_s(&b, isa_reg_name(g_machine.isa, (u32)l->arg[k]));
        else buf_i(&b, l->arg[k]);
    }
    return b.n;
}
/* What the CPU really runs: disassembly of the encoded word. */
u32 line_real(u32 i) {
    Buf b = tbuf();
    if (i >= g_machine.run.nlines) return 0;
    isa_disasm(g_machine.isa, g_machine.run.word[i], &b);
    return b.n;
}
u32 line_word(u32 i) { return i < g_machine.run.nlines ? g_machine.run.word[i] : 0; }

/* ---------- debugger ---------- */
static void cpu_load(u32 set) {
    const Puzzle *p = cur();
    Cpu *c = &g_machine.run.cpu;
    for (u32 r = 0; r < MAX_REGS; ++r) c->x[r] = 0;
    c->pc = c->cycles = c->changed = c->discarded = c->written = 0;
    if (set < p->nsets)
        for (u32 k = 0; k < p->nin; ++k) c->x[p->in_reg[k]] = (u32)p->in[set][k];
}

static u32 cpu_step(void) {
    Cpu *c = &g_machine.run.cpu;
    if (c->pc >= g_machine.run.nlines) return RUN_DONE;
    if (isa_execute(g_machine.isa, c, g_machine.run.word[c->pc]) != EXEC_OK) return RUN_ERROR;
    return c->pc >= g_machine.run.nlines ? RUN_DONE : RUN_READY;
}

u32 reg_count(void) { return cur()->nregs; }
u32 reg_name(u32 r) { return tstr(isa_reg_name(g_machine.isa, r)); }
u32 reg_value(u32 r) { return r < MAX_REGS ? g_machine.run.cpu.x[r] : 0; }
u32 reg_role(u32 r) {
    const Puzzle *p = cur(); u32 role = 0;
    for (u32 k = 0; k < p->nin; ++k) role |= (u32)(p->in_reg[k] == r) * ROLE_IN;
    for (u32 k = 0; k < p->nout; ++k) role |= (u32)(p->out_reg[k] == r) * ROLE_OUT;
    return role;
}
u32 reg_want(u32 r) {
    const Puzzle *p = cur();
    u32 want[MAX_IO] = {0};
    i32 none[MAX_IO] = {0};
    puzzle_expect(g_machine.puzzle, g_machine.run.set < p->nsets ? p->in[g_machine.run.set] : none, want);
    for (u32 k = 0; k < p->nout; ++k) if (p->out_reg[k] == r) return want[k];
    return 0;
}
u32 reg_changed(void) { return g_machine.run.cpu.changed; }
u32 reg_discarded(void) { return g_machine.run.cpu.discarded; }

void dbg_reset(u32 set) {
    g_machine.run.set = set < cur()->nsets ? set : 0;
    cpu_load(g_machine.run.set);
    g_machine.run.status = g_machine.run.nlines ? RUN_READY : RUN_DONE;
}
u32 dbg_step(void) {
    if (g_machine.run.status == RUN_READY) {
        u32 pc = g_machine.run.cpu.pc;
        g_machine.run.status = cpu_step();
        log_event(EV_STEP, (i32)pc, (i32)g_machine.run.status);
    }
    return g_machine.run.status;
}
u32 dbg_status(void) { return g_machine.run.status; }
u32 dbg_set(void) { return g_machine.run.set; }
u32 dbg_pc(void) { return g_machine.run.cpu.pc; }
u32 dbg_cycles(void) { return g_machine.run.cpu.cycles; }

/* ---------- grading ---------- */
u32 check(void) {
    const Puzzle *p = cur();
    Cpu saved = g_machine.run.cpu;
    Buf m = buf_init(g_machine.run.msg, sizeof g_machine.run.msg);
    u32 ok = 1, maxc = 0, written = 0, fail_set = 0;
    for (u32 s = 0; s < p->nsets && ok; ++s) {
        cpu_load(s);
        u32 st = RUN_READY, n = 0;
        while (st == RUN_READY && n++ < STEP_LIMIT) st = cpu_step();
        if (st != RUN_DONE) {
            ok = 0;
            fail_set = s;
            buf_s(&m, "Test "); buf_i(&m, (i32)s + 1); buf_s(&m, ": the program crashed.");
            break;
        }
        u32 want[MAX_IO] = {0};
        puzzle_expect(g_machine.puzzle, p->in[s], want);
        for (u32 k = 0; k < p->nout; ++k) {
            u32 r = p->out_reg[k], got = g_machine.run.cpu.x[r];
            if (got == want[k]) continue;
            ok = 0;
            fail_set = s;
            buf_s(&m, "Test "); buf_i(&m, (i32)s + 1); buf_s(&m, " of "); buf_i(&m, (i32)p->nsets);
            buf_s(&m, ": "); buf_s(&m, isa_reg_name(g_machine.isa, r)); buf_s(&m, " should be ");
            buf_i(&m, (i32)want[k]); buf_s(&m, " but is "); buf_i(&m, (i32)got); buf_s(&m, ".");
            break;
        }
        if (g_machine.run.cpu.cycles > maxc) maxc = g_machine.run.cpu.cycles;
        written |= g_machine.run.cpu.written;
    }
    u32 res = 0;
    if (ok) {
        res = RES_WORKS;
        res |= (g_machine.run.nlines <= p->par_lines) ? RES_LINES : 0;
        res |= (maxc <= p->par_cycles) ? RES_CYCLES : 0;
        res |= (p->bonus_mask && (written & ~p->bonus_mask) == 0) ? RES_BONUS : 0;
        if (p->nsets == 1) buf_s(&m, "Test passes. ");
        else { buf_s(&m, "All "); buf_i(&m, (i32)p->nsets); buf_s(&m, " tests pass. "); }
        buf_i(&m, (i32)g_machine.run.nlines); buf_s(&m, g_machine.run.nlines == 1 ? " instruction" : " instructions");
        buf_s(&m, ", ");
        buf_i(&m, (i32)maxc); buf_s(&m, maxc == 1 ? " cycle." : " cycles.");
    }
    g_machine.run.fail_set = ok ? 0 : fail_set;
    u32 earned = res & ~g_machine.stars[g_machine.puzzle];
    if (ok) log_event(EV_CHECK_PASS, (i32)res, (i32)g_machine.run.nlines);
    else    log_event(EV_CHECK_FAIL, (i32)fail_set, (i32)g_machine.run.nlines);
    if (earned) log_event(EV_STAR_EARNED, (i32)earned, (i32)res);
    /* watching the ghost hand is not evidence of skill: boot camp round 0 skips BKT */
    for (u32 s = 0; s < SK_COUNT; ++s)
        if ((p->skills & (1u << s)) && !(p->boot && p->round == 0)) g_machine.mastery[s] = bkt_update(g_machine.mastery[s], ok);
    g_machine.stars[g_machine.puzzle] |= res;
    g_machine.run.last_result = res;
    g_machine.run.last_cycles = maxc;
    g_machine.run.cpu = saved;
    return res;
}
u32 check_msg(void) { return tstr(g_machine.run.msg); }
u32 check_cycles(void) { return g_machine.run.last_cycles; }
u32 check_fail_set(void) { return g_machine.run.fail_set; }

/* ---------- learning telemetry ---------- */
void set_now(u32 ms) { g_machine.now_ms = ms; }
void log_mute(u32 on) { g_machine.log_muted = on != 0; }
void log_event(u32 type, i32 a, i32 b) {
    if (g_machine.log_muted || type == 0 || type >= EV_COUNT) return;
    Event *e = &g_machine.log[g_machine.log_n % LOG_CAP];
    e->t_ms = g_machine.now_ms;
    e->type = (u8)type;
    e->puzzle = (u8)g_machine.puzzle;
    e->skill = (uint16_t)cur()->skills;
    e->a = a;
    e->b = b;
    g_machine.log_n++;
}
u32 log_total(void) { return g_machine.log_n; }
u32 log_cap(void) { return LOG_CAP; }
i32 log_field(u32 seq, u32 field) {
    if (seq >= g_machine.log_n || g_machine.log_n - seq > LOG_CAP) return 0; /* overwritten or future */
    const Event *e = &g_machine.log[seq % LOG_CAP];
    switch (field) {
    case 0: return (i32)e->t_ms;
    case 1: return e->type;
    case 2: return e->puzzle;
    case 3: return e->skill;
    case 4: return e->a;
    case 5: return e->b;
    default: return 0;
    }
}
u32 ev_name(u32 type) { return tstr(type < EV_COUNT ? k_ev_names[type] : "?"); }
u32 skill_count(void) { return SK_COUNT; }
u32 skill_name(u32 s) { return tstr(s < SK_COUNT ? k_skill_names[s] : "?"); }
u32 puzzle_skills(void) { return cur()->skills; }
float mastery_get(u32 s) { return s < SK_COUNT ? g_machine.mastery[s] : 0.0f; }
void mastery_set(u32 s, float p) {
    if (s < SK_COUNT && p == p) g_machine.mastery[s] = p < 0.001f ? 0.001f : p > 0.999f ? 0.999f : p;
}

/* Standard BKT: posterior given the observation, then the learning transition. */
float bkt_update(float p, u32 correct) {
    float post = correct
        ? p * (1.0f - BKT_SLIP) / (p * (1.0f - BKT_SLIP) + (1.0f - p) * BKT_GUESS)
        : p * BKT_SLIP / (p * BKT_SLIP + (1.0f - p) * (1.0f - BKT_GUESS));
    return post + (1.0f - post) * BKT_LEARN;
}

static void buf_prob(Buf *b, float p) {
    i32 pm = (i32)(p * 1000.0f + 0.5f);
    if (pm >= 1000) { buf_s(b, "1.000"); return; }
    if (pm < 0) pm = 0;
    buf_s(b, "0."); buf_c(b, (char)('0' + pm / 100)); buf_c(b, (char)('0' + pm / 10 % 10)); buf_c(b, (char)('0' + pm % 10));
}
uintptr_t json_ptr(void) { return (uintptr_t)g_json; }
const char *json_str(void) { return g_json; }
u32 export_json(void) {
    Buf b = buf_init(g_json, sizeof g_json);
    buf_s(&b, "{\"version\":1,\"isa\":\""); buf_s(&b, isa_name(g_machine.isa));
    buf_s(&b, "\",\"puzzle\":"); buf_i(&b, (i32)g_machine.puzzle);
    buf_s(&b, ",\"events_total\":"); buf_i(&b, (i32)g_machine.log_n);
    buf_s(&b, ",\"stars\":[");
    for (u32 i = 0; i < NPUZ; ++i) { if (i) buf_c(&b, ','); buf_i(&b, (i32)g_machine.stars[i]); }
    buf_s(&b, "],\"mastery\":{");
    for (u32 s = 0; s < SK_COUNT; ++s) {
        if (s) buf_c(&b, ',');
        buf_c(&b, '"'); buf_s(&b, k_skill_names[s]); buf_s(&b, "\":"); buf_prob(&b, g_machine.mastery[s]);
    }
    buf_s(&b, "},\"events\":[");
    u32 first = g_machine.log_n > LOG_CAP ? g_machine.log_n - LOG_CAP : 0;
    for (u32 q = first; q < g_machine.log_n; ++q) {
        const Event *e = &g_machine.log[q % LOG_CAP];
        if (q != first) buf_c(&b, ',');
        buf_s(&b, "{\"t\":"); buf_i(&b, (i32)e->t_ms);
        buf_s(&b, ",\"type\":\""); buf_s(&b, k_ev_names[e->type]);
        buf_s(&b, "\",\"puzzle\":"); buf_i(&b, e->puzzle);
        buf_s(&b, ",\"skill\":"); buf_i(&b, e->skill);
        buf_s(&b, ",\"a\":"); buf_i(&b, e->a);
        buf_s(&b, ",\"b\":"); buf_i(&b, e->b); buf_c(&b, '}');
    }
    buf_s(&b, "]}");
    return b.n;
}

u32  theme_get(void) { return g_machine.theme; }
void theme_set(u32 t) { g_machine.theme = t < THEME_COUNT ? t : THEME_SOFT; }
u32  details_get(void) { return g_machine.details; }
void details_set(u32 on) { g_machine.details = on ? 1u : 0u; }

/* ---------- bonus round: Bits (logic in mini_bits.c; these are the JS-facing exports) ---------- */
static MbEvent g_mbe;   /* last event handed out by bits_event() */
void bits_start(u32 mode, u32 seed) { mb_start(&g_machine.mb, mode, seed); }
void bits_tick(u32 dt_ms) { mb_tick(&g_machine.mb, dt_ms); }
u32  bits_toggle(u32 bit) { return mb_toggle(&g_machine.mb, bit); }
void bits_resume(void) { mb_resume(&g_machine.mb); }
u32  bits_event(void) { return mb_event(&g_machine.mb, &g_mbe); }
u32  bits_ev_a(void) { return g_mbe.a; }
u32  bits_ev_b(void) { return g_mbe.b; }
u32  bits_reg(void) { return g_machine.mb.reg; }
u32  bits_mask(void) { return mb_enabled_mask(&g_machine.mb); }
u32  bits_score(void) { return g_machine.mb.score; }
u32  bits_mode(void) { return g_machine.mb.mode; }
u32  bits_running(void) { return g_machine.mb.running; }
u32  bits_over(void) { return g_machine.mb.over; }
u32  bits_paused(void) { return g_machine.mb.paused; }
u32  bits_speed(void) { return g_machine.mb.mode == MB_CALM ? 0u : mb_speed(g_machine.mb.score); }
u32  bits_level(void) { return mb_level(g_machine.mb.score); }
u32  bits_range(void) { return mb_range(g_machine.mb.score); }
u32  bits_pkt_state(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].state : 0; }
u32  bits_pkt_value(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].value : 0; }
i32  bits_pkt_y(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].y_m : 0; }          /* 1/1000 units, field = 1000 units */
u32  bits_pkt_timer(u32 i) { return i < MB_PACKETS ? g_machine.mb.p[i].timer_ms : 0; }
u32  bits_needed(u32 max) { return mb_bits_needed(max); }
