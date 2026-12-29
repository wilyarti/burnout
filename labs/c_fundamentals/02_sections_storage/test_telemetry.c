#include "telemetry.h"
#include <assert.h>
#include <stdio.h>

int main(void) {
    assert(g_dram_boot_magic == 0xB00710ADu);
    assert(g_dram_total_scrubs == 0u);
    assert(telemetry_tier_limit(0) == 16u);
    assert(telemetry_tier_limit(2) == 256u);
    assert(telemetry_tier_limit(9) == 1024u);

    assert(telemetry_record_scrub(10u) == 1u);
    assert(telemetry_record_scrub(42u) == 2u);
    assert(telemetry_record_scrub(15u) == 3u);
    assert(g_dram_total_scrubs == 67u);
    assert(telemetry_peak_burst() == 42u);

    telemetry_reset();
    assert(g_dram_total_scrubs == 0u);
    assert(telemetry_peak_burst() == 0u);
    /* static local sequence persists across telemetry_reset() */
    assert(telemetry_record_scrub(5u) == 4u);

    puts("PASS: 02_sections_storage");
    return 0;
}
