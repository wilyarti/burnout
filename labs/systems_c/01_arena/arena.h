#ifndef BURNOUT_ARENA_H
#define BURNOUT_ARENA_H

#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>

typedef struct {
    uint8_t *base;
    size_t   cap;
    size_t   offset;
    bool     used_mmap;
} arena_t;

/* Initialize an arena backed by anonymous mmap (falls back to aligned alloc if needed). */
bool arena_init(arena_t *a, size_t cap);

/* Allocate `size` bytes aligned to `align` (must be power of 2, 0 -> max_align_t). */
void *arena_alloc_aligned(arena_t *a, size_t size, size_t align);

/* Convenience: allocate `size` bytes with max_align_t alignment. */
void *arena_alloc(arena_t *a, size_t size);

/* Overflow-safe array allocation (OpenBSD reallocarray pattern). Returns NULL on overflow or OOM. */
void *arena_alloc_array(arena_t *a, size_t nmemb, size_t size, size_t align);

/* O(1) bulk free: resets offset back to 0 without unmapping memory. */
void arena_reset(arena_t *a);

/* Release backing memory back to the OS. */
void arena_destroy(arena_t *a);

#endif
