/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
/* Game state, puzzle table, editor, debugger and grading.
 * All logical state lives in the single static g_machine struct. No heap. */
#include "machine.h"

#define MAX_LINES   24
#define MAX_PUZZLES 16
#define MAX_SETS    4
#define MAX_IO      3
#define MAX_START   4
#define STEP_LIMIT  256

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
    struct { u32 cls; i32 arg[MAX_ARGS]; } start[MAX_START];
} Puzzle;

static const Puzzle k_puzzles[] = {
    { "Power on",
      "The EMP wiped the register file. A register is a tiny box inside the CPU that holds one 32-bit number, and instructions are the only way to change it.",
      "Put 5 in x1.",
      "Tap + and pick li (load immediate). li x1, 5 drops the number 5 straight into x1.",
      "",
      (1u << SK_REG_WRITE) | (1u << SK_IMMEDIATE),
      OPC_ALL, 8, 0, 1, 1, {0}, {1}, {{0}}, 1, 1, 0, 0, {{0, {0}}} },
    { "Adder",
      "Sensors now feed numbers into x1 and x2. add reads two registers and writes their sum into a third.",
      "Make x3 = x1 + x2. It's tested with 4 different inputs, so a fixed number won't pass.",
      "add x3, x1, x2 reads x1 and x2, and writes x3.",
      "",
      (1u << SK_REG_WRITE) | (1u << SK_ADD) | (1u << SK_OPERAND_ORDER),
      OPC_ALL, 8, 2, 1, 4, {1, 2}, {3}, {{2, 3}, {10, -4}, {100, 23}, {-7, -8}}, 1, 1, 0, 0, {{0, {0}}} },
    { "Ground wire",
      "x0 is soldered to ground: it always reads 0, and anything written to it is thrown away. The old firmware forgot that. Step through it and watch x0 refuse the 5.",
      "Fix it so x2 = 5 - x1.",
      "Park the 5 in a real register (like x3), then sub x2, x3, x1.",
      "",
      (1u << SK_X0_ZERO) | (1u << SK_OPERAND_ORDER) | (1u << SK_IMMEDIATE),
      OPC_ALL, 8, 1, 1, 4, {1}, {2}, {{1}, {5}, {9}, {-3}}, 2, 2, 0,
      2, {{OPC_ADDIMM, {0, 0, 5}}, {OPC_SUB, {2, 0, 1}}} },
    { "Times four",
      "The multiplier is fried. All you have left is add and mv. Adding a number to itself doubles it.",
      "Make x2 = 4 x x1, using only add and mv.",
      "Double, then double again.",
      "",
      (1u << SK_ADD) | (1u << SK_ADD_AS_MULTIPLY),
      OPC_ADD | OPC_MOVE, 8, 1, 1, 4, {1}, {2}, {{3}, {-5}, {0}, {250}}, 2, 2, 0, 0, {{0, {0}}} },
    { "Crossed wires",
      "x1 and x2 got swapped. A register forgets its old value the moment you write to it, so park one value somewhere safe first.",
      "Swap x1 and x2.",
      "mv x3, x1 saves x1 before you overwrite it.",
      "Bonus: swap without touching any other register. add and sub can undo each other.",
      (1u << SK_REG_WRITE) | (1u << SK_TEMP_REGISTER) | (1u << SK_OPERAND_ORDER),
      OPC_ALL, 8, 2, 2, 4, {1, 2}, {1, 2}, {{1, 2}, {7, -3}, {0, 42}, {-100, 100}}, 3, 3,
      (1u << 1) | (1u << 2), 0, {{0, {0}}} },
};
#define NPUZ ((u32)(sizeof k_puzzles / sizeof k_puzzles[0]))

typedef struct {
    u32  isa;
    u32  puzzle;
    u32  set;                 /* debugger's current input set */
    u32  status;              /* RUN_* */
    u32  nlines;
    Line line[MAX_LINES];
    u32  word[MAX_LINES];     /* encoded machine words */
    Cpu  cpu;
    u32  stars[MAX_PUZZLES];  /* RES_* masks, best ever */
    u32  last_result, last_cycles;
    char msg[160];
    /* telemetry */
    u32   now_ms, log_n, log_muted;
    Event log[LOG_CAP];
    float mastery[SK_COUNT];
} Machine;

static Machine g_machine;
static char g_text[512];      /* scratch: strings handed to JS */
static char g_json[24576];    /* scratch: export_json output */

static const char *const k_skill_names[SK_COUNT] = {
    "reg_write", "immediate", "add", "operand_order", "x0_zero", "add_as_multiply", "temp_register"
};
static const char *const k_ev_names[EV_COUNT] = {
    "none", "puzzle_open", "edit_add", "edit_change", "edit_delete", "step", "run", "reset",
    "check_pass", "check_fail", "hint_used", "star_earned", "intro_skipped"
};
/* BKT constants (fixed for now; a difficulty system can tune them later). */
#define BKT_INIT  0.20f
#define BKT_LEARN 0.15f
#define BKT_SLIP  0.10f
#define BKT_GUESS 0.20f

static const Puzzle *cur(void) { return &k_puzzles[g_machine.puzzle]; }
static const IsaOp *op_info(u32 op) { return isa_op(g_machine.isa, op); }
static Buf tbuf(void) { return buf_init(g_text, sizeof g_text); }
static u32 tstr(const char *s) { Buf b = tbuf(); buf_s(&b, s); return b.n; }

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
void puzzle_select(u32 i) {
    g_machine.puzzle = i < NPUZ ? i : 0;
    g_machine.last_result = 0;
    g_machine.msg[0] = 0;
    prog_load_start();
    log_event(EV_PUZZLE_OPEN, (i32)g_machine.puzzle, 0);
}
u32 puzzle_title(u32 i) { return tstr(k_puzzles[i < NPUZ ? i : 0].title); }
u32 puzzle_intro(void) { return tstr(cur()->intro); }
u32 puzzle_goal(void) { return tstr(cur()->goal); }
u32 puzzle_hint(void) { return tstr(cur()->hint); }
u32 puzzle_bonus(void) { return tstr(cur()->bonus); }
u32 puzzle_nsets(void) { return cur()->nsets; }
u32 puzzle_par_lines(void) { return cur()->par_lines; }
u32 puzzle_par_cycles(void) { return cur()->par_cycles; }
u32 stars_get(u32 i) { return i < MAX_PUZZLES ? g_machine.stars[i] : 0; }
void stars_set(u32 i, u32 m) { if (i < MAX_PUZZLES) g_machine.stars[i] = m & 15u; }

/* Expected output values for a given input set. ISA-neutral. */
static void puzzle_expect(u32 p, const i32 *in, u32 *out) {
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
static i32 clampi(i32 v, i32 lo, i32 hi) { return v < lo ? lo : v > hi ? hi : v; }

static void encode_line(u32 i) { g_machine.word[i] = isa_encode(g_machine.isa, &g_machine.line[i]); }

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

static void edited(void) { dbg_reset(g_machine.set); }

u32 prog_len(void) { return g_machine.nlines; }
u32 prog_max(void) { return MAX_LINES; }
u32 prog_op(u32 i) { return i < g_machine.nlines ? g_machine.line[i].op : 0; }
i32 prog_arg(u32 i, u32 k) { return (i < g_machine.nlines && k < MAX_ARGS) ? g_machine.line[i].arg[k] : 0; }

u32 prog_insert(u32 at, u32 op) {
    if (g_machine.nlines >= MAX_LINES || !pal_allowed(op)) return 0;
    if (at > g_machine.nlines) at = g_machine.nlines;
    for (u32 i = g_machine.nlines; i > at; --i) {
        g_machine.line[i] = g_machine.line[i - 1];
        g_machine.word[i] = g_machine.word[i - 1];
    }
    line_defaults(&g_machine.line[at], op);
    encode_line(at);
    g_machine.nlines++;
    edited();
    log_event(EV_EDIT_ADD, (i32)at, (i32)op);
    return 1;
}

u32 prog_set_op(u32 i, u32 op) {
    if (i >= g_machine.nlines || !pal_allowed(op)) return 0;
    Line old = g_machine.line[i];
    const IsaOp *a = op_info(old.op), *b = op_info(op);
    Line *l = &g_machine.line[i];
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
    if (i >= g_machine.nlines || k >= op_info(g_machine.line[i].op)->nargs) return 0;
    g_machine.line[i].arg[k] = clamp_arg(g_machine.line[i].op, k, v);
    encode_line(i);
    edited();
    log_event(EV_EDIT_CHANGE, (i32)i, -1 - (i32)k);
    return 1;
}

u32 prog_delete(u32 i) {
    if (i >= g_machine.nlines) return 0;
    for (u32 j = i; j + 1 < g_machine.nlines; ++j) {
        g_machine.line[j] = g_machine.line[j + 1];
        g_machine.word[j] = g_machine.word[j + 1];
    }
    g_machine.nlines--;
    edited();
    log_event(EV_EDIT_DELETE, (i32)i, 0);
    return 1;
}

u32 prog_move(u32 i, i32 dir) {
    u32 j = (u32)((i32)i + (dir < 0 ? -1 : 1));
    if (i >= g_machine.nlines || j >= g_machine.nlines) return 0;
    Line t = g_machine.line[i]; g_machine.line[i] = g_machine.line[j]; g_machine.line[j] = t;
    u32 w = g_machine.word[i]; g_machine.word[i] = g_machine.word[j]; g_machine.word[j] = w;
    edited();
    log_event(EV_EDIT_CHANGE, (i32)i, dir < 0 ? -10 : -11);
    return 1;
}

void prog_clear(void) { g_machine.nlines = 0; edited(); }

void prog_load_start(void) {
    const Puzzle *p = cur();
    g_machine.nlines = 0;
    for (u32 s = 0; s < p->nstart; ++s) {
        for (u32 op = 0; op < pal_count(); ++op) {
            if (op_info(op)->cls != p->start[s].cls) continue;
            Line *l = &g_machine.line[g_machine.nlines];
            line_defaults(l, op);
            for (u32 k = 0; k < MAX_ARGS; ++k) l->arg[k] = clamp_arg(op, k, p->start[s].arg[k]);
            encode_line(g_machine.nlines);
            g_machine.nlines++;
            break;
        }
    }
    g_machine.set = 0;
    edited();
}

/* Source text exactly as the player built it (pseudo-ops included). */
u32 line_text(u32 i) {
    Buf b = tbuf();
    if (i >= g_machine.nlines) return 0;
    const Line *l = &g_machine.line[i];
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
    if (i >= g_machine.nlines) return 0;
    isa_disasm(g_machine.isa, g_machine.word[i], &b);
    return b.n;
}
u32 line_word(u32 i) { return i < g_machine.nlines ? g_machine.word[i] : 0; }

/* ---------- debugger ---------- */
static void cpu_load(u32 set) {
    const Puzzle *p = cur();
    Cpu *c = &g_machine.cpu;
    for (u32 r = 0; r < MAX_REGS; ++r) c->x[r] = 0;
    c->pc = c->cycles = c->changed = c->discarded = c->written = 0;
    if (set < p->nsets)
        for (u32 k = 0; k < p->nin; ++k) c->x[p->in_reg[k]] = (u32)p->in[set][k];
}

static u32 cpu_step(void) {
    Cpu *c = &g_machine.cpu;
    if (c->pc >= g_machine.nlines) return RUN_DONE;
    if (isa_execute(g_machine.isa, c, g_machine.word[c->pc]) != EXEC_OK) return RUN_ERROR;
    return c->pc >= g_machine.nlines ? RUN_DONE : RUN_READY;
}

u32 reg_count(void) { return cur()->nregs; }
u32 reg_name(u32 r) { return tstr(isa_reg_name(g_machine.isa, r)); }
u32 reg_value(u32 r) { return r < MAX_REGS ? g_machine.cpu.x[r] : 0; }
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
    puzzle_expect(g_machine.puzzle, g_machine.set < p->nsets ? p->in[g_machine.set] : none, want);
    for (u32 k = 0; k < p->nout; ++k) if (p->out_reg[k] == r) return want[k];
    return 0;
}
u32 reg_changed(void) { return g_machine.cpu.changed; }
u32 reg_discarded(void) { return g_machine.cpu.discarded; }

void dbg_reset(u32 set) {
    g_machine.set = set < cur()->nsets ? set : 0;
    cpu_load(g_machine.set);
    g_machine.status = g_machine.nlines ? RUN_READY : RUN_DONE;
}
u32 dbg_step(void) {
    if (g_machine.status == RUN_READY) {
        u32 pc = g_machine.cpu.pc;
        g_machine.status = cpu_step();
        log_event(EV_STEP, (i32)pc, (i32)g_machine.status);
    }
    return g_machine.status;
}
u32 dbg_status(void) { return g_machine.status; }
u32 dbg_set(void) { return g_machine.set; }
u32 dbg_pc(void) { return g_machine.cpu.pc; }
u32 dbg_cycles(void) { return g_machine.cpu.cycles; }

/* ---------- grading ---------- */
u32 check(void) {
    const Puzzle *p = cur();
    Cpu saved = g_machine.cpu;
    Buf m = buf_init(g_machine.msg, sizeof g_machine.msg);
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
            u32 r = p->out_reg[k], got = g_machine.cpu.x[r];
            if (got == want[k]) continue;
            ok = 0;
            fail_set = s;
            buf_s(&m, "Test "); buf_i(&m, (i32)s + 1); buf_s(&m, " of "); buf_i(&m, (i32)p->nsets);
            buf_s(&m, ": "); buf_s(&m, isa_reg_name(g_machine.isa, r)); buf_s(&m, " should be ");
            buf_i(&m, (i32)want[k]); buf_s(&m, " but is "); buf_i(&m, (i32)got); buf_s(&m, ".");
            break;
        }
        if (g_machine.cpu.cycles > maxc) maxc = g_machine.cpu.cycles;
        written |= g_machine.cpu.written;
    }
    u32 res = 0;
    if (ok) {
        res = RES_WORKS;
        res |= (g_machine.nlines <= p->par_lines) ? RES_LINES : 0;
        res |= (maxc <= p->par_cycles) ? RES_CYCLES : 0;
        res |= (p->bonus_mask && (written & ~p->bonus_mask) == 0) ? RES_BONUS : 0;
        if (p->nsets == 1) buf_s(&m, "Test passes. ");
        else { buf_s(&m, "All "); buf_i(&m, (i32)p->nsets); buf_s(&m, " tests pass. "); }
        buf_i(&m, (i32)g_machine.nlines); buf_s(&m, g_machine.nlines == 1 ? " instruction" : " instructions");
        buf_s(&m, " (best "); buf_i(&m, (i32)p->par_lines); buf_s(&m, "), ");
        buf_i(&m, (i32)maxc); buf_s(&m, maxc == 1 ? " cycle" : " cycles");
        buf_s(&m, " (best "); buf_i(&m, (i32)p->par_cycles); buf_s(&m, ").");
    }
    u32 earned = res & ~g_machine.stars[g_machine.puzzle];
    if (ok) log_event(EV_CHECK_PASS, (i32)res, (i32)g_machine.nlines);
    else    log_event(EV_CHECK_FAIL, (i32)fail_set, (i32)g_machine.nlines);
    if (earned) log_event(EV_STAR_EARNED, (i32)earned, (i32)res);
    for (u32 s = 0; s < SK_COUNT; ++s)
        if (p->skills & (1u << s)) g_machine.mastery[s] = bkt_update(g_machine.mastery[s], ok);
    g_machine.stars[g_machine.puzzle] |= res;
    g_machine.last_result = res;
    g_machine.last_cycles = maxc;
    g_machine.cpu = saved;
    return res;
}
u32 check_msg(void) { return tstr(g_machine.msg); }
u32 check_cycles(void) { return g_machine.last_cycles; }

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
