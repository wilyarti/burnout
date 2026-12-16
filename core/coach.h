/* BURNOUT: Progression Engine — Course State Machine, BKT Mastery, Monitors,
 * 4-Level Hint Ladder & Telemetry Ring (Issue #78).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, static tables, zero heap allocation, event-driven only. */
#ifndef BURNOUT_COACH_H
#define BURNOUT_COACH_H

#include "util.h"
#include "mem_tree.h"

typedef uint64_t u64;

#define COACH_MAX_NODES   26u
#define COACH_MAX_SKILLS  64u
#define COACH_RING_CAP    1024u
#define COACH_JSON_CAP    4096u

/* Course node categories */
enum {
    CNODE_CHAPTER = 0,
    CNODE_UNLOCK  = 1,
    CNODE_REGION  = 2,
    CNODE_GOAL    = 3
};

/* Skill bits (used in teaches_mask & needs_mask) */
enum {
    CSK_XORI   = 0u,
    CSK_ANDI   = 1u,
    CSK_ORI    = 2u,
    CSK_SHIFT  = 3u,
    CSK_BRANCH = 4u,
    CSK_XOR    = 5u,
    CSK_LWSW   = 6u,
    CSK_JAL    = 7u,
    CSK_SIMD   = 8u,
    CSK_ECALL  = 9u,
    CSK_COUNT  = 10u
};

/* Monitor flags (pure functions of CourseState + recent events) */
enum {
    COACH_MON_NONE          = 0u,
    COACH_MON_STUCK         = (1u << 0),
    COACH_MON_FLOUNDERING   = (1u << 1),
    COACH_MON_COASTING      = (1u << 2),
    COACH_MON_INVARIANT_ERR = (1u << 3)
};

/* Telemetry event kinds (no polling; hooks + throttled pointer quantised to panel/cell) */
enum {
    CEV_RUN_START       = 1u,
    CEV_RUN_END         = 2u,
    CEV_INSN_EXEC       = 3u,
    CEV_REGION_REPAIRED = 4u,
    CEV_PURCHASE        = 5u,
    CEV_LESSON_DONE     = 6u,
    CEV_HINT_SHOWN      = 7u,
    CEV_IDLE            = 8u,
    CEV_PTR_MOVE        = 9u,
    CEV_PTR_CLICK       = 10u
};

typedef struct {
    u64   skills;       /* bit i = skill i mastered (p_know[i] >= 0.95) */
    u64   regions;      /* bit i = memory-tree region i repaired */
    u32   chapters;     /* bit c = course chapter c (0..9) complete */
    u16   cur_region;   /* active memory-tree region */
    u16   cur_puzzle;   /* active course puzzle */
    u16   attempts;     /* runs on current region */
    u16   over_budget;  /* over-budget streak on current region */
    u32   bytes;        /* recovered bytes (single currency) */
    float p_know[COACH_MAX_SKILLS]; /* BKT mastery estimate per skill */
} CourseState;

typedef struct {
    u8          id;
    u8          kind;          /* CNODE_* */
    u8          ref_id;        /* chapter id, unlock id, or region id */
    u8          skill_idx;     /* primary CSK_* index */
    u64         prereq_mask;   /* bit j = course node j must be done */
    u64         teaches_mask;  /* bit s = teaches skill CSK_* */
    u64         needs_mask;    /* bit s = requires skill CSK_* */
    u32         cost_bytes;    /* byte cost (unlocks) */
    u32         bounty_bytes;  /* base bounty (regions) */
    u16         est_tenths;    /* estimated minutes * 10 (e.g. 15 = 1.5 min) */
    const char *slug;
    const char *label;
} CoachNode;

typedef struct {
    u32 t_ms;
    u8  kind;
    u8  a;
    u16 b;
    i32 c;
} CoachEvent;

typedef struct {
    CourseState cs;
    u64         done_mask;       /* course-node completion bitset */
    u32         monitors;        /* COACH_MON_* bitmask */
    u32         hint_level;      /* 0..4 (0 = none shown yet) */
    u32         last_d;          /* last puzzle distance d */
    u32         flat_runs;       /* consecutive runs with d not decreasing */
    u32         no_prog_runs;    /* runs without a new bit in skills|regions */
    u32         par_streak;      /* consecutive par clears */
    u32         idle_sec;        /* idle seconds on current region */
    u8          last_wrong_op;
    u8          wrong_op_streak;
    u32         t_ms;
    CoachEvent  ring[COACH_RING_CAP];
    u32         ring_head;
    u32         ring_count;
} CoachEngine;

/* Course table & static DAG/math proofs */
u32              coach_node_count(void);
const CoachNode *coach_node_get(u32 id);
u32              coach_goal_node_id(void);
u32              coach_validate_dag(void);
u32              coach_prove_reachability(void);
u32              coach_validate_needs_teaches(void);
u32              coach_critical_path_tenths(void); /* est_minutes * 10 */

/* Lifecycle & abstraction */
void coach_init(CoachEngine *e);
void coach_abstract(CoachEngine *e, const MemTreeState *mt, u16 cur_puzzle);
u64  coach_frontier(const CoachEngine *e);
u32  coach_check_invariants(const CoachEngine *e);

/* BKT mastery math (p0=0.1, T=0.2, G=0.2, S=0.1, mastery >= 0.95) */
float coach_bkt_step(float p, u32 correct);
void  coach_bkt_observe(CoachEngine *e, u32 skill_idx, u32 correct);

/* Two-level next-move engine */
i32  coach_next_move(const CoachEngine *e); /* course-level node id, or -1 if done */
u32  coach_puzzle_distance(const MemTreeState *mt);
u32  coach_puzzle_next_insn(const MemTreeState *mt, MtInstr *out_insn);

/* Event hooks (no polling) */
void coach_on_run_start(CoachEngine *e, u32 t_ms, const MemTreeState *mt);
void coach_on_insn_exec(CoachEngine *e, u32 t_ms, u8 op, u8 rd, i32 delta_d);
void coach_on_run_end(CoachEngine *e, u32 t_ms, const MemTreeState *mt, const MtRunResult *rr);
void coach_on_region_repaired(CoachEngine *e, u32 t_ms, u32 rid, u32 bounty);
void coach_on_purchase(CoachEngine *e, u32 t_ms, u32 uid, u32 cost);
void coach_on_lesson_done(CoachEngine *e, u32 t_ms, u32 chapter);
void coach_on_hint_shown(CoachEngine *e, u32 t_ms, u32 level);
void coach_on_idle(CoachEngine *e, u32 t_ms, u32 sec);
void coach_record_ptr(CoachEngine *e, u32 t_ms, u8 kind, u8 panel, u16 cell);

/* Monitors, 4-level hint ladder & JSON snapshot */
u32  coach_eval_monitors(CoachEngine *e);
u32  coach_hint_text(const CoachEngine *e, const MemTreeState *mt, u32 level, char *out, u32 cap);
u32  coach_snapshot_json(const CoachEngine *e, const MemTreeState *mt, char *out, u32 cap);

#endif
