// store.js — every verse the app knows, and its text: window.VerseStore.
//
// A verse here is one reference, which may be a passage ("Romans 8:28-30"). The 13 built-in ones come from verses.js with
// public-domain stand-in text; the rest are added by the picker. The publishers' text comes from server/app.py and is kept
// on the phone, so practice works with no network. A copy older than REFRESH_DAYS is fetched again, as the licence asks.
// Where no server has ever answered (the page on its own, before the Pi is running) a verse is kept as a reference and waits,
// which is a normal state and not an error; the first visit that finds a server fetches its text.
// Whenever a verse's text or status changes, a 'stillwaters:live' event tells app.js to draw again.
(function () {
  'use strict';

  const KEY = 'stillwaters.verses.v1';
  const FALLBACK = ['nasb', 'nlt', 'esv'];
  const REFRESH_DAYS = 25;
  const TIMEOUT_MS = 30000; // the server itself gives the Bible service 20 seconds
  const SHARE_MS = 5000;    // how long one answer about usage serves everyone who asks
  const PROBE_MS = 5000;    // but whether it is there at all is known quickly

  // How many verses these chapters have: the server's own answers so far (chapter_verses in server/data.db). Numbers only. Any other chapter's length is not known here.
  const COUNTS = { 'NUM.1': 54, 'PSA.23': 6, 'PSA.119': 176, 'JHN.5': 47, 'ROM.8': 39, 'JUD.1': 25, 'REV.22': 21 };
  // Every code server/app.py gives a failure. Another site's 404 page may be JSON too, and is not our server.
  const CODES = ['bad_ref', 'no_such_verse', 'not_in_version', 'no_key', 'limit', 'upstream', 'offline', 'bad_state', 'too_large', 'stale', 'not_found', 'server', 'signin'];

  const blank = { v: 1, added: [], text: {}, missing: {}, copyright: {}, chapters: {}, last: null, met: false };
  function stored(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function parse(text) { try { return JSON.parse(text); } catch (e) { return null; } }
  const raw = stored(KEY);
  const found = parse(raw);
  const usable = !!found && found.v === 1;
  // added: [{ id, book, chapter, first, last }]
  // text[id][version]: { text, parts, fetchedAt }, the publisher's own words
  // missing[id][version]: true when that version does not have the verse
  // chapters['ROM.8']: 39    last: { book, chapter, last }, where the picker opens next time
  // met: whether a server has ever answered here. Silence from one we have met is a failure; without one it is just how things are.
  const data = Object.assign({}, blank, usable ? found : null);
  data.met = data.met || Object.keys(data.text).length + Object.keys(data.chapters).length > 0; // saved before met was
  let kept = true;           // whether the last write went through
  function save() {
    const before = kept;
    try { localStorage.setItem(KEY, JSON.stringify(data)); kept = true; } catch (e) { kept = false; } // blocked or full: it still works for this visit
    if (kept !== before) window.dispatchEvent(new Event('stillwaters:verses')); // persist.js says so
    return kept;
  }

  const verses = new Map();  // id -> verse
  const errors = new Map();  // id -> { code, message, resets? }, for a verse left with no text at all
  const previews = new Map(); // id -> { version: record }, text looked at in the picker but not added
  const asking = new Map();  // url -> the request under way
  let served = false;        // whether /api has answered on this page load
  let esvKey = false;        // whether the server has a key for the ESV
  let probing = null;
  let looked = false;        // whether the question of a server has had its first answer on this page load
  let queue = Promise.resolve(); // the slow trickle that fills in the built-in verses

  let announced = false;
  function announce() { // several changes in one breath make one redraw
    if (announced) return;
    announced = true;
    setTimeout(() => { announced = false; window.dispatchEvent(new Event('stillwaters:live')); }, 60);
  }

  // ---------- references ----------
  const bookOf = (id) => window.BOOKS.find((b) => b.id === id);
  const refText = (r) => bookOf(r.book).name + ' ' + r.chapter + ':' + r.first + (r.last > r.first ? '-' + r.last : '');
  const newId = (r) => r.book.toLowerCase() + '.' + r.chapter + '.' + r.first + (r.last > r.first ? '-' + r.last : '');
  function idFor(r) {
    for (const v of verses.values()) if (v.book === r.book && v.chapter === r.chapter && v.first === r.first && v.last === r.last) return v.id;
    return newId(r);
  }
  // A passage made only of built-in verses (Proverbs 3:5-6) has stand-in text too: theirs, one after another.
  function standInFor(r) {
    const own = { text: {}, parts: {} };
    const run = Array.from({ length: r.last - r.first + 1 }, (_, i) => verses.get(idFor({ book: r.book, chapter: r.chapter, first: r.first + i, last: r.first + i })));
    if (!run.every((v) => v && v.builtIn)) return own;
    FALLBACK.filter((version) => !run.some((v) => (data.text[v.id] || {})[version])).forEach((version) => { // not once the publisher's words have replaced a stand-in
      own.parts[version] = run.map((v) => ({ n: v.first, text: v.text[version] }));
      own.text[version] = own.parts[version].map((p) => p.text).join(' ');
    });
    return own;
  }
  function put(id, r, ref, words, builtIn) {
    verses.set(id, { id: id, ref: ref, book: r.book, chapter: r.chapter, first: r.first, last: r.last, count: r.last - r.first + 1, text: words.text, parts: words.parts, builtIn: builtIn });
    const own = data.text[id] || {};
    Object.keys(own).forEach((version) => fill(id, version, own[version]));
  }
  function fill(id, version, record) {
    const v = verses.get(id);
    v.text[version] = record.text; // for a built-in verse this is also its entry in window.VERSES, so the stand-in is replaced there too
    v.parts[version] = record.parts;
  }

  window.VERSES.list.forEach((v) => {
    const m = /^(.+) (\d+):(\d+)(?:-(\d+))?$/.exec(v.ref);
    const book = window.BOOKS.find((b) => b.name === m[1]);
    put(v.id, { book: book.id, chapter: Number(m[2]), first: Number(m[3]), last: Number(m[4] || m[3]) }, v.ref, { text: v.text, parts: {} }, true);
  });
  // Lost or unreadable: set aside what was there, and rebuild the list from the record, whose ids spell out their references ("rom.8.28-30").
  if (!usable) {
    if (raw !== null) try { localStorage.setItem(KEY + '.bad', raw); } catch (e) { /* no room to keep it */ }
    const record = parse(stored('stillwaters.state.v1')) || {};
    new Set(Object.values(record.weeks || {}).concat(Object.values(record.days || {}).map((d) => d.got)).flat()).forEach((id) => {
      const m = /^(\w{3})\.(\d+)\.(\d+)(?:-(\d+))?$/.exec(id);
      if (m && bookOf(m[1].toUpperCase())) data.added.push({ id: id, book: m[1].toUpperCase(), chapter: Number(m[2]), first: Number(m[3]), last: Number(m[4] || m[3]) });
    });
  }
  data.added.forEach((r) => put(r.id, r, refText(r), standInFor(r), false));

  // What app.js read before VerseStore; kept until it stops.
  function mirror() {
    window.VERSES.copyright = data.copyright;
    window.VERSES.real = {};
    FALLBACK.forEach((version) => { window.VERSES.real[version] = window.VERSES.list.every((v) => data.text[v.id] && data.text[v.id][version]); });
  }
  mirror();

  // ---------- the server ----------
  // Resolves with the JSON; rejects with { code, message, resets? }.
  function ask(url, patience) {
    if (asking.has(url)) return asking.get(url);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), patience || TIMEOUT_MS);
    const request = fetch(url, { signal: stop.signal })
      .catch(() => Promise.reject({ code: 'offline', message: 'The server did not answer.' }))
      .then((r) => r.json().catch(() => Promise.reject({ code: r.ok ? 'offline' : 'upstream', message: 'The server answered ' + r.status + '.' })).then((body) => {
        const known = !!body && !!body.error && CODES.includes(body.error.code);
        if (r.ok || known) meet();
        if (r.ok) return body;
        return Promise.reject(known ? body.error : { code: 'upstream', message: 'The server answered ' + r.status + '.' });
      }))
      .finally(() => { clearTimeout(timer); asking.delete(url); });
    asking.set(url, request);
    return request;
  }

  function meet() {
    served = true;
    if (data.met) return;
    data.met = true;
    save();
  }

  // The usage numbers. The probe below and live.js both want them as the page opens, so an answer is shared for a moment.
  let usageAsked = { at: 0, request: null };
  function usage() {
    if (Date.now() - usageAsked.at > SHARE_MS) {
      const asked = { at: Date.now(), request: ask('/api/usage', PROBE_MS).then((usage) => {
        esvKey = usage.providers.some((p) => p.versions.includes('ESV') && p.key);
        return usage;
      }) };
      usageAsked = asked;
      asked.request.catch(() => { asked.at = 0; }); // a failure is not shared: trying again means trying again
    }
    return usageAsked.request;
  }

  // Is there a server? Asked once at load, and again whenever something needs it and it has not answered yet.
  function ready() {
    if (served) return Promise.resolve(true);
    if (!probing) {
      probing = usage().then(() => true).catch(() => served).finally(() => { probing = null; looked = true; });
    }
    return probing;
  }

  // The same for one tap in the picker: with no server known, the last answer will do, so that no tap waits for a silence. (The picker asks afresh each time it opens.)
  const isThere = () => (looked && !served && !data.met ? Promise.resolve(false) : ready());

  function fetchText(r, version) {
    const v = verses.get(idFor(r));
    // The built-in verses are asked for by reference: the server already holds them that way, so they cost no new calls.
    const url = v && v.builtIn ? '/api/verse?ref=' + encodeURIComponent(v.ref) + '&version=' + version
      : '/api/passage?book=' + r.book + '&chapter=' + r.chapter + '&first=' + r.first + '&last=' + r.last + '&version=' + version;
    return ask(url).then((answer) => {
      data.copyright[version] = answer.copyright;
      return { text: answer.text, parts: answer.parts || [{ n: r.first, text: answer.text }], fetchedAt: answer.fetchedAt };
    });
  }

  // Which version is being read: the standard one, or for a verse he has set to another, that one. Both are app.js's to keep.
  function settings() { return parse(stored('stillwaters.state.v1')) || {}; }
  const standard = () => settings().translation || 'nasb';
  function versionOf(id) {
    const own = (settings().versions || {})[id];
    return FALLBACK.includes(own) ? own : standard();
  }
  const order = (version) => [version].concat(FALLBACK.filter((v) => v !== version));
  const open = (version) => version !== 'esv' || esvKey; // the ESV is asked for only once the server has its key
  const due = (record) => !record || Date.now() - new Date(record.fetchedAt) > REFRESH_DAYS * 86400000;

  function keep(id, version, record) {
    data.text[id] = data.text[id] || {};
    data.text[id][version] = record;
    fill(id, version, record);
  }

  // Get whatever text this verse still needs, one version at a time, the one being read first.
  // reading: that version, for a verse just added, whose own version app.js has not saved yet.
  async function load(id, reading) {
    let failed = null;
    for (const version of order(reading || versionOf(id)).filter(open)) {
      const v = verses.get(id);
      if (!v) return; // removed meanwhile
      if ((data.missing[id] || {})[version] || !due((data.text[id] || {})[version])) continue;
      try {
        const record = await fetchText(v, version);
        if (verses.get(id) !== v) return;
        keep(id, version, record);
      } catch (error) {
        if (verses.get(id) !== v) return;
        if (error.code === 'not_in_version') {
          data.missing[id] = data.missing[id] || {};
          data.missing[id][version] = true;
        }
        if (!failed || failed.code === 'not_in_version') failed = error; // a fault that may pass matters more than a verse one version lacks
        if (error.code === 'offline') break;
      }
      mirror();
      save();
      announce();
    }
    const v = verses.get(id);
    if (v && failed && !Object.keys(v.text).length) { errors.set(id, failed); announce(); } else errors.delete(id);
  }
  const loadSoon = (id) => { queue = queue.then(() => load(id)); return queue; };
  const lacks = (id, version) => !!(data.missing[id] || {})[version];
  const needy = (id) => FALLBACK.filter(open).some((version) => !lacks(id, version) && due((data.text[id] || {})[version]));

  // For verses that cannot be loaded now: what to tell the app about each one that has no text.
  function explain(ids, there) {
    ids.filter((id) => status(id) !== 'ready' && status(id) !== 'error').forEach((id) => {
      if (there && !needy(id)) errors.set(id, { code: 'not_in_version', message: 'No version here has this verse.' });
      if (!there && data.met) errors.set(id, { code: 'offline', message: 'The server did not answer.' });
    });
  }

  // Fill in what is missing or old: the owner's own verses first, then the built-in ones.
  function catchUp() {
    const own = data.added.map((r) => r.id);
    const before = own.map(status).join();
    return ready().then((there) => {
      explain(own, there);
      if (own.map(status).join() !== before) announce();
      if (there) own.concat(window.VERSES.list.map((v) => v.id)).filter((id) => verses.has(id) && needy(id)).forEach(loadSoon);
      return there;
    });
  }

  // ---------- what the app asks ----------
  // 'ready'; or with no text yet 'pending' (on its way), 'error' (see error(id)) or 'later' (no server here so far: it comes once there is one).
  function status(id) {
    const v = verses.get(id);
    if (v && Object.keys(v.text).length) return 'ready';
    if (errors.has(id)) return 'error';
    return data.met || !looked ? 'pending' : 'later';
  }

  function textFor(id, version) {
    const v = verses.get(id);
    const has = v && order(version).find((t) => v.text[t] !== undefined);
    const missing = lacks(id, version);
    if (!has) return { text: '', parts: [], version: version, real: false, pending: true, missing: missing };
    const real = !!(data.text[id] || {})[has];
    return { text: v.text[has], parts: v.parts[has] || [{ n: v.first, text: v.text[has] }], version: has, real: real, pending: false, missing: missing };
  }

  // The text of a reference that may not have been added: what the picker shows before you confirm. Same shape as textFor.
  // Rejects with { code, message, resets? }; 'not_in_version' only when no version has it, 'later' when there is no server so far.
  async function preview(r, version) {
    const id = idFor(r);
    if (verses.has(id)) {
      const known = textFor(id, version);
      if (!known.pending && (known.version === version || known.missing || !open(version))) return known;
    }
    if (!(await isThere())) {
      const words = standInFor(r);
      if (!data.met && words.text[version]) return { text: words.text[version], parts: words.parts[version], version: version, real: false, pending: false, missing: false };
      throw data.met ? { code: 'offline', message: 'The server did not answer.' } : { code: 'later', message: 'There is no server yet.' };
    }
    const seen = previews.get(id) || {};
    previews.set(id, seen);
    let missing = false;
    let failed = null;
    for (const v of order(version).filter(open)) {
      try {
        seen[v] = seen[v] || await fetchText(r, v);
        return { text: seen[v].text, parts: seen[v].parts, version: v, real: true, pending: false, missing: missing };
      } catch (error) {
        if (error.code !== 'not_in_version') throw error;
        if (v === version) missing = true;
        failed = error;
      }
    }
    throw failed;
  }

  // The reference is kept at once, whether or not a server is there to give its text. version: the one it will be read in.
  function add(r, version) {
    const id = idFor(r);
    if (!verses.has(id)) {
      const at = { id: id, book: r.book, chapter: r.chapter, first: r.first, last: r.last };
      data.added.push(at);
      put(id, at, refText(at), standInFor(at), false);
      const seen = previews.get(id) || {};
      Object.keys(seen).forEach((v) => keep(id, v, seen[v]));
      save();
      announce();
      fetchFor(id, version);
    } else if (status(id) !== 'ready') retry(id, version);
    return verses.get(id);
  }

  function fetchFor(id, version) {
    return ready().then((there) => {
      if (there) return load(id, version);
      explain([id], false);
      announce();
    });
  }
  function retry(id, version) {
    errors.delete(id);
    delete data.missing[id];
    announce();
    return fetchFor(id, version);
  }

  function remove(id) {
    const v = verses.get(id);
    if (!v || v.builtIn) return;
    verses.delete(id);
    errors.delete(id);
    data.added = data.added.filter((r) => r.id !== id);
    delete data.text[id];
    delete data.missing[id];
    save();
    announce();
  }

  // How many verses a chapter has. Rejects like preview.
  async function chapterVerses(book, chapter) {
    const key = book + '.' + chapter;
    const known = data.chapters[key] || COUNTS[key];
    if (known) return known;
    if (!(await isThere())) throw data.met ? { code: 'offline', message: 'The server did not answer.' } : { code: 'later', message: 'There is no server yet.' };
    const answer = await ask('/api/chapter?book=' + book + '&chapter=' + chapter);
    data.chapters[key] = answer.verses;
    save();
    return answer.verses;
  }

  // ---------- for persist.js: which verses were chosen, never their text ----------
  const isPlace = (r, keys) => !!r && !!bookOf(r.book) && keys.every((k) => Number.isInteger(r[k]) && r[k] > 0 && r[k] < 1000);
  function chosen() { return { added: data.added.map((r) => ({ id: r.id, book: r.book, chapter: r.chapter, first: r.first, last: r.last })), last: data.last }; }
  function canRestore(c) {
    return !!c && Array.isArray(c.added) && c.added.every((r) => isPlace(r, ['chapter', 'first', 'last']) && r.last >= r.first && r.id === newId(r)) && (!c.last || isPlace(c.last, ['chapter', 'last']));
  }
  // Takes effect on the next load of the page, which fetches whatever text is missing. False when it could not be written.
  function restore(c) {
    const before = chosen();
    data.added = c.added;
    data.last = c.last || null;
    if (save()) return true;
    data.added = before.added;
    data.last = before.last;
    return false;
  }

  window.VerseStore = {
    get: (id) => verses.get(id),
    all: () => [...verses.values()],
    idFor: idFor,
    add: add,
    textFor: textFor,
    status: status,
    error: (id) => errors.get(id) || null,
    retry: retry,
    copyright: (version) => data.copyright[version] || '',
    standIn: (version) => window.VERSES.standIn[version],
    remove: remove,
    chapterVerses: chapterVerses,
    online: () => served,
    usage: usage,       // () -> Promise of the server's usage numbers
    // Used by persist.js:
    chosen: chosen,         // () -> { added, last }: references and ids only
    canRestore: canRestore, // (chosen) -> bool: whether it has the right shape
    restore: restore,       // (chosen) -> bool
    save: save,             // () -> bool
    saved: () => kept,
    // Used by the picker:
    catchUp: catchUp,   // () -> Promise<bool>: online(), once it is known; fetches whatever is waiting, if so
    hasServer: () => data.met, // whether a server has ever answered here
    versionOf: versionOf,      // (id) -> the version this verse is read in: its own, or the standard one
    preview: preview,   // (reference, version) -> Promise of the same shape as textFor
    refText: refText,   // (reference) -> "Romans 8:28-30"
    lastUsed(place) {   // the place the picker was last used; pass one to remember it
      if (place) { data.last = place; save(); }
      return data.last;
    },
  };

  catchUp();
  window.addEventListener('online', catchUp);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUp(); }); // back in the app: a verse still waiting for its text tries again
})();
