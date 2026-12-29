CC ?= gcc
CFLAGS := -std=c11 -Wall -Wextra -Werror -O2 -g
SAN := -fsanitize=address,undefined

.PHONY: test test-solution sections asm clean

test: test_telemetry.c telemetry.c telemetry.h
	$(CC) $(CFLAGS) $(SAN) test_telemetry.c telemetry.c -o test_telemetry
	./test_telemetry

test-solution: test_telemetry.c solution/telemetry.c telemetry.h
	$(CC) $(CFLAGS) $(SAN) test_telemetry.c solution/telemetry.c -o test_telemetry_sol
	./test_telemetry_sol

sections: solution/telemetry.c telemetry.h
	$(CC) -std=c11 -O2 -c solution/telemetry.c -o telemetry.o
	nm -S telemetry.o
	objdump -h telemetry.o

asm: solution/telemetry.c telemetry.h
	$(CC) -std=c11 -O2 -c solution/telemetry.c -o telemetry.o
	objdump -d telemetry.o

clean:
	rm -f test_telemetry test_telemetry_sol telemetry.o
