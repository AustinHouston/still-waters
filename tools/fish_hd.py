"""Redraw the 153 fish on a 64x32 grid (scripture/fish-hd-1.js to -6.js and fish-hd-palette.js).

Usage: python3 tools/fish_hd.py (reads scripture/fish-1.js to -6.js, which it never changes)

Each fish has its own entry in SPECIES. The outline is laid out over the old 32x16 drawing (positions in an entry are in old pixels, so they can
be read off the old rows), and everything on it is placed by hand: which fins stand where and of what kind, tail, colours from back to belly,
bars, spots, gill, mouth, eye, barbels. Sizes marked "fine" below are in new pixels.

Entry keys
  ped    column where the tail fin joins the body; snout  last column of the head, when barbels reach past it; free  first column where the old edge is ignored (barbels hide it)
  top, bot   extra points of the back and belly line, needed under fins, where the old drawing hides them
  fins   list of S(...) spiny, L(...) long and soft, R(...) short and soft, A(...) adipose; a = back end, b = front end, belly=1 for the under side
  tail   overrides for the tail: kind, tips, notch, colours
  ramp   colours from back to belly as (depth 0..1, letter); each colour runs down to its depth
  line   (lit outline on the back, outline elsewhere, outline of the fins)
  marks  list of (name, ...) painted on the body, see paint()
  short  how much shorter the lower fins are than the old ones, in old pixels, for small fish whose old fins were mostly outline
  gill   column of the rear edge of the gill cover; eye (size, iris letter, x, y of its middle in fine pixels); mouth (rear column, drop, letter); pec pectoral fin
  px     last hand corrections: {letter: [(x, y), ...]} on the new grid, '.' clears
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter1d, label

ROOT = Path(__file__).resolve().parent.parent
FINE = 8  # polygons are drawn this many times finer than the new grid, then thresholded
WIDTH, HEIGHT = 64, 32

NEW_COLOURS = {
    '0': '#5f6e3b', '1': '#3d2517', '2': '#26301f', '3': '#232a45', '4': '#6e2436', '5': '#bcc588', '6': '#c98f55', '7': '#cdd8df', '8': '#738a9e',
    '9': '#f5a35f', 'f': '#1c4650', 'h': '#8b6a3c', 'i': '#d7a53c', 'j': '#c4543c', 'q': '#d9748f',
}  # fmt: skip

# One step darker and one step lighter for every letter (letter, then its neighbour), used for fin rays, scale marks, shading and seams.
DARKER = dict('kk Kk wW W7 7s sS S8 8e eE E3 3k cd 5g gG G0 0o oO O2 2k lv vV tV Vf fk Tt bB Bn n3 yY Yi iA aA Am mM M1 1k dD Dh hM 6m pq qR PR 9r rj jR R4 4k uU U3'.split())
LIGHTER = dict('kK K3 3E Ee e8 8S Ss s7 7W Ww ww 2O Oo o0 0G Gg g5 5c vl ll Vt tT TT fV Bb bT nB 1M Mm mA A6 6d ay iY Yy yc cw hD Dd dc qp pw Pq Rj jr r9 9y 4R uq Uu'.split())


def S(a, b, n, **o):
    return dict(kind='spiny', a=a, b=b, n=n, **o)


def L(a, b, **o):
    return dict(kind='long', a=a, b=b, **o)


def R(a, b, **o):
    return dict(kind='soft', a=a, b=b, **o)


def A(a, b, **o):
    return dict(kind='adipose', a=a, b=b, **o)


def grid_of(polygon):
    """Polygon in old-pixel coordinates to a mask on the new grid (a pixel is on when a good part of it is covered)."""
    image = Image.new('L', (WIDTH * FINE, HEIGHT * FINE))
    ImageDraw.Draw(image).polygon([(x * 2 * FINE, y * 2 * FINE) for x, y in polygon], fill=1)
    return np.asarray(image).reshape(HEIGHT, FINE, WIDTH, FINE).mean((1, 3)) > 0.36


def curve(points, tension=0.5, steps=8):
    """Smooth line through the points (Catmull-Rom)."""
    p = np.array([points[0], *points, points[-1]], float)
    t = np.linspace(0, 1, steps, endpoint=False)[:, None]
    parts = []
    for p0, p1, p2, p3 in zip(p, p[1:], p[2:], p[3:]):
        m1, m2 = tension * (p2 - p0), tension * (p3 - p1)
        parts.append((2 * t**3 - 3 * t**2 + 1) * p1 + (t**3 - 2 * t**2 + t) * m1 + (-2 * t**3 + 3 * t**2) * p2 + (t**3 - t**2) * m2)
    return [tuple(q) for q in np.concatenate([*parts, p[-1:]])]


def walk(x0, y0, x1, y1):
    """Pixels of a one-pixel line, without doubled corners."""
    n = max(abs(round(x1) - round(x0)), abs(round(y1) - round(y0)), 1)
    return [(int(round(x0 + (x1 - x0) * i / n)), int(round(y0 + (y1 - y0) * i / n))) for i in range(n + 1)]


def scatter(allowed, gap, seed):
    """Evenly loose points inside a mask: no two nearer than gap (rows count a little more, so spots do not stack)."""
    rng, chosen = np.random.default_rng(seed), []
    for y, x in rng.permutation(np.argwhere(allowed)):
        if all((x - cx) ** 2 + (1.15 * (y - cy)) ** 2 >= gap * gap for cx, cy in chosen):
            chosen.append((int(x), int(y)))
    return chosen


def draw(old, spec):
    old_mask = np.array([[ch != '.' for ch in row] for row in old])
    art = np.full((HEIGHT, WIDTH), '.')
    ped = spec['ped']
    fins = [dict(f, a=f['a'] - 0.2, b=f['b'] + 0.45) if f['kind'] == 'soft' else dict(f) for f in spec['fins']]
    line_top, line_low, line_fin = spec['line']
    if len(spec.get('eye', (0, 0, 0, 0))) == 2:  # the eye goes where the old one was, a white and a dark pixel side by side
        near = [('wr'.find(row[x]) % 3, y, -x) for y, row in enumerate(old) for x in range(int(spec['gill']) - 2, 31) if row[x] in 'wrayYc' and row[x + 1] == 'k']
        ey, ex = min(near)[1:]
        spec = {**spec, 'eye': (*spec['eye'], 2 - ex * 2, ey * 2 + 1)}

    # Back and belly line: the old edge wherever no fin stands on it, extra points under the fins, then smoothed.
    last = spec.get('snout', max(np.argwhere(old_mask.any(0)))[0])
    columns, tops, bottoms = np.arange(ped, last + 1), [], []
    for c in columns:
        filled = np.flatnonzero(old_mask[:, c])
        run = max(np.split(filled, np.flatnonzero(np.diff(filled) > 1) + 1), key=len)
        tops.append(run[0])
        bottoms.append(run[-1] + 1)
    sides = []
    for values, extra, belly in ((tops, spec.get('top', []), 0), (bottoms, spec.get('bot', []), 1)):
        free = [(c + 0.5, v) for c, v in zip(columns, values) if c < spec.get('free', 99) and not any(f['a'] - 0.01 <= c < f['b'] and bool(f.get('belly')) == belly for f in fins)]
        points = sorted([p for p in free if all(abs(p[0] - e[0]) > 0.6 for e in extra)] + [(float(x), float(y)) for x, y in extra])
        x = np.linspace(ped, last + 1, (last + 1 - ped) * 8 + 1)
        sides.append(gaussian_filter1d(np.interp(x, *zip(*points)), spec.get('smooth', 7), mode='nearest'))
    back, belly_line = sides
    nose = spec.get('nose', (back[-1] + belly_line[-1]) / 2)
    blunt = spec.get('blunt', 0.6)  # how far back the nose starts to round off
    keep = x <= last + 1 - blunt
    head = curve([(x[keep][-1], back[keep][-1]), (last + 1 - 0.12, nose - (nose - back[keep][-1]) * 0.45), (last + 1, nose), (last + 1 - 0.12, nose + (belly_line[keep][-1] - nose) * 0.45), (x[keep][-1], belly_line[keep][-1])])
    body = grid_of([*zip(x[keep], back[keep]), *head, *zip(x[keep][::-1], belly_line[keep][::-1])])
    top_at = np.interp((np.arange(WIDTH) + 0.5) / 2, x, back) * 2
    low_at = np.interp((np.arange(WIDTH) + 0.5) / 2, x, belly_line) * 2
    yy, xx = np.mgrid[0:HEIGHT, 0:WIDTH]
    depth = (yy + 0.5 - top_at) / np.maximum(low_at - top_at, 1)

    # Fins. Each becomes a mask with its own colours and rays; body is laid over their feet.
    layers = []
    silhouette_top = np.array([np.flatnonzero(col)[0] if col.any() else 99 for col in old_mask.T], float)
    silhouette_low = np.array([np.flatnonzero(col)[-1] + 1 if col.any() else -1 for col in old_mask.T], float)
    for f in fins:
        a, b, belly = f['a'], f['b'], f.get('belly', 0)
        sign = 1 if belly else -1
        edge = silhouette_low if belly else silhouette_top
        base = (lambda q, side=belly_line if belly else back: np.interp(q, x, side))  # noqa: E731 - closes over this fin's side
        span = edge[int(a) : int(np.ceil(b))]
        far = f.get('y', span.max() - spec.get('short', 0) if belly else span.min())
        rays = []
        if f['kind'] in ('spiny', 'long'):
            outer = f.get('edge') or [(c + 0.5, edge[c]) for c in range(int(a), int(np.ceil(b)))]
            ox, oy = np.array(outer, float).T
            qx = np.linspace(a, b, 60)
            qy = gaussian_filter1d(np.interp(qx, ox, oy), f.get('round', 3 if f['kind'] == 'spiny' else 7), mode='nearest')
            lean = f.get('lean', 0.5)
            count = f.get('n') or max(2, round((b - a) * 2 / f.get('every', 2.6)))
            feet = np.linspace(b - 0.35, a + 0.5, count)
            tips = [(fx - lean, float(np.interp(fx - lean, qx, qy))) for fx in feet]
            if f['kind'] == 'spiny':
                dip = f.get('dip', 0.55)
                path = [(b, base(b) - sign * 0.6), tips[0]]
                for (tx, ty), (ux, uy) in zip(tips, tips[1:]):
                    path += [((tx * 0.35 + ux * 0.65), (ty * 0.35 + uy * 0.65) - sign * dip), (ux, uy)]
                path += [(a, base(a) - sign * 0.6)]
            else:
                path = [(b, base(b) - sign * 0.6), *[(px, py) for px, py in zip(qx[::-1], qy[::-1])], (a, base(a) - sign * 0.6)]
            rays = [(fx, float(base(fx)), tx, ty) for fx, (tx, ty) in zip(feet, tips)]
        else:
            apex = f.get('x', a + (b - a) * (0.4 if belly and 'short' in spec else 0.48 if f['kind'] == 'soft' else 0.25))
            bx, by = f.get('tip', (a - 0.35, base(a) + sign * abs(far - base(a)) * 0.3))
            front, rear = (b, float(base(b))), (a + 0.2, float(base(a)))
            hollow, bulge = f.get('hollow', 0.07), f.get('bulge', 0.22)
            mid_front = ((front[0] + apex) / 2 + bulge * 1.5, (front[1] + far) / 2 + sign * bulge * 2)
            mid_rear = ((apex + bx) / 2 + hollow * 1.2, (far + by) / 2 - sign * hollow * 2.5)
            cap = f.get('cap', min(0.35 + (b - a) * 0.07, 0.8) if f['kind'] == 'soft' else 0.3)  # width of the rounded tip
            path = [(front[0], front[1] - sign * 0.6), *curve([front, mid_front, (apex + cap, far - sign * 0.05)]), *curve([(apex - cap, far), mid_rear, (bx, by)]), rear, (rear[0], rear[1] - sign * 0.6)]
            if f['kind'] == 'soft':
                count = f.get('n') or max(2, round((b - a) * 2 / max(f.get('every', 3.2), 3.2)))
                outer = [(apex + cap, far), (apex - cap, far), mid_rear, (bx, by)]
                along = np.linspace(0.05, 0.95, count)
                ox, oy = np.array(outer).T
                rays = [(b + (a - b) * t, float(base(b + (a - b) * t)), *(np.interp(t, [0, 0.15, 0.6, 1], ox), np.interp(t, [0, 0.15, 0.6, 1], oy))) for t in along]
        colour = f.get('c', spec.get('finc', 'G'))
        layers.append(dict(mask=grid_of(path), rays=rays, c=colour, ray=f.get('ray', DARKER[colour]), out=f.get('out', line_fin), rim=f.get('rim'), lead=f.get('lead'), marks=f.get('marks', []), belly=belly, name=f.get('name')))

    # Tail, from the extremes of the old one: two lobes and a notch, or a rounded paddle.
    t = dict(spec.get('tail', {}))
    if t.get('kind') != 'none':
        region = old_mask[:, :ped].copy()
        rows = np.flatnonzero(region.any(1))
        left = region.argmax(1)
        root_top, root_low = float(back[2]), float(belly_line[2])
        middle = t.get('middle', (root_top + root_low) / 2)
        ytop, ylow = t.get('top', float(rows[0])), t.get('low', float(rows[-1] + 1))
        reach = float(left[rows].min())
        xtop, xlow = t.get('xtop', max(reach, left[rows[0]] - 0.8)), t.get('xlow', max(reach, left[rows[-1]] - 0.8))
        kind = t.get('kind', 'fork')
        notch = t.get('notch', max(float(left[int(middle)]), reach + 1.1) + 0.3)
        if kind == 'round':
            tip = reach + 0.1
            xtop, xlow = max(xtop, reach + 0.6), max(xlow, reach + 0.6)
            path = curve([(ped + 0.5, root_top), ((ped + xtop) / 2 + 0.7, (root_top + ytop) / 2 - 0.2), (xtop + 1.1, ytop + 0.1), (tip + 0.35, (ytop * 2 + middle) / 3), (tip, middle), (tip + 0.35, (ylow * 2 + middle) / 3), (xlow + 1.1, ylow - 0.1), ((ped + xlow) / 2 + 0.7, (root_low + ylow) / 2 + 0.2), (ped + 0.5, root_low)])
            notch = tip
        else:
            # Outer edges keep to the old drawing; tips and notch are cut clean.
            flare, wide = t.get('flare', 0.0), t.get('wide', 1.0) + 0.3
            path = [*curve([(ped + 0.5, root_top), ((ped + xtop + wide) / 2 + 0.2, (root_top * 0.45 + ytop * 0.55) - flare), (xtop + wide, ytop), (xtop, ytop + 0.3)]), *curve([(xtop, ytop + 0.8), (xtop * 0.6 + notch * 0.4 - 0.1, ytop * 0.5 + middle * 0.5), (notch, middle), (xlow * 0.6 + notch * 0.4 - 0.1, ylow * 0.5 + middle * 0.5), (xlow, ylow - 0.8)]), *curve([(xlow, ylow - 0.3), (xlow + wide, ylow), ((ped + xlow + wide) / 2 + 0.2, (root_low * 0.45 + ylow * 0.55) + flare), (ped + 0.5, root_low)])]
        count = t.get('n', 3 if ped - reach < 5.2 and kind != 'round' else 5)
        ends = np.linspace(ytop + 0.9, ylow - 0.9, count)
        rim_x = np.interp(ends, [ytop, middle, ylow], [xtop, notch, xlow])
        rays = [(ped - 0.6, middle + (e - middle) * 0.35, rx + 0.2, e) for e, rx in zip(ends, rim_x)]
        colour = t.get('c', spec.get('finc', 'G'))
        layers.append(dict(mask=grid_of(path) & ~(body & (xx > ped * 2 + 1)), rays=rays, c=colour, ray=t.get('ray', DARKER[colour]), out=t.get('out', line_fin), rim=t.get('rim'), lead=None, marks=t.get('marks', []), belly=0, name='tail', tail=1))
        body &= xx >= ped * 2

    # Colour the fins: membrane, rays, coloured rim, spots; the rest of each pattern sits in marks.
    everything = body.copy()
    for l in layers:
        everything |= l['mask']
    for l in layers:
        mask = l['mask'] & (~body | (xx < ped * 2 + 1 if l.get('tail') else False))
        art[mask] = l['c']
        for x0, y0, x1, y1 in l['rays']:
            for px, py in walk(x0 * 2 - 0.5, y0 * 2 - 0.5, x1 * 2 - 0.5, y1 * 2 - 0.5):
                if 0 <= py < HEIGHT and 0 <= px < WIDTH and mask[py, px]:
                    art[py, px] = l['ray']
        for mark in l['marks']:
            if mark[0] == 'spots':
                _, letter, gap, seed = mark
                inner = mask & np.roll(everything, 1, 0) & np.roll(everything, -1, 0) & np.roll(everything, 1, 1) & np.roll(everything, -1, 1)
                for px, py in scatter(inner, gap, seed):
                    art[py, px] = letter
            elif mark[0] == 'band':  # stripe at a share of the way from base to tip (across the tail for the tail fin)
                _, letter, lo, hi = mark
                if l.get('tail'):
                    share = (ped + 0.5 - (xx + 0.5) / 2) / (ped + 0.5 - min(xtop, xlow))
                else:
                    edge_y = np.array([np.flatnonzero(col)[-1 if l['belly'] else 0] if col.any() else 0 for col in mask.T])
                    foot_y = low_at if l['belly'] else top_at
                    share = (yy + 0.5 - foot_y) / np.where(edge_y == foot_y, 1, edge_y - foot_y)
                art[mask & (share >= lo) & (share < hi)] = letter
        l['shown'] = mask

    # Body colours by depth. Where two colours meet the edge is scalloped on scaly fish, straight on smooth-skinned ones.
    scallop = spec.get('scallop', 1)
    wave = np.where((xx + 2 * (yy // 2 % 2)) % 4 < 2, 0.5, -0.5) * scallop if scallop else 0
    wave = wave * (depth < spec.get('scallop_to', 0.6))
    level = (yy + 0.5 + wave - top_at) / np.maximum(low_at - top_at, 1)
    remaining = body.copy()
    for limit, letter in spec['ramp']:
        cut = limit if np.isscalar(limit) else np.interp((xx + 0.5) / 2, [ped, last + 1], limit)
        art[remaining & (level <= cut)] = letter
        remaining &= level > cut
    art[remaining] = spec['ramp'][-1][1]

    paint(art, body, spec, dict(xx=xx, yy=yy, depth=depth, top_at=top_at, low_at=low_at, ped=ped, last=last))

    # Belly shade: the lowest row inside the outline is one step darker, from the throat to the vent.
    under = body & ~np.roll(body, -2, 0) & (xx > ped * 2 + 3) & (xx < last * 2 - 3)
    for y, x_ in np.argwhere(under):
        art[y, x_] = spec.get('shade', {}).get(art[y, x_], DARKER[art[y, x_]])

    # Small clear pockets left in the corner between body and tail or fin are closed.
    pockets, count = label(np.pad(~everything, 1, constant_values=True))
    pockets = pockets[1:-1, 1:-1]
    gaps = np.pad(everything, 1)
    closed = ~everything & (gaps[:-2, 1:-1].astype(int) + gaps[2:, 1:-1] + gaps[1:-1, :-2] + gaps[1:-1, 2:] >= 3) & (np.abs(xx - ped * 2) <= 4)
    for i in range(1, count + 1):
        if (pockets == i).sum() <= 6:
            closed |= pockets == i
    body |= closed
    everything |= closed
    art[closed] = line_low

    # Seams where a fin leaves the body, then the outline: lit along the back, dark below, fin colour round the fins.
    solid = np.pad(everything, 1)
    up, down, side_l, side_r = solid[:-2, 1:-1], solid[2:, 1:-1], solid[1:-1, :-2], solid[1:-1, 2:]
    edge = everything & ~(up & down & side_l & side_r)
    pad = np.pad(body, 1)
    seam = body & ~edge & ~closed & ~(pad[:-2, 1:-1] & pad[2:, 1:-1])
    for y, x_ in np.argwhere(seam & (xx > ped * 2 + 1)):
        art[y, x_] = spec.get('seam', DARKER[art[y, x_]])
    for y, x_ in np.argwhere(edge):
        if body[y, x_] and x_ >= ped * 2:
            art[y, x_] = line_top if not up[y, x_] and x_ < last * 2 - 1 else line_low
    for l in layers:
        for y, x_ in np.argwhere(edge & l['shown']):
            art[y, x_] = l['out'][0] if not up[y, x_] else l['out'][-1]
        if l['lead']:  # pale front edge with a dark line behind it, as on char fins
            front = l['shown'] & ~np.roll(l['shown'], -1, 1) & ~np.roll(body, -1, 1)
            art[np.roll(front, -1, 1) & l['shown'] & ~edge] = 'k'
            art[front] = l['lead']
        if l['rim']:
            inside = l['shown'] & ~edge
            near = np.pad(edge & l['shown'], 1)
            rim = inside & (near[2:, 1:-1] if l['belly'] else near[:-2, 1:-1]) if not l.get('tail') else inside & near[1:-1, :-2]
            art[rim] = l['rim']

    face(art, body, spec, dict(xx=xx, yy=yy, depth=depth, top_at=top_at, low_at=low_at, ped=ped, last=last, nose=nose))

    for points, letter in spec.get('barbels', []):
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            for px, py in walk(x0, y0, x1, y1):
                art[py, px] = letter
    for letter, places in spec.get('px', {}).items():
        for px, py in places:
            art[py, px] = letter
    return [''.join(row) for row in art]


def paint(art, body, spec, g):
    """The markings of one fish, in the order they are listed. Columns are old pixels, depth is 0 at the back and 1 at the belly."""
    xx, yy, depth, top_at, low_at, ped, last = (g[k] for k in ('xx', 'yy', 'depth', 'top_at', 'low_at', 'ped', 'last'))
    col = (xx + 0.5) / 2
    gill = spec['gill']
    for mark in spec.get('marks', []):
        name, *p = mark
        o = p.pop() if p and isinstance(p[-1], dict) else {}
        lo, hi = o.get('d', (0, 1))
        a, b = o.get('x', (ped, gill))
        zone = body & (depth >= lo) & (depth <= hi) & (col >= a) & (col <= b)
        if name == 'scales':  # one darker (or given) dot per scale, rows staggered
            step, drop = o.get('step', 4), o.get('drop', 2)
            row = (yy - np.round(top_at).astype(int)) // drop
            hit = zone & ((yy - np.round(top_at).astype(int)) % drop == 0) & ((xx + (row % 2) * (step // 2)) % step == 0)
            for y, x in np.argwhere(hit):
                art[y, x] = p[0] if p else DARKER[art[y, x]]
        elif name == 'mesh':  # large scales: an open net of darker edges, for carp, buffalo and redhorse
            step, drop = o.get('step', 4), o.get('drop', 3)
            rel = yy - np.round(top_at).astype(int)
            shift = (xx + (rel // drop % 2) * (step // 2)) % step
            hit = zone & (((rel % drop == 0) & (shift == 0)) | ((rel % drop == 1) & (shift == step - 1)) | ((drop > 2) & (rel % drop == 2) & (shift == 0)))
            for y, x in np.argwhere(hit):
                art[y, x] = p[0] if p else DARKER[art[y, x]]
        elif name == 'sheen':  # light from above: a broken bright line on the upper flank
            at = p[0]
            rel = np.abs((yy + 0.5) - (top_at + at * (low_at - top_at)))
            for y, x in np.argwhere(zone & (rel <= 0.5) & (xx % 7 < o.get('dash', 5))):
                art[y, x] = p[1] if len(p) > 1 else LIGHTER[art[y, x]]
        elif name == 'bars':  # upright bars: columns, width in fine pixels, letter
            for i, c in enumerate(p[0]):
                width, taper = p[1] if np.isscalar(p[1]) else p[1][i], o.get('taper', 0.4)
                middle = c * 2 + (o.get('bow', 0)) * np.sin(np.pi * np.clip(depth, 0, 1)) + o.get('slant', 0) * (depth - 0.5) * 2
                half = width / 2 * (1 - taper * np.clip((depth - lo) / max(hi - lo, 0.01), 0, 1))
                limit = hi - (0.08 if i % 2 and o.get('uneven', 1) else 0)
                art[body & (np.abs(xx + 0.5 - middle) <= half) & (depth >= lo) & (depth <= limit)] = p[2]
        elif name == 'blots':  # rounded blotches: list of (column, row, half width, half height) in fine sizes
            for cx, cy, rx, ry in p[0]:
                art[body & (((xx + 0.5 - cx * 2) / rx) ** 2 + ((yy + 0.5 - cy * 2) / ry) ** 2 <= 1.05)] = p[1]
        elif name == 'spots':  # loose spots: letter, gap, seed, size; ring puts a halo round each
            letter, gap, seed = p[:3]
            inner = zone & np.roll(body, 1, 0) & np.roll(body, -1, 0) & (yy + 0.5 < low_at - 2) & (yy > top_at)
            for px, py in scatter(inner, gap, seed):
                size = o.get('size', 1)
                if o.get('ring'):
                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        if inner[py + dy, px + dx]:
                            art[py + dy, px + dx] = o['ring']
                for dx, dy in {1: [(0, 0)], 2: [(0, 0), (1, 0)], 3: [(0, 0), (1, 0), (0, 1), (1, 1)], 4: [(0, 0), (0, 1)]}[size]:
                    if body[py + dy, px + dx]:
                        art[py + dy, px + dx] = letter
        elif name == 'stripe':  # lengthwise: letter, depth, thickness; gaps as (on, off)
            letter, at, thick = p[:3]
            at = np.interp(col, np.linspace(a, b, len(at)), at) if not np.isscalar(at) else at
            rel = np.abs(yy + 0.5 - (top_at + at * (low_at - top_at)))
            on, off = o.get('gaps', (1, 0))
            jag = o.get('jag', 0) * np.where(xx // 3 % 2, 1, 0)
            art[body & (col >= a) & (col <= b) & (rel <= thick / 2 + jag) & ((xx + o.get('phase', 0)) % (on + off) < on)] = letter
        elif name == 'lateral':  # the lateral line: arches over the gill, straight to the tail, one pixel, faint
            letter = p[0] if p else None
            arch = o.get('arch', 0.12)
            at = o.get('at', 0.42) - arch * np.clip((col - ped) / (gill - ped), 0, 1) ** 1.5
            rel = yy + 0.5 - (top_at + at * (low_at - top_at))
            for y, x in np.argwhere(body & (col >= a) & (col <= b - 0.3) & (rel > -0.5) & (rel <= 0.5) & (xx % 4 != 3)):
                art[y, x] = letter or DARKER[art[y, x]]
        elif name == 'fill':  # flat colour in a zone
            art[zone] = p[0]
        elif name == 'patch':  # rounded region of colour: letter, column, row, half width, half height (fine), only over the letters given
            letter, cx, cy, rx, ry = p[:5]
            where = body & (((xx + 0.5 - cx * 2) / rx) ** 2 + ((yy + 0.5 - cy * 2) / ry) ** 2 <= 1)
            if o.get('over'):
                where &= np.isin(art, list(o['over']))
            art[where] = letter
        elif name == 'scutes':  # bony plates of a sturgeon: a light tip with a dark foot, at a share of the depth; columns, light letter, dark letter
            for c in p[0]:
                x = int(round(c * 2))
                y = int(round(top_at[x] + o.get('at', 0.0) * (low_at[x] - top_at[x])))
                art[y, x], art[y, x + 1], art[y + 1, x], art[y + 1, x - 1], art[y + 1, x + 1] = p[1], p[1], p[2], p[2], p[1]
        elif name == 'wavy':  # fine wandering lines, for the cheeks of sunfish and the back of a brook trout: letter, rows between lines, phase
            letter, gap, phase = p[:3]
            rise = o.get('rise', 0.25)
            line = np.floor(yy + 0.5 + o.get('swing', 1.1) * np.sin((xx + phase) * o.get('beat', 1.1)) - rise * xx + phase).astype(int)
            art[zone & (line % gap == 0) & ((xx * 3 + line * 5) % 11 < o.get('fill', 9))] = letter
        elif name == 'rows':  # even rows of small marks along the scales: letter, depths, step; size is (wide, high)
            letter, depths, step = p[:3]
            wide, high = o.get('size', (1, 1))
            for i, at in enumerate(depths):
                for x in range(int(a * 2) + (i % 2) * (step // 2) * o.get('stagger', 1), int(b * 2) - wide + 1, step):
                    y = int(np.floor(top_at[x] + at * (low_at[x] - top_at[x])))
                    for dy in range(high):
                        for dx in range(wide):
                            if body[y + dy, x + dx]:
                                art[y + dy, x + dx] = letter
        elif name == 'chain':  # interlocking links, for pickerel: letter, depths of the links' middles, length of a link, height of the swing in fine pixels
            letter, middles, length, swing = p[:4]
            for i, at in enumerate(middles):
                line = top_at + at * (low_at - top_at) + swing * np.sin((xx + 0.5) * 2 * np.pi / length + np.pi * i)
                art[zone & (np.abs(yy + 0.5 - line) <= o.get('thick', 0.75))] = letter
        elif name == 'dots':  # exact pixels on the new grid
            for px, py in p[1]:
                art[py, px] = p[0]


def face(art, body, spec, g):
    """Gill cover, mouth, eye and pectoral fin, drawn over the finished body."""
    top_at, low_at, last, nose = (g[k] for k in ('top_at', 'low_at', 'last', 'nose'))
    gill = spec['gill']
    lo, hi = spec.get('gill_d', (0.24, 0.86))
    column = min(int(gill * 2), WIDTH - 1)
    y0, y1 = top_at[column] + lo * (low_at[column] - top_at[column]), top_at[column] + hi * (low_at[column] - top_at[column])
    bow = spec.get('gill_bow', 2.2)
    for y in range(int(round(y0)), int(round(y1)) + 1):
        s = (y - y0) / max(y1 - y0, 1)
        gx = int(round(gill * 2 - bow * (2 * s - 0.9) ** 2 + (0.9 - s) * 0 + (0 if s < 0.6 else (s - 0.6) * 3)))
        if body[y, gx] and body[y, gx + 1]:
            behind = art[y, gx]
            art[y, gx] = spec.get('gillc', DARKER[DARKER[behind]] if behind not in 'kK23' else 'k')
            if 0.15 < s < 0.6 and spec.get('gill_lit', 1):
                art[y, gx + 1] = LIGHTER[art[y, gx + 1]]
    if 'ear' in spec:  # the ear flap of a sunfish: front column, middle row, length and height in fine pixels, letter of the rim behind it (or None)
        ex, ey, length, high, rim = spec['ear'][:5]
        y0 = int(round(ey * 2 - high / 2))
        for dy in range(high):
            cut = 1 if high > 2 and dy in (0, high - 1) else 0
            for i in range(length):
                if i < length - cut:
                    art[y0 + dy, int(ex * 2) - i] = 'k'
            if rim:
                art[y0 + dy, int(ex * 2) - length + cut] = rim
    if 'pec' in spec:
        px, py, length, letter = spec['pec'][:4]
        tilt = spec['pec'][4] if len(spec['pec']) > 4 else 0.35
        broad = spec['pec'][5] if len(spec['pec']) > 5 else 0.5
        cx, cy = px * 2, py * 2
        for i in range(length):
            half = broad * min(i + 1.2, (length - i) * 1.6, 3.2)
            mid = cy + i * tilt
            for y in range(int(np.floor(mid - half + 0.5)), int(np.floor(mid + half + 0.5)) + 1):
                x = int(cx - i)
                low = y == int(np.floor(mid + half + 0.5))
                if body[y, x] or art[y, x] != '.':
                    art[y, x] = spec.get('pec_line', DARKER[letter]) if low or i == length - 1 else letter
                    if i % 3 == 2 and not low:
                        art[y, x] = spec.get('pec_ray', art[y, x])
    if 'mouth' in spec:
        mx, drop, letter = spec['mouth'][:3]
        start = spec['mouth'][3] if len(spec['mouth']) > 3 else nose
        end = int(np.flatnonzero(body[int(round(start * 2 - 0.5))]).max())
        path = walk(end, start * 2 - 0.5, mx * 2, start * 2 - 0.5 + drop)
        for x, y in path:
            if body[y, x]:
                art[y, x] = letter
        if spec.get('kype'):  # hooked jaws of a spawning salmon: the upper lip hangs over, the lower one rises to it
            row = int(round(start * 2 - 0.5))
            art[row + 1 : row + 3, end] = 'k'
            art[row + 1, end - 1], art[row + 2, end - 1], art[row + 2, end - 3] = 'k', 'w', 'w'
        if spec.get('lip'):
            for x, y in path[1:-1]:
                if body[y + 2, x]:
                    art[y + 1, x] = spec['lip']
    if 'lips' in spec:  # a mouth on the under side, for suckers and sturgeon: front column, length in fine pixels, letter
        front, length, letter = spec['lips']
        for i in range(length):
            x = int(front * 2) - i
            low = int(np.flatnonzero(body[:, x]).max())
            art[low, x] = DARKER[letter]
            art[low - 1, x] = letter
        art[low - 1, x] = 'k' if spec.get('lips_dark', 1) else letter
    if 'eye' in spec:
        size, iris, x, y = spec['eye']
        shapes = {
            2: ['wk', 'kk'],
            3: ['iiD', 'wki', 'ikD'],
            4: ['.ii.', 'iwkD', 'ikkD', '.DD.'],
            5: ['.iii.', 'iwkkD', 'ikkkD', 'ikkkD', '.DDD.'],
        }
        shape = spec.get('eye_shape') or shapes[size]
        x -= len(shape[0]) // 2
        y -= len(shape) // 2
        for dy, row in enumerate(shape):
            for dx, ch in enumerate(row):
                if ch != '.':
                    art[y + dy, x + dx] = {'i': iris, 'D': spec.get('eye_low', {'i': 'h', 'y': 'i'}.get(iris, DARKER[iris]))}.get(ch, ch)
SPECIES = {}
# Sunfish, crappies, black bass
SPECIES.update(
    bluegill=dict(ped=9, line=('O', 'k', 'O2'), finc='G',
        top=[(9.5, 5.9), (12, 4.8), (15, 4), (19, 3.6), (22, 3.9)], bot=[(9.5, 9.4), (12, 11.6), (15, 12.2), (20, 12.2)],
        fins=[S(14.5, 22, 7, dip=.6), L(10, 15.3, every=2.6, marks=[('band', 'o', .3, .7)]), R(12.8, 17.2, belly=1, ray='o'), R(19, 22, belly=1, c='g', ray='G')],
        tail=dict(flare=.4, wide=1.6, notch=6.6), ramp=[(.1, 'o'), (.42, 'G'), ((.62, .5), 'g'), ((.8, .72), 'a'), (1, 'Y')],
        marks=[('bars', [11.2, 13.6, 16, 18.3], 2.4, 'o', dict(d=(.05, .62), bow=1)), ('scales', dict(d=(.12, .6), x=(10, 18), step=4)), ('patch', 'a', 19, 10.6, 9, 3, dict(over='gY')), ('patch', 'A', 21, 11.4, 5, 1.6),
            ('fill', 'b', dict(x=(20.6, 27), d=(.5, .64))), ('fill', 'B', dict(x=(21, 24.6), d=(.64, .74)))],
        gill=20.2, eye=(4, 'r'), mouth=(24.4, 1, 'k', 7.9), pec=(19.3, 8.8, 7, 'y'), gill_lit=0, ear=(20.4, 6.6, 4, 3, 'B')),
    pumpkinseed=dict(ped=10, line=('O', 'k', 'MA'), finc='a',
        top=[(10.5, 6), (13, 5), (16, 4.4), (21, 4.6)], bot=[(10.5, 9.6), (13, 11.4), (17, 12.4), (21, 12.2)],
        fins=[S(15.4, 21, 6, c='G', out='Oo'), L(12, 16, marks=[('spots', 'A', 2.6, 2)]), R(13, 17, belly=1), R(19, 22, belly=1)],
        tail=dict(flare=.4, wide=1.4, marks=[('spots', 'o', 3, 1)]), ramp=[(.13, 'o'), (.4, 'G'), (.62, 'g'), (1, 'a')],
        marks=[('spots', 'a', 3, 4, dict(d=(.15, .62), x=(10, 18.4), size=2)), ('spots', 't', 4, 8, dict(d=(.2, .7), x=(10, 18.4))), ('fill', 'y', dict(x=(17.4, 26), d=(.48, .72))), ('wavy', 't', 3, 1, dict(x=(18.8, 26), d=(.44, .74)))],
        gill=19.4, eye=(4, 'r'), mouth=(24.2, 1, 'k', 8), pec=(18.4, 9.2, 6, 'y'), ear=(19.4, 7, 4, 3, 'r')),
    redear_sunfish=dict(ped=9, line=('O', 'k', 'O2'), finc='G',
        top=[(9.5, 6), (12, 4.9), (16, 4.2), (21, 4.2)], bot=[(9.5, 10), (12, 11.6), (16, 12.2), (20, 12.2)],
        fins=[S(14.6, 22, 7), L(11, 15.2), R(12, 16.6, belly=1), R(19, 22, belly=1, c='y', ray='i')],
        tail=dict(flare=.4, wide=1.6, marks=[('spots', 'o', 3.4, 5)]), ramp=[(.13, 'o'), (.4, 'G'), (.66, 'g'), (.76, 'c'), (1, 'y')],
        marks=[('bars', [12, 14.6, 17], 2.4, '0', dict(d=(.12, .5))), ('scales', dict(d=(.14, .64), x=(10, 18), step=4)), ('rows', 'G', [.52, .62], 5, dict(x=(20.4, 24)))],
        gill=19.4, eye=(4, 'm'), mouth=(25, 1, 'k'), pec=(18.4, 9, 9, 'c', .3), pec_line='d', ear=(19.4, 7, 3, 4, 'r')),
    green_sunfish=dict(ped=9, line=('O', 'k', 'Mm'), finc='Y',
        top=[(9.5, 6), (12, 4.8), (16, 4.2), (21, 4.4)], bot=[(9.5, 9.6), (12, 10.7), (16, 10.9), (19, 10.8)],
        fins=[S(14.6, 21, 6, c='G', out='Oo'), L(10, 15, c='G', rim='Y', out='Mm', marks=[]), R(11, 15.4, belly=1), R(17, 20, belly=1)],
        tail=dict(flare=.4, wide=1.6, c='G', rim='Y'), ramp=[(.15, 'o'), (.42, 'G'), (.66, 'g'), (1, 'y')],
        marks=[('rows', 't', [.2, .32, .44, .56, .67], 5, dict(x=(10, 18))), ('wavy', 'T', 3, 2, dict(x=(18.6, 25.4), d=(.4, .72), rise=.1))],
        gill=19, eye=(4, 'r'), mouth=(22.4, 2, 'k', 7.8), pec=(18, 8.7, 6, 'g'), ear=(19, 6.6, 3, 3, 'Y'), px={'O': [(23, 9), (24, 9), (22, 10), (23, 10), (24, 10)]}),
    longear_sunfish=dict(ped=10, line=('M', 'k', 'M1'), finc='a',
        top=[(10.5, 6), (13, 5), (16, 4.6), (20, 4.8)], bot=[(10.5, 10), (13, 11.6), (17, 12.4), (21, 12.2)],
        fins=[S(15, 20.4, 6), L(12, 15.6), R(13, 17, belly=1), R(19, 22, belly=1)],
        tail=dict(flare=.4, wide=1.4), ramp=[(.13, 'o'), (.34, 'A'), (.62, 'a'), (.74, '9'), (1, 'r')],
        marks=[('spots', 't', 3.2, 3, dict(d=(.16, .7), x=(10.4, 18.6), size=2)), ('wavy', 'T', 3, 0, dict(x=(19, 25), d=(.42, .84)))],
        gill=19.6, eye=(4, 'R'), mouth=(23.6, 1, 'k', 8), pec=(18.8, 9.6, 5, 'y'), ear=(19.8, 7, 6, 4, 'w')),
    redbreast_sunfish=dict(ped=9, line=('O', 'k', 'Mm'), finc='a',
        top=[(9.5, 6), (12, 5), (16, 4.3), (20, 4.4)], bot=[(9.5, 9.6), (12, 10.7), (16, 11.4), (20, 11.4)],
        fins=[S(14.6, 20.6, 6, c='G', out='Oo'), L(11, 15.2), R(12, 16, belly=1), R(18, 21, belly=1)],
        tail=dict(flare=.4, wide=1.6, marks=[('band', 'G', 0, .4)]), ramp=[(.15, 'o'), (.4, 'G'), (.56, 'g'), (.72, 'a'), (1, 'r')],
        marks=[('scales', dict(d=(.14, .56), x=(10, 18), step=4)), ('fill', 'g', dict(x=(19.4, 26), d=(.5, .74))), ('wavy', 'b', 3, 2, dict(x=(19.6, 26), d=(.4, .74), swing=.7))],
        gill=19.2, eye=(4, 'r'), mouth=(23.8, 1, 'k'), pec=(18.4, 8.8, 6, 'y'), ear=(19.4, 6.7, 8, 2, None)),
    warmouth=dict(ped=9, line=('1', 'k', '1k'), finc='m',
        top=[(9.5, 6), (12, 5), (16, 4.4), (21, 4.4)], bot=[(9.5, 10), (12, 10.8), (16, 11.2), (22, 11.2)],
        fins=[S(14.6, 21, 7, marks=[('band', 'M', .3, .6)]), L(11, 15.2, marks=[('spots', 'M', 2.8, 2)]), R(12, 16, belly=1, marks=[('spots', 'M', 3, 1)]), R(18, 21, belly=1, c='D')],
        tail=dict(flare=.4, wide=1.6, marks=[('spots', 'M', 3, 6)]), ramp=[(.17, 'M'), (.4, 'm'), (.68, 'D'), (.78, 'd'), (1, 'y')],
        marks=[('blots', [(11.6, 6.8, 3, 2), (14.6, 7, 3.4, 2.4), (17.6, 6.6, 3, 2), (13, 8.8, 2.4, 1.4), (16.4, 8.9, 2.6, 1.4)], 'M'), ('scales', 'h', dict(d=(.3, .7), x=(10, 18), step=4)),
            ('stripe', 'M', (.5, .36), 1, dict(x=(19.6, 22.6))), ('stripe', 'M', (.74, .46), 1, dict(x=(19.6, 22.6)))],
        gill=19, eye=(4, 'R'), mouth=(22.6, 2, 'k', 7.9), pec=(18.4, 8.9, 6, 'd'), ear=(18.8, 7.2, 3, 3, 'r')),
    rock_bass=dict(ped=9, line=('O', 'k', 'O2'), finc='G',
        top=[(9.5, 6), (12, 5.1), (16, 4.4), (21, 4.4)], bot=[(9.5, 10), (12, 10.8), (16, 11.2), (22, 11.2)],
        fins=[S(14.6, 21, 7), L(11, 15.2, marks=[('spots', 'o', 2.8, 2)]), R(12, 16, belly=1, marks=[('band', 'O', .7, 1)]), R(18, 21, belly=1)],
        tail=dict(flare=.4, wide=1.6, marks=[('spots', 'o', 3, 1)]), ramp=[(.16, 'o'), (.3, 'G'), (.46, 'D'), (.8, 'd'), (1, 'c')],
        marks=[('patch', 'G', 12, 6.4, 3, 2), ('patch', 'G', 16, 6.2, 3, 2), ('rows', 'O', [.3, .42, .54, .66, .78], 4, dict(size=(2, 1), stagger=0, x=(10, 18.6)))],
        gill=19, eye=(5, 'R'), mouth=(22.6, 2, 'k', 7.9), pec=(18.2, 8.6, 6, 'y'), ear=(18.8, 6.8, 3, 3, None)),
    orangespotted_sunfish=dict(ped=10, line=('O', '3', 'Mm'), finc='a',
        top=[(10.5, 6.4), (13, 5.4), (16, 5.1), (20, 5.4)], bot=[(10.5, 10), (13, 11), (16, 11), (20, 11)],
        fins=[S(14.4, 20, 6, c='S', out='Eo'), L(11, 15), R(12, 15.4, belly=1), R(18, 21, belly=1)],
        tail=dict(flare=.3, wide=1.4), ramp=[(.16, 'o'), (.3, '8'), (.5, 's'), (.66, 'W'), (1, 'a')],
        marks=[('spots', 'r', 3, 6, dict(d=(.22, .72), x=(10, 18), size=2)), ('stripe', 'r', (.6, .52), 1, dict(x=(18.6, 23))), ('stripe', 'r', (.74, .66), 1, dict(x=(18.6, 22.4)))],
        gill=18.4, eye=(4, 'R'), mouth=(22.2, 1, 'k'), pec=(17.6, 9.4, 5, 'Y'), ear=(18, 7.4, 4, 4, 'w')),
    spotted_sunfish=dict(ped=10, line=('O', 'k', 'O2'), finc='G',
        top=[(10.5, 6.4), (13, 5.5), (16, 5), (20, 5)], bot=[(10.5, 10), (13, 10.9), (17, 11.2), (21, 11.2)],
        fins=[S(15, 20.4, 6), L(12, 15.6, marks=[('band', '0', .3, .6)]), R(13, 17, belly=1), R(19, 22, belly=1, c='y', ray='i')],
        tail=dict(flare=.3, wide=1.4), ramp=[(.16, 'o'), (.44, 'G'), (.66, 'g'), (1, 'y')],
        marks=[('rows', '2', [.2, .32, .44, .56, .68, .8], 4, dict(x=(10.5, 18.6))), ('dots', 'b', [(41, 17), (42, 17), (43, 17), (40, 16)]), ('dots', 'T', [(44, 16)])],
        gill=18.8, eye=(4, 'r'), mouth=(22.4, 1, 'k'), pec=(18, 8.8, 5, 'Y'), ear=(18.8, 7, 3, 3, None)),
    dollar_sunfish=dict(ped=11, line=('O', 'k', 'Mm'), finc='a',
        top=[(11.5, 6.4), (14, 5.5), (17, 5.2), (21, 5.4)], bot=[(11.5, 9.8), (14, 10.8), (18, 11.2), (22, 11)],
        fins=[S(16, 20.4, 5, c='G', out='Oo'), L(13, 16.4, c='G', out='Oo', rim='a'), R(14, 17, belly=1), R(19, 22, belly=1)],
        tail=dict(flare=.3, wide=1.4, marks=[('band', 'G', 0, .4)]), ramp=[(.18, 'o'), (.46, 'G'), (.62, 'a'), (1, 'r')],
        marks=[('spots', 't', 3, 3, dict(d=(.18, .7), x=(11.6, 18.6), size=2)), ('wavy', 'T', 3, 1, dict(x=(19.4, 24), d=(.42, .74)))],
        gill=19.2, eye=(4, 'R'), mouth=(22.8, 1, 'k'), pec=(18.6, 9, 5, 'y'), ear=(19.2, 7, 4, 3, 'l')),
    bantam_sunfish=dict(ped=11, line=('O', 'k', 'O2'), finc='G',
        top=[(11.5, 6.4), (14, 5.6), (17, 5.2), (21, 5.8)], bot=[(11.5, 9.8), (14, 10.8), (18, 11.2), (21, 10.8)],
        fins=[S(16.4, 21, 5), L(12, 17, c='g', ray='G', marks=[]), R(13.4, 16, belly=1), R(17, 20, belly=1)],
        tail=dict(flare=.4, wide=1.5, notch=8.8), ramp=[(.17, 'o'), (.34, 'h'), (.62, 'D'), (.78, 'd'), (1, 'c')],
        marks=[('bars', [13, 15, 17], 2, 'm', dict(d=(.2, .7))), ('rows', 'M', [.26, .4, .54, .68], 4, dict(size=(2, 1), x=(11.5, 18)))],
        gill=18.6, eye=(4, 'r'), mouth=(21.8, 1, 'k'), pec=(18, 8.8, 5, 'y'), ear=(18.4, 7.1, 2, 2, None), px={'k': [(27, 10), (28, 10), (27, 11), (28, 11)]}),
    flier=dict(ped=10, line=('O', 'k', 'O2'), finc='G',
        top=[(10.5, 6.2), (13, 4.9), (17, 4), (20, 4.2)], bot=[(10.5, 9), (12, 10.6), (16, 11.6), (21, 11.2)],
        fins=[S(17, 22, 6), L(13, 17.8, marks=[('spots', 'o', 2.8, 2)]), L(13, 18.4, belly=1, marks=[('spots', 'o', 2.8, 4)]), R(19, 21.6, belly=1, c='y', ray='i')],
        tail=dict(flare=.3, wide=1.5, marks=[('spots', 'o', 3, 3)]), ramp=[(.15, 'o'), (.34, 'G'), (.62, 'g'), (.7, '5'), (1, 'y')],
        marks=[('rows', 'o', [.2, .31, .42, .53, .64, .75, .86], 4, dict(x=(11.4, 19.4)))],
        gill=19.4, eye=(4, 'i'), mouth=(22.6, 1, 'k'), pec=(18.8, 8.4, 5, 'y'), px={'k': [(46, 16), (46, 17), (45, 18), (45, 19), (44, 20)]}),
    black_crappie=dict(ped=9, line=('K', '3', 'EE'), finc='S',
        top=[(9, 5.8), (12, 4.4), (16, 3.7), (20, 3.9)], bot=[(9, 9.6), (12, 11.1), (16, 11.2), (20, 11.2)],
        fins=[S(17.6, 21, 6), L(11, 18.4, marks=[('spots', 'K', 2.7, 3)]), L(11, 19.4, belly=1, marks=[('spots', 'K', 2.7, 5)]), R(20, 22.4, belly=1)],
        tail=dict(flare=.3, wide=1.5, marks=[('spots', 'K', 2.8, 7)]), ramp=[(.13, 'E'), (.26, 'e'), (.44, 's'), (.68, 'W'), (1, 'w')], scallop=0,
        marks=[('spots', 'K', 3, 5, dict(d=(.14, .82), x=(9, 20.6), size=2)), ('spots', 'K', 2.6, 9, dict(d=(.14, .86), x=(9, 20.6))), ('spots', 'E', 3, 2, dict(d=(.1, .5), x=(21, 25)))],
        gill=20.8, eye=(4, 'i'), mouth=(23.6, 3, '3', 7.4), pec=(20, 8.4, 6, 'W'), pec_line='S'),
    white_crappie=dict(ped=9, line=('E', '3', 'EE'), finc='S',
        top=[(9, 5.6), (12, 4.5), (16, 3.8), (20, 3.9)], bot=[(9, 9.6), (12, 11.1), (16, 11.2), (20, 11.2)],
        fins=[S(17, 20.6, 5), L(11, 17.6, marks=[('band', 's', .35, .6)]), L(11, 19.4, belly=1, marks=[('band', 's', .35, .6)]), R(20, 22.4, belly=1)],
        tail=dict(flare=.3, wide=1.5, marks=[('band', 's', .5, .7)]), ramp=[(.17, 'e'), (.28, '8'), (.42, 's'), (.62, 'W'), (1, 'w')], scallop=0,
        marks=[('bars', [10.6, 13, 15.6, 18.2], 2, '8', dict(d=(.12, .68), bow=1)), ('scales', '7', dict(d=(.4, .8), step=5, drop=2))],
        gill=20.8, eye=(4, 'i', 44, 13), mouth=(23.6, 3, '3', 7.4), pec=(20, 8.6, 6, 'W'), pec_line='S'),
    largemouth_bass=dict(ped=6, line=('O', 'k', 'O2'), finc='G',
        top=[(10, 5.5), (13, 5), (17, 4.7), (21, 4.7)], bot=[(9, 10.4), (13, 11.6), (20, 11.8)],
        fins=[L(10, 15.4, every=2.8), S(16.4, 23.2, 6), R(11, 15.3, belly=1), R(19, 22, belly=1)],
        tail=dict(flare=.3, wide=1.5, notch=3.6), ramp=[(.16, 'o'), (.4, 'G'), (.56, 'g'), (.7, 'c'), (1, 'w')],
        marks=[('scales', dict(d=(.1, .5))), ('stripe', 'O', .45, 2, dict(jag=.6, gaps=(7, 1), x=(7, 22)))],
        gill=21.3, eye=(4, 'i'), mouth=(23.3, 2, 'k', 8), pec=(20.6, 8.8, 7, 'g')),
    smallmouth_bass=dict(ped=6, line=('1', 'k', '1M'), finc='m',
        top=[(9, 5.6), (12, 5), (16, 4.6), (20, 4.6)], bot=[(9, 10.4), (13, 11.4), (20, 11.6)],
        fins=[L(10, 15.4, every=2.8), S(16.2, 22, 6), R(11, 15.3, belly=1), R(18, 21, belly=1)],
        tail=dict(flare=.3, wide=1.5, notch=3.6), ramp=[(.15, 'M'), (.34, 'h'), (.58, 'D'), (.78, 'd'), (1, 'c')],
        marks=[('scales', dict(d=(.14, .6))), ('bars', [7.6, 9.8, 12, 14.2, 16.4, 18.6], 2.4, 'M', dict(d=(.1, .76), taper=.5)), ('stripe', 'M', (.62, .42), 1, dict(x=(20.8, 23.6))), ('stripe', 'M', (.8, .5), 1, dict(x=(20.8, 23)))],
        gill=20.4, eye=(4, 'R'), mouth=(23.6, 2, 'k', 7.9), pec=(19.8, 8.9, 7, 'd')),
    spotted_bass=dict(ped=7, line=('O', 'k', 'O2'), finc='G',
        top=[(10, 6.4), (13, 5.9), (17, 5.5), (21, 5.7)], bot=[(10, 10.6), (13, 11.6), (20, 11.6)],
        fins=[L(11, 16, every=2.8), S(17, 22.4, 6), R(12, 16.3, belly=1), R(19, 22, belly=1)],
        tail=dict(flare=.3, wide=1.5, notch=4.6), ramp=[(.16, 'o'), (.42, 'G'), (.54, 'g'), (1, 'c')],
        marks=[('blots', [(9.6, 6.9, 2, 1.2), (12.4, 6.7, 2.2, 1.2), (15.4, 6.6, 2.2, 1.2), (18.4, 6.5, 2, 1.2)], 'O'), ('stripe', 'O', .5, 2, dict(jag=.6, gaps=(5, 1), x=(7, 21.6))), ('rows', 'o', [.68, .8], 4, dict(x=(9, 20.6), size=(2, 1)))],
        gill=21, eye=(4, 'R'), mouth=(23.6, 2, 'k', 8.6), pec=(20.2, 9, 6, 'g')),
    guadalupe_bass=dict(ped=6, line=('O', 'k', 'O2'), finc='G',
        top=[(9, 6), (12, 5.7), (16, 5.4), (20, 5.6)], bot=[(9, 10.4), (13, 11.4), (19, 11.4)],
        fins=[L(10, 15.4, every=2.8), S(16.2, 21, 6), R(10.6, 15, belly=1), R(17.6, 20.4, belly=1)],
        tail=dict(flare=.3, wide=1.5, notch=4.6), ramp=[(.16, 'o'), (.34, 'G'), (.7, 'g'), (1, 'y')],
        marks=[('bars', [7.6, 9.6, 11.6, 13.6, 15.6, 17.6, 19.4], 2, 'O', dict(d=(.24, .72), taper=0, uneven=1)), ('stripe', 'O', .48, 1, dict(gaps=(6, 1), x=(7, 20.6))), ('rows', 'o', [.8], 4, dict(x=(9, 20)))],
        gill=20.2, eye=(4, 'R'), mouth=(23, 2, 'k', 8.5), pec=(19.6, 9, 6, 'Y')),
    shoal_bass=dict(ped=6, line=('O', 'k', 'O2'), finc='G',
        top=[(9, 5.2), (12, 4.8), (16, 4.5), (20, 4.7)], bot=[(9, 10.4), (13, 11.4), (20, 11.6)],
        fins=[L(10, 15.4, every=2.8), S(16.2, 22, 6), R(11, 15.3, belly=1), R(18, 21, belly=1)],
        tail=dict(flare=.3, wide=1.5, notch=3.6), ramp=[(.17, 'o'), (.4, 'G'), (.7, 'g'), (1, 'c')],
        marks=[('scales', dict(d=(.14, .6))), ('bars', [9.6, 12, 14.4, 16.8, 19.2], 3, 'O', dict(d=(.14, .7), taper=.8)), ('patch', 'O', 7, 7.6, 2.6, 2.4), ('rows', '0', [.76], 5, dict(x=(9, 20)))],
        gill=20.6, eye=(4, 'R'), mouth=(23.6, 2, 'k', 7.9), pec=(20, 8.9, 6, 'y')),
    redeye_bass=dict(ped=7, line=('O', 'k', '4R'), finc='r',
        top=[(9, 6), (12, 5.7), (16, 5.4), (20, 5.6)], bot=[(9, 10.4), (13, 11.2), (19, 11.4)],
        fins=[L(10, 15.4, every=2.8), S(16.2, 21, 6, c='G', out='Oo'), R(10.6, 14.4, belly=1), R(17, 20.4, belly=1)],
        tail=dict(flare=.3, wide=1.5, notch=4.6), ramp=[(.17, 'o'), (.4, 'G'), (.7, 'g'), (1, 'c')],
        marks=[('scales', dict(d=(.14, .6))), ('bars', [8.6, 10.8, 13, 15.2, 17.4, 19.2], 2, 'o', dict(d=(.14, .62), taper=.3))],
        gill=20.2, eye=(4, 'R'), mouth=(23, 2, 'k', 8.5), pec=(19.6, 9, 6, 'y'), px={'w': [(8, 11), (9, 11), (9, 12), (8, 20), (9, 20), (9, 19)]}),
    bluespotted_sunfish=dict(ped=11, line=('2', 'k', '2k'), finc='o',
        top=[(11.5, 5.8), (13, 5), (16, 4.7), (18, 4.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.6), (20, 10.4)],
        fins=[L(12, 18.6, every=2.6, marks=[('spots', 'T', 3, 1)]), L(13, 18, belly=1, marks=[('spots', 'T', 3, 3)]), R(18.6, 20, belly=1)],
        tail=dict(kind='round', marks=[('spots', 'T', 3.4, 2)]), ramp=[(.16, 'O'), (.7, 'o'), (1, 'G')], scallop=0,
        marks=[('spots', 'T', 3.4, 4, dict(d=(.1, .95), x=(11, 19), size=2)), ('dots', 'T', [(39, 17), (41, 18), (42, 17)])],
        gill=18.8, eye=(4, 'r'), mouth=(22, 0, 'k'), ear=(18.6, 7, 2, 2, None)),
    banded_sunfish=dict(ped=11, line=('O', 'k', 'O2'), finc='G',
        top=[(11.5, 5.8), (13, 5), (16, 4.7), (18, 4.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.6), (20, 10.4)],
        fins=[L(12, 18.6, every=2.4), L(13, 17.6, belly=1), R(17.6, 20, belly=1, c='g')],
        tail=dict(kind='round'), ramp=[(.17, 'o'), (.44, 'G'), (.66, 'g'), ((1, .7), 'g'), (1, 'y')],
        marks=[('bars', [11.8, 13.8, 15.8, 17.6], 2.4, 'O', dict(d=(.04, .96), taper=.2, bow=1)), ('spots', 'i', 3.4, 4, dict(d=(.2, .8), x=(11, 18)))],
        gill=18.6, eye=(4, 'i'), mouth=(22, 0, 'k'), pec=(18.4, 8.6, 4, 'y'), ear=(18.4, 6.8, 2, 3, None), px={'O': [(40, 17), (40, 18), (39, 19)]}),
    blackbanded_sunfish=dict(ped=11, line=('K', 'k', 'KK'), finc='W',
        top=[(11.5, 6), (13, 5), (16, 4.7), (18, 5)], bot=[(11.5, 9.6), (13, 10.4), (17, 11), (20, 10.6)],
        fins=[L(12, 19.6, every=2.4, ray='k', marks=[]), L(13, 18, belly=1, ray='K'), R(18.4, 20, belly=1, c='a')],
        tail=dict(kind='round', ray='s', marks=[('band', 'K', .45, .62)]), ramp=[(.2, '7'), (.5, 'W'), (1, 'w')], scallop=0, shade={'w': 'W', 'k': 'k'},
        marks=[('bars', [12, 14.2, 16.4, 18.6], 2.6, 'k', dict(d=(0, 1), taper=.1, uneven=0)), ('bars', [20.2], 2, 'k', dict(d=(0, 1), taper=0))],
        gill=19.6, gillc='s', eye=(4, 'r', 40, 14), mouth=(22.6, 0, 'k'), px={'k': [(32, 7), (33, 7), (32, 8), (33, 8), (34, 8), (32, 9), (33, 9)]}),
    sacramento_perch=dict(ped=8, line=('O', '3', 'O2'), finc='G',
        top=[(9, 5.8), (12, 5), (16, 4.5), (21, 4.7)], bot=[(9, 10.8), (13, 11.9), (20, 12.2)],
        fins=[L(11, 15.6, every=2.6), S(14.8, 23, 9), R(12, 16.4, belly=1), R(19, 22, belly=1)],
        tail=dict(flare=.3, wide=1.6, notch=5.6), ramp=[(.18, 'o'), (.34, 'G'), (.44, '5'), (.6, 's'), (.76, 'W'), (1, 'w')], scallop=.6,
        marks=[('bars', [9.4, 11.6, 14, 16.4, 18.8], 2.4, 'O', dict(d=(.08, .74), taper=.5)), ('scales', dict(d=(.2, .7), step=4))],
        gill=20.6, eye=(4, 'i'), mouth=(24.2, 3, '3', 8), pec=(20, 9, 7, 'c', .3), pec_line='D', ear=(20.6, 7.6, 2, 3, None)),
)
# Temperate basses, perch, darters, drum, pikes, mudminnow
SPECIES.update(
    striped_bass=dict(ped=8, line=('K', '3', 'KE'), finc='S',
        top=[(9, 5.8), (12, 4.8), (15, 4.3), (19, 4), (23, 4.2)], bot=[(9, 9.8), (12, 11.8), (18, 12.6), (21, 12.6)],
        fins=[S(18, 24, 7), L(11, 17.2), R(9.4, 13, belly=1, c='s', ray='S'), R(18, 21.4, belly=1, c='W', ray='s')],
        tail=dict(flare=.3, wide=1.4, notch=4.4), ramp=[(.14, 'E'), (.3, 'e'), (.46, 'S'), (.6, 's'), (.76, 'W'), (1, 'w')], scallop=0,
        marks=[('stripe', 'K', .24, 1, dict(gaps=(9, 1), x=(8, 23))), ('stripe', 'K', .36, 1, dict(gaps=(11, 1), x=(8, 22.4))), ('stripe', 'K', .47, 1, dict(gaps=(8, 1), phase=3, x=(7, 22.4))), ('stripe', 'K', .58, 1, dict(gaps=(10, 1), phase=5, x=(8, 22))), ('stripe', 'E', .69, 1, dict(gaps=(7, 2), x=(9, 21)))],
        gill=22.4, eye=(4, 'i'), mouth=(25.2, 2, '3', 8.2), pec=(21.6, 9.4, 6, 's')),
    white_bass=dict(ped=9, line=('E', '3', 'EE'), finc='S',
        top=[(10, 5.2), (13, 4.4), (17, 4), (21, 4.4)], bot=[(10, 10.4), (13, 12.3), (18, 12.8), (22, 12)],
        fins=[S(16.2, 22, 7), L(10.6, 15.6), R(10, 14, belly=1, c='s', ray='S'), R(17, 20, belly=1, c='W', ray='s')],
        tail=dict(flare=.4, wide=1.5), ramp=[(.12, 'e'), (.26, '8'), (.46, 's'), (.64, 'W'), (1, 'w')], scallop=0,
        marks=[('stripe', 'E', .4, 1, dict(gaps=(13, 1), x=(9, 21))), ('stripe', '8', .26, 1, dict(gaps=(8, 2), x=(10, 20.6))), ('stripe', '8', .52, 1, dict(gaps=(7, 2), x=(9, 20.6))), ('stripe', 'S', .64, 1, dict(gaps=(5, 3), x=(10, 20)))],
        gill=21.2, eye=(4, 'i'), mouth=(24, 2, '3', 8.2), pec=(20.4, 9.4, 6, '7')),
    yellow_bass=dict(ped=9, line=('O', 'k', 'oO'), finc='g',
        top=[(10, 5.2), (13, 4.5), (17, 4), (21, 4.4)], bot=[(10, 10.4), (13, 11.6), (18, 12), (22, 11.6)],
        fins=[S(16.2, 22, 7), L(10.6, 15.6), R(11, 15, belly=1), R(17.6, 20.4, belly=1)],
        tail=dict(flare=.4, wide=1.5, c='G'), ramp=[(.14, 'o'), (.27, 'G'), (.4, 'g'), (.76, 'y'), (1, 'c')], scallop=0,
        marks=[('stripe', 'O', .28, 1, dict(x=(9, 21), gaps=(12, 1))), ('stripe', 'O', .42, 2, dict(x=(8.4, 21), gaps=(12, 1))), ('stripe', 'O', .57, 1, dict(x=(8.4, 14.2))), ('stripe', 'O', .63, 1, dict(x=(15, 21))), ('stripe', 'O', .7, 1, dict(x=(9.4, 13.6))), ('stripe', 'O', .76, 1, dict(x=(14.4, 20)))],
        gill=21.2, eye=(4, 'i'), mouth=(24, 2, 'k', 8.2), pec=(20.4, 9.4, 6, 'Y')),
    white_perch=dict(ped=9, line=('O', '3', 'EE'), finc='S',
        top=[(10, 6), (13, 4.8), (17, 4), (21, 4.4)], bot=[(10, 10.6), (13, 11.6), (18, 12.2), (21, 12)],
        fins=[S(17, 22, 6), L(11.6, 17, every=2.6), R(11, 15, belly=1, c='s', ray='S'), R(17, 20, belly=1, c='s', ray='S')],
        tail=dict(flare=.4, wide=1.5), ramp=[(.14, 'o'), (.28, 'G'), (.38, 'g'), (.58, 's'), (.76, 'W'), (1, 'w')],
        marks=[('scales', dict(d=(.14, .66), step=4)), ('lateral', 'S', dict(at=.42, arch=.08))],
        gill=20.8, eye=(4, 'i'), mouth=(23.6, 2, '3', 8.1), pec=(20, 9.2, 6, '7')),
    yellow_perch=dict(ped=8, line=('O', 'k', 'oO'), finc='G',
        top=[(9, 5.8), (12, 4.6), (17, 4), (21, 4.2)], bot=[(9, 10.8), (13, 12), (18, 12.2), (21, 12)],
        fins=[S(16.4, 22.8, 8), L(10, 15.6), R(11.4, 15, belly=1, c='r', ray='j', out='jR'), R(17, 20.4, belly=1, c='r', ray='j', out='jR')],
        tail=dict(flare=.4, wide=1.5, notch=5.6), ramp=[(.14, 'o'), (.3, 'G'), (.4, 'i'), (.7, 'y'), (1, 'c')],
        marks=[('scales', 'i', dict(d=(.42, .72), step=4)), ('bars', [9, 11.2, 13.6, 16, 18.4, 20.4], [2, 2.6, 3, 3, 2.6, 2], 'o', dict(d=(.08, .76), taper=.6))],
        gill=21.4, eye=(4, 'i'), mouth=(24.6, 1, 'k', 8.2), pec=(20.8, 9.2, 6, 'a'), px={'O': [(33, 7), (34, 7), (33, 6), (34, 6)]}),
    walleye=dict(ped=6, line=('O', '3', 'oO'), finc='g',
        top=[(10, 5.8), (13, 5), (17, 4.6), (21, 4.6)], bot=[(10, 10), (13, 11), (18, 11.6), (22, 11.6)],
        fins=[S(16, 22.4, 8), L(10, 15), R(10, 13, belly=1, c='y', ray='i', out='Dh'), R(17.4, 20.4, belly=1, c='y', ray='i', out='Dh')],
        tail=dict(wide=.7, flare=.1), ramp=[(.16, 'o'), (.34, 'G'), (.46, 'g'), (.62, 'i'), (.78, 'y'), (1, 'c')],
        marks=[('scales', 'o', dict(d=(.16, .5), step=5)), ('blots', [(11, 6.1, 2, 1.4), (14.6, 5.8, 2.4, 1.4), (18.6, 5.6, 2.4, 1.4)], 'O'), ('lateral', 'G', dict(at=.44, arch=.06))],
        gill=22.6, eye_shape=['.WW.', 'WwkW', 'WkkS', '.SS.'], eye=(4, 'W', 49, 13), mouth=(24.6, 2, '3', 8.2), pec=(21.8, 9.2, 6, 'Y'),
        px={'O': [(33, 8), (34, 8), (33, 7), (34, 9)], 'w': [(5, 19), (6, 19), (6, 20), (5, 18), (7, 19)], 'W': [(7, 18), (6, 18)]}),
    sauger=dict(ped=6, line=('1', 'k', 'hM'), finc='D',
        top=[(10, 5.8), (13, 5), (17, 4.4), (21, 4.4)], bot=[(10, 10), (13, 11), (18, 11.2), (22, 11.2)],
        fins=[S(15.4, 21.6, 8, c='d', ray='D'), L(10, 15, c='d', ray='D'), R(10, 13, belly=1), R(17.4, 20, belly=1)],
        tail=dict(wide=.7, flare=.1, marks=[('spots', 'M', 3, 1)]), ramp=[(.16, 'h'), (.36, 'D'), (.62, 'd'), (.74, 'c'), (1, 'w')],
        marks=[('scales', 'h', dict(d=(.16, .56), step=4)), ('blots', [(10, 6.8, 2, 2.4), (13.6, 6.2, 3.4, 3), (13, 7.9, 2, 1.4), (19.4, 6, 3.4, 3), (20, 7.8, 2, 1.4), (16.6, 7.8, 1.6, 1)], 'M')],
        gill=22.2, eye=(4, 'W'), eye_low='S', mouth=(24.6, 2, 'k', 8.2), pec=(21.4, 9.2, 6, 'c'), pec_line='D',
        px={'M': [(33, 7), (35, 6), (37, 6), (39, 6), (41, 7), (35, 8), (37, 8), (39, 8), (23, 9), (25, 9), (27, 9)]}),
    logperch=dict(ped=10, line=('1', 'k', 'hh'), finc='c',
        top=[(11, 6.2), (14, 5.8), (18, 5.6), (21, 5.8)], bot=[(11, 9.6), (14, 10), (18, 10.4), (21, 10)],
        fins=[S(16.4, 21, 7, ray='D'), L(11.4, 15.6, ray='D'), R(12, 14.6, belly=1, ray='D'), R(15.4, 18, belly=1, ray='D')],
        tail=dict(flare=.3, wide=1.6, notch=8, c='d', ray='D', marks=[('band', 'D', .3, .45), ('band', 'D', .65, .8)]), ramp=[(.2, 'D'), (.7, 'y'), (1, 'c')], scallop=0,
        marks=[('bars', [10.6, 11.8, 13, 14.2, 15.4, 16.6, 17.8, 19], [1.6, 1, 1.6, 1, 1.6, 1, 1.6, 1], 'O', dict(d=(0, .72), taper=.1, uneven=1)), ('dots', 'O', [(19, 15), (20, 15), (19, 16), (20, 16)])],
        gill=19.3, eye=(4, 'i'), mouth=(23.4, 0, 'k', 8.7), pec=(19.4, 8.6, 5, 'y')),
    rainbow_darter=dict(ped=11, line=('n', 'k', 'nn'), finc='B',
        top=[(11.5, 6.4), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.6), (20, 10)],
        fins=[L(12, 15.7, marks=[('band', 'r', .2, .6)]), S(16.4, 20.4, 5, dip=.35, marks=[('band', 'r', .2, .6)]), R(12, 14.6, belly=1, ray='r'), R(16, 18.4, belly=1, c='B', ray='b')],
        tail=dict(kind='round', marks=[('band', 'r', .15, .62)]), ramp=[(.2, 'G'), (.62, 'g'), (1, 'r')], scallop=0,
        marks=[('fill', 'r', dict(x=(11, 18), d=(.24, 1))), ('bars', [11.8, 13.4, 15, 16.6], 1.9, 'B', dict(d=(.02, .98), slant=-.6, taper=0, uneven=0)), ('fill', 'b', dict(x=(18.6, 22), d=(.5, .74))), ('fill', 'r', dict(x=(18.6, 21), d=(.74, .92)))],
        gill=17.9, eye=(4, 'r'), mouth=(22, 1, 'k'), pec=(18, 8.6, 5, 'y')),
    orangethroat_darter=dict(ped=11, line=('f', 'k', 'Vf'), finc='t',
        top=[(11.5, 6.4), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.6), (20, 10)],
        fins=[L(12, 15.7, marks=[('band', 'a', .2, .55)]), S(16.4, 20.4, 5, dip=.35, marks=[('band', 'r', .2, .55)]), R(12, 14.6, belly=1), R(16, 18.4, belly=1)],
        tail=dict(kind='round', marks=[('band', 'a', .15, .5)]), ramp=[(.2, 'h'), (.6, 'D'), (1, 'd')], scallop=0,
        marks=[('fill', 'a', dict(x=(11, 17.6), d=(.4, 1))), ('spots', 'M', 2.6, 3, dict(d=(.04, .4), x=(11, 18))), ('bars', [11.6, 13, 14.4, 15.8, 17.2], 1.3, 't', dict(d=(.3, 1), taper=0, uneven=0)), ('fill', 'r', dict(x=(18.6, 22), d=(.7, 1))), ('fill', 't', dict(x=(18.8, 20.4), d=(.5, .68)))],
        gill=17.7, eye=(4, 'r'), mouth=(22, 1, 'k'), pec=(17.8, 8.6, 5, 'y')),
    greenside_darter=dict(ped=11, line=('O', 'k', 'VV'), finc='v',
        top=[(11.5, 6.2), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.6), (13, 10.2), (17, 10.6), (20, 10)],
        fins=[L(11.6, 15.6), S(16.4, 21, 6, dip=.35), R(12, 15, belly=1), R(17, 19.4, belly=1)],
        tail=dict(flare=.3, wide=1.6, notch=8), ramp=[(.18, 'o'), (.4, 'G'), (.68, 'g'), (1, 'y')],
        marks=[('fill', 'l', dict(x=(11, 19), d=(.62, .74))), ('blots', [(12.4, 6.4, 1.6, 1), (15, 6.3, 1.6, 1), (17.6, 6.3, 1.6, 1)], 'O'), *[('dots', 'V', [(x, 14), (x + 1, 15), (x + 1, 16), (x + 2, 15), (x + 3, 14)]) for x in (23, 28, 33)]],
        gill=18.7, eye=(4, 'r'), mouth=(22.6, 1, 'k', 8.6), pec=(18.8, 8.8, 5, 'l'), pec_line='v'),
    johnny_darter=dict(ped=11, line=('M', 'M', 'Dh'), finc='c',
        top=[(11.5, 6.4), (14, 6), (18, 5.8), (20, 6)], bot=[(11.5, 9.4), (13, 9.8), (17, 10.2), (20, 9.9)],
        fins=[L(12, 15.4, ray='D'), S(16, 19.6, 5, dip=.35, ray='D'), R(12, 14.4, belly=1, ray='D'), R(15.4, 18, belly=1, ray='D')],
        tail=dict(flare=.2, wide=1.6, notch=8.8, ray='D', marks=[('spots', 'D', 2.8, 2)]), ramp=[(.26, 'D'), (.66, 'd'), (1, 'c')], scallop=0,
        marks=[('blots', [(12.6, 6.3, 1.4, 1), (15, 6.2, 1.4, 1), (17.4, 6.1, 1.4, 1)], 'm'), *[('dots', 'M', [(x, 14), (x + 1, 15), (x + 2, 14), (x + 1, 16)]) for x in (23, 27, 31, 35)], ('dots', 'M', [(42, 16), (43, 17)])],
        gill=17.9, eye=(4, 'i'), mouth=(22, 1, 'M', 8.4), pec=(18, 8.7, 5, 'c'), pec_line='D'),
    fantail_darter=dict(ped=11, line=('1', '1', 'hM'), finc='d',
        top=[(11.5, 6.2), (14, 5.8), (18, 5.6), (21, 5.6)], bot=[(11.5, 9.8), (13, 10.2), (17, 10.6), (22, 10.2)],
        fins=[L(12, 15.6, marks=[('band', 'h', .4, .6)]), S(16, 21, 6, dip=.3, c='m', ray='M', marks=[('band', 'y', .5, 1)]), R(12, 14, belly=1), R(15, 17, belly=1)],
        tail=dict(kind='round', marks=[('band', 'M', .25, .4), ('band', 'M', .62, .78)]), ramp=[(.2, 'M'), (.36, 'm'), (.8, 'D'), (1, 'd')], scallop=0,
        marks=[('fill', 'm', dict(x=(18.6, 24), d=(0, .7))), ('stripe', 'M', .42, 1, dict(x=(11, 19))), ('bars', [11.8, 13.2, 14.6, 16, 17.4], 1.4, 'M', dict(d=(.3, .72), taper=.2))],
        gill=17.9, eye=(4, 'i'), mouth=(22, 0, 'k'), pec=(18, 8.7, 5, 'd')),
    banded_darter=dict(ped=11, line=('O', 'k', 'VV'), finc='v',
        top=[(11.5, 6.4), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.4), (20, 10)],
        fins=[L(12, 15.7), S(16.4, 20.4, 5, dip=.35, marks=[('band', 'R', .1, .45)]), R(12, 14.8, belly=1), R(16, 18, belly=1, c='g')],
        tail=dict(flare=.2, wide=1.6, notch=8.6, c='g', ray='G', marks=[('band', 'v', .55, 1)]), ramp=[(.18, 'o'), (.42, 'G'), (.6, 'g'), (1, 'y')], scallop=0,
        marks=[('bars', [11.8, 13.2, 14.6, 16, 17.4], 1.7, 'v', dict(d=(.2, 1), taper=0, uneven=0)), ('bars', [11.8, 14.6, 17.4], 1.7, 'V', dict(d=(.2, .5), taper=0, uneven=0))],
        gill=18.1, eye=(4, 'r'), mouth=(22, 1, 'k', 8.4), pec=(18.2, 8.7, 5, 'l'), pec_line='v'),
    tangerine_darter=dict(ped=10, line=('O', 'k', 'Mm'), finc='a',
        top=[(10.5, 6.2), (14, 5.8), (18, 5.6), (21, 5.8)], bot=[(10.5, 9.8), (13, 10.2), (17, 10.6), (21, 10)],
        fins=[L(12, 15.6, rim='Y'), S(16.4, 21, 6, dip=.35, marks=[('band', 'r', .1, .5)]), R(12, 14.8, belly=1), R(16, 18.4, belly=1, c='Y')],
        tail=dict(flare=.3, wide=1.6, notch=8), ramp=[(.18, 'o'), (.36, 'G'), (.62, 'a'), (1, 'r')], scallop=0,
        marks=[('stripe', '2', .44, 2, dict(x=(10, 22.6), jag=.5)), ('dots', 'r', [(41, 18), (42, 18), (43, 18)]), ('fill', 'g', dict(x=(21.6, 24), d=(.44, .62)))],
        gill=18.7, eye=(4, 'i'), mouth=(22.8, 1, 'k', 8.5), pec=(18.8, 9, 5, 'y')),
    snail_darter=dict(ped=11, line=('1', 'M', 'hM'), finc='d',
        top=[(11.5, 6.4), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.4), (20, 10)],
        fins=[L(12, 15.7), S(16.4, 20.4, 5, dip=.35, marks=[('band', 'h', .1, .4)]), R(12, 14.6, belly=1), R(15.4, 18, belly=1)],
        tail=dict(flare=.2, wide=1.6, notch=8.8, marks=[('spots', 'h', 2.8, 2)]), ramp=[(.2, 'h'), (.44, 'm'), (.62, 'D'), (.74, 'd'), (1, 'c')], scallop=0,
        marks=[('bars', [12, 14, 16.2, 18.4], [2.6, 2.6, 3, 2.4], 'M', dict(d=(0, .56), taper=.6, slant=-1, uneven=1)), ('rows', 'h', [.62], 4, dict(x=(12, 18)))],
        gill=18.1, eye=(4, 'i'), mouth=(21.6, 1, 'k', 8.5), pec=(18.2, 8.8, 6, 'c'), pec_line='D', px={'M': [(42, 17), (42, 18), (41, 19)]}),
    iowa_darter=dict(ped=11, line=('O', 'k', 'hM'), finc='d',
        top=[(11.5, 6.4), (14, 5.8), (17, 5.6), (19, 5.8)], bot=[(11.5, 9.4), (13, 9.8), (17, 10.2), (20, 9.9)],
        fins=[L(12, 14.6, marks=[('band', 'h', .4, .6)]), S(15, 19, 5, dip=.35, c='b', ray='B', out='n3', marks=[('band', 'r', .1, .55)]), R(12, 14, belly=1), R(15, 17, belly=1)],
        tail=dict(kind='round', marks=[('band', 'h', .3, .42), ('band', 'h', .65, .78)]), ramp=[(.2, 'o'), (.36, 'G'), (.7, 'A'), (1, 'y')], scallop=0,
        marks=[('bars', [12, 13.8, 15.6, 17.4], 1.9, 'b', dict(d=(.28, .76), taper=0, uneven=0)), ('bars', [12, 13.8, 15.6, 17.4], 1.9, 'B', dict(d=(.56, .76), taper=0, uneven=0)), ('fill', 'g', dict(x=(18.4, 22), d=(.4, .66)))],
        gill=17.7, eye=(4, 'i'), mouth=(21.4, 1, 'k', 8.5), pec=(17.8, 8.8, 5, 'y'), px={'k': [(41, 18), (41, 19)]}),
    candy_darter=dict(ped=11, line=('f', 'k', 'fR'), finc='r',
        top=[(11.5, 6.4), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.4), (20, 10)],
        fins=[L(12, 15.7, c='t', out='ff', marks=[('band', 'r', .5, .8)]), S(16.4, 20.4, 5, dip=.35, c='t', out='ff', marks=[('band', 'r', .5, .8)]), R(12, 14.6, belly=1), R(15.4, 18, belly=1)],
        tail=dict(flare=.2, wide=1.6, notch=8.8, marks=[('band', 't', .4, .62)]), ramp=[(.2, 'j'), (1, 'r')], scallop=0,
        marks=[('bars', [12.2, 14.4, 16.6, 18.6], 2.1, 't', dict(d=(0, .9), taper=0, slant=-.8, uneven=0)), ('bars', [12.2, 14.4, 16.6, 18.6], 2.1, 'V', dict(d=(0, .3), taper=0, slant=-.8, uneven=0)), ('fill', 'V', dict(x=(19.8, 24), d=(0, .52))), ('fill', 't', dict(x=(20.4, 24), d=(.44, .64)))],
        gill=18.3, eye=(4, 'i'), mouth=(22, 1, 'k', 8.4), pec=(18.4, 8.8, 5, '9')),
    bluebreast_darter=dict(ped=11, line=('O', 'k', 'oO'), finc='g',
        top=[(11.5, 6.4), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.4), (20, 10)],
        fins=[L(12, 15.7, rim='R'), S(16.4, 20.4, 5, dip=.35), R(12, 14.6, belly=1), R(16, 18.4, belly=1, c='B')],
        tail=dict(kind='round', marks=[('band', 'R', .5, .68)]), ramp=[(.2, 'o'), (.62, 'G'), (.8, 'g'), (1, 'g')], scallop=0,
        marks=[('spots', 'R', 2.9, 4, dict(d=(.16, .85), x=(11, 18.4))), ('stripe', '0', .4, 1, dict(gaps=(4, 2), x=(11, 18))), ('fill', 'B', dict(x=(16.6, 21), d=(.72, 1))), ('fill', 'b', dict(x=(17, 20), d=(.72, .82)))],
        gill=18.1, eye=(4, 'r'), mouth=(22, 1, 'k', 8.4), pec=(18.2, 8.6, 5, '5')),
    redline_darter=dict(ped=11, line=('O', 'k', 'jR'), finc='r',
        top=[(11.5, 6.4), (14, 5.8), (18, 5.6), (20, 5.8)], bot=[(11.5, 9.4), (13, 10), (17, 10.4), (20, 10)],
        fins=[L(12, 15.7, rim='c'), S(16.4, 20.4, 5, dip=.35), R(12, 14.6, belly=1), R(16, 18.4, belly=1, c='a', ray='A', out='Am')],
        tail=dict(flare=.2, wide=1.6, notch=8.8, marks=[('band', 'c', .22, .4)]), ramp=[(.2, 'o'), (.44, 'g'), (.7, 'G'), (1, 'a')], scallop=0,
        marks=[('stripe', 'R', .42, 1, dict(x=(11, 18.6))), ('stripe', '2', .54, 1, dict(x=(11, 18.6))), ('stripe', 'R', .66, 1, dict(x=(11, 18.6))), ('rows', 'O', [.3], 4, dict(x=(12, 18))), ('fill', 'R', dict(x=(12, 16.4), d=(.78, 1)))],
        gill=18.1, eye=(4, 'r'), mouth=(22, 1, 'k', 8.4), pec=(18.2, 8.8, 5, 'Y')),
    freshwater_drum=dict(ped=8, line=('E', '3', 'EE'), finc='S',
        top=[(9, 6), (12, 4.8), (16, 3.8), (20, 3.7), (23, 4.4)], bot=[(9, 10.6), (12, 11.8), (18, 12.6), (24, 12.4)],
        fins=[S(17, 22, 7), L(9.4, 17.6, every=2.2), R(10, 13, belly=1), R(18, 21, belly=1, c='W', ray='S')],
        tail=dict(kind='round', c='S'), ramp=[(.14, 'e'), (.3, '8'), (.46, 'S'), (.6, 's'), (.76, 'W'), (1, 'w')], scallop=.6,
        marks=[('scales', dict(d=(.12, .62), step=4)), ('lateral', 'e', dict(at=.46, arch=.14))],
        gill=22, eye=(4, 'i'), mouth=(25, 1, '3', 10.2), pec=(21.4, 10, 9, '7', .2), pec_line='S'),
    northern_pike=dict(ped=7, line=('O', 'k', 'mM'), finc='A',
        top=[(7, 5.6), (10, 4.8), (13, 4)], bot=[(7, 9.4), (10, 10.6), (16, 11), (22, 11)],
        fins=[R(6.4, 11.8, marks=[('spots', 'M', 2.8, 2)]), R(8, 12, belly=1, marks=[('spots', 'M', 2.8, 2)]), R(14.6, 17.6, belly=1), R(20.6, 23.6, belly=1)],
        tail=dict(wide=1, marks=[('spots', 'M', 2.8, 5)]), ramp=[(.2, 'O'), (.4, 'o'), (.74, 'G'), (1, 'c')], scallop=0,
        marks=[('rows', 'y', [.24, .38, .52, .66], 6, dict(size=(3, 1), x=(8, 21))), ('dots', 'y', [(44, 14), (45, 14), (47, 16), (48, 16)]), ('stripe', 'g', .52, 1, dict(x=(24, 30)))],
        gill=21.4, eye=(4, 'i'), mouth=(24, 1, 'k', 8.3)),
    muskellunge=dict(ped=7, line=('O', 'k', 'mM'), finc='A',
        top=[(7, 5.6), (10, 4.8), (13, 4)], bot=[(7, 9.6), (10, 10.8), (16, 11), (22, 11)],
        fins=[R(6.4, 11.8, marks=[('spots', 'M', 3.6, 2)]), R(7, 11.6, belly=1, marks=[('spots', 'M', 3.6, 2)]), R(14.6, 17.6, belly=1), R(20.6, 23.6, belly=1)],
        tail=dict(wide=1, marks=[('spots', 'M', 3.6, 4)]), ramp=[(.16, 'o'), (.3, 'G'), (.42, 'g'), (.74, 'd'), (1, 'c')],
        marks=[('bars', [8.4, 10, 11.6, 13.2, 14.8, 16.4, 18, 19.6], [2, 1.4, 2, 1.4, 2, 1.4, 2, 1.4], 'o', dict(d=(.12, .76), slant=-1, taper=.4)), ('spots', 'G', 3, 3, dict(d=(.4, .7), x=(20.6, 24))), ('stripe', 'g', .5, 1, dict(x=(24, 30))), ('sheen', .3, '5', dict(x=(8, 24), dash=2))],
        gill=20.8, eye=(4, 'i'), mouth=(24, 1, 'k', 8.3), px={'w': [(52, 17), (55, 17), (58, 17)]}),
    chain_pickerel=dict(ped=8, line=('O', 'k', 'oO'), finc='g',
        top=[(8, 5.8), (11, 4.8), (14, 4)], bot=[(8, 9.6), (11, 10.6), (16, 11), (22, 11)],
        fins=[R(7.4, 13), R(9, 13, belly=1), R(15, 18, belly=1), R(20, 23, belly=1)],
        tail=dict(wide=1), ramp=[(.2, 'o'), (.34, 'i'), (.72, 'y'), (1, 'c')], scallop=0,
        marks=[('chain', 'O', [.3, .5, .68], 10, 1.5, dict(d=(0, .8), x=(8, 21.4))), ('fill', 'G', dict(x=(21.6, 31), d=(.12, .4))), ('fill', 'g', dict(x=(21.8, 31), d=(.4, .66)))],
        gill=21.4, eye=(4, 'i'), mouth=(24.4, 1, 'k', 8.3), px={'O': [(45, 16), (45, 17), (44, 18)]}),
    grass_pickerel=dict(ped=8, line=('O', 'k', 'hM'), finc='D',
        top=[(9, 6.4), (12, 5.6), (14, 5.2)], bot=[(9, 10), (13, 11), (17, 11.4), (22, 11.4)],
        fins=[R(9, 13), R(9, 12.4, belly=1), R(14.4, 17, belly=1), R(18.4, 21, belly=1)],
        tail=dict(wide=1), ramp=[(.2, 'o'), (.44, 'G'), (.64, 'g'), (.74, 'y'), (1, 'c')], scallop=0,
        marks=[('chain', 'O', [.34, .56], 6, 1.3, dict(d=(.14, .76), x=(9, 20))), ('stripe', '5', .24, 1, dict(gaps=(5, 1), x=(9, 20))), ('fill', 'g', dict(x=(21.6, 28), d=(.36, .6)))],
        gill=20.2, eye=(4, 'i'), mouth=(23.6, 1, 'k', 9.3), px={'O': [(43, 18), (42, 19), (42, 20)]}),
    redfin_pickerel=dict(ped=8, line=('O', 'k', 'jR'), finc='r',
        top=[(9, 6.4), (12, 5.6), (14, 5.2)], bot=[(9, 10), (13, 11), (17, 11.4), (22, 11.4)],
        fins=[R(9, 13, c='G', out='oO'), R(9, 12.4, belly=1), R(14.4, 17, belly=1), R(18.4, 21, belly=1)],
        tail=dict(wide=1), ramp=[(.2, 'o'), (.4, 'G'), (.64, 'g'), (.78, 'y'), (1, 'c')], scallop=0,
        marks=[('bars', [9.6, 11.2, 12.8, 14.4, 16, 17.6, 19.2], 1.7, 'O', dict(d=(.12, .84), slant=1.2, taper=.3)), ('stripe', '5', .3, 1, dict(gaps=(2, 2), x=(9, 20))), ('fill', 'g', dict(x=(21.6, 28), d=(.36, .6)))],
        gill=20.4, eye=(4, 'i'), mouth=(23.6, 1, 'k', 9.3), px={'O': [(43, 18), (42, 19), (42, 20)]}),
    central_mudminnow=dict(ped=10, line=('1', '1', 'hM'), finc='D',
        top=[(11, 6), (14, 5.4), (17, 5.2)], bot=[(11, 9.6), (13, 10.4), (18, 10.8), (21, 10.6)],
        fins=[R(11, 17, every=2.4), R(12.8, 16, belly=1), R(17, 20, belly=1)],
        tail=dict(kind='round'), ramp=[(.2, 'M'), (.42, 'm'), (.72, 'D'), (1, 'd')],
        marks=[('bars', [12, 13.6, 15.2, 16.8, 18.4], 1.4, 'M', dict(d=(.1, .74), taper=.3)), ('scales', 'h', dict(d=(.3, .74))), ('blots', [(10.3, 7.9, 1.2, 2.4)], '1')],
        gill=19.2, eye=(4, 'i'), mouth=(21.8, 1, 'k'), pec=(18.6, 8.8, 5, 'd')),
)
# Trout, char, grayling, whitefish, salmon
SPECIES.update(
    rainbow_trout=dict(ped=7, line=('o', 'E', '0O'), finc='g',
        top=[(10, 6.4), (13, 5.6), (17, 5), (20, 5)], bot=[(10, 10.6), (13, 11.8), (18, 12.4)],
        fins=[A(10.6, 12.6), R(13.4, 19.4, every=2.8, marks=[('spots', 'O', 3.4, 2)]), R(11.6, 15, belly=1, c='p', ray='q', out='R'), R(16.4, 19.4, belly=1, c='p', ray='q', out='R')],
        tail=dict(marks=[('spots', 'O', 3.4, 3)]), ramp=[(.14, 'G'), (.34, 'g'), (.42, 's'), (.58, 'p'), (.78, 'W'), (1, 'w')], scallop=0,
        marks=[('spots', 'O', 3.2, 5, dict(d=(.04, .42), x=(9, 24))), ('stripe', 'q', .5, 1, dict(x=(10, 22), gaps=(5, 2))), ('patch', 'P', 24.4, 8.6, 2, 1.4)],
        gill=22.6, eye=(4, 'i'), mouth=(25, 2, 'E'), pec=(21.6, 11, 7, 'W', .3)),
    brook_trout=dict(ped=8, line=('O', 'k', 'O2'), finc='o',
        top=[(10, 6), (13, 5.4), (17, 5), (20, 5)], bot=[(10, 10), (13, 11), (18, 11.4), (22, 11.2)],
        fins=[A(12, 14), R(14.6, 20, every=2.8, marks=[('spots', '5', 3, 2)]), R(12, 15, belly=1, c='r', ray='j', out='R', lead='w'), R(16, 19, belly=1, c='r', ray='j', out='R', lead='w'), R(20, 23, belly=1, c='r', ray='j', out='R', lead='w')],
        tail=dict(marks=[('spots', '0', 3, 4)]), ramp=[(.22, 'o'), (.52, '0'), (.68, 'G'), (.84, 'a'), (1, 'r')], scallop=0, shade={'r': 'j'},
        marks=[('wavy', 'g', 3, 2, dict(x=(9.4, 23), d=(.06, .4), beat=1.4)), ('spots', 'y', 4, 3, dict(d=(.42, .66), x=(9.4, 22))), ('spots', 'R', 6, 2, dict(d=(.46, .66), x=(10, 21), ring='b'))],
        gill=22, eye=(4, 'i'), mouth=(24.4, 2, 'k', 8), pec=(21.4, 9.8, 6, 'r'),  px={'r': [(12, 19), (13, 19), (12, 20)]}),
    brown_trout=dict(ped=7, line=('1', 'k', 'M1'), finc='m',
        top=[(10, 6.4), (13, 5.6), (17, 5), (20, 5)], bot=[(10, 10.6), (13, 11.6), (18, 12.4)],
        fins=[A(10.6, 12.6, c='r', out='jj'), R(13.4, 19.4, every=2.8, marks=[('spots', '1', 3.2, 2)]), R(11.6, 14.6, belly=1, c='A', out='M'), R(16.4, 19.4, belly=1, c='A', out='M')],
        tail=dict(marks=[('band', 'A', 0, .4)]), ramp=[(.18, 'M'), (.36, 'm'), (.52, 'a'), (.74, 'Y'), (1, 'c')],
        marks=[('spots', '1', 3.6, 4, dict(d=(.08, .56), x=(9, 25), size=1, ring='6')), ('spots', 'R', 6, 7, dict(d=(.4, .68), x=(10, 22), ring='y'))],
        gill=22.6, eye=(4, 'i'), mouth=(24.8, 2, 'k', 8.6), pec=(21.6, 10.6, 7, 'A')),
    lake_trout=dict(ped=8, line=('E', '3', 'E3'), finc='e',
        top=[(10, 6.4), (14, 5.4), (18, 5), (21, 5)], bot=[(10, 10.4), (13, 11.8), (18, 12.8), (22, 12.4)],
        fins=[A(11.6, 13.6), R(14.4, 20, every=2.8, marks=[('spots', 'c', 3.4, 2)]), R(11.6, 15, belly=1, lead='w'), R(18.4, 21.6, belly=1, lead='w')],
        tail=dict(wide=1, marks=[('spots', 'c', 3.6, 2)]), ramp=[(.18, 'E'), (.44, 'e'), (.62, '8'), (.76, 's'), (1, 'W')], scallop=0,
        marks=[('spots', 'c', 3.4, 5, dict(d=(.04, .74), x=(8.6, 22.4), size=1)), ('spots', '7', 5, 9, dict(d=(.1, .6), x=(9, 27), size=2)), ('spots', 'c', 3.4, 3, dict(d=(.05, .4), x=(24, 29)))],
        gill=23.4, eye=(4, 'i'), mouth=(26.6, 2, '3', 8.7), pec=(22.4, 10.8, 7, 'S')),
    cutthroat_trout=dict(ped=8, line=('O', 'k', 'oO'), finc='g',
        top=[(10, 6.4), (14, 5.5), (18, 5), (20, 5)], bot=[(10, 10.6), (13, 11.6), (18, 12.4), (21, 12)],
        fins=[A(11.6, 13.6), R(14.4, 20, every=2.8, marks=[('spots', 'O', 3, 2)]), R(12, 15.4, belly=1, c='a', out='A'), R(17.4, 20.6, belly=1, c='a', out='A')],
        tail=dict(marks=[('spots', 'O', 2.8, 4)]), ramp=[(.16, 'G'), (.34, 'g'), (.46, 'd'), (.72, 'y'), (1, 'c')],
        marks=[('spots', 'O', 2.7, 5, dict(d=(.04, .66), x=(9, 14.6))), ('spots', 'O', 3.4, 5, dict(d=(.04, .42), x=(14.8, 24))), ('patch', 'p', 24.2, 8.8, 4, 2.2)],
        gill=22.8, eye=(4, 'i'), mouth=(25.4, 2, 'k', 8.4), pec=(21.8, 10.8, 6, 'a'), px={'R': [(48, 20), (49, 20), (50, 20), (51, 20), (47, 21), (48, 21), (49, 21), (50, 21)], '4': [(46, 21)]}),
    golden_trout=dict(ped=9, line=('O', 'k', 'Mm'), finc='a',
        top=[(11, 6), (13, 5.4), (17, 5), (20, 5)], bot=[(11, 9.8), (13, 10.8), (18, 11.2), (21, 11)],
        fins=[A(12, 13.8), R(13.8, 19, every=2.6, lead='w', marks=[('spots', 'O', 3, 1)]), R(12, 15, belly=1, c='r', ray='j', out='R', lead='w'), R(16.6, 19, belly=1, c='r', ray='j', out='R', lead='w')],
        tail=dict(marks=[('spots', 'O', 3, 4)]), ramp=[(.16, 'o'), (.3, 'G'), (.42, 'Y'), (.48, 'a'), (.62, 'r'), (.76, 'Y'), (1, 'r')], scallop=0, shade={'r': 'j'},
        marks=[('blots', [(x, 7.9, 1.5, 2.6) for x in (12, 13.9, 15.8, 17.7, 19.6)], '8'), ('blots', [(x, 7.9, .7, 2) for x in (12, 13.9, 15.8, 17.7, 19.6)], 'e'), ('spots', '2', 3, 5, dict(d=(.04, .3), x=(10, 16))), ('spots', '2', 2.8, 2, dict(d=(.2, .6), x=(10, 11.6)))],
        gill=21.4, eye=(4, 'y'), mouth=(23.6, 2, 'k', 8), pec=(20.6, 9.8, 6, 'a'), px={'j': [(45, 18), (46, 18), (45, 17)], 'y': [(47, 13), (48, 14)]}),
    gila_trout=dict(ped=9, line=('M', '1', 'Mm'), finc='a',
        top=[(11, 6), (13, 5.4), (17, 5), (20, 5)], bot=[(11, 9.8), (13, 10.8), (18, 11.4), (21, 11.2)],
        fins=[A(12, 13.8), R(13.8, 19, every=2.6, rim='c', marks=[('spots', 'M', 2.8, 1)]), R(12, 15, belly=1, rim='c'), R(16.6, 19, belly=1, rim='c')],
        tail=dict(marks=[('spots', 'M', 2.8, 4)]), ramp=[(.16, 'A'), (.34, 'a'), (.52, 'Y'), (.74, 'y'), (1, 'c')],
        marks=[('spots', '1', 2.4, 5, dict(d=(.02, .5), x=(10, 24))), ('stripe', '9', .56, 1, dict(x=(11, 21), gaps=(6, 1))), ('patch', '6', 22.4, 8.4, 3, 2)],
        gill=21.4, eye=(4, 'i'), mouth=(23.6, 2, 'M', 8), pec=(20.6, 10, 6, 'a'), px={'Y': [(46, 19), (47, 19), (45, 20), (46, 20)]}),
    bull_trout=dict(ped=7, line=('O', 'k', 'oO'), finc='G',
        top=[(10, 6.4), (14, 5.2), (18, 5), (21, 5)], bot=[(10, 10.8), (13, 11.8), (18, 12.4), (22, 12.2)],
        fins=[A(11.4, 13.4), R(14.4, 20, every=2.8), R(12, 15.4, belly=1, lead='w'), R(18, 21.4, belly=1, lead='w')],
        tail=dict(notch=4), ramp=[(.18, 'o'), (.54, 'G'), (.7, 'g'), (.8, 'c'), (1, 'w')], scallop=0,
        marks=[('spots', 'y', 3.8, 5, dict(d=(.04, .42), x=(9, 23))), ('spots', 'p', 4, 2, dict(d=(.42, .72), x=(9, 23))), ('sheen', .28, 'g', dict(x=(24, 28)))],
        gill=22.8, eye=(4, 'i'), mouth=(25.2, 3, 'k', 8.6), pec=(22, 10.6, 7, 'g')),
    dolly_varden=dict(ped=8, line=('O', 'k', 'O2'), finc='o',
        top=[(10, 6.4), (14, 5.4), (18, 5), (21, 5)], bot=[(10, 10.8), (13, 11.8), (18, 12.4), (21, 12.2)],
        fins=[A(11.6, 13.6), R(14.4, 20, every=2.8), R(12, 15.4, belly=1, c='a', ray='A', out='m', lead='w'), R(17.4, 20.6, belly=1, c='a', ray='A', out='m', lead='w')],
        tail=dict(notch=5, c='G', out='oO'), ramp=[(.28, 'o'), (.52, '0'), (.68, 'G'), (.76, 'g'), (.88, 'c'), (1, 'w')], scallop=0,
        marks=[('spots', 'P', 3.8, 4, dict(d=(.05, .74), x=(9, 23), size=2))],
        gill=22.8, eye=(4, 'i'), mouth=(25.2, 2, 'k', 8.6), pec=(22, 10.6, 6, 'a')),
    arctic_char=dict(ped=7, line=('O', 'k', 'O2'), finc='o',
        top=[(10, 6.2), (13, 5.4), (17, 5), (20, 5)], bot=[(10, 10.6), (13, 11.8), (18, 12.4), (21, 12.2)],
        fins=[A(11, 13), R(13.4, 19.4, every=2.8), R(11.6, 14.6, belly=1, c='R', ray='4', out='4', lead='w'), R(17, 20, belly=1, c='R', ray='4', out='4', lead='w')],
        tail=dict(notch=4), ramp=[(.2, 'O'), (.36, 'o'), (.48, 'G'), (.58, 'a'), (.8, 'r'), (1, 'R')], scallop=0,
        marks=[('spots', 'c', 4.4, 5, dict(d=(.08, .46), x=(9, 22), size=1)), ('spots', 'p', 3.6, 3, dict(d=(.48, .8), x=(10, 21.6))), ('fill', 'G', dict(x=(23, 28), d=(.38, .56)))],
        gill=22.6, eye=(4, 'i'), mouth=(24.8, 2, 'k', 8.5), pec=(21.6, 10.4, 6, 'R', .3)),
    arctic_grayling=dict(ped=9, line=('K', '3', 'E3'), finc='E',
        top=[(11, 6.8), (14, 6.2), (18, 5.8), (22, 6)], bot=[(11, 10.4), (13, 11.8), (17, 12.4), (21, 12)],
        fins=[A(10.8, 12.4), L(12, 22.6, n=8, lean=1.6, ray='e', c='E', out='RR', name='sail', round=5, marks=[('band', 'r', .8, 1), ('band', 'u', .5, .6)]), R(12, 15, belly=1, c='S', ray='8'), R(17, 20, belly=1, c='p', ray='P', out='U')],
        tail=dict(wide=1, c='e'), ramp=[(.2, 'E'), (.32, 'u'), (.5, '8'), (.62, 'S'), (.76, 's'), (1, 'W')], scallop=.8, shade={'u': 'U'},
        marks=[('scales', dict(d=(.34, .8), x=(10, 21), step=4)), ('spots', 'k', 2.8, 4, dict(d=(.3, .66), x=(18.4, 23))), ('sheen', .28, 'q', dict(x=(11, 21), dash=3))],
        gill=23.2, eye=(4, 'i', 49, 17), mouth=(26.4, 1, '3', 9.2), pec=(22.2, 10.4, 6, 'S'),
        px={'T': [(26, 9), (30, 8), (34, 8), (38, 9), (28, 6), (32, 5), (36, 5), (40, 7), (41, 10)]}),
    lake_whitefish=dict(ped=8, line=('o', '3', 'eE'), finc='S',
        top=[(10, 7.4), (13, 6.4), (17, 5), (20, 5)], bot=[(10, 11), (12, 12.4), (17, 13.4), (20, 13)],
        fins=[A(11.4, 13.4), R(14.2, 19.8, every=2.6), R(11, 14, belly=1), R(17, 20, belly=1)],
        tail=dict(wide=1, c='e', notch=6), ramp=[(.12, 'G'), (.26, 'g'), (.4, 's'), (.7, 'W'), (1, 'w')],
        marks=[('mesh', 'S', dict(d=(.24, .7), x=(10, 23.4), step=4, drop=3)), ('lateral', '8', dict(at=.44, arch=.06))],
        gill=24, eye=(4, 'i'), mouth=(26.6, 1, '3', 9.8), pec=(23.2, 11, 6, 's')),
    mountain_whitefish=dict(ped=8, line=('M', '3', 'mM'), finc='D',
        top=[(10, 6.4), (13, 5.4), (17, 5), (20, 5)], bot=[(10, 9.8), (12, 11), (17, 11.4), (20, 11)],
        fins=[A(11.4, 13.4), R(14.2, 20, every=2.6), R(11.8, 14.6, belly=1, out='h'), R(17.4, 20.6, belly=1, out='h')],
        tail=dict(wide=1), ramp=[(.17, 'm'), (.32, 'h'), (.44, 'D'), (.54, 'd'), (.72, 's'), (1, 'w')],
        marks=[('mesh', 'h', dict(d=(.18, .5), step=4, drop=3)), ('scales', 'S', dict(d=(.54, .74), step=4))],
        gill=22.4, eye=(4, 'i'), mouth=(26, 1, '3', 8.8), pec=(21.8, 9.6, 6, 'd')),
    cisco=dict(ped=9, line=('f', '3', 'eE'), finc='S',
        top=[(11, 6.6), (14, 6.2), (17, 6), (19, 6)], bot=[(11, 9.8), (13, 10.8), (17, 11.2), (20, 11)],
        fins=[A(11.6, 13.4), R(14.4, 19, every=2.6), R(11.6, 14.6, belly=1), R(17, 20, belly=1)],
        tail=dict(wide=1), ramp=[(.2, 'V'), (.32, 't'), (.44, 'S'), (.58, 's'), (.76, 'W'), (1, 'w')],
        marks=[('scales', dict(d=(.3, .7), step=4)), ('sheen', .42, 'W', dict(x=(12, 22), dash=4))],
        gill=22.4, eye=(4, 'i'), mouth=(25.6, 1, '3', 8.3), pec=(21.6, 9.4, 6, '7'), pec_line='S'),
    chinook_salmon=dict(ped=6, line=('2', 'k', 'O2'), finc='o',
        top=[(10, 5.6), (13, 4.8), (17, 4), (20, 4)], bot=[(10, 11), (13, 12.4), (18, 12.8), (23, 12.4)],
        fins=[A(10.2, 12.6), R(13.8, 20, every=2.8, marks=[('spots', '2', 3, 2)]), R(11, 15, belly=1, c='h', out='M1'), R(17, 20, belly=1, c='h', out='M1')],
        tail=dict(notch=3.6, marks=[('spots', '2', 3, 5)]), ramp=[(.14, 'O'), (.3, 'o'), (.4, '0'), (.68, 'm'), (1, 'h')],
        marks=[('spots', '2', 3.2, 5, dict(d=(.05, .44), x=(9, 25), size=2)), ('scales', dict(d=(.4, .8), step=4)), ('fill', 'G', dict(x=(24, 29), d=(.38, .62))), ('stripe', 'A', .5, 1, dict(gaps=(5, 2), x=(11, 22)))],
        gill=23.2, eye=(4, 'i'), mouth=(25, 3, 'k', 8.9), kype=1, pec=(22.2, 10.8, 7, 'h'), pec_line='M'),
    coho_salmon=dict(ped=6, line=('3', 'k', '3k'), finc='E',
        top=[(10, 6), (13, 5.5), (17, 5), (20, 5)], bot=[(10, 11), (13, 11.8), (18, 12.4), (23, 12.4)],
        fins=[A(10.2, 12.6), R(12.8, 19, every=2.8, marks=[('spots', '3', 3, 2)]), R(11, 14, belly=1, c='U', ray='4'), R(16.4, 19, belly=1, c='U', ray='4')],
        tail=dict(notch=4.4, marks=[('spots', '3', 3, 5)]), ramp=[(.2, 'E'), (.32, 'U'), (.74, 'R'), (.86, '4'), (1, 'U')], shade={'U': '3'},
        marks=[('spots', '3', 3, 5, dict(d=(.04, .34), x=(9, 24))), ('scales', '4', dict(d=(.34, .76), step=4)), ('stripe', 'j', .44, 1, dict(gaps=(6, 2), x=(10, 22))), ('fill', 'V', dict(x=(23.4, 31), d=(.36, .72))), ('fill', 'E', dict(x=(23.4, 31), d=(.72, .9)))],
        gill=23, eye=(4, 'i'), mouth=(25.4, 2, 'k', 9), kype=1, pec=(22, 10.4, 6, 'U'), pec_line='3'),
    sockeye_salmon=dict(ped=6, line=('4', '4', '43'), finc='U',
        top=[(10, 5.4), (13, 4.6), (17, 3.8), (21, 4)], bot=[(10, 11), (13, 12), (18, 12.4), (23, 12.4)],
        fins=[A(10, 12, c='R', out='44'), R(12, 17.4, every=2.8, ray='4'), R(11, 14, belly=1, c='R'), R(16.4, 19, belly=1, c='R')],
        tail=dict(notch=4.4, c='G', out='oO'), ramp=[(.24, 'R'), (.34, 'j'), (.42, 'r'), (.52, 'j'), (.8, 'R'), (1, '4')], shade={'4': '4'},
        marks=[('scales', '4', dict(d=(.1, .8), step=4)), ('fill', 'G', dict(x=(23.4, 31), d=(0, .4))), ('fill', 'g', dict(x=(23.4, 31), d=(.4, .72))), ('fill', 'c', dict(x=(23.4, 31), d=(.72, 1))), ('fill', 'o', dict(x=(23.4, 31), d=(0, .18)))],
        gill=23.2, gillc='4', gill_lit=0, eye=(4, 'i'), mouth=(25.4, 2, 'k', 8.8), kype=1, pec=(22.4, 10.2, 6, 'j'), pec_line='4', px={'O': [(46, 9), (48, 9), (50, 11), (52, 12)]}),
    pink_salmon=dict(ped=7, line=('3', '3', 'E3'), finc='S',
        top=[(10, 6.8), (13, 5.4), (16, 4), (18, 2)], bot=[(10, 10.8), (14, 11.8), (19, 12.4), (24, 12.2)],
        fins=[A(11, 13.2), R(12.6, 17.4, every=2.6, c='S', ray='8', marks=[('spots', 'E', 3, 2)]), R(12, 15, belly=1), R(18, 21, belly=1)],
        tail=dict(notch=4.4, marks=[('spots', 'K', 3, 5)]), ramp=[(.16, 'E'), (.44, 'e'), (.54, '8'), (.7, 'p'), (.84, 'W'), (1, 'w')], scallop=0,
        marks=[('spots', '3', 3.2, 5, dict(d=(.06, .46), x=(11, 24), size=2)), ('stripe', 'q', (.62, .6), 1, dict(x=(11, 22.6), gaps=(6, 2))), ('fill', 'S', dict(x=(24, 31), d=(.48, .64)))],
        gill=23.6, eye=(4, 'i'), mouth=(25.6, 2, '3', 8.8), kype=1, pec=(22.8, 10.6, 6, 's')),
    chum_salmon=dict(ped=6, line=('2', 'k', 'O2'), finc='o',
        top=[(10, 6), (13, 5.4), (17, 5), (20, 5)], bot=[(10, 11), (13, 12), (18, 12.4), (23, 12.4)],
        fins=[A(10.2, 12.6), R(13, 19, every=2.8), R(11, 14, belly=1, lead='w'), R(16.4, 19.6, belly=1, lead='w')],
        tail=dict(notch=4.4), ramp=[(.18, 'O'), (.34, 'o'), (.5, 'G'), (.72, 'g'), (.84, 'D'), (1, 'h')], shade={'h': 'M'},
        marks=[('scales', dict(d=(.2, .74), step=4)), ('bars', [10.6, 13.4, 16.2, 19, 21.4], [3, 3.6, 4, 3.4, 2.6], 'R', dict(d=(.26, .84), taper=.5, slant=-1)), ('bars', [10.6, 13.4, 16.2, 19, 21.4], [2.4, 3, 3, 2.6, 2], 'U', dict(d=(.2, .4), taper=0, slant=-1, uneven=0)), ('stripe', 'O', .56, 1, dict(x=(24, 26)))],
        gill=23, eye=(4, 'i'), mouth=(25.2, 3, 'k', 8.6), kype=1, pec=(22.2, 10.6, 6, 'D'), px={'w': [(50, 20), (53, 19)]}),
    atlantic_salmon=dict(ped=6, line=('E', '3', 'E3'), finc='e',
        top=[(10, 6.2), (13, 5.5), (17, 5), (20, 5)], bot=[(10, 10.8), (13, 12), (18, 12.4), (21, 12.4)],
        fins=[A(10.2, 12.6), R(12.8, 19, every=2.8), R(11, 14.4, belly=1, c='S'), R(17, 20, belly=1, c='S')],
        tail=dict(notch=4.4), ramp=[(.16, 'E'), (.3, 'e'), (.42, 'S'), (.58, 's'), (.78, 'W'), (1, 'w')],
        marks=[('scales', dict(d=(.34, .76), step=4)), *[('dots', 'K', [(x, y), (x + 1, y + 1), (x - 1, y + 1), (x, y + 1), (x, y + 2)]) for x, y in ((23, 12), (30, 13), (37, 12), (42, 15), (34, 16), (26, 16))], ('spots', 'K', 3.4, 7, dict(d=(.08, .3), x=(10, 26)))],
        gill=23, eye=(4, 'i'), mouth=(25.6, 2, '3', 8.6), pec=(22.2, 10.6, 7, 's'), px={'K': [(48, 17), (47, 15)]}),
    inconnu=dict(ped=7, line=('o', '3', 'E3'), finc='S',
        top=[(10, 6), (13, 5.4), (17, 5), (21, 5)], bot=[(10, 10.8), (13, 12), (18, 12.6), (22, 12.4)],
        fins=[A(10.2, 12.4), R(13.6, 20, every=2.8, y=1.2), R(11, 14.4, belly=1), R(17, 20, belly=1)],
        tail=dict(wide=1, c='e', notch=5), ramp=[(.14, 'G'), (.28, 'g'), (.42, 's'), (.7, 'W'), (1, 'w')],
        marks=[('mesh', 'S', dict(d=(.28, .66), x=(9, 22.6), step=4, drop=3)), ('lateral', '8', dict(at=.46, arch=.06)), ('fill', 's', dict(x=(23.4, 30), d=(.36, .5)))],
        gill=23.2, eye=(4, 'i'), mouth=(26, -1, '3', 8.9), pec=(22.4, 10.6, 7, 's'), px={'3': [(60, 16), (59, 17)]}),
)
# Catfish, gars, bowfin, sturgeons, paddlefish, eel, burbot, lamprey
SPECIES.update(
    channel_catfish=dict(ped=8, free=24, snout=27, line=('E', '3', 'E3'), finc='8', scallop=0,
        top=[(8, 6.2), (10, 5.6), (14, 4.9), (18, 4.5), (24, 5.3), (26, 6), (27.6, 7.2)], bot=[(8, 9.8), (11, 11), (17, 12), (21, 12), (24, 11.2), (26, 10.4), (27.6, 9.2)],
        fins=[A(8, 11), R(15.6, 20.8, n=4, cap=.9), L(8, 13.8, belly=1, every=2.6), R(16, 18.6, belly=1), R(20.4, 23, belly=1)],
        tail=dict(wide=.8, flare=.1, c='S', ray='8'), ramp=[(.2, 'e'), (.42, '8'), (.62, 'S'), (.76, 's'), (1, 'w')],
        marks=[('spots', 'E', 5.4, 3, dict(d=(.16, .62), x=(9, 23))), ('lateral', 'e', dict(at=.46, arch=.06))],
        gill=22.4, eye=(4, 'i'), mouth=(25.2, 1, '3', 8.9), pec=(21.8, 10.4, 6, '8'),
        barbels=[([(54, 15), (57, 12), (60, 8)], 'S'), ([(53, 17), (57, 18), (60, 21), (60, 24), (58, 26)], 'S'), ([(50, 21), (50, 24), (48, 27)], 'S')]),
    blue_catfish=dict(ped=8, free=23, snout=27, line=('n', '3', 'n3'), finc='e', scallop=0,
        top=[(8, 6.2), (11, 5.2), (14, 4.4), (18, 3.8), (23.5, 4.8), (25.6, 6), (27.6, 7.6)], bot=[(8, 9.8), (11, 11), (17, 12), (21, 12), (24, 11.2), (26, 10.4), (27.6, 9.2)],
        fins=[A(8.4, 11), R(15.6, 20.6, n=4, cap=.9), L(8, 15.6, belly=1, every=2.4), R(16.4, 19, belly=1), R(20.4, 23, belly=1)],
        tail=dict(wide=.8, flare=.1), ramp=[(.16, 'n'), (.32, 'E'), (.5, 'e'), (.64, '8'), (.78, 's'), (1, 'w')],
        marks=[('sheen', .2, 'B', dict(x=(11, 22), dash=5)), ('lateral', 'E', dict(at=.46, arch=.06))],
        gill=22.4, eye=(3, 'i'), mouth=(25, 1, '3', 8.9), pec=(21.8, 10.4, 6, 'e'),
        barbels=[([(54, 15), (56, 12), (58, 10)], 'S'), ([(53, 17), (57, 18), (60, 21), (60, 23), (58, 26)], 'S'), ([(50, 21), (50, 24), (49, 27)], 'W')]),
    flathead_catfish=dict(ped=7, free=22, snout=28, line=('1', '1', 'M1'), finc='m', scallop=1,
        top=[(8, 6.2), (11, 5.6), (14, 5), (18, 4.8), (23, 5.6), (26, 6.4), (28.6, 7.9)], bot=[(8, 10), (11, 11), (17, 11.2), (22, 11), (23, 11.2), (26, 11.2), (28.6, 10.6)],
        fins=[A(8, 12, marks=[('spots', 'M', 2.8, 2)]), R(13, 18.4, n=4, cap=.8, marks=[('spots', 'M', 3, 2)]), R(8.6, 13.6, belly=1, marks=[('spots', 'M', 3, 1)]), R(14, 16.6, belly=1), R(17.6, 21, belly=1)],
        tail=dict(flare=.3, wide=1.6, notch=2.6, marks=[('spots', 'M', 2.8, 6)]), ramp=[(.16, 'M'), (.4, 'm'), (.66, 'A'), (.8, 'D'), (1, 'y')],
        marks=[('blots', [(9, 7.4, 2, 1.6), (12, 6.6, 2.4, 1.6), (15.6, 6.4, 2.6, 1.6), (19.4, 6.6, 2.4, 1.6), (13.6, 8.4, 2, 1.2), (17.6, 8.3, 2, 1.2)], 'M'), ('spots', 'D', 3.4, 8, dict(d=(.24, .66), x=(8, 22))), ('spots', '1', 3.8, 3, dict(d=(.1, .7), x=(8, 26)))],
        gill=21.4, eye=(3, 'i'), mouth=(23.6, 1, '1', 9), pec=(20.8, 9.6, 6, 'm'),
        barbels=[([(55, 16), (56, 12), (58, 8)], 'A'), ([(52, 21), (50, 24), (49, 27)], 'd'), ([(54, 21), (57, 24), (59, 27)], 'A')]),
    white_catfish=dict(ped=8, free=23, snout=27, line=('E', '3', 'E3'), finc='S', scallop=0,
        top=[(8, 6.2), (11, 5.6), (14, 5), (18, 4.6), (23.5, 5), (26, 6.5), (27.6, 8)], bot=[(8, 9.8), (11, 10.8), (17, 11.2), (21, 11.2), (23, 11.2), (26, 10.4), (27.6, 9.2)],
        fins=[A(9, 12, c='e'), R(14.4, 19.4, n=4, cap=.9, c='e'), L(10, 14.6, belly=1, every=2.6), R(15.4, 18, belly=1), R(19, 22, belly=1)],
        tail=dict(wide=1.2, flare=.2, c='e'), ramp=[(.18, 'E'), (.32, 'e'), (.42, '8'), (.52, 'S'), (.6, 's'), (1, 'w')],
        marks=[('patch', 'W', 24.6, 9, 4, 1.4), ('stripe', '8', .38, 1, dict(gaps=(4, 3), x=(9, 21)))],
        gill=21.6, eye=(4, 'i'), mouth=(24.8, 2, '3', 8.7), pec=(21, 10, 6, 'S'),
        barbels=[([(53, 15), (54, 11), (55, 8)], 'S'), ([(52, 17), (57, 18), (59, 21), (58, 24)], 'S'), ([(48, 21), (50, 24), (51, 27)], 'w')]),
    brown_bullhead=dict(ped=8, free=21, snout=26, line=('1', '1', 'M1'), finc='m', scallop=1,
        top=[(8, 6.4), (11, 5.6), (14, 5), (18, 4.8), (22.5, 5.2), (25, 6.4), (26.6, 7.8)], bot=[(8, 10), (11, 11), (17, 11.2), (21, 11.2), (22.5, 11.2), (25, 10.4), (26.6, 9)],
        fins=[A(9.4, 12), R(13.4, 18.4, n=4, cap=.9), L(9, 13.8, belly=1, every=2.6), R(14.6, 17, belly=1), R(18, 21, belly=1)],
        tail=dict(flare=.3, wide=1.5, notch=5), ramp=[(.18, 'M'), (.42, 'm'), (.54, 'h'), (.72, 'D'), (1, 'c')],
        marks=[('blots', [(10, 7.4, 1.6, 1.8), (12.8, 7.2, 2, 2.2), (15.6, 7, 2, 2.2), (18.6, 7.2, 1.8, 2), (11.6, 9, 1.4, 1), (14.4, 9.1, 1.6, 1), (17.4, 9.1, 1.6, 1)], 'M')],
        gill=20.8, eye=(4, 'i'), mouth=(24, 1, '1', 8.8), pec=(20.2, 9.8, 6, 'm'),
        barbels=[([(51, 15), (52, 11), (54, 8)], 'm'), ([(51, 17), (55, 18), (57, 21), (56, 24)], 'm'), ([(47, 21), (48, 24), (49, 27)], 'M')]),
    yellow_bullhead=dict(ped=8, free=21, snout=26, line=('O', 'k', 'oO'), finc='G', scallop=0,
        top=[(8, 6.4), (11, 5.6), (14, 5), (18, 4.8), (22.5, 5.2), (25, 6.4), (26.6, 7.8)], bot=[(8, 10), (11, 11), (17, 11.2), (21, 11.2), (22.5, 11.2), (25, 10.4), (26.6, 9)],
        fins=[A(9.4, 12), R(13.4, 18.4, n=4, cap=.9), L(9, 14.4, belly=1, every=2.4), R(15, 17.4, belly=1), R(18, 21, belly=1)],
        tail=dict(kind='round'), ramp=[(.2, 'o'), (.42, 'G'), (.56, 'g'), (.72, 'i'), (1, 'y')],
        marks=[('sheen', .26, '0', dict(dash=4)), ('stripe', 'Y', .68, 1, dict(gaps=(6, 1), x=(9, 21)))],
        gill=20.8, eye=(4, 'i'), mouth=(24, 1, 'k', 8.8), pec=(20.2, 9.8, 6, 'G'),
        barbels=[([(51, 15), (52, 11), (54, 8)], 'g'), ([(51, 17), (55, 18), (57, 21), (56, 24)], 'g'), ([(47, 21), (49, 24), (50, 27)], 'w'), ([(50, 20), (52, 22), (53, 24)], 'w')]),
    black_bullhead=dict(ped=8, free=21, snout=26, line=('2', 'k', '2k'), finc='O', scallop=0,
        top=[(8, 6.4), (11, 5.6), (14, 5), (18, 4.8), (22.5, 5.2), (25, 6.4), (26.6, 7.8)], bot=[(8, 10), (11, 11), (17, 11.2), (21, 11.2), (22.5, 11.2), (25, 10.4), (26.6, 9)],
        fins=[A(9.4, 12), R(13.4, 18.4, n=4, cap=.9), L(9, 13.8, belly=1, every=2.4), R(14.6, 17, belly=1), R(18, 21, belly=1)],
        tail=dict(flare=.3, wide=1.7, notch=4.4), ramp=[(.22, 'O'), (.5, 'o'), (.66, 'G'), (.76, 'i'), (1, 'y')],
        marks=[('bars', [8.5], 2, 'd', dict(d=(.1, .9), taper=0)), ('sheen', .3, '0', dict(x=(10, 24), dash=4))],
        gill=20.8, eye=(4, 'i'), mouth=(24, 1, 'k', 8.8), pec=(20.2, 9.8, 6, 'O'),
        barbels=[([(51, 15), (52, 11), (54, 8)], 'o'), ([(51, 17), (55, 18), (57, 21), (56, 24)], 'o'), ([(47, 21), (48, 24), (49, 27)], 'o')]),
    stonecat=dict(ped=9, free=18, snout=23, line=('O', 'k', 'oO'), finc='G', scallop=0,
        top=[(9.4, 5.6), (12, 5.4), (15, 5.2), (19, 5), (20, 5.8), (22, 6.5), (23.8, 7.6)], bot=[(9.4, 9.8), (13, 10), (18, 10.2), (21, 10), (19.6, 10), (22, 9.6), (23.8, 8.6)],
        fins=[L(9, 12.6, c='o', name='ridge', every=9), R(13.4, 17.6, n=4, cap=.8), L(10, 13.4, belly=1), R(14, 16, belly=1), R(17, 19.4, belly=1)],
        tail=dict(kind='round'), ramp=[(.28, 'o'), (.46, 'G'), (.56, 'h'), (.7, 'D'), (1, 'c')],
        marks=[('patch', 'd', 13.4, 5.9, 2.4, 1), ('sheen', .3, '0', dict(dash=4))],
        gill=18.6, eye=(3, 'i'), mouth=(21.6, 1, 'k', 8), pec=(18, 8.8, 5, 'G'),
        barbels=[([(46, 13), (47, 10), (48, 8)], 'g'), ([(47, 16), (50, 18), (50, 21), (48, 22)], 'g'), ([(42, 19), (44, 21), (43, 23)], 'g')], px={'d': [(15, 9), (16, 9), (14, 10), (15, 10), (14, 20), (15, 20), (15, 21), (16, 21)]}),
    tadpole_madtom=dict(ped=10, free=18, snout=23, line=('1', '1', 'M1'), finc='m', scallop=0,
        top=[(10, 7), (13, 6), (16, 5.6), (18, 5.6), (19, 5.6), (21.4, 6.4), (23.6, 7.8)], bot=[(10, 9.4), (13, 10.6), (17, 11), (20, 10.8), (20, 10.8), (22, 10), (23.6, 8.8)],
        fins=[R(13, 17.4, n=4, cap=.6), L(9.6, 13, name='ridge', every=9), R(12, 15.4, belly=1), R(17, 19.4, belly=1)],
        tail=dict(kind='round', flare=0), ramp=[(.24, 'M'), (.5, 'm'), (.66, '6'), (.8, 'D'), (1, 'd')],
        marks=[('stripe', 'M', .5, 1, dict(x=(9, 18.6))), ('rows', 'M', [.32], 4, dict(x=(11, 18)))],
        gill=17.8, eye=(3, 'i'), mouth=(20.6, 1, '1', 8.6), pec=(17.2, 9.4, 5, 'm'),
        barbels=[([(43, 15), (44, 11), (45, 8)], '6'), ([(43, 17), (47, 18), (49, 20), (49, 22)], '6'), ([(40, 21), (41, 24)], '6')]),
    brindled_madtom=dict(ped=10, free=18, snout=23, line=('1', '1', 'h1'), finc='d', scallop=1,
        top=[(10, 6), (13, 5.6), (16, 5.2), (18, 5.2), (19.6, 5.5), (21.6, 6.2), (23.6, 7.6)], bot=[(10, 9.8), (13, 10.2), (17, 10.4), (20, 10), (20, 10.2), (22, 9.8), (23.6, 8.6)],
        fins=[A(11, 13.6, c='D'), R(14, 18, n=4, cap=.6, marks=[('band', 'M', .5, 1)]), R(12, 14.6, belly=1), R(16, 18.6, belly=1)],
        tail=dict(kind='round', marks=[('band', 'M', .2, .4), ('band', 'm', .6, .76)]), ramp=[(.2, 'h'), (.6, 'D'), (.76, 'd'), (1, 'c')],
        marks=[('bars', [11.4, 14.8, 18], [3, 4, 3], 'M', dict(d=(0, .66), taper=.6, slant=-1)), ('spots', 'm', 2.8, 3, dict(d=(.2, .7), x=(10, 21)))],
        gill=17.8, eye=(3, 'i'), mouth=(20.8, 1, '1', 8), pec=(17.2, 8.8, 5, 'd'),
        barbels=[([(43, 13), (45, 10), (46, 8)], 'D'), ([(43, 16), (47, 17), (48, 19), (47, 21)], 'D'), ([(41, 19), (44, 21), (46, 23)], 'D')]),
    longnose_gar=dict(ped=6, line=('O', 'k', 'O2'), finc='G', scallop=.6, smooth=6,
        top=[(6, 5.6), (9, 5.2), (11, 5)], bot=[(6, 10), (9, 10.6), (17, 11)],
        fins=[R(8, 12, n=4), R(8, 12, belly=1, n=4), R(15.4, 19, belly=1)],
        tail=dict(kind='round'), ramp=[(.25, 'o'), (.5, 'G'), (.74, 'g'), (1, 'c')],
        marks=[('mesh', dict(d=(.06, .74), x=(6, 18), step=4, drop=2)), ('spots', 'O', 5, 4, dict(d=(.3, .66), x=(6, 14)))], gill=18.8, eye=(4, 'i'), mouth=(20.4, 0, 'k', 8.5), px={'w': [(46, 17), (49, 17), (52, 17), (55, 17), (58, 17)]}),
    spotted_gar=dict(ped=6, line=('O', 'k', 'O2'), finc='g', scallop=.6, smooth=6,
        top=[(6, 5.6), (9, 5.2), (11, 5)], bot=[(6, 10), (9, 10.6), (17, 11)],
        fins=[R(8, 12, n=4, marks=[('spots', 'O', 2.6, 2)]), R(8, 12, belly=1, n=4, marks=[('spots', 'O', 2.6, 1)]), R(15.4, 19, belly=1)],
        tail=dict(kind='round', marks=[('spots', 'O', 3, 4)]), ramp=[(.2, 'o'), (.42, 'G'), (.74, 'g'), (1, 'c')],
        marks=[('mesh', dict(d=(.1, .7), x=(6, 18), step=4, drop=2)), ('spots', 'O', 3.8, 4, dict(d=(.06, .72), x=(6, 18.6), size=3)), ('spots', 'O', 2.8, 6, dict(d=(0, .5), x=(18.6, 29)))], gill=19.2, eye=(4, 'i'), mouth=(22, 0, 'k', 8.6), px={'w': [(48, 18), (51, 18), (54, 18), (57, 18)]}),
    shortnose_gar=dict(ped=6, line=('O', 'k', 'hM'), finc='D', scallop=.6, smooth=6,
        top=[(6, 5.6), (9, 5.2), (11, 5)], bot=[(6, 10), (9, 10.6), (17, 11)],
        fins=[R(8, 12, n=4), R(8, 12, belly=1, n=4), R(15.4, 19, belly=1)],
        tail=dict(kind='round', marks=[('spots', 'h', 3.4, 4)]), ramp=[(.22, 'o'), (.34, 'h'), (.54, 'D'), (.74, 'd'), (1, 'c')],
        marks=[('mesh', dict(d=(.08, .74), x=(6, 20), step=4, drop=2))], gill=20.8, eye=(4, 'i'), mouth=(23.4, 0, 'k', 8.6), px={'w': [(51, 18), (54, 18), (57, 18)]}),
    alligator_gar=dict(ped=6, line=('2', 'k', 'O2'), finc='G', scallop=.6, smooth=7,
        top=[(6, 5.2), (9, 4.7), (12, 4.2)], bot=[(6, 10.2), (9, 10.8), (18, 11.2)],
        fins=[R(9, 13, n=4, marks=[('spots', 'O', 3, 2)]), R(9, 13, belly=1, n=4, marks=[('spots', 'O', 3, 3)]), R(17.4, 21, belly=1)],
        tail=dict(kind='round', marks=[('spots', 'O', 3.4, 4)]), ramp=[(.18, 'O'), (.38, 'o'), (.56, 'G'), (.74, 'g'), (1, 'c')],
        marks=[('mesh', '2', dict(d=(.06, .4), x=(6, 21), step=4, drop=2)), ('mesh', 'o', dict(d=(.4, .74), x=(6, 21), step=4, drop=2)), ('sheen', .3, 'g', dict(x=(8, 20), dash=2)), ('fill', 'G', dict(x=(24.6, 31), d=(.36, .56)))],
        gill=21.4, eye=(4, 'r'), mouth=(23.4, 0, 'k', 8.7), px={'w': [(48, 18), (50, 18), (52, 18), (54, 18), (56, 18), (58, 18), (59, 18), (59, 19), (56, 19)], '2': [(59, 14), (57, 13)]}),
    florida_gar=dict(ped=6, line=('M', 'k', 'hM'), finc='d', scallop=.6, smooth=6,
        top=[(6, 5.6), (9, 5.2), (11, 5)], bot=[(6, 10), (9, 10.6), (17, 11)],
        fins=[R(8, 12, n=4, marks=[('spots', 'M', 2.6, 2)]), R(8, 12, belly=1, n=4, marks=[('spots', 'M', 2.6, 1)]), R(15.4, 19, belly=1)],
        tail=dict(kind='round', marks=[('spots', 'M', 3, 4)]), ramp=[(.2, 'h'), (.42, 'D'), (.74, 'd'), (1, 'c')],
        marks=[('mesh', 'D', dict(d=(.1, .74), x=(6, 20), step=4, drop=2)), ('spots', 'M', 4, 6, dict(d=(.04, .72), x=(6, 21), size=3)), ('spots', 'M', 3, 6, dict(d=(0, .5), x=(24, 29), size=2))], gill=20.8, eye=(4, 'i'), mouth=(23.4, 0, 'k', 8.6), px={'w': [(51, 18), (54, 18), (57, 18)]}),
    bowfin=dict(ped=7, line=('O', 'k', 'O2'), finc='G', scallop=1,
        top=[(7, 5), (11, 4.6), (16, 4.4), (21, 4.6)], bot=[(7, 9.8), (11, 10.6), (17, 11), (24, 10.6)],
        fins=[L(7.4, 21, every=2.2, marks=[('band', 'o', .4, .6)]), R(8.6, 12, belly=1), R(15.4, 18, belly=1), R(21, 25, belly=1)],
        tail=dict(kind='round', marks=[('band', 'o', .5, .62), ('band', 'o', .8, .9)]), ramp=[(.2, 'O'), (.42, 'o'), (.62, 'G'), (.76, 'g'), (1, 'c')],
        marks=[('mesh', 'O', dict(d=(.16, .66), step=4, drop=3)), ('stripe', 'O', .36, 1, dict(x=(24, 26))), ('stripe', 'O', .5, 1, dict(x=(21.6, 24)))],
        gill=21.6, eye=(4, 'i'), mouth=(23.6, 1, 'k', 8.3), pec=(21, 8.8, 6, 'g'),
        px={'a': [(11, 11), (12, 11), (10, 12), (13, 12), (10, 13), (13, 13), (11, 14), (12, 14)], 'k': [(11, 12), (12, 12), (11, 13), (12, 13)], 'O': [(56, 14)]}),
    lake_sturgeon=dict(ped=7, line=('O', 'k', 'O2'), finc='G', scallop=0,
        top=[(7, 6.7), (10, 6.2)], bot=[(7, 9.2), (10, 10.4), (14, 10.8), (20, 10.8)],
        fins=[R(8, 11.4, n=4), R(8.6, 12, belly=1), R(13, 15.4, belly=1), R(17.8, 23, belly=1)],
        tail=dict(wide=.5, xtop=.8, notch=4), ramp=[(.2, '0'), (.5, 'G'), (.76, 'g'), (1, 'c')],
        marks=[('scutes', [12.6, 14.2, 15.8, 17.4, 19, 20.6, 22.2], '5', 'o', dict(at=.02)), ('scutes', [8.5, 10, 11.5, 13, 14.5, 16, 17.5, 19, 20.5], '5', 'o', dict(at=.5)), ('sheen', .3, 'g', dict(x=(23, 29))), ('scutes', [13.4, 15.4, 17.4], 'c', 'D', dict(at=.78))],
        gill=22.6, eye=(4, 'i'), lips=(25.5, 3, 'd'), barbels=[([(53, 20), (53, 23)], 'g'), ([(55, 20), (55, 22)], 'g')], px={'O': [(57, 15), (56, 15)]}),
    shovelnose_sturgeon=dict(ped=9, line=('M', '1', 'hM'), finc='D', scallop=0, smooth=7,
        top=[(9, 7.6), (12, 6.4), (15, 5.4)], bot=[(9, 9.4), (13, 9.9), (20, 10)],
        fins=[R(13, 15, belly=1), R(17, 18.6, belly=1), R(20, 23, belly=1), R(10, 12.4, y=5.6, n=3)],
        tail=dict(wide=.6, top=5.4, xtop=4.8, low=12, notch=6.6), ramp=[(.22, 'm'), (.4, 'h'), (.6, 'D'), (.76, 'd'), (1, 'c')],
        marks=[('scutes', [14, 15.5, 17, 18.5, 20, 21.5], 'd', 'M', dict(at=.02)), ('scutes', [10.5, 12, 13.5, 15, 16.5, 18, 19.5], 'c', 'h', dict(at=.5)), ('fill', 'm', dict(x=(24, 31), d=(0, .3))), ('fill', 'D', dict(x=(24, 31), d=(.3, .6)))],
        gill=21.4, eye=(3, 'i'), lips=(24.6, 3, 'd'), barbels=[([(10, 11), (8, 9), (6, 8), (2, 6)], 'D'), ([(52, 20), (52, 23)], 'D'), ([(54, 20), (54, 22)], 'D')], px={'M': [(56, 16), (57, 16), (54, 16)]}),
    white_sturgeon=dict(ped=7, line=('E', '3', 'E3'), finc='e', scallop=0,
        top=[(7, 6.7), (10, 5.8), (13, 4.6)], bot=[(7, 9.2), (10, 10.2), (14, 10.6), (20, 10.8)],
        fins=[R(8, 12, n=4), R(9, 12.4, belly=1), R(14, 16, belly=1), R(19, 24, belly=1)],
        tail=dict(wide=.5, xtop=.8, notch=3.6), ramp=[(.2, 'E'), (.44, 'e'), (.56, '8'), (.7, 'S'), (.78, 's'), (1, 'w')],
        marks=[('scutes', [13.2, 14.8, 16.4, 18, 19.6, 21.2, 22.8], 'w', 'K', dict(at=.02)), ('scutes', [8.6, 10.2, 11.8, 13.4, 15, 16.6, 18.2, 19.8, 21.4], 'w', 'E', dict(at=.5)), ('sheen', .3, '8', dict(x=(24, 30)))],
        gill=23.2, eye=(4, 'i'), lips=(26.6, 3, 's'), barbels=[([(55, 20), (55, 23)], 'S'), ([(57, 20), (57, 22)], 'S')], px={'E': [(59, 15), (58, 15)]}),
    paddlefish=dict(ped=8, line=('E', '3', 'E3'), finc='e', scallop=0, smooth=6,
        top=[(8, 6.8), (10, 5.9)], bot=[(8, 9.8), (11, 10.8), (16, 11.4), (20, 11)],
        fins=[R(7.4, 12, n=4), R(8, 12.4, belly=1), R(13, 15, belly=1), R(16, 18.4, belly=1)],
        tail=dict(wide=.6, xtop=.8, notch=4), ramp=[(.22, 'E'), (.44, 'e'), (.6, '8'), (.72, 'S'), (.82, 's'), (1, 'w')],
        marks=[('spots', '3', 3.4, 4, dict(d=(.06, .5), x=(9, 19))), ('fill', 'E', dict(x=(21, 31), d=(0, .22))), ('fill', 'e', dict(x=(21, 31), d=(.22, .5))), ('fill', '8', dict(x=(21, 31), d=(.5, .72))), ('fill', 'S', dict(x=(21, 31), d=(.72, 1))), ('sheen', .4, 'S', dict(x=(22, 30), dash=4)), ('rows', '3', [.6], 3, dict(x=(22, 30)))],
        gill=14.6, gill_d=(.4, .8), gill_lit=0, eye=(3, 'i', 37, 15),
        px={'3': [(34, 18), (35, 19), (36, 19), (37, 19), (38, 19), (39, 19), (40, 19), (41, 19), (33, 17)], 's': [(28, 18), (27, 19), (26, 19), (25, 20)], 'E': [(29, 17), (28, 19), (27, 20), (26, 20), (25, 21), (24, 21)]}),
    american_eel=dict(ped=2, line=('O', 'k', 'oO'), finc='G', scallop=0, smooth=8, top=[(2.1, 8.6)], bot=[(2.1, 9.6)], fins=[], tail=dict(kind='none'), blunt=.5,
        ramp=[(.2, 'o'), (.42, 'G'), (.6, 'g'), (.7, 'i'), (1, 'y')],
        marks=[('sheen', .3, '5', dict(x=(5, 25), dash=3)), ('fill', 'o', dict(x=(22, 31), d=(0, .3))), ('stripe', 'O', .16, 1, dict(x=(4, 21), gaps=(3, 1)))],
        gill=24.6, eye=(3, 'i'), mouth=(28.4, 1, 'k', 8.1), pec=(24, 8, 6, 'G', .1)),
    burbot=dict(ped=6, line=('1', '1', 'M1'), finc='D', scallop=0,
        top=[(6, 5), (10, 5), (16, 4.9), (23, 4.8)], bot=[(6, 9.4), (10, 9.8), (16, 10.4), (22, 10.6)],
        fins=[L(18.4, 22, marks=[('spots', 'M', 2.6, 2)]), L(6.6, 17.8, every=2.2, y=4, marks=[('spots', 'M', 2.8, 3)]), L(6.6, 18, belly=1, every=2.2, marks=[('spots', 'm', 3, 3)]), R(20, 23, belly=1)],
        tail=dict(kind='round', marks=[('spots', 'M', 2.8, 4)]), ramp=[(.2, 'M'), (.44, 'm'), (.64, 'h'), (.8, 'D'), (1, 'c')],
        marks=[('spots', 'D', 2.8, 5, dict(d=(.06, .6), x=(6, 28), size=2)), ('spots', '1', 3.4, 2, dict(d=(.08, .7), x=(6, 26), size=2)), ('spots', 'M', 3, 9, dict(d=(.4, .76), x=(6, 23)))],
        gill=22.4, eye=(3, 'i'), mouth=(25, 1, '1', 8.2), pec=(21.6, 8.6, 6, 'D'), barbels=[([(52, 20), (54, 22), (55, 24)], 'D')]),
    american_brook_lamprey=dict(ped=6, line=('M', 'M', 'hM'), finc='d', scallop=0, smooth=8,
        top=[(6, 6.6), (10, 6.2), (13, 6)], bot=[(6, 9.4), (10, 9.8)],
        fins=[L(6.4, 9, every=2.2), L(10, 13.4, every=2.2)],
        tail=dict(kind='round', flare=0), ramp=[(.24, 'h'), (.48, 'D'), (.62, 'd'), (1, 'c')],
        marks=[('rows', 'h', [.4], 4, dict(x=(7, 18), size=(2, 1))), ('rows', 'M', [.5], 2, dict(x=(18.4, 22), stagger=0))],
        gill=22, gill_d=(.9, .8), eye=(3, 'i'), px={'M': [(50, 16), (50, 17), (49, 18)]}),
)
# Carps, shiners, chubs, dace and their kin
SPECIES.update(
    common_carp=dict(ped=8, line=('O', 'k', 'oO'), finc='G', scallop=1,
        top=[(9, 6.2), (11, 5.4), (15, 4.2), (20, 3.9)], bot=[(9, 10.8), (12, 12.3), (18, 12.7), (23, 12.5)],
        fins=[L(9, 21, every=2.2, marks=[('band', 'o', .35, .6)]), R(8, 11.6, belly=1, c='r', ray='j', out='R'), R(15, 19, belly=1, c='r', ray='j', out='R'), R(21, 24.6, belly=1, c='a', out='m')],
        tail=dict(wide=1.2, c='A', out='Mj', ray='m', marks=[]), ramp=[(.17, 'o'), (.32, 'h'), (.46, 'D'), (.6, 'a'), (.84, 'y'), (1, 'c')],
        marks=[('mesh', 'm', dict(d=(.12, .5), x=(8, 23), step=4, drop=3)), ('mesh', 'A', dict(d=(.5, .82), x=(8, 23), step=4, drop=3)), ('patch', 'Y', 25.4, 8.6, 4, 2)],
        gill=23.4, eye=(4, 'i'), mouth=(28, 1, 'k', 9.4), pec=(22.4, 11, 6, 'a'), barbels=[([(58, 20), (59, 23)], 'A'), ([(60, 19), (61, 21)], 'A')],
        px={'r': [(x, y) for x, y in ((5, 23), (6, 22), (7, 22), (6, 23), (7, 21), (8, 21), (9, 21), (5, 24), (6, 24), (8, 20), (9, 20), (10, 19), (10, 20))]}),
    grass_carp=dict(ped=7, line=('O', '3', 'O2'), finc='o', scallop=1,
        top=[(8, 6), (12, 5.2), (18, 5), (24, 5.2)], bot=[(8, 10.4), (12, 11.6), (18, 12), (25, 11.6)],
        fins=[R(15, 20.4, every=2.4), R(10, 13.4, belly=1), R(16, 19.6, belly=1), R(23, 26, belly=1)],
        tail=dict(wide=1.2, flare=.2), ramp=[(.18, 'o'), (.36, 'G'), (.5, 'g'), (.66, 's'), (.82, 'W'), (1, 'w')],
        marks=[('mesh', 'o', dict(d=(.12, .46), x=(7, 24), step=4, drop=3)), ('mesh', 'S', dict(d=(.46, .82), x=(7, 24), step=4, drop=3))],
        gill=24.4, eye=(4, 'i'), mouth=(28, 1, '3', 8.7), pec=(23.6, 10.2, 6, 'G')),
    goldfish=dict(ped=9, short=.2, line=('m', 'M', 'mM'), finc='a', scallop=1,
        top=[(10, 6.8), (12, 5.6), (16, 4.4), (20, 4.4)], bot=[(10, 10.6), (13, 12), (18, 12.4), (22, 12.2)],
        fins=[L(11, 21, every=2.4, marks=[('band', '9', .3, .6)]), R(11, 14, belly=1), R(17, 20.6, belly=1)],
        tail=dict(wide=1.4, flare=.3, marks=[('band', '9', .3, .5)]), ramp=[(.16, 'j'), (.36, 'r'), (.52, '9'), (.7, 'a'), (.84, 'Y'), (1, 'y')],
        marks=[('mesh', 'A', dict(d=(.26, .8), x=(9, 20), step=4, drop=3)), ('sheen', .3, 'Y', dict(x=(11, 20), dash=2))],
        gill=20.8, gillc='j', eye=(4, 'y'), mouth=(24.6, 1, 'M', 8.8), pec=(20.2, 9.8, 6, '9'), pec_line='A'),
    golden_shiner=dict(ped=9, short=.2, line=('O', 'k', 'Mm'), finc='a', scallop=1,
        top=[(10, 6.6), (13, 5.2), (16, 4.2), (20, 4.2)], bot=[(10, 10.4), (13, 12), (18, 12.8), (22, 12.2)],
        fins=[R(14, 19, every=2.4), R(12, 17, belly=1), R(18, 21, belly=1)],
        tail=dict(wide=1.9, flare=.2), ramp=[(.14, 'o'), (.28, 'G'), (.4, 'i'), (.74, 'Y'), (.88, 'y'), (1, 'c')],
        marks=[('mesh', 'i', dict(d=(.24, .84), x=(9, 21), step=4, drop=3)), ('stripe', 'm', (.42, .6, .7, .72, .66, .46), 1, dict(x=(9, 21.4), gaps=(5, 1)))],
        gill=21.4, eye=(4, 'i'), mouth=(24.6, -1, 'k', 8.6), pec=(20.8, 9.4, 6, 'a')),
    common_shiner=dict(ped=9, short=.5, line=('O', '3', 'qR'), finc='p', scallop=1,
        top=[(10, 6), (13, 4.8), (17, 4.2), (20, 4.3)], bot=[(10, 9.6), (13, 10.8), (18, 11), (21, 10.8)],
        fins=[R(14.6, 20, every=2.4), R(12, 15.6, belly=1), R(17, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.16, 'G'), (.28, 'g'), (.42, '8'), (.6, 's'), (.78, 'W'), (1, 'w')],
        marks=[('bars', [11, 13, 15, 17], 1.4, '8', dict(d=(.28, .74), taper=.2)), ('mesh', '8', dict(d=(.2, .72), x=(9, 20), step=4, drop=3)), ('patch', 'e', 22, 5.6, 4, 2), ('patch', 'p', 22.6, 8, 3, 1.6)],
        gill=20.8, eye=(4, 'i'), mouth=(23.8, 1, '3', 8.2), pec=(20.2, 9, 5, 'p'), px={'w': [(43, 9), (46, 10)]}),
    emerald_shiner=dict(ped=10, short=.5, line=('O', '3', '88'), finc='W', scallop=0,
        top=[(11, 6), (14, 5.4), (17, 5), (20, 5.2)], bot=[(11, 8.8), (14, 9.8), (18, 10), (21, 9.6)],
        fins=[R(15, 19, every=2.8, ray='s'), R(14, 17, belly=1, ray='s'), R(18, 20.6, belly=1, ray='s')],
        tail=dict(wide=1, ray='s'), ramp=[(.2, 'G'), (.36, 'g'), (.44, 'l'), (.58, 'v'), (.72, 's'), (1, 'w')],
        marks=[('stripe', 'T', .44, 1, dict(x=(11, 20), gaps=(4, 3)))],
        gill=20, eye=(4, 'W'), eye_low='S', mouth=(22.6, 1, '3', 7.6), pec=(19.4, 8.6, 5, 'W'), pec_line='s'),
    spotfin_shiner=dict(ped=10, short=.5, line=('K', '3', 'iA'), finc='y', scallop=.8,
        top=[(11, 6), (14, 5.3), (18, 5), (20, 5.2)], bot=[(11, 9), (14, 10.2), (18, 10.8), (21, 10.4)],
        fins=[R(14.4, 19.4, every=2.6, c='W', ray='S', out='EE'), R(13, 16, belly=1), R(17, 20, belly=1)],
        tail=dict(wide=1.3), ramp=[(.18, 'E'), (.34, 'e'), (.5, '8'), (.64, 's'), (.8, 'W'), (1, 'w')],
        marks=[('mesh', 'E', dict(d=(.16, .7), x=(10, 20), step=4, drop=2))],
        gill=20, eye=(4, 'i'), mouth=(22.4, 1, '3', 7.8), pec=(19.4, 9, 5, 'y'), px={'K': [(31, 8), (31, 9), (32, 8), (32, 9), (33, 9)]}),
    red_shiner=dict(ped=11, short=.5, line=('n', '3', 'RR'), finc='r', scallop=.8,
        top=[(11.6, 5.8), (14, 4.8), (17, 4.2), (20, 4.4)], bot=[(11.6, 9.2), (14, 10.2), (18, 10.8), (21, 10.4)],
        fins=[R(14.4, 19.4, every=2.4, c='R', out='44'), R(13, 17, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.2, 'B'), (.54, 'b'), (.7, 's'), (.84, 'W'), (1, 'w')],
        marks=[('mesh', 'B', dict(d=(.2, .6), x=(10, 18.6), step=4, drop=2)), ('patch', 'r', 21.6, 5.4, 5, 2.4), ('bars', [18.6], 2.6, 'n', dict(d=(.2, .74), taper=.5)), ('patch', 'r', 18.6, 9.4, 4, 1.4), ('patch', '7', 22, 8, 3, 1.4)],
        gill=19.6, eye=(4, 'i'), mouth=(22, 1, '3', 7.8), pec=(18.6, 8.8, 5, 'r')),
    rosyface_shiner=dict(ped=10, short=.5, line=('O', '3', '88'), finc='W', scallop=0,
        top=[(11, 6), (14, 5.4), (17, 5), (20, 5.1)], bot=[(11, 8.8), (14, 9.8), (18, 10), (21, 9.6)],
        fins=[R(14.6, 18.6, every=2.6, c='r', ray='j', out='R'), R(13, 16, belly=1, c='r', ray='j', out='R'), R(17, 19.6, belly=1, c='r', ray='j', out='R')],
        tail=dict(wide=1, ray='s'), ramp=[(.18, 'o'), (.34, 'G'), (.46, '8'), (.58, 's'), (1, 'w')],
        marks=[('stripe', 'e', .44, 1, dict(x=(10, 19), gaps=(6, 1))), ('fill', 'r', dict(x=(19.4, 25), d=(0, .62))), ('fill', 'j', dict(x=(19.4, 25), d=(0, .2))), ('fill', 'p', dict(x=(19, 25), d=(.62, .8)))],
        gill=19.2, eye=(4, 'i'), mouth=(22.6, 1, '4', 7.7), pec=(18.6, 8.8, 5, 'p')),
    fathead_minnow=dict(ped=11, short=.5, line=('k', 'k', 'KK'), finc='E', scallop=0,
        top=[(11.6, 5.6), (14, 4.6), (17, 4.1), (20, 4.4)], bot=[(11.6, 9.4), (14, 10.2), (18, 10.8), (21, 10.2)],
        fins=[R(13, 18.4, every=2.4, c='e', ray='E', marks=[('band', 'K', .3, .55)]), R(13, 16, belly=1), R(17, 20, belly=1)],
        tail=dict(wide=1.3), ramp=[(.2, 'O'), (.8, 'o'), (1, 'h')],
        marks=[('bars', [13.4], 3.6, 'd', dict(d=(.12, .92), taper=.2, bow=1)), ('bars', [16.6], 2.4, 'd', dict(d=(.08, .92), taper=.2, bow=1)), ('bars', [15.1], 2.6, 'O', dict(d=(0, .9), taper=.1, bow=1)), ('fill', 'K', dict(x=(18, 25), d=(0, 1))), ('fill', 'E', dict(x=(18, 21.4), d=(.62, .95))), ('patch', '8', 18.4, 5.2, 2, 1.6)],
        gill=18.6, gillc='k', gill_lit=0, eye=(4, 'i', 40, 13), mouth=(22, 1, 'k', 7.6), pec=(18, 8.8, 5, 'S'), px={'w': [(43, 11), (44, 14), (43, 16), (41, 10)]}),
    bluntnose_minnow=dict(ped=11, short=.5, line=('O', 'k', 'hh'), finc='d', scallop=1,
        top=[(11.6, 6), (14, 5.3), (18, 5), (20, 5.1)], bot=[(11.6, 9), (14, 9.8), (18, 10.2), (21, 9.8)],
        fins=[R(14.6, 19, every=2.6), R(14, 17, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.18, 'o'), (.34, 'G'), (.5, 'g'), (.62, 'd'), (1, 'c')],
        marks=[('mesh', 'o', dict(d=(.12, .46), step=4, drop=2)), ('stripe', 'K', .54, 1, dict(x=(11, 23.4))), ('blots', [(11.4, 7.6, 1.4, 1.2)], 'k')],
        gill=20, eye=(4, 'i'), mouth=(22.6, 1, 'k', 8.4), pec=(19.4, 9, 5, 'd'), px={'k': [(35, 9), (36, 9), (35, 8)]}),
    creek_chub=dict(ped=8, short=.2, line=('O', 'k', 'hM'), finc='d', scallop=1,
        top=[(9, 6.2), (12, 5), (16, 4.2), (20, 4.2)], bot=[(9, 9.8), (12, 11.4), (18, 11.8), (22, 11.4)],
        fins=[R(14, 19.4, every=2.4), R(12, 16, belly=1), R(17, 21, belly=1)],
        tail=dict(wide=1.9, flare=.2, c='D'), ramp=[(.18, 'o'), (.38, 'G'), (.52, 'g'), (.66, 'D'), (.8, 'd'), (1, 'c')],
        marks=[('mesh', 'o', dict(d=(.14, .52), step=4, drop=3)), ('stripe', 'O', .5, 1, dict(x=(8, 25), gaps=(7, 1))), ('blots', [(8.8, 8, 1.4, 1.2)], 'O')],
        gill=21.4, eye=(4, 'i'), mouth=(23.6, 2, 'k', 8.2), pec=(20.8, 9.4, 6, 'd'), px={'k': [(36, 7), (37, 7), (36, 6), (37, 8)]}),
    hornyhead_chub=dict(ped=10, short=.2, line=('1', '1', 'Mm'), finc='a', scallop=1,
        top=[(10.6, 6), (13, 5), (17, 4.1), (21, 4.2)], bot=[(10.6, 10), (13, 11.2), (18, 11.8), (22, 11.4)],
        fins=[R(14, 20, every=2.4), R(13, 17, belly=1), R(18.4, 22, belly=1)],
        tail=dict(wide=1.9, flare=.2), ramp=[(.17, 'M'), (.34, 'm'), (.5, 'h'), (.6, 'D'), (.76, 'd'), (1, 'c')],
        marks=[('mesh', 'M', dict(d=(.14, .56), step=4, drop=3)), ('blots', [(10.8, 8, 1.4, 1.2)], '1'), ('stripe', 'h', .56, 1, dict(x=(11, 20), gaps=(5, 2)))],
        gill=21, eye=(4, 'i'), mouth=(24, 1, '1', 8.8), pec=(20.4, 9.6, 6, 'a'), px={'r': [(43, 14), (44, 14), (43, 15), (44, 15)], 'c': [(43, 9), (45, 9), (47, 11), (49, 13)]}),
    river_chub=dict(ped=8, short=.2, line=('O', 'k', 'hM'), finc='D', scallop=1,
        top=[(9, 6), (12, 4.8), (16, 4.2), (20, 4.1)], bot=[(9, 10), (12, 11.2), (18, 11.8), (22, 11.6)],
        fins=[R(13, 19, every=2.4), R(11, 15, belly=1), R(17, 21, belly=1)],
        tail=dict(wide=1.9, flare=.2), ramp=[(.16, 'O'), (.3, 'o'), (.46, 'G'), (.6, 'h'), (.7, 'D'), (.8, 'd'), (1, 'c')],
        marks=[('mesh', 'o', dict(d=(.2, .66), step=4, drop=3)), ('patch', '0', 23, 5.2, 4.6, 2.6), ('patch', 'p', 22.4, 8, 3.6, 2.4), ('patch', 'q', 22.6, 8.7, 2.4, 1)],
        gill=20.8, eye=(4, 'i'), mouth=(25, 1, 'k', 8.7), pec=(20.2, 9.8, 6, 'a'), px={'w': [(45, 8), (47, 8), (49, 10), (51, 12), (52, 14), (50, 15)]}),
    fallfish=dict(ped=7, short=.2, line=('O', '3', 'eE'), finc='S', scallop=1,
        top=[(8, 6), (12, 4.9), (16, 4.2), (21, 4.2)], bot=[(8, 9.6), (12, 11.2), (18, 11.8), (23, 11.4)],
        fins=[R(13, 19, every=2.4), R(11, 15, belly=1), R(18, 22, belly=1)],
        tail=dict(wide=1.9, flare=.2, c='e'), ramp=[(.16, 'o'), (.3, '8'), (.46, 'S'), (.6, 's'), (.76, 'W'), (1, 'w')],
        marks=[('mesh', 'e', dict(d=(.16, .5), x=(8, 22), step=4, drop=3)), ('mesh', '8', dict(d=(.5, .76), x=(8, 22), step=4, drop=3)), ('patch', 'p', 24, 8.6, 2.4, 1.4)],
        gill=22.4, eye=(4, 'i'), mouth=(26, 1, '3', 8.4), pec=(21.6, 9.6, 6, '7'), pec_line='S'),
    blacknose_dace=dict(ped=11, short=.5, line=('1', '3', 'hM'), finc='D', scallop=0,
        top=[(11.6, 6), (14, 5.3), (18, 5), (20, 5.1)], bot=[(11.6, 9.2), (14, 10), (18, 10.4), (21, 10)],
        fins=[R(15.4, 19.6, every=2.6), R(14, 17, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.16, 'M'), (.4, 'm'), (.6, 'D'), (.7, 'd'), (.8, 'W'), (1, 'w')],
        marks=[('spots', 'M', 3, 3, dict(d=(.1, .4), x=(11, 22))), ('stripe', 'k', .5, 2, dict(x=(11, 25))), ('spots', 'M', 3.4, 6, dict(d=(.6, .76), x=(12, 20)))],
        gill=20.2, eye=(4, 'i'), mouth=(22.6, 1, 'k', 8.3), pec=(19.6, 9, 5, 'A')),
    longnose_dace=dict(ped=10, short=.5, line=('O', 'k', 'hM'), finc='D', scallop=1,
        top=[(11, 6), (14, 5.3), (18, 5), (20, 5)], bot=[(11, 9), (14, 9.8), (18, 10), (21, 9.6)],
        fins=[R(14.4, 18.6, every=2.6), R(13, 16, belly=1, c='r', out='R'), R(17, 19.8, belly=1, c='r', out='R')],
        tail=dict(wide=1.3), ramp=[(.2, 'o'), (.44, 'G'), (.62, 'h'), (.76, 'd'), (1, 'c')],
        marks=[('spots', 'O', 2.6, 4, dict(d=(.04, .62), x=(10, 20), size=2)), ('spots', 'g', 3.4, 7, dict(d=(.12, .5), x=(10, 20)))],
        gill=19.2, eye=(4, 'i', 42, 13), mouth=(21.6, 1, 'k', 8.5), pec=(18.6, 8.8, 5, 'r'), px={'r': [(44, 16), (45, 16)]}),
    southern_redbelly_dace=dict(ped=10, short=.5, line=('O', 'k', 'iA'), finc='Y', scallop=0,
        top=[(11, 5.6), (14, 4.6), (17, 4), (20, 4.2)], bot=[(11, 8.8), (14, 9.8), (18, 10.4), (21, 10)],
        fins=[R(15.4, 19.6, every=2.6), R(12, 16, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.2, 'o'), (.34, 'G'), (.44, 'k'), (.58, 'y'), (.7, 'k'), (1, 'R')], shade={'R': '4'},
        marks=[('spots', 'O', 2.8, 4, dict(d=(.08, .34), x=(10, 21))), ('fill', 'G', dict(x=(20.6, 25), d=(.2, .46))), ('stripe', 'r', .8, 1, dict(x=(12, 19), gaps=(5, 1)))],
        gill=20, eye=(4, 'y'), mouth=(22.4, 1, 'k', 7.7), pec=(19.4, 8.8, 5, 'y')),
    northern_redbelly_dace=dict(ped=11, short=.5, line=('2', 'k', '8E'), finc='s', scallop=0,
        top=[(11.6, 5.6), (14, 4.6), (17, 4), (20, 4.2)], bot=[(11.6, 8.8), (14, 9.8), (18, 10.4), (21, 10)],
        fins=[R(15.4, 19.6, every=2.6), R(13, 17, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.22, 'O'), (.36, 'o'), (.44, 'K'), (.58, 'c'), (.72, 'k'), (1, 'r')], shade={'r': 'j'},
        marks=[('fill', 'o', dict(x=(20.6, 25), d=(.2, .46))), ('stripe', 'a', .78, 1, dict(x=(12, 21), gaps=(4, 2)))],
        gill=20, eye=(4, 'i'), mouth=(22.4, 1, 'k', 7.7), pec=(19.4, 8.8, 5, 'c'), pec_line='D'),
    central_stoneroller=dict(ped=9, short=.5, line=('1', 'k', 'M1'), finc='m', scallop=1,
        top=[(10, 6), (13, 5.2), (17, 5), (20, 5.1)], bot=[(10, 9.8), (13, 10.8), (18, 11.2), (21, 11)],
        fins=[R(14, 19.4, every=2.4, c='a', out='kM', marks=[('band', 'K', .4, .66)]), R(12, 15.6, belly=1, c='a', out='A'), R(17, 19.8, belly=1, c='a', out='A')],
        tail=dict(wide=1.3), ramp=[(.18, 'M'), (.4, 'm'), (.62, 'D'), (.78, 'd'), (1, 'c')],
        marks=[('mesh', 'M', dict(d=(.14, .6), step=4, drop=3)), ('spots', 'M', 3.6, 3, dict(d=(.2, .8), x=(9, 20), size=3))],
        gill=20.6, eye=(4, 'r'), mouth=(23, 2, 'k', 8.9), pec=(20, 9.2, 5, 'a'), px={'d': [(43, 11), (45, 11), (47, 12), (48, 14)]}),
    rosyside_dace=dict(ped=10, short=.5, line=('O', '3', 'GO'), finc='g', scallop=0,
        top=[(11, 6), (14, 5.3), (17, 5), (20, 5.1)], bot=[(11, 8.8), (14, 9.8), (18, 10.4), (21, 10)],
        fins=[R(14.4, 18.6, every=2.6), R(13, 16, belly=1), R(17, 19.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.2, 'o'), (.36, 'G'), (.48, 'd'), (.76, 'R'), (.9, 'P'), (1, 'W')],
        marks=[('mesh', 'o', dict(d=(.1, .36), step=4, drop=2)), ('stripe', 'E', .52, 1, dict(x=(10, 14), gaps=(5, 1))), ('stripe', 'j', .64, 1, dict(x=(14, 19), gaps=(4, 2))), ('fill', 'W', dict(x=(19.6, 25), d=(.58, 1)))],
        gill=19.4, eye=(4, 'i'), mouth=(21, 2, '3', 7.6), pec=(18.8, 9, 5, 'p')),
    flame_chub=dict(ped=11, short=.5, line=('O', 'k', 'Am'), finc='a', scallop=0,
        top=[(11.6, 5.6), (14, 4.6), (17, 4), (20, 4.2)], bot=[(11.6, 8.8), (14, 9.8), (18, 10.4), (20, 10)],
        fins=[R(14.4, 18.6, every=2.6, c='r', ray='j', out='R'), R(13, 16.6, belly=1), R(18, 20.4, belly=1)],
        tail=dict(wide=1.3), ramp=[(.2, 'o'), (.32, 'G'), (.46, 'd'), (.58, 'K'), (.82, 'r'), (1, 'a')], shade={'a': 'A'},
        marks=[('spots', 'o', 2.8, 3, dict(d=(.3, .46), x=(12, 19))), ('blots', [(11.4, 7.4, 1.6, 1.4)], 'k'), ('fill', 'c', dict(x=(19.6, 25), d=(.62, .86)))],
        gill=19.2, eye=(4, 'y'), mouth=(21.8, 1, 'k', 7.6), pec=(18.6, 8.8, 5, 'Y')),
    tennessee_shiner=dict(ped=11, short=.5, line=('R', '4', 'Am'), finc='a', scallop=.8,
        top=[(11.6, 6), (14, 5.3), (17, 5), (20, 5.1)], bot=[(11.6, 8.8), (14, 9.8), (18, 10), (21, 9.6)],
        fins=[R(15.4, 19, every=2.6), R(14, 17, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.18, 'j'), (.54, 'r'), (.76, '9'), (1, 'a')],
        marks=[('mesh', 'j', dict(d=(.14, .5), x=(11, 19), step=4, drop=2)), ('stripe', 'K', .58, 1, dict(x=(12, 19.4), gaps=(7, 1))), ('blots', [(11.5, 7.6, 1.2, 1.2)], 'k')],
        gill=19.8, eye=(4, 'y'), mouth=(22.4, 1, '4', 7.7), pec=(19.2, 8.6, 5, 'Y')),
    warpaint_shiner=dict(ped=9, short=.5, line=('O', '3', '8E'), finc='W', scallop=.8,
        top=[(10, 6), (13, 5.2), (17, 5), (20, 5.1)], bot=[(10, 9.8), (13, 10.8), (18, 11.2), (21, 11)],
        fins=[R(14, 19.4, every=2.4, ray='s', marks=[('band', 'K', .4, .7), ('band', 'y', .1, .3)]), R(12, 15.6, belly=1, ray='s'), R(17, 19.8, belly=1, ray='s')],
        tail=dict(wide=1.3, c='S', marks=[('band', 'y', 0, .5)]), ramp=[(.2, 'G'), (.32, 'g'), (.54, 's'), (.78, 'W'), (1, 'w')],
        marks=[('mesh', 'S', dict(d=(.26, .7), x=(9, 18), step=4, drop=3)), ('bars', [18.4], 2.4, 'K', dict(d=(.16, .82), taper=.5)), ('patch', '7', 21.6, 8.4, 4, 2)],
        gill=19.4, gillc='R', gill_lit=0, eye=(4, 'r'), mouth=(22.4, 1, '3', 8.2), pec=(18.4, 9.6, 5, 'y'), px={'R': [(38, 12), (38, 13), (39, 14), (39, 15), (39, 16)], 'r': [(48, 14), (47, 13), (49, 15), (48, 15), (49, 14)]}),
    saffron_shiner=dict(ped=11, short=.5, line=('R', '4', 'iA'), finc='Y', scallop=0,
        top=[(11.6, 6), (14, 5.3), (17, 5), (19, 5.1)], bot=[(11.6, 9), (14, 9.8), (18, 10), (20, 9.6)],
        fins=[R(14.4, 18, every=2.6), R(14, 17, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3), ramp=[(.32, 'R'), (.54, 'y'), (.72, 'R'), (1, 'r')], shade={'r': 'j'},
        marks=[('stripe', 'j', .22, 1, dict(gaps=(4, 1))), ('stripe', 'Y', .52, 1, dict(gaps=(3, 2), x=(11, 19))), ('fill', 'r', dict(x=(19, 24), d=(.3, .56)))],
        gill=18.8, eye=(4, 'y'), mouth=(21.4, 1, '4', 7.9), pec=(18.2, 8.8, 5, 'Y')),
    rainbow_shiner=dict(ped=11, short=.5, line=('U', 'n', 'BB'), finc='b', scallop=0,
        top=[(11.6, 6), (14, 5.3), (17, 5), (19, 5.1)], bot=[(11.6, 9), (14, 9.8), (18, 10), (20, 9.6)],
        fins=[R(14.4, 18, every=2.6), R(14, 17, belly=1), R(18, 20.6, belly=1)],
        tail=dict(wide=1.3, marks=[('band', 'T', 0, .45)]), ramp=[(.26, 'p'), (.44, 'P'), (.58, 'u'), (.76, 'b'), (1, 'T')], shade={'T': 'b'},
        marks=[('stripe', 'B', .56, 1, dict(gaps=(5, 2), x=(11, 19))), ('stripe', 'w', .22, 1, dict(gaps=(2, 4), x=(12, 18))), ('fill', 'u', dict(x=(19.4, 24), d=(0, .56)))],
        gill=18.8, gillc='U', eye=(4, 'y'), mouth=(21.4, 1, 'n', 7.9), pec=(18.2, 8.8, 5, 'T')),
    bluehead_chub=dict(ped=9, short=.2, line=('O', 'k', 'Am'), finc='a', scallop=1,
        top=[(10, 6), (13, 5), (17, 4.2), (19, 4.2)], bot=[(10, 10), (13, 11.2), (18, 11.8), (21, 11.4)],
        fins=[R(12, 18, every=2.4), R(12, 16, belly=1), R(18, 22, belly=1)],
        tail=dict(wide=1.9, flare=.2), ramp=[(.17, 'o'), (.38, 'G'), (.52, 'i'), (.7, 'D'), (.8, 'd'), (1, 'c')],
        marks=[('mesh', 'o', dict(d=(.14, .6), x=(9, 18.6), step=4, drop=3)), ('fill', 'b', dict(x=(19, 27), d=(0, .84))), ('fill', 'B', dict(x=(19, 27), d=(0, .26))), ('fill', 's', dict(x=(19, 27), d=(.84, 1)))],
        gill=19.4, gillc='n', gill_lit=0, eye=(4, 'i', 44, 13), mouth=(23.4, 2, 'n', 8.4), pec=(18.6, 9.6, 6, 'a'), px={'r': [(18, 14), (18, 15), (19, 15), (19, 16)], 'w': [(41, 8), (43, 7), (45, 8), (46, 10), (47, 13)]}),
    northern_pikeminnow=dict(ped=7, short=.2, line=('O', 'k', 'oO'), finc='o', scallop=.8,
        top=[(8, 6), (12, 5.2), (16, 5), (22, 5.2)], bot=[(8, 10), (12, 11.6), (18, 12), (25, 11.6)],
        fins=[R(12.4, 18.6, every=2.4), R(10, 14, belly=1, c='a', out='m'), R(16, 20, belly=1, c='a', out='m')],
        tail=dict(wide=1.3, flare=.2), ramp=[(.17, 'o'), (.36, 'G'), (.54, 'g'), (.74, 'y'), (1, 'c')],
        marks=[('mesh', 'o', dict(d=(.12, .5), x=(8, 22), step=4, drop=2)), ('lateral', 'G', dict(at=.56, arch=.02))],
        gill=22.6, eye=(4, 'i'), mouth=(24, 2, 'k', 8.3), pec=(21.8, 10, 6, 'a')),
    tench=dict(ped=8, short=.2, line=('2', 'k', 'O2'), finc='o', scallop=1,
        top=[(9, 6), (12, 5), (16, 4.2), (21, 4.2)], bot=[(9, 10.4), (12, 11.8), (18, 12.4), (22, 12)],
        fins=[R(13, 19, every=2.4), R(10.6, 15, belly=1), R(17, 21.4, belly=1)],
        tail=dict(flare=.4, wide=1.7, notch=4.6), ramp=[(.16, 'O'), (.32, 'o'), (.56, 'G'), (.7, 'g'), (.82, 'D'), (1, 'a')],
        marks=[('scales', dict(d=(.1, .7), x=(8, 20.6), step=2, drop=2)), ('lateral', 'O', dict(at=.46, arch=.06))],
        gill=21.4, eye=(4, 'R'), mouth=(25, 1, 'k', 8.8), pec=(20.6, 9.8, 7, 'o'), barbels=[([(53, 19), (53, 21)], 'G')]),
    rudd=dict(ped=9, short=.2, line=('O', 'k', '4R'), finc='R', scallop=1,
        top=[(10, 6.6), (13, 5), (17, 4.2), (20, 4.2)], bot=[(10, 10.4), (13, 11.8), (18, 12.6), (22, 12.2)],
        fins=[R(13, 17.4, every=2.4), R(11, 16, belly=1), R(18, 21.6, belly=1)],
        tail=dict(wide=1.9, flare=.2), ramp=[(.15, 'o'), (.3, 'G'), (.42, 'D'), (.58, 'y'), (.76, 'c'), (1, 'w')],
        marks=[('mesh', 'h', dict(d=(.14, .46), x=(9, 21), step=4, drop=3)), ('mesh', 'i', dict(d=(.46, .74), x=(9, 21), step=4, drop=3)), ('patch', 'A', 24.6, 8, 2, 1.4)],
        gill=21.6, eye=(4, 'r', 47, 15), mouth=(24.8, -1, 'k', 8.4), pec=(21, 9.8, 6, 'R')),
)
# Suckers, herrings, mooneyes, smelt, sticklebacks, sculpin, killifish
SPECIES.update(
    white_sucker=dict(ped=8, line=('O', 'k', 'oO'), finc='D',
        top=[(9, 6), (12, 5.4), (16, 5), (20, 5)], bot=[(9, 9.8), (13, 10.8), (18, 11), (22, 11)],
        fins=[R(13.6, 19, c='G'), R(9, 13.4, belly=1), R(14.4, 17, belly=1), R(18, 21, belly=1)],
        tail=dict(wide=1.7, flare=.2, c='G'), ramp=[(.17, 'o'), (.34, 'G'), (.5, 'h'), (.64, 'D'), (.76, 'd'), (1, 'c')],
        marks=[('mesh', dict(d=(.14, .64), x=(8, 21), step=4, drop=3))],
        gill=22, eye=(4, 'i'), lips=(26.4, 5, 'p'), lips_dark=0, pec=(21.4, 9.4, 6, 'D'), px={'k': [(54, 17)]}),
    longnose_sucker=dict(ped=7, line=('2', 'k', 'O2'), finc='o', scallop=0,
        top=[(8, 6.2), (11, 5.4), (15, 5), (19, 4.8)], bot=[(8, 9.8), (12, 10.8), (18, 11.2), (22, 11.2)],
        fins=[R(12.6, 18), R(8, 13, belly=1, c='s', ray='S', out='EE'), R(14, 16.4, belly=1, c='s', ray='S', out='EE'), R(17.4, 21, belly=1, c='s', ray='S', out='EE')],
        tail=dict(wide=1.7, flare=.2), ramp=[(.2, 'O'), (.38, 'o'), (.5, 'r'), (.62, 'R'), (1, 'w')],
        marks=[('mesh', '2', dict(d=(.12, .4), x=(7, 21), step=4, drop=3)), ('fill', 'o', dict(x=(22.4, 31), d=(.2, .56))), ('fill', 's', dict(x=(22.4, 30), d=(.56, .84))), ('scales', '4', dict(d=(.5, .64), step=5))],
        gill=22, eye=(4, 'i'), lips=(26, 5, 'p'), lips_dark=0, pec=(21.4, 9.8, 6, 's')),
    northern_hogsucker=dict(ped=8, line=('1', 'k', 'M1'), finc='m',
        top=[(9, 6.4), (12, 5.6), (16, 5), (19, 4.6)], bot=[(9, 10), (13, 10.8), (18, 11), (23, 11)],
        fins=[R(13.4, 18, c='6', ray='m', marks=[('band', 'M', .4, .6)]), R(9.6, 13, belly=1, c='D', out='M'), R(14, 16.6, belly=1, c='a', out='m'), R(17, 22, belly=1, c='a', out='m')],
        tail=dict(wide=1.7, flare=.2, marks=[('band', 'M', .5, .7)]), ramp=[(.18, 'h'), (.5, 'D'), (.72, 'd'), (1, 'c')],
        marks=[('bars', [10.6, 15.4, 19.6], [4, 5, 4.4], 'M', dict(d=(0, .6), slant=3, taper=.5, uneven=0)), ('spots', 'M', 3.4, 5, dict(d=(.4, .72), x=(8, 20))), ('scales', 'h', dict(d=(.2, .66), x=(8, 20)))],
        gill=20.6, eye=(4, 'i'), lips=(27, 7, 'p'), lips_dark=0, pec=(20, 9.6, 8, 'a', .3), px={'M': [(48, 9), (49, 9), (50, 10)]}),
    golden_redhorse=dict(ped=8, line=('M', '1', 'mM'), finc='a',
        top=[(9, 6), (12, 5.4), (16, 5), (20, 5)], bot=[(9, 9.8), (13, 10.8), (18, 11), (22, 11)],
        fins=[R(13.6, 19, c='S', out='eE'), R(9, 13.4, belly=1), R(14.4, 17, belly=1), R(18, 21, belly=1)],
        tail=dict(wide=1.7, flare=.2, c='S', out='eE'), ramp=[(.18, 'm'), (.34, 'A'), (.52, 'a'), (.66, 'Y'), (.8, 'y'), (1, 'c')],
        marks=[('mesh', dict(d=(.16, .74), x=(8, 21), step=4, drop=3))],
        gill=22, eye=(4, 'i'), lips=(26.4, 5, 'p'), lips_dark=0, pec=(21.4, 9.4, 6, 'a')),
    shorthead_redhorse=dict(ped=7, line=('O', 'k', 'jR'), finc='r',
        top=[(8, 6.2), (11, 5.2), (15, 4.3), (19, 3.8)], bot=[(8, 10), (12, 11), (18, 11.2), (22, 11.2)],
        fins=[R(12.6, 18.8), R(8, 13, belly=1), R(14, 16.4, belly=1), R(17.4, 21.4, belly=1)],
        tail=dict(wide=1.7, flare=.2), ramp=[(.16, 'o'), (.32, 'G'), (.5, 'i'), (.68, 'y'), (1, 'w')],
        marks=[('mesh', 'G', dict(d=(.16, .52), x=(7, 21), step=4, drop=3)), ('mesh', 'i', dict(d=(.52, .7), x=(7, 21), step=4, drop=3)), *[('dots', 'M', [(x, 12), (x + 5, 13)]) for x in (22, 32)]],
        gill=22, eye=(4, 'i'), lips=(26, 4, 'p'), lips_dark=0, pec=(21.4, 9.8, 6, 'r')),
    river_redhorse=dict(ped=7, line=('1', '1', 'R4'), finc='r',
        top=[(8, 5.4), (12, 4.4), (16, 4), (20, 4)], bot=[(8, 10), (12, 11.2), (18, 11.6), (23, 11.6)],
        fins=[R(12.6, 18, c='A', out='M1'), R(8, 12.4, belly=1), R(14, 17, belly=1), R(18, 22, belly=1)],
        tail=dict(wide=1.7, flare=.2, marks=[('band', 'R', .7, .86)]), ramp=[(.17, 'M'), (.32, 'm'), (.5, 'A'), (.66, 'a'), (.8, 'Y'), (1, 'c')],
        marks=[('mesh', 'M', dict(d=(.14, .5), x=(7, 22), step=5, drop=3)), ('mesh', 'm', dict(d=(.5, .74), x=(7, 22), step=5, drop=3)), ('sheen', .36, 'a', dict(x=(9, 21), dash=2))],
        gill=23, eye=(4, 'i'), lips=(27.4, 6, 'p'), lips_dark=0, pec=(22.4, 10, 7, 'r'), px={'q': [(50, 23), (51, 23), (52, 23), (53, 22)], 'p': [(51, 22), (52, 22)]}),
    bigmouth_buffalo=dict(ped=7, line=('O', 'k', 'E3'), finc='e',
        top=[(8, 6.4), (11, 4.9), (15, 4), (20, 3.6), (23, 4)], bot=[(8, 10.6), (12, 12.4), (18, 13), (23, 12.8)],
        fins=[L(8.8, 21.8, every=2.4, lean=.7), R(7, 11, belly=1), R(14.4, 18.4, belly=1), R(19.4, 23, belly=1)],
        tail=dict(wide=1.7, flare=.2), ramp=[(.15, 'o'), (.27, 'G'), (.44, 'h'), (.62, 'D'), (.76, 'd'), (1, 'c')],
        marks=[('mesh', 'm', dict(d=(.16, .62), x=(7, 22.4), step=4, drop=3))],
        gill=23, eye=(4, 'i'), mouth=(26, 3, 'k', 8.4), pec=(22.4, 10.6, 7, '8'), pec_line='E'),
    smallmouth_buffalo=dict(ped=7, line=('E', '3', 'E3'), finc='e',
        top=[(8, 6.6), (11, 5), (15, 3.8), (19, 3.2), (22, 3.8)], bot=[(8, 11), (12, 12.4), (18, 13), (23, 12.8)],
        fins=[L(9, 20.8, every=2.4, lean=.7), R(7, 11, belly=1), R(14.4, 18.4, belly=1), R(19.4, 23, belly=1)],
        tail=dict(wide=1.7, flare=.2), ramp=[(.15, 'E'), (.3, 'e'), (.46, '8'), (.6, 'S'), (.74, 's'), (1, 'W')],
        marks=[('mesh', dict(d=(.14, .66), x=(7, 22.4), step=4, drop=3))],
        gill=23, eye=(4, 'i'), lips=(27, 4, 'p'), pec=(22.4, 10.8, 7, 'S'), pec_line='e'),
    quillback=dict(ped=7, line=('e', 'E', 'eE'), finc='s',
        top=[(8, 7.4), (11, 6), (15, 4.8), (18, 4), (21, 4.8)], bot=[(8, 11.6), (12, 13), (18, 13.4), (23, 13)],
        fins=[L(9.6, 20.6, every=2.4, lean=.7), R(7, 11, belly=1, c='W', ray='s'), R(14.4, 18, belly=1, c='W', ray='s'), R(20, 23, belly=1, c='W', ray='s')],
        tail=dict(wide=1.7, flare=.2), ramp=[(.14, '8'), (.28, 'S'), (.44, 's'), (.64, 'W'), (1, 'w')],
        marks=[('mesh', 'S', dict(d=(.16, .66), x=(7, 22.4), step=4, drop=3))],
        gill=22.6, eye=(4, 'i'), lips=(27, 4, 'p'), pec=(22, 11, 7, 's'), pec_line='S', barbels=[([(37, 7), (36, 4), (33, 2), (24, 2)], 'S'), ([(36, 7), (35, 4), (33, 3), (28, 3)], '8')]),
    spotted_sucker=dict(ped=8, line=('O', 'k', 'oO'), finc='D',
        top=[(9, 6), (12, 5.4), (16, 5), (20, 5)], bot=[(9, 9.8), (13, 10.8), (18, 11), (22, 11)],
        fins=[R(13.6, 19, c='G'), R(9, 13.4, belly=1), R(14.4, 17, belly=1), R(18, 21, belly=1)],
        tail=dict(wide=1.7, flare=.2, c='G'), ramp=[(.17, 'o'), (.36, 'G'), (.54, 'g'), (.7, 'd'), (1, 'c')],
        marks=[('rows', '2', [.16, .28, .4, .52, .64, .76], 4, dict(x=(8.4, 21.4), size=(2, 1)))],
        gill=22, eye=(4, 'i'), lips=(26.4, 5, 'p'), lips_dark=0, pec=(21.4, 9.6, 6, 'D')),
    blue_sucker=dict(ped=7, snout=28, free=24, line=('3', '3', 'n3'), finc='E',
        top=[(8, 6.2), (11, 5.6), (15, 5.2), (19, 5.2), (24.4, 5.9), (27, 6.8), (28.6, 8)], bot=[(8, 9.8), (12, 11), (18, 11.4), (22, 11.2), (25, 11), (27.4, 10.6), (28.6, 9.8)],
        fins=[L(10.4, 20.6, every=2.4, lean=1, c='n', ray='3', round=5), R(8, 12.4, belly=1), R(14, 16.6, belly=1), R(18.4, 22, belly=1)],
        tail=dict(wide=1.7, flare=.2, c='n', ray='3'), ramp=[(.18, 'n'), (.36, 'E'), (.52, 'e'), (.7, '8'), (1, 'S')],
        marks=[('sheen', .22, 'B', dict(x=(9, 23), dash=4)), ('scales', dict(d=(.2, .74), x=(7, 22), step=4)), ('lateral', '3', dict(at=.5, arch=.04))],
        gill=23, eye=(4, 'i'), lips=(27, 5, 'p'), lips_dark=0, pec=(22.4, 9.8, 7, 'E')),
    creek_chubsucker=dict(ped=9, line=('O', 'k', 'oO'), finc='G',
        top=[(10, 5.8), (13, 4.8), (17, 4.2), (20, 4.4)], bot=[(10, 9.8), (13, 10.8), (18, 11), (21, 10.8)],
        fins=[R(13, 18.6), R(12, 15, belly=1, c='Y', out='A'), R(15.4, 18, belly=1, c='Y', out='A'), R(18.4, 21, belly=1, c='Y', out='A')],
        tail=dict(wide=1.5, flare=.2), ramp=[(.17, 'o'), (.36, 'G'), (.5, 'h'), (.62, 'd'), (.84, 'y'), (1, 'c')],
        marks=[('mesh', 'o', dict(d=(.14, .4), step=4, drop=3)), ('blots', [(11, 7.9, 2, 2.2), (13.8, 7.9, 2.2, 2.4), (16.6, 7.8, 2.2, 2.4), (19, 7.7, 1.6, 2)], 'M')],
        gill=20.8, eye=(4, 'i'), lips=(24.6, 3, 'p'), lips_dark=0, pec=(20.2, 9.4, 5, 'Y')),
    gizzard_shad=dict(ped=8, line=('E', '3', 'eE'), finc='S', scallop=0,
        top=[(9, 6), (12, 4.9), (16, 4.1), (19, 4)], bot=[(9, 9.6), (12, 11.6), (17, 12.4), (21, 12)],
        fins=[R(14.4, 19.4), R(10, 15, belly=1, c='s'), R(17, 19.4, belly=1, c='s')],
        tail=dict(wide=1.7, flare=.2), ramp=[(.15, 'e'), (.3, '8'), (.44, 's'), (.64, 'W'), (1, 'w')],
        marks=[('scales', 'S', dict(d=(.3, .74), x=(8, 20), step=4)), ('stripe', 'e', .24, 1, dict(gaps=(8, 1), x=(9, 20))), ('blots', [(20, 7, 2, 2)], 'U')],
        gill=22, eye=(4, 'i'), mouth=(25.6, 0, '3', 8.8), pec=(21.4, 9.8, 6, 's'), barbels=[([(29, 8), (27, 5), (20, 5)], 'e')]),
    threadfin_shad=dict(ped=10, line=('E', '3', 'Am'), finc='Y', scallop=0,
        top=[(11, 5.8), (13, 5.2), (16, 4.9), (19, 5)], bot=[(11, 9.4), (13, 10.4), (17, 11.2), (20, 10.8)],
        fins=[R(14, 18.6, c='S', out='eE'), R(12, 15, belly=1), R(17, 19.4, belly=1)],
        tail=dict(wide=1.5, flare=.1, rim='a'), ramp=[(.17, 'e'), (.32, '8'), (.46, 's'), (.64, 'W'), (1, 'w')],
        marks=[('scales', 'S', dict(d=(.3, .72), x=(10, 18), step=4)), ('blots', [(19, 7, 1.4, 1.4)], 'U')],
        gill=20.4, eye=(4, 'i'), mouth=(24, 1, '3', 7.9), pec=(19.8, 8.9, 5, 'Y'), barbels=[([(29, 9), (27, 7), (22, 7)], 'e')]),
    american_shad=dict(ped=7, line=('f', '3', 'eE'), finc='S', scallop=.8,
        top=[(8, 6), (11, 4.9), (15, 4), (19, 4)], bot=[(8, 9.6), (12, 11.8), (17, 12.6), (21, 12)],
        fins=[R(13, 18.6), R(9, 14.4, belly=1, c='s'), R(16, 18.4, belly=1, c='s')],
        tail=dict(wide=1.7, flare=.2), ramp=[(.16, 'V'), (.32, 't'), (.48, 's'), (.68, 'W'), (1, 'w')],
        marks=[('mesh', 'S', dict(d=(.32, .74), x=(8, 22), step=4, drop=3)), ('dots', 'n', [(x + dx, 13 + dy) for x in (43, 39, 35, 31, 27, 23) for dx in (0, 1) for dy in (0, 1)])],
        gill=23.2, eye=(4, 'i'), mouth=(27, 3, '3', 8.2), pec=(22.6, 9.8, 6, 's'), pec_line='S'),
    alewife=dict(ped=9, line=('O', '3', 'eE'), finc='S', scallop=0,
        top=[(10, 6), (13, 5.2), (16, 4.9), (19, 5)], bot=[(10, 9.8), (13, 11), (17, 11.8), (20, 11.4)],
        fins=[R(13.4, 18.6), R(10, 14.4, belly=1, c='s'), R(16, 18.4, belly=1, c='s')],
        tail=dict(wide=1.6, flare=.2), ramp=[(.16, 'G'), (.32, 'g'), (.46, 's'), (.66, 'W'), (1, 'w')],
        marks=[('scales', 'S', dict(d=(.32, .74), x=(9, 18.6), step=4)), ('stripe', 'o', .24, 1, dict(gaps=(3, 2), x=(10, 20))), ('blots', [(19, 7.3, 1.5, 1.5)], 'U')],
        gill=20.4, eye=(4, 'W'), eye_low='S', mouth=(24, 2, '3', 8.2), pec=(19.8, 9.4, 5, 's'), pec_line='S'),
    skipjack_herring=dict(ped=8, snout=27, free=25, line=('f', '3', 'eE'), finc='S', scallop=.6,
        top=[(9, 6.4), (12, 5.8), (15, 5.3), (18, 5.2), (25.4, 6.6), (27.6, 7.9)], bot=[(9, 9.6), (12, 10.6), (17, 11.2), (21, 11), (25.4, 10.6), (27.6, 9.6)],
        fins=[R(12.4, 17.4), R(9.6, 13.4, belly=1, c='s'), R(16, 18.6, belly=1, c='s')],
        tail=dict(wide=1.4, flare=.2), ramp=[(.2, 'V'), (.4, 't'), (.54, 'W'), (1, 'w')],
        marks=[('scales', 'V', dict(d=(.2, .42), x=(8, 21), step=4)), ('scales', 's', dict(d=(.5, .8), x=(8, 21), step=4)), ('sheen', .42, 'T', dict(x=(10, 20), dash=3))],
        gill=22.4, eye=(4, 'i'), mouth=(25, 2, '3', 8.2), pec=(21.8, 9.4, 6, 's'), pec_line='S', px={'3': [(56, 16), (57, 17)]}),
    mooneye=dict(ped=8, line=('E', '3', 'eE'), finc='S', scallop=.8,
        top=[(9, 5.8), (11, 5), (14, 4.3), (18, 4.2)], bot=[(9, 9.8), (12, 11.6), (17, 12), (21, 11.6)],
        fins=[R(11.4, 17), L(9.4, 14.4, belly=1, c='s'), R(17, 19.4, belly=1, c='s')],
        tail=dict(wide=1.6, flare=.2), ramp=[(.15, '8'), (.3, 'S'), (.44, 's'), (.62, 'W'), (1, 'w')],
        marks=[('mesh', 'S', dict(d=(.26, .7), x=(8, 20), step=4, drop=3))],
        gill=20.8, eye_shape=['.WWWW.', 'WwwwwW', 'WwwkkS', 'WwkkkS', 'WwwkkS', '.SSSS.'], eye=(5, 'W', 46, 14), mouth=(26, 2, '3', 8.6), pec=(20.2, 9.8, 6, 's'), pec_line='S'),
    goldeye=dict(ped=7, line=('3', '3', 'eE'), finc='e', scallop=.8,
        top=[(8, 5.8), (10, 5), (13, 4.3), (17, 4.2)], bot=[(8, 9.8), (11, 12), (16, 12.6), (21, 12)],
        fins=[R(9.4, 15), L(8.4, 17, belly=1, c='s', every=2.2), R(18, 21, belly=1, c='s')],
        tail=dict(wide=1.6, flare=.2, c='S'), ramp=[(.16, 'E'), (.32, 'e'), (.44, '8'), (.54, 's'), (.66, 'W'), (1, 'w')],
        marks=[('mesh', 'E', dict(d=(.14, .44), x=(7, 20), step=4, drop=3)), ('mesh', 's', dict(d=(.44, .72), x=(7, 20), step=4, drop=3))],
        gill=20.8, eye_shape=['.YYYY.', 'YyyyYa', 'YywkYa', 'YykkYa', 'YyYYaa', '.aaaa.'], eye=(5, 'y', 47, 14), mouth=(26, 2, '3', 8.4), pec=(20.2, 9.8, 6, 's'), pec_line='S'),
    rainbow_smelt=dict(ped=9, line=('O', '3', 'GO'), finc='g', scallop=0,
        top=[(10, 6.2), (13, 5.7), (16, 5.3), (19, 5.2)], bot=[(10, 9.2), (13, 10), (18, 10.6), (21, 10)],
        fins=[A(9.8, 12), R(14, 18.6), R(10.6, 14.6, belly=1, c='s', ray='S', out='eE'), R(17, 19.6, belly=1, c='s', ray='S', out='eE')],
        tail=dict(wide=1.2, flare=.1, c='s', ray='S', out='eE'), ramp=[(.2, 'G'), (.36, 'g'), (.5, 's'), (.66, 'W'), (1, 'w')],
        marks=[('spots', 'o', 3, 3, dict(d=(.06, .34), x=(9, 23))), ('stripe', 'p', .44, 1, dict(x=(9.6, 13.4))), ('stripe', 'u', .44, 1, dict(x=(13, 16))), ('stripe', 'b', .44, 1, dict(x=(15.6, 18.4))), ('stripe', 'T', .44, 1, dict(x=(18, 21)))],
        gill=21, eye=(4, 'W'), eye_low='S', mouth=(23, 2, '3', 7.8), pec=(20.4, 8.8, 5, 'W'), pec_line='S', px={'3': [(51, 16)]}),
    brook_stickleback=dict(ped=10, line=('O', 'k', 'oO'), finc='g', scallop=0,
        top=[(10.4, 7), (11.6, 6.2), (12.5, 5.7), (14.5, 5.2), (16.5, 5.1), (18.5, 5.2), (20.5, 5.6)], bot=[(10.4, 8.8), (12, 9.8), (15, 10.8), (18, 11), (20, 10.6)],
        fins=[A(11, 13, belly=1), R(16.2, 17.2, belly=1, n=2, cap=.1)],
        tail=dict(kind='round', flare=0), ramp=[(.2, 'o'), (.44, 'G'), (.64, 'g'), (.8, 'd'), (1, 'c')],
        marks=[('spots', 'o', 2.6, 4, dict(d=(.16, .66), x=(10, 20), size=2)), ('spots', '5', 3, 6, dict(d=(.3, .7), x=(11, 20)))],
        gill=20, eye=(4, 'i'), mouth=(23.4, -1, 'k', 7.7), pec=(19.4, 8.6, 5, 'g'), px={'O': [p for x in (24, 28, 32, 36, 40) for p in ((x, 8), (x, 9), (x + 1, 9), (x + 1, 10))], 'o': [(40, 10)], 'G': [(x + 2, 10) for x in (26, 30, 34)]}),
    threespine_stickleback=dict(ped=10, line=('f', '3', 'Vf'), finc='t', scallop=0,
        top=[(10.4, 7), (12, 6.4), (14, 5.9), (16.5, 5.7), (18.5, 5.5), (20.5, 5.6)], bot=[(10.4, 8.8), (12, 9.8), (15, 10.6), (18, 11), (20, 10.6)],
        fins=[R(12.2, 15.4), R(12, 15, belly=1, c='s', ray='S', out='EE'), R(17, 18, belly=1, n=2, cap=.1, c='r', out='RR')],
        tail=dict(wide=1.4, notch=8, c='s', ray='S', out='EE'), ramp=[(.2, 'V'), (.5, 't'), (.7, 's'), (1, 'w')],
        marks=[('bars', [11.6, 12.8, 14, 15.2, 16.4, 17.6], 1.2, 'V', dict(d=(.24, .66), taper=0)), ('patch', 'r', 20, 9.2, 8.6, 3, dict(over='swt')), ('patch', 'j', 20, 10.2, 6, 1)],
        gill=20, eye=(4, 'b', 44, 14), eye_low='B', mouth=(23, 0, '3', 7.8), pec=(19.4, 8.8, 5, 'W'), pec_line='S', px={'f': [p for x in (36, 40) for p in ((x, 6), (x, 7), (x, 8), (x + 1, 8), (x + 1, 9), (x + 1, 10))] + [(32, 8), (32, 9), (33, 9), (33, 10)]}),
    mottled_sculpin=dict(ped=10, line=('1', '1', 'M1'), finc='d', scallop=0,
        top=[(10.4, 6.2), (13, 5.6), (16, 5), (18, 3.7), (20, 3.1)], bot=[(10.4, 9.4), (13, 10), (17, 10.8), (21, 10.8)],
        fins=[L(11, 14.4, marks=[('spots', 'm', 2.6, 2)]), S(15, 18, 4, c='6', marks=[('band', 'M', .1, .5)]), L(11, 13, belly=1)],
        tail=dict(kind='round', marks=[('band', 'M', .25, .4), ('band', 'm', .62, .76)]), ramp=[(.2, 'M'), (.5, 'm'), (.68, 'h'), (.82, 'D'), (1, 'd')],
        marks=[('bars', [11.6, 14.6], [2.6, 3], 'M', dict(d=(0, .7), taper=.4)), ('spots', 'M', 2.8, 3, dict(d=(.2, .8), x=(10, 25), size=2))],
        gill=19.4, eye=(4, 'i'), mouth=(21.4, 1, '1', 8), pec=(18.6, 8.6, 9, 'y', .3, .9), pec_ray='A', pec_line='A'),
    banded_killifish=dict(ped=11, line=('O', '3', 'GO'), finc='g', scallop=0,
        top=[(11.6, 5.8), (14, 5.3), (18, 5.1), (22, 5.3)], bot=[(11.6, 9.4), (14, 10), (18, 10.6), (21, 10.2)],
        fins=[R(11.2, 15.4), R(12, 15, belly=1), R(17, 19, belly=1)],
        tail=dict(kind='round'), ramp=[(.2, 'o'), (.36, 'G'), (.46, 'g'), (.66, 'W'), (1, 'w')],
        marks=[('bars', [11.4, 12.7, 14, 15.3, 16.6, 17.9, 19.2], 1.2, 'o', dict(d=(.14, .74), taper=0, uneven=1))],
        gill=20.4, eye=(4, 'i'), mouth=(23.4, -1, 'k', 7.7), pec=(19.8, 8.6, 5, 'g')),
    blackstripe_topminnow=dict(ped=10, line=('M', '1', 'hM'), finc='d', scallop=0,
        top=[(10.6, 6), (13, 5.6), (17, 5.2), (22, 5.4)], bot=[(10.6, 9), (13, 9.9), (18, 10.4), (21, 9.8)],
        fins=[R(11, 15, c='D'), R(12, 15, belly=1), R(16, 18, belly=1)],
        tail=dict(kind='round'), ramp=[(.2, 'h'), (.42, 'D'), (.66, 'd'), (.76, 'c'), (1, 'w')],
        marks=[('rows', 'h', [.3], 4, dict(x=(11, 20))), ('stripe', 'k', .48, 2, dict(x=(10, 25))), ('rows', 'k', [.66], 4, dict(x=(11, 19)))],
        gill=19.8, gill_lit=0, eye=(4, 'i'), mouth=(22.6, -1, 'k', 7.1), pec=(19.2, 8.8, 5, 'd')),
    western_mosquitofish=dict(ped=13, line=('O', '3', 'GO'), finc='g', scallop=1,
        top=[(13.4, 5.6), (16, 5), (19, 4.6)], bot=[(13.2, 8.8), (14.2, 10.2), (15.6, 11.5), (17.6, 11.9), (20, 11.2)],
        fins=[R(13.8, 16.8, n=3, marks=[('spots', 'O', 2.8, 2)]), R(12.8, 14.6, belly=1, y=11.4)],
        tail=dict(kind='round', top=5.6, low=9.4, marks=[('spots', 'O', 2.8, 3)]), ramp=[(.18, 'o'), (.36, 'G'), (.54, 'g'), (.62, '7'), (.84, 'W'), (1, 'w')],
        marks=[('mesh', 'o', dict(d=(.12, .52), x=(12, 19), step=4, drop=2)), ('blots', [(15.4, 9.6, 1.5, 1.5)], 'E')],
        gill=18.8, eye=(4, 'i'), mouth=(21.8, -1, 'k', 6.6), pec=(17.8, 8, 5, 'g')),
    brook_silverside=dict(ped=10, line=('O', '3', 'GO'), finc='g', scallop=0, smooth=6,
        top=[(10.6, 6.2), (14, 5.7), (17, 5.4), (20, 5.4)], bot=[(10.6, 8.8), (13, 9.4), (17, 9.9), (20, 9.6)],
        fins=[S(16, 17.6, 2), R(12, 15), L(11, 16, belly=1, c='s', ray='S', out='EE')],
        tail=dict(wide=1.2, flare=0, notch=8.8), ramp=[(.2, 'G'), (.38, 'g'), (.56, '5'), (.74, 'W'), (1, 'w')],
        marks=[('stripe', 'w', .54, 1, dict(x=(10, 20))), ('stripe', 'S', .44, 1, dict(x=(10, 20), gaps=(7, 1))), ('rows', 'o', [.26], 3, dict(x=(10, 19)))],
        gill=19.2, eye=(4, 'W'), eye_low='S', mouth=(22, 0, '3', 7.6), pec=(18.6, 7.8, 5, '5')),
)


if __name__ == '__main__':
    folder = ROOT / 'scripture'
    text = (folder / 'fish-palette.js').read_text()
    palette = {**json.loads(text[text.index('{') : text.rindex('}') + 1]), **NEW_COLOURS}
    entries = ',\n'.join(f'  "{letter}": "{colour}"' for letter, colour in palette.items())
    (folder / 'fish-hd-palette.js').write_text(f'window.FISH_HD_PALETTE = {{\n{entries}\n}};\n')
    for number in range(1, 7):
        text = (folder / f'fish-{number}.js').read_text()
        fish = [dict(id=f['id'], rows=draw(f['rows'], SPECIES[f['id']])) for f in json.loads(text[text.index('concat(') + 7 : text.rindex(']') + 1]) if f['id'] in SPECIES]
        if not fish:
            continue
        blocks = ',\n'.join('  {\n    "id": "%s",\n    "rows": [\n%s\n    ]\n  }' % (f['id'], ',\n'.join(f'      "{row}"' for row in f['rows'])) for f in fish)
        (folder / f'fish-hd-{number}.js').write_text(f'window.FISH_HD = (window.FISH_HD || []).concat([\n{blocks}\n]);\n')
        print(f'fish-hd-{number}.js: {len(fish)} fish')
