/* BURNOUT: Unified Skill Tree DAG across all games (Issues #62, #69).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, single-source table exported via web/skills.wasm. */
#ifndef BURNOUT_SKILLS_H
#define BURNOUT_SKILLS_H
#include "util.h"

#define SKILL_MAX_REQ   4u
#define SKILL_NO_LESSON 0xFFu
#define SKILL_MAX_PUZ   66u /* index.html puzzles 0..66 */

enum {
    SK_KIND_ROOT     = 0,
    SK_KIND_INSN     = 1, /* RV32I + extensions */
    SK_KIND_LEVEL    = 2, /* Bits, Grid, Bubbles, Chains, Refresh tiers */
    SK_KIND_UPGRADE  = 3, /* Hardware upgrades U1..U14 */
    SK_KIND_POWERUP  = 4, /* Side upgrades, Bubbles power-ups, Library unlocks */
    SK_KIND_BREAKAGE = 5  /* #60 deterministic breakage fixes */
};

enum {
    SK_GAME_CORE    = 0,
    SK_GAME_BITS    = 1,
    SK_GAME_BUBBLES = 2,
    SK_GAME_REFRESH = 3,
    SK_GAME_CHAINS  = 4
};

typedef struct {
    const char *id;
    u8          kind;
    u8          game;
    u8          tier;           /* visual column 0..10 */
    u8          is_rv32i;       /* 1 for the 40 base RV32I instructions */
    u8          datasheet_tier; /* 1..20 module data sheet in Refresh, or 0 */
    u8          lesson_lo;      /* first index.html puzzle teaching this skill, or SKILL_NO_LESSON */
    u8          lesson_hi;      /* last index.html puzzle teaching this skill, or SKILL_NO_LESSON */
    u8          chapter;        /* index.html course chapter 0..9, or SKILL_NO_LESSON */
    const char *name;
    const char *desc;
    const char *encoding;
    const char *requires[SKILL_MAX_REQ];
    const char *unlock_text;
    const char *deeplink;
} SkillNode;

u32              skills_count(void);
const SkillNode *skills_get(u32 idx);
i32              skills_find(const char *id);
u32              skills_rv32i_count(void);
u32              skills_validate_dag(void);     /* returns 1 if valid DAG, all reqs exist, all reachable, 40 RV32I */
u32              skills_validate_lessons(void);
u8               skills_puzzle_chapter(u8 puzzle_idx); /* returns 1 if every Refresh-required RV32I insn has valid lesson_lo..lesson_hi */
i32              skills_insn_group(const char *id);    /* Rule 1 (#86): maps rv_* skill ID to MT_IG_* group (0..7) or -1 */
u32              skills_insn_unlocked(const char *id, u32 lesson_done_mask, u32 quiz_passed_mask);

#endif
