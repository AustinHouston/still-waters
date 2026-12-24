// awards.js — the achievements and what each one wins: window.Awards. Rules only, no drawing (that is awards-view.js).
//
// Awards.list    [{ id, group, name, text, level, prize, shown }] in the order they are shown; level 1 (the first days) to 5 (a year or more);
//                shown: the prize may be seen before it is won. Every prize belongs to exactly one achievement.
// Awards.groups  [{ id, name }]
// Awards.prizes  { id: { kind: 'wear' | 'room' | 'place', slot, name } }
// Awards.check(ctx)        -> { id: { have, need, done } }, how far each one is. Changes nothing.
// Awards.settle(ctx, day)  -> the ids earned just now, written into ctx.state.awards as { id: day }. It does not save: the caller does, when
//                             there are any. What is earned stays earned, whatever is unticked or taken out later.
// Awards.replay(ctx)       -> all the ids earned, each written with the day it was earned: once, for a record that has no awards yet. Nothing to unlock.
// Awards.owned(state)      -> the prize ids won so far, as { prize: award id }
//
// Two bars, said in those words in every text. Caught: landed at least once. Learned: a keeper, practiced on five days.
// A passage counts for every verse it covers, and a verse that is also in a passage counts once. Only the words of a passage come as one
// piece, so for the rules about a word a passage counts once. Those read the text he learns the verse in; without its text it waits.
// By heart: landed at the Memory step without a hint; state.byHeart has the first day of it for each verse.
// A lure is one of his own groups (state.lures) and state.tied says which verses are on it.
(function () {
  'use strict';

  // ---------- the prizes ----------
  const PRIZES = {
    hat_straw: ['hat', 'Straw hat'], hat_beanie: ['hat', 'Beanie'], hat_flatcap: ['hat', 'Flat cap'], hat_bucket: ['hat', 'Bucket hat'], hat_lures: ['hat', 'Hat with lures'],
    hat_captain: ['hat', 'Captain’s cap'], hat_souwester: ['hat', 'Sou’wester'], hat_trapper: ['hat', 'Trapper hat'], hat_gold: ['hat', 'Golden hat'],
    coat_flannel_red: ['coat', 'Red flannel'], coat_flannel_green: ['coat', 'Green flannel'], coat_denim: ['coat', 'Denim jacket'], coat_knit: ['coat', 'Knit sweater'],
    coat_vest: ['coat', 'Fishing vest'], coat_rain: ['coat', 'Raincoat'], coat_navy: ['coat', 'Navy coat'], coat_many_colours: ['coat', 'Coat of many colors'],
    neck_bandana: ['neck', 'Bandana'], neck_scarf_red: ['neck', 'Red scarf'], neck_scarf_stripe: ['neck', 'Striped scarf'],
    legs_waders: ['legs', 'Waders'], legs_cord: ['legs', 'Corduroys'], boots_red: ['boots', 'Red boots'], boots_brown: ['boots', 'Brown boots'],
    rod_bamboo: ['rod', 'Bamboo rod'], rod_red: ['rod', 'Red rod'], rod_gold: ['rod', 'Golden rod'],
    rug_red: ['rug', 'Red rug'], rug_braided: ['rug', 'Braided rug'], rug_blue: ['rug', 'Blue rug'], clock: ['mantel_l', 'Mantel clock'], ship_bottle: ['mantel_l', 'Ship in a bottle'],
    candles: ['mantel_r', 'Candles'], jar_fireflies: ['mantel_r', 'Jar of fireflies'], teapot: ['table', 'Teapot'], lamp_oil: ['table', 'Oil lamp'], chess: ['table', 'Chess set'],
    cat: ['hearth', 'Cat'], dog: ['hearth', 'Dog'], guitar: ['floor', 'Guitar'], creel: ['floor', 'Fishing creel'], fern: ['floor', 'Fern'], gramophone: ['floor', 'Gramophone'],
    map_lake: ['wall', 'Map of the lake'], snowshoes: ['wall', 'Snowshoes'], oars: ['wall', 'Crossed oars'], barometer: ['wall', 'Barometer'],
    curtains: ['window', 'Curtains'], stained_glass: ['window', 'Stained glass'], quilt: ['chair', 'Patchwork quilt'],
    lantern_brass: ['ceiling', 'Brass lantern'], wreath: ['ceiling', 'Wreath'], lantern_stars: ['ceiling', 'Star lantern'],
    hat_cowboy: ['hat', 'Cowboy hat'], hat_laurel: ['hat', 'Laurel wreath'], coat_parka: ['coat', 'Parka'], coat_camel: ['coat', 'Camel hair coat'],
    neck_bowtie: ['neck', 'Bow tie'], legs_jeans: ['legs', 'Blue jeans'], boots_sandals: ['boots', 'Sandals'], rod_staff: ['rod', 'Shepherd’s staff'],
    pie: ['table', 'Blueberry pie'], globe: ['shelf', 'Globe'], radio: ['shelf', 'Old radio'], geraniums: ['sill', 'Geraniums'], fly_vise: ['bench', 'Fly-tying kit'], decoys: ['bench', 'Duck decoys'],
    rocking_chair: ['nook', 'Rocking chair'], telescope: ['nook', 'Telescope'], blanket_stripe: ['bunk', 'Striped blanket'], sheepskin: ['bedside', 'Sheepskin'],
    place_falls: ['place', 'Hidden falls'], place_ice: ['place', 'Frozen lake'], place_bayou: ['place', 'Cypress swamp'], place_pier: ['place', 'Ocean pier'], place_peaks: ['place', 'High lake'], place_galilee: ['place', 'Sea of Galilee'],
  };
  const WORN = ['hat', 'coat', 'neck', 'legs', 'boots', 'rod'];
  const prizes = {};
  Object.keys(PRIZES).forEach((id) => { prizes[id] = { kind: WORN.includes(PRIZES[id][0]) ? 'wear' : PRIZES[id][0] === 'place' ? 'place' : 'room', slot: PRIZES[id][0], name: PRIZES[id][1] }; });

  // ---------- the books ----------
  const BOOKS = window.BOOKS || [];
  const ORDER = BOOKS.map((b) => b.id);
  const OLD = new Set(BOOKS.filter((b) => b.testament === 'OT').map((b) => b.id));
  const from = (a, b) => ORDER.slice(ORDER.indexOf(a), ORDER.indexOf(b) + 1);
  const GOSPELS = from('MAT', 'JHN');
  const PAUL = from('ROM', 'PHM');         // his thirteen; Hebrews does not name its writer
  const TWELVE = from('HOS', 'MAL');       // the short prophets
  const WISE = from('JOB', 'SNG');
  const KINDS = [from('GEN', 'DEU'), from('JOS', 'EST').concat('ACT'), WISE, from('ISA', 'MAL'), GOSPELS, from('ROM', 'JUD')]; // law, history, wisdom, prophets, Gospels, letters
  const JOSEPH = [37, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50].map((n) => 'GEN.' + n); // chapter 38 leaves him for Judah
  const SERMON = ['MAT.5', 'MAT.6', 'MAT.7'];
  const ONE_CHAPTER = BOOKS.filter((b) => b.chapters === 1).map((b) => b.id); // Obadiah, Philemon, 2 John, 3 John and Jude
  const BAPTIST = ['MAT.3', 'MRK.1', 'LUK.3', 'JHN.1'];                      // where John the Baptist preaches, once in each Gospel
  const ASCENTS = Array.from({ length: 15 }, (_, i) => 'PSA.' + (120 + i)); // each is headed a song of ascents

  // ---------- the words ----------
  // Whole words only, in the forms a reader would call the same word: not "beloved" for love, nor "lightning" for light.
  const WORDS = {
    love: /\blov(?:e|es|ed|eth|est|ing)\b/i,
    peace: /\bpeace(?:ful|fully|able|ably|makers?)?\b/i,
    joy: /\b(?:joys?|joyful|joyfully|joyous|rejoic(?:e|es|ed|eth|ing))\b/i,
    light: /\blights?\b/i,
    water: /\bwater(?:s|ed)?\b/i,
    sheep: /\b(?:sheep|lambs?|shepherds?)\b/i,
    storm: /\b(?:winds?|rains?|storms?|stormy|windstorms?|whirlwinds?|tempests?)\b/i,
    snow: /\b(?:snows?|snowy|ice|icy|frosts?|hoarfrost)\b/i,
    star: /\bstars?\b/i,
    bread: /\b(?:bread|loaf|loaves)\b/i,
    flower: /\b(?:flowers?|lily|lilies|blossoms?)\b/i,
    rest: /\brest(?:s|ed|eth|ing)?\b/i,
    fish: /\b(?:fish|fishes|fishers?|fisherm[ae]n|fishing|nets?)\b/i,
  };
  const FEW_WORDS = 5;

  // ---------- days ----------
  const parse = (key) => { const p = key.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const later = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const apart = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const AWAY = 7;         // whole days without a fish that make it a return
  const NEXT_WEEK = 3;    // verses waiting in next week for that one: Add shows no week beyond it
  const LEARNED = 5;      // days practiced that make a keeper, the last of PIP_DAYS in app.js
  const GROWN = 30;       // days practiced for a fish of full size, the last of GROW_DAYS in app.js
  const WINTER = [12, 1, 2];
  const month = (key) => Number(key.slice(5, 7));

  // ---------- what the record says ----------
  // Everything the rules need, gathered once. Only the texts wait until a rule about words asks for them.
  function facts(ctx) {
    const state = ctx.state;
    const days = state.days || {};
    const practiced = Object.keys(days).filter((k) => (days[k].got || []).length).sort();
    const met = Object.keys(days).filter((k) => days[k].met).sort();
    const counts = {};
    practiced.forEach((k) => new Set(days[k].got).forEach((id) => { counts[id] = (counts[id] || 0) + 1; }));
    // Verses by the chapter they are in: one that is held twice, alone and in a passage, is still one verse.
    const shelf = () => ({ ids: [], verses: 0, books: {}, chapters: {} });
    const caught = shelf();
    const learned = shelf();
    const put = (s, id, v) => {
      s.ids.push(id);
      const key = v.book + '.' + v.chapter;
      const held = s.chapters[key] || (s.chapters[key] = new Set());
      const before = held.size;
      for (let n = v.first; n <= v.last; n++) held.add(n);
      s.verses += held.size - before;
      s.books[v.book] = (s.books[v.book] || 0) + held.size - before;
    };
    const place = {};
    Object.keys(counts).forEach((id) => {
      const v = ctx.verse(id);
      if (!v || !v.book) return; // its verse is not loaded: nothing can be said about it now
      place[id] = v;
      put(caught, id, v);
      if (ctx.keeper(id)) put(learned, id, v);
    });
    const texts = {};
    const text = (id) => (texts[id] === undefined ? texts[id] = String(ctx.text(id) || '') : texts[id]);
    // Learned verses with a word in them, the single ones first, so that a passage around one of them is not counted for the same verse again.
    const order = learned.ids.slice().sort((a, b) => (place[a].last - place[a].first) - (place[b].last - place[b].first));
    const withWord = (word) => {
      const seen = new Set();
      return order.filter((id) => {
        const v = place[id];
        if (!WORDS[word].test(text(id))) return false;
        const own = [];
        for (let n = v.first; n <= v.last; n++) own.push(v.book + '.' + v.chapter + '.' + n);
        if (own.some((k) => seen.has(k))) return false;
        own.forEach((k) => seen.add(k));
        return true;
      }).length;
    };
    return { ctx: ctx, state: state, days: days, practiced: practiced, met: met, counts: counts, place: place, caught: caught, learned: learned, text: text, withWord: withWord };
  }

  // ---------- the rules ----------
  // Each is given the facts and returns [have, need].
  const once = (yes) => [yes ? 1 : 0, 1];
  const verses = (kind, need) => (f) => [f[kind].verses, need];
  const books = (kind, ids) => (f) => [ids.filter((b) => f[kind].books[b]).length, ids.length];
  const chapters = (keys) => (f) => [keys.filter((k) => f.learned.chapters[k]).length, keys.length];
  const word = (w, need) => (f) => [f.withWord(w), need];
  // A streak shows the one that is running, not the best so far: that is how far there is still to go.
  const streak = (need) => (f) => [f.ctx.best() >= need ? need : f.ctx.streak(), need];
  const done = (need, which) => (f) => [which ? f.met.filter(which).length : f.met.length, need];
  const nearest = (pairs) => pairs.reduce((a, b) => (b[0] / b[1] > a[0] / a[1] ? b : a), [0, 1]); // [0, 1] when nothing can be measured yet

  // The chapter that is nearest to whole. One whose length is not known yet cannot be proven, so it is left out. Asking for a length may cost a
  // call to the Bible service, so it is asked only where it could matter: no chapter has a single verse, and a book needs every chapter begun.
  function wholeChapter(f) {
    return nearest(Object.keys(f.learned.chapters).filter((key) => f.learned.chapters[key].size > 1).map((key) => {
      const at = key.split('.');
      return [f.learned.chapters[key].size, f.ctx.chapterCount(at[0], Number(at[1])) || 0];
    }).filter((p) => p[1] > 0));
  }
  // One chapter from end to end, once its length is known; until then only how much of it there is could be said, so nothing is.
  const allOfChapter = (book, chapter) => (f) => {
    const held = f.learned.chapters[book + '.' + chapter];
    const long = held && held.size > 1 ? f.ctx.chapterCount(book, chapter) || 0 : 0;
    return long ? [held.size, long] : [0, 1];
  };
  // The same for a book, once the length of every chapter in it is known.
  function wholeBook(f) {
    return nearest(BOOKS.filter((b) => f.learned.books[b.id]).map((b) => {
      for (let n = 1; n <= b.chapters; n++) if (!f.learned.chapters[b.id + '.' + n]) return [0, 0];
      let all = 0;
      for (let n = 1; n <= b.chapters; n++) {
        const count = f.ctx.chapterCount(b.id, n) || 0;
        if (!count) return [0, 0];
        all += count;
      }
      return [f.learned.books[b.id], all];
    }).filter((p) => p[1] > 0));
  }
  // Any month with every day done. Until there is one, this month so far, and nothing once a day of it has been missed.
  function wholeMonth(f) {
    const by = {};
    f.met.forEach((k) => { by[k.slice(0, 7)] = (by[k.slice(0, 7)] || 0) + 1; });
    const long = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
    const full = Object.keys(by).find((m) => by[m] === long(m));
    if (full) return [by[full], by[full]];
    const t = f.ctx.today();
    const now = t.slice(0, 7);
    const have = by[now] || 0;
    const gone = Number(t.slice(8)) - (f.days[t] && f.days[t].met ? 0 : 1); // today is not missed until it is over
    return [have >= gone ? have : 0, long(now)];
  }
  function cameBack(f) { return once(f.practiced.some((k, i) => i && apart(f.practiced[i - 1], k) > AWAY)); }
  function weekAhead(f) {
    const t = parse(f.ctx.today());
    const start = later(t, -t.getDay());
    return [((f.state.weeks || {})[iso(later(start, 7))] || []).filter((id) => f.ctx.verse(id)).length, NEXT_WEEK];
  }
  // His lures: the verses of one kind (caught or learned) that each group is tied to, as [[id, ...], ...]. A tie to a group he has removed is nothing.
  function onLures(f, kind) {
    const tied = f.state.tied || {};
    return (f.state.lures || []).map((g) => f[kind].ids.filter((id) => (tied[id] || []).includes(g.id)));
  }
  function versionsUsed(f) {
    const own = f.state.versions || {};
    return [new Set(f.caught.ids.map((id) => own[id] || f.state.translation)).size, 3];
  }
  function smallFry(f) {
    return once(f.learned.ids.some((id) => {
      if (f.place[id].last > f.place[id].first) return false;
      const n = f.text(id).split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;
      return n > 0 && n <= FEW_WORDS;
    }));
  }
  function species(f, need) {
    const lake = (window.FISH || []).map((x) => x.id);
    const mine = new Set(f.caught.ids.map((id) => (f.state.fish || {})[id]));
    return [lake.filter((id) => mine.has(id)).length, need || lake.length || 153];
  }
  const byHeart = (need) => (f) => [Object.keys(f.state.byHeart || {}).filter((id) => f.state.byHeart[id] <= f.ctx.today()).length, need];
  const versesOf = (key, ns) => (f) => [ns.filter((n) => f.learned.chapters[key] && f.learned.chapters[key].has(n)).length, ns.length];

  // ---------- the list ----------
  const groups = [{ id: 'verses', name: 'Verses' }, { id: 'words', name: 'Words' }, { id: 'books', name: 'Books' }, { id: 'deep', name: 'Going deep' }, { id: 'days', name: 'Days' }, { id: 'lake', name: 'The lake' }];
  const SHOWN = ['hat_straw', 'coat_flannel_red', 'guitar', 'dog', 'coat_many_colours', 'stained_glass', 'lantern_stars', 'telescope', 'place_falls', 'place_peaks', 'place_galilee']; // seen in advance, to have something to fish for
  const RULES = [];
  const add = (group, level, id, prize, name, text, rule) => { RULES.push({ item: { id: id, group: group, name: name, text: text, level: level, prize: prize, shown: SHOWN.includes(prize) }, rule: rule }); };

  add('verses', 1, 'first-verse', 'hat_straw', 'My first verse', 'Catch one verse.', verses('caught', 1));
  add('verses', 1, 'first-learned', 'rod_bamboo', 'For keeps', 'Learn a verse. That takes five days of practice.', verses('learned', 1));
  add('verses', 2, 'caught-10', 'hat_bucket', 'A bucketful', 'Catch 10 verses.', verses('caught', 10));
  add('verses', 2, 'learned-10', 'legs_jeans', 'Broken in', 'Learn 10 verses.', verses('learned', 10));
  add('verses', 2, 'by-heart', 'neck_bowtie', 'Look, no notes', 'Land a verse at the Memory step without a hint.', byHeart(1));
  add('verses', 2, 'plan-ahead', 'chess', 'A few moves ahead', 'Have 3 verses waiting in next week.', weekAhead);
  add('verses', 2, 'small-fry', 'hat_beanie', 'Small fry', 'Learn a whole verse of five words or fewer.', smallFry);
  add('verses', 2, 'versions', 'neck_scarf_stripe', 'Three ways to say it', 'Catch a verse in each version: ESV, NLT and NASB.', versionsUsed);
  add('verses', 3, 'learned-25', 'coat_flannel_green', 'A good stringer', 'Learn 25 verses.', verses('learned', 25));
  add('verses', 3, 'by-heart-20', 'fly_vise', 'Tied from memory', 'Land 20 verses at the Memory step without a hint.', byHeart(20));
  add('verses', 4, 'learned-50', 'place_pier', 'Deep water', 'Learn 50 verses.', verses('learned', 50));
  add('verses', 5, 'learned-100', 'hat_gold', 'A hundred by heart', 'Learn 100 verses.', verses('learned', 100));

  add('words', 2, 'word-fish', 'rod_red', 'Fish story', 'Learn a verse with fish or a net in it.', word('fish', 1));
  add('words', 2, 'word-peace', 'teapot', 'Quiet water', 'Learn 3 verses with the word peace.', word('peace', 3));
  add('words', 2, 'word-flower', 'geraniums', 'In full bloom', 'Learn a verse with a flower, a lily or a blossom.', word('flower', 1));
  add('words', 2, 'word-bread', 'pie', 'Fresh from the oven', 'Learn 3 verses with bread or a loaf.', word('bread', 3));
  add('words', 2, 'word-rest', 'rocking_chair', 'Put your feet up', 'Learn 3 verses with the word rest.', word('rest', 3));
  add('words', 3, 'word-sheep', 'coat_knit', 'Wool gathering', 'Learn 3 verses with a sheep, a lamb or a shepherd.', word('sheep', 3));
  add('words', 3, 'word-storm', 'hat_souwester', 'Heavy weather', 'Learn 3 verses with wind, rain or a storm.', word('storm', 3));
  add('words', 3, 'word-snow', 'place_ice', 'Cold snap', 'Learn 2 verses with snow, ice or frost.', word('snow', 2));
  add('words', 3, 'word-star', 'telescope', 'Looking up', 'Learn 3 verses with a star in them.', word('star', 3));
  add('words', 3, 'word-light', 'lamp_oil', 'A light to read by', 'Learn 5 verses with the word light.', word('light', 5));
  add('words', 3, 'word-water', 'legs_waders', 'Up to the knees', 'Learn 5 verses with the word water.', word('water', 5));
  add('words', 3, 'word-joy', 'guitar', 'Something to sing about', 'Learn 5 verses with joy or rejoice.', word('joy', 5));
  add('words', 3, 'word-love', 'neck_scarf_red', 'Love, ten times', 'Learn 10 verses with the word love.', word('love', 10));

  add('books', 1, 'old-new', 'boots_brown', 'Old and New', 'Catch a verse from each Testament.', (f) => { const b = Object.keys(f.caught.books); return [(b.some((x) => OLD.has(x)) ? 1 : 0) + (b.some((x) => !OLD.has(x)) ? 1 : 0), 2]; });
  add('books', 2, 'jonah', 'coat_rain', 'Man overboard', 'Learn a verse from Jonah.', books('learned', ['JON']));
  add('books', 2, 'ends', 'oars', 'Shore to shore', 'Learn a verse from Genesis and one from Revelation.', books('learned', ['GEN', 'REV']));
  add('books', 2, 'peter', 'boots_sandals', 'A fisherman’s letters', 'Learn a verse from 1 Peter and one from 2 Peter.', books('learned', ['1PE', '2PE']));
  add('books', 2, 'gospels', 'rug_red', 'Every Gospel', 'Learn one verse from each: Matthew, Mark, Luke and John.', books('learned', GOSPELS));
  add('books', 3, 'wisdom', 'hat_flatcap', 'Old and wise', 'Learn one from each: Job, Psalms, Proverbs, Ecclesiastes and Song of Solomon.', books('learned', WISE));
  add('books', 3, 'kinds', 'coat_denim', 'One of each kind', 'Learn a verse from each: law, history, wisdom, prophets, Gospels and letters.', (f) => [KINDS.filter((k) => k.some((b) => f.learned.books[b])).length, KINDS.length]);
  add('books', 3, 'books-10', 'globe', 'Well traveled', 'Learn verses from 10 books.', (f) => [Object.keys(f.learned.books).length, 10]);
  add('books', 3, 'one-chapter', 'radio', 'Short and sweet', 'Learn a verse from each book of one chapter: Obadiah, Philemon, 2 John, 3 John and Jude.', books('learned', ONE_CHAPTER));
  add('books', 4, 'paul', 'ship_bottle', 'Every letter of Paul', 'Learn one verse from each of the 13, Romans to Philemon.', books('learned', PAUL));
  add('books', 4, 'twelve', 'quilt', 'The Twelve', 'Learn a verse from each short prophet, Hosea to Malachi.', books('learned', TWELVE));
  add('books', 4, 'books-25', 'map_lake', 'Charted waters', 'Learn verses from 25 books.', (f) => [Object.keys(f.learned.books).length, 25]);
  add('books', 5, 'gospels-12', 'place_galilee', 'Called from the nets', 'Learn 12 verses from each Gospel: Matthew, Mark, Luke and John.', (f) => [GOSPELS.reduce((n, b) => n + Math.min(12, f.learned.books[b] || 0), 0), 48]);
  add('books', 5, 'books-66', 'stained_glass', 'All sixty-six', 'Learn a verse from every book of the Bible.', books('learned', ORDER));

  add('deep', 1, 'same-book', 'boots_red', 'A pair', 'Catch 2 verses in the same book.', (f) => [Math.max(0, ...Object.values(f.caught.books)), 2]);
  add('deep', 1, 'first-passage', 'creel', 'More than one on the line', 'Catch a passage of two verses or more.', (f) => once(f.caught.ids.some((id) => f.place[id].last > f.place[id].first)));
  add('deep', 2, 'runner', 'hat_laurel', 'In the running', 'Learn 1 Corinthians 9:24 and 25, about the race.', versesOf('1CO.9', [24, 25]));
  add('deep', 2, 'good-shepherd', 'sheepskin', 'One of the flock', 'Learn 3 verses from John 10, about the good shepherd.', (f) => [f.learned.chapters['JHN.10'] ? f.learned.chapters['JHN.10'].size : 0, 3]);
  add('deep', 3, 'chapter', 'rug_blue', 'One whole chapter', 'Learn every verse of a chapter, in one piece or in many.', wholeChapter);
  add('deep', 3, 'sermon', 'snowshoes', 'Up the mountain', 'Learn 10 verses of the Sermon on the Mount, Matthew 5 to 7.', (f) => [SERMON.reduce((n, k) => n + (f.learned.chapters[k] ? f.learned.chapters[k].size : 0), 0), 10]);
  add('deep', 3, 'psalms-10', 'gramophone', 'Songbook', 'Learn verses from 10 different Psalms.', (f) => [Object.keys(f.learned.chapters).filter((k) => k.indexOf('PSA.') === 0).length, 10]);
  add('deep', 3, 'psalm-23', 'rod_staff', 'Rod and staff', 'Learn all of Psalm 23.', allOfChapter('PSA', 23));
  add('deep', 3, 'baptist', 'coat_camel', 'Locusts for lunch', 'Learn a verse from each: Matthew 3, Mark 1, Luke 3 and John 1, where John the Baptist preaches.', chapters(BAPTIST));
  add('deep', 4, 'ascents', 'place_peaks', 'The long climb', 'Learn verses from 8 of the 15 Songs of Ascents, Psalms 120 to 134.', (f) => [ASCENTS.filter((k) => f.learned.chapters[k]).length, 8]);
  add('deep', 4, 'book', 'rug_braided', 'Cover to cover', 'Learn every verse of one book. A short one is fine.', wholeBook);
  add('deep', 5, 'joseph', 'coat_many_colours', 'Joseph’s story', 'Learn a verse from each of its chapters: Genesis 37 and 39 to 50.', chapters(JOSEPH));

  add('days', 1, 'first-day', 'lantern_brass', 'Lantern lit', 'Land everything due in one day.', done(1));
  add('days', 1, 'streak-3', 'fern', 'Three in a row', 'Finish 3 days in a row.', streak(3));
  add('days', 2, 'streak-7', 'coat_flannel_red', 'Seven in a row', 'Finish 7 days in a row.', streak(7));
  add('days', 2, 'days-14', 'place_falls', 'Off the beaten path', 'Land a verse on 14 different days.', (f) => [f.practiced.length, 14]);
  add('days', 2, 'christmas', 'wreath', 'Christmas at the lake', 'Land a verse on Christmas Day.', (f) => once(f.practiced.some((k) => k.slice(5) === '12-25')));
  add('days', 2, 'new-year', 'coat_parka', 'Fresh start', 'Land a verse on New Year’s Day.', (f) => once(f.practiced.some((k) => k.slice(5) === '01-01')));
  add('days', 2, 'back', 'candles', 'Welcome back', 'Land a verse after a week or more away.', cameBack);
  add('days', 3, 'sundays', 'coat_navy', 'Sunday best', 'Finish 10 Sundays.', done(10, (k) => parse(k).getDay() === 0));
  add('days', 3, 'winter', 'hat_trapper', 'Ice fishing', 'Finish 20 days in December, January or February.', done(20, (k) => WINTER.includes(month(k))));
  add('days', 3, 'streak-30', 'cat', 'Part of the furniture', 'Finish 30 days in a row.', streak(30));
  add('days', 4, 'month', 'clock', 'Every square filled', 'Finish every day of one calendar month.', wholeMonth);
  add('days', 4, 'streak-100', 'dog', 'Faithful friend', 'Finish 100 days in a row.', streak(100));
  add('days', 4, 'days-200', 'hat_cowboy', 'Long in the saddle', 'Land a verse on 200 different days.', (f) => [f.practiced.length, 200]);
  add('days', 4, 'seasons', 'barometer', 'All four seasons', 'Finish a day in winter, spring, summer and fall.', (f) => [new Set(f.met.map((k) => Math.floor(month(k) % 12 / 3))).size, 4]);
  add('days', 5, 'streak-365', 'lantern_stars', 'Once around the sun', 'Finish 365 days in a row.', streak(365));

  add('lake', 1, 'lure', 'neck_bandana', 'A bit of color', 'Catch a verse with one of your lures on it.', (f) => once(onLures(f, 'caught').some((ids) => ids.length)));
  add('lake', 3, 'lure-5', 'hat_lures', 'The right lure', 'Learn 5 verses tied to the same lure.', (f) => [Math.max(0, ...onLures(f, 'learned').map((ids) => ids.length)), 5]);
  add('lake', 3, 'lures-6', 'coat_vest', 'A pocket for each', 'Learn a verse on each of 6 different lures.', (f) => [onLures(f, 'learned').filter((ids) => ids.length).length, 6]);
  add('lake', 2, 'rare', 'jar_fireflies', 'Something glinted', 'Catch a rare fish.', (f) => once(f.caught.ids.some((id) => f.ctx.tier(id) === 'rare')));
  add('lake', 2, 'wall-3', 'curtains', 'House proud', 'Hang 3 fish in the cabin.', (f) => [(f.state.wall || []).filter((m) => f.learned.ids.includes(m.id)).length, 3]);
  add('lake', 3, 'wall-10', 'blanket_stripe', 'Standing room only', 'Hang 10 fish in the cabin.', (f) => [(f.state.wall || []).filter((m) => f.learned.ids.includes(m.id)).length, 10]);
  add('lake', 3, 'species-40', 'place_bayou', 'What lives down there', 'Find 40 different fish.', (f) => species(f, 40));
  add('lake', 3, 'special-5', 'decoys', 'The real thing', 'Catch 5 rare or legendary fish.', (f) => [f.caught.ids.filter((id) => ['rare', 'legend'].includes(f.ctx.tier(id))).length, 5]);
  add('lake', 3, 'grown', 'legs_cord', 'All grown up', 'Practice one verse on 30 days, until its fish is full size.', (f) => [f.learned.ids.reduce((n, id) => Math.max(n, f.counts[id]), 0), GROWN]);
  add('lake', 4, 'legend', 'hat_captain', 'The big one', 'Catch a legendary fish.', (f) => once(f.caught.ids.some((id) => f.ctx.tier(id) === 'legend')));
  add('lake', 5, 'all-fish', 'rod_gold', 'A full net', 'Find every fish in the lake.', (f) => species(f));

  // ---------- reading it ----------
  function measure(r, f) {
    const at = r.rule(f);
    return { have: Math.min(at[0], at[1]), need: at[1], done: at[0] >= at[1] };
  }
  function check(ctx) {
    const f = facts(ctx);
    const kept = ctx.state.awards || {};
    const out = {};
    RULES.forEach((r) => {
      const at = measure(r, f);
      out[r.item.id] = kept[r.item.id] ? { have: at.need, need: at.need, done: true } : at;
    });
    return out;
  }
  function settle(ctx, day) {
    const kept = ctx.state.awards || {};
    const open = RULES.filter((r) => !kept[r.item.id]);
    if (!open.length) return [];
    const f = facts(ctx);
    const won = open.filter((r) => measure(r, f).done).map((r) => r.item.id);
    if (won.length) {
      ctx.state.awards = kept;
      won.forEach((id) => { kept[id] = day || ctx.today(); });
    }
    return won;
  }
  // The record as it stood at the end of each day, settled in turn: for a save from before there were awards, and for the made-up history. Days
  // are all it can go back to; what was planned, tied on or hung up has no date, so that is counted from today.
  function replay(ctx) {
    const state = ctx.state;
    const days = state.days || {};
    const today = ctx.today();
    const then = Object.assign({}, state, { days: {}, weeks: {}, lures: [], wall: [] });
    const counts = {};
    let run = 0;
    let best = 0;
    let last = '';
    Object.keys(days).filter((k) => k <= today).sort().forEach((k) => {
      then.days[k] = days[k];
      new Set(days[k].got || []).forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
      if (days[k].met) { run = last && apart(last, k) === 1 ? run + 1 : 1; last = k; best = Math.max(best, run); }
      settle(Object.assign({}, ctx, { state: then, today: () => k, keeper: (id) => counts[id] >= LEARNED, streak: () => (last === k ? run : 0), best: () => best }), k);
    });
    if (then.awards) state.awards = then.awards;
    settle(ctx, today);
    return Object.keys(state.awards || {});
  }
  function owned(state) {
    const kept = state.awards || {};
    const out = {};
    RULES.forEach((r) => { if (kept[r.item.id]) out[r.item.prize] = r.item.id; });
    return out;
  }

  window.Awards = { list: RULES.map((r) => r.item), groups: groups, prizes: prizes, check: check, settle: settle, replay: replay, owned: owned };
})();
