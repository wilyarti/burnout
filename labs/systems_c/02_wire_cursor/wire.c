#include "wire.h"

void cbs_init(cbs_t *cbs, const uint8_t *data, size_t len) {
    cbs->data = data;
    cbs->len = len;
}

bool cbs_get_u8(cbs_t *cbs, uint8_t *out) {
    /* TODO: Check cbs->len < 1, read byte, advance data & decrement len. */
    (void)cbs; (void)out;
    return false;
}

bool cbs_get_u16be(cbs_t *cbs, uint16_t *out) {
    /* TODO: Check cbs->len < 2, decode big-endian without unaligned pointer casts. */
    (void)cbs; (void)out;
    return false;
}

bool cbs_get_u32be(cbs_t *cbs, uint32_t *out) {
    /* TODO: Check cbs->len < 4, decode big-endian using unsigned shifts (avoid signed UB!). */
    (void)cbs; (void)out;
    return false;
}

bool cbs_get_bytes(cbs_t *cbs, size_t n, cbs_t *out_slice) {
    /* TODO: Check cbs->len < n, initialize out_slice to [cbs->data, n], advance cbs. */
    (void)cbs; (void)n; (void)out_slice;
    return false;
}

void list_init(list_node_t *head) {
    head->prev = head;
    head->next = head;
}

void list_push_back(list_node_t *head, list_node_t *node) {
    /* TODO: Insert node right before circular sentinel head. */
    (void)head; (void)node;
}

void list_remove(list_node_t *node) {
    /* TODO: Unlink node in O(1) and reset its pointers to itself. */
    (void)node;
}

bool list_empty(const list_node_t *head) {
    return head->next == head;
}
