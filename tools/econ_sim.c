/* BURNOUT: Shipped Refresh Joined Economy & Exponential Progression Simulator (Issue #74).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Proves from a fresh save (mt_init, zero cheat pre-loads) that:
 *   1. Unpowered regions & locked opcodes strictly return MT_RES_LOCKED (no hardware click-through).
 *   2. Unlock Tree and Region Power-Up Byte costs scale exponentially and cannot self-fund from bounties.
 *   3. Joining the Drone Code Byte economy (growing 1x1 -> 2x1 -> 4x1 -> 4x4 -> 8x8 + upgrades) with
 *      Hardware Region repairs lets both ref-par and just-in-budget players repair all 10 regions,
 *      max all 10 Unlock Tree nodes (including DMA Boot Bus), and boot the CPU. */
#include <stdio.h>
#include "../core/mem_tree.h"

/* Drone Code tier unlock costs (mirrors core/refresh.c k_tiers[0..9]) */
static const u32 k_drone_tier_cost[10] = {
    0u, 12u, 25u, 40u, 60u, 90u, 130u, 180u, 240u, 320u
};

/* Modeled Drone Bytes/tick yield once the player invests in grid + speed + faults + ARM64/Bank1 */
static const u32 k_drone_bpt[10] = {
    1u, 2u, 4u, 8u, 18u, 36u, 75u, 150u, 300u, 550u
};

static void earn_drone_bytes(MemTreeState *s, u32 need_bytes, u32 bpt, u32 *drone_ticks) {
    if (s->recovered_bytes >= need_bytes) return;
    u32 diff = need_bytes - s->recovered_bytes;
    u32 ticks = (diff + bpt - 1u) / bpt;
    u32 earned = ticks * bpt;
    s->recovered_bytes += earned;
    s->total_bytes_earned += earned;
    *drone_ticks += ticks;
}

static int verify_exponential_curve_and_locks(void) {
    /* Verify Unlock Tree costs strictly escalate exponentially (U1..U9) */
    for (u32 u = 2u; u < mt_unlock_count(); u++) {
        u32 prev = mt_unlock_get(u - 1u)->cost_bytes;
        u32 cur  = mt_unlock_get(u)->cost_bytes;
        if (cur < prev * 2u) {
            fprintf(stderr, "econ_sim FAIL: unlock %u cost %u < 2x prev %u\n", u, cur, prev);
            return 1;
        }
    }
    /* Verify Region Power-Up costs strictly escalate exponentially (R1..R9) and exceed prior bounty */
    for (u32 r = 2u; r < 10u; r++) {
        u32 prev = mt_region_get(r - 1u)->power_cost;
        u32 cur  = mt_region_get(r)->power_cost;
        u32 prev_max_bounty = mt_calc_bounty(mt_region_get(r - 1u)->bytes_reward,
                                             mt_region_get(r - 1u)->par,
                                             mt_region_budget(r - 1u),
                                             mt_region_get(r - 1u)->par);
        if (cur < prev * 2u) {
            fprintf(stderr, "econ_sim FAIL: region %u power_cost %u < 2x prev %u\n", r, cur, prev);
            return 1;
        }
        if (prev_max_bounty >= cur) {
            fprintf(stderr, "econ_sim FAIL: region %u par bounty %u self-funds R%u power_cost %u\n",
                    r - 1u, prev_max_bounty, r, cur);
            return 1;
        }
    }
    /* Verify fresh save starts with empty program and blocks unpowered R1 */
    MemTreeState s;
    mt_init(&s);
    if (s.prog_len != 0u || s.powered_mask != 1u) {
        fprintf(stderr, "econ_sim FAIL: mt_init must start with empty prog and only R0 powered\n");
        return 1;
    }
    mt_select_region(&s, 1u);
    u32 n1 = 0u;
    const MtInstr *ref1 = mt_ref_prog(1u, &n1);
    MtRunResult res;
    if (mt_run_program(&s, ref1, n1, &res) != MT_RES_LOCKED) {
        fprintf(stderr, "econ_sim FAIL: unpowered R1 did not return MT_RES_LOCKED (got %u)\n", res.outcome);
        return 1;
    }
    return 0;
}

static int run_joined_sim(const char *label, int pad_to_budget) {
    MemTreeState s;
    mt_init(&s);
    u32 drone_tier = 0u;
    u32 region_ticks = 0u;
    u32 drone_ticks = 0u;

    for (u32 r = 0u; r < 10u; r++) {
        const MemRegionSpec *sp = mt_region_get(r);

        /* 1. Advance Drone Code Tier up to sp->req_drone_tier (requires prior region fixed + Bytes) */
        while (drone_tier < sp->req_drone_tier) {
            u32 next_t = drone_tier + 1u;
            earn_drone_bytes(&s, k_drone_tier_cost[next_t], k_drone_bpt[drone_tier], &drone_ticks);
            s.recovered_bytes -= k_drone_tier_cost[next_t];
            drone_tier = next_t;
        }

        /* 2. Buy all Unlock Tree prerequisites required for this region */
        for (u32 u = 0u; u < mt_unlock_count(); u++) {
            if (((sp->req_unlock_mask >> u) & 1u) && s.unlock_lvl[u] == 0u) {
                /* Buy any parent unlocks in order first */
                for (u32 p = 1u; p <= u; p++) {
                    if (s.unlock_lvl[p] == 0u) {
                        u32 ucost = mt_unlock_get(p)->cost_bytes;
                        earn_drone_bytes(&s, ucost, k_drone_bpt[drone_tier], &drone_ticks);
                        if (!mt_buy_unlock(&s, p)) {
                            fprintf(stderr, "econ_sim FAIL (%s): could not buy unlock %u\n", label, p);
                            return 1;
                        }
                    }
                }
            }
        }

        /* 3. Pay exponential region stabilization power-up cost */
        if (((s.powered_mask >> r) & 1u) == 0u) {
            earn_drone_bytes(&s, sp->power_cost, k_drone_bpt[drone_tier], &drone_ticks);
            if (!mt_power_region(&s, r, drone_tier)) {
                fprintf(stderr, "econ_sim FAIL (%s): mt_power_region(%u, %u) failed\n", label, r, drone_tier);
                return 1;
            }
        }

        /* 4. Pass all multi-question quiz variants on powered region */
        mt_select_region(&s, r);
        u32 qtot = mt_region_quiz_total(r);
        for (u32 q = 0u; q < qtot; q++) {
            u32 len = 0u;
            const MtInstr *ref = mt_ref_prog_step(r, q, &len);
            if (!ref || len == 0u) {
                fprintf(stderr, "econ_sim FAIL (%s): missing ref prog for region %u step %u\n", label, r, q);
                return 1;
            }
            MtInstr prog[MT_MAX_PROG];
            u32 plen = 0u;
            u32 budget = mt_region_budget(r);
            u32 par = sp->par;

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
            if (q + 1u < qtot) {
                if (rc != MT_RES_STEP_OK) {
                    fprintf(stderr, "econ_sim FAIL (%s): region %u Q%u expected STEP_OK got rc=%u\n",
                            label, r, q + 1u, rc);
                    return 1;
                }
            } else {
                if (rc != MT_RES_OK && rc != MT_RES_PAR) {
                    fprintf(stderr, "econ_sim FAIL (%s): region %u final Q failed rc=%u used=%u budget=%u broken=%u\n",
                            label, r, rc, res.used_ticks, res.budget, res.broken_left);
                    return 1;
                }
                if (res.bounty_paid == 0u) {
                    fprintf(stderr, "econ_sim FAIL (%s): region %u paid 0 bounty\n", label, r);
                    return 1;
                }
            }
            region_ticks += res.used_ticks;
        }
    }

    /* Max out remaining multi-level unlocks (e.g. SIMD Buffer 2/2) */
    for (u32 u = 0u; u < mt_unlock_count(); u++) {
        while (s.unlock_lvl[u] < mt_unlock_get(u)->max_level) {
            u32 ucost = mt_unlock_get(u)->cost_bytes;
            earn_drone_bytes(&s, ucost, k_drone_bpt[drone_tier], &drone_ticks);
            if (!mt_buy_unlock(&s, u)) {
                fprintf(stderr, "econ_sim FAIL (%s): failed maxing unlock %u\n", label, u);
                return 1;
            }
        }
    }

    if ((s.repaired_mask & 0x3FFu) != 0x3FFu) {
        fprintf(stderr, "econ_sim FAIL (%s): not all 10 regions repaired (mask=0x%X)\n", label, s.repaired_mask);
        return 1;
    }
    if (!mt_boot_cpu(&s) || !s.cpu_booted) {
        fprintf(stderr, "econ_sim FAIL (%s): CPU boot failed\n", label);
        return 1;
    }

    printf("econ_sim OK [%s]: 10/10 regions + CPU boot | all %u unlocks maxed | region=%u t drone=%u t | earned=%u B spare=%u B\n",
           label, mt_unlock_count(), region_ticks, drone_ticks, s.total_bytes_earned, s.recovered_bytes);
    return 0;
}

int main(void) {
    if (verify_exponential_curve_and_locks() != 0) return 1;
    if (run_joined_sim("ref-par", 0) != 0) return 1;
    if (run_joined_sim("just-in-budget", 1) != 0) return 1;
    return 0;
}
