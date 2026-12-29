#include "cell_layout.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    cell_desc_t c = { .word = 0x11223344u, .ttl = 12u, .fault = 2u, .flags = 1u };
    assert(sizeof(c) == 8u);

    uint8_t raw[7] = { 0xFF, 0x78, 0x56, 0x34, 0x12, 0x00, 0xAA };
    /* Unaligned offset +1! */
    assert(read_u32_le(raw + 1) == 0x12345678u);

    bus_packet_t p1 = { .kind = PKT_WORD, .payload.word = 0xCAFEBABEu };
    bus_packet_t p2 = { .kind = PKT_BYTE, .payload.byte = 0xA5u };
    bus_packet_t p3 = { .kind = PKT_NONE };
    assert(packet_value(&p1) == 0xCAFEBABEu);
    assert(packet_value(&p2) == 0xA5u);
    assert(packet_value(&p3) == 0u);

    puts("PASS: 06_structs_layout");
    return 0;
}
