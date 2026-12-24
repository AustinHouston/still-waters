"""Export the app_icon sprite as the home-screen icons, scripture/icons/icon-<size>.png, and as the picture an iPhone shows while
the app starts, scripture/icons/start-<width>x<height>.png, one for each size of screen (index.html names them all).

Usage: python3 tools/app_icons.py
"""

import json
from pathlib import Path

from PIL import Image

GROUND = '#0a1028'  # the app's night ground, --ground in app.css
SCALES = {180: 6, 192: 6, 512: 16}  # screen pixels per sprite pixel: whole numbers, and large enough to fill the icon to its edges, as its neighbours do; only sky and water are cut off
SCREENS = [(1320, 2868), (1290, 2796), (1260, 2736), (1206, 2622), (1179, 2556), (1284, 2778), (1170, 2532), (1125, 2436), (1242, 2688), (828, 1792), (750, 1334)]
START = '#0b0e24'  # the page's first colour, in index.html

folder = Path(__file__).resolve().parent.parent / 'scripture'
text = (folder / 'sprites.js').read_text()
data = json.loads(text[text.index('{') : text.rindex('}') + 1])
rows = data['sprites']['app_icon']
sprite = Image.new('RGB', (len(rows[0]), len(rows)), GROUND)
for y, row in enumerate(rows):
    for x, ch in enumerate(row):
        if ch != '.':
            sprite.paste(data['palette'][ch], (x, y, x + 1, y + 1))

(folder / 'icons').mkdir(exist_ok=True)
for size, scale in SCALES.items():
    picture = sprite.resize((sprite.width * scale, sprite.height * scale), Image.NEAREST)
    icon = Image.new('RGB', (size, size), GROUND)
    icon.paste(picture, ((size - picture.width) // 2, (size - picture.height) // 2))
    icon.save(folder / 'icons' / f'icon-{size}.png', optimize=True)
    print(f'icon-{size}.png')
for width, height in SCREENS:
    scale = width // 120
    picture = sprite.resize((sprite.width * scale, sprite.height * scale), Image.NEAREST)
    screen = Image.new('RGB', (width, height), START)
    screen.paste(picture, ((width - picture.width) // 2, (height - picture.height) * 2 // 5))
    screen.quantize(32).save(folder / 'icons' / f'start-{width}x{height}.png', optimize=True)
