# BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
CLANG ?= clang
CC    ?= cc
SRC   := core/machine.c core/isa.c core/isa_rv32.c core/util.c core/mini_bits.c core/mini_bubbles.c core/mini_games.c core/mini_grid.c core/lockin.c
REF_SRC := core/refresh.c core/ref_lib.c core/modules.c core/i2c.c core/mem_tree.c core/coach.c core/lockin.c core/util.c
HDRS  := $(wildcard core/*.h)

WASM_FLAGS := --target=wasm32 -std=c99 -O2 -nostdlib -ffreestanding -fvisibility=hidden \
  -mbulk-memory -Wall -Wextra -Wpedantic -ffile-prefix-map=$(CURDIR)=. \
  -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all \
  -Wl,--initial-memory=131072 -Wl,--max-memory=131072 -Wl,-z,stack-size=16384

WASM_FLAGS_256K := --target=wasm32 -std=c99 -O2 -nostdlib -ffreestanding -fvisibility=hidden \
  -mbulk-memory -Wall -Wextra -Wpedantic -ffile-prefix-map=$(CURDIR)=. \
  -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all \
  -Wl,--initial-memory=262144 -Wl,--max-memory=262144 -Wl,-z,stack-size=16384

all: web/core.wasm web/refresh.wasm web/chains.wasm web/skills.wasm web/bridge.wasm web/bit_puzzle.wasm web/asm_env.wasm web/bits_crush.wasm web/precalc.wasm web/piano_dsp.wasm

web/core.wasm: $(SRC) $(HDRS)
	$(CLANG) $(WASM_FLAGS) $(SRC) -o $@

web/refresh.wasm: $(REF_SRC) $(HDRS)
	$(CLANG) $(WASM_FLAGS_256K) $(REF_SRC) -o $@

web/chains.wasm: core/chains.c core/util.c core/chains.h core/util.h
	$(CLANG) $(WASM_FLAGS) core/chains.c core/util.c -o $@

web/skills.wasm: core/skills.c core/util.c core/skills.h core/util.h
	$(CLANG) $(WASM_FLAGS) core/skills.c core/util.c -o $@

web/bridge.wasm: core/bridge.c core/util.c core/bridge.h core/util.h
	$(CLANG) $(WASM_FLAGS) core/bridge.c core/util.c -o $@

web/bit_puzzle.wasm: core/bit_puzzle.c core/util.c core/bit_puzzle.h core/util.h
	$(CLANG) $(WASM_FLAGS) core/bit_puzzle.c core/util.c -o $@

web/asm_env.wasm: core/asm_env.c core/asm_env.h
	$(CLANG) $(WASM_FLAGS) core/asm_env.c -o $@

web/bits_crush.wasm: core/bits_crush.c core/bits_crush.h
	$(CLANG) $(WASM_FLAGS_256K) -msimd128 core/bits_crush.c -o $@

web/precalc.wasm: core/precalc.c
	$(CLANG) $(WASM_FLAGS) core/precalc.c -o $@

web/piano_dsp.wasm: core/piano_dsp.c
	$(CLANG) --target=wasm32 -std=c99 -O3 -msimd128 -nostdlib -ffreestanding -fvisibility=hidden \
	  -mbulk-memory -Wall -Wextra -Wpedantic -ffile-prefix-map=$(CURDIR)=. \
	  -Wl,--no-entry -Wl,--export-dynamic -Wl,--strip-all \
	  -Wl,--initial-memory=393216 -Wl,--max-memory=393216 -Wl,-z,stack-size=16384 \
	  core/piano_dsp.c -o $@

verify: tools/verify_score

tools/verify_score: tools/verify_score.c $(SRC) $(HDRS)
	$(CC) -std=c99 -O2 -Wall -Wextra -Wpedantic tools/verify_score.c $(SRC) -o $@

econ: tools/econ_sim
	./tools/econ_sim

tools/econ_sim: tools/econ_sim.c $(REF_SRC) $(HDRS)
	$(CC) -std=c99 -O2 -Wall -Wextra -Wpedantic tools/econ_sim.c $(REF_SRC) -o $@

tools/gen_course_map: tools/gen_course_map.c $(REF_SRC) $(HDRS)
	$(CC) -std=c99 -O2 -Wall -Wextra -Wpedantic tools/gen_course_map.c $(REF_SRC) -o $@

tests/test_core: tests/test_core.c $(SRC) core/refresh.c core/ref_lib.c core/modules.c core/i2c.c core/mem_tree.c core/coach.c core/chains.c core/skills.c core/bit_puzzle.c $(HDRS)
	$(CC) -std=c99 -O1 -g -Wall -Wextra -Wpedantic -fsanitize=address,undefined tests/test_core.c $(SRC) core/refresh.c core/ref_lib.c core/modules.c core/i2c.c core/mem_tree.c core/coach.c core/chains.c core/skills.c core/bit_puzzle.c -o $@

tests/test_asm_env: tests/test_asm_env.c core/asm_env.c core/asm_env.h
	$(CC) -std=c99 -O1 -g -Wall -Wextra -Wpedantic -fsanitize=address,undefined tests/test_asm_env.c core/asm_env.c -o $@

tests/test_bits_crush: tests/test_bits_crush.c core/bits_crush.c core/bits_crush.h
	$(CC) -std=c99 -O1 -g -Wall -Wextra -Wpedantic -fsanitize=address,undefined tests/test_bits_crush.c core/bits_crush.c -o $@

test: tests/test_core tests/test_asm_env tests/test_bits_crush tools/verify_score tools/econ_sim web/core.wasm web/refresh.wasm web/chains.wasm web/skills.wasm web/bridge.wasm web/bit_puzzle.wasm web/asm_env.wasm web/bits_crush.wasm
	./tests/test_core
	./tests/test_asm_env
	./tests/test_bits_crush
	./tools/econ_sim
	python3 tests/test_rules_v2_grep.py
	python3 tests/test_leaderboard.py
	python3 tests/test_coach_report.py
	node tests/smoke.mjs
	node tests/test_mcp.mjs
	node tests/test_ui_state.mjs

serve: web/core.wasm
	cd web && python3 -m http.server 8080

telemetry:
	python3 tools/telemetry_collector.py

mcp: web/refresh.wasm web/core.wasm
	node tools/burnout_mcp.mjs

clean:
	rm -f tests/test_core tests/test_asm_env tests/test_bits_crush tools/verify_score tools/econ_sim tools/gen_course_map

.PHONY: all verify econ test serve telemetry mcp clean
