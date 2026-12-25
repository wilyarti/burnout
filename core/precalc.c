/* BURNOUT: Pre-Calculus & Y9-11 Algebra Exact-Math Solver (Freestanding C99 -> WASM)
 * Zero floats, zero heap allocations, 100% exact 64-bit integer & rational arithmetic.
 * Exports structured math markup (\frac{}{}, ^{}, _{}, \cases{;}, \cdot, \theta, \to)
 * rendered natively to 2D textbook MathML in web/precalc.js.
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause */

#include <stdint.h>
#include <stddef.h>

#if defined(__wasm__)
#define EXPORT __attribute__((visibility("default")))
#else
#define EXPORT
#endif

/* ---- Exact Rational Arithmetic (zero IEEE-754 float drift) ---- */
typedef struct {
    int64_t num;
    int64_t den; /* always > 0 */
} rat_t;

static int64_t i64_abs(int64_t x) { return x < 0 ? -x : x; }

static int64_t i64_gcd(int64_t a, int64_t b) {
    a = i64_abs(a);
    b = i64_abs(b);
    while (b != 0) {
        int64_t t = a % b;
        a = b;
        b = t;
    }
    return a == 0 ? 1 : a;
}

static rat_t rat_make(int64_t n, int64_t d) {
    if (d == 0) {
        rat_t z = {0, 1};
        return z;
    }
    if (d < 0) { n = -n; d = -d; }
    int64_t g = i64_gcd(n, d);
    rat_t r = { n / g, d / g };
    return r;
}

static int rat_eq(rat_t a, rat_t b) {
    return a.num == b.num && a.den == b.den;
}

/* ---- Deterministic xorshift32 PRNG ---- */
static uint32_t g_rng = 0x9E3779B9u;

static uint32_t rng_next(void) {
    uint32_t x = g_rng;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    g_rng = x;
    return x;
}

static int32_t rng_range(int32_t lo, int32_t hi) {
    if (hi <= lo) return lo;
    uint32_t span = (uint32_t)(hi - lo + 1);
    return lo + (int32_t)(rng_next() % span);
}

static int32_t rng_nonzero(int32_t lo, int32_t hi) {
    for (int i = 0; i < 32; i++) {
        int32_t v = rng_range(lo, hi);
        if (v != 0) return v;
    }
    return 1;
}

/* ---- Minimal String Builder (no libc) ---- */
typedef struct {
    char *buf;
    size_t cap;
    size_t len;
} sb_t;

static void sb_init(sb_t *s, char *buf, size_t cap) {
    s->buf = buf;
    s->cap = cap;
    s->len = 0;
    if (cap > 0) buf[0] = '\0';
}

static void sb_putc(sb_t *s, char c) {
    if (s->len + 1 < s->cap) {
        s->buf[s->len++] = c;
        s->buf[s->len] = '\0';
    }
}

static void sb_puts(sb_t *s, const char *str) {
    while (*str) sb_putc(s, *str++);
}

static void sb_i64(sb_t *s, int64_t v) {
    char tmp[32];
    int n = 0;
    uint64_t u;
    if (v < 0) {
        sb_putc(s, '-');
        u = (uint64_t)(-(v + 1)) + 1u;
    } else {
        u = (uint64_t)v;
    }
    if (u == 0) { sb_putc(s, '0'); return; }
    while (u > 0 && n < 30) {
        tmp[n++] = (char)('0' + (u % 10u));
        u /= 10u;
    }
    while (n > 0) sb_putc(s, tmp[--n]);
}

/* Plain ASCII rational (for g_answer checking) */
static void sb_rat_plain(sb_t *s, rat_t r) {
    sb_i64(s, r.num);
    if (r.den != 1) {
        sb_putc(s, '/');
        sb_i64(s, r.den);
    }
}

/* Stacked MathML rational markup: -\frac{3}{4} or 5 */
static void sb_rat_math(sb_t *s, rat_t r) {
    if (r.den == 1) {
        sb_i64(s, r.num);
        return;
    }
    if (r.num < 0) sb_putc(s, '-');
    sb_puts(s, "\\frac{");
    sb_i64(s, i64_abs(r.num));
    sb_puts(s, "}{");
    sb_i64(s, r.den);
    sb_putc(s, '}');
}

/* Format signed term like " + 5" or " - 3" (omits 0) */
static void sb_const_term(sb_t *s, int64_t c) {
    if (c == 0) return;
    if (c > 0) { sb_puts(s, " + "); sb_i64(s, c); }
    else       { sb_puts(s, " - "); sb_i64(s, -c); }
}

/* Format leading linear term like "3x", "-x", "x" */
static void sb_lin_lead(sb_t *s, int64_t a, const char *var) {
    if (a == -1) { sb_putc(s, '-'); sb_puts(s, var); }
    else if (a == 1) { sb_puts(s, var); }
    else { sb_i64(s, a); sb_puts(s, var); }
}

/* Format middle linear term like " + 3y", " - y", " + y" */
static void sb_lin_mid(sb_t *s, int64_t a, const char *var) {
    if (a == 0) return;
    if (a > 0) sb_puts(s, " + ");
    else       sb_puts(s, " - ");
    int64_t mag = i64_abs(a);
    if (mag != 1) sb_i64(s, mag);
    sb_puts(s, var);
}

/* ---- Static WASM State ---- */
static char g_prompt[512];
static char g_formula[512];
static char g_hint[768];
static char g_answer[128];
static char g_input[128];

static int32_t g_ans_count = 1; /* 1 for single rational, 2 for quadratic root pair */
static rat_t   g_ans1 = {0, 1};
static rat_t   g_ans2 = {0, 1};

/* Graph metadata: kind 0=none, 1=line(x1,y1,x2,y2), 2=two_lines(a1,b1,c1,a2,b2,c2,ix,iy), 3=tri(opp,adj,hyp,ask_mode) */
static int32_t g_graph_kind = 0;
static int32_t g_graph_p[8] = {0};

/* ---- Exact Input Parser (integers, fractions a/b, terminating decimals -1.25) ---- */
static const char *skip_ws(const char *p, const char *end) {
    while (p < end && (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n')) p++;
    return p;
}

static int parse_rat_token(const char **pp, const char *end, rat_t *out) {
    const char *p = skip_ws(*pp, end);
    if (p >= end) return 0;

    int sign = 1;
    if (*p == '-') { sign = -1; p++; }
    else if (*p == '+') { p++; }
    p = skip_ws(p, end);
    if (p >= end) return 0;

    int64_t whole = 0;
    int digits = 0;
    while (p < end && *p >= '0' && *p <= '9') {
        if (whole > 1000000000000LL) return 0;
        whole = whole * 10 + (*p - '0');
        digits++;
        p++;
    }

    if (p < end && *p == '.') {
        p++;
        int64_t frac = 0;
        int64_t scale = 1;
        int fdigits = 0;
        while (p < end && *p >= '0' && *p <= '9') {
            if (scale > 1000000000LL) return 0;
            frac = frac * 10 + (*p - '0');
            scale *= 10;
            fdigits++;
            p++;
        }
        if (digits == 0 && fdigits == 0) return 0;
        *out = rat_make(sign * (whole * scale + frac), scale);
        *pp = p;
        return 1;
    }

    if (digits == 0) return 0;
    p = skip_ws(p, end);
    if (p < end && *p == '/') {
        p++;
        p = skip_ws(p, end);
        int dsign = 1;
        if (p < end && *p == '-') { dsign = -1; p++; }
        else if (p < end && *p == '+') { p++; }
        int64_t den = 0;
        int ddigits = 0;
        while (p < end && *p >= '0' && *p <= '9') {
            if (den > 1000000000000LL) return 0;
            den = den * 10 + (*p - '0');
            ddigits++;
            p++;
        }
        if (ddigits == 0 || den == 0) return 0;
        *out = rat_make(sign * whole, dsign * den);
        *pp = p;
        return 1;
    }

    *out = rat_make(sign * whole, 1);
    *pp = p;
    return 1;
}

/* ---- Generators (0..5) ---- */

/* 0: Linear Equations (Y9-11: integer & exact rational solutions, variables both sides / brackets) */
static void gen_linear(uint32_t level) {
    sb_t pr, fm, hi, an;
    sb_init(&pr, g_prompt, sizeof(g_prompt));
    sb_init(&fm, g_formula, sizeof(g_formula));
    sb_init(&hi, g_hint, sizeof(g_hint));
    sb_init(&an, g_answer, sizeof(g_answer));

    if (level == 0) {
        int64_t x = rng_range(-9, 9);
        int64_t a = rng_nonzero(-7, 8);
        int64_t c = rng_nonzero(-6, 6);
        if (a == c) a += 2;
        int64_t b = rng_range(-15, 15);
        int64_t d = (a - c) * x + b;

        sb_puts(&pr, "Solve for x:");

        sb_lin_lead(&fm, a, "x");
        sb_const_term(&fm, b);
        sb_puts(&fm, " = ");
        sb_lin_lead(&fm, c, "x");
        sb_const_term(&fm, d);

        sb_puts(&hi, "Collect x terms: | ");
        sb_lin_lead(&hi, a - c, "x");
        sb_puts(&hi, " = ");
        sb_i64(&hi, d - b);
        sb_puts(&hi, "\nDivide both sides: | x = \\frac{");
        sb_i64(&hi, d - b);
        sb_puts(&hi, "}{");
        sb_i64(&hi, a - c);
        sb_puts(&hi, "} = ");
        sb_i64(&hi, x);

        g_ans_count = 1;
        g_ans1 = rat_make(x, 1);
    } else {
        int64_t a = rng_nonzero(-5, 6);
        if (a == 1 || a == -1) a = 3;
        int64_t b = rng_nonzero(-4, 5);
        int64_t c = rng_nonzero(-7, 7);
        int64_t d = rng_range(-6, 6);
        int64_t coef = a * b - d;
        if (coef == 0) { d += 2; coef = a * b - d; }
        int64_t e = rng_range(-18, 18);
        rat_t x = rat_make(e - a * c, coef);

        sb_puts(&pr, "Solve for exact x (integer, fraction, or terminating decimal):");

        sb_i64(&fm, a);
        sb_putc(&fm, '(');
        sb_lin_lead(&fm, b, "x");
        sb_const_term(&fm, c);
        sb_puts(&fm, ") = ");
        if (d != 0) {
            sb_lin_lead(&fm, d, "x");
            sb_const_term(&fm, e);
        } else {
            sb_i64(&fm, e);
        }

        sb_puts(&hi, "Expand brackets: | ");
        sb_lin_lead(&hi, a * b, "x");
        sb_const_term(&hi, a * c);
        sb_puts(&hi, " = ");
        if (d != 0) { sb_lin_lead(&hi, d, "x"); sb_const_term(&hi, e); }
        else { sb_i64(&hi, e); }
        sb_puts(&hi, "\nIsolate x: | ");
        sb_lin_lead(&hi, coef, "x");
        sb_puts(&hi, " = ");
        sb_i64(&hi, e - a * c);
        sb_puts(&hi, "\nExact solution: | x = \\frac{");
        sb_i64(&hi, e - a * c);
        sb_puts(&hi, "}{");
        sb_i64(&hi, coef);
        sb_puts(&hi, "} = ");
        sb_rat_math(&hi, x);

        g_ans_count = 1;
        g_ans1 = x;
    }
    sb_rat_plain(&an, g_ans1);
}

/* 1: Quadratics & Factoring (monic & non-monic, answer-first exact roots) */
static void gen_quadratic(uint32_t level) {
    sb_t pr, fm, hi, an;
    sb_init(&pr, g_prompt, sizeof(g_prompt));
    sb_init(&fm, g_formula, sizeof(g_formula));
    sb_init(&hi, g_hint, sizeof(g_hint));
    sb_init(&an, g_answer, sizeof(g_answer));

    int64_t r1 = rng_range(-8, 8);
    int64_t r2 = rng_range(-8, 8);
    while (r2 == r1) r2 = rng_range(-8, 8);

    if (level < 2) {
        int64_t b = -(r1 + r2);
        int64_t c = r1 * r2;

        sb_puts(&pr, "Find both roots (comma-separated, e.g. -2, 5):");

        sb_puts(&fm, "x^{2}");
        sb_lin_mid(&fm, b, "x");
        sb_const_term(&fm, c);
        sb_puts(&fm, " = 0");

        sb_puts(&hi, "Factorise: | (x");
        sb_const_term(&hi, -r1);
        sb_puts(&hi, ")(x");
        sb_const_term(&hi, -r2);
        sb_puts(&hi, ") = 0\nNull Factor Law: | x = ");
        sb_i64(&hi, r1);
        sb_puts(&hi, ",  x = ");
        sb_i64(&hi, r2);

        g_ans_count = 2;
        g_ans1 = rat_make(r1, 1);
        g_ans2 = rat_make(r2, 1);
    } else {
        int64_t p = rng_range(2, 5);
        int64_t q = rng_nonzero(-7, 7);
        rat_t rr1 = rat_make(q, p);
        if (rr1.den == 1 && rr1.num == r2) q += 1;
        rr1 = rat_make(q, p);
        int64_t a = p;
        int64_t b = -(p * r2 + q);
        int64_t c = q * r2;

        sb_puts(&pr, "Find both exact roots (e.g. 3/2, -4):");

        sb_i64(&fm, a);
        sb_puts(&fm, "x^{2}");
        sb_lin_mid(&fm, b, "x");
        sb_const_term(&fm, c);
        sb_puts(&fm, " = 0");

        sb_puts(&hi, "Factorise: | (");
        sb_i64(&hi, p);
        sb_puts(&hi, "x");
        sb_const_term(&hi, -q);
        sb_puts(&hi, ")(x");
        sb_const_term(&hi, -r2);
        sb_puts(&hi, ") = 0\nNull Factor Law: | x = ");
        sb_rat_math(&hi, rr1);
        sb_puts(&hi, ",  x = ");
        sb_i64(&hi, r2);

        g_ans_count = 2;
        g_ans1 = rr1;
        g_ans2 = rat_make(r2, 1);
    }
    sb_rat_plain(&an, g_ans1);
    sb_puts(&an, ", ");
    sb_rat_plain(&an, g_ans2);
}

/* 2: Coordinate Geometry — Gradient & y-Intercept (with live Cartesian graph!) */
static void gen_linear_graph(uint32_t level) {
    sb_t pr, fm, hi, an;
    sb_init(&pr, g_prompt, sizeof(g_prompt));
    sb_init(&fm, g_formula, sizeof(g_formula));
    sb_init(&hi, g_hint, sizeof(g_hint));
    sb_init(&an, g_answer, sizeof(g_answer));

    int64_t x1 = rng_range(-5, 3);
    int64_t dx = rng_range(1, 5);
    int64_t x2 = x1 + dx;
    int64_t y1 = rng_range(-6, 6);
    int64_t y2 = rng_range(-6, 6);
    if (y2 == y1) y2 += 2;

    rat_t m = rat_make(y2 - y1, x2 - x1);
    rat_t c = rat_make(y1 * (x2 - x1) - (y2 - y1) * x1, x2 - x1);

    g_graph_kind = 1;
    g_graph_p[0] = (int32_t)x1;
    g_graph_p[1] = (int32_t)y1;
    g_graph_p[2] = (int32_t)x2;
    g_graph_p[3] = (int32_t)y2;

    if (level == 0) {
        sb_puts(&pr, "Find the exact gradient m of the line through P1 and P2:");

        sb_puts(&fm, "P_{1}("); sb_i64(&fm, x1); sb_puts(&fm, ", "); sb_i64(&fm, y1);
        sb_puts(&fm, "),  P_{2}("); sb_i64(&fm, x2); sb_puts(&fm, ", "); sb_i64(&fm, y2);
        sb_puts(&fm, ")  \\to  m = ?");

        sb_puts(&hi, "Gradient formula: | m = \\frac{y_{2} - y_{1}}{x_{2} - x_{1}} = \\frac{");
        sb_i64(&hi, y2 - y1); sb_puts(&hi, "}{"); sb_i64(&hi, x2 - x1);
        sb_puts(&hi, "} = "); sb_rat_math(&hi, m);

        g_ans_count = 1;
        g_ans1 = m;
    } else {
        sb_puts(&pr, "Find the exact y-intercept c of the line y = mx + c through P1 and P2:");

        sb_puts(&fm, "P_{1}("); sb_i64(&fm, x1); sb_puts(&fm, ", "); sb_i64(&fm, y1);
        sb_puts(&fm, "),  P_{2}("); sb_i64(&fm, x2); sb_puts(&fm, ", "); sb_i64(&fm, y2);
        sb_puts(&fm, ")  \\to  c = ?");

        sb_puts(&hi, "Gradient: | m = \\frac{");
        sb_i64(&hi, y2 - y1); sb_puts(&hi, "}{"); sb_i64(&hi, x2 - x1);
        sb_puts(&hi, "} = "); sb_rat_math(&hi, m);
        sb_puts(&hi, "\nSubstitute P1 into y = mx + c: | c = y_{1} - m \\cdot x_{1} = ");
        sb_rat_math(&hi, c);

        g_ans_count = 1;
        g_ans1 = c;
    }
    sb_rat_plain(&an, g_ans1);
}

/* 3: Index Laws & Exponential Equations */
static void gen_indices(uint32_t level) {
    sb_t pr, fm, hi, an;
    sb_init(&pr, g_prompt, sizeof(g_prompt));
    sb_init(&fm, g_formula, sizeof(g_formula));
    sb_init(&hi, g_hint, sizeof(g_hint));
    sb_init(&an, g_answer, sizeof(g_answer));

    if (level == 0) {
        int64_t m = rng_range(-5, 9);
        int64_t n = rng_range(-4, 8);
        int64_t k = rng_range(-6, 7);
        int64_t res = m + n - k;

        sb_puts(&pr, "Simplify to a single power and enter the exponent p:");

        sb_puts(&fm, "\\frac{x^{"); sb_i64(&fm, m);
        sb_puts(&fm, "} \\cdot x^{"); sb_i64(&fm, n);
        sb_puts(&fm, "}}{x^{"); sb_i64(&fm, k);
        sb_puts(&fm, "}} = x^{p}");

        sb_puts(&hi, "Combine exponents: | p = ");
        sb_i64(&hi, m); sb_puts(&hi, " + ("); sb_i64(&hi, n);
        sb_puts(&hi, ") - ("); sb_i64(&hi, k); sb_puts(&hi, ") = ");
        sb_i64(&hi, res);

        g_ans_count = 1;
        g_ans1 = rat_make(res, 1);
    } else {
        int64_t a = rng_range(2, 5);
        int64_t b = rng_range(-7, 7);
        int64_t mult = (level >= 2) ? rng_range(2, 3) : 1;
        int64_t rhs_exp = rng_range(-4, 6);
        int64_t target = mult * rhs_exp;
        rat_t x = rat_make(target - b, a);

        sb_puts(&pr, "Solve the exponential equation for exact x:");

        sb_puts(&fm, "2^{");
        sb_lin_lead(&fm, a, "x");
        sb_const_term(&fm, b);
        sb_puts(&fm, "} = ");
        sb_i64(&fm, mult == 1 ? 2 : (mult == 2 ? 4 : 8));
        sb_puts(&fm, "^{");
        sb_i64(&fm, rhs_exp);
        sb_putc(&fm, '}');

        sb_puts(&hi, "Rewrite in base 2: | 2^{");
        sb_lin_lead(&hi, a, "x");
        sb_const_term(&hi, b);
        sb_puts(&hi, "} = 2^{");
        sb_i64(&hi, target);
        sb_puts(&hi, "}\nEquate exponents: | ");
        sb_lin_lead(&hi, a, "x");
        sb_const_term(&hi, b);
        sb_puts(&hi, " = ");
        sb_i64(&hi, target);
        sb_puts(&hi, "  \\to  x = ");
        sb_rat_math(&hi, x);

        g_ans_count = 1;
        g_ans1 = x;
    }
    sb_rat_plain(&an, g_ans1);
}

/* 4: Simultaneous Linear Equations (2x2 exact integer intersection + live graph!) */
static void gen_simultaneous(uint32_t level) {
    sb_t pr, fm, hi, an;
    sb_init(&pr, g_prompt, sizeof(g_prompt));
    sb_init(&fm, g_formula, sizeof(g_formula));
    sb_init(&hi, g_hint, sizeof(g_hint));
    sb_init(&an, g_answer, sizeof(g_answer));

    int64_t ix = rng_range(-5, 5);
    int64_t iy = rng_range(-5, 5);
    int64_t a1 = rng_nonzero(-4, 4);
    int64_t b1 = rng_nonzero(-4, 4);
    int64_t a2 = rng_nonzero(-4, 4);
    int64_t b2 = rng_nonzero(-4, 4);
    if (a1 * b2 - a2 * b1 == 0) b2 = (b2 >= 0) ? -b2 - 1 : -b2 + 1;

    int64_t c1 = a1 * ix + b1 * iy;
    int64_t c2 = a2 * ix + b2 * iy;

    g_graph_kind = 2;
    g_graph_p[0] = (int32_t)a1; g_graph_p[1] = (int32_t)b1; g_graph_p[2] = (int32_t)c1;
    g_graph_p[3] = (int32_t)a2; g_graph_p[4] = (int32_t)b2; g_graph_p[5] = (int32_t)c2;
    g_graph_p[6] = (int32_t)ix; g_graph_p[7] = (int32_t)iy;

    int ask_y = (level >= 1 && (rng_next() & 1u));
    sb_puts(&pr, ask_y ? "Solve the simultaneous system and enter y:"
                       : "Solve the simultaneous system and enter x:");

    sb_puts(&fm, "\\cases{");
    sb_lin_lead(&fm, a1, "x");
    sb_lin_mid(&fm, b1, "y");
    sb_puts(&fm, " = ");
    sb_i64(&fm, c1);
    sb_puts(&fm, "; ");
    sb_lin_lead(&fm, a2, "x");
    sb_lin_mid(&fm, b2, "y");
    sb_puts(&fm, " = ");
    sb_i64(&fm, c2);
    sb_putc(&fm, '}');

    sb_puts(&hi, "Intersection point: | (x, y) = (");
    sb_i64(&hi, ix); sb_puts(&hi, ", "); sb_i64(&hi, iy);
    sb_puts(&hi, ")\nVerify eq. (1): | ");
    sb_i64(&hi, a1); sb_puts(&hi, "("); sb_i64(&hi, ix); sb_puts(&hi, ") + ");
    sb_i64(&hi, b1); sb_puts(&hi, "("); sb_i64(&hi, iy); sb_puts(&hi, ") = ");
    sb_i64(&hi, c1);

    g_ans_count = 1;
    g_ans1 = rat_make(ask_y ? iy : ix, 1);
    sb_rat_plain(&an, g_ans1);
}

/* 5: Pythagoras & Exact Right-Triangle Trig Ratios (with live triangle canvas!) */
static void gen_trig_pythag(uint32_t level) {
    static const int32_t TRIPLES[5][3] = {
        {3, 4, 5}, {5, 12, 13}, {8, 15, 17}, {7, 24, 25}, {20, 21, 29}
    };
    sb_t pr, fm, hi, an;
    sb_init(&pr, g_prompt, sizeof(g_prompt));
    sb_init(&fm, g_formula, sizeof(g_formula));
    sb_init(&hi, g_hint, sizeof(g_hint));
    sb_init(&an, g_answer, sizeof(g_answer));

    uint32_t idx = rng_next() % (level == 0 ? 3u : 5u);
    int32_t scale = (level == 0) ? rng_range(1, 3) : rng_range(1, 2);
    int32_t opp = TRIPLES[idx][0] * scale;
    int32_t adj = TRIPLES[idx][1] * scale;
    int32_t hyp = TRIPLES[idx][2] * scale;
    if (rng_next() & 1u) { int32_t t = opp; opp = adj; adj = t; }

    g_graph_kind = 3;
    g_graph_p[0] = opp;
    g_graph_p[1] = adj;
    g_graph_p[2] = hyp;

    if (level == 0) {
        g_graph_p[3] = 0;
        sb_puts(&pr, "Find the exact hypotenuse h of the right triangle:");

        sb_puts(&fm, "h = \\sqrt{");
        sb_i64(&fm, opp); sb_puts(&fm, "^{2} + ");
        sb_i64(&fm, adj); sb_puts(&fm, "^{2}}");

        sb_puts(&hi, "Pythagoras: | h^{2} = ");
        sb_i64(&hi, opp); sb_puts(&hi, "^{2} + "); sb_i64(&hi, adj);
        sb_puts(&hi, "^{2} = "); sb_i64(&hi, (int64_t)opp * opp + (int64_t)adj * adj);
        sb_puts(&hi, "\nTake exact root: | h = \\sqrt{");
        sb_i64(&hi, (int64_t)opp * opp + (int64_t)adj * adj);
        sb_puts(&hi, "} = "); sb_i64(&hi, hyp);

        g_ans_count = 1;
        g_ans1 = rat_make(hyp, 1);
    } else {
        uint32_t fn = rng_next() % 3u; /* 0=sin, 1=cos, 2=tan */
        g_graph_p[3] = 1;
        rat_t ratio = (fn == 0) ? rat_make(opp, hyp)
                    : (fn == 1) ? rat_make(adj, hyp)
                                : rat_make(opp, adj);
        const char *fname = (fn == 0) ? "\\sin(\\theta)" : (fn == 1) ? "\\cos(\\theta)" : "\\tan(\\theta)";
        int32_t rnum = (fn == 0) ? opp : (fn == 1) ? adj : opp;
        int32_t rden = (fn == 0) ? hyp : (fn == 1) ? hyp : adj;

        sb_puts(&pr, "Given the right triangle legs, find the exact trigonometric fraction:");

        sb_puts(&fm, fname);
        sb_puts(&fm, " = ?   (a = "); sb_i64(&fm, opp);
        sb_puts(&fm, ",  b = "); sb_i64(&fm, adj);
        sb_putc(&fm, ')');

        sb_puts(&hi, "Find hypotenuse: | h = \\sqrt{");
        sb_i64(&hi, opp); sb_puts(&hi, "^{2} + "); sb_i64(&hi, adj);
        sb_puts(&hi, "^{2}} = "); sb_i64(&hi, hyp);
        sb_puts(&hi, "\nExact ratio: | "); sb_puts(&hi, fname);
        sb_puts(&hi, " = \\frac{"); sb_i64(&hi, rnum);
        sb_puts(&hi, "}{"); sb_i64(&hi, rden);
        sb_puts(&hi, "} = "); sb_rat_math(&hi, ratio);

        g_ans_count = 1;
        g_ans1 = ratio;
    }
    sb_rat_plain(&an, g_ans1);
}

/* ---- Exported WASM API ---- */
EXPORT void pc_generate(uint32_t topic, uint32_t level, uint32_t seed) {
    g_rng = seed ? seed : 0x51F15EEDu;
    g_graph_kind = 0;
    for (int i = 0; i < 8; i++) g_graph_p[i] = 0;

    switch (topic % 6u) {
        case 0: gen_linear(level); break;
        case 1: gen_quadratic(level); break;
        case 2: gen_linear_graph(level); break;
        case 3: gen_indices(level); break;
        case 4: gen_simultaneous(level); break;
        default: gen_trig_pythag(level); break;
    }
}

EXPORT int32_t pc_check_input(uint32_t len) {
    if (len >= sizeof(g_input)) len = (uint32_t)(sizeof(g_input) - 1);
    const char *p = g_input;
    const char *end = g_input + len;

    rat_t u1;
    if (!parse_rat_token(&p, end, &u1)) return 0;

    if (g_ans_count == 1) {
        p = skip_ws(p, end);
        if (p != end) return 0;
        return rat_eq(u1, g_ans1) ? 1 : 0;
    }

    p = skip_ws(p, end);
    if (p < end && (*p == ',' || *p == ';')) p++;
    rat_t u2;
    if (!parse_rat_token(&p, end, &u2)) return 0;
    p = skip_ws(p, end);
    if (p != end) return 0;

    if (rat_eq(u1, g_ans1) && rat_eq(u2, g_ans2)) return 1;
    if (rat_eq(u1, g_ans2) && rat_eq(u2, g_ans1)) return 1;
    return 0;
}

EXPORT uintptr_t pc_prompt_ptr(void)  { return (uintptr_t)g_prompt; }
EXPORT uintptr_t pc_formula_ptr(void) { return (uintptr_t)g_formula; }
EXPORT uintptr_t pc_hint_ptr(void)    { return (uintptr_t)g_hint; }
EXPORT uintptr_t pc_answer_ptr(void)  { return (uintptr_t)g_answer; }
EXPORT uintptr_t pc_input_ptr(void)   { return (uintptr_t)g_input; }
EXPORT int32_t   pc_graph_kind(void)  { return g_graph_kind; }
EXPORT int32_t   pc_graph_param(uint32_t idx) { return idx < 8u ? g_graph_p[idx] : 0; }
