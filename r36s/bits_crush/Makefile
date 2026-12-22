CC_HOST := gcc
CC_ARM64 := aarch64-linux-gnu-gcc
CFLAGS := -O3 -std=c99 -Wall -Wextra -Werror
LDFLAGS := -lm -ldl -lpthread

.PHONY: all host arm64 clean

all: host arm64

host: bits_crush.x86_64

arm64: bits_crush.aarch64

bits_crush.x86_64: src/main.c src/sdl2_dyn.h src/audio_synth.h src/gfx_neon.h src/profiles_bayes.h
	$(CC_HOST) $(CFLAGS) src/main.c -o $@ $(LDFLAGS)

bits_crush.aarch64: src/main.c src/sdl2_dyn.h src/audio_synth.h src/gfx_neon.h src/profiles_bayes.h
	$(CC_ARM64) $(CFLAGS) -march=armv8-a+crc+simd -mtune=cortex-a35 src/main.c -o $@ $(LDFLAGS)

clean:
	rm -f bits_crush.x86_64 bits_crush.aarch64
