"""Paint the dock scene: a man fishing from the end of a small dock on a quiet lake, at five times of day.

Usage: python3 tools/dock_scene.py [--mock]

Writes into scripture/scene/: bg-<phase>.png (the landscape and its mirror image in the water), fg-<phase>.png (the dark
foreground frame), pieces-<phase>.png (an atlas of the moving pieces), wear-<phase>.png (the man in layers, with all the clothes he
can win), wear-thumbs.png (each prize by itself), and scene.json plus scene-data.js (where everything goes).
With --mock it then composes frames from those files the way the app does and writes enlarged previews to the system's temporary folder.

The art direction is DOCK-ART-NOTES.md. Shapes are painted once as maps of tone names and coloured per phase. Every random
choice comes from a fixed seed, so the output never changes between runs.
"""

import json
import math
import random
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

W, H = 220, 156  # art pixels
WATERLINE = 104  # first row of water; row r above it is mirrored onto row 2 * WATERLINE - 1 - r
SAFE = (16, 204)  # the columns a 375-wide phone shows
PHASES = ('dawn', 'day', 'golden', 'dusk', 'night')
OUT = Path(__file__).parent.parent / 'scripture' / 'scene'
MOCKS = Path(tempfile.gettempdir())

LIGHT_X = 162  # column of the sun or moon, and of its light on the water
DECK = 97  # top row of the dock's deck
DOCK_END = 100  # last column of the deck
LAMP_X, LAMP_TOP = 62, 73  # the lamp post
FLOAT_X = 150  # column of the fishing float

# ---------- colour ----------

# Sky bands, top to bottom: {band number: colour}; the bands in between are blended from their neighbours.
SKY = {
    'dawn': {0: '#8e9bb9', 3: '#a5abc6', 6: '#bdbcd2', 9: '#d6cfdb', 11: '#e6dcdc'},
    'day': {0: '#9dbfc4', 3: '#b3cfcd', 6: '#cadcd3', 9: '#dde8d9', 11: '#e8eedd'},
    'golden': {0: '#b79a78', 3: '#cfab70', 6: '#e4bb6c', 9: '#f3ce7e', 11: '#fadf9c'},
    'dusk': {0: '#4d5477', 4: '#827095', 7: '#c28f9b', 8: '#ef9a7c', 9: '#d7a096', 10: '#b48f9c', 11: '#9c8499'},
    'night': {0: '#1c2247', 3: '#212950', 6: '#28325b', 9: '#303c67', 11: '#384570'},
}

# The sun or moon: (row, radius, colour, [(halo radius, halo strength), ...]). Dusk has neither: the sun has just set.
DISC = {
    'dawn': (63, 4.5, '#ffe6bd', [(12, 0.16), (8, 0.3)]),
    'day': (20, 3.5, '#f6f5e6', [(7, 0.2)]),
    'golden': (60, 5.3, '#fff7d6', [(15, 0.22), (9, 0.4)]),
    'dusk': None,
    'night': (24, 3.4, '#e9edf5', [(5.5, 0.12)]),
}

# Flat tones of every layer.     dawn       day        golden     dusk       night
TONES = {
    'cloud':       ('#d9d2de', '#e3ece2', '#fbe3a5', '#d99a94', '#2c3660'),
    'cloud_shade': ('#c5c3d6', '#cfdfd8', '#e2b47c', '#a87f9a', '#262f57'),
    'far_lit':     ('#bcbfd4', '#b5cdc9', '#e0b68a', '#8c84a2', '#434f7c'),
    'far_shade':   ('#b0b5ce', '#a5c1c1', '#c79c8c', '#7c7798', '#384471'),
    'haze':        ('#a9afca', '#9ab9b6', '#bd9186', '#746f90', '#2f3a66'),
    'mid_lit':     ('#98a3bd', '#94b29c', '#a67c70', '#5f7783', '#2c365d'),
    'mid':         ('#8794b1', '#7fa08f', '#8b666a', '#4d6572', '#232c50'),
    'mid_shade':   ('#7886a5', '#6c8e83', '#745565', '#405663', '#1c2444'),
    'mist':        ('#ebe7ea', '#edf1e6', '#f6dda6', '#bfb1c4', '#6877a8'),
    'shore_lit':   ('#7a86a0', '#6d8c78', '#7a5a55', '#456570', '#212949'),
    'shore':       ('#66738f', '#56766a', '#59434d', '#34505b', '#181f3c'),
    'shore_shade': ('#57637f', '#466459', '#463541', '#29414c', '#131932'),
    'tree_lit':    ('#8c93a8', '#ecc463', '#b98b58', '#5c7478', '#2a3252'),
    'tree':        ('#7a829b', '#d6a443', '#76564f', '#45606a', '#1d2542'),
    'tree_shade':  ('#6a7390', '#b08433', '#5c4347', '#37505b', '#171e38'),
    'deck':        ('#8b8fa3', '#a39683', '#94735c', '#746f80', '#3d4568'),
    'deck_worn':   ('#7f8398', '#928674', '#84654f', '#676273', '#353c5e'),
    'deck_edge':   ('#5f6379', '#6f6459', '#5e4741', '#4a4759', '#272d4b'),
    'post_lit':    ('#6f7389', '#84776a', '#73574a', '#5a5767', '#303758'),
    'post':        ('#484b63', '#554b43', '#433233', '#353342', '#1c213e'),
    'under':       ('#3b3d54', '#443c37', '#36282c', '#2a2835', '#171b35'),
    'fg_lit':      ('#343d59', '#324b41', '#44313a', '#293543', '#171d3a'),
    'fg':          ('#242b42', '#213430', '#2e222d', '#1b2430', '#10152b'),
    'fg_deep':     ('#1b2137', '#192826', '#231a25', '#141b26', '#0c1022'),
    'rod':         ('#474a60', '#4b3b2e', '#3f2b2a', '#2c2c40', '#7d89b4'),
    'float':       ('#f0b88a', '#dc8a30', '#f8c860', '#ee8c72', '#d9a25c'),
}
STAR, STAR_DIM = '#d3d9ee', '#8a95bd'

# How strongly each of the five mist levels covers what is behind it (levels 1 and 2 are the high wisps, 5 is the foot of the band).
MIST_COVER = {
    'dawn': (0.3, 0.5, 0.72, 0.86, 0.95),
    'day': (0, 0.12, 0.3, 0.5, 0.72),
    'golden': (0, 0.15, 0.35, 0.55, 0.75),
    'dusk': (0, 0.12, 0.3, 0.5, 0.7),
    'night': (0, 0.1, 0.25, 0.4, 0.55),
}

# The mirror image in the water is pulled toward grey by the first amount, then toward the tint by the second.
WATER = {
    'dawn': (0.15, '#8f98b4', 0.24),
    'day': (0.2, '#7fa3a6', 0.26),
    'golden': (0.12, '#96705c', 0.24),
    'dusk': (0.12, '#46546f', 0.26),
    'night': (0.1, '#161d3e', 0.26),
}

# The moving pieces are drawn in these daylight colours, then pulled toward the phase's shadow colour by the amount given.
PIECE_COLOURS = {
    'h': '#a9a57f', 'H': '#85846a', 'j': '#c6c19a', 'k': '#3d3530', 's': '#c99b78', 'S': '#a67c62',  # hat, hat shade, hat lit, hair, skin, skin shade
    'c': '#715540', 'C': '#553f35', 'l': '#a98a6b', 'a': '#93735a', 'A': '#5d4637',  # coat, coat shade, coat lit, sleeve, sleeve shade
    't': '#3f4a4d', 'T': '#323a3e', 'q': '#5a686a', 'b': '#2e2a28',  # trousers, trouser shade, trousers lit, boot
    'd': '#5b6b78', 'D': '#44525f', 'n': '#95a2a8', 'p': '#dfe5e1', 'i': '#b59a5e', 'e': '#4a4a44',  # heron: body, wing, neck, pale head, bill, legs
    'f': '#3a3836', 'g': '#8a9a98', 'G': '#b9c6c2',  # lantern: frame, unlit glass, glint
    'w': '#f1ead6', 'u': '#62757a',  # float: its pale band and the part under water (its tip takes the phase's accent colour)
}
PIECE_SHADOW = {'dawn': ('#5a6384', 0.35), 'day': ('#7fa08f', 0), 'golden': ('#6b4038', 0.3), 'dusk': ('#2e3350', 0.45), 'night': ('#141a36', 0.68)}
# At dusk and night the heron's back and neck take one cool grey-blue, lighter than the dark bank and the water behind it, so its shape
# still reads; its wing is a step darker. (back and neck, wing)
HERON_LIFT = {'dusk': ('#96a1ba', '#727d98'), 'night': ('#6474a0', '#4a5880')}
# At night the edges of the man that face the moon catch a little of it: hat, coat and trousers.
MOON_RIM = {'j': '#66708f', 'l': '#59638a', 'q': '#424e76'}
# Clothes he has won keep more of their own colour in the dark than his plain ones do: how far each hour pulls them toward its shadow.
WEAR_SHADOW = {'dawn': 0.24, 'day': 0, 'golden': 0.2, 'dusk': 0.32, 'night': 0.5}
LANTERN_FLAME, LANTERN_CORE, LANTERN_GLOW = '#ffc45e', '#fff2c0', '#ffcd78'
GLOW_RADII, GLOW_ALPHA = (12.5, 9.5, 6.5, 3.5), (28, 46, 70, 100)  # the glow's four stepped rings, outermost first

# Colours the app draws with: water dashes, sun or moon column, lantern column, fishing line, fireflies; then how strong the pieces' reflections are.
APP = {
    'dawn': ('#f1edee', '#ffe2b4', '#ffd58a', '#7a7f95', '#f4f0b0', 0.35),
    'day': ('#e9f0e6', '#e2ece3', '#ffd27a', '#84938d', '#f3f0a0', 0.35),
    'golden': ('#fbe6b4', '#fff6cf', '#ffd27a', '#8a6850', '#fff2a0', 0.35),
    'dusk': ('#d3b6c2', '#f7a98c', '#ffcf7a', '#4a4a66', '#eaf08a', 0.35),
    'night': ('#6b7bb0', '#d3dcf2', '#ffc76a', '#5f6c9c', '#d8f07a', 0.35),
}


def rgb(colour):
    """'#rrggbb' as an (r, g, b) tuple."""
    return tuple(int(colour[i : i + 2], 16) for i in (1, 3, 5))


def mix(a, b, amount):
    """Colour a pulled toward colour b."""
    return tuple(round(p + (q - p) * amount) for p, q in zip(a, b))


# ---------- drawing helpers ----------


def ridge(points, rng, hold=3):
    """Top row of a land shape at every column: straight runs between (x, row) points, held in short flat steps so the edge is stepped."""
    rows = []
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        rows += [y0 + (y1 - y0) * (x - x0) / (x1 - x0) for x in range(x0, x1)]
    stepped = []
    while len(stepped) < len(rows):
        stepped += [round(rows[len(stepped)])] * rng.randint(1, hold)
    return stepped[: len(rows)]


def thin(points):
    """Pixels of a one-pixel-wide line through the given points, with no doubled corners."""
    dots = []
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(steps + 1):
            dot = (round(x0 + (x1 - x0) * i / steps), round(y0 + (y1 - y0) * i / steps))
            if not dots or dot != dots[-1]:
                dots.append(dot)
    clean = dots[:1]
    for i in range(1, len(dots) - 1):  # a pixel whose neighbours already touch each other is a doubled corner: leave it out
        if abs(clean[-1][0] - dots[i + 1][0]) > 1 or abs(clean[-1][1] - dots[i + 1][1]) > 1:
            clean.append(dots[i])
    return clean + dots[-1:]


def dab(tones, x, y, tone):
    """Set one pixel of a tone map. Shapes run off the picture on purpose, so anything outside it is cut off."""
    if 0 <= x < W and 0 <= y < len(tones):
        tones[y][x] = tone


def spire(tones, cx, base, height, cap, rng, lit, mid, shade):
    """Stamp one conifer into a tone map: a narrow ragged spire standing on row `base`, lit on its right side and shaded on its left."""
    for d in range(height + 1):
        half = min(cap, (d + 1) // 3)
        left, right = max(0, half - (rng.random() < 0.35)), max(0, half - (rng.random() < 0.35))
        for x in range(cx - left, cx + right + 1):
            dab(tones, x, base - height + d, lit if x > cx and x == cx + right else shade if x < cx else mid)


def sprite(rows, colours):
    """An RGBA image from rows of characters: '.' is transparent, every other character is looked up in colours."""
    image = Image.new('RGBA', (len(rows[0]), len(rows)))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != '.':
                image.putpixel((x, y), colours[ch])
    return image


# ---------- the land, painted once as tone names ----------

rng = random.Random(11)

# Sky: flat bands whose edges wander by a row in long runs.
BAND_TOPS = (0, 11, 21, 30, 38, 45, 51, 56, 60, 63, 67, 74)
band = [[0] * W for _ in range(WATERLINE)]
for index, top in enumerate(BAND_TOPS[1:], 1):
    x = 0
    while x < W:
        run, dip = rng.randint(8, 36), rng.randint(0, 1)
        for column in range(x, min(x + run, W)):
            for y in range(top + dip, WATERLINE):
                band[y][column] = index
        x += run

# Long flat clouds, right of centre: (first column, last column, row, tone).
CLOUDS = (
    ((138, 166, 46, 'cloud'), (124, 182, 47, 'cloud'), (132, 174, 48, 'cloud_shade'))
    + ((180, 204, 31, 'cloud'), (170, 214, 32, 'cloud'), (184, 208, 33, 'cloud_shade'))
    + ((194, 219, 55, 'cloud'), (188, 219, 56, 'cloud_shade'))
)
back = [[None] * W for _ in range(WATERLINE)]
for x0, x1, y, tone in CLOUDS:
    for x in range(x0 + rng.randint(0, 3), x1 - rng.randint(0, 3)):
        back[y][x] = tone

# Far range: high on the left, low on the right so the sun and moon have open sky. Two tones.
FAR = [(0, 62), (12, 56), (24, 59), (38, 51), (52, 45), (62, 39), (72, 45), (84, 47), (96, 53), (110, 59)]
FAR += [(120, 55), (132, 62), (144, 68), (154, 65), (166, 71), (178, 69), (190, 63), (202, 66), (214, 59), (220, 60)]
far_top = ridge(FAR, rng, 2)
for x in range(W):
    for y in range(far_top[x], WATERLINE):
        back[y][x] = 'far_shade'
# The light comes from the right. Under each peak a lit facet hangs from the ridge, between the spur below the peak and
# the gully below the next valley.
for i in range(1, len(FAR) - 1):
    if FAR[i][1] < FAR[i - 1][1] and FAR[i][1] <= FAR[i + 1][1]:
        j = i + 1
        while j < len(FAR) - 1 and FAR[j + 1][1] >= FAR[j][1]:
            j += 1
        spur, gully = float(FAR[i][0]), float(FAR[j][0])
        for y in range(FAR[i][1], WATERLINE):
            for x in range(round(spur), round(gully)):
                if y >= far_top[x]:
                    back[y][x] = 'far_lit'
            spur, gully = spur + rng.choice((0, 0.5, 1)), gully - rng.choice((0, 0, 0.5))

# A low hazy ridge between the far range and the mist, right of centre, so the open side still steps back in layers.
HAZE = [(0, 104), (98, 104), (110, 96), (124, 91), (138, 85), (150, 81), (162, 85), (174, 87), (188, 81), (200, 77), (212, 80), (220, 76)]
haze = ridge(HAZE, random.Random(21), 3)
for x in range(W):
    for y in range(haze[x], WATERLINE):
        back[y][x] = 'haze'

# Mid hills: a wooded slope behind the dock that sinks into the mist before it reaches the man, and a smaller one at the right edge.
HILL_LEFT = [(0, 75), (16, 73), (34, 78), (52, 83), (70, 87), (90, 91), (110, 95), (128, 100), (142, 104), (220, 104)]
HILL_RIGHT = [(0, 104), (160, 104), (172, 101), (186, 96), (200, 91), (212, 88), (220, 86)]
hill = [min(a, b) for a, b in zip(ridge(HILL_LEFT, rng), ridge(HILL_RIGHT, rng))]
for x in range(W):
    for y in range(hill[x], WATERLINE):
        back[y][x] = 'mid'
for tier in range(3):  # conifers along the skyline, then two tiers further down the slope in front of them
    x = 3
    while x < W - 3:
        base = hill[x] + 1 + tier * 5 + rng.randint(0, 2)
        if base < WATERLINE:
            height = rng.choice((4, 5, 5, 6, 6, 7, 8, 9, 12)) if tier == 0 else rng.randint(4, 6)
            spire(back, x, base, height, 2 if height > 6 else 1, rng, 'mid_lit', 'mid', 'mid_shade')
        x += rng.randint(2, 4)

# Mist: long lozenges with stepped ends, (first column, last column, top row, bottom row, level). Higher levels cover more.
MIST = (
    ((-20, 240, 99, 103, 5), (-20, 240, 95, 98, 4), (-10, 96, 91, 94, 3), (70, 170, 92, 94, 3), (140, 240, 90, 94, 3))
    + ((10, 130, 87, 90, 2), (150, 240, 86, 89, 2), (50, 190, 79, 83, 1), (-20, 80, 73, 76, 1), (130, 240, 70, 74, 1))
)
mist = [[0] * W for _ in range(WATERLINE)]
for x0, x1, y0, y1, level in MIST:
    for y in range(y0, y1 + 1):
        left, right = x0 + abs(2 * y - y0 - y1) * rng.randint(2, 5), x1 - abs(2 * y - y0 - y1) * rng.randint(2, 5)
        for x in range(max(left, 0), min(right, W)):
            mist[y][x] = max(mist[y][x], level)

# Far shore: a thin spit reaching in from the right, with small spires and one stand of slender accent trees.
front = [[None] * W for _ in range(WATERLINE)]
shore = ridge([(0, 104), (110, 104), (116, 103), (130, 102), (152, 101), (178, 100), (220, 99)], rng, 6)
for x in range(W):
    for y in range(shore[x], WATERLINE):
        front[y][x] = 'shore_shade' if y == WATERLINE - 1 else 'shore'
x = 122
while x < W - 3:
    if not 163 < x < 193:
        spire(front, x, shore[x], rng.randint(3, 8), 1, rng, 'shore_lit', 'shore', 'shore_shade')
    x += rng.randint(2, 5)
for cx, height, girth in ((167, 8, 3), (170, 11, 4), (174, 9, 3), (177, 13, 4), (181, 10, 4), (185, 12, 4), (189, 7, 3)):
    for d in range(height):  # each tree is a spindle: pointed at the top, widest below the middle, narrow at the foot
        width = max(1, round(girth * math.sin(math.pi * ((d + 0.5) / height) ** 0.8)))
        for i in range(width):
            tone = 'tree_lit' if i == width - 1 and d < height * 0.7 else 'tree_shade' if i == 0 and width > 2 else 'tree'
            front[shore[cx] - height + d][cx - width // 2 + i] = tone

# Dock: a thin weathered deck, dark underside, slim posts that go down into the water, one mooring post, the lamp post and its arm.
for x in range(DOCK_END + 1):
    front[DECK][x] = 'deck_worn' if (x // 7) % 3 == 1 else 'deck'
    front[DECK + 1][x] = 'deck_edge'
for x in range(DOCK_END - 1):
    front[DECK + 2][x] = 'under'
for x in (7, 31, 55, 79, 96):
    for y in range(DECK + 2, WATERLINE):
        front[y][x], front[y][x + 1] = 'post', 'post_lit'
for y in range(DECK - 5, DECK):
    front[y][31], front[y][32] = 'post', 'post_lit'
for y in range(LAMP_TOP, DECK):
    front[y][LAMP_X] = 'post'
for x in (87, 88, 89):  # a small creel beside the man
    front[DECK - 3][x], front[DECK - 2][x], front[DECK - 1][x] = 'post_lit', 'post' if x < 89 else 'post_lit', 'post'
for x, y in ((63, 72), (64, 71), (65, 71), (66, 71), (67, 72)):
    front[y][x] = 'post'

# Stars: a sparse scatter of single pixels, and three small crosses in the open sky.
stars = [(rng.randint(0, W - 1), rng.randint(1, 62), rng.choice((STAR, STAR_DIM, STAR_DIM))) for _ in range(46)]
CROSSES = ((122, 13), (198, 42), (140, 36))

# ---------- the foreground frame ----------

rng = random.Random(4)
frame = [[None] * W for _ in range(H)]

# A leaning pine trunk at the far left edge, standing on a low bank in the corner.
for y in range(H):
    centre, half = 1 + (H - y) * 0.085, 2.2 + y * 0.012
    for x in range(round(centre - half), round(centre + half) + 1):
        dab(frame, x, y, 'fg_deep' if x < centre - 0.5 else 'fg_lit' if x == round(centre + half) and (y // 4) % 3 else 'fg')
corner = ridge([(0, 146), (8, 149), (15, 157)], rng)
for x in range(len(corner)):
    for y in range(corner[x], H):
        frame[y][x] = 'fg'

# Boughs reaching in across the top-left corner, and a few bare twigs: (points, thickness at the trunk). They thin to one pixel at the tip.
BOUGHS = (
    ([(10, 20), (26, 18), (40, 21), (56, 22), (70, 26), (82, 31), (91, 38)], 3),
    ([(12, 6), (30, 4), (48, 6), (63, 10)], 2),
    ([(8, 34), (18, 33), (28, 36), (37, 42)], 2),
    ([(46, 23), (50, 27), (54, 28)], 1),
    ([(73, 28), (76, 33)], 1),
    ([(21, 36), (24, 40)], 1),
)
for points, thickness in BOUGHS:
    path = thin(points)
    for i, (x, y) in enumerate(path):
        for k in range(max(1, round(thickness * (1 - i / len(path)) + 0.4))):
            dab(frame, x, y + k, 'fg_deep' if k else 'fg')

# Pads of needles sitting on the boughs: (centre column, underside row, half width, height).
# Each is flat and dark underneath, with a few puffs along the top and a fringe of needle tips.
PADS = ((18, 5, 15, 5), (44, 5, 10, 4), (61, 9, 6, 3), (24, 18, 13, 6), (41, 20, 6, 3), (56, 21, 11, 5))
PADS += ((69, 25, 5, 3), (79, 28, 6, 3), (90, 36, 4, 2), (16, 33, 9, 4), (30, 36, 6, 3), (37, 41, 3, 2))
for cx, cy, half, tall in PADS:
    puffs = [(cx + rng.uniform(-0.8, 0.8) * half, rng.uniform(2.5, 4.5)) for _ in range(max(2, half // 3))]
    for x in range(cx - half, cx + half + 1):
        puff = max(max(0, 1 - ((x - at) / spread) ** 2) ** 0.5 for at, spread in puffs)
        rise = round(tall * (1 - ((x - cx) / (half + 0.5)) ** 2) ** 0.5 * (0.7 + 0.45 * puff))
        for y in range(cy - rise - rng.choice((0, 0, 1, 1, 1, 2)), cy + 1 + (rng.random() < 0.25)):
            dab(frame, x, y, 'fg_deep' if y >= cy else 'fg_lit' if y == cy - rise + 1 and puff > 0.75 and rise > 2 else 'fg')
    for side in (-1, 1):
        dab(frame, cx + side * (half + 1), cy - rng.randint(0, 1), 'fg')

# The bank in the bottom-right corner.
bank = ridge([(0, 157), (138, 157), (150, 152), (160, 147), (170, 142), (180, 138), (192, 133), (205, 128), (220, 124)], rng, 4)
for x in range(W):
    for y in range(bank[x], H):
        frame[y][x] = 'fg_lit' if y == bank[x] and (x // 5) % 2 else 'fg_deep' if y > bank[x] + 8 + (x * 7) % 5 else 'fg'

# Grass along both banks: tufts of short curved blades, kept low where the heron stands.
for x in list(range(2, 14, 3)) + list(range(140, W, 3)):
    for _ in range(rng.randint(1, 3)):
        height, lean, foot = rng.randint(3, 4 if 168 < x < 188 else 9), rng.randint(-3, 3), (corner[x] if x < 15 else bank[x])
        for bx, by in thin([(x, foot), (x + lean * 0.3, foot - height * 0.6), (x + lean, foot - height)]):
            dab(frame, bx, by, 'fg')

# Reeds: one-pixel stems, (column, height, lean, has a seed head, reach of its leaf blade or 0). The gap around x = 178 is where the heron stands.
REEDS = ((149, 9, -2, 0, 0), (153, 14, -3, 0, -6), (157, 19, -2, 1, 0), (161, 12, 1, 0, 5), (165, 22, -4, 0, 0), (168, 13, -2, 1, 0))
REEDS += ((189, 22, 1, 0, 0), (192, 28, -1, 0, 6), (195, 37, -2, 1, 0), (197, 47, -1, 1, 0), (199, 30, 1, 0, 0), (201, 43, -1, 1, -7))
REEDS += ((203, 50, -1, 1, 0), (206, 34, 0, 0, 7), (209, 38, -2, 0, 0), (212, 50, -3, 0, -6), (215, 42, 1, 1, 0), (218, 46, -4, 0, 0))
for x, height, lean, head, reach in REEDS:
    stem = thin([(x, bank[x]), (x + lean * 0.3, bank[x] - height * 0.55), (x + lean, bank[x] - height)])
    for sx, sy in stem:
        dab(frame, sx, sy, 'fg')
    for sy in range(stem[-3][1], stem[-3][1] + 4 * head):
        dab(frame, stem[-3][0], sy, 'fg')
        dab(frame, stem[-3][0] + 1, sy, 'fg')
    if reach:  # a leaf blade that leaves the stem low down and arcs outward
        rise = height * 0.55
        blade = [(x, bank[x] - 2), (x + reach * 0.2, bank[x] - rise * 0.6), (x + reach * 0.6, bank[x] - rise * 0.95), (x + reach, bank[x] - rise)]
        for sx, sy in thin(blade):
            dab(frame, sx, sy, 'fg')

# ---------- the moving pieces, as rows of characters ----------

# The seated man in his three poses, facing right, without the rod. He is one person: head and hat 8 rows, torso 13, upper arm about 5
# pixels, forearm with hand about 7, and the same hips and legs in every pose. Row 0 is the top of his hat when he sits up straight and
# row 22 his seat on the deck. His knees are out past the dock's end; the near shin swings forward, the far one hangs straight behind it,
# and the near boot stops one row above the water. Each pose gives the grip in his hand, the rod's angle at the grip and at the tip
# (degrees above level), then the rows from hat to coat hem.
LEGS = (
    '...CCccccttqqqqq',
    '...TTTtttttttttqq',
    '...TTTTTTtttttttqq',
    '............TTTtttq',
    '............TTTTttq',
    '............TT.Tttq',
    '............TT..Ttq',
    '............bb..Tttq',
    '............bbb.bbbb',
    '................bbbbb',
)
ANGLER = {
    'idle': (
        (15, 14),
        36.87,
        36.87,
        (
            '',
            '........Hhhh',
            '.......Hhhhhj',
            '.......HHHHHH',
            '.....Hhhhhhhhhj',
            '.......kkSSS',
            '.......kkssss',
            '........ksss',
            '.......CcSS',
            '.....CCcccl',
            '....CCccccl',
            '...CCcaaaccl',
            '...CCcaaaccl',
            '...CCcaaaAcl...s',
            '...CCccaaAcl.ass',
            '...CCccaaallaas',
            '....CcccaaaaAA',
            '....CccCAAA',
            '....Cccccl',
            '....Ccccccl',
        ),
    ),
    'bite': (
        (19, 14),
        20,
        -58,
        (
            '',
            '',
            '............Hhhh',
            '...........Hhhhhj',
            '...........HHHHHH',
            '.........Hhhhhhhhhj',
            '...........kkSSS',
            '...........kkssss',
            '............ksss',
            '..........CcSS',
            '.......CCcccl',
            '......CCccccl',
            '.....CCccaaacl',
            '.....CCccaaaAcl....s',
            '....CCcccaaaAcl..ass',
            '....CCccccaaaallaas',
            '....CCcccccaaaaAA',
            '...CCccccccCAAA',
            '...CCccccl',
            '...CCcccccl',
        ),
    ),
    'catch': (
        (15, 6),
        76,
        20,  # bent far enough that the fish under the tip still shows on short phones, which cut the scene to its lower 105 rows
        (
            '.......Hhhh',
            '......Hhhhhj',
            '......HHHHHH',
            '....Hhhhhhhhhj',
            '......kkSSS....s',
            '......kkssss...ss',
            '.......ksss...sss',
            '......CcSS....aal',
            '....CCcccl....aal',
            '...CCccccl...aaaA',
            '..CCccaaccl.aaaA',
            '..CCcaaaallaaaaA',
            '..CCcaaaaaaaaaA',
            '..CCccCaaaaAAA',
            '..CCcccCAAl',
            '..CCcccccl',
            '..CCcccccl',
            '...CCccccl',
            '...CCccccl',
            '...CCcccccl',
        ),
    ),
}
ANGLER_W, ANGLER_H = 58, 62
BODY_X, BODY_Y = 1, 32  # where the body's top-left corner sits inside the angler pieces
ROD_LENGTH = 40

SPRITES, rod_tip, rods = {}, {}, {}
for pose, (hand, grip_angle, tip_angle, body) in ANGLER.items():
    # the rod: a one-pixel line from his hand that bends more and more toward its tip
    x, y = hand
    curve = [(x, y)]
    for i in range(1, ROD_LENGTH * 4 + 1):
        angle = math.radians(grip_angle + (tip_angle - grip_angle) * (i / (ROD_LENGTH * 4)) ** 2)
        x, y = x + math.cos(angle) / 4, y - math.sin(angle) / 4
        curve.append((x, y))
    rod = thin(curve)
    cells = {dot: 'r' for dot in rod} | {(x, y): ch for y, row in enumerate(body + LEGS) for x, ch in enumerate(row) if ch != '.'}
    rod_tip[pose], rods[pose] = rod[-1], rod
    SPRITES[f'angler_{pose}'] = [''.join(cells.get((x - BODY_X, y - BODY_Y), '.') for x in range(ANGLER_W)) for y in range(ANGLER_H)]

SPRITES['heron_stand'] = (
    '............',
    '....DD......',
    'iiippD......',
    '....nn......',
    '....n.......',
    '.....n......',
    '.....n......',
    '.....n......',
    '....nn......',
    '....pdd.....',
    '....pdddd...',
    '....ddDDDd..',
    '.....dDDDDd.',
    '.....ddDDDDd',
    '......dd..d.',
    '......e.e...',
    '......e.e...',
    '......e.e...',
    '......e.e...',
    '......e.e...',
    '......e.e...',
)
SPRITES['heron_look'] = (
    '.....DD.....',
    '....Dppiii..',
    '.....nn.....',
    '.....n......',
    '.....n......',
    '.....n......',
    '.....n......',
    '.....n......',
    '....nn......',
    '....pdd.....',
    '....pdddd...',
    '....ddDDDd..',
    '.....dDDDDd.',
    '.....ddDDDDd',
    '......dd..d.',
    '......e.e...',
    '......e.e...',
    '......e.e...',
    '......e.e...',
    '......e.e...',
    '......e.e...',
)
SPRITES['heron_fly_a'] = (
    '...............d..........',
    '..............dd..........',
    '.............dDd..........',
    '............dDDd..........',
    '...........dDDd...........',
    '..........dDDDd...........',
    '.........ddDDd............',
    'iiippn..dddDdd............',
    '....nnnddddddddd..........',
    '......pddddddddeeeeeeeee..',
    '........dddd..............',
    '..........................',
    '..........................',
    '..........................',
    '..........................',
)
SPRITES['heron_fly_b'] = (
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    '..........................',
    'iiippn....................',
    '....nnnddddddddd..........',
    '......pddddddddeeeeeeeee..',
    '........dDDDDd............',
    '.........dDDDd............',
    '..........dDDd............',
    '...........dDd............',
    '............dd............',
)
SPRITES['lantern_off'] = ('.f.', '.f.', 'fff', 'ggg', 'gGg', 'ggg', 'fff')
SPRITES['lantern_on'] = ('.f.', '.f.', 'fff', 'yyy', 'yYy', 'yyy', 'fff')
# The glow: each pixel holds the number of rings it lies inside, 1 at the rim to 4 at the heart.
GLOW = range(25)
SPRITES['lantern_glow'] = [''.join(str(sum(math.hypot(x - 12, y - 12) <= radius for radius in GLOW_RADII) or '.') for x in GLOW) for y in GLOW]
SPRITES['bobber'] = ('.o.', 'ooo', 'www', 'uuu', '.u.')
SPRITES['bobber_dip'] = ('.o.', 'uuu')
SPRITES['ring_a'] = ('..xxxxx..', 'x.......x', '..xxxxx..')
SPRITES['ring_b'] = ('...xxxxxxxxxxx...', 'xx.............xx', '...xxxxxxxxxxx...')

# Lay the pieces out on shelves, the same in every phase's atlas.
ATLAS_W = 3 * ANGLER_W + 2
boxes = {}
x = y = shelf = 0
for name, rows in SPRITES.items():
    w, h = len(rows[0]), len(rows)
    if x + w > ATLAS_W:
        x, y, shelf = 0, y + shelf + 1, 0
    boxes[name] = {'x': x, 'y': y, 'w': w, 'h': h}
    x, shelf = x + w + 1, max(shelf, h)
ATLAS_H = y + shelf

# Where the app puts each piece (top-left corner, scene pixels).
# The man's far shin (body column 12) hangs just past the deck's end, and his seat (body row 22) rests on the deck.
ANGLER_AT = (DOCK_END + 1 - 12 - BODY_X, DECK - 23 - BODY_Y)
place = {
    'angler': list(ANGLER_AT),
    'lantern': [66, 73],
    'lantern_glow': [55, 65],
    'bobber': [FLOAT_X - 1, WATERLINE - 3],
    'bobber_dip': [FLOAT_X - 1, WATERLINE - 1],
    'heron': [172, 119],
    'rod_tip': {pose: [ANGLER_AT[0] + BODY_X + x, ANGLER_AT[1] + BODY_Y + y] for pose, (x, y) in rod_tip.items()},
    'heron_exit': [40, -16],
}

# ---------- the wardrobe: clothes he can win ----------

# Everything he wears is a layer of its own, so any hat goes with any coat. A layer is {(column, row): (daylight colour, lit?)} in the
# same columns and rows as the poses above; `lit` marks edges that catch the moon at night. The plain look is cut from the poses.
SLOTS = {'hat': 'hHj', 'coat': 'CclaA', 'legs': 'tTq', 'boots': 'b'}
HEAD_AT = {'idle': (0, 0), 'bite': (4, 1), 'catch': (-1, -1)}  # where his head is in each pose, from where it is while he waits
NECK_AT = {'idle': (0, 0), 'bite': (3, 1), 'catch': (-1, -1)}
WEAR_ORDER = ('rod', 'head', 'legs', 'boots', 'coat', 'legs_over', 'neck', 'hat')  # back to front

# Hats, in the waiting pose's columns and rows: palette, first column, first row, rows. Every one covers the crown of his head
# (columns 7 to 11, rows 3 and 4). '3' is the lit tone.
HATS = {
    'hat_straw': ({'1': '#b98f45', '2': '#e2c273', '3': '#f6e2a0', '4': '#b5402f'}, 2, 1, (
        '......2223......',
        '.....222223.....',
        '.....444444.....',
        '.12222222222233.',
        '11............23',
    )),
    'hat_beanie': ({'1': '#1d6469', '2': '#2f9a97', '3': '#62c9bd', '4': '#f3ead2', '5': '#cbbd9c'}, 6, 1, (
        '..44...',
        '..45...',
        '.12223.',
        '1222223',
        '5444444',
    )),
    'hat_flatcap': ({'1': '#4c4f5e', '2': '#7d8294', '3': '#a9afbf', '4': '#363845'}, 6, 2, (
        '.12223....',
        '1222222233',
        '1112224444',
    )),
    'hat_bucket': ({'1': '#7391a6', '2': '#a9c5d3', '3': '#d6e8ee', '4': '#5b7489'}, 4, 1, (
        '...22223...',
        '...12223...',
        '..1444442..',
        '.122222223.',
        '11.......23',
    )),
    'hat_lures': ({'1': '#4a5a30', '2': '#75874a', '3': '#a0b06a', '4': '#f04a3a', '5': '#ffd23e', '6': '#f4f1e4', '7': '#3aa7e0'}, 4, 1, (
        '...22223...',
        '...16224...',
        '..1427562..',
        '.122222223.',
        '11.......25',
        '..........4',
    )),
    'hat_captain': ({'1': '#b9bfcc', '2': '#eef0f2', '3': '#ffffff', '4': '#26315a', '5': '#f3c23c', '6': '#171b2e'}, 5, 1, (
        '.1222223..',
        '1122222233',
        '..444455..',
        '..44466666',
    )),
    'hat_souwester': ({'1': '#b67d12', '2': '#f3b81f', '3': '#ffe268', '4': '#d99a17'}, 2, 1, (
        '......2223...',
        '.....222223..',
        '.....444444..',
        '...2222222233',
        '.12224.......',
        '1224.........',
        '114..........',
    )),
    'hat_trapper': ({'1': '#4f3327', '2': '#7d5138', '3': '#a4714e', '4': '#f0e4c8', '5': '#c5b28e'}, 6, 1, (
        '.12223.',
        '1222223',
        '1222223',
        '5444444',
        '5445...',
        '5445...',
        '.545...',
        '.55....',
    )),
    'hat_gold': ({'1': '#a86f12', '2': '#f0b92a', '3': '#fff2a6', '4': '#6b2f86', '5': '#ffffff'}, 4, 0, (
        '...2..23...',
        '...22223...',
        '...22253...',
        '1..444444.3',
        '12222222233',
        )),
    'hat_cowboy': ({'1': '#5d3a20', '2': '#96643a', '3': '#cf9a62', '4': '#2c1e18'}, 3, 0, (
        '.....22.23....',
        '....1222223...',
        '....1222223...',
        '1...444444...3',
        '12222222222233',
        '..11......22..',
    )),
    'hat_laurel': ({'1': '#3c6a2c', '2': '#6fa342', '3': '#bcdc6c', '4': '#f0c040'}, 5, 2, (
        '...3..2.',
        '..2321.3',
        '.1214212',
        '12......',
        '1.......',
    )),
}

# Coats: the plain coat's five tones, C back shade, c body, l lit front, a sleeve, A sleeve shade; then what is woven into them.
COATS = {
    'coat_flannel_red': {'C': '#7d2027', 'c': '#b8322f', 'l': '#e2604f', 'a': '#cc3f38', 'A': '#8a2429'},
    'coat_flannel_green': {'C': '#214a35', 'c': '#3b7a4c', 'l': '#79b46d', 'a': '#4a8d57', 'A': '#275239'},
    'coat_denim': {'C': '#2d4874', 'c': '#46699f', 'l': '#86a8d3', 'a': '#5b80b6', 'A': '#334f7e'},
    'coat_knit': {'C': '#b7a581', 'c': '#ded1ae', 'l': '#fdf7e3', 'a': '#f1e7cb', 'A': '#b9a884'},
    'coat_vest': {'C': '#5d5a32', 'c': '#8c8547', 'l': '#b9b06b', 'a': '#dfe6ea', 'A': '#98a8b6'},
    'coat_rain': {'C': '#b87c14', 'c': '#eab020', 'l': '#ffe571', 'a': '#f9c936', 'A': '#c38618'},
    'coat_navy': {'C': '#18203f', 'c': '#27355f', 'l': '#5a6da3', 'a': '#34457a', 'A': '#1b2446'},
    'coat_many_colours': {'C': '#6d2a5c', 'c': '#c9433b', 'l': '#ffd867', 'a': '#c9433b', 'A': '#5a2a5a'},
    'coat_parka': {'C': '#9a4519', 'c': '#dc772a', 'l': '#ffb866', 'a': '#ee9140', 'A': '#a8521f'},
    'coat_camel': {'C': '#755433', 'c': '#a67e4e', 'l': '#d8b681', 'a': '#b98f5d', 'A': '#7f5d38'},
}
MANY = ('#d23c36', '#f2a62e', '#f4e7b8', '#2f9f8d', '#3b69c4', '#8a3f9c')


def blend(a, b, amount):
    """mix() for '#rrggbb' colours."""
    return '#%02x%02x%02x' % mix(rgb(a), rgb(b), amount)


def weave(name, ch, x, y):
    """The colour of one coat pixel: its tone, or the check, cable or stripe that crosses it."""
    tone = COATS[name][ch]
    if name.startswith('coat_flannel'):
        dark, thread = ('#3f1720', '#f0b08a') if name.endswith('red') else ('#142c25', '#d8c873')
        crossed = (x % 3 == 0) + (y % 3 == 0)
        return tone if not crossed else blend(tone, dark, 0.38 * crossed) if ch != 'l' or crossed == 1 else thread
    if name == 'coat_knit' and ch in 'ca' and (x % 3 == 0 or x % 3 == 1 and y % 3 == 0):
        return blend(tone, '#a08a62', 0.32)
    if name == 'coat_parka' and ch in 'cal' and y % 4 == 1:  # quilted
        return blend(tone, '#7a3210', 0.34)
    if name == 'coat_camel' and (x * 3 + y * 5) % 7 in (0, 3):  # rough hair, in tufts
        return blend(tone, '#4a321c' if (x + y) % 2 else '#f0d6a4', 0.34)
    if name == 'coat_many_colours':
        stripe = MANY[(y // 2 + (3 if ch in 'aA' else 0)) % 6] if ch != 'l' else MANY[(y // 2 + 1) % 6]
        return blend(stripe, '#2a1840' if ch in 'CA' else '#fff4d0', {'C': 0.45, 'A': 0.4, 'l': 0.25}.get(ch, 0))
    return tone


# What a coat has besides its cloth, in the waiting pose: at the neck (moves with it) and at the hem (his hips never move).
AT_NECK = {
    'coat_denim': {(7, 8): '#d9c9a2', (8, 8): '#f0e4c4', (8, 9): '#d9c9a2', (9, 9): '#f0e4c4', (10, 9): '#f0e4c4', (6, 9): '#d9c9a2', (7, 9): '#d9c9a2'},
    'coat_knit': {(7, 8): '#b7a581', (8, 8): '#ded1ae', (9, 8): '#f1e7cb', (10, 8): '#fdf7e3'},
    'coat_vest': {(9, 9): '#dfe6ea', (10, 9): '#f4f7f8', (9, 8): '#dfe6ea'},
    'coat_rain': {(7, 8): '#c38618', (8, 8): '#eab020', (9, 8): '#f9c936', (6, 8): '#c38618', (5, 8): '#c38618', (4, 8): '#b87c14', (4, 9): '#b87c14', (3, 9): '#b87c14', (3, 10): '#b87c14', (5, 9): '#eab020', (6, 9): '#eab020'},
    'coat_parka': {(6, 7): '#d9cdb4', (7, 7): '#f1e8d3', (5, 8): '#d9cdb4', (6, 8): '#f1e8d3', (7, 8): '#ffffff', (8, 8): '#f1e8d3', (9, 8): '#ffffff', (10, 8): '#fff6e2', (4, 9): '#9a4519', (5, 9): '#dc772a', (4, 10): '#9a4519', (10, 9): '#f1e8d3'},
    'coat_navy': {(6, 7): '#18203f', (6, 8): '#18203f', (7, 8): '#27355f', (8, 8): '#34457a', (9, 8): '#5a6da3', (7, 7): '#27355f'},
}
HEM = {  # rows 20 and 21: a longer coat lies over the top of his thighs
    'coat_rain': ('CCccccacccal', 'CCCCccccccA'),
    'coat_navy': ('CCccccccl', 'CCCCccc'),
    'coat_parka': ('CCcccccl', 'CCCccc'),
    'coat_camel': ('CCccccacccal', 'CCCccccccccl', 'C.CC.cc.c.c'),
    'coat_many_colours': ('CCccccacccal', 'CCCccccccccl', 'CCCCCCcccc'),
}
DOTS = {  # buttons, clasps and pockets on the front of the coat, below the arm and above it, in the waiting pose
    'coat_navy': ('#f3c23c', ((8, 9), (10, 10), (10, 12), (8, 18), (8, 19))),
    'coat_rain': ('#5a4326', ((10, 10), (10, 12), (8, 18))),
    'coat_vest': ('#d9d18e', ((9, 10), (10, 10), (7, 18), (8, 18))),
    'coat_denim': ('#f0a04a', ((9, 11), (9, 18))),
    'coat_parka': ('#5a2a12', ((10, 11), (10, 13), (9, 18))),
    'coat_camel': ('#3d2413', tuple((x, 18) for x in range(4, 13))),
}

NECKS = {  # rows from column 0, row 8 of the waiting pose
    'neck_bandana': ({'1': '#1f4fae', '2': '#3f86ea', '3': '#8fc0ff', '4': '#ffffff'}, 8, (
        '......12243',
        '.....112423',
        '........223',
        '.........2.',
    )),
    'neck_scarf_red': ({'1': '#8d1a22', '2': '#d42c2e', '3': '#ff6a55'}, 8, (
        '......12223',
        '...22112223',
        '.2222.12222',
        '222......23',
        '.2.......23',
        '..........2',
    )),
    'neck_scarf_stripe': ({'1': '#2a7f74', '2': '#45b8a2', '3': '#8fe3cb', '4': '#fbf2d8', '5': '#d8caa4'}, 8, (
        '......14243',
        '...45114243',
        '.2245.14243',
        '542......44',
        '.4.......23',
        '.........44',
    )),
    'neck_bowtie': ({'1': '#5b1f78', '2': '#a045c8', '3': '#e6a4ff'}, 8, (
        '........2..3',
        '........2213',
        '........2..2',
    )),
}
LEGWEAR = {'legs_jeans': {'T': '#22385f', 't': '#3f67a3', 'q': '#86abdf'}, 'legs_waders': {'T': '#4c5229', 't': '#737c40', 'q': '#a8b167'}, 'legs_cord': {'T': '#7a4a22', 't': '#b0713a', 'q': '#dba563'}}
BOOTWEAR = {'boots_red': ('#d22f2c', '#ff7a62', '#8d1a22'), 'boots_brown': ('#8a5228', '#c58a50', '#4d2c18'), 'boots_sandals': ('#d79b70', '#eebb92', '#5f3b1e')}  # leather, lit, sole
RODWEAR = {'rod_bamboo': ('#c4893a', '#6b4518', 4), 'rod_red': ('#e0352f', '#ffd9b8', 9), 'rod_gold': ('#f4bf2c', '#fff6c4', 5), 'rod_staff': ('#96713f', '#6a4c28', 7)}  # shaft, ring, and how often a ring comes

wear = {}  # id -> {pose: {(column, row): (colour, lit)}}
for pose, (hand, grip_angle, tip_angle, body) in ANGLER.items():
    cells = {(x, y): ch for y, row in enumerate(body + LEGS) for x, ch in enumerate(row) if ch != '.'}
    part = {slot: {at: ch for at, ch in cells.items() if ch in chars} for slot, chars in SLOTS.items()}
    hx, hy = HEAD_AT[pose]
    nx, ny = NECK_AT[pose]
    layers = {f'plain_{slot}': {at: (PIECE_COLOURS[ch], ch in 'jlq') for at, ch in chars.items()} for slot, chars in part.items()}
    layers['head'] = {(x + hx, y + hy): (PIECE_COLOURS['k'], False) for y, columns in ((3, range(8, 11)), (4, range(7, 12))) for x in columns}
    layers['head'] |= {at: (PIECE_COLOURS[ch], False) for at, ch in cells.items() if ch in 'ksS'}
    rod = [at for at in rods[pose] if at not in cells]
    layers['plain_rod'] = {at: ('rod', False) for at in rod}
    for name, (shaft, ring, every) in RODWEAR.items():
        layers[name] = {at: (ring if i % every == every - 1 else shaft, False) for i, at in enumerate(rod)}
    tip_x, tip_y = rod[-1]  # a shepherd's staff ends in a crook
    layers['rod_staff'] |= {(tip_x + x, tip_y + y): ('#b98f56', False) for x, y in ((0, -1), (0, -2), (-1, -3), (-2, -4), (-3, -4), (-4, -3), (-4, -2))}
    layers['rod_staff'] |= {(x, y + 1): ('#6a4c28', False) for x, y in rod[: len(rod) * 2 // 3] if (x, y + 1) not in cells and (x, y + 1) not in rod}

    for name, (colours, left, top, rows) in HATS.items():
        layers[name] = {(left + x + hx, top + y + hy): (colours[ch], ch == '3') for y, row in enumerate(rows) for x, ch in enumerate(row) if ch != '.'}
    for name, (colours, top, rows) in NECKS.items():
        layers[name] = {(x + nx, top + y + ny): (colours[ch], ch == '3') for y, row in enumerate(rows) for x, ch in enumerate(row) if ch != '.'}

    for name in COATS:
        coat = dict(part['coat'])
        for y, row in enumerate(HEM.get(name, ())):
            coat |= {(3 + x, 20 + y): ch for x, ch in enumerate(row) if ch != '.'}
        layers[name] = {(x, y): (weave(name, ch, x - (nx if y < 18 else 0), y), ch == 'l') for (x, y), ch in coat.items()}
        layers[name] |= {(x + nx, y + ny): (colour, False) for (x, y), colour in AT_NECK.get(name, {}).items()}
        dot, places = DOTS.get(name, ('', ()))
        for x, y in places:
            at = (x, y) if y > 17 else (x + nx, y + ny)
            if part['coat'].get(at) in ('c', 'l'):
                layers[name][at] = (dot, False)

    for name, colours in LEGWEAR.items():
        layers[name] = {(x, y): (colours['T'] if name == 'legs_cord' and ch == 't' and x % 2 and y > 20 else colours[ch], ch == 'q') for (x, y), ch in part['legs'].items()}
    # Waders come up over the coat, to just under his arm, with a strap down his back.
    layers['legs_waders_over'] = {(x, y): (LEGWEAR['legs_waders']['T' if x < 5 else 'q' if ch == 'l' else 't'], ch == 'l') for (x, y), ch in part['coat'].items() if y > 17 or y == 17 and ch in 'Cc'}
    layers['legs_waders_over'] |= {(3 + x, 20): (LEGWEAR['legs_waders'][ch], ch == 'q') for x, ch in enumerate('TTttttttqqqqq')}
    layers['legs_waders_over'] |= {at: layers['legs_waders'][at] for at in part['legs'] if at[1] in (21, 22)}  # over the hem of a long coat

    for y in range(10 + ny, 17):
        x = min(x for x, row in part['coat'] if row == y)
        while part['coat'][x + 1, y] == 'C':
            x += 1
        layers['legs_waders_over'][x, y] = (LEGWEAR['legs_waders']['q'], False)

    for name, (leather, lit, sole) in BOOTWEAR.items():
        rise = 2 if name == 'boots_red' else 1  # rubber boots come higher up the shin
        shaft = {at for at in part['legs'] if at[1] >= (28 if at[0] > 14 else 27) - rise}
        layers[name] = {at: (leather, False) for at in part['boots'] | dict.fromkeys(shaft)}
        layers[name] |= {(x, y): (sole, False) for x, y in part['boots'] if (x, y + 1) not in part['boots']}
        layers[name] |= {(x, y): (lit, True) for x, y in shaft if (x + 1, y) not in shaft or y == min(sy for sx, sy in shaft if (sx > 14) == (x > 14))}
    layers['boots_sandals'] |= {(x, y): ('#7a4c26', False) for x, y in part['boots'] if (x + y) % 2 and (x, y + 1) in part['boots']}  # his feet, and the straps
    for name, layer in layers.items():
        wear.setdefault(name, {})[pose] = layer

# ---------- each prize by itself, for the Awards screen: 24 x 24, drawn from the front ----------

THUMB = 24
THUMB_HATS = {  # in the colours of HATS
    'hat_straw': (
        '.........2223...........',
        '.......22222333.........',
        '......1222222333........',
        '......1222222333........',
        '......1222222233........',
        '......4444444444........',
        '......4444444444........',
        '..1222222222222222233...',
        '.122222122221222212223..',
        '122111111111111111112233',
        '11....................23',
    ),
    'hat_beanie': (
        '..........44............',
        '.........4445...........',
        '.........4455...........',
        '........122223..........',
        '......1222212223........',
        '.....122212222133.......',
        '.....122222122223.......',
        '....12122221222133......',
        '....12222122221233......',
        '....12212222122223......',
        '....54444444444444......',
        '....54545454545454......',
        '....55454545454544......',
        '....55555555555554......',
    ),
    'hat_flatcap': (
        '.......1222222..........',
        '.....12222222233........',
        '...112212221222333......',
        '..11222122212221233.....',
        '..122212221222122233....',
        '..1112222222222222333...',
        '...11111112222222233333.',
        '........444444444444444.',
        '...........44444444444..',
    ),
    'hat_bucket': (
        '.......2222223..........',
        '......122222233.........',
        '......122222223.........',
        '......122222223.........',
        '.....12222222223........',
        '.....44444444444........',
        '....1222222222223.......',
        '...122222222222233......',
        '..12212212212212223.....',
        '.1222222222222222233....',
        '.1111111111111111112....',
    ),
    'hat_lures': (
        '.......2222223..........',
        '......122222233.........',
        '......122242223.........',
        '......152224223.........',
        '.....12522222733........',
        '.....11441166117........',
        '....1214122622773.......',
        '...122262222262233......',
        '..12221222222122223.....',
        '.1222222222222222233....',
        '.1111111111111111112....',
        '..................5.....',
        '.................544....',
        '..................4.....',
    ),
    'hat_captain': (
        '.....12222222233........',
        '...112222222222333......',
        '..11222222222222333.....',
        '..11222222552222233.....',
        '...112222255222233......',
        '....4444455554444.......',
        '....4444445544444.......',
        '....5555555555555.......',
        '...666666666666666......',
        '..66644666666666666.....',
        '....6666666666666.......',
    ),
    'hat_souwester': (
        '.........22233..........',
        '.......122222333........',
        '......12222422233.......',
        '......12222422223.......',
        '......12222422223.......',
        '......44444444444.......',
        '....1222222222222233....',
        '..12222222222222222233..',
        '.12222211111111111222...',
        '12222211................',
        '12221...................',
        '.111....................',
    ),
    'hat_trapper': (
        '.......1222223..........',
        '.....12222222233........',
        '....1222222222233.......',
        '....1222222222223.......',
        '...544444444444445......',
        '...544545454545445......',
        '...544444444444445......',
        '...544455555555445......',
        '...5445........545......',
        '...5445........545......',
        '...5445........545......',
        '...5545........545......',
        '....555........55.......',
        '.....1..........1.......',
        '.....1..........1.......',
    ),
    'hat_gold': (
        '.......22...233.........',
        '......1222.22233........',
        '......1222222233........',
        '......1222222253........',
        '......1222222555........',
        '......1222222253........',
        '......4444444444........',
        '......4444444444........',
        '.1....1222222233....33..',
        '.122222222222222222233..',
        '..1122222222222222233...',
        '....1111111111111111....',
    ),
}
THUMB_HATS |= {
    'hat_cowboy': (
        '........22...22.........',
        '.......1222.2223........',
        '......12222222223.......',
        '......12222222223.......',
        '......12221222223.......',
        '......12222222233.......',
        '......44444444444.......',
        '......44444444444.......',
        '.2....12222222223....3..',
        '122..12222222222233.233.',
        '1222222222222222222223..',
        '.12222222222222222223...',
        '...1111111111111111.....',
    ),
    'hat_laurel': (
        '.....3...........3......',
        '....32..........23......',
        '....22.3.......3.22.....',
        '..3..123.......321..3...',
        '..32.12..........21.23..',
        '...22.1.3.....3.1..22...',
        '....2132.......2312.....',
        '..3..122.......221..3...',
        '..322.12..3.3..21.223...',
        '...1221.12...21.1221....',
        '.....1122.232.2211......',
        '...33..1122.2211..33....',
        '....222..14441..222.....',
        '.......2221.1222........',
        '.........4...4..........',
    ),
}
THUMB_COAT = (  # a coat laid flat, sleeves out: the plain coat's letters, and n for the lining at the neck
    '........nnnnnn........',
    '.....CccnnnnnncccA....',
    '...CccccCnnnnCccccca..',
    '..aaccccccCncccccllaa.',
    '.aaacccccccCccccclaaaa',
    '.aaaCcccccCccccccaaaaa',
    'aaaACcccccCcccccclAaaa',
    'aaa.CcccccCccccccl.aaa',
    'aaa.CcccccCccccccl.aaa',
    'aaa.CcccccCccccccl.aaa',
    'aaa.CcccccCccccccl.aaa',
    'aaA.CcccccCccccccl.aaa',
    'aaA.CcccccCccccccl.aaa',
    'AAA.CcccccCccccccl.AAA',
    'sss.CcccccCccccccl.sss',
    '....CcccccCccccccl....',
    '....CcccccCccccccl....',
    '....CCCCCCCCCCCCCC....',
)
THUMB_MARKS = {  # buttons, pockets, collars: a colour, and where
    'coat_flannel_red': (('#f4e6cf', ((11, 5), (11, 8), (11, 11), (11, 14))),),
    'coat_flannel_green': (('#f4e6cf', ((11, 5), (11, 8), (11, 11), (11, 14))),),
    'coat_denim': (
        ('#f0e4c4', ((6, 1), (7, 1), (7, 2), (8, 2), (8, 3), (9, 3), (14, 1), (15, 1), (13, 2), (14, 2), (12, 3), (13, 3), (6, 2), (15, 2))),
        ('#2d4874', ((5, 7), (6, 7), (7, 7), (8, 7), (13, 7), (14, 7), (15, 7), (16, 7))),
        ('#f0a04a', ((11, 5), (11, 8), (11, 11), (11, 14), (6, 8), (15, 8))),
    ),
    'coat_vest': (
        ('#5d5a32', ((5, 11), (6, 11), (7, 11), (8, 11), (13, 11), (14, 11), (15, 11), (16, 11), (13, 6), (14, 6), (15, 6))),
        ('#b9b06b', ((5, 12), (6, 12), (7, 12), (8, 12), (13, 12), (14, 12), (15, 12), (16, 12), (13, 7), (14, 7), (15, 7), (5, 13), (6, 13), (7, 13), (8, 13), (13, 13), (14, 13), (15, 13), (16, 13))),
        ('#f04a3a', ((6, 6), (7, 6))),
        ('#ffd23e', ((6, 7),)),
    ),
    'coat_rain': (('#5a4326', ((9, 5), (11, 5), (9, 9), (11, 9), (9, 13), (11, 13))), ('#b87c14', ((5, 12), (6, 12), (7, 12), (14, 12), (15, 12), (16, 12)))),
    'coat_navy': (('#f3c23c', ((8, 6), (12, 6), (8, 9), (12, 9), (8, 12), (12, 12))), ('#5a6da3', ((6, 1), (7, 2), (8, 3), (15, 1), (14, 2), (13, 3), (6, 2), (15, 2), (7, 3), (14, 3)))),
    'coat_parka': (
        ('#ffffff', ((6, 0), (8, 0), (10, 0), (12, 0), (14, 0), (5, 1), (7, 1), (14, 1), (16, 1), (6, 2), (15, 2), (7, 3), (14, 3), (8, 4), (13, 4))),
        ('#e6dac0', ((7, 0), (9, 0), (11, 0), (13, 0), (15, 0), (6, 1), (15, 1), (7, 2), (14, 2), (8, 3), (13, 3))),
        ('#5a2a12', ((9, 7), (10, 7), (11, 7), (12, 7), (9, 11), (10, 11), (11, 11), (12, 11), (9, 15), (10, 15), (11, 15), (12, 15))),
    ),
    'coat_camel': (
        ('#3d2413', tuple((x, 11) for x in range(4, 18)) + tuple((x, 12) for x in range(4, 18) if x % 4)),
        ('#d9a34a', ((10, 11), (11, 11), (10, 12), (11, 12))),
    ),
}
LININGS = {'coat_flannel_red': '#f4e6cf', 'coat_flannel_green': '#f4e6cf', 'coat_denim': '#c9b98f', 'coat_knit': '#cbbb94', 'coat_vest': '#dfe6ea', 'coat_rain': '#8a5c12', 'coat_navy': '#11172e', 'coat_many_colours': '#f4e7b8', 'coat_parka': '#f1e8d3', 'coat_camel': '#5b3e22'}
THUMB_NECKS = {  # in the colours of NECKS
    'neck_bandana': (
        '.11..................22.',
        '..1112222222222222333...',
        '...11224222422242233....',
        '....122222222222223.....',
        '.....1242224222423......',
        '......1222222223........',
        '.......12422243.........',
        '........122223..........',
        '.........1243...........',
        '..........23............',
    ),
    'neck_scarf_red': (
        '......12222223..........',
        '....122222222233........',
        '...1222211122223........',
        '...12221...12223........',
        '...112222222233.........',
        '....1122222233..........',
        '......1222231123........',
        '......122223.1223.......',
        '......122223.12223......',
        '......122223..1223......',
        '......122223..1222......',
        '......122223..1.2.......',
        '......122223............',
        '......122223............',
        '......122223............',
        '......1.2.2.............',
    ),
    'neck_scarf_stripe': (
        '......12442234..........',
        '....122442224433........',
        '...1244211124423........',
        '...54421...12445........',
        '...124422244233.........',
        '....1244224423..........',
        '......1222231123........',
        '......544444.5444.......',
        '......544444.54444......',
        '......122223..1223......',
        '......122223..1222......',
        '......544444..4.4.......',
        '......544444............',
        '......122223............',
        '......122223............',
        '......4.4.4.............',
    ),
}
THUMB_NECKS['neck_bowtie'] = (
    '..222..............223..',
    '..22222..........22233..',
    '..2222222......2222223..',
    '..22322222.2221222322...',
    '..222222221222122222223.',
    '..122222211222112222222.',
    '..122322221222122223222.',
    '..1222221..111..1222222.',
    '..12221..........122222.',
    '..111..............1111.',
)
THUMB_LEGS = (
    '....TttttttttttT....',
    '....Tttttttttttq....',
    '....Tttttttttttq....',
    '....TttttTtttttq....',
    '....TttttTtttttq....',
    '....TttttTTttttq....',
    '....Tttttq.Ttttq....',
    '....Tttttq.Ttttq....',
    '....Ttttq..Ttttq....',
    '....Ttttq..Ttttq....',
    '....Ttttq..Ttttq....',
    '....Ttttq..Ttttq....',
    '....Ttttq..Ttttq....',
    '....Ttttq..Ttttq....',
    '....TTTTT..TTTTT....',
)
THUMB_BOOTS = (  # 1 leather, 2 lit, 3 sole, 4 dark
    '....42222....42222..',
    '....41112....41112..',
    '....41112....41112..',
    '....41112....41112..',
    '....41112....41112..',
    '....41112....41112..',
    '....41112....41112..',
    '....411112...411112.',
    '....41111122.41111122',
    '....411111124111111122',
    '....333333333333333333',
)

thumbs = {}  # id -> {(column, row): colour}
for name in [name for name in wear if name[:5] != 'plain' and name != 'head' and name[-5:] != '_over']:
    kind = name.split('_')[0]
    if kind == 'coat':
        cells = {(x + 1, y + 3): LININGS[name] if ch == 'n' else weave(name, ch, x, y) for y, row in enumerate(THUMB_COAT) for x, ch in enumerate(row) if ch not in '.s'}
        if name == 'coat_navy':  # lifted, so it does not sink into a dark blue page
            cells = {at: blend(colour, '#8ea2e0', 0.32) for at, colour in cells.items()}
        cells |= {(x + 1, y + 3): colour for colour, places in THUMB_MARKS.get(name, ()) for x, y in places}
    elif kind == 'legs':
        cells = {(x + 2, y + 4): blend(LEGWEAR[name][ch], LEGWEAR[name]['T'], 0.6 if name == 'legs_cord' and ch == 't' and x % 2 else 0) for y, row in enumerate(THUMB_LEGS) for x, ch in enumerate(row) if ch != '.'}
        if name == 'legs_waders':  # the bib and its two straps
            cells |= {(x, y): LEGWEAR[name]['q' if x == 16 or y == 1 else 't'] for y in range(1, 5) for x in range(7, 17)} | {(x, y): LEGWEAR[name]['T'] for x, y in ((7, 0), (8, 0), (15, 0), (16, 0), (11, 2), (12, 2), (11, 3), (12, 3))}
        if name == 'legs_jeans':  # orange thread, a pocket on each side, a turned-up hem
            cells |= {at: '#f0a04a' for at in ((8, 6), (9, 7), (15, 7), (16, 6), (12, 6), (12, 7), (12, 8))} | {(x, 17): '#a9c4ea' for x in (*range(6, 11), *range(13, 18))} | {(x, 18): '#86abdf' for x in (*range(6, 11), *range(13, 18))}
    elif name == 'boots_sandals':  # a pair seen from above, straps and all
        rows = ('..2222..', '.233332.', '23333332', '21133112', '13113113', '23311332', '21133112', '11333311', '.233332.', '.233332.', '.111111.', '.233332.', '.233332.', '.233332.', '.233332.', '..2222..')
        cells = {(x + dx, y + 4): {'1': '#6b3f1e', '2': '#9a6a3a', '3': '#dcae74'}[ch] for dx in (3, 13) for y, row in enumerate(rows) for x, ch in enumerate(row) if ch != '.'}
    elif kind == 'boots':
        leather, lit, sole = BOOTWEAR[name]
        short = 3 if name == 'boots_brown' else 0
        cells = {(x, y + 7): (leather, lit, sole, blend(leather, '#1a1420', 0.35))[int(ch) - 1] for y, row in enumerate(THUMB_BOOTS) for x, ch in enumerate(row) if ch != '.' and y >= short}
        if short:  # laces
            cells |= {(x, y): '#f0dcb0' for x in (6, 15) for y in (11, 13)}
    elif name == 'rod_staff':
        line = thin([(4, 23), (13, 8)])
        cells = {at: '#96713f' for at in line} | {(x + 1, y): '#6a4c28' for x, y in line} | {(x - 1, y): '#c79d62' for x, y in line[::2]}
        cells |= {(x, y): '#c79d62' if y < 3 else '#96713f' for x, y in ((14, 7), (15, 6), (15, 5), (16, 5), (16, 4), (16, 3), (15, 2), (14, 1), (13, 1), (12, 1), (11, 1), (10, 2), (9, 3), (9, 4), (9, 5), (10, 6))} | {(x, y): '#6a4c28' for x, y in ((17, 4), (17, 3), (16, 2), (15, 3), (14, 2), (13, 2), (12, 2), (11, 2), (10, 3), (10, 4), (10, 5), (16, 6), (15, 7))}
    elif kind == 'rod':
        shaft, ring, every = RODWEAR[name]
        line = thin([(3, 21), (12, 10), (21, 2)])
        cells = {at: ring if i % every == every - 1 else shaft for i, at in enumerate(line)} | {(x + 1, y): blend(shaft, '#2a1a18', 0.4) for x, y in line[:9]}
        cells |= {at: '#5d3a1a' for at in line[:5]} | {(x + 1, y): '#8b5a2b' for x, y in line[:5]} | {(9, 17): '#566c86', (10, 17): '#94b0c2', (9, 18): '#333c57', (10, 18): '#566c86', (8, 17): '#333c57'}
        cells |= {(21, y): '#c9d6dc' for y in range(3, 12)} | {(21, 12): '#ef7d57', (21, 13): '#f4f4f4'}
    else:
        rows, colours = (THUMB_HATS[name], HATS[name][0]) if kind == 'hat' else (THUMB_NECKS[name], NECKS[name][0])
        down = (THUMB - len(rows)) // 2
        cells = {(x, y + down): colours[ch] for y, row in enumerate(rows) for x, ch in enumerate(row) if ch != '.'}
    thumbs[name] = cells

# Lay the layers out on one sheet, the same in every phase. Layers that look alike in several poses are stored once.
SHEET_W, THUMBS_ACROSS = 150, 9
stored, wear_boxes = {}, {}  # picture -> its corner on the sheet; id -> {pose: [sheet x, sheet y, width, height, piece x, piece y]}
pictures = {}
for name, poses in wear.items():
    for pose, layer in poses.items():
        left, top = min(x for x, y in layer), min(y for x, y in layer)
        picture = frozenset((x - left, y - top, colour, lit, name[:5] == 'plain' or name == 'head') for (x, y), (colour, lit) in layer.items())
        pictures[name, pose] = picture, left + BODY_X, top + BODY_Y
x = y = shelf = 0
for picture, left, top in sorted(pictures.values(), key=lambda item: (-max(dot[1] for dot in item[0]), sorted(item[0]))):
    if picture not in stored:
        w, h = max(dot[0] for dot in picture) + 1, max(dot[1] for dot in picture) + 1
        if x + w > SHEET_W:
            x, y, shelf = 0, y + shelf, 0
        stored[picture] = x, y, w, h
        x, shelf = x + w, max(shelf, h)
SHEET_H = y + shelf
for (name, pose), (picture, left, top) in pictures.items():
    wear_boxes.setdefault(name, {})[pose] = [*stored[picture], left, top]


def save_flat(cells, size, path):
    """Write {(column, row): (r, g, b)} as a paletted PNG with a transparent ground."""
    table = {colour: i + 1 for i, colour in enumerate(sorted(set(cells.values())))}
    image = Image.new('P', size, 0)
    image.putpalette([0, 0, 0] + [part for colour in table for part in colour])
    for at, colour in cells.items():
        image.putpixel(at, table[colour])
    image.save(path, transparency=0, optimize=True)


# ---------- light on the water, drawn by the app ----------

rng = random.Random(8)
clear = (FLOAT_X - 6, FLOAT_X + 6)  # keep dashes off the float

# Dashes: most lie near the far shore and get longer toward the viewer; a few sit beside each dock post.
dashes = [[x + side, WATERLINE + rng.randint(1, 4), rng.randint(2, 3)] for x in (7, 31, 55, 79, 96) for side in (-4, 3)]
while len(dashes) < 78:
    depth = rng.random() ** 2.2
    y, length = WATERLINE + 1 + int(depth * (H - WATERLINE - 3)), rng.randint(2, 4 + int(depth * 6))
    x = rng.randint(0, W - length)
    apart = all(abs(y - oy) > 1 or x > ox + olength + 2 or ox > x + length + 2 for ox, oy, olength in dashes)
    if apart and not (y < WATERLINE + 6 and x < clear[1] and x + length > clear[0]):
        dashes.append([x, y, length])
dashes.sort(key=lambda dash: (dash[1], dash[0]))

# The sun's or moon's column: a tight streak at the far shore that widens and breaks up toward the viewer.
light_column, y = [], WATERLINE + 1
while y < H - 4:
    depth = (y - WATERLINE) / (H - WATERLINE)
    length = rng.randint(2, 3 + int(depth * 8))
    light_column.append([LIGHT_X - length // 2 + rng.randint(-1 - int(depth * 4), 1 + int(depth * 4)), y, length])
    y += 1 if depth < 0.12 else rng.choice((1, 2, 2, 3))

# The lantern's column, under the lantern's own reflection.
lantern_column, y = [], WATERLINE + 8
while y < H - 6:
    length = rng.randint(2, 5)
    lantern_column.append([67 - length // 2 + rng.randint(-2, 2), y, length])
    y += rng.randint(2, 5)

# ---------- paint every phase ----------

OUT.mkdir(exist_ok=True)
scene_phases = {}
for column, phase in enumerate(PHASES):
    tones = {name: rgb(colours[column]) for name, colours in TONES.items()}

    # Sky bands.
    stops = {index: rgb(colour) for index, colour in SKY[phase].items()}
    sky = []
    for index in range(len(BAND_TOPS)):
        below, above = max(k for k in stops if k <= index), min(k for k in stops if k >= index)
        sky.append(mix(stops[below], stops[above], (index - below) / max(1, above - below)))
    bg = Image.new('RGB', (W, H))
    px = bg.load()
    for y in range(WATERLINE):
        for x in range(W):
            px[x, y] = sky[band[y][x]]

    # Stars, then the sun or moon over its stepped halo. The moon also gets a faint ring and a shaded limb.
    if phase == 'night':
        for x, y, colour in stars:
            if math.hypot(x - LIGHT_X, y - DISC[phase][0]) > 13:
                px[x, y] = rgb(colour)
        for x, y in CROSSES:
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                px[x + dx, y + dy] = rgb(STAR_DIM)
            px[x, y] = rgb(STAR)
    if DISC[phase]:
        row, radius, colour, halo = DISC[phase]
        for y in range(row - 16, row + 17):
            for x in range(LIGHT_X - 16, LIGHT_X + 17):
                distance = math.hypot(x - LIGHT_X, y - row)
                for reach, strength in halo:
                    if distance <= reach:
                        px[x, y] = mix(px[x, y], rgb(colour), strength)
                if phase == 'night' and 8 <= distance < 9:
                    px[x, y] = mix(px[x, y], rgb(colour), 0.14)
                if distance <= radius:
                    limb = phase == 'night' and math.hypot(x - LIGHT_X + 2, y - row + 1) > radius
                    px[x, y] = mix(rgb(colour), sky[band[y][x]], 0.22) if limb else rgb(colour)

    # Clouds and land, then mist over them, then the far shore and the dock in front of the mist.
    for y in range(WATERLINE):
        for x in range(W):
            if back[y][x]:
                px[x, y] = tones[back[y][x]]
            if mist[y][x]:
                px[x, y] = mix(px[x, y], tones['mist'], MIST_COVER[phase][mist[y][x] - 1])
            if front[y][x]:
                px[x, y] = tones[front[y][x]]

    # The water is the mirror image of all of that, a little darker and greyer, with runs of rows nudged sideways by a pixel so edges break up.
    grey_amount, tint, tint_amount = WATER[phase]
    nudge, shift = random.Random(5), 0
    for y in range(WATERLINE, H):
        if y > WATERLINE + 2 and nudge.random() < 0.45:
            shift = nudge.choice((-1, 0, 1))
        for x in range(W):
            colour = px[min(max(x + shift, 0), W - 1), 2 * WATERLINE - 1 - y]
            px[x, y] = mix(mix(colour, (sum(colour) // 3,) * 3, grey_amount), rgb(tint), tint_amount)
    bg.save(OUT / f'bg-{phase}.png')

    # The foreground frame.
    fg = Image.new('RGBA', (W, H))
    for y in range(H):
        for x in range(W):
            if frame[y][x]:
                fg.putpixel((x, y), tones[frame[y][x]] + (255,))
    fg.save(OUT / f'fg-{phase}.png')

    # The pieces: daylight colours pulled toward this phase's shadow; rod, float tip, flame, glow and ripples have colours of their own.
    shadow, amount = PIECE_SHADOW[phase]
    colours = {ch: mix(rgb(colour), rgb(shadow), amount) + (255,) for ch, colour in PIECE_COLOURS.items()}
    colours |= {'r': tones['rod'] + (255,), 'o': tones['float'] + (255,), 'x': rgb(APP[phase][0]) + (255,)}
    colours |= {'y': rgb(LANTERN_FLAME) + (255,), 'Y': rgb(LANTERN_CORE) + (255,)}
    if phase == 'night':
        colours |= {ch: rgb(colour) + (255,) for ch, colour in MOON_RIM.items()}
    if phase in HERON_LIFT:
        back_tone, wing_tone = HERON_LIFT[phase]
        colours |= {'d': rgb(back_tone) + (255,), 'n': rgb(back_tone) + (255,), 'D': rgb(wing_tone) + (255,)}
    colours |= {str(ring + 1): rgb(LANTERN_GLOW) + (alpha,) for ring, alpha in enumerate(GLOW_ALPHA)}
    atlas = Image.new('RGBA', (ATLAS_W, ATLAS_H))
    for name, rows in SPRITES.items():
        atlas.paste(sprite(rows, colours), (boxes[name]['x'], boxes[name]['y']))
    atlas.save(OUT / f'pieces-{phase}.png')

    # His clothes, in the same light. `own` marks his plain look, which matches the angler pieces above to the pixel.
    cells = {}
    for picture, (left, top, w, h) in stored.items():
        for x, y, colour, lit, own in picture:
            if colour == 'rod':
                tone = tones['rod']
            elif own:
                tone = next(colours[ch][:3] for ch, plain in PIECE_COLOURS.items() if plain == colour)
            else:
                tone = mix(rgb(colour), rgb(shadow), WEAR_SHADOW[phase])
                tone = mix(tone, rgb('#a9b8ea'), 0.3) if lit and phase == 'night' else tone
            cells[left + x, top + y] = tone
    save_flat(cells, (SHEET_W, SHEET_H), OUT / f'wear-{phase}.png')

    dash, light, lantern, line, firefly, reflect_alpha = APP[phase]
    scene_phases[phase] = {'dash': dash, 'light': light, 'lantern': lantern, 'line': line, 'firefly': firefly, 'reflect_alpha': reflect_alpha}
    scene_phases[phase]['sun'] = [LIGHT_X, DISC[phase][0]] if phase in ('dawn', 'day', 'golden') else None
    scene_phases[phase]['moon'] = [LIGHT_X, DISC[phase][0]] if phase == 'night' else None

scene = {'w': W, 'h': H, 'safe': list(SAFE), 'waterline': WATERLINE, 'pieces': boxes, 'place': place}
scene |= {'dashes': dashes, 'light_column': light_column, 'lantern_column': lantern_column, 'phases': scene_phases}
scene |= {'wear': wear_boxes, 'wear_order': WEAR_ORDER, 'wear_thumbs': {'size': THUMB, 'across': THUMBS_ACROSS, 'ids': list(thumbs)}}
scene_json = '{\n' + ',\n'.join(f'  {json.dumps(key)}: {json.dumps(value)}' for key, value in scene.items()) + '\n}'
cells = {(i % THUMBS_ACROSS * THUMB + x, i // THUMBS_ACROSS * THUMB + y): rgb(colour) for i, item in enumerate(thumbs.values()) for (x, y), colour in item.items()}
save_flat(cells, (THUMBS_ACROSS * THUMB, math.ceil(len(thumbs) / THUMBS_ACROSS) * THUMB), OUT / 'wear-thumbs.png')
(OUT / 'scene.json').write_text(scene_json + '\n')
(OUT / 'scene-data.js').write_text(f'window.SCENE_DATA = {scene_json};\n')
print(f'scene -> {OUT}')

# ---------- mocks: the frame as the app composes it ----------


def compose(phase, pose, lit):
    """One frame, put together from the written files exactly as the app's renderer must. Returns the whole 220 x 156 picture."""
    scene = json.loads((OUT / 'scene.json').read_text())
    look, place, waterline = scene['phases'][phase], scene['place'], scene['waterline']
    atlas = Image.open(OUT / f'pieces-{phase}.png')
    piece = {name: atlas.crop((box['x'], box['y'], box['x'] + box['w'], box['y'] + box['h'])) for name, box in scene['pieces'].items()}

    # a. The background.
    picture = Image.open(OUT / f'bg-{phase}.png').convert('RGBA')

    # b. The lantern, over its glow when lit (the glow only shows in the three darker phases). Pieces go on their own layer so step d can mirror them.
    pieces = Image.new('RGBA', picture.size)
    if lit and phase in ('golden', 'dusk', 'night'):
        pieces.alpha_composite(piece['lantern_glow'], tuple(place['lantern_glow']))
    pieces.alpha_composite(piece['lantern_on' if lit else 'lantern_off'], tuple(place['lantern']))

    # c. The man, the fishing line from his rod tip to the top of the float, the float, the heron.
    bobber = 'bobber_dip' if pose == 'bite' else 'bobber'
    pieces.alpha_composite(piece[f'angler_{pose}'], tuple(place['angler']))
    float_top = (place[bobber][0] + scene['pieces'][bobber]['w'] // 2, place[bobber][1])
    ImageDraw.Draw(pieces).line([tuple(place['rod_tip'][pose]), float_top], fill=look['line'])
    pieces.alpha_composite(piece[bobber], tuple(place[bobber]))
    pieces.alpha_composite(piece['heron_stand'], tuple(place['heron']))
    picture.alpha_composite(pieces)

    # d. Their reflection: row r lands on row 2 * waterline - 1 - r, at reflect_alpha.
    #    Only what is above the waterline is mirrored, so the heron, which stands lower in the picture, casts none.
    mirror = pieces.crop((0, 2 * waterline - picture.height, picture.width, waterline)).transpose(Image.FLIP_TOP_BOTTOM)
    mirror.putalpha(mirror.getchannel('A').point(lambda alpha: round(alpha * look['reflect_alpha'])))
    picture.alpha_composite(mirror, (0, waterline))

    # e. Light on the water: dashes, the sun's or moon's column, and the lantern's column when it is lit.
    pen = ImageDraw.Draw(picture)
    for key, colour in (('dashes', 'dash'), ('light_column', 'light'), ('lantern_column', 'lantern')):
        for x, y, length in scene[key] if lit or key != 'lantern_column' else []:
            pen.line([x, y, x + length - 1, y], fill=look[colour])

    # f. The foreground frame.
    picture.alpha_composite(Image.open(OUT / f'fg-{phase}.png'))
    return picture


def enlarge(picture, scale):
    """Crop a composed frame to the safe area and enlarge it without smoothing."""
    return picture.crop((SAFE[0], 0, SAFE[1], H)).resize(((SAFE[1] - SAFE[0]) * scale, H * scale), Image.NEAREST)


if '--mock' in sys.argv:
    frames = {phase: compose(phase, 'idle', phase in ('dusk', 'night')) for phase in PHASES}
    for phase, picture in frames.items():
        enlarge(picture, 4).save(MOCKS / f'dock-mock-{phase}.png')
    GAP = 8  # between the pictures of a strip
    strips = {'poses': [enlarge(compose('day', pose, False), 4) for pose in ('bite', 'catch')]}
    strips['all'] = [enlarge(picture, 2) for picture in frames.values()]
    for name, pictures in strips.items():
        strip = Image.new('RGB', (sum(picture.width + GAP for picture in pictures) - GAP, pictures[0].height), '#55555f')
        for i, picture in enumerate(pictures):
            strip.paste(picture, (i * (picture.width + GAP), 0))
        strip.save(MOCKS / f'dock-mock-{name}.png')
    print(f'mocks -> {MOCKS}')
