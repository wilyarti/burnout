#define _GNU_SOURCE
#include "arena.h"

#include <stdalign.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>

/* OpenBSD reallocarray(3) fast-path threshold: sqrt(SIZE_MAX + 1). */
#define MUL_NO_OVERFLOW ((size_t)1 << (sizeof(size_t) * 4))

bool arena_init(arena_t *a, size_t cap) {
    if (!a || cap == 0) return false;
    void *mem = mmap(NULL, cap, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (mem == MAP_FAILED) return false;
    a->base = (uint8_t *)mem;
    a->cap = cap;
    a->offset = 0;
    a->used_mmap = true;
    return true;
}

void *arena_alloc_aligned(arena_t *a, size_t size, size_t align) {
    /* TODO:
     * 1. Reject NULL arena or size == 0.
     * 2. Default align == 0 to alignof(max_align_t). Reject non-power-of-2 align.
     * 3. Round a->offset up to the next multiple of align WITHOUT integer overflow.
     * 4. Check (size > a->cap - aligned_off) rather than (aligned_off + size > a->cap).
     * 5. Advance a->offset and return a->base + aligned_off.
     */
    (void)a; (void)size; (void)align;
    return NULL;
}

void *arena_alloc(arena_t *a, size_t size) {
    return arena_alloc_aligned(a, size, alignof(max_align_t));
}

void *arena_alloc_array(arena_t *a, size_t nmemb, size_t size, size_t align) {
    /* TODO:
     * Guard against nmemb * size wrapping size_t using the OpenBSD MUL_NO_OVERFLOW check:
     * if ((nmemb >= MUL_NO_OVERFLOW || size >= MUL_NO_OVERFLOW) && nmemb > 0 && SIZE_MAX / nmemb < size) return NULL;
     * Then delegate to arena_alloc_aligned(a, nmemb * size, align).
     */
    (void)a; (void)nmemb; (void)size; (void)align;
    return NULL;
}

void arena_reset(arena_t *a) {
    /* TODO: O(1) reset of a->offset to 0 */
    (void)a;
}

void arena_destroy(arena_t *a) {
    if (!a || !a->base) return;
    if (a->used_mmap) munmap(a->base, a->cap);
    else free(a->base);
    memset(a, 0, sizeof(*a));
}
