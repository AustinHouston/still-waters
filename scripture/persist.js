// persist.js — keeping the owner's record safe: window.Persist.
//
// The record (weeks, days, fish, trophies, settings) lives in this phone's localStorage. A copy goes to the server when there is
// one. This phone remembers which of the server's copies its own began from, so it can tell who has changed what since: if only one
// side has, that one wins; if both have, the two are put together (blend). What cannot be read is set aside and never written over
// without being asked.
// No Bible text passes through here: store.js hands over references only, and fetches their text again where it is missing.
//
// Keys, all in localStorage:
//   stillwaters.state.v1                    the record; savedAt inside it is when it last changed
//   stillwaters.state.v1.bad-<date>         an unreadable record, as it was found
//   stillwaters.state.v1.base               the record as this phone and the server last agreed on it
//   stillwaters.state.v1.before-sync        the record that the server's copy last replaced
//   stillwaters.state.v1.before-import      the record that a file last replaced
//   stillwaters.sync.v1                     { at: when a copy last matched the server's, seeded: see `link`, who: the person signed in here, 0 for nobody,
//                                             base: the savedAt of the copy both last had, sent: those of the last few sent, forced: a file was put in on purpose }
(function () {
  'use strict';

  const KEY = 'stillwaters.state.v1';
  const LINK_KEY = 'stillwaters.sync.v1';
  const ADDRESS = '/api/state';
  const BASE_KEY = KEY + '.base';
  const LATER_MS = 20000;          // the server's copy has to wait while something is open; this long until it is looked at again
  const SENT_KEPT = 5;
  const SEND_MS = 400;             // a copy goes to the server this long after the last save, or at once when the page is put away
  const TIMEOUT_MS = 15000;
  const KEEPALIVE_CHARS = 60000;   // browsers refuse to finish a larger request once the page is gone

  const Store = window.VerseStore;
  const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const isId = (x) => typeof x === 'string' && /^[\w.-]+$/.test(x);
  const areIds = (x) => Array.isArray(x) && x.every(isId);
  const VERSIONS = window.BIBLES.map((b) => b.id); // every one the app knows, whether or not it can be had today
  const LURES = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'white', 'brown'].map((c) => 'lure_' + c);
  const LURE_NAME_MOST = 24;       // as in app.js
  const DATE = /^\d{4}-\d\d-\d\d$/;
  const differ = (list) => new Set(list).size === list.length;
  const maybe = (x, ok) => x === undefined || ok(x); // parts a save may be without, from before the app kept them
  const allOf = (x, ok) => isObject(x) && Object.keys(x).every(isId) && Object.values(x).every(ok);

  function get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function put(key, text) { try { localStorage.setItem(key, text); return true; } catch (e) { return false; } }
  function parse(text) { try { return JSON.parse(text); } catch (e) { return null; } }
  function day() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  // seeded: this phone's record began as sample data and has not met the server yet, so any copy the server has is worth more.
  const link = Object.assign({ at: null, seeded: false, who: 0 }, parse(get(LINK_KEY)));
  function keepLink() { put(LINK_KEY, JSON.stringify(link)); }

  let latest = null;       // { text, at }: the record as last saved, and its savedAt
  let written = '';        // the same without its savedAt, to tell a real change from the app saving what it just loaded
  let loadedAt = 0;        // savedAt as this visit found it
  let settled = false;     // whether this visit has compared copies yet; until then loadedAt speaks for this phone, not the app's own tidying since
  let met = false;         // whether the server's copy is known not to be newer, so saves can simply be sent
  let locked = false;      // an unreadable record is in the way
  let replaced = false;    // the record was swapped underneath the app, which is about to reload: its old one must not be saved over the new
  let stateOk = true;
  let server = 'off';
  let tried = false;       // whether 'off' is an answer or just where we begin
  let sends = 0;
  let flying = 0;          // how many are on their way
  let timer = 0;

  const without = (state) => JSON.stringify(Object.assign({}, state, { savedAt: 0 }));
  const readable = (state) => isObject(state) && state.v === 1 && isObject(state.weeks);
  // Stricter, for a record that came from a file or the server: everything that ends up on the page is what it should be.
  const sound = (state) => readable(state) && isObject(state.days) && isObject(state.fish || {}) && Array.isArray(state.wall || [])
    && VERSIONS.includes(state.translation) && isId(state.mode)
    && maybe(state.versions, (x) => allOf(x, (v) => VERSIONS.includes(v)))
    && maybe(state.lures, (x) => Array.isArray(x) && x.every((l) => isObject(l) && isId(l.id) && LURES.includes(l.lure) && typeof l.name === 'string' && !!l.name.trim() && l.name.length <= LURE_NAME_MOST) && differ(x.map((l) => l.id)) && differ(x.map((l) => l.lure)))
    && maybe(state.tied, (x) => allOf(x, areIds))
    && maybe(state.sort, isId)
    && maybe(state.steps, (x) => isObject(x) && Object.keys(x).every(isId) && allOf(x, (r) => isObject(r) && DATE.test(r.day) && ['base', 'at', 'next'].every((k) => [0, 1, 2, 3].includes(r[k]))))
    && maybe(state.awards, (x) => allOf(x, (date) => DATE.test(date))) && maybe(state.wear, (x) => allOf(x, isId)) && maybe(state.room, (x) => allOf(x, isId)) && maybe(state.place, isId) && maybe(state.began, (x) => DATE.test(x)) && maybe(state.byHeart, (x) => allOf(x, (date) => DATE.test(date))) && maybe(state.awardCount, Number.isInteger) && maybe(state.theme, isId) && maybe(state.shade, isId) && maybe(state.sky, isId)
    && maybe(state.dusted, (x) => allOf(x, (date) => DATE.test(date))) && maybe(state.games, (x) => allOf(x, (g) => allOf(g, (n) => Number.isInteger(n) && n >= 0)))
    && ['weeks', 'days'].every((part) => Object.keys(state[part]).every((date) => DATE.test(date)))
    && Object.values(state.weeks).every(areIds) && Object.values(state.days).every((d) => isObject(d) && areIds(d.got) && (d.goal === undefined || areIds(d.goal)))
    && Object.keys(state.fish || {}).every(isId) && Object.values(state.fish || {}).every(isId) && (state.wall || []).every((m) => isObject(m) && isId(m.id));

  // ---------- this phone ----------
  function load() {
    const raw = get(KEY);
    const state = parse(raw);
    locked = false;
    if (raw === null) {
      link.seeded = true;
      return { status: 'empty', state: null, badKey: null };
    }
    if (!readable(state)) {
      locked = true;
      stateOk = false;
      let badKey = KEY + '.bad-' + day();
      for (let n = 2; get(badKey) !== null && get(badKey) !== raw; n++) badKey = KEY + '.bad-' + day() + '-' + n; // a second bad one on the same day
      return { status: 'bad', state: null, badKey: put(badKey, raw) ? badKey : null };
    }
    stateOk = true;
    written = without(state);
    loadedAt = state.savedAt || 0;
    latest = { text: raw, at: loadedAt };
    return { status: 'ok', state: state, badKey: null };
  }

  const saved = () => stateOk && Store.saved();
  function tell() { window.dispatchEvent(new CustomEvent('stillwaters:saved', { detail: { ok: saved() } })); }

  function save(state) {
    if (replaced) return true;
    if (!locked) {
      const now = without(state);
      if (now !== written || !state.savedAt) state.savedAt = Math.max(Date.now(), (link.base || 0) + 1); // later than what it began from, whatever this phone's clock says; saving what was just loaded is not news, and must not beat a newer copy
      latest = { text: JSON.stringify(state), at: state.savedAt };
      stateOk = put(KEY, latest.text);
      if (stateOk) written = now;
      keepLink();
      if (!Store.saved()) Store.save();
      queue();
    }
    tell();
    return saved();
  }

  function startOver() {
    locked = false;
    latest = null;
    link.seeded = true; // the server may still have the good record
  }

  // ---------- the server's copy ----------
  function setServer(value) {
    if (value === server) return;
    server = value;
    window.dispatchEvent(new Event('stillwaters:server'));
  }
  function fail(error) { setServer(error.code === 'none' || error.code === 'not_found' ? 'off' : error.code === 'signin' ? 'signin' : 'failed'); }
  function agree(at, text) { // text: the record both now have
    link.at = Date.now();
    link.base = at;
    link.forced = false;
    if (!put(BASE_KEY, text)) try { localStorage.removeItem(BASE_KEY); } catch (e) { /* storage blocked */ } // no room: two changed copies are then put together without knowing what was taken out
    link.seeded = false;
    keepLink();
    setServer('ok');
  }

  // Get the server's copy, or put ours there. Rejects with { code }; 'none' means there is no server here, as far as this phone has ever known.
  async function ask(body) {
    const stop = new AbortController();
    const limit = setTimeout(() => stop.abort(), TIMEOUT_MS);
    const silent = { code: link.at ? 'offline' : 'none' };
    try {
      const response = await fetch(ADDRESS + '?who=' + link.who, body
        ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: body.length < KEEPALIVE_CHARS, signal: stop.signal }
        : { cache: 'no-store', signal: stop.signal });
      const answer = await response.json();
      if (response.ok && isObject(answer) && typeof answer.savedAt === 'number') return answer;
      throw answer.error || silent;
    } catch (error) {
      throw typeof error.code === 'string' ? error : silent; // no answer, or not JSON
    } finally {
      clearTimeout(limit);
      tried = true;
    }
  }

  async function send() {
    const mine = ++sends;
    const at = latest.at;
    const text = latest.text;
    const base = flying ? link.sent[0] : link.base; // the one before this has not been answered yet, but will be there first
    link.sent = [at].concat(link.sent || []).slice(0, SENT_KEPT);
    keepLink();
    flying++;
    try {
      await ask('{"savedAt":' + at + (Number.isInteger(base) ? ',"base":' + base : '') + ',"state":' + text + ',"verses":' + JSON.stringify(Store.chosen()) + '}');
      if (at >= (link.base || 0)) agree(at, text);
      if (mine !== sends) setServer('pending');
    } catch (error) {
      if (mine !== sends) return; // a later copy is already on its way
      if (error.code !== 'stale') { fail(error); return; }
      met = false; // someone else's copy has come in between
      setServer('pending');
      clearTimeout(timer);
      timer = setTimeout(flush, SEND_MS);
    } finally { flying--; }
  }

  // Compare the two copies, and send ours, take theirs, or put the two together. Says whether this phone's record was replaced: then the app has to be loaded again.
  async function compare() {
    if (locked || replaced) return false;
    let theirs;
    try { theirs = await ask(); } catch (error) { settled = true; fail(error); return false; }
    if (locked || replaced) return false;
    const ours = link.seeded ? null : latest;
    const at = theirs.savedAt;
    if (ours && at !== ours.at) {
      const known = Number.isInteger(link.base);
      const since = settled || known ? ours.at : loadedAt; // until copies were first compared, the app's own tidying since it was opened does not count
      const base = parse(get(BASE_KEY));
      if (!at || link.forced || at === link.base || (link.sent || []).includes(at) || (!known && at <= since)) { // only this phone has changed anything
        settled = met = true;
        link.base = at;
        await send();
        return false;
      }
      if (known && !(base && without(base) === written)) return take(blend(base || undefined, ours, theirs), theirs);
    } else if (ours || !at) {
      settled = met = true;
      if (ours) agree(at, ours.text); else if (latest) { link.base = at; await send(); }
      return false;
    }
    return take(theirs, theirs);
  }

  // ---------- two copies that both changed ----------
  // Part by part: what only one side changed is taken from that side. Lists and sets of either side are put together, less what either has
  // taken out. Where the same single thing was changed on both, the later copy has it.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function join(base, a, b) { // a is the later one
    if (same(a, b) || same(b, base)) return a;
    if (same(a, base)) return b;
    if (isObject(a) && isObject(b)) {
      const from = isObject(base) ? base : {};
      const out = {};
      new Set(Object.keys(a).concat(Object.keys(b))).forEach((k) => { const x = join(from[k], a[k], b[k]); if (x !== undefined) out[k] = x; });
      return out;
    }
    if (Array.isArray(a) && Array.isArray(b)) { // of ids, or of things with one
      const name = (x) => (isObject(x) ? x.id : x);
      const find = (list, x) => list.find((y) => name(y) === name(x));
      const from = Array.isArray(base) ? base : [];
      return a.filter((x) => find(b, x) || !find(from, x)).map((x) => (isObject(x) && find(b, x) ? join(find(from, x), x, find(b, x)) : x)).concat(b.filter((x) => !find(a, x) && !find(from, x)));
    }
    if (typeof a === 'boolean' && base === undefined) return a || b === true; // a day that either has finished
    return a === undefined && base === undefined ? b : a;
  }
  // Games played on two phones add up: what each has counted since they last agreed. Without knowing that, the larger count, so that none is
  // counted twice. The best is the better of the two: the most right in "Which water?", the fewest slips in the others.
  function joinGames(base, a, b) {
    const out = {};
    new Set(Object.keys(a).concat(Object.keys(b))).forEach((id) => {
      const [was, x, y] = [(base || {})[id] || {}, a[id] || {}, b[id] || {}];
      const count = (k) => Math.max(x[k] || 0, y[k] || 0, base ? (x[k] || 0) + (y[k] || 0) - (was[k] || 0) : 0);
      const bests = [x.best, y.best].filter(Number.isInteger);
      out[id] = Object.assign({ plays: count('plays'), wins: count('wins') }, bests.length ? { best: id === 'water' ? Math.max(...bests) : Math.min(...bests) } : {});
    });
    return out;
  }
  function blend(base, ours, theirs) {
    const mine = { state: parse(ours.text), verses: Store.chosen(), savedAt: ours.at };
    const [a, b] = mine.savedAt >= theirs.savedAt ? [mine, theirs] : [theirs, mine];
    const state = Object.assign(join(base, a.state, b.state), { v: 1, session: null });
    if (isObject(a.state.games) && isObject(b.state.games)) state.games = joinGames(base && (base.games || {}), a.state.games, b.state.games);
    const added = join(undefined, a.verses.added, b.verses.added);
    const both = { state: state, verses: { added: added, last: a.verses.last }, savedAt: Math.max(Date.now(), ours.at, theirs.savedAt) + 1 };
    return sound(both.state) && Store.canRestore(both.verses) ? both : a; // two lures of one colour, say: then the later copy, whole
  }

  // Put another record in this one's place, keeping this one under a name of its own. All or nothing.
  function swap(state, verses, backupKey) {
    const raw = get(KEY);
    if (raw !== null && !put(backupKey, raw)) return false;
    if (!put(KEY, JSON.stringify(state))) return false;
    if (!Store.restore(verses)) {
      if (raw !== null) put(KEY, raw); else localStorage.removeItem(KEY);
      return false;
    }
    replaced = true;
    clearTimeout(timer);
    return true;
  }

  // Put a record that came from the server, or was made with it, in place of this phone's. Never under his hands: a run through the verses or an open sheet is finished first.
  let busy = () => false;
  function take(record, theirs) {
    if (busy()) {
      setServer('pending');
      met = false;
      clearTimeout(timer);
      timer = setTimeout(flush, LATER_MS);
      return false;
    }
    const good = sound(record.state) && Store.canRestore(record.verses)
      && swap(Object.assign(record.state, { savedAt: record.savedAt }), record.verses, KEY + '.before-sync');
    if (good) agree(theirs.savedAt, JSON.stringify(theirs.state)); else setServer('failed');
    return good;
  }
  const again = (taken) => { if (taken) window.dispatchEvent(new Event('stillwaters:replaced')); }; // app.js loads the page again

  function flush() {
    clearTimeout(timer);
    timer = 0;
    if (locked || replaced || !latest) return;
    if (met) send(); else compare().then(again);
  }
  function queue() {
    if (server === 'off' && tried) return; // nobody there; sync() or coming back online asks again
    if (server !== 'off') setServer('pending');
    clearTimeout(timer);
    timer = setTimeout(flush, SEND_MS);
    if (document.hidden) flush(); // no time to wait
  }

  // ---------- signing in and out ----------
  // Someone signed in here (account.js). Their own record, if the server has one, takes this phone's place, however new this one is.
  // Says whether this phone will still know who it is after a reload.
  async function enter(person) {
    clearTimeout(timer);
    link.who = person.id;
    delete link.base; // someone else's record
    delete link.sent;
    try { localStorage.removeItem(BASE_KEY); } catch (e) { /* storage blocked */ }
    if (person.record) link.seeded = true;
    keepLink();
    met = false;
    if (person.record || !latest || !parse(latest.text).sample) await compare(); // the sample is nobody's record: app.js clears it on the next load, and then sends the first real one
    replaced = true; // the page is loaded again now, whichever copy won
    return Object.assign({}, parse(get(LINK_KEY))).who === person.id;
  }
  // Signing out: the record is on the server for certain before it leaves this phone. Says whether it went.
  async function leave(signOut) {
    clearTimeout(timer);
    if (locked || !latest) return false;
    await send();
    if (server !== 'ok') return false;
    try { await signOut(); } catch (error) { return false; }
    replaced = true;
    try { Object.keys(localStorage).filter((key) => key.startsWith(KEY) || key === LINK_KEY || key === 'stillwaters.verses.v1').forEach((key) => localStorage.removeItem(key)); } catch (error) { /* storage blocked: nothing was kept */ }
    return true;
  }

  // ---------- a file ----------
  function exportText() {
    const raw = get(KEY);
    const file = { app: 'stillwaters', v: 1, exportedAt: new Date().toISOString(), state: locked ? null : parse(latest ? latest.text : raw), verses: Store.chosen() };
    if (locked) file.raw = raw; // unreadable here, but perhaps not to someone who can mend it
    return JSON.stringify(file, null, 1);
  }

  function exportFile() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportText()], { type: 'application/json' }));
    a.download = 'stillwaters-' + day() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  function importText(text) {
    const file = parse(text);
    if (!isObject(file) || file.app !== 'stillwaters') return { ok: false, message: 'That is not a Still Waters file.' };
    if (file.v > 1 || (isObject(file.state) && file.state.v > 1)) return { ok: false, message: 'That file is from a newer version of the app.' };
    if (!sound(file.state) || !Store.canRestore(file.verses)) return { ok: false, message: 'That file is damaged, so nothing was changed.' };
    if (!swap(Object.assign(file.state, { savedAt: Date.now(), session: null }), file.verses, KEY + '.before-import')) return { ok: false, message: 'This phone has no room to save it, so nothing was changed.' };
    locked = false;
    link.seeded = false; // chosen on purpose, so it stands against the server's copy
    link.forced = true;
    keepLink();
    return { ok: true };
  }

  window.Persist = {
    load: load,
    save: save,
    status: () => ({ saved: saved(), server: server, serverAt: link.at, who: link.who }),
    exportText: exportText,
    exportFile: exportFile,
    importText: importText,
    sync: () => compare().then((adopted) => ({ adopted: adopted })),
    whileBusy: (ask) => { busy = ask; },
    isBusy: () => busy(),
    startOver: startOver,
    enter: enter,
    leave: leave,
  };

  window.addEventListener('stillwaters:verses', tell); // the chosen verses could not be kept, or can be again
  window.addEventListener('online', () => { tried = false; if (latest) queue(); });
  window.addEventListener('pagehide', () => { if (timer) flush(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (timer) flush(); return; }
    if (server === 'failed' || server === 'pending') queue();
    else if (server === 'ok' && !timer) { met = false; compare().then(again); } // it may have been used on another phone meanwhile
  });
})();
