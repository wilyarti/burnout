.PHONY: all clean host-test

ifeq ($(MAKECMDGOALS),host-test)
host-test:
	gcc -Wall -Wextra -Werror -fsanitize=address,undefined src/bc_snes_core.c tools/test_snes_core.c -o /tmp/test_snes_core
	/tmp/test_snes_core
	rm -f /tmp/test_snes_core
else

ifeq ($(strip $(PVSNESLIB_HOME)),)
$(error "Please set PVSNESLIB_HOME in your environment. export PVSNESLIB_HOME=/path/to/pvsneslib")
endif

export TOPDIR := $(CURDIR)
include ${PVSNESLIB_HOME}/devkitsnes/snes_rules

export ROMNAME := bits_crush
export SOURCES := src
export INCLUDES := src .

SMCONVFLAGS := -s -o soundbank -v -b 5
AUDIOFILES  := assets/soundtrack.it

BRR_FILES := assets/sfx_dit.brr assets/sfx_dah.brr assets/sfx_crush.brr assets/sfx_hit.brr

all: soundbank.asm $(BRR_FILES) pvsneslibfont.pic $(ROMNAME).sfc

soundbank.asm: $(AUDIOFILES)
	@echo "Converting Impulse Tracker soundtrack -> SPC700 soundbank..."
	$(SMCONV) $(SMCONVFLAGS) $(AUDIOFILES)

assets/%.brr: assets/%.wav
	@echo "Encoding $< -> $@ (SPC700 BRR)..."
	$(BRRCONV) $< $@

pvsneslibfont.pic:
	@cp $(PVSNESLIB_HOME)/pvsneslib/source/pvsneslibfont.png pvsneslibfont.png 2>/dev/null || true
	$(GFXCONV) -s 8 -o 2 -u 16 -p -e 0 -i pvsneslibfont.png

clean: cleanBuildRes cleanRom cleanGfx cleanAudio
	rm -f soundbank.asm soundbank.h soundbank.bnk $(BRR_FILES) pvsneslibfont.pic pvsneslibfont.pal

endif
