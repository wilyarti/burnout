#include "scrub_abi.h"

uint32_t scrub_dispatch(uint8_t op, uint32_t word, uint32_t mask) {
    (void)op; (void)word; (void)mask;
    /* TODO: Build a static const scrub_fn table[4] and call table[op](word, mask). */
    return word;
}

uint32_t tree_xor_bounded(const fault_node_t *root, unsigned max_depth) {
    (void)root; (void)max_depth;
    /* TODO: Base case: !root || max_depth == 0 -> 0; else root->word ^ left ^ right. */
    return 0;
}
