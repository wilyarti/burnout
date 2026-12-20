/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause
 *
 * Native C99 unit tests for core/asm_env.c (lexer, unit types, RV32I engine,
 * trace recorder, and WASM display-list renderer). */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "../core/asm_env.h"

static void load_src(const char *s) {
    char *dst = (char *)asm_env_src_ptr();
    u32 len = (u32)strlen(s);
    assert(len < asm_env_src_cap());
    memcpy(dst, s, len);
    asm_env_set_source(len);
}

static void test_unit_types(void) {
    assert(asm_unit_mask(ASM_UNIT_BIT)    == 0x1u);
    assert(asm_unit_mask(ASM_UNIT_CRUMB)  == 0x3u);
    assert(asm_unit_mask(ASM_UNIT_NIBBLE) == 0xFu);
    assert(asm_unit_mask(ASM_UNIT_BYTE)   == 0xFFu);
    assert(asm_unit_mask(ASM_UNIT_HALF)   == 0xFFFFu);
    assert(asm_unit_mask(ASM_UNIT_WORD)   == 0xFFFFFFFFu);

    assert(strcmp(asm_unit_name(ASM_UNIT_BIT), "BIT (1b)") == 0);
    assert(strcmp(asm_unit_name(ASM_UNIT_CRUMB), "CRUMB (2b)") == 0);
    assert(strcmp(asm_unit_name(ASM_UNIT_NIBBLE), "NIBBLE (4b)") == 0);
    assert(strcmp(asm_unit_name(ASM_UNIT_BYTE), "BYTE (8b)") == 0);
    assert(strcmp(asm_unit_name(ASM_UNIT_HALF), "HALF (16b)") == 0);
    assert(strcmp(asm_unit_name(ASM_UNIT_WORD), "WORD (32b)") == 0);
}

static void test_pwr_en_bit_and_fault_nibble(void) {
    asm_env_init();
    asm_env_configure(ASM_UNIT_BIT, 10u /* a0 */, 0u, 1u);
    load_src("# Stage 1: PWR_EN 1-bit\nxori a0, a0, 1\n");
    assert(asm_env_error_count() == 0u);
    assert(asm_env_insn_count() == 1u);
    assert(asm_env_token_count() >= 5u);

    u32 st = asm_env_run(32u);
    assert(st == ASM_STAT_MATCH);
    assert(asm_env_out_val() == 1u);
    assert(asm_env_diff_mask() == 0u);
    assert(asm_env_trace_count() == 1u);

    /* Stage 2: 4-bit FAULT_CLR (0b1111 -> 0b0011 via andi) */
    asm_env_configure(ASM_UNIT_NIBBLE, 10u, 0xFu, 0x3u);
    load_src("andi a0, a0, 0x3\n");
    assert(asm_env_error_count() == 0u);
    assert(asm_env_run(32u) == ASM_STAT_MATCH);
    assert(asm_env_out_val() == 0x3u);
    assert(asm_env_diff_mask() == 0u);
}

static void test_byte_unit_binary_imm(void) {
    /* Exact Ch4 8-bit example from mobile screenshot: x1 = 0xA0 -> 0xA5 */
    asm_env_init();
    asm_env_configure(ASM_UNIT_BYTE, 1u /* x1 */, 0xA0u, 0xA5u);
    load_src("ori x1, x1, 0b0000_0101\n");
    assert(asm_env_error_count() == 0u);
    assert(asm_env_run(32u) == ASM_STAT_MATCH);
    assert(asm_env_out_val() == 0xA5u);
    assert(asm_env_diff_mask() == 0u);
}

static void test_loop_mem_and_subroutine(void) {
    asm_env_init();
    asm_env_configure(ASM_UNIT_WORD, 10u /* a0 */, 0u, 15u);
    asm_env_set_init_mem(0u, 5u); /* mem[0] = 5 */
    load_src(
        "lw t0, 0(x0)\n"
        "li a0, 0\n"
        "loop:\n"
        "add a0, a0, t0\n"
        "addi t0, t0, -1\n"
        "bne t0, x0, loop\n"
        "sw a0, 4(x0)\n"
    );
    assert(asm_env_error_count() == 0u);
    assert(asm_env_insn_count() == 6u);
    u32 st = asm_env_run(64u);
    assert(st == ASM_STAT_MATCH);
    assert(asm_env_out_val() == 15u); /* 5+4+3+2+1 */
    assert(asm_env_trace_count() > 6u);

    /* Subroutine jal / ret */
    asm_env_init();
    asm_env_configure(ASM_UNIT_HALF, 10u, 0x0010u, 0x0020u);
    load_src(
        "jal ra, double_it\n"
        "j done\n"
        "double_it:\n"
        "slli a0, a0, 1\n"
        "ret\n"
        "done:\n"
        "nop\n"
    );
    assert(asm_env_error_count() == 0u);
    assert(asm_env_run(32u) == ASM_STAT_MATCH);
    assert(asm_env_out_val() == 0x0020u);
}

static void test_symbols_and_errors(void) {
    asm_env_init();
    asm_env_configure(ASM_UNIT_NIBBLE, 10u, 0u, 4u);
    load_src("addi a0, x0, REPAIR\nsw a0, EAST(x0)\n");
    assert(asm_env_error_count() == 0u);
    assert(asm_env_run(16u) == ASM_STAT_MATCH);
    assert(asm_env_out_val() == 4u);

    /* Syntax error detection */
    load_src("addi a0, x0, 1\nfoobar a0, a0, 1\n");
    assert(asm_env_error_count() >= 1u);
    assert(asm_env_error_line() == 1u);
    assert(asm_env_status() == ASM_STAT_PARSE_ERR);
}

static void test_display_list_and_hit_test(void) {
    asm_env_init();
    asm_env_configure(ASM_UNIT_BYTE, 1u, 0xA0u, 0xA5u);
    load_src("ori x1, x1, 0x04\nori x1, x1, 0x01\n");
    assert(asm_env_run(16u) == ASM_STAT_MATCH);
    assert(asm_env_trace_count() == 2u);

    /* Narrow 360px mobile viewport (light mode) */
    u32 cmds_n = asm_env_build_frame(360u, 0u);
    u32 fh = asm_env_frame_height();
    assert(cmds_n > 20u && cmds_n < ASM_MAX_CMDS);
    assert(fh > 160u && fh < 2000u);

    const AsmDrawCmd *cmds = (const AsmDrawCmd *)asm_env_cmd_ptr();
    u32 led_count = 0u;
    for (u32 i = 0u; i < cmds_n; i++) {
        assert(cmds[i].kind >= ASM_CMD_RECT_FILL && cmds[i].kind <= ASM_CMD_LED_DISC);
        if (cmds[i].kind == ASM_CMD_TEXT) {
            u32 len = cmds[i].text_len & 0xFFFFu;
            assert(cmds[i].text_off + len <= ASM_TEXT_POOL);
        }
        /* Ensure no bit-box or LED disc overflows the 360px mobile width */
        if (cmds[i].kind == ASM_CMD_RECT_FILL || cmds[i].kind == ASM_CMD_RECT_STROKE) {
            assert(cmds[i].x >= 0 && cmds[i].x + cmds[i].w <= 360);
        }
        if (cmds[i].kind == ASM_CMD_LED_DISC) {
            led_count++;
            assert(cmds[i].x >= 0 && cmds[i].x <= 360);
        }
    }
    assert(led_count >= 16u);

    /* Dark mode desktop viewport + hit testing on trace rows */
    u32 cmds_d = asm_env_build_frame(720u, 1u);
    assert(cmds_d > 20u);
    int found_hit = 0;
    for (i32 y = 0; y < (i32)asm_env_frame_height(); y += 4) {
        i32 hit = asm_env_hit_test(100, y);
        if (hit >= 0) {
            asm_env_select_trace(hit);
            assert(asm_env_selected_trace() == hit);
            found_hit = 1;
            break;
        }
    }
    assert(found_hit == 1);
    assert(asm_env_hit_test(100, -10) == -1);
}

static void test_ram_copy_and_display(void) {
    asm_env_init();
    asm_env_configure(ASM_UNIT_WORD, 1u, 0u, 0u);
    asm_env_set_init_reg(2u, 0x3F0u); /* untouched sp should not clutter */
    asm_env_set_init_mem_addr(0x100u, 0x12345678u);
    load_src("lw x1, 256(x0)\nsw x1, 260(x0)\n");
    assert(asm_env_error_count() == 0u);
    asm_env_run(16u);
    assert(asm_env_reg(1u) == 0x12345678u);
    assert(asm_env_mem_count() == 2u);
    assert(asm_env_mem_addr(0u) == 0x100u);
    assert(asm_env_mem_val(0u) == 0x12345678u);
    assert(asm_env_mem_addr(1u) == 0x104u);
    assert(asm_env_mem_val(1u) == 0x12345678u);

    /* Render frame with hide_bits=1 (RAM-only puzzle) and verify RAM addresses appear in text pool */
    u32 cmds = asm_env_build_frame(480u, 4u);
    assert(cmds > 20u && cmds < ASM_MAX_CMDS);
    const char *pool = (const char *)asm_env_text_ptr();
    const AsmDrawCmd *cl = (const AsmDrawCmd *)asm_env_cmd_ptr();
    int saw_ram = 0, saw_100 = 0, saw_104 = 0, saw_sp = 0;
    for (u32 i = 0u; i < cmds; i++) {
        if (cl[i].kind != ASM_CMD_TEXT) continue;
        u32 len = cl[i].text_len & 0xFFFFu;
        const char *s = pool + cl[i].text_off;
        if (len == 3u && memcmp(s, "RAM", 3) == 0) saw_ram = 1;
        if (len == 5u && memcmp(s, "0x100", 5) == 0) saw_100 = 1;
        if (len == 5u && memcmp(s, "0x104", 5) == 0) saw_104 = 1;
        if (len == 2u && memcmp(s, "sp", 2) == 0) saw_sp = 1;
    }
    assert(saw_ram == 1);
    assert(saw_100 == 1);
    assert(saw_104 == 1);
    assert(saw_sp == 0);
}

int main(void) {
    test_unit_types();
    test_pwr_en_bit_and_fault_nibble();
    test_byte_unit_binary_imm();
    test_loop_mem_and_subroutine();
    test_symbols_and_errors();
    test_display_list_and_hit_test();
    test_ram_copy_and_display();
    printf("PASS: test_asm_env (7 suites)\n");
    return 0;
}
