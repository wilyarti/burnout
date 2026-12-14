# BURNOUT: design notes

## Concept
An EMP fried a computer. You are a small repair bot. Each chapter, you **become one burnt-out part** and do its job
by hand until you understand it well enough to rebuild it. Repaired parts then run themselves and you watch them do
what you used to do. You start knowing nothing; by the end you write real programs for an ESP32-P4-style memory map.

Learning comes from design puzzles, not reflexes. Everything is built by tapping (no typing): tap **+**, pick an
instruction from the palette, tap register chips for operands and use a keypad for immediates. Code is always shown
as real assembly, with the real encoding beside it.

Look: dark neon with bloom, using the Radio Map RING palette (`ring_ramp`: rainbow, cyber, acid, plasma, sunset on
`#05060B`). A correct step pulses with a glow. A fault flickers like a dying tube. Parts that aren't repaired yet are dim `#828CA5`.

## Architecture rules (follow these strictly)
- **C99 core, plain clang to wasm32**: `--target=wasm32 -nostdlib -Wl,--no-entry`, no Emscripten, no imports, fixed
  128 KiB memory, no growth, no malloc.
- **One static `g_machine` struct** (`core/machine.c`) holds every setting and all logical runtime state: the puzzle, program,
  CPU, debugger, stars and telemetry. Scratch string buffers (`g_text`, `g_json`) sit outside it.
- Flat structs, no heap churn, and branch-free mask arithmetic where it's natural (the x0 write mask).
- The CPU emulator, encoding, grading, puzzle data and telemetry all live in C. JS never decides correctness.
- **A thin ES6 shell** (`web/*.js`): touch UI, the WebGL bloom and calls to exports. No framework, no npm runtime deps. DOM
  comes from `<template>` + `textContent` only (never `innerHTML`). It's strict-CSP compatible: no inline script or style.
- Mobile first: about 390 px portrait, touch targets of 44 px or more, and static files.
- `make` builds `web/core.wasm` (committed). `make test` runs the native tests (host cc + ASan/UBSan) and a Node WASM smoke test.
- Keep it simple. It's a game: add new things as another enum case, another table row or another file.
- License BSD 2-Clause, © Zero Ultra Pty Ltd. Put a header in every source file.

## Files
| path | what |
|---|---|
| `core/isa.h` | ISA-neutral interface: `Line`, `Cpu`, `IsaOp`, operand kinds, op classes |
| `core/isa.c` | switch dispatch on the `isa` enum (no function pointers) |
| `core/isa_rv32.c` | RV32I: register names, palette, encode, decode/execute, disassembly |
| `core/machine.[ch]` | `g_machine`, puzzle table, editor, debugger, grading, telemetry and all WASM exports |
| `core/util.[ch]` | bounded string builder, plus memset/memcpy for wasm |
| `web/` | `index.html`, `style.css`, `app.js` (UI), `core.js` (loader), `bloom.js`, `palette.js`, `core.wasm` |
| `tests/` | `test_core.c` (native) and `smoke.mjs` (WASM) |

## ISA plug-in interface
The puzzles and UI only see `isa.h`. An ISA provides:
- register count and names (`isa_reg_count`, `isa_reg_name`)
- a **palette** of `IsaOp`s: mnemonic, operand template, a plain-words note, operand kinds (`OPK_REG`/`OPK_IMM`), an
  ISA-neutral **class** (`OPC_LOADIMM`, `OPC_ADD`, …) and an immediate range
- `encode(Line) -> word`, `execute(Cpu*, word)` and `disasm(word)`

Puzzles allow or deny palette entries **by class**, and starter code is written by class too, so the same puzzle can run on
any ISA that has those classes. To add an ISA: write `isa_<name>.c`, add an enum value and a case in each switch in `isa.c`,
then add encoding tests. Growth points when needed: variable-length encodings (Thumb-2: `encode` returns a byte count),
flags in `Cpu`, and more op classes.

Planned ISAs, in order: **Thumb-2** (Cortex-M, variable length, NZCV flags), then **Xtensa** (classic ESP32, windowed
registers), **AArch64** and **PowerPC**. Later, a toggle shows the same puzzle in two ISAs side by side.

## Puzzles
A puzzle is one row in `k_puzzles[]`: text, **skills**, allowed classes, visible registers, input/output registers, up to 4
input sets, par instruction and cycle counts, an optional bonus (only these registers may be written) and optional starter code.
Expected outputs come from `puzzle_expect()` (a switch). Grading runs every input set, so hard-coding an answer fails.
Stars: works / at most par instructions / at most par cycles, plus a bonus. Stars, programs, mastery and history are kept in
`localStorage` (`burnout.v1`). **Every new puzzle must tag its skills**, adding `SK_*` values when needed.

## Learning telemetry
- **Event log**: a ring of `LOG_CAP` (256) flat `Event {u32 t_ms; u8 type; u8 puzzle; u16 skill; i32 a; i32 b}` in
  `g_machine`. JS passes the time in with `set_now(ms)`. Types: puzzle_open, edit_add, edit_change, edit_delete, step,
  run, reset, check_pass (a = stars), check_fail (a = failing input set), hint_used, star_earned (a = new stars),
  intro_skipped. C logs the edits, steps, checks and stars. JS logs run, reset, hint and intro_skipped (collapsing the
  briefing) through `log_event`. `log_mute` turns logging off while a saved program is restored.
- **Skills**: `SK_*` enum (reg_write, immediate, add, operand_order, x0_zero, add_as_multiply, temp_register); each puzzle
  has a skill bitmask.
- **Mastery**: per-skill Bayesian Knowledge Tracing, updated on every check pass/fail for the puzzle's skills. The constants
  are fixed: P(L0) = 0.20, P(T) = 0.15, P(slip) = 0.10, P(guess) = 0.20. It doesn't adapt yet; a later difficulty system will read it.
- **Export**: `export_json()` serialises stars, mastery and the ring into a static buffer. Settings (⚙) → *Export session*
  copies it to the clipboard and downloads it, with the persisted history (capped at 2000 events) added.
- **Local tutor (optional, off by default)**: Settings holds an OpenAI-compatible endpoint (default
  `http://localhost:8080/v1/chat/completions`, a llama.cpp server). Nothing is sent until you tap *Ask tutor*. It then sends
  the puzzle, the program, the last 20 events and the mastery, and shows the reply as plain text. CSP `connect-src` only allows
  `localhost`/`127.0.0.1`. An unreachable endpoint shows a message instead of an error.

## Skill tree (chapters)
Each chapter repairs one part on the board strip: about 5 puzzles, 3 stars plus optional bonuses, and skills tagged.
1. **Registers** (done): `li`, `addi`, `add`, `sub`, `mv`; x0 is hard-wired to zero; pseudo-ops and their real expansions; temp registers.
2. **Program counter and branches**: PC as an address, `beq/bne/blt/bge`, `j/jal`, branch targets by tap, loops, counting
   down, the cost of taken branches. Puzzles: max of two, sum 1..n, multiply by repeated add, countdown.
3. **Decoder and encoding**: become the decoder. Fill opcode/funct3/funct7 tables by tapping bits; I/R/S/B/U/J formats; sign
   extension; hand-encode words; spot illegal ones; `lui` + `addi` for big constants.
4. **ALU, binary and flags**: two's complement, overflow, `and/or/xor`, shifts, `slt/sltu`; build an adder from gates by tap
   wiring; masks and bit tricks; why RISC-V has no flags register (Thumb-2 NZCV comparison later).
5. **RAM, stack and calls**: `lw/sw/lb/sb`, addresses, alignment, arrays, the stack pointer, `call/ret`, saving `ra`, the
   calling convention, recursion depth; RAM latency in cycles.
6. **SIMD vector unit**: lanes and element width, saturating add for audio mixing, masks instead of branches, horizontal sum,
   SoA vs AoS, tail handling, alignment; boss: an FIR filter. Maps to Espressif PIE (ESP32-P4/S3 SIMD), Arm NEON/Helium,
   RVV `vsetvli` and WASM SIMD128.
7. **Cache**: lines, tags, direct-mapped vs set-associative, LRU/FIFO, write-back and dirty bits, stride prefetch. You are the cache
   controller, scored in cycles over real access traces (matrix transpose, linked list, ring buffer).
8. **Interrupts and peripherals**: memory-mapped I/O, GPIO, timers, UART, polling vs interrupts, saving state, `mret`,
   latency, races and volatile.
9. **Final repair**: an ESP32-P4-like memory map; real programs: blink an LED, debounce a button, UART echo, a timer-driven
   tone, a tiny audio mixer on the chapter 6 vector unit.

## Chapter 0: boot camp (show, copy, do)
Seven lessons (li, mv, addi, add, doubling, li + add, x0), three rounds each. The rounds are ordinary puzzle table rows
appended after chapter 1, so saved indices stay valid. The UI shows the real names (register, rd/rs1/rs2/imm, li, mv, addi, add) next to each picture.
- **Round 0, watch**: the ghost hand taps the reference solution through the real UI (add, pick the instruction, pick registers, keypad).
- **Round 1, copy**: only the next tap is live and glows (RING-palette pulse); everything else is dimmed and ignores taps.
- **Round 2, do**: no highlight. Hint turns the next-tap glow on (second hint onward also points the finger).
- Registers are slots holding a number token. Each tap re-runs the program from reset: earlier lines instantly, the edited line animated
  (sources fly into rd; two sources merge; a write to x0 fizzles). Goals are ghost targets on the OUT registers; they snap and glow on a match.
- On a match C grades every input set (check()). A hard-coded constant fails the other set, the failing set is shown with the mismatch (shake, target vs actual).
- Expectations for boot camp rounds are computed by running the reference solution (core/machine.c, expect_from_sol), so the table cannot disagree with the answer.
  The tap guide (guide_next) walks the program toward that same solution. Chapter 1 puzzles 1 and 2 have one too ("Show me the taps").
- Watch rounds do not feed the BKT mastery update.

## Run area state
Everything the code-running area shows (program, CPU, debugger, result line, hint level) lives in one `Run` struct inside g_machine and is
wiped and rebuilt in a single place, run_reset(), on every puzzle change. Nothing carries over between puzzles; only stars (per puzzle) and telemetry persist.
The result line shows the current run only ("All 4 tests pass. 1 instruction, 1 cycle.").

## Bonus round: Bits (core/mini_bits.c, web/bits.js)
Mini game logic based on Hexa by Wilyarti Howard (logic only; all visuals and sounds are generated in code).
- 5 numbers (balloons in Soft, chips elsewhere) in 5 lanes. The player toggles 8 bit switches (128..1) to build register x5; a visible number that equals x5 is locked, a missile flies 220 ms, it pops, the switches reset, score +1, respawn after 1 s.
- Switches above the biggest live number are disabled: bits needed = floor(log2(max)) + 1 (Hexa used 8 - ceil(log2(max)), which disabled the needed bit for powers of two).
- Spawn range 8 + 5 * score (cap 256), values unique among live numbers, heights >= 100 units apart.
- Speed table walked from the highest score down (Hexa tested >= 10 first and never got past level 1): 0:28, 10:35, 50:47, 100:70, 250:140, 500:168 units/s (field = 1000 units). Speed is state-free: derived from score, no mutable global.
- Modes: Calm (default, nothing falls, no game over, sums line after every pop) and Timed (unlocks after 5 calm pops; pauses on the column sums for the first 3 pops). High score per mode.
- Next: hex mode (two nibbles), two's complement mode.
- Look: Soft / Focus / Neon variants of the same canvas drawing; WebAudio synthesis, muted by default.
