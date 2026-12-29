CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution asm clean

test: test_cell_layout.c cell_layout.c cell_layout.h
	$(CC) $(CFLAGS) $(SAN) test_cell_layout.c cell_layout.c -o test_cell_layout
	./test_cell_layout

test-solution: test_cell_layout.c solution/cell_layout.c cell_layout.h
	$(CC) $(CFLAGS) $(SAN) test_cell_layout.c solution/cell_layout.c -o test_cell_layout_sol
	./test_cell_layout_sol

asm: solution/cell_layout.c cell_layout.h
	$(CC) -std=c11 -O2 -c solution/cell_layout.c -o cell_layout.o
	objdump -d cell_layout.o

clean:
	rm -f test_cell_layout test_cell_layout_sol cell_layout.o
