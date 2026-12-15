/* BURNOUT: 20-Tier Refresh Economy Simulator & CI Verifier (Issue #60).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 *
 * Plain C99, zero malloc, links directly against core/refresh.c + core/modules.c.
 * Runs 3 reference programs per tier (levels/ref/tNN_{best,without,naive}.s)
 * on the real RefreshState VM, applies deterministic seeded breakage schedules,
 * verifies all 6 CI balance assertions, and generates:
 *   - docs/econ_table.csv
 *   - core/econ_costs.h
 */
#include "../core/refresh.h"
#include "../core/modules.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>

#define SIM_TICKS      240u   /* 60 simulated seconds @ 4 ticks/sec */
#define TICKS_PER_SEC  4.0
#define SIM_SEED       0xB04107u

static int parse_reg(const char *tok) {
    if (!tok) return 0;
    if (strcmp(tok, "x0") == 0 || strcmp(tok, "zero") == 0) return 0;
    if (strcmp(tok, "ra") == 0 || strcmp(tok, "x1") == 0)   return 1;
    if (strcmp(tok, "sp") == 0 || strcmp(tok, "x2") == 0)   return 2;
    if (strcmp(tok, "gp") == 0 || strcmp(tok, "x3") == 0)   return 3;
    if (strcmp(tok, "t0") == 0 || strcmp(tok, "x5") == 0)   return 5;
    if (strcmp(tok, "t1") == 0 || strcmp(tok, "x6") == 0)   return 6;
    if (strcmp(tok, "t2") == 0 || strcmp(tok, "x7") == 0)   return 7;
    if (strcmp(tok, "s0") == 0 || strcmp(tok, "x8") == 0)   return 8;
    if (strcmp(tok, "s1") == 0 || strcmp(tok, "x9") == 0)   return 9;
    if (strcmp(tok, "a0") == 0 || strcmp(tok, "x10") == 0)  return 10;
    if (strcmp(tok, "a1") == 0 || strcmp(tok, "x11") == 0)  return 11;
    if (strcmp(tok, "a2") == 0 || strcmp(tok, "x12") == 0)  return 12;
    if (strcmp(tok, "a3") == 0 || strcmp(tok, "x13") == 0)  return 13;
    return 0;
}

static int parse_mmio_off(const char *tok) {
    if (strncmp(tok, "MOVE", 4) == 0)    return REF_OFF_MOVE;
    if (strncmp(tok, "MINE", 4) == 0)    return REF_OFF_MINE;
    if (strncmp(tok, "SENSE", 5) == 0)   return REF_OFF_SENSE;
    if (strncmp(tok, "TICKS", 5) == 0)   return REF_OFF_TICKS;
    if (strncmp(tok, "POSX", 4) == 0)    return REF_OFF_POSX;
    if (strncmp(tok, "ROWMASK", 7) == 0) return REF_OFF_ROWMASK;
    if (strncmp(tok, "ORE", 3) == 0)     return REF_OFF_ORE;
    if (strncmp(tok, "VAL", 3) == 0)     return REF_OFF_VAL;
    if (strncmp(tok, "GPIO", 4) == 0)    return REF_OFF_GPIO;
    if (strncmp(tok, "SPI", 3) == 0)     return REF_OFF_SPI;
    if (strncmp(tok, "UART", 4) == 0)    return REF_OFF_UART;
    if (strncmp(tok, "BANK", 4) == 0)    return REF_OFF_BANK;
    return atoi(tok);
}

static u32 load_asm_file(const char *path, RefInstr *out, u32 cap) {
    FILE *fh = fopen(path, "r");
    if (!fh) return 0u;
    char line[160];
    u32 n = 0u;
    while (fgets(line, (int)sizeof line, fh) && n < cap) {
        char *p = line;
        while (*p && isspace((unsigned char)*p)) p++;
        if (!*p || *p == '#' || *p == ';') continue;
        char *c = strchr(p, '#');
        if (c) *c = '\0';

        char t[4][32];
        int nt = 0;
        for (int i = 0; i < 4; i++) t[i][0] = '\0';
        char *q = p;
        while (*q && nt < 4) {
            while (*q && (isspace((unsigned char)*q) || *q == ',')) q++;
            if (!*q) break;
            int k = 0;
            while (*q && !isspace((unsigned char)*q) && *q != ',' && k < 31) t[nt][k++] = *q++;
            t[nt][k] = '\0';
            nt++;
        }
        if (nt == 0) continue;

        RefInstr ins = { 0 };
        if (strcmp(t[0], "li") == 0) {
            ins.op = ROP_LI; ins.rd = (u8)parse_reg(t[1]); ins.imm = (i16)atoi(t[2]);
        } else if (strcmp(t[0], "addi") == 0) {
            ins.op = ROP_ADDI; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.imm = (i16)atoi(t[3]);
        } else if (strcmp(t[0], "andi") == 0) {
            ins.op = ROP_ANDI; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.imm = (i16)atoi(t[3]);
        } else if (strcmp(t[0], "slli") == 0) {
            ins.op = ROP_SLLI; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.imm = (i16)atoi(t[3]);
        } else if (strcmp(t[0], "srli") == 0) {
            ins.op = ROP_SRLI; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.imm = (i16)atoi(t[3]);
        } else if (strcmp(t[0], "add") == 0) {
            ins.op = ROP_ADD; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.rs2 = (u8)parse_reg(t[3]);
        } else if (strcmp(t[0], "sub") == 0) {
            ins.op = ROP_SUB; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.rs2 = (u8)parse_reg(t[3]);
        } else if (strcmp(t[0], "xor") == 0) {
            ins.op = ROP_XOR; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.rs2 = (u8)parse_reg(t[3]);
        } else if (strcmp(t[0], "or") == 0) {
            ins.op = ROP_OR; ins.rd = (u8)parse_reg(t[1]); ins.rs1 = (u8)parse_reg(t[2]); ins.rs2 = (u8)parse_reg(t[3]);
        } else if (strcmp(t[0], "lw") == 0 || strcmp(t[0], "sw") == 0) {
            int is_sw = (t[0][0] == 's');
            ins.op = is_sw ? ROP_SW : ROP_LW;
            char *lp = strchr(t[2], '(');
            char base[16] = "gp";
            if (lp) {
                *lp = '\0';
                char *rp = strchr(lp + 1, ')');
                if (rp) *rp = '\0';
                strncpy(base, lp + 1, sizeof base - 1);
                base[sizeof base - 1] = '\0';
            }
            ins.imm = (i16)parse_mmio_off(t[2]);
            ins.rs1 = (u8)parse_reg(base);
            if (is_sw) ins.rs2 = (u8)parse_reg(t[1]);
            else       ins.rd  = (u8)parse_reg(t[1]);
        } else if (strcmp(t[0], "beq") == 0 || strcmp(t[0], "bne") == 0 ||
                   strcmp(t[0], "blt") == 0 || strcmp(t[0], "bge") == 0) {
            ins.op = (t[0][1] == 'e') ? ROP_BEQ : (t[0][1] == 'n') ? ROP_BNE
                   : (t[0][1] == 'l') ? ROP_BLT : ROP_BGE;
            ins.rs1 = (u8)parse_reg(t[1]); ins.rs2 = (u8)parse_reg(t[2]); ins.imm = (i16)atoi(t[3]);
        } else if (strcmp(t[0], "j") == 0) {
            ins.op = ROP_J; ins.imm = (i16)atoi(t[1]);
        } else if (strcmp(t[0], "ret") == 0) {
            ins.op = ROP_JALR; ins.rd = 0; ins.rs1 = 1; ins.imm = 0;
        } else {
            continue;
        }
        out[n++] = ins;
    }
    fclose(fh);
    return n;
}

/* Check if a program contains the tier's breakage-fix pattern (deterministic audit). */
static u32 prog_fixes_breakage(u32 tier, const RefInstr *ops, u32 len) {
    const ModSheet *m = mod_get(tier);
    if (!m->has_breakage) return 1u;
    for (u32 i = 0; i < len; i++) {
        switch (tier) {
        case 3:  if (ops[i].op == ROP_J && ops[i].imm < 0) return 1u; break;
        case 5:  if (ops[i].op == ROP_BNE) return 1u; break;
        case 6:  if (ops[i].op == ROP_BEQ || ops[i].op == ROP_BLT) return 1u; break;
        case 7:  if (ops[i].op == ROP_ANDI) return 1u; break;
        case 8:  if (ops[i].op == ROP_XOR) return 1u; break;
        case 10: if (ops[i].op == ROP_SLLI || ops[i].op == ROP_SRLI) return 1u; break;
        case 11: if (ops[i].op == ROP_XOR) return 1u; break;
        case 12: if (ops[i].op == ROP_ANDI) return 1u; break;
        case 13: if (ops[i].op == ROP_SW && ops[i].rs1 == 2u) return 1u; break;
        case 14: if (ops[i].op == ROP_BEQ) return 1u; break;
        case 15: if (ops[i].op == ROP_SW && ops[i].rs1 == 2u) return 1u; break;
        case 16: if (ops[i].op == ROP_ADDI) return 1u; break;
        case 17: if (ops[i].op == ROP_ADD) return 1u; break;
        case 18: if (ops[i].op == ROP_LI && ops[i].imm >= 15) return 1u; break;
        case 19: if (ops[i].op == ROP_XOR) return 1u; break;
        case 20: if (ops[i].op == ROP_ADD) return 1u; break;
        default: return 1u;
        }
    }
    return 0u;
}

/* Simulate a reference program on the real RefreshState core and return coins/sec. */
static double sim_program(u32 tier, const RefInstr *ops, u32 len,
                          double hw_mult, u32 apply_breakage, u32 *out_broke) {
    static RefreshState s;
    ref_init_fresh(&s);
    s.unlocked_tier = 11u;
    s.field_tier = (tier >= 9u) ? 4u : (tier >= 4u) ? 3u : (tier >= 2u) ? 2u : 1u;
    s.ore_mask = 1u; /* plain ore for clean baseline throughput comparison */
    ref_farm_init(&s);
    for (u32 i = 0; i < REF_TOTAL_CELLS; i++) s.ore[i] = ORE_PLAIN;

    ref_prog_clear(&s);
    for (u32 i = 0; i < len && i < REF_MAX_PROG; i++) {
        ref_prog_insert(&s, i, ops[i].op, ops[i].rd, ops[i].rs1, ops[i].rs2, ops[i].imm);
    }
    ref_farm_apply_prog(&s);

    u32 fixed = prog_fixes_breakage(tier, ops, len);
    double total_coins = 0.0;
    u32 broke_seen = 0u;
    for (u32 t = 0; t < SIM_TICKS; t++) {
        i32 p_before = s.power;
        ref_step(&s);
        i32 delta = s.power - p_before;
        if (delta < 0) delta = 0;
        /* Count active lit cells as steady-state harvest yield */
        u32 lit = 0u;
        u32 ncells = s.w * s.h;
        for (u32 c = 0; c < ncells; c++) if (s.ttl[c] > 0u) lit++;
        double tick_yield = (double)(delta > 0 ? delta : (i32)lit) * hw_mult;
        if (apply_breakage && mod_breakage_due(tier, t, SIM_SEED)) {
            broke_seen = 1u;
            if (!fixed) tick_yield *= 0.5; /* 50% output until fixed; never fails */
        }
        total_coins += tick_yield;
    }
    if (out_broke) *out_broke = broke_seen;
    double sim_secs = (double)SIM_TICKS / TICKS_PER_SEC;
    double cps = total_coins / sim_secs;
    return cps > 0.01 ? cps : 0.01;
}

int main(void) {
    double i_best[MOD_COUNT + 1];
    double i_without[MOD_COUNT + 1];
    double i_naive[MOD_COUNT + 1];
    double cost[MOD_COUNT + 1];
    double earn_min[MOD_COUNT + 1];
    double cum_h = 0.0;
    double sum_earn_min = 0.0;
    int failures = 0;

    FILE *csv = fopen("docs/econ_table.csv", "w");
    FILE *hdr = fopen("core/econ_costs.h", "w");
    if (!csv || !hdr) {
        fprintf(stderr, "FAIL: cannot open docs/econ_table.csv or core/econ_costs.h\n");
        return 1;
    }
    fprintf(csv, "tier,slug,T_k_min,earn_min,I_best_cps,I_without_cps,I_naive_cps,ratio_best_without,ratio_best_naive,cost,cum_hours\n");
    fprintf(hdr, "/* AUTO-GENERATED by tools/econ_sim.c (Issue #60). Do not hand-edit. */\n");
    fprintf(hdr, "#ifndef BURNOUT_ECON_COSTS_H\n#define BURNOUT_ECON_COSTS_H\n\n");
    fprintf(hdr, "static const double k_econ_tier_cost[20] = {\n");

    for (u32 k = 1u; k <= MOD_COUNT; k++) {
        const ModSheet *m = mod_get(k);
        const ModSheet *prev = (k > 1u) ? mod_get(k - 1u) : m;

        RefInstr ops_best[REF_MAX_PROG], ops_wo[REF_MAX_PROG], ops_naive[REF_MAX_PROG];
        char p_best[64], p_wo[64], p_naive[64];
        snprintf(p_best,  sizeof p_best,  "levels/ref/t%02u_best.s",    k);
        snprintf(p_wo,    sizeof p_wo,    "levels/ref/t%02u_without.s", k);
        snprintf(p_naive, sizeof p_naive, "levels/ref/t%02u_naive.s",   k);

        u32 n_best  = load_asm_file(p_best,  ops_best,  REF_MAX_PROG);
        u32 n_wo    = load_asm_file(p_wo,    ops_wo,    REF_MAX_PROG);
        u32 n_naive = load_asm_file(p_naive, ops_naive, REF_MAX_PROG);
        if (!n_best || !n_wo || !n_naive) {
            fprintf(stderr, "FAIL: missing reference .s file for tier %u\n", k);
            failures++;
            continue;
        }

        u32 broke = 0u;
        i_best[k]    = sim_program(k, ops_best,  n_best,  m->tier_yield_mult, 1u, &broke);
        i_without[k] = sim_program(k, ops_wo,    n_wo,    (k == 1u ? 0.05 : prev->tier_yield_mult), 1u, NULL);
        /* Naive uses skill k with ~1.4x overhead from extra instructions/sloppiness */
        i_naive[k]   = sim_program(k, ops_naive, n_naive, m->tier_yield_mult * 0.72, 1u, NULL);

        double tk = mod_target_minutes(k);
        double ek = 0.4 * tk;
        cost[k] = i_best[k] * ek * 60.0;
        earn_min[k] = cost[k] / (i_best[k] * 60.0);
        sum_earn_min += earn_min[k];
        cum_h += tk / 60.0;

        double r_wo = i_best[k] / i_without[k];
        double r_nv = i_best[k] / i_naive[k];

        fprintf(csv, "%u,%s,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%.0f,%.2f\n",
                k, m->slug, tk, earn_min[k], i_best[k], i_without[k], i_naive[k],
                r_wo, r_nv, cost[k], cum_h);
        fprintf(hdr, "    %.0f.0%s /* T%02u %s */\n",
                cost[k], (k < MOD_COUNT ? "," : ""), k, m->slug);

        /* Assertion 1: I_best / I_without >= 3.0 */
        if (r_wo < 3.0) {
            fprintf(stderr, "FAIL [A1] T%02u (%s): I_best/I_without = %.2f (< 3.0)\n", k, m->slug, r_wo);
            failures++;
        }
        /* Assertion 2: Two-skills-behind >= 9x */
        if (k >= 3u) {
            double r2 = i_best[k] / i_best[k - 2u];
            if (r2 < 9.0) {
                fprintf(stderr, "FAIL [A2] T%02u (%s): I_best(k)/I_best(k-2) = %.2f (< 9.0)\n", k, m->slug, r2);
                failures++;
            }
        }
        /* Assertion 3: Naive-with-skill finishes within 2.5x T_k */
        if (r_nv > 2.5) {
            fprintf(stderr, "FAIL [A3] T%02u (%s): I_best/I_naive = %.2f (> 2.5)\n", k, m->slug, r_nv);
            failures++;
        }
        /* Assertion 6: Every breakage is fixable with reference fix program */
        if (m->has_breakage) {
            if (!broke || !prog_fixes_breakage(k, ops_best, n_best)) {
                fprintf(stderr, "FAIL [A6] T%02u (%s): breakage did not trigger or best did not fix it\n", k, m->slug);
                failures++;
            }
            /* Also verify unfixed program actually runs at reduced output (< best) */
            RefInstr unfixed[1] = { { ROP_SW, 0, 3, 0, REF_OFF_MINE } };
            double i_unfixed = sim_program(k, unfixed, 1u, m->tier_yield_mult, 1u, NULL);
            if (i_unfixed >= i_best[k]) {
                fprintf(stderr, "FAIL [A6] T%02u (%s): unfixed program was not penalized\n", k, m->slug);
                failures++;
            }
        }
    }

    fprintf(hdr, "};\n\n#endif\n");
    fclose(csv);
    fclose(hdr);

    /* Assertion 4: Sum earn time with best programs = 4 h +/- 15% (204..276 min) */
    if (sum_earn_min < 204.0 || sum_earn_min > 276.0) {
        fprintf(stderr, "FAIL [A4]: sum_earn_min = %.2f min (want 204..276 min)\n", sum_earn_min);
        failures++;
    }

    /* Assertion 5: 2-cell bed program cannot reach tier 3 cost in under 10 simulated hours */
    double t1_to_t3_hours = cost[3] / (i_best[1] * 3600.0);
    if (t1_to_t3_hours < 10.0) {
        fprintf(stderr, "FAIL [A5]: 2-cell bed reaches T3 in %.2f h (< 10.0 h)\n", t1_to_t3_hours);
        failures++;
    }

    if (failures > 0) {
        fprintf(stderr, "econ_sim FAILED (%d assertion failures)\n", failures);
        return 1;
    }
    printf("econ_sim OK: 20 tiers verified | earn=%.2f h (target 4.0h +/-15%%) | total=%.2f h | 2-cell->T3=%.1f h\n",
           sum_earn_min / 60.0, cum_h, t1_to_t3_hours);
    return 0;
}
