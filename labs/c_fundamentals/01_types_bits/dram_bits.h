#ifndef BURNOUT_DRAM_BITS_H
#define BURNOUT_DRAM_BITS_H

#include <stdbool.h>
#include <stdint.h>

/* Extract `width` bits (1..32) starting at bit `lsb` (0..31) without UB. */
uint32_t extract_field(uint32_t reg, uint8_t lsb, uint8_t width);

/* Replace `width` bits at `lsb` in `reg` with low `width` bits of `val`. */
uint32_t splice_field(uint32_t reg, uint8_t lsb, uint8_t width, uint32_t val);

/* Count set bits in `mask` using Kernighan's sparse loop (v &= v - 1). */
uint32_t popcount32_sparse(uint32_t mask);

/* Compute a + b into *out; return false if unsigned 32-bit overflow occurs. */
bool add_u32_checked(uint32_t a, uint32_t b, uint32_t *out);

#endif
