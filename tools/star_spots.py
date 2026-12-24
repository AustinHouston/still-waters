"""Where a star may stand in each painted sky: reads the pictures in scripture/scene/, writes scripture/scene/stars-data.js.

    python3 tools/star_spots.py [preview.png]

The app puts one star in the night sky for each verse kept for good (scene-view.js). The spots are open sky at night and at dusk alike, clear of
hills, trees, clouds, the moon, the painted stars, the man and his rod. They lie closer along one band, as in the real sky, so that a full one is not a pattern. Run it again
after dock_scene.py or place_scenes.py has changed a picture.
"""
import json
import random
import re
import sys
from collections import Counter, deque
from pathlib import Path

from PIL import Image

SCENE = Path(__file__).resolve().parent.parent / 'scripture' / 'scene'
STEP = 5        # the most one band of the night sky differs from the next, in any channel
BAND = 0.015    # a colour of the dusk sky that covers less of it than this is a cloud, not a band
GAP = (3, 8)     # art pixels between two stars: in the middle of the band that crosses the sky, and far from it
BAND_WIDE = 30  # how far from its middle the band thins out. A sky with few stars shows nothing of it; as he keeps more, it fills in
CLOSE = {'place_falls': 0.6, 'place_ice': 0.7}  # a small sky has them closer
TOP = {'place_bayou': 37}                 # a phone shows the picture from about row 6 down, so row 8 elsewhere; the swamp has leaves above this
LOWEST = {'': 60, 'place_bayou': 78}      # below this the haze has the sky's own colour
MOST = 220
EDGE = 14       # the narrowest phone he uses shows the picture from about this column to the same on the right
SEEDS = {'': [(100, 2)], 'place_falls': [(90, 2), (60, 3), (150, 5)], 'place_ice': [(100, 0), (110, 55), (75, 6), (160, 40), (30, 45), (30, 52), (200, 42), (205, 30), (60, 40), (190, 55), (120, 38), (130, 38), (80, 34), (180, 24)],
         'place_bayou': [(107, 50), (146, 40), (124, 50), (134, 48), (112, 36), (156, 40), (168, 60), (90, 40), (80, 50), (66, 50)], 'place_pier': [(100, 2)], 'place_peaks': [(100, 2)], 'place_galilee': [(80, 2)]}


def picture(where, phase):
    """One hour of a place as the app shows it without the moving pieces."""
    folder = SCENE / where if where else SCENE
    image = Image.open(folder / f'bg-{phase}.png').convert('RGBA')
    image.alpha_composite(Image.open(folder / f'fg-{phase}.png').convert('RGBA').crop((0, 0, *image.size)))
    return image.convert('RGB')


def open_sky(image, seeds, waterline):
    """Every pixel reached from the seeds without a step in colour larger than one band to the next."""
    px = image.load()
    seen = set()
    queue = deque(seeds)
    while queue:
        x, y = queue.popleft()
        if (x, y) in seen:
            continue
        seen.add((x, y))
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < image.width and 0 <= ny < waterline and max(abs(a - b) for a, b in zip(px[x, y], px[nx, ny])) <= STEP:
                queue.append((nx, ny))
    return seen


def main():
    data = json.loads(re.sub(r'^window\.\w+ = |;\s*$', '', (SCENE / 'scene-data.js').read_text()))
    places = json.loads(re.sub(r'^window\.\w+ = |;\s*$', '', (SCENE / 'places-data.js').read_text()))
    out = {}
    sheet = Image.new('RGB', (4 * 446, 2 * 318))
    for n, (where, seeds) in enumerate(SEEDS.items()):
        night = picture(where, 'night')
        sky = open_sky(night, seeds, data['waterline'])
        dusk = picture(where, 'dusk')
        colours = Counter(dusk.getpixel(p) for p in sky)
        sky = {p for p in sky if colours[dusk.getpixel(p)] >= BAND * len(sky)}
        at = (places[where] if where else data)['place']['angler']
        him = [Image.open(SCENE / 'pieces-night.png').convert('RGBA').crop((p['x'], p['y'], p['x'] + p['w'], p['y'] + p['h'])) for p in (data['pieces']['angler_' + pose] for pose in ('idle', 'bite', 'catch'))]
        busy = {(at[0] + x, at[1] + y) for image in him for x in range(image.width) for y in range(image.height) if image.getpixel((x, y))[3]}
        clear = [(x, y) for x in range(EDGE, data['w'] - EDGE) for y in range(TOP.get(where, 8), LOWEST.get(where, data['waterline'] - 6))
                 if all((x + i, y + j) in sky and (x + i, y + j) not in busy for i in range(-2, 3) for j in range(-2, 3))]
        random.Random(7).shuffle(clear)
        mid = sum(y for _, y in clear) / len(clear)
        spots = []
        for x, y in clear:
            off = min(1, abs(y - mid + (x - data['w'] / 2) * 0.32) / BAND_WIDE)
            gap = (GAP[0] + (GAP[1] - GAP[0]) * off) * CLOSE.get(where, 1)
            if len(spots) < MOST and all((x - a) ** 2 + (y - b) ** 2 >= gap ** 2 for a, b in spots):
                spots.append((x, y))
        out[where or 'home'] = [list(s) for s in spots]
        print(where or 'home', len(sky), 'sky', len(clear), 'clear', len(spots), 'spots', sum(y >= 52 for _, y in spots), 'low')
        for x, y in clear:
            night.putpixel((x, y), tuple((c + d) // 2 for c, d in zip(night.getpixel((x, y)), (30, 120, 60))))
        for x, y in spots:
            night.putpixel((x, y), (255, 230, 120))
        sheet.paste(night.resize((440, 312), 0), (n % 4 * 446, n // 4 * 318))
    lines = ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v, separators=(",", ":"))}' for k, v in out.items())
    (SCENE / 'stars-data.js').write_text('window.STARS_DATA = {\n' + lines + '\n};\n')
    if len(sys.argv) > 1:
        sheet.save(sys.argv[1])


if __name__ == '__main__':
    main()
