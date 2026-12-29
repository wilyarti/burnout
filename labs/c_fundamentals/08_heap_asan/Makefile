CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_dram_log.c dram_log.c dram_log.h
	$(CC) $(CFLAGS) $(SAN) test_dram_log.c dram_log.c -o test_dram_log
	./test_dram_log

test-solution: test_dram_log.c solution/dram_log.c dram_log.h
	$(CC) $(CFLAGS) $(SAN) test_dram_log.c solution/dram_log.c -o test_dram_log_sol
	./test_dram_log_sol

asm: solution/dram_log.c dram_log.h
	$(CC) -std=c11 -O2 -c solution/dram_log.c -o dram_log.o
	objdump -d dram_log.o

clean:
	rm -f test_dram_log test_dram_log_sol dram_log.o
