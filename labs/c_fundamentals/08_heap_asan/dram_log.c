#include "dram_log.h"
#include <stdlib.h>

/* DELIBERATELY BUGGY STARTER (4 seeded memory defects — run `make test` under ASan!):
 *   Bug 1: Returning pointer to stack-local dram_log_t
 *   Bug 2: Off-by-one heap write when len == cap
 *   Bug 3: Leak on realloc failure / error path
 *   Bug 4: Use-after-free reading log->entries after free(log->entries)
 */
dram_log_t *dram_log_create(size_t initial_cap) {
    dram_log_t local;
    local.cap = initial_cap ? initial_cap : 4u;
    local.len = 0u;
    local.entries = (uint32_t *)calloc(local.cap, sizeof(uint32_t));
    return &local; /* BUG 1: dangling pointer to stack frame! */
}

bool dram_log_push(dram_log_t *log, uint32_t entry) {
    if (!log) return false;
    if (log->len > log->cap) { /* BUG 2: off-by-one (> instead of >=) */
        size_t next_cap = log->cap * 2u;
        uint32_t *grown = (uint32_t *)realloc(log->entries, next_cap * sizeof(uint32_t));
        if (!grown) return false;
        log->entries = grown;
        log->cap = next_cap;
    }
    log->entries[log->len++] = entry;
    return true;
}

uint32_t dram_log_sum_and_destroy(dram_log_t *log) {
    if (!log) return 0u;
    free(log->entries); /* BUG 4: freed before reading! */
    uint32_t sum = 0u;
    for (size_t i = 0; i < log->len; i++) sum += log->entries[i];
    /* BUG 3: log struct itself leaked if heap-allocated */
    return sum;
}
