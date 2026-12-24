"""Render a sprites.js file to a labelled PNG contact sheet, and check it against the contract.

Usage: python3 tools/sheet.py scripture/sprites.js [out.png]

A sprites.js file is `window.SPRITES = {...};` where the braces hold strict JSON.
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

SCALE = 8  # screen pixels per sprite pixel
PAD = 16  # gap around each sprite cell
LABEL_HEIGHT = 14
SHEET_WIDTH = 1400
BACKGROUNDS = ('#2b2b33', '#e9e4d4')  # each sprite is shown on dark and on light

source = Path(sys.argv[1])
app = source.parent.name
out = Path(sys.argv[2]) if len(sys.argv) > 2 else source.parent / 'sheet.png'

text = source.read_text()
data = json.loads(text[text.index('{') : text.rindex('}') + 1])
palette = data['palette']
sprites = data['sprites']

# Check names and sizes against the contract, and every pixel against the palette.
contract = json.loads((Path(__file__).parent / 'contract.json').read_text())[app]
problems = []
for name, (width, height) in contract.items():
    if name not in sprites:
        problems.append(f'missing sprite: {name}')
        continue
    rows = sprites[name]
    if len(rows) != height or any(len(row) != width for row in rows):
        problems.append(f'{name}: expected {width}x{height}, got rows of {sorted({len(row) for row in rows})} x {len(rows)}')
    unknown = {ch for row in rows for ch in row if ch != '.' and ch not in palette}
    if unknown:
        problems.append(f'{name}: characters not in palette: {sorted(unknown)}')
for name in sprites:
    if name not in contract:
        problems.append(f'extra sprite not in contract: {name}')

# Lay the sprites out left to right, wrapping at SHEET_WIDTH. Each cell holds the sprite twice (dark and light background).
cells = []
x, y, row_height = PAD, PAD, 0
for name, rows in sprites.items():
    width, height = max(len(row) for row in rows) * SCALE, len(rows) * SCALE
    cell_width = max(width * 2 + PAD // 2, len(name) * 7)
    if x + cell_width + PAD > SHEET_WIDTH:
        x, y, row_height = PAD, y + row_height + LABEL_HEIGHT + PAD, 0
    cells.append((name, rows, x, y, width, height))
    x += cell_width + PAD
    row_height = max(row_height, height)

sheet = Image.new('RGB', (SHEET_WIDTH, y + row_height + LABEL_HEIGHT + PAD), '#55555f')
pen = ImageDraw.Draw(sheet)
for name, rows, x, y, width, height in cells:
    for i, background in enumerate(BACKGROUNDS):
        left = x + i * (width + PAD // 2)
        pen.rectangle([left, y, left + width - 1, y + height - 1], fill=background)
        for py, row in enumerate(rows):
            for px, ch in enumerate(row):
                if ch != '.':
                    pen.rectangle([left + px * SCALE, y + py * SCALE, left + (px + 1) * SCALE - 1, y + (py + 1) * SCALE - 1], fill=palette.get(ch, '#ff00ff'))
    pen.text((x, y + height + 2), name, fill='#ffffff')

sheet.save(out)
print(f'{len(sprites)} sprites -> {out}')
for problem in problems:
    print('PROBLEM:', problem)
sys.exit(1 if problems else 0)
