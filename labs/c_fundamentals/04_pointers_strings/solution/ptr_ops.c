#include "../ptr_ops.h"

void reverse_words(uint32_t *lo, uint32_t *hi) {
    if (!lo || !hi) return;
    while (lo < hi) {
        uint32_t tmp = *lo;
        *lo = *hi;
        *hi = tmp;
        lo++;
        hi--;
    }
}

size_t patch_linked_nodes(node_t *head, uint32_t mask) {
    size_t n = 0;
    for (node_t *p = head; p != NULL; p = p->next) {
        p->word ^= mask;
        n++;
    }
    return n;
}

size_t copy_label_bounded(char *dst, size_t dst_cap, const char *src) {
    if (!dst || dst_cap == 0) return 0;
    if (!src) { dst[0] = '\0'; return 0; }
    size_t i = 0;
    while (i + 1 < dst_cap && src[i] != '\0') {
        dst[i] = src[i];
        i++;
    }
    dst[i] = '\0';
    return i;
}
