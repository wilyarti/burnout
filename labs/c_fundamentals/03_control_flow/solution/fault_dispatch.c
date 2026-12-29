#include "../fault_dispatch.h"

uint32_t dispatch_ifelse(uint32_t code, uint32_t word, uint32_t mask) {
    if (code == MTDMG_0_NOP)    return word;
    if (code == MTDMG_1_FLIP)   return word ^ mask;
    if (code == MTDMG_2_STUCK1) return word & ~mask;
    if (code == MTDMG_3_STUCK0) return word | mask;
    if (code == MTDMG_4_ROT8)   return (word << 8) | (word >> 24);
    if (code == MTDMG_5_INVERT) return ~word;
    return word;
}

uint32_t dispatch_switch(uint32_t code, uint32_t word, uint32_t mask) {
    switch (code) {
        case MTDMG_0_NOP:    return word;
        case MTDMG_1_FLIP:   return word ^ mask;
        case MTDMG_2_STUCK1: return word & ~mask;
        case MTDMG_3_STUCK0: return word | mask;
        case MTDMG_4_ROT8:   return (word << 8) | (word >> 24);
        case MTDMG_5_INVERT: return ~word;
        default:             return word;
    }
}

uint32_t clamp_u32(uint32_t x, uint32_t lo, uint32_t hi) {
    uint32_t t = (x < lo) ? lo : x;
    return (t > hi) ? hi : t;
}
