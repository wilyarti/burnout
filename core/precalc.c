/* BURNOUT: Pre-Calculus & Y9-11 Algebra Exact-Math Solver & Proof-Step Verifier
 * Freestanding C99 -> WASM: zero floats, zero heap, 100% exact 64-bit rational arithmetic.
 * Includes a stateful recursive-descent algebra lexer/parser to prove each `∴` derivation step,
 * detect line-to-line simplification errors, and enforce step-by-step working.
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

static int rat_is_zero(rat_t a) {
    return a.ok && a.num == 0;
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

static void sb_i64_paren_neg(sb_t *s, int64_t v) {
    if (v < 0) { sb_putc(s, '('); sb_i64(s, v); sb_putc(s, ')'); }
    else       { sb_i64(s, v); }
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

/* Verified step history & strict stateful proof tracking */
static int32_t  g_steps_verified = 0;
static int32_t  g_min_steps = 1;
static int32_t  g_require_solved_line = 0;
static int32_t  g_solved_line_reached = 0;
static uint32_t g_step_hashes[32];
static int32_t  g_step_hash_count = 0;

/* Stateful linear-equation tracker (catches simplification errors & skipped steps) */
static int32_t g_lin_active = 0;
static rat_t   g_prev_la = {0, 1, 1}, g_prev_lb = {0, 1, 1};
static rat_t   g_prev_ra = {0, 1, 1}, g_prev_rb = {0, 1, 1};
static int32_t g_prev_l_unsimp = 0, g_prev_r_unsimp = 0;
static int32_t g_prev_l_score = 0, g_prev_r_score = 0;

/* Stateful expression-simplification tracker (Algebra Basics BIMDAS / signed arithmetic) */
static int32_t g_basics_mode = 0; /* 0=expr_eval, 1=linear_eq, 2=power_p, 3=sqrt_eq */
static int32_t g_prev_expr_ops = 0;

/* Graph metadata (0=none, 1=line, 2=simultaneous, 3=triangle, 4=number_line) */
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

/* ---- Side Structural Inspector (detects unsimplified terms, brackets, bare answers) ---- */
typedef struct {
    int32_t has_brackets;
    int32_t x_terms;
    int32_t const_terms;
    int32_t bin_ops;       /* +, -, *, /, ^, sqrt */
    int32_t mul_div_pow;   /* *, /, ^, sqrt (excluding simple fraction a/b) */
    int32_t is_bare_var;   /* e.g. "x" or "m" or "sin(theta)" */
    int32_t is_bare_num;   /* single signed integer, decimal, or simple fraction a/b */
    int32_t unsimplified;  /* has brackets, >1 x-term, >1 const-term, or unsimplified ops */
    int32_t complexity;    /* rough token/operator complexity score */
} side_info_t;

static void inspect_side(const char *s, const char *end, side_info_t *info) {
    info->has_brackets = 0;
    info->x_terms = 0;
    info->const_terms = 0;
    info->bin_ops = 0;
    info->mul_div_pow = 0;
    info->is_bare_var = 0;
    info->is_bare_num = 0;
    info->unsimplified = 0;
    info->complexity = 0;

    const char *p = skip_ws(s, end);
    const char *e = end;
    while (e > p && (e[-1] == ' ' || e[-1] == '\t' || e[-1] == '\r' || e[-1] == '\n')) e--;
    if (p >= e) return;

    /* Check bare number/fraction (e.g. "-5", "3/4", "-0.75") */
    {
        const char *q = p;
        rat_t dummy;
        if (parse_rat_token(&q, e, &dummy)) {
            q = skip_ws(q, e);
            if (q == e) {
                info->is_bare_num = 1;
                info->const_terms = 1;
                info->complexity = 1;
                return;
            }
        }
    }

    /* Check bare variable (e.g. "x", "y", "m", "c", "p", "h", "sin(theta)") */
    if (is_alpha(*p)) {
        const char *q = p;
        while (q < e && (is_alpha(*q) || is_digit(*q))) q++;
        if (q < e && *q == '(') {
            /* sin(theta), cos(theta), tan(theta) */
            if (str_eq_len(p, (size_t)(q - p), "sin") ||
                str_eq_len(p, (size_t)(q - p), "cos") ||
                str_eq_len(p, (size_t)(q - p), "tan")) {
                while (q < e && *q != ')') q++;
                if (q < e && *q == ')') q++;
            }
        }
        q = skip_ws(q, e);
        if (q == e && !str_eq_len(p, (size_t)(e - p), "sqrt")) {
            info->is_bare_var = 1;
            info->x_terms = 1;
            info->complexity = 1;
            return;
        }
    }

    /* Walk top-level terms separated by binary '+' or '-' */
    int depth = 0;
    int term_has_var = 0;
    int term_has_any = 0;
    int prev_was_val = 0; /* 1 if previous non-ws char ended a number/var/')' */

    for (const char *q = p; q < e; q++) {
        char c = *q;
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') continue;

        if (c == '(') {
            info->has_brackets = 1;
            info->complexity += 2;
            depth++;
            prev_was_val = 0;
            term_has_any = 1;
            continue;
        }
        if (c == ')') {
            if (depth > 0) depth--;
            prev_was_val = 1;
            continue;
        }
        if ((c == '+' || c == '-') && prev_was_val) {
            info->bin_ops++;
            info->complexity += 2;
            if (depth == 0) {
                if (term_has_any) {
                    if (term_has_var) info->x_terms++;
                    else info->const_terms++;
                }
                term_has_var = 0;
                term_has_any = 0;
            }
            prev_was_val = 0;
            continue;
        }
        if (c == '+' || c == '-') {
            /* Unary sign */
            prev_was_val = 0;
            continue;
        }
        if (c == '*' || c == '/' || c == '^') {
            info->bin_ops++;
            info->mul_div_pow++;
            info->complexity += 2;
            prev_was_val = 0;
            continue;
        }
        if (is_alpha(c)) {
            const char *id_s = q;
            while (q + 1 < e && (is_alpha(q[1]) || is_digit(q[1]))) q++;
            size_t id_len = (size_t)(q - id_s + 1);
            if (str_eq_len(id_s, id_len, "sqrt")) {
                info->bin_ops++;
                info->mul_div_pow++;
                info->complexity += 2;
                prev_was_val = 0;
            } else {
                term_has_var = 1;
                term_has_any = 1;
                info->complexity += 1;
                prev_was_val = 1;
            }
            continue;
        }
        if (is_digit(c) || c == '.') {
            while (q + 1 < e && (is_digit(q[1]) || q[1] == '.')) q++;
            term_has_any = 1;
            info->complexity += 1;
            prev_was_val = 1;
            continue;
        }
    }
    if (term_has_any) {
        if (term_has_var) info->x_terms++;
        else info->const_terms++;
    }

    /* Exception: a single constant term like "-3/4" has 1 '/' but is simplified;
     * a single x-term like "3/2*x" is allowed only if not doing unsimplified ops */
    if (info->has_brackets || info->x_terms > 1 || info->const_terms > 1 || info->mul_div_pow > 0) {
        /* Allow a clean reduced fraction on a bare constant (handled above) or "ax + b/c" */
        if (!info->has_brackets && info->x_terms <= 1 && info->const_terms <= 1 &&
            info->mul_div_pow == 1) {
            /* Check if the single mul_div_pow is a simple '/' in a fraction like x = 3/4 or 2x + 1/2 */
            int has_non_div = 0;
            for (const char *q = p; q < e; q++) {
                if (*q == '*' || *q == '^') has_non_div = 1;
            }
            if (!has_non_div) {
                /* Still treat "ax / a" (variable divided by constant) as unsimplified! */
                int var_near_div = 0;
                for (const char *q = p; q < e; q++) {
                    if (*q == '/') {
                        /* Check if an alpha char precedes '/' in this term */
                        for (const char *r = q - 1; r >= p && *r != '+' && *r != '-'; r--) {
                            if (is_alpha(*r)) { var_near_div = 1; break; }
                        }
                    }
                }
                if (var_near_div) info->unsimplified = 1;
            } else {
                info->unsimplified = 1;
            }
        } else {
            info->unsimplified = 1;
        }
    }
}

/* Extract exact linear form L(x) = a*x + b via exact 3-point evaluation at x=0, 1, 2 */
static int extract_linear(const char *s, const char *end, rat_t *out_a, rat_t *out_b) {
    binding_t b0[1] = { { "x", rat_make(0, 1) } };
    binding_t b1[1] = { { "x", rat_make(1, 1) } };
    binding_t b2[1] = { { "x", rat_make(2, 1) } };
    rat_t v0, v1, v2;
    if (!eval_side(s, end, b0, 1, &v0)) return 0;
    if (!eval_side(s, end, b1, 1, &v1)) return 0;
    if (!eval_side(s, end, b2, 1, &v2)) return 0;
    rat_t a = rat_sub(v1, v0);
    rat_t check2 = rat_add(rat_mul(a, rat_make(2, 1)), v0);
    if (!rat_eq(v2, check2)) return 0; /* non-linear */
    *out_a = a;
    *out_b = v0;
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

static void init_linear_tracker(int64_t la, int64_t lb, int64_t ra, int64_t rb,
                                int32_t l_unsimp, int32_t r_unsimp, int32_t min_steps) {
    g_lin_active = 1;
    g_prev_la = rat_make(la, 1);
    g_prev_lb = rat_make(lb, 1);
    g_prev_ra = rat_make(ra, 1);
    g_prev_rb = rat_make(rb, 1);
    g_prev_l_unsimp = l_unsimp;
    g_prev_r_unsimp = r_unsimp;
    g_prev_l_score = l_unsimp ? 10 : 4;
    g_prev_r_score = r_unsimp ? 10 : 4;
    g_min_steps = min_steps;
    g_require_solved_line = 1;
    g_solved_line_reached = 0;
}

/* ---- Generators (0..6) ---- */

/* MOD 01: Algebra Basics (QLD ACARA: Signed Numbers, Number Lines, Exponents/Roots/Opposite Ops, BIMDAS) */
static void gen_algebra_basics(uint32_t level) {
    sb_t pr, fm, hi, an;
    sb_init(&pr, g_prompt, sizeof(g_prompt));
    sb_init(&fm, g_formula, sizeof(g_formula));
    sb_init(&hi, g_hint, sizeof(g_hint));
    sb_init(&an, g_answer, sizeof(g_answer));

    uint32_t sub = rng_next() % 4u;

    if (sub == 0) {
        /* Signed Addition / Subtraction + Interactive Number Line */
        int64_t start = rng_nonzero(-9, 8);
        if (start > 0) start = -start; /* ensure negative numbers are practiced */
        int64_t step = rng_nonzero(-8, 9);
        int subtract_neg = (rng_next() & 1u) != 0;
        int64_t delta, res;

        g_basics_mode = 0;
        g_require_solved_line = 1;

        if (level == 0 && subtract_neg) {
            /* a - (-b) = a + b */
            int64_t b = rng_range(2, 9);
            delta = b;
            res = start + b;
            sb_puts(&pr, "Signed numbers & number line — simplify the double negative, then evaluate:");
            sb_i64(&fm, start);
            sb_puts(&fm, " - (-");
            sb_i64(&fm, b);
            sb_putc(&fm, ')');

            sb_puts(&hi, "Two negatives make a plus: | ");
            sb_i64(&hi, start); sb_puts(&hi, " - (-"); sb_i64(&hi, b);
            sb_puts(&hi, ") = "); sb_i64(&hi, start); sb_puts(&hi, " + "); sb_i64(&hi, b);
            sb_puts(&hi, "\nMove right on the number line: | ");
            sb_i64(&hi, start); sb_puts(&hi, " + "); sb_i64(&hi, b);
            sb_puts(&hi, " = "); sb_i64(&hi, res);

            g_prev_expr_ops = 2;
            g_min_steps = 2;
        } else if (level >= 1) {
            /* Three-term signed chain: a - (-b) + (-c) */
            int64_t b = rng_range(2, 8);
            int64_t c = rng_range(2, 8);
            delta = b - c;
            res = start + b - c;
            sb_puts(&pr, "Signed numbers — rewrite signs cleanly, then evaluate left to right:");
            sb_i64(&fm, start);
            sb_puts(&fm, " - (-"); sb_i64(&fm, b);
            sb_puts(&fm, ") + (-"); sb_i64(&fm, c);
            sb_putc(&fm, ')');

            sb_puts(&hi, "Simplify signs: | ");
            sb_i64(&hi, start); sb_puts(&hi, " + "); sb_i64(&hi, b);
            sb_puts(&hi, " - "); sb_i64(&hi, c);
            sb_puts(&hi, "\nLeft to right: | ");
            sb_i64(&hi, start + b); sb_puts(&hi, " - "); sb_i64(&hi, c);
            sb_puts(&hi, " = "); sb_i64(&hi, res);

            g_prev_expr_ops = 3;
            g_min_steps = 2;
        } else {
            /* a + (-b) or a - b */
            delta = step;
            res = start + delta;
            sb_puts(&pr, "Number line arithmetic — write the working line (= ...) to find the landing point:");
            sb_i64(&fm, start);
            if (delta < 0) {
                sb_puts(&fm, " + (-"); sb_i64(&fm, -delta); sb_putc(&fm, ')');
                sb_puts(&hi, "Adding a negative moves left: | ");
                sb_i64(&hi, start); sb_puts(&hi, " - "); sb_i64(&hi, -delta);
                sb_puts(&hi, " = "); sb_i64(&hi, res);
                g_prev_expr_ops = 2;
                g_min_steps = 1;
            } else {
                sb_puts(&fm, " + "); sb_i64(&fm, delta);
                sb_puts(&hi, "Start at "); sb_i64(&hi, start);
                sb_puts(&hi, ", jump right "); sb_i64(&hi, delta);
                sb_puts(&hi, ": | "); sb_i64(&hi, start); sb_puts(&hi, " + ");
                sb_i64(&hi, delta); sb_puts(&hi, " = "); sb_i64(&hi, res);
                g_prev_expr_ops = 1;
                g_min_steps = 1;
            }
        }

        /* Show interactive Number Line visualiser! */
        g_graph_kind = 4;
        g_graph_p[0] = (int32_t)start;
        g_graph_p[1] = (int32_t)delta;
        g_graph_p[2] = (int32_t)res;
        g_graph_p[3] = 0;

        g_ans_count = 1;
        g_ans1 = rat_make(res, 1);
    } else if (sub == 1) {
        /* Signed Multiplication / Division + Addition (BIMDAS M/D before A/S) */
        int64_t a = rng_nonzero(-7, -2);
        int64_t b = (rng_next() & 1u) ? rng_nonzero(-6, -2) : rng_range(2, 6);
        int64_t c = rng_nonzero(-12, 12);
        int64_t prod = a * b;
        int64_t res = prod + c;

        g_basics_mode = 0;
        g_require_solved_line = 1;
        g_prev_expr_ops = 2;
        g_min_steps = 2;

        sb_puts(&pr, "Signed multiplication & BIMDAS — multiply first, then add/subtract:");
        sb_i64_paren_neg(&fm, a);
        sb_puts(&fm, " \\cdot ");
        sb_i64_paren_neg(&fm, b);
        sb_const_term(&fm, c);

        sb_puts(&hi, "Multiply signed numbers first: | ");
        sb_i64(&hi, prod);
        sb_const_term(&hi, c);
        sb_puts(&hi, "\nAdd / subtract: | ");
        sb_i64(&hi, prod);
        sb_const_term(&hi, c);
        sb_puts(&hi, " = ");
        sb_i64(&hi, res);

        g_ans_count = 1;
        g_ans1 = rat_make(res, 1);
    } else if (sub == 2) {
        /* Exponents, Square Roots & Opposite Operators */
        uint32_t kind = rng_next() % 3u;
        if (kind == 0) {
            /* Adding powers: a^m * a^n = a^p */
            int64_t base = rng_range(2, 5);
            int64_t m = rng_range(2, 6);
            int64_t n = (level == 0) ? rng_range(2, 5) : rng_nonzero(-4, 6);
            int64_t p = m + n;
            g_basics_mode = 2;
            g_min_steps = 1;
            g_require_solved_line = 0;

            sb_puts(&pr, "Exponents (same base) — add the powers to find exponent p:");
            sb_i64(&fm, base); sb_puts(&fm, "^{"); sb_i64(&fm, m);
            sb_puts(&fm, "} \\cdot ");
            sb_i64(&fm, base); sb_puts(&fm, "^{"); sb_i64(&fm, n);
            sb_puts(&fm, "} = "); sb_i64(&fm, base); sb_puts(&fm, "^{p}");

            sb_puts(&hi, "Product rule (add powers): | p = ");
            sb_i64(&hi, m); sb_puts(&hi, " + "); sb_i64_paren_neg(&hi, n);
            sb_puts(&hi, " = "); sb_i64(&hi, p);

            g_ans_count = 1;
            g_ans1 = rat_make(p, 1);
        } else if (kind == 1) {
            /* Square roots + exponents (Indices in BIMDAS) */
            int64_t r = rng_range(2, 11);
            int64_t b = rng_nonzero(-5, 5);
            if (b == 1 || b == -1) b = -3;
            int64_t res = r + b * b;
            g_basics_mode = 0;
            g_require_solved_line = 1;
            g_prev_expr_ops = 3;
            g_min_steps = 2;

            sb_puts(&pr, "Square roots & powers — evaluate Indices/Roots first, then add:");
            sb_puts(&fm, "\\sqrt{"); sb_i64(&fm, r * r);
            sb_puts(&fm, "} + ");
            sb_i64_paren_neg(&fm, b);
            sb_puts(&fm, "^{2}");

            sb_puts(&hi, "Evaluate root & square: | ");
            sb_i64(&hi, r); sb_puts(&hi, " + "); sb_i64(&hi, b * b);
            sb_puts(&hi, "\nAdd: | ");
            sb_i64(&hi, r); sb_puts(&hi, " + "); sb_i64(&hi, b * b);
            sb_puts(&hi, " = "); sb_i64(&hi, res);

            g_ans_count = 1;
            g_ans1 = rat_make(res, 1);
        } else {
            /* Opposite Operators equation: ax + b = c (undo + / - then undo * / /) */
            int64_t x = rng_nonzero(-8, 8);
            int64_t a = rng_nonzero(-6, 6);
            if (a == 1 || a == -1) a = -3;
            int64_t b = rng_nonzero(-12, 12);
            int64_t c = a * x + b;

            g_basics_mode = 1;
            init_linear_tracker(a, b, 0, c, 0, 0, 2);

            sb_puts(&pr, "Opposite operators (reverse BIMDAS) — undo +/- first, then divide to isolate x:");
            sb_lin_lead(&fm, a, "x");
            sb_const_term(&fm, b);
            sb_puts(&fm, " = ");
            sb_i64(&fm, c);

            sb_puts(&hi, "Undo constant (opposite of +/-): | ");
            sb_lin_lead(&hi, a, "x");
            sb_puts(&hi, " = ");
            sb_i64(&hi, c - b);
            sb_puts(&hi, "\nUndo multiply (divide by "); sb_i64(&hi, a); sb_puts(&hi, "): | x = ");
            sb_i64(&hi, x);

            g_ans_count = 1;
            g_ans1 = rat_make(x, 1);
        }
    } else {
        /* QLD BIMDAS: Brackets -> Indices -> Mul/Div -> Add/Sub */
        int64_t a = rng_nonzero(-10, 12);
        int64_t b = rng_nonzero(-4, 5);
        if (b == 1 || b == -1) b = 3;
        int64_t c = rng_range(-5, 6);
        int64_t d = rng_range(1, 7);
        int64_t inner = c - d;
        if (inner == 0) { d += 2; inner = c - d; }

        g_basics_mode = 0;
        g_require_solved_line = 1;

        if (level == 0) {
            /* a + b * (c - d) */
            int64_t mulv = b * inner;
            int64_t res = a + mulv;
            g_prev_expr_ops = 3;
            g_min_steps = 2;

            sb_puts(&pr, "QLD BIMDAS (Brackets, Indices, Mul/Div, Add/Sub) — simplify one step per line:");
            sb_i64(&fm, a);
            if (b > 0) { sb_puts(&fm, " + "); sb_i64(&fm, b); }
            else       { sb_puts(&fm, " - "); sb_i64(&fm, -b); }
            sb_puts(&fm, "("); sb_i64(&fm, c); sb_puts(&fm, " - "); sb_i64(&fm, d); sb_putc(&fm, ')');

            sb_puts(&hi, "1. Brackets: | ");
            sb_i64(&hi, a);
            if (b > 0) { sb_puts(&hi, " + "); sb_i64(&hi, b); }
            else       { sb_puts(&hi, " - "); sb_i64(&hi, -b); }
            sb_puts(&hi, " \\cdot "); sb_i64_paren_neg(&hi, inner);
            sb_puts(&hi, "\n2. Multiply: | ");
            sb_i64(&hi, a); sb_const_term(&hi, mulv);
            sb_puts(&hi, "\n3. Add/Sub: | ");
            sb_i64(&hi, res);

            g_ans_count = 1;
            g_ans1 = rat_make(res, 1);
        } else {
            /* a + b * (c - d)^2 */
            if (i64_abs(inner) > 5) { c = 2; d = 5; inner = -3; }
            int64_t sq = inner * inner;
            int64_t mulv = b * sq;
            int64_t res = a + mulv;
            g_prev_expr_ops = 4;
            g_min_steps = 3;

            sb_puts(&pr, "QLD BIMDAS (Brackets → Indices → Mul/Div → Add/Sub) — show every layer:");
            sb_i64(&fm, a);
            if (b > 0) { sb_puts(&fm, " + "); sb_i64(&fm, b); }
            else       { sb_puts(&fm, " - "); sb_i64(&fm, -b); }
            sb_puts(&fm, "("); sb_i64(&fm, c); sb_puts(&fm, " - "); sb_i64(&fm, d); sb_puts(&fm, ")^{2}");

            sb_puts(&hi, "1. Brackets: | ");
            sb_i64(&hi, a);
            if (b > 0) { sb_puts(&hi, " + "); sb_i64(&hi, b); }
            else       { sb_puts(&hi, " - "); sb_i64(&hi, -b); }
            sb_puts(&hi, "("); sb_i64(&hi, inner); sb_puts(&hi, ")^{2}");
            sb_puts(&hi, "\n2. Indices: | ");
            sb_i64(&hi, a);
            if (b > 0) { sb_puts(&hi, " + "); sb_i64(&hi, b); }
            else       { sb_puts(&hi, " - "); sb_i64(&hi, -b); }
            sb_puts(&hi, " \\cdot "); sb_i64(&hi, sq);
            sb_puts(&hi, "\n3. Multiply & Add: | ");
            sb_i64(&hi, a); sb_const_term(&hi, mulv); sb_puts(&hi, " = "); sb_i64(&hi, res);

            g_ans_count = 1;
            g_ans1 = rat_make(res, 1);
        }
    }
    sb_rat_plain(&an, g_ans1);
}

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
        int64_t b = rng_nonzero(-15, 15);
        int64_t d = (a - c) * x + b;

        sb_puts(&pr, "Solve for x (prove every line down to x = ...):");
        sb_lin_lead(&fm, a, "x");
        sb_const_term(&fm, b);
        sb_puts(&fm, " = ");
        sb_lin_lead(&fm, c, "x");
        sb_const_term(&fm, d);

        sb_puts(&hi, "Move x terms to left: | ");
        sb_lin_lead(&hi, a - c, "x");
        sb_const_term(&hi, b);
        sb_puts(&hi, " = ");
        sb_i64(&hi, d);
        sb_puts(&hi, "\nMove constants to right: | ");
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
        init_linear_tracker(a, b, c, d, 0, 0, 2);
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

        sb_puts(&pr, "Expand brackets and solve step-by-step down to exact x:");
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
        /* Left side starts unsimplified (has brackets!) -> forces expansion first */
        init_linear_tracker(a * b, a * c, d, e, 1, 0, 3);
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

        sb_puts(&pr, "Factorise and find both roots (comma-separated, e.g. -2, 5):");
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

        sb_puts(&pr, "Factorise and find both exact roots (e.g. 3/2, -4):");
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
    g_min_steps = 2;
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
        g_min_steps = 1;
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
        g_min_steps = 2;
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
        g_min_steps = 1;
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
        g_min_steps = 2;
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
    g_min_steps = 2;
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
        g_min_steps = 2;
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
        g_min_steps = 2;
    }
    sb_rat_plain(&an, g_ans1);
}

/* ---- Exported WASM API ---- */
EXPORT void pc_generate(uint32_t topic, uint32_t level, uint32_t seed) {
    g_rng = seed ? seed : 0x51F15EEDu;
    g_cur_topic = topic % 7u;
    g_cur_level = level;
    g_graph_kind = 0;
    g_steps_verified = 0;
    g_min_steps = 1;
    g_require_solved_line = 0;
    g_solved_line_reached = 0;
    g_lin_active = 0;
    g_basics_mode = 0;
    g_prev_expr_ops = 0;
    g_step_hash_count = 0;
    g_step_msg[0] = '\0';
    for (int i = 0; i < 8; i++) g_graph_p[i] = 0;

    switch (g_cur_topic) {
        case 0: gen_algebra_basics(level); break;
        case 1: gen_linear(level); break;
        case 2: gen_quadratic(level); break;
        case 3: gen_linear_graph(level); break;
        case 4: gen_indices(level); break;
        case 5: gen_simultaneous(level); break;
        default: gen_trig_pythag(level); break;
    }

    /* Seed duplicate-guard with starting formula hash */
    const char *fp = g_formula;
    size_t flen = 0;
    while (fp[flen] != '\0') flen++;
    g_step_hashes[g_step_hash_count++] = hash_norm_step(fp, fp + flen);
}

/* Strict stateful linear-equation step verifier:
 * 1. Catches line-to-line simplification errors (e.g. -7x + 1x -> -8x).
 * 2. Enforces one atomic algebraic transformation per line (cannot skip straight to x = ans).
 * 3. Tracks when the isolated line (x = <exact>) is actually reached. */
static int verify_linear_step(const char *lhs_s, const char *lhs_e,
                              const char *rhs_s, const char *rhs_e) {
    rat_t la, lb, ra, rb;
    if (!extract_linear(lhs_s, lhs_e, &la, &lb) || !extract_linear(rhs_s, rhs_e, &ra, &rb)) {
        set_step_msg("Could not parse linear step — use numbers, x, +, -, *, /, and (...).");
        return 0;
    }

    /* Check exact balance at true solution x* */
    rat_t lv = rat_add(rat_mul(la, g_ans1), lb);
    rat_t rv = rat_add(rat_mul(ra, g_ans1), rb);
    if (!rat_eq(lv, rv)) {
        set_step_msg("Not balanced: LHS and RHS are not equal — check your signs or arithmetic.");
        return 0;
    }

    /* Reject trivial identities (0 = 0, x = x, 5 = 5) */
    if (rat_eq(la, ra) && rat_eq(lb, rb)) {
        set_step_msg("Trivial identity (e.g. 0 = 0 or x = x) doesn't progress the proof.");
        return 0;
    }

    side_info_t li, ri;
    inspect_side(lhs_s, lhs_e, &li);
    inspect_side(rhs_s, rhs_e, &ri);

    /* RULE A: If previous line had unsimplified like terms/brackets, student MUST simplify it accurately first! */
    if (g_prev_l_unsimp || g_prev_r_unsimp) {
        int l_same = rat_eq(la, g_prev_la) && rat_eq(lb, g_prev_lb);
        int r_same = rat_eq(ra, g_prev_ra) && rat_eq(rb, g_prev_rb);
        if (g_prev_l_unsimp && !l_same) {
            set_step_msg("Simplification error on left side — combine like terms / brackets from the previous line accurately first.");
            return 0;
        }
        if (g_prev_r_unsimp && !r_same) {
            set_step_msg("Simplification error on right side — combine like terms / brackets from the previous line accurately first.");
            return 0;
        }
        if (!l_same || !r_same) {
            set_step_msg("Finish simplifying the previous line before doing another operation.");
            return 0;
        }
    } else {
        /* RULE B: From a simplified line, allow AT MOST ONE atomic algebraic operation! */
        rat_t dla = rat_sub(la, g_prev_la);
        rat_t dlb = rat_sub(lb, g_prev_lb);
        rat_t dra = rat_sub(ra, g_prev_ra);
        rat_t drb = rat_sub(rb, g_prev_rb);

        int same_both = rat_is_zero(dla) && rat_is_zero(dlb) && rat_is_zero(dra) && rat_is_zero(drb);
        int swap_sides = rat_eq(la, g_prev_ra) && rat_eq(lb, g_prev_rb) &&
                         rat_eq(ra, g_prev_la) && rat_eq(rb, g_prev_lb);
        int move_x_only = rat_eq(dla, dra) && !rat_is_zero(dla) && rat_is_zero(dlb) && rat_is_zero(drb);
        int move_c_only = rat_eq(dlb, drb) && !rat_is_zero(dlb) && rat_is_zero(dla) && rat_is_zero(dra);

        /* Scale/divide both sides by a non-zero constant k */
        int scale_both = 0;
        rat_t k = rat_err();
        if (!rat_is_zero(g_prev_la))      k = rat_div(la, g_prev_la);
        else if (!rat_is_zero(g_prev_ra)) k = rat_div(ra, g_prev_ra);
        else if (!rat_is_zero(g_prev_lb)) k = rat_div(lb, g_prev_lb);
        else if (!rat_is_zero(g_prev_rb)) k = rat_div(rb, g_prev_rb);

        if (k.ok && !rat_is_zero(k) &&
            rat_eq(la, rat_mul(k, g_prev_la)) &&
            rat_eq(lb, rat_mul(k, g_prev_lb)) &&
            rat_eq(ra, rat_mul(k, g_prev_ra)) &&
            rat_eq(rb, rat_mul(k, g_prev_rb))) {
            /* Only allow dividing/scaling once x is isolated on one side (no extra constant term with x) */
            int prev_x_isolated = (rat_is_zero(g_prev_la) || rat_is_zero(g_prev_lb)) &&
                                  (rat_is_zero(g_prev_ra) || rat_is_zero(g_prev_rb));
            if (prev_x_isolated || li.unsimplified || ri.unsimplified) {
                scale_both = 1;
            }
        }

        if (!same_both && !swap_sides && !move_x_only && !move_c_only && !scale_both) {
            set_step_msg("One step at a time! Do one operation per line (move x terms, move constants, or divide both sides).");
            return 0;
        }
    }

    /* Update tracked linear state */
    g_prev_la = la; g_prev_lb = lb;
    g_prev_ra = ra; g_prev_rb = rb;
    g_prev_l_unsimp = li.unsimplified;
    g_prev_r_unsimp = ri.unsimplified;
    g_prev_l_score = li.complexity;
    g_prev_r_score = ri.complexity;

    /* Check if the student reached the isolated solution line: x = <ans> or <ans> = x */
    if ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num)) {
        g_solved_line_reached = 1;
    }
    return 1;
}

/* Prove that the user's `∴` derivation line (in g_step_in[0..len]) is algebraically valid.
 * Returns 1 if valid (and increments g_steps_verified), 0 if invalid (reason in g_step_msg). */
EXPORT int32_t pc_verify_step(uint32_t len) {
    if (len >= sizeof(g_step_in)) len = (uint32_t)(sizeof(g_step_in) - 1);
    const char *s = skip_ws(g_step_in, g_step_in + len);
    const char *end = g_step_in + len;
    while (end > s && (end[-1] == ' ' || end[-1] == '\t' || end[-1] == '\r' || end[-1] == '\n')) end--;

    if (s >= end) {
        set_step_msg("Enter a working step first.");
        return 0;
    }

    /* Prevent spamming identical lines or copying the starting prompt verbatim */
    uint32_t h = hash_norm_step(s, end);
    for (int i = 0; i < g_step_hash_count; i++) {
        if (g_step_hashes[i] == h) {
            set_step_msg("Step repeats the starting expression or an earlier line — simplify further.");
            return 0;
        }
    }

    /* Algebra Basics expression evaluation mode (allows "= -3 + 4 * (-5)" or "LHS = RHS") */
    if (g_cur_topic == 0 && g_basics_mode == 0) {
        const char *expr_s = s;
        const char *expr_e = end;
        const char *eq = NULL;
        for (const char *p = s; p < end; p++) {
            if (*p == '=') {
                if (eq != NULL) {
                    set_step_msg("Use at most one '=' per working line.");
                    return 0;
                }
                eq = p;
            }
        }
        if (eq != NULL) {
            const char *lhs_s = skip_ws(s, eq);
            const char *rhs_s = skip_ws(eq + 1, end);
            if (rhs_s >= end) {
                set_step_msg("Write the simplified expression after '=' (e.g. = -5 + 8).");
                return 0;
            }
            if (lhs_s < eq) {
                rat_t lv;
                if (!eval_side(lhs_s, eq, NULL, 0, &lv) || !rat_eq(lv, g_ans1)) {
                    set_step_msg("Left side of '=' does not equal the starting expression — check your arithmetic.");
                    return 0;
                }
            }
            expr_s = rhs_s;
            expr_e = end;
        }

        rat_t val;
        if (!eval_side(expr_s, expr_e, NULL, 0, &val)) {
            set_step_msg("Could not parse working line — use numbers, +, -, *, /, ^, sqrt(...), and (...).");
            return 0;
        }
        if (!rat_eq(val, g_ans1)) {
            set_step_msg("Simplification error — that line evaluates to a different value. Check BIMDAS & signs!");
            return 0;
        }

        side_info_t ei;
        inspect_side(expr_s, expr_e, &ei);

        /* Prevent jumping straight to the final bare number without showing working */
        int has_working_lhs = (eq != NULL && skip_ws(s, eq) < eq);
        if (ei.is_bare_num && ((!has_working_lhs && g_steps_verified == 0) || g_steps_verified + 1 < g_min_steps)) {
            set_step_msg("Don't skip steps! Show the intermediate BIMDAS / sign-rule working line before the final number.");
            return 0;
        }
        if (ei.is_bare_num) {
            g_solved_line_reached = 1;
        }
        g_prev_expr_ops = ei.bin_ops;
        g_steps_verified++;
        if (g_step_hash_count < 32) g_step_hashes[g_step_hash_count++] = h;
        set_step_msg("Valid step — exact value preserved.");
        return 1;
    }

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
        set_step_msg("Write an equation with '=' (e.g. -8x - 8 = -48 or m = (2-5)/(4-2)).");
        return 0;
    }

    const char *lhs_s = s, *lhs_e = eq;
    const char *rhs_s = eq + 1, *rhs_e = end;
    rat_t lv, rv, tl, tr;
    int valid = 0;

    if (g_lin_active) {
        valid = verify_linear_step(lhs_s, lhs_e, rhs_s, rhs_e);
    } else if (g_cur_topic == 0 && g_basics_mode == 2) {
        /* Algebra Basics: adding powers (p = m + n) */
        binding_t vars[1] = { { "p", g_ans1 } };
        if (!eval_side(lhs_s, lhs_e, vars, 1, &lv) || !eval_side(rhs_s, rhs_e, vars, 1, &rv)) {
            set_step_msg("Write an exponent step using p (e.g. p = 3 + 5).");
            return 0;
        }
        if (!rat_eq(lv, rv)) {
            set_step_msg("Power rule error — add the exponents cleanly.");
            return 0;
        }
        side_info_t li, ri;
        inspect_side(lhs_s, lhs_e, &li);
        inspect_side(rhs_s, rhs_e, &ri);
        if (g_steps_verified == 0 && ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num))) {
            set_step_msg("Show the power addition first (e.g. p = 3 + 5), not just the final number.");
            return 0;
        }
        valid = 1;
    } else if (g_cur_topic == 2) {
        /* Quadratic: holds at both roots (equivalent quadratic) OR at one root (branch step), not identity */
        binding_t b1[1] = { { "x", g_ans1 } };
        binding_t b2[1] = { { "x", g_ans2 } };
        if (!eval_side(lhs_s, lhs_e, b1, 1, &lv) || !eval_side(rhs_s, rhs_e, b1, 1, &rv)) {
            set_step_msg("Could not parse step — use x, ^, +, -, *, /, and brackets like (x-2)(x+5)=0.");
            return 0;
        }
        int ok1 = rat_eq(lv, rv);
        int ok2 = eval_side(lhs_s, lhs_e, b2, 1, &tl) && eval_side(rhs_s, rhs_e, b2, 1, &tr) && rat_eq(tl, tr);
        if (!ok1 && !ok2) {
            set_step_msg("Neither root satisfies this equation — check your factoring or signs.");
            return 0;
        }
        rat_t probe = rat_make(19, 1);
        if (rat_eq(probe, g_ans1) || rat_eq(probe, g_ans2)) probe = rat_make(23, 1);
        binding_t bp[1] = { { "x", probe } };
        if (eval_side(lhs_s, lhs_e, bp, 1, &tl) && eval_side(rhs_s, rhs_e, bp, 1, &tr) && rat_eq(tl, tr)) {
            set_step_msg("Trivial identity doesn't narrow the roots.");
            return 0;
        }
        side_info_t li, ri;
        inspect_side(lhs_s, lhs_e, &li);
        inspect_side(rhs_s, rhs_e, &ri);
        if (g_steps_verified == 0 && ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num))) {
            set_step_msg("Factorise first (e.g. (x-2)(x+5) = 0) before writing the individual roots.");
            return 0;
        }
        valid = 1;
    } else if (g_cur_topic == 3) {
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
        side_info_t li, ri;
        inspect_side(lhs_s, lhs_e, &li);
        inspect_side(rhs_s, rhs_e, &ri);
        if (g_steps_verified == 0 && ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num))) {
            set_step_msg("Show the substitution/formula step first (e.g. m = (y2-y1)/(x2-x1) or c = y1 - m*x1).");
            return 0;
        }
        valid = 1;
    } else if (g_cur_topic == 4) {
        /* Index laws */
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
            side_info_t li, ri;
            inspect_side(lhs_s, lhs_e, &li);
            inspect_side(rhs_s, rhs_e, &ri);
            if (g_steps_verified == 0 && ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num))) {
                set_step_msg("Show how you combined the exponents first (e.g. p = m + n - k).");
                return 0;
            }
            valid = 1;
        } else {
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
            side_info_t li, ri;
            inspect_side(lhs_s, lhs_e, &li);
            inspect_side(rhs_s, rhs_e, &ri);
            if (g_steps_verified == 0 && ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num))) {
                set_step_msg("Equate the exponents first (e.g. ax + b = k) before writing x = ...");
                return 0;
            }
            valid = 1;
        }
    } else if (g_cur_topic == 5) {
        /* Simultaneous 2x2 */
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
        side_info_t li, ri;
        inspect_side(lhs_s, lhs_e, &li);
        inspect_side(rhs_s, rhs_e, &ri);
        if (g_steps_verified == 0 && ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num))) {
            set_step_msg("Show the elimination or substitution equation first (e.g. 10y = 20) before writing the final value.");
            return 0;
        }
        valid = 1;
    } else {
        /* Pythagoras & Trig */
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
        side_info_t li, ri;
        inspect_side(lhs_s, lhs_e, &li);
        inspect_side(rhs_s, rhs_e, &ri);
        if (g_steps_verified == 0 && ((li.is_bare_var && ri.is_bare_num) || (ri.is_bare_var && li.is_bare_num))) {
            set_step_msg("Show the Pythagoras/trig working first (e.g. h^2 = a^2 + b^2) before the final value.");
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
    if ((*s >= 'a' && *s <= 'z') || (*s >= 'A' && *s <= 'Z')) {
        const char *q = s;
        while (q < end && ((*q >= 'a' && *q <= 'z') || (*q >= 'A' && *q <= 'Z') ||
                           (*q >= '0' && *q <= '9') || *q == '_' || *q == '(' || *q == ')' ||
                           *q == ' ' || *q == '\t')) {
            q++;
        }
        if (q < end && *q == '=') {
            return skip_ws(q + 1, end);
        }
    }
    return s;
}

EXPORT int32_t pc_answer_unlocked(void) {
    if (g_steps_verified < g_min_steps) return 0;
    if (g_require_solved_line && !g_solved_line_reached) return 0;
    return 1;
}

EXPORT int32_t pc_check_input(uint32_t len) {
    /* Enforce full step-by-step proof before final answer check */
    if (!pc_answer_unlocked()) return -1;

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
EXPORT int32_t   pc_min_steps(void)     { return g_min_steps; }
EXPORT int32_t   pc_needs_solved_line(void) { return g_require_solved_line; }
EXPORT int32_t   pc_graph_kind(void)    { return g_graph_kind; }
EXPORT int32_t   pc_graph_param(uint32_t idx) { return idx < 8u ? g_graph_p[idx] : 0; }
