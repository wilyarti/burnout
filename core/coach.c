/* BURNOUT: Progression Engine — Course State Machine, BKT Mastery, Monitors,
 * 4-Level Hint Ladder, Telemetry Ring & JSON Snapshot (Issue #78).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, static tables, zero heap allocation, zero libc/WASM imports. */
#include "coach.h"

#ifdef __wasm__
#define CH_EXPORT __attribute__((visibility("default")))
#else
#define CH_EXPORT
#endif

#define B(n) (1ULL << (n))
#define SK(s) (1ULL << (s))

/* 26-node Course State Machine (DFA over done_mask bitsets).
 * Chapters: 0..5 | Unlocks: 6..14 | Regions: 15..24 | Goal: 25 (CPU_BOOT).
 * Every region's needs_mask is guaranteed subset of union(teaches_mask of prereqs). */
static const CoachNode k_course_nodes[COACH_MAX_NODES] = {
    /* Chapters (0..5) — optional/recommended lessons teaching skills */
    {  0, CNODE_CHAPTER, 0u, CSK_XORI,   0ULL,                   SK(CSK_XORI),                                           0ULL,       0u,   0u, 20u, "ch0_boot",   "Ch 0 · Boot Camp (xori, li, addi)" },
    {  1, CNODE_CHAPTER, 5u, CSK_ANDI,   B(0),                   SK(CSK_ANDI)|SK(CSK_ORI)|SK(CSK_SHIFT),                 0ULL,       0u,   0u, 30u, "ch4_bits",   "Ch 5 · Bit Masks & Shifts" },
    {  2, CNODE_CHAPTER, 3u, CSK_BRANCH, B(1),                   SK(CSK_BRANCH)|SK(CSK_XOR)|SK(CSK_JAL),                 0ULL,       0u,   0u, 35u, "ch2_branch", "Ch 3 · Branches, Loops & XOR" },
    {  3, CNODE_CHAPTER, 6u, CSK_LWSW,   B(2),                   SK(CSK_LWSW),                                           0ULL,       0u,   0u, 35u, "ch5_mem",    "Ch 6 · Memory Load/Store" },
    {  4, CNODE_CHAPTER, 7u, CSK_SIMD,   B(3),                   SK(CSK_SIMD),                                           0ULL,       0u,   0u, 30u, "ch6_simd",   "Ch 7 · SIMD Vector Ops" },
    {  5, CNODE_CHAPTER, 9u, CSK_ECALL,  B(4),                   SK(CSK_ECALL),                                          0ULL,       0u,   0u, 25u, "ch8_irq",    "Ch 9 · System Boot & ecall" },

    /* Instruction Group Unlocks (6..14) — Rules v2: unlocked by lesson + quiz (0 Byte cost) */
    {  6, CNODE_UNLOCK,  1u, CSK_ANDI,   B(15),                  SK(CSK_ANDI),                                           0ULL,       0u,   0u,  5u, "ul_andi",    "Lesson+Quiz: andi / and" },
    {  7, CNODE_UNLOCK,  2u, CSK_ORI,    B(6),                   SK(CSK_ORI),                                            0ULL,       0u,   0u,  5u, "ul_ori",     "Lesson+Quiz: ori / or" },
    {  8, CNODE_UNLOCK,  3u, CSK_SHIFT,  B(7),                   SK(CSK_SHIFT),                                          0ULL,       0u,   0u,  5u, "ul_shift",   "Lesson+Quiz: srli / slli" },
    {  9, CNODE_UNLOCK,  5u, CSK_LWSW,   B(8),                   SK(CSK_LWSW),                                           0ULL,       0u,   0u,  5u, "ul_lwsw",    "Lesson+Quiz: lw / sw / lbu" },
    { 10, CNODE_UNLOCK,  4u, CSK_BRANCH, B(9),                   SK(CSK_BRANCH),                                         0ULL,       0u,   0u,  5u, "ul_branch",  "Lesson+Quiz: beq / bne / blt" },
    { 11, CNODE_UNLOCK,  6u, CSK_XOR,    B(10),                  SK(CSK_XOR),                                            0ULL,       0u,   0u,  5u, "ul_xor",     "Lesson+Quiz: xor / add / sub" },
    { 12, CNODE_UNLOCK,  7u, CSK_JAL,    B(11),                  SK(CSK_JAL),                                            0ULL,       0u,   0u,  5u, "ul_jal",     "Lesson+Quiz: jal / ret" },
    { 13, CNODE_UNLOCK,  8u, CSK_SIMD,   B(11),                  SK(CSK_SIMD),                                           0ULL,       0u,   0u,  5u, "ul_simd",    "Optional: Ch 7 SIMD" },
    { 14, CNODE_UNLOCK,  9u, CSK_ECALL,  B(12),                  SK(CSK_ECALL),                                          0ULL,       0u,   0u,  5u, "ul_dma",     "Ready: CPU Boot Sequence" },

    /* Memory Tree Regions (15..27) — 13 gentle lockstep RV32I stages (1 new concept per stage) */
    { 15, CNODE_REGION,  0u, CSK_XORI,   B(0),                   SK(CSK_XORI),   SK(CSK_XORI),                                              0u,   40u, 15u, "reg0_bit",     "R0 · PWR_EN Latch (1-bit)" },
    { 16, CNODE_REGION,  1u, CSK_ANDI,   B(6)|B(15),             SK(CSK_ANDI),   SK(CSK_ANDI),                                              0u,   80u, 15u, "reg1_nib",     "R1 · FAULT_CLR Mask (4-bit)" },
    { 17, CNODE_REGION,  2u, CSK_ORI,    B(7)|B(16),             SK(CSK_ORI),    SK(CSK_ORI),                                               0u,  160u, 15u, "reg2_byte",    "R2 · PERIPH_EN Reg (8-bit)" },
    { 18, CNODE_REGION,  3u, CSK_SHIFT,  B(8)|B(17),             SK(CSK_SHIFT),  SK(CSK_SHIFT),                                             0u,  240u, 15u, "reg3_shift",   "R3 · BIT_SHIFT Reg (8-bit)" },
    { 19, CNODE_REGION,  4u, CSK_LWSW,   B(9)|B(18),             SK(CSK_LWSW),   SK(CSK_LWSW),                                              0u,  320u, 20u, "reg4_cell",    "R4 · DRAM_CFG Reg (1×8)" },
    { 20, CNODE_REGION,  5u, CSK_LWSW,   B(9)|B(19),             SK(CSK_LWSW),   SK(CSK_LWSW),                                              0u,  480u, 20u, "reg5_pair",    "R5 · DRAM_PAIR Stride (2×8)" },
    { 21, CNODE_REGION,  6u, CSK_BRANCH, B(10)|B(20),            SK(CSK_BRANCH), SK(CSK_BRANCH)|SK(CSK_LWSW),                               0u,  640u, 25u, "reg6_loop",    "R6 · DRAM_LOOP Count (10×8)" },
    { 22, CNODE_REGION,  7u, CSK_ANDI,   B(10)|B(21),            SK(CSK_ANDI),   SK(CSK_BRANCH)|SK(CSK_ANDI)|SK(CSK_LWSW),                  0u,  800u, 25u, "reg7_scrub",   "R7 · DRAM Bank Scrub (12×8)" },
    { 23, CNODE_REGION,  8u, CSK_SHIFT,  B(10)|B(22),            SK(CSK_SHIFT),  SK(CSK_SHIFT)|SK(CSK_BRANCH)|SK(CSK_LWSW),                 0u, 1200u, 25u, "reg8_rxsync",  "R8 · RX Bit-Slip Align (12×8)" },
    { 24, CNODE_REGION,  9u, CSK_XOR,    B(11)|B(23),            SK(CSK_XOR),    SK(CSK_XOR)|SK(CSK_BRANCH)|SK(CSK_LWSW),                   0u, 2000u, 30u, "reg9_fb",      "R9 · OLED Framebuffer (16×16)" },
    { 25, CNODE_REGION, 10u, CSK_BRANCH, B(11)|B(24),            SK(CSK_BRANCH), SK(CSK_BRANCH)|SK(CSK_LWSW)|SK(CSK_XOR),                   0u, 3600u, 35u, "reg10_holes",  "R10 · Bad-Page Table (16×32)" },
    { 26, CNODE_REGION, 11u, CSK_SHIFT,  B(11)|B(25),            SK(CSK_SHIFT),  SK(CSK_ANDI)|SK(CSK_SHIFT)|SK(CSK_BRANCH)|SK(CSK_LWSW),    0u, 6400u, 45u, "reg11_ring",   "R11 · DMA Ring Buffer (16×32)" },
    { 27, CNODE_REGION, 12u, CSK_JAL,    B(12)|B(26),            SK(CSK_JAL),    SK(CSK_JAL)|SK(CSK_BRANCH)|SK(CSK_LWSW)|SK(CSK_XOR),       0u,12800u, 55u, "reg12_remap",  "R12 · Spare-Row PPR (32×32)" },

    /* Goal Node (28) — Rules v2: strictly requires all 13 memory regions repaired (R0..R12) ONLY */
    { 28, CNODE_GOAL,   13u, CSK_ECALL,  B(27),                  SK(CSK_ECALL),  0ULL,                                     0u,25000u,10u, "cpu_boot",    "CPU Boot Core" }
};

/* ---------- Tiny zero-libc string/JSON writer ---------- */
typedef struct {
    char *buf;
    u32   cap;
    u32   len;
} StrW;

static void sw_ch(StrW *w, char c) {
    if (w->len + 1u < w->cap) {
        w->buf[w->len++] = c;
        w->buf[w->len] = '\0';
    }
}

static void sw_str(StrW *w, const char *s) {
    if (!s) return;
    while (*s) sw_ch(w, *s++);
}

static void sw_jstr(StrW *w, const char *s) {
    sw_ch(w, '"');
    if (s) {
        while (*s) {
            char c = *s++;
            if (c == '"' || c == '\\') { sw_ch(w, '\\'); sw_ch(w, c); }
            else if (c == '\n') { sw_ch(w, '\\'); sw_ch(w, 'n'); }
            else if ((unsigned char)c >= 32u) sw_ch(w, c);
        }
    }
    sw_ch(w, '"');
}

static void sw_u32(StrW *w, u32 v) {
    char tmp[16];
    u32 n = 0u;
    if (v == 0u) { sw_ch(w, '0'); return; }
    while (v > 0u && n < 16u) { tmp[n++] = (char)('0' + (v % 10u)); v /= 10u; }
    while (n > 0u) sw_ch(w, tmp[--n]);
}

static void sw_i32(StrW *w, i32 v) {
    if (v < 0) { sw_ch(w, '-'); sw_u32(w, (u32)(-(v + 1)) + 1u); }
    else sw_u32(w, (u32)v);
}

static void sw_hex32(StrW *w, u32 v) {
    static const char hx[] = "0123456789ABCDEF";
    sw_str(w, "0x");
    for (int i = 7; i >= 0; i--) sw_ch(w, hx[(v >> (i * 4)) & 0xFu]);
}

static void sw_f2(StrW *w, float f) {
    if (f < 0.0f) { sw_ch(w, '-'); f = -f; }
    u32 scaled = (u32)(f * 100.0f + 0.5f);
    sw_u32(w, scaled / 100u);
    sw_ch(w, '.');
    u32 frac = scaled % 100u;
    sw_ch(w, (char)('0' + (frac / 10u)));
    sw_ch(w, (char)('0' + (frac % 10u)));
}

/* ---------- 1. Course Table & Static Graph Proofs ---------- */
u32 coach_node_count(void) { return COACH_MAX_NODES; }
const CoachNode *coach_node_get(u32 id) {
    return id < COACH_MAX_NODES ? &k_course_nodes[id] : &k_course_nodes[0];
}
u32 coach_goal_node_id(void) { return COACH_MAX_NODES - 1u; }

u32 coach_validate_dag(void) {
    u64 visited = 0ULL;
    u32 count = 0u;
    for (u32 pass = 0u; pass < COACH_MAX_NODES; pass++) {
        u32 progressed = 0u;
        for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
            if ((visited & B(i)) != 0ULL) continue;
            if ((visited & k_course_nodes[i].prereq_mask) == k_course_nodes[i].prereq_mask) {
                visited |= B(i);
                count++;
                progressed = 1u;
            }
        }
        if (!progressed) break;
    }
    return count == COACH_MAX_NODES ? 1u : 0u;
}

u32 coach_prove_reachability(void) {
    /* Fresh-save monotone reachability using ONLY base region bounties */
    u64 done = 0ULL;
    u32 bytes = 0u;
    for (u32 step = 0u; step < COACH_MAX_NODES * 2u; step++) {
        if ((done & B(COACH_MAX_NODES - 1u)) != 0ULL) return 1u;
        u32 picked = 0u;
        /* Prefer chapters & regions first (earning bounties), then affordable unlocks */
        for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
            if ((done & B(i)) != 0ULL) continue;
            const CoachNode *n = &k_course_nodes[i];
            if ((done & n->prereq_mask) != n->prereq_mask) continue;
            if (bytes < n->cost_bytes) continue;
            bytes -= n->cost_bytes;
            bytes += n->bounty_bytes;
            done |= B(i);
            picked = 1u;
            break;
        }
        if (!picked) break;
    }
    return ((done & B(COACH_MAX_NODES - 1u)) != 0ULL) ? 1u : 0u;
}

u32 coach_validate_needs_teaches(void) {
    /* Transitive closure of teaches_mask over prerequisites */
    u64 taught[COACH_MAX_NODES];
    for (u32 i = 0u; i < COACH_MAX_NODES; i++) taught[i] = 0ULL;
    for (u32 pass = 0u; pass < COACH_MAX_NODES; pass++) {
        for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
            u64 m = k_course_nodes[i].prereq_mask;
            u64 acc = 0ULL;
            for (u32 j = 0u; j < COACH_MAX_NODES; j++) {
                if ((m & B(j)) != 0ULL) {
                    acc |= k_course_nodes[j].teaches_mask | taught[j];
                }
            }
            taught[i] = acc;
        }
    }
    for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
        u64 need = k_course_nodes[i].needs_mask;
        if ((need & taught[i]) != need) return 0u;
    }
    return 1u;
}

u32 coach_critical_path_tenths(void) {
    u32 dp[COACH_MAX_NODES];
    for (u32 i = 0u; i < COACH_MAX_NODES; i++) dp[i] = k_course_nodes[i].est_tenths;
    for (u32 pass = 0u; pass < COACH_MAX_NODES; pass++) {
        for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
            u32 best_pre = 0u;
            u64 m = k_course_nodes[i].prereq_mask;
            for (u32 j = 0u; j < COACH_MAX_NODES; j++) {
                if ((m & B(j)) != 0ULL && dp[j] > best_pre) best_pre = dp[j];
            }
            dp[i] = best_pre + k_course_nodes[i].est_tenths;
        }
    }
    return dp[COACH_MAX_NODES - 1u];
}

/* ---------- 2. Lifecycle, Abstraction & Invariant Monitor ---------- */
static void push_ev(CoachEngine *e, u32 t_ms, u8 kind, u8 a, u16 b, i32 c) {
    if (!e) return;
    e->t_ms = t_ms;
    e->ring[e->ring_head].t_ms = t_ms;
    e->ring[e->ring_head].kind = kind;
    e->ring[e->ring_head].a = a;
    e->ring[e->ring_head].b = b;
    e->ring[e->ring_head].c = c;
    e->ring_head = (e->ring_head + 1u) % COACH_RING_CAP;
    if (e->ring_count < COACH_RING_CAP) e->ring_count++;
}

void coach_init(CoachEngine *e) {
    if (!e) return;
    u8 *p = (u8 *)e;
    for (u32 i = 0u; i < (u32)sizeof(*e); i++) p[i] = 0u;
    for (u32 i = 0u; i < COACH_MAX_SKILLS; i++) e->cs.p_know[i] = 0.1f;
    e->last_d = 0xFFFFu;
}

void coach_abstract(CoachEngine *e, const MemTreeState *mt, u16 cur_puzzle) {
    if (!e || !mt) return;
    e->cs.regions = (u64)(mt->repaired_mask & MT_BOOT_MASK);
    e->cs.chapters = mt->chapter_done_mask;
    e->cs.cur_region = (u16)mt->active_region;
    e->cs.cur_puzzle = cur_puzzle;
    e->cs.over_budget = (mt->active_region < MT_MAX_REGIONS) ? mt->over_budget_streak[mt->active_region] : 0u;
    e->cs.bytes = mt->recovered_bytes;

    /* Recompute mastered skills bitmask from p_know >= 0.95 */
    u64 sk = 0ULL;
    for (u32 i = 0u; i < COACH_MAX_SKILLS; i++) {
        if (e->cs.p_know[i] >= 0.95f) sk |= B(i);
    }
    e->cs.skills = sk;

    /* Recompute DFA done_mask across all 26 course nodes */
    u64 done = 0ULL;
    /* Chapters */
    for (u32 i = 0u; i <= 5u; i++) {
        if ((mt->chapter_done_mask >> k_course_nodes[i].ref_id) & 1u) done |= B(i);
    }
    /* Boot camp is implicitly satisfied if R0 was already repaired via "Try anyway" */
    if ((mt->repaired_mask & 1u) != 0u) done |= B(0u);
    /* Lesson+Quiz instruction groups (nodes 6..12 map to MT_IG_1..7) */
    static const u8 k_node_ig[7] = {
        MT_IG_AND, MT_IG_OR, MT_IG_SHIFT, MT_IG_MEM, MT_IG_BRANCH, MT_IG_ALU, MT_IG_FUNC
    };
    for (u32 i = 6u; i <= 12u; i++) {
        if (mt_insn_group_unlocked(mt, (u32)k_node_ig[i - 6u])) done |= B(i);
    }
    if ((mt->chapter_done_mask >> 7u) & 1u) done |= B(13u);
    if ((mt->repaired_mask & MT_BOOT_MASK) == MT_BOOT_MASK) done |= B(14u);
    /* Regions (nodes 15..24 map to regions 0..9) */
    for (u32 i = 15u; i <= 27u; i++) {
        u32 rid = k_course_nodes[i].ref_id;
        if ((mt->repaired_mask >> rid) & 1u) done |= B(i);
    }
    if (mt->cpu_booted) done |= B(28u);
    e->done_mask = done;
    coach_eval_monitors(e);
}

u64 coach_frontier(const CoachEngine *e) {
    if (!e) return 0ULL;
    u64 f = 0ULL;
    for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
        if ((e->done_mask & B(i)) != 0ULL) continue;
        const CoachNode *n = &k_course_nodes[i];
        if ((e->done_mask & n->prereq_mask) == n->prereq_mask && e->cs.bytes >= n->cost_bytes) {
            f |= B(i);
        }
    }
    return f;
}

u32 coach_check_invariants(const CoachEngine *e) {
    if (!e) return 0u;
    for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
        if ((e->done_mask & B(i)) == 0ULL) continue;
        if ((e->done_mask & k_course_nodes[i].prereq_mask) != k_course_nodes[i].prereq_mask) {
            return 0u; /* broken save / invalid DFA state */
        }
    }
    return 1u;
}

/* ---------- 3. BKT Mastery Math ---------- */
float coach_bkt_step(float p, u32 correct) {
    const float p_T = 0.2f;
    const float p_G = 0.2f;
    const float p_S = 0.1f;
    if (p < 0.0001f) p = 0.0001f;
    if (p > 0.9999f) p = 0.9999f;
    float p_post;
    if (correct) {
        float num = p * (1.0f - p_S);
        p_post = num / (num + (1.0f - p) * p_G);
    } else {
        float num = p * p_S;
        p_post = num / (num + (1.0f - p) * (1.0f - p_G));
    }
    float next = p_post + (1.0f - p_post) * p_T;
    if (next > 0.9999f) next = 0.9999f;
    return next;
}

void coach_bkt_observe(CoachEngine *e, u32 skill_idx, u32 correct) {
    if (!e || skill_idx >= COACH_MAX_SKILLS) return;
    e->cs.p_know[skill_idx] = coach_bkt_step(e->cs.p_know[skill_idx], correct);
    if (e->cs.p_know[skill_idx] >= 0.95f) {
        e->cs.skills |= B(skill_idx);
    }
}

/* ---------- 4. Two-Level Next-Move Engine ---------- */
static u64 compute_required_for_goal(void) {
    /* Transitive prerequisite closure of CPU_BOOT (node 25) */
    u64 req = B(COACH_MAX_NODES - 1u);
    for (u32 pass = 0u; pass < COACH_MAX_NODES; pass++) {
        for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
            if ((req & B(i)) != 0ULL) req |= k_course_nodes[i].prereq_mask;
        }
    }
    return req;
}

static float node_expected_cost(const CoachEngine *e, u32 id) {
    const CoachNode *n = &k_course_nodes[id];
    float p = e->cs.p_know[n->skill_idx];
    if (p < 0.25f) p = 0.25f;
    return ((float)n->est_tenths * 0.1f) / p;
}

i32 coach_next_move(const CoachEngine *e) {
    if (!e || (e->done_mask & B(COACH_MAX_NODES - 1u)) != 0ULL) return -1;
    u64 front = coach_frontier(e);
    if (front == 0ULL) {
        /* Fallback: first undone node whose prereqs are met ignoring cost */
        for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
            if ((e->done_mask & B(i)) == 0ULL &&
                (e->done_mask & k_course_nodes[i].prereq_mask) == k_course_nodes[i].prereq_mask) {
                return (i32)i;
            }
        }
        return -1;
    }

    /* Shortest-path priority: prefer frontier nodes on the prerequisite path to CPU_BOOT,
     * minimizing expected cost (est_minutes / p_success), tie-breaking toward lowest p_know. */
    u64 goal_req = compute_required_for_goal();
    i32 best_id = -1;
    float best_score = 1e9f;
    float best_pk = 2.0f;

    for (u32 pass = 0u; pass < 2u; pass++) {
        for (u32 i = 0u; i < COACH_MAX_NODES; i++) {
            if ((front & B(i)) == 0ULL) continue;
            if (pass == 0u && (goal_req & B(i)) == 0ULL) continue;
            float cost = node_expected_cost(e, i);
            /* Slight bias to unlock ops when affordable before attempting next region */
            if (k_course_nodes[i].kind == CNODE_UNLOCK) cost *= 0.85f;
            float pk = e->cs.p_know[k_course_nodes[i].skill_idx];
            if (best_id < 0 || cost < best_score - 0.01f ||
                (cost <= best_score + 0.01f && pk < best_pk)) {
                best_id = (i32)i;
                best_score = cost;
                best_pk = pk;
            }
        }
        if (best_id >= 0) break;
    }
    return best_id;
}

u32 coach_puzzle_distance(const MemTreeState *mt) {
    if (!mt) return 0u;
    u32 broken = mt_broken_bits_total(mt);
    if (broken == 0u) return 0u;
    if (mt->cur_rows == 1u) {
        const MemRegionSpec *sp = mt_region_get(mt->active_region);
        u32 d = mt_bfs_par(mt->bad[0], mt->good[0], mt->cur_bits, sp->fault);
        return d > 0u ? d : 1u;
    }
    return broken;
}

u32 coach_puzzle_next_insn(const MemTreeState *mt, MtInstr *out_insn) {
    if (!mt || !out_insn) return 0u;
    u32 n_ref = 0u;
    const MtInstr *ref = mt_ref_prog(mt->active_region, &n_ref);
    if (!ref || n_ref == 0u) return 0u;
    /* Find first instruction where player's program differs from ref */
    for (u32 i = 0u; i < n_ref; i++) {
        if (i >= mt->prog_len ||
            mt->prog[i].op != ref[i].op ||
            mt->prog[i].rd != ref[i].rd ||
            mt->prog[i].rs1 != ref[i].rs1 ||
            mt->prog[i].imm != ref[i].imm) {
            *out_insn = ref[i];
            return 1u;
        }
    }
    *out_insn = ref[0];
    return 1u;
}

/* ---------- 5. Event Hooks & Pure Monitors ---------- */
u32 coach_eval_monitors(CoachEngine *e) {
    if (!e) return 0u;
    u32 m = COACH_MON_NONE;
    if (e->no_prog_runs >= 3u || e->flat_runs >= 3u || e->idle_sec > 90u || e->cs.over_budget >= 3u) {
        m |= COACH_MON_STUCK;
    }
    if (e->flat_runs >= 4u || e->wrong_op_streak >= 2u) {
        m |= COACH_MON_FLOUNDERING;
    }
    if (e->par_streak >= 2u) {
        m |= COACH_MON_COASTING;
    }
    if (!coach_check_invariants(e)) {
        m |= COACH_MON_INVARIANT_ERR;
    }
    e->monitors = m;
    return m;
}

static u32 region_skill_idx(u32 rid) {
    if (rid < 10u) return k_course_nodes[15u + rid].skill_idx;
    return CSK_ECALL;
}

void coach_on_run_start(CoachEngine *e, u32 t_ms, const MemTreeState *mt) {
    if (!e || !mt) return;
    e->last_d = coach_puzzle_distance(mt);
    e->idle_sec = 0u;
    push_ev(e, t_ms, CEV_RUN_START, (u8)mt->active_region, (u16)mt->prog_len, (i32)e->last_d);
}

void coach_on_insn_exec(CoachEngine *e, u32 t_ms, u8 op, u8 rd, i32 delta_d) {
    if (!e) return;
    push_ev(e, t_ms, CEV_INSN_EXEC, op, (u16)rd, delta_d);
    if (delta_d < 0) {
        e->wrong_op_streak = 0u;
    } else {
        if (op == e->last_wrong_op) e->wrong_op_streak++;
        else { e->last_wrong_op = op; e->wrong_op_streak = 1u; }
    }
    coach_eval_monitors(e);
}

void coach_on_run_end(CoachEngine *e, u32 t_ms, const MemTreeState *mt, const MtRunResult *rr) {
    if (!e || !mt || !rr) return;
    u64 prev_prog = e->cs.skills | e->cs.regions;
    u32 d_now = coach_puzzle_distance(mt);
    e->cs.attempts++;
    u32 sk = region_skill_idx(mt->active_region);

    if (rr->outcome == MT_RES_OK || rr->outcome == MT_RES_PAR) {
        coach_bkt_observe(e, sk, 1u);
        e->flat_runs = 0u;
        e->no_prog_runs = 0u;
        e->wrong_op_streak = 0u;
        e->hint_level = 0u;
        if (rr->outcome == MT_RES_PAR) e->par_streak++;
        else e->par_streak = 0u;
    } else {
        coach_bkt_observe(e, sk, 0u);
        e->par_streak = 0u;
        if (d_now >= e->last_d) e->flat_runs++;
        else e->flat_runs = 0u;
        /* Track repeated first-op misuse on flat runs */
        if (mt->prog_len > 0u && d_now >= e->last_d) {
            u8 op = mt->prog[0].op;
            if (op == e->last_wrong_op) e->wrong_op_streak++;
            else { e->last_wrong_op = op; e->wrong_op_streak = 1u; }
        }
    }

    coach_abstract(e, mt, e->cs.cur_puzzle);
    if ((e->cs.skills | e->cs.regions) == prev_prog) {
        e->no_prog_runs++;
    } else {
        e->no_prog_runs = 0u;
    }
    e->last_d = d_now;
    push_ev(e, t_ms, CEV_RUN_END, (u8)rr->outcome, (u16)rr->used_ticks, (i32)d_now);
    coach_eval_monitors(e);
}

void coach_on_region_repaired(CoachEngine *e, u32 t_ms, u32 rid, u32 bounty) {
    if (!e) return;
    e->cs.attempts = 0u;
    e->flat_runs = 0u;
    e->no_prog_runs = 0u;
    e->idle_sec = 0u;
    e->hint_level = 0u;
    push_ev(e, t_ms, CEV_REGION_REPAIRED, (u8)rid, 0u, (i32)bounty);
}

void coach_on_purchase(CoachEngine *e, u32 t_ms, u32 uid, u32 cost) {
    if (!e) return;
    push_ev(e, t_ms, CEV_PURCHASE, (u8)uid, 0u, (i32)cost);
}

void coach_on_lesson_done(CoachEngine *e, u32 t_ms, u32 chapter) {
    if (!e) return;
    push_ev(e, t_ms, CEV_LESSON_DONE, (u8)chapter, 0u, 1);
    if (chapter < 10u) {
        e->cs.chapters |= (1u << chapter);
    }
    coach_eval_monitors(e);
}

void coach_on_hint_shown(CoachEngine *e, u32 t_ms, u32 level) {
    if (!e) return;
    if (level > 4u) level = 4u;
    e->hint_level = level;
    push_ev(e, t_ms, CEV_HINT_SHOWN, (u8)level, e->cs.cur_region, 0);
}

void coach_on_idle(CoachEngine *e, u32 t_ms, u32 sec) {
    if (!e) return;
    e->idle_sec += sec;
    push_ev(e, t_ms, CEV_IDLE, (u8)e->cs.cur_region, (u16)e->idle_sec, (i32)sec);
    coach_eval_monitors(e);
}

void coach_record_ptr(CoachEngine *e, u32 t_ms, u8 kind, u8 panel, u16 cell) {
    if (!e) return;
    push_ev(e, t_ms, kind == CEV_PTR_CLICK ? CEV_PTR_CLICK : CEV_PTR_MOVE, panel, cell, 0);
}

/* ---------- 6. 4-Level Hint Ladder ---------- */
static const char *fault_concept(u32 flt) {
    switch (flt) {
        case FLT_FLIP:   return "flipped-bit fault: xori/xor toggles differing bits";
        case FLT_STUCK1: return "stuck-at-1 fault: andi/and clears extra 1-bits";
        case FLT_STUCK0: return "stuck-at-0 fault: ori/or sets missing 1-bits";
        case FLT_SHIFT:  return "shifted-bit fault: srli/slli realigns the word";
        case FLT_LOST:   return "lost-word fault: xor with parity recovers the word";
        default:         return "mixed row fault: compute bad^good syndrome and loop";
    }
}

u32 coach_hint_text(const CoachEngine *e, const MemTreeState *mt, u32 level, char *out, u32 cap) {
    if (!e || !mt || !out || cap == 0u) return 0u;
    StrW w = { out, cap, 0u };
    out[0] = '\0';
    const MemRegionSpec *sp = mt_region_get(mt->active_region);
    if (level < 1u) level = 1u;
    if (level > 4u) level = 4u;

    /* Find first broken row */
    u32 bad_row = 0u, bad_bits = 0u;
    for (u32 r = 0u; r < mt->cur_rows; r++) {
        u32 bb = mt_broken_bits_word(mt, r);
        if (bb > 0u) { bad_row = r; bad_bits = bb; break; }
    }

    if (level == 1u) {
        sw_str(&w, "Nudge: Look at row ");
        sw_u32(&w, bad_row);
        sw_str(&w, " — ");
        sw_u32(&w, bad_bits);
        sw_str(&w, " bit(s) differ from the good copy.");
    } else if (level == 2u) {
        sw_str(&w, "Concept: This is a ");
        sw_str(&w, fault_concept(sp->fault));
        sw_str(&w, " (see Ch ");
        sw_u32(&w, sp->chapter);
        sw_str(&w, ").");
    } else if (level == 3u) {
        sw_str(&w, "Partial: Use `");
        sw_str(&w, sp->req_insn);
        sw_str(&w, "` with mask ");
        sw_hex32(&w, (mt->bad[bad_row] ^ mt->good[bad_row]));
        sw_str(&w, " on row ");
        sw_u32(&w, bad_row);
        sw_str(&w, ".");
    } else {
        MtInstr ins;
        char fmt[64];
        if (coach_puzzle_next_insn(mt, &ins)) {
            mt_fmt_instr(fmt, sizeof fmt, &ins);
            sw_str(&w, "Next instruction: ");
            sw_str(&w, fmt);
        } else {
            sw_str(&w, sp->fix_hint);
        }
    }
    return w.len;
}

/* ---------- 7. Telemetry JSON Snapshot (Fixed 4 KiB Buffer) ---------- */
u32 coach_snapshot_json(const CoachEngine *e, const MemTreeState *mt, char *out, u32 cap) {
    if (!e || !mt || !out || cap == 0u) return 0u;
    StrW w = { out, cap, 0u };
    out[0] = '\0';

    i32 nm = coach_next_move(e);
    u32 d = coach_puzzle_distance(mt);
    const MemRegionSpec *sp = mt_region_get(mt->active_region);
    MtInstr nxt;
    char nxt_txt[64];
    nxt_txt[0] = '\0';
    if (coach_puzzle_next_insn(mt, &nxt)) {
        mt_fmt_instr(nxt_txt, sizeof nxt_txt, &nxt);
    }

    sw_str(&w, "{\"state\":{\"regions\":");
    sw_u32(&w, (u32)e->cs.regions);
    sw_str(&w, ",\"chapters\":");
    sw_u32(&w, e->cs.chapters);
    sw_str(&w, ",\"cur_region\":");
    sw_u32(&w, e->cs.cur_region);
    sw_str(&w, ",\"cur_puzzle\":");
    sw_u32(&w, e->cs.cur_puzzle);
    sw_str(&w, ",\"attempts\":");
    sw_u32(&w, e->cs.attempts);
    sw_str(&w, ",\"over_budget\":");
    sw_u32(&w, e->cs.over_budget);
    sw_str(&w, ",\"bytes\":");
    sw_u32(&w, e->cs.bytes);
    sw_str(&w, ",\"p_know\":[");
    for (u32 i = 0u; i < CSK_COUNT; i++) {
        if (i) sw_ch(&w, ',');
        sw_f2(&w, e->cs.p_know[i]);
    }
    sw_str(&w, "]},\"frontier\":");
    sw_u32(&w, (u32)coach_frontier(e));
    sw_str(&w, ",\"next_move\":");
    if (nm >= 0) {
        const CoachNode *nn = coach_node_get((u32)nm);
        sw_str(&w, "{\"id\":");
        sw_u32(&w, nn->id);
        sw_str(&w, ",\"slug\":");
        sw_jstr(&w, nn->slug);
        sw_str(&w, ",\"label\":");
        sw_jstr(&w, nn->label);
        sw_ch(&w, '}');
    } else {
        sw_str(&w, "null");
    }
    sw_str(&w, ",\"distance_d\":");
    sw_u32(&w, d);
    sw_str(&w, ",\"monitors\":");
    sw_u32(&w, e->monitors);
    sw_str(&w, ",\"hint_level\":");
    sw_u32(&w, e->hint_level);
    sw_str(&w, ",\"grounding_op\":");
    sw_jstr(&w, sp->req_insn);
    sw_str(&w, ",\"grounding_line\":");
    sw_jstr(&w, nxt_txt);
    sw_str(&w, ",\"region_diff\":{\"bad0\":");
    sw_u32(&w, mt->bad[0]);
    sw_str(&w, ",\"good0\":");
    sw_u32(&w, mt->good[0]);
    sw_str(&w, ",\"broken\":");
    sw_u32(&w, mt_broken_bits_total(mt));
    sw_str(&w, "},\"events\":[");

    /* Emit up to last 64 events */
    u32 n_ev = e->ring_count < 64u ? e->ring_count : 64u;
    u32 start = (e->ring_head + COACH_RING_CAP - n_ev) % COACH_RING_CAP;
    for (u32 i = 0u; i < n_ev; i++) {
        if (w.len + 48u >= w.cap) break;
        const CoachEvent *ev = &e->ring[(start + i) % COACH_RING_CAP];
        if (i) sw_ch(&w, ',');
        sw_str(&w, "[");
        sw_u32(&w, ev->t_ms); sw_ch(&w, ',');
        sw_u32(&w, ev->kind); sw_ch(&w, ',');
        sw_u32(&w, ev->a);    sw_ch(&w, ',');
        sw_u32(&w, ev->b);    sw_ch(&w, ',');
        sw_i32(&w, ev->c);
        sw_ch(&w, ']');
    }
    sw_str(&w, "]}");
    return w.len;
}

/* ---------- 8. WASM Exports (compiled into web/refresh.wasm) ---------- */
#ifdef __wasm__
extern MemTreeState *mt_global_state(void);

static CoachEngine g_coach;
static char g_coach_json[COACH_JSON_CAP];
static char g_coach_hint[256];

CH_EXPORT void coach_w_init(void) {
    coach_init(&g_coach);
    coach_abstract(&g_coach, mt_global_state(), 0u);
}
CH_EXPORT void coach_w_sync(u32 cur_puzzle) {
    coach_abstract(&g_coach, mt_global_state(), (u16)cur_puzzle);
}
CH_EXPORT u32 coach_w_monitors(void)       { return g_coach.monitors; }
CH_EXPORT i32 coach_w_next_move(void)      { return coach_next_move(&g_coach); }
CH_EXPORT u32 coach_w_distance(void)       { return coach_puzzle_distance(mt_global_state()); }
CH_EXPORT u32 coach_w_hint_level(void)     { return g_coach.hint_level; }
CH_EXPORT u32 coach_w_event_count(void)    { return g_coach.ring_count; }
CH_EXPORT u32 coach_w_node_count(void)     { return COACH_MAX_NODES; }
CH_EXPORT u32 coach_w_crit_tenths(void)    { return coach_critical_path_tenths(); }
CH_EXPORT u32 coach_w_pknow_pct(u32 sk) {
    if (sk >= COACH_MAX_SKILLS) return 0u;
    return (u32)(g_coach.cs.p_know[sk] * 100.0f + 0.5f);
}
CH_EXPORT void coach_w_set_pknow_pct(u32 sk, u32 pct) {
    if (sk >= COACH_MAX_SKILLS) return;
    if (pct > 100u) pct = 100u;
    g_coach.cs.p_know[sk] = (float)pct * 0.01f;
}
CH_EXPORT void coach_w_on_run(u32 t_ms) {
    MemTreeState *mt = mt_global_state();
    coach_on_run_start(&g_coach, t_ms, mt);
    coach_on_run_end(&g_coach, t_ms, mt, &mt->last_run);
}
CH_EXPORT void coach_w_on_purchase(u32 t_ms, u32 uid, u32 cost) {
    coach_on_purchase(&g_coach, t_ms, uid, cost);
    coach_abstract(&g_coach, mt_global_state(), g_coach.cs.cur_puzzle);
}
CH_EXPORT void coach_w_on_lesson(u32 t_ms, u32 ch) {
    coach_on_lesson_done(&g_coach, t_ms, ch);
    coach_abstract(&g_coach, mt_global_state(), g_coach.cs.cur_puzzle);
}
CH_EXPORT void coach_w_on_idle(u32 t_ms, u32 sec) {
    coach_on_idle(&g_coach, t_ms, sec);
}
CH_EXPORT void coach_ptr(u32 t_ms, u32 kind, u32 panel, u32 cell) {
    coach_record_ptr(&g_coach, t_ms, (u8)kind, (u8)panel, (u16)cell);
}
CH_EXPORT u32 coach_w_hint_ptr(void) { return (u32)(uintptr_t)g_coach_hint; }
CH_EXPORT u32 coach_w_get_hint(u32 t_ms, u32 level) {
    coach_on_hint_shown(&g_coach, t_ms, level);
    return coach_hint_text(&g_coach, mt_global_state(), level, g_coach_hint, sizeof g_coach_hint);
}
CH_EXPORT u32 coach_w_json_ptr(void) { return (u32)(uintptr_t)g_coach_json; }
CH_EXPORT u32 coach_w_snapshot(void) {
    coach_abstract(&g_coach, mt_global_state(), g_coach.cs.cur_puzzle);
    return coach_snapshot_json(&g_coach, mt_global_state(), g_coach_json, sizeof g_coach_json);
}

#endif /* __wasm__ */
