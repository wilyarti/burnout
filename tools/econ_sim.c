/* BURNOUT: Shipped Refresh Economy & Fresh-Save No-Stall Simulator (Issue #74).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Proves from a fresh save (mt_init, zero direct state edits) that:
 *   1. Both the reference-par bot and a "just inside budget" padded bot repair all 10 regions,
 *      unlock every single node in the unlock tree (all n/n levels), and boot the CPU.
 *   2. No stretch exceeds the current region's step budget without earning a bounty or unlock. */
#include <stdio.h>
#include "../core/mem_tree.h"

static int buy_cheapest_available(MemTreeState *s) {
    int bought_any = 0;
    for (;;) {
        int best = -1;
        u32 best_cost = 0xFFFFFFFFu;
        for (u32 u = 0u; u < mt_unlock_count(); u++) {
            if (mt_can_buy_unlock(s, u)) {
                u32 c = mt_unlock_get(u)->cost_bytes;
                if (c < best_cost) { best_cost = c; best = (int)u; }
            }
        }
        if (best < 0) break;
        mt_buy_unlock(s, (u32)best);
        bought_any = 1;
    }
    return bought_any;
}

static int run_fresh_save_sim(const char *label, int pad_to_budget) {
    MemTreeState s;
    mt_init(&s);
    u32 total_ticks = 0u;

    for (u32 step = 0u; step < 10u; step++) {
        u32 rid = s.active_region;
        if (rid >= 10u) break;
        u32 len = 0u;
        const MtInstr *ref = mt_ref_prog(rid, &len);
        if (!ref || len == 0u) {
            fprintf(stderr, "econ_sim FAIL (%s): missing ref prog for region %u\n", label, rid);
            return 1;
        }
        MtInstr prog[MT_MAX_PROG];
        u32 plen = 0u;
        u32 budget = mt_region_budget(rid);
        u32 par = mt_region_get(rid)->par;

        /* Optional: pad single-word or setup with NOPs (addi x0, x0, 0) up to exact budget */
        if (pad_to_budget && budget > par) {
            u32 pad = budget - par;
            if (pad + len > MT_MAX_PROG) pad = MT_MAX_PROG - len;
            for (u32 k = 0u; k < pad; k++) {
                prog[plen++] = (MtInstr){ MTOP_ADDI, 0u, 0u, 0u, 0 };
            }
        }
        for (u32 i = 0u; i < len; i++) prog[plen++] = ref[i];

        MtRunResult res;
        u32 rc = mt_run_program(&s, prog, plen, &res);
        if (rc != MT_RES_OK && rc != MT_RES_PAR) {
            fprintf(stderr, "econ_sim FAIL (%s): region %u failed rc=%u used=%u budget=%u broken=%u\n",
                    label, rid, rc, res.used_ticks, res.budget, res.broken_left);
            return 1;
        }
        if (res.bounty_paid == 0u) {
            fprintf(stderr, "econ_sim FAIL (%s): region %u paid 0 bounty (stall!)\n", label, rid);
            return 1;
        }
        if (res.used_ticks > res.budget) {
            fprintf(stderr, "econ_sim FAIL (%s): region %u exceeded budget (%u > %u)\n",
                    label, rid, res.used_ticks, res.budget);
            return 1;
        }
        total_ticks += res.used_ticks;
        buy_cheapest_available(&s);
    }

    if ((s.repaired_mask & 0x3FFu) != 0x3FFu) {
        fprintf(stderr, "econ_sim FAIL (%s): not all 10 regions repaired (mask=0x%X)\n",
                label, s.repaired_mask);
        return 1;
    }
    if (!mt_boot_cpu(&s) || !s.cpu_booted) {
        fprintf(stderr, "econ_sim FAIL (%s): CPU boot failed\n", label);
        return 1;
    }
    buy_cheapest_available(&s);

    /* Assert EVERY unlock node reached max_level from a fresh save */
    for (u32 u = 0u; u < mt_unlock_count(); u++) {
        u32 max_lv = mt_unlock_get(u)->max_level;
        if (s.unlock_lvl[u] < max_lv) {
            fprintf(stderr, "econ_sim FAIL (%s): unlock %u (%s) unreachable (%u/%u, spare=%u B)\n",
                    label, u, mt_unlock_get(u)->name, s.unlock_lvl[u], max_lv, s.recovered_bytes);
            return 1;
        }
    }

    double mins = (double)total_ticks / (4.0 * 60.0);
    printf("econ_sim OK [%s]: 10/10 regions + CPU boot | all %u unlocks maxed | %u ticks (%.2f min @ 4t/s) | earned=%u B spare=%u B\n",
           label, mt_unlock_count(), total_ticks, mins, s.total_bytes_earned, s.recovered_bytes);
    return 0;
}

int main(void) {
    if (run_fresh_save_sim("ref-par", 0) != 0) return 1;
    if (run_fresh_save_sim("just-in-budget", 1) != 0) return 1;
    return 0;
}
