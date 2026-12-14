/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
#include "util.h"
#include <stddef.h>

Buf buf_init(char *p, u32 cap) { Buf b; b.p = p; b.n = 0; b.cap = cap; p[0] = 0; return b; }
void buf_c(Buf *b, char c) { if (b->n + 1 < b->cap) { b->p[b->n++] = c; b->p[b->n] = 0; } }
void buf_s(Buf *b, const char *s) { while (*s) buf_c(b, *s++); }
void buf_i(Buf *b, i32 v) {
    char t[12]; u32 n = 0;
    u32 u = v < 0 ? 0u - (u32)v : (u32)v;
    do { t[n++] = (char)('0' + u % 10u); u /= 10u; } while (u);
    if (v < 0) buf_c(b, '-');
    while (n) buf_c(b, t[--n]);
}
void buf_hex(Buf *b, u32 v, u32 digits) {
    static const char hx[] = "0123456789abcdef";
    buf_s(b, "0x");
    while (digits--) buf_c(b, hx[(v >> (digits * 4u)) & 15u]);
}

#ifdef __wasm__
/* -nostdlib: the compiler may still emit calls to these for struct copies. */
void *memset(void *d, int c, size_t n) { unsigned char *p = d; while (n--) *p++ = (unsigned char)c; return d; }
void *memcpy(void *d, const void *s, size_t n) { unsigned char *p = d; const unsigned char *q = s; while (n--) *p++ = *q++; return d; }
void *memmove(void *d, const void *s, size_t n) {
    unsigned char *p = d; const unsigned char *q = s;
    if (p < q) { while (n--) *p++ = *q++; } else { p += n; q += n; while (n--) *--p = *--q; }
    return d;
}
#endif
