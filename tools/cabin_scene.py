"""Paint the cabin: a quiet room lit by its own fire, where the trophy fish hang.

Usage: python3 tools/cabin_scene.py

Writes into scripture/cabin/:
  ceiling.png    the roof, its rafters and the shadow it drops on the wall; hangs from the top of the screen
  wall.png       log wall, repeats upward for ever; the zone that stretches with the screen
  room-0..3.png  the hearth scene with a stretch of wall over it, once for each breath of the firelight; stands on the bottom of the screen
  door-*.png     the entryway, to the left of all that: the front door, coats, a stack of firewood (room, wall, ceiling)
  far-*.png      the rest of the room, to the right of all that: a window, a bookcase, a workbench with its own lamp, a bunk (room, wall, ceiling)
  fire.png       four frames of flame side by side
  item-*.png     the things he can win for the room, one picture each (frames side by side), and thumbs.png with all of them alone
  cabin.json and cabin-data.js  where everything goes
scripture/cabin-test.html shows the result at any size.

The art direction is DOCK-ART-NOTES.md. Every pixel is a material and a form: how far that spot turns to or from the light, in steps of the
material's ramp. The firelight is a field that is added to the form, so one number picks the colour, and the ramps run from cool violet
shadow to warm amber: light changes the hue as well as the value. Every random choice comes from a fixed seed.
"""

import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

W = 240  # art pixels: the app is at most 480 CSS px wide, at 2 CSS px each
WIDE = 468  # the whole room, which scrolls sideways: the hearth's end is the first W columns, the far end is the rest
LEFT = 194  # and this many columns before the first one: the entryway. With them the fire stands in the very middle of the room
SAFE = (26, 214)  # the columns a 375-wide phone shows; a 320-wide one shows 40 to 200, and nothing that matters stands outside those
LOGS = (20, 18, 19, 21, 18, 20, 19, 18)  # heights of the logs in one repeat of the wall
TILE = sum(LOGS)
BAND = 149  # from the highest thing on the mantel down to the bottom edge
H = TILE + BAND
FLOOR = H - 62  # first row of the floor
CEILING, SHADOW = 72, 16  # rows of roof, and of the shadow under it
OUT = Path(__file__).parent.parent / 'scripture' / 'cabin'

HEARTH = (101, 173, FLOOR - 63)  # the stone surround: first and last column, top row
FIRE_X = 137
MOUTH = (22, 34)  # half the width of the fireplace opening, and its height
WINDOW = (50, FLOOR - 76, 32, 42)  # the glass: x, y, width, height
VANISH = (FIRE_X, FLOOR - 74)  # floorboards run to this point
LAMP_AT = (389, FLOOR - 40)  # the far end's own light, on the workbench
PORCH_AT = (-93, FLOOR - 58)  # and the entryway's, a lantern on a bracket by the door
FAR_FOOT, FAR_FROM = FLOOR - 58, 288  # its furniture is low: from this column on, plaques may hang down to this row

# ---------- colour ----------

RAMPS = {  # from deep shadow to full firelight
    'log': ('#1c1826', '#282031', '#362a38', '#46363d', '#5a4441', '#765140', '#9a693f', '#c28c4a'),
    'roof': ('#13111b', '#191621', '#211c2a', '#2c2430', '#3b2e35', '#50403b', '#6d5040', '#8f6641'),
    'stone': ('#201f2c', '#2c2a38', '#3a3643', '#4c4449', '#645451', '#846b59', '#aa8760', '#d6ae74'),
    'floor': ('#1a1622', '#251d2a', '#33262f', '#473334', '#624339', '#875a3b', '#b47c43', '#e0a958'),
    'wood': ('#1d1721', '#2b2029', '#3f2c2d', '#593d32', '#7a5238', '#a07043', '#ca9856', '#f0c980'),
    'cloth': ('#161d2a', '#1e2a38', '#2a3b48', '#3b5058', '#566a66', '#7f856f', '#b0a376', '#dcc88d'),
    'wool': ('#2a2432', '#3f3540', '#5a4a50', '#7a655f', '#9d8470', '#c0a583', '#dfc79c', '#f6e6bf'),
    'red': ('#22172a', '#341e2f', '#4b2834', '#653539', '#84473e', '#a86045', '#ca8451', '#e6b06c'),
    'brass': ('#241c26', '#3a2b2c', '#5a4230', '#805f36', '#a9803d', '#cfa34a', '#f0cb6c', '#fff0b4'),
    'leaf': ('#141c22', '#1b2929', '#273b32', '#37523b', '#506e45', '#789252', '#a9b665', '#dcd98a'),
    'blue': ('#171a2e', '#1f2743', '#2b3a5e', '#3c527b', '#567098', '#7e94aa', '#b0b7b0', '#ddd5b2'),
    'fur': ('#241a24', '#38252a', '#55362d', '#784c31', '#a06637', '#c98744', '#ecb064', '#ffdc9a'),
    'grey': ('#1f1d28', '#2e2b38', '#44414d', '#615d66', '#827d80', '#a59e98', '#cabfac', '#f0e4c6'),
    'crystal': ('#20263a', '#2c354b', '#3d4960', '#546378', '#74858f', '#9ba7a4', '#c9ccb8', '#f0ead0'),
    'ember': ('#e07a2c',) * 8, 'amber': ('#fbb549',) * 8, 'white': ('#fff0bd',) * 8, 'spark': ('#d8f07a',) * 8,
    'soot': ('#100d16', '#171019', '#22141b', '#331a1d', '#4c241f', '#6d3221', '#984a27', '#c96b30'),
}
FLAME = {'o': '#b83f1c', 'f': '#e76f24', 'y': '#fbad3e', 'w': '#ffe39a'}  # outside to core
BREATH = (1, 1.05, 1.015, 0.96)  # the light's reach in each of the four breaths


def rgb(colour):
    """'#rrggbb' as an (r, g, b) tuple."""
    return tuple(int(colour[i : i + 2], 16) for i in (1, 3, 5))


def shade(material, level):
    """The ramp's colour at a level from 0 to 7, in half steps."""
    level = max(0, min(14, round(level * 2)))
    low, high = rgb(RAMPS[material][level // 2]), rgb(RAMPS[material][(level + 1) // 2])
    return tuple((a + b) // 2 for a, b in zip(low, high)) + (255,)


# ---------- drawing helpers: a layer is a dictionary from (x, y) to (material, form) ----------


def block(layer, x0, y0, x1, y1, material, form=0):
    """Fill a rectangle, both corners included."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            layer[x, y] = (material, form)


def shape(layer, points, material, form=0):
    """Fill a polygon."""
    mask = Image.new('1', (LEFT + WIDE, H))
    ImageDraw.Draw(mask).polygon([(round(x) + LEFT, round(y)) for x, y in points], fill=1)
    x0, y0, x1, y1 = mask.getbbox()
    for y in range(y0, y1):
        for x in range(x0, x1):
            if mask.getpixel((x, y)):
                layer[x - LEFT, y] = (material, form)


def oval(layer, cx, cy, rx, ry, material, form=0):
    """Fill an ellipse."""
    for y in range(math.floor(cy - ry), math.ceil(cy + ry) + 1):
        for x in range(math.floor(cx - rx), math.ceil(cx + rx) + 1):
            if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                layer[x, y] = (material, form)


def line(layer, points, material, form=0):
    """A line one pixel wide through the points."""
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        steps = max(1, round(max(abs(x1 - x0), abs(y1 - y0))))
        for i in range(steps + 1):
            layer[round(x0 + (x1 - x0) * i / steps), round(y0 + (y1 - y0) * i / steps)] = (material, form)


def brick(layer, corner, ahead, aside, a, s, h, material, forms, lean=0):
    """A box in the room, seen a little from above: a, s and h are its extents ahead, aside and upward from the corner on the floor, and
    `ahead` and `aside` are what one step in those directions is on the screen. forms: its top, its ahead or back face, its side face."""
    spot = lambda i, j, k: (corner[0] + (i + lean * k) * ahead[0] + j * aside[0], corner[1] + (i + lean * k) * ahead[1] + j * aside[1] - k)
    end = a[1] if ahead[1] > 0 else a[0]  # the faces that turn toward us are the ones further down the screen
    shape(layer, [spot(i, s[1], k) for i, k in ((a[0], h[0]), (a[1], h[0]), (a[1], h[1]), (a[0], h[1]))], material, forms[2])
    shape(layer, [spot(end, j, k) for j, k in ((s[0], h[0]), (s[1], h[0]), (s[1], h[1]), (s[0], h[1]))], material, forms[1])
    shape(layer, [spot(i, j, h[1]) for i, j in ((a[0], s[0]), (a[1], s[0]), (a[1], s[1]), (a[0], s[1]))], material, forms[0])


def soften(layer, passes=2):
    """Round every outward corner of a layer by a pixel or two."""
    for _ in range(passes):
        for x, y in [(x, y) for x, y in layer if sum((x + dx, y + dy) in layer for dx in (-1, 0, 1) for dy in (-1, 0, 1)) < 6]:
            del layer[x, y]


def stand(layer, toward, rim=1.6, name=None):
    """Put a piece of furniture into the room. Its edge on the side toward the fire (-1 left, 1 right) catches the light."""
    covers.setdefault(name, set()).update(layer)
    for (x, y), (material, form) in layer.items():
        edge = (x + toward, y) not in layer or (x + toward, y - 1) not in layer
        if -LEFT <= x < WIDE and 0 <= y < H:
            room[x, y] = (material, form + (rim if edge else 0))
            cast.pop((x, y), None)


def shadow(points, depth=1):
    """A shadow lying on the floor."""
    area = {}
    shape(area, points, 'floor')
    for x, y in area:
        if y > FLOOR:
            cast[x, y] = max(cast.get((x, y), 0), depth)


# ---------- the wall: broad logs, seamless from top to bottom ----------

rng = random.Random(11)
wall = {}
top = 0
for height in LOGS:
    # The light comes from the fire below, so each log is brightest on its belly and falls into shadow under the log above it.
    x = 0
    while x < W:
        run = rng.randint(18, 52)
        a, b = 4 + rng.randint(0, 1), height - 7 + rng.randint(-1, 1)
        for column in range(x, min(x + run, W)):
            for d in range(height):
                wall[column, top + d] = ('log', -1.5 if d == 0 else -0.5 if d < a else 0 if d < b else 0.5 if d < height - 2 else 0 if d < height - 1 else -0.5)
        x += run
    for _ in range(3):  # drying checks: hairlines along the grain
        x, y, length = rng.randint(0, W - 40), top + rng.randint(5, height - 5), rng.randint(8, 34)
        line(wall, ((x, y), (x + length, y)), 'log', -0.5)
    top += height

room = {(x, y): wall[x, y % TILE] for y in range(H) for x in range(W)}
cast = {}
covers = {}  # the spots each piece of furniture covers: what is won for the room can stand behind it

# ---------- the floor: boards running away from us ----------

block(room, 0, FLOOR - 4, W - 1, FLOOR - 1, 'wood', -0.5)  # the baseboard
block(room, 0, FLOOR - 4, W - 1, FLOOR - 4, 'wood', 0.5)
rng = random.Random(4)
tones = [rng.choice((-0.5, 0, 0, 0.5)) for _ in range(80)]
ends = [rng.uniform(4, 60) for _ in range(80)]
for y in range(FLOOR, H):
    depth = (y - VANISH[1]) / (FLOOR - VANISH[1])
    for x in range(W):
        across = (x - VANISH[0]) / depth / 13 + 40
        near = (across % 1) * 13 * depth
        board = int(across)
        room[x, y] = ('floor', -1 if near < 1 or abs((y - FLOOR) - ends[board]) < 0.5 else tones[board] if y - FLOOR < ends[board] else tones[board + 1] if board < 79 else 0)
block(room, 0, FLOOR, W - 1, FLOOR, 'floor', -1.5)
for _ in range(34):  # the polish of the boards gives the fire back in short dashes, as the lake does the moon
    y = FLOOR + 9 + int(rng.random() ** 1.5 * 40)
    x = round(FIRE_X + rng.gauss(0, 9 + (y - FLOOR) * 0.3))
    line(room, ((x, y), (x + rng.randint(2, 7), y)), 'floor', 1.5)

# ---------- the window ----------

wx, wy, ww, wh = WINDOW
block(room, wx - 3, wy - 3, wx + ww + 2, wy + wh + 2, 'wood', 0.5)
block(room, wx - 3, wy - 4, wx + ww + 2, wy - 4, 'wood', 1)
block(room, wx + ww + 2, wy - 3, wx + ww + 2, wy + wh, 'wood', 1.5)
block(room, wx - 1, wy - 1, wx + ww, wy + wh, 'wood', -1)
block(room, wx, wy, wx + ww - 1, wy + wh - 1, 'glass')
block(room, wx + ww // 2 - 1, wy, wx + ww // 2, wy + wh - 1, 'wood', 0)
block(room, wx, wy + 19, wx + ww - 1, wy + 20, 'wood', 0)
block(room, wx - 5, wy + wh + 1, wx + ww + 4, wy + wh + 1, 'wood', 1.5)
block(room, wx - 5, wy + wh + 2, wx + ww + 4, wy + wh + 3, 'wood', 0)
block(room, wx - 4, wy + wh + 4, wx + ww + 3, wy + wh + 5, 'log', -1.5)

# ---------- the fireplace ----------

# Fieldstones: cells round scattered centres, wider than tall, with a joint between them.
rng = random.Random(6)
centres = []
for r in range(9):
    x = HEARTH[0] - 6 + rng.randint(0, 8)
    while x < HEARTH[1] + 12:
        centres.append((x, HEARTH[2] + 4 + r * 8.5 + rng.uniform(-1.6, 1.6), rng.choice((-0.5, 0, 0, 0.5))))
        x += rng.randint(11, 18)
stones = {}
for y in range(HEARTH[2], FLOOR + 1):
    for x in range(HEARTH[0] - 1, HEARTH[1] + 2):
        near = sorted((math.hypot((x - cx) * 0.62, y - cy), form) for cx, cy, form in centres)
        stones[x, y] = (near[0][1], near[1][0] - near[0][0])
for y in range(HEARTH[2], FLOOR):
    for x in range(HEARTH[0], HEARTH[1] + 1):
        form, inside = stones[x, y]
        room[x, y] = ('stone', -1.5 if inside < 0.9 else form + 0.5 if stones[x, y + 1][1] < 0.9 else form - 0.5 if y > HEARTH[2] and stones[x, y - 1][1] < 0.9 else form)
    room[HEARTH[0] - 1, y] = room[HEARTH[0] - 2, y] = room[HEARTH[1] + 1, y] = room[HEARTH[1] + 2, y] = ('log', -1.5)

# The opening is a round arch on straight sides, with a ring of narrow stones round its head.
half, tall = MOUTH
crown = FLOOR - tall
for y in range(crown - 8, FLOOR):
    for x in range(FIRE_X - half - 7, FIRE_X + half + 8):
        dx, dy = x - FIRE_X, y - crown - 17
        reach = math.hypot(dx / half, dy / 17) if dy < 0 else abs(dx) / half
        if reach <= 1:
            deep = math.hypot(dx / 20, (y - FLOOR + 2) / 27)
            room[x, y] = ('soot', -2.5 if deep > 1.15 else -1.5 if deep > 0.95 else -0.5 if deep > 0.7 else 0.5)
        elif dy < 0 and math.hypot(dx / (half + 7), dy / 24) <= 1:
            turn = math.degrees(math.atan2(-dy, dx)) / 15
            room[x, y] = ('stone', -1.5 if turn % 1 < 0.14 else (0.5, 0, 0.5)[int(turn) % 3])

# Mantel: one hewn beam. The fire lights its underside; what stands on it is nearly a silhouette.
left, right, shelf = HEARTH[0] - 6, HEARTH[1] + 6, HEARTH[2] - 7
block(room, left, shelf, right, shelf + 6, 'wood', 0)
block(room, left, shelf, right, shelf, 'wood', 1)
block(room, left, shelf + 5, right, shelf + 6, 'wood', 0.5)
line(room, ((left + 14, shelf + 3), (left + 40, shelf + 3)), 'wood', -0.5)
line(room, ((right - 30, shelf + 2), (right - 9, shelf + 2)), 'wood', -0.5)
block(room, left + 2, shelf + 7, right - 2, shelf + 8, 'stone', -2)
for x in (left + 9, right - 12):  # two corbels
    block(room, x, shelf + 7, x + 3, shelf + 12, 'wood', 0)
    block(room, x, shelf + 12, x + 2, shelf + 13, 'wood', -0.5)

# Three books and a carved duck in the middle of it. Both ends are kept free for what he wins.
for x, high, material in ((124, 8, 'red'), (127, 7, 'cloth'), (130, 9, 'wool')):
    block(room, x, shelf - high, x + 1 + (material == 'cloth'), shelf - 1, material, 0.5)
    block(room, x, shelf - high, x, shelf - 1, material, -0.5)
duck = {}
block(duck, 137, shelf - 3, 146, shelf - 1, 'wood', 1)
block(duck, 135, shelf - 4, 138, shelf - 3, 'wood', 1)
block(duck, 144, shelf - 7, 146, shelf - 3, 'cloth', 0.5)
block(duck, 147, shelf - 6, 148, shelf - 6, 'wool', 1)
stand(duck, -1, 0.5)

# The hearth slab, and the logs in the fire on their bed of embers.
block(room, HEARTH[0] - 7, FLOOR, HEARTH[1] + 7, FLOOR + 4, 'stone', 0.5)
block(room, HEARTH[0] - 7, FLOOR + 5, HEARTH[1] + 7, FLOOR + 7, 'stone', -1)
block(room, HEARTH[0] - 7, FLOOR + 5, HEARTH[1] + 7, FLOOR + 5, 'stone', 1)
block(room, HEARTH[0] - 6, FLOOR + 8, HEARTH[1] + 6, FLOOR + 8, 'floor', -2.5)
for x in (115, 143, 164):
    line(room, ((x, FLOOR), (x - 1, FLOOR + 4), (x - 1, FLOOR + 7)), 'stone', -1)
block(room, FIRE_X - 16, FLOOR - 2, FIRE_X + 16, FLOOR - 1, 'soot', 1.5)
for x in range(FIRE_X - 15, FIRE_X + 16, 4):
    room[x, FLOOR - 2] = ('soot', 2.5)
for x0, y0, x1, y1 in ((-17, -4, 15, -6), (-14, -8, 12, -3), (-9, -4, 16, -9)):
    for d in range(3):
        line(room, ((FIRE_X + x0, FLOOR + y0 + d), (FIRE_X + x1, FLOOR + y1 + d)), 'soot', 0.5 if d == 0 else -2)

# ---------- the furniture ----------

# A rod leaning between the window and the hearth.
line(room, ((88, FLOOR - 2), (89, FLOOR - 26), (90, FLOOR - 46), (91, FLOOR - 62)), 'wood', 1)
block(room, 87, FLOOR - 13, 89, FLOOR - 2, 'wood', 0.5)
block(room, 89, FLOOR - 16, 90, FLOOR - 14, 'stone', 1)

# The far chair, turned half to us, the fire on its open side.
AHEAD, ASIDE = (-0.8, 0.27), (0.78, 0.26)
at = (177, FLOOR + 8)
shadow([(157, FLOOR + 17), (163, FLOOR + 23), (184, FLOOR + 30), (222, FLOOR + 28), (226, FLOOR + 17), (200, FLOOR + 12), (176, FLOOR + 9)], 2)
legs, chair = {}, {}
for a, s in ((1, 1), (23, 2), (2, 25), (23, 25)):
    brick(legs, at, AHEAD, ASIDE, (a, a + 2), (s, s + 2), (0, 9), 'wood', (-1, -1.5, -2))  # dark against the bright boards
brick(chair, at, AHEAD, ASIDE, (0, 6), (0, 28), (7, 47), 'cloth', (1, 0, -1.5), -0.12)
brick(chair, at, AHEAD, ASIDE, (4, 26), (0, 5), (7, 26), 'cloth', (1.5, 0.5, -0.5))
brick(chair, at, AHEAD, ASIDE, (4, 25), (5, 23), (7, 14), 'cloth', (0.5, -1, -1))
brick(chair, at, AHEAD, ASIDE, (5, 25), (5, 23), (14, 18), 'cloth', (1, 0, -1))
brick(chair, at, AHEAD, ASIDE, (4, 26), (23, 28), (7, 26), 'cloth', (1, 0, -1.5))
soften(chair)
stand(legs, -1, 1, 'far')
stand(chair, -1, 0.5, 'far')
pillow = {}
brick(pillow, at, AHEAD, ASIDE, (7, 10), (8, 21), (18, 30), 'red', (1, 0.5, -1), -0.2)
soften(pillow)
stand(pillow, -1, 0.5, 'far')

# The small round table: a mug, and a book left open.
x, y = 107, FLOOR + 14
shadow([(98, y + 21), (108, y + 20), (97, y + 30), (79, y + 33)], 1)
table = {}
block(table, x - 1, y, x + 1, y + 18, 'wood', -0.5)
block(table, x + 1, y, x + 1, y + 18, 'wood', 1)
for tip in (-9, 9):
    line(table, ((x, y + 17), (x + tip // 2, y + 18), (x + tip, y + 22)), 'wood', 0)
    line(table, ((x, y + 18), (x + tip // 2, y + 19), (x + tip, y + 23)), 'wood', -1)
line(table, ((x, y + 17), (x + 1, y + 24)), 'wood', 0)
oval(table, x, y + 1.5, 14, 4, 'wood', -1)
oval(table, x, y, 14, 4, 'wood', 1)
stand(table, 1, 1, 'table')
mug, book = {}, {}  # they are pictures of their own, so that a lamp or a teapot can take the place of one of them
block(mug, x - 8, y - 6, x - 4, y, 'cloth', 1)
block(mug, x - 4, y - 6, x - 4, y, 'cloth', 1.5)
line(mug, ((x - 9, y - 5), (x - 10, y - 4), (x - 10, y - 3), (x - 9, y - 2)), 'cloth', 0.5)
shape(book, ((x - 2, y + 2), (x + 11, y + 2), (x + 10, y - 2), (x, y - 2)), 'red', -0.5)
shape(book, ((x - 2, y + 1), (x + 4, y + 1), (x + 4, y - 3), (x, y - 3)), 'wool', 0.5)
shape(book, ((x + 5, y + 1), (x + 11, y + 1), (x + 10, y - 3), (x + 5, y - 3)), 'wool', 1.5)
line(book, ((x + 1, y - 1), (x + 3, y - 1)), 'wool', -0.5)
line(book, ((x + 7, y - 1), (x + 9, y - 1)), 'wool', 0.5)
top_x, top_y = x, y

# The near chair, seen from behind: the dark mass at the edge of the picture, its rim lit.
AHEAD, ASIDE = (0.8, -0.27), (0.78, 0.26)
at = (46, H - 18)
shadow([(42, H - 18), (72, H - 8), (90, H - 16), (60, H - 5), (30, H - 6), (14, H - 14)], 1)
legs, chair = {}, {}
for a, s in ((28, 1), (2, 2), (27, 31), (2, 31)):
    brick(legs, at, AHEAD, ASIDE, (a, a + 2), (s, s + 2), (0, 10), 'wood', (0, -1, 0))
brick(chair, at, AHEAD, ASIDE, (4, 31), (0, 6), (8, 30), 'cloth', (0.5, -1, 0))
brick(chair, at, AHEAD, ASIDE, (4, 32), (6, 28), (8, 21), 'cloth', (0.5, -1, 0))
brick(chair, at, AHEAD, ASIDE, (3, 31), (28, 34), (8, 30), 'cloth', (1, -1.5, -0.5))
brick(chair, at, AHEAD, ASIDE, (0, 7), (0, 34), (8, 57), 'cloth', (0.5, -1.5, -0.5), -0.1)
soften(chair)
for u in (9, 17, 25):  # the seams of its back
    for v in range(14, 52):
        chair[round(at[0] - 0.8 - v * 0.08 + u * 0.78), round(at[1] + 0.27 + v * 0.027 + u * 0.26 - v)] = ('cloth', -2)
stand(legs, 1, 1, 'near')
stand(chair, 1, 1.5, 'near')
near_at = at
# ---------- the firelight, and the pictures ----------

# The light falls off in flat steps whose edges wander: a small offset, held in runs along each pair of rows.
rng = random.Random(9)
waver = {}
for y in range(0, TILE, 2):
    x = 0
    while x < W:
        run, amount = rng.randint(5, 24), rng.uniform(-0.15, 0.15)
        for column in range(x, x + run):
            waver[column, y] = waver[column, y + 1] = amount
        x += run


def light(x, y, reach, rough=1):
    """The level the firelight adds at a spot. With reach 0 only what hangs along the whole wall is left."""
    level = 1.75 + 0.55 * math.exp(-(((x - FIRE_X + 8) / 74) ** 2))
    if reach:
        down = y - FLOOR + 6
        level += (4.6 if down > 0 else 4) * max(0, 1 - math.hypot((x - FIRE_X) / 116, down / (70 if down > 0 else 158)) / reach) ** 1.4
    if x >= W and reach:
        level += 3.3 * max(0, 1 - math.hypot((x - LAMP_AT[0]) / 104, (y - LAMP_AT[1]) / (62 if y > LAMP_AT[1] else 92))) ** 1.3
    if x < 0 and reach:
        level += 3 * max(0, 1 - math.hypot((x - PORCH_AT[0]) / 92, (y - PORCH_AT[1]) / (112 if y > PORCH_AT[1] else 70))) ** 1.2
    return level + waver[x, y % TILE] * rough


def paint(cells, tall, reach, left=0, right=W):
    """Colour a layer by the fire, from one column up to another."""
    picture = Image.new('RGBA', (right - left, tall))
    for (x, y), (material, form) in cells.items():
        if material != 'glass' and left <= x < right and 0 <= y < tall:
            picture.putpixel((x - left, y), shade(material, light(x, y, reach, material in ('log', 'roof', 'floor')) + form - cast.get((x, y), 0) * bool(reach)))
    return picture


# ---------- the far end of the room ----------

# The same logs, the same boards, painted on from column W. What stands here is low, so that the wall over it is free.
rng = random.Random(23)
top = 0
for height in LOGS:
    x = W
    while x < WIDE:
        run = rng.randint(18, 52)
        a, b = 4 + rng.randint(0, 1), height - 7 + rng.randint(-1, 1)
        for column in range(x, min(x + run, WIDE)):
            for d in range(height):
                wall[column, top + d] = ('log', -1.5 if d == 0 else -0.5 if d < a else 0 if d < b else 0.5 if d < height - 2 else 0 if d < height - 1 else -0.5)
        x += run
    for _ in range(3):
        x, y, length = rng.randint(W + 2, WIDE - 40), top + rng.randint(5, height - 5), rng.randint(8, 34)
        line(wall, ((x, y), (x + length, y)), 'log', -0.5)
    for d in range(height):  # the corner post, where the room ends
        for x in range(WIDE - 6, WIDE):
            wall[x, top + d] = ('log', -2.5 if x == WIDE - 6 else 0.5 if x == WIDE - 5 else 0 if x < WIDE - 2 else -1)
    top += height
for y in range(0, TILE, 2):
    x = W
    while x < WIDE:
        run, amount = rng.randint(5, 24), rng.uniform(-0.15, 0.15)
        for column in range(x, x + run):
            waver[column, y] = waver[column, y + 1] = amount
        x += run
room |= {(x, y): wall[x, y % TILE] for y in range(H) for x in range(W, WIDE)}
block(room, W, FLOOR - 4, WIDE - 1, FLOOR - 1, 'wood', -0.5)
block(room, W, FLOOR - 4, WIDE - 1, FLOOR - 4, 'wood', 0.5)
for y in range(FLOOR, H):
    depth = (y - VANISH[1]) / (FLOOR - VANISH[1])
    for x in range(W, WIDE):
        across = (min(VANISH[0] + (x - VANISH[0]) / depth, W) if VANISH[0] + (x - VANISH[0]) / depth < W else x - (W - VANISH[0]) * (depth - 1))  # past the hearth's end the boards lie side by side
        board = int((across - VANISH[0]) / 13 + 40)
        near = (across - VANISH[0]) % 13
        room[x, y] = ('floor', -1 if near < 1 or abs((y - FLOOR) - ends[board]) < 0.5 else tones[board] if y - FLOOR < ends[board] else tones[board + 1])
block(room, W, FLOOR, WIDE - 1, FLOOR, 'floor', -1.5)
for _ in range(22):  # the lamp in the polish of the boards
    y = FLOOR + 10 + int(rng.random() ** 1.4 * 36)
    x = round(LAMP_AT[0] - 6 + rng.gauss(0, 10 + (y - FLOOR) * 0.4))
    line(room, ((x, y), (x + rng.randint(2, 6), y)), 'floor', 1.5)

# A second window, the first one's sister, a little smaller.
vx, vy, vw, vh = WINDOW2 = (247, FLOOR - 73, 30, 37)
block(room, vx - 3, vy - 3, vx + vw + 2, vy + vh + 2, 'wood', 0.5)
block(room, vx - 3, vy - 4, vx + vw + 2, vy - 4, 'wood', 1)
block(room, vx - 3, vy - 3, vx - 3, vy + vh, 'wood', 1.5)
block(room, vx - 1, vy - 1, vx + vw, vy + vh, 'wood', -1)
block(room, vx, vy, vx + vw - 1, vy + vh - 1, 'glass')
block(room, vx + vw // 2 - 1, vy, vx + vw // 2, vy + vh - 1, 'wood', 0)
block(room, vx, vy + 17, vx + vw - 1, vy + 18, 'wood', 0)
block(room, vx - 5, vy + vh + 1, vx + vw + 4, vy + vh + 1, 'wood', 1.5)
block(room, vx - 5, vy + vh + 2, vx + vw + 4, vy + vh + 3, 'wood', 0)
block(room, vx - 4, vy + vh + 4, vx + vw + 3, vy + vh + 5, 'log', -1.5)

# A low bookcase, two boards of books.
bx, bw, bt = 290, 40, FLOOR - 34
shadow([(bx - 6, FLOOR + 1), (bx + bw, FLOOR + 1), (bx + bw - 1, FLOOR + 7), (bx - 9, FLOOR + 9)], 1.5)
case = {}
block(case, bx, bt + 2, bx + bw - 1, FLOOR + 4, 'wood', 0)
block(case, bx + 3, bt + 5, bx + bw - 4, FLOOR + 1, 'soot', 0.5)
block(case, bx - 1, bt, bx + bw, bt + 1, 'wood', 1)
block(case, bx + 1, bt + 19, bx + bw - 2, bt + 20, 'wood', 0.5)
block(case, bx, FLOOR + 1, bx + bw - 1, FLOOR + 4, 'wood', -0.5)
for foot, tallest in ((bt + 18, 12), (FLOOR, 13)):
    x = bx + 4
    while x < bx + bw - 6:
        if rng.random() < 0.12 and x > bx + 10:  # one leans where another was taken out
            line(case, ((x + 3, foot), (x, foot - tallest + 3)), 'red', 0.5)
            line(case, ((x + 4, foot), (x + 1, foot - tallest + 3)), 'red', -0.5)
            x += 6
            continue
        thick, high, material = rng.choice((2, 2, 3, 3, 4)), tallest - rng.randint(0, 4), rng.choice(('red', 'blue', 'cloth', 'wool', 'leaf', 'fur'))
        block(case, x, foot - high + 1, min(x + thick - 1, bx + bw - 5), foot, material, 0 if material != 'wool' else -0.5)
        block(case, x, foot - high + 1, x, foot, material, -1)
        if thick > 2:
            block(case, x + 1, foot - high + 3, min(x + thick - 1, bx + bw - 5), foot - high + 3, 'brass', 0)
        x += thick
stand(case, 1, 0.8, 'case')

# Two rods and a net leaning between the bookcase and the bench.
for foot, head in ((334, 336), (338, 339)):
    line(room, ((foot, FLOOR + 3), ((foot + head) / 2, FLOOR - 26), (head, FLOOR - 55)), 'wood', 1)
    block(room, foot - 1, FLOOR - 9, foot + 1, FLOOR + 3, 'wood', 0.5)
    block(room, foot, FLOOR - 12, foot + 2, FLOOR - 10, 'brass', 0.5)

# The workbench: a thick top on square legs, a drawer, a tackle box and a bucket under it.
tx, tw, tt = 345, 56, FLOOR - 27
shadow([(tx - 8, FLOOR + 6), (tx + tw - 4, FLOOR + 6), (tx + tw + 6, FLOOR + 16), (tx - 16, FLOOR + 17)], 1.5)
bench = {}
block(bench, tx + 3, tt + 4, tx + tw - 4, tt + 10, 'wood', -0.5)
block(bench, tx + 17, tt + 5, tx + 36, tt + 9, 'wood', 0)
block(bench, tx + 25, tt + 7, tx + 28, tt + 7, 'brass', 1.5)
for x in (tx + 3, tx + tw - 8):
    block(bench, x, tt + 4, x + 4, FLOOR + 9, 'wood', 0)
    block(bench, x, tt + 4, x, FLOOR + 9, 'wood', -1)
block(bench, tx + 3, FLOOR - 1, tx + tw - 4, FLOOR + 1, 'wood', 0)
block(bench, tx, tt, tx + tw - 1, tt + 3, 'wood', 0.5)
block(bench, tx, tt, tx + tw - 1, tt, 'wood', 1.5)
stand(bench, 1, 0.8, 'bench')
under = {}
block(under, tx + 11, FLOOR - 9, tx + 26, FLOOR - 2, 'red', 0)
block(under, tx + 11, FLOOR - 9, tx + 26, FLOOR - 8, 'red', 1)
block(under, tx + 17, FLOOR - 11, tx + 20, FLOOR - 11, 'brass', 0.5)
block(under, tx + 18, FLOOR - 7, tx + 19, FLOOR - 6, 'brass', 1.5)
shape(under, [(tx + 32, FLOOR - 11), (tx + 44, FLOOR - 11), (tx + 42, FLOOR - 2), (tx + 34, FLOOR - 2)], 'grey', -0.5)
block(under, tx + 32, FLOOR - 11, tx + 44, FLOOR - 11, 'grey', 1)
stand(under, 1, 0.5, 'bench')
# On it, always: the lamp, and a spool of line.
lx, ly = LAMP_AT[0], tt - 1
lamp = {}
block(lamp, lx - 4, ly - 1, lx + 4, ly, 'brass', 0)
block(lamp, lx - 2, ly - 4, lx + 2, ly - 2, 'brass', 1)
block(lamp, lx - 3, ly - 14, lx + 3, ly - 5, 'amber')
block(lamp, lx - 1, ly - 12, lx + 1, ly - 6, 'white')
block(lamp, lx - 2, ly - 16, lx + 2, ly - 15, 'brass', 0.5)
line(lamp, ((lx - 4, ly - 14), (lx - 4, ly - 6)), 'crystal', 1)
line(lamp, ((lx + 4, ly - 14), (lx + 4, ly - 6)), 'crystal', 1)
stand(lamp, 1, 0)
spool = {}
block(spool, tx + 3, ly - 4, tx + 7, ly, 'leaf', 0.5)
block(spool, tx + 2, ly - 5, tx + 8, ly - 5, 'wood', 1)
block(spool, tx + 2, ly, tx + 8, ly, 'wood', 0)
stand(spool, 1, 0.5)

# The bunk, along the wall to the corner: a plain frame, a mattress, a wool blanket, a pillow at the far end.
ux, ue, uf = 408, WIDE - 8, FLOOR + 9  # its first and last column, and the floor under it
shadow([(ux - 4, uf - 4), (ue, uf - 4), (ue + 2, uf + 6), (ux + 6, uf + 6)], 1.5)
bunk = {}
for x in (ux, ue - 4):
    block(bunk, x, uf - (28 if x == ux else 38), x + 4, uf, 'wood', 0)
    block(bunk, x + 4, uf - (28 if x == ux else 38), x + 4, uf, 'wood', -1)
    block(bunk, x - 1, uf - (29 if x == ux else 39), x + 5, uf - (28 if x == ux else 38), 'wood', 1)
block(bunk, ux + 5, uf - 14, ue - 5, uf - 8, 'wood', 0)
block(bunk, ux + 5, uf - 14, ue - 5, uf - 14, 'wood', 1)
block(bunk, ux + 5, uf - 7, ue - 5, uf - 3, 'soot', 0)
block(bunk, ux + 5, uf - 22, ue - 5, uf - 15, 'wool', -0.5)
stand(bunk, -1, 0.8, 'bunk')
pillow = {}
block(pillow, ue - 18, uf - 28, ue - 6, uf - 22, 'wool', 0.5)
block(pillow, ue - 18, uf - 23, ue - 6, uf - 22, 'wool', -0.5)
soften(pillow, 1)
stand(pillow, -1, 0.5, 'bunk')


def blanket(tones, fringe=False):
    """Laid over the bunk and hanging down its side, in stripes across it."""
    layer = {}
    for x in range(ux + 6, ue - 20):
        material, form = tones(x - ux - 6)
        sag = round(math.sin(x / 5) * 0.8)
        for y in range(uf - 24, uf - 9 + sag):
            layer[x, y] = (material, form + (1 if y < uf - 21 else -0.5 if (x + y // 3) % 9 == 0 else 0))
        if fringe and x % 2:
            layer[x, uf - 9 + sag] = ('wool', 0)
    block(layer, ue - 21, uf - 24, ue - 20, uf - 10, 'wool', 0.5)  # the sheet, turned back
    return layer


stand(blanket(lambda i: ('cloth', -0.5 if i % 11 else -1)), -1, 0.5)

# In front of it all, nearest to us, an old trunk: a dark mass with a lit edge, as the near chair is at the other end.
trunk = {}
qx, qy, qw = 296, H - 45, 66
shadow([(qx - 8, H - 12), (qx + qw + 4, H - 12), (qx + qw + 10, H - 2), (qx - 14, H - 2)], 1.5)
shape(trunk, [(qx + 4, qy), (qx + qw - 1, qy), (qx + qw + 3, qy + 9), (qx, qy + 9)], 'wood', 0)
block(trunk, qx, qy + 10, qx + qw + 3, H - 7, 'wood', -1)
block(trunk, qx, qy + 9, qx + qw + 3, qy + 10, 'wood', 0.5)
block(trunk, qx, qy + 18, qx + qw + 3, qy + 18, 'wood', -2)
for x in (qx + 8, qx + qw - 9):  # its straps
    block(trunk, x, qy + 10, x + 3, H - 7, 'fur', -1.5)
    line(trunk, ((x + 3, qy), (x, qy + 9)), 'fur', -0.5)
    line(trunk, ((x + 4, qy), (x + 1, qy + 9)), 'fur', -0.5)
    block(trunk, x, qy + 20, x + 3, qy + 22, 'brass', 0.5)
block(trunk, qx + qw // 2 - 2, qy + 14, qx + qw // 2 + 3, qy + 21, 'brass', -0.5)
for x, y in ((qx, H - 10), (qx + qw, H - 10), (qx, qy + 10), (qx + qw, qy + 10)):
    block(trunk, x, y, x + 3, y + 3, 'brass', -1)
stand(trunk, 1, 1, 'trunk')

# ---------- the entryway ----------

# The same logs and boards, painted on to the left of column 0, as far from the fire as the other end is.
rng = random.Random(31)
top = 0
for height in LOGS:
    x = -LEFT
    while x < 0:
        run = rng.randint(18, 52)
        a, b = 4 + rng.randint(0, 1), height - 7 + rng.randint(-1, 1)
        for column in range(x, min(x + run, 0)):
            for d in range(height):
                wall[column, top + d] = ('log', -1.5 if d == 0 else -0.5 if d < a else 0 if d < b else 0.5 if d < height - 2 else 0 if d < height - 1 else -0.5)
        x += run
    for _ in range(3):
        x, y, length = rng.randint(-LEFT + 8, -40), top + rng.randint(5, height - 5), rng.randint(8, 34)
        line(wall, ((x, y), (x + length, y)), 'log', -0.5)
    for d in range(height):  # the corner post
        for x in range(-LEFT, -LEFT + 6):
            wall[x, top + d] = ('log', -2.5 if x == -LEFT + 5 else 0.5 if x == -LEFT + 4 else 0 if x > -LEFT + 1 else -1)
    top += height
for y in range(0, TILE, 2):
    x = -LEFT
    while x < 0:
        run, amount = rng.randint(5, 24), rng.uniform(-0.15, 0.15)
        for column in range(x, min(x + run, 0)):
            waver[column, y] = waver[column, y + 1] = amount
        x += run
room |= {(x, y): wall[x, y % TILE] for y in range(H) for x in range(-LEFT, 0)}
block(room, -LEFT, FLOOR - 4, -1, FLOOR - 1, 'wood', -0.5)
block(room, -LEFT, FLOOR - 4, -1, FLOOR - 4, 'wood', 0.5)
for y in range(FLOOR, H):
    depth = (y - VANISH[1]) / (FLOOR - VANISH[1])
    for x in range(-LEFT, 0):
        straight = VANISH[0] + (x - VANISH[0]) / depth
        across = straight if straight > 0 else x + VANISH[0] * (depth - 1)  # past the hearth's end the boards lie side by side
        board = int((across - VANISH[0]) / 13 + 40)
        near = (across - VANISH[0]) % 13
        room[x, y] = ('floor', -1 if near < 1 or abs((y - FLOOR) - ends[board]) < 0.5 else tones[board] if y - FLOOR < ends[board] else tones[board + 1])

# Flagstones inside the door, where wet boots are taken off, with a board along their edge.
dx0, dx1, dt = -154, -112, FLOOR - 83  # the door leaf: first and last column, top row
flags = {}
shape(flags, [(dx0 - 14, FLOOR), (dx1 + 14, FLOOR), (dx1 + 24, FLOOR + 30), (dx0 - 24, FLOOR + 30)], 'stone', 0)
slabs = [(x + rng.uniform(-3, 3) + (r % 2) * 9, FLOOR + 3 + r * 8 + rng.uniform(-1, 1), rng.choice((-0.5, 0, 0.5))) for r in range(5) for x in range(dx0 - 34, dx1 + 34, 18)]
for x, y in flags:
    near = sorted((math.hypot((x - cx) * 0.5, y - cy), form) for cx, cy, form in slabs)
    room[x, y] = ('stone', -1.5 if near[1][0] - near[0][0] < 0.8 else near[0][1])
line(room, ((dx1 + 15, FLOOR), (dx1 + 25, FLOOR + 30)), 'wood', 0.5)
line(room, ((dx0 - 15, FLOOR), (dx0 - 25, FLOOR + 30)), 'wood', -0.5)
block(room, dx0 - 25, FLOOR + 31, dx1 + 25, FLOOR + 32, 'wood', 0.5)
block(room, dx0 - 25, FLOOR + 33, dx1 + 25, FLOOR + 33, 'floor', -2)
block(room, -LEFT, FLOOR, -1, FLOOR, 'floor', -1.5)

# The front door: upright planks in a heavy frame, two iron straps, a latch, and four small panes at the height of the eyes.
block(room, dx0 - 7, dt - 8, dx1 + 7, FLOOR, 'log', -2)
block(room, dx0 - 6, dt - 6, dx1 + 6, FLOOR, 'wood', 0)
block(room, dx0 - 9, dt - 10, dx1 + 9, dt - 5, 'wood', 0.5)  # the lintel
block(room, dx0 - 9, dt - 10, dx1 + 9, dt - 10, 'wood', 1.5)
block(room, dx0 - 9, dt - 4, dx1 + 9, dt - 4, 'log', -2)
block(room, dx1 + 6, dt - 3, dx1 + 6, FLOOR, 'wood', 1.5)
block(room, dx0 - 2, dt - 2, dx1 + 2, FLOOR, 'wood', -2.5)
for x in range(dx0, dx1 + 1):
    plank, edge = divmod(x - dx0, 7)
    for y in range(dt, FLOOR):
        grain = (y * 3 + plank * 17 + edge // 2 * 5) % 23 == 0
        room[x, y] = ('red', -2 if edge == 0 else (-0.5, 0, -0.5, 0.5, 0, -0.5, 0)[plank] + (0.5 if edge == 6 else 0) - 0.5 * grain)
for y in (dt + 38, FLOOR - 14):  # the straps, riveted, tapering from the hinge
    block(room, dx0 - 1, y, dx1 - 8, y + 2, 'soot', 0)
    block(room, dx0 - 1, y, dx1 - 8, y, 'grey', -0.5)
    block(room, dx1 - 7, y + 1, dx1 - 5, y + 1, 'soot', 0)
    for x in range(dx0 + 3, dx1 - 9, 8):
        room[x, y + 1] = ('grey', 1)
block(room, dx0, FLOOR - 6, dx1, FLOOR - 1, 'brass', -2)  # the kick plate
block(room, dx0, FLOOR - 6, dx1, FLOOR - 6, 'brass', -1)
block(room, dx1 - 6, dt + 45, dx1 - 3, dt + 53, 'brass', -1)
block(room, dx1 - 5, dt + 46, dx1 - 4, dt + 49, 'brass', 1.5)
line(room, ((dx1 - 11, dt + 48), (dx1 - 5, dt + 48)), 'brass', 1)
px, py, pw, ph = PANES = (dx0 + 11, dt + 9, 21, 22)
block(room, px - 3, py - 3, px + pw + 2, py + ph + 2, 'wood', 0)
block(room, px - 3, py - 3, px + pw + 2, py - 3, 'wood', 1)
block(room, px + pw + 2, py - 3, px + pw + 2, py + ph + 2, 'wood', 1)
block(room, px - 1, py - 1, px + pw, py + ph, 'wood', -1.5)
block(room, px, py, px + pw - 1, py + ph - 1, 'glass')
block(room, px + 10, py, px + 10, py + ph - 1, 'wood', 0.5)
block(room, px, py + 11, px + pw - 1, py + 11, 'wood', 0.5)
block(room, dx0 - 6, FLOOR, dx1 + 6, FLOOR + 2, 'wood', 0.5)  # the sill, worn in the middle
block(room, dx0 - 6, FLOOR, dx1 + 6, FLOOR, 'wood', 1)
block(room, dx0 + 12, FLOOR, dx1 - 12, FLOOR, 'wood', 1.5)

# A mat of rope before it.
mat = {}
shape(mat, [(dx0 + 1, FLOOR + 9), (dx1 - 1, FLOOR + 9), (dx1 + 5, FLOOR + 21), (dx0 - 5, FLOOR + 21)], 'wool', -1)
for x, y in mat:
    mat[x, y] = ('wool', -2 if y in (FLOOR + 9, FLOOR + 21) or (x + y * 2) % 4 == 0 else -1)
stand(mat, 1, 0)

# The lantern on its bracket.
lx2, ly2 = PORCH_AT
line(room, ((lx2 - 6, ly2 - 12), (lx2 + 1, ly2 - 12)), 'grey', 0)
line(room, ((lx2 - 6, ly2 - 15), (lx2 - 6, ly2 - 5)), 'grey', -0.5)
line(room, ((lx2 - 5, ly2 - 7), (lx2 - 2, ly2 - 11)), 'grey', -0.5)
block(room, lx2, ly2 - 11, lx2, ly2 - 9, 'grey', 0.5)
porch = {}
block(porch, lx2 - 2, ly2 - 8, lx2 + 2, ly2 - 7, 'brass', 0)
block(porch, lx2 - 4, ly2 - 6, lx2 + 4, ly2 - 5, 'brass', 0.5)
block(porch, lx2 - 3, ly2 - 4, lx2 + 3, ly2 + 4, 'amber')
block(porch, lx2 - 1, ly2 - 2, lx2 + 1, ly2 + 3, 'white')
block(porch, lx2 - 4, ly2 - 4, lx2 - 4, ly2 + 4, 'brass', -1)
block(porch, lx2 + 4, ly2 - 4, lx2 + 4, ly2 + 4, 'brass', -1)
block(porch, lx2 - 4, ly2 + 5, lx2 + 4, ly2 + 6, 'brass', 0)
stand(porch, 1, 0)

# Pegs with a coat, a scarf and a hat, over a low bench with boots under it.
gx, gw, gt = -80, 46, FLOOR - 62
block(room, gx, gt, gx + gw, gt + 4, 'wood', 0)
block(room, gx, gt, gx + gw, gt, 'wood', 1)
block(room, gx, gt + 5, gx + gw, gt + 5, 'log', -2)
for x in (gx + 5, gx + 17, gx + 29, gx + 41):
    block(room, x, gt + 2, x + 1, gt + 5, 'brass', 0)
coat = {}
shape(coat, [(gx + 3, gt + 5), (gx + 9, gt + 5), (gx + 14, gt + 10), (gx + 16, gt + 40), (gx - 3, gt + 40), (gx - 2, gt + 10)], 'leaf', 0)
shape(coat, [(gx - 2, gt + 10), (gx + 1, gt + 9), (gx + 1, gt + 31), (gx - 4, gt + 31)], 'leaf', -0.5)
shape(coat, [(gx + 11, gt + 9), (gx + 14, gt + 10), (gx + 17, gt + 31), (gx + 12, gt + 31)], 'leaf', 0.5)
line(coat, ((gx + 6, gt + 9), (gx + 6, gt + 40)), 'leaf', -1.5)
shape(coat, [(gx + 3, gt + 5), (gx + 9, gt + 5), (gx + 8, gt + 10), (gx + 4, gt + 10)], 'wool', -0.5)
for y in range(gt + 14, gt + 34, 6):
    coat[gx + 8, y] = ('brass', 1)
block(coat, gx + 9, gt + 25, gx + 12, gt + 25, 'leaf', -1.5)
stand(coat, -1, 0.8)
scarf = {}
block(scarf, gx + 20, gt + 4, gx + 23, gt + 27, 'red', 0)
block(scarf, gx + 24, gt + 5, gx + 26, gt + 21, 'red', -0.5)
for y in range(gt + 9, gt + 27, 5):
    block(scarf, gx + 20, y, gx + 23, y + 1, 'wool', 0)
    if y < gt + 20:
        block(scarf, gx + 24, y - 1, gx + 26, y, 'wool', -0.5)
for x in (gx + 20, gx + 22):
    scarf[x, gt + 28] = ('red', 0.5)
stand(scarf, -1, 0.5)
hat = {}
oval(hat, gx + 37, gt + 11, 9, 2.6, 'fur', -0.5)
shape(hat, [(gx + 32, gt + 10), (gx + 33, gt + 4), (gx + 36, gt + 3), (gx + 39, gt + 4), (gx + 42, gt + 10)], 'fur', 0)
block(hat, gx + 32, gt + 8, gx + 42, gt + 9, 'soot', 1)
stand(hat, -1, 1)
shadow([(gx - 6, FLOOR + 2), (gx + gw, FLOOR + 2), (gx + gw - 4, FLOOR + 11), (gx - 2, FLOOR + 11)], 1.5)
seat = {}
for x in (gx + 1, gx + gw - 5):
    block(seat, x, FLOOR - 15, x + 4, FLOOR + 5, 'wood', 0)
    block(seat, x, FLOOR - 15, x, FLOOR + 5, 'wood', -1)
block(seat, gx + 6, FLOOR - 14, gx + gw - 6, FLOOR - 12, 'wood', -1)
block(seat, gx - 2, FLOOR - 18, gx + gw + 1, FLOOR - 15, 'wood', 0.5)
block(seat, gx - 2, FLOOR - 18, gx + gw + 1, FLOOR - 18, 'wood', 1.5)
stand(seat, -1, 0.8)
boots = {}
for x, material in ((gx + 9, 'fur'), (gx + 17, 'fur'), (gx + 28, 'leaf'), (gx + 35, 'leaf')):
    block(boots, x, FLOOR - 9, x + 3, FLOOR + 3, material, -0.5)
    block(boots, x - 2, FLOOR, x + 3, FLOOR + 3, material, -0.5)
    block(boots, x, FLOOR - 9, x + 3, FLOOR - 9, material, 1)
    block(boots, x - 2, FLOOR + 4, x + 3, FLOOR + 4, 'soot', -1)
stand(boots, -1, 0.5)

# Firewood, stacked where the fire is near: round ends, the bark dark between them.
shadow([(-34, FLOOR + 1), (0, FLOOR + 1), (-4, FLOOR + 10), (-40, FLOOR + 10)], 1.5)
stack = {}
for r in range(5):
    for i in range(5 - (r > 2)):
        cx, cy = -27 + i * 6 + (r % 2) * 3 - (r == 3) * 0, FLOOR + 2 - r * 5.4
        oval(stack, cx, cy, 3.4, 3.1, 'soot', 0.5)
        oval(stack, cx, cy, 2.4, 2.2, 'wood', rng.choice((0, 0.5, 1)))
        stack[round(cx), round(cy)] = ('wood', -1)
stand(stack, 1, 0.5)

OUT.mkdir(exist_ok=True)
paint(wall, TILE, 0, -LEFT, 0).save(OUT / 'door-wall.png', optimize=True)
paint(wall, TILE, 0).save(OUT / 'wall.png', optimize=True)
paint(wall, TILE, 0, W, WIDE).save(OUT / 'far-wall.png', optimize=True)

# Beyond the window: two lines of hills and a thread of lake, all of them only a dark film over the sky the app puts behind.
rng = random.Random(8)
film = {}
for x in range(ww):
    ridge = 24 - round(4 * math.sin(x / 9 + 0.6) + 2 * math.sin(x / 4))
    pines = 32 - round(2.5 * math.sin(x / 5 + 1)) - (rng.choice((0, 1, 1, 2)) if x % 5 else rng.choice((2, 3, 5)))
    for y in range(wh):
        film[wx + x, wy + y] = (24, 26, 52, 205 if y >= pines and y < 36 else 120 if y >= 36 else 100 if y >= ridge else 34)
for x in range(vw):
    ridge = 21 - round(4 * math.sin(x / 8 + 2.4) + 2 * math.sin(x / 3.4))
    pines = 28 - round(2 * math.sin(x / 6)) - (rng.choice((0, 1, 1, 2)) if x % 5 else rng.choice((2, 3, 5)))
    for y in range(vh):
        film[vx + x, vy + y] = (24, 26, 52, 205 if y >= pines and y < 31 else 120 if y >= 31 else 100 if y >= ridge else 34)
for x in range(pw):
    pines = 14 - (rng.choice((0, 1, 2)) if x % 4 else rng.choice((3, 5)))
    for y in range(ph):
        film[px + x, py + y] = (24, 26, 52, 205 if y >= pines and y < 18 else 120 if y >= 18 else 34)
picture = paint(room, H, 1, -LEFT, 0)
for (x, y), colour in film.items():
    if x < 0 and room[x, y][0] == 'glass':
        picture.putpixel((x + LEFT, y), colour)
picture.save(OUT / 'door-room.png', optimize=True)
picture = paint(room, H, 1, W, WIDE)
for (x, y), colour in film.items():
    if x >= W and room[x, y][0] == 'glass':
        picture.putpixel((x - W, y), colour)
picture.save(OUT / 'far-room.png', optimize=True)
for i, reach in enumerate(BREATH):
    picture = paint(room, H, reach)
    for spot, colour in film.items():
        if 0 <= spot[0] < W and room[spot][0] == 'glass':
            picture.putpixel(spot, colour)
    picture.save(OUT / f'room-{i}.png', optimize=True)

# ---------- the roof ----------

# Boards across, rafters coming toward us, and one long beam where the roof meets the wall. The fire barely reaches it.
roof = {}
block(roof, -LEFT, 0, WIDE - 1, CEILING - 1, 'roof', -1)
y, gap = CEILING - 9, 6
while y > 0:
    block(roof, -LEFT, y, WIDE - 1, y, 'roof', -1.75)
    y, gap = y - gap, gap + 3
for x in (-148, -92, -36, 20, 76, 132, 188, 244, 300, 356, 412, 468):
    # Each rafter shows its underside and the flank that faces the middle of the room; it widens as it comes toward us.
    slant, inner = max(-1.55, min(1.55, (x - 120) / 80)),  -1 if x > 120 else 1
    far = lambda side: (x + side * 1.9 + slant * CEILING * 0.9, 0)
    shape(roof, [(x - 5, CEILING), (x + 5, CEILING), far(5), far(-5)], 'roof', 0.5)
    shape(roof, [(x + inner * 2, CEILING), (x + inner * 5, CEILING), far(inner * 5), far(inner * 2)], 'roof', 1.5)
    line(roof, ((x + inner * 2, CEILING), far(inner * 2)), 'roof', 2)
    line(roof, ((x - inner * 6, CEILING), (far(-inner * 5)[0] - inner, 0)), 'roof', -2)
block(roof, -LEFT, CEILING - 9, WIDE - 1, CEILING - 1, 'roof', 1)
block(roof, -LEFT, CEILING - 10, WIDE - 1, CEILING - 10, 'roof', -2)
block(roof, -LEFT, CEILING - 3, WIDE - 1, CEILING - 2, 'roof', 2)
block(roof, -LEFT, CEILING - 1, WIDE - 1, CEILING - 1, 'roof', -1.5)
for name, left, right in (('door-ceiling', -LEFT, 0), ('ceiling', 0, W), ('far-ceiling', W, WIDE)):
    picture = paint({spot: cell for spot, cell in roof.items() if spot[1] < CEILING}, CEILING + SHADOW, 0, left, right)
    for y in range(SHADOW):
        for x in range(left, right):
            picture.putpixel((x - left, CEILING + y), (22, 18, 32, max(0, 150 - 38 * int((y + waver[x, y] * 14) / 3.6)) if y < SHADOW - 1 else 0))
    picture.save(OUT / f'{name}.png', optimize=True)

# ---------- the flames ----------

# A few tongues, each a leaning spindle that sways and stretches once round the loop, drawn four times from outer tone to core; two sparks above.
FW, FH = 37, 32
fire = Image.new('RGBA', (FW * 4, FH))
TONGUES = ((18, 24, 6.2, 0), (10, 17, 4.6, 2.1), (26, 19, 4.8, 4.2), (4, 9, 2.8, 1), (32, 10, 3, 3.3))  # column, height, half width, where in the loop it starts
for frame in range(4):
    beat = frame * math.pi / 2
    for tone, size in (('o', 1), ('f', 0.8), ('y', 0.54), ('w', 0.29)):
        for cx, height, girth, start in TONGUES:
            tall = height * size * (1 + 0.13 * math.sin(beat + start))
            for d in range(round(tall)):
                t = d / tall
                half = girth * size * (1 - t) ** 0.8 * (0.9 + 1.4 * t * (1 - t))
                sway = 2.4 * t * math.sin(beat + start + t * 3)
                for x in range(round(cx + sway - half), round(cx + sway + half) + 1):
                    if 0 <= x < FW:
                        fire.putpixel((frame * FW + x, FH - 1 - d), rgb(FLAME[tone]) + (255,))
    for x, y in ((12 + frame, 9 - 2 * frame), (24 - frame % 2, 8 - (2 * frame + 3) % 8)):
        fire.putpixel((frame * FW + x, max(0, y)), rgb(FLAME['y']) + (255,))
fire.save(OUT / 'fire.png', optimize=True)

# ---------- what he can win for the room ----------

# One thing in each place at a time. By the fire: rug, mantel_l, mantel_r, table, hearth, floor, wall, window, chair, ceiling. At the far end:
# sill, nook (by the second window), shelf (on the bookcase), bench, bunk, bedside. Small things are
# written out pixel by pixel; the letters are materials and how far they turn to the light.
KEY = {
    'D': ('wood', -1.5), 'd': ('wood', -0.5), 'w': ('wood', 0.5), 'W': ('wood', 1.5), 'b': ('brass', -1), 'y': ('brass', 0.5), 'Y': ('brass', 2),
    'r': ('red', -0.5), 'R': ('red', 1.5), 't': ('cloth', -0.5), 'T': ('cloth', 1), 'c': ('wool', -0.5), 'C': ('wool', 1), 'l': ('leaf', -0.5), 'L': ('leaf', 1), 'j': ('leaf', 2),
    'u': ('blue', -0.5), 'U': ('blue', 1), 'V': ('blue', 2), 's': ('stone', 0), 'k': ('soot', -1.5), 'g': ('fur', -1), 'G': ('fur', 0), 'O': ('fur', 1.5), 'z': ('grey', -1.5), 'a': ('grey', 0), 'A': ('grey', 1.5), 'q': ('crystal', 0), 'Q': ('crystal', 1.5),
    '*': ('white', 0), '+': ('amber', 0), '-': ('ember', 0), '!': ('spark', 0),
}


def written(rows, x, y):
    """A layer from written pixels, its top-left corner at (x, y)."""
    return {(x + i, y + j): KEY[tone] for j, row in enumerate(rows) for i, tone in enumerate(row) if tone != '.'}


def rug(kind, cx, cy, rx, ry):
    """A rug on the floor: red with one pale line, braided in rings of many colours, or a blue woven one with fringed ends."""
    layer = {}
    for y in range(round(cy - ry), round(cy + ry) + 1):
        for x in range(round(cx - rx * 1.1), round(cx + rx * 1.1) + 1):
            if kind == 'blue':
                v = (y - cy) / ry
                u = (x - cx) / (rx * (1 + 0.1 * v))
                if abs(u) > 1:
                    continue
                stripe = abs(u)
                diamond = abs(abs(u) - 0.3) * 3.4 + abs(v) * 0.9
                layer[x, y] = ('wool', 0 if y % 2 else -1) if stripe > 0.95 else ('blue', -1) if stripe > 0.86 else ('wool', 0) if stripe > 0.81 else ('red', 0) if stripe > 0.75 else ('wool', 0) if diamond < 0.24 else ('blue', 1) if diamond < 0.62 else ('blue', -0.5) if abs(v) > 0.84 else ('blue', 0)
                continue
            reach = math.hypot((x - cx) / rx, (y - cy) / ry)
            if reach > 1:
                continue
            if kind == 'red':
                layer[x, y] = ('red', -1) if reach > 0.94 else ('red', 0.5) if reach > 0.82 else ('wool', -1) if reach > 0.74 else ('red', -0.5) if reach > 0.66 else ('red', 0)
            else:  # the braid: every ring a cord, its strands a shade apart
                ring = int(reach * (8 if rx > 30 else 6))
                strand = int(math.atan2((y - cy) / ry, (x - cx) / rx) * (ring + 1) * (3 if rx > 30 else 1.5)) % 2
                layer[x, y] = ((('wool', -1.5), ('red', -0.5), ('wool', -1), ('blue', -0.5), ('leaf', -0.5), ('wool', -1), ('red', -0.5), ('blue', -1))[ring % 8][0], (-1.5, -0.5, -1, -0.5, -0.5, -1, -0.5, -1)[ring % 8] + strand * 0.5)
    return layer


def guitar(x, foot, s):
    """Leaning back against the wall, its neck to the right."""
    layer = {}
    lean = lambda up: x + up * 0.16
    for up in range(round(17 * s), round(37 * s)):
        block(layer, round(lean(up)) - 1, foot - up, round(lean(up)) + 1, foot - up, 'wood', -1.5 if up % 4 else 0)
    block(layer, round(lean(37 * s)) - 2, foot - round(42 * s), round(lean(37 * s)) + 2, foot - round(37 * s), 'wood', -0.5)
    for side in (-3, 3):
        for up in (38.5, 40.5):
            layer[round(lean(37 * s)) + side, foot - round(up * s)] = ('brass', 1.5)
    for grow, form in ((1, -1.5), (0, 1.5)):
        oval(layer, lean(8 * s), foot - 8.5 * s, 7.6 * s + grow, 7.6 * s + grow, 'fur', form)
        oval(layer, lean(18 * s), foot - 18 * s, 5.4 * s + grow, 5.4 * s + grow, 'fur', form)
    oval(layer, lean(14 * s), foot - 14 * s, 2.4 * s, 2.4 * s, 'soot', -1)
    block(layer, round(lean(5 * s)) - 3, foot - round(5 * s), round(lean(5 * s)) + 3, foot - round(5 * s), 'wood', -1)
    line(layer, ((lean(6 * s), foot - 6 * s), (lean(36 * s), foot - 36 * s)), 'wool', 0.5)
    return layer


def fern(x, foot, s):
    """A fern in a clay pot."""
    layer = {}
    for k, (reach, rise) in enumerate(((-13, 8), (13, 9), (-11, 15), (11, 16), (-8, 20), (8, 19), (-3, 23), (4, 23), (-14, 3), (14, 4))):
        for i in range(25):
            t = i / 24
            px, py = x + reach * s * t, foot - 10 * s - rise * s * math.sin(t * 2.75) * 1.05
            tone = ('leaf', (0, 1, -0.5, 1.5, 0.5)[k % 5] + (0.5 if t > 0.6 else -0.5))
            layer[round(px), round(py)] = tone
            if i % 2 and 0.15 < t < 0.95:
                layer[round(px), round(py) - 1] = tone
                layer[round(px), round(py) + 1] = ('leaf', tone[1] - 1)
    shape(layer, ((x - 6 * s, foot - 9 * s), (x + 6 * s, foot - 9 * s), (x + 4 * s, foot), (x - 4 * s, foot)), 'red', 0)
    block(layer, round(x + 2 * s), round(foot - 8 * s), round(x + 4 * s), foot - 1, 'red', 1)
    block(layer, round(x - 7 * s), round(foot - 11 * s), round(x + 7 * s), round(foot - 9 * s), 'red', 1)
    return layer


def gramophone(x, foot, s):
    """A brass horn over a wooden box."""
    layer = {}
    block(layer, round(x - 9 * s), round(foot - 9 * s), round(x + 9 * s), foot, 'wood', 0)
    block(layer, round(x - 10 * s), round(foot - 10 * s), round(x + 10 * s), round(foot - 9 * s), 'wood', 1.5)
    block(layer, round(x - 10 * s), foot - 1, round(x + 10 * s), foot, 'wood', -0.5)
    block(layer, round(x - 6 * s), round(foot - 6 * s), round(x + 6 * s), round(foot - 3 * s), 'wood', -1)
    oval(layer, x - 1, foot - 11 * s, 7 * s, 1.6 * s, 'soot', -1)
    line(layer, ((x + 7 * s, foot - 10 * s), (x + 9 * s, foot - 15 * s), (x + 7 * s, foot - 18 * s)), 'brass', 1)
    shape(layer, ((x + 8 * s, foot - 19 * s), (x + 6 * s, foot - 16 * s), (x - 8 * s, foot - 17 * s), (x - 1 * s, foot - 33 * s)), 'brass', 0)
    shape(layer, ((x + 8 * s, foot - 19 * s), (x + 7 * s, foot - 18 * s), (x - 5 * s, foot - 23 * s), (x - 1 * s, foot - 33 * s)), 'brass', 1)
    for grow, material, form in ((0, 'brass', 2), (-1.4, 'brass', 0), (-3, 'brass', -1), (-5, 'soot', -0.5)):  # the open mouth, turned to us
        for dy in range(-12, 13):
            for dx in range(-12, 13):
                u, v = dx * 0.86 + dy * 0.5, dy * 0.86 - dx * 0.5
                if (u / (6 * s + grow * 0.8)) ** 2 + (v / (9 * s + grow)) ** 2 <= 1 and 6 * s + grow * 0.8 > 0.5:
                    layer[round(x - 5 * s + dx), round(foot - 25 * s + dy)] = (material, form)
    return layer


def lake_map(x, y, w, h):
    """An old chart of the lake in a frame."""
    layer = {}
    block(layer, x, y, x + w - 1, y + h - 1, 'wood', 1)
    block(layer, x + w - 1, y + 1, x + w - 1, y + h - 1, 'wood', -0.5)
    block(layer, x, y + h - 1, x + w - 1, y + h - 1, 'wood', -0.5)
    block(layer, x + 2, y + 2, x + w - 3, y + h - 3, 'wool', 0.5)
    for j in range(h - 6):
        t = j / (h - 7)
        middle, half = x + w * (0.42 + 0.16 * math.sin(t * 5)), (w - 8) * 0.5 * math.sin(math.pi * min(1, t * 1.02 + 0.06)) ** 0.7
        for i in range(round(middle - half), round(middle + half) + 1):
            if x + 2 < i < x + w - 3:
                layer[i, y + 3 + j] = ('blue', 0.5 if i > middle - half + 1 else -0.5)
    layer[round(x + w * 0.5), round(y + h * 0.45)] = layer[round(x + w * 0.5) + 1, round(y + h * 0.45)] = ('leaf', 0)  # an island
    layer[x + w - 5, y + h - 6] = layer[x + w - 4, y + h - 5] = layer[x + w - 4, y + h - 7] = layer[x + w - 6, y + h - 5] = layer[x + w - 6, y + h - 7] = ('red', 1.5)
    layer[x + 4, y + 4] = layer[x + 4, y + 5] = layer[x + 3, y + 5] = layer[x + 5, y + 5] = ('wood', -0.5)
    return layer


def snowshoes(x, y, s):
    """A pair, hung by their toes: bent wood, a net of gut, a long tail."""
    layer = {}
    for side in (-1, 1):
        cx = round(x + side * 4.7 * s)
        for j in range(round(35 * s)):
            t = j / (35 * s)
            half = 4.4 * s * (math.sqrt(max(0.1, 1 - ((t - 0.3) / 0.3) ** 2)) if t < 0.3 else math.cos((t - 0.3) / 0.46 * math.pi / 2) ** 0.8 if t < 0.74 else 0)
            left, right = round(cx - half), round(cx + half)
            for i in range(left, right + 1):
                layer[i, y + j] = ('wood', 1.5 if i == right else 0.5) if i in (left, right) or j == 0 else ('wood', 0.5) if j in (round(8 * s), round(17 * s)) else ('wool', -1) if (i - cx + j) % 4 == 0 or (i - cx - j) % 4 == 0 else ('log', -1.5)
        block(layer, cx - 2, y + round(12 * s), cx + 2, y + round(12 * s) + 1, 'red', 0.5)
    return layer


def oars(x, y, s):
    """Two oars standing against the wall, blades up, leaning a little apart."""
    layer = {}
    for side in (-1, 1):
        for j in range(round(40 * s)):
            t = j / (40 * s)
            cx = round(x + side * (6 - 3.2 * t) * s)
            half = (1 if j == 0 else 2 if j < 13 * s else 1 if j < 15 * s else 0)
            for i in range(cx - half, cx + half + 1):
                layer[i, y + j] = ('red', 0.5) if t < 0.1 else ('wool', 0) if t < 0.14 else ('wood', 0 if i == cx and half else 1.5 if i > cx else 1)
            if not half:
                layer[cx + 1, y + j] = ('wood', -0.5)
            if 0.62 < t < 0.68 or t > 0.93:
                block(layer, cx - 1, y + j, cx + 1, y + j, 'brass' if t < 0.7 else 'wood', 0)
    return layer


def curtains(x, y, w, h):
    """A pair on a brass rod, tied back low."""
    layer = {}
    folds = (0.5, 1, 0, -1, 0, 1, 0, -1, 0.5, 0)
    for j in range(h):
        t = j / (h - 1)
        wide = w * (0.36 - 0.17 * math.sin(math.pi * min(1, t / 0.72) / 2) ** 2) if t < 0.72 else w * (0.19 + 0.09 * (t - 0.72) / 0.28)
        for i in range(round(wide)):
            form = folds[int(i / wide * 8)] - (0.5 if t > 0.76 else 0)
            tone = ('wool', 0.5) if 0.69 < t < 0.75 else ('red', form)
            layer[x + i, y + 2 + j] = tone
            layer[x + w - 1 - i, y + 2 + j] = (tone[0], tone[1] + 0.5)
    block(layer, x - 1, y, x + w, y + 1, 'brass', 0)
    block(layer, x - 1, y, x + w, y, 'brass', 1.5)
    for end in (x - 2, x + w + 1):
        block(layer, end, y - 1, end, y + 2, 'brass', 1.5)
    return layer


def stained_glass(x, y, w, h):
    """A gold fish under a low sun: coloured glass that lets the sky through, with lead between the colours."""
    def colour(i, j):
        u, v = (i + 0.5) / w, (j + 0.5) / h
        body = ((u - 0.46) / 0.3) ** 2 + ((v - 0.62) / 0.115) ** 2
        if body < 1:
            return 'gold' if v < 0.62 else 'cream'
        if 0.72 < u < 0.94 and abs(v - 0.62) < (u - 0.70) * 0.55:
            return 'red'
        if math.hypot((u - 0.66) * w / h, v - 0.24) < 0.14:
            return 'cream'
        if v < 0.44:
            return ('rose', 'gold', 'rose', 'plum')[int((math.atan2(v - 0.5, u - 0.62) + 3.2) * 1.9) % 4]
        return ('teal', 'blue')[int(v * 9 + math.sin(u * 7) * 0.7) % 2]
    layer = {}
    for j in range(h):
        for i in range(w):
            here = colour(i, j)
            lead = i + 1 < w and colour(i + 1, j) != here or j + 1 < h and colour(i, j + 1) != here
            layer[x + i, y + j] = ('stain', 'lead' if lead else here)
    layer[x + round(w * 0.27), y + round(h * 0.6)] = ('stain', 'lead')  # its eye
    return layer


STAIN = {'gold': (240, 178, 72, 205), 'cream': (250, 226, 160, 200), 'red': (196, 78, 58, 205), 'rose': (206, 112, 96, 190), 'plum': (120, 74, 122, 195), 'teal': (62, 140, 132, 195), 'blue': (58, 98, 160, 200), 'lead': (28, 24, 36, 255)}


def wreath(cx, cy, r):
    """Fir and berries, with a red bow."""
    layer = {}
    chance = random.Random(3)
    for y in range(cy - r - 1, cy + r + 2):
        for x in range(cx - r - 1, cx + r + 2):
            far = math.hypot(x - cx, y - cy)
            if r * 0.52 < far + chance.uniform(-0.7, 0.7) < r + 0.3:
                layer[x, y] = ('leaf', chance.choice((-0.5, 0, 0.5, 1)) + (0.5 if y > cy else 0))
    for turn in range(0, 360, 45):
        layer[round(cx + math.cos(math.radians(turn + 20)) * r * 0.78), round(cy + math.sin(math.radians(turn + 20)) * r * 0.78)] = ('red', 2.5)
    layer.update(written(('RR...RR', 'RrR.RrR', '.RRrRR.', '..RrR..', '.RR.RR.', '.R...R.'), cx - 3, cy + round(r * 0.6)))
    return layer


STAR = ('....*....', '....*....', '...*+*...', '*******+*', '.*+***+*.', '..*+*+*..', '..*****..', '.**+.+**.', '.*.....*.')


def stars(spots, foot):
    """Paper stars on threads from the rafters: (column, rows above the foot)."""
    layer = {}
    for x, up in spots:
        block(layer, x + 4, 0, x + 4, foot - up, 'roof', 1.5)
        layer.update(written(STAR, x, foot - up))
    return layer


def quilt(corner, ahead, aside, a, s, h, lean):
    """Patchwork thrown over the back of a chair."""
    layer = {}
    patches = (('wool', 0), ('red', 0), ('blue', 0.5), ('fur', 0), ('leaf', 0.5))
    for row in range(h[0], h[1], 5):
        for column in range(s[0], s[1], 5):
            material, form = patches[(row // 5 * 2 + column // 5) % 5]
            brick(layer, corner, ahead, aside, a, (column, column + 5), (row, min(h[1], row + 5)), material, (form + 0.5, form - 1.5, form - 0.5), lean)
    for (x, y) in [spot for spot in layer if (spot[0], spot[1] + 1) not in layer and spot[0] % 2]:
        layer[x, y + 1] = ('wool', -1)
    return layer


shelf_l = lambda rows: written(rows, 107 - len(rows[0]) // 2, shelf - len(rows))
shelf_r = lambda rows: written(rows, 164 - len(rows[0]) // 2, shelf - len(rows))

CLOCK = ('.....wWw.....', '...wwWWWWw...', '..wWCCCCCWd..', '.wWCCCkCCCWd.', '.wCCCCkCCCCd.', '.wCCCCkCCCCd.', '.wCCCCkkkCCd.', '.wcCCCCCCCcd.', '.wdcCCCCCcdd.', '.wwdcccccddd.', '.wwwdddddwdd.', '.wwybbbbbydd.', '.wwbbYybbbdd.', '.wwybbbbbydd.', 'WWWWWWWWWWWWw', 'ddddddddddddD')
BOTTLE = ('......QQQQQQQQQQ......', '...QQq....c....qQQ....', '..Qq...C.Cc.C....qQ...', '.Qq...CC.Cc.CC....qQQd', '.Q...CCC.Cc.CCC....qWd', '.q..CCCC.Cc.CCCC...qWd', '.q...wwwwwwwwwwW..qqqd', '.qq.UwwwwwwwwwUU..qq..', '..qUUuuUUUuuUUUuuqq...', '...qquuuuuuuuuuqq.....', '..WWqqqqqqqqqqqqWW....', '..ddd..........ddd....')
CANDLES = ('.......+.......', '.......*.......', '......+*.......', '.......k....+..', '......cCC...*..', '......cCC..+*..', '.+....cCC...k..', '.*....cCC..cCC.', '+*....cCC..cCC.', '.k....cCC..cCC.', 'cCC...cCC..cCC.', 'cCC...cCC..cCC.', 'cCC...cCC..cCC.', 'cCC..bcCCb.cCC.', 'yYYb.yYYYb.yYYb', '.bb...bbb...bb.')
CANDLES2 = ('...............', '.......+.......', '.......*+......', '.......k...+...', '......cCC...*..', '......cCC...*+.', '..+...cCC...k..', '.*....cCC..cCC.', '.*+...cCC..cCC.') + CANDLES[9:]
JAR = ('..ybbbbYb..', '..bbbbbbb..', '...QQqqq...', '..Q.....q..', '.Q.......q.', '.Q.......q.', '.Q.......q.', '.Q.......q.', '.Q.......q.', '.Q..l....q.', '.Q.lL.l..q.', '.QlLlLlL.q.', '.qlLLlLlLq.', '..qqqqqqq..')
TEAPOT = ('.......b........', '......uUV.......', '.....uUUVV..bb..', '.V..uuuuuuub..b.', '.UV.uUUUUVVuu..b', '..UUuUUUUUVVu..b', '...UUUUCCUUVu..b', '...uUUCUUCUUu.b.', '....uUUCCUUUbb..', '....uuUUUUUu....', '.....uuuuuu.....')
LAMP = ('....QQQ....', '....Q.q....', '....Q.q....', '...Q...q...', '...Q.+.q...', '..Q..*..q..', '..Q.+*+.q..', '..Q.+*+.q..', '...Q.-.q...', '...yYbbb...', '....yYb....', '..yYYYyyb..', '.yYYYyybbb.', '.yyYyybbbb.', '..yyybbbb..', '....yyb....', '..yyYybbb..')
CHESS = ('........C............', '..C....CCC....k...k..', '.CCC....C....kkk.kkk.', '..C....CCC....k...k..', '.CCC..CCCCC..kkk.kkk.', '..DWWDDWWDDWWDDWWDD..', '.WWDDWWDDWWDDWWDDWWD.', 'DDWWDDWWDDWWDDWWDDWWD', 'wwwwwwwwwwwwwwwwwwwww', '.ddddddddddddddddddd.')
CAT = ('..A...A..................', '..AA.AA.....AAAAAAA......', '..AaaaA..AAAaazaazaAA....', '.AaaaaaAAaazaazaazaaaA...', '.azzazzaaazaazaazaaaaaA..', '.aaCCCaaaazaazaaaaazaaaA.', '..CCrCCaaaaaaaaaaazaaaaa.', '...CCCaaaaaaaaaaaaaaaaaaz', '..aaaaazzaaaaaaaaaaaaazz.', '.CCaCCaAAaAAzAAaAAzAAaaz.', '..zzzzzzzzaazaazaazaazz..')
CAT2 = ('..A...A..................', '..AA.AA..................', '..AaaaA..AAAAAAAAAAAA....') + CAT[3:]
DOG = ('....ggg.......................', '...CggGg......CCCCCCGGG.......', '..CCGgggG..CCCCCCCCCGGGGCC....', '.CCkCgggGCCCCCCCCCCCGGGGGCCC..', '.CCCCgggGCCCCGGCCCCCCGGGCCCCC.', 'kCCCCggggCCCGGGGCCCCCCCCCCCCCC', 'CCCCCcggccCCGGGCCCccCCCCCCCGGC', '.ccCCCccccCCCCCCCcccCCCCCCGGGc', '...cccccccCCCCCCccccCCCCccGGc.', '.CCCCccCCCCccccccccccccccCCGCC', '.cccccCCCccccc...cccccc..cCCC.')
DOG2 = DOG[:9] + ('.CCCCccCCCCccccccccccccccccc..', '.cccccCCCccccc...ccccccCCGGC..')
CREEL = ('.....ddddddddd......', '...dd.........dd....', '..d.............d...', '.WWWWWWWWWWWWWWWWW..', 'WwwdwwwdwwwdwwwdwwW.', 'WdwwwdwwwdwwwdwwwdwD', 'dDDDDDDDYYDDDDDDDDDD', 'WwdwwdwwYydwwdwwdwwD', 'wdwwdwwdYywwdwwdwwdD', 'WwwdwwdwwdwwdwwdwwwD', 'wdwwdwwdwwdwwdwwdwdD', '.WwdwwdwwdwwdwwdwwD.', '.wwwwdwwdwwdwwdwwdD.', '..ddDddDddDddDddDD..')
BAROMETER = ('....Y....', '...yYy...', '...wWd...', '...wCd...', '...wCd...', '...wrd...', '...wrd...', '...wrd...', '...wrd...', '..wWWwd..', '..wwwdd..', '.wWYYYwd.', 'wWYCCCYwd', 'wYCCkCCYd', 'wYCCkkCYd', 'wYCCCCCYd', 'wwYCCCYdd', '.wwYYYdd.', '..wwwdd..', '...wdd...', '...wWd...', '....y....')
LANTERN = ('....Y....', '...y.y...', '..yYYyb..', '..bbbbb..', '.yYyyybb.', '.y+++++b.', '.y++*++b.', '.y++*++b.', '.y+***+b.', '.y++*++b.', '.y-----b.', '.yYyyybb.', '..bbbbb..')

PIE = ('.....c...c......', '......c...c.....', '.....c...c......', '................', '...OOOOOOOOOO...', '..OGOOuOOuOOGO..', '.OOOuOOOOOOuOOO.', 'OGOOOOuOOuOOOOGO', 'gAAAAAAAAAAAAAAg', '.zaaaaaaaaaaaaz.', '..zzzzzzzzzzzz..')
GLOBE = ('.......YY.......', '.....yyuuyy.....', '....yuLLUUUy....', '...yuLLLLUUuy...', '..yuULLLUUUUuy..', '..yUUULLUUUUUy..', '..yUUUULUULLUy..', '..yUUUUUULLLLy..', '..yuUUUUULLLuy..', '..yuUUUUULLUuy..', '...yuUUUUULuy...', '....yuuUUuuy....', '.....yyuuyy.....', '......byyb......', '.......yb.......', '.......yb.......', '.....yYyybb.....', '....wWWWWWWd....', '....dddddddD....')
RADIO = ('.....................', '....WWWWWWWWWWWWW....', '..wwwwwwwwwwwwwwwww..', '.wwwwwwwwwwwwwwwwwwd.', '.wcCcCcCcCwww+++wwwd.', '.wCcCcCcCcww+***+wwd.', '.wcCcCcCcCww+*k*+wwd.', '.wCcCcCcCcww+**k+wwd.', '.wcCcCcCcCwww+++wwwd.', '.wCcCcCcCcwwwwwwwwwd.', '.wcCcCcCcCwYywwYywwd.', '.wCcCcCcCcwybwwybwwd.', '.wwwwwwwwwwwwwwwwwwd.', '.dddddddddddddddddDD.')
GERANIUMS = ('......RR...........RR....', '..RR.RRRr..RR....RRRr.R..', '.RRRr.rrL.RRRr.L..rrLRRr.', '..rrLLlLL..rrLLlLLlL.rr..', '...lLjLlLLlLjLlLLjLlLl...', '..lLlLLLlLLlLLLlLLLlLLl..', '...llLlLlLlLlLlLlLlLll...', '.wwwwwwwwwwwwwwwwwwwwwwW.', '.wdwwwwwwdwwwwwwdwwwwwwd.', '.wwwwdwwwwwwwdwwwwwwdwwd.', '..ddddddddddddddddddddd..')
VISE = ('........................', '...RR...................', '..RRROO.................', '...CCOO.................', '.yyyykkYY...........R...', '...Oc..yb..........yRy..', '..Oc...yb..........yRy..', '.......yb...UUU..LL.R...', '.......yb..UuuuU.LL.W...', '.......yb..UuuuU.yy.W...', '.....YYyyb..UUU..yy.W...', '....yyyybbb.www.wwwwwww.')
DECOYS = ('.....LLLL.......................', '....LLjLLL..........GGG.........', '..++LkLLLl.........GGOGG........', '..-+LLLLl........zzGkGGg........', '.....CCC..........zGGGg.....G...', '......GGaaaaaaaa...gGGGGOGGGG...', '.....GGaaAAAAaaaAA.gGGOGGOGGg...', '....GGGaAAAAAaaaaA.GGOGGOGGGg...', '....gGGaaaaaaaazz..gGGGGGGGgg...', '.....gggzzzzzzzz....ggggggggg...', '..wwwwwwwwwwwwwwwwwwwwwwwwwwwww.')


def rocking_chair(x, foot, s=1):
    """A rocker of bent wood with a cushion, seen from its side."""
    layer = {}
    at = lambda i, up: (round(x + i * s), round(foot - up * s))
    for i in range(round(-17 * s), round(18 * s)):  # the runner
        rise = round((i / 17 / s) ** 2 * 5 * s)
        layer[x + i, foot - rise], layer[x + i, foot - rise + 1] = ('wood', 1), ('wood', -0.5)
    for side in (-1, 1):  # its legs
        line(layer, (at(side * 9, 2), at(side * 8, 15)), 'wood', 0.5)
        line(layer, [(i + 1, j) for i, j in (at(side * 9, 2), at(side * 8, 15))], 'wood', -0.5)
    line(layer, (at(-9, 8), at(9, 8)), 'wood', -0.5)
    for i in range(6):  # the back, its spindles, and the arm
        line(layer, (at(6 + i, 18), at(10 + i, 41)), 'wood', 1.5 if i == 0 else 0.5 if i % 2 else -1.5)
    shape(layer, [at(9, 40), at(16, 39), at(17, 44), at(10, 46)], 'wood', 1)
    line(layer, (at(7, 26), at(12, 25)), 'wood', 0.5)
    line(layer, (at(-9, 27), at(9, 26)), 'wood', 1.5)
    line(layer, (at(-9, 26), at(9, 25)), 'wood', -0.5)
    line(layer, (at(-7, 25), at(-7, 18)), 'wood', 0)
    block(layer, *at(-11, 17), *at(10, 15), 'wool', 0)
    shape(layer, [at(-8, 18), at(6, 18), at(5, 21), at(-7, 21)], 'red', 0.5)
    return layer


def telescope(x, foot, s):
    """Brass, on three wooden legs, pointed at the sky."""
    layer = {}
    for tip, form in ((-11, 0.5), (11, 0), (2, -1)):
        line(layer, ((x, foot - 28 * s), (x + tip * s, foot - (0 if tip != 2 else 3))), 'wood', form)
        line(layer, ((x + 1, foot - 28 * s), (x + tip * s + 1, foot - (0 if tip != 2 else 3))), 'wood', form - 1)
    line(layer, ((x - 5 * s, foot - 14 * s), (x + 5 * s, foot - 14 * s)), 'brass', 0)
    shape(layer, [(x + side * 1.6 * s - i * 0.82 * s, foot - 31 * s - i * 0.57 * s - side * 2.4 * s) for i, side in ((-17, 1), (22, 1), (22, -1), (-17, -1))], 'brass', 0)
    line(layer, ((x + 13 * s, foot - 23.5 * s), (x - 16 * s, foot - 43.5 * s)), 'brass', 2)
    shape(layer, [(x - 14 * s, foot - 47 * s), (x - 21 * s, foot - 51 * s), (x - 24 * s, foot - 45 * s), (x - 18 * s, foot - 41 * s)], 'brass', 1)
    line(layer, ((x - 21 * s, foot - 51 * s), (x - 24 * s, foot - 45 * s)), 'crystal', 1.5)
    shape(layer, [(x + 13 * s, foot - 25 * s), (x + 17 * s, foot - 22 * s), (x + 16 * s, foot - 20 * s), (x + 11 * s, foot - 22 * s)], 'soot', 1)
    block(layer, round(x - 2 * s), round(foot - 31 * s), round(x + 2 * s), round(foot - 27 * s), 'brass', -0.5)
    return layer


def sheepskin(cx, cy, rx, ry):
    """A fleece on the floor, its edge all curls."""
    layer = {}
    chance = random.Random(5)
    for y in range(round(cy - ry - 2), round(cy + ry + 3)):
        for x in range(round(cx - rx - 2), round(cx + rx + 3)):
            turn = math.atan2((y - cy) / ry, (x - cx) / rx)
            if math.hypot((x - cx) / rx, (y - cy) / ry) < 0.86 - 0.13 * math.cos(turn * 4) + 0.05 * math.sin(turn * 11):  # four short legs, at the corners
                layer[x, y] = ('wool', 1.5)
    for (x, y) in [spot for spot in layer if chance.random() < 0.16]:  # locks: a small dark curve with light over it
        for i, j, form in ((0, 0, 0.5), (1, 0, 0.5), (2, -1, 1), (0, -1, 2), (1, -1, 2)):
            if (x + i, y + j) in layer:
                layer[x + i, y + j] = ('wool', form)
    for (x, y) in [spot for spot in layer if (spot[0], spot[1] + 1) not in layer]:
        layer[x, y] = ('wool', -0.5)
    return layer


STRIPES = lambda i: (('red', 0.5), ('wool', 0.5), ('blue', 0.5), ('fur', 0.5), ('wool', 0.5), ('leaf', 0.5), ('red', 0.5))[i // 4 % 7]
ROLLED = {(x, y): (STRIPES(x)[0], STRIPES(x)[1] + (1 if y < 4 else 0 if y < 12 else -1)) for x in range(28) for y in range(16) if not (x in (0, 27) and y in (0, 15))} | {(x, 16 + x % 2): ('wool', 0) for x in range(1, 27)}

FOLDED = {}
for row in range(4):
    for column in range(5):
        block(FOLDED, column * 5, row * 5, column * 5 + 4, row * 5 + 4, *(('wool', 0), ('red', 0), ('blue', 0.5), ('fur', 0), ('leaf', 0.5))[(row * 2 + column) % 5])
        FOLDED[column * 5 + 2, row * 5 + 2] = ('wool', 1)
FOLDED |= {(x, 20): ('wool', 0) for x in range(0, 25, 2)}

table_y = top_y + 1
WALL_X, PET_Y = 191, FLOOR + 25
jar = lambda dots: {**shelf_r(JAR), **{(164 - 5 + x, shelf - 14 + y): ('spark', 0) for x, y in dots}}
centred = lambda rows: written(rows, 0, 0)

# id: slot, its frames, what it looks like alone, and what else there is to say about it: `behind` furniture, `lit` evenly by itself,
# `glow` (column, row, radius), `shade` the shadow it stands in, `ms` how long each frame lasts,
# `dim` for what has its back to the fire.
ITEMS = {
    'rug_red': ('rug', [rug('red', 121, FLOOR + 32, 53, 14.4)], rug('red', 16, 8, 15.4, 7.4), {'behind': ('near', 'far', 'table')}),
    'rug_braided': ('rug', [rug('braided', 121, FLOOR + 32, 53, 14.4)], rug('braided', 16, 8, 15.4, 7.4), {'behind': ('near', 'far', 'table')}),
    'rug_blue': ('rug', [rug('blue', 122, FLOOR + 31, 50, 13)], rug('blue', 16, 8, 14, 7), {'behind': ('near', 'far', 'table')}),
    'clock': ('mantel_l', [shelf_l(CLOCK)], centred(CLOCK), {}),
    'ship_bottle': ('mantel_l', [shelf_l(BOTTLE)], centred(BOTTLE), {}),
    'candles': ('mantel_r', [shelf_r(CANDLES), shelf_r(CANDLES2)], centred(CANDLES), {'glow': [(164, shelf - 12, 13)], 'ms': 420}),
    'jar_fireflies': ('mantel_r', [jar(((3, 5), (7, 8))), jar(((4, 4), (7, 7), (5, 8))), jar(((6, 4), (3, 7))), jar(((7, 5), (4, 8), (3, 4)))], {(x - 159, y - shelf + 14): tone for (x, y), tone in jar(((3, 5), (7, 8), (6, 4))).items()}, {'glow': [(164, shelf - 7, 10)], 'ms': 700}),
    'teapot': ('table', [mug | written(TEAPOT, top_x - 3, table_y - 11)], centred(TEAPOT), {}),
    'lamp_oil': ('table', [book | written(LAMP, top_x - 11, table_y - 17)], centred(LAMP), {'glow': [(top_x - 6, table_y - 11, 17)]}),
    'chess': ('table', [written(CHESS, top_x - 9, table_y - 8)], centred(CHESS), {}),
    'cat': ('hearth', [written(CAT, 127, PET_Y - 11), written(CAT2, 127, PET_Y - 11)], centred(CAT), {'shade': (139, PET_Y, 12, 1.6), 'dim': 1.5, 'ms': 1500}),
    'dog': ('hearth', [written(DOG, 124, PET_Y - 11), written(DOG2, 124, PET_Y - 11)], centred(DOG), {'shade': (139, PET_Y, 16, 1.6), 'dim': 1, 'ms': 1300}),
    'guitar': ('floor', [guitar(80, FLOOR + 5, 0.94)], guitar(60, 60, 0.72), {'behind': ('near',), 'shade': (81, FLOOR + 5, 10, 2)}),
    'creel': ('floor', [written(CREEL, 75, FLOOR - 5)], centred(CREEL), {'behind': ('near',), 'shade': (85, FLOOR + 8, 12, 1.6)}),
    'fern': ('floor', [fern(81, FLOOR + 8, 1)], fern(60, 60, 0.82), {'behind': ('near',), 'shade': (82, FLOOR + 8, 9, 2)}),
    'gramophone': ('floor', [gramophone(83, FLOOR + 8, 1)], gramophone(60, 60, 0.84), {'behind': ('near',), 'shade': (83, FLOOR + 8, 13, 2)}),
    'map_lake': ('wall', [lake_map(WALL_X - 9, FLOOR - 78, 19, 26)], lake_map(0, 0, 19, 26), {'behind': ('far',)}),
    'snowshoes': ('wall', [snowshoes(WALL_X, FLOOR - 80, 1)], snowshoes(60, 60, 0.9), {'behind': ('far',)}),
    'oars': ('wall', [oars(WALL_X, FLOOR - 80, 1)], oars(60, 60, 0.78), {'behind': ('far',)}),
    'barometer': ('wall', [written(BAROMETER, WALL_X - 4, FLOOR - 74)], centred(BAROMETER), {'behind': ('far',)}),
    'curtains': ('window', [curtains(wx - 6, wy - 7, ww + 12, wh + 12)], curtains(0, 0, 26, 28), {}),
    'stained_glass': ('window', [{spot: tone for spot, tone in stained_glass(wx, wy, ww, wh).items() if room[spot][0] == 'glass'}], stained_glass(0, 0, 22, 29), {}),
    'quilt': ('chair', [quilt(near_at, (0.8, -0.27), (0.78, 0.26), (-0.6, 7.6), (6, 26), (28, 58), -0.1)], FOLDED, {}),
    'lantern_brass': ('ceiling', [{(x, y): ('roof', 1.5) for x in (104,) for y in range(0, CEILING - 24, 2)} | written(LANTERN, 100, CEILING - 24)], centred(LANTERN), {'lit': 4, 'glow': [(104, CEILING - 16, 22)]}),
    'wreath': ('ceiling', [{(104, y): ('red', 0.5) for y in range(CEILING - 26)} | wreath(104, CEILING - 17, 9)], wreath(12, 12, 11), {'lit': 3}),
    'lantern_stars': ('ceiling', [stars(((82, 20), (103, 29), (126, 17)), CEILING)], stars(((0, 5), (10, 14), (20, 0)), 20), {'lit': 3.5, 'glow': [(86, CEILING - 16, 10), (107, CEILING - 25, 10), (130, CEILING - 13, 10)]}),
    'pie': ('table', [mug | written(PIE, top_x - 4, table_y - 11)], centred(PIE), {}),
    'geraniums': ('sill', [written(GERANIUMS, vx + vw // 2 - 12, vy + vh - 10)], centred(GERANIUMS), {}),
    'rocking_chair': ('nook', [rocking_chair(262, FLOOR + 15)], rocking_chair(40, 60, 0.66), {'shade': (262, FLOOR + 16, 17, 2)}),
    'telescope': ('nook', [telescope(265, FLOOR + 13, 1)], telescope(40, 60, 0.6), {'shade': (266, FLOOR + 13, 12, 1.6)}),
    'globe': ('shelf', [written(GLOBE, bx + bw // 2 - 8, bt - 19)], centred(GLOBE), {}),
    'radio': ('shelf', [written(RADIO, bx + bw // 2 - 10, bt - 14)], centred(RADIO), {'glow': [(bx + bw // 2 + 4, bt - 8, 9)]}),
    'fly_vise': ('bench', [written(VISE, tx + 11, tt - 12)], centred(VISE), {}),
    'decoys': ('bench', [written(DECOYS, tx + 8, tt - 11)], centred(DECOYS), {}),
    'blanket_stripe': ('bunk', [blanket(STRIPES, True)], ROLLED, {}),
    'sheepskin': ('bedside', [sheepskin(424, FLOOR + 27, 26, 8)], sheepskin(16, 8, 14.6, 7), {}),
    'bare_table': ('table', [mug | book], {}, {}),  # what lies there until something is won
}

placed, thumbs = {}, {}
strip, left_edge = Image.new('RGBA', (32 * len(ITEMS), 32)), 0
for name, (slot, frames, alone, more) in ITEMS.items():
    hidden = set().union(*(covers[piece] for piece in more.get('behind', ())))
    spots = [spot for layer in frames for spot in layer if spot not in hidden]
    dark = {}
    if 'shade' in more:
        oval(dark, *more['shade'], 'soot')
        dark = {spot for spot in dark if spot not in hidden}
        spots += dark
    if slot == 'ceiling':
        spots = [spot for spot in spots if spot[1] >= 0]
    x0, y0, x1, y1 = min(x for x, y in spots), min(y for x, y in spots), max(x for x, y in spots) + 1, max(y for x, y in spots) + 1
    picture = Image.new('RGBA', ((x1 - x0) * len(frames), y1 - y0))
    for i, layer in enumerate(frames):
        for x, y in dark:
            picture.putpixel((i * (x1 - x0) + x - x0, y - y0), (16, 11, 22, 120))
        for (x, y), (material, form) in layer.items():
            if (x, y) in hidden or not y0 <= y < y1:
                continue
            level = more.get('lit') or light(x, y, 1, 0) - (cast.get((x, y), 0) if slot == 'rug' else more.get('dim', 0))
            picture.putpixel((i * (x1 - x0) + x - x0, y - y0), STAIN[form] if material == 'stain' else shade(material, level + form))
    picture.save(OUT / f'item-{name}.png', optimize=True)
    placed[name] = {'slot': slot, 'x': x0, 'y': y0 - (CEILING if slot == 'ceiling' else 0), 'w': x1 - x0, 'h': y1 - y0, 'frames': len(frames)} | {key: more[key] for key in ('ms',) if key in more}
    if 'glow' in more:
        placed[name]['glow'] = [[x, y - (CEILING if slot == 'ceiling' else 0), r] for x, y, r in more['glow']]
    if alone:  # the thing by itself, in an even light
        x0, y0 = min(x for x, y in alone), min(y for x, y in alone)
        wide, high = max(x for x, y in alone) - x0 + 1, max(y for x, y in alone) - y0 + 1
        assert wide <= 32 and high <= 32, (name, wide, high)
        for (x, y), (material, form) in alone.items():
            strip.putpixel((left_edge + x - x0, y - y0), STAIN[form][:3] + (255,) if material == 'stain' else shade(material, 4 + form))
        thumbs[name] = [left_edge, wide, high]
        left_edge += wide + 1
strip.crop((0, 0, left_edge, 32)).save(OUT / 'thumbs.png', optimize=True)

cabin = {'version': 2, 'w': W, 'h': H, 'safe': list(SAFE), 'tile': TILE, 'band': BAND, 'floor': FLOOR, 'rooms': len(BREATH)}
cabin |= {'fire': {'x': FIRE_X - FW // 2, 'y': FLOOR - 3 - FH, 'w': FW, 'h': FH, 'frames': 4}}
cabin |= {'window': {'x': wx, 'y': wy, 'w': ww, 'h': wh}, 'ceiling': {'h': CEILING, 'shadow': SHADOW, 'least': 30}, 'hang_foot': H - BAND, 'dark': '#282031'}
cabin |= {'items': placed, 'thumbs': thumbs}
cabin |= {'left': LEFT, 'panes': {'x': px, 'y': py, 'w': pw, 'h': ph}, 'porch': [lx2, ly2, 24]}
cabin |= {'wide': WIDE, 'window2': {'x': vx, 'y': vy, 'w': vw, 'h': vh}, 'lamp': [lx, ly - 9, 24], 'far': {'from': FAR_FROM, 'foot': FAR_FOOT}}
cabin_json = '{\n' + ',\n'.join(f'  {json.dumps(key)}: {json.dumps(value)}' for key, value in cabin.items()) + '\n}'
(OUT / 'cabin.json').write_text(cabin_json + '\n')
(OUT / 'cabin-data.js').write_text(f'window.CABIN_DATA = {cabin_json};\n')
print(f'cabin -> {OUT}')
