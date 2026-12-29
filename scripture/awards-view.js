// awards-view.js — the Awards screen and the moment a prize is won: window.AwardsView. The rules are in awards.js, the look in awards.css.
//
// AwardsView.render(host, ctx)   draws the whole screen into host, which scrolls: all the achievements, his two closets, Clothes and Cabin, and the Places he can fish.
//                                Call it again whenever something changed; it keeps the open tab, the scroll and the focus.
// AwardsView.unlock(ids, ctx, more)  the tackle box opens over the app, once for each award id, or once for all when there are many, or when
//                                they came with an update (more) and he did nothing just now to win them. Resolves when
//                                he is done with it. What he puts on is saved by then.
// AwardsView.dress(state)        puts his clothes and his furniture on the pictures: at the start, and after the save was replaced
(function () {
  'use strict';

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const TABS = [['awards', 'All'], ['wear', 'Clothes'], ['room', 'Cabin'], ['place', 'Places']];
  const NEXT_UP = 3;         // the awards that are nearest, shown before the groups
  const SEGMENTS = 12;       // the most pieces a progress bar is cut into
  const THUMB_PX = 2;        // screen px per art px for a prize by itself
  const MANY = 2;            // more prizes than this at once are shown together, not one after another
  const SPREAD = 12;         // and this many of them are pictured
  const PLACES = {           // slot -> [its heading, how one still to win is called, and several]; the two ends of the mantel share one
    hat: ['Hat', 'hat', 'hats'], coat: ['Coat', 'coat', 'coats'], neck: ['Scarf', 'scarf', 'scarves'], legs: ['Legs', 'pair of pants', 'pairs of pants'], boots: ['Boots', 'pair of boots', 'pairs of boots'], rod: ['Rod', 'rod', 'rods'],
    ceiling: ['Ceiling', 'for the ceiling', 'for the ceiling'], window: ['Window', 'for the window', 'for the window'], wall: ['Wall', 'for the wall', 'for the wall'], mantel_l: ['Mantel', 'for the mantel', 'for the mantel'],
    mantel_r: ['Mantel', 'for the mantel', 'for the mantel'], hearth: ['Hearth', 'by the fire', 'by the fire'], chair: ['Chair', 'for the chair', 'for the chair'], table: ['Table', 'for the table', 'for the table'],
    floor: ['Corner', 'for the corner', 'for the corner'], rug: ['Rug', 'rug', 'rugs'],
    sill: ['Sill', 'for the sill', 'for the sill'], nook: ['By the window', 'by the window', 'by the window'], shelf: ['Bookcase', 'for the bookcase', 'for the bookcase'],
    bench: ['Workbench', 'for the workbench', 'for the workbench'], bunk: ['Bunk', 'for the bunk', 'for the bunk'], bedside: ['Bedside', 'by the bunk', 'by the bunk'],
    place: ['Where he fishes', 'place to fish', 'places to fish'],
  };
  const TAKE = { wear: 'Wear it', rod: 'Use it', room: 'Put it up', rug: 'Roll it out', hearth: 'Let it in', place: 'Fish there', nook: 'Set it down', bedside: 'Roll it out', table: 'Set it down', shelf: 'Set it down', bench: 'Set it down', bunk: 'Spread it out' }; // by slot, else by kind
  const FALLBACK_SKY = { dawn: ['#8e9bb9', '#ccc8d2'], day: ['#9dbfc4', '#c6dad2'], golden: ['#b79a78', '#e5c190'], dusk: ['#4d5477', '#b09099'], night: ['#1c2247', '#36426e'] };

  const A = window.Awards;
  const byId = {};
  const byPrize = {};
  A.list.forEach((a) => { byId[a.id] = a; byPrize[a.prize] = a; });
  let tab = 'awards';
  let shown = null;      // { host, ctx, root }: the screen as it stands
  let breathing = 0;     // the timer of the cabin's fire, and of the water
  let look = '';         // the part of the cabin that is shown: the slot last put something in

  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sp = (name, scale) => '<img class="px" data-sprite="' + name + '" data-scale="' + scale + '" alt="">';
  const phaseNow = () => document.documentElement.dataset.phase || 'day';
  function dateLabel(key, today) {
    const p = key.split('-').map(Number);
    return MONTHS[p[1] - 1] + ' ' + p[2] + (key.slice(0, 4) === today.slice(0, 4) ? '' : ', ' + p[0]);
  }

  // ---------- the pictures of the prizes ----------
  function thumbOf(id) {
    const from = A.prizes[id].kind === 'room' ? window.CabinView : window.SceneView;
    return from && from.thumb ? from.thumb(id) : null;
  }
  const picture = (id) => '<span class="aw-pic" data-thumb="' + id + '"></span>';
  const view = (id) => '<span class="aw-pic" data-view="' + id + '"></span>'; // a place, the whole of it
  function fillThumbs(root) {
    root.querySelectorAll('[data-thumb], [data-view]').forEach((el) => {
      const c = el.dataset.view ? window.SceneView && window.SceneView.view(el.dataset.view) : thumbOf(el.dataset.thumb);
      if (!c) return;
      c.style.width = c.width * THUMB_PX + 'px';
      c.style.height = c.height * THUMB_PX + 'px';
      el.replaceChildren(c);
    });
  }

  // ---------- the screen ----------
  function render(host, ctx) {
    const at = document.activeElement;
    const held = host.contains(at) && at.dataset ? at.dataset.aw : null;
    clearInterval(breathing);
    const root = document.createElement('div');
    root.className = 'page aw';
    shown = { host: host, ctx: ctx, root: root };
    const won = A.list.filter((a) => (ctx.state.awards || {})[a.id]).length;
    root.innerHTML = (ctx.rooms ? '<h1 class="spoken">Awards</h1>' + ctx.rooms() : '<div class="aw-head"><h1>Awards</h1><p><b>' + won + '</b> of ' + A.list.length + '</p></div>') // in the app the switch between the wall and this says it all
      + '<div class="aw-top"><div class="seg views" role="group" aria-label="Show">' + TABS.map((t) => '<button data-aw="tab:' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + '</button>').join('') + '</div>'
      + (tab === 'awards' ? '' : stageHTML(ctx)) + '</div>'
      + (tab === 'awards' ? listHTML(ctx) : closetHTML(ctx));
    root.addEventListener('click', press);
    host.replaceChildren(root);
    if (window.PX) window.PX.hydrate(root);
    fillThumbs(root);
    drawStage();
    if ((tab === 'room' || tab === 'place') && !calm()) breathing = setInterval(() => { if (root.isConnected) drawStage(); else clearInterval(breathing); }, tab === 'room' ? 165 : 250);
    const el = held && find(held);
    if (el) el.focus({ preventScroll: true });
  }
  const find = (key) => shown.root.querySelector('[data-aw="' + key + '"]');

  // The awards he is nearest to come first; one that has no steps, or has not been started, waits behind them, the easy ones before the hard.
  function listHTML(ctx) {
    const at = A.check(ctx);
    const kept = ctx.state.awards || {};
    const near = A.list.filter((a) => !kept[a.id]).map((a) => ({ a: a, far: at[a.id].have / at[a.id].need })).sort((x, y) => y.far - x.far || x.a.level - y.a.level).slice(0, NEXT_UP).map((x) => x.a);
    const row = (a) => rowHTML(a, at[a.id], kept[a.id], ctx.today());
    const section = (id, name, side, list) => (list.length ? '<section class="aw-group" aria-labelledby="aw-' + id + '"><h2 id="aw-' + id + '">' + name + side + '</h2><ul>' + list.map(row).join('') + '</ul></section>' : '');
    return section('next', 'Next up', '', near) + A.groups.map((g) => {
      const all = A.list.filter((a) => a.group === g.id);
      return section(g.id, g.name, '<span>' + all.filter((a) => kept[a.id]).length + ' of ' + all.length + '</span>', all.filter((a) => !near.includes(a)));
    }).join('');
  }
  function rowHTML(a, at, day, today) {
    const prize = A.prizes[a.prize].name;
    const words = '<span class="aw-words"><b>' + a.name + '</b><span>' + a.text + '</span>';
    if (day) {
      return '<li class="aw-row won"><button data-aw="row:' + a.id + '" data-go="' + a.prize + '"><span class="aw-tile">' + picture(a.prize) + '</span>' + words
        + '<span class="aw-prize"><span class="spoken">Won: </span><b>' + prize + '</b> ' + dateLabel(day, today) + '</span></span></button></li>';
    }
    const cut = Math.min(at.need, SEGMENTS);
    const lit = at.have ? Math.max(1, Math.floor(at.have / at.need * cut)) : 0;
    return '<li class="aw-row" data-aw="row:' + a.id + '" tabindex="-1"><span class="aw-tile">' + (a.shown ? picture(a.prize) : '<i aria-hidden="true">???</i>') + '</span>' + words
      + (a.shown ? '<span class="aw-prize"><span class="spoken">Wins: </span><b>' + prize + '</b></span>' : '<span class="spoken">Prize not known yet</span>')
      + (at.need > 1 ? '<span class="aw-far"><span class="aw-bar" aria-hidden="true">' + Array.from({ length: cut }, (_, i) => '<i' + (i < lit ? ' class="on"' : '') + '></i>').join('') + '</span><span>' + at.have + ' of ' + at.need + '</span></span>' : '') + '</span></li>';
  }

  // ---------- his closets, and the places ----------
  const mapOf = (ctx) => (tab === 'place' ? { place: ctx.state.place } : ctx.state[tab] || {});
  // What is on or in the room now, by slot, only of what he owns.
  function inUse(ctx) {
    const mine = A.owned(ctx.state);
    const map = mapOf(ctx);
    return Object.keys(map).filter((slot) => mine[map[slot]]).map((slot) => map[slot]);
  }
  function stageHTML(ctx) {
    const names = inUse(ctx).map((id) => A.prizes[id].name.toLowerCase()).join(', ');
    if (tab === 'place') return '<div class="aw-stage aw-water frame" role="img" aria-label="The fisherman at the ' + (names || 'home lake') + '"><canvas></canvas></div>';
    if (tab === 'wear') return '<div class="aw-stage frame" role="img" aria-label="' + (names ? 'The fisherman with ' + names : 'The fisherman in his plain clothes') + '"><canvas></canvas></div>';
    return window.CabinView && window.CabinView.preview ? '<a class="aw-stage aw-room frame" data-aw="trophies" href="#trophies" aria-label="Go to the cabin' + (names ? ', with ' + names : '') + '"><canvas></canvas><span>Trophies' + sp('btn_next', 1) + '</span></a>'
      : '<a class="act frame lip aw-go" data-aw="trophies" href="#trophies">Go to the cabin</a>';
  }
  function closetHTML(ctx) {
    const mine = A.owned(ctx.state);
    const map = mapOf(ctx);
    const heads = Array.from(new Set(Object.keys(PLACES).filter((slot) => A.list.some((a) => A.prizes[a.prize].slot === slot && A.prizes[a.prize].kind === tab)).map((slot) => PLACES[slot][0])));
    const ids = (head, yes) => Object.keys(A.prizes).filter((id) => PLACES[A.prizes[id].slot][0] === head && !!mine[id] === yes);
    const on = (id) => map[A.prizes[id].slot] === id;
    if (tab === 'place') return placesHTML(mine, map.place);
    const own = heads.map((head) => {
      const list = ids(head, true);
      return list.length ? '<section class="aw-slot s' + Math.min(4, list.length) + '"><h2>' + head + '</h2><ul>' + list.map((id) => '<li><button class="aw-thing" data-aw="use:' + id + '" aria-pressed="' + on(id) + '"><span class="aw-tile">'
        + picture(id) + (on(id) ? '<em>' + sp('btn_check', 1) + '</em>' : '') + '</span>' + A.prizes[id].name + '</button></li>').join('') + '</ul></section>' : '';
    }).join('');
    const seen = Object.keys(A.prizes).filter((id) => A.prizes[id].kind === tab && !mine[id] && byPrize[id].shown);
    const secret = heads.map((head) => ids(head, false).filter((id) => !seen.includes(id))).filter((list) => list.length);
    const more = seen.map((id) => '<li><button class="aw-thing" data-aw="want:' + id + '" aria-label="' + A.prizes[id].name + ', not won yet. ' + byPrize[id].text + '"><span class="aw-tile">' + picture(id) + '</span>' + A.prizes[id].name + '</button></li>').join('')
      + secret.map((s) => '<li class="aw-thing"><span class="aw-tile" aria-hidden="true"><i>???</i></span><span>' + s.length + ' ' + PLACES[A.prizes[s[0]].slot][s.length > 1 ? 2 : 1] + '</span></li>').join('');
    return (own ? '<div class="aw-own">' + own + '</div>' : '<p class="aw-none">' + (tab === 'wear' ? 'Nothing to change into yet.' : 'Nothing to put up yet.') + ' <button data-aw="hunt">See what wins a prize</button></p>')
      + (more ? '<section class="aw-more"><h2>Still to win</h2><ul>' + more + '</ul></section>' : '');
  }

  // The places, two in a row. Home is always one of them.
  function placesHTML(mine, at) {
    const all = Object.keys(A.prizes).filter((id) => A.prizes[id].kind === 'place');
    const own = all.filter((id) => mine[id]);
    const here = own.includes(at) ? at : 'home';
    const more = all.filter((id) => !mine[id] && byPrize[id].shown);
    const secret = all.length - own.length - more.length;
    return '<ul class="aw-places aw-own">' + ['home'].concat(own).map((id) => '<li><button class="aw-thing" data-aw="use:' + id + '" aria-pressed="' + (id === here) + '"><span class="aw-tile">' + view(id) + (id === here ? '<em>' + sp('btn_check', 1) + '</em>' : '') + '</span>'
      + (id === 'home' ? HOME : A.prizes[id].name) + '</button></li>').join('') + '</ul>'
      + (own.length < all.length ? '<section class="aw-more"><h2>Still to win</h2><ul class="aw-places">' + more.map((id) => '<li><button class="aw-thing" data-aw="want:' + id + '" aria-label="' + A.prizes[id].name + ', not won yet. ' + byPrize[id].text + '"><span class="aw-tile">' + view(id) + '</span>' + A.prizes[id].name + '</button></li>').join('')
        + (secret ? '<li class="aw-thing"><span class="aw-tile" aria-hidden="true"><i>???</i></span><span>' + secret + ' ' + PLACES.place[secret > 1 ? 2 : 1] + '</span></li>' : '') + '</ul></section>' : '');
  }
  const HOME = 'Home lake';

  // ---------- the big picture over a closet ----------
  const LAKE = { x: 74, y: 52, sit: [88, 59], tip: [136, 64], float: [149, 102] }; // the corner of the painted lake that is shown, and in the same pixels: him, his rod's tip, the float
  function drawStage() {
    const c = shown && shown.root.querySelector('.aw-stage canvas');
    if (!c) return;
    const box = c.parentElement;
    if (tab === 'room') {
      const V = window.CabinView;
      const sky = (window.Themes && window.Themes.skies && window.Themes.skies[phaseNow()]) || FALLBACK_SKY[phaseNow()] || FALLBACK_SKY.day;
      const dpr = window.devicePixelRatio || 1; // under half the screen high, on whole pixels of the phone's own screen, and as wide as the frame
      const k = Math.max(1, Math.floor(shown.host.clientHeight * 0.44 / V.previewSize.h * dpr)) / dpr;
      if (V.preview(c, { wide: Math.ceil(box.clientWidth / k), now: Date.now(), reduced: calm(), sky: [sky[0], sky[1]], look: look })) requestAnimationFrame(drawStage); // it is still on its way there
      c.style.width = c.width * k + 'px';
      c.style.height = c.height * k + 'px';
      return;
    }
    const V = window.SceneView;
    if (tab === 'place') { // as on the dock itself, at this hour
      const p = phaseNow();
      box.style.height = Math.min(290, Math.round(shown.host.clientHeight * 0.4)) + 'px';
      if (!V) return;
      V.want(p);
      if (V.loaded(p)) V.draw(c, { box: box, scale: 2, phase: p, now: Date.now(), reduced: calm(), pose: 'idle', lit: false, fish: [] });
      return;
    }
    const k = shown.host.clientHeight < 520 ? 3 : 4;
    c.width = Math.ceil(box.clientWidth / k);
    c.height = shown.host.clientHeight < 640 ? 50 : 58;
    c.style.width = c.width * k + 'px';
    c.style.height = c.height * k + 'px';
    const g = c.getContext('2d');
    g.fillStyle = '#a9c4c2';
    g.fillRect(0, 0, c.width, c.height);
    const him = V && V.figure && V.figure();
    if (!him) return;
    V.want('day', '');
    g.translate(Math.round((c.width - 86) / 2) - LAKE.x, c.height - 58 - LAKE.y);
    const lake = V.picture('day', true);
    if (lake) {
      g.drawImage(lake.bg, 0, 0);
      g.fillStyle = lake.colours.line;
      const run = LAKE.float[1] - LAKE.tip[1];
      for (let i = 1; i < run; i++) g.fillRect(Math.round(LAKE.tip[0] + (LAKE.float[0] - LAKE.tip[0]) * i / run), LAKE.tip[1] + i, 1, 1);
      g.fillStyle = '#b8523f';
      g.fillRect(LAKE.float[0] - 1, LAKE.float[1], 3, 2);
    }
    g.drawImage(him, LAKE.sit[0], LAKE.sit[1]);
  }

  // ---------- what can be pressed ----------
  function dress(state) {
    if (window.SceneView && window.SceneView.wear) window.SceneView.wear(state.wear);
    if (window.SceneView && window.SceneView.place) window.SceneView.place(state.place);
    if (window.CabinView && window.CabinView.furnish) window.CabinView.furnish(state.room);
  }
  // Put a prize on, or take it off again. It stands in state.wear or state.room, by slot.
  function use(id, on, ctx) {
    const p = A.prizes[id];
    if (!p || p.kind === 'place') { // one of them is always on: home, when no other is
      if (p && on) ctx.state.place = id; else delete ctx.state.place;
      dress(ctx.state);
      ctx.save();
      ctx.say('Fishing at the ' + (p && on ? p.name : 'home lake'));
      return;
    }
    const map = Object.assign({}, ctx.state[p.kind]);
    if (on) map[p.slot] = id; else delete map[p.slot];
    ctx.state[p.kind] = map;
    if (p.kind === 'room') look = p.slot;
    dress(ctx.state);
    ctx.save();
    ctx.say(p.name + (p.kind === 'wear' ? on ? ' on' : ' off' : on ? ' in the cabin' : ' put away'));
  }
  function open(to, key) {
    tab = to;
    const bar = shown.root.querySelector('.aw-top').offsetTop;
    const down = shown.host.scrollTop;
    render(shown.host, shown.ctx);
    shown.host.scrollTop = Math.min(down, bar); // a new list starts at its top, under the switch
    const el = key && find(key);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center' });
  }
  function press(e) {
    const el = e.target.closest('[data-aw]');
    if (!el) return;
    const at = el.dataset.aw.split(':');
    if (at[0] === 'tab') open(at[1], el.dataset.aw);
    else if (at[0] === 'use') { use(at[1], el.getAttribute('aria-pressed') !== 'true', shown.ctx); render(shown.host, shown.ctx); }
    else if (at[0] === 'want') open('awards', 'row:' + byPrize[at[1]].id);
    else if (at[0] === 'hunt') open('awards', 'tab:awards');
    else if (el.dataset.go) open(A.prizes[el.dataset.go].kind, 'use:' + el.dataset.go);
  }

  // Pictures that arrive late are filled in where they stand.
  const late = (e) => { if (shown && shown.root.isConnected) { if (e.type === 'stillwaters:cabin') fillThumbs(shown.root); drawStage(); } };
  window.addEventListener('stillwaters:scene', late);
  window.addEventListener('stillwaters:cabin', late);
  window.addEventListener('resize', late);
  window.addEventListener('hashchange', () => { tab = 'awards'; look = ''; }); // each visit starts at the list

  // ---------- a prize is won ----------
  // His tackle box: painted like the dock and the cabin, no outlines, a few flat tones.
  const BOX_COLORS = { 1: '#7c3440', 2: '#9c4648', 3: '#b95f55', 4: '#d98a6c', 5: '#5a2836', 6: '#d6a24e', 7: '#f3d68a', 8: '#8a5f34', 9: '#2a2034', a: '#8f7a5c', b: '#b39a72', c: '#7fc0b4', d: '#ffd98c' };
  const BOX = {
    body: [
      '..444444444444444444444777777444444444444444444444..',
      '..333333333333333333333666666333333333333333333311..',
      '..333333333333333333333665566333333333333333333311..',
      '..322222222222222222222665566222222222222222222211..',
      '..322222222222222222222666666222222222222222222211..',
      '..322222222222222222222888888222222222222222222211..',
      '..322222222222222222222222222222222222222222222211..',
      '..322222222222222222222222222222222222222222222211..',
      '..322222222222222222222222222222222222222222222211..',
      '..311111111111111111111111111111111111111111111111..',
      '..333333333333333333333333333333333333333333333311..',
      '..322222222222222222222222222222222222222222222211..',
      '..722222222222222222222222222222222222222222222217..',
      '..662222222222222222222222222222222222222222222266..',
      '..777772222222222222222222222222222222222222277777..',
      '..666662222222222222222222222222222222222222266666..',
      '..668661111111111111111111111111111111111111166866..',
      '..666661111111111111111111111111111111111111166666..',
      '..666661111111111111111111111111111111111111166666..',
      '..888885555555555555555555555555555555555555588888..',
      '...8888555555555555555555555555555555555555558888...'
    ],
    lid: [
      '...................66666666666666...................',
      '.................888888888888888888.................',
      '.................88..............88.................',
      '.................88..............88.................',
      '.................88..............88.................',
      '...4444444444444444444444444444444444444444444444...',
      '..333333333333333333333333333333333333333333333333..',
      '.33333333333333333333333333333333333333333333333333.',
      '.22222222222222222222222222222222222222222222222222.',
      '7777222222222222222222277777722222222222222222227777',
      '6666222222222222222222266666622222222222222222226666',
      '6666222222222222222222267777622222222222222222226666',
      '6666111111111111111111166666611111111111111111116666',
      '8888555555555555555555588888855555555555555555558888'
    ],
    open: [
      '...4444444444444444444444444444444444444444444444...',
      '..333333333333333333333333333333333333333333333331..',
      '..33aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa31..',
      '..33abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb31..',
      '..33abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb31..',
      '..33abbbbb77bbbbbbbbbbbbbbbbbbbbbbbbbbbccbbbbbbb31..',
      '..33abbbbb77bbbbbbbbbbbbbbbbbbbbbbbbbbbccbbbbbbb31..',
      '..33abbbbb7bbbbbbbbbbbbbbbbbbbbbbbbbbbbcbbbbbbbb31..',
      '..33abbbbb8bbbbbbbbbbbbbbbbbbbbbbbbbbbb8bbbbbbbb31..',
      '..33abbbbbb8bbbbbbbbbbbbbbbbbbbbbbbbbbbb8bbbbbbb31..',
      '..33abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb31..',
      '..33abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb31..',
      '..33abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb31..',
      '..33abbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb31..',
      '..355555555555555555555555555555555555555555555551..',
      '..399999999999999999999999999999999999999999999991..',
      '..3999aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa9991..',
      '..3999aaaaaaddddddddddddddddddddddddddddaaaaaa9991..',
      '..3999aaaaaaddddddddddddddddddddddddddddaaaaaa9991..'
    ],
  };
  const LID_DEEP = 5;     // rows of the open lid's picture that are the box's own mouth, over the body
  const NIGHT = ['#1b1830', '#29223e', '#3f3148', '#5e4550', '#86634f']; // the dark, and the lamplight on it from far to near
  const LAND_MS = 380;    // the box comes down,
  const OPEN_AT = 900;    // rattles, and opens;
  const RISE_MS = 480;    // the prize comes up,
  const NAMED_AT = OPEN_AT + 380; // and is named
  const SKIP_AFTER = 300; // a tap this soon was meant for what was on the screen before
  const painted = {};
  function boxCanvas(name) {
    if (painted[name]) return painted[name];
    const rows = BOX[name];
    const c = document.createElement('canvas');
    c.width = rows[0].length;
    c.height = rows.length;
    const g = c.getContext('2d');
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== '.') { g.fillStyle = BOX_COLORS[r[x]]; g.fillRect(x, y, 1, 1); } });
    return (painted[name] = c);
  }

  let line = Promise.resolve(); // one box at a time
  function unlock(ids, ctx, more) {
    const list = (ids || []).filter((id) => byId[id]);
    if (!list.length) return Promise.resolve();
    line = line.then(() => new Promise((done) => openBox(list, ctx, more, done)));
    return line;
  }
  function openBox(ids, ctx, more, done) {
    const app = document.getElementById('app') || document.body;
    const before = document.activeElement;
    const el = document.createElement('div');
    el.className = 'aw-won';
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    const others = Array.from(app.children).filter((o) => !o.inert && !/^(SCRIPT|STYLE)$/.test(o.tagName)); // everything behind waits
    others.forEach((o) => { o.inert = true; });
    app.appendChild(el);
    const together = ids.length > (more ? 1 : MANY);
    if (together) ids.sort((a, b) => (A.prizes[byId[b].prize].kind === 'place') - (A.prizes[byId[a].prize].kind === 'place')); // the big ones first
    let i = 0;
    let t0 = 0;
    let timer = 0;

    const show = (first) => {
      const a = byId[ids[i]];
      const p = A.prizes[a.prize];
      el.classList.remove('named');
      el.setAttribute('aria-label', together ? ids.length + ' prizes won' : a.name + '. You won: ' + p.name);
      el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="aw-did">' + (together ? '<h2>' + ids.length + ' prizes won</h2>' : '<h2>' + a.name + '</h2><p>' + a.text + '</p>') + '</div>'
        + (together ? '<ul class="aw-spread">' + ids.slice(0, SPREAD).map((id) => '<li>' + picture(byId[id].prize) + '<span class="spoken">' + A.prizes[byId[id].prize].name + '</span></li>').join('') + (ids.length > SPREAD ? '<li>+' + (ids.length - SPREAD) + '</li>' : '') + '</ul>' : '<div class="aw-air"></div>')
        + '<div class="aw-take">' + (together ? '' : '<p>' + p.name + '</p>') + '<button class="go frame lip" data-won="yes">' + (together ? 'See them' : TAKE[p.slot] || TAKE[p.kind]) + '</button>'
        + '<button class="act frame lip" data-won="no">Later' + (!together && ids.length - i > 1 ? '<small>' + (ids.length - i - 1) + ' more</small>' : '') + '</button></div>';
      fillThumbs(el);
      el.focus({ preventScroll: true });
      t0 = Date.now() - (calm() ? 1e6 : first ? 0 : OPEN_AT); // the box stays open for the next one
      step();
    };
    const step = () => {
      clearTimeout(timer);
      if (!el.isConnected) return;
      const t = Date.now() - t0;
      paintBox(el, t, together ? null : byId[ids[i]].prize);
      el.classList.toggle('open', t >= OPEN_AT); // what it was for is said as the lid goes up
      if (t >= NAMED_AT && !el.classList.contains('named')) {
        el.classList.add('named');
        el.querySelector('[data-won="yes"]').focus({ preventScroll: true });
      }
      if (!calm()) timer = setTimeout(step, 50);
    };
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener('hashchange', finish);
      ['stillwaters:scene', 'stillwaters:cabin', 'resize'].forEach((name) => window.removeEventListener(name, again));
      el.remove();
      others.forEach((o) => { o.inert = false; });
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
      if (shown && shown.root.isConnected) render(shown.host, shown.ctx);
      done();
    };
    const again = () => { fillThumbs(el); step(); };
    ['stillwaters:scene', 'stillwaters:cabin', 'resize'].forEach((name) => window.addEventListener(name, again));
    window.addEventListener('hashchange', finish); // he went back, or somewhere else
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-won]');
      if (!b) { if (Date.now() - t0 > SKIP_AFTER && !el.classList.contains('named')) { t0 = Date.now() - NAMED_AT - RISE_MS; step(); } return; }
      if (together) {
        finish();
        if (b.dataset.won === 'yes') { tab = 'awards'; if (shown && shown.root.isConnected) open('awards', 'tab:awards'); else location.hash = '#awards'; }
        return;
      }
      if (b.dataset.won === 'yes') use(byId[ids[i]].prize, true, ctx);
      if (++i < ids.length) show(false); else finish();
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      const named = el.classList.contains('named');
      if (e.key === 'Escape') { e.preventDefault(); el.querySelector('[data-won="no"]').click(); }
      else if (!named && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); }
      else if (e.key === 'Tab') {
        e.preventDefault();
        if (!named) return;
        const stops = Array.from(el.querySelectorAll('button'));
        stops[(stops.indexOf(document.activeElement) + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
      }
    });
    show(true);
  }

  function framed(c) {
    if (!c) return null;
    const out = document.createElement('canvas');
    out.width = c.width + 6;
    out.height = c.height + 6;
    const g = out.getContext('2d');
    [['#d6a24e', 0], ['#8a5f34', 1], ['#5a2836', 2]].forEach((f) => { g.fillStyle = f[0]; g.fillRect(f[1], f[1], out.width - 2 * f[1], out.height - 2 * f[1]); });
    g.drawImage(c, 3, 3);
    return out;
  }

  // The box on the boards in lamplight, t ms after it came. Everything is in art pixels; the words above and below say how much room there is.
  function paintBox(el, t, prize) {
    const c = el.firstChild;
    const scale = Math.max(2, Math.round(el.clientWidth / 125));
    const W = Math.ceil(el.clientWidth / scale);
    const H = Math.ceil(el.clientHeight / scale);
    if (!W || !H) return;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
      c.style.width = W * scale + 'px';
      c.style.height = H * scale + 'px';
    }
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const room = el.querySelector('.aw-spread, .aw-air');
    const top = Math.ceil(room.offsetTop / scale);
    const foot = Math.floor((room.offsetTop + room.offsetHeight) / scale) - 4; // where the box stands
    const body = boxCanvas('body');
    const lid = boxCanvas('lid');
    const wide = boxCanvas('open');
    const left = Math.round((W - body.width) / 2);
    const mouth = foot - body.height;
    const up = t - OPEN_AT; // since it opened

    g.fillStyle = NIGHT[0];
    g.fillRect(0, 0, W, H);
    const far = prize && A.prizes[prize].kind === 'place'; // the whole of a place, as a picture in a frame
    const art = prize && (far ? framed(window.SceneView && window.SceneView.view(prize)) : thumbOf(prize));
    const k = art && art.height * 2 <= mouth - top - 2 && art.width * 2 < W ? 2 : 1;
    const mid = art ? Math.max(top + Math.ceil(art.height * k / 2), Math.round((top + mouth - 14) / 2)) : Math.round((top + mouth - 14) / 2); // where the prize comes to rest
    const rise = 1 - Math.pow(1 - Math.min(1, Math.max(0, up) / RISE_MS), 3);
    const heart = Math.round(mouth - 6 + (mid - mouth + 6) * rise); // the middle of the light, which comes out of the box with the prize
    if (up > 0) { // lamplight in flat steps, spreading as the lid goes up
      const grow = 1 - Math.pow(1 - Math.min(1, up / 420), 3);
      [74, 56, 42, 30].forEach((r, i) => {
        const far = Math.round((r + (calm() ? 0 : Math.floor(t / 420 + i) % 2)) * grow);
        g.fillStyle = NIGHT[i + 1];
        for (let d = -far; d <= far; d++) {
          const half = Math.round(Math.sqrt(far * far - d * d));
          g.fillRect(Math.round(W / 2) - half, heart + d, half * 2, 1);
        }
      });
    }
    // The boards of the dock, seen from the front, and the box's shadow on them.
    g.fillStyle = '#3a2c38';
    g.fillRect(0, foot - 4, W, H - foot + 4);
    g.fillStyle = '#6a4e4a';
    g.fillRect(0, foot - 4, W, 1);
    g.fillStyle = '#2c2230';
    [5, 13].forEach((y) => g.fillRect(0, foot + y, W, 1));
    g.fillStyle = NIGHT[0];
    g.fillRect(0, foot + 14, W, H); // the dark begins above the prize's name
    const fall = Math.min(1, t / LAND_MS);
    const drop = Math.round((1 - fall * fall) * -(foot + 10)) - (t > LAND_MS && t < LAND_MS + 90 ? 2 : 0);
    const shake = t > LAND_MS + 150 && t < OPEN_AT ? [0, 1, 0, -1][Math.floor(t / 50) % 4] : 0;
    if (fall === 1) { g.fillStyle = '#241b28'; g.fillRect(left, foot - 1, body.width, 3); }

    if (up < 0) {
      g.drawImage(body, left + shake, mouth + drop);
      g.drawImage(lid, left + shake, mouth + drop - lid.height + 2 - (shake ? 1 : 0));
      return;
    }
    g.drawImage(wide, left, mouth - wide.height + LID_DEEP);
    if (art) {
      const bob = calm() || up < RISE_MS + 300 ? 0 : Math.round(Math.sin((up - RISE_MS) / 700));
      const y = Math.round(mouth + 4 + (mid - Math.ceil(art.height * k / 2) - mouth - 4) * rise) + bob;
      g.save();
      g.beginPath();
      g.rect(0, 0, W, mouth + 1);
      g.clip(); // it comes out of the box
      g.drawImage(art, Math.round((W - art.width * k) / 2), y, art.width * k, art.height * k);
      g.restore();
    }
    g.drawImage(body, left, mouth);
    if (window.PX && art) { // sparks fly out, then a few go on twinkling
      const count = 11;
      const out = 1 - Math.pow(1 - Math.min(1, up / 520), 3);
      for (let i = 0; i < count; i++) {
        if (calm() ? i % 2 : up > 620 && (Math.floor(t / 220) + i) % 3) continue;
        const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.35;
        const y = Math.round(heart + Math.sin(angle) * (34 + (i % 3) * 5) * out) - 4;
        if (y > mouth - 8 || y < top - 4) continue;
        window.PX.draw(g, i % 3 ? 'spark' : 'star', Math.round(W / 2 + Math.cos(angle) * (38 + (i % 3) * 6) * out) - 4, y, 1);
      }
    }
    if (up < 120 && !calm()) {
      g.fillStyle = 'rgba(255, 243, 208, ' + (up < 60 ? 0.6 : 0.3) + ')';
      g.fillRect(0, 0, W, H);
    }
  }

  window.AwardsView = { render: render, unlock: unlock, dress: dress };
})();
