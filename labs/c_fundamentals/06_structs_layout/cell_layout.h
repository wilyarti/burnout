#ifndef BURNOUT_CELL_LAYOUT_H
#define BURNOUT_CELL_LAYOUT_H

#include <stddef.h>
#include <stdint.h>

/* Compact 8-byte Cell Descriptor (no padding!). */
typedef struct {
    uint32_t word;   /* +0 */
    uint16_t ttl;    /* +4 */
    uint8_t  fault;  /* +6 */
    uint8_t  flags;  /* +7 */
} cell_desc_t;

_Static_assert(sizeof(cell_desc_t) == 8, "cell_desc_t must be exactly 8 bytes");
_Static_assert(offsetof(cell_desc_t, ttl) == 4, "ttl must sit at offset +4");
_Static_assert(offsetof(cell_desc_t, fault) == 6, "fault must sit at offset +6");
_Static_assert(offsetof(cell_desc_t, flags) == 7, "flags must sit at offset +7");

typedef enum {
    PKT_NONE = 0,
    PKT_WORD = 1,
    PKT_BYTE = 2,
} pkt_kind_t;

typedef struct {
    pkt_kind_t kind;
    union {
        uint32_t word;
        uint8_t  byte;
    } payload;
} bus_packet_t;

/* Strict-aliasing & alignment-safe little-endian u32 read via memcpy. */
uint32_t read_u32_le(const uint8_t *p);

/* Extract effective u32 value from tagged union bus_packet_t. */
uint32_t packet_value(const bus_packet_t *pkt);

#endif
