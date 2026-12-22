.include "hdr.asm"

.section ".rodata1" superfree

tilfont:
.incbin "pvsneslibfont.pic"

palfont:
.incbin "pvsneslibfont.pal"

sfx_dit_brr:
.incbin "assets/sfx_dit.brr"
sfx_dit_brr_end:

sfx_dah_brr:
.incbin "assets/sfx_dah.brr"
sfx_dah_brr_end:

sfx_crush_brr:
.incbin "assets/sfx_crush.brr"
sfx_crush_brr_end:

sfx_hit_brr:
.incbin "assets/sfx_hit.brr"
sfx_hit_brr_end:

.ends

.include "soundbank.asm"
