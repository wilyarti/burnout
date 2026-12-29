#include "dram_log.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    dram_log_t *log = dram_log_create(2u);
    assert(log != NULL);
    uint32_t expected = 0u;
    for (uint32_t i = 1u; i <= 10u; i++) {
        assert(dram_log_push(log, i * 10u));
        expected += i * 10u;
    }
    assert(log->len == 10u && log->cap >= 10u);
    uint32_t total = dram_log_sum_and_destroy(log);
    assert(total == expected);

    puts("PASS: 08_heap_asan");
    return 0;
}
