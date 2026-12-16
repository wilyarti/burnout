/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause (see LICENSE)
 * Generates docs/course_map.json and docs/course_map.svg from core/coach.c. */
#include <stdio.h>
#include <stdlib.h>
#include "../core/coach.h"

static const char *kind_str(u8 k) {
    switch (k) {
    case CNODE_CHAPTER: return "chapter";
    case CNODE_UNLOCK:  return "unlock";
    case CNODE_REGION:  return "region";
    case CNODE_GOAL:    return "boot";
    default:            return "other";
    }
}

static const char *kind_fill(u8 k) {
    switch (k) {
    case CNODE_CHAPTER: return "#DBEAFE";
    case CNODE_UNLOCK:  return "#FEF3C7";
    case CNODE_REGION:  return "#DCFCE7";
    case CNODE_GOAL:    return "#F3E8FF";
    default:            return "#F1F5F9";
    }
}

static const char *kind_stroke(u8 k) {
    switch (k) {
    case CNODE_CHAPTER: return "#2563EB";
    case CNODE_UNLOCK:  return "#D97706";
    case CNODE_REGION:  return "#16A34A";
    case CNODE_GOAL:    return "#7C3AED";
    default:            return "#64748B";
    }
}

int main(void) {
    u32 n = coach_node_count();
    if (!coach_validate_dag() || !coach_prove_reachability() || !coach_validate_needs_teaches()) {
        fprintf(stderr, "gen_course_map: course graph validation failed!\n");
        return 1;
    }
    u32 crit = coach_critical_path_tenths();

    /* Compute topological depth for each node for clean layered SVG layout */
    u32 depth[COACH_MAX_NODES];
    u32 max_depth = 0u;
    for (u32 i = 0u; i < n; i++) depth[i] = 0u;
    for (u32 pass = 0u; pass < n; pass++) {
        for (u32 i = 0u; i < n; i++) {
            const CoachNode *cn = coach_node_get(i);
            for (u32 j = 0u; j < n; j++) {
                if ((cn->prereq_mask & (1ULL << j)) != 0ULL) {
                    if (depth[j] + 1u > depth[i]) depth[i] = depth[j] + 1u;
                }
            }
            if (depth[i] > max_depth) max_depth = depth[i];
        }
    }

    /* 1. Write docs/course_map.json */
    FILE *jf = fopen("docs/course_map.json", "w");
    if (!jf) { perror("docs/course_map.json"); return 1; }
    fprintf(jf, "{\n");
    fprintf(jf, "  \"goal_node_id\": %u,\n", coach_goal_node_id());
    fprintf(jf, "  \"critical_path_minutes\": %.1f,\n", (double)crit / 10.0);
    fprintf(jf, "  \"nodes\": [\n");
    for (u32 i = 0u; i < n; i++) {
        const CoachNode *cn = coach_node_get(i);
        fprintf(jf, "    {\"id\": %u, \"slug\": \"%s\", \"label\": \"%s\", \"kind\": \"%s\", "
                    "\"ref_id\": %u, \"skill_idx\": %u, \"depth\": %u, "
                    "\"cost_bytes\": %u, \"bounty_bytes\": %u, \"est_minutes\": %.1f, "
                    "\"prereqs\": [",
                cn->id, cn->slug, cn->label, kind_str(cn->kind),
                cn->ref_id, cn->skill_idx, depth[i],
                cn->cost_bytes, cn->bounty_bytes, (double)cn->est_tenths / 10.0);
        int first = 1;
        for (u32 j = 0u; j < n; j++) {
            if ((cn->prereq_mask & (1ULL << j)) != 0ULL) {
                fprintf(jf, "%s%u", first ? "" : ",", j);
                first = 0;
            }
        }
        fprintf(jf, "], \"teaches_mask\": %llu, \"needs_mask\": %llu}%s\n",
                (unsigned long long)cn->teaches_mask,
                (unsigned long long)cn->needs_mask,
                (i + 1u < n) ? "," : "");
    }
    fprintf(jf, "  ]\n}\n");
    fclose(jf);

    /* 2. Write docs/course_map.svg */
    u32 col_count[COACH_MAX_NODES];
    u32 row_idx[COACH_MAX_NODES];
    u32 max_rows = 1u;
    for (u32 d = 0u; d <= max_depth; d++) col_count[d] = 0u;
    for (u32 i = 0u; i < n; i++) {
        row_idx[i] = col_count[depth[i]]++;
        if (col_count[depth[i]] > max_rows) max_rows = col_count[depth[i]];
    }

    const u32 col_w = 185u;
    const u32 row_h = 84u;
    const u32 box_w = 152u;
    const u32 box_h = 54u;
    const u32 pad_x = 24u;
    const u32 pad_y = 56u;
    u32 svg_w = pad_x * 2u + (max_depth + 1u) * col_w;
    u32 svg_h = pad_y + max_rows * row_h + 36u;

    FILE *sf = fopen("docs/course_map.svg", "w");
    if (!sf) { perror("docs/course_map.svg"); return 1; }
    fprintf(sf, "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"%u\" height=\"%u\" viewBox=\"0 0 %u %u\">\n",
            svg_w, svg_h, svg_w, svg_h);
    fprintf(sf, "<rect width=\"100%%\" height=\"100%%\" fill=\"#F8FAFC\"/>\n");
    fprintf(sf, "<text x=\"24\" y=\"32\" font-family=\"system-ui,sans-serif\" font-size=\"16\" font-weight=\"700\" fill=\"#0F172A\">"
                "BURNOUT Course DAG (%u nodes, critical path %.1f min)</text>\n", n, (double)crit / 10.0);

    /* Edges */
    for (u32 i = 0u; i < n; i++) {
        const CoachNode *cn = coach_node_get(i);
        u32 x2 = pad_x + depth[i] * col_w;
        u32 y2 = pad_y + row_idx[i] * row_h + box_h / 2u;
        for (u32 j = 0u; j < n; j++) {
            if ((cn->prereq_mask & (1ULL << j)) != 0ULL) {
                u32 x1 = pad_x + depth[j] * col_w + box_w;
                u32 y1 = pad_y + row_idx[j] * row_h + box_h / 2u;
                u32 mx = (x1 + x2) / 2u;
                fprintf(sf, "<path d=\"M%u,%u C%u,%u %u,%u %u,%u\" fill=\"none\" stroke=\"#94A3B8\" stroke-width=\"1.5\"/>\n",
                        x1, y1, mx, y1, mx, y2, x2, y2);
            }
        }
    }

    /* Nodes */
    for (u32 i = 0u; i < n; i++) {
        const CoachNode *cn = coach_node_get(i);
        u32 x = pad_x + depth[i] * col_w;
        u32 y = pad_y + row_idx[i] * row_h;
        fprintf(sf, "<g>\n");
        fprintf(sf, "  <rect x=\"%u\" y=\"%u\" width=\"%u\" height=\"%u\" rx=\"8\" fill=\"%s\" stroke=\"%s\" stroke-width=\"1.8\"/>\n",
                x, y, box_w, box_h, kind_fill(cn->kind), kind_stroke(cn->kind));
        fprintf(sf, "  <text x=\"%u\" y=\"%u\" font-family=\"system-ui,sans-serif\" font-size=\"11\" font-weight=\"700\" fill=\"#0F172A\">%u. %s</text>\n",
                x + 8u, y + 20u, cn->id, cn->label);
        if (cn->cost_bytes > 0u) {
            fprintf(sf, "  <text x=\"%u\" y=\"%u\" font-family=\"monospace\" font-size=\"10\" fill=\"#475569\">%s | -%u B | %.1fm</text>\n",
                    x + 8u, y + 38u, cn->slug, cn->cost_bytes, (double)cn->est_tenths / 10.0);
        } else if (cn->bounty_bytes > 0u) {
            fprintf(sf, "  <text x=\"%u\" y=\"%u\" font-family=\"monospace\" font-size=\"10\" fill=\"#475569\">%s | +%u B | %.1fm</text>\n",
                    x + 8u, y + 38u, cn->slug, cn->bounty_bytes, (double)cn->est_tenths / 10.0);
        } else {
            fprintf(sf, "  <text x=\"%u\" y=\"%u\" font-family=\"monospace\" font-size=\"10\" fill=\"#475569\">%s | %.1fm</text>\n",
                    x + 8u, y + 38u, cn->slug, (double)cn->est_tenths / 10.0);
        }
        fprintf(sf, "</g>\n");
    }
    fprintf(sf, "</svg>\n");
    fclose(sf);

    printf("course_map OK: %u nodes, critical path = %.1f min -> docs/course_map.json + docs/course_map.svg\n",
           n, (double)crit / 10.0);
    return 0;
}
