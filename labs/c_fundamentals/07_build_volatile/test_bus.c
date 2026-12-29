#include <bus_mmio.h>
#include <assert.h>
#include <stdio.h>

int main(void) {
    /* Precedence trap: BIT_MASK(1 + 2) must be 8, not (1<<1)+2 == 4 */
    assert(BIT_MASK(1u + 2u) == 8u);
    /* Double-evaluation trap: DOUBLE_VAL(k++) must increment k only ONCE! */
    uint32_t k = 5u;
    assert(DOUBLE_VAL(k++) == 10u);
    assert(k == 6u);
    /* Inline function avoids double evaluation too */
    assert(square_u32(k++) == 36u);
    assert(k == 7u);

    volatile uint32_t status = 1u;
    assert(mmio_wait_ready(&status, 1u, 10u) == 1u);
    status = 0u;
    assert(mmio_wait_ready(&status, 1u, 5u) == 0u);

    puts("PASS: 07_build_volatile");
    return 0;
}
