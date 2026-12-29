CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_dram_bits.c dram_bits.c dram_bits.h
	$(CC) $(CFLAGS) $(SAN) test_dram_bits.c dram_bits.c -o test_dram_bits
	./test_dram_bits

test-solution: test_dram_bits.c solution/dram_bits.c dram_bits.h
	$(CC) $(CFLAGS) $(SAN) test_dram_bits.c solution/dram_bits.c -o test_dram_bits_sol
	./test_dram_bits_sol

asm: solution/dram_bits.c dram_bits.h
	$(CC) -std=c11 -O2 -c solution/dram_bits.c -o dram_bits.o
	objdump -d dram_bits.o

clean:
	rm -f test_dram_bits test_dram_bits_sol dram_bits.o
