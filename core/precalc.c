/* BURNOUT: Pre-Calculus & Y9-11 Algebra Exact-Math Solver & Proof-Step Verifier
 * Freestanding C99 -> WASM: zero floats, zero heap, 100% exact 64-bit rational arithmetic.
 * Includes a recursive-descent algebra lexer/parser to prove each `∴` derivation step.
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
    int32_t ok;  /* 1 = valid, 0 = div-by-zero / overflow / domain error */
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

static rat_t rat_err(void) {
    rat_t r = {0, 1, 0};
    return r;
}

static rat_t rat_make(int64_t n, int64_t d) {
    if (d == 0) return rat_err();
    if (d < 0) { n = -n; d = -d; }
    int64_t g = i64_gcd(n, d);
    rat_t r = { n / g, d / g, 1 };
    return r;
}

static int rat_eq(rat_t a, rat_t b) {
    return a.ok && b.ok && a.num == b.num && a.den == b.den;
}

static int i64_mul_safe(int64_t a, int64_t b, int64_t *out) {
    if (a == 0 || b == 0) { *out = 0; return 1; }
    int64_t aa = i64_abs(a);
    int64_t bb = i64_abs(b);
    if (aa > 1000000000000000LL / bb) return 0;
    *out = a * b;
    return 1;
}

static rat_t rat_add(rat_t a, rat_t b) {
    if (!a.ok || !b.ok) return rat_err();
    int64_t g = i64_gcd(a.den, b.den);
    int64_t ad = a.den / g;
    int64_t bd = b.den / g;
    int64_t t1, t2, den;
    if (!i64_mul_safe(a.num, bd, &t1) || !i64_mul_safe(b.num, ad, &t2) || !i64_mul_safe(ad, b.den, &den)) {
        return rat_err();
    }
    return rat_make(t1 + t2, den);
}

static rat_t rat_sub(rat_t a, rat_t b) {
    if (!a.ok || !b.ok) return rat_err();
    rat_t nb = { -b.num, b.den, b.ok };
    return rat_add(a, nb);
}

static rat_t rat_mul(rat_t a, rat_t b) {
    if (!a.ok || !b.ok) return rat_err();
    int64_t g1 = i64_gcd(a.num, b.den);
    int64_t g2 = i64_gcd(b.num, a.den);
    int64_t num, den;
    if (!i64_mul_safe(a.num / g1, b.num / g2, &num) || !i64_mul_safe(a.den / g2, b.den / g1, &den)) {
        return rat_err();
    }
    return rat_make(num, den);
}

static rat_t rat_div(rat_t a, rat_t b) {
    if (!a.ok || !b.ok || b.num == 0) return rat_err();
    rat_t inv = rat_make(b.den, b.num);
    return rat_mul(a, inv);
}

static rat_t rat_pow_int(rat_t base, int64_t exp) {
    if (!base.ok) return rat_err();
    if (exp == 0) return rat_make(1, 1);
    if (exp < -18 || exp > 18) return rat_err();
    if (exp < 0) {
        if (base.num == 0) return rat_err();
        base = rat_make(base.den, base.num);
        exp = -exp;
    }
    rat_t res = rat_make(1, 1);
    while (exp > 0) {
        if (exp & 1) res = rat_mul(res, base);
        if (!res.ok) return rat_err();
        exp >>= 1;
        if (exp > 0) {
            base = rat_mul(base, base);
            if (!base.ok) return rat_err();
        }
    }
    return res;
}

static int64_t i64_isqrt(int64_t n) {
    if (n < 0) return -1;
    if (n == 0) return 0;
    int64_t lo = 1, hi = n < 3037000499LL ? n : 3037000499LL;
    while (lo <= hi) {
        int64_t mid = lo + (hi - lo) / 2;
        int64_t sq = mid * mid;
        if (sq == n) return mid;
        if (sq < n) lo = mid + 1;
        else hi = mid - 1;
    }
    return -1;
}

static rat_t rat_sqrt_exact(rat_t a) {
    if (!a.ok || a.num < 0) return rat_err();
    int64_t sn = i64_isqrt(a.num);
    int64_t sd = i64_isqrt(a.den);
    if (sn < 0 || sd < 0) return rat_err();
    return rat_make(sn, sd);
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

static void sb_rat_plain(sb_t *s, rat_t r) {
    sb_i64(s, r.num);
    if (r.den != 1) {
        sb_putc(s, '/');
        sb_i64(s, r.den);
    }
}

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

static void sb_const_term(sb_t *s, int64_t c) {
    if (c == 0) return;
    if (c > 0) { sb_puts(s, " + "); sb_i64(s, c); }
    else       { sb_puts(s, " - "); sb_i64(s, -c); }
}

static void sb_lin_lead(sb_t *s, int64_t a, const char *var) {
    if (a == -1) { sb_putc(s, '-'); sb_puts(s, var); }
    else if (a == 1) { sb_puts(s, var); }
    else { sb_i64(s, a); sb_puts(s, var); }
}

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
static char g_step_in[256];
static char g_step_msg[256];

static uint32_t g_cur_topic = 0;
static uint32_t g_cur_level = 0;

static int32_t g_ans_count = 1;
static rat_t   g_ans1 = {0, 1, 1};
static rat_t   g_ans2 = {0, 1, 1};

/* Extra exact bindings for proof-step verification */
static rat_t g_aux_m = {0, 1, 1};
static rat_t g_aux_c = {0, 1, 1};
static rat_t g_aux_ix = {0, 1, 1};
static rat_t g_aux_iy = {0, 1, 1};
static int64_t g_aux_opp = 3, g_aux_adj = 4, g_aux_hyp = 5;
static int64_t g_aux_x1 = 0, g_aux_y1 = 0, g_aux_x2 = 1, g_aux_y2 = 1;

/* Verified step history (hashes to prevent spamming duplicate lines) */
static int32_t  g_steps_verified = 0;
static uint32_t g_step_hashes[32];
static int32_t  g_step_hash_count = 0;

/* Graph metadata */
static int32_t g_graph_kind = 0;
static int32_t g_graph_p[8] = {0};

/* ---- Exact Input Parser (final answer box) ---- */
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
        return out->ok;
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
        return out->ok;
    }

    *out = rat_make(sign * whole, 1);
    *pp = p;
    return out->ok;
}

/* ============================================================================
 * EXACT ALGEBRA LEXER & RECURSIVE-DESCENT EVALUATOR (for `∴` step proof)
 * ============================================================================ */
typedef struct {
    const char *name;
    rat_t val;
} binding_t;

typedef struct {
    const char *p;
    const char *end;
    const binding_t *vars;
    int nvars;
    int err;
} parser_t;

static void p_ws(parser_t *st) {
    while (st->p < st->end && (*st->p == ' ' || *st->p == '\t' || *st->p == '\r' || *st->p == '\n')) {
        st->p++;
    }
}

static int is_alpha(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

static int is_digit(char c) {
    return c >= '0' && c <= '9';
}

static int str_eq_len(const char *a, size_t alen, const char *b) {
    size_t i = 0;
    while (i < alen && b[i] != '\0') {
        char ca = a[i];
        char cb = b[i];
        if (ca >= 'A' && ca <= 'Z') ca = (char)(ca + 32);
        if (cb >= 'A' && cb <= 'Z') cb = (char)(cb + 32);
        if (ca != cb) return 0;
        i++;
    }
    return i == alen && b[i] == '\0';
}

static rat_t parse_expr(parser_t *st);

static rat_t parse_primary(parser_t *st) {
    p_ws(st);
    if (st->p >= st->end) { st->err = 1; return rat_err(); }

    /* Parenthesised sub-expression */
    if (*st->p == '(') {
        st->p++;
        rat_t v = parse_expr(st);
        p_ws(st);
        if (st->p >= st->end || *st->p != ')') { st->err = 1; return rat_err(); }
        st->p++;
        return v;
    }

    /* Number literal (integer or terminating decimal) */
    if (is_digit(*st->p) || *st->p == '.') {
        int64_t whole = 0;
        int digits = 0;
        while (st->p < st->end && is_digit(*st->p)) {
            if (whole > 1000000000000LL) { st->err = 1; return rat_err(); }
            whole = whole * 10 + (*st->p - '0');
            digits++;
            st->p++;
        }
        if (st->p < st->end && *st->p == '.') {
            st->p++;
            int64_t frac = 0;
            int64_t scale = 1;
            int fdigits = 0;
            while (st->p < st->end && is_digit(*st->p)) {
                if (scale > 1000000000LL) { st->err = 1; return rat_err(); }
                frac = frac * 10 + (*st->p - '0');
                scale *= 10;
                fdigits++;
                st->p++;
            }
            if (digits == 0 && fdigits == 0) { st->err = 1; return rat_err(); }
            return rat_make(whole * scale + frac, scale);
        }
        if (digits == 0) { st->err = 1; return rat_err(); }
        return rat_make(whole, 1);
    }

    /* Identifiers & built-in functions: sqrt(...), sin(...), cos(...), tan(...), variables */
    if (is_alpha(*st->p)) {
        const char *start = st->p;
        while (st->p < st->end && (is_alpha(*st->p) || is_digit(*st->p))) st->p++;
        size_t len = (size_t)(st->p - start);

        /* sqrt(expr) */
        if (str_eq_len(start, len, "sqrt")) {
            p_ws(st);
            if (st->p >= st->end || *st->p != '(') { st->err = 1; return rat_err(); }
            st->p++;
            rat_t inner = parse_expr(st);
            p_ws(st);
            if (st->p >= st->end || *st->p != ')') { st->err = 1; return rat_err(); }
            st->p++;
            rat_t res = rat_sqrt_exact(inner);
            if (!res.ok) st->err = 1;
            return res;
        }

        /* sin(theta), cos(theta), tan(theta) -> map to trig ratio bindings */
        if (str_eq_len(start, len, "sin") || str_eq_len(start, len, "cos") || str_eq_len(start, len, "tan")) {
            p_ws(st);
            if (st->p < st->end && *st->p == '(') {
                /* Skip argument inside (...) like (theta) or (θ) */
                int depth = 1;
                st->p++;
                while (st->p < st->end && depth > 0) {
                    if (*st->p == '(') depth++;
                    else if (*st->p == ')') depth--;
                    st->p++;
                }
                if (depth != 0) { st->err = 1; return rat_err(); }
            }
            for (int i = 0; i < st->nvars; i++) {
                if (str_eq_len(start, len, st->vars[i].name)) return st->vars[i].val;
            }
            st->err = 1;
            return rat_err();
        }

        /* Exact variable match */
        for (int i = 0; i < st->nvars; i++) {
            if (str_eq_len(start, len, st->vars[i].name)) return st->vars[i].val;
        }

        /* Implicit multi-letter product like "mx" -> look up first char and rewind */
        if (len > 1) {
            for (int i = 0; i < st->nvars; i++) {
                if (str_eq_len(start, 1, st->vars[i].name)) {
                    st->p = start + 1;
                    return st->vars[i].val;
                }
            }
        }

        st->err = 1;
        return rat_err();
    }

    st->err = 1;
    return rat_err();
}

static rat_t parse_unary(parser_t *st);

static rat_t parse_power(parser_t *st) {
    rat_t base = parse_primary(st);
    if (st->err || !base.ok) return rat_err();
    p_ws(st);
    if (st->p < st->end && *st->p == '^') {
        st->p++;
        rat_t exp = parse_unary(st);
        if (st->err || !exp.ok || exp.den != 1) { st->err = 1; return rat_err(); }
        rat_t res = rat_pow_int(base, exp.num);
        if (!res.ok) st->err = 1;
        return res;
    }
    return base;
}

static rat_t parse_unary(parser_t *st) {
    p_ws(st);
    if (st->p < st->end && *st->p == '+') {
        st->p++;
        return parse_unary(st);
    }
    if (st->p < st->end && *st->p == '-') {
        st->p++;
        rat_t v = parse_unary(st);
        if (st->err || !v.ok) return rat_err();
        return rat_make(-v.num, v.den);
    }
    return parse_power(st);
}

static int starts_implicit_factor(const parser_t *st) {
    if (st->p >= st->end) return 0;
    char c = *st->p;
    return c == '(' || is_alpha(c);
}

static rat_t parse_term(parser_t *st) {
    rat_t left = parse_unary(st);
    if (st->err || !left.ok) return rat_err();
    while (!st->err) {
        p_ws(st);
        if (st->p < st->end && (*st->p == '*' || *st->p == '/')) {
            char op = *st->p++;
            rat_t right = parse_unary(st);
            if (st->err || !right.ok) return rat_err();
            left = (op == '*') ? rat_mul(left, right) : rat_div(left, right);
            if (!left.ok) { st->err = 1; return rat_err(); }
        } else if (starts_implicit_factor(st)) {
            rat_t right = parse_power(st);
            if (st->err || !right.ok) return rat_err();
            left = rat_mul(left, right);
            if (!left.ok) { st->err = 1; return rat_err(); }
        } else {
            break;
        }
    }
    return left;
}

static rat_t parse_expr(parser_t *st) {
    rat_t left = parse_term(st);
    if (st->err || !left.ok) return rat_err();
    while (!st->err) {
        p_ws(st);
        if (st->p < st->end && (*st->p == '+' || *st->p == '-')) {
            char op = *st->p++;
            rat_t right = parse_term(st);
            if (st->err || !right.ok) return rat_err();
            left = (op == '+') ? rat_add(left, right) : rat_sub(left, right);
            if (!left.ok) { st->err = 1; return rat_err(); }
        } else {
            break;
        }
    }
    return left;
}

static int eval_side(const char *s, const char *end, const binding_t *vars, int nvars, rat_t *out) {
    parser_t st = { s, end, vars, nvars, 0 };
    rat_t v = parse_expr(&st);
    p_ws(&st);
    if (st.err || !v.ok || st.p != end) return 0;
    *out = v;
    return 1;
}

/* FNV-1a hash of whitespace-stripped step string (prevents duplicate step spam) */
static uint32_t hash_norm_step(const char *s, const char *end) {
    uint32_t h = 2166136261u;
    for (const char *p = s; p < end; p++) {
        char c = *p;
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') continue;
        if (c >= 'A' && c <= 'Z') c = (char)(c + 32);
        h ^= (uint8_t)c;
        h *= 16777619u;
    }
    return h;
}

static void set_step_msg(const char *msg) {
    sb_t s;
    sb_init(&s, g_step_msg, sizeof(g_step_msg));
    sb_puts(&s, msg);
}

/* ---- Generators (0..5) ---- */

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

    g_aux_m = m;
    g_aux_c = c;
    g_aux_x1 = x1; g_aux_y1 = y1; g_aux_x2 = x2; g_aux_y2 = y2;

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

    g_aux_ix = rat_make(ix, 1);
    g_aux_iy = rat_make(iy, 1);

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

    g_aux_opp = opp; g_aux_adj = adj; g_aux_hyp = hyp;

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
        uint32_t fn = rng_next() % 3u;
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
    g_cur_topic = topic % 6u;
    g_cur_level = level;
    g_graph_kind = 0;
    g_steps_verified = 0;
    g_step_hash_count = 0;
    g_step_msg[0] = '\0';
    for (int i = 0; i < 8; i++) g_graph_p[i] = 0;

    switch (g_cur_topic) {
        case 0: gen_linear(level); break;
        case 1: gen_quadratic(level); break;
        case 2: gen_linear_graph(level); break;
        case 3: gen_indices(level); break;
        case 4: gen_simultaneous(level); break;
        default: gen_trig_pythag(level); break;
    }

    /* Seed duplicate-guard with starting formula hash (for linear/quadratic/indices) */
    const char *fp = g_formula;
    size_t flen = 0;
    while (fp[flen] != '\0') flen++;
    g_step_hashes[g_step_hash_count++] = hash_norm_step(fp, fp + flen);
}

/* Prove that the user's `∴` derivation line (in g_step_in[0..len]) is algebraically valid.
 * Returns 1 if valid (and increments g_steps_verified), 0 if invalid (reason in g_step_msg). */
EXPORT int32_t pc_verify_step(uint32_t len) {
    if (len >= sizeof(g_step_in)) len = (uint32_t)(sizeof(g_step_in) - 1);
    const char *s = g_step_in;
    const char *end = g_step_in + len;

    /* Locate '=' separating LHS and RHS */
    const char *eq = NULL;
    for (const char *p = s; p < end; p++) {
        if (*p == '=') {
            if (eq != NULL) {
                set_step_msg("Use one '=' per derivation step (LHS = RHS).");
                return 0;
            }
            eq = p;
        }
    }
    if (eq == NULL) {
        set_step_msg("Write an equation with '=' (e.g. -3x = 21 or m = -3/2).");
        return 0;
    }

    /* Prevent spamming identical lines or copying the starting prompt verbatim */
    uint32_t h = hash_norm_step(s, end);
    for (int i = 0; i < g_step_hash_count; i++) {
        if (g_step_hashes[i] == h) {
            set_step_msg("Step repeats the starting equation or an earlier line — simplify further.");
            return 0;
        }
    }

    const char *lhs_s = s, *lhs_e = eq;
    const char *rhs_s = eq + 1, *rhs_e = end;
    rat_t lv, rv, tl, tr;
    int valid = 0;

    if (g_cur_topic == 0) {
        /* Linear equation: must hold at exact x*, and NOT be a trivial identity */
        binding_t b_true[1] = { { "x", g_ans1 } };
        if (!eval_side(lhs_s, lhs_e, b_true, 1, &lv) || !eval_side(rhs_s, rhs_e, b_true, 1, &rv)) {
            set_step_msg("Could not parse algebra step — use numbers, x, +, -, *, /, ^, and (...).");
            return 0;
        }
        if (!rat_eq(lv, rv)) {
            set_step_msg("Not balanced: LHS and RHS are not equal at the true solution.");
            return 0;
        }
        binding_t b_alt[1] = { { "x", rat_add(g_ans1, rat_make(1, 1)) } };
        if (eval_side(lhs_s, lhs_e, b_alt, 1, &tl) && eval_side(rhs_s, rhs_e, b_alt, 1, &tr) && rat_eq(tl, tr)) {
            set_step_msg("Trivial identity (e.g. 0 = 0 or x = x) doesn't progress the proof.");
            return 0;
        }
        valid = 1;
    } else if (g_cur_topic == 1) {
        /* Quadratic: holds at both roots (equivalent quadratic) OR at one root (branch step), not identity */
        binding_t b1[1] = { { "x", g_ans1 } };
        binding_t b2[1] = { { "x", g_ans2 } };
        int ok1 = eval_side(lhs_s, lhs_e, b1, 1, &lv) && eval_side(rhs_s, rhs_e, b1, 1, &rv) && rat_eq(lv, rv);
        int ok2 = eval_side(lhs_s, lhs_e, b2, 1, &tl) && eval_side(rhs_s, rhs_e, b2, 1, &tr) && rat_eq(tl, tr);
        if (!eval_side(lhs_s, lhs_e, b1, 1, &lv) || !eval_side(rhs_s, rhs_e, b1, 1, &rv)) {
            set_step_msg("Could not parse step — use x, ^, +, -, *, /, and brackets like (x-2)(x+5)=0.");
            return 0;
        }
        if (!ok1 && !ok2) {
            set_step_msg("Neither root satisfies this equation — check your factoring or signs.");
            return 0;
        }
        /* Reject trivial identity by testing a non-root point */
        rat_t probe = rat_make(19, 1);
        if (rat_eq(probe, g_ans1) || rat_eq(probe, g_ans2)) probe = rat_make(23, 1);
        binding_t bp[1] = { { "x", probe } };
        if (eval_side(lhs_s, lhs_e, bp, 1, &tl) && eval_side(rhs_s, rhs_e, bp, 1, &tr) && rat_eq(tl, tr)) {
            set_step_msg("Trivial identity doesn't narrow the roots.");
            return 0;
        }
        valid = 1;
    } else if (g_cur_topic == 2) {
        /* Coordinate geometry: bind m, c, x1, y1, x2, y2 */
        binding_t vars[6] = {
            { "m", g_aux_m }, { "c", g_aux_c },
            { "x1", rat_make(g_aux_x1, 1) }, { "y1", rat_make(g_aux_y1, 1) },
            { "x2", rat_make(g_aux_x2, 1) }, { "y2", rat_make(g_aux_y2, 1) },
        };
        if (!eval_side(lhs_s, lhs_e, vars, 6, &lv) || !eval_side(rhs_s, rhs_e, vars, 6, &rv)) {
            set_step_msg("Could not parse step — use m, c, x1, y1, x2, y2 and arithmetic.");
            return 0;
        }
        if (!rat_eq(lv, rv)) {
            set_step_msg("LHS and RHS do not match the line's exact gradient/intercept.");
            return 0;
        }
        valid = 1;
    } else if (g_cur_topic == 3) {
        /* Index laws: L0 binds p = g_ans1 and x = 2; L1-2 binds x = g_ans1 */
        if (g_cur_level == 0) {
            binding_t vars[2] = { { "p", g_ans1 }, { "x", rat_make(2, 1) } };
            if (!eval_side(lhs_s, lhs_e, vars, 2, &lv) || !eval_side(rhs_s, rhs_e, vars, 2, &rv)) {
                set_step_msg("Could not parse step — use p, x, ^, *, /, +, - (e.g. p = 2 + 5 - 3).");
                return 0;
            }
            if (!rat_eq(lv, rv)) {
                set_step_msg("Exponents don't match — check addition/subtraction of powers.");
                return 0;
            }
            binding_t alt[2] = { { "p", rat_add(g_ans1, rat_make(1, 1)) }, { "x", rat_make(2, 1) } };
            if (eval_side(lhs_s, lhs_e, alt, 2, &tl) && eval_side(rhs_s, rhs_e, alt, 2, &tr) && rat_eq(tl, tr)) {
                set_step_msg("Write a step involving p (e.g. p = ... or x^... = x^p).");
                return 0;
            }
            valid = 1;
        } else {
            /* Exponential equation: user either rewrites base (2^(ax+b) = 2^k) or equates exponents (ax+b = k) */
            binding_t vars[1] = { { "x", g_ans1 } };
            if (!eval_side(lhs_s, lhs_e, vars, 1, &lv) || !eval_side(rhs_s, rhs_e, vars, 1, &rv)) {
                set_step_msg("Could not parse step — equate the exponents (e.g. 5x - 7 = -8).");
                return 0;
            }
            if (!rat_eq(lv, rv)) {
                set_step_msg("LHS and RHS are not equal at the true solution.");
                return 0;
            }
            binding_t alt[1] = { { "x", rat_add(g_ans1, rat_make(1, 1)) } };
            if (eval_side(lhs_s, lhs_e, alt, 1, &tl) && eval_side(rhs_s, rhs_e, alt, 1, &tr) && rat_eq(tl, tr)) {
                set_step_msg("Trivial identity doesn't advance the solution.");
                return 0;
            }
            valid = 1;
        }
    } else if (g_cur_topic == 4) {
        /* Simultaneous 2x2: binds exact (ix, iy) and rejects identities */
        binding_t vars[2] = { { "x", g_aux_ix }, { "y", g_aux_iy } };
        if (!eval_side(lhs_s, lhs_e, vars, 2, &lv) || !eval_side(rhs_s, rhs_e, vars, 2, &rv)) {
            set_step_msg("Could not parse step — use x, y, +, -, *, /, and (...).");
            return 0;
        }
        if (!rat_eq(lv, rv)) {
            set_step_msg("Not satisfied by the system's intersection (x, y) — check elimination.");
            return 0;
        }
        binding_t alt[2] = { { "x", rat_add(g_aux_ix, rat_make(1, 1)) }, { "y", rat_add(g_aux_iy, rat_make(2, 1)) } };
        if (eval_side(lhs_s, lhs_e, alt, 2, &tl) && eval_side(rhs_s, rhs_e, alt, 2, &tr) && rat_eq(tl, tr)) {
            set_step_msg("Trivial identity doesn't advance the elimination.");
            return 0;
        }
        valid = 1;
    } else {
        /* Pythagoras & Trig: binds a/opp, b/adj, h/hyp, sin, cos, tan */
        binding_t vars[9] = {
            { "a", rat_make(g_aux_opp, 1) }, { "opp", rat_make(g_aux_opp, 1) },
            { "b", rat_make(g_aux_adj, 1) }, { "adj", rat_make(g_aux_adj, 1) },
            { "h", rat_make(g_aux_hyp, 1) }, { "hyp", rat_make(g_aux_hyp, 1) },
            { "sin", rat_make(g_aux_opp, g_aux_hyp) },
            { "cos", rat_make(g_aux_adj, g_aux_hyp) },
            { "tan", rat_make(g_aux_opp, g_aux_adj) },
        };
        if (!eval_side(lhs_s, lhs_e, vars, 9, &lv) || !eval_side(rhs_s, rhs_e, vars, 9, &rv)) {
            set_step_msg("Could not parse step — use a, b, h, sqrt(...), sin(theta), cos(theta), tan(theta).");
            return 0;
        }
        if (!rat_eq(lv, rv)) {
            set_step_msg("LHS and RHS are not equal for this right triangle.");
            return 0;
        }
        valid = 1;
    }

    if (valid) {
        g_steps_verified++;
        if (g_step_hash_count < 32) g_step_hashes[g_step_hash_count++] = h;
        set_step_msg("Valid step — both sides are algebraically consistent.");
        return 1;
    }
    return 0;
}

static const char *skip_var_eq_prefix(const char *p, const char *end) {
    const char *s = skip_ws(p, end);
    if (s >= end) return s;
    /* Allow leading variable/function assignment like "x = -5", "y=-3/4", "sin(theta) = 3/5" */
    if ((*s >= 'a' && *s <= 'z') || (*s >= 'A' && *s <= 'Z')) {
        const char *q = s;
        while (q < end && ((*q >= 'a' && *q <= 'z') || (*q >= 'A' && *q <= 'Z') ||
                           (*q >= '0' && *q <= '9') || *q == '_' || *q == '(' || *q == ')' ||
                           *q == ' ' || *q == '	')) {
            q++;
        }
        if (q < end && *q == '=') {
            return skip_ws(q + 1, end);
        }
    }
    return s;
}

EXPORT int32_t pc_check_input(uint32_t len) {
    /* Enforce stepping through the solution before final answer check */
    if (g_steps_verified < 1) return -1;

    if (len >= sizeof(g_input)) len = (uint32_t)(sizeof(g_input) - 1);
    const char *p = skip_var_eq_prefix(g_input, g_input + len);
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
    p = skip_var_eq_prefix(p, end);
    rat_t u2;
    if (!parse_rat_token(&p, end, &u2)) return 0;
    p = skip_ws(p, end);
    if (p != end) return 0;

    if (rat_eq(u1, g_ans1) && rat_eq(u2, g_ans2)) return 1;
    if (rat_eq(u1, g_ans2) && rat_eq(u2, g_ans1)) return 1;
    return 0;
}

EXPORT uintptr_t pc_prompt_ptr(void)    { return (uintptr_t)g_prompt; }
EXPORT uintptr_t pc_formula_ptr(void)   { return (uintptr_t)g_formula; }
EXPORT uintptr_t pc_hint_ptr(void)      { return (uintptr_t)g_hint; }
EXPORT uintptr_t pc_answer_ptr(void)    { return (uintptr_t)g_answer; }
EXPORT uintptr_t pc_input_ptr(void)     { return (uintptr_t)g_input; }
EXPORT uintptr_t pc_step_in_ptr(void)   { return (uintptr_t)g_step_in; }
EXPORT uintptr_t pc_step_msg_ptr(void)  { return (uintptr_t)g_step_msg; }
EXPORT int32_t   pc_steps_verified(void){ return g_steps_verified; }
EXPORT int32_t   pc_graph_kind(void)    { return g_graph_kind; }
EXPORT int32_t   pc_graph_param(uint32_t idx) { return idx < 8u ? g_graph_p[idx] : 0; }
