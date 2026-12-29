#ifndef BURNOUT_SCRUB_ABI_H
#define BURNOUT_SCRUB_ABI_H

#include <stddef.h>
#include <stdint.h>

typedef uint32_t (*scrub_fn)(uint32_t word, uint32_t mask);

typedef struct fault_node {
    uint32_t                 word;
    const struct fault_node *left;
    const struct fault_node *right;
} fault_node_t;

/* Dispatch `op` (0=nop, 1=xor, 2=and_not, 3=or) via function pointer table. */
uint32_t scrub_dispatch(uint8_t op, uint32_t word, uint32_t mask);

/* Recursively XOR all node words up to `max_depth` (depth 0 stops). */
uint32_t tree_xor_bounded(const fault_node_t *root, unsigned max_depth);

#endif
