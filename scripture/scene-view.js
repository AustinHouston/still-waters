// scene-view.js — draws the painted dock scene on the Today screen.
// The pictures are made by tools/dock_scene.py into scripture/scene/: bg-<phase>.png and fg-<phase>.png (one image pixel per art
// pixel), pieces-<phase>.png (the moving pieces: the man, the float, the lantern, the heron) and scene-data.js (where everything goes).
// The order things are drawn in is the same as the script's own mock, so the app shows what the artist saw. See DOCK-ART-NOTES.md.
// What he wears is set with SceneView.wear(); his clothes are in wear-<phase>.png, fetched only once he wears something he has won.
// Where he fishes is set with SceneView.place(): the places he can win are made by tools/place_scenes.py, each a folder of bg and fg pictures
// (the animal that lives there is under its fg) and an entry in places-data.js. Only the pictures of the chosen place are fetched.
// Two things in it answer him: the water, where he touches it (touch()), and the night sky, which has a star for every verse he keeps, at spots
// that tools/star_spots.py found open in each painted sky (scene/stars-data.js).
// If the pictures cannot be fetched, a won place gives way to the home lake; if that fails too, failed(phase) turns true and app.js falls
// back on its older drawn scene.
(function () {
  'use strict';

  const PHASES = ['dawn', 'day', 'golden', 'dusk', 'night'];
  const LAMPLIGHT = ['golden', 'dusk', 'night']; // when the lit lantern throws a halo
  const FLIGHT_MS = 5200;                        // the heron's flight out of the picture
  const RING_MS = 1700;                          // a ring on the water, from the touch until it is gone
  const NEAR = 30;                               // art pixels: a fish this close to a touch comes to see what it was
  const WARY = 74;                               // and one this close gives way a little
  const COME = { in: 1000, stay: 3400, out: 1700 }; // the fish that comes: on its way, up at the surface, and back to where it was going
  const GIVE = { in: 320, stay: 420, out: 1900 };   // the ones that give way
  const LOW_SKY = 47;                            // art row: from here down the sky is on every phone, however many verses the week has room for
  const RISE_MS = 2000;                          // a new star's way up from the water to its place
  const FLARE_MS = 900;                          // and how long it burns brighter there
  const STARLIGHT = { dusk: '#ffe3b4', night: '#ffe0ae' }; // the lantern's own light, paler: the hours that have stars
  const D = window.SCENE_DATA;
  const HERE = new URL('.', document.currentScript.src).href; // the pictures are beside this file, whichever page loads it
  const PLACES = window.PLACES_DATA || { thumbs: { ids: [] } };
  const art = {};    // place|phase -> { bg, fg, pieces }, once its pictures are in; the home lake's place is ''
  const asked = {};  // the same -> 'loading' or 'failed'
  let chosen = '';   // where he fishes: a place's id, or '' at home
  const sheets = {}; // 'wear-<phase>' or 'wear-thumbs' -> its picture, once it is in
  const coming = {}; // the same names -> the promise of it
  const missed = []; // the ones that could not be fetched
  let worn = {};     // slot -> prize id, only for what he wears besides his plain clothes
  let dressed = {};  // phase + pose -> him in those clothes, drawn once

  // The pictures of one time of day are fetched when it is first shown; once those are in, the other hours follow while nothing else is
  // going on, so the dock is there when the light changes. A 'stillwaters:scene' event says that a phase is in, or could not be fetched.
  const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 1500);
  const image = (src) => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = HERE + src; });
  const tell = () => window.dispatchEvent(new Event('stillwaters:scene'));
  function want(p, where = chosen) {
    const key = where + '|' + p;
    if (!D || art[key] || asked[key]) return;
    asked[key] = 'loading';
    if (Object.keys(worn).length) sheet('wear-' + p);
    const from = 'scene/' + (where ? where + '/' : '');
    Promise.all([from + 'bg-' + p, from + 'fg-' + p, 'scene/pieces-' + p].map((name) => image(name + '.png'))).then((imgs) => {
      art[key] = { bg: imgs[0], fg: imgs[1], pieces: imgs[2] };
      delete asked[key];
      tell();
      idle(() => { const next = where === chosen && PHASES.find((o) => !art[where + '|' + o] && !asked[where + '|' + o]); if (next) want(next, where); });
    }, () => { asked[key] = 'failed'; if (where) want(p, ''); tell(); });
  }
  // id: state.place. An id nobody knows is the home lake.
  function place(id) {
    const next = typeof id === 'string' && id.startsWith('place_') && Object.prototype.hasOwnProperty.call(PLACES, id) ? id : '';
    if (next === chosen) return;
    chosen = next;
    setTimeout(tell);
  }
  const at = (p) => (asked[chosen + '|' + p] === 'failed' ? '' : chosen); // where he can be drawn at that hour: at home, if the place's pictures cannot be fetched
  const artOf = (p) => art[at(p) + '|' + p];
  // One of the clothes pictures. If it cannot be fetched he keeps his plain clothes until again() below asks once more.
  function sheet(name) {
    coming[name] = coming[name] || image('scene/' + name + '.png').then((img) => { sheets[name] = img; setTimeout(tell); return img; }, (e) => { missed.push(name); throw e; });
    coming[name].catch(() => {});
    return coming[name];
  }

  // map: { hat, coat, neck, legs, boots, rod } -> prize id, as in state.wear. A missing or unknown id is the plain look.
  function wear(map) {
    const next = {};
    if (D) ['hat', 'coat', 'neck', 'legs', 'boots', 'rod'].forEach((slot) => { const id = map && map[slot]; if (D.wear_thumbs.ids.includes(id) && id.split('_')[0] === slot) next[slot] = id; });
    if (JSON.stringify(next) === JSON.stringify(worn)) return;
    worn = next;
    dressed = {};
    if (Object.keys(worn).length) new Set(Object.keys(art).map((key) => key.split('|')[1])).forEach((p) => sheet('wear-' + p));
    setTimeout(tell);
  }
  // Him in one pose, in what he wears now, the size of an angler piece. Null while he is plain or the clothes are on their way.
  function dress(p, pose, always) {
    if (!always && !Object.keys(worn).length) return null;
    const img = sheets['wear-' + p];
    if (!img) { sheet('wear-' + p); return null; }
    if (dressed[p + pose]) return dressed[p + pose];
    const c = document.createElement('canvas');
    c.width = D.pieces['angler_' + pose].w;
    c.height = D.pieces['angler_' + pose].h;
    const g = c.getContext('2d');
    D.wear_order.forEach((layer) => {
      const id = layer === 'head' ? 'head' : layer === 'legs_over' ? worn.legs + '_over' : worn[layer] || 'plain_' + layer;
      const b = D.wear[id] && D.wear[id][pose];
      if (b) g.drawImage(img, b[0], b[1], b[2], b[3], b[4], b[5], b[2], b[3]);
    });
    dressed[p + pose] = c;
    return c;
  }
  // A new canvas each time, in art pixels. If its picture is still on the way it is blank and fills itself in when that arrives.
  function filled(w, h, name, paint) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const go = (img) => paint(c.getContext('2d'), img);
    if (sheets[name]) go(sheets[name]); else sheet(name).then(go, () => {});
    return c;
  }
  // A place, small: the whole of it (84 x 52), or a square of it as the picture of a prize. 'home' is the lake at home.
  function view(id, square) {
    const T = PLACES.thumbs;
    const i = T.ids.indexOf(id);
    if (i < 0) return null;
    const cut = square ? [T.badge[i][0], T.badge[i][1], T.side, T.side] : [0, 0, T.w, T.h];
    return filled(cut[2], cut[3], 'places-thumbs', (g, img) => g.drawImage(img, cut[0], i * T.h + cut[1], cut[2], cut[3], 0, 0, cut[2], cut[3]));
  }
  // One prize by itself, 24 x 24, or a square of a place. Null for an id that is neither.
  function thumb(id) {
    if (PLACES.thumbs.ids.includes(id)) return view(id, true);
    const i = D ? D.wear_thumbs.ids.indexOf(id) : -1;
    if (i < 0) return null;
    const n = D.wear_thumbs.size;
    return filled(n, n, 'wear-thumbs', (g, img) => g.drawImage(img, i % D.wear_thumbs.across * n, Math.floor(i / D.wear_thumbs.across) * n, n, n, 0, 0, n, n));
  }
  // Him sitting and waiting, rod in hand, as he is dressed now, in daylight and without the scene. The empty rows above his rod are cut off.
  function figure() {
    if (!D) return null;
    const box = D.pieces.angler_idle;
    const cut = D.place.rod_tip.idle[1] - D.place.angler[1] - 5; // a little over the rod's tip, for a crook
    return filled(box.w, box.h - cut, 'wear-day', (g) => g.drawImage(dress('day', 'idle', true), 0, -cut));
  }

  // A picture that could not be fetched is asked for again when there may be a network again.
  function again() { missed.splice(0).forEach((name) => { delete coming[name]; }); const lost = Object.keys(asked).filter((key) => asked[key] === 'failed'); lost.forEach((key) => { delete asked[key]; }); if (lost.length || Object.keys(worn).length) tell(); }
  window.addEventListener('online', again);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });

  // What moves in some of the places, behind him: falling water, smoke, a bed of coals, the beam of a lighthouse. Held still it is all in the picture.
  function behind(ctx, T, o) {
    const beat = o.reduced ? 0 : Math.floor(o.now / 250);
    if (T.falls) {
      T.falls.forEach(([x0, x1, y0, y1], k) => {
        for (let i = 0; i < (x1 - x0) * 0.7; i++) {
          const long = 3 + i * 5 % 6;
          const y = y0 + (i * 29 + (o.reduced ? 0 : Math.floor(o.now / 38))) % (y1 - y0 - long);
          ctx.fillStyle = i % 3 ? 'rgba(255, 255, 255, 0.4)' : 'rgba(70, 116, 130, 0.28)';
          ctx.fillRect(x0 + (i * 7 + k) % (x1 - x0), y, 1, long);
        }
      });
    }
    if (T.beam && (o.phase === 'dusk' || o.phase === 'night')) { // it comes round once in nine seconds: to the left, away from us, to the right
      const turn = o.reduced ? 0.08 : o.now % 9000 / 9000;
      const wide = Math.cos(turn * 2 * Math.PI);
      const reach = Math.round(-wide * 190);
      if (Math.abs(wide) > 0.12) {
        ctx.fillStyle = 'rgba(255, 233, 168, 0.13)';
        for (let i = 4; i < Math.abs(reach); i += 2) {
          const half = 1 + Math.floor(i * 0.075);
          for (let ring = 0; ring < 2; ring++) ctx.fillRect(T.beam[0] + (reach < 0 ? -i - 2 : i), T.beam[1] - (half >> ring), 2, (half >> ring) * 2 + 1);
        }
      }
      ctx.fillStyle = '#fff6d0';
      ctx.fillRect(T.beam[0] - 2, T.beam[1] - 1, 5, 3);
    }
    if (T.embers) {
      ['#7c2f22', '#c94f26', '#f59a3c', '#ffd27a'].forEach((color, i) => { ctx.fillStyle = color; ctx.fillRect(T.embers[0] - 3 + i + (beat + i) % 2, T.embers[1] + (i < 2 ? 1 : 0), 6 - i * 2 || 1, 1); });
      if (o.phase === 'dusk' || o.phase === 'night' || o.phase === 'dawn') { ctx.fillStyle = 'rgba(255, 170, 80, 0.16)'; [7, 4].forEach((r) => ctx.fillRect(T.embers[0] - r, T.embers[1] - r + 2, r * 2 + 1, r)); }
    }
    if (T.smoke) {
      ctx.fillStyle = o.phase === 'night' ? 'rgba(160, 172, 210, 0.3)' : 'rgba(255, 255, 255, 0.4)';
      for (let i = 0; i < 9; i++) {
        const up = o.reduced ? i * 4 : (o.now / 210 + i * 4) % 36;
        const size = up < 10 ? 1 : up < 22 ? 2 : 3;
        ctx.globalAlpha = 1 - up / 38;
        ctx.fillRect(Math.round(T.smoke[0] + up * 0.35 + Math.sin(up / 6 + (o.reduced ? 0 : o.now / 4000)) * 2), Math.round(T.smoke[1] - up), size, size > 1 ? size - 1 : 1);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------- the stars ----------
  // Every verse has its own spot in each sky, found from its id. When an older star has that spot already, it takes the next free one,
  // so a new star never moves an old one. A phone cuts off the top of the picture, so the sky fills from the hills upward: the low part, which
  // every phone shows, comes first. A sky that is full takes no more.
  const lowFirst = {}; // place -> its spots, the low ones and then the rest
  function spotsOf(p, stars) {
    const place = at(p) || 'home';
    const [low, high] = lowFirst[place] || (lowFirst[place] = [true, false].map((low) => ((window.STARS_DATA || {})[place] || []).filter((s) => (s[1] >= LOW_SKY) === low)));
    const taken = new Set();
    return stars.slice(0, low.length + high.length).map((s, n) => {
      const spots = n < low.length ? low : high;
      let h = 7;
      for (let i = 0; i < s.id.length; i++) h = (h * 31 + s.id.charCodeAt(i)) >>> 0;
      let k = h % spots.length;
      while (taken.has(spots[k])) k = (k + 1) % spots.length;
      taken.add(spots[k]);
      return spots[k];
    });
  }
  // The ids of those stars whose spot is inside the picture as this canvas shows it.
  function inSight(c, p, stars) {
    const w = c._was;
    return new Set(w ? stars.filter((s, i) => { const spot = spotsOf(p, stars)[i]; return spot && spot[1] + w.oy >= 1 && spot[0] + w.ox >= 1 && spot[0] + w.ox < w.wide - 1; }).map((s) => s.id) : []);
  }
  // One star. The longer its verse has been kept the brighter it is; a rare fish's has a soft edge, a legendary one's is a small cross.
  // At dusk they show high up first, where it is darkest.
  function star(g, x, y, s, p, more) {
    const bright = Math.min(1, (0.5 + 0.5 * s.bright) * (p === 'dusk' ? 0.6 * (1 - 0.75 * y / 60) : 1) * (more || 1));
    const arm = (reach, alpha) => { g.globalAlpha = alpha; for (let i = 1; i <= reach; i++) { g.fillRect(x - i, y, 1, 1); g.fillRect(x + i, y, 1, 1); g.fillRect(x, y - i, 1, 1); g.fillRect(x, y + i, 1, 1); } };
    if (s.tier === 'legend') arm(2, bright * 0.3);
    if (s.tier !== 'common') arm(1, bright * 0.38);
    g.globalAlpha = bright;
    g.fillRect(x, y, 1, 1);
    g.globalAlpha = 1;
  }
  let sky = { key: '' }; // the stars of the sky last shown, drawn once: { key, img, spots }
  function skyOf(p, stars, color) {
    const key = at(p) + '|' + p + '|' + stars.map((s) => s.id + s.bright + s.tier + (s.from === undefined)).join();
    if (sky.key === key) return sky;
    const img = document.createElement('canvas');
    img.width = D.w;
    img.height = D.waterline;
    const g = img.getContext('2d');
    g.fillStyle = color;
    const spots = spotsOf(p, stars);
    spots.forEach((at, i) => { if (stars[i].from === undefined) star(g, at[0], at[1], stars[i], p); });
    sky = { key: key, img: img, spots: spots };
    return sky;
  }

  // ---------- a touch on the water ----------
  // x and y: CSS pixels from the top-left of its box. Returns which of o.fish comes to see, -1 when none does, or null when that is not water.
  function touch(c, x, y, now) {
    const w = c._was;
    if (!w) return null;
    const px = x / w.scale - w.ox;
    const py = (y - w.top) / w.scale - w.oy;
    if (py < D.waterline - 1) return null;
    const middle = (f) => [f.x + f.w / 2, f.y + f.h / 2];
    const off = w.fish.map((f) => Math.hypot(Math.max(0, Math.abs(middle(f)[0] - px) - f.w / 2), Math.max(0, Math.abs(middle(f)[1] - py) - f.h / 2)));
    const best = off.indexOf(Math.min(...off));
    const comes = best >= 0 && off[best] <= NEAR ? best : -1;
    c._rings = (c._rings || []).filter((r) => now - r.t0 < RING_MS).slice(-2).concat({ x: Math.round(px), y: Math.max(D.waterline + 1, Math.round(py)), t0: now });
    c._stir = w.fish.map((f, i) => {
      const side = middle(f)[0] <= px ? 1 : -1; // which way the touch is from here
      if (i === comes) return { t0: now, by: COME, from: f, x: Math.max(1 - w.ox, Math.min(w.wide - w.ox - f.w - 1, Math.round(side > 0 ? px - f.w + 4 : px - 4))), y: Math.max(D.waterline + 2, Math.round(Math.min(f.y, py - f.h / 2))), left: side < 0, up: true };
      if (off[i] > WARY) return null;
      const shy = 1 - off[i] / WARY;
      return { t0: now, by: GIVE, from: f, x: Math.round(f.x - side * (4 + 14 * shy)), y: f.y + 3, left: side > 0 };
    });
    return comes;
  }
  // Where a stirred fish is now, between its own slow path and where the touch sent it. 'moving' asks for every frame.
  function stirred(s, path, now, still) {
    const t = now - s.t0;
    const { in: come, stay, out } = s.by;
    if (t >= come + stay + out) return null;
    if (still) return t < come + stay && s.up ? Object.assign({}, path, { up: 1 }) : null; // it does not move, but it still shows itself
    if (t < come + stay) {
      const k = 1 - Math.pow(1 - Math.min(1, t / come), 3);
      const start = s.up ? Math.sin(Math.min(1, t / 240) * Math.PI) * 3 * (s.left ? 1 : -1) : 0; // it starts at the touch, then turns to look
      return { x: Math.round(s.from.x + (s.x - s.from.x) * k + start), y: Math.round(s.from.y + (s.y - s.from.y) * k), left: s.left, up: s.up ? k : -k, moving: t < come };
    }
    const u = (t - come - stay) / out;
    const k = u * u * (3 - 2 * u);
    return { x: Math.round(s.x + (path.x - s.x) * k), y: Math.round(s.y + (path.y - s.y) * k), left: path.left, up: (s.up ? 1 : -1) * (1 - k), moving: true };
  }
  // Two rings, one after the other, flat and small by the far shore, rounder and wider near us, breaking up as they spread.
  function rings(ctx, list, o, ph, T) {
    const now = o.now;
    const still = o.reduced;
    const hole = T.snow ? T.place.bobber : null; // on the ice the only open water is where his line goes in
    list.forEach((r) => {
      const near = (r.y - D.waterline) / (D.h - D.waterline);
      const at = still ? 0.3 : (now - r.t0) / RING_MS;
      if (hole && Math.abs(r.x - hole[0] - 1) + Math.abs(r.y - D.waterline - 2) * 2 > 16) { // a hand on the ice: the snow on it is brushed aside
        ctx.fillStyle = o.phase === 'night' ? '#aebbe0' : '#ffffff';
        for (let row = -2; row <= 2; row++) {
          const half = Math.round((9 + near * 7) * Math.sqrt(1 - row * row / 9) * Math.min(1, 0.4 + at * 4));
          for (let x = -half + (row & 1); x < half; x += 5) { ctx.globalAlpha = 0.95 * (1 - at) * ((x * 7 + row * 5 + 70) % 3 ? 1 : 0.4); ctx.fillRect(r.x + x, r.y + row, 3, 1); }
        }
        ctx.globalAlpha = 1;
        return;
      }
      const cx = hole ? hole[0] + 1 : r.x;
      const cy = hole ? D.waterline + 2 : r.y;
      [0, 0.17].forEach((wait, k) => {
        const p = (at - wait) / (1 - wait);
        if (p <= 0 || p >= 1) return;
        const wide = (hole ? 3 + 6 * p : 2 + (13 + 17 * near) * (1 - Math.pow(1 - p, 2))) * (k ? 0.8 : 1);
        const flat = hole ? 0.25 : 0.26 + 0.2 * near;
        const steps = Math.ceil(wide * 7);
        const seen = new Set();
        for (let i = 0; i < steps; i++) {
          const turn = i / steps * Math.PI * 2;
          const x = Math.round(cx + Math.cos(turn) * wide);
          const y = Math.round(cy + Math.sin(turn) * wide * flat);
          if (y < D.waterline || seen.has(x + ',' + y)) continue;
          seen.add(x + ',' + y);
          if (p > 0.35 && (x * 5 + y * 3 + k) % 9 < (p - 0.35) * 11) continue; // it comes apart into dashes
          ctx.globalAlpha = (1 - p) * (k ? 0.55 : 0.95) * (y < cy ? 0.7 : 1);
          ctx.fillStyle = ph.dash;
          ctx.fillRect(x, y, 1, 1);
          if (y >= cy) { ctx.globalAlpha *= 0.55; ctx.fillStyle = ph.line; ctx.fillRect(x, y + 1, 1, 1); } // the dark side of the swell
        }
      });
      ctx.globalAlpha = 1;
    });
  }

  // o: { phase, now, reduced, pose: idle|bite|catch, lit, fish: [canvas, ...] still in the water, held: canvas on the line or null }
  // stars: one for each verse he keeps, oldest first: { id, bright: 0 to 1, tier, from: when it sets out from the water, for one that is only now coming out }.
  // box: what the canvas fills, if it is not its .scene; stay: the animal does not leave though the lantern is lit.
  // Returns where the lantern ended up, in CSS pixels from the canvas's top-left, so its sparks can fly from it; and whether
  // something is mid-flight, so the caller can draw again on the next frame. Also, in the same pixels: water, how much of the canvas's foot is
  // water; up, the fish that has come to a touch: { i, x, y }, the middle of its back; risen, the star that has just come out:
  // { id, x, y }; and stars, how many can be seen.
  function draw(c, o) {
    const box = o.box || c.closest('.scene');
    const cw = box.clientWidth;
    const ch = box.clientHeight;
    if (!cw || !ch) return null;
    const scale = o.scale || Math.max(2, Math.floor(cw / (D.safe[1] - D.safe[0])));
    const W = Math.ceil(cw / scale);
    const H = Math.ceil(ch / scale);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
      c.style.width = W * scale + 'px';
      c.style.height = H * scale + 'px';
    }
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const a = artOf(o.phase);
    const ph = D.phases[o.phase];
    const T = PLACES[at(o.phase)] || D; // what this place has of its own; the man, his things and the light on them are the same everywhere
    const P = T.place;
    const wl = D.waterline;
    const ox = Math.round((W - D.w) / 2); // the picture is centred: wider phones see more of its sides
    const oy = H - D.h;                   // and sits on the bottom edge: short scenes lose sky, tall ones gain it
    const frame = o.reduced ? 0 : Math.floor(o.now / 900);
    const bite = o.pose === 'bite';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (oy > 0) ctx.drawImage(a.bg, 0, 0, D.w, 1, ox, 0, D.w, oy); // more sky above: the top row carried upward
    ctx.translate(ox, oy); // from here on, everything is in the picture's own pixels

    // a. The painted landscape, with its own reflection already in the water.
    ctx.drawImage(a.bg, 0, 0);

    // The stars of the verses he keeps, among the painted ones, and their light on the water. They come before everything that can stand in front of them.
    const stars = STARLIGHT[o.phase] ? o.stars || [] : [];
    let risen = null;
    let rising = false;
    if (stars.length) {
      const all = skyOf(o.phase, stars, STARLIGHT[o.phase]);
      const over = (paint) => { // and once more upside down, below the waterline
        paint();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, wl, D.w, D.h - wl);
        ctx.clip();
        ctx.translate(0, 2 * wl);
        ctx.scale(1, -1);
        ctx.globalAlpha = 0.5;
        paint(0.5);
        ctx.restore();
      };
      over(() => ctx.drawImage(all.img, 0, 0));
      ctx.fillStyle = STARLIGHT[o.phase];
      const twinkling = o.reduced ? -1 : Math.floor(o.now / 1250) * 7 % (stars.length * 3); // one at a time, and not always
      all.spots.forEach((spot, i) => {
        const s = stars[i];
        if (s.from === Infinity) return; // still to come
        if (s.from === undefined) { if (i === twinkling && o.now % 1250 < 500) star(ctx, spot[0], spot[1], Object.assign({}, s, { tier: s.tier === 'common' ? 'rare' : 'legend' }), o.phase); return; }
        const t = o.reduced ? RISE_MS + FLARE_MS : o.now - s.from;
        if (t < 0) return;
        const k = Math.min(1, t / RISE_MS);
        const up = 1 - Math.pow(1 - k, 2.4);
        const way = (q) => [Math.round(P.bobber[0] + 1 + (spot[0] - P.bobber[0] - 1) * q * q), Math.round(wl - 1 + (spot[1] - wl + 1) * q)]; // out of the water where his line goes in: straight up, then across
        const flare = t < RISE_MS ? 0 : Math.max(0, 1 - (t - RISE_MS) / FLARE_MS);
        over((mirrored) => {
          if (k < 1) for (let q = 1; q < 9; q++) { const [x, y] = way(Math.max(0, up - q * 0.022)); ctx.globalAlpha = (1 - q / 9) * 0.45 * (mirrored || 1); ctx.fillRect(x, y, 1, 1); }
          star(ctx, ...way(up), k < 1 || flare > 0.25 ? { bright: 1, tier: flare > 0.6 ? 'legend' : 'rare' } : s, o.phase, mirrored || 1);
        });
        if (t < RISE_MS + FLARE_MS) rising = true;
        else if (!o.reduced) star(ctx, spot[0], spot[1], s, o.phase);
        if (k === 1) risen = { id: s.id, x: (ox + spot[0]) * scale, y: (oy + spot[1]) * scale };
      });
      ctx.globalAlpha = 1;
    }

    // b and c. The moving pieces, listed once so each can be drawn and then mirrored.
    const pieces = [];
    const put = (name, spot) => pieces.push({ r: D.pieces[name], x: spot[0], y: spot[1] });
    if (o.lit && LAMPLIGHT.includes(o.phase)) put('lantern_glow', P.lantern_glow);
    put(o.lit ? 'lantern_on' : 'lantern_off', P.lantern);
    put('angler_' + o.pose, P.angler);
    const him = dress(o.phase, o.pose);
    if (him) pieces[pieces.length - 1].img = him;
    const float = bite ? 'bobber_dip' : 'bobber';
    const waves = c._rings = (c._rings || []).filter((r) => o.now - r.t0 < (o.reduced ? COME.stay : RING_MS));
    const rocked = !o.reduced && !bite && waves.some((r) => { const t = o.now - r.t0; const far = Math.hypot(r.x - P.bobber[0], (r.y - wl) * 3); return far < 26 && t > far * 22 && t < far * 22 + 260; }); // the ring gets to the float
    if (o.pose !== 'catch') put(float, rocked ? [P[float][0], P[float][1] + 1] : P[float]);

    // The heron watches from the reeds, looks up at a bite, and leaves when the day's goal is met; so does whoever lives in another place.
    if (o.lit && c._lit === false && !o.reduced && !o.stay) c._flight = o.now;
    c._lit = o.lit;
    const flown = c._flight ? (o.now - c._flight) / FLIGHT_MS : 1;
    const looks = bite || waves.length > 0; // it notices a hand in the water too
    const life = T.life;
    const show = (i, spot) => { if (life) { const f = life.frames[i]; pieces.push({ from: a.fg, r: { x: f[0], y: f[1], w: f[2], h: f[3] }, x: spot[0], y: spot[1] }); } else put(['heron_stand', 'heron_look', 'heron_fly_a', 'heron_fly_b'][i], spot); };
    if (!o.lit || o.stay) show(looks ? 1 : 0, life ? looks ? life.look : life.at : P.heron);
    else if (flown < 1) {
      const from = life ? life.go : P.heron;
      const to = life ? life.exit : P.heron_exit;
      const ease = flown * flown * (3 - 2 * flown);
      show(Math.floor(o.now / 220) % 2 ? 2 : 3, [Math.round(from[0] + (to[0] - from[0]) * ease), Math.round(from[1] + (to[1] - from[1]) * ease - Math.sin(flown * Math.PI) * (life ? life.arc : 10))]);
    }

    const stamp = (p) => (p.img ? ctx.drawImage(p.img, p.x, p.y) : ctx.drawImage(p.from || a.pieces, p.r.x, p.r.y, p.r.w, p.r.h, p.x, p.y, p.r.w, p.r.h));
    // The fishing line: one pixel wide, sagging a little while he waits, taut on a bite.
    const tip = P.rod_tip[o.pose];
    const line = () => {
      if (o.pose === 'catch') return;
      const x1 = P[float][0] + Math.floor(D.pieces[float].w / 2);
      const y1 = P[float][1];
      const steps = Math.max(Math.abs(x1 - tip[0]), Math.abs(y1 - tip[1]));
      ctx.fillStyle = ph.line;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        ctx.fillRect(Math.round(tip[0] + (x1 - tip[0]) * t), Math.round(tip[1] + (y1 - tip[1]) * t + (bite ? 0 : 5 * 4 * t * (1 - t) * t)), 1, 1);
      }
    };
    behind(ctx, T, o);
    pieces.forEach(stamp);
    ctx.globalAlpha = 0.6; // a hair of a line, fainter than the rod
    line();
    ctx.globalAlpha = 1;
    if (o.pose === 'catch' && o.held) { // the catch hangs under the rod tip, at half size so it suits the small figure
      ctx.fillStyle = ph.line;
      ctx.fillRect(tip[0], tip[1] + 1, 1, 4);
      ctx.drawImage(o.held, tip[0] - Math.round(o.held.width / 4), tip[1] + 4, o.held.width / 2, o.held.height / 2);
    }

    // d. Their reflections: flipped about the waterline (row r lands on row 2 * waterline - 1 - r), fainter, and only on the water.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, wl, D.w, D.h - wl);
    ctx.clip();
    ctx.globalAlpha = ph.reflect_alpha;
    ctx.translate(0, 2 * wl);
    ctx.scale(1, -1);
    pieces.forEach(stamp); // the line itself is left out: mirrored, it drew a bright diamond across the open water
    ctx.restore();

    // This week's fish that are still in the water: dim shapes drifting in the open water, under the surface light.
    const swimming = [];
    let up = null;
    let stirring = false;
    o.fish.forEach((img, i) => {
      const period = 30000 + (i % 4) * 8000;
      const p = o.reduced ? (0.22 + i * 0.27) % 2 : (o.now / period + i * 0.61) % 2;
      const x = Math.round(-ox + 2 + (p < 1 ? p : 2 - p) * (W - 4 - img.width));
      const y = wl + 20 + (i % 3) * 10 + (o.reduced ? 0 : Math.round(Math.sin(o.now / 1900 + i * 2)));
      const path = { x: x, y: y, left: p >= 1, up: 0 };
      const s = c._stir && c._stir[i];
      const f = s && stirred(s, path, o.now, o.reduced) || path;
      if (f === path && s) c._stir[i] = null;
      if (f.moving) stirring = true;
      swimming.push({ x: f.x, y: f.y, w: img.width, h: img.height });
      ctx.globalAlpha = 0.4 + (f.up > 0 ? 0.4 : 0.14) * f.up; // darker the nearer it is to the top
      if (f.left) { ctx.save(); ctx.translate(f.x + img.width, f.y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0); ctx.restore(); } else ctx.drawImage(img, f.x, f.y);
      if (s && s.up && f.up > 0.8) up = { i: i, x: (ox + f.x + img.width / 2) * scale, y: (oy + f.y) * scale };
    });
    ctx.globalAlpha = 1;
    rings(ctx, waves, o, ph, T);
    c._was = { scale: scale, ox: ox, oy: oy, wide: W, top: ch - H * scale, fish: swimming }; // for touch()

    // e. Light on the water: short dashes that shift a little, a column under the sun or moon, and one under the lit lantern.
    const dashes = (list, color, quiet) => {
      ctx.fillStyle = color;
      list.forEach((d, i) => {
        if ((i * 7 + frame) % quiet === 0) return; // each dash rests now and then
        ctx.fillRect(d[0] + (i % 3 === 0 ? (i * 5 + frame) % 3 - 1 : 0), d[1], d[2], 1);
      });
    };
    dashes(T.dashes, ph.dash, 6);
    dashes(T.light_column, ph.light, 4);
    if (o.lit) dashes(T.lantern_column, ph.lantern, 4);
    if (bite) { // a ring spreads from the float
      const ring = D.pieces[frame % 2 ? 'ring_b' : 'ring_a'];
      ctx.drawImage(a.pieces, ring.x, ring.y, ring.w, ring.h, P.bobber[0] + Math.floor((D.pieces.bobber.w - ring.w) / 2), wl, ring.w, ring.h);
    }

    // Fireflies over the reeds once the light goes.
    const flies = life ? T.flies : [P.heron[0], wl];
    if (flies && (o.phase === 'dusk' || o.phase === 'night')) {
      ctx.fillStyle = ph.firefly;
      for (let i = 0; i < 6; i++) {
        const t = o.reduced ? i * 1.7 : o.now / 2600 + i * 1.7;
        if (Math.sin(t * 1.3 + i) < 0.1) continue; // each one blinks
        ctx.fillRect(Math.round(flies[0] - 22 + i * 7 + Math.sin(t) * 5), Math.round(flies[1] - 6 + i * 5 % 17 + Math.cos(t * 0.8 + i) * 4), 1, 1);
      }
    }

    // f. The dark foreground frame, over everything.
    ctx.drawImage(a.fg, 0, 0, D.w, D.h, 0, 0, D.w, D.h);
    if (T.snow) { // and snow, near and far flakes at two paces
      ctx.fillStyle = o.phase === 'night' ? '#aebbe0' : '#ffffff';
      for (let i = 0; i < 46; i++) {
        const near = i % 3 === 0;
        const y = (i * 61 + (o.reduced ? 0 : Math.floor(o.now / (near ? 110 : 190)))) % (D.h + Math.max(0, oy));
        ctx.globalAlpha = near ? 0.9 : 0.55;
        ctx.fillRect(Math.round((i * 47 + Math.sin(y / 17 + i) * 5 + D.w) % D.w), y - Math.max(0, oy), 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    // On a window wider than the picture, carry its edge columns outward.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ox > 0) {
      ctx.drawImage(c, ox, 0, 1, H, 0, 0, ox, H);
      ctx.drawImage(c, ox + D.w - 1, 0, 1, H, ox + D.w, 0, W - ox - D.w, H);
    }

    return { scale: scale, lantern: { x: (ox + P.lantern[0]) * scale, y: (oy + P.lantern[1]) * scale }, flying: flown < 1 || stirring || rising || (!o.reduced && waves.length > 0),
      water: (D.h - wl) * scale, up: up, risen: risen, stars: stars.length && sky.spots.filter((s, i) => stars[i].from !== Infinity && s[1] + oy >= 0 && s[0] + ox >= 0 && s[0] + ox < W).length };
  }

  window.SceneView = {
    want: want,
    loaded: (p) => !!artOf(p),
    failed: (p) => !D || asked[at(p) + '|' + p] === 'failed',
    place: place,
    view: view,
    said: (p) => (PLACES[at(p)] || { said: 'The dock' }).said, // where he is drawn, in words
    flat: (p) => (PLACES[at(p)] ? PLACES[at(p)].flat[p] : null), // its sky, its water and its top row as one colour each, for a won place
    draw: draw,
    touch: touch,
    inSight: inSight,
    TOUCH_MS: COME.in + COME.stay, // how long after a touch its fish is up
    RISE_MS: RISE_MS,
    wear: wear,
    thumb: thumb,
    figure: figure,
    // The painted landscape by itself, for the other parts of the app that show it: { bg, w, h, waterline, colours, at: which place, seat: how far
    // he sits from where he sits at home, float: its corner }.
    picture: (p, home) => {
      const where = home ? '' : at(p);
      const a = art[where + '|' + p];
      if (!a) return null;
      const P = (PLACES[where] || D).place;
      return { bg: a.bg, w: D.w, h: D.h, waterline: D.waterline, colours: D.phases[p], at: where, seat: [P.angler[0] - D.place.angler[0], P.angler[1] - D.place.angler[1]], float: P.bobber };
    },
  };
})();
