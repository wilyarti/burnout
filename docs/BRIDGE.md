# BURNOUT · Act II: Socket 0 — The Scorched Co-Processor ("The Bridge")

## Story Integration
In Act I (Chapters 0–9 and Refresh), the EMP fried the primary RV32I computer and your repair nanobot rebuilt the modern core from registers up to the CPU.

**Act II opens when the main CPU finishes POST — and immediately halts on a legacy bus fault.**

Beneath a scorched RF shield on the same motherboard sits **Socket 0: The Legacy x86/x87 Co-Processor & Microcode Bridge**, a thirty-year-old CISC + FPU silicon module that still runs the facility's life-support, orbital guidance, and factory-floor firmware. The EMP melted its **CISC-to-µop Decoder** and shattered half its execution silicon — the hardware multiplier, divider, forwarding bypasses, branch predictor, thermal regulator, and the entire **x87 Floating-Point Unit**.

Worse, the read-only legacy firmware ROM cannot be recompiled. Every clock cycle, it still streams old CISC and x87 instructions (`MOVSB`, `ADD [mem], reg`, `REP STOSB`, `XCHG`, `PUSHA`, `FABS`, `FSCALE`, `FXTRACT`, `FISTP`) onto the bus and expects exact register/memory results before the hardware watchdog resets the board.

Your nanobot crawls inside **Socket 0** to act as a **living microcode patch**: intercepting each broken CISC or x87 instruction on the fly and lowering it into clean, working RV32I sequences that route around every dead unit.

---

## Playable Now (`web/bridge.html` + `core/bridge.c` → `web/bridge.wasm`)

### Wing 1 · The Melted Decoder (CISC → RISC Conversion)
1. **`MOVSB`** — Copy byte `[a0] → [a1]` and increment both pointers.
2. **`ADD [a0], a1`** — Memory-operand arithmetic (`lw` → `add` → `sw`).
3. **`LEA [a0 + a1*4 + 8]`** — Complex scaled addressing via `slli` + `add` + `addi`.
4. **`REP STOSB` / `LOOP`** — Explicit counted fill loop with decrement and `bne`.
5. **`XCHG [a0], a1`** — Register-memory swap through a temporary register.

### Wing 2 · Shattered Execution Units (Hardware Failure Modes)
6. **Dead Multiplier (`IMUL a0, 10`)** — Strength reduction via `slli` + `add` (`FAULT_NO_MUL`).
7. **Broken Forwarding Paths** — Interleave independent instructions or insert `nop` so zero RAW hazards occur (`FAULT_NO_FORWARD`).
8. **Thermal Regulator Limit** — Stay under a strict heat budget where ALU/shift ops cost 1 heat and memory/branch ops cost 3 heat (`FAULT_THERMAL`).

### Wing 3 · Watchdog, Pipeline & Stack (Timing, Interrupts & Control)
9. **Load-Use Delay Hoist** — Hoist `lw` ahead of independent ALU work to avoid a +2 cycle load-use stall and beat a 4-cycle watchdog (`FAULT_LOAD_USE | FAULT_WATCHDOG`).
10. **`PUSHA` / `POPA` Context Save** — Save and restore callee-saved `s0` on the stack (`sp`) cleanly.

### Wing 4 · Dead x87 FPU (Software Floating-Point in Pure Integer RV32I)
11. **`FABS` (Soft-FP)** — Clear IEEE-754 sign bit 31 in integer register `a0`.
12. **`FSCALE ×2.0` (Soft-FP)** — Double a normal float by incrementing its 8-bit exponent field (`lui 0x800` + `add`).
13. **`FXTRACT` (IEEE-754 Unpack)** — Unpack 8-bit biased exponent (`a1`) and 23-bit mantissa (`a2`) from `a0`.
14. **`FISTP` (Soft-Float Truncate)** — Convert a positive IEEE-754 float in `[1.0, 255.0]` to a truncated integer in pure RV32I (extract exponent, restore implicit `1 << 23`, right-shift by `23 - (exp - 127)`).

---

## Roadmap: Next Wings (Full CISC/FPU Catalog)

### Wing 5 · Deep CISC & Microcode Store
- `LODSB` / `STOSB`, `CMPSB` / `SCASB` with `REPE` / `REPNE` early exit
- `ENTER` / `LEAVE` stack frames, `XLAT` table lookup, `BEXTR` bit-field extract/insert
- BCD adjust (`AAA`, `DAA`) via explicit flag checks and arithmetic
- Microcode ROM single-entry patching & microcode assist trapping

### Wing 6 · Hard Silicon: Cache, Superscalar & Nested IRQs
- Dead divider (reciprocal multiply or bit-serial restoring division)
- Partial cache failure (damaged ways/lines, write-buffer drain, unaligned split access)
- Damaged branch predictor (branchless/predicated sequences)
- Single-bit ECC / dual-execution checks
- Critical sections with IRQ masking, nested higher-priority interrupts, timer compare-match
- Dual-issue superscalar pairing & register-pressure spilling

### Wing 7 · Full Software IEEE-754 & Transcendentals
- Full soft-float `FADD` / `FSUB` (exponent alignment, mantissa add, normalize, round)
- Soft-float `FMUL` and Newton-Raphson `FDIV` / `FSQRT`
- Specials (`±0`, `±Inf`, `NaN` propagation), denormals vs flush-to-zero, rounding modes (nearest-even, toward zero, `±Inf`)
- `FSIN` / `FCOS` / `FPATAN` via polynomial approximation or CORDIC
- FP pipeline latency scheduling (3–6 cycle delay slots) and `FPSCR` / control-word save-restore under interrupts

## Difficulty Knobs Supported by `core/bridge.c`
- Temporary register cap (`t0..t2`)
- Cycle / watchdog budget (`max_cycles`)
- Active hardware fault bitmask (`BRF_*`)
- Heat / energy ceiling (`max_heat`)
- Strict zero-hazard enforcement (`allow_hazards`)
- Partial vs total converter/FPU failure
