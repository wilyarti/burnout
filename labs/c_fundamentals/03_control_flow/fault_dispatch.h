#ifndef BURNOUT_FAULT_DISPATCH_H
#define BURNOUT_FAULT_DISPATCH_H

#include <stdint.h>

enum {
    MTDMG_0_NOP    = 0,
    MTDMG_1_FLIP   = 1,
    MTDMG_2_STUCK1 = 2,
    MTDMG_3_STUCK0 = 3,
    MTDMG_4_ROT8   = 4,
    MTDMG_5_INVERT = 5,
};

uint32_t dispatch_ifelse(uint32_t code, uint32_t word, uint32_t mask);
uint32_t dispatch_switch(uint32_t code, uint32_t word, uint32_t mask);
uint32_t clamp_u32(uint32_t x, uint32_t lo, uint32_t hi);

#endif
