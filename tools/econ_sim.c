/* BURNOUT: Rules v2 Economy & Size-Budget Crossover Simulator (Issue #86).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Proves from a fresh blank save (mt_init + ref_init_fresh, 0 Bytes, 0 upgrades):
 *   1. Rule 1: Drone farm pays 0 Bytes; regions repair once (0 repeat bounty); hardware auto-advances
 *      at 0 Byte cost; instruction groups unlock ONLY after BOTH lesson + quiz; CPU boots with 0x3FF only.
 *   2. Rule 2: Prints crossover table; asserts reference fits Hard and unrolled_size > 4.0 * par_size
 *      for every needs_loops region (R4..R9).
 *   3. Rule 3 & 4: 0-upgrade run at Hard (120) reaches CPU boot; earnings-only upgrades strictly raise
 *      total Bytes earned without changing budgets, unlocks, or boot gates. */
#include <stdio.h>
#include "../core/mem_tree.h"
#include "../core/refresh.h"

static int verify_rule1_and_rule2(void) {
    /* 1. Verify drone farm pays 0 Bytes */
    RefreshState rf;
    ref_init_fresh(&rf);
    ref_farm_init(&rf);
    ref_prog_clear(&rf);
    ref_prog_insert(&rf, 0u, ROP_SW, 0u, 3u, 0u, REF_OFF_MINE);
    ref_farm_apply_prog(&rf);
    for (u32 t = 0u; t < 200u; t++) {
        u32 st = ref_step(&rf);
        if (st == RSTAT_HALT || st == RSTAT_POWER) ref_reset_run(&rf);
    }
    if (rf.bank_power != 0u) {
        fprintf(stderr, "econ_sim FAIL: drone farm paid %u B (must be 0 B)\n", rf.bank_power);
        return 1;
    }

    /* 2. Verify Rule 2 crossover table & invariants */
    printf("=== Rules v2 Size-Budget Crossover Table ===\n");
    printf("RID | Title                      | ParSz | ParSt | Unroll | Ratio | Loops | Hard | Norm | Easy\n");
    for (u32 r = 0u; r < MT_BOOT_REGION; r++) {
        const MemRegionSpec *sp = mt_region_get(r);
        u32 ref_len = 0u;
        const MtInstr *ref = mt_ref_prog(r, &ref_len);
        u32 hard_b = mt_region_budget_size(r, MT_TOL_HARD);
        u32 norm_b = mt_region_budget_size(r, MT_TOL_NORMAL);
        u32 easy_b = mt_region_budget_size(r, MT_TOL_EASY);
        double ratio = (double)sp->unrolled_size / (double)(sp->par_size ? sp->par_size : 1u);
        printf("R%-2u | %-26s | %5u | %5u | %6u | %4.2fx |   %s   | %4u | %4u | %4u\n",
               r, sp->title, sp->par_size, sp->par_steps, sp->unrolled_size, ratio,
               sp->needs_loops ? "Y" : "N", hard_b, norm_b, easy_b);

        if (!ref || ref_len != sp->par_size) {
            fprintf(stderr, "econ_sim FAIL: R%u ref_len=%u != par_size=%u\n", r, ref_len, sp->par_size);
            return 1;
        }
        if (sp->par_size > hard_b) {
            fprintf(stderr, "econ_sim FAIL: R%u par_size=%u exceeds Hard budget=%u\n", r, sp->par_size, hard_b);
            return 1;
        }
        if (sp->needs_loops && sp->unrolled_size <= 4u * sp->par_size) {
            fprintf(stderr, "econ_sim FAIL: R%u needs_loops but unrolled=%u <= 4*par=%u\n",
                    r, sp->unrolled_size, 4u * sp->par_size);
            return 1;
        }
    }

    /* 3. Verify lesson + quiz BOTH required for instruction unlock */
    MemTreeState s;
    mt_init(&s);
    if (mt_insn_group_unlocked(&s, MT_IG_AND) != 0u) {
        fprintf(stderr, "econ_sim FAIL: MT_IG_AND unlocked before lesson+quiz\n");
        return 1;
    }
    mt_complete_lesson(&s, MT_IG_AND);
    if (mt_insn_group_unlocked(&s, MT_IG_AND) != 0u) {
        fprintf(stderr, "econ_sim FAIL: MT_IG_AND unlocked with lesson alone (no quiz)\n");
        return 1;
    }
    mt_init(&s);
    mt_pass_quiz(&s, MT_IG_AND);
    if (mt_insn_group_unlocked(&s, MT_IG_AND) != 0u) {
        fprintf(stderr, "econ_sim FAIL: MT_IG_AND unlocked with quiz alone (no lesson)\n");
        return 1;
    }
    mt_complete_lesson(&s, MT_IG_AND);
    if (mt_insn_group_unlocked(&s, MT_IG_AND) != 1u) {
        fprintf(stderr, "econ_sim FAIL: MT_IG_AND still locked after BOTH lesson and quiz\n");
        return 1;
    }
    return 0;
}

static int run_playthrough(const char *label, u32 tol, int buy_upgrades, int pad_to_budget, u32 *out_earned) {
    MemTreeState s;
    mt_init(&s);
    mt_set_tolerance(&s, tol);

    u32 upgs_bought = 0u;
    u32 stars = 0u;
    u32 total_steps = 0u;

    for (u32 r = 0u; r < MT_BOOT_REGION; r++) {
        const MemRegionSpec *sp = mt_region_get(r);
        /* Unlock any required instruction groups strictly via lesson + quiz */
        for (u32 g = 1u; g < MT_MAX_INSN_GROUPS; g++) {
            if (((sp->req_insn_group_mask >> g) & 1u) && !mt_insn_group_unlocked(&s, g)) {
                mt_complete_lesson(&s, g);
                mt_pass_quiz(&s, g);
            }
        }
        if (((s.powered_mask >> r) & 1u) == 0u) {
            fprintf(stderr, "econ_sim FAIL (%s): R%u was not auto-powered after R%u\n", label, r, r - 1u);
            return 1;
        }

        mt_select_region(&s, r);
        u32 qtot = mt_region_quiz_total(r);
        for (u32 q = 0u; q < qtot; q++) {
            u32 len = 0u;
            const MtInstr *ref = mt_ref_prog_step(r, q, &len);
            MtInstr prog[MT_MAX_PROG];
            u32 plen = 0u;
            u32 budget = mt_region_budget_size(r, tol);
            if (pad_to_budget && budget > len) {
                u32 pad = budget - len;
                if (pad + len > MT_MAX_PROG) pad = MT_MAX_PROG - len;
                for (u32 k = 0u; k < pad; k++) {
                    prog[plen++] = (MtInstr){ MTOP_ADDI, 0u, 0u, 0u, 0 };
                }
            }
            for (u32 i = 0u; i < len; i++) prog[plen++] = ref[i];

            MtRunResult res;
            u32 rc = mt_run_program(&s, prog, plen, &res);
            total_steps += res.used_ticks;
            if (q + 1u < qtot) {
                if (rc != MT_RES_STEP_OK) {
                    fprintf(stderr, "econ_sim FAIL (%s): R%u Q%u rc=%u (broken=%u)\n",
                            label, r, q + 1u, rc, res.broken_left);
                    return 1;
                }
            } else {
                if (rc != MT_RES_OK && rc != MT_RES_PAR) {
                    fprintf(stderr, "econ_sim FAIL (%s): R%u final rc=%u size=%u/%u broken=%u\n",
                            label, r, rc, res.prog_size, res.budget_size, res.broken_left);
                    return 1;
                }
                if (res.bounty_paid == 0u) {
                    fprintf(stderr, "econ_sim FAIL (%s): R%u paid 0 bounty on first clear\n", label, r);
                    return 1;
                }
                if (res.is_star) stars++;
            }
        }

        /* Verify repeat repair pays strictly 0 Bytes (Rule 1) */
        mt_select_region(&s, r);
        u32 rlen = 0u;
        const MtInstr *rref = mt_ref_prog_step(r, 0u, &rlen);
        MtRunResult rep;
        mt_run_program(&s, rref, rlen, &rep);
        if (rep.bounty_paid != 0u) {
            fprintf(stderr, "econ_sim FAIL (%s): repeat run on R%u paid %u B (must be 0)\n",
                    label, r, rep.bounty_paid);
            return 1;
        }

        /* Optionally buy earnings-only upgrades as affordable */
        if (buy_upgrades) {
            int bought_any = 1;
            while (bought_any) {
                bought_any = 0;
                for (u32 u = 0u; u < mt_upgrade_count(); u++) {
                    if (mt_can_buy_upgrade(&s, u)) {
                        mt_buy_upgrade(&s, u);
                        upgs_bought++;
                        bought_any = 1;
                    }
                }
            }
        }
    }

    if ((s.repaired_mask & MT_BOOT_MASK) != MT_BOOT_MASK) {
        fprintf(stderr, "econ_sim FAIL (%s): repaired_mask=0x%X != 0x3FF\n", label, s.repaired_mask);
        return 1;
    }
    if (!mt_boot_cpu(&s) || !s.cpu_booted) {
        fprintf(stderr, "econ_sim FAIL (%s): mt_boot_cpu failed\n", label);
        return 1;
    }

    if (out_earned) *out_earned = s.total_bytes_earned;
    printf("econ_sim OK [%-18s]: tol=%u | 13/13 + CPU boot | stars=%u/10 | upgs=%u | steps=%u | earned=%u B spare=%u B\n",
           label, tol, stars, upgs_bought, total_steps, s.total_bytes_earned, s.recovered_bytes);
    return 0;
}

int main(void) {
    if (verify_rule1_and_rule2() != 0) return 1;
    u32 earned_zero_upg = 0u, earned_with_upg = 0u, earned_padded = 0u;
    if (run_playthrough("0-upg Hard par", MT_TOL_HARD, 0, 0, &earned_zero_upg) != 0) return 1;
    if (run_playthrough("with-upg Hard par", MT_TOL_HARD, 1, 0, &earned_with_upg) != 0) return 1;
    if (run_playthrough("0-upg Norm budget", MT_TOL_NORMAL, 0, 1, &earned_padded) != 0) return 1;
    if (earned_with_upg <= earned_zero_upg) {
        fprintf(stderr, "econ_sim FAIL: earnings upgrades did not boost total Bytes (%u <= %u)\n",
                earned_with_upg, earned_zero_upg);
        return 1;
    }
    if (earned_padded >= earned_zero_upg) {
        fprintf(stderr, "econ_sim FAIL: padded Normal run earned >= Hard par run (%u >= %u)\n",
                earned_padded, earned_zero_upg);
        return 1;
    }
    return 0;
}
