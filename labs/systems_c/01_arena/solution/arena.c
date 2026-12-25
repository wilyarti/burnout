#define _GNU_SOURCE
#include "../arena.h"

#include <stdalign.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>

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
    if (!a || !a->base || size == 0) return NULL;
    if (align == 0) align = alignof(max_align_t);
    if ((align & (align - 1)) != 0) return NULL;

    size_t mask = align - 1;
    if (a->offset > SIZE_MAX - mask) return NULL;
    size_t aligned = (a->offset + mask) & ~mask;
    if (aligned > a->cap || size > a->cap - aligned) return NULL;

    void *ptr = a->base + aligned;
    a->offset = aligned + size;
    return ptr;
}

void *arena_alloc(arena_t *a, size_t size) {
    return arena_alloc_aligned(a, size, alignof(max_align_t));
}

void *arena_alloc_array(arena_t *a, size_t nmemb, size_t size, size_t align) {
    if (nmemb == 0 || size == 0) return NULL;
    if ((nmemb >= MUL_NO_OVERFLOW || size >= MUL_NO_OVERFLOW) &&
        nmemb > 0 && SIZE_MAX / nmemb < size) {
        return NULL;
    }
    return arena_alloc_aligned(a, nmemb * size, align);
}

void arena_reset(arena_t *a) {
    if (a) a->offset = 0;
}

void arena_destroy(arena_t *a) {
    if (!a || !a->base) return;
    if (a->used_mmap) munmap(a->base, a->cap);
    else free(a->base);
    memset(a, 0, sizeof(*a));
}
