#include "cell_layout.h"
#include <string.h>

uint32_t read_u32_le(const uint8_t *p) {
    (void)p;
    /* TODO: Read 4 bytes safely without UB (endian-safe shift/OR or memcpy on LE). */
    return 0;
}

uint32_t packet_value(const bus_packet_t *pkt) {
    (void)pkt;
    /* TODO: Inspect pkt->kind and return the active union member. */
    return 0;
}
