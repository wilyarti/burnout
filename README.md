# BURNOUT: EMP repair

An EMP fried the computer. You're the repair bot, and you become each burnt-out part in turn, learning how a CPU really works
from zero. Chapter 0, **Boot camp**, and chapter 1, **Registers**, are playable: real RISC-V (RV32I) instructions, built by tapping, with a step debugger.
Boot camp teaches by showing, copying and doing (7 lessons: li, mv, addi, add, doubling, li + add, x0): a ghost hand plays the taps, then only the next tap is live, then you do one yourself. Every tap runs the instruction at once and the values fly between registers.

Bonus round **Bits** (binary): balloons carry numbers; build the same number in register x5 by tapping bit switches. Calm (untimed) is the default; a timed round unlocks after a few calm pops. Looks: Soft pastel (default), Focus (dark), Neon, with "Show details" for binary/hex/pc. Design rules: [docs/STYLE.md](docs/STYLE.md).

**Play:** https://wilyarti.github.io/burnout/ (phone first)

## Build
Needs clang/wasm-ld (tested with 19.1.7), a host cc and node.
```
make          # web/core.wasm
make test     # native unit tests (ASan/UBSan) + WASM smoke test
make serve    # http://localhost:8080
```
Design, rules, skill tree and telemetry: [docs/DESIGN.md](docs/DESIGN.md).

Bits: mini game logic based on Hexa by Wilyarti Howard (logic only, no assets). Font: Nunito, SIL Open Font License ([web/OFL-Nunito.txt](web/OFL-Nunito.txt)).

© 2026 Zero Ultra Pty Ltd. BSD 2-Clause, see [LICENSE](LICENSE).
