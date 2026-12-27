CC_HOST := gcc
CC_ARM64 := aarch64-linux-gnu-gcc
CFLAGS := -O3 -std=c99 -Wall -Wextra -Werror
LDFLAGS := -lm -ldl -lpthread
STUBDIR := /tmp/bc_glibc217_stubs

.PHONY: all host arm64 clean

all: host arm64

host: bits_crush.x86_64

arm64: bits_crush.aarch64

bits_crush.x86_64: src/main.c src/sdl2_dyn.h src/audio_synth.h src/gfx_neon.h src/profiles_bayes.h
	$(CC_HOST) $(CFLAGS) src/main.c -o $@ $(LDFLAGS)

# Link aarch64 against GLIBC_2.17 versioned link-time stubs so the binary runs
# on ArkOS (Ubuntu 19.10 / GLIBC 2.30), AmberELEC, JELOS, and Rocknix without
# pulling in Debian 12's GLIBC_2.34 / GLIBC_2.27 symbol versions.
bits_crush.aarch64: src/main.c src/sdl2_dyn.h src/audio_synth.h src/gfx_neon.h src/profiles_bayes.h
	@mkdir -p $(STUBDIR)
	@printf 'GLIBC_2.17 {\n  global: *;\n};\n' > $(STUBDIR)/ver.map
	@printf 'void *stderr;\nvoid __libc_start_main(void){}\nvoid __cxa_finalize(void){}\nvoid abort(void){}\nvoid memcpy(void){}\nvoid memset(void){}\nvoid strlen(void){}\nvoid strcmp(void){}\nvoid strtol(void){}\nvoid snprintf(void){}\nvoid fprintf(void){}\nvoid fputc(void){}\nvoid fwrite(void){}\nvoid fgets(void){}\nvoid fopen(void){}\nvoid fclose(void){}\nvoid __isoc99_fscanf(void){}\nvoid __isoc99_sscanf(void){}\n' > $(STUBDIR)/libc.c
	@printf 'void sinf(void){}\nvoid cosf(void){}\nvoid sincosf(void){}\nvoid sqrtf(void){}\nvoid fmodf(void){}\nvoid expf(void){}\nvoid powf(void){}\nvoid exp(void){}\nvoid pow(void){}\nvoid floorf(void){}\nvoid ceilf(void){}\nvoid fabsf(void){}\n' > $(STUBDIR)/libm.c
	@printf 'void dlopen(void){}\nvoid dlsym(void){}\nvoid dlerror(void){}\nvoid dlclose(void){}\n' > $(STUBDIR)/libdl.c
	@printf 'void pthread_mutex_lock(void){}\nvoid pthread_mutex_unlock(void){}\nvoid pthread_mutex_init(void){}\nvoid pthread_mutex_destroy(void){}\n' > $(STUBDIR)/libpthread.c
	@$(CC_ARM64) -w -shared -fPIC -nostdlib -Wl,-soname,libc.so.6 -Wl,--version-script=$(STUBDIR)/ver.map $(STUBDIR)/libc.c -o $(STUBDIR)/libc.so.6
	@$(CC_ARM64) -w -shared -fPIC -nostdlib -Wl,-soname,libm.so.6 -Wl,--version-script=$(STUBDIR)/ver.map $(STUBDIR)/libm.c -o $(STUBDIR)/libm.so.6
	@$(CC_ARM64) -w -shared -fPIC -nostdlib -Wl,-soname,libdl.so.2 -Wl,--version-script=$(STUBDIR)/ver.map $(STUBDIR)/libdl.c -o $(STUBDIR)/libdl.so.2
	@$(CC_ARM64) -w -shared -fPIC -nostdlib -Wl,-soname,libpthread.so.0 -Wl,--version-script=$(STUBDIR)/ver.map $(STUBDIR)/libpthread.c -o $(STUBDIR)/libpthread.so.0
	$(CC_ARM64) $(CFLAGS) -fno-stack-protector -U_FORTIFY_SOURCE -D_FORTIFY_SOURCE=0 -march=armv8-a+crc+simd -mtune=cortex-a35 -nodefaultlibs src/main.c -o $@ \
		-Wl,--no-as-needed $(STUBDIR)/libm.so.6 $(STUBDIR)/libdl.so.2 $(STUBDIR)/libpthread.so.0 $(STUBDIR)/libc.so.6 -lgcc

clean:
	rm -f bits_crush.x86_64 bits_crush.aarch64
	rm -rf $(STUBDIR)
