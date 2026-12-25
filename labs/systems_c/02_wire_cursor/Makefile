CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_wire.c wire.c wire.h
	$(CC) $(CFLAGS) $(SAN) test_wire.c wire.c -o test_wire
	./test_wire

test-solution: test_wire.c solution/wire.c wire.h
	$(CC) $(CFLAGS) $(SAN) test_wire.c solution/wire.c -o test_wire_sol
	./test_wire_sol

asm: solution/wire.c wire.h
	$(CC) $(CFLAGS) -c solution/wire.c -o wire.o
	objdump -d -M intel wire.o

clean:
	rm -f test_wire test_wire_sol wire.o
