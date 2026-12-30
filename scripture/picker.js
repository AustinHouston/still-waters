// picker.js — choosing a verse or a passage: book, chapter, verses. No typing, and hardly any words but the reference itself.
//
// window.Picker = { open({ onPick, taken, label, returnFocus }), close(), isOpen() }
//   onPick(verse, version)  adds it, and answers { ok: true, full } or { ok: false, message }; nothing at all counts as added.
//                  version is the one chosen for this verse here: the standard one unless he changed it
//   taken          the ids already in that week, or a function giving them
//   label          which week is being filled ("Next week"), or a function giving it; it is named at every step and on the button that adds
//   returnFocus    the element that opened the sheet
// The sheet stays open after a verse is added, so several can be chosen in one visit; the button under the thumb then says Done.
// With no server the steps are the same. A dot marks what has words already, a chapter of unknown length shows a grid that can be
// made longer, and a verse without words is added as a reference that waits for them.
// The sheet is built once and lives at the end of <body>, above everything app.js draws. Verses and text come from VerseStore.
(function () {
  'use strict';

  const REST_MS = 550;      // how long a selection must rest before its text is fetched, so that 28 then 30 is one request
  const POP_MS = 400;       // how long to wait for the browser to go back one entry before carrying on without it
  const TWICE_MS = 600;     // a second tap this soon after Add was meant for Add, not for the Done that took its place
  const MORE = 30;          // how many verses a chapter of unknown length shows, and how many more each time
  const MOST = 180;         // and where that stops
  const LONG_NAME = 10;     // a book name longer than this gives way to its short form once there are verses beside it
  const GROUPS = { OT: [['Law', 5], ['History', 12], ['Wisdom', 5], ['Prophets', 17]], NT: [['Gospels', 4], ['Acts', 1], ['Letters', 21], ['Revelation', 1]] };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const Store = window.VerseStore;
  let el = null;            // the backdrop, once built
  let head, week, live, body, foot;
  let opts = null;          // what open() was given, while open
  let step = 'book';        // 'book', 'chapter' or 'verse'
  let testament = 'OT';
  let book = null;          // an entry of window.BOOKS
  let chapter = 0;
  let count = 0;            // verses in the grid
  let whole = false;        // whether that is known to be the whole chapter
  let sel = null;           // { first, last, hint }: hint is a suggestion not yet touched
  let shown = null;         // what the paper card holds: { state: 'empty' | 'loading' | 'text' | 'later' | 'taken' | 'error' | 'said', ... }
  let asked = null;         // the version tapped for this pick; null leaves it to VerseStore: the verse's own, or the standard one
  let pair = [];            // the two versions that stand as buttons in this visit
  let added = 0;            // when the last verse was added
  let full = false;         // whether the week has no room left
  let turn = 0;             // goes up whenever an answer still on its way would be out of date
  let rest = 0;
  let pushed = false;       // whether our history entry is on the stack
  let popping = null;       // our own history.back(), until it has landed: { timer, keep }
  let opened = 0;           // which opening this is, so an old one cannot draw into a new one

  const label = (v) => window.VersionPick.label(v);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sp = (name, scale, cls) => '<img class="px' + (cls ? ' ' + cls : '') + '" data-sprite="' + name + '" data-scale="' + scale + '" alt="">';
  const shut = '<button class="icon" data-pk="shut" aria-label="Close">' + sp('btn_close', 2) + '</button>';
  const place = () => ({ book: book.id, chapter: chapter, first: sel.first, last: sel.last });
  const isTaken = () => !!sel && opts.taken().includes(Store.idFor(place()));
  const version = () => asked || Store.versionOf(sel ? Store.idFor(place()) : '');
  // The places whose words are here already, while there is no server to bring the others; with one, every verse has words and nothing is marked.
  const worded = () => (Store.hasServer() ? [] : Store.all().filter((v) => Store.status(v.id) === 'ready'));
  // The week being filled, inside a sentence: "next week", or dates as they are.
  const weekName = () => (opts.label() || 'This week').replace(/^(This|Next) week$/, (m) => m.toLowerCase());
  const weekFull = () => (opts.label() || 'This week') + ' is full.';

  function build() {
    el = document.createElement('div');
    el.className = 'pk';
    el.hidden = true;
    el.innerHTML = '<div class="pk-sheet" role="dialog" aria-modal="true" aria-label="Choose a verse" tabindex="-1">'
      + '<div class="pk-head"></div><p class="pk-week"></p><p class="pk-live" aria-live="polite"></p><div class="pk-body"></div><div class="pk-foot"></div></div>';
    document.body.appendChild(el);
    head = el.querySelector('.pk-head');
    week = el.querySelector('.pk-week');
    live = el.querySelector('.pk-live');
    body = el.querySelector('.pk-body');
    foot = el.querySelector('.pk-foot');
    el.addEventListener('click', onClick);
    body.addEventListener('scroll', markCut);
  }

  // Where the grid goes on out of sight its edge fades (.cut-bottom in app.css), so that there is more to find shows even when a row ends right at the edge.
  function markCut() {
    body.classList.toggle('cut-top', body.scrollTop > 2);
    body.classList.toggle('cut-bottom', body.scrollHeight - body.clientHeight - body.scrollTop > 2);
  }

  function say(text) { live.textContent = text; } // for a screen reader: every result that is only drawn otherwise

  // ---------- drawing ----------
  function drawHead() {
    let html;
    const weeks = opts.weeks ? opts.weeks() : [];
    week.innerHTML = (weeks.length ? '<span class="seg" role="group" aria-label="Which week">' + weeks.map((w) => '<button data-pk="week" data-v="' + w.key + '" aria-pressed="' + w.on + '"' + (w.full ? ' disabled' : '') + '>' + esc(w.name) + '</button>').join('') + '</span>' : '<b>' + esc(opts.label()) + '</b>')
      + '<span>Pick a ' + step + (step === 'verse' ? ' or passage' : '') + '</span>';
    if (step === 'book') {
      html = '<div class="seg trans" role="group" aria-label="Testament">' + [['OT', 'Old'], ['NT', 'New']].map((t) => '<button data-pk="testament" data-v="' + t[0] + '" aria-pressed="' + (testament === t[0]) + '">' + t[1] + '</button>').join('') + '</div>';
    } else {
      const name = sel && step === 'verse' && book.name.length > LONG_NAME ? book.abbr : book.name;
      html = '<div class="pk-ref"><button class="pk-part" data-pk="to-book" aria-label="' + esc(book.name) + ', change book">' + esc(name) + '</button>'
        + (step === 'verse' ? '<button class="pk-part" data-pk="to-chapter" aria-label="Chapter ' + chapter + ', change chapter">' + chapter + '</button>' : '')
        + (sel ? '<span aria-hidden="true">:</span><button class="pk-part" data-pk="clear" aria-label="Verses ' + sel.first + (sel.last > sel.first ? ' to ' + sel.last : '') + ', clear">' + sel.first + (sel.last > sel.first ? '-' + sel.last : '') + '</button>' : '') + '</div>';
    }
    head.innerHTML = html + '<span class="pk-grow"></span>' + shut;
    window.PX.hydrate(head);
  }

  const cell = (kind, v, text, label, now, dot) => '<button class="pk-cell' + (dot ? ' dot' : '') + '" data-pk="' + kind + '" data-v="' + v + '" aria-label="' + esc(label) + (dot ? ', words ready' : '') + '"' + (now ? ' aria-current="true"' : '') + '>' + esc(text) + '</button>';
  // What the dot means, said wherever there is one.
  const key = (dots) => (dots.length ? '<p class="pk-key" aria-hidden="true"><i class="pk-dot"></i>Words ready now</p>' : '');

  // The cells for verses from..to. One already in the week carries a little hooked fish.
  function verseCells(from, to) {
    const here = (v) => v && v.book === book.id && v.chapter === chapter;
    const mine = opts.taken().map(Store.get).filter(here);
    const dots = worded().filter(here);
    const holds = (list, n) => list.some((v) => n >= v.first && n <= v.last);
    return Array.from({ length: to - from + 1 }, (_, i) => {
      const n = from + i;
      const has = holds(mine, n);
      const dot = !has && holds(dots, n);
      return '<button class="pk-cell' + (has ? ' has' : dot ? ' dot' : '') + '" data-pk="verse" data-v="' + n + '" aria-label="Verse ' + n + (has ? ', already in the week' : dot ? ', words ready' : '') + '">' + n + (has ? sp('hook_fish', 2) : '') + '</button>';
    }).join('');
  }

  function draw() {
    turn += 1;
    clearTimeout(rest);
    drawHead();
    foot.hidden = step !== 'verse' || !count;
    const dots = worded();
    if (step === 'book') {
      const books = window.BOOKS.filter((b) => b.testament === testament);
      let at = 0;
      body.innerHTML = key(dots) + GROUPS[testament].map((g) => {
        const cells = books.slice(at, at += g[1]).map((b) => cell('book', b.id, b.abbr, b.name, b === book, dots.some((v) => v.book === b.id))).join('');
        return '<div class="pk-grid five" role="group" aria-label="' + g[0] + '">' + cells + '</div>';
      }).join('');
    } else if (step === 'chapter') {
      const inBook = dots.filter((v) => v.book === book.id);
      body.innerHTML = key(inBook) + '<div class="pk-grid six" role="group" aria-label="Chapters of ' + esc(book.name) + '">'
        + Array.from({ length: book.chapters }, (_, i) => cell('chapter', i + 1, i + 1, book.name + ' ' + (i + 1), i + 1 === chapter, inBook.some((v) => v.chapter === i + 1))).join('') + '</div>';
    } else {
      body.innerHTML = key(dots.filter((v) => v.book === book.id && v.chapter === chapter))
        + (whole ? '<button class="pk-cell pk-all" data-pk="all">Whole chapter</button>' : '')
        + '<div class="pk-grid six" role="group" aria-label="Verses of ' + esc(book.name) + ' ' + chapter + '">' + verseCells(1, count) + '</div>'
        + (whole ? '' : '<button class="pk-cell pk-more" data-pk="more" aria-label="More verses">More</button><p class="pk-end">The chapter may end sooner than this.</p>');
      markVerses();
      if (!whole) body.querySelector('.pk-more').hidden = count >= MOST;
    }
    window.PX.hydrate(body);
    // Start with the place last used in view, in the middle.
    const now = body.querySelector('[aria-current], [aria-pressed="true"]');
    body.scrollTop = now ? now.offsetTop - (body.clientHeight - now.offsetHeight) / 2 : 0;
    markCut();
  }

  // More of a chapter whose length is not known, under what is already there.
  function drawMore() {
    const from = count + 1;
    count = Math.min(count + MORE, MOST);
    body.querySelector('.pk-grid').insertAdjacentHTML('beforeend', verseCells(from, count));
    body.querySelector('.pk-more').hidden = count >= MOST;
    markVerses();
    window.PX.hydrate(body);
    markCut();
    body.querySelector('[data-pk="verse"][data-v="' + from + '"]').focus({ preventScroll: true });
  }

  // A screen that waits for the server, or tells what it said: the header stays, so there is always a way back.
  function drawWait(error) {
    foot.hidden = true;
    say(error ? plain(error) : 'Loading');
    body.innerHTML = '<div class="pk-wait">' + (error ? '<p>' + esc(plain(error)) + '</p><button class="icon frame" data-pk="again" aria-label="Try again">' + sp('btn_again', 2) + '</button>'
      : sp('bobber', 4, 'pk-bob')) + '</div>';
    window.PX.hydrate(body);
    markCut();
  }

  function markVerses() {
    body.querySelectorAll('[data-pk="verse"]').forEach((c) => {
      const n = Number(c.dataset.v);
      const on = !!sel && n >= sel.first && n <= sel.last;
      c.setAttribute('aria-pressed', String(on && !sel.hint));
      c.classList.toggle('hint', on && !!sel.hint);
      c.classList.toggle('end', on && !sel.hint && (n === sel.first || n === sel.last));
    });
    if (whole) body.querySelector('[data-pk="all"]').setAttribute('aria-pressed', String(!!sel && !sel.hint && sel.first === 1 && sel.last === count));
  }

  function plain(error) {
    if (error.code === 'limit') {
      const d = (error.resets || '').split('-').map(Number);
      return 'No more lookups' + (d.length === 3 ? ' until ' + MONTHS[d[1] - 1] + ' ' + d[2] : ' for now') + '.';
    }
    if (error.code === 'offline') return 'Can\'t reach the server.';
    if (error.code === 'no_such_verse') return 'That verse does not exist.';
    if (error.code === 'not_in_version') return 'No version here has this verse.';
    if (error.code === 'too_long') return error.message;
    return 'The Bible service had a problem.';
  }
  const canWait = (error) => ['limit', 'offline', 'upstream', 'server', 'no_key'].includes(error.code); // the verse is fine; only its text has to come later

  // The paper card and the gold button. Their place is kept even when nothing is chosen, so nothing moves under the thumb.
  function drawFoot() {
    const s = shown;
    const ref = sel ? Store.refText(place()) : '';
    const reading = version();
    let card = '';
    if (s.state === 'loading') card = '<div class="pk-mid">' + sp('bobber', 3, 'pk-bob') + '</div>';
    let words = '';
    if (s.state === 'empty') words = 'Tap a verse. For a passage, tap its last verse too.';
    if (s.state === 'later') words = 'The words come once the server is running.';
    if (s.state === 'loading') words = ref + ', loading';
    if (s.state === 'taken') words = 'Already in ' + weekName() + '.';
    if (s.state === 'said') words = s.text;
    if (['empty', 'later', 'taken', 'said'].includes(s.state)) card = '<div class="pk-mid">' + (s.state === 'taken' || s.good ? sp('hook_fish', 3) : '') + '<p>' + esc(words) + '</p></div>';
    if (s.state === 'error') {
      words = plain(s.error) + (canWait(s.error) && !full ? ' Add it now and the text will follow.' : '');
      card = '<div class="pk-mid"><p>' + esc(words) + '</p>'
        + (canWait(s.error) && s.error.code !== 'limit' ? '<button class="icon frame pk-retry" data-pk="retry" aria-label="Try again">' + sp('btn_again', 2) + '</button>' : '') + '</div>';
    }
    if (s.state === 'text') {
      const t = s.text;
      const lack = Store.lack(t, reading);
      const source = t.real ? label(t.version) : t.standIn + ' sample';
      words = ref + ', ' + source + ' text ready. ' + lack;
      const verses = t.parts.map((p) => '<span class="v">' + (t.parts.length > 1 ? '<sup>' + p.n + '</sup>' : '') + esc(p.text) + '</span>').join(' ');
      card = '<span class="tag">' + source + '</span>' + (t.real ? window.VersionPick.linkHTML(t.version) : '')
        + (lack ? '<p class="pk-lack">' + lack + '</p>' : '') + '<p class="pk-text">' + verses + '</p>';
    }
    say(s.state === 'later' ? ref + '. ' + words : words);
    const no = full || !sel || s.state === 'taken' || (s.state === 'error' && !canWait(s.error));
    const go = foot.querySelector('.go');
    foot.querySelector('.pk-card').innerHTML = card;
    foot.querySelector('.pk-card').scrollTop = 0;
    // Once something has been added and nothing new is chosen, the same place under the thumb is the way out.
    const done = full || (!sel && opts.picked.length > 0);
    go.dataset.pk = done ? 'done' : 'go';
    go.classList.toggle('quiet', done);
    go.innerHTML = done ? 'Done' : '<i class="plus"></i><span>Add<small>to ' + esc(weekName()) + '</small></span>';
    go.disabled = no && !done;
    if (done) go.removeAttribute('aria-label'); else go.setAttribute('aria-label', 'Add ' + (ref ? ref + ', ' + label(reading) + ', ' : '') + 'to ' + weekName());
    const box = foot.querySelector('.pk-versions');
    const held = box.contains(document.activeElement) && document.activeElement.dataset.v;
    box.innerHTML = window.VersionPick.html({ key: 'pick', name: 'Version for this verse', pair: pair, current: reading, attr: (v) => 'data-pk="version" data-v="' + v + '"',
      disabled: full || s.state === 'taken' }); // its version is changed on the verse itself
    if (held) box.querySelector('[data-v="' + held + '"]').focus({ preventScroll: true });
    window.PX.hydrate(foot);
  }

  // The selection changed: redraw what follows from it, and fetch its text once it has rested.
  function choose(next) {
    sel = next;
    turn += 1;
    clearTimeout(rest);
    const held = document.activeElement && head.contains(document.activeElement);
    drawHead();
    if (held) head.querySelector('[data-pk="to-chapter"]').focus({ preventScroll: true });
    markVerses();
    shown = !sel ? { state: 'empty' } : isTaken() ? { state: 'taken' } : full ? { state: 'said', text: weekFull() } : { state: 'loading' };
    drawFoot();
    if (shown.state === 'loading') rest = setTimeout(fetchPreview, Store.hasServer() ? REST_MS : 0);
  }
  function fetchPreview() {
    const mine = turn;
    shown = { state: 'loading' };
    drawFoot();
    Store.preview(place(), version()).then((text) => ({ state: 'text', text: text }), (error) => (error.code === 'later' ? { state: 'later' } : { state: 'error', error: error })).then((result) => {
      if (mine !== turn || !opts) return;
      shown = result;
      drawFoot();
    });
  }

  // ---------- moving between the steps ----------
  function focusStep() {
    const to = body.querySelector('[aria-current], .hint, [aria-pressed="true"]') || body.querySelector('button') || el.querySelector('.pk-sheet');
    to.focus({ preventScroll: true });
  }
  function toBook() { step = 'book'; sel = null; testament = book ? book.testament : testament; draw(); focusStep(); }
  function toChapter() {
    if (book.chapters === 1) { chapter = 1; toVerses(null); return; }
    step = 'chapter';
    sel = null;
    draw();
    focusStep();
  }
  // after: the last verse chosen here before; the one following it is offered.
  function toVerses(after) {
    step = 'verse';
    sel = null;
    asked = null;
    count = 0;
    turn += 1;
    clearTimeout(rest);
    drawHead();
    drawWait(null);
    el.querySelector('.pk-sheet').focus({ preventScroll: true });
    const mine = turn;
    Store.chapterVerses(book.id, chapter).then((n) => {
      if (mine === turn && opts) drawVerses(n, after);
    }, (error) => {
      if (mine !== turn || !opts) return;
      if (error.code === 'later' || canWait(error)) { drawVerses(0, null); return; } // choosing goes on without the count; the reference is checked when its text is fetched
      drawWait(error);
      focusStep();
    });
  }
  // n: how many verses the chapter has, 0 when nobody here can say.
  function drawVerses(n, after) {
    const furthest = Store.all().filter((v) => v.book === book.id && v.chapter === chapter).reduce((most, v) => Math.max(most, v.last), 1);
    whole = n > 0;
    count = n || Math.min(Math.ceil(furthest / MORE) * MORE, MOST);
    const singles = (v) => opts.taken().includes(Store.idFor({ book: book.id, chapter: chapter, first: v, last: v }));
    let next = after && whole ? after + 1 : 0;
    while (next && next <= count && singles(next)) next += 1;
    sel = next && next <= count && !full ? { first: next, last: next, hint: true } : null;
    foot.innerHTML = '<article class="pk-card frame"></article><div class="pk-do"><div class="pk-versions"></div>'
      + '<button class="go frame lip" data-pk="go"></button></div>';
    draw();
    choose(sel);
    focusStep();
  }

  function tapVerse(n) {
    if (!sel || sel.hint) choose({ first: n, last: n });
    else if (sel.first === sel.last) choose(n === sel.first ? null : { first: Math.min(n, sel.first), last: Math.max(n, sel.first) });
    else if (n === sel.first) choose({ first: sel.last, last: sel.last });
    else if (n === sel.last) choose({ first: sel.first, last: sel.first });
    else if (n < sel.first) choose({ first: n, last: sel.last });
    else choose({ first: sel.first, last: n }); // past the end stretches the range; inside it, the end comes in to here
  }

  function onClick(e) {
    if (e.target === el) { close(); return; }
    const b = e.target.closest('[data-pk]');
    if (!b) return;
    const act = b.dataset.pk;
    if (act === 'shut') close();
    else if (act === 'week') { // what is chosen stays chosen; only where it goes changes
      opts.setWeek(b.dataset.v);
      const keep = sel;
      if (step === 'verse' && count) { draw(); choose(keep); } else drawHead();
      week.querySelector('[data-v="' + b.dataset.v + '"]').focus({ preventScroll: true });
    }
    else if (act === 'done') { if (Date.now() - added > TWICE_MS) close(); }
    else if (act === 'testament') { testament = b.dataset.v; draw(); head.querySelector('[data-v="' + testament + '"]').focus({ preventScroll: true }); }
    else if (act === 'book') {
      const next = window.BOOKS.find((k) => k.id === b.dataset.v);
      if (next !== book) chapter = 0;
      book = next;
      toChapter();
    }
    else if (act === 'chapter') { chapter = Number(b.dataset.v); toVerses(null); }
    else if (act === 'verse') tapVerse(Number(b.dataset.v));
    else if (act === 'all') choose(sel && !sel.hint && sel.first === 1 && sel.last === count ? null : { first: 1, last: count });
    else if (act === 'to-book') toBook();
    else if (act === 'to-chapter') { if (book.chapters === 1) toBook(); else toChapter(); }
    else if (act === 'clear') { asked = null; choose(null); }
    else if (act === 'more') drawMore();
    else if (act === 'version') {
      if (b.dataset.v === 'more') window.VersionPick.open({ key: 'pick', current: version(), onPick: readIn }); else readIn(b.dataset.v);
    }
    else if (act === 'retry') { turn += 1; fetchPreview(); el.querySelector('.pk-sheet').focus({ preventScroll: true }); }
    else if (act === 'again') toVerses(null);
    else if (act === 'go') {
      Store.lastUsed({ book: book.id, chapter: chapter, last: sel.last });
      pick(version());
    }
  }

  function readIn(v) {
    asked = v;
    if (sel) { turn += 1; clearTimeout(rest); fetchPreview(); } else drawFoot();
  }

  function pick(reading) {
    const last = sel.last;
    const verse = Store.add(place(), reading);
    const result = opts.onPick(verse, reading) || { ok: true };
    if (!opts) return; // whoever opened it closed it
    full = !!result.full;
    if (result.ok) {
      opts.picked.push(verse.id);
      added = Date.now();
      sel = null;
      asked = null; // the next one starts from the standard version again
    }
    shown = { state: 'said', good: result.ok, text: result.ok ? 'Added ' + verse.ref + ' to ' + weekName() + '. ' + (full ? weekFull() : 'Tap another, or Done.') : result.message };
    // The same grid, where it was, with the new verses marked; the keyboard stays where the choosing was.
    const top = body.scrollTop;
    draw();
    body.scrollTop = top;
    drawFoot();
    body.querySelector('[data-pk="verse"][data-v="' + last + '"]').focus({ preventScroll: true });
  }

  // ---------- opening and closing ----------
  function begin() {
    const mine = opened;
    const last = Store.lastUsed();
    const knew = Store.hasServer();
    if (last) {
      book = window.BOOKS.find((b) => b.id === last.book);
      testament = book.testament;
      chapter = last.chapter;
    }
    if (last && knew) toVerses(last.last); else toBook();
    if (!Store.online()) Store.catchUp().then(() => {
      if (mine !== opened || !opts || Store.hasServer() === knew || step === 'verse') return;
      const held = body.contains(document.activeElement);
      draw(); // the first server ever has just answered: every verse has words now, so the dots go
      if (held) focusStep();
    });
  }

  function open(options) {
    if (opts) return;
    if (!el) build();
    const given = (x) => (typeof x === 'function' ? x : () => x);
    const picked = []; // added in this visit, for a list of taken ids that does not grow by itself
    opts = { weeks: options.weeks, setWeek: options.setWeek, onPick: options.onPick, taken: () => given(options.taken || [])().concat(typeof options.taken === 'function' ? [] : picked), picked: picked, label: given(options.label || ''), returnFocus: options.returnFocus || document.activeElement };
    opened += 1;
    step = 'book';
    book = null;
    chapter = 0;
    count = 0;
    whole = false;
    sel = null;
    asked = null;
    pair = window.VersionPick.common();
    shown = null;
    full = false;
    el.hidden = false;
    background(true);
    if (popping) { popping.keep = true; pushed = true; } // reopened before our last entry was popped; see popstate
    else if (navigator.standalone !== true) { // see APP in app.js
      try { history.pushState(Object.assign({}, history.state, { picker: true }), ''); pushed = true; } catch (e) { pushed = false; }
    }
    begin();
  }
  function background(inert) {
    const app = document.getElementById('app');
    if (app) app.inert = inert;
  }

  // Take the sheet away, and the history entry it added.
  function close() {
    if (!opts) return;
    const back = opts.returnFocus;
    opts = null;
    turn += 1;
    clearTimeout(rest);
    el.hidden = true;
    body.innerHTML = foot.innerHTML = live.textContent = '';
    background(false);
    // app.js redraws whenever text arrives, so the button that opened the sheet may have been replaced by its twin.
    const twin = back && !back.isConnected && back.dataset && back.dataset.act ? document.querySelector('[data-act="' + back.dataset.act + '"]' + (back.dataset.week ? '[data-week="' + back.dataset.week + '"]' : '')) : back;
    if (twin && twin.isConnected) twin.focus({ preventScroll: true });
    if (!pushed) return;
    pushed = false;
    popping = { timer: setTimeout(landed, POP_MS) };
    history.back();
  }
  function landed() {
    const p = popping;
    popping = null;
    clearTimeout(p.timer);
    if (p.keep && opts) { try { history.pushState(Object.assign({}, history.state, { picker: true }), ''); } catch (e) { pushed = false; } }
  }

  window.addEventListener('popstate', (e) => {
    if (popping) { e.stopImmediatePropagation(); landed(); } // our own step back: nobody else's business
    else if (opts) { e.stopImmediatePropagation(); pushed = false; close(); } // the phone's Back closes the sheet, and only the sheet
  }, true);

  // First in line for the keyboard while open, so Escape does not also close what is underneath.
  document.addEventListener('keydown', (e) => {
    if (!opts) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const all = [...el.querySelectorAll('button:not(:disabled), a[href]')].filter((b) => b.offsetParent);
    const first = all[0];
    const last = all[all.length - 1];
    const at = document.activeElement;
    if (!el.contains(at) || (e.shiftKey && (at === first || !all.includes(at)))) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
  }, true);

  window.Picker = { open: open, close: close, isOpen: () => !!opts };
})();
