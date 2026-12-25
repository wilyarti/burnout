#ifndef BURNOUT_WIRE_H
#define BURNOUT_WIRE_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* LibreSSL-inspired bounds-checked read cursor (Crypto ByteString). */
typedef struct {
    const uint8_t *data;
    size_t         len;
} cbs_t;

void cbs_init(cbs_t *cbs, const uint8_t *data, size_t len);
bool cbs_get_u8(cbs_t *cbs, uint8_t *out);
bool cbs_get_u16be(cbs_t *cbs, uint16_t *out);
bool cbs_get_u32be(cbs_t *cbs, uint32_t *out);
bool cbs_get_bytes(cbs_t *cbs, size_t n, cbs_t *out_slice);

/* Intrusive doubly-linked list node (Linux list_head / OpenBSD queue.h style). */
typedef struct list_node {
    struct list_node *prev;
    struct list_node *next;
} list_node_t;

#define CONTAINER_OF(ptr, type, member) \
    ((type *)((char *)(ptr) - offsetof(type, member)))

void list_init(list_node_t *head);
void list_push_back(list_node_t *head, list_node_t *node);
void list_remove(list_node_t *node);
bool list_empty(const list_node_t *head);

#endif
