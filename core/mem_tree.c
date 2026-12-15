/* BURNOUT: EMP Memory Tree & One-Time Region Repair Engine (Issue #69).
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 * Flat C99, zero heap allocation, compiled into web/refresh.wasm. */
#include "mem_tree.h"

#ifdef __wasm__
#define MT_EXPORT __attribute__((visibility("default")))
#else
#define MT_EXPORT
#endif

static u32 popcnt32(u32 v) {
    u32 c = 0u;
    while (v) { v &= (v - 1u); c++; }
    return c;
}

static const MemNode k_nodes[MT_MAX_NODES] = {
    /* 0 */ {  0, -1, MT_CTRL,  0u, 0u,    0x00000000u, 0x0003FFFFu, -1, "Memory Controller", "System address router", 0 },
    /* 1 */ {  1,  0, MT_CHAN, 16u, 1u,    0x00000000u, 0x0000FFFFu, -1, "Channel 0",         "Primary DRAM channel", 0 },
    /* 2 */ {  2,  1, MT_DIMM, 15u, 1u,    0x00000000u, 0x00007FFFu, -1, "DIMM 0",            "Slot A 512 MiB module", 0 },
    /* 3 */ {  3,  2, MT_RANK, 14u, 1u,    0x00000000u, 0x00003FFFu, -1, "Rank 0",            "Front die rank", 0 },
    /* 4 */ {  4,  3, MT_CHIP, 13u, 1u,    0x00000000u, 0x00001FFFu, -1, "Chip 0",            "DRAM die U0", 0 },
    /* 5 */ {  5,  4, MT_BG,   12u, 1u,    0x00000000u, 0x00000FFFu, -1, "Bank Group 0",      "Fast local bank group", 0 },
    /* 6 */ {  6,  5, MT_BANK,  8u, 3u,    0x00000000u, 0x000000FFu,  0, "Bank 0 · Boot Fuse",  "1-bit boot power flag", "rv_xori" },
    /* 7 */ {  7,  5, MT_BANK,  8u, 3u,    0x00000100u, 0x000001FFu,  1, "Bank 1 · Nibble",     "4-bit clock config", "rv_xori" },
    /* 8 */ {  8,  5, MT_BANK,  8u, 3u,    0x00000200u, 0x000002FFu,  2, "Bank 2 · Stuck Byte", "8-bit bus mask table", "rv_andi" },
    /* 9 */ {  9,  4, MT_BANK, 12u, 1u,    0x00001000u, 0x00001FFFu,  3, "Chip 1 · Shift Word", "32-bit driver vector", "rv_srli" },
    /*10 */ { 10,  3, MT_BANK, 13u, 1u,    0x00002000u, 0x00003FFFu,  4, "Rank 1 · Loop Block", "4×32 boot loader stub", "rv_bne" },
    /*11 */ { 11,  2, MT_BANK, 14u, 1u,    0x00004000u, 0x00007FFFu,  5, "DIMM 1 · Syndrome",   "8×32 robot nav map", "rv_xor" },
    /*12 */ { 12,  1, MT_BANK, 15u, 1u,    0x00008000u, 0x0000FFFFu,  6, "Channel 0 · PageTbl", "16×32 page table + RAID", "rv_or" },
    /*13 */ { 13,  0, MT_L2,   16u, 3u,    0x00010000u, 0x00017FFFu,  7, "L2 Cache · Nodes",    "32×32 linked-list queue", "rv_jal" },
    /*14 */ { 14,  0, MT_L1_FB,16u, 3u,    0x00018000u, 0x0001FFFFu,  8, "L1 Framebuffer",      "16×16 display bitmap", "rv_xor" },
    /*15 */ { 15,  0, MT_REGS, 16u, 3u,    0x00020000u, 0x0002FFFFu,  9, "Register File · ECC", "128×32 (512 B) DMA/ECC", "rv_slli" },
    /*16 */ { 16,  0, MT_CPU,  16u, 3u,    0x00030000u, 0x0003FFFFu, 10, "CPU Boot Core",       "Boots & runs your Library!", "rv_jalr" }
};

static const MemRegionSpec k_regions[MT_MAX_REGIONS] = {
    {  0,  6, FLT_FLIP,   RSH_ROW,    1u,  1u,  1u,    16u, "1-bit Boot Fuse",        "xori x5, x5, 1",                  "xori", 37u },
    {  1,  7, FLT_FLIP,   RSH_ROW,    1u,  4u,  1u,    32u, "1×4 Nibble Mask",        "xori x5, x5, 0b1011 (1 op!)",     "xori", 37u },
    {  2,  8, FLT_STUCK1, RSH_ROW,    1u,  8u,  2u,    64u, "1×8 Stuck-at-1/0 Byte",  "andi to clear stuck-1, ori for 0","andi", 36u },
    {  3,  9, FLT_SHIFT,  RSH_CACHE,  1u, 32u,  2u,   128u, "1×32 Shifted Word",      "srli / slli to realign word",     "srli", 37u },
    {  4, 10, FLT_FLIP,   RSH_CACHE,  4u, 32u,  5u,   256u, "4×32 Loop Block",        "lw/sw loop with addi + bne",      "bne",  27u },
    {  5, 11, FLT_MIXED,  RSH_STACK,  8u, 32u,  7u,   512u, "8×32 Per-Row Syndrome",  "bad ^ good = error mask",         "xor",  30u },
    {  6, 12, FLT_LOST,   RSH_PAGE,  16u, 32u,  9u,  1024u, "16×32 Page Table (RAID)","Rebuild lost row via XOR parity", "or",   36u },
    {  7, 13, FLT_MIXED,  RSH_LIST,  32u, 32u, 11u,  2048u, "32×32 Mixed + Stack",    "fix_word(addr, good) via jal",    "jal",  44u },
    {  8, 14, FLT_FLIP,   RSH_FB,    16u, 16u,  6u,  2048u, "16×16 Framebuffer",      "Repair bits to reveal live image","xor",  30u },
    {  9, 15, FLT_MIXED,  RSH_DMA,  128u, 32u,  8u,  4096u, "128×32 (512 B) ECC/DMA", "Semantic zoom heatmap + SIMD/DMA","slli", 37u },
    { 10, 16, FLT_FLIP,   RSH_BOOT,   4u, 32u,  4u,  8192u, "CPU Boot Core (Ending)", "Boot CPU & run saved Library!",   "jalr", 44u }
};

/* 16x16 pixel-art Burnout spider/CPU emblem revealed live when repairing Region 8 (Framebuffer) */
static const u16 k_fb_art[16] = {
    0x0000u,
    0x2424u,
    0x1818u,
    0x3FFCu,
    0x7FFEu,
    0xDBDBu,
    0xFFFFu,
    0x7E7Eu,
    0x3C3Cu,
    0x7FFEu,
    0xE7E7u,
    0xC3C3u,
    0x8181u,
    0x4242u,
    0x2424u,
    0x0000u
};

u32 mt_node_count(void) { return MT_MAX_NODES; }
const MemNode *mt_node_get(u32 id) { return (id < MT_MAX_NODES) ? &k_nodes[id] : &k_nodes[0]; }
u32 mt_region_count(void) { return MT_MAX_REGIONS; }
const MemRegionSpec *mt_region_get(u32 rid) { return (rid < MT_MAX_REGIONS) ? &k_regions[rid] : &k_regions[0]; }

void tree_addr_fields(u32 addr, u32 *ch, u32 *rank, u32 *bank, u32 *row, u32 *col) {
    if (ch)   *ch   = (addr >> 16) & 1u;
    if (rank) *rank = (addr >> 15) & 1u;
    if (bank) *bank = (addr >> 12) & 3u;
    if (row)  *row  = (addr >> 5)  & 0x7Fu;
    if (col)  *col  = addr & 0x1Fu;
}

u32 tree_decode(u32 addr, u8 out_path[MT_MAX_PATH]) {
    /* Find deepest node whose [addr_lo, addr_hi] contains addr */
    u32 leaf = 0u;
    u32 best_span = 0xFFFFFFFFu;
    for (u32 i = 0u; i < MT_MAX_NODES; i++) {
        if (addr >= k_nodes[i].addr_lo && addr <= k_nodes[i].addr_hi) {
            u32 span = k_nodes[i].addr_hi - k_nodes[i].addr_lo;
            if (span <= best_span) {
                best_span = span;
                leaf = i;
            }
        }
    }
    /* Walk parent chain up to root, then reverse */
    u8 rev[MT_MAX_PATH];
    u32 len = 0u;
    i32 cur = (i32)leaf;
    while (cur >= 0 && len < MT_MAX_PATH) {
        rev[len++] = (u8)cur;
        cur = k_nodes[cur].parent;
    }
    for (u32 i = 0u; i < len; i++) {
        out_path[i] = rev[len - 1u - i];
    }
    return len;
}

static u32 width_mask(u32 bits) {
    if (bits >= 32u) return 0xFFFFFFFFu;
    return (1u << bits) - 1u;
}

u32 mt_select_region(MemTreeState *s, u32 rid) {
    if (!s || rid >= MT_MAX_REGIONS) return 0u;
    const MemRegionSpec *sp = &k_regions[rid];
    s->active_region = rid;
    s->active_node = sp->node_id;
    s->cur_rows = sp->rows;
    s->cur_bits = sp->bits;
    s->parity_word = 0u;

    u32 mask = width_mask(sp->bits);
    u32 already = (s->repaired_mask >> rid) & 1u;

    for (u32 r = 0u; r < sp->rows && r < MT_MAX_WORDS; r++) {
        u32 g = 0u;
        if (rid == 0u)      g = 1u;
        else if (rid == 1u) g = 0x5u;
        else if (rid == 2u) g = 0xA5u;
        else if (rid == 3u) g = 0x12345678u;
        else if (rid == 8u) g = (u32)k_fb_art[r & 15u];
        else                g = ((0xA55A1357u ^ (r * 0x01010101u) ^ (rid * 0x11111111u)) & mask);
        s->good[r] = g;
        if (already) {
            s->bad[r] = g;
            continue;
        }
        /* Apply deterministic fault matching the region's real hardware fault type */
        if (rid == 0u) {
            s->bad[r] = g ^ 1u; /* 1 flipped bit */
        } else if (rid == 1u) {
            s->bad[r] = g ^ 0xBu; /* 3 flipped bits (0b1011) -> par 1 with xori 0b1011 */
        } else if (sp->fault == FLT_STUCK1) {
            s->bad[r] = (g | 0x3Cu) & mask; /* bits 2..5 stuck-at-1 */
        } else if (sp->fault == FLT_STUCK0) {
            s->bad[r] = g & ~0x3Cu;
        } else if (sp->fault == FLT_SHIFT) {
            s->bad[r] = (g << 2u) & mask; /* shifted left by 2 bits */
        } else if (sp->fault == FLT_LOST) {
            /* Row 7 is lost (zeroed); parity_word = XOR of all good rows */
            s->parity_word ^= g;
            s->bad[r] = (r == 7u) ? 0u : g;
        } else if (rid == 4u) {
            /* 4 words, same EMP error mask across all rows -> loop shines */
            s->bad[r] = g ^ 0x00FF00FFu;
        } else if (rid == 8u) {
            /* Framebuffer: EMP scrambled checkerboard bits */
            s->bad[r] = g ^ (((r & 1u) ? 0x5555u : 0xAAAAu) & mask);
        } else {
            /* Mixed per-row syndrome */
            u32 syn = (0x0F0F00F0u ^ (r * 0x00130029u)) & mask;
            if (!syn) syn = 1u;
            s->bad[r] = g ^ syn;
        }
    }
    return 1u;
}

void mt_init(MemTreeState *s) {
    if (!s) return;
    { u8 *p = (u8 *)s; for (u32 i = 0u; i < (u32)sizeof *s; i++) p[i] = 0u; }
    mt_select_region(s, 0u);
}

u32 mt_broken_bits_word(const MemTreeState *s, u32 row) {
    if (!s || row >= s->cur_rows || row >= MT_MAX_WORDS) return 0u;
    u32 mask = width_mask(s->cur_bits);
    return popcnt32((s->bad[row] ^ s->good[row]) & mask);
}

u32 mt_broken_bits_total(const MemTreeState *s) {
    if (!s) return 0u;
    u32 sum = 0u;
    for (u32 r = 0u; r < s->cur_rows && r < MT_MAX_WORDS; r++) {
        sum += mt_broken_bits_word(s, r);
    }
    return sum;
}

u32 mt_apply_op(MemTreeState *s, u32 row, u32 fault_op, u32 imm) {
    if (!s || s->active_region >= MT_MAX_REGIONS) return 0u;
    if ((s->repaired_mask >> s->active_region) & 1u) return 0u; /* already permanently repaired */
    u32 mask = width_mask(s->cur_bits);
    u32 r0 = (row == 0xFFFFFFFFu) ? 0u : row;
    u32 r1 = (row == 0xFFFFFFFFu) ? s->cur_rows : (row + 1u);
    if (r0 >= s->cur_rows) return 0u;
    if (r1 > s->cur_rows) r1 = s->cur_rows;

    for (u32 r = r0; r < r1; r++) {
        u32 v = s->bad[r];
        if (fault_op == FLT_FLIP) {
            v = (v ^ imm) & mask;
        } else if (fault_op == FLT_STUCK1) {
            v = (v & imm) & mask;
        } else if (fault_op == FLT_STUCK0) {
            v = (v | imm) & mask;
        } else if (fault_op == FLT_SHIFT) {
            v = (imm & 0x80000000u) ? ((v << (imm & 31u)) & mask) : (v >> (imm & 31u));
        } else if (fault_op == FLT_LOST) {
            /* Rebuild row by XORing all other words with parity_word */
            u32 reb = s->parity_word;
            for (u32 k = 0u; k < s->cur_rows; k++) {
                if (k != r) reb ^= s->bad[k];
            }
            v = reb & mask;
        } else {
            /* FLT_MIXED: apply exact syndrome (bad ^ good) */
            u32 syn = (s->bad[r] ^ s->good[r]) & mask;
            v = (v ^ syn) & mask;
        }
        s->bad[r] = v;
    }
    return mt_check_complete(s);
}

u32 mt_check_complete(MemTreeState *s) {
    if (!s || s->active_region >= MT_MAX_REGIONS) return 0u;
    if ((s->repaired_mask >> s->active_region) & 1u) return 0u;
    if (mt_broken_bits_total(s) != 0u) return 0u;
    s->repaired_mask |= (1u << s->active_region);
    s->recovered_bytes += k_regions[s->active_region].bytes_reward;
    if (s->active_region == 10u) s->cpu_booted = 1u;
    return 1u;
}

u32 mt_bfs_par(u32 bad_val, u32 good_val, u32 bits, u32 fault) {
    u32 mask = width_mask(bits);
    bad_val &= mask;
    good_val &= mask;
    if (bad_val == good_val) return 0u;
    if (fault == FLT_FLIP) return 1u; /* single xori with (bad ^ good) */
    if (fault == FLT_STUCK1) {
        /* If bad has only extra 1s -> 1 andi; if also missing 1s -> andi + ori = 2 */
        u32 missing = (~bad_val) & good_val & mask;
        u32 extra = bad_val & (~good_val) & mask;
        return (missing && extra) ? 2u : 1u;
    }
    if (fault == FLT_STUCK0) {
        u32 extra = bad_val & (~good_val) & mask;
        return extra ? 2u : 1u;
    }
    return 2u;
}

u32 mt_trigger_rowhammer(MemTreeState *s, u32 row) {
    if (!s || row >= s->cur_rows || s->cur_rows < 2u) return 0u;
    if ((s->repaired_mask >> s->active_region) & 1u) return 0u; /* fixed is fixed! */
    u32 victim = (row + 1u < s->cur_rows) ? (row + 1u) : (row - 1u);
    s->bad[victim] ^= 1u;
    s->remap_count++;
    return victim;
}

u32 mt_boot_cpu(MemTreeState *s) {
    if (!s) return 0u;
    /* Unlock CPU boot once at least Bank 0 + Framebuffer (or all 10 regions) are repaired, or region 10 is repaired */
    if ((s->repaired_mask & 1u) == 0u) return 0u;
    s->repaired_mask |= (1u << 10u);
    s->cpu_booted = 1u;
    return 1u;
}

/* --- WASM Exports (compiled into web/refresh.wasm) --- */
#ifdef __wasm__
static MemTreeState g_mt;
static char g_mt_text[256];

static u32 mt_put(const char *str) {
    Buf b = buf_init(g_mt_text, sizeof g_mt_text);
    if (str) buf_s(&b, str);
    return b.n;
}

MT_EXPORT u32 mt_text_ptr(void)              { return (u32)(uintptr_t)g_mt_text; }
MT_EXPORT void mt_w_init(void)               { mt_init(&g_mt); }
MT_EXPORT u32 mt_w_node_count(void)          { return mt_node_count(); }
MT_EXPORT u32 mt_w_region_count(void)        { return mt_region_count(); }
MT_EXPORT u32 mt_w_active_node(void)         { return g_mt.active_node; }
MT_EXPORT u32 mt_w_active_region(void)       { return g_mt.active_region; }
MT_EXPORT u32 mt_w_repaired_mask(void)       { return g_mt.repaired_mask; }
MT_EXPORT u32 mt_w_recovered_bytes(void)     { return g_mt.recovered_bytes; }
MT_EXPORT u32 mt_w_cpu_booted(void)          { return g_mt.cpu_booted; }
MT_EXPORT u32 mt_w_select_region(u32 rid)    { return mt_select_region(&g_mt, rid); }
MT_EXPORT u32 mt_w_apply_op(u32 row, u32 op, u32 imm) { return mt_apply_op(&g_mt, row, op, imm); }
MT_EXPORT u32 mt_w_cur_rows(void)            { return g_mt.cur_rows; }
MT_EXPORT u32 mt_w_cur_bits(void)            { return g_mt.cur_bits; }
MT_EXPORT u32 mt_w_bad(u32 row)              { return row < MT_MAX_WORDS ? g_mt.bad[row] : 0u; }
MT_EXPORT u32 mt_w_good(u32 row)             { return row < MT_MAX_WORDS ? g_mt.good[row] : 0u; }
MT_EXPORT u32 mt_w_broken_word(u32 row)      { return mt_broken_bits_word(&g_mt, row); }
MT_EXPORT u32 mt_w_broken_total(void)        { return mt_broken_bits_total(&g_mt); }
MT_EXPORT u32 mt_w_boot_cpu(void)            { return mt_boot_cpu(&g_mt); }
MT_EXPORT void mt_w_set_state(u32 mask, u32 bytes) {
    g_mt.repaired_mask = mask;
    g_mt.recovered_bytes = bytes;
    if ((mask >> 10u) & 1u) g_mt.cpu_booted = 1u;
    mt_select_region(&g_mt, g_mt.active_region);
}

MT_EXPORT i32 mt_w_node_parent(u32 i)        { return (i32)mt_node_get(i)->parent; }
MT_EXPORT u32 mt_w_node_kind(u32 i)          { return (u32)mt_node_get(i)->kind; }
MT_EXPORT u32 mt_w_node_addr_lo(u32 i)       { return mt_node_get(i)->addr_lo; }
MT_EXPORT i32 mt_w_node_region(u32 i)        { return (i32)mt_node_get(i)->region_id; }
MT_EXPORT u32 mt_w_node_name(u32 i)          { return mt_put(mt_node_get(i)->name); }
MT_EXPORT u32 mt_w_node_payload(u32 i)       { return mt_put(mt_node_get(i)->payload); }
MT_EXPORT u32 mt_w_node_req_skill(u32 i)     { return mt_put(mt_node_get(i)->req_skill); }

MT_EXPORT u32 mt_w_reg_fault(u32 r)          { return (u32)mt_region_get(r)->fault; }
MT_EXPORT u32 mt_w_reg_shape(u32 r)          { return (u32)mt_region_get(r)->shape; }
MT_EXPORT u32 mt_w_reg_rows(u32 r)           { return (u32)mt_region_get(r)->rows; }
MT_EXPORT u32 mt_w_reg_bits(u32 r)           { return (u32)mt_region_get(r)->bits; }
MT_EXPORT u32 mt_w_reg_par(u32 r)            { return (u32)mt_region_get(r)->par; }
MT_EXPORT u32 mt_w_reg_bytes(u32 r)          { return mt_region_get(r)->bytes_reward; }
MT_EXPORT u32 mt_w_reg_lesson(u32 r)         { return (u32)mt_region_get(r)->lesson_puzzle; }
MT_EXPORT u32 mt_w_reg_title(u32 r)          { return mt_put(mt_region_get(r)->title); }
MT_EXPORT u32 mt_w_reg_hint(u32 r)           { return mt_put(mt_region_get(r)->fix_hint); }
MT_EXPORT u32 mt_w_reg_insn(u32 r)           { return mt_put(mt_region_get(r)->req_insn); }
MT_EXPORT u32 mt_w_decode_path(u32 addr) {
    u8 path[MT_MAX_PATH];
    u32 n = tree_decode(addr, path);
    Buf b = buf_init(g_mt_text, sizeof g_mt_text);
    for (u32 i = 0u; i < n; i++) {
        if (i) buf_s(&b, ",");
        buf_i(&b, (i32)path[i]);
    }
    return b.n;
}
MT_EXPORT u32 mt_w_parity_word(void)         { return g_mt.parity_word; }
MT_EXPORT u32 mt_w_is_repaired(u32 r)        { return (r < MT_MAX_REGIONS) ? ((g_mt.repaired_mask >> r) & 1u) : 0u; }
MT_EXPORT u32 mt_w_addr_field(u32 addr, u32 field) {
    u32 ch = 0, rank = 0, bank = 0, row = 0, col = 0;
    tree_addr_fields(addr, &ch, &rank, &bank, &row, &col);
    if (field == 0u) return ch;
    if (field == 1u) return rank;
    if (field == 2u) return bank;
    if (field == 3u) return row;
    return col;
}
#endif
