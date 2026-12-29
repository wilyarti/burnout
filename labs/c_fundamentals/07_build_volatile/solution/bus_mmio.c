#include "bus_mmio.h"

uint32_t mmio_wait_ready(const volatile uint32_t *status_reg, uint32_t mask, uint32_t max_polls) {
    if (!status_reg) return 0u;
    for (uint32_t polls = 1u; polls <= max_polls; polls++) {
        if ((*status_reg & mask) != 0u) return polls;
    }
    return 0u;
}

uint32_t mmio_wait_buggy_nonvolatile(const uint32_t *status_reg, uint32_t mask) {
    while ((*status_reg & mask) == 0u) {
    }
    return *status_reg;
}
