CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_fault_dispatch.c fault_dispatch.c fault_dispatch.h
	$(CC) $(CFLAGS) $(SAN) test_fault_dispatch.c fault_dispatch.c -o test_fault_dispatch
	./test_fault_dispatch

test-solution: test_fault_dispatch.c solution/fault_dispatch.c fault_dispatch.h
	$(CC) $(CFLAGS) $(SAN) test_fault_dispatch.c solution/fault_dispatch.c -o test_fault_dispatch_sol
	./test_fault_dispatch_sol

asm: solution/fault_dispatch.c fault_dispatch.h
	$(CC) -std=c11 -O2 -c solution/fault_dispatch.c -o fault_dispatch.o
	objdump -d fault_dispatch.o

clean:
	rm -f test_fault_dispatch test_fault_dispatch_sol fault_dispatch.o
