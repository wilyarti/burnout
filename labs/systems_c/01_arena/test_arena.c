#include "arena.h"

#include <assert.h>
#include <stdalign.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    arena_t a = {0};
    assert(arena_init(&a, 4096));

    /* 1. Basic allocation + default max_align_t alignment */
    uint8_t *b1 = arena_alloc_aligned(&a, 1, 1);
    assert(b1 != NULL);
    *b1 = 0xAB;

    void *p_max = arena_alloc(&a, 24);
    assert(p_max != NULL);
    assert(((uintptr_t)p_max % alignof(max_align_t)) == 0);

    /* 2. Cache-line (64B) alignment */
    void *p64 = arena_alloc_aligned(&a, 64, 64);
    assert(p64 != NULL);
    assert(((uintptr_t)p64 % 64) == 0);
    memset(p64, 0x55, 64);

    /* 3. Non-power-of-2 alignment rejected */
    assert(arena_alloc_aligned(&a, 16, 3) == NULL);

    /* 4. OpenBSD reallocarray-style multiplication overflow rejected */
    assert(arena_alloc_array(&a, (size_t)1 << 33, (size_t)1 << 33, 8) == NULL);
    assert(arena_alloc_array(&a, SIZE_MAX, 2, 8) == NULL);

    /* 5. Valid array allocation */
    uint32_t *arr = arena_alloc_array(&a, 16, sizeof(uint32_t), alignof(uint32_t));
    assert(arr != NULL);
    for (int i = 0; i < 16; i++) arr[i] = (uint32_t)(i * 3);
    assert(arr[15] == 45);

    /* 6. OOM rejection without corrupting offset */
    size_t prev_off = a.offset;
    assert(arena_alloc(&a, 4096) == NULL);
    assert(a.offset == prev_off);

    /* 7. O(1) bulk reset reuses the exact same base */
    arena_reset(&a);
    assert(a.offset == 0);
    void *again = arena_alloc(&a, 128);
    assert(again == a.base);

    arena_destroy(&a);
    puts("01_arena: ALL TESTS PASSED");
    return 0;
}
