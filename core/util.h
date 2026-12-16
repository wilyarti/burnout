/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE) */
#ifndef BURNOUT_UTIL_H
#define BURNOUT_UTIL_H
#include <stdint.h>
typedef uint8_t  u8;
typedef uint16_t u16;
typedef int16_t  i16;
typedef uint32_t u32;
typedef int32_t  i32;
typedef uint64_t u64;

/* Tiny bounded string builder writing into a caller-owned buffer. */
typedef struct { char *p; u32 n, cap; } Buf;
Buf  buf_init(char *p, u32 cap);
void buf_c(Buf *b, char c);
void buf_s(Buf *b, const char *s);
void buf_i(Buf *b, i32 v);
void buf_hex(Buf *b, u32 v, u32 digits);
#endif
