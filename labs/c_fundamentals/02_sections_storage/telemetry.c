#include "telemetry.h"

/* TODO: Define g_dram_boot_magic = 0xB00710ADu (.data) and g_dram_total_scrubs = 0 (.bss). */
uint32_t g_dram_boot_magic = 0;
uint32_t g_dram_total_scrubs = 0;

uint32_t telemetry_tier_limit(uint8_t tier) {
    (void)tier;
    /* TODO: Return from a static const uint32_t table (.rodata): {16, 64, 256, 1024}. */
    return 0;
}

uint32_t telemetry_record_scrub(uint32_t count) {
    (void)count;
    /* TODO: Update g_dram_total_scrubs, track static file-scope peak burst,
     *       and increment & return a static local sequence counter. */
    return 0;
}

void telemetry_reset(void) {
    /* TODO: Zero g_dram_total_scrubs and private peak burst. */
}

uint32_t telemetry_peak_burst(void) {
    return 0;
}
