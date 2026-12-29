#ifndef BURNOUT_BUS_MMIO_H
#define BURNOUT_BUS_MMIO_H

#include <stdint.h>

#define BIT_MASK(n)      (1u << (n))
#define DOUBLE_VAL(x)    ((x) * 2u)
static inline uint32_t square_u32(uint32_t x) { return x * x; }

uint32_t mmio_wait_ready(const volatile uint32_t *status_reg, uint32_t mask, uint32_t max_polls);
uint32_t mmio_wait_buggy_nonvolatile(const uint32_t *status_reg, uint32_t mask);

#endif
