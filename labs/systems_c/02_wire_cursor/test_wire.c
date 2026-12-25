#include "wire.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    uint32_t    order_id;
    uint16_t    qty;
    list_node_t link;
} order_t;

int main(void) {
    /* Simulated binary frame: [u8 msg_type=0x41][u16 qty=500][u32 id=0xDEADBEEF][u8 sym_len=4]["AAPL"] */
    const uint8_t pkt[] = {
        0x41,
        0x01, 0xF4,
        0xDE, 0xAD, 0xBE, 0xEF,
        0x04, 'A', 'A', 'P', 'L',
    };

    cbs_t c;
    cbs_init(&c, pkt, sizeof(pkt));

    uint8_t msg_type = 0, sym_len = 0;
    uint16_t qty = 0;
    uint32_t order_id = 0;
    cbs_t sym = {0};

    assert(cbs_get_u8(&c, &msg_type) && msg_type == 0x41);
    assert(cbs_get_u16be(&c, &qty) && qty == 500);
    assert(cbs_get_u32be(&c, &order_id) && order_id == 0xDEADBEEFu);
    assert(cbs_get_u8(&c, &sym_len) && sym_len == 4);
    assert(cbs_get_bytes(&c, sym_len, &sym));
    assert(sym.len == 4 && memcmp(sym.data, "AAPL", 4) == 0);
    assert(c.len == 0);

    /* Truncated packet must fail cleanly without advancing past end */
    uint16_t dummy = 0;
    assert(!cbs_get_u16be(&c, &dummy));
    cbs_t trunc;
    cbs_init(&trunc, pkt, 3);
    uint32_t bad32 = 0;
    assert(!cbs_get_u32be(&trunc, &bad32));
    assert(trunc.len == 3);

    /* Intrusive doubly-linked list (zero heap allocations) */
    list_node_t book;
    list_init(&book);
    assert(list_empty(&book));

    order_t o1 = { .order_id = 101, .qty = 10 };
    order_t o2 = { .order_id = 202, .qty = 25 };
    order_t o3 = { .order_id = 303, .qty = 50 };

    list_push_back(&book, &o1.link);
    list_push_back(&book, &o2.link);
    list_push_back(&book, &o3.link);
    assert(!list_empty(&book));

    list_remove(&o2.link);

    uint32_t sum_ids = 0;
    for (list_node_t *it = book.next; it != &book; it = it->next) {
        order_t *o = CONTAINER_OF(it, order_t, link);
        sum_ids += o->order_id;
    }
    assert(sum_ids == 101 + 303);

    puts("02_wire_cursor: ALL TESTS PASSED");
    return 0;
}
