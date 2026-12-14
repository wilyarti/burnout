# BURNOUT: EMP repair

An EMP fried the computer. You're the repair bot, and you become each burnt-out part in turn, learning how a CPU really works
from zero. Chapter 1, **Registers**, is playable: real RISC-V (RV32I) instructions, built by tapping, with a step debugger.

**Play:** https://wilyarti.github.io/burnout/ (phone first)

## Build
Needs clang/wasm-ld (tested with 19.1.7), a host cc and node.
```
make          # web/core.wasm
make test     # native unit tests (ASan/UBSan) + WASM smoke test
make serve    # http://localhost:8080
```
Design, rules, skill tree and telemetry: [docs/DESIGN.md](docs/DESIGN.md).

© 2026 Zero Ultra Pty Ltd. BSD 2-Clause, see [LICENSE](LICENSE).
