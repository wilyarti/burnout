#ifndef BURNOUT_PTR_OPS_H
#define BURNOUT_PTR_OPS_H

#include <stddef.h>
#include <stdint.h>

typedef struct node {
    uint32_t     word;
    struct node *next;
} node_t;

/* Reverse words in the inclusive range [lo, hi] using converging pointers. */
void reverse_words(uint32_t *lo, uint32_t *hi);

/* Walk intrusive linked list starting at head; XOR each word with mask; return count. */
size_t patch_linked_nodes(node_t *head, uint32_t mask);

/* Copy at most dst_cap - 1 bytes from src into dst, always NUL-terminating if dst_cap > 0.
 * Returns number of characters written (excluding NUL). */
size_t copy_label_bounded(char *dst, size_t dst_cap, const char *src);

#endif
