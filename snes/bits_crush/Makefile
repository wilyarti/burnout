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

arcade_font.pic: assets/arcade_font.bmp
	@echo "Converting outlined 16-bit arcade font..."
	$(GFXCONV) -s 8 -o 16 -u 16 -e 1 -p -t bmp -i $<
	@mv -f assets/arcade_font.pic arcade_font.pic
	@mv -f assets/arcade_font.pal arcade_font.pal

bg_grid.pic: assets/bg_grid.bmp
	@echo "Converting 16-color scrolling Pacific Archipelago BG1..."
	$(GFXCONV) -s 8 -o 16 -u 16 -p -m -t bmp -i $<
	@mv -f assets/bg_grid.pic bg_grid.pic
	@mv -f assets/bg_grid.pal bg_grid.pal
	@mv -f assets/bg_grid.map bg_grid.map

sprites.pic: assets/sprites.bmp
	@echo "Converting 32x32 + 16x16 OAM aircraft & FX sprites..."
	$(GFXCONV) -s 8 -o 16 -u 16 -p -t bmp -i $<
	@mv -f assets/sprites.pic sprites.pic
	@mv -f assets/sprites.pal sprites.pal

bitmaps: arcade_font.pic bg_grid.pic sprites.pic

all: musics bitmaps $(ROMNAME).sfc

clean: cleanBuildRes cleanRom cleanGfx cleanAudio
	rm -f arcade_font.pic arcade_font.pal bg_grid.pic bg_grid.pal bg_grid.map sprites.pic sprites.pal

endif
