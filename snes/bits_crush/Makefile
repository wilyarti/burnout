.PHONY: all clean host-test bitmaps musics

ifeq ($(MAKECMDGOALS),host-test)
host-test:
	gcc -Wall -Wextra -Werror -fsanitize=address,undefined src/bc_snes_core.c tools/test_snes_core.c -o /tmp/test_snes_core
	/tmp/test_snes_core
	rm -f /tmp/test_snes_core
else

ifeq ($(strip $(PVSNESLIB_HOME)),)
$(error "Please set PVSNESLIB_HOME in your environment. export PVSNESLIB_HOME=/path/to/pvsneslib")
endif

# Effects .it MUST be first, music .it second (smconv -f)
AUDIOFILES := assets/sfx.it assets/soundtrack.it
export SOUNDBANK := assets/soundbank
export ROMNAME := bits_crush

include ${PVSNESLIB_HOME}/devkitsnes/snes_rules

SMCONVFLAGS := -s -o $(SOUNDBANK) -V -b 5 -f

musics: $(SOUNDBANK).obj

pvsneslibfont.pic: assets/pvsneslibfont.bmp
	@echo "Converting font..."
	$(GFXCONV) -s 8 -o 2 -u 16 -p -e 1 -t bmp -i $<
	@mv -f assets/pvsneslibfont.pic pvsneslibfont.pic
	@mv -f assets/pvsneslibfont.pal pvsneslibfont.pal

bitmaps: pvsneslibfont.pic

all: musics bitmaps $(ROMNAME).sfc

clean: cleanBuildRes cleanRom cleanGfx cleanAudio
	rm -f pvsneslibfont.pic pvsneslibfont.pal

endif
