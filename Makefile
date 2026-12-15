# BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
CLANG ?= clang
CC    ?= cc
SRC   := core/machine.c core/isa.c core/isa_rv32.c core/util.c core/mini_bits.c core/mini_bubbles.c core/mini_games.c core/mini_grid.c core/lockin.c
HDRS  := $(wildcard core/*.h)

WASM_FLAGS := --target=wasm32 -std=c99 -O2 -nostdlib -ffreestanding -fvisibility=hidden \
  -mbulk-memory -Wall -Wextra -Wpedantic -ffile-prefix-map=$(CURDIR)=. \
  -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all \
  -Wl,--initial-memory=131072 -Wl,--max-memory=131072 -Wl,-z,stack-size=16384

all: web/core.wasm web/refresh.wasm web/chains.wasm

web/core.wasm: $(SRC) $(HDRS)
	$(CLANG) $(WASM_FLAGS) $(SRC) -o $@

web/refresh.wasm: core/refresh.c core/i2c.c core/lockin.c core/util.c core/refresh.h core/i2c.h core/lockin.h core/util.h
	$(CLANG) $(WASM_FLAGS) core/refresh.c core/i2c.c core/lockin.c core/util.c -o $@

web/chains.wasm: core/chains.c core/util.c core/chains.h core/util.h
	$(CLANG) $(WASM_FLAGS) core/chains.c core/util.c -o $@

tests/test_core: tests/test_core.c $(SRC) core/refresh.c core/i2c.c core/chains.c $(HDRS)
	$(CC) -std=c99 -O1 -g -Wall -Wextra -Wpedantic -fsanitize=address,undefined tests/test_core.c $(SRC) core/refresh.c core/i2c.c core/chains.c -o $@

test: tests/test_core web/core.wasm web/refresh.wasm web/chains.wasm
	./tests/test_core
	node tests/smoke.mjs

serve: web/core.wasm
	cd web && python3 -m http.server 8080

clean:
	rm -f tests/test_core

.PHONY: all test serve clean
