#include "../wire.h"

void cbs_init(cbs_t *cbs, const uint8_t *data, size_t len) {
    cbs->data = data;
    cbs->len = len;
}

bool cbs_get_u8(cbs_t *cbs, uint8_t *out) {
    if (!cbs || !out || cbs->len < 1) return false;
    *out = cbs->data[0];
    cbs->data += 1;
    cbs->len -= 1;
    return true;
}

bool cbs_get_u16be(cbs_t *cbs, uint16_t *out) {
    if (!cbs || !out || cbs->len < 2) return false;
    *out = (uint16_t)(((uint16_t)cbs->data[0] << 8) | (uint16_t)cbs->data[1]);
    cbs->data += 2;
    cbs->len -= 2;
    return true;
}

bool cbs_get_u32be(cbs_t *cbs, uint32_t *out) {
    if (!cbs || !out || cbs->len < 4) return false;
    *out = ((uint32_t)cbs->data[0] << 24) |
           ((uint32_t)cbs->data[1] << 16) |
           ((uint32_t)cbs->data[2] << 8)  |
           ((uint32_t)cbs->data[3]);
    cbs->data += 4;
    cbs->len -= 4;
    return true;
}

bool cbs_get_bytes(cbs_t *cbs, size_t n, cbs_t *out_slice) {
    if (!cbs || !out_slice || cbs->len < n) return false;
    out_slice->data = cbs->data;
    out_slice->len = n;
    cbs->data += n;
    cbs->len -= n;
    return true;
}

void list_init(list_node_t *head) {
    head->prev = head;
    head->next = head;
}

void list_push_back(list_node_t *head, list_node_t *node) {
    list_node_t *tail = head->prev;
    tail->next = node;
    node->prev = tail;
    node->next = head;
    head->prev = node;
}

void list_remove(list_node_t *node) {
    node->prev->next = node->next;
    node->next->prev = node->prev;
    node->prev = node;
    node->next = node;
}

bool list_empty(const list_node_t *head) {
    return head->next == head;
}
