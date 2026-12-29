#include "bus_mmio.h"

uint32_t mmio_wait_ready(const volatile uint32_t *status_reg, uint32_t mask, uint32_t max_polls) {
    (void)status_reg; (void)mask; (void)max_polls;
    /* TODO: Poll *status_reg up to max_polls times until (*status_reg & mask) != 0. */
    return 0;
}

uint32_t mmio_wait_buggy_nonvolatile(const uint32_t *status_reg, uint32_t mask) {
    while ((*status_reg & mask) == 0u) {
        /* At -O2, the compiler hoists *status_reg outside the loop! */
    }
    return *status_reg;
}
