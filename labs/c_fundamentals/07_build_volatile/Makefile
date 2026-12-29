CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: -I. test_bus.c bus_mmio.c bus_mmio.h
	$(CC) $(CFLAGS) $(SAN) -I. test_bus.c bus_mmio.c -o test_bus
	./test_bus

test-solution: test_bus.c solution/bus_mmio.c solution/bus_mmio.h
	$(CC) $(CFLAGS) $(SAN) -Isolution test_bus.c solution/bus_mmio.c -o test_bus_sol
	./test_bus_sol

asm: solution/bus_mmio.c solution/bus_mmio.h
	$(CC) -std=c11 -O2 -Isolution -c solution/bus_mmio.c -o bus_mmio.o
	objdump -d bus_mmio.o

clean:
	rm -f test_bus test_bus_sol bus_mmio.o
