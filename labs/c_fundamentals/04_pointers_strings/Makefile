CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_ptr_ops.c ptr_ops.c ptr_ops.h
	$(CC) $(CFLAGS) $(SAN) test_ptr_ops.c ptr_ops.c -o test_ptr_ops
	./test_ptr_ops

test-solution: test_ptr_ops.c solution/ptr_ops.c ptr_ops.h
	$(CC) $(CFLAGS) $(SAN) test_ptr_ops.c solution/ptr_ops.c -o test_ptr_ops_sol
	./test_ptr_ops_sol

asm: solution/ptr_ops.c ptr_ops.h
	$(CC) -std=c11 -O2 -c solution/ptr_ops.c -o ptr_ops.o
	objdump -d ptr_ops.o

clean:
	rm -f test_ptr_ops test_ptr_ops_sol ptr_ops.o
