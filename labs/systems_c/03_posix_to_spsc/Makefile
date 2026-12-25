CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g -pthread
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_queues.c queues.c queues.h
	$(CC) $(CFLAGS) $(SAN) test_queues.c queues.c -o test_queues
	./test_queues

test-solution: test_queues.c solution/queues.c queues.h
	$(CC) $(CFLAGS) $(SAN) test_queues.c solution/queues.c -o test_queues_sol
	./test_queues_sol

asm: solution/queues.c queues.h
	$(CC) $(CFLAGS) -c solution/queues.c -o queues.o
	objdump -d -M intel queues.o

clean:
	rm -f test_queues test_queues_sol queues.o
