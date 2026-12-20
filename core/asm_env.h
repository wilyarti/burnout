/* BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
 * SPDX-License-Identifier: BSD-2-Clause
 *
 * Standardised, strongly-typed C99/WASM RV32I Lexer, Unit-Type System,
 * Execution Engine, Trace Recorder, and Canvas Display-List Renderer. */
#ifndef BURNOUT_ASM_ENV_H
#define BURNOUT_ASM_ENV_H

#include <stdint.h>

typedef uint8_t  u8;
typedef uint16_t u16;
typedef uint32_t u32;
typedef int32_t  i32;

#ifndef ASM_EXPORT
#define ASM_EXPORT __attribute__((visibility("default")))
#endif

/* Strongly-typed hardware data units (bit -> word) */
typedef enum {
    ASM_UNIT_BIT    = 1,
    ASM_UNIT_CRUMB  = 2,
    ASM_UNIT_NIBBLE = 4,
    ASM_UNIT_BYTE   = 8,
    ASM_UNIT_HALF   = 16,
    ASM_UNIT_WORD   = 32
} AsmUnitType;

/* Lexer token kinds */
typedef enum {
    ASM_TOK_EOF = 0,
    ASM_TOK_MNEM,
    ASM_TOK_REG,
    ASM_TOK_IMM,
    ASM_TOK_SYM,
    ASM_TOK_LABEL,
    ASM_TOK_PUNCT,
    ASM_TOK_COMMENT,
    ASM_TOK_ERROR
} AsmTokenKind;

/* Standardised RV32I instruction opcodes */
typedef enum {
    ASM_OP_NOP = 0,
    ASM_OP_LI,
    ASM_OP_MV,
    ASM_OP_ADDI,
    ASM_OP_ADD,
    ASM_OP_SUB,
    ASM_OP_XORI,
    ASM_OP_ANDI,
    ASM_OP_ORI,
    ASM_OP_XOR,
    ASM_OP_AND,
    ASM_OP_OR,
    ASM_OP_SLLI,
    ASM_OP_SRLI,
    ASM_OP_LW,
    ASM_OP_SW,
    ASM_OP_LBU,
    ASM_OP_LB,
    ASM_OP_SB,
    ASM_OP_BEQ,
    ASM_OP_BNE,
    ASM_OP_BLT,
    ASM_OP_BGE,
    ASM_OP_J,
    ASM_OP_JAL,
    ASM_OP_JALR,
    ASM_OP_RET,
    ASM_OP_COUNT
} AsmOp;

/* Execution status */
typedef enum {
    ASM_STAT_READY = 0,
    ASM_STAT_RUNNING,
    ASM_STAT_HALTED,
    ASM_STAT_MATCH,
    ASM_STAT_MISMATCH,
    ASM_STAT_PARSE_ERR,
    ASM_STAT_STEP_CAP
} AsmStatus;

/* WASM Display-List draw command kinds */
typedef enum {
    ASM_CMD_RECT_FILL = 1,
    ASM_CMD_RECT_STROKE = 2,
    ASM_CMD_LINE = 3,
    ASM_CMD_TEXT = 4,
    ASM_CMD_LED_DISC = 5
} AsmDrawKind;

enum {
    ASM_SRC_CAP    = 4096,
    ASM_MAX_TOKENS = 512,
    ASM_MAX_LINES  = 64,
    ASM_MAX_INSNS  = 64,
    ASM_MAX_LABELS = 32,
    ASM_MAX_TRACE  = 64,
    ASM_MEM_WORDS  = 64,
    ASM_MAX_CMDS   = 2048,
    ASM_TEXT_POOL  = 8192
};

typedef struct {
    u16 offset;
    u16 len;
    u16 line;
    u16 col;
    u8  kind;     /* AsmTokenKind */
    u8  reg_id;   /* 0..31 if ASM_TOK_REG */
    i32 num_val;  /* parsed immediate/symbol value */
} AsmToken;

typedef struct {
    u8  op;       /* AsmOp */
    u8  rd;
    u8  rs1;
    u8  rs2;
    i32 imm;
    u16 line_idx; /* source line number (0-based) */
    u16 tok_start;
} AsmInstr;

typedef struct {
    u16 step;
    u16 pc;       /* instruction index */
    u16 line_idx;
    u8  op;
    u8  rd;
    u32 before_val;
    u32 after_val;
    u32 out_val;
    u32 diff_mask;
    u32 mem_addr;
    u8  branch_taken;
    u8  is_store;
    u32 regs_snap[32];
    u32 mem_snap[8];
} AsmTraceFrame;

/* Flat 32-byte draw command struct for zero-overhead WASM -> Canvas2D blitting */
typedef struct {
    i32 kind;      /* AsmDrawKind */
    i32 x;
    i32 y;
    i32 w;         /* or x2 for LINE */
    i32 h;         /* or y2 for LINE */
    u32 color;     /* 0xRRGGBBAA */
    u32 text_off;  /* byte offset into text pool */
    u32 text_len;  /* byte length + flags in upper 16 bits (bit 16: bold, bit 17: align center, bit 18: align right, bits 20..27: font_px) */
} AsmDrawCmd;

/* Core C API (also usable from native C unit tests) */
u32         asm_unit_mask(u32 unit);
const char *asm_unit_name(u32 unit);

ASM_EXPORT void      asm_env_init(void);
ASM_EXPORT uintptr_t asm_env_src_ptr(void);
ASM_EXPORT u32       asm_env_src_cap(void);
ASM_EXPORT u32       asm_env_set_source(u32 len);

ASM_EXPORT void      asm_env_configure(u32 unit_bits, u32 target_reg, u32 bad_val, u32 good_val);
ASM_EXPORT void      asm_env_set_init_reg(u32 reg, u32 val);
ASM_EXPORT void      asm_env_set_init_mem(u32 word_idx, u32 val);
ASM_EXPORT void      asm_env_set_init_mem_addr(u32 byte_addr, u32 val);
ASM_EXPORT u32       asm_env_mem_count(void);
ASM_EXPORT u32       asm_env_mem_addr(u32 idx);
ASM_EXPORT u32       asm_env_mem_val(u32 idx);
ASM_EXPORT void      asm_env_set_live_state(u32 pc_bytes, u32 step_count);

ASM_EXPORT void      asm_env_reset(void);
ASM_EXPORT u32       asm_env_step(void);
ASM_EXPORT u32       asm_env_run(u32 max_steps);
ASM_EXPORT void      asm_env_select_trace(i32 idx);

/* State & telemetry getters */
ASM_EXPORT u32       asm_env_status(void);
ASM_EXPORT u32       asm_env_unit(void);
ASM_EXPORT u32       asm_env_pc(void);
ASM_EXPORT u32       asm_env_token_count(void);
ASM_EXPORT u32       asm_env_insn_count(void);
ASM_EXPORT u32       asm_env_error_count(void);
ASM_EXPORT u32       asm_env_error_line(void);
ASM_EXPORT u32       asm_env_trace_count(void);
ASM_EXPORT i32       asm_env_selected_trace(void);
ASM_EXPORT u32       asm_env_reg(u32 r);
ASM_EXPORT u32       asm_env_out_val(void);
ASM_EXPORT u32       asm_env_diff_mask(void);

/* WASM-rendered Canvas Display List API */
ASM_EXPORT u32       asm_env_build_frame(u32 width_px, u32 dark_mode);
ASM_EXPORT u32       asm_env_frame_height(void);
ASM_EXPORT u32       asm_env_cmd_count(void);
ASM_EXPORT uintptr_t asm_env_cmd_ptr(void);
ASM_EXPORT uintptr_t asm_env_text_ptr(void);
ASM_EXPORT i32       asm_env_hit_test(i32 x, i32 y);

#endif
