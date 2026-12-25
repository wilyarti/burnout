# BURNOUT · Track 3: Real-World Systems C11 Labs (Pilot)

Companion native Linux C11 labs for `web/systems_c.html`.
Every lab compiles strictly under `-std=c11 -Wall -Wextra -Werror -O2 -fsanitize=address,undefined`
so undefined behavior, out-of-bounds reads, and leaks fail immediately.

## Pilot Modules

1. `01_arena/` — **Safe Memory, Alignment & Arenas** *(OpenBSD `reallocarray` + nginx `ngx_pool` + `mmap`)*
2. `02_wire_cursor/` — **Intrusive Lists & Zero-Copy Wire Parsing** *(OpenBSD `<sys/queue.h>` + LibreSSL `CBS`)*
3. `03_posix_to_spsc/` — **POSIX Mutex/Cond Queue → Lock-Free C11 SPSC Ring** *(`<pthread.h>` + `<stdatomic.h>`)*

## Workflow

```bash
cd labs/systems_c/01_arena
make test            # Build and run your implementation under ASan + UBSan
make test-solution   # Verify the reference solution
make asm             # Inspect generated -O2 assembly via objdump
```
