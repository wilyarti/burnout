# BURNOUT: EMP repair

An EMP fried the computer. You're the repair bot, and you become each burnt-out part in turn, learning how a CPU really works from zero. All ten chapters are playable (67 puzzles total):

- **Chapter 0 · Boot camp**: Watch → Copy → Do tutorial (7 lessons: `li`, `mv`, `addi`, `add`, doubling, `li + add`, `x0`).
- **Chapter 1 · Registers**: Register file, `x0` ground wire, doubling, and in-place swap.
- **Chapter 2 · PC & Branches**: Jumps, loops, `beq`/`bne`/`blt`/`bge`, and branch-free absolute value.
- **Chapter 3 · Decoder & Encoding**: Hand-encoding RV32I machine words, decoding, spotting illegal words, sign extension, and `lui` + `addi`.
- **Chapter 4 · ALU, Binary & Flags**: Bit masks, shift-and-add (`slli`), signed vs unsigned (`slt`/`sltu`), and a 1-bit full adder gate bench.
- **Chapter 5 · RAM, Stack & Calls**: `lw`/`sw`, array sum/reverse, `call`/`ret`, ABI register names, and factorial.
- **Chapter 6 · SIMD Vector Unit**: 4-lane 16-bit vectors (`vld`, `vst`, `vadd`, saturating `vqadd`, `vmask`/`vsel`, `vhsum`, `vdeint`, `vmac`).
- **Chapter 7 · Cache**: Manual cache, direct-mapped thrashing, LRU vs FIFO replacement, write-back vs write-through, and row-major matrix transpose.
- **Chapter 8 · Interrupts & Peripherals**: GPIO LEDs, button input, UART echo, timer ISR (`mtvec`/`mie`/`mstatus`/`mret`), and shared counter.
- **Chapter 9 · Final Repair**: Simplified ESP32-P4-like memory map (`GPIO`, `TIMG`, `UART`, `DAC_FIFO`), debounce, UART command, square wave, and DSP audio mixer.

**Circuit Overworld & Bonus Mini Games**: Tap through the 9-area Overworld map with the procedural repair robot, or play 6 optional calm mini games: **Bits** (Decimal + Hex pairs), **Odometer** (overflow & two's complement), **Shifting** (`slli` doubles), **Fetch · Decode · Execute**, **Registers vs Memory** (`lw`/`sw` shelf), and **Machine-code Builder**.

Looks: **Soft** pastel (default, with procedural platformer robot and muted WebAudio synth), **Focus** (dark), and **Neon**, with "Show details" for binary/hex/pc. Design & style rules: [docs/STYLE.md](docs/STYLE.md), [docs/DESIGN.md](docs/DESIGN.md), [docs/ASSETS.md](docs/ASSETS.md).

**Play:** https://wilyarti.github.io/burnout/ (phone first)

## Build
Needs `clang`/`wasm-ld`, a host `cc`, and `node`.
```
make          # web/core.wasm (fixed 128 KiB, zero imports)
make test     # native unit tests (ASan/UBSan) + WASM smoke test
make serve    # http://localhost:8080
```

Mini game logic based on Hexa by Wilyarti Howard (logic only, no assets). Font: Nunito, SIL Open Font License ([web/OFL-Nunito.txt](web/OFL-Nunito.txt)).

© 2026 Zero Ultra Pty Ltd. BSD 2-Clause, see [LICENSE](LICENSE).
