/* BURNOUT: Track 2.5 — ASM -> C Fundamentals Bridge
 * Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
 *
 * 8 progressive modules bridging RV32I/ARM64 assembly directly into C11:
 *  - Side-by-side C11 <-> RV32I / ARM64 lowering with synchronized line highlighting
 *  - 8 tailored interactive hardware visualizers
 *  - 24 interactive dissection challenges (3 per module) + shared Bytes + Cloud sync
 *  - Zero innerHTML, zero inline styles (strict CSP). */

import { fetchCloudProgress, queueCloudSave } from './cloud_auth.js?v=20261229.345';
import { earnSharedBytes, reportAsmPuzzleSolved } from './hub_economy.js?v=20261226.302';
import { recordLevelUnlock, mountBayesStatusPill } from './bayes_engine.js?v=20261226.302';

const STORAGE_KEY = 'burnout_c_bridge_v1';

const $ = (id) => document.getElementById(id);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
};

/* ---------- 8 Progressive Track 2.5 Modules ---------- */
const MODULES = [
  {
    id: 'cb_01',
    num: 'MOD 01',
    title: 'Fixed-Width Types, Bit-Ops & Integer Promotion',
    asmCallback: 'Refresh Callback: R0–R3, A1 (lb vs lbu, srai vs srli), A2 (packed MMIO splice).',
    summary: 'Exact-width <stdint.h> types control whether the compiler emits sign-extending lb or zero-extending lbu—and why uint8_t promotes to signed int before shifting.',
    cLines: [
      { g: 1, t: 'uint32_t splice_ecc(uint32_t cfg, uint8_t ecc) {' },
      { g: 2, t: '    uint32_t field = ((uint32_t)ecc & 0xFu) << 4;' },
      { g: 3, t: '    return (cfg & ~0xF0u) | field;' },
      { g: 4, t: '}' },
    ],
    rvLines: [
      { g: 1, t: 'splice_ecc:                  # a0=cfg, a1=ecc' },
      { g: 2, t: '  andi  a1, a1, 0xF          # mask low 4 bits' },
      { g: 2, t: '  slli  a1, a1, 4            # shift into [7:4]' },
      { g: 3, t: '  andi  a0, a0, -241         # clear ~0xF0' },
      { g: 3, t: '  or    a0, a0, a1           # splice field' },
      { g: 4, t: '  ret' },
    ],
    armLines: [
      { g: 1, t: 'splice_ecc:                  // w0=cfg, w1=ecc' },
      { g: 2, t: '  and   w1, w1, #0xf         // mask low 4 bits' },
      { g: 3, t: '  bic   w0, w0, #0xf0        // clear [7:4]' },
      { g: 3, t: '  orr   w0, w0, w1, lsl #4   // shifted OR' },
      { g: 4, t: '  ret' },
    ],
    vizType: 'bits',
    labDir: 'labs/c_fundamentals/01_types_bits',
    labCmd: 'cd labs/c_fundamentals/01_types_bits && make test',
    labDesc: 'Implement extract_field(), splice_field(), popcount32_sparse(), and overflow-safe add_u32_checked() under ASan + UBSan.',
    questions: [
      {
        id: 'q1',
        prompt: 'What RV32I load instruction does reading `int8_t d = *p;` emit vs `uint8_t d = *p;`?',
        code: 'int8_t  a = *signed_ptr;\nuint8_t b = *unsigned_ptr;',
        options: [
          '`lb` (sign-extend bit 7 into bits [31:8]) for `int8_t`; `lbu` (zero-extend) for `uint8_t`.',
          '`lw` for both, followed by a branch.',
          '`lbu` for both; C never sign-extends bytes.',
          '`srai` for `uint8_t` and `srli` for `int8_t`.',
        ],
        answer: 0,
        explain: 'Signed `int8_t` lowers to `lb` (sign-extending bit 7), whereas `uint8_t` lowers to `lbu` (zero-extending upper 24 bits).',
      },
      {
        id: 'q2',
        prompt: 'Why is `uint32_t x = (b << 24);` Undefined Behavior in C11 when `uint8_t b = 0xDE;`?',
        code: 'uint8_t b = 0xDE;\nuint32_t bad  = b << 24;\nuint32_t good = (uint32_t)b << 24;',
        options: [
          '`uint8_t` promotes to signed 32-bit `int` before `<<`; shifting `0xDE` left by 24 overflows signed `int`!',
          'C forbids shifting any variable by more than 16 bits.',
          'Because `0xDE` is odd and cannot be shifted.',
          'Only ARM64 forbids it; RV32I allows signed overflow in C.',
        ],
        answer: 0,
        explain: 'C integer promotion widens `uint8_t` to signed `int`. Shifting a 1 into or past the sign bit of signed `int` is UB—cast to `(uint32_t)` first.',
      },
      {
        id: 'q3',
        prompt: 'Why can `-O2` optimize away `if (a + b < a)` when `a` and `b` are signed `int` (not `uint32_t`)?',
        code: 'bool bad_check(int a, int b) {\n    if (b > 0 && a + b < a) return false;\n    return true;\n}',
        options: [
          'Signed overflow is UB in C, so the optimizer assumes `a + b` can never wrap and folds `a + b < a` to `false`!',
          'Because `int` is always 64 bits on Linux.',
          'Because `sltu` does not exist on RISC-V.',
          'Because `if` statements are ignored at `-O2`.',
        ],
        answer: 0,
        explain: 'Unsigned arithmetic wraps modulo 2^N cleanly; signed overflow is UB, allowing the compiler to delete post-hoc overflow checks.',
      },
    ],
  },
  {
    id: 'cb_02',
    num: 'MOD 02',
    title: 'Variables, Storage Duration & ELF Sections',
    asmCallback: 'Refresh Callback: 0x80000000 DRAM vs 0x10000100 stack RAM vs ROM helpers.',
    summary: 'Every C variable lands in a concrete ELF section (.text, .rodata, .data, .bss, or Stack sp) with distinct lifetime and startup cost.',
    cLines: [
      { g: 1, t: 'static const uint32_t k_lim[4] = {16, 64, 256, 1024};' },
      { g: 2, t: 'uint32_t g_boot_magic = 0xB00710ADu;' },
      { g: 3, t: 'uint32_t g_total_scrubs;' },
      { g: 4, t: 'uint32_t record(uint32_t n) {' },
      { g: 5, t: '    static uint32_t seq = 0;' },
      { g: 6, t: '    uint32_t tmp = g_total_scrubs + n;' },
      { g: 7, t: '    g_total_scrubs = tmp; return ++seq;' },
      { g: 8, t: '}' },
    ],
    rvLines: [
      { g: 1, t: '.section .rodata  # k_lim in Flash/ROM' },
      { g: 2, t: '.section .data    # g_boot_magic copied by crt0' },
      { g: 3, t: '.section .bss     # g_total_scrubs zeroed by crt0' },
      { g: 4, t: '.section .text    # record() machine code' },
      { g: 5, t: '  # seq lives in .bss (persists across calls)' },
      { g: 6, t: '  # tmp lives in register t0 / stack sp' },
      { g: 7, t: '  lw t0, g_total_scrubs; add t0, t0, a0; sw t0, ...' },
      { g: 8, t: '  ret' },
    ],
    armLines: [
      { g: 1, t: '.section .rodata  // k_lim read-only page' },
      { g: 2, t: '.section .data    // LMA in Flash -> VMA in RAM' },
      { g: 3, t: '.section .bss     // 0 bytes in ELF file!' },
      { g: 4, t: '.section .text    // record() instructions' },
      { g: 5, t: '  // seq: static local -> .bss, internal linkage' },
      { g: 6, t: '  // tmp: automatic -> register w1 / stack' },
      { g: 7, t: '  adrp x1, g_total_scrubs; ldr w2, [x1]; add w2, w2, w0' },
      { g: 8, t: '  ret' },
    ],
    vizType: 'sections',
    labDir: 'labs/c_fundamentals/02_sections_storage',
    labCmd: 'cd labs/c_fundamentals/02_sections_storage && make test && make sections',
    labDesc: 'Build a two-file DRAM telemetry counter testing static vs extern linkage and inspect .text/.rodata/.data/.bss with nm & objdump -h.',
    questions: [
      {
        id: 'q1',
        prompt: 'Why does a 64 KB zero-initialized array `uint32_t bank[16384];` add 0 bytes to the compiled ELF/Flash binary?',
        code: 'uint32_t dram_shadow[16384]; /* file-scope */',
        options: [
          'It is placed in `.bss` (`NOBITS`), which records only its size; startup code (`crt0`) zeroes that RAM range before `main()`.',
          'The compiler deletes arrays larger than 4 KB.',
          'It is compressed with gzip inside `.text`.',
          'It is allocated on the stack when `main()` starts.',
        ],
        answer: 0,
        explain: '`.bss` occupies zero bytes on disk/Flash. `crt0` loops over `[__bss_start, __bss_end)` storing zeroes into RAM before calling `main()`.',
      },
      {
        id: 'q2',
        prompt: 'What is the difference between `static` on a file-scope variable vs `static` on a function-local variable?',
        code: 'static uint32_t s_peak;      /* file scope */\nvoid f(void) { static uint32_t seq = 0; }',
        options: [
          'File-scope `static` restricts linkage to the current `.c` file; local `static` gives static storage duration (`.bss`/`.data`) so it persists across calls.',
          'Both put the variable on the stack.',
          'Local `static` makes the variable read-only (`const`).',
          'File-scope `static` makes the variable visible to all `.c` files.',
        ],
        answer: 0,
        explain: 'File-scope `static` hides the symbol from the linker (`nm` shows lowercase `b`/`d`), while local `static` moves a local off the stack into `.bss`/`.data`.',
      },
      {
        id: 'q3',
        prompt: 'On a bare-metal MCU, why does `.data` have both a Flash Load Address (LMA) and a RAM Run Address (VMA)?',
        code: 'uint32_t g_boot_magic = 0xB00710ADu;',
        options: [
          'Initial values must survive power-off in non-volatile Flash (LMA), then `crt0` copies them to writable RAM (VMA) before `main()`.',
          'Because `.data` is executed as instructions from Flash.',
          'Because RAM is read-only after reset.',
          'Only `.rodata` needs a VMA in RAM.',
        ],
        answer: 0,
        explain: 'RAM loses contents on power-off, so initializers live in Flash (LMA) and are copied to RAM (VMA) at boot.',
      },
    ],
  },
  {
    id: 'cb_03',
    num: 'MOD 03',
    title: 'Control Flow Lowering (if, Loops, switch & Branchless)',
    asmCallback: 'Refresh Callback: R6–R8 (bne countdown loops), P7 (jalr jump table), A4 (branchless sltu).',
    summary: 'See how compilers turn for-loops into bottom-tested do-while loops, dense switches into O(1) jump tables, and ternaries into branchless cmov/csel.',
    cLines: [
      { g: 1, t: 'uint32_t clamp_u32(uint32_t x, uint32_t lo, uint32_t hi) {' },
      { g: 2, t: '    uint32_t t = (x < lo) ? lo : x;' },
      { g: 3, t: '    return (t > hi) ? hi : t;' },
      { g: 4, t: '}' },
    ],
    rvLines: [
      { g: 1, t: 'clamp_u32:                   # a0=x, a1=lo, a2=hi' },
      { g: 2, t: '  bltu  a0, a1, use_lo       # or branchless sltu mask' },
      { g: 2, t: '  mv    a1, a0' },
      { g: 3, t: 'use_lo: bltu a2, a1, use_hi' },
      { g: 3, t: '  mv    a0, a1; ret' },
      { g: 4, t: 'use_hi: mv a0, a2; ret' },
    ],
    armLines: [
      { g: 1, t: 'clamp_u32:                   // w0=x, w1=lo, w2=hi' },
      { g: 2, t: '  cmp   w0, w1' },
      { g: 2, t: '  csel  w0, w1, w0, lo       // zero branches!' },
      { g: 3, t: '  cmp   w0, w2' },
      { g: 3, t: '  csel  w0, w2, w0, hi       // zero branches!' },
      { g: 4, t: '  ret' },
    ],
    vizType: 'cfg',
    labDir: 'labs/c_fundamentals/03_control_flow',
    labCmd: 'cd labs/c_fundamentals/03_control_flow && make test && make asm',
    labDesc: 'Implement MTDMG_0..5 fault dispatch twice (if/else vs dense switch) plus branchless clamp_u32() and compare objdump output.',
    questions: [
      {
        id: 'q1',
        prompt: 'Why does GCC/Clang at `-O2` convert a `for (i = 0; i < n; i++)` loop into a top guard + bottom-branch `do-while`?',
        code: 'if (n == 0) goto done;\nloop:\n  /* body */\n  if (++i < n) goto loop;',
        options: [
          'It cuts per-iteration branches from 2 (top test + bottom unconditional `j`) down to 1 conditional branch at the bottom!',
          'Because RV32I cannot branch forward.',
          'Because `for` loops are deprecated in C11.',
          'To force an extra stack push per iteration.',
        ],
        answer: 0,
        explain: 'Loop inversion eliminates the unconditional jump back to the top on every iteration, leaving a single backward `bne`/`bltu`.',
      },
      {
        id: 'q2',
        prompt: 'When does a compiler lower a `switch (code)` into an O(1) jump table (like P7 `jalr`) instead of chained compares?',
        code: 'switch (code) { case 0: ... case 1: ... case 2: ... case 3: ... case 4: ... case 5: ... }',
        options: [
          'When case values are dense/contiguous (small range) and there are enough cases to beat a few branches.',
          'Only when case values are powers of 2.',
          'Never—C always compiles `switch` as linear `if/else`.',
          'Only at `-O0`.',
        ],
        answer: 0,
        explain: 'Dense integer cases let the compiler emit one bounds check (`bgeu`) + indexed table load + indirect jump (`jalr`/`br`).',
      },
      {
        id: 'q3',
        prompt: 'What does short-circuit evaluation guarantee in `if (p != NULL && p->word != 0)`?',
        code: 'if (p != NULL && p->word != 0) { ... }',
        options: [
          'If `p == NULL`, the compiler emits `beq p, x0, skip` BEFORE emitting `lw t0, 0(p)`, preventing a NULL dereference.',
          'Both sides are always evaluated in parallel.',
          'It evaluates `p->word` first, then checks `p != NULL`.',
          'It disables branch prediction.',
        ],
        answer: 0,
        explain: '`&&` and `||` are sequence points that branch immediately once the outcome is known—making `p && p->field` safe.',
      },
    ],
  },
  {
    id: 'cb_04',
    num: 'MOD 04',
    title: 'Pointers, Scaled Arithmetic, Arrays & Strings',
    asmCallback: 'Refresh Callback: R5 (+4B stride), P3 (two-pointer mirror), P4 (linked list), P5 (**ptr), P8 (bltu).',
    summary: 'In C, `p + 1` adds `sizeof(*p)` bytes—matching the `+4` / `+8` strides you manually added in assembly—and `a[i]` is literally `*(a + i)`.',
    cLines: [
      { g: 1, t: 'void reverse_words(uint32_t *lo, uint32_t *hi) {' },
      { g: 2, t: '    while (lo < hi) {' },
      { g: 3, t: '        uint32_t tmp = *lo;' },
      { g: 4, t: '        *lo++ = *hi;' },
      { g: 5, t: '        *hi-- = tmp;' },
      { g: 6, t: '    }' },
      { g: 7, t: '}' },
    ],
    rvLines: [
      { g: 1, t: 'reverse_words:               # a0=lo, a1=hi' },
      { g: 2, t: '  bgeu  a0, a1, done         # unsigned ptr compare!' },
      { g: 3, t: 'loop: lw t0, 0(a0)' },
      { g: 4, t: '  lw    t1, 0(a1); sw t1, 0(a0); addi a0, a0, 4' },
      { g: 5, t: '  sw    t0, 0(a1); addi a1, a1, -4' },
      { g: 6, t: '  bltu  a0, a1, loop' },
      { g: 7, t: 'done: ret' },
    ],
    armLines: [
      { g: 1, t: 'reverse_words:               // x0=lo, x1=hi' },
      { g: 2, t: '  cmp   x0, x1; b.hs done    // unsigned >= check' },
      { g: 3, t: 'loop: ldr w2, [x0]' },
      { g: 4, t: '  ldr   w3, [x1]; str w3, [x0], #4' },
      { g: 5, t: '  str   w2, [x1], #-4' },
      { g: 6, t: '  cmp   x0, x1; b.lo loop' },
      { g: 7, t: 'done: ret' },
    ],
    vizType: 'ptr',
    labDir: 'labs/c_fundamentals/04_pointers_strings',
    labCmd: 'cd labs/c_fundamentals/04_pointers_strings && make test',
    labDesc: 'Implement pointer-only reverse_words(), intrusive patch_linked_nodes(), and bounds-safe copy_label_bounded() without strcpy.',
    questions: [
      {
        id: 'q1',
        prompt: 'If `uint32_t *p = (uint32_t *)0x80000000;`, what byte address is `p + 3`?',
        code: 'uint32_t *p = (uint32_t *)0x80000000;\nuint32_t *q = p + 3;',
        options: [
          '`0x8000000C` (adds `3 * sizeof(uint32_t)` = +12 bytes).',
          '`0x80000003` (adds +3 bytes).',
          '`0x80000018` (adds +24 bytes).',
          '`0x80000004` (always adds +4).',
        ],
        answer: 0,
        explain: 'Pointer arithmetic scales by `sizeof(*p)`. For raw byte-offset math (like `CONTAINER_OF`), cast to `(char *)` or `(uint8_t *)` first.',
      },
      {
        id: 'q2',
        prompt: 'What is the difference between `const uint32_t *p` and `uint32_t * const p`?',
        code: 'const uint32_t *a;  /* read right-to-left */\nuint32_t * const b;',
        options: [
          '`a` is a mutable pointer to read-only data (`*a = 1` forbidden, `a++` ok); `b` is a fixed pointer to mutable data (`*b = 1` ok, `b++` forbidden).',
          'They are identical.',
          '`a` lives in `.rodata` and `b` lives in `.bss`.',
          'Both forbid modifying `*p`.',
        ],
        answer: 0,
        explain: 'Read pointer declarations right-to-left: `const T *` = pointer to const T; `T * const` = const pointer to T.',
      },
      {
        id: 'q3',
        prompt: 'Why is `strcpy(dst, src)` dangerous on fixed buffers like `char dst[16]`?',
        code: 'char dst[16];\nstrcpy(dst, untrusted_label); /* hazard! */',
        options: [
          '`strcpy` keeps writing bytes until it sees `\'\\0\'` in `src`, overflowing `dst` and corrupting adjacent stack variables or `ra`!',
          '`strcpy` refuses to copy strings shorter than 16 bytes.',
          '`strcpy` omits the NUL terminator.',
          '`strcpy` only works on `uint32_t` arrays.',
        ],
        answer: 0,
        explain: 'Always bound string copies by destination capacity (`dst_cap - 1`) and explicitly write `dst[i] = \'\\0\'`.',
      },
    ],
  },
  {
    id: 'cb_05',
    num: 'MOD 05',
    title: 'Functions, Stack Frames, ABI & Function Pointers',
    asmCallback: 'Refresh Callback: R12 (jal/ret), P6 (sp + ra/s0 frame), P7 (jalr dispatch), P9 (recursive stack walk).',
    summary: 'The calling convention (ABI) maps C arguments directly to a0–a7 / x0–x7, saves ra/s0 on sp for non-leaf calls, and compiles function pointers to jalr/blr.',
    cLines: [
      { g: 1, t: 'typedef uint32_t (*scrub_fn)(uint32_t, uint32_t);' },
      { g: 2, t: 'uint32_t dispatch(uint8_t op, uint32_t w, uint32_t m) {' },
      { g: 3, t: '    if (op >= 4) return w;' },
      { g: 4, t: '    return k_table[op](w, m);' },
      { g: 5, t: '}' },
    ],
    rvLines: [
      { g: 1, t: '# k_table in .rodata holds 4 function addresses' },
      { g: 2, t: 'dispatch:                    # a0=op, a1=w, a2=m' },
      { g: 3, t: '  li    t0, 4; bgeu a0, t0, ret_w' },
      { g: 4, t: '  slli  t0, a0, 2; add t0, t1, t0; lw t2, 0(t0)' },
      { g: 4, t: '  mv    a0, a1; mv a1, a2; jr t2  # tail call!' },
      { g: 5, t: 'ret_w: mv a0, a1; ret' },
    ],
    armLines: [
      { g: 1, t: '// k_table: array of 64-bit code pointers' },
      { g: 2, t: 'dispatch:                    // w0=op, w1=w, w2=m' },
      { g: 3, t: '  cmp   w0, #3; b.hi ret_w' },
      { g: 4, t: '  adrp  x3, k_table; ldr x3, [x3, x0, lsl #3]' },
      { g: 4, t: '  mov   w0, w1; mov w1, w2; br x3 // tail call!' },
      { g: 5, t: 'ret_w: mov w0, w1; ret' },
    ],
    vizType: 'stack',
    labDir: 'labs/c_fundamentals/05_functions_abi',
    labCmd: 'cd labs/c_fundamentals/05_functions_abi && make test && make asm',
    labDesc: 'Build a function-pointer scrub dispatch table + bounded recursive tree XOR accumulator and compare -O0 vs -O2 prologues.',
    questions: [
      {
        id: 'q1',
        prompt: 'Why does a leaf function (one that calls no other functions) often allocate ZERO stack space at `-O2`?',
        code: 'uint32_t fn_xor(uint32_t w, uint32_t m) { return w ^ m; }',
        options: [
          'It never overwrites `ra`/`x30` with a nested call and uses only argument/caller-saved registers (`a0–a7`, `t0–t6`), so no `sp` frame is needed.',
          'Leaf functions are forbidden from using registers.',
          'Because `ret` automatically pops `sp`.',
          'Because C allocates leaf locals on the heap.',
        ],
        answer: 0,
        explain: 'Only non-leaf functions (or functions spilling callee-saved `s0–s11` / taking `&local`) need a stack prologue/epilogue.',
      },
      {
        id: 'q2',
        prompt: 'What happens if a C function passes a `uint32_t x` by value vs by pointer `uint32_t *out`?',
        code: 'void inc_val(uint32_t x)   { x++; }\nvoid inc_ptr(uint32_t *px) { (*px)++; }',
        options: [
          '`inc_val` modifies only its register copy in `a0`; `inc_ptr` receives the caller\'s address in `a0` and executes `lw`/`addi`/`sw` into caller memory.',
          'Both modify the caller\'s variable.',
          '`inc_ptr` copies the entire RAM bank onto the stack.',
          '`inc_val` writes back to memory on `ret`.',
        ],
        answer: 0,
        explain: 'C is strictly pass-by-value; passing a pointer passes an address value so the callee can load/store through it.',
      },
      {
        id: 'q3',
        prompt: 'Why should recursive tree walkers on embedded/systems targets enforce a `max_depth` bound?',
        code: 'uint32_t tree_xor_bounded(const fault_node_t *n, unsigned max_depth);',
        options: [
          'Each recursive frame consumes stack (`sp -= frame_size`); an unbounded or cyclic pointer graph causes stack overflow into adjacent memory.',
          'Because C11 forbids recursion deeper than 3.',
          'Because `ra` is only 8 bits wide.',
          'Because `malloc` fails inside recursion.',
        ],
        answer: 0,
        explain: 'Every nested call pushes a frame onto the finite stack; bounding depth prevents stack overflow on malformed/deep inputs.',
      },
    ],
  },
  {
    id: 'cb_06',
    num: 'MOD 06',
    title: 'Structs, Alignment Padding, Unions & memcpy',
    asmCallback: 'Refresh Callback: P2 (8-byte mixed-width Cell Descriptor offsets +0, +4, +6, +7).',
    summary: 'CPUs prefer naturally aligned loads; compilers insert hidden padding bytes unless you order struct fields largest-to-smallest, and memcpy avoids unaligned/aliasing UB.',
    cLines: [
      { g: 1, t: 'typedef struct {' },
      { g: 2, t: '    uint32_t word;   /* +0 (4B align) */' },
      { g: 3, t: '    uint16_t ttl;    /* +4 (2B align) */' },
      { g: 4, t: '    uint8_t  fault;  /* +6 (1B align) */' },
      { g: 5, t: '    uint8_t  flags;  /* +7 (1B align) */' },
      { g: 6, t: '} cell_desc_t;       /* sizeof == 8!  */' },
    ],
    rvLines: [
      { g: 1, t: '# cell_desc_t *p in a0 (stride = 8 bytes)' },
      { g: 2, t: '  lw    t0, 0(a0)            # p->word  (+0)' },
      { g: 3, t: '  lhu   t1, 4(a0)            # p->ttl   (+4)' },
      { g: 4, t: '  lbu   t2, 6(a0)            # p->fault (+6)' },
      { g: 5, t: '  lbu   t3, 7(a0)            # p->flags (+7)' },
      { g: 6, t: '  addi  a0, a0, 8            # p++ (+sizeof)' },
    ],
    armLines: [
      { g: 1, t: '// cell_desc_t *p in x0 (stride = 8 bytes)' },
      { g: 2, t: '  ldr   w1, [x0, #0]         // p->word  (+0)' },
      { g: 3, t: '  ldrh  w2, [x0, #4]         // p->ttl   (+4)' },
      { g: 4, t: '  ldrb  w3, [x0, #6]         // p->fault (+6)' },
      { g: 5, t: '  ldrb  w4, [x0, #7]         // p->flags (+7)' },
      { g: 6, t: '  add   x0, x0, #8           // p++' },
    ],
    vizType: 'struct',
    labDir: 'labs/c_fundamentals/06_structs_layout',
    labCmd: 'cd labs/c_fundamentals/06_structs_layout && make test',
    labDesc: 'Verify 8-byte cell_desc_t via _Static_assert + offsetof, decode tagged-union bus_packet_t, and implement UB-free read_u32_le().',
    questions: [
      {
        id: 'q1',
        prompt: 'What is `sizeof(struct bad)` on a 32/64-bit ABI with natural alignment?',
        code: 'struct bad { uint8_t fault; uint32_t word; uint8_t flags; };',
        options: [
          '12 bytes (3 pad bytes after `fault` so `word` sits at +4, plus 3 tail pad bytes so arrays stay 4-byte aligned).',
          '6 bytes (C packs all structs tightly by default).',
          '8 bytes.',
          '16 bytes.',
        ],
        answer: 0,
        explain: 'Reordering fields from largest to smallest alignment (`word`, `fault`, `flags`) shrinks it from 12 bytes to 8 bytes with zero runtime penalty.',
      },
      {
        id: 'q2',
        prompt: 'Why is `uint32_t v; memcpy(&v, byte_ptr, 4);` superior to `uint32_t v = *(uint32_t *)byte_ptr;`?',
        code: 'uint32_t v;\nmemcpy(&v, raw_bytes + 1, sizeof(v));',
        options: [
          'Casting an unaligned `uint8_t *` to `uint32_t *` is UB (alignment + strict aliasing); `memcpy` is 100% legal C11 and compiles to a single load at `-O2`.',
          '`memcpy` automatically converts big-endian to little-endian.',
          'Pointer casts never compile in C11.',
          '`memcpy` allocates memory on the heap.',
        ],
        answer: 0,
        explain: 'Compilers recognize fixed-size `memcpy` as an intrinsic and emit a single fast load while keeping your code UB-free.',
      },
      {
        id: 'q3',
        prompt: 'What does `_Static_assert(sizeof(cell_desc_t) == 8, "...")` do?',
        code: '_Static_assert(sizeof(cell_desc_t) == 8, "must be 8B");',
        options: [
          'Fails the build at compile time if layout/padding ever drifts from 8 bytes—zero runtime cost.',
          'Runs a check every time a `cell_desc_t` is created at runtime.',
          'Forces the compiler to ignore alignment.',
          'Allocates 8 bytes in `.bss`.',
        ],
        answer: 0,
        explain: 'C11 `_Static_assert` catches ABI/padding regressions immediately during compilation.',
      },
    ],
  },
  {
    id: 'cb_07',
    num: 'MOD 07',
    title: 'Preprocessor, Multi-File Builds, volatile & -O2',
    asmCallback: 'Refresh Callback: Refresh Macros vs Functions, A8 MMIO READY(gp) polling, Bridge hoisting.',
    summary: 'Macros do raw text substitution (watch parentheses & double-evaluation!), while `volatile` tells the optimizer an MMIO address can change outside CPU control.',
    cLines: [
      { g: 1, t: 'uint32_t wait_ready(const volatile uint32_t *reg) {' },
      { g: 2, t: '    while ((*reg & 1u) == 0u) {' },
      { g: 3, t: '        /* spin until hardware sets bit 0 */' },
      { g: 4, t: '    }' },
      { g: 5, t: '    return *reg;' },
      { g: 6, t: '}' },
    ],
    rvLines: [
      { g: 1, t: 'wait_ready:                  # a0=volatile *reg' },
      { g: 2, t: 'poll: lw   t0, 0(a0)         # FRESH load every tick!' },
      { g: 2, t: '  andi t0, t0, 1' },
      { g: 4, t: '  beq  t0, x0, poll' },
      { g: 5, t: '  lw   a0, 0(a0)             # fresh volatile read' },
      { g: 6, t: '  ret' },
    ],
    armLines: [
      { g: 1, t: 'wait_ready:                  // x0=volatile *reg' },
      { g: 2, t: 'poll: ldr  w1, [x0]          // FRESH load every tick!' },
      { g: 4, t: '  tbz  w1, #0, poll          // branch if bit 0 == 0' },
      { g: 5, t: '  ldr  w0, [x0]' },
      { g: 6, t: '  ret' },
    ],
    vizType: 'volatile',
    labDir: 'labs/c_fundamentals/07_build_volatile',
    labCmd: 'cd labs/c_fundamentals/07_build_volatile && make test && make asm',
    labDesc: 'Fix broken precedence/double-eval macros in bus_mmio.h and compare objdump of volatile vs non-volatile MMIO polling.',
    questions: [
      {
        id: 'q1',
        prompt: 'What happens to `while ((*reg & 1u) == 0u) {}` at `-O2` if `reg` is `const uint32_t *` (missing `volatile`)?',
        code: '/* Missing volatile! */\nwhile ((*reg & 1u) == 0u) {}',
        options: [
          'The compiler hoists `lw`/`ldr` OUTSIDE the loop—if bit 0 starts at 0, it emits an infinite branch-to-self (`j .`) that never re-reads hardware!',
          'It reads the register twice as fast.',
          'It triggers a compile-time syntax error.',
          'Nothing changes; `-O2` never hoists memory loads.',
        ],
        answer: 0,
        explain: 'Without `volatile`, the optimizer proves `*reg` is never written inside the loop and loads it only once.',
      },
      {
        id: 'q2',
        prompt: 'What is the bug in `#define DOUBLE(x) (x + x)` when called as `DOUBLE(i++)`?',
        code: 'uint32_t i = 5;\nuint32_t y = DOUBLE(i++); /* expands to (i++ + i++)! */',
        options: [
          'Macro text substitution evaluates `i++` TWICE in one expression—causing Undefined Behavior (unsequenced modification). Use a `static inline` function!',
          'Macros cannot accept `uint32_t`.',
          'It computes `5 + 5` safely and increments `i` once.',
          'It causes a linker error.',
        ],
        answer: 0,
        explain: 'Macros perform blind token substitution; `static inline` functions evaluate arguments once and are still inlined at `-O2`.',
      },
      {
        id: 'q3',
        prompt: 'Is `volatile` sufficient for thread-safe synchronization between two CPU cores?',
        code: 'volatile uint32_t shared_counter;\n/* Thread A & B both run: shared_counter++; */',
        options: [
          'No! `volatile` prevents compiler load/store elision for MMIO/signals, but provides NO atomicity and NO CPU memory ordering—use `<stdatomic.h>` (Track 3).',
          'Yes—`volatile` inserts a full hardware mutex.',
          'Yes on ARM64, no on RISC-V.',
          'Only if the variable is in `.bss`.',
        ],
        answer: 0,
        explain: '`volatile` is for memory-mapped hardware registers, NOT inter-thread synchronization (`shared_counter++` is still a non-atomic read-modify-write).',
      },
    ],
  },
  {
    id: 'cb_08',
    num: 'MOD 08',
    title: 'Heap Memory, Lifetimes & ASan/UBSan (→ Track 3)',
    asmCallback: 'Refresh Callback: Fixed static arrays & sp frames vs dynamic heap allocations.',
    summary: 'Stack variables die the instant `ret` pops the frame; heap blocks live until `free()`, and AddressSanitizer catches 1-byte overruns & use-after-free immediately.',
    cLines: [
      { g: 1, t: 'uint32_t *buf = calloc(cap, sizeof(uint32_t));' },
      { g: 2, t: 'if (!buf) return NULL;' },
      { g: 3, t: 'buf[len++] = word;' },
      { g: 4, t: 'uint32_t sum = sum_words(buf, len);' },
      { g: 5, t: 'free(buf);' },
      { g: 6, t: 'buf = NULL;' },
    ],
    rvLines: [
      { g: 1, t: '  li   a1, 4; call calloc    # heap ptr in a0' },
      { g: 2, t: '  beq  a0, x0, oom_ret       # ALWAYS check NULL' },
      { g: 3, t: '  sw   t0, 0(a0)             # valid while live' },
      { g: 4, t: '  call sum_words' },
      { g: 5, t: '  call free                  # poisons ASan shadow' },
      { g: 6, t: '  mv   s0, x0                # clear dangling ptr' },
    ],
    armLines: [
      { g: 1, t: '  mov  w1, #4; bl calloc     // heap ptr in x0' },
      { g: 2, t: '  cbz  x0, oom_ret           // ALWAYS check NULL' },
      { g: 3, t: '  str  w2, [x0]              // valid while live' },
      { g: 4, t: '  bl   sum_words' },
      { g: 5, t: '  bl   free                  // poisons ASan shadow' },
      { g: 6, t: '  mov  x19, xzr              // clear dangling ptr' },
    ],
    vizType: 'heap',
    labDir: 'labs/c_fundamentals/08_heap_asan',
    labCmd: 'cd labs/c_fundamentals/08_heap_asan && make test',
    labDesc: 'Reproduce & fix 4 seeded memory bugs (return-stack-ptr, off-by-one write, use-after-free, leak) under -fsanitize=address,undefined.',
    questions: [
      {
        id: 'q1',
        prompt: 'Why is returning `&local` from a function a guaranteed dangling pointer bug?',
        code: 'dram_log_t *create(void) {\n    dram_log_t local = {0};\n    return &local; /* BUG! */\n}',
        options: [
          '`local` lives in the function\'s stack frame; once `ret` restores `sp`, the next function call overwrites that memory.',
          '`local` is stored in `.rodata` and cannot be read.',
          'Pointers cannot point to structs.',
          'Because `calloc` is required to zero structs.',
        ],
        answer: 0,
        explain: 'Automatic (stack) storage ends at function return. Allocate on the heap with `malloc`/`calloc` (or have the caller pass a pointer to its own struct).',
      },
      {
        id: 'q2',
        prompt: 'Why should you assign `realloc` to a temporary pointer `grown` instead of `log->entries = realloc(log->entries, ...)`?',
        code: 'uint32_t *grown = realloc(log->entries, next_bytes);\nif (!grown) return false;\nlog->entries = grown;',
        options: [
          'If `realloc` fails and returns `NULL`, overwriting `log->entries` directly loses the only pointer to the original buffer, leaking it!',
          '`realloc` always frees the old buffer even when it fails.',
          'Because `realloc` cannot return the same address.',
          'Pure style; both behave identically on OOM.',
        ],
        answer: 0,
        explain: 'On failure, `realloc` leaves the original block untouched and returns `NULL`—keeping the original pointer avoids a leak.',
      },
      {
        id: 'q3',
        prompt: 'How does AddressSanitizer (`-fsanitize=address`) catch a 1-byte heap buffer overflow immediately?',
        code: 'uint32_t *a = malloc(4 * sizeof(uint32_t));\na[4] = 0xDEADBEEF; /* 1 slot past end! */',
        options: [
          'ASan surrounds every heap/stack allocation with poisoned redzones in shadow memory and checks shadow bytes before every load/store.',
          'ASan only checks memory when `free()` is called.',
          'ASan rewrites C into JavaScript.',
          'ASan disables `malloc()` completely.',
        ],
        answer: 0,
        explain: 'Shadow-memory redzones let ASan halt on the exact instruction that touches out-of-bounds or freed memory, printing both allocation and free stack traces.',
      },
    ],
  },
];

/* ---------- Persistent State ---------- */
let state = { solved: {}, rewardedMods: {} };
try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    const p = JSON.parse(raw);
    if (p && typeof p === 'object') {
      state.solved = p.solved && typeof p.solved === 'object' ? p.solved : {};
      state.rewardedMods = p.rewardedMods && typeof p.rewardedMods === 'object' ? p.rewardedMods : {};
    }
  }
} catch {}

let activeModIdx = 0;
let activeArch = 'rv32';
let activeGroup = 2;
const wrongPicks = {};

// Per-visualizer interactive state
const vizState = {
  bitsSigned: false,
  bitsVal: 0xDE,
  bitsShift: 24,
  secPick: 0,
  cfgMode: 'switch',
  cfgCode: 2,
  ptrType: 'u32',
  ptrIdx: 1,
  stackDepth: 2,
  structPacked: false,
  volEnabled: false,
  volOpt: 'O2',
  heapStep: 0,
};

function saveState(syncCloud = false) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  if (syncCloud) queueCloudSave();
}

function showBanner(msg) {
  const el = $('cb-banner');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => { el.hidden = true; }, 4500);
}

function modSolvedCount(mod) {
  return mod.questions.filter((q) => state.solved[`${mod.id}:${q.id}`]).length;
}

function totalSolvedCount() {
  return MODULES.reduce((acc, m) => acc + modSolvedCount(m), 0);
}

function clearedModulesCount() {
  return MODULES.filter((m) => modSolvedCount(m) === m.questions.length).length;
}

/* ---------- 8 Tailored Interactive Hardware Visualizers ---------- */
function renderVisualizer(mod) {
  const wrap = h('section', 'cb-card');
  const head = h('div', 'cb-sec-head');
  head.append(h('h3', null, '🔬 Interactive Hardware Visualizer'), h('span', 'cb-meta', 'Live state — click controls to inspect'));
  wrap.appendChild(head);

  const controls = h('div', 'cb-viz-controls');
  const box = h('div', 'cb-viz-box mono');

  if (mod.vizType === 'bits') {
    const mkBtn = (label, on, fn) => {
      const b = h('button', 'cb-btn mono' + (on ? ' is-on' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => { fn(); renderStage(); });
      return b;
    };
    controls.append(
      mkBtn('uint8_t (lbu)', !vizState.bitsSigned, () => { vizState.bitsSigned = false; }),
      mkBtn('int8_t (lb)', vizState.bitsSigned, () => { vizState.bitsSigned = true; }),
      ...[0x7F, 0x80, 0xDE, 0xFF].map((v) =>
        mkBtn(`0x${v.toString(16).toUpperCase()}`, vizState.bitsVal === v, () => { vizState.bitsVal = v; })),
      ...[0, 8, 16, 24].map((s) =>
        mkBtn(`<< ${s}`, vizState.bitsShift === s, () => { vizState.bitsShift = s; })),
    );
    const raw8 = vizState.bitsVal & 0xFF;
    const ext32 = vizState.bitsSigned ? ((raw8 & 0x80) ? (raw8 | 0xFFFFFF00) : raw8) : raw8;
    const shifted = (ext32 << vizState.bitsShift) >>> 0;
    const ubTrap = (!vizState.bitsSigned && vizState.bitsShift === 24 && (raw8 & 0x80) !== 0)
      || (vizState.bitsSigned && (raw8 & 0x80) !== 0 && vizState.bitsShift > 0);
    const hexOut = '0x' + shifted.toString(16).toUpperCase().padStart(8, '0');
    box.appendChild(h('div', null, `Load (${vizState.bitsSigned ? 'lb' : 'lbu'}): 0x${(ext32 >>> 0).toString(16).toUpperCase().padStart(8, '0')}  →  << ${vizState.bitsShift}  =  ${hexOut}`));
    const strip = h('div', 'cb-bit-strip');
    for (let bit = 31; bit >= 0; bit--) {
      const on = ((shifted >>> bit) & 1) === 1;
      const cell = h('div', 'cb-bit-cell' + (on ? ' is-one' : '') + (bit === 31 ? ' is-sign' : ''), `${bit}:${on ? '1' : '0'}`);
      strip.appendChild(cell);
    }
    box.appendChild(strip);
    box.appendChild(h('div', 'cb-note ' + (ubTrap ? 'is-warn' : 'is-ok'),
      ubTrap
        ? '⚠ UB TRAP: In C, `uint8_t`/`int8_t` promotes to signed `int` before `<<`. Shifting into/past bit 31 overflows signed `int`! Cast to `(uint32_t)` first.'
        : '✓ Safe promotion: no signed-int bit-31 overflow at this value & shift.'));
  } else if (mod.vizType === 'sections') {
    const decls = [
      { code: 'void scrub(uint32_t *p)', sec: '.text', loc: 'Flash / RX Code Page', note: 'Executable machine instructions (read-only + execute).' },
      { code: 'static const uint32_t k_lim[4]', sec: '.rodata', loc: 'Flash / RO Data Page', note: 'Read-only constant table; writing triggers a fault.' },
      { code: 'uint32_t g_magic = 0xB00710ADu', sec: '.data', loc: 'Flash LMA → RAM VMA', note: 'Non-zero initialized global; crt0 copies Flash → RAM before main().' },
      { code: 'static uint32_t s_peak;', sec: '.bss', loc: 'RAM VMA (0 bytes in ELF)', note: 'Zero-initialized static; crt0 zeroes RAM at boot.' },
      { code: 'uint32_t tmp = a + b;', sec: 'Stack (sp)', loc: 'RAM Top (grows down)', note: 'Automatic local; lives in register or sp frame, uninitialized garbage if unread!' },
    ];
    decls.forEach((d, i) => {
      const b = h('button', 'cb-btn mono' + (vizState.secPick === i ? ' is-on' : ''), d.code);
      b.type = 'button';
      b.addEventListener('click', () => { vizState.secPick = i; renderStage(); });
      controls.appendChild(b);
    });
    const grid = h('div', 'cb-byte-grid');
    ['.text', '.rodata', '.data', '.bss', 'Stack (sp)'].forEach((sec) => {
      const active = decls[vizState.secPick].sec === sec;
      const c = h('div', 'cb-byte-cell' + (active ? ' is-hi' : ''));
      c.append(h('strong', null, sec), h('span', null, active ? '◀ ACTIVE' : 'idle'));
      grid.appendChild(c);
    });
    const cur = decls[vizState.secPick];
    box.append(grid, h('div', 'cb-note is-ok', `${cur.sec} (${cur.loc}): ${cur.note}`));
  } else if (mod.vizType === 'cfg') {
    ['switch', 'ifelse'].forEach((m) => {
      const b = h('button', 'cb-btn mono' + (vizState.cfgMode === m ? ' is-on' : ''), m === 'switch' ? 'Dense switch (Jump Table)' : 'Chained if / else if');
      b.type = 'button';
      b.addEventListener('click', () => { vizState.cfgMode = m; renderStage(); });
      controls.appendChild(b);
    });
    for (let c = 0; c <= 6; c++) {
      const b = h('button', 'cb-btn mono' + (vizState.cfgCode === c ? ' is-on' : ''), `code=${c}`);
      b.type = 'button';
      b.addEventListener('click', () => { vizState.cfgCode = c; renderStage(); });
      controls.appendChild(b);
    }
    const isSw = vizState.cfgMode === 'switch';
    const hops = isSw ? (vizState.cfgCode <= 5 ? 1 : 1) : Math.min(vizState.cfgCode + 1, 6);
    const ops = isSw
      ? (vizState.cfgCode <= 5 ? `bgeu a0, 6, default  →  lw t0, jtbl[a0*4]  →  jr t0  (handler_${vizState.cfgCode})` : 'bgeu a0, 6, default  →  return word')
      : `Linear compare chain: ${Array.from({ length: hops }, (_, i) => `code==${i}?`).join(' → ')} → ${vizState.cfgCode <= 5 ? `handler_${vizState.cfgCode}` : 'default'}`;
    box.append(
      h('div', null, `Dispatch hops for code=${vizState.cfgCode}: ${hops} (${isSw ? 'O(1) constant time' : 'O(N) branch chain'})`),
      h('div', 'cb-note is-ok', ops),
    );
  } else if (mod.vizType === 'ptr') {
    const types = [
      { id: 'u8', label: 'uint8_t * (+1B)', stride: 1 },
      { id: 'u16', label: 'uint16_t * (+2B)', stride: 2 },
      { id: 'u32', label: 'uint32_t * (+4B)', stride: 4 },
      { id: 'desc', label: 'cell_desc_t * (+8B)', stride: 8 },
    ];
    const curT = types.find((t) => t.id === vizState.ptrType) || types[2];
    types.forEach((t) => {
      const b = h('button', 'cb-btn mono' + (vizState.ptrType === t.id ? ' is-on' : ''), t.label);
      b.type = 'button';
      b.addEventListener('click', () => { vizState.ptrType = t.id; vizState.ptrIdx = 0; renderStage(); });
      controls.appendChild(b);
    });
    const prevB = h('button', 'cb-btn mono', 'p--');
    prevB.type = 'button';
    prevB.addEventListener('click', () => { vizState.ptrIdx = Math.max(0, vizState.ptrIdx - 1); renderStage(); });
    const nextB = h('button', 'cb-btn mono', 'p++');
    nextB.type = 'button';
    nextB.addEventListener('click', () => {
      const maxIdx = Math.floor(32 / curT.stride) - 1;
      vizState.ptrIdx = Math.min(maxIdx, vizState.ptrIdx + 1);
      renderStage();
    });
    controls.append(prevB, nextB);

    const byteOff = vizState.ptrIdx * curT.stride;
    const addr = (0x80000000 + byteOff) >>> 0;
    box.appendChild(h('div', null, `p = base + ${vizState.ptrIdx}  →  0x${addr.toString(16).toUpperCase()}  (byte offset +${byteOff}, stride ${curT.stride}B)`));
    const grid = h('div', 'cb-byte-grid');
    for (let i = 0; i < 32; i++) {
      const inObj = i >= byteOff && i < byteOff + curT.stride;
      const c = h('div', 'cb-byte-cell' + (inObj ? ' is-hi' : ''));
      c.append(h('span', null, `+${i.toString(16).toUpperCase().padStart(2, '0')}`), h('strong', null, inObj ? '*p' : '..'));
      grid.appendChild(c);
    }
    box.appendChild(grid);
  } else if (mod.vizType === 'stack') {
    const pushB = h('button', 'cb-btn mono', 'Push Recursive Call (sp -= 12)');
    pushB.type = 'button';
    pushB.addEventListener('click', () => { vizState.stackDepth = Math.min(4, vizState.stackDepth + 1); renderStage(); });
    const popB = h('button', 'cb-btn mono', 'Pop Return (sp += 12)');
    popB.type = 'button';
    popB.addEventListener('click', () => { vizState.stackDepth = Math.max(0, vizState.stackDepth - 1); renderStage(); });
    controls.append(pushB, popB);

    const curSp = 0x10000180 - vizState.stackDepth * 12;
    box.appendChild(h('div', null, `Active Call Depth: ${vizState.stackDepth}  ·  sp = 0x${curSp.toString(16).toUpperCase()}  (base 0x10000180)`));
    const grid = h('div', 'cb-byte-grid');
    for (let d = 1; d <= 4; d++) {
      const live = d <= vizState.stackDepth;
      const frameBase = 0x10000180 - d * 12;
      const c = h('div', 'cb-byte-cell' + (live ? ' is-hi' : ''));
      c.append(
        h('strong', null, `Frame #${d}`),
        h('span', null, `0x${frameBase.toString(16).toUpperCase()}`),
        h('span', null, live ? 'ra, s0, s1 LIVE' : 'unallocated'),
      );
      grid.appendChild(c);
    }
    box.appendChild(grid);
  } else if (mod.vizType === 'struct') {
    const badB = h('button', 'cb-btn mono' + (!vizState.structPacked ? ' is-on' : ''), 'Naive Order {u8, u32, u16, u8} = 12B');
    badB.type = 'button';
    badB.addEventListener('click', () => { vizState.structPacked = false; renderStage(); });
    const goodB = h('button', 'cb-btn mono' + (vizState.structPacked ? ' is-on' : ''), 'Sorted Order {u32, u16, u8, u8} = 8B');
    goodB.type = 'button';
    goodB.addEventListener('click', () => { vizState.structPacked = true; renderStage(); });
    controls.append(badB, goodB);

    const layout = vizState.structPacked
      ? ['word[0]', 'word[1]', 'word[2]', 'word[3]', 'ttl[0]', 'ttl[1]', 'fault', 'flags']
      : ['fault', 'PAD', 'PAD', 'PAD', 'word[0]', 'word[1]', 'word[2]', 'word[3]', 'ttl[0]', 'ttl[1]', 'flags', 'PAD'];
    const padCount = layout.filter((x) => x === 'PAD').length;
    box.appendChild(h('div', null, `sizeof(struct) = ${layout.length} bytes · Alignment padding wasted: ${padCount} bytes`));
    const grid = h('div', 'cb-byte-grid');
    layout.forEach((lbl, idx) => {
      const isPad = lbl === 'PAD';
      const c = h('div', 'cb-byte-cell' + (isPad ? ' is-pad' : ' is-hi'));
      c.append(h('span', null, `+${idx}`), h('strong', null, lbl));
      grid.appendChild(c);
    });
    box.appendChild(grid);
  } else if (mod.vizType === 'volatile') {
    const vOff = h('button', 'cb-btn mono' + (!vizState.volEnabled ? ' is-on' : ''), 'const uint32_t *reg (NO volatile)');
    vOff.type = 'button';
    vOff.addEventListener('click', () => { vizState.volEnabled = false; renderStage(); });
    const vOn = h('button', 'cb-btn mono' + (vizState.volEnabled ? ' is-on' : ''), 'const volatile uint32_t *reg');
    vOn.type = 'button';
    vOn.addEventListener('click', () => { vizState.volEnabled = true; renderStage(); });
    const o0 = h('button', 'cb-btn mono' + (vizState.volOpt === 'O0' ? ' is-on' : ''), '-O0');
    o0.type = 'button';
    o0.addEventListener('click', () => { vizState.volOpt = 'O0'; renderStage(); });
    const o2 = h('button', 'cb-btn mono' + (vizState.volOpt === 'O2' ? ' is-on' : ''), '-O2');
    o2.type = 'button';
    o2.addEventListener('click', () => { vizState.volOpt = 'O2'; renderStage(); });
    controls.append(vOff, vOn, o0, o2);

    const broken = !vizState.volEnabled && vizState.volOpt === 'O2';
    const asmText = broken
      ? 'lw   t0, 0(a0)        # HOISTED OUTSIDE LOOP!\nandi t0, t0, 1\nhang: beq t0, x0, hang  # INFINITE HANG — NEVER RE-READS MMIO!'
      : 'poll:\nlw   t0, 0(a0)        # Fresh hardware MMIO read every iteration\nandi t0, t0, 1\nbeq  t0, x0, poll\nret';
    box.append(
      h('pre', 'cb-q-code mono', asmText),
      h('div', 'cb-note ' + (broken ? 'is-warn' : 'is-ok'),
        broken
          ? '⚠ HANG BUG AT -O2: Without `volatile`, the compiler assumes RAM cannot change on its own and hoists `lw` out of the polling loop!'
          : '✓ Live MMIO polling: `lw` stays inside the loop so hardware setting bit 0 breaks out immediately.'),
    );
  } else if (mod.vizType === 'heap') {
    const steps = [
      { lbl: '1. calloc(4, 4)', state: 'LIVE', msg: 'Heap block allocated at 0x602000000010 (16B live) surrounded by ASan redzones.' },
      { lbl: '2. buf[0] = 0xAA', state: 'LIVE', msg: 'Valid write within [0..3]. ASan shadow bytes = 0x00 (addressable).' },
      { lbl: '3. free(buf)', state: 'FREED', msg: 'Block returned to allocator; ASan poisons shadow bytes to 0xFD (freed heap).' },
      { lbl: '4. read buf[0]!', state: 'UAF', msg: '💥 ERROR: AddressSanitizer: heap-use-after-free on 0x602000000010! Always set buf = NULL after free().' },
    ];
    steps.forEach((s, idx) => {
      const b = h('button', 'cb-btn mono' + (vizState.heapStep === idx ? ' is-on' : ''), s.lbl);
      b.type = 'button';
      b.addEventListener('click', () => { vizState.heapStep = idx; renderStage(); });
      controls.appendChild(b);
    });
    const cur = steps[vizState.heapStep];
    const grid = h('div', 'cb-byte-grid');
    const slots = [
      { name: 'REDZONE', cls: 'is-pad', val: '0xFA' },
      { name: 'buf[0]', cls: cur.state === 'UAF' ? 'is-err' : (cur.state === 'FREED' ? 'is-pad' : 'is-ok'), val: cur.state === 'LIVE' ? (vizState.heapStep >= 1 ? '0xAA' : '0x00') : '0xFD' },
      { name: 'buf[1..3]', cls: cur.state === 'LIVE' ? 'is-ok' : 'is-pad', val: cur.state === 'LIVE' ? '0x00' : '0xFD' },
      { name: 'REDZONE', cls: 'is-pad', val: '0xFA' },
    ];
    slots.forEach((sl) => {
      const c = h('div', 'cb-byte-cell ' + sl.cls);
      c.append(h('strong', null, sl.name), h('span', null, sl.val));
      grid.appendChild(c);
    });
    box.append(grid, h('div', 'cb-note ' + (cur.state === 'UAF' ? 'is-warn' : 'is-ok'), cur.msg));
  }

  wrap.append(controls, box);
  return wrap;
}

/* ---------- Main Stage Renderer ---------- */
function renderHeaderAndNav() {
  const pill = $('cb-progress-pill');
  if (pill) pill.textContent = `${clearedModulesCount()} / ${MODULES.length} Modules · ${totalSolvedCount()} / 24`;

  const grid = $('cb-mod-grid');
  if (!grid) return;
  grid.replaceChildren();
  MODULES.forEach((mod, idx) => {
    const sc = modSolvedCount(mod);
    const done = sc === mod.questions.length;
    const btn = h('button', 'cb-mod-btn' + (idx === activeModIdx ? ' is-on' : '') + (done ? ' is-done' : ''));
    btn.type = 'button';
    const top = h('div', 'cb-mod-num mono');
    top.append(h('span', null, mod.num), h('span', null, done ? '✓ 3/3' : `${sc}/3`));
    btn.append(top, h('div', 'cb-mod-title', mod.title));
    btn.addEventListener('click', () => {
      activeModIdx = idx;
      activeGroup = 2;
      renderAll();
    });
    grid.appendChild(btn);
  });
}

function renderStage() {
  const stage = $('cb-stage');
  if (!stage) return;
  stage.replaceChildren();

  const mod = MODULES[activeModIdx];

  // 1. Module Overview Card
  const overview = h('section', 'cb-card');
  const oHead = h('div', 'cb-sec-head');
  oHead.append(h('h2', null, `${mod.num} · ${mod.title}`), h('span', 'cb-pill mono', `${modSolvedCount(mod)} / ${mod.questions.length} Dissections`));
  overview.append(
    oHead,
    h('div', 'cb-callback', mod.asmCallback),
    h('p', 'cb-sub', mod.summary),
  );
  stage.appendChild(overview);

  // 2. Side-by-Side C11 <-> RV32I / ARM64 Lowering Card
  const lower = h('section', 'cb-card');
  const lHead = h('div', 'cb-sec-head');
  lHead.appendChild(h('h3', null, '🔀 Side-by-Side Lowering (Click any line to highlight its mapping)'));
  const archRow = h('div', 'cb-viz-controls');
  const rvBtn = h('button', 'cb-btn mono' + (activeArch === 'rv32' ? ' is-on' : ''), 'RV32I');
  rvBtn.type = 'button';
  rvBtn.addEventListener('click', () => { activeArch = 'rv32'; renderStage(); });
  const armBtn = h('button', 'cb-btn mono' + (activeArch === 'arm64' ? ' is-on' : ''), 'ARM64');
  armBtn.type = 'button';
  armBtn.addEventListener('click', () => { activeArch = 'arm64'; renderStage(); });
  archRow.append(rvBtn, armBtn);
  lHead.appendChild(archRow);
  lower.appendChild(lHead);

  const lGrid = h('div', 'cb-lower-grid');
  const mkPane = (title, lines) => {
    const pane = h('div', 'cb-code-pane');
    pane.appendChild(h('div', 'cb-code-head mono', title));
    const list = h('div', 'cb-code-lines');
    lines.forEach((ln, idx) => {
      const row = h('button', 'cb-code-line mono' + (ln.g === activeGroup ? ' is-hi' : ''));
      row.type = 'button';
      row.append(h('span', 'cb-ln', String(idx + 1)), h('span', null, ln.t));
      row.addEventListener('click', () => { activeGroup = ln.g; renderStage(); });
      list.appendChild(row);
    });
    pane.appendChild(list);
    return pane;
  };
  lGrid.append(
    mkPane('C11 Source (-O2)', mod.cLines),
    mkPane(activeArch === 'rv32' ? 'RV32I Disassembly' : 'ARM64 Disassembly', activeArch === 'rv32' ? mod.rvLines : mod.armLines),
  );
  lower.appendChild(lGrid);
  stage.appendChild(lower);

  // 3. Interactive Hardware Visualizer
  stage.appendChild(renderVisualizer(mod));

  // 4. 3 Interactive Dissection Challenges
  const chalCard = h('section', 'cb-card');
  const cHead = h('div', 'cb-sec-head');
  cHead.append(h('h3', null, '🎯 Dissection Challenges (3 per Module)'), h('span', 'cb-meta', 'Predict ASM · Spot UB · Verify Memory Layout'));
  chalCard.appendChild(cHead);

  const qList = h('div', 'cb-q-list');
  mod.questions.forEach((q, qi) => {
    const qKey = `${mod.id}:${q.id}`;
    const isSolved = Boolean(state.solved[qKey]);
    const card = h('article', 'cb-q-card' + (isSolved ? ' is-solved' : ''));
    card.appendChild(h('div', 'cb-q-prompt', `${qi + 1}. ${q.prompt}${isSolved ? ' ✓' : ''}`));
    if (q.code) card.appendChild(h('pre', 'cb-q-code mono', q.code));

    const opts = h('div', 'cb-q-opts');
    q.options.forEach((optText, oi) => {
      const pickedWrong = wrongPicks[qKey] === oi;
      const cls = 'cb-opt' + (isSolved && oi === q.answer ? ' is-right' : '') + (!isSolved && pickedWrong ? ' is-wrong' : '');
      const btn = h('button', cls, optText);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (oi === q.answer) {
          const wasNew = !state.solved[qKey];
          state.solved[qKey] = Date.now();
          delete wrongPicks[qKey];
          if (wasNew && modSolvedCount(mod) === mod.questions.length && !state.rewardedMods[mod.id]) {
            state.rewardedMods[mod.id] = Date.now();
            earnSharedBytes(100, `Track 2.5 ${mod.num} Cleared`, { gameId: 'c_bridge' });
            recordLevelUnlock('c_bridge', activeModIdx + 1, `${mod.num}: ${mod.title}`, 'Track 2.5 Module Clear');
            reportAsmPuzzleSolved('c_bridge', mod.id, { bytes: 100 }).catch(() => {});
            showBanner(`✅ ${mod.num} Cleared! +100 B added to your shared Bytes bank.`);
          }
          saveState(true);
          renderAll();
        } else {
          wrongPicks[qKey] = oi;
          renderStage();
        }
      });
      opts.appendChild(btn);
    });
    card.appendChild(opts);
    if (isSolved) card.appendChild(h('div', 'cb-explain', `✓ ${q.explain}`));
    qList.appendChild(card);
  });
  chalCard.appendChild(qList);
  stage.appendChild(chalCard);

  // 5. Companion Native C11 Lab Card
  const labCard = h('section', 'cb-card');
  const labHead = h('div', 'cb-sec-head');
  labHead.append(h('h3', null, '💻 Companion Native Linux C11 Lab'), h('span', 'cb-pill mono', mod.labDir));
  labCard.append(
    labHead,
    h('p', 'cb-sub', mod.labDesc),
    h('div', 'cb-lab-cmd mono', `$ ${mod.labCmd}`),
  );
  stage.appendChild(labCard);
}

function renderAll() {
  renderHeaderAndNav();
  renderStage();
}

renderAll();
try { mountBayesStatusPill('c_bridge'); } catch {}
fetchCloudProgress().then(() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && p.solved) state.solved = { ...state.solved, ...p.solved };
      if (p && p.rewardedMods) state.rewardedMods = { ...state.rewardedMods, ...p.rewardedMods };
      renderAll();
    }
  } catch {}
}).catch(() => {});
