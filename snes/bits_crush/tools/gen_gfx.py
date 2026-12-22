#!/usr/bin/env python3
"""
Generate 16-bit SNES pixel art assets for Bits Crush:
  1. assets/arcade_font.bmp  (768x8, 16-color indexed: dark space backdrop + crisp ice-white glyphs with shadow)
  2. assets/bg_grid.bmp      (256x256, 16-color indexed: seamless scrolling synthwave cyber-grid + starfield)
  3. assets/sprites.bmp      (128x32, 16-color indexed: 16x16 hardware OAM sprites for packet pills, shields,
                              DIT/DAH pads, laser bolt, 3-frame explosion, divider rail, cursor, crown)
"""
import math
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"


def make_pal(colors: list[tuple[int, int, int]]) -> list[int]:
    flat = []
    for r, g, b in colors[:16]:
        flat.extend([r, g, b])
    while len(flat) < 256 * 3:
        flat.extend([0, 0, 0])
    return flat


def gen_arcade_font() -> None:
    src = Image.open(ASSETS / "pvsneslibfont.bmp").convert("P")
    w, h = src.size
    sp = src.load()

    out = Image.new("P", (w, h), 0)
    # Index 0 = deep space indigo (SNES CGRAM 0 backdrop + transparent on BG0)
    # Index 1 = crisp ice-white glyph foreground
    # Index 2 = deep dark-purple drop shadow for contrast over gold cards
    pal = [
        (8, 4, 24),       # 0: deep cosmos indigo (backdrop)
        (244, 252, 255),  # 1: bright ice white
        (16, 8, 48),      # 2: drop shadow
        (255, 216, 64),   # 3: gold
    ]
    out.putpalette(make_pal(pal))
    op = out.load()

    # Copy glyphs and add 1px bottom-right shadow inside each 8x8 tile
    for tile in range(w // 8):
        tx = tile * 8
        for y in range(8):
            for x in range(8):
                if sp[tx + x, y] != 0:
                    op[tx + x, y] = 1
                    if x + 1 < 8 and y + 1 < 8 and sp[tx + x + 1, y + 1] == 0:
                        op[tx + x + 1, y + 1] = 2

    out.save(ASSETS / "arcade_font.bmp")


def gen_bg_grid() -> None:
    """256x256 seamless scrolling synthwave neon grid + twinkling stars."""
    w, h = 256, 256
    im = Image.new("P", (w, h), 0)
    pal = [
        (8, 4, 24),       # 0: deep cosmos indigo
        (14, 7, 38),      # 1: dark violet band
        (22, 11, 56),     # 2: mid-dark purple
        (36, 20, 88),     # 3: grid outer glow
        (56, 32, 136),    # 4: grid core indigo
        (92, 52, 208),    # 5: bright violet grid highlight
        (152, 56, 224),   # 6: neon purple accent
        (232, 48, 168),   # 7: hot magenta node
        (24, 128, 176),   # 8: dim cyan glow
        (40, 224, 248),   # 9: electric cyan node / star
        (168, 244, 255),  # 10: bright ice-cyan star core
        (255, 255, 255),  # 11: pure white sparkle
        (104, 88, 168),   # 12: distant lavender star
        (48, 24, 108),    # 13: subtle horizon band
        (28, 14, 68),     # 14: subtle scanline
        (255, 208, 64),   # 15: warm gold distant star
    ]
    im.putpalette(make_pal(pal))
    px = im.load()

    # Subtle vertical-tiling cosmic nebula wave
    for y in range(h):
        band = math.sin(2.0 * math.pi * y / 128.0)
        for x in range(w):
            v = band * 0.5 + math.sin(2.0 * math.pi * x / 256.0) * 0.5
            if v > 0.45:
                px[x, y] = 2
            elif v > 0.0:
                px[x, y] = 1
            else:
                px[x, y] = 0

    # Neon synthwave grid (32x32 spacing, seamless 256x256)
    for y in range(h):
        gy = y % 32
        for x in range(w):
            gx = x % 32
            on_v = (gx == 0)
            on_h = (gy == 0)
            near_v = (gx == 1 or gx == 31)
            near_h = (gy == 1 or gy == 31)
            if on_v and on_h:
                px[x, y] = 9 if ((x // 32 + y // 32) % 2 == 0) else 7
            elif on_v or on_h:
                px[x, y] = 5 if (x % 64 == 0 or y % 64 == 0) else 4
            elif near_v or near_h:
                if px[x, y] < 3:
                    px[x, y] = 3

    # Deterministic pixel starfield (twinkling cyan, lavender, gold, white sparkles)
    rng = 0xBEEF
    for _ in range(95):
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        sx = (rng >> 8) % w
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        sy = (rng >> 8) % h
        rng = (rng * 1103515245 + 12345) & 0x7FFFFFFF
        kind = (rng >> 12) % 10
        if kind < 5:
            px[sx, sy] = 12
        elif kind < 8:
            px[sx, sy] = 9
        elif kind == 8:
            px[sx, sy] = 15
        else:
            # 4-point 16-bit sparkle
            px[sx, sy] = 11
            for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                px[(sx + dx) % w, (sy + dy) % h] = 10

    im.save(ASSETS / "bg_grid.bmp")


def gen_sprites() -> None:
    """128x32 16-color indexed BMP containing 16 (16x16) hardware OAM sprites."""
    w, h = 128, 32
    im = Image.new("P", (w, h), 0)
    pal = [
        (0, 0, 0),        # 0: transparent
        (16, 10, 44),     # 1: dark midnight card interior
        (36, 22, 84),     # 2: card inner shade
        (140, 68, 8),     # 3: gold dark shadow
        (224, 148, 24),   # 4: gold mid body
        (255, 212, 56),   # 5: bright gold highlight
        (255, 248, 168),  # 6: gold specular cream
        (0, 104, 168),    # 7: cyan dark shadow
        (24, 200, 244),   # 8: electric cyan body
        (160, 248, 255),  # 9: cyan specular highlight
        (144, 12, 88),    # 10: magenta dark shadow
        (244, 40, 160),   # 11: hot magenta body
        (255, 168, 224),  # 12: magenta highlight
        (224, 40, 32),    # 13: plasma red
        (255, 128, 32),   # 14: fiery orange
        (255, 255, 255),  # 15: pure white
    ]
    im.putpalette(make_pal(pal))
    px = im.load()

    def put(tx: int, ty: int, x: int, y: int, c: int) -> None:
        if 0 <= x < 16 and 0 <= y < 16:
            px[tx * 16 + x, ty * 16 + y] = c

    # --- Tile (0,0), (1,0), (2,0): Glowing 3D Gold Packet Card (Left, Mid, Right) ---
    for part in range(3):
        for y in range(1, 15):
            for x in range(16):
                # Rounded corners on left (part 0) and right (part 2)
                if part == 0 and x < 3:
                    if (y in (1, 14) and x < 3) or (y in (2, 13) and x < 2) or (y in (3, 12) and x < 1):
                        continue
                if part == 2 and x > 12:
                    if (y in (1, 14) and x > 12) or (y in (2, 13) and x > 13) or (y in (3, 12) and x > 14):
                        continue
                # Border vs interior
                is_top = (y == 1)
                is_top2 = (y == 2)
                is_bot = (y == 14)
                is_bot2 = (y == 13)
                is_left = (part == 0 and x in (0, 1) and 4 <= y <= 11) or (part == 0 and ((y == 2 and x == 2) or (y == 3 and x == 1) or (y == 12 and x == 1) or (y == 13 and x == 2)))
                is_right = (part == 2 and x in (14, 15) and 4 <= y <= 11) or (part == 2 and ((y == 2 and x == 13) or (y == 3 and x == 14) or (y == 12 and x == 14) or (y == 13 and x == 13)))
                if is_top:
                    c = 6
                elif is_top2:
                    c = 5
                elif is_bot:
                    c = 3
                elif is_bot2:
                    c = 4
                elif is_left:
                    c = 5 if y < 8 else 4
                elif is_right:
                    c = 4 if y < 8 else 3
                else:
                    c = 2 if y in (3, 4) else 1
                put(part, 0, x, y, c)
        # Subtle glowing cyan signal pips along bottom rim
        if part == 1:
            for pip_x in (3, 7, 11):
                put(part, 0, pip_x, 12, 8)
                put(part, 0, pip_x + 1, 12, 9)

    # --- Tile (3,0): 3D Cyan Energy Shield ---
    for y in range(1, 15):
        half_w = 6 if y < 8 else max(1, 6 - (y - 7))
        for x in range(8 - half_w, 8 + half_w):
            if y == 1 or x == 8 - half_w:
                c = 9
            elif x == 8 + half_w - 1 or y >= 13:
                c = 7
            elif y <= 4 and x < 8:
                c = 15 if (x == 5 and y == 3) else 9
            else:
                c = 8
            put(3, 0, x, y, c)

    # --- Tile (4,0): Depleted Shield Outline ---
    for y in range(1, 15):
        half_w = 6 if y < 8 else max(1, 6 - (y - 7))
        for x in range(8 - half_w, 8 + half_w):
            if y == 1 or x == 8 - half_w or x == 8 + half_w - 1 or y == 14:
                put(4, 0, x, y, 2)
            else:
                put(4, 0, x, y, 1)

    # --- Tile (5,0): Glowing Cyan DIT Pad (dot) ---
    for y in range(2, 14):
        for x in range(1, 15):
            if (x in (1, 14) and y in (2, 13)):
                continue
            if y == 2 or x == 1:
                c = 9
            elif y == 13 or x == 14:
                c = 7
            else:
                c = 8
            put(5, 0, x, y, c)
    # Bright white dot in center
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if dx * dx + dy * dy <= 5:
                put(5, 0, 8 + dx, 8 + dy, 15)

    # --- Tile (6,0): Glowing Hot-Magenta DAH Pad (dash) ---
    for y in range(2, 14):
        for x in range(1, 15):
            if (x in (1, 14) and y in (2, 13)):
                continue
            if y == 2 or x == 1:
                c = 12
            elif y == 13 or x == 14:
                c = 10
            else:
                c = 11
            put(6, 0, x, y, c)
    # Bright white dash in center
    for y in range(7, 10):
        for x in range(4, 12):
            put(6, 0, x, y, 15)

    # --- Tile (7,0): Neon Gold Menu Cursor Chevron ---
    for y in range(2, 14):
        dist = abs(y - 8)
        tip = 13 - dist
        tail = 3 + dist // 2
        for x in range(tail, tip + 1):
            c = 15 if x == tip else (6 if y < 8 else (5 if x > tail + 1 else 4))
            put(7, 0, x, y, c)

    # --- Tile (0,1): Plasma Laser Bolt ---
    for y in range(0, 16):
        for x in range(5, 11):
            if x in (7, 8):
                c = 15
            elif x in (6, 9):
                c = 9
            else:
                c = 8 if y % 2 == 0 else 11
            put(0, 1, x, y, c)

    # --- Tile (1,1): Explosion Frame 1 (tight bright starburst) ---
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5)
            if d < 2.8:
                put(1, 1, x, y, 15)
            elif d < 4.8:
                put(1, 1, x, y, 6)
            elif d < 6.4 and ((x + y) % 2 == 0):
                put(1, 1, x, y, 5)

    # --- Tile (2,1): Explosion Frame 2 (expanding neon cyan/magenta ring) ---
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5)
            if 5.0 <= d <= 7.2:
                put(2, 1, x, y, 9 if (x + y) % 2 == 0 else 11)
            elif 3.0 <= d < 5.0:
                put(2, 1, x, y, 6)
            elif d < 2.0:
                put(2, 1, x, y, 15)

    # --- Tile (3,1): Explosion Frame 3 (scattering sparks) ---
    sparks = [(2, 3, 9), (13, 2, 6), (1, 11, 11), (14, 12, 9), (7, 1, 15), (8, 14, 5), (3, 7, 12), (12, 8, 8)]
    for sx, sy, c in sparks:
        put(3, 1, sx, sy, c)
        put(3, 1, sx + 1, sy, c)

    # --- Tile (4,1): 2P Center Neon Divider Rail ---
    for y in range(16):
        put(4, 1, 6, y, 7)
        put(4, 1, 7, y, 8 if y % 4 != 0 else 15)
        put(4, 1, 8, y, 9 if y % 4 == 0 else 8)
        put(4, 1, 9, y, 10)

    # --- Tile (5,1): Golden Combo Crown ---
    crown_pts = [
        (2, 4), (3, 5), (4, 7), (5, 7), (6, 5), (7, 3), (8, 3), (9, 5), (10, 7), (11, 7), (12, 5), (13, 4)
    ]
    for x, top_y in crown_pts:
        for y in range(top_y, 13):
            c = 6 if y == top_y else (5 if y < 10 else (4 if y < 12 else 3))
            put(5, 1, x, y, c)
    put(5, 1, 7, 9, 9)
    put(5, 1, 8, 9, 9)

    # --- Tile (6,1): Shield Hit Red/Orange Burst ---
    for y in range(16):
        for x in range(16):
            d = math.hypot(x - 7.5, y - 7.5)
            if d < 2.5:
                put(6, 1, x, y, 15)
            elif d < 5.0:
                put(6, 1, x, y, 14)
            elif d < 7.2 and (abs(x - 7.5) < 2.2 or abs(y - 7.5) < 2.2 or abs(abs(x - 7.5) - abs(y - 7.5)) < 1.8):
                put(6, 1, x, y, 13)

    # --- Tile (7,1): Title Sparkle ---
    for d in range(-6, 7):
        c = 15 if abs(d) <= 1 else (9 if abs(d) <= 3 else 8)
        put(7, 1, 8 + d, 8, c)
        put(7, 1, 8, 8 + d, c)
    for dx in (-2, 2):
        for dy in (-2, 2):
            put(7, 1, 8 + dx, 8 + dy, 6)

    im.save(ASSETS / "sprites.bmp")


def main() -> None:
    gen_arcade_font()
    gen_bg_grid()
    gen_sprites()
    print("Generated 16-bit SNES graphics assets:")
    for name in ("arcade_font.bmp", "bg_grid.bmp", "sprites.bmp"):
        p = ASSETS / name
        print(f"  {name}: {p.stat().st_size} bytes")


if __name__ == "__main__":
    main()
