// friends.js — the Friends screen, and what goes between friends: window.FriendsView. The look is in friends.css, the friends link itself in account.js.
//
// FriendsView.init({ card })       called once by app.js. card() answers the owner's card, which is sent to the server whenever it has changed
// FriendsView.render(host, ctx)    draws the screen into host, or brings the one that is there up to date without redrawing what did not change
// FriendsView.unseen()             nibbles not looked at and verses not answered yet; 'stillwaters:friends' on window says that the number changed
//
// ctx, from app.js: { state, save(), say(text), rerender(), sprite(name, scale), card(), gauge(meter), fishPic(species, scale), fishName(species),
// tierOfFish(species), pick(onPick, label), take(place), visit(host, wall) }
//
// A card is numbers, days and kinds of fish: { streak, best, fish, week, today, catch, wall }. No reference and no words of scripture are in it.
// A verse is sent by its place alone, { book, chapter, first, last }.
//
// Kept in localStorage, beside the record and never in it: stillwaters.friends.v1
//   { who: the person this is about, seen: the nibbles looked at, done: the verses answered here that the server may not know of yet,
//     last: the server's last answer, at: when it came }
// Where no server with accounts answers, two made-up friends stand in, and what is pressed stays on this phone until the page is loaded again.
(function () {
  'use strict';

  const KEY = 'stillwaters.friends.v1';
  const EVERY_MS = 5 * 60 * 1000;  // how often to ask what is waiting, while the app is being looked at
  const CARD_MS = 1500;            // a landing saves several times in a row: the card goes once, after the last
  const TIMEOUT_MS = 15000;
  const DAY_MS = 86400000;
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const METERS = ['month', 'day'];  // the meter of each Bible service shown here: the limit that a new verse is likeliest to meet
  const NO_ANSWER = 'The server did not answer.';

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (n) => Number(n).toLocaleString('en-US');
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = (day) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  const back = (days) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days); };
  const dated = (day) => parse(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const drawn = (fish) => window.FISH.some((f) => f.id === fish); // a friend's phone may have a newer app, with a fish that this one lacks
  const bookOf = (place) => window.BOOKS.find((b) => b.id === place.book && place.chapter <= b.chapters);
  const refOf = (place) => bookOf(place).name + ' ' + place.chapter + ':' + place.first + (place.last > place.first ? '-' + place.last : '');
  const nibbleKey = (n) => n.from + ' ' + n.day;

  let ctx = null;          // as last handed over by the app
  let page = null;         // the screen, while it is on
  let card = null;         // answers the owner's own card
  let mode = '';           // 'live': friends from the server. 'sample': made-up ones. 'signin': nobody is signed in. 'silent': no answer, and nothing known from before. '' until the first answer
  let silent = false;      // live, but the last question got no answer
  let kept = { who: 0, seen: [], done: [], last: null, at: 0 };
  let fresh = new Set();   // the nibbles that were new on this visit to the screen: they stay in sight until he leaves it
  let notes = {};          // how the last press went: under a friend by their number, under a verse by 'gift' and its number
  let counted = 0;         // unseen(), as last told
  let sent = '';           // the card as the server last took it
  let cardTimer = 0;
  let asking = null;

  const samples = [
    { id: -1, name: 'Sam', nibbled: false, at: iso(new Date()), card: { streak: 12, best: 20, fish: 31, today: 1, week: DAYS.map((d, i) => (i <= new Date().getDay() ? 1 : 0)), catch: { fish: 'golden_trout', tier: 'legendary', day: iso(back(6)) },
      wall: [{ fish: 'golden_trout', x: 0.5, y: 0.3 }, { fish: 'bluegill', x: 0.25, y: 0.6 }, { fish: 'pumpkinseed', x: 0.75, y: 0.6 }] } },
    { id: -2, name: 'Riley', nibbled: false, at: iso(new Date()), card: { streak: 3, best: 9, fish: 8, today: 0, week: DAYS.map((d, i) => (i < new Date().getDay() && i % 3 ? 1 : 0)), catch: { fish: 'arctic_char', tier: 'rare', day: iso(back(15)) }, wall: [] } },
  ];
  const friends = () => (mode === 'sample' ? samples : kept.last ? kept.last.friends : []);

  function keep() { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) { /* storage blocked or full: it lasts as long as the page */ } }
  function unseen() {
    if (mode !== 'live') return 0;
    return kept.last.nibbles.filter((n) => !kept.seen.includes(nibbleKey(n))).length + kept.last.gifts.length;
  }
  function tell() {
    if (unseen() === counted) return;
    counted = unseen();
    window.dispatchEvent(new Event('stillwaters:friends'));
  }

  // ---------- the server ----------
  // Rejects with { code, message }: one of the server's own, or 'offline' when there is no answer or it is not ours.
  async function ask(path, method, body) {
    const stop = new AbortController();
    const limit = setTimeout(() => stop.abort(), TIMEOUT_MS);
    try {
      const response = await fetch('/api/' + path, Object.assign({ cache: 'no-store', signal: stop.signal }, body && { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }));
      const answer = await response.json();
      if (response.ok && answer && (answer.ok === true || Array.isArray(answer.friends))) return answer;
      throw (answer && answer.error) || {};
    } catch (error) {
      throw typeof error.code === 'string' ? error : { code: 'offline', message: NO_ANSWER };
    } finally {
      clearTimeout(limit);
    }
  }
  const post = (path, body) => (mode === 'sample' ? Promise.resolve() : ask(path, 'POST', body));

  function look() {
    if (!asking) asking = learn().finally(() => { asking = null; draw(); tell(); });
    return asking;
  }
  async function learn() {
    for (const id of kept.done) try { await ask('gift-done', 'POST', { id: id }); } catch (error) { /* told already, or told again next time */ }
    try {
      const answer = await ask('friends');
      if (!answer.me) { mode = 'sample'; return; }
      if (answer.me.id !== kept.who) kept = { who: answer.me.id, seen: [], done: [] };
      kept.done = kept.done.filter((id) => answer.gifts.some((g) => g.id === id)); // the others are off the server's list, so they cannot come back
      answer.gifts = answer.gifts.filter((g) => !kept.done.includes(g.id) && bookOf(g.place));
      kept.seen = kept.seen.filter((key) => answer.nibbles.some((n) => nibbleKey(n) === key));
      kept.last = answer;
      kept.at = Date.now();
      mode = 'live';
      silent = false;
      keep();
      sendCard();
    } catch (error) {
      if (error.code === 'signin') mode = 'signin';
      else if (kept.last) { mode = 'live'; silent = true; } else mode = window.VerseStore.hasServer() || window.Persist.status().who ? 'silent' : 'sample';
    }
  }
  // Only for the person this phone's record belongs to: the page may still be open on one person's days after another has signed in.
  async function sendCard() {
    clearTimeout(cardTimer);
    cardTimer = 0;
    if (mode !== 'live' || window.Persist.status().who !== kept.who) return;
    const mine = JSON.stringify(card());
    if (mine === sent) return;
    try { await ask('card?who=' + kept.who, 'PUT', JSON.parse(mine)); sent = mine; } catch (error) { /* it goes the next time the server is asked anything */ }
  }

  // ---------- between friends ----------
  function note(key, words) {
    notes[key] = words;
    ctx.say(words);
    draw();
  }
  async function nibble(friend) {
    if (friend.nibbled) { ctx.say(friend.name + ' had your nibble today. Again tomorrow.'); return; }
    friend.nibbled = true;
    note(friend.id, 'You gave ' + friend.name + '’s line a nibble');
    try { await post('nibble', { to: friend.id }); } catch (error) {
      if (error.code === 'already') return;
      friend.nibbled = false;
      note(friend.id, error.message);
      if (error.code === 'bad_friend') look(); // they are gone
    }
  }
  function send(friend) {
    ctx.pick(async (picked) => {
      const place = { book: picked.book, chapter: picked.chapter, first: picked.first, last: picked.last };
      try {
        await post('gift', { to: friend.id, place: place });
        note(friend.id, 'Sent ' + refOf(place));
      } catch (error) {
        note(friend.id, error.message);
        if (error.code === 'bad_friend') look();
      }
    }, friend.name.split(' ')[0]); // the picker says "Add to Sam", on a button with no room for a long name
  }
  async function answer(gift, take) {
    if (take) {
      const taken = await ctx.take(gift.place);
      if (!taken.ok) { note('gift' + gift.id, taken.message); return; }
      ctx.say(taken.message);
    } else ctx.say('Put aside');
    kept.last.gifts = kept.last.gifts.filter((g) => g.id !== gift.id);
    kept.done.push(gift.id); // from here on it is answered, whether or not the server hears of it now
    keep();
    draw();
    tell();
    ask('gift-done', 'POST', { id: gift.id }).catch(() => {}); // told again when the server is next asked
  }
  // Someone's cabin, over the app. The sheet is as tall as the screen, since the room is.
  function visit(friend, opener) {
    const wall = (friend.card ? friend.card.wall : []).filter((m) => drawn(m.fish));
    const sheet = document.createElement('dialog');
    sheet.className = 'fr-over';
    sheet.setAttribute('aria-labelledby', 'fr-whose');
    sheet.innerHTML = '<div class="fr-sheet"><header class="st-head"><h2 id="fr-whose">' + esc(friend.name) + '’s cabin</h2><button class="icon" aria-label="Close">' + ctx.sprite('btn_close', 2) + '</button></header>'
      + (wall.length ? '<div class="fr-room"></div>' : '<p class="fr-bare">No fish on the wall yet.</p>') + '</div>';
    document.getElementById('app').appendChild(sheet);
    window.PX.hydrate(sheet);
    const shut = () => sheet.close();
    window.addEventListener('hashchange', shut); // the phone's Back
    sheet.querySelector('.icon').addEventListener('click', shut);
    sheet.showModal();
    const stop = wall.length ? ctx.visit(sheet.querySelector('.fr-room'), wall) : null; // once it is up: before that the room has no size
    sheet.addEventListener('close', () => {
      window.removeEventListener('hashchange', shut);
      if (stop) stop();
      sheet.remove();
      const again = page.querySelector('[data-fr="visit"][data-v="' + friend.id + '"]');
      if (again) again.focus({ preventScroll: true });
    });
  }

  // ---------- the screen ----------
  function limitsHTML() {
    const all = window.USAGE.providers.map((p) => ({ who: p.versions.length < 2 ? p.versions.join() : p.versions.slice(0, -1).join(', ') + ' and ' + p.versions[p.versions.length - 1], key: p.key, meter: p.meters.find((m) => METERS.includes(m.key)) })).filter((p) => p.meter);
    if (!all.length) return '';
    return '<h2>Bible lookups' + (window.USAGE_LIVE || mode === 'sample' ? '' : '<span class="tag">sample</span>') + '</h2>'
      + all.map((p) => '<div class="fr-meter"><h3>' + esc(p.who) + (p.key === false ? '<small>no key yet</small>' : '') + '</h3>' + ctx.gauge(p.meter) + '</div>').join('')
      + '<p class="st-quiet">Bible text comes from ' + (['', 'a service', 'two services', 'three services'][all.length] || all.length + ' services') + ', and everyone here shares ' + (all.length > 1 ? 'their limits' : 'its limit') + '. A verse is fetched once and then kept, so practice costs nothing. Adding a new verse or version uses a lookup.</p>'
      + (window.Account.isFriend() ? '' : '<a class="st-line" href="#usage"><span>All API calls</span>' + ctx.sprite('btn_next', 1) + '</a>'); // the owner's to watch
  }
  function waitingHTML() {
    if (mode !== 'live') return '';
    const today = iso(new Date());
    const nibbles = kept.last.nibbles.filter((n) => n.day === today || fresh.has(nibbleKey(n)));
    if (!nibbles.length && !kept.last.gifts.length) return '';
    return '<h2>For you</h2><ul>' + kept.last.gifts.map((g) => '<li><div class="fr-came">' + ctx.sprite('ico_send', 2) + '<p><b>' + esc(g.name) + '</b> sent you <span class="ref">' + esc(refOf(g.place)) + '</span></p></div>'
        + '<div class="fr-two"><button class="act frame lip sure" data-fr="add" data-v="' + g.id + '" aria-label="Add ' + esc(refOf(g.place)) + '">Add</button><button class="act frame lip" data-fr="aside" data-v="' + g.id + '" aria-label="Not now, ' + esc(refOf(g.place)) + '">Not now</button></div>'
        + (notes['gift' + g.id] ? '<p class="fr-note">' + esc(notes['gift' + g.id]) + '</p>' : '') + '</li>').join('')
      + nibbles.map((n) => '<li><div class="fr-came">' + ctx.sprite('ico_nibble', 2) + '<p><b>' + esc(n.name) + '</b> gave your line a nibble' + (n.day === today ? '' : ' <small>' + dated(n.day) + '</small>') + '</p></div></li>').join('') + '</ul>';
  }
  // at: the day the card was sent. One that is not from today says less than it did: a new week has begun, or the streak has not been kept up.
  function personHTML(name, mine, at) {
    if (!mine) return '<h2>' + esc(name) + '</h2><p class="fr-numbers">Nothing to show yet</p>';
    const now = new Date().getDay();
    const old = Math.round((back(0) - parse(at)) / DAY_MS);
    const week = old > now ? mine.week.map(() => 0) : mine.week;
    const streak = old > mine.today ? 0 : mine.streak;
    const met = DAYS.filter((d, i) => week[i]);
    return '<h2>' + esc(name) + '</h2><div class="fr-days"><p class="fr-numbers"><span><b>' + num(streak) + '</b> day streak</span> <span><b>' + num(mine.fish) + '</b> fish found</span></p>'
      + '<div class="fr-week" role="img" aria-label="This week: ' + (met.join(', ') || 'no days yet') + '">' + DAYS.map((d, i) => '<span' + (i === now ? ' class="now"' : '') + '><i' + (week[i] ? ' class="on"' : '') + '></i>' + d[0] + '</span>').join('') + '</div></div>'
      + (mine.catch && drawn(mine.catch.fish) ? '<div class="fr-catch">' + ctx.fishPic(mine.catch.fish, 2) + '<p>' + esc(ctx.fishName(mine.catch.fish)) + '<small>' + (mine.catch.tier === 'rare' ? 'Rare' : 'Legendary') + ', ' + dated(mine.catch.day) + '</small></p></div>' : '');
  }
  function peopleHTML() {
    const me = mode === 'live' ? kept.last.me.name : '';
    const press = (what, f, icon, words, said, more) => '<button class="frame' + (more || ' lip"') + ' data-fr="' + what + '" data-v="' + f.id + '" aria-label="' + esc(said) + '">' + ctx.sprite(icon, 2) + '<span>' + words + '</span></button>';
    const asleep = { signin: '<p>Sign in to see your friends.</p><button class="act frame lip" data-set="signin">Sign in</button>', silent: '<p>' + NO_ANSWER + ' Your friends show once it does.</p>' }[mode]
      || (silent ? '<p>' + NO_ANSWER + ' This is from ' + new Date(kept.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.</p>' : mode === 'live' && !friends().length ? '<p>Nobody else is here yet.</p>' : '');
    return '<ul><li class="st-set frame">' + personHTML(me || 'You', ctx.card(), iso(new Date())) + '</li>'
      + (asleep ? '<li class="fr-asleep">' + asleep + '</li>' : '')
      + friends().map((f) => '<li class="st-set frame">' + personHTML(f.name, f.card, f.at || '')
        + '<div class="fr-do">' + press('nibble', f, f.nibbled ? 'btn_check' : 'ico_nibble', f.nibbled ? 'Nibbled' : 'Nibble', f.nibbled ? f.name + ' had your nibble today' : 'Give ' + f.name + ' a nibble', f.nibbled ? ' done" aria-disabled="true"' : '')
        + press('send', f, 'ico_send', 'Send a verse', 'Send ' + f.name + ' a verse') + press('visit', f, 'ico_cabin', 'Visit cabin', 'Visit ' + f.name + '’s cabin') + '</div>'
        + (notes[f.id] ? '<p class="fr-note">' + esc(notes[f.id]) + '</p>' : '') + '</li>').join('') + '</ul>';
  }

  const PARTS = [['fr-sample', () => (mode === 'sample' ? 'sample' : '')], ['fr-link', () => { const html = window.Account.linkHTML(); return html && '<h2>Friends link</h2>' + html; }], ['fr-limits', limitsHTML], ['fr-wait', waitingHTML], ['fr-people', peopleHTML]];
  function draw() {
    if (!page || !page.isConnected) return;
    if (mode === 'live' && !document.hidden) {
      const news = kept.last.nibbles.map(nibbleKey).filter((key) => !kept.seen.includes(key));
      if (news.length) {
        news.forEach((key) => fresh.add(key));
        kept.seen = kept.seen.concat(news);
        keep();
      }
    }
    PARTS.forEach((part) => {
      const el = page.querySelector('.' + part[0]);
      const html = part[1]();
      if (el.html === html) return;
      const at = el.contains(document.activeElement) && document.activeElement.dataset;
      el.html = html;
      el.innerHTML = html;
      el.hidden = !html;
      window.PX.hydrate(el);
      if (!at) return;
      const name = at.fr ? 'fr' : 'set';
      const same = at[name] && el.querySelector('[data-' + name + '="' + at[name] + '"]' + (at.v === undefined ? '' : '[data-v="' + at.v + '"]'));
      (same || el.querySelector('button') || page.querySelector('h1')).focus({ preventScroll: true });
    });
  }
  function onPage(e) {
    const el = e.target.closest('[data-fr], [data-set]');
    if (!el || (el.dataset.set && window.Account.press(el))) return;
    const id = Number(el.dataset.v);
    const what = el.dataset.fr;
    if (what === 'add' || what === 'aside') answer(kept.last.gifts.find((g) => g.id === id), what === 'add');
    else {
      const friend = friends().find((f) => f.id === id);
      if (what === 'nibble') nibble(friend); else if (what === 'send') send(friend); else visit(friend);
    }
  }
  function render(host, handed) {
    ctx = handed;
    if (!page || page.parentNode !== host) {
      page = document.createElement('div');
      page.className = 'page fr-page';
      page.innerHTML = '<header class="phead"><h1 class="title" tabindex="-1">Friends</h1><span class="tag fr-sample"></span></header>'
        + '<section class="st-set frame fr-link"></section><section class="st-set frame fr-limits"></section><section class="st-set frame fr-wait"></section><section class="fr-people" aria-label="People"></section>';
      page.addEventListener('click', onPage);
      host.replaceChildren(page);
      fresh = new Set();
      notes = {};
      look();
    }
    draw();
    tell();
  }

  function init(from) {
    card = from.card;
    try { kept = Object.assign(kept, JSON.parse(localStorage.getItem(KEY))); } catch (e) { /* storage blocked, or not ours to read: start with nothing */ }
    if (kept.last && kept.who === window.Persist.status().who) mode = 'live'; else kept = { who: 0, seen: [], done: [], last: null, at: 0 };
    tell();
    look();
    setInterval(() => { if (!document.hidden && mode !== 'sample') look(); }, EVERY_MS);
    window.addEventListener('stillwaters:saved', () => { clearTimeout(cardTimer); cardTimer = setTimeout(sendCard, CARD_MS); });
    window.addEventListener('stillwaters:account', draw);
    window.addEventListener('online', look);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); else if (cardTimer) sendCard(); });
  }

  window.FriendsView = { render: render, init: init, unseen: unseen };
})();
