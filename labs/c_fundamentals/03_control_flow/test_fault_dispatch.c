#include "fault_dispatch.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    const uint32_t w = 0x12345678u;
    const uint32_t m = 0x00FF00FFu;
    for (uint32_t c = 0; c <= 7; c++) {
        assert(dispatch_ifelse(c, w, m) == dispatch_switch(c, w, m));
    }
    assert(dispatch_switch(MTDMG_0_NOP, w, m) == w);
    assert(dispatch_switch(MTDMG_1_FLIP, w, m) == (w ^ m));
    assert(dispatch_switch(MTDMG_2_STUCK1, w, m) == (w & ~m));
    assert(dispatch_switch(MTDMG_3_STUCK0, w, m) == (w | m));
    assert(dispatch_switch(MTDMG_4_ROT8, w, m) == 0x34567812u);
    assert(dispatch_switch(MTDMG_5_INVERT, w, m) == ~w);

    assert(clamp_u32(5u, 10u, 20u) == 10u);
    assert(clamp_u32(15u, 10u, 20u) == 15u);
    assert(clamp_u32(99u, 10u, 20u) == 20u);

    puts("PASS: 03_control_flow");
    return 0;
}
