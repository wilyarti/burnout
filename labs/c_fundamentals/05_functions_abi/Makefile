CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_scrub_abi.c scrub_abi.c scrub_abi.h
	$(CC) $(CFLAGS) $(SAN) test_scrub_abi.c scrub_abi.c -o test_scrub_abi
	./test_scrub_abi

test-solution: test_scrub_abi.c solution/scrub_abi.c scrub_abi.h
	$(CC) $(CFLAGS) $(SAN) test_scrub_abi.c solution/scrub_abi.c -o test_scrub_abi_sol
	./test_scrub_abi_sol

asm: solution/scrub_abi.c scrub_abi.h
	$(CC) -std=c11 -O0 -c solution/scrub_abi.c -o scrub_abi_o0.o
	$(CC) -std=c11 -O2 -c solution/scrub_abi.c -o scrub_abi_o2.o
	@echo "=== -O0 ===" && objdump -d scrub_abi_o0.o | head -n 45
	@echo "=== -O2 ===" && objdump -d scrub_abi_o2.o | head -n 45

clean:
	rm -f test_scrub_abi test_scrub_abi_sol scrub_abi_o0.o scrub_abi_o2.o
