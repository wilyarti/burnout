#ifndef BURNOUT_DRAM_LOG_H
#define BURNOUT_DRAM_LOG_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct {
    uint32_t *entries;
    size_t    len;
    size_t    cap;
} dram_log_t;

dram_log_t *dram_log_create(size_t initial_cap);
bool        dram_log_push(dram_log_t *log, uint32_t entry);
uint32_t    dram_log_sum_and_destroy(dram_log_t *log);

#endif
