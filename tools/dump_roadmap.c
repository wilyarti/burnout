/* BURNOUT: EMP repair. Programmatic curriculum & roadmap dumper.
 * Links directly against core C files and emits full JSON to stdout for
 * generating a navigatable HTML roadmap of all tracks, lessons, and quizzes. */
#include <stdio.h>
#include <stdint.h>
#include "../core/machine.h"
#include "../core/mem_tree.h"
#include "../core/coach.h"

static void emit_jstr(const char *s) {
    putchar('"');
    if (s) {
        for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
            unsigned char c = *p;
            if (c == '"') fputs("\\\"", stdout);
            else if (c == '\\') fputs("\\\\", stdout);
            else if (c == '\n') fputs("\\n", stdout);
            else if (c == '\r') fputs("\\r", stdout);
            else if (c == '\t') fputs("\\t", stdout);
            else if (c < 0x20) printf("\\u%04x", c);
            else putchar(c);
        }
    }
    putchar('"');
}

static const char *kind_name(u32 k) {
    switch (k) {
    case PK_CODE:    return "code";
    case PK_ENCODE:  return "encode";
    case PK_DECODE:  return "decode";
    case PK_ILLEGAL: return "illegal";
    case PK_GATES:   return "gates";
    case PK_CACHE:   return "cache";
    default:         return "code";
    }
}

int main(void) {
    init();
    MemTreeState mt;
    mt_init(&mt);

    puts("{");

    /* 1. Instruction groups (unlock bridge between Course Lessons & Hardware Bring-Up) */
    puts("  \"insn_groups\": [");
    for (u32 g = 0u; g < MT_MAX_INSN_GROUPS; g++) {
        const MtInsnGroup *ig = mt_insn_group_get(g);
        printf("    {\"id\": %u, \"chapter\": %u, \"lesson_puzzle\": %u, \"slug\": ",
               ig->id, ig->chapter, ig->lesson_puzzle);
        emit_jstr(ig->skill_id);
        fputs(", \"label\": ", stdout);
        emit_jstr(ig->name);
        fputs(", \"mnem\": ", stdout);
        emit_jstr(ig->mnemonic);
        printf("}%s\n", (g + 1u < MT_MAX_INSN_GROUPS) ? "," : "");
    }
    puts("  ],");

    /* 2. Track 1: Hardware Bring-Up Regions (R0..R10) + all verification quiz questions */
    puts("  \"regions\": [");
    for (u32 rid = 0u; rid < MT_MAX_REGIONS; rid++) {
        const MemRegionSpec *sp = mt_region_get(rid);
        u32 qtot = mt_region_quiz_total(rid);
        char preload[256];
        mt_fmt_preload_header(&mt, rid, preload, sizeof preload);

        printf("    {\"id\": %u, \"title\": ", rid);
        emit_jstr(sp->title);
        fputs(", \"fix_hint\": ", stdout);
        emit_jstr(sp->fix_hint);
        fputs(", \"req_insn\": ", stdout);
        emit_jstr(sp->req_insn);
        fputs(", \"preload\": ", stdout);
        emit_jstr(preload);
        printf(", \"rows\": %u, \"bits\": %u, \"fault\": %u, \"needs_loops\": %u, "
               "\"par_size\": %u, \"par_steps\": %u, \"unrolled_size\": %u, "
               "\"bytes_reward\": %u, \"req_ig_mask\": %u, \"chapter\": %u, \"lesson_puzzle\": %u, "
               "\"budgets\": {\"hard\": %u, \"normal\": %u, \"relaxed\": %u, \"easy\": %u}, "
               "\"questions\": [",
               sp->rows, sp->bits, sp->fault, sp->needs_loops,
               sp->par_size, sp->par_steps, sp->unrolled_size,
               sp->bytes_reward, sp->req_insn_group_mask, sp->chapter, sp->lesson_puzzle,
               mt_region_budget_size(rid, MT_TOL_HARD),
               mt_region_budget_size(rid, MT_TOL_NORMAL),
               mt_region_budget_size(rid, MT_TOL_RELAXED),
               mt_region_budget_size(rid, MT_TOL_EASY));

        for (u32 q = 0u; q < qtot; q++) {
            mt.repaired_mask = 0u;
            mt.quiz_step[rid] = (u8)q;
            mt_select_region(&mt, rid);
            u32 show_rows = sp->rows < 4u ? sp->rows : 4u;
            printf("{\"q\": %u, \"rows_total\": %u, \"sample_rows\": [", q + 1u, sp->rows);
            for (u32 r = 0u; r < show_rows; r++) {
                printf("{\"row\": %u, \"bad\": %u, \"good\": %u, \"dmg\": %u}%s",
                       r, mt.bad[r], mt.good[r], mt.dmg_table[r],
                       (r + 1u < show_rows) ? "," : "");
            }
            printf("]}%s", (q + 1u < qtot) ? "," : "");
        }
        printf("]}%s\n", (rid + 1u < MT_MAX_REGIONS) ? "," : "");
    }
    puts("  ],");

    /* 3. Track 2: All 67 RV32I Assembly Course Puzzles / Lessons */
    u32 n_puz = puzzle_count();
    puts("  \"puzzles\": [");
    for (u32 i = 0u; i < n_puz; i++) {
        puzzle_select(i);
        printf("    {\"id\": %u, \"chapter\": %u, \"lesson\": %u, \"round\": %u, \"kind\": ",
               i, puzzle_chapter(i), puzzle_lesson(i), puzzle_round(i));
        emit_jstr(kind_name(puzzle_kind(i)));
        fputs(", \"title\": ", stdout);
        puzzle_title(i); emit_jstr(text_str());
        fputs(", \"line\": ", stdout);
        puzzle_line(); emit_jstr(text_str());
        fputs(", \"intro\": ", stdout);
        puzzle_intro(); emit_jstr(text_str());
        fputs(", \"goal\": ", stdout);
        puzzle_goal(); emit_jstr(text_str());
        fputs(", \"hint\": ", stdout);
        puzzle_hint(); emit_jstr(text_str());
        fputs(", \"bonus\": ", stdout);
        puzzle_bonus(); emit_jstr(text_str());
        printf(", \"par_lines\": %u, \"par_cycles\": %u, \"nsets\": %u, \"nsol\": %u, \"allowed_ops\": [",
               puzzle_par_lines(), puzzle_par_cycles(), puzzle_nsets(), puzzle_nsol());

        u32 np = pal_count();
        int first = 1;
        for (u32 p = 0u; p < np; p++) {
            if (pal_allowed(p)) {
                if (!first) putchar(',');
                pal_name(p); emit_jstr(text_str());
                first = 0;
            }
        }
        fputs("], \"regs\": [", stdout);
        u32 nr = reg_count();
        first = 1;
        for (u32 r = 0u; r < nr; r++) {
            u32 role = reg_role(r);
            u32 val = reg_value(r);
            u32 want = reg_want(r);
            if (role != 0u || val != 0u) {
                if (!first) putchar(',');
                fputs("{\"name\": ", stdout);
                reg_name(r); emit_jstr(text_str());
                printf(", \"role\": %u, \"in\": %u, \"want\": %u}", role, val, want);
                first = 0;
            }
        }
        printf("]}%s\n", (i + 1u < n_puz) ? "," : "");
    }
    puts("  ]");
    puts("}");
    return 0;
}
