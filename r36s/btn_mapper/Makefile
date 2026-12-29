CC_HOST := gcc
CC_ARM64 := aarch64-linux-gnu-gcc
CFLAGS := -O3 -std=c99 -Wall -Wextra -Werror -Wno-unused-function
LDFLAGS := -lm -ldl
STUBDIR := /tmp/bm_glibc217_stubs

.PHONY: all host arm64 clean

all: host arm64

host: btn_mapper.x86_64

arm64: btn_mapper.aarch64

btn_mapper.x86_64: src/main.c src/sdl2_dyn.h ../bits_crush/src/gfx_neon.h
	$(CC_HOST) $(CFLAGS) src/main.c -o $@ $(LDFLAGS)

# Link aarch64 against GLIBC_2.17 versioned stubs for ArkOS/AmberELEC/JELOS/Rocknix compatibility.
btn_mapper.aarch64: src/main.c src/sdl2_dyn.h ../bits_crush/src/gfx_neon.h
	@mkdir -p $(STUBDIR)
	@printf 'GLIBC_2.17 {\n  global: *;\n};\n' > $(STUBDIR)/ver.map
	@printf 'void *stderr;\nvoid __libc_start_main(void){}\nvoid __cxa_finalize(void){}\nvoid abort(void){}\nvoid memcpy(void){}\nvoid memset(void){}\nvoid strlen(void){}\nvoid strcmp(void){}\nvoid snprintf(void){}\nvoid fprintf(void){}\nvoid printf(void){}\nvoid puts(void){}\nvoid fopen(void){}\nvoid fclose(void){}\nvoid fwrite(void){}\nvoid fputc(void){}\nvoid open(void){}\nvoid close(void){}\nvoid read(void){}\nvoid ioctl(void){}\n' > $(STUBDIR)/libc.c
	@printf 'void sinf(void){}\nvoid cosf(void){}\nvoid sqrtf(void){}\nvoid fmodf(void){}\nvoid floorf(void){}\nvoid ceilf(void){}\nvoid fabsf(void){}\n' > $(STUBDIR)/libm.c
	@printf 'void dlopen(void){}\nvoid dlsym(void){}\nvoid dlerror(void){}\nvoid dlclose(void){}\n' > $(STUBDIR)/libdl.c
	@$(CC_ARM64) -w -shared -fPIC -nostdlib -Wl,-soname,libc.so.6 -Wl,--version-script=$(STUBDIR)/ver.map $(STUBDIR)/libc.c -o $(STUBDIR)/libc.so.6
	@$(CC_ARM64) -w -shared -fPIC -nostdlib -Wl,-soname,libm.so.6 -Wl,--version-script=$(STUBDIR)/ver.map $(STUBDIR)/libm.c -o $(STUBDIR)/libm.so.6
	@$(CC_ARM64) -w -shared -fPIC -nostdlib -Wl,-soname,libdl.so.2 -Wl,--version-script=$(STUBDIR)/ver.map $(STUBDIR)/libdl.c -o $(STUBDIR)/libdl.so.2
	$(CC_ARM64) $(CFLAGS) -fno-stack-protector -U_FORTIFY_SOURCE -D_FORTIFY_SOURCE=0 -march=armv8-a+crc+simd -mtune=cortex-a35 -nodefaultlibs src/main.c -o $@ \
		-Wl,--no-as-needed $(STUBDIR)/libm.so.6 $(STUBDIR)/libdl.so.2 $(STUBDIR)/libc.so.6 -lgcc

clean:
	rm -f btn_mapper.x86_64 btn_mapper.aarch64
	rm -rf $(STUBDIR)
