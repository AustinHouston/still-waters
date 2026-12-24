"""Export the app_icon sprite as the home-screen icons: scripture/icons/icon-<size>.png.

Usage: python3 tools/app_icons.py
"""

import json
from pathlib import Path

from PIL import Image

GROUND = '#0a1028'  # the app's night ground, --ground in app.css
SCALES = {180: 4, 192: 4, 512: 11}  # screen pixels per sprite pixel: whole numbers, and small enough that a round mask leaves the picture's corners alone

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
