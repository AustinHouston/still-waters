// games.js — the Games screen and its three games on his own verses: window.GamesView.
//
// GamesView.render(host, ctx)   draws the screen into host. A game being played is kept here, not in the page: a redraw leaves it standing,
//                               and coming back from another tab finds it where it was. A game that has ended is put away by leaving.
// GamesView.playing()           whether a game is under way on the screen, so that nothing opens over it or loads the page again
// GamesView.parts               the parts that need no page (cutting, choosing, swapping), for the checks in games-test.html
//
// ctx, from app.js: { state, save(), say(text), rerender(), sprite(name, scale), today(), verses(), fish(id, scale) }.
// A verse of verses() may have an owner: the link that its version's licence asks for beside its words (version-pick.js), as HTML.
// Only state.games is written: { reel, water, away }, each { plays, wins, best }. best is the fewest slips (reel, away) or the most right
// (water), and is not there until the first catch. A game closed before its end counts for nothing.
(function () {
  'use strict';

  const SLIPS = 3;            // wrong taps until the fish is gone
  const ROUNDS = 5;
  const AFLOAT = 6;           // phrases on the water at once: what fits over the tabs of a small phone
  const RUN_MOST = 5;         // words in one phrase
  const LONG_TEXT = 110;      // characters from which a verse steps down a size
  const XLONG_TEXT = 260;     // and from which it is set closer: both as in app.js
  const SETTLE_MS = 350;      // a second tap on the same spot is not meant for what has just appeared there
  const GAMES = [
    { id: 'reel', name: 'Reel it in', how: 'Tap the phrases in order' },
    { id: 'water', name: 'Which water?', how: 'Match words and reference' },
    { id: 'away', name: 'The one that got away', how: 'Find the wrong word' },
  ];

  // Words easily taken for one another, each fit to stand where the other does. The first kind changes what is said and is chosen before the
  // second, the small words. No opposites and no names: a false word here should be a slip of memory, never a jarring thing to have read.
  const NEAR = ['heart/soul', 'hearts/minds', 'way/path', 'ways/paths', 'strength/power', 'mercy/grace', 'peace/joy', 'earth/world', 'word/law', 'words/ways', 'lamp/light', 'hope/faith',
    'people/nations', 'truth/wisdom', 'knowledge/understanding', 'glory/honor', 'seek/find', 'know/see', 'say/speak', 'great/mighty', 'strong/faithful', 'trust/hope', 'comfort/help', 'kingdom/house',
    'lead/guide', 'give/show', 'walk/stand', 'walk/run', 'love/joy', 'feet/hands', 'wings/hands', 'believe/trust', 'righteousness/holiness', 'courage/faith', 'courageous/faithful', 'requests/prayers', 'prayer/praise', 'eternal/abundant'];
  const SMALL = ['shall/will', 'in/on', 'unto/to', 'the/a', 'and/but', 'from/of', 'by/through', 'with/by', 'may/might', 'when/while', 'for/because', 'all/many', 'every/each', 'upon/over', 'before/after'];
  const COMMON = 'the and but for nor with from into unto upon that this these those then than them they their there thee thou thy thine your you his her hers him its our ours who whom whose which what when where will shall may might can could should would have has had hath are was were been being not all any let out one also neither either because through whithersoever wherever ye yahweh jehovah lord god jesus christ'.split(' ');
  const ENDINGS = ['eth', 'est', 'ing', 'ed', 'ly', 'ness', 'tion', 'ous', 'ful', 's'];

  // Three small pictures for the list, in the letters of the palette in sprites.js.
  const ART = {
    gm_reel: [
      '.....kkkkkkkkkkkkk........',
      '....ktttttttttttttk.......',
      '....kmmmmmmmmmmmmmk.......',
      '.....kkkkeeeeekkkk........',
      '.......kkklllkkk..........',
      '......klllllllllk.........',
      '.....kllleeeeelllk........',
      '....kllleecwceelllk.......',
      '...kllleccwccwcelllk......',
      '...klleccwccwccwellk......',
      '...kleecwccgccwceelkkkkk..',
      '..kllecwccgogwccwellrrook.',
      '..kllewccgoooggwcellrrook.',
      '..klleccwcgogoogggllrrook.',
      '...kleewccwgcwcoooggrrook.',
      '...klleccwccwccweloorrook.',
      '...klllewccwccwelllkrrook.',
      '....kllleewcceelllkkrrook.',
      '.....kllleeeeelllk..kkkk..',
      '......klllllllllk.........',
      '.......kkklllkkk..........',
      '..........kkk.............',
    ],
    gm_water: [
      '..........................',
      '..........................',
      '...............kkkkk......',
      '..............kssssak.....',
      '............kksssaaaak....',
      '...........kssssakaawk....',
      '..........kssssaaaawk.....',
      '.........kssssaaawwwk.....',
      '.........ksssaaawwwk......',
      '........ksssaaawwwwk......',
      '........kssaaawwwwk.......',
      '...kkkkkssaaawwwwk........',
      '..kssssssaaawwwkk.........',
      '...kssswsaawwwk...........',
      '...wksssssskkk............',
      '.....ksssssk..............',
      '.w....kssssk..............',
      '....waakwsk.aa.....aa.....',
      'a..aassaksaassa..aassa..aa',
      'saassbbsaassbbsaassbbsaass',
      'bssbbbbbssbbbbbssbbbbbssbb',
      'bbbbbbbbbbbbbbbbbbbbbbbbbb',
    ],
    gm_away: [
      '....l.....................',
      '....l.....................',
      '....l.....................',
      '....l.....................',
      '....l.....................',
      '....l...........aa........',
      '....l.......aa............',
      '....l.....................',
      '....l....aa...............',
      '....l...kk.....kkkk.......',
      '....l..keek.kkkeeeekkk....',
      '....l..weeekeeeeeeeeeek...',
      '....l.eleeeeeeeeeeeeeeek..',
      '....l..leeellllllleeeeeek.',
      '.....llkeeellllllllllkllk.',
      '.......keeewwlllllllllllk.',
      '.......keekkwwwwwwwwwwwlk.',
      '.......kek..kwwwwwwwwwwk..',
      '........k....kkkwwwwkkk...',
      '................kkkk......',
      '..........................',
      '..........................',
    ],
  };
  Object.keys(ART).forEach((name) => { window.SPRITES.sprites[name] = ART[name]; });

  const plain = window.Exercises.plain;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wordsOf = (text) => text.split(/\s+/).filter(Boolean);
  const flat = (text) => ' ' + wordsOf(text).map(plain).filter(Boolean).join(' ') + ' ';
  const upTo = (n) => Math.floor(Math.random() * n);
  const plural = (n, word) => (n || 'No') + ' ' + word + (n === 1 ? '' : 's');
  function shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = upTo(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  // A passage has its verses one by one, each with its number; a single verse has no number to show.
  const versesIn = (verse) => (verse.parts && verse.parts.length > 1 ? verse.parts : [{ n: null, text: verse.text }]);
  // leading marks, the word, trailing marks
  const split = (word) => word.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u).slice(1);

  // ---------- cutting a verse into phrases ----------
  function runs(words, most) {
    const n = Math.ceil(words.length / most);
    const out = [];
    for (let i = 0, at = 0; i < n; i++) {
      const size = Math.ceil((words.length - at) / (n - i));
      out.push(words.slice(at, at + size));
      at += size;
    }
    return out;
  }
  // [{ v: which verse of the passage, text }], in order. Joined by spaces they are the verse again, letter for letter but for its spaces.
  function phrasesOf(verse) {
    const all = [];
    versesIn(verse).forEach((part, v) => {
      const stretches = [[]];
      wordsOf(part.text).forEach((word) => {
        stretches[stretches.length - 1].push(word);
        if (/[,;:.!?—–][”’"')\]]*$/.test(word)) stretches.push([]);
      });
      const cut = [];
      stretches.filter((s) => s.length).forEach((s) => { // a word by itself goes with a short neighbour
        const last = cut[cut.length - 1];
        if (last && (s.length === 1 || last.length === 1) && last.length + s.length <= RUN_MOST) last.push(...s); else cut.push(s);
      });
      cut.flatMap((s) => runs(s, RUN_MOST)).forEach((s) => all.push({ v: v, words: s }));
    });
    // A very short verse is cut finer, or there would be nothing to put in order.
    const fine = all.length > 2 ? all : all.flatMap((p) => runs(p.words, Math.max(1, Math.floor(all.reduce((n, q) => n + q.words.length, 0) / 3))).map((words) => ({ v: p.v, words: words })));
    return fine.map((p) => ({ v: p.v, text: p.words.join(' ') }));
  }

  // ---------- choosing references and opening words ----------
  function placeOf(ref) {
    const m = /^(.+) (\d+):(\d+)(?:[-–](\d+))?$/.exec(ref);
    return m && { book: m[1], chapter: Number(m[2]), first: Number(m[3]), last: Number(m[4] || m[3]) };
  }
  const overlap = (a, b) => a.book === b.book && a.chapter === b.chapter && a.first <= b.last && b.first <= a.last;
  const refText = (p) => p.book + ' ' + p.chapter + ':' + p.first + (p.last > p.first ? '-' + p.last : '');

  // References that look right and may not be real: the same chapter further up, which is sure to be there, or a chapter close by.
  function madeUp(here) {
    const books = window.BOOKS;
    const book = books.findIndex((b) => b.name === here.book);
    const out = [];
    for (let i = 0; i < 60; i++) {
      const b = i < 30 && book >= 0 ? books[book] : books[Math.min(books.length - 1, Math.max(0, book - 3 + upTo(7)))];
      const chapter = Math.min(b.chapters, Math.max(1, here.chapter - 3 + upTo(7)));
      const first = Math.max(1, here.first - upTo(7) + (b.name === here.book && chapter === here.chapter ? 0 : 2));
      out.push({ book: b.name, chapter: chapter, first: first, last: first + here.last - here.first });
    }
    return out;
  }
  // Three wrong references for these words. One that takes in some of the same verses would not be wrong, nor one whose verse has the same words.
  function wrongRefs(verse, shown, mine) {
    const here = placeOf(verse.ref) || { book: '', chapter: 1, first: 1, last: 1 };
    const texts = new Map(mine.map((v) => [v.ref, flat(v.text)]));
    const wrong = (p) => p && !overlap(p, here) && !(texts.get(refText(p)) || '').includes(flat(shown));
    const known = shuffle(window.VerseStore.all().map((v) => placeOf(v.ref)).filter(wrong));
    const near = known.filter((p) => p.book === here.book).sort((a, b) => Math.abs(a.chapter - here.chapter) - Math.abs(b.chapter - here.chapter)).slice(0, 5);
    const own = shuffle(mine).map((v) => placeOf(v.ref)).filter(wrong);
    const rest = mine.length < 4 ? madeUp(here).filter(wrong) : own.concat(known, madeUp(here).filter(wrong));
    return Array.from(new Set(shuffle(near).concat(rest).map(refText))).filter((ref) => ref !== verse.ref).slice(0, 3);
  }
  // About a third of the verse. When the same verse comes round again (few are ready yet), the next third.
  function stretchOf(verse, turn) {
    const words = wordsOf(versesIn(verse).map((p) => p.text).join(' '));
    const size = Math.min(12, Math.max(3, Math.round(words.length / 3)));
    const at = Math.max(0, Math.min(words.length - size, (turn % 3) * size));
    return (at ? '… ' : '') + words.slice(at, at + size).join(' ').replace(/[,;:.]$/, '') + (at + size < words.length ? ' …' : '');
  }
  function refRound(verse, mine, turn) {
    const shown = stretchOf(verse, turn);
    return { kind: 'ref', verse: verse, shown: shown, options: shuffle([verse.ref].concat(wrongRefs(verse, shown, mine))), right: verse.ref, picked: null };
  }
  // The other way round: null when his other verses do not give two openings that can be told from this one.
  function wordsRound(verse, mine) {
    const right = stretchOf(verse, 0);
    const here = placeOf(verse.ref);
    const seen = [flat(right)];
    const options = [right];
    shuffle(mine).forEach((v) => {
      const p = placeOf(v.ref);
      const words = stretchOf(v, 0);
      if (options.length > 2 || v.id === verse.id || (p && here && overlap(p, here)) || seen.some((s) => s.startsWith(flat(words)) || flat(words).startsWith(s))) return;
      seen.push(flat(words));
      options.push(words);
    });
    return options.length < 3 ? null : { kind: 'words', verse: verse, shown: verse.ref, options: shuffle(options), right: right, picked: null };
  }
  function roundsOf(verses, mine) {
    return Array.from({ length: ROUNDS }, (_, i) => {
      const verse = verses[i % verses.length];
      return (mine.length >= 4 && i % 2 && wordsRound(verse, mine)) || refRound(verse, mine, Math.floor(i / verses.length));
    });
  }

  // ---------- one false word ----------
  const pairs = (list) => list.flatMap((p) => { const [a, b] = p.split('/'); return [[a, b], [b, a]]; });
  const ending = (word) => ENDINGS.find((e) => word.length > e.length + 2 && word.endsWith(e)) || '';
  const cased = (word, like) => (/^\p{Lu}/u.test(like) ? word[0].toUpperCase() + word.slice(1) : word);
  // { at: which word of the verse, right, wrong }, or null when nothing in it can be swapped fairly. not: the place used last time.
  // others: his other verses, whose words fill in where the table has none. versions: the same verse in other versions, as far as they are here:
  // a word that stands in one of them is no false word, only another true one.
  function swapOf(verse, others, versions, not) {
    const words = versesIn(verse).flatMap((p) => wordsOf(p.text).map((w, i, all) => ({ core: split(w)[1], start: !i || /[.?!:;][”’"')\]]*$/.test(all[i - 1]) })));
    const elsewhere = versions.map(flat).join(' ');
    const fair = (at, wrong) => {
      const near = [at - 1, at + 1].map((i) => (words[i] ? plain(words[i].core) : ''));
      return wrong !== plain(words[at].core) && !near.includes(wrong) && !elsewhere.includes(' ' + wrong + ' ')
        && !(wrong === 'a' && !/^[bcdfgj-np-tv-z]/.test(near[1])) && !(wrong !== 'a' && near[0] === 'a' && /^[aeiou]/.test(wrong)); // "a earth" gives itself away
    };
    const found = (table, capitals) => words.flatMap((w, at) => table.filter((p) => p[0] === w.core.toLowerCase() && (capitals || w.start || !/^\p{Lu}/u.test(w.core)) && fair(at, p[1])).map((p) => ({ at: at, right: w.core, wrong: cased(p[1], w.core) })));
    const content = (word) => /^\p{Ll}{4,}$/u.test(word) && !COMMON.includes(word);
    const alike = () => {
      const pool = Array.from(new Set(others.flatMap((v) => wordsOf(v.text).map((w) => split(w)[1])).concat(pairs(NEAR).map((p) => p[0])).filter(content)));
      return words.flatMap((w, at) => (content(w.core) ? pool.filter((p) => ending(p) === ending(w.core) && Math.abs(p.length - w.core.length) < 2 && fair(at, p)).map((p) => ({ at: at, right: w.core, wrong: p })) : []));
    };
    let same = null; // the place used last time will do when there is no other
    for (const list of [() => found(pairs(NEAR), false), () => found(pairs(SMALL), true), alike]) {
      const all = list();
      const fresh = all.filter((s) => s.at !== not);
      if (fresh.length) return fresh[upTo(fresh.length)];
      same = same || all[0] || null;
    }
    return same;
  }
  const versionsOf = (verse) => window.VerseStore.wordings(verse.id).filter((t) => t && flat(t) !== flat(verse.text));

  // ---------- the game under way ----------
  let ctx = null;
  let host = null;
  let root = null;            // what was drawn last, and what it showed
  let shows = '';
  let game = null;            // { id, over: null or { won, words, more, best }, ... } and what each game needs, see start()
  let serial = 0;
  let since = 0;              // when what is on screen now appeared
  let last = null;            // the verse of the game before, not to be given twice running
  const had = new Set();      // verses that have had their turn since the page was opened

  // The next verse: this week's first, then the kept ones, then the rest; one that has had its turn waits until all have.
  function nextVerse(mine, avoid) {
    const pool = mine.filter((v) => !avoid.includes(v.id));
    if (!pool.length) return mine[0];
    if (pool.every((v) => had.has(v.id))) pool.forEach((v) => had.delete(v.id));
    const free = pool.filter((v) => !had.has(v.id));
    const group = [(v) => v.thisWeek, (v) => v.kept, () => true].map((is) => free.filter(is)).find((g) => g.length);
    return group[upTo(group.length)];
  }
  function take(mine, avoid) { const v = nextVerse(mine, avoid); had.add(v.id); return v; }

  function start(id, o) { // o: { verse, verses, not }, whatever is to be used again
    const mine = ctx.verses();
    const again = o || {};
    game = { id: id, serial: ++serial, over: null, slips: 0, choosing: false };
    if (id === 'water') {
      const verses = again.verses || [];
      const avoid = last ? [last] : [];
      while (!again.verses && verses.length < Math.min(ROUNDS, mine.length)) { verses.push(take(mine, avoid.filter(() => !verses.length).concat(verses.map((v) => v.id)))); }
      Object.assign(game, { verses: verses, at: 0, rounds: roundsOf(again.verses ? shuffle(verses) : verses, mine) });
      last = verses[verses.length - 1].id;
    } else {
      let verse = again.verse || take(mine, last ? [last] : []);
      if (id === 'away') {
        const swap = (v) => swapOf(v, mine.filter((x) => x.id !== v.id), versionsOf(v), again.not);
        let made = swap(verse);
        if (!made) { // a verse of names and small words only: another one, then
          const other = shuffle(mine).find((v) => swap(v));
          if (!other) { game = null; ctx.say('None of these verses can be used for this game yet'); return; }
          verse = other;
          made = swap(verse);
        }
        Object.assign(game, { swap: made, tried: [] });
      } else {
        const phrases = phrasesOf(verse);
        let slots = shuffle(phrases.slice(0, AFLOAT).map((_, i) => i));
        if (slots.length > 1 && slots.every((p, i) => p === i)) slots = slots.reverse();
        Object.assign(game, { phrases: phrases, done: 0, slots: slots, born: slots.map(() => 0) });
      }
      game.verse = verse;
      last = verse.id;
    }
  }

  const better = (id, a, b) => (id === 'water' ? a > b : a < b);
  // The end of a game: into his record, and what to say about it.
  function finish(won, result, words, more) {
    const all = ctx.state.games || (ctx.state.games = {});
    const mine = all[game.id] || (all[game.id] = { plays: 0, wins: 0 });
    const counts = won || game.id === 'water';
    const best = counts && mine.best !== undefined && better(game.id, result, mine.best);
    mine.plays++;
    if (won) mine.wins++;
    if (counts && (mine.best === undefined || best)) mine.best = result;
    game.over = { won: won, words: words, more: best ? more + '. Your best yet' : more };
    ctx.save();
    show(words + '. ' + game.over.more);
  }

  // Draw again after a change of scene, from the top, with the focus on what comes next.
  function show(said) {
    since = performance.now();
    ctx.rerender();
    host.scrollTop = 0;
    const to = root.querySelector('[data-first]') || root.querySelector('button');
    if (to) to.focus({ preventScroll: true });
    if (said) ctx.say(said);
  }

  // ---------- drawing ----------
  const icon = (name) => ctx.sprite(name, 2);
  const numHTML = (n) => (n === null ? '' : '<span class="vn">' + esc(n) + '</span>&nbsp;');
  // Breaks between the book and the numbers, never inside either.
  function refHTML(ref) {
    const at = ref.lastIndexOf(' ');
    return esc(ref.slice(0, at)).replace(/^(\d) /, '$1&nbsp;') + ' <span class="nb">' + esc(ref.slice(at + 1)).replace(/-/g, '–') + '</span>';
  }
  const size = (text) => (text.length > XLONG_TEXT ? ' long far' : text.length > LONG_TEXT ? ' long' : '');
  function headHTML(name, right) {
    return '<div class="phead"><button class="icon" data-game="close" aria-label="Close the game">' + icon('btn_close') + '</button><h1 class="title">' + name + '</h1>' + (right || '') + '</div>';
  }
  function linesHTML() { // how many slips are left, as floats still on the line
    const left = SLIPS - game.slips;
    return '<span class="gm-left" role="img" aria-label="' + plural(left, 'slip') + ' left">' + Array.from({ length: SLIPS }, (_, i) => '<i' + (i < left ? '' : ' class="gone"') + '>' + icon('bobber') + '</i>').join('') + '</span>';
  }
  function cardHTML(ask, text) {
    const v = game.verse;
    const more = ctx.verses().length > 1;
    const ref = '<span class="ref">' + refHTML(v.ref) + '</span>';
    return '<section class="gm-card frame"><h2>' + (more ? '<button class="gm-ref" data-game="choose" aria-expanded="' + game.choosing + '" aria-label="' + esc(v.ref) + ', change the verse">' + ref + '<i class="gm-chev" aria-hidden="true"></i></button>' : '<span class="gm-ref">' + ref + '</span>') + '</h2>'
      + (ask ? '<p class="gm-ask">' + ask + '</p>' : '') + '<div class="gm-words' + size(v.text) + '">' + text + '</div>' + (v.owner || '') + '</section>';
  }
  // The fish on its line. How near it is comes from --near, 0 to 1.
  const lineHTML = () => '<div class="gm-line" aria-hidden="true"><b></b><span class="gm-float">' + icon('bobber') + '</span><span class="gm-fish">' + ctx.fish(game.verse.id, 2) + '</span></div>';
  function chooseHTML() {
    const mine = ctx.verses();
    const group = (name, list) => (list.length ? '<h2>' + name + '</h2><ul>' + list.map((v) => '<li><button data-game="verse" data-v="' + esc(v.id) + '" aria-pressed="' + (v.id === game.verse.id) + '">' + refHTML(v.ref) + '</button></li>').join('') + '</ul>' : '');
    return '<div class="gm-water gm-choose">' + group('This week', mine.filter((v) => v.thisWeek)) + group('Kept', mine.filter((v) => !v.thisWeek && v.kept)) + group('Still learning', mine.filter((v) => !v.thisWeek && !v.kept)) + '</div>';
  }

  function bestWords(id) {
    const mine = (ctx.state.games || {})[id];
    if (!mine || mine.best === undefined) return '';
    return id === 'reel' ? plural(mine.best, 'slip') : id === 'water' ? mine.best + ' of ' + ROUNDS : ['First', 'Second', 'Third'][mine.best] + ' tap';
  }
  function listHTML() {
    if (!ctx.verses().length) return '<div class="phead"><h1 class="title">Games</h1></div><p class="gm-none">The games are played with your own verses, and none is ready yet.</p><a class="go frame lip" href="#add">Add a verse</a>';
    return '<div class="phead"><h1 class="title">Games</h1></div><ul class="gm-list">' + GAMES.map((g) => {
      const best = bestWords(g.id);
      return '<li class="frame"><button data-game="start" data-g="' + g.id + '">' + '<span class="gm-pic">' + ctx.sprite('gm_' + g.id, 2) + '</span><span><b>' + g.name + '</b><small>' + g.how + '</small>' + (best ? '<small class="gm-best">Best: ' + best.toLowerCase() + '</small>' : '') + '</span></button></li>';
    }).join('') + '</ul>';
  }

  function wholeHTML() { return versesIn(game.verse).map((p) => '<span class="v">' + numHTML(p.n) + esc(p.text) + '</span>').join(' '); }
  // Every word of the verse in its place, the marks around it left outside; each(word, at) draws one.
  function eachWord(each) {
    let at = -1;
    return versesIn(game.verse).map((p) => '<span class="v">' + numHTML(p.n) + wordsOf(p.text).map((w) => {
      const [before, core, after] = split(w);
      at++;
      return core ? '<span class="nb">' + esc(before) + each(core, at) + esc(after) + '</span>' : esc(w);
    }).join(' ') + '</span>').join(' ');
  }
  const rightHTML = () => eachWord((w, at) => (at === game.swap.at ? '<del>' + esc(game.swap.wrong) + '</del> <ins>' + esc(w) + '</ins>' : esc(w)));

  function reelHTML() {
    const text = versesIn(game.verse).map((p, v) => '<span class="v"><span data-num="' + v + '">' + numHTML(p.n) + '</span>' + game.phrases.map((f, i) => (f.v === v ? '<span data-phrase="' + i + '">' + esc(f.text) + '</span>' : '')).filter(Boolean).join(' ') + '</span>').join(' ');
    return headHTML('Reel it in', linesHTML()) + cardHTML('', '<p class="gm-hint">Tap the phrases in order</p><p class="gm-built">' + text + '</p>')
      + (game.choosing ? chooseHTML() : '<div class="gm-water">' + lineHTML() + '<div class="gm-chips" style="--rows:' + Math.ceil(game.slots.length / 2) + '">' + game.slots.map((_, i) => '<div><button data-game="chip" data-i="' + i + '"' + (i ? '' : ' data-first') + '><i aria-hidden="true">' + icon('bobber') + '</i><span></span></button></div>').join('') + '</div></div>');
  }
  function awayHTML() {
    return headHTML('The one that got away', linesHTML())
      + cardHTML('One word is false. Tap it.', '<p class="gm-tap">' + eachWord((w, at) => '<button data-game="word" data-i="' + at + '"' + (at ? '' : ' data-first') + '>' + esc(at === game.swap.at ? game.swap.wrong : w) + '</button>') + '</p>')
      + '<div class="gm-water">' + lineHTML() + '</div>';
  }
  function waterHTML() {
    const r = game.rounds[game.at];
    const refs = r.kind === 'ref';
    const owner = r.verse.owner || (!refs && (ctx.verses().find((v) => v.owner) || {}).owner); // the wrong openings are other verses' words, perhaps in a version whose licence asks for the link
    return headHTML('Which water?', '<span class="gm-round">' + (game.at + 1) + ' of ' + ROUNDS + '</span>')
      + '<div class="gm-water gm-leap" aria-hidden="true"><span class="gm-jump">' + ctx.fish(r.verse.id, 2) + '</span><span class="gm-splash">' + icon('splash') + '</span></div>'
      + '<section class="gm-card frame gm-asks"><h2 class="gm-ask" data-first tabindex="-1">' + (refs ? 'Where is this from?' : 'How does it begin?') + '</h2>' + (refs ? '<div class="gm-words' + size(r.shown) + '"><p>' + esc(r.shown) + '</p></div>' : '<p class="gm-show">' + refHTML(r.shown) + '</p>') + (owner || '') + '</section>'
      + '<ul class="gm-options' + (refs ? '' : ' words') + '">' + r.options.map((o, i) => '<li><button data-game="option" data-i="' + i + '"><span>' + (refs ? refHTML(o) : esc(o)) + '</span></button></li>').join('') + '</ul>'
      + '<div class="gm-next"><button class="go frame lip" data-game="next">' + (game.at + 1 < ROUNDS ? 'Next' : 'See the catch') + '</button></div>';
  }

  function overHTML() {
    const o = game.over;
    const many = ctx.verses().length > 1;
    const name = GAMES.find((g) => g.id === game.id).name;
    const haul = game.id !== 'water' ? '' : '<ul class="gm-haul">' + game.rounds.map((r) => { const got = r.picked === r.right; return '<li><span aria-hidden="true">' + (got ? ctx.fish(r.verse.id, 2) : icon('splash')) + '</span><span class="ref">' + refHTML(r.verse.ref) + '</span><span class="spoken">' + (got ? 'caught' : 'got away') + '</span></li>'; }).join('') + '</ul>';
    const card = haul ? '' : cardHTML('', '<p>' + (game.swap ? rightHTML() : wholeHTML()) + '</p>');
    const water = (game.choosing ? chooseHTML() : '<div class="gm-water gm-end' + (o.won ? ' won' : '') + '">' + (haul || '<div class="gm-catch" aria-hidden="true">' + (o.won ? '<span class="gm-jump">' + ctx.fish(game.verse.id, 4) + '</span>' : '') + '<span class="gm-splash">' + ctx.sprite('splash', 3) + '</span></div>')
        + '<p class="gm-said" data-first tabindex="-1"><b>' + o.words + '</b><small>' + o.more + '</small></p>'
        + '<div class="gm-after"><button class="act frame lip' + (o.won && many ? '' : ' main') + '" data-game="again">Again</button>' + (many ? '<button class="act frame lip' + (o.won ? ' main' : '') + '" data-game="another">' + (haul ? 'Other verses' : 'Another verse') + '</button>' : '') + '</div></div>');
    const below = !game.choosing && !haul && game.verse.text.length > XLONG_TEXT; // a long passage would push the catch off the screen
    return headHTML(name) + (below ? water + card : card + water);
  }

  // What changes from tap to tap is set on what is already there, so that the fish swims and the phrases go on drifting.
  function sync() {
    if (!game || game.over || game.choosing) { if (game && game.id === 'reel' && !game.over) syncBuilt(); return; }
    const left = root.querySelector('.gm-left');
    if (left) { left.outerHTML = linesHTML(); window.PX.hydrate(root.querySelector('.gm-left')); }
    if (game.id === 'reel') {
      syncBuilt();
      root.querySelectorAll('[data-game="chip"]').forEach((b, i) => {
        const p = game.slots[i];
        b.parentNode.classList.toggle('taken', p === null);
        b.disabled = p === null;
        if (p !== null) b.lastElementChild.textContent = game.phrases[p].text;
      });
      near(0.9 * game.done / game.phrases.length + 0.12 * (SLIPS - 1 - game.slips) - 0.1);
    } else if (game.id === 'away') {
      root.querySelectorAll('[data-game="word"]').forEach((b) => {
        const tried = game.tried.includes(Number(b.dataset.i));
        b.classList.toggle('tried', tried);
        b.setAttribute('aria-disabled', tried);
      });
      near(0.75 - 0.3 * game.slips);
    } else {
      const r = game.rounds[game.at];
      root.querySelectorAll('[data-game="option"]').forEach((b, i) => {
        const o = r.options[i];
        b.classList.toggle('right', r.picked !== null && o === r.right);
        b.classList.toggle('wrong', r.picked === o && o !== r.right);
        b.setAttribute('aria-disabled', r.picked !== null);
      });
      root.querySelector('.gm-next').classList.toggle('on', r.picked !== null);
      root.querySelector('.gm-leap').classList.toggle('off', r.picked !== null && r.picked !== r.right);
      root.querySelector('[data-game="next"]').disabled = r.picked === null;
    }
  }
  const near = (share) => root.querySelector('.gm-line').style.setProperty('--near', Math.max(0, Math.min(1, share)).toFixed(3));
  // The words that are still in the water keep their room on the card, so nothing moves as they come in.
  function syncBuilt() {
    const box = root.querySelector('.gm-words');
    root.querySelector('.gm-hint').hidden = game.done > 0;
    root.querySelectorAll('[data-phrase]').forEach((el) => el.classList.toggle('in', Number(el.dataset.phrase) < game.done));
    root.querySelectorAll('[data-num]').forEach((el) => el.classList.toggle('in', game.phrases.findIndex((f) => f.v === Number(el.dataset.num)) < game.done));
    const newest = root.querySelector('[data-phrase="' + (game.done - 1) + '"]');
    if (newest) box.scrollTop = newest.offsetTop + newest.offsetHeight - box.clientHeight + 8;
  }

  // ---------- taps ----------
  function shake(el) {
    el.classList.remove('shake');
    void el.offsetWidth; // so that a second wrong tap shakes it again
    el.classList.add('shake');
  }
  function chip(el) {
    const i = Number(el.dataset.i);
    const p = game.slots[i];
    if (performance.now() - game.born[i] < SETTLE_MS) return;
    const want = game.phrases[game.done].text;
    if (plain(game.phrases[p].text) !== plain(want)) {
      game.slips++;
      if (game.slips === SLIPS) { finish(false, game.slips, 'It got away', 'Read it through and cast again'); return; }
      sync();
      shake(el);
      ctx.say('Not yet. ' + plural(SLIPS - game.slips, 'slip') + ' left');
      return;
    }
    if (p !== game.done) game.slots[game.slots.indexOf(game.done)] = p; // the same words twice in one verse: either will do
    const fresh = game.done + game.slots.length;
    game.slots[i] = fresh < game.phrases.length ? fresh : null;
    game.born[i] = performance.now();
    game.done++;
    if (game.done === game.phrases.length) { finish(true, game.slips, 'Reeled in', plural(game.slips, 'slip')); return; }
    sync();
    if (game.slots[i] === null) { const on = root.querySelector('[data-game="chip"]:not(:disabled)'); if (on) on.focus({ preventScroll: true }); } else { el.classList.remove('fresh', 'shake'); void el.offsetWidth; el.classList.add('fresh'); }
    ctx.say(want);
  }
  const truth = () => 'The word is “' + game.swap.right + '”'; // a word is letters and apostrophes only
  function word(el) {
    const i = Number(el.dataset.i);
    if (game.tried.includes(i)) return;
    const told = 'The word is ' + game.swap.right;
    if (i === game.swap.at) { finish(true, game.slips, 'Found it', truth()); ctx.say('Found it. ' + told + ', not ' + game.swap.wrong); return; }
    game.tried.push(i);
    game.slips++;
    if (game.slips === SLIPS) { finish(false, game.slips, 'It got away', truth()); ctx.say('It got away. ' + told + ', not ' + game.swap.wrong); return; }
    sync();
    shake(el);
    root.querySelector('.gm-ask').textContent = 'Not that one. One word is still false.';
    ctx.say('Not that one. ' + plural(SLIPS - game.slips, 'tap') + ' left');
  }
  function option(el) {
    const r = game.rounds[game.at];
    if (r.picked !== null) return;
    r.picked = r.options[Number(el.dataset.i)];
    sync();
    const next = root.querySelector('[data-game="next"]');
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
    ctx.say(r.picked === r.right ? 'Right' : 'It is ' + r.right);
  }
  function next() {
    if (game.at + 1 < ROUNDS) { game.at++; show(''); return; }
    const score = game.rounds.filter((r) => r.picked === r.right).length;
    finish(score === ROUNDS, score, score + ' of ' + ROUNDS, score === ROUNDS ? 'Every one caught' : score ? 'The rest are still in the water' : 'They are all still in the water');
  }
  // A false word is never left standing: before that game is closed, or its verse changed, the verse is shown set right. This is no loss, and is not counted.
  function setRight() {
    if (game.id !== 'away' || game.over) return false;
    game.over = { won: false, words: 'Set right', more: truth() };
    return true;
  }

  const DO = {
    start: (el) => { start(el.dataset.g); show(''); },
    close: () => {
      if (setRight()) { show('The word is ' + game.swap.right + ', not ' + game.swap.wrong); return; }
      const id = game.id;
      game = null;
      show('');
      root.querySelector('[data-g="' + id + '"]').focus({ preventScroll: true });
    },
    choose: () => {
      setRight();
      game.choosing = !game.choosing;
      show('');
      root.querySelector('[data-game="choose"]').focus({ preventScroll: true });
    },
    verse: (el) => { const verse = ctx.verses().find((v) => v.id === el.dataset.v); if (verse) { had.add(verse.id); start(game.id, { verse: verse }); show(''); } },
    again: () => { start(game.id, { verse: game.verse, verses: game.verses, not: game.swap && game.swap.at }); show(''); },
    another: () => { start(game.id); show(''); },
    chip: chip,
    word: word,
    option: option,
    next: next,
  };
  function tapped(e) {
    let el = e.target.closest('[data-game]');
    // Small words are narrower than a finger: a tap between them goes to the nearest.
    const text = !el && e.target.closest('.gm-tap');
    if (text) {
      const off = (b) => { const r = b.getBoundingClientRect(); return Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); };
      el = Array.from(text.querySelectorAll('button')).sort((a, b) => off(a) - off(b))[0];
    }
    if (!el || performance.now() - since < SETTLE_MS) return;
    DO[el.dataset.game](el);
  }

  function render(into, given) {
    host = into;
    ctx = given;
    const here = root && root.parentNode === host;
    if (!here && game && game.over) game = null; // he left, and the fish is long since in the basket
    const now = game ? [game.serial, game.at, game.choosing, !!game.over].join() : JSON.stringify([ctx.state.games, ctx.verses().length]);
    if (here && now === shows) return;
    shows = now;
    const box = document.createElement('div');
    box.className = game ? 'page gm-play' : 'page';
    box.innerHTML = !game ? listHTML() : game.over ? overHTML() : { reel: reelHTML, water: waterHTML, away: awayHTML }[game.id]();
    box.addEventListener('click', tapped);
    host.replaceChildren(box);
    root = box;
    sync();
    window.PX.hydrate(root);
  }

  window.GamesView = {
    render: render,
    playing: () => !!game && !game.over && root.isConnected,
    parts: { phrasesOf: phrasesOf, refRound: refRound, wordsRound: wordsRound, roundsOf: roundsOf, swapOf: swapOf, versionsOf: versionsOf, versesIn: versesIn, wordsOf: wordsOf, flat: flat },
  };
})();
