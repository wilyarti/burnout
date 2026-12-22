#!/usr/bin/env python3
"""
Generate 16-bit SNES pixel art assets for Bits Crush (Vertical Shmup Edition)
from CC0 Kenney Pixel Shmup (assets/kenney_shmup/):
  1. assets/arcade_font.bmp  (768x8, 16-color indexed: crisp white glyphs with dark navy outline/shadow)
  2. assets/bg_grid.bmp      (256x256, 16-color indexed: seamless scrolling archipelago — ocean, islands,
                              beaches, trees, villages, dirt roads, craters from Kenney tiles_packed.png)
  3. assets/sprites.bmp      (128x128, 16-color indexed: OBJ_SIZE16_L32 sheet with 8x 32x32 aircraft
                              sprites + 16x 16x16 lasers, 4-frame explosions, smoke, shields, reticles)
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
KENNEY = ASSETS / "kenney_shmup"


def make_pal(colors: list[tuple[int, int, int]]) -> list[int]:
    flat: list[int] = []
    for r, g, b in colors[:16]:
        # Snap to 5-bit SNES BGR555 channel precision (multiples of 8)
        flat.extend([r & 0xF8, g & 0xF8, b & 0xF8])
    while len(flat) < 256 * 3:
        flat.extend([0, 0, 0])
    return flat


def nearest_idx(rgb: tuple[int, int, int], pal: list[tuple[int, int, int]], start: int = 1) -> int:
    r, g, b = rgb
    best_i = start
    best_d = 1 << 30
    for i in range(start, len(pal)):
        pr, pg, pb = pal[i]
        d = (r - pr) * (r - pr) * 2 + (g - pg) * (g - pg) * 3 + (b - pb) * (b - pb)
        if d < best_d:
            best_d = d
            best_i = i
    return best_i


def blit_rgba_to_indexed(
    src_rgba: Image.Image,
    dst_px,
    dst_x: int,
    dst_y: int,
    pal: list[tuple[int, int, int]],
    alpha_thresh: int = 128,
    start_idx: int = 1,
) -> None:
    sp = src_rgba.load()
    sw, sh = src_rgba.size
    for y in range(sh):
        for x in range(sw):
            r, g, b, a = sp[x, y]
            if a >= alpha_thresh:
                dst_px[dst_x + x, dst_y + y] = nearest_idx((r, g, b), pal, start=start_idx)


def gen_arcade_font() -> None:
    src = Image.open(ASSETS / "pvsneslibfont.bmp").convert("P")
    w, h = src.size
    sp = src.load()

    out = Image.new("P", (w, h), 0)
    # High-contrast 16-bit arcade HUD font: bright white/gold glyphs with dark navy shadow/outline
    pal = [
        (32, 128, 192),   # 0: transparent on BG0 (backdrop ocean blue)
        (248, 248, 255),  # 1: crisp pure white foreground
        (16, 20, 40),     # 2: deep navy outline/shadow for readability over bright ocean/islands
        (255, 224, 72),   # 3: bright arcade gold
    ]
    out.putpalette(make_pal(pal))
    op = out.load()

    for tile in range(w // 8):
        tx = tile * 8
        # First pass: dark outline around every lit glyph pixel (within 8x8 tile bounds)
        for y in range(8):
            for x in range(8):
                if sp[tx + x, y] != 0:
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            nx, ny = x + dx, y + dy
                            if 0 <= nx < 8 and 0 <= ny < 8 and sp[tx + nx, ny] == 0:
                                op[tx + nx, ny] = 2
        # Second pass: bright white glyph core
        for y in range(8):
            for x in range(8):
                if sp[tx + x, y] != 0:
                    op[tx + x, y] = 1

    out.save(ASSETS / "arcade_font.bmp")


def gen_bg_world() -> None:
    """256x256 (16x16 tiles of 16x16px) seamless scrolling Pacific Archipelago from Kenney Pixel Shmup."""
    tiles = Image.open(KENNEY / "Tilemap" / "tiles_packed.png") if (KENNEY / "Tilemap").exists() else Image.open(KENNEY / "tiles_packed.png")
    tiles = tiles.convert("RGBA")

    def get_tile(cx: int, cy: int) -> Image.Image:
        return tiles.crop((cx * 16, cy * 16, (cx + 1) * 16, (cy + 1) * 16))

    # Curated 16-color SNES palette tailored to Kenney's lush ocean/island/village palette
    # (Slightly richer Pacific blue ocean so white HUD & yellow lasers pop dramatically!)
    pal = [
        (40, 136, 192),   # 0: rich Pacific ocean blue (replaces Kenney's pale cyan water)
        (56, 160, 216),   # 1: lighter ocean shimmer / shallow water
        (224, 244, 248),  # 2: coastal seafoam white
        (248, 224, 136),  # 3: sunny beach sand
        (224, 168, 88),   # 4: warm sand / dirt edge
        (168, 208, 72),   # 5: bright island grass
        (128, 176, 56),   # 6: mid grass / tree canopy
        (64, 112, 56),    # 7: deep forest green
        (40, 56, 64),     # 8: dark pixel-art outline
        (192, 128, 88),   # 9: dirt road / clay highland
        (152, 96, 64),    # 10: dark soil / crater shadow
        (232, 80, 48),    # 11: red village roof
        (48, 168, 232),   # 12: blue coastal roof / flag
        (248, 248, 248),  # 13: pure white highlight
        (120, 136, 152),  # 14: steel bridge / radar pad
        (248, 192, 64),   # 15: warm golden dock / roof trim
    ]

    # Map Kenney's pale ocean color (218, 243, 245) -> our richer Pacific ocean blue (40, 136, 192)
    # while keeping foam white (255, 255, 255) crisp!
    def remap_terrain_tile(tile_im: Image.Image) -> Image.Image:
        out = tile_im.copy()
        p = out.load()
        for y in range(16):
            for x in range(16):
                r, g, b, a = p[x, y]
                if a < 128:
                    continue
                # Kenney's water is roughly (214..228, 238..248, 242..252)
                if 205 <= r <= 232 and 232 <= g <= 250 and 236 <= b <= 252:
                    p[x, y] = (40, 136, 192, 255)
        return out

    # 16x16 grid of 16x16px tiles = 256x256 seamless scrolling archipelago!
    # Water tile: (6,3); Green island 3x3: cols 1..3, rows 3..5; Brown island 3x3: cols 7..9, rows 3..5
    # Mini islands: (4,5) grass, (5,5) dots, (10,5) rocky; Trees: (0,3) bush, (0,4) tree, (0,5) twin trees
    # Red house: (0,6); Blue house: (6,6); Dirt road/patch: (2,4) grass center, (3,9) crater
    W = (6, 3)   # Ocean
    G_TL, G_T, G_TR = (1, 3), (2, 3), (3, 3)
    G_L,  G_C, G_R  = (1, 4), (2, 4), (3, 4)
    G_BL, G_B, G_BR = (1, 5), (2, 5), (3, 5)
    B_TL, B_T, B_TR = (7, 3), (8, 3), (9, 3)
    B_L,  B_C, B_R  = (7, 4), (8, 4), (9, 4)
    B_BL, B_B, B_BR = (7, 5), (8, 5), (9, 5)
    MINI_G, DOTS_G, MINI_B = (4, 5), (5, 5), (10, 5)
    TREE1, TREE2, BUSH = (0, 4), (0, 5), (0, 3)
    BTREE1, BTREE2 = (6, 4), (6, 5)
    RHOUSE, BHOUSE, CRATER, DOCK = (0, 6), (6, 6), (3, 9), (1, 9)

    grid = [
        [W,    W,    W,    W,    W,    W,    DOTS_G, W,    W,    W,    B_TL, B_T,  B_T,  B_TR, W,    W   ],
        [W,    G_TL, G_T,  G_T,  G_TR, W,    W,      W,    W,    W,    B_L,  BTREE1,B_C, B_R,  W,    W   ],
        [W,    G_L,  TREE2,RHOUSE,G_R, W,    W,      W,    W,    W,    B_L,  BHOUSE,BTREE2,B_R,W,    W   ],
        [W,    G_L,  G_C,  DOCK, G_R,  W,    W,      MINI_G,W,   W,    B_BL, B_B,  B_B,  B_BR, W,    W   ],
        [W,    G_BL, G_B,  G_B,  G_BR, W,    W,      W,    W,    W,    W,    W,    W,    W,    W,    W   ],
        [W,    W,    W,    W,    W,    W,    W,      W,    W,    W,    W,    W,    DOTS_G,W,   W,    W   ],
        [W,    W,    MINI_B,W,   W,    G_TL, G_T,    G_T,  G_T,  G_TR, W,    W,    W,    W,    W,    W   ],
        [W,    W,    W,    W,    W,    G_L,  TREE1,  RHOUSE,TREE2,G_R, W,    W,    W,    W,    W,    W   ],
        [W,    W,    W,    W,    W,    G_L,  BUSH,   CRATER,G_C, G_R,  W,    W,    W,    MINI_G,W,   W   ],
        [W,    W,    W,    W,    W,    G_BL, G_B,    G_B,  G_B,  G_BR, W,    W,    W,    W,    W,    W   ],
        [W,    W,    W,    W,    W,    W,    W,      W,    W,    W,    W,    W,    W,    W,    W,    W   ],
        [B_TL, B_T,  B_TR, W,    W,    W,    W,      W,    W,    W,    G_TL, G_T,  G_T,  G_T,  G_TR, W   ],
        [B_L,  BTREE1,B_R, W,    W,    MINI_G,W,     W,    W,    W,    G_L,  TREE2,RHOUSE,TREE1,G_R, W   ],
        [B_L,  BHOUSE,B_R, W,    W,    W,    W,      W,    W,    W,    G_L,  DOCK, G_C,  BUSH, G_R,  W   ],
        [B_BL, B_B,  B_BR, W,    W,    W,    W,      DOTS_G,W,   W,    G_BL, G_B,  G_B,  G_B,  G_BR, W   ],
        [W,    W,    W,    W,    W,    W,    W,      W,    W,    W,    W,    W,    W,    W,    W,    W   ],
    ]

    im = Image.new("P", (256, 256), 0)
    im.putpalette(make_pal(pal))
    px = im.load()

    for gy in range(16):
        for gx in range(16):
            tcx, tcy = grid[gy][gx]
            t = remap_terrain_tile(get_tile(tcx, tcy))
            blit_rgba_to_indexed(t, px, gx * 16, gy * 16, pal, alpha_thresh=128, start_idx=0)

    # Add subtle 16-bit ocean wave sparkles on pure ocean tiles
    for gy in range(16):
        for gx in range(16):
            if grid[gy][gx] == W and ((gx * 7 + gy * 13) % 5 == 0):
                wx = gx * 16 + ((gx * 5 + gy * 3) % 10) + 2
                wy = gy * 16 + ((gx * 3 + gy * 7) % 10) + 3
                px[wx, wy] = 1
                px[wx + 1, wy] = 1
                px[wx + 2, wy] = 1
                if (gx + gy) % 2 == 0:
                    px[wx + 1, wy - 1] = 2

    im.save(ASSETS / "bg_grid.bmp")


def gen_sprites() -> None:
    """
    128x128 16-color indexed SNES OAM sheet (OBJ_SIZE16_L32):
      - Rows 0..1 (y=0..63):  8 chunky 32x32 aircraft from Kenney ships_packed.png
        Tile IDs (row_32 * 64 + col_32 * 4):
          0:  P1 Cyan Twin-Engine Fighter (up)
          4:  P2 Red Heavy Fighter (up)
          8:  Enemy Green Bomber (down)
          12: Enemy Gold Heavy Bomber (down)
          64: Enemy Red Striker (down)
          68: Enemy Cyan Twin-Fuselage (down)
          72: Enemy Gold Scout (down)
          76: Boss Steel Fortress (down)
      - Rows 2..3 (y=64..95): 16x16 OAM sprites from Kenney tiles_packed.png
        Row y=64 (tile IDs 128..142 step 2):
          128: Single yellow laser bolt
          130: Twin yellow laser bolts
          132: Explosion frame 1 (star burst)
          134: Explosion frame 2 (big fiery flash)
          136: Explosion frame 3 (spinning blast)
          138: Explosion frame 4 (spark scatter)
          140: Smoke puff
          142: Blue energy shield
        Row y=80 (tile IDs 160..174 step 2):
          160: Depleted shield outline
          162: DIT single missile pod
          164: DAH twin missile pod
          166: Target lock-on reticle
          168: Medkit icon
          170: Power-up 'P' badge (combo crown)
          172: 2P split-screen steel/amber radar divider rail
          174: Menu cursor flame arrow (pointing right)
    """
    ships = Image.open(KENNEY / "ships_packed.png").convert("RGBA")
    tiles = Image.open(KENNEY / "tiles_packed.png").convert("RGBA")

    def get_ship(cx: int, cy: int, flip_down: bool = False) -> Image.Image:
        s = ships.crop((cx * 32, cy * 32, (cx + 1) * 32, (cy + 1) * 32))
        return s.rotate(180) if flip_down else s

    def get_tile(cx: int, cy: int, rotate: int = 0) -> Image.Image:
        t = tiles.crop((cx * 16, cy * 16, (cx + 1) * 16, (cy + 1) * 16))
        return t.rotate(rotate) if rotate else t

    # Rich 16-color sprite palette covering cyan/red/green/gold/steel aircraft + fiery explosions
    pal = [
        (0, 0, 0),        # 0: transparent
        (40, 48, 64),     # 1: dark outline navy-slate (Kenney's signature outline)
        (112, 128, 152),  # 2: steel mid grey
        (184, 192, 208),  # 3: steel bright silver
        (248, 248, 248),  # 4: pure white specular
        (24, 168, 232),   # 5: cyan fighter body
        (80, 224, 248),   # 6: cyan bright wing highlight
        (232, 72, 40),    # 7: crimson red fighter body
        (248, 128, 64),   # 8: orange-red highlight / fire
        (160, 208, 48),   # 9: lime-green bomber body
        (104, 152, 40),   # 10: olive-green bomber shadow
        (248, 184, 24),   # 11: gold bomber / laser core
        (248, 232, 88),   # 12: bright yellow explosion / laser glow
        (192, 120, 16),   # 13: dark gold / amber shadow
        (16, 104, 168),   # 14: deep blue shield shadow
        (152, 40, 24),    # 15: deep crimson shadow
    ]

    im = Image.new("P", (128, 128), 0)
    im.putpalette(make_pal(pal))
    px = im.load()

    # 8x 32x32 aircraft sprites (rows 0..1)
    plane_defs = [
        (0, 0, get_ship(0, 0, flip_down=False)),  # 0:  P1 Cyan Twin-Engine Fighter
        (1, 0, get_ship(1, 0, flip_down=False)),  # 4:  P2 Red Heavy Fighter
        (2, 0, get_ship(2, 0, flip_down=True)),   # 8:  Enemy Green Bomber
        (3, 0, get_ship(3, 0, flip_down=True)),   # 12: Enemy Gold Heavy Bomber
        (0, 1, get_ship(1, 2, flip_down=True)),   # 64: Enemy Red Striker
        (1, 1, get_ship(0, 2, flip_down=True)),   # 68: Enemy Cyan Twin-Fuselage
        (2, 1, get_ship(3, 1, flip_down=True)),   # 72: Enemy Gold Scout
        (3, 1, get_ship(2, 3, flip_down=True)),   # 76: Boss Steel Fortress
    ]
    for col, row, sprite in plane_defs:
        blit_rgba_to_indexed(sprite, px, col * 32, row * 32, pal, alpha_thresh=128, start_idx=1)

    # Row y=64 (16x16 small sprites: tiles 128..142)
    row2_defs = [
        (0, get_tile(0, 0)),  # 128: Single laser bolt
        (1, get_tile(1, 0)),  # 130: Twin laser bolts
        (2, get_tile(4, 0)),  # 132: Explosion 1
        (3, get_tile(5, 0)),  # 134: Explosion 2
        (4, get_tile(6, 0)),  # 136: Explosion 3
        (5, get_tile(7, 0)),  # 138: Explosion 4
        (6, get_tile(8, 0)),  # 140: Smoke puff
        (7, get_tile(2, 2)),  # 142: Blue energy shield
    ]
    for col, tile_im in row2_defs:
        blit_rgba_to_indexed(tile_im, px, col * 16, 64, pal, alpha_thresh=128, start_idx=1)

    # Row y=80 (16x16 small sprites: tiles 160..174)
    # 160: Depleted shield (dark steel version of shield)
    sh = get_tile(2, 2)
    shp = sh.load()
    for y in range(16):
        for x in range(16):
            r, g, b, a = shp[x, y]
            if a >= 128:
                px[0 * 16 + x, 80 + y] = 1 if (r < 80 and g < 80) else 2

    row3_defs = [
        (1, get_tile(0, 1)),              # 162: DIT single missile pod
        (2, get_tile(1, 1)),              # 164: DAH twin missile pod
        (3, get_tile(3, 2)),              # 166: Target lock-on reticle
        (4, get_tile(0, 2)),              # 168: Medkit icon
        (5, get_tile(1, 2)),              # 170: Power-up 'P' badge
        (7, get_tile(3, 0, rotate=-90)),  # 174: Menu cursor arrow pointing right
    ]
    for col, tile_im in row3_defs:
        blit_rgba_to_indexed(tile_im, px, col * 16, 80, pal, alpha_thresh=128, start_idx=1)

    # 172 (col 6, y=80): Crisp shaded steel & amber radar divider rail for 2P split screen
    dx0, dy0 = 6 * 16, 80
    for y in range(16):
        px[dx0 + 5, dy0 + y] = 1
        px[dx0 + 6, dy0 + y] = 2
        px[dx0 + 7, dy0 + y] = 11 if (y % 4 < 2) else 3
        px[dx0 + 8, dy0 + y] = 12 if (y % 4 < 2) else 2
        px[dx0 + 9, dy0 + y] = 1

    im.save(ASSETS / "sprites.bmp")


def render_preview() -> None:
    """Render a 256x224 pixel-exact preview of 2P split-screen gameplay to /tmp/snes_preview.png."""
    bg = Image.open(ASSETS / "bg_grid.bmp").convert("RGBA")
    spr = Image.open(ASSETS / "sprites.bmp").convert("RGBA")
    # Make palette index 0 transparent on sprites
    spr_p = Image.open(ASSETS / "sprites.bmp")
    sp_idx = spr_p.load()
    sp_rgba = spr.load()
    for y in range(spr.height):
        for x in range(spr.width):
            if sp_idx[x, y] == 0:
                sp_rgba[x, y] = (0, 0, 0, 0)

    canvas = bg.crop((0, 0, 256, 224)).copy()

    def blit_32(col: int, row: int, x: int, y: int) -> None:
        tile = spr.crop((col * 32, row * 32, (col + 1) * 32, (row + 1) * 32))
        canvas.alpha_composite(tile, (x, y))

    def blit_16(col: int, row: int, x: int, y: int) -> None:
        tile = spr.crop((col * 16, row * 16, (col + 1) * 16, (row + 1) * 16))
        canvas.alpha_composite(tile, (x, y))

    # Divider rail
    for y in range(0, 224, 16):
        blit_16(6, 5, 120, y)

    # P1 & P2 fighters at bottom
    blit_32(0, 0, 44, 152)   # P1 Cyan Fighter
    blit_32(1, 0, 178, 152)  # P2 Red Fighter

    # Enemy bombers descending
    blit_32(2, 0, 12, 44)    # Green bomber
    blit_32(3, 0, 68, 86)    # Gold bomber
    blit_32(0, 1, 148, 52)   # Red striker
    blit_32(3, 1, 198, 96)   # Steel fortress

    # Twin laser + fiery explosion + reticle + shields
    blit_16(1, 4, 52, 124)   # Twin laser
    blit_16(3, 4, 76, 94)    # Explosion 2
    blit_16(3, 5, 76, 94)    # Lock-on reticle
    for i in range(3):
        blit_16(7, 4, 4 + i * 16, 14)
        blit_16(7, 4, 140 + i * 16, 14)

    canvas.resize((512, 448), Image.NEAREST).save("/tmp/snes_preview.png")


if __name__ == "__main__":
    gen_arcade_font()
    gen_bg_world()
    gen_sprites()
    render_preview()
    print("Generated SNES Shmup assets: arcade_font.bmp, bg_grid.bmp, sprites.bmp + /tmp/snes_preview.png")
