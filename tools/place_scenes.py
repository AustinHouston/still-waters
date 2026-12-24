"""Paint the places he can win to fish at: six scenes the size of the dock's, each at five times of day.

Usage: python3 tools/place_scenes.py [--mock]

Writes into scripture/scene/<place>/: bg-<phase>.png (the landscape and its mirror image in the water) and fg-<phase>.png (the dark foreground
frame, and under it, below the picture's last row, the four pictures of the animal that lives there), and into scripture/scene/:
places-thumbs.png (every place small, the home lake first) and places-data.js (where everything goes).
With --mock it also composes frames the way the app does and writes them enlarged to the folder dock_scene.py uses for its own.

The man, his clothes, his rod, the float and the lantern are the dock's own pieces (tools/dock_scene.py, which this runs first), so
whatever he wears works in every place. The art direction is DOCK-ART-NOTES.md. Here every colour is written as it is at noon and `ink`
gives it the light of the hour: pulled toward that hour's shadow, toward the sun where it is lit, and toward the haze with distance.
Every random choice comes from a fixed seed, and none depends on the hour, so a place has the same shapes all day.
"""

import json
import math
import random
import sys

from PIL import Image

import dock_scene as dock
from dock_scene import DISC, H, MOCKS, OUT, PHASES, PIECE_SHADOW, W, WATERLINE as WL, mix, rgb, ridge, sprite, thin

# How far each hour pulls a noon colour toward its shadow, and the colour of its light on what faces the sun or moon.
SHADOW = {'dawn': ('#5a6384', 0.36), 'day': ('#7fa08f', 0), 'golden': ('#6b4038', 0.36), 'dusk': ('#363a5e', 0.56), 'night': ('#141a36', 0.78)}
SUN = {'dawn': '#ffd9c4', 'day': '#fffbe6', 'golden': '#ffcf7e', 'dusk': '#f3a093', 'night': '#a9b8ea'}
LIT = {'dawn': 0.9, 'day': 0.6, 'golden': 1.1, 'dusk': 0.65, 'night': 0.5}  # how much of that light there is

pic, phase, air = [], 'day', (0, 0, 0)  # the picture being painted, rows of colours; its hour; the colour of its haze


def ink(noon, haze=0, lit=0, keep=0):
    """A noon colour in this hour's light. keep: how much of the shadow it escapes, for snow, foam and other pale things."""
    shadow, amount = SHADOW[phase]
    return mix(mix(mix(rgb(noon), rgb(shadow), amount * (1 - keep)), rgb(SUN[phase]), min(1, lit * LIT[phase])), air, haze)


def dot(x, y, colour, cover=1):
    """One pixel. Shapes run off the picture on purpose, so anything outside it is cut off."""
    if 0 <= x < W and 0 <= y < len(pic):
        pic[y][x] = colour if cover == 1 else mix(pic[y][x], colour[:3], cover)


def box(x0, y0, x1, y1, colour, cover=1):
    """A rectangle, both corners included."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dot(x, y, colour, cover)


def stroke(points, colour, cover=1):
    """A line one pixel wide."""
    for x, y in thin(points):
        dot(x, y, colour, cover)


def shape(edges, colour, cover=1):
    """Fill between two outlines given as {row: (first column, last column)}."""
    for y, (x0, x1) in edges.items():
        box(round(x0), y, round(x1), y, colour, cover)


def sides(left, right):
    """The {row: (first, last)} between two lines of (column, row) points that run downward."""
    at = lambda points, y: next(x0 + (x1 - x0) * (y - y0) / max(1, y1 - y0) for (x0, y0), (x1, y1) in zip(points, points[1:]) if y <= y1)
    return {y: (at(left, y), at(right, y)) for y in range(max(left[0][1], right[0][1]), min(left[-1][1], right[-1][1]) + 1)}


def sky(stops, rng, tops=(0, 11, 21, 30, 38, 45, 51, 57, 62, 67, 73, 81)):
    """Flat bands whose edges wander by a row in long runs; stops are the colours of a few of them, top to bottom, blended between."""
    colours = [rgb(c) for c in stops[phase]]
    for i, top in enumerate(tops):
        t = i / (len(tops) - 1) * (len(colours) - 1)
        colour = mix(colours[int(t)], colours[min(int(t) + 1, len(colours) - 1)], t % 1)
        x = 0
        while x < W:
            run = rng.randint(8, 36)
            box(x, top + rng.randint(0, 1) * (i > 0), x + run - 1, WL - 1, colour)
            x += run


def heavens(column, rows, rng, stars=46):
    """The stars at night, then the sun or moon over its stepped halo."""
    spots = [(rng.randint(0, W - 1), rng.randint(1, 66), rng.choice((dock.STAR, dock.STAR_DIM, dock.STAR_DIM))) for _ in range(stars)]
    if phase == 'night':
        for x, y, colour in spots:
            if math.hypot(x - column, y - rows['night']) > 13:
                dot(x, y, rgb(colour))
        for x, y in ((122, 13), (38, 22), (203, 40)):
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                dot(x + dx, y + dy, rgb(dock.STAR_DIM))
            dot(x, y, rgb(dock.STAR))
    if DISC[phase] and phase in rows:
        _, radius, colour, halo = DISC[phase]
        ground = pic[rows[phase]][column]
        for y in range(rows[phase] - 16, rows[phase] + 17):
            for x in range(column - 16, column + 17):
                away = math.hypot(x - column, y - rows[phase])
                for reach, strength in halo:
                    if away <= reach:
                        dot(x, y, rgb(colour), strength)
                if away <= radius:
                    dot(x, y, mix(rgb(colour), ground, 0.22) if phase == 'night' and math.hypot(x - column + 2, y - rows[phase] + 1) > radius else rgb(colour))


def flat_clouds(clouds, lit, dim, rng):
    """Long thin clouds: (first column, last column, row, in the light?)."""
    for x0, x1, y, bright in clouds:
        box(x0 + rng.randint(0, 3), y, x1 - rng.randint(0, 3), y, lit if bright else dim)


def heap(cx, foot, wide, tall, rng, lit, mid, dim, puffs=9):
    """A cloud or a leafy crown: round puffs on a flat foot, light on the upper right, in shade below."""
    balls = []
    for i in range(puffs):
        t = rng.uniform(-0.9, 0.9)
        r = tall * (0.62 - 0.34 * abs(t)) * rng.uniform(0.75, 1.1)
        balls.append((cx + t * wide / 2, foot - rng.uniform(0.15, 1) * (tall - r) * (1 - abs(t) ** 1.6), r))
    for y in range(round(foot - tall * 1.3), foot + 1):
        for x in range(round(cx - wide), round(cx + wide) + 1):
            near = [(r - math.hypot(x - bx, (y - by) * 1.12), bx, by, r) for bx, by, r in balls]
            deep, bx, by, r = max(near)
            if deep >= 0:
                up = ((x - bx) * 0.55 - (y - by)) / r
                dot(x, y, lit if up > 0.32 else dim if up < -0.42 or y > foot - 2 else mid)


def peak(cx, top, left, right, base, rng, rock, snow, line, haze=0, wild=5):
    """A mountain: shade to the left of a wandering spine and light to the right, ribs fanning down from the summit, snow lying above `line`."""
    spine, x = {}, cx
    lean = rng.uniform(-0.12, 0.12)
    for y in range(top, base + 1):
        x += lean + rng.choice((-1, 0, 0, 1))
        if rng.random() < 0.09:
            lean = rng.uniform(-0.6, 0.5)
        spine[y] = x
    rough = lambda n, count: [rng.uniform(-n, n) for _ in range(count)]
    bend_l, bend_r, jag_l, jag_r = rough(wild, 9), rough(wild, 9), rough(wild * 0.55, 26), rough(wild * 0.55, 26)
    ribs = [sorted(rng.uniform(0.05, 0.98) for _ in range(7)) for _ in range(2)]
    snows = [[rng.uniform(-0.18, 0.22) for _ in range(9)] for _ in range(2)]
    grain = [rng.uniform(-2.5, 2.5) for _ in range(W + 1)]
    tones = {(where, kind): ink(colour, haze, lit, 0.22 if where == 'snow' else 0) for where, colours in (('rock', rock), ('snow', snow)) for kind, colour, lit in zip(('lit', 'half', 'dim', 'deep'), colours, (0.5, 0.2, 0, 0))}
    for y in range(top, base + 1):
        t = (y - top) / (base - top)
        along = lambda bend: bend[int(t * (len(bend) - 1))] * (1 - t * (len(bend) - 1) % 1) + bend[min(len(bend) - 1, int(t * (len(bend) - 1)) + 1)] * (t * (len(bend) - 1) % 1)
        x0, x1 = (cx + (foot - cx) * t ** 1.02 + (along(bend) + along(jag)) * min(1, t * 4) for foot, bend, jag in ((left, bend_l, jag_l), (right, bend_r, jag_r)))
        middle = min(max(spine[y], x0 + 1), x1 - 1)
        for x in range(round(x0), round(x1) + 1):
            bright = x > middle
            out = (x - middle) / max(1, x1 - middle) if bright else (middle - x) / max(1, middle - x0)
            cell = sum(out + 0.02 * math.sin(y * 0.21 + x * 0.1) > rib for rib in ribs[bright])
            white = t + snows[bright][cell] + grain[min(max(x, 0), W)] * 0.012 < line
            dot(x, y, tones['snow' if white else 'rock', ('lit', 'half')[cell % 2] if bright else ('dim', 'deep')[cell % 2]])


def conifer(cx, base, height, half, rng, lit, mid, dim, snow=None):
    """A spruce with skirts of boughs, lit on its right; with snow lying on each skirt if given."""
    step = 3 if height < 14 else 4 if height < 26 else 5
    for d in range(height):
        t = d / height
        reach = max(0.4, half * (0.18 + 0.82 * t) * (0.62 + 0.38 * ((d % step) / (step - 1))))
        left, right = round(reach - rng.random() * 0.9), round(reach - rng.random() * 0.9)
        for x in range(cx - left, cx + right + 1):
            dot(x, base - height + d, snow if snow and d % step == 0 and d > 1 and (x + d) % 5 else lit if x > cx and x >= cx + right - (reach > 3) else dim if x < cx - reach * 0.25 else mid)


def wood(top, x0, x1, rng, tones, tall=(4, 9), gap=(2, 4), half=1.6, rows=((0, 1),), snow=None):
    """A wood along a slope: spires standing on row top[x], thick enough to be one mass."""
    lit, mid, dim = tones
    for down, share in rows:
        x = x0 + rng.randint(0, 3)
        while x < x1:
            height = round(rng.randint(*tall) * share)
            conifer(x, top[x] + down + rng.randint(0, 2), height, half if height > tall[0] else half * 0.7, rng, lit, mid, dim, snow)
            x += rng.randint(*gap)


def mist(bands, cover, rng, colour=None):
    """Long pale lozenges with stepped ends: (first column, last column, top row, bottom row, how much they cover)."""
    share = {'dawn': 1.25, 'day': 0.8, 'golden': 0.9, 'dusk': 0.8, 'night': 0.55}[phase] * cover
    for x0, x1, y0, y1, amount in bands:
        for y in range(y0, y1 + 1):
            left, right = x0 + abs(2 * y - y0 - y1) * rng.randint(2, 5), x1 - abs(2 * y - y0 - y1) * rng.randint(2, 5)
            box(left, y, right, y, colour or air, min(0.95, amount * share))


def mirror(tint, amount, grey=0.14, seed=5, swell=1):
    """The water: the mirror image of everything above it, greyer and tinted, with runs of rows nudged sideways so that edges break up."""
    nudge, shift = random.Random(seed), 0
    colour = rgb(tint[PHASES.index(phase)])
    for y in range(WL, H):
        if y > WL + 2 and nudge.random() < 0.45 * swell:
            shift = round(nudge.choice((-1, 0, 1)) * max(1, swell))
        pic.append([])
        for x in range(W):
            seen = pic[2 * WL - 1 - y][min(max(x + shift, 0), W - 1)]
            pic[y].append(mix(mix(seen, (sum(seen) // 3,) * 3, grey), colour, amount))


def rock(edges, rng, lit, mid, dim, moss=None, cracks=4):
    """A boulder or a ledge from its {row: (first, last)}: light along its top and right edge, shade low and left, a few cracks, moss on top."""
    top = min(edges)
    crown = {}
    for y, (x0, x1) in sorted(edges.items()):
        for x in range(round(x0), round(x1) + 1):
            crown.setdefault(x, y)
    for y, (x0, x1) in edges.items():
        for x in range(round(x0), round(x1) + 1):
            down, wave = y - crown[x], math.sin(x * 0.31 + y * 0.8) + math.sin(x * 0.13 - y * 0.4)
            dot(x, y, moss if moss and down < 2 + (wave > 0.6) else lit if down < 1 or x > x1 - 2 and y < max(edges) - 2 else dim if y > top + (max(edges) - top) * 0.62 + wave or x < x0 + 2 else mid)
    for _ in range(cracks):
        y = rng.randint(top + 2, max(edges) - 1)
        x = rng.randint(round(edges[y][0]) + 2, max(round(edges[y][0]) + 3, round(edges[y][1]) - 4))
        stroke([(x, y), (x + rng.randint(2, 5), y + rng.randint(-1, 1)), (x + rng.randint(4, 8), y + rng.randint(0, 2))], dim)


def blades(feet, rng, colour, tall=(3, 9), lean=3, step=3, tufts=(1, 3)):
    """Grass: tufts of short curved blades along a bank, whose top row at each column is `feet`."""
    for x in list(feet)[::step]:
        for _ in range(rng.randint(*tufts)):
            height, bend, foot = rng.randint(*tall), rng.randint(-lean, lean), feet[x]
            stroke([(x, foot), (x + bend * 0.3, foot - height * 0.6), (x + bend, foot - height)], colour)


def bank(points, rng, lit, mid, deep, hold=4):
    """A dark bank in a bottom corner. Returns {column: its top row}."""
    x0 = points[0][0]
    tops = {x0 + i: y for i, y in enumerate(ridge(points, rng, hold))}
    for x, top in tops.items():
        for y in range(top, H):
            dot(x, y, lit if y == top and (x // 5) % 2 else deep if y > top + 8 + (x * 7) % 5 else mid)
    return tops


def dark():
    """The three tones of the foreground at this hour, lit, plain and deep. They need an alpha: the frame is a picture of its own."""
    return [rgb(dock.TONES[name][PHASES.index(phase)]) + (255,) for name in ('fg_lit', 'fg', 'fg_deep')]


def near(noon, lit=0):
    """A colour for something in the foreground."""
    return ink(noon, 0, lit) + (255,)


# ====================================================================================================================
# The places. Each has land(rng), what stands above the water; water(), its mirror image and what lies on it; and frame(rng), the foreground.
# ====================================================================================================================


# ---------- a high lake under snow peaks ----------

GRANITE = ('#c3c2bf', '#9a9ca3', '#6f7480')


def peaks_land(rng):
    sky({
        'dawn': ('#7f93c0', '#aab0d2', '#e3c3cd', '#f6dcd0'), 'day': ('#5f9fcb', '#86bcd9', '#b7d9e4', '#dcedec'), 'golden': ('#8f8a93', '#c9a57f', '#f0c07a', '#ffe2a2'),
        'dusk': ('#363d6c', '#66598c', '#b47596', '#f09a86'), 'night': ('#141b40', '#1b254f', '#26335f', '#33426f'),
    }, rng)
    heavens(28, {'dawn': 58, 'day': 17, 'golden': 52, 'night': 22}, rng, 70)
    flat_clouds(((10, 60, 34, 1), (24, 76, 35, 1), (32, 64, 36, 0), (178, 219, 26, 1), (168, 219, 27, 0)), ink('#f4f8f6', 0, 0.4), ink('#d5e3e8', 0.2), rng)
    snow, stone = ('#ffffff', '#e4eef5', '#a9c3dc', '#93b0cf'), ('#9aa6b4', '#8492a4', '#5f7189', '#54667f')
    peak(66, 38, 12, 118, 104, rng, stone, snow, 0.5, 0.42)
    peak(206, 34, 160, 262, 104, rng, stone, snow, 0.52, 0.36)
    peak(140, 7, 78, 206, 104, rng, stone, snow, 0.6, 0.12, 6)
    peak(174, 40, 142, 214, 104, rng, stone, snow, 0.34, 0.1, 4)
    peak(101, 48, 66, 138, 104, rng, stone, snow, 0.28, 0.1, 4)
    mist(((40, 230, 76, 80, 0.3), (-20, 120, 84, 90, 0.45), (90, 240, 88, 93, 0.5)), 1, rng)
    slope = [min(a, b) for a, b in zip(ridge([(0, 70), (18, 74), (40, 82), (62, 91), (90, 99), (120, 104), (220, 104)], rng), ridge([(0, 104), (128, 104), (150, 98), (176, 91), (200, 83), (220, 77)], rng))]
    greens = ink('#6f9a86', 0.18, 0.2), ink('#4c7a70', 0.2), ink('#3a6562', 0.2)
    for x in range(W):
        box(x, slope[x], x, WL - 1, greens[1])
    wood(slope, 0, W, rng, greens, (6, 13), (2, 4), 1.9, ((1, 1), (7, 0.8), (13, 0.7)))
    mist(((-20, 240, 98, 103, 0.34), (110, 180, 95, 99, 0.3)), 1, rng)
    near_greens = ink('#4d7f62', 0, 0.12), ink('#2f5f52'), ink('#234c48')
    shore = ridge([(0, 103), (108, 103), (130, 103), (160, 101), (190, 98), (220, 95)], rng, 5)
    for x in range(118, W):
        box(x, shore[x], x, WL - 1, near_greens[2])
    for x, tall in ((128, 7), (134, 9), (139, 6), (163, 8), (168, 14), (173, 19), (178, 13), (183, 22), (189, 27), (195, 18), (200, 30), (206, 24), (212, 33), (218, 28)):
        conifer(x, shore[x] + 1, tall, 2 + tall / 9, rng, *near_greens)
    # His camp: a small orange tent on the rock, the one warm thing up here.
    slab = {y: (0, x) for y, x in zip(range(88, WL), (16, 22, 27, 33, 38, 45, 57, 70, 80, 101, 101, 100, 98, 98, 96, 95))}
    rock(slab, rng, *(ink(c, 0, lit) for c, lit in zip(GRANITE, (0.4, 0.1, 0))), cracks=9)
    for x0, y0, x1 in ((20, 92, 44), (52, 98, 80), (8, 97, 30), (70, 101, 94)):
        stroke([(x0, y0), ((x0 + x1) / 2, y0 + 1), (x1, y0)], ink(GRANITE[2]))
    glow = phase in ('dusk', 'night')
    shape(sides([(35, 78), (20, 91)], [(35, 78), (39, 91)]), rgb('#ffb65a') if glow else ink('#e8873c', 0, 0.15))
    shape(sides([(36, 78), (39, 91)], [(36, 78), (52, 91)]), rgb('#e98a3e') if glow else ink('#f4a552', 0, 0.35))
    shape(sides([(35, 83), (31, 91)], [(35, 83), (36, 91)]), rgb('#ffe3a0') if glow else ink('#6b3d2e'))
    stroke([(35, 77), (35, 78)], ink('#6b3d2e'))
    box(63, 74, 63, 98, ink('#6d5a48'))  # a walking stick wedged in the rock, for the lantern
    stroke([(63, 74), (66, 72), (68, 73)], ink('#6d5a48'))


def peaks_water():
    mirror(('#7f93bd', '#3d9db0', '#8f7a72', '#47507c', '#16204a'), 0.3, 0.05)


def peaks_frame(rng):
    lit, mid, deep = dark()
    foot = bank([(136, 157), (150, 152), (164, 146), (178, 142), (196, 139), (208, 134), (220, 131)], rng, lit, mid, deep)
    blades({x: y for x, y in foot.items() if not 164 < x < 190}, rng, mid, (3, 8))
    for x, up, colour in ((146, 7, '#f3d15a'), (152, 9, '#f6f3e6'), (157, 6, '#d9688f'), (161, 11, '#f3d15a'), (163, 8, '#d9688f'), (192, 9, '#d9688f'), (194, 12, '#f3d15a'), (200, 9, '#f6f3e6'), (204, 13, '#d9688f'), (211, 10, '#f3d15a'), (216, 12, '#d9688f')):
        y = foot[x] - up
        stroke([(x, foot[x]), (x + 1, y + 2)], mid)
        for dx, dy in ((0, 0), (2, 0), (1, -1), (1, 1)):
            dot(x + dx, y + dy, near(colour, 0.1))
        dot(x + 1, y, near('#c88a2e' if colour == '#f6f3e6' else '#8c4a30'))
    left = bank([(0, 143), (10, 146), (22, 151), (32, 157)], rng, lit, mid, deep)
    blades(left, rng, mid, (3, 7))
    # A dead pine reaching in at the left edge, bare as a bone.
    for path in ([(3, 146), (6, 110), (4, 76), (9, 40), (7, 14)], [(4, 146), (7, 110), (5, 76), (10, 40)], [(5, 146), (8, 110), (6, 76)], [(5, 84), (16, 70), (22, 58), (31, 51)], [(16, 70), (26, 66), (33, 67)], [(8, 50), (17, 38), (20, 27), (28, 20)], [(17, 38), (27, 35)], [(7, 60), (0, 48)], [(9, 34), (14, 22), (13, 13)]):
        for dx in (12, 13) if len(path) > 3 and path[0][1] > 140 else (12,):
            stroke([(x + dx, y) for x, y in path], mid)


# ---------- a pool under a waterfall, in a forest ----------


def falls_land(rng):
    sky({
        'dawn': ('#a9b7c4', '#c9cfd2', '#e6dfd6'), 'day': ('#bfdcc2', '#d6ead0', '#ecf5dd'), 'golden': ('#d9b56e', '#f0cf82', '#ffe9ae'),
        'dusk': ('#5a5a80', '#94748f', '#d99a94'), 'night': ('#1a2448', '#24305a', '#31406a'),
    }, rng)
    heavens(186, {'night': 12, 'day': -30, 'dawn': 14, 'golden': 14}, rng, 20)
    leaf = lambda haze: (ink('#a9cf7c', haze, 0.25), ink('#74a862', haze), ink('#4d8257', haze))
    for x, foot, wide, tall in ((60, 44, 44, 26), (96, 40, 40, 30), (128, 34, 36, 22), (180, 38, 46, 28), (212, 46, 40, 34), (24, 50, 50, 34)):
        heap(x, foot, wide, tall, rng, *leaf(0.45), 11)
    # The cliffs: tall split faces of rock, each a flat tone, turned to or from the light; ferns and moss wherever one steps back. The water
    # comes down a dark cleft between them.
    stone = lambda haze: (ink('#a9ad95', haze, 0.2), ink('#7d8a77', haze), ink('#5b6c61', haze), ink('#42544d', haze), ink('#33453f', haze))
    green = leaf(0.1)
    lip = ridge([(0, 26), (40, 30), (84, 33), (118, 28), (132, 24), (168, 24), (184, 30), (220, 24)], rng, 6)
    for depth, haze, inner in ((0, 0.2, (118, 182)), (1, 0.07, (96, 204))):
        faces = [(rng.uniform(-6, W + 6), rng.uniform(16, 110), rng.choice((0, 1, 1, 1, 2, 2, 2, 3))) for _ in range(150 if depth == 0 else 110)]
        bend = [rng.uniform(-5, 5) for _ in range(12)]
        owner = {}
        for y in range(20, WL):
            k = (y - 20) / 84 * 10
            sway = bend[int(k)] * (1 - k % 1) + bend[int(k) + 1] * (k % 1)
            for x in range(W):
                inside = inner[0] + sway - (y - 24) * 0.1 * depth < x < inner[1] + sway + (y - 24) * 0.05 * depth
                if y >= lip[x] + (depth and 14 + round(4 * math.sin(x * 0.11))) and not (depth and inside):
                    owner[x, y] = min(range(len(faces)), key=lambda i: abs(x + (y - 60) * 0.12 - faces[i][0]) * 1.9 + abs(y - faces[i][1]))
        for (x, y), mine in owner.items():
            tone = faces[mine][2]
            if depth == 0 and inner[0] - 6 < x < inner[1] + 6:
                tone = 4 if 124 < x < 176 else 3
            above, right = owner.get((x, y - 1)), owner.get((x + 1, y))
            if above is None:
                tone = 0
            elif above != mine and (x * 3 + mine) % 7 > 1:
                tone = max(0, tone - 1)
            elif right is not None and right != mine:
                tone = max(0, tone - 1)
            elif owner.get((x - 1, y), mine) != mine:
                tone = min(4, tone + 1)
            dot(x, y, stone(haze)[tone])
        for x, y in owner:  # what grows on the steps
            if owner.get((x, y - 1)) != owner[x, y] and (owner[x, y] * 5) % 3 and (depth or not 122 < x < 178):
                if rng.random() < 0.75:
                    dot(x, y, green[0])
                    dot(x, y + 1, green[1])
                    if rng.random() < 0.45:
                        box(x, y + 2, x, y + rng.randint(2, 5), green[2])
    # The water comes over the lip, strikes a ledge half way down and spreads.
    white, pale, blue = ink('#ffffff', 0, 0.35, 0.3), ink('#dcecea', 0, 0.1, 0.25), ink('#a4c8cd', 0, 0, 0.15)
    for y in range(24, WL):
        if y < 62:
            x0, x1 = 143 - (y - 24) * 0.05, 157 + (y - 24) * 0.09
        else:
            t = min(1, (y - 62) / 6)
            x0, x1 = 141 - 9 * t - (y - 62) * 0.05, 160 + 7 * t + (y - 62) * 0.05
        over = max(0, 27 - y)  # it bends over the lip
        for x in range(round(x0) + over, round(x1) + 1 - over):
            strand = math.sin(x * 1.9 + math.sin(y * 0.09) * 1.4) + math.sin(x * 0.83 + 2 + y * 0.03)
            dot(x, y, blue if over > 1 else white if strand > 0.35 else pale if strand > -0.75 else blue)
    for x0, y0, x1, y1 in ((138, 62, 146, 66), (153, 61, 160, 64), (147, 78, 151, 82), (133, 86, 137, 90), (160, 83, 164, 88)):  # rocks that stand through it
        rock({y: (x0 + (y == y0), x1 - (y == y0)) for y in range(y0, y1)}, random.Random(1), *stone(0.08)[1:4], cracks=0)
    for x, foot, wide, tall in ((130, 29, 26, 15), (172, 29, 28, 16), (112, 36, 30, 16), (194, 36, 32, 18), (92, 42, 30, 14), (214, 42, 30, 18)):
        heap(x, foot, wide, tall, rng, *leaf(0.2), 8)
    mist(((104, 196, 84, 89, 0.3), (110, 190, 90, 96, 0.5), (96, 204, 96, 103, 0.75), (120, 180, 99, 103, 0.9), (20, 120, 92, 97, 0.3)), 0.9, rng, mix(air, (255, 255, 255), 0.4 if phase != 'night' else 0.12))
    # Two tall trunks standing left, and leaves about them.
    bark = ink('#7a6a55', 0.05, 0.15), ink('#5a4e44'), ink('#40403c')
    for x, wide in ((14, 8), (47, 5)):
        for y in range(0, WL):
            flare = max(0, y - 92) // 3
            box(x - flare, y, x + wide + flare, y, bark[1])
            box(x - flare, y, x + 1, y, bark[2])
            dot(x + wide + flare, y, bark[0])
            if (y * 7 + x) % 5 < 2:
                dot(x + 3 + (y * 3) % max(1, wide - 3), y, bark[2])
    # Mossy ground at the water's edge, and the fallen log he sits on: moss along its back, its sawn end toward us.
    ground = ridge([(0, 95), (30, 98), (52, 101), (64, 104)], rng, 4)
    for x, y in enumerate(ground):
        box(x, y, x, WL - 1, ink('#4d7a4c'))
        box(x, y, x, y, ink('#86b765', 0, 0.15))
    right = ridge([(168, 104), (180, 101), (196, 99), (220, 96)], rng, 4)
    for i, y in enumerate(right):
        box(168 + i, y, 168 + i, WL - 1, ink('#4d7a4c'))
        box(168 + i, y, 168 + i, y, ink('#8fc06a', 0, 0.2))
    for y in range(97, WL):
        x1 = 100 - (y in (97, 103)) * 2
        box(28, y, x1, y, ink('#8a6b4c') if y < 100 else ink('#694f3c') if y < 102 else ink('#4b3a31'))
        box(x1 - 4, y, x1, y, ink('#d8b884', 0, 0.1) if (y - 100) ** 2 > 5 else ink('#b98f5c'))
    dot(97, 100, ink('#8a6b4c'))
    for x in range(26, 93):
        deep = 1 + (math.sin(x * 0.5) + math.sin(x * 0.19) > 0.3) + (math.sin(x * 0.33 + 1) > 0.7)
        box(x, 97, x, 96 + deep, ink('#79ae58'))
        dot(x, 97, ink('#a5cf74', 0, 0.2))
    for x, y1 in ((36, 90), (58, 92)):  # stubs of its boughs
        stroke([(x, 97), (x + 2, y1)], ink('#694f3c'))
        stroke([(x + 1, 97), (x + 3, y1)], ink('#8a6b4c'))
    stroke([(70, 97), (69, 86), (71, 77), (69, 71)], ink('#5a4e44'))  # one still stands, and holds the lantern
    stroke([(71, 97), (70, 86), (72, 77)], ink('#7a6a55'))
    stroke([(71, 77), (74, 73), (76, 73)], ink('#5a4e44'))
    if phase in ('day', 'golden', 'dawn'):  # light coming down through the leaves
        for x0, wide in ((60, 9), (82, 5), (100, 12)):
            for y in range(96):
                box(round(x0 + 24 - y * 0.42), y, round(x0 + 24 - y * 0.42) + wide, y, rgb(SUN[phase]), 0.16 - y // 24 * 0.03)


def falls_water():
    mirror(('#6f8f98', '#2f7f78', '#7a7448', '#3f5070', '#14264a'), 0.4, 0.06, 6)
    rng = random.Random(3)
    foam = ink('#ffffff', 0, 0.3)
    for _ in range(46):  # what the falls stir up
        y = WL + int(rng.random() ** 2 * 12)
        x = round(150 + rng.gauss(0, 12 + (y - WL) * 1.4))
        box(x, y, x + rng.randint(1, 6), y, foam, 0.75 - (y - WL) * 0.04)


def fern(x, foot, reach, rise, colour, lit):
    """One frond, arching over, with leaflets on both sides."""
    for i in range(30):
        t = i / 29
        px, py = x + reach * t, foot - rise * math.sin(min(1, t * 1.12) * 2.2)
        dot(round(px), round(py), colour)
        size = round(4 * math.sin(math.pi * min(1, t * 0.9 + 0.12)))
        if i % 2:
            for k in range(1, size + 1):
                dot(round(px + math.copysign(k * 0.5, reach)), round(py) + k, colour)
                dot(round(px - math.copysign(k * 0.3, reach)), round(py) - k + 1, lit if k == size else colour)


def falls_frame(rng):
    lit, mid, deep = dark()
    foot = bank([(130, 157), (146, 151), (166, 146), (186, 141), (204, 136), (220, 134)], rng, lit, mid, deep)
    left = bank([(0, 138), (12, 141), (24, 147), (36, 153), (44, 157)], rng, lit, mid, deep)
    for x, reach, rise in ((206, -34, 26), (212, -22, 40), (216, -44, 17), (196, -24, 18), (200, 18, 30), (188, 20, 16), (176, -20, 12), (212, 12, 42), (172, 14, 13)):
        fern(x, foot[x] + 2, reach, rise, mid, lit)
    for x, reach, rise in ((8, 26, 22), (3, 18, 32), (14, 24, 12), (2, 30, 14)):
        fern(x, left[x] + 2, reach, rise, mid, lit)
    # Leaves hanging in over the top.
    for path in ([(0, 12), (18, 9), (38, 13), (60, 12), (82, 19)], [(20, 9), (34, 20), (44, 24)], [(220, 6), (206, 9), (192, 7), (180, 12)]):
        stroke(path, mid)
        for x, y in thin(path)[::2]:
            for _ in range(2):
                dx, dy = rng.randint(-4, 4), rng.randint(-3, 5)
                box(x + dx, y + dy, x + dx + rng.randint(1, 3), y + dy, rng.choice((mid, mid, lit, deep)))
                box(x + dx + 1, y + dy + 1, x + dx + 2, y + dy + 1, mid)


# ---------- the ocean pier ----------


def pier_land(rng):
    sky({
        'dawn': ('#8fa0cb', '#b9b7d6', '#eec4c0', '#ffe3c0'), 'day': ('#4f9fd0', '#7cbbdd', '#aed7e6', '#e0f1ec'), 'golden': ('#8a8fa8', '#d3a184', '#f9bf6c', '#ffe59c'),
        'dusk': ('#30386a', '#655088', '#c26f8f', '#ff9f7c'), 'night': ('#101839', '#172249', '#212e5a', '#2f3f6c'),
    }, rng)
    heavens(136, {'dawn': 92, 'day': 22, 'golden': 86, 'night': 26}, rng, 64)
    cloud = ink('#ffffff', 0.05, 0.45), ink('#e6eef2', 0.12, 0.15), ink('#b9cddd', 0.2)
    if phase == 'night':
        cloud = tuple(mix(c, air, 0.45) for c in cloud)
    for x, foot, wide, tall in ((38, 76, 74, 38), (10, 80, 50, 26), (82, 82, 56, 20), (118, 86, 40, 11)):
        heap(x, foot, wide, tall, rng, *cloud, 13)
    flat_clouds(((4, 122, 77, 1), (0, 96, 83, 0), (150, 219, 40, 1), (164, 219, 41, 0), (92, 142, 87, 0)), cloud[0], cloud[2], rng)
    sail = ink('#fffaf0', 0.12, 0.3)
    for y in range(9):  # a sail far out
        box(118, 92 + y, 118 + round(y * 0.55), 92 + y, sail)
        box(116 - round(y * 0.3), 92 + y, 116, 92 + y, ink('#cfd8dc', 0.15))
    box(112, 102, 123, 103, ink('#5a4a4a', 0.1))
    # The headland, with the lighthouse and its keeper's cottage.
    land = ridge([(148, 103), (156, 98), (163, 92), (172, 88), (190, 87), (204, 84), (220, 80)], rng, 4)
    for i, top in enumerate(land):
        x = 148 + i
        for y in range(top, WL):
            face = math.sin((x - (y - top) * 0.45) * 0.55 + math.sin(y * 0.5) * 0.5) + 0.6 * math.sin((x - (y - top) * 0.45) * 0.21)
            dot(x, y, ink('#7fae5e', 0.05, 0.15) if y < top + 2 else ink('#c0ab8c', 0.06, 0.15) if face > 0.5 else ink('#9a8673', 0.06) if face > -0.7 else ink('#6d6260', 0.04))
        dot(x, top, ink('#a5cd78', 0.05, 0.2))
    for y in range(44, 90):  # the tower: broad bands, light from the right
        half = 3.2 + (y - 44) * 0.055
        red = ((y - 44) // 9) % 2
        for x in range(round(179 - half), round(179 + half) + 1):
            t = (x - 179) / half
            dot(x, y, ink('#d8463c' if red else '#fbf7ee', 0, 0.25) if t > 0.35 else ink('#c23b36' if red else '#e9e6e0') if t > -0.4 else ink('#8f2d35' if red else '#b4bccb'))
    box(174, 43, 184, 43, ink('#4a4650'))
    lamp = rgb('#ffe9a0') if phase in ('dusk', 'night', 'golden') else ink('#cfe3e6')
    box(176, 37, 182, 42, lamp)
    for x in (176, 179, 182):
        box(x, 37, x, 42, ink('#4a4650'))
    box(175, 36, 183, 36, ink('#4a4650'))
    shape({33: (178, 180), 34: (177, 181), 35: (176, 182)}, ink('#c23b36', 0, 0.1))
    box(179, 30, 179, 32, ink('#4a4650'))
    box(192, 78, 208, 86, ink('#f4efe2', 0, 0.2))
    box(192, 78, 196, 86, ink('#c5cad2'))
    shape({73: (195, 205), 74: (194, 206), 75: (193, 207), 76: (192, 208), 77: (191, 209)}, ink('#a8473f', 0, 0.1))
    box(203, 70, 205, 74, ink('#8c6a5c'))
    window = rgb('#ffd27a') if phase in ('dusk', 'night') else ink('#5d7488')
    for x in (199, 204):
        box(x, 80, x + 1, 82, window)
    # The pier: a deck well over the sea on tall paired piles, braced crosswise, with a rail as far as his seat.
    wood_ = ink('#c4ab8a', 0, 0.2), ink('#a58c70'), ink('#7b6655'), ink('#544842')
    for x in (4, 27, 50, 73, 94):
        for dx, tone in ((0, wood_[3]), (1, wood_[2]), (2, wood_[2])):
            box(x + dx, 95, x + dx, WL - 1, tone)
    for x in range(6, 94, 23):
        if x + 21 < 97:
            stroke([(x, 97), (x + 21, 103)], wood_[3])
            stroke([(x, 103), (x + 21, 97)], wood_[3])
    box(0, 93, 99, 93, wood_[0])
    for x in range(100):
        dot(x, 93, wood_[1] if (x // 6) % 4 == 1 else wood_[0])
    box(0, 94, 99, 94, wood_[2])
    box(0, 95, 97, 96, wood_[3])
    for x in range(3, 72, 17):
        box(x, 81, x + 1, 92, wood_[1])
        dot(x, 81, wood_[0])
    box(0, 82, 71, 82, wood_[0])
    box(0, 87, 71, 87, wood_[2])
    box(62, 62, 63, 92, wood_[2])  # the lamp post
    dot(63, 62, wood_[0])
    stroke([(63, 63), (66, 60), (69, 61)], wood_[2])


def pier_water():
    mirror(('#8d9cc4', '#2f86ad', '#a07a68', '#4c4a78', '#13204a'), 0.46, 0.05, 9, 2)
    rng = random.Random(12)
    deep = ink('#1f6f98', 0.05)
    box(0, WL, W - 1, WL, deep, 0.6)
    for y, cover in ((WL + 1, 0.4), (WL + 2, 0.22), (WL + 5, 0.2), (WL + 9, 0.18), (WL + 15, 0.18), (WL + 23, 0.18), (WL + 33, 0.18), (WL + 45, 0.18)):  # the swell: long level bands
        x = rng.randint(-20, 0)
        while x < W:
            run = rng.randint(18, 60)
            box(x, y, x + run, y + (y > WL + 12), deep, cover)
            x += run + rng.randint(4, 22)
    foam = ink('#ffffff', 0, 0.35)
    for x in (4, 27, 50, 73, 94):
        box(x - 2, WL, x + 4, WL, foam, 0.8)
        box(x - 4, WL + 2, x, WL + 2, foam, 0.5)
    x = 144
    while x < W:
        run = rng.randint(3, 10)
        box(x, WL - rng.randint(0, 1), x + run, WL, foam, 0.85)
        x += run + rng.randint(1, 4)


def pier_frame(rng):
    lit, mid, deep = dark()
    for x, top, wide in ((168, 124, 9), (185, 116, 10), (203, 129, 9)):  # old piles in front, cut off at different heights
        for y in range(top, H):
            box(x, y, x + wide - 1, y, mid)
            box(x, y, x + 2, y, deep)
            if (y * 5 + x) % 7 < 4:
                dot(x + wide - 1, y, lit)
            if (y + x) % 9 == 0:
                box(x + 3, y, x + 5, y + 3, deep)
        box(x + 1, top - 1, x + wide - 2, top - 1, lit)
        box(x, top + 9, x + wide - 1, top + 11, deep)
    for x0, y0, x1, y1 in ((176, 134, 185, 127), (194, 127, 203, 139), (211, 139, 224, 132)):  # and the rope between them
        for d in (0, 1):
            stroke([(x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8 + 5 * math.sin(math.pi * i / 8) + d) for i in range(9)], lit if d == 0 else mid)
    for x in range(0, W):  # weed at their feet
        if 164 < x < 216 and rng.random() < 0.6:
            box(x, H - rng.randint(1, 5), x, H - 1, deep)


# ---------- a frozen lake ----------

SNOW = ('#ffffff', '#e8f0f6', '#c3d5e6', '#a6bfd8')


def ice_land(rng):
    sky({
        'dawn': ('#8e9cc4', '#b7b8d6', '#ecc6cf', '#fbe2d2'), 'day': ('#a9c7de', '#c4d9e6', '#dde8ec', '#f1f1ea'), 'golden': ('#a59cae', '#d8b09a', '#f6c98c', '#ffe6b4'),
        'dusk': ('#3b4274', '#6c5f92', '#b97f9d', '#f0a498'), 'night': ('#0f1738', '#142047', '#1c2c56', '#273b66'),
    }, rng)
    heavens(188, {'dawn': 70, 'day': 24, 'golden': 66, 'night': -40}, rng, 60)
    if phase == 'night':  # the northern lights: two curtains, bright along the foot, rising into violet
        for base, sway, reach, tone, tip in ((56, 0, 34, '#5fe0a8', '#7a5fc4'), (34, 2.2, 26, '#49c7b4', '#8a5cc0')):
            for x in range(W):
                foot = base + 9 * math.sin(x / 27 + sway) + 4 * math.sin(x / 9 + sway * 2)
                ray = 0.64 + 0.26 * math.sin(x // 2 * 1.7 + sway) * math.sin(x * 0.23)
                fade = min(1, x / 40 + 0.25, (W - x) / 50 + 0.2)
                for d in range(reach):
                    share = (1 - d / reach) ** 1.5 * ray * fade * 0.72 * (0.5 if d < 1 else 1)
                    dot(x, round(foot) - d, mix(rgb(tone), rgb(tip), min(1, d // 5 * 5 / reach * 1.5)), round(share * 7) / 7)
    flat_clouds(((20, 96, 30, 1), (6, 80, 31, 0), (120, 176, 44, 1), (138, 190, 45, 0)) if phase != 'night' else (), ink('#ffffff', 0, 0.3), ink('#d3dfe9', 0.1), rng)
    white = [ink(c, 0.1, lit) for c, lit in zip(SNOW, (0.45, 0.15, 0, 0))]
    far = ridge([(0, 78), (22, 70), (46, 66), (70, 72), (96, 80), (118, 76), (142, 68), (164, 72), (190, 80), (220, 74)], rng, 4)
    for x in range(W):  # round snowy hills
        falling = far[min(W - 1, x + 6)] > far[max(0, x - 6)]
        box(x, far[x], x, WL - 1, mix(white[1] if falling else white[2], air, 0.35))
        for y in range(far[x] + 4, WL, 5):  # bare woods on them, as a stipple
            if (x * 7 + y * 3) % 11 < 3:
                box(x, y, x, y + 2, mix(ink('#7d92a8'), air, 0.5))
    for x0, x1, top in ((0, 74, 88), (120, 220, 90)):  # the shore's own spruces under snow
        line = [round(top + 3 * math.sin(x / 13)) for x in range(W)]
        wood(line, x0, x1, rng, (ink('#6d8d92', 0.22), ink('#4f7480', 0.22), ink('#41626f', 0.22)), (9, 18), (3, 5), 2.6, ((3, 1), (10, 0.8)), white[0])
    mist(((-20, 240, 92, 97, 0.4), (60, 200, 86, 90, 0.3)), 1, rng)
    drift = ridge([(0, 95), (26, 97), (60, 100), (92, 102), (130, 102), (170, 100), (220, 96)], rng, 5)
    for x in range(W):
        box(x, drift[x], x, WL - 1, white[1])
        dot(x, drift[x], white[0])
        if drift[x] < WL - 3:
            box(x, WL - 2, x, WL - 1, white[2])
    for x, tall in ((132, 13), (139, 20), (147, 12), (170, 16), (178, 26), (187, 34), (197, 24), (205, 38), (214, 28)):
        conifer(x, drift[x] + 1, tall, 2.4 + tall / 7, rng, ink('#5d8a80', 0, 0.1), ink('#33606a'), ink('#264c5a'), white[0])
    # The hut: red boards, snow on the roof, a stovepipe, a lit window.
    red = ink('#c4513f', 0, 0.2), ink('#a53c34'), ink('#7c2c2e')
    box(16, 82, 47, 103, red[1])
    for x in range(16, 48, 4):
        box(x, 82, x, 103, red[2])
    box(45, 82, 47, 103, red[0])
    for y in range(8):
        box(20 - y - 1, 74 + y, 43 + y + 1, 74 + y, white[1] if y < 6 else white[2])
    box(20, 73, 43, 73, white[0])
    for x in range(12, 52, 6):  # icicles along the eaves
        box(x, 82, x, 82 + x % 4, white[0])
    box(37, 64, 39, 73, ink('#4e4f5c'))
    box(36, 63, 40, 63, ink('#6a6b78'))
    warm = rgb('#ffc862') if phase in ('dusk', 'night', 'dawn', 'golden') else ink('#ffe7a8')
    box(34, 87, 42, 95, ink('#f1ece2'))
    box(35, 88, 41, 94, warm)
    box(38, 88, 38, 94, ink('#f1ece2'))
    box(35, 91, 41, 91, ink('#f1ece2'))
    box(20, 87, 28, 103, ink('#5a3a34'))
    box(21, 88, 27, 103, ink('#774a3c'))
    dot(26, 96, ink('#e2c37a'))
    box(12, 102, 52, 103, white[0])
    # A crate to sit on, a bucket, and a crook stuck in the ice for the lantern.
    crate = ink('#c79a62', 0, 0.2), ink('#a57a4c'), ink('#73533a')
    box(85, 97, 101, 103, crate[1])
    box(85, 97, 101, 97, crate[0])
    for y in (99, 101):
        box(86, y, 100, y, crate[2])
    for x in (85, 93, 101):
        box(x, 98, x, 103, crate[0] if x > 93 else crate[1])
    box(75, 98, 80, 103, ink('#8296a4'))
    box(79, 98, 80, 103, ink('#b9c8d0', 0, 0.2))
    box(74, 97, 81, 97, ink('#c9d6dc', 0, 0.2))
    stroke([(75, 96), (77, 93), (79, 93), (80, 96)], ink('#5d6c78'))
    box(62, 74, 62, 103, ink('#5a4a42'))
    stroke([(62, 74), (64, 71), (67, 71), (68, 73)], ink('#5a4a42'))


def ice_water():
    mirror(('#b9bfdb', '#c4dcea', '#dcb99c', '#7d78a4', '#24396a'), 0.62, 0.05, 7, 0.4)
    rng = random.Random(6)
    pale, crack = ink('#ffffff', 0, 0.3), ink('#8fb4cf')
    for _ in range(34):  # snow lying on the ice in long thin drifts
        y = WL + 2 + int(rng.random() ** 1.3 * 50)
        x, wide = rng.randint(-10, W), rng.randint(8, 16 + (y - WL))
        if abs(x + wide / 2 - 150) > 16 + wide / 2 or y > WL + 12:
            box(x, y, x + wide, y, pale, 0.75)
            box(x + 3, y + 1, x + wide - 5, y + 1, pale, 0.4)
    for points in ([(-2, 121), (30, 124), (52, 119), (84, 127), (120, 124), (152, 131), (196, 128), (222, 134)], [(84, 127), (96, 139), (90, 157)], [(152, 131), (146, 143), (158, 157)], [(52, 119), (60, 112), (92, 109)], [(196, 128), (206, 117), (222, 113)], [(30, 124), (22, 138), (30, 157)]):
        stroke(points, crack, 0.8)
        stroke([(x, y + 1) for x, y in points], pale, 0.45)
    for y in range(-3, 4):  # the hole he has cut, with the broken ice heaped at its rim
        for x in range(-13, 14):
            far = math.hypot(x / 11.5, y / 2.7)
            if far <= 1.12:
                dot(150 + x, WL + 3 + y, ink('#2f5a78') if far < 0.72 else ink('#4c7f9c') if far < 0.88 else pale)
    for x, y in ((136, 106), (165, 107), (139, 109), (161, 109)):
        box(x, y, x + 2, y, pale)
        box(x, y + 1, x + 2, y + 1, crack)


def ice_frame(rng):
    lit, mid, deep = dark()
    snow = [near(c, l) for c, l in zip(('#e6eef6', '#b9cde0', '#8ea9c6'), (0.2, 0, 0))]
    foot = bank([(134, 157), (150, 152), (166, 146), (184, 143), (202, 138), (220, 133)], rng, snow[0], snow[1], snow[2], 6)
    for x, y in foot.items():
        dot(x, y, snow[0])
    for x, up, lean in ((196, 24, 3), (201, 34, -2), (206, 28, 4), (211, 40, 1), (216, 30, -3)):  # dead reeds with snow on their heads
        y = foot[x]
        stroke([(x, y), (x + lean * 0.4, y - up * 0.6), (x + lean, y - up)], mid)
        box(x + lean - 1, y - up + 2, x + lean, y - up + 7, mid)
        box(x + lean - 1, y - up + 1, x + lean, y - up + 1, snow[0])
    # A bough of spruce at the top left, with snow along it.
    for path in ([(0, 16), (20, 15), (42, 20), (62, 28), (74, 36)], [(0, 4), (22, 4), (40, 8), (54, 13)], [(0, 34), (16, 35), (30, 41)]):
        path = thin(path)
        for i, (x, y) in enumerate(path):
            hang = round(7 * (1 - i / len(path)) ** 0.7) + rng.randint(0, 2)
            for k in range(hang):
                dot(x - k // 2, y + k, deep if k > hang * 0.6 else mid)
            if (i // 5) % 4 < 3:
                dot(x, y - 1, snow[0])
                if (i // 3) % 3:
                    dot(x, y, snow[1])


# ---------- a cypress swamp ----------


def moss(x, y, length, colour, rng, cover=1):
    """A beard of hanging moss: strands of different lengths, longest in the middle."""
    wide = max(1, length // 6)
    for dx in range(-wide, wide + 1):
        end = round(length * (1 - abs(dx) / (wide + 1)) * rng.uniform(0.7, 1.05))
        for d in range(end):
            if d < 3 or rng.random() < 0.86:
                dot(x + dx + (d // 7) % 2 * (dx < 0) - (d // 9) % 2 * (dx > 0), y + d, colour, cover)


def cypress(cx, foot, wide, flare, lit, mid, dim, top=0):
    """A bald cypress: a straight trunk that swells into folds where it meets the water."""
    for y in range(top, foot + 1):
        half = wide / 2 + flare * max(0, (y - foot + 46) / 46) ** 3.2
        for x in range(round(cx - half), round(cx + half) + 1):
            t = (x - cx) / max(half, 1)
            fold = math.sin(t * (4 + flare * 0.42) + (y - foot) * 0.015)
            dot(x, y, lit if t > 0.5 and fold > -0.3 or fold > 0.86 and t > -0.2 else dim if t < -0.45 or fold < -0.62 else mid)


def bayou_land(rng):
    sky({
        'dawn': ('#a7b3a9', '#cfd0b4', '#efe3bd'), 'day': ('#b3c98d', '#d0dda0', '#eef0bd'), 'golden': ('#c98f47', '#eeb655', '#ffe08a'),
        'dusk': ('#3f4760', '#7d6274', '#d98a72'), 'night': ('#132134', '#1b3142', '#28454f'),
    }, rng)
    heavens(134, {'dawn': 60, 'day': 34, 'golden': 62, 'night': 34}, rng, 24)
    greys = lambda haze: (ink('#b3a384', haze, 0.25), ink('#85806a', haze), ink('#5f6353', haze))
    leaf = lambda haze: (ink('#a9bd5f', haze, 0.2), ink('#75944f', haze), ink('#4d7046', haze))
    # Three ranks of trees going back into the haze.
    for haze, trunks, crown in ((0.74, (70, 88, 104, 118, 150, 163, 181, 198), 30), (0.5, (62, 97, 126, 172, 206), 24)):
        for x in trunks:
            cypress(x + rng.randint(-3, 3), WL - 3 if haze > 0.6 else WL - 1, 2 if haze > 0.6 else 4, 3 if haze > 0.6 else 5, *greys(haze))
        box(0, 0, W - 1, 12, leaf(haze)[2])
        for up in (15, 0):
            for x in range(-6, W, 17):
                heap(x + rng.randint(-5, 5), crown - up + rng.randint(-6, 5), 28, 20, rng, *leaf(haze), 7)
        for _ in range(16):
            moss(rng.randint(0, W), crown + rng.randint(-4, 4), rng.randint(10, 26), ink('#a3ab86', haze), rng)
        shore = ridge([(0, 100), (60, 101), (130, 102), (220, 99)], rng, 6)
        for x in range(W):
            box(x, shore[x], x, WL - 1, leaf(haze)[1 + (haze < 0.6)])
        mist(((-20, 240, 92, 98, 0.5), (30, 180, 84, 89, 0.3)), 1, rng)
    # The two great ones at the left, and one at the right edge.
    for x, wide, flare in ((26, 13, 15), (194, 11, 14)):
        cypress(x, WL - 1, wide, flare, *greys(0.04))
    cypress(56, WL - 1, 5, 6, *greys(0.16))
    for x, tall in ((46, 6), (50, 9), (8, 7), (172, 7), (177, 10), (212, 8), (217, 5)):  # their knees, standing out of the water
        for d in range(tall):
            box(x - d // 4, WL - tall + d, x + 1 + d // 4, WL - tall + d, greys(0)[1])
            dot(x + 1 + d // 4, WL - tall + d, greys(0)[0])
    beard = ink('#8f9a78', 0.02), ink('#a9b28c', 0.02, 0.15)
    for x in range(-4, W, 13):  # the crown overhead, and what hangs from it
        if not 96 < x < 160:
            heap(x + rng.randint(-3, 3), 14 + rng.randint(-4, 6), 24, 20, rng, *leaf(0.06), 8)
    for x, y, long in ((8, 16, 34), (20, 20, 22), (40, 18, 42), (52, 20, 28), (68, 16, 38), (82, 14, 24), (92, 8, 16), (166, 12, 24), (178, 18, 40), (188, 18, 26), (204, 20, 44), (214, 18, 30)):
        moss(x, y, long, beard[0], rng)
        moss(x + 1, y, round(long * 0.6), beard[1], rng)
    # A flat boat, square at both ends, tied to the great tree.
    hull = ink('#a8a06f', 0, 0.2), ink('#7f7d58'), ink('#5a5c46'), ink('#3e4238')
    for y in range(96, WL):
        x0, x1 = 48 + max(0, y - 98), 101 - max(0, y - 98) * 1.5
        box(round(x0), y, round(x1), y, hull[0] if y == 96 and x0 else hull[1] if y < 100 else hull[2] if y < 102 else hull[3])
    for x in (62, 76, 90):
        box(x, 98, x, 102, hull[2])
    box(85, 97, 101, 97, hull[0])
    box(48, 96, 84, 96, hull[0])
    dot(101, 96, pic[95][101])
    box(85, 96, 101, 96, pic[95][101])
    stroke([(48, 97), (42, 99), (37, 96)], ink('#c9bb93'))
    stroke([(80, 95), (64, 93), (54, 90)], ink('#a5794c'))  # the paddle, laid across
    box(50, 88, 54, 90, ink('#a5794c'))
    box(68, 72, 68, 96, ink('#4e4a3c'))
    stroke([(68, 72), (70, 69), (73, 69), (74, 71)], ink('#4e4a3c'))


def bayou_water():
    mirror(('#7f8c78', '#5d7a4c', '#8a6330', '#3c4152', '#10242c'), 0.36, 0.06, 4)
    rng = random.Random(21)
    pad, rim, shade = ink('#7fae54', 0, 0.1), ink('#b7d67a', 0, 0.25), ink('#47703f')
    for _ in range(120):  # duckweed in rafts
        y = WL + 1 + int(rng.random() ** 1.4 * 46)
        x = rng.choice((rng.randint(0, 70), rng.randint(100, W)))
        if not (y < WL + 7 and 140 < x < 160):
            box(x, y, x + rng.randint(1, 5), y, pad, 0.55)
    for x, y, wide in ((14, 124, 9), (28, 129, 11), (8, 136, 13), (46, 121, 7), (104, 141, 11), (120, 147, 13), (90, 150, 13), (128, 136, 8), (176, 116, 7), (188, 112, 6), (204, 119, 9), (60, 143, 12)):  # lily pads, each with its notch
        box(x + 1, y - 1, x + wide - 2, y - 1, rim)
        box(x, y, x + wide - 1, y, pad)
        box(x + 1, y + 1, x + wide - 2, y + 1, shade)
        dot(x + wide // 2, y + 1, pic[y + 2][x])
    for x, y in ((33, 126), (109, 138), (208, 116)):
        shape({y - 2: (x + 1, x + 1), y - 1: (x, x + 2), y: (x - 1, x + 3)}, ink('#fbe9f0', 0, 0.25))
        dot(x + 1, y, ink('#f0b9cc'))


def bayou_frame(rng):
    lit, mid, deep = dark()
    foot = bank([(168, 157), (180, 151), (194, 146), (208, 140), (220, 137)], rng, lit, mid, deep)
    for x, tall in ((184, 11), (190, 19), (197, 13), (203, 26), (209, 16), (215, 22)):  # knees
        for d in range(tall):
            half = 1 + d // 5
            box(x - half, foot[x] - tall + d, x + half, foot[x] - tall + d, mid)
            dot(x + half, foot[x] - tall + d, lit)
    blades(foot, rng, mid, (4, 10))
    # A branch across the top left corner, hung with moss.
    for path, thick in (([(0, 24), (22, 17), (46, 14), (70, 17), (96, 12)], 4), ([(220, 10), (204, 13), (186, 9), (170, 12)], 3)):
        path = thin(path)
        for i, (x, y) in enumerate(path):
            box(x, y, x, y + max(0, round(thick * (1 - i / len(path)))), mid)
    for x, y, long in ((6, 24, 46), (15, 21, 30), (26, 18, 58), (36, 16, 34), (47, 15, 44), (58, 16, 22), (71, 18, 32), (84, 15, 18), (94, 13, 26), (174, 12, 22), (186, 11, 40), (198, 13, 28), (209, 13, 54), (217, 12, 36)):
        moss(x, y, long, mid, rng)
        moss(x - 1, y, round(long * 0.45), deep, rng)


# ---------- the Sea of Galilee ----------


def galilee_land(rng):
    sky({
        'dawn': ('#8f9cc6', '#c4b2cb', '#f3bfae', '#ffdf9f'), 'day': ('#7fb6d2', '#a5cddb', '#cfe2dc', '#f3ecd2'), 'golden': ('#a08a8f', '#d99f74', '#fbbf62', '#ffeaa0'),
        'dusk': ('#373a6c', '#71558a', '#c96f80', '#ffa46a'), 'night': ('#141a42', '#1c2553', '#293463', '#3a4670'),
    }, rng)
    heavens(150, {'dawn': 74, 'day': 20, 'golden': 70, 'night': 22}, rng, 72)
    flat_clouds(((86, 150, 40, 1), (104, 164, 41, 0), (20, 74, 52, 1), (8, 66, 53, 0), (158, 219, 54, 1), (170, 219, 55, 0)), ink('#fffaf0', 0, 0.45), ink('#dcd9d6', 0.2, 0.1), rng)
    # Across the lake: the long level heights to the east, folded by dry valleys, and in front of them lower brown hills.
    for points, haze, tones, seed in (
        ([(0, 73), (30, 70), (70, 72), (110, 70), (150, 74), (190, 71), (220, 73)], 0.52, ('#cdb79a', '#b39c8a'), 2),
        ([(0, 86), (24, 80), (52, 83), (84, 90), (112, 87), (140, 82), (168, 86), (196, 80), (220, 84)], 0.28, ('#c9ab7c', '#a08864'), 5),
        ([(0, 95), (30, 92), (64, 97), (100, 99), (140, 97), (180, 94), (220, 97)], 0.14, ('#a9a368', '#84854f'), 9),
    ):
        top = ridge(points, rng, 5)
        warp = random.Random(seed)
        folds = sorted(warp.uniform(0, W) for _ in range(15))
        for x in range(W):
            for y in range(top[x], WL):
                near_fold = min(((x - f) - (y - top[x]) * 0.35 * (1 if i % 2 else -1) for i, f in enumerate(folds)), key=abs)
                dot(x, y, ink(tones[0], haze, 0.28) if 0 < near_fold < 7 else ink(tones[1], haze))
    for x, y in ((158, 95), (161, 94), (164, 95), (167, 93), (171, 95), (174, 94)):  # a village of a few white houses at the water
        box(x, y, x + 2, y + 2, ink('#f6ecd6', 0.12, 0.3))
        dot(x, y + 1, rgb('#ffd27a') if phase in ('dusk', 'night') else ink('#a08c78', 0.1))
    mist(((-20, 240, 99, 103, 0.35), (40, 200, 90, 93, 0.25)), 1, rng)
    sail = ink('#fff3d8', 0.05, 0.35), ink('#d8bf98', 0.05)
    for x, y, tall in ((117, 101, 10), (128, 102, 6)):  # two boats out on the water, square sails set
        for d in range(tall - 1):
            wide = tall * (0.3 + 0.1 * math.sin(math.pi * d / tall))
            box(round(x - wide), y - tall + d - 1, round(x + wide), y - tall + d - 1, sail[0])
            box(round(x - wide), y - tall + d - 1, round(x - wide * 0.4), y - tall + d - 1, sail[1])
        box(x, y - tall - 3, x, y, ink('#6b4a38', 0.05))
        box(x - tall // 2 - 1, y, x + tall // 2 + 1, y + (tall > 8), ink('#6b4a38', 0.05))
    # The shore at the right: pebbles and black basalt, nets hung on poles to dry, and a fire of coals.
    beach = ridge([(156, 104), (164, 102), (180, 100), (200, 97), (220, 95)], rng, 5)
    for i, top in enumerate(beach):
        for y in range(top, WL):
            dot(156 + i, y, ink('#e3cda2', 0, 0.2) if y == top else ink('#c9b088') if (i * 5 + y * 3) % 7 else ink('#8f7d68'))
    for x0, y0, x1, y1 in ((163, 100, 170, 103), (190, 98, 194, 101), (208, 99, 219, 103)):
        rock({y: (x0 + (y == y0), x1 - (y == y0)) for y in range(y0, y1 + 1)}, rng, ink('#8c8a90', 0, 0.2), ink('#62626c'), ink('#45464f'), cracks=0)
    pole, twine = ink('#7a5b40'), ink('#6f6047')
    posts = ((176, 78, 100), (192, 75, 99), (209, 77, 97))
    for x, y0, y1 in posts:
        box(x, y0, x, y1, pole)
        dot(x + 1, y0, pole)
    for (x0, y0, _), (x1, y1, _) in zip(posts, posts[1:]):
        for x in range(x0, x1 + 1):
            t = (x - x0) / (x1 - x0)
            top, low = y0 + (y1 - y0) * t + 5 * math.sin(math.pi * t) + 1, 90 + 4 * math.sin(math.pi * t) + math.sin(x * 0.9)
            for y in range(round(top), round(low)):
                if y == round(top) or (x + y) % 5 == 0 or (x - y) % 5 == 0:
                    dot(x, y, twine)
                else:
                    dot(x, y, ink('#e2d0a8', 0, 0.1), 0.22)
            if x % 4 == 1:
                box(x, round(low), x, round(low) + 1, ink('#54555e'))  # the stones that weigh it down
    # The boat, side on: a full plank hull, high at the bow, a mast with its sail furled on the yard.
    plank = ink('#c08a55', 0, 0.25), ink('#99683f'), ink('#744c32'), ink('#4d3428')
    for x in range(26, 102):
        sheer = 97 - max(0, (46 - x) / 20) ** 2 * 11
        keel = WL - 1 if 34 < x < 95 else WL - 1 - ((34 - x) * 0.8 if x < 35 else (x - 94) * 0.95)
        for y in range(round(sheer), round(keel) + 1):
            down = y - round(sheer)
            dot(x, y, plank[0] if down == 0 else plank[2] if down == 1 or down == 4 else plank[3] if y > keel - 1 else plank[1])
    stroke([(26, 88), (24, 83), (25, 80), (27, 79)], plank[1])
    stroke([(27, 87), (25, 83), (26, 80)], plank[0])
    for x in (44, 60, 76):
        box(x, 98, x, 101, plank[2])
    box(57, 40, 58, 96, plank[2])
    box(58, 40, 58, 96, plank[1])
    for x in range(36, 84):  # the yard, and the sail rolled along it
        y = 50 - (x - 58) * 0.16
        dot(x, round(y), plank[2])
        fat = 2 + round(1.6 * math.sin((x - 36) / 48 * math.pi)) - (x % 8 == 0)
        box(x, round(y) + 1, x, round(y) + fat, ink('#efe0bd', 0, 0.25) if x % 8 else ink('#a98f69'))
        dot(x, round(y) + fat + 1, ink('#c4ad85'))
    for a, b in (((58, 41), (27, 82)), ((58, 41), (84, 96)), ((37, 53), (41, 92)), ((82, 47), (80, 96))):
        stroke([a, b], ink('#8c7654'), 0.75)
    for x in range(34, 55):  # a net heaped over the side
        low = 98 + round(2.5 * math.sin(x * 0.45) + 1)
        for y in range(94 - round(2 * math.sin((x - 34) / 20 * math.pi)), min(low, WL)):
            dot(x, y, ink('#b9a679', 0, 0.1) if (x + y) % 3 == 0 or (x - y) % 4 == 0 else ink('#75674c'))
        if x % 5 == 0:
            dot(x, min(low, WL - 1), ink('#e8dcc0'))
    stroke([(58, 72), (64, 70), (67, 71)], plank[2])  # a bracket on the mast for the lantern


def galilee_water():
    mirror(('#93a0c4', '#5f9fb4', '#a87b56', '#4c4a76', '#16214c'), 0.34, 0.07, 8)
    rng = random.Random(2)
    x = 154
    while x < W:  # the small wash along the beach
        run = rng.randint(3, 9)
        box(x, WL, x + run, WL, ink('#ffffff', 0, 0.3), 0.75)
        x += run + rng.randint(1, 5)


def galilee_frame(rng):
    lit, mid, deep = dark()
    foot = bank([(128, 157), (142, 152), (160, 147), (180, 143), (200, 139), (220, 136)], rng, lit, mid, deep)
    for x, wide, tall in ((143, 13, 6), (156, 12, 5), (205, 20, 10)):  # basalt
        for y in range(tall):
            half = wide / 2 * math.sqrt(1 - ((tall - y - 0.5) / tall) ** 2 * 0.8)
            box(round(x - half), foot[x] - tall + 2 + y, round(x + half), foot[x] - tall + 2 + y, lit if y == 0 else mid if y < tall * 0.6 else deep)
    blades({x: y for x, y in foot.items() if x > 189 or x < 150}, rng, mid, (5, 13), 4)
    # Palm leaves hanging in from the top right, each a curved rib with its blades.
    for x0, y0, reach, drop, rise in ((224, 2, -66, 26, 6), (224, -2, -50, 6, 3), (222, 8, -52, 46, 4), (226, 12, -30, 56, 2), (224, 22, -18, 62, 0)):
        for i in range(60):
            t = i / 59
            px, py = x0 + reach * t, y0 + drop * t * t - rise * math.sin(t * math.pi)
            dot(round(px), round(py), mid)
            blade = 13 * math.sin(math.pi * min(1, t * 0.86 + 0.14)) ** 0.7
            if i % 2 == 0:
                stroke([(px, py), (px - 2.5 + (1 - t) * 1.5, py + blade * 0.6), (px - 3, py + blade)], mid if i % 4 else lit)
                stroke([(px, py), (px - 5 * (1 - t) - 2, py - blade * 0.28)], mid)


# ---------- who lives there ----------

# Four pictures each: at rest, looking up at a bite, and two of leaving when the day's goal is met. Colours by letter, as at noon.
FUR = {
    'w': '#f4f1e8', 'W': '#cfd0cc', 'k': '#4a4248', 'b': '#b07a4e', 'B': '#7d5638', 'o': '#e07b35', 'O': '#b25628', 'y': '#e9b23c', 'g': '#9aa6ae', 'G': '#6f7a80',
    'a': '#6f7f4c', 'A': '#4c5a3a', 'e': '#f2d25c', 's': '#efe6d2', 'S': '#cdbfa6',
}
turned = lambda rows: tuple(row[::-1] for row in rows)
GOAT = ('....k............', '..kk.k...........', '.wwkw............', 'wwkwww...........', 'kwwwwww..........', '..w.wwwwwwwwww...', '..W.wwwwwwwwwwww.', '....wwwwwwwwwwwWw', '....wwwwwwwwwwWW.', '....WwwWWWWWwwW..', '.....WWWWWWWWWW..')
GOAT_UP = ('.kk..............', 'k.wkw............', '.wwkww...........', '.kwwww...........', '..Wwwww..........', '..W.wwwwwwwwww...') + GOAT[6:]
GOAT_LEGS = (('.....w.w....w.w..', '.....w.W....w.W..', '.....W.W....W.W..', '.....k.k....k.k..'), ('....w...w..w...w.', '....w...W..w...W.', '...W....W.W....W.', '...k....k.k....k.'))
DEER_BODY = ('.....bbbbbbbbbbw..', '....bbbbbbbbbbbw..', '....bbbbbbbbbbbb..', '....BbbbbbbbbbB...', '.....BwwwwwwBBB...')
DEER_LEGS = (('.....b.b....b.b...', '.....b.B....b.B...', '.....b.B....b.B...', '.....B.B....B.B...', '.....k.k....k.k...'), ('....b...b..b...b..', '....b...B..b...B..', '...b....B.b....B..', '...B....B.B....B..', '...k....k.k....k..'))
DEER_UP = ('B..B..............', '.BB...............', 'wbbb..............', 'kbbbb.............', '...bb.............', '...bbb.bbbbbbb....')
SHEEP_BODY = ('....ssssssssss..', '...sssssssssssS.', '...ssssssssssssS', '...sssssssssssS.', '...SssssssssSSS.', '....SSSSSSSSSS..')
SHEEP_LEGS = (('....k.k....k.k..', '....k.k....k.k..', '....k.k....k.k..'), ('...k...k..k...k.', '...k...k..k...k.', '..k....k.k....k.'))
SHEEP_UP = ('.kk.............', 'kkkk............', 'kkkks...........', '..kss...........')
FOX_TROT = ('.................', '..o.o............', '..ooo............', '.okoo............', 'kwwooo.........oo', '..wooooooooo.oooo', '....oooooooooooow', '....ooooooooo.www', '....OwwwwwwOO....')
LIFE = {
    'place_peaks': {
        'frames': (GOAT + GOAT_LEGS[0], GOAT_UP + GOAT_LEGS[0], turned(GOAT + GOAT_LEGS[0]), turned(GOAT + GOAT_LEGS[1])),
        'foot': (168, 143), 'exit': (226, 132), 'arc': 0,
    },
    'place_falls': {
        'frames': (('..................',) + ('.......bbbbbbb....',) + DEER_BODY[:3] + ('..bbBbbbbbbbbbB...', '.bb..BwwwwwwBBB...') + tuple(a + b[3:] for a, b in zip(('bbb', 'wb.', 'k..', '...', '...'), DEER_LEGS[0])), DEER_UP + DEER_BODY + DEER_LEGS[0], turned(DEER_UP + DEER_BODY + DEER_LEGS[0]), turned(DEER_UP + DEER_BODY + DEER_LEGS[1])),
        'foot': (178, 101), 'exit': (228, 97), 'arc': 0,
    },
    'place_pier': {
        'frames': (
            ('...ww......', '..wwww.....', 'yywkww.....', '..wwww.....', '..wwwwg....', '..wwwgggg..', '..wwwgggggk', '...wwwwwkk.', '....www....', '....y.y....', '....y.y....'),
            ('..wwk......', '.yywww.....', 'yy.www.....', '...www.....', '..wwwwg....', '..wwwgggg..', '..wwwgggggk', '...wwwwwkk.', '....www....', '....y.y....', '....y.y....'),
            ('k.................k', '.gg.............gg.', '..ggg.........ggg..', '....ggg..w..ggg....', '......ggwwwgg......', '.........ww........', '.........wy........'),
            ('...................', '...................', '.........w.........', '......ggwwwgg......', '...ggggg.ww.ggggg..', '.gg......wy......gg', 'k.................k'),
        ),
        'foot': (184, 115), 'exit': (60, -12), 'arc': 14,
    },
    'place_ice': {
        'frames': (
            ('.o..o........', '.oooo........', 'okook........', 'kwwoo........', '.wwooo.......', '..wwooo......', '..wwoooo.....', '..wwooooo....', '..wwoooooo.oo', '...wooOooooow', '...ooOOoooww.', '...kk.kk.....'),
            ('...o..o......', '...oooo......', '...okoko.....', '...oowwk.....', '..woooww.....', '..wwooo......', '..wwoooo.....', '..wwooooo....', '..wwoooooo.oo', '...wooOooooow', '...ooOOoooww.', '...kk.kk.....'),
            turned(FOX_TROT + ('....O.O....O.O...', '....O.O....O.O...', '....k.k....k.k...')), turned(FOX_TROT + ('...O...O..O...O..', '...O...O..O...O..', '..k....k.k....k..')),
        ),
        'foot': (172, 146), 'exit': (228, 136), 'arc': 0,
    },
    'place_bayou': {
        'frames': (
            ('..........aa......................', '.aa......aeka.....a..a..a.........', 'aaaaaaaaaaaaaaa..aaaaaaaaaa..a..a.', 'aAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaA', '.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.'),
            ('.aa.......aa......................', 'aaaaa....aeea.....a..a..a.........', 'awaaaaaaaaaaaaa..aaaaaaaaaa..a..a.', '..wawawaaaaaaaaaaaaaaaaaaaaaaaaaaA', '.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.'),
            ('..................................', '..........aa......................', '.aa......aeka.....a..a..a.........', 'aAaaaaaaaaaaaaa..aaaaaaaaaa..a..a.', '.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA..'),
            ('..................................', '..................................', '..........aa......................', '.aa......aeka.....................', '..................................'),
        ),
        'foot': (134, 124), 'exit': (148, 126), 'arc': 0,
    },
    'place_galilee': {
        'frames': (('................',) + SHEEP_BODY[:4] + ('.kkSssssssssSSS.', 'kkk.SSSSSSSSSS..') + tuple(a + b[3:] for a, b in zip(('kk.', '...', '...'), SHEEP_LEGS[0])), SHEEP_UP + ('..ssssssssssss..',) + SHEEP_BODY[1:] + SHEEP_LEGS[0], turned(SHEEP_UP + ('..ssssssssssss..',) + SHEEP_BODY[1:] + SHEEP_LEGS[0]), turned(SHEEP_UP + ('..ssssssssssss..',) + SHEEP_BODY[1:] + SHEEP_LEGS[1])),
        'foot': (167, 144), 'exit': (226, 137), 'arc': 0,
    },
}

# ---------- where everything goes ----------

# seat: the last column and the row of what he sits on. lantern: its hook. light: the column of the sun or moon on the water, if any, by hour.
# Then what moves, drawn by the app: falling water, snow, smoke from a chimney or a fire, the lighthouse's beam, embers, fireflies.
PLACES = {
    'place_peaks': {'said': 'A high lake under snow peaks', 'paint': (peaks_land, peaks_water, peaks_frame), 'seat': (101, 97), 'float': 150, 'lantern': (68, 73), 'light': 28, 'crop': (22, 8), 'badge': (42, 0)},
    'place_falls': {'said': 'A forest pool under a waterfall', 'paint': (falls_land, falls_water, falls_frame), 'seat': (100, 97), 'float': 134, 'lantern': (76, 73), 'light': None, 'crop': (34, 12), 'badge': (41, 4), 'more': {'falls': [[143, 157, 26, 60], [133, 166, 68, 100]], 'flies': [150, 112]}},
    'place_pier': {'said': 'A pier on the ocean, by a lighthouse', 'paint': (pier_land, pier_water, pier_frame), 'seat': (99, 93), 'float': 146, 'lantern': (69, 61), 'light': 136, 'crop': (42, 14), 'badge': (50, 7), 'more': {'beam': [179, 39]}},
    'place_ice': {'said': 'A frozen lake', 'paint': (ice_land, ice_water, ice_frame), 'seat': (101, 97), 'float': 150, 'lantern': (68, 73), 'light': None, 'crop': (10, 14), 'badge': (0, 18), 'more': {'snow': True, 'smoke': [38, 62]}},
    'place_bayou': {'said': 'A cypress swamp', 'paint': (bayou_land, bayou_water, bayou_frame), 'seat': (101, 97), 'float': 148, 'lantern': (74, 71), 'light': 134, 'crop': (14, 14), 'badge': (4, 14), 'more': {'flies': [150, 100]}},
    'place_galilee': {'said': 'A boat on the Sea of Galilee', 'paint': (galilee_land, galilee_water, galilee_frame), 'seat': (99, 97), 'float': 140, 'lantern': (67, 71), 'light': 150, 'crop': (22, 14), 'badge': (4, 14), 'more': {'embers': [160, 101], 'smoke': [160, 98]}},
}


def light_on_water(spec, seed):
    """The dashes, the sun's or moon's column and the lantern's column, as dock_scene.py lays them, kept off the float."""
    rng = random.Random(seed)
    dashes = []
    while len(dashes) < 62:
        depth = rng.random() ** 2.2
        y, length = WL + 1 + int(depth * (H - WL - 3)), rng.randint(2, 4 + int(depth * 6))
        x = rng.randint(0, W - length)
        if all(abs(y - oy) > 1 or x > ox + long + 2 or ox > x + length + 2 for ox, oy, long in dashes) and not (y < WL + 6 and x < spec['float'] + 6 and x + length > spec['float'] - 6):
            dashes.append([x, y, length])
    dashes.sort(key=lambda dash: (dash[1], dash[0]))
    column, y = [], WL + 1
    while spec['light'] and y < H - 4:
        depth = (y - WL) / (H - WL)
        length = rng.randint(2, 3 + int(depth * 8))
        column.append([spec['light'] - length // 2 + rng.randint(-1 - int(depth * 4), 1 + int(depth * 4)), y, length])
        y += 1 if depth < 0.12 else rng.choice((1, 2, 2, 3))
    lamp, y = [], 2 * WL - spec['lantern'][1] - 27
    while y < H - 6:
        length = rng.randint(2, 5)
        lamp.append([spec['lantern'][0] - length // 2 + rng.randint(-2, 2), y, length])
        y += rng.randint(2, 5)
    return dashes, column, lamp


def save_small(image, path):
    """As few bytes as it goes: with a palette when the colours fit one."""
    if image.mode == 'RGB':  # colours that are nearly another, more common one become that one; small bright things keep theirs
        common = [colour for _, colour in sorted(image.getcolors(W * H), reverse=True)]
        for least in range(2, 60):
            kept, becomes = [], {}
            for colour in common:
                close = min(kept, key=lambda k: math.dist(k, colour), default=colour)
                becomes[colour] = close if kept and math.dist(close, colour) < least else colour
                if becomes[colour] == colour:
                    kept.append(colour)
                if len(kept) > 100:
                    break
            if len(kept) <= 100:
                break
        image.putdata([becomes[colour] for colour in image.getdata()])
    colours = image.convert('RGBA').getcolors(256)
    if colours:
        table = {colour: i for i, (_, colour) in enumerate(sorted(colours, key=lambda item: item[1][3]))}
        flat = Image.new('P', image.size)
        flat.putpalette([part for colour in table for part in colour[:3]])
        flat.putdata([table[pixel] for pixel in image.convert('RGBA').getdata()])
        image = flat
        if next(iter(table))[3] == 0:
            image.save(path, optimize=True, transparency=0)
            return
    image.save(path, optimize=True)


data, flat = {}, {}
for seed, (place, spec) in enumerate(PLACES.items()):
    (OUT / place).mkdir(exist_ok=True)
    land, water, frame = spec['paint']
    frames = LIFE[place]['frames']
    boxes, left = [], 0
    for rows in frames:
        boxes.append([left, H, len(rows[0]), len(rows)])
        left += len(rows[0]) + 1
    for phase in PHASES:
        air = {'dawn': rgb('#dcd6df'), 'day': rgb('#d9e8e4'), 'golden': rgb('#f3cf98'), 'dusk': rgb('#a08cb0'), 'night': rgb('#46558a')}[phase]
        if place == 'place_bayou':
            air = {'dawn': rgb('#dcdcc0'), 'day': rgb('#dbe5a8'), 'golden': rgb('#f5c968'), 'dusk': rgb('#a47a80'), 'night': rgb('#2f4f58')}[phase]
        pic = [[(0, 0, 0)] * W for _ in range(WL)]
        land(random.Random(seed + 31))
        water()
        bg = Image.new('RGB', (W, H))
        bg.putdata([colour for row in pic for colour in row])
        save_small(bg, OUT / place / f'bg-{phase}.png')
        pic = [[(0, 0, 0, 0)] * W for _ in range(H)]
        frame(random.Random(seed + 7))
        fg = Image.new('RGBA', (W, H + max(len(rows) for rows in frames)))
        fg.putdata([colour for row in pic for colour in row])
        fur = {}
        for letter, colour in FUR.items():
            shadow, amount = PIECE_SHADOW[phase]
            fur[letter] = mix(mix(rgb(colour), rgb(shadow), amount * 0.72), rgb('#8fa0d0'), 0.12 if phase == 'night' else 0) + (255,)
        for (x, y, _, _), rows in zip(boxes, frames):
            fg.paste(sprite(rows, fur), (x, y))
        save_small(fg, OUT / place / f'fg-{phase}.png')
        # What stands in for it while it is on its way: its sky and its water as one colour each, and the colour of its top row.
        flat.setdefault(place, {})[phase] = ['#%02x%02x%02x' % bg.convert('RGB').crop(area).resize((1, 1), Image.BOX).getpixel((0, 0)) for area in ((0, 0, W, WL), (0, WL, W, H), (0, 0, W, 1))]
    end, deck = spec['seat']
    angler = [end - 12, deck - 23 - dock.BODY_Y]
    dashes, column, lamp = light_on_water(spec, seed + 50)
    (cx, foot), (ex, ey) = LIFE[place]['foot'], LIFE[place]['exit']
    data[place] = {
        'said': spec['said'], 'flat': flat[place],
        'place': {
            'angler': angler, 'lantern': [spec['lantern'][0] - 1, spec['lantern'][1] + 1], 'lantern_glow': [spec['lantern'][0] - 12, spec['lantern'][1] - 7],
            'bobber': [spec['float'] - 1, WL - 3], 'bobber_dip': [spec['float'] - 1, WL - 1],
            'rod_tip': {pose: [angler[0] + dock.BODY_X + x, angler[1] + dock.BODY_Y + y] for pose, (x, y) in dock.rod_tip.items()},
        },
        'life': {'frames': boxes, 'at': [cx, foot - len(frames[0])], 'look': [cx, foot - len(frames[1])], 'go': [cx, foot - len(frames[2])], 'exit': [ex, ey - len(frames[2])], 'arc': LIFE[place]['arc']},
        'dashes': dashes, 'light_column': column, 'lantern_column': lamp,
    } | spec.get('more', {})

# ---------- every place small, for the Awards screen: the home lake first ----------


def compose(name, phase, pose='idle', lit=False):
    """One frame, put together from the written files as the app does it. Without what moves."""
    scene, there = dock.scene, dock.scene if name == 'home' else data[name]
    folder = OUT if name == 'home' else OUT / name
    look, place = scene['phases'][phase], there['place']
    atlas = Image.open(OUT / f'pieces-{phase}.png')
    piece = {key: atlas.crop((b['x'], b['y'], b['x'] + b['w'], b['y'] + b['h'])) for key, b in scene['pieces'].items()}
    picture, fg = Image.open(folder / f'bg-{phase}.png').convert('RGBA'), Image.open(folder / f'fg-{phase}.png').convert('RGBA')
    things = Image.new('RGBA', picture.size)
    if lit and phase in ('golden', 'dusk', 'night'):
        things.alpha_composite(piece['lantern_glow'], tuple(place['lantern_glow']))
    things.alpha_composite(piece['lantern_on' if lit else 'lantern_off'], tuple(place['lantern']))
    things.alpha_composite(piece[f'angler_{pose}'], tuple(place['angler']))
    float_ = 'bobber_dip' if pose == 'bite' else 'bobber'
    stroke_ = thin([tuple(place['rod_tip'][pose]), (place[float_][0] + 1, place[float_][1])])
    for at in stroke_:
        things.putpixel(at, rgb(look['line']) + (255,))
    things.alpha_composite(piece[float_], tuple(place[float_]))
    if name == 'home':
        things.alpha_composite(piece['heron_stand'], tuple(place['heron']))
    else:
        x, y, w, h = there['life']['frames'][1 if pose == 'bite' else 0]
        things.alpha_composite(fg.crop((x, y, x + w, y + h)), tuple(there['life']['look' if pose == 'bite' else 'at']))
    picture.alpha_composite(things)
    twin = things.crop((0, 2 * WL - H, W, WL)).transpose(Image.FLIP_TOP_BOTTOM)
    twin.putalpha(twin.getchannel('A').point(lambda a: round(a * look['reflect_alpha'])))
    picture.alpha_composite(twin, (0, WL))
    for key, colour in (('dashes', 'dash'), ('light_column', 'light'), ('lantern_column', 'lantern')):
        for x, y, length in there[key] if lit or key != 'lantern_column' else []:
            for i in range(length):
                if 0 <= x + i < W:
                    picture.putpixel((x + i, y), rgb(look[colour]) + (255,))
    picture.alpha_composite(fg.crop((0, 0, W, H)))
    return picture


SMALL = (84, 52)  # a place at half its size
sheet = Image.new('RGB', (SMALL[0], SMALL[1] * (len(PLACES) + 1)))
for i, name in enumerate(['home', *PLACES]):
    cx, cy = (30, 26) if name == 'home' else PLACES[name]['crop']
    sheet.paste(compose(name, 'day').convert('RGB').crop((cx, cy, cx + SMALL[0] * 2, cy + SMALL[1] * 2)).resize(SMALL, Image.BOX), (0, SMALL[1] * i))
sheet.quantize(128, dither=Image.Dither.NONE).save(OUT / 'places-thumbs.png', optimize=True)

lines = ',\n'.join(f'  {json.dumps(key)}: {json.dumps(value)}' for key, value in ({'thumbs': {'w': SMALL[0], 'h': SMALL[1], 'ids': ['home', *PLACES], 'badge': [[20, 8]] + [spec['badge'] for spec in PLACES.values()], 'side': 34}} | data).items())
(OUT / 'places-data.js').write_text(f'window.PLACES_DATA = {{\n{lines}\n}};\n')
print(f'places -> {OUT}')

if '--mock' in sys.argv:
    for name in PLACES:
        five = [dock.enlarge(compose(name, phase, 'idle', phase in ('dusk', 'night')).convert('RGB'), 3) for phase in PHASES]
        strip = Image.new('RGB', (five[0].width * 3 + 16, five[0].height * 2 + 8), '#55555f')
        for i, picture in enumerate(five):
            strip.paste(picture, (i % 3 * (picture.width + 8), i // 3 * (picture.height + 8)))
        strip.save(MOCKS / f'{name}.png')
    print(f'mocks -> {MOCKS}')
