#ifndef BURNOUT_TELEMETRY_H
#define BURNOUT_TELEMETRY_H

#include <stdint.h>

/* Externally linked global (.data: initialized to non-zero boot magic). */
extern uint32_t g_dram_boot_magic;

/* Externally linked global (.bss: zero-initialized before main()). */
extern uint32_t g_dram_total_scrubs;

/* Read-only threshold table (.rodata). */
uint32_t telemetry_tier_limit(uint8_t tier);

/* Record `count` scrubs; returns persistent per-call sequence id (static local). */
uint32_t telemetry_record_scrub(uint32_t count);

/* Reset module-private and global scrub counters. */
void telemetry_reset(void);

/* Read module-private (static file-scope) peak single-call burst. */
uint32_t telemetry_peak_burst(void);

#endif
