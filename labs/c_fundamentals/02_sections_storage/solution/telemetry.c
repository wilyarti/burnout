#include "../telemetry.h"

uint32_t g_dram_boot_magic = 0xB00710ADu; /* .data */
uint32_t g_dram_total_scrubs;             /* .bss  */

static uint32_t s_peak_burst;             /* internal linkage (.bss) */
static const uint32_t k_tier_limits[4] = { 16u, 64u, 256u, 1024u }; /* .rodata */

uint32_t telemetry_tier_limit(uint8_t tier) {
    return k_tier_limits[tier < 4u ? tier : 3u];
}

uint32_t telemetry_record_scrub(uint32_t count) {
    static uint32_t s_seq = 0u; /* persistent local (.bss) */
    g_dram_total_scrubs += count;
    if (count > s_peak_burst) s_peak_burst = count;
    return ++s_seq;
}

void telemetry_reset(void) {
    g_dram_total_scrubs = 0u;
    s_peak_burst = 0u;
}

uint32_t telemetry_peak_burst(void) {
    return s_peak_burst;
}
