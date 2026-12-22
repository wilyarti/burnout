.include "hdr.asm"

.section ".rodata1" superfree

snesfont:
.incbin "arcade_font.pic"

snespal:
.incbin "arcade_font.pal"

bg_grid_tiles:
.incbin "bg_grid.pic"
bg_grid_tiles_end:

bg_grid_pal:
.incbin "bg_grid.pal"
bg_grid_pal_end:

bg_grid_map:
.incbin "bg_grid.map"
bg_grid_map_end:

.ends

.section ".rodata2" superfree

spr_tiles:
.incbin "sprites.pic"
spr_tiles_end:

spr_pal:
.incbin "sprites.pal"
spr_pal_end:

.ends
