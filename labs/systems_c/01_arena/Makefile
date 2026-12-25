CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_arena.c arena.c arena.h
	$(CC) $(CFLAGS) $(SAN) test_arena.c arena.c -o test_arena
	./test_arena

test-solution: test_arena.c solution/arena.c arena.h
	$(CC) $(CFLAGS) $(SAN) test_arena.c solution/arena.c -o test_arena_sol
	./test_arena_sol

asm: solution/arena.c arena.h
	$(CC) $(CFLAGS) -c solution/arena.c -o arena.o
	objdump -d -M intel arena.o

clean:
	rm -f test_arena test_arena_sol arena.o
