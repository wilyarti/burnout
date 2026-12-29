#include "../scrub_abi.h"

static uint32_t fn_nop(uint32_t w, uint32_t m)     { (void)m; return w; }
static uint32_t fn_xor(uint32_t w, uint32_t m)     { return w ^ m; }
static uint32_t fn_andnot(uint32_t w, uint32_t m)  { return w & ~m; }
static uint32_t fn_or(uint32_t w, uint32_t m)      { return w | m; }

static const scrub_fn k_table[4] = { fn_nop, fn_xor, fn_andnot, fn_or };

uint32_t scrub_dispatch(uint8_t op, uint32_t word, uint32_t mask) {
    if (op >= 4u) return word;
    return k_table[op](word, mask);
}

uint32_t tree_xor_bounded(const fault_node_t *root, unsigned max_depth) {
    if (!root || max_depth == 0u) return 0u;
    uint32_t l = tree_xor_bounded(root->left, max_depth - 1u);
    uint32_t r = tree_xor_bounded(root->right, max_depth - 1u);
    return root->word ^ l ^ r;
}
