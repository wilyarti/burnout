#include "dram_bits.h"

uint32_t extract_field(uint32_t reg, uint8_t lsb, uint8_t width) {
    (void)reg; (void)lsb; (void)width;
    /* TODO: Shift right by lsb and mask to `width` bits safely (handle width == 32!). */
    return 0;
}

uint32_t splice_field(uint32_t reg, uint8_t lsb, uint8_t width, uint32_t val) {
    (void)reg; (void)lsb; (void)width; (void)val;
    /* TODO: Clear bits [lsb + width - 1 : lsb] in reg and OR in (val & mask) << lsb. */
    return 0;
}

uint32_t popcount32_sparse(uint32_t mask) {
    (void)mask;
    /* TODO: Count 1-bits via mask &= (mask - 1u). */
    return 0;
}

bool add_u32_checked(uint32_t a, uint32_t b, uint32_t *out) {
    (void)a; (void)b; (void)out;
    /* TODO: Detect unsigned wrap without UB and write sum to *out on success. */
    return false;
}
