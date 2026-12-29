#ifndef BURNOUT_BUS_MMIO_H
#define BURNOUT_BUS_MMIO_H

#include <stdint.h>

/* Starter macros contain classic precedence & double-evaluation bugs!
 * Fix them (or replace with static inline helpers) so test_bus passes. */
#define BIT_MASK(n)      (1u << n)
#define DOUBLE_VAL(x)    (x + x)
static inline uint32_t square_u32(uint32_t x) { return x * x; }

/* Poll a volatile MMIO status register until (reg & mask) != 0, returning poll count. */
uint32_t mmio_wait_ready(const volatile uint32_t *status_reg, uint32_t mask, uint32_t max_polls);

/* Non-volatile comparison target for `make asm` (do not call on real MMIO!). */
uint32_t mmio_wait_buggy_nonvolatile(const uint32_t *status_reg, uint32_t mask);

#endif
