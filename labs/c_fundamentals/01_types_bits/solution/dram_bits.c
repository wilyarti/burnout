#include "../dram_bits.h"

static uint32_t low_mask(uint8_t width) {
    if (width == 0) return 0u;
    if (width >= 32) return 0xFFFFFFFFu;
    return (1u << width) - 1u;
}

uint32_t extract_field(uint32_t reg, uint8_t lsb, uint8_t width) {
    if (width == 0 || lsb >= 32) return 0u;
    return (reg >> lsb) & low_mask(width);
}

uint32_t splice_field(uint32_t reg, uint8_t lsb, uint8_t width, uint32_t val) {
    if (width == 0 || lsb >= 32) return reg;
    uint32_t m = low_mask(width);
    uint32_t shifted_mask = m << lsb;
    return (reg & ~shifted_mask) | ((val & m) << lsb);
}

uint32_t popcount32_sparse(uint32_t mask) {
    uint32_t n = 0u;
    while (mask != 0u) {
        mask &= (mask - 1u);
        n++;
    }
    return n;
}

bool add_u32_checked(uint32_t a, uint32_t b, uint32_t *out) {
    if (a > UINT32_MAX - b) return false;
    if (out) *out = a + b;
    return true;
}
