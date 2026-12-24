// scene-view.js — draws the painted dock scene on the Today screen.
// The pictures are made by tools/dock_scene.py into scripture/scene/: bg-<phase>.png and fg-<phase>.png (one image pixel per art
// pixel), pieces-<phase>.png (the moving pieces: the man, the float, the lantern, the heron) and scene-data.js (where everything goes).
// The order things are drawn in is the same as the script's own mock, so the app shows what the artist saw. See DOCK-ART-NOTES.md.
// What he wears is set with SceneView.wear(); his clothes are in wear-<phase>.png, fetched only once he wears something he has won.
// If the pictures cannot be fetched, failed(phase) turns true and app.js falls back on its older drawn scene.
(function () {
  'use strict';

  const PHASES = ['dawn', 'day', 'golden', 'dusk', 'night'];
  const LAMPLIGHT = ['golden', 'dusk', 'night']; // when the lit lantern throws a halo
  const FLIGHT_MS = 5200;                        // the heron's flight out of the picture
  const D = window.SCENE_DATA;
  const HERE = new URL('.', document.currentScript.src).href; // the pictures are beside this file, whichever page loads it
  const art = {};    // phase -> { bg, fg, pieces }, once its pictures are in
  const asked = {};  // phase -> 'loading' or 'failed'
  const sheets = {}; // 'wear-<phase>' or 'wear-thumbs' -> its picture, once it is in
  const coming = {}; // the same names -> the promise of it
  const missed = []; // the ones that could not be fetched
  let worn = {};     // slot -> prize id, only for what he wears besides his plain clothes
  let dressed = {};  // phase + pose -> him in those clothes, drawn once

  // The pictures of one time of day are fetched when it is first shown; once those are in, the other hours follow while nothing else is
  // going on, so the dock is there when the light changes. A 'stillwaters:scene' event says that a phase is in, or could not be fetched.
  const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 1500);
  const image = (src) => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = src; });
  const tell = () => window.dispatchEvent(new Event('stillwaters:scene'));
  function want(p) {
    if (!D || art[p] || asked[p]) return;
    asked[p] = 'loading';
    if (Object.keys(worn).length) sheet('wear-' + p);
    Promise.all(['bg', 'fg', 'pieces'].map((k) => image(HERE + 'scene/' + k + '-' + p + '.png'))).then((imgs) => {
      art[p] = { bg: imgs[0], fg: imgs[1], pieces: imgs[2] };
      delete asked[p];
      tell();
      idle(() => { const next = PHASES.find((o) => !art[o] && !asked[o]); if (next) want(next); });
    }, () => { asked[p] = 'failed'; tell(); });
  }
  // One of the clothes pictures. If it cannot be fetched he keeps his plain clothes until again() below asks once more.
  function sheet(name) {
    coming[name] = coming[name] || image(HERE + 'scene/' + name + '.png').then((img) => { sheets[name] = img; setTimeout(tell); return img; }, (e) => { missed.push(name); throw e; });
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
    if (Object.keys(worn).length) Object.keys(art).forEach((p) => sheet('wear-' + p));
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
  // One prize by itself, 24 x 24. Null for an id that is not something to wear.
  function thumb(id) {
    const i = D ? D.wear_thumbs.ids.indexOf(id) : -1;
    if (i < 0) return null;
    const n = D.wear_thumbs.size;
    return filled(n, n, 'wear-thumbs', (g, img) => g.drawImage(img, i % D.wear_thumbs.across * n, Math.floor(i / D.wear_thumbs.across) * n, n, n, 0, 0, n, n));
  }
  // Him sitting and waiting, rod in hand, as he is dressed now, in daylight and without the scene. The empty rows above his rod are cut off.
  function figure() {
    if (!D) return null;
    const box = D.pieces.angler_idle;
    const cut = D.place.rod_tip.idle[1] - D.place.angler[1] - 1;
    return filled(box.w, box.h - cut, 'wear-day', (g) => g.drawImage(dress('day', 'idle', true), 0, -cut));
  }

  // A picture that could not be fetched is asked for again when there may be a network again.
  function again() { missed.splice(0).forEach((name) => { delete coming[name]; }); const lost = PHASES.filter((p) => asked[p] === 'failed'); lost.forEach((p) => { delete asked[p]; }); if (lost.length || Object.keys(worn).length) tell(); }
  window.addEventListener('online', again);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) again(); });

  // o: { phase, now, reduced, pose: idle|bite|catch, lit, fish: [canvas, ...] still in the water, held: canvas on the line or null }
  // Returns where the lantern ended up, in CSS pixels from the canvas's top-left, so its sparks can fly from it; and whether
  // something is mid-flight, so the caller can draw again on the next frame.
  function draw(c, o) {
    const box = c.closest('.scene');
    const cw = box.clientWidth;
    const ch = box.clientHeight;
    if (!cw || !ch) return null;
    const scale = Math.max(2, Math.floor(cw / (D.safe[1] - D.safe[0])));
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
    const a = art[o.phase];
    const ph = D.phases[o.phase];
    const P = D.place;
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

    // b and c. The moving pieces, listed once so each can be drawn and then mirrored.
    const pieces = [];
    const put = (name, at) => pieces.push({ r: D.pieces[name], x: at[0], y: at[1] });
    if (o.lit && LAMPLIGHT.includes(o.phase)) put('lantern_glow', P.lantern_glow);
    put(o.lit ? 'lantern_on' : 'lantern_off', P.lantern);
    put('angler_' + o.pose, P.angler);
    const him = dress(o.phase, o.pose);
    if (him) pieces[pieces.length - 1].img = him;
    const float = bite ? 'bobber_dip' : 'bobber';
    if (o.pose !== 'catch') put(float, P[float]);

    // The heron watches from the reeds, looks up at a bite, and leaves when the day's goal is met.
    if (o.lit && c._lit === false && !o.reduced) c._flight = o.now;
    c._lit = o.lit;
    const flown = c._flight ? (o.now - c._flight) / FLIGHT_MS : 1;
    if (!o.lit) put(bite ? 'heron_look' : 'heron_stand', P.heron);
    else if (flown < 1) {
      const ease = flown * flown * (3 - 2 * flown);
      const wing = Math.floor(o.now / 220) % 2 ? 'heron_fly_a' : 'heron_fly_b';
      put(wing, [Math.round(P.heron[0] + (P.heron_exit[0] - P.heron[0]) * ease), Math.round(P.heron[1] + (P.heron_exit[1] - P.heron[1]) * ease - Math.sin(flown * Math.PI) * 10)]);
    }

    const stamp = (p) => (p.img ? ctx.drawImage(p.img, p.x, p.y) : ctx.drawImage(a.pieces, p.r.x, p.r.y, p.r.w, p.r.h, p.x, p.y, p.r.w, p.r.h));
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
    ctx.globalAlpha = 0.4;
    o.fish.forEach((img, i) => {
      const period = 30000 + (i % 4) * 8000;
      const p = o.reduced ? (0.22 + i * 0.27) % 2 : (o.now / period + i * 0.61) % 2;
      const x = Math.round(-ox + 2 + (p < 1 ? p : 2 - p) * (W - 4 - img.width));
      const y = wl + 20 + (i % 3) * 10 + (o.reduced ? 0 : Math.round(Math.sin(o.now / 1900 + i * 2)));
      if (p >= 1) { ctx.save(); ctx.translate(x + img.width, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0); ctx.restore(); } else ctx.drawImage(img, x, y);
    });
    ctx.globalAlpha = 1;

    // e. Light on the water: short dashes that shift a little, a column under the sun or moon, and one under the lit lantern.
    const dashes = (list, color, quiet) => {
      ctx.fillStyle = color;
      list.forEach((d, i) => {
        if ((i * 7 + frame) % quiet === 0) return; // each dash rests now and then
        ctx.fillRect(d[0] + (i % 3 === 0 ? (i * 5 + frame) % 3 - 1 : 0), d[1], d[2], 1);
      });
    };
    dashes(D.dashes, ph.dash, 6);
    dashes(D.light_column, ph.light, 4);
    if (o.lit) dashes(D.lantern_column, ph.lantern, 4);
    if (bite) { // a ring spreads from the float
      const ring = D.pieces[frame % 2 ? 'ring_b' : 'ring_a'];
      ctx.drawImage(a.pieces, ring.x, ring.y, ring.w, ring.h, P.bobber[0] + Math.floor((D.pieces.bobber.w - ring.w) / 2), wl, ring.w, ring.h);
    }

    // Fireflies over the reeds once the light goes.
    if (o.phase === 'dusk' || o.phase === 'night') {
      ctx.fillStyle = ph.firefly;
      for (let i = 0; i < 6; i++) {
        const t = o.reduced ? i * 1.7 : o.now / 2600 + i * 1.7;
        if (Math.sin(t * 1.3 + i) < 0.1) continue; // each one blinks
        ctx.fillRect(Math.round(P.heron[0] - 22 + i * 7 + Math.sin(t) * 5), Math.round(wl - 6 + i * 5 % 17 + Math.cos(t * 0.8 + i) * 4), 1, 1);
      }
    }

    // f. The dark foreground frame, over everything.
    ctx.drawImage(a.fg, 0, 0);

    // On a window wider than the picture, carry its edge columns outward.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ox > 0) {
      ctx.drawImage(c, ox, 0, 1, H, 0, 0, ox, H);
      ctx.drawImage(c, ox + D.w - 1, 0, 1, H, ox + D.w, 0, W - ox - D.w, H);
    }

    return { scale: scale, lantern: { x: (ox + P.lantern[0]) * scale, y: (oy + P.lantern[1]) * scale }, flying: flown < 1 };
  }

  window.SceneView = {
    want: want,
    loaded: (p) => !!art[p],
    failed: (p) => !D || asked[p] === 'failed',
    draw: draw,
    wear: wear,
    thumb: thumb,
    figure: figure,
    // The painted landscape by itself, for the other places that show this lake: { bg, w, h, waterline, colours }.
    picture: (p) => (art[p] ? { bg: art[p].bg, w: D.w, h: D.h, waterline: D.waterline, colours: D.phases[p] } : null),
  };
})();
