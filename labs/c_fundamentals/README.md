# BURNOUT · Track 2.5: ASM → C Fundamentals Bridge Labs

Companion native Linux C11 labs for `web/c_bridge.html`.
Every lab compiles strictly under `-std=c11 -Wall -Wextra -Werror -O2 -fsanitize=address,undefined`
so undefined behavior, out-of-bounds accesses, and leaks fail immediately.

## Modules

1. `01_types_bits/` — **Fixed-Width Types, Bit-Ops & Integer Promotion**
2. `02_sections_storage/` — **Variables, Storage Duration & ELF Memory Sections**
3. `03_control_flow/` — **Control Flow Lowering (`if`, Loops, `switch` & Branchless)**
4. `04_pointers_strings/` — **Pointers, Scaled Arithmetic, Arrays & Bounded Strings**
5. `05_functions_abi/` — **Functions, Stack Frames, ABI & Function Pointers**
6. `06_structs_layout/` — **Structs, Alignment Padding, Tagged Unions & `memcpy`**
7. `07_build_volatile/` — **Preprocessor Macros, Multi-File Builds & `volatile` MMIO**
8. `08_heap_asan/` — **Heap Lifetimes, Memory Safety & ASan/UBSan Debugging**

## Workflow

```bash
cd labs/c_fundamentals/01_types_bits
make test            # Build and run your implementation under ASan + UBSan
make test-solution   # Verify the reference solution
make asm             # Inspect generated -O0 vs -O2 assembly via objdump
```

Or verify all 8 reference solutions at once from `labs/c_fundamentals/`:

```bash
make test-solution
```
