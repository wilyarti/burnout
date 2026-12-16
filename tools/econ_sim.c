/* BURNOUT: Shipped Refresh Joined Economy & Real-Drone Progression Simulator (Issues #74, #84).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Proves from a fresh blank save (mt_init + ref_init_fresh + ref_farm_init, zero seeded currency) that:
 *   1. Unpowered regions & locked opcodes strictly return MT_RES_LOCKED.
 *   2. C-core tier gate (ref_unlock_next_gated) blocks Drone Tier r until Hardware Region r-1 is fixed.
 *   3. Unlock Tree and Region Power-Up Byte costs scale exponentially and cannot self-fund from bounties.
 *   4. Actually stepping the real RV32I Drone VM (ref_step) with unlocked farm programs, paying real
 *      grid/ore/upgrade/tier costs, funds all 10 Memory Tree regions (all quiz steps), maxes all 10
 *      Unlock Tree nodes (including DMA Boot Bus), and boots the CPU for both ref-par & just-in-budget runs. */
#include <stdio.h>
#include "../core/mem_tree.h"
#include "../core/refresh.h"

#define R_X0 0u
#define R_GP 3u
#define R_T0 5u
#define R_T1 6u
#define R_T2 7u
#define R_T3 28u

static int push_drone_op(RefreshState *rf, u32 op, u32 rd, u32 rs1, u32 rs2, i32 imm) {
    if (!ref_op_unlocked(rf, op, rs1, imm)) {
        fprintf(stderr, "econ_sim FAIL: attempted locked drone op=%u rs1=%u imm=%d at tier=%u\n",
                op, rs1, imm, rf->unlocked_tier);
        return 0;
    }
    return ref_prog_insert(rf, rf->prog_len, op, rd, rs1, rs2, imm) == 1u;
}

static int install_best_drone_prog(RefreshState *rf) {
    ref_prog_clear(rf);
    int ok = 1;
    if (rf->unlocked_tier == 0u || (rf->w == 1u && rf->h == 1u)) {
        ok &= push_drone_op(rf, ROP_SW, 0u, R_GP, R_X0, REF_OFF_MINE);
    } else if (rf->unlocked_tier == 1u) {
        ok &= push_drone_op(rf, ROP_LI, R_T0, 0u, 0u, 1);
        ok &= push_drone_op(rf, ROP_SW, 0u, R_GP, R_X0, REF_OFF_MINE);
        ok &= push_drone_op(rf, ROP_SW, 0u, R_GP, R_T0, REF_OFF_MOVE);
        ok &= push_drone_op(rf, ROP_SW, 0u, R_GP, R_X0, REF_OFF_MINE);
    } else if (rf->h == 1u || rf->unlocked_tier < 4u) {
        /* 1D infinite patrol loop (2x1 or 4x1) */
        ok &= push_drone_op(rf, ROP_LI, R_T0, 0u, 0u, 1);
        ok &= push_drone_op(rf, ROP_SW, 0u, R_GP, R_X0, REF_OFF_MINE);
        ok &= push_drone_op(rf, ROP_SW, 0u, R_GP, R_T0, REF_OFF_MOVE);
        ok &= push_drone_op(rf, ROP_J,  0u, 0u, 0u, -8);
    } else if (rf->upg_gyro > 0u) {
        /* 2D row/col sweep with real Gyro MOVED(gp) glitch sidestep */
        ok &= push_drone_op(rf, ROP_LI,   R_T0, 0u,   0u,   1);
        ok &= push_drone_op(rf, ROP_LI,   R_T1, 0u,   0u,   2);
        ok &= push_drone_op(rf, ROP_LI,   R_T2, 0u,   0u,   (i32)rf->w);
        ok &= push_drone_op(rf, ROP_SW,   0u,   R_GP, R_X0, REF_OFF_MINE);
        ok &= push_drone_op(rf, ROP_SW,   0u,   R_GP, R_T0, REF_OFF_MOVE);
        ok &= push_drone_op(rf, ROP_LW,   R_T3, R_GP, 0u,   REF_OFF_MOVED);
        ok &= push_drone_op(rf, ROP_BNE,  0u,   R_T3, R_X0, 8);
        ok &= push_drone_op(rf, ROP_SW,   0u,   R_GP, R_T1, REF_OFF_MOVE);
        ok &= push_drone_op(rf, ROP_ADDI, R_T2, R_T2, 0u,  -1);
        ok &= push_drone_op(rf, ROP_BNE,  0u,   R_T2, R_X0, -24);
        ok &= push_drone_op(rf, ROP_SW,   0u,   R_GP, R_T1, REF_OFF_MOVE);
        ok &= push_drone_op(rf, ROP_J,    0u,   0u,   0u,   -36);
    } else {
        /* 2D row/col sweep (4x4 / 8x8) */
        ok &= push_drone_op(rf, ROP_LI,   R_T0, 0u,   0u,   1);
        ok &= push_drone_op(rf, ROP_LI,   R_T1, 0u,   0u,   2);
        ok &= push_drone_op(rf, ROP_LI,   R_T2, 0u,   0u,   (i32)rf->w);
        ok &= push_drone_op(rf, ROP_SW,   0u,   R_GP, R_X0, REF_OFF_MINE);
        ok &= push_drone_op(rf, ROP_SW,   0u,   R_GP, R_T0, REF_OFF_MOVE);
        ok &= push_drone_op(rf, ROP_ADDI, R_T2, R_T2, 0u,  -1);
        ok &= push_drone_op(rf, ROP_BNE,  0u,   R_T2, R_X0, -12);
        ok &= push_drone_op(rf, ROP_SW,   0u,   R_GP, R_T1, REF_OFF_MOVE);
        ok &= push_drone_op(rf, ROP_J,    0u,   0u,   0u,   -24);
    }
    if (!ok) return 0;
    ref_farm_apply_prog(rf);
    return 1;
}

static int farm_until_bytes(MemTreeState *s, RefreshState *rf, u32 need_bytes, u32 *drone_ticks) {
    const u32 max_ticks = 200000u;
    u32 stepped = 0u;
    rf->bank_power = s->recovered_bytes;
    while (s->recovered_bytes < need_bytes) {
        if (stepped++ >= max_ticks) {
            fprintf(stderr, "econ_sim FAIL: drone could not earn %u B within %u ticks (have %u B, grid %ux%u, tier %u)\n",
                    need_bytes, max_ticks, s->recovered_bytes, rf->w, rf->h, rf->unlocked_tier);
            return 0;
        }
        u32 prev_bank = rf->bank_power;
        u32 st = ref_step(rf);
        (*drone_ticks)++;
        if (rf->bank_power > prev_bank) {
            mt_credit_drone_bytes(s, rf->bank_power - prev_bank);
            rf->bank_power = s->recovered_bytes;
        }
        if (st == RSTAT_HALT || st == RSTAT_LOW_POWER) {
            ref_reset_run(rf);
        }
    }
    return 1;
}

static int buy_drone_upgrades_if_ready(MemTreeState *s, RefreshState *rf, u32 *drone_ticks, u32 *upgs_bought) {
    int dirty = 0;

    /* Expand field whenever C-core field gate is met */
    while (rf->field_tier + 1u < REF_FIELD_TIERS &&
           ref_field_gate_met(rf->field_tier + 1u, s->repaired_mask)) {
        u32 cost = ref_field_cost(rf->field_tier + 1u);
        if (!farm_until_bytes(s, rf, cost, drone_ticks)) return 0;
        rf->bank_power = s->recovered_bytes;
        if (!ref_buy_field_gated(rf, s->repaired_mask)) return 0;
        s->recovered_bytes = rf->bank_power;
        (*upgs_bought)++;
        dirty = 1;
    }

    /* Once on 4x4+, buy Gyro (glitch dodge), Fade Lv1..3, Linked & Rich ores, Core 1 */
    if (rf->field_tier >= 3u) {
        if (rf->upg_gyro == 0u) {
            u32 cost = ref_upgrade_cost(rf, RUPG_GYRO);
            if (!farm_until_bytes(s, rf, cost, drone_ticks)) return 0;
            rf->bank_power = s->recovered_bytes;
            if (!ref_buy_upgrade(rf, RUPG_GYRO)) return 0;
            s->recovered_bytes = rf->bank_power;
            (*upgs_bought)++;
            dirty = 1;
        }
        if (((rf->ore_mask >> ORE_LINKED) & 1u) == 0u) {
            u32 cost = ref_ore_cost(ORE_LINKED);
            if (!farm_until_bytes(s, rf, cost, drone_ticks)) return 0;
            rf->bank_power = s->recovered_bytes;
            if (!ref_buy_ore(rf, ORE_LINKED)) return 0;
            s->recovered_bytes = rf->bank_power;
            (*upgs_bought)++;
        }
        if (((rf->ore_mask >> ORE_RICH) & 1u) == 0u) {
            u32 cost = ref_ore_cost(ORE_RICH);
            if (!farm_until_bytes(s, rf, cost, drone_ticks)) return 0;
            rf->bank_power = s->recovered_bytes;
            if (!ref_buy_ore(rf, ORE_RICH)) return 0;
            s->recovered_bytes = rf->bank_power;
            (*upgs_bought)++;
        }
        while (rf->upg_fade < (rf->field_tier >= 4u ? 5u : 2u)) {
            u32 cost = ref_upgrade_cost(rf, RUPG_FADE);
            if (!farm_until_bytes(s, rf, cost, drone_ticks)) return 0;
            rf->bank_power = s->recovered_bytes;
            if (!ref_buy_upgrade(rf, RUPG_FADE)) return 0;
            s->recovered_bytes = rf->bank_power;
            (*upgs_bought)++;
        }
    }
    if (rf->field_tier >= 4u && !rf->core1_unlocked) {
        if (!farm_until_bytes(s, rf, 1400u, drone_ticks)) return 0;
        rf->bank_power = s->recovered_bytes;
        if (!ref_buy_core1(rf)) return 0;
        s->recovered_bytes = rf->bank_power;
        (*upgs_bought)++;
    }

    if (dirty) {
        if (!install_best_drone_prog(rf)) return 0;
    }
    return 1;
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
    /* Verify fresh save starts with empty program, blocks unpowered R1, and C-core tier gate blocks Tier 1 */
    MemTreeState s;
    RefreshState rf;
    mt_init(&s);
    ref_init_fresh(&rf);
    ref_farm_init(&rf);
    if (s.prog_len != 0u || s.powered_mask != 1u) {
        fprintf(stderr, "econ_sim FAIL: mt_init must start with empty prog and only R0 powered\n");
        return 1;
    }
    if (ref_tier_gate_met(1u, s.repaired_mask) != 0u || ref_unlock_next_gated(&rf, s.repaired_mask) != 0u) {
        fprintf(stderr, "econ_sim FAIL: C-core tier gate must block Tier 1 before R0 is repaired\n");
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
    RefreshState rf;
    mt_init(&s);
    ref_init_fresh(&rf);
    ref_farm_init(&rf);
    if (!install_best_drone_prog(&rf)) return 1;

    u32 region_ticks = 0u;
    u32 drone_ticks = 0u;
    u32 upgs_bought = 0u;

    for (u32 r = 0u; r < 10u; r++) {
        const MemRegionSpec *sp = mt_region_get(r);

        /* 1. Advance Drone Code Tier up to sp->req_drone_tier using C-core gate & real Drone earnings */
        while (rf.unlocked_tier < sp->req_drone_tier) {
            u32 next_t = rf.unlocked_tier + 1u;
            u32 cost = ref_tier_unlock_cost(next_t);
            if (!farm_until_bytes(&s, &rf, cost, &drone_ticks)) return 1;
            rf.bank_power = s.recovered_bytes;
            if (!ref_unlock_next_gated(&rf, s.repaired_mask)) {
                fprintf(stderr, "econ_sim FAIL (%s): ref_unlock_next_gated failed for tier %u (mask=0x%X)\n",
                        label, next_t, s.repaired_mask);
                return 1;
            }
            s.recovered_bytes = rf.bank_power;
            if (!install_best_drone_prog(&rf)) return 1;
        }

        /* 2. Buy available field & farm upgrades gated by repaired regions */
        if (!buy_drone_upgrades_if_ready(&s, &rf, &drone_ticks, &upgs_bought)) return 1;

        /* 3. Buy all Unlock Tree prerequisites required for this region */
        for (u32 u = 0u; u < mt_unlock_count(); u++) {
            if (((sp->req_unlock_mask >> u) & 1u) && s.unlock_lvl[u] == 0u) {
                for (u32 p = 1u; p <= u; p++) {
                    if (s.unlock_lvl[p] == 0u) {
                        u32 ucost = mt_unlock_get(p)->cost_bytes;
                        if (!farm_until_bytes(&s, &rf, ucost, &drone_ticks)) return 1;
                        if (!mt_buy_unlock(&s, p)) {
                            fprintf(stderr, "econ_sim FAIL (%s): could not buy unlock %u\n", label, p);
                            return 1;
                        }
                        rf.bank_power = s.recovered_bytes;
                    }
                }
            }
        }

        /* 4. Pay exponential region stabilization power-up cost */
        if (((s.powered_mask >> r) & 1u) == 0u) {
            if (!farm_until_bytes(&s, &rf, sp->power_cost, &drone_ticks)) return 1;
            if (!mt_power_region(&s, r, rf.unlocked_tier)) {
                fprintf(stderr, "econ_sim FAIL (%s): mt_power_region(%u, %u) failed\n", label, r, rf.unlocked_tier);
                return 1;
            }
            rf.bank_power = s.recovered_bytes;
        }

        /* 5. Pass all multi-question quiz variants on powered region */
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
                rf.bank_power = s.recovered_bytes;
            }
            region_ticks += res.used_ticks;
        }
    }

    /* Max out remaining multi-level unlocks (e.g. SIMD Buffer 2/2) with real drone earnings */
    for (u32 u = 0u; u < mt_unlock_count(); u++) {
        while (s.unlock_lvl[u] < mt_unlock_get(u)->max_level) {
            u32 ucost = mt_unlock_get(u)->cost_bytes;
            if (!farm_until_bytes(&s, &rf, ucost, &drone_ticks)) return 1;
            if (!mt_buy_unlock(&s, u)) {
                fprintf(stderr, "econ_sim FAIL (%s): failed maxing unlock %u\n", label, u);
                return 1;
            }
            rf.bank_power = s.recovered_bytes;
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

    printf("econ_sim OK [%s]: 10/10 regions + CPU boot | all %u unlocks maxed | grid=%ux%u upgs=%u | region=%u t real_drone=%u t | earned=%u B spare=%u B\n",
           label, mt_unlock_count(), rf.w, rf.h, upgs_bought, region_ticks, drone_ticks, s.total_bytes_earned, s.recovered_bytes);
    return 0;
}

int main(void) {
    if (verify_exponential_curve_and_locks() != 0) return 1;
    if (run_joined_sim("ref-par", 0) != 0) return 1;
    if (run_joined_sim("just-in-budget", 1) != 0) return 1;
    return 0;
}
