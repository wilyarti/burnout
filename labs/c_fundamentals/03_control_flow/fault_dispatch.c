#include "fault_dispatch.h"

uint32_t dispatch_ifelse(uint32_t code, uint32_t word, uint32_t mask) {
    (void)code; (void)word; (void)mask;
    /* TODO: Implement MTDMG_0..5 using chained if / else if. */
    return word;
}

uint32_t dispatch_switch(uint32_t code, uint32_t word, uint32_t mask) {
    (void)code; (void)word; (void)mask;
    /* TODO: Implement MTDMG_0..5 using a dense switch statement (inspect jump table via make asm). */
    return word;
}

uint32_t clamp_u32(uint32_t x, uint32_t lo, uint32_t hi) {
    (void)x; (void)lo; (void)hi;
    /* TODO: Return x clamped to [lo, hi] using ternary ?: so -O2 lowers to cmov/csel. */
    return 0;
}
