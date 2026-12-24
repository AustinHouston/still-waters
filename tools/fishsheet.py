"""Render a fish batch file to a labelled PNG contact sheet, and check it against the roster.

Usage: python3 tools/fishsheet.py scripture/fish-1.js [out.png]

A fish file is `window.FISH = (window.FISH || []).concat([...]);` where the brackets hold a strict JSON array of
{"id": ..., "name": ..., "rows": [16 strings of 32 characters]}. Colours come from scripture/fish-palette.js.
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

WIDTH, HEIGHT = 32, 16  # sprite pixels
SCALE = 6  # screen pixels per sprite pixel
PAD = 14
LABEL_HEIGHT = 14
COLUMNS = 3
BACKGROUNDS = ('#1f4f6b', '#e9e4d4')  # each fish is shown on lake water and on paper

source = Path(sys.argv[1])
out = Path(sys.argv[2]) if len(sys.argv) > 2 else source.with_suffix('.png')

text = source.read_text()
fish = json.loads(text[text.index('concat(') + len('concat(') : text.rindex(']') + 1])
palette_text = (source.parent / 'fish-palette.js').read_text()
palette = json.loads(palette_text[palette_text.index('{') : palette_text.rindex('}') + 1])
roster = json.loads((Path(__file__).parent / 'fish-roster.json').read_text())[source.name]

# Check ids, names and order against the roster, sizes, and every pixel against the palette.
problems = []
if [f['id'] for f in fish] != [r['id'] for r in roster]:
    problems.append(f'ids differ from the roster: expected {[r["id"] for r in roster]}')
for f, r in zip(fish, roster):
    if f['name'] != r['name']:
        problems.append(f'{f["id"]}: name should be {r["name"]!r}')
    if len(f['rows']) != HEIGHT or any(len(row) != WIDTH for row in f['rows']):
        problems.append(f'{f["id"]}: expected {WIDTH}x{HEIGHT}, got rows of {sorted({len(row) for row in f["rows"]})} x {len(f["rows"])}')
    unknown = {ch for row in f['rows'] for ch in row if ch != '.' and ch not in palette}
    if unknown:
        problems.append(f'{f["id"]}: characters not in fish palette: {sorted(unknown)}')
    if all(ch == '.' for row in f['rows'] for ch in row):
        problems.append(f'{f["id"]}: empty sprite')

# Each cell holds the fish twice (water and paper) with its name underneath.
cell_width = WIDTH * SCALE * 2 + PAD // 2
cell_height = HEIGHT * SCALE + LABEL_HEIGHT
rows_needed = (len(fish) + COLUMNS - 1) // COLUMNS
sheet = Image.new('RGB', (PAD + COLUMNS * (cell_width + PAD), PAD + rows_needed * (cell_height + PAD)), '#55555f')
pen = ImageDraw.Draw(sheet)
for i, f in enumerate(fish):
    x = PAD + (i % COLUMNS) * (cell_width + PAD)
    y = PAD + (i // COLUMNS) * (cell_height + PAD)
    for j, background in enumerate(BACKGROUNDS):
        left = x + j * (WIDTH * SCALE + PAD // 2)
        pen.rectangle([left, y, left + WIDTH * SCALE - 1, y + HEIGHT * SCALE - 1], fill=background)
        for py, row in enumerate(f['rows']):
            for px, ch in enumerate(row):
                if ch != '.':
                    pen.rectangle([left + px * SCALE, y + py * SCALE, left + (px + 1) * SCALE - 1, y + (py + 1) * SCALE - 1], fill=palette.get(ch, '#ff00ff'))
    pen.text((x, y + HEIGHT * SCALE + 2), f['name'], fill='#ffffff')

sheet.save(out)
print(f'{len(fish)} fish -> {out}')
for problem in problems:
    print('PROBLEM:', problem)
sys.exit(1 if problems else 0)
