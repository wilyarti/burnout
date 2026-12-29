#include "../dram_log.h"
#include <stdlib.h>

dram_log_t *dram_log_create(size_t initial_cap) {
    size_t cap = initial_cap ? initial_cap : 4u;
    if (cap > SIZE_MAX / sizeof(uint32_t)) return NULL;
    dram_log_t *log = (dram_log_t *)malloc(sizeof(*log));
    if (!log) return NULL;
    log->entries = (uint32_t *)calloc(cap, sizeof(uint32_t));
    if (!log->entries) {
        free(log);
        return NULL;
    }
    log->len = 0u;
    log->cap = cap;
    return log;
}

bool dram_log_push(dram_log_t *log, uint32_t entry) {
    if (!log) return false;
    if (log->len >= log->cap) {
        if (log->cap > SIZE_MAX / 2u / sizeof(uint32_t)) return false;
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
    uint32_t sum = 0u;
    for (size_t i = 0; i < log->len; i++) {
        sum += log->entries[i];
    }
    free(log->entries);
    free(log);
    return sum;
}
