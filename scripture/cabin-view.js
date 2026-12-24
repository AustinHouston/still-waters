// cabin-view.js — draws the painted cabin on the Trophies screen, the wooden plaques the fish hang on, and finds each plaque its place.
// The pictures are made by tools/cabin_scene.py into scripture/cabin/: ceiling.png (the roof, held to the top of the screen), wall.png
// (logs, repeats upward: the part that stretches), room-0..3.png (the hearth scene, held to the bottom, once for each breath of the
// firelight), door-*.png and far-*.png (the entryway to its left and the far end to its right, which scroll into view), fire.png and cabin-data.js (where everything goes). See DOCK-ART-NOTES.md. They are fetched on the first visit (want). If
// they cannot be, failed() turns true and app.js falls back on its older wall. What he has won for the room (furnish) is one picture each,
// item-*.png, fetched when it is first put there, and thumbs.png shows them all alone (thumb).
(function () {
  'use strict';

  const FLAME_MS = 165;           // one frame of flame: about six a second
  const BREATH_MS = 330;          // the glow moves at half the pace of the flames, so the wall never flutters
  const CLEAR_WALL = 90;          // art px of roof and wall to keep above the hearth scene when choosing the scale
  const ROOF_LEAST = 13;          // art px of roof a short screen still shows: the long beam and a little more
  const HANG_TOP = 6;             // art px of bare wall between the beam and the highest plaque
  const HANG_SIDE = 7;            // and at the sides
  const D = window.CABIN_DATA;
  const rooms = [];
  const plaques = new Map(); // 'w,h,tier,least' -> canvas
  let wall = null;
  let fire = null;
  let roof = null;
  let far = [];              // the same three pictures of the far end: wall, roof, room
  let door = [];             // and of the entryway
  const items = {};          // id -> its picture, or true while it is on its way
  let here = {};             // slot -> id: what stands in the room
  let alone = null;          // thumbs.png, or true while it is on its way
  let loaded = false;
  let asked = false;
  let failed = !D;

  const image = (src) => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = src; });
  const tell = () => window.dispatchEvent(new Event('stillwaters:cabin'));
  function want() {
    if (asked || !D) return;
    asked = true;
    failed = false;
    const names = ['wall', 'fire', 'ceiling', 'far-wall', 'far-ceiling', 'far-room', 'door-wall', 'door-ceiling', 'door-room'];
    for (let i = 0; i < D.rooms; i++) names.push('room-' + i);
    Promise.all(names.map((n) => image('cabin/' + n + '.png'))).then((imgs) => {
      wall = imgs[0];
      fire = imgs[1];
      roof = imgs[2];
      far = imgs.slice(3, 6);
      door = imgs.slice(6, 9);
      rooms.push(...imgs.slice(9));
      loaded = true;
      tell();
    }, () => { failed = true; tell(); });
  }
  window.addEventListener('online', () => { if (failed) { asked = false; want(); } });

  // What stands in the room: { slot: id }, as in state.room. An id nobody knows, or one in another's place, is nothing there.
  const SLOTS = ['rug', 'window', 'wall', 'floor', 'mantel_l', 'mantel_r', 'chair', 'table', 'hearth', 'ceiling', 'sill', 'nook', 'shelf', 'bench', 'bunk', 'bedside']; // back to front
  function furnish(map) {
    here = {};
    if (!D) return;
    SLOTS.forEach((slot) => {
      const id = (map || {})[slot];
      if (typeof id === 'string' && Object.prototype.hasOwnProperty.call(D.items, id) && D.items[id].slot === slot) here[slot] = id;
    });
    if (!here.table) here.table = 'bare_table'; // a mug and a book lie there until something is won
    Object.values(here).forEach((id) => {
      if (items[id]) return;
      items[id] = true;
      image('cabin/item-' + id + '.png').then((i) => { items[id] = i; tell(); }, () => { delete items[id]; });
    });
  }

  // One thing alone, as a small canvas in art px, at most 32 x 32. It is empty, but its right size, until thumbs.png is in (stillwaters:cabin).
  function thumb(id) {
    const c = document.createElement('canvas');
    const at = D && Object.prototype.hasOwnProperty.call(D.thumbs, id) ? D.thumbs[id] : [0, 1, 1];
    c.width = at[1];
    c.height = at[2];
    if (D && !alone) {
      alone = true;
      image('cabin/thumbs.png').then((i) => { alone = i; tell(); }, () => { alone = null; });
    } else if (alone && alone !== true) c.getContext('2d').drawImage(alone, at[0], 0, at[1], at[2], 0, 0, at[1], at[2]);
    return c;
  }

  // o: { now, reduced, sky: [top, bottom] }. The canvas is as high as its parent box and as wide as the whole room, which is wider than the
  // box and scrolls in it; the hearth stands in the middle of it, and home is how far to scroll for it to stand in the middle of the box.
  // Returns the scale (CSS px per art px) and the stretch of clear wall for plaques, in CSS px from the canvas's top-left. hang.w and hang.h
  // are the part over the hearth: a plaque's place is kept as a share of those, so it stays where it was however long the wall is. The wall
  // goes on to the left as far as -back and to the right as far as wide; deep is how low it goes from `from` on, over the low furniture there.
  // over is the middle of the mantel.
  function draw(c, o) {
    const cw = c.parentElement.clientWidth;
    const ch = c.parentElement.clientHeight;
    if (!cw || !ch) return null;
    // As large as the width allows, but never so large that a wide, low window has no wall left to hang fish on.
    const scale = Math.max(2, Math.min(Math.floor(cw / (D.safe[1] - D.safe[0])), Math.floor(ch / (D.band + CLEAR_WALL))));
    const V = Math.ceil(cw / scale);
    const H = Math.ceil(ch / scale);
    const W = D.left + D.wide; // the app is never so wide that all of it shows
    const at = D.left - Math.round((V - D.w) / 2); // the first column on the screen when he comes in
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
      c.style.width = W * scale + 'px';
      c.style.height = H * scale + 'px';
      c._cabin = null;
    }
    const eaves = Math.max(ROOF_LEAST, Math.min(D.ceiling.h, Math.round((H - 230) * 0.32))); // the roof comes down this far: taller screens see more of it
    paint(c, eaves, o, D.left);
    const top = eaves + HANG_TOP;
    const over = D.left - at + D.fire.x + D.fire.w / 2 - HANG_SIDE;
    const h = Math.max(0, (H - D.band - top) * scale);
    return {
      scale: scale,
      home: at * scale,
      hang: { x: (at + HANG_SIDE) * scale, back: at * scale, y: top * scale, w: cw - 2 * HANG_SIDE * scale, h: h, over: over * scale, wide: (W - at - 2 * HANG_SIDE) * scale, deep: h + (D.far.foot - (D.h - D.band)) * scale, from: (D.left - at + D.far.from - HANG_SIDE) * scale },
    };
  }

  // One part of the room at one canvas px per art px, with a low wall so that all its places show: for the closet. The caller sizes it with CSS.
  // o.look: the slot to look at; without one, the hearth. The picture glides there.
  const PREVIEW = { w: 188, h: 206, eaves: 42 };
  const GLIDE_MS = 420;
  function preview(c, o) {
    if (!D) return;
    want();
    const W = o.wide || PREVIEW.w;
    if (c.width !== W || c.height !== PREVIEW.h) {
      c.width = W;
      c.height = PREVIEW.h;
      c._cabin = null;
    }
    const t = o.look && Object.values(D.items).find((i) => i.slot === o.look);
    const to = t && t.x >= D.w ? Math.min(D.wide - W, Math.round(t.x + t.w / 2 - W / 2)) : Math.round((D.w - W) / 2);
    if (glide.to !== to) glide = { from: glide.at === undefined || o.reduced ? to : glide.at, to: to, t0: o.now };
    const far = Math.min(1, (o.now - glide.t0) / GLIDE_MS);
    glide.at = Math.round(glide.from + (to - glide.from) * far * far * (3 - 2 * far));
    paint(c, PREVIEW.eaves, o, -glide.at);
    return far < 1; // still on its way
  }
  let glide = {};

  // Paint the room into a canvas whose size is in art px. The hearth scene stands on its bottom edge, the roof hangs from its top.
  function paint(c, eaves, o, ox) { // ox: where the picture's first column stands
    const W = c.width;
    const H = c.height;
    const ctx = c.getContext('2d');
    if (!loaded) { // the wall's own dark, until the pictures are in
      ctx.fillStyle = D.dark;
      ctx.fillRect(0, 0, W, H);
      return;
    }
    if (!here.table) furnish(here);
    const oy = H - D.h;
    const flame = o.reduced ? 0 : Math.floor(o.now / FLAME_MS) % D.fire.frames;
    const breath = o.reduced ? 0 : Math.floor(o.now / BREATH_MS) % D.rooms;
    const things = SLOTS.filter((slot) => items[here[slot]] && items[here[slot]] !== true).map((slot) => {
      const t = D.items[here[slot]];
      return { id: here[slot], t: t, x: ox + t.x, y: (slot === 'ceiling' ? eaves : oy) + t.y, frame: o.reduced ? 0 : Math.floor(o.now / (t.ms || 1000)) % t.frames, roof: slot === 'ceiling', pet: slot === 'hearth' };
    });
    const seen = [ox, flame, breath, o.sky, things.map((i) => i.id + i.frame)].join();
    if (c._cabin === seen) return; // nothing has moved since the last call
    c._cabin = seen;

    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // a. The wall above the hearth scene, one repeat on another.
    for (let y = oy - D.tile; y > -D.tile; y -= D.tile) { ctx.drawImage(door[0], ox - D.left, y); ctx.drawImage(wall, ox, y); ctx.drawImage(far[0], ox + D.w, y); }

    // b. The sky, then the room over it: the window panes are only a thin film with the far shore in it.
    [D.window, D.window2, D.panes].forEach((g) => {
      const sky = ctx.createLinearGradient(0, oy + g.y, 0, oy + g.y + g.h);
      sky.addColorStop(0, o.sky[0]);
      sky.addColorStop(1, o.sky[1]);
      ctx.fillStyle = sky;
      ctx.fillRect(ox + g.x, oy + g.y, g.w, g.h);
    });
    ctx.drawImage(door[2], ox - D.left, oy);
    ctx.drawImage(rooms[breath], ox, oy);
    ctx.drawImage(far[2], ox + D.w, oy);

    // c. The flames.
    ctx.drawImage(fire, flame * D.fire.w, 0, D.fire.w, D.fire.h, ox + D.fire.x, oy + D.fire.y, D.fire.w, D.fire.h);

    // d. The roof, with its shadow on the wall.
    ctx.drawImage(door[1], ox - D.left, eaves - D.ceiling.h);
    ctx.drawImage(roof, ox, eaves - D.ceiling.h);
    ctx.drawImage(far[1], ox + D.w, eaves - D.ceiling.h);

    // e. What he has won, back to front, each with its small stepped glow if it gives light. Under a low roof nothing hangs from it.
    things.forEach((i) => {
      if (i.roof && eaves < D.ceiling.least) return;
      ctx.drawImage(items[i.id], i.frame * i.t.w, 0, i.t.w, i.t.h, i.x, i.y, i.t.w, i.t.h);
      (i.t.glow || []).forEach((g) => shine(ctx, ox + g[0], (i.roof ? eaves : oy) + g[1], g[2]));
    });
    [D.lamp, D.porch].forEach((l) => shine(ctx, ox + l[0], oy + l[1], l[2] + breath % 2)); // and the lamp on the workbench, and the lantern by the door
  }
  function shine(ctx, x, y, reach) {
    ctx.fillStyle = 'rgba(255, 190, 104, 0.055)';
    [0.32, 0.52, 0.74, 1].forEach((share) => {
      const r = Math.round(reach * share);
      for (let d = -r; d <= r; d++) {
        const half = Math.round(Math.sqrt(r * r - d * d));
        ctx.fillRect(x - half, y + d, half * 2 + 1, 1);
      }
    });
  }

  // Each tier's colours: the face and its grain, the moulding's lit and shaded sides, the groove inside it, and for the special ones a metal
  // edge outside. The boards are lighter than anything else on the wall, so they and their fish are what the eye finds first.
  const WOOD = {
    common: { face: '#a47c56', grain: '#98714e', lit: '#c69f70', dark: '#6f5140', groove: '#8a6547' },
    rare: { face: '#7f5a47', grain: '#745040', lit: '#9c7256', dark: '#523934', groove: '#664639', metal: '#e2ba70', metalDark: '#aa8145' },
    legend: { face: '#8a5343', grain: '#7e4a3d', lit: '#a96b52', dark: '#54302f', groove: '#6b3d36', metal: '#ffd877', metalDark: '#cc963f' },
  };
  const MARGIN = { x: 7, top: 5, foot: 7 }; // wood round the fish's painted box; the foot has room for the plate
  const PLATE_OVER = 11;                    // CSS px the brass plate laps over the board's foot, so the two hang as one thing
  const BITE = 4;                           // the radius of the scoop out of each corner

  // Where the fish's painted box sits inside its plaque. w and h are the box in art px of the wall, that is, of the 32 x 16 fish: a finer
  // drawing of the fish gives its own box divided by its fineness (27.5 is fine, the board is whole), and hangs at the same size. least: the board's smallest width in art px, as given to plaque().
  const plaqueInset = (w, h, tier, least) => ({ x: MARGIN.x + Math.max(0, Math.ceil(((least || 0) - Math.ceil(w) - MARGIN.x * 2) / 2)), y: MARGIN.top + (tier === 'legend' ? 2 : 0) });

  // A mounting board for a fish whose painted box is w x h: thin moulding, scooped corners, a groove inside the edge. Rare ones have a brass edge;
  // legendary ones a gold edge, a low crest and four gilt studs; rare ones two of brass. The lowest row and the last column are its shadow on the wall.
  function plaque(w, h, tier, least) {
    const key = [w, h, tier, least || 0].join();
    if (plaques.has(key)) return plaques.get(key);
    const T = WOOD[tier];
    const crest = tier === 'legend' ? 2 : 0;
    const PW = Math.ceil(w) + plaqueInset(w, h, tier, least).x * 2;
    const PH = Math.ceil(h) + MARGIN.top + MARGIN.foot + crest;
    const c = document.createElement('canvas');
    c.width = PW + 1;
    c.height = PH + 1;
    const ctx = c.getContext('2d');
    const inside = (x, y) => {
      if (x < 0 || y < 0 || x >= PW || y >= PH) return false;
      if (y < crest) return Math.abs(x + 0.5 - PW / 2) < PW * 0.2 + y * 2; // the crest: a low step over the middle
      const dx = Math.min(x, PW - 1 - x);
      const dy = Math.min(y - crest, PH - 1 - y);
      return Math.hypot(dx + 0.5, dy + 0.5) > BITE - 0.2;
    };
    // How deep a spot lies inside the board, up to 4, and whether its nearest edge is a lit one (up and left).
    const deep = (x, y) => { for (let d = 1; d < 4; d++) if (!inside(x - d, y) || !inside(x + d, y) || !inside(x, y - d) || !inside(x, y + d) || !inside(x - d + 1, y - d + 1) || !inside(x + d - 1, y + d - 1) || !inside(x + d - 1, y - d + 1) || !inside(x - d + 1, y + d - 1)) return d; return 4; };
    const bright = (x, y, d) => !inside(x - d, y) || !inside(x, y - d);
    const dot = (x, y, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, 1, 1); };
    const rim = T.metal ? 1 : 0;
    for (let y = 0; y <= PH; y++) {
      for (let x = 0; x <= PW; x++) {
        if (!inside(x, y)) {
          if (inside(x - 1, y - 1) || inside(x, y - 1)) dot(x, y, 'rgba(14, 10, 20, 0.6)');
          continue;
        }
        const d = deep(x, y);
        let color = (y * 5 + Math.floor((x + y * 7) / 11)) % 5 === 0 ? T.grain : T.face;
        if (rim && d === 1) color = bright(x, y, 1) ? T.metal : T.metalDark;
        else if (d === 1 + rim) color = bright(x, y, d) ? T.lit : T.dark;
        else if (d === 2 + rim) color = T.groove;
        dot(x, y, color);
      }
    }
    if (tier === 'legend') [[4, crest + 4], [PW - 5, crest + 4], [4, PH - 5], [PW - 5, PH - 5]].forEach((at) => { dot(at[0], at[1], '#fff0c0'); });
    if (tier === 'rare') [3, PW - 4].forEach((x) => { dot(x, PH >> 1, T.metal); });
    plaques.set(key, c);
    return c;
  }

  // ---------- where plaques hang ----------

  const GAP = 12;         // CSS px, the least bare wall between two plaques in a laid-out wall, and between a plaque and the end of it
  const LOOSE = [34, 30]; // and the most, across and down, before the group draws together in the middle instead of spreading out

  // Lay plaques out in tidy rows, every plate of a row on one line. Rows of the same length stand in columns; a shorter one is centred
  // between the plaques of its neighbours. sizes: [{ w, h, x, y }] in CSS px, w and h the whole trophy with its plate; x and y, where given,
  // are where it hangs now, and keep its place in the order. area: { w, h, over }, over being the middle of the mantel: a single row hangs
  // low, over the fire, and more rows fill the wall from there up.
  // Returns [{ x, y } or null] in the order given, top-left corners inside the area; null where the wall had no more room.
  function places(sizes, area) {
    const order = sizes.map((_, i) => i);
    const band = (i) => Math.round(sizes[i].y / (area.h / 4));
    if (sizes.every((s) => s.x !== undefined)) order.sort((a, b) => band(a) - band(b) || sizes[a].x - sizes[b].x || a - b);
    const out = sizes.map(() => null);
    for (let n = order.length; n > 0; n--) { // all of them if they fit, else as many of the first as do
      const some = order.slice(0, n);
      const wide = some.slice().sort((a, b) => sizes[b].w - sizes[a].w || a - b);
      const paired = wide.map((_, i) => (i % 2 ? wide[n - 1 - (i >> 1)] : wide[i >> 1])); // the widest beside the narrowest, when his order leaves no room
      const rows = rowsFor(some, sizes, area) || rowsFor(paired, sizes, area) || rowsFor(some.slice().sort((a, b) => sizes[b].h - sizes[a].h || a - b), sizes, area);
      if (!rows) continue;
      const highs = rows.map((row) => Math.max(...row.map((i) => sizes[i].h)));
      const tall = highs.reduce((a, b) => a + b);
      const down = Math.min(LOOSE[1], (area.h - tall) / (rows.length + 1));
      const spare = area.h - tall - down * (rows.length - 1);
      const lone = rows.length === 1 && area.over; // over the fire
      const columns = rows.length > 1 && rows.every((row) => row.length === rows[0].length) ? rows[0].map((_, c) => Math.max(...rows.map((row) => sizes[row[c]].w))) : null;
      const aligned = columns && columns.reduce((a, b) => a + b) + GAP * (columns.length - 1) <= area.w;
      let y = spare * [0, 0.8, 0.6][rows.length] || spare * 0.5;
      rows.forEach((row, r) => {
        const cells = aligned ? columns : row.map((i) => sizes[i].w);
        const sum = cells.reduce((a, b) => a + b);
        const gap = Math.max(GAP, Math.min(LOOSE[0], (area.w - sum) / (row.length + 1)));
        const slack = area.w - sum - gap * (row.length - 1);
        let x = lone ? Math.max(0, Math.min(slack, area.over - (area.w - slack) / 2)) : slack / 2;
        row.forEach((i, c) => {
          out[i] = { x: Math.round(x + (cells[c] - sizes[i].w) / 2), y: Math.round(y + highs[r] - sizes[i].h) };
          x += cells[c] + gap;
        });
        y += highs[r] + down;
      });
      break;
    }
    return out;
  }

  // Every way to break the list into rows that fit, scored: roomy in both directions, and neighbouring rows of the same length or one apart.
  function rowsFor(list, sizes, area) {
    let best = null;
    const step = (from, rows, tall, tight) => {
      if (best && Math.min(tight, LOOSE[0]) + 6 * list.length + 20 < best.score) return;
      if (from === list.length) {
        const down = (area.h - tall) / (rows.length + 1);
        if (rows.length > 1 && down < GAP || down < 0) return;
        let score = Math.min(tight, down, LOOSE[1]) + (list.length === 2 && rows.length === 1 ? 20 : 0); // two hang side by side
        rows.forEach((row, r) => { if (r) score += [2, 5, -4][Math.min(2, Math.abs(row.length - rows[r - 1].length))]; });
        if (!best || score > best.score) best = { rows: rows, score: score };
        return;
      }
      let wide = 0;
      let high = 0;
      for (let to = from; to < list.length; to++) {
        wide += sizes[list[to]].w;
        high = Math.max(high, sizes[list[to]].h);
        const gap = (area.w - wide) / (to - from + 2);
        if (wide + GAP * (to - from) > area.w) return;
        if (tall + high <= area.h) step(to + 1, rows.concat([list.slice(from, to + 1)]), tall + high, to > from ? Math.min(tight, gap) : tight);
      }
    };
    step(0, [], 0, LOOSE[0]);
    return best && best.rows;
  }

  // The best free place for one more plaque on a wall the owner has arranged by hand: the spot with the most air round it, the nearest to the
  // middle of the wall among equals. taken: [{ x, y, w, h }]. area: { w, h, x }, x being where it begins if not at 0. Returns { x, y } or null when nothing is left.
  function spot(size, taken, area) {
    let best = null;
    const x0 = area.x || 0;
    for (let y = 0; y + size.h <= area.h; y += 6) {
      for (let x = x0; x + size.w <= area.w; x += 6) {
        const air = taken.reduce((least, t) => Math.min(least, Math.max(t.x - x - size.w, x - t.x - t.w, t.y - y - size.h, y - t.y - t.h)), 24);
        if (air < 4) continue;
        const edge = Math.min(x - x0, y, area.w - x - size.w, area.h - y - size.h, 12) * 0.5;
        const score = air + edge - Math.hypot((x - x0 + size.w / 2) / (area.w - x0) - 0.5, (y + size.h / 2) / area.h - 0.42) * 14;
        if (!best || score > best.score) best = { x: x, y: y, score: score };
      }
    }
    return best && { x: best.x, y: best.y };
  }

  // Where a plaque dropped at x, y comes to rest: there, if it touches no other, else the nearest place that is clear. size, taken and area
  // as for spot(). Returns { x, y } or null when the wall has no room for it.
  function rest(size, at, taken, area) {
    const clear = (x, y) => taken.every((t) => x + size.w + 4 <= t.x || t.x + t.w + 4 <= x || y + size.h + 4 <= t.y || t.y + t.h + 4 <= y);
    if (clear(at.x, at.y)) return { x: at.x, y: at.y };
    let best = null;
    for (let y = 0; y + size.h <= area.h; y += 3) {
      for (let x = area.x || 0; x + size.w <= area.w; x += 3) {
        const far = Math.hypot(x - at.x, y - at.y);
        if ((!best || far < best.far) && clear(x, y)) best = { x: x, y: y, far: far };
      }
    }
    return best && { x: best.x, y: best.y };
  }

  window.CabinView = {
    version: D ? D.version : 0, want: want, loaded: () => loaded, failed: () => failed, draw: draw, furnish: furnish, thumb: thumb, preview: preview, previewSize: PREVIEW,
    plaque: plaque, plaqueInset: plaqueInset, plateOver: PLATE_OVER, places: places, spot: spot, rest: rest,
  };
})();
