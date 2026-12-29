#include "scrub_abi.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    assert(scrub_dispatch(0, 0xAAAAu, 0x00FFu) == 0xAAAAu);
    assert(scrub_dispatch(1, 0x1234u, 0x00FFu) == 0x12CBu);
    assert(scrub_dispatch(2, 0xFFFFu, 0x0F0Fu) == 0xF0F0u);
    assert(scrub_dispatch(3, 0x00F0u, 0x000Fu) == 0x00FFu);
    assert(scrub_dispatch(9, 0xBEEFu, 0xFFFFu) == 0xBEEFu);

    fault_node_t ll = { 0x00005500u, NULL, NULL };
    fault_node_t rr = { 0x55550000u, NULL, NULL };
    fault_node_t l  = { 0x00FF0010u, &ll, NULL };
    fault_node_t r  = { 0xAA000100u, NULL, &rr };
    fault_node_t root = { 0x12340001u, &l, &r };

    uint32_t want = 0x12340001u ^ 0x00FF0010u ^ 0xAA000100u ^ 0x00005500u ^ 0x55550000u;
    assert(tree_xor_bounded(&root, 8u) == want);
    assert(tree_xor_bounded(&root, 1u) == 0x12340001u);
    assert(tree_xor_bounded(&root, 0u) == 0u);

    puts("PASS: 05_functions_abi");
    return 0;
}
