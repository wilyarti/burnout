#include "../cell_layout.h"
#include <string.h>

uint32_t read_u32_le(const uint8_t *p) {
    /* Portable little-endian decode with zero unaligned pointer casts. */
    uint8_t b[4];
    memcpy(b, p, 4);
    return (uint32_t)b[0]
        | ((uint32_t)b[1] << 8)
        | ((uint32_t)b[2] << 16)
        | ((uint32_t)b[3] << 24);
}

uint32_t packet_value(const bus_packet_t *pkt) {
    if (!pkt) return 0u;
    switch (pkt->kind) {
        case PKT_WORD: return pkt->payload.word;
        case PKT_BYTE: return (uint32_t)pkt->payload.byte;
        default:       return 0u;
    }
}
