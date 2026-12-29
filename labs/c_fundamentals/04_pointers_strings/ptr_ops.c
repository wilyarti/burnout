#include "ptr_ops.h"

void reverse_words(uint32_t *lo, uint32_t *hi) {
    (void)lo; (void)hi;
    /* TODO: Swap *lo and *hi while lo < hi (scaled pointer arithmetic: lo++, hi--). */
}

size_t patch_linked_nodes(node_t *head, uint32_t mask) {
    (void)head; (void)mask;
    /* TODO: Traverse until NULL, XORing p->word ^= mask. */
    return 0;
}

size_t copy_label_bounded(char *dst, size_t dst_cap, const char *src) {
    (void)dst; (void)dst_cap; (void)src;
    /* TODO: Bounded copy without strcpy; always write trailing '\0' when dst_cap > 0. */
    return 0;
}
