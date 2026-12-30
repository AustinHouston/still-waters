// store.js — every verse the app knows, and its text: window.VerseStore.
//
// A verse here is one reference, which may be a passage ("Romans 8:28-30"). The 13 built-in ones come from verses.js with
// public-domain stand-in text; the rest are added by the picker. The publishers' text comes from server/app.py and is kept
// on the phone, so practice works with no network. A verse is fetched only in the version it is read in. Each copy may be kept for as
// long as the server says (keep), or REFRESH_DAYS; past that it is fetched again, as the licences ask, or dropped if nobody reads it.
// Where no server has ever answered (the page on its own, before the Pi is running) a verse is kept as a reference and waits,
// which is a normal state and not an error; the first visit that finds a server fetches its text.
// Whenever a verse's text or status changes, a 'stillwaters:live' event tells app.js to draw again.
(function () {
  'use strict';

  const KEY = 'stillwaters.verses.v1';
  const IDS = window.BIBLES.map((b) => b.id);
  const FIRST = ['esv', 'nlt', 'nasb']; // what every server has offered, for one that does not say what it has
  const REFRESH_DAYS = 25;
  const SOON_MS = 60000;    // a copy that has only just come is not asked for again, however short its time
  const TIMEOUT_MS = 30000; // the server itself gives the Bible service 20 seconds
  const SHARE_MS = 5000;    // how long one answer about usage serves everyone who asks
  const PROBE_MS = 5000;    // but whether it is there at all is known quickly

  // How many verses these chapters have: the server's own answers so far (chapter_verses in server/data.db). Numbers only. Any other chapter's length is not known here.
  const COUNTS = { 'NUM.1': 54, 'PSA.23': 6, 'PSA.119': 176, 'JHN.5': 47, 'ROM.8': 39, 'JUD.1': 25, 'REV.22': 21 };
  // Every code server/app.py gives a failure. Another site's 404 page may be JSON too, and is not our server.
  const CODES = ['bad_ref', 'no_such_verse', 'not_in_version', 'no_key', 'limit', 'upstream', 'offline', 'bad_state', 'too_large', 'stale', 'not_found', 'server', 'signin', 'too_long'];

  const blank = { v: 1, added: [], text: {}, missing: {}, copyright: {}, chapters: {}, last: null, met: false, versions: null };
  function stored(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function parse(text) { try { return JSON.parse(text); } catch (e) { return null; } }
  const raw = stored(KEY);
  const found = parse(raw);
  const usable = !!found && found.v === 1;
  // added: [{ id, book, chapter, first, last }]
  // text[id][version]: { text, parts, fetchedAt, at, until? }, the publisher's own words; at: when they came here; until: when they have to be asked for again, where the server set a time
  // missing[id][version]: true when that version does not have the verse, 'too_long' when it will not give so many verses at once
  // versions: the ids of the versions the server could give when last asked, so that the list is right offline too
  // chapters['ROM.8']: 39    last: { book, chapter, last }, where the picker opens next time
  // met: whether a server has ever answered here. Silence from one we have met is a failure; without one it is just how things are.
  const data = Object.assign({}, blank, usable ? found : null);
  data.met = data.met || Object.keys(data.text).length + Object.keys(data.chapters).length > 0; // saved before met was
  // Until 2026-12-29 the ESV's psalms came with their title, or in Psalm 119 its Hebrew letter, in front of the words. Those copies are asked for again, once.
  if (!data.psalmsFixed) {
    Object.keys(data.text).filter((id) => /^ps/.test(id) && data.text[id].esv).forEach((id) => { data.text[id].esv.until = 0; data.text[id].esv.at = 0; });
    data.psalmsFixed = true;
  }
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
  // The stand-ins, by the ids of the versions they really are: verses.js keeps the KJV under esv, the WEB under nlt and the ASV under nasb.
  const STANDS = window.VERSES.standIn;
  const standId = (version) => (STANDS[version] ? STANDS[version].toLowerCase() : version); // whose words stand in for this version, if any do
  const SAMPLES = ['web', 'asv', 'kjv'];                                                     // and for the rest: the plainest first
  // A passage made only of built-in verses (Proverbs 3:5-6) has stand-in text too: theirs, one after another. { kjv: { text, parts }, ... }
  function standInFor(r) {
    const run = Array.from({ length: r.last - r.first + 1 }, (_, i) => verses.get(idFor({ book: r.book, chapter: r.chapter, first: r.first + i, last: r.first + i })));
    if (!run.every((v) => v && v.builtIn)) return {};
    return Object.fromEntries(SAMPLES.map((version) => {
      const parts = run.map((v) => ({ n: v.first, text: v.samples[version].text }));
      return [version, { text: parts.map((p) => p.text).join(' '), parts: parts }];
    }));
  }
  function put(id, r, ref, samples, builtIn) {
    verses.set(id, { id: id, ref: ref, book: r.book, chapter: r.chapter, first: r.first, last: r.last, count: r.last - r.first + 1, text: {}, parts: {}, samples: samples, builtIn: builtIn });
    const own = data.text[id] || {};
    Object.keys(own).forEach((version) => fill(id, version, own[version]));
  }
  function fill(id, version, record) {
    const v = verses.get(id);
    v.text[version] = record.text;
    v.parts[version] = record.parts;
  }

  window.VERSES.list.forEach((v) => {
    const m = /^(.+) (\d+):(\d+)(?:-(\d+))?$/.exec(v.ref);
    const book = window.BOOKS.find((b) => b.name === m[1]);
    put(v.id, { book: book.id, chapter: Number(m[2]), first: Number(m[3]), last: Number(m[4] || m[3]) }, v.ref,
      Object.fromEntries(Object.keys(STANDS).map((version) => [standId(version), { text: v.text[version], parts: [{ n: Number(m[3]), text: v.text[version] }] }])), true);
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
        learn(usage);
        return usage;
      }) };
      usageAsked = asked;
      asked.request.catch(() => { asked.at = 0; }); // a failure is not shared: trying again means trying again
    }
    return usageAsked.request;
  }

  // Which versions it can give. One from before it said so is judged by its providers' keys. None at all is no answer: what was known stands.
  function learn(usage) {
    const labels = usage.providers.filter((p) => p.key).flatMap((p) => p.versions);
    const said = Array.isArray(usage.versions) ? usage.versions : window.BIBLES.filter((b) => labels.includes(b.label)).map((b) => b.id);
    const now = IDS.filter((id) => said.includes(id));
    if (!now.length || String(now) === String(data.versions)) return;
    data.versions = now;
    save();
    announce();
  }
  const available = () => (data.versions || (data.met ? FIRST : IDS)); // with no server so far, all of them can be chosen: their words come once there is one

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
      const record = { text: answer.text, parts: answer.parts || [{ n: r.first, text: answer.text }], fetchedAt: answer.fetchedAt };
      record.at = Date.now();
      if (Number.isFinite(answer.keep)) record.until = new Date(answer.fetchedAt).getTime() + answer.keep * 1000; // keep may be 0: good for now, and asked for again at the next chance
      return record;
    });
  }

  // Which version is being read: the standard one, or for a verse he has set to another, that one. Both are app.js's to keep.
  let readAs = { raw: null, state: {} }; // the record is long, and asked about for every verse: it is read again only when it has changed
  function settings() {
    const now = stored('stillwaters.state.v1');
    if (now !== readAs.raw) readAs = { raw: now, state: parse(now) || {} };
    return readAs.state;
  }
  const standard = () => (IDS.includes(settings().translation) ? settings().translation : 'nasb');
  function versionOf(id) {
    const own = (settings().versions || {})[id];
    return IDS.includes(own) ? own : standard();
  }
  const order = (version) => Array.from(new Set([version, standard()].concat(IDS))); // where to look for words: that version, then the standard one, then the rest
  const open = (version) => available().includes(version);
  const due = (record) => !record || (Math.abs(Date.now() - (record.at || 0)) > SOON_MS
    && Date.now() > (record.until === undefined ? new Date(record.fetchedAt).getTime() + REFRESH_DAYS * 86400000 : record.until));
  const lacks = (id, version) => !!(data.missing[id] || {})[version];
  const worded = (v) => Object.keys(v.text).length + Object.keys(v.samples).length > 0;

  // The one version this verse has to be fetched in, now or when its copy is due: the one it is read in. Where that one cannot be had, the
  // one shown in its place, or the first that might have it. undefined: there is nothing to ask for.
  function wanted(id, reading) {
    const want = reading || versionOf(id);
    const own = data.text[id] || {};
    const can = (version) => open(version) && !lacks(id, version);
    if (can(want)) return want;
    if (own[want]) return undefined;
    const line = order(want).filter(can);
    return line.find((version) => own[version]) || line[0];
  }
  const needy = (id, reading) => { const version = wanted(id, reading); return !!version && due((data.text[id] || {})[version]); };

  function keep(id, version, record) {
    data.text[id] = data.text[id] || {};
    data.text[id][version] = record;
    fill(id, version, record);
  }

  // A copy past its time in a version the verse is no longer read in goes, once the words it is read in are here. Says whether any did.
  function tidy(id, reading) {
    const own = data.text[id];
    const shown = own && textFor(id, reading || versionOf(id));
    if (!shown || !shown.real || (shown.version !== (reading || versionOf(id)) && !shown.missing)) return false; // it is all there is to read until the right one comes
    const old = Object.keys(own).filter((version) => version !== shown.version && due(own[version]));
    old.forEach((version) => { delete own[version]; delete verses.get(id).text[version]; delete verses.get(id).parts[version]; });
    return old.length > 0;
  }

  // Get the text this verse needs. Where the version it is read in turns out not to have it, the next one is asked, until there are words.
  // reading: that version, for a verse just added, whose own version app.js has not saved yet.
  async function load(id, reading) {
    let failed = null;
    for (let more = true; more && verses.has(id) && needy(id, reading);) {
      const v = verses.get(id);
      const version = wanted(id, reading);
      more = false;
      try {
        const record = await fetchText(v, version);
        if (verses.get(id) !== v) return;
        keep(id, version, record);
      } catch (error) {
        if (verses.get(id) !== v) return;
        more = error.code === 'not_in_version' || error.code === 'too_long';
        if (more) {
          data.missing[id] = data.missing[id] || {};
          data.missing[id][version] = error.code === 'too_long' ? 'too_long' : true;
        }
        if (!failed || !more) failed = error; // a fault that may pass matters more than a verse one version lacks
      }
      tidy(id, reading);
      save();
      announce();
    }
    const v = verses.get(id);
    if (v && failed && !worded(v)) { errors.set(id, failed); announce(); } else errors.delete(id);
  }
  const loadSoon = (id) => { queue = queue.then(() => load(id)); return queue; };

  // For verses that cannot be loaded now: what to tell the app about each one that has no text.
  function explain(ids, there) {
    ids.filter((id) => status(id) !== 'ready' && status(id) !== 'error').forEach((id) => {
      if (there && !needy(id)) errors.set(id, { code: 'not_in_version', message: 'No version here has this verse.' });
      if (!there && data.met) errors.set(id, { code: 'offline', message: 'The server did not answer.' });
    });
  }

  // Every verse in the record or added, the newest week's first. The built-in ones nobody has chosen are left alone: the picker asks for those it shows.
  function mine() {
    const s = settings();
    const weeks = s.weeks || {};
    const days = Object.values(s.days || {});
    return Array.from(new Set(Object.keys(weeks).sort().reverse().flatMap((k) => weeks[k]).concat(data.added.map((r) => r.id), days.flatMap((d) => d.got || []), (s.wall || []).map((m) => m.id)))).filter((id) => verses.has(id));
  }

  // Fill in what is missing or old.
  function catchUp() {
    const own = mine();
    if (own.filter((id) => tidy(id)).length) save();
    const before = own.map(status).join();
    return ready().then((there) => {
      explain(own, there);
      if (own.map(status).join() !== before) announce();
      if (there) own.filter((id) => verses.has(id) && needy(id)).forEach(loadSoon);
      return there;
    });
  }

  // ---------- what the app asks ----------
  // 'ready'; or with no text yet 'pending' (on its way), 'error' (see error(id)) or 'later' (no server here so far: it comes once there is one).
  function status(id) {
    const v = verses.get(id);
    if (v && worded(v)) return 'ready';
    if (errors.has(id)) return 'error';
    return data.met || !looked ? 'pending' : 'later';
  }

  // { text, parts, version, real, pending, missing, tooLong, standIn }. version is whose words these are: the one asked for, or another where
  // that one is not here. missing: the one asked for does not have the verse (tooLong: it gives fewer verses at a time). standIn: the name
  // of the public-domain text that stands in, for words that are not the publisher's; version is then still the one asked for if it stands in for that.
  function textFor(id, version) {
    const v = verses.get(id);
    const words = v && wordsOf(v, version);
    return Object.assign(words || { text: '', parts: [], version: version, real: false, pending: true, standIn: '' }, { missing: lacks(id, version), tooLong: (data.missing[id] || {})[version] === 'too_long' });
  }
  function wordsOf(v, version) { // v: { text, parts, samples, first }
    const real = (has) => ({ text: v.text[has], parts: v.parts[has] || [{ n: v.first, text: v.text[has] }], version: has, real: true, pending: false, standIn: '' });
    const sample = (id, as) => ({ text: v.samples[id].text, parts: v.samples[id].parts, version: as, real: false, pending: false, standIn: label(id) });
    if (v.text[version] !== undefined) return real(version);
    if (v.samples[standId(version)]) return sample(standId(version), version);
    const other = order(version).find((t) => v.text[t] !== undefined);
    if (other) return real(other);
    return v.samples[SAMPLES[0]] ? sample(SAMPLES[0], SAMPLES[0]) : null;
  }
  const label = (id) => window.BIBLES.find((b) => b.id === id).label;
  // What to say when the words shown are not in the version asked for: which it is, and why. t: as from textFor. '' when they are.
  function lack(t, asked) {
    if (t.pending || t.version === asked) return '';
    return (t.tooLong ? 'Too long for ' + label(asked) : t.missing ? 'Not in ' + label(asked) : 'No ' + label(asked) + ' yet') + '. This is ' + (t.standIn || label(t.version)) + '.';
  }

  // The text of a reference that may not have been added: what the picker shows before you confirm. Same shape as textFor.
  // Rejects with { code, message, resets? }; 'not_in_version' only when no version has it, 'later' when there is no server so far.
  async function preview(r, version) {
    const id = idFor(r);
    const known = verses.has(id) ? textFor(id, version) : null;
    if (known && known.real && (known.version === version || (known.missing && !known.tooLong) || !open(version))) return known;
    if (!(await isThere())) {
      if (data.met) throw { code: 'offline', message: 'The server did not answer.' };
      const words = known && !known.pending ? known : wordsOf({ text: {}, parts: {}, samples: standInFor(r), first: r.first }, version);
      if (words) return Object.assign({ missing: false, tooLong: false }, words);
      throw { code: 'later', message: 'There is no server yet.' };
    }
    const seen = previews.get(id) || {};
    previews.set(id, seen);
    let missing = false;
    let failed = null;
    for (const v of order(version).filter(open)) {
      try {
        if (due(seen[v])) seen[v] = await fetchText(r, v);
        return { text: seen[v].text, parts: seen[v].parts, version: v, real: true, pending: false, missing: missing, tooLong: false, standIn: '' };
      } catch (error) {
        if (error.code !== 'not_in_version' && (error.code !== 'too_long' || v === version)) throw error; // too long for the one asked for: he is told, and chooses
        if (v === version) missing = true;
        failed = failed || error;
      }
    }
    throw failed || { code: 'no_key', message: 'No version can be had right now.' };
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
    } else if (status(id) !== 'ready') retry(id, version); else want(id, version);
    return verses.get(id);
  }

  function fetchFor(id, version) {
    return ready().then((there) => {
      if (there) return load(id, version);
      explain([id], false);
      announce();
    });
  }
  // A verse is read in another version now: get that text. Where there has never been a server nobody is asked, so that no tap waits for a silence.
  const want = (id, version) => isThere().then((there) => (there && verses.has(id) ? load(id, version) : undefined));
  const wantAll = () => isThere().then((there) => there && catchUp()); // the same once the standard has changed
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
    lack: lack,         // (text, asked) -> the line that says these are another version's words, or ''
    wordings: (id) => { const v = verses.get(id); return v ? Object.values(v.text).concat(Object.values(v.samples).map((s) => s.text)) : []; }, // this verse in every version that is here
    available: available, // () -> the ids of the versions that can be had, in the order of window.BIBLES
    want: want,         // (id) -> Promise: the version it is read in has changed
    wantAll: wantAll,   // () -> Promise: the standard version has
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
